// Chord view of the section editor: chords and marks stand as chips above the text and are dragged to letter gaps.
// While dragging, a fine red line under the text shows the gap the chip will land in. Dragging a chip out of the
// lines removes it. A jump chip opens a list of all sections when tapped. Crescendo and decrescendo are drawn as
// hairpins behind the chips; a click selects one and shows grips for its start and end.

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { createPortal } from 'react-dom';
import {
  comparePlaces,
  hairpinEnd,
  hairpinPart,
  hairpins,
  insertHairpin,
  partnerOf,
  moveHairpin,
  placeOf,
  removeHairpin,
  toRun,
  type HairpinKind
} from '../core/hairpins';
import { insertTag, moveTag, moveTagAcross, removeTag, updateTag } from '../core/ops';
import {
  parseSection,
  serializeSection,
  type LyricLine,
  type SectionLine,
  type Tag,
  type TagType,
  CUES
} from '../core/tokens';

export interface SectionRef {
  id: string;
  label: string;
}

interface Target {
  line: number;
  at: number;
}

/** What is dragged: a new tag from the palette, a tag already in a line, or a whole hairpin (grabbed at `grab`). */
export type DragSource =
  | { kind: 'new'; type: TagType; value: string }
  | { kind: 'tag'; line: number; index: number }
  | { kind: 'pin'; pin: number; grab: Target };

/** State of a drag for the trash zone: shown while something already placed is dragged. */
export interface TrashState {
  active: boolean;
  /** the pointer is over an element with [data-trash] */
  over: boolean;
}

interface DragState {
  source: DragSource;
  type: TagType;
  value: string;
  x: number;
  y: number;
  target: Target | null;
  /** gap marker relative to the line element */
  marker: { left: number; top: number } | null;
  moved: boolean;
  trash: boolean;
}

/** with a finger the drop point lies above the fingertip, so the finger does not hide the gap */
const TOUCH_LIFT = 44;
/** a press that moves less than this is a tap */
const TAP = 6;

export const chipStyle = (type: TagType, value: string): CSSProperties => {
  const base: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    height: 26,
    padding: '0 8px',
    borderRadius: 7,
    fontSize: 16,
    fontWeight: 700,
    whiteSpace: 'nowrap',
    boxSizing: 'border-box',
    touchAction: 'none',
    userSelect: 'none',
    cursor: 'grab'
  };
  if (type === 'chord')
    return { ...base, background: 'var(--raised)', border: '1px solid var(--border)', color: 'var(--accent)' };
  if (type === 'jump')
    return {
      ...base,
      borderRadius: 6,
      border: '2px solid var(--accent)',
      background: 'var(--accent-soft)',
      color: 'var(--accent)',
      fontSize: 13
    };
  if ((CUES as readonly string[]).includes(value) && value !== 'STOP' && value !== 'BREAK')
    return {
      ...base,
      borderRadius: 6,
      border: '1px solid var(--border)',
      background: 'var(--raised)',
      color: 'var(--text)',
      fontSize: 14,
      fontWeight: 600
    };
  if (value === 'STOP' || value === 'BREAK')
    return {
      ...base,
      background: 'transparent',
      borderRadius: 6,
      border: '2px solid var(--attr, #ff6b6b)',
      color: 'var(--attr, #ff6b6b)',
      fontSize: 12,
      letterSpacing: '0.08em'
    };
  return {
    ...base,
    borderRadius: 13,
    border: '1px solid var(--gold)',
    background: 'var(--gold-soft)',
    color: 'var(--gold)',
    font: 'italic 700 16px Georgia, serif'
  };
};

const JumpIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 18V11a5 5 0 0 1 5-5h11M16 2l4 4-4 4" />
  </svg>
);

export function ChipLabel({ type, value }: { type: TagType; value: string }) {
  if (type === 'jump')
    return (
      <>
        <JumpIcon />
        {value}
      </>
    );
  if (type === 'mark' && value === 'cresc.')
    return (
      <svg
        width="22"
        height="12"
        viewBox="0 0 18 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        role="img"
        aria-label="Crescendo"
      >
        <path d="M16 2L2 6l14 4" />
      </svg>
    );
  if (type === 'mark' && value === 'decresc.')
    return (
      <svg
        width="22"
        height="12"
        viewBox="0 0 18 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        role="img"
        aria-label="Decrescendo"
      >
        <path d="M2 2l14 4-14 4" />
      </svg>
    );
  return <>{value}</>;
}

