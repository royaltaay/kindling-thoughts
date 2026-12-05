// Run Kindling on your own machine: `npm start`, then open http://localhost:5190.
// Serves the page and the one API route (api/extract.js) with the same headers and rewrites as the
// hosted version (read from vercel.json), so local and deployed behave the same. No dependencies.
// It listens on 127.0.0.1 only; set HOST=0.0.0.0 to reach it from other devices on your network.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from './api/extract.js';
import transcribeHandler from './api/transcribe.js';
import { provider } from './lib/model.js';
import { sttMode } from './lib/speech.js';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = +(process.env.PORT || 5190), HOST = process.env.HOST || '127.0.0.1';
const config = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
const HEADERS = (config.headers || []).flatMap((h) => h.headers);
const REWRITES = new Map((config.rewrites || []).map((r) => [r.source, r.destination]));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
// Only the page and its assets are served: never source folders, secrets or dotfiles.
const PRIVATE = /^(?:\.|node_modules|api|lib|src|docs|desktop|server\.js|package(?:-lock)?\.json|vercel\.json|README|CLAUDE)/i;   // any case: macOS disks ignore it
// Only answer to this machine's own names (or HOST), so another website can't reach it by pointing its
// domain at 127.0.0.1 and spend your keys (DNS rebinding).
const NAMES = new Set(['localhost', '127.0.0.1', '[::1]', HOST]);

const server = http.createServer((req, res) => handle(req, res).catch((err) => {
  console.error(err); if (!res.headersSent) send(res, 500, 'Error'); else res.end();
}));
async function handle(req, res) {
  for (const { key, value } of HEADERS) res.setHeader(key, value);
  const name = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  if (HOST !== '0.0.0.0' && !NAMES.has(name)) return send(res, 421, 'Unknown host');
  const url = new URL(req.url, 'http://local');

  if (url.pathname.startsWith('/api/app/')) return globalThis.kindlingApp ? globalThis.kindlingApp(req, res, url) : send(res, 404, 'Not found');   // the Mac app's own routes (desktop/app/models.js)
  if (url.pathname === '/api/extract') return api(req, res);
  if (url.pathname === '/api/transcribe') return api(req, res, transcribeHandler, false);

  let path = REWRITES.get(url.pathname) || url.pathname;
  if (path.endsWith('/')) path += 'index.html';
  let rel;
  try { rel = normalize(decodeURIComponent(path)).replace(/^[/\\]+/, ''); } catch { return send(res, 400, 'Bad request'); }
  const file = join(ROOT, rel);
  if (!file.startsWith(ROOT) || PRIVATE.test(rel.split(sep)[0]) || rel.split(sep).some((p) => p.startsWith('.'))) return send(res, 404, 'Not found');
  try {
    const s = await stat(file);
    if (s.isDirectory()) return send(res, 301, '', { location: `${url.pathname}/` });
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  } catch { send(res, 404, 'Not found'); }
}

// Give the Vercel-style handler the req.body and res.status().json() it expects.
async function api(req, res, route = handler, json = true) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { if (!res.getHeader('content-type')) res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(data)); return res; };
  if (!json) { try { return await route(req, res); } catch (err) { console.error(err); if (!res.headersSent) res.status(500).json({ error: 'failed' }); return; } }   // audio: the route reads the stream itself
  const chunks = []; let size = 0;   // whole bytes first, so a character split across chunks survives
  for await (const chunk of req) { size += chunk.length; if (size > 200_000) return res.status(413).json({ error: 'too_long' }); chunks.push(chunk); }
  try { req.body = size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { return res.status(400).json({ error: 'bad json' }); }
  try { await route(req, res); } catch (err) { console.error(err); if (!res.headersSent) res.status(500).json({ error: 'failed' }); }
}

const send = (res, code, text, headers = {}) => { res.writeHead(code, { 'content-type': 'text/plain', ...headers }); res.end(text); };

server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  console.error(`Port ${PORT} is already in use. Start it on another: PORT=${PORT + 1} npm start`); process.exit(1);
});
server.listen(PORT, HOST, () => {
  const p = provider(), model = process.env.KINDLING_MODEL || (p === 'anthropic' ? 'claude-opus-5-5' : '(set KINDLING_MODEL)');
  const where = p === 'openai' ? ` at ${process.env.KINDLING_BASE_URL || 'http://localhost:11434/v1'}` : '';
  // say plainly when there's no model, rather than naming one that can't answer
  const keyless = p === 'anthropic' && !process.env.KINDLING_API_KEY && !process.env.ANTHROPIC_API_KEY;
  console.log(`Kindling Thoughts: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(p === 'none' ? 'Model: none (the built-in picker gathers phrases; add a key in Settings or .env)'
    : `Model: ${p} · ${model}${where}${keyless ? ' (no key in .env: uses an `ant auth login` sign-in if you have one, else the built-in picker)' : ''}${process.env.ACCESS_CODE ? ' · access code required' : ''}`);
  console.log(`Speech: ${sttMode() === 'server' ? `${process.env.KINDLING_STT_MODEL || 'whisper-1'} at ${process.env.KINDLING_STT_BASE_URL || 'https://api.openai.com/v1'}` : "the browser's own"}`);
});
