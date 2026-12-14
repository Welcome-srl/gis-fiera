#!/usr/bin/env python3
"""Genera i GeoJSON della demo a partire dall'estratto OpenStreetMap.

Fonte: OpenStreetMap (API 0.6, bbox 12.515,44.064,12.537,44.080), estratto l'11/12/2026.
I parcheggi sono riportati per intero: alcuni vertici di P4 EST e P4 OVEST escono di poco dal bbox.
La sagoma "Rimini Fiera" (relazione 2970154) e' un import del DBTR Regione
Emilia-Romagna (tag source=Regione Emilia Romagna). Licenza dati: ODbL.

In OSM il quartiere e' UN solo edificio: le 16 ali vengono ricavate qui in modo
geometrico dai "denti" del perimetro. I nomi dei padiglioni sono quelli indicati
da Welcome (A, B, C, D); i padiglioni pari hanno una forma stimata.

Uso:  python3 tools/build_data.py     (scrive in data/)
"""
import json, math, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data")

# --- Estratto OSM (lon, lat) -------------------------------------------------
# Perimetro dell'area fieristica (OSM way 28976763): tenuto come riferimento, non esportato
PERIMETRO = [[12.520389,44.073343],[12.520563,44.071104],[12.520616,44.071062],[12.532417,44.071454],[12.532297,44.073746],[12.52804,44.07362],[12.520389,44.073343]]

OUTER = [[12.521256,44.072327],[12.521311,44.072328],[12.521298,44.072552],[12.521662,44.072563],[12.521624,44.073209],[12.522391,44.073233],[12.522422,44.072699],[12.522608,44.072705],[12.522787,44.072711],[12.522756,44.073253],[12.523518,44.073276],[12.52355,44.072731],[12.523691,44.072735],[12.523835,44.072739],[12.523803,44.073287],[12.524564,44.07331],[12.524596,44.072763],[12.524742,44.072767],[12.524897,44.072772],[12.524865,44.07332],[12.525619,44.073343],[12.525657,44.072692],[12.5258,44.072696],[12.525953,44.072701],[12.525915,44.073361],[12.526061,44.073366],[12.526063,44.073332],[12.526131,44.073334],[12.526129,44.07337],[12.526588,44.073384],[12.52659,44.073353],[12.526658,44.073355],[12.526656,44.073384],[12.526809,44.073388],[12.526847,44.072733],[12.526997,44.072737],[12.527144,44.072742],[12.527106,44.073397],[12.527866,44.07342],[12.527897,44.072877],[12.528023,44.072881],[12.528182,44.072886],[12.52815,44.073435],[12.528918,44.073458],[12.528949,44.072916],[12.529081,44.07292],[12.529237,44.072925],[12.529206,44.073465],[12.529967,44.073487],[12.529998,44.07295],[12.530173,44.072955],[12.530361,44.072961],[12.53033,44.073498],[12.531093,44.073521],[12.53113,44.072876],[12.531494,44.072887],[12.531507,44.072668],[12.531594,44.072671],[12.53161,44.072405],[12.53153,44.072403],[12.531543,44.072189],[12.531168,44.072177],[12.531207,44.071508],[12.530466,44.071486],[12.530434,44.07204],[12.530244,44.072034],[12.530064,44.072028],[12.530097,44.071465],[12.529331,44.071442],[12.529298,44.072004],[12.529145,44.072],[12.529016,44.071996],[12.529049,44.071433],[12.528284,44.07141],[12.528251,44.071967],[12.528103,44.071963],[12.527958,44.071958],[12.52799,44.071404],[12.527241,44.071382],[12.527203,44.072036],[12.527077,44.072032],[12.526905,44.072027],[12.526922,44.071681],[12.526766,44.071676],[12.526746,44.071968],[12.526462,44.071959],[12.526152,44.07195],[12.526168,44.071655],[12.526018,44.071651],[12.526003,44.071994],[12.52584,44.071989],[12.525708,44.071985],[12.525747,44.071317],[12.524983,44.071294],[12.52495,44.071855],[12.524797,44.07185],[12.524661,44.071846],[12.524694,44.071286],[12.523938,44.071263],[12.523906,44.071824],[12.523755,44.071819],[12.52361,44.071815],[12.523643,44.071254],[12.522887,44.071231],[12.522855,44.071786],[12.522674,44.071781],[12.52249,44.071775],[12.522522,44.071219],[12.521768,44.071196],[12.521729,44.071855],[12.521352,44.071844],[12.521339,44.072066],[12.521271,44.072063],[12.521256,44.072327]]

