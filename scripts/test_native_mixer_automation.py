"""Silent real native arrangement automation, 12 unequal lengths, >256 steps."""
import json,pathlib,queue,subprocess,threading,time,statistics,math
root=pathlib.Path(__file__).resolve().parents[1];host=root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
layout=[dict(engine='surge' if i==1 else 'internal',preset=0) for i in range(12)]
p=subprocess.Popen([str(host),'--silent-test','--layout-json='+json.dumps(layout)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
responses=queue.Queue();snap=[]
def reader():
 for line in p.stdout:
  if line.startswith('PULSE_AU '):responses.put(json.loads(line[9:]))
  elif line.startswith('PULSE_METERS '):snap.append(json.loads(line[13:]))
threading.Thread(target=reader,daemon=True).start()
def cmd(expect=True,**d):
 p.stdin.write(json.dumps(d)+'\n');p.stdin.flush();r=responses.get(timeout=20);assert r['ok']==expect,(d.get('op'),r);return r
def point(s,v):return dict(frame=round(s*48000),value=v)
def db(x):return 20*math.log10(max(1e-8,x))
def rms(r,i):return math.sqrt((r['tracks'][i]['rmsL']**2+r['tracks'][i]['rmsR']**2)/2)
def diff(r,i):return db(r['tracks'][i]['rmsL'])-db(r['tracks'][i]['rmsR'])
try:
 assert responses.get(timeout=35)['ready']
 lanes=[dict(level=.65,pan=0,muted=False,solo=False,audible=True,playing=True,automation={}) for i in range(12)]
 cmd(op='automation_mix',master=.55,masterMuted=False,tracks=lanes,timeline=None)
 plans=[dict(track=i,epoch=i+1,bpm=300,length=16+i*3,events=[dict(step=0,op='hold',note=48+i,velocity=100),dict(step=16+i*3,op='off')]) for i in range(12)]
 curves=[{} for _ in range(12)]
 curves[0]={'level':[point(0,.035),point(1.7,.035),point(2,.8),point(12.9,.8),point(13.1,.035)]}
 curves[1]={'pan':[point(0,-1),point(1.7,-1),point(2,1),point(12.9,1),point(13.1,-1)]}
 curves[2]={'muted':[point(0,0),point(2,1),point(13.1,0)]}
 t=dict(version=1,durationFrames=14*48000,loop=False,tracks=curves)
 cmd(op='automation_mix',master=.55,masterMuted=False,tracks=lanes,timeline=t,timelineOrigin=None)
 start=cmd(op='transport_batch_start',countIn=False,plans=plans,autoPlay=True)['frame']
 # Updating base mix alone must not resend/reset the common recording.
 cmd(op='automation_mix',master=.55,masterMuted=False,tracks=lanes)
 bad=json.loads(json.dumps(t));bad['tracks'][0]['level'][0]['value']=7
 cmd(expect=False,op='automation_mix',master=.55,masterMuted=False,tracks=lanes,timeline=bad)
 time.sleep(14.8)
 def band(a,b):return [r for r in snap if a<(r['clockFrame']-start)/48000<b and all(r['tracks'][i] for i in range(4))]
 def median(i,a,b,f):return statistics.median(f(r,i) for r in band(a,b))
 low=median(0,.8,1.5,rms);hi=median(0,8,10,rms);after=median(0,13.5,14.3,rms)
 left=median(1,.8,1.5,diff);right=median(1,8,10,diff);final=median(1,13.5,14.3,diff)
 muted=median(2,8,10,rms);audible=median(2,13.5,14.3,rms)
 print(dict(levelDelta=db(hi)-db(low),after256Steps=db(after)-db(hi),leftPan=left,rightPan=right,finalPan=final,muteDelta=db(muted)-db(audible),render=snap[-1]['render']),flush=True)
 assert db(hi)-db(low)>15 and db(after)-db(hi)<-15
 assert left>8 and right<-8 and final>8
 assert db(muted)-db(audible)<-35
 # Entire take one-shot holds its final value even after its duration.
 assert median(1,14.1,14.6,diff)>8
 # A new short whole-take loop repeats identically across unequal lane patterns.
 origin=cmd(op='transport_clock')['frame']+2048;loopCurves=[{} for _ in range(12)];loopCurves[1]={'pan':[point(0,-1),point(.3,-1),point(.4,1),point(.85,1)]}
 cmd(op='automation_mix',master=.55,masterMuted=False,tracks=lanes,timeline=dict(version=1,originFrame=origin,durationFrames=48000,loop=True,tracks=loopCurves))
 time.sleep(2.5)
 for k in range(2):
  a=[diff(r,1) for r in snap if k+.12<(r['clockFrame']-origin)/48000<k+.26]
  b=[diff(r,1) for r in snap if k+.5<(r['clockFrame']-origin)/48000<k+.75]
  assert statistics.median(a)>8 and statistics.median(b)<-8
 # Clear is an explicit null that restores static pan and volume.
 cmd(op='automation_mix',master=.55,masterMuted=False,tracks=lanes,timeline=None);time.sleep(.3)
 clear=[abs(diff(r,1)) for r in snap[-5:]];assert statistics.median(clear)<4,clear
 cmd(op='automation_mix',master=.55,masterMuted=True,tracks=lanes);time.sleep(.3);assert all(rms(snap[-1],i)<1e-6 for i in range(12))
 stats=cmd(op='transport_stats')['tracks'];assert all(s['count']>=2 and s['dropped']==0 and s['midiErrors']==0 for s in stats)
 print('Global timeline >256 steps, one-shot, loop, Clear, invalid transaction and 12 lanes PASS',flush=True)
finally:
 try:cmd(op='shutdown')
 except Exception:p.kill()
 p.wait(timeout=5)
