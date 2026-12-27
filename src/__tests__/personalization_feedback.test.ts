import { describe, it, expect } from "vitest";
import {
  applyPreferenceBias,
  buildPreferenceProfile,
  logExplicitFeedback,
  logImplicitFeedback,
  clearLoggedFeedbackEvents,
  getLoggedFeedbackEvents,
  PersonalizationEvent,
} from "../music/PersonalizationFeedback";

const BASE_TS = 1_736_000_000_000;

const baseEvent = (overrides: Partial<PersonalizationEvent> = {}): PersonalizationEvent => ({
  user_id: "u1",
  session_id: "s1",
  ts: BASE_TS,
  detected_scale: "Dorian",
  committed_scale: "Dorian",
  genre: "ambient",
  bpm: 120,
  confidence: 0.8,
  play_sec: 45,
  skip_flag: false,
  explicit_feedback: null,
  ...overrides,
});

describe("PersonalizationFeedback", () => {
  it("explicit like boosts scale weight more than implicit play", () => {
    const implicit = baseEvent({ explicit_feedback: null, play_sec: 80 });
    const explicit = baseEvent({ explicit_feedback: "like", play_sec: 12, committed_scale: "Lydian", detected_scale: "Lydian" });

    const profile = buildPreferenceProfile([implicit, explicit], { nowTs: BASE_TS + 1_000 });

    expect(profile.scale_weights.Lydian).toBeGreaterThan(profile.scale_weights.Dorian);
  });

  it("skip flag lowers preference weight", () => {
    const positive = baseEvent({ committed_scale: "Aeolian", detected_scale: "Aeolian", play_sec: 90 });
    const skipped = baseEvent({ committed_scale: "Aeolian", detected_scale: "Aeolian", skip_flag: true, play_sec: 1 });

    const profile = buildPreferenceProfile([positive, skipped], { nowTs: BASE_TS + 2_000 });
    expect(profile.scale_weights.Aeolian).toBeLessThan(positive.confidence);
  });

  it("older events contribute less via decay", () => {
    const fresh = baseEvent({ committed_scale: "Phrygian", detected_scale: "Phrygian", ts: BASE_TS });
    const old = baseEvent({ committed_scale: "Locrian", detected_scale: "Locrian", ts: BASE_TS - 10 * 24 * 3600 * 1000 });

    const profile = buildPreferenceProfile([fresh, old], { nowTs: BASE_TS, decayHalfLifeHours: 24 });
    expect(profile.scale_weights.Phrygian).toBeGreaterThan(profile.scale_weights.Locrian);
  });

  it("applyPreferenceBias is capped within +/-0.12", () => {
    const heavy = baseEvent({ committed_scale: "Mixolydian", detected_scale: "Mixolydian", explicit_feedback: "like" });
    const profile = buildPreferenceProfile(new Array(12).fill(heavy), { nowTs: BASE_TS + 10_000, explicitWeight: 4.0 });

    const out = applyPreferenceBias([{ name: "Mixolydian", confidence: 0.4 }], profile, { genre: "ambient" });
    expect(out[0].confidence - 0.4).toBeLessThanOrEqual(0.12);
    expect(out[0].confidence - 0.4).toBeGreaterThanOrEqual(-0.12);
  });

  it("does not add candidates outside provided top list", () => {
    const profile = buildPreferenceProfile([baseEvent({ committed_scale: "Ionian", detected_scale: "Ionian", explicit_feedback: "like" })], {
      nowTs: BASE_TS + 10,
    });

    const input = [
      { name: "Dorian", confidence: 0.4 },
      { name: "Phrygian", confidence: 0.3 },
    ];
    const out = applyPreferenceBias(input, profile, { genre: "ambient" });

    expect(out).toHaveLength(2);
    expect(out.map((x) => x.name)).toEqual(["Dorian", "Phrygian"]);
  });

  it("logs implicit and explicit events", () => {
    clearLoggedFeedbackEvents();
    logImplicitFeedback(baseEvent({ explicit_feedback: null }));
    logExplicitFeedback(baseEvent({ explicit_feedback: "dislike", committed_scale: "Locrian", detected_scale: "Locrian" }));

    const events = getLoggedFeedbackEvents();
    expect(events).toHaveLength(2);
    expect(events[0].explicit_feedback).toBeNull();
    expect(events[1].explicit_feedback).toBe("dislike");
  });

  it("supports legacy events without schema_version", () => {
    const legacy = {
      user_id: "u1",
      session_id: "legacy-s1",
      ts: BASE_TS,
      detected_scale: "Dorian",
      committed_scale: "Dorian",
      genre: "ambient",
      bpm: 120,
      confidence: 0.7,
      play_sec: 35,
      skip_flag: false,
      explicit_feedback: "like",
    } as PersonalizationEvent;

    const profile = buildPreferenceProfile([legacy], { nowTs: BASE_TS + 10_000 });
    expect(profile.event_count).toBe(1);
    expect(profile.scale_weights.Dorian).toBeGreaterThan(0);
  });
});
