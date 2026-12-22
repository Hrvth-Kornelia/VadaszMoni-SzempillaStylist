/* LUXÓRIA – SERVICE WORKER */
const CACHE = 'app-cache-v23';
const CACHE_PREFIX = 'app-cache-';
const ASSETS = ['./manifest.json', './192favicon.jfif', './icon.512.jfif', './fo-profil-photo-moni.jfif'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(ASSETS.map(async asset => {
      const url = new URL(asset, self.registration.scope);
      const response = await fetch(url, { cache: 'no-store' });
      if (response.ok) await cache.put(url, response);
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
    console.log('Luxória: új service worker aktiválva:', CACHE);
  })());
});
function mustBeFresh(request) {
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  const path = url.pathname.toLowerCase();
  return request.mode === 'navigate' || request.destination === 'script' || request.destination === 'style' || /\.(html|js|css)$/.test(path);
}
async function fetchFresh(request) {
  try { return await fetch(request, { cache: 'no-store' }); }
  catch (error) {
    console.warn('Luxória: nem sikerült friss fájlt letölteni.', request.url);
    return new Response('A Luxória oldal jelenleg nem érhető el. Ellenőrizd az internetkapcsolatodat, majd próbáld újra.', {
      status: 503, statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }
}
async function fetchImage(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    console.warn('Luxória: kép nem tölthető le.', request.url);
    return Response.error();
  }
}
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (mustBeFresh(request)) event.respondWith(fetchFresh(request));
  else if (request.destination === 'image') event.respondWith(fetchImage(request));
});
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js');
firebase.initializeApp({
  apiKey: 'AIzaSyCsVHd8SfN0YzU3qB8dbOMQrdWBkZpLkjw',
  authDomain: 'vadasz-monika-szempillastylist.firebaseapp.com',
  projectId: 'vadasz-monika-szempillastylist',
  storageBucket: 'vadasz-monika-szempillastylist.firebasestorage.app',
  messagingSenderId: '107835480232',
  appId: '1:107835480232:web:15ed130fd4c696d3b9ca9d',
  measurementId: 'G-YYHW07BS7L'
});
const messaging = firebase.messaging();
messaging.onBackgroundMessage(payload => {
  console.log('Luxória: háttérben érkező üzenet.', payload);
  if (!payload.notification && payload.data) {
    const title = payload.data.title || 'Luxória Beauty Art';
    const options = {
      body: payload.data.body || '',
      icon: './icon.192.jfif', // VÁLTOZATLAN
      badge: './192favicon.jfif', // VÁLTOZATLAN
      data: { url: payload.data.url || self.registration.scope }
    };
    return self.registration.showNotification(title, options);
  }
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const data = event.notification.data || {};
  const requestedUrl = data.url || data.FCM_MSG?.data?.url || data.FCM_MSG?.fcmOptions?.link || self.registration.scope;
  let targetUrl = self.registration.scope;
  try {
    const candidate = new URL(requestedUrl, self.registration.scope);
    const scope = new URL(self.registration.scope);
    if (candidate.origin === scope.origin && candidate.pathname.startsWith(scope.pathname)) targetUrl = candidate.href;
  } catch (e) { console.warn('Luxória: érvénytelen értesítési URL.', e); }
  event.waitUntil((async () => {
    const target = new URL(targetUrl);
    const list = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = list.find(client => {
      try {
        const url = new URL(client.url);
        return url.origin === target.origin && url.pathname === target.pathname;
      } catch { return false; }
    });
    if (existing) {
      try {
        await existing.focus();
        existing.postMessage({ type: 'LUXORIA_CHECK_REMINDER' });
        return;
      } catch (e) { console.warn('Luxória: meglévő oldal nem aktiválható.', e); }
    }
    target.searchParams.set('luxoriaReminder', '1');
    if (clients.openWindow) return clients.openWindow(target.href);
  })());
});