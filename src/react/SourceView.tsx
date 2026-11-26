// The ChordPro source of one section in CodeMirror 6, with tags coloured and (switchable) locked.

import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { Annotation, EditorState } from '@codemirror/state';
import { EditorView, drawSelection, keymap } from '@codemirror/view';
import { useEffect, useRef, useState } from 'react';
import { external, lock, locked } from '../cm/lock';

/** a change that came in through `value`: not reported back through `onChange` */
const fromProps = Annotation.define<boolean>();

const theme = EditorView.theme({
  '&': {
    background: 'var(--bg)',
    color: 'var(--text)',
    border: '1px solid var(--accent)',
    borderRadius: '12px',
    fontSize: '17px',
    minHeight: '100%'
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', lineHeight: '1.9' },
  '.cm-content': { padding: '14px 0', caretColor: 'var(--accent)' },
  '.cm-line': { padding: '0 18px' },
  '.cm-cursor, .cm-dropCursor': { borderLeft: '2px solid var(--accent)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, .cm-content ::selection': {
    background: 'var(--accent-soft)'
  },
  '.cpe-tag': { borderRadius: '4px' },
  '.cpe-chord': { color: 'var(--accent)', background: 'var(--raised)' },
  '.cpe-mark': { color: 'var(--gold)', background: 'var(--gold-soft)' },
  '.cpe-jump': { color: 'var(--accent)', background: 'var(--accent-soft)' },
  '.cpe-locked': { opacity: '0.75' }
});

export interface SourceViewProps {
  value: string;
  onChange: (value: string) => void;
  /** tags locked: only the text can be edited */
  locked: boolean;
  label?: string;
  autoFocus?: boolean;
}

export function SourceView({ value, onChange, locked: on, label = 'ChordPro', autoFocus }: SourceViewProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const report = useRef(onChange);
  report.current = onChange;

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          drawSelection(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({
            'aria-label': label,
            spellcheck: 'false',
            autocapitalize: 'off',
            autocorrect: 'off'
          }),
          lock.of(locked(on)),
          theme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((t) => t.annotation(fromProps)))
              report.current(u.state.doc.toString());
          })
        ]
      })
    });
    view.current = v;
    if (autoFocus) v.focus();
    return () => {
      v.destroy();
      view.current = null;
    };
    // created once; value and lock follow in the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = view.current;
    if (!v || v.state.doc.toString() === value) return;
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: value },
      annotations: [fromProps.of(true), external.of(true)]
    });
  }, [value]);

  useEffect(() => {
    view.current?.dispatch({ effects: lock.reconfigure(locked(on)) });
  }, [on]);

  return <div ref={host} style={{ flex: 1, minHeight: 0, overflow: 'auto' }} />;
}

export interface SectionSourceProps {
  /** the lines of the section, without its {start_of_…}/{end_of_…} */
  lines: string[];
  onChange: (lines: string[]) => void;
  labels?: { heading?: string; lock?: string; hint?: string };
}

/** Source mode of the section editor: the switch „Tags sperren“ (on whenever the editor opens) and the source. */
export function SectionSource({ lines, onChange, labels = {} }: SectionSourceProps) {
  const [on, setOn] = useState(true);
  const text = lines.join('\n');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ flex: 1, fontSize: 13, color: 'var(--muted)' }}>
          {labels.heading ?? 'ChordPro dieses Abschnitts'}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          onClick={() => setOn(!on)}
          style={{
            height: 44,
            padding: '0 6px 0 12px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--text)',
            font: 'inherit',
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            cursor: 'pointer'
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d={on ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V8a4 4 0 0 1 7.5-1.9'} />
          </svg>
          {labels.lock ?? 'Tags sperren'}
          <span
            aria-hidden="true"
            style={{
              position: 'relative',
              width: 42,
              height: 24,
              borderRadius: 12,
              background: on ? 'var(--accent)' : 'var(--raised)',
              transition: 'background 0.15s'
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: 3,
                left: on ? 21 : 3,
                width: 18,
                height: 18,
                borderRadius: 9,
                background: on ? 'var(--bg)' : 'var(--muted)',
                transition: 'left 0.15s'
              }}
            />
          </span>
        </button>
      </div>
      <SourceView
        value={text}
        onChange={(v) => onChange(v.split('\n'))}
        locked={on}
        label={labels.heading ?? 'ChordPro dieses Abschnitts'}
        autoFocus
      />
      {on && (
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>
          {labels.hint ??
            'Gesperrt: nur der Text ist bearbeitbar. Der Cursor springt über Akkorde und Auszeichnungen, Entf und Rücktaste lassen sie stehen.'}
        </span>
      )}
    </div>
  );
}
