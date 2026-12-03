package com.capstone.rebyu.certification.entity;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import lombok.ToString;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "certifications")
@DynamicUpdate
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(onlyExplicitlyIncluded = true)
@ToString(onlyExplicitlyIncluded = true)
public class Certification {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @EqualsAndHashCode.Include
    @ToString.Include
    private Long certificationId;

    @ToString.Include
    @Column(nullable = false, unique = true, length = 150)
    private String title;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "date_created", nullable = true)
    private LocalDateTime dateCreated;

    @OneToMany(mappedBy = "certification", fetch = FetchType.LAZY, cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("majorCategoryId ASC")
    @ToString.Exclude
    private List<MajorCategory> majorCategory = new ArrayList<>();

    @Column(name = "department")
    private String department;

    @Column(name = "date_updated")
    private LocalDateTime dateUpdated;

    @Column(name = "status")
    private CertificationStatus status = CertificationStatus.DRAFT;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "exam_structure")
    private String examStructure;

    @Column(name = "badge_image_key", length = 500)
    private String badgeImageKey;

    @Column(name = "diagnostic_minutes")
    private Integer diagnosticMinutes;

    @Column(name = "mock_exam_minutes")
    private Integer mockExamMinutes;

    /**
     * The reference list the generation pipeline's compile_references step wrote: every
     * document the certification was built from, with where it came from and on what basis
     * it is used. Read through {@code CertificationReferenceService}, never edited directly.
     */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "references_json")
    private String referencesJson;

    public enum CertificationStatus{
        PUBLISHED, DRAFT, COMING_SOON
    }
}
