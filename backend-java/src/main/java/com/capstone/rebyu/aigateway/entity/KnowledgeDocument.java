package com.capstone.rebyu.aigateway.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "knowledge_documents")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class KnowledgeDocument {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long knowledgeDocumentId;

    @Column(name = "filename", nullable = false)
    private String filename;

    @Column(name = "original_filename", nullable = false)
    private String originalFilename;

    @Column(name = "content_type", nullable = false)
    private String contentType;

    @Column(name = "file_size")
    private Long fileSize;

    @Column(name = "s3_key")
    private String s3Key;

    @Column(name = "chunk_count")
    private Integer chunkCount;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false)
    @Builder.Default
    private DocumentStatus status = DocumentStatus.PROCESSING;

    @Column(name = "uploaded_at", nullable = false)
    private LocalDateTime uploadedAt;

    @Column(name = "processed_at")
    private LocalDateTime processedAt;

    @Column(name = "certification_id")
    private Long certificationId;

    @Enumerated(EnumType.STRING)
    @Column(name = "use_case", nullable = false)
    @Builder.Default
    private UseCase useCase = UseCase.LESSON;

    // ---- Provenance: where the document came from and whether REBYU may use it.
    // Null on documents uploaded before provenance was recorded ("not recorded").

    @Enumerated(EnumType.STRING)
    @Column(name = "source_type", length = 30)
    private SourceType sourceType;

    /** Who issued or published the document, e.g. "IPA / ITPEC". */
    @Column(name = "publisher", length = 255)
    private String publisher;

    /** Where the document was obtained, when it came from the web. */
    @Column(name = "source_url", length = 1000)
    private String sourceUrl;

    @Enumerated(EnumType.STRING)
    @Column(name = "acquisition_method", length = 30)
    private AcquisitionMethod acquisitionMethod;

    @Column(name = "obtained_on")
    private LocalDate obtainedOn;

    @Enumerated(EnumType.STRING)
    @Column(name = "authenticity", length = 30)
    private Authenticity authenticity;

    @Enumerated(EnumType.STRING)
    @Column(name = "usage_permission", length = 30)
    private UsagePermission usagePermission;

    /** The licence name, the terms page, or who granted permission and when. */
    @Column(name = "permission_note", columnDefinition = "TEXT")
    private String permissionNote;

    /** SHA-256 of the bytes received, so the stored copy can be shown to be unaltered. */
    @Column(name = "sha256", length = 64)
    private String sha256;

    @Column(name = "uploaded_by_user_id")
    private Long uploadedByUserId;

    @Column(name = "provenance_updated_at")
    private LocalDateTime provenanceUpdatedAt;

    public enum DocumentStatus {
        PROCESSING, READY, FAILED
    }

    public enum UseCase {
        LESSON, QUESTION
    }

    /** Who produced the document. */
    public enum SourceType {
        /** The certification's own issuer or exam body (IPA, ITPEC, a vendor's exam programme). */
        OFFICIAL_EXAM_BODY,
        /** A commercial reviewer, textbook or course publisher. */
        PUBLISHER,
        /** A training centre or certification trainer. */
        TRAINING_PROVIDER,
        /** The institution using REBYU (its own syllabi, handouts, past quizzes). */
        INSTITUTION,
        /** Openly licensed material (open textbooks, Wikimedia, OER). */
        OPEN_RESOURCE,
        /** Written by the REBYU team. */
        AUTHORED,
        OTHER
    }

    /** How the copy REBYU holds was obtained. */
    public enum AcquisitionMethod {
        PUBLIC_DOWNLOAD,
        PROVIDED_BY_ISSUER,
        PROVIDED_BY_INSTITUTION,
        PURCHASED,
        AUTHORED,
        OTHER
    }

    /** How the document is known to be genuine. */
    public enum Authenticity {
        /** Downloaded from, or handed over by, the issuer itself. */
        OFFICIAL_COPY,
        /** A copy from elsewhere that was checked against the issuer's official version. */
        VERIFIED_AGAINST_OFFICIAL,
        /** The team's or institution's own work. */
        OWN_WORK,
        UNVERIFIED
    }

    /** On what basis REBYU may use the document. */
    public enum UsagePermission {
        PUBLIC_DOMAIN,
        /** An open licence such as CC BY or CC BY-SA; name it in the note. */
        OPEN_LICENCE,
        /** The publisher's published terms allow this use; cite the terms in the note. */
        PUBLISHED_TERMS,
        /** Written consent from the rights holder; say who and when in the note. */
        WRITTEN_PERMISSION,
        /** Owned by the team or the institution. */
        OWN_WORK,
        /** Not cleared: kept on record, but never used to generate content. */
        NOT_CLEARED
    }
}
