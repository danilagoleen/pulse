#include "sample_clock.h"
#include <stdatomic.h>
#include <math.h>
#include <string.h>
#include <limits.h>
enum { FREE=0,WRITING=1,PENDING=2,ACTIVE=3 };
typedef struct { _Atomic int state; uint64_t epoch,startFrame; double framesPerStep,initialPhase; int length,count,batch; SCEvent events[SC_LIMIT]; } Plan;
typedef struct {uint64_t epoch;int mode,note,velocity;uint32_t gate,interval;} LiveCommand;
typedef struct {
 Plan slots[3]; _Atomic uint64_t pending; _Atomic uint64_t stopEpoch,latestEpoch,dropped,notes,firstNote,lastNote,lastNoteEpoch;
 _Atomic uint64_t pendingVoice;
 /* Bounded SPSC mailbox, host producer / real-time lane consumer.
  * Consumer coalesces to the most recent valid command per render block. */
 LiveCommand liveQueue[64]; _Atomic unsigned liveHead,liveTail;
 uint64_t liveSerial; int liveOwned; uint64_t liveGate;
 int patternNote,patternVel; uint32_t patternInterval;
 int active; int initialized,index; uint64_t origin,cycle,gateEnd; int gateNote;
 _Atomic uint64_t phaseBits,bpmBits,displayCycle,displayLength,displayEpoch; _Atomic int note; uint64_t totalCycles; double phaseOffset;
} Lane;
static Lane lanes[SC_TRACKS];
static _Atomic uint64_t batchState,latestFrame;
uint64_t sc_latest_frame(void){return atomic_load(&latestFrame);}
static int valid(int t){return t>=0&&t<SC_TRACKS;}
int sc_submit_phase(int t,uint64_t epoch,uint64_t start,double bpm,int length,double phase,const SCEvent*e,int count){
 if(!valid(t)||!epoch||start>(UINT64_MAX>>2)||!isfinite(bpm)||bpm<20||bpm>300||length<1||length>256||!isfinite(phase)||phase<0||phase>=length||count<0||count>SC_LIMIT||(count&&!e))return 0;
 for(int i=0;i<count;i++){
  if(!isfinite(e[i].step)||e[i].step<0||e[i].step>length||(i&&e[i].step<e[i-1].step)||e[i].op<SC_OFF||e[i].op>SC_PULSE)return 0;
  if(e[i].op!=SC_OFF&&(e[i].note<0||e[i].note>127||e[i].velocity<1||e[i].velocity>127||e[i].step>=length))return 0;
  if(e[i].op==SC_PULSE&&(!isfinite(e[i].gateSteps)||!isfinite(e[i].intervalSteps)||e[i].gateSteps<=0||e[i].intervalSteps<=0||e[i].gateSteps>e[i].intervalSteps||e[i].gateSteps+e[i].step>length+1e-7))return 0;
 }
 Lane*l=&lanes[t];uint64_t prior=atomic_load(&l->latestEpoch);if(epoch<=prior||epoch<=atomic_load(&l->stopEpoch))return 0;
 int slot=-1;for(int i=0;i<3;i++){int expected=FREE;if(atomic_compare_exchange_strong(&l->slots[i].state,&expected,WRITING)){slot=i;break;}}
 if(slot<0)return 0;
 Plan*p=&l->slots[slot];p->epoch=epoch;p->startFrame=start;p->framesPerStep=720000.0/bpm;p->length=length;p->initialPhase=phase;p->count=count;p->batch=atomic_load(&batchState)==UINT64_MAX;if(count)memcpy(p->events,e,count*sizeof(SCEvent));
 atomic_store(&p->state,PENDING);atomic_store(&l->latestEpoch,epoch);
 uint64_t old=atomic_exchange(&l->pending,(start<<2)|((uint64_t)slot+1));if(old)atomic_store(&l->slots[(old&3)-1].state,FREE);
 return 1;
}
int sc_submit(int t,uint64_t epoch,uint64_t start,double bpm,int length,const SCEvent*e,int count){return sc_submit_phase(t,epoch,start,bpm,length,0,e,count);}
void sc_stop(int t,uint64_t epoch){if(valid(t)){Lane*l=&lanes[t];sc_cancel_voice(t);uint64_t before=atomic_load(&l->stopEpoch);while(epoch>before&&!atomic_compare_exchange_weak(&l->stopEpoch,&before,epoch)){} }}
/* Control-thread check: no unretired epoch, no pending/active audible plan.
 * Uses only atomics, so the native host can reject graph swaps during transport. */
