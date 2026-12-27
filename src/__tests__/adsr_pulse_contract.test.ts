import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SynthEngine } from "../audio/SynthEngine";

describe("ADSR pulse contract", () => {
  const mockAudioContext = {
    createOscillator: vi.fn(() => ({
      type: "sawtooth",
      frequency: { value: 220, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      disconnect: vi.fn(),
    })),
    createGain: vi.fn(() => ({
      gain: {
        value: 0,
        setValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: "lowpass",
      frequency: { value: 2000, setTargetAtTime: vi.fn() },
      Q: { value: 5 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createConvolver: vi.fn(() => ({
      connect: vi.fn(),
      disconnect: vi.fn(),
      buffer: null,
    })),
    createDelay: vi.fn(() => ({
      delayTime: { value: 0.2 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createWaveShaper: vi.fn(() => ({
      curve: null,
      oversample: "none",
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: { value: -20 },
      knee: { value: 10 },
      ratio: { value: 4 },
      attack: { value: 0.01 },
      release: { value: 0.2 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createBuffer: vi.fn((_channels: number, length: number) => ({
      getChannelData: vi.fn(() => new Float32Array(length)),
    })),
    createBufferSource: vi.fn(() => ({
      buffer: null,
      loop: false,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    })),
    destination: {},
    state: "running",
    currentTime: 0,
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    sampleRate: 44100,
  };

  beforeEach(() => {
    vi.stubGlobal(
      "AudioContext",
      vi.fn(function MockAudioContext(this: unknown) {
        return mockAudioContext;
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps Y-axis to shorter ADSR at bottom and longer ADSR at top", () => {
    const synth = new SynthEngine();

    synth.setAdsrFromYAxis(0.05);
    const low = synth.getCurrentAdsr();

    synth.setAdsrFromYAxis(0.5);
    const mid = synth.getCurrentAdsr();

    synth.setAdsrFromYAxis(0.95);
    const high = synth.getCurrentAdsr();

    expect(low.attack).toBeLessThan(mid.attack);
    expect(mid.attack).toBeLessThan(high.attack);

    expect(low.release).toBeLessThan(mid.release);
    expect(mid.release).toBeLessThan(high.release);

    expect(low.sustain).toBeLessThan(mid.sustain);
    expect(mid.sustain).toBeLessThan(high.sustain);

    synth.dispose();
  });

  it("does not expose legacy morph API on synth surface", () => {
    const synth = new SynthEngine() as unknown as { setMorph?: unknown; dispose: () => void };
    expect(typeof synth.setMorph).toBe("undefined");
    synth.dispose();
  });
});
