/* ══════════════════════════════════════════════════════════════════════════
   Essais du match retrouvé plus tard (js/liens.js) dans un vrai navigateur : un
   pari écrit à la main, noté trop tôt ou importé, trouve son match sans qu'on
   y touche, puis se règle tout seul. Tennis : MatchUp Premium. Sports
   d'équipe : tous les abonnés. Essai gratuit : rien n'est lu ni promis.

     node tests/navigateur.js « match retrouvé »   (lancés par tests/navigateur.js)

   Les matchs viennent de tests/simulation.js (programme, resultats,
   matchsTousSports).
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, capture, deborde }) => {
  const nu = s => s.replace(/\s+/g, ' ').trim(), jour = n => sim.jourParis(n), F = '#v-add [data-pane=manual] form';
  const lues = (monde, f) => monde.data.filter(d => d.fichier === f).length;
  const TAILLES = [[320, 640], [390, 800], [768, 1024], [1280, 900]];
  const large = async (page, quoi) => { for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], quoi + ' à ' + w); await page.setViewportSize(MOBILE ? { width: 390, height: 844 } : { width: 1280, height: 900 }); };
  const synchro = (page, n) => attendre(page, k => (k == null || BK.Store.state.bets.length === k) && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, n, 'compte à jour');
  /** Un pari en attente, écrit à la main il y a n jours pour un match du jour d (jours aussi), tel que le compte le garde. */
  const ecrit = (id, n, d, sport, lignes, o) => Object.assign({ v: 2, id, createdAt: jour(n) + 'T11:00:00.000Z', updatedAt: jour(n) + 'T11:00:00.000Z', betDate: jour(n), eventDate: jour(d), sport, competition: '', bookmaker: 'Winamax',
    betType: lignes.length > 1 ? 'combiné' : 'simple', selections: lignes.map(l => Object.assign({ sport, market: '', pick: '', odds: 1.8, result: 'pending', mu: null, ev: null, settle: null, review: null }, l)),
    totalOdds: lignes.reduce((c, l) => c * (l.odds || 1.8), 1), stake: 10, status: 'pending', autoSettled: false, manualLock: false, source: 'manual' }, o);
  /** Le formulaire « à la main » : une ligne, puis enregistrer. */
  async function saisir(page, sport, event, o) {
    o = o || {};
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', sport);
    await page.fill(F + ' [data-f=event]', event);
    if (o.camp) await page.selectOption(F + ' [data-f=side]', o.camp);
    await page.fill(F + ' [data-f=odds]', o.cote || '1,80');
    await page.fill(F + ' input[name=stake]', '10');
    if (o.jour) await page.fill(F + ' input[name=eventDate]', o.jour);
    if (o.dit) assert.match(nu(await page.locator(F + ' .leg-auto').first().innerText()), o.dit, 'ce que le formulaire promet');
    await page.click(F + ' button[type=submit]');
    await voir(page, 'Pari enregistré ✓', '#bk-toasts');
  }

  scenario('match retrouvé : des paris de tennis écrits à la main, restés en attente, sont réglés à l\'ouverture du site ; la fiche dit pourquoi', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats(), gagne = (event, side, odds) => ({ event, mk: { type: 'winner', side: side || 'A' }, odds: odds || 1.8 });
    monde.cartes = (f, c) => R[f] || c;
    const c = monde.compte({ email: 'premium@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 }, paris: [
      ecrit('ecrit001', 2, 1, 'Tennis', [gagne('Martin - Durand')]),
      ecrit('ecrit002', 2, 1, 'Tennis', [gagne('Rossi - Larsson', 'B')]),
      ecrit('ecrit003', 2, 1, 'Tennis', [gagne('Keller - Bruno'), { event: 'Novak - Featherstonehaugh', mk: { type: 'games_ou', ou: 'over', line: 30.5 }, odds: 1.7 }]),
      ecrit('ecrit004', 2, 1, 'Tennis', [gagne('Berg - Faure')]),                                                                    // abandon : la règle change d'un site à l'autre
      ecrit('ecrit005', 2, 1, 'Tennis', [gagne('Inconnu - Personne')]),
      ecrit('ecrit006', 2, 1, 'Tennis', [{ event: 'Martin - Durand', mk: null, market: 'Nombre d\'aces', pick: 'Plus de 9,5 pour Martin' }]),
      ecrit('ecrit007', 2, 1, 'Tennis', [gagne('Martin')]),                                                                          // lequel ? deux joueurs portent ce nom
      ecrit('ecrit008', 2, 1, 'Tennis', [gagne('Keller - Bruno'), gagne('Martin')]) ] });                                            // un combiné : un match trouvé, l'autre pas
    await ouvrir(page);
    await seConnecter(page, 'premium@exemple.fr', 'secret12');
    await voir(page, '3 paris réglés automatiquement à partir des scores MatchUp', '#bk-toasts');
    await synchro(page, 8);
    const p = id => c.paris.get(id), dit = id => [p(id).status, p(id).autoSettled, p(id).selections.map(s => (s.review ? s.review.reason : s.result)).join('+')];
    assert.deepEqual(['ecrit001', 'ecrit002', 'ecrit003', 'ecrit004', 'ecrit005', 'ecrit006'].map(dit), [['won', true, 'won'], ['lost', true, 'lost'], ['won', true, 'won+won'], ['pending', false, 'ret'], ['pending', false, 'pending'], ['pending', false, 'market']]);
    const s = p('ecrit001').selections[0];
    assert.deepEqual([s.event, s.pick, s.odds, s.mu.tournament, p('ecrit001').competition, p('ecrit001').eventDate], ['Lucas Martin - Victor Durand', 'Lucas Martin', 1.8, 'Paris Indoor', 'Paris Indoor', jour(1)]);
    // En cours : ce qui reste, et pourquoi.
    await onglet(page, 'hist');
    await voir(page, 'Abandon en cours de match (6-3 4-1 ab.)', '#v-hist');
    await voir(page, 'Lucas Martin gagne 6-4 7-6. Marché libre : règle-le toi-même.', '#v-hist');
    await voir(page, 'Inconnu', '#v-hist');
    await large(page, 'en cours');
    // Terminés : la fiche dit quel score a réglé le pari.
    await sousHist(page, 'fini');
    const fiche = async id => { await page.locator('#v-hist [data-act=fiche][data-id=' + id + ']').first().click(); await page.locator('#bk-modal .fp').waitFor({ timeout: T }); return nu(await page.locator('#bk-modal .fp').innerText()); };
    const fermer = async () => { await page.click('#bk-modal [data-act=mclose]'); await page.locator('#bk-modal').waitFor({ state: 'hidden', timeout: T }); };
    const simple = await fiche('ecrit001');
    assert.match(simple, /Réglé tout seul : Lucas Martin gagne 6-4 7-6/);
    assert.match(simple, /Match retrouvé après coup : l'Elo est recalculé/);
    await capture(page, 'liens-1-fiche', '#bk-modal .bk-mbox', true);
    await large(page, 'fiche');
    await fermer();
    assert.match(await fiche('ecrit002'), /Réglé tout seul : Paolo Rossi gagne 3-6 6-3 6-4/, 'le vainqueur du match, pas ton joueur');
    await fermer();
    const combi = await fiche('ecrit003');
    assert.match(combi, /Réglé tout seul, avec le score de chaque match/);
    assert.match(combi, /Anna Keller gagne 6-2 6-3/);
    assert.match(combi, /Tomas Novak gagne 7-5 6-7 7-6/);
    await capture(page, 'liens-2-fiche-combine', '#bk-modal .bk-mbox', true);
    await large(page, 'fiche d\'un combiné');
    await fermer();
    // La page rechargée : rien à refaire. Le match introuvable n'est pas recherché dans les résultats une seconde fois (ceux des hommes sont relus pour l'abandon, au cas où MatchUp le corrige).
    const envois = monde.ops('save').length;
    assert.equal(lues(monde, 'recentHistory_wta'), 1);
    await page.reload();
    await synchro(page, 8);
    await attendre(page, () => BK.MU.state.cards.length > 0, null, 'programme relu');
    await page.waitForTimeout(1500);
    assert.deepEqual([lues(monde, 'recentHistory_wta'), monde.ops('save').length - envois], [1, 0]);
    // Un seul nom, porté par deux joueurs : ce qui manque est dit. L'adversaire ajouté, le pari se règle dans la foulée.
    await onglet(page, 'hist');
    await sousHist(page, 'cours');
    const carte = id => page.locator('#v-hist .brow', { has: page.locator('[data-act=edit][data-id=' + id + ']') }).first(), manque = /Il manque l'adversaire pour retrouver le match Compléter/;
    assert.match(nu(await carte('ecrit007').innerText()), manque);
    assert.match(nu(await carte('ecrit008').innerText()), manque, 'le match trouvé est réglé : on parle de celui qui reste');
    assert.equal(p('ecrit008').selections.map(s => s.result).join(), 'won,pending');
    await capture(page, 'liens-5-manque', '#v-hist');
    await large(page, 'adversaire manquant');
    await carte('ecrit007').getByText('Compléter').click();
    await page.fill('#bk-modal form [data-f=event]', 'Martin - Durand');
    await page.click('#bk-modal form button[type=submit]');
    await voir(page, '1 pari réglé automatiquement à partir des scores MatchUp', '#bk-toasts');
    await synchro(page, 8);
    assert.deepEqual([p('ecrit007').status, p('ecrit007').autoSettled, p('ecrit007').selections[0].pick, p('ecrit007').stake], ['won', true, 'Lucas Martin', 10]);
  });

  scenario('match retrouvé : un pari tapé à la main est relié dès l\'enregistrement ; noté trop tôt, il attend son match, puis se règle', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats(), plus = [];
    monde.cartes = (f, l) => R[f] || (f === 'matches' ? l.concat(plus) : l);
    const c = monde.compte({ email: 'premium@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 } });
    await ouvrir(page);
    await seConnecter(page, 'premium@exemple.fr', 'secret12');
    await synchro(page, 0);
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', 'Tennis');
    await page.fill(F + ' [data-f=event]', 'Martin');
    await voir(page, 'le site retrouve le match et règle le pari tout seul. Avec un seul nom, pas toujours', F);
    await saisir(page, 'Tennis', 'L. Martin - Rossi', { camp: 'B', dit: /^✓ Se règle tout seul quand le site a trouvé le match\. Sinon, tu tapes le résultat \(« 6-4 3-6 7-5 »\)$/ });
    await voir(page, 'Match trouvé au programme : ce pari se règlera tout seul ✓', '#bk-toasts');
    await capture(page, 'liens-3-trouve', null);
    await synchro(page, 1);
    const p = [...c.paris.values()][0];
    assert.deepEqual([p.selections[0].event, p.selections[0].pick, p.selections[0].odds, p.selections[0].mu.id, p.selections[0].mu.tard, p.selections[0].mu.odds], ['Lucas Martin - Paolo Rossi', 'Paolo Rossi', 1.8, 'A1', undefined, [1.85, 1.95]]);
    // Un match d'après-demain, pas encore au programme.
    await saisir(page, 'Tennis', 'Costa - Rey', { camp: 'A', jour: sim.jourParis(-2) });
    await onglet(page, 'hist');
    const ligne = page.locator('#v-hist .brow', { hasText: 'Costa' }).first();
    assert.match(nu(await ligne.innerText()), /se règlera tout seul si son match est trouvé/);
    assert.match(nu(await page.locator('#v-hist .brow', { hasText: 'Paolo Rossi' }).first().innerText()), /réglé automatiquement après le match/);
    await capture(page, 'liens-4-en-cours', '#v-hist');
    await large(page, 'en cours');
    // Le match arrive au programme : relié au passage suivant, sans rien dire.
    plus.push({ id: 'A9', pa: 'Leo Costa', pb: 'Marcos Rey', tournament: 'Challenger Lyon', country: 'France', surface: 'Clay', indoor: false, level: 'CH', tierCode: 'C', round: 'Finale', commence: sim.jourParis(-2) + 'T13:00:00Z', oa: 1.7, ob: 2.1 });
    await page.evaluate(() => { BK.MU.invalidate && BK.MU.invalidate(); return BK.MU.load(true).then(() => BK.App.autoSettle(true)); });
    await attendre(page, () => BK.Store.state.bets.every(b => b.selections[0].mu), null, 'relié quand son match est connu');
    await synchro(page, 2);
    assert.match(nu(await page.locator('#v-hist .brow', { hasText: 'Leo Costa' }).first().innerText()), /réglé automatiquement après le match/);
    // Modifié ensuite : la ligne reste reliée, la mise change.
    await page.locator('#v-hist [data-act=edit][data-id="' + p.id + '"]').first().evaluate(b => b.click());
    await page.fill('#bk-modal form input[name=stake]', '25');
    await page.click('#bk-modal form button[type=submit]');
    await synchro(page, 2);
    const q = c.paris.get(p.id);
    assert.deepEqual([q.stake, q.selections[0].mu.id, q.selections[0].pick], [25, 'A1', 'Paolo Rossi']);
  });

  scenario('match retrouvé : un abonné Bankroll — ses matchs de foot sont retrouvés et réglés au score final ; le tennis reste à la main, rien n\'est lu de MatchUp', async ({ page, monde }) => {
    const c = await abonneProgramme(page, monde, 'equipes@exemple.fr', { paris: [
      ecrit('foot0001', 2, 1, 'Football', [{ event: 'Nantes - RC Lens', mk: { type: 'res', side: 'B' }, odds: 1.6 }]),                                  // écrit à l'envers
      ecrit('foot0002', 2, 1, 'Football', [{ event: 'Lens - Nantes', mk: { type: 'p_goal', player: 'Odsonne Édouard' }, odds: 2.5 }]),                      // le score ne suffit pas
      ecrit('tennis01', 2, 1, 'Tennis', [{ event: 'Martin - Durand', mk: { type: 'winner', side: 'A' } }]) ] });
    await voir(page, '1 pari réglé automatiquement au score final', '#bk-toasts');
    await synchro(page, 3);
    const p = id => c.paris.get(id);
    assert.deepEqual([p('foot0001').status, p('foot0001').selections[0].pick, p('foot0001').selections[0].settle.score, p('foot0001').competition], ['won', 'Lens', 'Lens 2-1 Nantes', 'Ligue 1']);
    assert.deepEqual([p('foot0002').status, p('foot0002').selections[0].review.reason, p('tennis01').status, p('tennis01').selections[0].mu], ['pending', 'joueur', 'pending', null]);
    // Un pari tapé maintenant, sur un match du soir.
    await saisir(page, 'Football', 'PSG - OM', { camp: 'A', cote: '1,55', dit: /Se règle tout seul quand le site a trouvé le match/ });
    await voir(page, 'Match trouvé au programme : ce pari se règlera tout seul ✓', '#bk-toasts');
    await synchro(page, 4);
    await onglet(page, 'hist');
    assert.match(nu(await page.locator('#v-hist .brow', { hasText: 'Paris SG' }).first().innerText()), /réglé automatiquement au score final/);
    assert.match(nu(await page.locator('#v-hist .brow', { hasText: 'Martin' }).first().innerText()), /Match joué \?.*Saisir le score/);
    await large(page, 'en cours');
    await sousHist(page, 'fini');
    await page.locator('#v-hist [data-act=fiche][data-id=foot0001]').first().click();
    await voir(page, 'Réglé tout seul : Lens 2-1 Nantes', '#bk-modal');
    await large(page, 'fiche');
    assert.deepEqual(monde.data.map(d => d.fichier), [], 'aucun fichier de MatchUp');
  });

  scenario('match retrouvé : à l\'essai gratuit, aucun match n\'est cherché ni promis', async ({ page, monde }) => {
    await ouvrir(page);
    await onglet(page, 'add');
    await saisir(page, 'Football', 'PSG - OM', { camp: 'A', jour: sim.jourParis(-2), dit: /^✓ Se règle d'un geste : tu tapes le résultat/ });
    await onglet(page, 'hist');
    assert.match(nu(await page.locator('#v-hist .brow', { hasText: 'PSG' }).first().innerText()), /se règle avec le score/);
    await page.waitForTimeout(900);
    assert.deepEqual([monde.data.length, monde.lecturesProgramme, await page.evaluate(() => !!BK.Store.state.bets[0].selections[0].ev)], [0, 0, false]);
  });
};
