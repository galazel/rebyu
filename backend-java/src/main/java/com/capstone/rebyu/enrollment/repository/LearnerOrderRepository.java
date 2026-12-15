package com.capstone.rebyu.enrollment.repository;

import com.capstone.rebyu.enrollment.entity.LearnerOrder;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface LearnerOrderRepository extends JpaRepository<LearnerOrder, Long> {
    List<LearnerOrder> findByLearner_LearnerId(Long learnerId);

    java.util.Optional<LearnerOrder> findByIdempotencyKey(String idempotencyKey);

    long countByStatus(LearnerOrder.Status status);

    java.util.List<LearnerOrder> findTop8ByStatusOrderByPaidAtDesc(LearnerOrder.Status status);

    @org.springframework.data.jpa.repository.Query("""
            SELECT SUM(o.totalAmount) FROM LearnerOrder o
            WHERE o.status = :status
            """)
    java.math.BigDecimal sumTotalAmountByStatus(
            @org.springframework.data.repository.query.Param("status") LearnerOrder.Status status);

    @org.springframework.data.jpa.repository.Query("""
            SELECT SUM(o.totalAmount) FROM LearnerOrder o
            WHERE o.status = :status AND o.paidAt >= :since
            """)
    java.math.BigDecimal sumTotalAmountByStatusSince(
            @org.springframework.data.repository.query.Param("status") LearnerOrder.Status status,
            @org.springframework.data.repository.query.Param("since") java.time.LocalDateTime since);

    /* Orders settled inside a window. Both bounds are always real timestamps:
       the caller widens an absent one to a sentinel, because Hibernate cannot
       reliably infer the type of a parameter written as `:p IS NULL`. */
    @org.springframework.data.jpa.repository.Query("""
            SELECT SUM(o.totalAmount) FROM LearnerOrder o
            WHERE o.status = :status AND o.paidAt >= :from AND o.paidAt < :to
            """)
    java.math.BigDecimal sumTotalAmountByStatusPaidBetween(
            @org.springframework.data.repository.query.Param("status") LearnerOrder.Status status,
            @org.springframework.data.repository.query.Param("from") java.time.LocalDateTime from,
            @org.springframework.data.repository.query.Param("to") java.time.LocalDateTime to);

    @org.springframework.data.jpa.repository.Query("""
            SELECT COUNT(o) FROM LearnerOrder o
            WHERE o.status = :status AND o.paidAt >= :from AND o.paidAt < :to
            """)
    long countByStatusPaidBetween(
            @org.springframework.data.repository.query.Param("status") LearnerOrder.Status status,
            @org.springframework.data.repository.query.Param("from") java.time.LocalDateTime from,
            @org.springframework.data.repository.query.Param("to") java.time.LocalDateTime to);

    @org.springframework.data.jpa.repository.Query("""
            SELECT o FROM LearnerOrder o
            WHERE o.status = :status AND o.paidAt >= :from AND o.paidAt < :to
            ORDER BY o.paidAt DESC
            """)
    java.util.List<LearnerOrder> findPaidBetween(
            @org.springframework.data.repository.query.Param("status") LearnerOrder.Status status,
            @org.springframework.data.repository.query.Param("from") java.time.LocalDateTime from,
            @org.springframework.data.repository.query.Param("to") java.time.LocalDateTime to,
            org.springframework.data.domain.Pageable pageable);
}
