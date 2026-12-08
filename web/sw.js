// Garde l'appli et le moteur de lecture sur le téléphone, pour fonctionner sans internet.
const C = 'depenses-__VERSION__';
const F = ['./', 'app.css', 'app.js', 'icons.js', 'ticket.js', 'noms.js', 'banque.js', 'web.js', 'manifest.webmanifest', 'icons/180.png', 'icons/192.png', 'pdf/pdf.min.mjs', 'pdf/pdf.worker.min.mjs', 'ocr/tesseract.min.js', 'ocr/worker.min.js', 'ocr/core.wasm.js', 'ocr/fra.traineddata.gz'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('depenses-') && n !== C).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(C).then(c => c.match(r.mode === 'navigate' ? './' : r, { ignoreSearch: true })).then(x => x || fetch(r)));
});
