// Section editor: mode switch (chords and marks | source), chord view with palette, source view with lock.
// Goes into the app's modal; the modal owns title, "Übernehmen" and "Abbrechen".

import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { CUES, DYNAMICS, HAIRPINS, chordsIn, type TagType } from '../core/tokens';
import { ChipLabel, ChordView, chipStyle, type DragSource, type SectionRef, type TrashState } from './ChordView';
import { SectionSource } from './SourceView';

export type Mode = 'chords' | 'source';

export interface SectionEditorProps {
  /** lines of the section, without {start_of_…}/{end_of_…} */
  lines: string[];
  onChange: (lines: string[]) => void;
  /** chords offered in the palette; default: the chords of these lines */
  chords?: string[];
  /** all sections of the arrangement, for the jump chip */
  sections?: SectionRef[];
  /** id of the section being edited */
  current?: string;
  /** palette beside (tablet, desktop) or below (phone) */
  layout?: 'side' | 'bottom';
}

const groupTitle: CSSProperties = {
  fontSize: 11,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--muted)',
  fontWeight: 600
};

export function SectionEditor({
  lines,
  onChange,
  chords,
  sections = [],
  current,
  layout = 'side'
}: SectionEditorProps) {
  const [mode, setMode] = useState<Mode>('chords');
  const startRef = useRef<((s: DragSource, e: ReactPointerEvent) => void) | null>(null);
  const [extra, setExtra] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [trash, setTrash] = useState<TrashState>({ active: false, over: false });
  const own = chords ?? chordsIn(lines);
  const palette = [...own, ...extra.filter((c) => !own.includes(c))];
  const side = layout === 'side';

  const item = (type: TagType, value: string, label?: string) => (
    <button
      key={type + value}
      type="button"
      aria-label={label ?? value}
      onPointerDown={(e) => startRef.current?.({ kind: 'new', type, value }, e)}
      style={{
        ...chipStyle(type, value),
        height: 44,
        minWidth: 44,
        justifyContent: 'center',
        padding: '0 10px',
        flexShrink: 0,
        font: chipStyle(type, value).font ?? 'inherit',
        fontSize: type === 'chord' ? 17 : chipStyle(type, value).fontSize
      }}
    >
      <ChipLabel type={type} value={value} />
      {type === 'jump' && 'Sprung'}
    </button>
  );

  const row: CSSProperties = side
    ? { display: 'flex', flexWrap: 'wrap', gap: 8 }
    : { display: 'flex', gap: 6, overflowX: 'auto', alignItems: 'center' };

  const paletteEl = (
    <div
      role="toolbar"
      aria-label="Akkorde und Auszeichnungen"
      style={
        side
          ? {
              width: 248,
              flexShrink: 0,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 22,
              padding: '22px 18px',
              borderLeft: '1px solid var(--border)',
              background: 'var(--bg)',
              overflowY: 'auto'
            }
          : {
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '10px 10px calc(14px + var(--safe-bottom, 0px))',
              borderTop: '1px solid var(--border)',
              background: 'var(--surface)'
            }
      }
    >
      <div
        style={{
          display: 'flex',
          flexDirection: side ? 'column' : 'row',
          gap: side ? 10 : 6,
          alignItems: side ? undefined : 'center'
        }}
      >
        <span style={{ ...groupTitle, ...(side ? {} : { width: 58, flexShrink: 0 }) }}>Akkorde</span>
        <div style={row}>
          {palette.map((c) => item('chord', c, 'Akkord ' + c))}
          {adding ? (
            <input
              autoFocus
              aria-label="Neuer Akkord"
              placeholder="z. B. Am7"
              onKeyDown={(e) => {
                const v = e.currentTarget.value.trim();
                if (e.key === 'Enter' && v) (setExtra([...extra, v]), setAdding(false));
                if (e.key === 'Escape') setAdding(false);
              }}
              onBlur={(e) => {
                const v = e.currentTarget.value.trim();
                if (v) setExtra([...extra, v]);
                setAdding(false);
              }}
              style={{
                width: 88,
                height: 44,
                boxSizing: 'border-box',
                padding: '0 10px',
                borderRadius: 9,
                border: '1px solid var(--accent)',
                background: 'var(--bg)',
                color: 'var(--text)',
                font: 'inherit',
                fontSize: 16,
                flexShrink: 0
              }}
            />
          ) : (
            <button
              type="button"
              aria-label="Neuer Akkord"
              onClick={() => setAdding(true)}
              style={{
                width: 44,
                height: 44,
                flexShrink: 0,
                borderRadius: 9,
                border: '1px dashed var(--faint, var(--border))',
                background: 'transparent',
                color: 'var(--muted)',
                fontSize: 22,
                cursor: 'pointer'
              }}
            >
              +
            </button>
          )}
        </div>
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: side ? 'column' : 'row',
          gap: side ? 10 : 6,
          alignItems: side ? undefined : 'center'
        }}
      >
        <span style={{ ...groupTitle, ...(side ? {} : { width: 58, flexShrink: 0 }) }}>
          {side ? 'Dynamik' : 'Zeichen'}
        </span>
        <div style={row}>
          {DYNAMICS.map((d) => item('mark', d))}
          {item('mark', HAIRPINS[0], 'Crescendo')}
          {item('mark', HAIRPINS[1], 'Decrescendo')}
          {!side && CUES.map((c) => item('mark', c))}
          {!side && item('jump', '', 'Sprung')}
        </div>
      </div>
      {side && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={groupTitle}>Ablauf</span>
          <div style={row}>
            {CUES.map((c) => item('mark', c))}
            {item('jump', '', 'Sprung')}
          </div>
        </div>
      )}
    </div>
  );

  const tab = (m: Mode, label: string) => (
    <button
      type="button"
      aria-pressed={mode === m}
      onClick={() => setMode(m)}
      style={{
        height: 40,
        padding: '0 16px',
        border: 0,
        background: mode === m ? 'var(--accent-soft)' : 'transparent',
        color: mode === m ? 'var(--accent)' : 'var(--muted)',
        font: 'inherit',
        fontSize: 14,
        cursor: 'pointer',
        flex: side ? undefined : 1
      }}
    >
      {label}
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, color: 'var(--text)' }}>
      <div
        role="group"
        aria-label="Bearbeitungsart"
        style={{
          display: 'flex',
          alignSelf: side ? 'flex-end' : 'stretch',
          margin: side ? '0 0 12px' : '8px 10px',
          border: '1px solid var(--border)',
          borderRadius: 10,
          overflow: 'hidden'
        }}
      >
        {tab('chords', side ? 'Akkorde und Auszeichnungen' : 'Akkorde')}
        <span style={{ width: 1, background: 'var(--border)' }} />
        {tab('source', 'Quelltext')}
      </div>
      {mode === 'chords' ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: side ? 'row' : 'column' }}>
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              overflow: 'auto',
              padding: side ? '28px 36px' : '20px 16px',
              background: 'var(--bg)'
            }}
          >
            <ChordView
              lines={lines}
              onChange={onChange}
              sections={sections}
              current={current}
              registerStart={(s) => (startRef.current = s)}
              onDrag={setTrash}
            />
          </div>
          <div style={{ position: 'relative', display: side ? 'flex' : 'block', flexShrink: 0 }}>
            {paletteEl}
            {trash.active && <TrashZone over={trash.over} side={side} />}
          </div>
        </div>
      ) : (
        <div
          style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: side ? 0 : '0 10px 10px' }}
        >
          <SectionSource lines={lines} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

/** Drop zone over the palette while something placed is dragged: dropped here, it is deleted. */
function TrashZone({ over, side }: { over: boolean; side: boolean }) {
  return (
    // covers the palette completely; the dashed box inside is the target
    <div
      data-trash
      style={{ position: 'absolute', inset: 0, zIndex: 5, background: side ? 'var(--bg)' : 'var(--surface)' }}
    >
      <div
        aria-live="polite"
        style={{
          position: 'absolute',
          inset: 8,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          borderRadius: 14,
          border: '2px dashed ' + (over ? 'var(--attr, #ff6b6b)' : 'var(--border)'),
          background: over ? 'rgba(255, 107, 107, 0.16)' : 'transparent',
          color: over ? 'var(--attr, #ff6b6b)' : 'var(--muted)',
          fontSize: 14,
          transition: 'background 0.12s, border-color 0.12s, color 0.12s'
        }}
      >
        <svg
          width={over ? 40 : 32}
          height={over ? 40 : 32}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" />
        </svg>
        {over ? 'Loslassen zum Löschen' : 'Hierher ziehen zum Löschen'}
      </div>
    </div>
  );
}
