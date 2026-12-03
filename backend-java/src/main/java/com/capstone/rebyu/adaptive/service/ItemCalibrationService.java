package com.capstone.rebyu.adaptive.service;

import com.capstone.rebyu.adaptive.engine.IrtModel;
import com.capstone.rebyu.assessment.entity.Question;
import com.capstone.rebyu.assessment.repository.AssessmentAttemptQuestionRepository;
import com.capstone.rebyu.assessment.repository.AssessmentAttemptQuestionRepository.CalibrationResponseView;
import com.capstone.rebyu.assessment.repository.QuestionRepository;
import com.capstone.rebyu.bkt.config.BktProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Measures each question's difficulty from learners' answers instead of trusting its label.
 *
 * <p>Every scored answer records the learner's ability (theta) just before the question. For
 * each question the service finds the IRT difficulty b that best explains who got it right,
 * using the same 3PL model the engine selects with (discrimination and guessing by question
 * type) and the label's own difficulty as a prior, so a handful of answers only nudge it. The
 * result is stored on the question and the engine uses it in place of the label's default.
 * Once enough answers back it up, a label that disagrees with the measurement is corrected.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ItemCalibrationService {

    /** Answers needed before a measured difficulty is stored and used. */
    public static final int MIN_RESPONSES = 5;
    /** Answers needed before the EASY / AVERAGE / HARD label itself is corrected. */
    public static final int RELABEL_RESPONSES = 30;
    /** Halfway between the label defaults (-1.5, 0, 1.5): where one band ends and the next begins. */
    public static final double BAND_EDGE = 0.75;
    /** How far the prior lets b move from the label before the answers must outweigh it. */
    private static final double PRIOR_SD = 1.0;
    private static final double GRID_STEP = 0.01;
    private static final double EPS = 1e-6;
    private static final int SAVE_CHUNK = 500;

    private final AssessmentAttemptQuestionRepository attemptQuestions;
    private final QuestionRepository questions;
    private final BktProperties bktProperties;

    @Value("${adaptive.calibration.enabled:true}")
    private boolean enabled;

    public record Result(int questionsWithAnswers, int calibrated, int relabeled,
                         Map<String, Integer> relabeledByChange, int responsesUsed) {
    }

    /** Nightly at 03:30 server time. */
    @Scheduled(cron = "${adaptive.calibration.cron:0 30 3 * * *}")
    public void scheduledCalibration() {
        if (!enabled) return;
        try {
            Result result = calibrate();
            log.info("Item calibration: {} questions measured, {} labels corrected ({}), from {} answers",
                    result.calibrated(), result.relabeled(), result.relabeledByChange(), result.responsesUsed());
        } catch (RuntimeException e) {
            log.warn("Item calibration failed: {}", e.getMessage(), e);
        }
    }

    @Transactional
    public Result calibrate() {
        List<CalibrationResponseView> rows = attemptQuestions.findCalibrationResponses();
        Map<Long, List<double[]>> byQuestion = new LinkedHashMap<>();
        for (CalibrationResponseView row : rows) {
            if (row.getSourceQuestionId() == null || row.getThetaBefore() == null) continue;
            byQuestion.computeIfAbsent(row.getSourceQuestionId(), id -> new ArrayList<>())
                    .add(new double[]{row.getThetaBefore(), scoreOf(row)});
        }

        List<Long> eligible = byQuestion.entrySet().stream()
                .filter(e -> e.getValue().size() >= MIN_RESPONSES)
                .map(Map.Entry::getKey)
                .toList();

        LocalDateTime now = LocalDateTime.now();
        int calibrated = 0;
        int relabeled = 0;
        int used = 0;
        Map<String, Integer> changes = new LinkedHashMap<>();
        for (int from = 0; from < eligible.size(); from += SAVE_CHUNK) {
            List<Long> chunk = eligible.subList(from, Math.min(eligible.size(), from + SAVE_CHUNK));
            for (Question question : questions.findAllById(chunk)) {
                List<double[]> responses = byQuestion.get(question.getQuestionId());
                String type = question.getQuestionType();
                double a = AdaptivePolicy.discrimination(type);
                double c = AdaptivePolicy.guessing(type);
                double priorB = IrtModel.difficultyOf(question.getDifficultyLevel());
                double b = estimateDifficulty(responses, a, c, priorB);

                question.setIrtDifficulty(Math.round(b * 1000.0) / 1000.0);
                question.setIrtResponseCount(responses.size());
                question.setIrtCalibratedAt(now);
                calibrated++;
                used += responses.size();

                if (responses.size() >= RELABEL_RESPONSES) {
                    String measured = bandOf(b);
                    String current = normalizedLabel(question.getDifficultyLevel());
                    if (!measured.equals(current)) {
                        question.setDifficultyLevel(measured);
                        relabeled++;
                        changes.merge(current + "->" + measured, 1, Integer::sum);
                    }
                }
            }
            questions.flush();
        }
        return new Result(byQuestion.size(), calibrated, relabeled, changes, used);
    }

    /**
     * The maximum a-posteriori difficulty: the b that makes these answers most likely, given
     * each learner's ability and a normal prior centred on the label's difficulty.
     */
    static double estimateDifficulty(List<double[]> responses, double a, double c, double priorB) {
        double bestB = priorB;
        double best = Double.NEGATIVE_INFINITY;
        for (double b = -4.0; b <= 4.0 + 1e-9; b += GRID_STEP) {
            double z = (b - priorB) / PRIOR_SD;
            double logPosterior = -0.5 * z * z;
            IrtModel.ItemParams item = new IrtModel.ItemParams(a, b, c);
            for (double[] response : responses) {
                double p = Math.min(1 - EPS, Math.max(EPS, IrtModel.probability(response[0], item)));
                double score = response[1];
                logPosterior += score * Math.log(p) + (1 - score) * Math.log(1 - p);
            }
            if (logPosterior > best) {
                best = logPosterior;
                bestB = b;
            }
        }
        return bestB;
    }

    static String bandOf(double b) {
        if (b <= -BAND_EDGE) return "EASY";
        if (b >= BAND_EDGE) return "HARD";
        return "AVERAGE";
    }

    private static String normalizedLabel(String label) {
        String value = label == null ? "" : label.trim().toUpperCase();
        return switch (value) {
            case "EASY", "HARD" -> value;
            default -> "AVERAGE";
        };
    }

    /** Same scoring the engine moves ability with: partial credit where the type earns it. */
    private double scoreOf(CalibrationResponseView row) {
        BigDecimal credit = row.getCredit();
        if (AdaptivePolicy.usesPartialCredit(row.getQuestionType()) && credit != null) {
            return Math.min(1.0, Math.max(0.0, credit.doubleValue()));
        }
        if (Boolean.TRUE.equals(row.getIsCorrect())) return 1.0;
        return credit != null && credit.doubleValue() >= bktProperties.getPartialCreditCorrectThreshold() ? 1.0 : 0.0;
    }
}
