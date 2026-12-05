// Lantern League is a static game, so it can be played offline after the first visit.
// Network-first keeps a local development server fresh; the cache is the fallback.
const CACHE = 'lantern-league-v6';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './src/main.js',
  './src/audio.js',
  './src/store.js',
  './src/replay.js',
  './src/version.js',
  './src/data/teams.js',
  './src/data/achievements.js',
  './src/render/effects.js',
  './src/render/figure.js',
  './src/render/stage.js',
  './src/render/textures.js',
  './src/render/world.js',
  './src/sim/awards.js',
  './src/sim/ai.js',
  './src/sim/autoplay.js',
  './src/sim/ball.js',
  './src/sim/batting.js',
  './src/sim/conditions.js',
  './src/sim/constants.js',
  './src/sim/cup.js',
  './src/sim/daily.js',
  './src/sim/delivery.js',
  './src/sim/field.js',
  './src/sim/match.js',
  './src/sim/util.js',
  './src/ui/captions.js',
  './src/ui/dom.js',
  './src/ui/hud.js',
  './src/ui/input.js',
  './src/ui/rail.js',
  './src/ui/screens.js',
  './vendor/three.module.min.js',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './assets/fonts/bungee-latin-400-normal.woff2',
  './assets/fonts/mukta-latin-400-normal.woff2',
  './assets/fonts/mukta-latin-600-normal.woff2',
  './assets/fonts/mukta-latin-700-normal.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE);
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') return caches.match('./index.html');
      return Response.error();
    }
  })());
});
