import {invoke} from '@tauri-apps/api/core';
export type CheckKind='harmony'|'bpm';
export type InputClock={version:number;sampleRate:number;frames:number;valid:boolean;discontinuities:number;lastOffset:number;hostTimeNumer:number;hostTimeDenom:number;firstHostTicks?:string;lastHostTicks?:string;firstSampleTime?:number;lastSampleTime?:number};
export type OutputClock={frame:number;rate:number;clockEpoch:string;hostTimeValid:boolean;hostTicks?:string};
export type RhythmClock={state:'unknown'|'paired-unverified';reason:string;input?:InputClock;before?:OutputClock;after?:OutputClock;mappedBeatFrames?:number[];mappedDownbeatFrames?:number[];validUntilFrame?:number;freshAtAnchor?:boolean;ageAtAnchorMs?:number;deviceAlignmentProven:false;schedulingAllowed:false};
export type RhythmEvidence={state:'unknown'|'advisory';sampleRate:number;source:string;pulseCandidates:unknown[];tactus:{bpm:number;periodMs:number;phaseOffsetMs:number;gate:string}|null;beatOffsets:number[];lastSupportedOffset?:number|null;accentOffsets:{sample:number;kind:string}[];meterHypothesis:{numerator:number;denominator:number;evidence:string}|null;downbeatOffsets:number[];schedulingAllowed:false;reason:string;clock?:RhythmClock;structuralAdvisory?:{state:string;meter:number|null;downbeatOffsets:number[];candidates:unknown[];advisoryOnly:true}};
export type CheckResult={kind:CheckKind;state:'advisory'|'unknown';candidates:{root:string;scale:string;notes:number[];fit?:number|null}[];heard?:number[];bpm:number[];agreement:boolean;rhythm?:RhythmEvidence};
export type CheckStatus={phase:'idle'|'capture'|'analyze'|'result'|'error';kind?:CheckKind;result?:CheckResult;error?:string};
export function checkSeconds(bpm:number){return Math.min(24,Math.max(8,16*60/(Number.isFinite(bpm)&&bpm>0?bpm:120)));}
type Capture=(seconds:number,signal:AbortSignal,jobId:string)=>Promise<{pcm:Float32Array;sampleRate:number;timing?:InputClock}>;
type Analyze=(id:string,kind:CheckKind,pcm:Float32Array,sampleRate:number)=>Promise<CheckResult>;
function pcmBase64(pcm:Float32Array){const raw=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength);let str='';for(let i=0;i<raw.length;i+=8192)str+=String.fromCharCode(...raw.subarray(i,i+8192));return btoa(str);}
// Native capture-only queue avoids opening a second WebAudio output graph.
// PCM is returned through the sidecar pipe, not stored or monitored.
async function capture(seconds:number,signal:AbortSignal,jobId:string){
  if(signal.aborted)throw new Error('CHECK cancelled');
  const payload=await invoke<string|{pcmBase64:string;sampleRate:number;timing?:InputClock}>('check_capture',{seconds,jobId,timed:true});
  const encoded=typeof payload==='string'?payload:payload.pcmBase64;
  if(signal.aborted)throw new Error('CHECK cancelled');
  const binary=atob(encoded);const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  if(bytes.length%4!==0)throw new Error('Invalid CHECK PCM');
  return {pcm:new Float32Array(bytes.buffer),sampleRate:typeof payload==='string'?48000:payload.sampleRate,timing:typeof payload==='string'?undefined:payload.timing};
}
type ReadClock=()=>Promise<OutputClock|undefined>;
const outputClock:ReadClock=async()=>{try{return await invoke<OutputClock>('pulse_transport_action',{command:{op:'transport_clock'}});}catch{return undefined;}};
// Arithmetic uses signed BigInt differences of absolute host ticks; converting
// absolute ticks to JS Number would silently lose precision on long uptimes.
export function pairRhythmClock(rhythm:RhythmEvidence,input?:InputClock,before?:OutputClock,after?:OutputClock):RhythmClock {
  const unknown:RhythmClock={state:'unknown',reason:'Native timestamp pair unavailable or invalid',input,before,after,deviceAlignmentProven:false,schedulingAllowed:false};
  if(!input?.valid||input.discontinuities!==0||input.sampleRate!==rhythm.sampleRate||!before?.hostTimeValid||!after?.hostTimeValid||!before.clockEpoch||before.clockEpoch!==after.clockEpoch||
     before.rate!==48000||after.rate!==48000||!Number.isSafeInteger(before.frame)||!Number.isSafeInteger(after.frame)||after.frame<=before.frame||
     !input.firstHostTicks||!input.lastHostTicks||!before.hostTicks||!after.hostTicks||!input.hostTimeNumer||!input.hostTimeDenom||input.lastOffset<=0)return unknown;
  try {
    const first=BigInt(input.firstHostTicks),last=BigInt(input.lastHostTicks),left=BigInt(before.hostTicks),right=BigInt(after.hostTicks);
    if(first<=0n||last<=first||left<=0n||right<=left||first<left||last>right)return unknown;
    const msPerTick=input.hostTimeNumer/input.hostTimeDenom/1e6;
    const inputMs=Number(last-first)*msPerTick,outputMs=Number(right-left)*msPerTick;
    const inputFramesPerMs=input.lastOffset/inputMs,outputFramesPerMs=(after.frame-before.frame)/outputMs;
    // Reject implausible slopes or missing route continuity. Even paired valid
    // clocks do NOT establish acoustic device latency or permission to schedule.
    if(![msPerTick,inputMs,outputMs,inputFramesPerMs,outputFramesPerMs].every(Number.isFinite)||msPerTick<=0||Math.abs(inputFramesPerMs/(input.sampleRate/1000)-1)>.005||Math.abs(outputFramesPerMs/48-1)>.005)return unknown;
    const map=(sample:number)=>Math.round(before.frame+(Number(first-left)*msPerTick+sample/inputFramesPerMs)*outputFramesPerMs);
    const inWindow=(sample:number)=>Number.isInteger(sample)&&sample>=0&&sample<input.frames;
    if(!rhythm.beatOffsets.every(inWindow)||!rhythm.downbeatOffsets.every(inWindow))return unknown;
    const mappedBeatFrames=rhythm.beatOffsets.map(map),mappedDownbeatFrames=rhythm.downbeatOffsets.map(map);
    const lastBeat=rhythm.lastSupportedOffset!=null&&inWindow(rhythm.lastSupportedOffset)?map(rhythm.lastSupportedOffset):undefined,ttlMs=rhythm.tactus?Math.min(2000,4*rhythm.tactus.periodMs):0;
    const ageAtAnchorMs=lastBeat===undefined?undefined:(after.frame-lastBeat)/outputFramesPerMs;
    const validUntilFrame=lastBeat===undefined?undefined:Math.round(lastBeat+ttlMs*outputFramesPerMs);
    const freshAtAnchor=Boolean(ageAtAnchorMs!==undefined&&ageAtAnchorMs>=0&&ageAtAnchorMs<=ttlMs&&rhythm.tactus);
    return {...unknown,state:'paired-unverified',reason:'Host/sample clocks paired; acoustic route latency and device alignment not proven',mappedBeatFrames,mappedDownbeatFrames,validUntilFrame,freshAtAnchor,ageAtAnchorMs};
  }catch{return unknown;}
}
// This diagnostic is re-evaluated on a fresh native clock pair by the MCP read;
// arrival time of the Check response does not affect phase or expiry.
export function rhythmFreshAtClock(rhythm:RhythmEvidence|undefined,current:OutputClock|undefined):boolean{
  const clock=rhythm?.clock;
  return Boolean(clock?.state==='paired-unverified'&&clock.freshAtAnchor&&current?.hostTimeValid&&current.clockEpoch===clock.after?.clockEpoch&&current.rate===48000&&Number.isSafeInteger(current.frame)&&current.frame>=clock.after!.frame&&clock.validUntilFrame!==undefined&&current.frame<=clock.validUntilFrame);
}
export class AudioCheck{
  private run?:{id:string;controller:AbortController};
  constructor(private update:(state:CheckStatus)=>void,private collect:Capture=capture,
    private analyze:Analyze=(jobId,kind,pcm,sampleRate)=>invoke<CheckResult>('check_analyze',{jobId,kind,pcmBase64:pcmBase64(pcm),sampleRate}),
    private cancelNative:(id:string)=>Promise<unknown>=(jobId)=>invoke('check_cancel',{jobId}),
    private readClock:ReadClock=outputClock){}
  async start(kind:CheckKind,bpm:number){
    if(this.run)return;
    const job={id:crypto.randomUUID(),controller:new AbortController()};this.run=job;
    this.update({phase:'capture',kind});
    try{
      const before=this.readClock().catch(()=>undefined);
      const {pcm,sampleRate,timing}=await this.collect(checkSeconds(bpm),job.controller.signal,job.id);
      if(job.controller.signal.aborted)return;
      this.update({phase:'analyze',kind});
      const result=await this.analyze(job.id,kind,pcm,sampleRate);
      if(job.controller.signal.aborted)return;
      if(result.rhythm){
        const clock=pairRhythmClock(result.rhythm,timing,await before,await this.readClock().catch(()=>undefined));
        if(job.controller.signal.aborted)return;
        result.rhythm={...result.rhythm,clock,schedulingAllowed:false};
      }
      if(!job.controller.signal.aborted)this.update({phase:'result',kind,result});
    }catch(e){if(!job.controller.signal.aborted)this.update({phase:'error',kind,error:String(e)});}
    finally{if(this.run===job)this.run=undefined;}
  }
  cancel(){const job=this.run;if(job){job.controller.abort();void this.cancelNative(job.id).catch(()=>{});}this.update({phase:'idle'});}
}
