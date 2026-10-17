package com.myoguard.controller;

import com.myoguard.application.ExportService;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;

/** Session data export as CSV (window features / raw sEMG). */
@RestController
@RequestMapping("/api/v1/sessions/{sessionId}/export")
@RequiredArgsConstructor
public class ExportController {
    private final ExportService exportService;

    @GetMapping("/windows.csv")
    public void windows(@PathVariable Long sessionId, HttpServletResponse res) throws IOException {
        exportService.windowsCsv(sessionId, res);
    }

    @GetMapping("/raw.csv")
    public void raw(@PathVariable Long sessionId, @RequestParam(required = false) Integer downsample,
                    HttpServletResponse res) throws IOException {
        exportService.rawCsv(sessionId, downsample, res);
    }
}
