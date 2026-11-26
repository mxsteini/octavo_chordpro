// One ChordPro line as plain text plus tags at letter gaps, and back.
//
// A tag is anything in square brackets: a chord `[G]`, a mark `[*mf]` (an annotation, not transposed) or a jump
// `[*→ Bridge]`. `at` is the gap in the plain text the tag stands at: 0 = before the first letter,
// text.length = after the last one. Tags at the same gap keep their order.

export type TagType = 'chord' | 'mark' | 'jump';

export interface Tag {
  type: TagType;
  /** chord name, mark text ("mf", "STOP") or jump target label ("Bridge") */
  value: string;
  /** gap in the plain text, 0 … text.length */
  at: number;
}

export interface LyricLine {
  kind: 'lyric';
  text: string;
  /** sorted by `at`; tags at the same gap in source order */
  tags: Tag[];
}

/** A line the chord view does not edit: directives (`{c: …}`), chord grids (`| G | D |`), comments (`# …`). */
export interface RawLine {
  kind: 'raw';
  source: string;
}

export type SectionLine = LyricLine | RawLine;

/** Marks offered in the palette. Any other annotation is read as a mark as well. */
export const DYNAMICS = ['pp', 'p', 'mp', 'mf', 'f', 'ff'] as const;
export const HAIRPINS = ['cresc.', 'decresc.'] as const;
export const CUES = ['STOP', 'BREAK', 'Solo', 'Pause'] as const;

const JUMP = /^(?:→|->)\s*(.*)$/;
const TAG = /\[([^\]]*)\]/g;

/** What is inside the brackets → tag type and value. */
export function classify(inner: string): { type: TagType; value: string } {
  if (inner.startsWith('*')) {
    const body = inner.slice(1).trim();
    const j = JUMP.exec(body);
    return j ? { type: 'jump', value: j[1].trim() } : { type: 'mark', value: body };
  }
  return { type: 'chord', value: inner.trim() };
}

/** Tag → its ChordPro source. */
export function tagSource(t: Pick<Tag, 'type' | 'value'>): string {
  if (t.type === 'chord') return '[' + t.value + ']';
  if (t.type === 'jump') return '[*→ ' + t.value + ']';
  return '[*' + t.value + ']';
}

export function isRawLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith('{') || t.startsWith('|') || t.startsWith('#');
}

export function parseLine(line: string): SectionLine {
  if (isRawLine(line)) return { kind: 'raw', source: line };
  const tags: Tag[] = [];
  let text = '';
  let last = 0;
  for (const m of line.matchAll(TAG)) {
    text += line.slice(last, m.index);
    tags.push({ ...classify(m[1]), at: text.length });
    last = m.index! + m[0].length;
  }
  text += line.slice(last);
  return { kind: 'lyric', text, tags };
}

export function serializeLine(line: SectionLine): string {
  if (line.kind === 'raw') return line.source;
  let out = '';
  let pos = 0;
  for (const t of line.tags) {
    out += line.text.slice(pos, t.at) + tagSource(t);
    pos = t.at;
  }
  return out + line.text.slice(pos);
}

/** Which lines lie in an ABC block ({start_of_abc} … {end_of_abc}, both included): their brackets are notes. */
export function abcMask(lines: string[]): boolean[] {
  let inside = false;
  return lines.map((l) => {
    const t = l.trim();
    if (inside) {
      if (/^\{\s*end_of_abc\s*\}$/i.test(t)) inside = false;
      return true;
    }
    if (/^\{\s*start_of_abc\b/i.test(t)) inside = true;
    return inside;
  });
}

export const parseSection = (lines: string[]): SectionLine[] => {
  const abc = abcMask(lines);
  return lines.map((l, i) => (abc[i] ? { kind: 'raw', source: l } : parseLine(l)));
};
export const serializeSection = (lines: SectionLine[]): string[] => lines.map(serializeLine);

/** The chords of some lines, each once, in order of appearance (for the palette). */
export function chordsIn(lines: string[]): string[] {
  const seen = new Set<string>();
  const abc = abcMask(lines);
  for (const [i, l] of lines.entries()) {
    if (isRawLine(l) || abc[i]) continue;
    for (const m of l.matchAll(TAG)) {
      const t = classify(m[1]);
      if (t.type === 'chord' && t.value) seen.add(t.value);
    }
  }
  return [...seen];
}

/** A tag in source coordinates (for the source view: atomic, locked ranges). */
export interface TagRange {
  from: number;
  to: number;
  type: TagType;
  value: string;
}

/**
 * All tags of a source text (several lines joined with "\n") with their offsets. Raw lines are skipped: their
 * brackets are not tags.
 */
export function tagRanges(source: string): TagRange[] {
  const out: TagRange[] = [];
  let offset = 0;
  const lines = source.split('\n');
  const abc = abcMask(lines);
  for (const [i, line] of lines.entries()) {
    if (!isRawLine(line) && !abc[i]) {
      for (const m of line.matchAll(TAG)) {
        out.push({ from: offset + m.index!, to: offset + m.index! + m[0].length, ...classify(m[1]) });
      }
    }
    offset += line.length + 1;
  }
  return out;
}
