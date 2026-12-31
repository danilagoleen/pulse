import { clampManualBpm } from "../music/BpmLockPolicy";

export type ArpPattern =
  | 'up'
  | 'down'
  | 'upDown'
  | 'downUp'
  | 'random'
  | 'randomOnce'
  | 'randomWalk'
  | 'ordered'
  | 'chord';

export type ArpRate = '4n'|'8n'|'16n'|'32n';
type ArpStepCallback = (midiNote: number, gateMs: number, intervalMs: number) => void;

export class Arpeggiator {
  private timer:ReturnType<typeof setTimeout>|undefined;
  private running=false;
  private nextAt=0;
  private lastGap=0;
  private _isReady = false;
  private notes: number[] = [];
  private notePool: number[] = [];
  private pattern: ArpPattern = 'up';
  private bpm = 120;
  private baseNote: number | null = null;
  private rate: ArpRate = '16n';
  private stepCallback?: ArpStepCallback;

  private cursor = 0;
  private direction = 1;
  private randomWalkIndex = 0;
  private randomOnceOrder: number[] = [];
  private randomOnceCursor = 0;
  private pulseNote: number | null = null;
  private gateRatio = 0.62;
  private swing = 0.5;
  private stepCounter = 0;

  async initialize() {this._isReady=true;}

  setNotes(notes: number[]) {
    this.notes = [...notes].sort((a, b) => a - b);
    this.rebuildNotePool();
    this.resetCursor();
  }

  setBaseNote(note: number) {
    this.baseNote = note;
    this.rebuildNotePool();
    this.resetCursor();
  }

  setPattern(p: ArpPattern) {
    if(this.pattern===p)return;
    this.pattern = p;
    this.resetCursor();
  }

  setPulseNote(note: number | null) {
    if((this.pulseNote===null)!==(note===null))this.resetCursor();
    this.pulseNote = note;
  }

  /** Update only when the selected pitch group changes, not on every camera frame. */
  setPerformancePool(notes:number[]) {
    const next=[...new Set(notes)].sort((a,b)=>a-b);
    if(next.length===this.notePool.length&&next.every((n,i)=>n===this.notePool[i]))return;
    this.notes=next;this.notePool=next;this.resetCursor();
  }

  setRate(rate:ArpRate) {
    if(this.rate===rate)return;
    this.rate=rate;this.reschedule();
  }

  setNoteCallback(callback: ArpStepCallback) {
    this.stepCallback = callback;
  }

  setBpm(bpm:number,_immediate=false){const next=clampManualBpm(bpm);if(next===this.bpm)return;this.bpm=next;this.reschedule();}

  setFilterCutoff(_cutoff: number) {
    // Kept for API compatibility with previous versions.
  }

  setOutputLevel(_level: number) {
    // Kept for API compatibility with previous versions.
  }

  setDiffusion(intensity: number) {
    const t = Math.min(Math.max(intensity, 0), 1);
    const nextRate: '8n' | '16n' | '32n' = t < 0.33 ? '8n' : t < 0.66 ? '16n' : '32n';
    this.setRate(nextRate);
  }

  setGroove(gateRatio: number, swing: number) {
    this.gateRatio = Math.min(Math.max(gateRatio, 0.2), 0.95);
    this.swing = Math.min(Math.max(swing, 0.5), 0.75);

  }

  // Only one future step is queued. Audio callbacks already deliver notes immediately;
  // the old Tone worker accumulated BPM automation events at camera-frame rate.
  async start(){if(this.running)return;this._isReady=true;this.running=true;this.stepCounter=0;this.nextAt=performance.now();this.schedule();}
  private gap(){return this.getStepDurationMs()*(this.stepCounter%2===0?2*this.swing:2*(1-this.swing));}
  private schedule(){if(this.timer!==undefined)clearTimeout(this.timer);if(!this.running)return;this.timer=setTimeout(()=>this.tick(),Math.max(0,this.nextAt-performance.now()));}
  private tick(){this.timer=undefined;if(!this.running)return;const now=performance.now(),gap=this.gap();const pool=this.notePool.length?this.notePool:this.notes;
    if((pool.length||this.pulseNote!==null)&&this.stepCallback){const midiNote=this.pulseNote??pool[this.nextIndex(pool.length)];const gateMs=Math.max(5,Math.min(gap*.98,this.getStepDurationMs()*this.gateRatio));this.stepCallback(midiNote,gateMs,gap);}
    if(!this.running)return;this.stepCounter++;this.lastGap=gap;this.nextAt+=gap;if(this.nextAt<=now)this.nextAt=now+gap;this.schedule();
  }
  private reschedule(){if(!this.running||!this.lastGap)return;const now=performance.now(),fraction=Math.max(0,Math.min(1,(this.nextAt-now)/this.lastGap));this.lastGap=this.gap();this.nextAt=now+fraction*this.lastGap;this.schedule();}
  stop(){this.running=false;if(this.timer!==undefined)clearTimeout(this.timer);this.timer=undefined;this.stepCounter=0;this.lastGap=0;}

