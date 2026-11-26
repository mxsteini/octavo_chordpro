import { EditorState, type Transaction } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { deleteBackward, deleteForward, external, locked } from './lock';

const make = (doc: string, on = true, cursor = 0) =>
  EditorState.create({ doc, selection: { anchor: cursor }, extensions: [locked(on)] });

const type = (s: EditorState, from: number, to: number, insert: string, userEvent = 'input.type') =>
  s.update({ changes: { from, to, insert }, userEvent }).state;

const run = (cmd: typeof deleteBackward, s: EditorState) => {
  let out = s;
  const handled = cmd({ state: s, dispatch: (tr: Transaction) => (out = tr.state) });
  return { handled, state: out };
};

describe('locked source', () => {
  const doc = "when the ton[C]guin' is";

  it('replacing text around a tag keeps the tag', () => {
    const s = type(make(doc), doc.indexOf('ton'), doc.indexOf(' is'), 'tonguing');
    expect(s.doc.toString()).toBe('when the tonguing[C] is');
    expect(s.selection.main.head).toBe('when the tonguing'.length);
  });

  it('deleting a selection keeps its tags', () => {
    expect(type(make('a [G]b [*mf]c'), 1, 13, '', 'delete.selection').doc.toString()).toBe('a[G][*mf]');
  });

  it('a delete of exactly a tag changes nothing', () => {
    expect(type(make('ab[Am]cd'), 2, 6, '', 'delete.backward').doc.toString()).toBe('ab[Am]cd');
  });

  it('text edits away from tags pass unchanged', () => {
    expect(type(make(doc), 0, 4, 'And').doc.toString()).toBe("And the ton[C]guin' is");
  });

  it('unlocked: tags can be edited', () => {
    expect(type(make('ab[Am]cd', false), 2, 6, '', 'delete.backward').doc.toString()).toBe('abcd');
  });

  it('undo and changes from outside are not rewritten', () => {
    expect(type(make('ab[Am]cd'), 2, 6, '', 'undo').doc.toString()).toBe('abcd');
    const s = make('ab[Am]cd').update({
      changes: { from: 0, to: 8, insert: 'x' },
      annotations: external.of(true),
      userEvent: 'input'
    }).state;
    expect(s.doc.toString()).toBe('x');
  });

  it('Backspace after a tag deletes the letter before it', () => {
    const r = run(deleteBackward, make('ab[Am]cd', true, 6));
    expect(r.handled).toBe(true);
    expect(r.state.doc.toString()).toBe('a[Am]cd');
    expect(r.state.selection.main.head).toBe(5);
  });

  it('Delete before a tag deletes the letter after it', () => {
    expect(run(deleteForward, make('ab[Am]cd', true, 2)).state.doc.toString()).toBe('ab[Am]d');
  });

  it('Backspace at the start does nothing, and does not fall through', () => {
    const r = run(deleteBackward, make('[G]ab', true, 3));
    expect(r.handled).toBe(true);
    expect(r.state.doc.toString()).toBe('[G]ab');
  });

  it('with a selection the commands leave it to the default (and the filter)', () => {
    const s = EditorState.create({ doc: 'abcd', selection: { anchor: 1, head: 3 }, extensions: [locked(true)] });
    expect(run(deleteBackward, s).handled).toBe(false);
  });
});
