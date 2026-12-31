"""Real shared native graph, no UI commands for 3.3 seconds. Silent hardware output."""
import subprocess, pathlib, threading, queue, json, time, math
root=pathlib.Path(__file__).resolve().parents[1]
host=root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
p=subprocess.Popen([str(host),'--silent-test'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
responses=queue.Queue(); snapshots=[]
def reader():
    for line in p.stdout:
        if line.startswith('PULSE_AU '): responses.put(json.loads(line[9:]))
        elif line.startswith('PULSE_METERS '): snapshots.append((time.monotonic(),json.loads(line[13:])))
threading.Thread(target=reader,daemon=True).start()
def command(**d):
    p.stdin.write(json.dumps(d)+'\n');p.stdin.flush()
    r=responses.get(timeout=10);assert r['ok'],(d,r);return r
def plan(key):
    return [dict(step=i,op='pulse',note=key+i,velocity=104,gateSteps=.32,intervalSteps=1) for i in range(4)]+[dict(step=4,op='off')]
def install(track,epoch,origin,key):
    return command(op='transport_plan',track=track,epoch=epoch,startFrame=origin,length=4,bpm=120,events=plan(key))
try:
    assert responses.get(timeout=30)['ready']
    command(op='start',track=5)
    command(op='master',track=5,level=.4,muted=False)
    command(op='internal_master',track=0,level=.4,muted=False)
    origin=command(op='transport_clock')['frame']+9600
    for track in (0,5):install(track,1,origin,48)
    t=time.monotonic()
    time.sleep(3.3) # Frontend/control thread sends nothing during this interval.
    mid=command(op='transport_stats')['tracks']
    peaks=[max(v['tracks'][i]['peakL'] for at,v in snapshots if at>t and v['tracks'][i]) for i in (0,5)]
    print('origin',origin,'mid',mid[0],mid[5],'actual meter peaks',peaks,flush=True)
    assert all(x>0.001 for x in peaks), 'actual audio not detected'
    for track in (0,5):
        v=mid[track]
        assert v['count']>=20 and v['first']==origin
        assert v['last']==origin+6000*(v['count']-1)
        assert v['epoch']==1 and v['dropped']==0 and v['midiErrors']==0
    assert abs(mid[0]['count']-mid[5]['count'])<=1
    for track in (0,5): install(track,2,0,53)
    time.sleep(1.1)
    changed=command(op='transport_stats')['tracks']
    assert all(changed[i]['epoch']==2 for i in (0,5))
    assert all(changed[i]['dropped']==0 and changed[i]['midiErrors']==0 for i in (0,5))
    for track in (0,5): install(track,3,0,48)
    time.sleep(.75)
    returned=command(op='transport_stats')['tracks']
    assert all(returned[i]['epoch']==3 for i in (0,5))
    for track in (0,5):command(op='transport_stop',track=track,epoch=3)
    time.sleep(.15);stopped=command(op='transport_stats')['tracks']
    time.sleep(.35);final=command(op='transport_stats')['tracks']
    assert all(final[i]['count']==stopped[i]['count'] for i in (0,5))
    # Live takeover on both actually sounding engines, with an untouched
    # reference track on the same plan and shared native timeline.
    origin2=command(op='transport_clock')['frame']+12000
    holds=[dict(step=i,op='hold',note=48+i//4,velocity=96) for i in (0,4,8,12)]
    for track in (0,5,2):
        if track==2:command(op='internal_master',track=track,level=.3,muted=False)
        command(op='transport_plan',track=track,epoch=4,startFrame=origin2,length=16,bpm=120,events=holds)
    def wait_snapshot(predicate,timeout=4):
        until=time.monotonic()+timeout
        while time.monotonic()<until:
            if snapshots and predicate(snapshots[-1][1]):return snapshots[-1][1]
            time.sleep(.025)
        raise AssertionError(('snapshot condition not satisfied',snapshots[-1][1]['transport']))
    def live(track,serial,mode,note=0,velocity=0,gate=0,interval=0):
        return command(op='transport_live',track=track,epoch=4,serial=serial,mode=mode,note=note,velocity=velocity,gateFrames=gate,intervalFrames=interval)
    def note_is(v,notes):return all(v['transport'][i]['note']==n for i,n in zip((0,5),notes))
    def audible(v):return all(v['tracks'][i]['peakL']>.001 for i in (0,5,2))
    baseline=wait_snapshot(lambda v:audible(v) and all(v['transport'][i]['epoch']==4 for i in (0,5,2)))
    for i in (0,5):live(i,1,1)
    silent=wait_snapshot(lambda v:note_is(v,(-1,-1)))
    for i in (0,5):live(i,2,2,79,96)
    audition=wait_snapshot(lambda v:note_is(v,(79,79)) and audible(v))
    time.sleep(.55)
    sustained=wait_snapshot(lambda v:note_is(v,(79,79)) and audible(v))
    assert sustained['transport'][2]['note'] in (48,49,50,51)
    # REC punch-out installs an edited phase-preserving plan, without
    # re-triggering the currently live note or restarting the reference lane.
    revised=[dict(step=0,op='hold',note=72,velocity=96)]
    at=command(op='transport_clock')['frame']+4096
    for i in (0,5):command(op='transport_plan',track=i,epoch=5,startFrame=at,length=16,bpm=120,events=revised)
    edited=wait_snapshot(lambda v:all(v['transport'][i]['epoch']==5 for i in (0,5)) and note_is(v,(79,79)) and audible(v))
    for i in (0,5):live(i,3,0)
    resume=wait_snapshot(lambda v:note_is(v,(72,72)) and v['transport'][2]['note']>=48 and audible(v))
    assert resume['transport'][2]['cycle']>=baseline['transport'][2]['cycle']
    assert max(abs(resume['transport'][i]['position']-resume['transport'][2]['position']) for i in (0,5))<.1
    for i in (0,5):live(i,4,2,80,96)
    wait_snapshot(lambda v:note_is(v,(80,80)) and audible(v))
    for i in (0,5,2):command(op='transport_stop',track=i,epoch=5 if i in (0,5) else 4)
    stopped=wait_snapshot(lambda v:all(v['transport'][i]['epoch']==0 and v['transport'][i]['note']==-1 for i in (0,5,2)))
    for i in (0,5):live(i,5,2,81,96) # late command from stopped epoch
    time.sleep(.2)
    assert note_is(snapshots[-1][1],(-1,-1))
    takeover=dict(baseline=baseline['transport'],audition=audition['transport'],sustained=sustained['transport'],resume=resume['transport'],stop=stopped['transport'],peaks=[audition['tracks'][i]['peakL'] for i in (0,5,2)])
    print('real native live ownership both engines, unchanged reference phase, return and Stop PASS',flush=True)
    # Scope change with unequal loop lengths: only two selected lanes
    # are transposed on the exact same sample while reference lane stays put.
    origin3=command(op='transport_clock')['frame']+16000
    lengths={0:5,5:9,2:16}
    def harmony_plan(i,epoch,frame,note):
        return command(op='transport_plan',track=i,epoch=epoch,startFrame=frame,length=lengths[i],bpm=120,events=[dict(step=0,op='hold',note=note,velocity=96)])
    for i in (0,5,2):harmony_plan(i,6,origin3,48 if i!=5 else 53)
    wait_snapshot(lambda v:all(v['transport'][i]['epoch']==6 for i in (0,5,2)) and note_is(v,(48,53)) and audible(v))
    def common_beat():
        frame=command(op='transport_clock')['frame'];return origin3+math.ceil((frame+24000-origin3)/24000)*24000
    at=common_beat()
    harmony_plan(0,7,at,55);harmony_plan(5,7,at,60)
    changed_scope=wait_snapshot(lambda v:note_is(v,(55,60)) and v['transport'][2]['note']==48 and v['transport'][2]['epoch']==6 and audible(v))
    stats=command(op='transport_stats')['tracks']
    assert stats[0]['epoch']==stats[5]['epoch']==7 and stats[0]['last']==stats[5]['last']==at,stats
    assert max(abs((changed_scope['transport'][i]['position']-changed_scope['transport'][2]['position']+.5)%1-.5) for i in (0,5))<.12
    back=common_beat()
    harmony_plan(0,8,back,48);harmony_plan(5,8,back,53)
    returned_scope=wait_snapshot(lambda v:note_is(v,(48,53)) and v['transport'][2]['epoch']==6 and audible(v))
    stats=command(op='transport_stats')['tracks'];assert stats[0]['epoch']==stats[5]['epoch']==8 and stats[0]['last']==stats[5]['last']==back,stats
    for i in (0,5,2):command(op='transport_stop',track=i,epoch=6 if i==2 else 8)
    wait_snapshot(lambda v:all(v['transport'][i]['epoch']==0 and v['transport'][i]['note']==-1 for i in (0,5,2)))
    print('Harmony scope A->B->A: selected native Internal and Surge switch at identical sample; unrelated lane unchanged',at,back,flush=True)
    render=snapshots[-1][1]['render']
    assert render['steadyGapFrames']==render['steadyMisses']==render['errors']==0
    result=dict(origin=origin,mid=[mid[i] for i in (0,5)],changed=[changed[i] for i in (0,5)],returned=[returned[i] for i in (0,5)],final=[final[i] for i in (0,5)],peaks=peaks,render=render,takeover=takeover,harmonyScope=dict(shiftFrame=at,returnFrame=back,untouchedEpoch=6))
    pathlib.Path('native-sample-clock-test.json').write_text(json.dumps(result,indent=2));print(json.dumps(result,indent=2),flush=True)
finally:
    try:command(op='shutdown')
    except:pass
    p.wait(timeout=5)
