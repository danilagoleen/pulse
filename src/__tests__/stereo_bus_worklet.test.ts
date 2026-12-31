import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {describe,it,expect} from 'vitest';
const classes:Record<string,any>={};
class Processor{port:any={messages:[],postMessage(v:any){this.messages.push(v)},onmessage:null};}
runInNewContext(readFileSync('public/pulse-audio-worklet.js','utf8'),{AudioWorkletProcessor:Processor,registerProcessor:(name:string,cls:any)=>classes[name]=cls,sampleRate:48000,currentFrame:0,Float32Array,Array,Math,Number});
const samples=(a:number,b:number)=>[new Float32Array(128).fill(a),new Float32Array(128).fill(b)];
function out(){return [[new Float32Array(128),new Float32Array(128)]]}
describe('shared stereo audio worklet',()=>{
 it('measures the actual summed L/R stream and leaves distinct track peaks',()=>{
  const m=new classes['pulse-stereo-mixer']({processorOptions:{tracks:2}});m.port.onmessage({data:{type:'master',level:1,muted:false}});
  for(let i=0;i<120;i++)m.process([samples(.3,.0),samples(0,.5)],out());
  const r=m.port.messages.at(-1);expect(r.tracks[0].peakL).toBeCloseTo(.3);expect(r.tracks[0].peakR).toBe(0);expect(r.tracks[1].peakR).toBeCloseTo(.5);expect(r.master.peakL).toBeCloseTo(.3,2);expect(r.master.peakR).toBeCloseTo(.5,2);
 });
 it('reports real pre-limiter overload while protecting the output with linked stereo gain',()=>{
  const m=new classes['pulse-stereo-mixer']({processorOptions:{tracks:12}});m.port.onmessage({data:{type:'master',level:1,muted:false}});let peak=0;
  for(let i=0;i<100;i++){const o=out();m.process(Array.from({length:12},()=>samples(.25,.15)),o);peak=Math.max(peak,...o[0][0].map(Math.abs),...o[0][1].map(Math.abs));}
  const r=m.port.messages.at(-1);expect(r.master.peakL).toBeGreaterThan(2.9);expect(r.master.peakR).toBeGreaterThan(1.7);expect(peak).toBeLessThanOrEqual(.980001);expect(r.reduction).toBeLessThan(.34);
 });
 it('accepts interleaved PCM and counts underruns instead of inventing samples',()=>{
  const p=new classes['pulse-pcm-source']();p.process([],out());expect(p.port.messages.at(-1).type).toBe('need');
  const b=new Float32Array(1024);for(let i=0;i<b.length;i+=2){b[i]=.1;b[i+1]=.2;}
  p.port.onmessage({data:{type:'block',samples:b}});p.port.onmessage({data:{type:'block',samples:b}});p.port.onmessage({data:{type:'block',samples:b}});
  const o=out();p.process([],o);expect(o[0][0][0]).toBeCloseTo(.1);expect(o[0][1][0]).toBeCloseTo(.2);
  for(let i=0;i<20;i++)p.process([],out());expect(p.underrun).toBeGreaterThan(0);
 });
});
