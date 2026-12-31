import {type GestureSequence,type SequenceFrame} from './GestureLoop';
import {SCALES_DB} from './scales_db';
import {type HarmonyState} from './HarmonyScope';
import {type CheckKind,type CheckResult,type CheckStatus} from '../audio/AudioCheck';
export type JamNote={step:number;duration:number;midi:number;mode?:'normal'|'legato'|'arp'};
export type JamRequest={op:'state'}|{op:'check';track:number;kind:CheckKind}|{op:'load';track:number;length:number;notes:JamNote[]}|{op:'play';track:number;externalCheckRequestId?:number}|{op:'stop';track:number}|{op:'harmony';track:number;camelot:string;scale:string}|{op:'voices';track:number}|{op:'voice';track:number;index:number};
const integer=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&Number.isInteger(x)&&x>=a&&x<=b;
const finite=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
export function parseJamRequest(input:unknown):JamRequest {
 const x=input as any;if(!x||typeof x!=='object')throw Error('Invalid Jam MCP request');
 if(x.op==='state')return {op:'state'};
 if(!integer(x.track,1,12))throw Error('Track must be 1–12');
 const track=x.track-1;
 if(x.op==='check'){if(x.kind!=='bpm'&&x.kind!=='harmony')throw Error('Check kind must be bpm or harmony');return {op:'check',track,kind:x.kind};}
 if(x.op==='play'){
  if(x.externalCheckRequestId!==undefined&&!integer(x.externalCheckRequestId,1,Number.MAX_SAFE_INTEGER))throw Error('Invalid external CHECK request ID');
  return {op:'play',track,externalCheckRequestId:x.externalCheckRequestId};
 }
 if(x.op==='stop'||x.op==='voices')return {op:x.op,track};
 if(x.op==='voice'){if(!integer(x.index,0,10000))throw Error('Invalid voice');return {op:'voice',track,index:x.index};}
 if(x.op==='harmony'){
  if(typeof x.camelot!=='string'||!/^(?:[1-9]|1[0-2])[AB]$/.test(x.camelot)||typeof x.scale!=='string'||!SCALES_DB.some(s=>s.name===x.scale))throw Error('Invalid harmony');
  return {op:'harmony',track,camelot:x.camelot,scale:x.scale};
 }
 if(x.op!=='load'||!integer(x.length,1,256)||!Array.isArray(x.notes)||!x.notes.length||x.notes.length>256)throw Error('Invalid pattern');
 let end=0;const notes:JamNote[]=[];
 for(const n of x.notes){
  if(!n||!finite(n.step,0,x.length)||!finite(n.duration,.05,x.length)||!integer(n.midi,0,127)||n.step<end||n.step+n.duration>x.length||(n.mode!==undefined&&!['normal','legato','arp'].includes(n.mode)))throw Error('Invalid or overlapping note event');
  end=n.step+n.duration;notes.push({step:n.step,duration:n.duration,midi:n.midi,mode:n.mode});
 }
 return {op:'load',track,length:x.length,notes};
}
export function makeJamPattern(length:number,notes:JamNote[],playable:number[]):GestureSequence{
 const frames:SequenceFrame[]=[];
 for(const n of notes){
  const ix=playable.indexOf(n.midi);if(ix<0)throw Error('MIDI '+n.midi+' is not in this track scale/range');
  const x=(ix+.5)/playable.length,y=n.mode==='arp'?.8:n.mode==='legato'?.2:.5;
  frames.push({t:n.step,notes:{x,y,isPinching:true},fx:null});
  if(n.step+n.duration<length)frames.push({t:n.step+n.duration,notes:null,fx:null});
 }
 return {version:1,length,frames};
}
// Only explicit grants for unchanged patterns may be used. Human edits revoke implicitly.
export function ownsJamTrack(grants:Map<number,GestureSequence|null>,track:number,actual:GestureSequence|null){
 return grants.has(track)&&grants.get(track)===actual;
}
// Explicit grant captures exactly the current saved or empty pattern, without
// clearing any music. Both assigning and replacing require a stopped lane.
export function grantJamTrack(grants:Map<number,GestureSequence|null>,track:number,actual:GestureSequence|null,stopped:boolean){
 if(!integer(track,0,11)||!stopped)throw Error('Choose a stopped track for MCP.');
 grants.set(track,actual);
}
export function canReplaceJamPattern(grants:Map<number,GestureSequence|null>,track:number,actual:GestureSequence|null,stopped:boolean){
 return stopped&&ownsJamTrack(grants,track,actual);
}
// Delete rather than merely hide a stale grant, so a later edit back to an
// empty pattern (or an undo) cannot silently restore permission.
export function revokeEditedJamTrack(grants:Map<number,GestureSequence|null>,track:number,actual:GestureSequence|null,lengthChanged=false){
 if(grants.has(track)&&(lengthChanged||!ownsJamTrack(grants,track,actual)))return grants.delete(track);
 return false;
}
export function setJamHarmony(state:HarmonyState,track:number,camelot:string,scale:string):HarmonyState{
 return {...state,overrides:state.overrides.map((o,i)=>i===track?{...o,camelot,scale}:o)};
}

