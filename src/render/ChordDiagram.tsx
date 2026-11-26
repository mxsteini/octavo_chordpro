import { memo } from 'react';
import { chordShape } from '../music/chords';

// geometry of the diagram, in SVG units (viewBox 64 × 70)
const X0 = 12; // low E string
const SG = 8; // distance between strings
const Y0 = 14; // top line (the nut at the first position)
const FG = 10.5; // fret height
const ROWS = 5;
const MARK_Y = 7.5; // row of the open/muted markers

const sx = (string: number) => X0 + string * SG;
const sy = (row: number) => Y0 + row * FG;

/** A guitar chord diagram: name above, six strings, five frets. Colour comes from `currentColor`. */
export const ChordDiagram = memo(function ChordDiagram({ name }: { name: string }) {
  const shape = chordShape(name);
  if (!shape) return null;
  const { frets, base, barre } = shape;
  const label =
    'Griff ' +
    name +
    (shape.approx ? ' (vereinfacht)' : '') +
    ', Saiten von tief nach hoch: ' +
    frets.map((f) => (f < 0 ? 'nicht gespielt' : f === 0 ? 'leer' : 'Bund ' + f)).join(', ');
  const w = 5 * SG;
  const bottom = sy(ROWS);

  return (
    <figure className="dg">
      <figcaption>
        {name}
        {shape.approx && <sup title="Vereinfachter Griff">≈</sup>}
      </figcaption>
      <svg viewBox="0 0 64 70" role="img" aria-label={label}>
        {/* frets: the nut is heavy at the first position */}
        {Array.from({ length: ROWS + 1 }, (_, i) => (
          <line
            key={i}
            className={i === 0 && base === 1 ? 'dg-nut' : 'dg-line'}
            x1={X0}
            x2={X0 + w}
            y1={sy(i)}
            y2={sy(i)}
          />
        ))}
        {/* strings */}
        {Array.from({ length: 6 }, (_, i) => (
          <line key={i} className="dg-line" x1={sx(i)} x2={sx(i)} y1={Y0} y2={bottom} />
        ))}
        {/* open and muted strings */}
        {frets.map((f, i) =>
          f === 0 ? (
            <circle key={i} className="dg-open" cx={sx(i)} cy={MARK_Y} r={2.4} />
          ) : f < 0 ? (
            <path key={i} className="dg-mute" d={`M${sx(i) - 2.2} ${MARK_Y - 2.2}l4.4 4.4m0 -4.4l-4.4 4.4`} />
          ) : null
        )}
        {barre && (
          <rect
            className="dg-dot"
            x={sx(barre.from) - 3.4}
            y={sy(barre.fret - base) + FG / 2 - 3.4}
            width={(barre.to - barre.from) * SG + 6.8}
            height={6.8}
            rx={3.4}
          />
        )}
        {frets.map((f, i) =>
          f > 0 ? <circle key={i} className="dg-dot" cx={sx(i)} cy={sy(f - base) + FG / 2} r={3.4} /> : null
        )}
        {base > 1 && (
          <text className="dg-fret" x={X0 + w + 4} y={sy(0) + FG / 2 + 2.6}>
            {base}
          </text>
        )}
      </svg>
    </figure>
  );
});
