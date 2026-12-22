/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — données d'EXEMPLE pour les visiteurs (BK.Demo)

   Fictives, signalées comme telles à l'écran (« Exemple — données fictives »),
   jamais enregistrées. Deux mois d'un parieur TOUS SPORTS : football, tennis,
   basket, rugby, hockey, MMA, des paris sur des joueurs, des combinés, un
   cash-out, une cote boostée, du live. Les paris tous sports sont réglés par
   leur score (ou par ce qu'a fait le joueur), par le moteur du site lui-même
   (BK.Settle) : chaque issue est cohérente avec le score affiché.

   Le profil est volontairement MODESTE (yield de quelques %, un creux d'une
   dizaine de %) : c'est un exemple de l'outil, pas une promesse. Les paris
   tennis portent la photo du match MatchUp (ce que Premium ajoute), et le
   segment « dans le sens de la value MatchUp » ne compte que 3 paris, donc
   aucun pourcentage n'est affiché : une démo ne fabrique pas de track record.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U;

  /* ── Tennis, depuis le programme MatchUp ──────────────────────────────── */
  // [joueur A, joueur B, tournoi, surface, salle, circuit, style A, style B, pays]
  // Sinner et Humbert reviennent : un vrai parieur a ses joueurs (« Tes préférés »).
  var MATCHS = [
    ['Jannik Sinner', 'Alexander Zverev', 'Rolex Paris Masters', 'Hard', true, 'ATP', 'Attaquant de Fond (Power)', 'Big Server + Baseliner', 'FRA'],
    ['Jannik Sinner', 'Taylor Fritz', 'Rolex Paris Masters', 'Hard', true, 'ATP', 'Attaquant de Fond (Power)', 'Big Server', 'FRA'],
    ['Arthur Fils', 'Holger Rune', 'Swiss Indoors Basel', 'Hard', true, 'ATP', 'Attaquant de Fond (Power)', 'Attaquant Irrégulier', 'SUI'],
    ['Ugo Humbert', 'Alex de Minaur', 'Erste Bank Open - Vienna', 'Hard', true, 'ATP', 'Attaquant de Fond (Power)', 'Counter Puncher Offensif', 'AUT'],
    ['Ugo Humbert', 'Lorenzo Musetti', 'Swiss Indoors Basel', 'Hard', true, 'ATP', 'Attaquant de Fond (Power)', 'Attaquant de Fond (Lift)', 'SUI'],
    ['Aryna Sabalenka', 'Coco Gauff', 'WTA Finals - Riyadh', 'Hard', true, 'WTA', 'Attaquante de Fond (Plat)', 'Contre-Attaquante', 'KSA'],
    ['Iga Swiatek', 'Elena Rybakina', 'WTA Finals - Riyadh', 'Hard', true, 'WTA', 'Attaquante de Fond (Lift)', 'Serveuse-Puncheuse', 'KSA'],
    ['Mirra Andreeva', 'Jessica Pegula', 'Ningbo Open - Ningbo', 'Hard', false, 'WTA', 'Solide Polyvalente', 'Contre-Attaquante', 'CHN'],
    ['Valentin Royer', 'Luca Van Assche', 'Brest Challenger', 'Hard', true, 'CH', 'Solide Offensif Core', 'Counter Puncher Offensif', 'FRA'],
    ['Titouan Droguet', 'Harold Mayot', 'Roanne Challenger', 'Hard', true, 'CH', 'Big Server', 'Solide Offensif Retourneur', 'FRA'],
    ['Thiago Agustin Tirante', 'Camilo Ugo Carabelli', 'Lima Challenger', 'Clay', false, 'CH', 'Pur Terrien', 'Solide Défensif', 'PER']
  ];
  var BOOKS = ['Winamax', 'Betclic', 'Unibet', 'PMU', 'ParionsSport'];

  // [jour, match, marché, cote, mise, issue W/L/V (null : à venir), value 'pour'|'contre'|null]
  var TENNIS = [
    [-56, 0, { type: 'winner', side: 'A' }, 1.62, 20, 'W'], [-51, 5, { type: 'winner', side: 'B' }, 2.45, 10, 'L', 'pour'],
    [-47, 8, { type: 'winner', side: 'A' }, 1.85, 15, 'W'], [-44, 2, { type: 'games_ou', ou: 'over', line: 22.5 }, 1.80, 10, 'L'],
    [-40, 10, { type: 'winner', side: 'B' }, 2.10, 10, 'W', 'pour'], [-34, 3, { type: 'set1', side: 'A' }, 1.70, 10, 'L'],
    [-30, 1, { type: 'games_hcp', side: 'A', line: -3.5 }, 1.90, 15, 'L'], [-24, 6, { type: 'games_hcp', side: 'B', line: 4.5 }, 1.80, 15, 'W'],
    [-19, 4, { type: 'winner', side: 'A' }, 2.60, 10, 'L', 'contre'], [-13, 7, { type: 'winner', side: 'B' }, 2.20, 10, 'L'],
    [-7, 9, { type: 'games_ou', ou: 'under', line: 21.5 }, 1.75, 10, 'V'], [-3, 2, { type: 'winner', side: 'B' }, 3.10, 10, 'W', 'pour'],
    [0, 0, { type: 'winner', side: 'A' }, 1.55, 20, null], [1, 6, { type: 'games_ou', ou: 'over', line: 21.5 }, 1.82, 10, null]
  ];

  /* ── Tous sports : saisis à la main ou par capture, réglés par le score ── */
  // score : « 2-1 » ; égalité tranchée en prolongation / aux tirs au but : « 3-3 A » ;
  // duel (MMA…) : « A », « B » ou « X » (nul) ; null : match à venir.
  // o : clôture (cote de clôture), live, boost (cote d'origine), cash (montant
  // encaissé), capture (ajouté par capture d'écran), joueur (pari sur un joueur :
  // ce qu'il a fait, {oui} ou {n}).
  // [jour, sport, compétition, événement, score, marché, cote, mise, bookmaker, o]
  var DEMBELE = 'Ousmane Dembélé', WEMBY = 'Victor Wembanyama';
  var AUTRES = [
    [-58, 'Football', 'Ligue 1', 'Paris Saint-Germain - Lyon', '3-1', { type: 'res', side: 'A' }, 1.55, 20, 'Winamax', { cloture: 1.50 }],
    [-58, 'Football', 'Ligue 1', 'Paris Saint-Germain - Lyon', '3-1', { type: 'p_sot', player: DEMBELE, ou: 'over', line: 1.5 }, 1.90, 5, 'Betclic', { joueur: { n: 1 } }],
    [-57, 'Football', 'Premier League', 'Arsenal - Chelsea', '1-1', { type: 'total', ou: 'over', line: 2.5 }, 1.85, 10, 'Betclic', { cloture: 1.92, capture: 1 }],
    [-55, 'Basketball', 'NBA', 'Boston Celtics - Milwaukee Bucks', '118-109', { type: 'winner', side: 'A' }, 1.60, 15, 'Unibet', { cloture: 1.55 }],
    [-54, 'Football', 'Ligue des champions', 'Inter Milan - FC Barcelone', '2-2', { type: 'btts', yes: true }, 1.70, 15, 'Winamax', { cloture: 1.66 }],
    [-52, 'Rugby', 'Top 14', 'Toulouse - La Rochelle', '27-20', { type: 'res', side: 'A' }, 1.45, 20, 'Betclic'],
    [-52, 'Rugby', 'Top 14', 'Toulouse - La Rochelle', '27-20', { type: 'p_try', player: 'Antoine Dupont' }, 2.75, 5, 'Winamax', { joueur: { oui: true } }],
    [-50, 'Football', 'Liga', 'Real Madrid - Séville', '1-0', { type: 'hcp', side: 'A', line: -1.5 }, 2.05, 10, 'Unibet', { cloture: 1.98, capture: 1 }],
    [-48, 'Football', 'Ligue 1', 'Marseille - Lens', '0-1', { type: 'dc', dc: '1X' }, 1.30, 20, 'PMU', { cloture: 1.33 }],
    [-46, 'Football', 'Serie A', 'Naples - Juventus', '1-0', { type: 'total', ou: 'under', line: 2.5 }, 1.75, 15, 'Winamax', { cloture: 1.68 }],
    [-45, 'Basketball', 'NBA', 'Denver Nuggets - Los Angeles Lakers', '112-115', { type: 'hcp', side: 'A', line: -4.5 }, 1.90, 10, 'Betclic', { cloture: 1.91 }],
    [-43, 'Football', 'Premier League', 'Liverpool - Manchester City', '2-1', { type: 'res', side: 'A' }, 2.30, 10, 'ParionsSport'],
    [-42, 'Hockey', 'NHL', 'Toronto Maple Leafs - Boston Bruins', '3-3 A', { type: 'winner', side: 'A' }, 1.80, 10, 'Unibet', { cloture: 1.74 }],
    [-41, 'Football', 'Ligue 1', 'Monaco - Lille', '1-0', { type: 'total', ou: 'over', line: 2.5 }, 1.90, 10, 'Winamax', { capture: 1 }],
    [-39, 'Rugby', 'Champions Cup', 'Leinster - Bordeaux-Bègles', '24-26', { type: 'hcp', side: 'A', line: -7.5 }, 1.90, 10, 'Betclic'],
    [-38, 'Football', 'Ligue des champions', 'Bayern Munich - Paris Saint-Germain', '2-1', { type: 'dnb', side: 'B' }, 2.40, 10, 'Winamax', { cloture: 2.55 }],
    [-38, 'Football', 'Ligue des champions', 'Bayern Munich - Paris Saint-Germain', '2-1', { type: 'p_goal', player: DEMBELE }, 2.60, 10, 'Winamax', { cloture: 2.50, capture: 1, joueur: { oui: true } }],
    [-36, 'Basketball', 'Euroleague', 'Real Madrid - AS Monaco', '88-84', { type: 'total', ou: 'over', line: 165.5 }, 1.85, 10, 'Unibet', { cloture: 1.80 }],
    [-35, 'Football', 'Ligue 1', 'Rennes - Nice', '1-1', { type: 'res', side: 'X' }, 3.30, 5, 'PMU', { cloture: 3.10 }],
    [-33, 'MMA', 'UFC', 'Benoît Saint-Denis - Renato Moicano', 'A', { type: 'winner', side: 'A' }, 1.50, 15, 'Winamax'],
    [-31, 'Football', 'Liga', 'Atlético Madrid - Villarreal', '1-0', { type: 'team_total', side: 'A', ou: 'over', line: 1.5 }, 2.20, 10, 'Betclic', { capture: 1 }],
    [-28, 'Football', 'Ligue 1', 'Marseille - Rennes', '2-2', { type: 'res', side: 'A' }, 2.00, 15, 'Winamax', { cash: 21 }],
    [-27, 'Football', 'Premier League', 'Tottenham - Newcastle', '1-3', { type: 'btts', yes: true }, 1.65, 15, 'Unibet', { cloture: 1.70 }],
    [-26, 'Hockey', 'NHL', 'Edmonton Oilers - Colorado Avalanche', '2-4', { type: 'res', side: 'A' }, 2.10, 10, 'Betclic'],
    [-25, 'Basketball', 'NBA', 'Golden State Warriors - Phoenix Suns', '121-117', { type: 'total', ou: 'over', line: 229.5 }, 1.90, 10, 'Winamax', { cloture: 1.95, live: 1 }],
    [-22, 'Football', 'Ligue 1', 'Lyon - Strasbourg', '2-2', { type: 'res', side: 'A' }, 1.80, 15, 'PMU', { cloture: 1.86 }],
    [-21, 'Basketball', 'NBA', 'San Antonio Spurs - Houston Rockets', '114-106', { type: 'p_pts', player: WEMBY, ou: 'over', line: 24.5 }, 1.87, 10, 'Unibet', { cloture: 1.80, joueur: { n: 31 } }],
    [-20, 'Rugby', 'Top 14', 'Stade Français - Toulon', '18-23', { type: 'res', side: 'B' }, 2.25, 10, 'Betclic', { cloture: 2.10 }],
    [-17, 'Football', 'Bundesliga', 'Borussia Dortmund - RB Leipzig', '2-1', { type: 'total', ou: 'over', line: 3.5 }, 2.40, 10, 'Unibet', { cloture: 2.30 }],
    [-15, 'MMA', 'UFC', 'Cyril Gane - Alexander Volkov', 'B', { type: 'winner', side: 'A' }, 1.70, 15, 'Winamax', { cloture: 1.62 }],
    [-14, 'Basketball', 'Betclic Élite', 'ASVEL - Paris Basketball', '84-80', { type: 'winner', side: 'B' }, 2.15, 10, 'Betclic', { capture: 1 }],
    [-12, 'Football', 'Ligue 1', 'Paris Saint-Germain - Monaco', '4-1', { type: 'hcp', side: 'A', line: -1.5 }, 2.20, 10, 'Winamax', { boost: 1.95 }],
    [-12, 'Football', 'Ligue 1', 'Paris Saint-Germain - Monaco', '4-1', { type: 'p_goal', player: DEMBELE }, 1.95, 10, 'Betclic', { cloture: 1.98, joueur: { oui: false } }],
    [-9, 'Rugby', 'Top 14', 'Clermont - Racing 92', '30-25', { type: 'total', ou: 'over', line: 48.5 }, 1.85, 10, 'Unibet'],
    [-8, 'Football', 'Ligue des champions', 'Real Madrid - Manchester City', '1-2', { type: 'res', side: 'A' }, 2.10, 15, 'Betclic', { cloture: 2.20 }],
    [-6, 'Basketball', 'NBA', 'Oklahoma City Thunder - Dallas Mavericks', '104-108', { type: 'hcp', side: 'A', line: -6.5 }, 1.90, 10, 'Winamax', { cloture: 1.97 }],
    [-5, 'Basketball', 'NBA', 'San Antonio Spurs - Denver Nuggets', '109-117', { type: 'p_reb', player: WEMBY, ou: 'over', line: 11.5 }, 1.85, 15, 'Betclic', { joueur: { n: 9 } }],
    [-4, 'Football', 'Premier League', 'Arsenal - Aston Villa', '2-0', { type: 'total', ou: 'under', line: 2.5 }, 2.05, 10, 'Unibet', { live: 1 }],
    [-2, 'Football', 'Ligue 1', 'Lille - Nantes', '2-0', { type: 'hcp', side: 'A', line: -1 }, 1.95, 15, 'Winamax', { cloture: 1.86, capture: 1 }],
    // À venir
    [0, 'Football', 'Ligue 1', 'Lens - Marseille', null, { type: 'res', side: 'A' }, 2.40, 10, 'Winamax'],
    [0, 'Football', 'Ligue 1', 'Lens - Marseille', null, { type: 'p_goal', player: 'Amine Gouiri' }, 2.60, 5, 'Winamax'],
    [0, 'Basketball', 'NBA', 'Los Angeles Lakers - Boston Celtics', null, { type: 'total', ou: 'over', line: 224.5 }, 1.90, 10, 'Betclic'],
    [1, 'Rugby', 'Top 14', 'Bordeaux-Bègles - Toulouse', null, { type: 'hcp', side: 'B', line: 2.5 }, 1.85, 10, 'Unibet']
  ];

  // Combinés : [jour, mise, bookmaker, [[sport, compétition, événement, score, marché, cote], …]]
  var COMBINES = [
    [-47, 10, 'Winamax', [
      ['Football', 'Ligue 1', 'Lens - Lorient', '2-0', { type: 'res', side: 'A' }, 1.50],
      ['Football', 'Ligue 1', 'Brest - Reims', '1-1', { type: 'res', side: 'A' }, 1.90]]],
    [-29, 10, 'Betclic', [
      ['Football', 'Liga', 'FC Barcelone - Getafe', '3-0', { type: 'res', side: 'A' }, 1.30],
      ['Football', 'Bundesliga', 'Bayern Munich - Mayence', '4-1', { type: 'res', side: 'A' }, 1.25],
      ['Football', 'Premier League', 'Manchester City - Fulham', '2-1', { type: 'res', side: 'A' }, 1.35]]],
    [-11, 15, 'Unibet', [
      ['Rugby', 'Top 14', 'Toulouse - Castres', '38-12', { type: 'res', side: 'A' }, 1.25],
      ['Basketball', 'NBA', 'Boston Celtics - Miami Heat', '112-98', { type: 'winner', side: 'A' }, 1.45]]]
  ];

  /** Score de l'exemple → résultat lu par le moteur de règlement. */
  function lire(score, sport) {
    if (BK.Sports.kind(sport) === 'duel') return { winner: score };
    var m = /^(\d+)-(\d+)(?: ([AB]))?$/.exec(score);
    return { a: +m[1], b: +m[2], ot: m[3] || null };
  }
  /** Ligne tous sports, réglée par son score s'il est connu (joueur : ce qu'il a fait). */
  function ligne(day, sport, comp, event, score, mk, odds, joueur) {
    var sel = { sport: sport, comp: comp, event: event, mk: mk, odds: odds };
    if (score == null) return sel;
    if (joueur) {
      sel.result = BK.Settle.evaluatePlayer(mk, joueur);
      sel.settle = { by: 'joueur', at: day + 'T21:00:00.000Z', score: BK.Markets.constat(mk, joueur), date: day };
      return sel;
    }
    var r = lire(score, sport), camps = BK.Sports.sides(event);
    sel.result = BK.Settle.evaluateAny(mk, r, sport) || 'void';
    sel.settle = { by: 'score', at: day + 'T21:00:00.000Z', score: BK.Settle.resultText(r, sport, camps[0], camps[1]), date: day };
    return sel;
  }
  /** Pari tous sports : son issue est celle de ses lignes. */
  function pariScore(id, day, legs, stake, book, o) {
    o = o || {};
    var agg = legs.every(function (s) { return s.result; }) ? BK.Settle.aggregate({}, legs) : null;
    var status = agg ? agg.status : 'pending';
    var b = {
      id: id, betDate: day, eventDate: day, bookmaker: book, stake: stake,
      status: status, settledOdds: agg && agg.odds || null, settledAt: agg ? day + 'T21:00:00.000Z' : null,
      source: o.capture ? 'ocr' : 'manual', selections: legs
    };
    if (o.cloture) b.closingOdds = o.cloture;
    if (o.live) b.isLive = true;
    if (o.boost) { b.isBoost = true; b.baseOdds = o.boost; }
    if (o.cash && agg) { b.status = 'cashout'; b.cashoutAmount = o.cash; b.selections = legs.map(function (s) { return Object.assign({}, s, { result: 'pending', settle: null }); }); }
    return b;
  }

  function tennis(p, i, today, now) {
    var m = MATCHS[p[1]], mk = p[2], odds = p[3], side = mk.side || 'A', other = side === 'A' ? 'B' : 'A';
    var day = U.addDays(today, p[0]);
    var start = p[5] ? Date.parse(day + 'T13:00:00Z') : now + (p[0] ? 26 : 4) * 3600e3;
    // Proba du marché déduite de la cote (marge de 4 %), côté joué.
    var pSide = mk.type === 'winner' ? Math.min(0.9, 0.96 / odds) : 0.55;
    var pA = side === 'A' ? pSide : 1 - pSide;
    var oA = +(0.96 / pA).toFixed(2), oB = +(0.96 / (1 - pA)).toFixed(2);
    var e = ((i * 37) % 9 - 4) / 100;                 // avantage de style −4 à +4 pts
    var won = p[5] === 'W', settled = !!p[5];
    var res = p[5] === 'W' ? 'won' : p[5] === 'L' ? 'lost' : p[5] === 'V' ? 'void' : 'pending';
    var mu = {
      id: 'demo-' + i, src: m[5] === 'WTA' ? 'wta' : 'atp', circuit: m[5], tier: null, tierLabel: null,
      tournament: m[2], country: m[8], surface: m[3], indoor: m[4], round: i % 4 ? '8e de finale' : 'Quart de finale',
      roundGroup: i % 4 ? 'Premiers tours' : 'Quarts', qualif: false, commence: null, start: start,
      day: day, time: settled ? '14:00' : new Date(start).toISOString().slice(11, 16), pa: m[0], pb: m[1],
      odds: [oA, oB], mkt: [+(oA * 1.01).toFixed(2), +(oB * 1.01).toFixed(2)],
      pModel: [+(pA + e / 4).toFixed(3), +(1 - pA - e / 4).toFixed(3)], pMkt: [+pA.toFixed(3), +(1 - pA).toFixed(3)], pElo: null,
      signal: p[6] ? 'MODERATE_VALUE' : null, valueSide: p[6] === 'pour' ? side : p[6] === 'contre' ? other : null, valueEdge: p[6] ? 0.021 : null,
      arch: [m[6], m[7]], styleEdge: [e, -e],
      vsStyle: [{ wr: 0.5 + e * 3, m: 14 + (i % 7) * 5 }, { wr: 0.5 - e * 3, m: 11 + (i % 5) * 6 }], rank: [null, null],
      at: day + 'T09:00:00Z',
      closing: settled && mk.type === 'winner' ? { odds: null, mkt: side === 'A' ? [+(odds * (i % 3 ? 0.98 : 1.02)).toFixed(2), oB] : [oA, +(odds * (i % 3 ? 0.98 : 1.02)).toFixed(2)] } : null
    };
    var w = side === 'A' ? won : !won;
    return {
      id: 'demo-tennis-' + i, betDate: day, eventDate: day, sport: 'Tennis', competition: m[2],
      bookmaker: BOOKS[i % BOOKS.length], stake: p[4], totalOdds: odds, status: res,
      settledAt: settled ? day + 'T21:00:00.000Z' : null, autoSettled: settled && p[5] !== 'V', manualLock: p[5] === 'V', source: 'matchup',
      selections: [{ mu: mu, mk: mk, odds: odds, result: res,
        settle: settled && p[5] !== 'V' ? { by: 'matchup', score: w ? '6-4 7-5' : '4-6 5-7', date: day } : null }]
    };
  }

  function build() {
    var today = U.today(), now = Date.now(), bets = [];
    TENNIS.forEach(function (p, i) { bets.push(tennis(p, i, today, now)); });
    AUTRES.forEach(function (p, i) {
      var day = U.addDays(today, p[0]);
      bets.push(pariScore('demo-sport-' + i, day, [ligne(day, p[1], p[2], p[3], p[4], p[5], p[6], (p[9] || {}).joueur)], p[7], p[8], p[9]));
    });
    COMBINES.forEach(function (c, i) {
      var day = U.addDays(today, c[0]);
      bets.push(pariScore('demo-combi-' + i, day, c[3].map(function (l) { return ligne(day, l[0], l[1], l[2], l[3], l[4], l[5]); }), c[1], c[2]));
    });
    // Mes bookmakers : la bankroll de départ répartie sur quatre sites, une
    // recharge, des gains mis de côté, deux freebets à utiliser.
    var mv = function (id, j, type, book, montant, note, o) {
      return Object.assign({ kind: 'mvt', id: 'demo-mvt-' + id, date: U.addDays(today, j), type: type, book: book, montant: montant, note: note || '' }, o || {});
    };
    var mvts = [
      mv('w0', -60, 'placement', 'Winamax', 170, 'Répartition de départ'),
      mv('b0', -60, 'placement', 'Betclic', 150, 'Répartition de départ'),
      mv('u0', -60, 'placement', 'Unibet', 100, 'Répartition de départ'),
      mv('p0', -60, 'placement', 'PMU', 80, 'Répartition de départ'),
      mv('w1', -31, 'depot', 'Winamax', 100, 'Recharge'),
      mv('b1', -12, 'retrait', 'Betclic', 60, 'Gains mis de côté'),
      mv('fw', -20, 'freebet', 'Winamax', 10, 'Offre de bienvenue', { expire: U.addDays(today, 9) }),
      mv('fu', -3, 'freebet', 'Unibet', 5, 'Pari remboursé', { expire: U.addDays(today, 2) })
    ];
    return { settings: { initialBankroll: 500, unitValue: 10, currency: 'EUR', initialized: true, maxStakePct: 5, lossStreakAlert: 5 }, bets: bets, mvts: mvts };
  }

  BK.Demo = { build: build };
})(window.BK = window.BK || {});
