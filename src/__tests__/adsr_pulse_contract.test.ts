import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SynthEngine } from "../audio/SynthEngine";
import {INTERNAL_DEFAULTS,internalEnvelope} from "../audio/ToneControls";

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
      Q: { value: 5, setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createConvolver: vi.fn(() => ({
      connect: vi.fn(),
      disconnect: vi.fn(),
      buffer: null,
    })),
    createDelay: vi.fn(() => ({
      delayTime: { value: 0.2, setTargetAtTime: vi.fn() },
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
    vi.clearAllMocks();mockAudioContext.currentTime=0;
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

  it("updates Sustain on an already held note without retriggering Attack, and never revives a released note",()=>{
    const synth=new SynthEngine();synth.start();synth.holdNoteFromMidi(60,.4);const gain=mockAudioContext.createGain.mock.results[0].value.gain;mockAudioContext.currentTime=2;
    const attacks=gain.linearRampToValueAtTime.mock.calls.length;
    synth.setToneParameters({sustain:.2},{...INTERNAL_DEFAULTS,sustain:.2});expect(gain.setTargetAtTime).toHaveBeenLastCalledWith(expect.closeTo(.08,5),2,.04);expect(gain.linearRampToValueAtTime).toHaveBeenCalledTimes(attacks);
    synth.releaseNote();const n=gain.setTargetAtTime.mock.calls.length;synth.setToneParameters({sustain:.9},{...INTERNAL_DEFAULTS,sustain:.9});expect(gain.setTargetAtTime).toHaveBeenCalledTimes(n);synth.dispose();
  });
  it("restores complete distinct envelopes through Internal preset round trips",()=>{
    const synth=new SynthEngine();
    const a={...synth.getToneDefaults(0),attack:.2,decay:.3,sustain:.25,release:.6};
    const b={...synth.getToneDefaults(1),attack:.8,decay:.7,sustain:.9,release:.1};
    synth.setPresetByIndex(0);synth.setToneParameters(a,a);expect(synth.getCurrentAdsr()).toEqual(internalEnvelope(a));
    synth.setPresetByIndex(1);synth.setToneParameters(b,b);expect(synth.getCurrentAdsr()).toEqual(internalEnvelope(b));
    synth.setPresetByIndex(0);synth.setToneParameters(a,a);expect(synth.getCurrentAdsr()).toEqual(internalEnvelope(a));synth.dispose();
  });
  it("clears Internal rhythmic pulses inside their step without changing preset ADSR",()=>{
    vi.useFakeTimers();const synth=new SynthEngine();synth.start();const a=synth.getCurrentAdsr();const gain=mockAudioContext.createGain.mock.results[0].value.gain;mockAudioContext.currentTime=2;
    synth.triggerRhythmicPulse(60,.34,600,1500);expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,expect.closeTo(2.72,5));expect(synth.getCurrentAdsr()).toEqual(a);
    mockAudioContext.currentTime=4;synth.triggerRhythmicPulse(60,.34,24,25);const last=gain.linearRampToValueAtTime.mock.calls.at(-1)!;expect(last[0]).toBe(0);expect(last[1]).toBeLessThan(4.025);expect(synth.getCurrentAdsr()).toEqual(a);synth.releaseNote();synth.dispose();vi.useRealTimers();
  });
  it("does not expose legacy morph API on synth surface", () => {
    const synth = new SynthEngine() as unknown as { setMorph?: unknown; dispose: () => void };
    expect(typeof synth.setMorph).toBe("undefined");
    synth.dispose();
  });
});
