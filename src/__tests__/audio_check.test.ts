import {describe,it,expect,vi} from 'vitest';
import {AudioCheck,checkSeconds,type CheckResult,type CheckStatus} from '../audio/AudioCheck';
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
