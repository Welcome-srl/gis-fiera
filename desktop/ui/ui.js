/* GIS Fiera Ufficio – interfaccia. Tutto il testo entra con textContent: i nomi dei file non diventano mai codice. */
(function () {
  'use strict';
  var U = window.ufficio, Q = null, avvisi = [];
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function due(n) { return (n < 10 ? '0' : '') + n; }
  function ora(d) { d = new Date(d); return due(d.getHours()) + ':' + due(d.getMinutes()); }
  function quando(d) { if (!d) return ''; d = new Date(d); return d.toLocaleDateString('it-IT') + ' alle ' + ora(d); }
  function avviso(t) {
    avvisi.unshift({ o: ora(Date.now()), t: t }); avvisi = avvisi.slice(0, 60);
    var ul = $('avvisi'); ul.textContent = '';
    avvisi.forEach(function (a) { var li = el('li'); li.appendChild(el('span', 'o', a.o)); li.appendChild(el('span', null, a.t)); ul.appendChild(li); });
  }
  function nomeTipo(t) { return { piano: 'Piano', briefing: 'Briefing', posizioni: 'Posizioni' }[t] || '—'; }

  function disegna(q) {
    Q = q;
    // cartella dei dati non raggiungibile, oppure programma aperto su un altro PC: il lavoro si ferma
    var fermo = !!q.senzaDati || !!q.occupatoDa;
    $('fermo').hidden = !fermo; $('lavoro').hidden = fermo;
    if (fermo) {
      $('fermo-msg').textContent = q.occupatoDa ? 'Il programma è già aperto sul PC ' + q.occupatoDa.pc + ' (utente ' + q.occupatoDa.utente + ').' : 'La cartella dei dati non è raggiungibile.';
      $('fermo-nota').textContent = q.occupatoDa ? 'Sulla stessa cartella dei dati (' + q.cartellaDati + ') lavora un PC alla volta, per non sovrascrivere pacchetti e numerazione. Chiudi il programma sull\'altro PC, poi Riprova. Se l\'altro PC è spento o bloccato, puoi prendere il controllo qui.'
                                                : (q.erroreDati || '') + ' Se è su un\'unità di rete, controlla che sia collegata; il programma riprova da solo ogni 15 secondi.';
      $('fermo-forza').hidden = !q.occupatoDa; $('fermo-locale').hidden = !q.senzaDati || q.datiLocale;
      $('chiave-stato').textContent = '';
      return;
    }
    $('chiave-stato').textContent = q.chiave ? 'Chiave impostata · impronta ' + q.impronta : (q.chiaveDaReinserire ? 'Chiave da reinserire su questo PC' : 'Chiave non impostata');
    $('btn-chiave').textContent = q.chiave ? 'Cambia chiave' : (q.chiaveDaReinserire ? 'Reinserisci chiave' : 'Imposta chiave');
    // il messaggio chiave
    var m = $('messaggio'), d = $('dettaglio'), c = q.corrente;
    m.className = 'chiave-msg';
    if (!q.chiave && q.chiaveDaReinserire) { m.textContent = 'Reinserisci su questo PC la chiave in uso.'; m.classList.add('quieto'); d.textContent = 'I dati di lavoro ci sono già; la chiave non viaggia con loro e va inserita una volta su ogni PC e per ogni utente. Impronta attesa: ' + (q.improntaAttesa || '—') + '.'; }
    else if (!q.chiave) { m.textContent = 'Imposta la chiave dei pacchetti per cominciare.'; m.classList.add('quieto'); d.textContent = 'Senza chiave il pacchetto non viene preparato.'; }
    else if (!q.cartelle.length) { m.textContent = 'Collega almeno una cartella.'; m.classList.add('quieto'); d.textContent = ''; }
    else if (q.blocco) { m.textContent = q.blocco; m.classList.add('fermo'); d.textContent = c ? 'L\'ultimo pacchetto preparato resta il n. ' + c.numero + ' del ' + quando(c.creato) + '.' : ''; }
    else if (q.daInviare) {
      m.textContent = q.nonInviabile ? 'Pacchetto n. ' + c.numero + ' preparato, non ancora inviato.' : 'Pacchetto n. ' + c.numero + ' pronto da inviare.';
      d.textContent = 'Preparato il ' + quando(c.creato) + ' · ' + c.piani + (c.piani === 1 ? ' piano' : ' piani') + ', ' + c.turni + ' turni, ' + c.voci + ' voci di briefing, ' + c.posizioni + ' postazioni assegnate.' + (q.nonInviabile ? ' ' + q.nonInviabile : '');
    } else { m.textContent = 'Niente da inviare: i telefoni hanno il pacchetto n. ' + (q.inviato ? q.inviato.numero : '—') + '.'; m.classList.add('quieto'); d.textContent = c ? 'Preparato il ' + quando(c.creato) + '.' : ''; }
    $('btn-invia').disabled = !q.daInviare || !!q.nonInviabile;
    $('c-inviato').textContent = q.inviato ? 'n. ' + q.inviato.numero + ' · inviato il ' + quando(q.inviato.inviato) : 'nessun pacchetto inviato finora';
    $('c-riserva').textContent = q.riserva ? 'n. ' + q.riserva.numero + ' · inviato il ' + quando(q.riserva.inviato) + ' (quello di prima)' : 'non ancora disponibile: nasce al secondo invio';
    $('btn-c-inviato').hidden = !q.inviato; $('btn-c-riserva').hidden = !q.riserva;
    // le cartelle
    var box = $('cartelle'); box.textContent = '';
    q.cartelle.forEach(function (k) {
      var r = el('div', 'cart');
      r.appendChild(el('h3', null, k.reparto));
      var st = el('div', 'stato'), ko = !k.ok || k.vuota;
      st.appendChild(el('span', 'parola ' + (ko ? 'errore' : (k.pronto ? 'pronto' : '')), !k.ok ? 'Da sistemare' : (k.vuota ? 'Vuota' : (k.pronto ? 'Pronto' : 'In lavorazione'))));
      var b = el('button', 'act' + (k.pronto ? ' sec' : ''), k.pronto ? 'Riporta in lavorazione' : 'Segna pronto'); b.type = 'button'; b.disabled = ko;
      b.addEventListener('click', function () { U.pronto(k.i, !k.pronto).then(disegna); });
      st.appendChild(b); r.appendChild(st);
      r.appendChild(el('div', 'perc', k.percorso + (k.letto ? '  ·  letta alle ' + ora(k.letto) : '')));
      if (k.errore) r.appendChild(el('p', 'err', k.errore));
      var ul = el('ul', 'file');
      k.file.forEach(function (f) {
        var li = el('li', f.errore ? 'ko' : '');
        li.appendChild(el('span', 'n', f.nome)); li.appendChild(el('span', 't', nomeTipo(f.tipo)));
        li.appendChild(el('span', 'q', quando(f.modificato))); li.appendChild(el('span', 'd', f.errore || f.dettaglio));
        ul.appendChild(li);
      });
      if (!k.file.length && !k.errore) { var v = el('li'); v.appendChild(el('span', 'd', 'Nessun file Excel o CSV nella cartella.')); ul.appendChild(v); }
      r.appendChild(ul); box.appendChild(r);
    });
    if (q.assegnazioni && q.assegnazioni.numero) {       // le assegnazioni fatte in Anteprima hanno il loro «pronto», come una cartella
      var ra = el('div', 'cart'), sa = el('div', 'stato'), pa = q.assegnazioni.pronto;
      ra.appendChild(el('h3', null, 'Assegnazioni fatte nel programma'));
      sa.appendChild(el('span', 'parola ' + (pa ? 'pronto' : ''), pa ? 'Pronto' : 'In lavorazione'));
      var ba = el('button', 'act' + (pa ? ' sec' : ''), pa ? 'Riporta in lavorazione' : 'Segna pronto'); ba.type = 'button';
      ba.addEventListener('click', function () { U.prontoAssegna(!pa).then(disegna); });
      sa.appendChild(ba); ra.appendChild(sa);
      ra.appendChild(el('div', 'perc', q.assegnazioni.numero + (q.assegnazioni.numero === 1 ? ' postazione assegnata' : ' postazioni assegnate') + ' dalla scheda Anteprima · ogni modifica le riporta in lavorazione'));
      box.appendChild(ra);
    }
    for (var i = q.cartelle.length; i < q.slot; i++) box.appendChild(el('div', 'slot-vuoto', 'Slot ' + (i + 1) + ' libero'));
    $('avvio-stato').textContent = q.installato ? 'Avvio insieme a Windows: ' + (q.avvioAuto ? 'attivo (il programma parte ridotto a icona).' : 'non attivo.') : 'Versione non installata: l\'avvio insieme a Windows non è disponibile.';
    $('btn-avvio').hidden = !q.installato; $('btn-avvio').textContent = q.avvioAuto ? 'Disattiva' : 'Attiva';
    $('dati-stato').textContent = 'Cartella dei dati: ' + q.cartellaDati + (q.datiLocale ? ' (su questo PC).' : '.');
    $('btn-dati-locale').hidden = !!q.datiLocale;
    $('piede').textContent = 'Versione ' + (q.versione || '') + ' · le cartelle vengono controllate ogni 15 secondi finché il programma resta aperto.';
  }

  // ----------------------------------------------------------- finestre
  var aperta = null, daDove = null;
  function apri(id) { daDove = document.activeElement; $('velo').hidden = false; ['d-cartelle', 'd-chiave', 'd-riep', 'd-invio'].forEach(function (x) { $(x).hidden = x !== id; }); aperta = id; var f = $(id).querySelector('input,button'); if (f) f.focus(); }
  function chiudi() { $('velo').hidden = true; aperta = null; if (daDove && daDove.focus) daDove.focus(); }
  Array.prototype.forEach.call(document.querySelectorAll('[data-chiudi]'), function (b) { b.addEventListener('click', chiudi); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && aperta) chiudi(); });

  $('btn-cartelle').addEventListener('click', function () {
    var box = $('dc-righe'); box.textContent = ''; $('dc-msg').textContent = '';
    for (var i = 0; i < Q.slot; i++) (function (i) {
      var k = Q.cartelle[i] || { reparto: '', percorso: '' }, r = el('div', 'dc');
      r.appendChild(el('span', 'num', String(i + 1)));
      var a = el('input'); a.type = 'text'; a.maxLength = 40; a.placeholder = 'Reparto'; a.value = k.reparto; a.setAttribute('aria-label', 'Reparto, slot ' + (i + 1));
      var p = el('input'); p.type = 'text'; p.maxLength = 400; p.placeholder = 'Percorso della cartella'; p.value = k.percorso; p.spellcheck = false; p.setAttribute('aria-label', 'Percorso, slot ' + (i + 1));
      var s = el('button', 'lnk', 'Sfoglia'); s.type = 'button';
      s.addEventListener('click', function () { U.sfoglia(p.value).then(function (v) { if (v) { p.value = v; if (!a.value) a.value = v.split(/[\\\/]/).filter(Boolean).pop() || ''; } }); });
      r.appendChild(a); r.appendChild(p); r.appendChild(s); box.appendChild(r);
    })(i);
    apri('d-cartelle');
  });
  $('dc-ok').addEventListener('click', function () {
    var lista = Array.prototype.map.call($('dc-righe').querySelectorAll('.dc'), function (r) { var i = r.querySelectorAll('input'); return { reparto: i[0].value.trim(), percorso: i[1].value.trim() }; }).filter(function (x) { return x.percorso; });
    $('dc-ok').disabled = true;
    U.impostaCartelle(lista).then(function (q) { $('dc-ok').disabled = false; chiudi(); disegna(q); avviso('Cartelle collegate aggiornate: ' + (q.cartelle.map(function (c) { return c.reparto; }).join(', ') || 'nessuna') + '.'); },
      function (e) { $('dc-ok').disabled = false; $('dc-msg').textContent = String(e.message || e); });
  });

  var chiaveNuova = true;
  function modoChiave(nuova) {
    chiaveNuova = nuova;
    $('dk-t').textContent = nuova ? 'Chiave nuova' : 'Reinserisci la chiave in uso';
    $('dk-nota').textContent = nuova
      ? 'Una frase di almeno 12 caratteri, scelta dall\'ufficio. La stessa frase va inserita una volta su ogni telefono. Il programma non la conserva: tiene solo la chiave ricavata, su questo PC, protetta dal tuo account Windows.' + (Q.chiave || Q.chiaveDaReinserire ? ' ATTENZIONE: è una chiave nuova, tutti i telefoni e gli altri PC dovranno inserirla di nuovo.' : '')
      : 'Scrivi la frase già scelta dall\'ufficio. Il programma controlla che dia la stessa impronta della chiave in uso (' + (Q.improntaAttesa || '—') + '): telefoni e pacchetti restano validi.';
    $('dk-ok').textContent = nuova ? 'Imposta la chiave nuova' : 'Conferma la chiave';
    $('dk-modo').hidden = !Q.chiaveDaReinserire; $('dk-modo').textContent = nuova ? 'Reinserisci quella in uso' : 'Imposta una chiave nuova';
    $('dk-msg').textContent = '';
  }
  $('dk-modo').addEventListener('click', function () { modoChiave(!chiaveNuova); });
  $('btn-chiave').addEventListener('click', function () { $('dk-1').value = ''; $('dk-2').value = ''; modoChiave(!Q.chiaveDaReinserire); apri('d-chiave'); });
  $('dk-ok').addEventListener('click', function () {
    var a = $('dk-1').value, b = $('dk-2').value;
    if (a.trim().length < 12) { $('dk-msg').textContent = 'La frase deve avere almeno 12 caratteri.'; return; }
    if (a !== b) { $('dk-msg').textContent = 'Le due frasi non coincidono.'; return; }
    $('dk-ok').disabled = true;
    U.impostaChiave(a, chiaveNuova).then(function (q) { $('dk-ok').disabled = false; $('dk-1').value = ''; $('dk-2').value = ''; chiudi(); disegna(q); avviso((chiaveNuova ? 'Chiave nuova impostata.' : 'Chiave reinserita su questo PC.') + ' Impronta ' + q.impronta + ': ogni telefono mostra la stessa nel Menu dopo il primo pacchetto.'); },
      function (e) { $('dk-ok').disabled = false; $('dk-msg').textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': Error: /, ''); });
  });

  function pulito(e) { return String(e.message || e).replace(/^Error invoking remote method '[^']+': Error: /, ''); }
  function sposta(dove) {
    U.spostaDati(dove).then(function (r) { if (r && r.messaggio) avviso(r.messaggio); else if (r && r.fatto) avviso('Cartella dei dati: ' + r.cartella + (r.usatiEsistenti ? ' (usati i dati già presenti lì).' : ' (dati copiati; quelli di prima restano dove erano).') + ' Il programma si riavvia.'); },
      function (e) { avviso('Cartella dei dati non spostata: ' + pulito(e)); });
  }
  $('btn-dati').addEventListener('click', function () { sposta(''); });
  $('btn-dati-locale').addEventListener('click', function () { sposta('locale'); });
  $('fermo-locale').addEventListener('click', function () { sposta('locale'); });
  $('btn-dati-apri').addEventListener('click', function () { U.mostra('dati'); });
  $('fermo-riprova').addEventListener('click', function () { U.controlla().then(disegna); });
  $('fermo-forza').addEventListener('click', function () { U.forzaBlocco().then(disegna); });
  $('btn-avvio').addEventListener('click', function () { U.avvio(!Q.avvioAuto).then(disegna); });
  $('btn-rileggi').addEventListener('click', function () { $('btn-rileggi').disabled = true; U.controlla().then(function (q) { $('btn-rileggi').disabled = false; disegna(q); }); });
  $('btn-invia').addEventListener('click', function () {
    U.controlla().then(function (q) {
      disegna(q);
      if (!q.daInviare || q.nonInviabile) { avviso('Invio fermato: ' + (q.nonInviabile || 'niente da inviare') + ''); return; }
      var c = q.corrente;
      $('dr-testa').textContent = 'Pacchetto n. ' + c.numero + ' · ' + c.piani + (c.piani === 1 ? ' piano' : ' piani') + ', ' + c.turni + ' turni, ' + c.voci + ' voci di briefing, ' + c.posizioni + ' postazioni assegnate.';
      var tb = $('dr-righe'); tb.textContent = ''; $('dr-msg').textContent = '';
      q.cartelle.forEach(function (k) { k.file.forEach(function (f) {
        var tr = el('tr'); [k.reparto, f.nome, quando(f.modificato), nomeTipo(f.tipo) + ' · ' + f.dettaglio].forEach(function (t) { tr.appendChild(el('td', null, t)); }); tb.appendChild(tr);
      }); });
      apri('d-riep');
    });
  });
  $('dr-ok').addEventListener('click', function () {
    $('dr-ok').disabled = true;
    U.invia().then(function (r) {
      $('dr-ok').disabled = false;
      var ol = $('di-passi'); ol.textContent = '';
      $('di-testa').textContent = r.appunti ? 'WhatsApp si apre con il solo testo: il file va incollato tu.' : 'Il file non è stato copiato negli appunti: va trascinato nella chat.';
      (r.appunti ? [
        (r.via === 'desktop' ? 'In WhatsApp' : 'In WhatsApp Web, nel browser,') + ' scegli il gruppo dei telefoni di servizio.',
        'Fai clic nel campo dove si scrive il messaggio e premi Ctrl+V: compare il file «' + r.nome + '».',
        'Premi Invio. Il testo già scritto parte insieme al file.',
        'Torna qui e conferma.'
      ] : [
        (r.via === 'desktop' ? 'In WhatsApp' : 'In WhatsApp Web, nel browser,') + ' scegli il gruppo dei telefoni di servizio.',
        'Si è aperta la cartella con il file «' + r.nome + '» selezionato: trascinalo dentro la chat.',
        'Premi Invio.',
        'Torna qui e conferma.'
      ]).forEach(function (t) { ol.appendChild(el('li', null, t)); });
      apri('d-invio');
    }, function (e) { $('dr-ok').disabled = false; $('dr-msg').textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': Error: /, ''); });
  });
  $('di-file').addEventListener('click', function () { U.mostra('invio'); });
  $('di-copia').addEventListener('click', function () { U.ricopia().then(function (si) { $('di-testa').textContent = si ? 'File copiato di nuovo negli appunti: in WhatsApp premi Ctrl+V.' : 'La copia negli appunti non è riuscita: usa «Mostra il file» e trascinalo nella chat.'; }); });
  $('di-ok').addEventListener('click', function () { U.inviato().then(function (q) { chiudi(); disegna(q); avviso('Pacchetto n. ' + q.inviato.numero + ' segnato come inviato.' + (q.daInviare ? ' Attenzione: nel frattempo le cartelle sono cambiate, il pacchetto n. ' + q.corrente.numero + ' è ancora da inviare.' : '')); }, function (e) { avviso('Non segnato: ' + String(e.message || e)); chiudi(); }); });
  $('btn-c-inviato').addEventListener('click', function () { U.copia('inviato').then(function (p) { if (p) avviso('Copia del pacchetto sui telefoni salvata in ' + p); }); });
  $('btn-c-riserva').addEventListener('click', function () { U.copia('riserva').then(function (p) { if (p) avviso('Copia di riserva salvata in ' + p); }); });

  U.quandoCambia(function (r) {
    if (r.cambiate && r.cambiate.length) avviso(r.cambiate.join(', ') + (r.cambiate.length === 1 ? ': cartella cambiata' : ': cartelle cambiate') + (r.blocco ? ' — ' + r.blocco : (r.rifatto ? ' — pacchetto rifatto, da inviare quando il lavoro è finito.' : ' — contenuto invariato.')));
    U.quadro().then(disegna);
  });
  document.addEventListener('gis-quadro', function (e) { if (e.detail) disegna(e.detail); });
  U.quadro().then(disegna);
})();
