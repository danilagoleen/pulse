import { describe, expect, it } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runScaleABBenchmark } from "../music/ScaleABBenchmark";
import { SyntheticCase } from "../music/ScaleBenchmark";
import { SCALES_DB } from "../music/scales_db";

type EvalRow = {
  sample_id?: string;
  dataset?: string;
  bpm_ref?: number | null;
  key_ref?: string | null;
  scale_ref?: string | null;
};

const REPORT_DIR = join(process.cwd(), "data", "processed");
const INPUT_JSONL = join(REPORT_DIR, "jepa_eval_subset.jsonl");
const CSV_PATH = join(REPORT_DIR, "scale_ab_offline_report.csv");
const MD_PATH = join(REPORT_DIR, "scale_ab_offline_report.md");

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

const normalizeScale = (name: string): string => {
  const low = name.trim().toLowerCase();
  const match = SCALES_DB.find((s) => s.name.toLowerCase() === low);
  if (match) return match.name;
  return "";
};

const parseRootSemitone = (keyRef: string): number => {
  const token = keyRef.trim().split(/\s+/)[0];
  return NOTE_TO_SEMITONE[token] ?? 0;
};

const clampBpm = (v: number): number => Math.max(50, Math.min(220, Math.round(v)));

const parseJsonl = async (path: string): Promise<EvalRow[]> => {
  const raw = await readFile(path, "utf-8");
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l) as EvalRow);
};

const toCase = (row: EvalRow, idx: number): SyntheticCase | null => {
  const scaleRaw = String(row.scale_ref ?? "").trim();
  const keyRaw = String(row.key_ref ?? "").trim();
  const bpm = Number(row.bpm_ref ?? 0);
  if (!scaleRaw || !keyRaw || !Number.isFinite(bpm) || bpm <= 0) return null;

  const scaleName = normalizeScale(scaleRaw);
  if (!scaleName) return null;

  return {
    name: `${row.dataset || "ds"}_${idx}`,
    bpm: clampBpm(bpm),
    scaleName,
    rootSemitone: parseRootSemitone(keyRaw),
    durationSec: 12,
    stepMs: 120,
    noteDensity: 2,
    noiseProbability: 0.1,
  };
};

const buildCasesFromEvalSubset = async (): Promise<SyntheticCase[]> => {
  const rows = await parseJsonl(INPUT_JSONL);
  const out: SyntheticCase[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const c = toCase(rows[i], i);
    if (c) out.push(c);
  }
  return out.slice(0, 180);
};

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

const toMarkdown = (report: Awaited<ReturnType<typeof runScaleABBenchmark>>, caseCount: number): string => {
  const lines: string[] = [];
  lines.push("# Scale A/B Offline Eval Report");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push(`Cases from eval subset: ${caseCount}`);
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
  lines.push("Notes: cases are synthesized from real eval subset labels (bpm/key/scale) to keep reproducibility.");
  return lines.join("\n");
};

describe("scale A/B offline eval report", () => {
  const runBench = process.env.GEN_SCALE_AB_OFFLINE_REPORT === "1";
  const testFn = runBench ? it : it.skip;

  testFn("writes offline CSV and Markdown report", async () => {
    const cases = await buildCasesFromEvalSubset();
    expect(cases.length).toBeGreaterThan(0);

    const report = await runScaleABBenchmark(cases);

    await mkdir(REPORT_DIR, { recursive: true });
    await writeFile(CSV_PATH, toCsv(report), "utf-8");
    await writeFile(MD_PATH, toMarkdown(report, cases.length), "utf-8");

    expect(report.total).toBe(cases.length);
  }, 90000);
});