/** The caret position under a point, as text node and offset. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const d = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (d.caretPositionFromPoint) {
    const p = d.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  const r = d.caretRangeFromPoint?.(x, y);
  return r ? { node: r.startContainer, offset: r.startOffset } : null;
}

/** The gap of a line under a point: the text row nearest to `y`, then the caret position there. */
function gapIn(lineEl: HTMLElement, x: number, y: number, length: number): number {
  const texts = [...lineEl.querySelectorAll<HTMLElement>('[data-start]')];
  if (!texts.length) return 0;
  let best = texts[0];
  let dist = Infinity;
  for (const t of texts) {
    const r = t.getBoundingClientRect();
    const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
    if (d < dist || (d === dist && x >= r.left)) [best, dist] = [t, d];
  }
  const row = best.getBoundingClientRect();
  const c = caretAt(x, row.top + row.height / 2);
  if (c && c.node.nodeType === Node.TEXT_NODE) {
    const span = c.node.parentElement?.closest<HTMLElement>('[data-start]');
    if (span && lineEl.contains(span)) return Math.min(length, Number(span.dataset.start) + c.offset);
  }
  // beside the text: start or end of the row
  const first = texts[0].getBoundingClientRect();
  return x <= first.left ? 0 : length;
}

/** Where to draw the red gap line, relative to the line element. */
function markerFor(lineEl: HTMLElement, at: number): { left: number; top: number } | null {
  const base = lineEl.getBoundingClientRect();
  for (const span of lineEl.querySelectorAll<HTMLElement>('[data-start]')) {
    const start = Number(span.dataset.start);
    const node = span.firstChild;
    const len = node?.textContent?.length ?? 0;
    if (at < start || at > start + len) continue;
    if (!node || !len) {
      const r = span.getBoundingClientRect();
      return { left: r.left - base.left, top: r.bottom - base.top };
    }
    const range = document.createRange();
    const off = at - start;
    // measure a character: the left edge of the next one, or the right edge of the last one
    if (off < len) (range.setStart(node, off), range.setEnd(node, off + 1));
    else (range.setStart(node, len - 1), range.setEnd(node, len));
    const r = range.getClientRects()[0] ?? range.getBoundingClientRect();
    return { left: (off < len ? r.left : r.right) - base.left, top: r.bottom - base.top };
  }
  return null;
}

interface Segment {
  start: number;
  text: string;
  tags: { tag: Tag; index: number }[];
}

function segments(line: LyricLine): Segment[] {
  const out: Segment[] = [];
  const gaps = [0, ...line.tags.map((t) => t.at)].filter((g, i, a) => a.indexOf(g) === i);
  gaps.forEach((g, i) => {
    const end = gaps[i + 1] ?? line.text.length;
    const tags = line.tags.map((tag, index) => ({ tag, index })).filter((t) => t.tag.at === g);
    const words = line.text
      .slice(g, end)
      .match(/\s*\S*\s*/g)!
      .filter(Boolean);
    let pos = g;
    (words.length ? words : ['']).forEach((w, k) => {
      out.push({ start: pos, text: w, tags: k ? [] : tags });
      pos += w.length;
    });
  });
  return out;
}

export interface ChordViewProps {
  lines: string[];
  onChange: (lines: string[]) => void;
  /** targets of the jump chip */
  sections?: SectionRef[];
  /** id of the section being edited (marked in the jump list) */
  current?: string;
  /** a drag started in the palette: the palette calls this with the pointer event */
  registerStart?: (start: (source: DragSource, e: ReactPointerEvent) => void) => void;
  /** a drag of something placed begins, ends, or enters/leaves the trash zone ([data-trash]) */
  onDrag?: (state: TrashState) => void;
  labels?: { jumpTo?: string; current?: string; end?: string };
}

/** Is the point inside an element marked [data-trash]? */
const overTrash = (x: number, y: number) =>
  [...document.querySelectorAll('[data-trash]')].some((el) => {
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });

