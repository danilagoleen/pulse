import {sequenceVisual,durationOpacity} from '../music/SequenceVisual';
import {trackColor} from '../music/MixerModel';
import type {GestureSequence} from '../music/GestureLoop';
type Ghost={id:number;pattern:GestureSequence;muted:boolean;highlight?:boolean};
type Job={w:number;h:number;n:number;ghosts:Ghost[]};
const worker=self as unknown as {onmessage:((e:MessageEvent<Job>)=>void)|null;postMessage:(data:unknown,transfer?:Transferable[])=>void};
worker.onmessage=(e:MessageEvent<Job>)=>{
 const {w,h,n,ghosts}=e.data;
 try {
  const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Offscreen 2D unavailable');
  const step=w/n;
  for(const g of ghosts){
   const trace=sequenceVisual(g.pattern,n,w,h);
   ctx.strokeStyle=trackColor(g.id);ctx.lineWidth=g.highlight?2.3:1.1;ctx.setLineDash([2,2]);
   for(const {i,j,steps} of trace.cells){
    ctx.globalAlpha=(g.highlight?1:g.muted?.20:.48)*Math.max(.45,durationOpacity(steps));
    ctx.strokeRect(i*step+1,j*step+1,Math.max(.1,step-2),Math.max(.1,Math.min(step,h-j*step)-2));
   }
  }
  const bitmap=canvas.transferToImageBitmap();worker.postMessage({bitmap},[bitmap]);
 } catch(e){worker.postMessage({error:String(e)})}
};
