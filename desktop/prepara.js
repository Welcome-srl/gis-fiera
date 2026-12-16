/* Copia nel programma d'ufficio i pezzi condivisi con l'app (lettura dei piani, pacchetto, aree, caratteri, marchio). */
'use strict';
const fs = require('fs'), path = require('path');
const su = path.join(__dirname, '..'), giu = path.join(__dirname, 'risorse');
const copie = [['js/piano.js', 'js/piano.js'], ['js/pacchetto.js', 'js/pacchetto.js'], ['js/luoghi.js', 'js/luoghi.js'], ['data/padiglioni.geojson', 'data/padiglioni.geojson'],
  ['vendor/leaflet/leaflet.js', 'leaflet/leaflet.js'], ['vendor/leaflet/leaflet.css', 'leaflet/leaflet.css'], ['vendor/leaflet/LICENSE', 'leaflet/LICENSE'], ['data/aree.geojson', 'data/aree.geojson'],
  ['icons/logo-welcome.png', 'logo-welcome.png'], ['icons/icon-512.png', 'icona.png'],
  ['fonts/josefin-sans-latin-400-normal.woff2', 'fonts/josefin-400.woff2'], ['fonts/josefin-sans-latin-600-normal.woff2', 'fonts/josefin-600.woff2'], ['fonts/josefin-sans-latin-700-normal.woff2', 'fonts/josefin-700.woff2'],
  ['fonts/lato-latin-400-normal.woff2', 'fonts/lato-400.woff2'], ['fonts/lato-latin-700-normal.woff2', 'fonts/lato-700.woff2']];
fs.rmSync(giu, { recursive: true, force: true });
for (const [da, a] of copie) { const d = path.join(giu, a); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(su, da), d); }
for (const f of fs.readdirSync(path.join(su, 'fonts'))) if (/LICEN|OFL/i.test(f)) fs.copyFileSync(path.join(su, 'fonts', f), path.join(giu, 'fonts', f));
console.log('risorse pronte:', copie.length, 'file');
