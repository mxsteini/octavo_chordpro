import { describe, expect, it } from 'vitest';
import {
  comparePlaces,
  fromRun,
  hairpinPart,
  hairpins,
  insertHairpin,
  moveHairpin,
  partnerOf,
  removeHairpin,
  toRun
} from './hairpins';
import { parseSection, serializeSection } from './tokens';

describe('hairpins', () => {
  it('reads start and end tags', () => {
    expect(hairpinPart({ type: 'mark', value: 'cresc.' })).toEqual({ kind: 'cresc.', end: false });
    expect(hairpinPart({ type: 'mark', value: '/decresc.' })).toEqual({ kind: 'decresc.', end: true });
    expect(hairpinPart({ type: 'mark', value: 'mf' })).toBeNull();
    expect(hairpinPart({ type: 'chord', value: 'cresc.' })).toBeNull();
  });

  it('pairs a start with the next end of the same kind, also across lines', () => {
    const s = parseSection([
      '[*cresc.]Soon may the [G]Wellerman [*decresc.]come',
      'To bring [*/decresc.]us [*/cresc.]sugar'
    ]);
    expect(hairpins(s)).toEqual([
      { kind: 'cresc.', start: { line: 0, index: 0 }, end: { line: 1, index: 1 } },
      { kind: 'decresc.', start: { line: 0, index: 2 }, end: { line: 1, index: 0 } }
    ]);
  });

  it('a start without an end has no end; an end without a start is ignored', () => {
    expect(hairpins(parseSection(['a [*/cresc.]b [*cresc.]c']))).toEqual([
      { kind: 'cresc.', start: { line: 0, index: 1 }, end: null }
    ]);
  });

  it('inserts a hairpin to the end of the line by default', () => {
    const s = insertHairpin(parseSection(['Soon may the Wellerman']), 'cresc.', 0, 5);
    expect(serializeSection(s)).toEqual(['Soon [*cresc.]may the Wellerman[*/cresc.]']);
    expect(serializeSection(insertHairpin(parseSection(['abcdef']), 'decresc.', 0, 1, 4))).toEqual([
      'a[*decresc.]bcd[*/decresc.]ef'
    ]);
  });

  it('removes both tags of a hairpin, in one line or across lines', () => {
    const one = parseSection(['a[*cresc.]b[G]c[*/cresc.]d']);
    expect(serializeSection(removeHairpin(one, hairpins(one)[0]))).toEqual(['ab[G]cd']);
    const two = parseSection(['a[*cresc.]b', 'c[*/cresc.]d']);
    expect(serializeSection(removeHairpin(two, hairpins(two)[0]))).toEqual(['ab', 'cd']);
  });

  it('finds the partner of a start or an end', () => {
    const s = parseSection(['a[*cresc.]b', 'c[*/cresc.]d']);
    expect(partnerOf(s, { line: 0, index: 0 })?.partner).toEqual({ line: 1, index: 0 });
    expect(partnerOf(s, { line: 1, index: 0 })?.partner).toEqual({ line: 0, index: 0 });
    expect(partnerOf(s, { line: 1, index: 5 })).toBeNull();
  });

  it('compares places in reading order', () => {
    expect(comparePlaces({ line: 0, at: 9 }, { line: 1, at: 0 })).toBeLessThan(0);
    expect(comparePlaces({ line: 1, at: 2 }, { line: 1, at: 2 })).toBe(0);
  });
});

describe('moving a hairpin', () => {
  const two = () => parseSection(['abc[*cresc.]def[*/cresc.]', '{c: x}', 'ghijkl']);

  it('converts places to the run of text and back, skipping raw lines', () => {
    const s = two();
    expect(toRun(s, { line: 2, at: 1 })).toBe(7);
    expect(fromRun(s, 7, 'start')).toEqual({ line: 2, at: 1 });
    expect(fromRun(s, 6, 'start')).toEqual({ line: 2, at: 0 });
    expect(fromRun(s, 6, 'end')).toEqual({ line: 0, at: 6 });
    expect(fromRun(s, 0, 'end')).toEqual({ line: 0, at: 0 });
    expect(fromRun(s, 12, 'start')).toEqual({ line: 2, at: 6 });
  });

  it('moves within a line, keeping the length', () => {
    const s = parseSection(['ab[*cresc.]cd[*/cresc.]efgh']);
    expect(serializeSection(moveHairpin(s, hairpins(s)[0], 3))).toEqual(['abcde[*cresc.]fg[*/cresc.]h']);
  });

  it('moves into the next lyric line', () => {
    const s = two();
    expect(serializeSection(moveHairpin(s, hairpins(s)[0], 4))).toEqual([
      'abcdef',
      '{c: x}',
      'g[*cresc.]hij[*/cresc.]kl'
    ]);
  });

  it('can span lines after the move', () => {
    const s = two();
    expect(serializeSection(moveHairpin(s, hairpins(s)[0], 2))).toEqual([
      'abcde[*cresc.]f',
      '{c: x}',
      'gh[*/cresc.]ijkl'
    ]);
    const t = parseSection(['abc[*cresc.]de[*/cresc.]f', 'ghi']);
    expect(serializeSection(moveHairpin(t, hairpins(t)[0], 2))).toEqual(['abcde[*cresc.]f', 'g[*/cresc.]hi']);
  });

  it('stays inside the section', () => {
    const s = parseSection(['ab[*cresc.]cd[*/cresc.]ef']);
    expect(serializeSection(moveHairpin(s, hairpins(s)[0], -10))).toEqual(['[*cresc.]ab[*/cresc.]cdef']);
    expect(serializeSection(moveHairpin(s, hairpins(s)[0], 10))).toEqual(['abcd[*cresc.]ef[*/cresc.]']);
  });

  it('a hairpin without an end gets one', () => {
    const s = parseSection(['ab[*cresc.]cd']);
    expect(serializeSection(moveHairpin(s, hairpins(s)[0], -1))).toEqual(['a[*cresc.]bc[*/cresc.]d']);
  });
});
