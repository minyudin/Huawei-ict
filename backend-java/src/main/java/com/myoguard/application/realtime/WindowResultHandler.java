package com.myoguard.application.realtime;

import com.myoguard.integration.ai.dto.PredictResponse;

/** Consumes an inference result of one window (persist, risk, stage, events, push). */
public interface WindowResultHandler {
    void onResult(SessionRuntime runtime, WindowJob job, PredictResponse response);
}
