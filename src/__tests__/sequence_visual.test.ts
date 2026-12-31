import {describe,expect,it} from 'vitest';
import {sequenceVisual,durationOpacity,remainingInCell,sequenceTimer} from '../music/SequenceVisual';
import type {GestureSequence,SequenceFrame} from '../music/GestureLoop';
const at=(t:number,x:number,y=.2,pinch=true):SequenceFrame=>({t,notes:{x,y,isPinching:pinch},fx:null});
describe('sequence temporal visualization',()=>{
 it('counts dwell seconds in steps, not raw frame count, and never counts a pause',()=>{
  const p:GestureSequence={version:1,length:32,frames:[at(0,.01),at(1,.2),at(2,.2),at(4,.2),at(9,.2),at(17,.8,.2,false),at(20,.01),at(22,.8,.2,false)]};
  const v=sequenceVisual(p,10,100,100);expect(v.cells.map(c=>c.steps)).toEqual([3,16]);expect(v.runs.map(r=>[r.start,r.end])).toEqual([[0,1],[1,17],[20,22]]);
  expect(durationOpacity(16)).toBe(1);expect(durationOpacity(1)).toBeLessThan(durationOpacity(8));expect(durationOpacity(8)).toBeLessThan(durationOpacity(16));
  expect(remainingInCell(v.runs,v.cells[1],9)).toBe(8);expect(remainingInCell(v.runs,v.cells[1],16)).toBe(1);
 });
 it('uses actual grid geometry even at 75 cells and never mutates sequence',()=>{
  const p:GestureSequence={version:1,length:16,frames:[at(0,.01),at(8,.99)]};const before=JSON.stringify(p);
  const v=sequenceVisual(p,75,640,480);expect(v.cells.map(c=>c.i)).toEqual([0,74]);expect(v.cells.map(c=>c.steps)).toEqual([8,8]);expect(JSON.stringify(p)).toBe(before);
 });
 it('groups 256 in sixteen blocks; only the current block expands, including a partial last block',()=>{
  expect(sequenceTimer(16,15)).toEqual({groupCount:1,group:0,stepInGroup:15,stepsInGroup:16});
  expect(sequenceTimer(256,255)).toEqual({groupCount:16,group:15,stepInGroup:15,stepsInGroup:16});
  expect(sequenceTimer(17,16)).toEqual({groupCount:2,group:1,stepInGroup:0,stepsInGroup:1});
 });
});
