// Parsing ChordPro into render lines, and reading its directives.

import { classify, HAIRPINS } from '../core/tokens';
import { flatsFor, isExplicitSpelling, transposeChord, type Spelling } from '../music/transpose';

/** A mark ([*mf], [*STOP]) or a jump ([*→ Bridge]) standing in front of a word. */
export interface WordMark {
  type: 'mark' | 'jump';
  value: string;
}

export interface Word {
  chord: string;
  lyric: string;
  showChord: boolean;
  /** marks and jumps in front of this word, in source order */
  marks?: WordMark[];
}

/**
 * The part of a crescendo or decrescendo (a start tag and an end tag) on one lyric line. It runs over the words
 * `from` … `to - 1` of the line (`to` = number of words when it goes on in the next line). `f0`, `f1` tell how open
 * the hairpin is at the start and at the end of this part (0 … 1 of its whole length, also over several lines).
 */
export interface LinePin {
  kind: (typeof HAIRPINS)[number];
  from: number;
  to: number;
  f0: number;
  f1: number;
}
/** words that must stay together (a chord inside a word glues both halves) */
export type WordGroup = Word[];

/** A line of a ChordPro song as the song view draws it. */
export type ChordProLine =
  | { kind: 'title'; text: string; sub: string; badge: string }
  | { kind: 'meta'; items: MetaItem[] }
  | { kind: 'diagrams'; chords: string[] }
  | { kind: 'label'; text: string; role: LabelRole }
  | { kind: 'gap' }
  | { kind: 'grid'; cells: string[] }
  | { kind: 'note'; text: string }
  /** an ABC block ({start_of_abc} … {end_of_abc}), drawn as notes; `transpose` in semitones */
  | { kind: 'abc'; source: string; label: string; transpose: number }
  | { kind: 'lyric'; indent: boolean; hasChords: boolean; groups: WordGroup[]; pins?: LinePin[] };

/** One "other" directive shown under the title, e.g. Tempo 72. */
export interface MetaItem {
  name: string;
  label: string;
  value: string;
  size: number;
  color: string;
}

const DIRECTIVE_ALIAS: Record<string, string> = {
  t: 'title',
  st: 'subtitle',
  c: 'comment',
  ci: 'comment_italic',
  g: 'grid',
  soc: 'start_of_chorus',
  eoc: 'end_of_chorus',
  sov: 'start_of_verse',
  eov: 'end_of_verse',
  sob: 'start_of_bridge',
  eob: 'end_of_bridge',
  ns: 'new_song',
  ng: 'no_grid'
};

/** Long name of a directive: "soc" → "start_of_chorus". */
export function canonicalDirective(raw: string): string {
  const n = raw.trim().toLowerCase();
  return DIRECTIVE_ALIAS[n] || n;
}

/** Directives the song view draws in its own way; every other directive with a value is an "other tag". */
export const RENDERED_DIRECTIVES = new Set([
  'title',
  'subtitle',
  'artist',
  'key',
  'start_of_verse',
  'end_of_verse',
  'start_of_chorus',
  'end_of_chorus',
  'start_of_bridge',
  'end_of_bridge',
  'chorus',
  'comment',
  'comment_italic',
  'grid',
  'note'
]);

const DIRECTIVE_LABELS: Record<string, string> = {
  tempo: 'Tempo',
  time: 'Takt',
  capo: 'Capo',
  year: 'Jahr',
  copyright: 'Copyright',
  ccli: 'CCLI',
  composer: 'Komponist',
  lyricist: 'Texter',
  album: 'Album',
  duration: 'Dauer',
  sorttitle: 'Sortiertitel'
};

/** "ccli_song_number" → "Ccli song number"; common ones get a German name. */
export function directiveLabel(name: string): string {
  if (DIRECTIVE_LABELS[name]) return DIRECTIVE_LABELS[name];
  const t = name.replace(/_/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** All directives that carry a value and are not drawn by the song view itself, in file order. */
export function otherDirectives(src: string): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  src.split(/\r?\n/).forEach((raw) => {
    const d = DIRECTIVE.exec(raw.trim());
    if (!d) return;
    const name = canonicalDirective(d[1]);
    const value = (d[2] || '').trim();
    if (value && !RENDERED_DIRECTIVES.has(name)) out.push({ name, value });
  });
  return out;
}

export type LabelRole = 'verse' | 'chorus' | 'bridge' | 'comment';

const BRIDGE = /^(bridge|brücke|bruecke)\b/i;

/** A directive line: `{name}` or `{name: value}`. */
export const DIRECTIVE = /^\{([^:}]+)(?::\s*([^}]*))?\}$/;

