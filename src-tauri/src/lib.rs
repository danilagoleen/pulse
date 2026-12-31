mod surge_host;
mod project_file;
mod check;
mod jam_mcp;
use midir::{MidiOutput, MidiOutputConnection, MidiOutputPort};
#[cfg(target_os = "macos")]
use midir::os::unix::VirtualOutput;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::env;
use std::fs;
use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, Emitter};

#[derive(Serialize)]
struct SynthPluginStatus {
    surge_vst3: bool,
    surge_fx_vst3: bool,
    surge_app: bool,
    plugin_dir: String,
    found_paths: Vec<String>,
    message: String,
}

#[derive(Serialize, Clone)]
struct MidiOutputInfo {
    id: String,
    name: String,
    recommended: bool,
}

#[derive(Serialize, Clone)]
struct VstRackInfo {
    plugins: Vec<String>,
    active_index: Option<usize>,
    active_name: Option<String>,
}

#[derive(Serialize)]
struct EngramRebuildResult {
    profile_path: String,
    stats_path: String,
    profile_json: String,
    path_source: FeedbackPathSource,
    diagnostics_message: String,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum FeedbackPathSource {
    EnvOverride,
    DevCurrentDir,
    AppDataFallback,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum SpectralPathSource {
    EnvOverride,
    DevCurrentDir,
    AppDataFallback,
}

#[derive(Serialize)]
struct RuntimePathDiagnostics {
    feedback_path: String,
    path_source: FeedbackPathSource,
    script_path: String,
    script_exists: bool,
    diagnostics_message: String,
}

#[derive(Serialize)]
struct SpectralTelemetryPersistResult {
    path: String,
    path_source: SpectralPathSource,
}

#[derive(Serialize)]
struct PipelineStepResult {
    step: String,
    status_code: i32,
    ok: bool,
    stdout: String,
    stderr: String,
    report_path: Option<String>,
}

#[derive(Serialize)]
struct JepaDashboardSnapshot {
    project_root: String,
    training_manifest_stats_preview: Option<String>,
    scale_ab_offline_preview: Option<String>,
    quality_gate_preview: Option<String>,
    spectral_events_count: usize,
    last_spectral_event_preview: Option<String>,
}

struct MidiState {
    connection: Mutex<Option<MidiOutputConnection>>,
    connected_name: Mutex<Option<String>>,
}

struct VstRackState {
    plugins: Mutex<Vec<String>>,
    active_index: Mutex<Option<usize>>,
}

impl MidiState {
    fn new() -> Self {
        Self {
            connection: Mutex::new(None),
            connected_name: Mutex::new(None),
        }
    }
}

impl VstRackState {
    fn new() -> Self {
        Self {
            plugins: Mutex::new(Vec::new()),
            active_index: Mutex::new(None),
        }
    }
}

fn home_dir() -> Result<PathBuf, String> {
    env::var("HOME")
        .map(PathBuf::from)
        .map_err(|_| "HOME environment variable is not set".to_string())
}

fn resolve_feedback_events_path_with_context(
    explicit_path: Option<String>,
    current_dir: Option<PathBuf>,
    app_data_dir: Option<PathBuf>,
) -> Result<(PathBuf, FeedbackPathSource), String> {
    if let Some(explicit) = explicit_path {
        let p = PathBuf::from(explicit);
        if p.is_absolute() {
            return Ok((p, FeedbackPathSource::EnvOverride));
        }
    }

    if let Some(cwd) = current_dir {
        if cwd.join("package.json").exists() {
            return Ok((
                cwd.join("data/processed/jepa_feedback_events.jsonl"),
                FeedbackPathSource::DevCurrentDir,
            ));
        }
    }

    if let Some(app_data) = app_data_dir {
        return Ok((app_data.join("jepa_feedback_events.jsonl"), FeedbackPathSource::AppDataFallback));
    }

    Err("Unable to resolve feedback path: no dev project root and no app_data_dir".to_string())
}

fn resolve_feedback_events_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let explicit = env::var("PULSE_FEEDBACK_PATH").ok();
    let current_dir = env::current_dir().ok();
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))
        .ok();
    let (path, _) = resolve_feedback_events_path_with_context(explicit, current_dir, app_data)?;
    Ok(path)
}

fn resolve_feedback_events_path_diagnostics(app: &tauri::AppHandle) -> Result<(PathBuf, FeedbackPathSource), String> {
    let explicit = env::var("PULSE_FEEDBACK_PATH").ok();
    let current_dir = env::current_dir().ok();
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))
        .ok();
    resolve_feedback_events_path_with_context(explicit, current_dir, app_data)
}

fn format_path_diagnostics_message(source: FeedbackPathSource, feedback_path: &PathBuf, script_exists: bool) -> String {
    let source_msg = match source {
        FeedbackPathSource::EnvOverride => "source=env_override(PULSE_FEEDBACK_PATH)",
        FeedbackPathSource::DevCurrentDir => "source=dev_current_dir",
        FeedbackPathSource::AppDataFallback => "source=app_data_fallback",
    };
    let script_msg = if script_exists {
        "build_engram_profile.py found"
    } else {
        "build_engram_profile.py missing"
    };
    format!("{source_msg}; feedback_path={}; {script_msg}", feedback_path.display())
}

fn resolve_spectral_telemetry_path_with_context(
    explicit_path: Option<String>,
    current_dir: Option<PathBuf>,
    app_data_dir: Option<PathBuf>,
) -> Result<(PathBuf, SpectralPathSource), String> {
    if let Some(explicit) = explicit_path {
        let p = PathBuf::from(explicit);
        if p.is_absolute() {
            return Ok((p, SpectralPathSource::EnvOverride));
        }
    }

    if let Some(cwd) = current_dir {
        if cwd.join("package.json").exists() {
            return Ok((
                cwd.join("data/processed/pulse_spectral_telemetry.jsonl"),
                SpectralPathSource::DevCurrentDir,
            ));
        }
    }

    if let Some(app_data) = app_data_dir {
        return Ok((app_data.join("pulse_spectral_telemetry.jsonl"), SpectralPathSource::AppDataFallback));
    }

    Err("Unable to resolve spectral telemetry path: no dev project root and no app_data_dir".to_string())
}

