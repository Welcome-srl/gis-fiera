/* GIS Fiera Ufficio – nucleo (senza interfaccia): cartelle collegate, lettura dei file,
 * pacchetto unico cifrato, stato "pronto" per cartella, ultimo inviato e copia di riserva.
 *
 * Regole:
 *  - fino a 5 cartelle, una per reparto; si leggono solo i file .xlsx e .csv della cartella (non le sottocartelle);
 *  - a ogni aggiunta o modifica il pacchetto viene rifatto per intero e sovrascritto;
 *  - se anche un solo file non si legge, il pacchetto NON viene rifatto: resta quello di prima;
 *  - una modifica riporta la cartella a "in lavorazione"; si invia solo quando tutte sono "pronte";
 *  - una cartella senza file non puo' essere segnata pronta; gli stessi turni in due file fermano il pacchetto;
 *  - all'invio si registra il pacchetto davvero consegnato a WhatsApp (quello messo da parte al momento dell'invio),
 *    anche se nel frattempo le cartelle sono cambiate: la copia di riserva diventa il pacchetto inviato prima.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_CARTELLE = 5, MAX_FILE = 60, MAX_BYTE = 25 * 1024 * 1024;
const F_CORRENTE = 'pacchetto.gisfiera', F_ININVIO = 'pacchetto-in-invio.gisfiera', F_INVIATO = 'pacchetto-sui-telefoni.gisfiera', F_RISERVA = 'pacchetto-riserva.gisfiera';
const NON_LETTI = ['.xls', '.xlsm', '.xlsb', '.ods', '.numbers'];     // fogli di calcolo che il programma non legge: vanno segnalati, non ignorati

class Ufficio {
  /** dir = cartella dei dati del programma; risorse = cartella con js/ e data/ dell'app. */
  constructor(dir, risorse) {
    this.dir = dir;
    this.Piano = require(path.join(risorse, 'js', 'piano.js'));
    this.Pacc = require(path.join(risorse, 'js', 'pacchetto.js'));
    this.Luoghi = require(path.join(risorse, 'js', 'luoghi.js'));
    this.risorse = risorse;
    const aree = JSON.parse(fs.readFileSync(path.join(risorse, 'data', 'aree.geojson'), 'utf8'));
    this.regole = { aree: {}, servizi: {}, limiti: this.Pacc.LIMITI };
    this.aree = [];
    aree.features.forEach((f) => {
      const p = f.properties || {};
      if (!f.geometry || f.geometry.type !== 'Point' || typeof p.codice !== 'string' || typeof p.nome !== 'string') return;
      this.regole.aree[p.codice] = 1;
      this.aree.push({ codice: p.codice, nome: p.nome, tipo: String(p.tipo || ''), nelPiano: typeof p.nel_piano === 'string' ? p.nel_piano : '',
                       servizi: Array.isArray(p.servizi) ? p.servizi.filter((x) => this.Pacc.SERVIZI.indexOf(x) >= 0) : [], lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] });
    });
    this.Pacc.SERVIZI.forEach((s) => { this.regole.servizi[s] = 1; });
    fs.mkdirSync(dir, { recursive: true });
    this.fileStato = path.join(dir, 'stato.json');
    this.stato = { cartelle: [], numero: 0, corrente: null, inInvio: null, inviato: null, riserva: null, chiaveSalvata: '', sale: '' };
    try { Object.assign(this.stato, JSON.parse(fs.readFileSync(this.fileStato, 'utf8'))); } catch (_) { /* primo avvio */ }
    if (!Array.isArray(this.stato.cartelle)) this.stato.cartelle = [];
    this.stato.cartelle = this.stato.cartelle.slice(0, MAX_CARTELLE).filter((c) => c && typeof c.percorso === 'string');
    this.letture = {};            // percorso -> risultato dell'ultima lettura (in memoria: contiene i nomi)
    this.chiave = null;           // 32 byte, solo in memoria
    this.blocco = '';             // perche' il pacchetto non e' stato rifatto
    this.occupato = false;
    // assegnazioni fatte dall'anteprima del programma (postazione -> area e servizio): entrano nel pacchetto e vincono sui file CSV
    this.fileAssegna = path.join(dir, 'assegnazioni.json');
    this.assegnazioni = {};
    try { const o = JSON.parse(fs.readFileSync(this.fileAssegna, 'utf8')); if (o && typeof o === 'object' && !Array.isArray(o)) this.assegnazioni = o; } catch (_) { /* nessuna */ }
    this.daRifare = false;        // l'ultimo tentativo di scrivere il pacchetto e' fallito: si riprova al giro dopo
  }

  salva() {
    const tmp = this.fileStato + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.stato, null, 1));
    fs.renameSync(tmp, this.fileStato);
  }
  percorso(f) { return path.join(this.dir, f); }

  // ------------------------------------------------------------ chiave
  /**
   * nuova = true: chiave nuova, con un sale nuovo (casuale) che verra' scritto in testa a ogni pacchetto.
   * nuova = false: la frase gia' in uso viene reinserita (altro PC, altro utente): stesso sale, e deve dare la stessa impronta.
   */
  async impostaChiaveDaFrase(frase, nuova) {
    if (nuova === false) {
      const sale = this.sale(); if (!sale) throw new Error('Non c\'è ancora una chiave in uso: impostane una nuova.');
      const prima = this.chiave;
      this.chiave = await this.Pacc.chiaveDa(frase, sale);
      const attesa = this.stato.improntaChiave || (this.stato.corrente && this.stato.corrente.chiave) || '';
      if (attesa && this.impronta() !== attesa) { this.chiave = prima; throw new Error('La frase non è quella in uso (impronta attesa ' + attesa + '). Controlla maiuscole e spazi.'); }
      this.stato.improntaChiave = this.impronta(); this.salva();
      return this.chiave;
    }
    const sale = this.Pacc.nuovoSale();
    const k = await this.Pacc.chiaveDa(frase, sale);
    this.chiave = k; this.stato.sale = Buffer.from(sale).toString('base64'); this.stato.improntaChiave = this.impronta(); this.salva();
    return this.chiave;
  }
  sale() { try { const b = Buffer.from(this.stato.sale || '', 'base64'); return b.length === 16 ? new Uint8Array(b) : null; } catch (_) { return null; } }
  impostaChiaveGrezza(bytes) { this.chiave = bytes && bytes.length === 32 ? new Uint8Array(bytes) : null; }
  /** Impronta breve della chiave: serve a confrontare a voce PC e telefono, non a ricostruirla. */
  impronta() {
    if (!this.chiave) return '';
    return crypto.createHash('sha256').update(Buffer.concat([Buffer.from('gisfiera.impronta'), Buffer.from(this.chiave)])).digest('hex').slice(0, 8).toUpperCase().replace(/(.{4})/, '$1-');
  }

  // ---------------------------------------------------------- cartelle
  impostaCartelle(lista) {
    const viste = {}, nuove = [];
    (lista || []).slice(0, MAX_CARTELLE).forEach((c) => {
      const p = String((c && c.percorso) || '').trim(); if (!p) return;
      const norm = path.resolve(p), k = norm.toLowerCase();
      if (viste[k]) return; viste[k] = 1;
      const prima = this.stato.cartelle.find((x) => x.percorso.toLowerCase() === k);
      nuove.push({ reparto: String((c && c.reparto) || '').trim().slice(0, 40) || path.basename(norm) || 'Reparto', percorso: norm,
                   pronto: prima ? !!prima.pronto : false, firma: prima ? prima.firma || '' : '' });
    });
    Object.keys(this.letture).forEach((k) => { if (!nuove.some((c) => c.percorso === k)) delete this.letture[k]; });
    this.stato.cartelle = nuove;
    this.salva();
  }
  segnaPronto(i, si) {
    const c = this.stato.cartelle[i]; if (!c) return;
    const l = this.letture[c.percorso];
    c.pronto = !!si && !!l && l.ok && !l.vuota;
    this.salva();
  }

  elenca(c) {
    let voci;
    try { voci = fs.readdirSync(c.percorso, { withFileTypes: true }); }
    catch (e) { return { errore: e.code === 'ENOENT' ? 'La cartella non esiste o non è raggiungibile.' : 'La cartella non si legge (' + (e.code || e.message) + ').' }; }
    const file = [];
    for (const v of voci) {
      if (!v.isFile()) continue;
      const n = v.name, est = path.extname(n).toLowerCase();
      if (n.startsWith('~$') || n.startsWith('.') || (est !== '.xlsx' && est !== '.csv' && NON_LETTI.indexOf(est) < 0)) continue;
      let st; try { st = fs.statSync(path.join(c.percorso, n)); } catch (_) { continue; }
      file.push({ nome: n, est, byte: st.size, modificato: Math.round(st.mtimeMs) });
    }
    file.sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
    return { file };
  }
  firma(file) { return crypto.createHash('sha1').update(file.map((f) => f.nome + '|' + f.byte + '|' + f.modificato).join('\n')).digest('hex'); }

  async leggiFile(c, f) {
    const r = { nome: f.nome, modificato: f.modificato, tipo: '', dettaglio: '', errore: '' };
    try {
      if (NON_LETTI.indexOf(f.est) >= 0) throw new Error('Formato ' + f.est + ' non letto: salva il file come .xlsx (oppure spostalo in una sottocartella).');
      if (f.byte > MAX_BYTE) throw new Error('File troppo grande (massimo 25 MB).');
      if (f.byte === 0) throw new Error('Il file è vuoto.');
      const b = fs.readFileSync(path.join(c.percorso, f.nome));
      const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
      if (f.est === '.xlsx') {
        const br = await this.Piano.leggiBriefing(buf);
        if (br) {
          r.tipo = 'briefing'; r.parti = {};
          br.voci.forEach((v) => { (r.parti[v.s] || (r.parti[v.s] = [])).push(v); });
          r.voci = br.voci.length; r.dettaglio = br.voci.length + ' voci di briefing' + (br.scartate ? ' · ' + br.scartate + ' righe scartate (sezione o data non riconosciuta)' : '');
          if (!br.voci.length) throw new Error('Il foglio di briefing è vuoto.');
        } else {
          const p = await this.Piano.leggiXlsx(buf);
          if (!p.turni.length) throw new Error('Il piano non contiene turni.');
          r.tipo = 'piano';
          r.piano = { file: f.nome.slice(0, 80), foglio: String(p.foglio).trim().slice(0, 60), reparto: c.reparto, caricato: new Date(f.modificato).toISOString(),
                      turni: p.turni, eventi: (p.eventi || []).slice(0, 40), ignorati: p.fogliIgnorati.map((n) => String(n).trim().slice(0, 40)).slice(0, 20) };
          const gg = {}; p.turni.forEach((t) => { gg[t.g] = 1; }); const g = Object.keys(gg).sort();
          r.turni = p.turni.length; r.dal = g[0]; r.al = g[g.length - 1];
          r.dettaglio = p.turni.length + ' turni, dal ' + it(g[0]) + ' al ' + it(g[g.length - 1]) + (p.scartate ? ' (' + p.scartate + ' righe senza data scartate)' : '');
        }
      } else {
        const righe = this.Pacc.righeCsv(this.Pacc.decodifica(buf)), tipo = this.Pacc.tipoTabella(righe);
        if (tipo === 'briefing') {
          r.tipo = 'briefing'; r.parti = this.Pacc.briefingDaTabella(righe, '');
          r.voci = Object.keys(r.parti).reduce((n, k) => n + r.parti[k].length, 0);
          r.dettaglio = Object.keys(r.parti).map((k) => ({ A: 'note evento', B: 'briefing controlli', I: 'info base' }[k] || k) + ': ' + r.parti[k].length).join(', ') + (r.parti.scartate ? ' · ' + r.parti.scartate + ' righe scartate (data non riconosciuta)' : '');
          if (!r.voci) throw new Error('Nessuna voce da caricare (le righe di esempio non contano).');
        } else if (tipo === 'posizioni') {
          const p = this.Pacc.posizioniDaTabella(righe, this.regole);
          r.tipo = 'posizioni'; r.posizioni = p.posizioni; r.righe = p.righe; r.dettaglio = p.righe + ' postazioni assegnate';
          if (!p.righe) throw new Error('Nessuna riga valida nel file delle posizioni.');
        } else throw new Error('Colonne non riconosciute: non è un briefing né un file di posizioni.');
      }
    } catch (e) {
      r.errore = String((e && e.message) || e).slice(0, 200);
      if (/EBUSY|EPERM|EACCES/.test(String(e && e.code))) r.errore = 'Il file è in uso da un altro programma: chiudilo e salvalo.';
    }
    return r;
  }

  /**
   * Controlla le cartelle. Rilegge quelle cambiate (o con errori) e, se serve, rifa' il pacchetto.
   * Restituisce { cambiate: [reparti], rifatto: bool, blocco: '' }.
   */
  async controlla(forza) {
    if (this.occupato) return { cambiate: [], rifatto: false, blocco: this.blocco, saltato: true };
    this.occupato = true;
    try {
      const cambiate = [];
      for (const c of this.stato.cartelle) {
        const el = this.elenca(c), prima = this.letture[c.percorso];
        if (el.errore) {
          if (!prima || prima.errore !== el.errore) { this.letture[c.percorso] = { ok: false, errore: el.errore, file: [], letto: Date.now() }; cambiate.push(c.reparto); c.pronto = false; }
          continue;
        }
        const firma = this.firma(el.file);
        const daRileggere = forza || !prima || prima.firma !== firma || (!prima.ok && Date.now() - prima.letto > 20000);
        if (!daRileggere) continue;
        if (el.file.length > MAX_FILE) { this.letture[c.percorso] = { ok: false, errore: 'Troppi file nella cartella (massimo ' + MAX_FILE + ').', file: [], firma, letto: Date.now() }; cambiate.push(c.reparto); c.pronto = false; continue; }
        const file = [];
        for (const f of el.file) file.push(await this.leggiFile(c, f));
        const ok = file.every((f) => !f.errore);
        this.letture[c.percorso] = { ok, vuota: file.length === 0, errore: '', file, firma, letto: Date.now() };
        if (file.length === 0) c.pronto = false;
        if (c.firma !== firma) { c.firma = firma; c.pronto = false; cambiate.push(c.reparto); }
        else if (prima && prima.ok !== ok) cambiate.push(c.reparto);
      }
      let rifatto = false;
      const chiaveCambiata = !!this.stato.corrente && this.stato.corrente.chiave !== this.impronta();
      if (cambiate.length || forza || this.daRifare || chiaveCambiata || (!this.stato.corrente && this.stato.cartelle.length)) {
        try { rifatto = await this.rifai(); this.daRifare = false; }
        catch (e) {                                   // disco pieno, file bloccato...: lo stato NON deve dire "tutto a posto"
          this.daRifare = true;
          this.blocco = 'Il pacchetto non si è potuto scrivere (' + String((e && (e.code || e.message)) || e).slice(0, 80) + '). Il programma riprova da solo; intanto non si può inviare.';
        }
      }
      if (cambiate.length) this.salva();
      return { cambiate, rifatto, blocco: this.blocco };
    } finally { this.occupato = false; }
  }

  /** Mette insieme tutto quello che le cartelle contengono. */
  contenuto() {
    const piani = [], brief = {}, posizioni = {}, righe = [];
    let turni = 0, voci = 0;
    for (const c of this.stato.cartelle) {
      const l = this.letture[c.percorso]; if (!l) continue;
      for (const f of l.file) {
        righe.push({ reparto: c.reparto, file: f.nome, modificato: f.modificato, tipo: f.tipo, dettaglio: f.dettaglio, errore: f.errore });
        if (f.errore) continue;
        if (f.tipo === 'piano') { piani.push(f.piano); turni += f.piano.turni.length; }
        if (f.tipo === 'briefing') Object.keys(f.parti).forEach((k) => {
          const d = brief[k] || (brief[k] = { file: '', caricato: '', voci: [], doc: [] });
          d.voci = d.voci.concat(f.parti[k]); d.doc.push(f.nome); voci += f.parti[k].length;
          const q = new Date(f.modificato).toISOString(); if (q > d.caricato) d.caricato = q;
        });
        if (f.tipo === 'posizioni') Object.assign(posizioni, f.posizioni);
      }
    }
    // le scelte fatte nel programma si sovrappongono a quelle dei file, campo per campo
    Object.keys(this.assegnazioni).forEach((l) => {
      const a = this.assegnazioni[l], base = Object.prototype.hasOwnProperty.call(posizioni, l) ? Object.assign({}, posizioni[l]) : {};
      if (a.area && this.regole.aree[a.area]) base.area = a.area;
      if (a.servizio && this.regole.servizi[a.servizio]) base.servizio = a.servizio;
      if (a.fisso === false) { base.fisso = false; delete base.lat; delete base.lon; }
      if (typeof base.servizio !== 'string') base.servizio = '';
      posizioni[l] = base;
    });
    const troppe = [];
    Object.keys(brief).forEach((k) => { const d = brief[k]; d.file = (d.doc.length === 1 ? d.doc[0] : d.doc.length + ' documenti').slice(0, 80); delete d.doc; if (d.voci.length > 500) troppe.push(({ A: 'note evento', B: 'briefing controlli', I: 'info base' }[k] || k) + ' (' + d.voci.length + ')'); });
    // lo stesso turno (postazione, giorno, ora, nominativo) in due file diversi = piano caricato due volte
    const visto = new Map(), doppi = new Map();
    piani.forEach((p, i) => p.turni.forEach((t) => {
      if (!t.n) return;
      const k = t.a + '|' + t.g + '|' + t.da + '|' + t.n, j = visto.get(k);
      if (j === undefined) visto.set(k, i); else if (j !== i) { const c = Math.min(i, j) + '|' + Math.max(i, j); doppi.set(c, (doppi.get(c) || 0) + 1); }
    }));
    const doppioni = Array.from(doppi.entries()).map(([c, n]) => { const [a, b] = c.split('|'); return '«' + piani[a].file + '» e «' + piani[b].file + '» (' + n + ' turni uguali)'; });
    return { piani, brief, posizioni, righe, turni, voci, nPos: Object.keys(posizioni).length, troppe, doppioni };
  }

  async rifai() {
    this.blocco = '';
    const cc = this.stato.cartelle;
    if (!cc.length) { this.blocco = 'Nessuna cartella collegata.'; return false; }
    if (!this.chiave) { this.blocco = 'Chiave non impostata.'; return false; }
    const rotte = cc.filter((c) => { const l = this.letture[c.percorso]; return !l || !l.ok; });
    if (rotte.length) { this.blocco = 'Da sistemare: ' + rotte.map((c) => c.reparto).join(', ') + '. Il pacchetto resta quello di prima.'; return false; }
    const k = this.contenuto();
    if (!k.piani.length && !k.voci) { this.blocco = 'Nelle cartelle non c\'è ancora nessun piano o briefing.'; return false; }
    if (k.piani.length > 12) { this.blocco = 'Troppi piani (massimo 12): ' + k.piani.length + '.'; return false; }
    if (k.doppioni.length) { this.blocco = 'Gli stessi turni sono in due file: ' + k.doppioni.slice(0, 2).join('; ') + '. Tienine uno solo. Il pacchetto resta quello di prima.'; return false; }
    if (k.troppe.length) { this.blocco = 'Troppe voci di briefing (massimo 500 per sezione): ' + k.troppe.join(', ') + '. Il pacchetto resta quello di prima.'; return false; }
    const sale = this.sale(); if (!sale) { this.blocco = 'Chiave da reimpostare.'; return false; }
    const reparti = cc.map((c) => c.reparto);
    const impronta = crypto.createHash('sha256').update(JSON.stringify([k.piani, k.brief, k.posizioni, reparti, this.impronta()])).digest('hex');
    if (this.stato.corrente && this.stato.corrente.impronta === impronta && fs.existsSync(this.percorso(F_CORRENTE))) return false;   // niente di nuovo
    const numero = (this.stato.numero || 0) + 1, creato = new Date().toISOString();
    const bytes = await this.Pacc.chiudi({ v: 1, numero, creato, reparti, piani: k.piani, briefing: k.brief, posizioni: k.posizioni }, this.chiave, sale);
    const tmp = this.percorso(F_CORRENTE + '.tmp');
    fs.writeFileSync(tmp, Buffer.from(bytes)); fs.renameSync(tmp, this.percorso(F_CORRENTE));
    this.stato.numero = numero;
    this.stato.corrente = { numero, creato, impronta, chiave: this.impronta(), reparti, byte: bytes.length, piani: k.piani.length, turni: k.turni, voci: k.voci, posizioni: k.nPos };
    this.salva();
    return true;
  }

  // ------------------------------------------------------------- invio
  motivoNonInviabile() {
    if (this.blocco) return this.blocco;
    if (!this.stato.corrente || !fs.existsSync(this.percorso(F_CORRENTE))) return 'Il pacchetto non è ancora stato preparato.';
    if (this.stato.corrente.chiave !== this.impronta()) return 'La chiave è cambiata: il pacchetto va rifatto (Rileggi le cartelle adesso).';
    const vuote = this.stato.cartelle.filter((c) => { const l = this.letture[c.percorso]; return l && l.vuota; });
    if (vuote.length) return 'Cartella senza file: ' + vuote.map((c) => c.reparto).join(', ') + '. Aggiungi i file oppure togli la cartella da «Modifica cartelle».';
    const no = this.stato.cartelle.filter((c) => !c.pronto);
    if (!no.length && this.assegnaInLavorazione()) return 'In lavorazione: assegnazioni fatte nel programma. Controllale in Anteprima e segnale pronte.';
    if (no.length) return 'In lavorazione: ' + no.map((c) => c.reparto).concat(this.assegnaInLavorazione() ? ['assegnazioni del programma'] : []).join(', ') + '. Si invia quando tutte le cartelle sono pronte.';
    return '';
  }
  daInviare() { return !!this.stato.corrente && (!this.stato.inviato || this.stato.inviato.numero !== this.stato.corrente.numero); }
  /** Copia il pacchetto corrente in `dest` con un nome parlante, pronto da allegare. */
  preparaInvio(destDir) {
    const m = this.motivoNonInviabile(); if (m) throw new Error(m);
    const c = this.stato.corrente, d = new Date(c.creato);
    const due = (n) => String(n).padStart(2, '0');
    const nome = 'GIS Fiera pacchetto n' + c.numero + ' ' + d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate()) + ' ' + due(d.getHours()) + '.' + due(d.getMinutes()) + '.gisfiera';
    fs.mkdirSync(destDir, { recursive: true });
    for (const f of fs.readdirSync(destDir)) if (f.endsWith('.gisfiera')) { try { fs.unlinkSync(path.join(destDir, f)); } catch (_) { /* in uso */ } }
    const dest = path.join(destDir, nome);
    // si mette da parte ESATTAMENTE il pacchetto che sta per essere consegnato: e' questo che verra' registrato come inviato
    fs.copyFileSync(this.percorso(F_CORRENTE), this.percorso(F_ININVIO));
    fs.copyFileSync(this.percorso(F_ININVIO), dest);
    this.stato.inInvio = Object.assign({}, c); this.salva();
    return dest;
  }
  /** Registra come inviato il pacchetto messo da parte da preparaInvio, non quello corrente (che nel frattempo puo' essere cambiato). */
  segnaInviato() {
    const c = this.stato.inInvio;
    if (!c || !fs.existsSync(this.percorso(F_ININVIO))) throw new Error('Nessun invio in corso: riapri il riepilogo.');
    if (this.stato.inviato && this.stato.inviato.numero === c.numero) { this.stato.inInvio = null; this.salva(); return false; }
    if (this.stato.inviato && fs.existsSync(this.percorso(F_INVIATO))) { fs.copyFileSync(this.percorso(F_INVIATO), this.percorso(F_RISERVA)); this.stato.riserva = this.stato.inviato; }
    fs.copyFileSync(this.percorso(F_ININVIO), this.percorso(F_INVIATO));
    this.stato.inviato = { numero: c.numero, creato: c.creato, inviato: new Date().toISOString(), reparti: c.reparti || [], piani: c.piani, turni: c.turni, voci: c.voci, posizioni: c.posizioni };
    this.stato.inInvio = null;
    this.salva();
    return true;
  }
  /** Salva una copia di 'inviato' (quello sui telefoni) o 'riserva' (quello inviato prima). */
  esporta(quale, dest) {
    const f = quale === 'riserva' ? F_RISERVA : (quale === 'inviato' ? F_INVIATO : F_CORRENTE);
    if (!fs.existsSync(this.percorso(f))) throw new Error('Questa copia non esiste ancora.');
    fs.copyFileSync(this.percorso(f), dest);
  }

  /** Assegna (o toglie, con area e servizio vuoti) area e servizio a una postazione. Il pacchetto andra' rifatto. */
  assegna(luogo, scelta) {
    const l = this.Piano.pulisci(luogo); if (!l || l === '__PROTO__' || l === 'CONSTRUCTOR' || l === 'PROTOTYPE') throw new Error('Postazione non valida.');
    const area = scelta && this.regole.aree[scelta.area] ? scelta.area : '', servizio = scelta && this.regole.servizi[scelta.servizio] ? scelta.servizio : '';
    const senza = !!(scelta && scelta.senzaPunto);
    if (!area && !servizio && !senza) delete this.assegnazioni[l];
    else { this.assegnazioni[l] = { area, servizio }; if (senza) this.assegnazioni[l].fisso = false; }
    const tmp = this.fileAssegna + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(this.assegnazioni, null, 1)); fs.renameSync(tmp, this.fileAssegna);
    this.stato.assegnaPronto = false;                 // come per le cartelle: una modifica riporta a "in lavorazione"
    this.salva();
    this.daRifare = true;
  }
  segnaProntoAssegna(si) { this.stato.assegnaPronto = !!si; this.salva(); }
  assegnaInLavorazione() { return Object.keys(this.assegnazioni).length > 0 && this.stato.assegnaPronto === false; }

  /**
   * Anteprima di cio' che i telefoni mostreranno con il contenuto attuale delle cartelle: postazioni (nome interpretato
   * sull'insieme dei piani, come sul telefono), area e servizio di ciascuna, turni per giorno. I nominativi solo se richiesti.
   */
  anteprima(conNomi) {
    const k = this.contenuto(), ev = {}, tutti = [];
    k.piani.forEach((p) => { p.turni.forEach((t) => tutti.push(t)); (p.eventi || []).forEach((e) => { ev[e] = 1; }); });
    const I = this.Piano.interpreta(tutti.map((t) => t.a), Object.keys(ev)), luoghi = {}, giorni = {};
    const perGiorno = {};
    tutti.forEach((t) => {
      const l = I.luogo[t.a] || t.a; giorni[t.g] = 1;
      if (!luoghi[l]) {
        const pos = Object.prototype.hasOwnProperty.call(k.posizioni, l) ? k.posizioni[l] : null, pa = this.Luoghi.areaProposta(l, this.aree);
        const area = pos && pos.area ? pos.area : pa;
        luoghi[l] = { area, servizio: (pos && pos.servizio) || this.Luoghi.servizioProposto(l, this.aree, pa), areaProposta: pa, servizioProposto: this.Luoghi.servizioProposto(l, this.aree, pa),
                      aMano: !!(pos && (pos.area || pos.servizio)), nelProgramma: Object.prototype.hasOwnProperty.call(this.assegnazioni, l), senzaPunto: !!(pos && pos.fisso === false), zona: t.z || '', giorni: {} };
      }
      luoghi[l].giorni[t.g] = 1;
      const r = { l, da: t.da, al: t.al, vuoto: !t.n, nt: t.nt || '' }; if (conNomi) r.n = t.n;
      (perGiorno[t.g] || (perGiorno[t.g] = [])).push(r);
    });
    Object.keys(luoghi).forEach((l) => { luoghi[l].giorni = Object.keys(luoghi[l].giorni).length; });
    let pad = { type: 'FeatureCollection', features: [] };
    try { pad = JSON.parse(fs.readFileSync(path.join(this.risorse, 'data', 'padiglioni.geojson'), 'utf8')); } catch (_) { /* senza sagome */ }
    return { giorni: Object.keys(giorni).sort(), luoghi, turni: perGiorno, aree: this.aree, padiglioni: pad, conNomi: !!conNomi, servizi: this.Pacc.SERVIZI,
             pronta: this.stato.cartelle.length > 0 && this.stato.cartelle.every((c) => { const x = this.letture[c.percorso]; return x && x.ok; }) };
  }

  /** Quadro completo per l'interfaccia (senza nominativi). */
  quadro() {
    const k = this.contenuto();
    return {
      chiave: !!this.chiave, impronta: this.impronta(), blocco: this.blocco,
      chiaveDaReinserire: !this.chiave && !!this.sale(), improntaAttesa: this.stato.improntaChiave || (this.stato.corrente && this.stato.corrente.chiave) || '',
      cartelle: this.stato.cartelle.map((c, i) => {
        const l = this.letture[c.percorso] || null;
        return { i, reparto: c.reparto, percorso: c.percorso, pronto: !!c.pronto, letto: l ? l.letto : 0, ok: l ? l.ok : false, vuota: l ? !!l.vuota : false, errore: l ? l.errore : '',
                 file: l ? l.file.map((f) => ({ nome: f.nome, modificato: f.modificato, tipo: f.tipo, dettaglio: f.dettaglio, errore: f.errore })) : [] };
      }),
      assegnazioni: { numero: Object.keys(this.assegnazioni).length, pronto: !this.assegnaInLavorazione() },
      totali: { piani: k.piani.length, turni: k.turni, voci: k.voci, posizioni: k.nPos },
      corrente: this.stato.corrente, inviato: this.stato.inviato, riserva: this.stato.riserva,
      daInviare: this.daInviare(), nonInviabile: this.motivoNonInviabile(), slot: MAX_CARTELLE
    };
  }
}
function it(g) { return g ? g.slice(8, 10) + '/' + g.slice(5, 7) + '/' + g.slice(0, 4) : ''; }

module.exports = { Ufficio, MAX_CARTELLE };
