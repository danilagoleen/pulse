export type BpmLockPolicyConfig = {
  minBpm: number;
  maxBpm: number;
  minConfidenceToUpdate: number;
  lowConfidenceMaxJump: number;
  lockLerp: number;
};

export const DEFAULT_BPM_LOCK_POLICY: BpmLockPolicyConfig = {
  minBpm: 50,
  maxBpm: 190,
  minConfidenceToUpdate: 0.45,
  lowConfidenceMaxJump: 6,
  lockLerp: 0.18,
};

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

export const nextLockedBpm = (
  previousLockedBpm: number | null,
  observedBpm: number,
  confidence: number,
  cfg: BpmLockPolicyConfig = DEFAULT_BPM_LOCK_POLICY,
): number => {
  const observed = clamp(observedBpm, cfg.minBpm, cfg.maxBpm);
  if (previousLockedBpm === null || !Number.isFinite(previousLockedBpm)) {
    return observed;
  }

  const prev = clamp(previousLockedBpm, cfg.minBpm, cfg.maxBpm);
  const delta = observed - prev;

  if (confidence < cfg.minConfidenceToUpdate && Math.abs(delta) > cfg.lowConfidenceMaxJump) {
    return prev;
  }

  const next = prev + delta * cfg.lockLerp;
  return clamp(next, cfg.minBpm, cfg.maxBpm);
};
