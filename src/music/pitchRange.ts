import {CAMELOT_TO_KEY,NOTE_NAMES} from './theory';
import {getScaleDef} from './scales_db';
export type NoteRange=1|2|3|4|'full';
export function normalizeNoteRange(value:unknown):NoteRange {return value==='full'||value===1||value===2||value===3||value===4?value:3;}
/** Full is all 128 MIDI notes, so an octave offset is intentionally ignored. */
export function performanceNotes(key:string,scale:string,octave:number,range:NoteRange):number[] {
 const offset=Number.isFinite(octave)?Math.max(-2,Math.min(2,Math.round(octave))):0;
 const low=range==='full'?0:48+12*offset,high=range==='full'?127:low+12*range-1;
 const root=NOTE_NAMES.indexOf(CAMELOT_TO_KEY[key]||'C');const pcs=new Set(getScaleDef(scale).intervals.map(n=>(n+Math.max(0,root)+12)%12));
 const notes:number[]=[];for(let n=low;n<=high;n++)if(pcs.has(n%12))notes.push(n);return notes.length?notes:[low];
}
/** Equal playable cells; the last note owns a full cell, not just X=1. */
export function pitchCell(x:number,count:number):number {return Math.max(0,Math.min(count-1,Math.floor(Math.max(0,Math.min(1,Number.isFinite(x)?x:0))*count)));}
export function quantizePerformanceNote(x:number,key:string,scale:string,octave:number,range:NoteRange):number {const notes=performanceNotes(key,scale,octave,range);return notes[pitchCell(x,notes.length)];}
