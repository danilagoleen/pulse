import {DEFAULT_TONE_SETTINGS,readToneSettings} from '../audio/ToneControls';
import {DEFAULT_ARP,readArpSettings} from '../audio/ArpControls';
import {validateSequence} from './GestureLoop';
import {normalizeHarmony,type HarmonyState} from './HarmonyScope';
import type {TrackData} from './TrackDeck';
import {isAutomation,isMixerTimeline,type MixerTimeline} from './MixerAutomation';
export type PulseProject={mixerTimeline?:MixerTimeline;format:'pulse.project';version:1;tracks:TrackData[];voiceIds:(string|null)[];harmony:HarmonyState;master:{level:number;muted:boolean};tempo:{mode:'auto'|'manual';bpm:number};keyMode:'auto'|'manual';scaleMode:'auto'|'manual';leftNotes:boolean;activeTrack:number};
const finite=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const integer=(n:unknown,min:number,max:number)=>finite(n,min,max)&&Number.isInteger(n);
const bool=(v:unknown):v is boolean=>typeof v==='boolean';
const mode=(v:unknown):v is 'auto'|'manual'=>v==='auto'||v==='manual';
// Ignore object order, never silently repair wrong musical values in a file.
const sorted=(v:any):any=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
export const projectFingerprint=(p:PulseProject)=>JSON.stringify(sorted(p));
export function validateProject(raw:unknown):PulseProject {
 const p=raw as PulseProject;if(!p||p.format!=='pulse.project'||p.version!==1)throw Error('Unsupported Pulse project format');
 if(p.mixerTimeline!==undefined&&!isMixerTimeline(p.mixerTimeline))throw Error('Invalid mixer timeline');
 if(!Array.isArray(p.tracks)||p.tracks.length!==12||!Array.isArray(p.voiceIds)||p.voiceIds.length!==12)throw Error('Project must contain twelve tracks');
 if(!p.master||!finite(p.master.level,0,1)||!bool(p.master.muted)||!p.tempo||!mode(p.tempo.mode)||!finite(p.tempo.bpm,20,300)||!mode(p.keyMode)||!mode(p.scaleMode)||!bool(p.leftNotes)||!integer(p.activeTrack,0,11))throw Error('Invalid project controls');
 if(JSON.stringify(sorted(normalizeHarmony(p.harmony)))!==JSON.stringify(sorted(p.harmony)))throw Error('Invalid project harmony');
 for(const [i,t] of p.tracks.entries()){
  if(!t||!['internal','surge','dexed'].includes(t.engine)||t.sequence!==null&&!validateSequence(t.sequence)||t.length!==undefined&&!integer(t.length,1,256)||!finite(t.level,0,1)||t.pan!==undefined&&!finite(t.pan,-1,1)||!bool(t.muted)||!bool(t.solo)||(t.automation!==undefined&&!isAutomation(t.automation)))throw Error(`Invalid track ${i+1}`);
  if(JSON.stringify(sorted(readToneSettings({getItem:()=>JSON.stringify(t.tone)})))!==JSON.stringify(sorted(t.tone)))throw Error(`Invalid tone on track ${i+1}`);
  if(JSON.stringify(sorted(readArpSettings({getItem:()=>JSON.stringify(t.arp)})))!==JSON.stringify(sorted(t.arp)))throw Error(`Invalid ARP on track ${i+1}`);
  const id=p.voiceIds[i];if(id!==null&&(typeof id!=='string'||id.length>1024||!id.length))throw Error(`Invalid voice identity on track ${i+1}`);
 }
 return structuredClone(p);
}
export function newProject(leftNotes=true):PulseProject{
 return {format:'pulse.project',version:1,tracks:Array.from({length:12},()=>({sequence:null,length:16,tone:{...structuredClone(DEFAULT_TONE_SETTINGS),leftNotes},arp:{...DEFAULT_ARP},engine:'internal',level:1,pan:0,muted:false,solo:false})),voiceIds:Array(12).fill(null),harmony:normalizeHarmony(null),master:{level:.25,muted:false},tempo:{mode:'manual',bpm:120},keyMode:'manual',scaleMode:'manual',leftNotes,activeTrack:0};
}

export type SessionControls=Pick<PulseProject,'tempo'|'keyMode'|'scaleMode'|'leftNotes'>;
export function readSessionControls():SessionControls|null{try{const v=JSON.parse(localStorage.getItem('pulse.project-session-controls.v1')??'null');if(!v||!v.tempo||!mode(v.tempo.mode)||!finite(v.tempo.bpm,20,300)||!mode(v.keyMode)||!mode(v.scaleMode)||!bool(v.leftNotes))return null;return v;}catch{return null}}
export function saveSessionControls(v:SessionControls){try{localStorage.setItem('pulse.project-session-controls.v1',JSON.stringify(v))}catch{}}

// A pattern is immutable until a new record commit. Cache its digest so moving
// a mixer slider or following BPM does not serialize 12 large patterns at 30Hz.
const patternDigests=new WeakMap<object,string>();
function patternDigest(sequence:NonNullable<TrackData['sequence']>):string{
 const previous=patternDigests.get(sequence);if(previous)return previous;
 const text=JSON.stringify(sorted(sequence));let a=2166136261,b=0x9e3779b9;for(let i=0;i<text.length;i++){const code=text.charCodeAt(i);a=Math.imul(a^code,16777619);b=Math.imul(b^code,2246822519);}
 const value=`${text.length}:${a>>>0}:${b>>>0}`;patternDigests.set(sequence,value);return value;
}
const timelineDigests=new WeakMap<object,string>();
function timelineDigest(value:MixerTimeline):string{
 const old=timelineDigests.get(value);if(old)return old;
 const text=JSON.stringify(sorted(value));let a=2166136261,b=0x9e3779b9;for(let i=0;i<text.length;i++){const code=text.charCodeAt(i);a=Math.imul(a^code,16777619);b=Math.imul(b^code,2246822519);}
 const result=`${text.length}:${a>>>0}:${b>>>0}`;timelineDigests.set(value,result);return result;
}
export function projectDirtyFingerprint(p:PulseProject):string{return JSON.stringify(sorted({...p,mixerTimeline:p.mixerTimeline?timelineDigest(p.mixerTimeline):null,activeTrack:0,voiceIds:[],tracks:p.tracks.map(t=>({...t,sequence:t.sequence?patternDigest(t.sequence):null}))}));}
