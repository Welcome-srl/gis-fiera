/* GIS Fiera – a quale area e a quale servizio appartiene una postazione del piano, quando non e' stato deciso a mano.
 * Lo stesso codice gira nell'app (telefono) e nel programma d'ufficio (PC): l'anteprima sul PC e la mappa
 * sul telefono propongono per forza la stessa cosa.
 * `aree` = [{ codice, nome, tipo, nelPiano, servizi: [] }]
 */
(function (root) {
  'use strict';
  function piatto(v) { return ' ' + String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim() + ' '; }
  /** Area proposta dal nome: vince il nome d'area piu' lungo contenuto nel nome della postazione. '' se nessuna. */
  function areaProposta(l, aree) {
    var n = piatto(l), meglio = '', lung = 0;
    aree.forEach(function (a) {
      var c = [a.nome], k = a.codice.replace(/^[A-Z]+-/, '');
      if (a.nelPiano) c.push(a.nelPiano);
      if (a.tipo === 'padiglione') c.push('PAD ' + a.codice, 'PAD' + a.codice, a.codice);
      if (a.tipo === 'garitta') c.push('CANCELLO ' + k, 'TORNELLO ' + k, 'VARCO ' + k);
      if (a.tipo === 'parcheggio') c.push(a.nome.replace(/(\D) (\d)/g, '$1$2'), a.nome.replace(/^Parcheggio/i, 'P'), a.nome.replace(/^Parcheggio/i, 'P').replace(/(\D) (\d)/g, '$1$2'));
      c.forEach(function (v) { v = piatto(v); if (v.length > lung && n.indexOf(v) >= 0) { meglio = a.codice; lung = v.length; } });
    });
    return meglio;
  }
  /** Servizio proposto dal nome (parole chiave provvisorie); se il nome non dice nulla e l'area ha un solo servizio, quello. */
  function servizioProposto(l, aree, area) {
    var n = piatto(l);
    if (/ (PARCHEGGI\w*|PARK\w*) /.test(n)) return 'parcheggio';
    if (/ GUARDAROB\w* /.test(n)) return 'guardaroba';
    if (/ (BIGLIETT\w*|CASS[AE]) /.test(n)) return 'biglietteria';
    if (/ (INFO\w*|ACCOGLIENZ\w*|HOSTESS|ACCREDIT\w*) /.test(n)) return 'accoglienza';
    if (/ (CANCELL\w*|TORNELL\w*|SATE|CONTROLL\w*|GARITT\w*|VARC\w*|VIALE) /.test(n)) return 'controlli';
    if (area === undefined) area = areaProposta(l, aree);
    var a = area ? aree.filter(function (x) { return x.codice === area; })[0] : null;
    return (a && a.servizi && a.servizi.length === 1) ? a.servizi[0] : '';
  }
  var api = { piatto: piatto, areaProposta: areaProposta, servizioProposto: servizioProposto };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Luoghi = api;
})(typeof self !== 'undefined' ? self : this);
