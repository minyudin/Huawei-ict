package com.myoguard.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.myoguard.application.IotdaForwardService;
import com.myoguard.common.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/** Huawei Cloud IoTDA rule-engine HTTP push target; authenticated by the X-Iotda-Token header or ?token= (shared secret), not JWT. */
@RestController
@RequestMapping("/api/v1/integration/iotda")
@RequiredArgsConstructor
public class IotdaController {
    private final IotdaForwardService service;

    @PostMapping("/forward")
    public ApiResponse<Map<String, Object>> forward(
            @RequestHeader(value = IotdaForwardService.TOKEN_HEADER, required = false) String header,
            @RequestParam(value = "token", required = false) String query,
            @RequestBody JsonNode body) {
        return ApiResponse.ok(service.handle(header != null ? header : query, body));
    }
}
