/* ══════════════════════════════════════════════════════════════════════════
   Essais du match d'un joueur (js/joueurs.js) dans un vrai navigateur : « Joel
   Embiid : plus de 24,5 points », noté le soir sans son match. Au matin, le
   pari est réglé tout seul ; au moindre doute, on demande quel match, en un
   toucher ; et sous chaque pari en attente, on lit ce qui va se passer.

     node tests/navigateur.js « match d'un joueur »   (lancés par tests/navigateur.js)

   La saison de NBA est celle, inventée, de tests/simulation.js : l'horloge du
   navigateur et celle du faux serveur sont réglées sur la même heure.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, capture, deborde }) => {
  const nu = s => s.replace(/\s+/g, ' ').trim(), { le, aLHeure, nuitsNBA } = sim.saison, F = '#v-add [data-pane=manual] form';
  const TAILLES = [[320, 640], [390, 800], [768, 1024], [1280, 900]];
  const large = async (page, quoi) => { for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], quoi + ' à ' + w); await page.setViewportSize(MOBILE ? { width: 390, height: 844 } : { width: 1280, height: 900 }); };
  const synchro = (page, n) => attendre(page, k => (k == null || BK.Store.state.bets.length === k) && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, n, 'compte à jour');
  const carte = (page, id) => page.locator('#v-hist .brow', { has: page.locator('[data-id=' + id + ']') }).first();
  const sous = async (page, id) => nu(await carte(page, id).locator('.pline').innerText());

  /** Un pari en attente, tel que le compte le garde. note : « 29/12 23:10 » ; s : la ligne ; o : le reste. */
  const garde = (id, note, s, o) => {
    const t = new Date(le(note)).toISOString(), j = new Date(le(note) + 36e5).toISOString().slice(0, 10);
    return Object.assign({ v: 2, id, createdAt: t, updatedAt: t, betDate: j, eventDate: j, sport: 'Basketball', competition: '', bookmaker: 'Winamax', betType: 'simple',
      selections: [Object.assign({ sport: 'Basketball', event: '', market: '', pick: '', odds: 2, mk: null, result: 'pending', mu: null, ev: null, settle: null, review: null }, s)], totalOdds: 2, stake: 10, status: 'pending', autoSettled: false, manualLock: false, source: 'manual' }, o);
  };
  const points = (player, line) => ({ mk: { type: 'p_pts', player, ou: 'over', line }, market: 'Points', pick: player + ' : plus de ' + String(line).replace('.', ',') + ' points' });
  /** Le monde de cette saison, le navigateur et le serveur à la même heure. Rend de quoi l'avancer. */
  function saison(page, monde, heure) {
    const x = { t: le(heure) };
    monde.plus = () => ({ detail: true, joueurs: true, sans: {}, heure: x.t });
    monde.monde = () => aLHeure(nuitsNBA(), x.t);
    monde.programme = () => [];
    return { regler: () => page.clock.setFixedTime(x.t), a: h => { x.t = le(h); return page.clock.setFixedTime(x.t); } };
  }
  const compte = paris => ({ email: 'abonne@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true }, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 }, paris });

  scenario('match d\'un joueur : deux paris NBA notés le soir sans leur match — au matin, le site les trouve et les règle, sans qu\'on touche à rien', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const h = saison(page, monde, '30/12 09:55');
    await h.regler();
    // Comme une version d'avant les a gardés : en toutes lettres, l'un par « Autre pari sur un joueur », l'autre en texte libre.
    const c = monde.compte(compte([garde('embiid24', '29/12 23:10', { mk: { type: 'p_other', player: 'Joel Embiid', texte: 'plus de 24,5 points' }, odds: 2.32 }, { stake: 37.5, totalOdds: 2.32 }),
      garde('embiid29', '29/12 23:12', { market: 'Points d\'un joueur', pick: 'Joel Embiid : plus de 29,5 points', odds: 4.6 }, { stake: 25, totalOdds: 4.6 })]));
    await ouvrir(page);
    await seConnecter(page, 'abonne@exemple.fr', 'secret12');
    await voir(page, '2 paris réglés automatiquement ✓', '#bk-toasts');
    await synchro(page, 2);
    assert.deepEqual([...c.paris.values()].map(p => [p.status, p.autoSettled, p.eventDate, p.selections[0].event, p.selections[0].settle.score]),
      Array(2).fill(['lost', true, '2026-12-30', 'Sacramento Kings - Philadelphia 76ers', 'Joel Embiid : 18 points']));
    await capture(page, 'joueurs-1-regles', null);
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    const l = (await page.locator('#v-hist .brow').allInnerTexts()).map(nu);
    assert.equal(l.length, 2);
    l.forEach(t => { assert.match(t, /Joel Embiid : plus de 2[49],5 points Auto/); assert.match(t, /Sacramento Kings - Philadelphia 76ers · NBA/); assert.match(t, /Perdu/); });
    await capture(page, 'joueurs-2-finis', '#v-hist');
    await large(page, 'réglés');
    // La fiche dit pourquoi.
    await carte(page, 'embiid24').locator('[data-act=fiche]').first().click();
    await voir(page, 'Joel Embiid : 18 points', '#bk-modal');
    await capture(page, 'joueurs-2-fiche', '#bk-modal .bk-mbox', true);
    await page.keyboard.press('Escape');
    // Rouvert : plus rien à chercher.
    const lectures = monde.lecturesScores.length, envois = monde.ops('save').length;
    await page.reload();
    await synchro(page, 2);
    await page.waitForTimeout(1200);
    assert.deepEqual([monde.lecturesScores.length, monde.ops('save').length], [lectures, envois]);
  });

  scenario('match d\'un joueur : noté en une phrase le soir — le site dit qu\'il trouve le match, le trouve à l\'instant, puis règle dans la nuit', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const h = saison(page, monde, '29/12 23:10');
    await h.regler();
    const c = monde.compte(compte([]));
    await ouvrir(page);
    await seConnecter(page, 'abonne@exemple.fr', 'secret12');
    await synchro(page, 0);
    await onglet(page, 'add');
    // En trois mots, le match dit par ses surnoms : le même pari, sur son match.
    await page.fill('#v-add [data-xp-z=t]', 'Sixers - Kings : Embiid 25+ 37,50€ à 2,32');
    await voir(page, 'Joel Embiid : plus de 24,5 points', '#v-add .xp-m');
    // Le programme arrive un instant plus tard : la phrase se relit toute seule.
    await voir(page, 'Relié au programme', '#v-add .xp-m');
    assert.match(nu(await page.locator('#v-add .xp-m').first().innerText()), /Sacramento Kings – Philadelphia 76ers · NBA · demain 04:00 Relié au programme/);
    await capture(page, 'joueurs-3-court', '#v-add');
    await page.fill('#v-add [data-xp-z=t]', 'Embiid plus de 24,5 points 37,50€ à 2,32');
    await voir(page, 'Le site trouve son match et règle le pari tout seul', '#v-add .xp-m');
    await capture(page, 'joueurs-3-phrase', '#v-add');
    await large(page, 'phrase');
    await page.click('#v-add [data-xp=ok]');
    await voir(page, 'Match trouvé : ce pari se règlera tout seul ✓', '#bk-toasts');
    await synchro(page, 1);
    // À la main : pareil, et la case « match » reste facultative.
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', 'Basketball');
    await page.click(F + ' [data-act=leg-sur][data-v=joueur]');
    await page.fill(F + ' [data-f=player]', 'Tyrese Maxey');
    await page.fill(F + ' [data-f=line]', '26,5');
    assert.match(nu(await page.locator(F + ' .leg-auto').first().innerText()), /^✓ Le site trouve le match de Tyrese Maxey et règle le pari tout seul/);
    await page.fill(F + ' [data-f=odds]', '1,85');
    await page.fill(F + ' input[name=stake]', '10');
    await page.click(F + ' button[type=submit]');
    await voir(page, 'Pari enregistré ✓', '#bk-toasts');
    await attendre(page, () => BK.Store.state.bets.length === 2 && BK.Store.state.bets.every(b => b.selections[0].ev), null, 'les deux reliés');
    await onglet(page, 'hist');
    const l = (await page.locator('#v-hist .brow').allInnerTexts()).map(nu);
    assert.equal(l.length, 2);
    l.forEach(t => { assert.match(t, /Sacramento Kings - Philadelphia 76ers · NBA/); assert.match(t, /Demain 04:00 — réglé automatiquement après le match/i); });
    await capture(page, 'joueurs-4-attend', '#v-hist');
    // La page restée ouverte jusqu'au matin : elle regarde à nouveau quand on y revient.
    await h.a('30/12 09:55');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await voir(page, '2 paris réglés automatiquement ✓', '#bk-toasts');
    await synchro(page, 2);
    assert.deepEqual([...c.paris.values()].map(p => [p.status, p.selections[0].settle.score]).sort(), [['lost', 'Joel Embiid : 18 points'], ['won', 'Tyrese Maxey : 27 points']]);
  });

  scenario('match d\'un joueur : au moindre doute, « Quel match ? » en boutons — un toucher suffit ; sous chaque pari, ce qui va se passer', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const h = saison(page, monde, '30/12 09:55');
    await h.regler();
    const c = monde.compte(compte([garde('pari-williams', '29/12 23:01', points('Williams', 10.5)), garde('pari-embid', '29/12 23:02', points('Joel Embid', 17.5)), garde('pari-ce-matin', '30/12 09:50', points('Joel Embiid', 24.5)), garde('pari-george', '29/12 23:03', points('Paul George', 10.5)),
      garde('pari-jokic', '29/12 23:04', points('Nikola Jokic', 24.5)), garde('pari-demain', '29/12 23:05', points('Nikola Jokic', 24.5), { eventDate: '2027-01-02' }),
      garde('pari-libre', '29/12 23:06', { market: 'Autre', pick: 'Le plus beau dunk de la soirée' }), garde('pari-total', '29/12 23:07', { mk: { type: 'total', ou: 'over', line: 220.5 }, market: 'Total de points', pick: 'Plus de 220,5' })]));
    await ouvrir(page);
    await seConnecter(page, 'abonne@exemple.fr', 'secret12');
    await synchro(page, 8);
    await onglet(page, 'hist');
    await sousHist(page, 'cours');
    await voir(page, 'Quel match pour Williams ?', '#v-hist');
    const nuit = 'Sacramento Kings – Philadelphia 76ers · aujourd\'hui 04:00', bulls = 'Chicago Bulls – Oklahoma City Thunder · aujourd\'hui 02:00', demain = 'Phoenix Suns – Philadelphia 76ers · demain 03:00';
    assert.deepEqual(await Promise.all(['williams', 'embid', 'ce-matin', 'george', 'jokic', 'demain', 'libre', 'total'].map(i => sous(page, 'pari-' + i))), [
      'Quel match pour Williams ? Patrick Williams : ' + bulls + ' Jalen Williams : ' + bulls + ' Jaylin Williams : ' + bulls + ' Un autre',
      'On ne trouve pas Joel Embid. C\'est lui ? Joel Embiid : ' + nuit + ' Un autre',
      'Joel Embiid venait de jouer quand tu as noté ce pari. Quel match as-tu joué ? ' + nuit + ' ' + demain + ' Un autre',
      'Paul George n\'est pas dans la feuille de match de Sacramento Kings – Philadelphia 76ers. Quel match as-tu joué ? ' + nuit + ' ' + demain + ' Un autre',
      'Nikola Jokic n\'était dans aucun match du 29 déc. : on regarde aussi les jours suivants. Compléter',
      '2 janv. · on trouvera le match de Nikola Jokic tout seul',
      'Celui-ci ne se règle pas tout seul : touche Gagné ou Perdu à la fin',
      'Il manque le match : avec lui, le pari se règle tout seul Compléter']);
    await capture(page, 'joueurs-5-quel-match', '#v-hist');
    await large(page, 'quel match');
    // Les boutons se touchent au doigt.
    const petits = await page.$$eval('#v-hist .quel button', l => l.map(b => b.getBoundingClientRect()).filter(r => r.height < 32 || r.width < 40).length);
    assert.equal(petits, 0);
    // Un toucher : le pari prend le nom entier du joueur, son match, et se règle.
    await carte(page, 'pari-williams').locator('.quel button', { hasText: 'Patrick Williams' }).click();
    await voir(page, 'Match choisi : ton pari se règle tout seul ✓', '#bk-toasts');
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
    await synchro(page, 8);
    assert.deepEqual([c.paris.get('pari-williams').status, c.paris.get('pari-williams').selections[0].pick, c.paris.get('pari-williams').selections[0].settle.score], ['won', 'Patrick Williams : plus de 10,5 points', 'Patrick Williams : 12 points']);
    // La fiche du pari pose la même question.
    await carte(page, 'pari-ce-matin').locator('[data-act=fiche]').first().click();
    await voir(page, 'venait de jouer quand tu as noté ce pari', '#bk-modal');
    await capture(page, 'joueurs-6-fiche', '#bk-modal .bk-mbox', true);
    await page.locator('#bk-modal .quel button', { hasText: 'Phoenix Suns' }).click();
    await synchro(page, 8);
    assert.deepEqual([c.paris.get('pari-ce-matin').status, c.paris.get('pari-ce-matin').eventDate, c.paris.get('pari-ce-matin').selections[0].event], ['pending', '2026-12-31', 'Phoenix Suns - Philadelphia 76ers']);
    await voir(page, 'réglé automatiquement après le match', '#bk-modal');
    await page.keyboard.press('Escape');
    // « Un autre » : le pari s'ouvre, on écrit le match.
    await carte(page, 'pari-embid').getByText('Un autre').click();
    await page.fill('#bk-modal form [data-f=player]', 'Joel Embiid');
    await page.click('#bk-modal form button[type=submit]');
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
    await synchro(page, 8);
    assert.deepEqual([c.paris.get('pari-embid').status, c.paris.get('pari-embid').selections[0].settle.score], ['won', 'Joel Embiid : 18 points']);
  });

  scenario('match d\'un joueur : sans compte, le site le dit ; à la connexion, les paris suivent et se règlent', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const h = saison(page, monde, '29/12 23:10');
    await h.regler();
    monde.compte({ email: 'gratuit@exemple.fr' });
    await ouvrir(page);
    await page.evaluate(() => BK.Store.saveSettings({ initialBankroll: 1000, unitValue: 10, initialized: true }));
    await onglet(page, 'add');
    await page.fill('#v-add [data-xp-z=t]', 'Embiid plus de 24,5 points 37,50€ à 2,32');
    await voir(page, 'Joel Embiid : plus de 24,5 points', '#v-add .xp-m');
    await page.click('#v-add [data-xp=ok]');
    await attendre(page, () => BK.Store.state.bets.length === 1, null, 'pari noté');
    await onglet(page, 'dash');
    const mot = page.locator('#v-dash .avec-cpt');
    assert.match(nu(await mot.innerText()), /^Tu n'es pas connecté : rien ne se règle tout seul\. Connecte-toi ou crée un compte gratuit/);
    assert.equal(monde.lecturesScores.length, 0, 'sans compte, rien ne part');
    await capture(page, 'joueurs-7-sans-compte', '#v-dash .avec-cpt');
    await h.a('30/12 09:55');
    await page.reload();
    await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'démarrage du site');
    await seConnecter(page, 'gratuit@exemple.fr', 'secret12');
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
    assert.deepEqual(await page.evaluate(() => BK.Store.state.bets.map(b => [b.status, b.selections[0].settle.score])), [['lost', 'Joel Embiid : 18 points']]);
  });

  scenario('match d\'un joueur : introuvable après une semaine, le site le dit ; le nom corrigé, le pari se règle', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const h = saison(page, monde, '07/01 09:00');
    await h.regler();
    const c = monde.compte(compte([garde('pari-jokic', '29/12 23:04', points('Nikola Jokic', 17.5))]));
    await ouvrir(page);
    await seConnecter(page, 'abonne@exemple.fr', 'secret12');
    await voir(page, '1 pari à vérifier', '#bk-toasts');
    await synchro(page, 1);
    assert.equal(c.paris.get('pari-jokic').selections[0].review.reason, 'introuvable');
    await onglet(page, 'hist');
    await sousHist(page, 'cours');
    assert.equal(await sous(page, 'pari-jokic'), 'On n\'a pas trouvé le match de Nikola Jokic. Vérifie son nom, ou ajoute le match : le pari se règlera tout seul. Compléter');
    await capture(page, 'joueurs-8-introuvable', '#v-hist');
    await large(page, 'introuvable');
    await carte(page, 'pari-jokic').getByText('Compléter').click();
    await page.fill('#bk-modal form [data-f=player]', 'Joel Embiid');
    await page.click('#bk-modal form button[type=submit]');
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
    await synchro(page, 1);
    assert.deepEqual([c.paris.get('pari-jokic').status, c.paris.get('pari-jokic').selections[0].event, c.paris.get('pari-jokic').selections[0].settle.score], ['won', 'Sacramento Kings - Philadelphia 76ers', 'Joel Embiid : 18 points']);
  });
};
