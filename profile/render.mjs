import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { Card, makeTheme, textWidth, wrap, seeded } from './lib/svg.mjs';
import { pixelText } from './lib/pixelfont.mjs';
import { logo } from './lib/icons.mjs';
import { loadData, streaks, fmtRange, fmtDate, monthName } from './lib/data.mjs';

const root = new URL('./', import.meta.url);
const repoRoot = new URL('../', root);
const config = JSON.parse(await readFile(new URL('config.json', root), 'utf8'));
const data = await loadData(root);
const pixels = await loadFacePixels();
const FULL = 1280;
const HALF = 630;

// ---------------------------------------------------------------- photo

async function loadPhoto() {
  try {
    return await readFile(new URL('data/avatar', root));
  } catch { }
  try {
    const res = await fetch(config.photo.url, { signal: AbortSignal.timeout(30_000) });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
  } catch { }
  console.warn('render: could not load the profile photo, drawing an empty grid instead.');
  return null;
}

/** 40x40 cells of {v: 0..1 brightness, bg: plain background}. */
async function loadFacePixels(n = 40) {
  const buf = await loadPhoto();
  if (!buf) return null;
  const meta = await sharp(buf).metadata();
  const side = Math.min(meta.width, meta.height);
  const { left, top, size } = config.photo.crop;
  const w = Math.min(Math.round(size * side), meta.width, meta.height);
  const region = {
    left: Math.max(0, Math.min(meta.width - w, Math.round(left * meta.width))),
    top: Math.max(0, Math.min(meta.height - w, Math.round(top * meta.height))),
    width: w,
    height: w,
  };
  const raw = await sharp(buf).extract(region).resize(n, n, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  const rgb = Array.from({ length: n * n }, (_, i) => [raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]]);
  const lum = rgb.map(([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b);
  const sorted = [...lum].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.floor(sorted.length * 0.98)];
  const v = lum.map((l) => {
    const n = Math.min(1, Math.max(0, (l - lo) / Math.max(1, hi - lo)));
    return Math.min(1, Math.max(0, (n - 0.5) * 1.38 + 0.5));
  });

  const bg = new Array(n * n).fill(false);
  const threshold = config.photo.backgroundThreshold ?? 0;
  if (threshold > 0) {
    const edge = [];
    for (let i = 0; i < n; i++) edge.push(i, n * (n - 1) + i, i * n, i * n + n - 1);
    const med = [0, 1, 2].map((k) => edge.map((i) => rgb[i][k]).sort((a, b) => a - b)[Math.floor(edge.length / 2)]);
    const near = (i) => Math.hypot(...rgb[i].map((c, k) => c - med[k])) < threshold;
    const stack = edge.filter(near);
    while (stack.length) {
      const i = stack.pop();
      if (bg[i]) continue;
      bg[i] = true;
      const x = i % n;
      const y = Math.floor(i / n);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        const j = ny * n + nx;
        if (nx >= 0 && ny >= 0 && nx < n && ny < n && !bg[j] && near(j)) stack.push(j);
      }
    }
  }
  return v.map((value, i) => ({ v: value, bg: bg[i] }));
}

// ---------------------------------------------------------------- cards

