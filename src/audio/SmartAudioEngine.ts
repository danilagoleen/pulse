import { getKeyFromChromagram, NOTE_NAMES } from '../music/theory';
import { CircularAudioBuffer } from './CircularAudioBuffer';
import { buildSpectralScaleFeatures, SpectralScaleFeatures } from '../music/SpectralScaleFeatures';

export interface AudioEngineCallbacks {
  onBPM?: (bpm: number, beatPhase: number, confidence: number) => void;
  onKey?: (note: string, key: string, allNotes: string[], score: number) => void;
}

export class SmartAudioEngine {
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private microphone: MediaStreamAudioSourceNode | null = null;
  private inputGain: GainNode | null = null;
  private stream: MediaStream | null = null;
  private buffer: CircularAudioBuffer | null = null;
  private isRunning: boolean = false;
  private callbacks: AudioEngineCallbacks = {};
  
  private chromagram: number[] = new Array(12).fill(0);
  private stableKey: string = '8B';
  private frameCount: number = 0;
  private readonly STABLE_FRAMES = 3;
  private readonly MIN_FREQ = 60;
  private readonly MAX_FREQ = 2000;
  private readonly BASE_RMS_THRESHOLD = 0.002;
  private rmsThreshold = 0.002;
  private readonly CHROMA_SMOOTHING = 0.95;
  private readonly BUFFER_SECONDS = 10;
  
  private readonly MIN_BPM = 60;
  private readonly MAX_BPM = 180;
  private readonly HISTORY_SIZE = 50;
  private onsetTimes: number[] = [];
  private bpmHistory: number[] = [];
  private bpmLockCandidate: number | null = null;
  private bpmLockHits = 0;
  public lastBPM: number = 120;
  public _confidence: number = 0;
  private readonly BASE_ENERGY_THRESHOLD = 0.008;
  private energyThreshold = 0.008;
  private readonly ONSET_COOLDOWN = 180;
  private previousEnergy: number = 0;
  private onsetStrength = 0;

  private keyHistory: string[] = [];
  private readonly KEY_HISTORY_SIZE = 5;
  private lastEmittedAt: number = 0;
  private readonly MIN_KEY_EMIT_INTERVAL_MS = 420;
  private micSensitivity = 0.5;

