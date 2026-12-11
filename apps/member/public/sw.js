// Service worker Samsara Membership.
// Landing (/): network first, salinan cache jadi cadangan offline.
// Halaman aplikasi (login, beranda, undangan) tidak pernah di-cache: datanya pribadi.
// Gambar, ikon, font: cache first. Naikkan VERSION kalau daftar precache berubah.
const VERSION = "smg-v2";
const PRECACHE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png",
  "/assets/hero.webp", "/assets/samsara-white.webp", "/assets/mark-black.webp"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (req.mode === "navigate") {
    if (url.origin !== location.origin || url.pathname !== "/") return;
    event.respondWith(fetch(req)
      .then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put("/", copy)); return res; })
      .catch(() => caches.match("/")));
    return;
  }

  const isFont = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  const isStatic = url.origin === location.origin && /^\/(assets|icons)\//.test(url.pathname);
  if (isFont || isStatic) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});
