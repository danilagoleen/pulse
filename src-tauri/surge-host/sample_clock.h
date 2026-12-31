#ifndef PULSE_SAMPLE_CLOCK_H
#define PULSE_SAMPLE_CLOCK_H
#include <stdint.h>
#define SC_TRACKS 12
#define SC_LIMIT 8192
enum { SC_OFF=0, SC_HOLD=1, SC_PULSE=2, SC_GATE_OFF=3, SC_VOICE_SWITCH=4 };
typedef struct {
 double step; int op,note,velocity; double gateSteps,intervalSteps;
} SCEvent;
typedef struct {
 uint32_t offset; int op,note,velocity;
 uint32_t gateFrames,intervalFrames; uint64_t epoch;
} SCOutput;
/* Single control producer, one real-time render consumer per lane.
 * Submitting replaces only a pending plan; active plan switches on its cycle boundary.
 * No allocation, mutex, wall clock or frontend timer is used in sc_render(). */
int sc_submit(int track,uint64_t epoch,uint64_t startFrame,double bpm,int length,const SCEvent*events,int count);
int sc_submit_phase(int track,uint64_t epoch,uint64_t startFrame,double bpm,int length,double phase,const SCEvent*events,int count);
/* A cold start stages all idle-lane plans behind one atomic publish barrier.
 * Commit chooses a future common frame after all staging/copying is complete. */
int sc_batch_begin(void);
uint64_t sc_batch_commit(uint64_t clockHint,uint64_t leadFrames);
void sc_batch_abort(void);
uint64_t sc_latest_frame(void);
double sc_bpm(int track);
void sc_stop(int track,uint64_t epoch);
int sc_is_idle(int track);
/* Live ownership: 0=return to pattern, 1=silent audition, 2=hold, 3=pulse. */
int sc_live(int track,uint64_t epoch,uint64_t serial,int mode,int note,int velocity,uint32_t gate,uint32_t interval);
/* Published only after standby voice is prepared. Serial 0 cancels. */
int sc_queue_voice(int track,uint64_t serial,int slot);
int sc_cancel_voice(int track);
void sc_ack_voice(int track,uint64_t serial);
int sc_render(int track,uint64_t firstFrame,uint32_t frames,SCOutput*out,int capacity);
uint64_t sc_dropped(int track);
void sc_stats(int track,uint64_t *values);
void sc_phase(int track,double *values);
#endif
