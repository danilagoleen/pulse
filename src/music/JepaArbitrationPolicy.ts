export type JepaArbitrationConfig = {
  closeRaceDelta: number;
  minTop1ConfidenceForJepa: number;
  requestCooldownMs: number;
};

export const DEFAULT_JEPA_ARBITRATION_CONFIG: JepaArbitrationConfig = {
  closeRaceDelta: 0.12,
  minTop1ConfidenceForJepa: 0.42,
  requestCooldownMs: 1400,
};

export type JepaDecisionInput = {
  top1Confidence: number | null;
  top2Confidence: number | null;
  genericTop: boolean;
  deterministicCandidate: string | null;
  nowMs: number;
  lastRequestAtMs: number | null;
};

export type JepaDecision = {
  shouldRequest: boolean;
  reason:
    | "generic_top"
    | "close_race"
    | "no_deterministic_commit"
    | "cooldown"
    | "deterministic_ready"
    | "low_confidence"
    | "no_top1"
    | "no_trigger";
};

export const decideJepaRequest = (
  input: JepaDecisionInput,
  cfg: JepaArbitrationConfig = DEFAULT_JEPA_ARBITRATION_CONFIG,
): JepaDecision => {
  const {
    top1Confidence,
    top2Confidence,
    genericTop,
    deterministicCandidate,
    nowMs,
    lastRequestAtMs,
  } = input;

  if (top1Confidence === null) {
    return { shouldRequest: false, reason: "no_top1" };
  }

  if (lastRequestAtMs !== null && nowMs - lastRequestAtMs < cfg.requestCooldownMs) {
    return { shouldRequest: false, reason: "cooldown" };
  }

  if (deterministicCandidate && !genericTop) {
    return { shouldRequest: false, reason: "deterministic_ready" };
  }

  const closeRace = top2Confidence !== null
    ? Math.abs(top1Confidence - top2Confidence) <= cfg.closeRaceDelta
    : false;

  if (genericTop) {
    return { shouldRequest: true, reason: "generic_top" };
  }
  if (closeRace) {
    return { shouldRequest: true, reason: "close_race" };
  }
  if (!deterministicCandidate) {
    if (top1Confidence >= cfg.minTop1ConfidenceForJepa) {
      return { shouldRequest: true, reason: "no_deterministic_commit" };
    }
    return { shouldRequest: false, reason: "low_confidence" };
  }

  return { shouldRequest: false, reason: "no_trigger" };
};
