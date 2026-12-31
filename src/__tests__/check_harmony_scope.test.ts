import {describe,it,expect} from 'vitest';
import {applyCheckHarmony,normalizeHarmony,trackHarmony} from '../music/HarmonyScope';
describe('atomic CHECK harmony scope',()=>{
 const base=()=>normalizeHarmony({version:1,global:{camelot:'8B',scale:'Ionian (Major)'},scope:'all',keyApply:'shift',group:[0,1],overrides:[{}, {camelot:'9B',scale:'Mixolydian'}]});
 it('all SHIFT preserves relative tonics and different scale modes',()=>{
  const s=base(),next=applyCheckHarmony(s,0,'D','Dorian');
  expect(next.global).toEqual({camelot:'7A',scale:'Dorian'});
  expect(trackHarmony(next,0)).toEqual({camelot:'7A',scale:'Dorian'});
  expect(trackHarmony(next,1)).toEqual({camelot:'11B',scale:'Mixolydian'});
  expect(trackHarmony(s,0)).toEqual({camelot:'8B',scale:'Ionian (Major)'});
 });
 it('selected SHIFT changes only selected and protects musical offsets',()=>{
  const s={...base(),scope:'group' as const},next=applyCheckHarmony(s,0,'D','Dorian');
  expect(trackHarmony(next,0)).toEqual({camelot:'7A',scale:'Dorian'});
  expect(trackHarmony(next,1)).toEqual({camelot:'11B',scale:'Mixolydian'});
  expect(trackHarmony(next,2)).toEqual(trackHarmony(s,2));
 });
 it('selected UNIFY commits both fields only selected, empty group does nothing',()=>{
  const s={...base(),scope:'group' as const,keyApply:'unify' as const},next=applyCheckHarmony(s,0,'D','Minor Pentatonic');
  expect(trackHarmony(next,0)).toEqual({camelot:'7A',scale:'Minor Pentatonic'});
  expect(trackHarmony(next,1)).toEqual(trackHarmony(next,0));
  expect(trackHarmony(next,2)).toEqual(trackHarmony(s,2));
  const empty={...s,group:[]};expect(applyCheckHarmony(empty,0,'D','Dorian')).toBe(empty);
 });
 it('rejects invalid roots and scales',()=>{const s=base();expect(applyCheckHarmony(s,0,'X','Dorian')).toBe(s);expect(applyCheckHarmony(s,0,'D','nonsense')).toBe(s);});
});
