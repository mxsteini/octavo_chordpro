// Transposition: note names, sharps or flats, transposing chords and keys.

const IDX: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  'E#': 5,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
  'B#': 0,
  H: 11
};
const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** Pitch class 0–11 of a note name (C, F#, Bb, German H), undefined for anything else. */
export function noteIndex(note: string): number | undefined {
  return IDX[note];
}

/** Should the target key be written with flats? */
export function preferFlats(key: string, shift: number): boolean {
  const m = /^([A-H][#b]?)(m?)/.exec(key || 'C');
  if (!m || IDX[m[1]] === undefined) return false;
  const i = (IDX[m[1]] + shift + 120) % 12;
  const major = m[2] ? (i + 3) % 12 : i;
  return [1, 3, 5, 8, 10].includes(major);
}

/** Chosen spelling of black keys: `undefined` = automatic (see `preferFlats`). */
export type Spelling = 'sharp' | 'flat' | 'auto' | undefined;

const explicit = (sp?: Spelling): sp is 'sharp' | 'flat' => sp === 'sharp' || sp === 'flat';

/** Flats or sharps for `key` shifted by `shift`: the explicit choice wins, otherwise automatic. */
export function flatsFor(key: string, shift: number, spelling?: Spelling): boolean {
  return explicit(spelling) ? spelling === 'flat' : preferFlats(key, shift);
}

/**
 * Transposes a chord. With `respell` the chord is rewritten with the given spelling even without a shift
 * (needed when the spelling of the key was chosen explicitly, e.g. Db → C#).
 */
export function transposeChord(chord: string, shift: number, flat: boolean, respell = false): string {
  if (!shift && !respell) return chord;
  return chord
    .split('/')
    .map((p) => {
      const m = /^([A-H][#b]?)(.*)$/.exec(p);
      if (!m || IDX[m[1]] === undefined) return p;
      return (flat ? FLAT : SHARP)[(IDX[m[1]] + shift + 120) % 12] + m[2];
    })
    .join('/');
}

export function transposeKey(key: string, shift: number, spelling?: Spelling): string {
  return transposeChord(key, shift, flatsFor(key, shift, spelling), explicit(spelling));
}

export interface TransposeState {
  transpose: number;
  spelling: Spelling;
}

export const isExplicitSpelling = explicit;

const BLACK = [1, 3, 6, 8, 10];

/**
 * One step up (`dir` = 1) or down (-1) in the key list C, C#, Db, D, D#, Eb … : on a black key the
 * enharmonic spelling is a step of its own (G → G# → Ab → A). The range is ±11 semitones.
 */
export function stepTranspose(key: string, cur: TransposeState, dir: 1 | -1): TransposeState {
  const m = /^([A-H][#b]?)/.exec(key || 'C');
  const base = m && IDX[m[1]] !== undefined ? IDX[m[1]] : 0;
  const pc = (t: number) => (base + t + 120) % 12;
  const flatNow = flatsFor(key, cur.transpose, cur.spelling);
  if (BLACK.includes(pc(cur.transpose))) {
    // second spelling of the same pitch: sharp → flat when going up, flat → sharp when going down
    if (dir === 1 && !flatNow) return { transpose: cur.transpose, spelling: 'flat' };
    if (dir === -1 && flatNow) return { transpose: cur.transpose, spelling: 'sharp' };
  }
  const transpose = Math.max(-11, Math.min(11, cur.transpose + dir));
  if (transpose === cur.transpose) return cur;
  if (!BLACK.includes(pc(transpose))) return { transpose, spelling: 'auto' };
  return { transpose, spelling: dir === 1 ? 'sharp' : 'flat' };
}
