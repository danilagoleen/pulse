import {describe,it,expect,vi} from 'vitest';
import {AutoListen,AutoPcmRing,RollingRhythm,DownbeatTracker,AUTO_RATE,AUTO_WINDOW,AUTO_MEMORY,initialAutoListen,type AutoTiming,type AutoPacket,type AutoListenSnapshot} from '../audio/AutoListen';
import type {CheckResult,RhythmEvidence} from '../audio/AudioCheck';
const frames=192512;
const timing=(sequence:number,start=(sequence-1)*frames):AutoTiming=>({version:1,sequence,startOffset:start,frames,sampleRate:AUTO_RATE,sampleValid:true,hostValid:true,discontinuities:0,firstSampleTime:1000+start,lastSampleTime:1000+start+frames-4096,lastOffset:frames-4096});
function evidence(phaseMs=100,periodMs=500,last=15600):RhythmEvidence{
 return {state:'advisory',source:'dense-flux',sampleRate:AUTO_RATE,pulseCandidates:[],tactus:{bpm:60000/periodMs,periodMs,phaseOffsetMs:phaseMs,gate:'test'},beatOffsets:[],lastSupportedOffset:Math.round(last*48),accentOffsets:[],meterHypothesis:null,downbeatOffsets:[],schedulingAllowed:false,reason:'fixture'};
}
describe('AUTO rolling PCM bounded memory',()=>{
 it('keeps up to 48s, takes one overlapping contiguous input interval, no file or independent capture',()=>{
  const ring=new AutoPcmRing();
  for(let i=1;i<=14;i++)expect(ring.append(timing(i),new Float32Array(frames).fill(i))).toBe(false);
  expect(ring.frames).toBeLessThanOrEqual(AUTO_MEMORY);expect(ring.sampleClockTrusted).toBe(true);
  const w=ring.latest()!;expect(w.pcm.length).toBe(AUTO_WINDOW);expect(w.end-w.start).toBe(AUTO_WINDOW);
  expect(w.end).toBe(frames*14);expect(w.pcm.at(-1)).toBe(14);expect(ring.gaps).toBe(0);
 });
 it('detects dropped packet and real sample-clock gap, resets evidence instead of silently joining',()=>{
  const ring=new AutoPcmRing();
  for(let i=1;i<=4;i++)ring.append(timing(i),new Float32Array(frames));
  expect(ring.latest()).toBeTruthy();
  expect(ring.append(timing(6),new Float32Array(frames))).toBe(true);expect(ring.gaps).toBe(1);expect(ring.latest()).toBeNull();
  expect(ring.append({...timing(7),firstSampleTime:timing(7).firstSampleTime!+10,lastSampleTime:timing(7).lastSampleTime!+10},new Float32Array(frames))).toBe(true);
  expect(ring.gaps).toBe(2);expect(ring.latest()).toBeNull();
 });
 it('retains contiguous byte-order advisory PCM if timestamp flags absent, no sample-clock trust',()=>{
  const ring=new AutoPcmRing();
  for(let i=1;i<=4;i++)ring.append({...timing(i),sampleValid:false,hostValid:false},new Float32Array(frames));
  expect(ring.latest()?.sampleClockTrusted).toBe(false);expect(ring.frames).toBeGreaterThanOrEqual(AUTO_WINDOW);
 });
});
describe('long rolling beat predictions',()=>{
 it('updates only from new supported observations, corroborates and rejects drift, then re-acquires without fake bar',()=>{
  const tracker=new RollingRhythm();let end=16*AUTO_RATE;
  tracker.observe(evidence(),0,end,true);expect(tracker.snapshot(end).state).toBe('candidate');
  // Same overlapping evidence cannot increase confidence.
  tracker.observe(evidence(),0,end,true);expect(tracker.snapshot(end).observations).toBe(1);
  for(let i=1;i<=6;i++){const start=i*8*AUTO_RATE;end=start+16*AUTO_RATE;tracker.observe(evidence(100+(i%2?4:-2),500,15600),start,end,true);}
  let state=tracker.snapshot(end);expect(state.state).toBe('consistent');expect(state.observations).toBe(7);expect(state.predictedNextSample).toBeGreaterThan(end);expect(Math.abs(state.innovationMs!)).toBeLessThan(10);
  const changedStart=7*8*AUTO_RATE;end=changedStart+16*AUTO_RATE;
  tracker.observe(evidence(234,500,15734),changedStart,end,true);state=tracker.snapshot(end);expect(state.state).toBe('candidate');expect(state.rejected).toBe(1);expect(state.observations).toBe(1);
  tracker.observe(undefined,8*8*AUTO_RATE,80*AUTO_RATE,true);expect(tracker.snapshot(80*AUTO_RATE).state).not.toBe('consistent');
  tracker.observe(undefined,9*8*AUTO_RATE,88*AUTO_RATE,true);expect(tracker.snapshot(88*AUTO_RATE).state).toBe('unknown');
 });
 it('invalid sample clock and stale evidence cannot predict or establish continuity',()=>{
  const tracker=new RollingRhythm();tracker.observe(evidence(),0,16*AUTO_RATE,false);expect(tracker.snapshot(16*AUTO_RATE).predictedNextSample).toBeNull();
  tracker.observe(evidence(),0,16*AUTO_RATE,true);expect(tracker.snapshot(30*AUTO_RATE).state).toBe('unknown');
 });
});
describe('explicit AUTO lifecycle and nonblocking rolling worker',()=>{
 function packet(i:number):AutoPacket{
  const buffer=Buffer.alloc(frames*4);
  return {sampleRate:AUTO_RATE,pcmBase64:buffer.toString('base64'),timing:timing(i)};
 }
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 it('does not open input before toggle, one start and continuous reads while worker pending, stops and discards old result',async()=>{
  const updates:AutoListenSnapshot[]=[];let pendingRead:((p:AutoPacket)=>void)|undefined;
  let resolveAnalyze:((r:CheckResult)=>void)|undefined;
  const dep={start:vi.fn(async()=>{}),read:vi.fn(()=>new Promise<AutoPacket>(r=>{pendingRead=r;})),stop:vi.fn(async()=>{}),cancel:vi.fn(async()=>{}),
   analyze:vi.fn(()=>new Promise<CheckResult>(r=>{resolveAnalyze=r;}))};
  const auto=new AutoListen(s=>updates.push(s),dep);
  expect(auto.snapshot).toEqual(initialAutoListen());expect(dep.start).not.toHaveBeenCalled();expect(dep.read).not.toHaveBeenCalled();
  await auto.start();expect(dep.start).toHaveBeenCalledOnce();
  for(let i=1;i<=4;i++){pendingRead!(packet(i));await flush();}
  expect(dep.analyze).toHaveBeenCalledOnce();expect(auto.snapshot.phase).toBe('analyzing');
  for(let i=5;i<=7;i++){pendingRead!(packet(i));await flush();}
  expect(dep.analyze).toHaveBeenCalledOnce();expect(auto.snapshot.capturedSeconds).toBeGreaterThan(28);
  expect(dep.start).toHaveBeenCalledOnce();
  await auto.stop();expect(dep.stop).toHaveBeenCalledOnce();expect(dep.cancel).toHaveBeenCalledOnce();expect(auto.snapshot.enabled).toBe(false);
  resolveAnalyze!({kind:'bpm',state:'advisory',candidates:[],bpm:[120],agreement:false,rhythm:evidence()});await flush();
  expect(auto.snapshot.phase).toBe('off');expect(auto.snapshot.latestBpm).toEqual([]);
 });
 it('stop while starting cannot silently leave native process running, failed stop remains visibly enabled',async()=>{
  let resolveStart!:()=>void;
  const dep={start:vi.fn(()=>new Promise<void>(r=>{resolveStart=r;})),read:vi.fn(()=>new Promise<AutoPacket>(()=>{})),stop:vi.fn(async()=>{}),cancel:vi.fn(async()=>{}),analyze:vi.fn(async()=>({kind:'bpm' as const,state:'unknown' as const,candidates:[],bpm:[],agreement:false}))};
  const auto=new AutoListen(()=>{},dep);const start=auto.start(),stop=auto.stop();expect(auto.snapshot.phase).toBe('stopping');resolveStart();await Promise.all([start,stop]);expect(dep.stop).toHaveBeenCalled();expect(dep.read).not.toHaveBeenCalled();expect(auto.active).toBe(false);
  const broken={...dep,start:vi.fn(async()=>{}),stop:vi.fn(async()=>{throw Error('device busy');})};
  const again=new AutoListen(()=>{},broken);await again.start();await expect(again.stop()).rejects.toThrow();expect(again.snapshot).toMatchObject({enabled:true,phase:'error'});expect(again.active).toBe(true);
 });
});

