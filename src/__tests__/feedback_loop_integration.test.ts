// @vitest-environment jsdom
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { DevPanelView } from "../views/DevPanelView";
import { buildFeedbackEvent, isValidFeedbackEvent } from "../music/feedbackEvents";

vi.mock("../components/UnifiedWheel", () => ({
  UnifiedWheel: () => React.createElement("div", { "data-testid": "wheel-stub" }),
}));

const noop = () => {};

const makeProps = (onLikeScale: () => void) => ({
  videoRef: { current: null },
  canvasRef: { current: null },
  isReady: true,
  isTracking: false,
  isSimulating: false,
  isSmartAudioActive: true,
  selectedCamelotKey: "8A",
  selectedScaleName: "Dorian",
  predictedKey: null,
  currentBPM: 122,
  beatPhase: 0.2,
  isLeftHandNotes: true,
  detectedKey: "8A",
  scaleMode: "auto" as const,
  keyMode: "auto" as const,
  scaleCandidates: [{ name: "Dorian", confidence: 0.66 }],
  detectedGenre: "ambient",
  suggestedVST: [],
  adsrDebug: { attack: 0.1, decay: 0.2, sustain: 0.7, release: 0.5 },
  arpGrooveDebug: { gate: 0.6, swing: 0.5 },
  jepaStatus: "active" as const,
  personalizationEnabled: true,
  preferenceProfileEventCount: 0,
  micSensitivity: 0.5,
  synthStatus: null,
  synthStatusError: null,
  midiLayerError: null,
  vstRackError: null,
  detectedNotes: [],
  CAMELOT_KEYS: ["8A", "8B"],
  midiOutputs: [],
  selectedMidiOutputId: "",
  audioLayerMode: "internal" as const,
  vstRack: null,
  currentProgram: 80,
  autoPresetEnabled: true,
  autoSynthEnabled: true,
  autoInternalPresetEnabled: true,
  internalPresetNames: [],
  internalPresetIndex: 0,
  simX: 0.5,
  simY: 0.5,
  simPinch: false,
  teletypeEntries: [],
  onToggleView: noop,
  onStartTracking: noop,
  onStopTracking: noop,
  onStartSimulation: noop,
  onStopSimulation: noop,
  onSetSimX: noop,
  onSetSimY: noop,
  onSetSimPinch: noop,
  onTestSound: noop,
  onPlayCalibrationNote: noop,
  onToggleSmartAudio: noop,
  onSetIsLeftHandNotes: noop,
  onSetKeyMode: noop,
  onSetSelectedCamelotKey: noop,
  onSetScaleMode: noop,
  onSetSelectedScaleName: noop,
  onSetMicSensitivity: noop,
  onSetPersonalizationEnabled: noop,
  onLikeScale,
  onDislikeScale: noop,
  onSkipSession: noop,
  onRebuildEngramNow: noop,
  onShiftInternalPreset: noop,
  onSetAutoInternalPresetEnabled: noop,
  onSetAudioLayerMode: noop,
  onSelectPrevVst: noop,
  onSelectNextVst: noop,
  onSetAutoSynthEnabled: noop,
  onRefreshVstRack: noop,
  onHandleSelectMidiOutput: noop,
  onRefreshMidiOutputs: noop,
  onShiftProgram: noop,
  onSetAutoPresetEnabled: noop,
  onRefreshSynthStatus: noop,
  onHandleOpenPluginFolder: noop,
  onHandleLaunchSurge: noop,
  onHandleCamelotChange: noop,
  pipelineBusyStep: null,
  pipelineLastResult: null,
  jepaSnapshot: null,
  onRunPipelineStep: noop,
  onRefreshJepaSnapshot: noop,
});

