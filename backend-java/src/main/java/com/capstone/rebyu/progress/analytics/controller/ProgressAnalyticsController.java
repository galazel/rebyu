package com.capstone.rebyu.progress.analytics.controller;

import com.capstone.rebyu.auth.dto.CurrentUserDto;
import com.capstone.rebyu.auth.service.CognitoAuthService;
import com.capstone.rebyu.progress.analytics.dto.ProgressAnalyticsDtos.ProgressAnalyticsResponse;
import com.capstone.rebyu.progress.analytics.service.ProgressAnalyticsService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.time.LocalDate;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/learners/me/certifications")
@RequiredArgsConstructor
public class ProgressAnalyticsController {

    private final ProgressAnalyticsService progressAnalyticsService;
    private final CognitoAuthService auth;

    /** Progress analytics, optionally for a window; `to` is inclusive. The
     *  window scopes attempts and the figures drawn from them. Mastery,
     *  readiness and lesson completion are running estimates with no stored
     *  history, so they stay current and the response's `window` says so. */
    @GetMapping("/{certificationId}/progress-analytics")
    public ProgressAnalyticsResponse getProgressAnalytics(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable Long certificationId,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        if (from != null && to != null && to.isBefore(from)) {
            throw new IllegalArgumentException("The end of the range cannot be before its start");
        }
        return progressAnalyticsService.getProgressAnalytics(me(jwt), certificationId, from, to);
    }

    private Long me(Jwt jwt) {
        if (jwt == null) {
            throw new IllegalArgumentException("Authentication is required");
        }
        CurrentUserDto user = auth.syncCurrentUser(jwt, jwt.getTokenValue());
        if (user.learnerId() == null) {
            throw new IllegalArgumentException("A learner account is required");
        }
        return user.learnerId();
    }
}
