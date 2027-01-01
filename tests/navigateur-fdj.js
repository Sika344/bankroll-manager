/* ══════════════════════════════════════════════════════════════════════════
   Essais des paris propres à la FDJ dans un vrai navigateur : notés à la main
   (deux cases pour deux joueurs), écrits au ticket rapide, pris en photo, puis
   réglés tout seuls ; et la question posée quand la feuille ne suffit pas.

     node tests/navigateur.js « paris de la FDJ »   (lancés par tests/navigateur.js)
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, bankrollDeDepart, seConnecter, capture, deborde }) => {
  const recus = require('./recus'), { le, match, aLHeure } = sim.saison, F = '#v-add [data-pane=manual] form', D = '#v-add .card.detected', nu = s => s.replace(/\s+/g, ' ').trim();
  const large = async (page, ou) => assert.deepEqual(await deborde(page, MOBILE ? 390 : 1280, MOBILE ? 844 : 900), [], ou);
  const paris = page => page.evaluate(() => BK.Store.state.bets.map(b => [b.status, b.selections.map(s => [s.event, s.mk.type, s.mk.player || s.mk.side, s.result].join(' | ')).join(' + ')]));
  /** Un match de foot et sa feuille : ses buts [minute, camp, buteur], ses joueurs [nom, camp, 1 titulaire · 0 entré · null resté sur le banc]. */
  const foot = (id, quand, comp, a, b, buts, joueurs) => match(id, quand, 'football', comp, a, b, { v: 1, complet: true, reg: true,
    buts: buts.map(([m, c, j]) => ({ m, x: 0, c, j, t: 'but', p: null })), joueurs: joueurs.map(([n, c, tit]) => ({ n, c, min: tit == null ? 0 : 1, tit: tit ? 1 : 0, b: buts.filter(x => x[2] === n).length, p: 0, t: null, tc: null, k: 0 })) },
  { fin: ['A', 'B'].map(c => buts.filter(x => x[1] === c).length) });
  // Des clubs et des joueurs connus ; les dates, les scores et les buts sont imaginés.
  const SAISON = () => [
    foot(1, '02/01 21:00', 'Ligue 1', 'Paris Saint Germain', 'Marseille', [[12, 'A', 'Ousmane Dembélé'], [31, 'A', 'Désiré Doué'], [70, 'B', 'Mason Greenwood'], [85, 'B', 'Amine Gouiri']], [['Ousmane Dembélé', 'A', 1], ['Bradley Barcola', 'A', 1], ['Désiré Doué', 'A', 1], ['Mason Greenwood', 'B', 1], ['Amine Gouiri', 'B', 0]]),
    foot(2, '03/01 18:00', 'Serie A', 'Inter Milan', 'Lazio', [[9, 'A', 'Lautaro Martínez'], [55, 'A', 'Marcus Thuram']], [['Lautaro Martínez', 'A', 1], ['Marcus Thuram', 'A', 1], ['Mattia Zaccagni', 'B', 1]]),
    foot(3, '03/01 21:00', 'LaLiga', 'Real Madrid', 'Getafe', [[62, 'A', 'Endrick'], [80, 'A', 'Kylian Mbappé']], [['Kylian Mbappé', 'A', 1], ['Vinícius Júnior', 'A', 1], ['Rodrygo', 'A', 1], ['Endrick', 'A', 0], ['Borja Mayoral', 'B', 1]])
  ];

  scenario('paris de la FDJ à la main : deux cases pour deux joueurs, gardées d\'un pari à l\'autre ; deux fois le même nom est refusé', async ({ page }) => {
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=manual]');
    await page.selectOption(F + ' [data-f=sport]', 'Football');
    await page.fill(F + ' [data-f=event]', 'PSG - OM');
    // Le pari d'équipe est au menu du match.
    await page.selectOption(F + ' [data-f=type]', 'win_lead2');
    await page.selectOption(F + ' [data-f=side]', 'B');
    await capture(page, 'fdj-1-mene', F);
    await page.click(F + ' [data-act=leg-sur][data-v=joueur]');
    const menu = await page.locator(F + ' [data-f=type] option').evaluateAll(l => l.slice(0, 5).map(o => o.textContent));
    assert.deepEqual(menu, ['Buteur', 'Buteur ou son remplaçant', 'Combiné buteurs', 'Premier buteur', 'Au moins 2 buts d\'un joueur']);
    await page.selectOption(F + ' [data-f=type]', 'p_goalduo');
    assert.deepEqual(await page.locator(F + ' .jr > span').allInnerTexts(), ['Joueur 1', 'Joueur 2']);
    await voir(page, 'Écris le nom des deux joueurs', F);
    await large(page, 'deux cases');
    await page.fill(F + ' [data-f=player]', 'Ousmane Dembélé');
    await voir(page, 'Écris le nom des deux joueurs', F);
    await page.fill(F + ' [data-f=player2]', 'O. Dembélé');
    await voir(page, 'Écris deux joueurs différents', F);
    await page.fill(F + ' [data-f=player2]', 'Bradley Barcola');
    await voir(page, 'tu dis si Ousmane Dembélé et Bradley Barcola ont marqué tous les deux', F);
    await capture(page, 'fdj-2-combine-buteurs', F);
    // Un seul joueur : le premier reste ; revenir à deux : la seconde case attend.
    await page.selectOption(F + ' [data-f=type]', 'p_goalsub');
    assert.deepEqual([await page.inputValue(F + ' [data-f=player]'), await page.locator(F + ' [data-f=player2]').count()], ['Ousmane Dembélé', 0]);
    await capture(page, 'fdj-3-remplacant', F);
    await page.selectOption(F + ' [data-f=type]', 'p_goalduo');
    await page.fill(F + ' [data-f=odds]', '5,10');
    await page.fill(F + ' input[name=stake]', '5');
    await page.click(F + ' button[type=submit]');
    await voir(page, 'écris le nom des deux joueurs', F);
    await page.fill(F + ' [data-f=player2]', 'Bradley Barcola');
    await page.click(F + ' button[type=submit]');
    await voir(page, 'Pari enregistré ✓', '#bk-toasts');
    assert.deepEqual(await paris(page), [['pending', 'PSG - OM | p_goalduo | Ousmane Dembélé & Bradley Barcola | pending']]);
    await onglet(page, 'hist');
    await voir(page, 'Ousmane Dembélé et Bradley Barcola buteurs', '#v-hist');
    await large(page, 'historique');
    await capture(page, 'fdj-4-historique', '#v-hist');
    // Réglé d'un geste : la question nomme les deux ; l'un des deux n'a pas joué, c'est remboursé.
    await page.click('#v-hist [data-act=score]');
    await voir(page, 'Ousmane Dembélé et Bradley Barcola', '#bk-modal');
    await large(page, 'le règlement');
    await capture(page, 'fdj-5-question', '#bk-modal .bk-mbox');
    // Noté sans son match, puis lu sur une capture, les noms dans l'autre sens : le même ticket.
    assert.deepEqual(await page.evaluate(() => {
      const s = player => [{ sport: 'Football', event: '', mk: { type: 'p_goalduo', player }, odds: 5 }], id = BK.Store.addBet({ stake: 7, selections: s('Yamal & Doué') }).id;
      return ['Doué & Yamal', 'L. Yamal & D. Doué', 'Yamal & Barcola', 'Dembélé & Barcola'].map(p => (BK.Add.dejaLa({ stake: 7, totalOdds: 5, selections: s(p) }) || {}).id === id);
    }), [true, true, false, false]);
  });

  scenario('paris de la FDJ, avec un compte : le reçu pris en photo et la phrase écrite sont reliés à leurs matchs, puis réglés tout seuls ; quand la feuille ne dit pas qui a remplacé qui, la question est posée', async ({ page, ctx, monde }) => {
    page.setDefaultTimeout(T);
    const h = { t: le('02/01 12:00') };
    monde.plus = () => ({ detail: true, joueurs: true, sans: {}, heure: h.t });
    monde.monde = () => aLHeure(SAISON(), h.t);
    monde.programme = () => [];
    await page.clock.setFixedTime(h.t);
    monde.compte({ email: 'abonne@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(90), resilie: false, client: true }, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 }, paris: [] });
    const PSG = ['Football', 'L1 McDonald\'s', 'Paris SG', 'Marseille'], REAL = ['Football', 'LaLiga', 'Real Madrid', 'Getafe'], ligne = (m, ...x) => m.concat(x, '');
    const combi = recus.tableau([ligne(PSG, 'Equipe mène de 2 buts ou gagne', 'Paris SG', '1,28', 14817), ligne(['Football', 'Serie A', 'Inter Milan', 'Lazio Rome'], 'Combiné Buteur (Temps Réglementaire)', 'L.Martinez et M.Thuram', '5,10', 16518), ligne(REAL, 'Buteur ou son remplaçant marque (Temps Réglementaire)', 'Kylian Mbappe', '1,55', 16033)], { mise: 5 });
    const simple = recus.tableau([ligne(REAL, 'Buteur ou son remplaçant marque (Temps Réglementaire)', 'Vinicius Jr', '2,30', 16034)], { mise: 10 }).map(l => l.replace(/0[23]\/01\/2027/, '03/01/2027'));
    const images = [await recus.photo(ctx, [{ lignes: combi, marges: true, x: 180, y: 130, angle: -3 }], { h: 1500, ombre: .3 }), await recus.photo(ctx, [{ lignes: simple, marges: true, x: 170, y: 200, angle: 2 }], { h: 1100, ombre: .2 })];
    await ouvrir(page);
    await seConnecter(page, 'abonne@exemple.fr', 'secret12');
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=ocr]');
    await page.setInputFiles('#v-add [data-z=file]', images.map((buffer, i) => ({ name: 'IMG_' + i + '.jpg', mimeType: 'image/jpeg', buffer })));
    await attendre(page, () => document.querySelectorAll('#v-add .card.detected').length === 2 && !document.querySelector('#v-add [data-z=ocrstatus] .spin'), null, 'les deux reçus lus');
    const types = await page.evaluate(() => Array.from(document.querySelectorAll('#v-add .card.detected')).map(c => Array.from(c.querySelectorAll('form .leg')).map(l => ['type', 'side', 'player', 'player2', 'odds'].map(k => { const e = l.querySelector('[data-f=' + k + ']'); return e ? e.value : ''; }).filter(Boolean).join(' · '))));
    assert.deepEqual(types.sort((a, b) => b.length - a.length), [['win_lead2 · A · 1,28', 'p_goalduo · L. Martinez · M. Thuram · 5,1', 'p_goalsub · Kylian Mbappe · 1,55'], ['p_goalsub · Vinicius Jr · 2,3']]);
    await large(page, 'les reçus lus');
    await capture(page, 'fdj-6-recus-lus', D);
    await page.click('#v-add [data-act=ocr-tous]');
    await attendre(page, () => BK.Store.state.bets.length === 2, null, 'les deux enregistrés');
    // La même chose, écrite.
    await page.fill('#v-add [data-xp-z=t]', 'PSG - OM : Dembélé ou Barcola buteur 5€ à 1,60 parions sport');
    await voir(page, 'Ousmane Dembélé ou Bradley Barcola buteur', '#v-add .xp-m');
    await large(page, 'la phrase');
    await capture(page, 'fdj-7-phrase', '#v-add');
    await page.click('#v-add [data-xp=ok]');
    await attendre(page, () => BK.Store.state.bets.length === 3 && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'au compte');
    assert.deepEqual((await paris(page)).map(x => x[0]), ['pending', 'pending', 'pending']);
    // L'outil rouvert une fois tout joué : trois réponses sont sûres, une ne l'est pas.
    h.t = le('04/01 10:00');
    await page.clock.setFixedTime(h.t);
    await page.reload();
    await voir(page, '2 paris réglés automatiquement ✓', '#bk-toasts');
    await voir(page, '1 pari à vérifier', '#bk-toasts');
    const l = await paris(page);
    assert.deepEqual(l.map(x => x[0]).sort(), ['pending', 'won', 'won']);
    assert.deepEqual(l.find(x => x[1].includes('win_lead2'))[1].split(' + ').map(x => x.split(' | ').pop()), ['won', 'won', 'won']);
    await onglet(page, 'hist');
    await voir(page, 'Endrick, entré en cours de match, a marqué : c\'est gagné s\'il a remplacé Vinicius Jr, perdu sinon.', '#v-hist');
    await large(page, 'à vérifier');
    await capture(page, 'fdj-8-a-verifier', '#v-hist');
    await sousHist(page, 'fini');
    const finis = (await page.locator('#v-hist .brow').allInnerTexts()).map(nu);
    assert.equal(finis.length, 2);
    await page.locator('#v-hist .brow', { hasText: 'Combiné' }).first().click();
    await capture(page, 'fdj-9-regles', '#v-hist');
    await large(page, 'réglés');
  });
};
