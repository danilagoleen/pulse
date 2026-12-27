import { JepaScaleResolver } from "./JepaScaleResolver";
import { ScaleInferenceConfig, ScaleInferenceWindowed } from "./ScaleInferenceWindowed";
import { SCALES_DB } from "./scales_db";
import { DEFAULT_SYNTHETIC_CASES, SyntheticCase } from "./ScaleBenchmark";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export type ABRow = {
  caseName: string;
  expectedScale: string;
  deterministicTop1: string;
  deterministicTop3Hit: boolean;
  deterministicCommit: string | null;
  deterministicFallbackRate: number;
  deterministicFlipRatePerMin: number;
  deterministicCommitLatencyMs: number | null;
  jepaTop1: string;
  jepaTop3Hit: boolean;
  jepaCommit: string | null;
  jepaFallbackRate: number;
  jepaFlipRatePerMin: number;
  jepaCommitLatencyMs: number | null;
};

export type ABReport = {
  total: number;
  deterministicTop1Accuracy: number;
  deterministicTop3Recall: number;
  deterministicCommitMatchRate: number;
  deterministicFallbackRate: number;
  deterministicFlipRatePerMin: number;
  deterministicCommitLatencyMs: number;
  jepaTop1Accuracy: number;
  jepaTop3Recall: number;
  jepaCommitMatchRate: number;
  jepaFallbackRate: number;
  jepaFlipRatePerMin: number;
  jepaCommitLatencyMs: number;
  rows: ABRow[];
};

const pickScaleIntervals = (scaleName: string): number[] => {
  const scale = SCALES_DB.find((s) => s.name === scaleName);
  return scale?.intervals ?? SCALES_DB[1].intervals;
};

