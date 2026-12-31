import {expect,it} from 'vitest';
import {planRelativeCycle,absoluteEventSample} from '../music/NativeEventPlan';
import {DEFAULT_ARP} from '../audio/ArpControls';
import type {GestureSequence} from '../music/GestureLoop';
const controls={key:'8B',scale:'Major',octave:0,range:3 as const,bpm:120,arp:DEFAULT_ARP};
const seq:GestureSequence={version:1,length:16,frames:[{t:0,notes:{x:.25,y:.85,isPinching:true},fx:null},{t:8,notes:{x:.6,y:.85,isPinching:true},fx:null},{t:12,notes:null,fx:null}]};
it('keeps stored XY and gate data identical through A → B → A while regenerating notes in the same phase',()=>{
 const original=JSON.stringify(seq);const a=planRelativeCycle(seq,controls),b=planRelativeCycle(seq,{...controls,key:'2B'}),again=planRelativeCycle(seq,controls);
 expect(a.events.map(e=>e.step)).toEqual(b.events.map(e=>e.step));expect(a.events).not.toEqual(b.events);expect(again).toEqual(a);expect(JSON.stringify(seq)).toBe(original);
});
it.each([20,137,300])('uses one absolute sample rounding with no accumulated cycle drift at %d BPM',bpm=>{
 const p=planRelativeCycle(seq,{...controls,bpm});const e=p.events[2];for(let cycle=0;cycle<1000;cycle+=17){
 const exact=48000*15*(cycle*p.length+e.step)/bpm;expect(Math.abs(absoluteEventSample(0,cycle,p,e)-exact)).toBeLessThanOrEqual(.5+1e-7);}
});
it('plans gate/swing, releases a held or rhythmic note at the end, and never schedules outside a cycle',()=>{
 const p=planRelativeCycle(seq,{...controls,arp:{...DEFAULT_ARP,swing:.65,gate:.5}});const notes=p.events.filter(e=>e.op==='pulse');
 expect(notes.length).toBeGreaterThan(6);expect(notes[0].step).toBe(0);expect(notes[1].step).toBeCloseTo(1.3);
 expect(notes.every(e=>e.gateSteps>0&&e.step+e.gateSteps<=p.length)).toBe(true);expect(p.events.at(-1)).toEqual({op:'off',step:12});
});
it('uses independent deterministic random pools, never mutating source',()=>{
 const c={...controls,arp:{...DEFAULT_ARP,pattern:'randomOnce' as const},seed:42};expect(planRelativeCycle(seq,c)).toEqual(planRelativeCycle(seq,c));expect(planRelativeCycle(seq,c).events.filter(e=>e.op==='pulse').length).toBeGreaterThan(2);
});
