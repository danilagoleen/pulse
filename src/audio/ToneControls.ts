import {normalizeNoteRange,type NoteRange} from '../music/pitchRange';
export const TONE_PARAMETERS=['attack','decay','sustain','release','cutoff','resonance','gain'] as const;
export type ToneParameter=typeof TONE_PARAMETERS[number];
export type ToneValues=Record<ToneParameter,number>;
export type TonePatch=Partial<ToneValues>;
export type ToneEngine='internal'|'surge'|'dexed';
export type AxisAssignment=ToneParameter|'none';
export type FxMapping={x:AxisAssignment;y:AxisAssignment};
export type ToneSettings={octave:number;range:NoteRange;leftNotes:boolean;internalPreset:number;surgePreset:number;dexedPreset:number;mapping:Record<ToneEngine,FxMapping>;patches:Record<ToneEngine,Record<string,TonePatch>>};
export const clamp01=(v:number)=>Math.max(0,Math.min(1,v));
export const INTERNAL_DEFAULTS:ToneValues={attack:Math.sqrt(.219/4),decay:Math.sqrt(.179/4),sustain:.88,release:Math.sqrt(1.099/6),cutoff:.25,resonance:.4,gain:.4};
export const DEXED_DEFAULTS:ToneValues={...INTERNAL_DEFAULTS,cutoff:1,resonance:0,gain:.84};
export const DEXED_PARAMETERS=['cutoff','resonance','gain'] as const;
export type ToneProfile={envelope:'adsr'|'fm-operator'|'none';parameters:readonly ToneParameter[];label:string;explanation?:string;gainUnity?:number;gainBoostDb?:number;gainMax?:number};
export const TONE_PROFILES:Record<ToneEngine,ToneProfile>={
 internal:{envelope:'adsr',parameters:TONE_PARAMETERS,label:'Envelope · ADSR'},
 surge:{envelope:'adsr',parameters:TONE_PARAMETERS,label:'Envelope · ADSR'},
 dexed:{envelope:'fm-operator',parameters:DEXED_PARAMETERS,label:'FM · Dexed',explanation:'Operator envelopes are part of the loaded voice',gainUnity:.8,gainBoostDb:18}
};
// Extend the factory-only control beyond its old normalized endpoint. Values
// already stored at 0..1 keep their exact meaning; only an explicit new edit
// above 1 adds headroom. Gesture mapping remains on its historical 0..1 range.
export const SURGE_FACTORY_GAIN_MAX=1.2;
export const SURGE_FACTORY_PROFILE:ToneProfile={...TONE_PROFILES.surge,gainUnity:.8,gainBoostDb:30,gainMax:SURGE_FACTORY_GAIN_MAX};
export function gainBoostDb(profile:ToneProfile,value:number):number{
 const unity=profile.gainUnity??1,limit=profile.gainMax??1,ceiling=profile.gainBoostDb??0;
 value=Math.min(value,limit);if(unity>=1||value<=unity)return 0;
 const prior=limit>1?18:ceiling;
 if(value<=1)return (value-unity)/(1-unity)*prior;
 return prior+(Math.min(value,limit)-1)/(limit-1)*(ceiling-prior);
}
export function supportsToneParameter(engine:ToneEngine,k:AxisAssignment):boolean{return k==='none'||TONE_PROFILES[engine].parameters.includes(k);}

