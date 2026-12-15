package com.capstone.rebyu.admin.service;

import com.capstone.rebyu.assessment.entity.AssessmentAttempt;
import com.capstone.rebyu.assessment.repository.AssessmentAttemptRepository;
import com.capstone.rebyu.billing.entity.BillingStatus;
import com.capstone.rebyu.billing.repository.InstitutionalLicenseRepository;
import com.capstone.rebyu.billing.repository.LearnerSubscriptionRepository;
import com.capstone.rebyu.certification.entity.Certification;
import com.capstone.rebyu.certification.repository.CertificationRepository;
import com.capstone.rebyu.enrollment.entity.LearnerCertification;
import com.capstone.rebyu.enrollment.entity.LearnerOrder;
import com.capstone.rebyu.enrollment.repository.LearnerCertificationRepository;
import com.capstone.rebyu.enrollment.repository.LearnerOrderRepository;
import com.capstone.rebyu.institution.repository.InstitutionRepository;
import com.capstone.rebyu.partnership.entity.PartnershipRequest;
import com.capstone.rebyu.partnership.repository.PartnershipRequestRepository;
import com.capstone.rebyu.user.entity.User;
import com.capstone.rebyu.user.repository.LearnerRepository;
import com.capstone.rebyu.user.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class AdminMetricsService {

    private static final List<BillingStatus> LIVE_BILLING =
            List.of(BillingStatus.ACTIVE, BillingStatus.TRIALING);

    private final UserRepository userRepository;
    private final LearnerRepository learnerRepository;
    private final InstitutionRepository institutionRepository;
    private final CertificationRepository certificationRepository;
    private final LearnerCertificationRepository learnerCertificationRepository;
    private final PartnershipRequestRepository partnershipRequestRepository;
    private final AssessmentAttemptRepository attemptRepository;
    private final LearnerOrderRepository orderRepository;
    private final LearnerSubscriptionRepository subscriptionRepository;
    private final InstitutionalLicenseRepository licenseRepository;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;

    public record MonthTrend(
            String month,
            long newUsers,
            long attempts,
            long passedAttempts,
            BigDecimal certificationSales,
            BigDecimal proRevenue,
            long proApprovals) {}

    public record ProPaymentDto(
            Long subscriptionId,
            String invoiceNumber,
            String learnerName,
            String email,
            BigDecimal amount,
            LocalDateTime paidAt,
            String status) {}

    public record ProMetrics(
            BigDecimal approvedRevenue,
            BigDecimal approvedRevenueLast30Days,
            BigDecimal awaitingRevenue,
            long awaitingApproval,
            long activePro,
            long paymentsLast30Days,
            List<ProPaymentDto> recentPayments) {}

    public record PlanMix(long freeLearners, long proLearners, long awaitingApproval) {}

    public record PeopleMetrics(
            long totalUsers,
            long activeUsers,
            long learners,
            long learnersInCertification,
            long activeEnrollments,
            /** Accounts opened inside the requested window; every account when none was asked for. */
            long newUsers) {}

    public record CatalogMetrics(
            long institutions,
            long certifications,
            long publishedCertifications,
            long pendingPartnerships) {}

    public record AssessmentMetrics(
            long gradedAttempts,
            long passedAttempts,
            Integer passRate,
            Integer averageScore,
            long attemptsLast30Days) {}

    public record SalesMetrics(
            BigDecimal grossSales,
            BigDecimal salesLast30Days,
            long paidOrders,
            long pendingOrders,
            long activeSubscriptions,
            long activeLicenses) {}

    public record CertificationEnrolmentDto(
            Long certificationId,
            String title,
            long learners,
            long enrollments) {}

    public record PaymentDto(
            Long orderId,
            String orderNumber,
            Long learnerId,
            String learnerName,
            BigDecimal amount,
            LocalDateTime paidAt) {}

    public record PlatformMetrics(
            PeopleMetrics people,
            CatalogMetrics catalog,
            AssessmentMetrics assessments,
            SalesMetrics sales,
            List<CertificationEnrolmentDto> learnersPerCertification,
            List<PaymentDto> recentPayments,
            List<MonthTrend> trends,
            PlanMix planMix,
            ProMetrics pro,
            Window window) {}

    /**
     * The window a request asked for, echoed back so a reader knows what the
     * figures cover -- and which of them the window did not touch.
     *
     * Not every number can honestly take a date range. An attempt, an order and
     * a sign-up each happen at a moment, so they can be counted inside a window.
     * How many certifications exist, or how many subscriptions are live, is a
     * reading of right now; there is no such thing as "the catalog during 2024"
     * without history this schema does not keep. Those stay whole-platform
     * counts whatever is asked for, and `scoped` names the ones that moved.
     */
    public record Window(
            java.time.LocalDate from,
            java.time.LocalDate to,
            boolean bounded,
            List<String> scoped,
            List<String> wholePlatform) {}

    private static final List<String> SCOPED_BY_WINDOW =
            List.of("assessments", "sales.grossSales", "sales.paidOrders", "sales.pendingOrders",
                    "recentPayments", "trends", "people.newUsers");

    private static final List<String> ALWAYS_WHOLE_PLATFORM =
            List.of("people.totalUsers", "people.learners", "people.learnersInCertification",
                    "people.activeEnrollments", "catalog", "sales.activeSubscriptions",
                    "sales.activeLicenses", "planMix", "pro", "learnersPerCertification");

    @Transactional(readOnly = true)
    public PlatformMetrics platformMetrics() {
        return platformMetrics(null, null);
    }

    @Transactional(readOnly = true)
    public PlatformMetrics platformMetrics(java.time.LocalDate from, java.time.LocalDate to) {
        LocalDateTime start = from == null ? null : from.atStartOfDay();
        // `to` is inclusive to the caller, so the half-open bound is the next day.
        LocalDateTime end = to == null ? null : to.plusDays(1).atStartOfDay();
        Window window = new Window(from, to, start != null || end != null,
                SCOPED_BY_WINDOW, ALWAYS_WHOLE_PLATFORM);
        return new PlatformMetrics(
                people(start, end), catalog(), assessments(start, end), sales(start, end),
                learnersPerCertification(), recentPayments(start, end), trends(start, end),
                planMix(), pro(), window);
    }

    /* The months the trend covers: the requested window when there is one,
       otherwise the last six, as before. Every month in the window gets a row
       even where nothing happened, so a gap reads as a gap and not as missing
       data. A very long window is capped: a chart of 400 bars helps nobody. */
    private static final int MAX_TREND_MONTHS = 24;

    private List<MonthTrend> trends(LocalDateTime windowFrom, LocalDateTime windowTo) {
        java.time.YearMonth last = windowTo == null
                ? java.time.YearMonth.now()
                : java.time.YearMonth.from(windowTo.minusNanos(1));
        java.time.YearMonth first = windowFrom == null
                ? last.minusMonths(5)
                : java.time.YearMonth.from(windowFrom);
        if (first.isAfter(last)) {
            first = last;
        }
        long months = java.time.temporal.ChronoUnit.MONTHS.between(first, last) + 1;
        if (months > MAX_TREND_MONTHS) {
            first = last.minusMonths(MAX_TREND_MONTHS - 1L);
            months = MAX_TREND_MONTHS;
        }
        LocalDateTime from = first.atDay(1).atStartOfDay();
        Map<String, long[]> counts = new java.util.LinkedHashMap<>();
        Map<String, BigDecimal[]> money = new java.util.LinkedHashMap<>();
        for (int i = 0; i < months; i++) {
            String key = first.plusMonths(i).toString();
            counts.put(key, new long[4]);
            money.put(key, new BigDecimal[]{BigDecimal.ZERO, BigDecimal.ZERO});
        }
        java.util.function.BiConsumer<String, java.util.function.Consumer<java.sql.ResultSet>> each = (sql, row) -> {
            try {
                jdbc.query(sql, rs -> { row.accept(rs); }, java.sql.Timestamp.valueOf(from));
            } catch (RuntimeException ignored) {
            }
        };
        each.accept("select to_char(date_trunc('month', joined_at), 'YYYY-MM') m, count(*) c from users "
                + "where joined_at >= ? group by 1", rs -> bump(counts, rs, 0));
        each.accept("select to_char(date_trunc('month', a.submitted_at), 'YYYY-MM') m, count(*) c, "
                + "count(*) filter (where a.passed) p from assessment_attempts a" + OWN_ATTEMPTS
                + " and a.submitted_at >= ? group by 1", rs -> {
            bump(counts, rs, 1);
            try {
                long[] row = counts.get(rs.getString("m"));
                if (row != null) row[2] = rs.getLong("p");
            } catch (java.sql.SQLException e) {
                throw new IllegalStateException(e);
            }
        });
        each.accept("select to_char(date_trunc('month', paid_at), 'YYYY-MM') m, sum(total_amount) s from learner_orders "
                + "where status = 'completed' and paid_at >= ? group by 1", rs -> add(money, rs, 0));
        each.accept("select to_char(date_trunc('month', current_period_start), 'YYYY-MM') m, "
                + "coalesce(sum(amount_paid), 0) s, count(*) c from learner_subscriptions "
                + "where current_period_start is not null and current_period_start >= ? group by 1", rs -> {
            add(money, rs, 1);
            bump(counts, rs, 3);
        });
        return counts.entrySet().stream()
                .map(e -> new MonthTrend(e.getKey(), e.getValue()[0], e.getValue()[1], e.getValue()[2],
                        money.get(e.getKey())[0].setScale(2, RoundingMode.HALF_UP),
                        money.get(e.getKey())[1].setScale(2, RoundingMode.HALF_UP),
                        e.getValue()[3]))
                .toList();
    }

    private static void bump(Map<String, long[]> counts, java.sql.ResultSet rs, int index) {
        try {
            long[] row = counts.get(rs.getString("m"));
            if (row != null) row[index] = rs.getLong("c");
        } catch (java.sql.SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void add(Map<String, BigDecimal[]> money, java.sql.ResultSet rs, int index) {
        try {
            BigDecimal[] row = money.get(rs.getString("m"));
            BigDecimal value = rs.getBigDecimal("s");
            if (row != null && value != null) row[index] = value;
        } catch (java.sql.SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    private ProMetrics pro() {
        try {
            var totals = jdbc.queryForMap("""
                    select
                      coalesce(sum(amount_paid) filter (where current_period_start is not null), 0) approved,
                      coalesce(sum(amount_paid) filter (where current_period_start is not null
                                                       and current_period_start >= now() - interval '30 days'), 0) approved30,
                      coalesce(sum(amount_paid) filter (where status = 'PENDING' and paid_at is not null), 0) awaiting_money,
                      count(*) filter (where status = 'PENDING' and paid_at is not null) awaiting,
                      count(distinct learner_id) filter (where status in ('ACTIVE','TRIALING')
                                                         and (current_period_end is null or current_period_end > now())) active,
                      count(*) filter (where paid_at >= now() - interval '30 days') paid30
                    from learner_subscriptions""");
            List<ProPaymentDto> recent = jdbc.query("""
                    select s.learner_subscription_id id, s.amount_paid amount, s.paid_at paid_at, s.status status,
                           s.current_period_start started, s.review_note note,
                           trim(coalesce(l.first_name,'') || ' ' || coalesce(l.last_name,'')) full_name,
                           l.username username, u.email email
                    from learner_subscriptions s
                    join learners l on l.learner_id = s.learner_id
                    left join users u on u.user_id = l.user_id
                    where s.paid_at is not null
                    order by s.paid_at desc
                    limit 8""", (rs, i) -> {
                LocalDateTime paidAt = rs.getTimestamp("paid_at").toLocalDateTime();
                String status = rs.getString("status");
                String label = "PENDING".equals(status) ? "Awaiting approval"
                        : "ACTIVE".equals(status) || "TRIALING".equals(status) ? "Active"
                        : rs.getString("note") != null ? "Rejected"
                        : rs.getTimestamp("started") != null ? "Ended" : status;
                String name = rs.getString("full_name");
                if (name == null || name.isBlank()) name = rs.getString("username");
                long id = rs.getLong("id");
                return new ProPaymentDto(id,
                        "REBYU-INV-%s-%06d".formatted(paidAt.format(java.time.format.DateTimeFormatter.ofPattern("yyyyMM")), id),
                        name, rs.getString("email"), rs.getBigDecimal("amount"), paidAt, label);
            });
            return new ProMetrics(
                    money((BigDecimal) totals.get("approved")),
                    money((BigDecimal) totals.get("approved30")),
                    money((BigDecimal) totals.get("awaiting_money")),
                    ((Number) totals.get("awaiting")).longValue(),
                    ((Number) totals.get("active")).longValue(),
                    ((Number) totals.get("paid30")).longValue(),
                    recent);
        } catch (RuntimeException ex) {
            return new ProMetrics(BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, 0, 0, 0, List.of());
        }
    }

    private PlanMix planMix() {
        long learners = learnerRepository.count();
        long pro = 0;
        long awaiting = 0;
        try {
            Long active = jdbc.queryForObject("select count(distinct learner_id) from learner_subscriptions "
                    + "where status in ('ACTIVE','TRIALING') and (current_period_end is null or current_period_end > now())",
                    Long.class);
            Long pending = jdbc.queryForObject("select count(*) from learner_subscriptions "
                    + "where status = 'PENDING' and paid_at is not null", Long.class);
            pro = active == null ? 0 : active;
            awaiting = pending == null ? 0 : pending;
        } catch (RuntimeException ignored) {
        }
        return new PlanMix(Math.max(learners - pro, 0), pro, awaiting);
    }

    private List<CertificationEnrolmentDto> learnersPerCertification() {
        return learnerCertificationRepository
                .learnersPerCertification(LearnerCertification.Status.active).stream()
                .map(row -> new CertificationEnrolmentDto(
                        row.getCertificationId(),
                        row.getTitle(),
                        row.getLearners(),
                        row.getEnrollments()))
                .toList();
    }

    private List<PaymentDto> recentPayments(LocalDateTime from, LocalDateTime to) {
        return orderRepository
                .findPaidBetween(LearnerOrder.Status.completed, startOr(from), endOr(to),
                        org.springframework.data.domain.PageRequest.of(0, 8))
                .stream()
                .map(order -> new PaymentDto(
                        order.getOrderId(),
                        order.getOrderNumber(),
                        order.getLearner() == null ? null : order.getLearner().getLearnerId(),
                        learnerName(order),
                        order.getTotalAmount(),
                        order.getPaidAt()))
                .toList();
    }

    private String learnerName(LearnerOrder order) {
        var learner = order.getLearner();
        if (learner == null) {
            return "Unknown learner";
        }
        String full = ((learner.getFirstName() == null ? "" : learner.getFirstName()) + " "
                + (learner.getLastName() == null ? "" : learner.getLastName())).trim();
        if (!full.isEmpty()) {
            return full;
        }
        return learner.getUsername() == null
                ? "Learner #" + learner.getLearnerId()
                : learner.getUsername();
    }

    /* Head-counts are a reading of now and stay whole-platform. The one figure a
       window can honestly move is how many accounts were opened inside it, so
       that is what `newUsers` carries; with no window it is every account. */
    private PeopleMetrics people(LocalDateTime from, LocalDateTime to) {
        long newUsers = userRepository.count();
        if (from != null || to != null) {
            List<Object> args = new java.util.ArrayList<>();
            String bounds = clause("joined_at", from, to, args);
            Long joined = jdbc.queryForObject(
                    "select count(*) from users where true" + bounds, Long.class, args.toArray());
            newUsers = joined == null ? 0 : joined;
        }
        return new PeopleMetrics(
                userRepository.count(),
                userRepository.countByAccountStatus(User.AccountStatus.active),
                learnerRepository.count(),
                learnerCertificationRepository
                        .countDistinctLearnersByStatus(LearnerCertification.Status.active),
                learnerCertificationRepository.countByStatus(LearnerCertification.Status.active),
                newUsers);
    }

    private CatalogMetrics catalog() {
        long pending = partnershipRequestRepository.countByStatus(PartnershipRequest.Status.PENDING)
                + partnershipRequestRepository.countByStatus(PartnershipRequest.Status.UNDER_REVIEW);
        return new CatalogMetrics(
                institutionRepository.count(),
                certificationRepository.count(),
                certificationRepository.countByStatus(Certification.CertificationStatus.PUBLISHED),
                pending);
    }

    /* Certification assessments only: not a learner's AI practice or flashcards, not a
       department's own paper. The same rule as every institution and learner figure. */
    private static final String OWN_ATTEMPTS =" join exams e on e.exam_id = a.exam_id left join exam_types et on et.exam_type_id = e.exam_type_id where a.status = 'SUBMITTED' and e.learner_id is null and e.owner_department_id is null and coalesce(e.target_scope,'') <> 'GENERATED' and coalesce(et.exam_type_text,'') not in ('GENERATED_QUIZ','GENERATED_FLASHCARD')";

    private AssessmentMetrics assessments(LocalDateTime from, LocalDateTime to) {
        List<Object> args = new java.util.ArrayList<>();
        String bounds = clause("a.submitted_at", from, to, args);
        return jdbc.queryForObject("select count(*) g, count(*) filter (where a.passed) p, avg(a.percentage) av, "
                + "count(*) filter (where a.submitted_at >= now() - interval '30 days') r "
                + "from assessment_attempts a" + OWN_ATTEMPTS + bounds,
                (rs, i) -> {
            long graded = rs.getLong("g");
            long passed = rs.getLong("p");
            double avg = rs.getDouble("av");
            boolean noAvg = rs.wasNull();
            return new AssessmentMetrics(graded, passed,
                    graded == 0 ? null : (int) Math.round(passed * 100.0 / graded),
                    noAvg ? null : (int) Math.round(avg),
                    rs.getLong("r"));
        }, args.toArray());
    }

    /**
     * An inclusive-start, exclusive-end bound on `column`, added to `args`.
     *
     * The clause is built rather than bound with nulls: PostgreSQL refuses a
     * parameter whose type it cannot infer, and JdbcTemplate sends an untyped
     * null for an absent bound. An open end simply contributes no clause.
     */
    private static String clause(String column, LocalDateTime from, LocalDateTime to, List<Object> args) {
        StringBuilder sql = new StringBuilder();
        if (from != null) {
            sql.append(" and ").append(column).append(" >= ?");
            args.add(java.sql.Timestamp.valueOf(from));
        }
        if (to != null) {
            sql.append(" and ").append(column).append(" < ?");
            args.add(java.sql.Timestamp.valueOf(to));
        }
        return sql.toString();
    }

    /* An absent bound becomes a sentinel rather than a null: Hibernate cannot
       reliably type a parameter written as `:p IS NULL`, and the dashboard's
       own call has no bounds at all. The range stays wide enough to hold every
       row a timestamp column can carry. */
    private static final LocalDateTime WIDE_START = LocalDateTime.of(1970, 1, 1, 0, 0);
    private static final LocalDateTime WIDE_END = LocalDateTime.of(9999, 12, 31, 23, 59, 59);

    private static LocalDateTime startOr(LocalDateTime from) {
        return from == null ? WIDE_START : from;
    }

    private static LocalDateTime endOr(LocalDateTime to) {
        return to == null ? WIDE_END : to;
    }

    private SalesMetrics sales(LocalDateTime from, LocalDateTime to) {
        // Live subscriptions and licences are a reading of now: a window cannot
        // move them, so they stay whole-platform counts.
        return new SalesMetrics(
                money(orderRepository.sumTotalAmountByStatusPaidBetween(
                        LearnerOrder.Status.completed, startOr(from), endOr(to))),
                money(orderRepository.sumTotalAmountByStatusSince(
                        LearnerOrder.Status.completed, LocalDateTime.now().minusDays(30))),
                orderRepository.countByStatusPaidBetween(
                        LearnerOrder.Status.completed, startOr(from), endOr(to)),
                orderRepository.countByStatus(LearnerOrder.Status.pending),
                subscriptionRepository.countByStatusIn(LIVE_BILLING),
                licenseRepository.countByLicenseStatusIn(LIVE_BILLING));
    }

    private BigDecimal money(BigDecimal value) {
        return (value == null ? BigDecimal.ZERO : value).setScale(2, RoundingMode.HALF_UP);
    }
}
