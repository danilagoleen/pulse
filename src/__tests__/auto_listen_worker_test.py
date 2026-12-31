"""Actual worker long-distance replay on original deterministic test impulses; no mic, no files."""
from pathlib import Path
import importlib.util,json,numpy as np,subprocess,sys
ROOT=Path(__file__).resolve().parents[2];SR=48000
spec=importlib.util.spec_from_file_location('worker',ROOT/'src-tauri/src/check_worker.py')
w=importlib.util.module_from_spec(spec);spec.loader.exec_module(w)
rng=np.random.default_rng(8741176);pcm=np.zeros(SR*80,dtype=np.float32)
def clicks(a,b,bpm,accent=True,sub=False):
 step=60/bpm/(2 if sub else 1);n=0;t=a
 while t<b-.03:
  i=int(t*SR);z=np.arange(960)/SR
  amp=.26 if accent and n%(8 if sub else 4)==0 else .07
  pcm[i:i+len(z)]+=amp*np.sin(2*np.pi*440*z)*np.exp(-z*100)
  t+=step;n+=1
clicks(0,24,120);clicks(24,42,100);clicks(42,58,120,False,True)
# Equal-strength dense section: no gap-based isolation or bar accent.
t=np.arange(16*SR)/SR;pcm[42*SR:58*SR]+=(.027*np.sin(2*np.pi*183*t)+.018*np.sin(2*np.pi*301*t)+.0008*rng.standard_normal(len(t))).astype(np.float32)
rows=[]
for a in range(0,65,8):
 y=pcm[a*SR:(a+16)*SR];r=w.rhythm_for_check(y,SR,True)
 rows.append((a,r));print(a,a+16,'tactus',None if r['tactus'] is None else round(r['tactus']['bpm'],2),'meter',r['meterHypothesis'],'structure',r['structuralAdvisory']['state'],flush=True)
 assert r['schedulingAllowed'] is False
assert all(abs(r['tactus']['bpm']-120)<1 for a,r in rows if a in (0,8))
assert abs(next(r for a,r in rows if a==24)['tactus']['bpm']-100)<1
assert next(r for a,r in rows if a==48)['meterHypothesis'] is None
assert next(r for a,r in rows if a==64)['state']=='unknown'
raw=subprocess.check_output([sys.executable,str(ROOT/'src-tauri/src/check_worker.py'),'bpm','48000','auto'],input=pcm[:16*SR].tobytes())
r=json.loads(raw);assert r['kind']=='bpm' and r['rhythm']['structuralAdvisory']['advisoryOnly'] and not r['rhythm']['schedulingAllowed']
print('AUTO worker CLI and rolling 80-second tempo-change/ambiguous/silence replay passed, no schedule claims')
