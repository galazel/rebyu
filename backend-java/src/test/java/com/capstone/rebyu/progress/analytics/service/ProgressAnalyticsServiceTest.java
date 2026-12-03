package com.capstone.rebyu.progress.analytics.service;

import com.capstone.rebyu.assessment.entity.AssessmentAttempt;
import com.capstone.rebyu.assessment.entity.AssessmentAttemptAnswer;
import com.capstone.rebyu.assessment.entity.AssessmentAttemptQuestion;
import com.capstone.rebyu.assessment.entity.Exam;
import com.capstone.rebyu.assessment.entity.ExamType;
import com.capstone.rebyu.assessment.entity.Question;
import com.capstone.rebyu.assessment.repository.AssessmentAttemptAnswerRepository;
import com.capstone.rebyu.assessment.repository.AssessmentAttemptQuestionRepository;
import com.capstone.rebyu.assessment.repository.AssessmentAttemptRepository;
import com.capstone.rebyu.assessment.repository.ExamRepository;
import com.capstone.rebyu.assessment.repository.QuestionRepository;
import com.capstone.rebyu.assessment.repository.QuestionSelectionView;
import com.capstone.rebyu.bkt.dto.ConfidenceView;
import com.capstone.rebyu.bkt.dto.LessonPriorityView;
import com.capstone.rebyu.bkt.dto.MasteryHistoryView;
import com.capstone.rebyu.bkt.service.BktEventFactory;
import com.capstone.rebyu.bkt.service.LearnerMasteryService;
import com.capstone.rebyu.certification.entity.Certification;
import com.capstone.rebyu.certification.entity.Lesson;
import com.capstone.rebyu.certification.entity.MajorCategory;
import com.capstone.rebyu.certification.entity.MiddleCategory;
import com.capstone.rebyu.certification.repository.CertificationRepository;
import com.capstone.rebyu.certification.repository.LessonRepository;
import com.capstone.rebyu.enrollment.entity.LearnerCertification;
import com.capstone.rebyu.enrollment.entity.InstitutionCertificationLearner;
import com.capstone.rebyu.enrollment.repository.LearnerCertificationRepository;
import com.capstone.rebyu.enrollment.repository.InstitutionCertificationLearnerRepository;
import com.capstone.rebyu.gamification.service.StreakService;
import com.capstone.rebyu.progress.entity.LearnerCompletedLesson;
import com.capstone.rebyu.progress.entity.LearnerCompletedLessonId;
import com.capstone.rebyu.progress.repository.LearnerCompletedLessonRepository;
import com.capstone.rebyu.progress.analytics.dto.ProgressAnalyticsDtos.ProgressAnalyticsResponse;
import com.capstone.rebyu.progress.analytics.dto.ProgressAnalyticsDtos.RecommendationRow;
import com.capstone.rebyu.progress.analytics.dto.ProgressAnalyticsDtos.TopicRow;
import jakarta.persistence.EntityNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ProgressAnalyticsServiceTest {

    private static final Long LEARNER_ID = 100L;
    private static final Long CERT_ID = 1L;

    private CertificationRepository certificationRepository;
    private LearnerCertificationRepository learnerCertificationRepository;
    private AssessmentAttemptRepository assessmentAttemptRepository;
    private AssessmentAttemptQuestionRepository attemptQuestionRepository;
    private AssessmentAttemptAnswerRepository attemptAnswerRepository;
    private QuestionRepository questionRepository;
    private ExamRepository examRepository;
    private StreakService streakService;
    private LessonRepository lessonRepository;
    private InstitutionCertificationLearnerRepository institutionCertificationLearnerRepository;
    private LearnerCompletedLessonRepository learnerCompletedLessonRepository;
    private LearnerMasteryService learnerMasteryService;
    private BktEventFactory bktEventFactory;

    private ProgressAnalyticsService service;

    @BeforeEach
    void setUp() {
        certificationRepository = mock(CertificationRepository.class);
        learnerCertificationRepository = mock(LearnerCertificationRepository.class);
        assessmentAttemptRepository = mock(AssessmentAttemptRepository.class);
        attemptQuestionRepository = mock(AssessmentAttemptQuestionRepository.class);
        attemptAnswerRepository = mock(AssessmentAttemptAnswerRepository.class);
        questionRepository = mock(QuestionRepository.class);
        examRepository = mock(ExamRepository.class);
        streakService = mock(StreakService.class);
        lessonRepository = mock(LessonRepository.class);
        institutionCertificationLearnerRepository = mock(InstitutionCertificationLearnerRepository.class);
        learnerCompletedLessonRepository = mock(LearnerCompletedLessonRepository.class);
        learnerMasteryService = mock(LearnerMasteryService.class);
        bktEventFactory = mock(BktEventFactory.class);

        service = new ProgressAnalyticsService(
                certificationRepository,
                learnerCertificationRepository,
                assessmentAttemptRepository,
                attemptQuestionRepository,
                attemptAnswerRepository,
                questionRepository,
                examRepository,
                streakService,
                lessonRepository,
                institutionCertificationLearnerRepository,
                learnerCompletedLessonRepository,
                learnerMasteryService,
                bktEventFactory,
                Runnable::run);

        when(certificationRepository.findById(CERT_ID)).thenReturn(Optional.of(certification(CERT_ID, "Cert")));
        when(learnerCertificationRepository.existsByLearner_LearnerIdAndCertification_CertificationIdAndStatus(
                eq(LEARNER_ID), eq(CERT_ID), eq(LearnerCertification.Status.active))).thenReturn(true);
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(CERT_ID), eq(AssessmentAttempt.Status.SUBMITTED))).thenReturn(List.of());
        when(institutionCertificationLearnerRepository
                .existsByLearner_LearnerIdAndInstitutionCert_Certification_CertificationIdAndStatus(
                        eq(LEARNER_ID), eq(CERT_ID), eq(InstitutionCertificationLearner.Status.active)))
                .thenReturn(false);
        when(examRepository.findWithTypeByCertificationIds(List.of(CERT_ID))).thenReturn(List.of());
        when(streakService.getStreak(LEARNER_ID))
                .thenReturn(new StreakService.StreakView(0, 0, null, null));
        stubOfficialLessons(List.of());
        when(learnerCompletedLessonRepository
                .findByLearner_LearnerIdAndLesson_MiddleCategory_MajorCategory_Certification_CertificationId(
                        LEARNER_ID, CERT_ID)).thenReturn(List.of());
        when(learnerMasteryService.getLessonPrioritiesForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.LessonPrioritiesResult(List.of(), true));
        when(learnerMasteryService.getConfidenceForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.ConfidenceResult(null, false));
        when(learnerMasteryService.getMasteryHistoryForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.MasteryHistoryResult(List.of(), true));
        when(learnerMasteryService.getReadiness(any())).thenReturn(Map.of("status", "TEMPORARILY_UNAVAILABLE"));
        when(bktEventFactory.normalizeDifficulty(any())).thenAnswer(inv -> {
            String value = inv.getArgument(0);
            return value == null ? "EASY" : value;
        });
        when(bktEventFactory.normalizeAssessmentType(anyString())).thenAnswer(inv -> inv.getArgument(0));
    }

    private Certification certification(Long id, String title) {
        Certification cert = new Certification();
        cert.setCertificationId(id);
        cert.setTitle(title);
        return cert;
    }

    private MiddleCategory middleCategory(Long id, String title, MajorCategory major) {
        MiddleCategory mc = new MiddleCategory();
        mc.setMiddleCategoryId(id);
        mc.setTitle(title);
        mc.setMajorCategory(major);
        return mc;
    }

    private MajorCategory majorCategory(Long id, String title) {
        MajorCategory major = new MajorCategory();
        major.setMajorCategoryId(id);
        major.setTitle(title);
        return major;
    }

    /** The service reads lessons as content-free placement rows; serve these lessons that way. */
    private void stubOfficialLessons(List<Lesson> lessons) {
        List<LessonRepository.LessonPlacementView> rows = lessons.stream()
                .map(l -> (LessonRepository.LessonPlacementView) new LessonRepository.LessonPlacementView() {
                    public Long getLessonId() { return l.getLessonId(); }
                    public String getName() { return l.getName(); }
                    public Long getMiddleCategoryId() { return l.getMiddleCategory().getMiddleCategoryId(); }
                    public String getMiddleTitle() { return l.getMiddleCategory().getTitle(); }
                    public Long getMajorCategoryId() {
                        return l.getMiddleCategory().getMajorCategory().getMajorCategoryId();
                    }
                    public String getMajorTitle() { return l.getMiddleCategory().getMajorCategory().getTitle(); }
                })
                .toList();
        when(lessonRepository.findOfficialPlacementsByCertificationId(CERT_ID)).thenReturn(rows);
    }

    private AssessmentAttemptAnswerRepository.AnsweredItemView answeredItem(
            Long attemptId, Long sourceQuestionId, String questionType, Boolean isCorrect, boolean pending) {
        return new AssessmentAttemptAnswerRepository.AnsweredItemView() {
            public Long getAttemptId() { return attemptId; }
            public Long getSourceQuestionId() { return sourceQuestionId; }
            public String getQuestionType() { return questionType; }
            public Boolean getIsCorrect() { return isCorrect; }
            public boolean getPending() { return pending; }
        };
    }

    private Lesson lesson(Long id, String name, MiddleCategory middleCategory) {
        Lesson lesson = new Lesson();
        lesson.setLessonId(id);
        lesson.setName(name);
        lesson.setMiddleCategory(middleCategory);
        return lesson;
    }

    private ExamType examType(String text) {
        return ExamType.builder().examTypeId(1L).examTypeText(text).build();
    }

    private Exam exam(String title, String examTypeText) {
        return Exam.builder().examId(1L).title(title).examType(examType(examTypeText)).build();
    }

    private AssessmentAttempt attempt(Long id, Exam exam, BigDecimal percentage, boolean passed, LocalDateTime submittedAt) {
        return AssessmentAttempt.builder()
                .assessmentAttemptId(id)
                .exam(exam)
                .learnerId(LEARNER_ID)
                .attemptNumber(1)
                .status(AssessmentAttempt.Status.SUBMITTED)
                .startedAt(submittedAt.minusMinutes(10))
                .submittedAt(submittedAt)
                .percentage(percentage)
                .passed(passed)
                .build();
    }

    private AssessmentAttemptQuestion attemptQuestion(Long id, AssessmentAttempt attempt, Long sourceQuestionId,
                                                        String questionType, Long lessonId) {
        return AssessmentAttemptQuestion.builder()
                .attemptQuestionId(id)
                .attempt(attempt)
                .sourceQuestionId(sourceQuestionId)
                .questionType(questionType)
                .questionTextSnapshot("text")
                .displayOrder(1)
                .points(BigDecimal.ONE)
                .lessonId(lessonId)
                .build();
    }

    private AssessmentAttemptAnswer answer(AssessmentAttemptQuestion question, Boolean isCorrect, boolean pending) {
        return AssessmentAttemptAnswer.builder()
                .attemptAnswerId(question.getAttemptQuestionId() + 1000)
                .attempt(question.getAttempt())
                .attemptQuestion(question)
                .isCorrect(isCorrect)
                .pendingManualEvaluation(pending)
                .build();
    }

    private QuestionSelectionView difficultyView(Long id, String difficulty) {
        return new QuestionSelectionView() {
            @Override public Long getQuestionId() { return id; }
            @Override public Long getLessonId() { return null; }
            @Override public String getDifficultyLevel() { return difficulty; }
            @Override public String getQuestionText() { return "q"; }
            @Override public Long getOwnerDepartmentId() { return null; }
            @Override public String getQuestionType() { return "MULTIPLE_CHOICE"; }
            @Override public Double getIrtDifficulty() { return null; }
        };
    }

    private LessonPriorityView priority(Long lessonId, String title, Double mastery, String tag, Integer evidenceCount) {
        return new LessonPriorityView(lessonId, title, null, null, mastery, null, null, tag, tag,
                null, List.of(), null, null, evidenceCount, null);
    }

    private LearnerCompletedLesson completedLesson(Long lessonId, Lesson lessonEntity) {
        LearnerCompletedLessonId id = new LearnerCompletedLessonId();
        id.setLearnerId(LEARNER_ID);
        id.setLessonId(lessonId);
        return LearnerCompletedLesson.builder().id(id).lesson(lessonEntity).completedAt(LocalDateTime.now()).build();
    }

    @Test
    void noAssessmentsNoChallenges_returnsZerosNotFakeData() {
        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertFalse(response.hasAssessmentActivity());
        assertFalse(response.hasChallengeActivity());
        assertEquals(0, response.totalAssessmentAttempts());
        assertEquals(0, response.totalChallengeAttempts());
        assertNull(response.averageAssessmentScore());
        assertNull(response.averageChallengeScore());
        assertEquals(0, response.totalCorrectAnswers());
        assertEquals(0, response.totalIncorrectAnswers());
        assertNull(response.overallMasteryPercentage());
        assertTrue(response.weakestTopics().isEmpty());
        assertTrue(response.recentActivity().isEmpty());
    }

    @Test
    void withSubmittedAttempts_computesAverageScoreAndTotals() {
        Exam examA = exam("Diagnostic", "DIAGNOSTIC");
        AssessmentAttempt a1 = attempt(1L, examA, new BigDecimal("80.00"), true, LocalDateTime.now().minusDays(1));
        AssessmentAttempt a2 = attempt(2L, examA, new BigDecimal("60.00"), false, LocalDateTime.now());
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(CERT_ID), eq(AssessmentAttempt.Status.SUBMITTED)))
                .thenReturn(List.of(a1, a2));
        when(attemptQuestionRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());
        when(attemptAnswerRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertTrue(response.hasAssessmentActivity());
        assertEquals(2, response.totalAssessmentAttempts());
        assertEquals(70.0, response.averageAssessmentScore());
        assertEquals(2, response.scoreTrend().size());
        assertEquals(1L, response.scoreTrend().get(0).assessmentAttemptId());
    }

    @Test
    void withSubmittedChallengeRuns_computesChallengeStats() {
        Exam arena = exam("CodeStrike", "CHALLENGE");
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(CERT_ID), eq(AssessmentAttempt.Status.SUBMITTED)))
                .thenReturn(List.of(
                        attempt(1L, arena, new BigDecimal("90.00"), true, LocalDateTime.now()),
                        attempt(2L, arena, new BigDecimal("40.00"), false, LocalDateTime.now())));
        when(attemptQuestionRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());
        when(attemptAnswerRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertTrue(response.hasChallengeActivity());
        assertEquals(2, response.totalChallengeAttempts());
        assertEquals(65.0, response.averageChallengeScore());
        assertTrue(response.challengeStatsCertificationScoped());
    }

    @Test
    void withLessonPriorities_computesOverallMasteryFromAssessedOnly() {
        MajorCategory major = majorCategory(1L, "Major");
        MiddleCategory middle = middleCategory(1L, "Middle", major);
        Lesson lessonA = lesson(10L, "Lesson A", middle);
        Lesson lessonB = lesson(11L, "Lesson B", middle);
        stubOfficialLessons(List.of(lessonA, lessonB));
        when(learnerMasteryService.getLessonPrioritiesForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.LessonPrioritiesResult(
                        List.of(priority(10L, "Lesson A", 0.9, "STRONG", 5)), true));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(90.0, response.overallMasteryPercentage());
        assertEquals(1, response.masteredTopicCount());
        assertEquals(1, response.unassessedTopicCount());
    }

    @Test
    void lessonsWithNoPriorityRow_countUnassessedNotZeroMastery() {
        MajorCategory major = majorCategory(1L, "Major");
        MiddleCategory middle = middleCategory(1L, "Middle", major);
        Lesson onlyLesson = lesson(20L, "Untouched", middle);
        stubOfficialLessons(List.of(onlyLesson));
        when(learnerMasteryService.getLessonPrioritiesForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.LessonPrioritiesResult(List.of(), true));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(1, response.unassessedTopicCount());
        assertEquals(0, response.weakTopicCount());
        assertNull(response.overallMasteryPercentage());
    }

    @Test
    void differentCertificationId_returnsIsolatedDataPerCertification() {
        Long otherCertId = 2L;
        when(certificationRepository.findById(otherCertId))
                .thenReturn(Optional.of(certification(otherCertId, "Other Cert")));
        when(learnerCertificationRepository.existsByLearner_LearnerIdAndCertification_CertificationIdAndStatus(
                eq(LEARNER_ID), eq(otherCertId), eq(LearnerCertification.Status.active))).thenReturn(true);
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(otherCertId), eq(AssessmentAttempt.Status.SUBMITTED))).thenReturn(List.of());
        when(institutionCertificationLearnerRepository
                .existsByLearner_LearnerIdAndInstitutionCert_Certification_CertificationIdAndStatus(
                        eq(LEARNER_ID), eq(CERT_ID), eq(InstitutionCertificationLearner.Status.active)))
                .thenReturn(false);
        when(examRepository.findWithTypeByCertificationIds(List.of(CERT_ID))).thenReturn(List.of());
        when(streakService.getStreak(LEARNER_ID))
                .thenReturn(new StreakService.StreakView(0, 0, null, null));
        when(lessonRepository.findByMiddleCategory_MajorCategory_Certification_CertificationIdAndMiddleCategory_MajorCategory_OwnerDepartmentIsNull(otherCertId)).thenReturn(List.of());
        when(learnerCompletedLessonRepository
                .findByLearner_LearnerIdAndLesson_MiddleCategory_MajorCategory_Certification_CertificationId(
                        LEARNER_ID, otherCertId)).thenReturn(List.of());
        when(learnerMasteryService.getLessonPrioritiesForAnalytics(LEARNER_ID, otherCertId))
                .thenReturn(new LearnerMasteryService.LessonPrioritiesResult(List.of(), true));
        when(learnerMasteryService.getConfidenceForAnalytics(LEARNER_ID, otherCertId))
                .thenReturn(new LearnerMasteryService.ConfidenceResult(null, false));
        when(learnerMasteryService.getMasteryHistoryForAnalytics(LEARNER_ID, otherCertId))
                .thenReturn(new LearnerMasteryService.MasteryHistoryResult(List.of(), true));

        ProgressAnalyticsResponse first = service.getProgressAnalytics(LEARNER_ID, CERT_ID);
        ProgressAnalyticsResponse second = service.getProgressAnalytics(LEARNER_ID, otherCertId);

        assertEquals(CERT_ID, first.certificationId());
        assertEquals(otherCertId, second.certificationId());
        assertEquals("Cert", first.certificationTitle());
        assertEquals("Other Cert", second.certificationTitle());
    }

    @Test
    void categoryRollup_averagesOnlyAssessedLessonsPerMiddleAndMajor() {
        MajorCategory major = majorCategory(1L, "Major");
        MiddleCategory middle = middleCategory(1L, "Middle", major);
        Lesson assessed = lesson(30L, "Assessed", middle);
        Lesson unassessed = lesson(31L, "Unassessed", middle);
        stubOfficialLessons(List.of(assessed, unassessed));
        when(learnerMasteryService.getLessonPrioritiesForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.LessonPrioritiesResult(
                        List.of(priority(30L, "Assessed", 0.6, "MEDIUM_PRIORITY", 3)), true));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(1, response.categoryMastery().size());
        var majorRow = response.categoryMastery().get(0);
        assertEquals(60.0, majorRow.masteryPercentage());
        assertEquals(2, majorRow.totalLessonCount());
        assertEquals(1, majorRow.assessedLessonCount());
        assertEquals(1, majorRow.children().size());
    }

    @Test
    void weakestAndStrongestTopics_sortByMasteryProbabilityCorrectly() {
        when(learnerMasteryService.getLessonPrioritiesForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.LessonPrioritiesResult(List.of(
                        priority(1L, "Highest priority weak", 0.2, "HIGHEST_PRIORITY", 3),
                        priority(2L, "Merely weak", 0.5, "MEDIUM_PRIORITY", 3),
                        priority(3L, "Strong", 0.95, "STRONG", 5),
                        priority(4L, "No evidence", 0.99, "STRONG", 0)
                ), true));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        List<TopicRow> weakest = response.weakestTopics();
        assertEquals(1L, weakest.get(0).lessonId());
        assertEquals(2L, weakest.get(1).lessonId());

        List<TopicRow> strongest = response.strongestTopics();
        assertEquals(3L, strongest.get(0).lessonId());
        assertTrue(strongest.stream().noneMatch(t -> t.lessonId().equals(4L)));
    }

    @Test
    void performanceBuckets_excludePendingAndUnansweredAndGroupByRawKeys() {
        Exam quizExam = exam("Quiz 1", "QUIZ");
        AssessmentAttempt attempt = attempt(1L, quizExam, new BigDecimal("50.00"), false, LocalDateTime.now());
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(CERT_ID), eq(AssessmentAttempt.Status.SUBMITTED)))
                .thenReturn(List.of(attempt));

        // The unanswered item has no answer row, so the answered-items query never returns it.
        when(attemptAnswerRepository.findAnsweredItemsByAttemptIds(any())).thenReturn(List.of(
                answeredItem(1L, 101L, "MULTIPLE_CHOICE", true, false),
                answeredItem(1L, 102L, "SHORT_ANSWER", false, false),
                answeredItem(1L, 103L, "DESCRIPTIVE", null, true)
        ));
        when(questionRepository.findSelectionViewsByIdIn(any())).thenReturn(List.of(
                difficultyView(101L, "EASY"), difficultyView(102L, "HARD"),
                difficultyView(103L, "EASY"), difficultyView(104L, "EASY")));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(1, response.totalCorrectAnswers());
        assertEquals(1, response.totalIncorrectAnswers());
        var difficultyBucket = response.performanceByDifficulty().stream()
                .filter(b -> b.bucketKey().equals("EASY")).findFirst().orElseThrow();
        assertEquals(1, difficultyBucket.totalAnswered());
        var assessmentTypeBucket = response.performanceByAssessmentType().stream()
                .filter(b -> b.bucketKey().equals("QUIZ")).findFirst().orElseThrow();
        assertEquals(2, assessmentTypeBucket.totalAnswered());
    }

    @Test
    void masteryTrend_mapsHistoryViewsPreservingOrder() {
        MasteryHistoryView event = new MasteryHistoryView(
                "evt-1", LEARNER_ID, CERT_ID, 10L, 0.4, 0.55, "developing", "good",
                true, "LESSON_QUIZ", "EASY", "2026-01-01T10:00:00");
        when(learnerMasteryService.getMasteryHistoryForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.MasteryHistoryResult(List.of(event), true));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(1, response.masteryTrend().size());
        assertEquals(0.4, response.masteryTrend().get(0).previousMastery());
        assertEquals(0.55, response.masteryTrend().get(0).newMastery());
    }

    @Test
    void scoreTrend_sortsSubmittedAttemptsAscendingBySubmittedAt() {
        Exam examA = exam("Exam", "MOCK_EXAM");
        AssessmentAttempt later = attempt(2L, examA, new BigDecimal("70.00"), true, LocalDateTime.now());
        AssessmentAttempt earlier = attempt(1L, examA, new BigDecimal("60.00"), false, LocalDateTime.now().minusDays(3));
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(CERT_ID), eq(AssessmentAttempt.Status.SUBMITTED)))
                .thenReturn(List.of(later, earlier));
        when(attemptQuestionRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());
        when(attemptAnswerRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(1L, response.scoreTrend().get(0).assessmentAttemptId());
        assertEquals(2L, response.scoreTrend().get(1).assessmentAttemptId());
    }

    @Test
    void recentActivity_mergesAssessmentsAndChallengesSortedDescending() {
        Exam examA = exam("Exam", "MOCK_EXAM");
        AssessmentAttempt oldAttempt = attempt(1L, examA, new BigDecimal("70.00"), true, LocalDateTime.now().minusDays(5));
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(CERT_ID), eq(AssessmentAttempt.Status.SUBMITTED)))
                .thenReturn(List.of(oldAttempt, attempt(2L, exam("Blueprint", "CHALLENGE"),
                        new BigDecimal("80.00"), true, LocalDateTime.now())));
        when(attemptQuestionRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());
        when(attemptAnswerRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(2, response.recentActivity().size());
        assertEquals("CHALLENGE", response.recentActivity().get(0).activityType());
        assertEquals("ASSESSMENT", response.recentActivity().get(1).activityType());
    }

    @Test
    void recommendations_prioritizesHighestPriorityBeforeOtherTiers() {
        when(learnerMasteryService.getLessonPrioritiesForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.LessonPrioritiesResult(List.of(
                        priority(1L, "Urgent", 0.1, "HIGHEST_PRIORITY", 3),
                        priority(2L, "High", 0.5, "HIGH_PRIORITY", 3),
                        priority(3L, "Medium", 0.6, "MEDIUM_PRIORITY", 3)
                ), true));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        List<RecommendationRow> recs = response.recommendedTopics();
        assertEquals(1L, recs.get(0).lessonId());
        assertEquals("HIGHEST_PRIORITY", recs.get(0).priorityTag());
        assertTrue(recs.stream().anyMatch(r -> r.lessonId().equals(2L)));
        assertTrue(recs.stream().anyMatch(r -> r.lessonId().equals(3L)));
    }

    @Test
    void learnerNotEnrolledInCertification_throwsEntityNotFoundException() {
        when(learnerCertificationRepository.existsByLearner_LearnerIdAndCertification_CertificationIdAndStatus(
                eq(LEARNER_ID), eq(CERT_ID), eq(LearnerCertification.Status.active))).thenReturn(false);

        assertThrows(EntityNotFoundException.class, () -> service.getProgressAnalytics(LEARNER_ID, CERT_ID));
    }

    @Test
    void certificationDoesNotExist_throwsEntityNotFoundException() {
        when(certificationRepository.findById(CERT_ID)).thenReturn(Optional.empty());

        assertThrows(EntityNotFoundException.class, () -> service.getProgressAnalytics(LEARNER_ID, CERT_ID));
    }

    @Test
    void zeroAttemptsAndZeroLessons_neverThrowsDivisionByZero() {
        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(0, response.totalLessonCount());
        assertNull(response.completionPercentage());
        assertTrue(response.categoryMastery().isEmpty());
        assertTrue(response.performanceByDifficulty().isEmpty());
    }

    @Test
    void bktThrowsServiceException_marksBktAvailableFalseAndTopicCountsZero() {
        when(learnerMasteryService.getLessonPrioritiesForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.LessonPrioritiesResult(List.of(), false));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertFalse(response.bktAvailable());
        assertEquals(0, response.masteredTopicCount());
        assertNull(response.overallMasteryPercentage());
    }

    @Test
    void confidenceAndReadiness_bothIndependentlyNullSafeWhenUnavailable() {
        when(learnerMasteryService.getConfidenceForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.ConfidenceResult(null, false));
        when(learnerMasteryService.getReadiness(any())).thenReturn(Map.of("status", "TEMPORARILY_UNAVAILABLE"));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertNull(response.confidencePercentage());
        assertNull(response.readinessPercentage());
    }

    @Test
    void confidence_realValueSurfacedWhenAvailable() {
        ConfidenceView confidence = new ConfidenceView(LEARNER_ID, CERT_ID, 72.5, 0.7, 2, 3, 1, 1, 7, 100.0);
        when(learnerMasteryService.getConfidenceForAnalytics(LEARNER_ID, CERT_ID))
                .thenReturn(new LearnerMasteryService.ConfidenceResult(confidence, true));

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertEquals(72.5, response.confidencePercentage());
    }

    @Test
    void challengeAnswerBreakdown_alwaysUnavailableNeverFabricated() {
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(CERT_ID), eq(AssessmentAttempt.Status.SUBMITTED)))
                .thenReturn(List.of(attempt(1L, exam("CodeStrike", "CHALLENGE"), new BigDecimal("90.00"), true, LocalDateTime.now())));
        when(attemptQuestionRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());
        when(attemptAnswerRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());

        ProgressAnalyticsResponse response = service.getProgressAnalytics(LEARNER_ID, CERT_ID);

        assertFalse(response.challengeAnswerBreakdownAvailable());
        assertEquals(0, response.totalCorrectAnswers());
    }

    @Test
    void sameLearnerCert_secondCallReflectsNewlyAddedAttempt() {
        ProgressAnalyticsResponse before = service.getProgressAnalytics(LEARNER_ID, CERT_ID);
        assertEquals(0, before.totalAssessmentAttempts());

        Exam examA = exam("Diagnostic", "DIAGNOSTIC");
        AssessmentAttempt newAttempt = attempt(1L, examA, new BigDecimal("88.00"), true, LocalDateTime.now());
        when(assessmentAttemptRepository.findWithExamByLearnerAndCertification(
                eq(LEARNER_ID), eq(CERT_ID), eq(AssessmentAttempt.Status.SUBMITTED)))
                .thenReturn(List.of(newAttempt));
        when(attemptQuestionRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());
        when(attemptAnswerRepository.findByAttempt_AssessmentAttemptIdIn(any())).thenReturn(List.of());

        ProgressAnalyticsResponse after = service.getProgressAnalytics(LEARNER_ID, CERT_ID);
        assertEquals(1, after.totalAssessmentAttempts());
    }
}
