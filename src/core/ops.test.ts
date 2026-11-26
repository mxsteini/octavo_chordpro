import { describe, expect, it } from 'vitest';
import { insertTag, lockedDelete, lockedEdit, moveTag, moveTagAcross, removeTag, snapCursor, updateTag } from './ops';
import { parseLine, serializeLine, type LyricLine } from './tokens';

const lyric = (s: string) => parseLine(s) as LyricLine;
const src = (l: LyricLine) => serializeLine(l);

describe('chord view', () => {
  const line = lyric("[G]One day, when the tonguin' is [D]done");

  it('inserts a chord at a letter gap', () => {
    expect(src(insertTag(line, { type: 'chord', value: 'C' }, 21))).toBe("[G]One day, when the ton[C]guin' is [D]done");
  });

  it('inserts after tags already standing at the gap', () => {
    expect(src(insertTag(line, { type: 'mark', value: 'mf' }, 0))).toBe(
      "[G][*mf]One day, when the tonguin' is [D]done"
    );
  });

  it('clamps the gap to the line', () => {
    expect(src(insertTag(line, { type: 'mark', value: 'STOP' }, 999))).toBe(
      "[G]One day, when the tonguin' is [D]done[*STOP]"
    );
    expect(src(insertTag(line, { type: 'chord', value: 'C' }, -3))).toBe("[G][C]One day, when the tonguin' is [D]done");
  });

  it('moves a tag, also past other tags', () => {
    expect(src(moveTag(line, 1, 21))).toBe("[G]One day, when the ton[D]guin' is done");
    expect(src(moveTag(line, 0, 40))).toBe("One day, when the tonguin' is [D]done[G]");
  });

  it('moves a tag to another line', () => {
    const [a, b] = moveTagAcross(line, 1, lyric("We'll take our leave"), 15);
    expect(src(a)).toBe("[G]One day, when the tonguin' is done");
    expect(src(b)).toBe("We'll take our [D]leave");
  });

  it('removes and updates tags', () => {
    expect(src(removeTag(line, 0))).toBe("One day, when the tonguin' is [D]done");
    expect(src(updateTag(line, 1, 'Em'))).toBe("[G]One day, when the tonguin' is [Em]done");
  });

  it('ignores a wrong index', () => {
    expect(moveTag(line, 5, 3)).toBe(line);
    expect(removeTag(line, 5)).toBe(line);
    expect(updateTag(line, 5, 'x')).toBe(line);
  });

  it('does not change the original line', () => {
    const before = src(line);
    moveTag(line, 0, 10);
    insertTag(line, { type: 'chord', value: 'C' }, 3);
    expect(src(line)).toBe(before);
  });
});

describe('source view with locked tags', () => {
  const s = "when the ton[C]guin' is";

  it('edits text outside tags as usual', () => {
    expect(lockedEdit(s, 0, 4, 'And')).toEqual({ source: "And the ton[C]guin' is", cursor: 3 });
  });

  it('keeps a tag whose letters are replaced, after the new text', () => {
    const from = s.indexOf('ton');
    const to = s.indexOf(' is');
    expect(lockedEdit(s, from, to, 'tonguing').source).toBe('when the tonguing[C] is');
  });

  it('keeps every tag of a deleted range, across lines', () => {
    const multi = 'a [G]b\nc [*mf]d';
    expect(lockedEdit(multi, 1, multi.length, '').source).toBe('a[G][*mf]');
  });

  it('a range starting or ending inside a tag keeps the whole tag', () => {
    expect(lockedEdit('ab[Am]cd', 3, 7, '').source).toBe('ab[Am]d');
    expect(lockedEdit('ab[Am]cd', 1, 4, 'X').source).toBe('aX[Am]cd');
  });

  it('typing inside a tag goes in front of it', () => {
    expect(lockedEdit('ab[Am]cd', 4, 4, 'X')).toEqual({ source: 'abX[Am]cd', cursor: 3 });
  });

  it('typing next to a tag is plain text', () => {
    expect(lockedEdit('ab[Am]cd', 6, 6, 'X').source).toBe('ab[Am]Xcd');
    expect(lockedEdit('ab[Am]cd', 2, 2, 'X').source).toBe('abX[Am]cd');
  });

  it('Backspace after a tag deletes the letter before it', () => {
    expect(lockedDelete('ab[Am]cd', 6, 'back')).toEqual({ source: 'a[Am]cd', cursor: 5 });
    expect(lockedDelete('ab[G][*mf]cd', 10, 'back')).toEqual({ source: 'a[G][*mf]cd', cursor: 9 });
  });

  it('Delete before a tag deletes the letter after it', () => {
    expect(lockedDelete('ab[Am]cd', 2, 'forward')).toEqual({ source: 'ab[Am]d', cursor: 2 });
  });

  it('Backspace and Delete stop at the ends', () => {
    expect(lockedDelete('[G]ab', 3, 'back')).toEqual({ source: '[G]ab', cursor: 3 });
    expect(lockedDelete('ab[G]', 2, 'forward')).toEqual({ source: 'ab[G]', cursor: 2 });
  });

  it('Backspace at a line start joins the lines', () => {
    expect(lockedDelete('ab\n[G]cd', 3, 'back').source).toBe('ab[G]cd');
  });

  it('snaps the cursor out of a tag', () => {
    expect(snapCursor('ab[Am]cd', 4)).toBe(6);
    expect(snapCursor('ab[Am]cd', 4, 'back')).toBe(2);
    expect(snapCursor('ab[Am]cd', 2)).toBe(2);
  });
});
