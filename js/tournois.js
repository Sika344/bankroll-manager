/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — tournois de tennis (BK.Tournois)

   D'un nom de tournoi écrit à la main (« Rome », « ATP Barcelone », « Roland
   Garros »), la surface, le niveau et le circuit, pour TOUT LE MONDE : ce sont
   des faits publics du calendrier, pas des données MatchUp. Un pari relié à
   MatchUp a déjà sa surface (sel.mu) : elle passe toujours d'abord, puis ce
   que l'abonné a choisi lui-même (sel.surface, sel.cat).

   Règle : dans le doute, null. Une ville qui a changé de surface, ou dont le
   tournoi hommes et le tournoi femmes diffèrent, ne donne que ce qui est sûr.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U;

  /* Niveaux, dans l'ordre où on les affiche. */
  var CAT = {
    G: 'Grand Chelem', M: 'Masters / WTA 1000', '500': 'ATP / WTA 500', '250': 'ATP / WTA 250',
    F: 'Finales de fin d\'année', E: 'Par équipes', C: 'Challenger / WTA 125', I: 'ITF'
  };
  var CIRCUIT = { ATP: 'ATP', WTA: 'WTA', CH: 'Challenger', ITF: 'ITF' };

  /* Un tournoi : [surface, niveau hommes, niveau femmes, noms…]. '' : pas de
     tournoi de ce circuit (ou niveau pas sûr : '?'). Surface différente chez
     les hommes et les femmes : 'hommes|femmes' ('?' : pas sûre). Les noms sont
     cherchés comme des mots entiers, sans accents ; le premier trouvé gagne.
     Niveaux des calendriers 2026 et 2027 ; la ville, et le nom officiel quand
     il ne la dit pas (« Copa Colsanitas » : Bogota). */
  var T = [
    ['Hard', 'G', 'G', 'australian open', 'open d australie', 'melbourne'],
    ['Clay', 'G', 'G', 'roland garros', 'french open'],
    ['Grass', 'G', 'G', 'wimbledon'],
    ['Hard', 'G', 'G', 'us open', 'u s open', 'flushing'],
    ['HardIn', 'F', '', 'atp finals', 'nitto', 'masters de turin', 'turin', 'torino'],
    ['HardIn', '', 'F', 'wta finals', 'riyad', 'riyadh'],
    ['HardIn', 'F', '', 'next gen', 'nextgen'],
    ['Hard', 'E', 'E', 'united cup'],
    ['HardIn', 'E', '', 'laver cup'],
    ['?', 'E', '', 'davis', 'coupe davis'],
    ['?', '', 'E', 'bjk', 'billie jean king', 'fed cup'],
    // Masters 1000 et WTA 1000
    ['Hard', 'M', 'M', 'indian wells', 'bnp paribas open'],
    ['Hard', 'M', 'M', 'miami'],
    ['Clay', 'M', '', 'monte carlo', 'montecarlo', 'monaco'],
    ['Clay', 'M', 'M', 'madrid'],
    ['Clay', 'M', 'M', 'rome', 'roma', 'italian open', 'internazionali'],
    ['Hard', 'M', 'M', 'toronto', 'montreal', 'canadian open', 'rogers cup', 'national bank open', 'banque nationale', 'canada'],
    ['Hard', 'M', 'M', 'cincinnati', 'western southern'],
    ['Hard', 'M', '', 'shanghai'],
    ['HardIn', 'M', '', 'rolex paris', 'paris masters', 'masters de paris', 'paris bercy', 'bercy', 'masters 1000 de paris', 'masters 1000 paris', 'atp paris'],
    ['Hard', '', 'M', 'wuhan'],
    // Même ville, niveau différent chez les hommes et les femmes
    ['Hard', '500', 'M', 'doha', 'qatar'],
    ['Hard', '500', 'M', 'dubai'],
    ['Hard', '500', 'M', 'pekin', 'beijing', 'china open'],
    // 500
    ['HardIn', '500', '', 'dallas'],
    ['HardIn', '500', '', 'rotterdam', 'abn amro'],
    ['Clay', '500', '', 'rio de janeiro', 'rio open', 'rio'],
    ['Hard', '500', '', 'acapulco', 'abierto mexicano telcel'],
    ['Clay', '500', '', 'barcelone', 'barcelona', 'conde de godo'],
    ['Clay', '500', '', 'munich', 'munchen', 'bmw open'],
    ['Clay', '500', '250', 'hambourg', 'hamburg'],
    ['Grass', '500', '', 'halle', 'terra wortmann'],
    ['Grass', '500', '500', 'queen s', 'queens', 'londres', 'london', 'hsbc championships', 'cinch championships'],
    ['Hard', '500', '500', 'washington', 'citi open', 'dc open', 'mubadala citi'],
    ['Hard', '500', '500', 'tokyo', 'rakuten', 'toray', 'pan pacific'],
    ['HardIn', '500', '', 'vienne', 'vienna', 'wien', 'erste bank'],
    ['HardIn', '500', '', 'bale', 'basel', 'swiss indoors'],
    ['Hard', '', '500', 'abu dhabi', 'abou dhabi'],
    ['Clay', '', '500', 'charleston'],
    ['Clay', '', '500', 'strasbourg'],
    ['Grass', '', '500', 'berlin'],
    ['Grass', '', '500', 'bad homburg', 'bad hombourg'],
    ['Hard', '', '500', 'monterrey', 'abierto gnp'],
    ['Hard', '', '500', 'guadalajara'],
    ['Hard', '', '500', 'ningbo'],
    ['Hard', '', '500', 'merida'],
    ['Hard', '250', '500', 'brisbane'],
    ['Hard', '250', '500', 'adelaide'],
    ['Clay', '', '500', 'porsche tennis', 'porsche grand prix'],
    ['Grass', '250', '', 'boss open'],
    ['Grass|Clay', '250', '500', 'stuttgart'],
    ['?', '', '500', 'singapour', 'singapore'],
    // 250
    ['Hard', '250', '250', 'hong kong'],
    ['Hard', '250', '250', 'auckland', 'asb classic'],
    ['Hard', '', '250', 'hobart'],
    ['HardIn', '250', '', 'montpellier', 'open occitanie', 'open sud de france'],
    ['HardIn', '250', '', 'marseille', 'open 13'],
    ['Clay', '250', '', 'buenos aires', 'argentina open'],
    ['Hard', '250', '', 'delray beach', 'delray'],
    ['Clay', '250', '', 'santiago', 'chile open'],
    ['Clay', '250', '', 'marrakech', 'hassan ii'],
    ['Clay', '250', '', 'houston', 'men s clay court'],
    ['Clay', '250', '', 'bucarest', 'bucharest', 'tiriac'],
    ['Clay', '250', '', 'geneve', 'geneva', 'gonet'],
    ['Grass', '250', '250', 'hertogenbosch', 'rosmalen', 'bois le duc', 'libema'],
    ['Grass', '250', '', 'majorque', 'mallorca'],
    ['Grass', '250', '250', 'eastbourne', 'rothesay international'],
    ['Clay', '250', '', 'bastad', 'nordea'],
    ['Clay', '250', '', 'gstaad', 'swiss open'],
    ['Clay', '250', '', 'kitzbuhel', 'generali open'],
    ['Clay', '250', '', 'umag', 'croatia open'],
    ['Clay', '250', '', 'estoril'],
    ['Hard', '250', '', 'los cabos', 'mifel'],
    ['Hard', '250', '', 'winston salem'],
    ['Hard', '250', '', 'chengdu'],
    ['Hard', '250', '', 'hangzhou'],
    ['HardIn', '250', '', 'almaty', 'astana'],
    ['HardIn', '250', '', 'stockholm', 'nordic open'],
    ['HardIn', '250', '', 'auvergne rhone alpes'],
    ['HardIn', '250', '', 'bruxelles', 'brussels', 'anvers', 'antwerp', 'european open'],
    ['HardIn', '250', '', 'metz', 'moselle'],
    ['HardIn', '250', '', 'hellenic championship'],
    ['HardIn|Hard', '250', '250', 'athenes', 'athens'],
    ['Hard', '', '250', 'austin', 'atx open'],
    ['Clay', '', '250', 'bogota', 'colsanitas'],
    ['HardIn', '', '250', 'cluj', 'transylvania open'],
    ['HardIn', '', '250', 'ostrava open'],
    ['Clay', '', '250', 'rouen'],
    ['Clay', '', '250', 'rabat', 'lalla meryem'],
    ['Grass', '', '250', 'nottingham', 'rothesay open'],
    ['Clay', '', '250', 'iasi'],
    ['Hard', '', '250', 'prague'],
    ['Hard', '', '250', 'cleveland', 'tennis in the land'],
    ['Hard', '', '250', 'memphis classic'],
    ['Hard', '', '250', 'seoul', 'korea open'],
    ['Hard', '', '250', 'sao paulo', 'sp open'],
    ['Hard', '', '250', 'osaka'],
    ['Hard', '', '250', 'guangzhou', 'canton'],
    ['Hard', '', '250', 'chennai'],
    ['Hard', '', '?', 'jiujiang', 'jiangxi open'],
    ['?', '', '500', 'linz'],
    // Même nom, deux villes : Tokyo chez les hommes, Osaka chez les femmes
    ['Hard', '500', '250', 'japan open']
  ].map(function (t) { return { s: t[0], h: t[1], f: t[2], noms: t.slice(3) }; });

  var cache = {};
  /**
   * {surface, cat, circuit} d'un nom de tournoi ; ce qui n'est pas sûr vaut
   * null. circuit : dit par le nom (« WTA Rome ») ou parce que le tournoi n'a
   * que des hommes ou que des femmes.
   */
  function lire(nom) {
    var n = U.normName(nom);
    if (!n) return { surface: null, cat: null, circuit: null };
    if (cache[n]) return cache[n];
    var plein = ' ' + n + ' ', o = { surface: null, cat: null, circuit: null };
    // Circuits secondaires : le niveau est dans le nom, jamais la surface (la même ville peut avoir les deux).
    if (/ (itf|[wm]15|w25|m25|w35|w50|w60|w75|w80|w100|futures?) /.test(plein)) { o.cat = 'I'; o.circuit = 'ITF'; }
    else if (/ challenger /.test(plein)) { o.cat = 'C'; o.circuit = 'CH'; }
    else if (/ (wta ?125k?|125k) /.test(plein) || (/ wta /.test(plein) && / 125 /.test(plein))) { o.cat = 'C'; o.circuit = 'WTA'; }
    else {
      var dit = / (wta|femmes|dames|women s?|feminin) /.test(plein) ? 'WTA' : / (atp|hommes|messieurs|men s?|masculin) /.test(plein) ? 'ATP' : null;
      var t = T.filter(function (x) { return x.noms.some(function (a) { return plein.indexOf(' ' + a + ' ') !== -1; }); })[0];
      if (t) {
        // « WTA Halle » : ce circuit n'y joue pas, on ne devine rien d'autre que ce que dit le nom.
        var c = dit || (t.h && !t.f ? 'ATP' : t.f && !t.h ? 'WTA' : null), s = t.s.split('|');
        var niv = c === 'WTA' ? t.f : c === 'ATP' ? t.h : t.h === t.f ? t.h : '';
        if (!(c === 'WTA' ? t.h && !t.f : c === 'ATP' ? t.f && !t.h : false)) {
          o.cat = CAT[niv] ? niv : null;
          var surf = s.length === 1 ? s[0] : c === 'ATP' ? s[0] : c === 'WTA' ? s[1] : '?';
          o.surface = U.SURFACES[surf] ? surf : null;
        }
        o.circuit = c;
      } else o.circuit = dit;
      // « ATP 250 de Lyon », « Masters 1000 » : le niveau est écrit en toutes lettres.
      if (!o.cat) {
        var m = plein.match(/ (?:atp|wta|masters) (1000|500|250) /);
        if (m) o.cat = m[1] === '1000' ? 'M' : m[1];
        if (/ masters 1000 /.test(plein) && !o.circuit) o.circuit = 'ATP';
      }
    }
    return (cache[n] = o);
  }

  /** Le niveau écrit sur une carte MatchUp ou dans les résultats ; à défaut, le nom du tournoi. */
  function niveau(m, nom, t) {
    var c = { G: 'G', M: 'M', '1000': 'M', '500': '500', '250': '250', C: 'C', '125': 'C', ITF: 'I', BJK: 'E' }[String(m.tier || '')] || { CH: 'C', ITF: 'I' }[m.circuit];
    // Niveau WTA 250 ou 500 : la carte ne les sépare pas, le nom du tournoi oui.
    return c || (m.circuit === 'WTA' ? lire('WTA ' + nom).cat : t.cat) || null;
  }
  /** Fiche d'une ligne de tennis : la photo du match (MatchUp ou résultats), puis ce que l'abonné a choisi, puis le nom du tournoi. */
  function fiche(sel) {
    var mu = sel && sel.mu, ev = sel && sel.ev, t = lire(sel && sel.comp), s;
    if (mu) {
      s = mu.surface === 'Hard' && mu.indoor === true ? 'HardIn' : mu.surface;
      return { surface: U.SURFACES[s] ? s : null, cat: niveau(mu, sel.comp || mu.tournament || '', t), circuit: CIRCUIT[mu.circuit] ? mu.circuit : null };
    }
    if (ev && CIRCUIT[ev.circuit]) {
      // Les résultats disent « dur », pas si c'est en salle : l'abonné ou le nom du tournoi, oui.
      s = U.SURFACES[sel.surface] ? sel.surface : t.surface;
      if (U.SURFACES[ev.surface] && !(ev.surface === 'Hard' && s === 'HardIn')) s = ev.surface;
      return { surface: s || null, cat: niveau(ev, sel.comp || ev.comp || '', t), circuit: ev.circuit };
    }
    return {
      surface: sel && U.SURFACES[sel.surface] ? sel.surface : t.surface,
      cat: sel && CAT[sel.cat] ? sel.cat : t.cat,
      circuit: t.circuit
    };
  }

  var tousNoms = null;
  /** Tous les noms de tournois connus, à plat, les plus longs d'abord (saisie express). */
  function noms() {
    if (!tousNoms) tousNoms = [].concat.apply([], T.map(function (t) { return t.noms; })).sort(function (a, b) { return b.length - a.length; });
    return tousNoms;
  }

  BK.Tournois = { CAT: CAT, CIRCUIT: CIRCUIT, lire: lire, fiche: fiche, noms: noms };
})(window.BK = window.BK || {});
