import { describe, expect, it } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { applyPreferenceBias, CandidateScore, PreferenceProfile } from "../music/PersonalizationFeedback";

type EvalRow = {
  sample_id: string;
  bpm_ref?: number | null;
  scale_ref?: string | null;
};

type SweepRow = {
  scaleFactor: number;
  genreFactor: number;
  maxBias: number;
  top1: number;
  top3: number;
  score: number;
};

const REPORT_DIR = join(process.cwd(), "data", "processed");
const INPUT_EVAL = join(REPORT_DIR, "jepa_eval_subset.jsonl");
const INPUT_PROFILE = join(REPORT_DIR, "engram_preference_profile.json");
const CSV_PATH = join(REPORT_DIR, "personalization_bias_sweep.csv");
const MD_PATH = join(REPORT_DIR, "personalization_bias_sweep.md");

const SCALE_FACTORS = [0.04, 0.06, 0.08, 0.1, 0.12];
const GENRE_FACTORS = [0, 0.01, 0.02, 0.03];
const MAX_BIASES = [0.08, 0.1, 0.12, 0.14];
const CASE_LIMIT = 220;

const readJsonl = async <T>(path: string): Promise<T[]> => {
  const raw = await readFile(path, "utf-8");
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l) as T);
};

const hashSeed = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const makePrng = (seed: number): (() => number) => {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
};

const pickGenreContext = (bpm: number): string => {
  if (bpm < 85) return "ambient";
  if (bpm < 110) return "jazz";
  if (bpm < 135) return "rock";
  return "techno";
};

const buildCandidateSet = (
  row: EvalRow,
  candidateUniverse: string[],
): { expected: string; candidates: CandidateScore[]; genre: string } | null => {
  const expected = String(row.scale_ref || "").trim();
  const bpm = Number(row.bpm_ref || 0);
  if (!expected || !Number.isFinite(bpm) || bpm <= 0) return null;
  if (!candidateUniverse.includes(expected)) return null;

  const rand = makePrng(hashSeed(row.sample_id));
  const pool = candidateUniverse.filter((x) => x !== expected);
  if (pool.length < 3) return null;

  const pickIdx = (max: number) => Math.floor(rand() * max);
  const distractors = new Set<string>();
  while (distractors.size < 3) {
    distractors.add(pool[pickIdx(pool.length)]);
  }

  const trueBase = 0.46 + rand() * 0.18; // often not dominant => bias can matter
  const candidates: CandidateScore[] = [{ name: expected, confidence: Number(trueBase.toFixed(6)) }];
  for (const d of distractors) {
    const c = 0.44 + rand() * 0.22;
    candidates.push({ name: d, confidence: Number(c.toFixed(6)) });
  }

  candidates.sort((a, b) => b.confidence - a.confidence);
  return { expected, candidates, genre: pickGenreContext(bpm) };
};

const evalSweep = (rows: EvalRow[], profile: PreferenceProfile, universe: string[]): SweepRow[] => {
  const cases = rows
    .slice(0, CASE_LIMIT)
    .map((r) => buildCandidateSet(r, universe))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const results: SweepRow[] = [];
  for (const scaleFactor of SCALE_FACTORS) {
    for (const genreFactor of GENRE_FACTORS) {
      for (const maxBias of MAX_BIASES) {
        let top1Hits = 0;
        let top3Hits = 0;
        for (const c of cases) {
          const reranked = applyPreferenceBias(c.candidates, profile, {
            genre: c.genre,
            maxBias,
            scaleWeightFactor: scaleFactor,
            genreWeightFactor: genreFactor,
          }).sort((a, b) => b.confidence - a.confidence);

          if (reranked[0]?.name === c.expected) top1Hits += 1;
          if (reranked.slice(0, 3).some((x) => x.name === c.expected)) top3Hits += 1;
        }

        const top1 = cases.length > 0 ? top1Hits / cases.length : 0;
        const top3 = cases.length > 0 ? top3Hits / cases.length : 0;
        results.push({
          scaleFactor,
          genreFactor,
          maxBias,
          top1: Number(top1.toFixed(4)),
          top3: Number(top3.toFixed(4)),
          score: Number((top1 * 0.8 + top3 * 0.2).toFixed(4)),
        });
      }
    }
  }
  results.sort((a, b) => b.score - a.score);
  return results;
};

const toCsv = (rows: SweepRow[]): string => {
  const header = "rank,score,top1,top3,scale_factor,genre_factor,max_bias";
  const body = rows.map((r, i) =>
    [i + 1, r.score, r.top1, r.top3, r.scaleFactor, r.genreFactor, r.maxBias].join(","));
  return [header, ...body].join("\n");
};

const toMarkdown = (rows: SweepRow[]): string => {
  const top = rows[0];
  const lines: string[] = [];
  lines.push("# Personalization Bias Sweep");
  lines.push("");
  lines.push(`Generated: ${new Date().toISOString()}`);
  if (top) {
    lines.push(`Recommended defaults: scaleFactor=${top.scaleFactor}, genreFactor=${top.genreFactor}, maxBias=${top.maxBias}`);
  }
  lines.push("");
  lines.push("| Rank | Score | Top1 | Top3 | scaleFactor | genreFactor | maxBias |");
  lines.push("|---:|---:|---:|---:|---:|---:|---:|");
  for (let i = 0; i < Math.min(12, rows.length); i += 1) {
    const r = rows[i];
    lines.push(
      `| ${i + 1} | ${r.score.toFixed(4)} | ${r.top1.toFixed(4)} | ${r.top3.toFixed(4)} | ${r.scaleFactor} | ${r.genreFactor} | ${r.maxBias} |`,
    );
  }
  lines.push("");
  lines.push("Note: synthetic candidate races built from eval subset labels; used for parameter calibration only.");
  return lines.join("\n");
};

describe("personalization bias sweep", () => {
  const runBench = process.env.GEN_PERSONALIZATION_BIAS_SWEEP === "1";
  const testFn = runBench ? it : it.skip;

  testFn("writes sweep CSV/MD and returns ranked configs", async () => {
    const [rows, profile] = await Promise.all([
      readJsonl<EvalRow>(INPUT_EVAL),
      readFile(INPUT_PROFILE, "utf-8").then((raw) => JSON.parse(raw) as PreferenceProfile),
    ]);

    const universe = Array.from(
      new Set(rows.map((r) => String(r.scale_ref || "").trim()).filter(Boolean)),
    ).sort();
    expect(universe.length).toBeGreaterThanOrEqual(5);

    const ranked = evalSweep(rows, profile, universe);
    expect(ranked.length).toBeGreaterThan(0);

    await mkdir(REPORT_DIR, { recursive: true });
    await writeFile(CSV_PATH, toCsv(ranked), "utf-8");
    await writeFile(MD_PATH, toMarkdown(ranked), "utf-8");

    expect(ranked[0].score).toBeGreaterThan(0);
  }, 90000);
});
