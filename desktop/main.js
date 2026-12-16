/* GIS Fiera Ufficio – finestra, notifiche, invio su WhatsApp.
 * Il programma non manda dati a nessun servizio: legge le cartelle indicate e scrive il pacchetto cifrato.
 * L'unica uscita verso l'esterno e' l'apertura di WhatsApp, su comando di chi lo usa. */
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Notification, Menu, safeStorage, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile } = require('child_process');
const { Ufficio } = require('./core.js');

const OGNI = 15000;                                   // ogni quanto si guardano le cartelle
let finestra = null, uff = null, timer = null;

// Nessun traffico di rete: niente aggiornamenti automatici dei componenti, niente servizi in background.
['disable-component-update', 'disable-background-networking', 'disable-domain-reliability', 'no-pings', 'disable-sync', 'disable-breakpad'].forEach((s) => app.commandLine.appendSwitch(s));
app.commandLine.appendSwitch('disable-features', 'OptimizationHints,MediaRouter,Translate,AutofillServerCommunication,CertificateTransparencyComponentUpdater');
// La finestra non ha bisogno della rete: i nomi non vengono risolti e non si passa da nessun proxy,
// cosi' nemmeno i servizi interni di Chromium (aggiornamento dei componenti) possono uscire.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('no-proxy-server');
const primo = app.requestSingleInstanceLock();
if (!primo) app.quit();
app.on('second-instance', () => { if (finestra) { if (finestra.isMinimized()) finestra.restore(); finestra.focus(); } });

function dati() { return process.env.GISFIERA_DATI || path.join(app.getPath('userData'), 'dati'); }

// La chiave ricavata dalla frase si conserva protetta dall'account Windows (DPAPI), mai in chiaro quando possibile.
function salvaChiave(bytes) {
  const b64 = Buffer.from(bytes).toString('base64');
  uff.stato.chiaveSalvata = safeStorage.isEncryptionAvailable() ? 'p:' + safeStorage.encryptString(b64).toString('base64') : 'c:' + b64;
  uff.salva();
}
function caricaChiave() {
  const s = uff.stato.chiaveSalvata || '';
  try {
    if (s.startsWith('p:')) return new Uint8Array(Buffer.from(safeStorage.decryptString(Buffer.from(s.slice(2), 'base64')), 'base64'));
    if (s.startsWith('c:')) return new Uint8Array(Buffer.from(s.slice(2), 'base64'));
  } catch (_) { /* chiave non leggibile su questo account: andra' reinserita */ }
  return null;
}

async function giro(forza) {
  let r;
  try { r = await uff.controlla(forza); } catch (e) { r = { cambiate: [], rifatto: false, blocco: String(e.message || e), errore: true }; }
  if (r.saltato) return r;
  if (r.cambiate.length || r.rifatto || forza) {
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

app.whenReady().then(async () => {
  if (!primo) return;                                // una seconda copia non deve toccare cartelle e pacchetto
  Menu.setApplicationMenu(null);
  // la finestra carica solo i propri file: qualunque richiesta verso la rete viene annullata
  session.defaultSession.webRequest.onBeforeRequest((d, fine) => { fine({ cancel: !/^(file|devtools):/i.test(d.url) }); });
  session.defaultSession.setPermissionRequestHandler((_w, _p, fine) => fine(false));
  if (process.platform === 'win32') app.setAppUserModelId('it.welcome.gisfiera.ufficio');
  uff = new Ufficio(dati(), path.join(__dirname, 'risorse'));
  uff.impostaChiaveGrezza(caricaChiave());

  // al primo avvio del programma installato l'avvio automatico si attiva; poi vale la scelta fatta nel programma
  if (app.isPackaged && process.platform === 'win32') {
    if (typeof uff.stato.avvioAuto !== 'boolean') { uff.stato.avvioAuto = true; uff.salva(); }
    avvioAutomatico(uff.stato.avvioAuto);
  }
  const extra = () => ({ versione: app.getVersion(), cartellaDati: dati(), installato: app.isPackaged && process.platform === 'win32', avvioAuto: !!uff.stato.avvioAuto });
  ipcMain.handle('avvio', (_e, si) => { uff.stato.avvioAuto = !!si; uff.salva(); avvioAutomatico(uff.stato.avvioAuto); return Object.assign(uff.quadro(), extra()); });
  ipcMain.handle('quadro', () => Object.assign(uff.quadro(), extra()));
  ipcMain.handle('controlla', async () => { await giro(true); return Object.assign(uff.quadro(), extra()); });
  ipcMain.handle('cartelle:imposta', async (_e, lista) => { uff.impostaCartelle(Array.isArray(lista) ? lista : []); await giro(true); return Object.assign(uff.quadro(), extra()); });
  ipcMain.handle('cartelle:sfoglia', async (_e, da) => {
    const r = await dialog.showOpenDialog(finestra, { title: 'Scegli la cartella del reparto', properties: ['openDirectory'], defaultPath: typeof da === 'string' && da ? da : undefined });
    return r.canceled || !r.filePaths.length ? '' : r.filePaths[0];
  });
  ipcMain.handle('chiave:imposta', async (_e, frase) => {
    const k = await uff.impostaChiaveDaFrase(String(frase == null ? '' : frase));
    salvaChiave(k);
    uff.stato.corrente = null;                         // con una chiave nuova il pacchetto va rifatto
    await giro(true);
    return Object.assign(uff.quadro(), extra());
  });
  ipcMain.handle('pronto', (_e, i, si) => { uff.segnaPronto(i | 0, !!si); return Object.assign(uff.quadro(), extra()); });
  ipcMain.handle('invia', async () => {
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
  ipcMain.handle('inviato', () => { uff.segnaInviato(); return Object.assign(uff.quadro(), extra()); });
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
    const q = quale === 'riserva' ? uff.stato.riserva : uff.stato.inviato; if (!q) throw new Error('Questa copia non esiste ancora.');
    const r = await dialog.showSaveDialog(finestra, { title: 'Salva una copia del pacchetto', defaultPath: 'GIS Fiera pacchetto n' + q.numero + (quale === 'riserva' ? ' (riserva)' : '') + '.gisfiera',
      filters: [{ name: 'Pacchetto GIS Fiera', extensions: ['gisfiera'] }] });
    if (r.canceled || !r.filePath) return '';
    uff.esporta(quale === 'riserva' ? 'riserva' : 'inviato', r.filePath);
    return r.filePath;
  });

  crea();
  await giro(true);
  timer = setInterval(() => { giro(false); }, OGNI);
});
app.on('window-all-closed', () => { if (timer) clearInterval(timer); app.quit(); });
