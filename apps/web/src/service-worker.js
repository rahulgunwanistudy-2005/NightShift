import { immutable, assets as staticAssets, prerendered } from '$app/manifest';
import { version } from '$app/env';

const cacheName = 'nightshift-' + version;
const absolute = ({ path }) => path.startsWith('/') ? path : '/' + path;
const routes = new Set([...prerendered.map(absolute), '/', '/demo/', '/monitor/', '/watch/', '/contact/', '/lab/', '/about/']);
const assets = new Set([...immutable.map(absolute), ...staticAssets.map(absolute), ...routes]);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([...assets])));
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('nightshift-') && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !assets.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    if (request.mode !== 'navigate') return await cache.match(url.pathname) ?? fetch(request);
    try {
      return await fetch(request);
    } catch {
      return await cache.match(url.pathname) ?? Response.error();
    }
  })());
});

function openBindings() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('nightshift-notifications', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('sessions');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function binding(id, value) {
  const database = await openBindings();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('sessions', value === undefined ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('sessions');
      const request = value === undefined ? store.get(id) : store.put(value, id);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data?.type !== 'push-binding' || !/^[0-9a-f-]{36}$/.test(data.id) ||
    !/^[A-Za-z0-9_-]{24}$/.test(data.token) || !['watch', 'contact'].includes(data.role)) return;
  event.waitUntil(binding(data.id, { token: data.token, role: data.role, api: data.api })
    .then(() => event.ports[0]?.postMessage(true), () => event.ports[0]?.postMessage(false)));
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload;
    try { payload = event.data?.json(); } catch { return; }
    if (!payload?.session_id) return;
    const actions = payload.kind === 'red'
      ? [{ action: 'ack', title: payload.synthetic ? 'Acknowledge test' : 'I’m with them' }]
      : [];
    if (!payload.synthetic) actions.push({ action: 'help', title: 'Emergency call' });
    await self.registration.showNotification(payload.title, {
      body: payload.body, data: payload, actions, icon: '/icon-192.png',
      tag: 'nightshift-' + payload.session_id + '-' + payload.kind,
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const data = event.notification.data;
    if (!data?.session_id) return;
    const saved = await binding(data.session_id).catch(() => null);
    if (event.action === 'ack' && saved?.role === 'watch') {
      try {
        const response = await fetch(saved.api + '/ack', {
          method: 'POST', headers: { Authorization: 'Bearer ' + saved.token }, signal: AbortSignal.timeout(4500),
        });
        if (response.ok) return;
      } catch {}
    }
    if (event.action === 'help' && !data.synthetic) {
      const region = data.emergency === '911' ? '911' : '112';
      await self.clients.openWindow('/about/?call=' + region + '#emergency');
      return;
    }
    if (!data.synthetic && data.location && !event.action && saved?.role === 'contact') {
      const location = new URL(data.location);
      if (location.protocol === 'https:' && location.hostname === 'maps.google.com') {
        await self.clients.openWindow(location.href);
        return;
      }
    }
    if (saved) await self.clients.openWindow('/' + saved.role + '/#' + saved.token);
    else await self.clients.openWindow(data.synthetic ? '/demo/' : '/about/#emergency');
  })());
});
