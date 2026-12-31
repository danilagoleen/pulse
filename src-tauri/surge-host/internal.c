#include "internal.h"
#include "sample_clock.h"
#include "presets.h"
#include <stdatomic.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
#define SR 48000.0
#define QN 1024u
#define DELAYN 57600
#define P 3.14159265358979323846
enum {PRESET=1,NOTE,PULSE,OFF,TONE};
typedef struct {int op,i;float a,b,c;PITone tone;} Cmd;
typedef struct {Cmd queue[QN];_Atomic uint32_t head,tail;int ready,idx,held,phase,stageN,stageLeft,gateLeft,rhythm;double env,target,step,peak,freq,freqTarget,p1,p2,pfm,cut,q,gain,feed,delayState,filter1,filter2;uint32_t noise,delayPos;float delay[DELAYN];float rev[4][3100];unsigned revIndex[4],compPos;float compL[288],compR[288];double compGain,prevFilter;PITone tone;} Voice;
static Voice voices[PI_MAX_VOICES];
static double clamp(double a,double l,double h){return fmin(h,fmax(l,a));}
static void setDefault(Voice*v,int p){
 v->idx=p;const Preset *d=&presets[p];
 v->tone=(PITone){sqrt(.219/4),sqrt(.179/4),.88,sqrt(1.099/6),clamp((d->filterHz-200)/8000,0,1),clamp((d->filterQ-.1)/12,0,1),d->master};
 v->cut=200+8000*v->tone.cutoff;v->q=.1+fmin(.85,v->tone.resonance)*12;v->gain=v->tone.gain;
}
int pi_preset_count(void){return sizeof(presets)/sizeof(presets[0]);}
int pi_init(int i,int p){if(i<0||i>=12||p<0||p>=pi_preset_count())return 0;Voice*v=&voices[i];memset(v,0,sizeof(*v));atomic_init(&v->head,0);atomic_init(&v->tail,0);v->ready=1;v->held=-1;v->gateLeft=-1;v->freq=v->freqTarget=110;v->noise=1234567+i*993;v->compGain=1;setDefault(v,p);return 1;}
static int push(int i,Cmd c){if(i<0||i>=12||!voices[i].ready)return 0;Voice*v=&voices[i];uint32_t h=atomic_load_explicit(&v->head,memory_order_relaxed),t=atomic_load_explicit(&v->tail,memory_order_acquire);if(h-t>=QN)return 0;v->queue[h%QN]=c;atomic_store_explicit(&v->head,h+1,memory_order_release);return 1;}
int pi_preset(int i,int p){if(p<0||p>=pi_preset_count())return 0;return push(i,(Cmd){PRESET,p});}
int pi_note(int i,int m,float a){if(m<0||m>127||!isfinite(a))return 0;return push(i,(Cmd){NOTE,m,a});}
int pi_pulse(int i,int m,float a,float g,float t){if(m<0||m>127||!isfinite(a)||!isfinite(g)||!isfinite(t)||g<=0||t<=0)return 0;return push(i,(Cmd){PULSE,m,a,g,t});}
int pi_off(int i){return push(i,(Cmd){OFF});}
int pi_tone(int i,PITone t){double *v=(double*)&t;for(int j=0;j<7;j++)if(!isfinite(v[j])||v[j]<0||v[j]>1)return 0;return push(i,(Cmd){.op=TONE,.tone=t});}
static int count(double s){return (int)fmax(1,round(s*SR));}
static void ramp(Voice*v,int st,double value,double secs){v->phase=st;v->target=value;v->stageN=v->stageLeft=count(secs);v->step=(value-v->env)/v->stageN;}
static double attack(Voice*v){return .001+4*v->tone.attack*v->tone.attack;}
static double decay(Voice*v){return .001+4*v->tone.decay*v->tone.decay;}
static double release(Voice*v){return .001+6*v->tone.release*v->tone.release;}
static void cmd(Voice*v,Cmd c){
 if(c.op==TONE){v->tone=c.tone;if(v->phase==3&&!v->rhythm)ramp(v,3,v->peak*v->tone.sustain,.04);return;}
 if(c.op==PRESET){v->held=-1;v->gateLeft=-1;v->rhythm=0;ramp(v,4,0,.02);setDefault(v,c.i);return;}
 if(c.op==OFF){v->held=-1;v->gateLeft=-1;ramp(v,4,0,v->rhythm?fmin(.025,release(v)):release(v));v->rhythm=0;return;}
 if(c.op==NOTE&&v->held==c.i&&v->phase!=0&&v->phase!=4)return;
 v->held=c.op==NOTE?c.i:-1;v->peak=clamp(c.a,0,.7);v->freqTarget=440*pow(2,(c.i-69)/12.0);
 v->rhythm=c.op==PULSE;v->gateLeft=-1;
 if(v->rhythm){
  double gate=clamp(c.b,.002,fmax(.002,c.c*.85));v->gateLeft=count(gate);
  v->feed=fmin(release(v),fmin(.12,fmax(.001,(c.c-gate)*.85)));v->delayState=fmin(decay(v),gate*.45);
  ramp(v,1,v->peak,fmin(attack(v),fmin(gate*.35,.08)));
 }else ramp(v,1,v->peak,attack(v));
}
static double blep(double x,double d){if(d<=0||d>=.5)return 0;if(x<d){x/=d;return x+x-x*x-1;}if(x>1-d){x=(x-1)/d;return x*x+x+x+1;}return 0;}
static double wave(int w,double p,double d){if(w==0)return sin(2*P*p);if(w==1)return 2*p-1-blep(p,d);if(w==2){double q=p+.5;if(q>=1)q-=1;return (p<.5?1:-1)+blep(p,d)-blep(q,d);}return 1-4*fabs(p-.5);}
static double next(double p,double d){p+=d;return p-floor(p);}
static int render_at(int i,float*l,float*r,uint32_t n,uint64_t firstFrame,int useClock){
 if(i<0||i>=12||!l||!r||!voices[i].ready)return 0;Voice*v=&voices[i];
 uint32_t t=atomic_load_explicit(&v->tail,memory_order_relaxed),h=atomic_load_explicit(&v->head,memory_order_acquire);while(t!=h){cmd(v,v->queue[t%QN]);t++;}atomic_store_explicit(&v->tail,t,memory_order_release);
 SCOutput events[128];int eventCount=useClock?sc_render(i,firstFrame,n,events,128):0,ei=0;
 const Preset*d=&presets[v->idx];const double smooth=1-exp(-1/(SR*.02)),slow=1-exp(-1/(SR*.04));
 for(uint32_t k=0;k<n;k++){
  while(ei<eventCount&&events[ei].offset==k){SCOutput e=events[ei++];
   if(e.op==SC_OFF)cmd(v,(Cmd){OFF});
   else if(e.op==SC_HOLD)cmd(v,(Cmd){NOTE,e.note,e.velocity>=104?.48:.38});
   else if(e.op==SC_PULSE)cmd(v,(Cmd){PULSE,e.note,.34,e.gateFrames/SR,e.intervalFrames/SR});
   // Internal's pulse command already owns the exact sample gate.
  }
  if(v->gateLeft>0&&--v->gateLeft==0){ramp(v,4,0,v->feed);v->gateLeft=-1;}
  if(v->stageLeft>0){v->env+=v->step;if(--v->stageLeft==0){v->env=v->target;if(v->phase==1)ramp(v,2,v->peak*v->tone.sustain,v->rhythm?v->delayState:decay(v));else if(v->phase==2)v->phase=3;else if(v->phase==4){v->phase=0;v->env=0;}}}
  v->freq+=(v->freqTarget-v->freq)*smooth;v->cut+=(200+8000*v->tone.cutoff-v->cut)*smooth;v->gain+=(fmin(.75,v->tone.gain)-v->gain)*slow;v->q+=(.1+fmin(.85,v->tone.resonance)*12-v->q)*slow;
  double fm=d->fmAmount*sin(2*P*v->pfm),f1=clamp(v->freq+fm,1,SR*.45)/SR,f2=clamp(v->freq*d->detuneRatio+fm,1,SR*.45)/SR;
  v->noise^=v->noise<<13;v->noise^=v->noise>>17;v->noise^=v->noise<<5;
  double x=(d->osc1Level*wave(d->osc1Type,v->p1,f1)+d->osc2Level*wave(d->osc2Type,v->p2,f2)+d->noiseLevel*((double)v->noise/2147483648.0-1))*v->env;
  v->p1=next(v->p1,f1);v->p2=next(v->p2,f2);v->pfm=next(v->pfm,42/SR);
  double cf=clamp(v->cut,30,SR*.45),w=2*P*cf/SR,co=cos(w),a=sin(w)/(2*pow(10,v->q/20)),inv=1/(1+a),b0=(1-co)*.5*inv,b1=(1-co)*inv,b2=b0,a1=-2*co*inv,a2=(1-a)*inv;
  double y=b0*x+v->filter1;v->filter1=b1*x-a1*y+v->filter2;v->filter2=b2*x-a2*y;
  double drive=d->saturationDrive*40;double dry=(tanh(drive*y)+tanh(drive*(y+v->prevFilter)*.5))*.5/tanh(drive);v->prevFilter=y;
  int delayN=(int)clamp(d->delayTimeSec*SR,1,DELAYN-1);uint32_t pos=(v->delayPos+DELAYN-delayN)%DELAYN;double wet=v->delay[pos];
  v->delay[v->delayPos]=(float)(y*(v->rhythm?0:d->delaySend)+wet*d->delayFeedback);v->delayPos=(v->delayPos+1)%DELAYN;
  // A deterministic 4-delay native feedback reverb; 2s decay target. It is a
  // replacement for the stochastic WebAudio impulse, not a bit-identical convolution.
  static const unsigned len[4]={1493,2137,2593,3037};
  static const double fb[4]={.8981,.8574,.8302,.8037};
  double a0=v->rev[0][v->revIndex[0]],a1r=v->rev[1][v->revIndex[1]],a2r=v->rev[2][v->revIndex[2]],a3=v->rev[3][v->revIndex[3]];
  double reverbIn=y*d->reverbSend*(v->rhythm?.2:1);
  double h0=(a0+a1r+a2r+a3)*.5,h1=(a0-a1r+a2r-a3)*.5,h2=(a0+a1r-a2r-a3)*.5,h3=(a0-a1r-a2r+a3)*.5;
  double h[4]={h0,h1,h2,h3};
  for(int j=0;j<4;j++){v->rev[j][v->revIndex[j]]=(float)(reverbIn*.5+fb[j]*h[j]);if(++v->revIndex[j]==len[j])v->revIndex[j]=0;}
  double dl=dry+wet+(a0+a2r)*.5,dr=dry+wet+(a1r+a3)*.5;
  double db=20*log10(fmax(1e-9,fmax(fabs(dl),fabs(dr)))),over=db+20,compressDb=0;
  if(over>5)compressDb=-.75*over;else if(over>-5)compressDb=-.75*(over+5)*(over+5)/20;
  double targetGain=pow(10,compressDb/20),coef=targetGain<v->compGain?1-exp(-1/(SR*.002)):1-exp(-1/(SR*.2));v->compGain+=(targetGain-v->compGain)*coef;
  float oldL=v->compL[v->compPos],oldR=v->compR[v->compPos];v->compL[v->compPos]=(float)dl;v->compR[v->compPos]=(float)dr;if(++v->compPos==288)v->compPos=0;
  float outL=(float)(oldL*v->compGain*v->gain*3.285),outR=(float)(oldR*v->compGain*v->gain*3.285);l[k]=isfinite(outL)?outL:0;r[k]=isfinite(outR)?outR:0;
 }return 1;
}

int pi_render(int i,float*l,float*r,uint32_t n){return render_at(i,l,r,n,0,0);}
int pi_render_at(int i,float*l,float*r,uint32_t n,uint64_t firstFrame){return render_at(i,l,r,n,firstFrame,1);}