fn resolve_spectral_telemetry_path(app: &tauri::AppHandle) -> Result<(PathBuf, SpectralPathSource), String> {
    let explicit = env::var("PULSE_SPECTRAL_TELEMETRY_PATH").ok();
    let current_dir = env::current_dir().ok();
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))
        .ok();
    resolve_spectral_telemetry_path_with_context(explicit, current_dir, app_data)
}

fn append_jsonl_line(path: &PathBuf, line: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create directory {}: {}", parent.display(), e))?;
    }

    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| format!("Failed to open file {}: {}", path.display(), e))?;
    file.write_all(line.as_bytes())
        .map_err(|e| format!("Failed to append line: {}", e))?;
    file.write_all(b"\n")
        .map_err(|e| format!("Failed to append newline: {}", e))?;
    Ok(())
}

fn read_file_preview(path: &PathBuf, max_lines: usize) -> Option<String> {
    if !path.exists() {
        return None;
    }
    let content = fs::read_to_string(path).ok()?;
    let preview = content
        .lines()
        .take(max_lines)
        .collect::<Vec<_>>()
        .join("\n");
    Some(preview)
}

fn resolve_project_root() -> Result<PathBuf, String> {
    let cwd = env::current_dir().map_err(|e| format!("Failed to read current dir: {}", e))?;
    if cwd.join("package.json").exists() && cwd.join("scripts").exists() {
        return Ok(cwd);
    }
    Err("Project root is not detected (run app from pulse project directory)".to_string())
}

fn now_ts_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn clamp(v: f64, min: f64, max: f64) -> f64 {
    if v < min {
        min
    } else if v > max {
        max
    } else {
        v
    }
}

fn implicit_signal(skip_flag: bool, play_sec: f64) -> f64 {
    if skip_flag {
        return -0.7;
    }
    if play_sec >= 90.0 {
        0.35
    } else if play_sec >= 30.0 {
        0.2
    } else if play_sec >= 10.0 {
        0.08
    } else {
        -0.08
    }
}

fn explicit_signal(value: Option<&str>) -> f64 {
    match value {
        Some("like") => 1.0,
        Some("dislike") => -1.0,
        _ => 0.0,
    }
}

fn decay(age_ms: f64, half_life_hours: f64) -> f64 {
    if half_life_hours <= 0.0 {
        return 1.0;
    }
    let half_life_ms = half_life_hours * 3600.0 * 1000.0;
    if age_ms <= 0.0 {
        return 1.0;
    }
    0.5_f64.powf(age_ms / half_life_ms)
}

fn as_i64(v: Option<&Value>, fallback: i64) -> i64 {
    v.and_then(|x| x.as_i64()).unwrap_or(fallback)
}

fn as_f64(v: Option<&Value>, fallback: f64) -> f64 {
    v.and_then(|x| x.as_f64()).unwrap_or(fallback)
}

fn as_bool(v: Option<&Value>, fallback: bool) -> bool {
    v.and_then(|x| x.as_bool()).unwrap_or(fallback)
}

