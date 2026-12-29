/* ══════════════════════════════════════════════════════════════════════════
   Essais de l'arrivée sur le site, dans un vrai navigateur :
   - la page de vente (index.html, js/accueil.js) : le ticket qui s'écrit, le
     pari du visiteur lu en direct et retrouvé dans l'outil, le score, les
     onglets, le premier écran sur tous les téléphones, la vitesse ;
   - la porte d'entrée (js/avant.js) : anciens liens, invitations, retours de
     paiement, application installée ;
   - résilier et se rétracter (resilier.html, js/resilier.js) ;
   - l'outil ouvert sans aucun pari (js/vitrine.js), et la bankroll de départ.

     node tests/navigateur.js vente       la page de vente
     node tests/navigateur.js accueil     l'outil sans pari
     (lancés par tests/navigateur.js)

   Le temps de l'animation est celui de Playwright (page.clock) : les vingt
   secondes du défilé passent en un instant.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const zlib = require('zlib');
const V = require('./vitrine.js');

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, seConnecter, horsLignePret, couper, deborde }) => {
  const { SITE, APP } = sim, K = '#v-add .xp .xp-t', CHAMP = '#v-add .xp textarea', TEXTES = V.EXEMPLES;
  const nu = s => s.replace(/[\s\u00a0\u202f]+/g, ' ').trim();
  /** La page de vente (ou une autre page du site), chargée. */
  const page_ = async (page, suite) => { await page.goto(SITE + (suite || ''), { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready.then(() => 0)); };
  const pret = page => attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'l\'outil démarré');
  const paris = page => page.evaluate(() => BK.Store.state.bets.length);
  /** Le ticket d'exemple tel qu'il est à l'écran. */
  const ticket = page => page.evaluate(() => {
    const z = document.querySelector('.imp-e'), tk = [...z.querySelectorAll('.tk')], i = tk.findIndex(x => x.classList.contains('on')), p = i < 0 ? [] : [...tk[i].querySelectorAll('[data-p]')];
    return { i, t: document.querySelector('.imp-x [data-v=t]').textContent, h: z.offsetHeight, page: document.documentElement.scrollHeight,
      remplis: p.filter(x => !x.classList.contains('vide')).map(x => +x.dataset.p), tous: p.map(x => +x.dataset.p) };
  });
  /** Le ticket du visiteur : les lignes [information, choix, match], puis cote, mise, site, gain, et le mot du bas. */
  const mien = page => page.evaluate(() => {
    const z = document.querySelector('#mien'), t = x => x && !x.classList.contains('vide') ? x.textContent.replace(/[\s\u00a0\u202f]+/g, ' ').trim() : '';
    return { lignes: [...z.querySelectorAll('.tk-l:not(.vide)')].map(l => ['small', 'b', 'span'].map(s => t(l.querySelector(s)))), chiffres: [...z.querySelectorAll('dd')].map(t), gain: t(z.querySelector('.tk-t b')), mot: t(z.querySelector('.tk-m')),
      bouton: z.querySelector('[data-z=noter]').hidden ? '' : t(z.querySelector('[data-z=noter]')) };
  });

  /* ── La page de vente ──────────────────────────────────────────────────── */
  scenario('vente : le ticket se remplit pendant que la phrase s\'écrit, rien ne bouge autour, et il s\'arrête après un tour', async ({ page }) => {
    await page.clock.install();
    await page_(page);
    if (MOBILE) await page.locator('#imp').evaluate(e => e.scrollIntoView({ block: 'end' }));
    const debut = await ticket(page);
    assert.deepEqual([debut.i, debut.t], [0, TEXTES[0]], 'entier avant même l\'animation');
    assert.deepEqual(debut.remplis, debut.tous);
    await page.waitForTimeout(200);                          // l'observateur de visibilité, lui, tourne en vrai
    const vues = []; let fini = 0;
    for (let k = 0; k < 400 && fini < 40; k++) {
      await page.clock.runFor(150);
      const c = await ticket(page);
      assert.deepEqual([c.h, c.page], [debut.h, debut.page], 'la page garde sa hauteur : ' + c.t);
      if (c.i < 0) continue;                                 // un ticket s'en va, l'autre arrive
      assert.ok(TEXTES[c.i].startsWith(c.t), c.t);
      assert.deepEqual(c.remplis, c.tous.filter(p => p <= c.t.length), 'rien avant que ce soit écrit : ' + c.t);
      vues.push(c);
      fini = vues.length > 60 && c.i === 0 && c.t === TEXTES[0] ? fini + 1 : 0;
    }
    assert.ok(fini >= 40, 'il s\'arrête');
    assert.deepEqual(vues.map(c => c.i).filter((x, i, l) => x !== l[i - 1]), [0, 1, 2, 0], 'chaque exemple une fois, puis le premier');
    TEXTES.forEach((t, i) => assert.ok(vues.some(c => c.i === i && c.t === t && c.remplis.length === c.tous.length), 'complet : ' + t));
  });

  scenario('vente : hors de l\'écran ou en mouvement réduit, le ticket ne tourne pas', async ({ page, appareil }) => {
    await page.clock.install();
    await page_(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(250);
    const avant = await ticket(page);
    await page.clock.runFor(20000);
    assert.deepEqual(await ticket(page), avant, 'personne ne le regarde');
    const p2 = await appareil();
    await p2.emulateMedia({ reducedMotion: 'reduce' });
    await p2.clock.install();
    await page_(p2);
    if (MOBILE) await p2.locator('#imp').evaluate(e => e.scrollIntoView({ block: 'end' }));
    await p2.waitForTimeout(200);
    await p2.clock.runFor(20000);
    const c = await ticket(p2);
    assert.deepEqual([c.i, c.t, c.remplis.length], [0, TEXTES[0], c.tous.length]);
    assert.equal(await p2.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0, 'rien ne bouge');
  });

  scenario('vente : le pari écrit sur la page est lu comme dans l\'outil, ne part nulle part, et l\'attend là-bas déjà rempli', async ({ page }) => {
    const demandes = [];
    page.on('request', r => demandes.push(r.url()));
    const PHRASES = TEXTES.concat('mbappé buteur real barca 5e à 2,1 betclic', 'lens bat lille 12€', 'plus de 2,5 buts psg om 10e à 1.75 winamax');
    for (const t of PHRASES) {
      demandes.length = 0;
      await page_(page);
      await page.click('#phrase');
      await voir(page, 'À toi.', '#mien');
      await page.locator('#phrase').pressSequentially(t.slice(0, 12));
      await page.fill('#phrase', t);
      await page.locator('#mien [data-z=noter]').waitFor({ state: 'visible', timeout: T });
      await attendre(page, n => document.querySelectorAll('#mien .tk-l:not(.vide)').length === n, /barcola|lakers/i.test(t) ? 2 : 1, 'les lignes de « ' + t + ' »');
      const m = await mien(page);
      assert.ok(demandes.every(u => u.startsWith(SITE)) && !demandes.some(u => decodeURIComponent(u).includes(t.slice(0, 8))), 'la phrase ne part nulle part');
      const entier = m.chiffres[0] && m.chiffres[1];
      assert.equal(m.bouton, entier ? 'L\'enregistrer dans mon suivi' : 'Le continuer dans mon suivi', t);
      await page.click('#mien [data-z=noter]');
      await page.waitForURL(APP + '#add', { timeout: T });
      await pret(page);
      await page.locator(K).waitFor({ timeout: T });
      assert.equal(await page.inputValue(CHAMP), t, 'la phrase a suivi');
      const f = async k => nu(await page.locator(K + ' [data-xp-f=' + k + ']').first().inputValue()), nb = x => x.replace(/ €$/, '').replace(/,00$/, '').replace(/(,\d)0$/, '$1');
      assert.deepEqual((await page.$$eval(K + ' .xp-l .xp-m b', l => l.map(x => x.textContent))).map(nu), m.lignes.map(l => l[1]), 'les mêmes choix');
      assert.deepEqual([nb(await f('cote')), nb(await f('mise')), await f('livre')], [nb(m.chiffres[0]), nb(m.chiffres[1]), m.chiffres[2]], 'la même cote, la même mise, le même site : ' + t);
      if (m.gain) assert.ok(nu(await page.innerText(K)).includes('gain potentiel ' + m.gain), 'le même gain : ' + m.gain);
    }
    // Enregistré : la page de vente le reconnaît, et ne recommence pas avec l'ancienne phrase.
    await page.fill(CHAMP, TEXTES[0]);
    await page.click(K + ' .xp-f .btn-primary');
    await voir(page, 'Pari enregistré ✓');
    assert.equal(await paris(page), 1);
    await page_(page);
    assert.equal(await page.inputValue('#phrase'), '');
    assert.equal(await page.locator('.hero .si-connu').isVisible(), true);
  });

  scenario('vente : une phrase incomplète, vide ou bizarre ; au clavier, Entrée mène au bouton', async ({ page }) => {
    await page_(page);
    await page.focus('#phrase');
    await voir(page, 'Rien n\'est envoyé.', '#mien');
    assert.equal((await mien(page)).bouton, '', 'pas de bouton sans pari');
    const dire = async (t, mot) => { await page.fill('#phrase', t); await voir(page, mot, '#mien .tk-m'); return mien(page); };
    assert.equal((await dire('Sinner bat Ruud', 'Il manque la cote et la mise.')).lignes[0][1], 'Jannik Sinner');
    assert.equal((await dire('Sinner bat Ruud 20€', 'Il manque la cote.')).chiffres[1], '20,00 €');
    assert.equal((await dire('bonjour', 'Écris le nom d\'un joueur')).bouton, '');
    // Du texte, jamais du code.
    await page.fill('#phrase', '<img src=x onerror=alert(1)><b>zz bat <i>yy</i>, 5 € à 2');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#mien img, #mien i').count(), 0);
    // Entrée : le bouton, puis l'outil.
    await dire(TEXTES[0], 'Tout y est.');
    await page.focus('#phrase'); await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.z), 'noter');
    assert.equal(await page.inputValue('#phrase'), TEXTES[0], 'pas de retour à la ligne');
    await attendre(page, () => /Jannik Sinner.*Tout y est/.test(document.querySelector('#mien [data-z=dit]').textContent), null, 'annoncé une fois la phrase posée');
    // Tout effacé, on quitte le champ : l'exemple revient.
    await page.fill('#phrase', '');
    await page.locator('#phrase').blur();
    await page.locator('.imp-e').waitFor({ state: 'visible', timeout: T });
    assert.equal(await page.locator('#mien').isVisible(), false);
    // Ce qui lit la phrase est demandé d'un coup : rien n'est rendu avant la sixième demande, l'un après l'autre n'arriverait jamais.
    let rendre, n = 0;
    const tous = new Promise(ok => { rendre = ok; }), lecture = /\/js\/(core|sports|markets|tournois|noms|phrase)\.js/;
    await page.route(lecture, async r => { if (++n === 6) rendre(); await tous; return r.fallback(); });
    await page.reload(); await page.fill('#phrase', TEXTES[0]);
    await voir(page, 'Tout y est.', '#mien .tk-m');
    assert.equal(n, 6);
    await page.unroute(lecture);
    // La lecture ne vient pas (réseau coupé) : la page tient, et elle reprend à la lettre suivante.
    await page.route('**/js/phrase.js*', r => r.abort(), { times: 1 });
    await page.reload(); await page.fill('#phrase', 'Sinner bat Rud');
    await page.waitForTimeout(400);
    assert.deepEqual((await mien(page)).lignes, []);
    await page.fill('#phrase', TEXTES[0]);
    await voir(page, 'Tout y est.', '#mien .tk-m');
  });

  scenario('vente : on tape le score, les quatre billets et la somme suivent', async ({ page }) => {
    await page_(page);
    const lu = () => page.evaluate(() => ({ s: ['A', 'B'].map(c => document.querySelector('.tableau [data-v=' + c + ']').textContent).join('-'), b: [...document.querySelectorAll('#billets i')].map(x => x.textContent), t: document.querySelector('#somme').textContent.replace(/\u00a0/g, ' ') }));
    const but = async (b, n) => { for (let k = 0; k < (n || 1); k++) await page.click('.tableau [data-but="' + b + '"]'); };
    assert.deepEqual(await lu(), { s: '2-1', b: ['Gagné', 'Gagné', 'Gagné', 'Remboursé'], t: '+20,50 €' });
    await but('B+');
    assert.deepEqual(await lu(), { s: '2-2', b: ['Perdu', 'Gagné', 'Gagné', 'Perdu'], t: '−5,50 €' });
    await but('B-', 2);
    assert.deepEqual(await lu(), { s: '2-0', b: ['Gagné', 'Perdu', 'Perdu', 'Gagné'], t: '−2,00 €' });
    assert.equal(await page.locator('.tableau [data-but="B-"]').isDisabled(), true, 'pas de but en moins à zéro');
    await but('A-', 2);
    assert.deepEqual(await lu(), { s: '0-0', b: ['Perdu', 'Perdu', 'Perdu', 'Perdu'], t: '−40,00 €' });
    await but('A+', 9);
    assert.equal((await lu()).s, '9-0');
    assert.equal(await page.locator('.tableau [data-but="A+"]').isDisabled(), true);
  });

  scenario('vente : les trois gestes, le ticket sort quand on arrive dessus ; lui en rouge, nous en vert, ligne par ligne', async ({ page }) => {
    await page_(page);
    const sortis = () => page.$$eval('.gestes .g-lu', l => l.map(x => getComputedStyle(x).visibility === 'visible'));
    assert.equal((await sortis()).length, V.GESTES.length);
    for (let i = 0; i < V.GESTES.length; i++) {
      await page.locator('.gestes li').nth(i).scrollIntoViewIfNeeded();
      await attendre(page, i => { const x = document.querySelectorAll('.gestes .g-lu')[i]; return getComputedStyle(x).visibility === 'visible' && x.getAnimations().every(a => a.playState === 'finished'); }, i, 'ticket ' + i + ' sorti');
    }
    // Il sort de la fente, sans la dépasser ni toucher le texte du dessous.
    assert.deepEqual(await page.$$eval('.gestes li', l => l.map(li => { const r = s => li.querySelector(s).getBoundingClientRect(), v = r('.g-v'), t = r('.g-lu');
      return [t.top < v.bottom && t.bottom > v.bottom + 40, t.left > v.left && t.right < v.right, li.querySelector('.g-lu').scrollWidth <= li.querySelector('.g-lu').clientWidth]; })), V.GESTES.map(() => [true, true, true]));
    await page.click('.noter-f a');
    await attendre(page, () => Math.abs(document.querySelector('#analyse').getBoundingClientRect().top) < 160, null, '« Voir où tu gagnes » y mène');
    // Le tableau : une croix pour lui, une coche pour nous, côte à côte à chaque ligne ; et il reste un tableau pour qui l'écoute.
    const lignes = await page.$$eval('.feuille tbody tr', l => l.map(tr => { const [t, a, b] = [...tr.children], r = x => x.getBoundingClientRect();
      return [a.querySelector('use').getAttribute('href'), b.querySelector('use').getAttribute('href'), Math.abs(r(a).top - r(b).top) < 1 && Math.abs(r(a).right - r(b).left) < 1.5, r(t).bottom <= r(a).top + 1 ? 'au-dessus' : r(t).right <= r(a).left + 1 ? 'à gauche' : 'dessus']; }));
    assert.ok(lignes.length >= 5);
    lignes.forEach(l => assert.deepEqual(l, ['#i-non', '#i-check', true, MOBILE ? 'au-dessus' : 'à gauche']));
    assert.equal(await page.getByRole('table', { name: 'Plus qu\'un simple tableur.' }).getByRole('row').count(), lignes.length + 1);
    assert.equal(await page.getByRole('columnheader', { name: 'Ton tableur' }).count(), 1);
    assert.equal(await page.getByRole('cell', { name: 'Compté juste' }).count(), 1);
    if (MOBILE) {
      // Au téléphone, on sait toujours quelle colonne est à qui : les deux noms restent sous l'en-tête du site.
      await page.locator('.feuille tbody tr').nth(3).evaluate(e => scrollTo({ top: e.getBoundingClientRect().top + scrollY - 200, behavior: 'instant' }));
      await attendre(page, () => { const a = document.querySelector('.feuille thead').getBoundingClientRect().top, h = document.querySelector('.haut').getBoundingClientRect().bottom; return Math.abs(a - h) < 4; }, null, 'les noms des colonnes restent en haut');
    }
  });

  scenario('vente : entre potes, le ticket répond quand on arrive dessus ; on rit avec eux ; « privée ou publique » dit qui voit quoi ; le classement est celui de l\'outil', async ({ page }) => {
    await page_(page);
    const S = '#entre-potes', H = () => page.evaluate(() => document.documentElement.scrollHeight), h = await H();
    const vus = s => page.$$eval(s, l => l.map(x => getComputedStyle(x).visibility === 'visible' && +getComputedStyle(x).opacity === 1));
    assert.ok((await vus('.fil>*,.rang li')).every(x => !x), 'tout attend qu\'on arrive');
    for (const [z, s] of [['.fil', '.fil>*'], ['.rang ol', '.rang li']]) {
      await page.locator(S + ' ' + z).evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await attendre(page, s => { const l = [...document.querySelectorAll(s)]; return l.every(x => getComputedStyle(x).visibility === 'visible' && x.getAnimations({ subtree: true }).every(a => a.playState === 'finished')); }, s, s + ' joué');
      assert.ok((await vus(s)).every(Boolean), s);
    }
    // Un rire de plus, puis de moins : le bouton ne bouge pas.
    const R = S + ' .re', re = async () => [await page.getAttribute(R, 'aria-pressed'), nu(await page.innerText(R + ' b'))], b0 = await page.locator(R).boundingBox();
    const [, avant] = await re();
    await page.click(R);
    assert.deepEqual(await re(), ['true', String(+avant + 1)]);
    assert.ok(Math.abs((await page.locator(R).boundingBox()).x - b0.x) < 2, 'le bouton reste sous le doigt');
    await page.click(R);
    assert.deepEqual(await re(), ['false', avant]);
    // Privée, publique : une seule réponse à la fois, et rien ne bouge dessous.
    const qui = () => page.$$eval(S + ' .vis-b button,' + S + ' .vis-z p', l => l.map(x => x.matches('button') ? x.getAttribute('aria-pressed') === 'true' : getComputedStyle(x).visibility === 'visible'));
    assert.deepEqual(await qui(), [true, false, true, false], 'privée au départ');
    await page.click(S + ' .vis-b button:last-child');
    await attendre(page, () => getComputedStyle(document.querySelector('.vis-z p')).visibility === 'hidden', null, 'l\'autre réponse s\'en va');
    assert.deepEqual(await qui(), [false, true, false, true]);
    await page.click(S + ' .vis-b button:first-child');
    await attendre(page, () => getComputedStyle(document.querySelector('.vis-z p:last-child')).visibility === 'hidden', null, 'et revient');
    assert.deepEqual(await qui(), [true, false, true, false]);
    assert.equal(await H(), h, 'même hauteur');
    // Le lien ouvre ce groupe-là dans l'outil : les mêmes gens, dans le même ordre, avec les mêmes chiffres.
    const rangs = async (s, quoi) => (await page.$$eval(s, (l, quoi) => l.map(x => quoi.map(q => x.querySelector(q).textContent)), quoi)).map(l => l.map(nu));
    const montre = (await rangs(S + ' .rang li', ['b', 'small', 'em'])).map(([qui, n, y]) => [qui, n.replace(' gagnés', ''), y]);
    await page.click(S + ' .fleche');
    await page.waitForURL(APP + '#potes', { timeout: T });
    await voir(page, 'Les Frérots', '#v-potes .ph');
    await page.click('#v-potes [data-act=pt-vue][data-v=rang]');
    await page.locator('#v-potes .rg-l').first().waitFor({ timeout: T });
    assert.deepEqual((await rangs('#v-potes .rg-l:not(.peu)', ['.qui b', '.qui span', '.y'])).map(([qui, n, y]) => [qui, n.replace(/^(\d+) gagnés? sur (\d+).*/, '$1/$2'), y]), montre);
  });

  scenario('vente : « Change d\'appli », la feuille s\'imprime, le compte est bon ; le bouton ouvre le transfert, qui propose les mêmes applis', async ({ page }) => {
    await page_(page);
    const S = '#historique', vu = s => page.$eval(s, x => getComputedStyle(x).visibility === 'visible' && +getComputedStyle(x).opacity === 1);
    assert.equal(await vu(S + ' .ve-t'), false, 'le ticket attend qu\'on arrive');
    await page.locator(S + ' .ve').evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await attendre(page, () => { const e = document.querySelector('.ve'); return e.classList.contains('joue') && e.getAnimations({ subtree: true }).every(a => a.playState === 'finished'); }, null, 'la scène jouée');
    for (const s of ['.ve-l', '.ve-t', '.ve-c i']) assert.equal(await vu(S + ' ' + s), true, s);
    // Les deux profits sont le même, le tampon tient dans le ticket, et le ticket ne cache pas les premières lignes de la feuille.
    const dd = (await page.$$eval(S + ' .ve-t dd', l => l.map(x => x.textContent))).map(nu);
    assert.ok(dd.length === 2 && dd[0] === dd[1] && /^\+\d/.test(dd[0]), dd.join(' / '));
    assert.equal(await page.$eval(S + ' .ve', z => { const r = s => z.querySelector(s).getBoundingClientRect(), i = r('.ve-c i'), t = r('.ve-t'), p = z.querySelectorAll('.ve-l p')[4].getBoundingClientRect();
      return i.bottom < t.bottom - 6 && i.left > t.left && i.right < t.right && p.bottom < t.top + 8; }), true, 'rien ne se marche dessus');
    // Le bouton vert de la section est à l'écran : celui du bas du téléphone s'efface.
    await page.locator(S + ' .btn').evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await attendre(page, () => !document.querySelector('#colle').classList.contains('on'), null, 'un seul bouton vert à la fois');
    const citees = nu(await page.locator(S + ' dd').nth(2).textContent()).split(' : ')[0].split(', ');
    await page.click(S + ' .btn');
    await page.waitForURL(APP + '#transfert', { timeout: T });
    await voir(page, 'D\'où viennent tes paris', '#bk-modal');
    const noms = (await page.$$eval('#bk-modal .tr-s span', l => l.map(x => x.firstChild.textContent))).map(nu);
    assert.ok(citees.length > 2 && citees.every(x => noms.includes(x)), citees.join(' / ') + ' dans ' + noms.join(' / '));
  });

  scenario('vente : « où tu gagnes » change de découpage sans que la page bouge ; les questions s\'ouvrent ; les liens du haut mènent au bon endroit', async ({ page }) => {
    await page_(page);
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    // Deux graphiques : tous sports, puis au tennis avec MatchUp. L'un ne touche pas à l'autre.
    const etat = () => page.$$eval('.ou-g', l => l.map(g => [
      [].map.call(g.querySelectorAll('[data-ou]'), b => b.getAttribute('aria-pressed') === 'true'),
      [].map.call(g.querySelectorAll('.ou-l'), x => getComputedStyle(x).visibility !== 'hidden' && getComputedStyle(x).display !== 'none')]));
    const seul = (n, i) => Array.from({ length: n }, (_, k) => k === i);
    assert.deepEqual(await etat(), [V.AXES, V.AXES_MU].map(a => [seul(a.length, 0), seul(a.length, 0)]));
    for (const [ou, axes, autre] of [['#analyse', V.AXES, 1], ['#tennis', V.AXES_MU, 0]]) {
      for (let i = axes.length - 1; i >= 0; i--) {
        const avant = (await etat())[autre];
        await page.click(ou + ' [data-ou="' + i + '"]');
        const e = await etat();
        assert.deepEqual(e[1 - autre], [seul(axes.length, i), seul(axes.length, i)], ou + ' ' + i);
        assert.deepEqual(e[autre], avant, 'l\'autre graphique ne bouge pas');
        assert.equal(await page.evaluate(() => document.documentElement.scrollHeight), h, 'même hauteur');
      }
    }
    await page.click('.faq summary:has-text("Il donne des pronostics")');
    await voir(page, 'ne promet aucun gain', '.faq');
    if (!MOBILE) {
      for (const a of ['noter', 'fonctions', 'entre-potes', 'tarifs', 'questions']) {
        await page.click('.haut nav a[href="#' + a + '"]');
        await page.waitForTimeout(80);
        const y = await page.evaluate(i => document.getElementById(i).getBoundingClientRect().top - document.querySelector('.haut').getBoundingClientRect().bottom, a);
        assert.ok(y > -90 && y < 260, a + ' : à ' + Math.round(y) + ' px sous la barre du haut');
      }
    }
  });

  scenario('vente : au premier écran, on lit ce que c\'est, on voit le bouton et « sans carte bancaire », barres du navigateur comprises', async ({ page }) => {
    await page_(page);
    // Largeur, hauteur vraiment visible (Safari ou Chrome, barres affichées, celle qui flotte au-dessus de la page comprise), et jusqu'où ça doit tenir.
    const NOTE = '.hero .petit', ECRANS = MOBILE ? [[402, 677, NOTE], [440, 739, NOTE], [430, 739, NOTE], [412, 732, NOTE], [390, 664, NOTE], [393, 659, NOTE], [384, 640, NOTE], [375, 635, NOTE], [375, 553, NOTE], [360, 640, NOTE], [390, 600, NOTE], [320, 568, '#hero-a .btn']] : [[1280, 720, '#imp'], [1440, 800, '#imp'], [1024, 700, '#hero-a .btn']];
    for (const [w, h, sel] of ECRANS) {
      assert.deepEqual(await deborde(page, w, h), [], w + ' x ' + h);
      const e = await page.evaluate(s => {
        window.scrollTo(0, 0);
        const y = x => document.querySelector(x).getBoundingClientRect(), t = document.querySelector('h1');
        return { bas: y(s).bottom, titre: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)), bilan: y('.bilan'), texte: y('.chapo'), bouton: y('#hero-a .btn'), courbe: document.querySelector('.bilan-c').clientHeight };
      }, sel);
      assert.ok(e.bas <= h, w + ' x ' + h + ' : ' + sel + ' finit à ' + Math.round(e.bas));
      assert.equal(e.titre, 2, w + ' x ' + h + ' : le titre tient sur deux lignes');
      if (!MOBILE) { assert.equal(e.bilan.height, 0, 'sur grand écran, le ticket qui s\'imprime est à côté du titre'); continue; }
      assert.ok(e.texte.bottom < e.bilan.top + 1 && e.bilan.bottom < e.bouton.top + 1, w + ' x ' + h + ' : rien ne se recouvre');
      assert.ok(h < 613 ? e.courbe === 0 : e.courbe >= 40, w + ' x ' + h + ' : la courbe se lit ou s\'efface (' + e.courbe + ' px)');
    }
  });

  scenario('vente : au téléphone, le bilan répond au titre : les chiffres de l\'exemple, que l\'on ouvre en le touchant', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page_(page);
    if (!MOBILE) { assert.equal(await page.locator('.bilan').isVisible(), false); return; }
    // Il se pose, la courbe se dessine, le tampon tombe, le cercle se trace : la page n'en devient jamais plus large.
    const anims = await page.evaluate(() => document.getAnimations().filter(a => a.effect.target.closest('.bilan')).map(a => [a.animationName, a.effect.getComputedTiming().endTime]).sort((a, b) => a[1] - b[1]));
    assert.deepEqual(anims.map(a => a[0]), ['pose', 'trait', 'tamp', 'entoure']);
    assert.ok(anims[3][1] <= 2400, 'tout est dit en ' + anims[3][1] + ' ms');
    for (const t of [0, 60, 200, 700, 1260, 1330, 1500, 2000, 2400]) {
      const large = await page.evaluate(ms => { document.getAnimations().filter(a => a.effect.target.closest('.bilan')).forEach(a => { a.pause(); a.currentTime = ms; }); return document.documentElement.scrollWidth - document.documentElement.clientWidth; }, t);
      assert.equal(large, 0, 'à ' + t + ' ms');
    }
    const lu = nu(await page.innerText('.bilan')), dit = nu(await page.getAttribute('.bilan', 'aria-label'));
    const [n, profit] = [/(\d+) paris/.exec(lu)[1], /[+−][\d ]+,\d\d €/.exec(lu)[0]], lignes = await page.$$eval('.bilan li', l => l.map(x => x.textContent));
    assert.ok(/Rentable/.test(lu) && /^\+/.test(profit) && /Exemple/.test(lu), lu);
    // Les deux lignes sont les deux bouts du graphique « où tu gagnes » de la page.
    const bouts = await page.$$eval('#analyse .ou-l:first-of-type li', l => [l[0], l[l.length - 1]].map(x => x.textContent));
    lignes.map(nu).forEach((l, i) => { const [nom, somme] = [l.replace(/ [+−].*/, ''), /[+−].*€/.exec(l)[0]]; assert.ok(nu(bouts[i]).includes(nom) && nu(bouts[i]).includes(somme), l + ' / ' + nu(bouts[i])); assert.ok(dit.includes(nom) && dit.includes(somme), dit); });
    await page.tap('.bilan');
    await page.waitForURL(u => u.href.startsWith(APP), { timeout: T });
    await attendre(page, () => window.BK && BK.Store && BK.Store.mode === 'demo', null, 'l\'exemple ouvert');
    await voir(page, profit, '#v-dash');
    assert.equal(await page.evaluate(() => BK.Stats.global(BK.Store.state).nSettled), +n, 'autant de paris réglés');
  });

  scenario('vente : aucune page ne déborde, du plus petit téléphone au grand écran', async ({ page }) => {
    const fautes = [];
    for (const p of ['', 'resilier.html', 'cgv.html']) {
      await page_(page, p);
      if (p === 'resilier.html') await page.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
      for (const w of MOBILE ? [320, 360, 390, 430] : [600, 700, 768, 900, 1100, 1600]) (await deborde(page, w, 800)).forEach(x => fautes.push((p || 'index.html') + ' à ' + w + ' : ' + x));
    }
    assert.deepEqual(fautes, []);
  });

  scenario('vente : la page est légère, ne bouge pas en arrivant, et ne demande rien à personne d\'autre', async ({ page }) => {
    const poids = {}, dehors = [];
    page.on('response', async r => {
      const u = r.url();
      if (!u.startsWith(SITE)) { dehors.push(u); return; }
      const b = await r.body().catch(() => Buffer.alloc(0));
      poids[u.slice(SITE.length).replace(/\?.*/, '') || 'index.html'] = /\.(webp|png|woff2)/.test(u) ? b.length : zlib.gzipSync(b).length;
    });
    await page.addInitScript(() => { window.__saut = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) window.__saut += e.value; })).observe({ type: 'layout-shift', buffered: true }); });
    await page_(page);
    await page.waitForTimeout(300);
    const somme = (o, f) => Object.keys(o).filter(k => !f || f.test(k)).reduce((a, k) => a + o[k], 0) / 1024;
    assert.ok(somme(poids, /^(?!img)/) < 105, 'le texte, le style, les lettres et le script : ' + somme(poids, /^(?!img)/).toFixed(0) + ' Ko ' + JSON.stringify(poids));
    assert.ok(await page.$$eval('main img', l => l.length === 3 && l.every(i => i.loading === 'lazy' && i.width && i.height)), 'les images attendent leur tour, leur place est gardée');
    // Toute la page, jusqu'en bas : les images arrivent dans leur place.
    const H = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += 500) { await page.evaluate(v => window.scrollTo(0, v), y); await page.waitForTimeout(40); }
    await attendre(page, () => [...document.images].every(i => i.complete && i.naturalWidth), null, 'toutes les images');
    assert.ok(somme(poids) < 260, 'page entière : ' + somme(poids).toFixed(0) + ' Ko');
    assert.ok(!Object.keys(poids).some(f => /js\/(?!accueil|adresse|avant)/.test(f)), 'l\'outil ne se charge pas avec la page : ' + Object.keys(poids));
    assert.ok(await page.evaluate(() => window.__saut) < 0.02, 'la page saute : ' + await page.evaluate(() => window.__saut));
    assert.deepEqual(dehors, []);
  });

  scenario('vente : sans le script, la page se lit entière et ses boutons mènent à l\'outil', async ({ page }) => {
    await page.route('**/js/a*.js*', r => (/app\.html/.test(page.url()) ? r.fallback() : r.abort()));
    await page_(page);
    await voir(page, 'Jannik Sinner', '.imp-e');
    await voir(page, '+20,50 €', '.somme');
    await voir(page, 'Paris illimités', '#tarifs');
    assert.equal(await page.locator('#colle').isVisible(), false);
    assert.equal(await page.locator('.hero .si-connu').isVisible(), false);
    await page.click('#hero-a .non-connu');
    await page.waitForURL(APP + '#add', { timeout: T });
    await pret(page);
    assert.equal(await page.locator('#v-add').isVisible(), true);
  });

  scenario('vente : le bouton du bas du téléphone n\'apparaît que quand aucun autre n\'est à l\'écran', async ({ page }) => {
    await page_(page);
    const colle = async () => { await page.waitForTimeout(350); return page.evaluate(() => { const c = document.querySelector('#colle'), r = c.getBoundingClientRect(); return getComputedStyle(c).display !== 'none' && getComputedStyle(c).visibility !== 'hidden' && r.top < window.innerHeight - 10; }); };
    const aller = s => page.locator(s).evaluate(e => e.scrollIntoView({ block: 'center' }));
    assert.equal(await colle(), false, 'l\'accroche a le sien');
    await aller('#billets'); assert.equal(await colle(), MOBILE, 'au milieu de la page');
    await aller('#tarifs .px-1 .btn-n.non-connu'); assert.equal(await colle(), false, 'les prix ont les leurs');
    await aller('.fin'); assert.equal(await colle(), false);
    if (MOBILE) {
      await aller('#fonctions'); assert.equal(await colle(), true);
      await page.click('#colle .non-connu');
      await page.waitForURL(APP + '#add', { timeout: T });
    }
  });

  /* ── La porte d'entrée ─────────────────────────────────────────────────── */
  scenario('vente : anciens liens, invitation, retour de paiement et application installée ouvrent l\'outil, sans montrer la page de vente', async ({ page, appareil }) => {
    const guet = async p => {
      const vu = [];
      await p.exposeFunction('__vu', u => vu.push(u));
      await p.addInitScript(() => { (function f() { const h = document.querySelector('.hero h1'); if (h && h.offsetParent && getComputedStyle(h).visibility !== 'hidden') window.__vu(location.href); requestAnimationFrame(f); })(); });
      // Un réseau lent : la page de vente aurait tout le temps de s'afficher.
      await p.route('**/app.html*', async r => { await new Promise(ok => setTimeout(ok, 300)); await r.fallback(); });
      return vu;
    };
    const vu = await guet(page);
    const va = async (p, vues, suite, arrive) => { await p.goto(SITE + suite, { waitUntil: 'commit' }); await p.waitForURL(APP + arrive, { timeout: T, waitUntil: 'commit' }); await pret(p); assert.deepEqual(vues, [], 'vue en passant : ' + suite); };
    for (const v of ['dash', 'add', 'hist', 'ana', 'set']) { await page.goto('about:blank'); await va(page, vu, '#' + v, '#' + v); assert.equal(await page.locator('#v-' + v).isVisible(), true, v); }
    await page.goto('about:blank');
    await page.goto(SITE + '?abonnement=annule', { waitUntil: 'commit' });
    await page.waitForURL(u => u.href.startsWith(APP), { timeout: T, waitUntil: 'commit' });
    await voir(page, 'Paiement annulé : rien n\'a été prélevé.');
    await page.goto('about:blank');
    await page.goto(SITE + '#rejoindre-0123456789ab', { waitUntil: 'commit' });
    await page.waitForURL(u => u.href.startsWith(APP), { timeout: T, waitUntil: 'commit' });
    await pret(page);
    assert.equal(await page.locator('#v-potes').isVisible(), true, 'l\'invitation ouvre l\'onglet des potes');
    // De retour du portail de paiement : les réglages, une seule fois.
    await page.evaluate(() => sessionStorage.setItem('bk_retour', 'set'));
    await page.goto(SITE, { waitUntil: 'commit' });
    await page.waitForURL(APP + '#set', { timeout: T, waitUntil: 'commit' });
    await pret(page);
    assert.equal(await page.locator('#v-set').isVisible(), true, 'les réglages');
    assert.deepEqual(vu, []);
    await page.goto(SITE, { waitUntil: 'load' });
    await voir(page, 'Sais-tu vraiment si tu es', 'h1');
    // L'application installée avant ce changement s'ouvrait sur l'adresse du site.
    const p2 = await appareil();
    const vu2 = await guet(p2);
    await p2.addInitScript(() => { const m = window.matchMedia; window.matchMedia = q => (q === '(display-mode: standalone)' ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : m.call(window, q)); });
    await va(p2, vu2, '', '');
  }, { base: true });

  scenario('vente : qui a déjà des paris ou un compte voit « Ouvrir mon suivi », et n\'est jamais renvoyé d\'office', async ({ page, monde }) => {
    await page_(page);
    const boutons = () => page.evaluate(() => { const v = s => [...document.querySelectorAll(s)].filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && !e.closest('#colle')).length; return [v('.non-connu') > 0, v('.si-connu') > 0]; });
    assert.deepEqual(await boutons(), [true, false], 'un visiteur');
    await ouvrir(page);
    await page.evaluate(() => BK.Store.addBet({ stake: 10, selections: [{ sport: 'Tennis', event: 'Jannik Sinner - Casper Ruud', odds: 1.8, mk: { type: 'winner', side: 'A' } }] }));
    await page_(page);
    assert.equal(page.url(), SITE);
    assert.deepEqual(await boutons(), [false, true], 'des paris sur l\'appareil');
    const verts = () => page.evaluate(() => [...document.querySelectorAll('.haut .btn-p, .hero .btn-p')].filter(e => e.offsetParent).map(e => e.textContent));
    assert.deepEqual(await verts(), MOBILE ? ['Ouvrir mon suivi'] : ['Ouvrir mon suivi', 'Ouvrir mon suivi'], 'au téléphone, un seul bouton vert');
    assert.equal(await page.locator('.haut').getByText('Mon suivi', { exact: true }).isVisible(), MOBILE, 'et un lien discret en haut');
    assert.equal(await page.locator('.hero .petit').isVisible(), false, '« 20 paris offerts » ne s\'adresse pas à qui a déjà un suivi');
    await page.click('#hero-a .si-connu');
    await page.waitForURL(u => u.href.startsWith(APP), { timeout: T });
    await voir(page, 'Bankroll actuelle', '#v-dash .hero');
    await page.evaluate(() => BK.Store.resetAll());
    await page_(page);
    assert.deepEqual(await boutons(), [true, false], 'tout effacé : un visiteur');
    monde.compte({ email: 'abo@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true } });
    await ouvrir(page); await seConnecter(page, 'abo@exemple.fr', 'secret12');
    await attendre(page, () => BK.Store.mode === 'cloud', null, 'compte branché');
    await page_(page);
    assert.deepEqual(await boutons(), [false, true], 'connecté, sans pari');
  });

  scenario('vente : « Se connecter » et « Voir un exemple » ouvrent l\'outil au bon endroit', async ({ page, monde }) => {
    monde.compte({ email: 'abo@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true }, paris: [sim.pari(1)], reglages: { initialBankroll: 300, currency: 'EUR', initialized: true } });
    await page_(page);
    await page.click('.haut .lien-c.non-connu');
    await page.waitForURL(u => u.href.startsWith(APP), { timeout: T });
    const F = '#bk-modal form[data-form=login]';
    await page.locator(F).waitFor({ timeout: T });
    await page.fill(F + ' [name=email]', 'abo@exemple.fr'); await page.fill(F + ' [name=password]', 'secret12');
    await page.click(F + ' [type=submit]');
    await voir(page, 'Bankroll actuelle', '#v-dash .hero');
    // L'exemple se quitte, et l'on retrouve ses paris.
    await page_(page);
    await page.locator('a[href="app.html#exemple"]:visible').first().click();
    await page.waitForURL(u => u.href.startsWith(APP), { timeout: T });
    await attendre(page, () => BK.Store.mode === 'demo' && BK.Store.state.bets.length > 50, null, 'l\'exemple');
    await voir(page, 'Bankroll actuelle', '#v-dash .hero');
    await page.click('#bk-gate [data-act=demo-stop]');
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 1, null, 'ses paris');
  });

  scenario('vente : l\'exemple et un compte lent à répondre : il s\'ouvre une seule fois, et ne revient pas quand on l\'a quitté', async ({ page, monde }) => {
    monde.compte({ email: 'abo@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true }, paris: [sim.pari(1)], reglages: { initialBankroll: 300, currency: 'EUR', initialized: true } });
    await ouvrir(page);
    await seConnecter(page, 'abo@exemple.fr', 'secret12');
    const sesParis = () => BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 1 && BK.Store.sync.status === 'synced';
    await attendre(page, sesParis, null, 'connecté');
    // Le compte ne répond que lorsque l'essai le dit ; ce que chaque image a montré est noté.
    let repondre = null, reponse = null;
    await page.route(u => u.href.split('?')[0] === 'https://matchup-tennis.fr/api/bankroll', async r => { if (r.request().method() === 'GET') await reponse; await r.fallback(); });
    await page.addInitScript(() => {
      window.__vus = [];
      (function voir() { const m = window.BK && BK.Auth && BK.App && document.querySelector('#v-dash > *') && BK.Store.mode; if (m && window.__vus[window.__vus.length - 1] !== m) window.__vus.push(m); requestAnimationFrame(voir); })();
    });
    const porte = async (oublier) => {
      reponse = new Promise(ok => { repondre = ok; });
      if (oublier) await page.evaluate(() => Object.keys(localStorage).filter(k => /^bk_(?:last_)?cloud_v2/.test(k)).forEach(k => localStorage.removeItem(k)));
      await page.goto('about:blank'); await page.goto(APP + '#exemple', { waitUntil: 'load' });
      await attendre(page, m => BK.Store.mode === m, oublier ? 'demo' : 'cloud', 'au premier écran');
    };
    const vus = () => page.evaluate(() => window.__vus), tranquille = () => page.waitForTimeout(500);
    // Ses paris sont déjà sur l'appareil : ils restent à l'écran, puis l'exemple s'ouvre. Pas d'aller-retour.
    await porte(false); await tranquille(); repondre();
    await attendre(page, () => BK.Store.mode === 'demo', null, 'l\'exemple, le compte lu'); await tranquille();
    assert.deepEqual(await vus(), ['cloud', 'demo']);
    await page.click('#bk-gate [data-act=demo-stop]');
    await attendre(page, sesParis, null, 'ses paris'); await tranquille();
    assert.deepEqual(await vus(), ['cloud', 'demo', 'cloud'], 'quitté, il ne revient pas');
    // Il est parti voir autre chose en attendant : l'exemple ne s'impose pas.
    await porte(false); await onglet(page, 'hist'); repondre();
    await attendre(page, sesParis, null, 'compte lu'); await tranquille();
    assert.deepEqual([await vus(), await page.locator('#v-hist').isVisible()], [['cloud'], true]);
    // Un compte jamais lu sur cet appareil : l'exemple tout de suite. Quitté avant la réponse, il ne revient pas…
    await porte(true); await page.click('#bk-gate [data-act=demo-stop]'); repondre();
    await attendre(page, sesParis, null, 'ses paris, une fois lus'); await tranquille();
    assert.ok(!(await vus()).slice(1).includes('demo'), 'l\'exemple est revenu : ' + await vus());
    // … et si l'on s'y promène, le compte qui arrive n'interrompt rien.
    await porte(true); await onglet(page, 'hist'); repondre();
    await attendre(page, () => BK.Caps.acces, null, 'compte lu'); await tranquille();
    assert.deepEqual([await vus(), await page.locator('#v-hist').isVisible()], [['demo'], true]);
  });

  scenario('vente : sans réseau, la page de vente déjà vue s\'ouvre encore ; jamais vue, son adresse ouvre l\'outil', async ({ page, ctx, monde }) => {
    await ouvrir(page);
    await horsLignePret(page);
    await couper(ctx, monde, true);
    await page.goto(SITE, { waitUntil: 'load' });
    await pret(page);
    assert.equal(await page.locator('#v-dash').isVisible(), true, 'l\'outil, plutôt qu\'une erreur');
    await couper(ctx, monde, false);
    await page_(page);
    await voir(page, 'Sais-tu vraiment si tu es', 'h1');
    const gardes = () => page.evaluate(async () => (await (await caches.open('bankroll-manager-1')).keys()).map(r => r.url.slice(location.href.length)));
    for (const fin = Date.now() + T; ;) {
      const g = await gardes();
      if (g.includes('') && g.some(u => u.startsWith('css/accueil.css'))) { assert.ok(g.includes('app.html') && g.some(u => u.startsWith('js/app.js')), 'l\'outil reste gardé : ' + g); break; }
      assert.ok(Date.now() < fin, 'page de vente gardée : ' + g);
      await page.waitForTimeout(100);
    }
    await couper(ctx, monde, true);
    await page_(page);
    await voir(page, 'Sais-tu vraiment si tu es', 'h1');
    await page.click('.tableau [data-but="B+"]');
    assert.equal(nu(await page.textContent('#somme')), '−5,50 €', 'ses scripts aussi');
    await page.goto(APP, { waitUntil: 'load' });
    await pret(page);
    await couper(ctx, monde, false);
  }, { sw: true });

  /* ── Résilier, se rétracter ────────────────────────────────────────────── */
  scenario('vente : résilier, en deux appuis pour un abonné ; connexion d\'abord s\'il le faut ; rien à résilier, c\'est dit', async ({ page, monde, appareil }) => {
    monde.compte({ email: 'abo@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true } });
    monde.compte({ email: 'libre@exemple.fr' });
    await page_(page);
    assert.equal(await page.locator('footer a[href^="resilier"]').count(), 0, 'pas en bas de page');
    await page.click('#questions summary:has-text("Comment je résilie")');
    await page.click('#questions a[href="resilier.html"]');
    await voir(page, 'Résilier ou te rétracter', 'h1');
    await page.click('#resiliation a.btn');
    await page.waitForURL(u => u.href.startsWith(APP), { timeout: T });
    const F = '#bk-modal form[data-form=login]';
    await voir(page, 'la page pour résilier s\'ouvre juste après', '#bk-modal');
    await page.fill(F + ' [name=email]', 'abo@exemple.fr'); await page.fill(F + ' [name=password]', 'secret12');
    await page.click(F + ' [type=submit]');
    await page.waitForURL(/billing\.stripe\.com/, { timeout: T });
    assert.equal(monde.portails.length, 1);
    // De retour de Stripe : les réglages de l'outil.
    await page.click('#retour');
    await page.waitForURL(APP + '#set', { timeout: T });
    await voir(page, 'Abonnement Bankroll Manager', '#bk-abo');
    // Un abonné y trouve aussi de quoi se rétracter, sans chercher.
    await page.click('#bk-abo a:has-text("renoncer au contrat ici")');
    await page.waitForURL(SITE + 'resilier.html#retractation', { timeout: T });
    // Déjà connecté : la page de Stripe, tout de suite.
    await page_(page, 'resilier.html');
    await page.click('#resiliation a.btn');
    await page.waitForURL(/billing\.stripe\.com/, { timeout: T });
    // Connecté sans abonnement : l'état du compte, pas une page de paiement.
    const b = await appareil();
    await ouvrir(b); await seConnecter(b, 'libre@exemple.fr', 'secret12');
    await attendre(b, () => !!BK.Auth.user && !document.querySelector('#bk-modal form[data-form=login]'), null, 'connecté');
    await page_(b, 'resilier.html');
    await b.click('#resiliation a.btn');
    await b.waitForURL(u => u.href.startsWith(APP), { timeout: T });
    await voir(b, 'libre@exemple.fr', '#bk-modal');
    assert.equal(monde.portails.length, 2);
  });

  scenario('vente : se rétracter ou résilier sans compte : la demande est écrite, relue, datée, et part de l\'e-mail du client', async ({ page, ctx }) => {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: sim.ORIGINE });
    await page.clock.setFixedTime(new Date('2026-12-24T17:05:00+01:00'));
    await page_(page, 'cgv.html');
    await page.locator('a[href="resilier.html#retractation"]').first().click();
    await page.waitForURL(SITE + 'resilier.html#retractation', { timeout: T });
    const F = '[data-demande=retractation]', R = '[data-recap=retractation]';
    await page.click(F + ' [type=submit]');
    await voir(page, 'Il manque ton nom.', F);
    assert.equal(await page.evaluate(() => document.activeElement.name), 'nom');
    await page.fill(F + ' [name=nom]', 'Camille & <b>Zoé</b>');
    await page.fill(F + ' [name=email]', 'camille');
    await page.click(F + ' [type=submit]');
    await voir(page, 'Il manque l\'adresse e-mail de ton compte.', F);
    await page.fill(F + ' [name=email]', 'camille@exemple.fr');
    assert.equal(await page.locator(F + ' .err-f').isVisible(), false, 'l\'erreur s\'efface dès qu\'on corrige');
    await page.fill(F + ' [name=date]', '2026-12-20');
    await page.click(F + ' [type=submit]');
    await voir(page, 'Relis, puis confirme.', R);
    const message = await page.textContent(R + ' [data-z=texte]');
    ['ma rétractation du contrat', 'Nom : Camille & <b>Zoé</b>', 'E-mail du compte : camille@exemple.fr', 'Abonné depuis le : 20/12/2026', 'Demande faite le : 24/12/2026 à 17h05', 'accuser réception'].forEach(x => assert.ok(message.includes(x), x));
    assert.equal(await texte(page, R + ' [data-z=envoyer]'), 'Confirmer la rétractation');
    const lien = new URL(await page.getAttribute(R + ' [data-z=envoyer]', 'href'));
    assert.deepEqual([lien.protocol, lien.pathname, lien.searchParams.get('subject')], ['mailto:', 'contact@matchup-tennis.fr', 'Rétractation : abonnement au Bankroll Manager']);
    assert.equal(lien.searchParams.get('body').replace(/\r\n/g, '\n'), message);
    await page.click(R + ' [data-z=copier]');
    await voir(page, 'Message copié', R);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), message);
    await page.click(R + ' [data-z=corriger]');
    assert.equal(await page.inputValue(F + ' [name=nom]'), 'Camille & <b>Zoé</b>', 'rien n\'est perdu');
    // Résilier sans se connecter : la même chose, un autre message.
    await page.click('#resiliation summary');
    const G = '[data-demande=resiliation]';
    await page.fill(G + ' [name=nom]', 'Camille Essai'); await page.fill(G + ' [name=email]', 'camille@exemple.fr');
    await page.click(G + ' [type=submit]');
    await voir(page, 'Notifier la résiliation', '[data-recap=resiliation]');
    assert.match(await page.textContent('[data-recap=resiliation] [data-z=texte]'), /la résiliation de mon abonnement au Bankroll Manager, à la fin de la période déjà payée/);
  });

  /* ── L'outil, sans aucun pari ──────────────────────────────────────────── */
  scenario('accueil : sans pari, « où tu gagnes, où tu perds » donne les chiffres de l\'exemple complet ; MatchUp est à un geste ; un abonné ne le voit pas', async ({ page, ctx, monde }) => {
    await ouvrir(page);
    await voir(page, 'Aucun pari pour l\'instant', '#v-dash');
    const APR = '#v-dash .apr';
    const chiffres = (await page.$$eval(APR + ' .apr-v b', l => l.map(x => x.textContent))).map(nu), sports = (await page.$$eval(APR + ' .apr-b li', l => l.map(x => x.querySelector('.apr-n').firstChild.textContent + ' ' + x.querySelector('b').textContent))).map(nu);
    assert.match(await page.innerText(APR), /Exemple/, 'signalé comme exemple');
    assert.ok(sports.some(s => /\+/.test(s)) && sports.some(s => /−/.test(s)), 'des sports gagnants et perdants : ' + sports);
    const lien = page.locator('#v-dash .pont a');
    assert.deepEqual([await lien.getAttribute('href'), await lien.getAttribute('target'), await lien.getAttribute('rel')], ['https://matchup-tennis.fr/', '_blank', 'noopener']);
    await page.click('#v-dash .apr [data-act=demo]');
    await attendre(page, () => BK.Store.mode === 'demo' && !!document.querySelector('#v-dash .hero'), null, 'l\'exemple');
    const vrais = await page.evaluate(() => { const v = BK.Store.vue(), g = BK.Stats.global(v), e = x => (x < 0 ? '−' : '+') + BK.U.money(Math.abs(x), 'EUR');
      return { c: [e(g.profit), BK.U.pct(g.yield), String(g.nSettled)], s: BK.Stats.split(v, 'sport').map(x => x.key + ' ' + e(x.profit)) }; });
    assert.deepEqual(chiffres, vrais.c.map(nu), 'mêmes totaux');
    sports.forEach(s => assert.ok(vrais.s.map(nu).includes(s), s + ' : comme dans l\'exemple complet'));
    // Un abonné sans pari garde l'écran simple : il connaît déjà l'outil.
    const p2 = await ctx.newPage();
    monde.compte({ email: 'neuf@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true } });
    await ouvrir(p2); await seConnecter(p2, 'neuf@exemple.fr', 'secret12');
    await attendre(p2, () => BK.Caps.acces && !document.querySelector('#v-dash .apr'), null, 'plus de carte de découverte');
    await voir(p2, 'Aucun pari pour l\'instant', '#v-dash');
  });

  scenario('accueil : les exemples de la page de vente sont lus à l\'identique dans le ticket de l\'outil', async ({ page }) => {
    await page_(page);
    const montres = await page.$$eval('.imp-e .tk', l => l.map(k => ({ t: k.dataset.t, lignes: [...k.querySelectorAll('.tk-l b')].map(x => x.textContent), chiffres: [...k.querySelectorAll('dd')].map(x => x.textContent), gain: k.querySelector('.tk-t b').textContent })));
    await ouvrir(page, '#add');
    for (const m of montres) {
      await page.fill(CHAMP, m.t);
      await attendre(page, ([s, l]) => [...document.querySelectorAll(s + ' .xp-l .xp-m b')].map(x => x.textContent.trim()).join() === l && !document.querySelector(s + '.incomplet'), [K, m.lignes.join()], 'lu : ' + m.t);
      assert.deepEqual((await page.$$eval(K + ' .xp-l .xp-m b', l => l.map(x => x.textContent))).map(nu), m.lignes.map(nu));
      const f = k => page.locator(K + ' [data-xp-f=' + k + ']').first().inputValue(), n = x => +nu(x).replace(' €', '').replace(',', '.');
      assert.deepEqual([n(await f('cote')), n(await f('mise')), await f('livre')], [n(m.chiffres[0]), n(m.chiffres[1]), m.chiffres[2]]);
      assert.ok(nu(await page.innerText(K)).includes('gain potentiel ' + nu(m.gain)), m.gain);
    }
    assert.equal(await paris(page), 0, 'un exemple n\'est jamais un pari');
  });

  scenario('accueil : la bankroll de départ se demande encore après un premier pari ; « Plus tard » la range, sans l\'oublier', async ({ page }) => {
    await ouvrir(page);
    await voir(page, 'Pour commencer : combien as-tu', '#bk-onboard');
    await onglet(page, 'add');
    await page.fill(CHAMP, V.EXEMPLES[0]);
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
