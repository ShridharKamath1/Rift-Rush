/**
 * Offline-first service worker for Rift Rush PWA.
 * Pre-caches every static asset so the game launches instantaneously and works offline.
 */
const CACHE_NAME = 'riftrush-v1.2.2';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './icons/icon-192.svg',
  './icons/icon-512.svg',
  './src/main.js',
  './src/config.js',
  './src/supabase.js',
  './src/core/EventBus.js',
  './src/core/GameEngine.js',
  './src/core/GameStateManager.js',
  './src/core/ObjectPool.js',
  './src/core/Random.js',
  './src/entities/PlayerController.js',
  './src/game/Session.js',
  './src/input/InputManager.js',
  './src/input/TouchControls.js',
  './src/managers/AchievementManager.js',
  './src/managers/AudioManager.js',
  './src/managers/DailyChallengeManager.js',
  './src/managers/LeaderboardManager.js',
  './src/managers/ProgressionManager.js',
  './src/managers/SaveManager.js',
  './src/managers/StatsModel.js',
  './src/managers/SupabaseLeaderboard.js',
  './src/render/Hud.js',
  './src/render/Renderer.js',
  './src/render/ScoreCard.js',
  './src/render/SpriteArt.js',
  './src/systems/BossManager.js',
  './src/systems/CollectibleManager.js',
  './src/systems/CollisionSystem.js',
  './src/systems/DifficultyManager.js',
  './src/systems/EnemyManager.js',
  './src/systems/ParticleSystem.js',
  './src/systems/ScoreManager.js',
  './src/ui/UIManager.js',
  './src/ui/views.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  // Never intercept or cache cross-origin API/CDN requests (e.g., Supabase, esm.sh).
  if (reqUrl.origin !== self.location.origin) return;
  event.respondWith(
    // Network-first for same-origin assets so all devices pick up updates promptly; fall back to cache offline.
    fetch(event.request)
      .then((res) => {
        if (!res || res.status !== 200 || res.type !== 'basic') return res;
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html'))),
  );
});
