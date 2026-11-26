import { describe, expect, it } from 'vitest';
import { parseChordPro, type ChordProLine } from './parse';

const lyrics = (src: string, chords = true) =>
  parseChordPro(src, 0, 'G', chords).filter((l): l is Extract<ChordProLine, { kind: 'lyric' }> => l.kind === 'lyric');
const words = (l: ReturnType<typeof lyrics>[number]) => l.groups.flat();

describe('marks, jumps and hairpins in lyrics', () => {
  it('a mark stands in front of its word and is neither a chord nor transposed', () => {
    const [l] = lyrics('[*mf]Soon may the [G]Wellerman');
    const w = words(l);
    expect(w[0]).toMatchObject({ lyric: 'Soon ', chord: '', marks: [{ type: 'mark', value: 'mf' }] });
    expect(w.find((x) => x.chord)?.chord).toBe('G');
    const t = parseChordPro('[*Em]a [Em]b', 2, 'G', true).filter((x) => x.kind === 'lyric')[0] as ChordProLine & {
      kind: 'lyric';
    };
    expect(words(t)[0].marks).toEqual([{ type: 'mark', value: 'Em' }]);
    expect(words(t)[1].chord).toBe('F#m');
  });

  it('a mark and a chord at the same place: both on one word', () => {
    const [l] = lyrics('[*mf][G]Soon');
    expect(words(l)[0]).toMatchObject({ chord: 'G', showChord: true, marks: [{ value: 'mf' }] });
  });

  it('marks show without chords, and a jump keeps its target', () => {
    const [l] = lyrics('go [*STOP]away [*→ Bridge]', false);
    const marks = words(l).flatMap((w) => w.marks ?? []);
    expect(marks).toEqual([
      { type: 'mark', value: 'STOP' },
      { type: 'jump', value: 'Bridge' }
    ]);
    expect(words(l).every((w) => !w.showChord)).toBe(true);
  });

  it('a mark at the end of a line stands after the last word', () => {
    const [l] = lyrics('rum [*STOP]');
    const w = words(l);
    expect(w[w.length - 1].marks).toEqual([{ type: 'mark', value: 'STOP' }]);
  });

  it('a hairpin in one line: from the word after its start to the word of its end', () => {
    const [l] = lyrics('one [*cresc.]two three [*/cresc.]four');
    expect(l.pins).toEqual([{ kind: 'cresc.', from: 1, to: 3, f0: 0, f1: 1 }]);
    expect(words(l).flatMap((w) => w.marks ?? [])).toEqual([]);
  });

  it('a hairpin over two lines: the openness goes on in the second line', () => {
    const ls = lyrics('abcd [*decresc.]efgh\nijkl [*/decresc.]mnop');
    expect(ls[0].pins).toEqual([{ kind: 'decresc.', from: 1, to: 2, f0: 0, f1: 4 / 9 }]);
    expect(ls[1].pins).toEqual([{ kind: 'decresc.', from: 0, to: 1, f0: 4 / 9, f1: 1 }]);
  });

  it('without an end it runs to the end of its line, and not into the next section', () => {
    const l = parseChordPro('{sov: A}\nab [*cresc.]cd ef\n{eov}\n{sov: B}\ngh ij\n{eov}', 0, 'G', true).filter(
      (x) => x.kind === 'lyric'
    ) as (ChordProLine & { kind: 'lyric' })[];
    expect(l[0].pins).toEqual([{ kind: 'cresc.', from: 1, to: 3, f0: 0, f1: 1 }]);
    expect(l[1].pins).toBeUndefined();
  });

  it('an end without a start is ignored; two kinds can run at the same time', () => {
    const [a] = lyrics('a [*/cresc.]b');
    expect(a.pins).toBeUndefined();
    const [b] = lyrics('a [*cresc.]b [*decresc.]c [*/cresc.]d [*/decresc.]e');
    expect(b.pins?.map((p) => p.kind).sort()).toEqual(['cresc.', 'decresc.']);
  });
});
