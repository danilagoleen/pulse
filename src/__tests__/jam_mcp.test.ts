import {describe,it,expect,vi} from 'vitest';
import {parseJamRequest,makeJamPattern,ownsJamTrack,grantJamTrack,canReplaceJamPattern,revokeEditedJamTrack,setJamHarmony,JamCheckSession} from '../music/JamMcp';
import {AudioCheck,type CheckResult} from '../audio/AudioCheck';
import {normalizeHarmony} from '../music/HarmonyScope';
import {validateSequence} from '../music/GestureLoop';
describe('Jam MCP scope',()=>{
 it('rejects overlapping, out-of-scale, invalid track and arbitrary operations',()=>{
  expect(()=>parseJamRequest({op:'load',track:0,length:16,notes:[]})).toThrow();
  expect(()=>parseJamRequest({op:'shell',track:1})).toThrow();
  expect(()=>parseJamRequest({op:'load',track:1,length:16,notes:[{step:0,duration:2,midi:60},{step:1,duration:2,midi:62}]})).toThrow();
  expect(()=>makeJamPattern(16,[{step:0,duration:2,midi:61}],[60,62])).toThrow();
 });
 it('builds a validated relative gesture pattern, no FX',()=>{
  const r=parseJamRequest({op:'load',track:12,length:16,notes:[{step:0,duration:2,midi:60},{step:4,duration:3,midi:64,mode:'legato'}]});
  if(r.op!=='load')throw Error();
  const p=makeJamPattern(r.length,r.notes,[60,62,64]);expect(validateSequence(p)).toBeTruthy();
  expect(p.frames[0].notes?.x).toBeCloseTo(1/6);expect(p.frames[1].notes).toBeNull();expect(p.frames.every(f=>f.fx===null)).toBe(true);
  const m=new Map([[r.track,p]]);expect(ownsJamTrack(m,11,p)).toBe(true);expect(ownsJamTrack(m,11,structuredClone(p))).toBe(false);expect(ownsJamTrack(m,0,null)).toBe(false);
 });
 it('explicitly grants an existing stopped pattern without clearing, never grants or replaces live lanes',()=>{
  const saved=makeJamPattern(16,[{step:0,duration:2,midi:60}],[60]);
  const other=makeJamPattern(16,[{step:0,duration:2,midi:62}],[62]);
  const grants=new Map<number,typeof saved|null>();
  expect(()=>grantJamTrack(grants,11,saved,false)).toThrow('stopped');
  expect(grants.size).toBe(0);
  grantJamTrack(grants,11,saved,true);
  expect(grants.get(11)).toBe(saved);expect(saved.frames.length).toBe(2);
  expect(canReplaceJamPattern(grants,11,saved,true)).toBe(true);
  expect(canReplaceJamPattern(grants,11,saved,false)).toBe(false);
  expect(canReplaceJamPattern(grants,0,other,true)).toBe(false);
  expect(canReplaceJamPattern(grants,11,structuredClone(saved),true)).toBe(false);
  expect(revokeEditedJamTrack(grants,11,structuredClone(saved))).toBe(true);
  expect(canReplaceJamPattern(grants,11,saved,true)).toBe(false);
  grantJamTrack(grants,11,saved,true);
  expect(revokeEditedJamTrack(grants,11,saved,true)).toBe(true);
  expect(ownsJamTrack(grants,11,saved)).toBe(false);
  grantJamTrack(grants,11,null,true);
  revokeEditedJamTrack(grants,11,saved);
  expect(ownsJamTrack(grants,11,null)).toBe(false);
 });
 it('changes only explicitly chosen track harmony',()=>{
  const h=normalizeHarmony(null),next=setJamHarmony(h,11,'7A','Dorian');expect(next.global).toBe(h.global);expect(next.overrides.slice(0,11)).toEqual(h.overrides.slice(0,11));expect(next.overrides[11]).toEqual({camelot:'7A',scale:'Dorian'});
 });
});

