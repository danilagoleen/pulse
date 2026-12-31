import {describe,it,expect} from 'vitest';
import {readToneSettings,saveToneSettings,DEFAULT_TONE_SETTINGS,assignAxis,mapFx,smoothTone,transposeOctave,internalEnvelope,envelopeGeometry,INTERNAL_DEFAULTS,fxYValue,dragEnvelopeValue} from '../audio/ToneControls';
describe('tone controls',()=>{
 it('persists role, octave, preset and independent engine patches without auto-changing values',()=>{const mem=new Map<string,string>();const storage={setItem:(k:string,v:string)=>mem.set(k,v),getItem:(k:string)=>mem.get(k)??null};const s=structuredClone(DEFAULT_TONE_SETTINGS);s.octave=-2;s.leftNotes=false;s.surgePreset=3;s.patches.surge['3']={attack:.2,release:.8};s.mapping.surge={x:'attack',y:'resonance'};saveToneSettings(s,storage);expect(readToneSettings(storage)).toEqual(s);expect(readToneSettings({getItem:()=>'{"octave":100,"surgePreset":-1,"mapping":{"surge":{"x":"attack","y":"attack"}}}'})).toMatchObject({octave:2,surgePreset:0,mapping:{surge:{x:'none',y:'attack'}}})});
 it('assigns each axis independently, prevents duplicates, and maps coordinates',()=>{const m=assignAxis({x:'resonance',y:'cutoff'},'x','cutoff');expect(m).toEqual({x:'cutoff',y:'none'});expect(mapFx({x:'release',y:'attack'},.4,.5)).toEqual({release:.4,attack:.5});expect(mapFx({x:'none',y:'cutoff'},2,-1)).toEqual({cutoff:1});expect(mapFx({x:'none',y:'gain'},.5,1)).toEqual({gain:0});expect(mapFx({x:'none',y:'gain'},.5,0)).toEqual({gain:1})});
 it('moves only the release endpoint when Release changes, holding Sustain fixed',()=>{const short=envelopeGeometry({...INTERNAL_DEFAULTS,release:0});const long=envelopeGeometry({...INTERNAL_DEFAULTS,release:1});expect(long.releaseX-short.releaseX).toBe(60);expect(long.attackX).toBe(short.attackX);expect(long.decayX).toBe(short.decayX);expect(long.sustainX).toBe(short.sustainX);expect(long.sustainY).toBe(short.sustainY)});
 it('smooths by time and preserves all transposed pitch classes',()=>{const v=smoothTone({cutoff:0},{cutoff:1},33).cutoff!;expect(v).toBeGreaterThan(0);expect(v).toBeLessThan(1);for(let n=48;n<=83;n++)for(let o=-2;o<=2;o++)expect(transposeOctave(n,o)%12).toBe(n%12);expect(internalEnvelope(INTERNAL_DEFAULTS).attack).toBeCloseTo(.22)});
});

import {clampManualBpm,nextTapTempo,DEFAULT_BPM_LOCK_POLICY} from "../music/BpmLockPolicy";
it("manual tempo supports 20, auto lock remains 50, tap measures 3-second beats",()=>{expect(clampManualBpm(10)).toBe(20);expect(DEFAULT_BPM_LOCK_POLICY.minBpm).toBe(50);let a=nextTapTempo([],1000);expect(a.bpm).toBeNull();a=nextTapTempo(a.times,4000);expect(a.bpm).toBe(20);a=nextTapTempo(a.times,7000);expect(a.bpm).toBe(20);expect(nextTapTempo(a.times,10500).bpm).toBeNull();expect(nextTapTempo([1000],1500).bpm).toBe(120)});

it('manual tempo and tap reach 300 without changing auto bounds',()=>{expect(clampManualBpm(300)).toBe(300);expect(clampManualBpm(400)).toBe(300);expect(nextTapTempo([2000],2200).bpm).toBe(300);expect(DEFAULT_BPM_LOCK_POLICY.maxBpm).toBe(190)});

it('FX Y reaches both ends comfortably with ten percent margins',()=>{expect(fxYValue(0)).toBe(1);expect(fxYValue(.1)).toBe(1);expect(fxYValue(.5)).toBe(.5);expect(fxYValue(.9)).toBe(0);expect(fxYValue(1)).toBe(0);expect(smoothTone({gain:.0005},{gain:0},16)).toEqual({gain:0})});
it('ADSR drag changes only the named time or sustain level with correct direction',()=>{expect(dragEnvelopeValue('attack',.5,18,0)).toBe(1);expect(dragEnvelopeValue('decay',.5,-18,0)).toBe(0);expect(dragEnvelopeValue('release',.5,30,-999)).toBe(1);expect(dragEnvelopeValue('sustain',.5,999,-29)).toBe(1);expect(dragEnvelopeValue('sustain',.5,0,29)).toBe(0)});

it('exposes independent plugin capabilities rather than invented common ADSR',async()=>{
 const {TONE_PROFILES,supportsToneParameter}=await import('../audio/ToneControls');
 expect(TONE_PROFILES.internal.envelope).toBe('adsr');
 expect(TONE_PROFILES.surge.envelope).toBe('adsr');
 expect(TONE_PROFILES.dexed.envelope).toBe('fm-operator');
 expect(supportsToneParameter('dexed','attack')).toBe(false);
 expect(supportsToneParameter('dexed','gain')).toBe(true);
 const loaded=readToneSettings({getItem:()=>JSON.stringify({dexedPreset:27,mapping:{dexed:{x:'attack',y:'release'}},patches:{dexed:{'27':{attack:.4,cutoff:.6}}}})});
 expect(loaded.dexedPreset).toBe(27);
 expect(loaded.mapping.dexed).toEqual({x:'none',y:'cutoff'});
 expect(loaded.patches.dexed['27']).toEqual({cutoff:.6});
});

it('preserves large stable Surge preset IDs and independent factory overrides',()=>{
 const s=structuredClone(DEFAULT_TONE_SETTINGS);s.surgePreset=2884;s.patches.surge['2884']={attack:.71,gain:.62};s.patches.surge['0']={cutoff:.35};
 const stored=readToneSettings({getItem:()=>JSON.stringify(s)});
 expect(stored.surgePreset).toBe(2884);expect(stored.patches.surge['2884']).toEqual({attack:.71,gain:.62});expect(stored.patches.surge['0']).toEqual({cutoff:.35});
 expect(readToneSettings({getItem:()=>JSON.stringify({surgePreset:9000})}).surgePreset).toBe(4095);
});
