export type TelemetryAction = "request" | "skip" | "error";

export type TelemetryPayload = Record<string, string | number | boolean | null | undefined>;

const sanitize = (value: unknown): string => {
  if (value === null || value === undefined) return "n/a";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "n/a";
  if (typeof value === "boolean") return value ? "1" : "0";
  const s = String(value).trim();
  return s.length > 0 ? s.replace(/\s+/g, "_") : "n/a";
};

export const formatTelemetryMessage = (event: string, payload: TelemetryPayload = {}): string => {
  const parts: string[] = [event];
  const keys = Object.keys(payload).sort();
  for (const key of keys) {
    parts.push(`${key}=${sanitize(payload[key])}`);
  }
  return parts.join(" | ");
};

export const telemetryBpmLock = (bpm: number, confidence: number): string =>
  formatTelemetryMessage("bpm_lock", { bpm, confidence: Number(confidence.toFixed(3)) });

export const telemetryKeyDetect = (key: string, note: string, score: number): string =>
  formatTelemetryMessage("key_detect", { key, note, score: Number(score.toFixed(3)) });

export const telemetryScaleTop3 = (top3Label: string): string =>
  formatTelemetryMessage("scale_top3", { label: top3Label });

export const telemetryScaleCommit = (scale: string, reason: string): string =>
  formatTelemetryMessage("scale_commit", { scale, reason });

export const telemetryJepa = (
  action: TelemetryAction,
  reason: string,
  top1?: string | null,
  top2?: string | null,
): string =>
  formatTelemetryMessage("jepa", { action, reason, top1, top2 });

export const telemetryAudioLayer = (mode: "internal" | "external" | "surge" | "dexed"): string =>
  formatTelemetryMessage("audio_layer", { mode });

