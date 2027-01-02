import {parseJamRequest,makeJamPattern,ownsJamTrack,grantJamTrack,canReplaceJamPattern,revokeEditedJamTrack,setJamHarmony,JamCheckSession,type JamCheckSource} from './music/JamMcp';
import {AUTO_PARAMS,GlobalAutomationTake,timelinePosition,timelineValue,type AutoParam,type MixerAutomation,type MixerTimeline} from './music/MixerAutomation';
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { invoke,isTauri } from "@tauri-apps/api/core";
import {listen,emitTo} from "@tauri-apps/api/event";
import {parseMixerCommand,type MixerCommand,type MixerSnapshot} from "./music/MixerModel";
import { DEFAULT_MASTER_OUTPUT } from "./audio/SynthEngine";
import {NativeInternalLayer,nativeInternalPreset,nativeInternalDefaults} from "./audio/NativeInternalLayer";
import {UndoHistory} from './music/UndoHistory';
import {newProject,validateProject,projectDirtyFingerprint,readSessionControls,saveSessionControls,type PulseProject} from './music/PulseProject';
import {planRelativeCycle} from './music/NativeEventPlan';
import { SurgeLayer,type HostResponse } from "./audio/SurgeLayer";
import {StereoBus,type StereoReading} from "./audio/StereoBus";
import {saveToneSettings,INTERNAL_DEFAULTS,DEXED_DEFAULTS,dexedPatch,supportsToneParameter,assignAxis,mapFx,smoothTone, type ToneSettings, type ToneValues,type ToneParameter,type ToneEngine,type AxisAssignment} from "./audio/ToneControls";
import {StartupTiming, type StartupStage} from "./vision/StartupTiming";
import { Arpeggiator, type ArpRate } from "./audio/Arpeggiator";
import {anchoredPool,resolveArpRate,type ArpSettings} from "./audio/ArpControls";
import { ExternalMidiLayer, MidiOutputInfo } from "./audio/ExternalMidiLayer";
import { AudioCheck, rhythmFreshAtClock, type OutputClock, type CheckKind, type CheckStatus } from "./audio/AudioCheck";
import {AutoListen,initialAutoListen} from "./audio/AutoListen";
import { SmartAudioEngine } from "./audio/SmartAudioEngine";
import { KeyDetector } from "./audio/KeyDetector";
import { HandTracker, GestureState } from "./vision/HandTracker";
import { getMidiScaleNotesForKeyAndScale, midiToNoteName, predictNextKey, CAMELOT_TO_SCALE, CAMELOT_TO_KEY, getNoteSemitone } from "./music/theory";
import { detectGenre } from "./music/GenreDetector";
import { ScaleInferenceWindowed } from "./music/ScaleInferenceWindowed";
import { JepaScaleResolver } from "./music/JepaScaleResolver";
import {
  DEFAULT_SCALE_COMMIT_POLICY,
  getKeyCommitRequirements,
  shouldCommitJepaTopCandidate,
} from "./music/ScaleCommitPolicy";
import { DEFAULT_BPM_LOCK_POLICY, nextLockedBpm, clampManualBpm } from "./music/BpmLockPolicy";
import {
  decideJepaRequest,
  DEFAULT_JEPA_ARBITRATION_CONFIG,
} from "./music/JepaArbitrationPolicy";
import {
  telemetryAudioLayer,
  telemetryBpmLock,
  telemetryJepa,
  telemetryKeyDetect,
  telemetryScaleCommit,
  telemetryScaleTop3,
} from "./music/PulseTelemetry";
import {
  buildBpmLockTelemetryEvent,
  buildKeyDetectTelemetryEvent,
  buildScaleTop3TelemetryEvent,
} from "./music/SpectralTelemetry";
import { PreferenceProfile, logExplicitFeedback, logImplicitFeedback } from "./music/PersonalizationFeedback";
import { buildFeedbackEvent } from "./music/feedbackEvents";
import { readPersonalizationEnabled, setPersonalizationEnabledStorage } from "./music/personalizationSettings";
import { DevPanelView } from "./views/DevPanelView";
import { PerformanceA2 } from "./views/PerformanceA2";
import {GestureLoop,type GestureSequence,SharedBeatTransport,clampLength,captureRoles,roleGesture,type LoopSnapshot} from "./music/GestureLoop";
import {initialDeck,saveDeck,readProjectHarmony,readMixerTimeline,idleSnapshot,mixTracks,isAU,type TrackData,type TrackEngine} from "./music/TrackDeck";
import {parseVoiceCommand,requiresAudioInput,type VoiceSnapshot,type VoiceCommand} from "./music/VoiceCatalog";
import {type Harmony,type HarmonyState,trackHarmony,compactHarmonyState,contextHarmony,editHarmony,applyCheckHarmony,detectedHarmony,setHarmonyScope,toggleHarmonyGroup,followGlobal,setHarmonyKeyApply,harmonySignature,nextHarmonyBoundary} from './music/HarmonyScope';
import {applyDiagnosticMixer,readDiagnosticMaster,saveDiagnosticMixer} from "./music/DiagnosticMixerSettings";
import {performanceNotes,quantizePerformanceNote, type NoteRange} from "./music/pitchRange";
import { readLiveGestureControls } from "./music/liveGestureControls";
import type { FrameSize } from "./components/HandPlayfield";
import { appendTeletypeEntryWithPolicy, TeletypeEntry, TeletypeTag } from "./utils/teletypeLog";
import { usePulseUiStore } from "./state/pulseUiStore";

const PERSONALIZATION_PROFILE_PATH = "/data/processed/engram_preference_profile.json";
const FEEDBACK_USER_ID_KEY = "pulse.user_id";
const FEEDBACK_EVENT_CONFIDENCE_DIVISOR = 12;
const ENGRAM_REBUILD_DEBOUNCE_MS = 2500;
const LEGACY_PERFORMANCE_VARIANT_STORAGE_KEY = "pulse.performance.variant.a2";

