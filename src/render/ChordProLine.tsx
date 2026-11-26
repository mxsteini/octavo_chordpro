// One ChordPro line as the song view draws it: title, meta, chord diagrams, section label, gap, grid, note, lyrics.
// The surrounding line (columns, size, ink, tools) belongs to the app.

import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { abcCached, renderAbc } from './abc';
import { ChordDiagram } from './ChordDiagram';
import type { ChordProLine, LinePin, WordMark } from './parse';
import './chordpro.css';

/** A chord with a bass note ("A/C#") in two parts, so the settings can show one of the tones smaller. */
export function ChordName({ chord }: { chord: string }) {
  const m = /^(.+?)\/([A-G].*)$/.exec(chord);
  if (!m) return <>{chord}</>;
  return (
    <>
      <span className="ch-main">{m[1]}</span>/<span className="ch-bass">{m[2]}</span>
    </>
  );
}

export interface ChordProLineViewProps {
  line: ChordProLine;
  /** colour of the chords (a song or setlist colour); default from the stylesheet */
  chordColor?: string;
  /** after the text of a section label, e.g. badges ×3, mf */
  labelExtra?: ReactNode;
  /** attributes for the label element (tabIndex, data-*) */
  labelProps?: HTMLAttributes<HTMLDivElement> & { [data: `data-${string}`]: string | number | undefined };
}

export function ChordProLineView({ line: l, chordColor, labelExtra, labelProps }: ChordProLineViewProps) {
  switch (l.kind) {
    case 'title':
      return (
        <div className="ln-title">
          <small>{l.badge}</small>
          <b>{l.text}</b>
          <span>{l.sub}</span>
        </div>
      );
    case 'meta':
      return (
        <div className="ln-meta">
          {l.items.map((m) => (
            <span key={m.name} style={{ '--ms': m.size / 100, '--mc': m.color || undefined } as React.CSSProperties}>
              <small>{m.label}</small> {m.value}
            </span>
          ))}
        </div>
      );
    case 'diagrams':
      return (
        <div className="ln-diagrams">
          {l.chords.map((c) => (
            <ChordDiagram key={c} name={c} />
          ))}
        </div>
      );
    case 'label':
      return (
        <div {...labelProps} className={'ln-label ' + l.role}>
          {l.text}
          {labelExtra}
        </div>
      );
    case 'gap':
      return <div className="ln-gap" />;
    case 'grid':
      return (
        <div className="ln-grid">
          {l.cells.map((c, i) => (
            <span key={i}>{c}</span>
          ))}
        </div>
      );
    case 'note':
      return <div className="ln-note">{l.text}</div>;
    case 'abc':
      return <AbcLine source={l.source} label={l.label} transpose={l.transpose} />;
    case 'lyric':
      return <LyricLine line={l} chordColor={chordColor} />;
  }
}

/**
 * An ABC block. If it is set already (the app sets blocks before laying out), it is drawn at once with a fixed aspect
 * ratio; otherwise it is set now and shows a placeholder meanwhile.
 */
function AbcLine({ source, label, transpose }: { source: string; label: string; transpose: number }) {
  const [, setDone] = useState(0);
  const r = abcCached(source, transpose);
  useEffect(() => {
    if (r) return;
    let live = true;
    renderAbc(source, transpose).then(() => live && setDone((n) => n + 1));
    return () => {
      live = false;
    };
  }, [r, source, transpose]);
  if (!r) return <div className="ln-abc pending">Noten werden gesetzt …</div>;
  if (r === 'error') return <div className="ln-abc pending">ABC-Noten konnten nicht gesetzt werden</div>;
  return (
    <figure className="ln-abc">
      {label && <figcaption>{label}</figcaption>}
      {/* abcjs builds the SVG with DOM calls; text from the ABC source is escaped when serialised */}
      <div
        className="ln-abc-svg"
        style={{ aspectRatio: r.w + ' / ' + r.h }}
        role="img"
        aria-label={label || 'Noten (ABC)'}
        dangerouslySetInnerHTML={{ __html: r.svg }}
      />
    </figure>
  );
}

const CUES = ['STOP', 'BREAK'];

/** A mark or jump chip in the chord row: dynamics in italics, STOP and BREAK framed, a jump with its arrow. */
function MarkChip({ mark }: { mark: WordMark }) {
  if (mark.type === 'jump')
    return (
      <b className="mk jump" title={'Sprung zu ' + mark.value}>
        <svg
          width="0.9em"
          height="0.9em"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 18V11a5 5 0 0 1 5-5h11M16 2l4 4-4 4" />
        </svg>
        {mark.value}
      </b>
    );
  const cue = CUES.includes(mark.value) ? ' cue stop' : /^[A-ZÄÖÜ][a-zäöüß]/.test(mark.value) ? ' cue' : '';
  return <b className={'mk' + cue}>{mark.value}</b>;
}

