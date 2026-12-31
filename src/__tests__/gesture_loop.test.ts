import {afterEach,describe,expect,it,vi} from 'vitest';
import {GestureLoop,SharedBeatTransport,captureRoles,roleGesture,frameAt,replacePrefix,clampLength,type RoleFrame,type GestureSequence} from '../music/GestureLoop';
import {quantizePerformanceNote} from '../music/pitchRange';
const f=(x:number,y=.2,isPinching=true):RoleFrame=>({notes:{x,y,isPinching},fx:null});
const empty:RoleFrame={notes:null,fx:null};
afterEach(()=>vi.useRealTimers());
describe('relative gesture loop',()=>{
 it('uses role coordinates, not the physical hand or landmarks',()=>{
  const l={x:.2,y:.3,z:0,isPinching:true,landmarks:[{x:0,y:0,z:0}]},r={x:.8,y:.6,z:0,isPinching:false};
  expect(captureRoles({leftHand:l,rightHand:r},true,false)).toEqual({notes:{x:.2,y:.3,isPinching:true},fx:{x:.8,y:.6,isPinching:false}});
  const roles=captureRoles({leftHand:l,rightHand:r},true,true);expect(roles.fx).toBeNull();expect(roleGesture(roles,false).rightHand?.x).toBe(.2);expect(roleGesture(roles,false).leftHand).toBeNull();
 });
 it('retains continuous positions and reinterprets pitch without changing the pattern',()=>{
  const p:GestureSequence={version:1,length:16,frames:[{t:0,...f(.3)},{t:1.2,...empty},{t:2.75,...f(.7,.85)}]};
  const original=JSON.stringify(p);const a=frameAt(p.frames,.5).notes!.x;
  expect([a,.01,.7].map(x=>quantizePerformanceNote(x,'8B','Ionian (Major)',0,3))).not.toEqual([a,.01,.7].map(x=>quantizePerformanceNote(x,'2B','Ionian (Major)',0,3)));expect(frameAt(p.frames,2).notes).toBeNull();expect(frameAt(p.frames,3).notes!.y).toBe(.85);expect(JSON.stringify(p)).toBe(original);
 });
 it('prefix replacement leaves the unvisited tail and inserts its state at boundary',()=>{
  const base=[{t:0,...f(.1)},{t:2,...f(.8)},{t:3,...empty}];
  const next=replacePrefix(base,[{t:0,...f(.5)}],1,4);
  expect(frameAt(next,.7).notes?.x).toBe(.5);expect(frameAt(next,1.1).notes?.x).toBe(.1);expect(frameAt(next,2.4).notes?.x).toBe(.8);expect(frameAt(next,3.2).notes).toBeNull();
 });
 it('records through wrap, replaces current prefix, stops and preserves tail',()=>{
  vi.useFakeTimers();let p:GestureSequence|null=null;const edge=vi.fn(),out=vi.fn(),snap=vi.fn();
  const loop=new GestureLoop(null,snap,out,edge,x=>p=x,()=>120);loop.setLength(4);loop.startRecord(f(.1));vi.advanceTimersByTime(200);loop.capture(f(.8));vi.advanceTimersByTime(300);expect(loop.snapshot().cycle).toBe(1);
  loop.capture(f(.4));vi.advanceTimersByTime(60);loop.stop();expect(p).not.toBeNull();const saved=p as unknown as GestureSequence;expect(frameAt(saved.frames,.2).notes?.x).toBe(.4);expect(frameAt(saved.frames,1.9).notes?.x).toBe(.8);expect(saved.length).toBe(4);expect(vi.getTimerCount()).toBe(0);expect(out).not.toHaveBeenCalled();
 });
 it('replays roles continuously at current tempo and cancels on stop',()=>{
  vi.useFakeTimers();let bpm=120;const out=vi.fn(),edge=vi.fn(),snap=vi.fn(),save=vi.fn();const p:GestureSequence={version:1,length:4,frames:[{t:0,...f(.1)},{t:1,...f(.8)},{t:2,...empty}]};const original=JSON.stringify(p);
  const loop=new GestureLoop(p,snap,out,edge,save,()=>bpm);loop.startPlay();expect(out.mock.calls[0][0].notes.x).toBe(.1);vi.advanceTimersByTime(140);expect(out.mock.calls[out.mock.calls.length-1][0].notes.x).toBe(.8);bpm=240;vi.advanceTimersByTime(90);expect(out.mock.calls[out.mock.calls.length-1][0].notes).toBeNull();vi.advanceTimersByTime(160);expect(loop.snapshot().cycle).toBeGreaterThanOrEqual(1);loop.stop();const count=out.mock.calls.length;vi.advanceTimersByTime(700);expect(out.mock.calls.length).toBe(count);expect(vi.getTimerCount()).toBe(0);expect(JSON.stringify(p)).toBe(original);expect(save).not.toHaveBeenCalled();
 });
 it('bounds length from 1 to 256 and never queues missed steps in a burst',()=>{
  vi.useFakeTimers();expect([clampLength(0),clampLength(999),clampLength(NaN)]).toEqual([1,256,16]);const out=vi.fn(),edge=vi.fn();let now=0;const loop=new GestureLoop({version:1,length:1,frames:[{t:0,...f(.2)}]},vi.fn(),out,edge,vi.fn(),()=>300,()=>now);loop.startPlay();now=1200;vi.advanceTimersByTime(20);expect(loop.snapshot().cycle).toBe(24);expect(out).toHaveBeenCalledTimes(2);expect(vi.getTimerCount()).toBe(1);loop.stop();expect(vi.getTimerCount()).toBe(0);
 });
});