async function header(t) {
  const c = new Card({ width: FULL, height: 420, theme: t, title: `${config.name}: ${config.role}. ${config.location}.` });
  const n = 40;
  const ax = 40;
  const ay = 40;
  const cell = 340 / n;
  for (let i = 0; i < n * n; i++) {
    const x = i % n;
    const y = Math.floor(i / n);
    const p = pixels?.[i];
    let fill = t.sq[0];
    if (p && !p.bg) fill = t.shades[Math.round((t.mode === 'light' ? 1 - p.v : p.v) * 6)];
    const delay = 0.1 + (Math.hypot(x - 19.5, y - 19.5) / 27.6) * 1.4;
    c.rect(ax + x * cell, ay + y * cell, cell - 1.4, cell - 1.4, fill, { rx: 1.6, cls: c.pop(delay, { dur: 0.35 }) });
  }

  const name = pixelText(config.name);
  const pad = 3;
  const cols = name.width + pad * 2;
  const rows = name.height + 2;
  const gx = 430;
  const gy = 40;
  const sz = (FULL - 40 - gx) / cols;
  const sq = sz - 4;
  const lit = new Set(name.cells.map(([x, y]) => `${x + pad},${y + 1}`));
  const rand = seeded(`${config.username}:${config.name}`);
  const clip = [];
  const T = c.period;
  for (let col = 0; col < cols; col++) {
    const lightAt = 1.8 + Math.max(0, col - pad) * (1.3 / Math.max(1, name.width));
    for (let row = 0; row < rows; row++) {
      const x = gx + col * sz;
      const y = gy + row * sz;
      const isName = lit.has(`${col},${row}`);
      const r = rand();
      const level = r < 0.3 ? 0 : r < 0.58 ? 1 : r < 0.8 ? 2 : r < 0.93 ? 3 : 4;
      const ripple = 0.25 + col * 0.035 + Math.floor(rand() * 3) * 0.1;
      if (isName) {
        c.rect(x, y, sq, sq, t.sq[4], { rx: 3, cls: c.pop(lightAt, { from: 'scale(.5)', dur: 0.4 }) });
        clip.push(`<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="3"/>`);
      } else {
        c.rect(x, y, sq, sq, t.sq[0], { rx: 3, cls: c.pop(ripple) });
      }
      if (isName || level > 0) {
        const hidden = 'opacity:0;transform:scale(.2)';
        const shown = 'opacity:1;transform:none';
        const cls = c.anim([
          [0, hidden, 'cubic-bezier(.34,1.56,.64,1)'],
          [ripple, hidden, 'cubic-bezier(.34,1.56,.64,1)'],
          [ripple + 0.4, shown],
          [lightAt, shown, 'ease-in'],
          [lightAt + 0.25, 'opacity:0;transform:scale(.6)'],
          [T, 'opacity:0;transform:scale(.6)'],
        ]);
        c.rect(x, y, sq, sq, t.sq[level], { rx: 3, cls, opacity: 0 });
      }
    }
  }

  const gw = cols * sz;
  const gh = rows * sz;
  c.defs.push(
    `<clipPath id="name">${clip.join('')}</clipPath>`,
    `<linearGradient id="sweep" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
  );
  const off = 'opacity:0;transform:translateX(0)';
  const on0 = 'opacity:1;transform:translateX(0)';
  const onW = `opacity:1;transform:translateX(${gw + 200}px)`;
  const offW = `opacity:0;transform:translateX(${gw + 200}px)`;
  const sweep = c.anim([
    [0, off], [3.2, off], [3.21, on0, 'ease-in-out'], [4.6, onW], [4.61, offW],
    [7.4, off], [7.41, on0, 'ease-in-out'], [8.8, onW], [8.81, offW], [T, offW],
  ]);
  c.add(`<g clip-path="url(#name)"><rect x="${gx - 200}" y="${gy}" width="200" height="${gh}" fill="url(#sweep)" opacity="0" class="${sweep}"/></g>`);

  let ty = gy + gh + 42;
  c.text(gx, ty, config.role, { size: 22, weight: 700, cls: c.pop(2.4, { from: 'translateY(8px)' }) });
  for (const line of wrap(config.summary, Math.floor(810 / (18 * 0.6)))) {
    ty += 28;
    c.text(gx, ty, line, { size: 18, fill: t.muted, cls: c.pop(2.6, { from: 'translateY(8px)' }) });
  }
  ty += 38;
  const pin = ['01110', '11011', '11011', '01110', '00100', '00100'];
  const pinScale = 4.2;
  pin.forEach((rowBits, r) =>
    [...rowBits].forEach((b, col) => b === '1' && c.rect(gx + col * pinScale, ty - 20 + r * pinScale, 3.6, 3.6, t.sq[3], { rx: 0.6, cls: c.pop(2.8 + r * 0.03) })),
  );
  c.text(gx + 30, ty, config.location, { size: 18, fill: t.text, cls: c.pop(2.9, { from: 'translateY(8px)' }) });
  return c;
}

async function about(t) {
  const size = 18;
  const ch = size * 0.6;
  const nodeX = 50;
  const hashX = 84;
  const msgX = hashX + 8 * ch;
  const maxChars = Math.floor((FULL - 40 - 11 * ch - 24 - msgX) / ch);
  const entries = config.about.map((e, i) => {
    const hash = createHash('sha1').update(`${e.message}\n${e.date ?? ''}`).digest('hex').slice(0, 7);
    const refs = i === 0 ? '(HEAD -> main) ' : '';
    const lines = wrap(refs + e.message, maxChars);
    lines[0] = lines[0].slice(refs.length);
    return { ...e, hash, refs, lines };
  });

  const top = 132;
  const lineH = 26;
  let y = top;
  for (const e of entries) {
    e.y = y;
    y += e.lines.length * lineH + 22;
  }
  const height = y + 14;
  const c = new Card({
    width: FULL,
    height,
    theme: t,
    title: `About, as a git log: ${config.about.map((e) => `${e.message}${e.date ? ` (${e.date})` : ''}`).join('; ')}`,
  });
  c.heading(40, 50, 'about', 'newest first');
  c.text(40, 92, '$ ', { size: 16, fill: t.muted, cls: c.pop(0.3, { from: 'none' }) });
  c.text(40 + 2 * 9.6, 92, 'git log --graph --decorate --date=short', { size: 16, cls: c.pop(0.4, { from: 'translateX(-6px)' }) });

  const span = entries.at(-1).y - entries[0].y;
  const at = (yy) => 0.8 + ((yy - entries[0].y) / Math.max(1, span)) * 2.4;
  entries.forEach((e, i) => {
    const d = at(e.y);
    c.rect(nodeX - 6, e.y - 12, 12, 12, i === 0 ? t.sq[4] : t.sq[3], { rx: 2, cls: c.pop(d, { from: 'scale(0)' }) });
    const next = entries[i + 1];
    if (next) {
      for (let yy = e.y + 6; yy <= next.y - 18; yy += 8) {
        c.rect(nodeX - 2, yy, 4, 4, t.sq[2], { rx: 1, cls: c.pop(at(yy), { dur: 0.25, from: 'scale(0)' }) });
      }
    }
    const textCls = c.pop(d + 0.1, { from: 'translateX(-10px)' });
    c.text(hashX, e.y, e.hash, { size, fill: t.sq[3], cls: textCls });
    let x = msgX;
    if (e.refs) {
      c.text(x, e.y, e.refs.trim(), { size, weight: 700, fill: t.sq[4], cls: textCls });
      x += e.refs.length * ch;
    }
    e.lines.forEach((line, li) => c.text(li ? msgX : x, e.y + li * lineH, line, { size, cls: textCls }));
    if (e.date) c.text(FULL - 40, e.y, e.date, { size: 16, fill: t.muted, anchor: 'end', cls: textCls });
  });
  return c;
}

async function stack(t) {
  const perRow = 7;
  const gap = 16;
  const tile = Math.floor((FULL - 80 - (perRow - 1) * gap) / perRow);
  const rows = Math.ceil(config.stack.length / perRow);
  const gridW = perRow * tile + (perRow - 1) * gap;
  const originX = (FULL - gridW) / 2;
  const c = new Card({
    width: FULL,
    height: 84 + rows * tile + (rows - 1) * gap + 36,
    theme: t,
    title: `Tech stack: ${config.stack.map((s) => s.name).join(', ')}`,
  });
  c.heading(40, 50, 'stack', `${config.stack.length} tools`);
  config.stack.forEach((s, i) => {
    const x = originX + (i % perRow) * (tile + gap);
    const y = 84 + Math.floor(i / perRow) * (tile + gap);
    const cls = c.pop(0.4 + i * 0.12, { from: 'scaleX(.02)', dur: 0.5, ease: 'cubic-bezier(.2,1.3,.5,1)' });
    c.add(`<g class="${cls}">`);
    c.rect(x, y, tile, tile, t.sq[0], { rx: 8, stroke: t.border });
    c.rect(x + 10, y + 10, 6, 6, t.sq[3], { rx: 1 });
    c.rect(x + 18, y + 10, 6, 6, t.sq[2], { rx: 1 });
    c.add(logo(s, x + tile / 2 - 22, y + 28, 44, t.text));
    c.text(x + tile / 2, y + tile - 22, s.name, { size: 16, anchor: 'middle' });
    c.add('</g>');
  });
  return c;
}

async function stats(t) {
  const c = new Card({ width: HALF, height: 380, theme: t, sample: data.sample, title: '' });
  const metrics = [
    ['commits', data.totals.commits],
    ['PRs', data.totals.pullRequests],
    ['issues', data.totals.issues],
    ['stars', data.totals.stars],
    ['repos', data.totals.repos],
  ];
  c.title = `GitHub stats${data.sample ? ' (sample data)' : ''}: ${metrics.map(([k, v]) => `${v} ${k}`).join(', ')}; ${data.followers} followers.`;
  c.heading(30, 50, 'stats', `${data.followers} followers`);
  const maxRows = 11;
  const block = 14;
  const step = 17;
  const baseY = 300;
  const max = Math.max(...metrics.map(([, v]) => v), 1);
  const slot = (HALF - 60) / metrics.length;
  metrics.forEach(([label, value], ti) => {
    const rows = value > 0 ? Math.max(1, Math.round((Math.log10(value + 1) / Math.log10(max + 1)) * maxRows)) : 0;
    const tx = 30 + ti * slot + (slot - (4 * block + 3 * 3)) / 2;
    for (let r = 0; r < rows; r++) {
      const fill = t.shades[Math.min(6, 1 + Math.round((r / (maxRows - 1)) * 5))];
      for (let col = 0; col < 4; col++) {
        const delay = 0.4 + ti * 0.3 + r * 0.07 + col * 0.02;
        c.rect(tx + col * step, baseY - (r + 1) * step + 3, block, block, fill, {
          rx: 2,
          cls: c.pop(delay, { from: 'translateY(-90px)', dur: 0.5, ease: 'cubic-bezier(.3,1.25,.6,1)' }),
        });
      }
    }
    const towerDone = 0.4 + ti * 0.3 + rows * 0.07 + 0.3;
    const cx = tx + (4 * block + 9) / 2;
    c.text(cx, baseY - rows * step - 10, value.toLocaleString('en-US'), {
      size: 22,
      weight: 700,
      anchor: 'middle',
      cls: c.pop(towerDone, { from: 'translateY(10px) scale(.6)' }),
    });
    c.text(cx, baseY + 30, label, { size: 16, fill: t.muted, anchor: 'middle', cls: c.pop(0.3 + ti * 0.1, { from: 'translateY(6px)' }) });
  });
  for (let x = 30; x < HALF - 30; x += 6) c.rect(x, baseY + 6, 4, 2, t.border, { cls: c.pop(0.2 + (x / HALF) * 0.4, { from: 'scale(0)' }) });
  c.text(30, 360, 'all-time public totals', { size: 15, fill: t.muted, cls: c.pop(0.5, { from: 'none' }) });
  return c;
}

async function languages(t) {
  const c = new Card({ width: HALF, height: 380, theme: t, sample: data.sample, title: '' });
  const total = data.languages.reduce((s, l) => s + l.size, 0) || 1;
  const top = data.languages.slice(0, 5).map((l) => ({ name: l.name, share: l.size / total }));
  const rest = 1 - top.reduce((s, l) => s + l.share, 0);
  if (rest > 0.0005) top.push({ name: 'Other', share: rest });
  const order = [6, 5, 4, 3, 2];
  top.forEach((l, i) => {
    l.fill = l.name === 'Other' ? t.shades[0] : t.shades[order[i]];
    l.exact = l.share * 100;
    l.squares = Math.floor(l.exact);
  });
  let left = 100 - top.reduce((s, l) => s + l.squares, 0);
  [...top].sort((a, b) => (b.exact % 1) - (a.exact % 1)).forEach((l) => {
    if (left > 0) {
      l.squares++;
      left--;
    }
  });
  const pct = (l) => (l.exact < 1 ? '<1%' : `${l.exact.toFixed(1)}%`);
  c.title = `Languages by bytes${data.sample ? ' (sample data)' : ''}: ${top.map((l) => `${l.name} ${pct(l)}`).join(', ')}`;
  c.heading(30, 50, 'languages', 'by bytes');

  const cell = 24;
  const gx = 30;
  const gy = 80;
  const fills = top.flatMap((l) => Array(l.squares).fill(l.fill));
  for (let i = 0; i < 100; i++) {
    const x = gx + (i % 10) * cell;
    const y = gy + Math.floor(i / 10) * cell;
    c.rect(x, y, 20, 20, t.sq[0], { rx: 3, cls: c.pop(0.1 + ((i % 10) + Math.floor(i / 10)) * 0.025, { dur: 0.3 }) });
    if (fills[i]) c.rect(x, y, 20, 20, fills[i], { rx: 3, cls: c.pop(0.7 + i * 0.022, { dur: 0.3, from: 'scale(.3)' }) });
  }
  top.forEach((l, i) => {
    const y = 104 + i * 36;
    const d = 0.6 + i * 0.12;
    c.rect(300, y - 13, 14, 14, l.fill, { rx: 2, cls: c.pop(d) });
    c.text(326, y, l.name, { size: 17, cls: c.pop(d + 0.05, { from: 'translateX(-8px)' }) });
    c.text(HALF - 30, y, pct(l), { size: 17, fill: t.muted, anchor: 'end', cls: c.pop(d + 0.1, { from: 'translateX(8px)' }) });
  });
  const note = data.sample ? 'sample languages' : `across ${data.languageRepoCount} public repos, forks excluded`;
  c.text(30, 360, `1 square = 1% · ${note}`, { size: 15, fill: t.muted, cls: c.pop(0.5, { from: 'none' }) });
  return c;
}

async function streak(t) {
  const weeks = data.calendar.weeks;
  const visible = weeks.flat();
  const all = streaks(data.days);
  const inYear = streaks(visible);
  const first = visible[0].date;
  const last = visible.at(-1).date;
  let hl = all.longest;
  let caption = `best streak in this graph (${hl.length} day${hl.length === 1 ? '' : 's'})`;
  if (!hl.start || hl.end < first || hl.start > last) {
    hl = inYear.longest;
    caption = `best streak in this graph (${hl.length} day${hl.length === 1 ? '' : 's'})`;
  }
  const c = new Card({
    width: FULL,
    height: 300,
    theme: t,
    sample: data.sample,
    title:
      `Contribution graph for the last year${data.sample ? ' (sample data)' : ''}: ${data.calendar.total} contributions. ` +
      `Total ${data.totals.contributions}; current streak ${all.current.length} day${all.current.length === 1 ? '' : 's'}; longest streak ${all.longest.length} day${all.longest.length === 1 ? '' : 's'} (${fmtRange(all.longest.start, all.longest.end)}).`,
  });
  c.heading(40, 50, 'contributions', `${data.calendar.total.toLocaleString('en-US')} in the last year`);

  const cell = 15;
  const gx = 76;
  const gy = 92;
  ['Mon', 'Wed', 'Fri'].forEach((d, i) => c.text(40, gy + (i * 2 + 1) * cell + 10, d, { size: 14, fill: t.muted, cls: c.pop(0.2, { from: 'none' }) }));
  let lastMonth = null;
  const highlight = [];
  weeks.forEach((week, wi) => {
    const m = monthName(week[0].date);
    if (m !== lastMonth && wi < weeks.length - 2) {
      if (lastMonth !== null || new Date(`${week[0].date}T00:00:00Z`).getUTCDate() <= 7)
        c.text(gx + wi * cell, gy - 9, m, { size: 14, fill: t.muted, cls: c.pop(0.1 + wi * 0.02, { from: 'none' }) });
      lastMonth = m;
    }
    week.forEach((d) => {
      const row = new Date(`${d.date}T00:00:00Z`).getUTCDay();
      const x = gx + wi * cell;
      const y = gy + row * cell;
      c.rect(x, y, 12, 12, t.sq[d.level], { rx: 2.5, cls: c.pop(0.15 + wi * 0.028 + row * 0.02, { dur: 0.35 }) });
      if (hl.start && d.date >= hl.start && d.date <= hl.end) highlight.push([x, y]);
    });
  });
  const stepT = Math.min(0.15, 2.2 / Math.max(1, highlight.length));
  highlight.forEach(([x, y], k) =>
    c.rect(x - 1, y - 1, 14, 14, t.sq[4], { rx: 3, stroke: t.text, sw: 1.2, cls: c.pop(1.9 + k * stepT, { dur: 0.3, from: 'scale(.3)' }) }),
  );

  const ly = gy + 7 * cell + 30;
  c.rect(gx, ly - 11, 12, 12, t.sq[4], { rx: 2.5, stroke: t.text, sw: 1.2, cls: c.pop(1.8) });
  c.text(gx + 20, ly, `${caption}: ${fmtRange(hl.start, hl.end)}`, { size: 15, fill: t.muted, cls: c.pop(1.8, { from: 'none' }) });
  const legendRight = gx + weeks.length * cell - 3;
  const lx = legendRight - 5 * cell - textWidth('More', 14) - 6;
  c.text(lx - 6, ly, 'Less', { size: 14, fill: t.muted, anchor: 'end', cls: c.pop(1.6, { from: 'none' }) });
  t.sq.forEach((fill, i) => c.rect(lx + i * cell, ly - 11, 12, 12, fill, { rx: 2.5, cls: c.pop(1.6 + i * 0.05) }));
  c.text(lx + 5 * cell + 3, ly, 'More', { size: 14, fill: t.muted, cls: c.pop(1.6, { from: 'none' }) });

  const px = gx + weeks.length * cell + 36;
  for (let y = 48; y < 272; y += 8) c.rect(px - 18, y, 3, 3, t.border, { cls: c.pop(0.3 + (y - 48) * 0.004, { from: 'scale(0)' }) });
  const since = data.createdAt ? `since ${fmtDate(data.createdAt.slice(0, 10))}` : 'sample period';
  const blocks = [
    ['Total contributions', data.totals.contributions.toLocaleString('en-US'), since],
    ['Current streak', `${all.current.length} day${all.current.length === 1 ? '' : 's'}`, fmtRange(all.current.start, all.current.end)],
    ['Longest streak', `${all.longest.length} day${all.longest.length === 1 ? '' : 's'}`, fmtRange(all.longest.start, all.longest.end)],
  ];
  blocks.forEach(([label, value, sub], i) => {
    const y = 64 + i * 80;
    const d = 0.6 + i * 0.3;
    c.text(px, y, label, { size: 16, fill: t.muted, cls: c.pop(d, { from: 'translateX(-8px)' }) });
    c.text(px, y + 30, value, { size: 26, weight: 700, cls: c.pop(d + 0.1, { from: 'translateY(8px) scale(.8)' }) });
    c.text(px, y + 52, sub, { size: 15, fill: t.muted, cls: c.pop(d + 0.2, { from: 'translateX(-8px)' }) });
  });
  return c;
}

async function projectsHeading(t) {
  const c = new Card({ width: FULL, height: 78, theme: t, title: `Projects: ${config.projects.map((p) => p.name).join(', ')}` });
  c.heading(40, 48, 'projects', `${config.projects.length} repositories`);
  config.projects.forEach((p, i) => {
    for (let k = 0; k < 9; k++) {
      const x = FULL - 40 - (config.projects.length - i) * 52 + (k % 3) * 13;
      const y = 20 + Math.floor(k / 3) * 13;
      c.rect(x, y, 11, 11, t.shades[2 + ((i + k) % 5)], { rx: 2, cls: c.pop(0.3 + i * 0.2 + k * 0.04) });
    }
  });
  return c;
}

async function project(t, p, index) {
  const repo = data.repos?.find((r) => r.name === p.name);
  const stars = repo?.stars ?? 0;
  const tags = p.tags.filter((tag) => tag.toLowerCase() !== p.language.toLowerCase());
  const title = `${p.name}: ${p.description} Language: ${p.language}. Tags: ${tags.join(', ')}.${stars ? ` ${stars} star${stars === 1 ? '' : 's'}.` : ''}`;
  const c = new Card({ width: HALF, height: 184, theme: t, title });
  const book = ['11110', '10010', '10010', '10010', '11110', '01000'];
  book.forEach((rowBits, r) =>
    [...rowBits].forEach((b, col) => b === '1' && c.rect(30 + col * 4, 32 + r * 4, 3.4, 3.4, t.sq[3], { cls: c.pop(0.1 + (r + col) * 0.04) })),
  );
  const nameSize = Math.min(20, Math.floor((HALF - 90) / (p.name.length * 0.6)));
  c.text(60, 52, p.name, { size: nameSize, weight: 700, cls: c.pop(0.35, { from: 'translateX(-8px)' }) });
  wrap(p.description, Math.floor((HALF - 60) / 9.6))
    .slice(0, 3)
    .forEach((line, i) => c.text(30, 88 + i * 24, line, { size: 16, fill: t.muted, cls: c.pop(0.5 + i * 0.08, { from: 'translateY(6px)' }) }));

  const by = 152;
  c.rect(30, by - 11, 12, 12, t.sq[3], { rx: 2, cls: c.pop(0.8) });
  c.text(50, by, p.language, { size: 16, cls: c.pop(0.85, { from: 'none' }) });
  let x = 50 + textWidth(p.language, 16) + 20;
  tags.forEach((tag, i) => {
    const w = textWidth(tag, 14) + 18;
    const cls = c.pop(0.95 + i * 0.1);
    c.add(`<g class="${cls}">`);
    c.rect(x, by - 16, w, 24, t.sq[0], { rx: 4, stroke: t.border });
    c.text(x + w / 2, by, tag, { size: 14, fill: t.muted, anchor: 'middle' });
    c.add('</g>');
    x += w + 8;
  });
  if (stars) {
    c.text(HALF - 30, by, `${stars} star${stars === 1 ? '' : 's'}`, { size: 14, fill: t.muted, anchor: 'end', cls: c.pop(1.05, { from: 'none' }) });
  }
  const rand = seeded(p.name);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5; col++) {
      const fill = t.shades[1 + Math.floor(rand() * 6)];
      c.rect(HALF - 30 - (5 - col) * 12, 22 + row * 12, 9, 9, fill, { rx: 1.6, cls: c.pop(0.2 + index * 0.08 + (row + col) * 0.04) });
    }
  }
  return c;
}

async function link(t, l) {
  const c = new Card({ width: 260, height: 84, theme: t, title: `${l.label}: ${l.handle}` });
  const tile = c.pop(0.2);
  c.add(`<g class="${tile}">`);
  c.rect(14, 16, 48, 52, t.sq[0], { rx: 8, stroke: t.border });
  c.add(logo(l, 24, 28, 28, t.text));
  c.add('</g>');
  [t.sq[2], t.sq[3], t.sq[4]].forEach((fill, i) => c.rect(236 - i * 9, 14, 6, 6, fill, { rx: 1.2, cls: c.pop(0.8 + i * 0.1) }));
  const handleSize = 14;
  const handleMax = 260 - 72 - 10;
  const handleLines =
    textWidth(l.handle, handleSize) <= handleMax
      ? [l.handle]
      : [l.handle.slice(0, Math.ceil(l.handle.length / 2)), l.handle.slice(Math.ceil(l.handle.length / 2))];
  c.text(72, handleLines.length > 1 ? 36 : 42, l.label, { size: 18, weight: 700, cls: c.pop(0.45, { from: 'translateX(-8px)' }) });
  handleLines.forEach((line, i) =>
    c.text(72, (handleLines.length > 1 ? 56 : 64) + i * 16, line, { size: handleSize, fill: t.muted, cls: c.pop(0.6, { from: 'translateX(-8px)' }) }),
  );
  return c;
}

async function footer(t) {
  const c = new Card({ width: FULL, height: 190, theme: t, title: 'git push origin main: Everything up-to-date' });
  const size = 18;
  const ch = size * 0.6;
  c.text(40, 62, '$', { size, fill: t.muted, cls: c.pop(0.2, { from: 'none' }) });
  [...'git push origin main'].forEach((char, i) => {
    if (char !== ' ') c.text(40 + (i + 2) * ch, 62, char, { size, cls: c.pop(0.4 + i * 0.05, { from: 'none', dur: 0.04 }) });
  });
  const count = 48;
  const cell = 22;
  for (let i = 0; i < count; i++) {
    const x = 40 + i * cell;
    c.rect(x, 86, 18, 18, t.sq[0], { rx: 3, cls: c.pop(1.3 + i * 0.008, { dur: 0.2 }) });
    c.rect(x, 86, 18, 18, t.shades[2 + Math.round((i / (count - 1)) * 4)], { rx: 3, cls: c.pop(1.6 + i * 0.04, { dur: 0.25, from: 'scale(.3)' }) });
  }
  c.text(40 + count * cell + 10, 101, '100%', { size: 16, weight: 700, cls: c.pop(1.6 + count * 0.04 + 0.1, { from: 'scale(.6)' }) });
  c.text(40, 150, 'Everything up-to-date', { size, fill: t.sq[4], weight: 700, cls: c.pop(3.8, { from: 'translateX(-10px)' }) });
  const blink = c.anim([[0, 'opacity:1'], [0.5, 'opacity:1'], [0.51, 'opacity:0'], [1, 'opacity:0']], { period: 1, iteration: 'infinite' });
  const cursorShow = c.pop(4.0, { from: 'none' });
  c.add(`<g class="${cursorShow}">`);
  c.rect(40 + 22 * ch + 4, 135, ch, 18, t.text, { cls: blink });
  c.add('</g>');
  c.text(FULL - 40, 150, 'rebuilt daily by GitHub Actions', { size: 15, fill: t.muted, anchor: 'end', cls: c.pop(4.0, { from: 'none' }) });
  return c;
}

// ---------------------------------------------------------------- output

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cards = [
  { file: 'header', make: header, width: '100%' },
  { file: 'about', make: about, width: '100%' },
  { file: 'stack', make: stack, width: '100%' },
  { file: 'stats', make: stats, width: '49%', row: 'stats' },
  { file: 'languages', make: languages, width: '49%', row: 'stats' },
  { file: 'streak', make: streak, width: '100%' },
  { file: 'projects', make: projectsHeading, width: '100%' },
  ...config.projects.map((p, i) => ({
    file: `project-${slug(p.name)}`,
    make: (t) => project(t, p, i),
    width: '49%',
    row: `projects-${Math.floor(i / 2)}`,
    href: p.url,
  })),
  ...config.links.map((l) => ({ file: `link-${slug(l.label)}`, make: (t) => link(t, l), width: '23%', row: 'links', href: l.url })),
  { file: 'footer', make: footer, width: '100%' },
];

const outDir = new URL('cards/', root);
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
for (const card of cards) {
  for (const mode of ['light', 'dark']) {
    const c = await card.make(makeTheme(config.colors, mode));
    card.alt = c.title;
    await writeFile(new URL(`${card.file}-${mode}.svg`, outDir), (await c.render()) + '\n');
  }
}

const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const picture = (c) => {
  const pic =
    `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${c.file}-dark.svg">` +
    `<img src="profile/cards/${c.file}-light.svg" width="${c.width}" alt="${attr(c.alt)}"></picture>`;
  return c.href ? `<a href="${c.href}">${pic}</a>` : pic;
};
const blocks = [];
for (const c of cards) {
  const prev = blocks.at(-1);
  if (c.row && prev?.row === c.row) prev.items.push(c);
  else blocks.push({ row: c.row, items: [c] });
}
const readme = [
  '<!-- Generated by profile/render.mjs from profile/config.json. Edit the config, not this file. -->',
  '',
  ...blocks.map((b) => `<p align="center">\n${b.items.map(picture).join('\n')}\n</p>\n`),
].join('\n');
await writeFile(new URL('README.md', repoRoot), readme);

console.log(`render: wrote ${cards.length * 2} cards to profile/cards/ and README.md${data.sample ? ' (sample data)' : ''}.`);
