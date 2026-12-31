import {SCALES_DB} from './scales_db';
import {CAMELOT_TO_KEY,getNoteSemitone} from './theory';
export type HarmonyScope='all'|'group'|'track';
export type Harmony={camelot:string;scale:string};
export type HarmonyField=keyof Harmony;
export type HarmonyKeyApply='shift'|'unify';
export type HarmonyState={version:1;global:Harmony;scope:HarmonyScope;keyApply:HarmonyKeyApply;group:number[];overrides:Partial<Harmony>[]};
export const HARMONY_LANES=12;
const ids=Array.from({length:HARMONY_LANES},(_,i)=>i);
const validId=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<HARMONY_LANES;
const validKey=(v:unknown):v is string=>typeof v==='string'&&/^(?:[1-9]|1[0-2])[AB]$/.test(v);
const validScale=(v:unknown):v is string=>typeof v==='string'&&SCALES_DB.some(s=>s.name===v);
export const DEFAULT_HARMONY:Harmony={camelot:'8B',scale:'Ionian (Major)'};
const clean=(v:any):Partial<Harmony>=>({...(validKey(v?.camelot)?{camelot:v.camelot}:{}),...(validScale(v?.scale)?{scale:v.scale}:{})});
export function normalizeHarmony(v:unknown):HarmonyState{
 const s=v as Partial<HarmonyState>|null,stored=s?.version===1?s:null;
 return {version:1,global:{...DEFAULT_HARMONY,...clean(stored?.global)},scope:stored?.scope==='group'||stored?.scope==='track'?stored.scope:'all',keyApply:stored?.keyApply==='unify'?'unify':'shift',
 group:[...new Set(Array.isArray(stored?.group)?stored.group.filter(validId):[])].sort((a,b)=>a-b),overrides:ids.map(i=>clean(Array.isArray(stored?.overrides)?stored.overrides[i]:null))};
}
export function compactHarmonyState(state:HarmonyState,active=0):HarmonyState{
 return state.scope==='track'?{...state,scope:'group',group:[validId(active)?active:0]}:state;
}
export function trackHarmony(state:HarmonyState,id:number):Harmony{return {...state.global,...(state.overrides[id]??{})};}
export function scopeTargets(state:HarmonyState,active:number):number[]{
 if(state.scope==='all')return [...ids];
 return state.scope==='track'?[validId(active)?active:0]:[...state.group];
}
export function setHarmonyScope(state:HarmonyState,scope:HarmonyScope,_active:number):HarmonyState{
 return {...state,scope};
}
export function toggleHarmonyGroup(state:HarmonyState,id:number):HarmonyState{
 if(!validId(id))return state;const next=state.group.includes(id)?state.group.filter(n=>n!==id):[...state.group,id];
 return {...state,group:next.sort((a,b)=>a-b)};
}
export function contextHarmony(state:HarmonyState,active:number){
 const targets=scopeTargets(state,active),reference=state.scope==='all'||!targets.length?state.global:trackHarmony(state,targets.includes(active)?active:targets[0]);
 const values=targets.map(id=>trackHarmony(state,id));
 return {reference,targets,mixedKey:state.scope!=='all'&&values.some(v=>v.camelot!==reference.camelot),mixedScale:state.scope!=='all'&&values.some(v=>v.scale!==reference.scale),overridden:targets.filter(id=>Object.keys(state.overrides[id]??{}).length>0)};
}
// Scope changes do not alter sound. SHIFT moves tonal centers by the same
// chromatic interval and preserves existing independent scale/mode settings.
// UNIFY is explicit, and only clears overrides for the edited parameter.
export function shiftCamelot(key:string,semitones:number):string{
 const root=getNoteSemitone(CAMELOT_TO_KEY[key]);
 const target=(root+semitones%12+12)%12;
 return Object.keys(CAMELOT_TO_KEY).find(k=>k.endsWith(key.slice(-1))&&getNoteSemitone(CAMELOT_TO_KEY[k])===target)??key;
}
export const setHarmonyKeyApply=(state:HarmonyState,keyApply:HarmonyKeyApply):HarmonyState=>({...state,keyApply});
export function editHarmony(state:HarmonyState,active:number,field:HarmonyField,value:string):HarmonyState{
 if(!(field==='camelot'?validKey(value):validScale(value)))return state;
 const targets=new Set(scopeTargets(state,active));if(!targets.size)return state;
 const shift=field==='camelot'&&state.keyApply==='shift'&&state.scope!=='track';
 const reference=contextHarmony(state,active).reference.camelot;
 const delta=shift?getNoteSemitone(CAMELOT_TO_KEY[value])-getNoteSemitone(CAMELOT_TO_KEY[reference]):0;
 if(state.scope==='all')return {...state,global:{...state.global,[field]:value},overrides:state.overrides.map(o=>{
  const n={...o};if(shift){if(n.camelot)n.camelot=shiftCamelot(n.camelot,delta);}else delete n[field];return n;
 })};
 return {...state,overrides:state.overrides.map((o,i)=>{
  if(!targets.has(i))return o;
  const old=trackHarmony(state,i).camelot;
  return {...o,[field]:shift&&old!==reference?shiftCamelot(old,delta):value};
 })};
}
// Detected harmony is a global proposal: it does NOT overwrite local intent.
export function detectedHarmony(state:HarmonyState,patch:Partial<Harmony>):HarmonyState{return {...state,global:{...state.global,...clean(patch)}};}
export function followGlobal(state:HarmonyState,active:number):HarmonyState{
 const targets=new Set(scopeTargets(state,active));if(!targets.size)return state;return {...state,overrides:state.overrides.map((o,i)=>targets.has(i)?{}:o)};
}
export function harmonySignature(h:Harmony){return h.camelot+'|'+h.scale;}
/** Common beat boundary in 48kHz-native sample units; do not wait for
 * unequal local loop lengths. Lead time permits every affected plan to arm. */
