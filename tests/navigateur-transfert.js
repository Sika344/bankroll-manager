/* ══════════════════════════════════════════════════════════════════════════
   Essais du navigateur : transférer son historique depuis une autre appli
   (js/transfert.js), un tableur ou des captures (js/add.js). Chargé par
   tests/navigateur.js, qui prête ses outils. Tous les fichiers sont inventés :
   aucun n'est l'export d'une appli.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs'), path = require('path');

const MATCHS = [['Football', 'PSG - Lyon', 'PSG'], ['Football', 'Lens - Lille', 'Lens'], ['Tennis', 'Sinner - Zverev', 'Sinner'], ['Basketball', 'Lakers - Celtics', 'Lakers'], ['Football', 'Nice - Brest', 'Plus de 2,5 buts']];
const jourA = i => new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10);
/** n paris inventés, un par jour depuis le 1er septembre 2026 : {jour, sport, match, pari, cote, mise, statut, profit}. */
function paris(n) {
  return Array.from({ length: n }, (_, i) => {
    const [sport, match, pari] = MATCHS[i % 5], cote = 1.6 + (i % 8) / 10, mise = i % 3 ? 10 : 20, gagne = i % 7 < 3;
    return { jour: jourA(i), sport, match, pari, cote, mise, gagne, profit: +(gagne ? mise * (cote - 1) : -mise).toFixed(2) };
  });
}
const total = l => +l.reduce((s, x) => s + x.profit, 0).toFixed(2);
/** Un export façon appli de suivi : point-virgule, W et L, le match et le pari dans la même case. */
const csv = l => Buffer.from(['Date;Sport;Label;Odds;Stake;State;Profit'].concat(l.map(x => [x.jour, x.sport, x.match + ' : ' + x.pari, x.cote.toFixed(2), x.mise, x.gagne ? 'W' : 'L', x.profit].join(';'))).join('\n'));

