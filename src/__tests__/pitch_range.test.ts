import {describe,it,expect} from 'vitest';
import {performanceNotes,pitchCell,quantizePerformanceNote} from '../music/pitchRange';
import {SCALES_DB} from '../music/scales_db';
import {CAMELOT_TO_KEY} from '../music/theory';
describe('performance Note Range',()=>{
 it('matches the exact scale at every octave range and covers each equal cell',()=>{for(const key of Object.keys(CAMELOT_TO_KEY))for(const scale of SCALES_DB)for(const n of [1,2,3,4] as const){const notes=performanceNotes(key,scale.name,0,n);expect(notes.length).toBe(scale.intervals.length*n);for(let i=0;i<notes.length;i++)expect(quantizePerformanceNote((i+.5)/notes.length,key,scale.name,0,n)).toBe(notes[i]);awaitNoop();}});
 it('preserves pitch class after octave shift, and Full covers MIDI without clipping or offset',()=>{const a=performanceNotes('8B','Ionian (Major)',0,3);expect(performanceNotes('8B','Ionian (Major)',-1,3)).toEqual(a.map(n=>n-12));const f=performanceNotes('8B','Ionian (Major)',-2,'full');expect(f).toEqual(performanceNotes('8B','Ionian (Major)',2,'full'));expect(f[0]).toBe(0);expect(f.at(-1)).toBe(127);expect(pitchCell(1,7)).toBe(6);});
});
function awaitNoop(){}
