import { describe, expect, it } from 'vitest';
import { parseChordPro } from '../render/parse';
import { stepTranspose, transposeChord, transposeKey, type TransposeState } from './transpose';
import { songChords } from './chords';

/** Walk `n` steps from `start` and return the key names (sounding key). */
function walk(key: string, start: TransposeState, dir: 1 | -1, n: number): string[] {
  const names: string[] = [];
  let cur = start;
  for (let i = 0; i < n; i++) {
    cur = stepTranspose(key, cur, dir);
    names.push(transposeKey(key, cur.transpose, cur.spelling));
  }
  return names;
}

describe('stepTranspose', () => {
  it('walks up through every semitone with both spellings as own steps', () => {
    expect(walk('C', { transpose: 0, spelling: 'auto' }, 1, 17)).toEqual([
      'C#',
      'Db',
      'D',
      'D#',
      'Eb',
      'E',
      'F',
      'F#',
      'Gb',
      'G',
      'G#',
      'Ab',
      'A',
      'A#',
      'Bb',
      'B',
      'B'
    ]);
  });

  it('G → G# → Ab → A as in the todo', () => {
    expect(walk('G', { transpose: 0, spelling: 'auto' }, 1, 3)).toEqual(['G#', 'Ab', 'A']);
  });

  it('walks down in the mirrored order (flat first)', () => {
    expect(walk('A', { transpose: 0, spelling: 'auto' }, -1, 3)).toEqual(['Ab', 'G#', 'G']);
  });

  it('keeps the pitch while changing only the spelling', () => {
    const a = stepTranspose('G', { transpose: 0, spelling: 'auto' }, 1);
    const b = stepTranspose('G', a, 1);
    expect(b.transpose).toBe(a.transpose);
    expect(a.spelling).toBe('sharp');
    expect(b.spelling).toBe('flat');
  });

  it('natural keys fall back to automatic spelling', () => {
    expect(stepTranspose('G', { transpose: 1, spelling: 'flat' }, 1)).toEqual({ transpose: 2, spelling: 'auto' });
  });

  it('starts from the automatic spelling of a black key (Ab original)', () => {
    // Ab is written flat by default, so one step down is G#, a second step down is G
    const a = stepTranspose('Ab', { transpose: 0, spelling: 'auto' }, -1);
    expect(a).toEqual({ transpose: 0, spelling: 'sharp' });
    expect(transposeKey('Ab', a.transpose, a.spelling)).toBe('G#');
    expect(stepTranspose('Ab', a, -1)).toEqual({ transpose: -1, spelling: 'auto' });
  });

  it('stays within ±11 semitones', () => {
    expect(stepTranspose('C', { transpose: 11, spelling: 'auto' }, 1)).toEqual({ transpose: 11, spelling: 'auto' });
    expect(stepTranspose('C', { transpose: -11, spelling: 'auto' }, -1).transpose).toBe(-11);
  });
});

describe('explicit spelling', () => {
  it('respells without a shift (Db → C#)', () => {
    expect(transposeKey('Db', 0, 'sharp')).toBe('C#');
    expect(transposeKey('C#', 0, 'flat')).toBe('Db');
  });

  it('leaves chords untouched without a shift when spelling is automatic', () => {
    expect(transposeKey('Bb', 0)).toBe('Bb');
    expect(transposeKey('Bb', 0, 'auto')).toBe('Bb');
    expect(transposeChord('Bb', 0, false)).toBe('Bb');
  });

  it('applies to slash chords and qualities', () => {
    expect(transposeChord('Abmaj7/Eb', 0, false, true)).toBe('G#maj7/D#');
    expect(transposeChord('C#m7/G#', 0, true, true)).toBe('Dbm7/Ab');
  });

  it('applies to the whole song, lyrics and chord grids', () => {
    const src = '[G]Hallo [C#]Welt\n{start_of_grid}\n|Ab|Bb|\n{end_of_grid}';
    const lines = parseChordPro(src, 1, 'G', true, 'flat');
    const text = JSON.stringify(lines);
    expect(text).toContain('Ab');
    expect(text).toContain('D');
    expect(text).not.toContain('G#');
    const sharp = JSON.stringify(parseChordPro(src, 1, 'G', true, 'sharp'));
    expect(sharp).toContain('G#');
    expect(sharp).not.toContain('"Ab"');
  });

  it('automatic spelling follows the key as before', () => {
    expect(transposeKey('G', 3)).toBe('Bb');
    expect(transposeKey('G', 1)).toBe('Ab');
    expect(transposeKey('E', 2)).toBe('F#');
  });
});

describe('capo and spelling', () => {
  const song = '[A]a [D]b [E]c';

  it('capo shapes take the spelling chosen for the key', () => {
    // transposed 0, capo 1 → shapes shifted by -1
    expect(songChords(song, -1, 'Ab', 'sharp')).toEqual(['G#', 'C#', 'D#']);
    expect(songChords(song, -1, 'Ab', 'flat')).toEqual(['Ab', 'Db', 'Eb']);
  });

  it('capo does not change the chosen key spelling itself', () => {
    expect(transposeKey('Ab', 0, 'sharp')).toBe('G#');
    expect(transposeKey('Ab', -1, 'sharp')).toBe('G');
  });
});
