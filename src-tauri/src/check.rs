// One bounded local analysis job, off the audio thread. No network or audio file.
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::Value;
use std::{io::{Read, Write}, process::{Command, Stdio}, sync::{Arc,Mutex,atomic::{AtomicBool,Ordering}}, time::{Duration,Instant}};
#[derive(Default)]
pub struct CheckState(Mutex<Option<(String,Arc<AtomicBool>)>>);

#[tauri::command]
pub fn check_cancel(state:tauri::State<'_,CheckState>, job_id:String) {
    if let Ok(g)=state.0.lock(){if let Some((id,cancel))=g.as_ref(){if *id==job_id{cancel.store(true,Ordering::Relaxed);}}}
}
// Native input-only capture; a separate sidecar never creates a playback graph.
#[tauri::command]
pub async fn check_capture(state:tauri::State<'_,CheckState>,job_id:String,seconds:f64)->Result<String,String>{
    if !seconds.is_finite() || !(8.0..=24.0).contains(&seconds) || job_id.len()>80{return Err("Invalid CHECK capture request".into());}
    let exe=std::env::current_exe().map_err(|_|"CHECK executable path unavailable")?;
    let bundled=exe.parent().ok_or("CHECK executable path unavailable")?.join("pulse-au-host");
    let path=if bundled.is_file(){bundled}else{exe.parent().ok_or("CHECK executable path unavailable")?.join("pulse-au-host-aarch64-apple-darwin")};
    let cancel=Arc::new(AtomicBool::new(false));
    {
        let mut slot=state.0.lock().map_err(|_|"CHECK unavailable")?;
        if slot.is_some(){return Err("A CHECK is already running".into());}
        *slot=Some((job_id.clone(),cancel.clone()));
    }
    let result=tauri::async_runtime::spawn_blocking(move||capture_native(path,seconds,cancel)).await;
    if let Ok(mut slot)=state.0.lock(){if slot.as_ref().map(|(id,_)|id)==Some(&job_id){*slot=None;}}
    result.map_err(|_|"CHECK capture interrupted".to_string())?
}
fn capture_native(path:std::path::PathBuf,seconds:f64,cancel:Arc<AtomicBool>)->Result<String,String>{
    if cancel.load(Ordering::Relaxed){return Err("CHECK cancelled".into());}
    let expected=(seconds*48000.) as usize*4;
    let mut child=Command::new(path).args(["--check-capture",&seconds.to_string()]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|_|"Could not start native CHECK input")?;
    let mut stdout=child.stdout.take().ok_or("CHECK capture pipe unavailable")?;
    let mut stderr=child.stderr.take().ok_or("CHECK capture diagnostics unavailable")?;
    let reader=std::thread::spawn(move||{let mut data=Vec::new();(&mut stdout).take(expected as u64+1).read_to_end(&mut data).map(|_|data)});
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
    if raw.len()!=expected{return Err("Incomplete CHECK microphone capture".into());}
    Ok(STANDARD.encode(raw))
}
#[tauri::command]
pub async fn check_analyze(state:tauri::State<'_,CheckState>, job_id:String, kind:String, sample_rate:u32, pcm_base64:String)->Result<Value,String>{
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
        *slot=Some((job_id.clone(),cancel.clone()));
    }
    let result=tauri::async_runtime::spawn_blocking(move || run(python,kind,sample_rate,pcm,cancel)).await;
    if let Ok(mut slot)=state.0.lock(){if slot.as_ref().map(|(id,_)|id)==Some(&job_id){*slot=None;}}
    result.map_err(|_|"CHECK worker interrupted".to_string())?
}
fn run(python:std::ffi::OsString,kind:String,sr:u32,pcm:Vec<u8>,cancel:Arc<AtomicBool>)->Result<Value,String>{
    if cancel.load(Ordering::Relaxed){return Err("CHECK cancelled".into());}
    let mut child=Command::new(python).args(["-c",include_str!("check_worker.py"),&kind,&sr.to_string()])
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
    fn pre_cancel_never_spawns() {
        let cancel=Arc::new(AtomicBool::new(true));
        assert_eq!(run("/nonexistent".into(),"bpm".into(),48000,vec![],cancel).unwrap_err(),"CHECK cancelled");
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
        let result=run(python,"bpm".into(),sr,pcm,Arc::new(AtomicBool::new(false))).unwrap();
        assert_eq!(result["kind"],"bpm");
        assert!(result["bpm"].as_array().unwrap().iter().any(|v|(v.as_f64().unwrap()-120.).abs()<2.));
    }
}