int sc_is_idle(int t){if(!valid(t))return 0;Lane*l=&lanes[t];return atomic_load(&l->latestEpoch)<=atomic_load(&l->stopEpoch)&&atomic_load(&l->displayLength)==0&&atomic_load(&l->pending)==0;}
int sc_batch_begin(void){
 if(atomic_load(&batchState)==UINT64_MAX)return 0;
 for(int i=0;i<SC_TRACKS;i++)if(!sc_is_idle(i))return 0;
 atomic_store(&batchState,UINT64_MAX);return 1;
}
uint64_t sc_batch_commit(uint64_t hint,uint64_t lead){
 if(atomic_load(&batchState)!=UINT64_MAX||lead<1024||lead>600000)return 0;
 int count=0;for(int i=0;i<SC_TRACKS;i++)if(atomic_load(&lanes[i].pending))count++;
 if(!count)return 0;
 uint64_t current=sc_latest_frame();if(hint>current)current=hint;
 if(current>(UINT64_MAX>>2)-lead)return 0;
 uint64_t origin=current+lead;
 // All slots are immutable and published by the single control producer.
 // One atomic transition makes every lane eligible for adoption.
 atomic_store(&batchState,origin);return origin;
}
void sc_batch_abort(void){
 if(atomic_load(&batchState)!=UINT64_MAX)return;
 for(int i=0;i<SC_TRACKS;i++){
  Lane*l=&lanes[i];uint64_t packed=atomic_exchange(&l->pending,0);
  if(packed){Plan*p=&l->slots[(packed&3)-1];atomic_store(&l->stopEpoch,p->epoch);atomic_store(&p->state,FREE);}
 }
 atomic_store(&batchState,0);
}
int sc_live(int t,uint64_t epoch,uint64_t serial,int mode,int note,int velocity,uint32_t gate,uint32_t interval){
 if(!valid(t)||!epoch||!serial||mode<0||mode>3||note<0||note>127||velocity<0||velocity>127||gate>1048575||interval>1048575||(mode>=2&&!velocity)||(mode==3&&(!gate||gate>interval)))return 0;
 Lane*l=&lanes[t];
 if(epoch<=atomic_load(&l->stopEpoch)||epoch>atomic_load(&l->latestEpoch)||serial<=l->liveSerial)return 1; // stale IPC is harmless
 unsigned head=atomic_load(&l->liveHead),next=(head+1)%64;
 if(next==atomic_load(&l->liveTail))return 0;
 l->liveSerial=serial;l->liveQueue[head]=(LiveCommand){epoch,mode,note,velocity,gate,interval};
 atomic_store(&l->liveHead,next);
 return 1;
}
/* The in-flight flag prevents a replaced request from mutating the AU
 * that is becoming active while the render consumer still owns it. */