fn as_string(v: Option<&Value>) -> Option<String> {
    v.and_then(|x| x.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn rebuild_engram_profile_native(events_path: &PathBuf, output_dir: &PathBuf) -> Result<(String, String, String), String> {
    let now_ts = now_ts_ms();
    let decay_half_life_hours = 72.0_f64;
    let explicit_weight = 2.5_f64;
    let implicit_weight = 1.0_f64;

    let mut scale_weights: HashMap<String, f64> = HashMap::new();
    let mut genre_weights: HashMap<String, f64> = HashMap::new();
    let mut event_count = 0_i64;
    let mut explicit_count = 0_i64;
    let mut implicit_count = 0_i64;
    let mut schema_versions: HashMap<String, i64> = HashMap::new();

    if events_path.exists() {
        let content = fs::read_to_string(events_path)
            .map_err(|e| format!("Failed to read events {}: {}", events_path.display(), e))?;
        for line in content.lines() {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            let parsed: Value = match serde_json::from_str(line) {
                Ok(v) => v,
                Err(_) => continue,
            };
            let obj = match parsed.as_object() {
                Some(o) => o,
                None => continue,
            };
            event_count += 1;

            let schema_version = as_i64(obj.get("schema_version"), 0);
            let schema_key = schema_version.to_string();
            *schema_versions.entry(schema_key).or_insert(0) += 1;

            let ts = as_i64(obj.get("ts"), now_ts);
            let age_ms = ((now_ts - ts).max(0)) as f64;
            let w_decay = decay(age_ms, decay_half_life_hours);

            let skip_flag = as_bool(obj.get("skip_flag"), false);
            let play_sec = as_f64(obj.get("play_sec"), 0.0).max(0.0);
            let imp = implicit_signal(skip_flag, play_sec) * implicit_weight;

            let explicit_feedback = as_string(obj.get("explicit_feedback"));
            let exp = explicit_signal(explicit_feedback.as_deref()) * explicit_weight;
            if matches!(explicit_feedback.as_deref(), Some("like" | "dislike" | "neutral")) {
                explicit_count += 1;
            } else {
                implicit_count += 1;
            }

            let conf = clamp(as_f64(obj.get("confidence"), 0.0), 0.0, 1.0);
            let conf_factor = 0.4 + conf * 0.6;
            let total = (imp + exp) * w_decay * conf_factor;

            let committed = as_string(obj.get("committed_scale"));
            let detected = as_string(obj.get("detected_scale"));
            if let Some(scale) = committed.or(detected) {
                *scale_weights.entry(scale).or_insert(0.0) += total;
            }

            if let Some(genre) = as_string(obj.get("genre")).map(|g| g.to_lowercase()) {
                *genre_weights.entry(genre).or_insert(0.0) += total * 0.45;
            }
        }
    }

    let mut scale_sorted = BTreeMap::new();
    for (k, v) in scale_weights {
        scale_sorted.insert(k, ((v * 1_000_000.0).round()) / 1_000_000.0);
    }
    let mut genre_sorted = BTreeMap::new();
    for (k, v) in genre_weights {
        genre_sorted.insert(k, ((v * 1_000_000.0).round()) / 1_000_000.0);
    }

    let profile_value = json!({
        "generated_at": now_ts,
        "decay_half_life_hours": decay_half_life_hours,
        "explicit_weight": explicit_weight,
        "implicit_weight": implicit_weight,
        "event_count": event_count,
        "scale_weights": scale_sorted,
        "genre_weights": genre_sorted,
    });
    let profile_json = serde_json::to_string_pretty(&profile_value)
        .map_err(|e| format!("Failed to serialize profile JSON: {}", e))?;

    fs::create_dir_all(output_dir)
        .map_err(|e| format!("Failed to create output dir {}: {}", output_dir.display(), e))?;
    let profile_path = output_dir.join("engram_preference_profile.json");
    let stats_path = output_dir.join("engram_preference_profile_stats.md");

    fs::write(&profile_path, format!("{}\n", profile_json))
        .map_err(|e| format!("Failed to write profile {}: {}", profile_path.display(), e))?;

    let mut stats = String::new();
    stats.push_str("# ENGRAM Preference Profile Stats\n\n");
    stats.push_str(&format!("total events: {}\n", event_count));
    stats.push_str(&format!("implicit count: {}\n", implicit_count));
    stats.push_str(&format!("explicit count: {}\n\n", explicit_count));
    stats.push_str("## Schema Versions\n");
    stats.push_str("schema_version | count\n");
    stats.push_str("---|---:\n");
    let mut schema_keys: Vec<_> = schema_versions.keys().cloned().collect();
    schema_keys.sort();
    for key in schema_keys {
        if let Some(count) = schema_versions.get(&key) {
            stats.push_str(&format!("{} | {}\n", key, count));
        }
    }
    stats.push_str("\n## Decay Params\n");
    stats.push_str(&format!("- decay_half_life_hours: {}\n", decay_half_life_hours));
    stats.push_str(&format!("- explicit_weight: {}\n", explicit_weight));
    stats.push_str(&format!("- implicit_weight: {}\n", implicit_weight));

    fs::write(&stats_path, stats)
        .map_err(|e| format!("Failed to write stats {}: {}", stats_path.display(), e))?;

    Ok((
        profile_path.display().to_string(),
        stats_path.display().to_string(),
        profile_json,
    ))
}

fn surge_plugin_paths() -> Result<(PathBuf, PathBuf, PathBuf), String> {
    let home = home_dir()?;
    let plugin_dir = home.join("Library/Audio/Plug-Ins/VST3");
    let surge_vst3 = plugin_dir.join("Surge XT.vst3");
    let surge_fx_vst3 = plugin_dir.join("Surge XT Effects.vst3");
    Ok((plugin_dir, surge_vst3, surge_fx_vst3))
}

fn surge_app_paths() -> Result<Vec<PathBuf>, String> {
    let home = home_dir()?;
    Ok(vec![
        PathBuf::from("/Applications/Surge XT.app"),
        home.join("Applications/Surge XT.app"),
    ])
}

fn vst_scan_dirs() -> Result<Vec<PathBuf>, String> {
    let home = home_dir()?;
    Ok(vec![
        home.join("Library/Audio/Plug-Ins/VST3"),
        PathBuf::from("/Library/Audio/Plug-Ins/VST3"),
    ])
}

fn scan_vst3_names() -> Result<Vec<String>, String> {
    let dirs = vst_scan_dirs()?;
    let mut names: Vec<String> = Vec::new();

    for dir in dirs {
        if !dir.exists() {
            continue;
        }
        let entries = fs::read_dir(&dir)
            .map_err(|e| format!("Failed to read {}: {}", dir.display(), e))?;
        for entry in entries {
            let entry = entry.map_err(|e| format!("Failed to read directory entry: {}", e))?;
            let path = entry.path();
            if path.extension().and_then(|ext| ext.to_str()) == Some("vst3") {
                if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                    let lower = stem.to_lowercase();
                    let is_effect_only = lower.contains("effect")
                        || lower.ends_with(" fx")
                        || lower.contains("utility")
                        || lower.contains("analyzer");
                    if !is_effect_only {
                        names.push(stem.to_string());
                    }
                }
            }
        }
    }

    names.sort();
    names.dedup();
    Ok(names)
}

fn build_rack_info(state: &tauri::State<VstRackState>) -> Result<VstRackInfo, String> {
    let plugins = state
        .plugins
        .lock()
        .map_err(|_| "VST rack state lock poisoned".to_string())?
        .clone();
    let active_index = *state
        .active_index
        .lock()
        .map_err(|_| "VST rack state lock poisoned".to_string())?;
    let active_name = active_index.and_then(|i| plugins.get(i).cloned());

    Ok(VstRackInfo {
        plugins,
        active_index,
        active_name,
    })
}

fn enumerate_midi_ports(midi_out: &MidiOutput) -> Result<Vec<(String, String, MidiOutputPort)>, String> {
    let ports = midi_out.ports();
    let mut result = Vec::new();

    for (idx, port) in ports.iter().enumerate() {
        let name = midi_out
            .port_name(port)
            .map_err(|e| format!("Cannot read MIDI output name: {}", e))?;
        result.push((idx.to_string(), name, port.clone()));
    }

    Ok(result)
}

fn is_recommended_output(name: &str) -> bool {
    let lower = name.to_lowercase();
    lower.contains("iac")
        || lower.contains("surge")
        || lower.contains("logic")
        || lower.contains("ableton")
        || lower.contains("reaper")
        || lower.contains("midi")
}

fn with_midi_connection<F>(state: &tauri::State<MidiState>, f: F) -> Result<(), String>
where
    F: FnOnce(&mut MidiOutputConnection) -> Result<(), String>,
{
    let mut guard = state
        .connection
        .lock()
        .map_err(|_| "MIDI state lock poisoned".to_string())?;
    let conn = guard
        .as_mut()
        .ok_or_else(|| "No MIDI output connected".to_string())?;
    f(conn)
}

#[tauri::command]
fn get_synth_status() -> Result<SynthPluginStatus, String> {
    let (plugin_dir, surge_vst3, surge_fx_vst3) = surge_plugin_paths()?;
    let app_paths = surge_app_paths()?;

    let surge_vst3_exists = surge_vst3.exists();
    let surge_fx_vst3_exists = surge_fx_vst3.exists();
    let app_path = app_paths.into_iter().find(|path| path.exists());
    let surge_app_exists = app_path.is_some();

    let mut found_paths = Vec::new();
    if surge_vst3_exists {
        found_paths.push(surge_vst3.display().to_string());
    }
    if surge_fx_vst3_exists {
        found_paths.push(surge_fx_vst3.display().to_string());
    }
    if let Some(path) = app_path {
        found_paths.push(path.display().to_string());
    }

    let message = if surge_vst3_exists || surge_fx_vst3_exists {
        if surge_app_exists {
            "Surge XT plugins and standalone app are available".to_string()
        } else {
            "Surge XT VST3 detected, standalone app is missing (host required)".to_string()
        }
    } else {
        "Surge XT VST3 not found in ~/Library/Audio/Plug-Ins/VST3".to_string()
    };

    Ok(SynthPluginStatus {
        surge_vst3: surge_vst3_exists,
        surge_fx_vst3: surge_fx_vst3_exists,
        surge_app: surge_app_exists,
        plugin_dir: plugin_dir.display().to_string(),
        found_paths,
        message,
    })
}

#[tauri::command]
fn list_midi_outputs() -> Result<Vec<MidiOutputInfo>, String> {
    let midi_out = MidiOutput::new("Pulse MIDI Probe")
        .map_err(|e| format!("Failed to initialize MIDI output: {}", e))?;
    let ports = enumerate_midi_ports(&midi_out)?;

    Ok(ports
        .iter()
        .map(|(id, name, _)| MidiOutputInfo {
            id: id.clone(),
            name: name.clone(),
            recommended: is_recommended_output(name),
        })
        .collect())
}

#[tauri::command]
fn scan_vst_rack(state: tauri::State<VstRackState>) -> Result<VstRackInfo, String> {
    let plugins = scan_vst3_names()?;
    {
        let mut guard = state
            .plugins
            .lock()
            .map_err(|_| "VST rack state lock poisoned".to_string())?;
        *guard = plugins;
    }
    {
        let plugins_guard = state
            .plugins
            .lock()
            .map_err(|_| "VST rack state lock poisoned".to_string())?;
        let mut active_guard = state
            .active_index
            .lock()
            .map_err(|_| "VST rack state lock poisoned".to_string())?;
        if plugins_guard.is_empty() {
            *active_guard = None;
        } else if active_guard.is_none() || active_guard.unwrap_or(0) >= plugins_guard.len() {
            *active_guard = Some(0);
        }
    }
    build_rack_info(&state)
}

#[tauri::command]
fn next_vst_in_rack(state: tauri::State<VstRackState>) -> Result<VstRackInfo, String> {
    let len = state
        .plugins
        .lock()
        .map_err(|_| "VST rack state lock poisoned".to_string())?
        .len();
    if len == 0 {
        return build_rack_info(&state);
    }
    let mut active = state
        .active_index
        .lock()
        .map_err(|_| "VST rack state lock poisoned".to_string())?;
    *active = Some(match *active {
        Some(i) => (i + 1) % len,
        None => 0,
    });
    drop(active);
    build_rack_info(&state)
}

#[tauri::command]
fn prev_vst_in_rack(state: tauri::State<VstRackState>) -> Result<VstRackInfo, String> {
    let len = state
        .plugins
        .lock()
        .map_err(|_| "VST rack state lock poisoned".to_string())?
        .len();
    if len == 0 {
        return build_rack_info(&state);
    }
    let mut active = state
        .active_index
        .lock()
        .map_err(|_| "VST rack state lock poisoned".to_string())?;
    *active = Some(match *active {
        Some(0) | None => len - 1,
        Some(i) => i - 1,
    });
    drop(active);
    build_rack_info(&state)
}

#[tauri::command]
fn select_vst_by_hint(state: tauri::State<VstRackState>, hint: String) -> Result<VstRackInfo, String> {
    let hint_l = hint.to_lowercase();
    let plugins = state
        .plugins
        .lock()
        .map_err(|_| "VST rack state lock poisoned".to_string())?
        .clone();
    let idx = plugins
        .iter()
        .position(|name| name.to_lowercase().contains(&hint_l));

    if let Some(i) = idx {
        let mut active = state
            .active_index
            .lock()
            .map_err(|_| "VST rack state lock poisoned".to_string())?;
        *active = Some(i);
    }
    build_rack_info(&state)
}

#[tauri::command]
fn connect_midi_output(state: tauri::State<MidiState>, output_id: String) -> Result<String, String> {
    let midi_out = MidiOutput::new("Pulse MIDI Out")
        .map_err(|e| format!("Failed to initialize MIDI output: {}", e))?;
    let ports = enumerate_midi_ports(&midi_out)?;

    let (_, port_name, port) = ports
        .into_iter()
        .find(|(id, _, _)| *id == output_id)
        .ok_or_else(|| format!("MIDI output id {} not found", output_id))?;

    let conn = midi_out
        .connect(&port, "pulse-midi-connection")
        .map_err(|e| format!("Failed to connect MIDI output {}: {}", port_name, e))?;

    {
        let mut conn_guard = state
            .connection
            .lock()
            .map_err(|_| "MIDI state lock poisoned".to_string())?;
        *conn_guard = Some(conn);
    }

    {
        let mut name_guard = state
            .connected_name
            .lock()
            .map_err(|_| "MIDI state lock poisoned".to_string())?;
        *name_guard = Some(port_name.clone());
    }

    Ok(port_name)
}

#[tauri::command]
fn disconnect_midi_output(state: tauri::State<MidiState>) -> Result<(), String> {
    {
        let mut conn_guard = state
            .connection
            .lock()
            .map_err(|_| "MIDI state lock poisoned".to_string())?;
        *conn_guard = None;
    }
    {
        let mut name_guard = state
            .connected_name
            .lock()
            .map_err(|_| "MIDI state lock poisoned".to_string())?;
        *name_guard = None;
    }
    Ok(())
}

#[tauri::command]
fn start_virtual_midi_output(state: tauri::State<MidiState>, name: Option<String>) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    {
        let midi_out = MidiOutput::new("Pulse Virtual MIDI")
            .map_err(|e| format!("Failed to initialize virtual MIDI output: {}", e))?;
        let virtual_name = name.unwrap_or_else(|| "Pulse Virtual Out".to_string());
        let conn = midi_out
            .create_virtual(&virtual_name)
            .map_err(|e| format!("Failed to create virtual MIDI output: {}", e))?;

        {
            let mut conn_guard = state
                .connection
                .lock()
                .map_err(|_| "MIDI state lock poisoned".to_string())?;
            *conn_guard = Some(conn);
        }
        {
            let mut name_guard = state
                .connected_name
                .lock()
                .map_err(|_| "MIDI state lock poisoned".to_string())?;
            *name_guard = Some(virtual_name.clone());
        }

        return Ok(virtual_name);
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = state;
        let _ = name;
        Err("Virtual MIDI output is currently implemented only for macOS".to_string())
    }
}

