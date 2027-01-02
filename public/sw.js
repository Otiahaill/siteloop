const CACHE = "siteloop-shell-v13";
const SHELL = ["/", "/index.html", "/brand/icon-192.png", "/brand/icon-512.png", "/brand/siteloop-mark-light.png", "/brand/siteloop-mark-dark.png", "/favicon.png"];

self.addEventListener("install", (event) => {
  // Wait for the page to activate this worker. Never skipWaiting here: a technician
  // may still have unsynced uploads queued.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING" || event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return;
  // The manifest is personalised per signed-in business; always go to the network.
  if (url.pathname === "/manifest.webmanifest") return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match("/"))),
  );
});
