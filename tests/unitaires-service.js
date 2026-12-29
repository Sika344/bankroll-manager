/* ══════════════════════════════════════════════════════════════════════════
   Essais des aces, des doubles fautes et des breaks : lus partout (menu,
   ticket, phrase, « Autre marché »), réglés avec les nombres que le serveur
   donne après le score (?tennis=, 8e élément d'une ligne), et jamais confondus
   avec des jeux, des sets ou un vainqueur. Avec eux, tout ce qui se compte à
   part dans les autres sports (« buts refusés », « points au pied »…).
   Chargé par tests/unitaires.js, qui prête ses outils.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const PARIS = require('./paris');

module.exports = function ({ essai, site, eq, brut, joues, note, affiche }) {
  const A = 'Jannik Sinner', B = 'Casper Ruud';
  const court = mk => (mk ? [mk.type, mk.quoi, mk.set || mk.per, mk.side || mk.dc, mk.ou, mk.line, mk.yes == null ? null : mk.yes ? 'oui' : 'non', mk.player].filter(x => x != null).join(' ') : 'libre');
  const lis = (BK, m, p, sport, noms) => { const [a, b] = noms || (sport ? PARIS.CAMPS[sport] : [A, B]); return court(BK.Markets.parseAny(m, p, a, b, sport || 'Tennis')); };
  const dites = (BK, t) => {
    const r = BK.Phrase.lire(t, { noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: 10, bankroll: 1000, auj: '2026-12-29', now: Date.UTC(2026, 11, 29, 9), sport: null });
    return r.lignes.map(s => court(s.mk) + (s.mk && s.nomA !== A && s.nomA !== B ? ' ?' : '') + (s.incertain ? ' (à vérifier)' : '')).join(' + ') + (r.mise ? ' · ' + r.mise : '');
  };
  const o = (quoi, type, x) => Object.assign({ type: 'serv_' + type, quoi }, x);

  /* ── La lecture ──────────────────────────────────────────────────────────── */
  essai('aces, doubles fautes, breaks : un marché et un choix, comme chaque bookmaker les écrit', () => {
    const { BK } = site();
    for (const [m, p, voulu] of [
      ['Nombre d\'aces', 'Plus de 12,5', 'serv_ou aces over 12.5'], ['Nombre total d\'aces dans le match', 'Moins de 20,5', 'serv_ou aces under 20.5'], ['Total aces', '+ de 12,5', 'serv_ou aces over 12.5'], ['', 'Plus de 12,5 aces dans le match', 'serv_ou aces over 12.5'],
      ['Nombre d\'aces', 'Au moins 10', 'serv_ou aces over 9.5'], ['Nombre d\'aces', '10 ou plus', 'serv_ou aces over 9.5'], ['Nombre d\'aces', '9 ou moins', 'serv_ou aces under 9.5'], ['Plus de 10,5 aces', 'Oui', 'serv_ou aces over 10.5'], ['Plus de 10,5 aces', 'Non', 'serv_ou aces under 10.5'],
      ['Aces de Sinner', 'Plus de 8,5', 'serv_player aces A over 8.5'], ['Casper Ruud - Nombre d\'aces', 'Moins de 5,5', 'serv_player aces B under 5.5'], ['Nombre d\'aces', 'Ruud : plus de 4,5', 'serv_player aces B over 4.5'], ['', 'Sinner : plus de 8,5 aces', 'serv_player aces A over 8.5'], ['', 'Ruud au moins 5 aces', 'serv_player aces B over 4.5'],
      ['Joueur avec le plus d\'aces', 'Sinner', 'serv_most aces A'], ['Le plus d\'aces', 'Égalité', 'serv_most aces X'], ['Joueur réussissant le plus d\'aces', 'Casper Ruud', 'serv_most aces B'],
      ['Handicap aces', 'Sinner -2,5', 'serv_hcp aces A -2.5'], ['Handicap aces', 'Ruud +2,5', 'serv_hcp aces B 2.5'],
      ['Nombre de doubles fautes', 'Plus de 6,5', 'serv_ou df over 6.5'], ['Doubles fautes de Ruud', 'Plus de 2,5', 'serv_player df B over 2.5'], ['', 'Sinner 3 doubles fautes ou plus', 'serv_player df A over 2.5'], ['Le plus de doubles fautes', 'Ruud', 'serv_most df B'],
      ['Nombre de breaks', 'Plus de 4,5', 'serv_ou breaks over 4.5'], ['Breaks de Sinner', 'Plus de 2,5', 'serv_player breaks A over 2.5'], ['Joueur avec le plus de breaks', 'Sinner', 'serv_most breaks A'],
      // Un moment du match, le premier, deux choses à la fois, un nombre impossible : en toutes lettres.
      ['Premier break', 'Sinner', 'libre'], ['Premier ace du match', 'Ruud', 'libre'], ['Aces au 1er set', 'Plus de 4,5', 'libre'], ['Aces et doubles fautes', 'Plus de 12,5', 'libre'], ['Nombre d\'aces', 'Plus de 120,5', 'libre'], ['Nombre d\'aces', 'Sinner', 'libre'], ['Aces', 'Entre 5 et 10', 'libre'], ['Super tie-break', 'Oui', 'libre'],
      // Le nom d'une équipe n'est pas un pari.
      ['Vainqueur', 'Sinner', 'winner A']
    ]) assert.equal(lis(BK, m, p), voulu, m + ' | ' + p);
    assert.equal(lis(BK, 'Vainqueur', 'Las Vegas Aces', 'Basketball', ['Las Vegas Aces', 'New York Liberty']), 'winner A');
  });

  essai('aces, doubles fautes, breaks : dits en une phrase — ceux du joueur nommé, la mise jamais prise dans le nombre', () => {
    const { BK } = site();
    for (const [t, voulu] of [
      ['Sinner - Ruud plus de 12,5 aces 10 € à 1,85', 'serv_ou aces over 12.5 · 10'], ['Sinner plus de 8,5 aces contre Ruud 10 € à 1,85', 'serv_player aces A over 8.5 · 10'], ['plus de 8,5 aces de Sinner contre Ruud 10 €', 'serv_player aces A over 8.5 · 10'], ['10 aces ou plus pour Sinner contre Ruud 20 €', 'serv_player aces A over 9.5 · 20'],
      ['Sinner - Ruud 3 doubles fautes minimum pour Ruud', 'serv_player df B over 2.5'], ['Sinner - Ruud plus de 4,5 breaks', 'serv_ou breaks over 4.5'], ['Selby - Trump break de 100', 'libre · 100'], ['Selby - Trump break de plus de 100', 'libre'],
      // Le nombre est celui du joueur nommé, pas celui du match.
      ['plus de 12,5 jeux de Sinner contre Ruud', 'games_player A over 12.5'], ['Sinner - Ruud plus de 22,5 jeux', 'games_ou over 22.5'],
      // La durée du match, une avance : ce n'est pas « il gagne ».
      ['Sinner - Ruud plus de 2h30', 'libre'], ['Sinner bat Ruud en plus de 2h', 'libre'], ['Sinner bat Ruud demain 14h', 'winner A'], ['Sinner - Ruud 2 breaks d\'avance', 'libre']
    ]) assert.equal(dites(BK, t), voulu, t);
    for (const [t, voulu] of [
      ['plus de 1,5 but de Lyon contre Lille', 'team_total A over 1.5 ?'], ['Lyon - Lille plus de 1,5 but', 'total over 1.5 ?'], ['plus de 1,5 but pour Lyon contre Lille', 'team_total A over 1.5 ? (à vérifier)'], ['Lyon plus de 2,5 buts contre Lille', 'total over 2.5 ? (à vérifier)'], ['Lyon plus de 0,5 but en 1re mi-temps contre Lille', 'ht_total over 0.5 ? (à vérifier)'],
      ['PSG - Lyon 2 buts en 1re mi-temps ou plus', 'ht_total over 1.5 ?'], ['Lyon - Lille carton rouge pour Lyon', 'libre']
    ]) assert.equal(dites(BK, t), voulu, t);
  });

  essai('tickets : les aces, les doubles fautes et les breaks, sur les mises en page des bookmakers', () => {
    const { BK } = site(), PIED = '\nMise\n10,00 €\nGains potentiels\n18,00 €';
    const lu = t => { const d = BK.Ocr.parseAll(t, { today: '2026-12-26' })[0]; return (d.sport || '-') + ' ' + d.selections.map(s => { const c = BK.Sports.sides(s.event) || [s.event || '', '']; return court(BK.Markets.parseAny(s.market, s.pick, c[0], c[1], BK.Sports.canon(s.sport || d.sport) || 'Football')); }).join(' | '); };
    const M = A + ' - ' + B;
    for (const [t, voulu] of [
      [`Betclic\nSimple\nPlus de 12,5\nNombre total d'aces\n${M}\n1,80`, 'Tennis serv_ou aces over 12.5'], [`Winamax\nPARI SIMPLE\n${M}\nTotal aces\nPlus de 12,5\n1,80`, 'Tennis serv_ou aces over 12.5'],
      [`Unibet\nSimple\n${M}\nJannik Sinner - Nombre d'aces\nPlus de 8,5\n1,80`, 'Tennis serv_player aces A over 8.5'], [`Betclic\nSimple\nCasper Ruud\nJoueur réussissant le plus d'aces\n${M}\n1,80`, 'Tennis serv_most aces B'],
      [`Winamax\nPARI SIMPLE\n${M}\nCasper Ruud - Doubles fautes\nPlus de 2,5\n1,80`, 'Tennis serv_player df B over 2.5'], [`Betclic\nSimple\nPlus de 4,5\nNombre de breaks dans le match\n${M}\n1,80`, 'Tennis serv_ou breaks over 4.5'],
      [`Betclic\nSimple\nLas Vegas Aces\nVainqueur du match\nLas Vegas Aces - New York Liberty\n1,80`, 'Basketball winner A']
    ]) assert.equal(lu(t + PIED), voulu, t.split('\n').slice(2, 5).join(' / '));
  });

  /* ── Ce qui se compte à part ─────────────────────────────────────────────── */
  essai('tennis : « balles de set », « jeux de service », « coups gagnants » ne sont ni des sets, ni des jeux, ni un vainqueur', () => {
    const { BK } = site(), lus = [];
    const L = ['balles de set', 'balles de match', 'balles de break', 'balles de break sauvées', 'points', 'points gagnants', 'coups gagnants', 'fautes directes', 'premières balles', 'minutes', 'jeux blancs', 'services gagnants', 'débreaks', 'jeux de service', 'jeux de service gagnés', 'jeux de retour', 'jeux décisifs', 'sets blancs', 'jeux perdus', 'sets perdus', 'jeux d\'écart', 'sets à zéro', 'revers gagnants', 'aces au 1er set', 'aces d\'affilée', 'breaks au 2e set', 'breaks blancs', 'heures'];
    for (const c of L) {
      for (const [m, p] of [['', 'Plus de 2,5 ' + c], ['Nombre de ' + c, 'Plus de 2,5'], ['Nombre total de ' + c + ' dans le match', 'Moins de 2,5'], [A + ' : nombre de ' + c, 'Plus de 2,5'], ['Plus de 2,5 ' + c, 'Oui'], ['', A + ' : plus de 2,5 ' + c], ['Joueur avec le plus de ' + c, A], ['', A + ' au moins 3 ' + c]]) {
        const r = lis(BK, m, p);
        if (r !== 'libre') lus.push(m + ' | ' + p + ' → ' + r);
      }
      if (c === 'sets à zéro') continue;                                    // « 3 sets à zéro » : le score
      for (const t of [`Sinner - Ruud plus de 2,5 ${c}, 10 € à 2`, `Sinner plus de 2,5 ${c} contre Ruud`, `Sinner - Ruud 3 ${c} ou plus`]) { const r = dites(BK, t); if (!/^libre/.test(r)) lus.push(t + ' → ' + r); }
    }
    eq(lus, []);
    // Le vrai pari à côté, lui, se lit.
    eq([['Nombre de sets', 'Plus de 2,5'], ['Nombre de tie-breaks', 'Plus de 0,5'], ['Jeu décisif dans le match', 'Oui'], ['Handicap (jeux d\'écart)', 'Sinner -3,5'], ['Total de jeux gagnés par Sinner', 'Plus de 12,5']].map(x => lis(BK, ...x)), ['sets_ou over 2.5', 'tiebreak oui', 'tiebreak oui', 'games_hcp A -3.5', 'games_player A over 12.5']);
  });

  essai('autres sports : « buts refusés », « points au pied », « essais en 1re mi-temps », « points à la 1re manche » ne sont pas ceux du match', () => {
    const { BK } = site(), lus = [], L = {
      Football: ['buts refusés', 'buts annulés', 'buts d\'un remplaçant', 'buts encaissés', 'buts dans les arrêts de jeu', 'buts de défenseurs', 'mi-temps gagnées', 'corners gagnés d\'affilée', 'corners rentrants', 'hors-jeu en 1re mi-temps', 'buts consécutifs', 'points en championnat'],
      Basketball: ['prolongations', 'points du banc', 'points de suite', 'quart-temps gagnés'], Rugby: ['points au pied', 'essais en 1re mi-temps', 'points de bonus'], Hockey: ['buts en supériorité numérique', 'buts en cage vide', 'buts en prolongation', 'points'],
      Volleyball: ['sets gagnés d\'affilée', 'sets perdus', 'sets blancs'], Handball: ['temps morts', 'buts sur jet de 7 m'], 'Football US': ['touchdowns en 1re mi-temps', 'points bonus'], Baseball: ['manches blanches', 'points à la 1re manche', 'lanceurs utilisés'], MMA: ['rounds gagnés', 'tentatives de soumission'], eSport: ['maps gagnées d\'affilée']
    };
    for (const sport of Object.keys(L)) for (const c of L[sport]) {
      const [a] = PARIS.CAMPS[sport];
      for (const [m, p] of [['', 'Plus de 2,5 ' + c], ['Nombre de ' + c, 'Plus de 2,5'], ['Nombre total de ' + c + ' dans le match', 'Moins de 2,5'], ['', a + ' : plus de 2,5 ' + c], ['Équipe avec le plus de ' + c, a]]) {
        const r = lis(BK, m, p, sport);
        if (r !== 'libre') lus.push(sport + ' · ' + m + ' | ' + p + ' → ' + r);
      }
    }
    eq(lus, []);
    eq([['Football', 'Nombre total de buts dans le match (temps réglementaire)', 'Plus de 2,5'], ['Hockey', 'Total de buts - prolongations comprises', 'Plus de 5,5'], ['Basketball', 'Total de points (prolongation incluse)', 'Moins de 220,5'], ['Football', 'Nombre de buts marqués par Lyon', 'Plus de 1,5'], ['Football', 'Total buts - ligne alternative', 'Plus de 3,5'],
      ['Rugby', 'Points de l\'équipe à domicile', 'Plus de 20,5'], ['Football', 'Over/Under', 'Plus de 2,5 buts']].map(([s, m, p]) => lis(BK, m, p, s)),
    ['total over 2.5', 'total over 5.5', 'total under 220.5', 'team_total A over 1.5', 'total over 3.5', 'libre', 'total over 2.5']);
  });

  essai('« Autre marché » écrit à la main : compris, c\'est le même pari que par le menu ; sinon il reste tel quel', async () => {
    const { BK } = site(), S = BK.Store;
    await S.boot(null);
    const l = (sport, event, market, pick, x) => S.normalizeBet({ id: 'x', betDate: '2026-12-29', stake: 10, bookmaker: 'Winamax', status: (x && x.result) || 'pending', selections: [Object.assign({ sport, event, market, pick, mk: { type: 'other' }, odds: 1.8 }, x)] }).selections[0];
    const dit = (...a) => { const s = l(...a); return court(s.mk && s.mk.type !== 'other' ? s.mk : null) + ' · ' + s.market + ' · ' + s.pick; };
    eq([dit('Tennis', 'Sinner - Ruud', 'Aces de Sinner : plus de 8,5', ''), dit('Tennis', 'Sinner - Ruud', 'Nombre d\'aces', 'Plus de 12,5'), dit('Football', 'Lyon - Lille', 'Nombre de corners', 'Plus de 9,5'), dit('Basketball', 'Philadelphia 76ers - Boston Celtics', 'Points des 76ers', 'Plus de 110,5'), dit('Football', 'Schalke 04 - Lyon', 'Schalke 04 : plus de 1,5 but', '')],
      ['serv_player aces A over 8.5 · Aces d\'un joueur · Sinner : plus de 8,5 aces', 'serv_ou aces over 12.5 · Nombre d\'aces · Plus de 12,5 aces', 'corners over 9.5 · Nombre de corners · Plus de 9,5 corners', 'team_total A over 110.5 · Points d\'une équipe · Philadelphia 76ers : plus de 110,5 points', 'team_total A over 1.5 · Buts d\'une équipe · Schalke 04 : plus de 1,5 but']);
    // Pas sûr de tout comprendre, un nom seul, un nombre seul, un sport inconnu : rien ne bouge.
    for (const x of [['Tennis', 'Sinner - Ruud', 'Premier break', 'Sinner'], ['Tennis', 'Sinner - Ruud', 'Sinner', ''], ['Football', 'Lyon - Lille', '3 ou plus', ''], ['Football', 'Lyon - Lille', 'Lyon : Penalty', ''], ['Football', 'Lyon - Lille', 'But avant la 30e minute', 'Oui'], ['Autre', 'A - B', 'Plus de 2,5 buts', '']]) {
      const s = l(...x);
      eq([s.mk && s.mk.type, [s.market, s.pick].filter(Boolean).join(' ')], ['other', [x[2], x[3]].filter(Boolean).join(' ')], x.join(' · '));
    }
    // Déjà réglé : le passé ne change pas de nom.
    eq(l('Football', 'Lyon - Lille', 'Nombre de corners', 'Plus de 9,5', { result: 'won' }).mk, { type: 'other' });
  });

  /* ── Le règlement ────────────────────────────────────────────────────────── */
  essai('aces, doubles fautes, breaks : jugés sur leur nombre ; une égalité que les bookmakers ne règlent pas pareil se vérifie', () => {
    const { BK } = site(), SE = BK.Settle, M = BK.Markets, sur = v => { const r = SE.parseScore('6-4 7-6(5)'); r.serv = v; return r; };
    const V = { aces: [9, 4], df: [2, 3], breaks: [1, 0] }, juge = (mk, v) => SE.evaluate(mk, sur(v || V));
    const T = [
      [o('aces', 'ou', { ou: 'over', line: 12.5 }), 'won'], [o('aces', 'ou', { ou: 'under', line: 12.5 }), 'lost'], [o('aces', 'ou', { ou: 'over', line: 13 }), 'void'], [o('aces', 'ou', { ou: 'over', line: 13.5 }), 'lost'],
      [o('aces', 'player', { side: 'A', ou: 'over', line: 8.5 }), 'won'], [o('aces', 'player', { side: 'B', ou: 'over', line: 4.5 }), 'lost'], [o('aces', 'player', { side: 'B', ou: 'under', line: 4 }), 'void'],
      [o('aces', 'most', { side: 'A' }), 'won'], [o('aces', 'most', { side: 'B' }), 'lost'], [o('aces', 'most', { side: 'X' }), 'lost'], [o('df', 'most', { side: 'B' }), 'won'],
      [o('aces', 'hcp', { side: 'A', line: -4.5 }), 'won'], [o('aces', 'hcp', { side: 'A', line: -5 }), 'void'], [o('aces', 'hcp', { side: 'B', line: 5.5 }), 'won'], [o('df', 'hcp', { side: 'A', line: 0.5 }), 'lost'],
      [o('breaks', 'ou', { ou: 'under', line: 1.5 }), 'won'], [o('breaks', 'player', { side: 'B', ou: 'over', line: 0.5 }), 'lost'], [o('df', 'ou', { ou: 'over', line: 4.5 }), 'won']
    ];
    T.forEach(([mk, v]) => {
      assert.ok(M.valid(mk), court(mk));
      assert.equal(juge(mk), v, court(mk));
      // Le même match vu de l'autre joueur, et sans les nombres : rien n'est deviné.
      assert.equal(SE.evaluate(M.flip(mk), SE.swap(sur(V))), v, court(mk) + ' retourné');
      assert.equal(SE.evaluate(mk, SE.parseScore('6-4 7-6(5)')), null, court(mk) + ' sans les nombres');
    });
    const E = { aces: [5, 5], df: [0, 0], breaks: [2, 2] };
    eq([juge(o('aces', 'most', { side: 'X' }), E), juge(o('aces', 'most', { side: 'A' }), E), juge(o('df', 'ou', { ou: 'under', line: 0.5 }), E)], ['won', null, 'won']);
    // Une valeur impossible : un marché incomplet, jamais un autre.
    eq([o('aces', 'ou', { ou: 'over' }), o('minutes', 'ou', { ou: 'over', line: 2.5 }), o('aces', 'player', { ou: 'over', line: 2.5 })].map(mk => M.valid(mk)), [false, false, false]);
  });

  const compte = { caps: { premium: false, mu: false, acces: false } };
  /** Un site connecté, les résultats du serveur, et de quoi noter un pari puis passer les règlements. serv : le serveur donne-t-il les aces ? */
  async function essaye(x, serv) {
    const s = await joues(Object.assign({}, compte, x)), { BK, S, U } = s;
    S.access.serv = serv !== false;
    const n = (event, d, mk, pari) => S.addBet(note(U, event, d - 1, d, { ligne: { mk }, pari })).id;
    const passe = async () => { await BK.Liens.passer(); S.applyPatches((await BK.Settle.run(() => S.state.bets)).patches); };
    const dit = id => { const b = S.state.bets.find(y => y.id === id), l = b.selections[0]; return [l.pick, b.status, l.review ? l.review.reason : l.settle ? (l.settle.serv || []).join('-') + (l.settle.ab ? ' ' + l.settle.ab : '') : '']; };
    return Object.assign(s, { n, passe, dit });
  }

  essai('un pari sur les aces se règle tout seul quand leur nombre arrive ; les petits tournois qui ne les donnent pas se vérifient au bout de deux jours', async () => {
    const x = await essaye(), { n, dit } = x, plus = (quoi, line, side) => (side ? o(quoi, 'player', { side, ou: 'over', line }) : o(quoi, 'ou', { ou: 'over', line }));
    // Martin - Durand, hier : 9 aces à 4, 2 doubles fautes à 3, 1 break à 0. Rossi - Larsson, hier : pas encore relevés. Shah - Vogt, il y a quatre jours : jamais.
    const l = [n('Martin - Durand', -1, plus('aces', 12.5)), n('Durand - Martin', -1, plus('aces', 8.5, 'B')), n('Durand - Martin', -1, o('df', 'most', { side: 'A' })), n('Martin - Durand', -1, plus('breaks', 1.5)),
      n('Rossi - Larsson', -1, plus('aces', 9.5)), n('Riya Shah - Lena Vogt', -4, plus('aces', 2.5))];
    await x.passe();
    eq(l.map(dit), [['Plus de 12,5 aces', 'won', '9-4'], ['Lucas Martin : plus de 8,5 aces', 'won', '4-9'], ['Victor Durand', 'won', '3-2'], ['Plus de 1,5 break', 'lost', '1-0'], ['Plus de 9,5 aces', 'pending', ''], ['Plus de 2,5 aces', 'pending', 'serv']]);
    eq(x.BK.Precis.releveService(o('aces', 'ou'), [9, 4], 'Martin', 'Durand'), 'Aces : Martin 9, Durand 4');
    // Arrivés plus tard, même après « à vérifier » : réglé.
    x.R.recentHistory_wta['Riya Shah'][0][7] = [3, 1, 0, 0, 2, 1];
    x.R.recentHistory_v2['Paolo Rossi'].find(y => y[1] === 'Emil Larsson')[7] = [6, 2, 1, 1, 3, 2];
    await x.BK.Finaux.lire(x.BK.Finaux.jours(x.U.addDays(x.U.today(), -6), x.U.today()), true);
    await x.passe();
    eq([l[4], l[5]].map(dit), [['Plus de 9,5 aces', 'lost', '6-2'], ['Plus de 2,5 aces', 'won', '3-1']]);
  });

  essai('aces : tant que le serveur ne les donne pas, rien n\'est promis et le pari se vérifie dès que le score est là', async () => {
    const x = await essaye({}, false), { BK, n, dit } = x, mk = o('aces', 'ou', { ou: 'over', line: 9.5 }), id = n('Rossi - Larsson', -1, mk);
    await x.passe();
    eq(dit(id), ['Plus de 9,5 aces', 'pending', 'serv']);
    eq([false, true].map(serv => { x.S.access.serv = serv; return BK.Liens.promet({ sport: 'Tennis', event: 'Rossi - Larsson', mk }); }), [false, true]);
  });

  essai('aces et match arrêté : la ligne déjà passée compte, le reste est remboursé ; un forfait rembourse tout', async () => {
    const x = await essaye(), { n, dit } = x, t = (ou, line, side) => (side ? o('aces', 'player', { side, ou, line }) : o('aces', 'ou', { ou, line }));
    // Berg - Faure, 6-3 4-1 ab. : 5 aces à 1. Blanc - Petrov : forfait.
    const l = [n('Berg - Faure', -1, t('over', 4.5)), n('Berg - Faure', -1, t('under', 4.5)), n('Berg - Faure', -1, t('over', 8.5)), n('Berg - Faure', -1, o('aces', 'most', { side: 'A' })), n('Faure - Berg', -1, t('over', 4.5, 'B')),
      n('Berg - Faure', -1, t('over', 4.5), { bookmaker: 'Pinnacle' }), n('Blanc - Petrov', -5, t('over', 4.5))];
    await x.passe();
    eq(l.map(dit).map(y => y[1] + ' ' + y[2]), ['won 5-1 joue', 'lost 5-1 joue', 'void 5-1 rendu', 'void 5-1 rendu', 'won 1-5 joue', 'void 5-1 rendu', 'void  forfait']);
  });

  essai('aces : un autre onglet, un vieux site, une statistique — le pari reste le même, et ne compte pour la victoire de personne', async () => {
    const x = await essaye(), { BK, S } = x, mk = o('aces', 'player', { side: 'A', ou: 'over', line: 8.5 });
    const b = S.normalizeBet(Object.assign({ id: 'z' }, note(x.U, 'Martin - Durand', -1, -1, { ligne: { mk } })));
    eq(S.normalizeBet(brut(b)).selections[0].mk, mk);
    eq([BK.Precis.joue(mk), BK.Markets.describe(mk, 'Lucas Martin', 'Victor Durand', 'Tennis')], ['A', { market: 'Aces d\'un joueur', pick: 'Lucas Martin : plus de 8,5 aces' }]);
    // L'état du compte dit si le serveur donne ces nombres.
    eq([true, undefined, 'true'].map(v => { S.access.serv = v === true; return BK.Finaux.detaille(); }), [true, false, false]);
    assert.equal(affiche(b), 'libre : Martin : plus de 8,5 aces');
  });
};
