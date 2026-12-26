/* ══════════════════════════════════════════════════════════════════════════
   Essais du style de jeu des joueurs (js/styles.js) et du mot « Autre » du
   journal, dans un vrai navigateur.

     node tests/navigateur.js styles       (lancés par tests/navigateur.js)
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs');

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, sousOnglet, sousHist, seConnecter, deborde }) => {
  const F = '#v-add [data-pane=manual] form', M = '#bk-modal';
  const nu = s => s.replace(/\s+/g, ' ').trim();
  /** Les menus de style d'un ticket : « Style de Sinner · déjà noté = Grosse frappe ». */
  const menus = (page, dans) => page.$$eval(dans + ' select[data-f^=style]', l => l.map(x => x.closest('label').querySelector('span').textContent.replace(/\s+/g, ' ').trim() + ' = ' + x.options[x.selectedIndex].textContent));
  /** Choisit un découpage de l'analyse. */
  async function decoupe(page, nom) {
    await page.locator('#v-ana .tabs2 button', { hasText: nom }).first().click();
    await page.locator('#v-ana .tabs2 button[aria-pressed=true]', { hasText: nom }).waitFor({ timeout: T });
  }
  async function saisir(page, match, cote) {
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', 'Tennis');
    await page.fill(F + ' [data-f=event]', match);
    await page.fill(F + ' [data-f=odds]', cote);
    await page.fill(F + ' input[name=stake]', '10');
    await page.selectOption(F + ' select[name=bookmaker]', 'Betclic');
  }
  /** Rien ne déborde, même sur le plus petit des téléphones. */
  async function tient(page, quoi) {
    const v = page.viewportSize(), l = await deborde(page);
    assert.deepEqual(l, [], quoi);
    if (!MOBILE) return;
    const petit = await deborde(page, 320, v.height);
    await deborde(page, v.width, v.height);
    assert.deepEqual(petit, [], quoi + ' (320 px)');
  }
  const enregistrer = async (page, n) => {
    await page.click(F + ' button[type=submit]');
    await attendre(page, n => BK.Store.state.bets.length === n, n, n + ' paris enregistrés');
  };

  scenario('styles : choisis à la main, une fois par joueur — déjà là au ticket suivant, dans l\'analyse, sur la fiche du pari et dans l\'export', async ({ page }) => {
    await ouvrir(page);
    await page.evaluate(() => { BK.Store.saveSettings({ initialBankroll: 1000, unitValue: 10, initialized: true }); });
    // Avant même le match : les deux menus sont là, sans nom. L'affiche tapée, ils portent les noms.
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', 'Tennis');
    assert.deepEqual(await menus(page, F), ['Style du joueur 1 = Non précisé', 'Style du joueur 2 = Non précisé']);
    await saisir(page, 'Jannik Sinner - Carlos Alcaraz', '1,90');
    assert.deepEqual(await menus(page, F), ['Style de Sinner = Non précisé', 'Style d\'Alcaraz = Non précisé']);
    assert.equal(await page.locator(F + ' select[data-f=style0] option').count(), 12, 'onze styles, et rien');
    await page.selectOption(F + ' [data-f=style0]', 'puissance');
    await page.selectOption(F + ' [data-f=style1]', 'complet');
    await tient(page, 'le ticket et ses styles');
    // Le journal : « Style de jeu », et « Autre » qui se dit en deux mots.
    await page.click(F + ' summary:has-text("Stratégie et journal")');
    assert.equal(await page.locator(F + ' [data-z=jautre]').count(), 0);
    await page.click(F + ' [data-act=journal][data-c=base][data-v=style]');
    await page.click(F + ' [data-act=journal][data-c=base][data-v=autre]');
    await page.fill(F + ' [data-z=jautre]', 'météo');
    // Une autre réponse redessine le journal : le mot tapé reste.
    await page.click(F + ' [data-act=journal][data-c=pq][data-v=analyse]');
    assert.equal(await page.inputValue(F + ' [data-z=jautre]'), 'météo');
    await tient(page, 'le journal');
    await enregistrer(page, 1);
    assert.deepEqual(await page.evaluate(() => [BK.Store.state.bets[0].journal, BK.Store.fiches('joueur').map(f => f.nom + ' ' + f.style).sort()]),
      [{ pq: 'analyse', base: ['style', 'autre'], autre: 'météo' }, ['Carlos Alcaraz complet', 'Jannik Sinner puissance']]);
    // Au ticket suivant, Sinner est connu, quelle que soit l'écriture ; l'autre reste à dire.
    await saisir(page, 'J. Sinner - Casper Ruud', '1,40');
    assert.deepEqual(await menus(page, F), ['Style de Sinner · déjà noté = Grosse frappe', 'Style de Ruud = Non précisé']);
    await enregistrer(page, 2);
    await page.evaluate(() => {
      const j = n => BK.U.addDays(BK.U.today(), -n), l = BK.Store.state.bets.map(b => b.id);
      l.forEach((id, i) => BK.Store.updateBet(id, { status: i ? 'lost' : 'won' }));
      [['Medvedev - Alcaraz', 'A', 'lost'], ['Shelton - Ruud', 'B', 'won']].forEach((x, i) => BK.Store.addBet({ betDate: j(i + 2), eventDate: j(i + 2), stake: 10, bookmaker: 'Betclic', status: x[2], selections: [{ sport: 'Tennis', event: x[0], mk: { type: 'winner', side: x[1] }, odds: 2 }] }));
    });
    // L'analyse : ce qui est connu, et combien de joueurs restent à dire.
    await onglet(page, 'ana');
    await sousOnglet(page, 'cuts');
    await decoupe(page, 'Style adverse');
    await voir(page, 'Jeu complet', '#v-ana');
    assert.match(nu(await texte(page, '#v-ana .stj-i')), /^3 joueurs sans style\./);
    await tient(page, 'le découpage par style');
    await page.click('#v-ana [data-act=styles]');
    await voir(page, 'Le style de tes joueurs', M);
    assert.deepEqual(await page.$$eval(M + ' .stj-b select', l => l.map(x => x.dataset.nom)), ['Casper Ruud', 'Medvedev', 'Shelton'], 'les plus joués d\'abord');
    await page.click(M + ' summary:has-text("C\'est quoi")');
    await tient(page, 'la fenêtre des styles');
    await page.selectOption(M + ' select[data-nom="Casper Ruud"]', 'terrien');
    await page.selectOption(M + ' select[data-nom="Shelton"]', 'service');
    assert.match(await texte(page, M + ' .stj:has(select[data-nom="Shelton"])'), /noté ✓/);
    await page.keyboard.press('Escape');
    await attendre(page, () => document.getElementById('bk-modal').hidden, null, 'fenêtre fermée');
    await voir(page, 'Jeu de terrien', '#v-ana');
    assert.match(nu(await texte(page, '#v-ana .stj-i')), /^1 joueur sans style\./);
    await decoupe(page, 'Style joué');
    await voir(page, 'Grosse frappe', '#v-ana');
    // La fiche d'un pari : le style se corrige sur place, pour tous les paris du joueur.
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await page.locator('#v-hist .brow-o', { hasText: 'Medvedev' }).first().click();
    await page.locator(M + ' select[data-nom="Medvedev"]').waitFor({ timeout: T });
    await page.selectOption(M + ' select[data-nom="Medvedev"]', 'defense');
    await attendre(page, () => (BK.Styles.du('Daniil Medvedev') || {}).k === 'defense', null, 'style noté depuis la fiche');
    assert.equal(await page.inputValue(M + ' select[data-nom="Medvedev"]'), 'defense', 'la fiche redessinée le montre');
    await tient(page, 'la fiche du pari');
    await page.keyboard.press('Escape');
    // L'export tableur : le style joué et le style adverse, le mot du journal.
    await onglet(page, 'set');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#v-set [data-act=export-csv]')]);
    const csv = fs.readFileSync(await dl.path(), 'utf8').replace(/^\ufeff/, '').split(/\r?\n/).map(l => l.split(';').map(x => x.replace(/^"|"$/g, '')));
    const col = n => csv[0].indexOf(n), ligne = csv.find(l => l.some(x => /Carlos Alcaraz/.test(x)));
    assert.deepEqual([ligne[col('Style joué')], ligne[col('Style adverse')], ligne[col('Appui')]], ['Grosse frappe', 'Jeu complet', 'Style de jeu, météo']);
  });

  scenario('styles : MatchUp Premium — rien à choisir pour un match du programme, ses styles rangés avec les miens, et gardés à l\'écran', async ({ page, monde }) => {
    monde.compte({ email: 'styles@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true } });
    await ouvrir(page);
    await seConnecter(page, 'styles@exemple.fr', 'secret12');
    await attendre(page, () => BK.Caps.mu && BK.Store.mode === 'cloud', null, 'compte Premium branché');
    await onglet(page, 'add');
    await page.click('#v-add [data-act=day][data-day=all]');
    await page.click('#v-add [data-act=pick][data-key="atp:A1"][data-side=A]');
    await page.fill('#bk-slip input[name=stake]', '25');
    assert.deepEqual(await menus(page, '#bk-slip'), [], 'MatchUp le sait déjà');
    await page.selectOption('#bk-slip select[name=bookmaker]', 'Winamax');
    await page.click('#bk-slip button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 1, null, 'pari enregistré');
    // Rossi (Counter Puncher Offensif chez MatchUp) : connu aussi pour un pari écrit à la main.
    await saisir(page, 'Rossi - Dupont', '1,80');
    assert.deepEqual(await menus(page, F), ['Style de Rossi · MatchUp = Contre-attaque', 'Style de Dupont = Non précisé']);
    await page.evaluate(() => BK.Store.updateBet(BK.Store.state.bets[0].id, { status: 'won' }));
    await onglet(page, 'ana');
    await sousOnglet(page, 'cuts');
    await decoupe(page, 'Style adverse');
    await voir(page, 'Contre-attaque', '#v-ana');
    await voir(page, 'Ceux de MatchUp y sont regroupés avec ceux que tu notes.', '#v-ana');
    // Ce qui sort du site ne dit rien de MatchUp.
    assert.deepEqual(await page.evaluate(() => { const b = BK.Store.state.bets[0]; return [BK.Stats.cles(b, 'styleAdv'), BK.Stats.cles(b, 'ditAdv')]; }), [['Contre-attaque'], ['Style inconnu']]);
    assert.equal(await page.evaluate(() => BK.Store.fiches('joueur').length), 0, 'rien de MatchUp recopié dans mes fiches');
  });

  scenario('styles : dans l\'exemple, le découpage se lit et rien ne se demande', async ({ page }) => {
    await ouvrir(page, '#exemple');
    await attendre(page, () => BK.Store.mode === 'demo', null, 'exemple ouvert');
    await onglet(page, 'ana');
    await sousOnglet(page, 'cuts');
    await decoupe(page, 'Style adverse');
    assert.ok(await page.evaluate(() => BK.Stats.split(BK.Store.state, 'styleAdv').filter(r => BK.Styles.est(r.key)).length) >= 3, 'plusieurs styles');
    assert.equal(await page.locator('#v-ana .stj-i').count(), 0);
  });
};
