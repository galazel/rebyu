package com.capstone.rebyu.adaptive.service;

import com.capstone.rebyu.adaptive.config.AdaptiveProperties;
import com.capstone.rebyu.adaptive.engine.IrtModel;
import com.capstone.rebyu.assessment.entity.Exam;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Set;

@Component
@RequiredArgsConstructor
public class AdaptivePolicy {

    // Diagnostic and mock exams are fixed papers: every learner and every retake gets the same questions.
    public static final Set<String> ADAPTIVE_TYPES =
            Set.of("LESSON_QUIZ", "MIDDLE_EXAM", "MAJOR_EXAM");

    public static final String KNOWLEDGE_CHECK = "KNOWLEDGE_CHECK";

    private static final Set<String> WORKSPACE_TYPES = Set.of(
            "CRITICAL_THINKING", "PROGRAMMING", "DIAGRAM", "DESCRIPTIVE", "PROBLEM_SOLVING");

    public static boolean isServable(String questionType) {
        return questionType != null;
    }

    private final AdaptiveProperties properties;

    public boolean isAdaptiveType(String examTypeText) {
        return properties.isEnabled() && examTypeText != null && ADAPTIVE_TYPES.contains(examTypeText);
    }

    public static final Set<String> ASSEMBLED_PAPER_TYPES = Set.of();

    public boolean isAssembledPaper(Exam exam) {
        if (exam == null || exam.getExamType() == null) return false;
        if (exam.getOwnerDepartment() != null) return false;
        return properties.isEnabled() && ASSEMBLED_PAPER_TYPES.contains(exam.getExamType().getExamTypeText());
    }

    public boolean isLiveAdaptive(Exam exam) {
        return isAdaptive(exam) && !isAssembledPaper(exam);
    }

    public boolean isAdaptive(Exam exam) {
        if (exam == null || exam.getExamType() == null) return false;
        if (exam.getOwnerDepartment() != null) return false;
        String type = exam.getExamType().getExamTypeText();
        if (isAdaptiveType(type)) return true;
        return properties.isEnabled() && KNOWLEDGE_CHECK.equals(type) && exam.getLesson() != null;
    }

    public static boolean isCategoryExam(String examTypeText) {
        String t = examTypeText == null ? "" : examTypeText.trim().toUpperCase();
        return "MIDDLE_EXAM".equals(t) || "MAJOR_EXAM".equals(t);
    }

    public static boolean belongsInFinalRound(String examTypeText, String questionType) {
        return !KNOWLEDGE_CHECK.equals(examTypeText) && isWorkspaceType(questionType);
    }

    public int targetCount(String examTypeText) {
        Integer configured = properties.getItemCounts().get(examTypeText);
        return configured == null || configured <= 0 ? 10 : configured;
    }

    public int finalRoundCount(String examTypeText) {
        if (KNOWLEDGE_CHECK.equals(examTypeText)) {
            return 0;
        }
        Integer configured = properties.getFinalRoundCounts().get(examTypeText);
        return configured == null || configured < 0
                ? properties.getFinalRoundMax() : configured;
    }

    public static boolean isWorkspaceType(String questionType) {
        return questionType != null && WORKSPACE_TYPES.contains(questionType.trim().toUpperCase());
    }

    public static final double WORKSPACE_SCORE_WEIGHT = 3.0;
    public static final double WORKSPACE_DISCRIMINATION = 2.0;

    /** An item's weight in an unweighted paper's percentage. */
    public static double scoreWeight(String questionType) {
        return isWorkspaceType(questionType) ? WORKSPACE_SCORE_WEIGHT : 1.0;
    }

    /** An item's IRT discrimination (the 2PL "a"). */
    public static double discrimination(String questionType) {
        return isWorkspaceType(questionType) ? WORKSPACE_DISCRIMINATION : 1.0;
    }

    /** One in four: the chance of picking a four-option MCQ's key by luck. */
    public static final double MCQ_GUESSING = 0.25;
    /** One in two for true/false. */
    public static final double TRUE_FALSE_GUESSING = 0.5;
    /**
     * About one in ten for a multiple-answer item: it is marked right only when every right
     * option is ticked, and a blind "Select 2" from five options lands on 1 of 10 pairs.
     */
    public static final double MULTIPLE_ANSWER_GUESSING = 0.10;

    /**
     * An item's IRT lower asymptote (the 3PL "c"): the chance a learner who does not know the
     * answer still gets it right. A typed, worked or drawn answer cannot be landed on by luck,
     * so theirs is zero.
     */
    public static double guessing(String questionType) {
        if (questionType == null) return 0.0;
        return switch (questionType.trim().toUpperCase()) {
            case "MCQ", "MULTIPLE_CHOICE" -> MCQ_GUESSING;
            case "TRUE_FALSE" -> TRUE_FALSE_GUESSING;
            case "MULTIPLE_ANSWER" -> MULTIPLE_ANSWER_GUESSING;
            default -> 0.0;
        };
    }

    public static boolean isMultipleAnswer(String questionType) {
        return questionType != null && "MULTIPLE_ANSWER".equals(questionType.trim().toUpperCase());
    }

    /**
     * The IRT parameters the engine uses for one question: discrimination by type, the
     * difficulty measured from learners' answers when there is one (else the label's default),
     * and the guessing chance by type.
     */
    public static IrtModel.ItemParams itemParams(String difficultyLevel, Double measuredDifficulty,
                                                 String questionType) {
        double b = measuredDifficulty != null && Double.isFinite(measuredDifficulty)
                ? measuredDifficulty : IrtModel.difficultyOf(difficultyLevel);
        return new IrtModel.ItemParams(discrimination(questionType), b, guessing(questionType));
    }

    public static final String IRT_2PL = "2PL";
    public static final String IRT_PARTIAL_CREDIT = "PARTIAL_CREDIT";

    public static String irtModelFor(String questionType) {
        return isWorkspaceType(questionType) ? IRT_PARTIAL_CREDIT : IRT_2PL;
    }

    public static boolean usesPartialCredit(String questionType) {
        return IRT_PARTIAL_CREDIT.equals(irtModelFor(questionType));
    }

    // Answered by typing, working or drawing: nothing to land on by luck, so BKT's guess is
    // near zero for these. CRITICAL_THINKING is how programming and diagram tasks are stored.
    private static final Set<String> TYPED_ANSWER_TYPES = Set.of(
            "SHORT_ANSWER", "DESCRIPTIVE", "PROBLEM_SOLVING", "PROGRAMMING", "DIAGRAM", "CRITICAL_THINKING");

    public static boolean isTypedAnswer(String questionType) {
        return questionType != null && TYPED_ANSWER_TYPES.contains(questionType.trim().toUpperCase());
    }

    public static boolean isMultipleChoice(String questionType) {
        return "MULTIPLE_CHOICE".equalsIgnoreCase(questionType) || "MCQ".equalsIgnoreCase(questionType)
                || "TRUE_FALSE".equalsIgnoreCase(questionType);
    }
}
