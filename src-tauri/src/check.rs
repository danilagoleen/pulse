// One bounded local analysis job, off the audio thread. No network or audio file.
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::Value;
use std::{io::{Read, Write, BufRead, BufReader}, process::{Command, Stdio, Child, ChildStdout}, sync::{Arc,Mutex,atomic::{AtomicBool,Ordering}}, time::{Duration,Instant}};
#[derive(Clone)]
struct AutoInput {
    id:String,cancel:Arc<AtomicBool>,reading:Arc<AtomicBool>,
    child:Arc<Mutex<Child>>,reader:Arc<Mutex<BufReader<ChildStdout>>>
}
#[derive(Default)]
pub struct CheckState(Mutex<Option<(String,Arc<AtomicBool>)>>,Mutex<Option<AutoInput>>);
impl Drop for CheckState{
    fn drop(&mut self){if let Ok(slot)=self.1.get_mut(){if let Some(a)=slot.take(){a.cancel.store(true,Ordering::Relaxed);if let Ok(mut c)=a.child.lock(){let _=c.kill();let _=c.wait();}}}}
}
fn check_host_path()->Result<std::path::PathBuf,String>{
    let exe=std::env::current_exe().map_err(|_|"CHECK executable path unavailable")?;
    let parent=exe.parent().ok_or("CHECK executable path unavailable")?;
    let bundled=parent.join("pulse-au-host");
    Ok(if bundled.is_file(){bundled}else{parent.join("pulse-au-host-aarch64-apple-darwin")})
}
#[tauri::command]
pub fn check_auto_start(state:tauri::State<'_,CheckState>,session_id:String)->Result<(),String>{
    if session_id.is_empty()||session_id.len()>80{return Err("Invalid AUTO session".into());}
    let job=state.0.lock().map_err(|_|"CHECK unavailable")?;
    let mut slot=state.1.lock().map_err(|_|"AUTO unavailable")?;
    if job.is_some()||slot.is_some(){return Err("Stop CHECK or AUTO Listen first".into());}
    let mut child=Command::new(check_host_path()?).arg("--auto-listen")
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|_|"Could not start AUTO microphone")?;
    let Some(stdout)=child.stdout.take() else{let _=child.kill();let _=child.wait();return Err("AUTO capture pipe unavailable".into());};
    *slot=Some(AutoInput{id:session_id,cancel:Arc::new(AtomicBool::new(false)),reading:Arc::new(AtomicBool::new(false)),child:Arc::new(Mutex::new(child)),reader:Arc::new(Mutex::new(BufReader::new(stdout)))});
    Ok(())
}
#[tauri::command]
pub fn check_auto_stop(state:tauri::State<'_,CheckState>,session_id:String)->Result<(),String>{
    let job=state.0.lock().map_err(|_|"CHECK unavailable")?;
    let mut slot=state.1.lock().map_err(|_|"AUTO unavailable")?;
    if let Some(a)=slot.as_ref(){
        if a.id!=session_id{return Err("AUTO session changed".into());}
        a.cancel.store(true,Ordering::Relaxed);
        if let Some((_,cancel))=job.as_ref(){cancel.store(true,Ordering::Relaxed);}
        if let Ok(mut child)=a.child.lock(){let _=child.kill();let _=child.wait();}
        *slot=None;
    }
    Ok(())
}
// Capture the user action on the shared native host clock, never on the
// timestamp of a subsequent audio packet or analysis result.
#[tauri::command]
pub fn check_auto_tap(state:tauri::State<'_,CheckState>,session_id:String)->Result<Value,String>{
    #[cfg(target_os="macos")]
    {
        extern "C" { fn mach_absolute_time()->u64; }
        let ticks=unsafe{mach_absolute_time()};
        let slot=state.1.lock().map_err(|_|"AUTO unavailable")?;
        if !slot.as_ref().is_some_and(|a|a.id==session_id&&!a.cancel.load(Ordering::Relaxed)){return Err("AUTO is off".into());}
        Ok(serde_json::json!({"hostTicks":ticks.to_string()}))
    }
    #[cfg(not(target_os="macos"))]
    {let _=(state,session_id);Err("Native tap clock unavailable".into())}
}
#[tauri::command]
pub async fn check_auto_read(state:tauri::State<'_,CheckState>,session_id:String)->Result<Value,String>{
    let a=state.1.lock().map_err(|_|"AUTO unavailable")?.as_ref()
        .filter(|a|a.id==session_id).cloned().ok_or("AUTO is off")?;
    if a.reading.swap(true,Ordering::AcqRel){return Err("AUTO read already pending".into());}
    let result=tauri::async_runtime::spawn_blocking(move||{
        let result=(||{
            if a.cancel.load(Ordering::Relaxed){return Err("AUTO stopped".into());}
            let mut reader=a.reader.lock().map_err(|_|"AUTO input unavailable")?;
            let mut header=Vec::new();
            (&mut *reader).take(4096).read_until(b'\n',&mut header).map_err(|_|"AUTO microphone read failed")?;
            if header.last()!=Some(&b'\n'){return Err("AUTO microphone unavailable or permission denied".into());}
            let timing:Value=serde_json::from_slice(&header).map_err(|_|"Invalid AUTO capture header")?;
            let frames=timing["frames"].as_u64().filter(|n|*n>=192000&&*n<=196096).ok_or("Invalid AUTO packet length")?;
            if timing["version"].as_u64()!=Some(1)||timing["sampleRate"].as_u64()!=Some(48000)||timing["sequence"].as_u64().is_none()||timing["startOffset"].as_u64().is_none(){return Err("Invalid AUTO packet metadata".into());}
            let mut pcm=vec![0u8;frames as usize*4];reader.read_exact(&mut pcm).map_err(|_|"Incomplete AUTO microphone packet")?;
            if a.cancel.load(Ordering::Relaxed){return Err("AUTO stopped".into());}
            Ok(serde_json::json!({"sampleRate":48000,"pcmBase64":STANDARD.encode(pcm),"timing":timing}))
        })();
        a.reading.store(false,Ordering::Release);result
    }).await.map_err(|_|"AUTO read interrupted")?;
    result
}