it('punches in and out without losing previous prefix or future tail, or resetting playhead',()=>{
 vi.useFakeTimers();let saved:GestureSequence|null=null;
 const p:GestureSequence={version:1,length:8,frames:[{t:0,...f(.1)},{t:2,...f(.2)},{t:4,...f(.8)},{t:6,...empty}]};
 const loop=new GestureLoop(p,vi.fn(),vi.fn(),vi.fn(),v=>saved=v,()=>120);
 loop.startPlay();vi.advanceTimersByTime(300);expect(loop.snapshot().step).toBe(2);
 loop.startRecord(f(.6));expect(loop.snapshot().mode).toBe('recording');expect(loop.snapshot().step).toBe(2);
 vi.advanceTimersByTime(100);loop.capture(f(.7));vi.advanceTimersByTime(60);loop.startRecord();
 expect(loop.snapshot().mode).toBe('playing');expect(loop.snapshot().step).toBe(3);
 const result=saved as unknown as GestureSequence;expect(frameAt(result.frames,1).notes?.x).toBe(.1);expect(frameAt(result.frames,2.8).notes?.x).toBe(.6);expect(frameAt(result.frames,3.4).notes?.x).toBe(.7);expect(frameAt(result.frames,4.5).notes?.x).toBe(.8);expect(frameAt(result.frames,6.5).notes).toBeNull();expect(vi.getTimerCount()).toBe(1);loop.stop();expect(vi.getTimerCount()).toBe(0);
});

it.each([120,300])('updates the visible counter on step boundaries at %s BPM',bpm=>{
 vi.useFakeTimers();const updates:{step:number;at:number}[]=[];const loop=new GestureLoop({version:1,length:16,frames:[{t:0,...f(.2)}]},s=>{if(s.mode==='playing')updates.push({step:s.step,at:performance.now()})},vi.fn(),vi.fn(),vi.fn(),()=>bpm);
 loop.startPlay();const origin=updates[0].at,stepMs=15000/bpm;vi.advanceTimersByTime(stepMs*8+2);
 const steps=updates.filter((u,i)=>i===0||u.step!==updates[i-1].step);
 expect(steps.length).toBe(9);for(const u of steps)expect(Math.abs(u.at-origin-u.step*stepMs)).toBeLessThanOrEqual(2);
 expect(vi.getTimerCount()).toBe(1);loop.stop();expect(vi.getTimerCount()).toBe(0);
});

