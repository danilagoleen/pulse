import type {Harmony} from './HarmonyScope';
import type {AutoParam} from './MixerAutomation';
import type {TrackEngine} from './TrackDeck';
import type {StereoReading} from '../audio/StereoBus';
export const TRACK_COLORS=['#6aa7d8','#d99c61','#8cb99b','#be8cd5','#d8808d','#80bfc1','#c2ad70','#909bdc','#b5c882','#d589b0','#73a4a6','#c1a391'] as const;
export const trackColor=(id:number)=>TRACK_COLORS[id%TRACK_COLORS.length]??'#999';
export type MixerTrack={id:number;autoRead?:AutoParam[];name:string;engine:TrackEngine;level:number;pan:number;muted:boolean;solo:boolean;mode:'idle'|'playing'|'recording';saved:boolean;length:number;meter:StereoReading|null;harmony?:Harmony;pcm?:{underrunFrames:number;queuedFrames:number;faults:number;lastFault:string|null;active:boolean;transport:string}|null};
export type MixerSnapshot={transport?:'stopped'|'starting'|'count-in'|'playing';countIn?:{enabled:boolean;beat:number|null};automation?:{armed:boolean;enabled:boolean;undo:boolean;hasCurves:boolean;legacy?:boolean;loop?:boolean;duration?:number;position?:number};tracks:MixerTrack[];active:number;harmonySelection?:{enabled:boolean;ids:number[]};master:{level:number;muted:boolean;meter:StereoReading|null};nativeRender?:{steadyGapFrames:number;steadyMisses:number;errors:number;frames:number;gapFrames:number;misses:number;maxRenderMs:number}|null;tracking:boolean;busy:boolean;error:string|null};
export type MixerCommand={op:'ready'|'clearSolo'|'playAll'|'stopAll'|'record'|'countIn'|'autoToggle'|'autoClear'|'autoLoop'|'autoUndo'|'masterMute'}|{op:'select'|'play'|'stop'|'hover'|'harmonyToggle';id:number}|{op:'level'|'pan';id:number;value:number}|{op:'mute'|'solo';id:number;value:boolean}|{op:'master';value:number};
export function parseMixerCommand(x:unknown):MixerCommand|null{
 if(!x||typeof x!=='object')return null;const a=x as Record<string,unknown>,op=a.op;
 if(typeof op!=='string')return null;
 if(['ready','clearSolo','playAll','stopAll','record','countIn','autoToggle','autoClear','autoLoop','autoUndo','masterMute'].includes(op))return {op} as MixerCommand;
 if(op==='master')return typeof a.value==='number'&&Number.isFinite(a.value)?{op,value:Math.max(0,Math.min(1,a.value))}:null;
 if(typeof a.id!=='number'||!Number.isInteger(a.id)||a.id<(op==='hover'?-1:0)||a.id>=12)return null;
 const id=a.id;
 if(op==='select'||op==='play'||op==='stop'||op==='hover'||op==='harmonyToggle')return {op,id};
 if(op==='level'||op==='pan')return typeof a.value==='number'&&Number.isFinite(a.value)?{op,id,value:Math.max(op==='pan'?-1:0,Math.min(1,a.value))}:null;
 if(op==='mute'||op==='solo')return typeof a.value==='boolean'?{op,id,value:a.value}:null;
 return null;
}
export const dbFS=(n:number)=>20*Math.log10(Math.max(1e-9,n));
export const meterPercent=(n:number)=>Math.max(0,Math.min(100,100*(dbFS(n)+60)/60));