  isReadyCheck(): boolean {
    return this._isReady;
  }

  isReady(): boolean {
    return this._isReady;
  }

  dispose(): void {
    this.stop();
  }

  private rebuildNotePool() {
    if (this.notes.length === 0) {
      this.notePool = [];
      return;
    }

    if (this.baseNote == null) {
      this.notePool = this.notes.slice(0, 7);
      return;
    }

    const aroundBase = this.notes
      .filter((note) => Math.abs(note - this.baseNote!) <= 12)
      .sort((a, b) => a - b);

    if (aroundBase.length >= 3) {
      this.notePool = aroundBase;
      return;
    }

    const nearest = [...this.notes]
      .sort((a, b) => Math.abs(a - this.baseNote!) - Math.abs(b - this.baseNote!))
      .slice(0, 5)
      .sort((a, b) => a - b);

    this.notePool = nearest;
  }

  private resetCursor() {
    this.cursor = 0;
    this.direction = 1;
    this.randomWalkIndex = -1;
    this.randomOnceOrder = [];
    this.randomOnceCursor = 0;
  }

  private nextIndex(length: number): number {
    if (length <= 1) return 0;

    if (this.pattern === 'chord') {
      return 0;
    }

    if (this.pattern === 'random') {
      return Math.floor(Math.random() * length);
    }

    if (this.pattern === 'randomWalk') {
      if (this.randomWalkIndex < 0) {
        this.randomWalkIndex = Math.floor(Math.random() * length);
      } else {
        const step = Math.random() < 0.5 ? -1 : 1;
        this.randomWalkIndex = Math.min(length - 1, Math.max(0, this.randomWalkIndex + step));
      }
      return this.randomWalkIndex;
    }

    if (this.pattern === 'randomOnce') {
      if (this.randomOnceOrder.length !== length || this.randomOnceCursor >= length) {
        this.randomOnceOrder = Array.from({ length }, (_, idx) => idx);
        for (let i = this.randomOnceOrder.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          [this.randomOnceOrder[i], this.randomOnceOrder[j]] = [this.randomOnceOrder[j], this.randomOnceOrder[i]];
        }
        this.randomOnceCursor = 0;
      }
      const idx = this.randomOnceOrder[this.randomOnceCursor];
      this.randomOnceCursor += 1;
      return idx;
    }

    if (this.pattern === 'ordered') {
      const idx = this.cursor % length;
      this.cursor = (this.cursor + 1) % length;
      return idx;
    }

    if (this.pattern === 'up') {
      const idx = this.cursor % length;
      this.cursor = (this.cursor + 1) % length;
      return idx;
    }

    if (this.pattern === 'down') {
      const idx = (length - 1 - (this.cursor % length) + length) % length;
      this.cursor = (this.cursor + 1) % length;
      return idx;
    }

    if (this.pattern === 'downUp') {
      const idx = length - 1 - this.cursor;
      this.advanceBounce(length);
      return idx;
    }

    const idx = this.cursor;
    this.advanceBounce(length);
    return idx;
  }

  private advanceBounce(length:number) {
    this.cursor += this.direction;

    if (this.cursor >= length) {
      this.cursor = Math.max(0, length - 2);
      this.direction = -1;
    } else if (this.cursor < 0) {
      this.cursor = Math.min(length - 1, 1);
      this.direction = 1;
    }

  }

  private getStepDurationMs(): number {
    const beatMs = 60000 / Math.max(this.bpm, 1);
    if (this.rate === '4n') return beatMs;
    if (this.rate === '8n') return beatMs / 2;
    if (this.rate === '32n') return beatMs / 8;
    return beatMs / 4;
  }
}
