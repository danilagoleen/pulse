export type ScaleCommitPolicyConfig = {
  jepaCloseRaceDelta: number;
  jepaCommitMinConfidence: number;
  jepaCommitMinMargin: number;
  keyScoreHighThreshold: number;
  keyHighScoreRequiredHits: number;
  keyLowScoreRequiredHits: number;
  keyHighScoreHoldMs: number;
  keyLowScoreHoldMs: number;
};

export const DEFAULT_SCALE_COMMIT_POLICY: ScaleCommitPolicyConfig = {
  jepaCloseRaceDelta: 0.12,
  jepaCommitMinConfidence: 0.56,
  jepaCommitMinMargin: 0.04,
  keyScoreHighThreshold: 8,
  keyHighScoreRequiredHits: 1,
  keyLowScoreRequiredHits: 2,
  keyHighScoreHoldMs: 250,
  keyLowScoreHoldMs: 550,
};

export const shouldAskJepaRerank = (
  top1Confidence: number,
  top2Confidence: number | null,
  genericTop: boolean,
  deterministicCandidate: string | null,
  cfg: ScaleCommitPolicyConfig = DEFAULT_SCALE_COMMIT_POLICY,
): boolean => {
  const closeRace = top2Confidence !== null
    ? Math.abs(top1Confidence - top2Confidence) <= cfg.jepaCloseRaceDelta
    : false;
  return genericTop || closeRace || !deterministicCandidate;
};

export const shouldCommitJepaTopCandidate = (
  bestConfidence: number,
  margin: number,
  cfg: ScaleCommitPolicyConfig = DEFAULT_SCALE_COMMIT_POLICY,
): boolean => bestConfidence >= cfg.jepaCommitMinConfidence && margin >= cfg.jepaCommitMinMargin;

export const getKeyCommitRequirements = (
  detectionScore: number,
  cfg: ScaleCommitPolicyConfig = DEFAULT_SCALE_COMMIT_POLICY,
): { requiredHits: number; requiredHoldMs: number } => {
  const highScore = detectionScore >= cfg.keyScoreHighThreshold;
  return highScore
    ? {
      requiredHits: cfg.keyHighScoreRequiredHits,
      requiredHoldMs: cfg.keyHighScoreHoldMs,
    }
    : {
      requiredHits: cfg.keyLowScoreRequiredHits,
      requiredHoldMs: cfg.keyLowScoreHoldMs,
    };
};
