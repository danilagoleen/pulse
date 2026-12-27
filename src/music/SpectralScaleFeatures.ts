export type SpectralScaleFeatures = {
  ts: number;
  bpmLocked: number;
  bpmStability: number;
  chroma12: number[];
  onsetStrength: number;
  onsetVariance: number;
  noteDensity: number;
};

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

const round = (value: number, digits = 4): number => {
  const p = 10 ** digits;
  return Math.round(value * p) / p;
};

export const normalizeChroma = (input: number[]): number[] => {
  const chroma = Array.from({ length: 12 }, (_, i) => Math.max(0, input[i] || 0));
  const sum = chroma.reduce((acc, v) => acc + v, 0);
  if (sum <= 1e-9) return new Array(12).fill(0);
  return chroma.map((v) => round(v / sum));
};

export const bpmStabilityFromHistory = (history: number[]): number => {
  if (history.length <= 1) return 1;
  const mean = history.reduce((acc, x) => acc + x, 0) / history.length;
  const variance = history.reduce((acc, x) => acc + (x - mean) ** 2, 0) / history.length;
  const std = Math.sqrt(variance);
  return round(clamp(1 - std / 12, 0, 1));
};

export const onsetVarianceFromIntervals = (intervalsMs: number[]): number => {
  if (intervalsMs.length <= 1) return 0;
  const mean = intervalsMs.reduce((acc, x) => acc + x, 0) / intervalsMs.length;
  if (mean <= 1e-6) return 0;
  const variance = intervalsMs.reduce((acc, x) => acc + (x - mean) ** 2, 0) / intervalsMs.length;
  const std = Math.sqrt(variance);
  return round(clamp(std / mean, 0, 1));
};

export const noteDensityFromOnsets = (
  onsetTimesMs: number[],
  nowMs: number,
  windowMs = 4000,
): number => {
  const fromTs = nowMs - windowMs;
  const onsets = onsetTimesMs.filter((ts) => ts >= fromTs && ts <= nowMs);
  return round((onsets.length * 1000) / windowMs);
};

export const buildSpectralScaleFeatures = (input: {
  ts: number;
  bpmLocked: number;
  bpmHistory: number[];
  chroma12: number[];
  onsetStrength: number;
  onsetTimesMs: number[];
}): SpectralScaleFeatures => {
  const onsetIntervals: number[] = [];
  for (let i = 1; i < input.onsetTimesMs.length; i += 1) {
    onsetIntervals.push(input.onsetTimesMs[i] - input.onsetTimesMs[i - 1]);
  }

  return {
    ts: Math.round(input.ts),
    bpmLocked: round(input.bpmLocked, 3),
    bpmStability: bpmStabilityFromHistory(input.bpmHistory),
    chroma12: normalizeChroma(input.chroma12),
    onsetStrength: round(clamp(input.onsetStrength, 0, 1)),
    onsetVariance: onsetVarianceFromIntervals(onsetIntervals),
    noteDensity: noteDensityFromOnsets(input.onsetTimesMs, input.ts),
  };
};

