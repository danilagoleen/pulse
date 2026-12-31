import {internalEnvelope, INTERNAL_DEFAULTS, clamp01, type TonePatch, type ToneValues} from "./ToneControls";
export const DEFAULT_MASTER_OUTPUT = 0.25;
const MASTER_RAMP_SECONDS = 0.02;

type EngineType = 'subtractive' | 'fmish' | 'noise';

interface PresetConfig {
  id: string;
  name: string;
  engine: EngineType;
  osc1Type: OscillatorType;
  osc2Type: OscillatorType;
  osc1Level: number;
  osc2Level: number;
  detuneRatio: number;
  filterHz: number;
  filterQ: number;
  master: number;
  fmAmount: number;
  noiseLevel: number;
  reverbSend: number;
  delaySend: number;
  delayTimeSec: number;
  delayFeedback: number;
  saturationDrive: number;
}

const PRESET_DEFAULTS: Omit<PresetConfig, 'id' | 'name' | 'osc1Type' | 'osc2Type'> = {
  engine: 'subtractive',
  osc1Level: 0.5,
  osc2Level: 0.3,
  detuneRatio: 1.01,
  filterHz: 2200,
  filterQ: 5,
  master: 0.4,
  fmAmount: 0,
  noiseLevel: 0,
  reverbSend: 0.12,
  delaySend: 0.1,
  delayTimeSec: 0.24,
  delayFeedback: 0.28,
  saturationDrive: 1.05,
};

