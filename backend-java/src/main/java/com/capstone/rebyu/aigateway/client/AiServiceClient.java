package com.capstone.rebyu.aigateway.client;

import com.capstone.rebyu.aigateway.dto.AnswerGradingRequestDto;
import com.capstone.rebyu.aigateway.dto.AnswerGradingResultDto;
import com.capstone.rebyu.aigateway.dto.AppendConversationRequest;
import com.capstone.rebyu.aigateway.dto.ChatRequest;
import com.capstone.rebyu.aigateway.dto.ChatResponse;
import com.capstone.rebyu.aigateway.dto.ConversationResponseDto;
import com.capstone.rebyu.aigateway.dto.LessonGenerationDraftResponseDto;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Flux;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Slf4j
@Component
public class AiServiceClient {

    private final WebClient webClient;

    public AiServiceClient(@Qualifier("aiWebClient") WebClient aiWebClient) {
        this.webClient = aiWebClient;
    }

    /**
     * Re-embeds a saved lesson into its certification's vector collection.
     * Fire-and-forget: indexing is best effort and must never fail or slow
     * down the save that triggered it.
     */
    public void indexLessonAsync(Long lessonId) {
        webClient.post()
                .uri("/lessons/{id}/index", lessonId)
                .retrieve()
                .toBodilessEntity()
                .timeout(Duration.ofMinutes(2))
                .subscribe(
                        ok -> log.debug("Indexed lesson {} for retrieval", lessonId),
                        error -> log.warn("Could not index lesson {} for retrieval: {}", lessonId, error.getMessage())
                );
    }

    /**
     * Has the AI service compile and store a certification's reference list: where its review
     * materials, examination questions and reference documents came from (remark 2C).
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> compileCertificationReferences(Long certificationId) {
        try {
            return webClient.post()
                    .uri("/certification/{id}/references/compile", certificationId)
                    .retrieve()
                    .bodyToMono(Map.class)
                    .block(Duration.ofMinutes(2));
        } catch (Exception e) {
            throw new AiServiceException("Could not compile the certification's references", e);
        }
    }

    /** Best-effort recompile after a source changes; never fails the change that triggered it. */
    public void compileCertificationReferencesAsync(Long certificationId) {
        webClient.post()
                .uri("/certification/{id}/references/compile", certificationId)
                .retrieve()
                .toBodilessEntity()
                .timeout(Duration.ofMinutes(2))
                .subscribe(
                        ok -> log.debug("Recompiled references of certification {}", certificationId),
                        error -> log.warn("Could not recompile references of certification {}: {}",
                                certificationId, error.getMessage()));
    }

    public ChatResponse chat(ChatRequest request) {
        try {
            return webClient.post()
                    .uri("/tutor/chat")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(ChatResponse.class)
                    .block();
        } catch (Exception e) {
            throw new AiServiceException("Tutor chat request failed", e);
        }
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> liveTutorTurn(Map<String, Object> event) {
        try {
            return webClient.post().uri("/tutor/live/turn").bodyValue(event).retrieve()
                    .bodyToMono(Map.class).block(Duration.ofSeconds(20));
        } catch (Exception error) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "Live Tutor turn coordination is unavailable. Your response has not been sent; retry when the connection recovers.");
        }
    }

    public Flux<ServerSentEvent<String>> streamChat(ChatRequest request) {
        return webClient.post()
                .uri("/tutor/chat/stream")
                .accept(MediaType.TEXT_EVENT_STREAM)
                .bodyValue(request)
                .httpRequest(httpRequest -> {
                    reactor.netty.http.client.HttpClientRequest nettyRequest = httpRequest.getNativeRequest();
                    nettyRequest.responseTimeout(Duration.ofMinutes(3));
                })
                .retrieve()
                .bodyToFlux(SSE);
    }

    private static final ParameterizedTypeReference<ServerSentEvent<String>> SSE =
            new ParameterizedTypeReference<>() {};

    @SuppressWarnings("unchecked")
    public Map<String, Object> listConversations(String baseSessionId) {
        try {
            return webClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/tutor/conversations")
                            .queryParam("baseSessionId", baseSessionId)
                            .build())
                    .retrieve()
                    .bodyToMono(Map.class)
                    .block(Duration.ofSeconds(30));
        } catch (Exception e) {
            throw new AiServiceException("Tutor chat list request failed", e);
        }
    }

    public ConversationResponseDto getConversation(String sessionId) {
        try {
            return webClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/tutor/conversation")
                            .queryParam("sessionId", sessionId)
                            .build())
                    .retrieve()
                    .bodyToMono(ConversationResponseDto.class)
                    .block();
        } catch (Exception e) {
            throw new AiServiceException("Tutor conversation request failed", e);
        }
    }

    public ConversationResponseDto appendConversation(AppendConversationRequest request) {
        try {
            return webClient.post()
                    .uri("/tutor/conversation/messages")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(ConversationResponseDto.class)
                    .block();
        } catch (Exception e) {
            throw new AiServiceException("Recording the tutor conversation turn failed", e);
        }
    }

    public LessonGenerationDraftResponseDto generateLessonDraft(
            Long lessonId, List<MultipartFile> files, String additionalInstructions) {
        try {
            MultipartBodyBuilder parts = new MultipartBodyBuilder();
            parts.part("lessonId", lessonId);
            if (additionalInstructions != null) {
                parts.part("additionalInstructions", additionalInstructions);
            }
            attachFiles(parts, files);

            return webClient.post()
                    .uri("/lessons/generate")
                    .contentType(MediaType.MULTIPART_FORM_DATA)
                    .body(BodyInserters.fromMultipartData(parts.build()))
                    .retrieve()
                    .bodyToMono(LessonGenerationDraftResponseDto.class)
                    .block();
        } catch (Exception e) {
            throw new AiServiceException("Lesson draft generation request failed", e);
        }
    }

    private static final Duration SCREEN_TIMEOUT = Duration.ofSeconds(5);

