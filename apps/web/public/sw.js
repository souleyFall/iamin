/*
 * Service worker d'i-am-in : rend l'application installable et garde sa coquille (HTML, scripts,
 * styles, polices, icônes) pour qu'elle s'ouvre même sans réseau.
 *
 * Règle de sécurité : on ne met JAMAIS en cache une réponse de l'API. En développement l'API est
 * une autre origine ; en production elle est servie sous /api, sur la même origine que la page :
 * on l'exclut donc par son chemin. Seuls sont gardés les pages (navigations), /assets/ et /icons/.
 * Pas de données de tournoi, de session ni de jeton dans le cache.
 */
const CACHE = 'iamin-shell-v2';
// « /index.html » et non « / » : à la racine, un visiteur non connecté reçoit la présentation.
const SHELL = [
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // L'API (production : même origine, sous /api) et son flux en direct passent toujours au réseau.
  if (url.pathname.startsWith('/api/')) return;
  // La démo est un site à part : la garder ici remplacerait la coquille de l'application.
  if (url.pathname === '/demo' || url.pathname.startsWith('/demo/')) return;

  // Pages : le réseau d'abord (toujours la dernière version), la coquille en secours hors ligne.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.headers.has('x-iamin-vitrine')) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached ?? Response.error())),
    );
    return;
  }

  // Fichiers à empreinte (nom change à chaque version) et icônes : le cache d'abord.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