it('publishes counter updates when a stationary camera frame crosses a step before the timer',()=>{
 vi.useFakeTimers();let now=0;const snap=vi.fn();const loop=new GestureLoop(null,snap,vi.fn(),vi.fn(),vi.fn(),()=>120,()=>now);
 loop.startRecord(f(.2));now=125;loop.capture(f(.2));expect(snap.mock.calls[snap.mock.calls.length-1][0].step).toBe(1);loop.stop();expect(vi.getTimerCount()).toBe(0);
});

it('two tracks share musical phase; punching in track 2 leaves track 1 running',()=>{
 vi.useFakeTimers();let bpm=120;const clock=new SharedBeatTransport(()=>bpm);
 const p:GestureSequence={version:1,length:16,frames:[{t:0,...f(.1)},{t:8,...f(.6)}]};
 const out1=vi.fn(),out2=vi.fn(),boundary1=vi.fn(),boundary2=vi.fn();
 const a=new GestureLoop(p,vi.fn(),out1,boundary1,vi.fn(),()=>bpm,()=>performance.now(),clock);
 const b=new GestureLoop(null,vi.fn(),out2,boundary2,vi.fn(),()=>bpm,()=>performance.now(),clock);
 clock.reset();a.startPlay(true);vi.advanceTimersByTime(525);b.startRecord(f(.9),true);
 expect(a.snapshot().step).toBe(4);expect(b.snapshot().step).toBe(4);const count=out1.mock.calls.length;vi.advanceTimersByTime(400);
 expect(a.snapshot().step).toBe(b.snapshot().step);expect(out1.mock.calls.length).toBeGreaterThan(count);expect(boundary1).toHaveBeenCalledTimes(1);b.startPlay(true);
 bpm=240;vi.advanceTimersByTime(300);expect(Math.abs(a.snapshot().step-b.snapshot().step)).toBeLessThanOrEqual(1);a.stop();b.stop();expect(vi.getTimerCount()).toBe(0);
});

it('uses the chosen length on Play without rewriting the recorded source, including shrink and restore',()=>{
 vi.useFakeTimers();const p:GestureSequence={version:1,length:16,frames:[{t:0,...f(.1)},{t:12,...f(.8)}]};const save=vi.fn();
 const l=new GestureLoop(p,vi.fn(),vi.fn(),vi.fn(),save,()=>120);
 l.setLength(32);l.startPlay();expect(l.snapshot().length).toBe(32);
 expect(frameAt(l.snapshot().pattern!.frames,17).notes).toBeNull();
 l.stop();l.setLength(8);l.startPlay();expect(l.snapshot().length).toBe(8);expect(l.snapshot().pattern!.frames.every(x=>x.t<8)).toBe(true);
 l.stop();l.setLength(16);expect(frameAt(l.snapshot().pattern!.frames,13).notes?.x).toBe(.8);expect(save).not.toHaveBeenCalled();
});
it('queues length changes until the local wrap without shifting the other lane',()=>{
 vi.useFakeTimers();const shared=new SharedBeatTransport(()=>120);
 const p:GestureSequence={version:1,length:16,frames:[{t:0,...f(.1)},{t:8,...f(.8)}]};
 const a=new GestureLoop(p,vi.fn(),vi.fn(),vi.fn(),vi.fn(),()=>120,()=>performance.now(),shared);
 const b=new GestureLoop({...p,length:32},vi.fn(),vi.fn(),vi.fn(),vi.fn(),()=>120,()=>performance.now(),shared);
 a.startPlay(true);b.startPlay(true);vi.advanceTimersByTime(1000);
 a.setLength(32);expect(a.snapshot().pendingLength).toBe(32);expect(a.snapshot().length).toBe(16);
 vi.advanceTimersByTime(999);expect(a.snapshot().length).toBe(16);
 vi.advanceTimersByTime(5);expect(a.snapshot().length).toBe(32);expect(a.snapshot().pendingLength).toBeUndefined();expect(a.snapshot().step).toBe(0);
 expect(b.snapshot().step).toBe(16);a.stop();b.stop();
});
it('applies pending length in a record wrap and keeps the new recording on punch-out',()=>{
 vi.useFakeTimers();const save=vi.fn();const l=new GestureLoop(null,vi.fn(),vi.fn(),vi.fn(),save,()=>120);
 l.setLength(4);l.startRecord(f(.1));vi.advanceTimersByTime(250);l.setLength(8);expect(l.snapshot().length).toBe(4);
 vi.advanceTimersByTime(255);expect(l.snapshot().length).toBe(8);expect(l.snapshot().pendingLength).toBeUndefined();
 l.capture(f(.8));vi.advanceTimersByTime(150);l.startPlay();expect(l.snapshot().mode).toBe('playing');expect(l.snapshot().length).toBe(8);
 expect(save.mock.calls.at(-1)?.[0].length).toBe(8);l.stop();
});

