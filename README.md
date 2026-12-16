# GIS Fiera Rimini – demo open (fase 1)

Mappa del quartiere fieristico di Rimini con un livello dimostrativo di varchi e postazioni.
App web installabile su Android (PWA), utilizzabile anche senza rete.

> **Questa è una demo.** I presidi sono **fittizi**. Il repository non contiene dati reali di
> Welcome S.r.l. né materiale di IEG, e non deve contenerne (vedi "Regole sui dati").

## Cosa c'è

| Percorso | Contenuto |
|---|---|
| `index.html`, `css/`, `js/` | L'app (nessuna libreria esterna: Leaflet è in `vendor/`; tasselli e ortofoto arrivano da servizi esterni) |
| `sw.js`, `manifest.json`, `icons/` | Funzionamento offline e installazione |
| `vendor/leaflet/` | Leaflet 1.9.4, copiato in locale |
| `data/padiglioni.geojson` | Sagoma del quartiere, 30 padiglioni (A, B, C, D), parcheggi, ingressi pubblici |
| `data/aree.geojson` | Aree reali del quartiere: 30 padiglioni, 3 hall, 4 angoli della hall, 6 garitte, 4 viali, 3 cancelli, 14 parcheggi |
| `data/presidi_demo.geojson` | 29 presidi **fittizi**, divisi in sei servizi |
| `data/operatori_demo.csv` | Elenco operatori di prova, con nomi fittizi |
| `tools/build_data.py` | Rigenera i due file di dati |
| `android/`, `.github/workflows/build.yml` | Guscio Android e compilazione automatica dell'APK |

## Provarla sul computer

```
python3 -m http.server 8000
```

poi aprire `http://localhost:8000`. Il service worker funziona solo su `localhost` o su HTTPS:
aprendo `index.html` con un doppio clic l'app non carica i dati.

## Pubblicarla (GitHub Pages)

1. *Settings → Pages → Build and deployment → Source: Deploy from a branch*.
2. Branch `main`, cartella `/ (root)`, *Save*.
3. Dopo un paio di minuti l'app è su `https://<organizzazione>.github.io/<nome-repo>/`.

Un sito GitHub Pages è **pubblico**, anche quando il repository è privato (salvo piani Enterprise).
Per questo la demo contiene solo dati aperti e fittizi.

## Installarla su Android

1. Aprire l'indirizzo con Chrome.
2. Menu ⋮ → **Installa app** (o **Aggiungi a schermata Home**).
3. Aprire l'app una volta con buona rete: da quel momento app, sagome e presidi sono sul telefono
   (*Menu ☰* mostra lo stato).

## App Android (APK)

A ogni invio sul ramo `main` GitHub compila un APK che contiene l'app web così com'è e lo pubblica
tra le **Releases** del repository (`gis-fiera-v<versione>.apk`). Si scarica sul telefono e si apre.

- App e dati stanno dentro l'APK: funzionano senza rete dal primo avvio.
- Con la rete, l'app installata rilegge i dati da `https://welcome-srl.github.io/gis-fiera/data/`;
  se il sito non risponde entro 4 secondi usa l'ultima copia scaricata o quella nel pacchetto.
- Mappa di base e ortofoto restano online.
- **Firma.** Perché ogni versione si installi sopra la precedente servono i secrets
  `FIRMA_KEYSTORE_BASE64` e `FIRMA_PASSWORD` (*Settings → Secrets and variables → Actions*), più
  `FIRMA_ALIAS` se l'alias della chiave non è `segnalazioni`. Senza secrets l'APK è firmato con una
  chiave di prova diversa a ogni compilazione: va disinstallato prima di ogni aggiornamento.
- La versione si cambia in `android/gradle.properties` (`nomeVersione`), `js/app.js` e `sw.js`.

Il repository è pubblico, quindi anche l'APK lo è: vale la regola "nessun dato reale".

## Aspetto: linee guida Welcome