/** Split chord segments into words so long lines wrap between words. */
interface Seg {
  chord: string;
  lyric: string;
  marks?: WordMark[];
  /** hairpin ids that start / end in front of this segment */
  pinStart?: number[];
  pinEnd?: number[];
}

function wordGroups(
  segs: Seg[],
  show: boolean
): { groups: WordGroup[]; pinStart: Map<number, number>; pinEnd: Map<number, number> } {
  const words: Word[] = [];
  const pinStart = new Map<number, number>();
  const pinEnd = new Map<number, number>();
  segs.forEach((sg) => {
    const parts = sg.lyric.match(/\S+\s*|\s+/g) || ['\u00a0'];
    parts.forEach((w, k) => {
      const has = k === 0 && !!sg.chord;
      const word: Word = { chord: has ? sg.chord : '', lyric: w, showChord: show && has };
      if (k === 0) {
        if (sg.marks?.length) word.marks = sg.marks;
        sg.pinStart?.forEach((id) => pinStart.set(id, words.length));
        sg.pinEnd?.forEach((id) => pinEnd.set(id, words.length));
      }
      words.push(word);
    });
  });
  const groups: WordGroup[] = [];
  let cur: WordGroup | null = null;
  words.forEach((w) => {
    if (!cur) {
      cur = [];
      groups.push(cur);
    }
    cur.push(w);
    if (/\s$/.test(w.lyric)) cur = null;
  });
  return { groups, pinStart, pinEnd };
}

