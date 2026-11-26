// ABC notation in ChordPro ({start_of_abc} … {end_of_abc}), drawn by abcjs.
//
// abcjs is loaded only when a song has an ABC block. A block is set once per source and transposition into an SVG
// string with its size; the song view knows the height before it lays out its columns, as with MusicXML systems.

/** A set ABC block: the SVG and its size in px as abcjs laid it out (it scales to the column width). */
export interface AbcSvg {
  svg: string;
  w: number;
  h: number;
}

/** width abcjs lays the staff out for; the result is scaled to the column */
const STAFF_WIDTH = 680;

const cache = new Map<string, AbcSvg | 'error'>();
const pending = new Map<string, Promise<AbcSvg | 'error'>>();
const keyOf = (source: string, transpose: number) => transpose + '\n' + source;

type Abcjs = typeof import('abcjs');
let lib: Promise<Abcjs> | null = null;
/** Load abcjs (once). */
export const loadAbc = (): Promise<Abcjs> =>
  (lib ??= import('abcjs').then((m) => ((m as { default?: Abcjs }).default ?? m) as Abcjs));

/** Does this ChordPro text contain an ABC block? */
export const hasAbc = (chordpro: string) => /^\s*\{\s*start_of_abc\b/im.test(chordpro);

/** The block if it is set already (also 'error'), else undefined. */
export const abcCached = (source: string, transpose: number) => cache.get(keyOf(source, transpose));

/** Set a block (or take it from the cache). Needs a document: abcjs measures text while it lays out. */
export function renderAbc(source: string, transpose: number): Promise<AbcSvg | 'error'> {
  const key = keyOf(source, transpose);
  const done = cache.get(key);
  if (done) return Promise.resolve(done);
  let p = pending.get(key);
  if (!p) {
    p = loadAbc()
      .then((abcjs) => {
        const host = document.createElement('div');
        host.setAttribute('aria-hidden', 'true');
        host.style.cssText = `position:absolute;left:-10000px;top:0;width:${STAFF_WIDTH + 40}px;visibility:hidden`;
        document.body.appendChild(host);
        try {
          abcjs.renderAbc(host, source, {
            staffwidth: STAFF_WIDTH,
            visualTranspose: transpose,
            add_classes: true,
            foregroundColor: 'currentColor',
            paddingleft: 0,
            paddingright: 0,
            paddingtop: 0,
            paddingbottom: 0
          });
          const svg = host.querySelector('svg');
          if (!svg) return 'error' as const;
          const vb = svg.viewBox?.baseVal;
          const w = vb && vb.width ? vb.width : Number(svg.getAttribute('width')) || STAFF_WIDTH;
          const h = vb && vb.height ? vb.height : Number(svg.getAttribute('height')) || 0;
          if (!h) return 'error' as const;
          // scale to the column: no fixed size, the box around it keeps the aspect ratio
          svg.removeAttribute('width');
          svg.removeAttribute('height');
          if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
          svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
          return { svg: svg.outerHTML, w, h };
        } catch {
          return 'error' as const;
        } finally {
          host.remove();
        }
      })
      .catch(() => 'error' as const)
      .then((r) => {
        cache.set(key, r);
        pending.delete(key);
        return r;
      });
    pending.set(key, p);
  }
  return p;
}

/** All ABC blocks of a ChordPro text, as `parseChordPro` would hand them out (for setting them before drawing). */
export function abcBlocks(chordpro: string): string[] {
  const out: string[] = [];
  let cur: string[] | null = null;
  for (const raw of chordpro.split(/\r?\n/)) {
    const t = raw.trim();
    if (cur) {
      if (/^\{\s*end_of_abc\s*\}$/i.test(t)) {
        out.push(cur.join('\n'));
        cur = null;
      } else cur.push(raw);
    } else if (/^\{\s*start_of_abc\b/i.test(t)) cur = [];
  }
  if (cur) out.push(cur.join('\n'));
  return out;
}
