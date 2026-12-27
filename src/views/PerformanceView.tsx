import type { RefObject } from "react";
import { Camera, Mic, Square, Waves } from "lucide-react";
import { UnifiedWheel } from "../components/UnifiedWheel";
import { VerticalNoteMatrix } from "../components/VerticalNoteMatrix";
import { CAMELOT_TO_KEY, SCALE_COLORS } from "../music/theory";

interface PerformanceViewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  isReady: boolean;
  isTracking: boolean;
  isSmartAudioActive: boolean;
  selectedCamelotKey: string;
  selectedScaleName: string;
  keyMode: "auto" | "manual";
  scaleMode: "auto" | "manual";
  currentBPM: number;
  beatPhase: number;
  predictedKey: string | null;
  currentNoteName: string | null;
  performanceVariant: "v2" | "v3";
  onStartTracking: () => void;
  onStopTracking: () => void;
  onToggleSmartAudio: () => void;
  onTogglePerformanceVariant: () => void;
  onToggleView: () => void;
}

export function PerformanceView({
  videoRef,
  canvasRef,
  isReady,
  isTracking,
  isSmartAudioActive,
  selectedCamelotKey,
  selectedScaleName,
  keyMode,
  scaleMode,
  currentBPM,
  beatPhase,
  predictedKey,
  currentNoteName,
  performanceVariant,
  onStartTracking,
  onStopTracking,
  onToggleSmartAudio,
  onTogglePerformanceVariant,
  onToggleView,
}: PerformanceViewProps) {
  const accent = SCALE_COLORS[selectedCamelotKey] || "#45B7D1";
  const isV3 = performanceVariant === "v3";

  return (
    <div className="min-h-screen text-white transition-colors duration-300" style={{ backgroundColor: "#050505" }}>
      <button
        type="button"
        onClick={onToggleView}
        className="fixed right-4 top-4 z-30 rounded-full border border-zinc-700 bg-black/70 p-3 text-zinc-200 hover:border-zinc-500"
        title="Open Dev Panel (D)"
      >
        <Waves className="h-4 w-4" />
      </button>

      <main className="relative flex min-h-screen flex-col items-center justify-center px-4 py-8">
        <div className="absolute left-4 top-4 z-20 rounded-lg border border-zinc-800 bg-black/60 px-3 py-2 text-[11px] text-zinc-300">
          <div className="font-semibold" style={{ color: accent }}>
            {selectedCamelotKey} ({CAMELOT_TO_KEY[selectedCamelotKey] || "?"})
          </div>
          <div>{selectedScaleName}</div>
          <div className="text-zinc-400">{keyMode}/{scaleMode} · {currentBPM > 0 ? `${currentBPM} BPM` : "-- BPM"}</div>
        </div>

        {isV3 ? (
          <div className="relative flex h-[82vh] w-full max-w-[1220px] items-center justify-center gap-6">
            <VerticalNoteMatrix activeNoteName={currentNoteName} />

            <div className="relative flex flex-1 items-center justify-center">
              <UnifiedWheel
                currentCamelot={selectedCamelotKey}
                selectedScaleName={selectedScaleName}
                predictedKey={predictedKey}
                size={760}
                bpm={isSmartAudioActive ? currentBPM : 0}
                beatPhase={beatPhase}
                isBeatActive={beatPhase < 0.15}
              />

              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <canvas
                  ref={canvasRef}
                  width={640}
                  height={480}
                  className="h-[58%] w-[58%] max-h-[480px] max-w-[640px] rounded-xl border border-zinc-800/60 bg-transparent opacity-70"
                />
              </div>

              {!isTracking && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/35">
                  <button
                    onClick={onStartTracking}
                    disabled={!isReady}
                    className="rounded-xl border border-cyan-500/60 bg-cyan-600/85 px-8 py-4 text-base font-semibold text-white disabled:opacity-50"
                  >
                    Start
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="relative flex h-[82vh] w-full max-w-[1050px] items-center justify-center">
            <UnifiedWheel
              currentCamelot={selectedCamelotKey}
              selectedScaleName={selectedScaleName}
              predictedKey={predictedKey}
              size={760}
              bpm={isSmartAudioActive ? currentBPM : 0}
              beatPhase={beatPhase}
              isBeatActive={beatPhase < 0.15}
            />

            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <canvas
                ref={canvasRef}
                width={640}
                height={480}
                className="h-[58%] w-[58%] max-h-[480px] max-w-[640px] rounded-xl border border-zinc-800/60 bg-transparent opacity-65"
              />
            </div>

            {!isTracking && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/35">
                <button
                  onClick={onStartTracking}
                  disabled={!isReady}
                  className="rounded-xl border border-cyan-500/60 bg-cyan-600/85 px-8 py-4 text-base font-semibold text-white disabled:opacity-50"
                >
                  Start
                </button>
              </div>
            )}
          </div>
        )}

        <video ref={videoRef} className="pointer-events-none absolute left-[-9999px] top-[-9999px] h-px w-px opacity-0" autoPlay playsInline muted />

        <div className="absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-zinc-800 bg-black/65 px-4 py-3">
          <button
            onClick={onToggleSmartAudio}
            disabled={!isReady}
            className={`rounded-full px-4 py-2 text-xs font-semibold ${isSmartAudioActive ? "bg-red-600 text-white" : "bg-green-600 text-white"}`}
          >
            <span className="inline-flex items-center gap-1">
              <Mic className="h-3 w-3" />
              {isSmartAudioActive ? "Stop" : "Smart Audio"}
            </span>
          </button>
          <button
            onClick={isTracking ? onStopTracking : onStartTracking}
            disabled={!isReady}
            className="rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs text-zinc-200"
          >
            <span className="inline-flex items-center gap-1">
              {isTracking ? <Square className="h-3 w-3" /> : <Camera className="h-3 w-3" />}
              {isTracking ? "Stop Cam" : "Camera"}
            </span>
          </button>
          <button
            onClick={onTogglePerformanceVariant}
            className="rounded-full border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs text-zinc-200"
            title="Toggle performance UI variant"
          >
            {isV3 ? "UI v3" : "UI v2"}
          </button>
        </div>
      </main>
    </div>
  );
}
