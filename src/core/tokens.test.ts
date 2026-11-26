import { describe, expect, it } from 'vitest';
import {
  chordsIn,
  classify,
  parseLine,
  parseSection,
  serializeLine,
  serializeSection,
  tagRanges,
  type LyricLine
} from './tokens';

const lyric = (s: string) => parseLine(s) as LyricLine;

describe('classify', () => {
  it('reads chords, marks and jumps', () => {
    expect(classify('G')).toEqual({ type: 'chord', value: 'G' });
    expect(classify('D/F#')).toEqual({ type: 'chord', value: 'D/F#' });
    expect(classify('*mf')).toEqual({ type: 'mark', value: 'mf' });
    expect(classify('*STOP')).toEqual({ type: 'mark', value: 'STOP' });
    expect(classify('*→ Bridge')).toEqual({ type: 'jump', value: 'Bridge' });
    expect(classify('*-> Refrain 2')).toEqual({ type: 'jump', value: 'Refrain 2' });
  });
});

describe('parseLine', () => {
  it('splits text and tags at gaps', () => {
    expect(lyric('Soon may the [G]Wellerman [D]come')).toEqual({
      kind: 'lyric',
      text: 'Soon may the Wellerman come',
      tags: [
        { type: 'chord', value: 'G', at: 13 },
        { type: 'chord', value: 'D', at: 23 }
      ]
    });
  });

  it('keeps tags at the same gap in order, also at the start and the end', () => {
    const l = lyric('[*mf][G]Soon rum [*STOP]');
    expect(l.text).toBe('Soon rum ');
    expect(l.tags.map((t) => [t.value, t.at])).toEqual([
      ['mf', 0],
      ['G', 0],
      ['STOP', 9]
    ]);
  });

  it('leaves directives, grids and comments raw', () => {
    expect(parseLine('{c: leise}')).toEqual({ kind: 'raw', source: '{c: leise}' });
    expect(parseLine('| [G] | [D] |').kind).toBe('raw');
    expect(parseLine('# Notiz').kind).toBe('raw');
  });

  it('a line without tags is just text', () => {
    expect(lyric('To bring us sugar')).toEqual({ kind: 'lyric', text: 'To bring us sugar', tags: [] });
  });
});

describe('serialize', () => {
  const lines = [
    '[*mf]Soon may the [G]Wellerman [D]come',
    'To bring us [G]sugar and [D]tea and [G]rum [*STOP]',
    "[G]One day, when the ton[C]guin' is [D]done [*→ Bridge]",
    '{c: Schlagzeug}',
    '',
    '[]empty chord'
  ];

  it('round-trips a section unchanged', () => {
    expect(serializeSection(parseSection(lines))).toEqual(lines);
  });

  it('writes jumps in one form', () => {
    expect(serializeLine(parseLine('go [*-> Bridge]'))).toBe('go [*→ Bridge]');
  });
});

describe('chordsIn', () => {
  it('lists chords once, in order, without marks, jumps and grids', () => {
    expect(chordsIn(['[*mf][G]a [D]b', '[C]c [G]d [*→ Bridge]', '| [Am] |'])).toEqual(['G', 'D', 'C']);
  });
});

describe('tagRanges', () => {
  it('gives source offsets across lines and skips raw lines', () => {
    const src = 'a[G]b\n{c: [x]}\n[*mf]c';
    expect(tagRanges(src)).toEqual([
      { from: 1, to: 4, type: 'chord', value: 'G' },
      { from: 15, to: 20, type: 'mark', value: 'mf' }
    ]);
    expect(src.slice(15, 20)).toBe('[*mf]');
  });
});
