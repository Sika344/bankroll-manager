/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — import d'un tableur (BK.Import)

   CSV (Excel, Google Sheets, LibreOffice, exports d'autres outils) et
   classeurs Excel .xlsx lus directement, DANS le navigateur : le fichier ne
   quitte pas l'appareil.
   - Colonnes reconnues toutes seules (français / anglais), corrigeables dans
     l'aperçu avant d'importer ; ligne d'en-tête trouvée même sous un titre.
   - Dates françaises, ISO, américaines, numéros de série Excel ; nombres
     « 1 234,50 € » ; cotes décimales, fractionnaires (5/2), américaines (+150).
   - Statut lu (« Gagné », « W », « Remboursé »…), sinon déduit du profit ou
     du gain ; combinés : une ligne « A + B » (export de ce site) ou plusieurs
     lignes au même n° de ticket.
   - Chaque pari importé a un identifiant tiré de son contenu : importer deux
     fois le même fichier n'ajoute rien.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, esc = U.esc;
  var MAX_LIGNES = 20000;

  /* ── Champs du site et noms de colonnes reconnus ──────────────────────── */
  // [clé, libellé, noms de colonnes (minuscules, sans accents ni ponctuation)]
  var CHAMPS = [
    ['date', 'Date', ['date', 'jour', 'date du pari', 'date pari', 'date match', 'date du match', 'date evenement', 'date de l evenement', 'event date', 'bet date', 'placed', 'date placed', 'placed at', 'date heure', 'datetime', 'day', 'match date']],
    ['event', 'Événement', ['evenement', 'evenements', 'event', 'events', 'match', 'matchs', 'rencontre', 'affiche', 'fixture', 'game', 'teams', 'equipes']],
    ['pick', 'Sélection', ['selection', 'selections', 'choix', 'pari', 'paris', 'prono', 'pronostic', 'pronostics', 'pick', 'picks', 'bet', 'tip', 'mise sur', 'pari joue']],
    ['market', 'Marché', ['marche', 'marches', 'market', 'markets', 'type de pari', 'type pari', 'bet type', 'market type', 'categorie de pari']],
    ['odds', 'Cote', ['cote', 'cotes', 'odds', 'odd', 'cote prise', 'cote totale', 'total odds', 'price', 'cote jouee', 'cote du pari', 'cote decimale', 'decimal odds']],
    ['stake', 'Mise', ['mise', 'mises', 'stake', 'stakes', 'montant', 'montant mise', 'montant de la mise', 'mise eur', 'mise en euros', 'amount', 'wager', 'risk', 'stake eur']],
    ['status', 'Statut', ['statut', 'resultat', 'resultats', 'result', 'results', 'issue', 'etat', 'outcome', 'status', 'w l', 'gagne perdu', 'verdict', 'resultat du pari']],
    ['profit', 'Profit', ['profit', 'profits', 'benefice', 'benef', 'net', 'p l', 'pl', 'gain net', 'resultat net', 'profit perte', 'profit loss', 'plus value', 'pnl', 'p&l', 'bilan', 'gain perte', 'gains pertes', 'perte gain']],
    ['payout', 'Gain (retour)', ['gain', 'gains', 'retour', 'retours', 'return', 'returns', 'payout', 'gain brut', 'montant gagne', 'rapport', 'paiement', 'gains bruts']],
    ['sport', 'Sport', ['sport', 'sports', 'discipline']],
    ['comp', 'Compétition', ['competition', 'competitions', 'compet', 'championnat', 'ligue', 'league', 'tournoi', 'tournament', 'competition league', 'division', 'coupe']],
    ['home', 'Équipe 1 / domicile', ['domicile', 'equipe 1', 'equipe a', 'equipe domicile', 'home', 'home team', 'team 1', 'joueur 1', 'player 1', 'participant 1']],
    ['away', 'Équipe 2 / extérieur', ['exterieur', 'equipe 2', 'equipe b', 'equipe exterieur', 'away', 'away team', 'team 2', 'joueur 2', 'player 2', 'participant 2', 'visiteur']],
    ['book', 'Bookmaker', ['bookmaker', 'bookmakers', 'book', 'bookie', 'operateur', 'site', 'sportsbook', 'site de paris']],
    ['closing', 'Cote de clôture', ['cote de cloture', 'cloture', 'cote cloture', 'closing', 'closing odds', 'closing line', 'clv odds', 'cote finale']],
    ['cash', 'Montant du cash-out', ['cash out', 'cashout', 'montant cash out', 'cash out amount', 'montant du cash out']],
    ['live', 'Live', ['live', 'en direct', 'in play', 'inplay', 'direct']],
    ['freebet', 'Freebet', ['freebet', 'freebets', 'free bet', 'pari gratuit', 'bonus']],
    ['boost', 'Cote boostée', ['boost', 'boosts', 'cote boostee', 'boosted', 'boostee']],
    ['tipster', 'Tipster', ['tipster', 'tipsters', 'pronostiqueur', 'conseil', 'source du prono']],
    ['notes', 'Notes', ['notes', 'note', 'commentaire', 'commentaires', 'comment', 'comments', 'remarque', 'remarques', 'analyse']],
    ['ticket', 'N° de ticket', ['id', 'ticket', 'n ticket', 'no ticket', 'n de ticket', 'numero', 'numero de ticket', 'ref', 'reference', 'bet id', 'id pari', 'ticket id', 'betslip', 'coupon']],
    ['type', 'Simple / combiné', ['type', 'simple combine', 'type de ticket', 'formule', 'ticket type', 'simple ou combine']],
    ['tags', 'Stratégies', ['strategies', 'strategie', 'strategy', 'tags', 'tag', 'etiquette', 'etiquettes', 'label', 'labels']],
    ['cashback', 'Cashback', ['cashback', 'cash back', 'montant cashback', 'montant rembourse']],
    ['conf', 'Confiance', ['confiance', 'confidence', 'niveau de confiance', 'etoiles']],
    ['proba', 'Ta proba (%)', ['ma proba', 'proba', 'probabilite', 'ma probabilite', 'probability', 'proba estimee', 'estimated probability']]
  ];
  var LIB = {};
  CHAMPS.forEach(function (c) { LIB[c[0]] = c[1]; });

  function cle(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9&]+/g, ' ').trim();
  }

  /* ── CSV ──────────────────────────────────────────────────────────────── */
  function decouper(ligne, sep) {
    var out = [], champ = '', guil = false;
    for (var i = 0; i < ligne.length; i++) {
      var c = ligne[i];
      if (guil) {
        if (c === '"') { if (ligne[i + 1] === '"') { champ += '"'; i++; } else guil = false; } else champ += c;
      } else if (c === '"' && champ === '') guil = true;
      else if (c === sep) { out.push(champ); champ = ''; } else champ += c;
    }
    out.push(champ);
    return out;
  }
  /** Séparateur : celui qui donne le même nombre de colonnes (au moins 2) au
   *  plus de lignes du début du fichier. */
  function separateur(texte) {
    var lignes = texte.split(/\r\n|\n|\r/).filter(function (l) { return l.trim(); }).slice(0, 12);
    var meilleur = ';', note = -1;
    [';', '\t', ',', '|'].forEach(function (s) {
      var n = lignes.map(function (l) { return decouper(l, s).length; });
      var max = Math.max.apply(null, n.concat([0]));
      if (max < 2) return;
      var x = n.filter(function (k) { return k === max; }).length * 1000 + max;
      if (x > note) { note = x; meilleur = s; }
    });
    return meilleur;
  }
  function lireCSV(texte) {
    texte = String(texte || '').replace(/^\uFEFF/, '');
    var sep = separateur(texte), lignes = [], ligne = [], champ = '', guil = false;
    for (var i = 0; i < texte.length; i++) {
      var c = texte[i];
      if (guil) {
        if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else guil = false; } else champ += c;
      } else if (c === '"' && champ === '') guil = true;
      else if (c === sep) { ligne.push(champ); champ = ''; } else if (c === '\n' || c === '\r') {
        if (c === '\r' && texte[i + 1] === '\n') i++;
        ligne.push(champ); ligne.n = lignes.length + 1; lignes.push(ligne); ligne = []; champ = '';
        if (lignes.length > MAX_LIGNES) break;
      } else champ += c;
    }
    if (champ !== '' || ligne.length) { ligne.push(champ); ligne.n = lignes.length + 1; lignes.push(ligne); }
    // Lignes vides retirées ; chaque ligne garde son numéro (l.n) pour les messages.
    return { sep: sep, lignes: lignes.filter(function (l) { return l.some(function (x) { return String(x).trim(); }); }) };
  }

  /** Octets d'un fichier texte → texte. Excel enregistre souvent ses CSV en
   *  Windows-1252 (« CSV (séparateur : point-virgule) ») : lu en UTF-8, chaque
   *  accent deviendrait « � » et « Événement », « Gagné » ne seraient plus reconnus. */
  function decoder(buf) {
    var o = new Uint8Array(buf);
    if (o[0] === 0xFF && o[1] === 0xFE) return new TextDecoder('utf-16le').decode(o.subarray(2));
    if (o[0] === 0xFE && o[1] === 0xFF) return new TextDecoder('utf-16be').decode(o.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(o); } catch (_) { return new TextDecoder('windows-1252').decode(o); }
  }

  /* ── Excel (.xlsx) : un zip de fichiers XML ───────────────────────────── */
  /** Le navigateur sait-il décompresser un .xlsx (« deflate-raw ») ? */
  function lecteurZip() {
    try { return typeof DecompressionStream !== 'undefined' && !!new DecompressionStream('deflate-raw'); } catch (_) { return false; }
  }
  function gonfler(octets) {
    var flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(flux).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function dezipper(buf, voulu) {
    var d = new DataView(buf), n = buf.byteLength, fin = -1, dec = new TextDecoder('utf-8');
    for (var i = n - 22; i >= Math.max(0, n - 65557); i--) if (d.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) return Promise.reject(new Error('fichier Excel illisible'));
    var total = d.getUint16(fin + 10, true), p = d.getUint32(fin + 16, true), taches = [], out = {};
    for (var k = 0; k < total && d.getUint32(p, true) === 0x02014b50; k++) {
      var meth = d.getUint16(p + 10, true), taille = d.getUint32(p + 20, true);
      var ln = d.getUint16(p + 28, true), lx = d.getUint16(p + 30, true), lc = d.getUint16(p + 32, true), loc = d.getUint32(p + 42, true);
      var nom = dec.decode(new Uint8Array(buf, p + 46, ln));
      p += 46 + ln + lx + lc;
      if (!voulu(nom)) continue;
      var debut = loc + 30 + d.getUint16(loc + 26, true) + d.getUint16(loc + 28, true);
      var brut = new Uint8Array(buf, debut, taille);
      taches.push((meth === 0 ? Promise.resolve(brut) : meth === 8 ? gonfler(brut) : Promise.resolve(null))
        .then(function (nm) { return function (o) { out[nm] = o; }; }(nom)));
    }
    return Promise.all(taches).then(function () { return out; });
  }
  function doc(octets) {
    return octets ? new DOMParser().parseFromString(new TextDecoder('utf-8').decode(octets), 'application/xml') : null;
  }
  function tous(noeud, nom) { return noeud ? Array.prototype.slice.call(noeud.getElementsByTagNameNS('*', nom)) : []; }
  function texteDe(noeud) { return tous(noeud, 't').map(function (t) { return t.textContent; }).join(''); }
  function colonne(ref) {
    var m = /^([A-Z]+)/.exec(ref || ''), n = 0;
    if (!m) return -1;
    for (var i = 0; i < m[1].length; i++) n = n * 26 + m[1].charCodeAt(i) - 64;
    return n - 1;
  }
  /** Format de nombre qui affiche une date (jour, mois, année, heure). */
  function formatDate(id, code) {
    if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return true;
    if (!code) return false;
    var c = String(code).replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    return /[dmyh]/i.test(c) && !/^[#0.,%\s?E+-]*$/.test(c);
  }
  /** Numéro de série Excel → « AAAA-MM-JJ » (« AAAA-MM-JJ HH:MM » avec l'heure). */
  function serie(x) {
    var t = Math.round((x - 25569) * 86400e3), dt = new Date(t);
    if (!isFinite(t)) return '';
    var j = dt.toISOString();
    return x % 1 ? j.slice(0, 10) + ' ' + j.slice(11, 16) : j.slice(0, 10);
  }
  function lireXLSX(buf) {
    return dezipper(buf, function (nom) { return /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(nom); })
      .then(function (f) {
        if (!f['xl/workbook.xml']) throw new Error('ce n\'est pas un classeur Excel (.xlsx)');
        var partages = tous(doc(f['xl/sharedStrings.xml']), 'si').map(texteDe);
        var st = doc(f['xl/styles.xml']), codes = {};
        tous(st, 'numFmt').forEach(function (x) { codes[x.getAttribute('numFmtId')] = x.getAttribute('formatCode'); });
        var xfs = tous(tous(st, 'cellXfs')[0], 'xf').map(function (x) { var id = +x.getAttribute('numFmtId') || 0; return formatDate(id, codes[id]); });
        var liens = {};
        tous(doc(f['xl/_rels/workbook.xml.rels']), 'Relationship').forEach(function (r) {
          var t = r.getAttribute('Target') || '';
          liens[r.getAttribute('Id')] = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
        });
        return tous(doc(f['xl/workbook.xml']), 'sheet').map(function (s) {
          var rid = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id');
          return { nom: s.getAttribute('name') || 'Feuille', lignes: feuille(doc(f[liens[rid]]), partages, xfs) };
        }).filter(function (x) { return x.lignes.length; });
      });
  }
  function feuille(d, partages, xfs) {
    var lignes = [], rang = 0;
    tous(d, 'row').forEach(function (row) {
      if (lignes.length > MAX_LIGNES) return;
      var l = [], suivante = 0;
      rang = +row.getAttribute('r') || rang + 1;
      l.n = rang;
      Array.prototype.forEach.call(row.childNodes, function (c) {
        if (c.localName !== 'c') return;
        var col = c.getAttribute('r') ? colonne(c.getAttribute('r')) : suivante;
        suivante = col + 1;
        var t = c.getAttribute('t'), v = tous(c, 'v')[0], brut = v ? v.textContent : '', val = '';
        if (t === 's') val = partages[+brut] || '';
        else if (t === 'inlineStr') val = texteDe(tous(c, 'is')[0]);
        else if (t === 'b') val = brut === '1' ? 'oui' : 'non';
        else if (t === 'str' || t === 'e') val = brut;
        else if (brut !== '' && isFinite(+brut)) val = xfs[+c.getAttribute('s') || 0] ? serie(+brut) : +brut;
        l[col] = val;
      });
      for (var i = 0; i < l.length; i++) if (l[i] == null) l[i] = '';
      if (l.some(function (x) { return String(x).trim(); })) lignes.push(l);
    });
    return lignes;
  }

  /* ── Valeurs ──────────────────────────────────────────────────────────── */
  function nombre(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v == null ? '' : v).trim();
    if (!s || s === '-' || s === '—') return null;
    var neg = /^\(.*\)$/.test(s) || /^[-−–]/.test(s);
    s = s.replace(/[()\s\u00a0\u202f€$£%'’]|eur\b|usd\b|u$/gi, '').replace(/^[+−–-]/, '');
    var pt = s.lastIndexOf('.'), vg = s.lastIndexOf(',');
    if (pt !== -1 && vg !== -1) s = pt > vg ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    else if ((s.match(/,/g) || []).length > 1) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    if (!/^\d*\.?\d+$/.test(s)) return null;
    var n = parseFloat(s);
    return neg ? -n : n;
  }
  /** Cote décimale, fractionnaire (« 5/2 », « evens ») ou américaine (« +150 »). */
  function cote(v) {
    if (typeof v === 'number') return v > 1 && v < 1000 ? v : null;
    var s = String(v == null ? '' : v).trim().replace(/\s/g, '');
    if (!s) return null;
    if (/^(evs?|evens|egalite)$/i.test(s)) return 2;
    var f = /^(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)$/.exec(s);
    if (f) { var q = nombre(f[2]); return q ? +(1 + nombre(f[1]) / q).toFixed(3) : null; }
    var us = /^([+-])(\d{3,})$/.exec(s);
    if (us) { var a = +us[2]; return +(us[1] === '+' ? 1 + a / 100 : 1 + 100 / a).toFixed(3); }
    var n = nombre(s);
    return n != null && n > 1 && n < 1000 ? n : null;
  }
  var MOIS = { jan: 1, janv: 1, janvier: 1, january: 1, fev: 2, fevr: 2, fevrier: 2, feb: 2, february: 2, mar: 3, mars: 3, march: 3,
    avr: 4, avril: 4, apr: 4, april: 4, mai: 5, may: 5, juin: 6, jun: 6, june: 6, juil: 7, juillet: 7, jul: 7, july: 7,
    aou: 8, aout: 8, aug: 8, august: 8, sep: 9, sept: 9, septembre: 9, september: 9, oct: 10, octobre: 10, october: 10,
    nov: 11, novembre: 11, november: 11, dec: 12, decembre: 12, december: 12 };
  function jma(a, m, j) {
    if (a < 100) a += 2000;
    if (a < 2000 || a > 2100 || m < 1 || m > 12 || j < 1 || j > 31) return null;
    var dt = new Date(Date.UTC(a, m - 1, j));
    return dt.getUTCMonth() === m - 1 ? dt.toISOString().slice(0, 10) : null;
  }
  /** Date lue → « AAAA-MM-JJ », ou null. ordre : 'jm' (21/12, défaut) ou 'mj' (12/21). */
  function date(v, ordre) {
    if (typeof v === 'number') return v > 20000 && v < 80000 ? serie(v).slice(0, 10) : null;
    var s = String(v == null ? '' : v).trim();
    if (!s) return null;
    if (/^\d{5}(\.\d+)?$/.test(s)) return date(+s);
    var m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
    if (m) return jma(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(s);
    if (m) return ordre === 'mj' ? jma(+m[3], +m[1], +m[2]) : jma(+m[3], +m[2], +m[1]);
    var c = cle(s);
    m = /^(?:[a-z]+ )?(\d{1,2})(?:er)? ([a-z]+) (\d{2,4})/.exec(c);
    if (m && MOIS[m[2]]) return jma(+m[3], MOIS[m[2]], +m[1]);
    m = /^(?:[a-z]+ )?([a-z]+) (\d{1,2}) (\d{4})/.exec(c);
    if (m && MOIS[m[1]]) return jma(+m[3], MOIS[m[1]], +m[2]);
    return null;
  }
  /** Ordre jour/mois d'une colonne : un premier nombre > 12 → jour d'abord ;
   *  un second > 12 → mois d'abord ; sinon jour d'abord (fichiers français). */
  function ordreDates(valeurs) {
    var o = ordreVu(valeurs);
    return o.mj && !o.jm ? 'mj' : 'jm';
  }
  /** Ce que les dates « 21/12 » d'une colonne disent de leur ordre :
   *  {jm, mj} (un nombre > 12 vu en 1re / 2e place), {dm} : au moins une
   *  date de cette forme. Sans jm ni mj, l'ordre est une supposition. */
  function ordreVu(valeurs) {
    var o = { jm: false, mj: false, dm: false };
    valeurs.forEach(function (v) {
      var m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(String(v == null ? '' : v).trim());
      if (!m) return;
      o.dm = true;
      if (+m[1] > 12) o.jm = true;
      if (+m[2] > 12) o.mj = true;
    });
    return o;
  }
  function oui(v) { return /^(oui|o|yes|y|true|vrai|1|x|✓|✔|live)$/i.test(String(v == null ? '' : v).trim()); }

  var STATUTS = {
    won: ['gagne', 'gagnee', 'gagnant', 'won', 'win', 'winner', 'ok', 'victoire', 'valide', 'reussi', 'passe'],
    lost: ['perdu', 'perdue', 'perdant', 'lost', 'lose', 'loss', 'ko', 'defaite', 'perte', 'rate', 'echec'],
    void: ['rembourse', 'remboursee', 'annule', 'annulee', 'void', 'push', 'refund', 'refunded', 'cancelled', 'canceled', 'nul', 'rembourse nul'],
    halfwon: ['demi gagne', '1 2 gagne', 'half won', 'half win', 'mi gagne', 'moitie gagne', 'semi gagne'],
    halflost: ['demi perdu', '1 2 perdu', 'half lost', 'half loss', 'mi perdu', 'moitie perdu', 'semi perdu'],
    pending: ['en cours', 'en attente', 'attente', 'pending', 'open', 'ouvert', 'a venir', 'non joue', 'live', 'running', 'unsettled'],
    cashout: ['cash out', 'cashout', 'encaisse', 'vendu', 'cash']
  };
  var STAT = {};
  Object.keys(STATUTS).forEach(function (k) { STATUTS[k].forEach(function (x) { STAT[x] = k; }); });
  /** Lettres seules (« G / P / R », « W / L / P », « V / D ») : l'alphabet de
   *  la colonne dit de quelle langue il s'agit. */
  function lettres(valeurs) {
    var vu = {};
    valeurs.forEach(function (v) { var c = cle(v); if (c.length === 1) vu[c] = 1; });
    if (vu.w || vu.l) return { w: 'won', l: 'lost', p: 'void', v: 'void', d: 'void', h: 'halfwon' };
    if (vu.g) return { g: 'won', p: 'lost', r: 'void', n: 'void', a: 'void', e: 'pending' };
    if (vu.v && vu.d) return { v: 'won', d: 'lost', n: 'void', r: 'void' };
    return { g: 'won', w: 'won', p: 'lost', l: 'lost', r: 'void', v: 'void', n: 'void' };
  }
  function statut(v, alpha) {
    var c = cle(String(v == null ? '' : v).replace(/½/g, '1/2 '));
    if (!c) return null;
    if (STAT[c]) return STAT[c];
    if (c.length === 1) return alpha[c] || null;
    var trouve = null;
    Object.keys(STAT).some(function (x) { if (x.length > 3 && (c.indexOf(x) === 0)) { trouve = STAT[x]; return true; } return false; });
    return trouve;
  }

  var SPORTS = { foot: 'Football', soccer: 'Football', 'football americain': 'Football US', 'american football': 'Football US', nfl: 'Football US',
    basket: 'Basketball', 'basket ball': 'Basketball', nba: 'Basketball', 'ice hockey': 'Hockey', 'hockey sur glace': 'Hockey', nhl: 'Hockey',
    'rugby union': 'Rugby', 'rugby a xv': 'Rugby', 'rugby league': 'Rugby', 'rugby a xiii': 'Rugby', ufc: 'MMA', 'arts martiaux mixtes': 'MMA',
    esport: 'eSport', esports: 'eSport', 'e sport': 'eSport', 'formula 1': 'F1', 'formule 1': 'F1', 'table tennis': 'Tennis de table',
    'ping pong': 'Tennis de table', darts: 'Fléchettes', flechettes: 'Fléchettes', volley: 'Volleyball', 'volley ball': 'Volleyball',
    mlb: 'Baseball', hand: 'Handball', velo: 'Cyclisme', cycling: 'Cyclisme', boxing: 'Boxe', atp: 'Tennis', wta: 'Tennis' };
  var PAR_COMP = null;
  /** Compétition → sport, d'après les compétitions connues de chaque sport. */
  function sportDeComp(comp) {
    if (!PAR_COMP) {
      PAR_COMP = {};
      BK.Sports.LIST.forEach(function (sp) { (BK.Sports.info(sp).comps || []).forEach(function (c) { if (!PAR_COMP[cle(c)]) PAR_COMP[cle(c)] = sp; }); });
    }
    var c = cle(comp);
    if (!c) return null;
    if (PAR_COMP[c]) return PAR_COMP[c];
    if (/\b(atp|wta|itf|challenger|open|grand chelem|roland|wimbledon|us open)\b/.test(c)) return 'Tennis';
    if (/\b(nba|euroleague|euroligue|betclic elite|pro a)\b/.test(c)) return 'Basketball';
    if (/\b(top 14|pro d2|champions cup|six nations|6 nations|super rugby)\b/.test(c)) return 'Rugby';
    if (/\b(nhl|khl)\b/.test(c)) return 'Hockey';
    if (/\b(ufc|bellator|pfl)\b/.test(c)) return 'MMA';
    if (/\b(ligue 1|ligue 2|premier league|liga|serie a|bundesliga|champions league|ligue des champions|europa|eredivisie|coupe de france|fa cup)\b/.test(c)) return 'Football';
    return null;
  }
  function sportDe(v, comp) {
    var c = cle(v), sp = c ? BK.Sports.canon(String(v).trim()) || SPORTS[c] : null;
    if (sp === BK.Sports.MULTI) { sp = null; c = ''; }   // « Multi-sports » : le sport de chaque ligne vient de sa compétition
    return sp || sportDeComp(comp) || (c ? String(v).trim().slice(0, 40) : null);
  }
  function typeDe(v) {
    var c = cle(v);
    if (!c) return null;
    if (/^(simple|single|seul)/.test(c)) return 'simple';
    if (/^(combine|combo|multiple|accumulator|acca|parlay|double|triple)/.test(c)) return 'combine';
    if (/^(systeme|system)/.test(c)) return 'systeme';
    return null;
  }

  /* ── En-tête et correspondance des colonnes ───────────────────────────── */
  function noteCol(h, syn) {
    if (!h) return 0;
    if (syn.indexOf(h) !== -1) return 3;
    for (var i = 0; i < syn.length; i++) {
      var s = syn[i];
      if (s.length > 2 && (h.indexOf(s + ' ') === 0 || h.slice(-(s.length + 1)) === ' ' + s)) return 2;
    }
    for (var j = 0; j < syn.length; j++) if (syn[j].length > 3 && (' ' + h + ' ').indexOf(' ' + syn[j] + ' ') !== -1) return 1;
    return 0;
  }
  /** Correspondance {champ: n° de colonne} d'une ligne d'en-tête. */
  function carteDe(entete) {
    var h = entete.map(cle), paires = [];
    CHAMPS.forEach(function (c, ic) {
      h.forEach(function (x, j) { var n = noteCol(x, c[2]); if (n) paires.push([n, ic, j]); });
    });
    // Les meilleures correspondances d'abord ; à égalité, l'ordre des champs.
    paires.sort(function (a, b) { return b[0] - a[0] || a[1] - b[1] || a[2] - b[2]; });
    var carte = {}, prise = {};
    paires.forEach(function (p) {
      var k = CHAMPS[p[1]][0];
      if (carte[k] != null || prise[p[2]]) return;
      carte[k] = p[2]; prise[p[2]] = 1;
    });
    return carte;
  }
  function noteCarte(c) {
    return ['date', 'odds', 'stake'].filter(function (k) { return c[k] != null; }).length * 3 +
      (c.event != null || c.pick != null || c.home != null ? 3 : 0) + Object.keys(c).length;
  }
  /** Colonne « type » : simple / combiné, ou en fait le marché (« 1N2 »,
   *  « Over/Under »…) ; et l'inverse. Lu sur les valeurs. */
  function ajuster(carte, donnees) {
    var vals = function (k) { return donnees.slice(0, 60).map(function (l) { return l[carte[k]]; }).filter(function (x) { return String(x == null ? '' : x).trim(); }); };
    if (carte.type != null && carte.market == null) {
      var v = vals('type');
      if (v.length && v.filter(typeDe).length < v.length / 2) { carte.market = carte.type; delete carte.type; }
    } else if (carte.market != null && carte.type == null) {
      var w = vals('market');
      if (w.length && w.filter(typeDe).length >= w.length / 2) { carte.type = carte.market; delete carte.market; }
    }
    return carte;
  }
  /** Ligne d'en-tête : celle des 15 premières qui reconnaît le plus de colonnes. */
  function entete(lignes) {
    var meilleure = 0, note = -1;
    lignes.slice(0, 15).forEach(function (l, i) {
      var n = noteCarte(carteDe(l));
      if (n > note) { note = n; meilleure = i; }
    });
    return meilleure;
  }

  /* ── Conversion des lignes en paris ───────────────────────────────────── */
  function hash(s) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  /** Même jour, mêmes lignes, même cote, même mise, même bookmaker : le même
   *  pari. Sert à ne pas doubler un export de ce site réimporté. */
  function cleContenu(b) {
    var o = U.num(b.settledOdds) || U.num(b.totalOdds) || 0;
    return [String(b.eventDate || b.betDate || '').slice(0, 10), (b.selections || []).map(function (s) { return cle(s.event) + '>' + cle(s.pick); }).join('|'),
      (+o).toFixed(2), (U.num(b.stake) || 0).toFixed(2), cle(b.bookmaker || 'Autre')].join('#');
  }
  function cellule(l, carte, k) { var i = carte[k]; return i == null || i < 0 ? '' : l[i] == null ? '' : l[i]; }
  function txt(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 200); }

  /** Statut, cote et cash-out d'un pari d'après ce que dit le fichier. */
  function issue(o) {
    var st = o.statut, mise = o.mise, c = o.cote, pr = o.profit, g = o.gain, tol = Math.max(0.02, mise * 0.01), r = { statut: st, cote: c, cash: o.cash, deduit: false };
    var proche = function (a, b) { return Math.abs(a - b) <= tol; };
    if (pr == null && g != null && st !== 'pending') {
      // Une colonne « gain » avec des négatifs est un profit.
      if (g < 0) pr = g; else pr = g - (o.freebet ? 0 : mise);
      if (!st && g === 0) pr = -mise;
    }
    if (!st && pr != null) {
      r.deduit = true;
      if (Math.abs(pr) < 0.005) st = o.freebet ? 'lost' : 'void';
      else if (pr > 0) {
        if (!c) { st = 'won'; r.cote = +(1 + pr / mise).toFixed(3); }
        else if (proche(pr, mise * (c - 1))) st = 'won';
        else if (proche(pr, mise * (c - 1) / 2)) st = 'halfwon';
        else { st = 'cashout'; r.cash = +(mise + pr).toFixed(2); }
      } else if (proche(pr, -mise)) st = 'lost';
      else if (proche(pr, -mise / 2)) st = 'halflost';
      else { st = 'cashout'; r.cash = +(mise + pr).toFixed(2); }
    }
    if (st === 'won' && !r.cote && pr != null && pr > 0) r.cote = +(1 + pr / mise).toFixed(3);
    if (st === 'cashout' && r.cash == null) r.cash = pr != null ? +(mise + pr).toFixed(2) : g;
    r.statut = st || 'pending';
    return r;
  }

  /**
   * lignes : lignes de données (sans l'en-tête) ; carte : {champ: colonne} ;
   * o : {ordre, existants: Set d'identifiants, premiere: n° de la 1re ligne}.
   * → {paris, erreurs: [{ligne, raison}], deja, deduits}
   */
  function convertir(lignes, carte, o) {
    o = o || {};
    var ordre = o.ordre || ordreDates(lignes.map(function (l) { return cellule(l, carte, 'date'); }));
    var alpha = lettres(lignes.map(function (l) { return cellule(l, carte, 'status'); }));
    // Colonne « gain » : avec des pertes négatives, c'est un profit ; sans, un
    // retour (mise comprise) ou un gain net, d'après ce que les montants des
    // paris gagnants valent (mise × cote, ou mise × (cote − 1)).
    var modeGain = null;
    if (carte.payout != null && carte.profit == null) {
      var neg = false, ret = 0, net = 0;
      lignes.forEach(function (l) {
        var gg = nombre(cellule(l, carte, 'payout')), m = nombre(cellule(l, carte, 'stake')), c = cote(cellule(l, carte, 'odds'));
        if (gg == null) return;
        if (gg < 0) neg = true;
        if (!(gg > 0 && m > 0 && c)) return;
        var t = Math.max(0.02, m * 0.01);
        if (Math.abs(gg - m * c) <= t) ret++; else if (Math.abs(gg - m * (c - 1)) <= t) net++;
      });
      modeGain = neg ? 'profit' : net > ret ? 'net' : 'retour';
    }
    var cont = o.contenus ? new Map(o.contenus) : null;
    var groupes = [], parTicket = {}, erreurs = [], vus = {}, paris = [], deja = 0, deduits = 0;
    lignes.forEach(function (l, i) {
      var t = txt(cellule(l, carte, 'ticket'), 60);
      if (t && parTicket[t]) parTicket[t].push({ l: l, n: i }); else { var g = [{ l: l, n: i }]; groupes.push(g); if (t) parTicket[t] = g; }
    });
    groupes.forEach(function (g) {
      var l0 = g[0].l, num = l0.n || (o.premiere || 2) + g[0].n, err = function (r) { erreurs.push({ ligne: num, raison: r }); };
      var d = date(cellule(l0, carte, 'date'), ordre);
      if (!d) return err(String(cellule(l0, carte, 'date')).trim() ? 'date illisible (« ' + txt(cellule(l0, carte, 'date'), 30) + ' »)' : 'pas de date');
      var mise = nombre(cellule(l0, carte, 'stake'));
      if (!(mise > 0)) return err(String(cellule(l0, carte, 'stake')).trim() ? 'mise illisible (« ' + txt(cellule(l0, carte, 'stake'), 20) + ' »)' : 'pas de mise');
      var compBet = txt(cellule(l0, carte, 'comp'), 240);
      if (compBet.indexOf(' + ') !== -1) compBet = '';   // une compétition par ligne du combiné
      compBet = compBet.slice(0, 120);
      // Lignes du pari : une par ligne du ticket, ou « A + B » sur une seule ligne.
      var legs = [];
      g.forEach(function (x) {
        var ev = txt(cellule(x.l, carte, 'event'), 200), pk = txt(cellule(x.l, carte, 'pick'), 200), mk = txt(cellule(x.l, carte, 'market'), 120);
        var dom = txt(cellule(x.l, carte, 'home'), 80), ext = txt(cellule(x.l, carte, 'away'), 80);
        if (!ev && dom && ext) ev = dom + ' - ' + ext;
        var spt = txt(cellule(x.l, carte, 'sport'), 120), cp = txt(cellule(x.l, carte, 'comp'), 240);
        var evs = ev.split(' + '), pks = pk.split(' + '), mks = mk.split(' + '), sps = spt.split(' + '), cps = cp.split(' + ');
        var n = g.length === 1 && evs.length > 1 && (pks.length === evs.length || !pk) ? evs.length : 1;
        // « A + B » : la k-ième part de chaque colonne quand elle en a autant.
        var part = function (t, ts, k) { return n > 1 && ts.length === n ? ts[k].trim() : t; };
        for (var k = 0; k < n; k++) {
          legs.push({ event: n > 1 ? evs[k].trim() : ev, pick: n > 1 ? (pks[k] || '').trim() : pk, market: n > 1 ? (mks.length === n ? mks[k].trim() : '') : mk,
            odds: g.length > 1 ? cote(cellule(x.l, carte, 'odds')) : null, sportTxt: part(spt, sps, k), comp: part(cp, cps, k).slice(0, 120) });
        }
      });
      if (!legs.some(function (s) { return s.event || s.pick; })) return err('ni événement ni sélection');
      var coteTot = g.length > 1 ? null : cote(cellule(l0, carte, 'odds'));
      if (g.length > 1) {
        var ct = legs.map(function (s) { return s.odds; });
        if (ct.every(function (x) { return x > 1; })) coteTot = +ct.reduce(function (a, x) { return a * x; }, 1).toFixed(3);
        // Cote sur la seule première ligne du ticket : c'est la cote totale.
        else if (ct[0] > 1 && ct.slice(1).every(function (x) { return !x; })) { coteTot = ct[0]; legs.forEach(function (s) { s.odds = null; }); }
      }
      // Montants du ticket : écrits sur sa première ligne, ou répétés sur chacune.
      var premier = function (k) { for (var i = 0; i < g.length; i++) { var n = nombre(cellule(g[i].l, carte, k)); if (n != null) return n; } return null; };
      var prTot = premier('profit'), gTot = premier('payout'), cash = premier('cash'), cb = premier('cashback');
      // Le profit de l'export de ce site compte déjà le cashback : on le retire pour lire le résultat du pari.
      if (cb > 0 && prTot != null) prTot = +(prTot - cb).toFixed(2);
      // Statut : le même sur toutes les lignes = celui du ticket ; des statuts
      // différents = un par sélection (le combiné est réglé comme sur le site).
      var sts = g.map(function (x) { return statut(cellule(x.l, carte, 'status'), alpha); }), connus = sts.filter(Boolean);
      var stTxt = connus.length && connus.every(function (s) { return s === connus[0]; }) ? connus[0] : null;
      var parLigne = g.length > 1 && connus.length && !stTxt, agg = null;
      if (parLigne) {
        legs.forEach(function (s, k) { s.result = sts[k] || 'pending'; });
        agg = BK.Settle.aggregate({ betType: 'combine' }, legs.map(function (s) { return { result: s.result, odds: s.odds }; }));
        if (agg) stTxt = agg.status;
      }
      if (modeGain === 'profit') { prTot = gTot; gTot = null; }
      else if (modeGain === 'net' && gTot != null) { prTot = gTot > 0 ? gTot : stTxt ? null : -mise; gTot = null; }
      var free = oui(cellule(l0, carte, 'freebet'));
      var is = issue({ statut: stTxt, mise: mise, cote: coteTot, profit: prTot, gain: gTot, cash: cash, freebet: free });
      if (is.deduit) deduits++;
      if (!is.cote && (is.statut === 'pending' || is.statut === 'won' || is.statut === 'halfwon')) return err('pas de cote');
      var book = txt(cellule(l0, carte, 'book'), 40);
      var books = U.books(BK.Store.state.settings), bk = books.find(function (b) { return cle(b) === cle(book); }) || book;
      var sels = legs.map(function (s) {
        var sp = sportDe(s.sportTxt, s.comp || compBet);
        var sel = { event: s.event, pick: s.pick || s.event, market: s.market, odds: s.odds, sport: sp, comp: s.comp || compBet };
        var camps = BK.Sports.sides(s.event);
        if (camps && sp) {
          var mk = BK.Markets.parseAny(s.market, s.pick, camps[0], camps[1], sp);
          if (mk && BK.Markets.valid(mk)) sel.mk = mk;
        }
        if (legs.length === 1) { sel.odds = is.cote; if (['won', 'lost', 'void', 'halfwon', 'halflost'].indexOf(is.statut) !== -1) sel.result = is.statut; }
        else if (parLigne) sel.result = s.result;
        else if (is.statut === 'won' || is.statut === 'void') sel.result = is.statut;
        return sel;
      });
      var ferme = is.statut !== 'pending';
      var bet = {
        betDate: d, eventDate: d, bookmaker: bk || 'Autre', stake: mise, totalOdds: is.cote,
        betType: typeDe(cellule(l0, carte, 'type')) || (sels.length > 1 ? 'combine' : 'simple'),
        status: is.statut, settledAt: ferme ? d + 'T21:00:00.000Z' : null,
        cashoutAmount: is.statut === 'cashout' ? is.cash : null,
        settledOdds: agg && agg.odds && is.statut === 'won' ? agg.odds : null,
        closingOdds: cote(cellule(l0, carte, 'closing')),
        isLive: oui(cellule(l0, carte, 'live')), isFreebet: free, isBoost: oui(cellule(l0, carte, 'boost')),
        tipster: txt(cellule(l0, carte, 'tipster'), 60) || undefined, notes: txt(cellule(l0, carte, 'notes'), 2000),
        source: 'import', manualLock: ferme, selections: sels,
        tags: txt(cellule(l0, carte, 'tags'), 300).split(/[,;|]/), cashback: cb > 0 ? cb : null,
        confidence: nombre(cellule(l0, carte, 'conf')), estimatedProb: nombre(cellule(l0, carte, 'proba'))
      };
      if (bet.status === 'cashout' && !(bet.cashoutAmount >= 0)) return err('cash-out sans montant');
      // Identifiant tiré du contenu : le même pari importé deux fois reste un seul pari.
      var empreinte = [d, sels.map(function (s) { return cle(s.event) + '>' + cle(s.pick); }).join('|'), is.cote, mise, cle(bk), txt(cellule(l0, carte, 'ticket'), 60)].join('#');
      vus[empreinte] = (vus[empreinte] || 0) + 1;
      bet.id = 'imp-' + hash(empreinte + '#' + vus[empreinte]);
      // Déjà là : même identifiant (fichier déjà importé), ou même contenu
      // (export de ce site). Chaque pari présent n'en écarte qu'un.
      var kc = cleContenu(bet), nc = cont ? cont.get(kc) || 0 : 0;
      if ((o.existants && o.existants.has(bet.id)) || nc > 0) { deja++; if (nc > 0) cont.set(kc, nc - 1); return; }
      paris.push(bet);
    });
    return { paris: paris, erreurs: erreurs, deja: deja, deduits: deduits, ordre: ordre };
  }

  /* ── Lecture du fichier ───────────────────────────────────────────────── */
  function lire(fichier) {
    var nom = String(fichier.name || ''), ext = (/\.([a-z0-9]+)$/i.exec(nom) || [])[1];
    ext = ext ? ext.toLowerCase() : '';
    if (ext === 'xls' || ext === 'ods' || ext === 'numbers') {
      return Promise.reject(new Error('format .' + ext + ' non lu : enregistre ton fichier au format .xlsx ou .csv (Fichier → Enregistrer sous)'));
    }
    if (ext === 'xlsx' || ext === 'xlsm') {
      if (!lecteurZip()) return Promise.reject(new Error('ce navigateur ne lit pas les fichiers Excel : mets-le à jour, ou enregistre ton fichier au format .csv'));
      return fichier.arrayBuffer().then(lireXLSX).then(function (f) {
        if (!f.length) throw new Error('classeur vide');
        return { nom: nom, feuilles: f };
      });
    }
    return fichier.arrayBuffer().then(function (buf) {
      var t = decoder(buf);
      if (/^\s*[{[]/.test(t)) {
        var j = null;
        try { j = JSON.parse(t); } catch (_) { /* pas du JSON : lu comme un tableur */ }
        if (j) return { nom: nom, json: Array.isArray(j) ? { bets: j } : j };
      }
      var c = lireCSV(t);
      if (!c.lignes.length) throw new Error('fichier vide');
      return { nom: nom, sep: c.sep, feuilles: [{ nom: nom, lignes: c.lignes }] };
    });
  }

  /* ── Aperçu et import ─────────────────────────────────────────────────── */
  var A = null;   // état de l'aperçu ouvert

  function preparer(src) {
    // Feuille la plus prometteuse : la mieux reconnue, puis la plus longue.
    var meilleure = 0, note = -1;
    src.feuilles.forEach(function (f, i) {
      var n = noteCarte(carteDe(f.lignes[entete(f.lignes)] || [])) * 100000 + f.lignes.length;
      if (n > note) { note = n; meilleure = i; }
    });
    A = { src: src, feuille: -1, ordre: null, bk: BK.Store.bkParDefaut() };
    choisirFeuille(meilleure);
  }
  function choisirFeuille(i) {
    var f = A.src.feuilles[i];
    A.feuille = i;
    A.h = entete(f.lignes);
    A.entete = f.lignes[A.h] || [];
    A.donnees = f.lignes.slice(A.h + 1);
    A.carte = ajuster(carteDe(A.entete), A.donnees);
    A.ordre = null;
    A.ordreMain = false;
  }
  function calculer() {
    var bets = BK.Store.state.bets, ex = new Set(bets.map(function (b) { return b.id; })), cont = new Map();
    bets.forEach(function (b) { var k = cleContenu(b); cont.set(k, (cont.get(k) || 0) + 1); });
    A.res = convertir(A.donnees, A.carte, { ordre: A.ordre, existants: ex, contenus: cont, premiere: A.h + 2 });
    if (!A.ordre) A.ordre = A.res.ordre;
    return A.res;
  }
  function nomCol(j) {
    var l = '', n = j + 1;
    while (n > 0) { var m = (n - 1) % 26; l = String.fromCharCode(65 + m) + l; n = Math.floor((n - 1) / 26); }
    return l;
  }
  var REQUIS = { date: 1, stake: 1, odds: 1 };
  function selectHTML(k) {
    var opts = '<option value="">— aucune —</option>' + A.entete.map(function (h, j) {
      var t = String(h == null ? '' : h).trim();
      return '<option value="' + j + '"' + (A.carte[k] === j ? ' selected' : '') + '>' + esc(nomCol(j) + (t ? ' · ' + t.slice(0, 40) : '')) + '</option>';
    }).join('');
    return '<label class="f"><span>' + esc(LIB[k]) + (REQUIS[k] ? ' *' : '') + '</span><select data-c="' + k + '">' + opts + '</select></label>';
  }
  function apercuHTML() {
    var r = calculer(), S = BK.Store;
    var lignesP = r.paris.slice(0, 5).map(function (b) {
      var s0 = b.selections[0], quoi = b.selections.length > 1 ? 'Combiné · ' + b.selections.length + ' sélections' : (s0.pick && s0.pick !== s0.event ? s0.pick + ' · ' : '') + (s0.event || '');
      return '<tr><td class="i-d">' + esc(U.fdate(b.eventDate)) + '</td><td class="i-s">' + esc(b.selections.length > 1 ? BK.Sports.ofBet(b.selections) || '' : s0.sport || '') + '</td><td class="imp-quoi">' + esc(quoi) +
        '</td><td class="num i-c">' + (b.totalOdds ? U.odds(b.totalOdds) : '—') + '</td><td class="num i-m">' + esc(U.money(b.stake)) + '</td><td class="i-st">' + esc((U.STATUS[b.status] || [b.status])[0]) + '</td></tr>';
    }).join('');
    // Ordre jour / mois demandé seulement quand les dates ne le disent pas
    // (aucun nombre > 12), ou quand il a déjà été changé à la main.
    var vu = ordreVu(A.donnees.map(function (l) { return cellule(l, A.carte, 'date'); }));
    var ambigu = vu.dm && (A.ordreMain || !(vu.jm || vu.mj));
    return '<div class="imp-bilan">' +
      '<span class="chip c-val">✓ ' + r.paris.length + ' pari' + (r.paris.length > 1 ? 's' : '') + ' prêt' + (r.paris.length > 1 ? 's' : '') + '</span>' +
      (r.deja ? '<span class="chip">↺ ' + r.deja + ' déjà là (ignoré' + (r.deja > 1 ? 's' : '') + ')</span>' : '') +
      (r.erreurs.length ? '<span class="chip c-warn">⚠ ' + r.erreurs.length + ' ligne' + (r.erreurs.length > 1 ? 's' : '') + ' écartée' + (r.erreurs.length > 1 ? 's' : '') + '</span>' : '') + '</div>' +
      (ambigu ? '<label class="f imp-ordre"><span>Les dates sont écrites</span><select data-c="ordre"><option value="jm"' + (A.ordre === 'jm' ? ' selected' : '') + '>jour / mois (21/12)</option><option value="mj"' + (A.ordre === 'mj' ? ' selected' : '') + '>mois / jour (12/21)</option></select></label>' : '') +
      (r.paris.length ? '<div class="imp-table"><table><thead><tr><th>Date</th><th>Sport</th><th>Pari</th><th class="num">Cote</th><th class="num">Mise</th><th>Statut</th></tr></thead><tbody>' + lignesP + '</tbody></table></div>' +
        (r.paris.length > 5 ? '<p class="hint">… et ' + (r.paris.length - 5) + ' autre' + (r.paris.length - 5 > 1 ? 's' : '') + '.</p>' : '') : '') +
      (r.deduits ? '<p class="hint">Statut déduit du profit ou du gain pour ' + r.deduits + ' pari' + (r.deduits > 1 ? 's' : '') + '.</p>' : '') +
      (r.erreurs.length ? '<details class="imp-err"><summary>Pourquoi ' + (r.erreurs.length > 1 ? 'ces lignes sont écartées' : 'cette ligne est écartée') + '</summary><ul>' +
        r.erreurs.slice(0, 12).map(function (e) { return '<li>Ligne ' + e.ligne + '\u00a0: ' + esc(e.raison) + '</li>'; }).join('') +
        (r.erreurs.length > 12 ? '<li>… et ' + (r.erreurs.length - 12) + ' autre(s)</li>' : '') + '</ul></details>' : '') +
      essaiHTML(r.paris.length);
  }
  /** Essai gratuit (sans abonnement, sur l'appareil) : paris encore permis, sinon Infinity. */
  function place() {
    var S = BK.Store, e = S.mode === 'device' ? S.essai() : null;
    return e ? e.restants : Infinity;
  }
  function essaiHTML(n) {
    var S = BK.Store, e = S.mode === 'device' ? S.essai() : null;
    if (!e || !n) return '';
    if (n <= e.restants) return '<p class="hint">Ces paris comptent dans ton essai gratuit (' + e.limite + ' paris).</p>';
    var reste = n - e.restants, P = esc((BK.CONF && BK.CONF.PRIX) || '5\u00a0€/mois');
    return '<div class="gate info imp-essai"><div class="gate-txt">' + (e.restants
      ? 'Essai gratuit\u00a0: il te reste <b>' + e.restants + ' pari' + (e.restants > 1 ? 's' : '') + '</b>. L\'import prend ' + (e.restants > 1 ? 'tes ' + e.restants + ' paris les plus récents' : 'ton pari le plus récent') +
        '\u00a0; abonne-toi pour importer ' + (reste > 1 ? 'les ' + reste + ' autres' : 'l\'autre') + ' et analyser tout ton historique.'
      : 'Ton essai gratuit est complet (' + e.limite + ' paris). Abonne-toi pour importer tes <b>' + n + ' pari' + (n > 1 ? 's' : '') + '</b> et analyser tout ton historique.') +
      '</div><div class="gate-cta"><button type="button" class="btn btn-primary btn-sm" data-act="subscribe">S\'abonner · ' + P + '</button></div></div>';
  }
  function majApercu(form) {
    form.querySelector('[data-z=imp-apercu]').innerHTML = apercuHTML();
    var n = Math.min(A.res.paris.length, place()), b = form.querySelector('button[type=submit]');
    b.textContent = n ? 'Importer ' + n + ' pari' + (n > 1 ? 's' : '') : A.res.paris.length ? 'Essai gratuit complet' : 'Rien à importer';
    b.disabled = !n;
    form.querySelector('[data-z=imp-reconnues]').textContent = Object.keys(A.carte).length;
  }
  function formHTML() {
    var f = A.src.feuilles, src = A.src;
    var feuilles = f.length > 1 ? ' · feuille <select data-c="feuille">' + f.map(function (x, i) { return '<option value="' + i + '"' + (i === A.feuille ? ' selected' : '') + '>' + esc(x.nom) + '</option>'; }).join('') + '</select>' : '';
    return '<form class="impform" data-form="import-tableur">' +
      '<p class="imp-src">📄 <b>' + esc(src.nom) + '</b>' + feuilles + ' · ' + A.donnees.length + ' ligne' + (A.donnees.length > 1 ? 's' : '') + '</p>' +
      '<details class="imp-cols"><summary>Colonnes reconnues\u00a0: <b data-z="imp-reconnues">' + Object.keys(A.carte).length + '</b> · vérifier ou corriger</summary>' +
      '<div class="imp-grid">' + CHAMPS.map(function (c) { return selectHTML(c[0]); }).join('') + '</div></details>' +
      '<div class="imp-apercu" data-z="imp-apercu"></div>' +
      // Plusieurs bankrolls : où vont les paris (l'affichée par défaut).
      (BK.Store.multi() ? '<label class="f imp-bk"><span>Dans la bankroll</span><select data-c="bk">' + BK.Store.bankrolls().map(function (b) {
        return '<option value="' + esc(b.id) + '"' + (b.id === A.bk ? ' selected' : '') + '>' + esc(b.nom) + '</option>';
      }).join('') + '</select></label>' : '') +
      '<div class="form-end"><button class="btn btn-ghost" type="button" data-act="mclose">Annuler</button><button class="btn btn-primary" type="submit">Importer</button></div></form>';
  }
  function monter(body) {
    body.innerHTML = formHTML();
    var form = body.querySelector('form');
    form.addEventListener('change', function (e) {
      var k = e.target.dataset && e.target.dataset.c;
      if (!k) return;
      if (k === 'feuille') { choisirFeuille(+e.target.value); monter(body); return; }
      if (k === 'bk') { A.bk = e.target.value; return; }
      if (k === 'ordre') { A.ordre = e.target.value; A.ordreMain = true; }
      else {
        var v = e.target.value === '' ? null : +e.target.value;
        // Une colonne ne sert qu'un champ : elle quitte l'ancien.
        Object.keys(A.carte).forEach(function (x) { if (A.carte[x] === v && x !== k) delete A.carte[x]; });
        if (v == null) delete A.carte[k]; else A.carte[k] = v;
        form.querySelectorAll('select[data-c]').forEach(function (s) {
          var c = s.dataset.c;
          if (c !== 'feuille' && c !== 'ordre') s.value = A.carte[c] == null ? '' : String(A.carte[c]);
        });
      }
      majApercu(form);
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var paris = A.res.paris;
      if (!paris.length) return;
      if (enregistrer({ bets: paris }, true, A.bk)) {
        BK.UI.closeModal();
        if (BK.App) BK.App.go('hist');
      }
    });
    majApercu(form);
  }

  /** Enregistre les paris et le dit. tableur : l'essai gratuit s'applique
   *  (une sauvegarde JSON de ce site, elle, entre toujours en entier). */
  function enregistrer(obj, tableur, bk) {
    try {
      var n = BK.Store.importData(obj, tableur ? { essai: true, bk: bk } : undefined), refus = (BK.Store.lastImport && BK.Store.lastImport.refuses) || 0;
      BK.UI.toast(n + ' pari' + (n > 1 ? 's importés' : ' importé') + ' ✓' +
        (refus ? ' Essai gratuit\u00a0: abonne-toi pour importer ' + (refus > 1 ? 'les ' + refus + ' autres.' : 'l\'autre.') : ''), refus ? 'warn' : 'ok');
      return true;
    } catch (err) { BK.UI.toast('Import impossible\u00a0: ' + (err.message || 'fichier illisible'), 'err'); return false; }
  }

  /** Fichier choisi : tableur (CSV, .xlsx) → aperçu ; sauvegarde JSON → importée. */
  function ouvrir(fichier) {
    return lire(fichier).then(function (src) {
      if (src.json) { enregistrer(src.json); return; }
      preparer(src);
      BK.UI.modal('Importer tes paris', monter);
    }).catch(function (err) { BK.UI.toast('Import impossible\u00a0: ' + (err.message || 'fichier illisible'), 'err'); });
  }

  BK.Import = {
    ouvrir: ouvrir, lire: lire, decoder: decoder, cleContenu: cleContenu, lireCSV: lireCSV, lireXLSX: lireXLSX, carteDe: carteDe, ajuster: ajuster, entete: entete, convertir: convertir,
    nombre: nombre, cote: cote, date: date, statut: statut, lettres: lettres, sportDe: sportDe, CHAMPS: CHAMPS
  };
})(window.BK = window.BK || {});