interface Wedge {
  key: string;
  kind: LinePin['kind'];
  left: number;
  top: number;
  width: number;
  height: number;
  f0: number;
  f1: number;
}

/** Where the hairpins of a line lie: one wedge per row of the line, from the words they run over. */
function measureWedges(root: HTMLElement, pins: LinePin[]): Wedge[] {
  const words = [...root.querySelectorAll<HTMLElement>('.wd')];
  const out: Wedge[] = [];
  pins.forEach((pin, n) => {
    const rows = new Map<number, { left: number; right: number; top: number; height: number }>();
    for (const w of words) {
      const i = Number(w.dataset.w);
      if (i < pin.from || i >= Math.max(pin.to, pin.from + 1)) continue;
      const row = w.querySelector<HTMLElement>('i');
      const top = w.offsetTop + (row?.offsetTop ?? 0);
      const r = rows.get(w.offsetTop);
      const right = w.offsetLeft + w.offsetWidth;
      if (r) ((r.left = Math.min(r.left, w.offsetLeft)), (r.right = Math.max(r.right, right)));
      else rows.set(w.offsetTop, { left: w.offsetLeft, right, top, height: row?.offsetHeight ?? 0 });
    }
    const list = [...rows.values()].sort((a, b) => a.top - b.top);
    const total = list.reduce((t, r) => t + Math.max(0, r.right - r.left), 0) || 1;
    let acc = 0;
    list.forEach((r, k) => {
      const w = Math.max(0, r.right - r.left);
      const f = (x: number) => pin.f0 + (pin.f1 - pin.f0) * x;
      out.push({
        key: n + '-' + k,
        kind: pin.kind,
        left: r.left,
        top: r.top,
        width: w,
        height: r.height,
        f0: f(acc / total),
        f1: f((acc + w) / total)
      });
      acc += w;
    });
  });
  return out;
}

/** A line of lyrics with chords, marks and the wedges of crescendo and decrescendo. */
function LyricLine({ line: l, chordColor }: { line: Extract<ChordProLine, { kind: 'lyric' }>; chordColor?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [wedges, setWedges] = useState<Wedge[]>([]);
  const last = useRef('');
  const [, setTick] = useState(0);
  const pins = l.pins;
  // measured after the layout, again when the width changes (the song view lays the line out for its column)
  useLayoutEffect(() => {
    if (!root.current || !pins?.length) return;
    const w = measureWedges(root.current, pins);
    const k = JSON.stringify(w);
    if (k !== last.current) ((last.current = k), setWedges(w));
  });
  useEffect(() => {
    if (!root.current || !pins?.length) return;
    const ro = new ResizeObserver(() => setTick((t) => t + 1));
    ro.observe(root.current);
    return () => ro.disconnect();
  }, [pins?.length]);
  let n = -1;
  return (
    <div ref={root} className={'ln-lyric' + (l.indent ? ' indent' : '')}>
      {pins?.length ? wedges.map((w) => <WedgeSvg key={w.key} wedge={w} />) : null}
      {l.groups.map((g, gi) => (
        <span className="wg" key={gi}>
          {g.map((w, wi) => {
            n++;
            return (
              <span className="wd" key={wi} data-w={n}>
                {(w.showChord || w.marks || pins?.length) && (
                  <i style={{ color: chordColor }}>
                    {w.marks?.map((m, mi) => (
                      <MarkChip key={mi} mark={m} />
                    ))}
                    {w.showChord && <ChordName chord={w.chord} />}
                    {!w.showChord && !w.marks && '\u00a0'}
                  </i>
                )}
                <span>{w.lyric}</span>
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}

function WedgeSvg({ wedge: w }: { wedge: Wedge }) {
  const h = Math.max(w.height, 1);
  const half = h * 0.32;
  const open = (f: number) => (w.kind === 'cresc.' ? f : 1 - f) * half;
  const a = open(w.f0);
  const b = open(w.f1);
  const mid = h / 2;
  const width = Math.max(w.width, 2);
  return (
    <svg
      className="hp"
      aria-hidden="true"
      width={width}
      height={h}
      viewBox={`0 0 ${width} ${h}`}
      style={{ left: w.left, top: w.top }}
    >
      <path
        d={`M0 ${mid - a}L${width} ${mid - b}M0 ${mid + a}L${width} ${mid + b}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
