import { useState, useEffect, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { SynthEngine } from "./audio/SynthEngine";
import { Arpeggiator } from "./audio/Arpeggiator";
import { ExternalMidiLayer, MidiOutputInfo } from "./audio/ExternalMidiLayer";
import { SmartAudioEngine } from "./audio/SmartAudioEngine";
import { KeyDetector } from "./audio/KeyDetector";
import { HandTracker, GestureState } from "./vision/HandTracker";
import { quantizeToNamedScale, getMidiScaleNotesForKeyAndScale, midiToNoteName, predictNextKey, CAMELOT_TO_SCALE, CAMELOT_TO_KEY, getNoteSemitone } from "./music/theory";
import { detectGenre } from "./music/GenreDetector";
import { ScaleInferenceWindowed } from "./music/ScaleInferenceWindowed";
import { JepaScaleResolver } from "./music/JepaScaleResolver";
import {
  DEFAULT_SCALE_COMMIT_POLICY,
  getKeyCommitRequirements,
  shouldCommitJepaTopCandidate,
} from "./music/ScaleCommitPolicy";
import { DEFAULT_BPM_LOCK_POLICY, nextLockedBpm } from "./music/BpmLockPolicy";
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
import { PerformanceView } from "./views/PerformanceView";
import { appendTeletypeEntryWithPolicy, TeletypeEntry, TeletypeTag } from "./utils/teletypeLog";
import { usePulseUiStore } from "./state/pulseUiStore";

const PERSONALIZATION_PROFILE_PATH = "/data/processed/engram_preference_profile.json";
const FEEDBACK_USER_ID_KEY = "pulse.user_id";
const FEEDBACK_EVENT_CONFIDENCE_DIVISOR = 12;
const ENGRAM_REBUILD_DEBOUNCE_MS = 2500;
const PERFORMANCE_VARIANT_STORAGE_KEY = "pulse.performance.variant";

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

  const [isReady, setIsReady] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [_isListening, setIsListening] = useState(false);
  const [isSmartAudioActive, setIsSmartAudioActive] = useState(false);
  const [_isBPMTracking, setIsBPMTracking] = useState(false);
  const [detectedKey, setDetectedKey] = useState<string | null>(null);
  const [detectedNote, setDetectedNote] = useState<string | null>(null);
  const [detectedNotes, setDetectedNotes] = useState<string[]>([]);
  const [detectionScore, setDetectionScore] = useState<number>(0);
  const [currentBPM, setCurrentBPM] = useState<number>(0);
  const [beatPhase, setBeatPhase] = useState<number>(0);
  const [bpmConfidence, setBpmConfidence] = useState<number>(0);
  const [gestureState, setGestureState] = useState<GestureState>({
    leftHand: null,
    rightHand: null,
  });
  const [selectedCamelotKey, setSelectedCamelotKey] = useState('8B');
  const [keyMode, setKeyMode] = useState<'auto' | 'manual'>('auto');
  const [selectedScaleName, setSelectedScaleName] = useState('Ionian (Major)');
  const [scaleMode, setScaleMode] = useState<'auto' | 'manual'>('auto');
  const [scaleCandidates, setScaleCandidates] = useState<Array<{ name: string; confidence: number }>>([]);
  const [currentNote, setCurrentNote] = useState<number | null>(null);
  const [currentNoteName, setCurrentNoteName] = useState<string | null>(null);
  const [currentFilter, setCurrentFilter] = useState<number>(0.5);
  const [isLeftHandNotes, setIsLeftHandNotes] = useState(true);
  const [playMode, setPlayMode] = useState<'legato' | 'arpeggio' | 'normal'>('normal');
  const [beatQuantization] = useState<'off' | 'quarter' | 'eighth' | 'sixteenth'>('off');
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [beatSyncEnabled] = useState(true);
  const [predictedKey, setPredictedKey] = useState<string | null>(null);
  const [detectedGenre, setDetectedGenre] = useState<string | null>(null);
  const [suggestedVST, setSuggestedVST] = useState<string[]>([]);
  const [synthStatus, setSynthStatus] = useState<SynthPluginStatus | null>(null);
  const [synthStatusError, setSynthStatusError] = useState<string | null>(null);
  const [audioLayerMode, setAudioLayerMode] = useState<'internal' | 'external'>('internal');
  const [midiOutputs, setMidiOutputs] = useState<MidiOutputInfo[]>([]);
  const [selectedMidiOutputId, setSelectedMidiOutputId] = useState<string>('');
  const [midiLayerError, setMidiLayerError] = useState<string | null>(null);
  const [vstRack, setVstRack] = useState<VstRackInfo | null>(null);
  const [vstRackError, setVstRackError] = useState<string | null>(null);
  const [autoPresetEnabled, setAutoPresetEnabled] = useState(true);
  const [autoSynthEnabled, setAutoSynthEnabled] = useState(true);
  const [currentProgram, setCurrentProgram] = useState(80);
  const [internalPresetNames, setInternalPresetNames] = useState<string[]>([]);
  const [internalPresetIndex, setInternalPresetIndex] = useState(0);
  const [autoInternalPresetEnabled, setAutoInternalPresetEnabled] = useState(true);
  const [adsrDebug, setAdsrDebug] = useState({ attack: 0, decay: 0, sustain: 0, release: 0 });
  const [arpGrooveDebug, setArpGrooveDebug] = useState({ gate: 0.62, swing: 0.5 });
  const [micSensitivity, setMicSensitivity] = useState(0.5);
  const [jepaStatus, setJepaStatus] = useState<'off' | 'active' | 'error'>('off');
  const [personalizationEnabled, setPersonalizationEnabled] = useState<boolean>(readPersonalizationEnabled);
  const [preferenceProfile, setPreferenceProfile] = useState<PreferenceProfile | null>(null);
  const uiStore = usePulseUiStore();
  const [teletypeEntries, setTeletypeEntries] = useState<TeletypeEntry[]>([]);
  const [performanceVariant, setPerformanceVariant] = useState<"v2" | "v3">(() => {
    try {
      const raw = localStorage.getItem(PERFORMANCE_VARIANT_STORAGE_KEY);
      return raw === "v2" ? "v2" : "v3";
    } catch {
      return "v3";
    }
  });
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

  const synthRef = useRef<SynthEngine | null>(null);
  const arpRef = useRef<Arpeggiator | null>(null);
  const externalMidiRef = useRef<ExternalMidiLayer | null>(null);
  const trackerRef = useRef<HandTracker | null>(null);
  const keyDetectorRef = useRef<KeyDetector | null>(null);
  const smartAudioRef = useRef<SmartAudioEngine | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const simIntervalRef = useRef<number | null>(null);
  const isLeftHandNotesRef = useRef(true);
  const beatPhaseRef = useRef(0);
  const isBPMTrackingRef = useRef(false);
  const currentBPMRef = useRef(120);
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
  const lastAudioLayerRef = useRef<'internal' | 'external' | null>(null);
  const detectedGenreRef = useRef<string | null>(detectedGenre);
  const feedbackSessionStartedAtRef = useRef<number | null>(null);
  const feedbackSessionIdRef = useRef<string>(createFeedbackSessionId());
  const feedbackUserIdRef = useRef<string>(readOrCreateFeedbackUserId());
  const feedbackRebuildTimerRef = useRef<number | null>(null);

  const canUseExternalMidi = audioLayerMode === 'external' && externalMidiRef.current?.isReady();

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

  const handleGesture = useCallback((state: GestureState) => {
    setGestureState(state);
    const isLeft = isLeftHandNotesRef.current;

    if (synthRef.current) {
      const notesHand = isLeft ? state.leftHand : state.rightHand;
      const filterHand = isLeft ? state.rightHand : state.leftHand;
      
      console.log(`[Gesture] isLeftHandNotes=${isLeft}, leftHand=${state.leftHand ? 'present' : 'null'}, rightHand=${state.rightHand ? 'present' : 'null'}`);
      
      // Filter hand: Y axis controls filter cutoff
      if (filterHand) {
        const filterY = filterHand.y;
        setCurrentFilter(filterY);
        if (!canUseExternalMidi) {
          synthRef.current?.setFilterCutoff(filterY);
        }
        console.log(`[Gesture] Filter hand Y: ${filterY.toFixed(2)} → cutoff`);
      }
      
      // Notes hand: X = pitch (left=low, right=high), Y controls legato<->arp transition
      if (notesHand?.isPinching) {
        const normalizedX = notesHand.x;
        const normalizedY = notesHand.y;
        
        const scaleNotes = getMidiScaleNotesForKeyAndScale(selectedCamelotKey, selectedScaleRef.current);
        const midiNote = quantizeToNamedScale(normalizedX, selectedCamelotKey, selectedScaleRef.current);
        
        console.log(`[Gesture] Scale: ${selectedCamelotKey}, notes: [${scaleNotes.join(',')}], X=${normalizedX.toFixed(2)}→M${midiNote}`);
        
        // Hysteresis around Y thresholds to avoid mode jitter.
        const prevMode = playModeRef.current;
        const arpEnter = 0.35;
        const arpExit = 0.45;
        const legatoEnter = 0.65;
        const legatoExit = 0.55;

        const isArpeggioMode =
          prevMode === 'arpeggio' ? normalizedY < arpExit : normalizedY < arpEnter;
        const isLegatoMode =
          prevMode === 'legato' ? normalizedY > legatoExit : normalizedY > legatoEnter;
        const isMidRange = !isArpeggioMode && !isLegatoMode;
        
        const newMode: 'legato' | 'arpeggio' | 'normal' = isLegatoMode ? 'legato' : isArpeggioMode ? 'arpeggio' : 'normal';
        if (playModeRef.current !== newMode) {
          playModeRef.current = newMode;
          setPlayMode(newMode);
        }

        if (!canUseExternalMidi) {
          synthRef.current?.setAdsrFromYAxis(normalizedY);
          const env = synthRef.current?.getCurrentAdsr();
          if (env) setAdsrDebug(env);
        }
        
        let shouldPlay = false;
        const quant = beatQuantizationRef.current;
        
        const checkBeatQuant = (): boolean => {
          if (quant === 'off' || !isBPMTrackingRef.current) return true;
          
          const beatPhase = beatPhaseRef.current;
          const threshold = quant === 'sixteenth' ? 0.125 : quant === 'eighth' ? 0.25 : 0.5;
          
          const onBeat = beatPhase < threshold || (beatPhase > 0.5 && beatPhase < 0.5 + threshold);
          return onBeat;
        };
        
        if (isArpeggioMode) {
          shouldPlay = true;
        } else if (isLegatoMode) {
          shouldPlay = checkBeatQuant();
        } else if (isMidRange) {
          shouldPlay = checkBeatQuant();
        } else {
          shouldPlay = true;
        }
        
        console.log(`[Gesture] Pitch: X=${normalizedX.toFixed(2)}→M${midiNote}, Y=${normalizedY.toFixed(2)} mode=${isLegatoMode ? 'LEGATO' : isArpeggioMode ? 'ARP' : 'MID'} quant=${quant} play=${shouldPlay}`);
        
        if (shouldPlay) {
          setCurrentNote(midiNote);
          setCurrentNoteName(midiToNoteName(midiNote));
          
          if (isArpeggioMode && arpRef.current) {
            // In ARP zone (lower Y), deeper down means shorter ADSR + denser pulse.
            const arpMorph = Math.min(Math.max((0.4 - normalizedY) / 0.4, 0), 1);
            // Kaoss-like pulse mode: same note, same synth, rhythmic gating by BPM.
            arpRef.current.setPulseNote(midiNote);
            arpRef.current.setBpm(currentBPM || 120);
            arpRef.current.setDiffusion(arpMorph);
            const gateRatio = 0.4 + arpMorph * 0.42;
            const swing = 0.5 + arpMorph * 0.18;
            arpRef.current.setGroove(gateRatio, swing);
            setArpGrooveDebug({ gate: gateRatio, swing });
            arpRef.current.setNoteCallback((arpMidi, gateMs) => {
              if (canUseExternalMidi) {
                externalMidiRef.current?.trigger(arpMidi, gateMs, 104);
                return;
              }
              synthRef.current?.start();
              synthRef.current?.triggerArpFromMidi(arpMidi, 0.34, gateMs);
            });
            void arpRef.current.start();
          } else if (isLegatoMode || isMidRange) {
            arpRef.current?.setPulseNote(null);
            arpRef.current?.stop();
            setArpGrooveDebug((prev) => ({ ...prev, gate: 0.62 }));
            if (canUseExternalMidi) {
              externalMidiRef.current?.playLegato(midiNote, isLegatoMode ? 108 : 96);
              return;
            }
            synthRef.current?.start();
            synthRef.current?.holdNoteFromMidi(midiNote, isLegatoMode ? 0.48 : 0.38);
          }
        }
      } else {
        if (canUseExternalMidi) {
          externalMidiRef.current?.stopAll();
        } else {
          synthRef.current?.releaseNote();
        }
        arpRef.current?.setPulseNote(null);
        arpRef.current?.stop();
        setCurrentNote(null);
        setCurrentNoteName(null);
      }
    }
  }, [selectedCamelotKey, currentBPM, canUseExternalMidi]);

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

  const toggleView = useCallback(() => {
    uiStore.toggleView();
  }, [uiStore]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "d") return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) {
        return;
      }
      event.preventDefault();
      toggleView();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleView]);

  useEffect(() => {
    try {
      localStorage.setItem(PERFORMANCE_VARIANT_STORAGE_KEY, performanceVariant);
    } catch {
      // ignore storage errors
    }
  }, [performanceVariant]);

  useEffect(() => {
    isBPMTrackingRef.current = _isBPMTracking;
  }, [_isBPMTracking]);

  useEffect(() => {
    smartAudioRef.current?.setSensitivity(micSensitivity);
    keyDetectorRef.current?.setSensitivity(micSensitivity);
  }, [micSensitivity]);

  useEffect(() => {
    synthRef.current = new SynthEngine();
    setInternalPresetNames(synthRef.current.getPresetNames());
    setInternalPresetIndex(synthRef.current.getCurrentPresetIndex());
    setAdsrDebug(synthRef.current.getCurrentAdsr());
    arpRef.current = new Arpeggiator();
    externalMidiRef.current = new ExternalMidiLayer();
    trackerRef.current = new HandTracker();
    trackerRef.current.setHandMode(isLeftHandNotes);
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

    return () => {
      trackerRef.current?.dispose();
      keyDetectorRef.current?.stop();
      smartAudioRef.current?.stop();
      synthRef.current?.dispose();
      externalMidiRef.current?.stopAll();
      arpRef.current?.dispose();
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
    if (audioLayerMode !== 'internal' || !autoInternalPresetEnabled || !detectedGenre) return;
    const nextIndex = mapGenreToInternalPresetIndex(detectedGenre);
    const applied = synthRef.current?.setPresetByIndex(nextIndex);
    if (typeof applied === 'number') {
      setInternalPresetIndex(applied);
    }
  }, [audioLayerMode, autoInternalPresetEnabled, detectedGenre]);

  useEffect(() => {
    if (audioLayerMode === 'external') {
      synthRef.current?.stop();
    } else {
      externalMidiRef.current?.stopAll();
    }
  }, [audioLayerMode]);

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
    setAudioLayerMode('external');
    if (!externalMidiRef.current?.isReady()) {
      await refreshMidiOutputs();
    }
    return Boolean(externalMidiRef.current?.isReady());
  }, [refreshMidiOutputs]);

  useEffect(() => {
    if (isSmartAudioActive && selectedCamelotKey && !canUseExternalMidi) {
      const scaleNotes = getMidiScaleNotesForKeyAndScale(selectedCamelotKey, selectedScaleRef.current);
      if (scaleNotes && scaleNotes.length > 0) {
        const rootNote = scaleNotes[Math.floor(scaleNotes.length / 2)];
        synthRef.current?.start();
        synthRef.current?.setFrequencyFromMidi(rootNote);
        synthRef.current?.setVolume(0.3);
        setTimeout(() => synthRef.current?.stop(), 200);
      }
    }
  }, [selectedCamelotKey, isSmartAudioActive, canUseExternalMidi]);

  useEffect(() => {
    if (isSimulating && synthRef.current) {
      const noteX = isLeftHandNotes ? simX : 0.5;
      const filterY = isLeftHandNotes ? simY : 0.5;
      
      // Filter: Y axis
      if (!canUseExternalMidi) {
        synthRef.current.setFilterCutoff(filterY);
      }
      setCurrentFilter(filterY);
      
      if (simPinch) {
        // Pitch: X axis
        const midiNote = quantizeToNamedScale(noteX, selectedCamelotKey, selectedScaleRef.current);
        setCurrentNote(midiNote);
        setCurrentNoteName(midiToNoteName(midiNote));
        if (canUseExternalMidi) {
          externalMidiRef.current?.playLegato(midiNote, 104);
        } else {
          synthRef.current.start();
          synthRef.current.setFrequencyFromMidi(midiNote);
          synthRef.current.setVolume(0.5);
        }
      } else {
        if (canUseExternalMidi) {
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
  }, [isSimulating, simY, simX, simPinch, selectedCamelotKey, isLeftHandNotes, canUseExternalMidi]);

  const handleTrackingError = async (error: unknown) => {
    console.error("[App] Hand tracking error:", error);
    await stopTracking();
    alert("Hand tracking stopped: " + (error instanceof Error ? error.message : String(error)) + "\n\nIf camera access failed, check System Preferences → Privacy → Camera");
  };

  const startTracking = async () => {
    if (!videoRef.current || !canvasRef.current || !trackerRef.current) {
      console.error("[App] Missing refs");
      return;
    }

    try {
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

      console.log("[App] Calling getUserMedia...");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false
      });
      streamRef.current = stream;
      console.log("[App] Camera stream obtained:", stream.id);

      // Put stream on video element
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      console.log("[App] Video playing");

      console.log("[App] Starting hand tracking...");
      await trackerRef.current.initialize(
        videoRef.current,
        canvasRef.current,
        handleGesture,
        (error) => { void handleTrackingError(error); }
      );
      await trackerRef.current.start();
      console.log("[App] Tracking started");
      setIsTracking(true);
    } catch (error) {
      await handleTrackingError(error);
    }
  };

  const stopTracking = async () => {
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
    if (canUseExternalMidi) {
      externalMidiRef.current?.stopAll();
    } else {
      synthRef.current?.stop();
    }
  };

  const startSimulation = () => {
    setIsSimulating(true);
    setIsTracking(false);
  };

  const stopSimulation = () => {
    setIsSimulating(false);
    if (canUseExternalMidi) {
      externalMidiRef.current?.stopAll();
    } else {
      synthRef.current?.stop();
    }
    setGestureState({ leftHand: null, rightHand: null });
  };

  const handleTestSound = async () => {
    if (canUseExternalMidi) {
      externalMidiRef.current?.trigger(69, 280, 108);
    } else {
      synthRef.current?.triggerNote(440);
    }
    if (arpRef.current && !arpRef.current.isReady()) {
      await arpRef.current.initialize();
    }
  };

  const playCalibrationNote = (midiNote: number) => {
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
      setCurrentBPM(0);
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
      setDetectedNote(null);
      setDetectedKey(null);
      setDetectedNotes([]);
      setDetectionScore(0);
      pendingKeyRef.current = null;
      feedbackSessionStartedAtRef.current = Date.now();
      feedbackSessionIdRef.current = createFeedbackSessionId();
      
      await smartAudioRef.current?.start({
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
          setCurrentBPM(displayBpm);
          currentBPMRef.current = displayBpm;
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
            setSelectedScaleName(scaleName);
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
              setSelectedCamelotKey(normalizedKey);
              if (scaleModeRef.current === 'auto' && !lastScaleRef.current) {
                const mapped = CAMELOT_TO_SCALE[normalizedKey];
                if (mapped) {
                  setSelectedScaleName(mapped);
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
      setIsSmartAudioActive(true);
    }
  };

  const handleCamelotChange = (key: string) => {
    setSelectedCamelotKey(key);
  };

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
    setAudioLayerMode('internal');
    setAutoInternalPresetEnabled(false);
    const next = synthRef.current?.shiftPreset(delta);
    if (typeof next === 'number') {
      setInternalPresetIndex(next);
    }
  };

  const handleToggleView = useCallback(() => {
    if (isTracking) {
      void stopTracking();
    }
    if (isSimulating) {
      stopSimulation();
    }
    uiStore.toggleView();
  }, [isTracking, isSimulating, uiStore, stopSimulation]);

  if (uiStore.activeView === "performance") {
    return (
      <PerformanceView
        videoRef={videoRef}
        canvasRef={canvasRef}
        isReady={isReady}
        isTracking={isTracking}
        isSmartAudioActive={isSmartAudioActive}
        selectedCamelotKey={selectedCamelotKey}
        selectedScaleName={selectedScaleName}
        keyMode={keyMode}
        scaleMode={scaleMode}
        currentBPM={currentBPM}
        beatPhase={beatPhase}
        predictedKey={predictedKey}
        currentNoteName={currentNoteName}
        performanceVariant={performanceVariant}
        onStartTracking={() => {
          setIsSimulating(false);
          void startTracking();
        }}
        onStopTracking={() => {
          void stopTracking();
        }}
        onToggleSmartAudio={() => {
          void toggleSmartAudio();
        }}
        onTogglePerformanceVariant={() => {
          setPerformanceVariant((prev) => (prev === "v3" ? "v2" : "v3"));
        }}
        onToggleView={handleToggleView}
      />
    );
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
      internalPresetNames={internalPresetNames}
      internalPresetIndex={internalPresetIndex}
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
      onSetIsLeftHandNotes={setIsLeftHandNotes}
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
      onShiftInternalPreset={shiftInternalPreset}
      onSetAutoInternalPresetEnabled={setAutoInternalPresetEnabled}
      onSetAudioLayerMode={setAudioLayerMode}
      onSelectPrevVst={() => {
        setAudioLayerMode("external");
        void selectPrevVst();
      }}
      onSelectNextVst={() => {
        setAudioLayerMode("external");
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
