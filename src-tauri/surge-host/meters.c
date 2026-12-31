#include "meters.h"
#include <stdatomic.h>
#include <math.h>
#include <string.h>
#include <mach/mach_time.h>
typedef struct { _Atomic uint32_t seq,v[4],peaks[2]; _Atomic uint64_t frames; } Meter;
static Meter meter[13];
static _Atomic uint64_t callbacks,frames,gapFrames,steadyGap,misses,steadyMiss,errors,maxTicks;
static mach_timebase_info_data_t timebase;
void pm_render_init(void){mach_timebase_info(&timebase);}
static uint64_t started;static double expected;static int haveClock;
static inline uint32_t bits(float f){uint32_t out;memcpy(&out,&f,4);return out;}
static inline float value(uint32_t u){float out;memcpy(&out,&u,4);return out;}
// Positive finite IEEE-754 values sort by their bit representation.
// Audio render callbacks only touch fixed storage and atomics, never allocate or block.
static inline void max_peak(_Atomic uint32_t *dest,float x){
 uint32_t old=atomic_load_explicit(dest,memory_order_relaxed), next=bits(x);
 while(next>old&&!atomic_compare_exchange_weak_explicit(dest,&old,next,memory_order_relaxed,memory_order_relaxed)){}
}
static void write_stride(int lane,const float *l,const float *r,uint32_t n,uint32_t stride){
 if(lane<0||lane>12||!l||!r||!n)return;
 float pl=0,pr=0;double sl=0,sr=0;
 for(uint32_t i=0;i<n;i++){float a=l[i*stride],b=r[i*stride];if(!isfinite(a))a=0;if(!isfinite(b))b=0;pl=fmaxf(pl,fabsf(a));pr=fmaxf(pr,fabsf(b));sl+=(double)a*a;sr+=(double)b*b;}
 Meter *m=&meter[lane];atomic_fetch_add_explicit(&m->seq,1,memory_order_acq_rel);
 atomic_store_explicit(&m->v[0],bits(pl),memory_order_relaxed);atomic_store_explicit(&m->v[1],bits(pr),memory_order_relaxed);
 atomic_store_explicit(&m->v[2],bits(sqrt(sl/n)),memory_order_relaxed);atomic_store_explicit(&m->v[3],bits(sqrt(sr/n)),memory_order_relaxed);atomic_fetch_add_explicit(&m->frames,n,memory_order_relaxed);
 max_peak(&m->peaks[0],pl);max_peak(&m->peaks[1],pr);
 atomic_fetch_add_explicit(&m->seq,1,memory_order_release);
}
void pm_write(int lane,const float *l,const float *r,uint32_t n){write_stride(lane,l,r,n,1);}
static OSStatus meter_notify(void *ref,AudioUnitRenderActionFlags *flags,const AudioTimeStamp *time,UInt32 bus,UInt32 n,AudioBufferList *data){
 if(!(*flags&kAudioUnitRenderAction_PostRender)||(*flags&kAudioUnitRenderAction_PostRenderError)||!data||!n||bus!=0)return noErr;
 int lane=(int)(intptr_t)ref-1;
 if(data->mNumberBuffers==2&&data->mBuffers[0].mNumberChannels==1&&data->mBuffers[1].mNumberChannels==1&&data->mBuffers[0].mDataByteSize>=n*sizeof(float)&&data->mBuffers[1].mDataByteSize>=n*sizeof(float)){
  write_stride(lane,data->mBuffers[0].mData,data->mBuffers[1].mData,n,1);
 }else if(data->mNumberBuffers==1&&data->mBuffers[0].mNumberChannels==2&&data->mBuffers[0].mDataByteSize>=n*2*sizeof(float)&&data->mBuffers[0].mData){
  const float *p=data->mBuffers[0].mData;write_stride(lane,p,p+1,n,2);
 }
 return noErr;
}
OSStatus pm_attach(AudioUnit unit,int lane){return AudioUnitAddRenderNotify(unit,meter_notify,(void*)(intptr_t)(lane+1));}
int pm_read(int lane,float *out,uint64_t *n){
 if(lane<0||lane>12)return 0;Meter *m=&meter[lane];
 for(int i=0;i<3;i++){
  uint32_t seq=atomic_load_explicit(&m->seq,memory_order_acquire);if(seq&1)continue;
  for(int j=0;j<4;j++)out[j]=value(atomic_load_explicit(&m->v[j],memory_order_relaxed));
  *n=atomic_load_explicit(&m->frames,memory_order_relaxed);
  atomic_thread_fence(memory_order_acquire);
  if(seq==atomic_load_explicit(&m->seq,memory_order_relaxed)){
   if(!*n)return 0;
   // Include every transient since the preceding telemetry snapshot, even if the
   // newest render block itself is quiet.
   for(int j=0;j<2;j++)out[j]=fmaxf(out[j],value(atomic_exchange_explicit(&m->peaks[j],0,memory_order_acq_rel)));
   return 1;
  }
 }
 return 0;
}
void pm_render(uint32_t flags,double sample,uint32_t valid,uint32_t n){
 if(flags&4){started=mach_absolute_time();atomic_fetch_add(&callbacks,1);uint64_t total=atomic_fetch_add(&frames,n)+n;if(valid){if(haveClock&&fabs(sample-expected)>.5){uint64_t gap=(uint64_t)llround(fabs(sample-expected));atomic_fetch_add(&gapFrames,gap);if(total>96000)atomic_fetch_add(&steadyGap,gap);}expected=sample+n;haveClock=1;}}
 if((flags&8)&&started){uint64_t t=mach_absolute_time()-started;uint64_t ns=t*timebase.numer/timebase.denom, old=atomic_load(&maxTicks);while(ns>old&&!atomic_compare_exchange_weak(&maxTicks,&old,ns)){} if(ns>(uint64_t)n*1000000000/48000){atomic_fetch_add(&misses,1);if(atomic_load(&frames)>96000)atomic_fetch_add(&steadyMiss,1);}}
 if(flags&256)atomic_fetch_add(&errors,1);
}
void pm_render_read(uint64_t *v){v[0]=atomic_load(&callbacks);v[1]=atomic_load(&frames);v[2]=atomic_load(&gapFrames);v[3]=atomic_load(&steadyGap);v[4]=atomic_load(&misses);v[5]=atomic_load(&steadyMiss);v[6]=atomic_load(&errors);v[7]=atomic_load(&maxTicks);}

