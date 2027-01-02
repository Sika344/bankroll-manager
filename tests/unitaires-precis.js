/* ══════════════════════════════════════════════════════════════════════════
   Essais des marchés précis (js/precis.js) : un set, une mi-temps, un
   quart-temps, un écart, les corners d'une équipe… Pour tous les paris que le
   site sait écrire (tests/paris.js) : relus à l'identique, gardés, retournés,
   réglés. Et ce qu'il ne doit JAMAIS lire de travers : « au moins 10 », « perd
   un set », l'état d'un match en direct, un marché qu'il ne connaît pas.
   Chargé par tests/unitaires.js, qui prête ses outils.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const PARIS = require('./paris');
const sim = require('./simulation');

module.exports = function ({ essai, site, eq, brut }) {
  const SPORTS = Object.keys(PARIS.CAMPS);
  /** Le même marché, qu'il soit déduit d'un nom seul ou écrit. */
  const cle = mk => (mk ? JSON.stringify(Object.keys(mk).filter(k => k !== 'deduced').sort().map(k => [k, mk[k]])) : 'libre');
  /** « per_total h2 over 1.5 » : un marché en court. */
  const court = mk => (mk ? [mk.type, mk.set || mk.per, mk.quoi, mk.side || mk.dc || mk.mf, mk.yes == null ? null : mk.yes ? 'oui' : 'non', mk.ou, mk.line, mk.score, mk.fin, mk.n, mk.min, mk.max].filter(x => x != null).join(' ') : 'libre');
  /** Ce que dit une ligne lue sur un ticket. */
  const lue = (BK, s, d) => { const c = BK.Sports.sides(s.event) || [s.event || '', '']; return BK.Markets.parseAny(s.market, s.pick, c[0], c[1], BK.Sports.canon(s.sport || d.sport) || 'Football'); };
  const ticket = (BK, t) => { const d = BK.Ocr.parseAll(t, { today: '2026-12-20' })[0] || { selections: [] }; return d.selections.map(s => court(lue(BK, s, d))).join(' | '); };
  const PIED = '\nMise\n10,00 €\nGains potentiels\n18,50 €';

  essai('marchés précis : chaque marché a son nom, ses champs, sa place au menu, et sait se juger', () => {
    const { BK } = site(), { Markets: M, Sports: S, Precis: P } = BK, vus = {};
    for (const sport of S.LIST.map(x => (typeof x === 'string' ? x : x.name))) {
      const I = S.info(sport);
      assert.equal(new Set(I.markets).size, I.markets.length, sport + ' : un marché en double');
      I.menu.forEach(t => assert.ok(I.markets.includes(t), sport + ' : ' + t + ' au menu mais pas compris'));
      I.markets.forEach(t => {
        vus[t] = true;
        assert.ok(M.label(t, sport) && Array.isArray(M.NEEDS[t]), sport + ' : ' + t);
        if (P.est(t)) assert.ok(P.T[t][I.kind === 'tennis' ? 't' : 'j'], sport + ' : ' + t + ' ne sait pas se juger');
      });
      // Les groupes du menu se suivent : un même titre n'y revient pas deux fois.
      const g = M.typesFor(sport).map(x => M.groupe(x[0], sport)).filter((x, i, l) => x !== l[i - 1]);
      assert.equal(new Set(g).size, g.length, sport + ' : ' + g.join(' / '));
    }
    eq(Object.keys(P.T).filter(t => !vus[t]), [], 'un marché que personne ne propose');
    // Compris mais pas au menu : il y est quand le pari l'a déjà.
    const noms = (s, t) => M.typesFor(s, t).map(x => x[0]);
    assert.ok(!noms('Football').includes('win_match') && noms('Football', 'win_match').includes('win_match'));
  });

  essai('marchés précis : tout ce que le site écrit, il le relit à l\'identique (deux cases, une seule ligne, « : »)', () => {
    const { BK } = site(), { Markets: M } = BK, rates = [];
    let n = 0;
    for (const sport of SPORTS) {
      const [a, b] = PARIS.CAMPS[sport];
      PARIS(BK, sport).forEach(mk => {
        const d = M.describe(mk, a, b, sport), voulu = cle(mk); n++;
        for (const [m, p] of [[d.market, d.pick], ['', d.market + ' ' + d.pick], ['', d.market + ' : ' + d.pick]]) {
          const r = cle(M.parseAny(m, p, a, b, sport));
          if (r !== voulu) rates.push(sport + ' · ' + m + ' | ' + p + ' → ' + r);
        }
      });
    }
    eq(rates.slice(0, 10), [], rates.length + ' ratés');
    assert.ok(n > 1300, n + ' paris');
  });

  essai('marchés précis : gardés par le magasin tels quels ; une valeur impossible en fait un marché incomplet, jamais un autre', () => {
    const { BK } = site(null, { ESSAI: 1e6 }), S = BK.Store;
    S.boot(null);
    for (const sport of SPORTS) {
      const [a, b] = PARIS.CAMPS[sport];
      PARIS.quelques(BK, sport, 3).forEach(mk => {
        const id = S.addBet({ sport, selections: [{ event: a + ' - ' + b, sport, mk, odds: 1.8 }], stake: 1, bookmaker: 'Winamax' }).id;
        eq(S.state.bets.find(x => x.id === id).selections[0].mk, mk, sport + ' ' + mk.type);
      });
    }
    const garde = (mk, sport) => { const id = S.addBet({ sport: sport || 'Tennis', selections: [{ event: 'A - B', mk, odds: 1.8 }], stake: 1 }).id, r = S.state.bets.find(x => x.id === id).selections[0].mk; return r && BK.Markets.valid(r); };
    for (const [mk, sport] of [[{ type: 'setn', set: 1, side: 'A' }], [{ type: 'setn', set: 6, side: 'A' }], [{ type: 'set_ou', set: 2.5, ou: 'over', line: 9.5 }], [{ type: 'set_exact', set: 1, side: 'A', score: '6-5' }], [{ type: 'sets_exact', n: 1 }], [{ type: 'set1_match', mf: 'AX' }],
      [{ type: 'win_sets', side: 'A', n: 2 }], [{ type: 'win_sets', side: 'A', n: 6 }], [{ type: 'win_sets', n: 3 }], [{ type: 'win_sets', side: 'X', n: 3 }],
      [{ type: 'per_res', per: 'q9', side: 'A' }, 'Basketball'], [{ type: 'per_total', per: 'constructor', ou: 'over', line: 1.5 }, 'Football'], [{ type: 'margin', side: 'A', min: 0 }, 'Football'], [{ type: 'margin', side: 'A', min: 5, max: 2 }, 'Football'], [{ type: 'range', min: 1.5 }, 'Football'],
      [{ type: 'stat_team', quoi: 'toString', side: 'A', ou: 'over', line: 4.5 }, 'Football'], [{ type: 'fight_round', n: 6 }, 'MMA'], [{ type: 'clean', side: 'A' }, 'Football']]) assert.ok(!garde(mk, sport), JSON.stringify(mk));
  });

  /** Verdicts attendus : [marché, 'won' | 'lost' | 'void' | 'halfwon' | 'halflost' | null]. */
  const verdicts = (l, f) => { const faux = l.map(([mk, voulu]) => [mk, f(mk), voulu]).filter(([, r, voulu]) => (r || null) !== voulu); eq(faux.map(([mk, r, voulu]) => court(mk) + ' → ' + r + ', attendu ' + voulu), []); };
  const o = (type, x) => Object.assign({ type }, x), plus = (type, line, x) => o(type, Object.assign({ ou: 'over', line }, x)), moins = (type, line, x) => o(type, Object.assign({ ou: 'under', line }, x));
  const A = { side: 'A' }, B = { side: 'B' }, X = { side: 'X' }, oui = { yes: true }, non = { yes: false };

  essai('tennis : un set, son score, son tie-break, les jeux d\'un joueur… réglés sur le score', () => {
    const { BK } = site(), SE = BK.Settle, sur = t => mk => SE.evaluate(mk, SE.parseScore(t)), s = n => ({ set: n });
    // 6-4 3-6 7-6 : A gagne en trois sets, 32 jeux (16 chacun), un tie-break au 3e.
    verdicts([
      [o('setn', { set: 2, side: 'A' }), 'lost'], [o('setn', { set: 2, side: 'B' }), 'won'], [o('setn', { set: 3, side: 'A' }), 'won'], [o('setn', { set: 4, side: 'A' }), 'void'],
      [plus('set_ou', 9.5, s(1)), 'won'], [moins('set_ou', 9.5, s(1)), 'lost'], [plus('set_ou', 10, s(1)), 'void'], [plus('set_ou', 12.5, s(3)), 'won'], [plus('set_ou', 9.25, s(2)), 'halflost'], [moins('set_ou', 9.25, s(2)), 'halfwon'], [plus('set_ou', 9.5, s(4)), 'void'],
      [o('set_hcp', { set: 1, side: 'A', line: -1.5 }), 'won'], [o('set_hcp', { set: 1, side: 'A', line: -2 }), 'void'], [o('set_hcp', { set: 1, side: 'B', line: 1.5 }), 'lost'], [o('set_hcp', { set: 2, side: 'B', line: -2.5 }), 'won'],
      [o('set_exact', { set: 1, side: 'A', score: '6-4' }), 'won'], [o('set_exact', { set: 1, side: 'B', score: '6-4' }), 'lost'], [o('set_exact', { set: 2, side: 'B', score: '6-3' }), 'won'], [o('set_exact', { set: 3, side: 'A', score: '7-6' }), 'won'], [o('set_exact', { set: 5, side: 'A', score: '6-4' }), 'void'],
      [o('set_tb', { set: 1, yes: true }), 'lost'], [o('set_tb', { set: 1, yes: false }), 'won'], [o('set_tb', { set: 3, yes: true }), 'won'], [o('set_tb', { set: 4, yes: false }), 'void'],
      [o('set1_match', { mf: 'AA' }), 'won'], [o('set1_match', { mf: 'AB' }), 'lost'], [o('set1_match', { mf: 'BA' }), 'lost'],
      [plus('games_player', 15.5, A), 'won'], [plus('games_player', 16, B), 'void'], [moins('games_player', 16.5, B), 'won'], [plus('games_player', 16.5, A), 'lost'],
      [o('both_set', oui), 'won'], [o('both_set', non), 'lost'], [o('sets_exact', { n: 3 }), 'won'], [o('sets_exact', { n: 2 }), 'lost'],
      [o('win_sets', { side: 'A', n: 3 }), 'won'], [o('win_sets', { side: 'A', n: 4 }), 'lost'], [o('win_sets', { side: 'B', n: 3 }), 'lost'],
      [o('win_nil', { side: 'A', yes: true }), 'lost'], [o('win_nil', { side: 'A', yes: false }), 'won'], [o('odd_even', { par: 'even' }), 'won'], [o('odd_even', { par: 'odd' }), 'lost'],
      [plus('res_total', 31.5, A), 'won'], [moins('res_total', 31.5, A), 'lost'], [plus('res_total', 31.5, B), 'lost'], [plus('res_total', 32, A), null]
    ], sur('6-4 3-6 7-6(5)'));
    // Au meilleur des cinq : « gagne en 4 sets ».
    verdicts([[o('win_sets', { side: 'A', n: 4 }), 'won'], [o('win_sets', { side: 'A', n: 3 }), 'lost'], [o('win_sets', { side: 'A', n: 5 }), 'lost'], [o('win_sets', { side: 'B', n: 4 }), 'lost']], sur('6-4 3-6 7-6(5) 6-2'));
    verdicts([[o('win_sets', { side: 'B', n: 5 }), 'won'], [o('win_sets', { side: 'A', n: 5 }), 'lost']], sur('6-4 3-6 7-6(5) 2-6 4-6'));
    // 4-6 2-6 : B gagne en deux sets ; un 3e set jamais joué est remboursé.
    verdicts([
      [o('win_nil', { side: 'B', yes: true }), 'won'], [o('win_nil', { side: 'A', yes: true }), 'lost'], [o('both_set', oui), 'lost'], [o('sets_exact', { n: 2 }), 'won'], [o('win_sets', { side: 'B', n: 3 }), 'lost'], [o('setn', { set: 3, side: 'B' }), 'void'], [o('setn', { set: 2, side: 'B' }), 'won'],
      [o('set1_match', { mf: 'BB' }), 'won'], [plus('games_player', 5.5, A), 'won'], [plus('games_player', 6.5, A), 'lost'], [o('set_exact', { set: 2, side: 'B', score: '6-2' }), 'won']
    ], sur('4-6 2-6'));
  });

  essai('tennis arrêté : ce qui est joué compte, le reste est remboursé ; ce que la règle ne dit pas se vérifie', () => {
    const { BK } = site(), SE = BK.Settle;
    const chez = (book, score, plusx) => mk => { const x = BK.Abandon.juger(mk, { sc: SE.parseScore(score), winner: 'A' }, Object.assign({ book, niveau: 'haut' }, plusx)); return x && (x.res || x.manque); };
    const un = '6-3 4-1 ret.', egal = '6-3 4-6 1-0 ret.';
    verdicts([
      [o('setn', { set: 2, side: 'A' }), 'void'], [plus('set_ou', 8.5, { set: 1 }), 'won'], [moins('set_ou', 8.5, { set: 1 }), 'lost'], [plus('set_ou', 4.5, { set: 2 }), 'won'], [moins('set_ou', 4.5, { set: 2 }), 'lost'], [plus('set_ou', 5.5, { set: 2 }), 'void'], [plus('set_ou', 9.5, { set: 3 }), 'void'],
      [plus('set_ou', 4.75, { set: 2 }), 'void'], [plus('set_ou', 4.25, { set: 2 }), 'won'],
      [o('set_hcp', { set: 1, side: 'A', line: -2.5 }), 'won'], [o('set_hcp', { set: 2, side: 'A', line: -2.5 }), 'void'], [o('set_exact', { set: 1, side: 'A', score: '6-3' }), 'won'], [o('set_exact', { set: 1, side: 'B', score: '6-3' }), 'lost'], [o('set_exact', { set: 2, side: 'A', score: '6-1' }), 'void'],
      [o('set_tb', { set: 1, yes: false }), 'won'], [o('set_tb', { set: 2, yes: false }), 'void'], [o('set1_match', { mf: 'AA' }), 'void'], [o('set1_match', { mf: 'BA' }), 'regle'],
      [plus('games_player', 9.5, A), 'won'], [moins('games_player', 9.5, A), 'lost'], [plus('games_player', 10.5, A), 'void'], [plus('games_player', 3.5, B), 'won'], [o('both_set', oui), 'void'], [o('win_nil', { side: 'A', yes: true }), 'void'], [o('odd_even', { par: 'even' }), 'void'],
      [plus('res_total', 13.5, A), 'void'], [moins('res_total', 13.5, A), 'regle'], [o('sets_exact', { n: 2 }), 'void'], [o('sets_exact', { n: 3 }), 'void'], [o('win_sets', { side: 'A', n: 3 }), 'void'], [o('win_sets', { side: 'B', n: 3 }), 'void']
    ], chez('Unibet', un));
    verdicts([[o('both_set', oui), 'won'], [o('both_set', non), 'lost'], [o('sets_exact', { n: 3 }), 'won'], [o('sets_exact', { n: 2 }), 'lost'], [o('setn', { set: 2, side: 'B' }), 'won'], [o('setn', { set: 3, side: 'A' }), 'void']], chez('Unibet', egal));
    verdicts([[o('set_tb', { set: 2, yes: true }), 'won'], [o('set_tb', { set: 2, yes: false }), 'lost']], chez('Unibet', '6-3 6-6 ret.'));
    // Pinnacle ne garde que le vainqueur et le 1er set : un autre set déjà fini, sa règle n'en parle pas.
    verdicts([[o('setn', { set: 2, side: 'B' }), 'regle'], [plus('set_ou', 8.5, { set: 1 }), 'regle'], [o('setn', { set: 3, side: 'A' }), 'void'], [plus('games_player', 5.5, A), 'void'], [o('both_set', oui), 'void']], chez('Pinnacle', egal));
    // Forfait : tout est remboursé.
    verdicts([[o('setn', { set: 2, side: 'A' }), 'void'], [o('set1_match', { mf: 'BA' }), 'void'], [plus('games_player', 5.5, A), 'void'], [o('win_sets', { side: 'A', n: 3 }), 'void']], chez('Unibet', 'W/O'));
  });

  essai('foot : 2e mi-temps, écart, sans encaisser, qualification, corners et cartons d\'une équipe… réglés sur les faits du match', () => {
    const { BK } = site(), sur = r => mk => BK.Settle.evaluateTeam(mk, r, 'Football'), h1 = x => Object.assign({ per: 'h1' }, x), h2 = x => Object.assign({ per: 'h2' }, x);
    // 0-1 à la pause, 2-1 à la fin : la 2e mi-temps finit 2-0.
    const F = { a: 2, b: 1, m: [0, 1], prol: false, comp: 'Ligue 1', corners: [7, 4], jaunes: [2, 3], rouges: [0, 1], cadres: [5, 2], tirs: [12, 9], fautes: [10, 14], horsjeu: [1, 3], exclu: 1, pen: true, premier: 'B', dernier: 'A' };
    verdicts([
      [o('per_res', h2(A)), 'won'], [o('per_res', h2(X)), 'lost'], [o('per_dc', h2({ dc: '1X' })), 'won'], [o('per_dc', h2({ dc: 'X2' })), 'lost'], [plus('per_total', 1.5, h2()), 'won'], [plus('per_total', 2, h2()), 'void'], [plus('per_total', 2.25, h2()), 'halflost'], [moins('per_total', 1.5, h2()), 'lost'],
      [plus('per_team', 1.5, h2(A)), 'won'], [plus('per_team', 0.5, h1(B)), 'won'], [plus('per_team', 0.5, h1(A)), 'lost'], [o('per_hcp', h2({ side: 'A', line: -1.5 })), 'won'], [o('per_hcp', h1({ side: 'A', line: -0.5 })), 'lost'], [o('per_btts', h2(oui)), 'lost'], [o('per_btts', h2(non)), 'won'],
      [o('per_score', h2({ score: '2-0' })), 'won'], [o('per_score', h1({ score: '0-1' })), 'won'], [o('per_score', h1({ score: '1-0' })), 'lost'], [o('ht_most', { per: 'h2' }), 'won'], [o('ht_most', { per: 'h1' }), 'lost'], [o('ht_most', { per: 'eg' }), 'lost'],
      [o('both_halves', { side: 'A', yes: true }), 'lost'], [o('both_halves', { side: 'A', yes: false }), 'won'], [o('win_half', { side: 'A', yes: true }), 'won'], [o('win_half', { side: 'B', yes: true }), 'won'], [o('win_both', { side: 'A', yes: true }), 'lost'], [o('win_both', { side: 'A', yes: false }), 'won'],
      [o('margin', { side: 'A', min: 1, max: 1 }), 'won'], [o('margin', { side: 'A', min: 1 }), 'won'], [o('margin', { side: 'A', min: 2, max: 3 }), 'lost'], [o('margin', { side: 'B', min: 1 }), 'lost'], [o('range', { min: 2, max: 3 }), 'won'], [o('range', { min: 3 }), 'won'], [o('range', { min: 4 }), 'lost'], [o('range', { min: 0, max: 1 }), 'lost'],
      [o('clean', { side: 'A', yes: true }), 'lost'], [o('clean', { side: 'A', yes: false }), 'won'], [o('win_nil', { side: 'A', yes: true }), 'lost'], [o('win_nil', { side: 'A', yes: false }), 'won'], [o('win_match', A), 'won'], [o('win_match', B), 'lost'],
      [plus('dc_total', 2.5, { dc: '1X' }), 'won'], [plus('dc_total', 2.5, { dc: 'X2' }), 'lost'], [plus('dc_total', 3, { dc: '1X' }), null], [moins('dc_total', 3, { dc: 'X2' }), 'lost'], [o('dc_btts', { dc: '1X', yes: true }), 'won'], [o('dc_btts', { dc: 'X2', yes: true }), 'lost'], [o('dc_btts', { dc: '12', yes: false }), 'lost'],
      [plus('btts_total', 2.5, oui), 'won'], [moins('btts_total', 2.5, oui), 'lost'], [moins('btts_total', 3.5, non), 'lost'], [plus('btts_total', 3, oui), null],
      [plus('stat_team', 6.5, { quoi: 'corners', side: 'A' }), 'won'], [plus('stat_team', 4.5, { quoi: 'corners', side: 'B' }), 'lost'], [o('stat_most', { quoi: 'corners', side: 'A' }), 'won'], [o('stat_most', { quoi: 'corners', side: 'X' }), 'lost'],
      [plus('stat_ou', 6.5, { quoi: 'sot' }), 'won'], [plus('stat_ou', 21, { quoi: 'shots' }), 'void'], [plus('stat_ou', 24.5, { quoi: 'fouls' }), 'lost'], [plus('stat_ou', 3.5, { quoi: 'offs' }), 'won'], [plus('stat_team', 13.5, { quoi: 'fouls', side: 'B' }), 'won'],
      // Un rouge vaut un carton, deux, ou aucun : réglé quand les trois lectures disent pareil (3, 4 ou 5 pour B).
      [plus('stat_team', 2.5, { quoi: 'cards', side: 'B' }), 'won'], [plus('stat_team', 3.5, { quoi: 'cards', side: 'B' }), null], [plus('stat_team', 5.5, { quoi: 'cards', side: 'B' }), 'lost'], [o('stat_most', { quoi: 'cards', side: 'B' }), 'won'],
      [o('red', oui), 'won'], [o('red', non), 'lost'], [o('pen', oui), 'won'], [o('pen', non), 'lost'], [o('last_team', A), 'won'], [o('last_team', B), 'lost'], [o('last_team', X), 'lost'], [o('overtime', oui), 'lost'], [o('overtime', non), 'won'],
      // En championnat, personne ne se qualifie sur ce score.
      [o('qualif', A), null]
    ], sur(F));
    // Ce que le site ignore ne se devine pas : pas de mi-temps, pas de fiche.
    verdicts([[o('per_res', h2(A)), null], [plus('per_total', 1.5, h2()), null], [o('ht_most', { per: 'h2' }), null], [o('win_half', { side: 'A', yes: true }), null], [plus('stat_team', 6.5, { quoi: 'corners', side: 'A' }), null], [o('red', non), null], [o('pen', non), null], [o('last_team', A), null], [o('overtime', non), null], [o('margin', { side: 'A', min: 1 }), 'won']], sur({ a: 2, b: 1 }));
    // Une mi-temps plus fournie que le score final : une erreur du fournisseur, rien n'est réglé dessus.
    verdicts([[plus('per_total', 0.5, h2()), null], [o('ht_most', { per: 'h2' }), null]], sur({ a: 1, b: 0, m: [2, 0] }));
    // 0-0 : pas besoin de la mi-temps ni des buteurs. 2-0 : la dernière équipe à marquer est la seule qui a marqué. Un nul : « vainqueur » est perdu ou remboursé.
    verdicts([[moins('per_total', 0.5, h2()), 'won'], [o('last_team', X), 'won'], [o('last_team', A), 'lost'], [o('clean', { side: 'B', yes: true }), 'won'], [o('win_match', A), null], [o('win_match', B), null], [o('range', { min: 0, max: 0 }), 'won']], sur({ a: 0, b: 0 }));
    verdicts([[o('last_team', A), 'won'], [o('last_team', B), 'lost'], [o('win_nil', { side: 'A', yes: true }), 'won'], [o('dc_btts', { dc: '1X', yes: false }), 'won']], sur({ a: 2, b: 0 }));
    // Trois lectures des cartons qui ne disent pas la même équipe.
    verdicts([[o('stat_most', { quoi: 'cards', side: 'B' }), null], [o('stat_most', { quoi: 'cards', side: 'A' }), null]], sur({ a: 1, b: 0, jaunes: [3, 2], rouges: [0, 1] }));
    // Qui passe : les tirs au but, puis la prolongation, le disent toujours ; 90 minutes, seulement dans une coupe à un match.
    verdicts([[o('qualif', A), 'won'], [o('qualif', B), 'lost']], sur({ a: 2, b: 1, comp: 'Coupe de France' }));
    verdicts([[o('qualif', A), null]], sur({ a: 1, b: 1, comp: 'Coupe de France' }));
    verdicts([[o('qualif', B), 'won'], [o('qualif', A), 'lost'], [o('overtime', oui), 'won']], sur({ a: 1, b: 1, p: [1, 1], t: [3, 4], prol: true, comp: 'Ligue des champions' }));
    // Retour gagné 1-0 par A (aller perdu 0-1), puis 2-1 après prolongation : 1-1 en prolongation, le score ne dit pas qui passe. 2-0 : A.
    verdicts([[o('qualif', A), null]], sur({ a: 1, b: 0, p: [2, 1], prol: true }));
    verdicts([[o('qualif', A), 'won']], sur({ a: 1, b: 0, p: [2, 0], prol: true }));
  });

  essai('basket, NFL : quart-temps, mi-temps et prolongation ; réglé seulement si toutes les règles disent pareil', () => {
    const { BK } = site(), sur = r => mk => BK.Settle.evaluateTeam(mk, r, 'Basketball'), p = (per, x) => Object.assign({ per }, x);
    const Q = [[30, 25], [20, 25], [22, 24], [28, 26]];                    // 50-50 à la pause, 100-100 au bout du temps
    const P = { a: 112, b: 108, m: [50, 50], q: Q.concat([[12, 8]]), prol: true };
    verdicts([
      [o('per_res', p('q1', A)), 'won'], [o('per_res', p('q2', B)), 'won'], [o('per_res', p('q4', A)), 'won'], [plus('per_total', 53.5, p('q4')), 'won'], [plus('per_team', 23.5, p('q3', B)), 'won'], [o('per_hcp', p('q1', { side: 'B', line: 5.5 })), 'won'], [o('per_hcp', p('h1', { side: 'A', line: -0.5 })), 'lost'], [o('per_dc', p('q2', { dc: '1X' })), 'lost'],
      // 2e mi-temps : 50-50 sans la prolongation, 62-58 avec.
      [plus('per_total', 99.5, p('h2')), 'won'], [plus('per_total', 110.5, p('h2')), null], [o('per_res', p('h2', A)), null], [o('win_half', { side: 'A', yes: true }), null], [o('win_half', { side: 'B', yes: true }), 'lost'], [o('overtime', oui), 'won'], [o('overtime', non), 'lost'], [o('margin', { side: 'A', min: 1, max: 12 }), 'won'], [plus('res_total', 219.5, A), 'won']
    ], sur(P));
    const N = { a: 100, b: 98, m: [50, 50], q: [[30, 25], [20, 25], [22, 24], [28, 24]], prol: false };
    verdicts([[o('per_res', p('h2', A)), 'won'], [plus('per_total', 97.5, p('h2')), 'won'], [plus('per_total', 98.5, p('h2')), 'lost'], [o('overtime', non), 'won'], [o('win_both', { side: 'A', yes: true }), 'lost'], [o('win_half', { side: 'A', yes: true }), 'won'], [o('ht_most', { per: 'h1' }), 'won']], sur(N));
    // À égalité dans un quart-temps : remboursé chez l'un, perdu chez l'autre.
    verdicts([[o('per_res', p('q1', A)), null], [o('per_res', p('q1', X)), 'won'], [o('per_dc', p('q1', { dc: '1X' })), 'won']], sur(Object.assign({}, N, { q: [[25, 25]].concat(Q.slice(1)) })));
    // Le détail inconnu : seule la 1re mi-temps se règle. Sans savoir s'il y a eu prolongation, pas la 2e.
    verdicts([[o('per_res', p('q1', A)), null], [plus('per_total', 97.5, p('h2')), null], [o('per_hcp', p('h1', { side: 'A', line: 0.5 })), 'won'], [o('overtime', non), null]], sur({ a: 100, b: 98, m: [50, 50] }));
    verdicts([[plus('per_total', 97.5, p('h2')), 'won']], sur({ a: 100, b: 98, m: [50, 50], prol: false }));
  });

  essai('hockey, volley, MMA, rugby : périodes, points des sets, méthode et round', () => {
    const { BK } = site(), sur = (sport, r) => mk => BK.Settle.evaluateTeam(mk, r, sport), p = (per, x) => Object.assign({ per }, x);
    // 2-2 au bout de 60 minutes, A gagne en prolongation : la « 1re période » suffit à ce qui la concerne.
    const H = { a: 2, b: 2, ot: 'A', m: [1, 0], q: [[1, 0], [0, 1], [1, 1]] };
    verdicts([[o('per_dc', p('p1', { dc: '1X' })), 'won'], [o('per_res', p('p2', B)), 'won'], [o('per_res', p('p3', X)), 'won'], [plus('per_total', 1.5, p('p3')), 'won'], [plus('per_team', 0.5, p('p2', A)), 'lost'], [o('overtime', oui), 'won'], [o('overtime', non), 'lost'], [o('range', { min: 4, max: 4 }), 'won']], sur('Hockey', H));
    verdicts([[o('per_res', p('p2', B)), null], [o('per_dc', p('p1', { dc: 'X2' })), 'lost'], [o('overtime', non), 'won']], sur('Hockey', { a: 3, b: 1, m: [1, 0] }));
    // 3-1 : 25-20 22-25 25-23 25-18 (97 points à 86).
    const V = { a: 3, b: 1, q: [[25, 20], [22, 25], [25, 23], [25, 18]] };
    verdicts([[o('per_res', p('s2', B)), 'won'], [o('per_res', p('s5', A)), 'void'], [plus('per_total', 44.5, p('s1')), 'won'], [plus('per_total', 45, p('s1')), 'void'], [o('per_hcp', p('s4', { side: 'B', line: 7.5 })), 'won'], [plus('pts_ou', 182.5), 'won'], [moins('pts_ou', 183), 'void'], [o('pts_hcp', { side: 'A', line: -10.5 }), 'won'], [o('pts_hcp', { side: 'B', line: 10.5 }), 'lost'], [o('both_set', oui), 'won']], sur('Volleyball', V));
    verdicts([[plus('pts_ou', 182.5), null], [o('per_res', p('s2', B)), null], [o('both_set', oui), 'won']], sur('Volleyball', { a: 3, b: 1, q: V.q.slice(0, 3) }));
    verdicts([[o('both_set', oui), 'lost'], [o('both_set', non), 'won']], sur('eSport', { a: 2, b: 0 }));
    const c = (winner, fin, round) => sur('MMA', { winner, fin, round, minute: '3:12' });
    verdicts([[o('fight_how', { fin: 'sub' }), 'won'], [o('fight_how', { fin: 'ko' }), 'lost'], [o('fight_how', { fin: 'lim' }), 'won'], [o('fight_how', { fin: 'dec' }), 'lost'], [o('fight_round', { n: 2 }), 'won'], [o('fight_round', { n: 3 }), 'lost'], [o('fight_win_round', { side: 'A', n: 2 }), 'won'], [o('fight_win_round', { side: 'B', n: 2 }), 'lost'], [o('fight_win_round', { side: 'A', n: 1 }), 'lost']], c('A', 'sub', 2));
    verdicts([[o('fight_how', { fin: 'dec' }), 'won'], [o('fight_how', { fin: 'lim' }), 'lost'], [o('fight_round', { n: 3 }), 'lost'], [o('fight_win_round', { side: 'B', n: 3 }), 'lost']], c('B', 'dec', 3));
    verdicts([[o('fight_how', { fin: 'dec' }), null], [o('fight_round', { n: 1 }), null], [o('fight_win_round', { side: 'A', n: 1 }), null], [o('fight_win_round', { side: 'B', n: 1 }), 'lost']], c('A', undefined, undefined));
    verdicts([[o('fight_how', { fin: 'dec' }), null], [o('fight_win_round', { side: 'A', n: 1 }), null]], c('X', 'dec', 3));
    verdicts([[o('per_res', p('h2', B)), 'won'], [plus('per_total', 20.5, p('h2')), 'won'], [o('margin', { side: 'A', min: 1, max: 12 }), 'won'], [o('win_match', A), 'won']], sur('Rugby', { a: 24, b: 20, m: [14, 6], prol: false }));
  });

  essai('marchés précis : le même match vu de l\'autre camp donne le même sort ; un pari et son contraire ne gagnent jamais ensemble', () => {
    const { BK } = site(), { Markets: M, Settle: SE, Sports: S } = BK, env = x => (x == null ? x : typeof x === 'string' ? { A: 'B', B: 'A', X: 'X' }[x] || x : [x[1], x[0]]);
    const retourne = r => { const n = Object.assign({}, r, { a: r.b, b: r.a }); ['m', 'p', 't', 'corners', 'jaunes', 'rouges', 'tirs', 'cadres', 'fautes', 'horsjeu', 'premier', 'dernier', 'ot', 'winner'].forEach(k => { if (r[k] != null) n[k] = env(r[k]); }); if (r.q) n.q = r.q.map(env); return n; };
    const FAITS = {
      buts: [{ a: 2, b: 1, m: [0, 1], prol: false, comp: 'Coupe de France', corners: [7, 4], jaunes: [2, 3], rouges: [0, 1], cadres: [5, 2], tirs: [12, 9], fautes: [10, 14], horsjeu: [1, 3], exclu: 1, pen: false, premier: 'B', dernier: 'A', q: [[0, 1], [1, 0], [1, 0]] }, { a: 0, b: 0, prol: true, p: [0, 1], ot: 'B', pen: true, exclu: 0, corners: [3, 3], jaunes: [1, 1], rouges: [0, 0], cadres: [1, 1], tirs: [4, 7], fautes: [9, 9], horsjeu: [0, 0] }, { a: 24, b: 9, m: [10, 9], prol: false }],
      points: [{ a: 112, b: 108, m: [50, 50], q: [[30, 25], [20, 25], [22, 24], [28, 26], [12, 8]], prol: true }, { a: 24, b: 31, m: [14, 10], q: [[7, 3], [7, 7], [3, 14], [7, 7]], prol: false }], sets: [{ a: 3, b: 1, q: [[25, 20], [22, 25], [25, 23], [25, 18]] }, { a: 0, b: 3, q: [[20, 25], [22, 25], [23, 25]] }, { a: 1, b: 2 }],
      duel: [{ winner: 'A', fin: 'sub', round: 2, minute: '3:12' }, { winner: 'B', fin: 'dec', round: 3 }, { winner: 'X' }], tennis: ['6-4 3-6 7-6(5)', '4-6 2-6', '6-0 6-0', '3-6 7-6 4-6 6-4 7-5']
    };
    const juge = (mk, r, sport) => (S.kind(sport) === 'tennis' ? SE.evaluate(mk, r) : SE.evaluateTeam(mk, r, sport)), OPP = { won: 'lost', lost: 'won', void: 'void', halfwon: 'halflost', halflost: 'halfwon' };
    let n = 0, regles = 0;
    for (const sport of SPORTS) for (const f of FAITS[S.kind(sport)]) {
      const r = typeof f === 'string' ? SE.parseScore(f) : f, r2 = typeof f === 'string' ? SE.swap(r) : retourne(f);
      PARIS(BK, sport).forEach(mk => {
        const v = juge(mk, r, sport); n++;
        if (v) regles++;
        assert.equal(juge(M.flip(mk), r2, sport), v, sport + ' · ' + court(mk) + ' retourné, sur ' + JSON.stringify(f));
        // Son contraire : plus / moins, oui / non (deux paris en un : perdre l'un ne fait pas gagner l'autre).
        if (/^(?:res_total|res_btts|dc_total|dc_btts|btts_total)$/.test(mk.type)) return;
        const c = mk.ou ? Object.assign({}, mk, { ou: mk.ou === 'over' ? 'under' : 'over' }) : mk.yes != null ? Object.assign({}, mk, { yes: !mk.yes }) : null;
        if (c) assert.equal(juge(c, r, sport), v ? OPP[v] : v, sport + ' · le contraire de ' + court(mk) + ' sur ' + JSON.stringify(f));
      });
    }
    assert.ok(n > 4000 && regles > n * 0.6, regles + ' réglés sur ' + n);
  });

  essai('résultats : ce qui se réglera tout seul, sport par sport, avec et sans le détail du serveur', () => {
    const x = site(), R = x.BK.Resultats;
    x.BK.Store.boot(null);
    const s = (sport, mk) => R.source(sport, mk) || '-', T = [
      ['Football', o('per_res', { per: 'h2', side: 'A' }), 'mi', 'mi'], ['Football', o('ht_most', { per: 'h2' }), 'mi', 'mi'], ['Rugby', plus('per_total', 20.5, { per: 'h2' }), 'mi', 'mi'], ['Handball', o('win_half', { side: 'A', yes: true }), 'mi', 'mi'], ['Football', o('margin', { side: 'A', min: 1 }), 'score', 'score'],
      ['Football', o('win_match', A), 'score', 'score'], ['Football', o('overtime', oui), 'score', 'score'], ['Football', plus('stat_team', 4.5, { quoi: 'corners', side: 'A' }), 'fiche', 'fiche'], ['Football', o('last_team', A), 'fiche', 'fiche'], ['Football', plus('stat_ou', 22.5, { quoi: 'fouls' }), '-', 'fiche'], ['Football', o('pen', oui), '-', 'fiche'], ['Football', o('red', oui), '-', 'fiche'],
      ['Basketball', o('per_res', { per: 'q1', side: 'A' }), '-', 'mi'], ['Basketball', o('per_hcp', { per: 'h1', side: 'A', line: -3.5 }), 'mi', 'mi'], ['Basketball', o('per_res', { per: 'h2', side: 'A' }), '-', 'mi'], ['Basketball', o('overtime', oui), '-', 'mi'], ['Basketball', o('margin', { side: 'A', min: 1, max: 12 }), 'score', 'score'],
      ['Hockey', o('per_res', { per: 'p2', side: 'A' }), '-', 'mi'], ['Hockey', o('overtime', oui), 'score', 'score'], ['Volleyball', o('both_set', oui), 'score', 'score'], ['Volleyball', plus('pts_ou', 180.5), '-', 'mi'], ['MMA', o('fight_how', { fin: 'ko' }), 'fiche', 'fiche'], ['Boxe', o('winner', A), '-', '-'], ['Baseball', o('margin', { side: 'A', min: 2 }), 'score', 'score']];
    eq(T.map(([sp, mk, sans]) => sp + ' ' + court(mk) + ' ' + s(sp, mk)), T.map(([sp, mk, sans]) => sp + ' ' + court(mk) + ' ' + sans));
    x.BK.Store.access.detail = true;
    eq(T.map(([sp, mk]) => sp + ' ' + court(mk) + ' ' + s(sp, mk)), T.map(([sp, mk, , avec]) => sp + ' ' + court(mk) + ' ' + avec));
  });

  essai('statistiques : un pari sur un camp compte pour lui, un total pour personne', () => {
    const { BK } = site(), P = BK.Precis;
    eq([o('setn', { set: 2, side: 'B' }), o('per_res', { per: 'h2', side: 'X' }), o('margin', { side: 'A', min: 1 }), o('clean', { side: 'A', yes: true }), o('clean', { side: 'A', yes: false }), plus('dc_total', 2.5, { dc: 'X2' }), plus('dc_total', 2.5, { dc: '12' }), o('set1_match', { mf: 'AB' }), plus('stat_ou', 8.5, { quoi: 'sot' }), o('ht_most', { per: 'h2' })].map(mk => P.joue(mk)), ['B', null, 'A', 'A', null, 'B', null, 'B', null, null]);
  });

  /* ── Ce qu'il ne doit jamais lire de travers ─────────────────────────────── */
  /** « total over 2.5 · 10 » : une phrase tapée ou dictée, son pari et sa mise. */
  const phrase = (BK, t, fin) => {
    const O = { noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: 10, bankroll: 1000, auj: '2026-12-29', now: Date.UTC(2026, 11, 29, 9), sport: null }, r = BK.Phrase.lire(t + (fin == null ? ' 10 € à 1,85' : fin), O);
    return r.lignes.map(s => court(s.mk)).join(' + ') + (r.mise ? ' · ' + r.mise : '');
  };
  const lis = (BK, sport, m, p, noms) => { const [a, b] = noms || PARIS.CAMPS[sport]; return court(BK.Markets.parseAny(m, p, a, b, sport)); };
  essai('« au moins 10 », « 2 ou plus », « 3 maximum » : le bon sens, le bon demi-point', () => {
    const { BK } = site();
    for (const [sport, m, p, voulu] of [
      ['Football', 'Nombre de corners', 'Au moins 10', 'corners over 9.5'], ['Football', 'Nombre de buts', 'Au moins 3 buts', 'total over 2.5'], ['Football', 'Nombre de buts', '2 buts ou plus', 'total over 1.5'], ['Football', 'Nombre de buts', '3+', 'total over 2.5'], ['Football', 'Nombre de buts', 'Au plus 3 buts', 'total under 3.5'],
      ['Football', 'Nombre de buts', '2 buts ou moins', 'total under 2.5'], ['Football', 'Nombre de buts', '2 buts maximum', 'total under 2.5'], ['Football', 'Nombre de buts', 'Plus de 2,5', 'total over 2.5'], ['Football', 'Nombre de buts de Lyon', 'Au moins 2', 'team_total A over 1.5'], ['Basketball', 'Nombre de points', 'Au moins 220 points', 'total over 219.5'],
      ['Football', 'Nombre de buts dans le match', 'Plus d\'un but', 'total over 1.5'], ['Football', '', 'Moins d\'un but dans le match', 'total under 0.5'], ['Football', '', 'Lyon marque plus d\'un but', 'team_total A over 1.5'],
      ['Football', 'Nombre exact de buts', '2 ou moins', 'range 0 2'], ['Football', 'Nombre exact de buts', 'Moins de 3', 'range 0 2'], ['Football', 'Marge de victoire', 'Lyon de 2 buts ou moins', 'margin A 1 2'], ['Football', '', 'Lyon gagne par moins de 3 buts d\'écart', 'margin A 1 2'], ['Football', '', 'Lyon gagne de 2 buts maximum', 'margin A 1 2'], ['Football', '', 'Lyon gagne par plus d\'un but', 'margin A 2'],
      ['Tennis', 'Nombre de jeux', 'Au moins 21', 'games_ou over 20.5'], ['Tennis', 'Nombre de sets', 'Au moins 4', 'sets_ou over 3.5'], ['MMA', 'Nombre de rounds', 'Au moins 2 rounds', 'rounds over 1.5'], ['Football', 'Nombre de buts en 2e mi-temps', 'Au moins 2', 'per_total h2 over 1.5']
    ]) assert.equal(lis(BK, sport, m, p), voulu, m + ' / ' + p);
  });

  essai('« perd », « ne gagne pas », « ne marque pas » : jamais lu comme « gagne »', () => {
    const { BK } = site();
    for (const [sport, m, p, voulu] of [
      ['Tennis', '', 'Sinner perd', 'libre'], ['Tennis', 'Vainqueur du match', 'Sinner ne gagne pas', 'libre'], ['Tennis', '', 'Sinner perd un set', 'win_a_set B'], ['Tennis', '', 'Sinner ne perd pas un set', 'win_nil A oui'], ['Tennis', '', 'Sinner ne gagne pas le 1er set', 'set1 B'], ['Tennis', '', 'Sinner perd le 2e set', 'setn 2 B'],
      ['Football', 'Résultat', 'Lyon ne gagne pas', 'libre'], ['Football', '', 'Lyon ne marque pas', 'team_total A under 0.5'], ['Football', '', 'Lyon encaisse', 'clean A non'], ['Football', '', 'Lyon n\'encaisse pas', 'clean A oui'], ['Football', '', 'Lyon ne mène pas à la mi-temps', 'libre']
    ]) assert.equal(lis(BK, sport, m, p), voulu, m + ' / ' + p);
  });

  essai('« Oui », « Non » à côté d\'un marché : le seuil, le camp et la négation sont dans le marché', () => {
    const { BK } = site();
    for (const [sport, m, voulu, non] of [
      ['Football', 'Plus de 1,5 but en 2e mi-temps', 'per_total h2 over 1.5', 'per_total h2 under 1.5'], ['Football', 'Au moins un but en 2e mi-temps', 'per_total h2 over 0.5', 'per_total h2 under 0.5'], ['Football', 'Les 2 équipes marquent et plus de 2,5 buts', 'btts_total oui over 2.5', 'libre'], ['Football', 'Lyon marque au moins 2 buts', 'team_total A over 1.5', 'team_total A under 1.5'],
      ['Football', 'Plus de 2 buts', 'total over 2.5', 'total under 2.5'], ['Football', 'Lyon gagne au moins une mi-temps', 'win_half A oui', 'win_half A non'], ['Football', 'Match nul', 'res X', 'libre'], ['Football', 'Pas de carton rouge', 'red non', 'red oui'], ['Football', 'Au moins un carton rouge', 'red oui', 'red non'], ['Football', 'Pas de prolongation', 'overtime non', 'overtime oui'],
      ['Football', 'Pas de but en 2e mi-temps', 'per_total h2 under 0.5', 'per_total h2 over 0.5'], ['Football', 'Lyon ne marque pas', 'team_total A under 0.5', 'team_total A over 0.5'], ['Football', 'Lyon n\'encaisse pas', 'clean A oui', 'clean A non'], ['Football', 'Lyon perd', 'libre', 'libre'], ['MMA', 'Gane gagne au 1er round', 'fight_win_round A 1', 'libre'], ['MMA', 'Le combat va à la décision', 'fight_dec oui', 'fight_dec non'], ['MMA', 'Gane ne gagne pas par KO', 'libre', 'libre'],
      ['Tennis', 'Pas de tie-break', 'tiebreak non', 'tiebreak oui'], ['Tennis', 'Tie-break dans le match', 'tiebreak oui', 'tiebreak non'], ['Tennis', 'Pas de tie-break au 1er set', 'set_tb 1 non', 'set_tb 1 oui'], ['Tennis', 'Le match va au 3e set', 'sets_ou over 2.5', 'sets_ou under 2.5'], ['Tennis', 'Au moins 3 sets', 'sets_ou over 2.5', 'sets_ou under 2.5'], ['Tennis', 'Sinner perd un set', 'win_a_set B', 'libre'],
      ['Tennis', 'Les deux joueurs remportent au moins un set', 'both_set oui', 'both_set non']
    ]) eq([lis(BK, sport, m, 'Oui'), lis(BK, sport, m, 'Non'), lis(BK, sport, 'Oui', m)], [voulu, non, voulu], m);
    eq([lis(BK, 'Football', 'Nombre de cartons rouges', 'Plus de 0,5'), lis(BK, 'Football', 'Nombre de cartons rouges', 'Moins de 0,5'), lis(BK, 'Football', 'Nombre de cartons rouges', 'Plus de 1,5'), lis(BK, 'Football', '', '2 cartons rouges'), lis(BK, 'Football', '', 'Plus d\'un penalty'), lis(BK, 'Tennis', 'Nombre de tie-breaks', 'Plus de 0,5'), lis(BK, 'Tennis', 'Nombre de tie-breaks', 'Plus de 1,5')],
      ['red oui', 'red non', 'libre', 'libre', 'libre', 'tiebreak oui', 'libre']);
    // « … : non » au bout d'un seul texte : le contraire, ou rien du tout. Jamais le pari lui-même.
    for (const [sport, t, voulu] of [
      ['Football', 'Plus de 4,5 corners : non', 'corners under 4.5'], ['Football', 'Moins de 4,5 corners - Non', 'corners over 4.5'], ['Football', 'Plus de 4 corners : non', 'corners under 4.5'], ['Football', 'Lyon plus de 4,5 corners : non', 'stat_team corners A under 4.5'],
      ['Football', 'Plus de 24,5 tirs : non', 'stat_ou shots under 24.5'], ['Football', 'Plus de 2,5 buts : non', 'total under 2.5'], ['Football', 'Plus de 1,5 but en 2e mi-temps : non', 'per_total h2 under 1.5'], ['Football', 'Lyon marque en 2e mi-temps : non', 'per_team h2 A under 0.5'],
      ['Football', 'Les deux équipes marquent : non', 'btts non'], ['Football', 'Lyon gagne sans encaisser : non', 'win_nil A non'], ['Football', 'Lyon gagne : non', 'libre'], ['Football', 'Lyon gagne par 2 buts : non', 'libre'], ['Football', 'Les 2 équipes marquent et plus de 2,5 buts : non', 'libre'],
      ['Football', 'Plus de 4,5 corners : oui', 'corners over 4.5'], ['Football', 'Plus de 4,5 corners', 'corners over 4.5'], ['Tennis', 'Plus de 9,5 jeux au 1er set : non', 'set_ou 1 under 9.5'], ['Tennis', 'Sinner plus de 12,5 jeux : non', 'games_player A under 12.5'],
      ['Tennis', 'Plus de 22,5 jeux : non', 'games_ou under 22.5'], ['Tennis', 'Les deux joueurs gagnent un set : non', 'both_set non'], ['Tennis', 'Sinner ne perd pas un set : non', 'win_nil A non'], ['Tennis', 'Sinner gagne un set : non', 'libre'], ['Tennis', 'Sinner gagne en 3 sets : non', 'libre']
    ]) assert.equal(lis(BK, sport, '', t), voulu, t);
    // Deux conditions en un seul pari : ni l'une ni l'autre toute seule.
    for (const t of ['Lyon gagne et se qualifie', 'Qualification et vainqueur : Lyon']) assert.equal(lis(BK, 'Football', '', t), 'libre', t);
  });

  essai('un chiffre dans le nom d\'un club (76ers, Schalke 04, 1. FC Köln, G2) ne devient jamais la ligne du pari', () => {
    const { BK } = site(), { Markets: M } = BK, rates = [];
    for (const [sport, a, b] of [['Basketball', 'Philadelphia 76ers', 'Boston Celtics'], ['Football US', 'Dallas Cowboys', 'San Francisco 49ers'], ['Football', 'Schalke 04', 'Mainz 05'], ['Football', '1. FC Köln', 'TSV 1860 Munich'], ['eSport', 'G2', '100 Thieves'], ['Handball', 'Paris 92', 'Bourg-de-Péage'], ['Rugby', 'Racing 92', 'La Rochelle']]) PARIS.quelques(BK, sport, 4).forEach(mk => {
      const d = M.describe(mk, a, b, sport);
      for (const [m, p] of [[d.market, d.pick], ['', d.market + ' ' + d.pick]]) { const r = cle(M.parseAny(m, p, a, b, sport)); if (r !== cle(mk)) rates.push(a + ' - ' + b + ' · ' + m + ' | ' + p + ' → ' + r); }
    });
    eq(rates.slice(0, 10), [], rates.length + ' ratés');
    eq([lis(BK, 'Basketball', '', '76ers : plus de 110,5 points', ['76ers', 'Celtics']), lis(BK, 'Basketball', 'Vainqueur du match', '76ers', ['Philadelphia 76ers', 'Celtics'])], ['team_total A over 110.5', 'winner A']);
  });

  essai('une chose que le site ne compte pas (poteaux, remplacements, buts de la tête) n\'est jamais un nombre de buts', () => {
    const { BK } = site(), CHOSES = { Football: ['poteaux', 'arrêts', 'passes', 'tacles', 'dribbles', 'remplacements', 'centres', 'interventions de la VAR', 'coups francs', 'buts de la tête', 'buts contre son camp'], Basketball: ['rebonds', 'lancers francs', 'balles perdues', 'temps morts'], Tennis: ['balles de break', 'balles de set', 'points', 'minutes'], Rugby: ['pénalités', 'drops', 'mêlées', 'plaquages'], Hockey: ['pénalités', 'arrêts', 'power plays'] };
    for (const sport of Object.keys(CHOSES)) for (const c of CHOSES[sport]) {
      const [a, b] = PARIS.CAMPS[sport];
      for (const [m, p] of [['', 'Plus de 2,5 ' + c], ['Nombre de ' + c, 'Plus de 2,5'], ['Nombre total de ' + c + ' dans le match', 'Moins de 2,5'], [a + ' : nombre de ' + c, 'Plus de 2,5'], ['Plus de 2,5 ' + c, 'Oui'], ['', a + ' : plus de 2,5 ' + c]]) assert.equal(lis(BK, sport, m, p), 'libre', m + ' | ' + p);
      for (const t of [`${a} - ${b} plus de 2,5 ${c}`, `${a} - ${b} au moins 3 ${c}`, `${a} plus de 2,5 ${c} contre ${b}`]) eq(phrase(BK, t), 'libre · 10', t);
    }
    // Les noms habituels d'un total, eux, se lisent.
    for (const m of ['Nombre total de buts dans le match (temps réglementaire)', 'Total buts', 'Total', 'Totaux', 'Plus/Moins', 'Plus de / Moins de', 'Over/Under', 'Nombre de buts - Ligne alternative', 'Total de buts - Alternatif', 'Nb total de buts', 'Buts dans le match', 'Total de buts asiatique']) assert.equal(lis(BK, 'Football', m, 'Plus de 2,5'), 'total over 2.5', m);
    eq([lis(BK, 'Football', 'Total de buts par équipe', 'Lyon - Plus de 1,5'), lis(BK, 'Football', 'Total de buts par équipe', 'Plus de 1,5'), lis(BK, 'Football', '', 'Plus de 0,5 but par mi-temps')], ['team_total A over 1.5', 'libre', 'libre']);
  });

  essai('« la », « le », « de » ne désignent pas une équipe : La Rochelle, Le Havre, Le Mans', () => {
    const { BK } = site(), R = ['La Rochelle', 'Clermont'], H = ['Lille', 'Le Havre'];
    eq([lis(BK, 'Rugby', 'Nombre de points de la rencontre', 'Plus de 45,5', R), lis(BK, 'Football', 'Nombre de buts dans le match', 'Plus de 2,5', H), lis(BK, 'Rugby', 'Résultat de la 2e mi-temps', 'Clermont', R), lis(BK, 'Rugby', '', 'Vainqueur du match La Rochelle', R), lis(BK, 'Football', 'Nombre de buts du Havre', 'Plus de 1,5', H)],
      ['total over 45.5', 'total over 2.5', 'per_res h2 B', 'win_match A', 'team_total B over 1.5']);
  });

  essai('un marché que le site ne connaît pas reste en toutes lettres : jamais « il gagne le match »', () => {
    const { BK } = site(), L = {
      Football: ['Prochain but', 'Course à 3 corners', 'Vainqueur de la Ligue 1', 'Dernier corner', 'Homme du match', 'Équipe qui engage', 'Relégation', 'Podium', 'Meilleure attaque', 'Résultat à la 10e minute', 'Résultat des 10 premières minutes', 'Résultat après 15 minutes', 'Gagne en étant mené', 'Vainqueur en remontant', 'Mène au score à un moment', 'Remontée', 'Premier carton', 'Résultat du reste du match', 'Résultat - temps restant', 'Équipe qui marque le prochain but'],
      Basketball: ['Course à 20 points', 'Vainqueur de la conférence Ouest', 'Première équipe à 10 points', 'Premier panier', 'Vainqueur du titre NBA', 'Quart-temps le plus prolifique', 'Vainqueur de chaque quart-temps', 'Vainqueur après avoir été mené', 'MVP'],
      Tennis: ['Vainqueur du tournoi', 'Vainqueur du 5e jeu', 'Vainqueur du jeu 6', 'Vainqueur du point 3', 'Premier break', 'Premier ace', 'Nombre d\'aces', 'Aces au 1er set', 'Aces et doubles fautes', 'Balles de break', 'Débreak', 'Premier à servir', 'Gagne après avoir perdu le 1er set', 'Atteint la finale', 'Remonte un set de retard', 'Remporte le tournoi']
    }, LIGUE = { Football: 'Ligue 1', Basketball: 'NBA', Tennis: 'ATP Doha' };
    for (const sport of Object.keys(L)) {
      const [a, b] = PARIS.CAMPS[sport], qui = lis(BK, sport, '', a);
      assert.ok(/^(?:res|winner) A$/.test(qui), 'le nom seul, lui, dit « il gagne »');
      for (const m of L[sport]) {
        // Écrit en deux cases, en une seule, puis sur trois mises en page de ticket.
        for (const [x, y] of [[m, a], ['', m + ' : ' + a], ['', a + ' ' + m]]) assert.equal(lis(BK, sport, x, y), 'libre', x + ' | ' + y);
        for (const t of [`Winamax\nSimple\n${a} - ${b}\n${LIGUE[sport]} · 20/12 20:45\n${m} : ${a} 1,85`, `Betclic\nSimple\n${a}\n${m}\n1,85\n${a} - ${b}\n${LIGUE[sport]} • 20/12 à 20:45`, `Simple\n${LIGUE[sport]} · 20/12 20:45\n${a} - ${b}\n${m}\n${a} 1,85`]) assert.equal(ticket(BK, t + PIED), 'libre', t);
      }
    }
    // Un mot de décor à côté du nom n'empêche pas de le lire.
    for (const d of ['Pari du jour', 'Grosse cote', 'Mon pari', 'Cote boostée', 'Pari validé', 'Statut : en cours', 'Partager mon pari', 'À venir', 'Pari pris le 20/12', 'Jouer comporte des risques : endettement, dépendance', '18+', 'Voir le match', 'Freebet utilisé', 'Journée 17']) assert.equal(ticket(BK, `Simple\nLyon - Lille\nLyon 1,85\n${d}` + PIED), 'res A', d);
  });

  essai('ticket d\'un match en direct : la période et le chrono n\'entrent jamais dans le pari ; un vrai pari sur une période, si', () => {
    const { BK } = site(), K = 'Los Angeles Lakers 78\nGolden State Warriors 81\n', F = 'Lyon 1\nLille 0\n', T = 'Jannik Sinner 6 3\nCasper Ruud 4 2\n', H = 'Boston Bruins 2\nEdmonton Oilers 1\n', cas = [];
    for (const e of ['QT3 04:12', 'QT3', 'Q3 04:12', '3e QT', '3e quart-temps 04:12', '3ème QT - 04:12', 'Q3 | 04:12', 'Q3 · 04:12', 'Mi-temps', 'MT', 'Prolongation'])
      cas.push([`Simple\nLive\n${e}\n${K}Los Angeles Lakers\nVainqueur du match\n2,15`, 'winner A'], [`Simple\n${K}${e}\nPlus de 220,5\nNombre de points\n2,15`, 'total over 220.5'], [`Simple\n${e}\nNombre de points\nPlus de 220,5\n2,15\n${K}`, 'total over 220.5']);
    for (const e of ['2e mi-temps 67\'', '2ème mi-temps', '67\'', '2e MT 67:12', 'MT2 67\'', '1re MT 23\'', 'Mi-temps', '2e mi-temps - 67\'', 'Deuxième mi-temps'])
      cas.push([`Simple\nLive\n${e}\n${F}Lyon\nRésultat du match\n2,15`, 'res A'], [`Simple\n${F}${e}\nPlus de 2,5\nNombre de buts\n2,15`, 'total over 2.5'], [`Simple\n${e}\nNombre de buts\nPlus de 2,5\n2,15\n${F}`, 'total over 2.5']);
    for (const e of ['Set 2', '2e set', 'Set 2 3-2', '2ème set', 'S2'])
      cas.push([`Simple\nLive\n${e}\n${T}Jannik Sinner\nVainqueur du match\n1,55`, 'winner A'], [`Simple\n${T}${e}\nPlus de 21,5\nNombre de jeux\n1,85`, 'games_ou over 21.5'], [`Simple\n${e}\nVainqueur\nJannik Sinner\n1,55\n${T}`, 'winner A']);
    for (const e of ['3e période 12:04', 'P3 12:04', '3e période', 'P3', '3e tiers']) cas.push([`Simple\nLive\n${e}\n${H}Boston Bruins\nVainqueur du match\n1,55`, 'winner A'], [`Simple\n${H}${e}\nPlus de 5,5\nNombre de buts\n1,85`, 'total over 5.5']);
    cas.push(['Simple\nLyon - Lille\nRésultat 2e mi-temps\nLyon\n2,15', 'per_res h2 A'], ['Simple\nLyon - Lille\nNombre de buts - 2ème\nmi-temps\nPlus de 1,5\n2,15', 'per_total h2 over 1.5'], [`Simple\nLive\n2e mi-temps 67'\n${F}Nombre de buts - 2ème mi-temps\nPlus de 1,5\n2,15`, 'per_total h2 over 1.5'],
      [`Simple\nLive\nQT3 04:12\n${K}Vainqueur du 3e quart-temps\nLos Angeles Lakers\n2,15`, 'per_res q3 A'], [`Simple\nLive\nSet 2 3-2\n${T}Vainqueur du 2e set\nJannik Sinner\n1,55`, 'setn 2 A'], ['Simple\nJannik Sinner - Casper Ruud\nNombre de jeux dans le 1er\nset\nPlus de 9,5\n1,55', 'set_ou 1 over 9.5'],
      ['Gagné\nSimple\nLyon 2\nLille 1\nRésultat\n2e mi-temps\nLyon\n2,15', 'per_res h2 A'], ['Simple\nBoston Bruins - Edmonton Oilers\n2e période - Nombre de buts\nPlus de 1,5\n1,85', 'per_total p2 over 1.5']);
    eq(cas.map(([t, v]) => [t, ticket(BK, t.trim() + PIED), v]).filter(x => x[1] !== x[2]), []);
  });

  essai('tickets : chaque pari du site, sur quatre mises en page, est lu juste (un seul pari, le bon sport, la mise, la cote)', () => {
    const { BK } = site(), LIGUE = { Football: 'Ligue 1', Basketball: 'NBA', Tennis: 'ATP Doha', Hockey: 'NHL', Rugby: 'Top 14', MMA: 'UFC', 'Football US': 'NFL', Baseball: 'MLB', Handball: 'Starligue', Volleyball: 'Ligue A Volley', eSport: 'CS2' }, rates = [];
    const PAGES = [(m, p, x, l) => `Winamax\nSimple\n${x}\n${l} · 20/12 20:45\n${m} : ${p} 1,85`, (m, p, x, l) => `Betclic\nSimple\n${p}\n${m}\n1,85\n${x}\n${l} • 20/12 à 20:45`, (m, p, x, l) => `Simple\n${l} · 20/12 20:45\n${x}\n${m}\n${p} 1,85`, (m, p, x, l) => `Unibet\nPari simple\n${p} 1,85\n${m}\n${x}\n${l}, 20/12 20:45`];
    for (const sport of SPORTS) {
      const [a, b] = PARIS.CAMPS[sport];
      PARIS.quelques(BK, sport, 2).forEach((mk, i) => {
        const d = BK.Markets.describe(mk, a, b, sport), t = PAGES[i % 4](d.market, d.pick, a + ' - ' + b, LIGUE[sport] || sport) + PIED, l = BK.Ocr.parseAll(t, { today: '2026-12-20' }), x = l[0], s = x && x.selections[0];
        if (!(l.length === 1 && x.selections.length === 1 && cle(lue(BK, s, x)) === cle(mk) && x.stake === 10 && x.totalOdds === 1.85 && BK.Sports.canon(s.sport || x.sport) === sport)) rates.push(t + '\n→ ' + ticket(BK, t));
      });
    }
    eq(rates.slice(0, 5), [], rates.length + ' ratés');
  });

  essai('phrases : « prochain but », « à la 10e minute », « le jeu 6 » restent en toutes lettres', () => {
    const { BK } = site(), O = { noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: 10, bankroll: 1000, auj: '2026-12-29', now: Date.UTC(2026, 11, 29, 9), sport: null };
    const l = t => BK.Phrase.lire(t + ' 10 € à 1,85', O).lignes.map(s => court(s.mk)).join(' + ');
    for (const t of ['Lyon marque le prochain but contre Lille', 'prochain but Lyon contre Lille', 'Lyon mène à la 10e minute contre Lille', 'Lyon gagne le reste du match contre Lille', 'Lyon - Lille but avant la 30e minute', 'Lyon - Lille : plus de 0,5 but avant la 15e minute', 'Sinner gagne le jeu 6 contre Ruud', 'Sinner gagne le prochain jeu contre Ruud', 'Lakers premiers à 20 points contre Celtics', 'Lyon marque dans les 15 premières minutes contre Lille']) assert.equal(l(t), 'libre', t);
    eq(['Lyon - Lille plus de 1,5 but en 90 minutes', 'Lyon gagne contre Lille', 'Lyon gagne son prochain match contre Lille'].map(l), ['total over 1.5', 'res A', 'res A']);
  });

  essai('phrases : « plus d\'un but », « 2 buts ou moins », « au moins 2 buts en 2e mi-temps », « va au 3e set » ; la mise n\'est jamais prise dans le pari', () => {
    const { BK } = site();
    for (const [t, voulu] of [
      ['Lyon - Lille plus d\'un but', 'total over 1.5'], ['Lyon - Lille au moins un but', 'total over 0.5'], ['Lyon marque plus d\'un but contre Lille', 'team_total A over 1.5'], ['Lyon - Lille plus d\'un but en 2e mi-temps', 'per_total h2 over 1.5'], ['Lyon - Lille au moins 2 buts en 2e mi-temps', 'per_total h2 over 1.5'], ['Lyon - Lille au plus 2 buts en 2e mi-temps', 'per_total h2 under 2.5'],
      ['Lyon gagne par 2 buts ou moins contre Lille', 'margin A 1 2'], ['Lyon gagne de 2 buts maximum contre Lille', 'margin A 1 2'], ['Lyon gagne avec moins de 3 buts d\'écart contre Lille', 'margin A 1 2'], ['Lyon gagne par 2 buts ou plus contre Lille', 'hcp A -1.5'], ['Lyon gagne avec plus de 2,5 buts contre Lille', 'res_total A over 2.5'], ['Lyon - Lille au moins un carton rouge', 'red oui'], ['Lyon - Lille plus d\'un penalty', 'libre'], ['Lyon - Lille plus de 0,5 but par mi-temps', 'libre'],
      ['Schalke 04 - Mainz 05 plus de 2,5 buts', 'total over 2.5'], ['76ers plus de 110,5 points contre Celtics', 'team_total A over 110.5'], ['49ers gagnent contre Bills', 'winner A'], ['Sinner Ruud va au 3e set', 'sets_ou over 2.5'], ['Sinner - Ruud pas de 3e set', 'sets_ou under 2.5'], ['Sinner - Ruud pas de tie-break', 'tiebreak non'], ['Sinner - Ruud plus d\'un tie-break', 'libre'], ['Sinner gagne plus d\'un set contre Ruud', 'libre'], ['Sinner gagne en 2 sets contre Ruud', 'set_score A 2-0'], ['Lyon marque avant la 30e contre Lille', 'libre']
    ]) eq([phrase(BK, t), phrase(BK, t, '')], [voulu + ' · 10', voulu], t);
  });

  /* ── Un pari relié à son match : du ticket au règlement ──────────────────── */
  essai('un pari relié se règle tout seul : 2e mi-temps, corners d\'une équipe, vainqueur ; un nul ou une qualification se vérifient', () => {
    const { BK } = site(), R = BK.Resultats, P = BK.Prog, t = Date.now() - 5 * 36e5, p = P.paris(t);
    BK.Store.boot(null); BK.Store.access.scores = Object.keys(R.SLUG);
    const e = (m, comp) => Object.assign({ id: 'as:football:1', sport: 'Football', comp: comp || 'Ligue 1', key: '', start: t, day: p.jour, time: p.heure, a: 'Lyon', b: 'Lille', odds: null, close: null, done: true, score: null, st: 'f', jour: new Date(t).toISOString().slice(0, 10) }, m, { d: Object.assign({ m: null, p: null, t: null, g: null }, m.d) });
    const ev = { id: 'as:football:1', sport: 'Football', start: t, day: p.jour, a: 'Lyon', b: 'Lille' };
    // Assez longtemps après le match pour que le fournisseur ait corrigé ce qu'il corrige.
    const j = (mk, x) => { const v = R.juger(mk, x, ev, t + 5 * 864e5); return !v ? '…' : v.res ? v.res + ' · ' + v.dit : '? ' + v.revue.reason; };
    eq(j(o('per_res', { per: 'h2', side: 'A' }), e({ score: [2, 1], d: { m: [0, 1] } })), 'won · Lyon 2-1 Lille, 2-0 en 2e mi-temps');
    eq(j(o('win_match', B), e({ score: [2, 1] })), 'lost · Lyon 2-1 Lille');
    eq(j(o('win_match', B), e({ score: [1, 1] })), '? egal');
    eq(j(o('qualif', A), e({ score: [2, 1] })), '? qualif');
    eq(j(o('qualif', A), e({ score: [2, 1] }, 'Coupe de France')), 'won · Lyon 2-1 Lille, Lyon passe');
    eq(j(o('qualif', B), e({ score: [1, 1], d: { p: [1, 1], t: [3, 4] } })), 'won · Lyon 1-1 Lille, Lille passe aux tirs au but (3-4)');
    // « Vérifie » ne bloque rien d'autre : promis, sauf ce que le match ne dit pas toujours.
    eq([R.promet('Football', o('win_match', A)), R.promet('Football', o('qualif', A)), R.promet('Football', o('per_res', { per: 'h2', side: 'A' })), R.promet('Football', o('pen', oui))], [true, false, true, false]);
  });
};
