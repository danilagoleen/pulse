import { describe, expect, it } from 'vitest';
import { CAMELOT_TO_KEY, KEY_PROFILES, getKeyFromChromagram } from '../music/theory';

// Independent fixtures: chromatic C..B, canonical Camelot numbering.
const major = ['8B','3B','10B','5B','12B','7B','2B','9B','4B','11B','6B','1B'];
const minor = ['5A','12A','7A','2A','9A','4A','11A','6A','1A','8A','3A','10A'];
const majorTemplate = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const minorTemplate = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
const pitch = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const cases = [
  ...major.map((key, root) => ({ key, root, template: majorTemplate })),
  ...minor.map((key, root) => ({ key, root, template: minorTemplate })),
];

describe('Canonical audio key profiles (not the manual wheel)', () => {
  it.each(cases)('$key resolves the independent chroma fixture for semitone $root', ({ key, root, template }) => {
    const chroma = pitch.map((_, i) => template[(i-root+12)%12]);
    expect(CAMELOT_TO_KEY[key]).toBe(pitch[root]);
    expect(getKeyFromChromagram(chroma).key).toBe(key);
    expect(KEY_PROFILES[key]).toEqual(chroma);
    expect(KEY_PROFILES[key].indexOf(Math.max(...KEY_PROFILES[key]))).toBe(root);
    expect(getKeyFromChromagram(chroma.map(v => v*0.37)).key).toBe(key);
  });
});
