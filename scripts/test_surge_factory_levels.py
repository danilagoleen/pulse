"""Silent factory gain regression, uses existing installed local catalog and no user deck."""
import json,pathlib,queue,subprocess,threading,time,statistics,math,argparse
arg=argparse.ArgumentParser();arg.add_argument('--short',action='store_true');args=arg.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
host=root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
ids=[978,979,980,292,294,2555]; layout=[dict(engine='surge',preset=x) for x in ids]+[dict(engine='internal',preset=1) for _ in range(6)]
p=subprocess.Popen([str(host),'--silent-test','--layout-json='+json.dumps(layout)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
q=queue.Queue();frames=[]
def read():
 for line in p.stdout:
  if line.startswith('PULSE_AU '):q.put(json.loads(line[9:]))
  elif line.startswith('PULSE_METERS '):frames.append((time.monotonic(),json.loads(line[13:])))
threading.Thread(target=read,daemon=True).start()
def cmd(**d):
 p.stdin.write(json.dumps(d)+'\n');p.stdin.flush();r=q.get(timeout=15);assert r['ok'],(d,r);return r
def levels(t,i):
 rows=[v['tracks'][i] for tm,v in frames if tm>=t and v['tracks'][i]]
 peak=max((max(v['peakL'],v['peakR']) for v in rows),default=0)
 rms=math.sqrt(statistics.mean((v['rmsL']**2+v['rmsR']**2)/2 for v in rows)) if rows else 0
 return dict(peak=peak,rmsDB=round(20*math.log10(max(1e-9,rms)),1))
try:
 ready=q.get(timeout=35);assert ready.get('ready'),ready
 assert all(abs(v['gain']-.8)<1e-5 for v in ready['laneToneDefaults'][:6])
 for i in range(6):cmd(op='master',track=i,level=.08,muted=False)
 for epoch,(gain,short) in enumerate(((1.0,True),) if args.short else ((.8,False),(1.0,False)),1):
  for i in range(6):cmd(op='parameters',track=i,values={'gain':gain,'cutoff':1,'resonance':0})
  events=[dict(step=j,op='pulse',note=n,velocity=104,gateSteps=.62,intervalSteps=1) for j,n in enumerate((70,72,74,77))] if short else [dict(step=0,op='hold',note=72,velocity=104)]
  start=cmd(op='transport_clock')['frame']+48000
  for i in range(6):cmd(op='transport_plan',track=i,epoch=epoch,startFrame=start,length=4 if short else 32,bpm=120,events=events)
  t=time.monotonic();time.sleep(2 if short else 4.2)
  out=[dict(index=id,name=ready['presets'][id],**levels(t,i)) for i,id in enumerate(ids)]
  stats=cmd(op='transport_stats')['tracks'][:6]
  print(json.dumps(dict(gain=gain,short=short,voices=out,errors=[x['midiErrors'] for x in stats],drops=[x['dropped'] for x in stats])),flush=True)
  assert all(0<e['peak']<=(.059 if gain<=.8 else .24) for e in out)
  assert all(s['midiErrors']==s['dropped']==0 for s in stats)
  for i in range(6):cmd(op='transport_stop',track=i,epoch=epoch)
  time.sleep(.35)
finally:
 try:cmd(op='shutdown')
 except Exception:pass
 p.wait(timeout=10)