const makePrng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const hashCaseSeed = (test: SyntheticCase): number => {
  const raw = `${test.name}|${test.scaleName}|${test.rootSemitone}|${test.durationSec}|${test.stepMs}|${test.noiseProbability}|${test.noteDensity}|${test.bpm}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const randomInt = (rand: () => number, maxExclusive: number): number => Math.floor(rand() * maxExclusive);

const buildNoteStream = (test: SyntheticCase, seedOffset = 0): string[][] => {
  const intervals = pickScaleIntervals(test.scaleName);
  const rand = makePrng((hashCaseSeed(test) + seedOffset) >>> 0);
  const steps = Math.max(1, Math.floor((test.durationSec * 1000) / test.stepMs));
  const stream: string[][] = [];

  for (let i = 0; i < steps; i += 1) {
    const bucket: string[] = [];
    const includeCount = Math.max(1, Math.floor(test.noteDensity));
    for (let n = 0; n < includeCount; n += 1) {
      const idx = randomInt(rand, intervals.length);
      const semitone = (test.rootSemitone + intervals[idx]) % 12;
      bucket.push(NOTE_NAMES[semitone]);
    }
    if (rand() < test.noiseProbability) {
      bucket.push(NOTE_NAMES[randomInt(rand, 12)]);
    }
    stream.push(bucket);
  }
  return stream;
};

const isGenericFallbackScale = (name: string): boolean => {
  const n = name.toLowerCase();
  return n.includes("spanish") || n.includes("chromatic") || n.includes("ionian") || n.includes("major");
};

const inferCamelotLaneFromScale = (scaleName: string): string => {
  const n = scaleName.toLowerCase();
  const majorLike = n.includes("ionian")
    || n.includes("lydian")
    || n.includes("mixolydian")
    || n.includes("major pentatonic")
    || n.includes("major blues")
    || n.includes("major");
  return majorLike ? "8B" : "8A";
};

const scoreRate = (hits: number, total: number): number => (total > 0 ? hits / total : 0);

const round4 = (v: number): number => Number(v.toFixed(4));

type CaseRun = {
  top1: string;
  top3: string[];
  commit: string | null;
  fallbackRate: number;
  flipRatePerMin: number;
  commitLatencyMs: number | null;
};

const runDeterministicCase = (testCase: SyntheticCase, cfgOverrides?: Partial<ScaleInferenceConfig>): CaseRun => {
  const inference = new ScaleInferenceWindowed(cfgOverrides);
  const stream = buildNoteStream(testCase, 0);
  let nowMs = 0;
  let lastCommit: string | null = null;
  let lastTop3: string[] = [];
  let lastTop1 = "";
  let previousTop1 = "";
  let top1Flips = 0;
  let genericTopCount = 0;
  let top1Count = 0;
  let commitAtMs: number | null = null;

  for (const bucket of stream) {
    nowMs += testCase.stepMs;
    inference.ingestNotes(bucket, nowMs);
    const out = inference.infer(nowMs, testCase.bpm, {
      tonicHint: testCase.rootSemitone,
      camelotKey: inferCamelotLaneFromScale(testCase.scaleName),
    });
    if (out.top3.length > 0) {
      lastTop3 = out.top3.map((x) => x.name);
      lastTop1 = out.top3[0].name;
      if (previousTop1 && previousTop1 !== lastTop1) top1Flips += 1;
      previousTop1 = lastTop1;
      top1Count += 1;
      if (isGenericFallbackScale(lastTop1)) genericTopCount += 1;
    }
    if (out.commitScale) {
      lastCommit = out.commitScale;
      if (commitAtMs === null) commitAtMs = nowMs;
    }
  }

  const minutes = Math.max(1 / 60, testCase.durationSec / 60);
  return {
    top1: lastTop1,
    top3: lastTop3,
    commit: lastCommit,
    fallbackRate: top1Count > 0 ? genericTopCount / top1Count : 0,
    flipRatePerMin: top1Flips / minutes,
    commitLatencyMs: commitAtMs,
  };
};

const runJepaCase = async (
  testCase: SyntheticCase,
  resolver: JepaScaleResolver,
  cfgOverrides?: Partial<ScaleInferenceConfig>,
): Promise<CaseRun> => {
  const inference = new ScaleInferenceWindowed(cfgOverrides);
  const stream = buildNoteStream(testCase, 0);
  let nowMs = 0;
  let lastCommit: string | null = null;
  let lastTop3: string[] = [];
  let lastTop1 = "";
  let previousTop1 = "";
  let top1Flips = 0;
  let genericTopCount = 0;
  let top1Count = 0;
  let commitAtMs: number | null = null;

  for (const bucket of stream) {
    nowMs += testCase.stepMs;
    inference.ingestNotes(bucket, nowMs);
    const out = inference.infer(nowMs, testCase.bpm, {
      tonicHint: testCase.rootSemitone,
      camelotKey: inferCamelotLaneFromScale(testCase.scaleName),
    });
    if (out.top3.length === 0) continue;

    let top3 = out.top3;
    const snapshot = inference.getFeatureSnapshot();
    if (snapshot) {
      const top1 = top3[0];
      const top2 = top3[1];
      const closeRace = top1 && top2 ? Math.abs(top1.confidence - top2.confidence) <= 0.12 : false;
      const genericTop = Boolean(top1 && isGenericFallbackScale(top1.name));
      if (genericTop || closeRace || !out.commitScale) {
        const reranked = await resolver.rerankFromAudioFeatures(top3, bucket, "8B", snapshot);
        if (reranked && reranked.length > 0) {
          top3 = reranked.slice(0, 3);
        }
      }
    }

    lastTop3 = top3.map((x) => x.name);
    lastTop1 = top3[0].name;
    if (previousTop1 && previousTop1 !== lastTop1) top1Flips += 1;
    previousTop1 = lastTop1;
    top1Count += 1;
    if (isGenericFallbackScale(lastTop1)) genericTopCount += 1;

    const top1 = top3[0];
    const top2 = top3[1];
    const margin = top2 ? top1.confidence - top2.confidence : top1.confidence;
    if (top1.confidence >= 0.56 && margin >= 0.04) {
      lastCommit = top1.name;
      if (commitAtMs === null) commitAtMs = nowMs;
    }
  }

  const minutes = Math.max(1 / 60, testCase.durationSec / 60);
  return {
    top1: lastTop1,
    top3: lastTop3,
    commit: lastCommit,
    fallbackRate: top1Count > 0 ? genericTopCount / top1Count : 0,
    flipRatePerMin: top1Flips / minutes,
    commitLatencyMs: commitAtMs,
  };
};

export const runScaleABBenchmark = async (
  cases: SyntheticCase[] = DEFAULT_SYNTHETIC_CASES,
  resolver = new JepaScaleResolver(),
  cfgOverrides?: Partial<ScaleInferenceConfig>,
): Promise<ABReport> => {
  const rows: ABRow[] = [];

  for (const testCase of cases) {
    const deterministic = runDeterministicCase(testCase, cfgOverrides);
    const jepa = await runJepaCase(testCase, resolver, cfgOverrides);

    rows.push({
      caseName: testCase.name,
      expectedScale: testCase.scaleName,
      deterministicTop1: deterministic.top1,
      deterministicTop3Hit: deterministic.top3.includes(testCase.scaleName),
      deterministicCommit: deterministic.commit,
      deterministicFallbackRate: round4(deterministic.fallbackRate),
      deterministicFlipRatePerMin: round4(deterministic.flipRatePerMin),
      deterministicCommitLatencyMs: deterministic.commitLatencyMs,
      jepaTop1: jepa.top1,
      jepaTop3Hit: jepa.top3.includes(testCase.scaleName),
      jepaCommit: jepa.commit,
      jepaFallbackRate: round4(jepa.fallbackRate),
      jepaFlipRatePerMin: round4(jepa.flipRatePerMin),
      jepaCommitLatencyMs: jepa.commitLatencyMs,
    });
  }

  const total = rows.length;
  const detTop1Hits = rows.filter((r) => r.deterministicTop1 === r.expectedScale).length;
  const detTop3Hits = rows.filter((r) => r.deterministicTop3Hit).length;
  const detCommitHits = rows.filter((r) => r.deterministicCommit === r.expectedScale).length;
  const detFallbackMean = rows.reduce((acc, r) => acc + r.deterministicFallbackRate, 0) / Math.max(1, total);
  const detFlipRateMean = rows.reduce((acc, r) => acc + r.deterministicFlipRatePerMin, 0) / Math.max(1, total);
  const detCommitLatencyValues = rows
    .map((r) => r.deterministicCommitLatencyMs)
    .filter((x): x is number => typeof x === "number");
  const detCommitLatencyMean = detCommitLatencyValues.length > 0
    ? detCommitLatencyValues.reduce((a, b) => a + b, 0) / detCommitLatencyValues.length
    : 0;

  const jepaTop1Hits = rows.filter((r) => r.jepaTop1 === r.expectedScale).length;
  const jepaTop3Hits = rows.filter((r) => r.jepaTop3Hit).length;
  const jepaCommitHits = rows.filter((r) => r.jepaCommit === r.expectedScale).length;
  const jepaFallbackMean = rows.reduce((acc, r) => acc + r.jepaFallbackRate, 0) / Math.max(1, total);
  const jepaFlipRateMean = rows.reduce((acc, r) => acc + r.jepaFlipRatePerMin, 0) / Math.max(1, total);
  const jepaCommitLatencyValues = rows
    .map((r) => r.jepaCommitLatencyMs)
    .filter((x): x is number => typeof x === "number");
  const jepaCommitLatencyMean = jepaCommitLatencyValues.length > 0
    ? jepaCommitLatencyValues.reduce((a, b) => a + b, 0) / jepaCommitLatencyValues.length
    : 0;

  return {
    total,
    deterministicTop1Accuracy: round4(scoreRate(detTop1Hits, total)),
    deterministicTop3Recall: round4(scoreRate(detTop3Hits, total)),
    deterministicCommitMatchRate: round4(scoreRate(detCommitHits, total)),
    deterministicFallbackRate: round4(detFallbackMean),
    deterministicFlipRatePerMin: round4(detFlipRateMean),
    deterministicCommitLatencyMs: round4(detCommitLatencyMean),
    jepaTop1Accuracy: round4(scoreRate(jepaTop1Hits, total)),
    jepaTop3Recall: round4(scoreRate(jepaTop3Hits, total)),
    jepaCommitMatchRate: round4(scoreRate(jepaCommitHits, total)),
    jepaFallbackRate: round4(jepaFallbackMean),
    jepaFlipRatePerMin: round4(jepaFlipRateMean),
    jepaCommitLatencyMs: round4(jepaCommitLatencyMean),
    rows,
  };
};
