import { useEffect, useMemo, useState } from "react";
import { NOTE_NAMES } from "../music/theory";

const NOTE_PALETTE = [
  "#FF6B6B",
  "#FF8E72",
  "#FFB347",
  "#FFE066",
  "#C5E065",
  "#7BE495",
  "#4ECDC4",
  "#45B7D1",
  "#5C7CFA",
  "#845EF7",
  "#CC5DE8",
  "#FF6B9D",
];

interface VerticalNoteMatrixProps {
  activeNoteName: string | null;
}

const normalizeNote = (noteName: string | null): string | null => {
  if (!noteName) return null;
  const match = noteName.match(/^([A-G]#?)/);
  return match ? match[1] : null;
};

export function VerticalNoteMatrix({ activeNoteName }: VerticalNoteMatrixProps) {
  const active = useMemo(() => normalizeNote(activeNoteName), [activeNoteName]);
  const [pulseNote, setPulseNote] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    setPulseNote(active);
    const timer = window.setTimeout(() => setPulseNote((prev) => (prev === active ? null : prev)), 220);
    return () => window.clearTimeout(timer);
  }, [active]);

  return (
    <div
      className="flex h-[70vh] min-h-[360px] w-20 flex-col gap-1 rounded-xl border border-zinc-800/80 bg-black/45 p-2"
      aria-label="Vertical note matrix"
      data-testid="vertical-note-matrix"
    >
      {NOTE_NAMES.map((note, idx) => {
        const isActive = active === note;
        const isPulse = pulseNote === note;
        const color = NOTE_PALETTE[idx % NOTE_PALETTE.length];
        return (
          <div
            key={note}
            data-testid={`note-cell-${note}`}
            className="relative flex flex-1 items-center justify-center rounded-md border text-[11px] font-semibold text-black transition-all duration-150"
            style={{
              backgroundColor: color,
              borderColor: isActive ? "#ffffff" : "rgba(24,24,27,0.9)",
              opacity: isActive ? 1 : 0.62,
              transform: isActive ? "scale(1.02)" : "scale(1)",
              boxShadow: isPulse ? `0 0 0 2px ${color}, 0 0 16px ${color}` : "none",
            }}
            aria-current={isActive ? "true" : "false"}
          >
            <span className={isActive ? "text-white" : "text-black/75"}>{note}</span>
          </div>
        );
      })}
    </div>
  );
}
