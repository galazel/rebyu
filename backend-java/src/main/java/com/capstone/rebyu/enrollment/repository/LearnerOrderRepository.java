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

    /* Orders settled inside a window. A null bound is left open, so the one
       query serves "all time", "since" and "between" alike. */
    @org.springframework.data.jpa.repository.Query("""
            SELECT SUM(o.totalAmount) FROM LearnerOrder o
            WHERE o.status = :status
              AND (:from IS NULL OR o.paidAt >= :from)
              AND (:to IS NULL OR o.paidAt < :to)
            """)
    java.math.BigDecimal sumTotalAmountByStatusPaidBetween(
            @org.springframework.data.repository.query.Param("status") LearnerOrder.Status status,
            @org.springframework.data.repository.query.Param("from") java.time.LocalDateTime from,
            @org.springframework.data.repository.query.Param("to") java.time.LocalDateTime to);

    @org.springframework.data.jpa.repository.Query("""
            SELECT COUNT(o) FROM LearnerOrder o
            WHERE o.status = :status
              AND (:from IS NULL OR o.paidAt >= :from)
              AND (:to IS NULL OR o.paidAt < :to)
            """)
    long countByStatusPaidBetween(
            @org.springframework.data.repository.query.Param("status") LearnerOrder.Status status,
            @org.springframework.data.repository.query.Param("from") java.time.LocalDateTime from,
            @org.springframework.data.repository.query.Param("to") java.time.LocalDateTime to);

    @org.springframework.data.jpa.repository.Query("""
            SELECT o FROM LearnerOrder o
            WHERE o.status = :status
              AND (:from IS NULL OR o.paidAt >= :from)
              AND (:to IS NULL OR o.paidAt < :to)
            ORDER BY o.paidAt DESC
            """)
    java.util.List<LearnerOrder> findPaidBetween(
            @org.springframework.data.repository.query.Param("status") LearnerOrder.Status status,
            @org.springframework.data.repository.query.Param("from") java.time.LocalDateTime from,
            @org.springframework.data.repository.query.Param("to") java.time.LocalDateTime to,
            org.springframework.data.domain.Pageable pageable);
}
