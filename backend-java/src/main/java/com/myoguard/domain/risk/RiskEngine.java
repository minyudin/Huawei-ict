package com.myoguard.domain.risk;

import com.myoguard.domain.risk.RiskModels.RiskAssessment;
import com.myoguard.domain.risk.RiskModels.RiskInput;

/**
 * Risk engine (decoupling spec section 6). Input: AI result, personal baseline, sitting duration.
 * Signal-quality gating is applied by the caller (low-confidence windows are never passed in).
 */
public interface RiskEngine {
    RiskAssessment assess(RiskInput input);
}
