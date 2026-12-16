/* GIS Fiera Ufficio – finestra, notifiche, invio su WhatsApp.
 * Il programma non manda dati a nessun servizio: legge le cartelle indicate e scrive il pacchetto cifrato.
 * L'unica uscita verso l'esterno e' l'apertura di WhatsApp, su comando di chi lo usa.
 *
 * Dove stanno le cose:
 *  - impostazioni di QUESTO PC e di QUESTO utente (cartella dei dati scelta, chiave protetta): %APPDATA%\GIS Fiera Ufficio\impostazioni.json
 *  - dati di lavoro (cartelle collegate, numerazione, pacchetto, ultimo inviato, riserva): la "cartella dei dati",
 *    che puo' essere spostata, anche su un'unita' di rete. La chiave non ci va mai: resta sul PC, protetta dall'account Windows.
 */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Notification, Menu, safeStorage, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { Ufficio } = require('./core.js');

const OGNI = 15000;                                   // ogni quanto si guardano le cartelle
const BLOCCO_VALIDO = 60000;                          // oltre questo tempo senza segnali, l'altro PC si considera chiuso
let finestra = null, uff = null, timer = null, IMP = {}, erroreDati = '', occupatoDa = null;

// Nessun traffico di rete: niente aggiornamenti automatici dei componenti, niente servizi in background.
['disable-component-update', 'disable-background-networking', 'disable-domain-reliability', 'no-pings', 'disable-sync', 'disable-breakpad'].forEach((s) => app.commandLine.appendSwitch(s));
app.commandLine.appendSwitch('disable-features', 'OptimizationHints,MediaRouter,Translate,AutofillServerCommunication,CertificateTransparencyComponentUpdater');
// La finestra non ha bisogno della rete: i nomi non vengono risolti e non si passa da nessun proxy,
// cosi' nemmeno i servizi interni di Chromium (aggiornamento dei componenti) possono uscire.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('no-proxy-server');
const primo = app.requestSingleInstanceLock();
if (!primo) app.quit();
app.on('second-instance', () => { if (finestra) { if (finestra.isMinimized()) finestra.restore(); finestra.show(); finestra.focus(); } });

// ------------------------------------------------------------ impostazioni di questo PC
function fileImp() { return path.join(app.getPath('userData'), 'impostazioni.json'); }
function leggiImp() { try { const o = JSON.parse(fs.readFileSync(fileImp(), 'utf8')); return o && typeof o === 'object' ? o : {}; } catch (_) { return {}; } }
function scriviImp() { fs.mkdirSync(path.dirname(fileImp()), { recursive: true }); const t = fileImp() + '.tmp'; fs.writeFileSync(t, JSON.stringify(IMP, null, 1)); fs.renameSync(t, fileImp()); }
function datiLocale() { return path.join(app.getPath('userData'), 'dati'); }
function dati() { return process.env.GISFIERA_DATI || (typeof IMP.datiDir === 'string' && IMP.datiDir ? IMP.datiDir : datiLocale()); }

// La chiave ricavata dalla frase resta su questo PC, protetta dall'account Windows (DPAPI); e' legata al "sale" della chiave in uso.
function salvaChiave(bytes) {
  const b64 = Buffer.from(bytes).toString('base64');
  IMP.chiave = safeStorage.isEncryptionAvailable() ? 'p:' + safeStorage.encryptString(b64).toString('base64') : 'c:' + b64;
  IMP.chiaveSale = uff.stato.sale || '';
  scriviImp();
}
function leggiChiave(s) {
  try {
    if (s.startsWith('p:')) return new Uint8Array(Buffer.from(safeStorage.decryptString(Buffer.from(s.slice(2), 'base64')), 'base64'));
    if (s.startsWith('c:')) return new Uint8Array(Buffer.from(s.slice(2), 'base64'));
  } catch (_) { /* chiave non leggibile con questo account: andra' reinserita */ }
  return null;
}
function caricaChiave() {
  // dalle versioni precedenti la chiave stava nei dati di lavoro: si porta nelle impostazioni del PC
  if (uff.stato.chiaveSalvata && !IMP.chiave) { IMP.chiave = uff.stato.chiaveSalvata; IMP.chiaveSale = uff.stato.sale || ''; scriviImp(); }
  if (uff.stato.chiaveSalvata) { uff.stato.chiaveSalvata = ''; uff.salva(); }
  if (!IMP.chiave || (IMP.chiaveSale || '') !== (uff.stato.sale || '')) return null;      // la chiave in uso e' cambiata altrove
  return leggiChiave(IMP.chiave);
}

