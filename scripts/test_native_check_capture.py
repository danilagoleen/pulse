"""Silent native graph plus independent real mic CHECK; no deck or audio file."""
import json,pathlib,subprocess,threading,queue,time,statistics,sys
host=pathlib.Path(__file__).resolve().parents[1]/"src-tauri/binaries/pulse-au-host-aarch64-apple-darwin"
layout=[dict(engine="surge" if i==0 else "internal",preset=0) for i in range(12)]
p=subprocess.Popen([str(host),"--silent-test","--live-voices","--layout-json="+json.dumps(layout)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
responses=queue.Queue();snapshots=[]
def reader():
 for line in p.stdout:
  if line.startswith("PULSE_AU "):responses.put(json.loads(line[9:]))
  elif line.startswith("PULSE_METERS "):snapshots.append((time.monotonic(),json.loads(line[13:])))
threading.Thread(target=reader,daemon=True).start()
def cmd(**d):
 p.stdin.write(json.dumps(d)+"\n");p.stdin.flush();v=responses.get(timeout=15);assert v["ok"],(d,v);return v
def frame():return cmd(op="transport_clock")["frame"]
def sample(start,end):
 ss=[v for t,v in snapshots if start<=t<end]
 assert len(ss)>10,len(ss)
 peaks=[max(v["tracks"][i]["peakL"] for v in ss if v["tracks"][i]) for i in (0,1)]
 assert min(peaks)>.001,peaks
 # A repeated pulse may be quiet at gate but each one-second window must sound.
 for sec in range(int(end-start)):
  window=[v for t,v in snapshots if start+sec<=t<start+sec+1]
  assert window and all(max(v["tracks"][i]["peakL"] for v in window if v["tracks"][i])>.001 for i in (0,1)),("silence",sec)
 return dict(samples=len(ss),peaks=peaks,clockDelta=ss[-1]["clockFrame"]-ss[0]["clockFrame"],render=ss[-1]["render"])
try:
 ready=responses.get(timeout=35);assert ready["ready"]
 for i in (0,1):cmd(op="master" if i==0 else "internal_master",track=i,level=.12,muted=False)
 origin=frame()+48000
 for i in (0,1):cmd(op="transport_plan",track=i,epoch=1,startFrame=origin,bpm=120,length=16,events=[dict(step=j,op="pulse",note=48+i*5,velocity=96,gateSteps=.7,intervalSteps=1) for j in range(16)])
 while frame()<origin+48000:time.sleep(.1)
 before=time.monotonic();time.sleep(2);start=time.monotonic()
 voice_before=cmd(op="voice_status",track=0)
 # Explicit opt-in runs timing proof on the same input-only path without
 # persisting or monitoring microphone PCM. Missing host flags is a diagnostic,
 # not a false clock success. This never establishes physical acoustic latency.
 timing=None
 if "--timed" in sys.argv:
  clock_before=cmd(op="transport_clock")
  run=subprocess.run([str(host),"--check-capture-timed","8"],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=25)
  header,pcm=run.stdout.split(b"\n",1);meta=json.loads(header)
  assert len(header)<4096 and len(pcm)==8*48000*4 and meta["frames"]==8*48000
  clock_after=cmd(op="transport_clock")
  timing={"input":meta,"output_before":clock_before,"output_after":clock_after,"acoustic_alignment_proven":False}
  del pcm,run
 else:subprocess.run([str(host),"--check-capture","8"],stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True,timeout=25)
 end=time.monotonic();time.sleep(2);after=time.monotonic()
 voice_after=cmd(op="voice_status",track=0)
 results={"before":sample(before,start),"during":sample(start,end),"after":sample(end,after),"voice_before":voice_before,"voice_after":voice_after,"timing":timing,"stats":cmd(op="transport_stats")["tracks"][:2]}
 print(json.dumps(results,indent=2),flush=True)
 assert voice_before["voice"]==voice_after["voice"] and voice_before["slot"]==voice_after["slot"]
 assert all(s["dropped"]==s["midiErrors"]==0 and s["epoch"]==1 for s in results["stats"])
 for i in (0,1):cmd(op="transport_stop",track=i,epoch=1)
finally:
 try:cmd(op="shutdown")
 except Exception:pass
 try:p.wait(timeout=5)
 except subprocess.TimeoutExpired:p.terminate();p.wait(timeout=5)