/** x of a gap inside one text span, in client coordinates */
function xAt(span: HTMLElement, at: number): number {
  const node = span.firstChild;
  const len = node?.textContent?.length ?? 0;
  const off = at - Number(span.dataset.start);
  if (!node || !len) return span.getBoundingClientRect().left;
  const range = document.createRange();
  if (off < len) (range.setStart(node, off), range.setEnd(node, off + 1));
  else (range.setStart(node, len - 1), range.setEnd(node, len));
  const r = range.getClientRects()[0] ?? range.getBoundingClientRect();
  return off < len ? r.left : r.right;
}

/** One visual row of a hairpin, relative to the chord view. f0, f1: where the row starts and ends along the whole hairpin. */
interface PinPiece {
  key: string;
  pin: number;
  kind: HairpinKind;
  left: number;
  top: number;
  width: number;
  f0: number;
  f1: number;
}

function measurePins(root: HTMLElement, lineEls: (HTMLElement | null)[], model: SectionLine[]): PinPiece[] {
  const base = root.getBoundingClientRect();
  const out: PinPiece[] = [];
  hairpins(model).forEach((h, n) => {
    const s = placeOf(model, h.start);
    const e = h.end ? placeOf(model, h.end) : { line: s.line, at: (model[s.line] as LyricLine).text.length };
    const rows: { left: number; right: number; top: number }[] = [];
    for (let L = s.line; L <= e.line; L++) {
      const el = lineEls[L];
      const l = model[L];
      if (!el || l.kind !== 'lyric') continue;
      const a = L === s.line ? s.at : 0;
      const b = L === e.line ? e.at : l.text.length;
      const byRow = new Map<number, { left: number; right: number; top: number }>();
      for (const span of el.querySelectorAll<HTMLElement>('[data-start]')) {
        const st = Number(span.dataset.start);
        const end = st + (span.textContent?.length ?? 0);
        // spans that share text with a…b; for an empty range the span the gap lies in
        if (a < b ? st >= b || end <= a : a < st || a > end) continue;
        const top = Math.round(span.parentElement!.getBoundingClientRect().top - base.top);
        const left = xAt(span, Math.max(a, st)) - base.left;
        const right = xAt(span, Math.min(b, end)) - base.left;
        const r = byRow.get(top);
        if (r) ((r.left = Math.min(r.left, left)), (r.right = Math.max(r.right, right)));
        else byRow.set(top, { left, right, top });
        if (a === b) break;
      }
      rows.push(...[...byRow.values()].sort((p, q) => p.top - q.top));
    }
    const total = rows.reduce((t, p) => t + Math.max(0, p.right - p.left), 0) || 1;
    let acc = 0;
    rows.forEach((p, k) => {
      const w = Math.max(0, p.right - p.left);
      out.push({
        key: n + '-' + k,
        pin: n,
        kind: h.kind,
        left: p.left,
        top: p.top,
        width: w,
        f0: acc / total,
        f1: (acc + w) / total
      });
      acc += w;
    });
  });
  return out;
}

/** half opening of a hairpin at f (0 … 1 along it) */
const HALF = 8;
const opening = (kind: HairpinKind, f: number) => (kind === 'cresc.' ? f : 1 - f) * HALF;

/**
 * The section after a drop, or null when nothing changes. Dropped on the trash, a tag goes (a hairpin with both its
 * tags); dropped anywhere else outside the lines, nothing changes. Hairpin grips: the start stays before the end.
 */
function dropped(model: SectionLine[], s: DragSource, target: Target | null, trash = false): SectionLine[] | null {
  const m = model.slice();
  if (s.kind === 'pin') {
    const h = hairpins(m)[s.pin];
    if (!h) return null;
    if (trash) return removeHairpin(m, h);
    if (!target) return null;
    const moved = moveHairpin(m, h, toRun(m, target) - toRun(m, s.grab));
    return moved === m ? null : moved;
  }
  if (s.kind === 'new') {
    if (!target) return null;
    const pin = hairpinPart(s);
    if (pin && !pin.end) return insertHairpin(m, pin.kind, target.line, target.at);
    m[target.line] = insertTag(m[target.line] as LyricLine, { type: s.type, value: s.value }, target.at);
    return m;
  }
  const tag = (m[s.line] as LyricLine).tags[s.index];
  const pin = hairpinPart(tag);
  const pair = pin ? partnerOf(m, s) : null;
  if (trash) {
    if (pair) return removeHairpin(m, pair.hairpin);
    m[s.line] = removeTag(m[s.line] as LyricLine, s.index);
    return m;
  }
  if (!target) return null;
  if (pin && pair?.partner) {
    const c = comparePlaces(target, placeOf(m, pair.partner));
    if (pin.end ? c <= 0 : c >= 0) return null;
  }
  if (target!.line === s.line) {
    m[s.line] = moveTag(m[s.line] as LyricLine, s.index, target!.at);
  } else {
    [m[s.line], m[target!.line]] = moveTagAcross(
      m[s.line] as LyricLine,
      s.index,
      m[target!.line] as LyricLine,
      target!.at
    );
  }
  return m;
}