const readPreferenceProfile = async (): Promise<PreferenceProfile | null> => {
  try {
    const res = await fetch(PERSONALIZATION_PROFILE_PATH, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as PreferenceProfile;
  } catch {
    return null;
  }
};

interface EngramRebuildResult {
  profile_path: string;
  stats_path: string;
  profile_json: string;
}

interface SpectralTelemetryPersistResult {
  path: string;
}

interface PipelineStepResult {
  step: string;
  status_code: number;
  ok: boolean;
  stdout: string;
  stderr: string;
  report_path?: string | null;
}

interface JepaDashboardSnapshot {
  project_root: string;
  training_manifest_stats_preview?: string | null;
  scale_ab_offline_preview?: string | null;
  quality_gate_preview?: string | null;
  spectral_events_count: number;
  last_spectral_event_preview?: string | null;
}

const readOrCreateFeedbackUserId = (): string => {
  try {
    const existing = localStorage.getItem(FEEDBACK_USER_ID_KEY);
    if (existing && existing.length > 0) return existing;
    const created = `user-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(FEEDBACK_USER_ID_KEY, created);
    return created;
  } catch {
    return "user-local";
  }
};

const createFeedbackSessionId = (): string =>
  `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const parseCamelot = (key: string): { num: number; mode: 'A' | 'B' } | null => {
  const match = key.match(/^(\d{1,2})(A|B)$/);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  if (num < 1 || num > 12) return null;
  return { num, mode: match[2] as 'A' | 'B' };
};

const normalizeCamelotKey = (raw: string): string | null => {
  const match = raw.match(/(\d{1,2}[AB])/i);
  if (!match) return null;
  const normalized = match[1].toUpperCase();
  return parseCamelot(normalized) ? normalized : null;
};

const CAMELOT_KEYS = Object.keys(CAMELOT_TO_KEY).sort((a, b) => {
  const pa = parseCamelot(a);
  const pb = parseCamelot(b);
  if (!pa || !pb) return a.localeCompare(b);
  if (pa.num !== pb.num) return pa.num - pb.num;
  // Show major first, then minor
  if (pa.mode === pb.mode) return 0;
  return pa.mode === 'B' ? -1 : 1;
});

const mapGenreToInternalPresetIndex = (genre: string): number => {
  const g = genre.toLowerCase();
  if (g.includes('ambient') || g.includes('drone')) return 2; // Korg Pad
  if (g.includes('techno') || g.includes('dnb') || g.includes('hardcore')) return 3; // Berlin Sequence
  if (g.includes('metal') || g.includes('rock')) return 1; // Moog Bass
  if (g.includes('jazz') || g.includes('fusion')) return 4; // Digital FM-ish
  if (g.includes('avant') || g.includes('experimental')) return 5; // Dark Drone
  return 0; // Theremin Classic
};

const isGenericFallbackScale = (name: string): boolean => {
  const n = name.toLowerCase();
  return n.includes("spanish") || n.includes("chromatic") || n.includes("ionian") || n.includes("major");
};

type TrackVoiceRuntime={synth:NativeInternalLayer;surge:SurgeLayer;arp:Arpeggiator;liveTone:ToneValues;mode:'normal'|'legato'|'arpeggio';fxAt:number;hold:boolean;note:number|null;mixKey?:string;starting?:Promise<void>;retryAt?:number;retries?:number};
function App() {
  interface SynthPluginStatus {
    surge_vst3: boolean;
    surge_fx_vst3: boolean;
    surge_app: boolean;
    plugin_dir: string;
    found_paths: string[];
    message: string;
  }
  interface VstRackInfo {
    plugins: string[];
    active_index: number | null;
    active_name: string | null;
  }

  const [resumeControls]=useState(readSessionControls);
  const [projectName,setProjectName]=useState<string|null>(null);
  const [projectBaseline,setProjectBaseline]=useState<string|null>(null);
  const projectBaseRef=useRef<string|null>(null),projectBusyRef=useRef(false),projectActionRef=useRef<(op:string)=>void>(()=>{}),projectResumed=useRef(false);
  const history=useRef(new UndoHistory()),historySuppressed=useRef(false);
  const historyCapture=useRef<()=>PulseProject>(()=>{throw Error('History not ready')});
  const historyBefore=()=>historySuppressed.current?null:historyCapture.current();
  const historyAfter=(before:PulseProject|null,label:string,key?:string)=>{if(before&&!historySuppressed.current)history.current.record(label,before,historyCapture.current(),key);};
  const [deck,setDeck]=useState(()=>applyDiagnosticMixer(initialDeck()));
  const deckRef=useRef(deck);
  const [harmony,setHarmony]=useState(()=>compactHarmonyState(readProjectHarmony()));
  const harmonyRef=useRef(harmony);
  const [,publishHarmonyPhase]=useState(0);
  const [activeTrack,setActiveTrack]=useState(0);
  const [mixerHover,setMixerHover]=useState(-1);
  const mixerConnected=useRef(false);
  const voiceConnected=useRef(false);
  const [,publishVoicePending]=useState(0);
  const voicePending=useRef(new Map<number,{index:number;serial:number;preparing:boolean}>());
  const voiceSerial=useRef(0);
  const voicePolling=useRef(false);
  const voiceBridge=useRef<{key:()=>string;snapshot:()=>VoiceSnapshot;dispatch:(c:VoiceCommand)=>void}|null>(null);
  const mixerBridge=useRef<{snapshot:()=>MixerSnapshot;dispatch:(c:MixerCommand)=>void}|null>(null);
  const activeTrackRef=useRef(0);
  const jamGrants=useRef(new Map<number,GestureSequence|null>());
  const [,refreshJamGrants]=useState(0);
  const jamBridge=useRef<((request:unknown)=>Promise<unknown>)|null>(null);

  const voicesRef=useRef<TrackVoiceRuntime[]>([]);
  const stereoBusRef=useRef<StereoBus|null>(null);
  const nativeMeter=useRef<{clockFrame?:number;transport?:{position:number;cycle:number;length:number;epoch:number;note:number;bpm?:number}[];tracks:(StereoReading|null)[];master:StereoReading|null;render:{steadyGapFrames:number;steadyMisses:number;errors:number;frames:number;gapFrames:number;misses:number;maxRenderMs:number}}|null>(null);
  const loopsRef=useRef<GestureLoop[]>([]);
  const nativePlaying=useRef(new Map<number,{epoch:number;firstEpoch:number;signature:string;pattern:GestureSequence;busy:boolean;harmonySignature:string;audibleHarmony:Harmony;sentHarmonies:Map<number,Harmony>;pendingHarmony?:{epoch:number;harmony:Harmony}}>()) ;
  const nativeEpoch=useRef(0);
  const recordSeed=useRef(new Map<number,GestureSequence>());
  const pendingPunch=useRef(new Map<number,number|null>());
  const recordPreparing=useRef(false);
  const liveSerial=useRef(0);
  const liveTakeover=useRef(new Map<number,{misses:number;last:string}>());
  const [liveTrack,setLiveTrack]=useState<number|null>(null);
  const nativeStarting=useRef(false);
  const deckPlayPreparing=useRef(false);
  const nativeStartingLanes=useRef(new Set<number>());
  const nativeStartGeneration=useRef(0);
  const nativeSessionOrigin=useRef<number|null>(null);
  const [countIn,setCountIn]=useState(false),countInRef=useRef(false);
  const [countInBeat,setCountInBeat]=useState<number|null>(null),countInTarget=useRef<{start:number;frames:number}|null>(null);
  const toggleCountIn=()=>{if(nativeStarting.current||nativePlaying.current.size)return;countInRef.current=!countInRef.current;setCountIn(countInRef.current);};
  const clearCountIn=()=>{countInTarget.current=null;setCountInBeat(null);};

  const nativeTempo=useRef<{frame:number;step:number;bpm:number;pendingUntil:number}|null>(null);
  const nativeTempoBusy=useRef(false);
  const nativeHarmonyBusy=useRef(false);
  const sharedRef=useRef<SharedBeatTransport|null>(null);
  const [loopSnapshots,setLoopSnapshots]=useState<LoopSnapshot[]>(()=>deck.map(d=>idleSnapshot(d,deck[0].sequence?.length??16)));
  const loopState=loopSnapshots[activeTrack];
  const [trackNotes,setTrackNotes]=useState<(number|null)[]>(()=>deck.map(()=>null));
  const physicalGestureRef=useRef<GestureState>({leftHand:null,rightHand:null});
  const [trackError,setTrackError]=useState<string|null>(null);
  const loopRef=useRef<GestureLoop|null>(null);
  const [toneSettings,setToneSettings]=useState(()=>deck[0].tone);
  const toneSettingsRef=useRef(toneSettings);
  const [toneOpen,setToneOpen]=useState(false);
  const toneOpenRef=useRef(false);
  const [liveTone,setLiveTone]=useState<ToneValues>(INTERNAL_DEFAULTS);
  const liveToneRef=useRef<ToneValues>(INTERNAL_DEFAULTS);
  const fxTimeRef=useRef(0);
  const previewUntilRef=useRef(0);
  const [isReady, setIsReady] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [cameraStartup, setCameraStartup] = useState<string|null>(null);
  const cameraStartingRef = useRef(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [_isListening, setIsListening] = useState(false);
  const [isSmartAudioActive, setIsSmartAudioActive] = useState(false);
  const [checkStatus,setCheckStatus]=useState<CheckStatus>({phase:'idle'});
  const [checkHarmony,setCheckHarmony]=useState<import('./audio/AudioCheck').CheckResult|null>(null);
  const [checkBpm,setCheckBpm]=useState<number[]>([]);
  const [checkSource,setCheckSource]=useState<JamCheckSource|undefined>();
  const jamCheck=useRef(new JamCheckSession());
  const continuousInputStarting=useRef(false);
  const checkRef=useRef<AudioCheck|null>(null);
  const [autoSnapshot,setAutoSnapshot]=useState(initialAutoListen);
  const autoListen=useRef<AutoListen|null>(null);
  useEffect(()=>{const listener=new AutoListen(setAutoSnapshot);autoListen.current=listener;return()=>{autoListen.current=null;void listener.stop().catch(()=>{});};},[]);
  const toggleAutoListen=()=>{
    const listener=autoListen.current;if(!listener)return;
    if(listener.active){void listener.stop().catch(error=>setTrackError('AUTO stop: '+String(error)));return;}
    if(!isReady||jamCheck.current.busy||isSmartAudioActive||continuousInputStarting.current){setTrackError('Stop CHECK or continuous input before AUTO Listen.');return;}
    setTrackError(null);void listener.start();
  };
  const autoActive=autoSnapshot.enabled;

  const cancelRevokedCheck=()=>{
    const actor=jamCheck.current.source;
    if(jamCheck.current.busy&&actor?.source==='mcp'&&actor.track!==undefined&&!ownsJamTrack(jamGrants.current,actor.track-1,deckRef.current[actor.track-1]?.sequence??null)){
      checkRef.current?.cancel();return true;
    }
    return false;
  };
  const onCheckStatus=(status:CheckStatus)=>{
    if(status.phase!=='idle'&&cancelRevokedCheck())return;
    if(!jamCheck.current.update(status))return;
    setCheckStatus(status);
    if(status.phase==='result'&&status.result){
      if(status.result.kind==='harmony')setCheckHarmony(status.result);
      setCheckBpm(status.result.bpm);
    }
  };
  useEffect(()=>{const check=new AudioCheck(onCheckStatus);checkRef.current=check;return()=>{check.cancel();checkRef.current=null;};},[]);
  useEffect(()=>{cancelRevokedCheck();},[deck]);
  const startCheck=(kind:CheckKind,source:JamCheckSource={source:'manual'})=>{
    if(isSmartAudioActive||continuousInputStarting.current||autoListen.current?.active)throw Error('Stop AUTO Listen or continuous input before CHECK');
    const check=checkRef.current;if(!check)throw Error('CHECK unavailable');
    const ticket=jamCheck.current.begin(kind,source);
    setCheckSource(source);
    if(kind==='harmony')setCheckHarmony(null);
    setCheckBpm([]);
    void check.start(kind,currentBPMRef.current).catch(error=>onCheckStatus({phase:'error',kind,error:String(error)})).finally(()=>{
      if(jamCheck.current.finish(ticket.requestId))setCheckStatus({phase:'error',kind,error:'CHECK ended without a result'});
    });
    return ticket;
  };
  const manualCheck=(kind:CheckKind)=>{
    try{startCheck(kind);}catch(error){if(!jamCheck.current.busy)setCheckStatus({phase:'error',kind,error:String(error)});}
  };
  const [_isBPMTracking, setIsBPMTracking] = useState(false);
  const [detectedKey, setDetectedKey] = useState<string | null>(null);
  const [detectedNote, setDetectedNote] = useState<string | null>(null);
  const [detectedNotes, setDetectedNotes] = useState<string[]>([]);
  const [detectionScore, setDetectionScore] = useState<number>(0);
  const [currentBPM, setCurrentBPM] = useState<number>(resumeControls?.tempo.bpm??0);
  const [tempoMode, setTempoMode] = useState<"auto" | "manual">(resumeControls?.tempo.mode??"auto");
  const [frameSize, setFrameSize] = useState<FrameSize>({ width: 640, height: 480 });
  const [beatPhase, setBeatPhase] = useState<number>(0);
  const [bpmConfidence, setBpmConfidence] = useState<number>(0);
  const [gestureState, setGestureState] = useState<GestureState>({
    leftHand: null,
    rightHand: null,
  });
  const [selectedCamelotKey, setSelectedCamelotKey] = useState(harmony.global.camelot);
  const [keyMode, setKeyMode] = useState<'auto' | 'manual'>(resumeControls?.keyMode??'auto');
  const [selectedScaleName, setSelectedScaleName] = useState(harmony.global.scale);
  const [scaleMode, setScaleMode] = useState<'auto' | 'manual'>(resumeControls?.scaleMode??'auto');
  const [scaleCandidates, setScaleCandidates] = useState<Array<{ name: string; confidence: number }>>([]);
  const [currentNote, setCurrentNote] = useState<number | null>(null);
  const [currentNoteName, setCurrentNoteName] = useState<string | null>(null);
  const [currentFilter, setCurrentFilter] = useState<number>(0.5);
  const [initialMaster]=useState(()=>readDiagnosticMaster(DEFAULT_MASTER_OUTPUT));
  const [masterOutput, setMasterOutput] = useState(initialMaster.level);
  const [masterMuted, setMasterMuted] = useState(initialMaster.muted);
  const masterRef=useRef(initialMaster);
  const [masterLoud,setMasterLoud]=useState(false),[masterLoudBusy,setMasterLoudBusy]=useState(false),[masterLoudAvailable,setMasterLoudAvailable]=useState(false);
  const masterLoudRef=useRef(false),masterLoudBusyRef=useRef(false);
  const requestMasterLoud=async(enabled:boolean)=>{
    const ack=await invoke<{ok:boolean;enabled:boolean}>('pulse_transport_action',{command:{op:'master_loud',enabled}});
    if(!ack.ok||ack.enabled!==enabled)throw Error('Master LOUD acknowledgement invalid');
  };

  const [isLeftHandNotes, setIsLeftHandNotes] = useState(resumeControls?.leftNotes??toneSettings.leftNotes);
  const [playMode, setPlayMode] = useState<'legato' | 'arpeggio' | 'normal'>('normal');
  const [beatQuantization] = useState<'off' | 'quarter' | 'eighth' | 'sixteenth'>('off');
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [beatSyncEnabled] = useState(true);
  const [predictedKey, setPredictedKey] = useState<string | null>(null);
  const [detectedGenre, setDetectedGenre] = useState<string | null>(null);
  const [suggestedVST, setSuggestedVST] = useState<string[]>([]);
  const [synthStatus, setSynthStatus] = useState<SynthPluginStatus | null>(null);
  const [synthStatusError, setSynthStatusError] = useState<string | null>(null);
  const [audioLayerMode, setAudioLayerMode] = useState<TrackEngine>(()=>deck[0].engine);
  const [surgeNames, setSurgeNames] = useState<string[]>([]);
  const [surgePreset, setSurgePreset] = useState(0);
  const [surgeBusy, setSurgeBusy] = useState(false);
  const [surgeError, setSurgeError] = useState<string|null>(null);
  const surgeRef = useRef<SurgeLayer|null>(null);
  const surgeModeRef = useRef(false);
  const switchingEngineRef = useRef(false);
  const [midiOutputs, setMidiOutputs] = useState<MidiOutputInfo[]>([]);
  const [selectedMidiOutputId, setSelectedMidiOutputId] = useState<string>('');
  const [midiLayerError, setMidiLayerError] = useState<string | null>(null);
  const [vstRack, setVstRack] = useState<VstRackInfo | null>(null);
  const [vstRackError, setVstRackError] = useState<string | null>(null);
  const [autoPresetEnabled, setAutoPresetEnabled] = useState(false);
  const [autoSynthEnabled, setAutoSynthEnabled] = useState(true);
  const [currentProgram, setCurrentProgram] = useState(80);
  const [internalPresetNames, setInternalPresetNames] = useState<string[]>([]);
  const [internalPresetIndex, setInternalPresetIndex] = useState(0);
  const [autoInternalPresetEnabled, setAutoInternalPresetEnabled] = useState(false);
  const [adsrDebug, setAdsrDebug] = useState({ attack: 0, decay: 0, sustain: 0, release: 0 });
  const [arpSettings,setArpSettings]=useState(()=>deck[0].arp);
  const arpSettingsRef=useRef(arpSettings);
  const [effectiveArpRate,setEffectiveArpRate]=useState<ArpRate>(resolveArpRate(arpSettings,0));
  const [arpGrooveDebug, setArpGrooveDebug] = useState({ gate: arpSettings.gate, swing: arpSettings.swing });
  const changeArpSettings=(patch:Partial<ArpSettings>)=>{
    const next={...arpSettingsRef.current,...patch};arpSettingsRef.current=next;setArpSettings(next);
    changeTrackData(activeTrackRef.current,{arp:next},true,Object.keys(patch).length===1&&('gate' in patch||'swing' in patch)?activeTrackRef.current+':arp:'+Object.keys(patch)[0]:undefined);if(!saveDeck(deckRef.current))setTrackError('Unable to save ARP settings');
    if(activeTrackRef.current===0)try{localStorage.setItem('pulse.arp.settings',JSON.stringify(next));}catch{}
    arpRef.current?.setGroove(next.gate,next.swing);
    if(next.rate!=='gesture'){arpRef.current?.setRate(next.rate);setEffectiveArpRate(next.rate);}
    setArpGrooveDebug({gate:next.gate,swing:next.swing});
  };
  const [micSensitivity, setMicSensitivity] = useState(0.5);
  const [jepaStatus, setJepaStatus] = useState<'off' | 'active' | 'error'>('off');
  const [personalizationEnabled, setPersonalizationEnabled] = useState<boolean>(readPersonalizationEnabled);
  const [preferenceProfile, setPreferenceProfile] = useState<PreferenceProfile | null>(null);
  const uiStore = usePulseUiStore();
  const [teletypeEntries, setTeletypeEntries] = useState<TeletypeEntry[]>([]);
  const [pipelineBusyStep, setPipelineBusyStep] = useState<string | null>(null);
  const [pipelineLastResult, setPipelineLastResult] = useState<PipelineStepResult | null>(null);
  const [jepaSnapshot, setJepaSnapshot] = useState<JepaDashboardSnapshot | null>(null);
  
  // Scale stability - only update when scale actually changes
  const lastScaleRef = useRef<string>('');

  void detectedNote; void detectionScore; void bpmConfidence; void gestureState;
  void currentNote; void currentFilter; void playMode;
  void pendingKey; void beatQuantization; void beatSyncEnabled;
  
  const [simY, setSimY] = useState(0.5);
  const [simX, setSimX] = useState(0.5);
  const [simPinch, setSimPinch] = useState(false);

  const synthRef = useRef<NativeInternalLayer | null>(null);
  const arpRef = useRef<Arpeggiator | null>(null);
  const externalMidiRef = useRef<ExternalMidiLayer | null>(null);
  const trackerRef = useRef<HandTracker | null>(null);
  const keyDetectorRef = useRef<KeyDetector | null>(null);
  const smartAudioRef = useRef<SmartAudioEngine | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const simIntervalRef = useRef<number | null>(null);
  const isLeftHandNotesRef = useRef(resumeControls?.leftNotes??toneSettings.leftNotes);
  const beatPhaseRef = useRef(0);
  const isBPMTrackingRef = useRef(false);
  const currentBPMRef = useRef(resumeControls?.tempo.bpm??120);
  const tempoModeRef = useRef<"auto" | "manual">(tempoMode);
  const manualBpmRef = useRef(resumeControls?.tempo.bpm??120);
  const canUseExternalMidiRef = useRef(false);
  const smoothedBpmRef = useRef(120);
  const lockedBpmRef = useRef<number | null>(120);
  const pendingKeyRef = useRef<string | null>(null);
  const scaleCandidateRef = useRef<string | null>(null);
  const scaleCandidateHitsRef = useRef(0);
  const lastScaleCommitAtRef = useRef(0);
  const keyCandidateRef = useRef<string | null>(null);
  const keyCandidateHitsRef = useRef(0);
  const lastKeyCommitAtRef = useRef(0);
  const playModeRef = useRef<'legato' | 'arpeggio' | 'normal'>('normal');
  const beatQuantizationRef = useRef<'off' | 'quarter' | 'eighth' | 'sixteenth'>('off');
  const selectedCamelotRef = useRef(selectedCamelotKey);
  const keyModeRef = useRef<'auto' | 'manual'>(keyMode);
  const selectedScaleRef = useRef(selectedScaleName);
  const scaleModeRef = useRef<'auto' | 'manual'>(scaleMode);
  const scaleInferenceRef = useRef<ScaleInferenceWindowed | null>(null);
  const jepaResolverRef = useRef<JepaScaleResolver | null>(null);
  const jepaRequestInFlightRef = useRef(false);
  const jepaLastRequestAtRef = useRef<number | null>(null);
  const lastJepaDecisionRef = useRef<string>("");
  const teletypeCounterRef = useRef(0);
  const lastLoggedBpmRef = useRef<number | null>(null);
  const lastTopScaleRef = useRef<string>("");
  const lastLoggedKeyRef = useRef<string | null>(null);
  const lastAudioLayerRef = useRef<TrackEngine | null>(null);
  const detectedGenreRef = useRef<string | null>(detectedGenre);
  const feedbackSessionStartedAtRef = useRef<number | null>(null);
  const feedbackSessionIdRef = useRef<string>(createFeedbackSessionId());
  const feedbackUserIdRef = useRef<string>(readOrCreateFeedbackUserId());
  const feedbackRebuildTimerRef = useRef<number | null>(null);

  const canUseSurge = isAU(audioLayerMode);
  const toneEngine:ToneEngine=audioLayerMode==='dexed'?'dexed':audioLayerMode==='surge'?'surge':'internal';
  const canUseExternalMidi = audioLayerMode === 'external' && externalMidiRef.current?.isReady();
  useEffect(() => { canUseExternalMidiRef.current = Boolean(canUseExternalMidi); }, [canUseExternalMidi]);

  const pushTeletype = useCallback((tag: TeletypeTag, message: string) => {
    const entry: TeletypeEntry = {
      id: ++teletypeCounterRef.current,
      at: Date.now(),
      tag,
      message,
    };
    setTeletypeEntries((prev) =>
      appendTeletypeEntryWithPolicy(prev, entry, {
        dedupeWindowMs: 1000,
        rateWindowMs: 1200,
        maxPerRateWindow: 3,
      }).entries,
    );
  }, []);

  const appendFeedbackEvent = useCallback(async (event: ReturnType<typeof buildFeedbackEvent>) => {
    const eventJson = JSON.stringify(event);
    await invoke<string>("append_feedback_event", { eventJson });
  }, []);

  const appendSpectralTelemetryEvent = useCallback(async (eventJson: string) => {
    await invoke<SpectralTelemetryPersistResult>("append_spectral_telemetry", { eventJson });
  }, []);

  const runEngramRebuild = useCallback(async () => {
    try {
      const result = await invoke<EngramRebuildResult>("rebuild_engram_profile");
      if (personalizationEnabled) {
        try {
          const parsed = JSON.parse(result.profile_json) as PreferenceProfile;
          setPreferenceProfile(parsed);
        } catch {
          const profile = await readPreferenceProfile();
          setPreferenceProfile(profile);
        }
      }
      pushTeletype("ENGRAM_REBUILD_OK", `profile rebuilt (${result.profile_path})`);
    } catch (error) {
      pushTeletype("ENGRAM_REBUILD_ERR", "rebuild failed");
      console.error("[Feedback] rebuild failed", error);
    }
  }, [personalizationEnabled, pushTeletype]);

  const refreshJepaSnapshot = useCallback(async () => {
    try {
      const snap = await invoke<JepaDashboardSnapshot>("get_jepa_dashboard_snapshot");
      setJepaSnapshot(snap);
      pushTeletype("JEPA_SNAPSHOT", `spectral_events=${snap.spectral_events_count}`);
    } catch (error) {
      pushTeletype("PIPELINE_ERR", "snapshot failed");
      console.error("[JEPA] snapshot failed", error);
    }
  }, [pushTeletype]);

  const runPipelineStep = useCallback(async (
    step: "jepa_prepare" | "jepa_verify" | "jepa_engram_build" | "bench_scale_ab_offline" | "quality_gate",
  ) => {
    setPipelineBusyStep(step);
    try {
      const result = await invoke<PipelineStepResult>("run_pipeline_step", { step });
      setPipelineLastResult(result);
      if (result.ok) {
        pushTeletype("PIPELINE_OK", `${step} ok`);
      } else {
        pushTeletype("PIPELINE_ERR", `${step} code=${result.status_code}`);
      }
      await refreshJepaSnapshot();
    } catch (error) {
      pushTeletype("PIPELINE_ERR", `${step} failed`);
      console.error(`[Pipeline] ${step} failed`, error);
    } finally {
      setPipelineBusyStep(null);
    }
  }, [pushTeletype, refreshJepaSnapshot]);

  const scheduleEngramRebuild = useCallback(() => {
    if (feedbackRebuildTimerRef.current !== null) {
      window.clearTimeout(feedbackRebuildTimerRef.current);
    }
    feedbackRebuildTimerRef.current = window.setTimeout(() => {
      feedbackRebuildTimerRef.current = null;
      void runEngramRebuild();
    }, ENGRAM_REBUILD_DEBOUNCE_MS);
  }, [runEngramRebuild]);

  const handleFeedbackAction = useCallback(
    async (action: "like" | "dislike" | "skip") => {
      const topDetectedScale = scaleCandidates[0]?.name ?? null;
      const confidence =
        detectionScore <= 1
          ? Math.max(0, detectionScore)
          : Math.min(1, detectionScore / FEEDBACK_EVENT_CONFIDENCE_DIVISOR);
      const playSec = feedbackSessionStartedAtRef.current
        ? (Date.now() - feedbackSessionStartedAtRef.current) / 1000
        : 0;
      const event = buildFeedbackEvent({
        userId: feedbackUserIdRef.current,
        sessionId: feedbackSessionIdRef.current,
        detectedScale: topDetectedScale,
        committedScale: selectedScaleRef.current,
        genre: detectedGenreRef.current,
        bpm: currentBPMRef.current || null,
        confidence,
        playSec,
        skipFlag: action === "skip",
        explicitFeedback: action === "skip" ? null : action,
      });

      try {
        if (action === "skip") {
          logImplicitFeedback(event);
        } else {
          logExplicitFeedback(event);
        }
        await appendFeedbackEvent(event);
        pushTeletype("FEEDBACK_APPEND_OK", `feedback ${action} saved`);
        scheduleEngramRebuild();
      } catch (error) {
        pushTeletype("FEEDBACK_APPEND_ERR", `feedback ${action} failed`);
        console.error("[Feedback] append failed", error);
      }
    },
    [appendFeedbackEvent, scaleCandidates, detectionScore, pushTeletype, scheduleEngramRebuild],
  );

  const handleSetPersonalizationEnabled = useCallback((enabled: boolean) => {
    setPersonalizationEnabled(enabled);
    setPersonalizationEnabledStorage(enabled);
    pushTeletype("JEPA_FALLBACK", enabled ? "personalization enabled" : "personalization disabled");
  }, [pushTeletype]);

  const harmonyForSound=(id:number):Harmony=>nativePlaying.current.get(id)?.audibleHarmony??trackHarmony(harmonyRef.current,id);
  const commitHarmony=(next:HarmonyState,persist=true,record=true)=>{
    const before=record?historyBefore():null;harmonyRef.current=next;setHarmony(next);
    selectedCamelotRef.current=next.global.camelot;selectedScaleRef.current=next.global.scale;
    setSelectedCamelotKey(next.global.camelot);setSelectedScaleName(next.global.scale);
    if(persist&&!saveDeck(deckRef.current,next))setTrackError('Unable to save project harmony');historyAfter(before,'Harmony');
  };
  const changeTrackData=(id:number,patch:Partial<TrackData>,record=true,group?:string)=>{
    const fields=Object.keys(patch).filter(k=>k!=='solo'),before=record&&fields.length?historyBefore():null;
    const old=deckRef.current[id],next=deckRef.current.map((t,i)=>i===id?{...t,...patch}:t);
    if(record&&old&&next[id])revokeEditedJamTrack(jamGrants.current,id,next[id].sequence,patch.length!==undefined&&patch.length!==old.length);
    deckRef.current=next;setDeck(next);
    if(Object.keys(patch).some(k=>["level","pan","muted","solo"].includes(k)))saveDiagnosticMixer(next,masterRef.current);
    historyAfter(before,fields.join(" / ")+" · Track "+(id+1),group??(fields.length===1&&["level","pan"].includes(fields[0])?id+":"+fields[0]:undefined));
  };
  const [mixerTimeline,setMixerTimeline]=useState<MixerTimeline|null>(readMixerTimeline);
  const timelineRef=useRef(mixerTimeline),autoOrigin=useRef<number|null>(null);
  const autoTake=useRef<GlobalAutomationTake|null>(null),autoEnabled=useRef(true);
  const autoUndo=useRef<{timeline:MixerTimeline|null;legacy:(MixerAutomation|undefined)[]}|null>(null);
  const autoRoute=useRef(false),autoKey=useRef(''),autoBusy=useRef(false),autoDrain=useRef<Promise<void>|null>(null),autoRevision=useRef(0),autoSentRevision=useRef(-1),autoQueued=useRef<{base:Record<string,unknown>;revision:number;timeline:Record<string,unknown>|null}|null>(null);
  const nativeFrame=()=>nativeMeter.current?.clockFrame;
  const autoPreview=(id:number)=>{const d=deckRef.current[id];return autoTake.current?.preview(id,d)??{level:d.level,pan:d.pan??0,muted:d.muted};};
  const autoPosition=()=>!autoTake.current&&autoEnabled.current?timelinePosition(timelineRef.current,autoOrigin.current,nativeFrame()):null;
  const autoReadValues=(id:number)=>{
    const m=autoPreview(id),p=autoPosition(),curves=timelineRef.current?.tracks[id];
    return {level:timelineValue(curves?.level,p,m.level),pan:timelineValue(curves?.pan,p,m.pan),muted:!!timelineValue(curves?.muted,p,+m.muted,true)};
  };
  const restartAutoPlayback=(origin:number|null)=>{
    autoOrigin.current=origin;autoKey.current='';
  };
  const queueAutoMix=(base:Record<string,unknown>)=>{
    const revision=autoRevision.current,key=JSON.stringify(base)+':'+revision;if(key===autoKey.current)return;autoKey.current=key;
    const t=timelineRef.current;const timeline=t?{...t}:null;
    autoQueued.current={base,revision,timeline};
    if(autoBusy.current)return;autoBusy.current=true;
    autoDrain.current=(async()=>{try{while(autoQueued.current){const request=autoQueued.current;autoQueued.current=null;const include=request.revision!==autoSentRevision.current;await invoke('pulse_transport_action',{command:{...request.base,...(include?{timeline:request.timeline}:{})}});if(include)autoSentRevision.current=request.revision;}}catch(e){autoKey.current='';autoSentRevision.current=-1;setTrackError('Mixer automation: '+String(e));}finally{autoBusy.current=false;autoDrain.current=null;}})();
  };
  const saveAutoDocument=(next:MixerTimeline|null,tracks=deckRef.current)=>{
    const before=historyBefore();timelineRef.current=next;setMixerTimeline(next);if(tracks!==deckRef.current){deckRef.current=tracks;setDeck(tracks);}autoRevision.current++;autoKey.current='';
    if(!saveDeck(tracks,harmonyRef.current,next))setTrackError('Automation changed in memory; save the project before closing.');historyAfter(before,'Mixer automation');
  };
  const rememberAuto=()=>{autoUndo.current={timeline:timelineRef.current,legacy:deckRef.current.map(t=>t.automation)};};
  const finishAutoTake=(cancel=false)=>{
    const take=autoTake.current;if(!take)return;autoTake.current=null;
    if(!cancel){const next=take.commit(nativeFrame(),timelineRef.current?.loop??false);if(next){rememberAuto();saveAutoDocument(next);autoEnabled.current=true;restartAutoPlayback(nativePlaying.current.size?(nativeFrame()??null):null);}}
    autoKey.current='';applyTrackMix();
  };
  const clearAuto=()=>{
    const previous=timelineRef.current,legacy=deckRef.current.some(t=>!!t.automation);const hadTake=!!autoTake.current,undoTake=autoTake.current?.commit(nativeFrame(),previous?.loop??false)??previous;autoTake.current=null;
    if(undoTake||legacy){autoUndo.current={timeline:undoTake,legacy:deckRef.current.map(t=>t.automation)};const tracks=deckRef.current.map(t=>{const {automation:_,...base}=t;return base;});saveAutoDocument(null,tracks);}
    if(undoTake||legacy||hadTake){restartAutoPlayback(null);applyTrackMix();}
  };
  const mixerAutomationChange=(id:number,key:AutoParam,value:number)=>{
    const d=deckRef.current[id],clock=nativeFrame();
    if(autoTake.current&&autoTake.current.origin!==null&&clock!==undefined&&clock>=autoTake.current.origin&&nativePlaying.current.size){
      if(!autoTake.current.record(id,key,value,clock,d)){setTrackError('Automation storage safety limit reached; finish/save this take.');}
      applyTrackMix();return;
    }
    if(autoPosition()!==null&&timelineRef.current?.tracks[id]?.[key])return;
    changeTrackData(id,{[key]:key==='muted'?!!value:value});applyTrackMix();
  };
  const currentMix=()=>mixTracks(deckRef.current,loopsRef.current.map(l=>l.isRunning()),activeTrackRef.current,masterRef.current.level,masterRef.current.muted);
  const applyTrackMix=()=>{
    if(switchingEngineRef.current)return;
    const mix=currentMix();stereoBusRef.current?.setMaster(0,true);
    if(isTauri()&&voicesRef.current.length===12&&(autoRoute.current||autoTake.current||timelineRef.current)){
      autoRoute.current=true;
      queueAutoMix({op:'automation_mix',timelineOrigin:autoEnabled.current&&!autoTake.current?autoOrigin.current:null,master:masterRef.current.level,masterMuted:masterRef.current.muted,tracks:deckRef.current.map((t,i)=>({...autoPreview(i),automation:{},solo:t.solo,audible:!!loopsRef.current[i]?.isRunning()||i===activeTrackRef.current,playing:nativePlaying.current.has(i)}))});
      return;
    }
    voicesRef.current.forEach((v,i)=>{
      const m=mix[i],engine=deckRef.current[i].engine;if(!m)return;
      stereoBusRef.current?.setTrackLevel(i,0,true);
      const pan=deckRef.current[i].pan??0,key=engine+':'+m.level+':'+m.muted+':'+pan+':'+v.surge.isActive();
      if(v.mixKey===key)return;v.mixKey=key;
      v.synth.setMasterOutput(m.level,m.muted||engine!=='internal');v.synth.pan(pan);
      if(v.surge.isActive()){v.surge.master(m.level,m.muted||!isAU(engine));v.surge.pan(pan)}
    });
  };
  const updateToneSettings=(change:(s:ToneSettings)=>ToneSettings,record=true,group?:string)=>{const next=change(toneSettingsRef.current);toneSettingsRef.current=next;setToneSettings(next);changeTrackData(activeTrackRef.current,{tone:next},record,group);if((deckRef.current[activeTrackRef.current].engine==='dexed'||(deckRef.current[activeTrackRef.current].engine==='surge'&&next.surgePreset>=5))&&!saveDeck(deckRef.current,harmonyRef.current))setTrackError('Unable to save voice settings');if(activeTrackRef.current===0)saveToneSettings(next);};
  const getToneDefaults=(engine:ToneEngine,index:number):ToneValues=>engine==='dexed'?DEXED_DEFAULTS:engine==='surge'?(surgeRef.current?.presetDefaults(index)??INTERNAL_DEFAULTS):(synthRef.current?.getToneDefaults(index)??INTERNAL_DEFAULTS);
  const restoreTone=(engine:ToneEngine,index:number)=>{const patch=toneSettingsRef.current.patches[engine][String(index)]??{};const values={...getToneDefaults(engine,index),...patch};liveToneRef.current=values;setLiveTone(values);fxTimeRef.current=0;if(isAU(engine))surgeRef.current?.parameters(engine==='dexed'?dexedPatch(values):values);else synthRef.current?.setToneParameters(values,values);};
  const publishTrackNote=(id:number,note:number|null)=>{
    const v=voicesRef.current[id];if(v&&v.note!==note){v.note=note;setTrackNotes(prev=>prev.map((n,i)=>i===id?note:n));}
    if(activeTrackRef.current===id){setCurrentNote(note);setCurrentNoteName(note===null?null:midiToNoteName(note));}
  };
  // Record playback owns the clock even while the hand auditions a different
  // note. All live commands on a native playing lane enter the same renderer.
  const sendLive=(id:number,mode:number,note=0,velocity=0,gateFrames=0,intervalFrames=0)=>{
    const a=nativePlaying.current.get(id);if(!a)return;
    const state=liveTakeover.current.get(id),key=[mode,note,velocity,gateFrames,intervalFrames].join(':');
    if(mode!==3&&state?.last===key)return;
    if(state)state.last=key;
    void invoke('pulse_transport_action',{command:{op:'transport_live',track:id,epoch:a.firstEpoch,serial:++liveSerial.current,mode,note,velocity,gateFrames,intervalFrames}}).catch(e=>setTrackError('Live takeover: '+String(e)));
  };
  const endLiveTakeover=(id:number,returnPattern=true)=>{
    if(!liveTakeover.current.has(id))return;
    const v=voicesRef.current[id];v?.arp.setPulseNote(null);v?.arp.stop();
    if(returnPattern&&pendingPunch.current.has(id)){sendLive(id,1);return;}
    if(returnPattern)sendLive(id,0);liveTakeover.current.delete(id);setLiveTrack(old=>old===id?null:old);
  };
  const stopTrackNotes=(id:number)=>{
    const v=voicesRef.current[id];if(!v)return;if(nativePlaying.current.has(id)){v.fxAt=0;return;}v.arp.setPulseNote(null);v.arp.stop();v.surge.panic();v.synth.releaseNote();v.fxAt=0;publishTrackNote(id,null);
    if(activeTrackRef.current===id){previewUntilRef.current=0;externalMidiRef.current?.stopAll();fxTimeRef.current=0;}
  };
  const stopRoleNotes=()=>{if(!switchingEngineRef.current)stopTrackNotes(activeTrackRef.current)};
  const changeOctave=(delta:number)=>{if(toneSettingsRef.current.range==='full')return;stopRoleNotes();updateToneSettings(s=>({...s,octave:Math.max(-2,Math.min(2,s.octave+delta))}));};
  const changeRange=(range:NoteRange)=>{stopRoleNotes();updateToneSettings(s=>({...s,range}));};
  const changeHands=(left:boolean)=>{const before=historyBefore();endLiveTakeover(activeTrackRef.current);stopRoleNotes();isLeftHandNotesRef.current=left;setIsLeftHandNotes(left);updateToneSettings(s=>({...s,leftNotes:left}),false);historyAfter(before,'Swap hands');};
  const editTone=(open:boolean)=>{toneOpenRef.current=open;setToneOpen(open);const v=voicesRef.current[activeTrackRef.current];if(v)v.hold=open;fxTimeRef.current=0;};
  const previewTone=(durationMs=1400)=>{if(switchingEngineRef.current||loopRef.current?.isRunning())return;const ms=typeof durationMs==='number'?Math.min(3800,Math.max(100,durationMs)):1400;stopRoleNotes();const h=harmonyForSound(activeTrackRef.current);const note=quantizePerformanceNote(.5,h.camelot,h.scale,toneSettingsRef.current.octave,toneSettingsRef.current.range);previewUntilRef.current=performance.now()+ms+100;if(surgeModeRef.current)surgeRef.current?.pulse(note,ms,96);else if(!canUseExternalMidiRef.current){synthRef.current?.start();synthRef.current?.triggerArpFromMidi(note,.35,ms);}};
  const editToneParameter=(engine:ToneEngine,index:number,k:ToneParameter,value:number)=>{if(switchingEngineRef.current||!supportsToneParameter(engine,k))return;const patch={[k]:value};const next={...liveToneRef.current,...patch};liveToneRef.current=next;setLiveTone(next);updateToneSettings(s=>({...s,patches:{...s.patches,[engine]:{...s.patches[engine],[String(index)]:{...s.patches[engine][String(index)],...patch}}}}),true,activeTrackRef.current+':tone:'+engine+':'+index+':'+k);if(isAU(engine))surgeRef.current?.parameters(patch);else synthRef.current?.setToneParameters(patch,next);};
  const editMapping=(engine:ToneEngine,axis:'x'|'y',value:AxisAssignment)=>{if(!supportsToneParameter(engine,value))return;updateToneSettings(s=>({...s,mapping:{...s.mapping,[engine]:assignAxis(s.mapping[engine],axis,value)}}));fxTimeRef.current=0;};
  const handleGesture = useCallback((state: GestureState,fromLoop=false,trackId=activeTrackRef.current) => {
    const selected=trackId===activeTrackRef.current;
    if(!fromLoop){
      physicalGestureRef.current=state;setGestureState(state);
      if(!nativePlaying.current.has(trackId)&&!loopRef.current?.isPlaying())loopRef.current?.capture(captureRoles(state,isLeftHandNotesRef.current,toneOpenRef.current));
    }
    const v=voicesRef.current[trackId];if(!v||(selected&&switchingEngineRef.current)||v.starting)return;
    const data=deckRef.current[trackId],tone=selected?toneSettingsRef.current:data.tone,arpSettings=selected?arpSettingsRef.current:data.arp;
    const notesHand=isLeftHandNotesRef.current?state.leftHand:state.rightHand;
    const filterHand=isLeftHandNotesRef.current?state.rightHand:state.leftHand;
    const {bpm,external}=readLiveGestureControls(selectedCamelotRef,selectedScaleRef,currentBPMRef,canUseExternalMidiRef);
    const {camelot:key,scale}=harmonyForSound(trackId);
    const useSurge=isAU(data.engine)&&v.surge.isActive(),canUseExternalMidi=selected&&data.engine==='external'&&external;
    if(isAU(data.engine)&&!useSurge){
      // Recover only the failed lane; never reset the shared transport or rewrite a loop.
      const now=performance.now();
      if((fromLoop||selected)&&!v.starting&&(v.retries??0)<2&&now>=(v.retryAt??0)){
        v.retries=(v.retries??0)+1;v.retryAt=now+2000;
        void ensureTrackVoice(trackId).catch(()=>{});
      }
      return;
    }
    if(data.engine==='external'&&!selected)return;
    const hold=selected?toneOpenRef.current:v.hold;
    const liveFx=isLeftHandNotesRef.current?physicalGestureRef.current.rightHand:physicalGestureRef.current.leftHand;
    const nativeLane=nativePlaying.current.has(trackId),recording=!!loopsRef.current[trackId]?.isRecording();
    // NOTES presence, not pinch, claims the selected lane. A one-frame
    // tracking miss does not hand the voice back. FX is independently owned.
    if(!fromLoop&&nativeLane&&selected){
      let live=liveTakeover.current.get(trackId);
      if(notesHand){
        if(!live){live={misses:0,last:''};liveTakeover.current.set(trackId,live);setLiveTrack(trackId);v.arp.setPulseNote(null);v.arp.stop();sendLive(trackId,1);}
        live.misses=0;
      }else if(live&&++live.misses>=2){
        if(recording){v.arp.setPulseNote(null);v.arp.stop();sendLive(trackId,1);}
        else endLiveTakeover(trackId);
      }
      if(recording&&(notesHand||!live||live.misses>=2))loopsRef.current[trackId]?.capture(captureRoles(state,isLeftHandNotesRef.current,toneOpenRef.current));
    }
    const liveNative=!fromLoop&&nativeLane&&liveTakeover.current.has(trackId);
    const fxOnly=!fromLoop&&!!loopRef.current?.isPlaying()&&!liveNative;
    // Live selected FX overrides recorded automation, but never drives the recorded NOTES.
    if(fromLoop&&selected&&liveFx&&!hold){/* live camera owns FX while present */}
    else if(filterHand&&!canUseExternalMidi&&!hold){
      const engine:ToneEngine=data.engine==='dexed'?'dexed':useSurge?'surge':'internal',now=performance.now(),old=selected?liveToneRef.current:v.liveTone;
      const target=mapFx(tone.mapping[engine],filterHand.x,filterHand.y),patch=smoothTone(old,target,v.fxAt?now-v.fxAt:16);v.fxAt=now;
      const next={...old,...patch};v.liveTone=next;
      if(Object.entries(patch).some(([k,x])=>old[k as ToneParameter]!==x)){
        if(selected){liveToneRef.current=next;setLiveTone(next);setCurrentFilter(next.cutoff);}
        if(useSurge)v.surge.modulate(patch);else v.synth.setToneParameters(patch,next);
      }
    }else v.fxAt=0;
    if(fxOnly||(!fromLoop&&nativeLane&&!liveNative)||(!fromLoop&&nativeStartingLanes.current.has(trackId)))return;
    if(liveNative&&!notesHand)return; // Silence/return is handled at the ownership transition above.
    if(fromLoop&&nativePlaying.current.has(trackId))return; // Native clock owns recorded NOTES.
    if(selected&&performance.now()<previewUntilRef.current)return;
    if(notesHand?.isPinching){
      const normalizedY=1-notesHand.y;
      const midiNote=quantizePerformanceNote(notesHand.x,key,scale,tone.octave,tone.range);
      const prev=v.mode;
      const arp=prev==='arpeggio'?normalizedY<.45:normalizedY<.35;
      const legato=prev==='legato'?normalizedY>.55:normalizedY>.65;
      const newMode=legato?'legato':arp?'arpeggio':'normal';
      if(v.mode!==newMode){v.mode=newMode;if(selected){playModeRef.current=newMode;setPlayMode(newMode);}}
      const quant=beatQuantizationRef.current,phase=beatPhaseRef.current;
      const threshold=quant==='sixteenth'?.125:quant==='eighth'?.25:.5;
      if(!arp&&quant!=='off'&&isBPMTrackingRef.current&&!(phase<threshold||phase>.5&&phase<.5+threshold))return;
      if(arp){
        const rate=resolveArpRate(arpSettings,Math.min(1,Math.max(0,(.4-normalizedY)/.4)));
        v.arp.setRate(rate);if(selected)setEffectiveArpRate(rate);
        if(arpSettings.pattern==='pulse')v.arp.setPulseNote(midiNote);
        else{
          v.arp.setPulseNote(null);v.arp.setPattern(arpSettings.pattern);
          v.arp.setPerformancePool(anchoredPool(performanceNotes(key,scale,tone.octave,tone.range),midiNote,arpSettings.span));
        }
        v.arp.setBpm(bpm);v.arp.setGroove(arpSettings.gate,arpSettings.swing);
        v.arp.setNoteCallback((n,gate,interval)=>{
          if(activeTrackRef.current===trackId&&switchingEngineRef.current)return;
          if(liveNative){
            if(!liveTakeover.current.has(trackId)||!nativePlaying.current.has(trackId))return;
            sendLive(trackId,3,n,104,Math.max(1,Math.round(gate*48)),Math.max(1,Math.round(interval*48)));return;
          }
          publishTrackNote(trackId,n);
          if(useSurge)v.surge.pulse(n,gate,104);
          else if(canUseExternalMidi)externalMidiRef.current?.trigger(n,gate,104);
          else{v.synth.start();v.synth.triggerRhythmicPulse(n,.34,gate,interval);}
        });
        void v.arp.start();
      }else{
        v.arp.setPulseNote(null);v.arp.stop();publishTrackNote(trackId,midiNote);
        if(liveNative)sendLive(trackId,2,midiNote,legato?108:96);
        else if(useSurge)v.surge.hold(midiNote,legato?108:96);
        else if(canUseExternalMidi)externalMidiRef.current?.playLegato(midiNote,legato?108:96);
        else{v.synth.start();v.synth.holdNoteFromMidi(midiNote,legato?.48:.38);}
      }
    }else{
      if(liveNative)sendLive(trackId,1);else if(useSurge)v.surge.release();else if(canUseExternalMidi)externalMidiRef.current?.stopAll();else v.synth.releaseNote();
      v.arp.setPulseNote(null);v.arp.stop();publishTrackNote(trackId,null);
    }
  },[]);

  useEffect(()=>{
    const shared=new SharedBeatTransport(()=>currentBPMRef.current||120);sharedRef.current=shared;
    let visible=deckRef.current.map(d=>idleSnapshot(d));let displayTimer:ReturnType<typeof setTimeout>|undefined;
    const publish=()=>{if(displayTimer!==undefined)clearTimeout(displayTimer);displayTimer=undefined;setLoopSnapshots([...visible]);};
    const loops=deckRef.current.map((data,id)=>new GestureLoop(data.sequence,snapshot=>{
      const prev=visible[id];visible[id]=snapshot;
      if(prev?.mode!==snapshot.mode){applyTrackMix();publish();}
      else if(prev?.length!==snapshot.length||prev?.pendingLength!==snapshot.pendingLength)publish();
      else if(displayTimer===undefined)displayTimer=setTimeout(publish,33);
    },frame=>handleGesture(roleGesture(frame,isLeftHandNotesRef.current),true,id),()=>stopTrackNotes(id),
    pattern=>{changeTrackData(id,{sequence:pattern});recordSeed.current.delete(id);if(!saveDeck(deckRef.current))setTrackError('REC сохранён только в памяти: не удалось записать колоду. Не закрывайте PULSE.');else saveDiagnosticMixer(deckRef.current,masterRef.current);},()=>currentBPMRef.current||120,()=>performance.now(),shared,data.length));
    loopsRef.current=loops;loopRef.current=loops[0];
    loops.forEach((loop,id)=>{if(id>0&&!deckRef.current[id].sequence&&deckRef.current[id].length===undefined)loop.setLength(loops[0].snapshot().length);});
    visible=loops.map(l=>l.snapshot());publish();
    return()=>{if(displayTimer!==undefined)clearTimeout(displayTimer);loops.forEach(l=>l.dispose());loopsRef.current=[];loopRef.current=null;sharedRef.current=null;};
  },[handleGesture]);

  useEffect(() => {
    isLeftHandNotesRef.current = isLeftHandNotes;
    trackerRef.current?.setHandMode(isLeftHandNotes);
  }, [isLeftHandNotes]);

  useEffect(() => {
    beatQuantizationRef.current = beatQuantization;
  }, [beatQuantization]);

  useEffect(() => {
    selectedCamelotRef.current = selectedCamelotKey;
  }, [selectedCamelotKey]);

  useEffect(() => {
    keyModeRef.current = keyMode;
  }, [keyMode]);

  useEffect(() => {
    selectedScaleRef.current = selectedScaleName;
  }, [selectedScaleName]);

  useEffect(() => {
    detectedGenreRef.current = detectedGenre;
  }, [detectedGenre]);

  useEffect(() => {
    if (!personalizationEnabled) {
      setPreferenceProfile(null);
      return;
    }
    void readPreferenceProfile().then((profile) => {
      setPreferenceProfile(profile);
    });
  }, [personalizationEnabled]);

  useEffect(() => {
    scaleModeRef.current = scaleMode;
  }, [scaleMode]);

  useEffect(() => {
    try {
      // The only performance view is A2. Discard obsolete saved UI variants.
      localStorage.removeItem(LEGACY_PERFORMANCE_VARIANT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    isBPMTrackingRef.current = _isBPMTracking;
  }, [_isBPMTracking]);

  useEffect(() => {
    smartAudioRef.current?.setSensitivity(micSensitivity);
    keyDetectorRef.current?.setSensitivity(micSensitivity);
  }, [micSensitivity]);

  const nativeLayout=(tracks:TrackData[])=>tracks.map(d=>{
    if(d.engine==='dexed'){const preset=d.tone.dexedPreset;return {engine:'dexed',preset,patch:dexedPatch(d.tone.patches.dexed[String(preset)])};}
    if(d.engine==='surge'){const preset=Math.max(0,Math.min(4095,Math.trunc(d.tone.surgePreset)));return {engine:'surge',preset,patch:d.tone.patches.surge[String(preset)]??{}};}
    const preset=nativeInternalPreset(d.tone.internalPreset);return {engine:'internal',preset,patch:{...nativeInternalDefaults(preset),...d.tone.patches.internal[String(preset)]}};
  });
  const prepareNativeLayout=async(tracks:TrackData[],voiceIds?:(string|null)[])=>{
    const layout=nativeLayout(tracks).map((l,i)=>voiceIds?.[i]?{...l,voiceId:voiceIds[i]}:l);
    const result=await invoke<HostResponse&{masterLoudAvailable?:boolean}>('pulse_transport_action',{command:{op:'configure_engines',layout}});
    if(!result.ok||!result.ready||!result.layout||!result.lanePresets||result.layout.length!==layout.length||layout.some((l,i)=>l.engine!==result.layout?.[i]||l.preset!==result.lanePresets?.[i]))throw Error('Native engine layout failed verification');
    setMasterLoudAvailable(result.masterLoudAvailable===true);
    if(masterLoudRef.current){
      try{if(!result.masterLoudAvailable)throw Error('Master LOUD unavailable');await requestMasterLoud(true);}
      catch(e){masterLoudRef.current=false;setMasterLoud(false);setTrackError('Master LOUD: '+String(e));}
    }
    autoKey.current='';autoSentRevision.current=-1;autoRevision.current++;
    if(result.startupFallback)setTrackError('Audio ready. Live voice standby unavailable; use Stop to select voices.');
    return result;
  };
  useEffect(() => {
    let alive=true;let warmupTimer:number|undefined;
    const internalContext=typeof AudioContext!=='undefined'?new AudioContext({sampleRate:48000}):undefined;
    // Shared graph is selected only if the audio-worklet path is available. No fake master reads.
    const bus=internalContext&&internalContext.audioWorklet&&typeof AudioWorkletNode!=='undefined'&&typeof internalContext.createStereoPanner==='function'?new StereoBus(internalContext,deckRef.current.length):null;
    stereoBusRef.current=bus;if(bus)void bus.ready.catch(e=>setTrackError('Shared stereo bus: '+String(e)));
    const initialize=async()=>{
    let prepared:HostResponse|undefined;
    if(isTauri()){try{prepared=await prepareNativeLayout(deckRef.current);}catch(e){if(alive)setTrackError('Native graph: '+String(e));return;}}
    if(!alive)return;
    voicesRef.current=deckRef.current.map((d,id)=>{
      
      const synth=new NativeInternalLayer(id,d.engine==='internal',message=>setTrackError('Native Internal '+(id+1)+': '+message)),surge=new SurgeLayer(undefined,message=>{if(activeTrackRef.current===id)setSurgeError(message);else setTrackError('Track '+(id+1)+': '+message);},id,undefined);
      const idx=prepared?nativeInternalPreset(d.tone.internalPreset):synth.setPresetByIndex(d.tone.internalPreset);d.tone={...d.tone,internalPreset:idx};
      const internalTone={...synth.getToneDefaults(idx),...d.tone.patches.internal[String(idx)]};
      if(prepared){synth.adoptPrepared(idx,internalTone);surge.adoptPrepared(prepared,id);}else synth.setToneParameters(internalTone,internalTone);
      const liveTone=prepared&&isAU(d.engine)?{...surge.presetDefaults(surge.index()),...d.tone.patches[d.engine][String(surge.index())]}:internalTone;
      return {synth,surge,arp:new Arpeggiator(),liveTone,mode:'normal',fxAt:0,hold:false,note:null};
    });
    synthRef.current=voicesRef.current[0].synth;surgeRef.current=voicesRef.current[0].surge;arpRef.current=voicesRef.current[0].arp;
    setInternalPresetNames(synthRef.current.getPresetNames());
    const restored=prepared?nativeInternalPreset(toneSettingsRef.current.internalPreset):synthRef.current.setPresetByIndex(toneSettingsRef.current.internalPreset);
    toneSettingsRef.current.internalPreset=restored;
    setInternalPresetIndex(restored);if(prepared){const v=voicesRef.current[0];liveToneRef.current=v.liveTone;setLiveTone(v.liveTone);setSurgeNames(v.surge.names());setSurgePreset(v.surge.index());}else restoreTone('internal',restored);
    setAdsrDebug(synthRef.current.getCurrentAdsr());
    externalMidiRef.current = new ExternalMidiLayer();
    applyTrackMix();
    for(let id=0;id<voicesRef.current.length;id++)if(isAU(deckRef.current[id].engine))void ensureTrackVoice(id).catch(()=>{});
    trackerRef.current = new HandTracker();
    trackerRef.current.setHandMode(isLeftHandNotes);
    const tracker=trackerRef.current;
    warmupTimer=window.setTimeout(()=>{if(!cameraStartingRef.current)void tracker.prewarm();},300);
    keyDetectorRef.current = new KeyDetector();
    keyDetectorRef.current.setSensitivity(micSensitivity);
    smartAudioRef.current = new SmartAudioEngine();
    smartAudioRef.current.setSensitivity(micSensitivity);
    scaleInferenceRef.current = new ScaleInferenceWindowed();
    jepaResolverRef.current = new JepaScaleResolver();
    jepaResolverRef.current.setPersonalizationEnabled(personalizationEnabled);
    jepaResolverRef.current.setPreferenceProfile(preferenceProfile);
    setJepaStatus('active');
    if (personalizationEnabled && preferenceProfile) {
      pushTeletype("JEPA_FALLBACK", "personalization profile active");
    }
    setIsReady(true);
    };void initialize();

    return () => {
      alive=false;if(warmupTimer!==undefined)window.clearTimeout(warmupTimer);
      trackerRef.current?.dispose();
      keyDetectorRef.current?.stop();
      smartAudioRef.current?.stop();
      voicesRef.current.forEach(v=>{v.synth.dispose();if(v.surge.isActive())void v.surge.stop();v.arp.dispose();});
      voicesRef.current=[];bus?.dispose();if(stereoBusRef.current===bus)stereoBusRef.current=null;if(internalContext&&internalContext.state!=='closed')void internalContext.close();externalMidiRef.current?.stopAll();
      scaleInferenceRef.current?.reset();
      jepaResolverRef.current = null;
      if (simIntervalRef.current) {
        clearInterval(simIntervalRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!jepaResolverRef.current) return;
    jepaResolverRef.current.setPersonalizationEnabled(personalizationEnabled);
    jepaResolverRef.current.setPreferenceProfile(preferenceProfile);
  }, [personalizationEnabled, preferenceProfile]);

  useEffect(() => {
    return () => {
      if (feedbackRebuildTimerRef.current !== null) {
        window.clearTimeout(feedbackRebuildTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    void refreshJepaSnapshot();
  }, [refreshJepaSnapshot]);

  const refreshMidiOutputs = useCallback(async () => {
    try {
      if (!externalMidiRef.current) {
        externalMidiRef.current = new ExternalMidiLayer();
      }
      const initialized = await externalMidiRef.current.initialize();
      if (!initialized) {
        setMidiLayerError("Native MIDI layer initialization failed");
        return;
      }
      const outputs = externalMidiRef.current.getOutputs();
      setMidiOutputs(outputs);
      setMidiLayerError(null);
      if (outputs.length > 0) {
        const keepCurrent = outputs.some((o) => o.id === selectedMidiOutputId);
        if (keepCurrent) {
          setSelectedMidiOutputId(selectedMidiOutputId);
          await externalMidiRef.current.setOutputById(selectedMidiOutputId);
          setCurrentProgram(externalMidiRef.current.getCurrentProgram());
        } else {
          const preferred = await externalMidiRef.current.autoConnectPreferred();
          if (preferred) {
            setSelectedMidiOutputId(preferred.id);
            setCurrentProgram(externalMidiRef.current.getCurrentProgram());
          }
        }
      } else {
        const virtual = await externalMidiRef.current.autoConnectPreferred();
        if (virtual) {
          setMidiOutputs([virtual]);
          setSelectedMidiOutputId(virtual.id);
          setCurrentProgram(externalMidiRef.current.getCurrentProgram());
        } else {
          setSelectedMidiOutputId('');
        }
      }
    } catch (error) {
      setMidiLayerError((error as Error).message || "Failed to initialize MIDI outputs");
    }
  }, [selectedMidiOutputId]);

  const refreshSynthStatus = useCallback(async () => {
    try {
      const status = await invoke<SynthPluginStatus>("get_synth_status");
      setSynthStatus(status);
      setSynthStatusError(null);
    } catch (error) {
      setSynthStatusError((error as Error).message || "Failed to load synth status");
    }
  }, []);

  const refreshVstRack = useCallback(async () => {
    try {
      const rack = await invoke<VstRackInfo>('scan_vst_rack');
      setVstRack(rack);
      setVstRackError(null);
    } catch (error) {
      setVstRackError((error as Error).message || 'Failed to scan VST rack');
    }
  }, []);

  const selectNextVst = useCallback(async () => {
    if(isTauri()){setVstRackError('VST3 host is not yet available in the native graph.');return;}
    try {
      setAutoSynthEnabled(false);
      setAudioLayerMode('external');
      const rack = await invoke<VstRackInfo>('next_vst_in_rack');
      setVstRack(rack);
      setVstRackError(null);
    } catch (error) {
      setVstRackError((error as Error).message || 'Failed to switch to next VST');
    }
  }, []);

  const selectPrevVst = useCallback(async () => {
    if(isTauri()){setVstRackError('VST3 host is not yet available in the native graph.');return;}
    try {
      setAutoSynthEnabled(false);
      setAudioLayerMode('external');
      const rack = await invoke<VstRackInfo>('prev_vst_in_rack');
      setVstRack(rack);
      setVstRackError(null);
    } catch (error) {
      setVstRackError((error as Error).message || 'Failed to switch to previous VST');
    }
  }, []);

  useEffect(() => {
    void refreshSynthStatus();
  }, [refreshSynthStatus]);

  useEffect(() => {
    void refreshVstRack();
  }, [refreshVstRack]);

  useEffect(() => {
    void refreshMidiOutputs();
  }, [refreshMidiOutputs]);

  useEffect(() => {
    if (!canUseExternalMidi || !detectedGenre || !autoPresetEnabled) return;
    (async () => {
      const program = await externalMidiRef.current?.applyGenrePreset(selectedScaleName, detectedGenre);
      if (typeof program === 'number') setCurrentProgram(program);
    })();
  }, [detectedGenre, selectedScaleName, canUseExternalMidi, autoPresetEnabled]);

  useEffect(() => {
    if (!autoSynthEnabled || !suggestedVST[0]) return;
    (async () => {
      try {
        const rack = await invoke<VstRackInfo>('select_vst_by_hint', { hint: suggestedVST[0] });
        setVstRack(rack);
      } catch {
        // keep current synth when hint has no match
      }
    })();
  }, [suggestedVST, autoSynthEnabled]);

  useEffect(() => {
    if (switchingEngineRef.current || audioLayerMode !== 'internal' || !autoInternalPresetEnabled || !detectedGenre) return;
    const nextIndex = mapGenreToInternalPresetIndex(detectedGenre);
    if(nextIndex===toneSettingsRef.current.internalPreset)return;
    const applied = synthRef.current?.setPresetByIndex(nextIndex);
    if (typeof applied === 'number') {
      setInternalPresetIndex(applied);updateToneSettings(s=>({...s,internalPreset:applied}),false);restoreTone("internal",applied);
    }
  }, [audioLayerMode, autoInternalPresetEnabled, detectedGenre]);

  useEffect(() => {
    surgeModeRef.current=isAU(audioLayerMode);
    if(!isTauri()&&deckRef.current[activeTrackRef.current].engine!==audioLayerMode)changeTrackData(activeTrackRef.current,{engine:audioLayerMode});
    if (audioLayerMode !== 'internal')synthRef.current?.stop();
    if (audioLayerMode !== 'external') externalMidiRef.current?.stopAll();
    if (!isAU(audioLayerMode) && surgeRef.current?.isActive()) void surgeRef.current.stop();
    applyTrackMix();
  }, [audioLayerMode,activeTrack]);

  useEffect(() => {
    if (lastAudioLayerRef.current === null) {
      lastAudioLayerRef.current = audioLayerMode;
      return;
    }
    if (lastAudioLayerRef.current !== audioLayerMode) {
      pushTeletype("AUDIO_LAYER", telemetryAudioLayer(audioLayerMode));
      lastAudioLayerRef.current = audioLayerMode;
    }
  }, [audioLayerMode, pushTeletype]);

  const ensureExternalLayerReady = useCallback(async (): Promise<boolean> => {
    if(isTauri())return false;
    setAudioLayerMode('external');
    if (!externalMidiRef.current?.isReady()) {
      await refreshMidiOutputs();
    }
    return Boolean(externalMidiRef.current?.isReady());
  }, [refreshMidiOutputs]);

  useEffect(() => {
    if (isSmartAudioActive && selectedCamelotKey && !canUseExternalMidi && !canUseSurge) {
      const h=harmonyForSound(activeTrackRef.current);const scaleNotes = getMidiScaleNotesForKeyAndScale(h.camelot,h.scale);
      if (scaleNotes && scaleNotes.length > 0) {
        const rootNote = scaleNotes[Math.floor(scaleNotes.length / 2)];
        synthRef.current?.start();
        synthRef.current?.setFrequencyFromMidi(rootNote);
        synthRef.current?.setVolume(0.3);
        setTimeout(() => synthRef.current?.stop(), 200);
      }
    }
  }, [selectedCamelotKey, isSmartAudioActive, canUseExternalMidi, canUseSurge]);

  useEffect(() => {
    if (isSimulating && synthRef.current) {
      const noteX = isLeftHandNotes ? simX : 0.5;
      const filterY = isLeftHandNotes ? simY : 0.5;
      
      // Filter: Y axis
      if (canUseSurge) surgeRef.current?.cutoff(filterY);
      else if (!canUseExternalMidi) {
        synthRef.current.setFilterCutoff(filterY);
      }
      setCurrentFilter(filterY);
      
      if (simPinch) {
        // Pitch: X axis
        const h=harmonyForSound(activeTrackRef.current);const midiNote = quantizePerformanceNote(noteX,h.camelot,h.scale,toneSettingsRef.current.octave,toneSettingsRef.current.range);
        setCurrentNote(midiNote);
        setCurrentNoteName(midiToNoteName(midiNote));
        if (canUseSurge) surgeRef.current?.hold(midiNote,104);
        else if (canUseExternalMidi) {
          externalMidiRef.current?.playLegato(midiNote, 104);
        } else {
          synthRef.current.start();
          synthRef.current.setFrequencyFromMidi(midiNote);
          synthRef.current.setVolume(0.5);
        }
      } else {
        if (canUseSurge) surgeRef.current?.release();
        else if (canUseExternalMidi) {
          externalMidiRef.current?.stopAll();
        } else {
          synthRef.current.stop();
        }
        setCurrentNote(null);
        setCurrentNoteName(null);
      }
      
      setGestureState({
        leftHand: { x: isLeftHandNotes ? simX : 0.5, y: isLeftHandNotes ? simY : 0.5, z: 0, isPinching: false },
        rightHand: { x: isLeftHandNotes ? 0.5 : simX, y: isLeftHandNotes ? 0.5 : simY, z: 0, isPinching: simPinch },
      });
    }
  }, [isSimulating, simY, simX, simPinch, selectedCamelotKey, isLeftHandNotes, canUseExternalMidi, canUseSurge]);

  const handleTrackingError = async (error: unknown) => {
    console.error("[App] Hand tracking error:", error);
    await stopTracking();
    alert("Hand tracking stopped: " + (error instanceof Error ? error.message : String(error)) + "\n\nIf camera access failed, check System Preferences → Privacy → Camera");
  };

  const startTracking = async () => {
    if(cameraStartingRef.current || isTracking)return;
    if (!videoRef.current || !canvasRef.current || !trackerRef.current) {
      console.error("[App] Missing refs");
      return;
    }

    cameraStartingRef.current=true;
    const trace = new StartupTiming('camera');
    const stage = (name: StartupStage, label: string) => { trace.begin(name);setCameraStartup(label); };
    try {
      stage('permission','Checking permission…');
      console.log("[App] Requesting camera permission...");
      
      // Check if permissions API is available
      if (navigator.permissions) {
        try {
          const cameraPermission = await navigator.permissions.query({ name: 'camera' as PermissionName });
          console.log("[App] Camera permission state:", cameraPermission.state);
          cameraPermission.onchange = () => {
            console.log("[App] Camera permission changed:", cameraPermission.state);
          };
        } catch (e) {
          console.log("[App] Permissions query not supported");
        }
      }

      stage('get_user_media','Opening camera…');
      console.log("[App] Calling getUserMedia...");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false
      });
      streamRef.current = stream;
      console.log("[App] Camera stream obtained:", stream.id);

      stage('video_play','Starting video…');
      // Put stream on video element
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      const width = videoRef.current.videoWidth;
      const height = videoRef.current.videoHeight;
      if (width > 0 && height > 0) setFrameSize({ width, height });
      console.log("[App] Video playing");

      stage('model_init','Loading hand model…');
      console.log("[App] Starting hand tracking...");
      await trackerRef.current.initialize(
        videoRef.current,
        canvasRef.current,
        handleGesture,
        (error) => { void handleTrackingError(error); },
        uiStore.activeView !== "performance"
      );
      stage('first_frame','Processing first frame…');
      await trackerRef.current.start();
      trace.finish(true);
      console.log("[App] Tracking started");
      setIsTracking(true);
    } catch (error) {
      trace.finish(false);
      await handleTrackingError(error);
    } finally {cameraStartingRef.current=false;setCameraStartup(null);}
  };

  const stopTracking = async () => {
    // Camera and playback are independent in native mode. Turning the camera
    // off releases only the live gesture, never the saved native patterns.
    if(!nativePlaying.current.size)loopsRef.current.forEach(l=>l.stop());
    if(loopsRef.current[activeTrackRef.current]?.isRecording())finishRecording(activeTrackRef.current);
    endLiveTakeover(activeTrackRef.current);
    trackerRef.current?.stop();
    
    // Stop camera stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    
    setIsTracking(false);
    physicalGestureRef.current={leftHand:null,rightHand:null};setGestureState({ leftHand: null, rightHand: null });
    setCurrentNote(null);
    setCurrentNoteName(null);
    arpRef.current?.setPulseNote(null);
    arpRef.current?.stop();
    if(!nativePlaying.current.has(activeTrackRef.current)){
      if(canUseSurge)surgeRef.current?.panic();
      else if(canUseExternalMidi)externalMidiRef.current?.stopAll();
      else synthRef.current?.stop();
    }
  };

  const startSimulation = () => {
    setIsSimulating(true);
    setIsTracking(false);
  };

  const stopSimulation = () => {
    setIsSimulating(false);
    if(canUseSurge)surgeRef.current?.panic();
    else if (canUseExternalMidi) {
      externalMidiRef.current?.stopAll();
    } else {
      synthRef.current?.stop();
    }
    physicalGestureRef.current={leftHand:null,rightHand:null};setGestureState({ leftHand: null, rightHand: null });
  };

  const handleTestSound = async () => {
    if(canUseSurge)surgeRef.current?.pulse(69,280,108);
    else if (canUseExternalMidi) {
      externalMidiRef.current?.trigger(69, 280, 108);
    } else {
      synthRef.current?.triggerNote(440);
    }
    if (arpRef.current && !arpRef.current.isReady()) {
      await arpRef.current.initialize();
    }
  };

  const playCalibrationNote = (midiNote: number) => {
    if(canUseSurge){surgeRef.current?.pulse(midiNote,320,108);return;}
    if (canUseExternalMidi) {
      externalMidiRef.current?.trigger(midiNote, 320, 108);
      return;
    }
    synthRef.current?.start();
    synthRef.current?.setFrequencyFromMidi(midiNote);
    synthRef.current?.setVolume(0.5);
    setTimeout(() => synthRef.current?.stop(), 500);
  };

  const toggleSmartAudio = async () => {
    if (isSmartAudioActive) {
      smartAudioRef.current?.stop();
      setIsSmartAudioActive(false);
      setIsListening(false);
      setIsBPMTracking(false);
      isBPMTrackingRef.current = false;
      const fallback = tempoModeRef.current === "manual" ? manualBpmRef.current : 120;
      currentBPMRef.current = fallback;
      setCurrentBPM(tempoModeRef.current === "manual" ? fallback : 0);
      setBeatPhase(0);
      setBpmConfidence(0);
      setDetectedKey(null);
      setDetectedNote(null);
      setDetectedNotes([]);
      setScaleCandidates([]);
      pendingKeyRef.current = null;
      setPendingKey(null);
      scaleCandidateRef.current = null;
      scaleCandidateHitsRef.current = 0;
      keyCandidateRef.current = null;
      keyCandidateHitsRef.current = 0;
      feedbackSessionStartedAtRef.current = null;
      lockedBpmRef.current = 120;
    } else {
      if(jamCheck.current.busy||continuousInputStarting.current||autoListen.current?.active){setTrackError('Stop AUTO Listen or wait until CHECK completes before starting continuous input.');return;}
      continuousInputStarting.current=true;
      setDetectedNote(null);
      setDetectedKey(null);
      setDetectedNotes([]);
      setDetectionScore(0);
      pendingKeyRef.current = null;
      feedbackSessionStartedAtRef.current = Date.now();
      feedbackSessionIdRef.current = createFeedbackSessionId();
      
      try{await smartAudioRef.current?.start({
        onBPM: (bpm, beat, confidence) => {
          beatPhaseRef.current = beat;
          const target = Math.min(Math.max(bpm, DEFAULT_BPM_LOCK_POLICY.minBpm), DEFAULT_BPM_LOCK_POLICY.maxBpm);
          smoothedBpmRef.current = smoothedBpmRef.current + (target - smoothedBpmRef.current) * 0.2;
          const observedBpm = smoothedBpmRef.current;
          const locked = nextLockedBpm(
            lockedBpmRef.current,
            observedBpm,
            confidence,
            DEFAULT_BPM_LOCK_POLICY,
          );
          lockedBpmRef.current = locked;
          const displayBpm = Math.round(locked);
          if (tempoModeRef.current === "auto") {
            setCurrentBPM(displayBpm);
            currentBPMRef.current = displayBpm;
          }
          setBeatPhase(beat);
          setBpmConfidence(confidence);
          setIsBPMTracking(true);
          isBPMTrackingRef.current = true;
          if (confidence >= 0.45) {
            const rounded = Math.round(displayBpm / 2) * 2;
            if (lastLoggedBpmRef.current !== rounded) {
              lastLoggedBpmRef.current = rounded;
              pushTeletype("BPM_LOCK", telemetryBpmLock(rounded, confidence));
              void appendSpectralTelemetryEvent(
                JSON.stringify(
                  buildBpmLockTelemetryEvent({
                    bpm: rounded,
                    beatPhase: beat,
                    confidence,
                  }),
                ),
              );
            }
          }
          
          // Key commit now happens immediately in onKey to keep Active key in sync with Detected key.
        },
        onKey: (note, key, allNotes, score) => {
          const normalizedKey = normalizeCamelotKey(key) || selectedCamelotRef.current;
          console.log("[SmartAudio] Key detected:", note, "->", normalizedKey, "score:", score);
          setDetectedNote(note);
          setDetectedKey(normalizedKey);
          setDetectedNotes(allNotes);
          setDetectionScore(score);
          setIsListening(true);
          if (lastLoggedKeyRef.current !== normalizedKey) {
            lastLoggedKeyRef.current = normalizedKey;
            pushTeletype("KEY_DETECT", telemetryKeyDetect(normalizedKey, note, score));
            void appendSpectralTelemetryEvent(
              JSON.stringify(
                buildKeyDetectTelemetryEvent({
                  bpm: currentBPMRef.current || null,
                  beatPhase: beatPhaseRef.current,
                  key: normalizedKey,
                  note,
                  score,
                  confidence: bpmConfidence,
                  detectedNotesCount: allNotes.length,
                }),
              ),
            );
          }
          
          const now = performance.now();
          const commitScale = (scaleName: string, reason: string) => {
            if (scaleName === lastScaleRef.current) return;
            console.log(`[SmartAudio] Scale COMMIT(${reason}):`, lastScaleRef.current, "→", scaleName);
            lastScaleRef.current = scaleName;
            lastScaleCommitAtRef.current = now;
            commitHarmony(detectedHarmony(harmonyRef.current,{scale:scaleName}),true,false);
            pushTeletype("SCALE_COMMIT", telemetryScaleCommit(scaleName, reason));
            const currentBPM = currentBPMRef.current || 120;
            const genreResult = detectGenre(currentBPM, scaleName);
            setDetectedGenre(genreResult.genre);
            setSuggestedVST(genreResult.suggestedVST);
          };

          scaleInferenceRef.current?.ingestNotes(allNotes, now);
          const tonicHint = note ? getNoteSemitone(note) : -1;
          const inference = scaleInferenceRef.current?.infer(
            now,
            currentBPMRef.current || 120,
            {
              tonicHint: tonicHint >= 0 ? tonicHint : null,
              camelotKey: normalizedKey,
            },
          );
          if (inference) {
            setScaleCandidates(inference.top3);
            const top3Label = inference.top3
              .slice(0, 3)
              .map((c) => `${c.name} ${(c.confidence * 100).toFixed(0)}%`)
              .join(" | ");
            if (top3Label && top3Label !== lastTopScaleRef.current) {
              lastTopScaleRef.current = top3Label;
              pushTeletype("SCALE_TOP3", telemetryScaleTop3(top3Label));
              void appendSpectralTelemetryEvent(
                JSON.stringify(
                  buildScaleTop3TelemetryEvent({
                    bpm: currentBPMRef.current || null,
                    beatPhase: beatPhaseRef.current,
                    confidence: bpmConfidence,
                    topScales: inference.top3.map((c) => `${c.name}:${c.confidence.toFixed(3)}`),
                  }),
                ),
              );
            }
          }

          if (scaleModeRef.current === 'auto' && inference) {
            const deterministicCandidate = inference.commitScale;
            if (deterministicCandidate && !isGenericFallbackScale(deterministicCandidate)) {
              commitScale(deterministicCandidate, 'windowed');
            } else if (
              inference.top3.length > 0 &&
              !jepaRequestInFlightRef.current &&
              jepaResolverRef.current
            ) {
              const top1 = inference.top3[0];
              const top2 = inference.top3[1];
              const genericTop = Boolean(top1 && isGenericFallbackScale(top1.name));
              const decision = decideJepaRequest(
                {
                  top1Confidence: top1 ? top1.confidence : null,
                  top2Confidence: top2 ? top2.confidence : null,
                  genericTop,
                  deterministicCandidate,
                  nowMs: now,
                  lastRequestAtMs: jepaLastRequestAtRef.current,
                },
                DEFAULT_JEPA_ARBITRATION_CONFIG,
              );
              const shouldAskJepa = decision.shouldRequest;

              if (shouldAskJepa) {
                jepaLastRequestAtRef.current = now;
                pushTeletype(
                  "JEPA_FALLBACK",
                  telemetryJepa("request", decision.reason, top1?.name, top2?.name),
                );
                jepaRequestInFlightRef.current = true;
                void jepaResolverRef.current
                  .rerankTopCandidates(
                    inference.top3,
                    allNotes,
                    currentBPMRef.current || 120,
                    normalizedKey,
                    undefined,
                    smartAudioRef.current?.getSpectralScaleFeatures() ?? null,
                    {
                      genre: detectedGenreRef.current,
                      bpm: currentBPMRef.current || 120,
                    },
                  )
                  .then((ranked) => {
                    if (!ranked || ranked.length === 0) return;
                    setScaleCandidates(ranked.slice(0, 3));
                    const best = ranked[0];
                    const second = ranked[1];
                    const margin = second ? best.confidence - second.confidence : best.confidence;
                    if (
                      scaleModeRef.current === 'auto'
                      && shouldCommitJepaTopCandidate(best.confidence, margin, DEFAULT_SCALE_COMMIT_POLICY)
                    ) {
                      commitScale(best.name, 'jepa');
                    }
                  })
                  .catch(() => {
                    setJepaStatus('error');
                    pushTeletype("JEPA_FALLBACK", telemetryJepa("error", "resolver_error"));
                  })
                  .finally(() => {
                    jepaRequestInFlightRef.current = false;
                  });
              } else {
                const label = `skip:${decision.reason}`;
                if (lastJepaDecisionRef.current !== label) {
                  lastJepaDecisionRef.current = label;
                  pushTeletype("JEPA_FALLBACK", telemetryJepa("skip", decision.reason));
                }
              }
            }
          }

          if (scaleModeRef.current === 'manual') {
            const currentBPM = currentBPMRef.current || 120;
            const genreResult = detectGenre(currentBPM, selectedScaleRef.current);
            setDetectedGenre(genreResult.genre);
            setSuggestedVST(genreResult.suggestedVST);
          }

          if (keyModeRef.current === 'auto' && normalizedKey !== selectedCamelotRef.current) {
            if (keyCandidateRef.current === normalizedKey) {
              keyCandidateHitsRef.current += 1;
            } else {
              keyCandidateRef.current = normalizedKey;
              keyCandidateHitsRef.current = 1;
            }

            const { requiredHits: requiredKeyHits, requiredHoldMs: requiredKeyHoldMs } = getKeyCommitRequirements(
              score,
              DEFAULT_SCALE_COMMIT_POLICY,
            );
            const enoughKeyEvidence = keyCandidateHitsRef.current >= requiredKeyHits;
            const keyHoldPassed = now - lastKeyCommitAtRef.current >= requiredKeyHoldMs;

            if (enoughKeyEvidence && keyHoldPassed) {
              commitHarmony(detectedHarmony(harmonyRef.current,{camelot:normalizedKey}),true,false);
              if (scaleModeRef.current === 'auto' && !lastScaleRef.current) {
                const mapped = CAMELOT_TO_SCALE[normalizedKey];
                if (mapped) {
                  commitHarmony(detectedHarmony(harmonyRef.current,{scale:mapped}),true,false);
                  lastScaleRef.current = mapped;
                }
              }
              lastKeyCommitAtRef.current = now;
              keyCandidateRef.current = null;
              keyCandidateHitsRef.current = 0;
            }
          } else {
            keyCandidateRef.current = null;
            keyCandidateHitsRef.current = 0;
          }
          
          const predicted = predictNextKey(normalizedKey);
          setPredictedKey(predicted);
        }
      });
      }finally{continuousInputStarting.current=false;}
      setIsSmartAudioActive(true);
    }
  };

  const toggleMasterLoud=async()=>{
    if(!isTauri()||!masterLoudAvailable||switchingEngineRef.current||masterLoudBusyRef.current)return;
    masterLoudBusyRef.current=true;setMasterLoudBusy(true);
    const enabled=!masterLoudRef.current;
    try{await requestMasterLoud(enabled);masterLoudRef.current=enabled;setMasterLoud(enabled);}
    catch(e){setTrackError('Master LOUD: '+String(e));}
    finally{masterLoudBusyRef.current=false;setMasterLoudBusy(false);}
  };
  const updateMasterOutput = (level: number, muted: boolean) => {
    const before=historyBefore(),continuous=muted===masterRef.current.muted;setMasterOutput(level);setMasterMuted(muted);masterRef.current={level,muted};saveDiagnosticMixer(deckRef.current,masterRef.current);applyTrackMix();historyAfter(before,'Master',continuous?'master:level':undefined);
  };

  const setManualTempo = (value: number) => {
    if (!Number.isFinite(value)) return;
    const before=historyBefore(),bpm = clampManualBpm(value);
    arpRef.current?.setBpm(bpm,true);
    manualBpmRef.current = bpm;
    tempoModeRef.current = "manual";
    currentBPMRef.current = bpm;
    setTempoMode("manual");
    setCurrentBPM(bpm);historyAfter(before,'Tempo','tempo');
  };
  const setAutoTempo = () => {
    const before=historyBefore();tempoModeRef.current = "auto";
    setTempoMode("auto");
    const detected = isSmartAudioActive && _isBPMTracking ? Math.round(lockedBpmRef.current ?? 120) : 0;
    currentBPMRef.current = detected || 120;
    setCurrentBPM(detected);historyAfter(before,'Tempo mode');
  };
  const setManualKey=(key:string)=>{
    const before=historyBefore();if(harmonyRef.current.scope==='all'){keyModeRef.current='manual';setKeyMode('manual');}
    commitHarmony(editHarmony(harmonyRef.current,activeTrackRef.current,'camelot',key),true,false);historyAfter(before,'Key');
  };
  const setManualScale=(scale:string)=>{
    const before=historyBefore();if(harmonyRef.current.scope==='all'){scaleModeRef.current='manual';setScaleMode('manual');}
    commitHarmony(editHarmony(harmonyRef.current,activeTrackRef.current,'scale',scale),true,false);historyAfter(before,'Scale');
  };
  const acceptCheckHarmony=(root:string,scale:string)=>{
    const current=harmonyRef.current,next=applyCheckHarmony(current,activeTrackRef.current,root,scale);
    if(next===current)return;
    const before=historyBefore();
    if(current.scope==='all'){keyModeRef.current='manual';scaleModeRef.current='manual';setKeyMode('manual');setScaleMode('manual');}
    commitHarmony(next,true,false);historyAfter(before,'CHECK Harmony');
  };
  const handleCamelotChange=(key:string)=>setManualKey(key);

  const handleLaunchSurge = async () => {
    try {
      await invoke("launch_surge_xt");
      await refreshSynthStatus();
    } catch (error) {
      setSynthStatusError((error as Error).message || "Failed to launch Surge XT");
    }
  };

  const handleOpenPluginFolder = async () => {
    try {
      await invoke("open_plugin_folder");
    } catch (error) {
      setSynthStatusError((error as Error).message || "Failed to open plugin folder");
    }
  };

  const handleSelectMidiOutput = (outputId: string) => {
    if(isTauri()){setMidiLayerError('External MIDI is not supported by the native graph.');return;}
    setAudioLayerMode('external');
    setSelectedMidiOutputId(outputId);
    (async () => {
      await externalMidiRef.current?.setOutputById(outputId);
      setCurrentProgram(externalMidiRef.current?.getCurrentProgram() || 80);
    })();
    setMidiLayerError(null);
  };

  const shiftProgram = (delta: number) => {
    setAutoPresetEnabled(false);
    (async () => {
      const ready = await ensureExternalLayerReady();
      if (!ready) return;
      const program = await externalMidiRef.current?.shiftProgram(delta);
      if (typeof program === 'number') setCurrentProgram(program);
    })();
  };

  const shiftInternalPreset = (delta: number) => {
    if(switchingEngineRef.current)return;
    changeTrackData(activeTrackRef.current,{engine:'internal'});setAudioLayerMode('internal');
    setAutoInternalPresetEnabled(false);
    const next = synthRef.current?.shiftPreset(delta);
    if (typeof next === 'number') {
      setInternalPresetIndex(next);updateToneSettings(s=>({...s,internalPreset:next}));restoreTone('internal',next);
    }
  };

  const selectAudioEngine=async(mode:TrackEngine,voiceIndex?:number)=>{
    if(isTauri()){
      if(mode==='external'){setTrackError('External MIDI is not supported by the native 12-track graph.');return;}
      if(voicePending.current.size||switchingEngineRef.current||!voicesRef.current.length||(mode===deckRef.current[activeTrackRef.current]?.engine&&voiceIndex===undefined))return;
      if(nativeStarting.current||recordPreparing.current||nativePlaying.current.size||loopsRef.current.some(l=>l.isRunning()||l.isRecording())||voicesRef.current.some(v=>v.starting)){setTrackError('Stop playback and recording before changing engines.');return;}
      const id=activeTrackRef.current;switchingEngineRef.current=true;setSurgeBusy(true);setSurgeError(null);setTrackError(null);
      try{
        voicesRef.current.forEach((_,i)=>stopTrackNotes(i));
        await Promise.all(voicesRef.current.flatMap(v=>[v.synth.ready(),v.surge.flush()]));
        const withVoice=(d:TrackData):TrackData=>({...d,engine:mode,tone:voiceIndex===undefined?d.tone:{...d.tone,...(mode==='surge'?{surgePreset:voiceIndex}:mode==='internal'?{internalPreset:voiceIndex}:{dexedPreset:voiceIndex})}});
        const next=deckRef.current.map((d,i)=>i===id?withVoice(d):d);
        const prepared=await prepareNativeLayout(next);
        // Native graph owns the new configuration. Invalidate old wrappers
        // without sending old-graph commands into the replacement.
        voicesRef.current.forEach((v,i)=>{
          const d=next[i];const idx=nativeInternalPreset(d.tone.internalPreset);
          v.synth=new NativeInternalLayer(i,d.engine==='internal',message=>setTrackError('Native Internal '+(i+1)+': '+message));
          const internalTone={...nativeInternalDefaults(idx),...d.tone.patches.internal[String(idx)]};v.synth.adoptPrepared(idx,internalTone);
          v.surge.adoptPrepared(prepared,i);v.liveTone=isAU(d.engine)?{...v.surge.presetDefaults(v.surge.index()),...d.tone.patches[d.engine][String(v.surge.index())]}:internalTone;v.mixKey=undefined;
        });
        // Preserve current mix/harmony edits while the candidate was preparing.
        const committed=deckRef.current.map((d,i)=>i===id?withVoice(d):d);
        const before=historyBefore();deckRef.current=committed;setDeck(committed);historyAfter(before,"Voice / engine");toneSettingsRef.current=committed[id].tone;setToneSettings(committed[id].tone);if(!saveDeck(committed,harmonyRef.current))setTrackError('Engine changed but unable to save deck.');
        const v=voicesRef.current[id];synthRef.current=v.synth;surgeRef.current=v.surge;surgeModeRef.current=isAU(mode);setAudioLayerMode(mode);setSurgeNames(v.surge.names());setSurgePreset(v.surge.index());setInternalPresetIndex(v.synth.getCurrentPresetIndex());liveToneRef.current=v.liveTone;setLiveTone(v.liveTone);setCurrentFilter(v.liveTone.cutoff);setAdsrDebug(v.synth.getCurrentAdsr());applyTrackMix();
      }catch(e){setTrackError('Engine unchanged: '+String(e));applyTrackMix();}
      finally{switchingEngineRef.current=false;setSurgeBusy(false);applyTrackMix();}return;
    }
    if(mode==='dexed'){setTrackError('Dexed requires the native macOS AU host.');return;}
    if(import.meta.env.PROD&&mode!==audioLayerMode){setTrackError('Native Internal preview: engine switching disabled');return;}
    stereoBusRef.current?.resume();
    if(switchingEngineRef.current || voicesRef.current[activeTrackRef.current]?.starting || mode===audioLayerMode)return;
    const id=activeTrackRef.current;
    if(mode==='external'&&(id!==0||loopsRef.current.some((l,i)=>i!==id&&l.isRunning()))){setTrackError('External MIDI is single-track in this preview; use Internal or Surge for Overdub.');return;}
    switchingEngineRef.current=true;setSurgeBusy(true);setSurgeError(null);
    const startup=mode==='surge'?new StartupTiming('surge'):null;
    startup?.begin('engine_switch');
    arpRef.current?.setPulseNote(null);arpRef.current?.stop();
    synthRef.current?.releaseNote();synthRef.current?.setMasterOutput?.(masterOutput,true);externalMidiRef.current?.stopAll();surgeRef.current?.panic();
    try{
      if(mode==='surge'){
        if(!surgeRef.current)throw Error('Surge host is unavailable');
        startup?.begin('host_ready');
        const preferred=toneSettingsRef.current.surgePreset;
        const mix=currentMix()[id];const names=await surgeRef.current.start(mix.level,mix.muted,preferred,toneSettingsRef.current.patches.surge[String(preferred)]??{});
        if(stereoBusRef.current&&stereoBusRef.current.context.state==='running')await surgeRef.current.readyForPlay();
        startup?.finish(true);
        setSurgeNames(names);const idx=surgeRef.current.index();setSurgePreset(idx);updateToneSettings(s=>({...s,surgePreset:idx}));restoreTone('surge',idx);surgeModeRef.current=true;
      }else{
        if(surgeRef.current?.isActive()||surgeModeRef.current)await surgeRef.current?.stop();
        surgeModeRef.current=false;if(mode==='internal')restoreTone('internal',toneSettingsRef.current.internalPreset);
      }
      changeTrackData(id,{engine:mode});voicesRef.current[id].mixKey=undefined;setAudioLayerMode(mode);applyTrackMix();
    }catch(e){startup?.finish(false);setSurgeError(String(e));if(audioLayerMode==="internal")synthRef.current?.setMasterOutput?.(masterOutput,masterMuted);}
    finally{switchingEngineRef.current=false;setSurgeBusy(false);applyTrackMix();}
  };

  async function ensureTrackVoice(id:number){
    const v=voicesRef.current[id],d=deckRef.current[id];if(!v||!isAU(d.engine))return;
    if(v.surge.isActive()){if(stereoBusRef.current?.context.state==='running'){try{await v.surge.readyForPlay();return;}catch{await v.surge.stop();}}else return;}
    if(v.starting){if(activeTrackRef.current===id)setSurgeBusy(true);return v.starting;}
    const active=activeTrackRef.current===id;if(active)setSurgeBusy(true);
    v.starting=(async()=>{
      try{
        const engine=d.engine as 'surge'|'dexed',preset=engine==='dexed'?d.tone.dexedPreset:d.tone.surgePreset,patch=d.tone.patches[engine][String(preset)]??{};
        let names=await v.surge.start(0,true,preset,patch);
        if(stereoBusRef.current?.context.state==='running'){
          try{await v.surge.readyForPlay();}catch{
            await v.surge.stop();names=await v.surge.start(0,true,preset,patch);await v.surge.readyForPlay();
          }
        }
        setTrackError(prev=>prev?.startsWith('Track '+(id+1)+':')||prev?.startsWith('Track '+(id+1)+' Surge:')?null:prev);if(activeTrackRef.current===id)setSurgeError(null);
        v.liveTone={...v.surge.presetDefaults(v.surge.index()),...d.tone.patches[engine][String(v.surge.index())]};v.mixKey=undefined;
        if(activeTrackRef.current===id){setSurgeNames(names);setSurgePreset(v.surge.index());liveToneRef.current=v.liveTone;setLiveTone(v.liveTone);}
      }catch(e){await v.surge.stop();setTrackError('Track '+(id+1)+' Surge: '+String(e));throw e;}
      finally{v.starting=undefined;if(activeTrackRef.current===id)setSurgeBusy(false);applyTrackMix();}
    })();
    return v.starting;
  }
  const selectTrack=async(id:number)=>{
    const prev=activeTrackRef.current;if(id===prev||switchingEngineRef.current||!voicesRef.current[id])return;
    if(deckRef.current[prev].engine==='external'&&loopsRef.current[prev].isRunning()){setTrackError('Stop the external MIDI track before switching tracks.');return;}
    if(loopsRef.current[prev].isRecording())finishRecording(prev);
    endLiveTakeover(prev);
    const old=voicesRef.current[prev];old.liveTone=liveToneRef.current;old.hold=toneOpenRef.current;old.mode=playModeRef.current;
    if(!loopsRef.current[prev].isRunning())stopTrackNotes(prev);
    const v=voicesRef.current[id],data=deckRef.current[id];v.retries=0;v.retryAt=0;
    activeTrackRef.current=id;setActiveTrack(id);setTrackError(null);
    synthRef.current=v.synth;surgeRef.current=v.surge;arpRef.current=v.arp;loopRef.current=loopsRef.current[id];
    toneSettingsRef.current={...data.tone,leftNotes:isLeftHandNotesRef.current};setToneSettings(toneSettingsRef.current);
    arpSettingsRef.current=data.arp;setArpSettings(data.arp);setEffectiveArpRate(resolveArpRate(data.arp,0));setArpGrooveDebug({gate:data.arp.gate,swing:data.arp.swing});
    liveToneRef.current=v.liveTone;setLiveTone(v.liveTone);toneOpenRef.current=v.hold;setToneOpen(v.hold);
    playModeRef.current=v.mode;setPlayMode(v.mode);setInternalPresetIndex(data.tone.internalPreset);
    setSurgeNames(v.surge.names());setSurgePreset(data.engine==='dexed'?data.tone.dexedPreset:data.tone.surgePreset);setSurgeError(null);setCurrentFilter(v.liveTone.cutoff);
    publishTrackNote(id,v.note);surgeModeRef.current=isAU(data.engine);setAudioLayerMode(data.engine);previewUntilRef.current=0;
    applyTrackMix();try{await ensureTrackVoice(id);}catch{}
  };
  const changeTrackMix=(patch:Partial<Pick<TrackData,'level'|'muted'|'solo'>>)=>{const id=activeTrackRef.current;if(patch.level!==undefined)mixerAutomationChange(id,'level',patch.level);if(patch.muted!==undefined)mixerAutomationChange(id,'muted',+patch.muted);if(patch.solo!==undefined){changeTrackData(id,{solo:patch.solo});applyTrackMix();}};
  const nativeConfig=(id:number)=>{
    const d=deckRef.current[id],loop=loopsRef.current[id],snap=loop.snapshot();
    const source=d.sequence??recordSeed.current.get(id);if(!source)return null;
    const length=snap.pendingLength??snap.length;
    const pattern=source.length===length?source:{version:1 as const,length,frames:[...source.frames.filter(f=>f.t<length),...(source.length<length?[{t:source.length,notes:null,fx:null}]:[])]};
    const targetHarmony=trackHarmony(harmonyRef.current,id);
    const controls={key:targetHarmony.camelot,scale:targetHarmony.scale,octave:d.tone.octave,range:d.tone.range,bpm:currentBPMRef.current||120,arp:d.arp,seed:id+1};
    return {pattern,source,controls,harmony:targetHarmony,harmonySignature:harmonySignature(targetHarmony),signature:JSON.stringify({length,...controls})};
  };
  const nativeSend=(command:Record<string,unknown>)=>invoke<{ok:boolean;frame?:number}>('pulse_transport_action',{command});
  const nativeStop=(id:number)=>{
    const a=nativePlaying.current.get(id);if(!a)return;
    endLiveTakeover(id,false);pendingPunch.current.delete(id);recordSeed.current.delete(id);nativePlaying.current.delete(id);loopsRef.current[id]?.setNativePlayback(false);
    void nativeSend({op:'transport_stop',track:id,epoch:a.epoch}).catch(e=>setTrackError('Native Stop: '+e));
    if(!nativePlaying.current.size){clearCountIn();restartAutoPlayback(null);nativeSessionOrigin.current=null;nativeTempo.current=null;if(autoTake.current)finishAutoTake();}
  };
  const nativeStart=async(ids:number[],recordId?:number)=>{
    if(!isTauri())return;
    if(switchingEngineRef.current)throw Error('Engine is changing; wait before playback');
    if(nativeStarting.current)throw Error('Native transport is starting');
    nativeStarting.current=true;const startGeneration=++nativeStartGeneration.current;
    const started:number[]=[];
    nativeStartingLanes.current=new Set(ids.filter(id=>!nativePlaying.current.has(id)));
    try{
      // Flush existing free-play notes before handing this lane to the native
      // clock. Camera frames cannot enqueue another direct note during handoff.
      for(const id of nativeStartingLanes.current)stopTrackNotes(id);
      await Promise.all([...nativeStartingLanes.current].flatMap(id=>[voicesRef.current[id].synth.ready(),voicesRef.current[id].surge.flush()]));
      // Cold Mix Play: build every plan first, then send exactly one native
      // transaction. The host chooses its common sample origin AFTER staging.
      if(nativeSessionOrigin.current===null&&recordId===undefined){
        const candidates=ids.flatMap(id=>{if(nativePlaying.current.has(id))return [];const d=nativeConfig(id);if(!d)return [];if(deckRef.current[id].engine==='external')throw Error('External MIDI not supported by native clock preview');return [{id,d,plan:planRelativeCycle(d.pattern,d.controls),epoch:++nativeEpoch.current}];});
        if(!candidates.length)return;
        const autoPlay=!!timelineRef.current&&autoEnabled.current&&!autoTake.current;
        if(autoPlay){applyTrackMix();await autoDrain.current;if(autoSentRevision.current!==autoRevision.current)throw Error('Mixer automation preflight failed');}
        if(startGeneration!==nativeStartGeneration.current)throw Error('Native start canceled');
        const result=await invoke<{ok:boolean;frame:number;armedFrame:number;countInFrames:number;rate:number;tracks:number[]}>('pulse_transport_action',{command:{op:'transport_batch_start',countIn:countInRef.current,autoPlay,plans:candidates.map(({id,epoch,plan})=>({track:id,epoch,...plan}))}});
        const valid=result.ok&&result.rate===48000&&Number.isFinite(result.frame)&&Number.isFinite(result.armedFrame)&&result.frame>=result.armedFrame&&Array.isArray(result.tracks)&&result.tracks.length===candidates.length&&candidates.every(c=>result.tracks.includes(c.id));
        if(!valid||startGeneration!==nativeStartGeneration.current){await Promise.all(candidates.map(c=>nativeSend({op:'transport_stop',track:c.id,epoch:c.epoch}).catch(()=>{})));throw Error(valid?'Native start canceled':'Native batch acknowledgement invalid');}
        const origin=result.frame,bpm=candidates[0].plan.bpm;
        nativeSessionOrigin.current=origin;nativeTempo.current={frame:origin,step:0,bpm,pendingUntil:0};if(autoTake.current)autoTake.current.start(origin);restartAutoPlayback(origin);
        if(result.countInFrames>0){countInTarget.current={start:origin,frames:result.countInFrames};setCountInBeat(4);}else clearCountIn();
        for(const {id,d,plan,epoch} of candidates){
          nativePlaying.current.set(id,{epoch,firstEpoch:epoch,signature:d.signature,pattern:d.source,busy:false,harmonySignature:d.harmonySignature,audibleHarmony:d.harmony,sentHarmonies:new Map([[epoch,d.harmony]])});
          loopsRef.current[id].setNativePlayback(true);loopsRef.current[id].seedNativePhase(0,0,plan.bpm,performance.now()+Math.max(0,(origin-result.armedFrame)/48));started.push(id);
        }
        return;
      }
      const c=await nativeSend({op:'transport_clock'});if(startGeneration!==nativeStartGeneration.current)throw Error('Native start canceled');if(typeof c.frame!=='number')throw Error('No native sample clock');
      const fresh=nativeSessionOrigin.current===null,origin=nativeSessionOrigin.current??c.frame+12288;
      if(fresh){nativeSessionOrigin.current=origin;if(autoTake.current)autoTake.current.start(origin);restartAutoPlayback(origin);nativeTempo.current={frame:origin,step:0,bpm:currentBPMRef.current||120,pendingUntil:0};}
      for(const id of ids){
        if(nativePlaying.current.has(id))continue;
        const d=nativeConfig(id);if(!d)continue;
        if(deckRef.current[id].engine==='external')throw Error('External MIDI not supported by native clock preview');
        const plan=planRelativeCycle(d.pattern,d.controls);
        const clock=nativeTempo.current??{frame:origin,step:0,bpm:plan.bpm,pendingUntil:0};
        // A new lane joins at its next cycle boundary on the common musical grid.
        const relative=clock.step+Math.max(0,(c.frame+12288-clock.frame)*clock.bpm/720000);
        const targetStep=id===recordId?Math.ceil(relative):Math.ceil(relative/plan.length)*plan.length;
        const startFrame=fresh?origin:Math.round(clock.frame+(targetStep-clock.step)*720000/clock.bpm);
        const epoch=++nativeEpoch.current;
        const initialPhase=!fresh&&id===recordId?targetStep%plan.length:0;
        await nativeSend({op:'transport_plan',track:id,epoch,startFrame,initialPhase,...plan});
        if(startGeneration!==nativeStartGeneration.current){await nativeSend({op:'transport_stop',track:id,epoch});throw Error('Native start canceled');}
        nativePlaying.current.set(id,{epoch,firstEpoch:epoch,signature:d.signature,pattern:d.source,busy:false,harmonySignature:d.harmonySignature,audibleHarmony:d.harmony,sentHarmonies:new Map([[epoch,d.harmony]])});
        loopsRef.current[id].setNativePlayback(true);loopsRef.current[id].seedNativePhase(initialPhase,0,plan.bpm,performance.now()+Math.max(0,(startFrame-c.frame)/48));started.push(id);
      }
    }catch(e){started.forEach(nativeStop);throw e;}finally{nativeStartingLanes.current.clear();nativeStarting.current=false;}
  };
  const refreshNativePlans=()=>{
    const clock=nativeTempo.current,bpm=currentBPMRef.current||120;
    if(nativeStarting.current||countInTarget.current||nativeTempoBusy.current||nativeHarmonyBusy.current||!nativePlaying.current.size)return;
    if(clock&&performance.now()<clock.pendingUntil)return;
    if(clock&&clock.bpm!==bpm){
      nativeTempoBusy.current=true;
      void (async()=>{
        const now=await nativeSend({op:'transport_clock'});if(typeof now.frame!=='number')throw Error('No native sample clock');
        if(nativeTempo.current!==clock||!nativePlaying.current.size)return;
        const step=clock.step+Math.ceil(Math.max(0,(now.frame+24000-clock.frame)*clock.bpm/720000));
        const at=Math.round(clock.frame+(step-clock.step)*720000/clock.bpm);
        for(const [id,a] of nativePlaying.current){
          const d=nativeConfig(id);if(!d)continue;
          const plan=planRelativeCycle(d.pattern,{...d.controls,bpm}),epoch=++nativeEpoch.current;
          a.epoch=epoch;a.busy=true;a.sentHarmonies.set(epoch,d.harmony);
          await nativeSend({op:'transport_plan',track:id,epoch,startFrame:at,...plan});
          if(nativePlaying.current.get(id)!==a)continue;
          a.signature=JSON.stringify({length:d.pattern.length,...d.controls,bpm});a.pattern=d.source;a.busy=false;
          a.harmonySignature=d.harmonySignature;if(harmonySignature(a.audibleHarmony)!==d.harmonySignature||a.pendingHarmony)a.pendingHarmony={epoch,harmony:d.harmony};if(pendingPunch.current.get(id)===null)pendingPunch.current.set(id,epoch);
        }
        if(nativeTempo.current===clock)nativeTempo.current={frame:at,step,bpm,pendingUntil:performance.now()+Math.max(0,(at-now.frame)/48)+100};
      })().catch(e=>{setTrackError('Native tempo update failed; playback stopped: '+e);stopDeck();}).finally(()=>{nativeTempoBusy.current=false;});
      return;
    }
    // Schedule every affected harmony change at the SAME future beat. The
    // local loop lengths may differ; a cycle-boundary swap per lane would
    // otherwise leave different keys sounding for several measures.
    const changed=[...nativePlaying.current].filter(([id,a])=>nativeConfig(id)?.harmonySignature!==a.harmonySignature);
    if(changed.length&&clock){
      if(changed.some(([,a])=>a.busy))return;
      nativeHarmonyBusy.current=true;
      void (async()=>{
        const now=await nativeSend({op:'transport_clock'});if(typeof now.frame!=='number')throw Error('Native harmony clock unavailable');
        if(nativeTempo.current!==clock)return;
        const batch=changed.flatMap(([id,a])=>{
          const d=nativeConfig(id);return nativePlaying.current.get(id)===a&&d&&d.harmonySignature!==a.harmonySignature?[{id,a,d,plan:planRelativeCycle(d.pattern,d.controls)}]:[];
        });
        const at=nextHarmonyBoundary(clock,now.frame,Math.max(12000,batch.length*2400));
        for(const {id,a,d,plan} of batch){
          if(nativePlaying.current.get(id)!==a)continue;
          const epoch=++nativeEpoch.current;
          a.epoch=epoch;a.busy=true;a.sentHarmonies.set(epoch,d.harmony);
          await nativeSend({op:'transport_plan',track:id,epoch,startFrame:at,...plan});
          if(nativePlaying.current.get(id)!==a)continue;
          a.signature=d.signature;a.pattern=d.source;a.harmonySignature=d.harmonySignature;
          a.pendingHarmony={epoch,harmony:d.harmony};a.busy=false;
          if(pendingPunch.current.get(id)===null)pendingPunch.current.set(id,epoch);
        }
      })().catch(e=>{setTrackError('Native harmony update failed; playback stopped: '+e);stopDeck();}).finally(()=>{nativeHarmonyBusy.current=false;});
      return;
    }
    for(const [id,a] of nativePlaying.current){
      if(a.busy||a.pendingHarmony)continue;
      const d=nativeConfig(id),punch=pendingPunch.current.get(id)===null;
      if(!d||!punch&&a.pattern===d.source&&a.signature===d.signature)continue;
      const plan=planRelativeCycle(d.pattern,d.controls),epoch=++nativeEpoch.current;
      a.busy=true;a.epoch=epoch;a.sentHarmonies.set(epoch,d.harmony);
      void (async()=>{
        // A recorded replacement is installed at a future render boundary
        // while maintaining current musical phase, never restart the loop.
        const clock=punch?await nativeSend({op:'transport_clock'}):null;
        if(nativePlaying.current.get(id)!==a)return;
        if(punch&&typeof clock?.frame!=='number')throw Error('Native punch clock unavailable');
        const startFrame=punch?Math.round(clock!.frame!+2048):0;
        await nativeSend({op:'transport_plan',track:id,epoch,startFrame,...plan});
        if(nativePlaying.current.get(id)!==a)return;
        a.signature=d.signature;a.pattern=d.source;
        if(punch&&pendingPunch.current.get(id)===null)pendingPunch.current.set(id,epoch);
      })().catch(e=>setTrackError('Native plan: '+e)).finally(()=>{a.busy=false;});
    }
  };
  const startDeckPlay=async(allowed:()=>boolean=()=>true)=>{
    if(switchingEngineRef.current||!voicesRef.current.length||deckPlayPreparing.current||nativeStarting.current)return false;
    deckPlayPreparing.current=true;const requestedGeneration=nativeStartGeneration.current;
    try{
      stereoBusRef.current?.resume();
      const id=activeTrackRef.current,loops=loopsRef.current;voicesRef.current.forEach(v=>{v.retries=0;v.retryAt=0;});
      if(loops[id]?.isRecording()){finishRecording(id);return true;}
      const existing=loops.some(l=>l.isRunning());
      const targets=existing?[id]:deckRef.current.map((_,i)=>i);
      const lanes=targets.filter(i=>deckRef.current[i].sequence);if(!lanes.length)return false;
      try{await Promise.all(lanes.map(ensureTrackVoice));await Promise.all(lanes.map(i=>voicesRef.current[i].synth.ready()));await Promise.all(lanes.filter(i=>isAU(deckRef.current[i].engine)).map(i=>voicesRef.current[i]?.surge.readyForPlay()));}catch(e){setTrackError(String(e));return false;}
      // Stop / cancel before the native submission must defeat pending preflight.
      if(requestedGeneration!==nativeStartGeneration.current||!allowed())return false;
      try{await nativeStart(targets.filter(i=>deckRef.current[i].sequence&&!loops[i].isRunning()));}catch(e){setTrackError(String(e));return false;}
      if(!existing)sharedRef.current?.reset();
      for(const i of targets)if(deckRef.current[i].sequence&&!loops[i].isRunning())loops[i].startPlay(true);
      applyTrackMix();return true;
    }finally{deckPlayPreparing.current=false;if(!nativePlaying.current.size&&autoTake.current?.origin===null&&!loopsRef.current.some(l=>l.isRunning()))finishAutoTake(true);}
  };
  const toggleMixerRecord=()=>{
    if(autoTake.current){finishAutoTake();return;}
    if(switchingEngineRef.current||!isReady||!voicesRef.current.length)return;
    const stopped=!nativePlaying.current.size&&!nativeStarting.current&&!deckPlayPreparing.current&&!recordPreparing.current&&!loopsRef.current.some(l=>l.isRunning()||l.isRecording());
    if(stopped&&!deckRef.current.some(t=>t.sequence)){setTrackError('Record at least one pattern before starting mixer automation.');return;}
    const take=new GlobalAutomationTake();autoTake.current=take;
    if(nativePlaying.current.size&&nativeFrame()!==undefined)take.start(Math.max(nativeFrame()!,nativeSessionOrigin.current??0));
    autoKey.current='';applyTrackMix();
    if(stopped)void startDeckPlay(()=>autoTake.current===take).then(ok=>{if(!ok&&autoTake.current===take&&!nativePlaying.current.size)finishAutoTake(true);});
  };
  const finishRecording=(id:number,stopping=false)=>{
    const loop=loopsRef.current[id];if(!loop?.isRecording())return;
    if(stopping){loop.stop();return;}
    if(nativePlaying.current.has(id))pendingPunch.current.set(id,null);
    loop.startPlay(true);applyTrackMix();
  };
  const startDeckRecord=async()=>{
    stereoBusRef.current?.resume();
    const id=activeTrackRef.current,loop=loopsRef.current[id];if(!loop||recordPreparing.current||switchingEngineRef.current)return;
    if(loop.isRecording()){finishRecording(id);return;}
    if(pendingPunch.current.has(id)||loop.snapshot().pendingLength!==undefined){setTrackError('Wait for the pending length/recorded plan to reach the native clock');return;}
    const initial=()=>captureRoles(physicalGestureRef.current,isLeftHandNotesRef.current,toneOpenRef.current);
    const begin=()=>{
      if(jamGrants.current.delete(id)){refreshJamGrants(n=>n+1);cancelRevokedCheck();}
      loop.startRecord(initial(),true);
      if(nativePlaying.current.has(id)&&!liveTakeover.current.has(id)){
        liveTakeover.current.set(id,{misses:0,last:''});setLiveTrack(id);sendLive(id,1);
        handleGesture(physicalGestureRef.current,false,id);
      }
      applyTrackMix();
    };
    // No awaiting, no stop or note retrigger while auditioning a playing lane.
    if(nativePlaying.current.has(id)){begin();return;}
    const existing=loopsRef.current.some(l=>l.isRunning());
    const others=existing?[]:deckRef.current.map((t,i)=>i!==id&&t.sequence?i:-1).filter(i=>i>=0);
    recordPreparing.current=true;
    const startGeneration=nativeStartGeneration.current;
    try{
      const lanes=[id,...others];
      await Promise.all(lanes.map(ensureTrackVoice));
      await Promise.all(lanes.map(i=>voicesRef.current[i].synth.ready()));
      await Promise.all(lanes.filter(i=>isAU(deckRef.current[i].engine)).map(i=>voicesRef.current[i]?.surge.readyForPlay()));
      if(startGeneration!==nativeStartGeneration.current||id!==activeTrackRef.current)return;
      if(isTauri()){
        if(!deckRef.current[id].sequence)recordSeed.current.set(id,{version:1,length:loop.snapshot().length,frames:[]});
        await nativeStart(lanes,id);
      }
      if(id!==activeTrackRef.current){nativeStop(id);return;}
      if(!existing)sharedRef.current?.reset();
      for(const i of others)loopsRef.current[i].startPlay(true);
      begin();
    }catch(e){recordSeed.current.delete(id);setTrackError(String(e));}finally{recordPreparing.current=false;}
  };
  const stopDeck=()=>{if(switchingEngineRef.current)return;clearCountIn();if(autoTake.current)finishAutoTake();restartAutoPlayback(null);setTrackError(current=>current==='Stop playback before changing the Dexed voice.'?null:current);nativeStartGeneration.current++;loopsRef.current.forEach((l,id)=>{if(l.isRecording())finishRecording(id,true);});[...nativePlaying.current.keys()].forEach(nativeStop);loopsRef.current.forEach(l=>l.stop());voicesRef.current.forEach((_,i)=>stopTrackNotes(i));applyTrackMix();};
  const openMixer=()=>{void invoke('open_mixer').catch(e=>setTrackError(String(e)));};
  const openVoice=()=>{void invoke('open_voice').catch(e=>setTrackError(String(e)));};
  const playMixerTrack=async(id:number)=>{
    const loop=loopsRef.current[id];if(!loop||loop.isRunning()||!deckRef.current[id]?.sequence||switchingEngineRef.current)return;
    if(deckRef.current[id].engine==='external'){setTrackError('External MIDI is single-track.');return;}
    stereoBusRef.current?.resume();
    try{await ensureTrackVoice(id);if(isAU(deckRef.current[id].engine))await voicesRef.current[id]?.surge.readyForPlay();}catch(e){setTrackError(String(e));return;}
    try{await nativeStart([id]);}catch(e){setTrackError(String(e));return;}
    if(!loopsRef.current.some(l=>l.isRunning()))sharedRef.current?.reset();
    loop.startPlay(true);applyTrackMix();
  };
  const toggleJamTrack=()=>{
    const id=activeTrackRef.current,d=deckRef.current[id],loop=loopsRef.current[id];
    if(jamGrants.current.has(id)){const owned=ownsJamTrack(jamGrants.current,id,d?.sequence??null);jamGrants.current.delete(id);refreshJamGrants(n=>n+1);cancelRevokedCheck();if(owned)return;}
    if(!d||!loop){setTrackError('Choose a stopped track for MCP.');return;}
    const stopped=!loop.isRunning()&&!loop.isRecording()&&!nativePlaying.current.has(id)&&!nativeStarting.current&&!recordPreparing.current&&!deckPlayPreparing.current&&!switchingEngineRef.current;
    try{grantJamTrack(jamGrants.current,id,d.sequence,stopped);refreshJamGrants(n=>n+1);setTrackError(null);}catch(error){setTrackError((error as Error).message);}
  };
  const requireJamTrack=(id:number)=>{
    if(!ownsJamTrack(jamGrants.current,id,deckRef.current[id]?.sequence??null))throw Error('Track is not assigned to MCP, or was edited by the musician');
    if(switchingEngineRef.current||nativeStarting.current||recordPreparing.current||deckPlayPreparing.current||autoTake.current)throw Error('PULSE transport is busy; retry after it settles');
    return deckRef.current[id];
  };
  jamBridge.current=async(raw)=>{
    const c=parseJamRequest(raw);
    if(!isReady||voicesRef.current.length!==12)throw Error('PULSE is not ready');
    if(c.op==='state'){
      if(!deckRef.current.some((d,id)=>ownsJamTrack(jamGrants.current,id,d.sequence)))return {enabled:false,hint:'Select a stopped track, click MCP in PULSE'};
      const initialCheck=jamCheck.current.snapshot;
      let freshClock:OutputClock|undefined;
      if(initialCheck.rhythm)try{freshClock=await invoke<OutputClock>('pulse_transport_action',{command:{op:'transport_clock'}});}catch{}
      let loudStatus:Record<string,unknown>|null=null;
      try{loudStatus=await invoke<Record<string,unknown>>('pulse_transport_action',{command:{op:'master_loud_status'}});}catch{}
      // A local timestamp pair is advisory only, never a scheduling permission.
      const check=jamCheck.current.snapshot;
      if(!deckRef.current.some((d,id)=>ownsJamTrack(jamGrants.current,id,d.sequence)))return {enabled:false,hint:'Select a stopped track, click MCP in PULSE'};
      return {enabled:true,master:{level:masterRef.current.level,muted:masterRef.current.muted,meter:nativeMeter.current?.master??null,loud:loudStatus},bpm:currentBPMRef.current||120,harmony:harmonyRef.current.global,clockFrame:nativeFrame()??null,grid:{stepsPerBeat:4,beatsPerBar:4,source:'native sequencer; external rhythm advisory, no acoustic phase lock',anchor:nativeTempo.current},activeTrack:activeTrackRef.current+1,check:{...check,rhythmFreshAtRead:rhythmFreshAtClock(check.rhythm??undefined,freshClock)},autoListen:autoListen.current?.snapshot??initialAutoListen(),tracks:deckRef.current.map((d,id)=>{
        const h=trackHarmony(harmonyRef.current,id),actual=harmonyForSound(id),loop=loopsRef.current[id]?.snapshot();
        return {track:id+1,owned:ownsJamTrack(jamGrants.current,id,d.sequence),empty:!d.sequence,mode:loop?.mode??'idle',step:loop?.step??0,length:loop?.length??16,cycle:loop?.cycle??0,harmony:h,tonic:CAMELOT_TO_KEY[h.camelot],soundingHarmony:{...actual,tonic:CAMELOT_TO_KEY[actual.camelot]},engine:d.engine,level:d.level,muted:d.muted,playable:ownsJamTrack(jamGrants.current,id,d.sequence)?performanceNotes(h.camelot,h.scale,d.tone.octave,d.tone.range):undefined};
      })};
    }
    const id=c.track,d=requireJamTrack(id),loop=loopsRef.current[id];if(!loop)throw Error('Track unavailable');
    if(c.op==='check')return startCheck(c.kind,{source:'mcp',track:id+1});
    if(c.op==='voices'||c.op==='voice'){
      const v=voicesRef.current[id];if(!v||d.engine==='external')throw Error('Track voice unavailable');
      await ensureTrackVoice(id);requireJamTrack(id);
      const list=d.engine==='internal'?v.synth.getPresetNames().map((name,index)=>({index,name,category:'Internal'})):v.surge.voiceCatalog().filter(e=>!requiresAudioInput(e)).map(({index,name,category})=>({index,name,category}));
      const current=d.engine==='surge'?d.tone.surgePreset:d.engine==='dexed'?d.tone.dexedPreset:d.tone.internalPreset;
      if(c.op==='voices')return {track:id+1,engine:d.engine,current,voices:list.slice(0,3500)};
      if(!list.some(e=>e.index===c.index))throw Error('Voice unavailable or requires audio input');
      if(current===c.index)return {track:id+1,voice:current};
      if(nativePlaying.current.has(id)&&d.engine==='surge'&&v.surge.supportsLiveVoice()){
        await queueLiveVoice(id,c.index);const pending=voicePending.current.get(id);if(!pending&&deckRef.current[id].tone.surgePreset!==c.index)throw Error('Voice selection failed');return {track:id+1,queued:c.index};
      }
      if(nativePlaying.current.size||loopsRef.current.some(l=>l.isRunning()||l.isRecording())||activeTrackRef.current!==id)throw Error('For idle voice selection, select the assigned track and stop all playback; live Surge switch is only for its own playing lane');
      await selectAudioEngine(d.engine,c.index);
      const after=deckRef.current[id].tone,selected=d.engine==='surge'?after.surgePreset:d.engine==='dexed'?after.dexedPreset:after.internalPreset;
      if(selected!==c.index)throw Error('Voice selection failed');return {track:id+1,voice:selected};
    }
    if(c.op==='load'){
      if(!canReplaceJamPattern(jamGrants.current,id,d.sequence,!loop.isRunning()&&!loop.isRecording()&&!nativePlaying.current.has(id)))throw Error('Stop only this agent track before replacing pattern');
      const h=trackHarmony(harmonyRef.current,id),pattern=makeJamPattern(c.length,c.notes,performanceNotes(h.camelot,h.scale,d.tone.octave,d.tone.range));
      const before=historyBefore();loop.loadPattern(pattern,c.length);changeTrackData(id,{sequence:pattern,length:c.length},false);jamGrants.current.set(id,pattern);historyAfter(before,'MCP pattern · Track '+(id+1));
      if(!saveDeck(deckRef.current,harmonyRef.current,timelineRef.current))setTrackError('MCP pattern in memory; save project.');
      return {track:id+1,length:pattern.length,frames:pattern.frames.length};
    }
    if(c.op==='harmony'){
      if(loop.isRecording())throw Error('Cannot change harmony while recording');
      commitHarmony(setJamHarmony(harmonyRef.current,id,c.camelot,c.scale));return {track:id+1,harmony:trackHarmony(harmonyRef.current,id)};
    }
    if(c.op==='stop'){
      if(loop.isRecording())throw Error('Human recording is running');
      nativeStop(id);loop.stop();stopTrackNotes(id);applyTrackMix();return {track:id+1,mode:'idle'};
    }
    if(c.op==='play'){
      // This opt-in is intentionally gated until live device/loopback evidence
      // establishes acoustic alignment. Do not silently fall back to native playback.
      if(c.externalCheckRequestId!==undefined)throw Error('External beat entry is advisory only: device alignment not proven. No track started; use native-grid play explicitly.');
      if(loop.isRunning()||loop.isRecording()||!d.sequence||d.engine==='external')throw Error('Track cannot be started');
      await ensureTrackVoice(id);if(isAU(d.engine))await voicesRef.current[id]?.surge.readyForPlay();
      requireJamTrack(id);await nativeStart([id]);
      if(!ownsJamTrack(jamGrants.current,id,deckRef.current[id].sequence)){nativeStop(id);throw Error('MCP assignment revoked during launch');}
      if(!loopsRef.current.some(l=>l.isRunning()))sharedRef.current?.reset();
      loop.startPlay(true);applyTrackMix();return {track:id+1,mode:'playing',scheduled:true};
    }
    throw Error('Unknown Jam MCP command');
  };
  useEffect(()=>{
    if(!isTauri())return;
    const unlisten=listen<{id:number;request:unknown}>('pulse-jam-request',e=>{
      const {id,request}=e.payload;
      void (async()=>{
        try{if(!jamBridge.current)throw Error('PULSE bridge not ready');const result=await jamBridge.current(request);await invoke('jam_reply',{id,response:{ok:true,result}});}
        catch(error){await invoke('jam_reply',{id,response:{ok:false,error:String(error)}}).catch(()=>{});}
      })();
    });
    return()=>{void unlisten.then(fn=>fn());};
  },[]);
  type LiveVoiceInfo={ok:boolean;serial:number;voice:number;pending:number;toneDefaults?:Partial<ToneValues>;queued?:number};
  const reconcileVoice=(id:number,result:LiveVoiceInfo)=>{
    const d=deckRef.current[id],v=voicesRef.current[id];if(!d||!v||d.engine!=='surge'||!result.ok||!Number.isInteger(result.voice)||!v.surge.name(result.voice))return;
    if(result.voice!==d.tone.surgePreset){
      v.surge.adoptLiveVoice(result.voice,result.toneDefaults??{});
      const tone={...d.tone,surgePreset:result.voice};const values={...v.surge.presetDefaults(result.voice),...tone.patches.surge[String(result.voice)]};
      changeTrackData(id,{tone});v.liveTone=values;v.fxAt=0;
      if(id===activeTrackRef.current){toneSettingsRef.current=tone;setToneSettings(tone);setSurgePreset(result.voice);liveToneRef.current=values;setLiveTone(values);setCurrentFilter(values.cutoff);}
      if(!saveDeck(deckRef.current,harmonyRef.current))setTrackError('Voice changed but unable to save deck.');
    }
  };
  const queueLiveVoice=async(id:number,index:number)=>{
    if(voicePending.current.get(id)?.preparing||!nativePlaying.current.has(id)||!voicesRef.current[id]?.surge.supportsLiveVoice())return;
    const serial=++voiceSerial.current;const item={index,serial,preparing:true};voicePending.current.set(id,item);publishVoicePending(n=>n+1);setTrackError(null);
    try{
      const result=await invoke<LiveVoiceInfo>('pulse_transport_action',{command:{op:'voice_prepare',track:id,index,serial,patch:deckRef.current[id].tone.patches.surge[String(index)]??{}}});
      if(voicePending.current.get(id)!==item)return;reconcileVoice(id,result);item.preparing=false;
      if(result.pending!==serial)voicePending.current.delete(id);publishVoicePending(n=>n+1);
    }catch(e){if(voicePending.current.get(id)===item){try{const result=await invoke<LiveVoiceInfo>('pulse_transport_action',{command:{op:'voice_status',track:id}});reconcileVoice(id,result);}catch{}voicePending.current.delete(id);publishVoicePending(n=>n+1);setTrackError('Voice request failed: '+String(e));}}
  };
  const cancelLiveVoice=async(id:number)=>{
    const item=voicePending.current.get(id);if(!item||item.preparing)return;item.preparing=true;publishVoicePending(n=>n+1);
    try{const result=await invoke<LiveVoiceInfo>('pulse_transport_action',{command:{op:'voice_cancel',track:id}});if(voicePending.current.get(id)===item){reconcileVoice(id,result);voicePending.current.delete(id);publishVoicePending(n=>n+1);}}
    catch(e){item.preparing=false;publishVoicePending(n=>n+1);setTrackError('Unable to cancel voice: '+String(e));}
  };
  const pollLiveVoices=async()=>{
    if(voicePolling.current||!voicePending.current.size)return;voicePolling.current=true;
    try{for(const [id,item] of voicePending.current){if(item.preparing)continue;
      try{const result=await invoke<LiveVoiceInfo>('pulse_transport_action',{command:{op:'voice_status',track:id}});if(voicePending.current.get(id)!==item||item.preparing)continue;reconcileVoice(id,result);if(result.pending!==item.serial){voicePending.current.delete(id);publishVoicePending(n=>n+1);}}
      catch(e){if(voicePending.current.get(id)===item){voicePending.current.delete(id);publishVoicePending(n=>n+1);setTrackError('Voice status: '+String(e));}}
    }}finally{voicePolling.current=false;}
  };
  const voiceState=():VoiceSnapshot=>{
    const track=activeTrackRef.current,d=deckRef.current[track],v=voicesRef.current[track];
    const engine=d.engine,current=engine==='surge'?d.tone.surgePreset:engine==='dexed'?d.tone.dexedPreset:d.tone.internalPreset;
    const entries=engine==='external'?[]:isAU(engine)?(v?.surge.voiceCatalog()??[]):(v?.synth.getPresetNames()??internalPresetNames).map((name,index)=>({index,id:'internal:'+index,name,category:'Internal',bank:'PULSE'}));
    const pending=voicePending.current.get(track);return {track,engine,current,entries,liveSwitch:engine==='surge'&&nativePlaying.current.has(track)&&!!v?.surge.supportsLiveVoice(),pending:pending?.index??null,busy:switchingEngineRef.current||surgeBusy||!!pending?.preparing,playing:Boolean(nativeStarting.current||recordPreparing.current||nativePlaying.current.size||loopsRef.current.some(l=>l.isRunning()||l.isRecording())),error:trackError};
  };
  voiceBridge.current={
    key:()=>{const track=activeTrackRef.current,d=deckRef.current[track],v=voicesRef.current[track];return JSON.stringify([track,d.engine,d.tone.surgePreset,d.tone.dexedPreset,d.tone.internalPreset,v?.surge.catalogSize(),v?.synth.getPresetNames().length,switchingEngineRef.current,surgeBusy,nativePlaying.current.size,voicePending.current.get(track),Boolean(nativeStarting.current||recordPreparing.current||loopsRef.current.some(l=>l.isRunning()||l.isRecording())),trackError]);},
    snapshot:voiceState,
    dispatch:c=>{
      if(c.op==='ready'){voiceConnected.current=true;return;}
      if(c.op==='track'){void selectTrack(c.track);return;}
      if(c.op==='stop'){stopDeck();return;}
      if(c.op==='cancel'){void cancelLiveVoice(c.track);return;}
      if(c.op==='engine'){const state=voiceState();if(!state.playing&&!state.busy&&state.track===c.track&&state.engine!==c.engine){setAutoInternalPresetEnabled(false);void selectAudioEngine(c.engine);}return;}
      if(c.op==='choose'){const state=voiceState();if(state.busy||state.track!==c.track||state.engine!==c.engine||!state.entries.some(e=>e.index===c.index&&e.id===c.id&&!requiresAudioInput(e)))return;
        if(state.playing){if(state.liveSwitch){if(c.index===state.current||c.index===state.pending)void cancelLiveVoice(c.track);else void queueLiveVoice(c.track,c.index);}return;}
        if(state.current===c.index)return;setAutoInternalPresetEnabled(false);void selectAudioEngine(c.engine,c.index);return;}
    }
  };
  useEffect(()=>{
    if(!isTauri())return;
    let alive=true,previous='',sending=false;
    const transmit=(force=false)=>{if(!alive||!voiceConnected.current||sending||!voiceBridge.current)return;const key=voiceBridge.current.key();if(!force&&key===previous)return;previous=key;sending=true;void emitTo('voice','pulse-voice-state',voiceBridge.current.snapshot()).catch(()=>{voiceConnected.current=false;previous='';}).finally(()=>{sending=false;});};
    const listeners=[listen('pulse-voice-command',e=>{if(!alive)return;const c=parseVoiceCommand(e.payload);if(c){voiceBridge.current?.dispatch(c);transmit(c.op==='ready');}}),listen('pulse-voice-closed',()=>{voiceConnected.current=false;previous='';})];
    const timer=setInterval(()=>{void pollLiveVoices();transmit()},180);
    return()=>{alive=false;clearInterval(timer);listeners.forEach(p=>void p.then(fn=>fn()));};
  },[]);
  mixerBridge.current={
    snapshot:()=>{
      return {tracks:deckRef.current.map((d,id)=>{
        const loop=loopsRef.current[id]?.snapshot()??idleSnapshot(d);
        const name=d.engine==='dexed'?voicesRef.current[id]?.surge.name(d.tone.dexedPreset):d.engine==='surge'?(voicesRef.current[id]?.surge.name(d.tone.surgePreset)??['Silk Lead','Ladder Bass','Slow Bloom','Glass Pluck','FM Glimmer'][d.tone.surgePreset]):(voicesRef.current[id]?.synth.getPresetNames()??internalPresetNames)[d.tone.internalPreset];
        const mixRead=autoReadValues(id),reading=autoPosition()!==null;
        return {id,autoRead:reading?AUTO_PARAMS.filter(k=>!!timelineRef.current?.tracks[id]?.[k]):[],name:d.engine==='external'?'External MIDI':name??'Voice',engine:d.engine,...mixRead,solo:d.solo,mode:loop.mode,saved:!!d.sequence,length:loop.length,meter:nativeMeter.current?.tracks[id]??null,harmony:harmonyForSound(id),pcm:null};
      }),transport:deckPlayPreparing.current||nativeStarting.current?'starting':countInTarget.current?'count-in':nativePlaying.current.size||loopsRef.current.some(l=>l.isRunning())?'playing':'stopped',countIn:{enabled:countInRef.current,beat:countInBeat},automation:{armed:!!autoTake.current,enabled:autoEnabled.current,undo:!!autoUndo.current,hasCurves:!!timelineRef.current,legacy:deckRef.current.some(t=>!!t.automation),loop:timelineRef.current?.loop??false,duration:timelineRef.current?.durationFrames??0,position:autoTake.current?autoTake.current.elapsed(nativeFrame()):autoPosition()??0},active:activeTrackRef.current,harmonySelection:{enabled:harmonyRef.current.scope!=='all',ids:harmonyRef.current.group},master:{...masterRef.current,meter:nativeMeter.current?.master??null},nativeRender:nativeMeter.current?.render??null,tracking:isTracking,busy:surgeBusy,error:trackError};
    },
    dispatch:c=>{
      if(c.op==='ready'){mixerConnected.current=true;return;}
      if(c.op==='select'){void selectTrack(c.id);return;}
      if(c.op==='hover'){setMixerHover(c.id);return;}
      if(c.op==='harmonyToggle'){if(harmonyRef.current.scope==='group')commitHarmony(toggleHarmonyGroup(harmonyRef.current,c.id));return;}
      if(c.op==='level'||c.op==='pan'){mixerAutomationChange(c.id,c.op,c.value);return;}
      if(c.op==='mute'){mixerAutomationChange(c.id,'muted',+c.value);return;}
      if(c.op==='solo'){changeTrackData(c.id,{solo:c.value});applyTrackMix();return;}
      if(c.op==='clearSolo'){const next=deckRef.current.map(d=>({...d,solo:false}));deckRef.current=next;setDeck(next);saveDeck(next);saveDiagnosticMixer(next,masterRef.current);applyTrackMix();return;}
      if(c.op==='master'){updateMasterOutput(c.value,masterRef.current.muted);return;}
      if(c.op==='masterMute'){updateMasterOutput(masterRef.current.level,!masterRef.current.muted);return;}
      if(c.op==='play'){void playMixerTrack(c.id);return;}
      if(c.op==='stop'){finishRecording(c.id,true);nativeStop(c.id);loopsRef.current[c.id]?.stop();stopTrackNotes(c.id);applyTrackMix();return;}
      if(c.op==='playAll'){
        if(!loopsRef.current.some(l=>l.isRunning()))void startDeckPlay();
        else void Promise.all(deckRef.current.map((_,i)=>playMixerTrack(i)));return;
      }
      if(c.op==='stopAll'){stopDeck();return;}
      if(c.op==='countIn'){toggleCountIn();return;}
      if(c.op==='record'){toggleMixerRecord();return;}
      if(c.op==='autoToggle'){if(!autoTake.current){autoEnabled.current=!autoEnabled.current;autoKey.current='';applyTrackMix();}return;}
      if(c.op==='autoClear'){clearAuto();return;}
      if(c.op==='autoLoop'){if(timelineRef.current&&!autoTake.current){rememberAuto();saveAutoDocument({...timelineRef.current,loop:!timelineRef.current.loop});applyTrackMix();}return;}
      if(c.op==='autoUndo'){if(autoTake.current){finishAutoTake(true);return;}const old=autoUndo.current;if(!old)return;autoUndo.current=null;const next=deckRef.current.map((t,i)=>{const {automation:_,...base}=t;return old.legacy[i]?{...base,automation:old.legacy[i]}:base;});saveAutoDocument(old.timeline,next);restartAutoPlayback(nativePlaying.current.size?(nativeSessionOrigin.current??nativeFrame()??null):null);applyTrackMix();return;}
    }
  };
  useEffect(()=>{
    if(!isTauri())return;
    let alive=true,sending=false;
    const transmit=()=>{if(!alive||!mixerConnected.current||sending||!mixerBridge.current)return;sending=true;void emitTo('mixer','pulse-mixer-state',mixerBridge.current.snapshot()).catch(()=>{mixerConnected.current=false;}).finally(()=>{sending=false});};
    const listeners=[listen('pulse-mixer-command',e=>{if(!alive)return;const c=parseMixerCommand(e.payload);if(c){mixerBridge.current?.dispatch(c);transmit();}}),listen('pulse-mixer-closed',()=>{mixerConnected.current=false;setMixerHover(-1);})];
    let meterBusy=false;
    const timer=setInterval(()=>{
      if(meterBusy)return;
      meterBusy=true;
      void invoke<typeof nativeMeter.current>('pulse_native_meters')
        .then(v=>{if(!alive)return;nativeMeter.current=v;
          const target=countInTarget.current,frame=v?.clockFrame;if(target&&typeof frame==='number'){if(frame>=target.start)clearCountIn();else setCountInBeat(Math.max(1,Math.min(4,Math.ceil((target.start-frame)/(target.frames/4)))));}

          for(const [id,a] of nativePlaying.current){const p=v?.transport?.[id];if(p&&p.epoch>=a.firstEpoch&&p.length>0){const actualHarmony=a.sentHarmonies.get(p.epoch);
            if(actualHarmony&&harmonySignature(actualHarmony)!==harmonySignature(a.audibleHarmony)){a.audibleHarmony=actualHarmony;publishHarmonyPhase(n=>n+1);}
            for(const epoch of a.sentHarmonies.keys())if(epoch<=p.epoch)a.sentHarmonies.delete(epoch);
            if(a.pendingHarmony&&p.epoch>=a.pendingHarmony.epoch)a.pendingHarmony=undefined;
            loopsRef.current[id]?.syncNativePhase(p.position,p.cycle,p.length,p.bpm||currentBPMRef.current||120);publishTrackNote(id,p.note>=0?p.note:null);
            const pending=pendingPunch.current.get(id);
            if(pending!==undefined&&pending!==null&&p.epoch>=pending){
              pendingPunch.current.delete(id);
              const hand=isLeftHandNotesRef.current?physicalGestureRef.current.leftHand:physicalGestureRef.current.rightHand;
              if(id!==activeTrackRef.current||!hand)endLiveTakeover(id);
            }}}
          refreshNativePlans();
        })
        .catch(()=>{if(alive)nativeMeter.current=null})
        .finally(()=>{meterBusy=false;transmit()});
    },33);
    return()=>{alive=false;clearInterval(timer);listeners.forEach(p=>void p.then(fn=>fn()));};
  },[]);
  // Capture live musical intent, not a stale storage copy. Ratings remain global.
  const captureProject=(withIds=true):PulseProject=>{
    const tracks=withIds?structuredClone(deckRef.current):deckRef.current;
    const ids=tracks.map((d,i)=>{if(!withIds)return null;const index=d.engine==='surge'?d.tone.surgePreset:d.engine==='dexed'?d.tone.dexedPreset:d.tone.internalPreset;return d.engine==='internal'?`internal:${nativeInternalPreset(index)}`:d.engine==='dexed'?`dexed:${index}`:voicesRef.current[i]?.surge.voiceCatalog().find(x=>x.index===index)?.id??null;});
    return {format:'pulse.project',version:1,...(timelineRef.current?{mixerTimeline:timelineRef.current}:{}),tracks,voiceIds:ids,harmony:structuredClone(harmonyRef.current),master:{...masterRef.current},tempo:{mode:tempoModeRef.current,bpm:clampManualBpm(currentBPMRef.current||manualBpmRef.current||120)},keyMode:keyModeRef.current,scaleMode:scaleModeRef.current,leftNotes:isLeftHandNotesRef.current,activeTrack:activeTrackRef.current};
  };
  historyCapture.current=()=>captureProject(false);
  const coreFingerprint=projectDirtyFingerprint;
  const markProject=(name:string|null,p:PulseProject|null)=>{const mark=p?coreFingerprint(p):null;projectBaseRef.current=mark;setProjectBaseline(mark);setProjectName(name);};
  const projectDirty=useMemo(()=>projectBaseline===null||coreFingerprint(captureProject(false))!==projectBaseline,[deck,harmony,masterOutput,masterMuted,tempoMode,currentBPM,keyMode,scaleMode,isLeftHandNotes,projectBaseline,mixerTimeline]);
  const saveProject=async(saveAs:boolean)=>{
    if(autoTake.current?.touched||loopsRef.current.some(l=>l.isRecording()))throw Error('Finish recording before saving a project.');
    const snapshot=validateProject(captureProject());const result=await invoke<{name:string}|null>('project_save',{document:snapshot,saveAs});if(!result)return false;
    markProject(result.name,snapshot);if(!saveDeck(deckRef.current,harmonyRef.current))setTrackError('Project file saved; unable to update resume cache.');saveDiagnosticMixer(deckRef.current,masterRef.current);return true;
  };
  const installProject=async(p:PulseProject,reuseGraph=false)=>{
    jamGrants.current.clear();refreshJamGrants(n=>n+1);cancelRevokedCheck();
    if(nativeStarting.current||recordPreparing.current||nativePlaying.current.size||voicePending.current.size||loopsRef.current.some(l=>l.isRunning()||l.isRecording())||switchingEngineRef.current)throw Error('Stop playback before opening or creating a project.');
    if(!isReady||voicesRef.current.length!==12)throw Error('Audio host is not ready.');
    if(autoListen.current?.active)await autoListen.current.stop();
    switchingEngineRef.current=true;setSurgeBusy(true);setSurgeError(null);
    try{
      voicesRef.current.forEach((_,i)=>stopTrackNotes(i));await Promise.all(voicesRef.current.flatMap(v=>[v.synth.ready(),v.surge.flush()]));
      const sameGraph=reuseGraph&&JSON.stringify(nativeLayout(p.tracks))===JSON.stringify(nativeLayout(deckRef.current));
      const prepared=sameGraph?null:await prepareNativeLayout(p.tracks,p.voiceIds); // transactional native candidate
      if(sameGraph){autoRevision.current++;autoKey.current='';}
      autoTake.current=null;autoUndo.current=null;autoEnabled.current=true;restartAutoPlayback(null);timelineRef.current=p.mixerTimeline??null;setMixerTimeline(timelineRef.current);deckRef.current=structuredClone(p.tracks);setDeck(deckRef.current);masterRef.current={...p.master};setMasterOutput(p.master.level);setMasterMuted(p.master.muted);
      commitHarmony(p.harmony,false,false);keyModeRef.current=p.keyMode;setKeyMode(p.keyMode);scaleModeRef.current=p.scaleMode;setScaleMode(p.scaleMode);
      manualBpmRef.current=p.tempo.bpm;currentBPMRef.current=p.tempo.bpm;tempoModeRef.current=p.tempo.mode;setTempoMode(p.tempo.mode);setCurrentBPM(p.tempo.bpm);
      isLeftHandNotesRef.current=p.leftNotes;setIsLeftHandNotes(p.leftNotes);trackerRef.current?.setHandMode(p.leftNotes);
      for(const [i,v] of voicesRef.current.entries()){
        const d=deckRef.current[i],idx=nativeInternalPreset(d.tone.internalPreset);
        const defaults={...nativeInternalDefaults(idx),...d.tone.patches.internal[String(idx)]};
        if(prepared){v.synth=new NativeInternalLayer(i,d.engine==='internal',message=>setTrackError('Native Internal '+(i+1)+': '+message));v.synth.adoptPrepared(idx,defaults);v.surge.adoptPrepared(prepared,i);}v.liveTone=isAU(d.engine)?{...v.surge.presetDefaults(v.surge.index()),...d.tone.patches[d.engine][String(v.surge.index())]}:defaults;
        v.fxAt=0;v.hold=false;v.mode='normal';v.note=null;v.mixKey=undefined;v.arp.setBpm(p.tempo.bpm,true);v.arp.stop();loopsRef.current[i].loadPattern(d.sequence,d.length);publishTrackNote(i,null);
      }
      sharedRef.current?.reset();nativeSessionOrigin.current=null;nativeTempo.current=null;recordSeed.current.clear();pendingPunch.current.clear();
      const id=p.activeTrack,d=deckRef.current[id],v=voicesRef.current[id];activeTrackRef.current=id;setActiveTrack(id);synthRef.current=v.synth;surgeRef.current=v.surge;arpRef.current=v.arp;loopRef.current=loopsRef.current[id];
      toneSettingsRef.current=d.tone;setToneSettings(d.tone);arpSettingsRef.current=d.arp;setArpSettings(d.arp);setEffectiveArpRate(resolveArpRate(d.arp,0));setArpGrooveDebug({gate:d.arp.gate,swing:d.arp.swing});setInternalPresetNames(v.synth.getPresetNames());setInternalPresetIndex(v.synth.getCurrentPresetIndex());setSurgeNames(v.surge.names());setSurgePreset(v.surge.index());surgeModeRef.current=isAU(d.engine);setAudioLayerMode(d.engine);liveToneRef.current=v.liveTone;setLiveTone(v.liveTone);setCurrentFilter(v.liveTone.cutoff);setAdsrDebug(v.synth.getCurrentAdsr());toneOpenRef.current=false;setToneOpen(false);playModeRef.current='normal';setPlayMode('normal');
      if(!saveDeck(deckRef.current,p.harmony,timelineRef.current))setTrackError('Project opened; unable to update resume cache.');saveDiagnosticMixer(deckRef.current,p.master);
    }finally{switchingEngineRef.current=false;setSurgeBusy(false);applyTrackMix();}
  };
  const restoreHistory=async(direction:'undo'|'redo')=>{
    if(autoTake.current||recordPreparing.current||loopsRef.current.some(l=>l.isRecording())||voicePending.current.size||nativeStarting.current||deckPlayPreparing.current||switchingEngineRef.current)throw Error('Finish the pending recording or voice change before '+direction+'.');
    const step=history.current.peek(direction,captureProject());if(!step)return;
    historySuppressed.current=true;
    try{
      const p=step.project;
      if(step.mixerOnly){
        const sameTimeline=timelineRef.current===(p.mixerTimeline??null);saveAutoDocument(p.mixerTimeline??null,p.tracks);
        masterRef.current={...p.master};setMasterOutput(p.master.level);setMasterMuted(p.master.muted);
        if(!sameTimeline)restartAutoPlayback(nativePlaying.current.size?(nativeSessionOrigin.current??nativeFrame()??null):null);
        autoUndo.current=null;saveDiagnosticMixer(p.tracks,p.master);applyTrackMix();
      }else{
        if(nativePlaying.current.size||loopsRef.current.some(l=>l.isRunning()))throw Error('Stop playback to '+direction+' this musical edit.');
        await installProject(p,true);
      }
      history.current.commit(direction);
    }finally{historySuppressed.current=false;}
  };
  const projectAction=async(op:string)=>{
    if(!isTauri()||projectBusyRef.current)return;projectBusyRef.current=true;setTrackError(null);
    try{
      if(op==='undo'||op==='redo'){await restoreHistory(op);return;}
      if(op==='save'||op==='saveAs'){await saveProject(op==='saveAs');return;}
      if(op!=='new'&&op!=='open')return;if(autoTake.current?.touched)throw Error('Finish automation recording before opening or creating a project.');
      if(nativePlaying.current.size||nativeStarting.current||recordPreparing.current||loopsRef.current.some(l=>l.isRunning()||l.isRecording()))throw Error('Stop playback before opening or creating a project.');
      // Choose/validate first, so cancellation and bad files leave the deck unchanged.
      const selected=op==='open'?await invoke<{name:string;document:unknown}|null>('project_choose_open'):null;
      if(op==='open'&&!selected)return;
      const next=selected?validateProject(selected.document):newProject(isLeftHandNotesRef.current);
      if(projectBaseRef.current===null||coreFingerprint(captureProject(false))!==projectBaseRef.current){const choice=await invoke<string>('project_confirm_unsaved');if(choice==='cancel')return;if(choice==='save'){if(!await saveProject(false))return;}else if(choice!=='discard')return;}
      await installProject(next);if(selected)await invoke('project_accept_open');else await invoke('project_new');markProject(selected?.name??null,next);history.current.reset();
    }catch(e){setTrackError('Project: '+String(e));}finally{projectBusyRef.current=false;}
  };
  projectActionRef.current=op=>{void projectAction(op)};
  useEffect(()=>{if(!isTauri())return;let alive=true;const p=listen<string>('pulse-project-command',e=>{if(alive)projectActionRef.current(e.payload)});return()=>{alive=false;void p.then(off=>off())}},[]);
  useEffect(()=>{if(!isReady||!isTauri()||projectResumed.current)return;projectResumed.current=true;void invoke<{name:string;document:unknown}|null>('project_resume').then(r=>{if(!r?.document)return;const p=validateProject(r.document);markProject(r.name,p);}).catch(e=>setTrackError('Project resume: '+String(e)));},[isReady]);
  useEffect(()=>{if(!isTauri()||!isReady)return;saveSessionControls({tempo:{mode:tempoMode,bpm:clampManualBpm(currentBPM||manualBpmRef.current||120)},keyMode,scaleMode,leftNotes:isLeftHandNotes});},[isReady,tempoMode,currentBPM,keyMode,scaleMode,isLeftHandNotes]);
  const shiftVoice=(delta:number)=>{
    if(switchingEngineRef.current||!voicesRef.current.length)return;
    if(audioLayerMode==='dexed'){if(nativePlaying.current.size||loopsRef.current.some(l=>l.isRunning()||l.isRecording())){setTrackError('Stop playback before changing the Dexed voice.');return;}if(!surgeError){const idx=surgeRef.current?.shift(delta)??0;setSurgePreset(idx);updateToneSettings(s=>({...s,dexedPreset:idx}));restoreTone('dexed',idx);setTrackError(current=>current==='Stop playback before changing the Dexed voice.'?null:current);}return;}
    if(audioLayerMode==='surge'&&!canUseSurge)return;
    if(canUseSurge){if(!surgeError){const layer=surgeRef.current;if(layer&&isTauri()){const count=layer.names().length;const target=((voicePending.current.get(activeTrackRef.current)?.index??layer.index())+delta+count)%count;if(nativePlaying.current.has(activeTrackRef.current)&&layer.supportsLiveVoice()){void queueLiveVoice(activeTrackRef.current,target);return;}if(nativePlaying.current.size){setTrackError('Stop playback before changing this voice.');return;}if(layer.index()>=5||target>=5){void selectAudioEngine('surge',target);return;}}const idx=surgeRef.current?.shift(delta)??0;setSurgePreset(idx);updateToneSettings(s=>({...s,surgePreset:idx}));restoreTone('surge',idx);}return;}
    if(canUseExternalMidi){void shiftProgram(delta);return;}
    shiftInternalPreset(delta);
  };

  const handleToggleView = useCallback(async() => {
    if(autoListen.current?.active)try{await autoListen.current.stop();}catch(error){setTrackError('AUTO microphone stop not confirmed: '+String(error));return;}
    toneOpenRef.current=false;setToneOpen(false);
    if (isTracking) {
      void stopTracking();
    }
    if (isSimulating) {
      stopSimulation();
    }
    uiStore.toggleView();
  }, [isTracking, isSimulating, uiStore, stopSimulation]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "d" || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      event.preventDefault();
      handleToggleView();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleToggleView]);

  if (uiStore.activeView === "performance") {
    const scope=contextHarmony(harmony,activeTrack),soundingHarmony=harmonyForSound(activeTrack);
    // Solo is monitoring (routing), never a harmony edit target. Include
    // unselected solo lanes only in the visualization, not scope.targets.
    const soloIds=deck.flatMap((d,id)=>d.solo&&!d.muted?[id]:[]);
    const contourIds=harmony.scope==='group'?[...new Set([...scope.targets,...soloIds])]:soloIds.length?soloIds:null;
    return <PerformanceA2 projectName={isTauri()?(projectName??'Untitled'):undefined} projectDirty={projectDirty} videoRef={videoRef} canvasRef={canvasRef} isReady={isReady} isTracking={isTracking} cameraStartup={cameraStartup}
      isSmartAudioActive={isSmartAudioActive} frame={frameSize} gesture={gestureState} leftNotes={isLeftHandNotes}
      currentNoteName={currentNoteName} currentFilter={currentFilter} playMode={playMode} camelot={scope.reference.camelot}
      scaleName={scope.reference.scale} playHarmony={soundingHarmony} harmonyScope={harmony.scope} harmonyKeyApply={harmony.keyApply} onHarmonyKeyApply={v=>commitHarmony(setHarmonyKeyApply(harmonyRef.current,v))} harmonyTargets={scope.targets} harmonyMixedKey={scope.mixedKey} harmonyMixedScale={scope.mixedScale} harmonyOverrides={scope.overridden} harmonyGroup={harmony.group} harmonyContours={contourIds?.map(id=>({id,...harmonyForSound(id)}))} harmonySoloIds={soloIds} onHarmonyScope={v=>{commitHarmony(setHarmonyScope(harmonyRef.current,v,activeTrackRef.current));if(v==='group'&&isTauri())openMixer();}} onHarmonyFollow={()=>commitHarmony(followGlobal(harmonyRef.current,activeTrackRef.current))} keyMode={keyMode} scaleMode={scaleMode} heardNotes={detectedNotes}
      bpm={currentBPM || 120} tempoMode={tempoMode} beatPhase={beatPhase}
      hasPhase={isSmartAudioActive && _isBPMTracking && tempoMode === "auto" && bpmConfidence >= DEFAULT_BPM_LOCK_POLICY.minConfidenceToUpdate}
      pendingVoice={voicePending.current.get(activeTrack)} presetNames={canUseSurge?surgeNames:internalPresetNames} presetIndex={canUseSurge?surgePreset:internalPresetIndex} externalMidi={Boolean(canUseExternalMidi)} engine={audioLayerMode} engineBusy={surgeBusy} engineError={surgeError} onSelectEngine={mode=>{void selectAudioEngine(mode);}} adsr={adsrDebug} arp={arpGrooveDebug} arpSettings={arpSettings} effectiveArpRate={effectiveArpRate} onArpSettings={changeArpSettings}
      masterOutput={masterOutput} masterMuted={masterMuted} masterLoud={masterLoud} masterLoudBusy={masterLoudBusy||surgeBusy} onToggleMasterLoud={masterLoudAvailable?toggleMasterLoud:undefined} onReadStereoMeter={()=>nativeMeter.current?.master??null} onMasterOutput={level => updateMasterOutput(level, masterMuted)} onMasterMute={() => updateMasterOutput(masterOutput, !masterMuted)}
      onStart={() => {stereoBusRef.current?.resume();setIsSimulating(false); void startTracking();}} onStop={() => {void stopTracking();}}
      onSmartAudio={() => {void toggleSmartAudio();}} autoListen={isTauri()?autoSnapshot:undefined} onToggleAutoListen={isTauri()?toggleAutoListen:undefined} onTapDownbeat={isTauri()?()=>{void autoListen.current?.tapDownbeat();}:undefined} checkStatus={autoActive?{phase:'idle'}:checkStatus} checkSource={autoActive?undefined:checkSource} harmonyCheckResult={autoActive?autoSnapshot.latestHarmony:checkHarmony} bpmCheckResults={autoActive?autoSnapshot.latestBpm:checkBpm} onCheck={isTauri()?manualCheck:undefined} onAcceptCheckHarmony={acceptCheckHarmony} onAcceptCheckBpm={setManualTempo} onCancelCheck={()=>checkRef.current?.cancel()} onSwap={() => changeHands(!isLeftHandNotes)} onFrameSize={setFrameSize}
      octave={toneSettings.octave} onOctave={changeOctave} noteRange={toneSettings.range} onNoteRange={changeRange} toneOpen={toneOpen} onToneOpen={editTone} onTonePreview={previewTone} toneValues={liveTone}
      toneMapping={toneSettings.mapping[toneEngine]} onToneParameter={(k,v)=>editToneParameter(toneEngine,canUseSurge?surgePreset:internalPresetIndex,k,v)} onToneMapping={(axis,v)=>editMapping(toneEngine,axis,v)}
      onSelectKey={setManualKey} onSelectScale={setManualScale} onKeyMode={mode => {const before=historyBefore();keyModeRef.current=mode;setKeyMode(mode);historyAfter(before,'Key mode');}}
      onScaleMode={mode => {const before=historyBefore();scaleModeRef.current=mode;setScaleMode(mode);historyAfter(before,'Scale mode');}} onManualBpm={setManualTempo} onAutoTempo={setAutoTempo}
      countIn={countIn} countInBeat={countInBeat} onToggleCountIn={toggleCountIn} liveTakeover={liveTrack===activeTrack} loop={loopState} onLoopLength={v=>{if(loopRef.current?.isRecording())return;const length=clampLength(v);changeTrackData(activeTrackRef.current,{length});loopRef.current?.setLength(length);if(!saveDeck(deckRef.current))setTrackError('Unable to save sequence length');}} onLoopRecord={()=>{void startDeckRecord();}} onLoopPlay={()=>{void startDeckPlay();}} onLoopStop={stopDeck}
      tracks={deck.map((d,i)=>({id:i,engine:d.engine,level:d.level,muted:d.muted,solo:d.solo,loop:loopSnapshots[i],note:trackNotes[i],octave:d.tone.octave,range:d.tone.range}))} activeTrack={activeTrack} onTrackSelect={i=>{void selectTrack(i);}} onTrackMix={changeTrackMix} trackError={trackError} onOpenMixer={isTauri()?openMixer:undefined} jamAssigned={ownsJamTrack(jamGrants.current,activeTrack,deck[activeTrack]?.sequence??null)} onToggleJamTrack={isTauri()?toggleJamTrack:undefined} onOpenVoice={isTauri()?openVoice:undefined} mixerHover={mixerHover}
      onShiftPreset={shiftVoice} onAdvanced={handleToggleView} />;
  }


  return (
    <DevPanelView
      videoRef={videoRef}
      canvasRef={canvasRef}
      isReady={isReady}
      isTracking={isTracking}
      isSimulating={isSimulating}
      isSmartAudioActive={isSmartAudioActive}
      selectedCamelotKey={selectedCamelotKey}
      selectedScaleName={selectedScaleName}
      predictedKey={predictedKey}
      currentBPM={currentBPM}
      beatPhase={beatPhase}
      isLeftHandNotes={isLeftHandNotes}
      detectedKey={detectedKey}
      scaleMode={scaleMode}
      keyMode={keyMode}
      scaleCandidates={scaleCandidates}
      detectedGenre={detectedGenre}
      suggestedVST={suggestedVST}
      adsrDebug={adsrDebug}
      arpGrooveDebug={arpGrooveDebug}
      jepaStatus={jepaStatus}
      personalizationEnabled={personalizationEnabled}
      preferenceProfileEventCount={preferenceProfile?.event_count ?? 0}
      micSensitivity={micSensitivity}
      synthStatus={synthStatus}
      synthStatusError={synthStatusError}
      midiLayerError={midiLayerError}
      vstRackError={vstRackError}
      detectedNotes={detectedNotes}
      CAMELOT_KEYS={CAMELOT_KEYS}
      midiOutputs={midiOutputs}
      selectedMidiOutputId={selectedMidiOutputId}
      audioLayerMode={audioLayerMode}
      vstRack={vstRack}
      currentProgram={currentProgram}
      autoPresetEnabled={autoPresetEnabled}
      autoSynthEnabled={autoSynthEnabled}
      autoInternalPresetEnabled={autoInternalPresetEnabled}
      internalPresetNames={canUseSurge?surgeNames:internalPresetNames}
      internalPresetIndex={canUseSurge?surgePreset:internalPresetIndex}
      simX={simX}
      simY={simY}
      simPinch={simPinch}
      teletypeEntries={teletypeEntries}
      onToggleView={handleToggleView}
      onStartTracking={() => {
        setIsSimulating(false);
        void startTracking();
      }}
      onStopTracking={() => {
        void stopTracking();
      }}
      onStartSimulation={startSimulation}
      onStopSimulation={stopSimulation}
      onSetSimX={setSimX}
      onSetSimY={setSimY}
      onSetSimPinch={setSimPinch}
      onTestSound={() => {
        void handleTestSound();
      }}
      onPlayCalibrationNote={playCalibrationNote}
      onToggleSmartAudio={() => {
        void toggleSmartAudio();
      }}
      onSetIsLeftHandNotes={changeHands}
      onSetKeyMode={setKeyMode}
      onSetSelectedCamelotKey={setSelectedCamelotKey}
      onSetScaleMode={setScaleMode}
      onSetSelectedScaleName={setSelectedScaleName}
      onSetMicSensitivity={setMicSensitivity}
      onSetPersonalizationEnabled={handleSetPersonalizationEnabled}
      onLikeScale={() => {
        void handleFeedbackAction("like");
      }}
      onDislikeScale={() => {
        void handleFeedbackAction("dislike");
      }}
      onSkipSession={() => {
        void handleFeedbackAction("skip");
      }}
      onRebuildEngramNow={() => {
        void runEngramRebuild();
      }}
      onShiftInternalPreset={shiftVoice}
      onSetAutoInternalPresetEnabled={setAutoInternalPresetEnabled}
      onSetAudioLayerMode={mode=>{void selectAudioEngine(mode);}}
      onSelectPrevVst={() => {
        void selectPrevVst();
      }}
      onSelectNextVst={() => {
        void selectNextVst();
      }}
      onSetAutoSynthEnabled={setAutoSynthEnabled}
      onRefreshVstRack={() => {
        void refreshVstRack();
      }}
      onHandleSelectMidiOutput={handleSelectMidiOutput}
      onRefreshMidiOutputs={() => {
        void refreshMidiOutputs();
      }}
      onShiftProgram={shiftProgram}
      onSetAutoPresetEnabled={setAutoPresetEnabled}
      onRefreshSynthStatus={() => {
        void refreshSynthStatus();
      }}
      onHandleOpenPluginFolder={() => {
        void handleOpenPluginFolder();
      }}
      onHandleLaunchSurge={() => {
        void handleLaunchSurge();
      }}
      onHandleCamelotChange={handleCamelotChange}
      pipelineBusyStep={pipelineBusyStep}
      pipelineLastResult={pipelineLastResult}
      jepaSnapshot={jepaSnapshot}
      onRunPipelineStep={(step) => {
        void runPipelineStep(step);
      }}
      onRefreshJepaSnapshot={() => {
        void refreshJepaSnapshot();
      }}
    />
  );
}

export default App;
