package com.capstone.rebyu.aigateway.service;

import com.capstone.rebyu.aigateway.dto.DocumentProvenance;
import com.capstone.rebyu.aigateway.dto.KnowledgeDocumentDto;
import com.capstone.rebyu.aigateway.entity.KnowledgeDocument;
import com.capstone.rebyu.aigateway.entity.KnowledgeDocumentImage;
import com.capstone.rebyu.aigateway.mapper.KnowledgeDocumentMapper;
import com.capstone.rebyu.aigateway.repository.KnowledgeDocumentImageRepository;
import com.capstone.rebyu.aigateway.repository.KnowledgeDocumentRepository;
import jakarta.persistence.EntityNotFoundException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@Transactional
public class DocumentIngestionService {

    private final KnowledgeDocumentRepository knowledgeDocumentRepository;
    private final KnowledgeDocumentImageRepository knowledgeDocumentImageRepository;
    private final KnowledgeDocumentMapper knowledgeDocumentMapper;
    private final QuestionSourceImageService questionSourceImageService;
    private final com.capstone.rebyu.certification.service.CertificationReferenceService referenceService;
    private final S3Client s3Client;
    private final String bucketName;

    public DocumentIngestionService(
            KnowledgeDocumentRepository knowledgeDocumentRepository,
            KnowledgeDocumentImageRepository knowledgeDocumentImageRepository,
            KnowledgeDocumentMapper knowledgeDocumentMapper,
            QuestionSourceImageService questionSourceImageService,
            @org.springframework.context.annotation.Lazy
            com.capstone.rebyu.certification.service.CertificationReferenceService referenceService,
            S3Client s3Client,
            @Value("${aws.s3.bucket-name}") String bucketName
    ) {
        this.knowledgeDocumentRepository = knowledgeDocumentRepository;
        this.knowledgeDocumentImageRepository = knowledgeDocumentImageRepository;
        this.knowledgeDocumentMapper = knowledgeDocumentMapper;
        this.questionSourceImageService = questionSourceImageService;
        this.referenceService = referenceService;
        this.s3Client = s3Client;
        this.bucketName = bucketName;
    }

    /** Cuts a filename to at most {@code max} characters, keeping its extension. */
    static String shorten(String name, int max) {
        if (name.length() <= max) return name;
        int dot = name.lastIndexOf('.');
        String ext = (dot > 0 && name.length() - dot <= 10) ? name.substring(dot) : "";
        return name.substring(0, max - ext.length()).trim() + ext;
    }

    public KnowledgeDocumentDto ingest(MultipartFile file, Long certificationId, KnowledgeDocument.UseCase useCase) throws java.io.IOException {
        return ingest(file, certificationId, useCase, null, null);
    }

    /**
     * Stores one reference document with its provenance: who produced it, how it was
     * obtained, how it is known to be genuine and on what basis it may be used. The
     * SHA-256 of the received bytes is kept so the stored copy can be shown unaltered.
     */
    public KnowledgeDocumentDto ingest(
            MultipartFile file, Long certificationId, KnowledgeDocument.UseCase useCase,
            DocumentProvenance provenance, Long uploadedByUserId) throws java.io.IOException {
        String originalName = file.getOriginalFilename() == null ? "document" : file.getOriginalFilename();
        KnowledgeDocument doc = KnowledgeDocument.builder()
                // filename and the "ai-documents/" S3 key both land in varchar(255) columns,
                // so a long upload name has to be shortened, not stored whole.
                .filename(UUID.randomUUID() + "_" + shorten(originalName, 150))
                .originalFilename(shorten(originalName, 255))
                .contentType(file.getContentType())
                .fileSize(file.getSize())
                .certificationId(certificationId)
                .useCase(useCase)
                .status(KnowledgeDocument.DocumentStatus.PROCESSING)
                .uploadedAt(LocalDateTime.now())
                .uploadedByUserId(uploadedByUserId)
                .sha256(sha256(file.getBytes()))
                .build();
        if (provenance != null) applyProvenance(doc, provenance.trimmed());
        doc = knowledgeDocumentRepository.save(doc);

        try {
            String s3Key = "ai-documents/" + doc.getFilename();

            byte[] bytes = file.getBytes();

            s3Client.putObject(
                    PutObjectRequest.builder()
                            .bucket(bucketName)
                            .key(s3Key)
                            .contentType(file.getContentType())
                            .build(),
                    RequestBody.fromBytes(bytes)
            );

            String fallbackText = new String(bytes, StandardCharsets.UTF_8);
            QuestionSourceImageService.ExtractedSource extracted =
                    questionSourceImageService.extract(file, fallbackText);
            persistExtractedImages(doc, extracted.images());

            doc.setS3Key(s3Key);
            doc.setStatus(KnowledgeDocument.DocumentStatus.READY);
            doc.setProcessedAt(LocalDateTime.now());
            doc = knowledgeDocumentRepository.save(doc);

            log.info("Stored document '{}' (id={})", doc.getOriginalFilename(), doc.getKnowledgeDocumentId());
        } catch (Exception e) {
            log.error("Failed to ingest document '{}'", doc.getOriginalFilename(), e);
            doc.setStatus(KnowledgeDocument.DocumentStatus.FAILED);
            knowledgeDocumentRepository.save(doc);
            throw e;
        }

        return knowledgeDocumentMapper.toDto(doc);
    }