export function ChordView({
  lines,
  onChange,
  sections = [],
  current,
  registerStart,
  onDrag,
  labels = {}
}: ChordViewProps) {
  const model = parseSection(lines);
  const rootRef = useRef<HTMLDivElement>(null);
  const lineEls = useRef<(HTMLDivElement | null)[]>([]);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;
  const [menu, setMenu] = useState<{ line: number; index: number } | null>(null);
  /** selected hairpin (its number in reading order): shows the start and end grips */
  const [sel, setSel] = useState<number | null>(null);
  const modelRef = useRef(model);
  modelRef.current = model;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  // while a hairpin or one of its grips is dragged, the section is drawn as it would be after the drop
  const pinDrag =
    drag?.moved && (drag.source.kind === 'pin' || (drag.source.kind === 'tag' && hairpinPart(drag))) ? drag : null;
  const shown = (pinDrag && !pinDrag.trash && dropped(model, pinDrag.source, pinDrag.target)) || model;

  // the trash zone is shown by the surrounding editor
  const trashActive = !!drag?.moved && drag.source.kind !== 'new';
  const trashOver = !!drag?.trash;
  const dragRefCb = useRef(onDrag);
  dragRefCb.current = onDrag;
  useEffect(() => dragRefCb.current?.({ active: trashActive, over: trashOver }), [trashActive, trashOver]);

  const locate = (x: number, y: number): Target | null => {
    let best: Target | null = null;
    let dist = Infinity;
    modelRef.current.forEach((l, i) => {
      const el = lineEls.current[i];
      if (!el || l.kind !== 'lyric') return;
      const r = el.getBoundingClientRect();
      if (x < r.left - 40 || x > r.right + 40) return;
      const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      if (d < dist && d < 28) [best, dist] = [{ line: i, at: gapIn(el, x, y, l.text.length) }, d];
    });
    return best;
  };

  const start = (source: DragSource, e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const tag =
      source.kind === 'tag'
        ? (modelRef.current[source.line] as LyricLine).tags[source.index]
        : source.kind === 'pin'
          ? { type: 'mark' as const, value: hairpins(modelRef.current)[source.pin]?.kind ?? 'cresc.' }
          : source;
    setMenu(null);
    setDrag({
      source,
      type: tag.type,
      value: tag.value,
      x: e.clientX,
      y: e.clientY,
      target: null,
      marker: null,
      moved: false,
      trash: false
    });
  };

  useEffect(() => {
    registerStart?.(start);
  });

  useEffect(() => {
    if (!drag) return;
    const sx = drag.x;
    const sy = drag.y;
    const move = (e: PointerEvent) => {
      const lift = e.pointerType === 'touch' ? TOUCH_LIFT : 0;
      const x = e.clientX;
      const y = e.clientY - lift;
      const trash = overTrash(e.clientX, e.clientY);
      const target = trash ? null : locate(x, y);
      const el = target ? lineEls.current[target.line] : null;
      const marker = target && el ? markerFor(el, target.at) : null;
      setDrag(
        (d) =>
          d && { ...d, x, y, target, marker, trash, moved: d.moved || Math.hypot(e.clientX - sx, e.clientY - sy) > TAP }
      );
    };
    const up = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d) return;
      const s = d.source;
      if (!d.moved) {
        if (s.kind === 'tag' && d.type === 'jump') setMenu({ line: s.line, index: s.index });
        return;
      }
      const m = dropped(modelRef.current, s, d.target, d.trash);
      if (!m) return;
      const pin = hairpinPart(d);
      if (pin && d.trash) setSel(null);
      else if (pin && s.kind === 'new' && d.target) {
        const t = d.target;
        setSel(
          hairpins(m).findIndex(
            (h) => h.start.line === t.line && placeOf(m, h.start).at === t.at && h.kind === pin.kind
          )
        );
      }
      changeRef.current(serializeSection(m));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    // only on start and end of a drag
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag === null]);

  // close the jump list, and drop the hairpin selection, on a press elsewhere
  useEffect(() => {
    if (!menu && sel === null) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Element;
      if (menu && !t.closest?.('[data-jump-menu]')) setMenu(null);
      if (sel !== null && !t.closest?.('[data-hairpin]')) setSel(null);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menu, sel]);

  // hairpins are measured from the laid-out text, after every render and when the size changes
  const [pins, setPins] = useState<PinPiece[]>([]);
  const pinsKey = useRef('');
  const [, setTick] = useState(0);
  useLayoutEffect(() => {
    if (!rootRef.current) return;
    const p = measurePins(rootRef.current, lineEls.current, shown);
    const k = JSON.stringify(p);
    if (k !== pinsKey.current) ((pinsKey.current = k), setPins(p));
  });
  useEffect(() => {
    const ro = new ResizeObserver(() => setTick((t) => t + 1));
    ro.observe(rootRef.current!);
    return () => ro.disconnect();
  }, []);

  const pickJump = (value: string) => {
    if (!menu) return;
    const m = model.slice();
    m[menu.line] = updateTag(m[menu.line] as LyricLine, menu.index, value);
    setMenu(null);
    onChange(serializeSection(m));
  };

  const removePin = (n: number) => {
    const h = hairpins(model)[n];
    if (!h) return;
    setSel(null);
    onChange(serializeSection(removeHairpin(model, h)));
  };

  const hidden = (line: number, index: number) =>
    drag?.moved && drag.source.kind === 'tag' && drag.source.line === line && drag.source.index === index;

  const selPins = sel === null ? [] : pins.filter((p) => p.pin === sel);
  const selPin = sel === null ? null : (hairpins(shown)[sel] ?? null);
  const pinName = (kind: HairpinKind) => (kind === 'cresc.' ? 'Crescendo' : 'Decrescendo');

  return (
    <div
      ref={rootRef}
      style={{ display: 'flex', flexDirection: 'column', gap: 26, fontSize: 24, lineHeight: 1.2, position: 'relative' }}
    >
      {/* hairpins: behind the chips, in the chord row */}
      {pins.map((p) => {
        const on = p.pin === sel;
        const w = Math.max(p.width, 2);
        const h0 = opening(p.kind, p.f0);
        const h1 = opening(p.kind, p.f1);
        return (
          <svg
            key={p.key}
            data-hairpin
            role="button"
            tabIndex={0}
            aria-label={pinName(p.kind) + (on ? ', ausgewählt' : '')}
            aria-pressed={on}
            onPointerDown={(e) => {
              setSel(p.pin);
              const grab = locate(e.clientX, e.clientY);
              if (grab) start({ kind: 'pin', pin: p.pin, grab }, e);
              else (e.stopPropagation(), setMenu(null));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setSel(p.pin);
              if (e.key === 'Delete' || e.key === 'Backspace') removePin(p.pin);
              if (e.key === 'Escape') setSel(null);
            }}
            width={w}
            height={32}
            viewBox={`0 0 ${w} 32`}
            style={{
              position: 'absolute',
              left: p.left,
              top: p.top,
              zIndex: 1,
              overflow: 'visible',
              cursor: 'grab',
              touchAction: 'none',
              outline: 'none'
            }}
          >
            <rect x={0} y={4} width={w} height={24} fill="transparent" />
            <path
              d={`M0 ${16 - h0}L${w} ${16 - h1}M0 ${16 + h0}L${w} ${16 + h1}`}
              fill="none"
              stroke={on ? 'var(--accent)' : 'var(--gold)'}
              strokeWidth={on ? 2.2 : 1.8}
              strokeLinecap="round"
            />
          </svg>
        );
      })}
      {selPin && selPins.length > 0 && (
        <>
          <Grip
            label={pinName(selPin.kind) + ' Anfang'}
            x={selPins[0].left}
            y={selPins[0].top + 16}
            onPointerDown={(e) => start({ kind: 'tag', ...selPin.start }, e)}
          />
          <Grip
            label={pinName(selPin.kind) + ' Ende'}
            x={selPins[selPins.length - 1].left + selPins[selPins.length - 1].width}
            y={selPins[selPins.length - 1].top + 16}
            onPointerDown={(e) =>
              start(
                selPin.end
                  ? { kind: 'tag', ...selPin.end }
                  : { kind: 'new', type: 'mark', value: hairpinEnd(selPin.kind) },
                e
              )
            }
          />
        </>
      )}
      {shown.map((l: SectionLine, i) =>
        l.kind === 'raw' ? (
          <div
            key={i}
            ref={(el) => void (lineEls.current[i] = el)}
            style={{ fontSize: 15, color: 'var(--muted)', fontFamily: 'ui-monospace, Menlo, monospace' }}
          >
            {l.source || ' '}
          </div>
        ) : (
          <div
            key={i}
            ref={(el) => void (lineEls.current[i] = el)}
            style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', rowGap: 6, minHeight: 60 }}
          >
            {segments(l).map((s) => (
              <span key={s.start} style={{ display: 'inline-flex', flexDirection: 'column' }}>
                <span style={{ height: 32, display: 'flex', gap: 4, alignItems: 'flex-start', pointerEvents: 'none' }}>
                  {s.tags
                    .filter(({ tag }) => !hairpinPart(tag))
                    .map(({ tag, index }) => (
                      <span
                        key={index}
                        style={{
                          position: 'relative',
                          zIndex: 2,
                          pointerEvents: 'auto',
                          visibility: hidden(i, index) ? 'hidden' : undefined
                        }}
                      >
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label={
                            (tag.type === 'chord' ? 'Akkord ' : tag.type === 'jump' ? 'Sprung zu ' : 'Zeichen ') +
                            (tag.value || '…')
                          }
                          aria-haspopup={tag.type === 'jump' ? 'listbox' : undefined}
                          onPointerDown={(e) => start({ kind: 'tag', line: i, index }, e)}
                          onKeyDown={(e) => {
                            if (tag.type === 'jump' && (e.key === 'Enter' || e.key === ' '))
                              setMenu({ line: i, index });
                            if (e.key === 'Delete' || e.key === 'Backspace')
                              onChange(
                                serializeSection(model.map((x, j) => (j === i ? removeTag(x as LyricLine, index) : x)))
                              );
                          }}
                          style={chipStyle(tag.type, tag.value)}
                        >
                          <ChipLabel type={tag.type} value={tag.value} />
                          {tag.type === 'jump' && (
                            <svg
                              width="10"
                              height="10"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M6 9l6 6 6-6" />
                            </svg>
                          )}
                        </span>
                        {menu && menu.line === i && menu.index === index && (
                          <JumpMenu
                            sections={sections}
                            current={current}
                            value={tag.value}
                            onPick={pickJump}
                            onClose={() => setMenu(null)}
                            labels={labels}
                          />
                        )}
                      </span>
                    ))}
                </span>
                <span data-start={s.start} style={{ whiteSpace: 'pre', minWidth: s.text ? undefined : 8 }}>
                  {s.text}
                </span>
              </span>
            ))}
            {drag?.moved && drag.target?.line === i && drag.marker && (
              <>
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: drag.marker.left - 1,
                    top: drag.marker.top + 2,
                    width: 2,
                    height: 12,
                    background: 'var(--attr, #ff6b6b)',
                    pointerEvents: 'none'
                  }}
                />
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: drag.marker.left - 16,
                    top: drag.marker.top + 14,
                    width: 32,
                    height: 1,
                    background: 'var(--attr, #ff6b6b)',
                    pointerEvents: 'none'
                  }}
                />
              </>
            )}
          </div>
        )
      )}
      {drag?.moved && !pinDrag && !(drag.source.kind === 'new' && hairpinPart(drag)?.end) && (
        <span
          aria-hidden="true"
          style={{
            ...chipStyle(drag.type, drag.value),
            position: 'fixed',
            left: drag.x,
            top: drag.y,
            transform: 'translate(-50%, -100%) rotate(-3deg)',
            pointerEvents: 'none',
            zIndex: 1000,
            boxShadow: '0 10px 24px rgba(0,0,0,0.55)',
            opacity: drag.target ? 1 : 0.6
          }}
        >
          <ChipLabel type={drag.type} value={drag.value} />
        </span>
      )}
    </div>
  );
}

