import {invoke} from '@tauri-apps/api/core';
import {internalEnvelope,INTERNAL_DEFAULTS,clamp01,type TonePatch,type ToneValues} from './ToneControls';
import presets from './native-internal-presets.json';
export function nativeInternalPreset(i:number){return ((Math.trunc(i)%presets.length)+presets.length)%presets.length;}
export function nativeInternalDefaults(i:number):ToneValues{const p=presets[i];return {...INTERNAL_DEFAULTS,cutoff:p?clamp01((p.filterHz-200)/8000):INTERNAL_DEFAULTS.cutoff,resonance:p?clamp01((p.filterQ-.1)/12):INTERNAL_DEFAULTS.resonance,gain:p?clamp01(p.master):INTERNAL_DEFAULTS.gain}}
export class NativeInternalLayer {
  private index=0;private values:ToneValues={...INTERNAL_DEFAULTS};private held:number|null=null;private sounding=false;
  private level=-1;private muted=true;private lastPan=NaN;private freq=69;private queue=Promise.resolve();private disposed=false;
  private tonePending:ToneValues|null=null;private toneQueued=false;
  constructor(private readonly track:number,private readonly enabled:boolean,private readonly onError:(message:string)=>void){}
  private send(op:string,params:Record<string,unknown>={}){
    if(!this.enabled||this.disposed)return Promise.resolve();
    this.queue=this.queue.then(()=>invoke('pulse_internal_action',{track:this.track,command:{op,...params}})).then(()=>{},e=>{this.onError(String(e))});
    return this.queue;
  }
  getPresetNames(){return presets.map(x=>x.name)}
  getCurrentPresetIndex(){return this.index}
  getCurrentPresetName(){return presets[this.index]?.name??'Unknown'}
  getToneDefaults(i=this.index):ToneValues{return nativeInternalDefaults(i)}
  setPresetByIndex(i:number){const next=nativeInternalPreset(i);this.index=next;this.held=null;this.sounding=false;this.values=this.getToneDefaults(next);void this.send('internal_preset',{index:next});return next}
  adoptPrepared(i:number,values:ToneValues){this.index=i;this.values={...values};this.held=null;this.sounding=false;}
  shiftPreset(delta:number){return this.setPresetByIndex(this.index+delta)}
  start(){}
  async ready(){let q:Promise<void>;do{q=this.queue;await q;await Promise.resolve()}while(q!==this.queue||this.toneQueued||this.tonePending)}
  stop(){this.releaseNote()}
  releaseNote(){if(!this.sounding&&!this.held)return;this.sounding=false;this.held=null;void this.send('internal_off')}
  holdNoteFromMidi(note:number,volume=.45){if(!this.enabled||this.held===note&&this.sounding)return;this.held=note;this.sounding=true;this.freq=note;void this.send('internal_note',{note,volume})}
  triggerRhythmicPulse(note:number,volume:number,gateMs:number,intervalMs:number){this.held=null;this.sounding=true;void this.send('internal_pulse',{note,volume,gate:gateMs/1000,interval:intervalMs/1000})}
  triggerArpFromMidi(note:number,volume=.4,gateMs=120){this.triggerRhythmicPulse(note,volume,gateMs,Math.max(gateMs*1.5,10))}
  setFrequencyFromMidi(note:number){this.freq=note;if(this.sounding)this.holdNoteFromMidi(note,.38)}
  setVolume(volume:number){if(volume<=0)this.releaseNote();else this.holdNoteFromMidi(this.freq,volume*.5)}
  triggerNote(frequency=440){this.holdNoteFromMidi(Math.round(69+12*Math.log2(frequency/440)),.4)}
  getCurrentAdsr(){return internalEnvelope(this.values)}
  setFilterCutoff(v:number){this.setToneParameters({cutoff:v},{...this.values,cutoff:v})}
  setToneParameters(patch:TonePatch,values:ToneValues){
    if(!this.enabled)return;const old=this.values;this.values={...values};if(!Object.keys(patch).some(k=>Math.abs(old[k as keyof ToneValues]-values[k as keyof ToneValues])>.001)&&this.tonePending===null)return;
    this.tonePending={...values};this.flushTone();
  }
  private flushTone(){if(this.toneQueued||!this.tonePending)return;this.toneQueued=true;const snapshot=this.tonePending;this.tonePending=null;void this.send('internal_tone',{values:snapshot}).finally(()=>{this.toneQueued=false;if(this.tonePending)this.flushTone()})}
  setMasterOutput(level:number,muted=this.muted){if(this.level===level&&this.muted===muted)return;this.level=level;this.muted=muted;void this.send('internal_master',{level,muted})}
  pan(value:number){if(value===this.lastPan)return;this.lastPan=value;void this.send('internal_pan',{value})}
  dispose(){this.releaseNote();this.setMasterOutput(0,true);this.disposed=true}
}
