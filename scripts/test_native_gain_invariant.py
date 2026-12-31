"""Real render meter check for constant mixer gain; no live deck/state access."""
import subprocess, pathlib, threading, queue, json, time, statistics,math,tempfile
root=pathlib.Path(__file__).resolve().parents[1]; host=root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
# Compute the candidate scenario gains through the same TypeScript function the UI uses.
entry="""import {mixTracks} from './src/music/TrackDeck'; const tracks=Array.from({length:12},()=>({level:1,muted:false,solo:false})); const full=tracks.map(()=>true);const result={all:mixTracks(tracks,full,0,.25,false),solo:mixTracks(tracks.map((x,i)=>({...x,solo:i===0||i===5})),full,0,.25,false),muted:mixTracks(tracks.map((x,i)=>({...x,muted:i!==0&&i!==5})),full,0,.25,false),only:mixTracks(tracks,tracks.map((_,i)=>i===0||i===5),0,.25,false)};console.log(JSON.stringify(result));"""
with tempfile.TemporaryDirectory() as tmp:
    bundle=pathlib.Path(tmp)/'gain.cjs'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),'--bundle','--platform=node','--format=cjs','--loader=ts','--sourcefile=gain.ts','--outfile='+str(bundle)],input=entry,text=True,cwd=root,check=True)
    cases=json.loads(subprocess.check_output(['node',str(bundle)],text=True))
p=subprocess.Popen([str(host),'--silent-test'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
responses=queue.Queue();snap=[]
def reader():
    for line in p.stdout:
        if line.startswith('PULSE_AU '):responses.put(json.loads(line[9:]))
        elif line.startswith('PULSE_METERS '):snap.append((time.monotonic(),json.loads(line[13:])))
threading.Thread(target=reader,daemon=True).start()
def cmd(**d):
    p.stdin.write(json.dumps(d)+'\n');p.stdin.flush();r=responses.get(timeout=10);assert r['ok'],(d,r);return r
surge={1,4,5,7}; focus=(0,5)
def mix(case):
    for i,v in enumerate(cases[case]):
        cmd(op='master' if i in surge else 'internal_master',track=i,level=v['level'],muted=v['muted'])
def measure(duration=2.0):
    time.sleep(.35);start=time.monotonic();time.sleep(duration);rows=[s for t,s in snap if t>=start]
    return [10*math.log10(max(1e-20,statistics.mean((s['tracks'][i]['rmsL']**2+s['tracks'][i]['rmsR']**2)/2 for s in rows if s['tracks'][i]))) for i in focus]
try:
    assert responses.get(timeout=30)['ready']
    for i in range(12):
        if i in surge:cmd(op='start',track=i)
    # Stable sustained test tones, not a prerecorded music reconstruction.
    mix('all');time.sleep(.25) # let the native fader ramp before the held-note generation
    for i in range(12):
        if i in surge:cmd(op='note',track=i,note=43 if i==5 else 45+i,velocity=100)
        else:cmd(op='internal_note',track=i,note=45+i,volume=.45)
    time.sleep(2.0)
    all_db=measure(4)
    values={'all':all_db}
    for mode in ('solo','muted','only','all'):
        mix(mode);values[mode if mode!='all' else 'return']=measure(4)
    baseline=[(all_db[i]+values['return'][i])/2 for i in range(2)]
    deviation=max(abs(v[i]-baseline[i]) for name,v in values.items() for i in range(2))
    # Reproduce old normalizer on the same held tone: divisor 12 → 1.
    for i in range(12):
        cmd(op='master' if i in surge else 'internal_master',track=i,level=.25 if i==0 else .25/12,muted=i!=0)
    old_solo_db=measure(2)[0]
    result=dict(candidateLevels={k:[v[i]['level'] for i in focus] for k,v in cases.items()},trackDb=values,maxDeviationDb=deviation,oldSoloJumpDb=old_solo_db-all_db[0],masterMax=max(max(v['master']['peakL'],v['master']['peakR']) for _,v in snap if v['master']),render=snap[-1][1]['render'])
    pathlib.Path('native-gain-invariant-test.json').write_text(json.dumps(result,indent=2));print(json.dumps(result,indent=2),flush=True)
    assert all(v==result['candidateLevels']['all'] for v in result['candidateLevels'].values())
    assert all(db>-100 for v in values.values() for db in v),('Both engines must produce a real signal',values)
    assert deviation<=.1,(deviation,values)
    assert old_solo_db-all_db[0]>15
    assert result['render']['steadyGapFrames']==result['render']['steadyMisses']==result['render']['errors']==0
finally:
    try:cmd(op='shutdown')
    except:pass
    p.wait(timeout=5)
