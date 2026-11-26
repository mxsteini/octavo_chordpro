// Sectionizer: the text of a song on the left, the chips Verse, Pre-Chorus, Chorus and Instrumental on the right.
// A chip is dragged onto a line that is in no section yet; the line becomes a section. A click on a section shows a
// grip at its top and at its bottom to change it, and a trash can to take the section away (its lines stay).

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react';
import {
  CHIPS,
  addSection,
  canDrop,
  parseSections,
  removeSection,
  resizeSection,
  sectionAt,
  writeSections,
  type ChipKind,
  type Section,
  type SectionModel
} from '../core/sectionize';

/** with a finger the drop point lies above the fingertip, so the finger does not hide the line */
const TOUCH_LIFT = 44;
/** a press that moves less than this is a tap */
const TAP = 6;
/** the distance from the edge of the text area where it starts to scroll while dragging */
const EDGE = 48;

export interface SectionizerProps {
  /** the ChordPro text of the song; read once, the editor keeps its own state and reports every change */
  text: string;
  onChange: (text: string) => void;
  /** palette beside the text (tablet, desktop) or below it (phone) */
  layout?: 'side' | 'bottom';
}

type Tone = { color: string; soft: string; dashed?: boolean };

/** Colour of a section by its name: chorus gold, pre-chorus blue, bridge green, instrumental and interlude grey and dashed, the rest neutral. */
function tone(s: Pick<Section, 'dir' | 'label'>): Tone {
  const l = s.label.toLowerCase();
  if (s.dir === 'chorus') return { color: 'var(--gold)', soft: 'var(--gold-soft)' };
  if (l.startsWith('pre')) return { color: 'var(--accent)', soft: 'var(--accent-soft)' };
  if (s.dir === 'bridge') return { color: 'var(--success, #3dd9a0)', soft: 'var(--raised)' };
  if (l.startsWith('instrumental') || l.startsWith('interlude'))
    return { color: 'var(--muted)', soft: 'transparent', dashed: true };
  return { color: 'var(--text)', soft: 'var(--raised)' };
}

const chipTone = (kind: ChipKind) => {
  const c = CHIPS.find((x) => x.kind === kind)!;
  return tone({ dir: c.dir, label: c.name });
};

