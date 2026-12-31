#include <AudioToolbox/AudioToolbox.h>
#include <stdint.h>
void pm_write(int lane,const float *l,const float *r,uint32_t n);
int pm_read(int lane,float *values,uint64_t *frames);
void pm_render(uint32_t flags,double sample,uint32_t valid,uint32_t n);
void pm_render_read(uint64_t *values);
void pm_render_init(void);

#include "internal.h"

OSStatus pm_attach(AudioUnit unit,int lane);

#include "sample_clock.h"
OSStatus sc_attach_midi(AudioUnit unit,int lane);
uint64_t sc_midi_errors(int lane);

/* Experimental dual-AU routing from one lane mixer pre-render callback. */
OSStatus sc_attach_dual_midi(AudioUnit mixer,AudioUnit a,AudioUnit b,int lane);
void sc_voice_status(int lane,uint64_t *values);
