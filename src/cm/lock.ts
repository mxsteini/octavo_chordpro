// CodeMirror 6: ChordPro tags in the source view, coloured and (switchable) locked.
//
// Locked means: only the text can be edited. The cursor jumps over tags (atomic ranges), an edit that touches a tag
// keeps the tag (lockedEdit), Backspace and Delete skip tags (lockedDelete).

import {
  Annotation,
  Compartment,
  EditorSelection,
  EditorState,
  Prec,
  RangeSetBuilder,
  type Extension,
  type StateCommand,
  type TransactionSpec
} from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, keymap, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { lockedDelete, lockedEdit } from '../core/ops';
import { tagRanges } from '../core/tokens';

/** Marks a transaction that must not be rewritten (value set from outside, our own rewrite). */
export const external = Annotation.define<boolean>();

function decorations(state: EditorState, locked: boolean): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  for (const r of tagRanges(state.doc.toString())) {
    b.add(r.from, r.to, Decoration.mark({ class: 'cpe-tag cpe-' + r.type + (locked ? ' cpe-locked' : '') }));
  }
  return b.finish();
}

const tagHighlight = (locked: boolean) =>
  ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = decorations(view.state, locked);
      }
      update(u: ViewUpdate) {
        if (u.docChanged) this.decorations = decorations(u.state, locked);
      }
    },
    { decorations: (v) => v.decorations }
  );

/** The smallest change that turns `a` into `b`. */
function diff(a: string, b: string): { from: number; to: number; insert: string } {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  return { from: s, to: a.length - e, insert: b.slice(s, b.length - e) };
}

/** Rewrite a user edit so that every tag it touches stays. */
const keepTags = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.annotation(external)) return tr;
  // only typing, deleting, pasting and dragging text; undo and redo restore what was there
  if (!(tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('move'))) return tr;
  const before = tr.startState.doc.toString();
  const ranges = tagRanges(before);
  let touches = false;
  tr.changes.iterChangedRanges((fromA, toA) => {
    if (ranges.some((r) => (r.from < toA && r.to > fromA) || (fromA === toA && r.from < fromA && r.to > fromA)))
      touches = true;
  });
  if (!touches) return tr;
  // apply the changes one after another (from the end, so earlier offsets stay valid)
  const parts: { fromA: number; toA: number; text: string }[] = [];
  tr.changes.iterChanges((fromA, toA, _fb, _tb, inserted) => parts.push({ fromA, toA, text: inserted.toString() }));
  let doc = before;
  let cursor = 0;
  for (const p of parts.reverse()) {
    const r = lockedEdit(doc, p.fromA, p.toA, p.text);
    doc = r.source;
    cursor = r.cursor;
  }
  if (doc === before) return [];
  const spec: TransactionSpec = {
    changes: diff(before, doc),
    selection: EditorSelection.cursor(cursor),
    annotations: external.of(true),
    scrollIntoView: true
  };
  return spec;
});

const atomic = EditorView.atomicRanges.of((view) => {
  const b = new RangeSetBuilder<Decoration>();
  for (const r of tagRanges(view.state.doc.toString())) b.add(r.from, r.to, Decoration.mark({}));
  return b.finish();
});

function deleteSkippingTags(dir: 'back' | 'forward'): StateCommand {
  return ({ state, dispatch }) => {
    const sel = state.selection.main;
    if (!sel.empty || state.selection.ranges.length > 1) return false; // a selection: the filter keeps its tags
    const before = state.doc.toString();
    const r = lockedDelete(before, sel.head, dir);
    if (r.source === before) return true; // at the edge: nothing to delete, but do not let the default delete a tag
    dispatch(
      state.update({
        changes: diff(before, r.source),
        selection: EditorSelection.cursor(r.cursor),
        annotations: external.of(true),
        userEvent: 'delete',
        scrollIntoView: true
      })
    );
    return true;
  };
}

export const deleteBackward = deleteSkippingTags('back');
export const deleteForward = deleteSkippingTags('forward');

const lockKeys = Prec.highest(
  keymap.of([
    { key: 'Backspace', run: deleteBackward },
    { key: 'Delete', run: deleteForward }
  ])
);

/** Everything the lock needs, for a compartment: `lock.of(locked(true))`, later `lock.reconfigure(locked(false))`. */
export function locked(on: boolean): Extension {
  return on ? [tagHighlight(true), keepTags, atomic, lockKeys] : [tagHighlight(false)];
}

export const lock = new Compartment();
