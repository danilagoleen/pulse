import {readToneSettings,DEFAULT_TONE_SETTINGS,type ToneSettings} from '../audio/ToneControls';
import {readArpSettings,DEFAULT_ARP,type ArpSettings} from '../audio/ArpControls';
import {readSequence,validateSequence,clampLength,type GestureSequence,type LoopSnapshot} from './GestureLoop';
import {isAutomation,isMixerTimeline,type MixerAutomation,type MixerTimeline} from './MixerAutomation';
import {normalizeHarmony,type HarmonyState} from './HarmonyScope';
export const TRACK_COUNT=12;
export type TrackEngine='internal'|'surge'|'dexed'|'external';
export const isAU=(engine:TrackEngine):engine is 'surge'|'dexed'=>engine==='surge'||engine==='dexed';
export type TrackData={sequence:GestureSequence|null;length?:number;tone:ToneSettings;arp:ArpSettings;engine:TrackEngine;level:number;pan?:number;muted:boolean;solo:boolean;automation?:MixerAutomation};
const KEY='pulse.track-deck.v2';
const LEGACY_KEY='pulse.two-track-deck.v1';
export const NATIVE_DECK_KEY='pulse.native-deck.v1';
// The accepted original is immutable. A new native recording lives in a
// separate, validated deck bound to that original; old builds can roll back.
function deckScope(){const source=localStorage.getItem(KEY)??localStorage.getItem(LEGACY_KEY)??localStorage.getItem('pulse.gesture.sequence.v1')??'';let h=2166136261;for(let i=0;i<source.length;i++)h=Math.imul(h^source.charCodeAt(i),16777619);return source.length+':'+(h>>>0).toString(16);}
function savedNativeEntry():{tracks:unknown;harmony?:unknown;mixerTimeline?:unknown}|null{
 try{const entry=JSON.parse(localStorage.getItem(NATIVE_DECK_KEY)??'null');if(entry?.version===1&&entry.scope===deckScope()&&Array.isArray(entry.tracks)&&entry.tracks.length===TRACK_COUNT&&entry.tracks.every((t:any)=>t&&typeof t==='object'&&(t.sequence===null||validateSequence(t.sequence))))return entry;}catch{}
 return null;
}
const clamp=(v:unknown,fallback=1)=>typeof v==='number'&&Number.isFinite(v)?Math.min(1,Math.max(0,v)):fallback;
export function initialDeck():TrackData[]{
 const tone=readToneSettings(),legacy=readSequence();
 const defaults:TrackData[]=[
  {sequence:legacy,tone,arp:readArpSettings(),engine:'internal',level:1,muted:false,solo:false},
  ...Array.from({length:TRACK_COUNT-1},(_,i):TrackData=>({sequence:null,tone:{...structuredClone(DEFAULT_TONE_SETTINGS),leftNotes:tone.leftNotes,octave:Math.min(2,tone.octave+i+1)},arp:{...DEFAULT_ARP},engine:'internal',level:1,muted:false,solo:false}))
 ];
 try{
  const native=savedNativeEntry();const raw=native?.tracks??JSON.parse(localStorage.getItem(KEY)??localStorage.getItem(LEGACY_KEY)??'null');
  if(!Array.isArray(raw)||raw.length<2||raw.length>TRACK_COUNT)return defaults;
  return defaults.map((fallback,i)=>{
   const r=raw[i];if(!r||typeof r!=='object')return fallback;
   const seq=validateSequence(r.sequence);
   return {sequence:seq??(native?null:i===0?legacy:null),length:typeof r.length==='number'?clampLength(r.length):undefined,tone:readToneSettings({getItem:()=>JSON.stringify(r.tone)}),arp:readArpSettings({getItem:()=>JSON.stringify(r.arp)}),engine:r.engine==='dexed'?'dexed':r.engine==='surge'?'surge':r.engine==='external'&&i===0?'external':'internal',level:clamp(r.level),pan:typeof r.pan==='number'&&Number.isFinite(r.pan)?Math.max(-1,Math.min(1,r.pan)):0,muted:r.muted===true,solo:r.solo===true,...(isAutomation(r.automation)?{automation:r.automation}:{})};
  });
 }catch{return defaults;}
}
export function readProjectHarmony():HarmonyState{return normalizeHarmony(savedNativeEntry()?.harmony);}
export function readMixerTimeline():MixerTimeline|null{const value=savedNativeEntry()?.mixerTimeline;return isMixerTimeline(value)?value:null;}
export function saveDeck(tracks:TrackData[],harmony?:HarmonyState,timeline?:MixerTimeline|null):boolean{
 try{
  if(tracks.length!==TRACK_COUNT||tracks.some(t=>!t||(t.sequence!==null&&!validateSequence(t.sequence))||(t.automation!==undefined&&!isAutomation(t.automation))))return false;
  const entry=savedNativeEntry(),existing=entry?.harmony,automation=timeline===undefined?entry?.mixerTimeline:timeline;
  if(automation!=null&&!isMixerTimeline(automation))return false;
  const raw=JSON.stringify({version:1,scope:deckScope(),tracks,...(automation?{mixerTimeline:automation}:{}),...(harmony||existing?{harmony:normalizeHarmony(harmony??existing)}:{})});
  localStorage.setItem(NATIVE_DECK_KEY,raw);
  return localStorage.getItem(NATIVE_DECK_KEY)===raw;
 }catch{return false;}
}
export function idleSnapshot(d:TrackData,length=16):LoopSnapshot{return {mode:'idle',length:d.length??d.sequence?.length??length,pattern:d.sequence,step:0,cycle:0,current:null};}
/** Fixed trim preserves the accepted full 12-lane mix. It is not automatic
 * normalization: Solo/Mute/Play never modify any other lane's gain. The shared
 * final limiter remains in the native graph as protection, not gain matching. */
export const FIXED_MIX_TRIM=1/TRACK_COUNT;
export function mixTracks(tracks:TrackData[],running:boolean[],active:number,master:number,masterMuted:boolean){
 // Explicit Solo applies deck-wide; eligibility is routing only.
 const solo=tracks.some(t=>!t.muted&&t.solo);
 const eligible=tracks.map(t=>!t.muted&&(!solo||t.solo));
 const audible=tracks.map((_,i)=>eligible[i]&&(running[i]||i===active));
 return tracks.map((t,i)=>({level:clamp(master)*clamp(t.level)*FIXED_MIX_TRIM,muted:masterMuted||!audible[i]}));
}
