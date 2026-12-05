// Kindling Thoughts as a Mac app. It runs the same local server as `npm start` (server.js) and shows the
// same page in its own window. The one thing it adds is speech-to-text on the Mac itself: a bundled
// whisper.cpp server, with its model downloaded once into the app's own folder.
//
// Choices live in a plain settings file (Kindling Thoughts → Settings File…), in the same KINDLING_* terms
// as .env.example. Nothing is read from the shell, so a key in your terminal is never used by surprise.
import { app, BrowserWindow, Menu, dialog, session, shell, systemPreferences } from 'electron';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { isAbsolute, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import * as models from './models.js';

// The page's notes are kept per address (host and port), so the port never changes between launches.
const PORT = 51907, ORIGIN = `http://127.0.0.1:${PORT}`;
const HERE = fileURLToPath(new URL('.', import.meta.url));
const MODELS = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
const PINNED = { 'ggml-small.en-q5_1.bin': 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small.en-q5_1.bin' };   // the default, at a fixed revision
const RELEASES = 'https://api.github.com/repos/royaltaay/kindling-thoughts/releases/latest';
const DOWNLOAD = 'https://github.com/royaltaay/kindling-thoughts/releases/latest/download/Kindling-Thoughts-mac-arm64.dmg';
const DEFAULT_MODEL = 'ggml-small.en-q5_1.bin';   // 181 MB: accurate for English, a fraction of a second a phrase on Apple silicon
const SHA256 = { 'ggml-small.en-q5_1.bin': 'bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30' };

const SETTINGS = `# Kindling Thoughts settings. Remove the # from the lines you want, save, then quit and reopen the app.

# ===== Kindling: the model that gathers your ideas =====
# With nothing set here, choose the model in the app's Settings: one that runs on this Mac, or your own
# Anthropic or OpenRouter key. Setting a provider below overrides that choice.

# --- A local model with Ollama (https://ollama.com) ---
# KINDLING_PROVIDER=openai
# KINDLING_BASE_URL=http://localhost:11434/v1
# KINDLING_MODEL=qwen2.5:14b

# --- A local model with llama.cpp's llama-server, or LM Studio (port 1234) ---
# KINDLING_PROVIDER=openai
# KINDLING_BASE_URL=http://localhost:8080/v1
# KINDLING_MODEL=local

# --- Claude, with a key kept in this file ---
# KINDLING_PROVIDER=anthropic
# ANTHROPIC_API_KEY=sk-ant-...

# ===== Speech-to-text =====
# By default the app transcribes on this Mac with Whisper (small, English). To use another Whisper model,
# name a file from https://huggingface.co/ggerganov/whisper.cpp (it is downloaded once), or give the full
# path to a ggml model already on this Mac:
# KINDLING_WHISPER_MODEL=ggml-large-v3-turbo-q5_0.bin
# KINDLING_STT_LANGUAGE=en

# --- Or a speech-to-text service instead (OpenAI, Groq, or your own server) ---
# KINDLING_STT=openai
# KINDLING_STT_BASE_URL=https://api.groq.com/openai/v1
# KINDLING_STT_MODEL=whisper-large-v3-turbo
# KINDLING_STT_API_KEY=...
`;

let win = null, whisper = null, quitting = false, opened = false, settingsFile = '';

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('before-quit', () => { quitting = true; whisper?.kill(); models.quit(); });
  app.on('window-all-closed', () => { if (opened) app.quit(); });   // not when the download window closes before the app's own opens
  app.whenReady().then(start).catch((err) => { dialog.showErrorBox('Kindling Thoughts couldn’t start', String(err?.message || err)); app.quit(); });
}

async function start() {
  const data = app.getPath('userData');
  settingsFile = join(data, 'settings.env');
  mkdirSync(data, { recursive: true });
  if (!existsSync(settingsFile)) writeFileSync(settingsFile, SETTINGS);
  const fromFile = readSettings(settingsFile);
  models.setup({ userData: data, resources: app.isPackaged ? process.resourcesPath : join(HERE, '..', '..'), appOrigin: ORIGIN, settingsLocked: fromFile });
  menu();

  if (!(await portFree(PORT))) {
    dialog.showErrorBox('Kindling Thoughts couldn’t start', `Something else on this Mac is using port ${PORT}, which Kindling needs. Quit it and open Kindling again.`);
    return app.quit();
  }
  if ((process.env.KINDLING_STT || '').toLowerCase() !== 'openai') await localSpeech(join(data, 'models'));

  process.env.PORT = String(PORT); process.env.HOST = '127.0.0.1';
  await import('../server.js');                     // listens as it loads

  // The page may use the microphone and the clipboard; nothing else, and no other site.
  const ours = (url) => { try { return new URL(url).origin === ORIGIN; } catch { return false; } };
  const MAY = new Set(['media', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => ours(origin) && MAY.has(permission));
  session.defaultSession.setPermissionRequestHandler(async (wc, permission, done) => {
    if (!ours(wc.getURL()) || !MAY.has(permission)) return done(false);
    if (permission === 'media') return done(await systemPreferences.askForMediaAccess('microphone').catch(() => false));
    done(true);
  });

  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 380, minHeight: 560, backgroundColor: '#0e1013', show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  const outside = (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });   // links open in your browser
  win.webContents.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); outside(url); } });
  opened = true;
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  await win.loadURL(`${ORIGIN}/`);
  models.resume();                                  // load the chosen model now the window is up
  setTimeout(checkForUpdate, 4000);
}

