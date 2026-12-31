"""Silent real-graph meter test; no live deck or app state read/written."""
import subprocess, threading, queue, json, time, statistics, pathlib
from collections import defaultdict
HOST=pathlib.Path(__file__).resolve().parent.parent/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
p=subprocess.Popen([str(HOST),'--silent-test'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
responses=queue.Queue();snapshots=[];bad=[]
def reader():
    for line in p.stdout:
        try:
            if line.startswith('PULSE_AU '): responses.put(json.loads(line[9:]))
            elif line.startswith('PULSE_METERS '): snapshots.append((time.monotonic(),json.loads(line[13:])))
        except Exception as err: bad.append(str(err))
threading.Thread(target=reader,daemon=True).start()
def command(**d):
    p.stdin.write(json.dumps(d)+'\n');p.stdin.flush()
    res=responses.get(timeout=5)
    assert res['ok'], (d,res)
    return res
try:
    assert responses.get(timeout=20)['ready']
    surge={1,4,5,7}
    for i in range(12):
        if i in surge:
            command(op='start',track=i);time.sleep(.06);command(op='master',track=i,level=.2,muted=False);time.sleep(.04);command(op='note',track=i,note=48+i,velocity=85)
        else:
            command(op='internal_master',track=i,level=.2,muted=False);command(op='internal_note',track=i,note=48+i,volume=.6)
    time.sleep(.6);start=time.monotonic()
    for repeats in range(8):
        time.sleep(.65)
        for i in range(12):
            command(op='pan' if i in surge else 'internal_pan',track=i,value=(1 if repeats%2==0 else -1)*.4)
    stop=time.monotonic()
    sample=[(t,s) for t,s in snapshots if start<t<stop]
    assert sample and len(sample)>100,(len(sample),stop-start)
    # verify every lane and master are fed with actual render-frame data and frequent updates
    lanes=[[*s['tracks'],s['master']] for _,s in sample]
    peaks=[max(a[i]['peakL']+a[i]['peakR'] for a in lanes if a[i]) for i in range(13)]
    advance=[sum(a[i] and b[i] and a[i]['frames']!=b[i]['frames'] for a,b in zip(lanes,lanes[1:])) for i in range(13)]
    deltas=[b[0]-a[0] for a,b in zip(sample,sample[1:])]
    rate=(len(sample)-1)/(sample[-1][0]-sample[0][0])
    print('rate',rate,'median',statistics.median(deltas),'p95',statistics.quantiles(deltas,n=20)[18],'modes',sample[-1][1]['meterModes'],'advance',advance,'peaks',peaks,flush=True)
    # Hard pan, mute and master checks on known held internal notes.
    for i in range(1,12): command(op='master' if i in surge else 'internal_master',track=i,level=.2,muted=True)
    command(op='internal_pan',track=0,value=-1);time.sleep(.2);left=snapshots[-1][1]['tracks'][0];leftMaster=snapshots[-1][1]['master']
    command(op='internal_pan',track=0,value=1);time.sleep(.2);right=snapshots[-1][1]['tracks'][0];rightMaster=snapshots[-1][1]['master']
    command(op='internal_master',track=0,level=.2,muted=True);time.sleep(.2);muted=snapshots[-1][1]['tracks'][0]
    command(op='master',track=5,level=.35,muted=False)
    command(op='note',track=5,note=43,velocity=100)
    command(op='pan',track=5,value=-1);time.sleep(.45);surgeLeft=snapshots[-1][1]['tracks'][5];surgeLeftMaster=snapshots[-1][1]['master']
    command(op='pan',track=5,value=1);time.sleep(.35);surgeRight=snapshots[-1][1]['tracks'][5];surgeRightMaster=snapshots[-1][1]['master']
    render=snapshots[-1][1]['render']
    result=dict(rate=rate,medianMs=1000*statistics.median(deltas),p95Ms=1000*statistics.quantiles(deltas,n=20)[18],updates=len(sample),advance=advance,modes=sample[-1][1]['meterModes'],peaks=peaks,panLeft=left,panRight=right,panLeftMaster=leftMaster,panRightMaster=rightMaster,mute=muted,surgeLeft=surgeLeft,surgeRight=surgeRight,surgeLeftMaster=surgeLeftMaster,surgeRightMaster=surgeRightMaster,render=render,bad=bad)
    pathlib.Path('native-fastmeter-test.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result,indent=2),flush=True)
    assert rate>25 and all(v>0 for v in peaks) and min(advance)>len(sample)*.8
    assert muted['rmsL']==0 and muted['rmsR']==0
    # Lane and Master must both measure the real post-pan contribution.
    assert left['rmsL']>0 and left['rmsR']<1e-6 and right['rmsR']>0 and right['rmsL']<1e-6
    assert leftMaster['rmsL']>0 and leftMaster['rmsR']<1e-6 and rightMaster['rmsR']>0 and rightMaster['rmsL']<1e-6
    assert surgeLeft['rmsL']>0 and surgeLeft['rmsR']<1e-6 and surgeRight['rmsR']>0 and surgeRight['rmsL']<1e-6
    assert surgeLeftMaster['rmsL']>0 and surgeLeftMaster['rmsR']<1e-6 and surgeRightMaster['rmsR']>0 and surgeRightMaster['rmsL']<1e-6
    assert render['steadyGapFrames']==render['steadyMisses']==render['errors']==0
finally:
    try: command(op='shutdown')
    except: pass
    p.wait(timeout=5)