INNERS = [
    [[12.527169,44.072473],[12.527178,44.072314],[12.528977,44.072367],[12.528968,44.072526],[12.527169,44.072473]],
    [[12.523876,44.072364],[12.523886,44.072202],[12.525674,44.072256],[12.525665,44.072418],[12.523876,44.072364]],
    [[12.526155,44.07304],[12.52616,44.072927],[12.526611,44.072938],[12.526606,44.073051],[12.526155,44.07304]],
]

# Nomi dei parcheggi secondo la mappa ufficiale del quartiere (OVEST 1-5, SUD 1-4, EST 1-5).
# Le forme vengono da OpenStreetMap; SUD 4, EST 5, FFS e STAMPA non hanno ancora una forma.
PARCHEGGI = {
 "OVEST 3":[[12.515966,44.071937],[12.515783,44.070853],[12.518202,44.070814],[12.518191,44.071014],[12.519463,44.071045],[12.519586,44.071049],[12.519591,44.070833],[12.520482,44.070829],[12.520435,44.071357],[12.519554,44.071478],[12.519513,44.072074],[12.518874,44.072061],[12.518888,44.071594],[12.518188,44.071727],[12.517446,44.071862],[12.5171,44.071968],[12.515966,44.071937]],
 "SUD 2":[[12.525068,44.070549],[12.526189,44.070566],[12.526334,44.06896],[12.526112,44.06896],[12.525463,44.06896],[12.525448,44.069021],[12.52544,44.069056],[12.525382,44.069122],[12.525306,44.06916],[12.525219,44.069173],[12.525092,44.069181],[12.52501,44.069185],[12.524947,44.069214],[12.524888,44.069277],[12.52483,44.069331],[12.524934,44.070001],[12.525068,44.070549]],
 "SUD 1":[[12.526891,44.070578],[12.52717,44.070582],[12.527172,44.070558],[12.527176,44.07052],[12.530502,44.070516],[12.530247,44.069861],[12.530613,44.069777],[12.530642,44.069744],[12.530809,44.069545],[12.53095,44.069378],[12.530979,44.069266],[12.530757,44.068725],[12.530096,44.068862],[12.530284,44.06939],[12.529754,44.069505],[12.529554,44.069044],[12.528724,44.069196],[12.528854,44.069594],[12.526932,44.069569],[12.526891,44.070578]],
 "EST 3":[[12.532818,44.072699],[12.532575,44.073759],[12.533875,44.073786],[12.534115,44.07273],[12.53345,44.072703],[12.532818,44.072699]],
 "EST 4":[[12.532439,44.071459],[12.532805,44.071469],[12.532918,44.072092],[12.533228,44.072026],[12.533362,44.072007],[12.533227,44.071533],[12.534818,44.071297],[12.534863,44.071447],[12.535797,44.071285],[12.535904,44.071621],[12.536925,44.071604],[12.536945,44.071692],[12.536978,44.071765],[12.537031,44.071813],[12.537015,44.07234],[12.536986,44.072372],[12.536953,44.07241],[12.536912,44.072434],[12.536855,44.072458],[12.536781,44.072487],[12.536736,44.072525],[12.536695,44.072558],[12.536666,44.072605],[12.536605,44.072634],[12.536527,44.072664],[12.536449,44.07267],[12.532796,44.072552],[12.532719,44.07254],[12.532673,44.072496],[12.532637,44.072475],[12.5326,44.072455],[12.532439,44.071459]],
 "OVEST 5":[[12.516358,44.073329],[12.517123,44.073873],[12.517228,44.072182],[12.516462,44.072158],[12.516358,44.073329]],
 "OVEST 4":[[12.516029,44.077916],[12.516728,44.077341],[12.516615,44.077199],[12.517867,44.074626],[12.517522,44.074492],[12.516609,44.074136],[12.51626,44.075428],[12.515098,44.0757],[12.514123,44.076129],[12.515002,44.077093],[12.516029,44.077916]],
 "EST 2":[[12.531849,44.072433],[12.532204,44.072445],[12.532261,44.071576],[12.531905,44.071564],[12.531902,44.071617],[12.531754,44.071612],[12.531725,44.072059],[12.531873,44.072064],[12.531849,44.072433]],
 "EST 1":[[12.531831,44.072699],[12.532187,44.072711],[12.53213,44.073576],[12.531775,44.073564],[12.531778,44.073509],[12.531635,44.073504],[12.531664,44.073053],[12.531808,44.073058],[12.531831,44.072699]],
 "OVEST 2":[[12.520655,44.072056],[12.52101,44.072068],[12.521033,44.071728],[12.521186,44.071733],[12.521217,44.07125],[12.521064,44.071245],[12.521067,44.071213],[12.520909,44.071208],[12.5209,44.071321],[12.520706,44.071315],[12.520655,44.072056]],
 "OVEST 1":[[12.520936,44.073203],[12.520581,44.073191],[12.520638,44.072323],[12.520993,44.072335],[12.520971,44.072673],[12.521127,44.072678],[12.521096,44.07316],[12.52094,44.073154],[12.520936,44.073203]],
 "SUD 3":[[12.522474,44.070004],[12.524934,44.070001],[12.525068,44.070549],[12.523025,44.070533],[12.523013,44.070383],[12.522554,44.070386],[12.522474,44.070004]],
}

