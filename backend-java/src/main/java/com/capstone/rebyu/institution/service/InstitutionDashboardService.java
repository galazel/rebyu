package com.capstone.rebyu.institution.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class InstitutionDashboardService {

    private static final int SUPPORT_THRESHOLD = 30;

    private final JdbcTemplate jdbc;


    public record RangeDto(LocalDate from, LocalDate to, String granularity) {}

    public record SummaryDto(
            int learners,
            int enrollments,
            int completed,
            int inProgress,
            int notStarted,
            int needingSupport,
            BigDecimal averageProgress,
            int seatsTotal,
            int seatsUsed,
            int activeLearners,
            long lessonsCompleted,
            long gradedAttempts,
            long passedAttempts,
            Integer passRate,
            Integer averageScore,
            int atRisk,
            int dormant,
            int learnersNotStarted) {}

    public record CertificationDto(
            Long institutionCertId,
            Long certificationId,
            String title,
            String status,
            LocalDate accessStartDate,
            LocalDate accessExpiryDate,
            int totalSlots,
            int seatsUsed,
            int departmentSlots) {}

    public record DepartmentDto(
            Long departmentId,
            String name,
            Long institutionCertId,
            String certificationTitle,
            Integer allottedSlots,
            int enrolled,
            BigDecimal averageProgress,
            int completed,
            int inProgress,
            int notStarted,
            long lessonsCompleted,
            long gradedAttempts,
            Integer passRate,
            Integer averageScore) {}

    public record EnrollmentDto(
            Long learnerId,
            String name,
            Long institutionCertId,
            String certificationTitle,
            Long departmentId,
            String departmentName,
            String status,
            BigDecimal progress,
            long lessonsCompleted,
            long gradedAttempts,
            Integer passRate,
            Integer averageScore,
            LocalDateTime lastActivityAt,
            /** When the certification badge was earned; null until it is. */
            LocalDateTime completedAt) {}

    public record ProgressBucketDto(String label, int enrollments) {}

    public record TrendPointDto(LocalDateTime bucket, long gradedAttempts, long lessonsCompleted, long activeLearners) {}

    public record InvitationDto(Long invitationId, String email, String name, String status, LocalDateTime sentAt) {}

    public record InvitationsDto(int pending, List<InvitationDto> recent) {}

    public record InstitutionDashboardDto(
            RangeDto range,
            SummaryDto summary,
            List<CertificationDto> certifications,
            List<DepartmentDto> departments,
            List<EnrollmentDto> enrollments,
            List<ProgressBucketDto> progressBuckets,
            List<TrendPointDto> trend,
            InvitationsDto invitations) {}


    private static final String ROSTER = """
            roster AS (
              SELECT icl.learner_id, ic.certification_id
                FROM institution_certification_learners icl
                JOIN institution_certificates ic ON ic.institution_cert_id = icl.institution_cert_id
               WHERE ic.institution_id = ? AND icl.status IN ('active', 'completed')
               GROUP BY icl.learner_id, ic.certification_id
            )""";

    private record Enrollment(
            long enrollmentId, long learnerId, long institutionCertId, long certificationId,
            String certificationTitle, String status, BigDecimal progress, boolean completed,
            LocalDateTime completedAt,
            String name, Long departmentId, String departmentName) {}

    private record Tally(long attempts, long passed, double scoreSum, long scored, long lessons, LocalDateTime last) {
        static final Tally EMPTY = new Tally(0, 0, 0, 0, 0, null);

        Tally plus(Tally o) {
            LocalDateTime latest = last == null ? o.last : o.last == null ? last : (last.isAfter(o.last) ? last : o.last);
            return new Tally(attempts + o.attempts, passed + o.passed, scoreSum + o.scoreSum,
                    scored + o.scored, lessons + o.lessons, latest);
        }

        Integer passRate() {
            return attempts == 0 ? null : (int) Math.round(passed * 100.0 / attempts);
        }

        Integer averageScore() {
            return scored == 0 ? null : (int) Math.round(scoreSum / scored);
        }
    }

    public InstitutionDashboardDto dashboard(Long institutionId, LocalDate from, LocalDate to) {
        LocalDate today = LocalDate.now();
        if (to == null) to = from == null ? LocalDate.of(today.getYear(), 12, 31) : from;
        if (from == null) from = LocalDate.of(to.getYear(), 1, 1);
        if (to.isBefore(from)) {
            LocalDate swap = from;
            from = to;
            to = swap;
        }
        LocalDateTime start = from.atStartOfDay();
        LocalDateTime end = to.plusDays(1).atStartOfDay();
        long days = ChronoUnit.DAYS.between(from, to) + 1;
        String unit = days <= 1 ? "hour" : days <= 62 ? "day" : "month";

        List<CertificationDto> certRows = certifications(institutionId);
        List<Enrollment> roster = enrollments(institutionId);
        List<Object[]> departmentRows = departments(institutionId);
        Map<String, Tally> tallies = tallies(institutionId, start, end);
        List<TrendPointDto> trend = trend(institutionId, start, end, unit);
        InvitationsDto invitations = invitations(institutionId);

        List<EnrollmentDto> enrollmentDtos = new ArrayList<>();
        Map<Long, Tally> byEnrollment = new HashMap<>();
        for (Enrollment e : roster) {
            Tally t = tallies.getOrDefault(e.learnerId + ":" + e.certificationId, Tally.EMPTY);
            byEnrollment.put(e.enrollmentId, t);
            enrollmentDtos.add(new EnrollmentDto(
                    e.learnerId, e.name, e.institutionCertId, e.certificationTitle,
                    e.departmentId, e.departmentName, e.completed ? "completed" : "active",
                    e.progress, t.lessons, t.attempts, t.passRate(), t.averageScore(), t.last,
                    e.completedAt()));
        }
        enrollmentDtos.sort(Comparator.comparing(EnrollmentDto::progress).thenComparing(EnrollmentDto::name,
                Comparator.nullsLast(String::compareToIgnoreCase)));

        Set<Long> learners = new HashSet<>();
        Set<Long> activeLearners = new HashSet<>();
        int completed = 0, notStarted = 0, inProgress = 0, needingSupport = 0;
        BigDecimal progressSum = BigDecimal.ZERO;
        Tally total = Tally.EMPTY;
        for (Enrollment e : roster) {
            learners.add(e.learnerId);
            Tally t = byEnrollment.get(e.enrollmentId);
            if (t.attempts > 0 || t.lessons > 0) activeLearners.add(e.learnerId);
            total = total.plus(t);
            progressSum = progressSum.add(e.progress);
            switch (stage(e)) {
                case "completed" -> completed++;
                case "notStarted" -> notStarted++;
                default -> inProgress++;
            }
            if (!e.completed && e.progress.compareTo(BigDecimal.valueOf(SUPPORT_THRESHOLD)) < 0) needingSupport++;
        }
        int seatsTotal = certRows.stream().filter(c -> "active".equals(c.status())).mapToInt(CertificationDto::totalSlots).sum();
        int seatsUsed = certRows.stream().filter(c -> "active".equals(c.status())).mapToInt(CertificationDto::seatsUsed).sum();

        // Needing support = the department pages' "needs a check-in": at risk, gone quiet
        // or not started (per learner, over the period), so both portals agree.
        Map<Long, List<Enrollment>> perLearner = new LinkedHashMap<>();
        for (Enrollment e : roster) perLearner.computeIfAbsent(e.learnerId, k -> new ArrayList<>()).add(e);
        int atRisk = 0, dormant = 0, learnersNotStarted = 0;
        LocalDateTime now = LocalDateTime.now();
        for (var entry : perLearner.entrySet()) {
            Tally t = Tally.EMPTY;
            int done = 0;
            BigDecimal progress = BigDecimal.ZERO;
            for (Enrollment e : entry.getValue()) {
                t = t.plus(byEnrollment.get(e.enrollmentId));
                if (e.completed) done++;
                progress = progress.add(e.progress);
            }
            var member = new com.capstone.rebyu.institution.dto.InstitutionLearningStatsDtos.MemberLearningStatsDto(
                    entry.getKey(), null, null, entry.getValue().size(), entry.getValue().size(), done,
                    progress.divide(BigDecimal.valueOf(entry.getValue().size()), 1, RoundingMode.HALF_UP),
                    t.lessons, t.attempts, t.passed, t.passRate(), t.averageScore(), t.last);
            switch (DepartmentOverviewService.statusOf(member, now)) {
                case at_risk -> atRisk++;
                case dormant -> dormant++;
                case not_started -> learnersNotStarted++;
                default -> { }
            }
        }
        needingSupport = atRisk + dormant + learnersNotStarted;

        SummaryDto summary = new SummaryDto(
                learners.size(), roster.size(), completed, inProgress, notStarted, needingSupport,
                roster.isEmpty() ? null : progressSum.divide(BigDecimal.valueOf(roster.size()), 1, RoundingMode.HALF_UP),
                seatsTotal, seatsUsed, activeLearners.size(),
                total.lessons, total.attempts, total.passed, total.passRate(), total.averageScore(),
                atRisk, dormant, learnersNotStarted);

        Map<Long, List<Enrollment>> byDepartment = new LinkedHashMap<>();
        List<Enrollment> unassigned = new ArrayList<>();
        for (Enrollment e : roster) {
            if (e.departmentId == null) unassigned.add(e);
            else byDepartment.computeIfAbsent(e.departmentId, k -> new ArrayList<>()).add(e);
        }
        List<DepartmentDto> departmentDtos = new ArrayList<>();
        for (Object[] d : departmentRows) {
            Long id = (Long) d[0];
            departmentDtos.add(department(id, (String) d[1], (Long) d[2], (String) d[3], (Integer) d[4],
                    byDepartment.getOrDefault(id, List.of()), byEnrollment));
        }
        if (!unassigned.isEmpty()) {
            departmentDtos.add(department(null, "Not in a department", null, null, null, unassigned, byEnrollment));
        }

        int[] buckets = new int[4];
        for (Enrollment e : roster) {
            double p = e.progress.doubleValue();
            buckets[p <= 25 ? 0 : p <= 50 ? 1 : p <= 75 ? 2 : 3]++;
        }
        List<ProgressBucketDto> progressBuckets = List.of(
                new ProgressBucketDto("0-25%", buckets[0]),
                new ProgressBucketDto("26-50%", buckets[1]),
                new ProgressBucketDto("51-75%", buckets[2]),
                new ProgressBucketDto("76-100%", buckets[3]));

        return new InstitutionDashboardDto(
                new RangeDto(from, to, unit),
                summary, certRows, departmentDtos, enrollmentDtos, progressBuckets,
                zeroFill(trend, start, end, unit), invitations);
    }

    private static String stage(Enrollment e) {
        if (e.completed) return "completed";
        return e.progress.signum() == 0 ? "notStarted" : "inProgress";
    }

    private DepartmentDto department(Long id, String name, Long institutionCertId, String certTitle,
                                     Integer slots, List<Enrollment> members, Map<Long, Tally> byEnrollment) {
        int completed = 0, notStarted = 0, inProgress = 0;
        BigDecimal sum = BigDecimal.ZERO;
        Tally t = Tally.EMPTY;
        for (Enrollment e : members) {
            sum = sum.add(e.progress);
            t = t.plus(byEnrollment.get(e.enrollmentId));
            switch (stage(e)) {
                case "completed" -> completed++;
                case "notStarted" -> notStarted++;
                default -> inProgress++;
            }
        }
        return new DepartmentDto(id, name, institutionCertId, certTitle, slots, members.size(),
                members.isEmpty() ? null : sum.divide(BigDecimal.valueOf(members.size()), 1, RoundingMode.HALF_UP),
                completed, inProgress, notStarted, t.lessons, t.attempts, t.passRate(), t.averageScore());
    }

    private List<CertificationDto> certifications(Long institutionId) {
        return jdbc.query("""
                SELECT ic.institution_cert_id, ic.certification_id, c.title, ic.status,
                       ic.access_start_date, ic.access_expiry_date, ic.total_slots,
                       -- The seat counter itself: enrolled learners plus seats held by pending
                       -- invitations. The department-head page and the invite gate read the same.
                       coalesce(ic.used_slots, 0) AS seats_used,
                       (CASE WHEN EXISTS (SELECT 1 FROM department_certifications dc
                                            JOIN departments d ON d.department_id = dc.department_id
                                           WHERE dc.institution_cert_id = ic.institution_cert_id
                                             AND d.status = 'active')
                             THEN ic.total_slots ELSE 0 END) AS dept_slots
                  FROM institution_certificates ic
                  JOIN certifications c ON c.certification_id = ic.certification_id
                 WHERE ic.institution_id = ?
                 ORDER BY c.title""",
                (rs, i) -> new CertificationDto(
                        rs.getLong("institution_cert_id"),
                        rs.getLong("certification_id"),
                        rs.getString("title"),
                        rs.getString("status"),
                        rs.getObject("access_start_date", LocalDate.class),
                        rs.getObject("access_expiry_date", LocalDate.class),
                        rs.getInt("total_slots"),
                        rs.getInt("seats_used"),
                        rs.getInt("dept_slots")),
                institutionId);
    }

    private List<Enrollment> enrollments(Long institutionId) {
        List<Enrollment> rows = jdbc.query("""
                SELECT DISTINCT ON (icl.institution_cert_learner_id)
                       icl.institution_cert_learner_id, icl.learner_id, icl.institution_cert_id,
                       ic.certification_id, c.title, icl.status, icl.progress_percentage, icl.completed_at,
                       l.first_name, l.last_name, l.username,
                       d.department_id, d.department_name
                  FROM institution_certification_learners icl
                  JOIN institution_certificates ic ON ic.institution_cert_id = icl.institution_cert_id
                  JOIN certifications c ON c.certification_id = ic.certification_id
                  JOIN learners l ON l.learner_id = icl.learner_id
                  LEFT JOIN department_learners dl
                         ON dl.institution_cert_learner_id = icl.institution_cert_learner_id AND dl.status = 'active'
                  LEFT JOIN departments d ON d.department_id = dl.department_id AND d.status = 'active'
                 WHERE ic.institution_id = ? AND icl.status IN ('active', 'completed')
                 ORDER BY icl.institution_cert_learner_id, d.department_id NULLS LAST""",
                (rs, i) -> {
                    BigDecimal progress = rs.getBigDecimal("progress_percentage");
                    String status = rs.getString("status");
                    java.sql.Timestamp earned = rs.getTimestamp("completed_at");
                    boolean completed = "completed".equals(status) || earned != null
                            || (progress != null && progress.compareTo(BigDecimal.valueOf(100)) >= 0);
                    long departmentId = rs.getLong("department_id");
                    Long dept = rs.wasNull() ? null : departmentId;
                    return new Enrollment(
                            rs.getLong("institution_cert_learner_id"),
                            rs.getLong("learner_id"),
                            rs.getLong("institution_cert_id"),
                            rs.getLong("certification_id"),
                            rs.getString("title"),
                            status,
                            progress == null ? BigDecimal.ZERO : progress.setScale(1, RoundingMode.HALF_UP),
                            completed,
                            earned == null ? null : earned.toLocalDateTime(),
                            displayName(rs.getString("first_name"), rs.getString("last_name"),
                                    rs.getString("username"), rs.getLong("learner_id")),
                            dept,
                            dept == null ? null : rs.getString("department_name"));
                },
                institutionId);
        return rows;
    }

    private List<Object[]> departments(Long institutionId) {
        return jdbc.query("""
                SELECT d.department_id, d.department_name,
                       min(dc.institution_cert_id) AS institution_cert_id,
                       string_agg(c.title, ' · ' ORDER BY c.title) AS titles,
                       d.total_slots
                  FROM departments d
                  JOIN department_certifications dc ON dc.department_id = d.department_id
                  JOIN institution_certificates ic ON ic.institution_cert_id = dc.institution_cert_id
                  JOIN certifications c ON c.certification_id = ic.certification_id
                 WHERE d.institution_id = ? AND d.status = 'active'
                 GROUP BY d.department_id, d.department_name, d.total_slots
                 ORDER BY d.department_name""",
                (rs, i) -> new Object[]{
                        rs.getLong(1), rs.getString(2), rs.getLong(3), rs.getString(4), rs.getInt(5)},
                institutionId);
    }

    private Map<String, Tally> tallies(Long institutionId, LocalDateTime start, LocalDateTime end) {
        Map<String, Tally> out = new HashMap<>();
        jdbc.query("WITH " + ROSTER + """
                SELECT a.learner_id, e.certification_id,
                       count(*) AS attempts,
                       count(*) FILTER (WHERE a.passed) AS passed,
                       coalesce(sum(a.percentage), 0) AS score_sum,
                       count(a.percentage) AS scored,
                       max(a.submitted_at) AS last_at
                  FROM assessment_attempts a
                  JOIN exams e ON e.exam_id = a.exam_id
                  JOIN exam_types et ON et.exam_type_id = e.exam_type_id AND et.exam_type_text IN ('LESSON_QUIZ', 'MIDDLE_EXAM', 'MAJOR_EXAM', 'MOCK_EXAM') AND e.owner_department_id IS NULL AND e.learner_id IS NULL
                  JOIN roster r ON r.learner_id = a.learner_id AND r.certification_id = e.certification_id
                 WHERE a.status = 'SUBMITTED' AND a.submitted_at >= ? AND a.submitted_at < ?
                 GROUP BY a.learner_id, e.certification_id""",
                rs -> {
                    Timestamp last = rs.getTimestamp("last_at");
                    out.merge(rs.getLong(1) + ":" + rs.getLong(2),
                            new Tally(rs.getLong("attempts"), rs.getLong("passed"), rs.getDouble("score_sum"),
                                    rs.getLong("scored"), 0, last == null ? null : last.toLocalDateTime()),
                            Tally::plus);
                },
                institutionId, Timestamp.valueOf(start), Timestamp.valueOf(end));
        jdbc.query("WITH " + ROSTER + """
                SELECT lc.learner_id, mj.certification_id, count(*) AS lessons, max(lc.completed_at) AS last_at
                  FROM learner_completed_lessons lc
                  JOIN lessons ls ON ls.lesson_id = lc.lesson_id
                  JOIN middle_categories mc ON mc.middle_category_id = ls.middle_category_id
                  JOIN major_categories mj ON mj.major_category_id = mc.major_category_id
                  JOIN roster r ON r.learner_id = lc.learner_id AND r.certification_id = mj.certification_id
                 WHERE lc.completed_at >= ? AND lc.completed_at < ?
                 GROUP BY lc.learner_id, mj.certification_id""",
                rs -> {
                    Timestamp last = rs.getTimestamp("last_at");
                    out.merge(rs.getLong(1) + ":" + rs.getLong(2),
                            new Tally(0, 0, 0, 0, rs.getLong("lessons"), last == null ? null : last.toLocalDateTime()),
                            Tally::plus);
                },
                institutionId, Timestamp.valueOf(start), Timestamp.valueOf(end));
        return out;
    }

    private List<TrendPointDto> trend(Long institutionId, LocalDateTime start, LocalDateTime end, String unit) {
        return jdbc.query("WITH " + ROSTER + """
                , work AS (
                  SELECT a.submitted_at AS at, a.learner_id, 1 AS attempt, 0 AS lesson
                    FROM assessment_attempts a
                    JOIN exams e ON e.exam_id = a.exam_id
                    JOIN exam_types et ON et.exam_type_id = e.exam_type_id AND et.exam_type_text IN ('LESSON_QUIZ', 'MIDDLE_EXAM', 'MAJOR_EXAM', 'MOCK_EXAM') AND e.owner_department_id IS NULL AND e.learner_id IS NULL
                    JOIN roster r ON r.learner_id = a.learner_id AND r.certification_id = e.certification_id
                   WHERE a.status = 'SUBMITTED' AND a.submitted_at >= ? AND a.submitted_at < ?
                  UNION ALL
                  SELECT lc.completed_at, lc.learner_id, 0, 1
                    FROM learner_completed_lessons lc
                    JOIN lessons ls ON ls.lesson_id = lc.lesson_id
                    JOIN middle_categories mc ON mc.middle_category_id = ls.middle_category_id
                    JOIN major_categories mj ON mj.major_category_id = mc.major_category_id
                    JOIN roster r ON r.learner_id = lc.learner_id AND r.certification_id = mj.certification_id
                   WHERE lc.completed_at >= ? AND lc.completed_at < ?
                )
                SELECT date_trunc('%s', at) AS bucket, sum(attempt) AS attempts, sum(lesson) AS lessons,
                       count(DISTINCT learner_id) AS learners
                  FROM work GROUP BY 1 ORDER BY 1""".formatted(unit),
                (rs, i) -> new TrendPointDto(
                        rs.getTimestamp("bucket").toLocalDateTime(),
                        rs.getLong("attempts"), rs.getLong("lessons"), rs.getLong("learners")),
                institutionId, Timestamp.valueOf(start), Timestamp.valueOf(end),
                Timestamp.valueOf(start), Timestamp.valueOf(end));
    }

    private static List<TrendPointDto> zeroFill(List<TrendPointDto> points, LocalDateTime start, LocalDateTime end, String unit) {
        Map<LocalDateTime, TrendPointDto> byBucket = new HashMap<>();
        points.forEach(p -> byBucket.put(p.bucket(), p));
        List<TrendPointDto> out = new ArrayList<>();
        LocalDateTime cursor = switch (unit) {
            case "hour" -> start.truncatedTo(ChronoUnit.HOURS);
            case "day" -> start.truncatedTo(ChronoUnit.DAYS);
            default -> start.withDayOfMonth(1).truncatedTo(ChronoUnit.DAYS);
        };
        while (cursor.isBefore(end)) {
            out.add(byBucket.getOrDefault(cursor, new TrendPointDto(cursor, 0, 0, 0)));
            cursor = switch (unit) {
                case "hour" -> cursor.plusHours(1);
                case "day" -> cursor.plusDays(1);
                default -> cursor.plusMonths(1);
            };
        }
        return out;
    }

    private InvitationsDto invitations(Long institutionId) {
        int[] pending = {0};
        List<InvitationDto> recent = jdbc.query("""
                SELECT li.invitation_id, li.email, li.first_name, li.last_name, li.status, li.sent_at,
                       count(*) FILTER (WHERE li.status = 'PENDING') OVER () AS pending
                  FROM learner_invitations li
                  JOIN institution_certificates ic ON ic.institution_cert_id = li.institution_cert_id
                 WHERE ic.institution_id = ?
                 ORDER BY li.sent_at DESC NULLS LAST
                 LIMIT 5""",
                (rs, i) -> {
                    pending[0] = rs.getInt("pending");
                    String name = ((rs.getString("first_name") == null ? "" : rs.getString("first_name")) + " "
                            + (rs.getString("last_name") == null ? "" : rs.getString("last_name"))).trim();
                    Timestamp sent = rs.getTimestamp("sent_at");
                    return new InvitationDto(rs.getLong("invitation_id"), rs.getString("email"),
                            name.isEmpty() ? null : name, rs.getString("status"),
                            sent == null ? null : sent.toLocalDateTime());
                },
                institutionId);
        return new InvitationsDto(pending[0], recent);
    }

    private static String displayName(String first, String last, String username, long learnerId) {
        String full = ((first == null ? "" : first) + " " + (last == null ? "" : last)).trim();
        if (!full.isEmpty()) return full;
        return username == null || username.isBlank() ? "Learner #" + learnerId : username;
    }
}
