const VERSION = "obulou-v1";
const SHELL_CACHE = `${VERSION}-shell`;
const RUNTIME_CACHE = `${VERSION}-runtime`;
const SHELL_URLS = ["/", "/manifest.webmanifest", "/favicon.svg", "/pwa-192.png", "/pwa-512.png"];
const CACHEABLE_CROSS_ORIGIN = ["fonts.googleapis.com", "fonts.gstatic.com"];

async function precacheBuildAssets() {
  try {
    const res = await fetch("/asset-manifest.json", { cache: "no-store" });
    const manifest = await res.json();
    const urls = Object.values(manifest.files || {}).filter((u) => /\.(js|css)$/.test(u));
    const cache = await caches.open(RUNTIME_CACHE);
    await Promise.all(urls.map((u) => cache.add(u).catch(() => {})));
  } catch (_) {}
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(precacheBuildAssets)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirstNavigation(request) {
  try {
    const fresh = await fetch(request);
    if (fresh.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put("/", fresh.clone());
    }
    return fresh;
  } catch (_) {
    const cached = await caches.match("/");
    if (cached) return cached;
    return new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === "opaque")) cache.put(request, res.clone());
      return res;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (request.mode === "navigate") {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/api/")) return;
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  if (CACHEABLE_CROSS_ORIGIN.includes(url.hostname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
