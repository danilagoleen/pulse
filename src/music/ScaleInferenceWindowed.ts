import { SCALES_DB } from "./scales_db";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

type ScaleScore = {
  name: string;
  score: number;
};

type WindowScore = {
  scores: ScaleScore[];
  histogram: number[];
  uniqueCount: number;
  evidence: number;
};

type NoteEvent = {
  semitone: number;
  ts: number;
  weight: number;
};

export type ScaleCandidate = {
  name: string;
  confidence: number;
};

export type ScaleInferenceResult = {
  top3: ScaleCandidate[];
  top1: ScaleCandidate | null;
  margin: number;
  commitScale: string | null;
};

export type ScaleInferenceContext = {
  tonicHint?: number | null;
  camelotKey?: string | null;
};

export type ScaleInferenceFeatureSnapshot = {
  bpm: number;
  windowMs: number;
  strideMs: number;
  histograms: number[][];
  uniqueCounts: number[];
  evidenceByWindow: number[];
};

export type ScaleInferenceConfig = {
  numWindows: number;
  tauMs: number;
  minConf: number;
  minMargin: number;
  persistCycles: number;
  stablePersistCycles: number;
  stableConf: number;
  strongConf: number;
  strongMargin: number;
};

export const SCALE_INFERENCE_DEFAULT_CONFIG: ScaleInferenceConfig = {
  numWindows: 3,
  tauMs: 2600,
  minConf: 0.55,
  minMargin: 0.06,
  persistCycles: 2,
  stablePersistCycles: 3,
  stableConf: 0.5,
  strongConf: 0.78,
  strongMargin: 0.16,
};

export class ScaleInferenceWindowed {
  private events: NoteEvent[] = [];
  private lastTopName = "";
  private topPersistCycles = 0;
  private lastSnapshot: ScaleInferenceFeatureSnapshot | null = null;
  private readonly cfg: ScaleInferenceConfig;

  constructor(overrides?: Partial<ScaleInferenceConfig>) {
    this.cfg = { ...SCALE_INFERENCE_DEFAULT_CONFIG, ...(overrides || {}) };
  }

  ingestNotes(noteNames: string[], nowMs: number): void {
    for (const noteName of noteNames) {
      const semitone = NOTE_NAMES.indexOf(noteName);
      if (semitone >= 0) {
        this.events.push({ semitone, ts: nowMs, weight: 1 });
      }
    }
  }

  reset(): void {
    this.events = [];
    this.lastTopName = "";
    this.topPersistCycles = 0;
    this.lastSnapshot = null;
  }

  getFeatureSnapshot(): ScaleInferenceFeatureSnapshot | null {
    return this.lastSnapshot;
  }

  infer(nowMs: number, bpm: number, context?: ScaleInferenceContext): ScaleInferenceResult {
    const barMs = Math.max(600, (60000 / Math.max(1, bpm)) * 4);
    const windowMs = barMs * 2;
    const strideMs = barMs;
    const totalSpanMs = windowMs + strideMs * (this.cfg.numWindows - 1);

    this.events = this.events.filter((e) => nowMs - e.ts <= totalSpanMs * 1.2);

    const anchor = Math.floor(nowMs / strideMs) * strideMs;
    const windowScores: WindowScore[] = [];

    for (let w = 0; w < this.cfg.numWindows; w += 1) {
      const windowEnd = anchor - (this.cfg.numWindows - 1 - w) * strideMs;
      const windowStart = windowEnd - windowMs;
      windowScores.push(this.scoreWindow(windowStart, windowEnd, nowMs, context));
    }

    const fused = this.fuse(windowScores.map((w) => w.scores));
    const top = fused.slice(0, 3);
    const top1 = top[0];
    const top2 = top[1];
    const margin = top1 && top2 ? Math.max(0, top1.score - top2.score) : 0;

    const top3: ScaleCandidate[] = top.map((s) => ({
      name: s.name,
      confidence: Math.min(1, Math.max(0, s.score)),
    }));

    let commitScale: string | null = null;
    if (top1) {
      if (top1.name === this.lastTopName) {
        this.topPersistCycles += 1;
      } else {
        this.lastTopName = top1.name;
        this.topPersistCycles = 1;
      }

      const enough = top1.score >= this.cfg.minConf
        && margin >= this.cfg.minMargin
        && this.topPersistCycles >= this.cfg.persistCycles;
      const stable = top1.score >= this.cfg.stableConf
        && this.topPersistCycles >= this.cfg.stablePersistCycles
        && !this.isGenericFallbackScale(top1.name);
      const strong = top1.score >= this.cfg.strongConf
        && margin >= this.cfg.strongMargin;
      if (enough || strong || stable) {
        commitScale = top1.name;
      }
    }

    this.lastSnapshot = {
      bpm: Math.max(1, bpm),
      windowMs,
      strideMs,
      histograms: windowScores.map((w) => w.histogram),
      uniqueCounts: windowScores.map((w) => w.uniqueCount),
      evidenceByWindow: windowScores.map((w) => w.evidence),
    };

    return {
      top3,
      top1: top3[0] || null,
      margin,
      commitScale,
    };
  }