/* Pre-render MIDI injection for the current slice, never enqueue future AU
   timestamps that cannot be canceled. Only this callback owns its active note. */
typedef struct { AudioUnit units[2]; int lane,held,slot; _Atomic uint64_t errors,voiceSerial,voiceFrame,voiceSlot,slotNotes[2]; } SCMidi;
static SCMidi midiClock[12];
static void midi_send(SCMidi*m,UInt32 status,UInt32 note,UInt32 vel,UInt32 offset){
 if(MusicDeviceMIDIEvent(m->units[m->slot],status,note,vel,offset)!=noErr)atomic_fetch_add(&m->errors,1);
}
static OSStatus midi_clock_notify(void *ref,AudioUnitRenderActionFlags *flags,const AudioTimeStamp *time,UInt32 bus,UInt32 n,AudioBufferList *data){
 (void)data;
 if(!(*flags&kAudioUnitRenderAction_PreRender)||bus!=0||!n||!time||(time->mFlags&kAudioTimeStampSampleTimeValid)==0||time->mSampleTime<0)return noErr;
 SCMidi*m=ref;SCOutput events[128];
 int k=sc_render(m->lane,(uint64_t)llround(time->mSampleTime),n,events,128);
 for(int i=0;i<k;i++){SCOutput e=events[i];
  if(e.op==SC_VOICE_SWITCH){
   if(m->units[e.note]){
    if(m->held>=0){midi_send(m,0x80,m->held,0,e.offset);m->held=-1;}
    m->slot=e.note;atomic_store(&m->voiceFrame,(uint64_t)llround(time->mSampleTime)+e.offset);atomic_store(&m->voiceSlot,m->slot);atomic_store(&m->voiceSerial,e.epoch);
   }
   sc_ack_voice(m->lane,e.epoch);continue;
  }
  if(e.op==SC_OFF||e.op==SC_GATE_OFF){if(m->held>=0){midi_send(m,0x80,m->held,0,e.offset);m->held=-1;}continue;}
  if(e.op==SC_HOLD&&m->held==e.note)continue;
  if(m->held>=0)midi_send(m,0x80,m->held,0,e.offset);
  midi_send(m,0x90,e.note,e.velocity,e.offset);atomic_fetch_add(&m->slotNotes[m->slot],1);m->held=e.note;
 }
 return noErr;
}
OSStatus sc_attach_midi(AudioUnit unit,int lane){if(lane<0||lane>=12)return -50;SCMidi*m=&midiClock[lane];m->units[0]=unit;m->units[1]=NULL;m->slot=0;m->lane=lane;m->held=-1;return AudioUnitAddRenderNotify(unit,midi_clock_notify,m);}
uint64_t sc_midi_errors(int lane){return lane>=0&&lane<12?atomic_load(&midiClock[lane].errors):0;}

OSStatus sc_attach_dual_midi(AudioUnit mixer,AudioUnit a,AudioUnit b,int lane){if(lane<0||lane>=12||!a||!b)return -50;SCMidi*m=&midiClock[lane];m->units[0]=a;m->units[1]=b;m->slot=0;m->lane=lane;m->held=-1;return AudioUnitAddRenderNotify(mixer,midi_clock_notify,m);}
void sc_voice_status(int lane,uint64_t*v){if(lane<0||lane>=12)return;SCMidi*m=&midiClock[lane];v[0]=atomic_load(&m->voiceSerial);v[1]=atomic_load(&m->voiceFrame);v[2]=atomic_load(&m->voiceSlot);v[3]=atomic_load(&m->slotNotes[0]);v[4]=atomic_load(&m->slotNotes[1]);}
