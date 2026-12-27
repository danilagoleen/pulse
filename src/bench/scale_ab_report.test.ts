import { describe, expect, it } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runScaleABBenchmark } from "../music/ScaleABBenchmark";

const REPORT_DIR = join(process.cwd(), "data", "processed");
const CSV_PATH = join(REPORT_DIR, "scale_ab_report.csv");
const MD_PATH = join(REPORT_DIR, "scale_ab_report.md");

const toCsv = (report: Awaited<ReturnType<typeof runScaleABBenchmark>>): string => {
  const header = [
    "case_name",
    "expected_scale",
    "det_top1",
    "det_top3_hit",
    "det_commit",
    "det_fallback_rate",
    "det_flip_rate_per_min",
    "det_commit_latency_ms",
    "jepa_top1",
    "jepa_top3_hit",
    "jepa_commit",
    "jepa_fallback_rate",
    "jepa_flip_rate_per_min",
    "jepa_commit_latency_ms",
  ].join(",");

  const rows = report.rows.map((r) =>
    [
      r.caseName,
      r.expectedScale,
      r.deterministicTop1,
      r.deterministicTop3Hit ? "1" : "0",
      r.deterministicCommit || "",
      r.deterministicFallbackRate.toFixed(4),
      r.deterministicFlipRatePerMin.toFixed(4),
      r.deterministicCommitLatencyMs ?? "",
      r.jepaTop1,
      r.jepaTop3Hit ? "1" : "0",
      r.jepaCommit || "",
      r.jepaFallbackRate.toFixed(4),
      r.jepaFlipRatePerMin.toFixed(4),
      r.jepaCommitLatencyMs ?? "",
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(","),
  );
  return [header, ...rows].join("\n");
};

const toMarkdown = (report: Awaited<ReturnType<typeof runScaleABBenchmark>>): string => {
  const lines: string[] = [];
  lines.push("# Scale A/B Benchmark Report");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("## Summary");
  lines.push("");
  lines.push("| Metric | Deterministic | Deterministic+JEPA |");
  lines.push("|---|---:|---:|");
  lines.push(`| Top1 Accuracy | ${report.deterministicTop1Accuracy} | ${report.jepaTop1Accuracy} |`);
  lines.push(`| Top3 Recall | ${report.deterministicTop3Recall} | ${report.jepaTop3Recall} |`);
  lines.push(`| Commit Match Rate | ${report.deterministicCommitMatchRate} | ${report.jepaCommitMatchRate} |`);
  lines.push(`| Generic Fallback Rate | ${report.deterministicFallbackRate} | ${report.jepaFallbackRate} |`);
  lines.push(`| Flip Rate (per min) | ${report.deterministicFlipRatePerMin} | ${report.jepaFlipRatePerMin} |`);
  lines.push(`| Commit Latency (ms) | ${report.deterministicCommitLatencyMs} | ${report.jepaCommitLatencyMs} |`);
  lines.push("");
  lines.push("## Per Case");
  lines.push("");
  lines.push("| Case | Expected | Det Top1 | Det Top3 | Det Commit | Det Fallback | Det Flip/min | Det Latency ms | JEPA Top1 | JEPA Top3 | JEPA Commit | JEPA Fallback | JEPA Flip/min | JEPA Latency ms |");
  lines.push("|---|---|---|---:|---|---:|---:|---:|---|---:|---|---:|---:|---:|");
  for (const row of report.rows) {
    lines.push(
      `| ${row.caseName} | ${row.expectedScale} | ${row.deterministicTop1} | ${row.deterministicTop3Hit ? "yes" : "no"} | ${row.deterministicCommit || "-"} | ${row.deterministicFallbackRate.toFixed(4)} | ${row.deterministicFlipRatePerMin.toFixed(4)} | ${row.deterministicCommitLatencyMs ?? "-"} | ${row.jepaTop1} | ${row.jepaTop3Hit ? "yes" : "no"} | ${row.jepaCommit || "-"} | ${row.jepaFallbackRate.toFixed(4)} | ${row.jepaFlipRatePerMin.toFixed(4)} | ${row.jepaCommitLatencyMs ?? "-"} |`,
    );
  }
  lines.push("");
  lines.push("## Notes");
  lines.push("- JEPA path uses reranking fallback when deterministic confidence is ambiguous or generic.");
  lines.push("- Synthetic corpus is a baseline; add real labeled clips for production calibration.");
  return lines.join("\n");
};

describe("scale A/B benchmark report generator", () => {
  const runBench = process.env.GEN_SCALE_AB_REPORT === "1";
  const testFn = runBench ? it : it.skip;

  testFn("writes CSV and Markdown report", async () => {
    const report = await runScaleABBenchmark();

    await mkdir(REPORT_DIR, { recursive: true });
    await writeFile(CSV_PATH, toCsv(report), "utf-8");
    await writeFile(MD_PATH, toMarkdown(report), "utf-8");

    expect(report.total).toBeGreaterThan(0);
  }, 60000);
});
