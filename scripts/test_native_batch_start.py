"""Real silent 12-lane native first-beat test; no existing project audio or device volume changes."""
import json,pathlib,queue,subprocess,threading,time,statistics
root=pathlib.Path(__file__).resolve().parents[1]
host=root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
layout=[dict(engine='surge' if i in (1,4,5,7) else 'internal',preset=0) for i in range(12)]
p=subprocess.Popen([str(host),'--silent-test','--layout-json='+json.dumps(layout),'--live-voices'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
q=queue.Queue();meters=[]
def reader():
 for line in p.stdout:
  if line.startswith('PULSE_AU '):q.put(json.loads(line[9:]))
  elif line.startswith('PULSE_METERS '):meters.append(json.loads(line[13:]))
threading.Thread(target=reader,daemon=True).start()
def cmd(expect=True,**d):
 p.stdin.write(json.dumps(d)+'\n');p.stdin.flush();r=q.get(timeout=30);assert r['ok']==expect,(d.get('op'),r);return r
def plans(epoch):
 return [dict(track=i,epoch=epoch+i,bpm=120,length=16+i,events=[dict(step=0,op='hold',note=48+i,velocity=90),dict(step=16+i,op='off')]) for i in range(12)]
def stats():return cmd(op='transport_stats')['tracks']
def stop(epoch):
 for i in range(12):cmd(op='transport_stop',track=i,epoch=epoch+i)
 for _ in range(30):
  if cmd(op='transport_idle')['idle']:return
  time.sleep(.02)
 raise AssertionError('transport did not become idle')
def verify(epoch,countin):
 before=[v['count'] for v in stats()];begin=time.monotonic()
 r=cmd(op='transport_batch_start',plans=plans(epoch),countIn=countin)
 ipc=(time.monotonic()-begin)*1000
 assert r['frame']-r['armedFrame']==2048+(96000 if countin else 0),r
 if countin:
  time.sleep(.4);assert [v['count'] for v in stats()]==before,'note before count-in ended'
 deadline=begin+4
 while time.monotonic()<deadline:
  rows=stats()
  if all(v['count']>before[i] for i,v in enumerate(rows)):break
  time.sleep(.005)
 else:raise AssertionError('no common first beat')
 latency=(time.monotonic()-begin)*1000
 assert all(v['last']==r['frame'] and v['epoch']==epoch+i and v['dropped']==0 and v['midiErrors']==0 for i,v in enumerate(rows)),[r,rows]
 stop(epoch)
 print(dict(countIn=countin,ipc_ms=round(ipc,2),observed_ms=round(latency,2),target_frame=r['frame'],spread_frames=max(v['last'] for v in rows)-min(v['last'] for v in rows)),flush=True)
 return latency
try:
 ready=q.get(timeout=45);assert ready['ready'],ready
 # Native C validation rejects later lane after earlier ones have staged.
 malformed=plans(1);malformed[-1]['events'][0]['step']=999;cmd(expect=False,op='transport_batch_start',countIn=False,plans=malformed)
 time.sleep(.1);assert all(x['count']==0 for x in stats());assert cmd(op='transport_idle')['idle']
 times=[verify(20+i*20,False) for i in range(3)]
 verify(100,True)
 before=[v['count'] for v in stats()];r=cmd(op='transport_batch_start',plans=plans(120),countIn=True);time.sleep(.1);stop(120);time.sleep(2.2);assert [v['count'] for v in stats()]==before,'count-in cancel leaked MIDI'
 render=meters[-1]['render'];print(dict(immediate_median_ms=statistics.median(times),render=render,verified='12 lanes exact common first beat, 3 restarts, count-in and cancel, malformed atomic abort'),flush=True)
 assert max(times)<180,'native start exceeds 180ms gate'
 assert render['steadyGapFrames']==0 and render['errors']==0
finally:
 try:cmd(op='shutdown')
 except Exception:p.kill()
 p.wait(timeout=5)
