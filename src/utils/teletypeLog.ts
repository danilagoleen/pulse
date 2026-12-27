export type TeletypeTag =
  | "BPM_LOCK"
  | "KEY_DETECT"
  | "SCALE_TOP3"
  | "SCALE_COMMIT"
  | "JEPA_FALLBACK"
  | "AUDIO_LAYER"
  | "FEEDBACK_APPEND_OK"
  | "FEEDBACK_APPEND_ERR"
  | "ENGRAM_REBUILD_OK"
  | "ENGRAM_REBUILD_ERR"
  | "PIPELINE_OK"
  | "PIPELINE_ERR"
  | "JEPA_SNAPSHOT";

export interface TeletypeEntry {
  id: number;
  at: number;
  tag: TeletypeTag;
  message: string;
}

export const TELETYPE_BUFFER_SIZE = 10;

export const appendTeletypeEntry = (
  entries: TeletypeEntry[],
  entry: TeletypeEntry,
  limit = TELETYPE_BUFFER_SIZE,
): TeletypeEntry[] => {
  const next = [...entries, entry];
  if (next.length <= limit) return next;
  return next.slice(next.length - limit);
};

export interface TeletypePolicy {
  dedupeWindowMs?: number;
  rateWindowMs?: number;
  maxPerRateWindow?: number;
}

export interface TeletypePolicyResult {
  entries: TeletypeEntry[];
  accepted: boolean;
  reason?: "dedupe" | "rate_limit";
}

const countInWindow = (entries: TeletypeEntry[], now: number, windowMs: number): number => {
  const fromTs = now - windowMs;
  return entries.filter((entry) => entry.at >= fromTs).length;
};

export const appendTeletypeEntryWithPolicy = (
  entries: TeletypeEntry[],
  entry: TeletypeEntry,
  policy: TeletypePolicy = {},
  limit = TELETYPE_BUFFER_SIZE,
): TeletypePolicyResult => {
  const dedupeWindowMs = policy.dedupeWindowMs ?? 1000;
  const rateWindowMs = policy.rateWindowMs ?? 1000;
  const maxPerRateWindow = policy.maxPerRateWindow ?? 4;

  if (entries.length > 0 && dedupeWindowMs > 0) {
    const last = entries[entries.length - 1];
    if (last.tag === entry.tag && last.message === entry.message && entry.at - last.at <= dedupeWindowMs) {
      return { entries, accepted: false, reason: "dedupe" };
    }
  }

  if (rateWindowMs > 0 && maxPerRateWindow > 0) {
    const recentForTag = countInWindow(
      entries.filter((existing) => existing.tag === entry.tag),
      entry.at,
      rateWindowMs,
    );
    if (recentForTag >= maxPerRateWindow) {
      return { entries, accepted: false, reason: "rate_limit" };
    }
  }

  return {
    entries: appendTeletypeEntry(entries, entry, limit),
    accepted: true,
  };
};

export const formatTeletypeTime = (at: number): string => {
  const dt = new Date(at);
  return dt.toLocaleTimeString([], {
    hour12: false,
    minute: "2-digit",
    second: "2-digit",
  });
};
