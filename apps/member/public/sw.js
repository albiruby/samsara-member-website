// Service worker Samsara Membership.
// Halaman aplikasi (login, beranda, undangan) tidak pernah di-cache: datanya pribadi.
// Gambar, ikon, font: cache first. Naikkan VERSION kalau daftar precache berubah.
const VERSION = "smg-v4";
const PRECACHE = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png",
  "/assets/samsara-white.webp", "/assets/samsara-black.webp", "/assets/mark-black.webp"];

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

  // Navigasi halaman selalu ke jaringan (tidak ada salinan offline untuk halaman aplikasi).
  if (req.mode === "navigate") return;

  const isFont = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  const isStatic = url.origin === location.origin && /^\/(assets|icons)\//.test(url.pathname);
  if (isFont || isStatic) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});

// Web Push: isi sudah dibuat server tanpa data pribadi (tampil di layar kunci).
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* abaikan payload rusak */ }
  event.waitUntil(self.registration.showNotification(data.title || "Samsara Membership", {
    body: data.body || "Ada kabar baru di inbox kamu.",
    icon: "/icons/icon-192.png", badge: "/icons/icon-192.png",
    tag: data.tag, data: { url: data.url || "/notifikasi" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Hanya buka halaman di aplikasi ini; alamat luar (mis. "//host") diganti inbox.
  let url = new URL((event.notification.data && event.notification.data.url) || "/notifikasi", self.location.origin);
  if (url.origin !== self.location.origin) url = new URL("/notifikasi", self.location.origin);
  url = url.href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
    const open = wins.find((w) => w.url.startsWith(self.location.origin));
    if (open) return open.focus().then(() => open.navigate(url));
    return self.clients.openWindow(url);
  }));
});