    public List<KnowledgeDocumentDto> ingestAll(List<MultipartFile> files, Long certificationId, KnowledgeDocument.UseCase useCase) throws java.io.IOException {
        List<KnowledgeDocumentDto> results = new ArrayList<>();
        for (MultipartFile file : files) {
            results.add(ingest(file, certificationId, useCase));
        }
        return results;
    }

    /** Records or corrects a document's provenance, e.g. for one uploaded before it was asked for. */
    public KnowledgeDocumentDto updateProvenance(Long id, DocumentProvenance provenance) {
        KnowledgeDocument doc = findEntity(id);
        if (provenance == null) throw new IllegalArgumentException("Provenance is required.");
        provenance.validate(doc.getOriginalFilename(), false);
        applyProvenance(doc, provenance.trimmed());
        KnowledgeDocumentDto saved = knowledgeDocumentMapper.toDto(knowledgeDocumentRepository.save(doc));
        referenceService.refreshAfterCommit(doc.getCertificationId());
        return saved;
    }

    @Transactional(readOnly = true)
    public List<KnowledgeDocumentDto> getByCertification(Long certificationId) {
        return knowledgeDocumentRepository.findByCertificationIdOrderByUploadedAtAsc(certificationId).stream()
                .map(knowledgeDocumentMapper::toDto)
                .toList();
    }

    private static void applyProvenance(KnowledgeDocument doc, DocumentProvenance p) {
        doc.setSourceType(p.sourceType());
        doc.setPublisher(p.publisher());
        doc.setSourceUrl(p.sourceUrl());
        doc.setAcquisitionMethod(p.acquisitionMethod());
        doc.setObtainedOn(p.obtainedOn());
        doc.setAuthenticity(p.authenticity());
        doc.setUsagePermission(p.usagePermission());
        doc.setPermissionNote(p.permissionNote());
        doc.setProvenanceUpdatedAt(LocalDateTime.now());
    }

    static String sha256(byte[] bytes) {
        try {
            return java.util.HexFormat.of().formatHex(
                    java.security.MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional(readOnly = true)
    public List<KnowledgeDocumentDto> getAll() {
        return knowledgeDocumentRepository.findAll().stream()
                .map(knowledgeDocumentMapper::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public KnowledgeDocumentDto getById(Long id) {
        return knowledgeDocumentMapper.toDto(findEntity(id));
    }

    /** The stored document itself, for handing out a short-lived link to its file. */
    @Transactional(readOnly = true)
    public KnowledgeDocument getStoredFile(Long id) {
        KnowledgeDocument doc = findEntity(id);
        if (doc.getS3Key() == null || doc.getS3Key().isBlank()) {
            throw new IllegalArgumentException("This document's file is not stored.");
        }
        return doc;
    }

    public void delete(Long id) {
        KnowledgeDocument doc = findEntity(id);

        if (doc.getS3Key() != null) {
            s3Client.deleteObject(DeleteObjectRequest.builder()
                    .bucket(bucketName)
                    .key(doc.getS3Key())
                    .build());
        }

        for (KnowledgeDocumentImage image :
                knowledgeDocumentImageRepository.findByKnowledgeDocument_KnowledgeDocumentId(id)) {
            s3Client.deleteObject(DeleteObjectRequest.builder()
                    .bucket(bucketName)
                    .key(image.getImageKey())
                    .build());
        }

        knowledgeDocumentRepository.delete(doc);
        log.info("Deleted document id={}", id);
    }

    private void persistExtractedImages(
            KnowledgeDocument doc, List<QuestionSourceImageService.ExtractedImage> images) {
        LocalDateTime now = LocalDateTime.now();
        for (QuestionSourceImageService.ExtractedImage image : images) {
            knowledgeDocumentImageRepository.save(KnowledgeDocumentImage.builder()
                    .knowledgeDocument(doc)
                    .imageKey(image.key())
                    .contentType(image.contentType())
                    .pageNumber(image.page())
                    .orderInPage(image.order())
                    .nearbyText(image.nearbyText())
                    .createdAt(now)
                    .build());
        }
        if (!images.isEmpty()) {
            log.info("Linked {} image(s) to document '{}'", images.size(), doc.getOriginalFilename());
        }
    }

    private KnowledgeDocument findEntity(Long id) {
        return knowledgeDocumentRepository.findById(id)
                .orElseThrow(() -> new EntityNotFoundException("KnowledgeDocument not found: " + id));
    }
}
