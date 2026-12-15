package com.capstone.rebyu.progress.analytics.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class ProgressAnalyticsDtos {

    private ProgressAnalyticsDtos() {
    }

    public record ProgressAnalyticsResponse(
            Long learnerId,
            Long certificationId,
            String certificationTitle,
            LocalDateTime generatedAt,

            boolean bktAvailable,
            boolean hasAssessmentActivity,
            boolean hasChallengeActivity,

            Double overallMasteryPercentage,
            Double confidencePercentage,
            Double readinessPercentage,

            int masteredTopicCount,
            int weakTopicCount,
            int unassessedTopicCount,
            int highestPriorityTopicCount,

            int totalLessonCount,
            int completedLessonCount,
            Double completionPercentage,

            int totalAssessmentCount,
            int passedAssessmentCount,

            int totalAssessmentAttempts,
            int totalChallengeAttempts,
            boolean challengeStatsCertificationScoped,

            Double averageAssessmentScore,
            Double averageChallengeScore,

            int totalCorrectAnswers,
            int totalIncorrectAnswers,
            boolean challengeAnswerBreakdownAvailable,

            List<RecentActivityItem> recentActivity,
            List<MasteryTrendPoint> masteryTrend,
            List<ScoreTrendPoint> scoreTrend,

            List<PerformanceBucket> performanceByDifficulty,
            List<PerformanceBucket> performanceByQuestionType,
            List<PerformanceBucket> performanceByAssessmentType,

            List<CategoryMasteryRow> categoryMastery,

            List<TopicRow> weakestTopics,
            List<TopicRow> strongestTopics,
            List<RecommendationRow> recommendedTopics,

            List<TopicRow> lessonPriorities,

            /** The window asked for, and which figures it moved. */
            AnalyticsWindow window
    ) {
    }

    /**
     * What a date range did and did not change.
     *
     * A window scopes what the learner did; it cannot scope what the learner
     * knows, because mastery and readiness are running estimates with no stored
     * history here. `scoped` and `current` name both sets so a reader is never
     * left guessing which a figure belongs to.
     */
    public record AnalyticsWindow(
            java.time.LocalDate from,
            java.time.LocalDate to,
            boolean bounded,
            List<String> scoped,
            List<String> current
    ) {
    }

    public record RecentActivityItem(
            String activityType,
            String title,
            LocalDateTime occurredAt,
            Double scorePercentage,
            Boolean passed
    ) {
    }

    public record MasteryTrendPoint(
            LocalDateTime occurredAt,
            Long lessonId,
            String lessonTitle,
            Double previousMastery,
            Double newMastery,
            String newMasteryLevel,
            String assessmentType
    ) {
    }

    public record ScoreTrendPoint(
            Long assessmentAttemptId,
            Long examId,
            Integer attemptNumber,
            LocalDateTime submittedAt,
            String assessmentTitle,
            String assessmentType,
            BigDecimal percentage,
            Boolean passed,
            Integer correctCount,
            Integer itemCount
    ) {
    }

    public record PerformanceBucket(
            String bucketKey,
            int totalAnswered,
            int correctAnswers,
            int incorrectAnswers,
            Double accuracyPercentage
    ) {
    }

    public record CategoryMasteryRow(
            Long categoryId,
            String title,
            String categoryLevel,
            Double masteryPercentage,
            String masteryLevel,
            String priorityCode,
            int assessedLessonCount,
            int totalLessonCount,
            int completedLessonCount,
            int weakLessonCount,
            int highestPriorityLessonCount,
            List<CategoryMasteryRow> children
    ) {
    }

    public record TopicRow(
            Long lessonId,
            String lessonTitle,
            Long categoryId,
            String categoryTitle,
            Double masteryPercentage,
            String priorityTag,
            Integer evidenceCount,
            String lastUpdated
    ) {
    }

    public record RecommendationRow(
            Long lessonId,
            String lessonTitle,
            String reason,
            String recommendedAction,
            String priorityTag
    ) {
    }
}
