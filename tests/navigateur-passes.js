/* ══════════════════════════════════════════════════════════════════════════
   Essais des matchs déjà joués (js/passes.js) dans un vrai navigateur : un pari
   oublié se note en touchant son match, il est daté du jour du match et réglé
   par son score. Réservé à MatchUp Premium : rien n'en est lu pour les autres.

     node tests/navigateur.js « déjà joués »      (lancés par tests/navigateur.js)

   Les résultats et les fiches des joueurs viennent de tests/simulation.js
   (resultats, paire).
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, capture, deborde }) => {
  const nu = s => s.replace(/\s+/g, ' ').trim(), L = '#v-add [data-z=plist]', S = '#v-add .leg.linked', X = '#v-add [data-z=express]';
  const lu = (page, sel) => page.locator(sel).first().innerText({ timeout: T }).then(nu), tous = (page, sel) => page.$$eval(sel, l => l.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  const jour = n => sim.jourParis(n);
  const TAILLES = [[320, 640], [390, 800], [768, 1024], [1280, 900]];
  const large = async (page, quoi) => { for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], quoi + ' à ' + w); await page.setViewportSize(MOBILE ? { width: 390, height: 844 } : { width: 1280, height: 900 }); };
  /** Un compte Premium, avec les résultats des derniers jours. */
  async function premium(page, monde, paris) {
    page.setDefaultTimeout(T);
    const R = sim.resultats();
    monde.cartes = (f, c) => R[f] || c;
    const c = monde.compte({ email: 'premium@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 }, paris: paris || [] });
    await ouvrir(page);
    await seConnecter(page, 'premium@exemple.fr', 'secret12');
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte branché');
    return c;
  }
  const envoye = (page, n) => attendre(page, k => BK.Store.state.bets.length === k && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, n, n + ' pari(s) envoyé(s)');
  /** L'onglet Ajouter, programme arrivé. Tous les jours : son match est « dans deux heures », donc demain passé 22 h. */
  async function auProgramme(page) {
    await onglet(page, 'add');
    await page.click('#v-add [data-act=day][data-day=all]');
    await voir(page, 'Lucas Martin', L);
  }
  async function passes(page) {
    await onglet(page, 'add');
    await page.click('#v-add [data-act=day][data-day=past]');
    await page.locator(L + ' .joue').first().waitFor({ timeout: T });
  }
  /** Le bouton d'un joueur dans la liste. */
  const joueur = (page, nom) => page.locator(L + ' .joue .ob', { hasText: nom }).first();
  /** Les matchs affichés : [joueur coché ou non + jeux, l'autre, note]. */
  const matchs = page => page.$$eval(L + ' .joue', l => l.map(r => [...r.querySelectorAll('.ob')].map(b => (b.classList.contains('gagne') ? '✓ ' : '') + b.querySelector('.ob-n').firstChild.data + ' ' + b.querySelector('.ob-o').innerText.replace(/\s+/g, ' ').trim()).map(x => x.trim())
    .concat(r.querySelector('.mnote') ? r.querySelector('.mnote').innerText : [])));
  const auTicket = (page, re) => attendre(page, r => { const e = document.querySelector('#v-add .leg.linked'); return !!e && new RegExp(r).test(e.innerText.replace(/\s+/g, ' ')); }, re.source, 'au ticket : ' + re.source);
  async function enregistrer(page, cote, mise) {
    await page.fill(S + ' input[data-f=odds]', cote);
    await page.fill('#bk-slip input[name=stake]', mise);
    await page.click('#bk-slip button[type=submit]');
  }

  scenario('déjà joués : un pari oublié — le jour, le match, le joueur ; réglé et daté du jour du match dès l\'enregistrement, relevés compris', async ({ page, monde }) => {
    const c = await premium(page, monde);
    await auProgramme(page);
    assert.equal(monde.tennis.length, 0, 'rien n\'est lu avant qu\'on le demande');
    assert.equal(await lu(page, '#v-add [data-z=sliphint]'), 'Touche une cote, ou un match déjà joué, pour l\'ajouter. Plusieurs lignes = combiné.');
    await passes(page);
    await attendre(page, () => /Linz/.test(document.querySelector('#v-add [data-z=plist]').innerText), null, 'femmes lues');
    // Un jour à la fois, le plus récent d'abord.
    const j = await tous(page, '#v-add [data-z=jours] button');
    assert.equal(j.length, 5);
    assert.equal(j[0], 'Hier');
    assert.ok(j.slice(1).every(x => /^(Lun|Mar|Mer|Jeu|Ven|Sam|Dim)\. \d+ \S+$/.test(x)), j.join(' | '));
    assert.deepEqual(await matchs(page), [
      ['✓ Lucas Martin 6 7', 'Victor Durand 4 6'], ['✓ Paolo Rossi 3 6 6', 'Emil Larsson 6 3 4'], ['✓ Anna Keller 6 6', 'Sofia Bruno 2 3'],
      ['✓ Jonas Berg', 'Nicolas Faure', 'Abandon, 6-3 4-1'], ['✓ Tomas Novak 7 6 7', 'Bartholomew Featherstonehaugh 5 7 6']]);
    assert.match((await tous(page, L + ' .thead'))[0], /Paris Indoor ATP 250 · Dur \(salle\) · court rapide$/);
    await large(page, 'liste');
    await page.click('#v-add [data-z=jours] button:last-child');
    assert.deepEqual((await matchs(page)).map(x => x[2]).sort(), ['Forfait', 'Résultat pas sûr']);
    await page.click('#v-add [data-z=jours] button:first-child');
    // Le perdant, d'abord : perdu. Puis l'autre : gagné. Les joueurs sont lus une fois.
    await joueur(page, 'Victor Durand').click();
    await auTicket(page, /Match terminé, 6-4 7-6 : perdu, réglé dès l'enregistrement/);
    await attendre(page, () => !document.querySelector('#v-add .mx-a') && !!document.querySelector('#v-add .mx-d'), null, 'joueurs lus');
    await page.selectOption(S + ' [data-f=side]', 'A');
    await auTicket(page, /✓ Match terminé, 6-4 7-6 : gagné, réglé dès l'enregistrement/);
    assert.match(await lu(page, S + ' .mx-d summary em'), /^Court rapide · Elo \+\d+ · face-à-face 1-0$/);
    await page.click(S + ' .mx-d summary');
    assert.match(await lu(page, S + ' .mx-p'), /^Match noté après coup : l'Elo est recalculé à la date du match/);
    assert.match(await lu(page, S + ' .leg-h, ' + S), /hier · Paris Indoor · 8e de finale/, 'le jour d\'abord : la ligne peut être coupée');
    await large(page, 'ticket');
    assert.deepEqual(monde.paires, [{ a: 'Lucas Martin', b: 'Victor Durand', femmes: false, jeton: true }]);
    await enregistrer(page, '1,85', '20');
    await voir(page, 'Pari enregistré ✓ : gagné (6-4 7-6), +17,00 €', '#bk-toasts');
    await envoye(page, 1);
    const b = [...c.paris.values()][0], m = b.selections[0].mu;
    assert.deepEqual([b.status, b.autoSettled, b.eventDate, b.betDate, b.settledAt.slice(0, 10), b.source, b.bankrollBefore], ['won', true, jour(1), jour(1), jour(1), 'matchup', 1000]);
    assert.deepEqual([m.passe, m.lu, m.full, m.speed, m.indoor, m.arch, m.srv, m.h2h, m.tierLabel, m.round], [true, true, true, 72, true, ['Big Server', 'Pur Terrien'], [82, 44], [1, 0], 'ATP 250', '8e de finale']);
    assert.ok(m.elo[0] < 1902 && m.elo[1] > 1768, 'l\'Elo de la veille : ' + m.elo);
    // Terminé hier, partout : historique, courbe, fiche.
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await voir(page, 'Lucas Martin', '#v-hist');
    assert.equal(await page.evaluate(() => { const l = BK.Stats.curve(BK.Store.state); return l.length ? l[l.length - 1].d || l[l.length - 1].date || l[l.length - 1].x : null; }).then(x => String(x || '').slice(0, 10)), jour(1));
    await page.evaluate(() => BK.Fiche.ouvrir(BK.Store.state.bets[0].id));
    assert.match(await lu(page, '#bk-modal .mx summary, #bk-modal .mx'), /Elo/);
    for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], 'fiche à ' + w);
    // Rien n'est relu ensuite.
    assert.deepEqual([monde.tennis.map(t => t.jours.length), monde.paires.length], [[16], 1]);
  });

  scenario('déjà joués : abandon et forfait selon le bookmaker, résultat pas sûr, marché libre — dit au ticket ; un combiné se règle si toutes ses lignes le sont', async ({ page, monde }) => {
    await premium(page, monde);
    await passes(page);
    await joueur(page, 'Jonas Berg').click();
    // La règle suit le bookmaker choisi : un set terminé suffit chez Pinnacle, Betclic rembourse.
    await page.selectOption('#bk-slip select[name=bookmaker]', 'Pinnacle');
    await auTicket(page, /✓ Gagné, réglé dès l'enregistrement\. Abandon à 6-3 4-1 : un set était terminé, chez Pinnacle le pari compte\./);
    await page.selectOption('#bk-slip select[name=bookmaker]', 'Betclic');
    await auTicket(page, /✓ Remboursé, réglé dès l'enregistrement\. Abandon à 6-3 4-1 : chez Betclic, ce qui n'était pas encore joué est remboursé\./);
    await enregistrer(page, '1,60', '10');
    await voir(page, 'Pari enregistré ✓ : remboursé (6-3 4-1 ab.), 0,00 €', '#bk-toasts');
    await page.click('#v-add [data-z=jours] button:last-child');
    await joueur(page, 'Hugo Blanc').click();
    await auTicket(page, /✓ Remboursé, réglé dès l'enregistrement\. Forfait avant le match : le pari est remboursé\./);
    await enregistrer(page, '1,40', '10');
    await voir(page, 'Pari enregistré ✓ : remboursé (forfait), 0,00 €', '#bk-toasts');
    await joueur(page, 'Dmitri Volkov').click();
    await auTicket(page, /Résultat pas sûr chez MatchUp : tu le régleras à la main/);
    await page.click('#v-add [data-act=slip-clear]');
    // Marché libre : le score est rappelé, pas de résultat inventé.
    await page.click('#v-add [data-z=jours] button:first-child');
    await joueur(page, 'Tomas Novak').click();
    await auTicket(page, /gagné, réglé dès l'enregistrement/);
    await page.selectOption(S + ' [data-f=type]', 'other');
    await auTicket(page, /Match terminé, 7-5 6-7 7-6\. Marché libre : tu le régleras à la main/);
    // Un total qu'on n'a pas fini de remplir, puis rempli.
    await page.selectOption(S + ' [data-f=type]', 'games_ou');
    await auTicket(page, /Complète le marché pour le régler tout de suite/);
    await page.fill(S + ' [data-f=line]', '36,5');
    await auTicket(page, /Match terminé, 7-5 6-7 7-6 : gagné, réglé dès l'enregistrement/);
    // Une seconde ligne, d'un autre jour : combiné, réglé d'un coup.
    await page.click('#v-add [data-z=jours] button:nth-child(3)');
    await joueur(page, 'Lucas Martin').click();
    await attendre(page, () => document.querySelectorAll('#v-add .leg.linked').length === 2, null, 'deux lignes');
    const cotes = page.locator(S + ' input[data-f=odds]');
    await cotes.nth(0).fill('1,90'); await cotes.nth(1).fill('1,50');
    await page.fill('#bk-slip input[name=stake]', '10');
    await page.click('#bk-slip button[type=submit]');
    await voir(page, 'Pari enregistré ✓ : gagné, +18,50 €', '#bk-toasts');
    await envoye(page, 3);
    assert.deepEqual(await page.evaluate(() => BK.Store.state.bets.map(b => [b.status, b.betDate, b.selections.map(s => s.review ? s.review.reason : s.result).join('+')]).sort()),
      [['void', jour(5), 'void'], ['void', jour(1), 'void'], ['won', jour(3), 'won+won']]);
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await voir(page, 'Jonas Berg', '#v-hist');
    await voir(page, 'Hugo Blanc', '#v-hist');
  });

  scenario('déjà joués : chercher un nom sur les quatorze jours ; des résultats qui ne répondent pas se disent et se relisent ; rien au programme, on propose les matchs joués', async ({ page, monde }) => {
    monde.refusTennis = 2;                 // refusé, relu, refusé encore
    await premium(page, monde);
    await auProgramme(page);
    // Les résultats n'ont pas répondu : dit, jamais « aucun match ».
    await page.click('#v-add [data-act=day][data-day=past]');
    await page.locator(L + ' .hors').waitFor({ timeout: T });
    assert.match(await lu(page, L + ' .hors'), /^Les résultats du tennis n'ont pas répondu\. Réessayer$/);
    assert.equal(await page.locator(L, { hasText: 'Aucun match' }).count(), 0);
    await large(page, 'résultats muets');
    await page.click(L + ' .hors [data-act=reload]');
    await voir(page, 'Sofia Bruno', L);
    assert.equal(await page.locator(L + ' .hors').count(), 0);
    // Un joueur qui n'est pas au programme : ses derniers matchs sont proposés d'un geste.
    await page.click('#v-add [data-act=day][data-day=all]');
    await page.fill('#v-add [data-z=q]', 'larsson');
    await voir(page, 'Chercher dans les matchs déjà joués →', L);
    await page.click(L + ' [data-act=day][data-day=past]');
    await page.locator(L + ' .joue').first().waitFor({ timeout: T });
    assert.equal(await page.inputValue('#v-add [data-z=q]'), 'larsson', 'la recherche reste');
    assert.deepEqual((await tous(page, '#v-add [data-z=jours] button')).slice(0, 2), ['Tous les jours', 'Hier']);
    assert.deepEqual(await matchs(page), [['✓ Paolo Rossi 3 6 6', 'Emil Larsson 6 3 4'], ['✓ Lucas Martin 6 6', 'Emil Larsson 1 2']]);
    assert.equal((await tous(page, L + ' .thead')).filter(x => / · \d+ \S+$/.test(x)).length, 2, 'la date à côté du tournoi');
    await page.click('#v-add [data-z=jours] button:last-child');
    assert.deepEqual(await matchs(page), [['✓ Lucas Martin 6 6', 'Emil Larsson 1 2']]);
    // Un tournoi se cherche aussi ; un inconnu se dit.
    await page.fill('#v-add [data-z=q]', 'bogota');
    await attendre(page, () => document.querySelectorAll('#v-add [data-z=plist] .joue').length === 3, null, 'trois matchs à Bogota');
    await page.fill('#v-add [data-z=q]', 'personne');
    await voir(page, 'Aucun match de ce nom sur les 14 derniers jours.', L);
    await page.fill('#v-add [data-z=q]', '');
    assert.equal((await tous(page, '#v-add [data-z=jours] button'))[0], 'Hier');
    // Un circuit retiré : ses matchs s'en vont.
    await page.click('#v-add [data-act=circ][data-c=WTA]');
    assert.equal(await page.locator(L, { hasText: 'Anna Keller' }).count(), 0);
  });

  scenario('déjà joués : un ancien pari se relie depuis « Modifier » — il garde son résultat, sa date et sa mise ; un pari en attente se règle', async ({ page, monde }) => {
    const base = (i, o) => sim.pari(i, Object.assign({ sport: 'Tennis', competition: null, stake: 10, totalOdds: 1.85, betDate: jour(1), eventDate: jour(1), createdAt: jour(1) + 'T09:00:00.000Z' }, o));
    const ligne = (event, pick, result) => [{ event, pick, market: 'Vainqueur du match', sport: 'Tennis', odds: 1.85, result, mk: null }];
    const c = await premium(page, monde, [
      base(1, { id: 'vieux-gagne', status: 'won', settledAt: jour(1) + 'T21:00:00.000Z', manualLock: true, selections: ligne('Martin - Durand', 'Martin', 'won') }),
      base(2, { id: 'vieux-attente', status: 'pending', settledAt: null, eventDate: jour(3), betDate: jour(3), selections: ligne('Larsson - Martin', 'Larsson', 'pending') })]);
    // Réglé à la main : seul le match s'ajoute.
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await page.click('#v-hist [data-act=edit][data-id=vieux-gagne]');
    // Le choix du match s'ouvre par-dessus le formulaire : ce qu'on vient d'y taper reste.
    const M = '#bk-modal', F = '#bk-feuille';
    await page.fill(M + ' input[name=stake]', '12');
    await page.click(M + ' [data-act=leg-link]');
    await attendre(page, () => { const b = document.querySelector('#bk-feuille [data-lm=past]'); return b && b.getAttribute('aria-pressed') === 'true' && !!document.querySelector('#bk-feuille .joue'); }, null, 'les matchs joués, tout de suite');
    assert.equal(await page.inputValue(F + ' [data-z=lq]'), 'Martin');
    for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], 'fenêtre à ' + w);
    // Au programme : le même nom, à venir ; on y passe et on en revient.
    await page.click(F + ' [data-lm=prog]');
    await voir(page, 'Paolo Rossi', F);
    await page.click(F + ' [data-lm=past]');
    await page.locator(F + ' .joue .ob', { hasText: 'Victor Durand' }).waitFor({ timeout: T });
    await page.locator(F + ' .joue .ob', { hasText: 'Lucas Martin' }).first().click();
    await voir(page, 'Match terminé, 6-4 7-6 : gagné', M);
    assert.deepEqual([await page.inputValue(M + ' .leg.linked input[data-f=odds]'), await page.inputValue(M + ' input[name=stake]')], ['1,85', '12'], 'la cote et la mise restent');
    for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], 'formulaire à ' + w);
    await page.locator(M + ' form button[type=submit]').click();
    await attendre(page, () => { const b = BK.Store.state.bets.find(x => x.id === 'vieux-gagne'); return !!b.selections[0].mu && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0; }, null, 'relié et envoyé');
    let b = c.paris.get('vieux-gagne');
    assert.deepEqual([b.status, b.manualLock, b.stake, b.totalOdds, b.betDate, b.eventDate, b.settledAt.slice(0, 10), b.selections[0].result, b.selections[0].mu.passe, b.selections[0].mu.pa], ['won', true, 12, 1.85, jour(1), jour(1), jour(1), 'won', true, 'Lucas Martin']);
    await attendre(page, () => (BK.Store.state.bets.find(x => x.id === 'vieux-gagne').selections[0].mu || {}).lu === true, null, 'joueurs ajoutés');
    // En attente : relié, il se règle tout seul, au jour du match.
    await sousHist(page, 'cours');
    await page.click('#v-hist [data-act=edit][data-id=vieux-attente]');
    await page.click(M + ' [data-act=leg-link]');
    await page.locator(F + ' .joue .ob', { hasText: 'Emil Larsson' }).last().click();
    await voir(page, 'Match terminé, 6-1 6-2 : perdu', M);
    await page.locator(M + ' form button[type=submit]').click();
    await attendre(page, () => BK.Store.state.bets.find(x => x.id === 'vieux-attente').status === 'lost', null, 'réglé');
    await envoye(page, 2);
    b = c.paris.get('vieux-attente');
    assert.deepEqual([b.status, b.betDate, b.selections[0].mk, b.selections[0].mu.day], ['lost', jour(3), { type: 'winner', side: 'B' }, jour(3)]);
  });

  scenario('déjà joués : la phrase « hier Martin bat Durand » retrouve son match et se règle ; le résultat dit qui contredit MatchUp est signalé', async ({ page, monde }) => {
    const c = await premium(page, monde), K = X + ' .xp-t';
    await auProgramme(page);
    const dit = (re, quoi) => attendre(page, ([k, r]) => { const e = document.querySelector(k); return !!e && new RegExp(r).test(e.innerText.replace(/\s+/g, ' ')); }, [K, re.source], quoi || re.source);
    await page.fill(X + ' textarea', 'hier Martin bat Durand 20€ à 1,85 winamax');
    await dit(/Match terminé, 6-4 7-6 : gagné, réglé dès l'enregistrement/);
    assert.match(await lu(page, K), /Lucas Martin – Victor Durand · Vainqueur du match · Paris Indoor · hier/);
    await large(page, 'phrase');
    await page.click(K + ' .xp-f [data-xp=ok]');
    await voir(page, 'Pari enregistré ✓ : gagné (6-4 7-6), +17,00 €', '#bk-toasts');
    await envoye(page, 1);
    const b = [...c.paris.values()][0];
    assert.deepEqual([b.status, b.eventDate, b.betDate, b.selections[0].mu.passe, b.isLive], ['won', jour(1), jour(1), true, false]);
    // Il se trompe de résultat : dit, et c'est lui qui décide.
    await page.fill(X + ' textarea', 'hier Durand bat Martin 10€ à 2,10 winamax, gagné');
    await dit(/Tu as mis « Gagné », mais MatchUp a noté 6-4 7-6 : perdu\. Vérifie ton ticket\./);
    // Un match à venir du même joueur : le programme, comme avant.
    await page.fill(X + ' textarea', 'Martin bat Rossi 20€ à 1,85 winamax');
    await dit(/Relié au programme MatchUp/);
    // Sans jour ni résultat, un match qui n'est pas au programme : pas relié d'office à un match fini.
    await page.fill(X + ' textarea', 'Keller bat Bruno 20€ à 1,85 winamax');
    await dit(/Vainqueur du match/);
    assert.equal(await page.locator(K, { hasText: 'Match terminé' }).count(), 0);
    await page.fill(X + ' textarea', 'Keller a battu Bruno 20€ à 1,85 winamax');
    await dit(/Match terminé, 6-2 6-3 : gagné/);
  });

  scenario('déjà joués : les joueurs illisibles au moment d\'enregistrer — le pari part, puis se complète tout seul', async ({ page, monde }) => {
    const c = await premium(page, monde);
    monde.refusPaire = 4;
    await passes(page);
    await joueur(page, 'Paolo Rossi').click();
    await attendre(page, () => /pas encore lus : ils s'ajouteront au pari tout seuls/.test((document.querySelector('#v-add .mx-a') || {}).innerText || ''), null, 'dit au ticket');
    await enregistrer(page, '1,70', '10');
    await voir(page, 'Pari enregistré ✓ : gagné (3-6 6-3 6-4), +7,00 €', '#bk-toasts');
    await envoye(page, 1);
    assert.equal([...c.paris.values()][0].selections[0].mu.lu, undefined);
    // MatchUp répond de nouveau : à la prochaine visite, le pari se complète et s'envoie.
    monde.refusPaire = 0;
    await page.reload({ waitUntil: 'load' });
    await attendre(page, () => window.BK && BK.Store && BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 1 && BK.Store.state.bets[0].selections[0].mu.lu === true && BK.Store.sync.pending === 0 && BK.Store.sync.status === 'synced', null, 'complété');
    const m = [...c.paris.values()][0].selections[0].mu;
    assert.deepEqual([m.lu, m.arch, m.srv[0], [...c.paris.values()][0].status], [true, ['Counter Puncher Offensif', null], 47, 'won']);
    const n = monde.paires.length;
    await page.reload({ waitUntil: 'load' });
    await attendre(page, () => window.BK && BK.Store && BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'relu');
    await page.waitForTimeout(900);
    assert.equal(monde.paires.length, n, 'une fois complété, plus rien à demander');
  });

  scenario('déjà joués : une capture d\'un ticket gagné hier retrouve son match', async ({ page, ctx, monde }) => {
    const t = await ctx.newPage();
    await t.setViewportSize({ width: 560, height: 400 });
    await t.setContent('<body style="margin:0;background:#fff;font:26px Arial;color:#111;padding:20px 26px;line-height:1.6"><b style="font-size:32px">Winamax</b><br>Mes paris<br>' +
      '<div style="background:#f1f1f1;border-radius:12px;padding:10px 18px">Pari simple<br>Gagné<br>Lucas Martin - Victor Durand<br>Vainqueur du match<br>Lucas Martin 1,85<br>Mise 20,00 €<br>Gains 37,00 €</div></body>');
    const image = await t.screenshot({ fullPage: true });
    await t.close();
    const c = await premium(page, monde);
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=ocr]');
    await page.setInputFiles('#v-add [data-z=file]', { name: 'hier.png', mimeType: 'image/png', buffer: image });
    const D = '#v-add .card.detected';
    await page.locator(D).first().waitFor({ state: 'visible', timeout: 90000 });
    assert.match(await lu(page, D), /1 ligne reliée/);
    assert.match(await lu(page, D + ' .leg.linked'), /Match terminé, 6-4 7-6 : gagné/);
    await page.click(D + ' form button[type=submit]');
    await voir(page, 'Pari enregistré', D);
    await envoye(page, 1);
    const b = [...c.paris.values()][0];
    assert.deepEqual([b.status, b.stake, b.totalOdds, b.eventDate, b.settledAt.slice(0, 10), b.source, b.selections[0].mu.pa], ['won', 20, 1.85, jour(1), jour(1), 'ocr', 'Lucas Martin']);
  });

  scenario('déjà joués : sans Premium ou pendant une pause, rien n\'est lu ni proposé', async ({ page, monde, appareil }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats();
    monde.cartes = (f, c) => R[f] || c;
    // À 5 € : le tennis MatchUp présente l'offre, et une phrase d'hier ne va rien chercher.
    await abonneProgramme(page, monde, 'cinq@exemple.fr');
    await page.click('#v-add .modes [data-mode=prog]');
    await voir(page, 'avec MatchUp Premium', '#v-add');
    await voir(page, 'Les matchs des 14 derniers jours sont là aussi.', '#v-add');
    assert.equal(await page.locator('#v-add [data-act=day][data-day=past]').isVisible(), false);
    await page.fill(X + ' textarea', 'hier Martin bat Durand 20€ à 1,85 winamax');
    await attendre(page, () => /Vainqueur du match/.test((document.querySelector('#v-add .xp-t') || {}).innerText || ''), null, 'phrase lue');
    assert.equal(await page.locator(X, { hasText: 'Match terminé' }).count(), 0);
    assert.deepEqual([monde.data, monde.paires], [[], []], 'aucune lecture de MatchUp');
    // Premium en pause : ni programme, ni matchs joués ; un pari se note encore à la main.
    const p = await appareil();
    p.setDefaultTimeout(T);
    monde.compte({ email: 'pause@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10, pauseStart: new Date(Date.now() - 36e5).toISOString(), pauseUntil: new Date(Date.now() + 5 * 864e5).toISOString() } });
    await ouvrir(p);
    await seConnecter(p, 'pause@exemple.fr', 'secret12');
    await attendre(p, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte branché');
    assert.ok(await p.evaluate(() => !!BK.Store.pause()), 'pause en cours');
    await onglet(p, 'add');
    await voir(p, 'Tu es en pause', '#v-add');
    await p.click('#v-add [data-act=pause-note]');
    await p.fill(X + ' textarea', 'hier Martin bat Durand 20€ à 1,85 winamax');
    await attendre(p, () => /Vainqueur du match/.test((document.querySelector('#v-add .xp-t') || {}).innerText || ''), null, 'phrase lue');
    assert.equal(monde.tennis.length, 0, 'aucun résultat lu pendant la pause');
  });

  scenario('déjà joués : réglé autrement à la main sur un autre appareil, le score ne revient pas dessus', async ({ page, monde, appareil }) => {
    const mu = { src: 'atp', id: 'M1', key: 'atp:M1', pa: 'Lucas Martin', pb: 'Victor Durand', tournament: 'Paris Indoor', round: '8e de finale', surface: 'Hard', indoor: true, circuit: 'ATP', tier: '250', day: jour(1), start: null };
    await premium(page, monde, [sim.pari(1, { status: 'pending', manualLock: false, settledAt: null, sport: 'Tennis', competition: null, betDate: jour(1), eventDate: jour(1), createdAt: jour(1) + 'T09:00:00.000Z', selections: [{ event: 'Lucas Martin - Victor Durand', pick: 'Lucas Martin', market: 'Vainqueur du match', sport: 'Tennis', odds: 1.85, result: 'pending', mk: { type: 'winner', side: 'A' }, mu }] })]);
    // Le score a été lu une première fois : le pari est réglé ici.
    await attendre(page, () => BK.Store.state.bets[0].status === 'won', null, 'réglé par le score');
    await envoye(page, 1);
    // Remis en attente pour l'essai, comme si cette page datait d'avant le match ; l'abonné l'a noté remboursé sur son téléphone.
    const id = await page.evaluate(() => BK.Store.state.bets[0].id), tel = await appareil();
    await ouvrir(tel); await seConnecter(tel, 'premium@exemple.fr', 'secret12');
    await attendre(tel, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'téléphone branché');
    await tel.evaluate(i => { BK.Store.updateBet(i, { status: 'void' }, { manual: true }); }, id);
    await envoye(tel, 1);
    await page.evaluate(() => { const b = BK.Store.state.bets[0]; b.status = 'pending'; b.manualLock = false; b.settledAt = null; b.selections[0].result = 'pending'; BK.Store.luA = 0; BK.App.app.lastSettle = 0; document.dispatchEvent(new Event('visibilitychange')); });
    await attendre(page, () => BK.Store.state.bets[0].status !== 'pending', null, 'relu');
    await page.waitForTimeout(600);
    await envoye(page, 1);
    assert.deepEqual(await page.evaluate(() => [BK.Store.state.bets[0].status, BK.Store.state.bets[0].manualLock]), ['void', true]);
    await tel.evaluate(() => { BK.Store.luA = 0; }); await tel.evaluate(() => BK.Store.rafraichir(0));
    assert.equal(await tel.evaluate(() => BK.Store.state.bets[0].status), 'void', 'le téléphone garde aussi son choix');
  });
};
