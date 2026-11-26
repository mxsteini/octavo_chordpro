// Sectionizer: a ChordPro text as rows, and the sections drawn over them.
//
// A row is one line of the text without the section directives ({start_of_verse} … {end_of_verse}). A section covers
// the rows `from` … `to`; its first and last row are always lyric lines. Sections do not overlap. The text is written
// again from the rows and the sections, so lines the sectionizer does not touch come out exactly as they went in.

export type RowType = 'line' | 'blank' | 'other';

export interface Row {
  text: string;
  /** line: lyrics with chords; blank; other: a directive ({title: …}, {c: …}, {chorus}) or a # comment */
  type: RowType;
}

export type SectionDir = 'verse' | 'chorus' | 'bridge';

export interface Section {
  dir: SectionDir;
  label: string;
  from: number;
  to: number;
}

export interface SectionModel {
  rows: Row[];
  /** sorted by `from` */
  sections: Section[];
}

/** What the chips of the sectionizer create. Pre-chorus, instrumental and interlude are verses with their own name. */
export type ChipKind = 'verse' | 'pre-chorus' | 'chorus' | 'bridge' | 'instrumental' | 'interlude';

export const CHIPS: { kind: ChipKind; dir: SectionDir; name: string }[] = [
  { kind: 'verse', dir: 'verse', name: 'Verse' },
  { kind: 'pre-chorus', dir: 'verse', name: 'Pre-Chorus' },
  { kind: 'chorus', dir: 'chorus', name: 'Chorus' },
  { kind: 'bridge', dir: 'bridge', name: 'Bridge' },
  { kind: 'instrumental', dir: 'verse', name: 'Instrumental' },
  { kind: 'interlude', dir: 'verse', name: 'Interlude' }
];

const DIRECTIVE = /^\{([^:}]+)(?::\s*([^}]*))?\}$/;
const START: Record<string, SectionDir> = {
  sov: 'verse',
  start_of_verse: 'verse',
  soc: 'chorus',
  start_of_chorus: 'chorus',
  sob: 'bridge',
  start_of_bridge: 'bridge'
};
const END = new Set(['eov', 'end_of_verse', 'eoc', 'end_of_chorus', 'eob', 'end_of_bridge']);
const DIR_NAME: Record<SectionDir, [string, string]> = {
  verse: ['start_of_verse', 'end_of_verse'],
  chorus: ['start_of_chorus', 'end_of_chorus'],
  bridge: ['start_of_bridge', 'end_of_bridge']
};

/** Read a ChordPro text. A section without an end runs to the end of the text; one without a lyric line is dropped. */
export function parseSections(src: string): SectionModel {
  const rows: Row[] = [];
  const sections: Section[] = [];
  let cur: { dir: SectionDir; label: string; from: number } | null = null;
  const close = () => {
    if (!cur) return;
    let { from } = cur;
    let to = rows.length - 1;
    while (from <= to && rows[from].type !== 'line') from++;
    while (to >= from && rows[to].type !== 'line') to--;
    if (from <= to) sections.push({ dir: cur.dir, label: cur.label, from, to });
    cur = null;
  };
  for (const raw of src.split(/\r?\n/)) {
    const t = raw.trim();
    const d = DIRECTIVE.exec(t);
    if (d) {
      const name = d[1].trim().toLowerCase();
      if (START[name]) {
        close();
        cur = { dir: START[name], label: (d[2] || '').trim(), from: rows.length };
        continue;
      }
      if (END.has(name)) {
        close();
        continue;
      }
    }
    rows.push({ text: raw, type: t === '' ? 'blank' : d || t.startsWith('#') ? 'other' : 'line' });
  }
  close();
  return { rows, sections };
}

/** Write the text again. */
export function writeSections(m: SectionModel): string {
  const out: string[] = [];
  m.rows.forEach((r, i) => {
    const s = m.sections.find((x) => x.from === i);
    if (s) out.push('{' + DIR_NAME[s.dir][0] + (s.label ? ': ' + s.label : '') + '}');
    out.push(r.text);
    const e = m.sections.find((x) => x.to === i);
    if (e) out.push('{' + DIR_NAME[e.dir][1] + '}');
  });
  return out.join('\n');
}

/** The index of the section a row belongs to, or -1. */
export const sectionAt = (m: SectionModel, row: number): number =>
  m.sections.findIndex((s) => row >= s.from && row <= s.to);

/** Can a section be dropped on this row? Only a lyric line that is in no section yet. */
export const canDrop = (m: SectionModel, row: number): boolean => m.rows[row]?.type === 'line' && sectionAt(m, row) < 0;

/** The name a new section gets: "Verse 3" counts on, the others get a number from the second one on. */
export function nextLabel(m: SectionModel, kind: ChipKind): string {
  const name = CHIPS.find((c) => c.kind === kind)!.name;
  const taken = m.sections.map((s) => s.label);
  if (kind === 'verse') {
    const n = Math.max(0, ...taken.map((l) => Number(new RegExp('^' + name + ' (\\d+)$', 'i').exec(l)?.[1]) || 0));
    return name + ' ' + (n + 1);
  }
  if (!taken.some((l) => l.toLowerCase() === name.toLowerCase())) return name;
  let n = 2;
  while (taken.some((l) => l.toLowerCase() === (name + ' ' + n).toLowerCase())) n++;
  return name + ' ' + n;
}

/** Put the row into a new section. Returns the new model and the index of the section, or null when the row is not free. */
export function addSection(
  m: SectionModel,
  kind: ChipKind,
  row: number
): { model: SectionModel; index: number } | null {
  if (!canDrop(m, row)) return null;
  const dir = CHIPS.find((c) => c.kind === kind)!.dir;
  const sections = [...m.sections, { dir, label: nextLabel(m, kind), from: row, to: row }].sort(
    (a, b) => a.from - b.from
  );
  return { model: { rows: m.rows, sections }, index: sections.findIndex((s) => s.from === row) };
}

/**
 * Move the top or bottom edge of a section to a row. The edge stays between the neighbours, the section keeps at
 * least one line, and an edge always lands on a lyric line.
 */
export function resizeSection(m: SectionModel, index: number, edge: 'top' | 'bottom', row: number): SectionModel {
  const s = m.sections[index];
  if (!s) return m;
  let { from, to } = s;
  if (edge === 'top') {
    const lo = m.sections[index - 1] ? m.sections[index - 1].to + 1 : 0;
    from = Math.max(lo, Math.min(s.to, row));
    while (from < s.to && m.rows[from].type !== 'line') from++;
  } else {
    const hi = m.sections[index + 1] ? m.sections[index + 1].from - 1 : m.rows.length - 1;
    to = Math.min(hi, Math.max(s.from, row));
    while (to > s.from && m.rows[to].type !== 'line') to--;
  }
  if (from === s.from && to === s.to) return m;
  return { rows: m.rows, sections: m.sections.map((x, i) => (i === index ? { ...x, from, to } : x)) };
}

/** Take the section away; its lines stay. */
export const removeSection = (m: SectionModel, index: number): SectionModel => ({
  rows: m.rows,
  sections: m.sections.filter((_, i) => i !== index)
});
