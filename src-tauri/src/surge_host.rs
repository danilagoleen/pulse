use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::collections::HashMap;
use std::time::{Duration,Instant};
type MeterCache=Arc<Mutex<Option<(Instant,Value)>>>;

#[derive(Default)]
pub struct SurgeHostState { hosts: Mutex<HashMap<u32, Arc<Mutex<Host>>>>, startup:Mutex<()>, shared:Mutex<Option<Arc<Mutex<Host>>>>, meters:MeterCache, assigned_meters:Mutex<Option<MeterCache>>, layout:Mutex<Option<Value>> }
// Independent native slot addresses; exactly twelve bounded slots.
const MAX_TRACKS:u32=12;
struct Host { child: Child, input: ChildStdin, responses: mpsc::Receiver<Value> }

impl Drop for Host {
    fn drop(&mut self) {
        let _ = self.input.write_all(b"{\"op\":\"shutdown\"}\n");
        let _ = self.input.flush();
        // EOF/parent death also shuts down the sidecar; a bounded explicit shutdown is preferred.
        for _ in 0..10 {
            if matches!(self.child.try_wait(), Ok(Some(_))) { return; }
            std::thread::sleep(Duration::from_millis(10));
        }
        let _=self.child.kill(); let _=self.child.wait();
    }
}
// Recovery is a startup transaction only. Never rebuild a playing graph.
fn startup_candidates<T>(mut launch:impl FnMut(bool)->Result<T,String>)->Result<(T,bool),String>{
    let mut failures=Vec::new();
    for live in [true,true,false] {
        match launch(live){Ok(value)=>return Ok((value,!live)),Err(error)=>failures.push(error)}
    }
    Err(format!("Audio graph startup failed (live retry and normal fallback): {}",failures.join("; ")))
}
impl Host {
    #[cfg(target_os="macos")]
    fn spawn(pcm:bool,sample_rate:u32,meters:MeterCache,layout:Option<&Value>) -> Result<(Self, Value),String> {
        if layout.is_none(){return Self::spawn_attempt(pcm,sample_rate,meters,layout,false,25)}
        let mut attempt=0;
        let ((host,mut ready),fallback)=startup_candidates(|live|{
            if attempt>0{std::thread::sleep(Duration::from_millis(350));if let Ok(mut m)=meters.lock(){*m=None;}}
            attempt+=1;
            let result=Self::spawn_attempt(pcm,sample_rate,meters.clone(),layout,live,if live {12}else{25});
            if let Err(ref e)=result{eprintln!("Pulse audio startup attempt {attempt} (live voices={live}): {e}");}
            result
        })?;
        if fallback{ready["startupFallback"]=json!(true);}
        Ok((host,ready))
    }
    #[cfg(target_os="macos")]
    fn spawn_attempt(pcm:bool,sample_rate:u32,meters:MeterCache,layout:Option<&Value>,live:bool,timeout_secs:u64) -> Result<(Self, Value),String> {
        let exe=std::env::current_exe().map_err(|e|e.to_string())?;
        let sidecar=exe.parent().ok_or("Pulse executable path unavailable")?.join("pulse-au-host");
        if !sidecar.is_file(){return Err("Pulse AU host is not bundled".into())}
        let mut command=Command::new(sidecar);if let Some(layout)=layout {command.arg(format!("--layout-json={}",layout));if live{command.arg("--live-voices");}}if pcm{command.args(["--pcm".to_string(),format!("--sample-rate={}",sample_rate)]);}
        let mut child=command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e|e.to_string())?;
        let input=child.stdin.take().ok_or("No host stdin")?;
        let output=child.stdout.take().ok_or("No host stdout")?;
        let recent=Arc::new(Mutex::new(std::collections::VecDeque::<String>::new()));
        if let Some(stderr)=child.stderr.take(){let recent=recent.clone();std::thread::spawn(move||{for line in BufReader::new(stderr).lines().map_while(Result::ok){if let Ok(mut log)=recent.lock(){if log.len()==8{log.pop_front();}log.push_back(line.chars().take(400).collect());}}});}
        let (tx,responses)=mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(output).lines().map_while(Result::ok) {
                if let Some(s)=line.strip_prefix("PULSE_METERS ") {
                    if let Ok(v)=serde_json::from_str::<Value>(s) {if let Ok(mut latest)=meters.lock(){*latest=Some((Instant::now(),v));}}
                } else if let Some(s)=line.strip_prefix("PULSE_AU ") {
                    if let Ok(v)=serde_json::from_str::<Value>(s) {if tx.send(v).is_err(){break}}
                }
            }
        });
        let mut host=Self{child,input,responses};
        let ready=match host.receive(Duration::from_secs(timeout_secs)){
            Ok(v)=>v,Err(e)=>{
                let state=host.child.try_wait().ok().flatten().map(|x|x.to_string()).unwrap_or_else(||"no readiness reply".into());
                let stderr=recent.lock().map(|l|l.iter().cloned().collect::<Vec<_>>().join(" | ")).unwrap_or_default();
                return Err(format!("Surge host readiness: {e} ({state}){}",if stderr.is_empty(){String::new()}else{format!(" — {stderr}")}));
            }
        };
        if ready.get("ready").and_then(Value::as_bool)!=Some(true){return Err("Surge did not report ready".into())}
        Ok((host,ready))
    }
    #[cfg(not(target_os="macos"))]
    fn spawn(_pcm:bool,_sample_rate:u32,_meters:MeterCache,_layout:Option<&Value>) -> Result<(Self, Value),String> { Err("Surge Audio Unit requires macOS; use internal or external MIDI".into()) }
    fn receive(&self,timeout:Duration)->Result<Value,String>{
        let v=self.responses.recv_timeout(timeout).map_err(|_|"Surge host stopped or timed out".to_string())?;
        if v.get("ok").and_then(Value::as_bool)==Some(true){Ok(v)}
        else {Err(v.get("error").and_then(Value::as_str).unwrap_or("Surge host error").to_string())}
    }
    fn send(&mut self,command:Value)->Result<Value,String>{
        let mut data=serde_json::to_vec(&command).map_err(|e|e.to_string())?;data.push(b'\n');
        self.input.write_all(&data).and_then(|_|self.input.flush()).map_err(|e|e.to_string())?;
        let timeout=match command.get("op").and_then(Value::as_str){Some("start")=>15,Some("voice_prepare")=>25,_=>5};
        let result=self.receive(Duration::from_secs(timeout));
        if result.as_ref().err().is_some_and(|e|e=="Surge host stopped or timed out"){let _=self.child.kill();let _=self.child.wait();}
        result.map_err(|e|format!("Surge {:?}: {}",command.get("op"),e))
    }
}
impl SurgeHostState {
    // Snapshot only: no command-queue lock, host IO, or waiting for an AU.
    fn latest_meter(&self)->Option<Value>{
        let active=self.assigned_meters.lock().ok()?.clone().unwrap_or_else(||self.meters.clone());
        let latest=active.lock().ok()?;
        latest.as_ref().filter(|(t,_)|t.elapsed()<Duration::from_millis(500)).map(|(_,v)|v.clone())
    }
    // Validate the entire proposed graph before spawning anything. The old
    // host remains the sole active graph until the candidate reports ready.
    fn validate_layout(layout:&Value)->Result<Vec<u32>,String>{
        let lanes=layout.as_array().ok_or("Layout must be a track array")?;
        if lanes.len()!=MAX_TRACKS as usize{return Err("Layout must contain exactly twelve tracks".into())}
        let mut surge=Vec::new();
        for (id,lane) in lanes.iter().enumerate(){
            match lane.get("engine").and_then(Value::as_str){
                Some("surge")=>{surge.push(id as u32);if lane.get("preset").and_then(Value::as_u64).is_none_or(|v|v>4095){return Err("Invalid Surge preset".into())}},
                Some("dexed")=>{surge.push(id as u32);if lane.get("preset").and_then(Value::as_u64).is_none_or(|v|v>31){return Err("Invalid Dexed preset".into())}},
                Some("internal")=>{if lane.get("preset").and_then(Value::as_u64).is_none_or(|v|v>127){return Err("Invalid Internal preset".into())}},
                _=>return Err("Unsupported native engine".into())
            }
            if let Some(patch)=lane.get("patch"){
                let patch=patch.as_object().ok_or("Invalid tone parameters")?;
                if lane.get("engine").and_then(Value::as_str)==Some("dexed") && patch.keys().any(|k|!["cutoff","resonance","gain"].contains(&k.as_str())){return Err("Unsupported Dexed parameter".into())}
                let factory=lane.get("engine").and_then(Value::as_str)==Some("surge")&&lane.get("preset").and_then(Value::as_u64).is_some_and(|i|i>=5);
                if patch.iter().any(|(k,v)|{
                    let upper=if factory&&k=="gain"{1.2}else{1.0};
                    !["attack","decay","sustain","release","cutoff","resonance","gain"].contains(&k.as_str())||v.as_f64().is_none_or(|x|!x.is_finite()||!(0.0..=upper).contains(&x))
                }){return Err("Invalid tone parameter".into())}
            }
        }
        Ok(surge)
    }
    fn configure(&self, layout:Value)->Result<Value,String>{
        let surge=Self::validate_layout(&layout)?;
        let _guard=self.startup.lock().map_err(|_|"Native layout lock poisoned")?;
        let mut shared=self.shared.lock().map_err(|_|"Native host lock poisoned")?;
        let mut current=self.layout.lock().map_err(|_|"Native layout state poisoned")?;
        if let Some(old)=shared.as_ref(){
            let mut old=old.lock().map_err(|_|"Native host poisoned")?;
            if old.child.try_wait().map_err(|e|e.to_string())?.is_none(){
                if current.as_ref()==Some(&layout){return old.send(json!({"op":"layout_ready"}))}
                let status=old.send(json!({"op":"transport_idle"}))?;
                if status.get("idle").and_then(Value::as_bool)!=Some(true){return Err("Stop playback and recording before changing engines".into())}
            }
        }
        let next_meters:MeterCache=Arc::new(Mutex::new(None));
        let (candidate,ready)=Host::spawn(false,48000,next_meters.clone(),Some(&layout))?;
        let expected:Vec<Value>=layout.as_array().unwrap().iter().map(|l|l["engine"].clone()).collect();
        let expected_presets:Vec<Value>=layout.as_array().unwrap().iter().map(|l|l["preset"].clone()).collect();
        if ready.get("layout").and_then(Value::as_array)!=Some(&expected)||ready.get("lanePresets").and_then(Value::as_array)!=Some(&expected_presets){return Err("Native host reported wrong engine/preset layout".into())}
        if expected.iter().any(|v|v=="dexed") && ready.get("pluginCatalogs").and_then(|v|v.get("dexed")).and_then(|v|v.get("presets")).and_then(Value::as_array).is_none_or(|p|p.len()!=32){return Err("Native host reported invalid Dexed presets".into())}
        if !surge.is_empty() && ready.get("presets").and_then(Value::as_array).is_none_or(|p|p.len()<5 || p.len()>4096){return Err("Native host reported invalid Surge presets".into())}
        // A document may pin the stable factory voice identity. Do not swap
        // the graph if the installed catalog resolves that index differently.
        for (i,lane) in layout.as_array().unwrap().iter().enumerate(){if let Some(id)=lane.get("voiceId").and_then(Value::as_str){
            let preset=lane["preset"].as_u64().unwrap_or(0);
            let matches=match lane["engine"].as_str(){
                Some("surge")=>(preset<5&&id==format!("pulse-surge:{preset}"))||ready["pluginCatalogs"]["surge"]["catalog"].as_array().is_some_and(|a|a.iter().any(|v|v["index"].as_u64()==Some(preset)&&v["id"].as_str()==Some(id))),
                Some("dexed")=>id==format!("dexed:{preset}"),Some("internal")=>id==format!("internal:{preset}"),_=>false};
            if !matches{return Err(format!("Saved voice on track {} is unavailable in the installed library",i+1))}
        }}
        let next=Arc::new(Mutex::new(candidate));
        let mut hosts=self.hosts.lock().map_err(|_|"Native host state poisoned")?;
        let mut active_meters=self.assigned_meters.lock().map_err(|_|"Native meter state poisoned")?;
        // All lanes in the candidate are initially muted. Drop old handles
        // only after the complete replacement has been validated.
        hosts.clear();for id in surge {hosts.insert(id,next.clone());}
        *shared=Some(next);*current=Some(layout);*active_meters=Some(next_meters);
        Ok(ready)
    }
    fn transport(&self,command:Value)->Result<Value,String>{
        let op=command.get("op").and_then(Value::as_str).ok_or("Missing transport command")?;
        if op=="configure_engines"{return self.configure(command.get("layout").cloned().ok_or("Missing layout")?)}
        let _guard=self.startup.lock().map_err(|_|"Native transport lock poisoned")?;
        if !["transport_clock","transport_stats","transport_batch_start","transport_plan","transport_stop","transport_live","voice_prepare","voice_status","voice_cancel","automation_mix","master_loud","master_loud_status"].contains(&op){return Err("Unsupported transport command".into())}
        let host=self.shared.lock().map_err(|_|"Native host lock poisoned")?.as_ref().cloned().ok_or("Native host not running")?;
        let invalidate=op=="voice_prepare";let result=host.lock().map_err(|_|"Native host poisoned")?.send(command);if invalidate&&result.is_ok(){*self.layout.lock().map_err(|_|"Native layout state poisoned")?=None;}result
    }
    fn valid(track:u32)->Result<(),String>{if track<MAX_TRACKS{Ok(())}else{Err("Track outside supported range".into())}}
    pub fn start(&self,track:u32,pcm:bool,sample_rate:u32)->Result<Value,String>{
        Self::valid(track)?;
        // Begin muted, then replace only this track once it reports ready.
        if pcm&&![44100,48000,96000].contains(&sample_rate){return Err("Unsupported PCM sample rate".into())}
        let _opening=self.startup.lock().map_err(|_|"Surge startup lock poisoned")?;
        if pcm{return Err("Native diagnostic has no PCM transport".into())}
        let mut shared=self.shared.lock().map_err(|_|"Native host lock poisoned")?;
        let host=if let Some(h)=shared.as_ref(){h.clone()}else{let (h,_)=Host::spawn(false,sample_rate,self.meters.clone(),None)?;let h=Arc::new(Mutex::new(h));*shared=Some(h.clone());h};
        let ready=host.lock().map_err(|_|"Native host poisoned")?.send(json!({"op":"start","track":track}))?;
        self.hosts.lock().map_err(|_|"Surge host state poisoned")?.insert(track,host);
        Ok(ready)
    }
    pub fn internal_command(&self,track:u32,mut command:Value)->Result<Value,String>{
       Self::valid(track)?;
       let _guard=self.startup.lock().map_err(|_|"Native command lock poisoned")?;
       let op=command.get("op").and_then(Value::as_str).ok_or("Missing Internal command")?;
       if !["internal_preset","internal_note","internal_pulse","internal_off","internal_master","internal_pan","internal_tone"].contains(&op){return Err("Unsupported Internal command".into())}
       let mut shared=self.shared.lock().map_err(|_|"Native host lock poisoned")?;
       let host=if let Some(h)=shared.as_ref(){h.clone()} else {let (h,_)=Host::spawn(false,48000,self.meters.clone(),None)?;let h=Arc::new(Mutex::new(h));*shared=Some(h.clone());h};drop(shared);
       command["track"]=json!(track);let result=host.lock().map_err(|_|"Native host poisoned")?.send(command);result
    }
    pub fn command(&self,track:u32,mut command:Value)->Result<Value,String>{
        Self::valid(track)?;
        let _guard=self.startup.lock().map_err(|_|"Native command lock poisoned")?;
        let allowed=["note","pulse","off","panic","cutoff","master","preset","parameters","pan","stats"];
        let op=command.get("op").and_then(Value::as_str).ok_or("Missing Surge command")?;
        if !allowed.contains(&op){return Err("Unsupported Surge command".into())}
        let host=self.hosts.lock().map_err(|_|"Surge host state poisoned")?.get(&track).cloned().ok_or("Surge host not running")?;
        command["track"]=json!(track);
        let result=host.lock().map_err(|_|"Surge track poisoned")?.send(command);
        if result.is_err(){
            let mut hosts=self.hosts.lock().map_err(|_|"Surge host state poisoned")?;
            if hosts.get(&track).is_some_and(|h|Arc::ptr_eq(h,&host)){hosts.remove(&track);}
        }
        result
    }
    pub fn stop(&self,track:u32)->Result<Value,String>{
        Self::valid(track)?;
        let _guard=self.startup.lock().map_err(|_|"Native command lock poisoned")?;
        let old=self.hosts.lock().map_err(|_|"Surge host state poisoned")?.remove(&track);
        if let Some(h)=old{let _=h.lock().map_err(|_| "Native host poisoned")?.send(json!({"op":"stop","track":track}));}Ok(json!({"ok":true}))
    }
}
#[tauri::command]
pub async fn pulse_transport_action(app:tauri::AppHandle,command:Value)->Result<Value,String>{
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move||app.state::<SurgeHostState>().transport(command)).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn pulse_native_meters(app:tauri::AppHandle)->Option<Value>{
    use tauri::Manager;
    app.state::<SurgeHostState>().latest_meter()
}
#[tauri::command]
pub async fn surge_start(app:tauri::AppHandle,track:Option<u32>,pcm:Option<bool>,sample_rate:Option<u32>)->Result<Value,String>{
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move||app.state::<SurgeHostState>().start(track.unwrap_or(0),pcm.unwrap_or(false),sample_rate.unwrap_or(48000))).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn surge_render_pcm(app:tauri::AppHandle,track:Option<u32>,frames:u32)->Result<tauri::ipc::Response,String>{
    use tauri::Manager;use base64::Engine;
    if frames==0||frames>1024{return Err("PCM frames must be 1..1024".into())}
    let result=tauri::async_runtime::spawn_blocking(move|| app.state::<SurgeHostState>().command(track.unwrap_or(0),json!({"op":"render_pcm","frames":frames}))).await.map_err(|e|e.to_string())??;
    let encoded=result.get("pcm").and_then(Value::as_str).ok_or("Surge PCM response missing")?;
    let bytes=base64::engine::general_purpose::STANDARD.decode(encoded).map_err(|e|e.to_string())?;
    if bytes.len()!=frames as usize*2*4{return Err("Surge PCM block size mismatch".into())}
    Ok(tauri::ipc::Response::new(bytes))
}
#[tauri::command]
pub async fn surge_action(app:tauri::AppHandle,command:Value,track:Option<u32>)->Result<Value,String>{
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move||app.state::<SurgeHostState>().command(track.unwrap_or(0),command)).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn pulse_internal_action(app:tauri::AppHandle,command:Value,track:u32)->Result<Value,String>{
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move||app.state::<SurgeHostState>().internal_command(track,command)).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn surge_stop(app:tauri::AppHandle,track:Option<u32>)->Result<Value,String>{
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move||app.state::<SurgeHostState>().stop(track.unwrap_or(0))).await.map_err(|e|e.to_string())?
}
#[cfg(test)]
mod tests{
 use super::*;
 #[test] fn startup_retries_dual_then_uses_normal_graph(){let mut calls=Vec::new();let (value,fallback)=startup_candidates(|live|{calls.push(live);if live{Err("route changed".into())}else{Ok(42)}}).unwrap();assert_eq!(calls,vec![true,true,false]);assert_eq!(value,42);assert!(fallback);let mut n=0;let (_,fallback)=startup_candidates(|_|{n+=1;if n==1{Err("temporary".into())}else{Ok(())}}).unwrap();assert_eq!(n,2);assert!(!fallback);}
 #[test] fn meters_are_independent_and_stale_reads_are_rejected(){
  let s=SurgeHostState::default();
  assert!(s.latest_meter().is_none());
  let _shared_command_lock=s.shared.lock().unwrap();
  *s.meters.lock().unwrap()=Some((Instant::now(),json!({"frames":512})));
  assert_eq!(s.latest_meter(),Some(json!({"frames":512})));
  *s.meters.lock().unwrap()=Some((Instant::now()-Duration::from_secs(1),json!({"frames":512})));
  assert!(s.latest_meter().is_none());
 }
 #[test] fn arbitrary_native_layouts_validate_and_invalid_lanes_are_rejected(){
  let mut lanes:Vec<Value>=(0..12).map(|i|json!({"engine":if [0,3,8,11].contains(&i){"surge"}else{"internal"},"preset":0})).collect();
  assert_eq!(SurgeHostState::validate_layout(&json!(lanes)).unwrap(),vec![0,3,8,11]);
  lanes[1]=json!({"engine":"dexed","preset":31,"patch":{"cutoff":0.5,"gain":0.8}});assert_eq!(SurgeHostState::validate_layout(&json!(lanes)).unwrap(),vec![0,1,3,8,11]);
  lanes[1]["preset"]=json!(32);assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
  lanes[1]["preset"]=json!(0);lanes[1]["patch"]=json!({"attack":0.2});assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
  lanes[1]["engine"]=json!("external");assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
  lanes[1]["engine"]=json!("surge");lanes[1]["preset"]=json!(4096);assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
  lanes.pop();assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
 }
 #[test] fn only_factory_gain_accepts_extended_manual_headroom(){
  let mut lanes:Vec<Value>=(0..12).map(|_|json!({"engine":"internal","preset":0})).collect();
  lanes[0]=json!({"engine":"surge","preset":5,"patch":{"gain":1.2,"cutoff":1.0}});
  assert_eq!(SurgeHostState::validate_layout(&json!(lanes)).unwrap(),vec![0]);
  lanes[0]["patch"]["gain"]=json!(1.21);assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
  lanes[0]["patch"]["gain"]=json!(1.2);lanes[0]["patch"]["cutoff"]=json!(1.1);assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
  lanes[0]["patch"]["cutoff"]=json!(1.0);lanes[0]["preset"]=json!(4);assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
  lanes[0]["engine"]=json!("dexed");lanes[0]["preset"]=json!(0);assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
  lanes[0]["engine"]=json!("internal");assert!(SurgeHostState::validate_layout(&json!(lanes)).is_err());
 }
 #[test] fn twelve_track_slots_and_strict_bounds(){
  assert!(SurgeHostState::valid(0).is_ok());
  assert!(SurgeHostState::valid(1).is_ok());
  assert!(SurgeHostState::valid(2).is_ok());
  assert!(SurgeHostState::valid(3).is_ok());
  for i in 0..12 {assert!(SurgeHostState::valid(i).is_ok());}
  assert!(SurgeHostState::valid(12).is_err());
  let s=SurgeHostState::default();
  assert!(s.stop(0).is_ok());assert!(s.stop(1).is_ok());
  assert!(s.command(12,json!({"op":"note"})).is_err());
  assert!(s.command(0,json!({"op":"unsupported"})).is_err());
 }
}
