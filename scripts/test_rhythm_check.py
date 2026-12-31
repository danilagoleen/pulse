"""Original deterministic PCM Check regressions. No microphone or source-media writes."""
from pathlib import Path
import importlib.util,json,subprocess,sys,wave
import numpy as np
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("check_worker",ROOT/"src-tauri/src/check_worker.py")
worker=importlib.util.module_from_spec(spec);spec.loader.exec_module(worker)
SR=48000
def dense(bpm,offset,accent=True,no_bar=False,drift=0):
    rng=np.random.default_rng(20261231+int(bpm));span=18.;t=np.arange(int(SR*span))/SR
    y=.026*np.sin(2*np.pi*183*t)+.018*np.sin(2*np.pi*301*t)+.015*np.sin(2*np.pi*457*t)+.0009*rng.standard_normal(len(t))
    beat=offset
    for k in range(36):
        if beat>=span-.1:break
        dur=60/bpm*(1+drift*k)
        for j in range(2):
            i=int((beat+j*dur/2)*SR);n=int(.04*SR);z=np.arange(n)/SR
            if i+n>len(y):continue
            a=(.19 if not no_bar and k%4==0 else .13) if j==0 and accent else .075
            burst=(np.sin(2*np.pi*78*z)*.7+rng.standard_normal(n)*.3)*np.exp(-70*z)*np.clip(z/.001,0,1)
            y[i:i+n]+=a*burst
        beat+=dur
    return y.astype(np.float32)
def check_no_schedule(r):
    assert r["schedulingAllowed"] is False
    for key in ("beatOffsets","downbeatOffsets"):
        assert all(isinstance(x,int) and x>=0 for x in r[key]),r
def main():
    assert worker.rhythm_evidence(np.zeros(SR*8),SR)["state"]=="unknown"
    for bpm,offset in [(120,.173),(112,.294)]:
        r=worker.rhythm_evidence(dense(bpm,offset),SR);check_no_schedule(r)
        assert r["tactus"],r
        assert abs(r["tactus"]["bpm"]-bpm)<1,r
        phase=r["tactus"]["phaseOffsetMs"];p=60000/bpm
        error=abs((phase-offset*1000+p/2)%p-p/2)
        assert error<25,(bpm,error,r)
        assert r["meterHypothesis"] is None and r["downbeatOffsets"]==[],r
        print("dense stable",bpm,"tactus",round(r["tactus"]["bpm"],2),"phase error ms",round(error,2),"downbeat unknown")
    for y in (dense(120,.252,accent=False,no_bar=True),dense(120,.173,drift=.005)):
        r=worker.rhythm_evidence(y,SR);check_no_schedule(r)
        assert r["tactus"] is None and r["beatOffsets"]==[] and r["downbeatOffsets"]==[],r
    print("equal-strength subdivision and drifting dense fixture correctly withhold tactus")
    # Sparse one-shot CLI retains existing kind, BPM, candidates and agreement.
    x=np.zeros(SR*8,dtype=np.float32)
    for i in range(16):
        tt=np.arange(960)/SR;at=i*SR//2
        x[at:at+960]=(1 if i%4==0 else .2)*np.sin(2*np.pi*440*tt)*np.exp(-tt*100)
    raw=subprocess.check_output([sys.executable,str(ROOT/"src-tauri/src/check_worker.py"),"bpm","48000"],input=x.tobytes())
    result=json.loads(raw)
    assert result["kind"]=="bpm" and result["candidates"]==[] and result["agreement"] is False and any(abs(b-120)<2 for b in result["bpm"]),result
    r=result["rhythm"];check_no_schedule(r);assert r["tactus"] and r["downbeatOffsets"],r
    print("BPM CLI legacy result contract retained; sparse beat and downbeat proposal exported")
    # Optional frozen user calibration fixtures; no external files required in CI.
    if len(sys.argv)>1:
        base=Path(sys.argv[1]);manifest=json.loads((base/"manifest.json").read_text())["cases"]
        for row in manifest:
            if row["level"]!="02_rhythm":continue
            with wave.open(str(base/row["wav"]),"rb") as f:y=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').astype(np.float32)/32768
            r=worker.rhythm_evidence(y,SR);check_no_schedule(r)
            if not row["events"]:assert r["state"]=="unknown";continue
            assert r["source"]=="sparse-accent-grid" and r["meterHypothesis"],(row["id"],r)
            assert [r["meterHypothesis"]["numerator"],r["meterHypothesis"]["denominator"]]==row["meter"],(row["id"],r)
            print("frozen",row["id"],"meter hypothesis",r["meterHypothesis"],"tactus",round(r["tactus"]["bpm"],2))
        for name in ("drifting_96","syncopated_112","jitter_6_8_137","jitter_missing_127","jitter_missing_87"):
            with wave.open(str(base/"rhythm-prototype-v1"/(name+".wav")),"rb") as f:y=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').astype(np.float32)/32768
            r=worker.rhythm_evidence(y,SR);check_no_schedule(r)
            if name.startswith("jitter"):assert r["source"]=="sparse-accent-grid" and r["meterHypothesis"],(name,r)
            else:assert r["meterHypothesis"] is None and r["downbeatOffsets"]==[],(name,r)
            print("frozen stress",name,r["source"],"downbeat hypothesis",r["meterHypothesis"])
if __name__=="__main__":main()