describe("feedback loop integration", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it("Like Scale click writes valid event and engram rebuild reflects it", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pulse-feedback-it-"));
    tempDirs.push(tempRoot);
    const inputEvents = path.join(tempRoot, "jepa_feedback_events.jsonl");
    const profileOut = path.join(tempRoot, "engram_preference_profile.json");
    const statsOut = path.join(tempRoot, "engram_preference_profile_stats.md");
    writeFileSync(inputEvents, "", "utf-8");

    const onLikeScale = () => {
      const event = buildFeedbackEvent({
        userId: "it-user",
        sessionId: "it-session",
        detectedScale: "Dorian",
        committedScale: "Dorian",
        genre: "ambient",
        bpm: 122,
        confidence: 0.8,
        playSec: 48,
        skipFlag: false,
        explicitFeedback: "like",
        ts: 1_736_000_000_000,
      });
      appendFileSync(inputEvents, `${JSON.stringify(event)}\n`, "utf-8");
    };

    render(React.createElement(DevPanelView, makeProps(onLikeScale)));
    fireEvent.click(screen.getByRole("button", { name: "Like Scale" }));

    const lines = readFileSync(inputEvents, "utf-8").trim().split("\n");
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]);
    expect(isValidFeedbackEvent(parsed)).toBe(true);

    const scriptPath = path.resolve(process.cwd(), "scripts/build_engram_profile.py");
    execFileSync("python3", [scriptPath, "--input", inputEvents, "--profile-output", profileOut, "--stats-output", statsOut], {
      stdio: "pipe",
    });

    const profile = JSON.parse(readFileSync(profileOut, "utf-8"));
    expect(profile.event_count).toBe(1);
    expect(profile.scale_weights.Dorian).toBeGreaterThan(0);
    expect(profile.genre_weights.ambient).toBeGreaterThan(0);
  });

  it("append 2 events then rebuild updates corresponding scale weights", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pulse-feedback-it-"));
    tempDirs.push(tempRoot);
    const inputEvents = path.join(tempRoot, "jepa_feedback_events.jsonl");
    const profileOut = path.join(tempRoot, "engram_preference_profile.json");
    const statsOut = path.join(tempRoot, "engram_preference_profile_stats.md");
    writeFileSync(inputEvents, "", "utf-8");

    const ev1 = buildFeedbackEvent({
      userId: "it-user",
      sessionId: "it-session-1",
      detectedScale: "Dorian",
      committedScale: "Dorian",
      genre: "ambient",
      bpm: 120,
      confidence: 0.9,
      playSec: 60,
      skipFlag: false,
      explicitFeedback: "like",
      ts: 1_736_000_000_000,
    });
    const ev2 = buildFeedbackEvent({
      userId: "it-user",
      sessionId: "it-session-2",
      detectedScale: "Phrygian",
      committedScale: "Phrygian",
      genre: "ambient",
      bpm: 124,
      confidence: 0.8,
      playSec: 12,
      skipFlag: false,
      explicitFeedback: "dislike",
      ts: 1_736_000_050_000,
    });
    appendFileSync(inputEvents, `${JSON.stringify(ev1)}\n`, "utf-8");
    appendFileSync(inputEvents, `${JSON.stringify(ev2)}\n`, "utf-8");

    const scriptPath = path.resolve(process.cwd(), "scripts/build_engram_profile.py");
    execFileSync("python3", [scriptPath, "--input", inputEvents, "--profile-output", profileOut, "--stats-output", statsOut], {
      stdio: "pipe",
    });

    const profile = JSON.parse(readFileSync(profileOut, "utf-8"));
    expect(profile.event_count).toBe(2);
    expect(typeof profile.scale_weights.Dorian).toBe("number");
    expect(typeof profile.scale_weights.Phrygian).toBe("number");
    expect(profile.scale_weights.Dorian).toBeGreaterThan(0);
    expect(profile.scale_weights.Phrygian).toBeLessThan(0);
    expect(profile.scale_weights.Dorian).not.toBe(profile.scale_weights.Phrygian);
  });

  it("rebuild stays backward compatible with legacy events without schema_version", () => {
    const tempRoot = mkdtempSync(path.join(tmpdir(), "pulse-feedback-it-"));
    tempDirs.push(tempRoot);
    const inputEvents = path.join(tempRoot, "jepa_feedback_events.jsonl");
    const profileOut = path.join(tempRoot, "engram_preference_profile.json");
    const statsOut = path.join(tempRoot, "engram_preference_profile_stats.md");
    writeFileSync(inputEvents, "", "utf-8");

    const legacyEvent = {
      user_id: "legacy-user",
      session_id: "legacy-session",
      ts: 1_736_000_000_000,
      detected_scale: "Mixolydian",
      committed_scale: "Mixolydian",
      genre: "house",
      bpm: 124,
      confidence: 0.72,
      play_sec: 44,
      skip_flag: false,
      explicit_feedback: "like",
    };
    const v1Event = buildFeedbackEvent({
      userId: "new-user",
      sessionId: "new-session",
      detectedScale: "Mixolydian",
      committedScale: "Mixolydian",
      genre: "house",
      bpm: 124,
      confidence: 0.8,
      playSec: 50,
      skipFlag: false,
      explicitFeedback: "like",
      ts: 1_736_000_010_000,
    });
    appendFileSync(inputEvents, `${JSON.stringify(legacyEvent)}\n`, "utf-8");
    appendFileSync(inputEvents, `${JSON.stringify(v1Event)}\n`, "utf-8");

    const scriptPath = path.resolve(process.cwd(), "scripts/build_engram_profile.py");
    execFileSync("python3", [scriptPath, "--input", inputEvents, "--profile-output", profileOut, "--stats-output", statsOut], {
      stdio: "pipe",
    });

    const profile = JSON.parse(readFileSync(profileOut, "utf-8"));
    expect(profile.event_count).toBe(2);
    expect(profile.scale_weights.Mixolydian).toBeGreaterThan(0);
    const statsText = readFileSync(statsOut, "utf-8");
    expect(statsText).toContain("schema_version | count");
    expect(statsText).toContain("0 | 1");
    expect(statsText).toContain("1 | 1");
  });
});