/**
     * What the tutor screen decided about one learner message: {@code strike} is the
     * strike-worthy reason (tutor_guard.severe_reason) or null; {@code alert} is the safety
     * alert to raise to staff (self_harm, abuse, threat, data_probe) or null.
     */
    public record TutorScreen(String strike, String alert) {
        public static final TutorScreen CLEAR = new TutorScreen(null, null);
    }

    @SuppressWarnings("unchecked")
    public TutorScreen screenTutorMessage(String message) {
        Map<String, Object> result = webClient.post()
                .uri("/tutor/screen")
                .bodyValue(Map.of("message", message.length() > 20000 ? message.substring(0, 20000) : message))
                .retrieve()
                .bodyToMono(Map.class)
                .block(SCREEN_TIMEOUT);
        if (result == null) return TutorScreen.CLEAR;
        String strike = Boolean.TRUE.equals(result.get("severe")) && result.get("reason") instanceof String reason
                ? reason : null;
        String alert = result.get("alert") instanceof String kind && !kind.isBlank() ? kind : null;
        return new TutorScreen(strike, alert);
    }

    private static final Duration DIALOGUE_TIMEOUT = Duration.ofSeconds(90);

    @SuppressWarnings("unchecked")
    public Map<String, Object> tutorDialogue(Map<String, Object> request) {
        try {
            return webClient.post()
                    .uri("/tutor/dialogue")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(Map.class)
                    .block(DIALOGUE_TIMEOUT);
        } catch (Exception e) {
            throw new AiServiceException("The tutor is unavailable right now. Please try again.", e);
        }
    }

    private static final Duration REFLECTION_TIMEOUT = Duration.ofSeconds(90);

    public com.capstone.rebyu.reflection.dto.ReflectionDtos.GeneratedReflection generateReflection(
            com.capstone.rebyu.reflection.dto.ReflectionDtos.GenerationRequest request) {
        try {
            return webClient.post()
                    .uri("/reflections/generate")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(com.capstone.rebyu.reflection.dto.ReflectionDtos.GeneratedReflection.class)
                    .block(REFLECTION_TIMEOUT);
        } catch (Exception e) {
            throw new AiServiceException("Reflection generation request failed", e);
        }
    }

    private static final Duration STUDY_NOTE_TIMEOUT = Duration.ofSeconds(45);

    /** Reads a learner's free-text study note into the rules the plan builder accepts. */
    public com.capstone.rebyu.aigateway.dto.StudyPlanNoteDtos.Rules readStudyPlanNote(
            com.capstone.rebyu.aigateway.dto.StudyPlanNoteDtos.Request request) {
        try {
            return webClient.post()
                    .uri("/study-plans/read-note")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(com.capstone.rebyu.aigateway.dto.StudyPlanNoteDtos.Rules.class)
                    .block(STUDY_NOTE_TIMEOUT);
        } catch (Exception e) {
            throw new AiServiceException("Could not read your study note right now.", e);
        }
    }

    private static final Duration GRADING_TIMEOUT = Duration.ofSeconds(60);

    public Optional<AnswerGradingResultDto> gradeAnswer(AnswerGradingRequestDto request) {
        try {
            AnswerGradingResultDto result = webClient.post()
                    .uri("/assessments/grade-answer")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(AnswerGradingResultDto.class)
                    .block(GRADING_TIMEOUT);
            return Optional.ofNullable(result);
        } catch (WebClientResponseException e) {
            if (e.getStatusCode().is4xxClientError()) {
                log.error("Answer grading rejected with {} -- not retrying. "
                                + "Check that POST /assessments/grade-answer exists on the AI service.",
                        e.getStatusCode(), e);
                throw new AiServiceException(
                        "Answer grading endpoint returned " + e.getStatusCode(), e);
            }
            log.warn("Answer grading failed with {} -- retryable", e.getStatusCode(), e);
            return Optional.empty();
        } catch (Exception e) {
            log.warn("Answer grading request failed [{}]: {}",
                    e.getClass().getSimpleName(), e.getMessage(), e);
            return Optional.empty();
        }
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> generateStudyAid(String type, String lessonName, Long lessonId) {
        try {
            Map<String, Object> body = Map.of(
                    "type", type,
                    "lessonName", lessonName == null ? "" : lessonName,
                    "lessonId", lessonId
            );
            return webClient.post()
                    .uri("/study-aids/generate")
                    .bodyValue(body)
                    .retrieve()
                    .bodyToMono(Map.class)
                    .block();
        } catch (Exception e) {
            throw new AiServiceException("Study aid generation request failed", e);
        }
    }

    private void attachFiles(MultipartBodyBuilder parts, List<MultipartFile> files) throws IOException {
        if (files == null) {
            return;
        }
        for (MultipartFile file : files) {
            if (file == null || file.isEmpty()) {
                continue;
            }
            parts.part("files", new ByteArrayResource(file.getBytes()) {
                        @Override
                        public String getFilename() {
                            return file.getOriginalFilename();
                        }
                    })
                    .contentType(MediaType.parseMediaType(
                            file.getContentType() != null ? file.getContentType() : "application/octet-stream"));
        }
    }
}
