/* ══════════════════════════════════════════════════════════════════════════
   Essais du match retrouvé plus tard (js/liens.js) dans un vrai navigateur : un
   pari écrit à la main, noté trop tôt ou importé, trouve son match sans qu'on
   y touche, puis se règle tout seul. Tennis : tout compte connecté (js/finaux.js),
   l'analyse du match en plus pour MatchUp Premium. Sports d'équipe : tous les
   abonnés. Sans compte : rien n'est lu ni promis.

     node tests/navigateur.js « match retrouvé »   (lancés par tests/navigateur.js)

   Les matchs viennent de tests/simulation.js (programme, resultats,
   matchsTousSports).
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, capture, deborde }) => {
  const nu = s => s.replace(/\s+/g, ' ').trim(), jour = n => sim.jourParis(n), F = '#v-add [data-pane=manual] form';
  const TAILLES = [[320, 640], [390, 800], [768, 1024], [1280, 900]];
  const large = async (page, quoi) => { for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], quoi + ' à ' + w); await page.setViewportSize(MOBILE ? { width: 390, height: 844 } : { width: 1280, height: 900 }); };
  const synchro = (page, n) => attendre(page, k => (k == null || BK.Store.state.bets.length === k) && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, n, 'compte à jour');
  /** Un pari en attente, écrit à la main il y a n jours pour un match du jour d (jours aussi), tel que le compte le garde. */
  const ecrit = (id, n, d, sport, lignes, o) => Object.assign({ v: 2, id, createdAt: jour(n) + 'T11:00:00.000Z', updatedAt: jour(n) + 'T11:00:00.000Z', betDate: jour(n), eventDate: jour(d), sport, competition: '', bookmaker: 'Winamax',
    betType: lignes.length > 1 ? 'combiné' : 'simple', selections: lignes.map(l => Object.assign({ sport, market: '', pick: '', odds: 1.8, result: 'pending', mu: null, ev: null, settle: null, review: null }, l)),
    totalOdds: lignes.reduce((c, l) => c * (l.odds || 1.8), 1), stake: 10, status: 'pending', autoSettled: false, manualLock: false, source: 'manual' }, o);
  /** Le formulaire « à la main » : une ligne, puis enregistrer. champs : [[champ, valeur]…], une fois le marché choisi. */
  async function saisir(page, sport, event, o) {
    o = o || {};
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', sport);
    await page.fill(F + ' [data-f=event]', event);
    if (o.marche) await page.selectOption(F + ' [data-f=type]', o.marche);
    if (o.camp) await page.selectOption(F + ' [data-f=side]', o.camp);
    for (const [k, v] of o.champs || []) {
      const c = page.locator(F + ' [data-f=' + k + ']').first();
      if (await c.evaluate(x => x.tagName) === 'SELECT') await c.selectOption(v); else await c.fill(v);
    }
    await page.fill(F + ' [data-f=odds]', o.cote || '1,80');
    await page.fill(F + ' input[name=stake]', '10');
    if (o.jour) await page.fill(F + ' input[name=eventDate]', o.jour);
    if (o.dit) assert.match(nu(await page.locator(F + ' .leg-auto').first().innerText()), o.dit, 'ce que le formulaire promet');
    if (o.avant) await o.avant();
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
      ecrit('ecrit004', 2, 1, 'Tennis', [gagne('Berg - Faure')]),                                                                    // abandon en Challenger : remboursé
      ecrit('ecrit005', 2, 1, 'Tennis', [gagne('Inconnu - Personne')]),
      ecrit('ecrit006', 2, 1, 'Tennis', [{ event: 'Martin - Durand', mk: null, market: 'Premier break', pick: 'Martin' }]),
      ecrit('ecrit007', 2, 1, 'Tennis', [gagne('Martin')]),                                                                          // lequel ? deux joueurs portent ce nom
      ecrit('ecrit008', 2, 1, 'Tennis', [gagne('Keller - Bruno'), gagne('Martin')]) ] });                                            // un combiné : un match trouvé, l'autre pas
    await ouvrir(page);
    await seConnecter(page, 'premium@exemple.fr', 'secret12');
    await voir(page, '4 paris réglés automatiquement ✓', '#bk-toasts');
    await synchro(page, 8);
    const p = id => c.paris.get(id), dit = id => [p(id).status, p(id).autoSettled, p(id).selections.map(s => (s.review ? s.review.reason : s.result)).join('+')];
    assert.deepEqual(['ecrit001', 'ecrit002', 'ecrit003', 'ecrit004', 'ecrit005', 'ecrit006'].map(dit), [['won', true, 'won'], ['lost', true, 'lost'], ['won', true, 'won+won'], ['void', true, 'void'], ['pending', false, 'pending'], ['pending', false, 'market']]);
    const s = p('ecrit001').selections[0];
    assert.deepEqual([s.event, s.pick, s.odds, s.mu.tournament, p('ecrit001').competition, p('ecrit001').eventDate], ['Lucas Martin - Victor Durand', 'Lucas Martin', 1.8, 'Paris Indoor', 'Paris Indoor', jour(1)]);
    // En cours : ce qui reste, et pourquoi.
    await onglet(page, 'hist');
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
    // La page rechargée : les jours utiles relus en une fois, rien à refaire.
    const envois = monde.ops('save').length;
    assert.deepEqual(monde.tennis.map(t => t.jours.length), [17], 'trois jours, et deux semaines de plus pour savoir qui s\'appelle Martin');
    await page.reload();
    await synchro(page, 8);
    await attendre(page, () => BK.MU.state.cards.length > 0, null, 'programme relu');
    await page.waitForTimeout(1500);
    assert.deepEqual([monde.tennis.length, monde.ops('save').length - envois], [2, 0]);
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
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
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
    await voir(page, 'Match trouvé : ce pari se règlera tout seul ✓', '#bk-toasts');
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

  scenario('match retrouvé : un abonné Bankroll — ses matchs de foot et de tennis sont retrouvés et réglés au score final ; rien de l\'analyse MatchUp n\'est lu', async ({ page, monde }) => {
    const R = sim.resultats();
    monde.cartes = (f, l) => R[f] || l;
    const c = await abonneProgramme(page, monde, 'equipes@exemple.fr', { paris: [
      ecrit('foot0001', 2, 1, 'Football', [{ event: 'Nantes - RC Lens', mk: { type: 'res', side: 'B' }, odds: 1.6 }]),                                  // écrit à l'envers
      ecrit('foot0002', 2, 1, 'Football', [{ event: 'Lens - Nantes', mk: { type: 'p_goal', player: 'Odsonne Édouard' }, odds: 2.5 }]),                      // le score ne suffit pas
      ecrit('tennis01', 2, 1, 'Tennis', [{ event: 'Martin - Durand', mk: { type: 'winner', side: 'A' } }]) ] });
    await voir(page, '2 paris réglés automatiquement ✓', '#bk-toasts');
    await synchro(page, 3);
    const p = id => c.paris.get(id);
    assert.deepEqual([p('foot0001').status, p('foot0001').selections[0].pick, p('foot0001').selections[0].settle.score, p('foot0001').competition], ['won', 'Lens', 'Lens 2-1 Nantes', 'Ligue 1']);
    assert.deepEqual([p('foot0002').status, p('foot0002').selections[0].review.reason], ['pending', 'joueur']);
    const t = p('tennis01').selections[0];
    assert.deepEqual([p('tennis01').status, p('tennis01').autoSettled, t.settle.score, t.mu, t.ev.id.slice(0, 7), t.ev.odds, t.event, p('tennis01').competition], ['won', true, '6-4 7-6', null, 'mt:atp:', null, 'Lucas Martin - Victor Durand', 'Paris Indoor']);
    // Un pari tapé maintenant, sur un match du soir.
    await saisir(page, 'Football', 'PSG - OM', { camp: 'A', cote: '1,55', dit: /Se règle tout seul quand le site a trouvé le match/ });
    await voir(page, 'Match trouvé : ce pari se règlera tout seul ✓', '#bk-toasts');
    await synchro(page, 4);
    await onglet(page, 'hist');
    assert.match(nu(await page.locator('#v-hist .brow', { hasText: 'Paris SG' }).first().innerText()), /réglé automatiquement au score final/);
    await large(page, 'en cours');
    await sousHist(page, 'fini');
    await page.locator('#v-hist [data-act=fiche][data-id=foot0001]').first().click();
    await voir(page, 'Réglé tout seul : Lens 2-1 Nantes', '#bk-modal');
    await large(page, 'fiche');
    await page.click('#bk-modal [data-act=mclose]');
    await page.locator('#v-hist [data-act=fiche][data-id=tennis01]').first().click();
    await voir(page, 'Réglé tout seul : Lucas Martin gagne 6-4 7-6', '#bk-modal');
    assert.equal(await page.locator('#bk-modal .mx').count(), 0, 'pas de relevés MatchUp');
    assert.deepEqual(monde.data.map(d => d.fichier), [], 'aucun fichier de MatchUp');
  });

  scenario('match retrouvé : un compte gratuit — ses paris de tennis trouvent leur match et se règlent tout seuls, abandon compris ; l\'analyse reste chez Premium', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats(), gagne = (event, side) => ({ event, mk: { type: 'winner', side: side || 'A' }, odds: 1.8 });
    monde.cartes = (f, l) => R[f] || l;
    monde.compte({ email: 'gratuit@exemple.fr' });
    // Ses paris sont sur son appareil : cinq d'avant-hier, écrits à la main.
    await page.addInitScript(b => { if (!localStorage.getItem('bk_device_v2')) localStorage.setItem('bk_device_v2', JSON.stringify(b)); }, { v: 2, savedAt: jour(2) + 'T11:00:00.000Z', settings: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 }, bets: [
      ecrit('gratis01', 2, 1, 'Tennis', [gagne('Martin - Durand')]),
      ecrit('gratis02', 2, 1, 'Tennis', [gagne('Bruno - Keller')]),
      ecrit('gratis03', 2, 1, 'Tennis', [gagne('Berg - Faure')], { bookmaker: 'Pinnacle' }),
      ecrit('gratis04', 2, 1, 'Tennis', [{ event: 'Rossi - Larsson', mk: null, market: 'Premier break', pick: 'Rossi' }]),
      ecrit('gratis05', 2, 1, 'Football', [{ event: 'Lens - Nantes', mk: { type: 'res', side: 'A' } }]) ] });
    await ouvrir(page);
    const paris = () => page.evaluate(() => BK.Store.state.bets.map(b => [b.id, b.status, b.autoSettled, b.selections[0].settle ? b.selections[0].settle.score : b.selections[0].review ? b.selections[0].review.reason : '']).sort());
    assert.deepEqual((await paris()).map(x => x[1]), Array(5).fill('pending'), 'sans compte : rien ne se règle seul');
    assert.equal(monde.tennis.length, 0, 'sans compte : rien n\'est lu');
    await seConnecter(page, 'gratuit@exemple.fr', 'secret12');
    await voir(page, '3 paris réglés automatiquement ✓', '#bk-toasts');
    await voir(page, '1 pari à vérifier', '#bk-toasts');
    assert.deepEqual(await paris(), [['gratis01', 'won', true, '6-4 7-6'], ['gratis02', 'lost', true, '2-6 3-6'], ['gratis03', 'won', true, '6-3 4-1 ab.'], ['gratis04', 'pending', false, 'market'], ['gratis05', 'pending', false, '']]);
    await onglet(page, 'hist');
    await voir(page, 'Paolo Rossi gagne 3-6 6-3 6-4. Marché libre : règle-le toi-même.', '#v-hist');
    await sousHist(page, 'fini');
    await large(page, 'terminés');
    await page.locator('#v-hist [data-act=fiche][data-id=gratis03]').first().click();
    await voir(page, 'Abandon de Faure à 6-3 4-1 : un set était terminé, chez Pinnacle le pari compte.', '#bk-modal');
    await capture(page, 'gratuit-1-fiche', '#bk-modal .bk-mbox', true);
    await large(page, 'fiche');
    await page.click('#bk-modal [data-act=mclose]');
    // Un pari de plus, tapé après coup : la saisie le promet, il est réglé dans la foulée.
    await onglet(page, 'add');
    await saisir(page, 'Tennis', 'Shah - Vogt', { camp: 'A', jour: jour(4), dit: /^✓ Se règle tout seul quand le site a trouvé le match\. Sinon, tu tapes le résultat/ });
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
    await onglet(page, 'dash');
    await capture(page, 'gratuit-2-accueil', '#v-dash');
    // Lu : les scores, pour les seuls jours utiles. Ni programme, ni analyse, ni fiche de joueur.
    assert.ok(monde.tennis.length <= 3 && monde.tennis.every(t => t.uid && t.jours.length <= 5), JSON.stringify(monde.tennis.map(t => t.jours)));
    assert.deepEqual([monde.data.length, monde.paires.length, monde.lecturesProgramme], [0, 0, 0]);
  });

  scenario('match retrouvé : les paris de tennis plus précis — un set, ses jeux, son score, les jeux d\'un joueur — se notent d\'un menu et se règlent tout seuls', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats(), SEUL = /^✓ Se règle tout seul quand le site a trouvé le match/;
    monde.cartes = (f, l) => R[f] || l;
    monde.compte({ email: 'precis@exemple.fr' });
    await ouvrir(page);
    await page.evaluate(() => BK.Store.saveSettings({ initialBankroll: 1000, unitValue: 10, initialized: true }));
    await seConnecter(page, 'precis@exemple.fr', 'secret12');
    await onglet(page, 'add');
    // Paolo Rossi bat Emil Larsson 3-6 6-3 6-4.
    const P = [['set_ou', [['set', '1'], ['ou', 'over'], ['line', '8,5']], 'won'], ['setn', [['set', '2'], ['side', 'B']], 'lost'], ['set_exact', [['set', '2'], ['side', 'A'], ['jscore', '6-3']], 'won'], ['games_player', [['side', 'A'], ['ou', 'over'], ['line', '15,5']], 'lost'],
      ['set1_match', [['mf1', 'B'], ['mf2', 'A']], 'won'], ['both_set', [['yes', '1']], 'won'], ['sets_exact', [['n', '2']], 'lost']];
    let n = 0;
    for (const [marche, champs] of P) {
      await saisir(page, 'Tennis', 'Rossi - Larsson', { marche, champs, jour: jour(1), dit: SEUL, avant: async () => {
        if (n++ > 1) return;
        await capture(page, 'precis-' + n + '-formulaire', F);
        await large(page, 'formulaire ' + marche);
      } });
    }
    await attendre(page, () => BK.Store.state.bets.length === 7 && BK.Store.state.bets.every(b => b.status !== 'pending'), null, 'les sept paris réglés');
    const lus = await page.evaluate(() => BK.Store.state.bets.map(b => [b.selections[0].mk.type, b.status, b.autoSettled, b.selections[0].settle.score]));
    assert.deepEqual(lus.sort(), P.map(([t, , v]) => [t, v, true, '3-6 6-3 6-4']).sort());
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await voir(page, 'Nombre de jeux du 1er set', '#v-hist');
    await large(page, 'terminés');
    await capture(page, 'precis-3-termines', '#v-hist');
    // Modifier un de ces paris rouvre les mêmes choix.
    const id = await page.evaluate(() => BK.Store.state.bets.find(b => b.selections[0].mk.type === 'set_exact').id);
    await page.locator('#v-hist [data-act=fiche][data-id="' + id + '"]').first().click();
    await capture(page, 'precis-4-fiche', '#bk-modal .bk-mbox', true);
    await large(page, 'fiche');
    await page.click('#bk-modal [data-act=mclose]');
    // Dit en une phrase : « en 3 sets » n'est pas au menu, mais se règle tout seul, et « Modifier » le garde.
    await onglet(page, 'add');
    await page.fill('#v-add .xp textarea', 'hier Rossi bat Larsson en 3 sets, 10 € à 3,20');
    await page.locator('#v-add .xp-t').filter({ hasText: 'en 3 sets' }).waitFor();
    await capture(page, 'precis-5-trois-sets', '#v-add .xp');
    await page.click('#v-add .xp-t .xp-f [data-xp=ok]');
    await attendre(page, () => BK.Store.state.bets.length === 8 && BK.Store.state.bets.every(b => b.status !== 'pending'), null, 'le pari en 3 sets réglé');
    const sets = () => page.evaluate(() => { const b = BK.Store.state.bets.find(x => x.selections[0].mk.type === 'win_sets'); return b && [b.id, b.status, b.totalOdds, b.selections[0].mk.side, b.selections[0].mk.n, b.selections[0].settle.score]; });
    const [idSets, ...lu] = await sets();
    assert.deepEqual(lu, ['won', 3.2, 'A', 3, '3-6 6-3 6-4']);
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await voir(page, 'Paolo Rossi gagne en 3 sets', '#v-hist');
    await page.locator('#v-hist [data-act=edit][data-id="' + idSets + '"]').first().evaluate(b => b.click());
    assert.deepEqual([await page.inputValue('#bk-modal [data-f=type]'), await page.inputValue('#bk-modal [data-f=n]')], ['win_sets', '3']);
    await large(page, 'modifier en 3 sets');
    await capture(page, 'precis-6-modifier', '#bk-modal .bk-mbox', true);
    assert.deepEqual([monde.data.length, monde.paires.length, monde.lecturesProgramme], [0, 0, 0], 'rien de l\'analyse MatchUp');
  });

  scenario('match retrouvé : les aces, les doubles fautes, les breaks — d\'un menu ou écrits à la main dans « Autre marché » — se règlent tout seuls quand leur nombre arrive', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats(), SEUL = /^✓ Se règle tout seul quand le site a trouvé le match/, M = 'Martin - Durand', L = 'Rossi - Larsson';
    monde.cartes = (f, l) => R[f] || l;
    monde.compte({ email: 'aces@exemple.fr' });
    await ouvrir(page);
    await page.evaluate(() => BK.Store.saveSettings({ initialBankroll: 1000, unitValue: 10, initialized: true }));
    await seConnecter(page, 'aces@exemple.fr', 'secret12');
    await onglet(page, 'add');
    let n = 0;
    const note = (event, marche, champs, dit) => saisir(page, 'Tennis', event, { marche, champs, jour: jour(1), dit, avant: async () => {
      n++;
      if (n > 1 && n !== 5) return;
      await capture(page, 'aces-' + n + '-formulaire', F);
      await large(page, 'formulaire ' + marche);
    } });
    // Martin bat Durand 6-4 7-6 : 9 aces à 4, 2 doubles fautes à 3, 1 break à 0. Rossi - Larsson : pas encore relevés.
    await note(M, 'serv_player', [['quoi', 'aces'], ['side', 'A'], ['ou', 'over'], ['line', '8,5']], SEUL);
    await note(M, 'serv_ou', [['quoi', 'df'], ['ou', 'under'], ['line', '4,5']], SEUL);
    await note(M, 'serv_hcp', [['quoi', 'breaks'], ['side', 'B'], ['line', '+1,5']], SEUL);
    await note(L, 'serv_most', [['quoi', 'aces'], ['side', 'A']], SEUL);
    await note(M, 'other', [['market', 'Aces de Durand : plus de 5,5']], /^Compris : Aces d'un joueur · .*Durand : plus de 5,5 aces ✓ Se règle tout seul/);
    await note(M, 'other', [['market', 'Premier break : Martin']], /^Marché libre : tu le régleras d'un geste/);
    const paris = () => page.evaluate(() => BK.Store.state.bets.map(b => { const s = b.selections[0]; return [s.mk ? s.mk.type : 'other', b.status, b.autoSettled, s.settle && s.settle.serv ? s.settle.serv.join('-') : s.review ? s.review.reason : '']; }).sort());
    await attendre(page, () => { const l = BK.Store.state.bets; return l.length === 6 && l.filter(b => b.status !== 'pending').length === 4 && l.some(b => b.selections[0].review); }, null, 'quatre paris réglés, le marché libre à vérifier');
    assert.deepEqual(await paris(), [['other', 'pending', false, 'market'], ['serv_hcp', 'won', true, '1-0'], ['serv_most', 'pending', false, ''], ['serv_ou', 'lost', true, '2-3'], ['serv_player', 'lost', true, '9-4'], ['serv_player', 'won', true, '9-4']]);
    await onglet(page, 'hist');
    await voir(page, 'En attente des aces (relevés quelques heures après le match)', '#v-hist');
    // Un marché libre porte le nom qu'on lui a donné, le match n'est dit qu'une fois.
    const libre = page.locator('#v-hist .brow', { hasText: 'Premier break' });
    assert.deepEqual([nu(await libre.locator('.brow-o').innerText()), nu(await libre.locator('.brow-s').first().innerText())], ['Premier break : Martin', 'Lucas Martin - Victor Durand · Paris Indoor']);
    await large(page, 'en cours');
    await capture(page, 'aces-7-encours', '#v-hist');
    await sousHist(page, 'fini');
    await voir(page, 'Durand : plus de 5,5 aces', '#v-hist');
    await large(page, 'terminés');
    await capture(page, 'aces-8-termines', '#v-hist');
    const id = await page.evaluate(() => BK.Store.state.bets.find(b => b.selections[0].mk && b.selections[0].mk.type === 'serv_player' && b.status === 'won').id);
    await page.locator('#v-hist [data-act=fiche][data-id="' + id + '"]').first().click();
    await voir(page, 'Lucas Martin gagne 6-4 7-6. Aces : Martin 9, Durand 4', '#bk-modal');
    await capture(page, 'aces-9-fiche', '#bk-modal .bk-mbox', true);
    await large(page, 'fiche');
    await page.click('#bk-modal [data-act=mclose]');
    // Quelques heures plus tard, ceux de Rossi - Larsson sont relevés.
    R.recentHistory_v2['Paolo Rossi'].find(x => x[1] === 'Emil Larsson')[7] = [11, 3, 1, 1, 3, 2];
    await page.evaluate(async () => { await BK.Finaux.lire(BK.Finaux.jours(BK.U.addDays(BK.U.today(), -2), BK.U.today()), true); await BK.App.autoSettle(true); });
    await attendre(page, () => BK.Store.state.bets.find(b => b.selections[0].mk && b.selections[0].mk.type === 'serv_most').status === 'won', null, 'le dernier est réglé');
    assert.deepEqual([monde.data.length, monde.paires.length, monde.lecturesProgramme], [0, 0, 0], 'rien de l\'analyse MatchUp');
  });

  scenario('match retrouvé : un serveur qui ne donne pas les aces — rien n\'est promis, le pari se règle d\'un geste une fois le match fini', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats();
    monde.aces = false;
    monde.cartes = (f, l) => R[f] || l;
    monde.compte({ email: 'sansaces@exemple.fr' });
    await ouvrir(page);
    await page.evaluate(() => BK.Store.saveSettings({ initialBankroll: 1000, unitValue: 10, initialized: true }));
    await seConnecter(page, 'sansaces@exemple.fr', 'secret12');
    await onglet(page, 'add');
    await saisir(page, 'Tennis', 'Rossi - Larsson', { marche: 'serv_ou', champs: [['quoi', 'aces'], ['ou', 'over'], ['line', '9,5']], jour: jour(1), dit: /Tu le règles d'un geste \(Gagné \/ Perdu\) après le match$/ });
    await onglet(page, 'hist');
    await voir(page, 'Les aces de ce match n\'ont pas été relevés', '#v-hist');
    await large(page, 'à vérifier');
    await capture(page, 'aces-10-sans', '#v-hist');
    await page.locator('#v-hist [data-act=settle][data-st=won]').first().click();
    await attendre(page, () => BK.Store.state.bets[0].status === 'won', null, 'réglé d\'un geste');
  });

  scenario('compte gratuit : créé depuis un pari, sans abonnement — le ticket en cours reste, les paris se règlent tout seuls', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats(), cree = async (mail, mdp) => {
      await page.locator('#bk-modal form[data-form=compte]').waitFor();
      await page.fill('#bk-modal form[data-form=compte] [name=email]', mail);
      await page.fill('#bk-modal form[data-form=compte] [name=password]', mdp);
      await page.click('#bk-modal form[data-form=compte] button[type=submit]');
    };
    monde.cartes = (f, l) => R[f] || l;
    monde.compte({ email: 'pris@exemple.fr', password: 'autrechose' });
    await ouvrir(page);
    // Un pari de handball seul : le serveur ne le suit pas, rien à promettre. Le football, si.
    await onglet(page, 'add');
    await saisir(page, 'Handball', 'Nantes - Chambéry', { camp: 'A', jour: jour(1), dit: /tous tes paris sur ce match sont réglés$/ });
    await onglet(page, 'dash');
    assert.equal(await page.locator('#v-dash .avec-cpt').count(), 0);
    await onglet(page, 'add');
    await saisir(page, 'Football', 'PSG - OM', { camp: 'A', jour: jour(1), dit: /· tout seul avec un compte gratuit$/ });
    await onglet(page, 'dash');
    assert.equal(await page.locator('#v-dash .avec-cpt').count(), 1);
    await onglet(page, 'add');
    await saisir(page, 'Tennis', 'Martin - Durand', { camp: 'A', jour: jour(1), dit: /· tout seul avec un compte gratuit$/ });
    assert.equal(monde.tennis.length, 0);
    await onglet(page, 'dash');
    assert.equal(nu(await page.locator('#v-dash .avec-cpt').innerText()), 'Tu n\'es pas connecté : rien ne se règle tout seul. Connecte-toi ou crée un compte gratuit');
    await capture(page, 'compte-1-accueil', '#v-dash');
    await large(page, 'accueil');
    // Dans l'historique aussi, là où on regarde ce qui attend ; et chacun des deux boutons ouvre sa fenêtre.
    await onglet(page, 'hist');
    const la = page.locator('#v-hist .avec-cpt');
    assert.equal(nu(await la.innerText()), 'Tu n\'es pas connecté : rien ne se règle tout seul. Connecte-toi ou crée un compte gratuit');
    await capture(page, 'compte-1-historique', '#v-hist');
    await large(page, 'historique');
    for (const [b, titre] of [['login', 'Connexion'], ['compte', 'Ton compte gratuit']]) {
      await la.locator('[data-act=' + b + ']').click();
      await voir(page, titre, '#bk-modal');
      await page.keyboard.press('Escape');
      await page.locator('#bk-modal').waitFor({ state: 'hidden' });
    }
    // Depuis le ticket, à moitié rempli.
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', 'Tennis');
    await page.fill(F + ' [data-f=event]', 'Bruno - Keller');
    await page.selectOption(F + ' [data-f=side]', 'A');
    await page.fill(F + ' input[name=stake]', '25');
    await page.click(F + ' .leg-auto [data-act=compte]');
    await voir(page, 'Sans carte bancaire', '#bk-modal');
    await voir(page, 'Tes paris se règlent tout seuls après le match : tennis, football, basket, rugby, NHL, football US, baseball et MMA. Ils restent sur cet appareil.', '#bk-modal');
    await capture(page, 'compte-2-fenetre', '#bk-modal .bk-mbox', true);
    await large(page, 'fenêtre');
    // Adresse déjà prise, avec un autre mot de passe : dit sur place, rien n'est perdu.
    await cree('pris@exemple.fr', 'mauvais12');
    await voir(page, 'Un compte existe déjà avec cet e-mail', '#bk-modal');
    await cree('nouveau@exemple.fr', 'secret12');
    await voir(page, 'Ton compte est prêt ✓ Tes paris de tennis se règlent tout seuls.', '#bk-toasts');
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
    assert.equal(await page.locator('#bk-modal').isVisible(), false);
    assert.deepEqual([await page.inputValue(F + ' [data-f=event]'), await page.inputValue(F + ' input[name=stake]')], ['Bruno - Keller', '25'], 'le ticket commencé est toujours là');
    await page.fill(F + ' [data-f=odds]', '1,90');
    assert.match(nu(await page.locator(F + ' .leg-auto').first().innerText()), /^✓ Se règle tout seul quand le site a trouvé le match/);
    await onglet(page, 'dash');
    assert.equal(await page.locator('#v-dash .avec-cpt').count(), 0, 'le compte est là : plus rien à proposer');
    // Aucun paiement, aucune donnée de MatchUp Premium ; les Réglages disent ce que ce compte fait déjà.
    assert.deepEqual([monde.checkouts.length, monde.data.length, monde.lecturesProgramme], [0, 0, 0]);
    await page.click('#bk-acct');
    await voir(page, 'Compte sans abonnement.', '#bk-modal');
    await voir(page, 'Tes paris de tennis se règlent tout seuls, au score final. Avec l\'abonnement :', '#bk-modal');
    await large(page, 'compte');
  });

  scenario('match retrouvé : sans compte, aucun match n\'est cherché ni promis', async ({ page, monde }) => {
    await ouvrir(page);
    await onglet(page, 'add');
    await saisir(page, 'Football', 'PSG - OM', { camp: 'A', jour: sim.jourParis(-2), dit: /^✓ Se règle d'un geste : tu tapes le résultat .* · tout seul avec un compte gratuit$/ });
    await onglet(page, 'hist');
    assert.match(nu(await page.locator('#v-hist .brow', { hasText: 'PSG' }).first().innerText()), /se règle avec le score/);
    // Le tennis non plus : dit avant d'enregistrer, avec ce qu'un compte changerait.
    await onglet(page, 'add');
    await saisir(page, 'Tennis', 'Martin - Durand', { camp: 'A', dit: /^✓ Se règle d'un geste : tu tapes le résultat .* · tout seul avec un compte gratuit$/ });
    await page.waitForTimeout(900);
    assert.deepEqual([monde.data.length, monde.lecturesProgramme, monde.tennis.length, await page.evaluate(() => BK.Store.state.bets.some(b => b.selections[0].ev))], [0, 0, 0, false]);
  });
};
