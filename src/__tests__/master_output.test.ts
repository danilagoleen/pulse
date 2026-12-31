import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_MASTER_OUTPUT, SynthEngine } from '../audio/SynthEngine';

const parameter=()=>({value:0,setValueAtTime:vi.fn(),setTargetAtTime:vi.fn(),cancelScheduledValues:vi.fn(),cancelAndHoldAtTime:vi.fn(),linearRampToValueAtTime:vi.fn()});
const node=()=>({connect:vi.fn(),disconnect:vi.fn()});
const testContext=()=>{
  const compressor={...node(),threshold:parameter(),knee:parameter(),ratio:parameter(),attack:parameter(),release:parameter()};
  return {compressor,createGain:vi.fn(()=>({...node(),gain:parameter()})),createBiquadFilter:vi.fn(()=>({...node(),type:'lowpass',frequency:parameter(),Q:parameter()})),createConvolver:vi.fn(()=>({...node(),buffer:null})),createDelay:vi.fn(()=>({...node(),delayTime:parameter()})),createWaveShaper:vi.fn(()=>({...node(),curve:null,oversample:'none'})),createDynamicsCompressor:vi.fn(()=>compressor),createBuffer:vi.fn((_channels:number,length:number)=>({getChannelData:()=>new Float32Array(length)})),destination:{},sampleRate:100,state:'running',currentTime:1,close:vi.fn().mockResolvedValue(undefined)};
};
afterEach(()=>vi.unstubAllGlobals());
describe('Independent internal master output',()=>{
  it('starts at safe level, sits after preset master, and presets cannot override mute or fader',async()=>{
    const ctx=testContext();vi.stubGlobal('AudioContext',vi.fn(function(){return ctx;}));const synth=new SynthEngine();
    await vi.waitFor(()=>expect(ctx.compressor.connect).toHaveBeenCalledOnce());
    const preset=ctx.compressor.connect.mock.calls[0][0];const output=preset.connect.mock.calls[0][0];
    expect(output.connect).toHaveBeenCalledWith(ctx.destination);expect(preset.gain.value).toBe(.4);expect(output.gain.value).toBe(DEFAULT_MASTER_OUTPUT);expect(DEFAULT_MASTER_OUTPUT).toBe(.25);
    synth.setMasterOutput(.12,false);expect(output.gain.cancelAndHoldAtTime).toHaveBeenCalledWith(1);expect(output.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(.12,1.02);
    synth.setPresetByIndex(1);expect(preset.gain.setTargetAtTime).toHaveBeenLastCalledWith(.46,1,.08);expect(output.gain.linearRampToValueAtTime).toHaveBeenCalledTimes(1);
    synth.setMasterOutput(.12,true);expect(output.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,1.02);
    synth.setPresetByIndex(3);expect(preset.gain.setTargetAtTime).toHaveBeenLastCalledWith(.45,1,.08);expect(output.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,1.02);
    synth.setMasterOutput(.12,false);expect(output.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(.12,1.02);
    synth.setMasterOutput(0,false);expect(output.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,1.02);synth.dispose();
  });
  it('applies a mute requested before asynchronous graph initialization',async()=>{
    const ctx=testContext();vi.stubGlobal('AudioContext',vi.fn(function(){return ctx;}));const synth=new SynthEngine();synth.setMasterOutput(.4,true);
    await vi.waitFor(()=>expect(ctx.compressor.connect).toHaveBeenCalledOnce());const preset=ctx.compressor.connect.mock.calls[0][0];const output=preset.connect.mock.calls[0][0];expect(output.gain.value).toBe(0);synth.dispose();
  });
});

it('shares one context and one immutable reverb impulse while independent voices own their faders and never close a sibling context',async()=>{
 const ctx=testContext(); const shared=ctx as unknown as AudioContext;
 const a=new SynthEngine(shared),b=new SynthEngine(shared);
 await vi.waitFor(()=>expect(ctx.compressor.connect).toHaveBeenCalledTimes(2));
 expect(ctx.createBuffer).toHaveBeenCalledTimes(1);
 const outA=ctx.compressor.connect.mock.calls[0][0].connect.mock.calls[0][0],outB=ctx.compressor.connect.mock.calls[1][0].connect.mock.calls[0][0];
 expect(outA).not.toBe(outB);a.setMasterOutput(.12,true);expect(outA.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0,1.02);expect(outB.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
 a.dispose();expect(ctx.close).not.toHaveBeenCalled();expect(outA.disconnect).toHaveBeenCalled();b.setMasterOutput(.1,false);expect(outB.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(.1,1.02);b.dispose();expect(ctx.close).not.toHaveBeenCalled();
});

it('uses a symmetric saturation curve so silence does not create a DC offset',()=>{
 const curve=(SynthEngine.prototype as any).makeDriveCurve(2) as Float32Array;
 const middle=curve.length/2;expect(curve[middle-1]+curve[middle]).toBeCloseTo(0,7);
 expect(curve[0]).toBeCloseTo(-curve[curve.length-1],7);
});
