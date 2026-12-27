import { describe, expect, it } from "vitest";
import {
  SPECTRAL_TELEMETRY_SCHEMA_VERSION,
  buildBpmLockTelemetryEvent,
  buildKeyDetectTelemetryEvent,
  buildScaleTop3TelemetryEvent,
} from "../music/SpectralTelemetry";

describe("SpectralTelemetry", () => {
  it("builds bpm_lock event with schema version", () => {
    const ev = buildBpmLockTelemetryEvent({ bpm: 127.7, beatPhase: 1.2, confidence: 1.5, ts: 1000 });
    expect(ev.schema_version).toBe(SPECTRAL_TELEMETRY_SCHEMA_VERSION);
    expect(ev.event).toBe("bpm_lock");
    expect(ev.bpm).toBe(128);
    expect(ev.beat_phase).toBe(1);
    expect(ev.confidence).toBe(1);
  });

  it("builds key_detect event with compact payload", () => {
    const ev = buildKeyDetectTelemetryEvent({
      bpm: 120,
      beatPhase: 0.45,
      key: "8A",
      note: "C#",
      score: 8.25,
      confidence: 0.66,
      detectedNotesCount: 5,
      ts: 2000,
    });
    expect(ev.event).toBe("key_detect");
    expect(ev.key).toBe("8A");
    expect(ev.note).toBe("C#");
    expect(ev.score).toBe(8.25);
    expect(ev.detected_notes_count).toBe(5);
  });

  it("keeps only top3 entries for scale_top3", () => {
    const ev = buildScaleTop3TelemetryEvent({
      bpm: 128,
      beatPhase: 0.1,
      confidence: 0.8,
      topScales: ["Dorian:0.7", "Lydian:0.6", "Aeolian:0.5", "Locrian:0.4"],
      ts: 3000,
    });
    expect(ev.event).toBe("scale_top3");
    expect(ev.top_scales).toEqual(["Dorian:0.7", "Lydian:0.6", "Aeolian:0.5"]);
  });
});
