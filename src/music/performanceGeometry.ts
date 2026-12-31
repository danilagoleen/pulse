import { CAMELOT_TO_KEY, getMidiScaleNotesForKeyAndScale, NOTE_NAMES } from './theory';

// Existing Pulse Itten-inspired hues, fixed to chromatic pitch classes (C through B).
export const PITCH_COLORS = [
  '#FF6B6B', '#FF8E72', '#FFB347', '#FFE066', '#C5E065', '#7BE495',
  '#4ECDC4', '#45B7D1', '#5C7CFA', '#845EF7', '#CC5DE8', '#FF6B9D',
] as const;

export const CAMELOT_ORDER = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
export const pitchClass = (note: string | null): number => {
  if (!note) return -1;
  const match = /^([A-G])([#b]?)(?:-?\d+)?$/.exec(note);
  if (!match) return -1;
  const root = NOTE_NAMES.indexOf(match[1]);
  return (root + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0) + 12) % 12;
};

// Pitch geometry shares the outer Camelot (B) root coordinate system.
// Derive it from the same canonical key table / sector order, not a second table.
export const CAMELOT_MAJOR_PITCH_ORDER = CAMELOT_ORDER.map(n => pitchClass(CAMELOT_TO_KEY[`${n}B`]));
export const camelotPitchAngle = (pitch: number) => CAMELOT_MAJOR_PITCH_ORDER.indexOf(pitch) * 30 - 90;
export const orderPitchesOnCamelot = (pitches: readonly number[]) =>
  CAMELOT_MAJOR_PITCH_ORDER.filter(pitch => pitches.includes(pitch));

export function harmonySnapshot(camelot: string, scaleName: string) {
  const tonic = CAMELOT_TO_KEY[camelot] || 'C';
  const tonicPitch = pitchClass(tonic);
  const notes = getMidiScaleNotesForKeyAndScale(camelot, scaleName);
  const pitchClasses = [...new Set(notes.map(n => n % 12))].sort((a,b) => a-b);
  return { tonic, tonicPitch, notes, pitchClasses };
}

export const pointOnCircle = (cx: number, cy: number, radius: number, degrees: number) => {
  const a = degrees * Math.PI / 180;
  return { x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) };
};
export function ringSector(cx: number, cy: number, rInner: number, rOuter: number, start: number, end: number) {
  const a = pointOnCircle(cx, cy, rOuter, start), b = pointOnCircle(cx, cy, rOuter, end);
  const c = pointOnCircle(cx, cy, rInner, end), d = pointOnCircle(cx, cy, rInner, start);
  return `M ${a.x} ${a.y} A ${rOuter} ${rOuter} 0 0 1 ${b.x} ${b.y} L ${c.x} ${c.y} A ${rInner} ${rInner} 0 0 0 ${d.x} ${d.y} Z`;
}
