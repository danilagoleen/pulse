export type StereoReading={peakL:number;peakR:number;rmsL:number;rmsR:number;onsetFrame?:number};
export type MixerReading={tracks:StereoReading[];master:StereoReading;outputPeakL:number;outputPeakR:number;reduction:number};
export const AUDIO_LOOKAHEAD_SECONDS=.096;
const modules=new WeakMap<AudioContext,Promise<void>>();
export function workletReady(ctx:AudioContext){
 let p=modules.get(ctx);if(!p){p=ctx.audioWorklet.addModule(new URL('pulse-audio-worklet.js',document.baseURI).href);modules.set(ctx,p);}return p;
}
/** One real common render quantum for every Internal and native PCM source. */
export class StereoBus{
 private lanes:StereoPannerNode[];
 private pans:number[];
 private trackGains:GainNode[];
 private trackGainValues:number[];
 private internalDelays:DelayNode[];
 private mixer:AudioWorkletNode|null=null;
 private disposed=false;
 private master={level:.25,muted:false};
 reading:MixerReading|null=null;
 readonly ready:Promise<void>;
 constructor(readonly context:AudioContext,count:number,private readonly output:AudioNode=context.destination){
  this.pans=Array(count).fill(0);this.lanes=Array.from({length:count},()=>{const node=context.createStereoPanner();node.pan.value=0;return node});
  this.trackGainValues=Array(count).fill(0);this.trackGains=this.lanes.map(lane=>{const gain=context.createGain();gain.gain.value=0;gain.connect(lane);return gain;});
  this.internalDelays=this.trackGains.map(gain=>{const delay=context.createDelay(.2);delay.delayTime.value=AUDIO_LOOKAHEAD_SECONDS;delay.connect(gain);return delay;});
  this.ready=workletReady(context).then(()=>{
    if(this.disposed)return;
    const m=new AudioWorkletNode(context,'pulse-stereo-mixer',{numberOfInputs:count,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:{tracks:count}});
    this.mixer=m;this.lanes.forEach((lane,i)=>lane.connect(m,0,i));m.connect(this.output);
    m.port.onmessage=e=>{if(e.data?.type==='meter')this.reading=e.data as MixerReading;};
    this.setMaster(this.master.level,this.master.muted,true);
  });
 }
 input(id:number):AudioNode{return this.trackGains[id];}
 setTrackLevel(id:number,level:number,muted:boolean){if(!this.trackGains[id]||!Number.isFinite(level))return;const value=muted?0:Math.max(0,Math.min(1,level));if(value!==this.trackGainValues[id]){this.trackGainValues[id]=value;this.trackGains[id].gain.setTargetAtTime(value,this.context.currentTime,.02);}}
 internalInput(id:number):AudioNode{return this.internalDelays[id];}
 setPan(id:number,value:number){if(!Number.isFinite(value)||!this.lanes[id])return;const v=Math.max(-1,Math.min(1,value));if(v===this.pans[id])return;this.pans[id]=v;this.lanes[id].pan.setTargetAtTime(v,this.context.currentTime,.02);}
 setMaster(level:number,muted:boolean,force=false){const v=Math.max(0,Math.min(1,level));if(!force&&this.master.level===v&&this.master.muted===muted)return;this.master={level:v,muted};this.mixer?.port.postMessage({type:'master',...this.master});}
 resume(){if(this.context.state==='suspended')void this.context.resume().catch(()=>{});}
 dispose(){this.disposed=true;this.internalDelays.forEach(x=>x.disconnect());this.trackGains.forEach(x=>x.disconnect());this.lanes.forEach(x=>x.disconnect());this.mixer?.disconnect();if(this.mixer)this.mixer.port.onmessage=null;this.mixer=null;}
}
/** Pull bounded native blocks when the audio thread needs them, not on UI-frame timers. */
export class NativePcmSource{
 private node:AudioWorkletNode|null=null;private gain:GainNode;
 private closed=false;private originFrame:number|null=null;private waiters:Array<(error?:Error)=>void>=[];
 underrunFrames=0;queuedFrames=0;blocksReceived=0;
 constructor(private ctx:AudioContext,private destination:AudioNode,private pull:(frames:number)=>Promise<ArrayBuffer>,private onError:(message:string)=>void){
  this.gain=ctx.createGain();this.gain.gain.value=0;
 }
 async start(){await workletReady(this.ctx);if(this.closed)return;const node=new AudioWorkletNode(this.ctx,'pulse-pcm-source',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{refillFrames:3072}});this.node=node;
  node.port.onmessage=e=>{const d=e.data;if(this.closed)return;if(d?.type==='error'){this.stop();this.onError(d.message);return;}if(d?.type==='need'){void this.pull(1024).then(bytes=>{if(this.closed)return;const samples=new Float32Array(bytes);this.blocksReceived++;if(samples.length!==2048)throw Error('Invalid native PCM block');node.port.postMessage({type:'block',samples},[samples.buffer]);}).catch(err=>{if(!this.closed){this.stop();this.onError(String(err));}});}else if(d?.type==='origin'&&Number.isFinite(d.frame)){this.originFrame=d.frame;this.waiters.splice(0).forEach(resolve=>resolve());}else if(d?.type==='health'){this.underrunFrames=d.underrunFrames;this.queuedFrames=d.queuedFrames;}};

  node.connect(this.gain);this.gain.connect(this.destination);
 }
 waitReady(){if(this.closed)return Promise.reject(Error('PCM source closed'));if(this.originFrame!==null)return Promise.resolve();return new Promise<void>((resolve,reject)=>{const complete=(error?:Error)=>{clearTimeout(timer);if(error)reject(error);else resolve();};const timer=setTimeout(()=>{this.waiters=this.waiters.filter(w=>w!==complete);reject(Error('PCM source did not start'));},2500);this.waiters.push(complete);});}
 transport(){return "ipc";}
 eventFrame(){return this.originFrame===null?undefined:Math.max(0,Math.round((this.ctx.currentTime+AUDIO_LOOKAHEAD_SECONDS)*this.ctx.sampleRate-this.originFrame));}
 setGain(level:number,muted:boolean){if(this.closed)return;this.gain.gain.setTargetAtTime(muted?0:Math.max(0,Math.min(1,level)),this.ctx.currentTime,.02);}
 stop(){if(this.closed)return;this.closed=true;this.waiters.splice(0).forEach(resolve=>resolve(Error('PCM source closed')));this.node?.port.postMessage({type:'close'});if(this.node)this.node.port.onmessage=null;this.node?.disconnect();this.gain.disconnect();this.node=null;}
}
