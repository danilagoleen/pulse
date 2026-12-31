"""Silent Dexed short-note/sequence probe. Separate host, no user audio/data."""
import subprocess,threading,queue,json,time,pathlib,statistics,math,argparse
arg=argparse.ArgumentParser();arg.add_argument("--gain",type=float,default=.84);arg.add_argument("--only",type=int,nargs="+");args=arg.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
host=root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
layout=[dict(engine='internal',preset=1) for _ in range(12)]
layout[11]=dict(engine='dexed',preset=0)
p=subprocess.Popen([str(host),'--silent-test','--layout-json='+json.dumps(layout)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
q=queue.Queue(); snaps=[]
def read():
 for line in p.stdout:
  if line.startswith('PULSE_AU '):q.put(json.loads(line[9:]))
  elif line.startswith('PULSE_METERS '):snaps.append((time.monotonic(),json.loads(line[13:])))
threading.Thread(target=read,daemon=True).start()
def cmd(**d):
 p.stdin.write(json.dumps(d)+'\n');p.stdin.flush();r=q.get(timeout=15);assert r['ok'],(d,r);return r
def peak(since,i=11):return max((max(v['tracks'][i]['peakL'],v['tracks'][i]['peakR']) for t,v in snaps if t>=since and v['tracks'][i]),default=0)
try:
 assert q.get(timeout=30)['ready']
 cmd(op='master',track=11,level=.08,muted=False)
 for program in (args.only if args.only is not None else (0,1,2,5,9)):
  cmd(op='preset',track=11,index=program)
  cmd(op='parameters',track=11,values={'gain':args.gain,'cutoff':1,'resonance':0})
  t=time.monotonic()
  for n in (60,64,67,72):
   cmd(op='pulse',track=11,note=n,velocity=104,seconds=.0775);time.sleep(.125)
  direct=peak(t);cmd(op='panic',track=11);time.sleep(.25)
  now=cmd(op='transport_clock')['frame'];start=now+24000
  ev=[dict(step=i,op='pulse',note=n,velocity=104,gateSteps=.62,intervalSteps=1) for i,n in enumerate((60,64,67,72))]
  cmd(op='transport_plan',track=11,epoch=program+1,startFrame=start,length=4,bpm=120,events=ev)
  t=time.monotonic();time.sleep(1.25);scheduled=peak(t)
  stats=cmd(op='transport_stats')['tracks'][11]
  cmd(op='transport_stop',track=11,epoch=program+1);time.sleep(.2)
  print(json.dumps({'preset':program,'gain':args.gain,'directPeak':direct,'scheduledPeak':scheduled,'stats':stats}),flush=True)
  assert 0<direct<=.059 and 0<scheduled<=.059 and stats['count']>0 and stats['midiErrors']==stats['dropped']==0
finally:
 try:cmd(op='shutdown')
 except Exception:pass
 p.wait(timeout=5)
