import {describe,it,expect,vi} from 'vitest';
import {AudioCheck,checkSeconds,pairRhythmClock,rhythmFreshAtClock,type CheckResult,type CheckStatus,type RhythmEvidence,type InputClock,type OutputClock} from '../audio/AudioCheck';
const pcm=new Float32Array(8*48000);
const result:CheckResult={kind:'harmony',state:'advisory',candidates:[{root:'D',scale:'Dorian',notes:[0,2,4,5,7,9,10]}],bpm:[],agreement:true};
describe('one-shot AudioCheck',()=>{
 it('caps capture to 8–24 seconds',()=>{expect(checkSeconds(120)).toBe(8);expect(checkSeconds(20)).toBe(24);expect(checkSeconds(0)).toBe(8);});
 it('collects once, analyzes once and never applies harmony',async()=>{
  const states:CheckStatus[]=[];const collect=vi.fn(async()=>({pcm,sampleRate:48000}));
  const analyze=vi.fn(async()=>result);const check=new AudioCheck(s=>states.push(s),collect,analyze,vi.fn(async()=>{}));
  await check.start('harmony',120);
  expect(collect).toHaveBeenCalledOnce();expect(analyze).toHaveBeenCalledOnce();
  expect(states.map(s=>s.phase)).toEqual(['capture','analyze','result']);
  expect(states[2].result).toEqual(result);
 });
 it('cancel during capture prevents analysis and drops old result',async()=>{
  const states:CheckStatus[]=[];let resolve!:(x:{pcm:Float32Array;sampleRate:number})=>void;
  const collect=vi.fn(()=>new Promise<{pcm:Float32Array;sampleRate:number}>(r=>resolve=r));const analyze=vi.fn(async()=>result);
  const check=new AudioCheck(s=>states.push(s),collect,analyze,vi.fn(async()=>{}));const run=check.start('harmony',120);
  check.cancel();resolve({pcm,sampleRate:48000});await run;expect(analyze).not.toHaveBeenCalled();expect(states.at(-1)?.phase).toBe('idle');
 });
 it('serializes jobs and discards stale canceled analysis',async()=>{
  const states:CheckStatus[]=[];let resolve!:(r:CheckResult)=>void;
  const collect=vi.fn(async()=>({pcm,sampleRate:48000}));const analyze=vi.fn(()=>new Promise<CheckResult>(r=>resolve=r));const cancel=vi.fn(async()=>{});
  const check=new AudioCheck(s=>states.push(s),collect,analyze,cancel);const task=check.start('harmony',120);
  await Promise.resolve();await check.start('bpm',120);check.cancel();resolve(result);await task;
  expect(collect).toHaveBeenCalledOnce();expect(analyze).toHaveBeenCalledOnce();expect(cancel).toHaveBeenCalledOnce();expect(states.at(-1)?.phase).toBe('idle');
 });
});

describe('capture-relative beat clock is diagnostic, never scheduling permission',()=>{
 const base=9007199254740991000n;
 const rhythm:RhythmEvidence={state:'advisory',sampleRate:48000,source:'dense-flux',pulseCandidates:[],tactus:{bpm:120,periodMs:500,phaseOffsetMs:0,gate:'provisional-alternate-accent'},beatOffsets:[0,24000,360000],lastSupportedOffset:360000,accentOffsets:[],meterHypothesis:null,downbeatOffsets:[],schedulingAllowed:false,reason:'no bar evidence'};
 const before:OutputClock={frame:100000,rate:48000,clockEpoch:'one',hostTimeValid:true,hostTicks:String(base)};
 const after:OutputClock={frame:493600,rate:48000,clockEpoch:'one',hostTimeValid:true,hostTicks:String(base+8200000000n)};
 const input:InputClock={version:1,sampleRate:48000,frames:384000,valid:true,discontinuities:0,lastOffset:379200,hostTimeNumer:1,hostTimeDenom:1,firstHostTicks:String(base+100000000n),lastHostTicks:String(base+8000000000n),firstSampleTime:0,lastSampleTime:379200};
 it('maps first-sample input offsets via common host ticks without Number precision or response time',()=>{
  const clock=pairRhythmClock(rhythm,input,before,after);
  expect(clock).toMatchObject({state:'paired-unverified',mappedBeatFrames:[104800,128800,464800],ageAtAnchorMs:600,validUntilFrame:560800,freshAtAnchor:true,deviceAlignmentProven:false,schedulingAllowed:false});
  const timed={...rhythm,clock};
  expect(rhythmFreshAtClock(timed,after)).toBe(true);
  expect(rhythmFreshAtClock(timed,{...after,frame:560801})).toBe(false);
  expect(rhythmFreshAtClock(timed,{...after,clockEpoch:'new'})).toBe(false);
  expect(rhythmFreshAtClock(timed,{...after,frame:100})).toBe(false);
 });
 it('rejects missing/gapped timestamps, host reset, sample-rate mismatch, drift, and out-of-window offsets',()=>{
  for(const clock of [
   pairRhythmClock(rhythm,{...input,valid:false},before,after),
   pairRhythmClock(rhythm,{...input,discontinuities:1},before,after),
   pairRhythmClock(rhythm,{...input,lastHostTicks:String(base+7000000000n)},before,after),
   pairRhythmClock(rhythm,input,before,{...after,clockEpoch:'new'}),
   pairRhythmClock(rhythm,input,before,{...after,rate:44100}),
   pairRhythmClock({...rhythm,beatOffsets:[384000]},input,before,after)
  ])expect(clock).toMatchObject({state:'unknown',schedulingAllowed:false});
 });
 it('expires from last supported capture beat, not slow CHECK completion',()=>{
  const delayed={...after,frame:733600,hostTicks:String(base+13200000000n)};
  const clock=pairRhythmClock(rhythm,input,before,delayed);
  expect(clock).toMatchObject({state:'paired-unverified',freshAtAnchor:false,schedulingAllowed:false,validUntilFrame:560800,ageAtAnchorMs:5600});
 });
 it('passes paired advisory through real AudioCheck lifecycle with no changes to global settings',async()=>{
  const states:CheckStatus[]=[];const collect=vi.fn(async()=>({pcm,sampleRate:48000,timing:input}));
  const analyze=vi.fn(async()=>({...result,rhythm}));const read=vi.fn().mockResolvedValueOnce(before).mockResolvedValueOnce(after);
  const check=new AudioCheck(s=>states.push(s),collect,analyze,vi.fn(async()=>{}),read);
  await check.start('harmony',120);
  expect(read).toHaveBeenCalledTimes(2);expect(states.at(-1)?.result?.rhythm?.clock?.mappedBeatFrames).toEqual([104800,128800,464800]);
  expect(states.at(-1)?.result?.rhythm?.clock?.schedulingAllowed).toBe(false);
 });
});
