import { describe, expect, it } from "vitest";
import {
  formatTelemetryMessage,
  telemetryAudioLayer,
  telemetryBpmLock,
  telemetryJepa,
  telemetryKeyDetect,
  telemetryScaleCommit,
} from "../music/PulseTelemetry";

describe("PulseTelemetry", () => {
  it("formats payload deterministically by key order", () => {
    const msg = formatTelemetryMessage("evt", { b: "x", a: 10, c: true });
    expect(msg).toBe("evt | a=10 | b=x | c=1");
  });

  it("normalizes spaces and null values", () => {
    const msg = formatTelemetryMessage("evt", { reason: "low confidence", top1: null });
    expect(msg).toBe("evt | reason=low_confidence | top1=n/a");
  });

  it("builds BPM lock event", () => {
    expect(telemetryBpmLock(128, 0.734)).toBe("bpm_lock | bpm=128 | confidence=0.734");
  });

  it("builds key and scale events", () => {
    expect(telemetryKeyDetect("8A", "C#", 8.2)).toBe("key_detect | key=8A | note=C# | score=8.2");
    expect(telemetryScaleCommit("Dorian", "jepa")).toBe("scale_commit | reason=jepa | scale=Dorian");
  });

  it("builds JEPA action and audio layer events", () => {
    expect(telemetryJepa("skip", "cooldown")).toBe("jepa | action=skip | reason=cooldown | top1=n/a | top2=n/a");
    expect(telemetryAudioLayer("external")).toBe("audio_layer | mode=external");
  });
});
