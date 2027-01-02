/* ══════════════════════════════════════════════════════════════════════════
   Essais de la saisie express dans un vrai navigateur (js/express.js) : une
   phrase écrite ou dictée devient un ticket, ce qui manque est demandé, le
   match du programme est relié, une liste collée s'enregistre d'un coup.

     node tests/navigateur.js express      (lancés par tests/navigateur.js)

   La dictée du navigateur est remplacée par une fausse (voix) : elle rend
   les textes qu'on lui donne.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, deborde, capture }) => {
  const X = '#v-add .xp', C = X + ' textarea', K = X + ' .xp-t', nu = s => s.replace(/\s+/g, ' ').trim();
  const image2 = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  /** Attend qu'une zone dise quelque chose (espaces insécables compris) ; rend son texte. */
  async function dit(page, sel, re) {
    const fin = Date.now() + T;
    for (;;) {
      const t = await page.locator(sel).first().innerText({ timeout: 400 }).then(nu, () => '');
      if (re.test(t)) return t;
      if (Date.now() > fin) throw new Error('Jamais dit dans ' + sel + ' : ' + re + '\n    lu : ' + t.slice(0, 900));
      await page.waitForTimeout(50);
    }
  }
  /** Une bankroll de 1 000 €, une unité de 10 €, sur l'appareil ; « Ajouter » ouvert. */
  async function pret(page, reglages) {
    page.setDefaultTimeout(T);
    await ouvrir(page);
    await page.evaluate(r => { BK.Store.saveSettings(Object.assign({ initialBankroll: 1000, unitValue: 10, maxStakePct: 5, initialized: true }, r)); }, reglages || {});
    await onglet(page, 'add');
    await page.locator(C).waitFor({ timeout: T });
  }
  async function ecrire(page, t) { await page.fill(C, t); await image2(page); }
  const paris = page => page.evaluate(() => BK.Store.state.bets.map(b => ({ id: b.id, stake: b.stake, odds: BK.Stats.oddsOf(b), book: b.bookmaker, status: b.status, source: b.source, day: b.betDate, sport: b.selections[0].sport, event: b.selections[0].event, pick: b.selections[0].pick.replace(/\u00a0/g, ' '), n: b.selections.length })));
  const champ = (page, k) => page.locator(K + ' [data-xp-f=' + k + ']').first();
  /** Le compte est branché, les deux programmes sont lus. */
  async function programmes(page, mu) {
    await page.click(C);
    await attendre(page, m => BK.Prog.state.events.length > 0 && (!m || BK.MU.state.cards.length > 0), mu, 'programmes lus');
    await image2(page);
  }

  scenario('express : une phrase devient un ticket pendant qu\'on l\'écrit, enregistré d\'un geste ; Voir ouvre la fiche, Annuler rend la phrase', async ({ page }) => {
    await pret(page);
    assert.equal(await page.locator(K).count(), 0, 'rien tant que rien n\'est écrit');
    await ecrire(page, 'sinner bat ruud 20€ à 1,85 winamax');
    const t = await dit(page, K, /Jannik Sinner/);
    assert.match(t, /Jannik Sinner – Casper Ruud · Vainqueur du match/);
    assert.match(t, /2,00 % de ta bankroll.*gain potentiel 37,00 €/, 'les conseils du formulaire');
    assert.deepEqual([await champ(page, 'cote').inputValue(), await champ(page, 'mise').inputValue(), await champ(page, 'livre').inputValue()], ['1,85', '20', 'Winamax']);
    assert.equal((await paris(page)).length, 0, 'rien n\'est enregistré sans un geste');
    // La valeur tapée dans le ticket l'emporte ; redite dans la phrase, c'est la phrase.
    await champ(page, 'cote').fill('1,90');
    await dit(page, K, /gain potentiel 38,00 €/);
    await ecrire(page, 'sinner bat ruud 20€ à 1,95 winamax');
    assert.equal(await champ(page, 'cote').inputValue(), '1,95');
    await champ(page, 'cote').fill('1,90');
    await page.click(K + ' .xp-f [data-xp=ok]');
    await voir(page, 'Pari enregistré ✓');
    const [b] = await paris(page);
    assert.deepEqual([b.stake, b.odds, b.book, b.status, b.source, b.sport, b.event, b.pick], [20, 1.9, 'Winamax', 'pending', 'manual', 'Tennis', 'Jannik Sinner - Casper Ruud', 'Jannik Sinner']);
    assert.equal(await page.inputValue(C), '', 'le champ est prêt pour le suivant');
    assert.match(await dit(page, X, /20,00 € à 1,90/), /Jannik Sinner/);
    await page.click(X + ' [data-xp=voir]');
    await dit(page, '#bk-modal', /Jannik Sinner/);
    await page.keyboard.press('Escape');
    await attendre(page, () => document.getElementById('bk-modal').hidden, null, 'fiche fermée');
    await page.click(X + ' [data-xp=annuler]');
    await attendre(page, () => BK.Store.state.bets.length === 0, null, 'pari retiré');
    assert.equal(await page.inputValue(C), 'sinner bat ruud 20€ à 1,95 winamax');
    // La phrase reste si on change d'onglet, et après un rechargement.
    await onglet(page, 'hist'); await onglet(page, 'add');
    await dit(page, K, /Jannik Sinner/);
    await page.reload({ waitUntil: 'load' });
    await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'site rechargé');
    await onglet(page, 'add');
    await dit(page, K, /Jannik Sinner/);
    await page.click(X + ' [data-xp=vider]');
    assert.deepEqual([await page.inputValue(C), await page.locator(K).count()], ['', 0]);
  });

  scenario('express : ce qui manque est demandé (cote, mise, choix, adversaire, joueur, sport, pari), rien ne s\'enregistre avant', async ({ page }) => {
    await pret(page);
    const manque = re => dit(page, K + ' [data-xp-z=pied]', re), ok = K + ' .xp-f [data-xp=ok]';
    // La cote et la mise ; le bouton amène au premier manque, sans rien enregistrer.
    await ecrire(page, 'PSG - OM plus de 2,5 buts');
    await manque(/Il manque la cote et la mise/);
    await page.click(ok);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.xpF), 'cote');
    await page.keyboard.type('1,75');
    await manque(/^Il manque la mise$/);
    assert.equal(await champ(page, 'cote').inputValue(), '1,75', 'le champ garde ce qu\'on y tape');
    await page.click(K + ' .mises [data-v="20"]');
    assert.equal(await champ(page, 'mise').inputValue(), '20', '2 u, au premier appui : quitter le champ de la cote ne refait rien sous le doigt');
    await page.click(ok);
    await attendre(page, () => BK.Store.state.bets.length === 1, null, 'premier pari');
    // La mise tapée, puis « Enregistrer » : les « 2 u » s'effacent, le bouton remonte, l'appui compte quand même. La liste des sites n'est pas refaite non plus.
    await ecrire(page, 'nice - lille plus de 1,5 buts 1,40');
    await page.evaluate(() => { window.__liste = document.querySelector('#v-add .xp [data-xp-f=livre]'); });
    await page.click(K + ' [data-xp-f=mise]');
    await page.keyboard.type('15');
    await page.selectOption(K + ' [data-xp-f=livre]', 'Betclic');
    assert.ok(await page.evaluate(() => window.__liste.isConnected && window.__liste.value === 'Betclic'), 'même liste, même choix');
    assert.equal(await page.locator(K + ' .mises').count(), 0, 'la mise est là : plus de raccourci');
    await champ(page, 'mise').fill('');
    await manque(/^Il manque la mise$/);
    await champ(page, 'mise').click();
    await page.keyboard.type('15');
    await page.click(ok);
    await attendre(page, () => BK.Store.state.bets.length === 2, null, 'enregistré au premier appui');
    assert.deepEqual(await page.evaluate(() => { const b = BK.Store.state.bets.find(x => x.stake === 15); return [BK.Stats.oddsOf(b), b.bookmaker]; }), [1.4, 'Betclic']);
    // Deux camps, aucun choix : on demande qui.
    await ecrire(page, 'om - psg 3,20 10€');
    await dit(page, K, /Qui gagne \?/);
    await manque(/Il manque ton choix/);
    assert.deepEqual(await page.$$eval(K + ' [data-xp=choix]', l => l.map(b => b.textContent + ' ' + b.getAttribute('aria-pressed'))), ['Marseille false', 'Paris Saint-Germain false', 'Match nul false']);
    await page.click(K + ' [data-xp=choix][data-v=X]');
    await dit(page, K, /^\W*Match nul Marseille – Paris Saint-Germain · Résultat/);
    await page.click(ok);
    // L'adversaire : facultatif, en un lien.
    await ecrire(page, 'lyon gagne 10€ 1,5');
    assert.equal(await page.locator(K + '.incomplet').count(), 0, 'l\'adversaire n\'est pas obligatoire');
    await page.click(K + ' [data-xp=preciser]');
    await page.keyboard.type('lens');
    await page.keyboard.press('Enter');
    await dit(page, K, /Lyon – Lens/);
    await page.click(ok);
    // « victoire contre Ruud » : de qui ?
    await ecrire(page, 'victoire contre ruud 10€ 1,5');
    await manque(/Il manque le nom de ton joueur/);
    await dit(page, K, /Qui joues-tu contre Casper Ruud \?/);
    await page.click(ok);
    await page.keyboard.type('alcaraz');
    await page.keyboard.press('Enter');
    await dit(page, K, /Carlos Alcaraz – Casper Ruud/);
    await page.click(ok);
    // Un joueur sans son pari ; deux inconnus : le sport ; foot ou rugby.
    await ecrire(page, 'mbappé 10€ 2,5');
    await manque(/Il manque ton pari/);
    await page.fill(K + ' [data-xp-f=ajout]', 'buteur');
    await page.keyboard.press('Enter');
    await dit(page, K, /Kylian Mbappé buteur/);
    await page.click(ok);
    await ecrire(page, 'dupont bat durand 10€ 1,5');
    await page.selectOption(K + ' select[data-xp-f=sport]', 'Padel');
    await dit(page, K, /Dupont – Durand/);
    await page.click(ok);
    await ecrire(page, 'toulouse gagne 10€ 1,5');
    await page.click(K + ' [data-xp=sport][data-v=Rugby]');
    assert.equal(await page.getAttribute(K + ' [data-xp=sport][data-v=Rugby]', 'aria-pressed'), 'true');
    await page.click(ok);
    await attendre(page, () => BK.Store.state.bets.length === 8, null, 'huit paris');
    assert.deepEqual((await paris(page)).map(b => [b.sport, b.event, b.pick, b.odds, b.stake].join(' | ')).sort(), [
      'Football | Lyon - Lens | Lyon | 1.5 | 10', 'Football | Marseille - Paris Saint-Germain | Match nul | 3.2 | 10', 'Football | Paris Saint-Germain - Marseille | Plus de 2,5 buts | 1.75 | 20',
      'Football | Nice - Lille | Plus de 1,5 but | 1.4 | 15', 'Football |  | Kylian Mbappé buteur | 2.5 | 10', 'Padel | Dupont - Durand | Dupont | 1.5 | 10', 'Rugby | Toulouse | Toulouse | 1.5 | 10', 'Tennis | Carlos Alcaraz - Casper Ruud | Carlos Alcaraz | 1.5 | 10'].sort());
    // « 2 unités » sans unité réglée : on le dit, rien n'est inventé.
    await page.evaluate(() => BK.Store.saveSettings({ unitValue: 0, unitPct: 0 }));
    await page.evaluate(() => { BK.Store.state.bets.slice().forEach(b => BK.Store.deleteBet(b.id)); });
    await ecrire(page, 'sinner bat ruud 2 unités 1,85');
    await dit(page, K, /Tu parles en unités, mais la tienne n'est pas encore réglée/);
    assert.equal(await champ(page, 'mise').inputValue(), '');
  });

  scenario('express : un combiné avec un joueur fait deux lignes, son match se confirme d\'un geste ; une phrase illisible n\'affiche jamais l\'ancien ticket', async ({ page }) => {
    const lignes = K + ' [data-xp-z=lignes]', joues = () => page.evaluate(() => BK.Store.state.bets.map(b => [b.betType, b.selections.map(s => [s.event || '', s.pick])]));
    await pret(page);
    await ecrire(page, 'PSG bat Lyon et Dembélé buteur, 10 € à 3,20 winamax');
    await dit(page, lignes, /Paris Saint-Germain Paris Saint-Germain – Lyon · Résultat .*Ousmane Dembélé buteur Quel match \? Paris Saint-Germain – Lyon Un autre$/);
    // Rien n'est choisi à la place de l'abonné ; un geste confirme, le même geste retire.
    const meme = page.locator(K + ' [data-xp=meme]');
    assert.equal(await meme.getAttribute('aria-pressed'), 'false');
    await meme.click();
    await dit(page, lignes, /Ousmane Dembélé buteur Paris Saint-Germain – Lyon Quel match/);
    assert.equal(await meme.getAttribute('aria-pressed'), 'true');
    await meme.click();
    await dit(page, lignes, /Ousmane Dembélé buteur Quel match/);
    // « Un autre » : le champ est prêt.
    await page.click(K + ' [data-xp=autre]');
    await page.keyboard.type('Real - Barça');
    await page.keyboard.press('Enter');
    await dit(page, lignes, /Ousmane Dembélé buteur Real Madrid – FC Barcelone/);
    await ecrire(page, 'PSG bat Lyon et Barcola buteur, 10 € à 3,40 winamax');
    await dit(page, lignes, /Bradley Barcola buteur/);
    await meme.click();
    await dit(page, lignes, /Bradley Barcola buteur Paris Saint-Germain – Lyon Quel match/);
    await page.click(K + ' .xp-f [data-xp=ok]');
    await voir(page, 'Pari enregistré ✓');
    assert.deepEqual(await joues(), [['combine', [['Paris Saint-Germain - Lyon', 'Paris Saint-Germain'], ['Paris Saint-Germain - Lyon', 'Bradley Barcola buteur']]]]);
    assert.deepEqual(await deborde(page), [], 'rien ne déborde');

    // Une lecture qui plante : plus de ticket du tout, et la saisie reste utilisable.
    await ecrire(page, 'Sinner bat Ruud, 20 € à 1,85 winamax');
    await dit(page, lignes, /Jannik Sinner/);
    await page.evaluate(() => { const lire = BK.Phrase.lire; BK.Phrase.lire = (t, o) => { if (/zut/.test(t)) throw new Error('essai'); return lire(t, o); }; });
    await ecrire(page, 'Sinner bat Ruud, 20 € à 1,85 winamax zut');
    await attendre(page, k => !document.querySelector(k), K, 'l\'ancien ticket a disparu');
    await dit(page, X + ' [data-xp-z=etat]', /Continue : le match, ton choix, la mise et la cote/);
    await ecrire(page, 'Alcaraz bat Ruud, 20 € à 1,85 winamax');
    await dit(page, lignes, /Carlos Alcaraz/);
  });

  scenario('express : deux paris séparés par une virgule font un combiné, aucun ne se perd ; « Gouiri ou Nadir buteur » fait un seul pari, même avec des joueurs que le site ne connaît pas', async ({ page }) => {
    const lignes = K + ' [data-xp-z=lignes]', joues = () => page.evaluate(() => BK.Store.state.bets.map(b => [b.betType, b.stake, BK.Stats.oddsOf(b), b.selections.map(s => [s.sport, s.event || '', s.pick, s.odds || null])]));
    const garder = async n => { await page.click(K + ' .xp-f [data-xp=ok]'); await attendre(page, n => BK.Store.state.bets.length === n, n, n + ' pari(s) gardé(s)'); };
    await pret(page);
    await ecrire(page, 'Dembélé buteur, PSG gagne, 10 € à 3,50 winamax');
    await dit(page, lignes, /Ousmane Dembélé buteur .*Paris Saint-Germain/);
    assert.equal(await page.locator(lignes + ' .xp-l').count(), 2, 'deux paris');
    await capture(page, 'express-deux-paris', K);
    await garder(1);
    await ecrire(page, 'Sinner 1,20, Alcaraz 1,30, 10 € unibet');
    await dit(page, lignes, /Jannik Sinner .*Carlos Alcaraz/);
    await garder(2);
    await ecrire(page, 'PSG - OM : Gouiri ou Nadir buteur, 10 € à 1,80 au tabac');
    await dit(page, lignes, /Gouiri ou Nadir/);
    assert.equal(await champ(page, 'livre').inputValue(), 'ParionsSport');
    await capture(page, 'express-un-des-deux', K);
    await garder(3);
    const l = await joues();
    assert.deepEqual(l.find(b => b[1] === 10 && b[2] === 3.5), ['combine', 10, 3.5, [['Football', '', 'Ousmane Dembélé buteur', null], ['Football', 'Paris Saint-Germain', 'Paris Saint-Germain', null]]]);
    assert.deepEqual(l.find(b => b[2] === 1.56), ['combine', 10, 1.56, [['Tennis', 'Jannik Sinner', 'Jannik Sinner', 1.2], ['Tennis', 'Carlos Alcaraz', 'Carlos Alcaraz', 1.3]]]);
    assert.deepEqual(l.find(b => b[2] === 1.8).slice(0, 3), ['simple', 10, 1.8]);
    assert.deepEqual(await page.evaluate(() => BK.Store.state.bets.find(b => BK.Stats.oddsOf(b) === 1.8).selections[0].mk), { type: 'p_goalany', player: 'Gouiri & Nadir' });
    assert.deepEqual(await deborde(page), [], 'rien ne déborde');
    // Par « Modifier » : le joueur sans match ni cote est gardé aussi ; une ligne restée vide n'est pas un pari.
    const F = X + ' [data-xp-z=forme] form';
    await ecrire(page, 'LeBron plus de 25,5 points et Lakers gagnent, 10 € à 2,80 betclic');
    await dit(page, lignes, /LeBron James .*Los Angeles Lakers/);
    await page.click(K + ' [data-xp=modifier]');
    await page.locator(F).waitFor({ timeout: T });
    assert.equal(await page.locator(F + ' .leg').count(), 2);
    await page.click(F + ' [data-act=add-free]');
    assert.equal(await page.locator(F + ' .leg').count(), 3);
    await page.click(F + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 4, null, 'enregistré par le formulaire');
    assert.deepEqual((await joues()).find(b => b[2] === 2.8), ['combine', 10, 2.8, [['Basketball', '', 'LeBron James : plus de 25,5 points', null], ['Basketball', 'Los Angeles Lakers', 'Los Angeles Lakers', null]]]);
  });

  scenario('express : des paris dictés d\'une traite, sans virgule, sont tous enregistrés ; deux lignes d\'un même joueur font deux paris, chacune garde sa cote', async ({ page }) => {
    const lignes = K + ' [data-xp-z=lignes]', joues = () => page.evaluate(() => BK.Store.state.bets.map(b => [b.betType, b.stake, BK.Stats.oddsOf(b), b.selections.map(s => [s.sport, s.event || '', s.pick, s.odds || null, s.mk ? s.mk.type : null])]));
    const noter = async (t, motif, combien, n) => {
      await ecrire(page, t);
      await dit(page, lignes, motif);
      assert.equal(await page.locator(lignes + ' .xp-l').count(), combien, t);
      await page.click(K + ' .xp-f [data-xp=ok]');
      await attendre(page, n => BK.Store.state.bets.length === n, n, t + ' : gardé');
    };
    await pret(page);
    await ecrire(page, 'lyon bat nice lebron 25+ psg -1,5 10 € à 3,50 winamax');
    await dit(page, lignes, /Lyon .*LeBron James .*Paris Saint-Germain/);
    await capture(page, 'express-dicte-dune-traite', K);
    await noter('lyon bat nice lebron 25+ psg -1,5 10 € à 3,50 winamax', /Lyon .*LeBron James .*Paris Saint-Germain/, 3, 1);
    await noter('LeBron 25+ 1,83, Curry 30+ 1,90, 10 € unibet', /LeBron James .*Stephen Curry/, 2, 2);
    await noter('Jokic 25+ points et 10+ rebonds 10 € à 2,20 betclic', /Nikola Jokic .*Nikola Jokic/, 2, 3);
    await noter('PSG gagne et btts 10 € à 2,75 winamax', /Paris Saint-Germain/, 1, 4);
    await noter('Arsenal +1,5 Marseille gagne 10 € à 2,05 winamax', /Arsenal .*Marseille/, 2, 5);
    const l = await joues(), celui = c => l.find(b => b[2] === c);
    assert.deepEqual(celui(3.5), ['combine', 10, 3.5, [['Football', 'Lyon - Nice', 'Lyon', null, 'res'], ['Basketball', '', 'LeBron James : plus de 24,5 points', null, 'p_pts'], ['Football', 'Paris Saint-Germain', 'Paris Saint-Germain −1,5', null, 'hcp']]]);
    assert.deepEqual(l.find(b => b[3].length === 2 && b[3][0][3] === 1.83), ['combine', 10, 3.477, [['Basketball', '', 'LeBron James : plus de 24,5 points', 1.83, 'p_pts'], ['Basketball', '', 'Stephen Curry : plus de 29,5 points', 1.9, 'p_pts']]]);
    assert.deepEqual(celui(2.2), ['combine', 10, 2.2, [['Basketball', '', 'Nikola Jokic : plus de 24,5 points', null, 'p_pts'], ['Basketball', '', 'Nikola Jokic : plus de 9,5 rebonds', null, 'p_reb']]]);
    assert.deepEqual([celui(2.75)[0], celui(2.75)[3].length, celui(2.75)[3][0][4]], ['simple', 1, 'res_btts']);
    assert.deepEqual(celui(2.05), ['combine', 10, 2.05, [['Football', 'Arsenal', 'Arsenal +1,5', null, 'hcp'], ['Football', 'Marseille', 'Marseille', null, 'res']]]);
    // « +1,5 Marseille » n'est pas le 5 mars : le pari garde le jour où il est noté.
    assert.ok(await page.evaluate(() => BK.Store.state.bets.every(b => b.selections.every(s => !s.eventDate || s.eventDate === BK.U.today()))), 'la date');
    assert.deepEqual(await deborde(page), [], 'rien ne déborde');
  });

  scenario('express : un pari raconté comme on parle est noté comme un vrai pari, que le site sait régler ; une saison reste à la main', async ({ page }) => {
    const lignes = K + ' [data-xp-z=lignes]', gardes = () => page.evaluate(() => BK.Store.state.bets.map(b => [b.stake, BK.Stats.oddsOf(b), b.bookmaker, b.selections.map(s => [s.event || '', s.pick, s.mk ? s.mk.type : null])]));
    await pret(page);
    await ecrire(page, 'je mets 10 € sur Dembélé qui marque à 2,10 winamax');
    await dit(page, lignes, /Ousmane Dembélé/);
    await capture(page, 'express-raconte', K);
    let n = 0;
    for (const t of ['je mets 10 € sur Dembélé qui marque à 2,10 winamax', 'Embiid va mettre plus de 24,5 points 10 € à 1,83 betclic', 'PSG gagne à la mi-temps et gagne le match 10 € à 2,40 winamax', 'PSG ne va pas gagner 10 € à 3,20 unibet', 'PSG éliminé en quart 10 € à 4,50 winamax']) {
      await ecrire(page, t);
      await dit(page, lignes, /Dembélé|Embiid|Paris Saint-Germain/);
      assert.equal(await page.locator(lignes + ' .xp-l').count(), 1, t);
      // « PSG ne va pas gagner » : nul, ou l'autre équipe. Laquelle ? L'écran la demande, sans parler de « ton joueur ».
      if (/ne va pas/.test(t)) {
        assert.match(await dit(page, K, /Il manque/), /Contre qui joue Paris Saint-Germain \?.*Il manque l'adversaire/);
        assert.equal(await page.getAttribute(K + ' [data-xp-f=avant]', 'placeholder'), 'OM', 'l\'exemple n\'est pas l\'équipe déjà dite');
        await page.fill(K + ' [data-xp-f=avant]', 'lyon');
        await page.press(K + ' [data-xp-f=avant]', 'Enter');
        await dit(page, lignes, /Lyon ou nul/);
      }
      await page.click(K + ' .xp-f [data-xp=ok]');
      await attendre(page, k => BK.Store.state.bets.length === k, ++n, t + ' : gardé');
    }
    const l = await gardes(), celui = c => l.find(b => b[1] === c);
    assert.deepEqual(celui(2.1), [10, 2.1, 'Winamax', [['', 'Ousmane Dembélé buteur', 'p_goal']]]);
    assert.deepEqual(celui(1.83), [10, 1.83, 'Betclic', [['', 'Joel Embiid : plus de 24,5 points', 'p_pts']]]);
    assert.equal(celui(2.4)[3][0][2], 'ht_ft', 'les deux moments');
    assert.deepEqual(celui(3.2)[3][0], ['Lyon - Paris Saint-Germain', 'Lyon ou nul', 'dc']);
    assert.equal(celui(4.5)[3][0][2], null, 'pas le prochain match');
    assert.match(celui(4.5)[3][0][1], /éliminé en quart/i);
    // Un deuxième joueur que le site ne connaît pas a son pari ; un « non » n'est jamais noté comme le pari lui-même.
    for (const [t, combien] of [['Embiid 25+ points, Grimes 20+ points 10 € à 3,50 winamax', 2], ['PSG - OM plus de 4,5 corners : non 10 € à 1,62 betclic', 1]]) {
      await ecrire(page, t);
      await dit(page, lignes, combien === 2 ? /Embiid.*Grimes/ : /corners/);
      assert.equal(await page.locator(lignes + ' .xp-l').count(), combien, t);
      await capture(page, 'express-raconte-' + combien, K);
      await page.click(K + ' .xp-f [data-xp=ok]');
      await attendre(page, k => BK.Store.state.bets.length === k, ++n, t + ' : gardé');
    }
    const m = await gardes(), lui = c => m.find(b => b[1] === c);
    assert.deepEqual(lui(3.5), [10, 3.5, 'Winamax', [['', 'Joel Embiid : plus de 24,5 points', 'p_pts'], ['', 'Grimes : plus de 19,5 points', 'p_pts']]]);
    assert.equal(lui(1.62)[3].length, 1); assert.equal(lui(1.62)[3][0][0], 'Paris Saint-Germain - Marseille'); assert.match(lui(1.62)[3][0][1], /Moins de 4,5 corners|non/i);
    assert.deepEqual(await deborde(page), [], 'rien ne déborde');
  });

  scenario('express : « les Bleues », « au hand », « les Lions de l\'Atlas », un pari dit de deux joueurs : gardés sous la bonne équipe, dans le bon sport', async ({ page }) => {
    const lignes = K + ' [data-xp-z=lignes]';
    await pret(page);
    const V = [
      ['Les Bleues battent l\'Espagne 10 € à 2,10 winamax', /France féminines/, [['Football', 'France féminines - Espagne féminines', 'France féminines', 'res']]],
      ['France bat Norvège au hand 10 € à 2,20 unibet', /Norvège/, [['Handball', 'France - Norvège', 'France', 'res']]],
      ['Le XV de France bat l\'Angleterre 10 € à 1,60 betclic', /Angleterre/, [['Rugby', 'France - Angleterre', 'France', 'res']]],
      ['les Lions de l\'Atlas ne perdent pas contre le Sénégal 10 € à 1,40 winamax', /Maroc/, [['Football', 'Maroc - Sénégal', 'Maroc ou nul', 'dc']]],
      ['Toulouse marque plus de 25,5 points contre Toulon 10 € à 1,90 unibet', /Toulon/, [['Rugby', 'Toulouse - Toulon', 'Toulouse : plus de 25,5 points', 'team_total']]],
      ['Mbappé au moins un tir cadré 10 € à 1,30 betclic', /Mbappé/, [['Football', '', 'Kylian Mbappé : plus de 0,5 tir cadré', 'p_sot']]],
      ['Sinner et Alcaraz gagnent le 1er set 10 € à 1,80 winamax', /Carlos Alcaraz/, [['Tennis', 'Jannik Sinner', 'Jannik Sinner', 'set1'], ['Tennis', 'Carlos Alcaraz', 'Carlos Alcaraz', 'set1']]]
    ];
    let n = 0;
    for (const [t, re, voulu] of V) {
      await ecrire(page, t);
      await dit(page, lignes, re);
      assert.equal(await page.locator(lignes + ' .xp-l').count(), voulu.length, t);
      if (!n || n === V.length - 1) await capture(page, 'express-equipes-' + n, K);
      await page.click(K + ' .xp-f [data-xp=ok]');
      await attendre(page, k => BK.Store.state.bets.length === k, ++n, t + ' : gardé');
      const b = await page.evaluate(() => BK.Store.state.bets.slice().sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1))[0].selections.map(s => [s.sport, s.event || '', s.pick.replace(/\u00a0/g, ' '), s.mk && s.mk.type]));
      assert.deepEqual(b, voulu, t);
    }
    assert.deepEqual(await deborde(page), [], 'rien ne déborde');
  });

  scenario('express : une liste collée fait autant de tickets, tout s\'enregistre d\'un coup ; le doublon et l\'incomplet restent, l\'essai s\'arrête à 20 paris', async ({ page }) => {
    await pret(page);
    await page.evaluate(() => BK.Store.addBet({ selections: [{ sport: 'Tennis', event: 'Jannik Sinner - Casper Ruud', mk: { type: 'winner', side: 'A' }, odds: 1.85 }], stake: 20, bookmaker: 'Winamax' }));
    const l = ['sinner bat ruud 20€ à 1,85 winamax', 'psg - om plus de 2,5 buts 1,75 10€', 'bonne chance les gars', 'mbappé buteur 60€ 2,10 betclic', 'alcaraz bat zverev 1,60'];
    await ecrire(page, l.join('\n'));
    assert.equal(await page.locator(K).count(), 5);
    assert.match(await dit(page, X + ' [data-xp-z=tout]', /paris lus/), /^4 paris lus · 2 à compléter Enregistrer les 2 complets$/);
    const lus = (await page.$$eval(K, e => e.map(x => x.innerText))).map(nu);
    assert.match(lus[0], /« sinner bat ruud.*Un pari identique/);
    assert.match(lus[1], /Plus de 2,5 buts.*10,00 € à 1,75 Ajuster$/, 'complet : deux lignes, ses champs repliés');
    assert.match(lus[2], /^Pas un pari : « bonne chance les gars »$/);
    assert.match(lus[3], /Au-dessus de ta limite de 5,0 % par pari/, 'l\'alerte reste visible');
    assert.match(lus[4], /Il manque la mise/);
    // « Ajuster » rouvre les champs d'un ticket complet.
    assert.equal(await page.locator(K).nth(1).locator('[data-xp-f=cote]').isVisible(), false);
    await page.locator(K).nth(1).locator('[data-xp=ajuster]').click();
    await page.locator(K).nth(1).locator('[data-xp-f=cote]').fill('1,80');
    await page.click(X + ' [data-xp=tout]');
    await voir(page, '2 paris enregistrés ✓');
    assert.deepEqual((await paris(page)).map(b => [b.pick, b.odds, b.stake].join(' | ')).sort(), ['Jannik Sinner | 1.85 | 20', 'Kylian Mbappé buteur | 2.1 | 60', 'Plus de 2,5 buts | 1.8 | 10']);
    assert.equal(await page.inputValue(C), [l[0], l[2], l[4]].join('\n'), 'le doublon, la ligne ignorée et l\'incomplet restent');
    // Un doublon voulu s'enregistre quand même, à la main.
    await page.locator(K).nth(0).getByText('Enregistrer quand même').click();
    await attendre(page, () => BK.Store.state.bets.length === 4, null, 'doublon voulu');
    // « Mbappé buteur », déjà noté sans le match : reconnu aussi.
    await ecrire(page, 'mbappé buteur 60€ 2,10');
    await dit(page, K, /Un pari identique/);
    // Un combiné, un match par ligne : un seul ticket.
    await ecrire(page, 'combiné\nsinner bat ruud\nalcaraz bat zverev\n10€ à 2,50 winamax');
    assert.equal(await page.locator(K).count(), 1);
    await dit(page, K, /Jannik Sinner.*Carlos Alcaraz.*Cote totale/);
    await page.click(K + ' .xp-f [data-xp=ok]');
    await attendre(page, () => BK.Store.state.bets.some(b => b.selections.length === 2 && b.totalOdds === 2.5), null, 'combiné');
    // Toute la liste est enregistrée, la page raccourcit : l'écran remonte jusqu'à la confirmation, sous l'en-tête.
    await ecrire(page, ['sinner bat paul 11€ 1,3 winamax', 'rune bat musetti 12€ 1,9 winamax', 'gauff bat rybakina 13€ 2,1 winamax'].join('\n'));
    await page.click(X + ' [data-xp=tout]');
    await attendre(page, () => BK.Store.state.bets.length === 8, null, 'toute la liste');
    await attendre(page, () => { const r = document.querySelector('#v-add .xp-ok').getBoundingClientRect(); return r.top >= document.querySelector('.topbar').getBoundingClientRect().bottom && r.bottom <= innerHeight; }, null, 'la confirmation à l\'écran');
    // L'essai gratuit : 20 paris. Le reste n'est ni perdu ni enregistré.
    await page.evaluate(() => { for (let i = 0; i < 10; i++) BK.Store.addBet({ selections: [{ event: 'Match ' + i, pick: 'Équipe ' + i, odds: 1.9 }], stake: 10, bookmaker: 'Winamax' }); });
    await ecrire(page, ['sinner bat fritz 11€ 1,2', 'rune bat fils 12€ 1,9', 'gauff bat swiatek 13€ 2,1'].join('\n'));
    await page.click(X + ' [data-xp=tout]');
    await attendre(page, () => BK.Store.state.bets.length === 20, null, 'vingt paris');
    await attendre(page, () => !document.getElementById('bk-modal').hidden, null, 'l\'offre s\'ouvre');
    assert.equal((await paris(page)).length, 20);
    await page.keyboard.press('Escape');
    await attendre(page, () => document.querySelector('#v-add [data-z=express]').hidden, null, 'essai terminé : plus de saisie');
  });

  scenario('express : le match du programme est relié (Premium : MatchUp ; à 5 € : tous sports, jamais MatchUp ; sans compte : aucun), puis réglé tout seul', async ({ page, monde, appareil }) => {
    // Sans compte : la phrase se lit, sans programme.
    await pret(page);
    await ecrire(page, 'martin bat rossi 20€ 1,85');
    await dit(page, K, /Vainqueur du match/);
    assert.equal(await page.locator(K + ' .xp-r').count(), 0);
    await page.click(X + ' [data-xp=vider]');
    // MatchUp Premium.
    monde.compte({ email: 'premium@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 } });
    const pr = await appareil();
    await ouvrir(pr);
    await seConnecter(pr, 'premium@exemple.fr', 'secret12');
    await attendre(pr, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte branché');
    await onglet(pr, 'add');
    await programmes(pr, true);
    await ecrire(pr, 'martin bat rosier 20€ winamax');
    const t = await dit(pr, K, /Relié au programme MatchUp/);
    assert.match(t, /Lucas Martin – Paolo Rossi · Vainqueur du match · Paris Indoor/);
    assert.match(t, /Compris « Paolo Rossi » pour « rosier »/, 'un nom corrigé se dit');
    assert.match(t, /Cote du programme : mets celle de ton ticket/);
    assert.equal(await champ(pr, 'cote').inputValue(), '1,85');
    await champ(pr, 'cote').fill('1,88');
    await pr.click(K + ' .xp-f [data-xp=ok]');
    await voir(pr, 'il se règlera tout seul après le match');
    const m = await pr.evaluate(() => { const b = BK.Store.state.bets[0], s = b.selections[0]; return [b.source, s.mk, s.odds, !!s.mu, s.mu.surface]; });
    assert.deepEqual(m.slice(0, 4), ['matchup', { type: 'winner', side: 'A' }, 1.88, true]);
    // La phrase à l'envers du programme : le bon camp.
    await ecrire(pr, 'novak - berg 2,30 10€');
    await dit(pr, K, /Qui gagne \?/);
    await pr.locator(K + ' [data-xp=choix]', { hasText: 'Tomas Novak' }).click();
    await dit(pr, K, /^\W*Tomas Novak Jonas Berg – Tomas Novak/);
    await pr.click(K + ' .xp-f [data-xp=ok]');
    await attendre(pr, () => BK.Store.state.bets.length === 2, null, 'second pari');
    assert.deepEqual(await pr.evaluate(() => BK.Store.state.bets.find(b => b.selections[0].odds === 2.3).selections[0].mk), { type: 'winner', side: 'B' });
    // L'offre à 5 € : tous les sports, mais rien de MatchUp.
    const ab = await appareil(), c = await abonneProgramme(ab, monde, 'cinq@exemple.fr');
    await programmes(ab, false);
    assert.equal(await ab.evaluate(() => BK.MU.state.cards.length), 0, 'aucune donnée MatchUp');
    await ecrire(ab, 'martin bat rossi 20€ 1,85');
    await dit(ab, K, /Vainqueur du match/);
    assert.equal(await ab.locator(K + ' .xp-r').count(), 0);
    await ecrire(ab, 'psg gagne 15 euros 1,55 winamax');
    assert.match(await dit(ab, K, /Relié au programme/), /Paris SG – Marseille · Résultat \(1N2\) · Ligue 1/);
    await ab.click(K + ' .xp-f [data-xp=ok]');
    await attendre(ab, () => BK.Store.state.bets.length === 1 && BK.Store.sync.status === 'synced', null, 'envoyé');
    const b = c.paris ? null : await ab.evaluate(() => { const y = BK.Store.state.bets[0]; return [y.source, y.selections[0].ev.id, y.selections[0].odds, !!y.selections[0].mu]; });
    if (b) assert.deepEqual(b, ['prog', 'oa:l1-psg-om', 1.55, false]);
  });

  /** Fausse dictée : __dit([alternatives], finale), __souci(code) ; __n : écoutes lancées ; __refuse : l'autorisation n'est pas encore donnée.
   *  Comme les vraies : un téléphone cesse d'écouter après chaque phrase, un ordinateur continue et garde ses phrases finies. */
  const voix = () => {
    const V = function () { window.__v = this; window.__n = (window.__n || 0) + 1; this.finies = []; };
    window.SpeechRecognition = window.webkitSpeechRecognition = V;
    V.prototype = {
      start() { this.actif = true; if (!window.__attend) setTimeout(() => this.onstart && this.onstart(), 5); },
      stop() { if (this.actif) { this.actif = false; setTimeout(() => this.onend && this.onend(), 5); } }, abort() { this.stop(); }
    };
    window.__dit = (l, fin) => {
      const v = window.__v, r = l.map(t => ({ transcript: t, confidence: 0.9 }));
      r.isFinal = !!fin;
      v.onresult({ resultIndex: v.finies.length, results: v.finies.concat([r]) });
      if (fin && v.continuous) v.finies.push(r); else if (fin) v.stop();
    };
    window.__souci = code => { window.__v.onerror({ error: code }); window.__v.stop(); };
  };
  const mic = X + ' [data-xp=mic]';
  /** Parle ; attend que le champ dise v (rien d'autre). */
  async function parle(page, l, fin, v) {
    await page.evaluate(([l, fin]) => __dit(l, fin), [[].concat(l), !!fin]);
    if (v != null) await attendre(page, v => document.querySelector('#v-add .xp textarea').value === v, v, 'écrit : ' + v).catch(async e => { throw new Error(e.message + '\n    lu : ' + await page.inputValue(C)); });
  }
  const micro = (page, on) => attendre(page, on => document.querySelector('#v-add .xp [data-xp=mic]').getAttribute('aria-pressed') === String(on), on, on ? 'écoute' : 'dictée finie');

  scenario('express : dictée, le texte s\'écrit pendant qu\'on parle, la transcription la plus complète est gardée ; l\'écoute reprend tant qu\'il manque quelque chose', async ({ page, ctx }) => {
    await ctx.addInitScript(voix);
    await pret(page);
    await page.click(mic);
    await dit(page, X, /J'écoute… dis le match, ton choix, la mise et la cote\./);
    await micro(page, true);
    assert.deepEqual(await page.evaluate(() => [__v.lang, __v.interimResults, __v.continuous]), ['fr-FR', true, !MOBILE]);
    await parle(page, 'sinner bat', false, 'sinner bat');
    await dit(page, X, /J'écoute… il manque .*la cote et la mise|J'écoute… il manque .*la mise et la cote/);
    // Le téléphone s'arrête après chaque phrase : l'écoute reprend toute seule. Le texte est remis au propre.
    await parle(page, ['si nerf bat roue de', 'sinner bat ruud'], true, 'sinner bat ruud');
    if (MOBILE) await attendre(page, () => __n === 2, null, 'écoute reprise');
    await micro(page, true);
    await parle(page, 'vingt euros à 1h85 chez win à max', true, 'sinner bat ruud 20 € à 1,85 chez Winamax');
    await dit(page, K, /Jannik Sinner – Casper Ruud/);
    await micro(page, false);
    assert.deepEqual([await champ(page, 'cote').inputValue(), await champ(page, 'mise').inputValue(), await champ(page, 'livre').inputValue()], ['1,85', '20', 'Winamax']);
    // Le pari est complet : la dictée suivante est un autre pari, à la ligne, dit en deux fois.
    await page.click(mic);
    await parle(page, 'psg marseille plus de deux virgule cinq buts', true);
    await attendre(page, () => document.querySelectorAll('#v-add .xp-t').length === 2, null, 'deux tickets');
    if (MOBILE) await attendre(page, () => __n === 4, null, 'écoute reprise');
    await parle(page, 'dix euros à un soixante quinze', true);
    await attendre(page, () => document.querySelector('#v-add .xp [data-xp=tout]') && /Tout enregistrer \(2\)/.test(document.querySelector('#v-add .xp [data-xp=tout]').textContent), null, 'deux paris complets');
    await micro(page, false);
    // « chez Betclic », dit après coup, complète ce pari : ce n'en est pas un troisième.
    await page.click(mic);
    await parle(page, 'chez bête clique', true, 'sinner bat ruud 20 € à 1,85 chez Winamax\npsg marseille plus de 2,5 buts 10 € à 1,75 chez Betclic');
    await micro(page, false);
    await page.click(X + ' [data-xp=tout]');
    await attendre(page, () => BK.Store.state.bets.length === 2, null, 'enregistrés');
    assert.deepEqual((await paris(page)).map(b => [b.pick, b.odds, b.stake, b.book].join(' | ')).sort(), ['Jannik Sinner | 1.85 | 20 | Winamax', 'Plus de 2,5 buts | 1.75 | 10 | Betclic']);
  });

  scenario('express : dictée, rien ne se double ni ne se perd (téléphone qui répète, iPhone qui repart de zéro) ; taper ou enregistrer coupe l\'écoute ; micro refusé : le clavier', async ({ page, ctx }) => {
    await ctx.addInitScript(voix);
    await pret(page);
    // Un téléphone qui redonne toute la phrase à chaque résultat ne la double pas.
    await page.click(mic);
    await page.evaluate(() => { const r = ['rune', 'rune bat', 'rune bat fils 10 € à 1,90'].map(t => Object.assign([{ transcript: t, confidence: 0 }], { isFinal: true })); __v.onresult({ resultIndex: 0, results: r }); __v.stop(); });
    await attendre(page, () => document.querySelector('#v-add .xp textarea').value === 'rune bat fils 10 € à 1,90', null, 'phrase non doublée');
    await micro(page, false);
    await page.click(X + ' [data-xp=vider]');
    // L'iPhone, après un silence, repart de zéro : le début de la phrase reste.
    await page.click(mic);
    await parle(page, 'rune bat fils', false, 'rune bat fils');
    await page.waitForTimeout(900);
    await parle(page, 'dix euros', false, 'rune bat fils 10 €');
    await parle(page, 'dix euros à 1h90', false, 'rune bat fils 10 € à 1,90');
    // Corrigée au clavier : l'écoute s'arrête, ce qui est tapé reste.
    await page.fill(C, 'rune bat fils 12 € à 1,95');
    await micro(page, false);
    await page.evaluate(() => { __v.onresult({ results: [Object.assign([{ transcript: 'rune bat fils 10 € à 1,90 chez Unibet', confidence: 0.9 }], { isFinal: true })] }); });
    await image2(page);
    assert.equal(await page.inputValue(C), 'rune bat fils 12 € à 1,95');
    await page.click(X + ' [data-xp=vider]');
    // Enregistré pendant l'écoute : la phrase ne revient pas s'écrire.
    await page.click(mic);
    await parle(page, 'sinner bat ruud 20 € à 1,85', false, 'sinner bat ruud 20 € à 1,85');
    await dit(page, X, /C'est complet ! Tu peux encore dire le site de paris\./);
    await page.click(K + ' .xp-f [data-xp=ok]');
    await attendre(page, () => BK.Store.state.bets.length === 1, null, 'enregistré');
    await page.evaluate(() => { __v.onresult({ results: [Object.assign([{ transcript: 'sinner bat ruud 20 € à 1,85 chez Winamax', confidence: 0.9 }], { isFinal: true })] }); });
    await image2(page);
    assert.deepEqual([await page.inputValue(C), await page.getAttribute(mic, 'aria-pressed')], ['', 'false']);
    // L'autorisation demandée la première fois : on le dit, et l'attente ne compte pas comme un silence.
    await page.evaluate(() => { window.__attend = true; });
    await page.click(mic);
    await dit(page, X, /Un instant… autorise le micro si on te le demande\./);
    await page.evaluate(() => { window.__attend = false; __v.onstart(); });
    await dit(page, X, /J'écoute…/);
    // Un second appui arrête l'écoute ; rien entendu, micro refusé : on dit quoi faire.
    await page.click(mic);
    await dit(page, X, /Je n'ai rien entendu/);
    await page.click(mic);
    await page.evaluate(() => __souci('not-allowed'));
    await dit(page, X, /Le micro est bloqué pour ce site.*micro de ton clavier/);
    // Changer d'onglet pendant l'écoute coupe le micro.
    await page.click(mic);
    await onglet(page, 'dash');
    await attendre(page, () => window.__v.actif === false, null, 'micro coupé');
  });

  scenario('express : sans dictée dans le navigateur, pas de bouton micro ; Modifier ouvre le formulaire complet, freebet et black list compris', async ({ page, ctx }) => {
    await ctx.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; Object.defineProperty(window, 'SpeechRecognition', { value: undefined }); Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined }); });
    await pret(page);
    assert.equal(await page.locator(X + ' [data-xp=mic]').count(), 0);
    await dit(page, X, /Écris ton pari en une phrase/);
    await page.evaluate(() => { BK.Store.saveFiche({ type: 'noir', nom: 'Ruud', sport: 'Tennis', min: 2, note: 'Trop solide sur terre' }); });
    await ecrire(page, 'ruud bat sinner 10€ à 1,50 freebet confiance 4 #value hier, gagné');
    const t = await dit(page, K, /Casper Ruud/);
    for (const re of [/Gagné/, /Freebet/, /hier/, /★★★★/, /value/, /black list/i]) assert.match(t, re);
    await page.click(K + ' [data-xp=modifier]');
    const F = X + ' [data-xp-z=forme] form';
    await page.locator(F).waitFor({ timeout: T });
    assert.equal(await page.isVisible(C), false, 'le formulaire prend la place de la phrase');
    assert.deepEqual([await page.inputValue(F + ' [data-f=event]'), await page.inputValue(F + ' [data-f=odds]'), await page.inputValue(F + ' input[name=stake]'), await page.isChecked(F + ' input[name=isFreebet]')], ['Casper Ruud - Jannik Sinner', '1,5', '10', true]);
    await page.click(X + ' [data-xp=retour]');
    await dit(page, K, /Casper Ruud/);
    await page.click(K + ' [data-xp=modifier]');
    await page.fill(F + ' [data-f=odds]', '1,60');
    await page.click(F + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 1, null, 'enregistré par le formulaire');
    const b = await page.evaluate(() => { const y = BK.Store.state.bets[0]; return [y.status, y.isFreebet, y.confidence, y.tags, y.selections[0].odds, y.betDate === BK.U.addDays(BK.U.today(), -1), y.manualLock]; });
    assert.deepEqual(b, ['won', true, 4, ['value'], 1.6, true, true]);
    assert.equal(await page.isVisible(C), true);
  });

  scenario('express : pause, exemple et reprise ; Entrée n\'enregistre jamais à l\'aveugle, le curseur reste en place, un texte piégé reste du texte ; mise en page', async ({ page }) => {
    await pret(page);
    // Entrée dans la phrase : le bouton prend la main ; une seconde Entrée enregistre.
    await ecrire(page, 'sinner bat ruud 20€ à 1,85 winamax');
    await page.focus(C);
    await page.keyboard.press('Enter');
    assert.equal((await paris(page)).length, 0);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.xp), 'ok');
    await page.keyboard.press('Enter');
    await attendre(page, () => BK.Store.state.bets.length === 1, null, 'seconde Entrée');
    // Le curseur ne bouge pas pendant qu'on corrige la mise.
    await ecrire(page, 'alcaraz bat zverev 1200€ 1,60');
    await champ(page, 'mise').focus();
    await page.evaluate(() => document.activeElement.setSelectionRange(1, 1));
    await page.keyboard.press('Delete');
    await image2(page);
    assert.deepEqual(await page.evaluate(() => [document.activeElement.value, document.activeElement.selectionStart]), ['100', 1]);
    await dit(page, K, /10,00 % de ta bankroll/);
    // Du HTML dans la phrase reste du texte.
    await ecrire(page, '<img src=x onerror=window.piege=1> bat ruud 10€ 1,5 #<b>x</b>\n"><script>window.piege=1</script> 10€ 2,5');
    await image2(page);
    assert.equal(await page.evaluate(() => window.piege), undefined);
    assert.equal(await page.locator(X + ' [data-xp-z=tickets] img, ' + X + ' [data-xp-z=tickets] script').count(), 0);
    // Mise en page : phrase longue, exemples, liste, sur un petit écran.
    if (MOBILE) await page.setViewportSize({ width: 320, height: 700 });
    for (const t of ['', 'combiné sinner gagne, alcaraz gagne, borussia mönchengladbach gagne contre wolverhampton wanderers, 10€ à 12,50 parionssport confiance 5 #ma-strategie-tres-longue freebet live', 'om - psg 3,20\nsinner bat ruud 20€ 1,85\ntoulouse gagne 10€ 1,5']) {
      await ecrire(page, t);
      if (!t) await page.click(X + ' [data-xp=aide]');
      await image2(page);
      assert.deepEqual(await deborde(page), [], 'débordements : « ' + t.slice(0, 30) + ' »');
    }
    // Un exemple touché se lit tout de suite.
    await ecrire(page, '');
    await page.click(X + ' [data-xp=aide]');
    await page.locator(X + ' [data-xp=exemple]').nth(1).click();
    await dit(page, K, /Plus de 2,5 buts/);
    assert.equal(await page.isVisible(X + ' .xp-aide'), false);
    // Pause : la phrase disparaît, sauf pour noter un pari déjà placé (sans programme).
    await page.evaluate(() => { BK.Store.startPause(7); });
    await attendre(page, () => document.querySelector('#v-add [data-z=express]').hidden, null, 'en pause');
    await page.click('#v-add [data-act=pause-note]');
    await attendre(page, () => !document.querySelector('#v-add [data-z=express]').hidden, null, 'noter un pari placé');
    // L'exemple du site ne s'écrit pas.
    await page.evaluate(() => BK.Store.startDemo(BK.Demo.build()));
    await attendre(page, () => document.querySelector('#v-add [data-z=express]').hidden, null, 'exemple : lecture seule');
  });
};