export function dexedPatch(p:unknown):TonePatch{const raw=normalizeTonePatch(p);return Object.fromEntries(DEXED_PARAMETERS.filter(k=>raw[k]!==undefined).map(k=>[k,raw[k]]));}
export const DEFAULT_TONE_SETTINGS:ToneSettings={octave:0,range:3,leftNotes:true,internalPreset:0,surgePreset:0,dexedPreset:0,mapping:{internal:{x:'none',y:'cutoff'},surge:{x:'none',y:'cutoff'},dexed:{x:'none',y:'cutoff'}},patches:{internal:{},surge:{},dexed:{}}};
export const TONE_STORAGE='pulse-tone-settings-v1';
export function normalizeTonePatch(p:unknown,factoryGain=false):TonePatch {const out:TonePatch={};if(p&&typeof p==='object')for(const k of TONE_PARAMETERS){const v=(p as Record<string,unknown>)[k];if(typeof v==='number'&&Number.isFinite(v))out[k]=factoryGain&&k==='gain'?Math.max(0,Math.min(SURGE_FACTORY_GAIN_MAX,v)):clamp01(v);}return out;}
export function surgeTonePatch(p:unknown,preset:number):TonePatch{return normalizeTonePatch(p,preset>=5&&preset<=4095);}
function axis(v:unknown,fallback:AxisAssignment):AxisAssignment{return v==='none'||TONE_PARAMETERS.includes(v as ToneParameter)?v as AxisAssignment:fallback;}
function number(v:unknown,fallback:number,min:number,max:number){return typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,Math.round(v))):fallback;}
export function readToneSettings(storage?:Pick<Storage,'getItem'>):ToneSettings {try{const raw=JSON.parse((storage??localStorage).getItem(TONE_STORAGE)||'null');if(!raw||typeof raw!=='object')return structuredClone(DEFAULT_TONE_SETTINGS);const next=structuredClone(DEFAULT_TONE_SETTINGS);next.octave=number(raw.octave,0,-2,2);next.range=normalizeNoteRange(raw.range);next.leftNotes=typeof raw.leftNotes==='boolean'?raw.leftNotes:true;next.internalPreset=number(raw.internalPreset,0,0,100);next.surgePreset=number(raw.surgePreset,0,0,4095);next.dexedPreset=number(raw.dexedPreset,0,0,31);for(const e of ['internal','surge','dexed'] as const){next.mapping[e]={x:axis(raw.mapping?.[e]?.x,'none'),y:axis(raw.mapping?.[e]?.y,'cutoff')};for(const a of ['x','y'] as const){if(!supportsToneParameter(e,next.mapping[e][a]))next.mapping[e][a]=a==='y'?'cutoff':'none';}if(next.mapping[e].x===next.mapping[e].y)next.mapping[e].x='none';for(const [k,p] of Object.entries(raw.patches?.[e]??{}))if(/^\d{1,4}$/.test(k))next.patches[e][k]=e==='dexed'?dexedPatch(p):e==='surge'?surgeTonePatch(p,Number(k)):normalizeTonePatch(p);}return next;}catch{return structuredClone(DEFAULT_TONE_SETTINGS);}}
export function saveToneSettings(s:ToneSettings,storage?:Pick<Storage,'setItem'>){try{(storage??localStorage).setItem(TONE_STORAGE,JSON.stringify(s));}catch{/* unavailable storage */}}
// Screen Y grows downwards; reserve the outer 10% at each edge for reliable full travel.
export const FX_Y_MARGIN=.1;
export const fxYValue=(screenY:number)=>clamp01((1-FX_Y_MARGIN-screenY)/(1-2*FX_Y_MARGIN));
export function mapFx(m:FxMapping,x:number,y:number):TonePatch {const p:TonePatch={};if(m.x!=='none')p[m.x]=clamp01(x);if(m.y!=='none')p[m.y]=fxYValue(y);return p;}
export function assignAxis(m:FxMapping,axis:'x'|'y',value:AxisAssignment):FxMapping{const other=axis==='x'?'y':'x';return {...m,[axis]:value,[other]:m[other]===value?'none':m[other]};}
export function smoothTone(previous:TonePatch,target:TonePatch,dtMs:number):TonePatch {const result:TonePatch={};const alpha=1-Math.exp(-Math.max(1,Math.min(dtMs,100))/65);for(const k of TONE_PARAMETERS){const v=target[k];if(v!==undefined){const old=previous[k]??v;const next=old+(v-old)*alpha;result[k]=Math.abs(next-v)<.001?v:next;}}return result;}
export function transposeOctave(note:number,octave:number){return Math.max(0,Math.min(127,note+12*Math.max(-2,Math.min(2,Math.round(octave)))));}
export const isEnvelope=(k:AxisAssignment)=>k==='attack'||k==='decay'||k==='sustain'||k==='release';
export function internalEnvelope(values:ToneValues){return{attack:.001+values.attack**2*4,decay:.001+values.decay**2*4,sustain:values.sustain,release:.001+values.release**2*6};}

/** Fixed schematic time axis: sustain holds level, release only moves its endpoint. */
export function envelopeGeometry(v:ToneValues){const start=4,base=66,peak=8;const attackX=start+4+36*clamp01(v.attack),decayX=attackX+4+36*clamp01(v.decay),sustainX=decayX+32,releaseX=sustainX+4+60*clamp01(v.release),sustainY=base-(base-peak)*clamp01(v.sustain);return {start,base,peak,attackX,decayX,sustainX,releaseX,sustainY};}

export type EnvelopeHandle='attack'|'decay'|'sustain'|'release';
/** Delta in SVG viewBox units, relative to the beginning of the drag. */
export function dragEnvelopeValue(handle:EnvelopeHandle,initial:number,dx:number,dy:number):number {
 const delta=handle==='sustain'?-dy/58:dx/(handle==='release'?60:36);
 return clamp01(initial+delta);
}
