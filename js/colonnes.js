/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — comprendre un tableau de paris (BK.Colonnes)

   Chaque appli de suivi, chaque tableur a ses mots : « Mise », « Stake »,
   « Risk », « Importe »… Trois indices disent ce qu'est une colonne :
   1. son nom (français, anglais, espagnol, italien, allemand, portugais,
      néerlandais), vérifié sur ce qu'elle contient ;
   2. ce qu'elle contient, quand son nom ne dit rien (dates, statuts, sports,
      bookmakers, « A - B ») ;
   3. le calcul : mise × (cote − 1) = profit, mise × cote = retour. Des
      chiffres qui tombent juste ligne après ligne ne trompent pas.
   Puis la lecture de chaque case : montants (€, unités, %), cotes (décimales,
   fractionnaires, américaines), dates (avec ou sans année, fuseaux,
   horodatages), statuts (mots, lettres, coches).

   Aucun accès au DOM ni au stockage. Lire le fichier : js/tableau.js.
   Faire les paris : js/import.js.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U;

  function L(s) { return s ? s.split('|') : []; }
  /** Un nom de colonne ou une valeur, à plat : minuscules, sans accents ni ponctuation. */
  function cle(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/ß/g, 'ss').replace(/[^a-z0-9&]+/g, ' ').trim();
  }
  function plein(v) { return v != null && String(v).trim() !== ''; }

  /* ── Champs du site et noms de colonnes reconnus ──────────────────────── */
  // [clé, libellé, noms de colonnes (à plat), noms vagues : seulement faute de mieux]
  var CHAMPS = [
    ['date', 'Date', L('date|jour|date du pari|date pari|date de prise|pris le|joue le|date de creation|cree le|bet date|bet date time|date placed|placed|placed at|placed on|placed date|time placed|date heure|date et heure|datetime|date time|day|timestamp|created at|created|fecha|fecha de apuesta|fecha y hora|data|data ora|data scommessa|data aposta|data e hora|datum|wettdatum|datum uhrzeit'), L('time|heure|quand|when|moment|periode')],
    ['fin', 'Date du match (si autre)', L('date match|date du match|date evenement|date de l evenement|event date|event time|match date|game date|start time|starts at|kick off|kickoff|commence time|date de reglement|regle le|date de fin|date resultat|settled at|settled on|settled date|time settled|date settled|settlement date|graded at|closed at|fecha del partido|fecha evento|data partita|data evento|spieldatum|data do jogo')],
    ['event', 'Événement', L('evenement|evenements|event|events|match|matchs|matches|rencontre|rencontres|affiche|fixture|fixtures|game|games|teams|equipes|matchup|match up|event name|match name|evento|eventos|partido|partidos|partita|partite|incontro|avvenimento|spiel|spiele|begegnung|ereignis|paarung|wedstrijd|jogo|jogos|partida'),
      L('label|titre|title|intitule|libelle|description|bet info|bet details|bet description|event description|details|detail|name|nom|nom du pari|bet name|legs|quoi|what|objet|texte|text|contenu|descripcion|descrizione|beschreibung|omschrijving|descricao')],
    ['pick', 'Sélection', L('selection|selections|choix|pari|paris|prono|pronos|pronostic|pronostics|pick|picks|bet|bets|tip|tips|mise sur|pari joue|pari pris|bet on|prediction|predictions|seleccion|pronostico|pronosticos|apuesta|apuestas|selezione|scelta|giocata|scommessa|tipp|auswahl|wette|keuze|selectie|voorspelling|selecao|palpite|aposta|apostas'), L('label|libelle|intitule|side|outcome name')],
    ['market', 'Marché', L('marche|marches|market|markets|type de pari|type pari|types de pari|types de paris|bet type|market type|market name|categorie de pari|type de marche|type de prono|nature du pari|mercado|tipo de apuesta|mercato|tipo scommessa|markt|wettart|wettmarkt|tipo de aposta|soort weddenschap'), L('wager type')],
    ['odds', 'Cote', L('cote|cotes|odds|odd|cote prise|cote totale|total odds|price|cote jouee|cote du pari|cote decimale|decimal odds|odds decimal|odds taken|taken odds|bet odds|odds eu|coefficient|coeff|coef|cuota|cuotas|cuota total|quota|quote|quoten|gesamtquote|quotering|cotacao'), L('american odds|odds american|odds us|cote americaine|c')],
    ['stake', 'Mise', L('mise|mises|stake|stakes|montant mise|montant de la mise|montant du pari|mise eur|mise euros|mise en euros|mise totale|total stake|wager|wagered|amount wagered|amount staked|amount bet|bet amount|bet size|stake amount|risk|risked|amount risked|risk amount|stake eur|importe apostado|cantidad apostada|apostado|puntata|importo giocato|importo scommesso|einsatz|einsatze|inzet|valor apostado|valor da aposta'),
      L('montant|amount|somme|unites|unite|units|unit|u|mise u|mise unites|mise en unites|stake u|stake units|units risked|units staked|units wagered|unites misees|unites jouees|nb unites|nombre d unites|unidades|unita|einheiten|eenheden|importe|cantidad|monto|importo|betrag|bedrag|aposta|valor|pourcentage|mise pct')],
    ['status', 'Statut', L('statut|statuts|resultat|resultats|result|results|issue|etat|outcome|status|state|w l|gagne perdu|verdict|resultat du pari|issue du pari|bet result|bet status|bet outcome|bet state|win loss|win lose|won lost|v d|g p|g p r|w l p|estado|resultado|esito|stato|risultato|ergebnis|uitslag|resultaat|grade|graded|settlement'),
      L('gagne|gagnee|gagnant|pari gagne|pari gagnant|won|win|winner|valide|passe|reussi|ok|ganada|acierto|vinta|gewonnen|ganhou|bilan|perdu|lost|res')],
    ['profit', 'Profit', L('profit|profits|benefice|benefices|benef|benefs|net|p l|p&l|pl|pnl|gain net|gains nets|resultat net|net profit|profit net|net result|net amount|net return|profit perte|profits pertes|profit loss|profit eur|plus value|gain perte|gains pertes|gain ou perte|gains et pertes|perte gain|gain loss|beneficio|beneficios|beneficio neto|ganancia|ganancias|ganancia neta|utile|profitto|guadagno|gewinn verlust|nettogewinn|reingewinn|winst verlies|nettowinst|lucro|lucros|lucro prejuizo'),
      L('bilan|resultat eur|resultat en euros|resultat u|resultat en unites|resultat financier|profit u|profit units|units won|units profit|unites gagnees|gain u|gain unites|amount|montant|variation|difference|diff')],
    ['payout', 'Gain (retour)', L('gain|gains|retour|retours|return|returns|payout|payouts|gain brut|gains bruts|montant gagne|rapport|paiement|winnings|total return|total returned|total payout|amount won|won amount|win amount|paid|paid out|amount paid|retour brut|gain total|gains totaux|montant recu|retorno|retorno total|cobro|cobrado|vincita|vincite|ritorno|incasso|auszahlung|gewinn|uitbetaling|winst|premio'), L('gagne|gagnes|won|win')],
    ['perte', 'Perte (dans sa propre colonne)', L('perte|pertes|montant perdu|mise perdue|loss|losses|amount lost|lost amount|perdida|perdidas|perdita|perdite|verlust|verluste|verlies|perda|perdas'), L('perdu|perdus|lost')],
    ['possible', 'Gain possible (si gagné)', L('gain potentiel|gains potentiels|gain possible|gains possibles|gain max|gain maximum|gain si gagne|retour potentiel|benefice potentiel|profit potentiel|potential payout|potential return|potential returns|potential win|potential winnings|potential profit|possible payout|possible win|possible winnings|possible return|to win|to return|to win amount|max payout|max win|maximum win|est returns|estimated returns|ganancia potencial|retorno potencial|vincita potenziale|moglicher gewinn|mogelijke winst')],
    ['sport', 'Sport', L('sport|sports|discipline|disciplines|sport name|deporte|deportes|sportart|esporte|esportes')],
    ['comp', 'Compétition', L('competition|competitions|compet|championnat|championnats|ligue|ligues|league|leagues|league name|tournoi|tournois|tournament|tournaments|competition league|division|coupe|epreuve|competicion|campeonato|torneo|liga|campionato|competizione|wettbewerb|turnier|competitie|toernooi|competicao|torneio')],
    ['home', 'Équipe 1 / domicile', L('domicile|equipe 1|equipe a|equipe domicile|equipe dom|home|home team|team 1|team a|joueur 1|joueur a|player 1|player a|participant 1|local|equipo local|casa|squadra casa|heim|heimteam|thuis|thuisploeg|mandante'), L('equipe|joueur|team|player|equipo|jugador|squadra|giocatore')],
    ['away', 'Équipe 2 / extérieur', L('exterieur|equipe 2|equipe b|equipe exterieur|equipe ext|away|away team|team 2|team b|joueur 2|joueur b|player 2|player b|participant 2|visiteur|visitante|equipo visitante|fora|trasferta|ospite|squadra ospite|auswarts|gast|uit|uitploeg|adversaire|opponent|rival')],
    ['book', 'Bookmaker', L('bookmaker|bookmakers|book|books|bookie|bookies|operateur|operateurs|site|sites|sportsbook|sportsbooks|sports book|site de paris|casa de apuestas|casa de apostas|buchmacher|wettanbieter|aanbieder|plateforme|platform')],
    ['closing', 'Cote de clôture', L('cote de cloture|cloture|cote cloture|cote finale|closing|closing odds|closing line|closing price|clv odds|cuota de cierre|quota di chiusura|schlussquote|odd de fecho')],
    ['cash', 'Montant du cash-out', L('cash out|cashout|montant cash out|cash out amount|cashout amount|montant du cash out|cash out value|cashout value')],
    ['live', 'Live', L('live|en direct|in play|inplay|direct|is live|live bet|en vivo|ao vivo')],
    ['freebet', 'Freebet', L('freebet|freebets|free bet|free bets|pari gratuit|bonus|is freebet|is free bet|bonus bet|apuesta gratis|gratiswette')],
    ['boost', 'Cote boostée', L('boost|boosts|cote boostee|boosted|boostee|is boosted|odds boost|super cote')],
    ['tipster', 'Tipster', L('tipster|tipsters|pronostiqueur|conseil|source du prono|capper|handicapper'), L('source')],
    ['notes', 'Notes', L('notes|note|commentaire|commentaires|comment|comments|remarque|remarques|analyse|observation|observations|info|infos|notas|comentario|comentarios|commento|bemerkung|notiz|opmerking')],
    ['ticket', 'N° de ticket', L('id|ticket|n ticket|no ticket|n de ticket|numero|numero de ticket|ref|reference|bet id|id pari|id du pari|ticket id|betslip|betslip id|slip id|wager id|coupon|bet slip id'), L('n|no|num')],
    ['type', 'Simple / combiné', L('type|simple combine|type de ticket|formule|ticket type|simple ou combine|bet kind|bet structure|slip type|tipo|typ'), L('bet type|type de pari|type pari|wager type')],
    ['tags', 'Stratégies', L('strategies|strategie|strategy|tags|tag|etiquette|etiquettes|labels|categorie|categories|category|methode|estrategia|strategia'), L('label')],
    ['cashback', 'Cashback', L('cashback|cash back|montant cashback|montant rembourse')],
    ['conf', 'Confiance', L('confiance|confidence|niveau de confiance|indice de confiance|etoiles|stars|rating')],
    ['proba', 'Ta proba (%)', L('ma proba|proba|probabilite|ma probabilite|probability|proba estimee|probabilite estimee|estimated probability|true probability|win probability')],
    ['solde', 'Bankroll après le pari', L('bankroll|solde|capital|balance|bankroll apres|solde apres|nouvelle bankroll|bankroll actuelle|bankroll finale|running balance|account balance|saldo|banca')]
  ];
  var LIB = {}, RANG = {};
  CHAMPS.forEach(function (c, i) { LIB[c[0]] = c[1]; RANG[c[0]] = i; });

  /* ── Nombres et cotes ─────────────────────────────────────────────────── */
  function nombre(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v == null ? '' : v).trim();
    if (!s || s === '-' || s === '—') return null;
    var neg = /^\(.*\)$/.test(s) || /^(?:[€$£]\s*)?[-−–]/.test(s);
    s = s.replace(/[()\s\u00a0\u202f€$£%'’+]|eur(?:os?)?\b|usd\b|gbp\b|chf\b|cad\b|usdt\b|kr\b|zł|unit[ée]?s?$|u$/gi, '').replace(/^[−–-]/, '');
    var pt = s.lastIndexOf('.'), vg = s.lastIndexOf(',');
    if (pt !== -1 && vg !== -1) s = pt > vg ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    else if ((s.match(/,/g) || []).length > 1) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
    if (!/^\d*\.?\d+$/.test(s) && !/^\d+\.$/.test(s)) return null;
    var n = parseFloat(s);
    return neg ? -n : n;
  }
  /** Une somme d'argent dans une case qui dit autre chose : « 10 € (2u) » → 10. */
  function montant(v) {
    var n = nombre(v);
    if (n != null || typeof v === 'number') return n;
    var s = String(v == null ? '' : v), m = /([-−–+]?\s*\d[\d\s.,\u00a0\u202f]*)\s*(?:€|eur|\$|£)/i.exec(s) || /(?:€|\$|£)\s*([-−–+]?\s*\d[\d\s.,]*)/.exec(s) || /^\D{0,3}?([-−–+]?\d[\d.,]*)\s*(?:u\b|unit)/i.exec(s);
    return m ? nombre(m[1].replace(/[.,\s]+$/, '')) : null;
  }
  /** Cote décimale, fractionnaire (« 5/2 », « evens ») ou américaine (« +150 »). us : toute la colonne est en américain (« 150 »). */
  function cote(v, us) {
    var s = typeof v === 'number' ? String(v) : String(v == null ? '' : v).trim().replace(/^@/, '').replace(/\s/g, ''), m;
    if (!s) return null;
    if ((m = (us ? /^([+-−–]?)(\d{3,})(?:[.,]0+)?$/ : /^([+-−–])(\d{3,})(?:[.,]0+)?$/).exec(s))) { var a = +m[2]; return +(/[-−–]/.test(m[1]) ? 1 + 100 / a : 1 + a / 100).toFixed(3); }
    if (typeof v === 'number') return v > 1 && v < 1000 ? v : null;
    if (/^(evs?|evens|egalite)$/i.test(s)) return 2;
    if ((m = /^(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)$/.exec(s))) { var q = nombre(m[2]); return q ? +(1 + nombre(m[1]) / q).toFixed(3) : null; }
    var n = nombre(s);
    return n != null && n > 1 && n < 1000 ? n : null;
  }
  /** Des cotes américaines écrites comme des nombres (150, −110) : aucune ne se lit en décimal. */
  function americaines(valeurs) {
    var n = 0, us = 0, neg = 0;
    valeurs.forEach(function (v) { var x = nombre(v); if (x == null || x === 0) return; n++; if (Math.abs(x) >= 100 && x % 1 === 0) us++; if (x <= -100) neg++; });
    return us > 0 && us >= n * 0.9 && (neg > 0 || n >= 5);
  }

  /* ── Dates ────────────────────────────────────────────────────────────── */
  var MOIS = {};
  [L('jan|janv|janvier|january|enero|ene|gennaio|gen|januar|janeiro|januari'), L('fev|fevr|fevrier|feb|february|febrero|febbraio|februar|fevereiro|februari'), L('mar|mars|march|marzo|marz|maerz|marco|maart|mrt'),
    L('avr|avril|apr|april|abril|abr|aprile'), L('mai|may|mayo|maggio|mag|maio|mei'), L('juin|jun|june|junio|giugno|giu|juni|junho'), L('juil|juillet|jul|july|julio|luglio|lug|juli|julho'),
    L('aou|aout|aug|august|agosto|ago|augustus'), L('sep|sept|septembre|september|septiembre|settembre|set|setembro'), L('oct|octobre|october|octubre|ottobre|ott|oktober|okt|outubro|out'),
    L('nov|novembre|november|noviembre|novembro'), L('dec|decembre|december|diciembre|dic|dicembre|dezember|dez|dezembro')].forEach(function (l, i) { l.forEach(function (x) { MOIS[x] = i + 1; }); });
  var DECALAGE = { gmt: 0, utc: 0, z: 0, est: -5, edt: -4, cst: -6, cdt: -5, mst: -7, mdt: -6, pst: -8, pdt: -7, cet: 1, cest: 2, bst: 1 };
  function jma(a, m, j) {
    if (a < 100) a += 2000;
    if (a < 2000 || a > 2100 || m < 1 || m > 12 || j < 1 || j > 31) return null;
    var dt = new Date(Date.UTC(a, m - 1, j));
    return dt.getUTCMonth() === m - 1 ? dt.toISOString().slice(0, 10) : null;
  }
  function deux(n) { return (n < 10 ? '0' : '') + n; }
  /**
   * Date lue → {jour: 'AAAA-MM-JJ', heure: 'HH:MM' ou null}, ou null. ordre :
   * 'jm' (21/12, défaut) ou 'mj' (12/21). Un fuseau écrit (« Z », « GMT »,
   * « +02:00 ») donne le jour et l'heure de Paris. Sans année : {jm: [mois, jour]},
   * ou la date si an est donné.
   */
  function quand(v, ordre, an) {
    var x;
    if (typeof v === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(v)) v = +v;
    if (typeof v === 'number') {
      if (v > 20000 && v < 80000) { x = BK.Tableau.serie(v); return { jour: x.slice(0, 10), heure: x.slice(11) || null }; }
      if (v >= 1e9 && v < 4.2e9) return U.paris(v * 1000);
      if (v >= 1e12 && v < 4.2e12) return U.paris(v);
      x = String(v);
      if (/^20\d{6}$/.test(x) && (x = jma(+x.slice(0, 4), +x.slice(4, 6), +x.slice(6)))) return { jour: x, heure: null };
      return null;
    }
    var s = String(v == null ? '' : v).replace(/[\s\u00a0\u202f]+/g, ' ').trim(), jour = null, jm = null, m, c;
    if (!s) return null;
    if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s))) jour = jma(+m[1], +m[2], +m[3]);
    else if ((m = /^(?:[a-zà-ÿ]+\.?,? )?(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?!\d)/i.exec(s))) jour = ordre === 'mj' ? jma(+m[3], +m[1], +m[2]) : jma(+m[3], +m[2], +m[1]);
    else if ((m = /^(?:[a-zà-ÿ]+\.?,? )?(\d{1,2})[-/.](\d{1,2})(?![\d.,/-])/i.exec(s))) jm = ordre === 'mj' ? [+m[1], +m[2]] : [+m[2], +m[1]];
    else {
      c = cle(s);
      if ((m = /^(?:[a-z]+ )?(\d{1,2})(?:er|st|nd|rd|th)? (?:de )?([a-z]+) (?:de )?(\d{4}|\d{2}(?! \d{2}\b))/.exec(c)) && MOIS[m[2]]) jour = jma(+m[3], MOIS[m[2]], +m[1]);
      else if ((m = /^(?:[a-z]+ )?([a-z]+) (\d{1,2})(?:st|nd|rd|th)? (\d{4})/.exec(c)) && MOIS[m[1]]) jour = jma(+m[3], MOIS[m[1]], +m[2]);
      else if ((m = /^(?:[a-z]+ )?(\d{1,2})(?:er)? ([a-z]+)\b/.exec(c)) && MOIS[m[2]]) jm = [MOIS[m[2]], +m[1]];
      else if ((m = /^(?:[a-z]+ )?([a-z]+) (\d{1,2})\b/.exec(c)) && MOIS[m[1]]) jm = [MOIS[m[1]], +m[2]];
      else return null;
    }
    if (jm) { if (!jma(2024, jm[0], jm[1])) return null; if (!an) return { jm: jm }; jour = jma(an, jm[0], jm[1]); }
    if (!jour) return null;
    var h = /(?:^|[ T,à@-])(\d{1,2})[:hH](\d{2})(?::?\d{2}(?:[.,]\d+)?)?\s*([ap])?\.?m?\.?/i.exec(s.slice(4)), heure = null;
    if (h && +h[1] < 24 && +h[2] < 60) {
      var hh = +h[1];
      if (h[3]) hh = hh % 12 + (/p/i.test(h[3]) ? 12 : 0);
      heure = deux(hh) + ':' + h[2];
      var z = /(?:\b(gmt|utc|est|edt|cst|cdt|mst|mdt|pst|pdt|cet|cest|bst)|\d(z)|\d ?([+-]\d{2}):?(\d{2}))\s*(?:\([^)]*\))?$/i.exec(s);
      if (z) {
        var dec = z[3] ? +z[3] + (+z[3] < 0 ? -1 : 1) * +z[4] / 60 : DECALAGE[(z[1] || z[2]).toLowerCase()];
        return U.paris(Date.parse(jour + 'T' + heure + ':00Z') - dec * 3600e3);
      }
    }
    return { jour: jour, heure: heure };
  }
  function date(v, ordre) { var q = quand(v, ordre); return q && q.jour || null; }
  /** Une case qui dit un jour (pour js/tableau.js : une liste d'une case par ligne). */
  function estDate(v) { return /[/.:\-a-zà-ÿ]/i.test(String(v)) && !/^[\d.,]+$/.test(String(v)) && !/^\d{1,2}[-/]\d{1,2}$/.test(String(v).trim()) && !!quand(v); }
  /** Ce que les dates « 21/12 » d'une colonne disent de leur ordre : {jm, mj}
   *  (un nombre > 12 vu en 1re / 2e place), {dm} : au moins une date de cette
   *  forme. Sans jm ni mj, l'ordre est une supposition. */
  function ordreVu(valeurs) {
    var o = { jm: false, mj: false, dm: false };
    valeurs.forEach(function (v) {
      var m = /^(?:[a-zà-ÿ]+\.?,? )?(\d{1,2})[-/.](\d{1,2})(?:[-/.]\d{2,4})?(?![\d.,/-])/i.exec(String(v == null ? '' : v).trim());
      if (!m) return;
      o.dm = true;
      if (+m[1] > 12) o.jm = true;
      if (+m[2] > 12) o.mj = true;
    });
    return o;
  }
  /** Un premier nombre > 12 → jour d'abord ; un second > 12 → mois d'abord. Rien ne le dit : jour d'abord
   *  (fichiers français), sauf si cela met des paris déjà notés dans plus d'un mois. */
  function ordreDates(valeurs) {
    var o = ordreVu(valeurs), limite = U.addDays(U.today(), 30);
    if (o.jm !== o.mj) return o.mj ? 'mj' : 'jm';
    function loin(ordre) { return valeurs.filter(function (v) { var q = quand(v, ordre); return !!q && q.jour > limite; }).length; }
    return o.dm && !o.jm && loin('mj') < loin('jm') ? 'mj' : 'jm';
  }
  /** Dates sans année ([mois, jour], ou null) : la plus récente est la dernière
   *  possible, les autres remontent le temps dans l'ordre du fichier. an :
   *  l'année de la plus récente, si on la connaît. → les années. */
  function annees(liste, an) {
    var pos = [], sens = 0, auj = U.today(), out = liste.map(function () { return null; });
    liste.forEach(function (x, i) { if (x) pos.push(i); });
    if (!pos.length) return out;
    function j(i) { return liste[i][0] * 31 + liste[i][1]; }
    for (var k = 1; k < pos.length; k++) { var d = j(pos[k]) - j(pos[k - 1]); if (d) sens += (d > 0) === (Math.abs(d) < 190) ? 1 : -1; }
    if (sens >= 0) pos.reverse();   // du plus récent au plus ancien
    var a = an || (deux(liste[pos[0]][0]) + '-' + deux(liste[pos[0]][1]) <= auj.slice(5) ? +auj.slice(0, 4) : +auj.slice(0, 4) - 1), avant = j(pos[0]);
    pos.forEach(function (i) { if (j(i) - avant > 190) a--; else if (avant - j(i) > 190) a++; avant = j(i); out[i] = a; });
    return out;
  }

  /* ── Oui / non, statuts ───────────────────────────────────────────────── */
  var OUI = L('oui|o|yes|y|true|vrai|1|x|si|ja|sim'), NON = L('non|n|no|false|faux|0|nein|nee|nao');
  function oui(v) { return OUI.indexOf(cle(v)) !== -1 || /^(?:[✓✔✅☑]|live|freebet|free bet|boost|boosted|en direct|in play)/i.test(String(v == null ? '' : v).trim()); }

  var STATUTS = {
    won: 'gagne|gagnee|gagnes|gagnant|won|win|wins|winner|winning|ok|victoire|valide|validee|reussi|reussie|passe|passee|bon|correct|green|ganada|ganado|ganadora|acertada|acierto|vinta|vinto|vincente|vincita|gewonnen|ganha|ganho|ganhou',
    lost: 'perdu|perdue|perdus|perdant|lost|lose|loss|loser|losing|ko|nok|not ok|defaite|perte|rate|ratee|echec|echoue|incorrect|red|perdida|perdido|perdedora|fallada|fallo|persa|perso|perdente|verloren|perdeu',
    void: 'rembourse|remboursee|rembourses|remb|remboursement|annule|annulee|annul|annulation|void|voided|push|pushed|refund|refunded|cancelled|canceled|cancel|nul|nulle|rembourse nul|nul rembourse|no action|draw|tie|neutre|abandonne|reporte|postponed|abandoned|returned|stake returned|mise rendue|anulada|anulado|nula|nulo|devuelta|reembolsada|rimborsata|rimborsato|annullata|annullato|storniert|erstattet|ungultig|devolvida|reembolsado|terugbetaald|geannuleerd',
    halfwon: 'demi gagne|demi gagnee|1 2 gagne|1 2 gagnee|1 2 won|1 2 win|half won|half win|won half|win half|halfwon|halfwin|half winner|half green|mi gagne|moitie gagne|semi gagne|partiellement gagne|hw|wh|w 1 2|gagne 1 2|media ganada|medio ganada|mezza vinta|halb gewonnen',
    halflost: 'demi perdu|demi perdue|1 2 perdu|1 2 perdue|1 2 lost|1 2 loss|half lost|half loss|lost half|lose half|loss half|halflost|halfloss|half loser|half red|mi perdu|moitie perdu|semi perdu|partiellement perdu|hl|lh|l 1 2|perdu 1 2|media perdida|medio perdida|mezza persa|halb verloren',
    pending: 'en cours|en attente|attente|pending|open|opened|ouvert|ouverte|a venir|non joue|pas joue|a jouer|non regle|live|running|unsettled|not settled|in progress|in play|active|placed|upcoming|scheduled|waiting|pendiente|en juego|abierta|in corso|in attesa|aperta|offen|laufend|pendente|em aberto|em jogo|openstaand|lopend',
    cashout: 'cash out|cashout|cashed out|encaisse|encaissee|vendu|vendue|cash|partial cash out|early cash out'
  };
  var STAT = {};
  Object.keys(STATUTS).forEach(function (k) { L(STATUTS[k]).forEach(function (x) { STAT[x] = k; }); });
  var MOTS_STAT = Object.keys(STAT).filter(function (x) { return x.length > 3; }).sort(function (a, b) { return b.length - a.length; });
  var SIGNES = [['won', '✅ ✔ ✓ ☑ 🟢 🟩 💚 👍 🏆 🎉'], ['lost', '❌ ✖ ✗ ✘ 🔴 🟥 👎 💔 ❎'], ['void', '♻ 🔄 🔁 ↩ ⚪ ⬜ 🤝 ➖'], ['pending', '⏳ ⌛ 🕒 ⏱ 🟡 🟠 ❓ ⏰ 🔜'], ['cashout', '💵 💰']];
  function signe(s) {
    for (var i = 0; i < SIGNES.length; i++) if (SIGNES[i][1].split(' ').some(function (x) { return s.indexOf(x) !== -1; })) return SIGNES[i][0];
    return { '+': 'won', '-': 'lost', '−': 'lost', '=': 'void' }[s.trim()] || null;
  }
  /** Lettres seules (« G / P / R », « W / L / P », « V / D ») : l'alphabet de
   *  la colonne dit de quelle langue il s'agit. */
  function lettres(valeurs) {
    var vu = {};
    valeurs.forEach(function (v) { var c = cle(v); if (c.length === 1) vu[c] = (vu[c] || 0) + 1; });
    if (vu.w || vu.l) return { w: 'won', l: 'lost', p: 'void', v: 'void', d: 'void', r: 'void', c: 'void', n: 'void', h: 'halfwon' };
    if (vu.g && vu.v && !vu.p) return { g: 'won', v: 'lost', u: 'void', r: 'void' };          // gewonnen / verloren
    if (vu.g && vu.r && !vu.p && !vu.d) return vu.r > (vu.g + vu.r) * 0.15 ? { g: 'won', r: 'lost', v: 'void' } : { g: 'won', r: 'void', n: 'void', a: 'void', e: 'pending' };   // green / red
    if (vu.g) return { g: 'won', p: 'lost', r: 'void', n: 'void', a: 'void', v: 'void', e: 'pending' };
    if (vu.v && vu.d) return { v: 'won', d: 'lost', n: 'void', r: 'void' };
    if (vu.v && vu.p) return { v: 'won', p: 'lost', n: 'void', r: 'void' };                    // vinta / persa
    return { g: 'won', w: 'won', p: 'lost', l: 'lost', r: 'void', v: 'void', n: 'void' };
  }
  function statut(v, alpha) {
    var s = String(v == null ? '' : v), c = cle(s.replace(/½/g, ' 1/2 ')).replace(/^(?:settled|bet|pari|resultat|result|status|statut) (?=.)/, '');
    if (!c) return signe(s);
    if (STAT[c]) return STAT[c];
    if (c.length === 1) return alpha && alpha[c] || signe(s);
    for (var i = 0; i < MOTS_STAT.length; i++) if (c.indexOf(MOTS_STAT[i]) === 0 && (MOTS_STAT[i].length > 4 || c.charAt(MOTS_STAT[i].length) === ' ')) return STAT[MOTS_STAT[i]];
    return signe(s);
  }
  /** Comment lire la colonne des statuts : ses mots, ses lettres, ou « Gagné ? » oui / non. */
  function lecteurStatut(valeurs, titre) {
    var alpha = lettres(valeurs), t = cle(titre), n = 0, bool = 0;
    valeurs.forEach(function (v) { var c = cle(v); if (!c) return; n++; if (OUI.indexOf(c) !== -1 || NON.indexOf(c) !== -1) bool++; });
    var perdu = /\b(?:perdue?s?|lost|loss|lose)\b/.test(t) && !/\b(?:gagn|won|win)/.test(t);
    if (n && bool >= n * 0.8 && (perdu || /\b(?:gagn|won\b|win|valide|passe|reussi|ok\b|ganad|vint|gewon|ganhou)/.test(t) || valeurs.some(function (v) { return NON.indexOf(cle(v)) !== -1 && cle(v) !== 'n'; }))) {
      return function (v) { var c = cle(v); return OUI.indexOf(c) !== -1 ? perdu ? 'lost' : 'won' : NON.indexOf(c) !== -1 ? perdu ? 'won' : 'lost' : statut(v, alpha); };
    }
    return function (v) { return statut(v, alpha); };
  }

  /* ── Sport, bookmaker, simple ou combiné ──────────────────────────────── */
  var SPORTS = {};
  [['Football', 'foot|soccer|futbol|futebol|calcio|fussball|voetbal|epl|mls|laliga|ucl|uel'], ['Football US', 'football americain|american football|nfl|ncaaf|cfb|college football'], ['Basketball', 'basket|basket ball|nba|wnba|ncaab|cbb|college basketball|euroleague|baloncesto|pallacanestro|basquete|basketbal'],
    ['Hockey', 'ice hockey|hockey sur glace|nhl|eishockey'], ['Rugby', 'rugby union|rugby a xv|rugby league|rugby a xiii|rugby 7'], ['MMA', 'ufc|arts martiaux mixtes|mixed martial arts'], ['eSport', 'esport|esports|e sport|e sports|cs2|cs go|csgo|counter strike|lol|league of legends|valorant|dota 2|dota'],
    ['F1', 'formula 1|formule 1|formel 1|motorsport'], ['Tennis de table', 'table tennis|ping pong|tenis de mesa|tischtennis'], ['Fléchettes', 'darts|flechettes'], ['Volleyball', 'volley|volley ball|voleibol|pallavolo'], ['Baseball', 'mlb|beisbol'], ['Handball', 'hand|balonmano|pallamano|andebol'],
    ['Cyclisme', 'velo|cycling|ciclismo'], ['Boxe', 'boxing|boxeo|boxen|pugilato'], ['Tennis', 'atp|wta|itf|tenis']].forEach(function (x) { L(x[1]).forEach(function (y) { SPORTS[y] = x[0]; }); });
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
    if (SPORTS[c]) return SPORTS[c];
    if (/\b(atp|wta|itf|challenger|open|grand chelem|roland|wimbledon|us open)\b/.test(c)) return 'Tennis';
    if (/\b(nba|wnba|euroleague|euroligue|betclic elite|pro a)\b/.test(c)) return 'Basketball';
    if (/\b(top 14|pro d2|champions cup|six nations|6 nations|super rugby)\b/.test(c)) return 'Rugby';
    if (/\b(nhl|khl)\b/.test(c)) return 'Hockey';
    if (/\b(nfl|ncaaf|super bowl)\b/.test(c)) return 'Football US';
    if (/\b(ufc|bellator|pfl)\b/.test(c)) return 'MMA';
    if (/\b(ligue 1|ligue 2|premier league|epl|championship|liga|laliga|serie a|serie b|bundesliga|champions league|ligue des champions|europa|conference league|eredivisie|coupe de france|fa cup|mls)\b/.test(c)) return 'Football';
    return null;
  }
  /** Le nom du sport tel que le site l'écrit : « foot », « ⚽ Soccer », « NBA »… */
  function sportNomme(v) {
    var s = String(v == null ? '' : v).trim(), c = cle(s);
    if (!c) return BK.Sports.LIST.filter(function (x) { return x !== 'Autre' && s && s.indexOf(BK.Sports.icon(x).charAt(0) === '🏎' ? '🏎' : BK.Sports.icon(x)) !== -1; })[0] || null;
    return BK.Sports.canon(s) || SPORTS[c] || BK.Sports.canon(c) || null;
  }
  function sportDe(v, comp) {
    var sp = sportNomme(v), c = cle(v);
    if (sp === BK.Sports.MULTI) { sp = null; c = ''; }   // « Multi-sports » : le sport de chaque ligne vient de sa compétition
    return sp || sportDeComp(comp) || (c && !/^(?:autres?|other|multi|mixed|mix|various|divers)$/.test(c) ? String(v).trim().slice(0, 40) : null);
  }
  function cleBook(v) { return cle(v).replace(/^www /, '').replace(/ (?:fr|com|es|it|de|be|eu|bet|sport|sports|en ligne|france|net)$/g, '').replace(/ /g, ''); }
  /** « winamax.fr », « WINAMAX » → « Winamax » : le nom du site quand on le connaît. */
  function bookDe(v, connus) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 40), k = cleBook(s);
    if (!k) return '';
    for (var i = 0; i < connus.length; i++) if (cleBook(connus[i]) === k) return connus[i];
    if (/^(?:fdj|parionssport(?:fdj|enligne|pointdevente)?|parionsweb)$/.test(k)) return 'ParionsSport';
    return s;
  }
  var SIMPLE = L('simple|simples|single|singles|straight|seul|s|sencilla|singola|einzel|einzelwette|enkel|enkele');
  function typeDe(v) {
    var c = cle(v);
    if (!c) return null;
    if (SIMPLE.indexOf(c) !== -1 || /^(?:simple|single|straight)\b/.test(c)) return 'simple';
    if (/^(?:combi|combo|multiple|multi\b|multipla|accumulator|acca|parlay|double|triple|treble|kombi|same game|sgp|teaser|bet ?builder|[cm]$)/.test(c)) return 'combine';
    if (/^(?:systeme|system|sistema)/.test(c)) return 'systeme';
    return null;
  }

  /* ── Ce que contient une colonne ──────────────────────────────────────── */
  var CAMPS = /\S\s+(?:-|–|—|vs?\.?|@|contre)\s+\S/i;
  function echantillon(donnees, max) {
    var pas = Math.max(1, Math.ceil(donnees.length / max)), out = [];
    for (var i = 0; i < donnees.length; i += pas) out.push(donnees[i]);
    return out;
  }
  /** Une case cochée ou non (« x », « ✔ », 1, 0, oui…). */
  function croix(v) { return oui(v) || NON.indexOf(cle(v)) !== -1; }
  /** Une colonne de croix, pas de montants. */
  function cochee(valeurs) {
    var l = valeurs.filter(plein), n = l.filter(croix).length;
    return n > 0 && n >= l.length * 0.8 && l.every(function (v) { return croix(v) || montant(v) == null; });
  }
  /** Parts (0 à 1) des cases remplies qui sont une date, un nombre, un statut… */
  function profil(donnees, j) {
    var p = { n: 0, date: 0, sansAn: 0, num: 0, neg: 0, cote: 0, dec: 0, stat: 0, type: 0, bool: 0, croix: 0, sport: 0, book: 0, match: 0, varie: 0, long: 0 }, vus = {}, d = 0;
    var ech = echantillon(donnees, 250), livres = {};
    U.BOOKS.forEach(function (b) { livres[cleBook(b)] = 1; });
    var alpha = lettres(ech.map(function (l) { return l[j]; }));
    ech.forEach(function (l) {
      var v = l[j], c, n, q;
      if (!plein(v)) return;
      p.n++; c = cle(v);
      if (!vus['_' + c]) { vus['_' + c] = 1; d++; }
      n = montant(v); q = n != null && String(v).trim().length < 8 && typeof v !== 'string' ? null : quand(v) || quand(v, 'mj');
      if (q) { if (q.jour) p.date++; else p.sansAn++; }
      if (n != null) { p.num++; if (n < 0) p.neg++; if (n % 1) p.dec++; }
      if (cote(v) || (n != null && Math.abs(n) >= 100 && n % 1 === 0)) p.cote++;
      if (statut(v, alpha)) p.stat++;
      if (typeDe(v)) p.type++;
      if (OUI.indexOf(c) !== -1 || NON.indexOf(c) !== -1) p.bool++;
      if (croix(v)) p.croix++;
      if (n == null && sportNomme(v)) p.sport++;
      if (livres[cleBook(v)]) p.book++;
      if (n == null && CAMPS.test(String(v))) p.match++;
      p.long += Math.min(80, String(v).length);
    });
    if (p.n) ['date', 'sansAn', 'num', 'neg', 'cote', 'dec', 'stat', 'type', 'bool', 'croix', 'sport', 'book', 'match', 'long'].forEach(function (k) { p[k] /= p.n; });
    p.varie = p.n ? d / p.n : 0;
    p.part = ech.length ? p.n / ech.length : 0;
    return p;
  }
  /** Une colonne peut-elle être ce que son nom annonce ? */
  var ARGENT = /^(?:stake|profit|payout|perte|possible|cash|cashback|solde)$/;
  function admet(k, p, vague) {
    if (!p || !p.n) return true;
    if (k === 'date' || k === 'fin') return p.date + p.sansAn >= 0.5;
    if (k === 'odds' || k === 'closing') return p.cote >= 0.5;
    if (k === 'stake') return p.num >= 0.5 && p.neg < 0.3;
    if (k === 'perte' && p.croix >= 0.8) return true;   // « Gagné | Perdu », avec des croix
    if (ARGENT.test(k)) return p.num >= 0.5;
    if (k === 'status') return (p.stat >= 0.4 || p.bool >= 0.8 || (p.num < 0.3 && p.match < 0.3 && p.varie * p.n <= 12)) && !(p.num > 0.6 && p.bool < 0.8);
    if (k === 'live' || k === 'freebet' || k === 'boost') return p.num < 0.5 || p.bool >= 0.5;
    if (k === 'conf' || k === 'proba' || k === 'ticket') return true;
    if (vague && (k === 'event' || k === 'pick')) return p.num < 0.5 && (p.varie >= 0.4 || p.match >= 0.3 || p.n < 4);
    if (vague && (k === 'home')) return p.num < 0.3;
    if (vague && k === 'type') return p.type >= 0.5;
    return p.num < 0.8 || k === 'notes' || k === 'tags' || k === 'tipster';
  }

  /* ── En-tête et correspondance des colonnes ───────────────────────────── */
  /** Un gain qui n'est pas arrivé (« gain potentiel ») n'est ni un profit ni un retour. */
  var PAS_ENCORE = /\b(?:potentiel(?:le)?s?|potentials?|possibles?|theoriques?|esperee?s?|attendue?s?|expected|estimated|to (?:win|return)|max|maximum|potencial|potenziale|moglich\w*|mogelijke|value|valeur|ev)\b/;
  /** Une autre cote que celle du pari. */
  var AUTRE_COTE = /\b(?:ouverture|opening|initiale?|base|originale?|moyenne|average|avg|mini?|minimale?|minimum|juste|fair|max|maximum|cloture|closing)\b/;
  function noteCol(h, c) {
    if (!h) return 0;
    var k = c[0], syn = c[2], vagues = c[3] || [], i;
    if (syn.indexOf(h) !== -1) return 3;
    if (vagues.indexOf(h) !== -1) return 2.5;
    if ((ARGENT.test(k) && k !== 'possible' && PAS_ENCORE.test(h)) || (k === 'odds' && AUTRE_COTE.test(h))) return 0;
    for (i = 0; i < syn.length; i++) if (syn[i].length > 2 && (h.indexOf(syn[i] + ' ') === 0 || h.slice(-(syn[i].length + 1)) === ' ' + syn[i])) return 2;
    for (i = 0; i < syn.length; i++) if (syn[i].length > 3 && (' ' + h + ' ').indexOf(' ' + syn[i] + ' ') !== -1) return 1;
    return 0;
  }
  /** Correspondance {champ: n° de colonne} d'une ligne d'en-tête ; donnees : les noms sont vérifiés sur ce que contiennent les colonnes. */
  function carteDe(entete, donnees) {
    var h = Array.prototype.map.call(entete, cle), pf = donnees ? h.map(function (_, j) { return profil(donnees, j); }) : [], paires = [];
    CHAMPS.forEach(function (c, ic) {
      h.forEach(function (x, j) {
        var n = noteCol(x, c);
        if (!n || (pf[j] && !admet(c[0], pf[j], n === 2.5))) return;
        // Deux colonnes pour un même champ (« Status : Settled » et « Result : Win ») : celle dont les cases répondent.
        if (pf[j] && c[0] === 'status') n += pf[j].stat * 0.4;
        if (pf[j] && c[0] === 'market' && pf[j].type >= 0.5) n -= 0.4;
        // « Mise en % » et « Mise en € » : les euros, sans rien à convertir.
        if (c[0] === 'stake' && /^[u%]$/.test(uniteDe(entete[j], []))) n -= 0.3;
        // Une colonne vide ne passe jamais devant une remplie.
        paires.push([pf[j] && !pf[j].n ? n - 3 : n, ic, j]);
      });
    });
    // Les meilleures correspondances d'abord ; à égalité, l'ordre des champs.
    paires.sort(function (a, b) { return b[0] - a[0] || a[1] - b[1] || a[2] - b[2]; });
    var carte = {}, prise = {};
    paires.forEach(function (p) {
      var k = CHAMPS[p[1]][0];
      if (carte[k] != null || prise[p[2]]) return;
      carte[k] = p[2]; prise[p[2]] = 1;
    });
    if (carte.date == null && carte.fin != null) { carte.date = carte.fin; delete carte.fin; }
    // Un seul camp nommé : c'est le pari ou le match, pas un des deux côtés.
    if ((carte.home == null) !== (carte.away == null)) {
      var seul = carte.home != null ? carte.home : carte.away;
      delete carte.home; delete carte.away;
      if (carte.event == null) carte.event = seul; else if (carte.pick == null) carte.pick = seul;
    }
    return carte;
  }
  function noteCarte(c) {
    return ['date', 'odds', 'stake'].filter(function (k) { return c[k] != null; }).length * 3 +
      (c.event != null || c.pick != null || c.home != null ? 3 : 0) + Object.keys(c).length;
  }
  /** Colonne « type » : simple / combiné, ou en fait le marché (« 1N2 »,
   *  « Over/Under »…) ; et l'inverse. Lu sur les valeurs. */
  function ajuster(carte, donnees) {
    var vals = function (k) { return donnees.slice(0, 60).map(function (l) { return l[carte[k]]; }).filter(plein); };
    if (carte.type != null && carte.market == null) {
      var v = vals('type');
      if (v.length && v.filter(typeDe).length < v.length / 2) { carte.market = carte.type; delete carte.type; }
    } else if (carte.market != null && carte.type == null) {
      var w = vals('market');
      if (w.length && w.filter(typeDe).length >= w.length / 2) { carte.type = carte.market; delete carte.market; }
    }
    return carte;
  }
  /** Une ligne de paris a au moins deux nombres ou dates. */
  function chiffree(l) { var n = 0; for (var i = 0; i < l.length && n < 2; i++) if (plein(l[i]) && (nombre(l[i]) != null || quand(l[i]))) n++; return n > 1; }
  /** Ligne d'en-tête : celle des 15 premières qui reconnaît le plus de
   *  colonnes ; des noms inconnus : la ligne de mots juste au-dessus des
   *  chiffres ; -1 : le tableau commence directement par un pari. */
  function entete(lignes) {
    var meilleure = 0, note = -1, i;
    lignes.slice(0, 15).forEach(function (l, i) {
      var n = noteCarte(carteDe(l));
      if (n > note) { note = n; meilleure = i; }
    });
    if (note >= 7) return meilleure;
    for (i = 0; i < Math.min(15, lignes.length); i++) if (chiffree(lignes[i])) return i && lignes[i - 1].filter(plein).length >= 3 ? i - 1 : -1;
    return meilleure;
  }

  /** Mise, cote et résultat reconnus parce que le compte tombe juste. */
  function calcul(carte, pf, donnees, libre) {
    var ech = echantillon(donnees, 200), min = Math.max(2, ech.length * 0.25), cols = [];
    pf.forEach(function (p, j) { if (p.num >= 0.8 && p.date < 0.5 && p.n >= min) cols.push(j); });
    var us = {}, V = {}, C = {};
    cols.forEach(function (j) {
      us[j] = americaines(ech.map(function (l) { return l[j]; }));
      V[j] = ech.map(function (l) { return montant(l[j]); });
      C[j] = ech.map(function (l) { return cote(l[j], us[j]); });
    });
    var O = carte.odds != null ? [carte.odds] : cols.filter(function (j) { return libre(j) && pf[j].cote >= 0.8; });
    var S = carte.stake != null ? [carte.stake] : cols.filter(function (j) { return libre(j) && pf[j].neg === 0; });
    var R = carte.profit != null || carte.payout != null ? [carte.profit != null ? carte.profit : carte.payout] : cols.filter(libre), mieux = null;
    if (carte.odds != null && carte.stake != null && (carte.profit != null || carte.payout != null)) return;
    O.forEach(function (o) {
      S.forEach(function (s) {
        R.forEach(function (r) {
          if (o === s || o === r || s === r || !C[o] || !V[s] || !V[r]) return;
          var n = 0, net = 0, ret = 0, gn = 0, gr = 0;
          for (var i = 0; i < ech.length; i++) {
            var m = V[s][i], c = C[o][i], x = V[r][i], tol;
            if (!(m > 0) || !(c > 1) || x == null) continue;
            n++; tol = Math.max(0.02, m * c * 0.006);
            if (Math.abs(x - m * (c - 1)) <= tol) { net++; gn++; } else if (Math.abs(x + m) <= tol) net++;
            if (Math.abs(x - m * c) <= tol) { ret++; gr++; } else if (Math.abs(x) < 0.005) ret++;
          }
          var k = gn && net >= 2 && net >= n * 0.75 ? ['profit', net / n + n / 1000] : gr >= 2 && ret >= n * 0.75 ? ['payout', ret / n + n / 1000] : null;
          if (k && (!mieux || k[1] > mieux.note)) mieux = { note: k[1], o: o, s: s, r: r, k: k[0] };
        });
      });
    });
    if (mieux) {
      if (carte.odds == null) carte.odds = mieux.o;
      if (carte.stake == null) carte.stake = mieux.s;
      if (carte.profit == null && carte.payout == null) carte[mieux.k] = mieux.r;
      return;
    }
    // Aucun résultat pour vérifier : la cote est la colonne à décimales, la mise la colonne de nombres qui reste.
    if (carte.odds == null) {
      var co = O.filter(function (j) { return pf[j].cote >= 0.95 && pf[j].dec >= 0.4 && pf[j].neg === 0; });
      if (co.length === 1) carte.odds = co[0];
    }
    if (carte.stake == null) {
      var cs = S.filter(function (j) { return j !== carte.odds; });
      if (cs.length === 1) carte.stake = cs[0];
    }
  }
  /** Complète la correspondance par ce que contiennent les colonnes au nom inconnu. */
  function completer(carte, large, donnees) {
    var pf = [], j;
    for (j = 0; j < large; j++) pf.push(profil(donnees, j));
    function libre(j) { return pf[j].n > 0 && !Object.keys(carte).some(function (k) { return carte[k] === j; }); }
    function trouver(k, note, seuil) {
      if (carte[k] != null) return;
      var b = -1, bn = seuil;
      pf.forEach(function (p, j) { var x = libre(j) ? note(p, j) : 0; if (x > bn) { bn = x; b = j; } });
      if (b !== -1) carte[k] = b;
    }
    trouver('date', function (p) { return p.date || p.sansAn * 0.9; }, 0.6);
    trouver('status', function (p) { return p.num > 0.5 ? 0 : p.stat * p.part; }, 0.45);
    trouver('sport', function (p) { return p.sport; }, 0.6);
    trouver('book', function (p) { return p.book; }, 0.5);
    if (carte.event == null && carte.home == null) trouver('event', function (p) { return p.match; }, 0.4);
    calcul(carte, pf, donnees, libre);
    if (carte.home == null) {
      // Le choix : du texte varié qui reprend un nom du match ou les mots d'un pari.
      if (carte.event != null && carte.pick == null) {
        trouver('pick', function (p, j) {
          if (p.num > 0.5 || p.date > 0.3) return 0;
          var ech = echantillon(donnees, 60), n = 0;
          ech.forEach(function (l) {
            var v = cle(l[j]), e = ' ' + cle(l[carte.event]) + ' ';
            if (v && (/\b(?:plus|moins|over|under|btts|nul|draw|handicap|buteur|victoire|vainqueur|gagne)\b|^(?:1|2|x|n|1x|x2|12|1n|n2)$/.test(v) || v.split(' ').some(function (m) { return m.length > 2 && e.indexOf(' ' + m + ' ') !== -1; }))) n++;
          });
          return n / Math.max(1, p.part * ech.length);
        }, 0.5);
      }
      // Rien pour dire sur quoi porte le pari : le texte le plus varié, même dans une colonne de notes.
      if (carte.event == null && carte.pick == null) {
        var b = -1, bn = 0;
        pf.forEach(function (p, j) {
          var k = Object.keys(carte).filter(function (x) { return carte[x] === j; })[0];
          if (!p.n || p.num > 0.3 || p.date > 0.3 || p.long < 4 || (k && ['notes', 'tags', 'market', 'comp', 'tipster'].indexOf(k) === -1)) return;
          var x = p.part * p.varie * Math.min(40, p.long) * (k ? 0.7 : 1);
          if (x > bn) { bn = x; b = j; }
        });
        if (b !== -1) { Object.keys(carte).forEach(function (k) { if (carte[k] === b) delete carte[k]; }); carte.event = b; }
      }
    }
    return carte;
  }
  /** Un tableau → {h: ligne d'en-tête (-1 : aucune), entete, donnees, carte}. */
  function reconnaitre(lignes) {
    var h = entete(lignes), tete = (h < 0 ? [] : lignes[h]).slice(), donnees = lignes.slice(h + 1), large = tete.length;
    echantillon(donnees, 60).forEach(function (l) { large = Math.max(large, l.length); });
    while (tete.length < large) tete.push('');
    return { h: h, entete: tete, donnees: donnees, carte: completer(ajuster(carteDe(tete, donnees), donnees), large, donnees) };
  }

  /** L'unité d'une colonne de montants : 'u' (unités), '%' (de la bankroll), '€', ou '' (rien ne le dit). */
  function uniteDe(titre, valeurs) {
    var t = String(titre == null ? '' : titre), c = cle(t), n = 0, u = 0, p = 0, e = 0;
    if (/(?:^| )u$|\bunit(?:e|es|s|a)?\b|\bunidad(?:es)?\b|\beinheit(?:en)?\b|\beenhe(?:id|den)\b/.test(c)) return 'u';
    if (/%/.test(t) || /\b(?:pct|pourcentage|percent)\b/.test(c)) return '%';
    if (/[€$£]/.test(t) || /\b(?:eur|euros?|usd)\b/.test(c)) return '€';
    valeurs.forEach(function (v) {
      if (!plein(v) || typeof v === 'number') return;
      n++; v = String(v);
      if (/[€$£]|\beur/i.test(v)) e++; else if (/\d\s*u(?:nit[ée]?s?)?\s*$/i.test(v)) u++; else if (/%\s*$/.test(v)) p++;
    });
    return !n ? '' : e >= n * 0.5 ? '€' : u >= n * 0.5 ? 'u' : p >= n * 0.5 ? '%' : '';
  }

  BK.Colonnes = {
    CHAMPS: CHAMPS, LIB: LIB, cle: cle, plein: plein, nombre: nombre, montant: montant, cote: cote, americaines: americaines,
    quand: quand, date: date, estDate: estDate, ordreVu: ordreVu, ordreDates: ordreDates, annees: annees,
    oui: oui, cochee: cochee, statut: statut, lettres: lettres, lecteurStatut: lecteurStatut, sportDe: sportDe, bookDe: bookDe, typeDe: typeDe,
    carteDe: carteDe, noteCarte: noteCarte, ajuster: ajuster, entete: entete, completer: completer, reconnaitre: reconnaitre, uniteDe: uniteDe
  };
})(window.BK = window.BK || {});
