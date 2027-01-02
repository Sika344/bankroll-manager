/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — marchés structurés, tous sports (BK.Markets)

   Une ligne de pari peut porter un marché STRUCTURÉ (sel.mk). C'est ce qui
   permet de la régler à partir du score, tout seul ou d'un geste
   (js/settle.js). Un marché non reconnu reste « other » : réglage à la main,
   jamais deviné.

     sel.mk = { type, side, ou, line, score, yes, dc, par, mf, fin, player, texte }
                (et set, per, n, min, max, quoi : js/precis.js)
       side  'A' | 'B' (camp de gauche / de droite de l'événement) ;
             'X' = nul, pour 1N2 et handicap à 3 issues seulement
       ou    'over' | 'under'        line  nombre (−1,5 ; 2,25 ; 220,5…)
       score « 2-1 » vu du camp A (tennis : sets du joueur choisi)
       yes   true | false            dc    '1X' | '12' | 'X2'
       par   'even' | 'odd'
       mf    'AX' : A mène à la mi-temps, nul à la fin (A, B ou X, deux fois)
       fin   'ko' | 'sub' | 'dec' | 'lim' (KO ou soumission) : fin d'un combat
       player  nom du joueur (types « p_… ») ; deux joueurs (p_goalduo, p_goalany) : « A & B », voir joueurs
       texte   pari libre sur ce joueur

   Tennis (et padel) : types historiques (winner, set1, games_ou…), inchangés.
   Autres sports : res (1N2), dc, dnb, winner, total, team_total, hcp (2
   issues, quarts de ligne compris), hcp3 (3 issues, ligne entière portée par
   A), btts, score, odd_even, res_total et res_btts (le résultat ET les buts).
   La famille du sport (js/sports.js) dit comment le score se lit.
   Ce que le score final ne dit pas, mais que les résultats donnent
   (js/resultats.js) : ht_res, ht_total, ht_ft (mi-temps ; 1re période au
   hockey), corners, cards, first_team ; en MMA fight_end, fight_dec, rounds.
   Un set, une 2e mi-temps, un quart-temps, un écart, les corners d'une équipe,
   une qualification, les aces… : js/precis.js, un tableau où chacun dit tout de lui.
   Ce qui se compte à part (balles de set, buts refusés, points au pied…) n'est
   ni un total ni un vainqueur : A_PART et SORTE le laissent en toutes lettres.
   relire : un « Autre marché » tapé à la main, lu comme un ticket.
   Sports d'équipe, en plus : les paris sur un joueur (types « p_… », table
   JOUEUR). Le score ne dit pas qui a marqué : ils se règlent d'un geste, en
   disant ce que le joueur a fait.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, P = BK.Precis;
  function S() { return BK.Sports; }

  /* Marchés tennis (liste du ticket d'un match MatchUp). */
  var TYPES = [
    ['winner', 'Vainqueur du match'],
    ['set1', 'Vainqueur du 1er set'],
    ['games_ou', 'Total de jeux'],
    ['games_hcp', 'Handicap jeux'],
    ['sets_ou', 'Nombre de sets'],
    ['sets_hcp', 'Handicap sets'],
    ['set_score', 'Score exact (sets)'],
    ['win_a_set', 'Gagne au moins un set'],
    ['tiebreak', 'Tie-break dans le match'],
    ['other', 'Autre marché']
  ];
  var LABEL = {};
  TYPES.forEach(function (t) { LABEL[t[0]] = t[1]; });
  // Libellés génériques (statistiques sans sport connu) ; à la saisie, label().
  LABEL.res = 'Résultat (1N2)'; LABEL.dc = 'Double chance'; LABEL.dnb = 'Remboursé si match nul';
  LABEL.total = 'Plus / moins'; LABEL.team_total = 'Total d\'une équipe'; LABEL.hcp = 'Handicap';
  LABEL.hcp3 = 'Handicap 3 issues'; LABEL.btts = 'Les deux équipes marquent'; LABEL.score = 'Score exact';
  LABEL.odd_even = 'Pair / impair'; LABEL.res_total = 'Résultat et nombre de buts'; LABEL.res_btts = 'Résultat et les deux équipes marquent';
  LABEL.ht_res = 'Résultat à la mi-temps'; LABEL.ht_total = 'Plus / moins à la mi-temps'; LABEL.ht_ft = 'Mi-temps / fin de match';
  LABEL.first_team = 'Première équipe à marquer'; LABEL.corners = 'Nombre de corners'; LABEL.cards = 'Nombre de cartons';
  LABEL.fight_end = 'Vainqueur et méthode'; LABEL.fight_dec = 'Le combat va à la décision'; LABEL.rounds = 'Nombre de rounds';

  /* Paris sur un joueur (sports d'équipe ; lesquels, sport par sport : js/sports.js).
       fait   « Ousmane Dembélé buteur » : c'est arrivé, ou pas ;
       compte « Victor Wembanyama : plus de 24,5 points » : un nombre et une ligne ;
       aDeux  « Yamal et Doué buteurs » : deux joueurs dans un seul pari (duo : ce qui les relie ; absent : ce qui le fait rembourser). */
  function fait(label, apres, oui, non) { return { label: label, apres: apres, oui: oui, non: non }; }
  function compte(label, un, plusieurs, ex) { return { label: label, unite: [un, plusieurs], ex: ex }; }
  function aDeux(label, lien, apres, oui, non, absent) { return Object.assign(fait(label, apres, oui, non), { duo: lien, absent: absent }); }
  var JOUEUR = {
    p_goal: fait('Buteur', ' buteur', 'a marqué', 'n\'a pas marqué'),
    p_goalsub: fait('Buteur ou son remplaçant', ' ou son remplaçant marque', 'ou son remplaçant a marqué', 'n\'a pas marqué, son remplaçant non plus'),
    p_goalduo: aDeux('Combiné buteurs', 'et', ' buteurs', 'ont marqué tous les deux', 'n\'ont pas marqué tous les deux', 'Un des deux n\'a pas joué'),
    p_goalany: aDeux('Double chance buteur', 'ou', ' buteur', 'a marqué', 'n\'a marqué', 'Aucun des deux n\'a joué'),
    p_goalh1: fait('Buteur en 1re mi-temps', ' marque en 1re mi-temps', 'a marqué en 1re mi-temps', 'n\'a pas marqué en 1re mi-temps'),
    p_first: fait('Premier buteur', ' premier buteur', 'a marqué le premier but', 'n\'a pas marqué le premier but'),
    p_goals2: fait('Au moins 2 buts d\'un joueur', ' : au moins 2 buts', 'a marqué au moins 2 buts', 'n\'a pas marqué 2 buts'),
    p_assist: fait('Passeur décisif', ' passeur décisif', 'a fait une passe décisive', 'n\'a pas fait de passe décisive'),
    p_goalassist: fait('Buteur ou passeur décisif', ' buteur ou passeur décisif', 'a marqué ou fait une passe décisive', 'n\'a ni marqué ni fait de passe décisive'),
    p_card: fait('Carton pour un joueur', ' reçoit un carton', 'a reçu un carton', 'n\'a pas reçu de carton'),
    p_try: fait('Marqueur d\'essai', ' marqueur d\'essai', 'a marqué un essai', 'n\'a pas marqué d\'essai'),
    p_try1: fait('Premier marqueur d\'essai', ' premier marqueur d\'essai', 'a marqué le premier essai', 'n\'a pas marqué le premier essai'),
    p_try2: fait('Au moins 2 essais d\'un joueur', ' : au moins 2 essais', 'a marqué au moins 2 essais', 'n\'a pas marqué 2 essais'),
    p_td: fait('Marqueur de touchdown', ' marqueur de touchdown', 'a marqué un touchdown', 'n\'a pas marqué de touchdown'),
    p_td1: fait('Premier marqueur de touchdown', ' premier marqueur de touchdown', 'a marqué le premier touchdown', 'n\'a pas marqué le premier touchdown'),
    p_td2: fait('Au moins 2 touchdowns d\'un joueur', ' : au moins 2 touchdowns', 'a marqué au moins 2 touchdowns', 'n\'a pas marqué 2 touchdowns'),
    p_dd: fait('Double-double', ' : double-double', 'a fait un double-double', 'n\'a pas fait de double-double'),
    p_tdbl: fait('Triple-double', ' : triple-double', 'a fait un triple-double', 'n\'a pas fait de triple-double'),
    p_hr: fait('Home run d\'un joueur', ' frappe un home run', 'a frappé un home run', 'n\'a pas frappé de home run'),
    p_pts: compte('Points d\'un joueur', 'point', 'points', '24,5'),
    p_reb: compte('Rebonds d\'un joueur', 'rebond', 'rebonds', '10,5'),
    p_ast: compte('Passes décisives d\'un joueur', 'passe décisive', 'passes décisives', '7,5'),
    p_3pt: compte('Paniers à 3 points d\'un joueur', 'panier à 3 points', 'paniers à 3 points', '2,5'),
    p_pra: compte('Points + rebonds + passes', 'points + rebonds + passes', 'points + rebonds + passes', '38,5'),
    p_pr: compte('Points + rebonds', 'points + rebonds', 'points + rebonds', '34,5'),
    p_pa: compte('Points + passes', 'points + passes', 'points + passes', '31,5'),
    p_shots: compte('Tirs d\'un joueur', 'tir', 'tirs', '2,5'),
    p_sot: compte('Tirs cadrés d\'un joueur', 'tir cadré', 'tirs cadrés', '1,5'),
    p_goals: compte('Buts d\'un joueur', 'but', 'buts', '5,5'),
    p_passyd: compte('Yards à la passe', 'yard à la passe', 'yards à la passe', '249,5'),
    p_rushyd: compte('Yards à la course', 'yard à la course', 'yards à la course', '59,5'),
    p_recyd: compte('Yards en réception', 'yard en réception', 'yards en réception', '64,5'),
    p_rec: compte('Réceptions d\'un joueur', 'réception', 'réceptions', '5,5'),
    p_passtd: compte('Touchdowns à la passe', 'touchdown à la passe', 'touchdowns à la passe', '1,5'),
    p_hits: compte('Coups sûrs d\'un joueur', 'coup sûr', 'coups sûrs', '1,5'),
    p_ks: compte('Strikeouts d\'un lanceur', 'strikeout', 'strikeouts', '5,5'),
    p_kills: compte('Kills d\'un joueur', 'kill', 'kills', '17,5'),
    p_other: { label: 'Autre pari sur un joueur' }
  };
  // Ce que le score final ne dit pas : seuls les résultats le savent (js/resultats.js), sinon l'abonné tranche d'un geste.
  var HORS = { ht_res: 1, ht_total: 1, ht_ft: 1, first_team: 1, corners: 1, cards: 1, fight_end: 1, fight_dec: 1, rounds: 1 };
  function horsScore(mk) { return !!mk && !!HORS[mk.type]; }
  /** Marché sur un joueur (un type, ou un marché) ? */
  function surJoueur(x) { return !!JOUEUR[x && typeof x === 'object' ? x.type : x]; }
  /** Ce qui relie les deux joueurs d'un même pari (« et », « ou »), ou '' : un seul joueur. */
  function duo(x) { var J = JOUEUR[x && typeof x === 'object' ? x.type : x]; return J && J.duo || ''; }
  /** Les joueurs d'un pari : un seul, ou les deux. « Yamal & Doué », « Yamal et Doué », « Yamal / Doué » : les mêmes. */
  function joueurs(mk) {
    var nom = mk && surJoueur(mk) ? String(mk.player || '').replace(/\s+/g, ' ').trim() : '', l = duo(mk) ? nom.split(/ ?[&\/+;] ?| (?:et|ou) /i) : [nom];
    if (duo(mk) && l.length === 1) l = nom.split(/ ?, ?/);
    return l.map(function (n) { return n.trim(); }).filter(Boolean);
  }
  /** Les mêmes, dans une phrase : « Dembélé », « Yamal et Doué ». */
  function nommes(mk, lien) {
    var l = joueurs(mk);
    if (duo(mk) && l.length < 2) l = [l[0] || '?', '?'];
    return l.join(' ' + (lien || duo(mk)) + ' ');
  }
  /** Deux noms d'une même personne (« L. Yamal », « Lamine Yamal ») ? */
  function pareils(x, y) { var a = motsNom(x), b = motsNom(y); return cleJoueur(x) === cleJoueur(y) || abrege(a, b) || abrege(b, a); }

  var NEEDS = {
    winner: ['side'], set1: ['side'], win_a_set: ['side'],
    games_ou: ['ou', 'line'], sets_ou: ['ou', 'line'],
    games_hcp: ['side', 'line'], sets_hcp: ['side', 'line'],
    set_score: ['side', 'score'], tiebreak: ['yes'],
    res: ['side3'], dc: ['dc'], dnb: ['side'], total: ['ou', 'line'], team_total: ['side', 'ou', 'line'],
    hcp: ['side', 'line'], hcp3: ['side3', 'iline'], btts: ['yes'], score: ['gscore'], odd_even: ['par'],
    res_total: ['side3', 'ou', 'line'], res_btts: ['side3', 'yes'], ht_res: ['side3'], ht_total: ['ou', 'line'], ht_ft: ['mf'],
    first_team: ['side3'], corners: ['ou', 'line'], cards: ['ou', 'line'], fight_end: ['side', 'fin'], fight_dec: ['yes'], rounds: ['ou', 'line'],
    other: []
  };
  Object.keys(JOUEUR).forEach(function (t) {
    LABEL[t] = JOUEUR[t].label;
    NEEDS[t] = JOUEUR[t].unite ? ['player', 'ou', 'line'] : t === 'p_other' ? ['player', 'texte'] : ['player'];
  });
  Object.keys(P.T).forEach(function (t) {
    LABEL[t] = P.nom(t, /^(?:set|games_)/.test(t) ? 'Tennis' : 'Football');
    NEEDS[t] = P.T[t].b;
    if (P.T[t].hors) HORS[t] = 1;
  });
  /* Fin d'un combat : [au menu, dans une phrase (« Jones gagne par KO »)]. */
  var FINS = { ko: ['Par KO ou TKO', 'par KO'], sub: ['Par soumission', 'par soumission'], dec: ['Aux points (décision)', 'aux points'], lim: ['Avant la limite (KO ou soumission)', 'avant la limite'] };
  var SCORES = ['2-0', '2-1', '1-2', '0-2', '3-0', '3-1', '3-2', '2-3', '1-3', '0-3'];
  var TENNIS = ['set1', 'games_ou', 'games_hcp', 'sets_ou', 'sets_hcp', 'set_score', 'win_a_set', 'tiebreak'];

  function finite(v) { return typeof v === 'number' && isFinite(v); }
  /** Ligne au quart près (2,25 · −1,75…) : au-delà, ce n'est pas une ligne de bookmaker. */
  function quarter(v) { return finite(v) && Math.abs(v * 4 - Math.round(v * 4)) < 1e-9; }

  /** Le marché est-il complet (donc réglable à partir du score, ou de ce que le joueur a fait) ? */
  function valid(mk) {
    if (!mk || !NEEDS[mk.type] || mk.type === 'other') return false;
    return NEEDS[mk.type].every(function (k) {
      if (k === 'side') return mk.side === 'A' || mk.side === 'B';
      if (k === 'side3') return mk.side === 'A' || mk.side === 'B' || mk.side === 'X';
      if (k === 'ou') return mk.ou === 'over' || mk.ou === 'under';
      if (k === 'line') return quarter(mk.line);
      if (k === 'iline') return finite(mk.line) && Math.round(mk.line) === mk.line;
      if (k === 'score') return SCORES.indexOf(mk.score) !== -1;
      if (k === 'gscore') return /^\d{1,3}-\d{1,3}$/.test(String(mk.score || ''));
      if (k === 'yes') return mk.yes === true || mk.yes === false;
      if (k === 'dc') return mk.dc === '1X' || mk.dc === '12' || mk.dc === 'X2';
      if (k === 'par') return mk.par === 'even' || mk.par === 'odd';
      if (k === 'mf') return /^[ABX][ABX]$/.test(String(mk.mf || ''));
      if (k === 'fin') return Object.prototype.hasOwnProperty.call(FINS, mk.fin);
      if (k === 'player' && duo(mk)) { var deux = joueurs(mk); return deux.length === 2 && deux.every(function (n) { return n.length > 1; }) && !pareils(deux[0], deux[1]); }
      if (k === 'player' || k === 'texte') return typeof mk[k] === 'string' && mk[k].trim().length >= 2;
      return P.champ(k, mk) === true;
    });
  }

  function signed(v) {
    if (v == null || !isFinite(v)) return '?';
    var s = Math.abs(v).toString().replace('.', ',');
    return (v > 0 ? '+' : v < 0 ? '−' : '') + s;
  }
  function frLine(v) { return v != null && isFinite(v) ? String(v).replace('.', ',') : '?'; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  /** « 27 points », « 1 passe décisive » : l'unité d'un marché de joueur. */
  function uniteDe(type, n) { var u = (JOUEUR[type] || {}).unite; return u ? u[Math.abs(n) >= 2 ? 1 : 0] : ''; }

  /** Libellé d'un marché pour un sport donné (menu de saisie, statistiques). */
  function label(type, sport) {
    var I = S().info(sport || 'Tennis'), u = I.unit[1] || 'points';
    if (I.kind === 'tennis' && (TENNIS.indexOf(type) !== -1 || type === 'winner' || type === 'other')) return LABEL[type];
    if (type === 'p_pts' && I.name === 'Hockey') return 'Points d\'un joueur (buts + passes)';
    if (P.est(type)) return P.nom(type, sport);
    switch (type) {
      case 'res': return I.ot ? 'Résultat 1N2 (temps réglementaire)' : 'Résultat (1N2)';
      case 'dc': return 'Double chance';
      case 'dnb': return 'Remboursé si match nul';
      case 'winner':
        if (I.kind === 'sets') return 'Vainqueur du match';
        if (I.ot) return 'Vainqueur (prolongation et TAB inclus)';
        if (I.kind === 'points') return I.name === 'Autre' ? 'Vainqueur' : 'Vainqueur (prolongations incluses)';
        if (I.kind === 'duel') return I.markets[0] === 'other' ? 'Face-à-face' : 'Vainqueur (nul = remboursé)';
        return 'Vainqueur';
      case 'total':
        if (I.kind === 'points') return 'Total de ' + u;
        return 'Nombre de ' + u + (I.ot ? ' (temps réglementaire)' : '');
      case 'team_total': return cap(u) + ' d\'une équipe';
      case 'hcp': return I.name === 'Football' ? 'Handicap asiatique' : I.kind === 'sets' ? 'Handicap (' + u + ')' : 'Handicap';
      case 'hcp3': return 'Handicap 3 issues (1N2)';
      case 'btts': return 'Les deux équipes marquent';
      case 'score': return 'Score exact';
      case 'odd_even': return I.kind === 'tennis' ? 'Total de jeux pair / impair' : 'Total pair / impair';
      case 'res_total': return I.kind === 'tennis' ? 'Vainqueur et nombre de jeux' : I.kind === 'points' ? 'Vainqueur et total de ' + u : 'Résultat et nombre de ' + u;
      case 'win_a_set': return u === 'sets' ? LABEL.win_a_set : 'Gagne au moins une ' + I.unit[0];
      case 'ht_res': return I.ot ? 'Résultat de la 1re période' : 'Résultat à la mi-temps';
      case 'ht_total': return cap(u) + (I.ot ? ' en 1re période' : ' en 1re mi-temps');
      case 'other': return 'Autre marché (texte libre)';
      default: return LABEL[type] || 'Autre marché';
    }
  }

  /** Le pari se dit-il sans connaître l'adversaire ? (« Sinner gagne », « PSG ou nul », « Mbappé buteur » : oui ;
   *  « Nul ou … », « PSG ou … » : non.) Sans lui, on ne peut pas le régler par le score, mais on peut le noter.
   *  En F1, en golf et en cyclisme, un nom seul est celui de l'épreuve : le duel demande les deux. */
  function seul(mk, sport) {
    if (!valid(mk) || mk.type === 'other') return false;
    return surJoueur(mk) || (S().info(sport || 'Autre').markets[0] !== 'other' && describe(mk, 'A', '\u0001', sport).pick.indexOf('\u0001') === -1);
  }

  /** Où ranger un marché dans un menu long : « Les plus joués », « Mi-temps », « Un set »…, ou '' (libre, menu court). */
  function groupe(type, sport) { return S().info(sport).groupes[type] || ''; }
  /** [[type, libellé], …] proposés pour un sport, dans l'ordre du menu. cur : le marché de la ligne, montré même s'il est rare. */
  function typesFor(sport, cur) {
    var I = S().info(sport), l = I.markets.filter(function (t) { return t === cur || I.menu.indexOf(t) !== -1; });
    if (cur && NEEDS[cur] && l.indexOf(cur) === -1) l.unshift(cur);
    return l.map(function (t) { return [t, label(t, sport)]; });
  }

  /** Texte lisible du pari : {market, pick}. sport absent = tennis (paris MatchUp). */
  function describe(mk, pa, pb, sport) {
    if (!mk) return { market: '', pick: '' };
    sport = sport || 'Tennis';
    var who = mk.side === 'A' ? pa : mk.side === 'B' ? pb : '?';
    var line = frLine(mk.line);
    var lbl = label(mk.type, sport);
    var u = function (n) { return S().unit(sport, n); };
    var ou = mk.ou === 'under' ? 'Moins de ' : 'Plus de ';
    var J = JOUEUR[mk.type], nom = J ? nommes(mk) || '?' : '';
    if (J) return { market: lbl, pick: J.apres ? nom + J.apres : nom + ' : ' + (J.unite ? ou.toLowerCase() + line + ' ' + uniteDe(mk.type, mk.line) : mk.texte || '?') };
    if (P.est(mk.type)) { var dit = P.dire(mk, pa, pb, sport); return { market: dit[0], pick: dit[1] }; }
    switch (mk.type) {
      case 'winner': return { market: lbl + (mk.assur ? ' (assurance abandon)' : ''), pick: who };
      case 'set1': return { market: lbl, pick: who };
      case 'win_a_set': return { market: lbl, pick: who };
      case 'games_ou': return { market: lbl, pick: ou + line + ' jeux' };
      case 'sets_ou': return { market: lbl, pick: ou + line + ' sets' };
      case 'games_hcp': return { market: lbl, pick: who + ' ' + signed(mk.line) + ' jeux' };
      case 'sets_hcp': return { market: lbl, pick: who + ' ' + signed(mk.line) + (Math.abs(mk.line) >= 2 ? ' sets' : ' set') };
      case 'set_score': return { market: lbl, pick: who + ' ' + (mk.score || '?') };
      case 'tiebreak': return { market: lbl, pick: mk.yes === false ? 'Non' : 'Oui' };
      case 'res': return { market: lbl, pick: mk.side === 'X' ? 'Match nul' : who };
      case 'dc': return { market: lbl, pick: mk.dc === '1X' ? pa + ' ou nul' : mk.dc === 'X2' ? 'Nul ou ' + pb : mk.dc === '12' ? pa + ' ou ' + pb : '?' };
      case 'dnb': return { market: lbl, pick: who };
      case 'total': return { market: lbl, pick: (ou + line + ' ' + u(mk.line)).trim() };
      case 'team_total': return { market: lbl, pick: (who + ' : ' + ou.toLowerCase() + line + ' ' + u(mk.line)).trim() };
      case 'hcp': return { market: lbl, pick: (who + ' ' + signed(mk.line) + (S().kind(sport) === 'sets' ? ' ' + u(mk.line) : '')).trim() };
      case 'hcp3': {
        var l = finite(mk.line) ? mk.line : 0;
        return { market: lbl, pick: mk.side === 'X' ? 'Nul (' + pa + ' ' + signed(l) + ')' : mk.side === 'B' ? pb + ' (' + signed(-l) + ')' : pa + ' (' + signed(l) + ')' };
      }
      case 'btts': return { market: lbl, pick: mk.yes === false ? 'Non' : 'Oui' };
      case 'score': return { market: lbl, pick: mk.score || '?' };
      case 'odd_even': return { market: lbl, pick: mk.par === 'odd' ? 'Impair' : 'Pair' };
      case 'res_total': return { market: lbl, pick: (mk.side === 'X' ? 'Nul' : who) + ' et ' + ou.toLowerCase() + line + ' ' + u(mk.line) };
      case 'res_btts': return { market: lbl, pick: (mk.side === 'X' ? 'Nul' : who) + (mk.yes === false ? ' et pas de but d\'un côté' : ' et les deux équipes marquent') };
      case 'ht_res': return { market: lbl, pick: (mk.side === 'X' ? 'Nul' : who) + A_LA(sport) };
      case 'ht_total': return { market: lbl, pick: ou + line + ' ' + u(mk.line) + (S().info(sport).ot ? ' en 1re période' : ' en 1re mi-temps') };
      case 'ht_ft': return { market: lbl, pick: String(mk.mf || '??').split('').map(function (c) { return c === 'A' ? pa : c === 'B' ? pb : c === 'X' ? 'Nul' : '?'; }).join(' / ') };
      case 'first_team': return { market: lbl, pick: mk.side === 'X' ? 'Aucun but' : who + ' marque en premier' };
      case 'corners': return { market: lbl, pick: ou + line + ' corner' + (Math.abs(mk.line) >= 2 ? 's' : '') };
      case 'cards': return { market: lbl, pick: ou + line + ' carton' + (Math.abs(mk.line) >= 2 ? 's' : '') };
      case 'fight_end': return { market: lbl, pick: who + ' ' + (FINS[mk.fin] || ['', '?'])[1] };
      case 'fight_dec': return { market: lbl, pick: mk.yes === false ? 'Non, fini avant' : 'Oui, à la décision' };
      case 'rounds': return { market: lbl, pick: ou + line + ' round' + (Math.abs(mk.line) >= 2 ? 's' : '') };
      default: return { market: mk.text || LABEL.other, pick: mk.pick || '' };
    }
  }

  function A_LA(sport) { return S().info(sport).ot ? ' après la 1re période' : ' à la mi-temps'; }
  /** « 1 carton rouge », « 5 cartons ». */
  function nombre(n, quoi) { return n + ' ' + quoi + (n >= 2 ? 's' : ''); }
  /** Ce que le match a donné pour ce marché, quand le score final ne le dit pas : « 11 corners », « 1-0 à la mi-temps ». r : js/settle.js, evaluateTeam. */
  function releve(mk, r, a, b, sport) {
    var s = r.a != null ? a + ' ' + r.a + '-' + r.b + ' ' + b : '', plus = '', gagne = r.winner === 'A' ? a : r.winner === 'B' ? b : '';
    switch (mk.type) {
      case 'ht_res': case 'ht_total': case 'ht_ft': plus = r.m ? r.m[0] + '-' + r.m[1] + A_LA(sport) : ''; break;
      case 'corners': plus = r.corners ? nombre(r.corners[0] + r.corners[1], 'corner') : ''; break;
      case 'cards': plus = r.jaunes ? nombre(r.jaunes[0] + r.jaunes[1], 'carton') + ' jaune' + (r.jaunes[0] + r.jaunes[1] >= 2 ? 's' : '') + (r.rouges && r.rouges[0] + r.rouges[1] ? ', ' + nombre(r.rouges[0] + r.rouges[1], 'rouge') : '') : ''; break;
      case 'first_team': plus = r.premier === 'X' ? 'aucun but' : r.premier ? 'premier but pour ' + (r.premier === 'A' ? a : b) : ''; break;
      case 'fight_end': case 'fight_dec': case 'rounds':
      case 'fight_how': case 'fight_round': case 'fight_win_round':
        return (gagne ? gagne + ' gagne' : 'Combat sans vainqueur') + (gagne && r.fin ? ' ' + FINS[r.fin][1] : '') + (r.fin && r.fin !== 'dec' && r.round ? ', round ' + r.round + (r.minute ? ' (' + r.minute + ')' : '') : '');
      default:
        if (!P.est(mk.type)) return '';
        plus = P.releve(mk, r, a, b, sport);
    }
    return [s, plus].filter(Boolean).join(', ');
  }

  /** Ce qu'il faut savoir pour régler un pari sur un joueur, en une question. */
  function question(mk) {
    var J = JOUEUR[mk.type], nom = nommes(mk);
    if (!J) return '';
    if (J.unite) return nom + ' : combien de ' + J.unite[1] + ' ?';
    return J.oui ? nom + ' ' + J.oui + ' ?' : nom + ', « ' + mk.texte + ' » : c\'est passé ?';
  }
  /** Ce que le joueur a fait, en clair. v = {absent} | {oui: true|false} | {n: nombre} ; dit : la phrase, quand la feuille de match en sait plus. */
  function constat(mk, v) {
    var J = JOUEUR[mk.type], nom = nommes(mk);
    if (!J || !v) return '';
    if (v.dit) return v.dit;
    if (v.absent) return J.duo ? nommes(mk, 'et') + ' : ' + J.absent.charAt(0).toLowerCase() + J.absent.slice(1) : nom + ' n\'a pas joué';
    if (J.duo === 'ou' && !v.oui) return 'Ni ' + joueurs(mk).join(' ni ') + ' ' + J.non;
    if (J.unite) return nom + ' : ' + frLine(v.n) + ' ' + uniteDe(mk.type, v.n);
    return J.oui ? nom + ' ' + (v.oui ? J.oui : J.non) : nom + ', « ' + mk.texte + ' » : ' + (v.oui ? 'oui' : 'non');
  }

  /** Les mots d'un nom, prénom d'abord : « Mbappé K. » → k, mbappe ; « Vinícius Jr. » → vinicius ; « P.J. Tucker » → pj, tucker. */
  function motsNom(nom) {
    var m = U.normName(nom).replace(/\b([a-z]) (?=[a-z]\b)/g, '$1').split(' ');
    while (m.length > 1 && /^(?:jr|junior|sr|ii|iii|iv)$/.test(m[m.length - 1])) m.pop();
    if (m.length > 1 && m[m.length - 1].length === 1) m.unshift(m.pop());
    return m;
  }
  /** Le même joueur, son nom à l'endroit ou à l'envers, avec ou sans accents : la même clé. */
  function cleJoueur(nom) { return motsNom(nom).slice().sort().join(' '); }
  /** « Dembélé » ou « O. Dembélé » (court) peut-il être « Ousmane Dembélé » (long) ? */
  function abrege(court, long) {
    var reste = long.slice(), entiers = 0;
    return court.length <= long.length && court.slice().sort(function (a, b) { return b.length - a.length; }).every(function (m) {
      var i = reste.indexOf(m);
      if (i !== -1 && m.length > 1) entiers++;
      if (i === -1 && m.length === 1) reste.some(function (x, j) { if (x.charAt(0) === m) i = j; return i !== -1; });
      if (i !== -1) reste.splice(i, 1);
      return i !== -1;
    }) && entiers > 0;
  }
  /**
   * Les joueurs d'une liste de noms : {clé: {k, nom}}, où un nom abrégé rejoint
   * le seul nom complet possible (« Dembélé » avec « Ousmane Dembélé »). Deux
   * possibles (Ousmane, Moussa) : il reste à part. nom = l'écriture la plus fréquente.
   */
  function nomsJoueurs(noms) {
    var m = {}, out = {};
    noms.forEach(function (nom) {
      var k = cleJoueur(nom); if (!k) return;
      var x = m[k] || (m[k] = { mots: motsNom(nom), vus: {} });
      x.vus[nom] = (x.vus[nom] || 0) + 1;
    });
    var cles = Object.keys(m), parMot = Object.create(null);
    function poids(k) { return m[k].mots.join('').length; }
    // Un nom abrégé partage au moins un mot entier avec le nom complet : inutile de comparer les autres.
    cles.forEach(function (k) { m[k].mots.forEach(function (w) { if (w.length > 1) (parMot[w] = parMot[w] || []).push(k); }); });
    cles.forEach(function (k) {
      var vois = {};
      m[k].mots.forEach(function (w) { (parMot[w] || []).forEach(function (l) { vois[l] = 1; }); });
      var longs = Object.keys(vois).filter(function (l) { return l !== k && poids(l) > poids(k) && abrege(m[k].mots, m[l].mots); });
      // « O. Dembélé » et « Ousmane Dembélé » : c'est le plus complet qui compte.
      longs = longs.filter(function (l) { return !longs.some(function (x) { return x !== l && poids(x) > poids(l) && abrege(m[l].mots, m[x].mots); }); });
      var r = longs.length === 1 ? longs[0] : k, vus = m[r].vus;
      out[k] = { k: r, nom: Object.keys(vus).sort(function (a, b) { return vus[b] - vus[a]; })[0] };
    });
    return out;
  }

  /** Le même pari, camps A et B échangés (affiche lue à l'envers du programme). */
  function flip(mk) {
    if (!mk) return mk;
    var m = Object.assign({}, mk);
    if (m.side === 'A' || m.side === 'B') m.side = m.side === 'A' ? 'B' : 'A';
    if (m.dc === '1X' || m.dc === 'X2') m.dc = m.dc === '1X' ? 'X2' : '1X';
    if (m.mf) m.mf = m.mf.replace(/[AB]/g, function (c) { return c === 'A' ? 'B' : 'A'; });
    if (m.type === 'hcp3' && finite(m.line)) m.line = -m.line || 0;          // ligne portée par A
    if ((m.type === 'score' || m.type === 'per_score') && /^\d+-\d+$/.test(String(m.score || ''))) m.score = m.score.split('-').reverse().join('-');
    return m;
  }

  /* ── Lecture d'un libellé de bookmaker ──────────────────────────────────── */
  function low(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[−–—]/g, '-').replace(/[’ʼ]/g, '\'').replace(/(\d),(\d)/g, '$1.$2');
  }

  /** « Vainqueur du tournoi », « Vainqueur de la conférence Est » : pas le vainqueur d'un match. */
  function pasLeMatch(m) {
    return /\b(?:tournoi|competition|titre|groupe|poule|saison|trophee|coupe|cup|championnat|champion\w*|conference|division|ligue \d|league|nba|euroligue|top 14|wimbledon|roland|masters|open|epreuve|serie|play-?offs?|finales?|quart|demie?s?)\b/.test(m) && !/\b(?:match|rencontre|duel|partie)\b/.test(m);
  }

  var ARTICLE = /^(?:l[ae]s?|d[eu]s?|et|the|of)$/;
  /** Mots du nom de famille d'un joueur (tout sauf le premier mot, ≥ 3 lettres ; deux s'il n'a que ça : « Li », « Wu »).
   *  « Maria Camila Osorio Serrano » → camila, osorio, serrano : un bookmaker
   *  qui écrit « C. Osorio » est ainsi reconnu. */
  function surnameTokens(name) {
    var t = U.normName(name).split(' ').filter(Boolean), fin = t.length - 1;
    // « Paolini J. » : l'initiale est derrière, le nom devant.
    var rest = fin > 0 && t[fin].length === 1 && t[0].length > 1 ? t.slice(0, fin) : fin > 0 ? t.slice(1) : t;
    var longs = rest.filter(function (w) { return w.length >= 3; });
    return longs.length ? longs : rest.filter(function (w) { return w.length === 2 && !ARTICLE.test(w); });
  }

  /** Quel joueur le texte désigne-t-il ? 'A', 'B' ou null (aucun / les deux). */
  function sideOf(text, pa, pb) {
    var nt = ' ' + U.normName(text) + ' ';
    function score(name) {
      return surnameTokens(name).reduce(function (n, w) { return n + (nt.indexOf(' ' + w + ' ') !== -1 ? 1 : 0); }, 0);
    }
    var a = pa ? score(pa) : 0, b = pb ? score(pb) : 0;
    if (a > b) return 'A';
    if (b > a) return 'B';
    return null;
  }

  /** Quel camp (équipe, combattant…) le texte désigne-t-il ? 'A', 'B', 'X'
   *  (nul) ou null. Tous les mots du nom comptent (« Paris SG » ↔ « Paris
   *  Saint-Germain »), « 1 » / « 2 » / « N » aussi. */
  /** Le texte à plat, chaque camp remplacé par sa lettre : « A gagne la 1re mi-temps ». Un mot que les deux noms partagent ne dit rien. */
  function enCamps(t, pa, pb) {
    var n = [pa, pb].map(function (x) { return U.normName(x || '').split(' ').filter(function (w) { return w.length > 1 && !ARTICLE.test(w); }); });
    [0, 1].forEach(function (k) {
      n[k].forEach(function (w) { t = t.replace(new RegExp('(^|[^a-zA-Z0-9])' + w + '(?![a-z0-9])', 'g'), '$1' + (n[1 - k].indexOf(w) === -1 ? 'AB'.charAt(k) : ' ')); });
    });
    return t.replace(/([AB])(?:[ .'-]+\1)+(?![a-z])/g, '$1');
  }
  /**
   * « A gagne à la mi-temps et gagne le match », « nul à la pause puis A », « A mène à la mi-temps mais perd » : les deux issues, « AA », « XA », « AB ».
   * t : à plat, les camps déjà remplacés (enCamps). null : la phrase ne dit qu'un moment ; '' : les deux, mais un mot reste incompris.
   */
  function deuxMoments(t) {
    var l, avant, apres, m;
    if (/\b(?:2e|2nde?|2eme|deuxieme|seconde?|deux|2|chaque|une) (?:mi-? ?temps|periodes?)\b/.test(t)) return null;
    t = (' ' + t + ' ')
      // L'affiche et l'adversaire ne disent pas qui gagne.
      .replace(/([AB]) *(?:bat(?:tra)?|domine(?:ra)?) +(?:le |la |les |l')?[AB](?![a-z])/g, '$1 gagne').replace(/[AB] *(?:-|\/|vs?\.?|contre) *(?:le |la |les |l')?[AB](?![a-z])/g, ' ')
      .replace(/\b(?:contre|face a(?:ux?)?) (?:le |la |les |l')?[AB](?![a-z])/g, ' ')
      .replace(/\b(?:(?:a|en|de|sur|apres|pendant|dans|des|avant|au bout de) )?(?:la |cette )?(?:(?:1re|1ere|premiere) (?:mi-? ?temps|periode)|mi-? ?temps|pause)\b(?: (?:du|de ce) match\b)?/g, ' H ')
      .replace(/\b(?:(?:ca|il|on|sur|par|un|le|score|fait|font|fera|finit|est|sera|y a|termine) )*(?:match )?nuls?\b|\begalite\b/g, ' N ')
      .replace(/\b(?:a la |en |la |de |du )?fin(?: (?:du|de) (?:match|la rencontre))?\b|\b(?:au )?final(?:ement)?\b|\ba l'arrivee\b|\b(?:tout )?(?:le |du |ce |son )?match\b|\b(?:la |cette )?rencontre\b/g, ' F ')
      .replace(/\b(?:est|sera|sont|etre) menee?s?\b|\bderriere\b|\bperd(?:ent|ra|ront|re)?\b|\bs'incline(?:nt|ra|ront)?\b|\bdefaites?\b/g, ' P ')
      .replace(/\b(?:(?:est|sera|sont|vire|virent|passe|etre) )?(?:devant|en tete)\b|\b(?:s'|l')?(?:gagn|men|remport|emport|impos)(?:e|ent|era|eront|er|ant)\b|\bvainqueurs?\b|\bvictoires?\b/g, ' W ')
      .replace(/\b(?:et|puis|mais|ensuite|avant de|pour)\b|[,;+&]/g, ' & ')
      .replace(/\b(?:le|la|les|de|du|des|a|au|aux|en|est|sera|sont|il|elle|ils|elles|ce|ca|c'est|aussi|bien|encore|quand meme|oui|pari|score|resultat|toujours|par|son|sa|un|une|dans|deja|equipe|qui)\b|\b[ld]'|[:.()|\/-]/g, ' ')
      .replace(/[^ A-Z&]+/g, '?').replace(/ /g, '').replace(/&+/g, '&').replace(/^&|&$/g, '').replace(/^([AB])&/, '$1');
    if ((t.match(/H/g) || []).length !== 1) return null;
    l = t.split('&'); avant = l.filter(function (x) { return x.indexOf('H') !== -1; })[0];
    l = l.filter(function (x) { return x !== avant && /[WPNF]/.test(x); });
    // Sans « et » entre les deux : « nul à la mi-temps PSG gagne », « mi-temps nul, PSG gagne ».
    // « 1re mi-temps : PSG gagne » : un seul.
    if (!l.length && (m = /^(.*[ABWPN].*H|H(?:N|[AB][WP]|[WP][AB]|[AB](?![WP])))(.*[WPNF].*)$/.exec(avant))) { avant = m[1]; l = [m[2]]; }
    if (!l.length) return null;
    if (l.length > 1 || t.indexOf('?') !== -1) return '';
    function issue(x) { var s = x.match(/[AB]/g) || [], v = x.match(/[WPN]/g) || []; return s.concat(v).every(function (y) { return y === s[0] || y === v[0]; }) && { s: s[0], v: v[0] }; }
    avant = issue(avant); apres = issue(l[0]);
    if (!avant || !apres) return '';
    /** Son issue ; sans verbe ni nom (« … et le match »), la même que l'autre. */
    function dit(x, y) { var s = x.s || y.s; return x.v === 'N' ? 'X' : x.v === 'P' ? { A: 'B', B: 'A' }[s] : x.v || x.s ? s : y === x ? '' : dit(y, x.s || x.v ? x : y); }
    var a = dit(avant, apres), b = dit(apres, avant);
    return a && b ? a + b : '';
  }
  function teamSide(text, pa, pb) {
    // « 1 », « 2 » tout seuls : le 1N2.
    if (/^\s*[12]\s*$/.test(String(text || ''))) return +text === 1 ? 'A' : 'B';
    // Nombres isolés retirés (« G2 +1,5 » → « G2 ») : un chiffre DANS un nom reste.
    var t = (' ' + low(text).replace(/\(.*?\)/g, ' ') + ' ').replace(/\s[+-]?\d+(\.\d+)?(?=\s)/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^(1|domicile|home)$/.test(t)) return 'A';
    if (/^(2|exterieur|away)$/.test(t)) return 'B';
    if (/^(n|x|nul|match nul|le nul|draw|egalite)$/.test(t)) return 'X';
    var nt = ' ' + U.normName(t) + ' ';
    function score(name) {
      var full = U.normName(name);
      if (!full) return 0;
      if (nt.trim() === full) return 100;
      // « Résultat de la 2e mi-temps » ne parle pas de La Rochelle, « … le match » pas du Havre.
      return full.split(' ').filter(function (w) { return w.length >= 2 && !ARTICLE.test(w); })
        .reduce(function (n, w) { return n + (nt.indexOf(' ' + w + ' ') !== -1 ? 1 : 0); }, 0);
    }
    var a = score(pa), b = score(pb);
    if (a > b) return 'A';
    if (b > a) return 'B';
    return null;
  }

  /** Double chance écrite dans le pick : « 1X », « X2 », « PSG ou nul », « Nul / Lyon », « PSG ou Lyon ». */
  function dcDe(p, pa, pb) {
    var q = p.replace(/\s/g, '');
    if (/^(1x|1n|x1|n1)$/.test(q)) return '1X';
    if (/^(x2|n2|2x|2n)$/.test(q)) return 'X2';
    var parts = p.split(/\bou\b|\/|\bor\b/);
    if (parts.length !== 2) return null;
    var s = parts.map(function (x) { return teamSide(x, pa, pb); });
    if (!s[0] || !s[1] || s[0] === s[1]) return null;
    var k = s.slice().sort().join('');
    return k === 'AX' ? '1X' : k === 'BX' ? 'X2' : k === 'AB' ? '12' : null;
  }

  function firstNumber(s, signedOnly) {
    var rx = signedOnly ? /(^|[^\d.])([+-]\s?\d{1,3}(?:\.\d{1,2})?)(?!\d)/ : /(^|[^\d.])([+-]?\s?\d{1,3}(?:\.\d{1,2})?)(?!\d)/;
    var m = String(s).match(rx);
    return m ? parseFloat(m[2].replace(/\s/g, '')) : null;
  }

  /**
   * Libellés de bookmaker → marché TENNIS structuré, ou null si on ne sait
   * pas. Sert à l'OCR et à la saisie libre d'un pari relié à un match MatchUp.
   * Règle : dans le doute, null (réglage manuel). Un marché mal compris
   * réglerait le pari dans le mauvais sens.
   */
  var DECISIF = /\bjeux? decisifs?\b/g;
  // Ce qui se compte à part dans un match de tennis : « balles de set », « jeux blancs », « jeux de service », « coups gagnants »… Ni des sets, ni des jeux, ni un vainqueur.
  var A_PART = /\bballes? (?:de|d'|neuves?)|\b(?:premieres?|secondes?|deuxiemes?|1eres?|2e(?:me)?s?|nouvelles?) balles?\b|\b(?:coups?|services?|revers|retours?|amorties?|volees?|smashe?s?|passings?|points?)(?: droits?)? gagnants?\b|\b(?:jeux?|games?|sets?|manches?) (?:blancs?|blanches?|perdue?s?|encaissee?s?|concedee?s?|de (?:service|retour)|au service|a zero|sauvee?s?|serree?s?|d'affilee|consecutifs?)\b/;
  function autreTennis(t, pa, pb) {
    t = sansNoms(t, pa || '', pb || '');
    return A_PART.test(t) || (/\b(?:jeux?|games?|sets?) d'ecart\b/.test(t) && !/handicap/.test(t));
  }
  function parse(market, pick, pa, pb) {
    market = String(market || ''); pick = String(pick || '');
    // « Jeu décisif » : le tie-break, pas un jeu de plus.
    var m = low(market).replace(DECISIF, 'tie-break'), p = low(pick).replace(DECISIF, 'tie-break'), all = m + ' | ' + p;
    var side = sideOf(pick, pa, pb);
    var mSide = sideOf(market, pa, pb);
    if (/\bsuper[- ]?tie/.test(all)) return null;                             // celui du double : le score d'un set ne le dit pas
    if (autreTennis(all, pa, pb)) return null;
    if (!side || !/\bsets?\b/.test(p)) { p = P.seuils(p); all = m + ' | ' + p; }           // « au moins 20 jeux » ; « gagne au moins 1 set » reste tel quel
    if (!m.trim()) {
      // Le marché tient en une phrase. « Un tie-break dans le match », « Pas de tie-break ».
      var tie = /^\W*(?:il y (?:a|aura) )?(pas de |aucun |sans |0 |zero )?(?:au moins )?(?:un |1 )?(?:tie[ -]?break|jeu decisif)(?: (?:dans|pendant) (?:le match|la rencontre))?\W*$/.exec(p);
      if (tie) return { type: 'tiebreak', yes: !tie[1] };
      // « Le match va au 3e set », « pas de 3e set », « au moins 3 sets » : le nombre de sets joués.
      var ne = /^\W*(?:le match |la rencontre |il y (?:a|aura) )?(pas (?:de |d'un )|aucun |sans )?(?:(?:(ne |n')?(?:va|ira|aille)(?: (pas))? (?:jusqu')?(?:au|en) )|un |avec un |au |jusqu'au )?([345])(?:e|eme) set(?: (?:joue|dans le match|necessaire|decisif))?\W*$/.exec(p);
      if (ne) return !!ne[2] === !!ne[3] ? { type: 'sets_ou', ou: ne[1] || ne[3] ? 'under' : 'over', line: +ne[4] - 0.5 } : null;
      var nb = /^\W*(?:le match (?:dure |se joue en |en )?|match en |en )?(plus|moins) de ([2-5](?:\.5)?) sets(?: (?:dans le match|joues|au total))?\W*$/.exec(p);
      if (nb) return { type: 'sets_ou', ou: nb[1] === 'plus' ? 'over' : 'under', line: +nb[2] % 1 ? +nb[2] : +nb[2] + (nb[1] === 'plus' ? 0.5 : -0.5) };
    }
    // Un set nommé, les jeux d'un joueur, le 1er set et le match… : js/precis.js.
    var precis = P.lireTennis(m, p, market, pick, pa, pb);
    if (precis !== undefined) return precis;

    // Une statistique d'un joueur (« aces de Sinner ») : le score n'en dit rien.
    if (mSide && /jeux|games|aces|points/.test(m) && !/handicap/.test(m)) return null;

    if (/tie[ -]?break|jeu decisif/.test(m)) {
      // « Nombre de tie-breaks : plus de 0,5 » : il y en a un.
      var yes = /\b(oui|yes)\b/.test(p) ? true : /\b(non|no)\b/.test(p) ? false : /^\W*plus de 0\.5\W*$/.test(p) ? true : /^\W*moins de 0\.5\W*$/.test(p) ? false : null;
      return yes == null ? null : { type: 'tiebreak', yes: yes };
    }
    if (/score (exact|final|du match)|resultat exact|correct score|score en sets/.test(m)) {
      var sm = p.match(/\b([0-3])\s*[-:]\s*([0-3])\b/);
      if (!sm || !side) return null;
      var sc = sm[1] + '-' + sm[2];
      return SCORES.indexOf(sc) !== -1 ? { type: 'set_score', side: side, score: sc } : null;
    }
    if (/au moins (?:un|1) set\b|gagne(r)? (?:un|1) set\b|remporte(r)? (?:un|1) set\b|un set gagne|to win a set/.test(all)) {
      return side ? { type: 'win_a_set', side: side } : null;
    }
    if (/(1er|premier|1st|first) set|set 1\b/.test(m) && /(vainqueur|gagnant|winner|resultat|gagne)/.test(m)) {
      return side ? { type: 'set1', side: side } : null;
    }
    if (/handicap/.test(m)) {
      var line = firstNumber(p, true);
      if (line == null || !side) return null;
      if (/\bsets?\b/.test(m) && !/jeu/.test(m)) return { type: 'sets_hcp', side: side, line: line };
      if (/jeu|game/.test(m)) return { type: 'games_hcp', side: side, line: line };
      return null;
    }
    var ou = /\b(plus|over)\b|\+ de/.test(p) ? 'over' : /\b(moins|under)\b|- de/.test(p) ? 'under' : null;
    if (/\bsets?\b/.test(m) && /(nombre|total)/.test(m)) {
      var ls = P.nombreLu(p);
      return ou && ls != null ? { type: 'sets_ou', ou: ou, line: Math.abs(ls) } : null;
    }
    if (/jeux|games/.test(m) || (/jeux|games/.test(p) && ou)) {
      var lg = P.nombreLu(p);
      if (lg == null) lg = P.nombreLu(m);
      return ou && lg != null ? { type: 'games_ou', ou: ou, line: Math.abs(lg) } : null;
    }
    if (/vainqueur|gagnant|face[- ]a[- ]face|resultat( du match| final)?|match winner|winner|victoire|qui (va )?gagne|1n2/.test(m)) {
      if (/\bset|jeu|\bpoint/.test(m + ' ' + sansNoms(p, pa, pb)) || ailleursQueLeMatch(m, p, pa, pb)) return null;
      // « Vainqueur du match (assurance abandon) » : un pari à part, l'abandon adverse y est gagnant (js/abandon.js).
      return side ? (/assur\w* abandon|abandon assur/.test(m) ? { type: 'winner', side: side, assur: true } : { type: 'winner', side: side }) : null;
    }
    // Aucun libellé de marché, mais le pick désigne un des deux joueurs : c'est
    // la présentation par défaut du vainqueur chez la plupart des bookmakers.
    // « Sinner ne gagne pas », « Sinner perd un set » : le contraire, ou autre chose. Les noms des joueurs n'y comptent pas.
    if (!m.trim() && side && !/\d/.test(p.replace(/\b\d{1,2}[.,]\d{2}\b/g, '')) && !PAS_GAGNE.test(sansNoms(p, pa, pb)) && !ailleursQueLeMatch('', p, pa, pb)) {
      return { type: 'winner', side: side, deduced: true };
    }
    return null;
  }

  /* ── Paris sur un joueur : lecture d'un ticket ─────────────────────────── */
  /** Texte à plat, de la MÊME longueur (sans accents, en minuscules, virgule
   *  décimale en point) : ce qu'on y repère se découpe dans l'original, qui
   *  garde l'orthographe du nom. */
  // « Møller », « Wisła », « Đoković » : ces lettres-là ne se séparent pas de leur accent. Une seule pour une : la longueur ne change pas.
  var LETTRES = { 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'ı': 'i', 'ß': 's', 'æ': 'a', 'œ': 'o', 'þ': 't' };
  function plat(s) {
    return s.split('').map(function (c) { c = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().charAt(0) || ' '; return LETTRES[c] || c; }).join('')
      .replace(/[−–—]/g, '-').replace(/’/g, '\'').replace(/(\d),(?=\d)/g, '$1.');
  }
  var PTS = '(?:points?|pts)', REB = '(?:rebonds?|rbds?|rebs?\\b\\.?)', PAS = '(?:passes?(?: decisives?)?|assists?|asts?\\b\\.?)', ET = ' ?(?:\\+|,|\\/|&|\\bet\\b) ?';
  var TD = '(?:touchdowns?|tds?)', UNOUPLUS = '(?: (?:ou|et) plus)?(?: d\'un joueur)?';
  function deux(quoi) { return '(?:marque(?:ra)? )?(?:au moins )?(?:\\b2|\\bdeux) ?\\+? ?' + quoi + UNOUPLUS; }
  /* Les mots de chaque marché, du plus précis au plus général : le premier que
     le sport connaît l'emporte (« premier buteur » avant « buteur »). */
  var MOTS = [
    ['p_goalassist', 'buteur (?:et\\/)?ou passeur(?: decisif)?|buteur ?\\/ ?passeur(?: decisif)?|marque(?:ra)? ou (?:fait |fera |delivre |donne )?(?:une )?passe(?: decisive)?|score or assist'],
    ['p_goalsub', '(?:\\b(?:le |un )?(?:joueur|buteur) ?)?[\u0001+\/&]? ?(?:\\bou (?:de )?)?(?:son |le |un )?\\bremplacante?\\b(?: (?:marque(?:ra)?|(?:est |sera )?buteur))?'],
    ['p_first', '(?:\\b1er|premier|first|1st) (?:buteur|(?:goal ?)?scorer)|marque(?:ra)? le (?:1er|premier) but'],
    ['p_goals2', deux('buts?\\b') + '|\\bdouble\\b(?! ?-? ?(?:double|chance))'],
    ['p_assist', 'passeur(?: decisif)?|(?:fait|fera|delivre(?:ra)?|donne(?:ra)?|realise(?:ra)?) (?:au moins )?une passe decisive|anytime assist'],
    ['p_card', '(?:joueur )?(?:recoit|recevra|recevant|prend|prendra)(?: au moins)? un carton(?: jaune)?|carton(?: jaune)? pour un joueur|joueurs? avertis?|sera averti|to be (?:booked|carded)'],
    ['p_try1', '(?:\\b1er|premier) marqueur(?: d\'(?:un )?essai)?|marqueur du (?:1er|premier) essai|marque(?:ra)? le (?:1er|premier) essai|first try ?scorer'],
    ['p_try2', deux('essais\\b')],
    ['p_try', 'marqueur(?: d\'(?:un )?essais?)?|marque(?:ra)? (?:au moins )?(?:un|1) essai|(?:anytime )?try ?scorer'],
    ['p_passtd', TD + ' (?:a la |de |par la )passes?|passes? de ' + TD + '|passing ' + TD],
    ['p_td1', '(?:\\b1er|premier) (?:marqueur(?: (?:de |d\'un )' + TD + ')?|' + TD + ')|marqueur du (?:1er|premier) ' + TD + '|marque(?:ra)? le (?:1er|premier) ' + TD + '|first ' + TD + '(?: ?scorer)?'],
    ['p_td2', deux(TD + '\\b')],
    ['p_td', 'marqueur (?:de |d\'un )' + TD + '|marque(?:ra)? (?:au moins )?(?:un|1) ' + TD + '|(?:anytime )?' + TD + ' ?scorer|anytime ' + TD],
    ['p_tdbl', 'triple[- ]double'],
    ['p_dd', 'double[- ]double'],
    ['p_hr', '(?:(?:frappe(?:ra)?|reussit|realise|to hit) )?(?:(?:au moins )?(?:\\bun|\\ba|\\b1)(?: ?\\+| (?:ou|et) plus)? ?)?home ?runs?\\b(?: (?:ou|et) plus)?(?: d\'un joueur)?'],
    ['p_pra', PTS + ET + REB + ET + PAS + '|' + PTS + ET + PAS + ET + REB + '|\\bpra\\b'],
    ['p_pr', PTS + ET + REB + '|' + REB + ET + PTS],
    ['p_pa', PTS + ET + PAS + '|' + PAS + ET + PTS],
    ['p_3pt', '(?:paniers?|tirs?) (?:a |de )?(?:3|trois) ?' + PTS + '(?: reussis| marques)?|(?:3|trois)[- ]' + PTS + ' (?:reussis|marques)|\\b3 ?pts\\b|three pointers?'],
    ['p_reb', '\\b' + REB], ['p_ast', '\\b' + PAS], ['p_pts', '\\b' + PTS + '\\b'],
    ['p_passyd', 'yards? (?:a la |de |par la |en )passes?|passing yards?'],
    ['p_rushyd', 'yards? (?:a la |de |par la |en |au )(?:course|sol)|rushing yards?'],
    ['p_recyd', 'yards? (?:en |a la |de |par )receptions?|receiving yards?'],
    ['p_rec', '\\breceptions?\\b'], ['p_hits', '\\bhits?\\b|coups? surs?'], ['p_ks', 'strike ?outs?|retraits? sur (?:des |3 )?prises'], ['p_kills', '\\bkills?\\b'],
    ['p_sot', '\\btirs? cadres?\\b|shots? on (?:target|goal)'], ['p_shots', '\\btirs?\\b(?: tentes)?|\\bshots?\\b'],
    ['p_goals', '\\bbuts?\\b(?: marques)?'],
    ['p_goal', '\\bbuteurs?\\b|(?:anytime )?(?:goal ?)?scorer|marque(?:ra)? (?:au moins )?(?:un|1) but|\\bmarque(?:ra)?\\b']
  ].map(function (x) { return [x[0], new RegExp(x[1])]; });
  /* Dit plus court, quand rien d'au-dessus n'y est : « Mbappé but », « Dupont 1 essai », « Kelce touchdown à tout moment ». « Plus de 0,5 but » : un
     suffit (la ligne s'efface) ; « plus de 1,5 but » : deux. Une équipe s'écrit aussi comme ça : seulement pour un joueur connu (js/noms.js), ou,
     sans ligne, un prénom et un nom. */
  var PLUS_DE = '(?:\\bplus de|\\bover|\\+(?: ?de)?) ?', UN = '(?:(?:\\bau moins |\\bminimum )?(?:\\bune?\\b|\\b1\\b)(?: ?\\+| (?:ou|et) plus)? ?)?\\b', OUPLUS = '(?: (?:ou|et) plus)?';
  var SEULS = { p_goal: 'buts?\\b', p_assist: '(?:passes? decisives?|assists?)\\b', p_try: 'essais?\\b', p_td: TD + '\\b(?! (?:a la |de |par la )passe)', p_hr: 'home ?runs?\\b', p_card: 'cartons?(?: jaunes?)?\\b(?! rouge)' };
  var COURTS = [
    ['p_goalassist', UN + 'buts? ou (?:une )?(?:passes?(?: decisives?)?|assists?)\\b'],
    ['p_first', '(?:\\b1er|\\bpremier) but\\b', true], ['p_try1', '(?:\\b1er|\\bpremier) essai\\b', true],
    ['p_goals2', PLUS_DE + '1\\.5 ?' + SEULS.p_goal, true], ['p_try2', PLUS_DE + '1\\.5 ?' + SEULS.p_try, true], ['p_td2', PLUS_DE + '1\\.5 ?' + SEULS.p_td, true]
  ].concat(['p_goal', 'p_assist', 'p_try', 'p_td', 'p_card'].map(function (x) { return [x, UN + SEULS[x] + OUPLUS]; })).map(function (x) { return [x[0], new RegExp(x[1]), !!x[2]]; });
  // « (Mi-temps) », « en 1re mi-temps », « avant la pause » : la première moitié du match. Un buteur s'y joue (p_goalh1), rien d'autre ici.
  var PREMIERE = new RegExp('\\(mi[- ]?temps\\)|(?:\\b(?:en|a|avant|pendant|durant|dans|sur|lors de) )?(?:\\bla )?(?:\\b(?:1re|1ere|1er|premiere|1st) (?:mi[- ]?temps|periode|mt|half)\\b|\\b(?:mi[- ]?temps|mt) ?1\\b)|' +
    '\\b(?:a|avant) (?:la )?(?:mi[- ]?temps|pause)\\b(?! ?(?:\\/|et|ou)\\b)', 'g');
  /* Deux joueurs dans un seul pari. Dit en toutes lettres (« Combiné buteur », « Double chance buteur »), ou par ce qui relie les deux noms. */
  var TOUS_DEUX = '\\bcombines? (?:de |des )?(?:(?:2|deux) )?buteurs?\\b|\\bbuteurs? combines?\\b|\\b(?:duo|paire) (?:de |des )?buteurs\\b|\\b(?:les )?(?:2|deux) (?:joueurs (?:marquent|(?:sont |seront )?buteurs)|buteurs)\\b';
  var UN_DES_DEUX = '\\bdouble chance (?:de |du )?buteurs?\\b|\\bbuteurs?,? double chance\\b|\\b(?:au moins )?(?:l\'un|un|1) des (?:2|deux)(?: joueurs)?(?: (?:marque(?:ra)?|(?:est |sera )?buteur))\\b|\\bl\'un ou l\'autre (?:marque(?:ra)?|(?:est |sera )?buteur)\\b';
  var ILS_MARQUENT = /\b(?:(?:sont|seront|est|sera) )?buteurs?\b|\bmarque(?:nt|ra|ront)?(?: (?:au moins )?(?:un|1) but)?(?: (?:tous )?(?:les )?(?:2|deux)| chacun)?\b/;
  // Une partie du match, le contraire du pari, ou plus qu'on ne sait lire : à la main.
  var ILLISIBLE = new RegExp('mi[- ]?temps|\\bhalf\\b|periode|quart-?temps|\\bquart\\b|\\bq[1-4]\\b|\\b[12](?:ere|re|eme|e|nde|nd)? ?mt\\b|\\d+ ?(?:min\\b|minutes?|\'(?:\\s|$))|' +
    'dernier|\\bavance\\b|\\bmene(?:ra|r|nt)?\\b|\\blast\\b|\\btriple\\b(?![- ]double)|hat-?trick|coup du chapeau|carton rouge|red card|meilleur|\\btop\\b|\\bduel\\b|face a face|\\bne marque|\\| ?(?:non|no)\\b|\\bexact|\\becarts?\\b|\\bmarges?\\b|\\bhandicap|\\bspread\\b');
  // Trois buts, « plus de 2 essais »… : pas de marché pour ça (sauf au handball, où l'on compte les buts).
  var PLUSIEURS = /(?:\b(?:3|trois|4|quatre) ?\+?|(?:plus|moins) de (?:2|deux)) ?(?:buts|essais|(?:touchdowns|tds)(?! (?:a la |de |par la )passe))\b/;
  var REB_PAS = new RegExp(REB + ET + PAS + '|' + PAS + ET + REB);
  var DECOR = /\b(?:(?:d'un |du |de |des |par (?:un|le) )?(?:joueurs?|lanceurs?)|nombre(?: total)?|total|inscrits?|reussis?|realises?|performances?|statistiques?|stats?|matchs?|rencontre|temps reglementaire|prolongations?|prol|inclus(?:es?)?|comprises?|compris|hors|a tout moment|n'importe quand|pendant|dans|durant|au cours|oui|yes|asiatiques?|alternatifs?|principal|and|or|anytime|to score|players?|scored|props?)\b/g;
  // Un mot qui n'est pas d'un nom de personne : le pari dit autre chose, on ne devine pas.
  var PAS_UN_NOM = /(?:^|[\s'-])(?:non|aucune?|personne|autres?|domicile|exterieur|equipes?|nul|tou(?:s|tes)|csc|remplacant|gagn\w+|vainqueur|victoire|buteurs?|marqueurs?|passeurs?|btts|chacun|combines|penalty|tete|coup|franc|pied|surface|banc|et|ou|avec|sans|pas|handicap|resultat|mise|cote|simple|combine|premiere?|deux|chaque|saison|contre|vs|que|qui|plus|moins|max(?:imum|i)?|min(?:imum|i)|exactement|buts?|essais?|points?|tirs?|cadres?|cartons?|corners?|fautes?|passes?|touchdowns?|yards?|sets?|maps?|temps|over|under)(?=$|[\s'-])/;
  var PARTICULE = /^(?:de|da|do|dos|das|di|del|della|der|den|van|von|ter|ten|el|al|bin|ben|ibn|la|le|st\.?|y|e|jr\.?|sr\.?)$/;
  // Petits mots collés au nom (« points DE Victor… », « par LE… »), ôtés en minuscules seulement : « De Bruyne » les garde.
  var LIEN = '(?:de l[\'’]|de la |d[\'’]|du |des |de |par |pour |l[\'’]|le |la |les |[aà] |au |aux |en |sur |une? |of |by |for )';
  var LIENS = /^(?:de|du|des|d|un|une|le|la|les|l|a|au|aux|par|pour|en|sur|of|by|for|the)(?:[ '](?:de|du|des|d|un|une|le|la|les|l|a|au|aux|par|pour|en|sur|of|by|for|the))*$/;

  /** « plus de 24.5 », « + de 24.5 », « over 24.5 », « 25 ou plus », « 25+ », « au moins 25 »… → [ou, ligne, texte trouvé]. */
  function sensEtLigne(t) {
    var n = '(\\d{1,3}(?:\\.\\d{1,2})?)', m;
    // « 25 ou plus » : 25 suffit, donc la ligne est 24,5.
    if ((m = t.match(new RegExp('(?:\\bau moins|\\bminimum|\\bmin\\.?|\\bat least) ?' + n))) || (m = t.match(new RegExp('\\b' + n + '[ |]*(?:\\+|ou plus|et plus|or more)')))) {
      return ['over', m[1] % 1 ? +m[1] : m[1] - 0.5, m[0]];
    }
    if ((m = t.match(new RegExp('(?:\\bplus(?: de)?|\\bover|\\+(?: ?de)?) ?' + n)))) return ['over', +m[1], m[0]];
    if ((m = t.match(new RegExp('(?:\\bmoins(?: de)?|\\bunder|- ?de) ?' + n)))) return ['under', +m[1], m[0]];
    return null;
  }
  function capitales(s) { return s.toLowerCase().replace(/(^|[\s'’.-])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  /** Le morceau de texte est-il un nom de personne ? Renvoie le nom, bien écrit, ou null.
   *  libre : marché qui attend un nom (« Buteur »), il peut être tapé en minuscules. */
  function nomDe(s, libre, esport) {
    var c = s.match(/^([^,]+), ?([^,]+)$/);
    if (c) s = c[2] + ' ' + c[1];                                    // « Mbappé, Kylian »
    s = s.replace(/^(\S.*\S) \1$/, '$1');                            // « Jalen Green Jalen Green » : écrit sur deux lignes du ticket
    if (s.length < 2 || s.length > 40 || /[@#€$%&+*=<>!?"«»,_]/.test(s) || (/\d/.test(s) && !esport)) return null;
    var mots = s.split(' '), petit = s === s.toLowerCase();
    if (mots.length > 5 || (petit && !((libre || esport) && mots.length <= 3))) return null;
    if (!petit && !mots.every(function (w) { var x = w.replace(/^['’]/, '').charAt(0); return PARTICULE.test(plat(w)) || x !== x.toLowerCase(); })) return null;
    if (esport) return s;
    return petit || (s === s.toUpperCase() && s.replace(/[\s.'’-]/g, '').length > 3) ? capitales(s) : s;
  }

  /** Le nom d'une équipe connue, et d'aucun joueur connu : « Marseille marque » n'a pas de buteur. */
  function equipeConnue(nom, sport) {
    return !!BK.Noms && !BK.Noms.joueurConnu(nom, sport) && BK.Noms.connus(nom).some(function (x) { return x.genre === 'camp' && x.sport === sport; });
  }

  /**
   * Pari sur un joueur d'un sport d'équipe lu sur un ticket ou dans un tableur
   * (« Buteur » / « Kylian Mbappé », « Points de Victor Wembanyama » / « Plus
   * de 24,5 », « Dupont marqueur d'essai »), ou null. On retire du texte le
   * marché, la ligne et les mots de décor : il doit rester UN nom de personne
   * (et au plus son équipe), ou deux pour un pari sur deux joueurs (paire).
   * Sinon, dans le doute, null. joueurs : des noms dont on sait déjà que ce
   * sont des joueurs, même inconnus du site (js/phrase.js).
   */
  function parsePlayer(market, pick, pa, pb, sport, joueurs) {
    var J = S().info(sport).joueurs, type = null, esport = S().canon(sport) === 'eSport';
    if (!J) return null;
    var brut = (String(market || '').trim() + ' | ' + String(pick || '').trim()).replace(/\s/g, ' ').normalize('NFC'), t = plat(brut);
    // Texte libre sur un joueur, relu dans l'export du site.
    var o = t.match(/^autre pari sur un joueur \| ([^:]+?) ?: ?(.+)$/);
    if (o) {
      var ici = t.indexOf('|') + 2, la = t.indexOf(':', ici);
      return { type: 'p_other', player: brut.slice(ici, la).trim(), texte: brut.slice(la + 1).trim() };
    }
    var mi = false, parle = /\bbuteurs?\b|scorer/.test(t), sp = S().canon(sport), deux;
    if (J.markets.indexOf('p_goalh1') !== -1) ote(PREMIERE, function () { return (mi = true); });
    if (ILLISIBLE.test(t) || (J.markets.indexOf('p_goals') === -1 && PLUSIEURS.test(t))) return null;
    var maj = /[A-Z]{4}/.test(brut) && brut === brut.toUpperCase();
    // « (Real Madrid) » derrière un nom : son équipe, si on la reconnaît à une majuscule.
    brut = brut.replace(/\(/g, '\u0001'); t = t.replace(/\(/g, '\u0001');
    /** Efface ce que rx trouve, à la même place dans les deux textes (si seulement(original) l'accepte). */
    function ote(rx, seulement) {
      t = t.replace(rx, function (m) {
        var i = arguments[arguments.length - 2], vide = m.replace(/[^]/g, '|');
        if (seulement && !seulement(brut.slice(i, i + m.length))) return m;
        brut = brut.slice(0, i) + vide + brut.slice(i + m.length);
        return vide;
      });
    }
    ote(/buts \+ passes/g);                                             // « Points d'un joueur (buts + passes) » au hockey
    deux = J.markets.indexOf('p_goalduo') !== -1 ? paire() : undefined;
    if (deux !== undefined) return deux;
    var ligne = false, court = false;
    Object.keys(SEULS).forEach(function (k) {
      if (J.markets.indexOf(k) !== -1) ote(new RegExp(PLUS_DE + '0\\.5 ?(?=' + SEULS[k] + ')', 'g'), function () { return (ligne = court = true); });
    });
    [MOTS, COURTS].forEach(function (L) {
      for (var i = 0; i < L.length && !type; i++) {
        if (J.markets.indexOf(L[i][0]) !== -1 && L[i][1].test(t)) { type = L[i][0]; o = L[i][1]; if (L === COURTS) { court = true; ligne = ligne || L[i][2]; } }
      }
    });
    if (!type || (mi && type !== 'p_goal')) return null;
    if (mi) type = 'p_goalh1';
    // « ou son remplaçant » : buteur, sinon on ne sait pas de quoi il s'agit.
    if (type === 'p_goalsub' && !/\b(?:buteurs?|marque(?:ra)?|but)\b/.test(t)) return null;
    var mk = { type: type }, compteur = !!JOUEUR[type].unite, libre = !compteur || /\bjoueur\b/.test(t);
    ote(/plus ?\/ ?moins|plus ou moins|over ?\/ ?under|\bo ?\/ ?u\b/g);
    if (type === 'p_reb' || type === 'p_ast') { if (REB_PAS.test(t)) return null; }
    ote(new RegExp(o.source, 'g'));
    if (compteur) {
      var l = sensEtLigne(t);
      // Un joueur ne marque pas 220 points : c'est le total du match.
      if (!l || (type === 'p_pts' && l[1] > 75) || (type === 'p_goals' && l[1] > 30)) return null;
      mk.ou = l[0]; mk.line = l[1];
      ote(new RegExp(l[2].replace(/[.+|]/g, '\\$&'), 'g'));
    } else if (type === 'p_goalsub') ote(/\bbuteurs?\b|\bmarque(?:ra)?(?: (?:au moins )?(?:un|1) but)?\b|\b(?:au moins )?(?:(?:un|1) )?but\b/g);
    else if (/2$/.test(type)) ote(/\b(?:buteurs?|marqueurs?(?: d'(?:un )?essais?| de touchdowns?)?)\b/g);
    ote(DECOR);
    // « points marqués par … », « il marque … » : le verbe, pas le nom « Marques ».
    ote(/\bmarque(?:s|ra|nt)?\b/g, function (x) { return maj || x.charAt(0) === 'm' || /é/i.test(x); });

    var reste = restants(/[|:;)\[\]\/•·]|\s-+\s/, libre, compteur ? mk.line : null), noms = reste && reste.noms, sigles = reste && reste.sigles;
    if (!reste) return null;
    if (!noms.length && sigles.length === 1) noms = sigles;                                   // « KDB »
    // « V. Wembanyama » et « Victor Wembanyama » : le même, écrit deux fois.
    if (noms.length === 2) {
      var n1 = U.normName(noms[0]).split(' '), n2 = U.normName(noms[1]).split(' ');
      if (n1[n1.length - 1] === n2[n2.length - 1] && n1[0].charAt(0) === n2[0].charAt(0)) noms = [noms[0].length >= noms[1].length ? noms[0] : noms[1]];
    }
    if (noms.length !== 1) return null;
    if (court && !(joueurs || []).some(function (x) { return U.normName(x) === U.normName(noms[0]); }) && !(BK.Noms && BK.Noms.joueurConnu(noms[0], S().canon(sport)))) {
      if (ligne || !/\S \S/.test(noms[0]) || brut.indexOf(noms[0]) === -1 || !BK.Noms || BK.Noms.connus(noms[0]).length) return null;
    }
    if (!parle && /^p_goal/.test(type) && equipeConnue(noms[0], sp)) return null;            // « Marseille marque » : l'équipe
    mk.player = noms[0];
    return valid(mk) ? mk : null;

    /** Les noms de personnes qui restent, le texte coupé là où coupe le dit : { noms, sigles }. null : il y reste autre chose. */
    function restants(coupe, libre, ligne) {
      var camps = (U.normName(pa) + ' ' + U.normName(pb)).split(' '), noms = [], sigles = [], rate = false;
      var debut = new RegExp('^' + LIEN, maj ? 'i' : ''), fin = new RegExp(' (?:de|du|des|par|pour|[aà]|au|en|sur)$', maj ? 'i' : '');
      brut.replace(/\u0001/g, '|\u0001').split(coupe).forEach(function (x) {
        var entre = x.charAt(0) === '\u0001';
        x = x.replace(/\u0001/g, '');
        for (var y = null; y !== x;) { y = x; x = x.replace(/^[\s.,'’-]+|[\s,'’-]+$/g, '').replace(debut, '').replace(fin, ''); }
        x = x.replace(/\s+/g, ' ');
        var a = plat(x);
        if (!x || rate || LIENS.test(a)) return;
        if (ligne != null && +a === ligne) return;                       // la ligne, écrite deux fois
        var nom = PAS_UN_NOM.test(plat(x.replace(/^M(?:axi?|AXI?) (?=[A-ZÀ-Þ])/, ''))) ? null : nomDe(x, libre, esport);   // « Max Kilman » : un prénom
        if (!nom) { rate = true; return; }
        var w = U.normName(x).split(' ').filter(function (v) { return v.length > 2; });
        if (w.length && w.every(function (v) { return camps.indexOf(v) !== -1; })) return;      // son équipe
        if (/^[A-Z0-9]{2,4}$/.test(x) && !maj) { sigles.push(x); return; }                        // « (RMA) »
        if (entre && noms.length && x !== x.toLowerCase()) return;                                // « (Stade Toulousain) »
        if (!noms.some(function (n) { return U.normName(n) === U.normName(nom); })) noms.push(nom);
      });
      return rate ? null : { noms: noms, sigles: sigles };
    }
    /**
     * « Combiné buteur : Yamal et Doué », « Dembélé ou Barcola buteur » : deux joueurs, un seul pari. undefined : ce n'en est pas un ; null : c'en
     * est un, qu'on ne sait pas lire. Sans le nom du pari, « et », « ou » le disent, mais seulement entre deux joueurs : « PSG et OM marquent » n'en a pas.
     */
    function paire() {
      var b0 = brut, t0 = t, tous = new RegExp(TOUS_DEUX).test(t), un = new RegExp(UN_DES_DEUX).test(t), sens = null, r, l;
      if (!tous && !un && !ILS_MARQUENT.test(t)) return undefined;
      ote(new RegExp(TOUS_DEUX + '|' + UN_DES_DEUX, 'g'));
      ote(new RegExp(ILS_MARQUENT.source, 'g'));
      ote(DECOR);
      var et = /(?:^|[\s|])et(?=[\s|])|[&+]/.test(t), ou = /(?:^|[\s|])ou(?=[\s|])/.test(t);
      // « Dembélé, Barcola et Doué » : ils sont trois.
      if (!(tous && un) && !(tous && ou) && !(et && ou) && !((et || ou) && (t.match(/,/g) || []).length % 2)) sens = tous ? 'p_goalduo' : un || ou ? 'p_goalany' : et ? 'p_goalduo' : null;
      ote(/(?:^|[\s|])(?:et|ou)(?=[\s|])|[&+]/g);
      // « Combiné buteur : Yamal, Doué » : la virgule sépare ; « Mbappé, Kylian et Dembélé, Ousmane » : elle retourne un nom.
      r = sens && !mi && restants((tous || un) && !et && !ou ? /[|:;,)\[\]\/•·]|\s-+\s/ : /[|:;)\[\]\/•·]|\s-+\s/, true, null);
      l = r && !r.sigles.length ? r.noms : [];
      brut = b0; t = t0;
      var dits = (joueurs || []).map(U.normName);
      var sur = l.length === 2 && !l.some(function (n) { return equipeConnue(n, sp); }) && (tous || un || l.every(function (n) {
        return dits.indexOf(U.normName(n)) !== -1 || (!!BK.Noms && !!BK.Noms.joueurConnu(n, sp)) || (/\S \S/.test(n) && (parle || (!!pa && !!pb)));
      }));
      r = sur ? { type: sens, player: l.join(' & ') } : null;
      return r && valid(r) ? r : tous || un ? null : undefined;
    }
  }

  // Ce que le score ne dit pas : corners, cartons, tirs, essais, rebonds, kills…
  var AUTRE_STAT = /\b(?:corners?|cartons?|tirs?|frappes?|fautes?|hors[- ]jeu|touches|tacles?|passes?|passeurs?|penalt(?:ys?|ies)|essais?|transformations?|drops?|melees?|rebonds?|contres|interceptions?|paniers?|lancers?|(?:3|trois)[- ]?(?:points|pts)|touchdowns?|yards?|sacks?|field goals?|receptions?|hits?|strike ?outs?|home ?runs?|kills?|rounds?|aces?|arrets?|buteurs?|marqueurs?|joueurs?|180s?|centur(?:y|ies)|checkouts?)\b/;
  /** Le libellé parle-t-il d'une autre statistique que le score ? (les noms des camps ne comptent pas : « Las Vegas Aces ») */
  function autreStat(txt, pa, pb, I) {
    var t = txt.replace(/tirs? au but|arrets? de jeu/g, ' ');
    (U.normName(pa) + ' ' + U.normName(pb)).split(' ').forEach(function (w) { if (w.length > 2) t = t.replace(new RegExp('\\b' + w + '\\b', 'g'), ' '); });
    return AUTRE_STAT.test(t) || (I.kind === 'sets' && /\b(?:points?|jeux|legs?)\b/.test(t));
  }

  /** Comment un combat finit, d'après ces mots : 'ko', 'sub', 'dec', 'lim' (KO ou soumission) ; null si rien ou plusieurs ne vont pas ensemble. */
  function finDe(t) {
    var ko = /\bt?ko\b|\bt\.? ?k\.? ?o\b|knock ?-?out/.test(t), sub = /\bsoumission|\bsubmission/.test(t), dec = /\bdecision\b|\baux points\b/.test(t);
    if (/avant la (?:limite|distance|decision)|inside the distance/.test(t)) return 'lim';
    return dec ? (ko || sub ? null : 'dec') : ko && sub ? 'lim' : ko ? 'ko' : sub ? 'sub' : null;
  }
  function sensDe(p) { return /\b(plus|over)\b|\+ de/.test(p) ? 'over' : /\b(moins|under)\b|- de/.test(p) ? 'under' : null; }
  function oui(p) { return /\b(non|no|pas|jamais)\b/.test(p) ? false : /\b(oui|yes)\b/.test(p) ? true : null; }
  /** MMA : la méthode, la décision, le nombre de rounds. */
  /** Les deux camps sont nommés (« Gane bat Aspinall au 2e round ») : on ne sait pas lequel est choisi. */
  function lesDeux(t, pa, pb) {
    var n = ' ' + U.normName(t) + ' ';
    return [pa, pb].every(function (x) { return U.normName(x).split(' ').some(function (w) { return w.length > 1 && !ARTICLE.test(w) && n.indexOf(' ' + w + ' ') !== -1; }); });
  }
  function lireCombat(m, p, pa, pb) {
    var all = m + ' | ' + p, side = teamSide(p.replace(/\b(?:par|aux|avant|la|par la) .*$/, ''), pa, pb), fin = finDe(p) || finDe(m), ou = sensDe(p), o;
    if (/\brounds?\b/.test(all)) {
      var n = P.nombreLu(p), r = P.rang(all, 'round', 5).n;
      // « Round exact » / « 2 » : le chiffre seul.
      if (r === 0 && /round/.test(m) && /^[1-5]$/.test(p.trim())) r = +p.trim();
      if (ou) return n != null && !fin && !side && r === 0 ? { type: 'rounds', ou: ou, line: Math.abs(n) } : null;
      // « Gane au 1er round », « Fin du combat : round 2 ». Avec la méthode, ou « le combat va au 3e round » : à la main.
      if (!r || fin || /\b(?:va|ira|aille|atteint|debut\w*|commence\w*|passe|dure|minutes?|non|pas)\b/.test(all)) return null;
      return side === 'A' || side === 'B' ? { type: 'fight_win_round', side: side, n: r } : side || lesDeux(p, pa, pb) ? null : { type: 'fight_round', n: r };
    }
    if (/\b(?:va|aille|aller|ira|jusqu\w*) (?:a |au |jusqu\w* )?(?:la |une )?(?:distance|decision|bout|limite|terme)|goes? the distance|\bfight to go/.test(all)) {
      o = oui(p);
      if (o == null && !m.trim()) o = !nie(p, pa, pb);                          // « Le combat va à la décision », tout seul
      return o == null || (side && side !== 'X') ? null : { type: 'fight_dec', yes: o };
    }
    if (!fin) return undefined;
    if (side === 'A' || side === 'B') return nie(all, pa, pb) ? null : { type: 'fight_end', side: side, fin: fin };
    // « Méthode de victoire » / « KO/TKO » : sans dire qui gagne.
    return !side && finDe(p) && !/unanime|partagee|majoritaire|split|\b(?:non|pas)\b/.test(p) && (/methode|comment|type de victoire|fin du combat|method/.test(m) || (!m.trim() && /^(?:le )?(?:combat |fin|fini|se termin|termin)/.test(p))) ? { type: 'fight_how', fin: fin } : null;
  }
  /**
   * Les marchés que le score final ne dit pas (mi-temps, corners, cartons, première équipe à marquer) ou qui en font deux
   * d'un coup (« PSG et plus de 2,5 buts »). undefined : ce n'en est pas un ; null : c'en est un, qu'on ne sait pas lire.
   */
  function partie(m, p, pa, pb, I) {
    // « Rounds gagnés », « mi-temps gagnées », « tentatives de soumission » : comptés à part.
    if (GAGNEES.test(m + ' | ' + p) || /\btentatives?\b/.test(m + ' | ' + p)) return null;
    if (I.name === 'MMA') return lireCombat(m, p, pa, pb);
    var all = m + ' | ' + p, side = teamSide(p.replace(/\b(?:a la|en|de la|en premiere|en 1(?:re|ere)) .*$/, ''), pa, pb), mSide = teamSide(m, pa, pb), ou = sensDe(p);
    var camp = side === 'A' || side === 'B' || mSide === 'A' || mSide === 'B', n = P.nombreLu(p), o, parts;
    var mi = /mi-?temps|\bhalf\b|half-?time|\b(?:1re|1ere|premiere|1st) periode|\bht\b/.test(all);
    var quoi = /\bcorners?\b/.test(all) ? 'corners' : /\bcartons?\b|\bcards?\b/.test(all) ? 'cards' : null;
    if (quoi) {
      // Ceux d'une équipe, d'une mi-temps, d'un joueur, le premier, le handicap… : pas le total du match.
      if (mi || camp || /rouge|\bred\b|joueur|handicap|\b(?:1er|premier|dernier|prochain)\b|\bpair|impair|equipe|domicile|exterieur|\bpoints?\b|chaque|resultat|1n2|minute|\d ?min\b/.test(all)) return null;
      return ou && n != null && !motDeTrop(all.replace(/\b(?:corners?|cartons?|cards?|jaunes?|yellow|tires?|distribues?|recus?)\b/g, ' '), pa, pb) ? { type: quoi, ou: ou, line: Math.abs(n) } : null;
    }
    if (mi) {
      // « Essais en 1re mi-temps », « équipe avec le plus de mi-temps gagnées » : ni les points de cette mi-temps, ni son résultat.
      if (autreStat(all, pa, pb, I) || /\b(?:le|most) (?:plus|moins)? ?(?:de |d'|of )?(?!buts?\b|points?\b|goals?\b)(?:mi-?temps|periodes?)\b/.test(all.replace(/\b(?:dans|pendant|durant|apres|sur|a) (?:la|le)\b/g, ' '))) return null;
      if (/mi-?temps ?(?:\/|-|et|&|puis) ?(?:fin|match|temps|resultat)|half ?-?time ?\/ ?full|\bht ?\/ ?ft\b|double resultat/.test(m)) {
        parts = p.split(/\s*\/\s*/);
        if (parts.length !== 2) parts = p.split(/\s+(?:-|&|et|puis)\s+/);
        if (parts.length !== 2) parts = p.split('-');
        parts = parts.map(function (x) { return teamSide(x, pa, pb); });
        return parts.length === 2 && parts[0] && parts[1] ? { type: 'ht_ft', mf: parts[0] + parts[1] } : null;
      }
      // « PSG gagne la 1re mi-temps et le match » : un seul pari sur les deux moments, pas le résultat à la mi-temps.
      o = deuxMoments(enCamps(all, pa, pb));
      if (o != null) return o ? { type: 'ht_ft', mf: o } : null;
      if (/\b(?:2|2e|2nde?|2eme|deux|deuxieme|seconde?|2nd|chaque|quelle|meilleure|both)\b.{0,12}(?:mi-?temps|periode|half)|mi-?temps (?:la plus|avec)|double chance|handicap|score exact|equipes|\bpair|impair|rembourse|marque|gagne au moins|(?:gagne|remporte)(?:nt|r|ra|ront)? une mi-?temps|quart|\d ?min\b/.test(all)) return null;
      if (ou) return n != null && !camp && !motDeTrop(all.replace(/\b(?:mi-?temps|half-?time|half|periode|ht|premiere|1st|1re|1ere)\b/g, ' '), pa, pb) ? { type: 'ht_total', ou: ou, line: Math.abs(n) } : null;
      // « Lakers -3,5 à la mi-temps » : un handicap, pas le résultat (js/precis.js).
      return side && !/\bou\b|\d{2}|\d\.\d|[+-] ?\d|\b(?:ne|pas|aucune?|jamais|perd\w*)\b/.test(p) && !/\b(?:\d|un|deux|trois) (?:buts?|points?)\b|\bavance\b/.test(all) ? { type: 'ht_res', side: side } : null;
    }
    if (I.kind !== 'buts' && I.kind !== 'points') return undefined;
    if (I.name === 'Football' && /\b(?:1ere?|1re|premiere?|first)\b.*\b(?:equipe|team)\b.*(?:marqu|score|but)|\b(?:equipe|team)\b.*(?:marqu|score|inscri).*\b(?:1er|premier|first)\b|\bouvre\w* le score|\b(?:1er|premier) but\b(?!eur)|marque\w* en premier/.test(all)) {
      if (/\d ?min\b|minute|comment|quand/.test(all) || (side && /\b(?:ne|pas)\b/.test(p))) return null;
      o = side || (/\baucun|pas de but|no goal|personne/.test(p) ? 'X' : null);
      return o ? { type: 'first_team', side: o } : null;
    }
    var deux = /(?:2|deux) equipes|\bbtts\b/.test(all), avant = p.replace(/(?:\b(?:et|avec)\b|[+&\/-])? ?\b(?:plus|moins|over|under|les (?:2|deux)|(?:2|deux) equipes|pas de but|btts|oui|non)\b.*$/, ''), qui = teamSide(avant, pa, pb);
    // Sans libellé, « PSG et plus de 2,5 buts » : le « et » dit deux paris en un, pas les buts du PSG.
    var lie = !m.trim() && !!qui && /^(?:et|avec|&)(?=\s)/.test(p.slice(avant.length)) && !/\b(?:ecart|avance|marge|difference)\b/.test(p);
    if (lie || /\b(?:resultat|1n2|1x2|vainqueur|issue)\b/.test(m)) {
      // « PSG ou nul et plus de 1,5 but » : une double chance, pas le 1N2.
      if (deux || (ou && /total|nombre|\bbuts?\b|\bpoints?\b/.test(lie ? p : m))) {
        if (!qui || /\bou\b|double/.test(avant + m)) return null;
        if (deux) { o = /pas de but|ne marquent pas/.test(p) ? false : oui(p); return { type: 'res_btts', side: qui, yes: o == null ? true : o }; }
        return n != null ? { type: 'res_total', side: qui, ou: ou, line: Math.abs(n) } : null;
      }
    }
    return undefined;
  }

  // Ce qu'un total de match peut dire en plus de son chiffre.
  var MOTS_TOTAL = /\b(?:\d+|plus|moins|over|under|de|du|des|dans|sur|au|aux|en|le|la|les|et|total|totaux|nombre|match|rencontre|partie|equipes?|buts?|goals?|points?|pts|jeux|sets?|maps?|frames?|manches?|runs?|rounds?|inscrits?|marques?|prolongations?|prol|incluses?|inclus|comprises?|compris|hors|temps|reglementaire|asiatiques?|cote)\b/g;
  /** Une personne dans ce choix (« Jalen Green + de 24,5 », « J. Green »), qui n'est aucun des deux camps ? Alors ce n'est pas le total du match. */
  function quelquUn(t, pa, pb) {
    var camps = ' ' + U.normName(pa) + ' ' + U.normName(pb) + ' ', rx = /(?:^|[\s(–-])([A-ZÀ-Ý](?:\.|[a-zà-ÿ'’]+(?:-[A-ZÀ-Ý]?[a-zà-ÿ'’]+)?))[\s]?([A-ZÀ-Ý][A-Za-zà-ÿ'’-]{2,})/g, x;
    var neuf = function (w) { w = U.normName(w); return !!w.replace(MOTS_TOTAL, ' ').trim() && !w.split(' ').some(function (y) { return camps.indexOf(' ' + y + ' ') !== -1; }); };
    while ((x = rx.exec(String(t || '')))) { if (neuf(x[2]) && (x[1].length === 2 || neuf(x[1]))) return true; rx.lastIndex = x.index + x[0].length - x[2].length; }
    return false;
  }
  // Ce qui, après un nombre de buts, de points, de corners…, en compte une autre sorte.
  var SORTE = /\b(?:refuse|annule|encaisse|concede|subi|contre|perdu|consecutif|rentrant|different|rate|manque)e?s\b|\b(?:d'affilee|de suite|d'un remplacant|(?:de|des) (?:remplacant|defenseur|attaquant|milieu)\w*|du (?:banc|gardien)|au pied|en cage vide|en (?:superiorite|inferiorite|contre-?attaque)|(?:dans|pendant) les arrets de jeu|dans la raquette|apres la (?:pause|\d)|avant la \d|sur (?:jet|balle)s?|bonus|tentatives?)\b|\b(?:en|pendant|dans|durant) (?:la |les |l')?prolongations?\b(?! (?:comprise|incluse))/;
  var GAGNEES = /\b(?:mi-?temps|periodes?|quart-?temps|manches|rounds|reprises|sets|maps) (?:gagne|remporte)e?s\b/;
  var DECOR_TOTAL = /\b(?:une?|domicile|exterieur|visiteur\w*|receveur\w*|locaux|recevant|alternati\w*|principal\w*|supplementaires?|reguliers?|complet|entier|final\w*|officiel\w*|global\w*|cumules?|sans|avec|pour|par|son|ses|leurs?|live|direct|score\w*|lignes?|parmi|cette|ces|pari|paris|tous|toutes?|entre|lors|pendant|durant|avant|apres|oui|non|yes|option|marche|choix|mi|mt|1n2|minutes?|min|cours|fin|debut|combine\w*|ensemble|realises?|reussis?|obtenus?|accordes?|disputee?s?|jouee?s?|gagnee?s?|remportee?s?|the|and|or|of|in|for|team|both|full|time|game|regular|including|incl|overtime)\b/g;
  /** Un mot que rien n'explique à côté d'un total (« buts refusés », « points au pied », « à la 1re manche ») : ce n'est pas celui du match. */
  function motDeTrop(t, pa, pb) {
    t = sansNoms(t, pa || '', pb || '');
    if (/\b(?:en|pendant|dans|durant) (?:la |les |l')?(?:prolongations?|overtime)\b/.test(t) && !/\b(?:compris|inclu|hors)/.test(t)) return true;
    if (GAGNEES.test(t)) return true;
    return t.replace(MOTS_TOTAL, ' ').replace(DECOR_TOTAL, ' ').split(/[^a-z0-9]+/).some(function (w) { return w.length > 2; });
  }
  /** « Nombre de poteaux », « plus de 2,5 dribbles », « buts de la tête » : ce n'est pas le nombre de buts du match. t : sans les noms des équipes. */
  function autreCompte(t) {
    var rx = /(?:\b(?:nombre|nb|total|totaux)|\b(?:plus|moins) (?:de )?\d[\d.]*)(?: total| exact)?(?: de(?!s? (?:la|l'))| des| d')? ?([a-z]{4,})/g, x;
    if (/\bbuts? (?:contre (?:son|leur) camp|csc|(?:de|sur|par|dans|pour) (?:la tete|penalt\w+|corners?|coups? francs?|chaque|chacun\w*|loin)|(?:hors|en dehors) de la surface)\b/.test(t)) return true;
    while ((x = rx.exec(t))) if (x[1].replace(MOTS_TOTAL, '').replace(/^(?:domicile|exterieur|visiteur\w*|receveur\w*|locaux|alternati\w*|principal\w*|supplementaires?|sans|avec|pour|par|leur|live|score|ligne|ecart|parmi|cette|pari|over|under|mi|tous|toutes?|entre|jusqu|lors|pendant|durant|avant|apres|oui)$/, '')) return true;
    return false;
  }
  // Une équipe et l'un de ces mots, sans libellé de marché : le pari n'est pas « elle gagne ».
  var PAS_GAGNE = /\b(?:encaisse\w*|marque\w*|mene\w*|ouvre\w*|perd\w*|ne|n'\w+|pas|sans|jamais|aucun\w*|buts?|points?|jeux|sets?|corners?|cartons?|tirs?|penalt\w+|expuls\w+|premiere?s?|1ere?|1er|dernier\w*|au moins|exact\w*|qualifi\w+|elimin\w+|champion\w*|titre|podium|releg\w+|descend\w*|monte\w*|invaincu\w*|clean ?sheet|meilleur\w*|plus|moins|over|under|pair|impair|handicap|ecart|mi-?temps|quart-?temps|periode|prolongations?|par|homme|mvp|remont\w*|attein\w*|nombre|aces?|breaks?|serv\w*|double faute|attaque|defense|engage\w*|remplac\w*|course|record|minutes?|trophee|coupe|possession|passes?|passeurs?|arrets?|fautes?|hors-?jeu|touches?|melees?|essais?|penalites?|transformations?|poteau|barre|double|triple|series?|chaque|apres|avant|etant|equipe|prolifique|entraineur|coach|titulaire|capitaine|abandon\w*|disqualifi\w*|finales?|demi-?finales?|groupe|poule|saison|classement|meilleure)\b/;
  /**
   * Libellés de bookmaker → marché structuré pour un sport À SCORE (football,
   * basket, hockey, volley…), ou null. Même règle : dans le doute, null.
   */
  function parseTeam(market, pick, pa, pb, sport) {
    market = String(market || ''); pick = String(pick || '');
    var I = S().info(sport), m = low(market), brut = low(pick), p = P.seuils(brut), all = m + ' | ' + p, a_part = partie(m, p, pa, pb, I), precis;
    // Une 2e mi-temps, un quart-temps, un écart, une qualification, les corners d'une équipe… : js/precis.js.
    if (!a_part || !valid(a_part)) { precis = P.lireEquipes(m, brut, market, pick, pa, pb, I); if (precis !== undefined) a_part = precis; }
    if (a_part !== undefined) return a_part && I.markets.indexOf(a_part.type) !== -1 && valid(a_part) ? a_part : null;
    // Marché d'une partie du match (mi-temps, période, quart-temps, 1er set,
    // map 2…) : le score final ne le règle pas → réglage à la main.
    if (/mi-?temps|half|periode|quart-?temps|\bquart\b|\bq[1-4]\b|\b(1er|2e|premier|second|1st|2nd)\b.*\b(set|map|manche|period)|\b(set|map|manche|frame) \d|prolongation seule|tirs au but seul/.test(m)) return null;
    // Corners, cartons, tirs, essais, points d'un joueur… : pas le score du match.
    if (autreStat(all, pa, pb, I)) return null;
    var side = teamSide(pick, pa, pb), mSide = teamSide(market, pa, pb);
    var ou = /\b(plus|over)\b|\+ de/.test(p) ? 'over' : /\b(moins|under)\b|- de/.test(p) ? 'under' : null;
    var res = null;

    if (/(?:2|deux) equipes (marquent|marqueront|vont marquer)|both teams to score|\bbtts\b|chaque equipe marque/.test(all)) {
      var yes = /\b(oui|yes)\b/.test(p) ? true : /\b(non|no)\b/.test(p) ? false : null;
      // Le pick EST la phrase (« Les deux équipes marquent ») : oui.
      if (yes == null && /(?:2|deux) equipes (marquent|marqueront|vont marquer)|both teams to score|chaque equipe marque/.test(p) && !/\b(?:resultat|1n2|vainqueur|double chance)\b/.test(p)) yes = true;
      if (yes != null) res = { type: 'btts', yes: yes };
    } else if (/double chance/.test(m)) {
      var q = p.replace(/\s/g, ''), dc = null;
      if (/^(1x|1n)$/.test(q)) dc = '1X'; else if (/^(x2|n2)$/.test(q)) dc = 'X2'; else if (q === '12') dc = '12';
      else {
        var parts = p.split(/\bou\b|\/|\bor\b/).map(function (x) { return teamSide(x, pa, pb); });
        if (parts.length === 2 && parts[0] && parts[1]) {
          var k = parts.slice().sort().join('');
          dc = k === 'AX' ? '1X' : k === 'BX' ? 'X2' : k === 'AB' ? '12' : null;
        }
      }
      if (dc) res = { type: 'dc', dc: dc };
    } else if (/rembourse si (match )?nul|draw no bet|\bdnb\b|nul rembourse/.test(m)) {
      if (side === 'A' || side === 'B') res = { type: 'dnb', side: side };
    } else if (/score exact|resultat exact|correct score|score final/.test(m)) {
      var sm = p.match(/\b(\d{1,3})\s*[-:]\s*(\d{1,3})\b/);
      if (sm) res = { type: 'score', score: (+sm[1]) + '-' + (+sm[2]) };
    } else if (/\b(pair|impair)\b|odd\/even|odd or even/.test(all)) {
      var impair = /\bimpair\b|\bodd\b/.test(p), par = impair === /\bpair\b|\beven\b/.test(p) ? null : impair ? 'odd' : 'even';
      if (par) res = { type: 'odd_even', par: par };
    } else if (/\bmarges?\b|\becart\b.*\bvictoire|victoire\b.*\becart\b/.test(all) || (/\becart\b/.test(all) && /\b\d{1,2} ?(?:-|a|et) ?\d{1,2}\b(?![.,]\d)|\d ?(?:\+|ou plus|et plus)/.test(p))) {
      return null;
    } else if (/handicap|ecart|spread|run line|puck line/.test(m)) {
      var line = firstNumber(p, true);
      if (line == null) line = firstNumber(m, true);
      var hs = teamSide(p.replace(/\bnul\b/, ''), pa, pb), isX = /\bnul\b|\bdraw\b|^x\b/.test(p);
      if (line != null && (hs === 'A' || hs === 'B' || isX)) {
        if (I.draw && !/asiatique|asian/.test(m) && Math.round(line) === line) {
          // « OM (+1) » : la ligne est donnée pour B ; on la porte sur A.
          res = { type: 'hcp3', side: isX ? 'X' : hs, line: hs === 'B' && !isX ? -line : line };
        } else if (!isX) res = { type: 'hcp', side: hs, line: line };
      }
    } else if (ou && (/total|totaux|nombre|buts|points|plus(?: de)? ?\/ ?moins|over ?\/ ?under|o\/u|sets|maps|frames|manches/.test(m) || /buts?|points?|sets?|maps?|frames?/.test(p) || !m.trim())) {
      if (autreCompte(sansNoms(all, pa, pb)) || motDeTrop(all, pa, pb)) return null;
      // Au foot, au hockey, au hand, on compte des buts : « points » est autre chose (ceux d'un joueur, du championnat).
      if (I.unit[1] === 'buts' && I.name !== 'Autre' && /\b(?:points?|pts)\b/.test(all) && !/\b(?:buts?|goals?)\b/.test(all)) return null;
      var ln = P.nombreLu(p);
      if (ln == null) ln = P.nombreLu(m);
      var who = mSide === 'A' || mSide === 'B' ? mSide : (side === 'A' || side === 'B') ? side : null;
      // Sans libellé, « Victor Wembanyama + de 3,5 » : un nom qui n'est pas un camp, donc pas le total du match.
      if (!m.trim() && U.normName(p).replace(MOTS_TOTAL, ' ').split(' ').some(function (w) { return w.length > 2 && (' ' + U.normName(pa) + ' ' + U.normName(pb) + ' ').indexOf(' ' + w + ' ') === -1; })) return null;
      if (m.trim() && !who && quelquUn(pick, pa, pb)) return null;
      // Au basket, un match dépasse toujours 75 points et une équipe 40 : au-dessous, c'est un joueur ou un quart-temps, à dire à la main.
      if (ln != null && I.name === 'Basketball' && Math.abs(ln) < (who ? 40 : 75)) return null;
      // « Points de l'équipe à domicile » sans son nom : ce n'est pas le total du match.
      if (ln != null && (who || !/\bequipe\b|domicile|exterieur|visiteur/.test(all))) res = who ? { type: 'team_total', side: who, ou: ou, line: Math.abs(ln) } : { type: 'total', ou: ou, line: Math.abs(ln) };
    } else if (/1n2|1x2|resultat( du match| final)?|temps reglementaire/.test(m)) {
      if (ailleursQueLeMatch(m, p, pa, pb)) return null;
      // 1N2 explicite. Hockey : temps réglementaire ; boxe : nul possible.
      if (I.draw && side) res = { type: 'res', side: side };
      else if (!I.draw && (side === 'A' || side === 'B')) res = { type: 'winner', side: side };
    } else if (/vainqueur|gagnant|victoire|match winner|winner|moneyline|qui (va )?gagne|face[- ]a[- ]face/.test(m)) {
      if (ailleursQueLeMatch(m, p, pa, pb)) return null;
      // « Vainqueur » sans nul : prolongations comprises (basket, hockey…),
      // nul remboursé (MMA, boxe). Foot, rugby, handball : gagné ou perdu dans
      // le temps réglementaire, et un nul se vérifie sur le ticket (win_match).
      if (side === 'A' || side === 'B') res = { type: !I.draw || I.ot || I.name === 'Boxe' ? 'winner' : 'win_match', side: side };
    } else if (!m.trim()) {
      // Pas de libellé de marché : le pick seul (tableur importé, ticket lu).
      // « PSG ou OM marque » : un but de l'un ou de l'autre, pas une double chance.
      var dcx = I.draw && !/\b(?:marque\w*|buts?)\b/.test(sansNoms(p, pa, pb)) ? dcDe(p, pa, pb) : null, hl = firstNumber(p, true), hsd = teamSide(p, pa, pb);
      if (dcx) res = { type: 'dc', dc: dcx, deduced: true };
      // « PSG ne marque pas » : moins de 0,5 but pour lui.
      else if (I.kind === 'buts' && (hsd === 'A' || hsd === 'B') && /^\W*(?:l['ea]s? ?)?ne marque(?:ra|nt)? (?:pas(?: (?:de |un |le moindre )?buts?)?|aucun but)(?: dans le match)?\W*$/.test(sansNoms(p, pa, pb).replace(/\s+/g, ' ').trim())) res = { type: 'team_total', side: hsd, ou: 'under', line: 0.5 };
      // « PSG marque », « PSG marque un but » : au moins un.
      else if (I.kind === 'buts' && (hsd === 'A' || hsd === 'B') && /^\W*(?:l['ea]s? ?)?marque(?:ra|nt|ront)?(?: (?:un|1|le moindre) but)?(?: (?:dans|pendant) (?:le match|la rencontre))?\W*$/.test(sansNoms(p, pa, pb).replace(/\s+/g, ' ').trim())) res = { type: 'team_total', side: hsd, ou: 'over', line: 0.5 };
      // « PSG ou nul » sans nul possible, « A / B », « PSG encaisse un but », « PSG champion »… : on ne devine pas.
      else if (/\bou\b|\/|\bor\b/.test(p) || PAS_GAGNE.test(sansNoms(p, pa, pb)) || ailleursQueLeMatch('', p, pa, pb)) res = null;
      // « Toulouse -7,5 » : handicap ; demi-point seulement (pas d'égalité
      // possible, européen et asiatique se règlent pareil).
      else if (hl != null && (hsd === 'A' || hsd === 'B') && Math.abs(hl % 1) === 0.5) res = { type: 'hcp', side: hsd, line: hl, deduced: true };
      // Le pick nomme un camp (ou « 1 », « 2 » du 1N2) : vainqueur (1N2 si nul possible).
      else {
        var cs = /^[12]$/.test(p.trim()) ? (p.trim() === '1' ? 'A' : 'B') : !/\d/.test(p.replace(/\b\d{1,3}[.,]\d{2}\b/g, '')) ? side : null;
        if (cs && I.draw) res = { type: 'res', side: cs, deduced: true };
        else if (cs && cs !== 'X') res = { type: 'winner', side: cs, deduced: true };
      }
    }
    return res && I.markets.indexOf(res.type) !== -1 && valid(res) ? res : null;
  }

  /** « Vainqueur du tournoi », « Vainqueur après avoir perdu un set », « Vainqueur : Lyon ne gagne pas » : pas « il gagne le match ». Le choix compte aussi, sans les noms. */
  function ailleursQueLeMatch(m, p, pa, pb) {
    var suite = sansNoms(p, pa, pb), t = m + ' ' + suite;
    return pasLeMatch(m) || pasLeMatch(suite) || nie(p, pa, pb) || /\b(?:apres (?:avoir|etre)|remont\w*|en etant|mene[es]?|menant|chaque|a un moment|tous les|toutes les|homme du|mvp)\b/.test(t);
  }
  /** « PSG perd », « Sinner ne gagne pas » : le contraire de ce que dit le nom. */
  function nie(p, pa, pb) { return /\b(?:ne|n'\w+|pas|perd\w*|jamais|aucune?)\b/.test(sansNoms(p, pa, pb)); }
  /** Le texte à plat, sans les mots des deux noms. */
  function sansNoms(p, pa, pb) {
    U.normName(pa + ' ' + pb).split(' ').forEach(function (w) { if (w.length > 1) p = p.replace(new RegExp('(^|[^a-z0-9])' + w + '(?![a-z0-9])', 'g'), '$1 '); });
    return p;
  }
  // « Prochain but », « reste du match », « à la 10e minute » : aucun résultat ne le dit. (« 90 min » est le temps réglementaire.)
  var AILLEURS = /\bprochaine?s?\b(?! tour)|\brestes? (?:du|de la|de) |\btemps restant|\btemps additionnel|\bpremieres minutes|\bcourse (?:a|aux) \d|\bpar (?:mi-?temps|quart(?:-?temps)?|periode|tiers(?:-?temps)?|set|jeu|manche|round)\b|\brest of (?:the )?(?:match|game)|\bnext (?:goal|team|corner|point|game|set)|\brace to\b|\b(?!(?:40|48|60|80|90) ?(?:min|'))\d{1,3}(?:re|ere|er|e|eme)? ?(?:min\b|minutes?\b|')/;
  var REPONSE = /^\W*(?:oui|non|yes|no)\W*$/;
  /** « Lyon marque plus de 1,5 but » / « Non » : le contraire. Deux conditions en une, un camp : pas de contraire simple. */
  function contraire(mk) {
    if (/^(?:res_|dc_|btts_total)/.test(mk.type)) return null;
    return mk.yes != null ? Object.assign({}, mk, { yes: !mk.yes }) : mk.ou ? Object.assign({}, mk, { ou: mk.ou === 'over' ? 'under' : 'over' }) : null;
  }
  /**
   * La réponse (« Oui », « Non ») à côté d'un marché. Lu tel quel, il peut perdre une partie de ce qu'il dit
   * (« Les 2 équipes marquent et plus de 2,5 buts », « Gane gagne au 1er round ») : alors on lit la phrase, puis la réponse.
   */
  function repondre(market, pick, pa, pb, sport) {
    var m = low(market), direct = lireLibelle(market, pick, pa, pb, sport), n = /\b(?:plus|moins) de (\d+(?:\.\d+)?)/.exec(P.seuils(m)), camp = teamSide(market, pa, pb), seul;
    // « Pas de carton rouge : oui », « Sinner perd un set : non » : la phrase d'abord, la réponse ensuite.
    if (direct && !nie(m, pa || '', pb || '') && !(n && direct.line !== +n[1] && !(+n[1] === 0.5 && direct.yes != null)) && !((camp === 'A' || camp === 'B') && !direct.side)) return direct;
    seul = lireLibelle('', market, pa, pb, sport);
    if (!seul || (seul.deduced && seul.side !== 'X')) return null;
    if (seul.deduced) { seul = Object.assign({}, seul); delete seul.deduced; }  // « Match nul : oui »
    seul = sansRendu(seul);
    return /non?\b/.test(low(pick)) ? contraire(seul) : seul;
  }
  /** « Plus de 2 buts : oui » : trois au moins, rien n'est remboursé. */
  function sansRendu(mk) { return mk.ou && Math.round(mk.line) === mk.line ? Object.assign({}, mk, { line: mk.line + (mk.ou === 'over' ? 0.5 : -0.5) }) : mk; }
  // « Plus de 4,5 corners : non », d'une traite : le pari, puis sa réponse. Un « non » dont la lecture ne fait rien donnerait le pari inverse.
  var FIN_NON = /^(.*[a-z0-9à-ÿ)].*?)\s*(?:[:,|-]\s*)?(?:^|[^a-z0-9à-ÿ])non\W*$/i;
  function avecSonNon(market, pick, pa, pb, sport) {
    var n = FIN_NON.exec(String(pick || '')), mk, sans;
    if (n && !String(market || '').trim()) return repondre(n[1], 'non', pa, pb, sport);
    mk = lireLibelle(market, pick, pa, pb, sport); sans = mk && n && lireLibelle(market, n[1], pa, pb, sport);
    return sans && JSON.stringify(sans) === JSON.stringify(mk) ? contraire(sansRendu(mk)) : mk;
  }
  /** Lecture d'un libellé pour n'importe quel sport (tennis : parse). */
  function parseAny(market, pick, pa, pb, sport) {
    var plein = !!String(market || '').trim() && !!String(pick || '').trim();
    // « Non » au-dessus de « Penalty dans le match » : le choix, puis le marché.
    if (plein && REPONSE.test(low(market))) return repondre(pick, market, pa, pb, sport);
    return plein && REPONSE.test(low(pick)) ? repondre(market, pick, pa, pb, sport) : avecSonNon(market, pick, pa, pb, sport);
  }
  /**
   * Un pari écrit en toutes lettres (« Autre marché ») que le site sait lire : le même que par le menu, il se règle tout seul.
   * camps : les deux du match. null : pas sûr de tout comprendre, le texte reste tel quel et l'abonné règle d'un geste.
   */
  function relire(market, pick, camps, sport) {
    var m = String(market || '').trim(), p = String(pick || '').trim(), mk;
    if (!camps || !camps[0] || !camps[1] || !sport || sport === 'Autre' || !(m || p) || m === LABEL.other) return null;
    // « 3 ou plus », tout seul : de quoi ?
    if (!/[a-z]{3}/.test(low(m + ' ' + p).replace(/\b(?:plus|moins|over|under)\b/g, ' '))) return null;
    mk = abri(parseAny)(p ? m : '', p || m, camps[0], camps[1], sport);
    return mk && !mk.deduced && mk.type !== 'other' && valid(mk) ? mk : null;
  }
  function lireLibelle(market, pick, pa, pb, sport) {
    var multi = P.lireMulti(low(market), low(pick), low(pa), S().info(sport || 'Autre'));   // « 6 matchs de Ligue 2 » : jamais le total d'un seul
    if (multi !== undefined) return multi;
    if (AILLEURS.test(sansNoms(low(market) + ' | ' + low(pick), pa || '', pb || ''))) return null;
    var tennis = S().kind(sport || 'Autre') === 'tennis', c = String(market || '').trim() ? null : couper(pick, pa, pb, sport || 'Autre');
    function lire(m, p) { return tennis ? parse(m, p, pa, pb) : parsePlayer(m, p, pa, pb, sport) || parseTeam(m, p, pa, pb, sport); }
    var r = c && lire(c[0], c[1]), d = !r && !String(market || '').trim() ? /^([^:]*[a-zà-ÿ][^:]*):(?!\d)\s*(\S.*)$/i.exec(String(pick || '')) : null;
    // « Vainqueur du match : Lyon » dans une seule case ; « Podium : Lyon » : un marché inconnu, pas « Lyon gagne ».
    if (d && !SIMPLES.test(low(d[1]))) { r = lire(d[1], d[2]); if (!r) { r = lire(market, pick); if (r && r.deduced) r = null; } }
    return r || (d && !SIMPLES.test(low(d[1])) ? null : lire(market, pick));
  }
  // Devant « : », ces mots ne disent rien du pari.
  var SIMPLES = /^\W*(?:simple|pari|prono(?:stic)?|choix|pick|selection|ticket|ml)\W*$/;
  /** Les noms des marchés du site dans ce sport, à plat, les plus longs d'abord. */
  var INTITULES = {};
  function intitules(sport) {
    if (!INTITULES[sport]) {
      var vus = {};
      S().info(sport).markets.forEach(function (t) {
        if (t === 'other' || JOUEUR[t]) return;
        (P.est(t) ? P.variantes(t, sport).map(function (mk) { return P.dire(mk, 'A', 'B', sport)[0]; }) : [label(t, sport)]).forEach(function (x) { vus[plat(x).replace(/\s/g, ' ')] = true; });
      });
      INTITULES[sport] = Object.keys(vus).sort(function (x, y) { return y.length - x.length; });
    }
    return INTITULES[sport];
  }
  // Ce par quoi un choix commence, quand rien ne le sépare du nom du marché. Le nom d'un camp aussi.
  var CHOIX = /^(?:(?:plus|moins)\b|over\b|under\b|oui\b|non\b|pair\b|impair\b|(?:match )?nul\b|egalite\b|autant\b|aucun|pas de\b|par\b|les (?:deux|2)\b|[+-]? ?\d|1x\b|x2\b|aux points\b|avant la limite\b|t?ko\b|soumission\b|decision\b)/;
  /** « Vainqueur du 2e set Sinner », « Double chance : Lyon ou nul » : le nom d'un marché puis le choix, d'une traite. Rend [marché, choix], ou null. */
  function couper(texte, pa, pb, sport) {
    var t = plat(String(texte || '').trim()).replace(/\s/g, ' '), camps = ' ' + U.normName(pa) + ' ' + U.normName(pb) + ' ', r = null;
    intitules(sport).some(function (x) {
      if (t.indexOf(x) !== 0 || /^[a-z0-9]/.test(t.slice(x.length))) return false;
      var sep = /^ *(?:[:|]|-(?= ))? */.exec(t.slice(x.length))[0], choix = t.slice(x.length + sep.length);
      var mot = U.normName(choix).split(' ').filter(function (w) { return !ARTICLE.test(w); })[0] || '';
      if (choix && (/[:|-]/.test(sep) || CHOIX.test(choix) || (mot.length > 1 && camps.indexOf(' ' + mot + ' ') !== -1))) r = [x, choix];
      return true;
    });
    return r;
  }

  /* ── Le chiffre d'un nom n'est jamais celui du pari ────────────────────────
     « 76ers : plus de 110,5 points » se lisait 76. Le temps de la lecture, les
     chiffres des deux noms s'écrivent en lettres, partout pareil. Et « Bourg-de-
     Péage » n'est pas « moins de ». */
  var EN_LETTRES = ['zo', 'zu', 'zd', 'zt', 'zq', 'zc', 'zs', 'zp', 'zh', 'zn'];
  function enLettres(w) { return w.replace(/-(de)(?![a-zà-ÿ])-?/gi, ' $1 ').replace(/\d/g, function (c) { return EN_LETTRES[c]; }); }
  /** Ce qui porte un chiffre dans ces noms : « 76ers », « Schalke 04 », « 1. FC » (un nombre seul ne se reconnaît qu'avec le mot d'à côté). */
  function chiffresDe(noms) {
    var l = [];
    noms.forEach(function (n) {
      var mots = String(n || '').trim().split(/\s+/);
      mots.forEach(function (w, i) {
        if (!/\d|-de(?![a-zà-ÿ])/i.test(w)) return;
        if (/[a-zà-ÿ]/i.test(w)) l.push(w);
        else { if (i) l.push(mots[i - 1] + ' ' + w); if (mots[i + 1]) l.push(w + ' ' + mots[i + 1]); }
      });
    });
    return l.map(function (w) {
      return { dit: w, rx: new RegExp('(^|[^a-z0-9à-ÿ])(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') + ')(?![a-z0-9à-ÿ]|[.,]\\d)', 'gi') };
    });
  }
  /** Le même lecteur, à l'abri des chiffres des noms. */
  function abri(lire) {
    return function (market, pick, pa, pb, sport, joueurs) {
      var c = S().matchs(pa) ? [] : chiffresDe([pa, pb]), mk;      // « 6 matchs de Ligue 2 » n'est pas un nom : ses chiffres comptent
      function net(t) { return t == null ? t : c.reduce(function (x, y) { return x.replace(y.rx, function (z, av, w) { return av + enLettres(w); }); }, String(t)); }
      if (!c.length) return lire(market, pick, pa, pb, sport, joueurs);
      mk = lire(net(market), net(pick), net(pa), net(pb), sport, joueurs);
      if (mk && mk.player) c.forEach(function (y) { mk.player = mk.player.split(enLettres(y.dit)).join(y.dit); });
      return mk;
    };
  }

  BK.Markets = {
    groupe: groupe, TYPES: TYPES, LABEL: LABEL, NEEDS: NEEDS, SCORES: SCORES, FINS: FINS, releve: releve,
    valid: valid, seul: seul, describe: describe, label: label, typesFor: typesFor, parse: abri(parse), parseTeam: abri(parseTeam),
    parseAny: abri(parseAny), relire: relire, sideOf: sideOf, teamSide: teamSide, signed: signed, flip: flip, deuxMoments: deuxMoments,
    JOUEUR: JOUEUR, A_DEUX: new RegExp(TOUS_DEUX + '|' + UN_DES_DEUX), surJoueur: surJoueur, duo: duo, joueurs: joueurs, nommes: nommes, horsScore: horsScore, parsePlayer: abri(parsePlayer), question: question, constat: constat,
    cleJoueur: cleJoueur, motsNom: motsNom, nomsJoueurs: nomsJoueurs, abrege: abrege, plat: plat, sansNoms: sansNoms, aPart: function (t) { return A_PART.test(t) || SORTE.test(t) || GAGNEES.test(t); }
  };
})(window.BK = window.BK || {});
