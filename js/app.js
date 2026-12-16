/* GIS Fiera Rimini – demo open (fase 1). Nessun dato reale Welcome o IEG. */
(function () {
  'use strict';

  var CFG = {
    versione: '0.17.0',
    centro: [44.0723, 12.5264],
    zoom: 16,
    limiti: [[44.062, 12.511], [44.082, 12.541]],
    osm: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    orto: { url: 'https://servizigis.regione.emilia-romagna.it/wms/agea2020_rgb', layer: 'Agea2020_RGB' },
    dati: { padiglioni: 'data/padiglioni.geojson', presidi: 'data/presidi_demo.geojson', aree: 'data/aree.geojson' },
    stati: ['attivo', 'scoperto', 'chiuso'],
    // Segnalazioni: elenchi PROVVISORI, da sostituire con i nomi definitivi.
    // Le aree si aggiungono ai padiglioni, che arrivano dai dati della mappa.
    // Le aree vere arrivano da data/aree.geojson; queste voci generiche si aggiungono in coda.
    aree: ['Intero quartiere', 'Area esterna', 'Altro'],
    casi: ['Accesso non autorizzato', 'Titolo di accesso non valido', 'Comportamento scorretto', 'Danno a strutture o allestimenti',
           'Guasto o impianto non funzionante', 'Ostacolo o pericolo sul percorso', 'Pulizia e decoro', 'Oggetto smarrito o ritrovato',
           'Malore o infortunio', 'Viabilità e parcheggi', 'Altro'],
    // Servizi: il selettore in alto mostra un solo gruppo alla volta (o tutti)
    servizi: [
      { id: 'controlli', nome: 'Controlli', esteso: 'Area controlli', sigla: 'C' },
      { id: 'parcheggio', nome: 'Parcheggio', esteso: 'Area parcheggio', sigla: 'P' },
      { id: 'accoglienza', nome: 'Accoglienza', esteso: 'Area accoglienza', sigla: 'A' },
      { id: 'biglietteria', nome: 'Biglietteria', esteso: 'Area biglietteria', sigla: 'B' },
      { id: 'guardaroba', nome: 'Guardaroba', esteso: 'Area guardaroba', sigla: 'G' },
      { id: 'struttura', nome: 'Struttura', esteso: 'Servizi di struttura', sigla: 'S' }
    ],
    chiave: 'gisfiera.demo.stati.v1',
    // sito da cui l'app installata (APK) rilegge i dati quando c'e' rete
    remoto: 'https://welcome-srl.github.io/gis-fiera/',
    attesa: 4000
  };
  // Dentro l'APK la pagina e' servita dal pacchetto stesso, senza service worker
  var APK = location.hostname === 'appassets.androidplatform.net';
  var SERVIZIO = {};
  CFG.servizi.forEach(function (v) { SERVIZIO[v.id] = v; });
  var ALTRO = { id: '', nome: 'Altro', esteso: 'Servizio non indicato', sigla: '?' };
  function servizioDi(p) { return (typeof p.servizio === 'string' && ha(SERVIZIO, p.servizio)) ? SERVIZIO[p.servizio] : ALTRO; }

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = String(txt);
    return e;
  }
  function statoValido(s) {
    if (CFG.stati.indexOf(s) >= 0) return s;
    console.warn('Stato non previsto nei dati:', s);
    return 'chiuso';
  }
  function ha(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function etichetta(txt) { return el('span', null, txt == null ? '' : txt); }   // nodo di testo: niente HTML dai dati

  // --- Archivio locale (modifiche di prova allo stato) -----------------------
  var locali = {};
  try { locali = JSON.parse(localStorage.getItem(CFG.chiave) || '{}') || {}; } catch (e) { locali = {}; }
  if (typeof locali !== 'object' || Array.isArray(locali)) locali = {};
  function salvaLocali() { try { localStorage.setItem(CFG.chiave, JSON.stringify(locali)); } catch (e) { /* memoria non disponibile */ } }

  // --- Mappa -----------------------------------------------------------------
  var map = L.map('map', { zoomControl: false, maxBounds: CFG.limiti, maxBoundsViscosity: 0.8, minZoom: 14, maxZoom: 19, zoomSnap: 0.5 })
    .setView(CFG.centro, CFG.zoom);
  L.control.zoom({ position: 'topleft' }).addTo(map);
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
  map.attributionControl.setPrefix(false);

  var osm = L.tileLayer(CFG.osm, {
    maxZoom: 19, crossOrigin: true   // l'attribuzione OSM e' quella fissa qui sotto (vale per mappa e dati)
  }).addTo(map);
  var orto = L.tileLayer.wms(CFG.orto.url, {
    layers: CFG.orto.layer, format: 'image/jpeg', version: '1.1.1', maxZoom: 19,
    attribution: 'Ortofoto AGEA 2020 – Regione Emilia-Romagna'
  });
  var gPad = L.layerGroup().addTo(map);
  var gPark = L.layerGroup().addTo(map);
  var gIng = L.layerGroup().addTo(map);
  var gAree = L.layerGroup().addTo(map);
  var gPres = L.layerGroup().addTo(map);
  L.control.layers(
    { 'Mappa': osm, 'Ortofoto (solo online)': orto },
    { 'Presidi': gPres, 'Aree': gAree, 'Padiglioni': gPad, 'Parcheggi': gPark, 'Ingressi': gIng },
    { position: 'topright' }
  ).addTo(map);

  // attribuzione fissa: resta visibile anche con l'ortofoto, perche' sagome, parcheggi e ingressi vengono da OSM
  var ATTR_PAD = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL) · Sagome: Regione Emilia-Romagna – DBTR, CC BY 4.0';
  map.attributionControl.addAttribution(ATTR_PAD);

  function stilePad(f) {
    var t = f.properties.tipo;
    if (t === 'corpo') return { color: '#000C24', weight: 1.5, fillColor: '#5B6573', fillOpacity: 0.08 };
    if (t === 'padiglione') return f.properties.sagoma === 'stimata'
      ? { color: '#000C24', weight: 1, dashArray: '3 3', fillColor: '#0098DA', fillOpacity: 0.05 }
      : { color: '#000C24', weight: 1, fillColor: '#0098DA', fillOpacity: 0.12 };
    return { color: '#5B6573', weight: 1, dashArray: '4 4', fillColor: '#5B6573', fillOpacity: 0.05 };
  }

  var padNomi = [];      // nomi dei padiglioni presenti sulla mappa (per le segnalazioni)
  function disegnaPadiglioni(fc) {
    gPad.clearLayers(); gPark.clearLayers(); gIng.clearLayers(); padNomi = [];
    var scartati = 0;
    ((fc && fc.features) || []).forEach(function (f) {
      try {
        var p = (f && f.properties) || {}, g = f && f.geometry;
        if (!g || !g.type || !g.coordinates) { scartati++; return; }
        if (g.type === 'Point') {
          var c = g.coordinates;
          if (!num(c[0]) || !num(c[1])) { scartati++; return; }
          L.circleMarker([c[1], c[0]], { radius: 4, color: '#000C24', weight: 1.5, fillColor: '#fff', fillOpacity: 1, interactive: false })
            .bindTooltip(etichetta(p.etichetta), { permanent: true, direction: 'right', offset: [6, 0], className: 'lbl p' })
            .addTo(gIng);
          return;
        }
        var tocca = p.tipo === 'padiglione' || p.tipo === 'parcheggio';
        var lyr = L.geoJSON(f, { style: stilePad, interactive: tocca, bubblingMouseEvents: true });
        if (tocca) lyr.on('click', function (e) {          // tutta la sagoma apre l'area
          if (aggiungo || posando) return;
          var a = areaDellaSagoma(p);
          if (a) { L.DomEvent.stop(e); apriArea(a); }
        });
        if (p.tipo === 'parcheggio') {
          lyr.bindTooltip(etichetta(p.etichetta), { permanent: true, direction: 'center', className: 'lbl p' }).addTo(gPark);
        } else {
          if (p.tipo === 'padiglione' && typeof p.id === 'string') padNomi.push(p.id);
          if (p.tipo === 'padiglione') lyr.bindTooltip(etichetta(p.etichetta), { permanent: true, direction: 'center', className: 'lbl' + (p.sagoma === 'stimata' ? ' m' : '') });
          lyr.addTo(gPad);
        }
      } catch (e) { scartati++; console.warn('Elemento della mappa scartato', e); }
    });
    etichette();
    return scartati;
  }
  // Aree reali del quartiere: hall, garitte, viali, cancelli, parcheggi (i padiglioni hanno gia' la sagoma)
  var areeLista = [];
  var TIPI_AREA = [['padiglione', 'Padiglioni'], ['hall', 'Hall'], ['angolo', 'Angoli della hall'], ['garitta', 'Garitte'],
                   ['viale', 'Viali'], ['cancello', 'Cancelli'], ['parcheggio', 'Parcheggi']];
  var areaPer = {}, areaSel = null, autoArea = {};
  function areaDellaSagoma(p) {
    if (p.tipo === 'padiglione') return (typeof p.id === 'string' && ha(areaPer, p.id)) ? areaPer[p.id] : null;
    var n = piatto(p.etichetta);
    return areeLista.filter(function (a) { return a.tipo === 'parcheggio' && (piatto(a.nome) === n || piatto(a.nome) === piatto('Parcheggio ' + p.etichetta) || a.codice === p.id); })[0] || null;
  }
  function iconaArea(a, stato, sel) {
    var sotto = a.tipo === 'padiglione' || a.tipo === 'parcheggio';     // sotto la scritta gia' presente
    return L.divIcon({ className: 'mk-hit', iconSize: [30, 30], iconAnchor: [15, sotto ? 1 : 15], html: '<div class="ar ' + stato + (sel ? ' sel' : '') + '"></div>' });
  }
  function disegnaAree(fc) {
    gAree.clearLayers(); areeLista = []; areaPer = {}; autoArea = {};
    var scartati = 0;
    ((fc && fc.features) || []).forEach(function (f) {
      try {
        var p = (f && f.properties) || {}, g = f && f.geometry;
        if (!g || typeof p.codice !== 'string' || typeof p.nome !== 'string') { scartati++; return; }
        if (g.type === 'LineString') {
          var pts = g.coordinates.filter(function (c) { return num(c[0]) && num(c[1]); }).map(function (c) { return [c[1], c[0]]; });
          if (pts.length > 1) L.polyline(pts, { color: '#0074A8', weight: 2, dashArray: '2 6', interactive: false }).addTo(gAree);
          return;
        }
        if (g.type !== 'Point' || !num(g.coordinates[0]) || !num(g.coordinates[1])) { scartati++; return; }
        var a = { codice: p.codice, tipo: String(p.tipo || ''), nome: p.nome, ll: [g.coordinates[1], g.coordinates[0]], nelPiano: typeof p.nel_piano === 'string' ? p.nel_piano : '',
                  servizi: Array.isArray(p.servizi) ? p.servizi.filter(function (v) { return ha(SERVIZIO, v); }) : [], m: null };
        areeLista.push(a); areaPer[a.codice] = a;
        // ogni area e' uno spot che si tocca: dentro ci sono i suoi servizi
        a.m = L.marker(a.ll, { icon: iconaArea(a, 'nonprevisto', false), keyboard: true, title: a.nome, alt: 'Area ' + a.nome, zIndexOffset: -500 });
        a.m.on('click', function (e) {
          if (aggiungo) { nuovoPunto(e.originalEvent ? map.mouseEventToLatLng(e.originalEvent) : e.latlng); return; }
          apriArea(a);
        });
        if (p.tipo !== 'padiglione' && p.tipo !== 'parcheggio')
          a.m.bindTooltip(etichetta(p.tipo === 'angolo' ? p.codice : p.nome), { permanent: true, direction: 'right', offset: [8, 0], className: 'lbl ' + (p.tipo === 'hall' ? 'hl' : 'p') });
        a.m.addTo(gAree);
      } catch (e) { scartati++; console.warn('Area scartata', e); }
    });
    etichette();
    if (ultimoFc) caricaPresidi(ultimoFc); else aggiornaAree();
    return scartati;
  }

  // --- Modalita' per servizio: in ogni area, lo stato di ciascun servizio -----
  // Stato: dal piano del giorno (turni = attivo, nessun turno = non previsto) oppure segnato a mano.
  var K_AS = 'gisfiera.areastati.v1', areaStati = {};
  try { areaStati = JSON.parse(localStorage.getItem(K_AS) || '{}'); } catch (e) { areaStati = {}; }
  if (!areaStati || typeof areaStati !== 'object' || Array.isArray(areaStati)) areaStati = {};
  (function () {                                     // i segni a mano valgono per il loro giorno: i vecchi si tolgono
    var d = new Date(Date.now() - 45 * 864e5), lim = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    Object.keys(areaStati).forEach(function (k) { if (k.slice(0, 10) < lim || ['attivo', 'scoperto', 'nonprevisto'].indexOf(areaStati[k]) < 0) delete areaStati[k]; });
  })();
  var STATI_AREA = [['attivo', 'ATTIVO'], ['scoperto', 'SCOPERTO'], ['nonprevisto', 'NON PREVISTO']];
  function giornoAree() { return pianoAttivo() ? giornoSel : oggi(); }
  function piatto(v) { return ' ' + String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim() + ' '; }
  // a quale area appartiene una postazione del piano: scelta a mano, altrimenti proposta dal nome
  function areaProposta(l) {
    if (ha(autoArea, l)) return autoArea[l];
    var n = piatto(l), meglio = '', lung = 0;
    areeLista.forEach(function (a) {
      var c = [a.nome], k = a.codice.replace(/^[A-Z]+-/, '');
      if (a.nelPiano) c.push(a.nelPiano);
      if (a.tipo === 'padiglione') c.push('PAD ' + a.codice, 'PAD' + a.codice, a.codice);
      if (a.tipo === 'garitta') c.push('CANCELLO ' + k, 'TORNELLO ' + k, 'VARCO ' + k);
      if (a.tipo === 'parcheggio') c.push(a.nome.replace(/(\D) (\d)/g, '$1$2'), a.nome.replace(/^Parcheggio/i, 'P'), a.nome.replace(/^Parcheggio/i, 'P').replace(/(\D) (\d)/g, '$1$2'));
      c.forEach(function (v) { v = piatto(v); if (v.length > lung && n.indexOf(v) >= 0) { meglio = a.codice; lung = v.length; } });
    });
    autoArea[l] = meglio;
    return meglio;
  }
  function areaDi(l) {
    var pos = ha(posizioni, l) ? posizioni[l] : null;
    if (pos && typeof pos.area === 'string' && pos.area) return ha(areaPer, pos.area) ? pos.area : '';
    return areaProposta(l);
  }
  function servizioProposto(l) {
    var n = piatto(l);
    if (/ (PARCHEGGI\w*|PARK\w*) /.test(n)) return 'parcheggio';
    if (/ GUARDAROB\w* /.test(n)) return 'guardaroba';
    if (/ (BIGLIETT\w*|CASS[AE]) /.test(n)) return 'biglietteria';
    if (/ (INFO\w*|ACCOGLIENZ\w*|HOSTESS|ACCREDIT\w*) /.test(n)) return 'accoglienza';
    if (/ (CANCELL\w*|TORNELL\w*|SATE|CONTROLL\w*|GARITT\w*|VARC\w*|VIALE) /.test(n)) return 'controlli';
    var a = areaProposta(l);
    return (a && areaPer[a].servizi.length === 1) ? areaPer[a].servizi[0] : '';
  }
  function servizioLuogo(l) {
    var pos = ha(posizioni, l) ? posizioni[l] : null;
    return (pos && typeof pos.servizio === 'string' && ha(SERVIZIO, pos.servizio)) ? pos.servizio : servizioProposto(l);
  }
  function turniPerArea() {
    var per = {};
    if (pianoAttivo()) luoghiDelGiorno().forEach(function (g) {
      var c = areaDi(g.luogo); if (!c) return;
      var sv = servizioLuogo(g.luogo) || 'altro';
      ((per[c] || (per[c] = {}))[sv] || (per[c][sv] = [])).push(g);
    });
    return per;
  }
  function serviziArea(a, per) {
    var l = a.servizi.slice();
    Object.keys(per || {}).forEach(function (k) { if (l.indexOf(k) < 0) l.push(k); });
    return l;
  }
  function statoServ(a, sv, per) {
    var k = giornoAree() + '|' + a.codice + '|' + sv;
    if (ha(areaStati, k)) return areaStati[k];
    return (per && per[sv] && per[sv].length) ? 'attivo' : 'nonprevisto';
  }
  function aggiornaAree() {
    var tutti = turniPerArea();
    areeLista.forEach(function (a) {
      if (!a.m) return;
      var per = tutti[a.codice] || {}, lista = serviziArea(a, per);
      if (filtro.servizio) lista = lista.indexOf(filtro.servizio) >= 0 ? [filtro.servizio] : [];
      var st = lista.map(function (sv) { return statoServ(a, sv, per); });
      var s = st.indexOf('scoperto') >= 0 ? 'scoperto' : (st.indexOf('attivo') >= 0 ? 'attivo' : 'nonprevisto');
      var vedi = lista.length > 0 && filtro[s === 'nonprevisto' ? 'chiuso' : s];
      a.m.setIcon(iconaArea(a, s, a === areaSel));
      if (vedi) { if (!gAree.hasLayer(a.m)) gAree.addLayer(a.m); } else if (gAree.hasLayer(a.m)) gAree.removeLayer(a.m);
    });
  }
  function apriArea(a) {
    areaSel = a;
    var conP = pianoAttivo(), per = turniPerArea()[a.codice] || {};
    $('a-title').textContent = a.nome;
    $('a-giorno').textContent = 'Turni del giorno' + (conP ? ' · ' + new Date(giornoSel + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'long' }) + ' ' + giornoIt(giornoSel) : ' · ' + giornoIt(oggi()));
    $('a-nota').textContent = conP ? 'Lo stato viene dal piano del giorno; toccando ATTIVO, SCOPERTO o NON PREVISTO lo segni a mano su questo telefono.'
      : (NOMI ? 'Nessun piano caricato: turni e nomi del giorno compaiono qui dopo aver caricato un piano (Menu → Uffici, oppure aprendo con GIS Fiera il file ricevuto). Intanto lo stato si segna a mano.'
              : 'Turni e nomi del giorno si vedono solo nell\'app installata, dopo aver caricato il piano. Qui lo stato si segna a mano.');
    var box = $('a-serv'); box.textContent = '';
    serviziArea(a, per).forEach(function (sv) {
      var S = ha(SERVIZIO, sv) ? SERVIZIO[sv] : ALTRO, st = statoServ(a, sv, per), luoghi = per[sv] || [];
      var sez = el('div', 'as' + (filtro.servizio && filtro.servizio !== sv ? ' giu' : '')), h = el('div', 'as-h');
      h.appendChild(el('span', 'sg', S.sigla)); h.appendChild(el('span', 'as-n', S.esteso));
      h.appendChild(el('span', 's ' + (st === 'nonprevisto' ? 'chiuso' : st), st === 'nonprevisto' ? 'NON PREVISTO' : st.toUpperCase()));
      sez.appendChild(h);
      luoghi.forEach(function (g) {
        var b = el('button', 'as-l'); b.type = 'button';
        b.appendChild(el('span', 't', g.luogo));
        b.appendChild(el('span', 'z', g.orari + ' · ' + g.turni + (g.turni === 1 ? ' turno' : ' turni') + ' · presenze ›'));
        b.addEventListener('click', function () {
          var y = presidi.filter(function (q) { return q.p.piano && q.p.codice === g.luogo; })[0];
          if (y) apriDettaglio(y);
        });
        sez.appendChild(b);
        var ul = el('ul', 'as-t');
        operatoriDi({ p: { piano: true, codice: g.luogo } }).forEach(function (o) {
          var li = el('li'), r = registrazione(o);
          li.appendChild(el('span', 'o', o.turno));
          li.appendChild(el('span', 'n', o.vuoto ? 'da assegnare' : o.nome));
          if (r && r.esito) li.appendChild(el('span', 'e', String(r.esito).toUpperCase()));
          ul.appendChild(li);
        });
        sez.appendChild(ul);
      });
      if (conP && !luoghi.length) sez.appendChild(el('p', 'hint', 'Nessun turno in piano per questo giorno.'));
      var set = el('div', 'chips set');
      STATI_AREA.forEach(function (c) {
        var b = el('button', 'chip st ' + (c[0] === 'nonprevisto' ? 'chiuso' : c[0])); b.type = 'button';
        b.setAttribute('aria-pressed', String(st === c[0]));
        b.appendChild(document.createTextNode(c[1]));
        b.addEventListener('click', function () {
          var k = giornoAree() + '|' + a.codice + '|' + sv, dalPiano = luoghi.length ? 'attivo' : 'nonprevisto';
          if (c[0] === dalPiano) delete areaStati[k]; else areaStati[k] = c[0];
          scriviK(K_AS, areaStati); apriArea(a);
        });
        set.appendChild(b);
      });
      sez.appendChild(set);
      box.appendChild(sez);
    });
    apri('area'); aggiornaAree(); map.panTo(a.ll);
  }

  function etichette() {
    var mostra = map.getZoom() >= 16;
    map.getPane('tooltipPane').style.display = mostra ? '' : 'none';
  }
  map.on('zoomend', etichette);

  // --- Presidi ---------------------------------------------------------------
  var presidi = [];        // {p: proprietà, ll: [lat,lon], m: marker}
  var filtro = { attivo: true, scoperto: true, chiuso: true, servizio: '' };
  var selezionato = null;

  function modificato(x) { return ha(locali, x.p.codice) && CFG.stati.indexOf(locali[x.p.codice]) >= 0; }
  // Postazioni aggiunte con il dito: restano su questo telefono finche' non si esportano
  var K_LOC = 'gisfiera.aggiunti.v1', ultimoFc = null;
  var aggiunti = [];
  try { aggiunti = JSON.parse(localStorage.getItem(K_LOC) || '[]'); } catch (e) { aggiunti = []; }
  if (!Array.isArray(aggiunti)) aggiunti = [];
  aggiunti = aggiunti.filter(function (f) {
    return f && f.properties && typeof f.properties.codice === 'string' && f.geometry && Array.isArray(f.geometry.coordinates) &&
      num(f.geometry.coordinates[0]) && num(f.geometry.coordinates[1]);
  });
  function salvaAggiunti() { try { localStorage.setItem(K_LOC, JSON.stringify(aggiunti)); } catch (e) { toast('Memoria del telefono piena: punto non salvato.', 6000); } }

  function statoDi(x) { return modificato(x) ? locali[x.p.codice] : statoValido(x.p.stato); }
  function icona(stato, sel, sigla, locale) {
    // area di tocco 44x44, simbolo 22x22 al centro
    return L.divIcon({ className: 'mk-hit', iconSize: [44, 44], iconAnchor: [22, 22],
      html: '<div class="mk ' + stato + (sel ? ' sel' : '') + (locale ? ' loc' : '') + '">' + sigla + '</div>' });
  }

  function caricaPresidi(fc) {
    var codSel = selezionato ? selezionato.p.codice : null;
    gPres.clearLayers(); presidi = []; selezionato = null;
    var scartati = 0, conPiano = pianoAttivo();
    ((!conPiano && fc && fc.features) || []).forEach(function (f) {
      var c = f && f.geometry && f.geometry.type === 'Point' && f.geometry.coordinates;
      if (!c || !f.properties || typeof f.properties.codice !== 'string' || !f.properties.codice || !num(c[0]) || !num(c[1])) { scartati++; return; }
      f.properties.tipo = String(f.properties.tipo || 'Non indicato');
      var x = { p: f.properties, ll: [c[1], c[0]], m: null };
      x.m = L.marker(x.ll, { icon: icona(statoDi(x), false, servizioDi(x.p).sigla, !!x.p.locale), keyboard: true, title: String(x.p.codice), alt: 'Presidio ' + x.p.codice });
      x.m.on('click', function (e) {
        if (aggiungo) { nuovoPunto(e.originalEvent ? map.mouseEventToLatLng(e.originalEvent) : e.latlng); return; }
        apriDettaglio(x);
      });
      presidi.push(x);
    });
    aggiunti.forEach(function (f) {
      var c = f.geometry.coordinates;
      var x = { p: f.properties, ll: [c[1], c[0]], m: null };
      x.m = L.marker(x.ll, { icon: icona(statoDi(x), false, servizioDi(x.p).sigla, !!x.p.locale), keyboard: true, title: String(x.p.codice), alt: 'Postazione ' + x.p.codice });
      x.m.on('click', function (e) {
        if (aggiungo) { nuovoPunto(e.originalEvent ? map.mouseEventToLatLng(e.originalEvent) : e.latlng); return; }
        apriDettaglio(x);
      });
      presidi.push(x);
    });
    if (conPiano) luoghiDelGiorno().forEach(function (g) {
      var pos = ha(posizioni, g.luogo) ? posizioni[g.luogo] : null;
      var x = { p: { codice: g.luogo, piano: true, servizio: servizioLuogo(g.luogo), area: areaDi(g.luogo), tipo: 'Postazione del piano',
                     zona: g.zona, orari: g.orari, addetti: g.turni, stato: 'attivo', note: '', senzaPunto: !!(pos && pos.fisso === false) },
                ll: (pos && pos.fisso !== false && num(pos.lat) && num(pos.lon)) ? [pos.lat, pos.lon] : null, m: null };
      if (x.ll) {
        x.m = L.marker(x.ll, { icon: icona(statoDi(x), false, servizioDi(x.p).sigla, false), keyboard: true, title: String(x.p.codice), alt: 'Postazione ' + x.p.codice });
        x.m.on('click', function (e) {
          if (aggiungo) { nuovoPunto(e.originalEvent ? map.mouseEventToLatLng(e.originalEvent) : e.latlng); return; }
          apriDettaglio(x);
        });
      }
      presidi.push(x);
    });
    ultimoFc = fc;
    $('meta').textContent = (fc.manifestazione || 'Demo') + ' · ' + presidi.length + ' presidi' +
      (fc.aggiornato && !isNaN(new Date(fc.aggiornato)) ? ' · dati del ' + new Date(fc.aggiornato).toLocaleDateString('it-IT') : '');
    if (codSel) {
      selezionato = presidi.filter(function (y) { return y.p.codice === codSel; })[0] || null;
      if (!selezionato) chiudi('detail');
    }
    aggiorna();
    statoUffici();
    return scartati;
  }

  function delServizio(x) { return !filtro.servizio || x.p.servizio === filtro.servizio; }
  function visibile(x) { return filtro[statoDi(x)] && delServizio(x); }

  // selettore dei servizi: un gruppo alla volta, cosi' i punti non si sovrappongono
  function disegnaServizi() {
    var box = $('servizi'), per = {};
    presidi.forEach(function (x) { var k = servizioDi(x.p).id; per[k] = (per[k] || 0) + 1; });
    box.textContent = '';
    function chip(id, sigla, nome, n, esteso) {
      var b = el('button', 'chip sv'); b.type = 'button';
      b.setAttribute('aria-pressed', String(filtro.servizio === id));
      b.title = esteso;
      if (sigla) b.appendChild(el('span', 'sg', sigla));
      b.appendChild(document.createTextNode(nome + ' '));
      b.appendChild(el('b', null, n));
      b.addEventListener('click', function () {
        filtro.servizio = (filtro.servizio === id) ? '' : id;
        chiudi('detail'); aggiorna();
        if (filtro.servizio) inquadra();
      });
      box.appendChild(b);
    }
    chip('', '', 'Tutti', presidi.length, 'Tutti i servizi');
    CFG.servizi.forEach(function (v) { chip(v.id, v.sigla, v.nome, per[v.id] || 0, v.esteso); });
  }
  function inquadra() {
    var pts = presidi.filter(delServizio).filter(function (x) { return x.ll; }).map(function (x) { return x.ll; });
    if (pts.length) map.fitBounds(L.latLngBounds(pts).pad(0.12), { maxZoom: 17 });
  }

  function aggiorna() {
    var conta = { attivo: 0, scoperto: 0, chiuso: 0 };
    presidi.forEach(function (x) {
      var s = statoDi(x);
      if (delServizio(x)) conta[s]++;
      if (!x.m) return;                                   // postazione del piano non ancora posata
      x.m.setIcon(icona(s, x === selezionato, servizioDi(x.p).sigla, !!x.p.locale));
      if (visibile(x)) { if (!gPres.hasLayer(x.m)) gPres.addLayer(x.m); }
      else if (gPres.hasLayer(x.m)) gPres.removeLayer(x.m);
    });
    disegnaServizi();
    // chip di filtro
    var box = $('chips'); box.textContent = '';
    CFG.stati.forEach(function (s) {
      var b = el('button', 'chip st ' + s); b.type = 'button';
      b.setAttribute('aria-pressed', String(filtro[s]));
      b.appendChild(document.createTextNode(s.toUpperCase() + ' '));
      b.appendChild(el('b', null, conta[s]));
      b.addEventListener('click', function () { filtro[s] = !filtro[s]; aggiorna(); });
      box.appendChild(b);
    });
    // elenco
    var ul = $('list-ul'); ul.textContent = '';
    var vis = presidi.filter(visibile).sort(function (a, b) {
      var o = CFG.stati.indexOf(statoDi(a)) === 1 ? 0 : 1, q = CFG.stati.indexOf(statoDi(b)) === 1 ? 0 : 1;
      var pa = (a.p.piano && !a.ll && !a.p.senzaPunto && !a.p.area) ? 0 : 1, pb = (b.p.piano && !b.ll && !b.p.senzaPunto && !b.p.area) ? 0 : 1;   // prima le postazioni da posare
      return pa - pb || o - q || String(a.p.codice).localeCompare(String(b.p.codice));
    });
    $('list-t').textContent = (pianoAttivo() ? giornoIt(giornoSel) + ' · ' : '') + (filtro.servizio ? SERVIZIO[filtro.servizio].esteso : 'Tutti i servizi');
    if (!vis.length) ul.appendChild(el('li', 'empty', 'Nessun presidio con questi filtri.'));
    vis.forEach(function (x) {
      var li = el('li'), b = el('button', 'row' + (x.p.piano ? ' pr' : '')); b.type = 'button'; var t;
      if (x.p.piano) {
        t = el('span', 't', x.p.codice);
        t.appendChild(el('span', 'z', (x.p.zona ? x.p.zona + ' · ' : '') + (x.p.orari || '') + ' · ' + x.p.addetti + (x.p.addetti === 1 ? ' turno' : ' turni')));
        b.appendChild(t);
        if (x.ll) b.appendChild(el('span', 's ' + statoDi(x), statoDi(x).toUpperCase()));
        else if (x.p.area) b.appendChild(el('span', 's attivo', 'IN ' + (areaPer[x.p.area].tipo === 'padiglione' ? 'PAD. ' + x.p.area : areaPer[x.p.area].nome.toUpperCase())));
        else b.appendChild(el('span', 's ' + (x.p.senzaPunto ? 'chiuso' : 'daposare'), x.p.senzaPunto ? 'SENZA PUNTO' : 'DA ASSEGNARE'));
      } else {
        b.appendChild(el('span', 'c', x.p.codice));
        t = el('span', 't', x.p.tipo); t.appendChild(el('span', 'z', (x.p.zona || '') + ' · ' + (x.p.orari || '')));
        b.appendChild(t);
        b.appendChild(el('span', 's ' + statoDi(x), statoDi(x).toUpperCase()));
      }
      b.addEventListener('click', function () { chiudi('list'); apriDettaglio(x); });
      li.appendChild(b); ul.appendChild(li);
    });
    aggiornaAree();
  }

  function apriDettaglio(x) {
    selezionato = x;
    $('d-title').textContent = x.p.piano ? x.p.codice : x.p.codice + ' · ' + x.p.tipo;
    var dl = $('d-body'); dl.textContent = '';
    [['Servizio', servizioDi(x.p).esteso], ['Zona', x.p.zona], ['Orari', x.p.orari], ['Addetti', x.p.addetti],
     ['Stato', statoDi(x) + (modificato(x) ? ' (modificato su questo telefono; nel dato: ' + statoValido(x.p.stato) + ')' : '')], ['Note', x.p.note],
     ['Dato', x.p.locale ? 'Aggiunto su questo telefono il ' + (x.p.creato || '') : (x.p.fittizio ? 'Fittizio (demo)' : '—')]].forEach(function (r) {
      if (r[1] == null || r[1] === '') return;
      dl.appendChild(el('dt', null, r[0])); dl.appendChild(el('dd', null, r[1]));
    });
    var box = $('d-stati'); box.textContent = '';
    CFG.stati.forEach(function (s) {
      var b = el('button', 'chip st ' + s); b.type = 'button';
      b.setAttribute('aria-pressed', String(statoDi(x) === s));
      b.appendChild(document.createTextNode(s.toUpperCase()));
      b.addEventListener('click', function () {
        if (s === statoValido(x.p.stato)) delete locali[x.p.codice]; else locali[x.p.codice] = s;
        salvaLocali(); aggiorna(); apriDettaglio(x);
      });
      box.appendChild(b);
    });
    $('btn-elimina').hidden = !x.p.locale; $('btn-elimina').textContent = 'Elimina questo punto';
    $('d-piano').hidden = !x.p.piano;
    if (x.p.piano) {
      var pos0 = ha(posizioni, x.p.codice) ? posizioni[x.p.codice] : {}, sa = $('d-area'), ss = $('d-sv'), pa = areaProposta(x.p.codice), ps = servizioProposto(x.p.codice);
      sa.textContent = ''; ss.textContent = '';
      var o0 = el('option', null, 'Proposta dal nome: ' + (pa ? areaPer[pa].nome : 'nessuna')); o0.value = ''; sa.appendChild(o0);
      [['padiglione', 'Padiglioni'], ['hall', 'Hall'], ['angolo', 'Angoli della hall'], ['garitta', 'Garitte'], ['viale', 'Viali'], ['cancello', 'Cancelli'], ['parcheggio', 'Parcheggi']].forEach(function (t) {
        var g = document.createElement('optgroup'); g.label = t[1];
        areeLista.filter(function (a) { return a.tipo === t[0]; }).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'it', { numeric: true }); })
          .forEach(function (a) { var o = el('option', null, a.nome); o.value = a.codice; g.appendChild(o); });
        if (g.childNodes.length) sa.appendChild(g);
      });
      sa.value = (typeof pos0.area === 'string' && ha(areaPer, pos0.area)) ? pos0.area : '';
      var o1 = el('option', null, 'Proposto dal nome: ' + (ps ? SERVIZIO[ps].esteso : 'nessuno')); o1.value = ''; ss.appendChild(o1);
      CFG.servizi.forEach(function (v) { var o = el('option', null, v.esteso); o.value = v.id; ss.appendChild(o); });
      ss.value = (typeof pos0.servizio === 'string' && ha(SERVIZIO, pos0.servizio)) ? pos0.servizio : '';
    }
    $('btn-posa').textContent = x.ll ? 'Sposta sulla mappa' : 'Posa sulla mappa';
    $('btn-nofisso').textContent = x.p.senzaPunto ? 'Ha un punto fisso: posala sulla mappa' : 'Senza punto fisso (servizio mobile)';
    $('btn-nofisso').hidden = !!x.ll;
    disegnaOperatori(x);
    apri('detail');
    aggiorna();
    if (x.ll) map.panTo(x.ll);
  }

  // --- Pannelli --------------------------------------------------------------
  var PANNELLI = { list: 'btn-list', menu: 'btn-menu', detail: null, nuovo: null, segn: 'btn-segnala', arrivo: null, area: null, brief: 'btn-brief', chiave: null };
  function apri(id) {
    Object.keys(PANNELLI).forEach(function (k) { if (k !== id) chiudi(k, true); });
    $(id).hidden = false;
    if (PANNELLI[id]) $(PANNELLI[id]).setAttribute('aria-expanded', 'true');
  }
  function chiudi(id, silenzioso) {
    if ($(id).hidden) return;
    $(id).hidden = true;
    if (PANNELLI[id]) $(PANNELLI[id]).setAttribute('aria-expanded', 'false');
    if (id === 'detail') { selezionato = null; aggiorna(); }
    if (id === 'arrivo') arrivo = null;
    if (id === 'chiave') { inAttesa = null; $('ch-frase').value = ''; }
    if (id === 'area') { areaSel = null; aggiornaAree(); }
    if (id === 'nuovo') { posando = null; bozza = null; if (segnaposto) { map.removeLayer(segnaposto); segnaposto = null; } }
  }
  function commuta(id) { if ($(id).hidden) apri(id); else chiudi(id); }
  $('btn-list').addEventListener('click', function () { commuta('list'); });
  $('btn-menu').addEventListener('click', function () { commuta('menu'); });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { chiudi(b.getAttribute('data-close')); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') Object.keys(PANNELLI).forEach(function (k) { chiudi(k); }); });
  map.on('click', function (e) {
    if (aggiungo) { nuovoPunto(e.latlng); return; }
    chiudi('detail'); chiudi('list'); chiudi('menu'); chiudi('nuovo');
  });

  // --- Aggiungere una postazione con il dito -----------------------------------
  var aggiungo = false, bozza = null, segnaposto = null, servNuovo = '', posando = null;
  function modoAggiungi(on) {
    aggiungo = on; $('btn-add').classList.toggle('on', on);
    $('btn-add').setAttribute('aria-pressed', String(on));
    document.getElementById('map').classList.toggle('mira', on);
    if (on) {
      var cosa = posando; Object.keys(PANNELLI).forEach(function (k) { chiudi(k); }); posando = cosa;
      toast(posando ? 'Tocca la mappa dove si trova: ' + posando : 'Tocca la mappa nel punto in cui vuoi la postazione.', 7000);
    }
  }
  function togliSegnaposto() { if (segnaposto) { map.removeLayer(segnaposto); segnaposto = null; } }
  $('btn-add').addEventListener('click', function () { posando = null; modoAggiungi(!aggiungo); });
  function padiglioneIn(ll) {
    var trovato = '';
    gPad.eachLayer(function (g) {
      g.eachLayer(function (l) {
        var p = l.feature && l.feature.properties;
        if (p && p.tipo === 'padiglione' && l.getBounds && l.getBounds().contains(ll)) trovato = p.nome;
      });
    });
    return trovato;
  }
  function nuovoPunto(ll) {
    modoAggiungi(false);
    togliSegnaposto(); bozza = ll;
    segnaposto = L.marker(ll, { icon: icona('attivo', true, '+', true), interactive: false }).addTo(map);
    // il servizio va scelto ogni volta: nessuna categoria preimpostata
    servNuovo = '';
    var box = $('n-serv'); box.textContent = '';
    CFG.servizi.forEach(function (v) {
      var b = el('button', 'chip sv'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
      b.appendChild(el('span', 'sg', v.sigla)); b.appendChild(document.createTextNode(v.esteso));
      b.addEventListener('click', function () {
        servNuovo = v.id;
        Array.prototype.forEach.call(box.children, function (c) { c.setAttribute('aria-checked', String(c === b)); });
        $('n-salva').disabled = false; $('n-salva').textContent = 'Salva la postazione';
      });
      box.appendChild(b);
    });
    $('n-salva').disabled = true; $('n-salva').textContent = 'Scegli prima il servizio';
    $('nuovo').classList.toggle('solo-serv', !!posando);
    $('n-titolo').textContent = posando ? posando : 'Nuova postazione';
    $('n-tipo').value = ''; $('n-zona').value = padiglioneIn(ll); $('n-orari').value = ''; $('n-note').value = '';
    var cosa2 = posando; apri('nuovo'); posando = cosa2; bozza = ll; if (!segnaposto) segnaposto = L.marker(ll, { icon: icona('attivo', true, '+', true), interactive: false }).addTo(map);
    map.panTo(ll);
  }
  // Il prefisso N- e' riservato alle postazioni aggiunte sul telefono; il numero non si riusa
  // mai, nemmeno dopo un'eliminazione, cosi' le presenze vecchie non passano a un punto nuovo.
  function codiceNuovo(sigla) {
    var seq = leggiK('gisfiera.seq.v1', {}), usati = {};
    if (!seq || typeof seq !== 'object' || Array.isArray(seq)) seq = {};
    presidi.forEach(function (x) { usati[norm(x.p.codice)] = 1; });
    presenze.forEach(function (r) { usati[norm(r.post)] = 1; });
    var n = (typeof seq[sigla] === 'number' && seq[sigla] > 0 ? seq[sigla] : 0) + 1;
    function cod(k) { return 'N-' + sigla + (k < 10 ? '0' : '') + k; }
    while (usati[cod(n)]) n++;
    seq[sigla] = n; scriviK('gisfiera.seq.v1', seq);
    return cod(n);
  }
  function norm(v) { return String(v == null ? '' : v).trim().toUpperCase(); }
  $('n-salva').addEventListener('click', function () {
    if (!bozza) return;
    if (!ha(SERVIZIO, servNuovo)) { toast('Scegli prima a quale servizio appartiene la postazione.'); return; }
    var sv = SERVIZIO[servNuovo];
    if (posando) {                                        // posizione di una postazione del piano
      var nomeP = posando, areaP = ha(posizioni, nomeP) ? posizioni[nomeP].area : '';
      posizioni[nomeP] = { lat: +bozza.lat.toFixed(6), lon: +bozza.lng.toFixed(6), servizio: sv.id, fisso: true };
      if (areaP) posizioni[nomeP].area = areaP;
      scriviK(K_POS, posizioni);
      posando = null; chiudi('nuovo');
      caricaPresidi(ultimoFc || { features: [] }); statoUffici();
      var xp = presidi.filter(function (y) { return y.p.piano && y.p.codice === nomeP; })[0];
      if (xp) apriDettaglio(xp);
      toast(nomeP + ': posizione salvata su questo telefono.');
      return;
    }
    var d = new Date();
    var f = { type: 'Feature', geometry: { type: 'Point', coordinates: [+bozza.lng.toFixed(6), +bozza.lat.toFixed(6)] },
      properties: { codice: codiceNuovo(sv.sigla), servizio: sv.id, tipo: ($('n-tipo').value.trim() || 'Postazione').slice(0, 60),
        zona: $('n-zona').value.trim().slice(0, 60), orari: $('n-orari').value.trim().slice(0, 40), addetti: null,
        stato: 'attivo', note: $('n-note').value.trim().slice(0, 300), locale: true,
        creato: d.toLocaleDateString('it-IT') } };
    aggiunti.push(f); salvaAggiunti();
    chiudi('nuovo');
    if (filtro.servizio && filtro.servizio !== sv.id) filtro.servizio = sv.id;   // altrimenti il punto nuovo resterebbe nascosto
    caricaPresidi(ultimoFc || { features: [] });
    statoUffici();
    var x = presidi.filter(function (y) { return y.p.codice === f.properties.codice; })[0];
    if (x) apriDettaglio(x);
    toast('Postazione ' + f.properties.codice + ' aggiunta su questo telefono.');
  });
  $('n-annulla').addEventListener('click', function () { chiudi('nuovo'); });
  $('btn-posa').addEventListener('click', function () {
    var x = selezionato; if (!x || !x.p.piano) return;
    posando = x.p.codice; modoAggiungi(true);
  });
  function assegna() {
    var x = selezionato; if (!x || !x.p.piano) return;
    var l = x.p.codice, pos = ha(posizioni, l) ? posizioni[l] : {}, a = $('d-area').value, sv = $('d-sv').value;
    delete pos.p;                                       // toccata a mano: non e' piu' "del pacchetto"
    if (ha(areaPer, a)) pos.area = a; else delete pos.area;
    pos.servizio = ha(SERVIZIO, sv) ? sv : '';
    if (!num(pos.lat) && pos.fisso !== false && !pos.area && !pos.servizio) delete posizioni[l]; else posizioni[l] = pos;
    if (!scriviK(K_POS, posizioni)) return;
    caricaPresidi(ultimoFc || { features: [] }); statoUffici();
    var y = presidi.filter(function (q) { return q.p.piano && q.p.codice === l; })[0];
    if (y) apriDettaglio(y);
  }
  $('d-area').addEventListener('change', assegna);
  $('d-sv').addEventListener('change', assegna);
  $('btn-nofisso').addEventListener('click', function () {
    var x = selezionato; if (!x || !x.p.piano) return;
    var nomeP = x.p.codice, pos = ha(posizioni, nomeP) ? posizioni[nomeP] : {};
    if (pos.fisso === false) { delete pos.fisso; delete pos.p; if (!pos.area && !pos.servizio) delete posizioni[nomeP]; else posizioni[nomeP] = pos; }
    else { posizioni[nomeP] = { fisso: false, servizio: pos.servizio || '' }; if (pos.area) posizioni[nomeP].area = pos.area; }
    scriviK(K_POS, posizioni);
    caricaPresidi(ultimoFc || { features: [] }); statoUffici();
  });
  var confElimina = 0;
  $('btn-elimina').addEventListener('click', function () {
    var x = selezionato; if (!x || !x.p.locale) return;
    if (Date.now() - confElimina > 4000) { confElimina = Date.now(); $('btn-elimina').textContent = 'Tocca di nuovo per eliminare'; return; }
    confElimina = 0;
    aggiunti = aggiunti.filter(function (f) { return f.properties.codice !== x.p.codice; }); salvaAggiunti();
    delete locali[x.p.codice]; salvaLocali();
    chiudi('detail'); caricaPresidi(ultimoFc || { features: [] }); statoUffici();
    toast('Postazione ' + x.p.codice + ' eliminata.');
  });

  var toastT;
  function toast(msg, ms) {
    var t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, ms || 4000);
  }

  // --- Dati ------------------------------------------------------------------
  function leggi(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' → ' + r.status);
      return r.json();
    });
  }
  function caricaDati(avvisa) {
    var esiti = { ok: 0, scartati: 0, cache: false };
    function locale(url) {
      return fetch(url, { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error(url + ' → ' + r.status);
        if (r.headers.get('X-Da-Cache') === '1') esiti.cache = true;
        return r.json();
      });
    }
    // APK: prima il sito (dati piu' recenti), poi l'ultima copia scaricata da questa
    // versione dell'app, infine i dati contenuti nel pacchetto.
    function daApk(url) {
      var k = 'gisfiera.remoto.' + CFG.versione + '.' + url;
      var ctl = ('AbortController' in window) ? new AbortController() : null;
      var t = setTimeout(function () { if (ctl) ctl.abort(); }, CFG.attesa);
      return fetch(CFG.remoto + url, { cache: 'no-cache', signal: ctl ? ctl.signal : undefined }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (d) {
        clearTimeout(t);
        try { localStorage.setItem(k, JSON.stringify(d)); } catch (e) { /* memoria piena */ }
        return d;
      }).catch(function () {
        clearTimeout(t); esiti.cache = true;
        var salvato = null;
        try { salvato = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { salvato = null; }
        function eta(d) { var v = d && (d.aggiornato || d.estratto), n = v ? Date.parse(v) : NaN; return isNaN(n) ? 0 : n; }
        return locale(url).then(function (pacchetto) {
          return (salvato && salvato.features && eta(salvato) >= eta(pacchetto)) ? salvato : pacchetto;
        }, function (err) { if (salvato && salvato.features) return salvato; throw err; });
      });
    }
    function uno(url, usa) {
      return (APK ? daApk(url) : locale(url)).then(function (d) { esiti.scartati += usa(d) || 0; esiti.ok++; })
        .catch(function (e) { console.error('Dati non caricati:', url, e); });
    }
    return Promise.all([uno(CFG.dati.padiglioni, disegnaPadiglioni), uno(CFG.dati.aree, disegnaAree), uno(CFG.dati.presidi, caricaPresidi)]).then(function () {
      if (esiti.ok < 3) toast(esiti.ok ? 'Una parte dei dati non è stata caricata.' : 'Dati non disponibili: file mancante o non leggibile.', 7000);
      else if (esiti.scartati) toast(esiti.scartati + ' elementi dei dati non validi sono stati ignorati.', 6000);
      else if (avvisa) toast(esiti.cache ? 'Rete non disponibile: mostro gli ultimi dati salvati.' : 'Dati aggiornati.');
    });
  }
  $('btn-update').addEventListener('click', function () { caricaDati(true); });
  $('btn-reset').addEventListener('click', function () { locali = {}; salvaLocali(); aggiorna(); toast('Stati della demo ripristinati.'); });

  // --- Rete ------------------------------------------------------------------
  function rete() {
    var on = navigator.onLine, n = $('net');
    n.textContent = on ? 'online' : 'offline'; n.classList.toggle('off', !on);
    if (!on && map.hasLayer(orto)) { map.removeLayer(orto); map.addLayer(osm); toast('Offline: l\'ortofoto non è disponibile, torno alla mappa.'); }
  }
  window.addEventListener('online', function () { rete(); caricaDati(false); });
  window.addEventListener('offline', rete);

  // --- Posizione (solo all'esterno) -------------------------------------------
  var io = null, cerchio = null, seguendo = false;
  function fermaPos() {
    map.stopLocate(); seguendo = false; $('btn-loc').classList.remove('on');
    if (io) { map.removeLayer(io); io = null; } if (cerchio) { map.removeLayer(cerchio); cerchio = null; }
  }
  $('btn-loc').addEventListener('click', function () {
    if (seguendo) { fermaPos(); return; }
    if (!('geolocation' in navigator)) { toast('Questo telefono non fornisce la posizione.'); return; }
    seguendo = true; $('btn-loc').classList.add('on');
    map.locate({ watch: true, enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
  });
  var primaPos = true;
  map.on('locationfound', function (e) {
    if (!seguendo) return;
    if (!L.latLngBounds(CFG.limiti).contains(e.latlng)) {
      fermaPos(); toast('Sei fuori dall\'area della mappa: la posizione non viene mostrata.', 6000); return;
    }
    if (!io) { io = L.marker(e.latlng, { icon: L.divIcon({ className: '', iconSize: [20, 20], iconAnchor: [10, 10], html: '<div class="me"></div>' }), interactive: false, zIndexOffset: 1000 }).addTo(map);
               cerchio = L.circle(e.latlng, { radius: e.accuracy, color: '#000C24', weight: 1, fillOpacity: 0.06, interactive: false }).addTo(map); primaPos = true; }
    io.setLatLng(e.latlng); cerchio.setLatLng(e.latlng).setRadius(e.accuracy);
    if (primaPos) {
      primaPos = false;
      map.panTo(e.latlng);
      if (e.accuracy > 40) toast('Posizione poco precisa (±' + Math.round(e.accuracy) + ' m): al chiuso il GPS non è affidabile.', 6000);
    }
  });
  map.on('locationerror', function (e) {
    fermaPos();
    toast(e.code === 1 ? 'Permesso di posizione negato. Puoi attivarlo dalle impostazioni del sito in Chrome.' : 'Posizione non disponibile in questo momento.', 6000);
  });

  // --- Offline ---------------------------------------------------------------
  // Nessun download anticipato dei tasselli: la policy di tile.openstreetmap.org lo vieta.
  // Offline restano sempre disponibili app, sagome, parcheggi, ingressi e presidi;
  // della mappa di base si rivedono solo le zone gia' guardate con la rete.
  function statoOffline(testo) { $('off-msg').textContent = testo; }
  if (APK) {
    statoOffline('App installata: sagome, parcheggi, ingressi e presidi sono nel telefono e funzionano senza rete.');
  } else if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(function () {
      statoOffline('Pronta per l\'uso senza rete: sagome, parcheggi, ingressi e presidi sono salvati sul telefono.');
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    });
  } else statoOffline('Questo browser non supporta l\'uso senza rete.');

  // --- Operatori e presenze --------------------------------------------------
  // L'elenco degli operatori lo caricano gli uffici da un file CSV e resta SOLO su questo
  // telefono (mai nel repository). Le presenze spuntate formano un registro locale che si
  // esporta in CSV e si invia, come i registri dell'app Segnalazioni.
  var K_OP = 'gisfiera.operatori.v1', K_PR = 'gisfiera.presenze.v1', K_WA = 'gisfiera.wa.v1';
  var ESITI = [{ id: 'presente', nome: 'Presente' }, { id: 'ritardo', nome: 'Ritardo' }, { id: 'assente', nome: 'Assente' }];
  var PONTE = (APK && window.AndroidGis) ? window.AndroidGis : null;
  // I nomi degli operatori vivono SOLO nell'app installata. Sul sito (pubblico, con la memoria del
  // browser condivisa con gli altri siti dello stesso indirizzo) la funzione e' spenta e ogni
  // elenco o registro rimasto da versioni precedenti viene cancellato.
  var NOMI = APK;
  // Piano operativo (Excel) e posizioni delle postazioni: solo nell'app installata
  var K_PIANO = 'gisfiera.piano.v1', K_PIANI = 'gisfiera.piani.v1', K_POS = 'gisfiera.posizioni.v1';
  var piani = [];                // i piani caricati: ognuno porta le sue postazioni
  var piano = null, luogoDi = {}, ignorate = [], giorni = [], posizioni = {}, giornoSel = '';
  if (!NOMI) {
    try { [K_OP, K_PR, K_WA, K_PIANO, K_PIANI].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { /* memoria non disponibile */ }
    $('uf-nomi').hidden = true; $('uf-solo-app').hidden = false; $('d-op').hidden = true;
  }
  function leggiK(k, vuoto) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? vuoto : v; } catch (e) { return vuoto; } }
  function scriviK(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Memoria del telefono piena: dato non salvato.', 6000); return false; } }
  var elenco = leggiK(K_OP, null);            // {file, caricato, righe:[{post, nome, turno}]}
  if (!elenco || !Array.isArray(elenco.righe)) elenco = { file: '', caricato: '', righe: [] };
  var presenze = leggiK(K_PR, []);            // [{giorno, ora, post, servizio, zona, operatore, turno, esito, nota}]
  if (!Array.isArray(presenze)) presenze = [];
  presenze = presenze.filter(function (r) { return r && typeof r === 'object' && typeof r.post === 'string' && typeof r.operatore === 'string'; });
  function due(n) { return (n < 10 ? '0' : '') + n; }
  function oggi() { var d = new Date(); return d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate()); }
  function adesso() { var d = new Date(); return due(d.getHours()) + ':' + due(d.getMinutes()); }
  function giornoIt(g) { var p = String(g).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : g; }
  // CSV: separatore ; , o tab; intestazioni: postazione (o codice/presidio), cognome, nome
  // (oppure operatore/nominativo), turno (o orario), facoltativo.
  function righeCsv(testo) {
    testo = String(testo).replace(/^﻿/, '');
    var prima = testo.split(/\r?\n/)[0] || '', sep = ';';
    if (prima.split('\t').length > prima.split(sep).length) sep = '\t';
    if (prima.split(',').length > prima.split(sep).length) sep = ',';
    var out = [], riga = [], campo = '', q = false;
    for (var i = 0; i < testo.length; i++) {
      var c = testo.charAt(i);
      if (q) { if (c === '"') { if (testo.charAt(i + 1) === '"') { campo += '"'; i++; } else q = false; } else campo += c; }
      else if (c === '"') q = true;
      else if (c === sep) { riga.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && testo.charAt(i + 1) === '\n') i++; riga.push(campo); campo = ''; out.push(riga); riga = []; }
      else campo += c;
    }
    riga.push(campo); out.push(riga);
    return out.filter(function (r) { return r.some(function (v) { return String(v).trim() !== ''; }); });
  }
  function leggiElenco(testo, nomeFile) {
    var r = righeCsv(testo);
    if (r.length < 2) throw new Error('Il file non contiene righe.');
    var h = r[0].map(function (v) { return norm(v).toLowerCase(); });
    function col() { for (var i = 0; i < arguments.length; i++) { var k = h.indexOf(arguments[i]); if (k >= 0) return k; } return -1; }
    var cp = col('postazione', 'codice', 'presidio', 'codice_presidio', 'spot'), cc = col('cognome'), cn = col('nome'),
        co = col('operatore', 'nominativo', 'addetto'), ct = col('turno', 'orario', 'orari');
    if (cp < 0 || (co < 0 && cc < 0 && cn < 0)) throw new Error('Servono le colonne "postazione" e "cognome"/"nome" (oppure "operatore").');
    var righe = [];
    r.slice(1).forEach(function (v) {
      var post = norm(v[cp]);
      var nome = (co >= 0 ? String(v[co] || '') : [cc >= 0 ? v[cc] : '', cn >= 0 ? v[cn] : ''].join(' ')).replace(/\s+/g, ' ').trim();
      if (!post || !nome) return;
      righe.push({ post: post.slice(0, 40), nome: nome.slice(0, 80), turno: ct >= 0 ? String(v[ct] || '').trim().slice(0, 40) : '' });
    });
    if (!righe.length) throw new Error('Nessuna riga valida nel file.');
    if (righe.length > 3000) throw new Error('Elenco troppo lungo (massimo 3000 righe).');
    return { file: String(nomeFile || '').slice(0, 80), caricato: new Date().toISOString(), righe: righe };
  }
  function operatoriDi(x) {
    if (x.p.piano) {
      if (!pianoAttivo()) return [];
      return piano.turni.filter(function (t) { return t.g === giornoSel && luogoDi[t.a] === x.p.codice; }).map(function (t) {
        return { post: x.p.codice, nome: t.n, turno: (t.da || '?') + '–' + (t.al || '?'), mans: t.a, giorno: giornoSel, vuoto: !t.n, avviso: t.nt };
      }).sort(function (a, b) { return a.turno.localeCompare(b.turno) || a.nome.localeCompare(b.nome); });
    }
    var c = norm(x.p.codice);
    return elenco.righe.filter(function (o) { return o.post === c; }).map(function (o) { return { post: o.post, nome: o.nome, turno: o.turno, giorno: oggi() }; });
  }
  // una registrazione per operatore, postazione, giorno e turno
  function registrazione(o) {
    for (var i = presenze.length - 1; i >= 0; i--) {
      var r = presenze[i];
      if (r.giorno === o.giorno && r.post === o.post && r.operatore === o.nome && (r.turno || '') === (o.turno || '')) return r;
    }
    return null;
  }
  function segna(x, o, esito, nota) {
    var r = registrazione(o);
    if (!r) { r = { giorno: o.giorno, post: o.post, operatore: o.nome, turno: o.turno || '' }; presenze.push(r); }
    if (r.esito !== esito || !r.ora) r.ora = adesso();      // l'ora si fissa quando si segna l'esito, non a ogni ritocco
    r.esito = esito; r.nota = String(nota || '').slice(0, 300);
    r.servizio = servizioDi(x.p).esteso; r.zona = String(x.p.zona || ''); r.turno = o.turno || ''; r.mans = o.mans || '';
    scriviK(K_PR, presenze); statoUffici();
    return r;
  }
  function aggiornaNota(r, nota) { r.nota = String(nota || '').slice(0, 300); scriviK(K_PR, presenze); }
  function togli(o) {
    var r = registrazione(o); if (!r) return;
    presenze.splice(presenze.indexOf(r), 1); scriviK(K_PR, presenze); statoUffici();
  }
  function messaggio(x, r) {
    var t = { presente: 'PRESENTE', ritardo: 'ARRIVO IN RITARDO', assente: 'ASSENTE' }[r.esito] || r.esito;
    return 'GIS Fiera – ' + giornoIt(r.giorno) + ' ore ' + r.ora + '\n' +
      'Postazione ' + x.p.codice + ' · ' + x.p.tipo + ' (' + (x.p.zona || '') + ')\n' +
      t + ': ' + r.operatore + (r.turno ? ' – turno ' + r.turno : '') + (r.nota ? '\nNota: ' + r.nota : '');
  }
  function apriEsterno(url) {
    if (PONTE) PONTE.apri(url); else window.open(url, '_blank', 'noopener');
  }
  function whatsapp(testo) {
    var num = String(leggiK(K_WA, '') || '').replace(/\D/g, '').replace(/^00/, '');
    if (/^3\d{8,9}$/.test(num)) num = '39' + num;      // cellulare italiano scritto senza prefisso
    apriEsterno('https://wa.me/' + num + '?text=' + encodeURIComponent(testo));
  }

  function disegnaOperatori(x) {
    var box = $('d-op'); box.textContent = '';
    if (!NOMI) return;
    var ops = operatoriDi(x);
    var tit = el('span', 'hint', (x.p.piano ? 'Turni del ' + giornoIt(giornoSel) : 'Operatori previsti') + (ops.length ? ' (' + ops.length + ')' : ''));
    box.appendChild(tit);
    if (x.p.piano) {
      if (giornoSel !== oggi()) box.appendChild(el('p', 'vuoto', 'Stai guardando un giorno diverso da oggi: le presenze che segni valgono per il ' + giornoIt(giornoSel) + '.'));
    } else {
      if (!elenco.righe.length) { box.appendChild(el('p', 'vuoto', pianoAttivo() ? 'Postazione aggiunta a mano: non è nel piano.' : 'Nessun elenco caricato. Gli uffici lo caricano dal Menu ☰.')); return; }
      if (!ops.length) { box.appendChild(el('p', 'vuoto', 'Nessun operatore assegnato a questa postazione nell\'elenco.')); return; }
    }
    ops.forEach(function (o) {
      if (o.vuoto) {
        var vc = el('div', 'op'); var vt = el('div', 'op-n', 'Turno non assegnato'); vt.appendChild(el('span', 'op-t', o.turno)); vc.appendChild(vt);
        if (o.mans && o.mans !== x.p.codice) vc.appendChild(el('div', 'op-m', o.mans));
        box.appendChild(vc); return;
      }
      var r = registrazione(o);
      var card = el('div', 'op' + (r ? ' ' + r.esito : ''));
      var testa = el('div', 'op-n', o.nome);
      if (o.turno) testa.appendChild(el('span', 'op-t', o.turno));
      card.appendChild(testa);
      if (o.mans && o.mans !== x.p.codice) card.appendChild(el('div', 'op-m', o.mans));
      card.appendChild(el('div', 'op-s', r ? ({ presente: 'Presente dalle ', ritardo: 'Arrivato in ritardo alle ', assente: 'Assente, segnato alle ' }[r.esito] + r.ora + (r.nota ? ' · ' + r.nota : '')) : 'Non ancora registrato'));
      var riga = el('div', 'chips set');
      ESITI.forEach(function (e) {
        var b = el('button', 'chip'); b.type = 'button'; b.textContent = e.nome;
        b.setAttribute('aria-pressed', String(!!r && r.esito === e.id));
        b.addEventListener('click', function () {
          if (r && r.esito === e.id) togli(o); else segna(x, o, e.id, e.id === 'presente' ? '' : (r ? r.nota : ''));
          disegnaOperatori(x); aggiornaElencoPresenze();
        });
        riga.appendChild(b);
      });
      card.appendChild(riga);
      if (r && r.esito !== 'presente') {
        var nota = document.createElement('input');
        nota.type = 'text'; nota.className = 'nota'; nota.maxLength = 300; nota.value = r.nota || '';
        nota.placeholder = r.esito === 'ritardo' ? 'Nota (es. arrivato alle 9:20, traffico)' : 'Nota (es. non si è presentato, avvisato alle 8:10)';
        nota.setAttribute('aria-label', 'Nota per ' + o.nome);
        nota.addEventListener('change', function () { aggiornaNota(r, nota.value); });
        card.appendChild(nota);
        var wa = el('button', 'act wa', 'Segnala su WhatsApp'); wa.type = 'button';
        wa.addEventListener('click', function () { aggiornaNota(r, nota.value); whatsapp(messaggio(x, r)); });
        card.appendChild(wa);
      }
      box.appendChild(card);
    });
  }
  function aggiornaElencoPresenze() { aggiorna(); }

  // --- Piano operativo ---------------------------------------------------------
  // la mappa lavora sull'unione dei piani caricati
  function unisci() {
    if (!piani.length) { piano = null; return; }
    var tutti = [], ev = {};
    piani.forEach(function (p) { p.turni.forEach(function (t) { tutti.push(t); }); (Array.isArray(p.eventi) ? p.eventi : []).forEach(function (e) { if (typeof e === 'string') ev[e] = 1; }); });
    piano = { turni: tutti, eventi: Object.keys(ev) };
  }
  function pianoAttivo() { return !!(NOMI && piano && Array.isArray(piano.turni) && piano.turni.length); }
  function preparaPiano() {
    luogoDi = {}; ignorate = []; giorni = [];
    if (!pianoAttivo()) return;
    var I = Piano.interpreta(piano.turni.map(function (t) { return t.a; }), piano.eventi || []);
    luogoDi = I.luogo; ignorate = I.ignorate.concat(I.forzate.filter(function (f) { return I.ignorate.indexOf(f) < 0; })).sort();
    var g = {}; piano.turni.forEach(function (t) { g[t.g] = 1; }); giorni = Object.keys(g).sort();
    if (giorni.indexOf(giornoSel) < 0) {
      var o = oggi(), dopo = giorni.filter(function (d) { return d >= o; });
      giornoSel = giorni.indexOf(o) >= 0 ? o : (dopo.length ? dopo[0] : giorni[giorni.length - 1]);
    }
  }
  function luoghiDelGiorno() {
    var per = {};
    piano.turni.forEach(function (t) {
      if (t.g !== giornoSel) return;
      var l = luogoDi[t.a]; if (!l) return;
      var o = per[l] || (per[l] = { luogo: l, turni: 0, zone: {}, da: '', al: '' });
      o.turni++; if (t.z) o.zone[t.z] = (o.zone[t.z] || 0) + 1;
      if (t.da && (!o.da || t.da < o.da)) o.da = t.da;
      if (t.al && (!o.al || t.al > o.al)) o.al = t.al;
    });
    return Object.keys(per).sort().map(function (l) {
      var o = per[l], z = Object.keys(o.zone).sort(function (a, b) { return o.zone[b] - o.zone[a]; })[0] || '';
      return { luogo: l, turni: o.turni, zona: z, orari: (o.da || '?') + '–' + (o.al || '?') };
    });
  }
  function tuttiILuoghi() { var s = {}; Object.keys(luogoDi).forEach(function (a) { s[luogoDi[a]] = 1; }); return Object.keys(s).sort(); }
  function barraGiorno() {
    var on = pianoAttivo();
    document.body.classList.toggle('con-piano', on);
    $('demo-t').hidden = on; $('giorni').hidden = !on;
    if (on) {
      var d = new Date(giornoSel + 'T12:00:00'), i = giorni.indexOf(giornoSel);
      $('g-lab').textContent = d.toLocaleDateString('it-IT', { weekday: 'short' }) + ' ' + giornoIt(giornoSel) + (giornoSel === oggi() ? ' · oggi' : '');
      $('g-prima').disabled = i <= 0; $('g-dopo').disabled = i < 0 || i >= giorni.length - 1;
    }
    map.invalidateSize();
  }
  function cambiaGiorno(passo) {
    var i = giorni.indexOf(giornoSel) + passo; if (i < 0 || i >= giorni.length) return;
    giornoSel = giorni[i]; chiudi('detail'); chiudi('area');
    caricaPresidi(ultimoFc || { features: [] }); barraGiorno();
  }
  $('g-prima').addEventListener('click', function () { cambiaGiorno(-1); });
  $('g-dopo').addEventListener('click', function () { cambiaGiorno(1); });
  if (NOMI) {
    piani = leggiK(K_PIANI, null);
    if (!Array.isArray(piani)) {                       // dalla versione con un solo piano
      var vecchio = leggiK(K_PIANO, null);
      piani = (vecchio && typeof vecchio === 'object' && Array.isArray(vecchio.turni)) ? [vecchio] : [];
      if (piani.length && scriviK(K_PIANI, piani)) { try { localStorage.removeItem(K_PIANO); } catch (e) { /* resta la copia vecchia */ } }
    }
    piani = piani.filter(function (p) { return p && typeof p === 'object' && Array.isArray(p.turni); });
    piani.forEach(function (p) {
      p.turni = p.turni.filter(function (t) { return t && typeof t.a === 'string' && typeof t.g === 'string' && typeof t.n === 'string'; });
      p.file = String(p.file || 'piano').slice(0, 80); p.foglio = String(p.foglio || '').slice(0, 60);
    });
    unisci();
    posizioni = leggiK(K_POS, {});
    if (!posizioni || typeof posizioni !== 'object' || Array.isArray(posizioni)) posizioni = {};
    preparaPiano();
  }
  function statoPiano() {
    if (!NOMI) return;
    var on = pianoAttivo(), txt = 'Nessun piano operativo caricato.';
    if (on) {
      var L = tuttiILuoghi(), posate = 0, mobili = 0, inArea = 0;
      L.forEach(function (l) { var p = ha(posizioni, l) ? posizioni[l] : null; if (p && p.fisso === false) mobili++; else if (p && num(p.lat)) posate++; else if (areaDi(l)) inArea++; });
      var nonLetti = {}; piani.forEach(function (p) { (p.ignorati || []).forEach(function (n) { nonLetti[n] = 1; }); });
      txt = (piani.length === 1 ? '1 piano caricato' : piani.length + ' piani caricati') + ' · ' + piano.turni.length + ' turni · ' + giorni.length + ' giorni (' +
        giornoIt(giorni[0]) + '–' + giornoIt(giorni[giorni.length - 1]) + ') · ' + L.length + ' postazioni: ' + inArea + ' in un\'area, ' + posate + ' con punto proprio, ' +
        (L.length - posate - mobili - inArea) + ' da assegnare, ' + mobili + ' senza punto fisso.' +
        (ignorate.length ? ' Parole ignorate nei nomi: ' + ignorate.join(', ') + '.' : '') +
        (Object.keys(nonLetti).length ? ' Fogli non letti: ' + Object.keys(nonLetti).join(', ') + '.' : '');
    }
    $('uf-piano').textContent = txt;
    var ul = $('uf-piani'); ul.textContent = '';
    piani.forEach(function (p, i) {
      var li = el('li'), t = el('span', 't', p.file);
      t.appendChild(el('span', 'z', (p.orig === 'p' ? 'dal pacchetto' + (p.reparto ? ' · ' + p.reparto : '') + ' · ' : 'caricato a mano · ') + (p.foglio ? 'foglio "' + p.foglio + '" · ' : '') + p.turni.length + ' turni' + (p.caricato ? ' · caricato il ' + new Date(p.caricato).toLocaleDateString('it-IT') : '')));
      li.appendChild(t);
      var b = el('button', 'lnk', 'Togli'); b.type = 'button'; b.setAttribute('aria-label', 'Togli il piano ' + p.file);
      var prima = 0;
      b.addEventListener('click', function () {
        if (Date.now() - prima > 4000) { prima = Date.now(); b.textContent = 'Conferma'; return; }
        piani.splice(i, 1); scriviK(K_PIANI, piani); dopoCambioPiani(); toast('Piano tolto: ' + p.file + '.');
      });
      li.appendChild(b); ul.appendChild(li);
    });
    $('btn-piano-via').disabled = !on;
    $('btn-pos-esporta').disabled = !Object.keys(posizioni).length;
  }
  $('btn-piano').addEventListener('click', function () { $('file-piano').click(); });
  function dopoCambioPiani() {
    unisci(); preparaPiano();
    Object.keys(PANNELLI).forEach(function (k) { if (k !== 'menu') chiudi(k); });
    caricaPresidi(ultimoFc || { features: [] }); barraGiorno(); statoUffici();
  }
  // Ogni file viene prima letto e riassunto; si carica solo dopo la conferma. Un piano con lo stesso
  // foglio di uno gia' presente lo aggiorna, altrimenti si aggiunge: ogni piano porta le sue postazioni.
  var arrivo = null;
  // --- Briefing giornaliero -----------------------------------------------------
  // Tre sezioni, ognuna con il suo documento da caricare (modello CSV):
  // A: note informative evento (una per area di servizio, solo nei giorni dell'evento)
  // B: briefing quotidiano controlli   ·   Info base: sempre valide
  var K_BR = 'gisfiera.briefing.v2', giornoBr = '', sezCarica = '';
  var SEZ = [
    { k: 'A', titolo: 'A · Note informative evento', vuoto: 'Nessuna nota evento per questo giorno.', modello: 'modello-note-evento.csv',
      righe: [['AREA', 'DAL', 'AL', 'TITOLO', 'TESTO'], ['Controlli', '14/12/2026', '16/12/2026', 'ESEMPIO – cancellare questa riga', 'Una riga per area di servizio: Controlli, Parcheggio, Accoglienza, Biglietteria, Guardaroba, Struttura. DAL e AL sono i giorni dell\'evento.']] },
    { k: 'B', titolo: 'B · Briefing quotidiano controlli', vuoto: 'Nessun briefing controlli per questo giorno.', modello: 'modello-briefing-controlli.csv',
      righe: [['DATA', 'TITOLO', 'TESTO'], ['14/12/2026', 'ESEMPIO – cancellare questa riga', 'Una riga per ogni indicazione del giorno. Niente nomi: ruoli e postazioni.']] },
    { k: 'I', titolo: 'Info base', vuoto: 'Nessuna info base caricata.', modello: 'modello-info-base.csv',
      righe: [['TITOLO', 'TESTO'], ['ESEMPIO – cancellare questa riga', 'Informazioni sempre valide: numeri utili, regole generali, procedure.']] }
  ];
  var brief = leggiK(K_BR, null);
  if (!brief || typeof brief !== 'object' || Array.isArray(brief)) brief = {};
  SEZ.forEach(function (z) {
    var d = brief[z.k];
    if (!d || typeof d !== 'object' || !Array.isArray(d.voci)) { delete brief[z.k]; return; }
    d.voci = d.voci.filter(function (v) { return v && typeof v.x === 'string'; }); d.file = String(d.file || '').slice(0, 80);
  });
  function vale(v, g) { return (!v.dal || v.dal <= g) && (!v.al || v.al >= g); }
  function servizioDaTesto(t) {
    var n = piatto(t);
    if (/ PARCHEGGI\w* /.test(n)) return 'parcheggio';
    if (/ GUARDAROB\w* /.test(n)) return 'guardaroba';
    if (/ BIGLIETT\w* /.test(n)) return 'biglietteria';
    if (/ ACCOGLIENZ\w* /.test(n)) return 'accoglienza';
    if (/ CONTROLL\w* /.test(n)) return 'controlli';
    if (/ STRUTTUR\w* /.test(n)) return 'struttura';
    return '';
  }
  function quando(v) { return !v.dal ? '' : (v.dal === v.al ? giornoIt(v.dal) : 'dal ' + giornoIt(v.dal) + ' al ' + giornoIt(v.al)); }
  // nella scheda le voci sono righe da toccare: il testo si apre in una finestra
  function voceBr(v, sezione, area, conData) {
    var b = el('button', 'bv'); b.type = 'button';
    b.appendChild(el('span', 't', v.t || (v.x.length > 70 ? v.x.slice(0, 70).replace(/\s+\S*$/, '') + '…' : v.x)));
    var sotto = [conData ? quando(v) : '', v.t && v.x ? (v.x.length > 60 ? v.x.slice(0, 60).replace(/\s+\S*$/, '') + '…' : v.x).replace(/\n/g, ' ') : ''].filter(Boolean).join(' · ');
    if (sotto) b.appendChild(el('span', 'z', sotto));
    b.appendChild(el('span', 'v', '›'));
    b.addEventListener('click', function () { apriFinestra(v, sezione, area); });
    return b;
  }
  var finDa = null;
  function apriFinestra(v, sezione, area) {
    finDa = document.activeElement;
    $('f-sez').textContent = sezione + (area ? ' · ' + area : '');
    $('f-tit').textContent = v.t || ''; $('f-tit').hidden = !v.t;
    $('f-quando').textContent = quando(v); $('f-quando').hidden = !v.dal;
    $('f-testo').textContent = v.x || '';
    $('fin').hidden = false; $('f-corpo').scrollTop = 0; $('f-chiudi').focus();
  }
  function chiudiFinestra() { if ($('fin').hidden) return; $('fin').hidden = true; if (finDa && finDa.focus) { try { finDa.focus(); } catch (e) { /* elemento non piu' presente */ } } finDa = null; }
  $('f-chiudi').addEventListener('click', chiudiFinestra);
  $('f-ok').addEventListener('click', chiudiFinestra);
  $('fin').addEventListener('click', function (e) { if (e.target === $('fin')) chiudiFinestra(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') chiudiFinestra(); });
  function spostaGiorno(g, passo) { var d = new Date(g + 'T12:00:00'); d.setDate(d.getDate() + passo); return d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate()); }
  function apriBriefing(tieniGiorno) {
    if (!tieniGiorno || !giornoBr) giornoBr = giornoAree();
    var g = giornoBr, box = $('b-body'); box.textContent = '';
    $('b-lab').textContent = new Date(g + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short' }) + ' ' + giornoIt(g) + (g === oggi() ? ' · oggi' : '');
    SEZ.forEach(function (z) {
      var doc = brief[z.k] || null, voci = doc ? doc.voci.filter(function (v) { return vale(v, g); }) : [];
      var tit = el('h3', 'sez', z.titolo); tit.id = 'b-sez-' + z.k; box.appendChild(tit);
      if (!voci.length) box.appendChild(el('p', 'hint', doc ? z.vuoto : 'Nessun documento caricato (si carica dal Menu).'));
      else if (z.k === 'A') {
        var ordine = CFG.servizi.map(function (s) { return s.id; }).concat(['']), gruppi = {};
        voci.forEach(function (v) { var k = servizioDaTesto(v.a); (gruppi[k] || (gruppi[k] = [])).push(v); });
        ordine.forEach(function (k) {
          if (!gruppi[k]) return;
          var h = el('div', 'as-h'), S = k ? SERVIZIO[k] : null;
          if (S) h.appendChild(el('span', 'sg', S.sigla));
          h.appendChild(el('span', 'as-n', S ? S.esteso : 'Tutte le aree'));
          box.appendChild(h);
          gruppi[k].forEach(function (v) { box.appendChild(voceBr(v, z.titolo, S ? S.esteso : (v.a || 'Tutte le aree'), true)); });
        });
      } else voci.forEach(function (v) { box.appendChild(voceBr(v, z.titolo, '', false)); });
    });
    var salti = $('b-salti'); salti.textContent = '';
    SEZ.forEach(function (z) {
      var n = brief[z.k] ? brief[z.k].voci.filter(function (v) { return vale(v, g); }).length : 0;
      var c = el('button', 'chip'); c.type = 'button';
      c.appendChild(document.createTextNode(z.k === 'A' ? 'A · Note evento ' : (z.k === 'B' ? 'B · Controlli ' : 'Info base ')));
      c.appendChild(el('b', null, n));
      c.addEventListener('click', function () { var t = $('b-sez-' + z.k); if (t) $('brief').scrollTop = Math.max(0, t.offsetTop - 150); });
      salti.appendChild(c);
    });
    apri('brief');
  }
  // il caricamento dei documenti sta solo nel Menu
  function menuBriefing() {
    var box = $('uf-brief'); box.textContent = '';
    SEZ.forEach(function (z) {
      var doc = brief[z.k] || null, f = el('div', 'b-f');
      f.appendChild(el('p', 'b-t', z.titolo));
      f.appendChild(el('p', 'hint', doc ? (doc.orig === 'p' ? 'Dal pacchetto · ' : 'Caricato a mano · ') + doc.file + ' · caricato il ' + new Date(doc.caricato).toLocaleDateString('it-IT') + ' · ' + doc.voci.length + (doc.voci.length === 1 ? ' voce' : ' voci') : 'Nessun documento caricato.'));
      var c = el('button', 'act' + (doc ? ' sec' : ''), doc ? 'Sostituisci il documento' : 'Carica il documento'); c.type = 'button';
      c.addEventListener('click', function () { sezCarica = z.k; $('file-brief').click(); });
      f.appendChild(c);
      var riga = el('div', 'b-b'), m = el('button', 'lnk', 'Modello CSV'); m.type = 'button';
      m.addEventListener('click', function () { consegna(z.modello, z.righe); });
      riga.appendChild(m);
      if (doc) {
        var t = el('button', 'lnk', 'Togli'), prima = 0; t.type = 'button';
        t.addEventListener('click', function () {
          if (Date.now() - prima > 4000) { prima = Date.now(); t.textContent = 'Conferma'; return; }
          delete brief[z.k]; scriviK(K_BR, brief); menuBriefing(); toast('Documento tolto da questo telefono.');
        });
        riga.appendChild(t);
      }
      f.appendChild(riga); box.appendChild(f);
    });
  }
  menuBriefing();
  // un CSV del briefing: la sezione si capisce dalle colonne, se non e' gia' stata scelta
  function vociDaCsv(righe, forzata) { return Pacchetto.briefingDaTabella(righe, forzata); }
  function salvaBriefing(parti, nome, mostra) {
    var prima = JSON.stringify(brief), quando = new Date().toISOString(), n = 0;
    Object.keys(parti).forEach(function (k) { brief[k] = { file: nome, caricato: quando, voci: parti[k] }; n += parti[k].length; });
    if (!scriviK(K_BR, brief)) { brief = JSON.parse(prima); return; }
    menuBriefing(); if (mostra) apriBriefing(true);
    toast('Briefing caricato: ' + n + (n === 1 ? ' voce.' : ' voci.'), 6000);
  }
  function nomeSez(k) { return SEZ.filter(function (z) { return z.k === k; })[0].titolo; }
  function riceviBriefing(parti, nomeFile, conferma) {
    var nome = String(nomeFile || 'briefing').replace(/[\u0000-\u001F]/g, '').slice(0, 80), chiavi = Object.keys(parti).filter(function (k) { return ['A', 'B', 'I'].indexOf(k) >= 0; });
    var pulite = {}; chiavi.forEach(function (k) { pulite[k] = parti[k]; });
    if (!chiavi.length || !chiavi.some(function (k) { return pulite[k].length; })) { toast('Nel file non ci sono voci da caricare (le righe di esempio non contano).', 8000); return; }
    if (!conferma) { salvaBriefing(pulite, nome, false); return; }
    Object.keys(PANNELLI).forEach(function (k) { chiudi(k); });
    arrivo = { brief: pulite, nome: nome };
    $('ar-titolo').textContent = 'Briefing ricevuto';
    $('ar-nome').textContent = nome;
    $('ar-nota').textContent = chiavi.map(function (k) { return nomeSez(k) + ': ' + pulite[k].length + (pulite[k].length === 1 ? ' voce' : ' voci') + (brief[k] ? ' (sostituisce ' + brief[k].file + ')' : ''); }).join(' · ') + '.';
    $('ar-si').textContent = 'Carica il briefing'; $('ar-agg').hidden = true;
    apri('arrivo');
  }
  // un file ricevuto puo' essere un briefing (CSV, o Excel con la colonna SEZIONE) o un piano: si riconosce da solo
  function esaminaFile(buf, nomeFile, forzata, conferma) {
    var b = new Uint8Array(buf);
    if (Pacchetto.ePacchetto(b)) { riceviPacchetto(b); return Promise.resolve(); }
    if (!(b[0] === 0x50 && b[1] === 0x4B)) {                    // non e' un Excel: CSV del briefing
      try { riceviBriefing(vociDaCsv(righeCsv(decodifica(buf)), forzata), nomeFile, conferma); }
      catch (err) { toast('File non caricato. ' + (err && err.message ? err.message : ''), 9000); }
      return Promise.resolve();
    }
    return Piano.leggiBriefing(buf).then(function (r) {
      if (!r) {
        if (NOMI && !forzata) return esaminaPiano(buf, nomeFile);
        toast('Nel file non c\'è un foglio di briefing (colonne SEZIONE e TESTO): usa il modello CSV della sezione.', 9000); return;
      }
      var parti = {}; r.voci.forEach(function (v) { (parti[v.s] || (parti[v.s] = [])).push(v); });
      riceviBriefing(parti, nomeFile, conferma);
    }).catch(function (err) { toast('File non leggibile. ' + (err && err.message ? err.message : ''), 9000); });
  }
  $('btn-brief').addEventListener('click', function () { if ($('brief').hidden) apriBriefing(false); else chiudi('brief'); });
  $('b-prima').addEventListener('click', function () { giornoBr = spostaGiorno(giornoBr, -1); apriBriefing(true); });
  $('b-dopo').addEventListener('click', function () { giornoBr = spostaGiorno(giornoBr, 1); apriBriefing(true); });
  $('file-brief').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0], k = sezCarica; if (!f) return;
    if (f.size > 25 * 1024 * 1024) { toast('File troppo grande (massimo 25 MB).'); e.target.value = ''; return; }
    var rd = new FileReader();
    rd.onerror = function () { toast('Il file non si legge.'); e.target.value = ''; };
    rd.onload = function () { e.target.value = ''; esaminaFile(rd.result, f.name, k, false); };
    rd.readAsArrayBuffer(f);
  });

  function esaminaPiano(buf, nomeFile) {
    return Piano.leggiXlsx(buf).then(function (p) {
      var nome = String(nomeFile || 'piano.xlsx').replace(/[\u0000-\u001F]/g, '').slice(0, 80);
      var bozzaP = { file: nome, foglio: String(p.foglio).trim().slice(0, 60), caricato: new Date().toISOString(), turni: p.turni,
                     eventi: (p.eventi || []).map(function (e) { return String(e).slice(0, 30); }).slice(0, 40),
                     ignorati: p.fogliIgnorati.map(function (n) { return String(n).trim().slice(0, 40); }).slice(0, 20) };
      var gg = {}; p.turni.forEach(function (t) { gg[t.g] = 1; }); gg = Object.keys(gg).sort();
      var aa = {}; p.turni.forEach(function (t) { aa[t.a] = 1; });
      var uguale = -1;
      piani.forEach(function (q, i) { if (uguale < 0 && norm(q.foglio) === norm(bozzaP.foglio) && bozzaP.foglio) uguale = i; });
      arrivo = { piano: bozzaP, uguale: uguale };
      $('ar-titolo').textContent = 'Piano ricevuto';
      $('ar-nome').textContent = nome;
      $('ar-nota').textContent = 'Foglio "' + bozzaP.foglio + '" · ' + p.turni.length + ' turni · ' + Object.keys(aa).length + ' nomi di postazione · dal ' +
        giornoIt(gg[0]) + ' al ' + giornoIt(gg[gg.length - 1]) + '. ' +
        (uguale >= 0 ? 'Sul telefono c\'è già un piano con lo stesso foglio (' + piani[uguale].file + ').'
                     : (piani.length ? 'Si aggiunge ai ' + piani.length + ' già caricati.' : 'È il primo piano su questo telefono.')) +
        ' Posizioni delle postazioni e registro delle presenze restano.';
      $('ar-si').textContent = uguale >= 0 ? 'Aggiorna il piano esistente' : 'Aggiungi questo piano';
      $('ar-agg').hidden = uguale < 0;
      Object.keys(PANNELLI).forEach(function (k) { chiudi(k); });
      arrivo = { piano: bozzaP, uguale: uguale };
      apri('arrivo');
    }).catch(function (err) { toast('Piano non leggibile. ' + (err && err.message ? err.message : ''), 9000); });
  }
  function confermaPiano(sostituisci) {
    var a = arrivo; arrivo = null; chiudi('arrivo'); if (!a) return;
    if (a.pacc) { applicaPacchetto(a.pacc); return; }
    if (a.brief) { salvaBriefing(a.brief, a.nome, true); return; }
    var prima = piani.slice();
    if (sostituisci && a.uguale >= 0 && a.uguale < piani.length) piani[a.uguale] = a.piano;
    else { if (piani.length >= 12) { toast('Troppi piani sul telefono (massimo 12): togline uno dal Menu.', 8000); return; } piani.push(a.piano); }
    if (!scriviK(K_PIANI, piani)) { piani = prima; return; }
    filtro.servizio = ''; dopoCambioPiani(); chiudi('menu');
    var L = tuttiILuoghi(), mancano = L.filter(function (l) { return !ha(posizioni, l) && !areaDi(l); }).length;
    toast((sostituisci && a.uguale >= 0 ? 'Piano aggiornato: ' : 'Piano aggiunto: ') + a.piano.turni.length + ' turni. In tutto ' + L.length + ' postazioni' +
      (mancano ? ', ' + mancano + ' da assegnare a un\'area (aprile da Elenco).' : '.'), 9000);
  }
  $('ar-si').addEventListener('click', function () { confermaPiano(true); });
  $('ar-agg').addEventListener('click', function () { confermaPiano(false); });
  $('ar-no').addEventListener('click', function () { arrivo = null; chiudi('arrivo'); toast('Piano non caricato.'); });
  $('file-piano').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    if (f.size > 25 * 1024 * 1024) { toast('File troppo grande (massimo 25 MB).'); e.target.value = ''; return; }
    var rd = new FileReader();
    rd.onerror = function () { toast('Il file non si legge.'); e.target.value = ''; };
    rd.onload = function () { e.target.value = ''; esaminaFile(rd.result, f.name, '', true); };
    rd.readAsArrayBuffer(f);
  });
  // "Apri con GIS Fiera": un piano ricevuto su WhatsApp o per posta arriva qui dal guscio Android.
  // --- Pacchetto cifrato dell'ufficio -------------------------------------------
  // Un solo file con piani, posizioni e briefing. Si apre con la chiave scelta dall'ufficio,
  // che si inserisce una volta: sul telefono resta la chiave ricavata, non la frase.
  var K_CH = 'gisfiera.chiave.v2', K_PACC = 'gisfiera.pacchetto.v1', inAttesa = null;
  try { localStorage.removeItem('gisfiera.chiave.v1'); } catch (e) { /* formato precedente */ }
  // sul telefono resta la chiave ricavata (non la frase), insieme al sale del PC che l'ha generata e alla sua impronta
  function chiaveTenuta() {
    var o = leggiK(K_CH, null);
    return (o && typeof o.s === 'string' && typeof o.k === 'string') ? o : null;
  }
  function chiaveSalvata(saleB64) {
    var o = chiaveTenuta(); if (!o || o.s !== saleB64) return null;
    try { var b = Pacchetto.daB64(o.k); return b.length === 32 ? b : null; } catch (e) { return null; }
  }
  function quandoIt(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('it-IT') + ' alle ' + due(d.getHours()) + ':' + due(d.getMinutes()); }
  function chiediChiave(bytes, messaggio) {
    Object.keys(PANNELLI).forEach(function (k) { chiudi(k); });
    inAttesa = bytes;
    $('ch-msg').textContent = messaggio || 'Per aprire il pacchetto serve la chiave data dall\'ufficio. Si inserisce una volta sola.';
    $('ch-frase').value = ''; apri('chiave'); $('ch-frase').focus();
  }
  function riceviPacchetto(bytes) {
    if (!NOMI) { toast('Il pacchetto si apre solo nell\'app installata sul telefono.', 8000); return; }
    if (Pacchetto.eVecchio(bytes)) { toast('Pacchetto di un formato precedente: va rifatto con il programma d\'ufficio aggiornato.', 9000); return; }
    var sale = Pacchetto.saleDi(bytes), k = sale ? chiaveSalvata(Pacchetto.b64(sale)) : null;
    if (!k) { chiediChiave(bytes, chiaveTenuta() ? 'Questo pacchetto è stato chiuso con una chiave diversa da quella salvata sul telefono (chiave cambiata, o un altro PC). Inserisci la chiave data dall\'ufficio.' : ''); return; }
    Pacchetto.apri(bytes, k).then(mostraPacchetto, function (err) {
      if (err && err.chiave) chiediChiave(bytes, 'La chiave salvata su questo telefono non apre il pacchetto: l\'ufficio potrebbe averla cambiata, oppure il file è danneggiato. Inserisci la chiave o fatti rimandare il pacchetto.');
      else toast('Pacchetto non aperto. ' + (err && err.message ? err.message : ''), 9000);
    });
  }
  $('ch-ok').addEventListener('click', function () {
    var frase = $('ch-frase').value, bytes = inAttesa, b = $('ch-ok');
    if (!bytes) { chiudi('chiave'); return; }
    var sale = Pacchetto.saleDi(bytes);
    b.disabled = true; $('ch-msg').textContent = 'Controllo la chiave…';
    Pacchetto.chiaveDa(frase, sale).then(function (k) {
      // la chiave si salva solo se apre davvero il pacchetto: una frase sbagliata non resta sul telefono
      return Pacchetto.apri(bytes, k).then(function (o) { return Pacchetto.improntaDi(k).then(function (i) { return { k: k, o: o, i: i }; }); });
    }).then(function (r) {
      b.disabled = false;
      if (!scriviK(K_CH, { s: Pacchetto.b64(sale), k: Pacchetto.b64(r.k), i: r.i })) toast('La chiave non si è potuta salvare: andrà inserita di nuovo.');
      chiudi('chiave'); statoUffici(); mostraPacchetto(r.o);
    }, function (err) {
      b.disabled = false;
      $('ch-msg').textContent = (err && err.chiave) ? 'Chiave non corretta: il pacchetto non si apre. Controlla maiuscole e spazi.' : ((err && err.message) || 'Chiave non valida.');
    });
  });
  $('ch-no').addEventListener('click', function () { chiudi('chiave'); });
  dueTocchi($('btn-chiave-via'), 'chiave', 'Togli la chiave da questo telefono', function () {
    try { localStorage.removeItem(K_CH); } catch (e) { /* memoria non disponibile */ }
    statoUffici(); toast('Chiave tolta: al prossimo pacchetto andrà inserita di nuovo.', 7000);
  });
  function norm0(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase(); }
  function mostraPacchetto(o) {
    var pp = Array.isArray(o.piani) ? o.piani : [], br = (o.briefing && typeof o.briefing === 'object') ? o.briefing : {}, turni = 0, voci = 0;
    pp.forEach(function (p) { if (p && Array.isArray(p.turni)) turni += p.turni.length; });
    ['A', 'B', 'I'].forEach(function (k) { if (br[k] && Array.isArray(br[k].voci)) voci += br[k].voci.length; });
    var nPos = (o.posizioni && typeof o.posizioni === 'object') ? Object.keys(o.posizioni).length : 0;
    var rep = (Array.isArray(o.reparti) ? o.reparti : []).filter(function (r) { return typeof r === 'string'; }).map(function (r) { return testo(r, 40); }).slice(0, 5);
    var ora = leggiK(K_PACC, null), vecchio = ora && typeof ora.creato === 'string' && typeof o.creato === 'string' && o.creato < ora.creato;
    var mancano = (ora && Array.isArray(ora.reparti) ? ora.reparti : []).filter(function (r) { return rep.indexOf(r) < 0; });
    // quello che e' stato caricato a mano su questo telefono resta
    var fogli = {}; pp.forEach(function (p) { if (p) fogli[norm0(p.foglio)] = 1; });
    var aMano = piani.filter(function (p) { return p.orig !== 'p' && !fogli[norm0(p.foglio)]; }).length;
    var docMano = ['A', 'B', 'I'].filter(function (k) { return brief[k] && brief[k].orig !== 'p' && !(br[k] && Array.isArray(br[k].voci)); }).length;
    Object.keys(PANNELLI).forEach(function (k) { chiudi(k); });
    arrivo = { pacc: o };
    $('ar-titolo').textContent = 'Pacchetto ricevuto';
    $('ar-nome').textContent = 'Pacchetto n. ' + (parseInt(o.numero, 10) || '?') + ' · preparato il ' + quandoIt(o.creato);
    $('ar-nota').textContent = (vecchio ? 'ATTENZIONE: è più vecchio di quello già caricato su questo telefono (n. ' + ora.numero + ' del ' + quandoIt(ora.creato) + '). ' : '') +
      (mancano.length ? 'ATTENZIONE: rispetto al pacchetto precedente manca ' + (mancano.length === 1 ? 'il reparto ' : 'i reparti ') + mancano.join(', ') + ': i suoi piani verranno tolti. ' : '') +
      (rep.length ? 'Reparti: ' + rep.join(', ') + '. ' : '') +
      'Contiene ' + pp.length + (pp.length === 1 ? ' piano' : ' piani') + ' (' + turni + ' turni), ' + voci + ' voci di briefing' + (nPos ? ', ' + nPos + ' postazioni assegnate' : '') +
      '. Sostituisce ciò che era arrivato con il pacchetto precedente. Restano su questo telefono: ' +
      (aMano ? aMano + (aMano === 1 ? ' piano caricato' : ' piani caricati') + ' a mano, ' : '') + (docMano ? (docMano === 1 ? '1 documento di briefing caricato' : docMano + ' documenti di briefing caricati') + ' a mano, ' : '') +
      'le posizioni messe a mano, il registro delle presenze e i punti aggiunti.';
    $('ar-si').textContent = vecchio ? 'Carica comunque' : 'Carica il pacchetto'; $('ar-agg').hidden = true;
    apri('arrivo');
  }
  function testo(v, max) { return String(v == null ? '' : v).slice(0, max); }
  function applicaPacchetto(o) {
    // quello che arriva si controlla campo per campo, come per i file caricati a mano
    var dalPacc = (Array.isArray(o.piani) ? o.piani : []).slice(0, 12).filter(function (p) { return p && typeof p === 'object' && Array.isArray(p.turni); }).map(function (p) {
      return { orig: 'p', file: testo(p.file || 'piano', 80), foglio: testo(p.foglio, 60), reparto: testo(p.reparto, 40), caricato: testo(p.caricato, 30),
               turni: p.turni.filter(function (t) { return t && typeof t.a === 'string' && typeof t.g === 'string' && typeof t.n === 'string'; }).map(function (t) {
                 return { a: testo(t.a, 120), z: testo(t.z, 40), g: testo(t.g, 10), da: testo(t.da, 5), al: testo(t.al, 5), n: testo(t.n, 80), nt: testo(t.nt, 120) }; }),
               eventi: (Array.isArray(p.eventi) ? p.eventi : []).filter(function (e) { return typeof e === 'string'; }).map(function (e) { return testo(e, 30); }).slice(0, 40),
               ignorati: (Array.isArray(p.ignorati) ? p.ignorati : []).map(function (n) { return testo(n, 40); }).slice(0, 20) };
    });
    // i piani caricati a mano restano, tranne quelli che il pacchetto porta gia' (stesso foglio)
    var fogli = {}; dalPacc.forEach(function (p) { fogli[norm0(p.foglio)] = 1; });
    var aMano = piani.filter(function (p) { return p.orig !== 'p' && !fogli[norm0(p.foglio)]; });
    var nuovi = dalPacc.concat(aMano).slice(0, 12);
    var nb = {}, bo = (o.briefing && typeof o.briefing === 'object') ? o.briefing : {};
    ['A', 'B', 'I'].forEach(function (k) {
      var d = bo[k];
      if (!d || !Array.isArray(d.voci)) { if (brief[k] && brief[k].orig !== 'p') nb[k] = brief[k]; return; }       // sezione assente nel pacchetto: resta quella caricata a mano
      nb[k] = { orig: 'p', file: testo(d.file || 'pacchetto', 80), caricato: testo(d.caricato || o.creato, 30), voci: d.voci.filter(function (v) { return v && typeof v.x === 'string'; }).slice(0, 500).map(function (v) {
        return { s: k, a: testo(v.a, 60), dal: testo(v.dal, 10), al: testo(v.al, 10), t: testo(v.t, 120), x: testo(v.x, 4000) }; }) };
    });
    // posizioni: quelle messe a mano sul telefono restano; quelle del pacchetto precedente si sostituiscono con le nuove
    var np = {}, tenute = 0, po = (o.posizioni && typeof o.posizioni === 'object' && !Array.isArray(o.posizioni)) ? o.posizioni : {}, lim = L.latLngBounds(CFG.limiti);
    Object.keys(posizioni).forEach(function (l) { if (!posizioni[l] || posizioni[l].p !== 1) np[l] = posizioni[l]; });
    Object.keys(po).slice(0, 2000).forEach(function (l) {
      var v = po[l], nome = Piano.pulisci(l); if (!v || typeof v !== 'object' || !nome || nome === '__PROTO__') return;
      if (ha(np, nome)) { tenute++; return; }
      var x = { p: 1, servizio: ha(SERVIZIO, v.servizio) ? v.servizio : '' };
      if (v.fisso === false) x.fisso = false;
      else if (num(v.lat) && num(v.lon) && lim.contains([v.lat, v.lon])) { x.lat = +(+v.lat).toFixed(6); x.lon = +(+v.lon).toFixed(6); x.fisso = true; }
      if (typeof v.area === 'string' && ha(areaPer, v.area)) x.area = v.area;
      np[nome] = x;
    });
    var prima = { piani: piani, brief: brief };
    if (!scriviK(K_PIANI, nuovi)) return;
    if (!scriviK(K_BR, nb) || !scriviK(K_POS, np)) { scriviK(K_PIANI, prima.piani); scriviK(K_BR, prima.brief); return; }
    piani = nuovi; brief = nb; posizioni = np;
    scriviK(K_PACC, { numero: parseInt(o.numero, 10) || 0, creato: testo(o.creato, 30), caricato: new Date().toISOString(),
                      reparti: (Array.isArray(o.reparti) ? o.reparti : []).filter(function (r) { return typeof r === 'string'; }).map(function (r) { return testo(r, 40); }).slice(0, 5) });
    giornoSel = ''; filtro.servizio = ''; dopoCambioPiani(); menuBriefing(); chiudi('menu');
    var Lg = tuttiILuoghi(), mancano = Lg.filter(function (l) { return !ha(posizioni, l) && !areaDi(l); }).length;
    toast('Pacchetto n. ' + (parseInt(o.numero, 10) || '?') + ' caricato: ' + piani.length + (piani.length === 1 ? ' piano' : ' piani') + (aMano.length ? ' (' + aMano.length + ' a mano)' : '') + ', ' + Lg.length + ' postazioni' +
      (tenute ? ', ' + tenute + ' posizioni del telefono mantenute' : '') + (mancano ? ', ' + mancano + ' da assegnare a un\'area.' : '.'), 9000);
  }
  function statoPacchetto() {
    if (!NOMI) return;
    var p = leggiK(K_PACC, null), k = chiaveTenuta();
    $('uf-pacc').textContent = (p && p.creato ? 'Ultimo pacchetto: n. ' + p.numero + ' · preparato il ' + quandoIt(p.creato) + ' · caricato il ' + quandoIt(p.caricato) +
      (Array.isArray(p.reparti) && p.reparti.length ? ' · reparti: ' + p.reparti.join(', ') : '') + '.' : 'Nessun pacchetto dell\'ufficio caricato.') +
      ' Chiave: ' + (k ? 'presente' + (k.i ? ', impronta ' + k.i + ' (la stessa che si legge sul PC dell\'ufficio).' : '.') : 'si inserisce all\'apertura del primo pacchetto.');
    $('btn-chiave-via').hidden = !k;
  }

  window.gisFileInArrivo = function () {
    if (!NOMI || !PONTE || typeof PONTE.prendiFileInArrivo !== 'function') return;
    var nome = '', b64 = '';
    try { nome = String(PONTE.nomeFileInArrivo() || 'piano.xlsx'); b64 = String(PONTE.prendiFileInArrivo() || ''); } catch (e) { return; }
    if (!b64) return;
    var bin;
    try { bin = atob(b64); } catch (e) { toast('Il file ricevuto non si legge.'); return; }
    var buf = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    esaminaFile(buf.buffer, nome, '', true);
  };
  $('btn-pos-esporta').addEventListener('click', function () {
    consegna('posizioni-postazioni-' + oggi() + '.csv', [['Postazione', 'Servizio', 'Area', 'Latitudine', 'Longitudine', 'Punto fisso']].concat(
      Object.keys(posizioni).sort().map(function (l) { var p = posizioni[l];
        return [l, p.servizio || '', p.area || '', num(p.lat) ? String(p.lat).replace('.', ',') : '', num(p.lon) ? String(p.lon).replace('.', ',') : '', p.fisso === false ? 'NO' : 'SI']; })));
  });
  $('btn-pos-carica').addEventListener('click', function () { $('file-pos').click(); });
  $('file-pos').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    if (f.size > 1024 * 1024) { toast('File troppo grande (massimo 1 MB).'); e.target.value = ''; return; }
    var rd = new FileReader();
    rd.onerror = function () { toast('Il file non si legge.'); e.target.value = ''; };
    rd.onload = function () {
      e.target.value = '';
      try {
        var aree = {}, serv = {}; Object.keys(areaPer).forEach(function (k) { aree[k] = 1; }); Object.keys(SERVIZIO).forEach(function (k) { serv[k] = 1; });
        var letto = Pacchetto.posizioniDaTabella(righeCsv(decodifica(rd.result)), { aree: aree, servizi: serv, limiti: CFG.limiti }), n = letto.righe;
        Object.keys(letto.posizioni).forEach(function (l) { posizioni[l] = letto.posizioni[l]; });
        scriviK(K_POS, posizioni);
        caricaPresidi(ultimoFc || { features: [] }); statoUffici();
        toast('Posizioni caricate: ' + n + '.');
      } catch (err) { toast('Posizioni non caricate. ' + err.message, 8000); }
    };
    rd.readAsArrayBuffer(f);
  });

  // -- parte degli uffici (Menu) --
  function statoUffici() {
    $('uf-elenco').textContent = elenco.righe.length
      ? 'Elenco: ' + elenco.righe.length + ' operatori' + (elenco.file ? ' · ' + elenco.file : '') + (elenco.caricato ? ' · caricato il ' + new Date(elenco.caricato).toLocaleDateString('it-IT') : '')
      : 'Nessun elenco operatori caricato.';
    if (elenco.righe.length && presidi.length) {
      var cod = {}; presidi.forEach(function (x) { cod[norm(x.p.codice)] = 1; });
      var orfani = elenco.righe.filter(function (o) { return !cod[o.post]; }).length;
      if (orfani) $('uf-elenco').textContent += ' · ATTENZIONE: ' + orfani + ' con postazione non presente sulla mappa.';
    }
    $('uf-reg').textContent = 'Registro presenze: ' + presenze.length + (presenze.length === 1 ? ' riga' : ' righe') + ' su questo telefono.';
    $('btn-esporta').disabled = !presenze.length; $('btn-svuota').disabled = !presenze.length;
    statoPiano(); statoPacchetto();
    $('uf-punti').textContent = 'Postazioni aggiunte su questo telefono: ' + aggiunti.length + '.';
    $('btn-esporta-punti').disabled = !aggiunti.length;
  }
  function usaElenco(nuovo) {
    if (!NOMI) return;
    elenco = nuovo; scriviK(K_OP, elenco); statoUffici();
    var cod = {}; presidi.forEach(function (x) { cod[norm(x.p.codice)] = 1; });
    var orfani = elenco.righe.filter(function (o) { return !cod[o.post]; }).length;
    toast('Elenco caricato: ' + elenco.righe.length + ' operatori' + (orfani ? ' (' + orfani + ' con postazione non presente sulla mappa)' : '') + '.', 6000);
    if (selezionato) disegnaOperatori(selezionato);
  }
  // I CSV salvati da Excel sono spesso in Windows-1252: se non e' UTF-8 valido si usa quella codifica
  function decodifica(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder('windows-1252').decode(buf); }
  }
  $('file-op').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    if (f.size > 1024 * 1024) { toast('File troppo grande (massimo 1 MB).'); e.target.value = ''; return; }
    var rd = new FileReader();
    rd.onload = function () { try { usaElenco(leggiElenco(decodifica(rd.result), f.name)); } catch (err) { toast('Elenco non caricato. ' + err.message, 8000); } e.target.value = ''; };
    rd.onerror = function () { toast('Il file non si legge.'); e.target.value = ''; };
    rd.readAsArrayBuffer(f);
  });
  $('btn-carica').addEventListener('click', function () { $('file-op').click(); });
  $('btn-prova').addEventListener('click', function () {
    fetch('data/operatori_demo.csv', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (t) { usaElenco(leggiElenco(t, 'elenco di prova (fittizio)')); })
      .catch(function () { toast('Elenco di prova non disponibile.'); });
  });
  function csv(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }
  $('btn-esporta').addEventListener('click', function () {
    var righe = [['Data', 'Ora registrazione', 'Postazione', 'Mansione nel piano', 'Servizio', 'Zona', 'Operatore', 'Turno previsto', 'Esito', 'Nota']].concat(
      presenze.slice().sort(function (a, b) { return (a.giorno + a.post + a.operatore).localeCompare(b.giorno + b.post + b.operatore); })
        .map(function (r) { return [giornoIt(r.giorno), r.ora, r.post, r.mans || '', r.servizio, r.zona, r.operatore, r.turno, r.esito, r.nota]; }));
    consegna('registro-presenze-' + oggi() + '.csv', righe);
  });
  function consegna(nome, righe) {
    var testo = '\uFEFF' + righe.map(function (r) { return r.map(csv).join(';'); }).join('\r\n') + '\r\n';
    if (PONTE) { PONTE.condividiFile(nome, testo); return; }
    var blob = new Blob([testo], { type: 'text/csv;charset=utf-8' });
    var file = (window.File ? new File([blob], nome, { type: 'text/csv' }) : null);
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: nome }).catch(function () {}); return; }
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  $('btn-esporta-punti').addEventListener('click', function () {
    consegna('postazioni-aggiunte-' + oggi() + '.csv', [['Codice', 'Servizio', 'Tipo', 'Zona', 'Orari', 'Note', 'Latitudine', 'Longitudine', 'Aggiunto il']].concat(
      aggiunti.map(function (f) { var p = f.properties, c = f.geometry.coordinates;
        return [p.codice, servizioDi(p).esteso, p.tipo, p.zona, p.orari, p.note, String(c[1]).replace('.', ','), String(c[0]).replace('.', ','), p.creato]; })));
  });
  var conferma = { svuota: 0, togli: 0 };
  function dueTocchi(btn, chiave, testo, azione) {
    btn.addEventListener('click', function () {
      if (Date.now() - conferma[chiave] < 4000) { conferma[chiave] = 0; btn.textContent = testo; azione(); return; }
      conferma[chiave] = Date.now(); btn.textContent = 'Tocca di nuovo per confermare';
      setTimeout(function () { if (conferma[chiave]) { conferma[chiave] = 0; btn.textContent = testo; } }, 4000);
    });
  }
  dueTocchi($('btn-svuota'), 'svuota', 'Svuota il registro (dopo l\'invio)', function () {
    presenze = []; scriviK(K_PR, presenze); statoUffici(); if (selezionato) disegnaOperatori(selezionato); toast('Registro svuotato.');
  });
  dueTocchi($('btn-piano-via'), 'piano', 'Togli tutti i piani dal telefono', function () {
    piani = []; try { localStorage.removeItem(K_PIANI); localStorage.removeItem(K_PIANO); } catch (e) { /* memoria non disponibile */ }
    dopoCambioPiani(); toast('Piani tolti da questo telefono. Le posizioni delle postazioni restano salvate.', 7000);
  });
  dueTocchi($('btn-togli'), 'togli', 'Cancella l\'elenco operatori', function () {
    elenco = { file: '', caricato: '', righe: [] }; scriviK(K_OP, elenco); statoUffici(); if (selezionato) disegnaOperatori(selezionato); toast('Elenco operatori cancellato da questo telefono.');
  });
  $('wa-num').value = String(leggiK(K_WA, '') || '');
  $('wa-num').addEventListener('change', function (e) { var n = e.target.value.replace(/[^\d+ ]/g, '').slice(0, 20); e.target.value = n; scriviK(K_WA, n); });
  statoUffici();


  // --- Segnalazioni con foto --------------------------------------------------
  // Foto scattata dal telefono, tipo di servizio, area, casistica; invio con WhatsApp.
  // Nulla viene caricato su server: la foto passa dall'app a WhatsApp sul telefono.
  var segn = { servizio: '', foto: '' };          // foto = data URL JPEG ridotta
  function opzioni(sel, gruppi) {
    sel.textContent = '';
    var vuota = el('option', null, 'Scegli…'); vuota.value = ''; sel.appendChild(vuota);
    gruppi.forEach(function (g) {
      var og = document.createElement('optgroup'); og.label = g[0];
      g[1].forEach(function (v) { var o = el('option', null, v); o.value = v; og.appendChild(o); });
      if (g[1].length) sel.appendChild(og);
    });
  }
  function prontaSegn() {
    var ok = ha(SERVIZIO, segn.servizio) && $('s-area').value && $('s-caso').value;
    $('s-invia').disabled = !ok;
    $('s-invia').textContent = ok ? (segn.foto ? 'Invia con WhatsApp' : 'Invia con WhatsApp (senza foto)') : 'Completa i campi obbligatori';
  }
  function mostraFoto() {
    $('s-ant').hidden = !segn.foto; if (segn.foto) $('s-ant').src = segn.foto; else $('s-ant').removeAttribute('src');
    $('s-togli').hidden = !segn.foto; $('s-scatta').textContent = segn.foto ? 'Scatta di nuovo' : 'Scatta la foto';
    prontaSegn();
  }
  function apriSegnalazione() {
    segn = { servizio: '', foto: '' };
    var box = $('s-serv'); box.textContent = '';
    CFG.servizi.forEach(function (v) {
      var b = el('button', 'chip sv'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
      b.appendChild(el('span', 'sg', v.sigla)); b.appendChild(document.createTextNode(v.esteso));
      b.addEventListener('click', function () {
        segn.servizio = v.id;
        Array.prototype.forEach.call(box.children, function (c) { c.setAttribute('aria-checked', String(c === b)); });
        prontaSegn();
      });
      box.appendChild(b);
    });
    var gruppi = TIPI_AREA.map(function (t) {
      return [t[1], areeLista.filter(function (a) { return a.tipo === t[0]; }).map(function (a) { return a.nome; })];
    });
    if (!areeLista.length) gruppi = [['Padiglioni', padNomi.slice().sort(function (a, b) { return a.localeCompare(b, 'it', { numeric: true }); }).map(function (n) { return 'Padiglione ' + n; })]];
    opzioni($('s-area'), gruppi.concat([['Altro', CFG.aree]]));
    opzioni($('s-caso'), [['Casistica', CFG.casi]]);
    $('s-desc').value = ''; $('s-msg').textContent = ''; $('s-foto').value = '';
    mostraFoto();
    apri('segn');
  }
  $('btn-segnala').addEventListener('click', function () { if ($('segn').hidden) apriSegnalazione(); else chiudi('segn'); });
  $('s-area').addEventListener('change', prontaSegn);
  $('s-caso').addEventListener('change', prontaSegn);
  $('s-scatta').addEventListener('click', function () { $('s-foto').click(); });
  $('s-togli').addEventListener('click', function () { segn.foto = ''; $('s-foto').value = ''; mostraFoto(); });
  $('s-foto').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    if (!/^image\//.test(f.type || '')) { $('s-msg').textContent = 'Il file scelto non è una foto.'; e.target.value = ''; return; }
    if (f.size > 30 * 1024 * 1024) { $('s-msg').textContent = 'Foto troppo grande.'; e.target.value = ''; return; }
    $('s-msg').textContent = 'Preparo la foto…';
    var rd = new FileReader();
    rd.onerror = function () { $('s-msg').textContent = 'La foto non si legge.'; };
    rd.onload = function () {
      var img = new Image();
      img.onerror = function () { $('s-msg').textContent = 'La foto non si apre: riprova.'; };
      img.onload = function () {
        // riduzione a 1600 px sul lato lungo: leggera da inviare, leggibile su WhatsApp
        var k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        try { segn.foto = c.toDataURL('image/jpeg', 0.82); $('s-msg').textContent = ''; } catch (err) { segn.foto = ''; $('s-msg').textContent = 'Foto non utilizzabile: riprova.'; }
        mostraFoto();
      };
      img.src = rd.result;
    };
    rd.readAsDataURL(f);
  });
  function testoSegnalazione() {
    var d = new Date(), g = due(d.getDate()) + '/' + due(d.getMonth() + 1) + '/' + d.getFullYear();
    var desc = $('s-desc').value.replace(/\s+/g, ' ').trim().slice(0, 600);
    return 'SEGNALAZIONE – ' + g + ' ore ' + adesso() + '\n' +
      'Servizio: ' + SERVIZIO[segn.servizio].esteso + '\n' +
      'Area: ' + $('s-area').value + '\n' +
      'Casistica: ' + $('s-caso').value +
      (desc ? '\nDescrizione: ' + desc : '') + '\n(inviata da GIS Fiera)';
  }
  $('s-invia').addEventListener('click', function () {
    if (!ha(SERVIZIO, segn.servizio) || !$('s-area').value || !$('s-caso').value) return;
    var testo = testoSegnalazione(), d = new Date();
    var nome = 'segnalazione-' + oggi() + '-' + due(d.getHours()) + due(d.getMinutes()) + due(d.getSeconds()) + '.jpg';
    function fatto() { chiudi('segn'); toast('In WhatsApp scegli la chat e premi invia.', 7000); }
    if (!segn.foto) { whatsapp(testo); fatto(); return; }
    if (PONTE && typeof PONTE.condividiFoto === 'function') { PONTE.condividiFoto(nome, segn.foto.split(',')[1] || '', testo); fatto(); return; }
    // sito: condivisione del sistema (in Chrome per Android si sceglie WhatsApp)
    fetch(segn.foto).then(function (r) { return r.blob(); }).then(function (blob) {
      var file = new File([blob], nome, { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], text: testo }).then(fatto, function () {});
      $('s-msg').textContent = 'Questo browser non sa passare la foto a WhatsApp: invio solo il testo. Per le foto usa l\'app installata.';
      whatsapp(testo);
    }).catch(function () { $('s-msg').textContent = 'Invio non riuscito: riprova.'; });
  });

  if (!APK && 'serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (e) {
        console.warn('Service worker non registrato', e);
        statoOffline('Uso senza rete non attivo: l\'installazione non è riuscita. Ricarica la pagina con una buona rete.');
      });
    });
  }

  if (pianoAttivo()) barraGiorno();
  window.gisFileInArrivo();      // un file aperto con l'app prima che la pagina fosse pronta
  $('ver').textContent = 'Versione ' + CFG.versione + (APK ? ' · app Android' : ' · web') + ' · demo open (fase 1)';
  rete();
  caricaDati(false);
})();