export function nextHarmonyBoundary(clock:{frame:number;step:number;bpm:number},now:number,leadFrames=12000):number{
 const steps=clock.step+Math.max(0,(now+leadFrames-clock.frame)*clock.bpm/720000);
 const beat=Math.ceil(steps/4)*4;
 return Math.round(clock.frame+(beat-clock.step)*720000/clock.bpm);
}

/** Apply a user-confirmed CHECK hypothesis as one edit. Never call from analysis.
 * SHIFT keeps relative centers and deliberately different scale modes; UNIFY
 * changes both fields in all selected lanes. No edit when selection is empty. */
export function applyCheckHarmony(state:HarmonyState,active:number,root:string,scale:string):HarmonyState{
 const def=SCALES_DB.find(s=>s.name===scale);
 if(!def||!Object.values(CAMELOT_TO_KEY).includes(root))return state;
 const ctx=contextHarmony(state,active);if(!ctx.targets.length)return state;
 const ints=def.intervals;
 const ring=ints.includes(3)&&!ints.includes(4)?'A':ints.includes(4)&&!ints.includes(3)?'B':ctx.reference.camelot.slice(-1);
 const key=Object.keys(CAMELOT_TO_KEY).find(k=>k.endsWith(ring)&&getNoteSemitone(CAMELOT_TO_KEY[k])===getNoteSemitone(root));
 if(!key)return state;
 const shifted=editHarmony(state,active,'camelot',key);
 if(state.keyApply==='unify'||state.scope==='track')return editHarmony(shifted,active,'scale',scale);
 const matching=new Set(ctx.targets.filter(i=>trackHarmony(state,i).scale===ctx.reference.scale));
 if(state.scope==='all')return {...shifted,global:{...shifted.global,scale},overrides:shifted.overrides.map((o,i)=>{if(!matching.has(i))return o;const next={...o};delete next.scale;return next;})};
 return {...shifted,overrides:shifted.overrides.map((o,i)=>matching.has(i)?{...o,scale}:o)};
}
