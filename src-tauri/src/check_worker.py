"""Local PULSE CHECK prototype, one bounded raw PCM window. No network/cloud.
Original frozen Anchor/Explore scoring derived from 2026-12-31 research.
The Dettato environment/weights must be explicitly installed locally.
"""
import os,sys,json,math
from collections import Counter
os.environ.update(HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',HF_HUB_DISABLE_IMPLICIT_TOKEN='1',OMP_NUM_THREADS='2',PYTORCH_ENABLE_MPS_FALLBACK='1')
import numpy as np
N='C C# D D# E F F# G G# A A# B'.split()
scales=[('Chromatic', (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)), ('Ionian (Major)', (0, 2, 4, 5, 7, 9, 11)), ('Dorian', (0, 2, 3, 5, 7, 9, 10)), ('Phrygian', (0, 1, 3, 5, 7, 8, 10)), ('Lydian', (0, 2, 4, 6, 7, 9, 11)), ('Mixolydian', (0, 2, 4, 5, 7, 9, 10)), ('Aeolian (Natural Minor)', (0, 2, 3, 5, 7, 8, 10)), ('Locrian', (0, 1, 3, 5, 6, 8, 10)), ('Harmonic Minor', (0, 2, 3, 5, 7, 8, 11)), ('Melodic Minor', (0, 2, 3, 5, 7, 9, 11)), ('Major Blues', (0, 2, 3, 4, 7, 9)), ('Minor Blues', (0, 3, 5, 6, 7, 10)), ('Diminished', (0, 2, 3, 5, 6, 8, 9, 11)), ('Combination Diminished', (0, 1, 3, 4, 6, 7, 9, 10)), ('Major Pentatonic', (0, 2, 4, 7, 9)), ('Minor Pentatonic', (0, 3, 5, 7, 10)), ('Raga Bhairav', (0, 1, 4, 5, 7, 8, 11)), ('Arabic', (0, 2, 4, 5, 6, 8, 10)), ('Spanish', (0, 1, 3, 4, 5, 7, 8, 10)), ('Gypsy', (0, 2, 3, 6, 7, 8, 11)), ('Egyptian', (0, 2, 5, 7, 10)), ('Hawaiian', (0, 2, 3, 7, 9)), ('Pelog', (0, 1, 3, 7, 8)), ('Japanese (In Sen)', (0, 1, 5, 7, 8)), ('Ryuku', (0, 4, 5, 7, 11)), ('Chinese', (0, 4, 6, 7, 11)), ('Bass Line', (0, 7, 10)), ('Whole Tone', (0, 2, 4, 6, 8, 10)), ('Minor 3rd', (0, 3, 6, 9)), ('Major 3rd', (0, 4, 8)), ('4th Interval', (0, 5, 10)), ('5th Interval', (0, 7)), ('Octave', (0,))]

def rank(events):
    if not events: return {'state':'UNKNOWN','candidates':[],'reason':'no voiced evidence'}
    h=Counter(); obs=set()
    for e in events:
        pc=e['note']%12; w=min(1500,max(0,e['end_ms']-e['start_ms']))
        h[pc]+=w
        if w>=60: obs.add(pc)
    if not obs: return {'state':'UNKNOWN','candidates':[],'reason':'no stable notes'}
    total=sum(h.values()); mx=max(h.values())
    first=events[0]['note']%12; last=events[-1]['note']%12
    # Tonic location weakly informed by sustained pitches; first/last only weak priors.
    root_e={i:.80*h[i]/mx+.10*(first==i)+.10*(last==i) for i in range(12)}
    out=[]
    for root in range(12):
        for name,intervals in scales:
            allowed={(root+i)%12 for i in intervals}
            cov=sum(h[i] for i in allowed)/total
            full=len(obs & allowed)/len(allowed)
            # Coverage and observed cardinality balanced; do not give Chromatic automatic victory.
            # A root must itself have observed evidence for high ranking.
            score=.58*cov+.22*full+.20*root_e[root]
            out.append({'root':N[root],'mode':name,'score':round(score,6),'coverage':round(cov,6),'completeness':round(full,6),'pitch_set':sorted(allowed)})
    out.sort(key=lambda x:x['score'],reverse=True)
    best=out[0]; second=out[1]
    # Distinct musical hypotheses, not probabilities. Auto disabled pending held-out validation.
    margin=best['score']-second['score']
    same_set=[x for x in out if x['pitch_set']==best['pitch_set']]
    reason='insufficient pitch classes' if len(obs)<5 else 'close hypotheses' if margin<.055 else 'candidate only; real-world confidence not calibrated'
    return {'state':'ADVISORY','reason':reason,'observed_pc':sorted(obs),'unique':len(obs),'margin':round(margin,6),'same_pitch_set_count':len(same_set),'candidates':out}

def alias(x): return x.split(' (')[0] if x else None

v1=rank

def v2(events):
    if not events:return {'state':'UNKNOWN','candidates':[]}
    events=sorted(events,key=lambda e:e['start_ms'])
    h=Counter()
    for e in events:
        d=e['end_ms']-e['start_ms']; h[e['note']%12]+=min(1500,d)*min(1,d/180)
    total=sum(h.values());mx=max(h.values())
    if not total:return {'state':'UNKNOWN','candidates':[]}
    # Short/rare notes contribute evidence but not the same as recurrent sustained pitches.
    obs={pc for pc,v in h.items() if v>=80}
    a0=min(e['start_ms'] for e in events); b1=max(e['end_ms'] for e in events)
    ts=sorted({t for e in events for t in (e['start_ms'],e['end_ms'])}); bass=Counter();edge=Counter();poly_time=0;voiced=0;triads=Counter()
    span=b1-a0
    for a,b in zip(ts,ts[1:]):
        active={e['note'] for e in events if e['start_ms']<b and e['end_ms']>a and e['end_ms']-e['start_ms']>=100}
        if not active:continue
        dt=b-a;voiced+=dt
        if len(active)>=2:poly_time+=dt
        lo=min(active)%12;bass[lo]+=dt
        # Weak phrase-edge context; not a beat/downbeat label, not the answer.
        if a<a0+span*.15 or b>b1-span*.15:edge[lo]+=dt
        ps={n%12 for n in active}
        for r in ps:
            for third in (3,4):
                if (r+third)%12 in ps and (r+7)%12 in ps:triads[(r,third)]+=dt
    # Keep previously validated mono head unchanged.
    if poly_time/max(1,voiced)<.18:return v1(events)
    bm=max(bass.values(),default=1); em=max(edge.values(),default=1); tm=max(triads.values(),default=1)
    out=[]
    for root in range(12):
        for name,intervals in scales:
            allowed={(root+i)%12 for i in intervals}
            cov=sum(h[i] for i in allowed)/total
            full=len(obs&allowed)/len(allowed)
            tonic=.20*h[root]/mx+.55*bass[root]/bm+.15*edge[root]/em
            third=4 if 4 in intervals and 3 not in intervals else 3 if 3 in intervals and 4 not in intervals else None
            if third is not None and 7 in intervals:tonic+=.10*triads[(root,third)]/tm
            out.append({'root':N[root],'mode':name,'score':round(.58*cov+.22*full+.20*tonic,6),'coverage':cov,'completeness':full,'bass_share':bass[root]/max(1,voiced),'pitch_set':sorted(allowed)})
    out.sort(key=lambda c:c['score'],reverse=True)
    margin=out[0]['score']-out[1]['score']
    return {'state':'ADVISORY','reason':'insufficient evidence' if len(obs)<5 else 'close hypotheses' if margin<.055 else 'ranked not calibrated','margin':margin,'candidates':out}

head=v2

QUAL={'maj':(0,4,7),'min':(0,3,7),'dim':(0,3,6),'aug':(0,4,8)}
CH=[(r,q,{(r+i)%12 for i in ints}) for r in range(12) for q,ints in QUAL.items()]

def decode(ev):
    if not ev:return []
    a=min(x['start_ms'] for x in ev);b=max(x['end_ms'] for x in ev)
    ts=np.arange(a+150,b,150);em=[]
    for t in ts:
        h=np.zeros(12)
        for e in ev:
            dur=e['end_ms']-e['start_ms'];over=max(0,min(t+150,e['end_ms'])-max(t-150,e['start_ms']))
            h[e['note']%12]+=over*min(1,dur/300)
        if h.sum()<50:em.append(np.full(len(CH),-1.));continue
        h/=h.max()
        em.append(np.array([sum(h[i] for i in p)/3-.30*sum(h[i] for i in range(12) if i not in p)/max(1,h.sum()) for _,_,p in CH]))
    if not em:return []
    # Uniform switch cost, chord decoder does not know key or expected duration.
    tr=np.full((len(CH),len(CH)),-.20);np.fill_diagonal(tr,0)
    score=em[0];back=[]
    for v in em[1:]:
        z=score[:,None]+tr;back.append(np.argmax(z,axis=0));score=np.max(z,axis=0)+v
    q=int(np.argmax(score));path=[q]
    for p in reversed(back):q=int(p[q]);path.append(q)
    path=path[::-1];out=[]
    for i,k in enumerate(path):
        if out and out[-1]['ch']==k:out[-1]['end']=float(ts[i]+75)
        else:out.append(dict(ch=k,start=float(ts[i]-75),end=float(ts[i]+75)))
    return [dict(x,root=CH[x['ch']][0],quality=CH[x['ch']][1]) for x in out if x['end']-x['start']>=300]

def transition(ev):
    base=head(ev);seq=decode(ev)
    if len(seq)<3:return base,seq
    dur=np.array([min(1500,x['end']-x['start']) for x in seq]);total=sum(dur)
    results=[]
    for c in base['candidates']:
        r=N.index(c['root']);mode=alias(c['mode']);allowed=set(c['pitch_set'])
        triad=QUAL['maj'] if (r+4)%12 in allowed and (r+3)%12 not in allowed else QUAL['min'] if (r+3)%12 in allowed and (r+4)%12 not in allowed else None
        tq='maj' if triad==QUAL['maj'] else 'min' if triad==QUAL['min'] else None
        ton=sum(w for w,x in zip(dur,seq) if x['root']==r and x['quality']==tq)/total
        # A major V→minor i may be valid in tonal minor even if the raised leading note
        # isn't part of the natural-minor scale. No mandatory cadence for modal loops.
        cadence=0;mod=0
        for x,y in zip(seq,seq[1:]):
            if y['root']!=r or y['quality']!=tq:continue
            d=(x['root']-r)%12
            if d==7 and x['quality']=='maj':cadence+=1.
            elif d==11 and x['quality']=='dim':cadence+=.8
            elif d==5:mod+=.40
            elif d in (2,10):mod+=.35
            elif d==7 and x['quality']=='min':mod+=.30
        # Mode-specific characteristic chords are evidence, not mandatory rules.
        fit=sum(w*len(CH[x['ch']][2]&allowed)/3 for w,x in zip(dur,seq))/total
        # Bounded scores, no learned probabilities.
        bonus=.11*ton+.14*min(1,cadence/2)+.07*min(1,mod/.8)+.06*fit
        results.append(dict(c,score=round(c['score']+bonus,6),transition_bonus=bonus))
    results.sort(key=lambda x:x['score'],reverse=True)
    return dict(state='ADVISORY',candidates=results,margin=results[0]['score']-results[1]['score']),seq

env={"transition":transition}

FUNCTION={
 'Ionian':{(7,'maj'):1.,(5,'maj'):.55,(11,'dim'):.8},
 'Aeolian':{(8,'maj'):.8,(10,'maj'):.65,(7,'min'):.5,(5,'min'):.5},
 'Harmonic Minor':{(7,'maj'):1.,(11,'dim'):.8,(8,'maj'):.45},
 'Dorian':{(5,'maj'):1.,(2,'min'):.65,(10,'maj'):.45},
 'Phrygian':{(1,'maj'):1.,(10,'min'):.55,(5,'min'):.4},
 'Lydian':{(2,'maj'):1.,(6,'dim'):.65,(11,'min'):.45},
 'Mixolydian':{(10,'maj'):1.,(4,'dim'):.55,(5,'maj'):.45}
}
MODES=set(FUNCTION)
def rank3(ev):
 old,seq=env['transition'](ev)
 if len(seq)<3:return old
 dur=np.array([min(2500,x['end']-x['start']) for x in seq]); total=sum(dur)
 out=[]
 for c in old['candidates']:
  r=N.index(c['root']);m=alias(c['mode']);allowed=set(c['pitch_set'])
  tq='maj' if m in ('Ionian','Lydian','Mixolydian') else 'min' if m in ('Aeolian','Dorian','Phrygian','Harmonic Minor') else None
  tonic=sum(w for w,x in zip(dur,seq) if (x['root'],x['quality'])==(r,tq))/total
  fit=sum(w*len(CH[x['ch']][2]&allowed)/3 for w,x in zip(dur,seq))/total
  returns=0.;char=0.
  for x,y in zip(seq,seq[1:]):
   if (y['root'],y['quality'])==(r,tq) and x['root']!=r:
    returns+=FUNCTION.get(m,{}).get(((x['root']-r)%12,x['quality']),0)
  for w,x in zip(dur,seq):
   char+=w*FUNCTION.get(m,{}).get(((x['root']-r)%12,x['quality']),0)
  # Avoid making broad/narrow playable palettes equivalent to evidence for specific mode.
  # Only rank named modes preferentially if a recurrent tonic with matching third exists.
  # Non-modal palettes remain in candidate list; no automatic commit.
  support=min(1,tonic/.25)
  bonus=.10*tonic+.14*min(1,returns/2)+.15*char/total*support+.05*fit*support
  out.append(dict(c,score=c['score']+bonus,modal_bonus=bonus))
 out.sort(key=lambda c:c['score'],reverse=True)
 return dict(state='ADVISORY',candidates=out,margin=out[0]['score']-out[1]['score'])



def result(events):
    anchor,_=transition(events)
    explore=rank3(events)
    a=anchor["candidates"]; b=explore["candidates"]
    result=[]
    # Sustained pitch-class evidence only; a coverage percentage is not
    # a calibrated probability of correct key or mode.
    h=Counter()
    for e in events:
        d=max(0,e["end_ms"]-e["start_ms"])
        h[e["note"]%12]+=min(1500,d)*min(1,d/180)
    total=sum(h.values())
    heard=sorted(k for k,v in h.items() if v>=80)
    for c in a[:1]+b[:3]+a[:3]:
        key=(c["root"],c["mode"])
        if any((v["root"],v["scale"])==key for v in result):continue
        result.append(dict(root=c["root"],scale=c["mode"],notes=c["pitch_set"],fit=round(100*sum(h[k] for k in c["pitch_set"])/total) if total else None))
    return dict(state="advisory" if result else "unknown",candidates=result[:3],heard=heard,agreement=bool(a and b and (a[0]["root"],a[0]["mode"])==(b[0]["root"],b[0]["mode"])))
SR=48000; H=240
def attack(y):
    z=np.pad(y,(0,(-len(y))%H))
    rms=np.sqrt(np.mean(z.reshape(-1,H)**2,axis=1))
    peak=float(rms.max())
    if peak<.003:return []
    # In calibration pulses separated by silence. Noise floor measured robustly.
    quiet=float(np.percentile(rms,20))
    gate=max(.0025,quiet*4,peak*.055)
    active=rms>gate
    runs=[];start=None
    for i,v in enumerate(np.r_[active,False]):
        if v and start is None:start=i
        elif not v and start is not None:
            if i-start>=2:runs.append([start,i])
            start=None
    # Merge brief gaps inside a single transient, not separate beats.
    merged=[]
    for a,b in runs:
        if merged and a-merged[-1][1]<=5:merged[-1][1]=b
        else:merged.append([a,b])
    return [{'time_ms':a*H/SR*1000,'strength':float(rms[a:b].max())} for a,b in merged]

def infer(y):
    on=attack(y)
    if len(on)<4:return {'state':'UNKNOWN','onsets':on,'reason':'insufficient attacks'}
    ts=np.array([e['time_ms'] for e in on])
    io=np.diff(ts)
    # Candidate subdivisions include missing pulses; robust count residuals.
    candidates=[]
    for d in io:
        for div in (1,2,3,4):
            per=d/div
            if 160<=per<=1250:
                mult=np.maximum(1,np.rint(io/per))
                err=np.abs(io-mult*per)
                coverage=float(np.mean(err<25))
                direct=float(np.mean((mult==1)&(err<25)))
                candidates.append((coverage+.25*direct,per,mult))
    if not candidates:return {'state':'UNKNOWN','onsets':on,'reason':'no stable grid'}
    score,period,mult=max(candidates,key=lambda x:x[0])
    if score<.8:return {'state':'ADVISORY','onsets':on,'reason':'irregular attacks, no strong grid'}
    ix=np.r_[0,np.cumsum(mult)].astype(int)
    period,phase=np.polyfit(ix,ts,1)
    fitted=phase+ix*period
    strength=np.array([e['strength'] for e in on])
    peak=strength.max(); strong=ix[strength>=peak*.43]; very=ix[strength>=peak*.88]
    def periodic(a):
        if len(a)<3:return None
        gaps=np.diff(a);n=int(round(np.median(gaps)))
        return n if n>=2 and np.mean(gaps==n)>=.8 else None
    group=periodic(strong);bar=periodic(very);meter=None;down=[];tactus=None;quarter=None
    if group in (3,4) and bar==group:
        meter=[group,4];quarter=60000/period;tactus=quarter;offset=int(very[0])%group
        down=[phase+i*period for i in range(offset,int(ix[-1])+1,group)]
    elif group==3 and bar==6:
        # Acoustic grouping 3+3; likely 6/8, but notation can be ambiguous.
        meter=[6,8];quarter=60000/(2*period);tactus=60000/(3*period);offset=int(very[0])%6
        down=[phase+i*period for i in range(offset,int(ix[-1])+1,6)]
    return {'state':'ADVISORY','onsets':on,'interval_ms':float(period),'phase_anchor_ms':float(phase),
            'grid_fit_p95_ms':float(np.percentile(abs(fitted-ts),95)),
            'pulse_bpm':60000/period,'quarter_bpm_assuming_meter':quarter,'tactus_bpm':tactus,
            'meter_hypothesis':meter,'downbeats_ms':down,'accent_group':group,'accent_bar':bar,
            'alternative_bpm':[60000/period/2,60000/period*2]}

def tempo_family(v,others=()):
    alt=[round(float(v),1)]
    pool=[v/2,v*2,v*4,v/4,*others]
    # Prefer the conventional 60–240 range among equally related alternatives;
    # the observed pulse itself is retained even outside that range.
    pool.sort(key=lambda x:not 60<=x<=240)
    for x in pool:
        x=round(float(x),1)
        if 20<=x<=300 and all(abs(x-a)>2 for a in alt):alt.append(x)
        if len(alt)==3:break
    return alt
def tempo(y,sr):
    # Flux autocorrelation candidate list; explicitly no reliable meter prediction
    # on mixed audio, no probabilities or phase lock.
    # The validated metrical prototype is tried first when discrete acoustic attacks
    # support a stable grid. For sustained mixes fall back to flux, not a fake meter.
    z=y if sr==48000 else np.interp(np.arange(round(len(y)*48000/sr))*sr/48000,np.arange(len(y)),y)
    grid=infer(z)
    if grid.get("grid_fit_p95_ms",999)<40 and grid.get("quarter_bpm_assuming_meter"):
        v=grid["quarter_bpm_assuming_meter"]
        return tempo_family(v)
    hop=round(sr*.01);win=round(sr*.043)
    if len(y)<win*4 or np.sqrt(np.mean(y*y))<.002:return []
    w=np.hanning(win)
    z=np.array([np.log1p(np.abs(np.fft.rfft(w*y[i:i+win]))*10) for i in range(0,len(y)-win,hop)])
    flux=np.maximum(0,np.diff(z,axis=0)).mean(axis=1);flux-=flux.mean()
    ac=np.correlate(flux,flux,mode='full')[len(flux)-1:]
    if ac[0]<1e-9:return []
    ac/=ac[0]
    ii=[i for i in range(20,min(300,len(ac)-1)) if ac[i]>=ac[i-1] and ac[i]>ac[i+1] and ac[i]>.15]
    # Favor musically plausible pulse lags over slow repeated supercycles.
    # This remains advisory because half/double tempo is intrinsically ambiguous.
    ii=sorted(ii,key=lambda i:ac[i]+(.15 if 33<=i<=100 else 0)-.08*i/100,reverse=True)
    candidates=[]
    for i in ii:
        v=round(6000/i,1)
        if all(abs(v-x)>2 for x in candidates):candidates.append(v)
        if len(candidates)==3:break
    if candidates:return tempo_family(candidates[0],candidates[1:])
    return candidates
def main():
    mode=sys.argv[1]; sr=int(sys.argv[2])
    if mode not in ("harmony","bpm") or not 8000<=sr<=96000:raise ValueError("Unsupported CHECK mode/sample rate")
    raw=sys.stdin.buffer.read(sr*24*4+1)
    if len(raw)%4 or not sr*4*2<=len(raw)<=sr*24*4:raise ValueError("Invalid PCM size")
    y=np.frombuffer(raw,dtype="<f4").copy()
    if not np.isfinite(y).all():raise ValueError("Invalid PCM samples")
    if mode=="bpm":
        bpm=tempo(y,sr); print(json.dumps(dict(state="advisory" if bpm else "unknown",kind=mode,bpm=bpm,candidates=[],agreement=False)));return
    if np.sqrt(np.mean(y*y))<.002:
        print(json.dumps(dict(state="unknown",kind=mode,bpm=tempo(y,sr),candidates=[],agreement=False)));return
    import torch
    torch.set_num_threads(2)
    from dettato.transcriber import Transcriber
    from dettato.evidence import EvidenceRepairer
    from dettato import audio as A
    device="mps" if torch.backends.mps.is_available() else "cpu"
    model=Transcriber.from_pretrained(device);repair=EvidenceRepairer.from_pretrained(device)
    rep,_,_=repair(model,A.Audio(y,sr).at(16000))
    dur=len(y)/sr
    ev=[dict(note=int(n),start_ms=max(0,float(a))*1000,end_ms=min(dur,float(b))*1000) for a,b,n in zip(rep["onset"],rep["offset"],rep["pitch"]) if 0<=a<dur and b>a]
    out=result(ev);out.update(kind=mode,bpm=tempo(y,sr))
    print(json.dumps(out,allow_nan=False))
if __name__=="__main__":
    main()
