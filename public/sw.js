/* Service worker mode luring (fase 14): halaman /luring & aset statis tetap terbuka tanpa koneksi.
   Data perkara untuk luring (/api/luring/data) disimpan cache terakhir; draf disimpan di IndexedDB oleh halaman. */
const CACHE = "berkas-luring-v2";
self.addEventListener("install", () => { self.skipWaiting(); });
// Hapus cache versi lama (v1 menyimpan chunk dev tanpa hash → modul basi "reading 'call'")
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/** Hanya aset ber-hash konten (build produksi) yang aman cache-first. Chunk dev (tanpa hash) tidak pernah dicache. */
const asetTetap = (p) => p.startsWith("/_next/static/") && /[\/\-.~][0-9a-f]{8,}\.(js|css|woff2?|ttf|png|jpe?g|svg|webp|ico)$/i.test(p);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (asetTetap(url.pathname)) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  } else if (url.pathname === "/luring" || url.pathname === "/api/luring/data") {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok && !r.redirected) caches.open(CACHE).then((c) => c.put(e.request, r.clone())); return r; }).catch(() => caches.match(e.request).then((r) => r || new Response("Luring: halaman belum pernah dibuka saat online", { status: 503 }))));
  }
});
