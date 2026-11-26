import { describe, expect, it } from 'vitest';
import { chordShape, parseChord, songChords } from './chords';

/** "x32010" style for readable expectations (frets 10+ in brackets are not needed here). */
const f = (name: string) =>
  chordShape(name)
    ?.frets.map((n) => (n < 0 ? 'x' : n))
    .join(',');

describe('chordShape', () => {
  it('knows the open chords', () => {
    expect(f('C')).toBe('x,3,2,0,1,0');
    expect(f('G')).toBe('3,2,0,0,0,3');
    expect(f('D')).toBe('x,x,0,2,3,2');
    expect(f('Am')).toBe('x,0,2,2,1,0');
    expect(f('Em7')).toBe('0,2,0,0,0,0');
    expect(f('G/B')).toBe('x,2,0,0,0,3');
  });

  it('builds barre chords with the right fret', () => {
    const fSharpM = chordShape('F#m')!;
    expect(fSharpM.frets).toEqual([2, 4, 4, 2, 2, 2]);
    expect(fSharpM.barre).toEqual({ fret: 2, from: 0, to: 5 });
    const bb = chordShape('Bb')!;
    expect(bb.frets).toEqual([-1, 1, 3, 3, 3, 1]);
    expect(bb.barre).toEqual({ fret: 1, from: 1, to: 5 });
    expect(chordShape('F')!.frets).toEqual([1, 3, 3, 2, 1, 1]);
    expect(chordShape('F')!.barre).toEqual({ fret: 1, from: 0, to: 5 });
    expect(chordShape('B')!.frets).toEqual([-1, 2, 4, 4, 4, 2]);
  });

  it('moves the diagram window up for high positions', () => {
    const gSharpM = chordShape('G#m')!;
    expect(gSharpM.frets).toEqual([4, 6, 6, 4, 4, 4]);
    expect(gSharpM.base).toBe(4);
    expect(chordShape('C')!.base).toBe(1);
    expect(chordShape('Cm')!.base).toBe(3);
  });

  it('treats sharps, flats and German H alike', () => {
    expect(f('Db')).toBe(f('C#'));
    expect(f('H7')).toBe(f('B7'));
    expect(f('Bm')).toBe(f('Hm'));
  });

  it('marks a stand-in shape as approximate', () => {
    expect(chordShape('G')!.approx).toBeUndefined();
    expect(chordShape('A9')!.approx).toBe(true);
    expect(chordShape('Cadd9')!.approx).toBe(true);
    expect(chordShape('D/F#')!.approx).toBeUndefined(); // has its own shape
    expect(chordShape('E/G#')!.approx).toBe(true); // bass note only suggested
  });

  it('returns null for things that are not chords', () => {
    for (const s of ['N.C.', '|', 'x2', '', 'Zm']) expect(chordShape(s)).toBeNull();
  });

  it('gives every common chord a playable shape within the diagram', () => {
    const roots = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const quals = ['', 'm', '7', 'm7', 'maj7', 'sus4', 'sus2', '6', 'dim', 'aug', '5', '9', 'add9', 'm9'];
    for (const r of roots) {
      for (const q of quals) {
        const shape = chordShape(r + q);
        expect(shape, r + q).not.toBeNull();
        const played = shape!.frets.filter((n) => n >= 0);
        expect(played.length, r + q).toBeGreaterThanOrEqual(3);
        for (const n of played.filter((x) => x > 0)) {
          expect(n, r + q).toBeGreaterThanOrEqual(shape!.base);
          expect(n, r + q).toBeLessThan(shape!.base + 5);
        }
      }
    }
  });
});

describe('parseChord', () => {
  it('splits root, quality and bass', () => {
    expect(parseChord('Bbm7/Ab')).toMatchObject({ root: 10, quality: 'm7', bass: 8, approx: false });
    expect(parseChord('Fmaj9')).toMatchObject({ root: 5, quality: 'maj7', approx: true });
  });
});

describe('songChords', () => {
  const song =
    '{title: X}\n{c: [Zz] kein Akkord}\n# [Q] Kommentar\n[G]Hallo [C]Welt [G]nochmal\n[Em]zwei [N.C.]drei [D/F#]vier\n';

  it('lists each chord once, in order of appearance, skipping directives and non-chords', () => {
    expect(songChords(song, 0, 'G')).toEqual(['G', 'C', 'Em', 'D/F#']);
  });

  it('applies transposition and capo as one shift (shapes, not sounding chords)', () => {
    expect(songChords(song, -2, 'G')).toEqual(['F', 'Bb', 'Dm', 'C/E']);
    expect(songChords(song, 2, 'G')).toEqual(['A', 'D', 'F#m', 'E/G#']);
  });
});
