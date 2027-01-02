/* ══════════════════════════════════════════════════════════════════════════
   Essais des paris sur plusieurs matchs à la fois (js/multi.js) : « 6 matchs
   de Ligue 2 (9/01), plus de 17,5 buts ». Une journée inventée (les clubs
   existent, les affiches, les jours et les scores sont imaginés) et une
   horloge qu'on avance : la veille, pendant les matchs, le soir, le lendemain.
   Chargé par tests/unitaires-resultats.js, qui prête son site.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const sim = require('./simulation');

module.exports = function ({ essai, eq, brut, siteMonde, TOUT }) {
  const { le, match, aLHeure } = sim.saison;
  const E = '6 matchs de Ligue 2 (9/01)', PLUS = { type: 'multi_total', n: 6, ou: 'over', line: 17.5 }, MOINS = Object.assign({}, PLUS, { ou: 'under' });
  const L2 = (id, quand, a, b, fin, x) => match(id, quand, 'football', 'Ligue 2', a, b, null, Object.assign({ fin }, x));
  /** La journée : 3 + 2 + 5 + 1 + 4 + 4 = 19 buts ; un match de Ligue 1 le même jour, et la journée d'après. x : { id: ce qui change }. */
  const journee = x => [
    L2(1, '09/01 14:00', 'Amiens', 'Bastia', [1, 2]), L2(2, '09/01 19:00', 'Caen', 'Laval', [1, 1]), L2(3, '09/01 19:00', 'Annecy', 'Troyes', [2, 3]),
    L2(4, '09/01 19:00', 'Le Mans', 'Nancy', [0, 1]), L2(5, '09/01 19:00', 'Reims', 'Pau', [3, 1]), L2(6, '09/01 20:45', 'Guingamp', 'Boulogne', [2, 2]),
    match(7, '09/01 21:00', 'football', 'Ligue 1', 'Lyon', 'Lens', null, { fin: [4, 0] }), L2(8, '16/01 19:00', 'Bastia', 'Caen', [0, 0])
  ].map(e => (x && x[e.id] ? Object.assign(e, x[e.id]) : e)).filter(e => !e.ote);

  function scene(heure, x, o) {
    const s = siteMonde(() => aLHeure(typeof x === 'function' ? x() : journee(x), s.horloge.t), Object.assign({ heure: le(heure), plus: () => Object.assign({ heure: s.horloge.t }, TOUT, o && o.plus) }, o)), { S, R, BK } = s, K = BK.Multi;
    Object.assign(S.access, { detail: true, joueurs: true, sans: (o && o.plus && o.plus.sans) || {} });
    BK.Form = { when: e => e.day.slice(8) + '/' + e.day.slice(5, 7) + (e.time ? ' ' + e.time : '') };        // « demain 14:00 » à l'écran (js/form.js)
    const de = id => S.state.bets.find(b => b.id === id);
    return Object.assign(s, {
      K, de, a: h => { s.horloge.t = le(h); },
      noter: (mk, l) => S.addBet(Object.assign({ stake: 20, totalOdds: 2.4, bookmaker: 'ParionsSport', betDate: s.U.today(), eventDate: '2027-01-09', selections: [{ sport: 'Football', comp: 'Ligue 2', event: E, mk }] }, l)).id,
      /** Un passage de l'outil ouvert (js/app.js, passeMulti). */
      passe: async () => { await R.lire(K.besoins(S.state.bets)); const r = K.refresh(S.state.bets); S.applyPatches(r.map(({ id, patch }) => ({ id, patch }))); return r; },
      vu: id => { const b = de(id), l = b.selections[b.selections.length - 1]; return [b.status, l.settle ? l.settle.score : l.review ? '? ' + l.review.dit : K.attente(b) || '']; }
    });
  }

  essai('plusieurs matchs : la veille, pendant, le soir ; tous leurs buts additionnés, réglé une fois le dernier fini', async () => {
    const x = scene('08/01 12:00'), plus = x.noter(PLUS), moins = x.noter(MOINS), { S, lus } = x;
    eq([x.de(plus).selections[0].market, x.de(plus).selections[0].pick], ['Total de buts sur 6 matchs', 'Plus de 17,5 buts']);
    assert.equal(x.L.possible(x.de(plus)), true, 'promis : il se règlera tout seul');
    eq(x.vu(plus), ['pending', '09/01 — réglé automatiquement quand les 6 matchs sont finis'], 'l\'heure n\'est pas encore lue');
    await x.passe();
    eq(x.vu(plus), ['pending', '09/01 14:00 — réglé automatiquement quand les 6 matchs sont finis']);
    const n = lus.length;
    x.a('09/01 13:00'); await x.passe();
    eq([x.vu(plus)[1], lus.length], ['09/01 14:00 — réglé automatiquement quand les 6 matchs sont finis', n], 'rien à relire avant la fin d\'un match');
    x.a('09/01 14:30'); await x.passe();
    eq([x.vu(plus)[1], lus.length], ['En attente des 6 scores', n]);
    x.a('09/01 16:30'); await x.passe();
    eq([x.vu(plus)[1], lus.length], ['En attente des 6 scores : 3 buts en 1 match fini', n + 1]);
    x.a('09/01 21:30'); await x.passe();
    eq(x.vu(plus), ['pending', 'En attente des 6 scores : 15 buts en 5 matchs finis']);
    x.a('09/01 23:00');
    const r = await x.passe();
    eq(r.map(y => [y.regle, y.revue]), [[true, false], [true, false]]);
    eq([x.vu(plus), x.vu(moins)], [['won', '19 buts en 6 matchs'], ['lost', '19 buts en 6 matchs']]);
    const b = x.de(plus);
    eq([b.autoSettled, b.settledAt, b.settledOdds, x.BK.Stats.betProfit(b)], [true, '2027-01-09T21:00:00.000Z', null, 28]);
    eq(b.selections[0].settle.matchs, ['Amiens 1-2 Bastia', 'Caen 1-1 Laval', 'Annecy 2-3 Troyes', 'Le Mans 0-1 Nancy', 'Reims 3-1 Pau', 'Guingamp 2-2 Boulogne'], 'pour vérifier d\'un coup d\'œil');
    eq([x.K.besoins(S.state.bets), await x.passe()], [[], []], 'plus rien à faire');
  });

  essai('plusieurs matchs : reporté, annulé, arrêté, un de trop, un de moins, un score jamais venu : à vérifier, et on dit pourquoi', async () => {
    const fin = async (change, heure) => { const x = scene('08/01 12:00', change), id = x.noter(PLUS); await x.passe(); x.a(heure || '09/01 23:30'); await x.passe(); const soir = x.vu(id)[1]; x.a('10/01 09:00'); await x.passe(); const matin = x.vu(id)[1]; x.a('11/01 09:00'); await x.passe(); return [soir, matin, x.vu(id)[1]]; };
    const R = '? 14 buts pour 5 matchs joués. Annecy – Troyes : match reporté.';
    eq(await fin({ 3: { st: 'r' } }), ['En attente des 6 scores : 14 buts en 5 matchs finis', R, R], 'le soir, il peut encore être replacé');
    eq((await fin({ 3: { st: 'n' } }))[1], '? 14 buts pour 5 matchs joués. Annecy – Troyes : match annulé.');
    eq((await fin({ 3: { st: 'x' } }))[1], '? 14 buts pour 5 matchs joués. Annecy – Troyes : match arrêté avant la fin.');
    eq((await fin({ 2: { st: 'r' }, 3: { st: 'r' } }))[1], '? 12 buts pour 4 matchs joués. 2 matchs reportés.');
    eq((await fin({ 2: { st: 'n' }, 3: { st: 'r' } }))[1], '? 12 buts pour 4 matchs joués. 2 matchs reportés ou annulés.');
    eq((await fin({ 3: { ote: true } }))[1], '? 14 buts pour 5 matchs joués. On a trouvé 5 matchs de Ligue 2, pas 6.');
    eq((await fin({ 8: { t: le('09/01 19:00') / 1000, jour: '2027-01-09' } }))[1], '? 19 buts pour 7 matchs joués. On a trouvé 7 matchs de Ligue 2, pas 6.');
    // Un score qui ne vient pas : toute la journée du lendemain pour arriver.
    const A = 'En attente des 6 scores : 14 buts en 5 matchs finis';
    eq(await fin({ 3: { fin: null } }), [A, A, '? 14 buts pour 5 matchs joués. Un score n\'a pas été publié.']);
    // Le détail qui manquait arrive : le pari se règle quand même.
    let tard = null;
    const x = scene('09/01 23:30', () => journee({ 3: { fin: tard } })), id = x.noter(PLUS);
    x.a('11/01 09:00'); await x.passe();
    assert.match(x.vu(id)[1], /pas été publié/);
    tard = [2, 3]; x.a('11/01 20:00'); await x.passe();
    eq(x.vu(id), ['won', '19 buts en 6 matchs']);
    assert.equal(x.de(id).selections[0].review, null);
  });

  essai('plusieurs matchs : la compétition et le jour, écrits dans le texte ou pas ; au moindre doute, à la main', async () => {
    const x = scene('09/01 12:00'), { K, L } = x;
    const dit = (event, comp, plus) => { const b = Object.assign({ status: 'pending', createdAt: new Date(x.horloge.t).toISOString(), eventDate: '2027-01-09' }, plus); b.selections = [{ sport: 'Football', event, comp, mk: PLUS }].concat((plus && plus.selections) || []); return [K.comp(b.selections[0], b), L.promet(b.selections[0], b)]; };
    eq(dit(E, 'Ligue 2'), ['Ligue 2', true]);
    eq(dit(E, ''), ['Ligue 2', true], 'le texte suffit');
    eq(dit('6 matchs', 'Ligue 2'), ['Ligue 2', true]);
    eq(dit('6 matchs de la Ligue des Champions (9/01)', ''), ['Ligue des Champions', true]);
    eq(dit('6 matchs de LIGUE 2 BKT (9/01)', 'Ligue 2'), ['Ligue 2', true]);
    eq(dit(E, 'Ligue 1'), ['', false], 'le texte et la case ne disent pas la même chose');
    eq(dit('6 matchs', ''), ['', false]);
    eq(dit('6 matchs de la Poule B (9/01)', ''), ['', false], 'une compétition inconnue');
    eq(dit('6 matchs de National (9/01)', ''), ['National', true]);
    // Le jour.
    eq(dit('6 matchs de Ligue 2', ''), ['Ligue 2', true], 'sans date : celle du pari');
    eq(dit('6 matchs de Ligue 2 (24/02)', ''), ['Ligue 2', false], 'à plus d\'une semaine de la date du pari');
    const autre = { sport: 'Football', event: 'Lyon - Lens', comp: 'Ligue 1', mk: { type: 'res', side: 'A' } };
    eq(dit('6 matchs de Ligue 2', '', { selections: [autre] }), ['Ligue 2', false], 'dans un combiné, il faut la date');
    eq(dit(E, '', { selections: [autre] }), ['Ligue 2', true]);
    // Pas suivi par le serveur, ou sans compte.
    const y = scene('09/01 12:00', null, { plus: { sans: { Football: ['National'] } } }), un = (event) => { const b = { status: 'pending', eventDate: '2027-01-09', selections: [{ sport: 'Football', event, mk: PLUS }] }; return [y.L.promet(b.selections[0], b), y.L.avecCompte(b)]; };
    eq(un('6 matchs de National (9/01)'), [false, false]);
    eq(un(E), [true, false]);
    y.BK.Auth.user = null;
    eq(un(E), [false, true], 'sans compte : il se réglerait avec un compte gratuit');
    eq(un('6 matchs de la Poule B (9/01)'), [false, false]);
    // Un pari complet, sinon rien.
    eq(x.L.promet({ sport: 'Football', event: E, mk: { type: 'multi_total', n: 6, ou: 'over' } }, { selections: [] }), false);
  });

  essai('plusieurs matchs : plusieurs jours, date laissée à celle de la saisie, même nombre de matchs le lendemain', async () => {
    const deux = () => [L2(1, '09/01 19:00', 'Amiens', 'Bastia', [1, 2]), L2(2, '09/01 20:45', 'Caen', 'Laval', [1, 1]), L2(3, '10/01 15:00', 'Annecy', 'Troyes', [2, 3]), L2(4, '10/01 17:00', 'Reims', 'Pau', [3, 1]), L2(5, '12/01 19:00', 'Nancy', 'Pau', [9, 9])];
    const mk = (n, line) => ({ type: 'multi_total', n, ou: 'over', line });
    // « (du 9/01 au 10/01) » : 3 + 2 + 5 + 4 = 14 buts.
    for (const t of ['(du 9/01 au 10/01)', '(9-10/01)', '(9/01 au 10/01)', '(9 et 10/01)']) {
      const x = scene('08/01 12:00', deux), id = x.noter(mk(4, 13.5), { eventDate: '2027-01-10', selections: [{ sport: 'Football', event: '4 matchs de Ligue 2 ' + t, mk: mk(4, 13.5) }] });
      await x.passe();
      assert.match(x.vu(id)[1], /^09\/01 19:00 — réglé/, t);
      x.a('09/01 23:30'); await x.passe();
      eq(x.vu(id), ['pending', 'En attente des 4 scores : 5 buts en 2 matchs finis'], t);
      x.a('10/01 22:00'); await x.passe();
      eq(x.vu(id), ['won', '14 buts en 4 matchs'], t);
      assert.equal(x.de(id).settledAt.slice(0, 10), '2027-01-10');
    }
    // Noté le jeudi sans changer la date : la journée du samedi.
    const y = scene('07/01 20:00', deux), sans = o => Object.assign({ eventDate: '2027-01-07', selections: [{ sport: 'Football', event: '2 matchs de Ligue 2', mk: mk(2, 4.5) }] }, o), a = y.noter(null, sans());
    await y.passe();
    eq(y.vu(a), ['pending', 'réglé automatiquement quand les 2 matchs sont finis'], 'leur jour n\'est pas encore connu');
    y.a('08/01 12:00'); await y.passe();
    eq(y.vu(a)[1], '09/01 19:00 — réglé automatiquement quand les 2 matchs sont finis');
    y.a('09/01 23:30'); await y.passe();
    eq(y.vu(a), ['won', '5 buts en 2 matchs']);
    // Noté une fois les deux matchs du samedi finis : samedi ou dimanche ? Il y en a deux chaque jour, on ne choisit pas.
    const z = scene('10/01 00:30', deux), b = z.noter(null, sans({ eventDate: '2027-01-09', betDate: '2027-01-09' }));
    assert.equal(z.de(b).status, 'pending');
    const t = scene('09/01 23:59', deux), c = t.noter(null, sans({ eventDate: '2027-01-09' }));
    await t.passe();
    eq(t.vu(c), ['pending', ''], 'la ligne « règle-le d\'un geste » s\'affiche');
    // La date écrite dans le texte lève le doute.
    const d = t.noter(null, { eventDate: '2027-01-09', selections: [{ sport: 'Football', event: '2 matchs de Ligue 2 (9/01)', mk: mk(2, 4.5) }] });
    await t.passe();
    eq(t.vu(d), ['won', '5 buts en 2 matchs']);
    // Aucun match ces jours-là.
    const v = scene('01/01 12:00', deux), e = v.noter(null, sans({ eventDate: '2027-01-01' }));
    for (const h of ['02/01 12:00', '03/01 12:00']) { v.a(h); await v.passe(); assert.equal(v.de(e).selections[0].review, null, h); }
    v.a('04/01 12:00'); await v.passe();                                              // le programme du lendemain est connu : les cinq jours sont vus
    eq(v.vu(e), ['pending', '? Aucun match de Ligue 2 trouvé ces jours-là.']);
  });

  essai('plusieurs matchs : dans un combiné, avec un match relié ; corrigé après coup', async () => {
    const x = scene('08/01 21:00'), { S, L, R, P } = x;
    const id = x.noter(null, { betType: 'combine', totalOdds: 4.8, selections: [{ sport: 'Football', comp: 'Ligue 1', event: 'Lyon - Lens', mk: { type: 'res', side: 'A' }, odds: 2 }, { sport: 'Football', comp: 'Ligue 2', event: E, mk: PLUS, odds: 2.4 }] });
    await L.passer(); await x.passe();
    assert.equal(x.de(id).selections[0].ev.a, 'Lyon');
    assert.equal(x.K.attente(x.de(id)), null, 'il attend aussi un autre match');
    assert.match(P.attente(x.de(id)), /réglé automatiquement/, 'tout se règle tout seul, et c\'est dit');
    x.a('09/01 23:30');
    await R.lire(R.besoins(S.state.bets)); S.applyPatches(P.refresh(S.state.bets).map(y => ({ id: y.id, patch: y.patch })));
    eq(x.vu(id), ['pending', 'En attente des 6 scores : 19 buts en 6 matchs finis']);
    await x.passe();
    eq([x.vu(id), x.de(id).settledOdds], [['won', '19 buts en 6 matchs'], null]);
    // Corrigé après coup : « moins », et il se rejuge tout seul.
    const seul = x.noter(PLUS); await x.passe();
    assert.equal(x.de(seul).status, 'won');
    S.updateBet(seul, Object.assign(brut(x.de(seul)), { selections: [Object.assign(brut(x.de(seul).selections[0]), { mk: MOINS })] }), { manual: true });
    assert.equal(x.de(seul).status, 'pending');
    await x.passe();
    eq([x.de(seul).status, x.de(seul).selections[0].pick], ['lost', 'Moins de 17,5 buts']);
  });

  essai('plusieurs matchs : exporté puis relu, le pari reste le même, réglé ou non', () => {
    const { BK, S } = scene('08/01 12:00'), I = BK.Import;
    const seul = [{ sport: 'Football', comp: 'Ligue 2', event: '6 matchs de Ligue 2', mk: PLUS }], deux = seul.concat({ sport: 'Football', comp: 'Ligue 1', event: 'Lyon - Lens', mk: { type: 'res', side: 'A' } });
    const avant = [[seul, 'pending', 2.4], [seul, 'won', 2.4], [deux, 'lost', 4.8]].map(([selections, status, totalOdds]) => S.normalizeBet({ selections: brut(selections), status, totalOdds, stake: 20, eventDate: '2027-01-02', betType: selections.length > 1 ? 'combine' : 'simple' }));
    // Les colonnes de l'export de l'outil (js/app.js, exportCSV).
    const de = (b, k) => b.selections.map(s => s[k]).join(' + ');
    const texte = [['Date', 'Type', 'Sport', 'Compétition', 'Événement', 'Marché', 'Sélection', 'Cote', 'Mise', 'Statut']]
      .concat(avant.map(b => [b.eventDate, b.betType, 'Football', de(b, 'comp'), de(b, 'event'), de(b, 'market'), de(b, 'pick'), String(b.totalOdds).replace('.', ','), 20, { pending: 'En attente', won: 'Gagné', lost: 'Perdu' }[b.status]]))
      .map(l => l.map(c => '"' + c + '"').join(';')).join('\n');
    const c = I.lireCSV(texte), h = I.entete(c.lignes), donnees = c.lignes.slice(h + 1);
    const apres = I.convertir(donnees, I.ajuster(I.carteDe(c.lignes[h]), donnees), {}).paris.map(b => S.normalizeBet(b));
    const dit = b => [b.status, b.totalOdds, b.selections.map(s => [s.comp, s.event, s.mk])];
    eq(apres.map(dit), avant.map(dit));
  });
};