module.exports = function ({ scenario, sim, assert, T, ouvrir, attendre, voir, texte, onglet, seConnecter, bankrollDeDepart, importerFichier, APERCU, deborde }) {
  const M = '#bk-modal', FAIT = M + ' .tr-fait', euros = v => (v < 0 ? '−' : v > 0 ? '+' : '') + Math.abs(v).toFixed(2).replace('.', ',') + ' €';
  const etat = page => page.evaluate(() => ({
    n: BK.Store.state.bets.length, attend: (BK.Transfert.attente() || {}).n || 0, lots: BK.Store.lots().length,
    bk: BK.Store.bankrolls().map(b => [b.nom, BK.Store.vue(b.id).bets.length, b.initial, +BK.Stats.currentBankroll(BK.Store.vue(b.id)).toFixed(2)])
  }));
  const fermer = async page => { await page.click(M + ' [data-act=mclose]'); await attendre(page, () => document.getElementById('bk-modal').hidden, null, 'fenêtre fermée'); };
  const pret = (page, txt) => attendre(page, t => { const b = document.querySelector('#bk-modal form[data-form=import-tableur] button[type=submit]'); return b && b.textContent.replace(/\s+/g, ' ') === t; }, txt, 'le bouton « ' + txt + ' »');
  const importer = async (page, n) => { await page.click(APERCU + ' button[type=submit]'); await voir(page, n, FAIT); };

  scenario('transfert : depuis une autre appli, du premier bouton au tableau de bord ; mêmes chiffres, bankroll d\'aujourd\'hui, annulation', async ({ page }) => {
    const l = paris(34), p20 = l.slice(-20);
    await ouvrir(page);
    await page.click('#v-dash [data-act=transfert]');
    await voir(page, 'Transférer mon historique', M + ' [data-z=mtitle]');
    // Chaque appli : sa marche à suivre ; pas d'export : des captures, ou ses données demandées au site.
    await page.click(M + ' [data-s=betanalytix]');
    await voir(page, 'enlève les filtres', M + ' .tr-pas');
    assert.equal(await page.getAttribute(M + ' [data-s=betanalytix]', 'aria-pressed'), 'true');
    await page.click(M + ' [data-s=captures]');
    await voir(page, 'Choisir mes captures', M + ' .tr-drop');
    await page.click(M + ' .tr-rgpd summary');
    await voir(page, 'articles 15 et 20 du RGPD', M + ' .tr-rgpd');
    assert.match(await texte(page, M + ' .tr-note'), /sites indépendants, sans lien avec celui-ci/);
    await page.click(M + ' [data-s=mabankroll]');
    const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.click(M + ' [data-t=fichier]')]);
    await choix.setFiles({ name: 'export.csv', mimeType: 'text/csv', buffer: csv(l) });
    // L'aperçu : le même nombre, le même profit que là-bas, avant d'importer.
    await voir(page, 'Même profit que dans ton fichier', APERCU);
    const b = await texte(page, APERCU + ' .tr-bilan');
    assert.ok(b.startsWith('34 paris du 1 sept. au 4 oct. 2026') || b.startsWith('34 paris du 1 sept. au 4 oct.'), b);
    assert.ok(b.includes(euros(total(l)).replace('+', '+')), 'le profit de tout le fichier : ' + b);
    assert.match(await texte(page, APERCU + ' .imp-essai'), /il te reste 20 paris\. L'import prend tes 20 paris les plus récents\s?; abonne-toi pour importer les 14 autres/);
    await importer(page, '20 paris importés');
    assert.ok((await texte(page, FAIT)).includes('profit ' + euros(total(p20))));
    // Il connaît sa bankroll d'aujourd'hui : celle du départ s'en déduit.
    await page.fill(FAIT + ' [data-rel=auj]', '300');
    await page.locator(FAIT + ' [data-rel=auj]').blur();
    await voir(page, 'Enregistré ✓', FAIT + ' .tr-rel');
    const dep = +(300 - total(p20)).toFixed(2);
    assert.equal(await page.inputValue(FAIT + ' [data-rel=ini]'), String(dep).replace('.', ','));
    await page.click(FAIT + ' [data-t=voir][data-v=ana]');
    await attendre(page, () => !document.getElementById('v-ana').hidden, null, 'l\'analyse');
    await onglet(page, 'dash');
    await voir(page, '300,00', '#v-dash .hero-v');
    assert.deepEqual(await etat(page), { n: 20, attend: 14, lots: 1, bk: [['Principale', 20, dep, 300]] });
    await voir(page, '14 autres', '#bk-gate');
    // Plus tard, dans Réglages : tout revient comme avant.
    await onglet(page, 'set');
    await page.click('#bk-donnees [data-act=lot-annuler]');
    await voir(page, 'Transfert annulé : 20 paris enlevés', '#bk-toasts');
    assert.deepEqual((await etat(page)).bk, [['Principale', 0, 0, 0]]);
  });

  scenario('transfert : le lien #transfert ouvre la fenêtre ; unités, mots inconnus et sport : demandés, jamais devinés', async ({ page }) => {
    await ouvrir(page, '#transfert');
    await voir(page, 'Transférer mon historique', M + ' [data-z=mtitle]');
    // Des mises de 0,5 à 3 : des euros ou des unités ? Rien ne s'importe avant la réponse.
    const petit = paris(12).map((x, i) => [x.jour, x.match, x.pari, x.cote.toFixed(2), [0.5, 1, 2, 3][i % 4], x.gagne ? 'top' : 'flop'].join(';'));
    await importerFichier(page, 'unites.csv', Buffer.from(['Date;Match;Pari;Cote;Mise;Issue'].concat(petit).join('\n')));
    await voir(page, 'Tes mises vont de 0,5 à 3', APERCU);
    assert.match(await texte(page, APERCU), /« top » veut dire .*« flop » veut dire/);
    await page.selectOption(APERCU + ' [data-c="mot:top"]', 'won');
    await attendre(page, () => !document.querySelector('#bk-modal button[type=submit]').textContent.includes('Importer'), null, 'question des unités');
    await page.selectOption(APERCU + ' [data-c="mot:flop"]', 'lost');
    await voir(page, 'Euros ou unités ?', APERCU + ' button[type=submit]');
    assert.equal(await page.isDisabled(APERCU + ' button[type=submit]'), true);
    await page.click(APERCU + ' [data-t=unite][data-v=u]');
    await pret(page, 'Importer 12 paris');
    await page.fill(APERCU + ' [data-c=vaut]', '20');
    await page.locator(APERCU + ' [data-c=vaut]').blur();
    await attendre(page, () => /Misé\s*390,00\s€/.test(document.querySelector('#bk-modal .tr-bilan').innerText), null, '19,5 unités à 20 € : 390 € misés');
    await importer(page, '12 paris importés');
    assert.deepEqual(await page.evaluate(() => [...new Set(BK.Store.state.bets.map(b => b.stake))].sort((a, b) => a - b)), [10, 20, 40, 60]);
    assert.equal(await page.evaluate(() => BK.Store.state.settings.unitValue), 20, 'l\'unité écrite ici est retenue');
  });

  scenario('transfert : l\'aperçu écrit chaque pari comme il sera rangé ; deux colonnes « Gagné » et « Perdu » se lisent ensemble', async ({ page }) => {
    await ouvrir(page, '#transfert');
    await voir(page, 'Transférer mon historique', M + ' [data-z=mtitle]');
    await importerFichier(page, 'legendes.csv', Buffer.from(['Date;Sport;Pari;Cote;Mise;Gagné;Perdu',
      '03/11/2026;Football;PSG - Lyon : les deux équipes marquent;1,75;10;7,50;', '14/11/2026;Basketball;Lakers - Celtics : Lakers -3,5;1,91;10;;10',
      '16/11/2026;Football;PSG - Nice : PSG + Lens - Metz : Lens + Lille - Brest : Lille + Monaco - Rennes : Monaco;6,40;5;;5'].join('\n')));
    await pret(page, 'Importer 3 paris');
    assert.deepEqual((await page.$$eval(APERCU + ' .imp-quoi', l => l.map(x => x.innerText))).map(x => x.replace(/\s+/g, ' ')),
      ['Combiné · Paris Saint-Germain + Lens + Lille + 1 autre', 'Los Angeles Lakers −3,5 · Los Angeles Lakers - Boston Celtics', 'Les deux équipes marquent : Oui · Paris Saint-Germain - Lyon']);
    await voir(page, 'Même profit que dans ton fichier', APERCU);
    await importer(page, '3 paris importés');
    assert.deepEqual(await page.evaluate(() => BK.Store.state.bets.map(b => b.status + ' ' + b.selections.length).sort()), ['lost 1', 'lost 4', 'won 1']);
  });

  scenario('transfert : l\'essai en prend 20, le reste attend ; une fois abonné, tout entre d\'un geste, chacun dans sa bankroll', async ({ page, monde }) => {
    const un = paris(26), deux = paris(9).map(x => Object.assign(x, { mise: x.mise + 5, profit: +(x.gagne ? (x.mise + 5) * (x.cote - 1) : -(x.mise + 5)).toFixed(2) }));
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await importerFichier(page, 'principale.csv', csv(un));
    await pret(page, 'Importer 20 paris');
    await importer(page, '20 paris importés');
    await fermer(page);
    // Un second fichier, vers une bankroll à créer : l'essai est plein, il s'abonne depuis l'aperçu.
    await importerFichier(page, 'tennis.csv', csv(deux));
    await pret(page, 'Essai gratuit complet');
    await page.selectOption(APERCU + ' [data-c=bk]', '+');
    await page.fill(APERCU + ' [name=bkNom]', 'Tennis');
    await page.fill(APERCU + ' [name=bkIni]', '100');
    await page.click(APERCU + ' [data-act=subscribe]');
    await voir(page, '15 paris de ton historique', M);
    await fermer(page);
    monde.compte({ email: 'transfert@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true } });
    await seConnecter(page, 'transfert@exemple.fr', 'secret12');
    await voir(page, '35 paris t\'attendent sur cet appareil', '#bk-gate');
    await page.click('#bk-gate [data-act=merge]');
    await voir(page, '15 paris importés', FAIT);
    const t = await texte(page, FAIT), cents = v => +v.toFixed(2);
    assert.ok(/Avec les 20 paris de ton essai : 35 paris dans ton compte/.test(t) && /« Principale », « Tennis »/.test(t), t);
    const e = await etat(page);
    // La bankroll d'aujourd'hui n'a pas bougé : c'est le départ qui a reculé.
    assert.deepEqual([e.n, e.attend, e.bk[0].slice(0, 2).concat(e.bk[0][3]), e.bk[1]], [35, 0, ['Principale', 26, 200], ['Tennis', 9, 100, cents(100 + total(deux))]]);
    assert.equal(e.bk[0][2], cents(200 - total(un)));
    await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'tout est sur le compte');
    // Un doute : les deux d'un geste, sur le compte aussi.
    await page.click(FAIT + ' [data-t=annuler]');
    await voir(page, 'Transfert annulé : 15 paris enlevés', '#bk-toasts');
    assert.deepEqual((await etat(page)).bk.map(b => b.slice(0, 2)), [['Principale', 20]]);
    await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'enlevés du compte');
    assert.equal(await page.locator('#bk-gate [data-act=merge]').count(), 0, 'plus rien à proposer');
  });

  scenario('transfert : OpenDocument, Excel 97, page web « .xls », tableau collé, fichier déposé, plusieurs fichiers ; ce qui ne se lit pas est dit', async ({ page }) => {
    const fichier = f => fs.readFileSync(path.join(__dirname, 'fichiers', f));
    await ouvrir(page);
    for (const [nom, type] of [['suivi.ods', 'application/vnd.oasis.opendocument.spreadsheet'], ['suivi.xls', 'application/vnd.ms-excel']]) {
      await importerFichier(page, nom, fichier(nom), type);
      await pret(page, 'Importer 7 paris');
      assert.match(await texte(page, APERCU + ' .tr-bilan'), /^7 paris du 3 nov\. au 27 déc\..*Profit \+8,00 €.*Même profit que dans ton fichier/, nom);
      assert.match(await page.$eval(APERCU + ' select[data-c=feuille]', s => s.options[s.selectedIndex].text), /^2 feuilles réunies/);
    }
    // Un « .xls » d'appli web est souvent une page web : un tableau quand même.
    const l = paris(6), lignes = l.map(x => [x.jour.split('-').reverse().join('/'), x.match, x.pari, x.cote.toFixed(2).replace('.', ','), x.mise, x.gagne ? 'Gagné' : 'Perdu']);
    const html = '<table><tr><th>' + ['Date', 'Match', 'Pari', 'Cote', 'Mise', 'Résultat'].join('</th><th>') + '</th></tr>' + lignes.map(x => '<tr><td>' + x.join('</td><td>') + '</td></tr>').join('') + '</table>';
    await importerFichier(page, 'export.xls', Buffer.from('<html><body>' + html + '</body></html>'), 'application/vnd.ms-excel');
    await pret(page, 'Importer 6 paris');
    // Un PDF : dit, et la fenêtre reste ouverte.
    await importerFichier(page, 'paris.pdf', Buffer.from('%PDF-1.7 rien'), 'application/pdf');
    await voir(page, 'un PDF ne se lit pas ligne par ligne', M + ' .tr-erreur');
    // Collé depuis un tableur ou une page (le tableau suit en HTML) ; un mot seul : rien ne se passe, et c'est dit.
    const coller = (t, h) => page.evaluate(([x, y]) => {
      const d = new DataTransfer();
      d.setData('text/plain', x);
      if (y) d.setData('text/html', y);
      document.querySelector('[data-z=tr-texte]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
    }, [t, h]);
    await page.click(M + ' [data-t=coller]');
    await coller('bonjour');
    await voir(page, 'Je ne vois pas de tableau là-dedans', M + ' [data-z=tr-cmsg]');
    await coller(lignes.map(x => x.join(' ')).join('\n'), html);
    await pret(page, 'Importer 6 paris');
    // Déposé n'importe où dans la fenêtre ; deux fichiers aux mêmes colonnes n'en font qu'un.
    await page.click(APERCU + ' [data-t=retour]');
    const dt = await page.evaluateHandle(([a, b]) => { const d = new DataTransfer(); d.items.add(new File([a], 'a.csv', { type: 'text/csv' })); d.items.add(new File([b], 'b.csv', { type: 'text/csv' })); return d; }, [csv(l).toString(), csv(paris(11).slice(6)).toString()]);
    await page.dispatchEvent(M + ' .tr', 'dragover', { dataTransfer: dt });
    assert.equal(await page.locator(M + ' .tr-drop.drag').count(), 1);
    await page.dispatchEvent(M + ' .tr', 'drop', { dataTransfer: dt });
    await pret(page, 'Importer 11 paris');
    assert.match(await page.$eval(APERCU + ' select[data-c=feuille]', s => s.options[s.selectedIndex].text), /^Les 2 fichiers · 11/);
    await importer(page, '11 paris importés');
    // Le même historique une seconde fois : rien de doublé.
    await importerFichier(page, 'a.csv', csv(paris(11)));
    await pret(page, 'Rien à importer');
    await fermer(page);
    assert.equal((await etat(page)).n, 11);
  });

  scenario('transfert : des années de paris d\'un coup sur un compte abonné ; envoyés, enlevés, sans figer la page', async ({ page, monde }) => {
    const l = Array.from({ length: 1500 }, (_, i) => { const x = paris(5)[i % 5]; return Object.assign({}, x, { jour: new Date(Date.UTC(2024, 0, 1 + (i >> 1))).toISOString().slice(0, 10), match: x.match + (i % 40 ? '' : ' ' + i) }); });
    const c = monde.compte({ email: 'gros@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true }, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true } });
    await ouvrir(page);
    await seConnecter(page, 'gros@exemple.fr', 'secret12');
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte branché');
    await page.evaluate(() => { window.pire = 0; let t = performance.now(); (function f() { const n = performance.now(); window.pire = Math.max(window.pire, n - t); t = n; requestAnimationFrame(f); })(); });
    await importerFichier(page, 'gros.csv', csv(l));
    await pret(page, 'Importer 1500 paris');
    assert.equal(await page.locator(APERCU + ' .imp-essai').count(), 0, 'abonné : aucune limite');
    await importer(page, '1500 paris importés');
    assert.ok(await page.evaluate(() => window.pire) < 3000, 'la page ne se fige pas : ' + Math.round(await page.evaluate(() => window.pire)) + ' ms');
    assert.deepEqual((await etat(page)).bk[0].slice(1, 2).concat((await etat(page)).bk[0][3]), [1500, 1000], 'l\'argent d\'aujourd\'hui n\'a pas bougé');
    await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'tout est envoyé');
    assert.equal(c.paris.size, 1500);
    await page.click(FAIT + ' [data-t=annuler]');
    await attendre(page, () => !BK.Store.state.bets.length && BK.Store.sync.pending === 0, null, 'tout est enlevé');
    assert.deepEqual([c.paris.size, (await etat(page)).bk[0][2]], [0, 1000]);
  });

  scenario('transfert : des captures de « Mes paris » — une illisible, un ticket vu deux fois, une date qui manque ; un seul bouton', async ({ page, ctx }) => {
    const { ligne, carte, dessin, M: LAKERS } = require('./tickets'), dit = t => '<div class="mk" style="padding:0 14px 10px;font-weight:700">' + t + '</div>';
    const image = async corps => {
      const t = await ctx.newPage();
      await t.setViewportSize({ width: 390, height: 500 });
      await t.setContent(dessin(corps, true));
      const b = await t.screenshot({ fullPage: true, scale: 'device' });
      await t.close();
      return b;
    };
    const lyon = carte('Simple', ligne('Paris SG', 'Résultat du match', 'Paris SG - Lyon • 05/12 21:00', '1,50') + dit('Perdu'), '20,00', '0,00');
    const a = await image(carte('Simple', ligne('LeBron James + de 24,5', 'Nombre de points du joueur', LAKERS + ' • 02/12 01:30', '1,85') + dit('Gagné'), '10,00', '18,50') + lyon);
    const b = await image(lyon + carte('Simple', ligne('Carlos Alcaraz', 'Vainqueur du match', 'Carlos Alcaraz - Jannik Sinner', '2,10') + dit('Gagné'), '12,00', '25,20') +
      carte('Simple', ligne('Golden State Warriors', 'Vainqueur du match', LAKERS, '2,10'), '12,00', '25,20'));
    const png = (name, buffer) => ({ name, mimeType: 'image/png', buffer }), BANDE = '#v-add [data-z=ocrtous]';
    await ouvrir(page);
    await bankrollDeDepart(page, 100);
    await page.click('#v-dash [data-act=transfert]');
    await page.click(M + ' [data-s=captures]');
    await page.setInputFiles(M + ' [data-t=images]', [png('a.png', a), png('abimee.png', Buffer.from('pas une image')), png('b.png', b)]);
    await page.locator('#v-add .det-r').first().waitFor({ state: 'visible', timeout: 60000 });
    await voir(page, 'La capture no 2 n\'a pas pu être lue', '#v-add');
    assert.match(await texte(page, BANDE), /5 paris lus 3 complets, 1 à compléter plus bas, 1 doublon laissé de côté\. Enregistrer les 3 paris Un pari terminé sans date lisible : quel jour \?/);
    const rangs = await page.$$eval('#v-add .det-r', x => x.map(y => y.innerText.replace(/\s+/g, ' ')));
    assert.match(rangs[0], /LeBron James.* 2 déc\. .*@1,85 10,00 € ✓ Gagné/);
    assert.match(rangs[2], /Vu sur deux captures : gardé une seule fois/);
    assert.match(rangs[3], /Il manque sa date/);
    assert.deepEqual(await deborde(page), [], 'rien ne dépasse');
    // Le jour qui manque, d'un coup ; puis tout, d'un bouton.
    await page.fill(BANDE + ' [data-z=ocrdate]', '2026-11-16');
    await voir(page, 'Enregistrer les 4 paris', BANDE);
    await page.click(BANDE + ' [data-act=ocr-tous]');
    await voir(page, '4 paris importés', FAIT);
    const l = await page.evaluate(() => BK.Store.state.bets.map(b => [b.eventDate, b.betDate, b.status, b.stake, b.totalOdds, b.source, (b.settledAt || '').slice(0, 10)]).sort());
    const auj = await page.evaluate(() => BK.U.today());
    assert.deepEqual(l, [['2026-11-16', '2026-11-16', 'won', 12, 2.1, 'ocr', '2026-11-16'], ['2026-12-02', '2026-12-02', 'won', 10, 1.85, 'ocr', '2026-12-02'],
      ['2026-12-05', '2026-12-05', 'lost', 20, 1.5, 'ocr', '2026-12-05'], [auj, auj, 'pending', 12, 2.1, 'ocr', '']], 'chacun à son jour');
    // Des paris d'avant : l'argent d'aujourd'hui (100 €, moins les 12 € en jeu s'ils sont comptés) ne bouge pas.
    assert.equal(await page.evaluate(() => +BK.Stats.currentBankroll(BK.Store.state).toFixed(2)), 100);
    // Fermée, elle laisse sur l'historique ; l'onglet Ajouter garde la trace de ce qui est entré.
    await fermer(page);
    await attendre(page, () => !document.getElementById('v-hist').hidden, null, 'historique affiché');
    await onglet(page, 'add');
    await voir(page, '✓ 4 paris enregistrés', BANDE);
    assert.equal(await page.locator('#v-add .card.detected').count(), 0);
  });
};
