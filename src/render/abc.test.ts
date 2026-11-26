import { describe, expect, it } from 'vitest';
import { chordsIn, parseSection, tagRanges } from '../core/tokens';
import { songChords } from '../music/chords';
import { abcBlocks, hasAbc } from './abc';
import { parseChordPro } from './parse';

const SONG = `{title: Tune}
{start_of_verse: Strophe}
[G]Hello [D]world
{end_of_verse}
{start_of_abc: label="Melodie"}
X:1
K:G
|:"G"GABc [CEG]2 dedB:|
{end_of_abc}
[C]after`;

describe('ABC blocks', () => {
  it('become one abc line with the block as it is, the label and the transposition', () => {
    const lines = parseChordPro(SONG, 2, 'G', true);
    const abc = lines.filter((l) => l.kind === 'abc');
    expect(abc).toEqual([{ kind: 'abc', source: 'X:1\nK:G\n|:"G"GABc [CEG]2 dedB:|', label: 'Melodie', transpose: 2 }]);
    // the brackets in the block are not chords; the lines around it are parsed as before
    const lyrics = lines.filter((l) => l.kind === 'lyric');
    expect(lyrics).toHaveLength(2);
    expect(JSON.stringify(lines.filter((l) => l.kind !== 'abc'))).not.toContain('CEG');
  });

  it('a label without label= is taken as it is; a block without end runs to the end', () => {
    const l = parseChordPro('{start_of_abc: Intro}\nX:1\nK:C\nCDEF', 0, 'C', true);
    expect(l).toEqual([{ kind: 'abc', source: 'X:1\nK:C\nCDEF', label: 'Intro', transpose: 0 }]);
  });

  it('{chorus} repeats an ABC block of the chorus', () => {
    const src = '{soc}\n[G]la la\n{start_of_abc}\nX:1\nK:G\nGABc\n{end_of_abc}\n{eoc}\n{chorus}';
    const kinds = parseChordPro(src, 0, 'G', true).map((l) => l.kind);
    expect(kinds).toEqual(['label', 'lyric', 'abc', 'label', 'lyric', 'abc']);
  });

  it('chord lists and the editor leave ABC blocks out', () => {
    expect(songChords(SONG, 0, 'G')).toEqual(['G', 'D', 'C']);
    const lines = SONG.split('\n');
    expect(chordsIn(lines)).toEqual(['G', 'D', 'C']);
    const parsed = parseSection(lines);
    expect(parsed[7]).toEqual({ kind: 'raw', source: '|:"G"GABc [CEG]2 dedB:|' });
    expect(tagRanges(SONG).map((r) => r.value)).toEqual(['G', 'D', 'C']);
  });

  it('finds the blocks of a song', () => {
    expect(hasAbc(SONG)).toBe(true);
    expect(hasAbc('[G]no abc')).toBe(false);
    expect(abcBlocks(SONG)).toEqual(['X:1\nK:G\n|:"G"GABc [CEG]2 dedB:|']);
  });
});
