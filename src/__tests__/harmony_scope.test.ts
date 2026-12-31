import {expect,it} from 'vitest';
import {normalizeHarmony,compactHarmonyState,trackHarmony,scopeTargets,setHarmonyScope,toggleHarmonyGroup,contextHarmony,editHarmony,followGlobal,detectedHarmony,nextHarmonyBoundary,setHarmonyKeyApply,shiftCamelot} from '../music/HarmonyScope';
it('all/group/track target exactly intended lanes and preserve independent parameter overrides',()=>{
 let h=normalizeHarmony(null);expect(scopeTargets(h,5)).toHaveLength(12);
 h=setHarmonyScope(h,'track',5);h=editHarmony(h,5,'camelot','2B');expect(trackHarmony(h,5).camelot).toBe('2B');expect(trackHarmony(h,6).camelot).toBe('8B');
 h=setHarmonyScope(h,'group',5);h=toggleHarmonyGroup(h,5);h=toggleHarmonyGroup(h,8);expect(scopeTargets(h,0)).toEqual([5,8]);expect(contextHarmony(h,5).mixedKey).toBe(true);
 h=editHarmony(h,0,'scale','Dorian');expect(trackHarmony(h,5)).toEqual({camelot:'2B',scale:'Dorian'});expect(trackHarmony(h,8)).toEqual({camelot:'8B',scale:'Dorian'});expect(trackHarmony(h,2).scale).toBe('Ionian (Major)');
 h=setHarmonyScope(h,'all',5);h=setHarmonyKeyApply(h,'unify');h=editHarmony(h,5,'camelot','6A');expect(Array.from({length:12},(_,i)=>trackHarmony(h,i).camelot)).toEqual(Array(12).fill('6A'));expect(trackHarmony(h,5).scale).toBe('Dorian');
 h=setHarmonyScope(h,'group',5);h=followGlobal(h,5);expect(trackHarmony(h,5)).toEqual(h.global);expect(trackHarmony(h,8)).toEqual(h.global);
});
it('auto global changes never overwrite explicit local harmony; invalid persisted data is sanitized',()=>{
 let h=setHarmonyScope(normalizeHarmony(null),'track',2);h=editHarmony(h,2,'camelot','2A');h=detectedHarmony(h,{camelot:'5B',scale:'Dorian'});
 expect(trackHarmony(h,2)).toEqual({camelot:'2A',scale:'Dorian'});expect(trackHarmony(h,1).camelot).toBe('5B');
 expect(normalizeHarmony(JSON.parse(JSON.stringify(h)))).toEqual(h);
 expect(normalizeHarmony({version:1,global:{camelot:'17B'},group:[-1,2,2,12]}).group).toEqual([2]);
 expect(normalizeHarmony({version:1,global:{camelot:'17B'}}).global.camelot).toBe('8B');
});
it('next shared beat is exact and leaves lead time at varied tempos',()=>{
 for(const bpm of [20,120,300]){const clock={frame:1024,step:12,bpm};const now=17000,at=nextHarmonyBoundary(clock,now);expect(at).toBeGreaterThanOrEqual(now+11999);expect(Math.abs((clock.step+(at-clock.frame)*bpm/720000)/4-Math.round((clock.step+(at-clock.frame)*bpm/720000)/4))).toBeLessThan(.0001);}
});

it('ALL selection never resets overrides, SHIFT preserves relative tonic distances, UNIFY is explicit',()=>{
 let h=setHarmonyScope(normalizeHarmony(null),'track',2);h=editHarmony(h,2,'camelot','10A');h=editHarmony(h,2,'scale','Dorian');
 h=setHarmonyScope(h,'all',2);expect(trackHarmony(h,2).camelot).toBe('10A');
 const old=trackHarmony(h,2);
 h=editHarmony(h,2,'camelot','9B');expect(h.global.camelot).toBe('9B');expect(trackHarmony(h,2)).toEqual({camelot:'11A',scale:'Dorian'});
 h=editHarmony(h,2,'camelot','8B');expect(trackHarmony(h,2)).toEqual(old);
 h=setHarmonyKeyApply(h,'unify');h=editHarmony(h,2,'camelot','8B');expect(trackHarmony(h,2)).toEqual({camelot:'8B',scale:'Dorian'});
 expect(shiftCamelot('8A',7)).toBe('9A');
});
it('GROUP SHIFT moves mixed tonal centers together and leaves nonmembers unchanged',()=>{
 let h=setHarmonyScope(normalizeHarmony(null),'track',2);h=editHarmony(h,2,'camelot','10B');
 h=setHarmonyScope(h,'group',0);h=toggleHarmonyGroup(h,0);h=toggleHarmonyGroup(h,2);
 h=editHarmony(h,0,'camelot','9B');expect(trackHarmony(h,0).camelot).toBe('9B');expect(trackHarmony(h,2).camelot).toBe('11B');expect(trackHarmony(h,1).camelot).toBe('8B');
});

it('SELECTED preserves its group across ALL, can be empty, and no empty edit changes sound',()=>{
 let h=setHarmonyScope(normalizeHarmony(null),'group',0);
 expect(scopeTargets(h,0)).toEqual([]);expect(editHarmony(h,0,'camelot','2A')).toEqual(h);expect(followGlobal(h,0)).toEqual(h);
 h=toggleHarmonyGroup(h,3);h=toggleHarmonyGroup(h,7);
 h=setHarmonyScope(h,'all',0);h=setHarmonyScope(h,'group',5);expect(scopeTargets(h,5)).toEqual([3,7]);
 h=toggleHarmonyGroup(toggleHarmonyGroup(h,3),7);expect(scopeTargets(h,0)).toEqual([]);
 expect(compactHarmonyState(setHarmonyScope(h,'track',4),4).group).toEqual([4]);
});