#[tauri::command]
pub fn check_cancel(state:tauri::State<'_,CheckState>, job_id:String) {
    if let Ok(g)=state.0.lock(){if let Some((id,cancel))=g.as_ref(){if *id==job_id{cancel.store(true,Ordering::Relaxed);}}}
}
// Native input-only capture; a separate sidecar never creates a playback graph.
#[tauri::command]
pub async fn check_capture(state:tauri::State<'_,CheckState>,job_id:String,seconds:f64,timed:Option<bool>)->Result<Value,String>{
    if !seconds.is_finite() || !(8.0..=24.0).contains(&seconds) || job_id.len()>80{return Err("Invalid CHECK capture request".into());}
    let path=check_host_path()?;
    let cancel=Arc::new(AtomicBool::new(false));
    {
        let mut slot=state.0.lock().map_err(|_|"CHECK unavailable")?;
        if slot.is_some()||state.1.lock().map_err(|_|"AUTO unavailable")?.is_some(){return Err("A CHECK or AUTO Listen is already running".into());}
        *slot=Some((job_id.clone(),cancel.clone()));
    }
    let result=tauri::async_runtime::spawn_blocking(move||capture_native(path,seconds,cancel,timed.unwrap_or(false))).await;
    if let Ok(mut slot)=state.0.lock(){if slot.as_ref().map(|(id,_)|id)==Some(&job_id){*slot=None;}}
    result.map_err(|_|"CHECK capture interrupted".to_string())?
}
fn capture_native(path:std::path::PathBuf,seconds:f64,cancel:Arc<AtomicBool>,timed:bool)->Result<Value,String>{
    if cancel.load(Ordering::Relaxed){return Err("CHECK cancelled".into());}
    let expected=(seconds*48000.) as usize*4;
    let mut child=Command::new(path).args([if timed{"--check-capture-timed"}else{"--check-capture"},&seconds.to_string()]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|_|"Could not start native CHECK input")?;
    let mut stdout=child.stdout.take().ok_or("CHECK capture pipe unavailable")?;
    let mut stderr=child.stderr.take().ok_or("CHECK capture diagnostics unavailable")?;
    let bound=expected as u64+if timed{4096}else{0};
    let reader=std::thread::spawn(move||{let mut data=Vec::new();(&mut stdout).take(bound+1).read_to_end(&mut data).map(|_|data)});
    let errors=std::thread::spawn(move||{let mut data=Vec::new();(&mut stderr).take(4096).read_to_end(&mut data).map(|_|data)});
    let start=Instant::now();
    let status=loop {
        if cancel.load(Ordering::Relaxed)||start.elapsed()>Duration::from_secs_f64(seconds+15.){
            let _=child.kill();let _=child.wait();let _=reader.join();let _=errors.join();
            return Err(if cancel.load(Ordering::Relaxed){"CHECK cancelled"}else{"CHECK microphone timed out"}.into());
        }
        match child.try_wait(){Ok(Some(status))=>break status,Ok(None)=>std::thread::sleep(Duration::from_millis(25)),Err(_)=>{let _=child.kill();let _=child.wait();let _=reader.join();let _=errors.join();return Err("CHECK capture process error".into());}}
    };
    let raw=reader.join().map_err(|_|"CHECK capture interrupted")?.map_err(|_|"CHECK capture failed")?;
    let err=errors.join().ok().and_then(Result::ok).unwrap_or_default();
    if !status.success(){return Err(format!("Native CHECK input: {}",String::from_utf8_lossy(&err).trim()));}
    if !timed {
        if raw.len()!=expected{return Err("Incomplete CHECK microphone capture".into());}
        return Ok(Value::String(STANDARD.encode(raw)));
    }
    timed_capture_result(&raw,expected)
}
fn timed_capture_result(raw:&[u8],expected:usize)->Result<Value,String>{
    let newline=raw.iter().take(4096).position(|b|*b==b'\n').ok_or("Invalid CHECK timestamp header")?;
    let timing:Value=serde_json::from_slice(&raw[..newline]).map_err(|_|"Invalid CHECK timestamp header")?;
    let pcm=&raw[newline+1..];
    if pcm.len()!=expected||timing["version"].as_u64()!=Some(1)||timing["sampleRate"].as_u64()!=Some(48000)||timing["frames"].as_u64()!=Some((expected/4) as u64){
        return Err("Incomplete CHECK timed capture".into());
    }
    // Untrusted/absent timing must not invalidate valid PCM advisory. Keep validity explicit.
    let mut timing=timing;
    let ticks=|name:&str|timing[name].as_str().and_then(|s|s.parse::<u64>().ok());
    let samples=|name:&str|timing[name].as_f64().filter(|v|v.is_finite());
    let valid=timing["valid"].as_bool()==Some(true)&&timing["discontinuities"].as_u64()==Some(0)
        && ticks("firstHostTicks").zip(ticks("lastHostTicks")).is_some_and(|(a,b)|a>0&&b>a)
        && samples("firstSampleTime").zip(samples("lastSampleTime")).zip(timing["lastOffset"].as_u64()).is_some_and(|((a,b),off)|off>0&&off<(expected/4) as u64&&((b-a)-off as f64).abs()<0.5)
        && timing["hostTimeNumer"].as_u64().is_some_and(|x|x>0)&&timing["hostTimeDenom"].as_u64().is_some_and(|x|x>0);
    timing["valid"]=Value::Bool(valid);
    Ok(serde_json::json!({"pcmBase64":STANDARD.encode(pcm),"sampleRate":48000,"timing":timing}))
}
#[tauri::command]
pub async fn check_analyze(state:tauri::State<'_,CheckState>, job_id:String, kind:String, sample_rate:u32, pcm_base64:String, auto_session_id:Option<String>)->Result<Value,String>{
    if !matches!(kind.as_str(),"harmony"|"bpm") || !(8000..=96000).contains(&sample_rate) || job_id.len()>80 {return Err("Invalid CHECK request".into());}
    let max=sample_rate as usize*24*4;
    if pcm_base64.len()>((max+2)/3)*4{return Err("CHECK buffer too large".into());}
    let pcm=STANDARD.decode(pcm_base64).map_err(|_|"Invalid CHECK buffer")?;
    if pcm.len()%4!=0 || pcm.len()>max || pcm.len()<sample_rate as usize*8{return Err("Invalid CHECK duration".into());}
    let python=std::env::var_os("PULSE_CHECK_PYTHON").ok_or("Local CHECK worker not configured")?;
    // Only operator-configured executable; no arbitrary executable/args from frontend.
    if !std::path::Path::new(&python).is_absolute(){return Err("CHECK worker needs an absolute configured Python path".into());}
    let cancel=Arc::new(AtomicBool::new(false));
    {
        let mut slot=state.0.lock().map_err(|_|"CHECK unavailable")?;
        if slot.is_some(){return Err("A CHECK is already running".into());}
        let auto=state.1.lock().map_err(|_|"AUTO unavailable")?;
        match (auto.as_ref(),auto_session_id.as_deref()){
            (None,None)=>(),
            (Some(a),Some(id)) if a.id==id&&!a.cancel.load(Ordering::Relaxed)=>(),
            _=>return Err("AUTO session changed; analysis refused".into()),
        }
        *slot=Some((job_id.clone(),cancel.clone()));
    }
    let result=tauri::async_runtime::spawn_blocking(move || run(python,kind,sample_rate,pcm,cancel,auto_session_id.is_some())).await;
    if let Ok(mut slot)=state.0.lock(){if slot.as_ref().map(|(id,_)|id)==Some(&job_id){*slot=None;}}
    result.map_err(|_|"CHECK worker interrupted".to_string())?
}
fn run(python:std::ffi::OsString,kind:String,sr:u32,pcm:Vec<u8>,cancel:Arc<AtomicBool>,auto:bool)->Result<Value,String>{
    if cancel.load(Ordering::Relaxed){return Err("CHECK cancelled".into());}
    let mut child=Command::new(python).args(["-c",include_str!("check_worker.py"),&kind,&sr.to_string(),if auto{"auto"}else{"manual"}])
        .env("HF_HUB_OFFLINE","1").env("HF_HUB_DISABLE_TELEMETRY","1").env("HF_HUB_DISABLE_IMPLICIT_TOKEN","1")
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|_|"Could not start local CHECK worker")?;
    let mut input=child.stdin.take().ok_or("CHECK stdin unavailable")?;
    let mut output=child.stdout.take().ok_or("CHECK stdout unavailable")?;
    let writer=std::thread::spawn(move||input.write_all(&pcm));
    let reader=std::thread::spawn(move||{let mut x=Vec::new();(&mut output).take(65537).read_to_end(&mut x).map(|_|x)});
    let started=Instant::now();
    let status=loop {
        if cancel.load(Ordering::Relaxed)||started.elapsed()>Duration::from_secs(60){
            let _=child.kill();let _=child.wait();let _=writer.join();let _=reader.join();
            return Err(if cancel.load(Ordering::Relaxed){"CHECK cancelled"}else{"CHECK timed out"}.into());
        }
        match child.try_wait(){Ok(Some(s))=>break s,Ok(None)=>std::thread::sleep(Duration::from_millis(25)),Err(_)=>{let _=child.kill();let _=child.wait();let _=writer.join();let _=reader.join();return Err("CHECK process error".into());}}
    };
    let _=writer.join();
    let raw=reader.join().map_err(|_|"CHECK output interrupted")?.map_err(|_|"CHECK output failed")?;
    if !status.success(){return Err("Local CHECK worker failed; check installed model and cache".into());}
    if raw.len()>65536{return Err("CHECK result too large".into());}
    serde_json::from_slice(&raw).map_err(|_|"Invalid CHECK result".into())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn timed_pcm_header_preserves_samples_and_rejects_clock_gaps() {
        let header=serde_json::json!({"version":1,"sampleRate":48000,"frames":4,"valid":true,
          "discontinuities":0,"lastOffset":2,"hostTimeNumer":1,"hostTimeDenom":1,
          "firstHostTicks":"9007199254740991000","lastHostTicks":"9007199254741032666",
          "firstSampleTime":0,"lastSampleTime":2});
        let packet=|h:&Value|{let mut v=serde_json::to_vec(h).unwrap();v.push(b'\n');v.extend([0u8;16]);v};
        let out=timed_capture_result(&packet(&header),16).unwrap();
        assert_eq!(out["timing"]["valid"],true);
        assert_eq!(STANDARD.decode(out["pcmBase64"].as_str().unwrap()).unwrap(),vec![0u8;16]);
        let mut gap=header.clone();gap["discontinuities"]=Value::from(1);
        assert_eq!(timed_capture_result(&packet(&gap),16).unwrap()["timing"]["valid"],false);
        let mut gap=header.clone();gap["lastSampleTime"]=Value::from(3);
        assert_eq!(timed_capture_result(&packet(&gap),16).unwrap()["timing"]["valid"],false);
        assert!(timed_capture_result(&packet(&header),20).is_err());
    }
    #[test]
    fn pre_cancel_never_spawns() {
        let cancel=Arc::new(AtomicBool::new(true));
        assert_eq!(run("/nonexistent".into(),"bpm".into(),48000,vec![],cancel,false).unwrap_err(),"CHECK cancelled");
    }
    #[test]
    fn local_worker_bpm() {
        // Optional integration test; the test is expressly ignored without a local
        // configured Python. CI must not download/install models or contact networks.
        let Some(python)=std::env::var_os("PULSE_CHECK_PYTHON") else {return;};
        let sr=48000;
        let mut pcm=Vec::with_capacity(sr as usize*8*4);
        for i in 0..sr*8 {
            let pos=i%(sr/2);let beat=i/(sr/2);let a=if beat%4==0 {1.0} else {0.35};
            let x=if pos<sr/50 {a*(1.0-pos as f32/(sr/50) as f32)*(pos as f32*0.2).sin()}else{0.0};
            pcm.extend(x.to_le_bytes());
        }
        let result=run(python,"bpm".into(),sr,pcm,Arc::new(AtomicBool::new(false)),false).unwrap();
        assert_eq!(result["kind"],"bpm");
        assert!(result["bpm"].as_array().unwrap().iter().any(|v|(v.as_f64().unwrap()-120.).abs()<2.));
    }
}
