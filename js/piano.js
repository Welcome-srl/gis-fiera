/* Lettura del Piano Operativo (file Excel .xlsx) e interpretazione dei nomi delle postazioni.
   Nessuna libreria esterna. Funziona nel browser/WebView e, per le prove, in Node.

   Modello del piano (foglio principale): intestazioni entro le prime righe con
   AREA · SERVIZIO · DATA · 1 DALLE · 1 ALLE · COGNOME NOME 1 · 2 DALLE · 2 ALLE · COGNOME NOME 2 · NOTE.
   La POSTAZIONE e' la colonna AREA. Lo stesso posto compare con nomi diversi perche' al nome
   vengono attaccati l'evento ("ECOMONDO", "IBE"...), l'anno e particelle di servizio
   ("+ CAUZIONI", "SUPPORTO"...): qui si ricava il LUOGO togliendo quelle particelle. */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- ZIP + XML
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }

  function elencoZip(b) {
    var i = b.length - 22, fine = Math.max(0, b.length - 22 - 65535);
    while (i >= fine && u32(b, i) !== 0x06054b50) i--;
    if (i < fine) throw new Error('Il file non è un Excel .xlsx valido.');
    var n = u16(b, i + 10), o = u32(b, i + 16), dec = new TextDecoder('utf-8'), out = {};
    for (var k = 0; k < n; k++) {
      if (u32(b, o) !== 0x02014b50) throw new Error('Indice del file Excel danneggiato.');
      var metodo = u16(b, o + 10), comp = u32(b, o + 20), dim = u32(b, o + 24), ln = u16(b, o + 28), le = u16(b, o + 30), lc = u16(b, o + 32), loc = u32(b, o + 42);
      out[dec.decode(b.subarray(o + 46, o + 46 + ln))] = { metodo: metodo, comp: comp, dim: dim, loc: loc };
      o += 46 + ln + le + lc;
    }
    return out;
  }
  var MAX_XML = 40 * 1024 * 1024;      // tetto alla dimensione di un foglio decompresso
  function estrai(b, voce) {
    if (!voce) return Promise.resolve('');
    if (voce.dim > MAX_XML) return Promise.reject(new Error('Foglio troppo grande per essere letto sul telefono.'));
    var o = voce.loc, inizio = o + 30 + u16(b, o + 26) + u16(b, o + 28), dati = b.subarray(inizio, inizio + voce.comp);
    if (voce.metodo === 0) return Promise.resolve(new TextDecoder('utf-8').decode(dati));
    if (voce.metodo !== 8) return Promise.reject(new Error('Compressione del file non supportata.'));
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('Questo telefono non sa aprire i file Excel: aggiorna Android System WebView.'));
    var flusso = new Blob([dati]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(flusso).arrayBuffer().then(function (buf) {
      if (buf.byteLength > MAX_XML) throw new Error('Foglio troppo grande per essere letto sul telefono.');
      return new TextDecoder('utf-8').decode(buf);
    });
  }
  function testo(s) {
    return String(s).replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCodePoint(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCodePoint(+d); })
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  function attr(tag, nome) { var m = new RegExp('\\s' + nome + '="([^"]*)"').exec(tag); return m ? testo(m[1]) : ''; }
  function stringhe(xml) {
    var out = [], re = /<si>([\s\S]*?)<\/si>|<si\/>/g, m;
    while ((m = re.exec(xml))) {
      var s = '', rt = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, t, corpo = (m[1] || '').replace(/<rPh>[\s\S]*?<\/rPh>/g, '');
      while ((t = rt.exec(corpo))) s += testo(t[1]);
      out.push(s);
    }
    return out;
  }
  function colonna(rif) { var n = 0, i = 0, c; while (i < rif.length && (c = rif.charCodeAt(i)) >= 65 && c <= 90) { n = n * 26 + (c - 64); i++; } return n - 1; }
  /** Restituisce le righe del foglio come array di celle: stringa, numero oppure null. */
  function righeFoglio(xml, ss, maxRighe) {
    var righe = [], reR = /<row\b[^>]*>([\s\S]*?)<\/row>/g, r;
    while ((r = reR.exec(xml)) && righe.length < maxRighe) {
      var riga = [], reC = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, c;
      while ((c = reC.exec(r[1]))) {
        var j = colonna(attr(c[1], 'r')), tipo = attr(c[1], 't'), corpo = c[2] || '', v = null;
        var mv = /<v>([\s\S]*?)<\/v>/.exec(corpo);
        if (tipo === 's') v = mv ? (ss[+mv[1]] != null ? ss[+mv[1]] : '') : null;
        else if (tipo === 'inlineStr') { var mt = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/.exec(corpo); v = mt ? testo(mt[1]) : null; }
        else if (tipo === 'str' || tipo === 'e') v = mv ? testo(mv[1]) : null;
        else if (tipo === 'b') v = mv ? (mv[1] === '1' ? 'VERO' : 'FALSO') : null;
        else if (mv) { var num = Number(mv[1]); v = isFinite(num) ? num : testo(mv[1]); }
        if (j >= 0 && j < 200) { while (riga.length < j) riga.push(null); riga[j] = v; }
      }
      righe.push(riga);
    }
    return righe;
  }

  // ---------------------------------------------------------------- date e ore
  function due(n) { return (n < 10 ? '0' : '') + n; }
  function giornoDa(v) {
    if (typeof v === 'number' && v > 20000 && v < 80000) {            // numero seriale di Excel
      var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v + 1e-7) * 86400000);
      return d.getUTCFullYear() + '-' + due(d.getUTCMonth() + 1) + '-' + due(d.getUTCDate());
    }
    // solo giorni che esistono davvero: il 31/02 non e' una data
    function vero(a, me, g) { var d = new Date(Date.UTC(a, me - 1, g)); return (a >= 2000 && a <= 2100 && d.getUTCFullYear() === a && d.getUTCMonth() === me - 1 && d.getUTCDate() === g) ? a + '-' + due(me) + '-' + due(g) : ''; }
    var m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/.exec(String(v == null ? '' : v).trim());
    if (m) { var a = +m[3]; if (a < 100) a += 2000; return vero(a, +m[2], +m[1]); }
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v == null ? '' : v).trim());
    return m ? vero(+m[1], +m[2], +m[3]) : '';
  }
  /** Date di una voce di briefing. null = una data e' scritta ma non si legge (la voce va scartata, non resa "sempre valida"). */
  function dateVoce(dal, al) {
    function pieno(v) { return v != null && String(v).trim() !== ''; }
    var a = pieno(dal) ? giornoDa(dal) : '', b = pieno(al) ? giornoDa(al) : '';
    if ((pieno(dal) && !a) || (pieno(al) && !b)) return null;
    if (a && b && b < a) { var t = a; a = b; b = t; }                 // intervallo scritto al contrario
    return { dal: a, al: b || a };
  }
  function oraDa(v) {
    if (typeof v === 'number' && v >= 0 && v < 3) {                    // frazione di giorno
      var min = Math.round((v % 1) * 1440); if (min === 1440) min = 0;
      return (v >= 1 && min === 0 ? '24' : due(Math.floor(min / 60))) + ':' + due(min % 60);
    }
    var m = /^(\d{1,2})[:.,](\d{2})/.exec(String(v == null ? '' : v).trim());
    if (m && +m[1] <= 24 && +m[2] < 60) return due(+m[1]) + ':' + m[2];
    m = /^(\d{1,2})$/.exec(String(v == null ? '' : v).trim());
    return (m && +m[1] <= 24) ? due(+m[1]) + ':00' : '';
  }

  // ---------------------------------------------------------------- interpretazione dei nomi
  var PLURALI = { CANCELLI: 'CANCELLO', VIALI: 'VIALE', PADIGLIONI: 'PADIGLIONE', INGRESSI: 'INGRESSO' };
  // Particelle di LUOGO: non si tolgono mai, nemmeno se variano da una riga all'altra.
  var RE_LUOGO = /^(SUD|EST|OVEST|NORD|SUD-EST|SUD-OVEST|NORD-EST|NORD-OVEST|(SUD|EST|OVEST|NORD)\d[\d\/\-]*|[A-D]\d|PAD\.?|\d[\d\/\-]*|[A-Z])$/;
  // parole che indicano un posto o un servizio: non sono mai il nome di un evento
  var RE_POSTO = /^(CANCELL[OI]|HALL|PARCHEGGI[OA]?|PADIGLION[EI]|VIAL[EI]|GARITT[AE]|TORNELL[OI]|VARC[OH]I?|GUARDAROBA|BIGLIETTERI[AE]|CASS[AE]|SATE|INFO|POINT|ACCOGLIENZA|CONTROLL[OI]|INTERNO|ESTERNO|INGRESS[OI]|QUARTIERE|FIERA)$/;
  function pulisci(a) {
    return String(a == null ? '' : a).toUpperCase().replace(/[ \s]+/g, ' ').trim();
  }
  function particelle(a) {
    var s = pulisci(a).replace(/\s*\+\s*/g, ' ')                      // "A1 + CAUZIONI" → "A1 CAUZIONI"
      .replace(/\b(SUD|EST|OVEST|NORD) (\d)(?!\d)/g, '$1$2')          // "SUD 2" → "SUD2"
      .replace(/([A-ZÀ-Ü])((?:20)?2\d)\b/g, '$1 $2');                 // "ECOMONDO26" → "ECOMONDO 26"
    return s.split(' ').filter(Boolean).map(function (t) { return PLURALI[t] || t; });
  }
  function anno(t) { return /^(20)?2\d$/.test(t); }
  /**
   * Dall'elenco dei nomi AREA ricava, per ciascuno, il LUOGO.
   * Regola: una particella in coda e' "variabile" (evento o servizio accessorio) quando,
   * togliendola, piu' nomi diversi finiscono sullo stesso luogo. Le particelle di luogo
   * (SUD, EST, A1, 4...) non si toccano. `extra` = parole da ignorare indicate a mano.
   */
  function interpreta(aree, extra) {
    var forzate = {}; (extra || []).forEach(function (e) { e = pulisci(e); if (e) forzate[e] = 1; });
    var distinte = {}; aree.forEach(function (a) { a = pulisci(a); if (a) distinte[a] = 1; });
    var nomi = Object.keys(distinte);
    var tok = {}; nomi.forEach(function (a) { tok[a] = particelle(a).filter(function (t) { return !anno(t); }); });
    var variabili = {}, giro, cambiato = true;
    function taglia(T) {
      T = T.slice();
      while (T.length > 1 && (variabili[T[T.length - 1]] || forzate[T[T.length - 1]] || /^(CON|E|DI|PER|-|\/)$/.test(T[T.length - 1]))) T.pop();
      return T;
    }
    for (giro = 0; giro < 6 && cambiato; giro++) {
      cambiato = false;
      var basi = {}, code = {};
      nomi.forEach(function (a) { var T = taglia(tok[a]); basi[T.join(' ')] = (basi[T.join(' ')] || 0) + 1; });
      nomi.forEach(function (a) {
        var T = taglia(tok[a]); if (T.length < 2) return;
        var k = T[T.length - 1]; if (RE_LUOGO.test(k)) return;
        var p = T.slice(0, -1).join(' ');
        (code[k] = code[k] || {})[p] = 1;
      });
      Object.keys(code).forEach(function (k) {
        if (variabili[k]) return;
        // quante volte, togliendo k, si arriva a un nome che esiste gia' per conto suo?
        var colpi = Object.keys(code[k]).filter(function (p) {
          if (basi[p]) return true;
          return Object.keys(code).some(function (k2) { return k2 !== k && code[k2][p]; });
        }).length;
        if (colpi >= 2) { variabili[k] = 1; cambiato = true; }
      });
    }
    var luogo = {}, esistenti = {};
    nomi.forEach(function (a) { luogo[a] = taglia(tok[a]).join(' '); esistenti[luogo[a]] = 1; });
    // particella variabile in mezzo al nome ("SATE ECOMONDO SUD"): si toglie solo se cosi'
    // si ritrova un luogo che esiste gia' ("SATE SUD").
    nomi.forEach(function (a) {
      var T = luogo[a].split(' ');
      for (var i = 0; i < T.length - 1; i++) {
        if (!(variabili[T[i]] || forzate[T[i]])) continue;
        var senza = T.slice(0, i).concat(T.slice(i + 1)).join(' ');
        if (esistenti[senza] && senza !== luogo[a]) { luogo[a] = senza; break; }
      }
    });
    return { luogo: luogo, ignorate: Object.keys(variabili).sort(), forzate: Object.keys(forzate).sort() };
  }

  // ---------------------------------------------------------------- piano
  function intestazioni(righe) {
    for (var i = 0; i < Math.min(righe.length, 8); i++) {
      var H = righe[i].map(function (v) { return pulisci(v); });
      if (H.indexOf('AREA') >= 0 && H.indexOf('DATA') >= 0 && H.indexOf('COGNOME NOME 1') >= 0 && H.indexOf('1 DALLE') >= 0) return { riga: i, H: H };
    }
    return null;
  }
  /** Da righe gia' lette ricava i turni. Restituisce null se il foglio non e' un piano. */
  function turniDaRighe(righe) {
    var h = intestazioni(righe); if (!h) return null;
    function col(n) { return h.H.indexOf(n); }
    var cA = col('AREA'), cS = col('SERVIZIO'), cD = col('DATA'), cN = col('NOTE'), cE = col('EVENTO'), eventi = {};
    var T = [[col('1 DALLE'), col('1 ALLE'), col('COGNOME NOME 1')], [col('2 DALLE'), col('2 ALLE'), col('COGNOME NOME 2')]];
    var out = [], scartate = 0;
    for (var i = h.riga + 1; i < righe.length; i++) {
      var r = righe[i], area = pulisci(r[cA]); if (!area) continue;
      var g = giornoDa(r[cD]); if (!g) { scartate++; continue; }
      // le parole della colonna EVENTO si tolgono dalla coda dei nomi AREA, anche con un solo evento nel piano
      if (cE >= 0 && r[cE] != null) particelle(r[cE]).forEach(function (t) { if (t.length >= 3 && !anno(t) && !RE_LUOGO.test(t) && !RE_POSTO.test(t)) eventi[t] = 1; });
      T.forEach(function (t) {
        if (t[0] < 0 || t[2] < 0) return;
        var nome = String(r[t[2]] == null ? '' : r[t[2]]).replace(/\s+/g, ' ').trim(), da = oraDa(r[t[0]]), a = t[1] >= 0 ? oraDa(r[t[1]]) : '';
        if (!nome && !da) return;
        out.push({ a: area.slice(0, 120), z: String(cS >= 0 && r[cS] != null ? r[cS] : '').replace(/\s+/g, ' ').trim().slice(0, 40), g: g, da: da, al: a,
                   n: nome.slice(0, 80), nt: String(cN >= 0 && r[cN] != null ? r[cN] : '').replace(/\s+/g, ' ').trim().slice(0, 120) });
      });
    }
    return { turni: out, scartate: scartate, dueTurni: T[1][2] >= 0, eventi: Object.keys(eventi).sort().slice(0, 40) };
  }
  /** Legge un file .xlsx (ArrayBuffer) e restituisce il piano: {foglio, turni, fogliIgnorati, ...}. */
  function leggiXlsx(buf) {
    var b = new Uint8Array(buf), zip;
    if (b.length > 25 * 1024 * 1024) return Promise.reject(new Error('File troppo grande (massimo 25 MB).'));
    try { zip = elencoZip(b); } catch (e) { return Promise.reject(e); }
    return Promise.all([estrai(b, zip['xl/workbook.xml']), estrai(b, zip['xl/_rels/workbook.xml.rels']), estrai(b, zip['xl/sharedStrings.xml'])]).then(function (x) {
      if (!x[0]) throw new Error('Il file non contiene fogli di lavoro.');
      var rel = {}, m, re = /<Relationship\b[^>]*>/g;
      while ((m = re.exec(x[1]))) rel[attr(m[0], 'Id')] = attr(m[0], 'Target');
      var fogli = []; re = /<sheet\b[^>]*>/g;
      while ((m = re.exec(x[0]))) {
        var t = rel[attr(m[0], 'r:id')] || ''; t = t.replace(/^\/?(xl\/)?/, 'xl/');
        fogli.push({ nome: attr(m[0], 'name'), file: t });
      }
      var ss = stringhe(x[2]), scelto = null, ignorati = [];
      // i fogli si provano in ordine: il piano principale e' il primo con i DUE turni per riga
      return fogli.reduce(function (p, f) {
        return p.then(function () {
          if (scelto) { ignorati.push(f.nome); return; }
          return estrai(b, zip[f.file]).then(function (xml) {
            var t = turniDaRighe(righeFoglio(xml, ss, 20000));
            if (t && t.dueTurni && t.turni.length) scelto = { foglio: f.nome, turni: t.turni, scartate: t.scartate, eventi: t.eventi || [] };
            else ignorati.push(f.nome);
          });
        });
      }, Promise.resolve()).then(function () {
        if (!scelto) throw new Error('Nel file non c\'è un foglio con le colonne del piano operativo (AREA, DATA, 1 DALLE, COGNOME NOME 1, COGNOME NOME 2).');
        scelto.fogliIgnorati = ignorati;
        return scelto;
      });
    });
  }

  // --- Briefing: foglio con le colonne SEZIONE e TESTO (piu' AREA, DAL, AL, TITOLO) ---
  function fogliDi(b) {
    var zip = elencoZip(b);
    return Promise.all([estrai(b, zip['xl/workbook.xml']), estrai(b, zip['xl/_rels/workbook.xml.rels']), estrai(b, zip['xl/sharedStrings.xml'])]).then(function (x) {
      if (!x[0]) throw new Error('Il file non contiene fogli di lavoro.');
      var rel = {}, m, re = /<Relationship\b[^>]*>/g, fogli = [];
      while ((m = re.exec(x[1]))) rel[attr(m[0], 'Id')] = attr(m[0], 'Target');
      re = /<sheet\b[^>]*>/g;
      while ((m = re.exec(x[0]))) fogli.push({ nome: attr(m[0], 'name'), file: (rel[attr(m[0], 'r:id')] || '').replace(/^\/?(xl\/)?/, 'xl/') });
      return { zip: zip, fogli: fogli, ss: stringhe(x[2]) };
    });
  }
  function sezioneDa(v) {
    var t = String(v == null ? '' : v).toUpperCase();
    if (t.indexOf('INFO') >= 0 && t.indexOf('INFORMATIV') < 0) return 'I';
    if (t.indexOf('NOTE') >= 0 || t.indexOf('NOTA') >= 0 || t.indexOf('EVENTO') >= 0) return 'A';
    if (t.indexOf('BRIEFING') >= 0 || t.indexOf('CONTROLLI') >= 0 || t.indexOf('QUOTIDIAN') >= 0) return 'B';
    return '';
  }
  function briefingDaRighe(righe) {
    var h = -1, H = null, i;
    for (i = 0; i < Math.min(righe.length, 15); i++) {
      var R = (righe[i] || []).map(function (v) { return String(v == null ? '' : v).trim().toUpperCase(); });
      if (R.indexOf('SEZIONE') >= 0 && R.indexOf('TESTO') >= 0) { h = i; H = R; break; }
    }
    if (h < 0) return null;
    function col(a, b) { var c = H.indexOf(a); return c >= 0 ? c : (b ? H.indexOf(b) : -1); }
    var cs = col('SEZIONE'), cx = col('TESTO'), ca = col('AREA'), cd = col('DAL', 'DATA'), cl = col('AL'), ct = col('TITOLO'), voci = [], scartate = 0;
    function txt(r, c, max) { return c < 0 || r[c] == null ? '' : String(r[c]).replace(/\r\n?/g, '\n').trim().slice(0, max); }
    for (i = h + 1; i < righe.length && voci.length < 500; i++) {
      var r = righe[i] || [], x = txt(r, cx, 4000), t = txt(r, ct, 120);
      if (!x && !t) continue;
      var s = sezioneDa(r[cs]); if (!s) { scartate++; continue; }
      var q = s === 'I' ? { dal: '', al: '' } : dateVoce(cd >= 0 ? r[cd] : '', cl >= 0 ? r[cl] : '');
      if (!q) { scartate++; continue; }
      voci.push({ s: s, a: txt(r, ca, 60), dal: q.dal, al: q.al, t: t, x: x });
    }
    return { voci: voci, scartate: scartate };
  }
  // restituisce null se nel file non c'e' un foglio di briefing
  function leggiBriefing(buf) {
    var b = new Uint8Array(buf), W;
    if (b.length > 25 * 1024 * 1024) return Promise.reject(new Error('File troppo grande (massimo 25 MB).'));
    try { W = fogliDi(b); } catch (e) { return Promise.reject(e); }
    return W.then(function (w) {
      var trovato = null;
      return w.fogli.reduce(function (p, f) {
        return p.then(function () {
          if (trovato) return;
          return estrai(b, w.zip[f.file]).then(function (xml) {
            var r = briefingDaRighe(righeFoglio(xml, w.ss, 2000));
            if (r) trovato = { foglio: f.nome, voci: r.voci, scartate: r.scartate };
          });
        });
      }, Promise.resolve()).then(function () { return trovato; });
    });
  }

  var api = { dateVoce: dateVoce, leggiBriefing: leggiBriefing, briefingDaRighe: briefingDaRighe, leggiXlsx: leggiXlsx, interpreta: interpreta, turniDaRighe: turniDaRighe, pulisci: pulisci, giornoDa: giornoDa, oraDa: oraDa };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Piano = api;
})(typeof self !== 'undefined' ? self : this);
