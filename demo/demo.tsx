// Demo of @octavo/chordpro: npm run demo -w @octavo/chordpro
// Tab „Darstellung“: ChordPro source on the left, the song as the song view draws it on the right.
// Tab „Abschnitts-Editor“: the section editor (add ?phone for the phone layout).

import { useState, type CSSProperties, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ChordProLineView,
  SectionEditor,
  chordProMeta,
  directiveLabel,
  otherDirectives,
  parseChordPro,
  songChords,
  stepTranspose,
  transposeKey,
  type ChordProLine,
  type TransposeState
} from '../src';

const SONG = `{title: Wellerman}
{artist: Traditional}
{key: G}
{tempo: 100}
{time: 4/4}

{start_of_verse: Strophe 1}
There [G]once was a ship that put to [D]sea
The [G]name of the ship was the [D]Billy o' [G]Tea
The [G]winds blew up, her bow dipped [C]down
Oh [G]blow, my bully boys, [D]blow ([G]huh!)
{end_of_verse}

{start_of_chorus: Refrain}
Soon may the [D/F#]Wellerman come
To bring us [G]sugar and [Em]tea and [G]rum
One [C]day, when the tonguin' is [G]done
We'll take our [D]leave and [G]go
{end_of_chorus}

{start_of_abc: label="Melodie Refrain"}
X:1
M:4/4
L:1/8
K:G
"D/F#"F2 FF F2 FF|"G"G2 B2 "Em"B2 G2|"G"GG G2 "C"E2 E2|"D"D2 F2 "G"G4|]
{end_of_abc}

{c: Zwischenspiel}
{grid: G | D | G | D}
{note: zweimal, beim zweiten Mal nur Gesang}

{start_of_verse: Strophe 2}
She [G]had not been two weeks from [D]shore
When [G]down on her a right whale [D]bore
The [G]captain called all hands and [C]swore
He'd [G]take that whale in [D]tow ([G]huh!)
{end_of_verse}

{chorus}
`;

const SECTION = [
  '[*mf]Soon may the [G]Wellerman [D]come',
  'To bring us [G]sugar and [D]tea and [G]rum [*STOP]',
  "[G]One day, when the tonguin' is [D]done",
  "We'll take our [D]leave and [G]go [*→ Bridge]"
];
const SECTIONS = ['Strophe 1', 'Refrain', 'Strophe 2', 'Refrain', 'Bridge', 'Refrain'].map((label, i) => ({
  id: 'u' + i,
  label
}));

/** The lines the song view draws for a song: title, meta, chord diagrams, then the parsed text. */
function songLines(src: string, st: TransposeState, chords: boolean, diagrams: boolean): ChordProLine[] {
  const meta = chordProMeta(src);
  const key = meta.key || 'C';
  const out: ChordProLine[] = [
    {
      kind: 'title',
      badge: 'Demo',
      text: meta.title || 'Ohne Titel',
      sub: [meta.artist, 'Tonart ' + transposeKey(key, st.transpose, st.spelling)].filter(Boolean).join(' · ')
    }
  ];
  const others = otherDirectives(src).map((d) => ({
    name: d.name,
    label: directiveLabel(d.name),
    value: d.value,
    size: 100,
    color: ''
  }));
  if (others.length) out.push({ kind: 'meta', items: others });
  if (diagrams) {
    const c = songChords(src, st.transpose, key, st.spelling);
    if (c.length) out.push({ kind: 'diagrams', chords: c });
  }
  return out.concat(parseChordPro(src, st.transpose, key, chords, st.spelling));
}

const button: CSSProperties = {
  height: 40,
  minWidth: 40,
  padding: '0 12px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'transparent',
  color: 'var(--text)',
  font: 'inherit',
  fontSize: 14,
  cursor: 'pointer'
};

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      style={{
        ...button,
        ...(on ? { background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent)' } : {})
      }}
    >
      {children}
    </button>
  );
}

