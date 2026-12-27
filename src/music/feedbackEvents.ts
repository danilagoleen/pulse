import { FEEDBACK_SCHEMA_VERSION, type ExplicitFeedback, type PersonalizationEvent } from "./PersonalizationFeedback";

export interface BuildFeedbackEventInput {
  userId: string;
  sessionId: string;
  detectedScale: string | null;
  committedScale: string | null;
  genre: string | null;
  bpm: number | null;
  confidence: number;
  playSec: number;
  skipFlag: boolean;
  explicitFeedback: ExplicitFeedback;
  ts?: number;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

export const buildFeedbackEvent = (input: BuildFeedbackEventInput): PersonalizationEvent => {
  const trimmedDetected = input.detectedScale?.trim() || null;
  const trimmedCommitted = input.committedScale?.trim() || null;
  const trimmedGenre = input.genre?.trim() || null;
  return {
    schema_version: FEEDBACK_SCHEMA_VERSION,
    user_id: input.userId,
    session_id: input.sessionId,
    ts: input.ts ?? Date.now(),
    detected_scale: trimmedDetected,
    committed_scale: trimmedCommitted,
    genre: trimmedGenre,
    bpm: input.bpm === null ? null : Math.round(input.bpm),
    confidence: clamp(input.confidence, 0, 1),
    play_sec: Math.max(0, Math.round(input.playSec)),
    skip_flag: input.skipFlag,
    explicit_feedback: input.explicitFeedback,
  };
};

export const isValidFeedbackEvent = (event: unknown): event is PersonalizationEvent => {
  if (!event || typeof event !== "object") return false;
  const row = event as PersonalizationEvent;
  if (typeof row.user_id !== "string" || row.user_id.length === 0) return false;
  if (typeof row.session_id !== "string" || row.session_id.length === 0) return false;
  if (typeof row.ts !== "number" || !Number.isFinite(row.ts)) return false;
  if (typeof row.confidence !== "number" || row.confidence < 0 || row.confidence > 1) return false;
  if (typeof row.play_sec !== "number" || row.play_sec < 0) return false;
  if (typeof row.skip_flag !== "boolean") return false;
  if (!["like", "dislike", "neutral", null].includes(row.explicit_feedback)) return false;
  if (
    row.schema_version !== undefined &&
    (typeof row.schema_version !== "number" || !Number.isFinite(row.schema_version) || row.schema_version < 1)
  ) {
    return false;
  }
  return true;
};
