/* GIS Fiera Ufficio – scheda Anteprima: la mappa come la vedranno i telefoni, e l'assegnazione delle postazioni alle aree.
 * I dati arrivano dal nucleo (stesse regole dell'app). I nominativi compaiono solo se chi usa il programma li chiede. */
(function () {
  'use strict';
  var U = window.ufficio, A = null, giorno = '', filtro = '', conNomi = false, selArea = '', selLuogo = '', mappa = null, spot = {}, areaPer = {};
  var NOMI = { controlli: 'Area controlli', parcheggio: 'Area parcheggio', accoglienza: 'Area accoglienza', biglietteria: 'Area biglietteria', guardaroba: 'Area guardaroba', struttura: 'Servizi di struttura', '': 'Servizio da definire' };
  var TIPI = [['padiglione', 'Padiglioni'], ['hall', 'Hall'], ['angolo', 'Angoli della hall'], ['garitta', 'Garitte'], ['viale', 'Viali'], ['cancello', 'Cancelli'], ['parcheggio', 'Parcheggi']];
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function it(g) { return g ? g.slice(8, 10) + '/' + g.slice(5, 7) + '/' + g.slice(0, 4) : ''; }
  function oggi() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function pulito(e) { return String(e.message || e).replace(/^Error invoking remote method '[^']+': Error: /, ''); }

  function preparaMappa() {
    if (mappa) return;
    mappa = L.map('an-mappa', { attributionControl: false, zoomSnap: 0.25, zoomDelta: 0.5, maxZoom: 19, minZoom: 14 });
    var gruppo = L.geoJSON(A.padiglioni, {
      filter: function (f) { return f.geometry && f.geometry.type === 'Polygon'; }, interactive: false,
      style: function (f) { var t = f.properties.tipo; return t === 'padiglione' ? { color: '#000C24', weight: 1, fillColor: '#0098DA', fillOpacity: 0.08 } : (t === 'corpo' ? { color: '#000C24', weight: 1.2, fillColor: '#5B6573', fillOpacity: 0.05 } : { color: '#5B6573', weight: 1, dashArray: '4 4', fillOpacity: 0.03, fillColor: '#5B6573' }); }
    }).addTo(mappa);
    A.aree.forEach(function (a) {
      areaPer[a.codice] = a;
      var m = L.marker([a.lat, a.lon], { icon: icona('nonprevisto', false), title: a.nome, alt: 'Area ' + a.nome, keyboard: true });
      m.bindTooltip(a.tipo === 'padiglione' ? a.codice : a.nome.replace(/^Parcheggio /, 'P '), { permanent: true, direction: 'top', offset: [0, -6], className: 'an-et' + (a.tipo === 'padiglione' || a.tipo === 'parcheggio' || a.tipo === 'hall' ? '' : ' sec') });
      m.on('click', function () { scegliArea(a.codice); });
      m.addTo(mappa); spot[a.codice] = m;
    });
    // all'apertura si inquadrano i padiglioni; i parcheggi lontani si raggiungono allontanando la mappa
    var centro = L.featureGroup(A.aree.filter(function (a) { return a.tipo === 'padiglione' || a.tipo === 'hall'; }).map(function (a) { return L.marker([a.lat, a.lon]); }));
    try { mappa.fitBounds(centro.getBounds().pad(0.12)); } catch (e) { try { mappa.fitBounds(gruppo.getBounds()); } catch (e2) { mappa.setView([A.aree[0].lat, A.aree[0].lon], 16); } }
    function scritte() { var z = mappa.getZoom(), c = mappa.getContainer(); c.classList.toggle('an-lontano', z < 15.75); c.classList.toggle('an-medio', z < 17.25); }
    mappa.on('zoomend', scritte); scritte();
  }
  function icona(stato, sel) { return L.divIcon({ className: 'an-hit', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="an-spot ' + stato + (sel ? ' sel' : '') + '"></div>' }); }

  // turni del giorno raggruppati: area -> servizio -> postazione -> turni
  function quadroGiorno() {
    var per = {}, senza = {};
    (A.turni[giorno] || []).forEach(function (t) {
      var x = A.luoghi[t.l]; if (!x) return;
      if (x.senzaPunto || !x.area) { (senza[t.l] || (senza[t.l] = [])).push(t); return; }
      var s = x.servizio || '';
      var a = per[x.area] || (per[x.area] = {}), sv = a[s] || (a[s] = {});
      (sv[t.l] || (sv[t.l] = [])).push(t);
    });
    return { per: per, senza: senza };
  }
  function serviziDi(a, per) { var l = a.servizi.slice(); Object.keys(per || {}).forEach(function (k) { if (l.indexOf(k) < 0) l.push(k); }); return l; }

  function disegna() {
    if (!A) return;
    preparaMappa();
    if (!A.giorni.length) giorno = ''; else if (A.giorni.indexOf(giorno) < 0) giorno = A.giorni.indexOf(oggi()) >= 0 ? oggi() : A.giorni[0];
    $('an-giorno').textContent = giorno ? new Date(giorno + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short' }) + ' ' + it(giorno) + (giorno === oggi() ? ' · oggi' : '') : 'nessun giorno';
    var i = A.giorni.indexOf(giorno); $('an-prima').disabled = i <= 0; $('an-dopo').disabled = i < 0 || i >= A.giorni.length - 1;
    var q = quadroGiorno(), attive = 0;
    A.aree.forEach(function (a) {
      var per = q.per[a.codice] || {}, lista = serviziDi(a, per);
      if (filtro) lista = lista.indexOf(filtro) >= 0 ? [filtro] : [];
      var on = lista.some(function (s) { return per[s] && Object.keys(per[s]).length; });
      if (on) attive++;
      var m = spot[a.codice]; m.setIcon(icona(on ? 'attivo' : 'nonprevisto', a.codice === selArea));
      if (lista.length) { if (!mappa.hasLayer(m)) m.addTo(mappa); } else if (mappa.hasLayer(m)) mappa.removeLayer(m);
    });
    var tutti = Object.keys(A.luoghi), daAss = tutti.filter(function (l) { return !A.luoghi[l].area && !A.luoghi[l].senzaPunto; }).sort();
    var msg = $('an-msg'); msg.className = 'chiave-msg ' + (daAss.length ? '' : 'quieto');
    msg.textContent = !tutti.length ? 'Nelle cartelle non c\'è ancora un piano da mostrare.'
      : (daAss.length ? daAss.length + (daAss.length === 1 ? ' postazione' : ' postazioni') + ' da assegnare a un\'area.' : 'Tutte le postazioni hanno un\'area.') + ' ' + attive + (attive === 1 ? ' area attiva' : ' aree attive') + (giorno ? ' il ' + it(giorno) : '') + '.';
    lato(q, daAss);
  }

  function riga(titolo, sotto, fai) {
    var b = el('button', 'an-riga'); b.type = 'button';
    b.appendChild(el('span', 't', titolo)); if (sotto) b.appendChild(el('span', 'z', sotto)); b.appendChild(el('span', 'v', '›'));
    b.addEventListener('click', fai); return b;
  }
  function orari(tt) { var da = tt.map(function (t) { return t.da; }).filter(Boolean).sort()[0] || '', al = tt.map(function (t) { return t.al; }).filter(Boolean).sort().pop() || ''; return (da && al ? da + '–' + al + ' · ' : '') + tt.length + (tt.length === 1 ? ' turno' : ' turni'); }
  function elencoTurni(tt) {
    var ul = el('ul', 'an-turni');
    tt.slice().sort(function (a, b) { return (a.da || '').localeCompare(b.da || ''); }).forEach(function (t) {
      var li = el('li'); li.appendChild(el('span', 'o', (t.da || '?') + '–' + (t.al || '?')));
      li.appendChild(el('span', null, t.vuoto ? 'da assegnare' : (A.conNomi ? t.n : 'addetto in piano') + (t.nt ? ' · ' + t.nt : '')));
      ul.appendChild(li);
    });
    return ul;
  }

  function lato(q, daAss) {
    var box = $('an-lato'); box.textContent = '';
    if (selLuogo && A.luoghi[selLuogo]) { box.appendChild(modulo(selLuogo)); }
    else if (selArea && areaPer[selArea]) {
      var a = areaPer[selArea], per = q.per[a.codice] || {};
      box.appendChild(el('h3', null, a.nome));
      serviziDi(a, per).forEach(function (s) {
        if (filtro && filtro !== s) return;
        var posti = per[s] || {}, nomi = Object.keys(posti).sort(), h = el('div', 'an-serv');
        h.appendChild(el('span', 'n', NOMI[s] || s)); h.appendChild(el('span', 'parola ' + (nomi.length ? 'pronto' : ''), nomi.length ? 'Attivo' : 'Non previsto'));
        box.appendChild(h);
        nomi.forEach(function (l) { box.appendChild(riga(l, orari(posti[l]) + ' · cambia area o servizio', function () { selLuogo = l; disegna(); })); box.appendChild(elencoTurni(posti[l])); });
      });
    } else box.appendChild(el('p', 'nota', 'Tocca un\'area sulla mappa per vedere servizi e turni del giorno, oppure una postazione qui sotto per assegnarla.'));

    if (!selLuogo) {
      box.appendChild(el('h4', null, 'Da assegnare (' + daAss.length + ')'));
      if (!daAss.length) box.appendChild(el('p', 'nota', 'Nessuna.'));
      daAss.forEach(function (l) { box.appendChild(riga(l, (A.luoghi[l].zona ? A.luoghi[l].zona + ' · ' : '') + 'in piano per ' + A.luoghi[l].giorni + (A.luoghi[l].giorni === 1 ? ' giorno' : ' giorni'), function () { selLuogo = l; disegna(); })); });
      var mobili = Object.keys(q.senza).filter(function (l) { return A.luoghi[l].senzaPunto; }).sort();
      if (mobili.length) {
        box.appendChild(el('h4', null, 'Senza punto fisso, oggi in piano (' + mobili.length + ')'));
        mobili.forEach(function (l) { box.appendChild(riga(l, orari(q.senza[l]), function () { selLuogo = l; disegna(); })); });
      }
    }
  }

  function modulo(l) {
    var x = A.luoghi[l], f = el('div', 'an-f');
    f.appendChild(el('h3', null, l));
    f.appendChild(el('p', 'nota', 'Proposta dal nome: ' + (x.areaProposta ? areaPer[x.areaProposta].nome : 'nessuna area') + ' · ' + (x.servizioProposto ? NOMI[x.servizioProposto] : 'servizio non riconosciuto') + '.' +
      (x.aMano ? (x.nelProgramma ? ' Ora è assegnata da questo programma.' : ' Ora è assegnata da un file di posizioni della cartella.') : '')));
    var la = el('label', null, 'Area'), sa = el('select'); sa.id = 'an-f-area';
    var o0 = el('option', null, 'Come proposto dal nome' + (x.areaProposta ? ' (' + areaPer[x.areaProposta].nome + ')' : ' (nessuna)')); o0.value = ''; sa.appendChild(o0);
    TIPI.forEach(function (t) {
      var g = document.createElement('optgroup'); g.label = t[1];
      A.aree.filter(function (a) { return a.tipo === t[0]; }).sort(function (a, b) { return a.nome.localeCompare(b.nome, 'it', { numeric: true }); }).forEach(function (a) { var o = el('option', null, a.nome); o.value = a.codice; g.appendChild(o); });
      if (g.childNodes.length) sa.appendChild(g);
    });
    sa.value = x.aMano && x.area && x.area !== x.areaProposta ? x.area : (x.nelProgramma && x.area ? x.area : ''); la.appendChild(sa); f.appendChild(la);
    var ls = el('label', null, 'Servizio'), ss = el('select');
    var s0 = el('option', null, 'Come proposto dal nome' + (x.servizioProposto ? ' (' + NOMI[x.servizioProposto] + ')' : ' (nessuno)')); s0.value = ''; ss.appendChild(s0);
    A.servizi.forEach(function (s) { var o = el('option', null, NOMI[s]); o.value = s; ss.appendChild(o); });
    ss.value = x.servizio && x.servizio !== x.servizioProposto ? x.servizio : ''; ls.appendChild(ss); f.appendChild(ls);
    var lc = el('label', 'an-c'), cb = el('input'); cb.type = 'checkbox'; cb.checked = !!x.senzaPunto; lc.appendChild(cb); lc.appendChild(document.createTextNode(' Senza punto fisso (servizio mobile, non compare in un\'area)')); f.appendChild(lc);
    f.appendChild(el('p', 'nota', 'Puoi anche toccare un\'area sulla mappa: viene scelta qui.'));
    var err = el('p', 'err'), az = el('div', 'azioni'), ok = el('button', 'act', 'Salva e rifai il pacchetto'), no = el('button', 'act sec', 'Annulla'); ok.type = 'button'; no.type = 'button';
    ok.addEventListener('click', function () {
      ok.disabled = true;
      U.assegna(l, { area: sa.value, servizio: ss.value, senzaPunto: cb.checked }, conNomi).then(function (r) {
        A = r.anteprima; selLuogo = ''; if (sa.value) selArea = sa.value;
        document.dispatchEvent(new CustomEvent('gis-quadro', { detail: r.quadro })); disegna();
      }, function (e) { ok.disabled = false; err.textContent = pulito(e); });
    });
    no.addEventListener('click', function () { selLuogo = ''; disegna(); });
    az.appendChild(ok); az.appendChild(no); f.appendChild(err); f.appendChild(az);
    return f;
  }
  function scegliArea(c) {
    if (selLuogo) { var s = $('an-f-area'); if (s) { s.value = c; return; } }
    selArea = c; disegna();
  }

  function carica() { U.anteprima(conNomi).then(function (a) { A = a; disegna(); }, function (e) { $('an-msg').textContent = pulito(e); }); }
  function scheda(quale) {
    var ant = quale === 'ant';
    $('tab-ant').setAttribute('aria-selected', String(ant)); $('tab-pacc').setAttribute('aria-selected', String(!ant));
    $('v-ant').hidden = !ant; $('v-pacc').hidden = ant;
    if (ant) { carica(); setTimeout(function () { if (mappa) mappa.invalidateSize(); }, 60); }
  }
  $('tab-ant').addEventListener('click', function () { scheda('ant'); });
  $('tab-pacc').addEventListener('click', function () { scheda('pacc'); });
  $('an-prima').addEventListener('click', function () { var i = A.giorni.indexOf(giorno); if (i > 0) { giorno = A.giorni[i - 1]; disegna(); } });
  $('an-dopo').addEventListener('click', function () { var i = A.giorni.indexOf(giorno); if (i >= 0 && i < A.giorni.length - 1) { giorno = A.giorni[i + 1]; disegna(); } });
  (function () { var s = $('an-serv'), o = el('option', null, 'Tutti'); o.value = ''; s.appendChild(o); ['controlli', 'parcheggio', 'accoglienza', 'biglietteria', 'guardaroba', 'struttura'].forEach(function (k) { var x = el('option', null, NOMI[k]); x.value = k; s.appendChild(x); }); s.addEventListener('change', function () { filtro = s.value; disegna(); }); })();
  $('an-nomi').addEventListener('change', function () { conNomi = $('an-nomi').checked; carica(); });
  U.quandoCambia(function () { if (!$('v-ant').hidden) carica(); });
})();