/** Parse ChordPro text into render lines. */
export function parseChordPro(
  src: string,
  shift: number,
  key: string,
  showChords: boolean,
  spelling?: Spelling
): ChordProLine[] {
  const flat = flatsFor(key, shift, spelling);
  const respell = isExplicitSpelling(spelling);
  const out: ChordProLine[] = [];
  let chorus = false;
  let chorusRaw: string[] = [];
  let abc: { label: string; lines: string[] } | null = null;

  // hairpins: opened by a start tag, closed by the next end tag of the same kind (see core/hairpins). They may go
  // over several lyric lines of a section; a section end cuts a hairpin without an end back to its first line.
  interface PinPart {
    line: Extract<ChordProLine, { kind: 'lyric' }>;
    from: number;
    to: number;
    chars: number;
  }
  interface OpenPin {
    kind: (typeof HAIRPINS)[number];
    parts: PinPart[];
  }
  const allPins: OpenPin[] = [];
  let open: OpenPin[] = [];

  const settlePins = () => {
    // what is still open has no end: it runs to the end of the line it began in
    for (const pin of open) {
      const first = pin.parts[0];
      first.to = first.line.groups.reduce((n, g) => n + g.length, 0);
      pin.parts.length = 1;
    }
    open = [];
  };
  const finishPins = () => {
    settlePins();
    for (const pin of allPins) {
      const total = pin.parts.reduce((n, p) => n + Math.max(1, p.chars), 0);
      let acc = 0;
      for (const p of pin.parts) {
        const len = Math.max(1, p.chars);
        (p.line.pins ??= []).push({ kind: pin.kind, from: p.from, to: p.to, f0: acc / total, f1: (acc + len) / total });
        acc += len;
      }
    }
  };

  const lyric = (t: string, inChorus: boolean) => {
    const parts = t.split(/\[([^\]]*)\]/);
    const segs: Seg[] = [];
    // what stands in front of the next text: marks, jumps, hairpin starts and ends
    let pend: Pick<Seg, 'marks' | 'pinStart' | 'pinEnd'> = {};
    const pinOps: { id: number; end: boolean; at: number }[] = [];
    let pos = 0; // characters of text so far
    const push = (chord: string, text: string) => {
      segs.push({ chord, lyric: text || '\u00a0', ...pend });
      pos += text.length;
      pend = {};
    };
    if (parts[0] !== '') push('', parts[0]);
    const startedHere: { id: number; pin: OpenPin }[] = [];
    const ended: { pin: OpenPin; at: number }[] = [];
    for (let i = 1; i < parts.length; i += 2) {
      const tag = classify(parts[i]);
      const text = parts[i + 1] || '';
      const hair = tag.type === 'mark' ? /^(\/?)(cresc\.|decresc\.)$/.exec(tag.value) : null;
      if (hair) {
        const kind = hair[2] as (typeof HAIRPINS)[number];
        if (!hair[1]) {
          const pin: OpenPin = { kind, parts: [] };
          allPins.push(pin);
          open.push(pin);
          startedHere.push({ id: allPins.length - 1, pin });
          (pend.pinStart ??= []).push(allPins.length - 1);
          pinOps.push({ id: allPins.length - 1, end: false, at: pos });
        } else {
          const pin = open.find((o) => o.kind === kind);
          if (pin) {
            open.splice(open.indexOf(pin), 1);
            const id = allPins.indexOf(pin);
            (pend.pinEnd ??= []).push(id);
            ended.push({ pin, at: pos });
            pinOps.push({ id, end: true, at: pos });
          }
        }
        if (text) push('', text);
      } else if (tag.type === 'mark' || tag.type === 'jump') {
        (pend.marks ??= []).push({ type: tag.type, value: tag.value });
        if (text) push('', text);
      } else {
        push(transposeChord(parts[i], shift, flat, respell), text);
      }
    }
    // marks or hairpin ends at the end of the line: they stand after the last word
    if (pend.marks || pend.pinStart || pend.pinEnd) push('', '');
    const hasChords = segs.some((s) => s.chord);
    const w = wordGroups(segs, showChords && hasChords);
    const count = w.groups.reduce((n, g) => n + g.length, 0);
    const line: Extract<ChordProLine, { kind: 'lyric' }> = {
      kind: 'lyric',
      indent: inChorus,
      hasChords,
      groups: w.groups
    };
    out.push(line);
    // the parts of the hairpins on this line: the ones carried over from earlier lines, and the ones that begin here
    const begins = new Map(startedHere.map((x) => [x.pin, w.pinStart.get(x.id) ?? 0]));
    const endsAt = new Map(ended.map((x) => [x.pin, w.pinEnd.get(allPins.indexOf(x.pin)) ?? count]));
    const charsAt = new Map(pinOps.map((o) => [o.id + (o.end ? 'e' : 's'), o.at]));
    for (const pin of allPins) {
      const isOpen = open.includes(pin);
      const begin = begins.get(pin);
      const end = endsAt.get(pin);
      if (begin === undefined && end === undefined && !isOpen) continue;
      if (begin === undefined && !pin.parts.length) continue; // closed before it began: not possible, but safe
      const id = allPins.indexOf(pin);
      const from = begin ?? 0;
      const to = end ?? count;
      const c0 = begin === undefined ? 0 : (charsAt.get(id + 's') ?? 0);
      const c1 = end === undefined ? pos : (charsAt.get(id + 'e') ?? pos);
      pin.parts.push({ line, from, to, chars: Math.max(0, c1 - c0) });
    }
  };

  /** one source line; `replay` = a line of the last chorus, repeated by {chorus} */
  const step = (raw: string, replay: boolean) => {
    const t = raw.trim();
    const d = DIRECTIVE.exec(t);
    const name = d ? d[1].trim().toLowerCase() : '';
    // an ABC block keeps its lines as they are; chords in it are notes, not chord names
    if (abc) {
      if (name === 'end_of_abc') {
        out.push({ kind: 'abc', source: abc.lines.join('\n'), label: abc.label, transpose: shift });
        abc = null;
      } else abc.lines.push(raw);
      if (chorus && !replay) chorusRaw.push(raw);
      return;
    }
    if (name === 'start_of_abc') {
      abc = { label: (d![2] || '').trim().replace(/^label\s*=\s*"?(.*?)"?$/i, '$1'), lines: [] };
      if (chorus && !replay) chorusRaw.push(raw);
      return;
    }
    if (replay) {
      if (!d && t && !t.startsWith('#')) lyric(t, true);
      return;
    }
    if (d) {
      const val = (d[2] || '').trim();
      if (name === 'soc' || name === 'start_of_chorus') {
        chorus = true;
        chorusRaw = [];
        settlePins();
        out.push({ kind: 'label', text: val || 'Refrain', role: 'chorus' });
      } else if (name === 'eoc' || name === 'end_of_chorus') {
        chorus = false;
      } else if (name === 'chorus') {
        settlePins();
        out.push({ kind: 'label', text: val || 'Refrain', role: 'chorus' });
        chorusRaw.forEach((r) => step(r, true));
      } else if (
        ['sov', 'start_of_verse', 'sob', 'start_of_bridge', 'c', 'comment', 'ci', 'comment_italic'].includes(name)
      ) {
        const isBridge = name.includes('bridge') || name === 'sob';
        const text = val || (isBridge ? 'Bridge' : 'Strophe');
        const role: LabelRole = ['c', 'comment', 'ci', 'comment_italic'].includes(name)
          ? 'comment'
          : isBridge || BRIDGE.test(text)
            ? 'bridge'
            : 'verse';
        settlePins();
        out.push({ kind: 'label', text, role });
      } else if (name === 'grid') {
        out.push({
          kind: 'grid',
          cells: val
            .split('|')
            .map((x) => x.trim())
            .filter(Boolean)
            .map((x) => transposeChord(x, shift, flat, respell))
        });
      } else if (name === 'note') {
        out.push({ kind: 'note', text: val });
      }
      return;
    }
    if (t === '') {
      settlePins();
      out.push({ kind: 'gap' });
      return;
    }
    if (t.startsWith('#')) return; // ChordPro comment line
    if (chorus) chorusRaw.push(t);
    lyric(t, chorus);
  };

  src.split(/\r?\n/).forEach((raw) => step(raw, false));
  // an ABC block without its end runs to the end of the song
  if (abc)
    out.push({
      kind: 'abc',
      source: (abc as { lines: string[] }).lines.join('\n'),
      label: (abc as { label: string }).label,
      transpose: shift
    });
  finishPins();
  return out;
}

