import {describe,it,expect,vi} from 'vitest';
import {NativeInternalLayer} from '../audio/NativeInternalLayer';
const ipc=vi.hoisted(()=>vi.fn(async()=>({ok:true})));
vi.mock('@tauri-apps/api/core',()=>({invoke:ipc}));
describe('native Internal IPC contract (not a rendered-audio test)',()=>{
 it('serializes a preset, note, rhythmic pulse, stereo pan, mix and release on the exact lane',async()=>{
  ipc.mockClear();const errors=vi.fn();const lane=new NativeInternalLayer(11,true,errors);
  lane.setPresetByIndex(2);lane.holdNoteFromMidi(60,.5);lane.triggerRhythmicPulse(64,.4,90,150);lane.pan(-.75);lane.setMasterOutput(.25,false);lane.releaseNote();
  await lane.ready();
  expect(ipc.mock.calls).toEqual([
    ['pulse_internal_action',{track:11,command:{op:'internal_preset',index:2}}],
    ['pulse_internal_action',{track:11,command:{op:'internal_note',note:60,volume:.5}}],
    ['pulse_internal_action',{track:11,command:{op:'internal_pulse',note:64,volume:.4,gate:.09,interval:.15}}],
    ['pulse_internal_action',{track:11,command:{op:'internal_pan',value:-.75}}],
    ['pulse_internal_action',{track:11,command:{op:'internal_master',level:.25,muted:false}}],
    ['pulse_internal_action',{track:11,command:{op:'internal_off'}}]
  ]);expect(errors).not.toHaveBeenCalled();
 });
 it('does not send a native Internal note or mix command on a disabled lane',async()=>{
  ipc.mockClear();const lane=new NativeInternalLayer(4,false,vi.fn());lane.holdNoteFromMidi(60);lane.setMasterOutput(.8,false);lane.pan(1);await lane.ready();expect(ipc).not.toHaveBeenCalled();
 });
});
