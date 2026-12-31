// Local, same-user socket: no network listener, no external file or arbitrary command access.
use serde_json::{json,Value};
use std::{collections::HashMap,sync::{Mutex,mpsc::{self,SyncSender},atomic::{AtomicU64,Ordering}},time::Duration};
use tauri::{Emitter,Manager};
#[derive(Default)]
pub struct JamMcp(Mutex<HashMap<u64,SyncSender<Value>>>);
#[tauri::command]
pub fn jam_reply(window:tauri::WebviewWindow,state:tauri::State<'_,JamMcp>,id:u64,response:Value)->Result<(),String>{
 if window.label()!="main"{return Err("Main window only".into());}
 let sender=state.0.lock().map_err(|_|"MCP response unavailable")?.remove(&id);
 if let Some(sender)=sender{let _=sender.send(response);}
 Ok(())
}
#[cfg(unix)]
pub fn start(app:tauri::AppHandle)->Result<(),String>{
 use std::{io::{BufRead,BufReader,Write,Read},os::unix::{net::{UnixListener,UnixStream},fs::{FileTypeExt,PermissionsExt}},path::PathBuf,fs};
 let configured=std::env::var_os("PULSE_JAM_SOCKET");
 let path=if let Some(p)=configured {PathBuf::from(p)} else {app.path().app_data_dir().map_err(|e|e.to_string())?.join("jam.sock")};
 if !path.is_absolute(){return Err("Invalid MCP socket path".into());}
 let parent=path.parent().ok_or("Invalid MCP socket parent")?;
 fs::create_dir_all(parent).map_err(|e|e.to_string())?;
 if let Ok(meta)=fs::symlink_metadata(&path){
  if !meta.file_type().is_socket(){return Err("MCP socket path occupied".into());}
  if UnixStream::connect(&path).is_ok(){return Err("MCP socket already in use".into());}
  fs::remove_file(&path).map_err(|e|e.to_string())?;
 }
 let listener=UnixListener::bind(&path).map_err(|e|e.to_string())?;
 fs::set_permissions(&path,fs::Permissions::from_mode(0o600)).map_err(|e|e.to_string())?;
 std::thread::spawn(move||{
  let serial=AtomicU64::new(1);
  for incoming in listener.incoming(){
   let Ok(mut stream)=incoming else{continue};
   let _=stream.set_read_timeout(Some(Duration::from_secs(3)));let _=stream.set_write_timeout(Some(Duration::from_secs(3)));
   let result=(||->Result<Value,String>{
    let mut raw=Vec::new();(&mut BufReader::new(&stream)).take(65537).read_until(b'\n',&mut raw).map_err(|e|e.to_string())?;
    if raw.len()>65536||raw.last()!=Some(&b'\n'){return Err("MCP request too large or incomplete".into());}
    let req:Value=serde_json::from_slice(&raw).map_err(|_|"Invalid MCP request")?;
    if !matches!(req.get("op").and_then(Value::as_str),Some("state"|"load"|"play"|"stop"|"harmony"|"voices"|"voice"|"check")){return Err("Unsupported MCP operation".into());}
    let id=serial.fetch_add(1,Ordering::Relaxed);let (tx,rx)=mpsc::sync_channel(1);
    let state=app.state::<JamMcp>();state.0.lock().map_err(|_|"MCP unavailable")?.insert(id,tx);
    let emitted=app.emit_to("main","pulse-jam-request",json!({"id":id,"request":req}));
    let reply=if emitted.is_ok(){rx.recv_timeout(Duration::from_secs(12)).map_err(|_|"MCP timed out; read state before retrying".to_string())}else{Err("PULSE main window unavailable".into())};
    if let Ok(mut pending)=state.0.lock(){pending.remove(&id);}
    reply
   })();
   let response=result.unwrap_or_else(|error|json!({"ok":false,"error":error}));
   let _=writeln!(stream,"{}",response);
  }
 });
 Ok(())
}
#[cfg(not(unix))]
pub fn start(_:tauri::AppHandle)->Result<(),String>{Err("Local Jam MCP needs a Unix socket".into())}