#[tauri::command]
fn send_midi_note_on(state: tauri::State<MidiState>, note: u8, velocity: u8) -> Result<(), String> {
    with_midi_connection(&state, |conn| {
        conn.send(&[0x90, note.min(127), velocity.max(1).min(127)])
            .map_err(|e| format!("Failed to send MIDI note on: {}", e))
    })
}

#[tauri::command]
fn send_midi_note_off(state: tauri::State<MidiState>, note: u8) -> Result<(), String> {
    with_midi_connection(&state, |conn| {
        conn.send(&[0x80, note.min(127), 0x00])
            .map_err(|e| format!("Failed to send MIDI note off: {}", e))
    })
}

#[tauri::command]
fn send_midi_program_change(state: tauri::State<MidiState>, program: u8) -> Result<(), String> {
    with_midi_connection(&state, |conn| {
        conn.send(&[0xC0, program.min(127)])
            .map_err(|e| format!("Failed to send MIDI program change: {}", e))
    })
}

#[tauri::command]
fn send_midi_all_notes_off(state: tauri::State<MidiState>) -> Result<(), String> {
    with_midi_connection(&state, |conn| {
        conn.send(&[0xB0, 0x7B, 0x00])
            .map_err(|e| format!("Failed to send MIDI all-notes-off: {}", e))?;
        conn.send(&[0xB0, 0x78, 0x00])
            .map_err(|e| format!("Failed to send MIDI all-sound-off: {}", e))
    })
}

