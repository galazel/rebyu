package com.capstone.rebyu.aigateway.controller;

import com.capstone.rebyu.aigateway.dto.KnowledgeDocumentDto;
import com.capstone.rebyu.aigateway.entity.KnowledgeDocument;
import com.capstone.rebyu.aigateway.repository.KnowledgeDocumentRepository;
import com.capstone.rebyu.aigateway.service.DocumentIngestionService;
import com.capstone.rebyu.auth.security.RoleGuard;
import com.capstone.rebyu.certification.service.CertificationReferenceService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/certifications")
@RequiredArgsConstructor
public class CertificationKnowledgeController {

    private final KnowledgeDocumentRepository knowledgeDocumentRepository;
    private final DocumentIngestionService documentIngestionService;
    private final CertificationReferenceService referenceService;
    private final RoleGuard guard;

    public record CertificationKnowledgeStatusDto(
            Long certificationId,
            boolean hasIndexedKnowledge,
            Integer indexedDocumentCount,
            Integer indexedChunkCount
    ) {
    }

    @GetMapping("/{certificationId}/knowledge-status")
    public CertificationKnowledgeStatusDto getKnowledgeStatus(
            @PathVariable Long certificationId) {
        List<KnowledgeDocument> documents = knowledgeDocumentRepository
                .findByCertificationIdAndStatus(
                        certificationId, KnowledgeDocument.DocumentStatus.READY);
        int chunkCount = documents.stream()
                .mapToInt(doc -> doc.getChunkCount() == null ? 0 : doc.getChunkCount())
                .sum();
        return new CertificationKnowledgeStatusDto(
                certificationId,
                !documents.isEmpty(),
                documents.size(),
                chunkCount
        );
    }

    /**
     * The certification's references: where its review materials, examination questions and
     * reference documents came from, how they were obtained, how they are known to be genuine
     * and on what basis REBYU may use them. Administrators also get the open items.
     */
    @GetMapping("/{certificationId}/references")
    public Map<String, Object> getReferences(
            @AuthenticationPrincipal Jwt jwt, @PathVariable Long certificationId) {
        return referenceService.get(certificationId, isAdmin(jwt));
    }

    /** Compiles the reference list again now (administrators). */
    @PostMapping("/{certificationId}/references/refresh")
    public Map<String, Object> refreshReferences(
            @AuthenticationPrincipal Jwt jwt, @PathVariable Long certificationId) {
        guard.requireAdmin(jwt);
        return referenceService.refresh(certificationId);
    }

    /** Every stored reference document with its provenance, for recording or correcting it (administrators). */
    @GetMapping("/{certificationId}/documents")
    public List<KnowledgeDocumentDto> getDocuments(
            @AuthenticationPrincipal Jwt jwt, @PathVariable Long certificationId) {
        guard.requireAdmin(jwt);
        return documentIngestionService.getByCertification(certificationId);
    }

    private boolean isAdmin(Jwt jwt) {
        if (jwt == null) return false;
        try {
            guard.requireAdmin(jwt);
            return true;
        } catch (Exception notAdmin) {
            return false;
        }
    }
}