  private scoreWindow(
    windowStart: number,
    windowEnd: number,
    nowMs: number,
    context?: ScaleInferenceContext,
  ): WindowScore {
    const inWindow = this.events.filter((e) => e.ts >= windowStart && e.ts <= windowEnd);
    if (inWindow.length === 0) {
      return {
        scores: [],
        histogram: new Array<number>(12).fill(0),
        uniqueCount: 0,
        evidence: 0,
      };
    }

    const weighted = new Array<number>(12).fill(0);
    for (const ev of inWindow) {
      const decay = Math.exp(-(nowMs - ev.ts) / this.cfg.tauMs);
      weighted[ev.semitone] += ev.weight * decay;
    }

    const totalWeight = weighted.reduce((a, b) => a + b, 0);
    if (totalWeight <= 0) {
      return {
        scores: [],
        histogram: new Array<number>(12).fill(0),
        uniqueCount: 0,
        evidence: 0,
      };
    }

    const uniqueDetected = new Set<number>();
    for (let i = 0; i < weighted.length; i += 1) {
      if (weighted[i] > totalWeight * 0.04) uniqueDetected.add(i);
    }

    const histogram = weighted.map((v) => v / totalWeight);
    const scores: ScaleScore[] = [];
    for (const scale of SCALES_DB) {
      let bestScore = 0;
      for (let root = 0; root < 12; root += 1) {
        const shifted = new Set(scale.intervals.map((x) => (x + root) % 12));
        let matchedWeight = 0;
        let matchedUnique = 0;
        for (let i = 0; i < 12; i += 1) {
          if (shifted.has(i)) {
            matchedWeight += weighted[i];
            if (uniqueDetected.has(i)) matchedUnique += 1;
          }
        }

        const coverage = matchedWeight / totalWeight;
        const purity = uniqueDetected.size > 0 ? matchedUnique / uniqueDetected.size : 0;
        const intervalFit = (coverage + purity) * 0.5;

        const lowEvidence = uniqueDetected.size <= 5 ? 1 : 0;
        const sizeBias = ((12 - scale.intervals.length) / 12) * 0.08 * lowEvidence;
        const genericPenalty = this.getGenericPenalty(scale.name, uniqueDetected.size);
        const rootHintBias = this.getRootHintBias(root, context?.tonicHint);
        const modeLaneBias = this.getModeLaneBias(scale.name, context?.camelotKey || null);
        const score = 0.46 * coverage
          + 0.28 * intervalFit
          + 0.18 * purity
          + 0.08 * sizeBias
          + genericPenalty
          + rootHintBias
          + modeLaneBias;
        if (score > bestScore) bestScore = score;
      }
      scores.push({ name: scale.name, score: Math.min(1, Math.max(0, bestScore)) });
    }

    scores.sort((a, b) => b.score - a.score);
    return {
      scores,
      histogram,
      uniqueCount: uniqueDetected.size,
      evidence: totalWeight,
    };
  }

  private fuse(perWindow: ScaleScore[][]): ScaleScore[] {
    if (perWindow.length === 0) return [];
    const w = [0.2, 0.3, 0.5];
    const map = new Map<string, number>();
    const topNames = perWindow.map((scores) => scores[0]?.name).filter(Boolean) as string[];
    const consistencyCount: Record<string, number> = {};
    for (const n of topNames) consistencyCount[n] = (consistencyCount[n] || 0) + 1;

    for (let wi = 0; wi < perWindow.length; wi += 1) {
      const scores = perWindow[wi];
      const weight = w[wi] ?? 0;
      for (const s of scores) {
        map.set(s.name, (map.get(s.name) || 0) + s.score * weight);
      }
    }

    const fused: ScaleScore[] = Array.from(map.entries()).map(([name, score]) => {
      const bonus = (consistencyCount[name] || 0) >= 2 ? 0.05 : 0;
      return { name, score: Math.min(1, score + bonus) };
    });
    fused.sort((a, b) => b.score - a.score);
    return fused;
  }

  private getGenericPenalty(scaleName: string, uniqueCount: number): number {
    const n = scaleName.toLowerCase();
    if (n.includes("chromatic")) return uniqueCount >= 10 ? -0.05 : -0.2;
    if (n.includes("ionian") || n.includes("major")) return uniqueCount <= 5 ? -0.03 : -0.01;
    if (n.includes("spanish")) return uniqueCount <= 6 ? -0.08 : -0.01;
    return 0;
  }

  private isGenericFallbackScale(scaleName: string): boolean {
    const n = scaleName.toLowerCase();
    return n.includes("chromatic") || n.includes("spanish") || n.includes("ionian");
  }

  private getRootHintBias(root: number, tonicHint?: number | null): number {
    if (typeof tonicHint !== "number" || tonicHint < 0) return 0;
    const dist = Math.min((root - tonicHint + 12) % 12, (tonicHint - root + 12) % 12);
    if (dist === 0) return 0.035;
    if (dist === 1 || dist === 2) return 0.012;
    return 0;
  }

  private getModeLaneBias(scaleName: string, camelotKey: string | null): number {
    if (!camelotKey) return 0;
    const lane = camelotKey.trim().toUpperCase().endsWith("A") ? "minor" : "major";
    const n = scaleName.toLowerCase();
    const majorLike = n.includes("ionian")
      || n.includes("lydian")
      || n.includes("mixolydian")
      || n.includes("major pentatonic")
      || n.includes("major blues");
    const minorLike = n.includes("aeolian")
      || n.includes("natural minor")
      || n.includes("dorian")
      || n.includes("phrygian")
      || n.includes("locrian")
      || n.includes("harmonic minor")
      || n.includes("melodic minor")
      || n.includes("minor pentatonic")
      || n.includes("minor blues");
    if (lane === "major") {
      if (majorLike) return 0.015;
      if (minorLike) return -0.008;
      return 0;
    }
    if (minorLike) return 0.015;
    if (majorLike) return -0.008;
    return 0;
  }
}