// ------------------------------------------------------------ un solo PC alla volta sulla stessa cartella dei dati
function io() { return { pc: os.hostname(), utente: os.userInfo().username }; }
function fileBlocco() { return path.join(dati(), 'in-uso.json'); }
function prendiBlocco(forza) {
  const me = io();
  try {
    const b = JSON.parse(fs.readFileSync(fileBlocco(), 'utf8'));
    const altro = b && (b.pc !== me.pc || b.utente !== me.utente), fresco = b && Date.now() - new Date(b.quando).getTime() < BLOCCO_VALIDO;
    if (altro && fresco && !forza) { occupatoDa = { pc: String(b.pc).slice(0, 60), utente: String(b.utente).slice(0, 60), quando: b.quando }; return false; }
  } catch (_) { /* nessun blocco */ }
  occupatoDa = null;
  try { fs.writeFileSync(fileBlocco(), JSON.stringify(Object.assign(me, { quando: new Date().toISOString() }))); } catch (_) { /* cartella non scrivibile: lo dira' il giro */ }
  return true;
}
function lasciaBlocco() {
  try { const b = JSON.parse(fs.readFileSync(fileBlocco(), 'utf8')), me = io(); if (b.pc === me.pc && b.utente === me.utente) fs.unlinkSync(fileBlocco()); } catch (_) { /* niente da togliere */ }
}

// ------------------------------------------------------------ avvio del nucleo sulla cartella dei dati
function avviaNucleo() {
  try {
    const d = dati();
    if (d !== datiLocale() && !fs.existsSync(d)) throw new Error('La cartella dei dati non è raggiungibile: ' + d);
    const u = new Ufficio(d, path.join(__dirname, 'risorse'));
    uff = u; erroreDati = '';
    uff.impostaChiaveGrezza(caricaChiave());
    return true;
  } catch (e) { uff = null; erroreDati = String((e && e.message) || e).slice(0, 300); return false; }
}
function extra() {
  return { versione: app.getVersion(), cartellaDati: dati(), datiLocale: dati() === datiLocale(), installato: app.isPackaged && process.platform === 'win32',
           avvioAuto: IMP.avvioAuto !== false, occupatoDa, erroreDati };
}
function quadro() { return uff ? Object.assign(uff.quadro(), extra()) : Object.assign({ senzaDati: true, cartelle: [], slot: 5, totali: {} }, extra()); }
function serve() { if (!uff) throw new Error(erroreDati || 'Cartella dei dati non disponibile.'); if (occupatoDa) throw new Error('Il programma è in uso su un altro PC (' + occupatoDa.pc + ').'); }

async function giro(forza) {
  const eraSenza = !uff;
  if (!uff && !avviaNucleo()) { if (finestra && !finestra.isDestroyed()) finestra.webContents.send('aggiornato', { cambiate: [] }); return { cambiate: [], rifatto: false }; }
  const eraOccupato = !!occupatoDa;
  if (!prendiBlocco(false)) { if (!eraOccupato && finestra && !finestra.isDestroyed()) finestra.webContents.send('aggiornato', { cambiate: [] }); return { cambiate: [], rifatto: false }; }
  let r;
  try { r = await uff.controlla(forza || eraOccupato || eraSenza); } catch (e) { r = { cambiate: [], rifatto: false, blocco: String(e.message || e), errore: true }; }
  if (r.saltato) return r;
  if (r.cambiate.length || r.rifatto || forza || eraOccupato || eraSenza) {
    if (finestra && !finestra.isDestroyed()) finestra.webContents.send('aggiornato', r);
    if (r.cambiate.length && Notification.isSupported()) {
      const q = uff.quadro();
      new Notification({ title: 'GIS Fiera Ufficio', body: (r.cambiate.join(', ') + (r.cambiate.length === 1 ? ': cartella cambiata. ' : ': cartelle cambiate. ')) +
        (q.blocco ? q.blocco : (r.rifatto ? 'Pacchetto n. ' + q.corrente.numero + ' preparato, da inviare quando il lavoro è finito.' : 'Contenuto invariato.')) }).show();
    }
  }
  return r;
}

// Mette il FILE (non il testo) negli appunti di Windows, come fa "Copia" in Esplora file, e controlla che ci sia davvero.
function copiaFileNegliAppunti(file) {
  return new Promise((ok) => {
    if (process.platform !== 'win32') return ok(false);
    const p = file.replace(/'/g, "''");
    const ps = "Add-Type -AssemblyName System.Windows.Forms; " +
      "$l = New-Object System.Collections.Specialized.StringCollection; [void]$l.Add('" + p + "'); " +
      "[System.Windows.Forms.Clipboard]::SetFileDropList($l); " +
      "if ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) { 'FATTO' } else { 'NO' }";
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true, timeout: 20000 },
      (err, out) => ok(!err && /FATTO/.test(String(out))));
  });
}

