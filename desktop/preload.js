'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const chiama = (c) => (...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('ufficio', {
  quadro: chiama('quadro'), controlla: chiama('controlla'),
  impostaCartelle: chiama('cartelle:imposta'), sfoglia: chiama('cartelle:sfoglia'),
  impostaChiave: chiama('chiave:imposta'), pronto: chiama('pronto'),
  avvio: chiama('avvio'), anteprima: chiama('anteprima'), assegna: chiama('assegna'), prontoAssegna: chiama('pronto:assegna'), forzaBlocco: chiama('blocco:forza'), spostaDati: chiama('dati:sposta'), invia: chiama('invia'), ricopia: chiama('ricopia'), inviato: chiama('inviato'), copia: chiama('copia'), mostra: chiama('mostra'),
  quandoCambia: (f) => ipcRenderer.on('aggiornato', (_e, dati) => f(dati))
});
