"""Silent official factory Surge integration; requires immutable locally installed data.
No user deck, notes only to offline/silent host. Tests legacy IDs and new native states.
"""
import json,pathlib,queue,subprocess,threading,time
root=pathlib.Path(__file__).resolve().parents[1]
data=pathlib.Path.home()/'Library/Application Support/PULSE/SurgeXTData-1.3.4'
catalog=json.loads((data/'pulse-catalog-v1.json').read_text())
assert len(catalog)==3008 and all(e['index']==i+5 for i,e in enumerate(catalog))
paths=['patches_factory/Leads/Moogy Saw.fxp','patches_factory/Pads/Distant.fxp','patches_factory/Polysynths/Polymoog.fxp','patches_factory/Plucks/Clean.fxp','patches_factory/Basses/Bass 3.fxp']
ids=[next(e['index'] for e in catalog if e['path']==path) for path in paths]
layout=[{'engine':'surge','preset':i} for i in ids+[0]]+[{'engine':'internal','preset':1} for _ in range(6)]
host=root/'src-tauri/binaries/pulse-au-host-aarch64-apple-darwin'
p=subprocess.Popen([str(host),'--silent-test','--layout-json='+json.dumps(layout)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
responses=queue.Queue();frames=[]
def read():
 for line in p.stdout:
  if line.startswith('PULSE_AU '):responses.put(json.loads(line[9:]))
  elif line.startswith('PULSE_METERS '):frames.append(json.loads(line[13:]))
threading.Thread(target=read,daemon=True).start()
def cmd(**d):
 p.stdin.write(json.dumps(d)+'\n');p.stdin.flush();r=responses.get(timeout=20);assert r['ok'],(d,r);return r
try:
 ready=responses.get(timeout=40);assert ready.get('ready'),ready
 assert ready['lanePresets']==[e['preset'] for e in layout]
 assert len(ready['presets'])==3013
 assert ready['presets'][:5]==['Silk Lead','Ladder Bass','Slow Bloom','Glass Pluck','FM Glimmer']
 entries=ready['pluginCatalogs']['surge']['catalog']
 assert len(entries)==3013 and [x['id'] for x in entries[5:]]==[x['id'] for x in catalog]
 for i in range(5):
  assert set(ready['laneToneDefaults'][i])=={'attack','decay','sustain','release','cutoff','resonance','gain'}
  assert all(0<=v<=1 for v in ready['laneToneDefaults'][i].values())
 print('CATALOG',len(entries),'sample names',[entries[i]['name'] for i in ids],'lane defaults',ready['laneToneDefaults'][:5],flush=True)
 for i in range(12):cmd(op='master' if i<6 else 'internal_master',track=i,level=.08,muted=False)
 start=cmd(op='transport_clock')['frame']+96000
 for i in range(12):cmd(op='transport_plan',track=i,epoch=1,startFrame=start,length=32,bpm=120,events=[dict(step=0,op='hold',note=60,velocity=104)])
 assert cmd(op='transport_clock')['frame']<start
 limit=time.monotonic()+10
 while cmd(op='transport_clock')['frame']<start+72000 and time.monotonic()<limit:time.sleep(.15)
 stats=cmd(op='transport_stats')['tracks']
 peaks=[max([max(v['tracks'][i]['peakL'],v['tracks'][i]['peakR']) for v in frames if v['tracks'][i]] or [0]) for i in range(12)]
 print(json.dumps(dict(first=[v['first'] for v in stats],target=start,peaks=peaks,drops=[v['dropped'] for v in stats],midiErrors=[v['midiErrors'] for v in stats],render=frames[-1]['render'])),flush=True)
 assert all(x>0 and x<=.059 for x in peaks)
 assert all(v['first']==start and v['dropped']==v['midiErrors']==0 for v in stats)
 for i in range(12):cmd(op='transport_stop',track=i,epoch=1)
finally:
 try:cmd(op='shutdown')
 except Exception:pass
 p.wait(timeout=10)