L'interfaccia segue il design system Welcome (registro operativo): fondo bianco, un solo azzurro
`#0098DA`, blu notte `#000C24` solo per il testo, filetti al posto dei riquadri, angoli vivi, la lama
azzurra in apertura, etichette precedute dal filetto, stati sempre scritti in parola. I caratteri
sono Brandon Grotesque e Calibri dove installati; sui telefoni si usano i ripieghi previsti,
Josefin Sans e Lato, inclusi in `fonts/`. I colori sono in cima a `css/app.css`.

## Selettore dei servizi

La riga in alto mostra un servizio alla volta: Controlli, Parcheggio, Accoglienza, Biglietteria,
Guardaroba, Struttura (servizi di struttura), oppure Tutti. Toccando un servizio restano sulla mappa
solo i suoi punti e la vista si stringe su di essi; toccandolo di nuovo si torna a Tutti. La sigla
nel marcatore (C, P, A, B, G, S) indica il servizio; il colore e il segno indicano lo stato.
L'elenco dei servizi è in `CFG.servizi` dentro `js/app.js`.

## Aggiungere postazioni con il dito

Il pulsante **＋** attiva l'aggiunta: si tocca la mappa nel punto voluto, si sceglie a quale
servizio appartiene (scelta obbligatoria, nessuna categoria preimpostata) e si compilano tipo, zona,
orari e note. La postazione riceve un codice `N-…`, resta **solo su quel telefono** e si
riconosce dal bordo tratteggiato; dal suo dettaglio si può eliminare. Il prefisso `N-` è riservato a
queste postazioni (non usarlo nell'elenco ufficiale) e un numero eliminato non viene riassegnato. *Menu ☰ → Uffici → Esporta le
postazioni aggiunte* crea un CSV con le coordinate, da inviare agli uffici per inserirle nell'elenco
ufficiale (`data/presidi_demo.geojson`).

## Aree reali del quartiere

`data/aree.geojson` è l'elenco fisso delle aree a cui si agganciano servizi, turni e segnalazioni.
Lo genera `tools/build_data.py`.

| Tipo | Aree | Servizi previsti |
|---|---|---|
| Padiglioni | A1–A7, B1–B8, C1–C7, D1–D8 | controlli, accoglienza, struttura |
| Hall | Sud, Est, Ovest | tutti tranne parcheggio |
| Angoli della hall | A0, B0, C0, D0 (non sono garitte) | controlli |
| Garitte | A1, B1, A7, B7, C7, D7 (nel piano: "CANCELLI A1…") | controlli |
| Viali | A, B, C, D (fascia esterna ai padiglioni) | controlli |
| Cancelli | Sud, Ovest, Est | controlli |
| Parcheggi | OVEST 1–5, SUD 1–4, EST 1-2, EST 3, EST 4, FFS, STAMPA | parcheggio |

I nomi dei parcheggi sono quelli della mappa ufficiale del quartiere (in OpenStreetMap OVEST 1 e
OVEST 2 sono scambiati). EST 5 è fuori dall'area della mappa. Le posizioni vengono dalla sagoma open
e da OpenStreetMap; quelle marcate `verifica` (angoli della hall, Cancello Sud, SUD 4, FFS, STAMPA,
EST 1-2) sono stimate e vanno confermate sul posto. La planimetria del quartiere, di proprietà IEG, è
servita solo come riferimento per nomi e collocazione: non è nel repository.

## Modalità per servizio: le aree sono spot

Ogni area (padiglioni, hall, angoli, garitte, viali, cancelli, parcheggi) è uno **spot che si tocca**.
Dentro ci sono i servizi previsti per quell'area, ognuno con il suo stato:

- **attivo**: nel piano del giorno ci sono turni per quel servizio in quell'area;
- **non previsto**: nessun turno;
- **scoperto**: si segna a mano (vale per quel giorno, su quel telefono).

Sotto ogni servizio c'è l'**ordine di servizio del giorno**: postazioni, orari e addetti presi dal
piano caricato (solo nell'app installata). Toccando la postazione si aprono le presenze.
Il selettore dei servizi in alto lascia sulla mappa solo le aree che hanno quel servizio.

Le postazioni del piano entrano nelle aree in due modi: **proposta dal nome** (es. `CANCELLO A1` →
Garitta A1, `GUARDAROBA HALL SUD` → Hall Sud, servizio guardaroba) oppure **scelta a mano** dal
dettaglio della postazione (Area della postazione, Servizio). Le scelte si esportano e si caricano
con il file delle posizioni (colonna `Area`). Le parole chiave dei servizi sono provvisorie.

## Briefing giornaliero

Pulsante **Briefing giornaliero**, sopra **Segnala**. Tre parti, per il giorno scelto (frecce ‹ ›):

- **A · Note informative evento**: una per area di servizio, visibili solo nei giorni dell'evento;
- **B · Briefing quotidiano controlli**: le direttive del giorno;
- **Info base**: sempre valide.

Ogni sezione ha il suo **documento**, in CSV (separatore `;`), da compilare sul modello e caricare
dal **Menu → Briefing giornaliero** (carica, sostituisci, togli). Nella scheda del briefing le voci si
leggono soltanto: toccandone una, il testo si apre in una finestra. I modelli sono in `modelli/` e si
scaricano anche dal Menu:

| Sezione | Modello | Colonne |
|---|---|---|
| A · Note informative evento | `modello-note-evento.csv` | `AREA;DAL;AL;TITOLO;TESTO` |
| B · Briefing quotidiano controlli | `modello-briefing-controlli.csv` | `DATA;TITOLO;TESTO` |
| Info base | `modello-info-base.csv` | `TITOLO;TESTO` |

Le righe con titolo che inizia per `ESEMPIO` non vengono caricate. Nell'app installata il CSV si può
anche aprire con GIS Fiera dal messaggio ricevuto: la sezione si riconosce dalle colonne. Il
documento resta sul telefono, non va nel repository. Niente nomi né dati personali nei briefing.

In `modelli/` c'è anche `Piano operativo - modello vuoto.xlsx`, con le colonne che l'app legge.

## GIS Fiera Ufficio (programma Windows) e pacchetto cifrato

In `desktop/` c'è il programma per il PC dell'ufficio. Lavora tutto in locale e non manda dati a
nessun servizio: le richieste di rete della finestra vengono annullate e la risoluzione dei nomi è
disattivata, così nemmeno i servizi interni del motore (Chromium) possono uscire. L'unica uscita è
l'apertura di WhatsApp, su comando.

- **Cartelle collegate**: fino a 5, una per reparto (Menu «Modifica cartelle», reparto + percorso).
  Si leggono i file `.xlsx` e `.csv` della cartella, non le sottocartelle: piani operativi, briefing
  (modelli CSV) e file delle posizioni. Le cartelle vengono controllate ogni 15 secondi.
- **Pacchetto unico**: a ogni aggiunta o modifica il programma rifà il pacchetto con lo stato
  completo di tutti i reparti e lo sovrascrive. Se anche un solo file non si legge, il pacchetto
  **non** viene rifatto: resta quello di prima e compare l'avviso.
- **Pronto / in lavorazione**: ogni modifica riporta la cartella a «in lavorazione». L'invio si
  attiva solo quando tutte le cartelle sono segnate «pronte».
- **Invio**: riepilogo di ciò che si manda, poi il programma copia il file negli appunti e apre
  WhatsApp (Desktop se installato, altrimenti Web). Il gruppo si sceglie a mano, si incolla e si
  invia; poi si conferma nel programma. Nessun invio automatico.
- **Copie**: «sui telefoni» è l'ultimo pacchetto inviato; la **copia di riserva** è quello inviato
  prima. Entrambe si salvano dal programma.
- **Chiave**: una frase di almeno 12 caratteri scelta dall'ufficio. Il pacchetto è cifrato
  (AES-256-GCM; chiave ricavata con PBKDF2-HMAC-SHA256, 600.000 giri, sale casuale generato quando
  si imposta la chiave e scritto in testa al pacchetto). Sul telefono si apre dopo aver inserito la
  stessa frase, una volta; la chiave resta salvata solo se ha aperto davvero il pacchetto. PC e
  telefono mostrano la stessa **impronta** della chiave. Il programma conserva la chiave ricavata
  protetta dall'account Windows, mai la frase. Nello stato salvato non ci sono nominativi.
- **Controlli prima del pacchetto**: una cartella senza file non si può segnare pronta; i formati
  `.xls`, `.xlsm`, `.xlsb`, `.ods` vengono segnalati (non ignorati); gli stessi turni presenti in due
  file fermano il pacchetto; oltre 500 voci di briefing per sezione fermano il pacchetto; se il
  pacchetto non si riesce a scrivere l'invio resta fermo e il programma riprova da solo.
- **Che cosa viene registrato come inviato**: il pacchetto messo da parte nel momento in cui si
  apre WhatsApp, anche se nel frattempo una cartella è cambiata (in quel caso il nuovo resta «da
  inviare»).

Sul telefono il file `.gisfiera` si apre con GIS Fiera: riepilogo (reparti, contenuto, avviso se è
più vecchio o se manca un reparto rispetto al precedente) e conferma. Il pacchetto sostituisce
**solo ciò che era arrivato con il pacchetto precedente**. Restano sul telefono: i piani e i
documenti di briefing caricati a mano (tranne un piano con lo stesso foglio di uno del pacchetto),
le posizioni messe a mano, il registro delle presenze, i punti aggiunti. Caricamento a mano ed
esportazioni (registro presenze, posizioni, postazioni aggiunte) funzionano come nell'uso senza
programma d'ufficio. Nel Menu si leggono numero, data, reparti del pacchetto e impronta della chiave.

Il programma si compila su GitHub (`.github/workflows/desktop.yml`) e si scarica dalle Release
`ufficio-v…` come programma di installazione: si installa per l'utente corrente, senza diritti di
amministratore, crea il collegamento sul desktop e nel menu Start e parte insieme a Windows ridotto a
icona (si disattiva dal programma). Installare una versione nuova aggiorna quella presente; cartelle
collegate, chiave e pacchetti stanno in `%APPDATA%\GIS Fiera Ufficio\dati` e restano. Non è firmato:
all'installazione Windows chiede conferma.

**Scheda Anteprima.** Mostra la mappa come la vedranno i telefoni con il contenuto attuale delle
cartelle: aree attive o non previste per giorno e per servizio, postazioni e turni di ogni area,
postazioni ancora da assegnare. I nominativi compaiono solo spuntando «Mostra i nominativi». Da qui si
assegna una postazione a un'area e a un servizio (anche toccando l'area sulla mappa) o la si segna
«senza punto fisso»: la scelta si salva in `assegnazioni.json` nella cartella dei dati, entra nel
pacchetto (vince sui file di posizioni) e il pacchetto viene rifatto e torna «in lavorazione»: nella
scheda Pacchetto le assegnazioni hanno il loro «Segna pronto», come una cartella. Le regole
che propongono area e servizio dal nome sono in `js/luoghi.js`, lo stesso file usato dall'app. La mappa
non usa la rete: sagome e aree, senza sfondo stradale.

**Dove stanno le cose.** L'installazione chiede la cartella di destinazione del programma. I dati di
lavoro (cartelle collegate, numerazione, pacchetto, ultimo inviato, copia di riserva) stanno nella
«cartella dei dati», che dal programma si può spostare, anche su un'unità di rete: i dati vengono
copiati e quelli di prima restano dov'erano. La **chiave non viaggia con i dati**: resta nelle
impostazioni del PC (`%APPDATA%\GIS Fiera Ufficio\impostazioni.json`), protetta dall'account Windows;
su un altro PC, o con un altro utente, si reinserisce la stessa frase e il programma controlla che dia
la stessa impronta. Sulla stessa cartella dei dati lavora **un PC alla volta**: un secondo PC si ferma
e dice chi la sta usando. Se la cartella non è raggiungibile (unità scollegata) il programma si ferma
e riparte da solo quando torna. Prova del nucleo con dati
finti: `cd desktop && node prepara.js && node prova-nucleo.js`.

## Segnalazioni con foto

Il pulsante **Segnala** apre un modulo: si scatta la foto, si sceglie il tipo di servizio (gli stessi
sei del selettore), l'area di pertinenza (un padiglione oppure una delle altre aree) e la casistica,
si aggiunge una descrizione e si tocca *Invia con WhatsApp*. L'app prepara foto e testo; la chat si
sceglie e l'invio si conferma dentro WhatsApp.

- La foto viene ridotta a 1600 px e passa dall'app a WhatsApp sul telefono: non viene caricata su
  nessun server e non resta salvata nell'app dopo l'invio.
- Nell'app installata la foto si scatta con la fotocamera del telefono e non finisce in galleria.
  Foto e registri preparati per l'invio restano nella memoria temporanea dell'app solo fino all'invio
  successivo o al successivo avvio: a ogni avvio l'app la svuota.
- Le **aree** arrivano da `data/aree.geojson`. L'elenco delle **casistiche** è provvisorio: sta in
  `CFG.casi` dentro `js/app.js`.
- Sul sito l'invio con foto usa la condivisione del sistema, se il browser la offre; altrimenti parte
  solo il testo.

## Piano operativo (solo app installata)

*Menu ☰ → Uffici → Carica il piano operativo (Excel)* legge direttamente il file `.xlsx` del piano,
senza conversioni. Il codice è in `js/piano.js`, senza librerie esterne.

- **Più piani insieme:** ogni file porta le sue postazioni e si aggiunge agli altri (fino a 12). Prima
  di caricarlo l'app mostra un riepilogo (foglio, turni, giorni). Se sul telefono c'è già un piano con
  lo stesso nome di foglio propone di **aggiornarlo**, altrimenti di aggiungerlo. Dal Menu ogni piano
  si può togliere da solo.
- **Da WhatsApp o dalla posta:** l'ufficio invia il file del piano; sul telefono si tocca il file e si
  sceglie **GIS Fiera – carica il piano** (oppure *Condividi → GIS Fiera*). L'app mostra il riepilogo e
  chiede conferma, come per il caricamento dal Menu. Vale per i file `.xlsx`.
- **Foglio letto:** il primo che ha le colonne `AREA`, `DATA`, `1 DALLE`, `1 ALLE`, `COGNOME NOME 1`,
  `2 DALLE`, `2 ALLE`, `COGNOME NOME 2` (intestazioni entro le prime righe). Gli altri fogli (tariffe,
  riposi, proposte di turni) non vengono letti; il menu li elenca.
- **Cosa resta sul telefono:** postazione, zona (`SERVIZIO`), data, orari, nominativo e note. Nient'altro.
- **La postazione è la colonna `AREA`.** Lo stesso posto compare con nomi diversi perché al nome sono
  attaccati l'evento, l'anno e particelle di servizio ("CANCELLI A1 ECOMONDO", "CANCELLO A1 + CAUZIONI
  ECOMONDO 26"). L'app ricava il **luogo** togliendo le particelle in coda che variano da una riga
  all'altra (evento, "CAUZIONI", "SUPPORTO"…), l'anno, i plurali (`CANCELLI` → `CANCELLO`) e unendo
  "SUD 2" in "SUD2". Le particelle di luogo (SUD, EST, A1, 4…) non si toccano mai. Il menu mostra le
  parole ignorate, così l'interpretazione si può controllare. Il nome originale resta visibile accanto
  a ogni turno e nel registro ("Mansione nel piano").
- **Giorno:** la barra in alto scorre i giorni del piano; ogni postazione mostra i turni di quel giorno.
- **Posizione sulla mappa:** il piano non dice dove sta una postazione. Dall'Elenco si apre una
  postazione "da posare", si tocca *Posa sulla mappa*, si tocca il punto e si sceglie il servizio. La
  posizione resta salvata per nome e vale per tutti i giorni e per i piani successivi. I servizi mobili
  si segnano come *Senza punto fisso*. Le posizioni si esportano e si ricaricano in CSV, per passarle
  da un telefono all'altro.
- Con un piano caricato i presidi fittizi della demo non vengono mostrati.

**Il file del piano non va mai messo in questo repository**: contiene nominativi e si carica solo dal
telefono.

## Operatori e presenze (solo app installata)

- **Elenco operatori.** Gli uffici lo caricano da *Menu ☰ → Uffici → Carica l'elenco operatori (CSV)*.
  Colonne: `postazione` (il codice del presidio, es. `C-S01`), `cognome`, `nome` (oppure una sola
  colonna `operatore`), `turno` facoltativo. Separatore `;` `,` o tabulazione. Un esempio fittizio è
  in `data/operatori_demo.csv`.
- **Presenze.** Aprendo una postazione compaiono i suoi operatori: per ciascuno si segna *Presente*,
  *Ritardo* o *Assente* (con una nota). L'ora viene registrata da sola.
- **WhatsApp.** Per ritardi e assenze il pulsante *Segnala su WhatsApp* prepara il messaggio; l'invio
  lo conferma l'operatore dentro WhatsApp. Il numero del coordinatore si imposta nel Menu.
- **Registro.** *Esporta e invia il registro presenze* crea un file CSV (si apre con Excel) e lo
  passa all'app scelta per l'invio; poi il registro si svuota dal telefono.

**L'elenco reale degli operatori non va mai messo in questo repository**: contiene dati personali e
il repository è pubblico. Elenco e registro restano solo sul telefono su cui sono stati caricati.
**Operatori e presenze esistono solo nell'app installata (APK).** Sul sito pubblico
`welcome-srl.github.io` la funzione è spenta: non si possono caricare elenchi, non si registrano
presenze e ogni dato di questo tipo rimasto nel browser da versioni precedenti viene cancellato
all'apertura. Il motivo: la memoria del browser è condivisa con ogni altro sito pubblicato sotto lo
stesso indirizzo, mentre l'app ha una memoria tutta sua.
La parte "Uffici" in questa demo non ha password: una password scritta in un'app pubblica non
proteggerebbe nulla. La protezione va aggiunta quando la funzione entra nell'app privata.

## Aggiornare i dati

- **Presidi:** modificare `data/presidi_demo.geojson` (o la tabella `P` in `tools/build_data.py`
  e rilanciare lo script). Campi: `codice`, `servizio` (`controlli` · `parcheggio` · `accoglienza` ·
  `biglietteria` · `guardaroba` · `struttura`), `tipo`, `zona`, `orari`, `addetti`,
  `stato` (`attivo` · `scoperto` · `chiuso`), `note`.
- L'app rilegge i dati a ogni apertura; se la rete manca o non risponde entro 4 secondi usa
  l'ultima copia salvata.
- **Codice:** a ogni modifica di `index.html`, `css/`, `js/` cambiare `VERSIONE` in `sw.js`
  (e `versione` in `js/app.js`), altrimenti i telefoni continuano a usare la copia vecchia.

Il cambio di stato fatto dall'app è **locale al singolo telefono**: serve a mostrare l'idea, non
sincronizza nulla, e resta in vigore anche se il dato cambia finché non si ripristina dal menu
(il dettaglio lo segnala). La sincronizzazione vera è materia della fase 2.

## Limiti noti della demo

- **Padiglioni.** In OpenStreetMap il quartiere è un solo edificio. I nomi sono quelli indicati da
  Welcome: A in basso a sinistra, C in alto a sinistra, B in basso a destra, D in alto a destra, con
  la numerazione che parte dal corpo centrale. I dispari (1, 3, 5, 7) sono le ali ricavate dal
  perimetro; i pari (2, 4, 6) stanno tra un'ala e l'altra e hanno una **forma stimata** (tratteggio).
  **B8 e D8 sono tensostrutture**: non sono nella sagoma open e sono disegnate come rettangoli
  stimati oltre B7 e D7, alla stessa distanza che separa gli altri padiglioni. Forme e posizioni
  vanno confermate con le planimetrie IEG.
- **Fonte delle sagome.** Il download diretto dal DBTR non è stato possibile dall'ambiente di sviluppo.
  La sagoma usata è quella presente in OSM, che riporta come fonte "Regione Emilia Romagna"
  (import del DBTR). La sagoma può non includere ampliamenti recenti.
- **Ortofoto.** Il servizio regionale 2022 (`rer2022_rgb`) l'11/12/2026 restituiva immagini nere.
  L'app usa l'ortofoto **AGEA 2020** dello stesso server (`agea2020_rgb`), verificata funzionante.
  Si cambia in `CFG.orto` dentro `js/app.js`. L'ortofoto si vede solo online. **La licenza di
  riuso delle ortofoto va verificata** sul geoportale regionale prima di un uso stabile.
- **Offline.** Senza rete funzionano sempre l'app, le sagome, i parcheggi, gli ingressi e i presidi.
  Della mappa di base si rivedono solo le zone già guardate con la rete: l'app **non scarica in
  anticipo** i tasselli, perché la policy di `tile.openstreetmap.org` vieta il download per l'uso
  offline. Una mappa di base completa offline richiede tasselli propri (per esempio un archivio
  PMTiles generato dai dati OSM) o un fornitore che lo consenta: è un lavoro della fase 2.
- **GPS.** Al chiuso non è affidabile: la posizione va usata solo all'esterno.
- **Tasselli OSM.** I server `tile.openstreetmap.org` sono offerti senza garanzie e per un uso
  leggero ([policy](https://operations.osmfoundation.org/policies/tiles/)). Vanno bene per una demo;
  per l'uso operativo con molti telefoni va previsto un fornitore di tasselli o tasselli propri.

## Regole sui dati

1. Nessun dato reale (Piano Operativo Controlli, turni, nomi, telefoni) in questo repository.
2. Nessuna planimetria IEG senza autorizzazione scritta, e comunque non qui.
3. La posizione reale dei presidi di controllo accessi è un'informazione di sicurezza:
   nelle fasi successive va servita solo dietro login.

`.gitignore` esclude `data/reali/` e `*.local.geojson` come rete di sicurezza, ma non sostituisce la regola.

## Attribuzioni e licenze

| Elemento | Fonte | Licenza |
|---|---|---|
| Mappa di base | © OpenStreetMap contributors | ODbL 1.0 |
| Sagoma del quartiere, parcheggi, ingressi | OpenStreetMap (estratto dell'11/12/2026); sagoma da Regione Emilia-Romagna – Database Topografico Regionale | ODbL 1.0 · CC BY 4.0 |
| Ortofoto AGEA 2020 | Servizio WMS della Regione Emilia-Romagna | da verificare |
| Logo Welcome (`icons/logo-welcome.png`) | Welcome S.r.l. | marchio di Welcome S.r.l., tutti i diritti riservati |
| Caratteri Josefin Sans e Lato (`fonts/`) | The Josefin Sans Project Authors · Łukasz Dziedzic | SIL Open Font License 1.1 (`fonts/LICENSE-*.txt`) |
| Leaflet 1.9.4 | © Volodymyr Agafonkin e collaboratori | BSD 2-Clause (`vendor/leaflet/LICENSE`) |

`data/padiglioni.geojson` deriva da OpenStreetMap: chi lo ridistribuisce deve mantenere
l'attribuzione e la licenza ODbL.

© 2026 Welcome S.r.l. – tutti i diritti riservati sul codice dell'app (`index.html`, `css/`, `js/`,
`sw.js`, `tools/`). App a uso interno. Restano escluse le parti di terzi elencate nella tabella qui sopra.
