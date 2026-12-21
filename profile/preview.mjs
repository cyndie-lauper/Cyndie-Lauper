import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const repoRoot = new URL('../', import.meta.url);
const port = Number(process.env.PORT ?? 4173);

/** README.md with every <picture> forced to one colour scheme, inside a GitHub-sized README box. */
async function page() {
  const readme = await readFile(new URL('README.md', repoRoot), 'utf8');
  const force = (mode) =>
    readme
      .replace(/<!--.*?-->/gs, '')
      .replace(/<source[^>]*>/g, '')
      .replace(/-light\.svg/g, `-${mode}.svg`)
      .replace(/(src|href)="profile\//g, '$1="/profile/')
      .replace(/<a href="/g, '<a target="_blank" href="');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Profile cards preview</title>
<style>
  body { margin: 0; font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f6f8fa; }
  header { padding: 16px 24px; display: flex; gap: 16px; align-items: center; }
  main { display: flex; flex-wrap: wrap; gap: 24px; padding: 0 24px 48px; justify-content: center; }
  .pane { width: 830px; box-sizing: border-box; border-radius: 6px; padding: 24px; }
  .pane h2 { margin: 0 0 16px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; }
  .light { background: #ffffff; border: 1px solid #d0d7de; color: #1f2328; }
  .dark { background: #0d1117; border: 1px solid #30363d; color: #e6edf3; }
  p { margin: 0 0 16px; text-align: center; }
  img { max-width: 100%; vertical-align: middle; }
</style>
</head>
<body>
<header>
  <strong>Profile cards</strong>
  <span>Each pane is 830px, the width of a GitHub profile README.</span>
  <button id="reload">Restart animations</button>
</header>
<main>
  <section class="pane light"><h2>Light</h2>${force('light')}</section>
  <section class="pane dark"><h2>Dark</h2>${force('dark')}</section>
</main>
<script>
  document.getElementById('reload').addEventListener('click', () => {
    for (const img of document.images) img.src = img.src.split('?')[0] + '?t=' + Date.now();
  });
</script>
</body>
</html>`;
}

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(await page());
    }
    if (/^\/profile\/cards\/[\w.-]+\.svg$/.test(path)) {
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' });
      return res.end(await readFile(new URL(`.${path}`, repoRoot)));
    }
    res.writeHead(404).end('not found');
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(port, () => console.log(`preview: http://localhost:${port}`));
