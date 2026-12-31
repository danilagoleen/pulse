/* Pulse shared stereo audio graph; no camera/system audio capture. */
class PulsePcmSource extends AudioWorkletProcessor {
 constructor(options){super();this.refillFrames=options?.processorOptions?.refillFrames??1536;this.blocks=[];this.offset=0;this.queued=0;this.pending=false;this.started=false;this.closed=false;this.underrun=0;this.debt=0;this.report=0;
  this.port.onmessage=e=>this.receive(e.data);
 }
 receive(d){if(d.type==='error'){this.port.postMessage(d);return;}if(d.type==='close'){this.closed=true;this.blocks=[];this.queued=0;return;}if(d.type==='block'&&d.samples instanceof Float32Array&&d.samples.length>0&&d.samples.length%2===0){this.pending=false;const skip=Math.min(this.debt,d.samples.length/2);this.debt-=skip;const block=d.samples.subarray(skip*2);if(block.length){this.blocks.push(block);this.queued+=block.length/2;}this.need();}}
 need(){if(!this.closed&&!this.pending&&this.queued<this.refillFrames){this.pending=true;this.port.postMessage({type:'need'});}}
 process(_inputs,outputs){
  if(this.closed)return false;const out=outputs[0];if(!out||out.length<2)return true;
  this.need();if(!this.started&&this.queued>=this.refillFrames){this.started=true;this.port.postMessage({type:'origin',frame:currentFrame});}
  if(!this.started)return true;
  for(let i=0;i<out[0].length;i++){
   const b=this.blocks[0];if(!b){out[0][i]=out[1][i]=0;this.underrun++;this.debt++;continue;}
   out[0][i]=b[this.offset++];out[1][i]=b[this.offset++];this.queued--;
   if(this.offset>=b.length){this.blocks.shift();this.offset=0;}
  }
  this.need();this.report+=out[0].length;if(this.report>=sampleRate){this.report=0;this.port.postMessage({type:'health',underrunFrames:this.underrun,queuedFrames:this.queued});}
  return true;
 }
}
class PulseStereoMixer extends AudioWorkletProcessor{
 constructor(options){super();this.count=options.processorOptions.tracks;this.target=0;this.level=0;this.reduction=1;this.release=Math.exp(-1/(sampleRate*.04));this.slew=1-Math.exp(-1/(sampleRate*.02));this.samples=0;this.frame=0;this.quiet=Array(this.count).fill(4096);this.onset=Array(this.count).fill(-1);this.reset();
  this.port.onmessage=e=>{const v=e.data;if(v.type==='master'&&Number.isFinite(v.level))this.target=v.muted?0:Math.max(0,Math.min(1,v.level));};
 }
 reset(){this.track=Array.from({length:this.count},()=>[0,0,0,0]);this.master=[0,0,0,0];this.outputPeak=[0,0];this.samples=0;}
 process(inputs,outputs){const out=outputs[0];if(!out||out.length<2)return true;
  for(let i=0;i<out[0].length;i++){
   let l=0,r=0;
   for(let t=0;t<this.count;t++){const inp=inputs[t];const a=inp?.[0]?.[i]??0,b=inp?.[1]?.[i]??a;const x=Number.isFinite(a)?a:0,y=Number.isFinite(b)?b:0;const m=this.track[t];m[0]=Math.max(m[0],Math.abs(x));m[1]=Math.max(m[1],Math.abs(y));m[2]+=x*x;m[3]+=y*y;const p=Math.max(Math.abs(x),Math.abs(y));if(p<.001)this.quiet[t]++;else{if(this.quiet[t]>=1024)this.onset[t]=this.frame+i;this.quiet[t]=0;}l+=x;r+=y;}
   this.level+=(this.target-this.level)*this.slew;l*=this.level;r*=this.level;
   const al=Math.abs(l),ar=Math.abs(r),p=Math.max(al,ar);const m=this.master;m[0]=Math.max(m[0],al);m[1]=Math.max(m[1],ar);m[2]+=l*l;m[3]+=r*r;
   const target=Math.min(1,.98/Math.max(p,1e-12));this.reduction=target<this.reduction?target:Math.min(target,1-(1-this.reduction)*this.release);
   out[0][i]=l*this.reduction;out[1][i]=r*this.reduction;
   this.outputPeak[0]=Math.max(this.outputPeak[0],Math.abs(out[0][i]));this.outputPeak[1]=Math.max(this.outputPeak[1],Math.abs(out[1][i]));
  }
  this.samples+=out[0].length;this.frame+=out[0].length;
  if(this.samples>=sampleRate*.08){const n=this.samples,convert=m=>({peakL:m[0],peakR:m[1],rmsL:Math.sqrt(m[2]/n),rmsR:Math.sqrt(m[3]/n)});this.port.postMessage({type:'meter',tracks:this.track.map((m,i)=>({...convert(m),onsetFrame:this.onset[i]})),master:convert(this.master),outputPeakL:this.outputPeak[0],outputPeakR:this.outputPeak[1],reduction:this.reduction});this.reset();}
  return true;
 }
}
registerProcessor('pulse-pcm-source',PulsePcmSource);
registerProcessor('pulse-stereo-mixer',PulseStereoMixer);