export class SynthEngine {
  private static readonly impulses=new WeakMap<AudioContext,AudioBuffer>();
  private static readonly PRESETS: PresetConfig[] = [
    {
      id: 'theremin_classic',
      name: 'Theremin Classic',
      ...PRESET_DEFAULTS,
      osc1Type: 'sawtooth' as OscillatorType,
      osc2Type: 'square' as OscillatorType,
    },
    {
      id: 'moog_bass',
      name: 'Moog Bass',
      ...PRESET_DEFAULTS,
      osc1Type: 'sawtooth' as OscillatorType,
      osc2Type: 'sawtooth' as OscillatorType,
      osc1Level: 0.62,
      osc2Level: 0.48,
      detuneRatio: 1.006,
      filterHz: 980,
      filterQ: 8,
      master: 0.46,
      delaySend: 0.04,
      reverbSend: 0.05,
      saturationDrive: 1.35,
    },
    {
      id: 'korg_pad',
      name: 'Korg Pad',
      ...PRESET_DEFAULTS,
      osc1Type: 'triangle' as OscillatorType,
      osc2Type: 'sawtooth' as OscillatorType,
      osc1Level: 0.54,
      osc2Level: 0.32,
      detuneRatio: 1.015,
      filterHz: 2800,
      filterQ: 2.6,
      master: 0.42,
      reverbSend: 0.35,
      delaySend: 0.16,
      delayTimeSec: 0.31,
    },
    {
      id: 'berlin_seq',
      name: 'Berlin Sequence',
      ...PRESET_DEFAULTS,
      osc1Type: 'square' as OscillatorType,
      osc2Type: 'sawtooth' as OscillatorType,
      osc1Level: 0.58,
      osc2Level: 0.4,
      detuneRatio: 1.02,
      filterHz: 1600,
      filterQ: 6.8,
      master: 0.45,
      delaySend: 0.28,
      delayTimeSec: 0.18,
      delayFeedback: 0.34,
    },
    {
      id: 'digital_fmish',
      name: 'Digital FM-ish',
      ...PRESET_DEFAULTS,
      engine: 'fmish',
      osc1Type: 'triangle' as OscillatorType,
      osc2Type: 'square' as OscillatorType,
      osc1Level: 0.46,
      osc2Level: 0.52,
      detuneRatio: 1.027,
      filterHz: 3100,
      filterQ: 4.5,
      master: 0.4,
      fmAmount: 160,
      delaySend: 0.12,
      reverbSend: 0.16,
    },
    {
      id: 'dark_drone',
      name: 'Dark Drone',
      ...PRESET_DEFAULTS,
      engine: 'noise',
      osc1Type: 'sawtooth' as OscillatorType,
      osc2Type: 'triangle' as OscillatorType,
      osc1Level: 0.64,
      osc2Level: 0.38,
      detuneRatio: 1.003,
      filterHz: 620,
      filterQ: 10,
      master: 0.47,
      noiseLevel: 0.12,
      reverbSend: 0.28,
      delaySend: 0.2,
      saturationDrive: 1.22,
    },
    {
      id: 'acid_narrow',
      name: 'Acid Narrow',
      ...PRESET_DEFAULTS,
      osc1Type: 'sawtooth',
      osc2Type: 'square',
      osc1Level: 0.66,
      osc2Level: 0.31,
      detuneRatio: 1.002,
      filterHz: 740,
      filterQ: 12,
      master: 0.43,
      delaySend: 0.08,
      saturationDrive: 1.52,
    },
    {
      id: 'glass_lead',
      name: 'Glass Lead',
      ...PRESET_DEFAULTS,
      engine: 'fmish',
      osc1Type: 'triangle',
      osc2Type: 'sine',
      osc1Level: 0.52,
      osc2Level: 0.39,
      detuneRatio: 1.018,
      filterHz: 4200,
      filterQ: 3,
      master: 0.41,
      fmAmount: 210,
      delaySend: 0.2,
      reverbSend: 0.22,
    },
    {
      id: 'noir_pad',
      name: 'Noir Pad',
      ...PRESET_DEFAULTS,
      engine: 'noise',
      osc1Type: 'triangle',
      osc2Type: 'sawtooth',
      osc1Level: 0.45,
      osc2Level: 0.28,
      detuneRatio: 1.012,
      filterHz: 980,
      filterQ: 6.2,
      master: 0.39,
      noiseLevel: 0.18,
      reverbSend: 0.42,
      delaySend: 0.14,
      delayTimeSec: 0.36,
    },
    {
      id: 'plucky_keys',
      name: 'Plucky Keys',
      ...PRESET_DEFAULTS,
      osc1Type: 'square',
      osc2Type: 'triangle',
      osc1Level: 0.54,
      osc2Level: 0.22,
      detuneRatio: 1.007,
      filterHz: 2400,
      filterQ: 5.6,
      master: 0.38,
      delaySend: 0.09,
      reverbSend: 0.08,
      saturationDrive: 1.18,
    },
    {
      id: 'rumble_sub',
      name: 'Rumble Sub',
      ...PRESET_DEFAULTS,
      osc1Type: 'sine',
      osc2Type: 'triangle',
      osc1Level: 0.7,
      osc2Level: 0.2,
      detuneRatio: 1.001,
      filterHz: 520,
      filterQ: 3.8,
      master: 0.5,
      delaySend: 0.03,
      reverbSend: 0.04,
      saturationDrive: 1.28,
    },
    {
      id: 'digital_bell',
      name: 'Digital Bell',
      ...PRESET_DEFAULTS,
      engine: 'fmish',
      osc1Type: 'sine',
      osc2Type: 'triangle',
      osc1Level: 0.58,
      osc2Level: 0.3,
      detuneRatio: 1.03,
      filterHz: 5200,
      filterQ: 2.1,
      master: 0.37,
      fmAmount: 260,
      reverbSend: 0.26,
      delaySend: 0.18,
      delayTimeSec: 0.28,
    },
    {
      id: 'hiss_texture',
      name: 'Hiss Texture',
      ...PRESET_DEFAULTS,
      engine: 'noise',
      osc1Type: 'triangle',
      osc2Type: 'triangle',
      osc1Level: 0.24,
      osc2Level: 0.18,
      detuneRatio: 1.0,
      filterHz: 1800,
      filterQ: 8.5,
      master: 0.34,
      noiseLevel: 0.34,
      reverbSend: 0.33,
      delaySend: 0.25,
    },
    {
      id: 'wide_poly',
      name: 'Wide Poly',
      ...PRESET_DEFAULTS,
      osc1Type: 'sawtooth',
      osc2Type: 'sawtooth',
      osc1Level: 0.48,
      osc2Level: 0.48,
      detuneRatio: 1.028,
      filterHz: 3400,
      filterQ: 2.4,
      master: 0.44,
      reverbSend: 0.21,
      delaySend: 0.12,
    },
    {
      id: 'grain_cloud',
      name: 'Grain Cloud',
      ...PRESET_DEFAULTS,
      engine: 'noise',
      osc1Type: 'sine',
      osc2Type: 'square',
      osc1Level: 0.22,
      osc2Level: 0.2,
      detuneRatio: 1.016,
      filterHz: 1200,
      filterQ: 9,
      master: 0.36,
      noiseLevel: 0.42,
      reverbSend: 0.48,
      delaySend: 0.19,
      delayFeedback: 0.42,
    },
    {
      id: 'soft_brass',
      name: 'Soft Brass',
      ...PRESET_DEFAULTS,
      osc1Type: 'sawtooth',
      osc2Type: 'triangle',
      osc1Level: 0.56,
      osc2Level: 0.31,
      detuneRatio: 1.01,
      filterHz: 1700,
      filterQ: 4.4,
      master: 0.42,
      saturationDrive: 1.2,
      reverbSend: 0.14,
    },
    {
      id: 'sync_hard',
      name: 'Sync Hard',
      ...PRESET_DEFAULTS,
      engine: 'fmish',
      osc1Type: 'square',
      osc2Type: 'sawtooth',
      osc1Level: 0.61,
      osc2Level: 0.35,
      detuneRatio: 1.022,
      filterHz: 2600,
      filterQ: 6.7,
      master: 0.43,
      fmAmount: 120,
      delaySend: 0.07,
      saturationDrive: 1.44,
    },
    {
      id: 'air_pulse',
      name: 'Air Pulse',
      ...PRESET_DEFAULTS,
      osc1Type: 'triangle',
      osc2Type: 'sine',
      osc1Level: 0.42,
      osc2Level: 0.18,
      detuneRatio: 1.009,
      filterHz: 4600,
      filterQ: 1.8,
      master: 0.35,
      reverbSend: 0.3,
      delaySend: 0.22,
    },
  ];

