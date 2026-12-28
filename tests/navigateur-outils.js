/* ══════════════════════════════════════════════════════════════════════════
   Essais des outils du parieur dans un vrai navigateur : calculateur, black
   list, stratégies, journal, discipline, fiche d'un pari, filtres et tri de
   l'historique, unité en %, profil.

     node tests/navigateur.js outils       (lancés par tests/navigateur.js)
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs');

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, sousOnglet, sousHist, histOnglets, seConnecter, capture, importerFichier, APERCU, deborde }) => {
  const F = '#v-add [data-pane=manual] form', M = '#bk-modal', D = '#bk-feuille';
  const nu = s => s.replace(/\s+/g, ' ').trim();
  /** Attend qu'une zone dise quelque chose (espaces insécables compris) ; rend son texte. */
  async function dit(page, sel, re) {
    const fin = Date.now() + T;
    for (;;) {
      const t = await page.locator(sel).first().innerText({ timeout: T }).then(nu, () => '');
      if (re.test(t)) return t;
      if (Date.now() > fin) throw new Error('Jamais dit dans ' + sel + ' : ' + re + '\n    lu : ' + t.slice(0, 900));
      await page.waitForTimeout(60);
    }
  }
  const pressees = (page, sel) => page.$$eval(sel + '[aria-pressed=true]', b => b.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  const fermee = page => attendre(page, () => document.getElementById('bk-modal').hidden && !document.getElementById('bk-feuille'), null, 'fenêtre fermée');
  /** Une bankroll de 1 000 €, une unité de 10 €, sur l'appareil. */
  async function pret(page, reglages) {
    await ouvrir(page);
    await page.evaluate(r => { BK.Store.saveSettings(Object.assign({ initialBankroll: 1000, unitValue: 10, initialized: true }, r)); }, reglages || {});
  }
  /** Le formulaire « à la main », rempli jusqu'au vainqueur d'un match de tennis. */
  async function saisir(page, o) {
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', 'Tennis');
    await page.fill(F + ' [data-f=comp]', o.comp || 'Rome');
    await page.fill(F + ' [data-f=event]', o.event);
    if (o.camp) await page.selectOption(F + ' [data-f=side]', o.camp);
    await page.fill(F + ' [data-f=odds]', o.cote);
    if (o.mise) await page.fill(F + ' input[name=stake]', o.mise);
  }
  /** Seize paris de tennis réglés (sous les 20 de l'essai), un tous les deux jours, avec étiquettes et journal. */
  const semer = page => page.evaluate(() => {
    const j = n => BK.U.addDays(BK.U.today(), -n);
    for (let i = 0; i < 16; i++) {
      BK.Store.addBet({ id: 'seme' + (1000 + i), betDate: j(33 - 2 * i), eventDate: j(33 - 2 * i), stake: i % 5 === 4 ? 25 : 10, bookmaker: i % 4 ? 'Winamax' : 'Betclic', status: i % 3 ? 'won' : 'lost',
        settledAt: j(33 - 2 * i) + 'T20:00:00.000Z', tags: i % 2 ? ['Terre battue'] : [], journal: i % 3 ? { pq: i % 2 ? 'analyse' : 'intuition', prep: i % 4 ? 'prepare' : 'moment', base: ['forme'] } : null,
        selections: [{ sport: 'Tennis', event: (i % 2 ? 'Zverev' : 'Alcaraz') + ' - Ruud', comp: i % 2 ? 'Rome' : 'Indian Wells', mk: { type: 'winner', side: 'A' }, odds: i % 2 ? 1.8 : 2.4 }] });
    }
  });

  scenario('outils : calculateur ouvert depuis le ticket, la mise conseillée y est reportée ; value, marge retirée, mise répartie, cotes', async ({ page }) => {
    await pret(page, { maxStakePct: 5 });
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=manual]');
    await page.fill(F + ' [data-f=odds]', '2,10');
    // Une mise en unités, d'un geste.
    await page.click(F + ' [data-act=mise-u][data-u="2"]');
    assert.equal(await page.inputValue(F + ' input[name=stake]'), '20');
    await page.click(F + ' [data-act=mise-calc]');
    await page.locator(D).waitFor({ timeout: T });
    const o = c => D + ' [data-c=' + c + ']', sortie = () => texte(page, D + ' [data-z=out]');
    // Kelly : la cote du ticket est déjà là.
    await page.click(D + ' [data-o=kelly]');
    assert.equal(await page.inputValue(o('cote')), '2,10');
    await page.fill(o('proba'), '52');
    assert.match(await sortie(), /^20,91 € mise conseillée, soit 2,1 u 2,09 % de ta bankroll \(Kelly entier : 8,4 %\) Si tu te trompes de 5 points \(47 % au lieu de 52 %\), Kelly dirait de ne pas jouer/);
    await page.selectOption(o('fraction'), { label: await page.$eval(o('fraction') + ' option:last-child', x => x.textContent) });
    assert.match(await sortie(), /^50,00 € mise conseillée, soit 5,0 u 5,00 % de ta bankroll, ramenée à ta limite par pari/, 'jamais au-dessus de la limite par pari');
    await page.fill(o('proba'), '40');
    assert.match(await sortie(), /^0 € pas de value à cette cote \(il faudrait 2,50 au moins\) : Kelly dit de passer/);
    assert.ok(await page.isDisabled(D + ' [data-ok]'));
    // Value : ta proba et ta cote juste disent la même chose.
    await page.click(D + ' [data-o=value]');
    await page.fill(o('juste'), '1,80');
    assert.equal(await page.inputValue(o('proba')), '55,6');
    await page.fill(o('mise'), '20');
    assert.match(await sortie(), /^\+16,\d % de value : la cote paie plus que ton estimation 1,80 la cote minimale à prendre avec 55,6 % de chances \+3,3\d € en moyenne par pari de 20,00 €$/);
    // Les cotes du marché, sans la marge.
    await page.click(D + ' details.more summary');
    await page.fill(o('m1'), '1,90'); await page.fill(o('m2'), '1,90');
    assert.match(await texte(page, D + ' [data-z=marche]'), /^Marge du bookmaker : 5,3 % 1 : 50,0 % 2 : 50,0 %/);
    await page.locator(D + ' [data-z=marche] [data-p]').first().click();
    assert.equal(await page.inputValue(o('proba')), '50,0');
    await capture(page, '60-calculateur-value');
    // Une mise pour gagner pareil dans chaque cas.
    await page.click(D + ' [data-o=repartir]');
    await page.fill(o('total'), '10');
    await page.fill(D + ' [data-i="0"]', '3'); await page.fill(D + ' [data-i="1"]', '4');
    await page.click(D + ' [data-plus]');
    await page.fill(D + ' [data-i="2"]', '6');
    assert.deepEqual((await page.$$eval(D + ' [data-m]', b => b.map(x => x.textContent))).map(nu), ['4,45 €', '3,33 €', '2,22 €']);
    assert.match(await sortie(), /^\+3,33 € quelle que soit celle qui passe/);
    // Une cote, dite de quatre façons.
    await page.click(D + ' [data-o=cotes]');
    await page.fill(o('frac'), '3/2');
    assert.deepEqual([await page.inputValue(o('dec')), await page.inputValue(o('imp')), await page.inputValue(o('us'))], ['2,5', '40', '+150']);
    // De retour à la mise : reportée dans le ticket.
    await page.click(D + ' [data-o=mise]');
    await page.fill(o('pct'), '3');
    assert.deepEqual([await page.inputValue(o('mise')), await page.inputValue(o('unites'))], ['30', '3']);
    await page.click(D + ' [data-ok]');
    await fermee(page);
    assert.equal(await page.inputValue(F + ' input[name=stake]'), '30');
    // Depuis l'accueil aussi, sans ticket : pas de bouton « Utiliser ».
    await onglet(page, 'dash');
    await page.click('#v-dash [data-act=calcul]');
    await page.locator(D + ' .ka, ' + M + ' .ka').first().waitFor({ timeout: T });
    assert.equal(await page.locator('.ka [data-ok]').count(), 0);
    await page.keyboard.press('Escape');
    await fermee(page);
  });

  scenario('outils : black list — ajoutée, signalée en saisissant le pari sous la cote mini, puis dans la liste ce qu\'elle a coûté', async ({ page }) => {
    await pret(page);
    await page.evaluate(() => BK.App.go('dash'));
    await page.click('#v-dash .raccs [data-act=noir]');
    assert.match(await texte(page, M + ' .rx'), /Ta liste est vide pour l'instant/);
    await page.fill(M + ' [name=nom]', 'Zverev');
    await page.selectOption(M + ' [name=sport]', 'Tennis');
    await page.fill(M + ' [name=min]', '1,80');
    await page.fill(M + ' [name=note]', 'Je le <b>surcote</b>');
    await page.click(M + ' form[data-form=noir] [type=submit]');
    await voir(page, 'Zverev est sur ta black list ✓', '#bk-toasts');
    assert.match(await texte(page, M + ' .rx-l'), /^🎾 Zverev jouable à partir de 1,80 « Je le <b>surcote<\/b> »$/);
    // Le même nom une deuxième fois : sa fiche est complétée, pas doublée.
    await page.fill(M + ' [name=nom]', 'zverev');
    await page.selectOption(M + ' [name=sport]', 'Tennis');
    await page.fill(M + ' [name=min]', '1,70');
    await page.fill(M + ' [name=note]', 'Trop joué');
    await page.click(M + ' form[data-form=noir] [type=submit]');
    assert.equal(await page.locator(M + ' .rx-l .rx-x').count(), 1);
    assert.match(await texte(page, M + ' .rx-l'), /jouable à partir de 1,70 « Trop joué »$/);
    await page.keyboard.press('Escape');
    await fermee(page);
    // À la saisie : prévenu sous la cote mini, rassuré au-dessus ; jouer contre lui ne dit rien.
    await saisir(page, { event: 'Alexander Zverev - Musetti', cote: '1,50', mise: '10' });
    await dit(page, F, /Zverev est sur ta black list sous 1,70 \(ici 1,50\)/);
    await capture(page, '61-black-list-alerte', F + ' [data-z=aid]');
    await page.fill(F + ' [data-f=odds]', '1,75');
    await dit(page, F, /la cote atteint ton minimum de 1,70/);
    await page.fill(F + ' [data-f=odds]', '1,50');
    await page.click(F + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 1, null, 'pari enregistré');
    // Perdu : la liste compte ce qu'il a coûté malgré l'avertissement.
    await page.evaluate(() => { const b = BK.Store.state.bets[0]; BK.Store.updateBet(b.id, { status: 'lost' }, { manual: true }); BK.Regles.ouvrirNoir(); });
    assert.match(await texte(page, M + ' .rx-l'), /1 pari −10 € « Trop joué » 1 pari pris malgré la liste : −10 €$/);
    // Modifier, puis retirer.
    await page.click(M + ' [data-act=noir-edit]');
    assert.equal(await page.inputValue(M + ' [name=min]'), '1,7');
    await page.fill(M + ' [name=min]', '');
    await page.click(M + ' form[data-form=noir] [type=submit]');
    assert.match(await texte(page, M + ' .rx-l'), /^🎾 Zverev à ne plus jouer/);
    await page.click(M + ' [data-act=noir-del]');
    assert.match(await texte(page, M + ' .rx'), /Ta liste est vide pour l'instant/);
  });

  scenario('outils : stratégies — un modèle réglé à sa main, collé au pari, écarts signalés, résultats, renommée, supprimée', async ({ page }) => {
    await pret(page);
    await semer(page);
    await page.evaluate(() => BK.App.go('dash'));
    await page.click('#v-dash .raccs [data-act=strats]');
    await page.locator(M + ' .st-m [data-act=strat-new]').last().click();
    assert.equal(await page.inputValue(M + ' [name=nom]'), 'Terre battue');
    assert.ok(await page.isVisible(M + ' [name=surface]'), 'la surface, pour le tennis');
    await page.selectOption(M + ' [name=sport]', 'Football');
    assert.equal(await page.isVisible(M + ' [name=surface]'), false);
    await page.selectOption(M + ' [name=sport]', 'Tennis');
    await page.selectOption(M + ' [name=surface]', 'Clay');
    await page.fill(M + ' [name=max]', '1,60'); await page.fill(M + ' [name=min]', '2,50');
    await page.fill(M + ' [name=but]', '20');
    await page.click(M + ' form[data-form=strat] [type=submit]');
    // Les paris qui portaient déjà cette étiquette comptent tout de suite.
    await voir(page, 'Terre battue', M + ' [data-z=mtitle]');
    const d = await texte(page, M + ' .rx');
    assert.match(d, /Tennis.*Terre battue.*cote (de )?1,60 à 2,50/i);
    assert.match(d, /8 paris réglés sur 20/);
    assert.match(d, /YIELD/i);
    assert.match(d, /Quand tu suis tes règles, et quand tu en sors/);
    await capture(page, '62-strategie', M, true);
    // Sur un nouveau pari : choisie d'un geste, et ce qui sort des règles est dit.
    await page.keyboard.press('Escape');
    await fermee(page);
    await saisir(page, { event: 'Sinner - Ruud', cote: '3,00', mise: '25', comp: 'Wimbledon' });
    await page.click(F + ' details[data-z=journal] summary');
    await page.click(F + ' [data-act=tag-on][data-t="Terre battue"]');
    await dit(page, F, /Hors de « Terre battue » : gazon au lieu de terre battue, cote 3,00 au-dessus de ton maximum de 2,50, mise de 2,5 u au lieu de 1 u au plus/);
    // Une étiquette nouvelle, au clavier.
    await page.fill(F + ' [data-z=tagn]', 'Gros coup');
    await page.press(F + ' [data-z=tagn]', 'Enter');
    assert.deepEqual(await pressees(page, F + ' [data-act=tag-on]'), ['Terre battue', 'Gros coup']);
    await page.click(F + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 17, null, 'pari enregistré');
    assert.deepEqual(await page.evaluate(() => BK.Store.state.bets.find(b => b.id.indexOf('seme') !== 0).tags), ['Terre battue', 'Gros coup']);
    // Renommée : ses paris suivent. Terminée : elle ne se propose plus. Supprimée : les paris restent.
    await page.evaluate(() => BK.Regles.voirTag('Terre battue'));
    await page.click(M + ' [data-act=strat-edit]');
    await page.fill(M + ' [name=nom]', 'Ocre');
    await page.click(M + ' form[data-form=strat] [type=submit]');
    await voir(page, 'Ocre', M + ' [data-z=mtitle]');
    assert.equal(await page.evaluate(() => BK.Store.state.bets.filter(b => (b.tags || []).includes('Ocre')).length), 9);
    await page.click(M + ' [data-act=tag-hist]');
    await fermee(page);
    await sousHist(page, 'fini');
    assert.equal(await page.inputValue('#v-hist [data-h=tag]'), 'Ocre');
    assert.deepEqual(await histOnglets(page), ['En cours 1', 'Terminés 8 ✓']);
    await page.evaluate(() => BK.Regles.voirTag('Ocre'));
    await page.click(M + ' [data-act=tag-del]');
    await attendre(page, () => !BK.Store.fiches('strat').length, null, 'stratégie supprimée');
    assert.deepEqual(await page.evaluate(() => [BK.Store.state.bets.length, BK.Store.state.bets.filter(b => (b.tags || []).includes('Ocre')).length]), [17, 0]);
    // Deux stratégies du même nom : refusé, rien de perdu.
    await page.evaluate(() => { BK.Store.saveFiche({ type: 'strat', nom: 'Favoris' }); BK.Regles.ouvrirStrats(); });
    await page.click(M + ' .st-n [data-act=strat-new]');
    await page.fill(M + ' [name=nom]', 'favoris');
    await page.click(M + ' form[data-form=strat] [type=submit]');
    await voir(page, 'Tu as déjà une stratégie « Favoris ».', '#bk-toasts');
  });

  scenario('outils : journal rempli en ajoutant le pari, retrouvé dans sa fiche ; « avec le recul » d\'un geste ; tendances et indice dans Discipline', async ({ page }) => {
    await pret(page);
    await semer(page);
    await saisir(page, { event: 'Sinner - Ruud', cote: '1,90', mise: '10' });
    await page.click(F + ' details[data-z=journal] summary');
    for (const v of ['value', 'prepare', 'forme', 'h2h']) await page.click(F + ' [data-act=journal][data-v=' + v + ']');
    assert.deepEqual((await pressees(page, F + ' [data-act=journal]')).length, 4);
    await page.click(F + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 17, null, 'pari enregistré');
    const id = await page.evaluate(() => BK.Store.state.bets.find(b => b.id.indexOf('seme') !== 0).id);
    assert.deepEqual(await page.evaluate(i => BK.Store.state.bets.find(b => b.id === i).journal, id), { pq: 'value', prep: 'prepare', base: ['forme', 'h2h'] });
    // Le formulaire suivant repart vide.
    assert.deepEqual(await pressees(page, F + ' [data-act=journal]'), []);
    // La fiche : ouverte d'un clic, pas de question sur le recul tant que le pari n'est pas réglé.
    await onglet(page, 'dash');
    await page.locator('#v-dash .brow-o[data-id="' + id + '"]').first().click();
    assert.equal(await texte(page, M + ' .fp-j'), 'Cote trop haute · Prévu à l\'avance · Forme · Face-à-face');
    assert.equal(await page.locator(M + ' [data-act=recul]').count(), 0);
    await page.click(M + ' [data-act=settle][data-st=won]');
    await page.locator(M + ' [data-act=recul]').first().waitFor({ timeout: T });
    assert.match(await texte(page, M + ' .fp-r'), /\+9,00 € .*Gagné/i);
    await page.click(M + ' [data-act=recul][data-v=oui]');
    await attendre(page, i => BK.Store.state.bets.find(b => b.id === i).journal.recul === 'oui', id, 'réponse gardée');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.v), 'oui', 'le focus reste sur le bouton touché');
    await capture(page, '63-fiche-d-un-pari', M, true);
    await page.keyboard.press('Escape');
    await fermee(page);
    // Discipline : l'indice, chaque ligne qui le compose, les tendances.
    await onglet(page, 'ana');
    await sousOnglet(page, 'disc');
    const t = await texte(page, '#v-ana');
    assert.match(t, /Ton indice de discipline|Indice de discipline/i);
    assert.match(t, /Prévu à l'avance/i);
    assert.match(t, /Sur le moment/i);
    const x = await page.evaluate(() => BK.Regles.indice(BK.Store.vue()));
    assert.ok(x && x.n === 17 && x.note > 0 && x.note <= 100);
    assert.ok(t.includes(String(x.note)), 'la note affichée est celle qui est calculée');
    await capture(page, '64-discipline');
  });

  scenario('outils : fiche d\'un pari — cash-out comparé à la fin du match, cashback compté, refaire le même pari, supprimer', async ({ page }) => {
    await pret(page);
    await page.evaluate(() => {
      const t = BK.U.today(), sel = [{ sport: 'Football', comp: 'Ligue 1', event: 'Lens - Lille', mk: { type: 'res', side: 'A' }, odds: 3 }];
      BK.Store.addBet({ id: 'cashout01', betDate: t, eventDate: t, stake: 10, status: 'cashout', cashoutAmount: 15, bookmaker: 'Winamax', selections: sel });
      BK.Store.addBet({ id: 'cashback1', betDate: t, eventDate: t, stake: 10, status: 'lost', bookmaker: 'Betclic', selections: sel });
    });
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    await page.click('#v-hist .hrow [data-id=cashout01][data-act=fiche], #v-hist .hrow [data-act=fiche][data-id=cashout01]');
    await voir(page, 'Sans cash-out, ton pari aurait été…', M);
    await page.click(M + ' [data-act=sanscash][data-v=won]');
    await voir(page, 'Il t\'a coûté', M);
    assert.match(await texte(page, M + ' .fp-q .disc-v'), /^Sans cash-out : \+20,00 €\. Il t'a coûté 15,00 €\.$/);
    await page.click(M + ' [data-act=sanscash][data-v=lost]');
    assert.match(await texte(page, M + ' .fp-q .disc-v'), /^Sans cash-out : −10,00 €\. Il t'a fait gagner 15,00 €\.$/);
    await page.keyboard.press('Escape');
    await fermee(page);
    // Cashback : dans le formulaire d'un pari réglé, compté dans le profit.
    await page.click('#v-hist [data-act=fiche][data-id=cashback1]');
    await page.click(M + ' [data-act=edit]');
    await page.fill(M + ' form [name=cashback]', '4');
    await page.click(M + ' form button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.find(b => b.id === 'cashback1').cashback === 4, null, 'cashback gardé');
    await fermee(page);
    await dit(page, '#v-hist [data-z=count]', /^2 paris · −1,00 €$/);      // +5 € encaissés, −6 € avec le cashback
    await onglet(page, 'ana');
    const c = await texte(page, '#v-ana');
    assert.match(c, /Cash-out et cashback/i);
    assert.match(c, /1 pari encaissé avant la fin : \+5,00 €\. Sans cash-out tu aurais fait −10,00 € : il t'a fait gagner 15,00 €\./);
    assert.match(c, /Cashback : \+4,00 € sur 1 pari\. Sans lui, ton profit serait de −5,00 € au lieu de −1,00 €\./);
    // Refaire le même pari : tout est repris, rien n'est réglé.
    await page.evaluate(() => BK.Fiche.ouvrir('cashout01'));
    await page.click(M + ' [data-act=dupliquer]');
    await voir(page, 'Refaire ce pari', M + ' [data-z=mtitle]');
    assert.equal(await page.inputValue(M + ' form [data-f=event]'), 'Lens - Lille');
    await page.click(M + ' form button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 3, null, 'pari refait');
    const n = await page.evaluate(() => { const b = BK.Store.state.bets.find(x => x.id !== 'cashout01' && x.id !== 'cashback1'); return [b.status, b.stake, b.totalOdds, b.cashoutAmount, b.sansCashout]; });
    assert.deepEqual(n.slice(0, 3).concat(n[3] == null, n[4] == null), ['pending', 10, 3, true, true]);
    // Supprimé depuis sa fiche : elle se ferme.
    await page.evaluate(() => BK.Fiche.ouvrir('cashback1'));
    await page.click(M + ' [data-act=del]');
    await fermee(page);
    assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 2);
  });

  scenario('outils : historique — dates au choix, compétition, stratégie, tri ; la sélection exportée se réimporte à l\'identique ; courbe par période', async ({ page }) => {
    await pret(page);
    await semer(page);
    await onglet(page, 'hist');
    await sousHist(page, 'fini');
    const compte = () => texte(page, '#v-hist [data-z=count]');
    assert.match(await compte(), /^16 paris · /);
    await page.selectOption('#v-hist [data-h=comp]', 'Rome');
    assert.match(await compte(), /^8 paris · /);
    await page.selectOption('#v-hist [data-h=book]', 'Betclic');
    assert.match(await compte(), /^0 pari/, 'les paris de Rome sont tous chez Winamax');
    await page.click('#v-hist [data-act=hreset]');
    await page.selectOption('#v-hist [data-h=tag]', 'Terre battue');
    assert.match(await compte(), /^8 paris · /);
    // Deux dates au choix.
    await page.selectOption('#v-hist [data-h=period]', 'du');
    const j = n => page.evaluate(n => BK.U.addDays(BK.U.today(), -n), n);
    await page.fill('#v-hist [data-h=de]', await j(20));
    await page.fill('#v-hist [data-h=a]', await j(10));
    const attendus = await page.evaluate(() => { const d = n => BK.U.addDays(BK.U.today(), -n); return BK.Store.state.bets.filter(b => (b.tags || []).length && b.eventDate >= d(20) && b.eventDate <= d(10)).length; });
    assert.ok(attendus >= 2 && attendus <= 4);
    assert.match(await compte(), new RegExp('^' + attendus + ' paris · '));
    await page.click('#v-hist [data-act=hreset]');
    assert.equal(await page.isVisible('#v-hist [data-h=de]'), false);
    // Trier : par gain, du plus gros au plus petit ; la date passe sur la ligne.
    await page.selectOption('#v-hist [data-h=tri]', 'gain');
    const gains = await page.evaluate(() => BK.UI.listeFiltree().map(b => BK.Stats.betProfit(b)));
    assert.deepEqual(gains, gains.slice().sort((a, b) => b - a));
    assert.equal(await page.locator('#v-hist .hday').count(), 0);
    await page.selectOption('#v-hist [data-h=tri]', '');
    // La sélection part dans un fichier ; tout effacé, elle revient avec stratégies, journal et cashback.
    await page.evaluate(() => BK.Store.updateBet('seme1001', { cashback: 2.5, estimatedProb: 60, confidence: 4 }));
    await page.selectOption('#v-hist [data-h=tag]', 'Terre battue');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#v-hist [data-act=hexport]')]);
    const csv = fs.readFileSync(await dl.path());
    assert.match(dl.suggestedFilename(), /^bankroll-selection-\d{4}-\d\d-\d\d\.csv$/);
    assert.equal(csv.toString('utf8').trim().split('\n').length, 9, 'huit paris et la ligne de titres');
    const lire = () => page.evaluate(() => BK.Store.state.bets.filter(b => (b.tags || []).includes('Terre battue'))
      .map(b => [b.eventDate, b.status, b.stake, b.totalOdds, b.tags.join(), b.cashback || 0, b.estimatedProb || 0, b.confidence || 0, +BK.Stats.betProfit(b).toFixed(2)].join('|')).sort());
    const avant = await lire();
    assert.equal(avant.length, 8);
    await page.evaluate(() => BK.Store.resetAll());
    await attendre(page, () => !BK.Store.state.bets.length, null, 'tout effacé');
    await importerFichier(page, dl.suggestedFilename(), csv);
    await voir(page, 'Importer 8 paris', APERCU);
    await page.click(APERCU + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 8, null, 'paris revenus');
    await page.click('#bk-modal [data-act=mclose]');
    assert.deepEqual(await lire(), avant);
    // Accueil : la courbe sur 7 jours, 30 jours… et ce que la période a rapporté.
    await onglet(page, 'dash');
    assert.deepEqual(await page.$$eval('#v-dash [data-act=courbe]', b => b.map(x => x.textContent.replace(/\s+/g, ' ').trim())), ['7 j', '30 j', '3 mois', '1 an', 'Tout']);
    for (const jours of [7, 30]) {
      await page.click('#v-dash [data-act=courbe][data-v="' + jours + '"]');
      await attendre(page, v => document.querySelector('#v-dash [data-act=courbe][data-v="' + v + '"]').getAttribute('aria-pressed') === 'true', jours, 'période choisie');
      const gain = await page.evaluate(j => BK.U.signMoney(BK.Stats.courbeDepuis(BK.Stats.curve(BK.Store.vue()), j).gain, 'EUR', 2), jours);
      assert.ok((await texte(page, '#v-dash .hero-p')).includes(nu(gain)), 'le gain des ' + jours + ' jours est écrit : ' + gain);
    }
    // L'écran change de largeur pile à la fin d'une animation : Chart.js met la nouvelle taille de côté et ne
    // redessine pas (ici, forcé). La courbe reprend quand même la largeur de son cadre.
    await attendre(page, () => { const c = document.querySelector('#v-dash canvas'); return c.offsetWidth === c.parentNode.clientWidth; }, null, 'courbe posée');
    assert.equal(await page.evaluate(() => {
      const c = document.querySelector('#v-dash canvas'), l = c.parentNode.clientWidth;
      Chart.getChart(c)._resize(l + 80, c.offsetHeight);
      const trop = c.offsetWidth - l;
      window.dispatchEvent(new Event('resize'));
      return trop;
    }), 80, 'courbe trop large');
    await attendre(page, () => { const c = document.querySelector('#v-dash canvas'); return c.offsetWidth === c.parentNode.clientWidth; }, null, 'courbe recalée');
  });

  scenario('outils : unité en % de la bankroll, part maximale en jeu et nombre de paris par jour — réglés, puis rappelés à la saisie', async ({ page }) => {
    await pret(page);
    await onglet(page, 'set');
    const S = '#v-set form[data-form=settings], #v-set form';
    await page.selectOption('#v-set [name=unitMode]', 'pct');
    assert.equal(await page.isVisible('#v-set [name=unitValue]'), false);
    await page.fill('#v-set [name=unitPct]', '2');
    await page.locator('#v-set form', { has: page.locator('[name=unitMode]') }).locator('button[type=submit]').click();
    await attendre(page, () => BK.Store.state.settings.unitMode === 'pct', null, 'unité en %');
    assert.deepEqual(await page.evaluate(() => [BK.Stats.unite(BK.Store.vue()), BK.Store.state.settings.unitValue]), [20, 20], 'la valeur du jour est gardée pour le mode potes');
    await page.fill('#v-set [name=maxExposurePct]', '5');
    await page.fill('#v-set [name=maxBetsDay]', '2');
    await page.locator('#v-set form', { has: page.locator('[name=maxExposurePct]') }).locator('button[type=submit]').click();
    await attendre(page, () => BK.Store.state.settings.maxBetsDay === 2, null, 'garde-fous enregistrés');
    // À la saisie : une unité vaut 20 €, et la mise de trop est signalée sans être interdite.
    await saisir(page, { event: 'Sinner - Ruud', cote: '1,90' });
    await page.click(F + ' [data-act=mise-u][data-u="3"]');
    assert.equal(await page.inputValue(F + ' input[name=stake]'), '60');
    await dit(page, F, /6 % de ta bankroll serait en jeu en même temps \(ta limite : 5 %\)/);
    await page.click(F + ' [data-act=mise-u][data-u="1"]');
    await page.click(F + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 1, null, '1er pari');
    await page.evaluate(() => BK.Store.addBet({ betDate: BK.U.today(), eventDate: BK.U.today(), stake: 10, bookmaker: 'Winamax', selections: [{ event: 'A - B', pick: 'A', odds: 2 }] }));
    await saisir(page, { event: 'Alcaraz - Ruud', cote: '1,90', mise: '10' });
    await dit(page, F, /Ce serait ton 3ᵉ pari du jour\. Ta limite : 2 paris\./);
    await onglet(page, 'dash');
    await dit(page, '#v-dash', /Tu as pris 2 paris aujourd'hui : ta limite est de 2 par jour\./);
  });

  scenario('outils : unité en % fixe — choisie au premier réglage, dite en euros, la même après un gain ; changée dans les réglages', async ({ page }) => {
    await ouvrir(page);
    const O = '#bk-onboard form', R = '#v-set form[data-form=bankroll]';
    await page.fill(O + ' [name=initialBankroll]', '500');
    await page.selectOption(O + ' [name=unitSorte]', 'depart');
    await dit(page, O, /1 unité = 5,00 €/);
    await page.fill(O + ' [name=unitValue]', '2');
    await dit(page, O, /1 unité = 10,00 €/);
    assert.deepEqual(await deborde(page), []);
    await page.click(O + ' button[type=submit]');
    const unite = () => page.evaluate(() => { const s = BK.Store.state.settings; return [s.unitMode, s.unitPct, s.unitValue, BK.Stats.unite(BK.Store.vue())]; });
    assert.deepEqual(await unite(), ['depart', 2, 10, 10]);
    await page.evaluate(() => BK.Store.addBet({ betDate: BK.U.today(), eventDate: BK.U.today(), stake: 100, bookmaker: 'Winamax', status: 'won', selections: [{ event: 'A - B', pick: 'A', odds: 2 }] }));
    assert.deepEqual(await unite(), ['depart', 2, 10, 10], '+100 € : l\'unité ne bouge pas');
    // Dans les réglages : les trois façons, avec leur valeur du moment.
    await onglet(page, 'set');
    await dit(page, R, /1 u = 10,00 €, soit 2 % de ta bankroll de départ \(500,00 €\)\. Elle ne bouge plus/);
    await page.selectOption(R + ' [name=unitMode]', 'pct');
    await dit(page, R, /1 u = 12,00 € aujourd'hui, soit 2 % de ta bankroll du moment \(600,00 €\)/);
    await page.fill(R + ' [name=unitPct]', '1,5');
    await dit(page, R, /1 u = 9,00 € aujourd'hui, soit 1,5 %/);
    await page.selectOption(R + ' [name=unitMode]', 'depart');
    await dit(page, R, /1 u = 7,50 €, soit 1,5 %/);
    assert.deepEqual(await deborde(page), []);
    await page.click(R + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.settings.unitPct === 1.5, null, 'réglages enregistrés');
    assert.deepEqual(await unite(), ['depart', 1.5, 7.5, 7.5]);
    await page.selectOption(R + ' [name=unitMode]', 'fixe');
    assert.deepEqual([await page.inputValue(R + ' [name=unitValue]'), await page.isVisible(R + ' [name=unitPct]'), await texte(page, R + ' [data-z=uaide]').catch(() => '')], ['7,5', false, '']);
  });

  scenario('outils : mon profil de parieur sur l\'exemple, sa carte à partager en image ; rien avant 15 paris', async ({ page }) => {
    await ouvrir(page);
    await page.click('#v-dash [data-act=demo]');
    await page.locator('#v-dash .raccs button', { hasText: 'Profil' }).click();
    await page.locator('#v-ana [data-act=anav][data-v=profil][aria-selected=true]').waitFor({ timeout: T });
    const t = await texte(page, '#v-ana');
    const x = await page.evaluate(() => { const p = BK.Profil.lire(BK.Store.vue(), false); return { type: p.type.nom, n: p.n, fort: p.forts[0] && p.forts[0].nom, mal: p.vigilance.map(v => v.mal || v.titre) }; });
    for (const m of [x.type, 'Tes points forts', 'À surveiller', 'Comment tu mises', x.fort].concat(x.mal)) assert.ok(t.toLowerCase().includes(nu(m).toLowerCase()), 'écrit : ' + m);
    assert.match(t, new RegExp('Lu dans tes ' + x.n + ' paris réglés'));
    await capture(page, '65-profil');
    await page.click('#v-ana [data-act=profil-carte]');
    await page.locator(M + ' [data-z=pcv]').waitFor({ timeout: T });
    assert.match(await page.getAttribute(M + ' [data-z=pcv]', 'aria-label'), new RegExp('^Carte de parieur : ' + x.type));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(M + ' [data-b=dl]')]);
    const png = fs.readFileSync(await dl.path());
    assert.equal(dl.suggestedFilename(), 'profil-de-parieur.png');
    assert.deepEqual([png.slice(1, 4).toString(), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', 1080, 1350]);
    await page.keyboard.press('Escape');
    await fermee(page);
    // Ses propres paris : trop peu, et le site le dit au lieu d'inventer.
    await page.click('#bk-gate [data-act=demo-stop]');
    await attendre(page, () => BK.Store.mode === 'device' && !BK.Store.state.bets.length, null, 'fin de l\'exemple');
    await page.evaluate(() => { for (let i = 0; i < 6; i++) BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', eventDate: BK.U.today(), status: i % 2 ? 'won' : 'lost', selections: [{ sport: 'Football', event: 'A' + i + ' - B', mk: { type: 'res', side: 'A' }, odds: 2 }] }); });
    await onglet(page, 'ana');
    await sousOnglet(page, 'profil');
    assert.match(await texte(page, '#v-ana'), /encore 9 paris|9 paris réglés de plus|15 paris réglés/i);
    assert.equal(await page.locator('#v-ana [data-act=profil-carte]').count(), 0);
  });

  scenario('outils : rapport du mois — ouvert depuis l\'accueil, d\'un mois à l\'autre, conseil mis en black list, bilan complet en PDF avec ou sans euros', async ({ page }) => {
    if (MOBILE) await page.addInitScript(() => {
      navigator.canShare = o => !!(o && o.files && o.files.length === 1 && o.files[0].type === 'application/pdf');
      navigator.share = async o => { window.PARTAGE = { nom: o.files[0].name, octets: Array.from(new Uint8Array(await o.files[0].arrayBuffer())) }; };
    });
    await pret(page);
    // Rien de réglé : pas de rapport vide.
    await page.evaluate(() => BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', selections: [{ event: 'A - B', pick: 'A', odds: 2 }] }));
    await page.click('#v-dash .raccs [data-act=rapport]');
    await dit(page, '#bk-toasts', /Ton rapport se remplit avec tes paris réglés/);
    // Dix paris le mois dernier (Sinner perd tout, Alcaraz gagne), six ce mois-ci.
    await page.evaluate(() => {
      const auj = BK.U.today(), av = BK.Rapport.avant('m:' + auj.slice(0, 7)).slice(2);
      const p = (id, j, qui, st) => BK.Store.addBet({ id, betDate: j, eventDate: j, settledAt: j + 'T20:00:00.000Z', stake: 10, bookmaker: 'Winamax', status: st, selections: [{ sport: 'Tennis', event: qui + ' - Ruud', comp: 'Rome', mk: { type: 'winner', side: 'A' }, odds: 2 }] });
      for (let i = 0; i < 10; i++) p('avant' + (1000 + i), av + '-' + ('0' + (i + 1)).slice(-2), i % 2 ? 'Alcaraz' : 'Sinner', i % 2 ? 'won' : 'lost');
      for (let i = 0; i < 6; i++) p('mois' + (1000 + i), auj.slice(0, 7) + '-01', 'Fils', i < 4 ? 'won' : 'lost');
    });
    await page.click('#v-dash .raccs [data-act=rapport]');
    const R = M + ' [data-z=rp]', choix = M + ' [data-r=p]';
    const mois = await page.evaluate(() => { const m = 'm:' + BK.U.today().slice(0, 7); return { ici: m, avant: BK.Rapport.avant(m) }; });
    assert.equal(await page.inputValue(choix), mois.ici);
    let t = await dit(page, R, /\+20,00 €/);
    for (const m of [/Yield \+33,3 % sur 60 € misés · \+2,0 u/, /Bankroll : 1 000 € → 1 020 €/, /Mieux qu'en .+ \(yield 0,0 %\)/, /Le plus joué/i, /Fils/, /Ne juge pas sur un seul mois/]) assert.match(t, m);
    assert.ok(await page.locator(M + ' #ch-rap').isVisible());
    // Le mois d'avant : la flèche de gauche, jusqu'au bout de la liste.
    await page.click(M + ' [data-r="-1"]');
    assert.equal(await page.inputValue(choix), mois.avant);
    t = await dit(page, R, /0,00 €/);
    assert.match(t, /Ce qui a marché Alcaraz .*\+100,0 %/i);
    assert.match(t, /Ce qui a coûté Sinner .*−100,0 %/i);
    await capture(page, '66-rapport');
    await page.selectOption(choix, '');
    await dit(page, R, /Yield \+12,5 % sur 160 € misés/);
    assert.equal(await page.isDisabled(M + ' [data-r="-1"]'), true);
    // Un conseil : ce joueur à laisser de côté.
    await page.selectOption(choix, mois.avant);
    await dit(page, R, /Laisse Sinner de côté/);
    // Le PDF : partagé par le téléphone, téléchargé sur ordinateur ; sans euros, aucun montant dedans.
    const pdf = async () => {
      if (!MOBILE) {
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click(M + ' [data-r=pdf]')]);
        return { nom: dl.suggestedFilename(), s: fs.readFileSync(await dl.path()).toString('latin1') };
      }
      await page.evaluate(() => { window.PARTAGE = null; });
      await page.click(M + ' [data-r=pdf]');
      await attendre(page, () => window.PARTAGE, null, 'PDF donné au partage du téléphone');
      return page.evaluate(() => ({ nom: PARTAGE.nom, s: PARTAGE.octets.map(n => String.fromCharCode(n)).join('') }));
    };
    let f = await pdf();
    assert.match(f.nom, /^bilan-[a-z]+-\d{4}\.pdf$/);
    assert.ok(f.s.startsWith('%PDF-1.4') && f.s.includes('Alcaraz') && f.s.includes('\\200'), 'un vrai PDF, avec des euros');
    await page.locator(M + ' .rp-b .checks label').click();
    f = await pdf();
    assert.ok(f.s.includes('Alcaraz') && !f.s.includes('\\200'), 'sans les euros : aucun montant');
    // D'un geste sur le bouton du conseil, et seulement là.
    assert.equal(await page.evaluate(() => BK.Store.fiches('noir').length), 0);
    await page.click(M + ' [data-act=noir-sug]');
    await dit(page, M + ' .rx-l', /Sinner à ne plus jouer/);
    assert.deepEqual(await page.evaluate(() => BK.Store.fiches('noir').map(f => f.nom + ' ' + f.sport)), ['Sinner Tennis']);
    // Le conseil ne le repropose pas.
    await page.evaluate(p => BK.Rapport.ouvrir(p), mois.avant);
    await dit(page, R, /Laisse Sinner de côté/);
    assert.equal(await page.locator(M + ' [data-act=noir-sug]').count(), 0);
  });

  scenario('outils : le rapport du mois passé est annoncé au début du mois, jusqu\'à ce qu\'on l\'ait lu ou écarté', async ({ page, appareil }) => {
    const voirRappel = async p => {
      await p.clock.setFixedTime(new Date('2027-01-03T10:00:00'));
      await pret(p);
      await semer(p);
      await onglet(p, 'dash');
      return dit(p, '#v-dash .rapp', /Ton rapport de décembre est prêt/);
    };
    await voirRappel(page);
    await page.click('#v-dash .rapp [data-act=rapport]');
    assert.equal(await page.inputValue(M + ' [data-r=p]'), 'm:2026-12');
    await page.keyboard.press('Escape');
    await fermee(page);
    await onglet(page, 'hist'); await onglet(page, 'dash');
    assert.equal(await page.locator('#v-dash .rapp').count(), 0, 'lu : il ne revient pas');
    await page.reload(); await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'retour');
    assert.equal(await page.locator('#v-dash .rapp').count(), 0, 'même après rechargement');
    const p2 = await appareil();
    await voirRappel(p2);
    await p2.click('#v-dash .rapp [data-act=rapport-non]');
    await attendre(p2, () => !document.querySelector('#v-dash .rapp'), null, 'écarté');
  });

  scenario('mise en page : les outils ne débordent jamais — calculateur, black list, stratégies, journal, fiche, profil, rapport', async ({ page }) => {
    const base = page.viewportSize(), largeurs = [...new Set([base.width, 360, 320])], releves = new Map();
    const verifier = async quoi => {
      for (const w of largeurs) {
        for (const d of await deborde(page, w, base.height)) { const k = w + ' px : ' + d; releves.set(k, (releves.get(k) || []).concat(quoi)); }
      }
      await page.setViewportSize(base);
    };
    const fermer = async () => { await page.evaluate(() => { BK.UI.fermerFeuille(); BK.UI.closeModal(); }); await fermee(page); };
    await pret(page, { maxStakePct: 2 });
    // Des noms longs partout, et de quoi remplir chaque ligne.
    await page.evaluate(() => {
      const S = BK.Store, long = 'Alexandre Christophe Müller-Rasmussen', j = n => BK.U.addDays(BK.U.today(), -n);
      S.saveFiche({ type: 'noir', nom: 'Botic van de Zandschulp', sport: 'Tennis', min: 1.75, note: 'Je le surcote depuis deux saisons, surtout au premier tour des tournois sur terre battue' });
      S.saveFiche({ type: 'noir', nom: long, sport: 'Tennis' });
      S.saveFiche({ type: 'strat', nom: 'Outsiders terre battue deuxième set', sport: 'Tennis', surface: 'Clay', min: 2.2, max: 4.5, mise: 1.5, but: 120, avant: true, simple: true, note: 'Seulement contre un joueur qui sort de cinq sets' });
      for (let i = 0; i < 17; i++) S.addBet({ id: 'large' + (1000 + i), betDate: j(i * 2), eventDate: j(i * 2), settledAt: j(i * 2) + 'T20:00:00.000Z', stake: i % 4 ? 1250.5 : 45, bookmaker: 'Parions Sport En Ligne (FDJ)', status: i === 3 ? 'cashout' : i % 3 ? 'lost' : 'won',
        cashout: i === 3 ? 640.25 : null, cashback: i === 5 ? 125.4 : null, tags: ['Outsiders terre battue deuxième set', 'Coup de cœur du dimanche soir'], tipster: 'Les pronostics de la rédaction', note: 'Match décalé de deux heures par la pluie. '.repeat(3),
        journal: { pq: 'value', prep: 'moment', base: ['forme', 'h2h', 'terrain', 'stats', 'infos'], recul: 'emotion' },
        selections: [{ sport: 'Tennis', event: (i % 2 ? long : 'Botic van de Zandschulp') + ' - Alejandro Davidovich Fokina', comp: 'Barcelona Open Banc Sabadell', mk: { type: 'games_hcp', side: 'A', line: -3.5 }, odds: 2.35 }] });
    });
    for (const o of ['mise', 'value', 'kelly', 'repartir', 'cotes']) {
      await page.evaluate(o => { BK.Outils.ouvrir({ onglet: o, cote: 2.35, proba: 47.5, mise: 1250.5 }); }, o);
      await verifier('calculateur ' + o);
    }
    await fermer();
    await page.evaluate(() => { BK.Regles.ouvrirNoir(); }); await verifier('black list');
    await page.locator(M + ' [data-act=noir-edit]').first().click(); await verifier('black list, à modifier'); await fermer();
    await page.evaluate(() => { BK.Regles.ouvrirStrats(); }); await verifier('stratégies');
    await page.locator(M + ' .st-c').first().click(); await verifier('stratégie, détail');
    await fermer();
    await page.evaluate(() => { BK.Fiche.ouvrir('large1003'); }); await verifier('fiche d\'un cash-out'); await fermer();
    await page.evaluate(() => { BK.Fiche.ouvrir('large1005'); }); await verifier('fiche d\'un cashback'); await fermer();
    await page.evaluate(() => { BK.Fiche.listeCash(); }); await verifier('liste des cash-out'); await fermer();
    await page.evaluate(() => { BK.Profil.carte(); }); await verifier('carte de profil'); await fermer();
    await page.evaluate(() => { BK.Rapport.ouvrir(''); }); await verifier('rapport'); await fermer();
    for (const t of ['resume', 'profil', 'disc']) { await onglet(page, 'ana'); await sousOnglet(page, t); await verifier('analyse ' + t); }
    await onglet(page, 'hist'); await sousHist(page, 'fini');
    await page.selectOption('#v-hist [data-h=period]', 'du'); await verifier('historique, dates au choix');
    await onglet(page, 'dash'); await verifier('accueil');
    await saisir(page, { event: 'Botic van de Zandschulp - Alejandro Davidovich Fokina', cote: '1,45', mise: '1250,50', comp: 'Barcelona Open Banc Sabadell' });
    await page.locator(F + ' details').evaluateAll(l => l.forEach(d => { d.open = true; }));
    await verifier('formulaire, journal ouvert');
    if (releves.size) assert.fail([...releves].map(([k, l]) => k + '\n      vu : ' + l.join(' ; ')).join('\n    '));
  });

  scenario('outils : black list, stratégies et journal suivent le compte sur un autre appareil', async ({ page, monde, appareil }) => {
    const c = monde.compte({ email: 'outils@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(20), resilie: false, client: true }, paris: [] });
    await ouvrir(page);
    await seConnecter(page, 'outils@exemple.fr', 'secret12');
    await attendre(page, () => BK.Store.mode === 'cloud', null, 'compte ouvert');
    await page.evaluate(() => {
      BK.Store.saveFiche({ type: 'noir', nom: 'Real Madrid', sport: 'Football', note: 'Je le surcote' });
      BK.Store.saveFiche({ type: 'strat', nom: 'Outsiders', min: 2.2, max: 4, mise: 0.5 });
      BK.Styles.noter([{ nom: 'Jannik Sinner', style: 'puissance' }]);
      BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', tags: ['Outsiders'], journal: { pq: 'value', prep: 'prepare' }, selections: [{ sport: 'Football', event: 'Lens - Lille', mk: { type: 'res', side: 'B' }, odds: 2.6 }] });
    });
    await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoyé au compte');
    const p2 = await appareil();
    await ouvrir(p2);
    await seConnecter(p2, 'outils@exemple.fr', 'secret12');
    await attendre(p2, () => BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 1, null, 'compte ouvert sur l\'autre appareil');
    assert.deepEqual(await p2.evaluate(() => [BK.Store.fiches('noir').map(f => f.nom + ' · ' + f.note), BK.Store.fiches('strat').map(f => f.nom + ' ' + f.min + '-' + f.max), BK.Store.state.bets[0].tags, BK.Store.state.bets[0].journal, BK.Styles.du('J. Sinner')]),
      [['Real Madrid · Je le surcote'], ['Outsiders 2.2-4'], ['Outsiders'], { pq: 'value', prep: 'prepare' }, { k: 'puissance', toi: true }]);
    // Elles ne sont ni des paris, ni de l'argent.
    assert.deepEqual(await p2.evaluate(() => [BK.Store.state.bets.length, BK.Store.vraisMvts(BK.Store.state.mvts).length]), [1, 0]);
    assert.ok(c, 'compte');
  });
};
