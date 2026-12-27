export const SPECTRAL_TELEMETRY_SCHEMA_VERSION = 1;

export interface SpectralTelemetryEvent {
  schema_version: number;
  ts: number;
  source: "smart_audio";
  event: "bpm_lock" | "key_detect" | "scale_top3";
  bpm: number | null;
  beat_phase: number | null;
  confidence: number | null;
  key: string | null;
  note: string | null;
  score: number | null;
  detected_notes_count: number | null;
  top_scales: string[] | null;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

const round = (value: number, digits = 3): number => {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
};

export const buildBpmLockTelemetryEvent = (input: {
  bpm: number;
  beatPhase: number;
  confidence: number;
  ts?: number;
}): SpectralTelemetryEvent => ({
  schema_version: SPECTRAL_TELEMETRY_SCHEMA_VERSION,
  ts: input.ts ?? Date.now(),
  source: "smart_audio",
  event: "bpm_lock",
  bpm: Math.round(input.bpm),
  beat_phase: round(clamp(input.beatPhase, 0, 1)),
  confidence: round(clamp(input.confidence, 0, 1)),
  key: null,
  note: null,
  score: null,
  detected_notes_count: null,
  top_scales: null,
});

export const buildKeyDetectTelemetryEvent = (input: {
  bpm: number | null;
  beatPhase: number;
  key: string;
  note: string;
  score: number;
  confidence: number | null;
  detectedNotesCount: number;
  ts?: number;
}): SpectralTelemetryEvent => ({
  schema_version: SPECTRAL_TELEMETRY_SCHEMA_VERSION,
  ts: input.ts ?? Date.now(),
  source: "smart_audio",
  event: "key_detect",
  bpm: input.bpm === null ? null : Math.round(input.bpm),
  beat_phase: round(clamp(input.beatPhase, 0, 1)),
  confidence: input.confidence === null ? null : round(clamp(input.confidence, 0, 1)),
  key: input.key,
  note: input.note,
  score: round(Math.max(0, input.score)),
  detected_notes_count: Math.max(0, Math.round(input.detectedNotesCount)),
  top_scales: null,
});

export const buildScaleTop3TelemetryEvent = (input: {
  bpm: number | null;
  beatPhase: number;
  confidence: number | null;
  topScales: string[];
  ts?: number;
}): SpectralTelemetryEvent => ({
  schema_version: SPECTRAL_TELEMETRY_SCHEMA_VERSION,
  ts: input.ts ?? Date.now(),
  source: "smart_audio",
  event: "scale_top3",
  bpm: input.bpm === null ? null : Math.round(input.bpm),
  beat_phase: round(clamp(input.beatPhase, 0, 1)),
  confidence: input.confidence === null ? null : round(clamp(input.confidence, 0, 1)),
  key: null,
  note: null,
  score: null,
  detected_notes_count: null,
  top_scales: input.topScales.slice(0, 3),
});
