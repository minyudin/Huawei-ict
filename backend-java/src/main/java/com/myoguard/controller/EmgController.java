package com.myoguard.controller;

import com.myoguard.application.EmgService;
import com.myoguard.application.IngestService;
import com.myoguard.common.ApiResponse;
import com.myoguard.dto.ChunkRequest;
import com.myoguard.security.UserContext;
import com.myoguard.vo.ChunkAckVO;
import com.myoguard.vo.EmgMetadataVO;
import com.myoguard.vo.EmgSegmentVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

/** EMG data entry (section 8): chunk upload (JWT or X-Device-Secret), file import, metadata, segments. */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class EmgController {
    private final IngestService ingestService;
    private final EmgService emgService;

    @PostMapping("/emg/chunks")
    public ApiResponse<ChunkAckVO> chunk(@Valid @RequestBody ChunkRequest req) {
        return ApiResponse.ok(ingestService.ingestChunk(req, UserContext.require()));
    }

    @PostMapping(value = "/emg/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<Map<String, Object>> importFile(@RequestParam("file") MultipartFile file,
                                                       @RequestParam("sessionId") Long sessionId,
                                                       @RequestParam(value = "samplingRate", required = false) Integer samplingRate,
                                                       @RequestParam(value = "format", required = false) String format) {
        return ApiResponse.ok(emgService.importFile(file, sessionId, samplingRate, format));
    }

    @GetMapping("/sessions/{sessionId}/emg/metadata")
    public ApiResponse<EmgMetadataVO> metadata(@PathVariable Long sessionId) {
        return ApiResponse.ok(emgService.metadata(sessionId));
    }

    @GetMapping("/sessions/{sessionId}/emg/segment")
    public ApiResponse<EmgSegmentVO> segment(@PathVariable Long sessionId,
                                             @RequestParam(defaultValue = "0") long startMs,
                                             @RequestParam(defaultValue = "10000") long durationMs,
                                             @RequestParam(required = false) Integer downsample) {
        return ApiResponse.ok(emgService.segment(sessionId, startMs, durationMs, downsample));
    }
}
