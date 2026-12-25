// Service worker de Rito: permite instalar la web como app y abrirla sin conexión en modo simulado.
// Nunca guarda llamadas a /api (Claude siempre va a la red).
const CACHE = 'rito-v1'
const BASE = ['/', '/manifest.webmanifest', '/icons/rito-192.png', '/icons/rito-512.png', '/favicon.png']

self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const guardar = (req, res) => {
  if (res.ok) {
    const copia = res.clone()
    caches.open(CACHE).then((c) => c.put(req, copia))
  }
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  // La página: primero la red (para tener siempre la última versión), y si no hay señal, la copia guardada
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => guardar('/', r)).catch(() => caches.match('/')))
    return
  }
  // Archivos compilados (llevan hash en el nombre): primero la copia guardada
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => guardar(req, r))))
})

// Al tocar el aviso de oficina técnica se abre (o se trae al frente) la web
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
      const w = ws.find((x) => new URL(x.url).origin === self.location.origin)
      if (!w) return self.clients.openWindow('/')
      w.postMessage('ver-pendientes')
      return w.focus()
    }),
  )
})
