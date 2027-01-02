/* ══════════════════════════════════════════════════════════════════════════
   Essais des résultats de tous les sports (js/resultats.js), et de ce qu'ils
   changent ailleurs : le programme (js/prog.js), les matchs retrouvés
   (js/liens.js), le règlement. Chargé par tests/unitaires.js, qui prête ses
   outils ; le faux serveur est celui des essais du navigateur (simulation.js).
   Le match d'un joueur (js/joueurs.js) a son fichier : unitaires-joueurs.js.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const vm = require('vm');
const sim = require('./simulation');

module.exports = function ({ essai, site, eq, brut, affiche }) {
  const H = 36e5;
  /** Un site relié au faux serveur de scores. monde : [sim.rencontre()…] ou une fonction. o : { caps, sports (suivis d'après le compte), panne(), prog (matchs du programme avec cotes), plus (sim.vueScores ; ou une fonction), heure (l'heure qu'il est sur le site,
   *  en ms : x.horloge.t la change ensuite) }. */
  function siteMonde(monde, o) {
    o = o || {};
    const lus = [], r = site((methode, corps, url) => {
      const q = new URL(url).searchParams;
      if (q.get('programme')) return { status: 200, data: { v: 1, at: new Date().toISOString(), events: o.prog || [] } };
      if (q.get('tennis') && o.tennis) return { status: 200, data: o.tennis(q.get('tennis').split(',')) };
      if (!q.get('scores') && !q.get('details')) return { status: 404, data: {} };
      lus.push({ scores: (q.get('scores') || '').split(',').filter(Boolean), details: (q.get('details') || '').split(',').filter(Boolean) });
      if (o.panne && o.panne()) return { status: 503, data: { error: 'scores_indisponibles' } };
      const d = sim.vueScores(typeof monde === 'function' ? monde() : monde, q.get('scores'), q.get('details'), typeof o.plus === 'function' ? o.plus() : o.plus);
      return d ? { status: 200, data: d } : { status: 400, data: { error: 'demande_invalide' } };
    }, { ESSAI: 1000 }, o.quota ? { quota: o.quota } : undefined);
    if (o.heure) {
      r.ctx.horloge = r.horloge = { t: o.heure };
      vm.runInContext('(function (D) { Date = class extends D { constructor(...a) { super(...(a.length ? a : [horloge.t])); } static now() { return horloge.t; } }; })(Date);', r.ctx);
    }
    r.BK.Caps = Object.assign({ account: true, autoSettle: true, premium: false, mu: false, acces: false }, o.caps);
    r.BK.Store.boot(null);
    r.BK.Store.access.scores = o.sports || Object.keys(r.BK.Resultats.SLUG);
    return Object.assign(r, { lus, R: r.BK.Resultats, P: r.BK.Prog, S: r.BK.Store, U: r.BK.U, L: r.BK.Liens, M: r.BK.Markets, J: r.BK.Joueurs });
  }
  /** Un match du monde vu par le site, sans serveur : { e, ev } (ev : la photo gardée dans le pari). */
  function fini(x, sport, a, b, m) {
    const slug = x.R.SLUG[sport], t = Date.now() - 5 * H, p = x.P.paris(t);
    const e = Object.assign({ id: 'as:' + slug + ':1', sport, comp: 'Coupe', key: '', start: t, day: p.jour, time: p.heure, a, b, odds: null, close: null, done: true, score: null, st: 'f', jour: new Date(t).toISOString().slice(0, 10) }, m);
    e.d = Object.assign({ m: null, p: null, t: null, g: null }, m && m.d);
    return { e, ev: { id: e.id, sport, start: t, day: p.jour, a, b } };
  }
  /** Ce que juger() dit, en court : « won », « ? stats », « … » (pas encore). */
  const court = v => (!v ? '…' : v.res ? v.res : '? ' + v.revue.reason);
  /** Pose une fiche déjà lue. */
  async function avecFiche(sport, a, b, m, fiche, plus) {
    const slugs = { Football: 'football', Basketball: 'basketball', Hockey: 'hockey', 'Football US': 'football-us', MMA: 'mma', Rugby: 'rugby', Baseball: 'baseball' }, slug = slugs[sport];
    const l = [sim.rencontre(slug, 1, 'Coupe', a, b, -5, Object.assign({ st: 'f', fiche }, m))], x = siteMonde(l, { plus });
    await x.R.lire(x.R.cles(sport, x.U.addDays(x.U.today(), -1), x.U.today()));
    await x.R.lireFiches([slug + ':' + l[0].jour + ':1']);
    const e = x.R.parId('as:' + slug + ':1'), ev = x.P.snapshot(e);
    return Object.assign(x, { e, ev, dire: mk => court(x.R.juger(mk, e, ev)), tout: mk => brut(x.R.juger(mk, e, ev)) });
  }

  essai('résultats : les journées à lire (UTC, veille et lendemain), par douze, une seule fois ; sans compte, rien', async () => {
    let panne = false;
    const l = [sim.rencontre('football', 7, 'Ligue 1', 'Lyon', 'Lille', -30, { st: 'f', score: [2, 1] })];
    const { R, U, BK, lus } = siteMonde(l, { panne: () => panne }), utc = n => new Date(Date.now() + n * 24 * H).toISOString().slice(0, 10);
    eq(R.cles('Football', '2026-01-05', '2026-01-06'), [], 'plus de 60 jours : le serveur n\'a plus rien');
    eq(R.cles('Football', utc(-10), utc(-9)), [-11, -10, -9, -8].map(n => 'football:' + utc(n)));
    eq(R.cles('Football US', utc(0), utc(5)), [-1, 0, 1].map(n => 'football-us:' + utc(n)), 'rien après demain');
    eq([R.cles('Tennis', utc(0), utc(0)), R.cles('Football', '', utc(0))], [[], []], 'le tennis a sa propre lecture');
    const treize = R.cles('Football', utc(-12), utc(-2));
    assert.equal(treize.length, 13);
    await R.lire(treize);
    eq(lus.map(x => x.scores.length), [12, 1], 'douze journées par demande');
    assert.equal(R.lues(treize), true);
    await R.lire(treize);
    assert.equal(lus.length, 2, 'déjà lues : pas une requête');
    await R.lire(treize.slice(-2), true);
    eq([lus.length, lus[2].scores.length], [3, 2], 'relues quand on le demande');
    assert.equal(R.parId('as:football:7').score.join('-'), '2-1');
    // Un serveur muet se dit, et n'est pas harcelé.
    panne = true;
    await assert.rejects(R.lire(['football:' + utc(0)]), /Les scores n'ont pas répondu/);
    eq([lus.length, R.muet()], [5, true], 'demandé deux fois');
    await assert.rejects(R.lire(['football:' + utc(0)]), /pas répondu/);
    assert.equal(lus.length, 5, 'pas de nouvel essai avant 30 secondes');
    panne = false;
    await R.lire(['football:' + utc(0)], true);
    eq([lus.length, R.muet(), R.lues(['football:' + utc(0)])], [6, false, true], 'sauf si l\'abonné insiste');
    // Sans compte : aucun sport suivi, aucune requête.
    BK.Auth.user = null;
    eq([R.suivis(), R.suit('Football')], [[], false]);
    await R.lire(['football:' + utc(1)]);
    await R.lireFiches(['football:' + utc(0) + ':7']);
    assert.equal(lus.length, 6);
  });

  essai('résultats : les sports suivis viennent du serveur ; serveur sans sa clé, journée illisible, lignes abîmées', async () => {
    const x = siteMonde(null, { sports: ['Football', 'Curling', 'MMA'] }), { R, U } = x, cle = R.cles('Football', U.today(), U.today());
    eq(R.suivis(), ['Football', 'MMA'], 'l\'état du compte, sans ce que le site ne connaît pas');
    await R.lire(cle);
    eq([R.suivis(), R.promet('Football', { type: 'res', side: 'A' })], [[], false], 'le serveur dit qu\'il ne relève rien : plus rien n\'est promis');
    // Des lignes abîmées ne passent pas ; un score impossible devient « pas de score ».
    const { R: Q, BK } = siteMonde([]), vrai = BK.MU.getUrl, jour = cle[1];
    BK.MU.getUrl = async () => ({ v: 1, sports: ['Football'], details: {}, jours: { [jour]: { c: [['Ligue 1', 'fr1']], m: [[1, 1766500000, 'f', 0, 'Lyon', 'Lille', [2, -1], { m: [1, 'x'], g: 7 }], [0, 1766500000, 'f', 0, 'A', 'B'], [3, 0, 'v', 0, 'A', 'B'],
      [4, 1766500000, 'v', 0, '', 'B'], 'rien', [5, 1766500000, 'v', 9, 'Nice', 'Lens', null, null]] } } });
    await Q.lire([jour]);
    const rien = { m: null, p: null, t: null, g: null, q: null, e: null, v: null };
    eq(Q.tous().map(e => [e.id, e.comp, e.key, e.score, e.d]), [['as:football:1', 'Ligue 1', 'fr1', null, rien], ['as:football:5', 'Football', '', null, rien]]);
    BK.MU.getUrl = async () => ({ bets: [] });
    await assert.rejects(Q.lire([jour], true), /réponse inattendue/, 'un serveur d\'avant les scores');
    BK.MU.getUrl = vrai;
  });

  essai('règlement par les résultats : chaque marché du score et de la mi-temps, sport par sport', () => {
    const x = siteMonde([]), { R, M } = x, mk = (type, o) => Object.assign({ type }, o), t = (type, ou, line, o) => mk(type, Object.assign({ ou, line }, o));
    /** [sport, score, détail, [[marché, attendu]…]] */
    const cas = [
      ['Football', [2, 1], { m: [0, 1] }, [[mk('res', { side: 'A' }), 'won'], [mk('res', { side: 'X' }), 'lost'], [mk('dc', { dc: 'X2' }), 'lost'], [mk('dc', { dc: '1X' }), 'won'], [mk('dnb', { side: 'B' }), 'lost'], [t('total', 'over', 2.5), 'won'], [t('total', 'under', 3), 'void'],
        [t('total', 'over', 2.75), 'halfwon'], [t('team_total', 'over', 1.5, { side: 'A' }), 'won'], [mk('hcp', { side: 'B', line: 1.5 }), 'won'], [mk('hcp', { side: 'A', line: -1 }), 'void'], [mk('hcp3', { side: 'X', line: -1 }), 'won'], [mk('btts', { yes: true }), 'won'],
        [mk('score', { score: '2-1' }), 'won'], [mk('score', { score: '1-2' }), 'lost'], [mk('odd_even', { par: 'odd' }), 'won'], [t('res_total', 'over', 2.5, { side: 'A' }), 'won'], [t('res_total', 'over', 3, { side: 'A' }), '? prol'], [t('res_total', 'under', 3, { side: 'B' }), 'lost'],
        [mk('res_btts', { side: 'A', yes: true }), 'won'], [mk('res_btts', { side: 'A', yes: false }), 'lost'], [mk('ht_res', { side: 'B' }), 'won'], [mk('ht_res', { side: 'X' }), 'lost'], [t('ht_total', 'over', 0.5), 'won'], [t('ht_total', 'over', 1), 'void'], [t('ht_total', 'over', 1.5), 'lost'],
        [mk('ht_ft', { mf: 'BA' }), 'won'], [mk('ht_ft', { mf: 'XA' }), 'lost'], [mk('other', {}), '? libre']]],
      // 0-0 : la mi-temps aussi ; sans la mi-temps, 2-0 n'en dit rien.
      ['Football', [0, 0], null, [[mk('ht_ft', { mf: 'XX' }), 'won'], [mk('ht_res', { side: 'A' }), 'lost'], [mk('first_team', { side: 'X' }), 'won'], [mk('first_team', { side: 'A' }), 'lost'], [mk('dnb', { side: 'A' }), 'void']]],
      ['Football', [2, 0], null, [[mk('ht_res', { side: 'A' }), '? stats'], [t('ht_total', 'under', 1.5), '? stats'], [mk('first_team', { side: 'A' }), 'won'], [mk('first_team', { side: 'B' }), 'lost'], [mk('res', { side: 'A' }), 'won']]],
      // Coupe : 1-1 au bout de 90 minutes, qualifié en prolongation. Le 1N2 s'arrête à 90 minutes.
      ['Football', [1, 1], { p: [2, 1], g: 1 }, [[mk('res', { side: 'X' }), 'won'], [mk('res', { side: 'A' }), 'lost'], [t('total', 'under', 2.5), 'won'], [mk('btts', { yes: true }), 'won']]],
      // Un score que le serveur n'a pas su lire : à la main.
      ['Football', null, null, [[mk('res', { side: 'A' }), '? prol'], [t('total', 'over', 2.5), '? prol']]],
      // Hockey : temps réglementaire, puis le vainqueur au bout du compte.
      ['Hockey', [2, 2], { p: [3, 2], g: 1, m: [1, 0] }, [[mk('winner', { side: 'A' }), 'won'], [mk('winner', { side: 'B' }), 'lost'], [mk('res', { side: 'X' }), 'won'], [t('total', 'over', 4.5), 'lost'], [mk('hcp', { side: 'B', line: 1.5 }), 'won'], [mk('ht_res', { side: 'A' }), 'won']]],
      ['Hockey', [2, 2], null, [[mk('winner', { side: 'A' }), '? prol'], [mk('res', { side: 'X' }), 'won']]],
      // Basket : prolongations comprises, sauf pour les paris à trois issues, que rien ne règle.
      ['Basketball', [112, 108], { m: [50, 55], p: [112, 108] }, [[mk('winner', { side: 'A' }), 'won'], [t('total', 'over', 219.5), 'won'], [mk('hcp', { side: 'A', line: -4.5 }), 'lost'], [mk('hcp', { side: 'A', line: -4 }), 'void'], [t('team_total', 'under', 110.5, { side: 'B' }), 'won'],
        [mk('res', { side: 'A' }), '? libre'], [mk('ht_res', { side: 'B' }), 'won'], [t('ht_total', 'over', 104.5), 'won']]],
      ['Basketball', [101, 99], { m: [48, 48] }, [[mk('ht_res', { side: 'A' }), '? stats']]],
      ['Rugby', [24, 17], { m: [10, 10] }, [[mk('res', { side: 'A' }), 'won'], [mk('hcp', { side: 'B', line: 7.5 }), 'won'], [mk('hcp3', { side: 'X', line: -7 }), 'won'], [t('total', 'under', 41.5), 'won'], [mk('ht_ft', { mf: 'XA' }), 'won']]],
      ['Handball', [30, 30], { m: [14, 15] }, [[mk('res', { side: 'X' }), 'won'], [mk('dc', { dc: '12' }), 'lost'], [t('total', 'over', 59.5), 'won'], [mk('ht_res', { side: 'B' }), 'won']]],
      ['Volleyball', [3, 1], null, [[mk('winner', { side: 'A' }), 'won'], [mk('score', { score: '3-1' }), 'won'], [t('total', 'over', 3.5), 'won'], [mk('hcp', { side: 'B', line: 1.5 }), 'lost']]],
      ['Football US', [27, 24], { m: [10, 14], p: [27, 24] }, [[mk('winner', { side: 'A' }), 'won'], [mk('hcp', { side: 'B', line: 3.5 }), 'won'], [mk('hcp', { side: 'B', line: 3 }), 'void'], [t('total', 'over', 50.5), 'won']]],
      ['Baseball', [3, 5], null, [[mk('winner', { side: 'B' }), 'won'], [t('total', 'under', 8.5), 'won'], [mk('hcp', { side: 'A', line: 1.5 }), 'lost']]]
    ];
    const rates = [];
    cas.forEach(([sport, score, d, l]) => l.forEach(([m, voulu]) => {
      const { e, ev } = fini(x, sport, 'Équipe A', 'Équipe B', { score, d }), eu = court(R.juger(m, e, ev, Date.now() + 13 * H));
      if (eu !== voulu) rates.push(sport + ' ' + score + ' ' + JSON.stringify(m) + ' : ' + eu + ' au lieu de ' + voulu);
    }));
    assert.equal(rates.length, 0, '\n' + rates.join('\n'));
    // Ce qui manque arrive souvent dans la journée : on attend douze heures avant de le dire.
    const { e, ev } = fini(x, 'Football', 'Lyon', 'Lille', { score: null });
    eq([R.juger({ type: 'res', side: 'A' }, e, ev), R.juger({ type: 'ht_res', side: 'A' }, Object.assign({}, e, { score: [2, 0] }), ev)], [null, null]);
    // Le texte gardé dans le pari.
    const y = fini(x, 'Football', 'Lyon', 'Lille', { score: [2, 1], d: { m: [0, 1] } }), dit = m => R.juger(m, y.e, y.ev).dit;
    eq([dit({ type: 'res', side: 'A' }), dit({ type: 'ht_res', side: 'B' })], ['Lyon 2-1 Lille', 'Lyon 2-1 Lille, 0-1 à la mi-temps']);
    const z = fini(x, 'Hockey', 'Rouen', 'Grenoble', { score: [2, 2], d: { g: 2 } });
    assert.equal(R.juger({ type: 'winner', side: 'B' }, z.e, z.ev).dit, 'Rouen 2-2 Grenoble (Grenoble après prol./TAB)');
    assert.ok(M.valid({ type: 'ht_ft', mf: 'XA' }));
  });

  essai('règlement par les résultats : annulé, reporté, déplacé, arrêté, pas fini', async () => {
    const x = siteMonde([]), { R, U } = x, mk = { type: 'res', side: 'A' }, tout = (m, d) => { const { e, ev } = fini(x, 'Football', 'Lyon', 'Lille', m); if (d) e.start = ev.start + d * H; return R.juger(mk, e, ev); };
    eq(tout({ st: 'n' }), { res: 'void', dit: 'Match annulé' });
    eq([tout({ st: 'v' }), tout({ st: 'j', score: [1, 0] })], [null, null], 'à venir, en jeu : rien, même avec un score');
    eq(tout({ st: 'x', score: [1, 0] }), { revue: { reason: 'arrete', score: 'Lyon 1-0 Lille' } });
    // Reporté : on lit d'abord les trois journées suivantes, le match a pu seulement changer de jour.
    assert.equal(tout({ st: 'r' }), null, 'pas encore cherché plus loin');
    const { e } = fini(x, 'Football', 'Lyon', 'Lille', { st: 'r' });
    await R.lire([1, 2, 3].map(n => 'football:' + U.addDays(e.jour, n)).filter(k => k.slice(-10) <= new Date(Date.now() + 24 * H).toISOString().slice(0, 10)));
    eq(tout({ st: 'r' }), { revue: { reason: 'report', score: '' } });
    // Joué le lendemain : réglé ; trois jours plus tard : chaque bookmaker a sa règle.
    eq(tout({ score: [1, 0] }, 24), { res: 'won', dit: 'Lyon 1-0 Lille' });
    eq(tout({ score: [1, 0] }, 72), { revue: { reason: 'report', score: 'Lyon 1-0 Lille' } });
    eq(tout({ st: 'v' }, 72), { revue: { reason: 'report', score: '' } }, 'sans attendre qu\'il se joue');
  });

  /* Lyon 3-2 Lille : 12' Lacazette (Cherki), 30' David, 44' Lacazette pen., 70' Umtiti c.s.c. pour Lille, 88' Cherki (Tolisso). */
  const FEUILLE = {
    v: 1, complet: true,
    buts: [{ m: 12, c: 'A', j: 'A. Lacazette', t: 'but', p: 'R. Cherki' }, { m: 30, c: 'B', j: 'J. David', t: 'but', p: null }, { m: 44, c: 'A', j: 'A. Lacazette', t: 'pen', p: null },
      { m: 70, c: 'B', j: 'S. Umtiti', t: 'csc', p: null }, { m: 88, c: 'A', j: 'R. Cherki', t: 'but', p: 'C. Tolisso' }],
    joueurs: [['Alexandre Lacazette', 'A', 90, 1, 2, 0, 5, 3, 0], ['Rayan Cherki', 'A', 90, 1, 1, 1, 4, 2, 1], ['Corentin Tolisso', 'A', 80, 1, 0, 1, 1, 0, 0], ['Samuel Umtiti', 'A', 90, 1, 0, 0, 0, 0, 0], ['Malick Fofana', 'A', 20, 0, 0, 0, null, null, 0],
      ['Remy Descamps', 'A', 0, 0, 0, 0, 0, 0, 0], ['Jonathan David', 'B', 90, 1, 1, 0, 3, 1, 0], ['Benjamin André', 'B', 90, 1, 0, 0, 0, 0, 1], ['Angel Gomes', 'B', 0, 0, 0, 0, 0, 0, 1], ['Edon Zhegrova', 'B', null, 1, 0, 0, null, null, 0]]
      .map(([n, c, min, tit, b, p, t, tc, k]) => ({ n, c, min, tit, b, p, t, tc, k })),
    stats: { corners: [7, 4], jaunes: [1, 2], rouges: [0, 0], tirs: [15, 9], cadres: [6, 3] }
  };
  const p = (type, player, o) => Object.assign({ type, player }, /^p_(?:sot|shots|pts|reb|ast|3pt|pra|pr|pa|passyd|rushyd|recyd|rec|passtd)$/.test(type) ? {} : { yes: true }, o);

  essai('fiche football : buteur, premier buteur, doublé, passeur, tirs, carton ; remplaçant, absent, contre son camp', async () => {
    const x = await avecFiche('Football', 'Lyon', 'Lille', { score: [3, 2], d: { m: [2, 1] } }, FEUILLE), { dire, tout } = x, sur = (type, ou, line) => ({ ou, line });
    eq([p('p_goal', 'Lacazette'), p('p_goal', 'Alexandre Lacazette'), p('p_goal', 'J. David'), p('p_goal', 'Tolisso'), p('p_goals2', 'Lacazette'), p('p_goals2', 'Cherki'), p('p_first', 'Lacazette'), p('p_first', 'David'),
      p('p_assist', 'Cherki'), p('p_assist', 'Lacazette'), p('p_goalassist', 'Tolisso'), p('p_goalassist', 'Benjamin André'), p('p_card', 'Cherki'), p('p_card', 'Tolisso')].map(dire),
    ['won', 'won', 'won', 'lost', 'won', 'lost', 'won', 'lost', 'won', 'lost', 'won', 'lost', 'won', 'lost']);
    // Un but contre son camp ne compte pas pour lui, même au premier buteur.
    assert.equal(dire(p('p_goal', 'Umtiti')), 'lost');
    eq([dire(p('p_shots', 'Lacazette', { ou: 'over', line: 4.5 })), dire(p('p_sot', 'Lacazette', { ou: 'over', line: 3.5 })), dire(p('p_sot', 'David', { ou: 'over', line: 1 })), dire(p('p_shots', 'Fofana', { ou: 'over', line: 0.5 }))], ['won', 'lost', 'void', '? joueur'], 'tirs pas publiés : à la main');
    // Resté sur le banc : remboursé. Un carton pris sur le banc compte ; entré en cours de jeu, premier buteur : chaque bookmaker a sa règle.
    eq([dire(p('p_goal', 'Descamps')), dire(p('p_shots', 'Descamps', { ou: 'under', line: 0.5 })), dire(p('p_card', 'Angel Gomes')), dire(p('p_goal', 'Zhegrova')), dire(p('p_first', 'Fofana'))], ['void', 'void', 'won', '? joueur', '? joueur']);
    eq(tout(p('p_first', 'Malick Fofana')).revue.dit, 'Malick Fofana n\'a pas débuté le match : selon les bookmakers, c\'est remboursé ou perdu.');
    eq(tout(p('p_goal', 'Ousmane Dembélé')), { revue: { reason: 'joueur', score: 'Lyon 3-2 Lille', dit: 'Ousmane Dembélé n\'est pas dans la feuille de match, ou pas sous ce nom.' } });
    eq([tout(p('p_goal', 'Lacazette')).dit, tout(p('p_shots', 'Lacazette', { ou: 'over', line: 4.5 })).dit], ['Lacazette a marqué', 'Lacazette : 5 tirs'], 'ce qui est gardé dans le pari');
    // Corners, cartons, première équipe à marquer.
    eq([{ type: 'corners', ou: 'over', line: 10.5 }, { type: 'corners', ou: 'under', line: 11 }, { type: 'cards', ou: 'over', line: 2.5 }, { type: 'first_team', side: 'A' }, { type: 'first_team', side: 'B' }].map(dire), ['won', 'void', 'won', 'won', 'lost']);
    eq([tout({ type: 'corners', ou: 'over', line: 10.5 }).dit, tout({ type: 'first_team', side: 'B' }).dit], ['Lyon 3-2 Lille, 11 corners', 'Lyon 3-2 Lille, premier but pour Lyon']);
  });

  essai('fiche football : liste incomplète, prolongation, homonymes, un rouge ; rien de publié, pas encore publiée', async () => {
    const avec = (o, m) => avecFiche('Football', 'Lyon', 'Lille', Object.assign({ score: [3, 2], d: { m: [2, 1] } }, m), o === null ? null : Object.assign({}, FEUILLE, o));
    // Il manque un but dans la liste : un buteur connu a gagné, les autres on ne sait pas.
    let { dire } = await avec({ complet: false });
    eq([dire(p('p_goal', 'Lacazette')), dire(p('p_goal', 'Tolisso')), dire(p('p_first', 'Lacazette')), dire(p('p_assist', 'Lacazette')), dire({ type: 'first_team', side: 'A' })], ['won', '? joueur', '? joueur', '? joueur', '? stats']);
    // Un but dans ses statistiques, pas dans la liste : l'un des deux se trompe.
    ({ dire } = await avec({ joueurs: FEUILLE.joueurs.map(j => (/Tolisso/.test(j.n) ? Object.assign({}, j, { b: 1 }) : j)) }));
    eq([dire(p('p_goal', 'Tolisso')), dire(p('p_goals2', 'Tolisso'))], ['? joueur', 'lost']);
    // Prolongation : un but à la 105e ne compte pas ; ses tirs non plus, on ne sait pas lesquels.
    ({ dire } = await avec({ buts: FEUILLE.buts.concat({ m: 105, c: 'A', j: 'C. Tolisso', t: 'but', p: null }), joueurs: FEUILLE.joueurs.map(j => (/Tolisso/.test(j.n) ? Object.assign({}, j, { b: 1 }) : j)) }, { score: [2, 2], d: { p: [3, 2], g: 1 } }));
    eq([dire(p('p_goal', 'Tolisso')), dire(p('p_shots', 'Lacazette', { ou: 'over', line: 4.5 })), dire({ type: 'corners', ou: 'over', line: 10.5 }), dire({ type: 'first_team', side: 'A' })], ['lost', '? joueur', '? stats', 'won']);
    // Deux joueurs du même nom : on ne choisit pas.
    const deux = await avec({ joueurs: FEUILLE.joueurs.concat({ n: 'Thomas David', c: 'A', min: 90, tit: 1, b: 0, p: 0, t: 0, tc: 0, k: 0 }) });
    eq([deux.dire(p('p_goal', 'David')), deux.tout(p('p_goal', 'David')).revue.dit, deux.dire(p('p_goal', 'Jonathan David'))], ['? joueur', 'Plusieurs joueurs du match s\'appellent David.', 'won']);
    // Pas de composition : les buteurs ont au moins leur nom.
    ({ dire } = await avec({ joueurs: [] }));
    eq([dire(p('p_goal', 'Lacazette')), dire(p('p_goal', 'Tolisso')), dire(p('p_assist', 'Tolisso'))], ['won', '? joueur', 'won']);
    // Un rouge vaut un ou deux cartons, ou aucun : réglé si ça ne change rien.
    ({ dire } = await avec({ stats: { jaunes: [1, 2], rouges: [1, 0] } }));
    eq([dire({ type: 'cards', ou: 'over', line: 2.5 }), dire({ type: 'cards', ou: 'over', line: 3.5 }), dire({ type: 'cards', ou: 'under', line: 5.5 }), dire({ type: 'corners', ou: 'over', line: 8.5 })], ['won', '? stats', 'won', '? stats']);
    // Rien ne sera publié : on le dit. Pas encore : on attend trois jours.
    ({ dire } = await avec({ vide: true }));
    eq([dire(p('p_goal', 'Lacazette')), dire({ type: 'corners', ou: 'over', line: 8.5 })], ['? stats', '? stats']);
    const rien = await avec(null);
    eq([rien.dire(p('p_goal', 'Lacazette')), court(rien.R.juger(p('p_goal', 'Lacazette'), rien.e, rien.ev, Date.now() + 80 * H))], ['…', '? stats']);
  });

  essai('fiches basket, NFL et hockey : points, rebonds, passes, double-double, yards, touchdowns, buteurs', async () => {
    const j = (n, min, pts, reb, pd, p3) => ({ n, e: 'A', min, pts, reb, pd, p3 });
    const b = await avecFiche('Basketball', 'San Antonio Spurs', 'Denver Nuggets', { score: [118, 112] }, { joueurs: [j('Victor Wembanyama', 34, 31, 12, 4, 5), j('Nikola Jokic', 36, 28, 13, 11, 1), j('Stephon Castle', 30, 12, 4, 10, 0), j('Bismack Biyombo', 0, 0, 0, 0, 0), j('Keldon Johnson', 22, 9, 8, 3, 1)] });
    const o = (type, n, ou, line) => p(type, n, { ou, line });
    eq([o('p_pts', 'Wembanyama', 'over', 30.5), o('p_reb', 'V. Wembanyama', 'under', 11.5), o('p_ast', 'Jokic', 'over', 11), o('p_3pt', 'Wembanyama', 'over', 4.5), o('p_pra', 'Jokic', 'over', 51.5), o('p_pr', 'Wembanyama', 'under', 43.5), o('p_pa', 'Castle', 'over', 21.5),
      p('p_dd', 'Wembanyama'), p('p_dd', 'Keldon Johnson'), p('p_tdbl', 'Jokic'), p('p_tdbl', 'Keldon Johnson'), p('p_tdbl', 'Castle'), o('p_pts', 'Biyombo', 'over', 2.5), o('p_pts', 'LeBron James', 'over', 20.5)].map(b.dire),
    ['won', 'lost', 'void', 'won', 'won', 'won', 'won', 'won', 'lost', 'won', 'lost', '? joueur', 'void', '? joueur']);
    assert.match(b.tout(p('p_tdbl', 'Castle')).revue.dit, /double-double \(12 points, 4 rebonds, 10 passes\)/);
    const n = await avecFiche('Football US', 'Kansas City Chiefs', 'Buffalo Bills', { score: [27, 24] }, { joueurs: [{ n: 'Patrick Mahomes', e: 'A', min: 1, yp: 287, yc: 22, yr: 0, rec: 0, tdp: 2, td: 0 }, { n: 'Travis Kelce', e: 'A', min: 1, yp: 0, yc: 0, yr: 88, rec: 7, tdp: 0, td: 2 },
      { n: 'Skyy Moore', e: 'A', min: 1, yp: 0, yc: 0, yr: 31, rec: 2, tdp: 0, td: 0, ta: 1 }, { n: 'Trent McDuffie', e: 'A', min: 1, yp: 0, yc: 0, yr: 0, rec: 0, tdp: 0, td: 0, ta: 0 }] });
    eq([o('p_passyd', 'Mahomes', 'over', 274.5), o('p_rushyd', 'Mahomes', 'over', 25.5), o('p_passtd', 'Mahomes', 'over', 1.5), o('p_recyd', 'Kelce', 'over', 60.5), o('p_rec', 'T. Kelce', 'under', 6.5), p('p_td', 'Kelce'), p('p_td2', 'Kelce'), p('p_td', 'Mahomes'), p('p_td', 'James Cook')].map(n.dire),
      ['won', 'lost', 'won', 'won', 'lost', 'won', 'won', 'lost', '? joueur'], 'absent de la feuille : pas forcément absent du match');
    eq([p('p_td', 'Skyy Moore'), p('p_td2', 'Skyy Moore'), p('p_td', 'McDuffie'), p('p_td2', 'McDuffie')].map(n.dire), ['won', '? joueur', 'lost', 'lost'], 'un touchdown sur un retour compte ; en faut-il deux, la feuille ne dit pas combien');
    const h = await avecFiche('Hockey', 'Rouen', 'Grenoble', { score: [2, 2], d: { p: [3, 2], g: 1 } }, { buts: [{ q: 1, m: 4, e: 'A', j: 'R. Lamperier', p: ['Q. Tomasino'] }, { q: 2, m: 12, e: 'B', j: 'D. Aleardi', p: [] }, { q: 3, m: 2, e: 'A', j: 'R. Lamperier', p: [] }, { q: 3, m: 19, e: 'B', j: 'S. Treille', p: ['D. Aleardi'] }, { q: 4, m: 3, e: 'A', j: 'Q. Tomasino', p: ['F. Nesbitt'] }] });
    eq([p('p_goal', 'Lamperier'), p('p_goals2', 'Lamperier'), p('p_first', 'Lamperier'), p('p_goal', 'Tomasino'), p('p_goal', 'Nesbitt'), p('p_goal', 'Sacha Treille'), o('p_pts', 'Aleardi', 'over', 1.5), o('p_ast', 'Aleardi', 'under', 0.5), o('p_pts', 'Tomasino', 'over', 0.5), o('p_pts', 'Tomasino', 'over', 1.5), p('p_goal', 'Inconnu')].map(h.dire),
      ['won', 'won', 'won', '? joueur', 'lost', 'won', 'won', 'lost', 'won', '? joueur', '? joueur'], 'un but en prolongation ne compte pas partout : réglé seulement s\'il ne change rien au pari');
    // Le seul but du match en prolongation : premier buteur chez certains bookmakers, pas chez tous.
    const ot = await avecFiche('Hockey', 'Rouen', 'Grenoble', { score: [0, 0], d: { p: [1, 0], g: 1 } }, { buts: [{ q: 4, m: 2, e: 'A', j: 'R. Lamperier', p: [] }] });
    eq([ot.dire(p('p_first', 'Lamperier')), ot.dire(p('p_goal', 'Lamperier'))], ['? joueur', '? joueur']);
    // Sports dont le fournisseur ne dit rien des joueurs.
    const { R } = b;
    eq([R.source('Rugby', p('p_try', 'Dupont')), R.source('Handball', p('p_goal', 'X')), R.source('Tennis', { type: 'winner', side: 'A' }), R.source('Football', { type: 'corners' })], ['', '', '', 'fiche']);
  });

  const TOUT = { detail: true, joueurs: true, sans: {} };
  essai('rugby, fiche complète : marqueurs d\'essais, points d\'un joueur, mi-temps, score des 80 minutes', async () => {
    const o = (type, n, ou, line) => p(type, n, { ou, line }), j = (n, c, min, tit, e, pts) => ({ n, c, min, tit, e, pts });
    const f = { complet: true, essais: [{ m: 30, per: 1, c: 'A', j: 'Paul Garnier' }, { m: 53, per: 2, c: 'A', j: 'Jean Mercier' }, { m: 60, per: 2, c: 'A', j: 'Jean Mercier' }], mt: [10, 3], regle: [24, 6],
      joueurs: [j('Paul Garnier', 'A', 80, 1, 1, 5), j('Jean Mercier', 'A', 40, 0, 2, 10), j('Luc Aubry', 'A', 80, 1, 0, 9), j('Marc Vidal', 'B', 0, 0, 0, 0)] };
    const r = await avecFiche('Rugby', 'Toulouse', 'Toulon', { score: [24, 6], d: { g: 1 } }, f, TOUT);
    eq([p('p_try', 'Garnier'), p('p_try', 'Aubry'), p('p_try', 'Vidal'), p('p_try', 'Inconnu'), p('p_try2', 'Mercier'), p('p_try2', 'Garnier'), p('p_try1', 'P. Garnier'), p('p_try1', 'Aubry'), p('p_try1', 'Mercier'), o('p_pts', 'Aubry', 'over', 8.5), o('p_pts', 'Aubry', 'over', 9.5), o('p_pts', 'Mercier', 'under', 10)].map(r.dire),
      ['won', 'lost', 'void', '? joueur', 'won', 'lost', 'won', 'lost', '? joueur', 'won', 'lost', 'void'], 'entré en cours de jeu : le premier marqueur n\'est pas réglé pareil partout');
    eq([{ type: 'ht_res', side: 'A' }, { type: 'ht_total', ou: 'over', line: 13.5 }, { type: 'ht_ft', mf: 'AA' }, { type: 'per_res', per: 'h2', side: 'A' }].map(r.dire), ['won', 'lost', 'won', 'won'], 'la mi-temps vient du déroulé du match');
    // Liste incomplète (un essai de pénalité, un marqueur oublié) : ce qui y est compte, le reste se vérifie.
    const t = await avecFiche('Rugby', 'Castres', 'Bordeaux-Bègles', { score: [17, 45], d: { g: 2 } }, { complet: false, essais: [{ m: 4, per: 1, c: 'B', j: 'Paul Garnier' }], joueurs: [j('Paul Garnier', 'B', 80, 1, 1), j('Luc Aubry', 'A', 80, 1, 0)] }, TOUT);
    eq([p('p_try', 'Garnier'), p('p_try', 'Aubry'), p('p_try1', 'Garnier'), p('p_try2', 'Garnier'), o('p_pts', 'Garnier', 'over', 4.5), { type: 'ht_res', side: 'B' }, { type: 'res', side: 'B' }].map(t.dire), ['won', '? joueur', '? joueur', '? joueur', '? joueur', '? stats', 'won']);
    // Après une prolongation, la journée n'a que le score final : celui des 80 minutes est dans la fiche.
    const q = await avecFiche('Rugby', 'Toulouse', 'La Rochelle', { score: null, d: { g: 1, p: [23, 20] } }, Object.assign({}, f, { regle: [20, 20], mt: [9, 6] }), TOUT);
    eq([{ type: 'res', side: 'X' }, { type: 'total', ou: 'over', line: 41.5 }, { type: 'overtime', yes: true }].map(q.dire), ['won', 'lost', 'won']);
    eq(await avecFiche('Rugby', 'Toulouse', 'La Rochelle', { score: null, d: { g: 1, p: [23, 20] } }, null).then(z => z.dire({ type: 'total', ou: 'over', line: 41.5 })), '…', 'un serveur d\'avant : on attend, puis on vérifie');
  });

  essai('hockey, NFL, baseball, fiche complète : tirs, premier touchdown, circuits, frappes, retraits', async () => {
    const o = (type, n, ou, line) => p(type, n, { ou, line });
    const h = await avecFiche('Hockey', 'Montréal Canadiens', 'Dallas Stars', { score: [2, 2], d: { p: [3, 2], g: 1 } }, { buts: [{ q: 2, m: 3, e: 'A', j: 'Paul Garnier', p: [] }, { q: 4, m: 2, e: 'A', j: 'Jean Mercier', p: [] }],
      joueurs: [{ n: 'Paul Garnier', e: 'A', min: 18, b: 1, p: 0, t: 4, tt: 4 }, { n: 'Jean Mercier', e: 'A', min: 17, b: 1, p: 0, t: 2, tt: 4 }, { n: 'Luc Aubry', e: 'B', min: 20, b: 0, p: 0, t: null }, { n: 'Marc Vidal', e: 'B', min: 0, b: 0, p: 0, t: 0 }] }, TOUT);
    eq([o('p_sot', 'Garnier', 'over', 3.5), o('p_sot', 'Mercier', 'over', 2.5), o('p_sot', 'Mercier', 'over', 1.5), o('p_sot', 'Mercier', 'over', 4.5), o('p_sot', 'Aubry', 'over', 1.5), o('p_sot', 'Vidal', 'over', 0.5), p('p_goal', 'Aubry'), p('p_goal', 'Vidal'), p('p_goal', 'Mercier'), p('p_goal', 'Inconnu')].map(h.dire),
      ['won', '? joueur', 'won', 'lost', '? joueur', 'void', 'lost', 'void', '? joueur', '? joueur']);
    assert.match(h.tout(o('p_sot', 'Mercier', 'over', 2.5)).revue.dit, /2 tirs cadrés dans le temps réglementaire, 4 avec la prolongation/);
    const n = await avecFiche('Football US', 'Kansas City Chiefs', 'Buffalo Bills', { score: [27, 24] }, { tds: [{ q: 1, n: 'Paul Garnier' }, { q: 2, n: 'Jean Mercier' }, { q: 3, n: 'Paul Garnier' }],
      joueurs: [{ n: 'Paul Garnier', e: 'A', min: 1, yp: 0, yc: 60, yr: 0, rec: 0, tdp: 0, td: 1, ta: 1 }, { n: 'Jean Mercier', e: 'B', min: 1, yp: 0, yc: 0, yr: 80, rec: 6, tdp: 0, td: 1, ta: 0 }] }, TOUT);
    eq([p('p_td1', 'Garnier'), p('p_td1', 'Mercier'), p('p_td2', 'Garnier'), p('p_td2', 'Mercier'), p('p_td1', 'Inconnu')].map(n.dire), ['won', 'lost', 'won', 'lost', '? joueur']);
    const sans = await avecFiche('Football US', 'Kansas City Chiefs', 'Buffalo Bills', { score: [27, 24] }, { joueurs: [{ n: 'Paul Garnier', e: 'A', min: 1, td: 1, ta: 0 }] }, TOUT);
    eq([p('p_td1', 'Garnier'), p('p_td', 'Garnier')].map(sans.dire), ['? joueur', 'won'], 'l\'ordre des touchdowns n\'est pas toujours publié');
    const b = await avecFiche('Baseball', 'New York Yankees', 'Boston Red Sox', { score: [5, 3] }, { joueurs: [{ n: 'Paul Garnier', e: 'A', tit: 1, h: 2, hr: 1, ab: 4, k: null }, { n: 'Jean Mercier', e: 'A', tit: 1, h: null, hr: null, ab: 0, k: 7, tl: 1 }, { n: 'Luc Aubry', e: 'B', tit: 0, h: 1, hr: 0, ab: 1, k: null }] }, TOUT);
    eq([p('p_hr', 'Garnier'), o('p_hits', 'Garnier', 'over', 1.5), o('p_hits', 'Garnier', 'under', 1.5), o('p_ks', 'Mercier', 'over', 6.5), o('p_ks', 'Garnier', 'over', 0.5), o('p_hits', 'Aubry', 'over', 0.5), p('p_hr', 'Inconnu')].map(b.dire), ['won', 'won', 'lost', 'won', '? joueur', '? joueur', '? joueur']);
  });

  essai('ce que le serveur sait en plus : marchés de la fiche complète, compétitions que personne ne publie', async () => {
    const { R, S, L } = siteMonde([]), dit = () => [R.promet('Rugby', p('p_try', 'Garnier')), R.promet('Hockey', p('p_sot', 'Garnier', { ou: 'over', line: 1.5 })), R.promet('Football US', p('p_td1', 'Garnier')), R.promet('Baseball', p('p_hr', 'Garnier')), R.promet('Football', p('p_goal', 'Garnier'))];
    eq(dit(), [false, false, false, false, true], 'un serveur d\'avant : rien de plus n\'est promis');
    S.access.joueurs = true;
    eq(dit(), [true, true, true, true, true]);
    const res = { type: 'res', side: 'A' }, tot = { type: 'total', ou: 'over', line: 160.5 };
    eq([R.promet('Rugby', res, 'Pro D2'), R.promet('Basketball', tot, 'Betclic Élite')], [true, true]);
    S.access.sans = { Rugby: ['Pro D2'], Basketball: ['Betclic Élite', 'Pro B'] };
    eq([R.promet('Rugby', res, 'Pro D2'), R.promet('Rugby', res, 'pro d2'), R.promet('Rugby', res, 'Top 14'), R.promet('Rugby', res), R.promet('Basketball', tot, 'Betclic Elite'), R.promet('Football', res, 'Pro D2'), R.couvre('Rugby', 'Pro D2')], [false, false, true, true, false, true, false]);
    // La compétition du pari vaut pour sa seule ligne ; un combiné peut en mêler plusieurs.
    const pari = (comp, n) => ({ id: 'x', status: 'pending', sport: 'Rugby', competition: comp, betDate: '2026-12-29', selections: Array.from({ length: n }, (_, i) => ({ event: ['Nevers - Vannes', 'Toulouse - Toulon'][i], sport: 'Rugby', mk: res, result: 'pending' })) });
    eq([L.possible(pari('Pro D2', 1)), L.possible(pari('Top 14', 1)), L.possible(pari('Pro D2', 2))], [false, true, true]);
    // Les réponses du serveur l'emportent sur l'état du compte, relu moins souvent.
    const y = siteMonde([], { plus: { detail: true, joueurs: true, sans: { Rugby: ['Pro D2'] } } });
    eq([y.R.promet('Rugby', p('p_try', 'Garnier')), y.R.promet('Rugby', res, 'Pro D2')], [false, true]);
    await y.R.lire(y.R.cles('Rugby', y.U.today(), y.U.today()));
    eq([y.R.promet('Rugby', p('p_try', 'Garnier')), y.R.promet('Rugby', res, 'Pro D2')], [true, false]);
  });

  essai('match disparu, jamais mis à jour, journée lue en partie : jamais « en attente » pour toujours', async () => {
    const res = { type: 'res', side: 'A' }, m = (h, x) => sim.rencontre('football', 7, 'Ligue 1', 'Lyon', 'Lille', h, x);
    /** Le pari est relié, puis ce que le serveur sait change ; combien de temps après, et ce que devient le pari. */
    async function suivre(avant, apres, plus) {
      let monde = [avant];
      const x = siteMonde(() => monde, { plus: () => plus }), k = 'football:' + avant.jour;
      await x.R.lire([k]);
      const ev = x.P.snapshot(x.R.parId('as:football:7'));
      x.S.addBet({ id: 'a', stake: 10, odds: 2, betDate: x.U.today(), status: 'pending', sport: 'Football', selections: [{ sport: 'Football', event: 'Lyon - Lille', mk: res, ev, result: 'pending' }] });
      monde = apres;
      const passe = async () => { await x.R.lire(x.R.besoins(x.S.state.bets), true); x.S.applyPatches(x.P.refresh(x.S.state.bets).map(y => ({ id: y.id, patch: y.patch }))); };
      const tour = async () => { await passe(); await passe(); const b = x.S.state.bets[0], s = b.selections[0]; return b.status + (s.review ? ' ? ' + s.review.reason : ''); };
      return { x, tour, monde: l => { monde = l; } };
    }
    // Sorti de sa journée depuis plus d'un jour, et d'aucune de celles d'à côté : à vérifier, puis réglé s'il revient.
    let s = await suivre(m(-30, { st: 'v' }), []);
    eq(await s.tour(), 'pending ? perdu');
    s.monde([m(-30, { st: 'f', score: [2, 1] })]);
    eq(await s.tour(), 'won', 'il revient dans les trois jours : réglé, sans rien demander');
    // Déplacé au lendemain : retrouvé.
    s = await suivre(m(-30, { st: 'v' }), [m(-6, { st: 'f', score: [0, 0] })]);
    eq(await s.tour(), 'lost');
    // Parti depuis moins d'un jour : on attend. Une journée lue à moitié ne prouve rien.
    s = await suivre(m(-5, { st: 'v' }), []);
    eq(await s.tour(), 'pending');
    s = await suivre(m(-30, { st: 'v' }), [], { trous: ['football:' + m(-30).jour] });
    eq(await s.tour(), 'pending', 'une des sources de ce jour-là n\'a pas répondu');
    // Toujours « à venir » un jour après : ce résultat-là ne viendra pas.
    s = await suivre(m(-30, { st: 'v' }), [m(-30, { st: 'v' })]);
    eq(await s.tour(), 'pending ? muet');
    s = await suivre(m(-20, { st: 'v' }), [m(-20, { st: 'v' })]);
    eq(await s.tour(), 'pending');
    s = await suivre(m(-40, { st: 'v' }), [m(-40, { st: 'j' })]);
    eq(await s.tour(), 'pending', 'interrompu : il peut reprendre le lendemain');
    // Une journée lue à moitié règle quand même les matchs qu'elle a.
    s = await suivre(m(-5, { st: 'v' }), [m(-5, { st: 'f', score: [1, 0] })], { trous: ['football:' + m(-5).jour] });
    eq(await s.tour(), 'won');
  });

  essai('prolongation et tirs au but : ce que le serveur sait, ce qu\'il ne sait pas ; qui s\'est qualifié', () => {
    const x = siteMonde([]), dit = (d, mk) => { const { e, ev } = fini(x, 'Football', 'Lyon', 'Lille', { score: [1, 1], d }); return court(x.R.juger(mk, e, ev, e.start + 80 * H)); };
    const prol = { type: 'overtime', yes: true }, A = { type: 'qualif', side: 'A' };
    eq([dit({ p: [2, 1] }, prol), dit({ t: [4, 3], e: 0 }, prol), dit({ t: [4, 3] }, prol), dit({}, prol)], ['won', 'lost', '? prol', 'lost'], 'des tirs au but seuls ne disent pas s\'il y a eu une prolongation avant');
    eq([dit({ v: 1 }, A), dit({ v: 2 }, A), dit({ t: [4, 3] }, A), dit({ p: [2, 1] }, A), dit({}, A)], ['won', 'lost', 'won', 'won', '? qualif']);
  });

  essai('fiche football du serveur récent : passes décisives lues dans les statistiques, cartons datés, prolongation signalée', async () => {
    const j = (n, b, pd, x) => Object.assign({ n, c: 'A', min: 1, tit: 1, b, p: pd, t: 2, tc: 1, k: 0 }, x);
    const l = [j('Paul Garnier', 1, 0), j('Jean Mercier', 0, 1), j('Luc Aubry', 0, 0, { k: 1 })], buts = [{ m: 20, x: 0, c: 'A', j: 'Paul Garnier', t: 'but', p: null }], stats = { corners: [6, 3], jaunes: [1, 0], rouges: [0, 0] };
    // La liste des buts oublie le passeur ; ses statistiques le savent.
    const f = await avecFiche('Football', 'Lyon', 'Lille', { score: [1, 0] }, { complet: true, buts, joueurs: l, stats, reg: true }, TOUT);
    eq([p('p_assist', 'Mercier'), p('p_assist', 'Aubry'), p('p_goalassist', 'Mercier'), p('p_goalassist', 'Aubry'), p('p_card', 'Aubry'), { type: 'corners', ou: 'over', line: 8.5 }].map(f.dire), ['won', 'lost', 'won', 'lost', 'won', 'won']);
    // Avec une prolongation, cette passe a pu y être faite ; les corners la comptent ; les cartons s'arrêtent à la 90e.
    const g = await avecFiche('Football', 'Lyon', 'Lille', { score: [1, 1], d: { p: [2, 1] } }, { complet: true, buts: buts.concat({ m: 70, x: 0, c: 'B', j: 'Marc Vidal', t: 'but', p: null }, { m: 105, x: 0, c: 'A', j: 'Paul Garnier', t: 'but', p: 'Luc Aubry' }), joueurs: [j('Paul Garnier', 2, 0), j('Jean Mercier', 0, 1), j('Luc Aubry', 0, 1)], stats, reg: false }, TOUT);
    eq([p('p_assist', 'Mercier'), p('p_assist', 'Aubry'), p('p_goals2', 'Garnier'), { type: 'corners', ou: 'over', line: 8.5 }, { type: 'cards', ou: 'over', line: 0.5 }, { type: 'cards', ou: 'over', line: 1.5 }].map(g.dire), ['? joueur', 'lost', 'lost', '? stats', 'won', 'lost']);
  });

  essai('MMA : vainqueur, méthode, décision, rounds ; nul et combat sans décision ; résultat pas encore publié', async () => {
    const f = (g, fiche) => avecFiche('MMA', 'Ciryl Gane', 'Tom Aspinall', { d: { g } }, fiche);
    const V = [{ type: 'winner', side: 'A' }, { type: 'winner', side: 'B' }, { type: 'fight_end', side: 'A', fin: 'ko' }, { type: 'fight_end', side: 'A', fin: 'sub' }, { type: 'fight_end', side: 'A', fin: 'dec' }, { type: 'fight_end', side: 'B', fin: 'ko' }, { type: 'fight_end', side: 'A', fin: 'lim' }, { type: 'fight_dec', yes: false }, { type: 'rounds', ou: 'over', line: 1.5 }, { type: 'rounds', ou: 'under', line: 2.5 }];
    let x = await f(1, { fin: 'ko', round: 2, minute: '3:00' });
    eq(V.map(x.dire), ['won', 'lost', 'won', 'lost', 'lost', 'lost', 'won', 'won', 'won', 'won'], 'fini à 3:00 du 2e round : 1,5 round (2:30) est dépassé, pas 2,5');
    x = await f(1, { fin: 'sub', round: 2, minute: null });
    eq([x.dire(V[3]), x.dire(V[8]), x.dire(V[9])], ['won', '? stats', 'won'], 'sans la minute, on ne sait pas de quel côté de la moitié');
    x = await f(1, { fin: 'ko', round: 2, minute: '2:30' });
    eq([x.dire(V[8]), x.dire(V[9])], ['? stats', 'won'], 'pile à la moitié du round : à la main');
    x = await f(2, { fin: 'dec', round: 3, minute: '5:00' });
    eq([x.dire({ type: 'fight_end', side: 'B', fin: 'dec' }), x.dire({ type: 'fight_dec', yes: true }), x.dire({ type: 'rounds', ou: 'over', line: 2.5 })], ['won', 'won', 'won']);
    // Sans la fiche, le vainqueur se règle quand même.
    x = await f(1, null);
    eq([x.dire(V[0]), x.dire(V[2])], ['won', '…']);
    x = await f(1, { vide: true });
    eq([x.dire(V[0]), x.dire(V[2])], ['won', '? stats']);
    // Ni vainqueur ni perdant : nul ou sans décision, ce n'est pas la même règle partout.
    x = await f(0, null);
    eq([x.dire(V[0]), x.tout(V[0]).revue.score], ['? nul', 'Combat sans vainqueur']);
    x = await f(null, null);
    eq([x.dire(V[0]), court(x.R.juger(V[0], x.e, x.ev, Date.now() + 13 * H))], ['…', '? stats']);
  });

  essai('noms de joueurs : l\'initiale, les prénoms composés, le deuxième nom ; jamais un autre joueur', () => {
    const { R } = siteMonde([]);
    const oui = [['Mbappé', 'Kylian Mbappé'], ['K. Mbappe', 'Kylian Mbappé'], ['Dani Olmo', 'Daniel Olmo Carvajal'], ['Vinicius Jr', 'Vinícius Júnior'], ['Kolo Muani', 'R. Kolo Muani'], ['Heung-Min Son', 'Son Heung-Min'], ['De Bruyne', 'Kevin De Bruyne'], ['Lautaro', 'Lautaro Martínez'], ['O\'Reilly', 'Nico O\'Reilly']];
    const non = [['Lucas Hernandez', 'Theo Hernandez'], ['K. Thuram', 'Marcus Thuram'], ['Martinez', 'Martin Ødegaard'], ['J. David', 'David Alaba'], ['', 'Kylian Mbappé'], ['L.', 'Lamine Yamal'], ['Bruno Fernandes', 'Bruno Guimaraes']];
    eq([oui.filter(([a, b]) => !R.memeNom(a, b)), non.filter(([a, b]) => R.memeNom(a, b))], [[], []]);
  });

  essai('noms d\'équipes : l\'écriture d\'un ticket retrouve l\'équipe des résultats, et jamais une autre de son championnat', () => {
    const { P } = siteMonde([]);
    const memes = { 'Football': 'KV Malines=Malines|KV Mechelen=Malines|Sint-Truiden=Saint-Trond|Sint-Truidense=Saint-Trond|OH Louvain=OH Leuven|Courtrai=KV Kortrijk|NEC Nimègue=NEC Nijmegen|FC Groningue=FC Groningen|La Haye=ADO Den Haag|West Brom=West Bromwich|Los Angeles FC=LAFC|DC United=D.C. United|LA Galaxy=L.A. Galaxy|New York City FC=NYCFC|Cadix=Cadiz CF|Parme=Parma|Mantoue=Mantova|Viktoria Pilsen=Viktoria Plzen|Atlanta United FC=Atlanta United|Dundee Utd=Dundee United',
      'Hockey': 'LA Kings=Los Angeles Kings|NY Rangers=New York Rangers|Utah Hockey Club=Utah Mammoth|Montréal=Montreal Canadiens', 'Baseball': 'LA Angels=Los Angeles Angels|LA Dodgers=Los Angeles Dodgers|NY Yankees=New York Yankees', 'Basketball': 'LA Lakers=Los Angeles Lakers|NY Knicks=New York Knicks|Benetton Trévise=Trévise|Zalgiris=Žalgiris Kaunas' };
    Object.keys(memes).forEach(s => memes[s].split('|').forEach(x => { const [a, b] = x.split('='); assert.ok(P.memeCamp(a, b, s) && P.memeCamp(b, a, s), a + ' et ' + b + ' : la même équipe'); }));
    const autres = { 'Football': 'Atlanta United FC=D.C. United|Dundee Utd=Dundee|LAFC=LA Galaxy|New York City FC=New York Red Bulls|Cercle Bruges=Club Bruges|Lyon=OL Lyonnes|Milan AC=Inter Milan|National 2=Washington Nationals|Congo=RD Congo|Guinée=Guinée-Bissau|Soudan=Soudan du Sud', 'Hockey': 'NY Rangers=New York Islanders|LA Kings=Anaheim Ducks', 'Baseball': 'LA Angels=Los Angeles Dodgers|New York Mets=New York Yankees|Chicago Cubs=Chicago White Sox', 'Basketball': 'LA Lakers=LA Clippers|New York Knicks=Brooklyn Nets' };
    Object.keys(autres).forEach(s => autres[s].split('|').forEach(x => { const [a, b] = x.split('='); assert.ok(!P.memeCamp(a, b, s) && !P.memeCamp(b, a, s), a + ' et ' + b + ' : deux équipes'); }));
  });

  essai('programme : les deux sources réunies — chaque match une fois, avec ses cotes, même à l\'envers ; rien pour qui n\'a pas l\'accès', async () => {
    const dans = n => new Date(Math.round((Date.now() + n * H) / 6e4) * 6e4).toISOString(), cotes = (a, x, b) => ({ h2h: [a, x, b], tot: { line: 2.5, over: 1.8, under: 2 }, hcp: { line: -1, a: 2.4, b: 1.6 }, n: 5, src: 'fr' });
    const prog = [{ id: 'oa:1', sport: 'Football', comp: 'Ligue 1', key: 'soccer_france_ligue_one', start: dans(3), a: 'Paris Saint Germain', b: 'Marseille', odds: cotes(1.5, 4, 6) }, { id: 'oa:2', sport: 'Football', comp: 'Ligue 1', key: 'x', start: dans(4), a: 'RC Lens', b: 'Lille', odds: cotes(2.5, 3, 2.8) },
      { id: 'oa:3', sport: 'Tennis', comp: 'Paris', key: 't', start: dans(2), a: 'Lucas Martin', b: 'Victor Durand', odds: { h2h: [1.5, null, 2.5] } }, { id: 'oa:4', sport: 'Football', comp: 'Ligue 1', key: 'x', start: dans(30), a: 'Nice', b: 'Metz', odds: cotes(1.6, 4, 5) }];
    const monde = [sim.rencontre('football', 11, 'Ligue 1', 'Paris Saint Germain', 'Marseille', 3), sim.rencontre('football', 12, 'Ligue 1', 'Lille', 'Lens', 4.2), sim.rencontre('football', 13, 'Elitserien', 'Bodo/Glimt', 'Brann', 5), sim.rencontre('football', 14, 'Ligue 1', 'Lyon', 'Rennes', 1), sim.rencontre('mma', 15, 'UFC', 'Ciryl Gane', 'Tom Aspinall', 6)];
    const x = siteMonde(monde, { prog, caps: { acces: true } }), { P, BK } = x;
    assert.equal(P.etat(), 'lecture');
    await P.agenda();
    assert.equal(P.etat(), 'pret');
    eq(P.tous().map(e => [e.id, e.a, e.b, e.odds && e.odds.h2h && e.odds.h2h[0]]).sort(), [['as:football:11', 'Paris Saint Germain', 'Marseille', 1.5], ['as:football:12', 'Lille', 'Lens', 2.8], ['as:football:13', 'Bodo/Glimt', 'Brann', null], ['as:football:14', 'Lyon', 'Rennes', null], ['as:mma:15', 'Ciryl Gane', 'Tom Aspinall', null],
      ['oa:3', 'Lucas Martin', 'Victor Durand', 1.5], ['oa:4', 'Nice', 'Metz', 1.6]]);
    eq(P.tous().map(e => e.start).every((t, i, l) => !i || l[i - 1] <= t), true, 'dans l\'ordre');
    const lens = P.byId('as:football:12').odds;
    eq([lens.h2h, lens.hcp], [[2.8, 3, 2.5], { line: 1, a: 1.6, b: 2.4 }], 'les cotes vues de l\'autre camp');
    assert.equal(P.byId('oa:1').a, 'Paris Saint Germain', 'un pari pris avant garde son match');
    // La liste : les compétitions connues, celles déjà jouées ici ; les autres se cherchent.
    eq([P.aMontrer('').l.map(e => e.id).sort(), P.aMontrer('').reste], [['as:football:11', 'as:football:12', 'as:football:14', 'as:mma:15', 'oa:3', 'oa:4'], 1]);
    eq([P.aMontrer('brann').l.map(e => e.id), P.aMontrer('elitserien').l.length, P.aMontrer('zzz').l.length], [['as:football:13'], 1, 0]);
    BK.Store.addBet({ selections: [{ sport: 'Football', comp: 'Elitserien', event: 'Viking - Molde', pick: 'Viking', odds: 1.8 }], stake: 5, bookmaker: 'Winamax' });
    assert.equal(P.aMontrer('').reste, 0, 'une compétition déjà jouée se montre');
    // Pour la ligne d'un match sans cotes : le marché du sport, la cote à taper.
    const leg = P.legFromEvent(P.byId('as:football:14'), P.mkH2h(P.byId('as:football:14'), 'B'));
    eq([leg.mk, leg.odds, leg.ev.id, leg.ev.odds], [{ type: 'res', side: 'B' }, null, 'as:football:14', null]);
    eq([P.mkH2h(P.byId('as:mma:15'), 'A'), P.regleSeul(leg)], [{ type: 'winner', side: 'A' }, true]);
    // Sans abonnement : ni la liste, ni les cotes.
    const y = siteMonde(monde, { prog });
    await y.P.agenda();
    eq([y.P.tous().length, y.lus.length], [0, 0]);
  });

  essai('match retrouvé : dans le monde entier, écrit comme en France ; le bon jour, la bonne équipe du club, sinon rien', async () => {
    const l = [['football', 1, 'Eliteserien', 'Bodo/Glimt', 'Brann'], ['football', 2, 'Ligue des champions', 'Bayern München', 'FC Copenhagen'], ['football', 3, 'Ligue 1', 'Paris Saint Germain', 'Stade Brestois 29'], ['football', 4, 'Première Ligue (femmes)', 'Paris Saint Germain W', 'Lyon W'],
      ['football', 5, 'Ligue des champions', 'Inter', '1. FC Köln'], ['football', 6, 'Amical', 'France U21', 'Germany U21'], ['football', 7, 'Amical', 'France', 'Germany'], ['rugby', 8, 'Top 14', 'Stade Toulousain', 'Bordeaux Begles'], ['basketball', 9, 'Euroligue', 'ASVEL Lyon-Villeurbanne', 'Olimpia Milano'],
      ['hockey', 10, 'Ligue Magnus', 'Rouen', 'Grenoble'], ['mma', 11, 'UFC', 'Ciryl Gane', 'Tom Aspinall'], ['football', 12, 'Ligue des champions', 'Atletico Madrid', 'Club Brugge KV'], ['handball', 13, 'Starligue', 'Paris Saint Germain', 'Montpellier']]
      .map(x => sim.rencontre(x[0], x[1], x[2], x[3], x[4], 3));
    const x = siteMonde(l), { L, S, R, P } = x, j = P.paris(Date.now() + 3 * H).jour;
    const b = (event, sport, o) => S.addBet(Object.assign({ eventDate: j, stake: 10, bookmaker: 'Winamax', selections: [Object.assign({ sport, event, mk: { type: sport === 'MMA' || sport === 'Basketball' ? 'winner' : 'res', side: 'A' }, odds: 1.9 }, o)] }));
    const cas = [['Bodø/Glimt - Brann', 'Football', 1], ['Bayern - Copenhague', 'Football', 2], ['Copenhague - Bayern Munich', 'Football', -2], ['PSG - Brest', 'Football', 3], ['PSG Féminines - Lyon Féminines', 'Football', 4], ['Cologne - Inter Milan', 'Football', -5], ['France Espoirs - Allemagne Espoirs', 'Football', 6],
      ['France - Allemagne', 'Football', 7], ['UBB - Toulouse', 'Rugby', -8], ['ASVEL - Milan', 'Basketball', 9], ['Dragons de Rouen - Grenoble', 'Hockey', 10], ['Aspinall - Gane', 'MMA', -11], ['Atlético - Bruges', 'Football', 12], ['PSG - Montpellier', 'Handball', 13],
      ['Paris', 'Football', 3], ['Bayern', 'Football', 2],
      // Rien de sûr : un autre adversaire, une autre équipe du club, un nom que deux matchs portent, un autre sport.
      ['PSG - Lyon', 'Football', 0], ['PSG B - Brest', 'Football', 0], ['Real - Bruges', 'Football', 0], ['PSG - Brest', 'Handball', 0], ['Manchester', 'Football', 0]];
    const ids = cas.map(([ev, sport]) => b(ev, sport).id), faits = await L.passer(), de = id => S.state.bets.find(y => y.id === id);
    eq(ids.map((id, i) => { const s = de(id).selections[0]; return [cas[i][0], cas[i][1], s.ev ? +s.ev.id.split(':')[2] * (s.mk.side === 'A' ? 1 : -1) : 0]; }), cas);
    assert.equal(faits.length, cas.filter(c => c[2]).length);
    eq([...new Set(x.lus.flatMap(y => y.scores).map(k => k.split(':')[0]))].sort(), ['basketball', 'football', 'handball', 'hockey', 'mma', 'rugby'], 'les seuls sports des paris en attente');
    eq([L.reste([]).journees, L.possible(de(ids[16])), R.suivis().length], [[], true, 9]);
  });

  essai('ce qui reste à lire : un score ou une fiche qui manquait est redemandé trois jours, pas un report ; un match déplacé compte à sa nouvelle date', async () => {
    const t = Date.now(), pari = (id, h, mk, review) => ({ status: 'pending', selections: [{ ev: { id: 'as:' + id, start: t + h * H, sport: 'Football' }, sport: 'Football', mk, result: 'pending', review: review ? { reason: review } : null }] });
    const res = { type: 'res', side: 'A' }, but = { type: 'p_goal', player: 'Lacazette' }, x = siteMonde([]), { R, P } = x, utc = h => new Date(t + h * H).toISOString().slice(0, 10);
    eq(R.besoins([pari('football:1', -5, res, 'prol'), pari('football:2', -29, res, 'stats')], t), [...new Set(['football:' + utc(-5), 'football:' + utc(-29)])].sort(), 'le score peut encore arriver');
    eq(R.besoins([pari('football:1', -5, res, 'report'), pari('football:2', -5, res, 'arrete'), pari('football:3', -80, res, 'prol'), pari('football:4', -0.5, res), pari('football:5', 3, res)], t), [], 'tranché, trop vieux, pas fini, pas commencé');
    eq(R.fiches([pari('football:1', -5, but, 'stats'), pari('football:2', 20, but), pari('football:3', 40, but), pari('football:4', -5, res), pari('football:5', -5, but, 'joueur'), pari('football:6', -80, but, 'stats')], t).map(k => k.split(':')[2]).sort(), ['1', '2'], 'demandée dès la veille');
    // Reporté au lendemain : l'ancienne journée le dit reporté, la nouvelle donne le score.
    const vieux = sim.rencontre('football', 7, 'Ligue 1', 'Lyon', 'Lille', -30, { st: 'r' }), neuf = sim.rencontre('football', 7, 'Ligue 1', 'Lyon', 'Lille', -6, { st: 'f', score: [1, 0] });
    for (const l of [[vieux, neuf], [neuf, vieux]]) {
      const y = siteMonde(l);
      for (const e of l) await y.R.lire(['football:' + e.jour]);
      eq([y.R.tous().length, y.R.parId('as:football:7').st, y.R.parId('as:football:7').score], [1, 'f', [1, 0]]);
    }
    // Un nom qui va aux deux camps, ou à une autre équipe du même coin : on ne choisit pas.
    const z = siteMonde([sim.rencontre('football', 1, 'Premier League', 'Manchester United', 'Manchester City', 2), sim.rencontre('football', 2, 'National 2', 'Lyon La Duchere', 'Andrezieux', 2), sim.rencontre('football', 3, 'Ligue 1', 'Lens', 'Lille', 2)]);
    await z.R.lire(z.R.cles('Football', z.U.today(), z.U.today()));
    eq([z.P.candidats('Manchester', 'Manchester', 'Football').length, z.P.candidats('Manchester United', 'Manchester City', 'Football').length, z.P.candidats('Lyon', null, 'Football').length, z.P.candidats('Lens', null, 'Football').length, z.P.candidats('Lyon', 'Andrezieux', 'Football').length], [0, 1, 0, 1, 1]);
    assert.ok(P);
  });

  essai('équipes d\'un même club : féminines, espoirs, réserve, numéro ; l\'initiale d\'un joueur n\'en est pas une', () => {
    const { P } = siteMonde([]);
    const oui = [['PSG Féminines', 'Paris Saint Germain W'], ['OL Féminines', 'Lyon W'], ['Lyon (F)', 'Lyon W'], ['Lyon F', 'Lyon Féminines'], ['OL Lyonnes', 'Lyon (F)'], ['Lyonnes', 'OL Féminines'], ['Les Bleues', 'France W'], ['XV de France', 'France'], ['Quinze de France', 'France'], ['France Espoirs', 'France U21'], ['PSG B', 'Paris Saint Germain II'], ['Barça Femení', 'Barcelona W'], ['B. Dortmund', 'Borussia Dortmund'], ['Bonzi B.', 'Benjamin Bonzi'],
      ['Barcelone 2', 'Barcelona B'], ['Hanovre', 'Hannover 96'], ['Cologne', '1. FC Köln'], ['Munich 1860', 'TSV 1860 Munich'], ['Mayence', '1. FSV Mainz 05']];
    const non = [['Lyon Féminines', 'Lyon'], ['OL Lyonnes', 'Lyon'], ['OL Lyonnes', 'Lyon Duchère'], ['France U21', 'France'], ['France U21', 'France U19'], ['PSG Féminines', 'Paris Saint Germain'], ['Jong Ajax', 'Ajax'], ['Real Madrid Castilla', 'Real Madrid'], ['Barcelone B', 'Barcelona'], ['Rome', 'Roumanie'], ['Guinée', 'Guinée équatoriale'], ['Real', 'Real Sociedad'], ['Kiel', 'Industria Kielce'],
      ['Metz (F)', 'Metz'], ['Metz F', 'Metz'], ['Équipe 1', 'Équipe 2'], ['Équipe 11', 'Équipe 12'], ['Barcelone 2', 'Barcelone'], ['Barcelona B W', 'Barcelona W'], ['1. FC Köln II', '1. FC Köln'], ['France 3x3', 'France'], ['France 7s', 'France']];
    eq([oui.filter(([a, b]) => !P.memeCamp(a, b)), non.filter(([a, b]) => P.memeCamp(a, b))], [[], []]);
    // Le même nom suivant le sport : les Spurs de Londres ou de San Antonio, l'ASM de Clermont.
    eq([P.memeCamp('København', 'Copenhague'), P.memeCamp('Łódź', 'Lodz')], [true, true], 'les lettres d\'ailleurs');
    // « Tes préférés » range les paris par équipe : douze numéros, douze équipes ; Metz et ses féminines, deux.
    const groupes = l => new Set(Object.values(P.nomsEquipes(l)).map(x => x.k)).size;
    eq([groupes(Array.from({ length: 12 }, (x, i) => 'Équipe ' + (i + 1))), groupes(['Metz', 'Metz (F)', 'Metz W', 'FC Metz'])], [12, 2]);
  });

  essai('tout seul de bout en bout, compte gratuit : noté à la main, relié, fini, réglé ; un combiné sur le même match, une ligne de tennis en plus', async () => {
    let fin = false;
    const monde = () => [sim.rencontre('football', 1, 'Ligue 1', 'Paris Saint Germain', 'Marseille', fin ? -3 : 1, fin ? { st: 'f', score: [2, 1], d: { m: [1, 0] }, fiche: Object.assign({}, FEUILLE, { buts: [{ m: 9, c: 'A', j: 'O. Dembele', t: 'but', p: 'Vitinha' }, { m: 50, c: 'B', j: 'M. Greenwood', t: 'but', p: null }, { m: 80, c: 'A', j: 'B. Barcola', t: 'but', p: null }],
      joueurs: [['Ousmane Dembele', 90, 1, 1], ['Bradley Barcola', 85, 1, 1], ['Mason Greenwood', 90, 1, 1], ['Vitinha', 90, 1, 0]].map(([n, min, tit, b]) => ({ n, c: 'A', min, tit, b, p: 0, t: 3, tc: 1, k: 0 })), stats: { corners: [8, 3], jaunes: [2, 1], rouges: [0, 0] } }) } : {}),
      sim.rencontre('football', 2, 'Ligue 1', 'Lyon', 'Lille', fin ? -3 : 1, fin ? { st: 'f', score: [0, 0], fiche: { vide: true } } : {})];
    const x = siteMonde(monde), { S, L, R, P, BK, lus } = x, j = P.paris(Date.now() + H).jour;
    const jeu = (l, o) => S.addBet(Object.assign({ eventDate: j, stake: 10, bookmaker: 'Winamax', totalOdds: 3, selections: l.map(([event, mk]) => ({ sport: 'Football', event, mk })) }, o)).id;
    const simple = jeu([['PSG - OM', { type: 'res', side: 'A' }]]), buteur = jeu([['OM - PSG', { type: 'p_goal', player: 'Dembélé', yes: true }]]), bout = jeu([['PSG - OM', { type: 'p_goal', player: 'Barcola', yes: true }], ['PSG - OM', { type: 'corners', ou: 'over', line: 9.5 }], ['PSG - OM', { type: 'ht_ft', mf: 'AA' }]]);
    const rate = jeu([['PSG - OM', { type: 'res', side: 'A' }], ['Lyon - Lille', { type: 'res', side: 'A' }]]), main = jeu([['Lyon - Lille', { type: 'p_goal', player: 'Lacazette', yes: true }]]), libre = jeu([['Lyon - Lille', { type: 'other' }]], { selections: [{ sport: 'Football', event: 'Lyon - Lille', market: 'Penalty dans le match', pick: 'Oui', mk: { type: 'other' } }] });
    assert.equal((await L.passer()).length, 6);
    eq(R.fiches(S.state.bets).length, 2, 'les deux fiches qu\'attendent les paris, avant même la fin');
    eq(R.besoins(S.state.bets), [], 'rien à relire avant la fin des matchs');
    eq(P.refresh(S.state.bets), []);
    fin = true;
    // Le temps passe : les matchs reliés ont commencé il y a trois heures.
    S.state.bets.forEach(b => b.selections.forEach(s => { s.ev.start -= 4 * H; }));
    const jours = R.besoins(S.state.bets);
    assert.ok(jours.length >= 1 && jours.length <= 2 && jours.every(k => /^football:/.test(k)));
    await R.lire(jours, true);
    await R.lireFiches(R.fiches(S.state.bets));
    S.applyPatches(P.refresh(S.state.bets).map(({ id, patch }) => ({ id, patch })));
    const de = id => S.state.bets.find(b => b.id === id), vu = id => [de(id).status, de(id).autoSettled, de(id).selections.map(s => s.result === 'pending' ? '? ' + (s.review && s.review.reason) : s.result).join()];
    eq([simple, buteur, bout, rate, main, libre].map(vu), [['won', true, 'won'], ['won', true, 'won'], ['won', true, 'won,won,won'], ['lost', true, 'won,lost'], ['pending', false, '? stats'], ['pending', false, '? libre']]);
    eq([de(simple).selections[0].settle.score, de(buteur).selections[0].settle.score, de(bout).selections[1].settle.score], ['PSG 2-1 OM', 'Dembélé a marqué', 'PSG 2-1 OM, 11 corners'].map(t => t.replace('PSG', 'Paris Saint Germain').replace('OM', 'Marseille')));
    assert.equal(de(bout).selections.every(s => s.settle.by === 'prog'), true);
    eq(P.refresh(S.state.bets), [], 'rien à refaire');
    eq(BK.Settle.aggregate(de(bout), de(bout).selections).status, 'won');
    // Une correction à la main ne revient pas.
    S.updateBet(simple, { status: 'lost' }, { manual: true });
    eq([P.refresh(S.state.bets), de(simple).status], [[], 'lost']);
    assert.ok(lus.every(y => y.scores.length <= 12));
  });

  essai('ticket NBA lu avant que le site ait ces matchs : rien à relier, et il le dit ; dès qu\'il les a, le pari retrouve son match et se règle', async () => {
    const feuille = { n: 'Jalen Green', e: 'B', min: 35, pts: 27, reb: 4, pd: 3, p3: 4 };
    const x = siteMonde([sim.rencontre('basketball', 1, 'NBA', 'Toronto Raptors', 'Phoenix Suns', -3, { st: 'f', score: [101, 110], fiche: { joueurs: [feuille] } }), sim.rencontre('basketball', 2, 'NBA', 'Utah Jazz', 'Miami Heat', -3, { st: 'f', score: [99, 98], fiche: { joueurs: [] } })],
      { sports: [], caps: { acces: true } }), { S, L, P, R, BK, U } = x;
    const mk = { type: 'p_pts', player: 'Jalen Green', ou: 'over', line: 24.5 }, pris = new Date(Date.now() - 2.5 * H).toISOString();
    const note = (event, o) => S.addBet(Object.assign({ createdAt: pris, betDate: P.paris(Date.parse(pris)).jour, eventDate: P.paris(Date.now() - 3 * H).jour, stake: 8, totalOdds: 2, bookmaker: 'Autre', source: 'ocr', selections: [{ sport: 'Basketball', event, mk, odds: 2 }] }, o)).id;
    const deux = note('Toronto Raptors - Phoenix Suns'), code = note('PHX Suns - TOR Raptors'), une = note('Toronto Raptors'), lui = note('Jalen Green'), autre = note('Boston Celtics');
    const de = id => S.state.bets.find(b => b.id === id), lie = id => (de(id).selections[0].ev || {}).id || '';
    await P.load();
    eq([P.couvre('Basketball'), L.promet(de(deux).selections[0], de(deux))], [false, false]);
    eq((await L.passer()).length, 0);
    // Le serveur se met à suivre le basket : les paris déjà notés, sans y toucher.
    BK.Store.access.scores = ['Basketball'];
    eq([P.couvre('Basketball'), P.couvre('Football')], [true, false]);
    await L.passer();
    eq([deux, code, une, lui, autre].map(lie), ['as:basketball:1', 'as:basketball:1', 'as:basketball:1', '', ''], 'un nom de joueur, une équipe qui n\'a pas joué : rien');
    await R.lireFiches(R.fiches(S.state.bets));
    S.applyPatches(P.refresh(S.state.bets).map(({ id, patch }) => ({ id, patch })));
    eq([deux, code, une, lui].map(id => [de(id).status, (de(id).selections[0].settle || {}).score]), [['won', 'Jalen Green : 27 points'], ['won', 'Jalen Green : 27 points'], ['won', 'Jalen Green : 27 points'], ['pending', undefined]]);
  });

  essai('programme : un serveur qui n\'a encore jamais rien relevé n\'en a pas ; un jour sans match, si', async () => {
    const etat = async data => { const x = site(() => ({ status: 200, data }), { ESSAI: 1000 }); x.BK.Caps = { account: true, acces: true, mu: true, premium: true }; x.BK.Store.boot(null); await x.BK.Prog.load(); return [x.BK.Prog.etat(), x.BK.Prog.state.absent]; };
    eq(await etat({ v: 1, at: null, events: [] }), ['absent', true]);
    eq(await etat({ bets: [] }), ['absent', true]);
    eq(await etat({ v: 1, at: '2026-12-28T10:00:00.000Z', events: [] }), ['pret', false]);
  });

  essai('ce qui est annoncé tient : la ligne du ticket, l\'attente, et ce que le site ne pourra pas régler', async () => {
    const l = [sim.rencontre('football', 1, 'Ligue 1', 'Paris Saint Germain', 'Marseille', 2), sim.rencontre('basketball', 2, 'NBA', 'Utah Jazz', 'Miami Heat', 3), sim.rencontre('rugby', 3, 'Top 14', 'Castres', 'Pau', 3)], x = siteMonde(l, { sports: ['Football', 'Basketball', 'Rugby'], caps: { acces: true } }), { P, R, M, S, BK } = x;
    BK.Form = { when: ev => ev.day + ' à ' + ev.time, lireJoueur() {}, compris: () => null, autoJoueur: (mk, seul) => (seul ? 'seul' : 'geste') };
    await P.agenda();
    const leg = (id, mk) => ({ ev: P.snapshot(P.byId(id)), mk }), dit = (id, mk) => P.autoLine(leg(id, mk)).replace(/<[^>]+>/g, '');
    eq([dit('as:football:1', { type: 'res', side: 'A' }), dit('as:football:1', { type: 'corners', ou: 'over', line: 9.5 }), dit('as:football:1', { type: 'ht_res', side: 'A' }), dit('as:football:1', { type: 'p_goal', player: 'Dembélé', yes: true }), dit('as:football:1', { type: 'other' }), dit('as:football:1', { type: 'total', ou: 'over' })],
      ['✓ Réglé automatiquement au score final', '✓ Réglé automatiquement après le match', '✓ Réglé automatiquement après le match', 'seul', '✍️ Marché libre : tu le régleras d\'un geste après le match (le score te sera rappelé)', 'Complète le marché pour le réglage automatique']);
    // Le nul au basket, un marqueur au rugby : rien ne le dira, on ne le promet pas.
    eq([P.regleSeul(leg('as:basketball:2', { type: 'res', side: 'A' })), P.regleSeul(leg('as:rugby:3', { type: 'p_try', player: 'Dupont', yes: true })), P.regleSeul(leg('as:rugby:3', { type: 'ht_ft', mf: 'AA' })), P.regleSeul(leg('as:basketball:2', { type: 'p_pts', player: 'Herro', ou: 'over', line: 20.5 }))], [false, false, true, true]);
    const j = P.byId('as:football:1').day, note = (mk, plus) => S.addBet({ eventDate: j, stake: 5, bookmaker: 'Winamax', totalOdds: 2, selections: [{ sport: 'Football', event: 'PSG - OM', mk, ev: P.snapshot(P.byId('as:football:1')), odds: 2 }].concat(plus || []) });
    const a = note({ type: 'res', side: 'A' }), b = note({ type: 'p_goal', player: 'Dembélé', yes: true }), c = note({ type: 'other' }), d = note({ type: 'res', side: 'A' }, { sport: 'Boxe', event: 'Usyk - Fury', mk: { type: 'winner', side: 'A' }, odds: 1.5 }), e = note({ type: 'res', side: 'A' }, { sport: 'Rugby', event: 'Castres - Pau', mk: { type: 'res', side: 'A' }, odds: 1.5 });
    eq([a, b, c, d, e].map(y => P.attente(y).replace(/^.*? — /, '')), ['réglé automatiquement au score final', 'réglé automatiquement après le match', 'tu le règles avec le score', 'tu le règles avec le score', 'réglé automatiquement au score final'], 'une ligne de boxe : le combiné se finira à la main');
    eq([P.attente(a, Date.now() + 5 * H), P.attente(b, Date.now() + 5 * H), P.attente(c, Date.now() + 5 * H)], ['En attente du score final (dans la demi-heure qui suit la fin)', 'En attente des statistiques du match (dans l\'heure qui suit la fin)', null]);
    // Le serveur ne relève plus rien : plus rien n'est annoncé.
    BK.Store.access.scores = [];
    assert.ok(R.suivis().length, 'sa dernière réponse compte plus que l\'état du compte');
    assert.ok(M.valid({ type: 'corners', ou: 'over', line: 9.5 }));
  });

  essai('nouveaux marchés : gardés tels quels par le magasin, retournés avec les camps, groupés par famille', () => {
    const { S, M, BK } = siteMonde([]), l = [{ type: 'ht_res', side: 'X' }, { type: 'ht_total', ou: 'over', line: 1.5 }, { type: 'ht_ft', mf: 'XB' }, { type: 'corners', ou: 'under', line: 9.5 }, { type: 'cards', ou: 'over', line: 4.5 }, { type: 'first_team', side: 'X' }, { type: 'res_total', side: 'B', ou: 'over', line: 2.5 }, { type: 'res_btts', side: 'X', yes: true }];
    const m = [{ type: 'fight_end', side: 'A', fin: 'sub' }, { type: 'fight_dec', yes: false }, { type: 'rounds', ou: 'over', line: 2.5 }];
    const b = S.addBet({ stake: 5, bookmaker: 'Winamax', totalOdds: 9, selections: l.map(mk => ({ sport: 'Football', event: 'Lyon - Lille', mk, odds: 1.5 })).concat(m.map(mk => ({ sport: 'MMA', event: 'Gane - Aspinall', mk, odds: 1.5 }))) });
    eq(b.selections.map(s => s.mk), l.concat(m), 'rien ne se perd à l\'enregistrement');
    const relu = S.normalizeBet(JSON.parse(JSON.stringify(b)));
    eq(relu.selections.map(s => s.mk), l.concat(m), 'ni à la relecture');
    eq(l.concat(m).map(mk => M.flip(M.flip(mk))), l.concat(m), 'retournés deux fois : les mêmes');
    eq([M.flip({ type: 'ht_ft', mf: 'XB' }).mf, M.flip({ type: 'fight_end', side: 'A', fin: 'sub' }).side, M.flip({ type: 'first_team', side: 'X' }).side, M.flip({ type: 'res_total', side: 'B', ou: 'over', line: 2.5 }).side], ['XA', 'B', 'X', 'A']);
    eq([{ type: 'ht_ft', mf: 'X' }, { type: 'ht_ft', mf: 'XC' }, { type: 'fight_end', side: 'A', fin: 'zz' }, { type: 'corners', ou: 'over' }, { type: 'res_btts', side: 'A' }].map(x => M.valid(x)), [false, false, false, false, false]);
    // Chaque champ inconnu tombe, une valeur impossible aussi.
    const abime = S.addBet({ stake: 5, selections: [{ sport: 'Football', event: 'Lyon - Lille', odds: 2, mk: { type: 'ht_ft', mf: '<b>', side: 'Z', virus: 1 } }] }).selections[0].mk;
    eq([abime.virus, abime.side, M.valid(abime)], [undefined, undefined, false]);
    assert.ok(BK.Sports.info('Football').markets.includes('corners') && BK.Sports.info('MMA').markets.includes('fight_end') && !BK.Sports.info('Boxe').markets.includes('rounds'));
  });

  essai('cinq mille matchs du monde, soixante paris en attente : relier et chercher restent rapides', async () => {
    const mots = ['Athletic', 'Union', 'Racing', 'Olimpia', 'Estrella', 'Dynamo', 'Sporting', 'Central', 'Nacional', 'Rovers', 'Wanderers', 'Atlas', 'Borac', 'Spartak', 'Vasas', 'Zorya', 'Kalmar', 'Tigre', 'Puebla', 'Kaposvar'];
    const monde = Array.from({ length: 5000 }, (_, i) => sim.rencontre('football', i + 1, 'Championnat ' + (i % 180), mots[i % 20] + ' ' + (i * 7919 % 26 + 10).toString(36) + 'org' + i, mots[(i * 3 + 1) % 20] + ' Vil' + i, (i % 40) - 20));
    monde[2500] = sim.rencontre('football', 2501, 'Ligue 1', 'Paris Saint Germain', 'Marseille', 2);
    const { R, P, S, U, L } = siteMonde(monde, { caps: { acces: true } });
    await R.lire(R.cles('Football', U.addDays(U.today(), -1), U.addDays(U.today(), 1)), true);
    assert.equal(R.tous().length, 5000);
    const j = P.byId('as:football:2501').day;
    for (let i = 0; i < 60; i++) S.addBet({ eventDate: j, stake: 5, bookmaker: 'Winamax', selections: [{ sport: 'Football', event: i % 2 ? 'Nulle Part ' + i + ' - Ailleurs ' + i : 'PSG - OM', mk: { type: 'res', side: 'A' }, odds: 1.8 }] });
    const temps = fn => { const t = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t) / 1e6; };
    let n = 0;
    const mieux = fn => Math.min(temps(fn), temps(fn), temps(fn));             // la machine peut être occupée ailleurs : la meilleure de trois mesures
    const premier = temps(() => { n = L.relier(S.state.bets).length; }), second = mieux(() => L.relier(S.state.bets)), cherche = mieux(() => P.matchText('PSG - Marseille', { sport: 'Football' })), liste = mieux(() => P.aMontrer('marseille'));
    assert.equal(n, 30);
    assert.ok(premier < 4000 && second < 1500 && cherche < 400 && liste < 400, [premier, second, cherche, liste].map(Math.round).join(' / ') + ' ms');
  });

  require('./unitaires-joueurs')({ essai, eq, siteMonde, TOUT });
  require('./unitaires-multi')({ essai, eq, brut, siteMonde, TOUT });
  require('./unitaires-recus')({ essai, eq, site, siteMonde, TOUT });
  require('./unitaires-fdj')({ essai, eq, site, siteMonde, avecFiche, TOUT });
  require('./unitaires-noms')({ essai, eq, site });
};