  public async start(callbacks: AudioEngineCallbacks): Promise<void> {
    if (this.isRunning) return;

    this.callbacks = callbacks;

    try {
      console.log("[SmartAudioEngine] Requesting microphone...");
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      console.log("[SmartAudioEngine] Microphone obtained");

      this.audioContext = new AudioContext();
      
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }
      
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 4096;
      this.analyser.smoothingTimeConstant = 0.6;
      
      this.microphone = this.audioContext.createMediaStreamSource(this.stream);
      this.inputGain = this.audioContext.createGain();
      this.inputGain.gain.value = 1;
      this.microphone.connect(this.inputGain);
      this.inputGain.connect(this.analyser);
      
      this.buffer = new CircularAudioBuffer(this.BUFFER_SECONDS, this.audioContext.sampleRate);
      
      this.isRunning = true;
      this.stableKey = '8B';
      this.frameCount = 0;
      this.chromagram = new Array(12).fill(0);
      this.onsetTimes = [];
      this.bpmHistory = [];
      this.bpmLockCandidate = null;
      this.bpmLockHits = 0;
      this.lastBPM = 120;
      this._confidence = 0;
      this.previousEnergy = 0;
      this.onsetStrength = 0;
      this.keyHistory = [];
      this.lastEmittedAt = 0;
      this.applySensitivity();
      
      console.log("[SmartAudioEngine] Starting unified loop...");
      this.detectLoop();
    } catch (error) {
      console.error("[SmartAudioEngine] Error:", error);
    }
  }

  public stop(): void {
    this.isRunning = false;
    
    if (this.buffer) {
      this.buffer.clear();
      this.buffer = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    console.log("[SmartAudioEngine] Stopped");
  }

  private detectLoop(): void {
    if (!this.isRunning || !this.analyser || !this.buffer) return;

    const bufferLength = this.analyser.frequencyBinCount;
    const timeData = new Float32Array(bufferLength);
    this.analyser.getFloatTimeDomainData(timeData);
    
    this.buffer.pushArray(timeData);

    const rms = this.calculateRMS(timeData);
    const energy = this.calculateEnergy(timeData);
    const now = performance.now();
    
    const hasRisingEdge = energy > this.previousEnergy * 1.12;
    this.onsetStrength = this.energyThreshold > 1e-6
      ? Math.max(0, Math.min(1, (energy - this.energyThreshold) / (this.energyThreshold * 3)))
      : 0;
    if (energy > this.energyThreshold && hasRisingEdge) {
      const timeSinceLastOnset = now - (this.onsetTimes[this.onsetTimes.length - 1] || 0);
      
      if (timeSinceLastOnset > this.ONSET_COOLDOWN) {
        this.onsetTimes.push(now);
        
        if (this.onsetTimes.length > this.HISTORY_SIZE) {
          this.onsetTimes.shift();
        }
        
        if (this.onsetTimes.length >= 4) {
          const { bpm, confidence } = this.calculateBPM();
          const stabilizedBpm = this.stabilizeBpm(bpm, confidence);
          const lockedBpm = this.updateBpmLock(stabilizedBpm, confidence);
          this.lastBPM = lockedBpm;
          this._confidence = confidence;
          
          const beatPhase = this.getBeatPhase(now, lockedBpm);
          
          if (this.callbacks.onBPM) {
            this.callbacks.onBPM(lockedBpm, beatPhase, confidence);
          }
        }
      }
    }
    this.previousEnergy = energy;
    
    if (rms > this.rmsThreshold) {
      this.updateChromagram();
      
      const { key, score } = getKeyFromChromagram(this.chromagram);
      const activeNotes = this.getActiveNotes();

      if (key === this.stableKey) {
        this.frameCount++;
      } else {
        this.frameCount = 0;
        this.stableKey = key;
      }

      this.keyHistory.push(key);
      if (this.keyHistory.length > this.KEY_HISTORY_SIZE) {
        this.keyHistory.shift();
      }

      const confirmedKey = this.getMostFrequentKey();
      
      if (this.frameCount >= this.STABLE_FRAMES && score > 15 && confirmedKey) {
        const dominantNote = this.getDominantNote();

        const nowMs = performance.now();
        const emitIntervalPassed = nowMs - this.lastEmittedAt >= this.MIN_KEY_EMIT_INTERVAL_MS;

        if (this.callbacks.onKey && emitIntervalPassed) {
          this.callbacks.onKey(dominantNote, confirmedKey, activeNotes, Math.round(score / 10));
          this.lastEmittedAt = nowMs;
          this.frameCount = 0;
        }
      }
    }

    if (this.isRunning) {
      setTimeout(() => this.detectLoop(), 20);
    }
  }

  private updateChromagram(): void {
    if (!this.analyser) return;

    const bufferLength = this.analyser.frequencyBinCount;
    const frequencyData = new Uint8Array(bufferLength);
    this.analyser.getByteFrequencyData(frequencyData);

    const sampleRate = this.audioContext?.sampleRate || 44100;
    const binSize = sampleRate / this.analyser.fftSize;
    
    const newChroma = new Array(12).fill(0);
    
    for (let bin = 0; bin < bufferLength; bin++) {
      const freq = bin * binSize;
      
      if (freq < this.MIN_FREQ || freq > this.MAX_FREQ) continue;
      if (frequencyData[bin] < 50) continue;
      
      const midi = 12 * Math.log2(freq / 440) + 69;
      const noteNum = Math.round(midi) % 12;
      const amplitude = frequencyData[bin] / 255;
      
      newChroma[noteNum] += amplitude;
      
      const harmonic1 = Math.round(12 * Math.log2(freq * 2 / 440) + 69) % 12;
      newChroma[harmonic1] += amplitude * 0.5;
      
      const harmonic2 = Math.round(12 * Math.log2(freq * 3 / 440) + 69) % 12;
      newChroma[harmonic2] += amplitude * 0.25;

      const harmonic4 = Math.round(12 * Math.log2(freq * 4 / 440) + 69) % 12;
      newChroma[harmonic4] += amplitude * 0.15;

      const harmonic5 = Math.round(12 * Math.log2(freq * 5 / 440) + 69) % 12;
      newChroma[harmonic5] += amplitude * 0.1;
    }
    
    for (let i = 0; i < 12; i++) {
      this.chromagram[i] = this.chromagram[i] * this.CHROMA_SMOOTHING + newChroma[i] * (1 - this.CHROMA_SMOOTHING);
    }
  }

  private getActiveNotes(): string[] {
    const notes: string[] = [];
    const threshold = Math.max(...this.chromagram) * 0.5;
    const maxNotes = 5;
    
    for (let i = 0; i < 12; i++) {
      if (this.chromagram[i] > threshold) {
        notes.push(NOTE_NAMES[i]);
      }
    }
    
    // Limit to top N notes by amplitude
    if (notes.length > maxNotes) {
      const noteAmplitudes = notes.map(n => ({
        note: n,
        amp: this.chromagram[NOTE_NAMES.indexOf(n)]
      }));
      noteAmplitudes.sort((a, b) => b.amp - a.amp);
      return noteAmplitudes.slice(0, maxNotes).map(n => n.note);
    }
    
    return notes;
  }

  private getDominantNote(): string {
    let maxIndex = 0;
    let maxValue = 0;
    
    for (let i = 0; i < 12; i++) {
      if (this.chromagram[i] > maxValue) {
        maxValue = this.chromagram[i];
        maxIndex = i;
      }
    }
    
    return NOTE_NAMES[maxIndex];
  }

  private calculateRMS(buffer: Float32Array): number {
    let sum = 0;
    for (let i = 0; i < buffer.length; i++) {
      sum += buffer[i] * buffer[i];
    }
    return Math.sqrt(sum / buffer.length);
  }

  private calculateEnergy(buffer: Float32Array): number {
    return this.calculateRMS(buffer);
  }

  private calculateBPM(): { bpm: number; confidence: number } {
    if (this.onsetTimes.length < 4) {
      return { bpm: 120, confidence: 0 };
    }

    const intervals: number[] = [];
    for (let i = 1; i < this.onsetTimes.length; i++) {
      intervals.push(this.onsetTimes[i] - this.onsetTimes[i - 1]);
    }

    const histogram = new Map<number, number>();
    for (const interval of intervals) {
      if (interval < 120 || interval > 2000) continue;
      for (const ratio of [0.5, 1, 2]) {
        const normalizedInterval = interval * ratio;
        let candidate = 60000 / normalizedInterval;
        while (candidate < this.MIN_BPM) candidate *= 2;
        while (candidate > this.MAX_BPM) candidate /= 2;
        const bin = Math.round(candidate);
        histogram.set(bin, (histogram.get(bin) || 0) + 1);
      }
    }

    if (histogram.size === 0) {
      return { bpm: this.lastBPM || 120, confidence: 0 };
    }

    let bestBpm = this.lastBPM || 120;
    let bestVotes = -1;
    for (const [bpmBin, votes] of histogram.entries()) {
      if (votes > bestVotes) {
        bestVotes = votes;
        bestBpm = bpmBin;
      }
    }

    const totalVotes = Array.from(histogram.values()).reduce((sum, v) => sum + v, 0);
    const confidence = Math.min(1, Math.max(0, bestVotes / Math.max(totalVotes, 1)));

    return { bpm: Math.round(bestBpm), confidence };
  }

  private stabilizeBpm(candidateBpm: number, confidence: number): number {
    const clampedCandidate = Math.min(this.MAX_BPM, Math.max(this.MIN_BPM, Math.round(candidateBpm)));

    this.bpmHistory.push(clampedCandidate);
    if (this.bpmHistory.length > 16) this.bpmHistory.shift();
    const sorted = [...this.bpmHistory].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? clampedCandidate;

    const deltaToMedian = Math.abs(clampedCandidate - median);
    const deltaToLast = Math.abs(clampedCandidate - this.lastBPM);
    const jumpGuard = confidence < 0.65 ? 8 : 14;
    let guarded = clampedCandidate;

    if (deltaToLast > jumpGuard && deltaToMedian > jumpGuard) {
      guarded = this.lastBPM;
    } else if (deltaToLast > 5) {
      guarded = this.lastBPM + Math.sign(clampedCandidate - this.lastBPM) * (confidence > 0.55 ? 4 : 2);
    }

    const alpha = confidence > 0.72 ? 0.34 : confidence > 0.5 ? 0.22 : 0.12;
    const smoothed = Math.round(this.lastBPM + (guarded - this.lastBPM) * alpha);
    return Math.min(this.MAX_BPM, Math.max(this.MIN_BPM, smoothed));
  }

  private updateBpmLock(candidate: number, confidence: number): number {
    const delta = Math.abs(candidate - this.lastBPM);
    const requiredHits = delta <= 4 ? 1 : delta <= 8 ? 2 : confidence >= 0.72 ? 3 : 4;

    if (this.bpmLockCandidate === null || Math.abs(this.bpmLockCandidate - candidate) > 2) {
      this.bpmLockCandidate = candidate;
      this.bpmLockHits = 1;
      return this.lastBPM;
    }

    this.bpmLockHits += 1;
    if (this.bpmLockHits < requiredHits) {
      return this.lastBPM;
    }

    this.bpmLockCandidate = candidate;
    this.bpmLockHits = 0;
    return candidate;
  }

  private getBeatPhase(currentTime: number, bpm: number): number {
    if (this.onsetTimes.length < 2) return 0;
    
    const msPerBeat = 60000 / bpm;
    const lastOnset = this.onsetTimes[this.onsetTimes.length - 1];
    const timeSinceLastOnset = currentTime - lastOnset;
    
    return (timeSinceLastOnset % msPerBeat) / msPerBeat;
  }

  private getMostFrequentKey(): string | null {
    if (this.keyHistory.length < 3) return this.keyHistory[this.keyHistory.length - 1] || null;
    
    const counts: Record<string, number> = {};
    for (const key of this.keyHistory) {
      counts[key] = (counts[key] || 0) + 1;
    }
    
    let maxCount = 0;
    let mostFrequent = this.keyHistory[0];
    for (const [key, count] of Object.entries(counts)) {
      if (count > maxCount) {
        maxCount = count;
        mostFrequent = key;
      }
    }
    
    return mostFrequent;
  }

  public isActive(): boolean {
    return this.isRunning;
  }

  public setSensitivity(value: number): void {
    this.micSensitivity = Math.min(Math.max(value, 0), 1);
    this.applySensitivity();
  }

  public getSpectralScaleFeatures(nowMs = performance.now()): SpectralScaleFeatures {
    return buildSpectralScaleFeatures({
      ts: nowMs,
      bpmLocked: this.lastBPM || 120,
      bpmHistory: this.bpmHistory.slice(-16),
      chroma12: this.chromagram,
      onsetStrength: this.onsetStrength,
      onsetTimesMs: this.onsetTimes.slice(-32),
    });
  }

  private applySensitivity(): void {
    const s = this.micSensitivity;
    const thresholdScale = 1.35 - s * 1.0; // 1.35..0.35
    this.rmsThreshold = this.BASE_RMS_THRESHOLD * thresholdScale;
    this.energyThreshold = this.BASE_ENERGY_THRESHOLD * thresholdScale;
    if (this.inputGain && this.audioContext) {
      this.inputGain.gain.setTargetAtTime(0.8 + s * 1.6, this.audioContext.currentTime, 0.05);
    }
  }
}