#[tauri::command]
fn launch_surge_xt() -> Result<String, String> {
    let app_paths = surge_app_paths()?;
    let app_path = app_paths
        .into_iter()
        .find(|path| path.exists())
        .ok_or_else(|| "Surge XT.app not found. VST3 installed, but standalone app is unavailable.".to_string())?;

    Command::new("open")
        .arg(&app_path)
        .spawn()
        .map_err(|e| format!("Failed to launch Surge XT: {}", e))?;

    Ok(format!("Launched {}", app_path.display()))
}

#[tauri::command]
fn open_plugin_folder() -> Result<String, String> {
    let (plugin_dir, _, _) = surge_plugin_paths()?;
    Command::new("open")
        .arg(&plugin_dir)
        .spawn()
        .map_err(|e| format!("Failed to open plugin folder: {}", e))?;
    Ok(plugin_dir.display().to_string())
}

// Startup diagnostics are local, numeric and limited to declared stages. No camera/audio data.
#[tauri::command]
fn append_startup_timing(app: tauri::AppHandle, kind: String, run: u64, stage: String, elapsed_ms: f64, ok: bool) -> Result<(), String> {
    let valid = match kind.as_str() {
        "camera" => ["permission", "get_user_media", "video_play", "model_init", "first_frame", "total"].contains(&stage.as_str()),
        "surge" => ["engine_switch", "host_ready", "total"].contains(&stage.as_str()),
        "warmup" => ["model_init", "first_frame", "total"].contains(&stage.as_str()),
        _ => false,
    };
    if !valid || !elapsed_ms.is_finite() || elapsed_ms < 0.0 || elapsed_ms > 3600000.0 { return Err("Invalid startup timing".into()); }
    let path=app.path().app_data_dir().map_err(|e|e.to_string())?.join("startup_timings.jsonl");
    append_jsonl_line(&path, &serde_json::json!({"kind":kind,"run":run,"stage":stage,"elapsed_ms":elapsed_ms,"ok":ok}).to_string())
}

#[tauri::command]
fn append_feedback_event(app: tauri::AppHandle, event_json: String) -> Result<String, String> {
    let events_path = resolve_feedback_events_path(&app)?;
    append_jsonl_line(&events_path, &event_json)?;
    Ok(events_path.display().to_string())
}

