package com.capstone.rebyu.aigateway.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class KnowledgeDocumentDto {
    private Long knowledgeDocumentId;
    private String originalFilename;
    private String contentType;
    private Long fileSize;
    private Integer chunkCount;
    private String status;
    private LocalDateTime uploadedAt;
    private LocalDateTime processedAt;
    private Long certificationId;
    private String useCase;

    // Provenance; all null when it was never recorded.
    private String sourceType;
    private String publisher;
    private String sourceUrl;
    private String acquisitionMethod;
    private LocalDate obtainedOn;
    private String authenticity;
    private String usagePermission;
    private String permissionNote;
    private String sha256;
    private Long uploadedByUserId;
    private LocalDateTime provenanceUpdatedAt;
}