describe('native user downbeat prior, independent evidence and no scheduling',()=>{
 it('maps native host timestamps with BigInt precision, refuses untrusted packets',()=>{
  const ring=new AutoPcmRing(),base=9007199254740991000n;
  const t={...timing(1),firstHostTicks:String(base),lastHostTicks:String(base+BigInt(Math.round((frames-4096)*1e9/AUTO_RATE))),hostTimeNumer:1,hostTimeDenom:1};
  ring.append(t,new Float32Array(frames));
  expect(ring.mapHostTicks(String(base+500000000n))).toBe(24000);
  expect(ring.mapHostTicks(String(base-1n))).toBeNull();
  expect(ring.mapHostTicks(String(base+5000000000n))).toBeNull();
  const uncertain=new AutoPcmRing();uncertain.append({...t,hostValid:false},new Float32Array(frames));expect(uncertain.mapHostTicks(String(base+500000000n))).toBeNull();
 });
 it('supports a user prior on the beat without making up meter; separately rejects the wrong bar polarity',()=>{
  const tracker=new DownbeatTracker();tracker.tap('9007199254740991000');tracker.mapped(4800+48*55);
  tracker.observe(evidence(),0,16*AUTO_RATE,true);
  expect(tracker.snapshot(16*AUTO_RATE)).toMatchObject({state:'beat-supported',tapSample:7440,refinedSample:4800,meter:null,schedulingAllowed:false,source:'user-tap'});
  const bar={...evidence(),structuralAdvisory:{state:'advisory-combined',meter:4,downbeatOffsets:[4800,100800,196800],candidates:[],advisoryOnly:true as const}};
  tracker.observe(bar,8*AUTO_RATE,24*AUTO_RATE,true);expect(tracker.snapshot(24*AUTO_RATE)).toMatchObject({state:'bar-supported',meter:4,observations:2});
  const wrong={...bar,structuralAdvisory:{...bar.structuralAdvisory,downbeatOffsets:[52800,148800,244800]}};
  tracker.observe(wrong,16*AUTO_RATE,32*AUTO_RATE,true);expect(tracker.snapshot(32*AUTO_RATE)).toMatchObject({state:'rejected',meter:null,refinedSample:null,schedulingAllowed:false});
 });
 it('rejects incompatible tempo, stale independent evidence, and blocked native mapping',()=>{
  const t=new DownbeatTracker();t.tap('123');t.mapped(4800);t.observe(evidence(),0,16*AUTO_RATE,true);
  expect(t.snapshot(30*AUTO_RATE).state).toBe('stale');
  t.observe(evidence(100,490,15780),8*AUTO_RATE,24*AUTO_RATE,true);expect(t.snapshot(24*AUTO_RATE).state).toBe('rejected');
  t.tap('124',0);expect(t.snapshot(13*AUTO_RATE).state).toBe('rejected');
 });
});

