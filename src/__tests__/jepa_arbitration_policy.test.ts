import { describe, expect, it } from "vitest";
import { decideJepaRequest, DEFAULT_JEPA_ARBITRATION_CONFIG } from "../music/JepaArbitrationPolicy";

describe("JepaArbitrationPolicy", () => {
  it("requests on generic top", () => {
    const d = decideJepaRequest({
      top1Confidence: 0.61,
      top2Confidence: 0.4,
      genericTop: true,
      deterministicCandidate: "Ionian (Major)",
      nowMs: 10000,
      lastRequestAtMs: null,
    }, DEFAULT_JEPA_ARBITRATION_CONFIG);
    expect(d.shouldRequest).toBe(true);
    expect(d.reason).toBe("generic_top");
  });

  it("skips when deterministic candidate is ready and non-generic", () => {
    const d = decideJepaRequest({
      top1Confidence: 0.72,
      top2Confidence: 0.48,
      genericTop: false,
      deterministicCandidate: "Dorian",
      nowMs: 10000,
      lastRequestAtMs: null,
    }, DEFAULT_JEPA_ARBITRATION_CONFIG);
    expect(d.shouldRequest).toBe(false);
    expect(d.reason).toBe("deterministic_ready");
  });

  it("enforces cooldown between JEPA requests", () => {
    const d = decideJepaRequest({
      top1Confidence: 0.62,
      top2Confidence: 0.57,
      genericTop: false,
      deterministicCandidate: null,
      nowMs: 10100,
      lastRequestAtMs: 10000,
    }, DEFAULT_JEPA_ARBITRATION_CONFIG);
    expect(d.shouldRequest).toBe(false);
    expect(d.reason).toBe("cooldown");
  });

  it("skips low-confidence no-commit cases", () => {
    const d = decideJepaRequest({
      top1Confidence: 0.31,
      top2Confidence: 0.15,
      genericTop: false,
      deterministicCandidate: null,
      nowMs: 20000,
      lastRequestAtMs: null,
    }, DEFAULT_JEPA_ARBITRATION_CONFIG);
    expect(d.shouldRequest).toBe(false);
    expect(d.reason).toBe("low_confidence");
  });
});
