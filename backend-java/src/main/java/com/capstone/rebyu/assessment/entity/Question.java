package com.capstone.rebyu.assessment.entity;


import com.capstone.rebyu.certification.entity.Lesson;
import com.capstone.rebyu.department.entity.Department;
import com.capstone.rebyu.user.entity.User;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(
        name = "questions",
        indexes = {
                @Index(name = "ix_question_lesson", columnList = "lesson_id"),
                @Index(name = "ix_question_parent", columnList = "parent_question_id")
        })
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@ToString(onlyExplicitlyIncluded = true)
public class Question {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @EqualsAndHashCode.Include
    @ToString.Include
    private Long questionId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "parent_question_id")
    @ToString.Exclude
    @EqualsAndHashCode.Exclude
    private Question parentQuestion;

    @ToString.Include
    @Column(name = "question_type", nullable = false, length = 30)
    private String questionType;

    @ToString.Include
    @Column(name = "difficulty_level", nullable = false, length = 10)
    private String difficultyLevel;

    @ToString.Include
    @Column(nullable = false, columnDefinition = "TEXT")
    private String questionText;

    @Column(name = "image_key", length = 255)
    private String imageKey;

    /** Why the right answer is right; shown to the learner after they answer. */
    @Column(columnDefinition = "TEXT")
    private String explanation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "lesson_id", nullable = false)
    @ToString.Exclude
    @EqualsAndHashCode.Exclude
    private Lesson lesson;

    @OneToMany(mappedBy = "question", cascade = CascadeType.ALL, orphanRemoval = true)
    @ToString.Exclude
    @EqualsAndHashCode.Exclude
    private List<Choice> choices = new ArrayList<>();

    @OneToOne(mappedBy = "question", orphanRemoval = true, cascade = CascadeType.ALL)
    private DiagramQuestionConfig diagramQuestionConfig;

    @OneToOne(mappedBy = "question", orphanRemoval = true, cascade = CascadeType.ALL)
    private ProgrammingQuestionConfig programmingQuestionConfig;

    @OneToOne(mappedBy = "question", orphanRemoval = true, cascade = CascadeType.ALL)
    private TextQuestionConfig textQuestionConfig;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    @ToString.Exclude
    @EqualsAndHashCode.Exclude
    private User createdBy;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    /**
     * Where the question came from: OFFICIAL_PAST_PAPER, AI_GENERATED, AUTHORED or
     * IMPORTED_DOCUMENT. Null on questions created before this was recorded.
     */
    @Column(name = "source", length = 30)
    private String source;

    /** The citation or document it came from, e.g. "(2019A, FE, Subject-A, Q12)". */
    @Column(name = "source_reference", length = 500)
    private String sourceReference;

    /**
     * The IRT difficulty measured from learners' answers (ItemCalibrationService). Null until
     * enough answers exist; the adaptive engine then uses the label's default b instead.
     */
    @Column(name = "irt_difficulty")
    private Double irtDifficulty;

    /** How many scored answers the measured difficulty rests on. */
    @Column(name = "irt_response_count")
    private Integer irtResponseCount;

    @Column(name = "irt_calibrated_at")
    private LocalDateTime irtCalibratedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "owner_department_id")
    @ToString.Exclude
    @EqualsAndHashCode.Exclude
    private Department ownerDepartment;
}