/** A line of the text: chords and marks in brackets are shown small and coloured. */
function RowText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\[[^\]]*\])/).map((p, i) =>
        p.startsWith('[') && p.endsWith(']') ? (
          <b
            key={i}
            style={{
              color: p.startsWith('[*') ? 'var(--gold)' : 'var(--accent)',
              fontSize: '0.78em',
              fontWeight: 700,
              padding: '0 1px'
            }}
          >
            {p}
          </b>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

interface ChipDrag {
  kind: ChipKind;
  x: number;
  y: number;
  moved: boolean;
  /** the line the pointer is over and that accepts a section */
  target: number | null;
}

interface EdgeDrag {
  index: number;
  edge: 'top' | 'bottom';
}

export function Sectionizer({ text, onChange, layout = 'side' }: SectionizerProps) {
  const [model, setModel] = useState<SectionModel>(() => parseSections(text));
  const [selected, setSelected] = useState<number | null>(null);
  /** a line picked with a click: a tap on a chip puts it into a section (without dragging) */
  const [armed, setArmed] = useState<number | null>(null);
  const [chip, setChip] = useState<ChipDrag | null>(null);
  const [edge, setEdge] = useState<EdgeDrag | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const chipRef = useRef(chip);
  chipRef.current = chip;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const pointerY = useRef(0);
  const side = layout === 'side';

  // every change of the sections goes out as text; the state it began with goes out as the text it was read from
  const start = useRef(writeSections(model));
  const original = useRef(text);
  useEffect(() => {
    const w = writeSections(model);
    changeRef.current(w === start.current ? original.current : w);
  }, [model]);

  /** The row under a height: the one that contains it, else the nearest. */
  const rowAt = (y: number): number => {
    const els = [...(scroller.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];
    let best = 0;
    let dist = Infinity;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d < dist) [best, dist] = [Number(el.dataset.row), d];
    }
    return best;
  };

  const dragging = !!chip?.moved || !!edge;
  // scroll while a chip or an edge is dragged near the top or the bottom of the text
  useEffect(() => {
    if (!dragging) return;
    let raf = 0;
    const tick = () => {
      const el = scroller.current;
      if (el) {
        const r = el.getBoundingClientRect();
        const y = pointerY.current;
        if (y < r.top + EDGE) el.scrollTop -= Math.min(16, (r.top + EDGE - y) / 3 + 2);
        else if (y > r.bottom - EDGE) el.scrollTop += Math.min(16, (y - (r.bottom - EDGE)) / 3 + 2);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dragging]);

  // ---- a chip dragged from the palette
  const startChip = (kind: ChipKind, e: ReactPointerEvent) => {
    e.preventDefault();
    pointerY.current = e.clientY;
    setChip({ kind, x: e.clientX, y: e.clientY, moved: false, target: null });
  };
  useEffect(() => {
    if (!chipRef.current) return;
    const sx = chipRef.current.x;
    const sy = chipRef.current.y;
    const move = (e: PointerEvent) => {
      const lift = e.pointerType === 'touch' ? TOUCH_LIFT : 0;
      const y = e.clientY - lift;
      pointerY.current = e.clientY;
      const box = scroller.current?.getBoundingClientRect();
      const inside =
        !!box && e.clientX >= box.left && e.clientX <= box.right && y >= box.top - EDGE && y <= box.bottom + EDGE;
      const row = inside ? rowAt(y) : -1;
      const target = row >= 0 && canDrop(modelRef.current, row) ? row : null;
      setChip(
        (c) =>
          c && { ...c, x: e.clientX, y, target, moved: c.moved || Math.hypot(e.clientX - sx, e.clientY - sy) > TAP }
      );
    };
    const up = () => {
      const c = chipRef.current;
      setChip(null);
      if (!c) return;
      const row = c.moved ? c.target : null;
      // a tap puts the picked line into a section
      const at = row ?? (!c.moved && armed !== null ? armed : null);
      if (at === null) return;
      const r = addSection(modelRef.current, c.kind, at);
      if (!r) return;
      setModel(r.model);
      setSelected(r.index);
      setArmed(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    // only at the start and the end of a drag
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chip === null, armed]);

  // ---- the top or bottom grip of the selected section
  const startEdge = (index: number, which: 'top' | 'bottom', e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    pointerY.current = e.clientY;
    setEdge({ index, edge: which });
  };
  useEffect(() => {
    if (!edge) return;
    const move = (e: PointerEvent) => {
      pointerY.current = e.clientY;
      const row = rowAt(e.clientY);
      setModel((m) => resizeSection(m, edge.index, edge.edge, row));
    };
    const up = () => setEdge(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edge === null]);

  const remove = (index: number) => {
    setModel((m) => removeSection(m, index));
    setSelected(null);
  };

  const rowStyle = (i: number): CSSProperties => {
    const over = chip?.moved && chip.target === i;
    const free = canDrop(model, i);
    const pick = armed === i;
    return {
      padding: '2px 10px',
      borderRadius: 6,
      lineHeight: 1.9,
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      outline: over ? '2px dashed var(--accent)' : undefined,
      outlineOffset: -2,
      background: over ? 'var(--accent-soft)' : pick ? 'var(--accent-faint, var(--accent-soft))' : undefined,
      cursor: free ? 'pointer' : 'default'
    };
  };

  const rowEl = (i: number) => {
    const r = model.rows[i];
    if (r.type === 'blank') return <div key={i} data-row={i} style={{ height: 14 }} />;
    if (r.type === 'other')
      return (
        <div
          key={i}
          data-row={i}
          style={{ ...rowStyle(i), fontSize: 13, color: 'var(--muted)', fontStyle: 'italic', lineHeight: 1.6 }}
        >
          {r.text}
        </div>
      );
    return (
      <div
        key={i}
        data-row={i}
        data-free={canDrop(model, i) || undefined}
        style={rowStyle(i)}
        onPointerDown={(e) => {
          if (!canDrop(model, i)) return;
          e.stopPropagation();
          setArmed(armed === i ? null : i);
          setSelected(null);
        }}
      >
        <RowText text={r.text} />
      </div>
    );
  };

  const blocks = useMemo(() => {
    const out: ({ row: number } | { section: number })[] = [];
    for (let i = 0; i < model.rows.length;) {
      const si = sectionAt(model, i);
      if (si >= 0) {
        out.push({ section: si });
        i = model.sections[si].to + 1;
      } else out.push({ row: i++ });
    }
    return out;
  }, [model]);

  const grip: CSSProperties = {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    width: 64,
    height: 28,
    padding: 0,
    border: 0,
    background: 'transparent',
    cursor: 'ns-resize',
    touchAction: 'none',
    zIndex: 2,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  };

  const frame = (si: number) => {
    const s = model.sections[si];
    const t = tone(s);
    const on = selected === si;
    const rows: number[] = [];
    for (let i = s.from; i <= s.to; i++) rows.push(i);
    return (
      <div
        key={'s' + si}
        data-section={si}
        role="group"
        aria-label={s.label || 'Abschnitt'}
        aria-current={on || undefined}
        onPointerDown={(e) => {
          e.stopPropagation();
          setSelected(si);
          setArmed(null);
        }}
        style={{
          position: 'relative',
          margin: '22px 0',
          padding: '16px 6px 6px',
          borderRadius: 12,
          border: (on ? '2px ' : '1px ') + (t.dashed ? 'dashed ' : 'solid ') + (on ? 'var(--accent)' : t.color),
          background: t.soft,
          cursor: 'pointer'
        }}
      >
        <span
          style={{
            position: 'absolute',
            left: 12,
            top: -11,
            padding: '1px 10px',
            borderRadius: 11,
            background: 'var(--surface)',
            border: '1px solid ' + t.color,
            color: t.color,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase'
          }}
        >
          {s.label || (s.dir === 'chorus' ? 'Chorus' : 'Verse')}
        </span>
        {rows.map(rowEl)}
        {on && (
          <>
            <button
              type="button"
              data-grip="top"
              aria-label={(s.label || 'Abschnitt') + ': oberen Rand verschieben'}
              onPointerDown={(e) => startEdge(si, 'top', e)}
              style={{ ...grip, top: -16 }}
            >
              <GripPill />
            </button>
            <button
              type="button"
              data-grip="bottom"
              aria-label={(s.label || 'Abschnitt') + ': unteren Rand verschieben'}
              onPointerDown={(e) => startEdge(si, 'bottom', e)}
              style={{ ...grip, bottom: -16 }}
            >
              <GripPill />
            </button>
            <button
              type="button"
              aria-label={(s.label || 'Abschnitt') + ' entfernen, der Text bleibt'}
              title="Abschnitt entfernen (der Text bleibt)"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => remove(si)}
              style={{
                position: 'absolute',
                right: 10,
                top: -19,
                width: 36,
                height: 36,
                borderRadius: 18,
                border: '1px solid var(--attr, #ff6b6b)',
                background: 'var(--surface)',
                color: 'var(--attr, #ff6b6b)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                zIndex: 3
              }}
            >
              <svg
                width="18"
                height="18"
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
            </button>
          </>
        )}
      </div>
    );
  };

  const palette = (
    <div
      role="toolbar"
      aria-label="Abschnitte"
      style={
        side
          ? {
              width: 220,
              flexShrink: 0,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              padding: '20px 16px',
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
      <span
        style={{
          fontSize: 11,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
          fontWeight: 600
        }}
      >
        Abschnitte
      </span>
      <div
        style={{ display: 'flex', flexDirection: side ? 'column' : 'row', flexWrap: side ? undefined : 'wrap', gap: 8 }}
      >
        {CHIPS.map((c) => {
          const t = chipTone(c.kind);
          return (
            <button
              key={c.kind}
              type="button"
              onPointerDown={(e) => startChip(c.kind, e)}
              style={{
                height: 44,
                padding: '0 16px',
                borderRadius: 22,
                border: (t.dashed ? '1px dashed ' : '1px solid ') + t.color,
                background: t.soft === 'transparent' ? 'var(--surface)' : t.soft,
                color: t.color,
                font: 'inherit',
                fontSize: 15,
                fontWeight: 600,
                cursor: 'grab',
                touchAction: 'none',
                userSelect: 'none',
                textAlign: 'left'
              }}
            >
              {c.name}
            </button>
          );
        })}
      </div>
      <span style={{ fontSize: 12.5, lineHeight: 1.45, color: 'var(--muted)' }}>
        Chip auf eine Zeile ziehen: die Zeile wird zum Abschnitt. Eine Zeile in einem Abschnitt nimmt keinen weiteren
        an. Abschnitt anklicken: oben und unten ziehen, um ihn zu ändern, oder löschen.
      </span>
    </div>
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: side ? 'row' : 'column',
        height: '100%',
        minHeight: 0,
        color: 'var(--text)'
      }}
    >
      <div
        ref={scroller}
        aria-label="Text des Lieds"
        onPointerDown={() => (setSelected(null), setArmed(null))}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          overflowY: 'auto',
          padding: side ? '16px 22px' : '12px 12px',
          background: 'var(--bg)',
          fontSize: 16,
          touchAction: chip || edge ? 'none' : undefined
        }}
      >
        {blocks.map((b) => ('row' in b ? rowEl(b.row) : frame(b.section)))}
      </div>
      {palette}
      {chip?.moved && (
        <span
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: chip.x,
            top: chip.y,
            transform: 'translate(-50%, -110%) rotate(-3deg)',
            zIndex: 1000,
            pointerEvents: 'none',
            height: 36,
            padding: '0 14px',
            borderRadius: 18,
            display: 'inline-flex',
            alignItems: 'center',
            border: '1px solid ' + chipTone(chip.kind).color,
            background: 'var(--surface)',
            color: chipTone(chip.kind).color,
            fontSize: 14,
            fontWeight: 600,
            boxShadow: '0 10px 24px rgba(0,0,0,0.55)',
            opacity: chip.target === null ? 0.6 : 1
          }}
        >
          {CHIPS.find((c) => c.kind === chip.kind)!.name}
        </span>
      )}
    </div>
  );
}

function GripPill() {
  return (
    <span
      style={{
        width: 40,
        height: 10,
        borderRadius: 5,
        background: 'var(--accent)',
        border: '2px solid var(--bg)',
        boxShadow: '0 2px 6px rgba(0,0,0,0.5)'
      }}
    />
  );
}
