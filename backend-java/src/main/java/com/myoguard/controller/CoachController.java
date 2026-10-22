package com.myoguard.controller;

import com.myoguard.application.support.AccessGuard;
import com.myoguard.common.ApiResponse;
import com.myoguard.config.MyoGuardProperties;
import com.myoguard.integration.storage.ObsUrlSigner;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Demonstration videos of intervention actions (MetaStudio digital-human coach), configured with
 * {@code myoguard.coach.videos}. Videos in the OBS bucket are handed out as temporary signed URLs; a type without a
 * video is simply absent and the page keeps showing the text suggestion.
 */
@Slf4j
@RestController
@RequestMapping("/api/v1/coach")
@RequiredArgsConstructor
public class CoachController {
    private final MyoGuardProperties props;
    private final ObsUrlSigner signer;
    private final AccessGuard guard;

    @GetMapping("/videos")
    public ApiResponse<List<Map<String, Object>>> videos() {
        guard.user();
        MyoGuardProperties.Coach c = props.getCoach();
        List<Map<String, Object>> out = new ArrayList<>();
        for (String entry : (c.getVideos() == null ? "" : c.getVideos()).split(",")) {
            int eq = entry.indexOf('=');
            if (eq <= 0) {
                continue;
            }
            String type = entry.substring(0, eq).trim().toUpperCase();
            String value = entry.substring(eq + 1).trim();
            if (type.isEmpty() || value.isEmpty()) {
                continue;
            }
            String url;
            String source;
            if (value.startsWith("obs:")) {
                source = "OBS";
                try {
                    url = signer.sign(value.substring(4).replaceFirst("^/+", ""), Math.max(60, c.getUrlTtlSeconds()));
                } catch (RuntimeException e) {
                    log.warn("cannot sign coach video {}: {}", value, e.getMessage());
                    url = null;
                }
                if (url == null) {
                    continue; // OBS not configured: no video rather than a broken player
                }
            } else {
                source = "URL";
                url = value;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("type", type);
            m.put("url", url);
            m.put("source", source);
            m.put("provider", "METASTUDIO");
            out.add(m);
        }
        return ApiResponse.ok(out);
    }
}
