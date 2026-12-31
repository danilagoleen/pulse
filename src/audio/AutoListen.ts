import {invoke} from '@tauri-apps/api/core';
import type {CheckKind,CheckResult,RhythmEvidence} from './AudioCheck';
export const AUTO_RATE=48000,AUTO_WINDOW=16*AUTO_RATE,AUTO_HOP=8*AUTO_RATE,AUTO_MEMORY=48*AUTO_RATE;
export type AutoTiming={version:number;sequence:number;startOffset:number;frames:number;sampleRate:number;sampleValid:boolean;hostValid:boolean;discontinuities:number;firstSampleTime?:number;lastSampleTime?:number;lastOffset:number;firstHostTicks?:string;lastHostTicks?:string;hostTimeNumer?:number;hostTimeDenom?:number};
export type AutoPacket={sampleRate:number;pcmBase64:string;timing:AutoTiming};
export type RollingObservation={phaseFrame:number;periodFrames:number;lastSupportedFrame:number};
export type RollingRhythmSnapshot={state:'unknown'|'candidate'|'consistent';observations:number;rejected:number;innovationMs:number|null;uncertaintyMs:number|null;periodMs:number|null;predictedNextSample:number|null;ageSeconds:number|null;reason:string};
export type DownbeatSnapshot={state:'unknown'|'pending'|'user-anchor'|'beat-supported'|'bar-supported'|'rejected'|'stale';source:'user-tap'|null;hostTicks:string|null;tapSample:number|null;refinedSample:number|null;uncertaintyMs:number|null;beatPeriodMs:number|null;meter:number|null;observations:number;residualMs:number|null;reason:string;schedulingAllowed:false};
const noDownbeat=(reason='No user downbeat tap'):DownbeatSnapshot=>({state:'unknown',source:null,hostTicks:null,tapSample:null,refinedSample:null,uncertaintyMs:null,beatPeriodMs:null,meter:null,observations:0,residualMs:null,reason,schedulingAllowed:false});
// A tap provides bar polarity, not measured meter or an acoustic route lock.
// Native ingress + user reaction uncertainty is intentionally conservative.
export class DownbeatTracker {
 private value=noDownbeat();private lastSupported:number|null=null;private misses=0;private tapAtFrame=0;
 tap(hostTicks:string,capturedThrough=0){this.value={...noDownbeat('Waiting for matching input clock packet'),state:'pending',source:'user-tap',hostTicks,uncertaintyMs:150};this.lastSupported=null;this.misses=0;this.tapAtFrame=capturedThrough;}
 mapped(sample:number){if(this.value.state!=='pending')return;this.value={...this.value,state:'user-anchor',tapSample:sample,refinedSample:sample,reason:'User-marked downbeat; waiting for independent audio evidence'};}
 invalidate(reason:string){if(this.value.source)this.value={...this.value,state:'rejected',meter:null,refinedSample:null,reason};}
 observe(r:RhythmEvidence|undefined,start:number,end:number,trusted:boolean){
  const v=this.value;
  if(v.tapSample===null||v.state==='rejected'||v.state==='stale')return;
  if(!trusted){this.invalidate('Input clock is discontinuous');return;}
  const t=r?.tactus,last=r?.lastSupportedOffset;
  if(!t||last==null||!Number.isFinite(t.periodMs)||t.periodMs<160||t.periodMs>2000||!Number.isFinite(t.phaseOffsetMs)||!Number.isSafeInteger(last)||last<0||last>=end-start){
   if(end>v.tapSample&&++this.misses>=2)this.value={...v,state:'stale',meter:null,reason:'Independent beat evidence unavailable'};return;
  }
  const supported=start+last;if(supported<v.tapSample||this.lastSupported!==null&&supported<=this.lastSupported)return;
  if(this.lastSupported!==null&&supported-this.lastSupported>16*AUTO_RATE){this.value={...v,state:'stale',meter:null,reason:'Independent observations lost phase continuity; tap again'};return;}
  const period=t.periodMs*48,phase=start+t.phaseOffsetMs*48;
  const base=v.refinedSample??v.tapSample;
  const corrected=phase+Math.round((base-phase)/period)*period;
  const residual=(corrected-base)/48;
  const tolerance=v.observations?Math.min(100,Math.max(40,(v.uncertaintyMs??150))):Math.min(150,t.periodMs*.30);
  if(Math.abs(residual)>tolerance||v.beatPeriodMs!==null&&Math.abs(t.periodMs/v.beatPeriodMs-1)>.0075){this.invalidate('Independent beat phase or tempo refuted the user anchor');return;}
  // Bar evidence must be separately emitted by the independent head.
  const head=r?.structuralAdvisory;
  const meter=r?.meterHypothesis?.numerator??(head?.state==='advisory-combined'?head.meter:null);
  const offsets=r?.downbeatOffsets.length?r.downbeatOffsets:head?.state==='advisory-combined'?head.downbeatOffsets:[];
  let barSupported=false;
  if(meter&&meter>=2&&meter<=12&&offsets.length){
   const bar=period*meter;
   const errors=offsets.filter(x=>Number.isSafeInteger(x)&&x>=0&&x<end-start).map(x=>Math.abs((start+x-corrected)-Math.round((start+x-corrected)/bar)*bar)/48);
   if(errors.length){if(errors.some(e=>e>Math.min(150,t.periodMs*.30))){this.invalidate('Independent bar polarity disagrees with user tap');return;}barSupported=true;}
  }
  this.lastSupported=supported;this.misses=0;
  this.value={...v,state:barSupported?'bar-supported':'beat-supported',refinedSample:Math.round(corrected),uncertaintyMs:Math.max(25,Math.abs(residual),v.observations? (v.uncertaintyMs??150)*.70:75),beatPeriodMs:t.periodMs,meter:barSupported?meter:null,observations:v.observations+1,residualMs:residual,reason:barSupported?'User anchor agrees with independent beat and bar evidence; no acoustic lock':'User anchor agrees with beat grid; bar length/polarity not independently established'};
 }
 snapshot(capturedThrough:number):DownbeatSnapshot{
  const v=this.value;
  if(v.state==='pending'&&capturedThrough-this.tapAtFrame>12*AUTO_RATE){this.invalidate('Tap cannot be mapped to a valid native input timestamp');return {...this.value};}
  const age=this.lastSupported??v.tapSample;
  if(age!==null&&capturedThrough-age>(this.lastSupported===null?24:12)*AUTO_RATE&&v.state!=='rejected')return {...v,state:'stale',meter:null,reason:'Last independent support is stale'};
  return {...v};
 }
}
export type AutoListenSnapshot={enabled:boolean;phase:'off'|'starting'|'listening'|'analyzing'|'stopping'|'error';status:string;capturedSeconds:number;contiguousSeconds:number;gapCount:number;analysisCount:number;rhythmConfidence:RollingRhythmSnapshot;latestBpm:number[];latestHarmony:CheckResult|null;latestRhythm:RhythmEvidence|null;harmonyAgeSeconds?:number;analysisStartSample?:number;analysisEndSample?:number;sampleClockTrusted:boolean;downbeat:DownbeatSnapshot;schedulingAllowed:false};
const unknown=(reason='No observations',rejected=0):RollingRhythmSnapshot=>({state:'unknown',observations:0,rejected,innovationMs:null,uncertaintyMs:null,periodMs:null,predictedNextSample:null,ageSeconds:null,reason});
export const initialAutoListen=():AutoListenSnapshot=>({enabled:false,phase:'off',status:'AUTO Listen off',capturedSeconds:0,contiguousSeconds:0,gapCount:0,analysisCount:0,rhythmConfidence:unknown(),latestBpm:[],latestHarmony:null,latestRhythm:null,sampleClockTrusted:false,downbeat:noDownbeat(),schedulingAllowed:false});
const within=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi;
// Audio packets stay only in process/WebView memory. Native packet sequence and
// hardware sample time agree before joining windows. A gap resets history.
export class AutoPcmRing {
 private blocks:{start:number;pcm:Float32Array;timing:AutoTiming}[]=[];
 private previous:AutoTiming|null=null;
 private end=0;private count=0;private trusted=false;
 gaps=0;
 get endFrame(){return this.end;}
 get frames(){return this.count;}
 get sampleClockTrusted(){return this.trusted;}
 clear(){this.blocks=[];this.previous=null;this.end=0;this.count=0;this.trusted=false;}
 append(t:AutoTiming,pcm:Float32Array){
  if(t.version!==1||t.sampleRate!==AUTO_RATE||!within(t.sequence,1,Number.MAX_SAFE_INTEGER)||!within(t.startOffset,0,Number.MAX_SAFE_INTEGER)||!within(t.frames,1,196096)||t.frames!==pcm.length)throw Error('Invalid AUTO PCM packet');
  const prev=this.previous;
  const stampOK=t.sampleValid&&t.discontinuities===0&&Number.isFinite(t.firstSampleTime)&&Number.isFinite(t.lastSampleTime)&&within(t.lastOffset,0,t.frames-1)&&Math.abs((t.lastSampleTime!-t.firstSampleTime!)-t.lastOffset)<.5;
  const packetJoined=!!prev&&t.sequence===prev.sequence+1&&t.startOffset===prev.startOffset+prev.frames;
  const sampleGap=!!prev&&stampOK&&this.trusted&&(!Number.isFinite(prev.firstSampleTime)||Math.abs(t.firstSampleTime!-prev.firstSampleTime!-prev.frames)>=.5);
  const gap=!!prev&&(!packetJoined||sampleGap||t.discontinuities!==0||stampOK!==this.trusted);
  if(gap){this.blocks=[];this.count=0;this.gaps++;}
  this.trusted=stampOK;
  this.blocks.push({start:t.startOffset,pcm,timing:t});this.count+=pcm.length;
  this.end=t.startOffset+t.frames;this.previous=t;
  while(this.count>AUTO_MEMORY&&this.blocks.length>1){const b=this.blocks.shift()!;this.count-=b.pcm.length;}
  return gap;
 }
 // Host timestamps are mapped only inside an actual continuous packet, never
 // extrapolated from receipt time. BigInt subtraction avoids uptime precision loss.
 mapHostTicks(ticks:string):number|null{
  if(!this.trusted)return null;
  try{const stamp=BigInt(ticks);for(const block of this.blocks){
   const t=block.timing;if(!t.hostValid||!t.firstHostTicks||!t.lastHostTicks||!t.hostTimeNumer||!t.hostTimeDenom||t.lastOffset<=0)continue;
   const first=BigInt(t.firstHostTicks),last=BigInt(t.lastHostTicks);
   if(first<=0n||last<=first||stamp<first)continue;
   const duration=Number(last-first)*t.hostTimeNumer/t.hostTimeDenom/1e6;
   const slope=t.lastOffset/duration;if(!Number.isFinite(slope)||Math.abs(slope/48-1)>.005)continue;
   const offset=Number(stamp-first)*t.hostTimeNumer/t.hostTimeDenom/1e6*slope;
   if(offset>=0&&offset<t.frames)return Math.round(t.startOffset+offset);
  }}catch{}return null;
 }
 latest(length=AUTO_WINDOW):{pcm:Float32Array;start:number;end:number;sampleClockTrusted:boolean}|null{
  if(this.count<length)return null;
  const pcm=new Float32Array(length);let remaining=length;
  for(let i=this.blocks.length-1;i>=0&&remaining;i--){
   const block=this.blocks[i].pcm,n=Math.min(remaining,block.length);
   pcm.set(block.subarray(block.length-n),remaining-n);remaining-=n;
  }
  return {pcm,start:this.end-length,end:this.end,sampleClockTrusted:this.trusted};
 }
}
// Rolling candidate tracker: each new overlapping analysis window predicts the
// next beat in the input sample clock and the next observation tests innovation.
// This is an interval-level diagnostic, NOT a frame-accurate per-beat live PLL.
export class RollingRhythm {
 private anchor:number|null=null;
 private period=0; private lastSupported=0;
 private n=0;private misses=0;private rejected=0;
 private innovation:number|null=null;private uncertainty=0;private reason='Waiting for timestamped rhythm evidence';
 reset(reason='Capture gap or invalid sample clock'){
  this.anchor=null;this.period=0;this.n=0;this.misses=0;this.innovation=null;this.uncertainty=0;this.reason=reason;
 }
 observe(r:RhythmEvidence|undefined,start:number,end:number,trusted:boolean){
  if(!trusted){this.reset('Sample-clock continuity unverified');return;}
  if(!r?.tactus||r.lastSupportedOffset==null||!Number.isFinite(r.tactus.periodMs)||r.tactus.periodMs<160||r.tactus.periodMs>2000||!within(r.lastSupportedOffset,0,end-start-1)||!Number.isFinite(r.tactus.phaseOffsetMs)){
   this.misses++;this.reason='New window did not support a tactus';if(this.misses>=2)this.reset(this.reason);return;
  }
  const period=r.tactus.periodMs*48,phase=start+r.tactus.phaseOffsetMs*48,last=start+r.lastSupportedOffset;
  const observed=phase+Math.round((last-phase)/period)*period;
  if(Math.abs(observed-last)>1920){this.misses++;this.reason='Observed onset too far from estimated beat';if(this.misses>=2)this.reset(this.reason);return;}
  if(this.anchor!==null&&last<=this.lastSupported){return;} // overlap alone is not another observation
  if(this.anchor===null){this.anchor=observed;this.period=period;this.lastSupported=last;this.n=1;this.misses=0;this.uncertainty=25;this.reason='One advisory tactus window';return;}
  const predicted=this.anchor+Math.round((observed-this.anchor)/this.period)*this.period;
  const delta=(observed-predicted)/48;const periodDelta=Math.abs(period-this.period)/this.period;
  this.innovation=delta;
  if(Math.abs(delta)>40||periodDelta>.0075){
   this.rejected++;this.anchor=observed;this.period=period;this.lastSupported=last;this.n=1;this.misses=0;this.uncertainty=Math.max(25,Math.abs(delta));this.reason='Previous prediction refuted; acquiring new candidate';return;
  }
  // Bounded refinement: preserve phase continuity and do not snap to each loud attack.
  this.anchor=predicted+.35*(observed-predicted);this.period+=.25*(period-this.period);
  this.lastSupported=last;this.n++;this.misses=0;this.uncertainty=Math.max(18,.65*this.uncertainty+.35*Math.abs(delta));
  this.reason=this.n>=3?'Consistent overlapping interval evidence; no acoustic lock':'Prediction corroborated by new interval';
 }
 snapshot(capturedThrough:number):RollingRhythmSnapshot{
  if(this.anchor===null||!this.period)return unknown(this.reason,this.rejected);
  const age=Math.max(0,(capturedThrough-this.lastSupported)/AUTO_RATE);
  if(age>12)return {...unknown('Last supported rhythm observation is stale',this.rejected),ageSeconds:age};
  const next=this.anchor+(Math.floor((capturedThrough-this.anchor)/this.period)+1)*this.period;
  return {state:this.n>=3&&this.misses===0&&age<=6?'consistent':'candidate',observations:this.n,rejected:this.rejected,innovationMs:this.innovation,uncertaintyMs:Math.round((this.uncertainty+age*2)*10)/10,periodMs:this.period/48,predictedNextSample:Math.round(next),ageSeconds:age,reason:this.reason};
 }
}
const decode=(b64:string)=>{const b=atob(b64),r=new Uint8Array(b.length);for(let i=0;i<b.length;i++)r[i]=b.charCodeAt(i);if(r.length%4)throw Error('Invalid AUTO PCM');return new Float32Array(r.buffer);};
const encode=(pcm:Float32Array)=>{const bytes=new Uint8Array(pcm.buffer,pcm.byteOffset,pcm.byteLength);let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str);};
type AutoDeps={tap?:(sessionId:string)=>Promise<{hostTicks:string}>;start:(sessionId:string)=>Promise<unknown>;read:(sessionId:string)=>Promise<AutoPacket>;stop:(sessionId:string)=>Promise<unknown>;analyze:(sessionId:string,jobId:string,kind:CheckKind,pcm:Float32Array)=>Promise<CheckResult>;cancel:(jobId:string)=>Promise<unknown>};
const nativeDeps:AutoDeps={
 tap:sessionId=>invoke('check_auto_tap',{sessionId}),
 start:sessionId=>invoke('check_auto_start',{sessionId}),read:sessionId=>invoke('check_auto_read',{sessionId}),stop:sessionId=>invoke('check_auto_stop',{sessionId}),
 analyze:(autoSessionId,jobId,kind,pcm)=>invoke('check_analyze',{autoSessionId,jobId,kind,sampleRate:AUTO_RATE,pcmBase64:encode(pcm)}),
 cancel:jobId=>invoke('check_cancel',{jobId})
};
type Run={id:string;stopped:boolean;stopping?:boolean;started:boolean;startPromise?:Promise<unknown>;ring:AutoPcmRing;tracker:RollingRhythm;downbeat:DownbeatTracker;tapSerial:number;lastAnalysis:number;analysisCount:number;analysisId?:string;generation:number;latestBpm:number[];latestHarmony:CheckResult|null;latestRhythm:RhythmEvidence|null;harmonyEnd?:number;analysisStart?:number;analysisEnd?:number;note?:string};
export class AutoListen {
 private run?:Run;
 private state=initialAutoListen();
 constructor(private update:(s:AutoListenSnapshot)=>void,private deps:AutoDeps=nativeDeps){}
 get active(){return !!this.run;}
 get snapshot(){return this.state;}
 private publish(run:Run,phase:AutoListenSnapshot['phase'],status:string){
  if(this.run!==run)return;
  this.state={enabled:true,phase,status,capturedSeconds:run.ring.endFrame/AUTO_RATE,contiguousSeconds:run.ring.frames/AUTO_RATE,gapCount:run.ring.gaps,analysisCount:run.analysisCount,rhythmConfidence:run.tracker.snapshot(run.ring.endFrame),latestBpm:run.latestBpm,latestHarmony:run.harmonyEnd!==undefined&&run.ring.endFrame-run.harmonyEnd<=48*AUTO_RATE?run.latestHarmony:null,harmonyAgeSeconds:run.harmonyEnd===undefined?undefined:Math.max(0,(run.ring.endFrame-run.harmonyEnd)/AUTO_RATE),latestRhythm:run.latestRhythm,analysisStartSample:run.analysisStart,analysisEndSample:run.analysisEnd,sampleClockTrusted:run.ring.sampleClockTrusted,downbeat:run.downbeat.snapshot(run.ring.endFrame),schedulingAllowed:false};
  this.update(this.state);
 }
 async start(){
  if(this.run)return;
  const run:Run={id:crypto.randomUUID(),stopped:false,started:false,ring:new AutoPcmRing(),tracker:new RollingRhythm(),downbeat:new DownbeatTracker(),tapSerial:0,lastAnalysis:0,analysisCount:0,generation:0,latestBpm:[],latestHarmony:null,latestRhythm:null};
  this.run=run;this.publish(run,'starting','AUTO microphone starting');
  try{
   run.startPromise=this.deps.start(run.id);await run.startPromise;run.started=true;
   if(run.stopped||this.run!==run){await this.deps.stop(run.id).catch(()=>{});return;}
   this.publish(run,'listening','Listening for first continuous interval');
   void this.readLoop(run);
  }catch(error){if(!run.stopped&&this.run===run)await this.fail(run,String(error));}
 }
 async tapDownbeat(){
  const run=this.run;if(!run||run.stopped||!run.started||!this.deps.tap)return;
  const serial=++run.tapSerial,generation=run.generation,issued=performance.now();
  try{const stamp=await this.deps.tap(run.id);
   if(this.run!==run||run.stopped||serial!==run.tapSerial||generation!==run.generation)return;
   run.downbeat.tap(stamp.hostTicks,run.ring.endFrame);
   if(performance.now()-issued>150){run.downbeat.invalidate('Native tap command was delayed; tap again');}else this.mapTap(run);this.publish(run,run.analysisId?'analyzing':'listening','User downbeat tapped');
  }catch(error){if(this.run===run&&!run.stopped)this.publish(run,this.state.phase,'Tap clock unavailable: '+String(error));}
 }
 private mapTap(run:Run){
  const d=run.downbeat.snapshot(run.ring.endFrame);if(d.state!=='pending'||!d.hostTicks)return;
  const mapped=run.ring.mapHostTicks(d.hostTicks);if(mapped!==null)run.downbeat.mapped(mapped);
 }
 private async readLoop(run:Run){
  try{
   while(!run.stopped&&this.run===run){
    const packet=await this.deps.read(run.id);
    if(run.stopped||this.run!==run)return;
    if(packet.sampleRate!==AUTO_RATE)throw Error('AUTO capture sample rate changed');
    const gap=run.ring.append(packet.timing,decode(packet.pcmBase64));
    if(gap){run.generation++;run.tracker.reset();run.downbeat.invalidate('Capture gap; tap again');run.latestBpm=[];run.latestHarmony=null;run.harmonyEnd=undefined;run.latestRhythm=null;run.note='Input gap; collecting a new interval';if(run.analysisId)void this.deps.cancel(run.analysisId).catch(()=>{});}
    this.mapTap(run);
    // Quick rhythm first; slower harmony every four windows (one worker only).
    // Harmony may use the larger 24s window from the same contiguous history.
    const kind:CheckKind=run.analysisCount%4===1?'harmony':'bpm';
    const window=run.ring.latest(kind==='harmony'&&run.ring.frames>=24*AUTO_RATE?24*AUTO_RATE:AUTO_WINDOW);
    if(window&&!run.analysisId&&(run.lastAnalysis===0||window.end-run.lastAnalysis>=AUTO_HOP)){
     run.lastAnalysis=window.end;
     void this.analyze(run,window,kind);
    }
    this.publish(run,run.analysisId?'analyzing':'listening',run.note??(run.analysisId?'Listening · analyzing rolling window':'Listening'));
   }
  }catch(error){if(!run.stopped&&this.run===run)await this.fail(run,String(error));}
 }
 private async analyze(run:Run,window:NonNullable<ReturnType<AutoPcmRing['latest']>>,kind:CheckKind){
  const id=crypto.randomUUID(),generation=run.generation;
  run.analysisId=id;run.note=undefined;this.publish(run,'analyzing','Listening · analyzing rolling window');
  try{
   const result=await this.deps.analyze(run.id,id,kind,window.pcm);
   if(run.stopped||this.run!==run||generation!==run.generation)return;
   run.analysisCount++;
   run.latestBpm=result.bpm;if(kind==='harmony'){run.latestHarmony=result;run.harmonyEnd=window.end;}
   run.latestRhythm=result.rhythm??null;
   run.analysisStart=window.start;run.analysisEnd=window.end;
   run.tracker.observe(result.rhythm,window.start,window.end,window.sampleClockTrusted);
   run.downbeat.observe(result.rhythm,window.start,window.end,window.sampleClockTrusted);
   run.note=undefined;
  }catch(error){
   if(!run.stopped&&this.run===run&&generation===run.generation){run.analysisCount++;run.note='Analysis unavailable: '+String(error);run.tracker.observe(undefined,window.start,window.end,window.sampleClockTrusted);run.downbeat.observe(undefined,window.start,window.end,window.sampleClockTrusted);}
  }finally{
   if(run.analysisId===id)run.analysisId=undefined;
   if(!run.stopped&&this.run===run)this.publish(run,'listening',run.note??'Listening');
  }
 }
 private async fail(run:Run,error:string){
  run.stopped=true;if(run.analysisId)void this.deps.cancel(run.analysisId).catch(()=>{});
  try{await this.deps.stop(run.id);}catch(stopError){run.ring.clear();this.publish(run,'error','AUTO stop not confirmed; click ON to retry: '+String(stopError));return;}
  run.ring.clear();if(this.run===run){this.run=undefined;this.state={...initialAutoListen(),phase:'error',status:error};this.update(this.state);}
 }
 async stop(){
  const run=this.run;if(!run||run.stopping)return;
  run.stopped=true;run.stopping=true;this.publish(run,'stopping','Stopping AUTO microphone');
  if(run.analysisId)void this.deps.cancel(run.analysisId).catch(()=>{});
  try{await run.startPromise?.catch(()=>{});await this.deps.stop(run.id);}
  catch(error){run.stopping=false;run.ring.clear();this.publish(run,'error','AUTO stop not confirmed; click ON to retry: '+String(error));throw error;}
  run.ring.clear();if(this.run===run){this.run=undefined;this.state=initialAutoListen();this.update(this.state);}
 }
}
