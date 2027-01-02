/* ══════════════════════════════════════════════════════════════════════════
   Essais des résultats de tous les sports (js/resultats.js) dans un vrai
   navigateur : un pari de football, de basket ou de MMA se règle tout seul,
   chez un compte gratuit comme chez un abonné, buteurs, corners et mi-temps
   compris ; ce qui ne peut pas être tranché le dit, et pourquoi.

     node tests/navigateur.js « tout automatique »   (lancés par tests/navigateur.js)

   Les matchs viennent de tests/simulation.js : m.monde, rencontre().
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, capture, deborde }) => {
  const nu = s => s.replace(/\s+/g, ' ').trim(), jour = n => sim.jourParis(n), F = '#v-add [data-pane=manual] form', H = 3600e3;
  const TAILLES = [[320, 640], [390, 800], [768, 1024], [1280, 900]];
  const large = async (page, quoi) => { for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], quoi + ' à ' + w); await page.setViewportSize(MOBILE ? { width: 390, height: 844 } : { width: 1280, height: 900 }); };
  const synchro = (page, n) => attendre(page, k => (k == null || BK.Store.state.bets.length === k) && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, n, 'compte à jour');
  const lignes = async page => (await page.locator('#v-hist .brow').allInnerTexts()).map(nu);

  /** Ce qu'il faut pour dire qui a joué, marqué, et combien de corners. */
  const feuille = (buts, joueurs, stats) => ({ v: 1, complet: true, buts: buts.map(([m, c, j, p]) => ({ m, x: 0, c, j, t: 'but', p: p || null })), stats,
    joueurs: joueurs.map(([n, c, b, t, tc]) => ({ n, c, min: 90, tit: 1, b, p: 0, t, tc, k: 0 })) });
  const CLASSICO = { st: 'f', score: [2, 1], d: { m: [1, 0] }, fiche: feuille([[9, 'A', 'O. Dembele', 'Vitinha'], [50, 'B', 'M. Greenwood'], [71, 'A', 'B. Barcola']],
    [['Ousmane Dembele', 'A', 1, 4, 2], ['Bradley Barcola', 'A', 1, 3, 1], ['Mason Greenwood', 'B', 1, 2, 1], ['Vitinha', 'A', 0, 1, 0]], { corners: [8, 3], jaunes: [2, 1], rouges: [0, 0] }) };
  /** Les matchs du soir, avant (dans une heure) puis après. */
  const soiree = fini => {
    const m = (sport, id, comp, a, b, x) => sim.rencontre(sport, id, comp, a, b, fini ? -3 : 1, fini ? x : {});
    return [m('football', 1, 'Ligue 1', 'Paris Saint Germain', 'Marseille', CLASSICO), m('football', 2, 'Ligue 1', 'Lyon', 'Lille', { st: 'f', score: [0, 2], d: { m: [0, 0] } }),
      m('basketball', 3, 'NBA', 'San Antonio Spurs', 'Los Angeles Lakers', { st: 'f', score: [112, 104], d: { g: 1 }, fiche: { joueurs: [{ n: 'Victor Wembanyama', e: 1, min: 1, pts: 31, reb: 12, pd: 4, p3: 3 }] } }),
      m('rugby', 4, 'Top 14', 'Stade Toulousain', 'Castres Olympique', { st: 'f', score: [34, 17], d: { m: [17, 10] } }),
      m('mma', 5, 'UFC', 'Ciryl Gane', 'Tom Aspinall', { st: 'f', d: { g: 1 }, fiche: { fin: 'ko', round: 2, minute: '3:00' } }),
      m('football', 6, 'Eliteserien', 'Bodo/Glimt', 'Brann', { st: 'f', score: [3, 3] })];
  };
  /** Le temps passe : dans les paris, les matchs du soir ont commencé il y a quatre heures. */
  const plusTard = b => { b.selections.forEach(s => { if (s.ev) s.ev.start -= 4 * H; }); return b; };
  /** Un pari écrit à la main hier, sans son match, tel que le compte le garde. */
  const hier = (id, sport, l, o) => Object.assign({ v: 2, id, createdAt: jour(2) + 'T11:00:00.000Z', updatedAt: jour(2) + 'T11:00:00.000Z', betDate: jour(2), eventDate: jour(1), sport, competition: '', bookmaker: 'Winamax',
    betType: l.length > 1 ? 'combiné' : 'simple', selections: l.map(([event, mk]) => ({ sport, event, market: '', pick: '', odds: 1.8, mk, result: 'pending', mu: null, ev: null, settle: null, review: null })),
    totalOdds: +Math.pow(1.8, l.length).toFixed(2), stake: 10, status: 'pending', autoSettled: false, manualLock: false, source: 'manual' }, o);

  /** Le formulaire « à la main ». champs : [[champ, valeur]…] une fois le marché choisi ; joueur : son nom ; dit : ce que la ligne promet. */
  async function saisir(page, sport, event, o) {
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', sport);
    await page.fill(F + ' [data-f=event]', event);
    if (o.joueur) await page.click(F + ' [data-act=leg-sur][data-v=joueur]');
    if (o.marche) await page.selectOption(F + ' [data-f=type]', o.marche);
    if (o.joueur) await page.fill(F + ' [data-f=player]', o.joueur);
    for (const [k, v] of o.champs || []) {
      const c = page.locator(F + ' [data-f=' + k + ']').first();
      if (await c.evaluate(x => x.tagName) === 'SELECT') await c.selectOption(v); else await c.fill(v);
    }
    await page.fill(F + ' [data-f=odds]', o.cote || '1,80');
    await page.fill(F + ' input[name=stake]', '10');
    assert.match(nu(await page.locator(F + ' .leg-auto').first().innerText()), o.dit, 'ce que le formulaire promet');
    if (o.avant) await o.avant();
    await page.click(F + ' button[type=submit]');
    await voir(page, 'Pari enregistré ✓', '#bk-toasts');
  }
  const SEUL = /^✓ Se règle tout seul quand le site a trouvé le match/;

  scenario('tout automatique : un compte gratuit — foot, basket et MMA écrits à la main trouvent leur match, puis se règlent sans qu\'on y touche ; buteur, corners, KO', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    let fini = false;
    monde.monde = () => soiree(fini);
    monde.compte({ email: 'gratuit@exemple.fr' });
    await ouvrir(page);
    await page.evaluate(() => BK.Store.saveSettings({ initialBankroll: 1000, unitValue: 10, initialized: true }));
    await seConnecter(page, 'gratuit@exemple.fr', 'secret12');
    await attendre(page, () => BK.Resultats.suivis().length === 9, null, 'sports suivis');
    await onglet(page, 'add');
    await saisir(page, 'Football', 'PSG - OM', { champs: [['side', 'A']], dit: SEUL });
    await voir(page, 'Match trouvé : ce pari se règlera tout seul ✓', '#bk-toasts');
    await saisir(page, 'Football', 'OM - PSG', { marche: 'corners', champs: [['ou', 'over'], ['line', '9,5']], dit: SEUL });
    await saisir(page, 'Football', 'PSG - OM', { joueur: 'Dembélé', marche: 'p_goal', dit: SEUL });
    await saisir(page, 'Basketball', 'Lakers - Spurs', { joueur: 'Wembanyama', marche: 'p_pts', champs: [['line', '34,5']], dit: SEUL });
    await saisir(page, 'MMA', 'Gane - Aspinall', { marche: 'fight_end', champs: [['side', 'A'], ['fin', 'ko']], dit: SEUL });
    await attendre(page, () => BK.Store.state.bets.length === 5 && BK.Store.state.bets.every(b => b.selections[0].ev), null, 'les cinq matchs trouvés');
    await onglet(page, 'hist');
    let l = await lignes(page);
    assert.equal(l.length, 5);
    assert.equal(l.filter(x => /réglé automatiquement (?:au score final|après le match)/.test(x)).length, 5, l.join('\n'));
    assert.equal(l.filter(x => /Paris Saint Germain/.test(x)).length, 3, 'le vrai nom des équipes');
    await capture(page, 'auto-1-en-cours', '#v-hist');
    await large(page, 'en cours');
    // Les scores des sports de ses paris, et rien d'autre : ni le programme, ni MatchUp.
    const sports = [...new Set(monde.lecturesScores.flatMap(x => x.scores).map(k => k.split(':')[0]))].sort();
    assert.deepEqual([sports, monde.lecturesProgramme, monde.data.length, monde.tennis.length], [['basketball', 'football', 'mma'], 0, 0, 0]);
    // Après les matchs.
    fini = true;
    await page.evaluate(h => { const d = JSON.parse(localStorage.getItem('bk_device_v2')); d.bets.forEach(b => b.selections.forEach(s => { s.ev.start -= 4 * h; })); localStorage.setItem('bk_device_v2', JSON.stringify(d)); }, H);
    await page.reload({ waitUntil: 'load' });
    await voir(page, '5 paris réglés automatiquement ✓', '#bk-toasts');
    const vus = await page.evaluate(() => BK.Store.state.bets.map(b => [b.selections[0].mk.type, b.status, b.autoSettled, b.selections[0].settle.score]).sort());
    assert.deepEqual(vus, [['corners', 'won', true, 'Paris Saint Germain 2-1 Marseille, 11 corners'], ['fight_end', 'won', true, 'Ciryl Gane gagne par KO, round 2 (3:00)'], ['p_goal', 'won', true, 'Dembélé a marqué'],
      ['p_pts', 'lost', true, 'Wembanyama : 31 points'], ['res', 'won', true, 'Paris Saint Germain 2-1 Marseille']]);
    await capture(page, 'auto-2-accueil', '#v-dash');
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await large(page, 'terminés');
    await page.locator('#v-hist .brow', { hasText: 'corners' }).locator('[data-act=fiche]').first().click();
    await voir(page, 'Réglé tout seul : Paris Saint Germain 2-1 Marseille, 11 corners', '#bk-modal');
    await capture(page, 'auto-3-fiche', '#bk-modal .bk-mbox', true);
    await large(page, 'fiche');
    await page.click('#bk-modal [data-act=mclose]');
    await page.click('#bk-acct');
    await voir(page, 'Tes paris se règlent tout seuls après le match : tennis, football, basket, rugby, hockey, handball, volley, football US, baseball et MMA. Avec l\'abonnement :', '#bk-modal');
    assert.doesNotMatch(await page.locator('#bk-modal .perks').innerText(), /tout seuls/, 'ce qu\'il a déjà n\'est pas vendu comme un plus');
    await capture(page, 'auto-4-compte', '#bk-modal .bk-mbox', true);
    await large(page, 'compte');
  });

  scenario('tout automatique : les paris plus précis — 2e mi-temps, corners d\'une équipe, écart, dernier but, méthode et round — choisis dans un menu rangé, réglés sans qu\'on y touche', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    let fini = false;
    monde.monde = () => soiree(fini);
    monde.compte({ email: 'precis2@exemple.fr' });
    await ouvrir(page);
    await page.evaluate(() => BK.Store.saveSettings({ initialBankroll: 1000, unitValue: 10, initialized: true }));
    await seConnecter(page, 'precis2@exemple.fr', 'secret12');
    await attendre(page, () => BK.Resultats.suivis().length === 9, null, 'sports suivis');
    await onglet(page, 'add');
    // Paris Saint Germain 2-1 Marseille (1-0 à la pause, 8 corners à 3, dernier but parisien) ; Toulouse 34-17 Castres (17-10) ; Gane par KO au 2e round.
    const MAIN = /^Tu le règles d'un geste \(Gagné \/ Perdu\) après le match/, P = [
      ['Football', 'PSG - OM', 'per_res', [['side', 'X']], 'won', 'Paris Saint Germain 2-1 Marseille, 1-1 en 2e mi-temps'], ['Football', 'PSG - OM', 'per_total', [['ou', 'over'], ['line', '2,5']], 'lost', 'Paris Saint Germain 2-1 Marseille, 1-1 en 2e mi-temps'],
      ['Football', 'PSG - OM', 'stat_team', [['quoi', 'corners'], ['side', 'A'], ['ou', 'over'], ['line', '6,5']], 'won', 'Paris Saint Germain 2-1 Marseille, corners : 8-3'], ['Football', 'PSG - OM', 'last_team', [['side', 'A']], 'won', 'Paris Saint Germain 2-1 Marseille, dernier but pour Paris Saint Germain'],
      ['Football', 'PSG - OM', 'clean', [['side', 'A'], ['yes', '1']], 'lost', 'Paris Saint Germain 2-1 Marseille'], ['Football', 'PSG - OM', 'margin', [['side', 'A'], ['bornes', '1']], 'won', 'Paris Saint Germain 2-1 Marseille'],
      ['Rugby', 'Toulouse - Castres', 'margin', [['side', 'A'], ['bornes', '13+']], 'won', 'Stade Toulousain 34-17 Castres Olympique'], ['Rugby', 'Toulouse - Castres', 'win_half', [['side', 'B'], ['yes', '1']], 'lost', 'Stade Toulousain 34-17 Castres Olympique, 17-10 puis 17-7'],
      ['MMA', 'Gane - Aspinall', 'fight_how', [['fin', 'ko']], 'won', 'Ciryl Gane gagne par KO, round 2 (3:00)'], ['MMA', 'Gane - Aspinall', 'fight_win_round', [['side', 'A'], ['n', '1']], 'lost', 'Ciryl Gane gagne par KO, round 2 (3:00)']];
    let n = 0;
    for (const [sport, match, marche, champs] of P) await saisir(page, sport, match, { marche, champs, dit: SEUL, avant: async () => {
      if (n++) return;
      // Un long menu, rangé : chaque titre une seule fois, et rien de l'essentiel n'y manque.
      const g = await page.locator(F + ' [data-f=type] optgroup').evaluateAll(l => l.map(x => x.label));
      assert.ok(g.length > 3 && new Set(g).size === g.length, g.join(' / '));
      await capture(page, 'auto-7-precis', F);
      await large(page, 'formulaire');
    } });
    // « 2e mi-temps » est dans le nom du marché : rien à choisir de plus ; au basket, si.
    await page.selectOption(F + ' [data-f=sport]', 'Football');
    await page.selectOption(F + ' [data-f=type]', 'per_res');
    assert.equal(await page.locator(F + ' [data-f=per]').count(), 0);
    await page.selectOption(F + ' [data-f=sport]', 'Basketball');
    await page.selectOption(F + ' [data-f=type]', 'per_res');
    assert.deepEqual(await page.locator(F + ' [data-f=per] option').allInnerTexts(), ['2e mi-temps', '1er quart-temps', '2e quart-temps', '3e quart-temps', '4e quart-temps']);
    // Ce que le résultat ne dit pas encore : aucune promesse.
    await saisir(page, 'Football', 'PSG - OM', { marche: 'pen', champs: [['yes', '1']], dit: MAIN });
    await attendre(page, () => BK.Store.state.bets.length === 11 && BK.Store.state.bets.every(b => b.selections[0].ev), null, 'les onze matchs trouvés');
    fini = true;
    await page.evaluate(h => { const d = JSON.parse(localStorage.getItem('bk_device_v2')); d.bets.forEach(b => b.selections.forEach(s => { s.ev.start -= 4 * h; })); localStorage.setItem('bk_device_v2', JSON.stringify(d)); }, H);
    await page.reload({ waitUntil: 'load' });
    await voir(page, '10 paris réglés automatiquement ✓', '#bk-toasts');
    const lus = await page.evaluate(() => BK.Store.state.bets.map(b => [b.selections[0].mk.type, b.status, b.autoSettled, b.selections[0].settle ? b.selections[0].settle.score : '']));
    assert.deepEqual(lus.sort(), P.map(([, , t, , v, dit]) => [t, v, true, dit]).concat([['pen', 'pending', false, '']]).sort());
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await large(page, 'terminés');
    await capture(page, 'auto-8-precis-termines', '#v-hist');
  });

  scenario('tout automatique : un abonné sans les cotes — la liste du monde, la recherche, un ticket en deux touches ; mi-temps et combiné sur un même match réglés seuls', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    let fini = false;
    monde.programme = () => [];
    monde.monde = () => soiree(fini);
    const c = await abonneProgramme(page, monde, 'monde@exemple.fr');
    const L = '#v-add [data-z=tlist]', Q = '#v-add [data-z=tq]', TK = '#bk-slip';
    await page.click('#v-add [data-act=tday][data-day=all]');
    await voir(page, 'Touche ton choix, puis mets la cote de ton bookmaker dans le ticket.', L);
    let t = nu(await page.locator(L).innerText());
    assert.match(t, /Ligue 1.*Paris Saint Germain – Marseille/);
    assert.match(t, /Et 1 autre match dans le monde : écris le nom d'une équipe ou d'une compétition\./);
    assert.doesNotMatch(t, /Cotes moyennes|Brann/);
    assert.equal(await page.locator('#v-add [data-act=tsport]').count(), 5, 'Tous, football, basket, rugby, MMA');
    await capture(page, 'auto-5-liste', '#v-add .modes');
    await large(page, 'liste');
    // Une compétition qu'on ne montre pas d'office : trouvée par son nom.
    await page.fill(Q, 'glimt');
    await voir(page, 'Bodo/Glimt', L);
    assert.equal(await page.locator(L + ' .mrow').count(), 1);
    await page.fill(Q, 'paris');
    await voir(page, 'Paris Saint Germain', L);
    // Deux paris sur ce match : la mi-temps, puis les corners. Un seul ticket.
    const psg = '[data-act=tpick][data-id="as:football:1"][data-side=A]';
    await page.click('#v-add ' + psg);
    await page.click(TK + ' [data-act=add-meme]');
    const legs = page.locator(TK + ' .leg.ev');
    await attendre(page, () => document.querySelectorAll('#bk-slip .leg.ev').length === 2, null, 'deux lignes');
    assert.ok(await legs.first().locator('select[data-f=type] optgroup').count() > 2, 'les marchés rangés par groupes');
    await legs.nth(0).locator('[data-f=type]').selectOption('ht_ft');
    await legs.nth(0).locator('[data-f=mf1]').selectOption('A');
    await legs.nth(1).locator('[data-f=type]').selectOption('corners');
    await legs.nth(1).locator('[data-f=line]').fill('9,5');
    assert.deepEqual((await page.locator(TK + ' .leg.ev .leg-auto').allInnerTexts()).map(nu), ['✓ Réglé automatiquement après le match', '✓ Réglé automatiquement après le match']);
    await page.fill(TK + ' input[name=stake]', '20');
    // La cote de deux paris sur un même match n'est pas l'une fois l'autre : elle se lit sur le ticket.
    await legs.nth(0).locator('[data-f=odds]').fill('3');
    await legs.nth(1).locator('[data-f=odds]').fill('1,90');
    await page.click(TK + ' button[type=submit]');
    await voir(page, 'Deux paris sur un même match : mets la cote totale de ton ticket', '#bk-toasts');
    await legs.nth(0).locator('[data-f=odds]').fill('');
    await legs.nth(1).locator('[data-f=odds]').fill('');
    await capture(page, 'auto-6-ticket', TK);
    await large(page, 'ticket');
    await page.fill(TK + ' input[name=totalOdds]', '4,20');
    await page.fill(TK + ' input[name=stake]', '20');
    await page.click(TK + ' button[type=submit]');
    await voir(page, 'Pari enregistré ✓', '#bk-toasts');
    await synchro(page, 1);
    const [b] = [...c.paris.values()];
    assert.deepEqual([b.selections.map(s => s.mk.type), b.selections[0].mk.mf, b.selections[0].ev.id, b.totalOdds, b.competition], [['ht_ft', 'corners'], 'AA', 'as:football:1', 4.2, 'Ligue 1']);
    fini = true;
    c.paris.set(b.id, plusTard(b));
    await page.reload({ waitUntil: 'load' });
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
    await synchro(page, 1);
    const r = c.paris.get(b.id);
    assert.deepEqual([r.status, r.autoSettled, r.selections.map(s => s.settle.score)], ['won', true, ['Paris Saint Germain 2-1 Marseille, 1-0 à la mi-temps', 'Paris Saint Germain 2-1 Marseille, 11 corners']]);
  });

  scenario('tout automatique : la liste « Aujourd\'hui » va jusqu\'au bout de la nuit — la NBA d\'une heure du matin et le tennis d\'Australie y sont, pas les matchs de demain soir', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    // Demain à cette heure-là, à Paris, quelle que soit l'heure où l'essai tourne.
    const demain = h => new Date(jour(-1) + 'T' + h + ':00+01:00').toISOString();
    const ev = (id, sport, comp, a, b, h) => ({ id: 'oa:' + id, sport, comp, key: comp, start: demain(h), a, b, odds: { h2h: [1.8, sport === 'Football' ? 3.6 : null, 2.1], n: 5, src: 'fr', at: null }, close: null, done: false, score: null });
    monde.programme = () => [ev('nuit', 'Basketball', 'NBA', 'Dallas Mavericks', 'Miami Heat', '01:00'), ev('soir', 'Basketball', 'NBA', 'Boston Celtics', 'Chicago Bulls', '19:00'), ev('foot', 'Football', 'Ligue 1', 'Lyon', 'Lille', '21:00')];
    monde.cartes = (f, l) => (f === 'matches' ? l.filter(e => /^A[12]$/.test(e.id)).map(e => Object.assign(e, { commence: demain(e.id === 'A1' ? '02:30' : '15:00') })) : f === 'matches_wta' ? [] : l);
    monde.compte({ email: 'nuit@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true } });
    await ouvrir(page);
    await seConnecter(page, 'nuit@exemple.fr', 'secret12');
    await attendre(page, () => BK.Caps.mu && BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte branché');
    await onglet(page, 'add');
    for (const [mode, acte, zone, nuit, soirs] of [['prog', 'day', 'plist', 'Lucas Martin', ['Jonas Berg']], ['tous', 'tday', 'tlist', 'Dallas Mavericks', ['Boston Celtics', 'Lyon']]]) {
      const L = '#v-add [data-z=' + zone + ']', lu = async () => nu(await page.locator(L).innerText());
      await page.click(`#v-add [data-act=mode][data-mode=${mode}]`);
      await voir(page, nuit, L);
      let t = await lu();
      assert.match(t, /cette nuit/, mode);
      soirs.forEach(n => assert.ok(!t.includes(n), n + ' : demain, pas aujourd\'hui'));
      if (mode === 'tous') await capture(page, 'auto-9-nuit', '#v-add .modes');
      await page.click(`#v-add [data-act=${acte}][data-day=tomorrow]`);
      await voir(page, soirs[0], L);
      t = await lu();
      [nuit].concat(soirs).forEach(n => assert.ok(t.includes(n), n + ' : demain'));
      assert.doesNotMatch(t, /cette nuit/, 'demain, la date se passe de précision');
    }
    await large(page, 'nuit');
  });

  scenario('tout automatique : annulé, reporté, arrêté, combat nul, feuille jamais publiée — remboursé tout seul, ou à vérifier avec la raison', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const m = (sport, id, comp, a, b, x) => sim.rencontre(sport, id, comp, a, b, sim.depuis(1, 18), x);
    monde.programme = () => [];
    monde.monde = [m('football', 1, 'Ligue 1', 'Lyon', 'Nice', { st: 'n' }), m('football', 2, 'Ligue 1', 'Lens', 'Nantes', { st: 'r' }), m('football', 3, 'Ligue 1', 'Metz', 'Brest', { st: 'x', score: [1, 0] }),
      m('mma', 4, 'UFC', 'Jon Jones', 'Stipe Miocic', { st: 'f', d: { g: 0 } }), m('football', 5, 'Ligue 1', 'Angers', 'Auxerre', { st: 'f', score: [1, 1], d: { m: [0, 1] }, fiche: { vide: true } }),
      m('hockey', 6, 'NHL', 'Boston Bruins', 'New York Rangers', { st: 'f', score: [2, 2], d: { p: [3, 2], g: 1 } }), m('football', 7, 'Ligue 1', 'Paris Saint Germain', 'Marseille', CLASSICO)];
    const c = monde.compte({ email: 'cas@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true }, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true }, paris: [
      hier('annule01', 'Football', [['Lyon - Nice', { type: 'res', side: 'A' }]]), hier('reporte1', 'Football', [['Lens - Nantes', { type: 'res', side: 'A' }]]), hier('arrete01', 'Football', [['Metz - Brest', { type: 'res', side: 'A' }]]),
      hier('combat01', 'MMA', [['Jones - Miocic', { type: 'winner', side: 'A' }]]), hier('corners1', 'Football', [['Angers - Auxerre', { type: 'corners', ou: 'over', line: 8.5 }]]), hier('mitemps1', 'Football', [['Angers - Auxerre', { type: 'ht_res', side: 'B' }]]),
      hier('hockey01', 'Hockey', [['Bruins - Rangers', { type: 'winner', side: 'A' }]]), hier('buteur01', 'Football', [['PSG - OM', { type: 'p_goal', player: 'Kvaratskhelia', yes: true }]]),
      hier('boxe0001', 'Boxe', [['Usyk - Fury', { type: 'winner', side: 'A' }]])] });
    await ouvrir(page);
    await seConnecter(page, 'cas@exemple.fr', 'secret12');
    await voir(page, '3 paris réglés automatiquement ✓', '#bk-toasts');
    await voir(page, '5 paris à vérifier (abandon, report, marché libre…)', '#bk-toasts');
    await synchro(page, 9);
    const p = id => { const b = c.paris.get(id), s = b.selections[0]; return [b.status, s.settle ? s.settle.score : s.review ? '? ' + s.review.reason : '']; };
    assert.deepEqual(['annule01', 'reporte1', 'arrete01', 'combat01', 'corners1', 'mitemps1', 'hockey01', 'buteur01', 'boxe0001'].map(p), [['void', 'Match annulé'], ['pending', '? report'], ['pending', '? arrete'], ['pending', '? nul'],
      ['pending', '? stats'], ['won', 'Angers 1-1 Auxerre, 0-1 à la mi-temps'], ['won', 'Boston Bruins 2-2 New York Rangers (Boston Bruins après prol./TAB)'], ['pending', '? joueur'], ['pending', '']]);
    await onglet(page, 'hist');
    const t = (await lignes(page)).join('\n');
    [/Match reporté : selon ton bookmaker, le pari est remboursé ou reste ouvert\./, /Match arrêté avant la fin \(Metz 1-0 Brest\) : chaque bookmaker a sa règle\./, /Combat sans vainqueur : c'est souvent remboursé\./,
      /Score final : Angers 1-1 Auxerre\. Le détail du match \(mi-temps, corners, cartons…\) n'a pas été publié : règle-le d'un geste/, /Kvaratskhelia n'est pas dans la feuille de match, ou pas sous ce nom\. Kvaratskhelia a marqué/].forEach(re => assert.match(t, re));
    await capture(page, 'auto-7-a-verifier', '#v-hist');
    await large(page, 'à vérifier');
    // Tranché d'un geste : la ligne s'en va, et personne ne revient dessus.
    await page.locator('#v-hist .brow', { hasText: 'Match reporté' }).locator('[data-act=settle][data-st=void]').click();
    await synchro(page, 9);
    await page.reload({ waitUntil: 'load' });
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced' && BK.Resultats.gen() > 0, null, 'relu');
    assert.deepEqual([c.paris.get('reporte1').status, c.paris.get('reporte1').autoSettled], ['void', false]);
  });

  scenario('tout automatique : les scores ne répondent pas — la liste le dit, Réessayer la ramène, les paris attendent sans rien perdre', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    monde.programme = () => [];
    monde.monde = () => soiree(false).concat(sim.rencontre('football', 9, 'Ligue 1', 'Nantes', 'Rennes', sim.depuis(1, 18), { st: 'f', score: [0, 1] }));
    monde.refusScores = 999;
    const c = await abonneProgramme(page, monde, 'muet@exemple.fr', { paris: [hier('attend01', 'Football', [['Nantes - Rennes', { type: 'res', side: 'B' }]])] });
    const L = '#v-add [data-z=tlist]';
    await voir(page, 'Le programme n\'a pas répondu.', L);
    await large(page, 'muet');
    assert.equal(c.paris.get('attend01').status, 'pending');
    // Rien n'est redemandé en boucle à un serveur en peine.
    const n = monde.lecturesScores.length;
    await onglet(page, 'dash'); await onglet(page, 'add');
    await page.waitForTimeout(600);
    assert.equal(monde.lecturesScores.length, n);
    monde.refusScores = 0;
    await page.locator(L + ' [data-act=treload]').click();
    await page.click('#v-add [data-act=tday][data-day=all]');
    await voir(page, 'Paris Saint Germain', L);
    await page.reload({ waitUntil: 'load' });
    await voir(page, '1 pari réglé automatiquement ✓', '#bk-toasts');
    await synchro(page, 1);
    assert.deepEqual([c.paris.get('attend01').status, c.paris.get('attend01').selections[0].settle.score], ['won', 'Nantes 0-1 Rennes']);
  });

  scenario('tout automatique : en une phrase — deux paris sur un même match, corners et vainqueur ; le match du monde est reconnu', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    monde.programme = () => [];
    monde.monde = () => soiree(false);
    const c = await abonneProgramme(page, monde, 'phrase@exemple.fr'), C = '#v-add .xp textarea', K = '#v-add .xp .xp-t';
    await page.click(C);
    await attendre(page, () => BK.Resultats.agendaLu(), null, 'matchs lus');
    await page.fill(C, 'psg gagne et plus de 9,5 corners contre l\'om 20€ à 2,40 winamax');
    await attendre(page, k => { const x = document.querySelector(k); return x && /Paris Saint Germain[\s\S]*corners/i.test(x.innerText); }, K, 'le ticket');
    await capture(page, 'auto-8-phrase', '#v-add .xp');
    await large(page, 'phrase');
    await page.click(K + ' .xp-f [data-xp=ok]');
    await voir(page, 'il se règlera tout seul après le match', '#bk-toasts');
    await synchro(page, 1);
    const [b] = [...c.paris.values()];
    assert.deepEqual([b.stake, b.totalOdds, b.bookmaker, b.selections.map(s => [s.mk.type, s.ev && s.ev.id])], [20, 2.4, 'Winamax', [['res', 'as:football:1'], ['corners', 'as:football:1']]]);
  });
};
