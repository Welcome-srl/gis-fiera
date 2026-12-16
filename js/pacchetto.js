/* GIS Fiera – pacchetto cifrato e tabelle CSV.
 * Lo stesso codice gira nell'app (telefono) e nel programma d'ufficio (PC):
 * cosi' quello che il PC chiude, il telefono lo apre nello stesso identico modo.
 *
 * Pacchetto (formato 2): "GISFIERA2\n" + 16 byte di sale + 12 byte casuali + AES-256-GCM( gzip( JSON ) ).
 * La chiave si ricava dalla frase scelta dall'ufficio con PBKDF2-HMAC-SHA256, 600.000 giri (valore indicato
 * da OWASP per questa funzione) e un sale casuale generato dal PC quando si imposta la chiave e scritto
 * in chiaro in testa al pacchetto: il telefono lo legge da li'.
 * Senza la chiave il pacchetto non si apre e ogni modifica viene rilevata.
 */
(function (root) {
  'use strict';
  var Piano = (typeof module !== 'undefined' && module.exports) ? require('./piano.js') : root.Piano;
  var C = (typeof crypto !== 'undefined' && crypto.subtle) ? crypto : null;
  var INIZIO = [71, 73, 83, 70, 73, 69, 82, 65, 50, 10];          // "GISFIERA2\n"
  var SALE = 'gisfiera.pacchetto.v2|', GIRI = 600000, MAX = 30 * 1024 * 1024, NS = 16, MIN_FRASE = 12;
  var TESTA = INIZIO.length + NS;                                  // intestazione + sale: autenticati insieme al contenuto

  function b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
  function daB64(t) { var s = atob(String(t)), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function manca() { return C ? null : Promise.reject(new Error('Su questo dispositivo la cifratura non è disponibile.')); }

  function ePacchetto(bytes) {
    if (!bytes || bytes.length < TESTA + 12 + 16) return false;
    for (var i = 0; i < INIZIO.length; i++) if (bytes[i] !== INIZIO[i]) return false;
    return true;
  }
  /** Un pacchetto del formato precedente (non piu' accettato). */
  function eVecchio(bytes) {
    if (!bytes || bytes.length < 10) return false;
    for (var i = 0; i < 8; i++) if (bytes[i] !== INIZIO[i]) return false;
    return bytes[8] === 49 && bytes[9] === 10;
  }
  function nuovoSale() { return C.getRandomValues(new Uint8Array(NS)); }
  /** Il sale scritto in testa a un pacchetto. */
  function saleDi(bytes) { return ePacchetto(bytes) ? bytes.slice(INIZIO.length, TESTA) : null; }
  /** Impronta breve della chiave (XXXX-XXXX): serve a confrontare PC e telefono, non a ricostruirla. */
  function improntaDi(grezza) {
    if (manca()) return manca();
    var p = new TextEncoder().encode('gisfiera.impronta'), tutto = new Uint8Array(p.length + grezza.length);
    tutto.set(p, 0); tutto.set(grezza, p.length);
    return C.subtle.digest('SHA-256', tutto).then(function (h) {
      var x = Array.prototype.map.call(new Uint8Array(h).slice(0, 4), function (b) { return (b < 16 ? '0' : '') + b.toString(16); }).join('').toUpperCase();
      return x.slice(0, 4) + '-' + x.slice(4);
    });
  }
  /** Dalla frase alla chiave (32 byte). La frase non viene conservata da nessuna parte. */
  function chiaveDa(frase, sale) {
    if (manca()) return manca();
    frase = String(frase == null ? '' : frase).normalize('NFKC').trim();
    if (frase.length < MIN_FRASE) return Promise.reject(new Error('La chiave deve avere almeno ' + MIN_FRASE + ' caratteri.'));
    if (!sale || sale.length !== NS) return Promise.reject(new Error('Manca il sale della chiave.'));
    var enc = new TextEncoder(), pre = enc.encode(SALE), tutto = new Uint8Array(pre.length + NS);
    tutto.set(pre, 0); tutto.set(sale, pre.length);
    return C.subtle.importKey('raw', enc.encode(frase), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return C.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: tutto, iterations: GIRI }, k, 256);
    }).then(function (bits) { return new Uint8Array(bits); });
  }
  function aes(grezza, uso) { return C.subtle.importKey('raw', grezza, 'AES-GCM', false, [uso]); }
  function flusso(bytes, T, modo) {
    var s = new Blob([bytes]).stream().pipeThrough(new T(modo));
    return new Response(s).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  /** Chiude un oggetto in un pacchetto cifrato (Uint8Array). */
  function chiudi(oggetto, grezza, sale) {
    if (manca()) return manca();
    if (!sale || sale.length !== NS) return Promise.reject(new Error('Manca il sale della chiave.'));
    var testa = new Uint8Array(TESTA); testa.set(INIZIO, 0); testa.set(sale, INIZIO.length);
    var chiaro = new TextEncoder().encode(JSON.stringify(oggetto));
    return flusso(chiaro, CompressionStream, 'gzip').then(function (zip) {
      var iv = C.getRandomValues(new Uint8Array(12));
      return aes(grezza, 'encrypt').then(function (k) {
        return C.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: testa }, k, zip);
      }).then(function (cif) {
        var out = new Uint8Array(TESTA + 12 + cif.byteLength);
        out.set(testa, 0); out.set(iv, TESTA); out.set(new Uint8Array(cif), TESTA + 12);
        return out;
      });
    });
  }
  /** Apre un pacchetto. Rifiuta con err.chiave = true se la chiave non e' quella giusta (o il file e' alterato). */
  function apri(bytes, grezza) {
    if (manca()) return manca();
    if (eVecchio(bytes)) return Promise.reject(new Error('Pacchetto di un formato precedente: va rifatto con il programma d\'ufficio aggiornato.'));
    if (!ePacchetto(bytes)) return Promise.reject(new Error('Il file non è un pacchetto GIS Fiera.'));
    if (bytes.length > MAX) return Promise.reject(new Error('Pacchetto troppo grande.'));
    var iv = bytes.slice(TESTA, TESTA + 12), cif = bytes.slice(TESTA + 12);
    return aes(grezza, 'decrypt').then(function (k) {
      return C.subtle.decrypt({ name: 'AES-GCM', iv: iv, additionalData: bytes.slice(0, TESTA) }, k, cif);
    }).then(function (zip) { return flusso(new Uint8Array(zip), DecompressionStream, 'gzip'); }, function () {
      var e = new Error('La chiave non apre questo pacchetto.'); e.chiave = true; throw e;
    }).then(function (chiaro) {
      if (chiaro.length > 4 * MAX) throw new Error('Pacchetto troppo grande.');
      var o = JSON.parse(new TextDecoder('utf-8').decode(chiaro));
      if (!o || typeof o !== 'object' || o.v !== 1) throw new Error('Versione del pacchetto non riconosciuta: aggiorna l\'app.');
      return o;
    });
  }

  // ------------------------------------------------------------------ CSV
  function decodifica(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder('windows-1252').decode(buf); }
  }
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
  function su(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toUpperCase(); }
  /** Che cosa contiene una tabella CSV: 'briefing', 'posizioni' oppure ''. */
  function tipoTabella(righe) {
    var H = (righe[0] || []).map(su);
    if (H.indexOf('TESTO') >= 0) return 'briefing';
    if (H.indexOf('POSTAZIONE') >= 0 && (H.indexOf('AREA') >= 0 || H.indexOf('LATITUDINE') >= 0 || H.indexOf('SERVIZIO') >= 0)) return 'posizioni';
    return '';
  }
  /** Briefing da tabella: restituisce le voci divise per sezione { A:[], B:[], I:[] } (solo quelle presenti). */
  function briefingDaTabella(righe, forzata) {
    if (!righe || righe.length < 1) throw new Error('Il file è vuoto.');
    var H = righe[0].map(su), parti = {};
    if (H.indexOf('TESTO') < 0) throw new Error('Manca la colonna TESTO: usa il modello CSV della sezione.');
    var scartate = 0;
    function esci() { Object.defineProperty(parti, 'scartate', { value: scartate, enumerable: false }); return parti; }
    if (H.indexOf('SEZIONE') >= 0) {
      var br = Piano.briefingDaRighe(righe); scartate = br.scartate;
      br.voci.forEach(function (v) { (parti[v.s] || (parti[v.s] = [])).push(v); });
      return esci();
    }
    var ca = H.indexOf('AREA'), cd = H.indexOf('DAL') >= 0 ? H.indexOf('DAL') : H.indexOf('DATA'), cl = H.indexOf('AL'), ct = H.indexOf('TITOLO'), cx = H.indexOf('TESTO');
    var s = forzata || (ca >= 0 ? 'A' : (cd >= 0 ? 'B' : 'I')), voci = [];
    function txt(r, c, max) { return c < 0 || r[c] == null ? '' : String(r[c]).replace(/\r\n?/g, '\n').trim().slice(0, max); }
    righe.slice(1, 501).forEach(function (r) {
      var x = txt(r, cx, 4000), t = txt(r, ct, 120);
      if ((!x && !t) || /^ESEMPIO\b/i.test(t)) return;
      var q = s === 'I' ? { dal: '', al: '' } : Piano.dateVoce(cd >= 0 ? r[cd] : '', cl >= 0 ? r[cl] : '');
      if (!q) { scartate++; return; }
      voci.push({ s: s, a: txt(r, ca, 60), dal: q.dal, al: q.al, t: t, x: x });
    });
    parti[s] = voci;
    return esci();
  }
  /**
   * Posizioni/assegnazioni delle postazioni da tabella (Postazione; Servizio; Area; Latitudine; Longitudine; Punto fisso).
   * `regole` = { aree: {codice: 1}, servizi: {id: 1}, limiti: [[latMin, lonMin], [latMax, lonMax]] }.
   */
  function posizioniDaTabella(righe, regole) {
    var h = (righe[0] || []).map(su), out = {}, n = 0;
    var cp = h.indexOf('POSTAZIONE'), cs = h.indexOf('SERVIZIO'), cla = h.indexOf('LATITUDINE'), clo = h.indexOf('LONGITUDINE'), cf = h.indexOf('PUNTO FISSO'), ca = h.indexOf('AREA');
    if (cp < 0) throw new Error('Manca la colonna "Postazione".');
    var L = regole.limiti;
    righe.slice(1, 2001).forEach(function (v) {
      var l = Piano.pulisci(v[cp]); if (!l || l === '__PROTO__' || l === 'CONSTRUCTOR' || l === 'PROTOTYPE') return;
      var sv = cs >= 0 ? String(v[cs] || '').trim().toLowerCase() : ''; if (!Object.prototype.hasOwnProperty.call(regole.servizi, sv)) sv = '';
      var ar = ca >= 0 ? String(v[ca] || '').trim() : ''; if (!Object.prototype.hasOwnProperty.call(regole.aree, ar)) ar = '';
      var la = cla >= 0 ? parseFloat(String(v[cla] || '').replace(',', '.')) : NaN, lo = clo >= 0 ? parseFloat(String(v[clo] || '').replace(',', '.')) : NaN, nuova;
      if (cf >= 0 && su(v[cf]) === 'NO') nuova = { fisso: false, servizio: sv };
      else if (isFinite(la) && isFinite(lo) && la >= L[0][0] && la <= L[1][0] && lo >= L[0][1] && lo <= L[1][1]) nuova = { lat: +la.toFixed(6), lon: +lo.toFixed(6), servizio: sv, fisso: true };
      else if (ar || sv) nuova = { servizio: sv };
      else return;
      if (ar) nuova.area = ar;
      out[l] = nuova; n++;
    });
    return { posizioni: out, righe: n };
  }

  var api = { ePacchetto: ePacchetto, eVecchio: eVecchio, nuovoSale: nuovoSale, saleDi: saleDi, improntaDi: improntaDi, MIN_FRASE: MIN_FRASE, chiaveDa: chiaveDa, chiudi: chiudi, apri: apri, b64: b64, daB64: daB64,
              decodifica: decodifica, righeCsv: righeCsv, tipoTabella: tipoTabella, briefingDaTabella: briefingDaTabella, posizioniDaTabella: posizioniDaTabella,
              SERVIZI: ['controlli', 'parcheggio', 'accoglienza', 'biglietteria', 'guardaroba', 'struttura'], LIMITI: [[44.062, 12.511], [44.082, 12.541]] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Pacchetto = api;
})(typeof self !== 'undefined' ? self : this);
