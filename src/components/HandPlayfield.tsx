import {trackColor} from '../music/MixerModel';
import {memo,useId,useMemo,useEffect,useRef,useState} from 'react';
import type {GestureSequence,RoleFrame} from '../music/GestureLoop';
import {sequenceVisual,gestureCell,durationOpacity,remainingInCell,cellId} from '../music/SequenceVisual';
import {PITCH_COLORS} from '../music/performanceGeometry';
import {pitchCell} from '../music/pitchRange';
import type { GestureState, HandData } from '../vision/HandTracker';

export interface FrameSize {width:number;height:number;}
const CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const PALM = [0,1,5,9,13,17];
function HandSkeleton({hand, role, color, frame, name}: {hand: HandData; role:'NOTES'|'FX'; color:string;frame:FrameSize;name:string}) {
  const landmarks = hand.landmarks;
  const p = (n: number) => landmarks?.[n] && {x:landmarks[n].x*frame.width,y:landmarks[n].y*frame.height};
  const palm = PALM.map(p).filter(Boolean).map(v=>`${v!.x},${v!.y}`).join(' ');
  const marker = {x: hand.x * frame.width, y: hand.y * frame.height};
  return <g data-testid={`hand-${name}`} data-role={role}>
    {landmarks?.length === 21 && <>
      <polygon points={palm} fill={color} fillOpacity=".1" stroke={color} strokeOpacity=".65" strokeWidth="1.5" />
      {CONNECTIONS.map(([a,b]) => {const s=p(a),e=p(b);return s&&e?<line key={`${a}-${b}`} x1={s.x} y1={s.y} x2={e.x} y2={e.y} stroke="#e0e2e5" strokeOpacity=".88" strokeWidth="1.8" strokeLinecap="round" />:null;})}
      {landmarks.map((l,i)=><circle key={i} data-landmark={i} cx={l.x*frame.width} cy={l.y*frame.height} r={i===8?3.8:2.7} fill={i===8?color:'#dadddf'} />)}
    </>}
    <circle data-testid={`control-${name}`} cx={marker.x} cy={marker.y} r={role==='NOTES'&&hand.isPinching?8:5} fill={color} fillOpacity={role==='NOTES' && !hand.isPinching ? .55 : .95} stroke="#fff" strokeOpacity=".6" />
  </g>;
}
const GhostTrace=memo(function GhostTrace({id,pattern,muted,highlight,n,w,h}:{id:number;pattern:GestureSequence;muted:boolean;highlight?:boolean;n:number;w:number;h:number}){
 const trace=useMemo(()=>sequenceVisual(pattern,n,w,h),[pattern,n,w,h]),step=w/n;
 return <g data-ghost-track={id} opacity={highlight?1:muted?.20:.48}>{trace.cells.map(({i,j,steps})=><rect key={i+':'+j} x={i*step+1} y={j*step+1} width={Math.max(.1,step-2)} height={Math.max(.1,Math.min(step,h-j*step)-2)} fill="none" stroke={trackColor(id)} strokeWidth={highlight?2.3:1.1} strokeOpacity={Math.max(.45,durationOpacity(steps))} strokeDasharray="2 2"/>)}</g>;
});
type Ghost={id:number;pattern:GestureSequence;muted:boolean;highlight?:boolean};
const sameGhosts=(a:Ghost[],b:Ghost[])=>a.length===b.length&&a.every((g,i)=>g.id===b[i].id&&g.pattern===b[i].pattern&&g.muted===b[i].muted&&g.highlight===b[i].highlight);
const GhostLayer=memo(function GhostLayer({ghosts,w,h,n}:{ghosts:Ghost[];w:number;h:number;n:number}){
 const canvas=useRef<HTMLCanvasElement|null>(null),worker=useRef<Worker|null>(null);
 const current=useRef({ghosts,w,h,n}),pending=useRef(false),dirty=useRef(false);
 const [ready,setReady]=useState(false);
 current.current={ghosts,w,h,n};
 const draw=()=>{if(!worker.current)return;if(pending.current){dirty.current=true;return;}pending.current=true;worker.current.postMessage(current.current);};
 useEffect(()=>{
  if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')return;
  let alive=true;
  try{
   const w=new Worker(new URL('./ghostTrace.worker.ts',import.meta.url),{type:'module'});worker.current=w;
   w.onmessage=e=>{
    if(!alive){e.data?.bitmap?.close();return;}
    pending.current=false;
    if(e.data?.error){setReady(false);w.terminate();worker.current=null;return;}
    const bitmap:ImageBitmap=e.data.bitmap,ctx=canvas.current?.getContext('2d');
    if(ctx){ctx.clearRect(0,0,canvas.current!.width,canvas.current!.height);ctx.drawImage(bitmap,0,0);setReady(true);}
    bitmap.close();if(dirty.current){dirty.current=false;draw();}
   };
   w.onerror=()=>{if(alive){setReady(false);w.terminate();worker.current=null;}};
   draw();
  }catch{setReady(false);}
  return()=>{alive=false;worker.current?.terminate();worker.current=null;pending.current=false;dirty.current=false;};
 },[]);
 useEffect(()=>{draw()},[ghosts,w,h,n]);
 return <g data-testid="inactive-track-traces" data-renderer={ready?'worker':'svg'}>
  {!ready&&ghosts.map(g=><GhostTrace key={g.id} id={g.id} pattern={g.pattern} muted={g.muted} highlight={g.highlight} n={n} w={w} h={h}/>)}
  {typeof Worker!=='undefined'&&typeof OffscreenCanvas!=='undefined'&&<foreignObject x="0" y="0" width={w} height={h} pointerEvents="none" opacity={ready?1:0}><canvas ref={canvas} width={w} height={h} style={{width:'100%',height:'100%',display:'block',pointerEvents:'none'}} aria-hidden="true"/></foreignObject>}
 </g>;
},(a,b)=>a.w===b.w&&a.h===b.h&&a.n===b.n&&sameGhosts(a.ghosts,b.ghosts));
export function HandPlayfield({gesture, leftNotes, frame, tracking,pitchNotes,pattern,currentFrame,playback=false,liveTakeover=false,sequencePosition=0,ghostPatterns=[]}: {gesture:GestureState;leftNotes:boolean;frame:FrameSize;tracking:boolean;pitchNotes?:readonly number[];pattern?:GestureSequence|null;currentFrame?:RoleFrame|null;playback?:boolean;liveTakeover?:boolean;sequencePosition?:number;ghostPatterns?:{id:number;pattern:GestureSequence;muted:boolean;highlight?:boolean}[]}) {
  const w = frame.width, h=frame.height;const patternId=useId().replace(/:/g,'');const n=pitchNotes?.length||12,step=w/n;const noteHand=leftNotes?gesture.leftHand:gesture.rightHand;const active=(!playback||liveTakeover)&&tracking&&noteHand?.isPinching?pitchCell(noteHand.x,n):-1;
  const trace=useMemo(()=>sequenceVisual(pattern,n,w,h),[pattern,n,w,h]);
  const cursor=gestureCell(currentFrame,n,w,h);
  const cursorOpacity=cursor?playback?durationOpacity(remainingInCell(trace.runs,cursor,sequencePosition)):durationOpacity(trace.cells.find(c=>cellId(c)===cellId(cursor))?.steps??0):0;
  return <svg data-testid="camera-playfield" className="a2-playfield-svg" role="img" aria-label="Full mirrored camera-coordinate hand tracking, landmarks only" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet">
    <rect x=".5" y=".5" width={w-1} height={h-1} rx="5" fill="#0e1013" stroke="#484c53" />
    <defs><pattern id={patternId} width={step} height={step} patternUnits="userSpaceOnUse"><path d={`M ${step} 0 L 0 0 0 ${step}`} fill="none" stroke="#343940" strokeWidth=".7" strokeOpacity=".65"/></pattern></defs>
    <rect data-testid="pitch-grid" data-note-cells={n} x="1" y="1" width={w-2} height={h-2} fill={`url(#${patternId})`}/>
    {pitchNotes?.map((midi,i)=><rect key={midi} x={i*step+.5} width={Math.max(.1,step-1)} y={h-5} height="4" fill={PITCH_COLORS[midi%12]} opacity={active===i?1:.45}/>)}
    <g data-testid="sequence-trail">{pitchNotes&&trace.cells.map(({i,j,steps})=><rect key={i+':'+j} data-sequence-cell={i+':'+j} data-dwell-steps={steps.toFixed(2)} x={i*step+.5} y={j*step+.5} width={Math.max(.1,step-1)} height={Math.max(.1,Math.min(step,h-j*step)-1)} fill={PITCH_COLORS[pitchNotes[i]%12]} fillOpacity={!liveTakeover&&cursor&&cursor.i===i&&cursor.j===j?0:durationOpacity(steps)} stroke={PITCH_COLORS[pitchNotes[i]%12]} strokeOpacity={Math.max(.3,durationOpacity(steps))}/>)}</g>
    <GhostLayer ghosts={ghostPatterns} n={n} w={w} h={h}/>
    {cursor&&!liveTakeover&&pitchNotes&&<rect className="a2-sequence-cursor" data-testid="sequence-playhead" x={cursor.i*step+.5} y={cursor.j*step+.5} width={Math.max(.1,step-1)} height={Math.max(.1,Math.min(step,h-cursor.j*step)-1)} fill={PITCH_COLORS[pitchNotes[cursor.i]%12]} fillOpacity={cursorOpacity} stroke="#fff" strokeWidth="1.5"/>}
    {active>=0&&pitchNotes&&<rect data-testid="live-note-stripe" x={active*step} width={step} y="0" height={h} fill={PITCH_COLORS[pitchNotes[active]%12]} fillOpacity=".16" stroke={PITCH_COLORS[pitchNotes[active]%12]} strokeOpacity=".65"/>}
    <line x1="1" x2={w-1} y1={h*.35} y2={h*.35} stroke="#62696e" strokeOpacity=".45"/><line x1="1" x2={w-1} y1={h*.65} y2={h*.65} stroke="#62696e" strokeOpacity=".45"/>
    {tracking && gesture.leftHand && <HandSkeleton hand={gesture.leftHand} role={leftNotes?'NOTES':'FX'} color={leftNotes?'#ffd54c':'#6ee7ad'} frame={frame} name="left" />}
    {tracking && gesture.rightHand && <HandSkeleton hand={gesture.rightHand} role={leftNotes?'FX':'NOTES'} color={leftNotes?'#6ee7ad':'#ffd54c'} frame={frame} name="right" />}
  </svg>;
}
