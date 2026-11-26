// Crescendo and decrescendo: a start tag and an end tag, `[*cresc.]` … `[*/cresc.]`. They may lie in different lines
// of the section. A start is paired with the next end of the same kind after it; a start without an end runs to the
// end of its line.

import { insertTag, removeTag } from './ops';
import { HAIRPINS, type LyricLine, type SectionLine, type Tag } from './tokens';

export type HairpinKind = (typeof HAIRPINS)[number];

/** Position of a tag in a section. */
export interface TagRef {
  line: number;
  index: number;
}

export interface Hairpin {
  kind: HairpinKind;
  start: TagRef;
  end: TagRef | null;
}

export const hairpinEnd = (kind: HairpinKind) => '/' + kind;

/** Is this tag a hairpin start or end? */
export function hairpinPart(tag: Pick<Tag, 'type' | 'value'>): { kind: HairpinKind; end: boolean } | null {
  if (tag.type !== 'mark') return null;
  const end = tag.value.startsWith('/');
  const kind = (end ? tag.value.slice(1) : tag.value) as HairpinKind;
  return HAIRPINS.includes(kind) ? { kind, end } : null;
}

/** Reading order of two places: negative when a comes first. */
export function comparePlaces(a: { line: number; at: number }, b: { line: number; at: number }): number {
  return a.line - b.line || a.at - b.at;
}

/** All hairpins of a section, in reading order of their starts. */
export function hairpins(lines: SectionLine[]): Hairpin[] {
  const out: Hairpin[] = [];
  const open: Hairpin[] = [];
  lines.forEach((l, line) => {
    if (l.kind !== 'lyric') return;
    l.tags.forEach((t, index) => {
      const p = hairpinPart(t);
      if (!p) return;
      if (!p.end) {
        const h: Hairpin = { kind: p.kind, start: { line, index }, end: null };
        out.push(h);
        open.push(h);
        return;
      }
      const i = open.findIndex((h) => h.kind === p.kind);
      if (i >= 0) {
        open[i].end = { line, index };
        open.splice(i, 1);
      }
    });
  });
  return out;
}

/** The place (line and gap) of a tag. */
export const placeOf = (lines: SectionLine[], r: TagRef) => ({
  line: r.line,
  at: (lines[r.line] as LyricLine).tags[r.index].at
});

/** A new hairpin from `at` to `endAt` (default: the end of the line). */
export function insertHairpin(
  lines: SectionLine[],
  kind: HairpinKind,
  line: number,
  at: number,
  endAt?: number
): SectionLine[] {
  const out = lines.slice();
  const l = out[line] as LyricLine;
  const end = Math.max(at, endAt ?? l.text.length);
  out[line] = insertTag(
    insertTag(l, { type: 'mark', value: kind }, at),
    { type: 'mark', value: hairpinEnd(kind) },
    end
  );
  return out;
}

/** Take out a hairpin with both its tags. */
export function removeHairpin(lines: SectionLine[], h: Hairpin): SectionLine[] {
  const out = lines.slice();
  // the later tag first, so the index of the earlier one stays valid
  const refs = [h.start, ...(h.end ? [h.end] : [])].sort((a, b) => b.line - a.line || b.index - a.index);
  for (const r of refs) out[r.line] = removeTag(out[r.line] as LyricLine, r.index);
  return out;
}

/** The partner of a hairpin tag (the end of a start, the start of an end), or null. */
export function partnerOf(lines: SectionLine[], r: TagRef): { hairpin: Hairpin; partner: TagRef | null } | null {
  for (const h of hairpins(lines)) {
    if (h.start.line === r.line && h.start.index === r.index) return { hairpin: h, partner: h.end };
    if (h.end && h.end.line === r.line && h.end.index === r.index) return { hairpin: h, partner: h.start };
  }
  return null;
}

// Moving a whole hairpin: the section's lyric lines are read as one run of text, the hairpin keeps its length in
// characters and may move into other lines.

/** Where each line begins in the run of text (raw lines take no room). */
function runStarts(lines: SectionLine[]): { starts: number[]; total: number } {
  const starts: number[] = [];
  let total = 0;
  for (const l of lines) {
    starts.push(total);
    if (l.kind === 'lyric') total += l.text.length;
  }
  return { starts, total };
}

/** A place as offset in the run of text. */
export function toRun(lines: SectionLine[], p: { line: number; at: number }): number {
  return runStarts(lines).starts[p.line] + p.at;
}

/**
 * An offset in the run of text as place. At the border of two lines `prefer` decides: 'start' gives the beginning of
 * the next line, 'end' the end of the previous one.
 */
export function fromRun(lines: SectionLine[], g: number, prefer: 'start' | 'end'): { line: number; at: number } {
  const { starts } = runStarts(lines);
  const lyric = lines.map((l, i) => i).filter((i) => lines[i].kind === 'lyric');
  for (let k = 0; k < lyric.length; k++) {
    const i = lyric[k];
    const len = (lines[i] as LyricLine).text.length;
    const last = k === lyric.length - 1;
    const inside = prefer === 'start' ? g < starts[i] + len || last : g <= starts[i] + len || last;
    if (inside && (prefer === 'start' || g > starts[i] || k === 0))
      return { line: i, at: Math.max(0, Math.min(len, g - starts[i])) };
  }
  return { line: lyric[0] ?? 0, at: 0 };
}

/** Move a hairpin by `delta` characters; it keeps its length and stays inside the section. */
export function moveHairpin(lines: SectionLine[], h: Hairpin, delta: number): SectionLine[] {
  const { total } = runStarts(lines);
  const s = toRun(lines, placeOf(lines, h.start));
  const e = h.end
    ? toRun(lines, placeOf(lines, h.end))
    : toRun(lines, { line: h.start.line, at: (lines[h.start.line] as LyricLine).text.length });
  const d = Math.max(-s, Math.min(total - e, Math.round(delta)));
  if (!d) return lines;
  const out = removeHairpin(lines, h);
  const a = fromRun(out, s + d, 'start');
  const b = fromRun(out, e + d, 'end');
  out[a.line] = insertTag(out[a.line] as LyricLine, { type: 'mark', value: h.kind }, a.at);
  out[b.line] = insertTag(out[b.line] as LyricLine, { type: 'mark', value: hairpinEnd(h.kind) }, b.at);
  return out;
}
