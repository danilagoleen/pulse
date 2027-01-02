import {NativePcmSource} from './StereoBus';
import { invoke } from '@tauri-apps/api/core';
import {DEXED_DEFAULTS,dexedPatch,surgeTonePatch, type TonePatch, type ToneValues, INTERNAL_DEFAULTS} from './ToneControls';
type Send = (command:string,args?:Record<string,unknown>)=>Promise<unknown>;
export type VoiceCatalogEntry={index:number;id:string;name:string;category:string;bank:string};
export type HostResponse = {ok:boolean;liveVoiceTracks?:number[];startupFallback?:boolean;ready?:boolean;presets?:string[];defaults?:ToneValues[];voice?:number;layout?:string[];lanePresets?:number[];laneToneDefaults?:TonePatch[];plugin?:string;lanePlugins?:string[];pluginCatalogs?:Record<string,{presets:string[];defaults?:ToneValues[];catalog?:VoiceCatalogEntry[]}>};
type Action = Record<string,unknown> & {op:string};
export class SurgeLayer {
  private queue:Promise<void>=Promise.resolve();
  private active=false;
  private plugin='surge';
  private generation=0;
  private held:number|null=null;
  private sounding=false;
  private latestCutoff:number|undefined;
  private cutoffQueued=false;
  private lastCutoff=NaN;
  private presets:string[]=[];
  private voice=0;
  private liveVoice=false;
  supportsLiveVoice(){return this.liveVoice;}
  adoptLiveVoice(index:number,tone:TonePatch){this.voice=index;this.lastCutoff=NaN;this.pendingTone=null;this.latestCutoff=undefined;if(Object.keys(tone).length)this.defaults[index]={...INTERNAL_DEFAULTS,...tone};}
  private defaults:ToneValues[]=[];
  private catalog:VoiceCatalogEntry[]=[];
  voiceCatalog(){return this.catalog.map(x=>({...x}));}
  catalogSize(){return this.catalog.length;}
  private pendingTone:TonePatch|null=null;
  private modQueued=false;
  private readonly send:Send;
  private pcmSource:NativePcmSource|null=null;
  private cleanup:Promise<unknown>=Promise.resolve();
  private lostFrames=0;
  private faults=0;
  private lastFault:string|null=null;
  private retireSource(){if(this.pcmSource){this.lostFrames+=this.pcmSource.underrunFrames;this.pcmSource.stop();this.pcmSource=null;}}
  private fail(g:number,error:unknown){
    if(g!==this.generation||!this.active)return;
    this.active=false;this.held=null;this.sounding=false;
    this.faults++;this.lastFault=String(error);this.retireSource();
    this.cleanup=this.send('surge_stop').catch(()=>{});
    this.onError(String(error));
  }
  constructor(send:Send=invoke,private readonly onError:(message:string)=>void=()=>{},track=0,private readonly pcm?:{context:AudioContext;destination:AudioNode}){
    // Legacy callers remain slot 0; additional tracks explicitly address the native host.
    this.send=track===0?send:(command,args)=>send(command,{...args,track});
  }
  isActive(){return this.active;}
  names(){return [...this.presets];}
  name(index:number){return this.presets[index];}
  index(){return this.voice;}
  presetDefaults(index=this.voice):ToneValues{return this.defaults[index]??(this.plugin==='dexed'?DEXED_DEFAULTS:INTERNAL_DEFAULTS);}
  async start(level:number,muted:boolean,preferred=0,patch:TonePatch={}):Promise<string[]>{
    const g=++this.generation;this.retireSource();this.held=null;this.sounding=false;this.lastCutoff=NaN;this.active=false;
    await this.cleanup;await this.queue;
    if(g!==this.generation)return [];
    const result=await this.send('surge_start',this.pcm?{pcm:true,sampleRate:this.pcm.context.sampleRate}:undefined) as HostResponse;
    if(g!==this.generation)return [];
    if(!result.ok||!result.ready||!result.presets?.length)throw Error('Surge host not ready');
    this.plugin=result.plugin??'surge';this.presets=result.presets;this.defaults=result.defaults??(this.plugin==='dexed'?[DEXED_DEFAULTS]:[]);this.voice=result.voice??0;
    try{const next=((preferred%this.presets.length)+this.presets.length)%this.presets.length;if(next!==this.voice){await this.send('surge_action',{command:{op:'preset',index:next}});this.voice=next;}if(Object.keys(patch).length)await this.send('surge_action',{command:this.parameterAction(this.normalizedTone(patch))});await this.send('surge_action',{command:{op:'master',level:this.pcm?1:level,muted:this.pcm?false:muted}});}
    catch(e){await this.send('surge_stop').catch(()=>{});throw e;}
    this.active=true;
    if(this.pcm){const context=this.pcm.context;const source=new NativePcmSource(context,this.pcm.destination,frames=>this.pullPcm(frames,g),message=>this.fail(g,message));this.pcmSource=source;try{await source.start();source.setGain(level,muted);}catch(e){source.stop();this.active=false;await this.send('surge_stop').catch(()=>{});throw e;}}
    return this.names();
  }
  private pullPcm(frames:number,g:number):Promise<ArrayBuffer>{
    const job=this.queue.then(async()=>{if(!this.active||g!==this.generation)throw Error('PCM source stopped');const result=await this.send('surge_render_pcm',{frames});if(result instanceof ArrayBuffer)return result;if(ArrayBuffer.isView(result))return new Uint8Array(result.buffer,result.byteOffset,result.byteLength).slice().buffer;throw Error('Native PCM is not binary');});
    this.queue=job.then(()=>{},()=>{});return job;
  }
  async flush(){let q:Promise<void>;do{q=this.queue;await q;await Promise.resolve()}while(q!==this.queue||this.modQueued||this.cutoffQueued);await this.cleanup;}
  adoptPrepared(result:HostResponse,track:number){
    ++this.generation;this.retireSource();this.held=null;this.sounding=false;this.pendingTone=null;this.latestCutoff=undefined;this.lastCutoff=NaN;this.cutoffQueued=false;this.modQueued=false;
    this.plugin=result.layout?.[track]??'surge';this.liveVoice=result.liveVoiceTracks?.includes(track)??false;this.active=this.plugin==='surge'||this.plugin==='dexed';this.presets=this.plugin==='dexed'?(result.pluginCatalogs?.dexed?.presets??[]):result.presets??[];this.defaults=this.plugin==='dexed'?this.presets.map(()=>DEXED_DEFAULTS):result.defaults??[];this.voice=result.lanePresets?.[track]??0;this.defaults=[...this.defaults];this.catalog=!this.active?[]:result.pluginCatalogs?.[this.plugin]?.catalog??this.presets.map((name,index)=>({name,index,id:this.plugin+':'+index,category:this.plugin==='surge'?'PULSE':'Factory',bank:this.plugin}));const tone=result.laneToneDefaults?.[track];if(tone&&Object.keys(tone).length)this.defaults[this.voice]={...INTERNAL_DEFAULTS,...tone};
    this.queue=Promise.resolve();this.cleanup=Promise.resolve();
  }
  async readyForPlay(){if(this.pcm&&!this.active)throw Error('Surge audio source not active');const source=this.pcmSource;if(!source)return;try{await source.waitReady();}catch(e){if(source===this.pcmSource)this.fail(this.generation,e);throw e;}}
  async pcmStats(){if(!this.pcmSource||!this.active)return null;return await this.send('surge_action',{command:{op:'pcm_stats'}});}
  pcmHealth(){return this.pcm?{underrunFrames:this.lostFrames+(this.pcmSource?.underrunFrames??0),queuedFrames:this.pcmSource?.queuedFrames??0,faults:this.faults,lastFault:this.lastFault,active:this.active,transport:this.pcmSource?.transport()??"off"}:null;}
  private enqueue(command:Action){
    if(!this.active)return;
    const g=this.generation;
    if(this.pcmSource&&['note','pulse','off','panic'].includes(command.op)){const atFrame=this.pcmSource.eventFrame();if(atFrame!==undefined)command={...command,atFrame};}
    this.queue=this.queue.then(async()=>{if(this.active&&g===this.generation){await this.send('surge_action',{command});}}).catch(e=>{this.fail(g,e)});
  }
  hold(note:number,velocity=96){
    if(!this.active||this.held===note)return;
    this.held=note;this.sounding=true;this.enqueue({op:'note',note,velocity});
  }
  pulse(note:number,gateMs:number,velocity=96){
    if(!this.active)return;
    this.held=null;this.sounding=true;this.enqueue({op:'pulse',note,velocity,seconds:gateMs/1000});
  }
  release(){if(!this.sounding)return;this.sounding=false;this.held=null;this.enqueue({op:'off'});}
  panic(){this.sounding=false;this.held=null;this.enqueue({op:'panic'});}
  cutoff(value:number){
    if(!this.active||!Number.isFinite(value))return;
    const next=Math.max(0,Math.min(1,value));
    if(Math.abs(next-this.lastCutoff)<.012)return;
    this.latestCutoff=next;
    if(this.cutoffQueued)return;
    this.cutoffQueued=true;const g=this.generation;
    this.queue=this.queue.then(async()=>{
      if(this.active&&g===this.generation&&this.latestCutoff!==undefined){
        const value=this.latestCutoff;this.latestCutoff=undefined;this.lastCutoff=value;
        await this.send('surge_action',{command:{op:'cutoff',value}});
      }
    }).catch(e=>{this.fail(g,e)}).finally(()=>{this.cutoffQueued=false;if(this.active&&this.latestCutoff!==undefined){const value=this.latestCutoff;this.latestCutoff=undefined;this.cutoff(value);}});
  }
  private normalizedTone(patch:TonePatch):TonePatch{return this.plugin==='dexed'?dexedPatch(patch):surgeTonePatch(patch,this.voice);}
  private parameterAction(values:TonePatch):Action{
    // A factory-only extended Gain command can still be queued while the
    // native standby adopts a different voice. Discard it there rather than
    // applying it to that new voice or treating it as a fatal host error.
    return {op:'parameters',values,...((values.gain??0)>1?{expectedVoice:this.voice}:{})};
  }
  parameters(patch:TonePatch){const values=this.normalizedTone(patch);if(Object.keys(values).length)this.enqueue(this.parameterAction(values));}
  modulate(patch:TonePatch){
    if(!this.active)return;this.pendingTone={...this.pendingTone,...this.normalizedTone(patch)};if(this.modQueued)return;
    this.modQueued=true;const g=this.generation;
    this.queue=this.queue.then(async()=>{const values=this.pendingTone;this.pendingTone=null;if(values&&this.active&&g===this.generation)await this.send('surge_action',{command:this.parameterAction(values)});}).catch(e=>{this.fail(g,e)}).finally(()=>{this.modQueued=false;if(this.pendingTone&&this.active)this.modulate(this.pendingTone);});
  }
  master(level:number,muted:boolean){if(this.pcmSource)this.pcmSource.setGain(level,muted);else this.enqueue({op:'master',level,muted});}
  pan(value:number){this.enqueue({op:'pan',value});}
  shift(delta:number):number{
    if(!this.active||!this.presets.length)return this.voice;
    this.pendingTone=null;this.lastCutoff=NaN;this.sounding=false;this.held=null;this.voice=(this.voice+delta+this.presets.length)%this.presets.length;
    this.enqueue({op:'preset',index:this.voice});return this.voice;
  }
  async stop(){
    this.retireSource();this.active=false;++this.generation;this.sounding=false;this.held=null;this.latestCutoff=undefined;this.pendingTone=null;
    await this.queue.catch(()=>{});await this.cleanup;this.cleanup=this.send('surge_stop').catch(()=>{});await this.cleanup;
  }
}
