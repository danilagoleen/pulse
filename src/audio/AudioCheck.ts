import {invoke} from '@tauri-apps/api/core';
export type CheckKind='harmony'|'bpm';
export type CheckResult={kind:CheckKind;state:'advisory'|'unknown';candidates:{root:string;scale:string;notes:number[];fit?:number|null}[];heard?:number[];bpm:number[];agreement:boolean};
export type CheckStatus={phase:'idle'|'capture'|'analyze'|'result'|'error';kind?:CheckKind;result?:CheckResult;error?:string};
export function checkSeconds(bpm:number){return Math.min(24,Math.max(8,16*60/(Number.isFinite(bpm)&&bpm>0?bpm:120)));}
type Capture=(seconds:number,signal:AbortSignal,jobId:string)=>Promise<{pcm:Float32Array;sampleRate:number}>;
type Analyze=(id:string,kind:CheckKind,pcm:Float32Array,sampleRate:number)=>Promise<CheckResult>;
function pcmBase64(pcm:Float32Array){const raw=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength);let str='';for(let i=0;i<raw.length;i+=8192)str+=String.fromCharCode(...raw.subarray(i,i+8192));return btoa(str);}
// Native capture-only queue avoids opening a second WebAudio output graph.
// PCM is returned through the sidecar pipe, not stored or monitored.
async function capture(seconds:number,signal:AbortSignal,jobId:string){
  if(signal.aborted)throw new Error('CHECK cancelled');
  const encoded=await invoke<string>('check_capture',{seconds,jobId});
  if(signal.aborted)throw new Error('CHECK cancelled');
  const binary=atob(encoded);const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  if(bytes.length%4!==0)throw new Error('Invalid CHECK PCM');
  return {pcm:new Float32Array(bytes.buffer),sampleRate:48000};
}
export class AudioCheck{
  private run?:{id:string;controller:AbortController};
  constructor(private update:(state:CheckStatus)=>void,private collect:Capture=capture,
    private analyze:Analyze=(jobId,kind,pcm,sampleRate)=>invoke<CheckResult>('check_analyze',{jobId,kind,pcmBase64:pcmBase64(pcm),sampleRate}),
    private cancelNative:(id:string)=>Promise<unknown>=(jobId)=>invoke('check_cancel',{jobId})){}
  async start(kind:CheckKind,bpm:number){
    if(this.run)return;
    const job={id:crypto.randomUUID(),controller:new AbortController()};this.run=job;
    this.update({phase:'capture',kind});
    try{
      const {pcm,sampleRate}=await this.collect(checkSeconds(bpm),job.controller.signal,job.id);
      if(job.controller.signal.aborted)return;
      this.update({phase:'analyze',kind});
      const result=await this.analyze(job.id,kind,pcm,sampleRate);
      if(!job.controller.signal.aborted)this.update({phase:'result',kind,result});
    }catch(e){if(!job.controller.signal.aborted)this.update({phase:'error',kind,error:String(e)});}
    finally{if(this.run===job)this.run=undefined;}
  }
  cancel(){const job=this.run;if(job){job.controller.abort();void this.cancelNative(job.id).catch(()=>{});}this.update({phase:'idle'});}
}