// There is no silent updater (macOS only allows that for signed apps), so the app asks GitHub once a launch
// whether a newer release exists and offers the download. Each version is offered once.
async function checkForUpdate() {
  try {
    const r = await fetch(RELEASES, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
    const latest = String((await r.json()).tag_name || '').replace(/^mac-v/, '');
    const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
    const seen = join(app.getPath('userData'), 'update-offered');
    if (!/^\d+\.\d+\.\d+$/.test(latest) || !newer(latest, app.getVersion()) || !win) return;
    if (existsSync(seen) && readFileSync(seen, 'utf8') === latest) return;
    writeFileSync(seen, latest);
    const { response } = await dialog.showMessageBox(win, { type: 'info', buttons: ['Download', 'Later'], defaultId: 0, cancelId: 1,
      message: `Kindling Thoughts ${latest} is available`, detail: `You have ${app.getVersion()}. Download the new version, then drag it to Applications to replace this one. Your notes and models stay.` });
    if (response === 0) shell.openExternal(DOWNLOAD);
  } catch {}
}

// KEY=value lines; # starts a comment. Only what this file sets is used, never the shell's own variables.
function readSettings(file) {
  for (const k of Object.keys(process.env)) if (/^(KINDLING_|ANTHROPIC_|ACCESS_CODE$)/.test(k)) delete process.env[k];
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && /^(KINDLING_|ANTHROPIC_API_KEY$)/.test(m[1]) && m[2]) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  const set = !!process.env.KINDLING_PROVIDER;      // the file names a model: it wins over the choice in Settings
  process.env.KINDLING_PROVIDER ||= 'none';         // until a model is chosen in Settings: your own key, or the picker
  return set;
}

/* ---------- speech-to-text on this Mac ---------- */
async function localSpeech(dir) {
  const bin = join(app.isPackaged ? process.resourcesPath : join(HERE, '..', '..'), 'bin', 'whisper-server');
  if (!existsSync(bin)) return;                     // a build without it: the page falls back to typing
  const want = process.env.KINDLING_WHISPER_MODEL || DEFAULT_MODEL;
  const model = isAbsolute(want) ? want : join(dir, want.replace(/[^\w.-]/g, ''));
  try {
    if (!existsSync(model)) {
      if (isAbsolute(want)) throw new Error(`There is no speech model at ${want}.`);
      mkdirSync(dir, { recursive: true });
      await download(want, model);
    }
    const port = await freePort();
    await runWhisper(bin, model, port);
    process.env.KINDLING_STT = 'openai';
    process.env.KINDLING_STT_BASE_URL = `http://127.0.0.1:${port}/v1`;
    process.env.KINDLING_STT_LIVE = '1';            // it's on this Mac and quick: show words as they're spoken
    process.env.KINDLING_STT_FORMAT = 'wav';        // whisper.cpp reads WAV; the page converts before sending
    delete process.env.KINDLING_STT_API_KEY;
  } catch (err) {
    console.error(err);
    await dialog.showMessageBox({ type: 'warning', message: 'Speech-to-text isn’t ready', detail: `${err?.message || err}\n\nYou can still type. Kindling will try again the next time it opens.` });
  }
}

