import {describe,it,expect} from 'vitest';
import {UndoHistory} from '../music/UndoHistory';
import {newProject} from '../music/PulseProject';
describe('project undo history',()=>{
 it('only restores changed musical fields and preserves unrelated audition/selection',()=>{
  const h=new UndoHistory();const a=newProject(),b={...a,tracks:a.tracks.map((t,i)=>i===0?{...t,level:.2}:t)};
  h.record('Fader',a,b);const current={...b,activeTrack:4,tracks:b.tracks.map((t,i)=>i===1?{...t,solo:true}:t)};
  const step=h.peek('undo',current)!;expect(step.mixerOnly).toBe(true);expect(step.project.tracks[0].level).toBe(1);expect(step.project.tracks[1].solo).toBe(true);expect(step.project.activeTrack).toBe(4);
  expect(h.peek('undo',current)).toEqual(step);h.commit('undo');expect(h.peek('redo',step.project)?.project.tracks[0].level).toBe(.2);
 });
 it('coalesces continuous edits, but not distinct lanes or separated moves',()=>{
  const h=new UndoHistory();const a=newProject(),b={...a,master:{...a.master,level:.5}},c={...b,master:{...b.master,level:.8}};
  h.record('Master',a,b,'master',0);h.record('Master',b,c,'master',200);
  const s=h.peek('undo',c)!;expect(s.project.master.level).toBe(a.master.level);h.commit('undo');expect(h.peek('undo',s.project)).toBeNull();h.record('Edit',s.project,b);expect(h.peek('redo',b)).toBeNull();
 });
 it('classifies native graph changes and invalidates only changed stable voice IDs',()=>{
  const h=new UndoHistory();const a=newProject();a.voiceIds[1]='surge:stable';const b={...a,tracks:a.tracks.map((t,i)=>i===0?{...t,engine:'surge' as const}:t)};
  h.record('Engine',a,b);const s=h.peek('undo',b)!;expect(s.mixerOnly).toBe(false);expect(s.project.tracks[0].engine).toBe('internal');expect(s.project.voiceIds[1]).toBe('surge:stable');
 });
 it('clears history across opening a different project and bounds past entries',()=>{
  const h=new UndoHistory(1);const a=newProject(),b={...a,tempo:{...a.tempo,bpm:100}},c={...b,tempo:{...b.tempo,bpm:80}};
  h.record('Tempo',a,b);h.record('Tempo',b,c);h.commit('undo');expect(h.peek('undo',b)).toBeNull();h.reset();expect(h.peek('redo',b)).toBeNull();
 });
});
