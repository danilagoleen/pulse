"""Opt-in dual AU timing proof. Silent output, no persisted deck access."""
import json, pathlib, subprocess, threading, queue, time, os
host=pathlib.Path(__file__).resolve().parents[1]/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
track=5; count=int(os.environ.get('PULSE_TEST_SURGE_COUNT','1')); au=set(([track]+[i for i in range(12) if i!=track])[:count]);layout=[dict(engine='surge' if i in au else 'internal',preset=0) for i in range(12)]
p=subprocess.Popen([str(host),'--silent-test','--live-voices','--layout-json='+json.dumps(layout)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
responses=queue.Queue();snapshots=[]
def reader():
 for line in p.stdout:
  if line.startswith('PULSE_AU '):responses.put(json.loads(line[9:]))
  elif line.startswith('PULSE_METERS '):snapshots.append(json.loads(line[13:]))
threading.Thread(target=reader,daemon=True).start()
def cmd(**d):
 p.stdin.write(json.dumps(d)+'\n');p.stdin.flush();v=responses.get(timeout=15);assert v['ok'],(d,v);return v
def status():return cmd(op='voice_status',track=track)
def frame():return cmd(op='transport_clock')['frame']
def wait(pred,seconds=8):
 until=time.monotonic()+seconds
 while time.monotonic()<until:
  if pred():return
  time.sleep(.035)
 raise AssertionError(('timeout',frame(),status(),snapshots[-1]['render'],snapshots[-1]['transport']))
try:
 ready=responses.get(timeout=30);assert ready['ready'] and set(ready['liveVoiceTracks'])==au
 for i in range(12):cmd(op='master' if i in au else 'internal_master',track=i,level=.12,muted=False)
 origin=frame()+96000;bpm=120;spacing=6000;lengths=[7,11,13,17,19,5,23,29,31,37,41,43]
 for i,length in enumerate(lengths):cmd(op='transport_plan',track=i,epoch=1,startFrame=origin,bpm=bpm,length=length,events=[dict(step=j,op='pulse',note=48+i,velocity=96,gateSteps=.6,intervalSteps=1) for j in range(length)])
 assert frame()<origin
 wait(lambda:frame()>origin+12000)
 before=cmd(op='transport_stats')['tracks'];assert all(x['first']==origin for x in before),before
 assert max(x['tracks'][track]['peakL'] for x in snapshots if x['tracks'][track])>.001
 name='Moogy Saw';idx=ready['presets'].index(name) if name in ready['presets'] else 1
 cmd(op='voice_prepare',track=track,index=idx,serial=1);queued_at=frame()
 wait(lambda:status()['serial']==1);s=status();assert s['voice']==idx and s['slot']==1,s
 assert (s['frame']-origin)%(lengths[track]*spacing)==0 and s['frame']>=origin+lengths[track]*spacing,s
 print('first switch',s,'origin',origin,'frame',frame(),'render',snapshots[-1]['render'],flush=True)
 # Long enough for old sound tail to diminish and verify continued output.
 at=s['frame'];wait(lambda:frame()>at+48000)
 post=status();assert post['slotNotes'][1]>s['slotNotes'][1] and post['slotNotes'][0]==s['slotNotes'][0],(s,post)
 after=cmd(op='transport_stats')['tracks'];assert all(x['epoch']==1 and x['dropped']==x['midiErrors']==0 and x['last']==origin+(x['count']-1)*spacing for x in after),after
 assert all(x['count']>b['count'] for x,b in zip(after,before))
 peaks=[max(x['tracks'][i]['peakL'] for x in snapshots[-20:] if x['tracks'][i]) for i in range(12)];assert min(peaks)>.001,peaks
 cmd(op='voice_prepare',track=track,index=2,serial=2);wait(lambda:status()['serial']==2);s2=status();assert s2['voice']==2 and s2['slot']==0 and (s2['frame']-origin)%(lengths[track]*spacing)==0,s2
 # Cancel and invalid load must not change the active voice or clock.
 q=cmd(op='voice_prepare',track=track,index=3,serial=3);assert q['pending']==3,q
 z=cmd(op='voice_cancel',track=track);assert z['pending']==0 and z['voice']==2,z
 wait(lambda:frame()>s2['frame']+lengths[track]*spacing*2)
 assert status()['voice']==2 and status()['serial']==2
 # Existing mixer protection applies to both voices and their tails.
 cmd(op='master',track=track,level=.12,muted=True);time.sleep(.30)
 assert max(x['tracks'][track]['peakL'] for x in snapshots[-4:] if x['tracks'][track])==0
 assert snapshots[-1]['tracks'][0]['peakL']>0
 cmd(op='master',track=track,level=.12,muted=False)
 render=snapshots[-1]['render']; print(json.dumps(dict(surgeCount=count,origin=origin,queuedAt=queued_at,switch1=s,switch2=s2,lengths=lengths,peaks=peaks,stats=after,render=render),indent=2),flush=True)
 assert render['steadyGapFrames']==render['errors']==render['steadyMisses']==0,render
 for i in range(12):cmd(op='transport_stop',track=i,epoch=1)
 wait(lambda:cmd(op='transport_idle')['idle'])
finally:
 try:cmd(op='shutdown')
 except Exception:pass
 try:p.wait(timeout=5)
 except subprocess.TimeoutExpired:p.terminate();p.wait(timeout=5)