#[tauri::command]
fn append_spectral_telemetry(app: tauri::AppHandle, event_json: String) -> Result<SpectralTelemetryPersistResult, String> {
    let (path, source) = resolve_spectral_telemetry_path(&app)?;
    append_jsonl_line(&path, &event_json)?;
    Ok(SpectralTelemetryPersistResult {
        path: path.display().to_string(),
        path_source: source,
    })
}

#[tauri::command]
fn runtime_path_diagnostics(app: tauri::AppHandle) -> Result<RuntimePathDiagnostics, String> {
    let (feedback_path, path_source) = resolve_feedback_events_path_diagnostics(&app)?;
    let current_dir = env::current_dir().map_err(|e| format!("Failed to read current dir: {}", e))?;
    let script_path = current_dir.join("scripts/build_engram_profile.py");
    let script_exists = script_path.exists();
    let diagnostics_message = format_path_diagnostics_message(path_source, &feedback_path, script_exists);

    Ok(RuntimePathDiagnostics {
        feedback_path: feedback_path.display().to_string(),
        path_source,
        script_path: script_path.display().to_string(),
        script_exists,
        diagnostics_message,
    })
}

#[tauri::command]
fn run_pipeline_step(step: String) -> Result<PipelineStepResult, String> {
    let root = resolve_project_root()?;
    let mut command = if step == "quality_gate"
        || step == "jepa_prepare"
        || step == "jepa_verify"
        || step == "jepa_engram_build"
    {
        let mut c = Command::new("python3");
        match step.as_str() {
            "quality_gate" => {
                c.arg("scripts/run_quality_gate.py");
            }
            "jepa_prepare" => {
                c.arg("scripts/prepare_jepa_corpus.py");
            }
            "jepa_verify" => {
                c.arg("scripts/verify_jepa_artifacts.py");
            }
            "jepa_engram_build" => {
                c.arg("scripts/build_engram_profile.py");
            }
            _ => unreachable!(),
        }
        c
    } else if step == "bench_scale_ab_offline" {
        let mut c = Command::new("npm");
        c.arg("run").arg("bench:scale:ab:offline");
        c
    } else {
        return Err(format!("Unknown pipeline step: {}", step));
    };

    let output = command
        .current_dir(&root)
        .output()
        .map_err(|e| format!("Failed to execute {}: {}", step, e))?;
    let code = output.status.code().unwrap_or(-1);
    let ok = output.status.success();
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();

    let report_path = match step.as_str() {
        "quality_gate" => Some(root.join("data/processed/quality_gate_report.md").display().to_string()),
        "bench_scale_ab_offline" => Some(root.join("data/processed/scale_ab_offline_report.md").display().to_string()),
        _ => None,
    };

    Ok(PipelineStepResult {
        step,
        status_code: code,
        ok,
        stdout,
        stderr,
        report_path,
    })
}

#[tauri::command]
fn get_jepa_dashboard_snapshot(app: tauri::AppHandle) -> Result<JepaDashboardSnapshot, String> {
    let root = resolve_project_root().or_else(|_| {
        app.path()
            .app_data_dir()
            .map_err(|e| format!("Failed to resolve app data dir: {}", e))
            .and_then(|p| p.parent().map(|v| v.to_path_buf()).ok_or_else(|| "No parent dir".to_string()))
    })?;

    let training_stats = root.join("data/manifests/jepa_training_manifest_stats.md");
    let scale_ab = root.join("data/processed/scale_ab_offline_report.md");
    let quality = root.join("data/processed/quality_gate_report.md");
    let spectral = root.join("data/processed/pulse_spectral_telemetry.jsonl");

    let mut spectral_events_count = 0usize;
    let mut last_spectral_event_preview: Option<String> = None;
    if spectral.exists() {
        if let Ok(content) = fs::read_to_string(&spectral) {
            for line in content.lines() {
                if !line.trim().is_empty() {
                    spectral_events_count += 1;
                    last_spectral_event_preview = Some(line.to_string());
                }
            }
        }
    }

    Ok(JepaDashboardSnapshot {
        project_root: root.display().to_string(),
        training_manifest_stats_preview: read_file_preview(&training_stats, 24),
        scale_ab_offline_preview: read_file_preview(&scale_ab, 24),
        quality_gate_preview: read_file_preview(&quality, 24),
        spectral_events_count,
        last_spectral_event_preview,
    })
}

