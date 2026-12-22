// Garde une copie de l'appli pour l'ouvrir sans réseau. Le réseau passe toujours en premier.
const C = 'agenda-2', F = ['./', 'index.html', 'config.js', 'cloud.js', 'supabase.js', 'manifest.webmanifest', 'icone-180.png', 'icone-192.png', 'icone-512.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))) });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C && x.startsWith('agenda-')).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), mine = u.origin === location.origin, font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || !(mine || font)) return;
  e.respondWith((async () => {
    const c = await caches.open(C), old = await c.match(e.request, { ignoreSearch: mine });
    if (font && old) return old;
    const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r });
    if (!old) return net;
    return Promise.race([net.catch(() => old), new Promise(r => setTimeout(() => r(old), 4000))]);
  })());
});
// Rappels reçus même quand l'appli est fermée
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json().notification || {} } catch {}
  e.waitUntil(self.registration.showNotification(n.title || 'Mon agenda', { body: n.body || '', tag: n.tag, icon: 'icone-192.png', lang: 'fr' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : clients.openWindow('./')));
});
