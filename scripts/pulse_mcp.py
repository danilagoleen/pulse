#!/usr/bin/env python3
"""PULSE local MCP stdio server. No network, external services, or SDK dependencies."""
import json,os,socket,sys
SOCKET=os.environ.get("PULSE_JAM_SOCKET",os.path.expanduser("~/Library/Application Support/com.vetka.pulse.sequencetest070/jam.sock"))
TRACK={"type":"integer","minimum":1,"maximum":12}
NOTE={"type":"object","properties":{"step":{"type":"number","minimum":0},"duration":{"type":"number","minimum":0.05},"midi":{"type":"integer","minimum":0,"maximum":127},"mode":{"type":"string","enum":["normal","legato","arp"]}},"required":["step","duration","midi"],"additionalProperties":False}
def spec(name,desc,props={},required=[]):return {"name":name,"description":desc,"inputSchema":{"type":"object","properties":props,"required":required,"additionalProperties":False}}
TOOLS=[spec("pulse_state","Read tempo, harmony, live step, assigned tracks and CHECK status/results with request IDs, capture-relative rhythm and clock validity. All external rhythm/harmony/BPM candidates are advisory, not applied."),
spec("pulse_load_pattern","Create an original relative gesture loop on an assigned stopped track; MIDI notes must be in its returned playable list. No human tracks touched.",{"track":TRACK,"length":{"type":"integer","minimum":1,"maximum":256},"notes":{"type":"array","items":NOTE,"minItems":1,"maxItems":256}},["track","length","notes"]),
spec("pulse_play_track","Join the assigned track at the next native cycle boundary; don't start other tracks. Optional externalCheckRequestId explicitly requests external-beat entry; currently refused while acoustic alignment is unverified (no fallback playback).",{"track":TRACK,"externalCheckRequestId":{"type":"integer","minimum":1}},["track"]),
spec("pulse_stop_track","Stop only the assigned track.",{"track":TRACK},["track"]),
spec("pulse_track_harmony","Set only the assigned track's harmony, never global harmony.",{"track":TRACK,"camelot":{"type":"string","pattern":"^(?:[1-9]|1[0-2])[AB]$"},"scale":{"type":"string"}},["track","camelot","scale"]),
spec("pulse_list_voices","List installed voices of assigned track.",{"track":TRACK},["track"]),
spec("pulse_select_voice","Choose an existing voice on assigned track. Idle: select this track in UI, stop all playback. Live: Surge on its own playing lane only.",{"track":TRACK,"index":{"type":"integer","minimum":0,"maximum":10000}},["track","index"]),
spec("pulse_check","Start existing one-shot microphone CHECK for an explicitly assigned track; kind harmony or bpm. Returns a request ID immediately; poll pulse_state.check.status/results for the same ID. No global changes. Rhythm estimates are capture-relative/paired-advisory; device alignment is not proven.",{"track":TRACK,"kind":{"type":"string","enum":["harmony","bpm"]}},["track","kind"])]
OPS=dict(zip((t["name"] for t in TOOLS),["state","load","play","stop","harmony","voices","voice","check"]))
def call(name,args):
 if name not in OPS or not isinstance(args,dict) or "op" in args:raise ValueError("Unknown or invalid MCP tool")
 raw=json.dumps({"op":OPS[name],**args},separators=(",",":")).encode()+b"\n"
 if len(raw)>65536:raise ValueError("Request too large")
 with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as s:
  s.settimeout(15);s.connect(SOCKET);s.sendall(raw)
  response=s.makefile("rb").readline(262145)
  if not response or len(response)>262144:raise ValueError("Missing or oversized PULSE response")
 return json.loads(response)
def handle(req):
 method=req.get("method");id=req.get("id")
 if id is None:return None
 result=None
 if method=="initialize":result={"protocolVersion":"2025-03-26","capabilities":{"tools":{}},"serverInfo":{"name":"pulse-jam-local","version":"0.1.0"}}
 elif method=="ping":result={}
 elif method=="tools/list":result={"tools":TOOLS}
 elif method=="tools/call":
  try:
   p=req.get("params") or {};r=call(p.get("name"),p.get("arguments",{}));result={"content":[{"type":"text","text":json.dumps(r,ensure_ascii=False)}],"isError":not r.get("ok",False)}
  except Exception as e:result={"content":[{"type":"text","text":str(e)}],"isError":True}
 else:return {"jsonrpc":"2.0","id":id,"error":{"code":-32601,"message":"Method not found"}}
 return {"jsonrpc":"2.0","id":id,"result":result}
if __name__=="__main__":
 if len(sys.argv)>=3 and sys.argv[1]=="--call":
  try:print(json.dumps(call(sys.argv[2],json.loads(sys.argv[3]) if len(sys.argv)>3 else {}),ensure_ascii=False))
  except Exception as e:print(json.dumps({"ok":False,"error":str(e)}));sys.exit(1)
 else:
  for line in sys.stdin:
   try:
    r=handle(json.loads(line))
    if r is not None:print(json.dumps(r,ensure_ascii=False,separators=(",",":")),flush=True)
   except Exception:print('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Invalid request"}}',flush=True)
