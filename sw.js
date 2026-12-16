/* Service worker – GIS Fiera Rimini (demo).
   - guscio dell'app: in cache all'installazione
   - dati (data/*.geojson): prima la rete, poi l'ultima copia salvata
   - dati: se la rete non risponde entro 4 secondi si usa la copia salvata
   - tasselli OSM: solo quelli gia' visti (nessun download anticipato), con tetto al numero
   Cambiare VERSIONE a ogni rilascio del codice. */
'use strict';
const VERSIONE = 'v0.18.0';
const C_APP = 'gisfiera-app-' + VERSIONE;
const C_DATI = 'gisfiera-dati';
const C_TILE = 'gisfiera-tasselli';
const MAX_TILE = 400;
const ATTESA_DATI = 4000;
const TILE_HOST = 'tile.openstreetmap.org';

const GUSCIO = [
  './', 'index.html', 'manifest.json', 'css/app.css', 'js/piano.js', 'js/pacchetto.js', 'js/luoghi.js', 'js/app.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png', 'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png', 'vendor/leaflet/images/marker-icon-2x.png', 'vendor/leaflet/images/marker-shadow.png',
  'icons/logo-welcome.png',
  'fonts/josefin-sans-latin-400-normal.woff2', 'fonts/josefin-sans-latin-600-normal.woff2', 'fonts/josefin-sans-latin-700-normal.woff2',
  'fonts/lato-latin-400-normal.woff2', 'fonts/lato-latin-700-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'
];
const DATI = ['data/padiglioni.geojson', 'data/presidi_demo.geojson', 'data/aree.geojson'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const app = await caches.open(C_APP);
    await app.addAll(GUSCIO.map((u) => new Request(u, { cache: 'reload' })));
    const dati = await caches.open(C_DATI);
    await Promise.all(DATI.map(async (u) => {
      try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) await dati.put(u, r); } catch (_) { /* si riprova al primo uso */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const nomi = await caches.keys();
    await Promise.all(nomi.filter((n) => n.startsWith('gisfiera-app-') && n !== C_APP).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function sfoltisci() {
  const c = await caches.open(C_TILE);
  const k = await c.keys();
  if (k.length > MAX_TILE) await Promise.all(k.slice(0, k.length - MAX_TILE).map((r) => c.delete(r)));
}

async function tassello(req) {
  const c = await caches.open(C_TILE);
  const hit = await c.match(req.url);
  if (hit) return hit;
  const r = await fetch(req);
  // si salvano solo risposte leggibili (CORS): quelle "opache" occupano troppa quota
  if (r.ok && r.type !== 'opaque') { await c.put(req.url, r.clone()); sfoltisci(); }
  return r;
}

function daCache(r) {
  const h = new Headers(r.headers); h.set('X-Da-Cache', '1');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

async function dato(req) {
  const c = await caches.open(C_DATI);
  const chiave = new URL(req.url).pathname.split('/').slice(-2).join('/');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ATTESA_DATI);
  try {
    const r = await fetch(req, { signal: ctl.signal });
    if (r.ok) { await c.put(chiave, r.clone()); return r; }
    throw new Error('HTTP ' + r.status);
  } catch (err) {
    const hit = await c.match(chiave);
    if (hit) return daCache(hit);
    throw err;
  } finally { clearTimeout(timer); }
}

async function guscio(req) {
  const c = await caches.open(C_APP);
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try { return await fetch(req); }
  catch (err) {
    if (req.mode === 'navigate') { const idx = await c.match('index.html'); if (idx) return idx; }
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === TILE_HOST) { e.respondWith(tassello(req)); return; }
  if (url.origin !== self.location.origin) return;            // ortofoto e altro: solo rete
  if (/\/data\/[^/]+\.geojson$/.test(url.pathname)) { e.respondWith(dato(req)); return; }
  e.respondWith(guscio(req));
});