int sc_cancel_voice(int t){
 if(!valid(t))return 0;Lane*l=&lanes[t];uint64_t v=atomic_load(&l->pendingVoice);
 while(v){if(v&4)return 0;if(atomic_compare_exchange_weak(&l->pendingVoice,&v,0))return 1;}return 1;
}
int sc_queue_voice(int t,uint64_t serial,int slot){
 if(!valid(t)||slot<0||slot>1||serial>(UINT64_MAX>>3))return 0;
 if(!serial)return sc_cancel_voice(t);Lane*l=&lanes[t];if(atomic_load(&l->latestEpoch)<=atomic_load(&l->stopEpoch))return 0;
 uint64_t prior=atomic_load(&l->pendingVoice),next=(serial<<3)|((uint64_t)slot+1);
 do{if(prior&4)return 0;}while(!atomic_compare_exchange_weak(&l->pendingVoice,&prior,next));return 1;
}
void sc_ack_voice(int t,uint64_t serial){if(!valid(t))return;Lane*l=&lanes[t];uint64_t v=atomic_load(&l->pendingVoice);if((v&4)&&(v>>3)==serial)atomic_compare_exchange_strong(&l->pendingVoice,&v,0);}
static uint64_t when(Lane*l,Plan*p,double step){double n=((double)l->cycle*p->length+step-l->phaseOffset)*p->framesPerStep;return n<0&&-n>l->origin?0:(uint64_t)((int64_t)l->origin+llround(n));}
static int adopt(Lane*l,uint64_t block,uint64_t boundary,int initial){
 uint64_t packed=atomic_load(&l->pending);if(!packed||atomic_load(&batchState)==UINT64_MAX||(!initial&&(packed>>2)>boundary))return 0;
 if(!atomic_compare_exchange_strong(&l->pending,&packed,0))return 0;unsigned s=(unsigned)(packed&3);
 Plan*p=&l->slots[s-1];if(p->epoch<=atomic_load(&l->stopEpoch)){atomic_store(&p->state,FREE);return 0;}
 if(l->active>=0)atomic_store(&l->slots[l->active].state,FREE);
 l->active=(int)s-1;atomic_store(&p->state,ACTIVE);uint64_t scheduled=p->batch?atomic_load(&batchState):p->startFrame;l->origin=initial?(scheduled>block?scheduled:block):boundary;l->cycle=0;l->index=0;l->gateEnd=0;l->phaseOffset=initial?p->initialPhase:0;if(initial)while(l->index<p->count&&p->events[l->index].step<l->phaseOffset-1e-7)l->index++;return 1;
}
static void output(Lane*l,SCOutput*out,int cap,int*n,uint64_t frame,uint64_t begin,int op,int note,int vel,uint32_t gate,uint32_t interval,uint64_t epoch){
 if(*n>=cap){atomic_fetch_add(&l->dropped,1);return;}
 if(op==SC_HOLD||op==SC_PULSE){if(atomic_fetch_add(&l->notes,1)==0)atomic_store(&l->firstNote,frame);atomic_store(&l->lastNote,frame);atomic_store(&l->lastNoteEpoch,epoch);}
 atomic_store(&l->note,op==SC_OFF||op==SC_GATE_OFF?-1:note);
 out[(*n)++]=(SCOutput){(uint32_t)(frame<begin?0:frame-begin),op,note,vel,gate,interval,epoch};
}
static void emit(Lane*l,SCOutput*out,int cap,int*n,uint64_t frame,uint64_t begin,int op,int note,int vel,uint32_t gate,uint32_t interval,uint64_t epoch){
 l->patternNote=op==SC_OFF||op==SC_GATE_OFF?-1:note;
 if(l->patternNote>=0){l->patternVel=vel;l->patternInterval=interval;}
 if(!l->liveOwned)output(l,out,cap,n,frame,begin,op,note,vel,gate,interval,epoch);
}
static void apply_live(Lane*l,SCOutput*out,int cap,int*n,uint64_t begin,uint64_t end,uint64_t epoch){
 unsigned tail=atomic_load(&l->liveTail),head=atomic_load(&l->liveHead);
 LiveCommand c={0};uint64_t stop=atomic_load(&l->stopEpoch);
 while(tail!=head){
  LiveCommand next=l->liveQueue[tail];tail=(tail+1)%64;
  if(next.epoch>stop)c=next;
 }
 atomic_store(&l->liveTail,tail);
 if(c.epoch){
   int mode=c.mode,note=c.note,vel=c.velocity;
   uint32_t gate=c.gate,interval=c.interval;
   if(mode==0){
    if(l->liveOwned){
     l->liveOwned=0;l->liveGate=0;
     output(l,out,cap,n,begin,begin,SC_OFF,0,0,0,0,epoch);
     if(l->patternNote>=0){
      if(l->gateEnd>begin)output(l,out,cap,n,begin,begin,SC_PULSE,l->patternNote,l->patternVel,(uint32_t)(l->gateEnd-begin),l->patternInterval,epoch);
      else if(!l->gateEnd)output(l,out,cap,n,begin,begin,SC_HOLD,l->patternNote,l->patternVel,0,0,epoch);
     }
    }
   }else{
    if(!l->liveOwned||mode==1){output(l,out,cap,n,begin,begin,SC_OFF,0,0,0,0,epoch);}
    l->liveOwned=1;l->liveGate=mode==3?begin+gate:0;
    if(mode>=2)output(l,out,cap,n,begin,begin,mode==2?SC_HOLD:SC_PULSE,note,vel,gate,interval,epoch);
   }
 }
 if(l->liveOwned&&l->liveGate&&l->liveGate<end){
  output(l,out,cap,n,l->liveGate,begin,SC_GATE_OFF,0,0,0,0,epoch);l->liveGate=0;
 }
}
int sc_render(int t,uint64_t begin,uint32_t frames,SCOutput*out,int cap){
 if(!valid(t)||!frames||!out||cap<1)return 0;
 Lane*l=&lanes[t];if(!l->initialized){l->active=-1;l->initialized=1;l->patternNote=-1;atomic_store(&l->note,-1);}
 int n=0;uint64_t end=begin+frames,stop=atomic_load(&l->stopEpoch);uint64_t old=atomic_load(&latestFrame);while(end>old&&!atomic_compare_exchange_weak(&latestFrame,&old,end)){}
 if(l->active>=0&&l->slots[l->active].epoch<=stop){
  l->liveOwned=0;l->liveGate=0;emit(l,out,cap,&n,begin,begin,SC_OFF,0,0,0,0,l->slots[l->active].epoch);atomic_store(&l->slots[l->active].state,FREE);l->active=-1;l->gateEnd=0;
 }
 if(l->active<0&&!adopt(l,begin,begin,1)){l->liveOwned=0;l->liveGate=0;l->patternNote=-1;atomic_store(&l->liveTail,atomic_load(&l->liveHead));atomic_store(&l->displayEpoch,0);atomic_store(&l->displayLength,0);atomic_store(&l->phaseBits,0);atomic_store(&l->note,-1);return n;}
 apply_live(l,out,cap,&n,begin,end,l->slots[l->active].epoch);
 // Iterate only events and boundaries, not every sample. A discontinuity
 // skips past events (rather than bursting stale notes after a stall).
 for(int guard=0;guard<SC_LIMIT*2;guard++){
  if(l->active<0)break;
  Plan*p=&l->slots[l->active];uint64_t boundary=when(l,p,p->length);
  if(boundary+frames<begin){
   emit(l,out,cap,&n,begin,begin,SC_OFF,0,0,0,0,p->epoch);l->gateEnd=0;
   l->cycle=(uint64_t)floor(((double)(begin-l->origin)/p->framesPerStep+l->phaseOffset)/p->length);l->index=0;
   boundary=when(l,p,p->length);
  }
  uint64_t event=l->index<p->count?when(l,p,p->events[l->index].step):UINT64_MAX;
  uint64_t gate=l->gateEnd?l->gateEnd:UINT64_MAX;
  uint64_t next=event<boundary?event:boundary;if(gate<next)next=gate;
  uint64_t packed=atomic_load(&l->pending),switchFrame=packed>>2;
  // A positive startFrame is a common future sample epoch. Tempo changes
  // use one shared sample for all lanes, keeping each lane's local phase.
  if(packed&&switchFrame&&switchFrame<=next&&switchFrame<end){
   uint64_t at=switchFrame<begin?begin:switchFrame;
   double phase=fmod(fmax(0,((double)((int64_t)at-(int64_t)l->origin))/p->framesPerStep+l->phaseOffset),p->length);
   uint64_t oldEpoch=p->epoch;
   if(l->gateEnd)emit(l,out,cap,&n,at,begin,SC_GATE_OFF,l->gateNote,0,0,0,oldEpoch);
   if(adopt(l,begin,at,0)){
    Plan*np=&l->slots[l->active];l->phaseOffset=fmod(phase,np->length);
    int prior=-1;while(l->index<np->count&&np->events[l->index].step<l->phaseOffset-1e-7){SCEvent old=np->events[l->index++];prior=old.op==SC_OFF?-1:l->index-1;}
    if(prior>=0&&np->events[prior].op==SC_HOLD){SCEvent h=np->events[prior];emit(l,out,cap,&n,at,begin,SC_HOLD,h.note,h.velocity,0,0,np->epoch);}
    else if(prior>=0&&np->events[prior].op==SC_PULSE&&np->events[prior].step+np->events[prior].gateSteps>l->phaseOffset){
     SCEvent h=np->events[prior];uint32_t remaining=(uint32_t)fmax(1,llround((h.step+h.gateSteps-l->phaseOffset)*np->framesPerStep));uint32_t interval=(uint32_t)fmax(1,llround(h.intervalSteps*np->framesPerStep));emit(l,out,cap,&n,at,begin,SC_PULSE,h.note,h.velocity,remaining,interval,np->epoch);l->gateEnd=at+remaining;l->gateNote=h.note;
    }else if(l->patternNote>=0)emit(l,out,cap,&n,at,begin,SC_OFF,0,0,0,0,oldEpoch);
    continue;
   }
  }
  if(next>=end)break;
  if(gate<=event&&gate<=boundary){
   if(gate>=begin)emit(l,out,cap,&n,gate,begin,SC_GATE_OFF,l->gateNote,0,0,0,p->epoch);
   l->gateEnd=0;continue;
  }
  if(event<=boundary){
   SCEvent e=p->events[l->index++];if(event<begin){atomic_fetch_add(&l->dropped,1);continue;}
   if(l->gateEnd&&e.op!=SC_OFF){emit(l,out,cap,&n,event,begin,SC_GATE_OFF,l->gateNote,0,0,0,p->epoch);l->gateEnd=0;}
   if(e.op==SC_OFF)l->gateEnd=0;
   uint32_t gd=e.op==SC_PULSE?(uint32_t)fmax(1,llround(e.gateSteps*p->framesPerStep)):0;
   uint32_t it=e.op==SC_PULSE?(uint32_t)fmax(1,llround(e.intervalSteps*p->framesPerStep)):0;
   emit(l,out,cap,&n,event,begin,e.op,e.note,e.velocity,gd,it,p->epoch);
   if(e.op==SC_PULSE){l->gateEnd=event+gd;l->gateNote=e.note;}
   continue;
  }
  // End-of-cycle events already emitted above, then change epoch, then start.
  if(boundary>=begin)emit(l,out,cap,&n,boundary,begin,SC_OFF,0,0,0,0,p->epoch);
  /* A prepared voice request is consumed after the old note-off and before
   the first event of the next cycle. Do not interrupt an owned live note.
   If the output buffer is full, leave the request pending for another cycle. */
  if(boundary>=begin&&!l->liveOwned&&n+2<cap){
   uint64_t voice=atomic_load(&l->pendingVoice);
   if(voice&&!(voice&4)&&atomic_compare_exchange_strong(&l->pendingVoice,&voice,voice|4))out[n++]=(SCOutput){(uint32_t)(boundary-begin),SC_VOICE_SWITCH,(int)((voice&3)-1),0,0,0,voice>>3};
  }
  l->totalCycles++;if(!adopt(l,begin,boundary,0)){l->cycle++;l->index=0;l->gateEnd=0;}
 }
 if(l->active>=0){Plan*p=&l->slots[l->active];double position=end<=l->origin?l->phaseOffset:((double)(end-l->origin)/p->framesPerStep+l->phaseOffset-(double)l->cycle*p->length);position=fmax(0,fmin(p->length-1e-8,position));uint64_t bits;memcpy(&bits,&position,8);atomic_store(&l->displayLength,p->length);atomic_store(&l->displayCycle,l->totalCycles);atomic_store(&l->phaseBits,bits);double bpm=720000./p->framesPerStep;memcpy(&bits,&bpm,8);atomic_store(&l->bpmBits,bits);atomic_store(&l->displayEpoch,p->epoch);}
 return n;
}
uint64_t sc_dropped(int t){return valid(t)?atomic_load(&lanes[t].dropped):0;}

void sc_stats(int t,uint64_t*v){if(!valid(t)||!v)return;Lane*l=&lanes[t];v[0]=atomic_load(&l->notes);v[1]=atomic_load(&l->firstNote);v[2]=atomic_load(&l->lastNote);v[3]=atomic_load(&l->lastNoteEpoch);v[4]=atomic_load(&l->dropped);}

void sc_phase(int t,double*v){if(!valid(t)||!v)return; Lane*l=&lanes[t];uint64_t bits=atomic_load(&l->phaseBits);memcpy(v,&bits,8);v[1]=(double)atomic_load(&l->displayCycle);v[2]=(double)atomic_load(&l->displayLength);v[3]=(double)atomic_load(&l->displayEpoch);v[4]=(double)atomic_load(&l->note);}

double sc_bpm(int t){if(!valid(t))return 0;uint64_t bits=atomic_load(&lanes[t].bpmBits);double value;memcpy(&value,&bits,8);return value;}
