package com.myoguard.controller;

import com.myoguard.application.DeviceService;
import com.myoguard.common.ApiResponse;
import com.myoguard.common.PageResult;
import com.myoguard.dto.BindRequest;
import com.myoguard.dto.DeviceCreateRequest;
import com.myoguard.dto.DeviceUpdateRequest;
import com.myoguard.dto.HeartbeatRequest;
import com.myoguard.vo.DeviceStatusVO;
import com.myoguard.vo.DeviceVO;
import com.myoguard.vo.HeartbeatVO;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

/** Devices (section 5). Heartbeat also accepts X-Device-Secret. */
@RestController
@RequestMapping("/api/v1/devices")
@RequiredArgsConstructor
public class DeviceController {
    private final DeviceService deviceService;

    @PostMapping
    public ApiResponse<DeviceVO> register(@Valid @RequestBody DeviceCreateRequest req) {
        return ApiResponse.ok(deviceService.register(req));
    }

    @GetMapping
    public ApiResponse<PageResult<DeviceVO>> list(@RequestParam(defaultValue = "1") long page,
                                                  @RequestParam(defaultValue = "20") long pageSize,
                                                  @RequestParam(required = false) String status) {
        return ApiResponse.ok(deviceService.list(page, pageSize, status));
    }

    @GetMapping("/{deviceId}")
    public ApiResponse<DeviceVO> detail(@PathVariable Long deviceId) {
        return ApiResponse.ok(deviceService.detail(deviceId));
    }

    @PutMapping("/{deviceId}")
    public ApiResponse<DeviceVO> update(@PathVariable Long deviceId, @Valid @RequestBody DeviceUpdateRequest req) {
        return ApiResponse.ok(deviceService.update(deviceId, req));
    }

    @PostMapping("/{deviceId}/bind")
    public ApiResponse<DeviceVO> bind(@PathVariable Long deviceId, @RequestBody(required = false) BindRequest req) {
        return ApiResponse.ok(deviceService.bind(deviceId, req));
    }

    @PostMapping("/{deviceId}/unbind")
    public ApiResponse<DeviceVO> unbind(@PathVariable Long deviceId) {
        return ApiResponse.ok(deviceService.unbind(deviceId));
    }

    @PostMapping("/{deviceId}/heartbeat")
    public ApiResponse<HeartbeatVO> heartbeat(@PathVariable Long deviceId, @RequestBody(required = false) HeartbeatRequest req) {
        return ApiResponse.ok(deviceService.heartbeat(deviceId, req));
    }

    @GetMapping("/{deviceId}/status")
    public ApiResponse<DeviceStatusVO> status(@PathVariable Long deviceId) {
        return ApiResponse.ok(deviceService.status(deviceId));
    }
}
