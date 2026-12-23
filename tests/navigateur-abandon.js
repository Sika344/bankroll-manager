/* ══════════════════════════════════════════════════════════════════════════
   Essais des abandons et forfaits au tennis (js/abandon.js) dans un vrai
   navigateur : le pari se règle tout seul selon la règle du bookmaker, la fiche
   dit laquelle, et un geste la corrige. Score tapé à la main : une seule
   question, « qui a abandonné ? ».

     node tests/navigateur.js « abandon »      (lancés par tests/navigateur.js)
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, capture, deborde }) => {
  const nu = s => s.replace(/\s+/g, ' ').trim(), jour = n => sim.jourParis(n), M = '#bk-modal .fp';
  const TAILLES = [[320, 640], [390, 800], [768, 1024], [1280, 900]];
  const large = async (page, quoi) => { for (const [w, h] of TAILLES) assert.deepEqual(await deborde(page, w, h), [], quoi + ' à ' + w); await page.setViewportSize(MOBILE ? { width: 390, height: 844 } : { width: 1280, height: 900 }); };
  const synchro = (page, n) => attendre(page, k => BK.Store.state.bets.length === k && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, n, 'compte à jour');
  const mu = (id, pa, pb, o) => Object.assign({ id, src: 'atp', full: true, circuit: 'ATP', tier: '250', tournament: 'Paris Indoor', surface: 'Hard', round: 'R16', pa, pb, day: jour(1), start: null }, o);
  const pari = (id, book, lignes, o) => Object.assign({ v: 2, id, createdAt: jour(2) + 'T11:00:00.000Z', updatedAt: jour(2) + 'T11:00:00.000Z', betDate: jour(2), eventDate: jour(1), sport: 'Tennis', competition: 'Paris Indoor', bookmaker: book,
    betType: lignes.length > 1 ? 'combine' : 'simple', selections: lignes.map(l => Object.assign({ sport: 'Tennis', market: '', pick: '', result: 'pending', odds: 1.8, mk: { type: 'winner', side: 'A' } }, l)),
    totalOdds: lignes.reduce((c, l) => c * (l.odds || 1.8), 1), stake: 10, status: 'pending', source: 'matchup' }, o);

  scenario('abandon : réglé tout seul selon le bookmaker ; la fiche dit la règle ; un geste si le bookmaker a fait autrement, et ça reste', async ({ page, monde }) => {
    page.setDefaultTimeout(T);
    const R = sim.resultats(), H = R.recentHistory_v2, d = jour(1).replace(/-/g, '');
    // Deux abandons sur le circuit principal : « ret. » (score de celui qui passe) et « RET » (on ne sait pas de qui).
    H['Théo Vidal'] = [[d, 'Igor Antonov', 'Paris Indoor', 'H', '6-3 4-1 ret.', 'R16', 1]]; H['Igor Antonov'] = [[d, 'Théo Vidal', 'Paris Indoor', 'H', '6-3 4-1 ret.', 'R16', 0]];
    H['Noah Lang'] = [[d, 'Mateo Cruz', 'Paris Indoor', 'H', '6-4 2-1 RET', 'R16', 1]]; H['Mateo Cruz'] = [[d, 'Noah Lang', 'Paris Indoor', 'H', '6-4 2-1 RET', 'R16', 0]];
    monde.cartes = (f, c) => R[f] || c;
    const V = mu('v1', 'Théo Vidal', 'Igor Antonov'), N = mu('n1', 'Mateo Cruz', 'Noah Lang'), G = mu('g1', 'Lucas Martin', 'Victor Durand');
    const c = monde.compte({ email: 'premium@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true, unitValue: 10 }, paris: [
      pari('aband001', 'Winamax', [{ mu: V }]),
      pari('aband002', 'Betclic', [{ mu: V }]),
      pari('aband003', 'Bwin', [{ mu: V, mk: { type: 'winner', side: 'B' } }]),
      pari('aband004', 'Unibet', [{ mu: V, mk: { type: 'set1', side: 'A' } }]),
      pari('aband005', 'Unibet', [{ mu: N, mk: { type: 'set1', side: 'A' } }]),                                       // le 1er set : à qui ?
      pari('aband006', 'Betclic', [{ mu: V, odds: 1.5 }, { mu: G, odds: 1.7 }]),                                       // l'autre ligne continue, à sa cote
      pari('aband007', 'Betclic', [{ mu: V, odds: null }, { mu: G, odds: null }], { totalOdds: 2.55 }) ] });            // aucune cote de ligne : on la demande
    await ouvrir(page);
    await seConnecter(page, 'premium@exemple.fr', 'secret12');
    await voir(page, '5 paris réglés automatiquement à partir des scores MatchUp', '#bk-toasts');
    await synchro(page, 7);
    const p = id => c.paris.get(id), dit = id => [p(id).status, p(id).autoSettled, p(id).settledOdds];
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(n => dit('aband00' + n)), [['won', true, null], ['void', true, null], ['void', true, null], ['won', true, null], ['pending', false, null], ['won', true, 1.7], ['pending', false, null]]);
    // En cours : ce qui manque, en clair.
    await onglet(page, 'hist');
    await voir(page, 'Abandon à 6-4 2-1. Le score ne dit pas qui avait gagné le 1er set : règle-le d\'un geste.', '#v-hist');
    await voir(page, 'Tous les matchs sont joués, avec une ligne remboursée : mets la cote de chaque ligne et ton gain se calcule tout seul.', '#v-hist');
    await capture(page, 'abandon-1-en-cours', '#v-hist');
    await large(page, 'en cours');
    // Les cotes mises, le combiné se règle dans la foulée.
    await page.locator('#v-hist').getByText('Mettre les cotes').click();
    const cotes = page.locator('#bk-modal form input[data-f=odds]');
    await cotes.nth(0).fill('1,50'); await cotes.nth(1).fill('1,70');
    await page.click('#bk-modal form button[type=submit]');
    await voir(page, 'Pari modifié ✓ : gagné, +7,00 €', '#bk-toasts');
    await synchro(page, 7);
    assert.deepEqual(dit('aband007'), ['won', true, 1.7]);
    // Terminés : la règle appliquée.
    await sousHist(page, 'fini');
    const fiche = async id => { await page.locator('#v-hist [data-act=fiche][data-id=' + id + ']').first().click(); await page.locator(M).waitFor({ timeout: T }); return nu(await page.locator(M).innerText()); };
    const fermer = async () => { await page.click('#bk-modal [data-act=mclose]'); await page.locator('#bk-modal').waitFor({ state: 'hidden', timeout: T }); };
    const w = await fiche('aband001');
    assert.match(w, /Réglé tout seul\. Abandon d'Antonov à 6-3 4-1 : ton joueur passe après le 1er set, la Garantie Abandon de Winamax le paie gagnant\./);
    assert.match(w, /Ton bookmaker a fait autrement \?/);
    await capture(page, 'abandon-2-winamax', '#bk-modal .bk-mbox', true);
    await large(page, 'fiche');
    await fermer();
    assert.match(await fiche('aband004'), /Abandon d'Antonov à 6-3 4-1 : c'était déjà joué, le pari compte\./);
    await fermer();
    const inconnu = await fiche('aband003');
    assert.match(inconnu, /ce qui n'était pas encore joué est remboursé\. C'est la règle la plus courante : celle de Bwin n'est pas dans nos fiches\./);
    await fermer();
    const combi = await fiche('aband006');
    assert.match(combi, /Abandon d'Antonov à 6-3 4-1 : chez Betclic, ce qui n'était pas encore joué est remboursé/);
    assert.match(combi, /Théo Vidal : ton bookmaker a fait autrement \?/);
    await capture(page, 'abandon-3-combine', '#bk-modal .bk-mbox', true);
    await large(page, 'fiche d\'un combiné');
    // La ligne d'un combiné corrigée : la cote repart de toutes les lignes.
    await page.click(M + ' [data-act=ab-regle][data-v=lost]');
    await attendre(page, () => BK.Store.state.bets.find(b => b.id === 'aband006').status === 'lost', null, 'combiné perdu');
    await page.click(M + ' [data-act=ab-regle][data-v=won]');
    await attendre(page, () => BK.Store.state.bets.find(b => b.id === 'aband006').status === 'won', null, 'combiné gagné');
    await fermer();
    // Un geste sur la fiche : le pari change, et le prochain passage n'y revient pas.
    await fiche('aband003');
    await page.click(M + ' [data-act=ab-regle][data-v=lost]');
    await attendre(page, () => /réglé comme tu l'as dit/.test(document.querySelector('#bk-modal .fp').innerText) && document.querySelector('#bk-modal [data-act=ab-regle][data-v=lost]').getAttribute('aria-pressed') === 'true', null, 'fiche à jour');
    await fermer();
    await synchro(page, 7);
    assert.deepEqual([dit('aband003'), dit('aband006'), p('aband003').settledAt.slice(0, 10), p('aband003').manualLock], [['lost', false, null], ['won', false, null], jour(1), true]);
    const envois = monde.ops('save').length;
    await page.reload();
    await synchro(page, 7);
    await attendre(page, () => BK.MU.state.cards.length > 0, null, 'programme relu');
    await page.waitForTimeout(1200);
    assert.deepEqual([dit('aband003')[0], dit('aband002')[0], monde.ops('save').length - envois], ['lost', 'void', 0]);
  });

  scenario('abandon : score tapé d\'un match pas fini — « qui a abandonné ? », et chaque pari suit son bookmaker ; un score mal tapé se voit', async ({ page }) => {
    page.setDefaultTimeout(T);
    await ouvrir(page);
    await page.evaluate(() => {
      const t = BK.U.today(), add = (book, mk, o) => BK.Store.addBet(Object.assign({ stake: 10, bookmaker: book, eventDate: t, betDate: t, selections: [{ sport: 'Tennis', comp: 'ATP Brisbane', event: 'Sinner - Ruud', mk, odds: 1.8 }] }, o));
      BK.Store.saveSettings({ initialBankroll: 1000, currency: 'EUR' });
      add('Winamax', { type: 'winner', side: 'A' }); add('Betclic', { type: 'winner', side: 'A' }); add('Unibet', { type: 'set1', side: 'B' }); add('Unibet', { type: 'games_ou', ou: 'over', line: 13.5 });
    });
    await onglet(page, 'dash');
    await page.locator('#v-dash [data-act=score]').first().click();
    const F = '#bk-modal .scoreform', ab = page.locator(F + ' .sc-ab');
    assert.equal(await ab.isVisible(), false, 'rien n\'est demandé tant que rien n\'est tapé');
    await page.fill(F + ' [data-f=sets]', '6-3 4-1');
    await ab.waitFor({ state: 'visible', timeout: T });
    assert.match(nu(await ab.innerText()), /^Match pas fini : qui a abandonné \? Sinner Ruud$/);
    assert.equal(await page.locator(F + ' button[type=submit]').isDisabled(), true, 'pas de réponse, rien à régler');
    await large(page, 'score arrêté');
    await capture(page, 'abandon-4-qui', '#bk-modal .bk-mbox', true);
    await ab.getByText('Ruud').click();
    await voir(page, '✓ Abandon de Ruud à 6-3 4-1, réglé selon ton bookmaker', F);
    assert.match(nu(await page.locator(F + ' [data-z=sum]').innerText()), /4 paris concernés · \+6,00 €/i);
    await capture(page, 'abandon-5-regle', '#bk-modal .bk-mbox', true);
    // Le score complété : ce n'était pas un abandon, la question disparaît.
    await page.fill(F + ' [data-f=sets]', '6-3 4-6 6-4');
    assert.equal(await ab.isVisible(), false);
    await voir(page, '✓ 6-3 4-6 6-4', F);
    await page.fill(F + ' [data-f=sets]', '6-3 4-1');
    await voir(page, '✓ Abandon de Ruud', F);
    await page.click(F + ' button[type=submit]');
    await voir(page, '4 paris réglés par le score ✓', '#bk-toasts');
    assert.deepEqual(await page.evaluate(() => BK.Store.state.bets.map(b => [b.bookmaker, b.selections[0].mk.type, b.status]).sort()), [['Betclic', 'winner', 'void'], ['Unibet', 'games_ou', 'won'], ['Unibet', 'set1', 'lost'], ['Winamax', 'winner', 'won']]);
    const id = await page.evaluate(() => BK.Store.state.bets.find(b => b.bookmaker === 'Winamax').id);
    await page.evaluate(i => BK.Fiche.ouvrir(i), id);
    assert.match(nu(await page.locator(M).innerText()), /Abandon de Ruud à 6-3 4-1 : ton joueur passe après le 1er set, la Garantie Abandon de Winamax le paie gagnant\./);
  });
};