it('native phase drives visual frames without a WebKit polling timer',()=>{
 vi.useFakeTimers();const src:GestureSequence={version:1,length:16,frames:[{t:0,...f(.2)},{t:8,...f(.8)}]};
 const snap=vi.fn(),output=vi.fn(),boundary=vi.fn(),save=vi.fn();const loop=new GestureLoop(src,snap,output,boundary,save,()=>120);
 loop.setNativePlayback(true);loop.startPlay();expect(vi.getTimerCount()).toBe(0);
 loop.syncNativePhase(8.25,3,16);expect(loop.snapshot().position).toBe(8.25);expect(loop.snapshot().cycle).toBe(3);expect(loop.snapshot().current?.notes?.x).toBe(.8);
 vi.advanceTimersByTime(3300);expect(loop.snapshot().position).toBe(8.25);expect(save).not.toHaveBeenCalled();
 loop.stop();expect(vi.getTimerCount()).toBe(0);
});

it('native punch-in starts at the current phase without a new timer, preserves the audition prefix and future tail',()=>{
 let now=0;const save=vi.fn(),out=vi.fn();
 const p:GestureSequence={version:1,length:8,frames:[{t:0,...f(.1)},{t:2,...f(.2)},{t:4,...f(.8)},{t:6,...empty}]};
 const loop=new GestureLoop(p,vi.fn(),out,vi.fn(),save,()=>120,()=>now);
 loop.setNativePlayback(true);loop.startPlay();loop.syncNativePhase(2.2,3,8,120);
 now=25;loop.startRecord(f(.6));expect(loop.snapshot().position).toBeCloseTo(2.4);
 now=50;loop.syncNativePhase(2.6,3,8,120);loop.capture(f(.7));
 now=100;loop.syncNativePhase(3,3,8,120);
 loop.startPlay();const result=save.mock.calls.at(-1)![0] as GestureSequence;
 expect(loop.snapshot().position).toBeCloseTo(3);expect(loop.snapshot().cycle).toBe(3);
 expect(frameAt(result.frames,2.3).notes?.x).toBe(.2);
 expect(frameAt(result.frames,2.5).notes?.x).toBe(.6);
 expect(frameAt(result.frames,2.8).notes?.x).toBe(.7);
 expect(frameAt(result.frames,4.5).notes?.x).toBe(.8);
 expect(p.frames[1].notes?.x).toBe(.2);
});
it('native punch recording spans wrap on the real phase, then preserves the untraversed tail',()=>{
 let now=0;const save=vi.fn();
 const p:GestureSequence={version:1,length:4,frames:[{t:0,...f(.1)},{t:1,...f(.2)},{t:2,...f(.3)}]};
 const loop=new GestureLoop(p,vi.fn(),vi.fn(),vi.fn(),save,()=>120,()=>now);
 loop.setNativePlayback(true);loop.startPlay();loop.syncNativePhase(3.4,5,4,120);loop.startRecord(f(.7));
 now=80;loop.syncNativePhase(.1,6,4,120);loop.capture(f(.8));
 now=130;loop.syncNativePhase(.5,6,4,120);loop.startPlay();
 const result=save.mock.calls.at(-1)![0] as GestureSequence;
 expect(frameAt(result.frames,.3).notes?.x).toBe(.8);expect(frameAt(result.frames,1.5).notes?.x).toBe(.2);expect(frameAt(result.frames,3.8).notes?.x).toBe(.7);
});
