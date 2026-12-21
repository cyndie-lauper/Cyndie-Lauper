import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import sharp from 'sharp';

const cardsDir = new URL('cards/', import.meta.url);
const pngDir = new URL('../.preview/png/', import.meta.url);
await mkdir(pngDir, { recursive: true });

const files = (await readdir(cardsDir)).filter((f) => f.endsWith('.svg')).sort();
const problems = [];
for (const file of files) {
  const svg = await readFile(new URL(file, cardsDir), 'utf8');
  const fail = (msg) => problems.push(`${file}: ${msg}`);
  if (!svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')) fail('does not start with an <svg> root');
  if (/<script|on\w+="/i.test(svg)) fail('contains JavaScript');
  if (/:hover/.test(svg)) fail('uses :hover');
  if (/(href|src)="(?!#|data:)/.test(svg) || /url\((?!#|data:)/.test(svg)) fail('references an outside file');
  if (/<(image|foreignObject|a)\b/.test(svg)) fail('contains <image>, <foreignObject> or <a>');
  if (!svg.includes('prefers-reduced-motion')) fail('missing prefers-reduced-motion');
  if (!svg.includes('data:font/woff2;base64,')) fail('missing embedded font');
  if (!/<title>[^<]+<\/title>/.test(svg)) fail('missing <title>');
  try {
    const meta = await sharp(Buffer.from(svg)).metadata();
    await sharp(Buffer.from(svg)).png().toFile(new URL(file.replace(/\.svg$/, '.png'), pngDir).pathname);
    const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/) ?? [];
    if (meta.width !== Number(w) || meta.height !== Number(h)) fail(`rendered size ${meta.width}x${meta.height} != ${w}x${h}`);
  } catch (err) {
    fail(`not a valid SVG: ${err.message}`);
  }
}

const sizes = await Promise.all(files.map(async (f) => (await stat(new URL(f, cardsDir))).size));
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(`check: ${files.length} SVGs, ${kb(sizes.reduce((a, b) => a + b, 0))} total, largest ${kb(Math.max(...sizes))}.`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('check: all cards are valid SVG and follow the README image rules.');
