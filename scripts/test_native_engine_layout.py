"""Isolated, silent real AU graph; never touches the user deck or audio output.
Run after other builds finish. Optional --surge-count 0/4/8/12.
"""
import argparse, json, pathlib, queue, subprocess, threading, time

parser = argparse.ArgumentParser()
parser.add_argument('--surge-count', type=int, choices=range(13), default=4)
parser.add_argument('--dexed-track', type=int, choices=range(12))
parser.add_argument('--dexed-preset',type=int,choices=range(32),default=0)
args = parser.parse_args()
order = [0, 3, 8, 11, 2, 7, 1, 10, 4, 5, 6, 9]
surge = set(order[:args.surge_count])
if args.dexed_track in surge:
    parser.error('Dexed track must not replace a selected Surge slot')
layout = [dict(engine='surge' if n in surge else 'internal',preset=n%5) for n in range(12)]
if args.dexed_track is not None:
    layout[args.dexed_track] = dict(engine='dexed',preset=args.dexed_preset)
    surge.add(args.dexed_track)
host = pathlib.Path(__file__).resolve().parents[1]/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
p = subprocess.Popen([str(host), '--silent-test', '--layout-json='+json.dumps(layout)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
responses = queue.Queue()
snapshots = []
def reader():
    for line in p.stdout:
        if line.startswith('PULSE_AU '): responses.put(json.loads(line[9:]))
        elif line.startswith('PULSE_METERS '): snapshots.append(json.loads(line[13:]))
threading.Thread(target=reader, daemon=True).start()
def command(**d):
    p.stdin.write(json.dumps(d)+'\n'); p.stdin.flush()
    result=responses.get(timeout=15)
    assert result['ok'], (d,result)
    return result
try:
    ready=responses.get(timeout=35)
    assert ready['ready'] and ready['layout']==[d['engine'] for d in layout]
    assert ready['lanePresets']==[d['preset'] for d in layout]
    assert command(op='transport_idle')['idle']
    if args.dexed_track is not None:
        info=command(op='start',track=args.dexed_track)
        assert info['plugin']=='dexed' and not info['proofOnly'] and len(info['presets'])==32 and info['voice']==args.dexed_preset
        assert ready['pluginCatalogs']['dexed']['presets']==info['presets']
        command(op='parameters',track=args.dexed_track,values={'gain':.8,'cutoff':.8,'resonance':.1})
    for i in range(12):command(op='master' if i in surge else 'internal_master',track=i,level=.06,muted=False)
    time.sleep(.4)
    before=command(op='transport_clock')['frame']
    # Generous independent test lead, deliberately measured, so this benchmark
    # separates steady rendering capacity from sequential IPC submission delay.
    at=before+96000
    for i in range(12):command(op='transport_plan',track=i,epoch=1,startFrame=at,length=16,bpm=120,events=[dict(step=0,op='hold',note=48+i,velocity=80)])
    after=command(op='transport_clock')['frame']
    assert after<at,(before,after,at,'submission missed target')
    assert not command(op='transport_idle')['idle']
    deadline=time.monotonic()+12
    while time.monotonic()<deadline:
        if command(op='transport_clock')['frame']>=at+24000:break
        time.sleep(.15)
    stats=command(op='transport_stats')['tracks']
    peaks=[max([v['tracks'][i]['peakL'] for v in snapshots if v['tracks'][i]] or [0]) for i in range(12)]
    print(json.dumps(dict(surge=args.surge_count,dexed=args.dexed_track,target=at,submissionFrame=after,first=[v['first'] for v in stats],peaks=peaks,drops=[v['dropped'] for v in stats],midiErrors=[v['midiErrors'] for v in stats],render=snapshots[-1].get('render')),indent=2),flush=True)
    assert all(x>.001 for x in peaks)
    assert all(v['first']==at and v['dropped']==v['midiErrors']==0 for v in stats)
    for i in range(12):command(op='transport_stop',track=i,epoch=1)
    deadline=time.monotonic()+3
    while time.monotonic()<deadline:
        if command(op='transport_idle')['idle']:break
        time.sleep(.05)
    else:raise AssertionError('graph never became idle')
finally:
    p.terminate();p.wait(timeout=10)