function RenderDemo() {
  const [src, setSrc] = useState(SONG);
  const [st, setSt] = useState<TransposeState>({ transpose: 0, spelling: 'auto' });
  const [chords, setChords] = useState(true);
  const [lyrics, setLyrics] = useState(true);
  const [diagrams, setDiagrams] = useState(true);
  const [size, setSize] = useState(22);
  const key = chordProMeta(src).key || 'C';
  const lines = songLines(src, st, chords, diagrams);
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        role="toolbar"
        aria-label="Darstellung"
        style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
      >
        <button
          type="button"
          style={button}
          aria-label="Tonart tiefer"
          onClick={() => setSt(stepTranspose(key, st, -1))}
        >
          −
        </button>
        <span style={{ minWidth: 110, textAlign: 'center', fontSize: 14 }} aria-live="polite">
          Tonart {transposeKey(key, st.transpose, st.spelling)} ({st.transpose > 0 ? '+' : ''}
          {st.transpose})
        </span>
        <button type="button" style={button} aria-label="Tonart höher" onClick={() => setSt(stepTranspose(key, st, 1))}>
          +
        </button>
        <span style={{ width: 12 }} />
        <Toggle on={chords} onClick={() => setChords(!chords)}>
          Akkorde
        </Toggle>
        <Toggle on={lyrics} onClick={() => setLyrics(!lyrics)}>
          Liedtext
        </Toggle>
        <Toggle on={diagrams} onClick={() => setDiagrams(!diagrams)}>
          Griffbilder
        </Toggle>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, marginLeft: 8 }}>
          Schriftgröße
          <input type="range" min={14} max={36} value={size} onChange={(e) => setSize(Number(e.target.value))} />
          <span style={{ width: 40 }}>{size} px</span>
        </label>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 16 }}>
        <label
          style={{
            flex: '0 0 38%',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 13,
            color: 'var(--muted)'
          }}
        >
          ChordPro
          <textarea
            value={src}
            spellCheck={false}
            onChange={(e) => setSrc(e.target.value)}
            style={{
              flex: 1,
              resize: 'none',
              padding: 14,
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'var(--bg)',
              color: 'var(--text)',
              font: '14px/1.55 ui-monospace, Menlo, monospace'
            }}
          />
        </label>
        <div
          className={lyrics ? '' : 'hide-lyrics'}
          aria-label="Darstellung des Lieds"
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'auto',
            padding: '18px 24px',
            borderRadius: 12,
            background: 'var(--bg)',
            fontSize: size,
            columnWidth: '16em',
            columnGap: '2em'
          }}
        >
          {lines.map((l, i) => (
            <div key={i} style={{ breakInside: 'avoid' }}>
              <ChordProLineView line={l} chordColor="var(--accent)" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function EditorDemo() {
  const [lines, setLines] = useState(SECTION);
  const phone = new URLSearchParams(location.search).has('phone');
  return (
    <>
      <div style={{ flex: 1, minHeight: 0 }}>
        <SectionEditor
          lines={lines}
          onChange={setLines}
          chords={['G', 'D', 'C', 'Em', 'Am']}
          sections={SECTIONS}
          current="u1"
          layout={phone ? 'bottom' : 'side'}
        />
      </div>
      <pre data-testid="out">{JSON.stringify(lines, null, 1)}</pre>
    </>
  );
}

function Demo() {
  const [tab, setTab] = useState(location.hash === '#render' ? 'render' : 'editor');
  const go = (t: string) => {
    setTab(t);
    history.replaceState(null, '', location.search + '#' + t);
  };
  const tabStyle = (t: string): CSSProperties => ({
    ...button,
    border: 0,
    borderRadius: 0,
    ...(tab === t ? { background: 'var(--accent-soft)', color: 'var(--accent)' } : { color: 'var(--muted)' })
  });
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <b style={{ fontSize: 15 }}>@octavo/chordpro</b>
        <div
          role="tablist"
          aria-label="Demo"
          style={{ display: 'flex', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'render'}
            onClick={() => go('render')}
            style={tabStyle('render')}
          >
            Darstellung
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'editor'}
            onClick={() => go('editor')}
            style={tabStyle('editor')}
          >
            Abschnitts-Editor
          </button>
        </div>
      </div>
      {tab === 'render' ? <RenderDemo /> : <EditorDemo />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Demo />);