#[tauri::command]
fn rebuild_engram_profile(app: tauri::AppHandle) -> Result<EngramRebuildResult, String> {
    let current_dir = env::current_dir().map_err(|e| format!("Failed to read current dir: {}", e))?;
    let script_path = current_dir.join("scripts/build_engram_profile.py");
    let (events_path, path_source) = resolve_feedback_events_path_diagnostics(&app)?;
    let output_dir = events_path
        .parent()
        .ok_or_else(|| format!("Invalid feedback path: {}", events_path.display()))?
        .to_path_buf();
    fs::create_dir_all(&output_dir)
        .map_err(|e| format!("Failed to create output dir {}: {}", output_dir.display(), e))?;

    let mut diagnostics_message = format_path_diagnostics_message(path_source, &events_path, script_path.exists());
    let (profile_path_s, stats_path_s, profile_json) = if script_path.exists() {
        let profile_path = output_dir.join("engram_preference_profile.json");
        let stats_path = output_dir.join("engram_preference_profile_stats.md");
        let output = Command::new("python3")
            .arg(script_path.as_os_str())
            .arg("--input")
            .arg(events_path.as_os_str())
            .arg("--profile-output")
            .arg(profile_path.as_os_str())
            .arg("--stats-output")
            .arg(stats_path.as_os_str())
            .current_dir(&current_dir)
            .output();
        match output {
            Ok(res) if res.status.success() => {
                diagnostics_message = format!("{}; engine=python", diagnostics_message);
                let profile_json = fs::read_to_string(&profile_path)
                    .map_err(|e| format!("Failed to read rebuilt profile {}: {}", profile_path.display(), e))?;
                (
                    profile_path.display().to_string(),
                    stats_path.display().to_string(),
                    profile_json,
                )
            }
            Ok(res) => {
                let stderr = String::from_utf8_lossy(&res.stderr).trim().to_string();
                let (p, s, json) = rebuild_engram_profile_native(&events_path, &output_dir)?;
                diagnostics_message = format!(
                    "{}; engine=native_fallback; python_error={}",
                    diagnostics_message,
                    stderr
                );
                (p, s, json)
            }
            Err(err) => {
                let (p, s, json) = rebuild_engram_profile_native(&events_path, &output_dir)?;
                diagnostics_message = format!(
                    "{}; engine=native_fallback; python_exec_error={}",
                    diagnostics_message,
                    err
                );
                (p, s, json)
            }
        }
    } else {
        let (p, s, json) = rebuild_engram_profile_native(&events_path, &output_dir)?;
        diagnostics_message = format!("{}; engine=native_fallback; python_script_missing=1", diagnostics_message);
        (p, s, json)
    };

    Ok(EngramRebuildResult {
        profile_path: profile_path_s,
        stats_path: stats_path_s,
        profile_json,
        path_source,
        diagnostics_message,
    })
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

// Fit the complete performance instrument to the monitor's usable area, not its raw Retina pixels.
fn initial_content_size(work: (u32,u32), scale: f64, decoration: (u32,u32)) -> (u32,u32) {
    let margin = (12.0 * scale).round() as u32;
    let available = (work.0.saturating_sub(decoration.0 + 2*margin), work.1.saturating_sub(decoration.1 + 2*margin));
    (available.0.min((1600.0*scale).round() as u32).max(1), available.1.min((1000.0*scale).round() as u32).max(1))
}

#[tauri::command]
async fn open_mixer(app:tauri::AppHandle)->Result<(),String>{
    if let Some(w)=app.get_webview_window("mixer"){
        w.show().map_err(|e|e.to_string())?;w.set_focus().map_err(|e|e.to_string())?;return Ok(())
    }
    tauri::WebviewWindowBuilder::new(&app,"mixer",tauri::WebviewUrl::App("index.html".into()))
        .title("Pulse — Mixer").inner_size(1400.0,660.0).min_inner_size(780.0,510.0).resizable(true).build().map_err(|e|e.to_string())?;
    Ok(())
}
#[tauri::command]
async fn open_voice(app:tauri::AppHandle)->Result<(),String>{
    if let Some(w)=app.get_webview_window("voice"){w.show().map_err(|e|e.to_string())?;w.set_focus().map_err(|e|e.to_string())?;return Ok(())}
    tauri::WebviewWindowBuilder::new(&app,"voice",tauri::WebviewUrl::App("index.html".into()))
        .title("Pulse — Voice").inner_size(760.0,680.0).min_inner_size(480.0,420.0).resizable(true).build().map_err(|e|e.to_string())?;
    Ok(())
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            project_file::install_menu(app.handle())?;
            if let Err(e)=jam_mcp::start(app.handle().clone()){eprintln!("PULSE Jam MCP: {e}");}
            if let Some(window) = app.get_webview_window("main") {
                if let Some(monitor) = window.current_monitor().ok().flatten().or_else(|| window.primary_monitor().ok().flatten()) {
                    let area = monitor.work_area();
                    let outer = window.outer_size().ok();
                    let inner = window.inner_size().ok();
                    let frame = match (outer,inner) { (Some(o),Some(i)) => (o.width.saturating_sub(i.width),o.height.saturating_sub(i.height)), _ => (0,(32.0*monitor.scale_factor()) as u32) };
                    let (w,h) = initial_content_size((area.size.width,area.size.height),monitor.scale_factor(),frame);
                    let _ = window.set_size(tauri::PhysicalSize::new(w,h));
                    let x = area.position.x + area.size.width.saturating_sub(w+frame.0) as i32/2;
                    let y = area.position.y + area.size.height.saturating_sub(h+frame.1) as i32/2;
                    let _ = window.set_position(tauri::PhysicalPosition::new(x,y));
                }
                let _ = window.show();
            }
            Ok(())
        })
        .on_menu_event(project_file::menu_event)
        .on_window_event(|window,event|{
            if let tauri::WindowEvent::Destroyed=event{
                if window.label()=="mixer"{let _=window.app_handle().emit_to("main","pulse-mixer-closed",());}
                else if window.label()=="voice"{let _=window.app_handle().emit_to("main","pulse-voice-closed",());}
                else if window.label()=="main"{for label in ["mixer","voice"]{if let Some(w)=window.app_handle().get_webview_window(label){let _=w.destroy();}}}
            }
        })
        .manage(project_file::ProjectFiles::default())
        .manage(check::CheckState::default())
        .manage(jam_mcp::JamMcp::default())
        .manage(MidiState::new())
        .manage(VstRackState::new())
        .manage(surge_host::SurgeHostState::default())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            check::check_capture,check::check_analyze,check::check_cancel,check::check_auto_start,check::check_auto_stop,check::check_auto_read,check::check_auto_tap,jam_mcp::jam_reply,
            project_file::project_save,project_file::project_choose_open,project_file::project_accept_open,project_file::project_new,project_file::project_resume,project_file::project_confirm_unsaved,
            open_mixer,
            open_voice,
            greet,
            get_synth_status,
            scan_vst_rack,
            next_vst_in_rack,
            prev_vst_in_rack,
            select_vst_by_hint,
            list_midi_outputs,
            connect_midi_output,
            disconnect_midi_output,
            start_virtual_midi_output,
            send_midi_note_on,
            send_midi_note_off,
            send_midi_program_change,
            send_midi_all_notes_off,
            launch_surge_xt,
            surge_host::surge_start,
            surge_host::surge_action,
            surge_host::pulse_native_meters,
            surge_host::pulse_transport_action,
            surge_host::pulse_internal_action,
            surge_host::surge_render_pcm,
            surge_host::surge_stop,
            open_plugin_folder,
            append_feedback_event,
            append_startup_timing,
            append_spectral_telemetry,
            runtime_path_diagnostics,
            run_pipeline_step,
            get_jepa_dashboard_snapshot,
            rebuild_engram_profile
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    #[test]
    fn initial_window_fits_small_retina_and_large_displays() {
        assert_eq!(super::initial_content_size((2880,1740),2.0,(0,56)),(2832,1636));
        assert_eq!(super::initial_content_size((3840,2160),1.0,(0,30)),(1600,1000));
        assert_eq!(super::initial_content_size((1280,720),1.0,(0,30)),(1256,666));
    }

    use super::{
        append_jsonl_line, rebuild_engram_profile_native, resolve_feedback_events_path_with_context,
        resolve_spectral_telemetry_path_with_context, FeedbackPathSource, SpectralPathSource,
    };
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(prefix: &str) -> PathBuf {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!("{prefix}-{ts}"))
    }

    #[test]
    fn resolve_prefers_env_override() {
        let cwd = unique_temp_dir("pulse-cwd-env");
        let app_data = unique_temp_dir("pulse-appdata-env");
        let env_path = unique_temp_dir("pulse-env").join("events.jsonl");
        let (path, source) = resolve_feedback_events_path_with_context(
            Some(env_path.display().to_string()),
            Some(cwd),
            Some(app_data),
        )
        .expect("resolver should succeed");
        assert_eq!(path, env_path);
        assert_eq!(source, FeedbackPathSource::EnvOverride);
    }

    #[test]
    fn resolve_uses_dev_current_dir() {
        let cwd = unique_temp_dir("pulse-cwd-dev");
        fs::create_dir_all(&cwd).expect("create cwd");
        fs::write(cwd.join("package.json"), "{}\n").expect("write package json");
        let app_data = unique_temp_dir("pulse-appdata-dev");
        let (path, source) =
            resolve_feedback_events_path_with_context(None, Some(cwd.clone()), Some(app_data)).expect("resolver should succeed");
        assert_eq!(path, cwd.join("data/processed/jepa_feedback_events.jsonl"));
        assert_eq!(source, FeedbackPathSource::DevCurrentDir);
        fs::remove_dir_all(&cwd).ok();
    }

    #[test]
    fn resolve_falls_back_to_app_data() {
        let cwd = unique_temp_dir("pulse-cwd-packaged");
        fs::create_dir_all(&cwd).expect("create cwd");
        let app_data = unique_temp_dir("pulse-appdata-packaged");
        let (path, source) =
            resolve_feedback_events_path_with_context(None, Some(cwd.clone()), Some(app_data.clone())).expect("resolver should succeed");
        assert_eq!(path, app_data.join("jepa_feedback_events.jsonl"));
        assert_eq!(source, FeedbackPathSource::AppDataFallback);
        fs::remove_dir_all(&cwd).ok();
    }

    #[test]
    fn native_rebuild_creates_profile_and_stats() {
        let tmp = unique_temp_dir("pulse-native-rebuild");
        fs::create_dir_all(&tmp).expect("create tmp");
        let events = tmp.join("events.jsonl");
        fs::write(
            &events,
            r#"{"user_id":"u1","session_id":"s1","ts":1735689600000,"detected_scale":"Dorian","committed_scale":"Dorian","genre":"Jazz","bpm":120,"confidence":0.8,"play_sec":120,"skip_flag":false,"explicit_feedback":"like"}
{"user_id":"u1","session_id":"s1","ts":1735689600000,"detected_scale":"Phrygian","committed_scale":"Phrygian","genre":"Rock","bpm":120,"confidence":0.7,"play_sec":1,"skip_flag":true,"explicit_feedback":"dislike"}
"#,
        )
        .expect("write events");

        let out_dir = tmp.join("out");
        let (profile_path, stats_path, profile_json) =
            rebuild_engram_profile_native(&events, &out_dir).expect("native rebuild");
        assert!(PathBuf::from(&profile_path).exists());
        assert!(PathBuf::from(&stats_path).exists());
        assert!(profile_json.contains("\"event_count\": 2"));
        assert!(profile_json.contains("Dorian"));
        assert!(profile_json.contains("Phrygian"));

        fs::remove_dir_all(&tmp).ok();
    }

    #[test]
    fn resolve_spectral_prefers_env_override() {
        let cwd = unique_temp_dir("pulse-spec-cwd-env");
        let app_data = unique_temp_dir("pulse-spec-appdata-env");
        let env_path = unique_temp_dir("pulse-spec-env").join("spectral.jsonl");
        let (path, source) = resolve_spectral_telemetry_path_with_context(
            Some(env_path.display().to_string()),
            Some(cwd),
            Some(app_data),
        )
        .expect("resolver should succeed");
        assert_eq!(path, env_path);
        assert_eq!(source, SpectralPathSource::EnvOverride);
    }

    #[test]
    fn append_jsonl_line_writes_newline() {
        let tmp = unique_temp_dir("pulse-append-jsonl");
        fs::create_dir_all(&tmp).expect("create temp dir");
        let path = tmp.join("telemetry.jsonl");
        append_jsonl_line(&path, "{\"a\":1}").expect("append first");
        append_jsonl_line(&path, "{\"a\":2}").expect("append second");
        let content = fs::read_to_string(&path).expect("read file");
        assert_eq!(content.lines().count(), 2);
        assert!(content.contains("{\"a\":1}"));
        assert!(content.contains("{\"a\":2}"));
        fs::remove_dir_all(tmp).ok();
    }
}
