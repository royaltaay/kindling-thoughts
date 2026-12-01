// Lets Kindling open with no connection, so the installed app behaves like an app. Your notes already live
// on the device; this keeps a copy of the page itself. Everything is network first: online you always get
// the latest version (and the copy is refreshed), offline you get the last copy. Only this site's own
// files are kept. The model routes (/api/) and anything on another site (fonts, your own key's provider)
// are left alone.
const CACHE = 'kindling-v1';
const SHELL = [
  '/', '/style.css', '/app.js', '/extract.js', '/tokens.js', '/notes.js', '/byok.js', '/vendor/editor.js',
  '/manifest.json', '/favicon.svg', '/favicon-32.png', '/icon-180.png', '/icon-192.png', '/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(async () => (await caches.match(req, { ignoreSearch: true }))
    || (req.mode === 'navigate' ? caches.match('/') : Response.error())));
});
