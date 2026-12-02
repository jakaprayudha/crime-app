/* Service worker mode luring (fase 14): halaman /luring & aset statis tetap terbuka tanpa koneksi.
   Data perkara untuk luring (/api/luring/data) disimpan cache terakhir; draf disimpan di IndexedDB oleh halaman. */
const CACHE = "berkas-luring-v1";
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  } else if (url.pathname === "/luring" || url.pathname === "/api/luring/data") {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok && !r.redirected) caches.open(CACHE).then((c) => c.put(e.request, r.clone())); return r; }).catch(() => caches.match(e.request).then((r) => r || new Response("Luring: halaman belum pernah dibuka saat online", { status: 503 }))));
  }
});
