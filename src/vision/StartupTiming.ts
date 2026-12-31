import {invoke} from '@tauri-apps/api/core';
export type StartupStage = 'permission'|'get_user_media'|'video_play'|'model_init'|'first_frame'|'engine_switch'|'host_ready'|'total';
type Kind='camera'|'surge'|'warmup';
export type TimingEvent={kind:Kind;run:number;stage:StartupStage;elapsedMs:number;ok:boolean};
function record(event:TimingEvent){ console.info('[Pulse startup]',event);void invoke('append_startup_timing',event).catch(()=>{}); }
/** Record completed stages only, without blocking user-visible startup on disk I/O. */
export class StartupTiming {
  private start:number;private stageStart:number;private stage:StartupStage|null=null;private done=false;
  constructor(private readonly kind:Kind,private readonly write:(event:TimingEvent)=>void=record,private readonly now:()=>number=()=>performance.now(),private readonly run=Date.now()) {this.start=this.stageStart=now();}
  begin(stage:StartupStage){if(this.done)return;const t=this.now();this.flush(t,true);this.stage=stage;this.stageStart=t;}
  finish(ok:boolean){if(this.done)return;this.done=true;const t=this.now();this.flush(t,ok);this.write({kind:this.kind,run:this.run,stage:'total',elapsedMs:t-this.start,ok});}
  private flush(t:number,ok:boolean){if(this.stage)this.write({kind:this.kind,run:this.run,stage:this.stage,elapsedMs:t-this.stageStart,ok});}
}
