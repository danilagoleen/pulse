import type {GestureSequence,RoleFrame} from './GestureLoop';
import {pitchCell} from './pitchRange';
export type Cell={i:number;j:number};
export type CellRun=Cell&{start:number;end:number};
export type CellDwell=Cell&{steps:number};
export const cellId=(c:Cell)=>c.i+':'+c.j;
export function gestureCell(frame:RoleFrame|null|undefined,n:number,w:number,h:number):Cell|null{
 if(!frame?.notes?.isPinching)return null;const step=w/n;
 return {i:pitchCell(frame.notes.x,n),j:Math.min(Math.ceil(h/step)-1,Math.max(0,Math.floor(frame.notes.y*h/step)))};
}
/** Integrates intervals, not frame counts: a held note is brighter than a passing gesture. */
export function sequenceVisual(pattern:GestureSequence|null|undefined,n:number,w:number,h:number){
 const cells=new Map<string,CellDwell>(),runs:CellRun[]=[];
 if(pattern)for(let k=0;k<pattern.frames.length;k++){
  const f=pattern.frames[k],c=gestureCell(f,n,w,h);if(!c)continue;
  const end=Math.min(pattern.length,pattern.frames[k+1]?.t??pattern.length);const duration=Math.max(0,end-f.t);if(duration<=0)continue;
  const id=cellId(c),prior=cells.get(id);cells.set(id,{...c,steps:(prior?.steps??0)+duration});
  const prev=runs[runs.length-1];
  if(prev&&cellId(prev)===id&&Math.abs(prev.end-f.t)<.0001)prev.end=end;
  else runs.push({...c,start:f.t,end});
 }
 return {cells:[...cells.values()],runs};
}
export const durationOpacity=(steps:number)=>.12+.88*Math.min(1,Math.max(0,steps)/16);
export function remainingInCell(runs:CellRun[],cell:Cell,pos:number){
 const run=runs.find(r=>cellId(r)===cellId(cell)&&r.start<=pos&&r.end>pos);return run?run.end-pos:0;
}
export function sequenceTimer(length:number,step:number){
 const total=Math.max(1,Math.min(256,length)),groupCount=Math.ceil(total/16),group=Math.min(groupCount-1,Math.max(0,Math.floor(step/16)));
 return {groupCount,group,stepInGroup:Math.max(0,step-group*16),stepsInGroup:Math.min(16,total-group*16)};
}