/** Start or end grip of the selected hairpin: a dot with a 44 px touch area. */
function Grip({
  label,
  x,
  y,
  onPointerDown
}: {
  label: string;
  x: number;
  y: number;
  onPointerDown: (e: ReactPointerEvent) => void;
}) {
  return (
    <button
      type="button"
      data-hairpin
      aria-label={label}
      onPointerDown={onPointerDown}
      style={{
        position: 'absolute',
        left: x - 22,
        top: y - 22,
        width: 44,
        height: 44,
        zIndex: 3,
        padding: 0,
        border: 0,
        background: 'transparent',
        cursor: 'ew-resize',
        touchAction: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      <span
        style={{
          width: 16,
          height: 16,
          borderRadius: 8,
          background: 'var(--accent)',
          border: '2px solid var(--bg)',
          boxShadow: '0 2px 6px rgba(0,0,0,0.5)'
        }}
      />
    </button>
  );
}

function JumpMenu({
  sections,
  current,
  value,
  onPick,
  onClose,
  labels
}: {
  sections: SectionRef[];
  current?: string;
  value: string;
  onPick: (label: string) => void;
  onClose: () => void;
  labels: ChordViewProps['labels'] & object;
}) {
  // The list lies in a portal with a fixed position, so no scrolling box of the editor or the modal cuts it off.
  const anchor = useRef<HTMLSpanElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden', left: 0, top: 0 });
  useLayoutEffect(() => {
    const a = anchor.current?.parentElement?.getBoundingClientRect();
    const h = ref.current?.scrollHeight ?? 0;
    if (!a) return;
    const below = window.innerHeight - a.bottom - 12;
    const above = a.top - 12;
    const up = h > below && above > below;
    const left = Math.max(8, Math.min(a.left, window.innerWidth - 248));
    setPos(
      up
        ? { left, bottom: window.innerHeight - a.top + 4, maxHeight: above }
        : { left, top: a.bottom + 4, maxHeight: below }
    );
  }, []);
  useEffect(() => {
    const close = () => onClose();
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [onClose]);
  const item: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
    padding: '0 10px',
    borderRadius: 8,
    border: 0,
    background: 'transparent',
    color: 'var(--text)',
    font: 'inherit',
    fontSize: 15,
    textAlign: 'left',
    cursor: 'pointer',
    width: '100%'
  };
  return (
    <span ref={anchor}>
      {createPortal(
        <div
          ref={ref}
          data-jump-menu
          role="listbox"
          aria-label={labels.jumpTo ?? 'Springe zu'}
          style={{
            position: 'fixed',
            ...pos,
            overflowY: 'auto',
            boxSizing: 'border-box',
            zIndex: 1000,
            width: 240,
            display: 'flex',
            flexDirection: 'column',
            padding: 6,
            borderRadius: 12,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            boxShadow: '0 16px 40px rgba(0,0,0,0.55)',
            lineHeight: 1.2
          }}
        >
          <span
            style={{
              padding: '6px 10px 4px',
              fontSize: 11,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--muted)',
              fontWeight: 600
            }}
          >
            {labels.jumpTo ?? 'Springe zu'}
          </span>
          {sections.map((s, n) => {
            const sel = s.label === value;
            const me = s.id === current;
            return (
              <button
                key={s.id}
                type="button"
                role="option"
                aria-selected={sel}
                onClick={() => onPick(s.label)}
                style={{
                  ...item,
                  ...(sel
                    ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                    : me
                      ? { color: 'var(--muted)' }
                      : {})
                }}
              >
                <i style={{ fontStyle: 'normal', width: 18, fontSize: 12, color: sel ? undefined : 'var(--muted)' }}>
                  {n + 1}
                </i>
                {s.label}
                {me && (
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--muted)' }}>
                    {labels.current ?? 'dieser'}
                  </span>
                )}
              </button>
            );
          })}
          <span style={{ height: 1, margin: '4px 6px', background: 'var(--border)' }} />
          <button
            type="button"
            role="option"
            aria-selected={value === (labels.end ?? 'Schluss')}
            onClick={() => onPick(labels.end ?? 'Schluss')}
            style={item}
          >
            <i style={{ width: 18 }} />
            {labels.end ?? 'Schluss'}
          </button>
        </div>,
        document.body
      )}
    </span>
  );
}
