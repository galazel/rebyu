package com.capstone.rebyu.certification.service;

import com.capstone.rebyu.aigateway.client.AiServiceClient;
import com.capstone.rebyu.certification.entity.Certification;
import com.capstone.rebyu.certification.repository.CertificationRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A certification's references: where its review materials, examination questions and
 * reference documents came from, how they were obtained, how they are known to be genuine and
 * on what basis REBYU may use them (panel remark 2C).
 *
 * <p>The list is compiled by the AI service's compile_references step on every generation run
 * and stored on the certification; this service reads it, asks for it to be compiled when a
 * certification has none yet (one built by hand or by import), and recompiles it after an
 * administrator records a document's provenance.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CertificationReferenceService {

    private final CertificationRepository certificationRepository;
    private final AiServiceClient aiServiceClient;
    private final ObjectMapper objectMapper;

    /**
     * @param forAdmin administrators also see the open items (what still has to be documented
     *                 or cleared); learners see the references themselves.
     */
    public Map<String, Object> get(Long certificationId, boolean forAdmin) {
        Certification certification = certificationRepository.findById(certificationId)
                .orElseThrow(() -> new EntityNotFoundException("Certification not found: " + certificationId));

        Map<String, Object> references = parse(certification.getReferencesJson());
        if (references == null) {
            try {
                references = aiServiceClient.compileCertificationReferences(certificationId);
            } catch (Exception e) {
                log.warn("References of certification {} are not compiled yet: {}", certificationId, e.getMessage());
                references = new LinkedHashMap<>();
                references.put("compiled_at", null);
                references.put("note", "The reference list has not been compiled yet.");
            }
        }
        Map<String, Object> view = new LinkedHashMap<>(references);
        view.put("certification_id", certificationId);
        view.put("certification_title", certification.getTitle());
        if (!forAdmin) view.remove("open_items");
        return view;
    }

    /** Compiles the list now and returns it; for the administrator's refresh button. */
    public Map<String, Object> refresh(Long certificationId) {
        if (!certificationRepository.existsById(certificationId)) {
            throw new EntityNotFoundException("Certification not found: " + certificationId);
        }
        aiServiceClient.compileCertificationReferences(certificationId);
        return get(certificationId, true);
    }

    /** Recompiles once the current transaction commits, so the AI service reads the new data. */
    public void refreshAfterCommit(Long certificationId) {
        if (certificationId == null) return;
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            aiServiceClient.compileCertificationReferencesAsync(certificationId);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                aiServiceClient.compileCertificationReferencesAsync(certificationId);
            }
        });
    }

    private Map<String, Object> parse(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return objectMapper.readValue(json, new TypeReference<LinkedHashMap<String, Object>>() {});
        } catch (Exception e) {
            log.warn("Stored references are not valid JSON: {}", e.getMessage());
            return null;
        }
    }
}
