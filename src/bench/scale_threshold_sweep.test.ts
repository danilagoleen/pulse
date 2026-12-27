import { describe, expect, it } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runScaleABBenchmark } from "../music/ScaleABBenchmark";
import { SyntheticCase } from "../music/ScaleBenchmark";
import { SCALES_DB } from "../music/scales_db";
import { ScaleInferenceConfig } from "../music/ScaleInferenceWindowed";
import { JepaScaleResolver } from "../music/JepaScaleResolver";

type EvalRow = {
  dataset?: string;
  bpm_ref?: number | null;
  key_ref?: string | null;
  scale_ref?: string | null;
};

type SweepRow = {
  cfg: Partial<ScaleInferenceConfig>;
  detTop1: number;
  detTop3: number;
  detCommit: number;
  detFallback: number;
  detFlip: number;
  score: number;
};

const INPUT_JSONL = join(process.cwd(), "data", "processed", "jepa_calibration_pack.jsonl");
const OUT_CSV = join(process.cwd(), "data", "processed", "scale_threshold_sweep.csv");
const OUT_MD = join(process.cwd(), "data", "processed", "scale_threshold_sweep.md");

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

const parseJsonl = async (path: string): Promise<EvalRow[]> => {
  const raw = await readFile(path, "utf-8");
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l) as EvalRow);
};

const normalizeScale = (name: string): string => {
  const low = name.trim().toLowerCase();
  const hit = SCALES_DB.find((s) => s.name.toLowerCase() === low);
  return hit?.name || "";
};

const toCase = (row: EvalRow, idx: number): SyntheticCase | null => {
  const scale = normalizeScale(String(row.scale_ref ?? ""));
  const key = String(row.key_ref ?? "").trim().split(/\s+/)[0];
  const bpm = Number(row.bpm_ref ?? 0);
  if (!scale || !key || !Number.isFinite(bpm) || bpm <= 0) return null;
  return {
    name: `${row.dataset || "ds"}_${idx}`,
    bpm: Math.max(50, Math.min(220, Math.round(bpm))),
    scaleName: scale,
    rootSemitone: NOTE_TO_SEMITONE[key] ?? 0,
    durationSec: 12,
    stepMs: 120,
    noteDensity: 2,
    noiseProbability: 0.1,
  };
};

const grid = (): Partial<ScaleInferenceConfig>[] => {
  const minConf = [0.55, 0.58];
  const minMargin = [0.06, 0.08];
  const persistCycles = [2, 3];
  const stableConf = [0.5, 0.53];
  const stablePersistCycles = [3];

  const out: Partial<ScaleInferenceConfig>[] = [];
  for (const a of minConf) {
    for (const b of minMargin) {
      for (const c of persistCycles) {
        for (const d of stableConf) {
          for (const e of stablePersistCycles) {
            out.push({ minConf: a, minMargin: b, persistCycles: c, stableConf: d, stablePersistCycles: e });
          }
        }
      }
    }
  }
  return out;
};

const score = (r: SweepRow): number => {
  return Number((
    r.detTop1 * 0.45 +
    r.detTop3 * 0.25 +
    r.detCommit * 0.2 -
    r.detFallback * 0.07 -
    r.detFlip * 0.03
  ).toFixed(6));
};

const toCsv = (rows: SweepRow[]): string => {
  const header = [
    "rank",
    "score",
    "det_top1",
    "det_top3",
    "det_commit",
    "det_fallback",
    "det_flip",
    "minConf",
    "minMargin",
    "persistCycles",
    "stableConf",
    "stablePersistCycles",
  ].join(",");
  const body = rows.map((r, i) => [
    i + 1,
    r.score,
    r.detTop1,
    r.detTop3,
    r.detCommit,
    r.detFallback,
    r.detFlip,
    r.cfg.minConf,
    r.cfg.minMargin,
    r.cfg.persistCycles,
    r.cfg.stableConf,
    r.cfg.stablePersistCycles,
  ].join(","));
  return [header, ...body].join("\n");
};

const toMarkdown = (rows: SweepRow[]): string => {
  const top = rows.slice(0, 10);
  const lines: string[] = [];
  lines.push("# Scale Threshold Sweep");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push("");
  lines.push("| Rank | Score | Top1 | Top3 | Commit | Fallback | Flip/min | minConf | minMargin | persist | stableConf | stablePersist |" );
  lines.push("|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (let i = 0; i < top.length; i += 1) {
    const r = top[i];
    lines.push(`| ${i + 1} | ${r.score.toFixed(4)} | ${r.detTop1.toFixed(4)} | ${r.detTop3.toFixed(4)} | ${r.detCommit.toFixed(4)} | ${r.detFallback.toFixed(4)} | ${r.detFlip.toFixed(4)} | ${r.cfg.minConf} | ${r.cfg.minMargin} | ${r.cfg.persistCycles} | ${r.cfg.stableConf} | ${r.cfg.stablePersistCycles} |`);
  }
  return lines.join("\n");
};

describe("scale threshold sweep", () => {
  const runSweep = process.env.GEN_SCALE_SWEEP_REPORT === "1";
  const testFn = runSweep ? it : it.skip;

  testFn("writes sweep ranking", async () => {
    const raw = await parseJsonl(INPUT_JSONL);
    const cases = raw.map(toCase).filter((x): x is SyntheticCase => Boolean(x));
    expect(cases.length).toBeGreaterThan(0);
    const limitedCases = cases.slice(0, 60);
    const disabledResolver = new JepaScaleResolver();
    disabledResolver.setEnabled(false);

    const sweepRows: SweepRow[] = [];
    for (const cfg of grid()) {
      const report = await runScaleABBenchmark(limitedCases, disabledResolver, cfg);
      const row: SweepRow = {
        cfg,
        detTop1: report.deterministicTop1Accuracy,
        detTop3: report.deterministicTop3Recall,
        detCommit: report.deterministicCommitMatchRate,
        detFallback: report.deterministicFallbackRate,
        detFlip: report.deterministicFlipRatePerMin,
        score: 0,
      };
      row.score = score(row);
      sweepRows.push(row);
    }

    sweepRows.sort((a, b) => b.score - a.score);

    await mkdir(join(process.cwd(), "data", "processed"), { recursive: true });
    await writeFile(OUT_CSV, toCsv(sweepRows), "utf-8");
    await writeFile(OUT_MD, toMarkdown(sweepRows), "utf-8");

    expect(sweepRows.length).toBeGreaterThan(0);
  }, 120000);
});
