// @vitest-environment jsdom
import {readFileSync} from "node:fs";
import {initialDeck,readProjectHarmony} from "../music/TrackDeck";
import {applyDiagnosticMixer,readDiagnosticMaster} from "../music/DiagnosticMixerSettings";
import {describe,it,expect} from 'vitest';
import {newProject,validateProject,projectFingerprint,projectDirtyFingerprint} from '../music/PulseProject';
import {GestureLoop} from '../music/GestureLoop';
const pattern={version:1 as const,length:16,frames:[{t:0,notes:{x:.3,y:.4,isPinching:true},fx:null}]};
describe('Pulse project documents',()=>{
 it('round trips twelve independent tracks, musical settings, and voice ID, without aliasing',()=>{const original=newProject();original.tracks[2].engine='surge';original.tracks[2].tone.surgePreset=2555;original.tracks[2].sequence=pattern;original.tracks[2].length=64;original.voiceIds[2]='surge-1.3.4:some/path.fxp';original.tracks[2].pan=.7;original.tracks[2].arp={...original.tracks[2].arp,rate:'8n',gate:.6};original.harmony.overrides[2]={camelot:'3A'};original.tempo.bpm=138;original.master.level=.62;const copy=validateProject(JSON.parse(JSON.stringify(original)));expect(projectFingerprint(copy)).toBe(projectFingerprint(original));copy.tracks[2].tone.surgePreset=7;expect(original.tracks[2].tone.surgePreset).toBe(2555);});
 it('refuses bad data instead of silently resetting it',()=>{const p=newProject();expect(()=>validateProject({...p,version:2})).toThrow();expect(()=>validateProject({...p,tracks:p.tracks.slice(0,11)})).toThrow();p.tracks[0].tone.surgePreset=70000;expect(()=>validateProject(p)).toThrow('Invalid tone');p.tracks[0].tone.surgePreset=0;p.harmony.global.camelot='Bogus';expect(()=>validateProject(p)).toThrow('Invalid project harmony');});
 it('loads an empty project without restoring the former pattern, and refuses replacement in Play',()=>{const loop=new GestureLoop(pattern,()=>{},()=>{},()=>{},()=>{},()=>120);expect(loop.snapshot().pattern).toEqual(pattern);loop.loadPattern(null,32);expect(loop.snapshot().pattern).toBeNull();expect(loop.snapshot().length).toBe(32);loop.loadPattern(pattern);loop.startPlay();expect(()=>loop.loadPattern(null)).toThrow('Stop');loop.stop();loop.dispose();});
});

// Explicit opt-in, local data only: ensure a real prior deck can be saved.
it.skipIf(!process.env.PULSE_TEST_SNAPSHOT)('validates an actual saved deck without exposing its contents',()=>{const snap=JSON.parse(readFileSync(process.env.PULSE_TEST_SNAPSHOT!,'utf8'));for(const [key,value] of Object.entries(snap.storage))localStorage.setItem(key,String(value));try{const p=newProject();p.tracks=applyDiagnosticMixer(initialDeck());p.harmony=readProjectHarmony();p.master=readDiagnosticMaster(.25);p.leftNotes=p.tracks[0].tone.leftNotes;expect(p.tracks.every(t=>!!t.sequence)).toBe(true);const decoded=validateProject(JSON.parse(JSON.stringify(p)));expect(projectFingerprint(decoded)).toBe(projectFingerprint(p));}finally{localStorage.clear();}});

it('detects meaningful edits without reserializing unchanged pattern data',()=>{const p=newProject();p.tracks[0].sequence=pattern;const a=projectDirtyFingerprint(p);expect(projectDirtyFingerprint(validateProject(p))).toBe(a);p.activeTrack=3;expect(projectDirtyFingerprint(p)).toBe(a);p.tracks[0].pan=.5;expect(projectDirtyFingerprint(p)).not.toBe(a);p.tracks[0].pan=0;p.tracks[0].sequence={...pattern,frames:[{...pattern.frames[0],t:1}]};expect(projectDirtyFingerprint(p)).not.toBe(a)});
