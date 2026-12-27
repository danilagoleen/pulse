import { describe, expect, it } from "vitest";
import { DEFAULT_BPM_LOCK_POLICY, nextLockedBpm } from "../music/BpmLockPolicy";

describe("BpmLockPolicy", () => {
  it("keeps previous lock on low-confidence large jump", () => {
    const next = nextLockedBpm(120, 164, 0.2, DEFAULT_BPM_LOCK_POLICY);
    expect(next).toBe(120);
  });

  it("updates lock gradually on high-confidence changes", () => {
    const next = nextLockedBpm(120, 140, 0.8, DEFAULT_BPM_LOCK_POLICY);
    expect(next).toBeGreaterThan(120);
    expect(next).toBeLessThan(140);
  });

  it("initializes from first observed value when lock is null", () => {
    const next = nextLockedBpm(null, 133, 0.5, DEFAULT_BPM_LOCK_POLICY);
    expect(next).toBe(133);
  });
});