async function download(name, to) {
  const splash = new BrowserWindow({ width: 440, height: 220, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    titleBarStyle: 'hiddenInset', backgroundColor: '#0e1013', show: false, webPreferences: { sandbox: true } });
  await splash.loadFile(join(HERE, 'splash.html')); splash.show();
  let closed = false; const stop = new AbortController();
  splash.on('closed', () => { closed = true; stop.abort(); });
  const tell = (part, text) => { if (!closed) splash.webContents.executeJavaScript(`document.getElementById('fill').style.width=${JSON.stringify(`${(part * 100).toFixed(1)}%`)};document.getElementById('note').textContent=${JSON.stringify(text)}`).catch(() => {}); };
  const part = `${to}.part`, mb = (n) => Math.round(n / 1e6);
  try {
    const r = await fetch(PINNED[name] || MODELS + encodeURIComponent(name), { signal: stop.signal });
    if (!r.ok || !r.body) throw new Error(r.status === 404 ? `There is no Whisper model called ${name}.` : `The speech model couldn’t be downloaded (${r.status}).`);
    const total = +r.headers.get('content-length') || 0, hash = createHash('sha256');
    let got = 0, shown = 0;
    await pipeline(Readable.fromWeb(r.body), async function* (chunks) {
      for await (const c of chunks) {
        got += c.length; hash.update(c);
        if (Date.now() - shown > 200) { shown = Date.now(); tell(total ? got / total : 0, total ? `${mb(got)} of ${mb(total)} MB` : `${mb(got)} MB`); app.dock?.setBadge(total ? `${Math.round(got / total * 100)}%` : ''); }
        yield c;
      }
    }, createWriteStream(part));
    if (SHA256[name] && hash.digest('hex') !== SHA256[name]) throw new Error('The speech model arrived damaged.');
    renameSync(part, to);
  } catch (err) {
    rmSync(part, { force: true });
    throw closed ? new Error('The speech model download was stopped.') : /fetch failed|ENOTFOUND|network/i.test(String(err?.cause?.code || err?.message)) ? new Error('The speech model couldn’t be downloaded. Check your connection.') : err;
  } finally {
    app.dock?.setBadge(''); if (!closed) splash.destroy();
  }
}

// Start the server and wait until it answers (the model takes a moment to load). If it ever stops while
// the app is open, start it again, a few times at most.
function runWhisper(bin, model, port, tries = 0) {
  const args = ['-m', model, '--host', '127.0.0.1', '--port', String(port), '--inference-path', '/v1/audio/transcriptions'];
  if (process.env.KINDLING_STT_LANGUAGE) args.push('-l', process.env.KINDLING_STT_LANGUAGE);
  if (quitting) return Promise.reject(new Error('quitting'));
  const child = whisper = spawn(bin, args, { stdio: 'ignore' });
  let up = false;
  child.on('exit', () => { if (whisper === child) whisper = null; if (up && !quitting && tries < 3) setTimeout(() => runWhisper(bin, model, port, tries + 1).catch(() => {}), 1000); });
  return new Promise((ready, fail) => {
    const t0 = Date.now();
    child.once('error', fail);
    child.once('exit', (code) => fail(new Error(`The speech model couldn’t be loaded (${code}).`)));
    (function knock() {
      const s = net.connect(port, '127.0.0.1');
      s.once('connect', () => { s.destroy(); up = true; ready(); });
      s.once('error', () => { s.destroy(); if (Date.now() - t0 > 60_000) fail(new Error('The speech model took too long to load.')); else setTimeout(knock, 150); });
    })();
  });
}

const portFree = (port) => new Promise((yes) => {
  const s = net.createServer().once('error', () => yes(false)).once('listening', () => s.close(() => yes(true))).listen(port, '127.0.0.1');
});
const freePort = () => new Promise((got, fail) => {
  const s = net.createServer().once('error', fail).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => got(port)); });
});

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about' }, { type: 'separator' },
      { label: 'Settings File…', click: () => shell.openPath(settingsFile) },
      { label: 'Check for Updates…', click: () => { rmSync(join(app.getPath('userData'), 'update-offered'), { force: true }); checkForUpdate(); } },
      { label: 'Show Models', click: () => { const d = join(app.getPath('userData'), 'models'); mkdirSync(d, { recursive: true }); shell.openPath(d); } },
      { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
  ]));
}
