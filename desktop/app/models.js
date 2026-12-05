// The model that gathers ideas, chosen in the app's Settings. Three kinds:
//   builtin  a model the app downloads once and runs itself (llama.cpp's server, bundled)
//   server   a model already running on this Mac (Ollama, LM Studio, llama.cpp), found by asking their usual ports
//   none     no model here: the page uses your own key, or its built-in picker
// The page talks to this through /api/app/model (server.js hands /api/app/ to globalThis.kindlingApp). The
// choice is kept in model.json beside the notes; a provider set in the settings file overrides it.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// Pinned to a revision, so a re-upload upstream can't break the check. Sizes in bytes; ram is the least
// memory a Mac should have to run it beside everything else.
const BUILTIN = [
  { id: 'gemma-4-e4b', name: 'Gemma 4', file: 'gemma-4-E4B-it-Q4_K_M.gguf', size: 4977171584, ram: 16,
    url: 'https://huggingface.co/unsloth/gemma-4-E4B-it-GGUF/resolve/bfc15c382204943c3a8fff0c750b94ae2364d7a3/gemma-4-E4B-it-Q4_K_M.gguf',
    sha256: '85a896a047553e842f25297ee5b031d64ff30147d9c4af17b1e4b394cd1fab87' },
  { id: 'gemma-4-e2b', name: 'Gemma 4 small', file: 'gemma-4-E2B-it-Q4_K_M.gguf', size: 3106738272, ram: 8,
    url: 'https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/0314792d7f1f7e229411f620751375812bb9faf2/gemma-4-E2B-it-Q4_K_M.gguf',
    sha256: '740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8' },
];
const LOCAL = [['Ollama', 11434], ['LM Studio', 1234], ['llama.cpp', 8080]];
const GB = 1e9, RAM = os.totalmem() / 2 ** 30;

let dir = '', bin = '', file = '', origin = '', locked = false;
let choice = { use: '' };                             // '' | 'builtin:<id>' | 'server:<base>|<model>'
let ready = false, starting = false, problem = '', llama = null, quitting = false;
let download = null;                                  // { id, got, total, stop }

const builtin = (id) => BUILTIN.find((m) => m.id === id);
const pathOf = (m) => join(dir, m.file);
const have = (m) => existsSync(pathOf(m));
const partOf = (m) => { try { return statSync(`${pathOf(m)}.part`).size; } catch { return 0; } };
const save = () => { try { writeFileSync(file, JSON.stringify(choice)); } catch {} };

export function setup({ userData, resources, appOrigin, settingsLocked }) {
  dir = join(userData, 'models'); bin = join(resources, 'bin', 'llama-server'); file = join(userData, 'model.json');
  origin = appOrigin; locked = settingsLocked;
  mkdirSync(dir, { recursive: true });
  try { choice = JSON.parse(readFileSync(file, 'utf8')); } catch {}
  if (typeof choice?.use !== 'string') choice = { use: '' };
  globalThis.kindlingApp = route;
}
// Once the window is open: bring back whatever was chosen last time (a download left half done carries on).
export function resume() { if (!locked && choice.use) use(choice.use).catch(() => {}); }
export function quit() { quitting = true; download?.stop.abort(); llama?.kill(); }

/* ---------- applying a choice ---------- */
function point(provider, base = '', model = '') {
  process.env.KINDLING_PROVIDER = provider;
  if (base) process.env.KINDLING_BASE_URL = base; else delete process.env.KINDLING_BASE_URL;
  if (model) process.env.KINDLING_MODEL = model; else delete process.env.KINDLING_MODEL;
  delete process.env.KINDLING_API_KEY;
}
async function use(value) {
  if (locked) return;
  const [kind, rest = ''] = [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)];
  if (value && kind !== 'builtin' && kind !== 'server') throw new Error('unknown choice');
  if (download && value !== `builtin:${download.id}`) download.stop.abort();   // choosing something else stops a download (it can be picked up later)
  choice = { use: value }; save();
  ready = false; problem = ''; point('none'); stopLlama();
  if (!value) return;
  if (kind === 'server') {
    const [base, model] = rest.split('|');
    if (!loopback(base) || !model) throw new Error('only a model on this Mac');
    point('openai', base, model); ready = true; return;
  }
  const m = builtin(rest);
  if (!m || !existsSync(bin)) throw new Error('no such model');
  if (!have(m)) { if (!download) fetchModel(m).then(() => choice.use === value && use(value), () => {}); return; }
  starting = true;
  try {
    const port = await freePort();
    await runLlama(pathOf(m), port);
    if (choice.use !== value) return;                 // changed while it loaded
    point('openai', `http://127.0.0.1:${port}/v1`, 'local'); ready = true;
  } catch (err) { if (choice.use === value) problem = String(err?.message || err); }
  finally { starting = false; }
}
const loopback = (base) => { try { const u = new URL(base); return u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname); } catch { return false; } };

