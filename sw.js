// Service worker: caches the app shell so it opens offline. Data sync is handled by Firestore's own offline cache.
const CACHE = "famlist-v38-smaller-qty-buttons";
const SHELL = ["./", "index.html", "firebase-config.js", "manifest.webmanifest", "pilot.html", "pilot.js", "household-client.js", "voice-split.js", "duplicate-merge.js", "reset.html"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // Only handle our own files: network first so updates arrive, cache as fallback.
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request, {cache: e.request.mode === "navigate" ? "reload" : "default"}).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(m => m || caches.match("index.html"))));
  } else if (u.hostname === "www.gstatic.com") {
    // Firebase SDK files: cache first so the app starts offline.
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })));
  }
});
