/* ══════════════════════════════════════════════════════════════════════════
   Essais de l'option MatchUp dans un vrai navigateur : choisir un match suffit,
   la vitesse du court, l'altitude, l'écart d'Elo, la forme, le service et les
   face-à-face partent avec le pari, puis découpent l'analyse. Réservé à MatchUp
   Premium : rien n'en est lu ni montré aux autres.

     node tests/navigateur.js matchup      (lancés par tests/navigateur.js)

   Les cartes et les vitesses viennent de tests/simulation.js (programme).
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, ouvrir, attendre, voir, texte, onglet, sousOnglet, seConnecter, abonneProgramme, deborde }) => {
  const nu = s => s.replace(/\s+/g, ' ').trim(), REGLAGES = { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 };
  const lu = (page, sel) => page.locator(sel).first().innerText({ timeout: T }).then(nu);
  const lignes = (page, sel) => page.$$eval(sel + ' tr', l => l.map(r => [...r.children].map(c => c.innerText.replace(/\s+/g, ' ').trim())));
  /** Un compte MatchUp Premium branché, programme et vitesses lus. */
  async function premium(page, monde, paris) {
    page.setDefaultTimeout(T);
    const c = monde.compte({ email: 'premium@exemple.fr', premium: true, reglages: REGLAGES, paris: paris || [] });
    await ouvrir(page);
    await seConnecter(page, 'premium@exemple.fr', 'secret12');
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte branché');
    return c;
  }
  const VITE = [['Lyon', 'Hard', 80, 170], ['Bogota', 'Clay', 25, 2600], ['Halle', 'Grass', 66, 130]];
  /** n paris réglés reliés au programme ; les `vieux` premiers datent d'avant ces relevés. */
  const saison = (n, vieux) => Array.from({ length: n }, (_, i) => {
    const t = VITE[i % 3], won = t[2] > 60 ? i % 4 !== 0 : i % 4 === 1, jour = sim.dans(-(n - i + 2)).slice(0, 10);
    const mu = Object.assign({ id: 'x' + i, src: 'atp', full: true, circuit: 'ATP', tournament: t[0], country: null, surface: t[1], indoor: false, round: '8e de finale', roundGroup: 'Premiers tours', day: jour, time: '14:00', start: Date.parse(jour + 'T13:00:00Z'),
      pa: 'Joueur ' + i, pb: 'Autre ' + i, odds: [2, 1.8], mkt: [2, 1.8], pMkt: [0.48, 0.52], pModel: [0.48, 0.52], arch: [['Big Server', 'Pur Terrien'][i % 2], 'Solide Polyvalente'], styleEdge: [0, 0] },
    i < vieux ? {} : { speed: t[2], alt: t[3], elo: [1800 + (i % 5 - 2) * 80, 1800], form: [0.7, 0.5 + i % 3 / 10], srv: [60, 45 + i % 30], h2h: [i % 3, i % 2] });
    return sim.pari(i, { id: 'mu' + String(i).padStart(5, '0'), betDate: jour, eventDate: jour, createdAt: jour + 'T09:00:00.000Z', updatedAt: jour + 'T21:00:00.000Z', settledAt: jour + 'T21:00:00.000Z', sport: 'Tennis', competition: t[0], totalOdds: 2,
      status: won ? 'won' : 'lost', source: 'matchup', selections: [{ event: mu.pa + ' - ' + mu.pb, market: 'Vainqueur du match', pick: mu.pa, sport: 'Tennis', comp: t[0], odds: 2, result: won ? 'won' : 'lost', mk: { type: 'winner', side: 'A' }, mu, settle: null, review: null }] });
  });

  const DISTANTS = /^https:\/\/matchup-tennis\.fr\/(horaire|drapeaux)\.js$/;
  const drapeau = (r, d) => r.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.tFlag = function () { return "' + d + '"; };' });
  scenario('ouverture : matchup-tennis.fr ne répond pas, l\'outil s\'ouvre et marche ; les heures et les drapeaux se posent à leur arrivée', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    // Les deux fichiers de MatchUp sont demandés, et restent sans réponse.
    const retenus = [];
    await page.route(DISTANTS, r => { retenus.push(r); });
    monde.compte({ email: 'premium@exemple.fr', premium: true, reglages: REGLAGES, paris: saison(6, 0) });
    await page.goto(sim.APP, { waitUntil: 'commit' });
    await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'l\'outil ouvert sans ces deux fichiers');
    assert.deepEqual(retenus.map(r => r.request().url().split('/').pop()).sort(), ['drapeaux.js', 'horaire.js'], 'demandés une fois chacun');
    // Le jour reste celui de Paris, même sur un appareil réglé ailleurs.
    assert.equal(await page.evaluate(() => BK.U.today(Date.parse('2026-12-24T23:30:00Z'))), '2026-12-25');
    await seConnecter(page, 'premium@exemple.fr', 'secret12');
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte branché');
    const drapeaux = v => page.$$eval(v + ' .flag', l => [...new Set(l.map(x => x.textContent.trim()))]);
    await attendre(page, () => document.querySelectorAll('#v-dash .flag').length, null, 'les paris du compte');
    assert.deepEqual(await drapeaux('#v-dash'), ['🎾'], 'l\'icône du sport en attendant');
    // Le programme, lui, attend les heures : aucun match n'est montré sans la sienne.
    await onglet(page, 'add');
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => BK.MU.state.cards.length), 0, 'pas de match sans son heure');
    for (const r of retenus) await (/horaire/.test(r.request().url()) ? r.fallback() : drapeau(r, '🇫🇷'));
    await attendre(page, () => BK.MU.state.cards.length > 3 && BK.MU.state.cards.every(c => c.start && /^\d\d:\d\d$/.test(c.time)), null, 'les matchs, avec leur heure');
    await attendre(page, () => /🇫🇷/.test(document.querySelector('#v-add').textContent), null, 'les drapeaux du programme');
    await onglet(page, 'dash');
    assert.deepEqual(await drapeaux('#v-dash'), ['🇫🇷'], 'les drapeaux des paris');
  });

  scenario('ouverture : un fichier de MatchUp perdu est redemandé au retour du réseau, sans recharger la page', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    let demandes = 0, panne = true;
    await page.route(DISTANTS, r => { if (!/drapeaux/.test(r.request().url())) return r.fallback(); demandes++; return panne ? r.abort('connectionreset') : drapeau(r, '🇮🇹'); });
    await premium(page, monde, saison(3, 0));
    await attendre(page, () => document.querySelectorAll('#v-dash .flag').length, null, 'les paris du compte');
    assert.equal(await page.$eval('#v-dash .flag', x => x.textContent.trim()), '🎾');
    const avant = demandes;
    panne = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await attendre(page, () => /🇮🇹/.test(document.querySelector('#v-dash').textContent), null, 'les drapeaux, redemandés');
    assert.equal(demandes, avant + 1, 'une seule demande de plus');
    // Là, ils ne sont plus demandés.
    await page.evaluate(() => { window.dispatchEvent(new Event('online')); window.dispatchEvent(new Event('focus')); });
    await page.waitForTimeout(300);
    assert.equal(demandes, avant + 1);
  });

  scenario('ouverture : tous les fichiers de l\'outil sont demandés ensemble, jamais l\'un après l\'autre', async ({ page }) => {
    // Rien n'est rendu tant que tout n'est pas demandé : l'un après l'autre, le premier attendrait pour toujours.
    const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'app.html'), 'utf8');
    const prevus = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(x => sim.SITE + x[1]), demandes = [];
    assert.ok(prevus.length > 35, prevus.length + ' fichiers');
    let rendre;
    const tous = new Promise(ok => { rendre = ok; });
    await page.route(u => prevus.includes(u.href), async r => {
      demandes.push(r.request().url());
      if (demandes.length === prevus.length) rendre();
      await tous;
      return r.fallback();
    });
    await page.goto(sim.APP, { waitUntil: 'commit' });
    await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'l\'outil ouvert');
    assert.deepEqual(demandes.slice().sort(), prevus.slice().sort(), 'chacun demandé une fois');
  });

  scenario('ouverture : le mode hors ligne s\'installe même si matchup-tennis.fr n\'en finit pas de répondre', async ({ page }) => {
    await page.route(DISTANTS, () => { /* jamais de réponse */ });
    await page.goto(sim.APP, { waitUntil: 'commit' });
    await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'l\'outil ouvert');
    assert.equal(await page.evaluate(() => document.readyState), 'interactive', 'la page attend encore');
    await attendre(page, () => navigator.serviceWorker.controller, null, 'mode hors ligne installé');
  }, { sw: true });

  scenario('matchup : choisir un match suffit — court, altitude, Elo, forme, service et face-à-face partent avec le pari, se lisent au ticket et sur sa fiche', async ({ page, monde }) => {
    const c = await premium(page, monde);
    await onglet(page, 'add');
    await attendre(page, () => BK.MU.state.cards.some(x => x.speed != null), null, 'vitesses lues');
    await page.click('#v-add [data-act=day][data-day=all]');      // le Challenger est dans cinq heures : demain, passé 19 h
    // Le court se lit dans l'en-tête du tournoi ; pas encore mesuré, on n'en dit rien.
    const tetes = async () => (await page.$$eval('#v-add .thead', l => l.map(x => x.innerText))).map(nu);
    await attendre(page, () => /court rapide/.test(document.querySelector('#v-add').innerText), null, 'vitesse dans l\'en-tête');
    const t = await tetes();
    assert.match(t.find(x => /Paris Indoor/.test(x)), /ATP 250 · Dur \(salle\) · court rapide · \d/);
    assert.match(t.find(x => /Challenger Lyon/.test(x)), /Terre · 1 230 m d'altitude · \d/);
    // Au ticket : une ligne, puis le détail si on l'ouvre.
    await page.click('#v-add [data-act=pick][data-key="atp:A1"][data-side=A]');
    const S = '#v-add .leg.linked', D = S + ' .mx-d';
    assert.equal(await lu(page, D + ' summary em'), 'Court rapide · Elo +86 · forme 74 % / 61 % · face-à-face 2-1');
    assert.equal(await page.locator(D + ' table').isVisible(), false, 'replié par défaut');
    await page.click(D + ' summary');
    assert.deepEqual(await lignes(page, D), [['Martin ton joueur', '', 'Rossi'], ['1 902', 'Elo sur dur', '1 816'], ['74 %', 'Forme', '61 %'], ['82/100', 'Service', '47/100'], ['2', 'Face-à-face', '1'], ['Big Server', 'Style', 'Counter Puncher Offensif']]);
    assert.deepEqual(await page.$$eval(D + ' .mx-l .chip', l => l.map(x => x.innerText)), ['Dur (salle)', 'Court rapide (72/100)', 'En plaine']);
    // L'autre joueur : les mêmes chiffres, vus de son côté ; le détail reste ouvert.
    await page.selectOption(S + ' [data-f=side]', 'B');
    await attendre(page, () => /Elo −86/.test(document.querySelector('#v-add .mx-d summary').textContent), null, 'vu de l\'autre côté');
    assert.equal(await lu(page, D + ' summary em'), 'Court rapide · Elo −86 · forme 61 % / 74 % · face-à-face 1-2');
    assert.ok(await page.locator(D + ' table').isVisible(), 'il reste ouvert');
    assert.deepEqual((await lignes(page, D))[0], ['Martin', '', 'Rossi ton joueur']);
    for (const [w, h] of [[320, 640], [390, 800], [768, 1024], [1280, 900]]) assert.deepEqual(await deborde(page, w, h), [], 'ticket à ' + w);
    // La mise tapée, puis un appui sur la ligne : il compte, le panneau se replie.
    await page.fill('#bk-slip input[name=stake]', '20');
    await page.click(D + ' summary em .mx-i');
    assert.equal(await page.locator(D + ' table').isVisible(), false, 'replié d\'un appui');
    await page.click('#bk-slip button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 1 && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'pari envoyé');
    const mu = [...c.paris.values()][0].selections[0].mu;
    assert.deepEqual([mu.speed, mu.alt, mu.elo, mu.form, mu.srv, mu.h2h], [72, 35, [1902, 1816], [0.74, 0.61], [82, 47], [2, 1]]);
    // Sur la fiche du pari : comme au moment où il a été pris.
    await page.evaluate(() => BK.Fiche.ouvrir(BK.Store.state.bets[0].id));
    assert.deepEqual((await lignes(page, '#bk-modal .mx'))[1], ['1 902', 'Elo sur dur', '1 816']);
    for (const [w, h] of [[320, 640], [390, 800], [1280, 900]]) assert.deepEqual(await deborde(page, w, h), [], 'fiche à ' + w);
    await page.evaluate(() => BK.UI.closeModal());
    // Jamais joués l'un contre l'autre, court pas mesuré : dit, ou tu ; rien d'inventé.
    await page.evaluate(() => { const x = BK.MU.state.cards.find(y => y.id === 'A2'); BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', source: 'matchup', selections: [{ mu: BK.MU.snapshot(x), mk: { type: 'games_ou', ou: 'over', line: 21.5 }, odds: 1.8 }] }); BK.Fiche.ouvrir(BK.Store.state.bets.find(b => b.stake === 10).id); });
    const f = await lignes(page, '#bk-modal .mx');
    assert.deepEqual(f[0], ['Berg', '', 'Novak'], 'un total : personne n\'est « ton joueur »');
    assert.deepEqual(f.find(x => /rencontre/.test(x[0])), ['Première rencontre']);
    assert.deepEqual(await page.$$eval('#bk-modal .mx-l .chip', l => l.map(x => x.innerText.replace(/\s/g, ' '))), ['Terre', 'Altitude 1 230 m']);
    // Les vitesses : un fichier public, lu une fois par circuit et sans jeton.
    const vit = monde.data.filter(x => /^currentEditionSpeed/.test(x.fichier));
    assert.deepEqual(vit.map(x => [x.fichier, x.jeton]).sort(), [['currentEditionSpeed', false], ['currentEditionSpeed_wta', false]]);
  });

  scenario('matchup : sans Premium, aucun de ces relevés n\'est lu ni montré (visiteur, abonné à 5 €, carte réduite)', async ({ page, monde, appareil }) => {
    page.setDefaultTimeout(T);
    await ouvrir(page);
    await onglet(page, 'add');
    await attendre(page, () => !!document.querySelector('#v-add .xp'), null, 'page ouverte');
    const ab = await appareil();
    await abonneProgramme(ab, monde, 'cinq@exemple.fr');
    await ab.evaluate(() => BK.MU.load());
    assert.equal(await ab.locator('.mx-d').count(), 0);
    assert.deepEqual(monde.data, [], 'aucune lecture de MatchUp');
    // Un pari relié gardé d'une carte réduite : réservé, et aucun chiffre.
    await ab.evaluate(() => { const b = BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', selections: [{ odds: 1.8, mk: { type: 'winner', side: 'A' }, mu: { id: 'Z', src: 'atp', full: false, tournament: 'Lyon', surface: 'Hard', pa: 'Lucas Martin', pb: 'Paolo Rossi', day: BK.U.today(), alt: 900, elo: [1900, 1800] } }] }); BK.Fiche.ouvrir(b.id); });
    await voir(ab, 'réservées aux abonnés', '#bk-modal');
    assert.equal(await ab.locator('#bk-modal .mx').count(), 0);
    assert.deepEqual(monde.data, []);
  });

  scenario('matchup : l\'analyse par famille (les joueurs, le court, le pari), ce qui réussit et ce qui coûte ; les paris d\'avant ces relevés sont dits à part', async ({ page, monde }) => {
    await premium(page, monde, saison(72, 12));
    await onglet(page, 'ana');
    await sousOnglet(page, 'mu');
    const A = '#v-ana', noms = sel => page.$$eval(sel, l => l.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
    // Ce qui sort du lot : le court d'abord cherché parmi les paris qui en ont un, jamais « inconnu » ni « non relevé ».
    const dits = await noms(A + ' .mu-s .pr-p b:first-child');
    assert.ok(dits.length >= 2 && !dits.some(x => /inconnu|relevé|neutre|proches/i.test(x)), dits.join(' | '));
    assert.deepEqual(await noms(A + ' .mu-f button'), ['Les joueurs', 'Le court', 'Le pari']);
    assert.deepEqual(await noms(A + ' [data-act=mutab]'), ['Style adverse', 'Elo', 'Forme', 'Service', 'Face-à-face', 'Style joué', 'Matchup', 'Avantage de style']);
    await page.click(A + ' [data-act=mufam][data-f=lieu]');
    assert.deepEqual(await noms(A + ' [data-act=mutab]'), ['Surface', 'Vitesse', 'Altitude', 'Circuit', 'Tour']);
    await page.click(A + ' [data-act=mutab][data-tab=muSpeed]');
    const l = await noms(A + ' [data-z=mu] .srow:not(.head) .srow-k');
    assert.deepEqual(l, ['Court lent', 'Court rapide', 'Court très rapide']);
    assert.match(await lu(page, A + ' [data-z=mu]'), /12 paris plus anciens n'ont pas ce relevé : il est gardé avec chaque pari depuis le 23 décembre 2026/);
    // Chaque famille se souvient de ce qu'on y regardait ; au retour sur l'Analyse aussi.
    await page.click(A + ' [data-act=mufam][data-f=pari]');
    assert.equal(await texte(page, A + ' .mu-t'), 'Avec ou contre la value MatchUp');
    await page.click(A + ' [data-act=mufam][data-f=lieu]');
    assert.equal(await texte(page, A + ' .mu-t'), 'Vitesse du court');
    await onglet(page, 'dash');
    await onglet(page, 'ana');
    assert.equal(await texte(page, A + ' .mu-t'), 'Vitesse du court');
    assert.equal(await page.getAttribute(A + ' [data-act=mufam][data-f=lieu]', 'aria-pressed'), 'true');
    for (const f of ['duel', 'lieu', 'pari']) {
      await page.click(A + ' [data-act=mufam][data-f=' + f + ']');
      for (const [w, h] of [[320, 640], [390, 800], [1280, 900]]) assert.deepEqual(await deborde(page, w, h), [], f + ' à ' + w);
    }
    // Le profil en parle aussi ; la carte à partager, jamais.
    await page.evaluate(() => { window.__mots = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { window.__mots.push(String(t)); return f.apply(this, arguments); }; BK.Profil.carte(); });
    await attendre(page, () => window.__mots.length > 5, null, 'carte dessinée');
    const mots = await page.evaluate(() => window.__mots.join(' | '));
    assert.ok(!/court (très )?(lent|rapide|moyen)|elo |altitude|face-à-face|en forme|sert mieux/i.test(mots), mots.slice(0, 900));
  });

  scenario('matchup : des matchs hommes ou femmes qui ne répondent pas, c\'est dit, et les derniers connus restent ; le programme laissé ouvert se relit seul', async ({ page, monde }) => {
    const L = '#v-add [data-z=plist]', DIT = L + ' .hors', lus = f => monde.data.filter(d => d.fichier === f).length;
    monde.refusData = { matches: 2 };                 // refusé, relu, refusé encore
    await premium(page, monde);
    await onglet(page, 'add');
    await page.click('#v-add [data-act=day][data-day=all]');
    await voir(page, 'Anna Keller', L);
    assert.match(await lu(page, DIT), /^Le programme des hommes n'a pas répondu\. Réessayer$/);
    assert.equal(await page.locator(L, { hasText: 'Lucas Martin' }).count(), 0);
    for (const [w, h] of [[320, 640], [390, 800], [1280, 900]]) assert.deepEqual(await deborde(page, w, h), [], 'à ' + w);
    await page.click(DIT + ' [data-act=reload]');
    await voir(page, 'Lucas Martin', L);
    await voir(page, 'Anna Keller', L);
    assert.equal(await page.locator(DIT).count(), 0);
    // Un seul refus : relu dans la foulée, rien à dire.
    let n = lus('matches_wta');
    monde.refusData = { matches_wta: 1 };
    await page.evaluate(() => BK.MU.load(true).then(() => BK.Add.prog()));
    assert.equal(lus('matches_wta'), n + 2);
    assert.equal(await page.locator(DIT).count(), 0);
    // Les femmes ne répondent plus : leurs derniers matchs restent, et c'est dit.
    monde.refusData = { matches_wta: 2 };
    await page.evaluate(() => BK.MU.load(true).then(() => BK.Add.prog()));
    assert.match(await lu(page, DIT), /^Le programme des femmes n'a pas répondu : voici le dernier connu\. Réessayer$/);
    await voir(page, 'Anna Keller', L);
    // Le lendemain, l'appli est restée ouverte : au retour, le programme est relu, une seule fois.
    monde.cartes = (f, x) => (f === 'matches_wta' ? x.concat(Object.assign({}, x[0], { id: 'W2', pa: 'Clara Novak', pb: 'Elsa Lund' })) : x);
    n = lus('matches');
    await page.evaluate(() => { BK.MU.state.at -= 9 * 3600e3; document.dispatchEvent(new Event('visibilitychange')); });
    await voir(page, 'Clara Novak', L);
    assert.equal(await page.locator(DIT).count(), 0);
    await page.waitForTimeout(700);
    assert.equal(lus('matches'), n + 1, 'relu une fois, pas en boucle');
  });

  scenario('un clic n\'est jamais perdu : le compte ou le programme qui répondent pendant l\'appui attendent qu\'il soit fini', async ({ page, monde }) => {
    await premium(page, monde, [1, 2, 3].map(i => sim.pari(i, { id: 'appui' + i, status: 'pending', settledAt: null })));
    /** Bouton enfoncé, la page reçoit une réponse (`pendant`), deux images passent, bouton relâché. Rend [toujours là sous le doigt ?, redessiné ensuite ?]. */
    const cliquer = async (sel, pendant) => {
      const b = page.locator(sel).first();
      await b.scrollIntoViewIfNeeded();
      const r = await b.boundingBox();
      await b.evaluate(e => { window.__cible = e; });
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await page.mouse.down();
      await page.evaluate(pendant);
      const la = await page.evaluate(() => new Promise(ok => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => ok(document.contains(window.__cible)))), 60)));
      await page.mouse.up();
      await page.waitForFunction(() => !document.contains(window.__cible), null, { timeout: T }).catch(() => { throw new Error('jamais redessiné : ' + sel); });
      return la;
    };
    await onglet(page, 'dash');
    assert.equal(await cliquer('#v-dash [data-act=edit][data-id=appui2]', "void BK.Store.updateBet('appui1', { notes: 'arrivée entre-temps' })"), true, 'accueil : rien ne bouge sous le doigt');
    await voir(page, 'Modifier le pari', '#bk-modal [data-z=mtitle]');
    await page.evaluate(() => BK.UI.closeModal());
    await onglet(page, 'add');
    await page.click('#v-add [data-act=day][data-day=all]');         // passé 22 h, « dans deux heures » est demain
    await voir(page, 'Lucas Martin', '#v-add [data-z=plist]');
    // Le programme périmé se relit ; sa réponse, retenue ici, n'arrive que bouton enfoncé.
    await page.evaluate(() => {
      const f = window.fetch, l = [];
      window.fetch = (...a) => f(...a).then(r => new Promise(ok => l.push(() => ok(r))));
      window.__lacher = () => { window.fetch = f; l.forEach(x => x()); return new Promise(ok => { const v = setInterval(() => { if (Date.now() - BK.MU.state.at < 60e3) { clearInterval(v); ok(); } }, 5); }); };
      window.__recues = l;
      BK.MU.state.at -= 9 * 3600e3; BK.Add.reprendre();
    });
    await attendre(page, () => window.__recues.length >= 2, null, 'réponses retenues');
    assert.equal(await cliquer('#v-add [data-act=pick][data-key="atp:A1"][data-side=A]', 'window.__lacher()'), true, 'programme : rien ne bouge sous le doigt');
    await attendre(page, () => /Martin/.test((document.querySelector('#bk-slip .leg.linked') || {}).textContent || ''), null, 'le match est au ticket');
    // Un message qui passe (« Pari enregistré ✓ ») flotte quelques secondes au-dessus de la page : l'appui va au bouton dessous, à côté comme dessus.
    assert.deepEqual(await page.evaluate(() => {
      BK.UI.toast('Un message qui passe', 'ok');
      const z = document.getElementById('bk-toasts'), r = z.lastChild.getBoundingClientRect(), l = z.getBoundingClientRect(), y = r.top + r.height / 2;
      return [r.left + r.width / 2, l.left + 3].map(x => { const e = document.elementFromPoint(x, y); return !!e && !e.closest('#bk-toasts'); });
    }), [true, true], 'le message laisse passer l\'appui');
  });

  scenario('matchup : un court mesuré après le pari se complète tout seul, même pour un pari réglé à la main ; envoyé une seule fois', async ({ page, monde }) => {
    const [p, q] = saison(2, 0), hier = sim.dans(-1).slice(0, 10), vieux = sim.dans(-40).slice(0, 10);
    // Pris avant que « Paris Indoor » soit mesuré, réglé à la main ; et un pari trop ancien pour l'édition en cours.
    Object.assign(p.selections[0].mu, { tournament: 'Paris Indoor', day: hier, speed: null }); Object.assign(p, { manualLock: true, eventDate: hier, betDate: hier });
    Object.assign(q.selections[0].mu, { tournament: 'Paris Indoor', day: vieux, speed: null });
    const c = await premium(page, monde, [p, q]);
    await attendre(page, id => BK.Store.state.bets.find(b => b.id === id).selections[0].mu.speed === 72 && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, p.id, 'vitesse posée et envoyée');
    const enBase = c.paris.get(p.id);
    assert.deepEqual([enBase.selections[0].mu.speed, enBase.status, enBase.manualLock, enBase.selections[0].mu.elo], [72, p.status, true, p.selections[0].mu.elo]);
    assert.equal(c.paris.get(q.id).selections[0].mu.speed, null, 'une édition d\'il y a 40 jours n\'est plus celle du fichier');
    const envois = () => monde.requetes.filter(r => r.svc === 'bankroll' && r.corps && r.corps.op === 'upsert').length, n = envois();
    assert.equal(n, 1);
    await page.reload({ waitUntil: 'load' });
    await attendre(page, () => window.BK && BK.Store && BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'relu');
    await page.waitForTimeout(900);
    assert.equal(envois(), n, 'rien à renvoyer');
  });
};
