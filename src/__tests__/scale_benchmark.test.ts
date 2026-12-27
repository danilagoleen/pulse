import { describe, expect, it } from "vitest";
import { runScaleBenchmark } from "../music/ScaleBenchmark";

describe("scale benchmark harness", () => {
  it("runs synthetic benchmark and returns summary metrics", () => {
    const summary = runScaleBenchmark();
    expect(summary.total).toBeGreaterThan(0);
    expect(summary.rows.length).toBe(summary.total);
    expect(summary.top1Accuracy).toBeGreaterThanOrEqual(0);
    expect(summary.top1Accuracy).toBeLessThanOrEqual(1);
    expect(summary.top3Recall).toBeGreaterThanOrEqual(0);
    expect(summary.top3Recall).toBeLessThanOrEqual(1);
    expect(summary.commitMatchRate).toBeGreaterThanOrEqual(0);
    expect(summary.commitMatchRate).toBeLessThanOrEqual(1);
  });
});

