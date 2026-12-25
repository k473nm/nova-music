const CACHE = 'nova-player-v21';
const ASSETS = [
  './',
  './index.html',
  './assets/player.css',
  './assets/nova-theme.css',
  './assets/nova-access.js',
  './assets/nova-extras.js',
  './assets/nova-library.js',
  './assets/nova-order.js',
  './assets/nova-spotify.js',
  './assets/nova-studio.js',
  './assets/nova-media.js',
  './assets/nova-sync.js',
  './assets/nova-account.js',
  './assets/player.js',
  './assets/android-library.js',
  './assets/supabase-config.js',
  './assets/supabase-client.js',
  './assets/nova-icon.svg',
  './manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // One missing file must not stop the whole install
      .then((cache) => Promise.allSettled(ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
      // Reload open pages once, so a new version shows up without a second launch
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => clients.forEach((client) => client.navigate(client.url)))
  );
});

// Network first: new versions appear at once; the cache keeps the app working offline
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./index.html')))
  );
});
