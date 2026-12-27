import { SCALES_DB } from "./scales_db";
import { ScaleInferenceFeatureSnapshot } from "./ScaleInferenceWindowed";
import { applyPreferenceBias, CandidateScore, PreferenceContext, PreferenceProfile } from "./PersonalizationFeedback";
import { SpectralScaleFeatures } from "./SpectralScaleFeatures";

type EmbedResponse = {
  vectors: number[][];
  dim: number;
  model?: string;
};

type RankedScale = {
  name: string;
  confidence: number;
};

const DEFAULT_ENDPOINT = "http://127.0.0.1:8099/embed_texts";
const DEFAULT_DIM = 128;

const norm = (v: number[]): number => Math.sqrt(v.reduce((acc, x) => acc + x * x, 0));

const cosineSimilarity = (a: number[], b: number[]): number => {
  const denom = norm(a) * norm(b);
  if (denom <= 1e-9) return 0;
  let dot = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) dot += a[i] * b[i];
  return dot / denom;
};

const extractPenalty = (name: string): number => {
  const n = name.toLowerCase();
  if (n.includes("spanish")) return -0.04;
  if (n.includes("chromatic")) return -0.08;
  if (n.includes("ionian") || n.includes("major")) return -0.03;
  return 0;
};

const formatWindow = (hist: number[], unique: number, evidence: number): string => {
  const compact = hist
    .map((v) => Number(v.toFixed(3)))
    .join(",");
  return `hist=[${compact}] unique=${unique} evidence=${Number(evidence.toFixed(2))}`;
};

export class JepaScaleResolver {
  private endpoint: string;
  private enabled = true;
  private personalizationEnabled = false;
  private preferenceProfile: PreferenceProfile | null = null;
  private lastCallAt = 0;
  private readonly minCallIntervalMs = 1200;
  private readonly timeoutMs = 700;

  constructor(endpoint = DEFAULT_ENDPOINT) {
    this.endpoint = endpoint;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setPersonalizationEnabled(enabled: boolean): void {
    this.personalizationEnabled = enabled;
  }

  isPersonalizationEnabled(): boolean {
    return this.personalizationEnabled;
  }

  setPreferenceProfile(profile: PreferenceProfile | null): void {
    this.preferenceProfile = profile;
  }

  async rerankTopCandidates(
    topCandidates: RankedScale[],
    noteNames: string[],
    bpm: number,
    camelotKey: string,
    snapshot?: ScaleInferenceFeatureSnapshot | null,
    spectralFeatures?: SpectralScaleFeatures | null,
    preferenceContext?: PreferenceContext,
  ): Promise<RankedScale[] | null> {
    if (!this.enabled || topCandidates.length === 0) return null;

    const now = performance.now();
    if (now - this.lastCallAt < this.minCallIntervalMs) return null;
    this.lastCallAt = now;

    const candidateDefs = topCandidates
      .map((c) => SCALES_DB.find((s) => s.name === c.name))
      .filter(Boolean);
    if (candidateDefs.length === 0) return null;

    const contextParts = [
      `Pulse realtime scale inference`,
      `notes=${noteNames.join(",") || "none"}`,
      `bpm=${Math.round(bpm)}`,
      `camelot=${camelotKey}`,
      `task=prefer stable and specific scale, avoid generic fallback`,
    ];
    if (snapshot) {
      contextParts.push(`windowMs=${Math.round(snapshot.windowMs)} strideMs=${Math.round(snapshot.strideMs)}`);
      const windows = snapshot.histograms.map((hist, idx) =>
        `W${idx}:${formatWindow(hist, snapshot.uniqueCounts[idx] || 0, snapshot.evidenceByWindow[idx] || 0)}`);
      contextParts.push(...windows);
    }
    if (spectralFeatures) {
      contextParts.push(
        `spectral:bpmLocked=${Math.round(spectralFeatures.bpmLocked)} stability=${spectralFeatures.bpmStability.toFixed(3)} noteDensity=${spectralFeatures.noteDensity.toFixed(3)} onsetStrength=${spectralFeatures.onsetStrength.toFixed(3)} onsetVariance=${spectralFeatures.onsetVariance.toFixed(3)}`,
      );
      contextParts.push(`spectral:chroma12=[${spectralFeatures.chroma12.map((v) => v.toFixed(3)).join(",")}]`);
    }
    const contextText = contextParts.join(" | ");

    const scaleTexts = candidateDefs.map((s) => {
      const intervals = s!.intervals.join(",");
      const genres = (s!.genres || []).slice(0, 4).join(",");
      return `scale=${s!.name} | intervals=${intervals} | genres=${genres}`;
    });

    const texts = [contextText, ...scaleTexts];
    const response = await this.fetchEmbeddings(texts);
    if (!response || response.vectors.length !== texts.length) return null;

    const [contextVec, ...scaleVecs] = response.vectors;
    const ranked = candidateDefs.map((def, i) => {
      const cosine = cosineSimilarity(contextVec, scaleVecs[i]);
      const base = topCandidates.find((c) => c.name === def!.name)?.confidence ?? 0.5;
      const fused = Math.min(1, Math.max(0, base * 0.65 + (cosine * 0.35) + extractPenalty(def!.name)));
      return { name: def!.name, confidence: fused };
    });

    let finalRanked = ranked;
    if (this.personalizationEnabled && this.preferenceProfile) {
      const biased = applyPreferenceBias(
        ranked.map((r) => ({ name: r.name, confidence: r.confidence }) as CandidateScore),
        this.preferenceProfile,
        preferenceContext || { bpm },
      );
      finalRanked = biased.map((b) => ({ name: b.name, confidence: b.confidence }));
    }

    finalRanked.sort((a, b) => b.confidence - a.confidence);
    return finalRanked;
  }

  async rerankFromAudioFeatures(
    topCandidates: RankedScale[],
    noteNames: string[],
    camelotKey: string,
    snapshot: ScaleInferenceFeatureSnapshot,
    spectralFeatures?: SpectralScaleFeatures | null,
    preferenceContext?: PreferenceContext,
  ): Promise<RankedScale[] | null> {
    return this.rerankTopCandidates(
      topCandidates,
      noteNames,
      snapshot.bpm,
      camelotKey,
      snapshot,
      spectralFeatures,
      preferenceContext,
    );
  }

  private async fetchEmbeddings(texts: string[]): Promise<EmbedResponse | null> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      const res = await fetch(this.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ texts, dim: DEFAULT_DIM }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      const data = await res.json() as EmbedResponse;
      if (!Array.isArray(data.vectors)) return null;
      return data;
    } catch {
      return null;
    }
  }
}