# Ingressi pubblici presenti in OSM (nome, lon, lat)
INGRESSI = [
    ("Ingresso Sud", 12.5264623, 44.0719591),
    ("Ingresso Est", 12.5313355, 44.0725852),
    ("Ingresso Ovest", 12.5214904, 44.0722325),
    ("Cancello Est", 12.5323352, 44.0725801),
    ("Cancello Ovest", 12.5204995, 44.0721852),
    ("Stazione Riminifiera", 12.5254646, 44.070616),
]

# --- Geometria ---------------------------------------------------------------
def metri(a, b):
    kx = 111320 * math.cos(math.radians(44.0723)); ky = 111320
    return math.hypot((a[0]-b[0])*kx, (a[1]-b[1])*ky)

def ali(ring):
    """Trova i 'denti' del perimetro: 4 vertici consecutivi con lati lunghi."""
    pts = ring[:-1]; n = len(pts); found = []
    for i in range(n):
        a, b, c, d = (pts[(i+k) % n] for k in range(4))
        l1, l2 = metri(a, b), metri(c, d)
        if l1 > 45 and metri(b, c) > 45 and l2 > 45:
            # base squadrata: i due lati vengono portati alla stessa lunghezza
            l = min(l1, l2)
            a2 = [round(b[0] + (a[0]-b[0]) * l / l1, 6), round(b[1] + (a[1]-b[1]) * l / l1, 6)]
            d2 = [round(c[0] + (d[0]-c[0]) * l / l2, 6), round(c[1] + (d[1]-c[1]) * l / l2, 6)]
            found.append([a2, b, c, d2, a2])
    return found

def centro(poly):
    xs = [p[0] for p in poly[:-1]]; ys = [p[1] for p in poly[:-1]]
    return [round(sum(xs)/len(xs), 6), round(sum(ys)/len(ys), 6)]

def feat(geom_type, coords, **props):
    return {"type": "Feature", "properties": props, "geometry": {"type": geom_type, "coordinates": coords}}

