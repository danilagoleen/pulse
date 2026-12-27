import { useCallback, useState } from "react";

export type PulseViewMode = "performance" | "dev";

export interface PulseUiStore {
  activeView: PulseViewMode;
  setActiveView: (view: PulseViewMode) => void;
  toggleView: () => void;
}

export const DEFAULT_PULSE_VIEW: PulseViewMode = "performance";

export const togglePulseView = (view: PulseViewMode): PulseViewMode =>
  view === "performance" ? "dev" : "performance";

export function usePulseUiStore(initialView: PulseViewMode = DEFAULT_PULSE_VIEW): PulseUiStore {
  const [activeView, setActiveView] = useState<PulseViewMode>(initialView);

  const toggleView = useCallback(() => {
    setActiveView((prev) => togglePulseView(prev));
  }, []);

  return {
    activeView,
    setActiveView,
    toggleView,
  };
}
