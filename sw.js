// Bump CACHE whenever any app file changes, so phones drop the old copy.
// vendor/tesseract/* (~7 MB) is not precached. It goes in its own cache the first time an import runs,
// and survives app updates. Change VENDOR only when those files change.
const CACHE = 'range-notes-v11';
// One cache per vendored library; the name changes only when that library's files change.
const VENDOR = { tesseract: 'rn-vendor-tesseract-5.1.1', mediapipe: 'rn-vendor-mediapipe-1.2.3' };
const VENDOR_NAMES = Object.values(VENDOR);
const FILES = ['./', 'index.html', 'import.js', 'swing.js', 'app.js', 'style.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'fonts/barlow-400.woff2', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/barlow-semicondensed-600.woff2', 'fonts/barlow-semicondensed-700.woff2'];
// At the range a weak signal can leave a request hanging. Give the network this long, then use the cache.
const NET_TIMEOUT_MS = 3000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => (k.startsWith('range-notes-') && k !== CACHE) || (k.startsWith('rn-vendor-') && !VENDOR_NAMES.includes(k))).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function fromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
}

// Network first so updates show up; cache when offline or slow.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Big, versioned third-party files: cache first.
  const vm = new URL(req.url).pathname.match(/\/vendor\/([a-z]+)\//);
  if (vm && VENDOR[vm[1]]) {
    e.respondWith(caches.open(VENDOR[vm[1]]).then(c => c.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
  e.respondWith(new Promise(resolve => {
    let done = false;
    const finish = r => { if (!done && r) { done = true; resolve(r); } };
    const timer = setTimeout(() => fromCache(req).then(finish), NET_TIMEOUT_MS);
    // Fetch by URL: passing options with a navigation Request throws in Safari/Chrome.
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      clearTimeout(timer);
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      finish(res);
    }).catch(() => {
      clearTimeout(timer);
      fromCache(req).then(r => { if (r) finish(r); else if (!done) { done = true; resolve(Response.error()); } });
    });
  }));
});
