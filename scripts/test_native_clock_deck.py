"""Opt-in actual-deck native clock verification. Reads a supplied local backup;
doesn't rewrite it, serialize its music into evidence, or open the application."""
import sys,subprocess,threading,pathlib,queue,json,time,tempfile,hashlib,statistics
root=pathlib.Path(__file__).resolve().parents[1]
deck_path=pathlib.Path(sys.argv[1]); before=hashlib.sha256(deck_path.read_bytes()).digest()
raw=json.loads(deck_path.read_text());deck=raw["tracks"] if isinstance(raw,dict) else raw
with tempfile.TemporaryDirectory() as temp:
    entry="""import fs from 'node:fs'; import {planRelativeCycle} from './src/music/NativeEventPlan';
const raw=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const deck=Array.isArray(raw)?raw:raw.tracks;
const out=Object.fromEntries([300,120].map(bpm=>[bpm,deck.map((d,i)=>{if(!d.sequence)return null;const length=d.length??d.sequence.length;const pattern={version:1,length,frames:[...d.sequence.frames.filter(f=>f.t<length),...(d.sequence.length<length?[{t:d.sequence.length,notes:null,fx:null}]:[])]};return planRelativeCycle(pattern,{key:'8B',scale:'Ionian (Major)',octave:d.tone.octave??0,range:d.tone.range??3,bpm,arp:d.arp,seed:i+1});})]));console.log(JSON.stringify(out));"""
    exe=pathlib.Path(temp)/'plan.cjs'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),'--bundle','--platform=node','--format=cjs','--loader=ts','--sourcefile=plan.ts','--outfile='+str(exe)],input=entry,text=True,cwd=root,check=True)
    plans=json.loads(subprocess.check_output(['node',str(exe),str(deck_path)],text=True))
p=subprocess.Popen([str(root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'),'--silent-test'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
responses=queue.Queue();snap=[]
def rd():
    for line in p.stdout:
        if line.startswith('PULSE_AU '):responses.put(json.loads(line[9:]))
        elif line.startswith('PULSE_METERS '):snap.append(json.loads(line[13:]))
threading.Thread(target=rd,daemon=True).start()
def cmd(**d):
    p.stdin.write(json.dumps(d)+'\n');p.stdin.flush();r=responses.get(timeout=15);assert r['ok'],(d.get('op'),r);return r
lanes=[i for i,x in enumerate(plans['300']) if x is not None];surge={1,4,5,7}
try:
    assert responses.get(timeout=30)['ready']
    for i,d in enumerate(deck):
        if i in surge:cmd(op='start',track=i)
        level=.25*float(d.get('level',1))/12
        cmd(op='master' if i in surge else 'internal_master',track=i,level=level,muted=False)
        cmd(op='pan' if i in surge else 'internal_pan',track=i,value=d.get('pan',0))
    if 11 not in lanes:cmd(op='internal_note',track=11,note=60,volume=.45)
    origin=cmd(op='transport_clock')['frame']+24000
    for i in lanes:cmd(op='transport_plan',track=i,epoch=1,startFrame=origin,**plans['300'][i])
    time.sleep(5)
    # While every lane is playing, audition on an actual recorded track;
    # all nonselected lanes remain native-clock-driven. No deck writes.
    live_lane=0
    assert live_lane in lanes
    cmd(op='transport_live',track=live_lane,epoch=1,serial=1,mode=2,note=83,velocity=96,gateFrames=0,intervalFrames=0)
    time.sleep(.25)
    audition_start=len(snap)
    time.sleep(.7)
    audition=snap[-1]['transport']
    assert audition[live_lane]['note']==83 and audition[live_lane]['epoch']==1
    # A telemetry snapshot reads each AU lane separately; at 300 BPM
    # one 512-frame render block is .213 steps. Check the median of
    # repeated snapshots rather than a single asynchronously sampled frame.
    samples=[v['transport'] for v in snap[audition_start:]]
    assert len(samples)>5
    errors=[statistics.median(abs((v[i]['position']-v[live_lane]['position']+.5)%1-.5) for v in samples) for i in lanes]
    print('audition phase median errors (steps):',errors,flush=True)
    assert max(errors)<.12,errors
    cmd(op='transport_live',track=live_lane,epoch=1,serial=2,mode=0,note=0,velocity=0,gateFrames=0,intervalFrames=0)
    time.sleep(9) # full 256-step cycle at 300 BPM, after the audition
    before_change=cmd(op='transport_stats')['tracks']
    peaks=[max(v['tracks'][i]['peakL']+v['tracks'][i]['peakR'] for v in snap if v['tracks'][i]) for i in range(12)]
    assert all(p>0.0001 for p in peaks),(peaks,before_change)
    assert all(before_change[i]['count']>0 and before_change[i]['dropped']==0 and before_change[i]['midiErrors']==0 for i in lanes),before_change
    now=cmd(op='transport_clock')['frame'];step=int((now+24000-origin+2399)//2400);at=origin+step*2400
    for i in lanes:cmd(op='transport_plan',track=i,epoch=2,startFrame=at,**plans['120'][i])
    time.sleep(5)
    after=cmd(op='transport_stats')['tracks']
    phases=snap[-1]['transport']
    # Every lane shares the same musical step phase, modulo its individual length.
    phase_errors=[]
    for i in lanes:
        q=phases[i];assert q['epoch']==2,(i,q)
        phase_errors.append(abs((q['position']-phases[lanes[0]]['position']+0.5)%1-0.5))
    assert max(phase_errors)<.12,phase_errors
    assert all(after[i]['dropped']==0 and after[i]['midiErrors']==0 for i in lanes),after
    for i in lanes:cmd(op='transport_stop',track=i,epoch=2)
    if 11 not in lanes:cmd(op='internal_off',track=11)
    time.sleep(.2)
    stop=cmd(op='transport_stats')['tracks'];time.sleep(.4);finish=cmd(op='transport_stats')['tracks']
    assert all(stop[i]['count']==finish[i]['count'] for i in lanes)
    result=dict(activePatterns=len(lanes),liveLane=12 if 11 not in lanes else None,countsBefore=[x['count'] for x in before_change],countsAfter=[x['count'] for x in after],phaseErrorSteps=max(phase_errors),takeoverLane=live_lane,takeoverVerified=True,peaks=peaks,render=snap[-1]['render'],tempoSwitchFrame=at,deckUnchanged=before==hashlib.sha256(deck_path.read_bytes()).digest())
    pathlib.Path('native-clock-deck-test.json').write_text(json.dumps(result,indent=2));print(json.dumps(result,indent=2),flush=True)
    assert result['deckUnchanged'] and result['render']['steadyGapFrames']==result['render']['steadyMisses']==result['render']['errors']==0
finally:
    try:cmd(op='shutdown')
    except:pass
    p.wait(timeout=5)
