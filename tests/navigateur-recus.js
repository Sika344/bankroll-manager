/* ══════════════════════════════════════════════════════════════════════════
   Essais de la photo d'un ticket en papier (js/papier.js, js/recu.js) dans un
   vrai navigateur : posé de travers sur une table, à l'ombre, tête en bas, deux
   sur la même photo… Le ticket est trouvé, redressé et lu sur l'appareil, puis
   le pari se remplit, s'enregistre, retrouve son match et se règle.

     node tests/navigateur.js « ticket en papier »   (lancés par tests/navigateur.js)

   Les photos viennent de tests/recus.js : des tickets inventés, avec le grain et
   la compression d'un appareil photo. Le tri photo / capture s'en sert.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, MOBILE, ouvrir, attendre, voir, texte, onglet, bankrollDeDepart, abonneProgramme, capture, deborde }) => {
  const recus = require('./recus'), D = '#v-add .card.detected', nu = s => s.replace(/\s+/g, ' ').trim();
  const p2 = n => String(n).padStart(2, '0');
  /** n jours après aujourd'hui (avant : négatif), à Paris : « 2026-12-31 », et comme sur un ticket. */
  const jour = n => sim.jourParis(-n), le = n => jour(n).split('-').reverse().join('/');
  const COMBI = () => ['# PARIONS SPORT', 'point de vente', '-', 'Enregistré le ' + le(0) + ' | 08:02', 'Point 064512 | 0046', '-', '# COMBINÉ 3 PARIS', 'N°128 Football | 1,72', 'Paris SG-Marseille', '1/N/2 : 1', 'N°131 Football | 1,65', 'Lyon-Lens', 'Plus/Moins 2,5 buts : Plus',
    'N°204 Basketball | 1,48', 'Boston-Miami', 'Face à Face : 1', '-', 'Cote totale | 4,20', 'Mise | 5,00 €', 'Gain potentiel maximum | 21,00 €', 'Du ' + le(1) + ' au ' + le(3), 'Montant total | 5,00 €', '=', '9876 5432 1098 7654 32'];
  const SIMPLE = () => ['# PARIONS SPORT', 'point de vente', '-', le(0) + ' 08:12 | 064512', '# SIMPLE', 'N°315 FOOTBALL', 'Real Madrid-Getafe', '1/N/2 : 1 | 1,35', '-', 'Gain potentiel maximum | 13,50 €', 'Montant total | 10,00 €', '=', '1234 5678 9012 3456 78'];

  /** Donne ces images à l'outil et attend les fiches. */
  async function donner(page, images) {
    await page.click('#v-add .modes [data-mode=ocr]');
    await page.setInputFiles('#v-add [data-z=file]', images.map((buffer, i) => ({ name: 'IMG_' + p2(i) + '.jpg', mimeType: 'image/jpeg', buffer })));
    await page.locator(D).first().waitFor({ state: 'visible', timeout: 60000 });
    await attendre(page, () => !document.querySelector('#v-add [data-z=ocrstatus] .spin'), null, 'lecture finie');
  }
  const fiches = page => page.evaluate(() => Array.from(document.querySelectorAll('#v-add .card.detected')).map(c => ({
    mise: c.querySelector('input[name=stake]').value, livre: c.querySelector('select[name=bookmaker]').value, joue: c.querySelector('input[name=betDate]').value, match: c.querySelector('input[name=eventDate]').value,
    partiel: c.querySelectorAll('.det-t .badge').length, image: (i => i && [i.naturalWidth, i.naturalHeight])(c.querySelector('.det-h img')),
    lignes: Array.from(c.querySelectorAll('form .leg')).map(l => ['sport', 'event', 'type', 'side', 'ou', 'line', 'odds'].map(k => { const e = l.querySelector('[data-f=' + k + ']'); return e ? e.value : null; }).filter(x => x != null).join(' · '))
  })));

  scenario('ticket en papier : la photo d\'un combiné du tabac, de travers et à l\'ombre, remplit le pari ; rien ne quitte l\'appareil', async ({ page, ctx, monde }) => {
    const image = await recus.photo(ctx, [{ lignes: COMBI(), x: 210, y: 150, angle: -7 }], { ombre: .5 });
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await onglet(page, 'add');
    await page.click('#v-add .modes [data-mode=ocr]');
    await voir(page, 'Ticket du bureau de tabac ?', '#v-add');
    assert.deepEqual(await deborde(page, MOBILE ? 390 : 1280, MOBILE ? 844 : 900), []);
    await capture(page, '36d-photo-ou-capture', '#v-add [data-pane=ocr]');
    const envois = [];
    page.on('request', r => { if (r.method() !== 'GET') envois.push(r.method() + ' ' + r.url()); });
    await donner(page, [image]);
    const l = await fiches(page);
    assert.equal(l.length, 1, 'un ticket, un pari');
    assert.deepEqual([l[0].mise, l[0].livre, l[0].joue, l[0].match, l[0].partiel], ['5', 'ParionsSport', jour(0), jour(3), 0]);
    assert.deepEqual(l[0].lignes, ['Football · Paris Saint-Germain - Marseille · res · A · 1,72', 'Football · Lyon - Lens · total · over · 2,5 · 1,65', 'Basketball · Boston Celtics - Miami · winner · A · 1,48']);
    assert.ok(l[0].image[1] > l[0].image[0] * 1.3, 'la vignette montre le ticket redressé, pas la table : ' + l[0].image);
    assert.deepEqual(await deborde(page, MOBILE ? 390 : 1280, MOBILE ? 844 : 900), []);
    await capture(page, '36e-ticket-papier-lu', D);
    await page.click(D + ' button[type=submit]');
    await voir(page, 'Pari enregistré', '#v-add');
    const b = await page.evaluate(() => BK.Store.state.bets.map(x => [x.source, x.betType, x.stake, x.totalOdds, x.betDate, x.eventDate, x.selections.length, BK.Stats.key(x, 'source')]));
    assert.deepEqual(b, [['papier', 'combine', 5, 4.2, jour(0), jour(3), 3, 'Ticket papier']]);
    assert.deepEqual([envois, monde.data], [[], []], 'ni image, ni pari envoyé');
  });

  scenario('ticket en papier, le modèle de la FDJ : un long combiné de travers et un pari simple ; les logos des marges restent dehors, la colonne des cotes est entière', async ({ page, ctx }) => {
    const { TABLE, tableau } = recus, huit = TABLE.slice(0, 8);
    const long = await recus.photo(ctx, [{ lignes: tableau(huit, { mise: 2, boost: 10 }), marges: true, x: 180, y: 130, angle: -4 }], { h: 2150, ombre: .4 });
    const court = await recus.photo(ctx, [{ lignes: tableau([TABLE[9]], { mise: 50 }), marges: true, x: 170, y: 240, angle: 3 }], { h: 1100, fond: 'noir', ombre: .2 });
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await onglet(page, 'add');
    await donner(page, [long, court]);
    const l = (await fiches(page)).sort((a, b) => b.lignes.length - a.lignes.length);
    assert.deepEqual(l.map(x => [x.mise, x.livre, x.match.slice(5), x.partiel]), [['2', 'ParionsSport', '01-03', 0], ['50', 'ParionsSport', '01-03', 0]]);
    assert.deepEqual(l[0].lignes, ['Football · Atlético Madrid - Galatasaray · res · A · 1,42', 'Football · Saint-Étienne - Paris Saint-Germain · win_lead2 · B · 1,28', 'Football · Lille - Bodo/Glimt · total · over · 2,5 · 1,7',
      'Football · Strasbourg - Rapid Vienne · dc · 2,15', 'Football · Real Madrid - Betis Séville · p_goalsub · 1,55', 'Tennis · Humbert U. - Rune H. · winner · B · 1,83', 'Basketball · Boston Celtics - Miami · winner · A · 1,36', 'Rugby · Stade Français - Racing 92 · res · X · 17,5']);
    assert.deepEqual(l[1].lignes, ['Football · Saint-Étienne - Red Star · score · 8,5']);
    assert.deepEqual(await deborde(page, MOBILE ? 390 : 1280, MOBILE ? 844 : 900), []);
    await capture(page, '36m-recu-fdj', D);
  });

  scenario('ticket en papier, l\'appli de la FDJ : la capture du panier donne le pari ; la liste des matchs et les QR codes disent quoi donner à la place', async ({ page, ctx }) => {
    const t = await ctx.newPage(), images = [];
    await t.setViewportSize({ width: 390, height: 700 });
    for (const nom of ['panier', 'liste', 'qr']) { await t.setContent(recus.ecran(nom)); images.push(await t.screenshot()); }
    await t.close();
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await onglet(page, 'add');
    await donner(page, images);
    const l = await fiches(page);
    assert.deepEqual(l.map(x => [x.mise, x.livre, x.match.slice(5), x.partiel]), [['2', 'ParionsSport', '01-02', 0], ['', 'ParionsSport', '', 1], ['2', 'ParionsSport', '01-02', 1]]);
    assert.deepEqual(l[0].lignes, ['Football · Metz - Red Star · res · A · 1,75', 'Football · Lyon - Lens · total · over · 2,5 · 1,66']);
    assert.ok(l.slice(1).every(x => x.lignes.length === 1 && !/[A-Z][a-z]+ - [A-Z]|\d/.test(x.lignes[0].replace('Football', ''))), 'aucun match ni aucune cote inventés : ' + JSON.stringify(l.slice(1)));
    const dit = nu(await page.evaluate(() => Array.from(document.querySelectorAll('#v-add .card.detected')).map(c => c.textContent).join(' ')));
    assert.match(dit, /C'est la liste des matchs, pas un pari joué/);
    assert.match(dit, /Cet écran ne dit pas quels matchs tu as joués/);
    await capture(page, '36n-appli-fdj', '#v-add [data-pane=ocr]');
  });

  scenario('ticket de l\'appli de la FDJ, « Mes QR codes » : un pari sur toute une journée de Ligue 2, sous la barre du téléphone et le bandeau de prévention ; un seul pari, le bon, réglé tout seul', async ({ page, ctx, monde }) => {
    const { carte, ecranQR } = recus, jj = n => jour(n).split('-').reverse().slice(0, 2).join('/'), t = await ctx.newPage(), images = [];
    const journee = (n, quand, choix, cote) => ['Multibuts Ligue 2', ['+/- But(s) ' + n + ' matchs de Ligue 2', '(' + quand + ') (Journée) : ' + choix], cote];
    await t.setViewportSize({ width: 390, height: 640 });
    for (const c of [carte('SIMPLE', [journee(4, jj(-1), 'Plus 10,5', '2,15')], '20,00', '43,00'), carte('SIMPLE', [journee(3, jj(1), 'Moins 9,5', '1,70')], '10,00', '17,00')]) { await t.setContent(ecranQR([c])); images.push(await t.screenshot()); }
    await t.close();
    // Hier, 3 + 5 + 0 + 4 = 12 buts en Ligue 2 ; le match de Ligue 1 du même soir ne compte pas. Demain, trois matchs.
    const le2 = (id, comp, a, b, h, score) => sim.rencontre('football', id, comp, a, b, h, score ? { st: 'f', score, fiche: { joueurs: [], buts: [] } } : {});
    monde.programme = () => [];
    monde.monde = () => [le2(1, 'Ligue 2', 'Amiens', 'Bastia', -24, [1, 2]), le2(2, 'Ligue 2', 'Caen', 'Laval', -24, [2, 3]), le2(3, 'Ligue 2', 'Annecy', 'Troyes', -24, [0, 0]), le2(4, 'Ligue 2', 'Reims', 'Pau', -24, [3, 1]), le2(5, 'Ligue 1', 'Lyon', 'Lens', -24, [4, 2]),
      le2(6, 'Ligue 2', 'Le Mans', 'Nancy', 24), le2(7, 'Ligue 2', 'Guingamp', 'Boulogne', 24), le2(8, 'Ligue 2', 'Dijon', 'Rodez', 24)];
    const c = await abonneProgramme(page, monde, 'appli@exemple.fr');
    await donner(page, images.slice(0, 1));
    const l = await fiches(page);
    assert.deepEqual(l.map(x => [x.mise, x.livre, x.match, x.partiel, x.lignes]), [['20', 'ParionsSport', jour(-1), 0, ['Football · 4 matchs de Ligue 2 · multi_total · over · 10,5 · 2,15']]]);
    const dit = nu(await texte(page, D));
    assert.match(dit, /Se règle tout seul quand les 4 matchs sont finis/);
    assert.doesNotMatch(dit, /PARIEUR|JOUEURS-INFO|Orange|Relier/);
    assert.deepEqual(await deborde(page, MOBILE ? 390 : 1280, MOBILE ? 844 : 900), []);
    await capture(page, '36o-appli-fdj-journee', D);
    await page.click(D + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 1 && BK.Store.state.bets[0].status === 'won', null, 'additionné et réglé tout seul');
    await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoyé au compte');
    const [p] = Array.from(c.paris.values());
    assert.deepEqual([p.autoSettled, p.stake, p.totalOdds, p.bookmaker, p.competition, p.selections[0].settle.score], [true, 20, 2.15, 'ParionsSport', 'Ligue 2', '12 buts en 4 matchs']);
    // La journée de demain attend, et dit quand elle se règlera.
    await donner(page, images.slice(1));
    await page.click(D + ' button[type=submit]');
    await voir(page, 'il se règlera tout seul après le dernier match', '#bk-toasts');
    await onglet(page, 'hist');
    await voir(page, 'réglé automatiquement quand les 3 matchs sont finis', '#v-hist');
    assert.deepEqual(await deborde(page, MOBILE ? 390 : 1280, MOBILE ? 844 : 900), []);
    await capture(page, '36p-journee-en-cours', '#v-hist');
  });

  scenario('ticket en papier : deux tickets sur la même photo, l\'un tête en bas, et une capture d\'écran, donnés ensemble : trois paris, enregistrés d\'un geste', async ({ page, ctx }) => {
    const deux = await recus.photo(ctx, [{ lignes: COMBI(), x: 90, y: 120, angle: 4 }, { lignes: SIMPLE(), x: 880, y: 300, angle: 176 }], { w: 1620, h: 1500, fond: 'noir', ombre: .3 });
    const t = await ctx.newPage();
    await t.setViewportSize({ width: 520, height: 420 });
    await t.setContent('<body style="margin:0;background:#fff;font:26px Arial;color:#111;padding:26px;line-height:1.6"><b style="font-size:32px">Betclic</b><br>Pari simple<br>Lille - Rennes<br>Résultat du match<br>Lille 1,85<br>Mise 12,00 €<br>Gains potentiels 22,20 €</body>');
    const ecran = await t.screenshot();
    await t.close();
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await onglet(page, 'add');
    await donner(page, [deux, ecran]);
    const l = await fiches(page);
    assert.deepEqual(l.map(x => [x.mise, x.livre, x.lignes.length, x.partiel]).sort(), [['10', 'ParionsSport', 1, 0], ['12', 'Betclic', 1, 0], ['5', 'ParionsSport', 3, 0]]);
    assert.ok(l.some(x => x.lignes[0] === 'Football · Real Madrid - Getafe · res · A · 1,35'), 'lu tête en bas');
    assert.match(await texte(page, '#v-add [data-z=ocrtous]'), /3 paris lus Tous complets/);
    await page.click('#v-add [data-act=ocr-tous]');
    await voir(page, '✓ 3 paris enregistrés', '#v-add [data-z=ocrtous]');
    assert.deepEqual(await page.evaluate(() => BK.Store.state.bets.map(x => [x.bookmaker, x.source, x.stake]).sort()), [['Betclic', 'ocr', 12], ['ParionsSport', 'papier', 10], ['ParionsSport', 'papier', 5]]);
  });

  scenario('ticket en papier : le sport n\'est pas écrit, et ces deux villes jouent au foot comme au rugby ; l\'outil en propose un et demande de vérifier', async ({ page, ctx }) => {
    const sansSport = (a, b) => ['# PARIONS SPORT', 'point de vente', '-', le(0) + ' 08:12 | 064512', '# SIMPLE', 'N°402', a + '-' + b, '1/N/2 : 1 | 1,75', '-', 'Gain potentiel maximum | 17,50 €', 'Montant total | 10,00 €', '=', '1234 5678 9012 3456'];
    const photo = (lignes, angle) => recus.photo(ctx, [{ lignes, x: 210, y: 150, angle }], {});
    const un = await photo(sansSport('Toulouse', 'Montpellier'), 3), autre = await photo(sansSport('Lyon', 'Toulouse'), 2), simple = await photo(SIMPLE(), -3);
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await onglet(page, 'add');
    await donner(page, [un]);
    await voir(page, 'Le sport n\'est pas écrit sur ton ticket : est-ce le bon\u00a0?', D);
    assert.deepEqual((await fiches(page))[0].lignes, ['Football · Toulouse - Montpellier · res · A · 1,75']);
    assert.deepEqual(await deborde(page, MOBILE ? 390 : 1280, MOBILE ? 844 : 900), []);
    await capture(page, '36k-sport-pas-ecrit', D);
    // Le bon sport se choisit sur la fiche : le pari garde ses équipes, son choix et sa cote.
    await page.selectOption(D + ' [data-f=sport]', 'Rugby');
    await attendre(page, () => { const f = document.querySelector('#v-add .card.detected .leg'); return f.querySelector('[data-f=type]').value === 'res' && f.querySelector('[data-f=side]').value === 'A'; }, null, 'le choix suit le sport');
    await page.click(D + ' button[type=submit]');
    await voir(page, 'Pari enregistré', '#v-add');
    const paris = () => page.evaluate(() => BK.Store.state.bets.map(b => b.selections.map(s => [s.sport || b.sport, s.event, s.mk && s.mk.type, s.mk && s.mk.side, s.odds, Object.keys(s).filter(k => k[0] === '_').length])[0]));
    assert.deepEqual(await paris(), [['Rugby', 'Toulouse - Montpellier', 'res', 'A', 1.75, 0]]);
    // Plusieurs tickets : celui-là dit « Sport à vérifier », l'autre s'enregistre d'un geste ; et l'abonné joue maintenant au rugby.
    await donner(page, [autre, simple]);
    await voir(page, 'Sport à vérifier', '#v-add');
    assert.deepEqual((await fiches(page)).map(x => x.lignes[0]).sort(), ['Football · Real Madrid - Getafe · res · A · 1,35', 'Rugby · Lyon - Toulouse · res · A · 1,75']);
    await capture(page, '36l-sport-a-verifier', '#v-add [data-z=ocrtous]');
    await page.click('#v-add [data-act=ocr-tous]');
    await voir(page, 'Pari enregistré', '#v-add');
    assert.deepEqual((await paris()).map(x => x[1]).sort(), ['Real Madrid - Getafe', 'Toulouse - Montpellier'], 'le ticket à vérifier attend un regard');
  });

  scenario('ticket en papier : une photo où rien ne se comprend donne une fiche vide et un conseil, une grille Loto Foot le dit, un pari pas lu est signalé', async ({ page, ctx }) => {
    const courses = ['# SUPERETTE DU COIN', '12 rue des Lilas', '-', 'Pain complet | 2,10', 'Lait demi-écrémé | 1,15', 'Pommes golden | 3,40', 'Café moulu | 4,95', '-', 'TOTAL | 11,60', 'CB | 11,60', 'Merci de votre visite'];
    const grille = ['# LOTO FOOT 7', 'point de vente', '-', le(0) + ' 08:12 | 064512', '1 Lyon-Lens | 1', '2 Nice-Monaco | N', '3 Lille-Rennes | 2', '4 Metz-Angers | 1', '-', 'Montant total | 8,00 €', '='];
    const manque = COMBI().filter(l => !/204|Boston|Face/.test(l));
    const images = [];
    for (const lignes of [courses, grille, manque]) images.push(await recus.photo(ctx, [{ lignes, x: 220, y: 160, angle: 5 }], { ombre: .25 }));
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await onglet(page, 'add');
    await donner(page, images.slice(0, 1));
    assert.match(nu(await texte(page, '#v-add [data-z=ocrstatus]')), /Cette photo est trop difficile à lire\. Pose le ticket à plat sur une table unie/);
    const [vide] = await fiches(page);
    assert.deepEqual([vide.mise, vide.partiel, vide.lignes.length], ['', 1, 1], 'aucun prix du supermarché dans le pari');
    assert.doesNotMatch(vide.lignes[0], /\d,\d|Pain|Lait/);
    await capture(page, '36f-photo-illisible', '#v-add [data-pane=ocr]');
    // Le format des iPhone, que tous les navigateurs n'ouvrent pas : dit clairement, avec quoi faire.
    await page.setInputFiles('#v-add [data-z=file]', [{ name: 'IMG_0412.HEIC', mimeType: 'image/heic', buffer: Buffer.from('....ftypheic....') }]);
    await voir(page, 'au format HEIC, que ce navigateur n\'ouvre pas', '#v-add [data-z=ocrstatus]');
    await donner(page, images.slice(1));
    await attendre(page, () => document.querySelectorAll('#v-add .card.detected').length === 2, null, 'deux fiches');
    await page.locator(D).first().scrollIntoViewIfNeeded();
    const dit = nu(await page.evaluate(() => Array.from(document.querySelectorAll('#v-add .card.detected')).map(c => c.textContent).join(' ')));
    assert.match(dit, /Une grille Loto Foot n'a pas de cote/);
    assert.match(dit, /Il manque 1 match du combiné/);
  });

  scenario('ticket en papier, ou pas : la capture d\'une appli au fond en dégradé peut passer pour une photo ; ce qui y est compris reste, même à moitié lu', async ({ page, ctx }) => {
    const t = await ctx.newPage(), images = [];
    await t.setViewportSize({ width: 420, height: 300 });
    for (const corps of ['<b>8.00€ Simple</b><p>Jalen Green - Plus de 24.5<p>Points', '<b>Pari simple</b><p>Racing Sornay - Olympique Vaulx<p>Résultat du match<p>Racing Sornay 2,35<p>Mise 6,00 €']) {
      await t.setContent('<style>body{margin:0;min-height:300px;box-sizing:border-box;padding:22px;font:600 21px Arial;color:#fff;background:linear-gradient(118deg,#1d5a44,#22314f 45%,#5b2350 80%,#0f1a2b)}p{margin:14px 0}</style>' + corps);
      images.push(await t.screenshot());
    }
    await t.close();
    await ouvrir(page);
    await bankrollDeDepart(page, 200);
    await onglet(page, 'add');
    const doute = await page.evaluate(l => Promise.all(l.map(async u => { const i = new Image(); i.src = u; await i.decode(); return BK.Papier.photo(i); })), images.map(b => 'data:image/png;base64,' + b.toString('base64')));
    assert.deepEqual(doute, [true, true], 'l\'essai ne vaut que si ces captures passent pour des photos');
    await donner(page, images);
    const l = await fiches(page);
    assert.equal(l.length, 2);
    assert.equal(l[0].mise, '8');
    assert.match(l[0].lignes[0], /Jalen Green|24,5/);
    assert.equal(l[1].mise, '6');
    assert.match(l[1].lignes[0], /Racing Sornay - Olympique Vaulx.*2,35/);
    assert.doesNotMatch(nu(await texte(page, '#v-add [data-z=ocrstatus]')), /difficile à lire/);
  });

  scenario('ticket en papier, abonné : acheté il y a trois jours, pris en photo aujourd\'hui ; ses matchs sont retrouvés et le pari se règle tout seul', async ({ page, ctx, monde }) => {
    const fini = (id, comp, a, b, h, score) => sim.rencontre('football', id, comp, a, b, h, { st: 'f', score, fiche: { joueurs: [], buts: [] } });
    monde.programme = () => [];
    monde.monde = () => [fini(1, 'Ligue 1', 'Lyon', 'Lens', -50, [2, 1]), fini(2, 'Ligue 1', 'Paris Saint Germain', 'Marseille', -26, [3, 0]), fini(3, 'Ligue 1', 'Lyon', 'Lens', -140, [0, 1])];
    const lignes = ['# PARIONS SPORT', 'point de vente', '-', le(-3) + ' 10:12 | 064512', '# COMBINÉ 2 PARIS', 'N°128 Football | 1,72', 'Paris SG-Marseille', '1/N/2 : 1', 'N°131 Football | 1,65', 'Lyon-Lens', 'Plus/Moins 2,5 buts : Plus', '-', 'Cote totale | 2,84', 'Gain potentiel maximum | 28,40 €', 'Montant total | 10,00 €', '=', '9876 5432 1098 7654 32'];
    const image = await recus.photo(ctx, [{ lignes, x: 230, y: 170, angle: 9 }], { ombre: .4 });
    const c = await abonneProgramme(page, monde, 'tabac@exemple.fr');
    await donner(page, [image]);
    const [l] = await fiches(page);
    assert.deepEqual([l.mise, l.joue, l.partiel, l.lignes.length], ['10', jour(-3), 0, 2]);
    await page.click(D + ' button[type=submit]');
    await attendre(page, () => BK.Store.state.bets.length === 1 && BK.Store.state.bets[0].status === 'won', null, 'retrouvé et réglé tout seul');
    await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoyé au compte');
    const p = Array.from(c.paris.values())[0];
    assert.deepEqual([p.source, p.status, p.autoSettled, p.stake, p.totalOdds, p.betDate, p.selections.map(s => s.ev.id)], ['papier', 'won', true, 10, 2.84, jour(-3), ['as:football:2', 'as:football:1']]);
  });
};
