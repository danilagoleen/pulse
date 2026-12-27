import { afterEach, describe, expect, it, vi } from "vitest";
import { JepaScaleResolver } from "../music/JepaScaleResolver";
import { PreferenceProfile } from "../music/PersonalizationFeedback";

type RankedScale = { name: string; confidence: number };

const runRerank = async (
  candidates: RankedScale[],
  personalizationEnabled: boolean,
  profile: PreferenceProfile | null,
): Promise<RankedScale[] | null> => {
  const resolver = new JepaScaleResolver("http://mocked.local/embed");
  (resolver as unknown as { fetchEmbeddings: (texts: string[]) => Promise<{ vectors: number[][]; dim: number }> })
    .fetchEmbeddings = async (texts: string[]) => ({
      vectors: texts.map((t, idx) => {
        if (idx === 0) return [1, 0, 0];
        if (t.toLowerCase().includes("dorian")) return [1, 0, 0];
        if (t.toLowerCase().includes("lydian")) return [0.85, 0.15, 0];
        return [0.6, 0.4, 0];
      }),
      dim: 3,
    });
  resolver.setPersonalizationEnabled(personalizationEnabled);
  resolver.setPreferenceProfile(profile);
  return resolver.rerankTopCandidates(
    candidates,
    ["D", "F", "A"],
    120,
    "8A",
    undefined,
    undefined,
    { genre: "ambient", bpm: 120 },
  );
};

describe("JEPA personalization integration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("feature-flag OFF ignores profile bias", async () => {
    vi.spyOn(performance, "now").mockReturnValue(5000);

    const profile: PreferenceProfile = {
      generated_at: 1,
      decay_half_life_hours: 72,
      explicit_weight: 2.5,
      implicit_weight: 1.0,
      event_count: 10,
      scale_weights: { Dorian: 50, Lydian: -50 },
      genre_weights: { ambient: 20 },
    };

    const input = [
      { name: "Dorian", confidence: 0.56 },
      { name: "Lydian", confidence: 0.55 },
    ];

    const offWithProfile = await runRerank(input, false, profile);
    const offWithoutProfile = await runRerank(input, false, null);

    expect(offWithProfile).not.toBeNull();
    expect(offWithoutProfile).not.toBeNull();
    expect(offWithProfile).toEqual(offWithoutProfile);
  });

  it("feature-flag ON applies bounded bias without adding candidates", async () => {
    vi.spyOn(performance, "now").mockReturnValue(5000);

    const profile: PreferenceProfile = {
      generated_at: 1,
      decay_half_life_hours: 72,
      explicit_weight: 2.5,
      implicit_weight: 1.0,
      event_count: 12,
      scale_weights: { Dorian: 80, Lydian: -80 },
      genre_weights: { ambient: 30 },
    };

    const input = [
      { name: "Dorian", confidence: 0.56 },
      { name: "Lydian", confidence: 0.55 },
    ];

    const off = await runRerank(input, false, profile);
    const on = await runRerank(input, true, profile);

    expect(off).not.toBeNull();
    expect(on).not.toBeNull();

    const offRows = off || [];
    const onRows = on || [];

    expect(onRows).toHaveLength(offRows.length);
    expect(onRows.map((r) => r.name).sort()).toEqual(offRows.map((r) => r.name).sort());

    const offByName = Object.fromEntries(offRows.map((r) => [r.name, r.confidence]));
    const onByName = Object.fromEntries(onRows.map((r) => [r.name, r.confidence]));

    expect(onByName.Dorian).not.toBe(offByName.Dorian);
    expect(onByName.Lydian).not.toBe(offByName.Lydian);

    expect(Math.abs(onByName.Dorian - offByName.Dorian)).toBeLessThanOrEqual(0.120001);
    expect(Math.abs(onByName.Lydian - offByName.Lydian)).toBeLessThanOrEqual(0.120001);
  });
});