def main():
    os.makedirs(OUT, exist_ok=True)
    wings = ali(OUTER)
    assert len(wings) == 16, f"attese 16 ali, trovate {len(wings)}"
    lat_mid = 44.0723
    nord = sorted([w for w in wings if centro(w)[1] > lat_mid], key=lambda w: centro(w)[0])
    sud = sorted([w for w in wings if centro(w)[1] <= lat_mid], key=lambda w: centro(w)[0])
    assert len(nord) == 8 and len(sud) == 8

    feats = [feat("Polygon", [OUTER] + INNERS, id="corpo", tipo="corpo",
                  etichetta="Quartiere fieristico", nome="Rimini Fiera",
                  fonte="OSM relazione 2970154 (import DBTR Regione Emilia-Romagna)")]

    # Nomi dei padiglioni (indicati da Welcome): A in basso a sinistra, C in alto a sinistra,
    # B in basso a destra, D in alto a destra; la numerazione parte dal corpo centrale.
    # I dispari (1, 3, 5, 7) sono le ali del perimetro; i pari (2, 4, 6) stanno tra un'ala
    # e l'altra e non compaiono nella sagoma open: la loro forma qui e' STIMATA.
    def angoli(w, alto):
        pts = sorted(w[:-1], key=lambda q: q[0])
        ovest, est = pts[:2], pts[2:]
        ordina = lambda coppia: sorted(coppia, key=lambda q: q[1], reverse=alto)   # [esterno, base]
        return ordina(ovest), ordina(est)
    NOMI = {}
    for lettera_o, lettera_e, gruppo, alto in (("C", "D", nord, True), ("A", "B", sud, False)):
        ovest, est = gruppo[:4], gruppo[4:]
        serie = [(lettera_o, list(reversed(ovest)), True), (lettera_e, est, False)]   # dal centro verso l'esterno
        for lettera, ali_serie, verso_ovest in serie:
            for k, w in enumerate(ali_serie):
                nome = f"{lettera}{2*k+1}"
                NOMI[nome] = w
                feats.append(feat("Polygon", [w], id=nome, tipo="padiglione", etichetta=nome, nome=f"Padiglione {nome}",
                                  lato="nord" if alto else "sud", settore="ovest" if verso_ovest else "est",
                                  sagoma="perimetro", fonte="ala del perimetro OSM/DBTR; nome indicato da Welcome"))
            for k in range(3):
                vicino_c, lontano = ali_serie[k], ali_serie[k+1]
                sx, dx = (lontano, vicino_c) if verso_ovest else (vicino_c, lontano)   # sx = piu' a ovest
                _, est_sx = angoli(sx, alto); ovest_dx, _ = angoli(dx, alto)
                ring = [est_sx[1], est_sx[0], ovest_dx[0], ovest_dx[1], est_sx[1]]
                nome = f"{lettera}{2*k+2}"
                NOMI[nome] = ring
                feats.append(feat("Polygon", [ring], id=nome, tipo="padiglione", etichetta=nome, nome=f"Padiglione {nome}",
                                  lato="nord" if alto else "sud", settore="ovest" if verso_ovest else "est",
                                  sagoma="stimata", fonte="forma stimata tra due ali; nome indicato da Welcome"))
    # B8 e D8: tensostrutture oltre la Hall Est, strette e allungate in senso nord-sud (dalla planimetria
    # del quartiere). Occupano le aree EST 1 (D8, a nord) ed EST 2 (B8, a sud): rettangoli STIMATI.
    for nome, area, alto in (("D8", "EST 1", True), ("B8", "EST 2", False)):
        xs = [q[0] for q in PARCHEGGI[area]]; ys = [q[1] for q in PARCHEGGI[area]]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        ring = [[x0, y0], [x0, y1], [x1, y1], [x1, y0], [x0, y0]]
        NOMI[nome] = ring
        feats.append(feat("Polygon", [ring], id=nome, tipo="padiglione", etichetta=nome, nome=f"Padiglione {nome}",
                          lato="nord" if alto else "sud", settore="est", sagoma="stimata", struttura="tensostruttura",
                          fonte="rettangolo stimato (tensostruttura) sull'area " + area + "; planimetria del quartiere come riferimento"))

    for nome, ring in PARCHEGGI.items():
        if nome in ("EST 1", "EST 2"):      # occupate da D8 e B8: restano come nome di area, non come sagoma
            continue
        feats.append(feat("Polygon", [ring], id=nome.replace(" ", "_"), tipo="parcheggio",
                          etichetta=nome, nome=nome, fonte="OSM"))
    for nome, lon, lat in INGRESSI:
        feats.append(feat("Point", [lon, lat], id=nome.replace(" ", "_"), tipo="ingresso",
                          etichetta=nome, nome=nome, fonte="OSM"))
    # ------------------------------------------------------------------ AREE REALI
    # Elenco fisso delle aree del quartiere a cui si agganciano servizi, turni e segnalazioni.
    # Posizioni ricavate dalla sagoma open; la planimetria del quartiere e' servita solo come
    # riferimento per nomi e collocazione. "verifica" = posizione da confermare sul posto.
    def punto(xy): return [round(xy[0], 6), round(xy[1], 6)]
    def testa_ala(nome):       # lato corto esterno del padiglione (dove stanno garitta e viale)
        ring = NOMI[nome]; alto = nome[0] in "CD"
        ys = sorted(ring[:-1], key=lambda q: q[1], reverse=alto)[:2]
        return [(ys[0][0] + ys[1][0]) / 2, (ys[0][1] + ys[1][1]) / 2]
    aree = []
    def area(codice, tipo, nome, xy, servizi, **altro):
        aree.append(feat("Point", punto(xy), codice=codice, tipo=tipo, nome=nome, servizi=servizi, **altro))
    S_PAD = ["controlli", "accoglienza", "biglietteria", "guardaroba", "struttura"]   # tutti, tranne il parcheggio
    S_HALL = ["controlli", "accoglienza", "biglietteria", "guardaroba", "struttura"]
    S_CTRL = ["controlli"]
    for nome in sorted(NOMI, key=lambda n: (n[0], int(n[1:]))):
        area(nome, "padiglione", f"Padiglione {nome}", centro(NOMI[nome]), S_PAD)
    area("HALL-SUD", "hall", "Hall Sud", [12.526400, 44.072050], S_HALL)
    area("HALL-EST", "hall", "Hall Est", [12.531370, 44.072530], S_HALL)
    area("HALL-OVEST", "hall", "Hall Ovest", [12.521460, 44.072200], S_HALL)
    # A0, B0, C0, D0: angoli interni della hall centrale (non sono garitte)
    for cod, xy in (("A0", [12.526010, 44.071760]), ("B0", [12.526790, 44.071785]), ("C0", [12.525990, 44.073300]), ("D0", [12.526730, 44.073325])):
        area(cod, "angolo", f"Angolo {cod} della hall", xy, S_CTRL, verifica=True)
    # Garitte: nel piano operativo sono i "CANCELLI A1, B1, A7, B7, C7, D7"
    for cod in ("A1", "B1", "A7", "B7", "C7", "D7"):
        t = testa_ala(cod); fuori = 0.00012 if cod[0] in "CD" else -0.00012
        area("GAR-" + cod, "garitta", f"Garitta {cod}", [t[0], t[1] + fuori], S_CTRL, nel_piano=f"CANCELLO {cod}")
    # Viali: la fascia esterna ai padiglioni di ciascuna lettera
    viali = []
    for lettera in "ABCD":
        fuori = 0.00030 if lettera in "CD" else -0.00030
        estremi = [testa_ala(lettera + "1"), testa_ala(lettera + ("8" if lettera in "BD" else "7"))]
        if lettera in "BD": estremi[1] = testa_ala(lettera + "7")
        linea = [punto([q[0], q[1] + fuori]) for q in estremi]
        viali.append(feat("LineString", linea, codice="VIALE-" + lettera, tipo="viale", nome=f"Viale {lettera}"))
        area("VIALE-" + lettera, "viale", f"Viale {lettera}", [(linea[0][0] + linea[1][0]) / 2, (linea[0][1] + linea[1][1]) / 2], S_CTRL)
    area("CANC-SUD", "cancello", "Cancello Sud", [12.526480, 44.071320], S_CTRL, verifica=True)
    area("CANC-OVEST", "cancello", "Cancello Ovest", [12.5204995, 44.0721852], S_CTRL, fonte="OSM")
    area("CANC-EST", "cancello", "Cancello Est", [12.5323352, 44.0725801], S_CTRL, fonte="OSM")
    for nome, ring in PARCHEGGI.items():
        if nome in ("EST 1", "EST 2"): continue
        area("PARK-" + nome.replace(" ", ""), "parcheggio", f"Parcheggio {nome}", centro(ring), ["parcheggio"])
    area("PARK-EST1-2", "parcheggio", "Parcheggio EST 1-2", [12.532030, 44.072570], ["parcheggio"], verifica=True)
    area("PARK-SUD4", "parcheggio", "Parcheggio SUD 4", [12.528200, 44.067300], ["parcheggio"], verifica=True)
    area("PARK-FFS", "parcheggio", "Parcheggio FFS", [12.525700, 44.070900], ["parcheggio"], verifica=True)
    area("PARK-STAMPA", "parcheggio", "Parcheggio STAMPA", [12.527050, 44.070900], ["parcheggio"], verifica=True)
    assert len({a["properties"]["codice"] for a in aree}) == len(aree), "codici area duplicati"
    with open(os.path.join(OUT, "aree.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "name": "aree", "versione": "2026-12-14",
                   "nota": "Aree reali del quartiere. EST 5 e' fuori dall'area della mappa e non e' inclusa.",
                   "features": aree + viali}, f, ensure_ascii=False, indent=1)

    fc = {"type": "FeatureCollection", "name": "padiglioni",
          "attribuzione": "© OpenStreetMap contributors (ODbL); sagoma da Regione Emilia-Romagna – DBTR (CC BY 4.0)",
          "estratto": "2026-12-11", "features": feats}
    with open(os.path.join(OUT, "padiglioni.geojson"), "w", encoding="utf-8") as f:
        json.dump(fc, f, ensure_ascii=False, separators=(",", ":"))

    # --- Presidi FITTIZI -----------------------------------------------------
    C = {f["properties"]["id"]: centro(f["geometry"]["coordinates"][0]) for f in feats if f["properties"]["tipo"] == "padiglione"}
    def vicino(pt, dx=0.0, dy=0.0): return [round(pt[0]+dx, 6), round(pt[1]+dy, 6)]
    SUD, EST, OVEST = [12.5264623, 44.0719591], [12.5313355, 44.0725852], [12.5214904, 44.0722325]
    def testa(ala):  # punto sul lato esterno dell'ala
        c = C[ala]; return vicino(c, dy=0.00036 if ala[0] in "CD" else -0.00033)
    # (codice, servizio, tipo, zona, [lon, lat], orari, addetti, stato, note)
    P = [
        # Area controlli
        ("C-S01", "controlli", "Varco pedonale", "Ingresso Sud", vicino(SUD, dx=-0.00045, dy=-0.00024), "08:00–19:00", 4, "attivo", "Tornelli e controllo titoli"),
        ("C-S02", "controlli", "Controllo sicurezza", "Ingresso Sud", vicino(SUD, dx=0.00045, dy=-0.00024), "08:00–19:00", 2, "attivo", "Controllo borse"),
        ("C-E01", "controlli", "Varco pedonale", "Ingresso Est", vicino(EST, dx=0.00008), "08:30–18:30", 3, "attivo", "Tornelli e controllo titoli"),
        ("C-E02", "controlli", "Varco carraio", "Cancello Est", [12.5323352, 44.0725801], "06:00–20:00", 1, "scoperto", "Accesso mezzi allestitori"),
        ("C-O01", "controlli", "Varco pedonale", "Ingresso Ovest", vicino(OVEST, dx=-0.00008), "08:30–18:30", 3, "attivo", "Tornelli e controllo titoli"),
        ("C-O02", "controlli", "Varco carraio", "Cancello Ovest", [12.5204995, 44.0721852], "06:00–20:00", 1, "attivo", "Accesso mezzi allestitori"),
        ("C-C5", "controlli", "Postazione steward", "Padiglione C5", testa("C5"), "09:00–18:00", 1, "attivo", "Uscita di sicurezza presidiata"),
        ("C-C1", "controlli", "Postazione steward", "Padiglione C1", testa("C1"), "09:00–18:00", 1, "chiuso", "Padiglione non occupato in questa edizione"),
        ("C-D3", "controlli", "Postazione steward", "Padiglione D3", testa("D3"), "09:00–18:00", 1, "attivo", "Uscita di sicurezza presidiata"),
        ("C-A3", "controlli", "Postazione steward", "Padiglione A3", testa("A3"), "09:00–18:00", 1, "attivo", "Uscita di sicurezza presidiata"),
        ("C-B5", "controlli", "Postazione steward", "Padiglione B5", testa("B5"), "09:00–18:00", 1, "scoperto", "Uscita di sicurezza presidiata"),
        # Area parcheggio
        ("P-1S", "parcheggio", "Presidio parcheggio", "SUD 1", [12.5288, 44.07005], "07:30–19:30", 2, "attivo", "Viabilità e indirizzamento"),
        ("P-2S", "parcheggio", "Presidio parcheggio", "SUD 2", [12.52562, 44.06985], "07:30–19:30", 1, "attivo", "Viabilità e indirizzamento"),
        ("P-3E", "parcheggio", "Presidio parcheggio", "EST 3", [12.53335, 44.07322], "07:30–19:30", 1, "scoperto", "Cassa automatica e assistenza"),
        ("P-3O", "parcheggio", "Presidio parcheggio", "OVEST 3", [12.5180, 44.07130], "07:30–19:30", 1, "chiuso", "Aperto solo nei giorni di punta"),
        # Area accoglienza
        ("A-C01", "accoglienza", "Postazione hostess", "Hall centrale", [12.526385, 44.07232], "08:30–18:30", 2, "attivo", "Accoglienza e informazioni"),
        ("A-C02", "accoglienza", "Postazione hostess", "Hall centrale", [12.526385, 44.07275], "08:30–18:30", 2, "scoperto", "Accredito espositori"),
        ("A-E01", "accoglienza", "Punto informazioni", "Ingresso Est", vicino(EST, dx=-0.00035, dy=-0.00012), "08:30–18:30", 1, "attivo", "Informazioni ai visitatori"),
        ("A-STZ", "accoglienza", "Presidio esterno", "Stazione Riminifiera", [12.52546, 44.07078], "08:00–18:00", 1, "chiuso", "Attivo solo nei giorni di punta"),
        # Area biglietteria
        ("B-S01", "biglietteria", "Cassa", "Ingresso Sud", vicino(SUD, dx=-0.00085, dy=-0.00018), "08:00–17:30", 3, "attivo", "Vendita biglietti"),
        ("B-E01", "biglietteria", "Cassa", "Ingresso Est", vicino(EST, dx=0.00010, dy=0.00028), "08:30–17:30", 2, "attivo", "Vendita biglietti"),
        ("B-O01", "biglietteria", "Cassa", "Ingresso Ovest", vicino(OVEST, dx=-0.00010, dy=0.00028), "08:30–17:30", 2, "scoperto", "Vendita biglietti e ritiro prenotazioni"),
        # Area guardaroba
        ("G-S01", "guardaroba", "Guardaroba", "Ingresso Sud", vicino(SUD, dx=0.00085, dy=-0.00018), "08:00–19:00", 2, "attivo", "Deposito capi e bagagli"),
        ("G-E01", "guardaroba", "Guardaroba", "Ingresso Est", vicino(EST, dx=-0.00035, dy=0.00018), "08:30–18:30", 1, "attivo", "Deposito capi e bagagli"),
        ("G-O01", "guardaroba", "Guardaroba", "Ingresso Ovest", vicino(OVEST, dx=0.00035, dy=0.00018), "08:30–18:30", 1, "chiuso", "Aperto solo nei giorni di punta"),
        # Servizi di struttura
        ("S-C01", "struttura", "Portineria", "Hall centrale", [12.52605, 44.07195], "00:00–24:00", 1, "attivo", "Presidio fisso e chiavi"),
        ("S-C02", "struttura", "Centralino", "Hall centrale", [12.52672, 44.07195], "08:00–19:00", 1, "attivo", "Chiamate e annunci"),
        ("S-O01", "struttura", "Presidio tecnico", "Lato ovest", [12.52145, 44.07195], "07:00–20:00", 1, "attivo", "Assistenza impianti"),
        ("S-E01", "struttura", "Presidio tecnico", "Lato est", [12.53135, 44.07228], "07:00–20:00", 1, "scoperto", "Assistenza impianti"),
    ]
    assert len({r[0] for r in P}) == len(P), "codici duplicati"
    pf = [feat("Point", xy, codice=c, servizio=sv, tipo=t, zona=z, orari=o, addetti=n, stato=s, note=nt, fittizio=True)
          for c, sv, t, z, xy, o, n, s, nt in P]
    with open(os.path.join(OUT, "presidi_demo.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "name": "presidi_demo",
                   "avviso": "DATI FITTIZI a solo scopo dimostrativo: non descrivono presidi reali.",
                   "manifestazione": "Fiera Demo 2027 (fittizia)", "aggiornato": "2026-12-11T15:00:00+01:00",
                   "servizi": ["controlli", "parcheggio", "accoglienza", "biglietteria", "guardaroba", "struttura"],
                   "features": pf}, f, ensure_ascii=False, indent=1)
    # Elenco operatori di PROVA: nomi palesemente fittizi, uno per addetto previsto
    righe, n = ["postazione;cognome;nome;turno"], 0
    for c, sv, t, z, xy, o, add, st, nt in P:
        for _ in range(add):
            n += 1
            righe.append(f"{c};Fittizio-{n:02d};Addetto;{o}")
    with open(os.path.join(OUT, "operatori_demo.csv"), "w", encoding="utf-8", newline="") as f:
        f.write("\r\n".join(righe) + "\r\n")
    print(f"padiglioni: {len(feats)} elementi · presidi demo: {len(pf)} · operatori di prova: {n} · aree: {len(aree)}")

if __name__ == "__main__":
    main()