it('AUTO controller invokes native tap only for a live session and maps it after actual packet arrival',async()=>{
 let resolveRead!:(p:AutoPacket)=>void;const base=9007199254740991000n;
 const deps={start:vi.fn(async()=>{}),read:vi.fn(()=>new Promise<AutoPacket>(r=>{resolveRead=r;})),stop:vi.fn(async()=>{}),cancel:vi.fn(async()=>{}),tap:vi.fn(async()=>({hostTicks:String(base+500000000n)})),analyze:vi.fn(async()=>({kind:'bpm' as const,state:'unknown' as const,candidates:[],bpm:[],agreement:false}))};
 const listener=new AutoListen(()=>{},deps);await listener.tapDownbeat();expect(deps.tap).not.toHaveBeenCalled();
 await listener.start();await listener.tapDownbeat();expect(listener.snapshot.downbeat.state).toBe('pending');
 resolveRead({sampleRate:AUTO_RATE,pcmBase64:Buffer.alloc(frames*4).toString('base64'),timing:{...timing(1),firstHostTicks:String(base),lastHostTicks:String(base+BigInt(Math.round((frames-4096)*1e9/AUTO_RATE))),hostTimeNumer:1,hostTimeDenom:1}});
 await new Promise(resolve=>setTimeout(resolve,0));expect(listener.snapshot.downbeat).toMatchObject({state:'user-anchor',tapSample:24000,source:'user-tap',schedulingAllowed:false});
 await listener.stop();expect(listener.snapshot.downbeat.state).toBe('unknown');await listener.tapDownbeat();expect(deps.tap).toHaveBeenCalledOnce();
});
