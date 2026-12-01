/**
 * Service Worker — Development & Testing Bypass (Self-Purging)
 * Unregisters any active service worker and clears CacheStorage
 * so tests and development always load fresh code.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(keys.map((key) => caches.delete(key)));
    }).then(() => {
      return self.registration.unregister();
    }).then(() => {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', (event) => {
  // Always fetch directly from network without caching
  event.respondWith(fetch(event.request));
});