export type JamCheckSource={source:'manual'|'mcp';track?:number};
type CheckRecord=JamCheckSource&{requestId:number;kind:CheckKind;startedAt:string;completedAt?:string;phase:CheckStatus['phase']|'cancelled';result?:CheckResult;error?:string};
type FreshResult=JamCheckSource&{requestId:number;completedAt:string;result:CheckResult};
// One shared controller for UI and MCP Check. Results are observations, not
// instructions to set BPM or harmony. Keep the lock until native cancellation
// settles; a second caller cannot accidentally attach to an older capture.
export class JamCheckSession {
 private serial=0;
 private running:number|null=null;
 private latest:CheckRecord|null=null;
 private harmonyResult:FreshResult|null=null;
 private bpmResult:FreshResult|null=null;
 get busy(){return this.running!==null;}
 get source():JamCheckSource|undefined{
  return this.latest?{source:this.latest.source,track:this.latest.track}:undefined;
 }
 begin(kind:CheckKind,source:JamCheckSource):CheckRecord {
  if(this.busy)throw Error('CHECK already running; read pulse_state or cancel in PULSE');
  const next:CheckRecord={...source,kind,requestId:++this.serial,startedAt:new Date().toISOString(),phase:'capture'};
  this.running=next.requestId;this.latest=next;
  if(kind==='harmony')this.harmonyResult=null;
  this.bpmResult=null;
  return {...next};
 }
 update(status:CheckStatus):boolean{
  const old=this.latest;
  if(!old||this.running!==old.requestId||!['capture','analyze'].includes(old.phase)||(status.kind&&status.kind!==old.kind))return false;
  if(status.phase==='idle'){
   this.latest={...old,phase:'cancelled',completedAt:new Date().toISOString()};return true;
  }
  const next:CheckRecord={...old,...status};
  if(status.phase==='result'||status.phase==='error')next.completedAt=new Date().toISOString();
  this.latest=next;
  if(status.phase==='result'&&status.result){
   const fresh:FreshResult={source:old.source,track:old.track,requestId:old.requestId,completedAt:next.completedAt!,result:status.result};
   if(old.kind==='harmony')this.harmonyResult=fresh;
   this.bpmResult=fresh;
  }
  return true;
 }
 finish(id:number){
  if(this.running!==id)return false;
  const unresolved=this.latest?.phase==='capture'||this.latest?.phase==='analyze';
  if(unresolved)this.update({phase:'error',kind:this.latest?.kind,error:'CHECK ended without a result'});
  this.running=null;return unresolved;
 }
 get snapshot(){
  return {busy:this.busy,status:this.latest??{phase:'idle'},harmony:this.harmonyResult?.result??null,bpm:this.bpmResult?.result.bpm??[],harmonyResult:this.harmonyResult,bpmResult:this.bpmResult,rhythm:this.bpmResult?.result.rhythm??null};
 }
}
