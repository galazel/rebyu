package com.capstone.rebyu.aigateway.controller;

import com.capstone.rebyu.aigateway.dto.DocumentProvenance;
import com.capstone.rebyu.aigateway.dto.KnowledgeDocumentDto;
import com.capstone.rebyu.aigateway.entity.KnowledgeDocument;
import com.capstone.rebyu.aigateway.service.DocumentIngestionService;
import com.capstone.rebyu.auth.security.RoleGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import com.capstone.rebyu.certification.service.S3StorageService;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/ai/documents")
@RequiredArgsConstructor
public class DocumentController {

    private static final Duration FILE_LINK_TTL = Duration.ofMinutes(10);

    private final DocumentIngestionService documentIngestionService;
    private final S3StorageService storage;
    private final RoleGuard guard;

    @ModelAttribute
    void requireAdmin(@AuthenticationPrincipal Jwt jwt) {
        guard.requireAdmin(jwt);
    }

    @GetMapping
    public List<KnowledgeDocumentDto> getAll() {
        return documentIngestionService.getAll();
    }

    @GetMapping("/{id}")
    public KnowledgeDocumentDto getById(@PathVariable Long id) {
        return documentIngestionService.getById(id);
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public List<KnowledgeDocumentDto> upload(
            @RequestParam("files") List<MultipartFile> files,
            @RequestParam("certificationId") Long certificationId,
            @RequestParam("useCase") KnowledgeDocument.UseCase useCase
    ) throws IOException {
        return documentIngestionService.ingestAll(files, certificationId, useCase);
    }

    /**
     * A ten-minute link to the uploaded file, so an administrator can open or download the
     * exact document the certification's content was generated from.
     */
    @GetMapping("/{id}/file-url")
    public Map<String, String> fileUrl(@PathVariable Long id,
                                       @RequestParam(defaultValue = "false") boolean download) {
        KnowledgeDocument doc = documentIngestionService.getStoredFile(id);
        String name = doc.getOriginalFilename();
        String url = download
                ? storage.presignDownloadUrl(doc.getS3Key(), name, FILE_LINK_TTL)
                : storage.presignViewUrl(doc.getS3Key(), name, doc.getContentType(), FILE_LINK_TTL);
        return Map.of("url", url, "filename", name == null ? "" : name);
    }

    /** Records or corrects where a document came from and whether REBYU may use it. */
    @PutMapping("/{id}/provenance")
    public KnowledgeDocumentDto updateProvenance(@PathVariable Long id, @RequestBody DocumentProvenance provenance) {
        return documentIngestionService.updateProvenance(id, provenance);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        documentIngestionService.delete(id);
    }
}
