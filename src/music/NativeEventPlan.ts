import {validateSequence,type GestureSequence,type RolePoint} from './GestureLoop';
import {anchoredPool,arpStepMs,resolveArpRate,type ArpSettings,type PerformancePattern} from '../audio/ArpControls';
import {performanceNotes,pitchCell,type NoteRange} from './pitchRange';

/** Native wire contract. Time is measured in musical sixteenth-note steps, NOT
 * rounded milliseconds or cached MIDI in the source. This is a disposable
 * plan for one harmonic epoch; source XY/gates and track lengths stay intact.
 * The native scheduler must quantize each absolute event to a sample once. */
export type PlannedNote={step:number;op:'off'}|{step:number;op:'hold';note:number;velocity:number}|{step:number;op:'pulse';note:number;velocity:number;gateSteps:number;intervalSteps:number};
export type EventPlan={length:number;bpm:number;events:PlannedNote[]};
export type PlanControls={key:string;scale:string;octave:number;range:NoteRange;bpm:number;arp:ArpSettings;seed?:number};
const EPS=1e-8;
function cursor(pattern:PerformancePattern,seed:number){
 let n=0,walk=-1,order:number[]=[],s=seed>>>0;
 function random(){s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;}
 return (len:number)=>{
  if(len<=1)return 0;
  if(pattern==='random')return Math.floor(random()*len);
  if(pattern==='randomWalk'){walk=walk<0?Math.floor(random()*len):Math.max(0,Math.min(len-1,walk+(random()<.5?-1:1)));return walk;}
  if(pattern==='randomOnce'){if(!order.length){order=Array.from({length:len},(_,i)=>i);for(let i=len-1;i>0;i--){let j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}}return order.shift()!;}
  if(pattern==='down')return len-1-(n++%len);
  if(pattern==='upDown'||pattern==='downUp'){const period=2*(len-1),p=n++%period,k=p<len?p:period-p;return pattern==='downUp'?len-1-k:k;}
  return n++%len;
 };
}
export function planRelativeCycle(source:GestureSequence,controls:PlanControls):EventPlan{
 const checked=validateSequence(source);if(!checked)throw Error('Invalid gesture sequence');const p:GestureSequence=checked;
 const bpm=Math.max(20,Math.min(300,Number.isFinite(controls.bpm)?controls.bpm:120));
 const scale=performanceNotes(controls.key,controls.scale,controls.octave,controls.range);
 // Local state must not leak across tracks. The native loop boundary releases
 // outstanding notes before applying a new epoch.
 const events:PlannedNote[]=[];
 let mode:'normal'|'legato'|'arpeggio'='normal',held:number|null=null;
 let nextPulse=0,arpIndex=0,pool:number[]=[],nextIndex=cursor(controls.arp.pattern,controls.seed??1),interval=0,gap=0;
 let current:RolePoint|null=null;
 const off=(step:number)=>{if(events[events.length-1]?.op!=='off'||events[events.length-1]?.step!==step)events.push({step,op:'off'});held=null;};
 function emitUntil(end:number){
  if(mode!=='arpeggio'||!current?.isPinching)return;
  while(nextPulse<end-EPS&&nextPulse<p.length-EPS){
   const note=pool[nextIndex(pool.length)]??scale[pitchCell(current.x,scale.length)];
   gap=interval*(arpIndex%2===0?2*controls.arp.swing:2*(1-controls.arp.swing));
   const gate=Math.max(5*bpm/15000,Math.min(gap*.98,interval*controls.arp.gate,p.length-nextPulse));
   events.push({step:nextPulse,op:'pulse',note,velocity:104,gateSteps:Math.min(gate,p.length-nextPulse),intervalSteps:gap});
   nextPulse+=gap;arpIndex++;
  }
 }
 for(const frame of p.frames){
  const t=frame.t;emitUntil(t);current=frame.notes;
  if(!current?.isPinching){if(held!==null||mode==='arpeggio')off(t);mode='normal';continue;}
  const y=1-current.y,note=scale[pitchCell(current.x,scale.length)];
  const arp:boolean=mode==='arpeggio'?y<.45:y<.35,legato:boolean=mode==='legato'?y>.55:y>.65;
  const nextMode:'normal'|'legato'|'arpeggio'=legato?'legato':arp?'arpeggio':'normal';
  if(nextMode==='arpeggio'){
   const newPool=controls.arp.pattern==='pulse'?[note]:anchoredPool(scale,note,controls.arp.span);
   const nextInterval=arpStepMs(bpm,resolveArpRate(controls.arp,Math.max(0,Math.min(1,(.4-y)/.4))))*bpm/15000;
   if(mode!=='arpeggio'){if(held!==null)off(t);nextPulse=t;arpIndex=0;gap=nextInterval;nextIndex=cursor(controls.arp.pattern,controls.seed??1);}
   else if(interval!==nextInterval&&gap>0){nextPulse=t+Math.max(0,Math.min(1,(nextPulse-t)/gap))*nextInterval*(arpIndex%2===0?2*controls.arp.swing:2*(1-controls.arp.swing));}
   if(newPool.length!==pool.length||newPool.some((v,i)=>v!==pool[i]))nextIndex=cursor(controls.arp.pattern,controls.seed??1);
   pool=newPool;interval=nextInterval;
  }else{
   if(mode==='arpeggio')off(t);
   if(held!==note){events.push({step:t,op:'hold',note,velocity:legato?108:96});held=note;}
  }
  mode=nextMode;
 }
 emitUntil(p.length);
 // End boundary is an explicit event. Scheduler must order old-epoch off
 // before new-epoch events at the same absolute sample.
 if(held!==null||mode==='arpeggio')off(p.length);
 return {length:p.length,bpm,events};
}
export function absoluteEventSample(origin:number,cycle:number,plan:EventPlan,event:PlannedNote,sampleRate=48000){
 return Math.round(origin+(cycle*plan.length+event.step)*sampleRate*15/plan.bpm);
}
