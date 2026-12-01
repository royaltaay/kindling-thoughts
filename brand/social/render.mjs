// Renders the icons, share image and social clips from render.html and concepts.html.
// Needs a static server at the repo root (npm start serves it on 5191) and Playwright with Google Chrome
// (Chrome's own H.264 encoder makes the MP4s): PW=/path/to/node_modules/playwright node brand/social/render.mjs
// GIFs are written by gif.py from the PNG frames this leaves in $FRAMES.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW || 'playwright');
const BASE = process.env.BASE || 'http://localhost:5191', ROOT = new URL('../../', import.meta.url).pathname;
const OUT = ROOT + 'brand/assets/social/', FRAMES = process.env.FRAMES || '/tmp/kt-frames/';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome' });
const open = async (path, w, h) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, bypassCSP: true });   // the dev server sends the app's CSP
  await page.goto(BASE + path); await page.evaluate(() => window.ready); return page;
};
const png = async (page) => Buffer.from((await page.evaluate(() => document.getElementById('c').toDataURL('image/png'))).split(',')[1], 'base64');

// stills: icons, favicon fallback, share card, square
console.log('stills');
for (const [file, w, h, extra] of [
  ['icon-512.png', 512, 512, ''], ['icon-192.png', 192, 192, ''], ['icon-180.png', 180, 180, ''],
  ['icon-maskable.png', 512, 512, '&mask=1'], ['favicon-32.png', 32, 32, ''],
]) writeFileSync(ROOT + file, await png(await open(`/brand/social/render.html?piece=icon&w=${w}&h=${h}${extra}&theme=dark`, w, h)));   // the app opens dark
writeFileSync(ROOT + 'og-image.png', await png(await open('/brand/social/render.html?piece=og&w=1200&h=630&theme=dark', 1200, 630)));
writeFileSync(OUT + 'flame-square.png', await png(await open('/brand/social/render.html?piece=square&w=1080&h=1080', 1080, 1080)));

// the concepts sheet is HTML, so it's a screenshot
{ const p = await open('/brand/social/concepts.html', 1080, 1350); await p.screenshot({ path: OUT + 'flame-concepts.png' }); }

// clips: one exact loop, played twice so a feed that doesn't loop still shows it whole
for (const [piece, theme] of ['burn', 'catch', 'hears'].flatMap((p) => [[p, ''], [p, 'dark']])) {
  const tag = piece + (theme ? '-' + theme : ''), th = theme ? '&theme=' + theme : '';
  const page = await open(`/brand/social/render.html?piece=${piece}&w=1080&h=1080${th}`, 1080, 1080);
  const mp4 = await page.evaluate(async () => {
    const { Muxer, ArrayBufferTarget } = await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/+esm');
    const fps = 30, n = Math.round(window.LOOP * fps), c = document.getElementById('c');
    const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: c.width, height: c.height }, fastStart: 'in-memory' });
    const enc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: (e) => { throw e; } });
    enc.configure({ codec: 'avc1.640028', width: c.width, height: c.height, bitrate: 8e6, framerate: fps });
    for (let i = 0; i < n * 2; i++) {
      window.frame((i % n) / fps);
      const f = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(f, { keyFrame: i % (fps * 2) === 0 }); f.close();
      if (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0));
    }
    await enc.flush(); muxer.finalize();
    return Array.from(new Uint8Array(muxer.target.buffer));
  });
  writeFileSync(OUT + `flame-${tag}.mp4`, Buffer.from(mp4)); console.log(tag, 'mp4', mp4.length);
  // GIF frames at 720px, 25fps
  const small = await open(`/brand/social/render.html?piece=${piece}&w=720&h=720${th}`, 720, 720);
  const dir = FRAMES + tag + '/'; mkdirSync(dir, { recursive: true });
  const n = await small.evaluate(() => Math.round(window.LOOP * 25));
  for (let i = 0; i < n; i++) { await small.evaluate((t) => window.frame(t), i / 25); writeFileSync(dir + String(i).padStart(4, '0') + '.png', await png(small)); }
  console.log(tag, 'done', n, 'gif frames');
}
await browser.close();
