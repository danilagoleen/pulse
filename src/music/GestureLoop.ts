import type {GestureState,HandData} from '../vision/HandTracker';
export type RolePoint={x:number;y:number;isPinching:boolean};
export type RoleFrame={notes:RolePoint|null;fx:RolePoint|null};
export type SequenceFrame=RoleFrame&{t:number};
export type GestureSequence={version:1;length:number;frames:SequenceFrame[]};
export type LoopMode='idle'|'recording'|'playing';
export type LoopSnapshot={mode:LoopMode;length:number;pattern:GestureSequence|null;step:number;position?:number;pendingLength?:number;cycle:number;current:RoleFrame|null};
const EMPTY:RoleFrame={notes:null,fx:null};
const key='pulse.gesture.sequence.v1';
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
export const clampLength=(n:number)=>Number.isFinite(n)?Math.max(1,Math.min(256,Math.round(n))):16;
const point=(h:HandData|null):RolePoint|null=>h?{x:clamp(h.x),y:clamp(h.y),isPinching:h.isPinching}:null;
export const captureRoles=(s:GestureState,leftNotes:boolean,holdFx:boolean):RoleFrame=>({notes:point(leftNotes?s.leftHand:s.rightHand),fx:holdFx?null:point(leftNotes?s.rightHand:s.leftHand)});
export function roleGesture(s:RoleFrame,leftNotes:boolean):GestureState{
 const hand=(p:RolePoint|null):HandData|null=>p?{...p,z:0}:null;
 return leftNotes?{leftHand:hand(s.notes),rightHand:hand(s.fx)}:{leftHand:hand(s.fx),rightHand:hand(s.notes)};
}
export function validateSequence(value:unknown):GestureSequence|null{
 try{
  const raw=value as GestureSequence|null;if(!raw||raw.version!==1||!Array.isArray(raw.frames)||raw.frames.length>20000||raw.length!==clampLength(raw.length))return null;
  const valid=(p:unknown):boolean=>p===null||(!!p&&typeof p==='object'&&Number.isFinite((p as RolePoint).x)&&Number.isFinite((p as RolePoint).y)&&(p as RolePoint).x>=0&&(p as RolePoint).x<=1&&(p as RolePoint).y>=0&&(p as RolePoint).y<=1&&typeof (p as RolePoint).isPinching==='boolean');
  let last=-1;for(const f of raw.frames){if(!Number.isFinite(f.t)||f.t<last||f.t<0||f.t>=raw.length||!valid(f.notes)||!valid(f.fx))return null;last=f.t;}
  return raw;
 }catch{return null;}
}
export function readSequence():GestureSequence|null{try{return validateSequence(JSON.parse(localStorage.getItem(key)||'null'));}catch{return null;}}
export function saveSequence(p:GestureSequence|null){try{if(p)localStorage.setItem(key,JSON.stringify(p));}catch{}}
export function frameAt(frames:readonly SequenceFrame[],t:number):RoleFrame{
 let lo=0,hi=frames.length-1,found=-1;
 while(lo<=hi){const m=(lo+hi)>>1;if(frames[m].t<=t){found=m;lo=m+1;}else hi=m-1;}
 return found<0?EMPTY:frames[found];
}
const equalPoint=(a:RolePoint|null,b:RolePoint|null)=>a===b||!!a&&!!b&&a.isPinching===b.isPinching&&Math.abs(a.x-b.x)<.003&&Math.abs(a.y-b.y)<.003;
const equalFrame=(a:RoleFrame,b:RoleFrame)=>equalPoint(a.notes,b.notes)&&equalPoint(a.fx,b.fx);
/** Replace a prefix, preserving the previously recorded not-yet-traversed tail. */
export function replacePrefix(base:readonly SequenceFrame[],draft:readonly SequenceFrame[],position:number,length:number):SequenceFrame[]{
 const result=draft.filter(f=>f.t<=position&&f.t<length);
 const boundary=position+.0001;
 if(boundary<length){
  const tail=frameAt(base,boundary);
  result.push({t:boundary,notes:tail.notes,fx:tail.fx});
  result.push(...base.filter(f=>f.t>boundary&&f.t<length));
 }
 return result;
}
export class SharedBeatTransport{
 private last:number;private steps=0;private bpm:number;
 constructor(private getBpm:()=>number,private clock:()=>number=()=>performance.now()){this.last=clock();this.bpm=this.safe();}
 private safe(){return Math.max(20,Math.min(300,this.getBpm()||120));}
 read(){const now=this.clock();this.steps+=Math.max(0,now-this.last)*this.bpm/15000;this.last=now;this.bpm=this.safe();return this.steps;}
 reset(){this.steps=0;this.last=this.clock();this.bpm=this.safe();}
}
export class GestureLoop{
 private mode:LoopMode='idle';private length=16;private pendingLength:number|undefined;private pattern:GestureSequence|null;private playback:GestureSequence|null=null;
 private timer:ReturnType<typeof setTimeout>|undefined;
 private nativePlayback=false;
 private nativeAnchor:{position:number;cycle:number;at:number;bpm:number}|null=null;
 private base:SequenceFrame[]=[];private draft:SequenceFrame[]=[];
 private position=0;private cycle=0;private last=0;private lastShared=0;private held:RoleFrame=EMPTY;private bpm=120;
 constructor(pattern:GestureSequence|null,private onSnapshot:(snapshot:LoopSnapshot)=>void,private onOutput:(frame:RoleFrame)=>void,private onBoundary:()=>void,private onSave:(pattern:GestureSequence)=>void,private getBpm:()=>number,private clock:()=>number=()=>performance.now(),private shared?:SharedBeatTransport,initialLength?:number){
  this.pattern=pattern;this.length=clampLength(initialLength??pattern?.length??16);this.refreshPlayback();
 }
 private refreshPlayback(){
  const source=this.pattern;if(!source){this.playback=null;return;}
  if(source.length===this.length){this.playback=source;return;}
  const frames=source.frames.filter(f=>f.t<this.length);
  // Extending adds empty space for new gestures, shrinking is nondestructive until explicit recording.
  if(source.length<this.length)frames.push({...EMPTY,t:source.length});
  this.playback={version:1,length:this.length,frames};
 }
 snapshot():LoopSnapshot{
  const p=this.mode==='recording'?{version:1 as const,length:this.length,frames:replacePrefix(this.base,this.draft,this.position,this.length)}:this.playback;
  return {mode:this.mode,length:this.length,pendingLength:this.pendingLength,pattern:p,step:Math.floor(this.position),position:this.position,cycle:this.cycle,current:this.mode==='playing'&&p?frameAt(p.frames,this.position):this.mode==='recording'?this.held:null};
 }
 /** Native phase remains the recording timebase too. A recent render
  * snapshot is extrapolated only over the camera/telemetry interval, never
  * from a second JS beat clock or from the beginning of the audition. */
 setNativePlayback(enabled:boolean){this.nativePlayback=enabled;if(!enabled)this.nativeAnchor=null;if(enabled&&this.timer!==undefined){clearTimeout(this.timer);this.timer=undefined;}}
 seedNativePhase(position:number,cycle:number,bpm:number,at=this.clock()){this.position=position;this.cycle=cycle;this.nativeAnchor={position,cycle,at,bpm};}
 hasNativePhase(){return !!this.nativeAnchor;}
 syncNativePhase(position:number,cycle:number,length:number,bpm=this.safeBpm()){
  if(!this.nativePlayback||this.mode==='idle'||!Number.isFinite(position))return;
  const oldCycle=this.cycle;
  if(length!==this.length){if(this.mode==='recording')return;this.length=clampLength(length);if(this.pendingLength===this.length)this.pendingLength=undefined;this.refreshPlayback();}
  const target=Math.max(0,Math.min(this.length-1e-8,position));this.nativeAnchor={position:target,cycle,at:this.clock(),bpm};
  if(this.mode==='recording'){this.advanceNativeTo(target,cycle);this.onSnapshot(this.snapshot());return;}
  this.position=target;this.cycle=cycle;
  if(oldCycle!==cycle)this.onBoundary();
  if(this.playback)this.onOutput(frameAt(this.playback.frames,this.position));this.onSnapshot(this.snapshot());
 }
 private advanceNativeTo(position:number,cycle:number){
  const steps=(cycle-this.cycle)*this.length+position-this.position;
  if(steps>0)this.advanceSteps(steps);
 }
 private estimateNative(){
  const a=this.nativeAnchor;if(!a)return;
  const elapsed=Math.max(0,Math.min(90,this.clock()-a.at));
  const total=a.position+elapsed*a.bpm/15000;
  this.advanceNativeTo(total%this.length,a.cycle+Math.floor(total/this.length));
 }
 isPlaying(){return this.mode==='playing';}
 isRunning(){return this.mode!=='idle';}
 isRecording(){return this.mode==='recording';}
 private alignStart(align:boolean){this.last=this.clock();this.bpm=this.safeBpm();this.lastShared=this.shared?.read()??0;const position=align?this.lastShared:0;this.position=position%this.length;this.cycle=Math.floor(position/this.length);}
 setLength(n:number){if(this.nativePlayback&&this.mode==='recording')return;const next=clampLength(n);if(this.mode==='idle'){this.length=next;this.pendingLength=undefined;this.refreshPlayback();}else{this.advance();this.pendingLength=next===this.length?undefined:next;}this.onSnapshot(this.snapshot());}
 startRecord(initial:RoleFrame=EMPTY,align=false){
  if(this.mode==='recording'){this.startPlay();return;}
  if(this.mode==='playing'){
   if(this.nativePlayback)this.estimateNative();else this.advance();
   this.base=[...(this.playback?.frames??[])];
   // Punch in at current position. Keep the existing prefix, replace only future traversed time.
   this.draft=[...this.base.filter(f=>f.t<this.position),{...initial,t:this.position}];
  }else{
   this.base=[...(this.playback?.frames??[])];
   if(this.nativePlayback)this.estimateNative();else this.alignStart(align);
   this.draft=[...this.base.filter(f=>f.t<this.position),{...initial,t:this.position}];
  }
  this.held=initial;this.mode='recording';
  this.onBoundary();this.onSnapshot(this.snapshot());this.schedule();
 }
 capture(frame:RoleFrame){
  if(this.mode!=='recording')return;const oldStep=Math.floor(this.position),oldCycle=this.cycle;this.advance();
  this.held=frame;
  const previous=this.draft[this.draft.length-1];
  if(!previous||!equalFrame(previous,frame)){
   if(previous&&Math.abs(previous.t-this.position)<.000001)this.draft[this.draft.length-1]={...frame,t:this.position};
   else this.draft.push({...frame,t:this.position});
   this.onSnapshot(this.snapshot());
  }else if(oldStep!==Math.floor(this.position)||oldCycle!==this.cycle)this.onSnapshot(this.snapshot());
 }
 startPlay(align=false){
  if(this.mode==='playing')return;
  if(this.mode==='recording'){
   this.advance();this.commitRecord();
   // Punch out without a phase reset: continue from this position and cycle.
   this.mode='playing';this.onBoundary();this.onOutput(frameAt(this.playback!.frames,this.position));this.onSnapshot(this.snapshot());this.schedule();return;
  }
  if(!this.playback?.frames.length)return;
  this.mode='playing';if(!this.nativePlayback)this.alignStart(align);
  this.onBoundary();this.onOutput(frameAt(this.playback!.frames,this.position));this.onSnapshot(this.snapshot());this.schedule();
 }
 private commitRecord(){
  const frames=replacePrefix(this.base,this.draft,this.position,this.length);
  this.pattern={version:1,length:this.length,frames};this.refreshPlayback();this.onSave(this.pattern);
 }
 stop(){
  if(this.timer!==undefined)clearTimeout(this.timer);this.timer=undefined;
  if(this.mode==='idle')return;
  const recording=this.mode==='recording';
  this.advance();
  if(recording)this.commitRecord();
  this.mode='idle';this.position=0;this.held=EMPTY;if(this.pendingLength!==undefined){this.length=this.pendingLength;this.pendingLength=undefined;this.refreshPlayback();}this.onBoundary();this.onSnapshot(this.snapshot());
 }
 loadPattern(pattern:GestureSequence|null,length?:number){if(this.mode!=='idle')throw Error('Stop before loading a pattern');if(pattern!==null&&!validateSequence(pattern))throw Error('Invalid gesture pattern');this.pattern=pattern;this.length=clampLength(length??pattern?.length??16);this.pendingLength=undefined;this.nativePlayback=false;this.nativeAnchor=null;this.position=0;this.cycle=0;this.held=EMPTY;this.base=[];this.draft=[];this.refreshPlayback();this.onSnapshot(this.snapshot());}
 dispose(){if(this.timer!==undefined)clearTimeout(this.timer);this.timer=undefined;this.mode='idle';}
 private safeBpm(){const b=this.getBpm();return Number.isFinite(b)?Math.max(20,Math.min(300,b)):120;}
 private advance(){
  if(this.nativePlayback){if(this.mode==='recording')this.estimateNative();return;}
  const now=this.clock(),elapsed=Math.max(0,now-this.last);this.last=now;
  const sharedNow=this.shared?.read();const steps=sharedNow===undefined?elapsed*this.bpm/15000:Math.max(0,sharedNow-this.lastShared);if(sharedNow!==undefined)this.lastShared=sharedNow;this.bpm=this.safeBpm();this.advanceSteps(steps);
 }
 private advanceSteps(steps:number){
  const total=this.position+steps;
  if(total>=this.length&&this.pendingLength!==undefined){
   const oldLength=this.length,remaining=total-oldLength,nextLength=this.pendingLength;
   if(this.mode==='recording'){
    // Finish the old pass at the exact boundary before resizing the next pass.
    this.pattern={version:1,length:oldLength,frames:this.draft.filter(f=>f.t<oldLength)};
    this.onSave(this.pattern);
   }
   this.length=nextLength;this.pendingLength=undefined;this.refreshPlayback();
   const wraps=Math.floor(remaining/this.length);
   this.cycle+=1+wraps;this.position=remaining%this.length;
   if(this.mode==='recording'){
    this.base=wraps?[{...this.held,t:0}]:[...(this.playback?.frames??[])];
    this.draft=[{...this.held,t:0}];
   }else if(this.mode==='playing')this.onBoundary();
   return;
  }
  if(total>=this.length){
   const wraps=Math.floor(total/this.length);this.cycle+=wraps;
   if(this.mode==='recording'){
    this.base=wraps===1?this.draft.filter(f=>f.t<this.length):[{...this.held,t:0}];
    this.draft=[{...this.held,t:0}];
   }else if(this.mode==='playing')this.onBoundary();
  }
  this.position=total%this.length;
 }
 private schedule(){
  if(this.nativePlayback)return;
  if(this.mode==='idle')return;
  if(this.timer!==undefined)clearTimeout(this.timer);
  // Wake on the next actual step boundary, not only on a fixed polling grid.
  // Poll at most every 20ms so live BPM/ARP edits are applied; subtract work already
  // spent since the last clock sample. A late tick jumps to the current phase.
  const untilStep=(Math.floor(this.position)+1-this.position)*15000/this.bpm;
  const delay=Math.max(1,Math.min(20,untilStep-Math.max(0,this.clock()-this.last)));
  this.timer=setTimeout(()=>{
   this.timer=undefined;if(this.mode==='idle')return;
   const step=Math.floor(this.position),cycle=this.cycle;const before=this.mode==='playing'&&this.playback?frameAt(this.playback.frames,this.position):null;this.advance();
   const current=this.mode==='playing'&&this.playback?frameAt(this.playback.frames,this.position):null;if(current)this.onOutput(current);
   if(step!==Math.floor(this.position)||cycle!==this.cycle||before!==current)this.onSnapshot(this.snapshot());
   this.schedule();
  },delay);
 }
}
