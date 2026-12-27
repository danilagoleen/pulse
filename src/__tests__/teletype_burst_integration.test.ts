import { describe, expect, it } from "vitest";
import { appendTeletypeEntryWithPolicy, TeletypeEntry, TeletypeTag } from "../utils/teletypeLog";

const makeEntry = (id: number, at: number, tag: TeletypeTag, message: string): TeletypeEntry => ({
  id,
  at,
  tag,
  message,
});

describe("teletype burst integration", () => {
  it("dedupes repeats and rate-limits noisy bursts", () => {
    let entries: TeletypeEntry[] = [];
    const baseTs = 1_736_000_000_000;

    // Duplicate burst of the same message should keep only the first one.
    for (let i = 0; i < 5; i += 1) {
      const result = appendTeletypeEntryWithPolicy(
        entries,
        makeEntry(i + 1, baseTs + i * 120, "BPM_LOCK", "128 BPM"),
        { dedupeWindowMs: 1000, rateWindowMs: 1200, maxPerRateWindow: 3 },
      );
      entries = result.entries;
    }
    expect(entries).toHaveLength(1);

    // Different messages still should be capped by per-tag rate window.
    for (let i = 0; i < 6; i += 1) {
      const result = appendTeletypeEntryWithPolicy(
        entries,
        makeEntry(20 + i, baseTs + 1500 + i * 100, "KEY_DETECT", `key ${i}`),
        { dedupeWindowMs: 1000, rateWindowMs: 1200, maxPerRateWindow: 3 },
      );
      entries = result.entries;
    }

    const keyDetectCount = entries.filter((x) => x.tag === "KEY_DETECT").length;
    expect(keyDetectCount).toBe(3);
    expect(entries.length).toBeLessThanOrEqual(4);
  });
});
