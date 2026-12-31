#include <stdint.h>
#define PI_MAX_VOICES 12
#define PI_PRESET_COUNT 18
typedef struct {double attack,decay,sustain,release,cutoff,resonance,gain;} PITone;
int pi_init(int lane,int preset);
int pi_preset(int lane,int preset);
int pi_note(int lane,int midi,float velocity);
int pi_pulse(int lane,int midi,float velocity,float gate,float interval);
int pi_off(int lane);
int pi_tone(int lane,PITone tone);
int pi_render(int lane,float *l,float *r,uint32_t n);
int pi_preset_count(void);

int pi_render_at(int lane,float *l,float *r,uint32_t n,uint64_t firstFrame);
