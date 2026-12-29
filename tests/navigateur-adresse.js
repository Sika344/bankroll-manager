/* ══════════════════════════════════════════════════════════════════════════
   Essais du navigateur : le site change d'adresse (js/adresse.js). Les deux
   adresses sont servies ensemble par tests/simulation.js, chacune avec son
   stockage, comme dans un vrai navigateur. Chargé par tests/navigateur.js,
   qui prête ses outils.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
module.exports = function ({ scenario, sim, assert, T, attendre, voir, seConnecter, bankrollDeDepart, capture, deborde }) {
  const A = sim.ANCIENNE, N = 'https://bankroll-nouvelle.fr/';
  const pret = page => attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'démarrage du site');
  /** Une page de l'ancienne adresse, qui ne renvoie pas encore (ou plus). */
  async function ancienne(page, monde, suite) {
    monde.nouvelle = '';
    await page.goto(A + suite, { waitUntil: 'load' });
    monde.nouvelle = N;
  }
  /** Un lien de l'ancienne adresse : où il mène. */
  async function suivre(page, lien, arrivee) {
    await page.goto('about:blank');            // sinon, d'un onglet à l'autre de la même page, rien ne se recharge
    await page.goto(A + lien, { waitUntil: 'commit' });
    await page.waitForURL(N + arrivee, { timeout: T, waitUntil: 'load' });
  }
  const paris = page => page.evaluate(() => BK.Store.state.bets.map(b => b.selections[0].event).sort());
  const noter = (page, l) => page.evaluate(x => x.forEach(e => BK.Store.addBet({ sport: 'Football', selections: [{ event: e, pick: e.split(' - ')[0], odds: 1.9 }], stake: 10, bookmaker: 'Winamax' })), l);

  scenario('changement d\'adresse : un visiteur est envoyé au même endroit, sans voir l\'outil d\'ici démarrer', async ({ page, monde }) => {
    monde.nouvelle = N;
    await suivre(page, '', '');
    await voir(page, 'Sais-tu vraiment');
    await suivre(page, '?utm_source=x#tarifs', '?utm_source=x#tarifs');
    // L'outil, un onglet, une invitation (passée par la page de vente, comme les liens déjà envoyés) : le mode potes est de côté.
    await suivre(page, 'app.html#set', 'app.html#set');
    await pret(page);
    assert.ok(await page.locator('#v-set').isVisible());
    await suivre(page, '#rejoindre-0123456789ab', 'app.html#dash');
    await pret(page);
    await voir(page, 'Les groupes de potes sont fermés pour l\'instant.', '#bk-toasts');
    assert.equal(await page.locator('#bk-modal:not([hidden])').count(), 0, 'pas de fenêtre : rien à retrouver');
    // Le retour arrière ne repasse pas par l'ancienne adresse.
    const vus = [];
    page.on('request', r => { if (r.url().startsWith(A)) vus.push(r.url().slice(A.length).replace(/\?.*/, '')); });
    await suivre(page, 'app.html', 'app.html');
    await pret(page);
    // Ses scripts sont demandés ensemble, mais aucun ne travaille : ni compte, ni résultats, ni stockage.
    assert.ok(vus.includes('js/adresse.js'), vus.join());
    monde.nouvelle = '';
    await page.goto(A + 'cgv.html', { waitUntil: 'load' });
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [], 'l\'outil de l\'ancienne adresse n\'a rien écrit');
  }, { potes: false });

  scenario('changement d\'adresse : mode potes ouvert, une invitation déjà envoyée arrive à bon port', async ({ page, monde }) => {
    monde.nouvelle = N;
    monde.potes = false;                       // l'invitation est gardée ; la suivre est l'affaire des essais du mode potes
    await suivre(page, '#rejoindre-0123456789ab', 'app.html#potes');
    await pret(page);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('bk_invit_v1'))), '0123456789ab');
    assert.equal(await page.locator('#bk-modal:not([hidden])').count(), 0, 'pas de fenêtre : rien à retrouver');
  }, { potes: true });

  scenario('changement d\'adresse : les paris notés sans compte suivent, une seule fois', async ({ page, monde }) => {
    await ancienne(page, monde, 'app.html');
    await pret(page);
    await bankrollDeDepart(page, 500);
    await noter(page, ['Lens - Lille', 'Nîmes - Béziers', 'PSG - Lyon']);
    await suivre(page, 'app.html#hist', 'app.html#hist');
    await pret(page);
    await voir(page, 'tes 3 paris t\'ont suivi', '#bk-toasts');
    await voir(page, 'Nîmes', '#v-hist');
    await capture(page, '70-changement-adresse');
    assert.deepEqual(await page.evaluate(() => [BK.Store.mode, BK.Store.state.settings.initialBankroll, BK.Store.essai().restants]), ['device', 500, 17]);
    assert.equal(await page.locator('#bk-modal:not([hidden])').count(), 0, 'sans compte : aucune connexion demandée');
    assert.deepEqual(await deborde(page), []);
    // Un pari effacé ici ne revient pas par un vieux lien ; la page de vente de l'ancienne adresse mène droit à ses paris.
    await page.evaluate(() => BK.Store.deleteBet(BK.Store.state.bets.find(b => /Lens/.test(b.selections[0].event)).id));
    await suivre(page, '', 'app.html');
    await pret(page);
    await attendre(page, () => BK.Store.state.bets.length === 2, null, 'les deux paris qui restent');
    assert.deepEqual(await paris(page), ['Nîmes - Béziers', 'PSG - Lyon']);
    assert.ok(!(await page.locator('#bk-toasts').innerText()).includes('suivi'));
    // À la page suivante, tout est encore là : gardé sur l'appareil.
    await page.reload({ waitUntil: 'load' });
    await pret(page);
    assert.deepEqual(await paris(page), ['Nîmes - Béziers', 'PSG - Lyon']);
    // Et l'ancienne adresse n'a rien perdu.
    await ancienne(page, monde, 'app.html');
    await pret(page);
    assert.equal((await paris(page)).length, 3);
  });

  scenario('changement d\'adresse : connecté à l\'ancienne, on se reconnecte une fois à la nouvelle', async ({ page, monde }) => {
    const c = monde.compte({ email: 'abonne@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(20), client: true }, paris: [1, 2, 3].map(i => sim.pari(i)) });
    await ancienne(page, monde, 'app.html');
    await pret(page);
    await seConnecter(page, c.email, 'secret12');
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 3, null, 'les paris du compte');
    // Un pari noté pendant une coupure attend son envoi : l'ancienne adresse le finit avant de laisser partir.
    monde.horsLigne = true;
    await noter(page, ['Metz - Nancy']);
    await attendre(page, () => BK.Store._queue().length === 1, null, 'le pari en attente');
    monde.horsLigne = false;
    await page.goto(A + 'app.html', { waitUntil: 'load' });
    await pret(page);
    await attendre(page, () => BK.Store.mode === 'cloud' && !BK.Store._queue().length, null, 'l\'envoi fini à l\'ancienne adresse');
    assert.equal(page.url().split('#')[0], A + 'app.html');
    assert.equal(c.paris.size, 4);
    // La fois d'après, tout est parti : on déménage.
    await suivre(page, 'app.html#hist', 'app.html#hist');
    await pret(page);
    await voir(page, 'Le site a changé d\'adresse : reconnecte-toi ici pour retrouver ton compte.', '#bk-modal');
    await capture(page, '71-changement-adresse-connexion', '.bk-mbox', true);
    assert.deepEqual(await deborde(page), []);
    await page.fill('#bk-modal form[data-form=login] input[name=email]', c.email);
    await page.fill('#bk-modal form[data-form=login] input[name=password]', 'secret12');
    await page.click('#bk-modal form[data-form=login] button[type=submit]');
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 4, null, 'les paris du compte, ici aussi');
    // Un vieux lien, une fois reconnecté ici : ni fenêtre, ni paris en double.
    await suivre(page, 'app.html#hist', 'app.html#hist');
    await pret(page);
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status !== 'loading', null, 'le compte relu');
    assert.equal(await page.locator('#bk-modal:not([hidden])').count(), 0);
    assert.equal(await page.evaluate(() => BK.Store.state.bets.length + '/' + BK.Store.offers.merge), '4/0');
  });
};
