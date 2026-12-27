// @vitest-environment jsdom
import { createRef } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PerformanceView } from "../views/PerformanceView";

vi.mock("../components/UnifiedWheel", () => ({
  UnifiedWheel: () => <div data-testid="mock-wheel">wheel</div>,
}));

afterEach(() => {
  cleanup();
});

const makeProps = (performanceVariant: "v2" | "v3") => ({
  videoRef: createRef<HTMLVideoElement>(),
  canvasRef: createRef<HTMLCanvasElement>(),
  isReady: true,
  isTracking: true,
  isSmartAudioActive: true,
  selectedCamelotKey: "8B",
  selectedScaleName: "Ionian (Major)",
  keyMode: "auto" as const,
  scaleMode: "auto" as const,
  currentBPM: 124,
  beatPhase: 0.1,
  predictedKey: "9B",
  currentNoteName: "E4",
  performanceVariant,
  onStartTracking: vi.fn(),
  onStopTracking: vi.fn(),
  onToggleSmartAudio: vi.fn(),
  onTogglePerformanceVariant: vi.fn(),
  onToggleView: vi.fn(),
});

describe("PerformanceView modes", () => {
  it("renders v3 matrix and v3 badge", () => {
    render(<PerformanceView {...makeProps("v3")} />);
    expect(screen.getByTestId("vertical-note-matrix")).toBeTruthy();
    expect(screen.getByText("UI v3")).toBeTruthy();
  });

  it("keeps v2 fallback without matrix", () => {
    render(<PerformanceView {...makeProps("v2")} />);
    expect(screen.queryByTestId("vertical-note-matrix")).toBeNull();
    expect(screen.getByText("UI v2")).toBeTruthy();
  });
});
