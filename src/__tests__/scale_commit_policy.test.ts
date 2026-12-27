import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCALE_COMMIT_POLICY,
  getKeyCommitRequirements,
  shouldAskJepaRerank,
  shouldCommitJepaTopCandidate,
} from "../music/ScaleCommitPolicy";

describe("ScaleCommitPolicy", () => {
  it("asks JEPA rerank for generic top even if margin is wide", () => {
    expect(
      shouldAskJepaRerank(0.72, 0.41, true, "Ionian (Major)", DEFAULT_SCALE_COMMIT_POLICY),
    ).toBe(true);
  });

  it("asks JEPA rerank on close race", () => {
    expect(
      shouldAskJepaRerank(0.63, 0.56, false, "Dorian", DEFAULT_SCALE_COMMIT_POLICY),
    ).toBe(true);
  });

  it("does not ask JEPA rerank when deterministic candidate is stable and non-generic", () => {
    expect(
      shouldAskJepaRerank(0.71, 0.45, false, "Dorian", DEFAULT_SCALE_COMMIT_POLICY),
    ).toBe(false);
  });

  it("commits JEPA candidate only when confidence and margin gates pass", () => {
    expect(shouldCommitJepaTopCandidate(0.58, 0.05, DEFAULT_SCALE_COMMIT_POLICY)).toBe(true);
    expect(shouldCommitJepaTopCandidate(0.55, 0.05, DEFAULT_SCALE_COMMIT_POLICY)).toBe(false);
    expect(shouldCommitJepaTopCandidate(0.58, 0.03, DEFAULT_SCALE_COMMIT_POLICY)).toBe(false);
  });

  it("uses stricter key evidence on low detection score", () => {
    const hi = getKeyCommitRequirements(8.2, DEFAULT_SCALE_COMMIT_POLICY);
    const lo = getKeyCommitRequirements(5.4, DEFAULT_SCALE_COMMIT_POLICY);
    expect(hi.requiredHits).toBe(1);
    expect(hi.requiredHoldMs).toBe(250);
    expect(lo.requiredHits).toBe(2);
    expect(lo.requiredHoldMs).toBe(550);
  });
});
