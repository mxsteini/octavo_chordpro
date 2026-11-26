// Changes to a section, without React and without the DOM.
//
// Two coordinate systems:
// - chord view: a `LyricLine` (plain text + tags at gaps). Tags are moved, inserted and removed; the text stays.
// - source view with locked tags: the ChordPro source of the section as one string. Text is edited; every tag stays.

import { tagRanges, tagSource, type LyricLine, type Tag } from './tokens';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Index a tag gets when it is put at gap `at`: after the tags already standing there. */
function slot(tags: Tag[], at: number): number {
  let i = 0;
  while (i < tags.length && tags[i].at <= at) i++;
  return i;
}

/** Put a new tag at a gap (a chord or mark dropped from the palette). */
export function insertTag(line: LyricLine, tag: Omit<Tag, 'at'>, at: number): LyricLine {
  const t: Tag = { ...tag, at: clamp(Math.round(at), 0, line.text.length) };
  const tags = line.tags.slice();
  tags.splice(slot(tags, t.at), 0, t);
  return { ...line, tags };
}

/** Move a tag to another gap of the same line. */
export function moveTag(line: LyricLine, index: number, at: number): LyricLine {
  const tag = line.tags[index];
  if (!tag) return line;
  const rest = line.tags.filter((_, i) => i !== index);
  return insertTag({ ...line, tags: rest }, tag, at);
}

/** Move a tag to another line (dragged across lines). Returns both lines changed. */
export function moveTagAcross(from: LyricLine, index: number, to: LyricLine, at: number): [LyricLine, LyricLine] {
  const tag = from.tags[index];
  if (!tag) return [from, to];
  return [removeTag(from, index), insertTag(to, tag, at)];
}

/** Take a tag out (dragged out of the line). */
export function removeTag(line: LyricLine, index: number): LyricLine {
  if (!line.tags[index]) return line;
  return { ...line, tags: line.tags.filter((_, i) => i !== index) };
}

/** Change the value of a tag (another chord, another jump target). */
export function updateTag(line: LyricLine, index: number, value: string): LyricLine {
  if (!line.tags[index]) return line;
  return { ...line, tags: line.tags.map((t, i) => (i === index ? { ...t, value } : t)) };
}

/** Result of an edit in the source view: the new source and where the cursor goes. */
export interface SourceEdit {
  source: string;
  cursor: number;
}

/**
 * Replace `from`…`to` of the source by `insert`, keeping every tag the range touches. The kept tags follow the
 * inserted text, so a chord whose letters were deleted moves to the next letter that is left.
 *
 * Example: "when the ton[C]guin' is", "ton[C]guin'" replaced by "tonguing" → "when the tonguing[C] is".
 */
export function lockedEdit(source: string, from: number, to: number, insert: string): SourceEdit {
  if (to < from) [from, to] = [to, from];
  const hit = tagRanges(source).filter(
    (r) => (r.from < to && r.to > from) || (from === to && r.from < from && r.to > from)
  );
  const a = hit.length ? Math.min(from, hit[0].from) : from;
  const b = hit.length ? Math.max(to, hit[hit.length - 1].to) : to;
  const kept = hit.map(tagSource).join('');
  return { source: source.slice(0, a) + insert + kept + source.slice(b), cursor: a + insert.length };
}

/**
 * Delete one character next to the cursor, skipping tags: Backspace right after "[G]" deletes the letter before the
 * tag, not the tag. At the start or end of the source nothing changes.
 */
export function lockedDelete(source: string, pos: number, dir: 'back' | 'forward'): SourceEdit {
  const ranges = tagRanges(source);
  let p = pos;
  if (dir === 'back') {
    for (let r = ranges.find((x) => x.to === p); r; r = ranges.find((x) => x.to === p)) p = r.from;
    if (p === 0) return { source, cursor: pos };
    return { source: source.slice(0, p - 1) + source.slice(p, pos) + source.slice(pos), cursor: pos - 1 };
  }
  for (let r = ranges.find((x) => x.from === p); r; r = ranges.find((x) => x.from === p)) p = r.to;
  if (p >= source.length) return { source, cursor: pos };
  return { source: source.slice(0, p) + source.slice(p + 1), cursor: pos };
}

/** Where the cursor may stand in the source with locked tags: never inside a tag. */
export function snapCursor(source: string, pos: number, dir: 'back' | 'forward' = 'forward'): number {
  const r = tagRanges(source).find((x) => x.from < pos && x.to > pos);
  return r ? (dir === 'back' ? r.from : r.to) : pos;
}