// Avvio insieme a Windows (solo per il programma installato): cosi' le cartelle restano sorvegliate senza doverlo aprire.
const AVVIO_SILENZIOSO = process.argv.includes('--avvio');
function avvioAutomatico(si) {
  if (!app.isPackaged || process.platform !== 'win32') return false;
  try { app.setLoginItemSettings({ openAtLogin: !!si, args: ['--avvio'] }); return true; } catch (_) { return false; }
}

function crea() {
  finestra = new BrowserWindow({
    width: 1180, height: 820, minWidth: 900, minHeight: 600, backgroundColor: '#ffffff', title: 'GIS Fiera Ufficio', show: false,
    icon: path.join(__dirname, 'risorse', 'icona.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  finestra.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  finestra.webContents.on('will-navigate', (e) => e.preventDefault());
  finestra.once('ready-to-show', () => { if (AVVIO_SILENZIOSO) { finestra.showInactive(); finestra.minimize(); } else finestra.show(); });
  finestra.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

/** Copia i dati di lavoro da una cartella all'altra (stato, pacchetti, file pronto per l'invio). Non cancella l'origine. */
function copiaDati(da, a) {
  fs.mkdirSync(a, { recursive: true });
  for (const v of fs.readdirSync(da, { withFileTypes: true })) {
    if (v.name === 'in-uso.json' || v.name.endsWith('.tmp')) continue;
    const s = path.join(da, v.name), d = path.join(a, v.name);
    if (v.isDirectory()) { if (v.name === 'invio') copiaDati(s, d); } else if (v.isFile()) fs.copyFileSync(s, d);
  }
}

app.whenReady().then(async () => {
  if (!primo) return;                                // una seconda copia non deve toccare cartelle e pacchetto
  Menu.setApplicationMenu(null);
  // la finestra carica solo i propri file: qualunque richiesta verso la rete viene annullata
  session.defaultSession.webRequest.onBeforeRequest((d, fine) => { fine({ cancel: !/^(file|devtools):/i.test(d.url) }); });
  session.defaultSession.setPermissionRequestHandler((_w, _p, fine) => fine(false));
  if (process.platform === 'win32') app.setAppUserModelId('it.welcome.gisfiera.ufficio');
  IMP = leggiImp();
  avviaNucleo();
  if (uff && typeof IMP.avvioAuto !== 'boolean') { IMP.avvioAuto = typeof uff.stato.avvioAuto === 'boolean' ? uff.stato.avvioAuto : true; scriviImp(); }
  avvioAutomatico(IMP.avvioAuto !== false);

  ipcMain.handle('quadro', () => quadro());
  ipcMain.handle('avvio', (_e, si) => { IMP.avvioAuto = !!si; scriviImp(); avvioAutomatico(IMP.avvioAuto); return quadro(); });
  ipcMain.handle('controlla', async () => { await giro(true); return quadro(); });
  ipcMain.handle('blocco:forza', async () => { if (uff) { prendiBlocco(true); await giro(true); } return quadro(); });
  ipcMain.handle('cartelle:imposta', async (_e, lista) => { serve(); uff.impostaCartelle(Array.isArray(lista) ? lista : []); await giro(true); return quadro(); });
  ipcMain.handle('cartelle:sfoglia', async (_e, da) => {
    const r = await dialog.showOpenDialog(finestra, { title: 'Scegli la cartella', properties: ['openDirectory', 'createDirectory'], defaultPath: typeof da === 'string' && da ? da : undefined });
    return r.canceled || !r.filePaths.length ? '' : r.filePaths[0];
  });
  // nuova = true: chiave nuova (sale nuovo, tutti i telefoni dovranno reinserirla). nuova = false: la stessa frase gia' in uso, su questo PC.
  ipcMain.handle('chiave:imposta', async (_e, frase, nuova) => {
    serve();
    const k = await uff.impostaChiaveDaFrase(String(frase == null ? '' : frase), nuova !== false);
    salvaChiave(k);
    if (nuova !== false) uff.stato.corrente = null;    // con una chiave nuova il pacchetto va rifatto
    await giro(true);
    return quadro();
  });
  ipcMain.handle('pronto', (_e, i, si) => { serve(); uff.segnaPronto(i | 0, !!si); return quadro(); });
  ipcMain.handle('pronto:assegna', (_e, si) => { serve(); uff.segnaProntoAssegna(!!si); return quadro(); });
  ipcMain.handle('anteprima', (_e, conNomi) => { serve(); return uff.anteprima(!!conNomi); });
  ipcMain.handle('assegna', async (_e, luogo, scelta, conNomi) => {
    serve(); uff.assegna(String(luogo == null ? '' : luogo), scelta && typeof scelta === 'object' ? scelta : {});
    await giro(true);
    return { quadro: quadro(), anteprima: uff.anteprima(!!conNomi) };
  });
  ipcMain.handle('invia', async () => {
    serve();
    await giro(false);                                 // ultimo sguardo alle cartelle prima di inviare
    const file = uff.preparaInvio(path.join(dati(), 'invio'));
    const appunti = await copiaFileNegliAppunti(file);
    const c = uff.stato.corrente, d = new Date(c.creato);
    const testo = 'Aggiornamento GIS Fiera n. ' + c.numero + ' del ' + d.toLocaleDateString('it-IT') + ', ore ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + '. Toccare il file e aprirlo con GIS Fiera.';
    let via = 'web';
    try { if (app.getApplicationNameForProtocol('whatsapp://')) via = 'desktop'; } catch (_) { /* resta web */ }
    if (!process.env.GISFIERA_PROVA) {
      // se il file non e' finito negli appunti si apre anche la cartella con il file selezionato, pronto da trascinare
      if (!appunti) shell.showItemInFolder(file);
      await shell.openExternal(via === 'desktop' ? 'whatsapp://send?text=' + encodeURIComponent(testo) : 'https://web.whatsapp.com/');
    }
    return { file, nome: path.basename(file), appunti, via, testo };
  });
  ipcMain.handle('inviato', () => { serve(); uff.segnaInviato(); return quadro(); });
  ipcMain.handle('ricopia', async () => {            // rimette il file negli appunti (se nel frattempo e' stato copiato altro)
    const d = path.join(dati(), 'invio'), n = fs.existsSync(d) ? fs.readdirSync(d).filter((x) => x.endsWith('.gisfiera'))[0] : null;
    return n ? copiaFileNegliAppunti(path.join(d, n)) : false;
  });
  ipcMain.handle('mostra', (_e, quale) => {
    const f = quale === 'invio' ? path.join(dati(), 'invio') : dati();
    if (quale === 'invio') { const n = fs.existsSync(f) ? fs.readdirSync(f).filter((x) => x.endsWith('.gisfiera'))[0] : null; if (n) { shell.showItemInFolder(path.join(f, n)); return true; } }
    shell.openPath(f); return true;
  });
  ipcMain.handle('copia', async (_e, quale) => {
    serve();
    const q = quale === 'riserva' ? uff.stato.riserva : uff.stato.inviato; if (!q) throw new Error('Questa copia non esiste ancora.');
    const r = await dialog.showSaveDialog(finestra, { title: 'Salva una copia del pacchetto', defaultPath: 'GIS Fiera pacchetto n' + q.numero + (quale === 'riserva' ? ' (riserva)' : '') + '.gisfiera',
      filters: [{ name: 'Pacchetto GIS Fiera', extensions: ['gisfiera'] }] });
    if (r.canceled || !r.filePath) return '';
    uff.esporta(quale === 'riserva' ? 'riserva' : 'inviato', r.filePath);
    return r.filePath;
  });
  /**
   * Sposta la cartella dei dati. Se nella destinazione ci sono gia' dati del programma si usano quelli (PC che si aggiunge);
   * altrimenti vi si copiano quelli attuali. La cartella di prima non viene cancellata. Poi il programma si riavvia.
   */
  ipcMain.handle('dati:sposta', async (_e, dove) => {
    let dest = '';
    if (dove === 'locale') dest = datiLocale();
    else {
      const r = await dialog.showOpenDialog(finestra, { title: 'Scegli la cartella dei dati', properties: ['openDirectory', 'createDirectory'], defaultPath: dati() });
      if (r.canceled || !r.filePaths.length) return { fatto: false };
      dest = path.resolve(r.filePaths[0]);
    }
    const ora = dati();
    if (path.resolve(ora).toLowerCase() === dest.toLowerCase()) return { fatto: false, messaggio: 'È già la cartella in uso.' };
    const giaDati = fs.existsSync(path.join(dest, 'stato.json'));
    if (!giaDati) {
      const prova = path.join(dest, '.prova-scrittura'); fs.mkdirSync(dest, { recursive: true }); fs.writeFileSync(prova, 'x'); fs.unlinkSync(prova);   // si deve poter scrivere
      if (fs.existsSync(ora)) copiaDati(ora, dest);
    }
    lasciaBlocco();
    if (dest === datiLocale()) delete IMP.datiDir; else IMP.datiDir = dest;
    scriviImp();
    if (!process.env.GISFIERA_PROVA) { app.relaunch(); app.exit(0); }
    return { fatto: true, usatiEsistenti: giaDati, cartella: dest };
  });

  crea();
  await giro(true);
  timer = setInterval(() => { giro(false); }, OGNI);
});
app.on('window-all-closed', () => { if (timer) clearInterval(timer); lasciaBlocco(); app.quit(); });
app.on('before-quit', () => { if (!occupatoDa) lasciaBlocco(); });
