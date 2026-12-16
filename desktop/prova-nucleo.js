/* Prova del nucleo con dati finti creati al momento (nessun file reale). Esce con errore se qualcosa non torna. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib');
const { Ufficio } = require('./core.js');
const R = path.join(__dirname, 'risorse');

// --- un .xlsx minimo scritto a mano (zip senza compressione, stringhe in linea) ---
function crc32(b) { let c, t = crc32.t || (crc32.t = Array.from({ length: 256 }, (_, n) => { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; })); let r = 0xFFFFFFFF; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xFFFFFFFF) >>> 0; }
function zip(file) {
  const loc = [], cen = []; let off = 0;
  for (const [nome, testo] of file) {
    const n = Buffer.from(nome), d = Buffer.from(testo), z = zlib.deflateRawSync(d), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc32(d), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc32(d), 16); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    loc.push(h, n, z); cen.push(c, n); off += 30 + n.length + z.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(file.length, 8); e.writeUInt16LE(file.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function xlsx(nomeFoglio, righe) {
  const col = (i) => String.fromCharCode(65 + i);
  const dati = righe.map((r, i) => '<row r="' + (i + 1) + '">' + r.map((v, j) => v === '' || v == null ? '' : '<c r="' + col(j) + (i + 1) + '" t="inlineStr"><is><t>' + esc(v) + '</t></is></c>').join('') + '</row>').join('');
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + esc(nomeFoglio) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + dati + '</sheetData></worksheet>']
  ]);
}
const H = ['AREA', 'B/I', 'N. POSTAZIONI', 'SERVIZIO', 'EVENTO', 'DATA', '1 DALLE', '1 ALLE', 'tot ore 1', 'COGNOME NOME 1', '2 DALLE', '2 ALLE', 'tot ore 2', 'COGNOME NOME 2', 'TOT ORE MANSIONE', 'NOTE'];
const piano = (posti) => xlsx('Piano di prova', [['PIANO DI PROVA – DATI FINTI'], [], H].concat(posti.flatMap((p) => ['14/12/2026', '15/12/2026'].map((g) => [p + ' FIERAPROVA', 'B', '1', 'Zona', 'FIERAPROVA', g, '07:00', '13:30', '', 'FINTO UNO', '13:30', '20:00', '', 'FINTA DUE', '', '']))));

let fallite = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  NO  ') + m); if (!c) fallite++; };
(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'gisuff-')), mk = (n) => { const d = path.join(base, n); fs.mkdirSync(d); return d; };
  const a = mk('Controlli'), b = mk('Accoglienza'), dati = path.join(base, 'dati');
  const u = new Ufficio(dati, R);
  u.impostaCartelle([{ reparto: 'Controlli', percorso: a }, { reparto: 'Accoglienza', percorso: b }]);
  let r = await u.controlla(); ok(/Chiave/.test(r.blocco), 'senza chiave non si prepara nulla');
  await u.impostaChiaveDaFrase('frase di prova 2026');
  fs.writeFileSync(path.join(a, 'piano controlli.xlsx'), piano(['CANCELLI A1', 'SATE SUD']));
  r = await u.controlla(); ok(r.rifatto && u.stato.corrente.turni === 8, 'piano letto: ' + u.stato.corrente.turni + ' turni, pacchetto n. ' + u.stato.corrente.numero);
  fs.writeFileSync(path.join(b, 'piano accoglienza.xlsx'), piano(['GUARDAROBA HALL SUD']));
  fs.writeFileSync(path.join(b, 'note evento.csv'), '﻿AREA;DAL;AL;TITOLO;TESTO\r\nControlli;14/12/2026;15/12/2026;Accessi;"Riga uno\nriga due"\r\n');
  fs.writeFileSync(path.join(a, 'briefing.csv'), 'DATA;TITOLO;TESTO\r\n14/12/2026;Luned\xEC;Apertura alle 8\r\n', 'latin1');
  fs.writeFileSync(path.join(a, 'posizioni.csv'), 'Postazione;Servizio;Area;Latitudine;Longitudine;Punto fisso\r\nSATE SUD;controlli;HALL-SUD;;;SI\r\n');
  r = await u.controlla(); const q = u.quadro();
  ok(r.rifatto && q.totali.piani === 2 && q.totali.turni === 12 && q.totali.voci === 2 && q.totali.posizioni === 1, 'due reparti insieme: ' + JSON.stringify(q.totali));
  ok(/In lavorazione/.test(u.motivoNonInviabile()), 'non si invia finché le cartelle non sono pronte');
  u.segnaPronto(0, true); u.segnaPronto(1, true); ok(u.motivoNonInviabile() === '', 'tutte pronte: si può inviare');
  const f = u.preparaInvio(path.join(dati, 'invio')); u.segnaInviato();
  const bytes = new Uint8Array(fs.readFileSync(f)), o = await u.Pacc.apri(bytes, u.chiave);
  ok(o.piani.length === 2 && o.briefing.A.voci[0].x === 'Riga uno\nriga due' && o.briefing.B.voci[0].t === 'Lunedì' && o.posizioni['SATE SUD'].area === 'HALL-SUD', 'il pacchetto si riapre con la chiave e contiene tutto');
  ok(!fs.readFileSync(f).toString('latin1').includes('FINTO UNO'), 'nel file non ci sono nomi in chiaro');
  let no = ''; try { await u.Pacc.apri(bytes, await u.Pacc.chiaveDa('un\'altra frase 99', u.sale())); } catch (e) { no = e.chiave ? 'si' : ''; } ok(no === 'si', 'con la chiave sbagliata non si apre');
  fs.writeFileSync(path.join(b, 'rotto.xlsx'), 'non sono un excel'); const n = u.stato.corrente.numero;
  r = await u.controlla(); ok(!r.rifatto && u.stato.corrente.numero === n && /Da sistemare/.test(u.blocco), 'file illeggibile: il pacchetto resta quello di prima');
  fs.unlinkSync(path.join(b, 'rotto.xlsx')); fs.writeFileSync(path.join(a, 'briefing.csv'), 'DATA;TITOLO;TESTO\r\n15/12/2026;Nuovo;Testo\r\n');
  r = await u.controlla(); u.segnaPronto(0, true); u.segnaPronto(1, true); u.preparaInvio(path.join(dati, 'invio')); u.segnaInviato();
  ok(u.stato.riserva && u.stato.riserva.numero === n && u.stato.inviato.numero > n, 'secondo invio: la riserva è il pacchetto inviato prima');
  ok(!/FINTO|frase di prova/.test(fs.readFileSync(path.join(dati, 'stato.json'), 'utf8')), 'nello stato salvato non ci sono nomi né frase');
  // --- rilievi dell'audit ---
  // P1: una cartella cambia tra "Apri WhatsApp" e "Ho inviato": si registra il pacchetto consegnato, non quello nuovo
  fs.writeFileSync(path.join(a, 'briefing.csv'), 'DATA;TITOLO;TESTO\r\n15/12/2026;Terzo;Testo tre\r\n');
  await u.controlla(); u.segnaPronto(0, true); u.segnaPronto(1, true);
  const nInvio = u.stato.corrente.numero; u.preparaInvio(path.join(dati, 'invio'));
  fs.writeFileSync(path.join(a, 'briefing.csv'), 'DATA;TITOLO;TESTO\r\n15/12/2026;Quarto;Testo quattro\r\n');
  await u.controlla(); u.segnaInviato();
  ok(u.stato.inviato.numero === nInvio && u.stato.corrente.numero === nInvio + 1 && u.daInviare(), 'modifica durante l\'invio: registrato il n. ' + u.stato.inviato.numero + ', il n. ' + u.stato.corrente.numero + ' resta da inviare');
  const sui = await u.Pacc.apri(new Uint8Array(fs.readFileSync(path.join(dati, 'pacchetto-sui-telefoni.gisfiera'))), u.chiave);
  ok(sui.numero === nInvio && sui.briefing.B.voci[0].t === 'Terzo' && sui.reparti.join() === 'Controlli,Accoglienza', '«sui telefoni» contiene davvero il pacchetto consegnato, con l\'elenco dei reparti');
  // P3: cartella vuota
  const v = mk('Vuota'); u.impostaCartelle([{ reparto: 'Controlli', percorso: a }, { reparto: 'Accoglienza', percorso: b }, { reparto: 'Vuota', percorso: v }]);
  await u.controlla(); u.segnaPronto(0, true); u.segnaPronto(1, true); u.segnaPronto(2, true);
  ok(!u.stato.cartelle[2].pronto && /Cartella senza file: Vuota/.test(u.motivoNonInviabile()), 'cartella vuota: non si segna pronta e ferma l\'invio');
  fs.writeFileSync(path.join(v, 'vecchio.xls'), 'x'); await u.controlla();
  ok(/Da sistemare: Vuota/.test(u.blocco) && /non letto/.test(u.quadro().cartelle[2].file[0].errore), 'file .xls segnalato, non ignorato');
  u.impostaCartelle([{ reparto: 'Controlli', percorso: a }, { reparto: 'Accoglienza', percorso: b }]); await u.controlla(true);
  // V2: lo stesso piano due volte
  fs.copyFileSync(path.join(a, 'piano controlli.xlsx'), path.join(b, 'copia del piano.xlsx')); const nPrima = u.stato.corrente.numero;
  r = await u.controlla(); ok(!r.rifatto && u.stato.corrente.numero === nPrima && /stessi turni/.test(u.blocco), 'stessi turni in due file: pacchetto fermo (' + u.blocco.slice(0, 70) + '…)');
  fs.unlinkSync(path.join(b, 'copia del piano.xlsx')); await u.controlla();
  // P2: cambio chiave e riavvio -> il pacchetto vecchio non resta inviabile
  u.segnaPronto(0, true); u.segnaPronto(1, true); const vecchia = u.chiave, nK = u.stato.corrente.numero;
  await u.impostaChiaveDaFrase('una frase tutta nuova'); const nuova = u.chiave;
  const u3 = new Ufficio(dati, R); u3.impostaChiaveGrezza(nuova); r = await u3.controlla();
  const dopo = new Uint8Array(fs.readFileSync(path.join(dati, 'pacchetto.gisfiera')));
  let apre = false; try { await u3.Pacc.apri(dopo, nuova); apre = true; } catch (_) { /* resta false */ }
  let apreVecchia = false; try { await u3.Pacc.apri(dopo, vecchia); apreVecchia = true; } catch (_) { /* resta false */ }
  ok(r.rifatto && u3.stato.corrente.numero > nK && apre && !apreVecchia, 'cambio chiave + riavvio: pacchetto rifatto con la chiave nuova');
  // V1: errore di scrittura -> niente "tutto a posto", e si riprova
  const vera = fs.writeFileSync; let rotto = true;
  fs.writeFileSync = function (f) { if (rotto && String(f).endsWith('pacchetto.gisfiera.tmp')) { const e = new Error('disco pieno'); e.code = 'ENOSPC'; throw e; } return vera.apply(fs, arguments); };
  fs.writeFileSync(path.join(a, 'briefing.csv'), 'DATA;TITOLO;TESTO\r\n15/12/2026;Quinto;Testo cinque\r\n'); const nE = u3.stato.corrente.numero;
  r = await u3.controlla(); ok(!r.rifatto && /non si è potuto scrivere/.test(u3.blocco) && u3.motivoNonInviabile() !== '', 'errore di scrittura: invio fermo e avviso');
  rotto = false; r = await u3.controlla(); fs.writeFileSync = vera;
  ok(r.rifatto && u3.stato.corrente.numero === nE + 1 && u3.blocco === '', 'al giro dopo il pacchetto viene riscritto da solo');
  // V7/V6: date impossibili e illeggibili
  fs.writeFileSync(path.join(a, 'briefing.csv'), 'DATA;TITOLO;TESTO\r\n31/02/2026;Impossibile;x\r\nboh;Illeggibile;y\r\n15/12/2026;Buona;z\r\n'); await u3.controlla();
  const fb = u3.quadro().cartelle[0].file.find((f) => f.nome === 'briefing.csv');
  ok(/briefing controlli: 1/.test(fb.dettaglio) && /2 righe scartate/.test(fb.dettaglio), 'date impossibili o illeggibili: righe scartate e dichiarate (' + fb.dettaglio + ')');
  // assegnazione dal programma: il pacchetto torna in lavorazione finche' non viene confermata
  u3.segnaPronto(0, true); u3.segnaPronto(1, true); const nA = u3.stato.corrente.numero;
  ok(u3.motivoNonInviabile() === '', 'prima dell\'assegnazione il pacchetto è inviabile');
  u3.assegna('SATE SUD', { area: 'CANC-SUD', servizio: 'controlli' }); await u3.controlla();
  ok(u3.stato.corrente.numero === nA + 1 && /assegnazioni fatte nel programma/.test(u3.motivoNonInviabile()) && u3.stato.cartelle.every((c) => c.pronto), 'assegnazione: pacchetto rifatto e fermo (' + u3.motivoNonInviabile().slice(0, 60) + '…), le cartelle restano pronte');
  u3.segnaProntoAssegna(true); ok(u3.motivoNonInviabile() === '', 'assegnazioni segnate pronte: si può inviare');
  const u4 = new Ufficio(dati, R); u4.impostaChiaveGrezza(nuova); await u4.controlla(); u4.assegna('SATE SUD', {}); await u4.controlla();
  ok(u4.motivoNonInviabile() === '' && !u4.assegnaInLavorazione(), 'tolta l\'ultima assegnazione non resta nulla da confermare');
  fs.rmSync(base, { recursive: true, force: true });
  console.log(fallite ? 'FALLITE: ' + fallite : 'TUTTO OK'); process.exit(fallite ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
