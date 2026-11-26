import { describe, expect, it } from 'vitest';
import {
  addSection,
  canDrop,
  nextLabel,
  parseSections,
  removeSection,
  resizeSection,
  sectionAt,
  writeSections
} from './sectionize';

const SONG = `{title: Broken Vessels}
{key: G}

{start_of_verse: Verse 1}
All these [G]pieces broken
and [D]scattered
{end_of_verse}

[Em]Hallelujah
[C]hallelujah
# a comment
[G]Last line`;

describe('reading and writing', () => {
  it('reads rows and sections; the directives of a section are not rows', () => {
    const m = parseSections(SONG);
    expect(m.rows.map((r) => r.type)).toEqual([
      'other',
      'other',
      'blank',
      'line',
      'line',
      'blank',
      'line',
      'line',
      'other',
      'line'
    ]);
    expect(m.sections).toEqual([{ dir: 'verse', label: 'Verse 1', from: 3, to: 4 }]);
  });

  it('writes the same text again when nothing changed (short directive names become the long ones)', () => {
    expect(writeSections(parseSections(SONG))).toBe(SONG);
    expect(writeSections(parseSections('{sov: A}\nx\n{eov}'))).toBe('{start_of_verse: A}\nx\n{end_of_verse}');
  });

  it('a section without end runs to the end; one with only blanks is dropped; edges land on lyric lines', () => {
    expect(parseSections('{soc}\n\nfoo\nbar\n\n').sections).toEqual([{ dir: 'chorus', label: '', from: 1, to: 2 }]);
    expect(parseSections('{sov: A}\n\n{eov}\ntext').sections).toEqual([]);
  });

  it('a section without a label stays without one', () => {
    expect(writeSections(parseSections('{soc}\nhi\n{eoc}'))).toBe('{start_of_chorus}\nhi\n{end_of_chorus}');
  });
});

describe('dropping a chip', () => {
  const m = parseSections(SONG);

  it('only a lyric line that is in no section accepts a section', () => {
    expect(canDrop(m, 6)).toBe(true);
    expect(canDrop(m, 3)).toBe(false); // already in Verse 1
    expect(canDrop(m, 0)).toBe(false); // directive
    expect(canDrop(m, 2)).toBe(false); // blank
    expect(canDrop(m, 8)).toBe(false); // comment
    expect(addSection(m, 'chorus', 3)).toBeNull();
  });

  it('puts the line into a section and writes it', () => {
    const r = addSection(m, 'chorus', 6)!;
    expect(r.index).toBe(1);
    expect(writeSections(r.model)).toContain(
      '{start_of_chorus: Chorus}\n[Em]Hallelujah\n{end_of_chorus}\n[C]hallelujah'
    );
  });

  it('names the sections: Verse counts on, the others from the second one on', () => {
    expect(nextLabel(m, 'verse')).toBe('Verse 2');
    expect(nextLabel(m, 'chorus')).toBe('Chorus');
    expect(nextLabel(m, 'instrumental')).toBe('Instrumental');
    const a = addSection(m, 'chorus', 6)!.model;
    expect(nextLabel(a, 'chorus')).toBe('Chorus 2');
    expect(nextLabel(addSection(a, 'chorus', 7)!.model, 'chorus')).toBe('Chorus 3');
    expect(nextLabel(m, 'pre-chorus')).toBe('Pre-Chorus');
  });

  it('pre-chorus, instrumental and interlude are verses with their name', () => {
    expect(writeSections(addSection(m, 'pre-chorus', 6)!.model)).toContain('{start_of_verse: Pre-Chorus}');
    expect(writeSections(addSection(m, 'instrumental', 6)!.model)).toContain('{start_of_verse: Instrumental}');
    expect(writeSections(addSection(m, 'interlude', 6)!.model)).toContain('{start_of_verse: Interlude}');
  });

  it('a bridge is a bridge section; a second one is numbered', () => {
    const a = addSection(m, 'bridge', 6)!.model;
    expect(writeSections(a)).toContain('{start_of_bridge: Bridge}\n[Em]Hallelujah\n{end_of_bridge}');
    expect(nextLabel(a, 'bridge')).toBe('Bridge 2');
    expect(parseSections(writeSections(a)).sections.find((s) => s.dir === 'bridge')?.label).toBe('Bridge');
  });

  it('keeps the sections sorted', () => {
    const a = addSection(m, 'chorus', 9)!;
    const b = addSection(a.model, 'verse', 6)!;
    expect(b.model.sections.map((s) => s.from)).toEqual([3, 6, 9]);
    expect(b.index).toBe(1);
    expect(sectionAt(b.model, 6)).toBe(1);
  });
});

describe('changing a section', () => {
  const base = parseSections('a\nb\nc\nd\ne\nf\ng');
  const one = (row: number) => addSection(base, 'verse', row)!.model;

  it('the top edge grows upward and shrinks downward', () => {
    let m = resizeSection(one(3), 0, 'top', 1);
    expect(m.sections[0]).toMatchObject({ from: 1, to: 3 });
    m = resizeSection(m, 0, 'top', 3);
    expect(m.sections[0]).toMatchObject({ from: 3, to: 3 });
  });

  it('the bottom edge grows downward and shrinks upward', () => {
    let m = resizeSection(one(2), 0, 'bottom', 5);
    expect(m.sections[0]).toMatchObject({ from: 2, to: 5 });
    m = resizeSection(m, 0, 'bottom', 2);
    expect(m.sections[0]).toMatchObject({ from: 2, to: 2 });
  });

  it('an edge cannot pass the other one, the neighbours or the ends of the text', () => {
    const two = addSection(one(1), 'chorus', 5)!.model;
    expect(resizeSection(two, 0, 'bottom', 9).sections[0].to).toBe(4);
    expect(resizeSection(two, 1, 'top', 0).sections[1].from).toBe(2);
    expect(resizeSection(two, 0, 'top', -5).sections[0].from).toBe(0);
    expect(resizeSection(two, 1, 'bottom', 99).sections[1].to).toBe(6);
    expect(resizeSection(two, 0, 'bottom', -3).sections[0].to).toBe(1);
  });

  it('an edge lands on a lyric line, not on a blank line', () => {
    const m = parseSections('a\n\n\nb\nc');
    const s = addSection(m, 'verse', 3)!.model;
    expect(resizeSection(s, 0, 'top', 1).sections[0].from).toBe(3); // the blanks are no line: stays at b
    const t = resizeSection(addSection(m, 'verse', 0)!.model, 0, 'bottom', 2);
    expect(t.sections[0].to).toBe(0);
    const u = resizeSection(addSection(m, 'verse', 0)!.model, 0, 'bottom', 3);
    expect(u.sections[0]).toMatchObject({ from: 0, to: 3 });
  });

  it('removing a section leaves its lines', () => {
    const m = removeSection(parseSections(SONG), 0);
    expect(writeSections(m)).toBe(SONG.replace('{start_of_verse: Verse 1}\n', '').replace('\n{end_of_verse}', ''));
    expect(m.sections).toEqual([]);
  });
});
