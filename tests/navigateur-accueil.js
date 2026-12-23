/* ══════════════════════════════════════════════════════════════════════════
   Essais de l'accueil du visiteur dans un vrai navigateur (js/vitrine.js,
   js/avant.js) : le ticket rapide en exemple s'anime sans rien bouger autour,
   chaque exemple s'ouvre à l'identique dans le vrai ticket, l'accroche ne
   clignote jamais chez quelqu'un qui a déjà des paris, et la bankroll de
   départ se demande jusqu'à ce qu'elle soit donnée.

     node tests/navigateur.js accueil      (lancés par tests/navigateur.js)

   Le temps de l'animation est celui de Playwright (page.clock) : les vingt
   secondes du défilé passent en un instant.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const V = require('./vitrine.js');

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, seConnecter, deborde }) => {
  const VIT = '#bk-vitrine', K = '#v-add .xp .xp-t', CHAMP = '#v-add .xp textarea', nu = s => s.replace(/\s+/g, ' ').trim();
  const TEXTES = V.EXEMPLES.map(x => x.t);
  /** L'exemple tel qu'il est à l'écran : la phrase, en cours ou non, les morceaux qu'on voit, la hauteur de la carte. */
  const carte = page => page.evaluate(() => {
    const z = document.getElementById('bk-vitrine'), e = z.querySelector('.vit-e.on'), l = x => x.textContent.replace(/\s+/g, ' ').trim();
    const vu = m => !z.classList.contains('ecrit') || m.classList.contains('vu');
    return { t: z.querySelector('[data-v=t]').textContent, i: [...z.querySelectorAll('.vit-e')].indexOf(e), ecrit: z.classList.contains('ecrit'), h: z.offsetHeight,
      point: [...z.querySelectorAll('.vit-d button')].map(b => b.getAttribute('aria-pressed')).indexOf('true'),
      lignes: [...e.querySelectorAll('.xp-l')].filter(vu).map(m => l(m.querySelector('b'))), chiffres: [...e.querySelectorAll('dd')].map(m => vu(m) ? l(m) : ''), mu: [...e.querySelectorAll('.vit-m')].filter(vu).map(l)[0] || '' };
  });
  const paris = page => page.evaluate(() => BK.Store.state.bets.length);

  scenario('accueil : le ticket se remplit pendant que la phrase s\'écrit, la carte ne bouge pas, et le défilé s\'arrête sur le premier exemple', async ({ page }) => {
    await page.clock.install();
    await ouvrir(page);
    const debut = await carte(page);
    assert.deepEqual([debut.t, debut.i, debut.point, debut.ecrit], [TEXTES[0], 0, 0, false], 'complet avant même l\'animation');
    assert.deepEqual([debut.lignes, debut.chiffres], [['Jannik Sinner'], ['1,85', '20 €', 'Winamax', '37,00 €']]);
    assert.ok(await page.locator('.bk-head h1').isVisible() && await page.locator(VIT + ' .vit-f .btn').isVisible());
    // L'observateur de visibilité tourne en vrai : on attend que la première phrase parte.
    await attendre(page, () => document.querySelector('.bk-head').offsetHeight > 0);
    const vues = []; let fini = 0;
    for (let k = 0; k < 400 && fini < 40; k++) {
      await page.clock.runFor(150);
      const c = await carte(page);
      assert.equal(c.h, debut.h, 'la carte garde sa hauteur : ' + c.t);
      assert.ok(TEXTES[c.i].startsWith(c.t), c.t);
      assert.equal(c.i, c.point, 'le point suit l\'exemple');
      vues.push(c);
      fini = vues.length > 60 && c.i === 0 && !c.ecrit ? fini + 1 : 0;
    }
    assert.ok(fini >= 40, 'le défilé s\'arrête');
    const ordre = vues.map(c => c.i).filter((x, i, l) => x !== l[i - 1]);
    assert.deepEqual(ordre, [0, 1, 2, 0], 'chaque exemple une fois, puis plus rien');
    // Au milieu d'une phrase : ce qui est compris se voit, le reste pas encore.
    const milieu = vues.find(c => c.i === 1 && c.lignes.length === 2 && !c.chiffres[0]);
    assert.ok(milieu && milieu.ecrit && milieu.t.length < TEXTES[1].length, 'les deux buteurs avant la cote');
    assert.ok(vues.some(c => c.i === 1 && !c.lignes.length), 'rien tant que rien n\'est compris');
    assert.deepEqual(vues.filter(c => c.i === 2 && !c.ecrit)[0].chiffres, ['2,60', '5 €', 'Unibet', '13,00 €']);
    assert.equal(await paris(page), 0, 'un exemple n\'est jamais un pari');
  });

  scenario('accueil : chaque exemple s\'ouvre dans le vrai ticket, à l\'identique ; « Essaie » donne un champ vide ; une phrase commencée reste', async ({ page }) => {
    await ouvrir(page);
    for (let i = 0; i < TEXTES.length; i++) {
      await page.click(VIT + ' [data-act=vit-voir][data-i="' + i + '"]');
      await attendre(page, t => { const z = document.getElementById('bk-vitrine'); return !z.classList.contains('ecrit') && z.querySelector('[data-v=t]').textContent === t; }, TEXTES[i], 'exemple ' + (i + 1) + ' écrit');
      const c = await carte(page);
      assert.equal(c.i, i);
      await page.click(VIT + ' .vit-p');
      await page.locator(K).waitFor({ timeout: T });
      assert.equal(await page.inputValue(CHAMP), TEXTES[i]);
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      const f = k => page.locator(K + ' [data-xp-f=' + k + ']').first().inputValue();
      assert.deepEqual(await page.$$eval(K + ' .xp-l .xp-m b', l => l.map(x => x.textContent.trim())), c.lignes, 'les mêmes lignes');
      assert.deepEqual([await f('cote'), await f('mise') + ' €', await f('livre')], c.chiffres.slice(0, 3), 'la même cote, la même mise, le même site');
      assert.match(nu(await page.innerText(K)), new RegExp('gain potentiel ' + c.chiffres[3]), 'le même gain');
      assert.equal(await page.locator(K + '.incomplet').count(), 0, 'rien ne manque');
      await page.evaluate(() => BK.Express.ecrire(''));
      await onglet(page, 'dash');
    }
    // Le relevé MatchUp montré est écrit comme le site l'écrit.
    const x = V.EXEMPLES[0].matchup;
    assert.equal(nu(await page.evaluate(m => { const d = document.createElement('div'); d.innerHTML = BK.Form.brefHTML(m, 'A'); return d.textContent; }, x)), nu(V.RELEVE));
    // « Essaie avec ton pari » : le champ, vide, prêt à écrire, et rien devant.
    await page.click(VIT + ' .vit-f .btn');
    await page.locator(CHAMP).waitFor({ timeout: T });
    assert.deepEqual(await page.evaluate(() => [document.activeElement.tagName, document.activeElement.value, location.hash]), ['TEXTAREA', '', '#add']);
    assert.equal(await page.locator('#bk-onboard form').isVisible(), false, 'la bankroll de départ se demande à l\'accueil, pas ici');
    // Ce qui est déjà écrit n'est jamais remplacé par un exemple.
    await page.fill(CHAMP, 'lens bat lille 12€');
    await onglet(page, 'dash');
    await page.click(VIT + ' .vit-p');
    assert.equal(await page.inputValue(CHAMP), 'lens bat lille 12€');
    assert.equal(await paris(page), 0);
  });

  scenario('accueil : le ticket en exemple se voit entier dès l\'ouverture, au-dessus de la barre d\'onglets, barres du navigateur comprises', async ({ page }) => {
    await ouvrir(page);
    // Largeur, hauteur vraiment visible (Safari ou Chrome, barres affichées), et ce qui doit s'y voir : la cote, la mise, le site et le gain, ou le bouton aussi.
    const ECRANS = MOBILE ? [[390, 664, '.vit-f'], [430, 739, '.vit-f'], [412, 732, '.vit-f'], [375, 553, '.vit-e.on .vit-g'], [360, 640, '.vit-e.on .vit-g']] : [[1280, 720, '.vit-f'], [1024, 700, '.vit-f']];
    for (const [w, h, sel] of ECRANS) {
      assert.deepEqual(await deborde(page, w, h), [], w + ' x ' + h);
      const [bas, limite] = await page.evaluate(s => {
        const n = document.querySelector('.bk-tabs'), fixe = getComputedStyle(n).position === 'fixed';
        return [document.querySelector('#bk-vitrine ' + s).getBoundingClientRect().bottom, fixe ? n.getBoundingClientRect().top : window.innerHeight];
      }, sel);
      assert.ok(bas <= limite, w + ' x ' + h + ' : ' + sel + ' finit à ' + Math.round(bas) + ', la place s\'arrête à ' + Math.round(limite));
    }
  });

  scenario('accueil : animations réduites, rien ne bouge ; la page tient sur un petit téléphone', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.install();
    if (MOBILE) await page.setViewportSize({ width: 320, height: 640 });
    await ouvrir(page);
    await page.clock.runFor(30000);
    assert.deepEqual([(await carte(page)).i, (await carte(page)).ecrit], [0, false]);
    await page.click(VIT + ' [data-act=vit-voir][data-i="2"]');
    const c = await carte(page);
    assert.deepEqual([c.i, c.t, c.ecrit, c.lignes], [2, TEXTES[2], false, ['Carlos Alcaraz', 'Los Angeles Lakers']], 'l\'exemple choisi, d\'un coup');
    assert.deepEqual(await deborde(page), []);
  });

  scenario('accueil : « où tu gagnes, où tu perds » donne les chiffres de l\'exemple complet ; MatchUp est à un geste ; un abonné ne le voit pas', async ({ page, ctx, monde }) => {
    await ouvrir(page);
    const APR = '#v-dash .apr', nb = s => nu(s).replace(/\u00a0|\u202f/g, ' ');
    const chiffres = (await page.$$eval(APR + ' .apr-v b', l => l.map(x => x.textContent))).map(nb), sports = (await page.$$eval(APR + ' .apr-b li', l => l.map(x => x.querySelector('.apr-n').firstChild.textContent + ' ' + x.querySelector('b').textContent))).map(nb);
    assert.match(await page.innerText(APR), /Exemple/, 'signalé comme exemple');
    assert.ok(sports.some(s => /\+/.test(s)) && sports.some(s => /−/.test(s)), 'des sports gagnants et perdants : ' + sports);
    const lien = page.locator('#v-dash .pont a');
    assert.deepEqual([await lien.getAttribute('href'), await lien.getAttribute('target'), await lien.getAttribute('rel')], ['https://matchup-tennis.fr/', '_blank', 'noopener']);
    await page.click('#v-dash [data-act=demo]');
    await attendre(page, () => BK.Store.mode === 'demo' && !!document.querySelector('#v-dash .hero'));
    const vrais = await page.evaluate(() => { const v = BK.Store.vue(), g = BK.Stats.global(v), e = x => (x < 0 ? '−' : '+') + BK.U.money(Math.abs(x), 'EUR');
      return { c: [e(g.profit), BK.U.pct(g.yield), String(g.nSettled)], s: BK.Stats.split(v, 'sport').map(x => x.key + ' ' + e(x.profit)) }; });
    assert.deepEqual(chiffres, vrais.c.map(nb), 'mêmes totaux');
    sports.forEach(s => assert.ok(vrais.s.map(nb).includes(s), s + ' : comme dans l\'exemple complet'));
    // Un abonné sans pari garde l'écran simple : il connaît déjà l'outil.
    const p2 = await ctx.newPage();
    monde.compte({ email: 'neuf@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true } });
    await ouvrir(p2); await seConnecter(p2, 'neuf@exemple.fr', 'secret12');
    await voir(p2, 'Aucun pari pour l\'instant', '#v-dash');
    assert.equal(await p2.locator('#v-dash .apr').count(), 0);
    assert.equal(await p2.locator(VIT).isVisible(), false);
  });

  scenario('accueil : avec des paris, un compte ou un autre onglet, l\'accroche ne se montre pas une image ; sans rien, elle reste', async ({ page, monde }) => {
    // Chaque image depuis le début du chargement : l'accroche était-elle visible ?
    await page.addInitScript(() => {
      window.__accroche = [];
      (function f() { const h = document.querySelector('.bk-head h1'); if (h) window.__accroche.push(!!h.offsetParent); requestAnimationFrame(f); })();
    });
    const vue = () => page.evaluate(() => window.__accroche.some(Boolean));
    // Une page qui se charge lentement : le style et le texte d'abord, les scripts bien après.
    await page.route('**/js/app.js*', async r => { await new Promise(ok => setTimeout(ok, 350)); await r.fallback(); });
    await ouvrir(page);
    assert.equal(await vue(), true, 'le visiteur la voit');
    await page.goto(sim.SITE + '#ana'); await page.reload(); await attendre(page, () => window.BK && BK.App && !document.documentElement.classList.contains('bk-connu'));
    assert.equal(await vue(), false, 'un autre onglet');
    await onglet(page, 'dash');
    assert.equal(await page.locator('.bk-head h1').isVisible(), true, 'elle revient sur l\'accueil du visiteur');
    await page.evaluate(() => { BK.Store.saveSettings({ initialBankroll: 500 }); BK.Store.addBet({ stake: 10, selections: [{ sport: 'Tennis', event: 'Jannik Sinner - Casper Ruud', odds: 1.8, mk: { type: 'winner', side: 'A' } }] }); });
    await page.goto(sim.SITE + '#dash'); await page.reload(); await voir(page, 'Bankroll actuelle', '#v-dash .hero');
    assert.equal(await vue(), false, 'des paris sur l\'appareil');
    await page.evaluate(() => BK.Store.resetAll());
    monde.compte({ email: 'abo@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true }, paris: [sim.pari(1)], reglages: { initialBankroll: 300, currency: 'EUR', initialized: true } });
    await seConnecter(page, 'abo@exemple.fr', 'secret12');
    await voir(page, 'Bankroll actuelle', '#v-dash .hero');
    await attendre(page, () => !!localStorage.getItem('bk_last_cloud_v2'));
    await page.reload(); await voir(page, 'Bankroll actuelle', '#v-dash .hero');
    assert.equal(await vue(), false, 'un compte');
  });

  scenario('accueil : la bankroll de départ se demande encore après un premier pari ; « Plus tard » la range, sans l\'oublier', async ({ page }) => {
    await ouvrir(page);
    await voir(page, 'Pour commencer : combien as-tu', '#bk-onboard');
    await page.click(VIT + ' .vit-p');
    await page.click(K + ' .xp-f .btn-primary');
    await voir(page, 'Pari enregistré ✓');
    await onglet(page, 'dash');
    await voir(page, 'Combien avais-tu sur tes comptes avant ton premier pari ?', '#bk-onboard');
    // Une saisie commencée n'est jamais effacée par ce qui arrive entre-temps.
    await page.fill('#bk-onboard [name=initialBankroll]', '25');
    await page.evaluate(() => BK.Store.addBet({ stake: 5, selections: [{ sport: 'Football', event: 'Lens - Lille', odds: 2, mk: { type: 'res', side: 'A' } }] }));
    await attendre(page, () => BK.Store.state.bets.length === 2);
    assert.equal(await page.inputValue('#bk-onboard [name=initialBankroll]'), '25');
    await page.click('#bk-onboard [data-act=depart-non]');
    await attendre(page, () => !document.querySelector('#bk-onboard form'));
    await voir(page, 'Indique ta bankroll de départ', '#v-dash .hero');
    await page.reload();
    await voir(page, 'Indique ta bankroll de départ', '#v-dash .hero');
    assert.equal(await page.locator('#bk-onboard form').count(), 0, 'elle ne revient pas');
    await page.click('#v-dash .hero [data-act=go]');
    await page.fill('#v-set [name=initialBankroll]', '250');
    await page.locator('#v-set form[data-form=bankroll] [type=submit]').first().click();
    await onglet(page, 'dash');
    await voir(page, 'Départ 250', '#v-dash .hero');
    // Une unité déjà réglée n'est pas perdue quand on ne donne que la bankroll.
    await page.evaluate(() => { localStorage.clear(); }); await page.reload();
    await voir(page, 'Pour commencer', '#bk-onboard');
    await page.evaluate(() => { BK.Store.saveSettings({ unitValue: 20 }); BK.Store.addBet({ stake: 5, selections: [{ sport: 'Football', event: 'Lens - Lille', odds: 2, mk: { type: 'res', side: 'A' } }] }); });
    await voir(page, 'Combien avais-tu', '#bk-onboard');
    assert.equal(await page.getAttribute('#bk-onboard [name=unitValue]', 'placeholder'), '20');
    assert.deepEqual(await deborde(page), []);
    await page.fill('#bk-onboard [name=initialBankroll]', '400');
    await page.click('#bk-onboard [type=submit]');
    await voir(page, 'Départ 400', '#v-dash .hero');
    assert.deepEqual(await page.evaluate(() => [BK.Store.state.settings.unitValue, document.querySelectorAll('#bk-onboard form').length]), [20, 0]);
    // Un dépôt noté tient lieu de départ : rien à demander.
    await page.evaluate(() => BK.Store.saveSettings({ initialBankroll: 0 }));
    await voir(page, 'Combien avais-tu', '#bk-onboard');
    await page.evaluate(() => BK.Store.addMvt({ type: 'depot', montant: 100, book: 'Winamax' }));
    await attendre(page, () => !document.querySelector('#bk-onboard form'), null, 'plus rien à demander');
  });
};