/**
 * Song metadata stored in ChordPro directives ({title}, {artist}, {key}, {tempo}, {time}).
 * The artist is, in this order: {artist}, a {subtitle} (not one in parentheses such as SongSelect's
 * "(as published by …)"), the lyricist, the composer.
 */
export function chordProMeta(src: string): {
  title?: string;
  artist?: string;
  key?: string;
  bpm?: number;
  time?: string;
  ccli?: string;
} {
  const meta: { title?: string; artist?: string; key?: string; bpm?: number; time?: string; ccli?: string } = {};
  let artist = '';
  let subtitle = '';
  let lyricist = '';
  let composer = '';
  src.split(/\r?\n/).forEach((raw) => {
    const d = DIRECTIVE.exec(raw.trim());
    if (!d) return;
    const name = d[1].trim().toLowerCase();
    const val = (d[2] || '').trim();
    if (name === 'title' || name === 't') meta.title = val;
    else if (name === 'artist') artist = artist || val;
    else if (name === 'subtitle' || name === 'st') subtitle = subtitle || (/^\(.*\)$/.test(val) ? '' : val);
    else if (name === 'key') meta.key = val;
    else if (name === 'tempo') meta.bpm = parseInt(val, 10) || undefined;
    else if (name === 'time') meta.time = val;
    else if (name === 'ccli') meta.ccli = meta.ccli || /\d+/.exec(val)?.[0];
    else if (name === 'meta') meta.ccli = meta.ccli || /^ccli\s+(\d+)\s*$/i.exec(val)?.[1];
    else if (name === 'lyricist') lyricist = lyricist || val;
    else if (name === 'composer') composer = composer || val;
  });
  meta.artist = artist || subtitle || lyricist || composer || undefined;
  return meta;
}

export function plainText(line: string): string {
  return line.replace(/\[[^\]]*\]/g, '');
}

/**
 * Is this text ChordPro? True with at least one directive ({title: …}, {start_of_verse} …)
 * or one chord in brackets ([Am], [G/B] …). Plain lyrics (e.g. a SongSelect text file) are not.
 */
export function looksLikeChordPro(text: string): boolean {
  return /^\s*\{\s*[a-z_]+\s*(?::[^}]*)?\}/im.test(text) || /\[[A-H][#b♯♭]?[^\]\s]{0,12}\]/.test(text);
}
