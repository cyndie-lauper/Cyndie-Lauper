import { readFile } from 'node:fs/promises';
import subsetFont from 'subset-font';

const FONT_FILES = {
  400: new URL('../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', import.meta.url),
  700: new URL('../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2', import.meta.url),
};
const fontBuffers = {};
const subsetCache = new Map();

export const MONO = 0.6;
export const textWidth = (str, size) => [...String(str)].length * size * MONO;
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const r2 = (n) => Math.round(n * 100) / 100;

export function wrap(str, maxChars) {
  const lines = [];
  let line = '';
  for (const word of String(str).split(/\s+/)) {
    if (!line) line = word;
    else if (line.length + 1 + word.length <= maxChars) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function seeded(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const rgbToHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
export function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}

/** Theme for one mode. `shades` are 7 steps from the faintest to the strongest filled square. */
export function makeTheme(colors, mode) {
  const c = colors[mode];
  const ramp = c.squares.slice(1);
  const shades = Array.from({ length: 7 }, (_, i) => {
    const pos = (i / 6) * (ramp.length - 1);
    const lo = Math.floor(pos);
    return lo >= ramp.length - 1 ? ramp.at(-1) : mix(ramp[lo], ramp[lo + 1], pos - lo);
  });
  return { mode, bg: c.background, border: c.border, text: c.text, muted: c.muted, sq: c.squares, shades };
}

const HIDDEN_EASE = 'cubic-bezier(.34,1.56,.64,1)';

export class Card {
  constructor({ width, height, theme, title, period = 24, clearAt, sample = false }) {
    Object.assign(this, { width, height, theme, title, period, sample });
    this.clearAt = clearAt ?? period - 1.1;
    this.parts = [];
    this.defs = [];
    this.chars = { 400: new Set(), 700: new Set() };
    this.keyframes = new Map();
    this.extraCss = [];
  }

  add(...s) {
    this.parts.push(...s);
    return this;
  }

  text(x, y, str, { size = 16, weight = 400, fill = this.theme.text, anchor, cls, opacity, spacing } = {}) {
    for (const ch of String(str)) this.chars[weight].add(ch);
    const attrs = [
      `x="${r2(x)}"`,
      `y="${r2(y)}"`,
      `font-size="${size}"`,
      weight !== 400 && `font-weight="${weight}"`,
      `fill="${fill}"`,
      anchor && `text-anchor="${anchor}"`,
      cls && `class="${cls}"`,
      opacity != null && `opacity="${opacity}"`,
      spacing != null && `letter-spacing="${spacing}"`,
    ].filter(Boolean);
    this.parts.push(`<text ${attrs.join(' ')}>${esc(str)}</text>`);
    return this;
  }

  rect(x, y, w, h, fill, { rx = 0, cls, stroke, sw, opacity } = {}) {
    const attrs = [
      `x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}"`,
      rx && `rx="${r2(rx)}"`,
      `fill="${fill}"`,
      stroke && `stroke="${stroke}" stroke-width="${sw ?? 1}"`,
      opacity != null && `opacity="${opacity}"`,
      cls && `class="${cls}"`,
    ].filter(Boolean);
    this.parts.push(`<rect ${attrs.join(' ')}/>`);
    return this;
  }

  /**
   * A looping keyframe animation from `stops` ([seconds, css, easing?]) and returns its class name.
   * The element's own attributes are the finished state, so with no animation it shows the final card.
   */
  anim(stops, { origin = '50% 50%', period = this.period, iteration = 'infinite' } = {}) {
    const body = stops
      .map(([t, css, ease]) => {
        const pct = Math.min(100, Math.max(0, (t / period) * 100));
        return `${r2(pct)}%{${css}${ease ? `;animation-timing-function:${ease}` : ''}}`;
      })
      .join('');
    const key = `${body}|${origin}|${period}|${iteration}`;
    let name = this.keyframes.get(key)?.name;
    if (!name) {
      name = `a${this.keyframes.size.toString(36)}`;
      this.keyframes.set(key, { name, body, origin, period, iteration });
    }
    return name;
  }

  /** Pop in at `delay`, hold, clear near the end of the loop. */
  pop(delay, { from = 'scale(.2)', dur = 0.45, ease = HIDDEN_EASE, clearRipple = 0.12, origin } = {}) {
    const q = (n) => Math.round(n * 50) / 50;
    const d = q(delay);
    const c = q(Math.min(this.clearAt + delay * clearRipple, this.period - 0.45));
    const hidden = `opacity:0;transform:${from}`;
    const shown = 'opacity:1;transform:none';
    return this.anim(
      [
        [0, hidden, ease],
        [d, hidden, ease],
        [d + dur, shown],
        [c, shown, 'ease-in'],
        [c + 0.35, hidden],
        [this.period, hidden],
      ],
      { origin },
    );
  }

  /** Small two-by-two block mark plus a title, used at the top-left of most cards. */
  heading(x, y, label, sub) {
    const s = this.theme.sq;
    const cells = [s[2], s[4], s[3], s[1]];
    cells.forEach((fill, i) =>
      this.rect(x + (i % 2) * 9, y - 17 + Math.floor(i / 2) * 9, 7, 7, fill, { rx: 1.5, cls: this.pop(0.05 + i * 0.06) }),
    );
    this.text(x + 28, y, label, { size: 18, weight: 700, cls: this.pop(0.2, { from: 'translateX(-8px)' }) });
    if (sub) this.text(x + 28 + textWidth(label, 18) + 14, y, sub, { size: 15, fill: this.theme.muted, cls: this.pop(0.35, { from: 'translateX(-8px)' }) });
    return this;
  }

  async fontCss() {
    const out = [];
    for (const weight of [400, 700]) {
      const chars = [...this.chars[weight]].sort().join('');
      if (!chars) continue;
      const key = `${weight}:${chars}`;
      if (!subsetCache.has(key)) {
        fontBuffers[weight] ??= await readFile(FONT_FILES[weight]);
        const sub = await subsetFont(fontBuffers[weight], chars, { targetFormat: 'woff2' });
        subsetCache.set(key, sub.toString('base64'));
      }
      out.push(`@font-face{font-family:'JBM';font-weight:${weight};src:url(data:font/woff2;base64,${subsetCache.get(key)}) format('woff2')}`);
    }
    return out.join('');
  }

  async render() {
    const { width: w, height: h, theme: t } = this;
    if (this.sample) {
      const label = 'Sample data';
      const lw = textWidth(label, 12) + 18;
      this.rect(w - lw - 16, 16, lw, 22, t.sq[0], { rx: 4, stroke: t.border });
      this.text(w - 16 - lw / 2, 31, label, { size: 12, fill: t.muted, anchor: 'middle' });
    }
    this.chars[400].add(' ');
    const anims = [...this.keyframes.values()]
      .map(
        (k) =>
          `@keyframes k${k.name}{${k.body}}.${k.name}{animation:k${k.name} ${k.period}s ${k.iteration};transform-box:fill-box;transform-origin:${k.origin}}`,
      )
      .join('');
    const css = [
      await this.fontCss(),
      `text{font-family:'JBM',ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre}`,
      anims,
      ...this.extraCss,
      '@media (prefers-reduced-motion:reduce){*{animation:none!important}}',
    ].join('');
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(this.title)}">`,
      `<title>${esc(this.title)}</title>`,
      `<style>${css}</style>`,
      this.defs.length ? `<defs>${this.defs.join('')}</defs>` : '',
      `<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="12" fill="${t.bg}" stroke="${t.border}"/>`,
      ...this.parts,
      '</svg>',
    ].join('\n');
  }
}
