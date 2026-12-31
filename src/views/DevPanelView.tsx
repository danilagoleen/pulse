import type { RefObject } from "react";
import { Camera, MousePointer2, Square, Wrench } from "lucide-react";
import { UnifiedWheel } from "../components/UnifiedWheel";
import {
  CAMELOT_TO_KEY,
  SCALE_COLORS,
  getMidiScaleNotesForKeyAndScale,
  midiToNoteName,
  SCALES_DB,
} from "../music/theory";
import { MidiOutputInfo } from "../audio/ExternalMidiLayer";
import { TeletypeEntry, formatTeletypeTime } from "../utils/teletypeLog";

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

interface DevPanelViewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  isReady: boolean;
  isTracking: boolean;
  isSimulating: boolean;
  isSmartAudioActive: boolean;
  selectedCamelotKey: string;
  selectedScaleName: string;
  predictedKey: string | null;
  currentBPM: number;
  beatPhase: number;
  isLeftHandNotes: boolean;
  detectedKey: string | null;
  scaleMode: "auto" | "manual";
  keyMode: "auto" | "manual";
  scaleCandidates: Array<{ name: string; confidence: number }>;
  detectedGenre: string | null;
  suggestedVST: string[];
  adsrDebug: { attack: number; decay: number; sustain: number; release: number };
  arpGrooveDebug: { gate: number; swing: number };
  jepaStatus: "off" | "active" | "error";
  personalizationEnabled: boolean;
  preferenceProfileEventCount: number;
  micSensitivity: number;
  synthStatus: SynthPluginStatus | null;
  synthStatusError: string | null;
  midiLayerError: string | null;
  vstRackError: string | null;
  detectedNotes: string[];
  CAMELOT_KEYS: string[];
  midiOutputs: MidiOutputInfo[];
  selectedMidiOutputId: string;
  audioLayerMode: "internal" | "external" | "surge" | "dexed";
  vstRack: VstRackInfo | null;
  currentProgram: number;
  autoPresetEnabled: boolean;
  autoSynthEnabled: boolean;
  autoInternalPresetEnabled: boolean;
  internalPresetNames: string[];
  internalPresetIndex: number;
  simX: number;
  simY: number;
  simPinch: boolean;
  teletypeEntries: TeletypeEntry[];
  onToggleView: () => void;
  onStartTracking: () => void;
  onStopTracking: () => void;
  onStartSimulation: () => void;
  onStopSimulation: () => void;
  onSetSimX: (value: number) => void;
  onSetSimY: (value: number) => void;
  onSetSimPinch: (value: boolean) => void;
  onTestSound: () => void;
  onPlayCalibrationNote: (midiNote: number) => void;
  onToggleSmartAudio: () => void;
  onSetIsLeftHandNotes: (value: boolean) => void;
  onSetKeyMode: (mode: "auto" | "manual") => void;
  onSetSelectedCamelotKey: (key: string) => void;
  onSetScaleMode: (mode: "auto" | "manual") => void;
  onSetSelectedScaleName: (name: string) => void;
  onSetMicSensitivity: (value: number) => void;
  onSetPersonalizationEnabled: (value: boolean) => void;
  onLikeScale: () => void;
  onDislikeScale: () => void;
  onSkipSession: () => void;
  onRebuildEngramNow: () => void;
  onShiftInternalPreset: (delta: number) => void;
  onSetAutoInternalPresetEnabled: (value: boolean) => void;
  onSetAudioLayerMode: (mode: "internal" | "external" | "surge" | "dexed") => void;
  onSelectPrevVst: () => void;
  onSelectNextVst: () => void;
  onSetAutoSynthEnabled: (value: boolean) => void;
  onRefreshVstRack: () => void;
  onHandleSelectMidiOutput: (outputId: string) => void;
  onRefreshMidiOutputs: () => void;
  onShiftProgram: (delta: number) => void;
  onSetAutoPresetEnabled: (value: boolean) => void;
  onRefreshSynthStatus: () => void;
  onHandleOpenPluginFolder: () => void;
  onHandleLaunchSurge: () => void;
  onHandleCamelotChange: (key: string) => void;
  pipelineBusyStep: string | null;
  pipelineLastResult: {
    step: string;
    ok: boolean;
    status_code: number;
    stdout: string;
    stderr: string;
    report_path?: string | null;
  } | null;
  jepaSnapshot: {
    project_root: string;
    training_manifest_stats_preview?: string | null;
    scale_ab_offline_preview?: string | null;
    quality_gate_preview?: string | null;
    spectral_events_count: number;
    last_spectral_event_preview?: string | null;
  } | null;
  onRunPipelineStep: (step: "jepa_prepare" | "jepa_verify" | "jepa_engram_build" | "bench_scale_ab_offline" | "quality_gate") => void;
  onRefreshJepaSnapshot: () => void;
}

