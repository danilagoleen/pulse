import { ScaleInferenceWindowed } from "./ScaleInferenceWindowed";
import { SCALES_DB } from "./scales_db";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export type SyntheticCase = {
  name: string;
  bpm: number;
  scaleName: string;
  rootSemitone: number;
  durationSec: number;
  stepMs: number;
  noteDensity: number;
  noiseProbability: number;
};

export type BenchmarkResult = {
  caseName: string;
  expectedScale: string;
  top1: string;
  top3: string[];
  top1Confidence: number;
  top3Hit: boolean;
  commitScale: string | null;
};

export type BenchmarkSummary = {
  total: number;
  top1Accuracy: number;
  top3Recall: number;
  commitMatchRate: number;
  rows: BenchmarkResult[];
};

const pickScaleIntervals = (scaleName: string): number[] => {
  const scale = SCALES_DB.find((s) => s.name === scaleName);
  return scale?.intervals ?? SCALES_DB[1].intervals;
};

const randomInt = (maxExclusive: number): number => Math.floor(Math.random() * maxExclusive);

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

const buildNoteStream = (test: SyntheticCase): string[][] => {
  const intervals = pickScaleIntervals(test.scaleName);
  const steps = Math.max(1, Math.floor((test.durationSec * 1000) / test.stepMs));
  const stream: string[][] = [];

  for (let i = 0; i < steps; i += 1) {
    const bucket: string[] = [];
    const includeCount = Math.max(1, Math.floor(test.noteDensity));
    for (let n = 0; n < includeCount; n += 1) {
      const idx = randomInt(intervals.length);
      const semitone = (test.rootSemitone + intervals[idx]) % 12;
      bucket.push(NOTE_NAMES[semitone]);
    }
    if (Math.random() < test.noiseProbability) {
      bucket.push(NOTE_NAMES[randomInt(12)]);
    }
    stream.push(bucket);
  }

  return stream;
};

export const DEFAULT_SYNTHETIC_CASES: SyntheticCase[] = [
  {
    name: "minor_pentatonic_120",
    bpm: 120,
    scaleName: "Minor Pentatonic",
    rootSemitone: 9,
    durationSec: 12,
    stepMs: 120,
    noteDensity: 2,
    noiseProbability: 0.08,
  },
  {
    name: "dorian_100",
    bpm: 100,
    scaleName: "Dorian",
    rootSemitone: 2,
    durationSec: 12,
    stepMs: 130,
    noteDensity: 2,
    noiseProbability: 0.1,
  },
  {
    name: "mixolydian_140",
    bpm: 140,
    scaleName: "Mixolydian",
    rootSemitone: 7,
    durationSec: 12,
    stepMs: 95,
    noteDensity: 2,
    noiseProbability: 0.06,
  },
  {
    name: "phrygian_90",
    bpm: 90,
    scaleName: "Phrygian",
    rootSemitone: 4,
    durationSec: 14,
    stepMs: 140,
    noteDensity: 2,
    noiseProbability: 0.12,
  },
];

export const runScaleBenchmark = (cases: SyntheticCase[] = DEFAULT_SYNTHETIC_CASES): BenchmarkSummary => {
  const rows: BenchmarkResult[] = [];

  for (const testCase of cases) {
    const inference = new ScaleInferenceWindowed();
    const stream = buildNoteStream(testCase);
    let nowMs = 0;
    let lastCommit: string | null = null;
    let lastTop3: string[] = [];
    let lastTop1 = "";
    let lastTop1Confidence = 0;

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
        lastTop1Confidence = out.top3[0].confidence;
      }
      if (out.commitScale) lastCommit = out.commitScale;
    }

    rows.push({
      caseName: testCase.name,
      expectedScale: testCase.scaleName,
      top1: lastTop1,
      top3: lastTop3,
      top1Confidence: Number(lastTop1Confidence.toFixed(4)),
      top3Hit: lastTop3.includes(testCase.scaleName),
      commitScale: lastCommit,
    });
  }

  const total = rows.length;
  const top1Hits = rows.filter((r) => r.top1 === r.expectedScale).length;
  const top3Hits = rows.filter((r) => r.top3Hit).length;
  const commitHits = rows.filter((r) => r.commitScale === r.expectedScale).length;

  return {
    total,
    top1Accuracy: total > 0 ? top1Hits / total : 0,
    top3Recall: total > 0 ? top3Hits / total : 0,
    commitMatchRate: total > 0 ? commitHits / total : 0,
    rows,
  };
};
