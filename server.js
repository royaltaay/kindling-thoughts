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
const PRIVATE = /^(?:\.|node_modules|api|lib|src|docs|server\.js|package(?:-lock)?\.json|vercel\.json|README|CLAUDE)/;

const server = http.createServer(async (req, res) => {
  for (const { key, value } of HEADERS) res.setHeader(key, value);
  const url = new URL(req.url, 'http://local');

  if (url.pathname === '/api/extract') return api(req, res);
  if (url.pathname === '/api/transcribe') return api(req, res, transcribeHandler, false);

  let path = REWRITES.get(url.pathname) || url.pathname;
  if (path.endsWith('/')) path += 'index.html';
  const rel = normalize(decodeURIComponent(path)).replace(/^[/\\]+/, '');
  const file = join(ROOT, rel);
  if (!file.startsWith(ROOT) || PRIVATE.test(rel.split(sep)[0]) || rel.split(sep).some((p) => p.startsWith('.'))) return send(res, 404, 'Not found');
  try {
    const s = await stat(file);
    if (s.isDirectory()) return send(res, 301, '', { location: `${url.pathname}/` });
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  } catch { send(res, 404, 'Not found'); }
});

// Give the Vercel-style handler the req.body and res.status().json() it expects.
async function api(req, res, route = handler, json = true) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { if (!res.getHeader('content-type')) res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(data)); return res; };
  if (!json) { try { return await route(req, res); } catch (err) { console.error(err); if (!res.headersSent) res.status(500).json({ error: 'failed' }); return; } }   // audio: the route reads the stream itself
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 200_000) return res.status(413).json({ error: 'too_long' }); }
  try { req.body = raw ? JSON.parse(raw) : {}; } catch { return res.status(400).json({ error: 'bad json' }); }
  try { await route(req, res); } catch (err) { console.error(err); if (!res.headersSent) res.status(500).json({ error: 'failed' }); }
}

const send = (res, code, text, headers = {}) => { res.writeHead(code, { 'content-type': 'text/plain', ...headers }); res.end(text); };

server.listen(PORT, HOST, () => {
  const p = provider(), model = process.env.KINDLING_MODEL || (p === 'anthropic' ? 'claude-opus-5-5' : '(set KINDLING_MODEL)');
  const where = p === 'openai' ? ` at ${process.env.KINDLING_BASE_URL || 'http://localhost:11434/v1'}` : '';
  console.log(`Kindling Thoughts: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Model: ${p} · ${model}${where}${process.env.ACCESS_CODE ? ' · access code required' : ''}`);
  console.log(`Speech: ${sttMode() === 'server' ? `${process.env.KINDLING_STT_MODEL || 'whisper-1'} at ${process.env.KINDLING_STT_BASE_URL || 'https://api.openai.com/v1'}` : "the browser's own"}`);
});
