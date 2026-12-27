export type ExplicitFeedback = "like" | "dislike" | "neutral" | null;
export const FEEDBACK_SCHEMA_VERSION = 1;

export interface PersonalizationEvent {
  schema_version?: number;
  user_id: string;
  session_id: string;
  ts: number;
  detected_scale: string | null;
  committed_scale: string | null;
  genre: string | null;
  bpm: number | null;
  confidence: number;
  play_sec: number;
  skip_flag: boolean;
  explicit_feedback: ExplicitFeedback;
}

export interface PreferenceProfile {
  generated_at: number;
  decay_half_life_hours: number;
  explicit_weight: number;
  implicit_weight: number;
  scale_weights: Record<string, number>;
  genre_weights: Record<string, number>;
  event_count: number;
}

export interface BuildPreferenceOptions {
  nowTs?: number;
  decayHalfLifeHours?: number;
  explicitWeight?: number;
  implicitWeight?: number;
}

export interface CandidateScore {
  name: string;
  confidence: number;
}

export interface PreferenceContext {
  genre?: string | null;
  bpm?: number | null;
  maxBias?: number;
  scaleWeightFactor?: number;
  genreWeightFactor?: number;
}

export const DEFAULT_PERSONALIZATION_MAX_BIAS = 0.08;
export const DEFAULT_PERSONALIZATION_SCALE_FACTOR = 0.04;
export const DEFAULT_PERSONALIZATION_GENRE_FACTOR = 0.03;

const inMemoryEvents: PersonalizationEvent[] = [];

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

const normalizeScaleKey = (value: string | null): string | null => {
  if (!value) return null;
  const key = value.trim();
  return key.length > 0 ? key : null;
};

const toNormalizedEvent = (event: PersonalizationEvent): PersonalizationEvent => ({
  ...event,
  schema_version:
    typeof event.schema_version === "number" && Number.isFinite(event.schema_version) && event.schema_version >= 1
      ? Math.floor(event.schema_version)
      : FEEDBACK_SCHEMA_VERSION,
  detected_scale: normalizeScaleKey(event.detected_scale),
  committed_scale: normalizeScaleKey(event.committed_scale),
  genre: event.genre ? event.genre.trim().toLowerCase() : null,
  confidence: clamp(event.confidence, 0, 1),
  play_sec: Math.max(0, event.play_sec),
});

const implicitSignal = (event: PersonalizationEvent): number => {
  if (event.skip_flag) return -0.7;
  if (event.play_sec >= 90) return 0.35;
  if (event.play_sec >= 30) return 0.2;
  if (event.play_sec >= 10) return 0.08;
  return -0.08;
};

const explicitSignal = (feedback: ExplicitFeedback): number => {
  if (feedback === "like") return 1;
  if (feedback === "dislike") return -1;
  return 0;
};

const exponentialDecay = (ageMs: number, halfLifeHours: number): number => {
  if (halfLifeHours <= 0) return 1;
  const halfLifeMs = halfLifeHours * 3600 * 1000;
  if (ageMs <= 0) return 1;
  return Math.pow(0.5, ageMs / halfLifeMs);
};

export const logImplicitFeedback = (event: Omit<PersonalizationEvent, "explicit_feedback"> & { explicit_feedback?: ExplicitFeedback }): PersonalizationEvent => {
  const normalized = toNormalizedEvent({ ...event, explicit_feedback: null });
  inMemoryEvents.push(normalized);
  return normalized;
};

export const logExplicitFeedback = (event: PersonalizationEvent): PersonalizationEvent => {
  const normalized = toNormalizedEvent(event);
  inMemoryEvents.push(normalized);
  return normalized;
};

export const getLoggedFeedbackEvents = (): PersonalizationEvent[] => [...inMemoryEvents];

export const clearLoggedFeedbackEvents = (): void => {
  inMemoryEvents.length = 0;
};

export const buildPreferenceProfile = (
  events: PersonalizationEvent[],
  options: BuildPreferenceOptions = {},
): PreferenceProfile => {
  const nowTs = options.nowTs ?? Date.now();
  const decayHalfLifeHours = options.decayHalfLifeHours ?? 72;
  const explicitWeight = options.explicitWeight ?? 2.5;
  const implicitWeight = options.implicitWeight ?? 1.0;

  const scaleAccum = new Map<string, number>();
  const genreAccum = new Map<string, number>();

  for (const rawEvent of events) {
    const event = toNormalizedEvent(rawEvent);
    const ageMs = Math.max(0, nowTs - event.ts);
    const decay = exponentialDecay(ageMs, decayHalfLifeHours);

    const implicit = implicitSignal(event) * implicitWeight;
    const explicit = explicitSignal(event.explicit_feedback) * explicitWeight;
    const confidenceFactor = 0.4 + event.confidence * 0.6;
    const totalSignal = (implicit + explicit) * decay * confidenceFactor;

    const scaleKey = event.committed_scale || event.detected_scale;
    if (scaleKey) {
      scaleAccum.set(scaleKey, (scaleAccum.get(scaleKey) ?? 0) + totalSignal);
    }

    if (event.genre) {
      genreAccum.set(event.genre, (genreAccum.get(event.genre) ?? 0) + totalSignal * 0.45);
    }
  }

  const toObject = (m: Map<string, number>): Record<string, number> => {
    const obj: Record<string, number> = {};
    for (const [k, v] of m.entries()) {
      obj[k] = Number(v.toFixed(6));
    }
    return obj;
  };

  return {
    generated_at: nowTs,
    decay_half_life_hours: decayHalfLifeHours,
    explicit_weight: explicitWeight,
    implicit_weight: implicitWeight,
    scale_weights: toObject(scaleAccum),
    genre_weights: toObject(genreAccum),
    event_count: events.length,
  };
};

export const applyPreferenceBias = (
  candidates: CandidateScore[],
  profile: PreferenceProfile,
  context: PreferenceContext = {},
): CandidateScore[] => {
  const genreKey = context.genre ? context.genre.trim().toLowerCase() : null;
  const maxBias = context.maxBias ?? DEFAULT_PERSONALIZATION_MAX_BIAS;
  const scaleWeightFactor = context.scaleWeightFactor ?? DEFAULT_PERSONALIZATION_SCALE_FACTOR;
  const genreWeightFactor = context.genreWeightFactor ?? DEFAULT_PERSONALIZATION_GENRE_FACTOR;

  return candidates.map((candidate) => {
    const scaleBias = profile.scale_weights[candidate.name] ?? 0;
    const genreBias = genreKey ? (profile.genre_weights[genreKey] ?? 0) : 0;

    // Deterministic-first: apply only to existing candidates, no insertion.
    const rawBias = scaleBias * scaleWeightFactor + genreBias * genreWeightFactor;
    const boundedBias = clamp(rawBias, -maxBias, maxBias);

    return {
      ...candidate,
      confidence: clamp(Number((candidate.confidence + boundedBias).toFixed(6)), 0, 1),
    };
  });
};
