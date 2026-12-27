import { describe, expect, it } from "vitest";
import {
  bpmStabilityFromHistory,
  buildSpectralScaleFeatures,
  normalizeChroma,
  onsetVarianceFromIntervals,
} from "../music/SpectralScaleFeatures";

describe("SpectralScaleFeatures", () => {
  it("normalizes chroma to probability-like vector", () => {
    const chroma = normalizeChroma([4, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
    const sum = chroma.reduce((acc, v) => acc + v, 0);
    expect(chroma).toHaveLength(12);
    expect(sum).toBeCloseTo(1, 3);
    expect(chroma[0]).toBeCloseTo(0.5, 3);
    expect(chroma[11]).toBeCloseTo(0.25, 3);
  });

  it("bpm stability is higher for tight histories", () => {
    const stable = bpmStabilityFromHistory([120, 121, 120, 119, 120]);
    const unstable = bpmStabilityFromHistory([90, 140, 100, 160, 120]);
    expect(stable).toBeGreaterThan(unstable);
    expect(stable).toBeGreaterThan(0.8);
  });

  it("computes bounded onset variance", () => {
    expect(onsetVarianceFromIntervals([500, 500, 500])).toBe(0);
    expect(onsetVarianceFromIntervals([200, 900, 300, 1100])).toBeGreaterThan(0.3);
    expect(onsetVarianceFromIntervals([200, 900, 300, 1100])).toBeLessThanOrEqual(1);
  });

  it("builds full feature payload for JEPA context", () => {
    const features = buildSpectralScaleFeatures({
      ts: 10_000,
      bpmLocked: 124,
      bpmHistory: [123, 124, 125, 124],
      chroma12: [3, 0, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0],
      onsetStrength: 0.88,
      onsetTimesMs: [6_200, 7_000, 8_100, 9_100, 9_900],
    });
    expect(features.bpmLocked).toBe(124);
    expect(features.bpmStability).toBeGreaterThan(0.8);
    expect(features.onsetStrength).toBeCloseTo(0.88, 2);
    expect(features.noteDensity).toBeGreaterThan(1);
    expect(features.chroma12).toHaveLength(12);
  });
});