describe('MCP Check lifecycle',()=>{
 const detected:CheckResult={kind:'harmony',state:'advisory',candidates:[{root:'D',scale:'Dorian',notes:[0,2,4,5,7,9,10],fit:97}],bpm:[120,60,240],agreement:false};
 it('external entry is an explicit ID, not an implicit change to normal native play',()=>{
  expect(parseJamRequest({op:'play',track:12})).toMatchObject({op:'play',track:11});
  expect(parseJamRequest({op:'play',track:12,externalCheckRequestId:7})).toEqual({op:'play',track:11,externalCheckRequestId:7});
  expect(()=>parseJamRequest({op:'play',track:12,externalCheckRequestId:0})).toThrow();
  expect(()=>parseJamRequest({op:'play',track:12,externalCheckRequestId:'7'})).toThrow();
 });
 it('requires track and explicit supported Check kind',()=>{
  expect(parseJamRequest({op:'check',track:12,kind:'harmony'})).toEqual({op:'check',track:11,kind:'harmony'});
  expect(parseJamRequest({op:'check',track:1,kind:'bpm'})).toEqual({op:'check',track:0,kind:'bpm'});
  for(const input of [{op:'check',kind:'bpm'},{op:'check',track:13,kind:'harmony'},{op:'check',track:1,kind:'all'}])expect(()=>parseJamRequest(input)).toThrow();
 });
 it('collects and analyzes once on the existing input-only Check, preserving observations and request attribution',async()=>{
  const session=new JamCheckSession();
  const collect=vi.fn(async()=>({pcm:new Float32Array(8*48000),sampleRate:48000}));
  const analyze=vi.fn(async()=>detected),check=new AudioCheck(s=>session.update(s),collect,analyze,vi.fn(async()=>{}));
  const first=session.begin('harmony',{source:'mcp',track:12});
  const run=check.start('harmony',120);
  expect(session.snapshot.status).toMatchObject({phase:'capture',requestId:first.requestId,source:'mcp',track:12});
  expect(()=>session.begin('bpm',{source:'manual'})).toThrow();
  await run;session.finish(first.requestId);
  expect(collect).toHaveBeenCalledOnce();expect(analyze).toHaveBeenCalledOnce();
  expect(session.snapshot).toMatchObject({busy:false,harmony:detected,bpm:[120,60,240],status:{phase:'result',requestId:first.requestId,source:'mcp',track:12},harmonyResult:{requestId:first.requestId},bpmResult:{requestId:first.requestId}});
  const next=session.begin('bpm',{source:'mcp',track:12});
  expect(next.requestId).toBeGreaterThan(first.requestId);
  expect(session.snapshot.bpm).toEqual([]);expect(session.snapshot.bpmResult).toBeNull();
  expect(session.snapshot.harmonyResult?.requestId).toBe(first.requestId);
  session.update({phase:'error',kind:'bpm',error:'Microphone not allowed'});session.finish(next.requestId);
  expect(session.snapshot).toMatchObject({busy:false,status:{phase:'error',requestId:next.requestId,error:'Microphone not allowed'},bpm:[]});
  const third=session.begin('harmony',{source:'manual'});
  expect(session.snapshot.harmony).toBeNull();expect(session.snapshot.harmonyResult).toBeNull();
  session.update({phase:'idle'});session.finish(third.requestId);
 });
 it('holds the capture lock through native cancellation and discards late result',async()=>{
  const session=new JamCheckSession();let release!:(data:{pcm:Float32Array;sampleRate:number})=>void;
  const collect=vi.fn(()=>new Promise<{pcm:Float32Array;sampleRate:number}>(resolve=>{release=resolve;}));
  const analyze=vi.fn(async()=>detected),cancel=vi.fn(async()=>{});
  const check=new AudioCheck(s=>session.update(s),collect,analyze,cancel);
  const first=session.begin('harmony',{source:'mcp',track:12}),run=check.start('harmony',120);
  check.cancel();expect(session.snapshot.status).toMatchObject({phase:'cancelled',requestId:first.requestId});
  expect(()=>session.begin('bpm',{source:'mcp',track:12})).toThrow();
  session.update({phase:'result',kind:'harmony',result:detected});
  release({pcm:new Float32Array(1),sampleRate:48000});await run;session.finish(first.requestId);
  expect(analyze).not.toHaveBeenCalled();expect(cancel).toHaveBeenCalledOnce();
  expect(session.snapshot.harmony).toBeNull();expect(session.snapshot.busy).toBe(false);
  expect(session.begin('bpm',{source:'mcp',track:12}).requestId).toBeGreaterThan(first.requestId);
 });
 it('flags a run that settled without returning a result',()=>{
  const session=new JamCheckSession(),ticket=session.begin('bpm',{source:'mcp',track:12});
  expect(session.finish(ticket.requestId)).toBe(true);expect(session.snapshot.status).toMatchObject({phase:'error',requestId:ticket.requestId});
 });
});
