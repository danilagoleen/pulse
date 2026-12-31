import {describe,it,expect} from 'vitest';
import {AutomationTake,autoValue,isAutomation,autoPhase,MAX_AUTO_POINTS} from '../music/MixerAutomation';
import {newProject,validateProject,projectDirtyFingerprint} from '../music/PulseProject';
describe('mixer automation',()=>{
 it('interpolates level and pan cyclically without a wall clock; mute is stepped',()=>{
  const c=[{phase:0,value:0},{phase:.5,value:1}];
  expect(autoValue(c,.25,.8)).toBe(.5);expect(autoValue(c,.75,.8)).toBe(.5);
  expect(autoValue(c,null,.8)).toBe(.8);expect(autoValue(c,.75,0,true)).toBe(1);expect(autoValue(c,.25,1,true)).toBe(0);
  expect(autoPhase({position:4,length:16,epoch:1})).toBe(.25);expect(autoPhase({position:16,length:64,epoch:1})).toBe(.25);
  expect(autoPhase({position:0,length:0,epoch:0})).toBeNull();
 });
 it('keeps baseline, notes and untouched parameters; take preview does not modify source',()=>{
  const p=newProject();p.tracks[0].automation={pan:[{phase:0,value:-.3}]};const before=structuredClone(p);
  const t=new AutomationTake();t.record(0,'level',.4,.25,p.tracks[0]);t.record(1,'muted',1,.5,p.tracks[1]);t.record(0,'level',.8,.25,p.tracks[0]);
  expect(t.preview(0,p.tracks[0],true)).toMatchObject({level:.8,pan:0,automation:{pan:[{phase:0,value:-.3}]}});
  expect(p).toEqual(before);const next=t.commit(p.tracks);expect(next[0].automation?.level).toEqual([{phase:0,value:1},{phase:.25,value:.8}]);
  expect(next[0].automation?.pan).toEqual(before.tracks[0].automation?.pan);expect(next[1].automation?.muted).toEqual([{phase:0,value:0},{phase:.5,value:1}]);
  expect(next[0].level).toBe(1);expect(next[2]).toBe(p.tracks[2]);expect(validateProject({...p,tracks:next}).tracks[0].automation).toEqual(next[0].automation);
  expect(projectDirtyFingerprint({...p,tracks:next})).not.toBe(projectDirtyFingerprint(p));
 });
 it('rejects malformed curve, unbounded and nonbinary mute, but legacy projects remain valid',()=>{
  expect(isAutomation({muted:[{phase:0,value:.2}]})).toBe(false);expect(isAutomation({pan:[{phase:.2,value:0}]})).toBe(false);expect(isAutomation({level:[{phase:0,value:1},{phase:0,value:0}]})).toBe(false);
  expect(isAutomation({level:Array(MAX_AUTO_POINTS+1).fill({phase:0,value:0})})).toBe(false);const p=newProject();expect(validateProject(p)).toEqual(p);
  p.tracks[0].automation={level:[{phase:0,value:2}]};expect(()=>validateProject(p)).toThrow('Invalid track');
 });
});

import {GlobalAutomationTake,isMixerTimeline,timelinePosition,timelineValue} from '../music/MixerAutomation';
describe('global unbounded-duration arrangement take',()=>{
 it('uses one elapsed frame origin at 3 hours; lane phases are irrelevant',()=>{
  const p=newProject(),take=new GlobalAutomationTake();take.start(48000);take.record(0,'level',.25,48000+24000,p.tracks[0]);take.record(5,'pan',-.8,48000+48000*60*60*3,p.tracks[5]);
  const t=take.commit(48000+48000*60*60*3+48000)!;expect(t.durationFrames).toBe(48000*10801);expect(isMixerTimeline(t)).toBe(true);
  expect(t.tracks[0].level?.slice(-1)[0]).toEqual({frame:24000,value:.25});expect(t.tracks[5].pan?.slice(-1)[0]).toEqual({frame:48000*10800,value:-.8});
  expect(timelineValue(t.tracks[5].pan,48000*1000,0)).toBe(0);expect(timelineValue(t.tracks[0].level,t.durationFrames,1)).toBe(.25);
  expect(timelinePosition(t,48000,48000+t.durationFrames+24000)).toBe(t.durationFrames);expect(timelinePosition({...t,loop:true},48000,48000+t.durationFrames+24000)).toBe(24000);
  expect(validateProject({...p,mixerTimeline:t}).mixerTimeline).toEqual(t);expect(projectDirtyFingerprint({...p,mixerTimeline:t})).not.toEqual(projectDirtyFingerprint(p));
 });
 it('does not interpolate across silence before first touch; mute steps and last value holds',()=>{
  const p=newProject(),take=new GlobalAutomationTake();take.start(0);take.record(0,'level',0,48000*10,p.tracks[0]);take.record(0,'muted',1,48000*11,p.tracks[0]);
  const t=take.commit(48000*20)!;expect(timelineValue(t.tracks[0].level,48000*9,1)).toBe(1);expect(timelineValue(t.tracks[0].level,48000*20,1)).toBe(0);
  expect(timelineValue(t.tracks[0].muted,48000*10.9,0,true)).toBe(0);expect(timelineValue(t.tracks[0].muted,48000*11.1,0,true)).toBe(1);
 });
});