export function DevPanelView({
  videoRef,
  canvasRef,
  isReady,
  isTracking,
  isSimulating,
  isSmartAudioActive,
  selectedCamelotKey,
  selectedScaleName,
  predictedKey,
  currentBPM,
  beatPhase,
  isLeftHandNotes,
  detectedKey,
  scaleMode,
  keyMode,
  scaleCandidates,
  detectedGenre,
  suggestedVST,
  adsrDebug,
  arpGrooveDebug,
  jepaStatus,
  personalizationEnabled,
  preferenceProfileEventCount,
  micSensitivity,
  synthStatus,
  synthStatusError,
  midiLayerError,
  vstRackError,
  detectedNotes,
  CAMELOT_KEYS,
  midiOutputs,
  selectedMidiOutputId,
  audioLayerMode,
  vstRack,
  currentProgram,
  autoPresetEnabled,
  autoSynthEnabled,
  autoInternalPresetEnabled,
  internalPresetNames,
  internalPresetIndex,
  simX,
  simY,
  simPinch,
  teletypeEntries,
  onToggleView,
  onStartTracking,
  onStopTracking,
  onStartSimulation,
  onStopSimulation,
  onSetSimX,
  onSetSimY,
  onSetSimPinch,
  onTestSound,
  onPlayCalibrationNote,
  onToggleSmartAudio,
  onSetIsLeftHandNotes,
  onSetKeyMode,
  onSetSelectedCamelotKey,
  onSetScaleMode,
  onSetSelectedScaleName,
  onSetMicSensitivity,
  onSetPersonalizationEnabled,
  onLikeScale,
  onDislikeScale,
  onSkipSession,
  onRebuildEngramNow,
  onShiftInternalPreset,
  onSetAutoInternalPresetEnabled,
  onSetAudioLayerMode,
  onSelectPrevVst,
  onSelectNextVst,
  onSetAutoSynthEnabled,
  onRefreshVstRack,
  onHandleSelectMidiOutput,
  onRefreshMidiOutputs,
  onShiftProgram,
  onSetAutoPresetEnabled,
  onRefreshSynthStatus,
  onHandleOpenPluginFolder,
  onHandleLaunchSurge,
  onHandleCamelotChange,
  pipelineBusyStep,
  pipelineLastResult,
  jepaSnapshot,
  onRunPipelineStep,
  onRefreshJepaSnapshot,
}: DevPanelViewProps) {
  const canUseExternalMidi = audioLayerMode === "external";

  return (
    <div
      className="min-h-screen text-white transition-colors duration-300"
      style={{
        backgroundColor: "#000",
        borderLeft: `4px solid ${SCALE_COLORS[selectedCamelotKey] || "#45B7D1"}`,
      }}
    >
      <button
        type="button"
        onClick={onToggleView}
        className="fixed right-4 top-4 z-30 rounded-full border border-zinc-700 bg-black/70 p-3 text-zinc-200 hover:border-zinc-500"
        title="Back to Performance (D)"
      >
        <Wrench className="h-4 w-4" />
      </button>

      <main className="flex flex-1 flex-col items-center p-6">
        <div className="mb-4 text-center">
          <h2 className="mb-2 text-2xl font-light">Dev Panel</h2>
          <p className="text-sm text-zinc-500">Diagnostics, controls, and tuning</p>
        </div>

        <div className="mb-4 flex w-full max-w-[1240px] flex-col gap-2 rounded-lg border border-zinc-800 bg-zinc-950/80 p-3">
          <div className="text-[11px] text-zinc-500">Teletype (last 10)</div>
          <div className="space-y-1 font-mono text-[11px]">
            {teletypeEntries.length === 0 && <div className="text-zinc-600">No events yet</div>}
            {teletypeEntries.map((entry) => (
              <div key={entry.id} className="flex items-center gap-2 text-zinc-300">
                <span className="text-zinc-600">{formatTeletypeTime(entry.at)}</span>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-cyan-300">{entry.tag}</span>
                <span className="truncate">{entry.message}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative h-[480px] w-[640px] overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900">
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full scale-x-[-1] object-cover"
            autoPlay
            playsInline
            muted
          />
          <canvas ref={canvasRef} width={640} height={480} className="absolute inset-0 h-full w-full" />

          {isSimulating && (
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-cyan-900/30 to-purple-900/30" />
          )}

          {!isTracking && !isSimulating && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60">
              <div className="text-center">
                <Camera className="mx-auto mb-4 h-12 w-12 text-zinc-500" />
                <p className="mb-4 text-sm text-zinc-400">Camera not active</p>
                <div className="flex flex-col gap-3">
                  <button
                    onClick={onStartTracking}
                    disabled={!isReady}
                    className="flex items-center gap-2 rounded-lg bg-cyan-700 px-6 py-3 transition-colors hover:bg-cyan-600 disabled:opacity-50"
                  >
                    <Camera className="h-4 w-4" />
                    Start Camera
                  </button>
                  <button
                    onClick={onStartSimulation}
                    disabled={!isReady}
                    className="flex items-center gap-2 rounded-lg bg-purple-700 px-6 py-3 transition-colors hover:bg-purple-600 disabled:opacity-50"
                  >
                    <MousePointer2 className="h-4 w-4" />
                    Simulation Mode
                  </button>
                </div>
              </div>
            </div>
          )}

          {(isTracking || isSimulating) && (
            <button
              onClick={isTracking ? onStopTracking : onStopSimulation}
              className="absolute right-4 top-4 flex items-center gap-2 rounded-lg bg-red-900/80 px-4 py-2 transition-colors hover:bg-red-800"
            >
              <Square className="h-4 w-4" />
              {isTracking ? "Stop Camera" : "Stop Simulation"}
            </button>
          )}

          {isSimulating && (
            <div className="absolute bottom-4 left-4 right-4 rounded-lg bg-black/60 p-4">
              <p className="mb-3 text-xs text-cyan-400">Simulation Controls</p>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-zinc-400">Pitch (X): {simX.toFixed(2)}</label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={simX}
                    onChange={(e) => onSetSimX(parseFloat(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Filter (Y): {simY.toFixed(2)}</label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={simY}
                    onChange={(e) => onSetSimY(parseFloat(e.target.value))}
                    className="w-full accent-purple-400"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => onSetSimPinch(!simPinch)}
                    className={`rounded-lg px-4 py-2 transition-colors ${
                      simPinch ? "bg-green-600 text-white" : "bg-zinc-700 text-zinc-400"
                    }`}
                  >
                    {simPinch ? "ON" : "OFF"}
                  </button>
                  <span className="text-xs text-zinc-500">Toggle sound</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex items-start gap-8">
          <UnifiedWheel
            currentCamelot={selectedCamelotKey}
            selectedScaleName={selectedScaleName}
            predictedKey={predictedKey}
            onCamelotChange={onHandleCamelotChange}
            size={300}
            bpm={isSmartAudioActive ? currentBPM : 0}
            beatPhase={beatPhase}
            isBeatActive={beatPhase < 0.15}
          />

          <div className="flex flex-col gap-2">
            <div className="text-center text-xs text-zinc-400">Calibration - Click to play scale notes</div>
            <div className="flex max-w-[280px] flex-wrap justify-center gap-1">
              {getMidiScaleNotesForKeyAndScale(selectedCamelotKey, selectedScaleName)
                .slice(0, 7)
                .map((midiNote) => (
                  <button
                    key={midiNote}
                    onClick={() => onPlayCalibrationNote(midiNote)}
                    className="rounded bg-zinc-700 px-2 py-1 text-xs transition-colors hover:bg-zinc-600"
                    style={{ borderColor: SCALE_COLORS[selectedCamelotKey] }}
                  >
                    {midiToNoteName(midiNote)}
                  </button>
                ))}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div className="flex gap-3">
              <button
                onClick={onTestSound}
                disabled={!isReady}
                className="rounded-lg bg-zinc-700 px-4 py-2 text-sm transition-colors hover:bg-zinc-600 disabled:opacity-50"
              >
                Test
              </button>

              <button
                onClick={onToggleSmartAudio}
                disabled={!isReady}
                className={`rounded-lg px-6 py-2 font-bold transition-colors disabled:opacity-50 ${
                  isSmartAudioActive ? "bg-red-600 hover:bg-red-500" : "bg-green-600 hover:bg-green-500"
                }`}
              >
                {isSmartAudioActive ? "Stop" : "Smart Audio"}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">Руки:</span>
              <button
                onClick={() => onSetIsLeftHandNotes(!isLeftHandNotes)}
                className={`rounded px-3 py-1 text-xs transition-colors ${
                  isLeftHandNotes ? "bg-cyan-700 text-white" : "bg-purple-700 text-white"
                }`}
              >
                {isLeftHandNotes ? "Лев=Ноты" : "Прав=Ноты"}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">Active key:</span>
              <span className="text-lg font-bold" style={{ color: SCALE_COLORS[selectedCamelotKey] }}>
                {selectedCamelotKey} ({CAMELOT_TO_KEY[selectedCamelotKey] || "?"})
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">Key mode:</span>
              <button
                onClick={() => onSetKeyMode("auto")}
                className={`rounded px-2 py-1 text-[11px] ${
                  keyMode === "auto" ? "bg-cyan-700 text-white" : "bg-zinc-700 text-zinc-300"
                }`}
              >
                Auto
              </button>
              <button
                onClick={() => onSetKeyMode("manual")}
                className={`rounded px-2 py-1 text-[11px] ${
                  keyMode === "manual" ? "bg-cyan-700 text-white" : "bg-zinc-700 text-zinc-300"
                }`}
              >
                Manual
              </button>
              {keyMode === "manual" && (
                <select
                  value={selectedCamelotKey}
                  onChange={(e) => onSetSelectedCamelotKey(e.target.value)}
                  className="max-w-[120px] rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200"
                >
                  {CAMELOT_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {k} ({CAMELOT_TO_KEY[k] || "?"})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {detectedKey && (
              <div className="text-xs text-zinc-500">Detected key: {detectedKey} ({CAMELOT_TO_KEY[detectedKey] || "?"})</div>
            )}

            {selectedScaleName && (
              <div className="space-y-1 text-xs text-cyan-400">
                <div>Scale: {selectedScaleName}</div>
                <div className="flex items-center gap-2">
                  <span className="text-zinc-400">Mode:</span>
                  <button
                    onClick={() => onSetScaleMode("auto")}
                    className={`rounded px-2 py-1 text-[11px] ${
                      scaleMode === "auto" ? "bg-cyan-700 text-white" : "bg-zinc-700 text-zinc-300"
                    }`}
                  >
                    Auto
                  </button>
                  <button
                    onClick={() => onSetScaleMode("manual")}
                    className={`rounded px-2 py-1 text-[11px] ${
                      scaleMode === "manual" ? "bg-cyan-700 text-white" : "bg-zinc-700 text-zinc-300"
                    }`}
                  >
                    Manual
                  </button>
                </div>
                {scaleMode === "manual" && (
                  <select
                    value={selectedScaleName}
                    onChange={(e) => onSetSelectedScaleName(e.target.value)}
                    className="max-w-[220px] rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200"
                  >
                    {SCALES_DB.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
                {scaleMode === "auto" && scaleCandidates.length > 0 && (
                  <div className="text-[11px] text-zinc-400">
                    Top: {scaleCandidates.map((c) => `${c.name} ${(c.confidence * 100).toFixed(0)}%`).join(" · ")}
                  </div>
                )}
              </div>
            )}

            {detectedGenre && (
              <div className="text-xs text-purple-400">
                Genre: {detectedGenre}
                {suggestedVST.length > 0 && <span className="ml-1 text-zinc-400">→ {suggestedVST[0]}</span>}
              </div>
            )}

            <div className="text-[11px] text-zinc-400">
              ADSR:
              <span className="ml-1 text-zinc-300">A {adsrDebug.attack.toFixed(3)}s</span>
              <span className="ml-1 text-zinc-300">D {adsrDebug.decay.toFixed(3)}s</span>
              <span className="ml-1 text-zinc-300">S {adsrDebug.sustain.toFixed(2)}</span>
              <span className="ml-1 text-zinc-300">R {adsrDebug.release.toFixed(3)}s</span>
            </div>
            <div className="text-[11px] text-zinc-500">
              ARP groove: gate {(arpGrooveDebug.gate * 100).toFixed(0)}% · swing {(arpGrooveDebug.swing * 100).toFixed(0)}%
            </div>
            <div className="text-[11px] text-zinc-500">JEPA fallback: {jepaStatus}</div>
            <div className="max-w-[320px] rounded border border-zinc-800 bg-zinc-950/70 p-2 text-[11px]">
              <div className="mb-1 font-semibold text-cyan-300">JEPA Control Center</div>
              <div className="mb-2 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => onRunPipelineStep("jepa_prepare")}
                  disabled={pipelineBusyStep !== null}
                  className="rounded bg-zinc-700 px-2 py-1 hover:bg-zinc-600 disabled:opacity-50"
                >
                  Prepare
                </button>
                <button
                  type="button"
                  onClick={() => onRunPipelineStep("jepa_verify")}
                  disabled={pipelineBusyStep !== null}
                  className="rounded bg-zinc-700 px-2 py-1 hover:bg-zinc-600 disabled:opacity-50"
                >
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => onRunPipelineStep("jepa_engram_build")}
                  disabled={pipelineBusyStep !== null}
                  className="rounded bg-zinc-700 px-2 py-1 hover:bg-zinc-600 disabled:opacity-50"
                >
                  ENGRAM Build
                </button>
                <button
                  type="button"
                  onClick={() => onRunPipelineStep("bench_scale_ab_offline")}
                  disabled={pipelineBusyStep !== null}
                  className="rounded bg-zinc-700 px-2 py-1 hover:bg-zinc-600 disabled:opacity-50"
                >
                  Bench Offline
                </button>
                <button
                  type="button"
                  onClick={() => onRunPipelineStep("quality_gate")}
                  disabled={pipelineBusyStep !== null}
                  className="rounded bg-cyan-800 px-2 py-1 hover:bg-cyan-700 disabled:opacity-50"
                >
                  Quality Gate
                </button>
                <button
                  type="button"
                  onClick={onRefreshJepaSnapshot}
                  disabled={pipelineBusyStep !== null}
                  className="rounded bg-zinc-800 px-2 py-1 hover:bg-zinc-700 disabled:opacity-50"
                >
                  Refresh Snapshot
                </button>
              </div>

              {pipelineBusyStep && (
                <div className="mb-1 text-amber-300">Running: {pipelineBusyStep}</div>
              )}

              {pipelineLastResult && (
                <div className={`mb-1 ${pipelineLastResult.ok ? "text-green-300" : "text-rose-300"}`}>
                  Last: {pipelineLastResult.step} (code {pipelineLastResult.status_code})
                </div>
              )}
              {pipelineLastResult?.report_path && (
                <div className="mb-1 truncate text-zinc-500">Report: {pipelineLastResult.report_path}</div>
              )}

              {jepaSnapshot && (
                <div className="space-y-1 text-zinc-400">
                  <div className="truncate">Root: {jepaSnapshot.project_root}</div>
                  <div>Spectral events: {jepaSnapshot.spectral_events_count}</div>
                  {jepaSnapshot.last_spectral_event_preview && (
                    <div className="truncate text-zinc-500">Last spectral: {jepaSnapshot.last_spectral_event_preview}</div>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="text-zinc-500">Personalization:</span>
              <button
                onClick={() => onSetPersonalizationEnabled(true)}
                className={`rounded px-2 py-1 ${
                  personalizationEnabled ? "bg-green-700 text-white" : "bg-zinc-700 text-zinc-300"
                }`}
              >
                ON
              </button>
              <button
                onClick={() => onSetPersonalizationEnabled(false)}
                className={`rounded px-2 py-1 ${
                  !personalizationEnabled ? "bg-zinc-500 text-white" : "bg-zinc-700 text-zinc-300"
                }`}
              >
                OFF
              </button>
              <span className="text-zinc-500">profile events: {preferenceProfileEventCount}</span>
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={onLikeScale}
                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-green-300 hover:border-green-500"
              >
                Like Scale
              </button>
              <button
                type="button"
                onClick={onDislikeScale}
                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-rose-300 hover:border-rose-500"
              >
                Dislike Scale
              </button>
              <button
                type="button"
                onClick={onSkipSession}
                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300 hover:border-zinc-500"
              >
                Skip Session
              </button>
              <button
                type="button"
                onClick={onRebuildEngramNow}
                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-cyan-300 hover:border-cyan-500"
              >
                Rebuild ENGRAM now
              </button>
            </div>
            <div className="text-[11px] text-zinc-400">Mic sensitivity: {(micSensitivity * 100).toFixed(0)}%</div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={micSensitivity}
              onChange={(e) => onSetMicSensitivity(parseFloat(e.target.value))}
              className="w-[220px] accent-cyan-400"
            />

            {synthStatus && (
              <div className="max-w-[260px] space-y-2 text-xs text-zinc-300">
                <div className="text-zinc-400">Internal Rack: {internalPresetNames[internalPresetIndex] || "Theremin Classic"}</div>
                <div className="flex items-center gap-2">
                  <button onClick={() => onShiftInternalPreset(-1)} className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600">Prev Sound</button>
                  <button onClick={() => onShiftInternalPreset(1)} className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600">Next Sound</button>
                  <button
                    onClick={() => onSetAutoInternalPresetEnabled(!autoInternalPresetEnabled)}
                    className={`rounded px-2 py-1 text-[11px] ${autoInternalPresetEnabled ? "bg-green-700 text-white" : "bg-zinc-700 text-zinc-300"}`}
                  >
                    {autoInternalPresetEnabled ? "Auto" : "Hold"}
                  </button>
                </div>

                <div className="text-zinc-400">
                  Audio Layer:
                  <button
                    onClick={() => onSetAudioLayerMode("internal")}
                    className={`ml-2 rounded px-2 py-1 text-[11px] ${audioLayerMode === "internal" ? "bg-cyan-700 text-white" : "bg-zinc-700 text-zinc-300"}`}
                  >
                    Internal
                  </button>
                  <button
                    onClick={() => onSetAudioLayerMode("external")}
                    className={`ml-2 rounded px-2 py-1 text-[11px] ${audioLayerMode === "external" ? "bg-cyan-700 text-white" : "bg-zinc-700 text-zinc-300"}`}
                  >
                    External MIDI
                  </button>
                  <button onClick={()=>onSetAudioLayerMode("surge")} className={`ml-2 rounded px-2 py-1 text-[11px] ${audioLayerMode==="surge"?"bg-cyan-700 text-white":"bg-zinc-700 text-zinc-300"}`}>Surge XT</button><button onClick={()=>onSetAudioLayerMode("dexed")} className={`ml-2 rounded px-2 py-1 text-[11px] ${audioLayerMode==="dexed"?"bg-cyan-700 text-white":"bg-zinc-700 text-zinc-300"}`}>Dexed</button>
                </div>

                {canUseExternalMidi ? (
                  <>
                    <div className="text-zinc-400">
                      VST Rack: {vstRack?.active_name || "None"}
                      {vstRack && <span className="ml-1 text-zinc-500">({vstRack.plugins.length})</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={onSelectPrevVst}
                        disabled={!vstRack || (vstRack.plugins.length ?? 0) < 2}
                        className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600 disabled:opacity-50"
                      >
                        Prev Synth
                      </button>
                      <button
                        onClick={onSelectNextVst}
                        disabled={!vstRack || (vstRack.plugins.length ?? 0) < 2}
                        className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600 disabled:opacity-50"
                      >
                        Next Synth
                      </button>
                      <button
                        onClick={() => onSetAutoSynthEnabled(!autoSynthEnabled)}
                        className={`rounded px-2 py-1 text-[11px] ${autoSynthEnabled ? "bg-green-700 text-white" : "bg-zinc-700 text-zinc-300"}`}
                      >
                        {autoSynthEnabled ? "Auto" : "Hold"}
                      </button>
                      <button onClick={onRefreshVstRack} className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600">Rescan Rack</button>
                    </div>

                    <div className="text-zinc-400">
                      MIDI Out:
                      <select
                        value={selectedMidiOutputId}
                        onChange={(e) => onHandleSelectMidiOutput(e.target.value)}
                        className="ml-2 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px]"
                      >
                        <option value="">No output</option>
                        {midiOutputs.map((out) => (
                          <option key={out.id} value={out.id}>
                            {out.name}
                          </option>
                        ))}
                      </select>
                      <button onClick={onRefreshMidiOutputs} className="ml-2 rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600">Rescan MIDI</button>
                    </div>

                    <div className="flex items-center gap-2 text-zinc-400">
                      <span>Program: {currentProgram}</span>
                      <button onClick={() => onShiftProgram(-1)} className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600">Prev</button>
                      <button onClick={() => onShiftProgram(1)} className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600">Next</button>
                      <button
                        onClick={() => onSetAutoPresetEnabled(!autoPresetEnabled)}
                        className={`rounded px-2 py-1 text-[11px] ${autoPresetEnabled ? "bg-green-700 text-white" : "bg-zinc-700 text-zinc-300"}`}
                      >
                        {autoPresetEnabled ? "Auto" : "Hold"}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-zinc-500">External rack controls hidden in Internal mode.</div>
                )}

                <div className="text-zinc-400">
                  Surge XT: {synthStatus.surge_vst3 ? "VST3" : "no VST3"} / {synthStatus.surge_fx_vst3 ? "FX" : "no FX"} / {synthStatus.surge_app ? "APP" : "no APP"}
                </div>
                <div className="text-zinc-500">{synthStatus.message}</div>
                <div className="flex gap-2">
                  <button onClick={onRefreshSynthStatus} className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600">Rescan VST</button>
                  <button onClick={onHandleOpenPluginFolder} className="rounded bg-zinc-700 px-2 py-1 text-[11px] hover:bg-zinc-600">Open VST Folder</button>
                  <button
                    onClick={onHandleLaunchSurge}
                    disabled={!synthStatus.surge_app}
                    className="rounded bg-cyan-700 px-2 py-1 text-[11px] hover:bg-cyan-600 disabled:opacity-50"
                  >
                    Launch Surge
                  </button>
                </div>
              </div>
            )}

            {synthStatusError && <div className="max-w-[260px] text-xs text-red-400">{synthStatusError}</div>}
            {midiLayerError && <div className="max-w-[260px] text-xs text-red-400">{midiLayerError}</div>}
            {vstRackError && <div className="max-w-[260px] text-xs text-red-400">{vstRackError}</div>}

            <div className="max-w-[220px] text-xs text-zinc-400">
              {detectedNotes.length > 0 ? `Notes: ${detectedNotes.slice(-7).join(", ")}` : "Play notes to detect key"}
            </div>
          </div>
        </div>

        <div className="mt-4 text-center text-xs text-zinc-500">
          <p>Notes: X=pitch, Y=articulation | Filter: Y=cutoff | Pinch to play</p>
        </div>
      </main>
    </div>
  );
}