  private audioCtx: AudioContext | null = null;
  private oscillators: OscillatorNode[] = [];
  private oscGains: GainNode[] = [];
  private noiseSource: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;
  private fmOsc: OscillatorNode | null = null;
  private fmGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private reverb: ConvolverNode | null = null;
  private reverbSendGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedbackGain: GainNode | null = null;
  private delaySendGain: GainNode | null = null;
  private saturator: WaveShaperNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private vca: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private userOutputGain: GainNode | null = null;
  private userOutputLevel = DEFAULT_MASTER_OUTPUT;
  private userOutputMuted = false;

  private readonly minFrequency = 110;
  private readonly maxFrequency = 880;
  private isRunning = false;

  private envelopeAttack = 0.22;
  private envelopeDecay = 0.18;
  private envelopeSustain = 0.88;
  private envelopeRelease = 1.1;
  private pulseTimer: ReturnType<typeof setTimeout> | null = null;
  private currentPresetIndex = 0;
  private heldMidi:number|null=null;
  private envelopeActive=false;
  private rhythmicMode=false;
  private activeEnvelopePeak=0;
  private sustainAt=0;
  private toneOverrides:TonePatch={};
  private detuneRatio = 1.01;

  private disposed=false;
  constructor(private readonly sharedContext?: AudioContext,private readonly destination?:AudioNode) {
    void this.init();
  }

