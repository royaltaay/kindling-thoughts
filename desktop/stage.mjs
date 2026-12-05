// Gathers what the Mac app runs into desktop/stage: the page, the local server and its two packages (the
// same files `npm start` serves), plus the app shell in desktop/app. electron-builder packs that folder.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const HERE = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(HERE, '..'), OUT = join(HERE, 'stage');
const WEB = ['index.html', 'app.js', 'style.css', 'byok.js', 'extract.js', 'notes.js', 'tokens.js', 'sw.js', 'manifest.json',
  'favicon.svg', 'favicon-32.png', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png',
  'server.js', 'vercel.json', 'LICENSE', 'vendor', 'api', 'lib'];

const root = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')), me = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));
const pkg = { name: 'kindling-thoughts', productName: me.productName, version: me.version, description: me.description, author: me.author,
  license: me.license, private: true, type: 'module', main: 'desktop/main.js', dependencies: root.dependencies };
const lock = JSON.stringify(pkg.dependencies);
const keep = existsSync(join(OUT, 'node_modules')) && existsSync(join(OUT, '.deps')) && readFileSync(join(OUT, '.deps'), 'utf8') === lock;

if (keep) cpSync(join(OUT, 'node_modules'), join(HERE, '.cache', 'node_modules'), { recursive: true });
rmSync(OUT, { recursive: true, force: true }); mkdirSync(join(OUT, 'desktop'), { recursive: true });
for (const f of WEB) cpSync(join(ROOT, f), join(OUT, f), { recursive: true });
cpSync(join(HERE, 'app'), join(OUT, 'desktop'), { recursive: true });
writeFileSync(join(OUT, 'package.json'), JSON.stringify(pkg, null, 2));
if (keep) { cpSync(join(HERE, '.cache', 'node_modules'), join(OUT, 'node_modules'), { recursive: true }); rmSync(join(HERE, '.cache', 'node_modules'), { recursive: true, force: true }); }
else execSync('npm install --omit=dev --no-audit --no-fund --no-package-lock', { cwd: OUT, stdio: 'inherit' });
writeFileSync(join(OUT, '.deps'), lock);
if (!existsSync(join(HERE, 'bin', 'whisper-server'))) console.warn('No desktop/bin/whisper-server yet: run `npm run whisper` first, or the app has no speech-to-text.');
console.log('Staged', OUT);