/* ---------- the bundled model server ---------- */
function stopLlama() { const p = llama; llama = null; p?.kill(); }
function runLlama(model, port) {
  // one request at a time, no thinking out loud (ideas only need the answer), no chat page
  const child = llama = spawn(bin, ['-m', model, '--host', '127.0.0.1', '--port', String(port), '-c', '8192', '-ngl', '99', '-np', '1', '--reasoning', 'off', '--no-webui'], { stdio: 'ignore' });
  let up = false;
  child.on('exit', () => {
    if (llama !== child) return;                      // replaced or stopped on purpose
    llama = null; ready = false;
    if (up && !quitting) { point('none'); problem = 'The model stopped. Choose it again to restart it.'; }
  });
  return new Promise((ok, fail) => {
    const t0 = Date.now();
    child.once('error', fail);
    child.once('exit', (code) => { if (!up) fail(new Error(`The model couldn’t be loaded (${code}). This Mac may not have enough free memory.`)); });
    (async function knock() {
      if (llama !== child) return fail(new Error('stopped'));
      try { if ((await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1500) })).ok) { up = true; return ok(); } } catch {}
      if (Date.now() - t0 > 180_000) { child.kill(); return fail(new Error('The model took too long to load.')); }
      setTimeout(knock, 300);
    })();
  });
}
const freePort = () => new Promise((got, fail) => {
  const s = net.createServer().once('error', fail).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => got(port)); });
});

/* ---------- downloading, in the background, picked up where it left off ---------- */
async function fetchModel(m) {
  const part = `${pathOf(m)}.part`, stop = new AbortController();
  let from = partOf(m);
  if (from > m.size) from = 0;
  download = { id: m.id, got: from, total: m.size, stop };
  problem = '';
  try {
    if (from < m.size) {
      const free = statfsSync(dir); if (free.bavail * free.bsize < m.size - from + 2 * GB) throw new Error('There isn’t enough free space on this Mac for the model.');
      const r = await fetch(m.url, { signal: stop.signal, headers: from ? { range: `bytes=${from}-` } : {} });
      if (from && r.status !== 206) from = download.got = 0;      // the server started over
      if (!r.ok || !r.body) throw new Error(`The model couldn’t be downloaded (${r.status}).`);
      await pipeline(Readable.fromWeb(r.body), async function* (chunks) { for await (const c of chunks) { download.got += c.length; yield c; } },
        createWriteStream(part, { flags: from ? 'a' : 'w' }));
    }
    const hash = createHash('sha256');
    await pipeline(createReadStream(part), hash);
    if (hash.digest('hex') !== m.sha256) { rmSync(part, { force: true }); throw new Error('The model arrived damaged. Try the download again.'); }
    renameSync(part, pathOf(m));
  } catch (err) {
    if (!stop.signal.aborted) problem = /fetch failed|ENOTFOUND|ECONNRESET|terminated|network/i.test(String(err?.cause?.code || err?.message)) ? 'The download stopped. Check your connection, then choose Download to carry on.' : String(err?.message || err);
    throw err;
  } finally { download = null; }
}

/* ---------- what's running on this Mac already ---------- */
async function found() {
  const lists = await Promise.all(LOCAL.map(async ([name, port]) => {
    const base = `http://127.0.0.1:${port}/v1`;
    try {
      const r = await fetch(`${base}/models`, { signal: AbortSignal.timeout(500) });
      const ids = ((await r.json()).data || []).map((x) => String(x.id)).filter((id) => id && !/embed|whisper|rerank/i.test(id)).slice(0, 30);
      return ids.map((id) => ({ value: `server:${base}|${id}`, label: `${name} · ${id.split('/').pop().replace(/\.gguf$/i, '')}`, kind: 'server', state: 'ready' }));
    } catch { return []; }
  }));
  return lists.flat();
}

async function describe() {
  const best = BUILTIN.find((m) => RAM >= m.ram - 0.5) || BUILTIN[BUILTIN.length - 1];
  const options = existsSync(bin) ? BUILTIN.filter((m) => RAM >= m.ram - 0.5 || have(m)).map((m) => ({
    value: `builtin:${m.id}`, label: m.name, kind: 'builtin', size: m.size, recommended: m === best,
    state: have(m) ? 'ready' : download?.id === m.id ? 'downloading' : partOf(m) ? 'partial' : 'absent',
  })) : [];
  options.push(...await found());
  if (choice.use.startsWith('server:') && !options.some((o) => o.value === choice.use)) {
    options.push({ value: choice.use, label: `${choice.use.split('|')[1]} (not running)`, kind: 'server', state: 'gone' });
  }
  // a model in someone else's server is ready only while that server answers
  const live = !choice.use.startsWith('server:') || options.some((o) => o.value === choice.use && o.state === 'ready');
  return { locked, use: choice.use, ready: ready && live, starting, problem, options,
    download: download ? { value: `builtin:${download.id}`, got: download.got, total: download.total } : null };
}

/* ---------- the route: only this app's own page may ask ---------- */
async function route(req, res, url) {
  const json = (code, data) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
  const from = req.headers.origin;
  if (url.pathname !== '/api/app/model') return json(404, { error: 'not found' });
  if (from ? from !== origin : req.headers['sec-fetch-site'] !== 'same-origin') return json(403, { error: 'forbidden' });
  if (req.method === 'GET') return json(200, await describe());
  if (req.method !== 'POST' || !from) return json(405, { error: 'GET or POST' });
  let body = '';
  for await (const c of req) { body += c; if (body.length > 4000) return json(413, { error: 'too long' }); }
  let ask; try { ask = JSON.parse(body || '{}'); } catch { return json(400, { error: 'bad json' }); }
  if (locked) return json(409, { error: 'locked' });
  try {
    if (ask.cancel) download?.stop.abort();
    else if (typeof ask.use === 'string' && ask.use.length < 400) {
      const p = use(ask.use); p.catch((err) => { problem ||= String(err?.message || err); });
      await Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, 150))]);   // quick answers are in the reply; slow ones are polled
    } else return json(400, { error: 'use or cancel' });
  } catch (err) { return json(400, { error: String(err?.message || err) }); }
  json(200, await describe());
}