  private async init() {
    this.audioCtx = this.sharedContext ?? new AudioContext();

    this.vca = this.audioCtx.createGain();
    this.vca.gain.value = 0;

    this.filter = this.audioCtx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 2000;
    this.filter.Q.value = 5;

    this.reverb = this.audioCtx.createConvolver();
    await this.createReverbImpulse();
    if(this.disposed||!this.audioCtx)return;
    this.reverbSendGain = this.audioCtx.createGain();
    this.reverbSendGain.gain.value = 0.15;

    this.delayNode = this.audioCtx.createDelay(1.2);
    this.delayNode.delayTime.value = 0.22;
    this.delayFeedbackGain = this.audioCtx.createGain();
    this.delayFeedbackGain.gain.value = 0.3;
    this.delaySendGain = this.audioCtx.createGain();
    this.delaySendGain.gain.value = 0.12;

    this.saturator = this.audioCtx.createWaveShaper();
    this.saturator.curve = this.makeDriveCurve(1.1);
    this.saturator.oversample = '2x';

    this.compressor = this.audioCtx.createDynamicsCompressor();
    this.compressor.threshold.value = -20;
    this.compressor.knee.value = 10;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.01;
    this.compressor.release.value = 0.2;

    this.masterGain = this.audioCtx.createGain();
    this.masterGain.gain.value = SynthEngine.PRESETS[this.currentPresetIndex]?.master ?? 0.4;

    // Independent, final user output fader: preset gain, dry signal and all FX tails pass through it.
    this.userOutputGain = this.audioCtx.createGain();
    this.userOutputGain.gain.value = this.userOutputMuted ? 0 : this.userOutputLevel;

    this.vca.connect(this.filter);

    this.filter.connect(this.saturator);
    this.saturator.connect(this.compressor);

    this.filter.connect(this.reverbSendGain);
    this.reverbSendGain.connect(this.reverb);
    this.reverb.connect(this.compressor);

    this.filter.connect(this.delaySendGain);
    this.delaySendGain.connect(this.delayNode);
    this.delayNode.connect(this.delayFeedbackGain);
    this.delayFeedbackGain.connect(this.delayNode);
    this.delayNode.connect(this.compressor);

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.userOutputGain);
    this.userOutputGain.connect(this.destination??this.audioCtx.destination);
  }

  private async createReverbImpulse() {
    if (!this.audioCtx || !this.reverb) return;

    const cached=this.sharedContext?SynthEngine.impulses.get(this.sharedContext):undefined;
    if(cached){this.reverb.buffer=cached;return;}
    const sampleRate = this.audioCtx.sampleRate;
    const length = sampleRate * 2;
    const impulse = this.audioCtx.createBuffer(2, length, sampleRate);

    for (let channel = 0; channel < 2; channel++) {
      const channelData = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        channelData[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 2);
      }
    }

    this.reverb.buffer = impulse;
    if(this.sharedContext)SynthEngine.impulses.set(this.sharedContext,impulse);
  }

  private makeDriveCurve(drive: number): Float32Array {
    const amount = Math.max(1, drive * 40);
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      const x = (i * 2) / (n - 1) - 1;
      curve[i] = Math.tanh(amount * x) / Math.tanh(amount);
    }
    return curve;
  }

  private createOscillators() {
    if (!this.audioCtx || !this.vca) return;

    const preset = SynthEngine.PRESETS[this.currentPresetIndex];

    const osc1 = this.audioCtx.createOscillator();
    osc1.type = preset.osc1Type;
    osc1.frequency.value = this.minFrequency;

    const osc2 = this.audioCtx.createOscillator();
    osc2.type = preset.osc2Type;
    osc2.frequency.value = this.minFrequency * preset.detuneRatio;

    const osc1Gain = this.audioCtx.createGain();
    osc1Gain.gain.value = preset.osc1Level;

    const osc2Gain = this.audioCtx.createGain();
    osc2Gain.gain.value = preset.osc2Level;

    osc1.connect(osc1Gain);
    osc2.connect(osc2Gain);
    osc1Gain.connect(this.vca);
    osc2Gain.connect(this.vca);

    if (preset.engine === 'noise' && preset.noiseLevel > 0) {
      const noiseBuffer = this.audioCtx.createBuffer(1, this.audioCtx.sampleRate * 2, this.audioCtx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      this.noiseSource = this.audioCtx.createBufferSource();
      this.noiseSource.buffer = noiseBuffer;
      this.noiseSource.loop = true;
      this.noiseGain = this.audioCtx.createGain();
      this.noiseGain.gain.value = preset.noiseLevel;
      this.noiseSource.connect(this.noiseGain);
      this.noiseGain.connect(this.vca);
      this.noiseSource.start();
    }

    if (preset.engine === 'fmish' && preset.fmAmount > 0) {
      this.fmOsc = this.audioCtx.createOscillator();
      this.fmOsc.type = 'sine';
      this.fmOsc.frequency.value = 42;
      this.fmGain = this.audioCtx.createGain();
      this.fmGain.gain.value = preset.fmAmount;
      this.fmOsc.connect(this.fmGain);
      this.fmGain.connect(osc1.frequency);
      this.fmGain.connect(osc2.frequency);
      this.fmOsc.start();
    }

    osc1.start();
    osc2.start();

    this.oscillators = [osc1, osc2];
    this.oscGains = [osc1Gain, osc2Gain];
    this.isRunning = true;
    this.applyPresetToNodes();
  }

  private stopOscillators() {
    this.oscillators.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Oscillator may already be stopped.
      }
    });
    if (this.noiseSource) {
      try {
        this.noiseSource.stop();
        this.noiseSource.disconnect();
      } catch {
        // no-op
      }
      this.noiseSource = null;
    }
    if (this.noiseGain) {
      this.noiseGain.disconnect();
      this.noiseGain = null;
    }
    if (this.fmOsc) {
      try {
        this.fmOsc.stop();
        this.fmOsc.disconnect();
      } catch {
        // no-op
      }
      this.fmOsc = null;
    }
    if (this.fmGain) {
      this.fmGain.disconnect();
      this.fmGain = null;
    }
    this.oscillators = [];
    this.oscGains = [];
    this.isRunning = false;
  }

  private clearPulseTimer() {
    if (this.pulseTimer) {
      clearTimeout(this.pulseTimer);
      this.pulseTimer = null;
    }
  }

  private applyAttackDecay(target: number) {
    if (!this.audioCtx || !this.vca) return;

    this.envelopeActive=true;
    const now = this.audioCtx.currentTime;
    const safeTarget = Math.min(Math.max(target, 0), 0.7);
    this.activeEnvelopePeak=safeTarget;this.sustainAt=now+this.envelopeAttack+this.envelopeDecay;
    const sustainTarget = safeTarget * this.envelopeSustain;

    this.vca.gain.cancelScheduledValues(now);
    this.vca.gain.setValueAtTime(this.vca.gain.value, now);
    this.vca.gain.linearRampToValueAtTime(safeTarget, now + this.envelopeAttack);
    this.vca.gain.linearRampToValueAtTime(sustainTarget, now + this.envelopeAttack + this.envelopeDecay);
  }

  public setAdsrFromYAxis(yNorm: number) {
    const y = Math.min(Math.max(yNorm, 0), 1);
    // Kaoss-like mapping:
    // Y down (0) -> ARP-like short envelope
    // Y up   (1) -> Legato-like long envelope
    this.envelopeAttack = 0.001 + y * 0.349;   // 1ms .. 350ms
    this.envelopeDecay = 0.04 + y * 0.24;      // 40ms .. 280ms
    this.envelopeSustain = 0.02 + y * 0.90;    // 0.02 .. 0.92
    this.envelopeRelease = 0.05 + y * 1.75;    // 50ms .. 1.8s
  }

  public getCurrentAdsr(): { attack: number; decay: number; sustain: number; release: number } {
    return {
      attack: this.envelopeAttack,
      decay: this.envelopeDecay,
      sustain: this.envelopeSustain,
      release: this.envelopeRelease,
    };
  }

  public start() {
    if (!this.audioCtx) return;

    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }

    if (!this.isRunning) {
      this.createOscillators();
    }
  }

  public stop() {
    this.clearPulseTimer();
    this.releaseNote();
  }

  private setRhythmicMode(active:boolean){
    if(this.rhythmicMode===active)return;this.rhythmicMode=active;
    const p=SynthEngine.PRESETS[this.currentPresetIndex];if(!p||!this.audioCtx)return;
    // Fixed-time echoes are not beats. Preserve the voice values, attenuate wet sends during rhythmic playing only.
    this.delaySendGain?.gain.setTargetAtTime(active?0:p.delaySend,this.audioCtx.currentTime,.025);
    this.reverbSendGain?.gain.setTargetAtTime(active?p.reverbSend*.2:p.reverbSend,this.audioCtx.currentTime,.025);
  }

  public releaseNote() {
    const wasRhythmic=this.rhythmicMode;this.setRhythmicMode(false);
    if (!this.audioCtx || !this.vca || !this.envelopeActive) return;
    this.envelopeActive=false;this.heldMidi=null;this.clearPulseTimer();

    const now = this.audioCtx.currentTime;
    this.vca.gain.cancelScheduledValues(now);
    this.vca.gain.setValueAtTime(this.vca.gain.value, now);
    this.vca.gain.linearRampToValueAtTime(0, now + (wasRhythmic?Math.min(.025,this.envelopeRelease):this.envelopeRelease));
  }

  public holdNoteFromMidi(midiNote: number, targetVolume = 0.45) {
    if (!this.audioCtx || !this.isRunning) return;

    this.setRhythmicMode(false);this.clearPulseTimer();
    if(this.heldMidi===midiNote&&this.envelopeActive)return;
    this.heldMidi=midiNote;
    this.setFrequencyFromMidi(midiNote);
    this.applyAttackDecay(targetVolume);
  }

  public triggerArpFromMidi(midiNote: number, targetVolume = 0.4, gateMs = 120) {
    if (!this.audioCtx || !this.isRunning) return;

    this.setRhythmicMode(false);this.clearPulseTimer();this.heldMidi=null;
    this.setFrequencyFromMidi(midiNote);
    this.applyAttackDecay(targetVolume);

    this.pulseTimer = setTimeout(() => {
      this.releaseNote();
      this.pulseTimer = null;
    }, Math.max(5, gateMs));
  }

  /** Schedule one clearly articulated ARP pulse in the audio clock; retain the preset ADSR for legato/preview. */
  public triggerRhythmicPulse(midiNote:number,targetVolume:number,gateMs:number,intervalMs:number){
    if(!this.audioCtx||!this.vca||!this.isRunning)return;
    this.clearPulseTimer();this.heldMidi=null;this.setRhythmicMode(true);this.setFrequencyFromMidi(midiNote);
    const now=this.audioCtx.currentTime,interval=Math.max(.008,intervalMs/1000),gate=Math.max(.002,Math.min(gateMs/1000,interval*.85));
    const reset=Math.min(.002,gate*.1),attack=Math.min(this.envelopeAttack,gate*.35,.08),decay=Math.min(this.envelopeDecay,gate*.45);
    const release=Math.min(this.envelopeRelease,.12,Math.max(.001,(interval-gate)*.85));
    const peak=Math.min(.7,Math.max(0,targetVolume)),sustain=peak*this.envelopeSustain,gain=this.vca.gain;
    this.envelopeActive=true;this.activeEnvelopePeak=peak;this.sustainAt=now+reset+attack+decay;
    gain.cancelScheduledValues(now);gain.setValueAtTime(gain.value,now);gain.linearRampToValueAtTime(0,now+reset);gain.linearRampToValueAtTime(peak,now+reset+attack);gain.linearRampToValueAtTime(sustain,this.sustainAt);gain.setValueAtTime(sustain,now+gate);gain.linearRampToValueAtTime(0,now+gate+release);
    this.pulseTimer=setTimeout(()=>{this.envelopeActive=false;this.pulseTimer=null},(gate+release)*1000);
  }

  public setFrequency(normalizedY: number) {
    if (!this.audioCtx || !this.isRunning) return;

    const clampedY = Math.min(Math.max(normalizedY, 0), 1);
    const frequency = this.minFrequency + clampedY * (this.maxFrequency - this.minFrequency);

    if (this.oscillators[0]) {
      this.oscillators[0].frequency.setTargetAtTime(frequency, this.audioCtx.currentTime, 0.02);
    }
    if (this.oscillators[1]) {
      this.oscillators[1].frequency.setTargetAtTime(frequency * this.detuneRatio, this.audioCtx.currentTime, 0.02);
    }
  }

  public setFrequencyFromMidi(midiNote: number) {
    if (!this.audioCtx || !this.isRunning) return;

    const frequency = 440 * Math.pow(2, (midiNote - 69) / 12);

    if (this.oscillators[0]) {
      this.oscillators[0].frequency.setTargetAtTime(frequency, this.audioCtx.currentTime, 0.02);
    }
    if (this.oscillators[1]) {
      this.oscillators[1].frequency.setTargetAtTime(frequency * this.detuneRatio, this.audioCtx.currentTime, 0.02);
    }
  }

  /** User-controlled internal output, independent of the per-note envelope and preset master. */
  public setMasterOutput(level: number, muted = this.userOutputMuted) {
    if (Number.isFinite(level)) this.userOutputLevel = Math.min(1, Math.max(0, level));
    this.userOutputMuted = muted;
    if (!this.audioCtx || !this.userOutputGain) return;
    const gain = this.userOutputGain.gain;
    const now = this.audioCtx.currentTime;
    const target = muted ? 0 : this.userOutputLevel;
    // Hold the instantaneous gain while moving the slider; a linear ramp reaches exact zero.
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(now);
    else { const current = gain.value; gain.cancelScheduledValues(now); gain.setValueAtTime(current, now); }
    gain.linearRampToValueAtTime(target, now + MASTER_RAMP_SECONDS);
  }

  public setVolume(normalizedVolume: number) {
    if (!this.audioCtx || !this.vca) return;

    this.envelopeActive=normalizedVolume>0;
    const volume = Math.min(Math.max(normalizedVolume, 0), 1) * 0.5;
    this.activeEnvelopePeak=volume;this.sustainAt=this.audioCtx.currentTime;
    this.vca.gain.setTargetAtTime(volume, this.audioCtx.currentTime, 0.02);
  }

  public setToneParameters(patch:TonePatch,values:ToneValues){
    this.toneOverrides={...this.toneOverrides,...patch};
    if(Object.keys(patch).some(k=>['attack','decay','sustain','release'].includes(k))){
      const env=internalEnvelope(values),oldSustain=this.envelopeSustain;
      this.envelopeAttack=env.attack;this.envelopeDecay=env.decay;this.envelopeSustain=env.sustain;this.envelopeRelease=env.release;
      if(patch.sustain!==undefined&&Math.abs(oldSustain-env.sustain)>.001&&this.envelopeActive&&!this.rhythmicMode&&this.audioCtx&&this.vca){
        const now=this.audioCtx.currentTime,gain=this.vca.gain,target=this.activeEnvelopePeak*env.sustain;
        if(now<this.sustainAt){gain.cancelScheduledValues(this.sustainAt);gain.linearRampToValueAtTime(target,this.sustainAt);}
        else {gain.cancelScheduledValues(now);gain.setTargetAtTime(target,now,.04);}
      }
    }
    if(patch.gain!==undefined&&this.masterGain&&this.audioCtx)this.masterGain.gain.setTargetAtTime(Math.min(.75,patch.gain),this.audioCtx.currentTime,.04);
    if(patch.cutoff!==undefined)this.setFilterCutoff(patch.cutoff);
    if(patch.resonance!==undefined&&this.filter&&this.audioCtx)this.filter.Q.setTargetAtTime(.1+Math.min(.85,patch.resonance)*12,this.audioCtx.currentTime,.04);
  }
  public setFilterCutoff(value: number) {
    if (this.filter && this.audioCtx) {
      const cutoff = 200 + value * 8000;
      this.filter.frequency.setTargetAtTime(cutoff, this.audioCtx.currentTime, 0.02);
    }
  }

  public triggerNote(frequency = 440) {
    if (!this.audioCtx) return;

    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }

    this.start();

    if (this.oscillators[0]) {
      this.oscillators[0].frequency.setValueAtTime(frequency, this.audioCtx.currentTime);
    }
    if (this.oscillators[1]) {
      this.oscillators[1].frequency.setValueAtTime(frequency * 1.01, this.audioCtx.currentTime);
    }

    this.envelopeAttack = 0.18;
    this.envelopeDecay = 0.14;
    this.envelopeSustain = 0.74;
    this.envelopeRelease = 0.9;
    this.applyAttackDecay(0.45);
    this.clearPulseTimer();
    this.pulseTimer = setTimeout(() => {
      this.releaseNote();
      this.pulseTimer = null;
    }, 900);
  }

  public dispose() {
    this.disposed=true;
    this.clearPulseTimer();
    this.stopOscillators();
    if (this.audioCtx) {
      // Track nodes are independent; only the owning app closes a shared context.
      if(this.sharedContext){for(const node of [this.vca,this.filter,this.saturator,this.compressor,this.reverb,this.reverbSendGain,this.delayNode,this.delayFeedbackGain,this.delaySendGain,this.masterGain,this.userOutputGain])node?.disconnect();}
      else void this.audioCtx.close();
      this.audioCtx=null;
    }
  }

  public getToneDefaults(index=this.currentPresetIndex):ToneValues {const p=SynthEngine.PRESETS[index];return {...INTERNAL_DEFAULTS,cutoff:p?clamp01((p.filterHz-200)/8000):INTERNAL_DEFAULTS.cutoff,resonance:p?clamp01((p.filterQ-.1)/12):INTERNAL_DEFAULTS.resonance,gain:p?clamp01(p.master):INTERNAL_DEFAULTS.gain};}

  public getPresetNames(): string[] {
    return SynthEngine.PRESETS.map((p) => p.name);
  }

  public getCurrentPresetIndex(): number {
    return this.currentPresetIndex;
  }

  public getCurrentPresetName(): string {
    return SynthEngine.PRESETS[this.currentPresetIndex]?.name || 'Unknown';
  }

  public setPresetByIndex(index: number): number {
    const total = SynthEngine.PRESETS.length;
    if (total === 0) return 0;
    const next = ((index % total) + total) % total;
    this.releaseNote();this.currentPresetIndex = next;this.toneOverrides={};
    if (this.isRunning) {
      this.stopOscillators();
      this.createOscillators();
    } else {
      this.applyPresetToNodes();
    }
    return next;
  }

  public shiftPreset(delta: number): number {
    return this.setPresetByIndex(this.currentPresetIndex + delta);
  }

  private applyPresetToNodes() {
    const preset = SynthEngine.PRESETS[this.currentPresetIndex];
    if (!preset) return;

    this.detuneRatio = preset.detuneRatio;

    if (this.oscillators[0]) this.oscillators[0].type = preset.osc1Type;
    if (this.oscillators[1]) this.oscillators[1].type = preset.osc2Type;
    if (this.oscGains[0]) this.oscGains[0].gain.value = preset.osc1Level;
    if (this.oscGains[1]) this.oscGains[1].gain.value = preset.osc2Level;
    if (this.noiseGain) this.noiseGain.gain.value = preset.noiseLevel;
    if (this.fmGain) this.fmGain.gain.value = preset.fmAmount;

    if (this.filter) {
      this.filter.frequency.setTargetAtTime(
        this.toneOverrides.cutoff===undefined?preset.filterHz:200+8000*this.toneOverrides.cutoff,
        this.audioCtx?.currentTime ?? 0,
        0.04
      );
      this.filter.Q.setTargetAtTime(
        this.toneOverrides.resonance===undefined?preset.filterQ:.1+Math.min(.85,this.toneOverrides.resonance)*12,
        this.audioCtx?.currentTime ?? 0,
        0.04
      );
    }
    if (this.reverbSendGain && this.audioCtx) {
      this.reverbSendGain.gain.setTargetAtTime(preset.reverbSend, this.audioCtx.currentTime, 0.08);
    }
    if (this.delaySendGain && this.audioCtx) {
      this.delaySendGain.gain.setTargetAtTime(preset.delaySend, this.audioCtx.currentTime, 0.08);
    }
    if (this.delayNode && this.audioCtx) {
      this.delayNode.delayTime.setTargetAtTime(preset.delayTimeSec, this.audioCtx.currentTime, 0.08);
    }
    if (this.delayFeedbackGain && this.audioCtx) {
      this.delayFeedbackGain.gain.setTargetAtTime(preset.delayFeedback, this.audioCtx.currentTime, 0.08);
    }
    if (this.saturator) {
      this.saturator.curve = this.makeDriveCurve(preset.saturationDrive);
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.toneOverrides.gain===undefined?preset.master:Math.min(.75,this.toneOverrides.gain),
        this.audioCtx?.currentTime ?? 0,
        0.08
      );
    }
  }
}
