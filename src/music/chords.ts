// Guitar chord shapes for the chord diagrams above a song (standard tuning E A D G B e).
//
// A shape comes from the table of open chords or, for everything else, from a movable barre form
// (E form: root on the low E string, A form: root on the A string) placed on the right fret.
// Qualities without a shape of their own are mapped to the closest one and marked `approx`.
import { noteIndex, transposeChord, flatsFor, isExplicitSpelling, type Spelling } from './transpose';

export interface ChordShape {
  /** per string, low E to high e: -1 = not played, 0 = open, n = fret */
  frets: number[];
  /** first fret of the diagram window (1 = the nut is drawn) */
  base: number;
  /** a finger laid flat across strings `from`..`to` (0 = low E) */
  barre?: { fret: number; from: number; to: number };
  /** the shape of a simpler chord stands in for this one (9th, add9, slash bass …) */
  approx?: boolean;
}

// ------------------------------------------------------------------ parsing

const CHORD = /^([A-H][#b]?)([^/]*)(?:\/([A-H][#b]?))?$/;

interface Parsed {
  root: number;
  quality: string;
  bass?: number;
  /** the quality had to be replaced by a simpler one */
  approx: boolean;
}

const QUALITY: Record<string, string> = {
  '': '',
  maj: '',
  M: '',
  m: 'm',
  min: 'm',
  mi: 'm',
  '-': 'm',
  '7': '7',
  dom7: '7',
  m7: 'm7',
  min7: 'm7',
  mi7: 'm7',
  '-7': 'm7',
  maj7: 'maj7',
  M7: 'maj7',
  ma7: 'maj7',
  Δ: 'maj7',
  Δ7: 'maj7',
  sus: 'sus4',
  sus4: 'sus4',
  sus2: 'sus2',
  '2': 'sus2',
  '6': '6',
  m6: 'm6',
  dim: 'dim',
  o: 'dim',
  '°': 'dim',
  dim7: 'dim',
  o7: 'dim',
  '°7': 'dim',
  aug: 'aug',
  '+': 'aug',
  '5': '5'
};

function quality(q: string): { q: string; approx: boolean } {
  if (q in QUALITY) return { q: QUALITY[q], approx: false };
  if (/^(m|min|mi|-)(7|9|11|13)/.test(q) && !/^maj/i.test(q)) return { q: 'm7', approx: true };
  if (/^(maj|M|ma)(9|11|13)/.test(q)) return { q: 'maj7', approx: true };
  if (/^(7|9|11|13)/.test(q)) return { q: '7', approx: true };
  if (/^6\/?9/.test(q)) return { q: '6', approx: true };
  if (/^(m|min|mi|-)/.test(q) && !/^maj/i.test(q)) return { q: 'm', approx: true };
  return { q: '', approx: true };
}

export function parseChord(name: string): Parsed | null {
  const m = CHORD.exec(name.trim());
  if (!m) return null;
  const root = noteIndex(m[1]);
  if (root === undefined) return null;
  const q = quality(m[2]);
  return { root, quality: q.q, bass: m[3] ? noteIndex(m[3]) : undefined, approx: q.approx };
}

// ------------------------------------------------------------------ shapes

/** "x32010" → frets; only single digits, which is all the open position needs. */
const fromString = (s: string): number[] => [...s].map((c) => (c === 'x' ? -1 : Number(c)));

interface Entry {
  frets: string;
  barre?: ChordShape['barre'];
}

/** Open and special shapes, keyed "<pitch class>|<quality>" or with "/<bass pitch class>". */
const OPEN: Record<string, Entry> = {};
const open = (note: string, q: string, frets: string, barre?: ChordShape['barre']) => {
  const [root, bass] = note.split('/').map((n) => noteIndex(n)!);
  OPEN[root + '|' + q + (bass !== undefined ? '/' + bass : '')] = { frets, barre };
};

open('C', '', 'x32010');
open('C', '7', 'x32310');
open('C', 'maj7', 'x32000');
open('C', 'sus4', 'x33011');
open('D', '', 'xx0232');
open('D', 'm', 'xx0231');
open('D', '7', 'xx0212');
open('D', 'maj7', 'xx0222');
open('D', 'm7', 'xx0211');
open('D', 'sus2', 'xx0230');
open('D', 'sus4', 'xx0233');
open('D', '6', 'xx0202');
open('E', '', '022100');
open('E', 'm', '022000');
open('E', '7', '020100');
open('E', 'm7', '020000');
open('E', 'maj7', '021100');
open('E', 'sus4', '022200');
open('F', 'maj7', 'xx3210');
open('G', '', '320003');
open('G', '7', '320001');
open('G', 'maj7', '320002');
open('G', 'sus4', '330013');
open('G', '6', '320000');
open('G', 'sus2', '300033');
open('A', '', 'x02220');
open('A', 'm', 'x02210');
open('A', '7', 'x02020');
open('A', 'm7', 'x02010');
open('A', 'maj7', 'x02120');
open('A', 'sus2', 'x02200');
open('A', 'sus4', 'x02230');
open('B', '7', 'x21202');
open('B', 'm7', 'x20202');
// slash chords that have an own, common shape
open('G/B', '', 'x20003');
open('G/D', '', 'xx0003');
open('D/F#', '', '200232');
open('D/A', '', 'x00232');
open('C/G', '', '332010');
open('C/E', '', '032010');
open('A/C#', '', 'x42220');
open('Am/G', 'm', '302210');
open('Am/E', 'm', '002210');
open('F/C', '', 'x33211', { fret: 1, from: 3, to: 5 });

/** Movable forms, offsets from the root fret ("x" = muted). */
const E_FORM: Record<string, string> = {
  '': '022100',
  m: '022000',
  '7': '020100',
  m7: '020000',
  maj7: '021100',
  sus4: '022200',
  '6': '022120',
  m6: '022020',
  aug: '032110',
  '5': '022xxx'
};
const A_FORM: Record<string, string> = {
  '': 'x02220',
  m: 'x02210',
  '7': 'x02020',
  m7: 'x02010',
  maj7: 'x02120',
  sus4: 'x02230',
  sus2: 'x02200',
  '6': 'x02222',
  m6: 'x02212',
  dim: 'x0121x',
  '5': 'x022xx'
};

function firstFret(frets: number[]): number {
  const pos = frets.filter((f) => f > 0);
  if (!pos.length) return 1;
  return Math.max(...pos) <= 4 ? 1 : Math.min(...pos);
}

/** A finger across several strings at the lowest fret, e.g. the F barre. */
function barreOf(frets: number[], fret: number): ChordShape['barre'] {
  const at = frets.map((f, i) => (f === fret ? i : -1)).filter((i) => i >= 0);
  return at.length >= 2 ? { fret, from: at[0], to: at[at.length - 1] } : undefined;
}

function movable(root: number, q: string): ChordShape | null {
  const e = E_FORM[q];
  const a = A_FORM[q];
  const fe = (root - 4 + 12) % 12;
  const fa = (root - 9 + 12) % 12;
  // the form on the lower fret wins; fret 0 is the open chord
  const useE = e !== undefined && (a === undefined || fe <= fa);
  const f = useE ? fe : fa;
  const tpl = useE ? e : a;
  if (tpl === undefined) return null;
  const frets = [...tpl].map((c) => (c === 'x' ? -1 : f + Number(c)));
  return { frets, base: firstFret(frets), barre: f >= 1 ? barreOf(frets, f) : undefined };
}

/** The shape to draw for a chord name, or null when it is not a chord (N.C., | …). */
export function chordShape(name: string): ChordShape | null {
  const p = parseChord(name);
  if (!p) return null;
  const withBass = p.bass !== undefined ? OPEN[p.root + '|' + p.quality + '/' + p.bass] : undefined;
  const entry = withBass || OPEN[p.root + '|' + p.quality];
  const approx = p.approx || (p.bass !== undefined && p.bass !== p.root && !withBass);
  if (entry) {
    const frets = fromString(entry.frets);
    return { frets, base: firstFret(frets), barre: entry.barre, approx: approx || undefined };
  }
  let shape = movable(p.root, p.quality);
  let fallback = false;
  if (!shape) {
    // no form for this quality: the plain major or minor chord stands in
    shape = movable(p.root, p.quality.startsWith('m') ? 'm' : '');
    fallback = true;
  }
  if (!shape) return null;
  return { ...shape, approx: approx || fallback || undefined };
}

// ------------------------------------------------------------------ chords of a song

/**
 * The distinct chords of a ChordPro text in order of first appearance, shifted by `shift` semitones
 * (transposition minus capo). Only lines of lyrics count, not directives.
 */
export function songChords(source: string, shift: number, key: string, spelling?: Spelling): string[] {
  const flat = flatsFor(key, shift, spelling);
  const seen = new Set<string>();
  const out: string[] = [];
  let abc = false;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    // ABC blocks: their brackets are notes, not chords
    if (abc) {
      if (/^\{\s*end_of_abc\s*\}$/i.test(line)) abc = false;
      continue;
    }
    if (/^\{\s*start_of_abc\b/i.test(line)) {
      abc = true;
      continue;
    }
    if (line.startsWith('{') || line.startsWith('#')) continue;
    for (const m of line.matchAll(/\[([^\]]+)\]/g)) {
      const chord = transposeChord(m[1].trim(), shift, flat, isExplicitSpelling(spelling));
      if (seen.has(chord) || !parseChord(chord)) continue;
      seen.add(chord);
      out.push(chord);
    }
  }
  return out;
}
