"""Silent matched-note level probe for Dexed factory patches. No user deck or output."""
import json, pathlib, queue, subprocess, threading, time, math, statistics, argparse
arg=argparse.ArgumentParser();arg.add_argument('--presets',type=int,default=32);arg.add_argument('--gain',type=float,default=.8);arg.add_argument('--only',type=int,nargs='+');arg.add_argument('--duration',type=float,default=.7); args=arg.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
host=root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
layout=[dict(engine='internal',preset=1) for _ in range(12)]
layout[0]['preset']=5
layout[1]['preset']=0
layout[2]['preset']=1
layout[3]=dict(engine='surge',preset=1)
layout[11]=dict(engine='dexed',preset=0)
p=subprocess.Popen([str(host),'--silent-test','--layout-json='+json.dumps(layout)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
responses=queue.Queue(); snapshots=[]
def reader():
    for line in p.stdout:
        if line.startswith('PULSE_AU '):responses.put(json.loads(line[9:]))
        elif line.startswith('PULSE_METERS '):snapshots.append((time.monotonic(),json.loads(line[13:])))
threading.Thread(target=reader,daemon=True).start()
def command(**d):
    p.stdin.write(json.dumps(d)+'\n');p.stdin.flush()
    r=responses.get(timeout=15);assert r['ok'],(d,r);return r
def measure(track,note,au):
    if au:
        command(op='panic',track=track)
        command(op='note',track=track,note=note,velocity=100)
    else:
        command(op='internal_off',track=track)
        command(op='internal_note',track=track,note=note,volume=100/127)
    start=time.monotonic();time.sleep(args.duration)
    end=time.monotonic()
    command(op='panic' if au else 'internal_off',track=track)
    rows=[s['tracks'][track] for t,s in snapshots if start+.12<=t<=end and s['tracks'][track]]
    assert rows, 'no meter samples'
    rms=math.sqrt(statistics.mean((v['rmsL']**2+v['rmsR']**2)/2 for v in rows))
    peak=max(max(v['peakL'],v['peakR']) for v in rows)
    return dict(db=round(20*math.log10(max(1e-8,rms)),2),peak=round(peak,6))
try:
    ready=responses.get(timeout=35);assert ready['ready']
    names=ready['pluginCatalogs']['dexed']['presets']
    for t in [0,1,2,3,11]:command(op='master' if t in (3,11) else 'internal_master',track=t,level=.08,muted=False)
    time.sleep(.15)
    baseline={str(t):[measure(t,n,t==3) for n in (48,60)] for t in (0,1,2,3)}
    print(json.dumps({'baseline':baseline}),flush=True)
    results=[]
    for i in (args.only if args.only is not None else range(min(args.presets,len(names)))):
        command(op='preset',track=11,index=i)
        command(op='parameters',track=11,values={'gain':args.gain,'cutoff':1,'resonance':0})
        time.sleep(.05)
        r={'preset':i,'name':names[i],'tones':[measure(11,n,True) for n in (48,60)]}
        results.append(r);print(json.dumps(r),flush=True)
    print(json.dumps({'render':snapshots[-1][1]['render']}),flush=True)
finally:
    try:command(op='shutdown')
    except Exception:pass
    p.wait(timeout=10)
