/* ══════════════════════════════════════════════════════════════════════════
   Essais du ticket en papier du bureau de tabac : le reçu compris (js/recu.js),
   jamais confondu avec l'écran d'une appli, puis son match retrouvé entre le
   jour de l'achat et celui du dernier match (js/liens.js) et le pari réglé.
   La photo elle-même (js/papier.js) : tests/navigateur-recus.js.
   Chargé par tests/unitaires-resultats.js, qui prête son site.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const sim = require('./simulation');
const { TEXTES, PARIS, FACONS, TABLE, tableau, lu, dire, BARRES, BANDEAUX, enLignes, carte, qr } = require('./recus');

module.exports = function ({ essai, eq, site, siteMonde, TOUT }) {
  const AUJ = '2026-12-31', lire = (BK, t, o) => BK.Ocr.parseAll(t, Object.assign({ today: AUJ }, o));

  essai('ticket du tabac : ' + TEXTES.length + ' reçus, bien ou mal lus, donnent chacun leur pari', () => {
    const { BK } = site();
    for (const [nom, texte, voulu] of TEXTES) for (const papier of [false, true]) {
      const l = lire(BK, texte, { papier });
      eq([l.length, l[0]._engine, l[0].bookmaker], [1, 'recu', 'ParionsSport'], nom);
      // « texte » : un marché que le site ne règle pas seul garde les mots du reçu.
      const lu = dire(BK, l[0]);
      assert.equal(/\|texte\|/.test(voulu) ? lu.replace(/texte « .*? »/, 'texte') : lu, voulu, nom);
    }
  });

  essai('ticket du tabac : le même pari écrit de ' + Object.keys(FACONS).length + ' façons se lit pareil, seul ou en combiné', () => {
    const { BK } = site(), n = v => parseFloat(v.replace(',', '.')), eur = v => v.toFixed(2).replace('.', ',') + ' €';
    const paquets = PARIS.map(p => [p]).concat([PARIS.slice(0, 3), PARIS.slice(2, 5), PARIS.slice(5)]);
    for (const [nom, facon] of Object.entries(FACONS)) for (const l of paquets) for (const mot of [6, 7]) {
      const cote = Math.floor(l.reduce((a, p) => a * n(p[8]), 1) * 100 + 1e-6) / 100;
      const texte = ['PARIONS SPORT', 'point de vente', '28/12/2026 11:04', l.length > 1 ? 'COMBINE' : 'SIMPLE'].concat(...l.map((p, i) => facon(p, p[mot], i)))
        .concat(l.length > 1 ? ['Cote totale ' + String(cote).replace('.', ',')] : [], ['Mise 5,00 €', 'Gain potentiel maximum ' + eur(Math.round(cote * 50) / 10), 'Montant total 5,00 €']).join('\n');
      const d = lire(BK, texte, { papier: true })[0];
      eq([dire(BK, d).split(' // ')[0].replace(/\.(?= -|\|)/g, '').split(' + '), d.stake, d.totalOdds, d.betDate], [l.map(p => p[9]), 5, cote, '2026-12-28'], nom + ' :\n' + texte);
    }
  });

  essai('ticket du tabac : « J.Sinner », collé à son initiale, est le même dans l\'affiche et dans le choix, quelle que soit la présentation', () => {
    const { BK } = site(), clair = t => t.replace(/\. ?/, '. ').toLowerCase();
    for (const [a, b] of [['J.Sinner', 'B.Shelton'], ['J.Sinner', 'X.Inconnu'], ['X.Inconnu', 'J.Sinner']]) for (const [nom, facon] of Object.entries(FACONS)) for (const [k, cote] of [[a, 'A'], [b, 'B'], ['1', 'A'], ['2', 'B']]) {
      const t = ['PARIONS SPORT', 'point de vente', '28/12/2026 11:04', 'SIMPLE'].concat(facon([315, 'TENNIS', 'ATP Doha', a, b, 'Face à Face', '1', a, '1,85'], k, 0), ['Mise 5,00 €', 'Gain potentiel 9,25 €', 'Montant total 5,00 €']).join('\n');
      const s = lire(BK, t, { papier: true })[0].selections[0], [A, B] = BK.Sports.sides(s.event);
      eq([clair(A), clair(B), (BK.Markets.parseAny(s.market, s.pick, A, B, 'Tennis') || {}).side, s.odds], [clair(a), clair(b), cote, 1.85], nom + ' :\n' + t);
    }
  });

  /* ── Le modèle de la FDJ ──────────────────────────────────────────────── */
  const un = (BK, t, o) => { const l = lire(BK, t, Object.assign({ papier: true, today: '2027-01-01' }, o)); eq(l.length, 1, t); return l[0]; };
  const paris = (BK, d) => dire(BK, d).split(' // ')[0].split(' + ');

  essai('ticket du tabac, le modèle de la FDJ : chaque pari du tableau est compris, où que sa phrase soit coupée', () => {
    const { BK } = site(), produit = l => l.reduce((a, p) => a * parseFloat(p[6].replace(',', '.')), 1);
    for (const large of [33, 34, 35, 36, 37, 38, 40]) for (const l of TABLE.map(p => [p]).concat([TABLE.slice(0, 4), TABLE.slice(4, 8), TABLE.slice(8), TABLE.slice(0, 8)])) {
      const boost = l.length > 3 ? 2 : 0, t = lu(tableau(l, { mise: 5, boost, large })), d = un(BK, t), cote = +produit(l).toFixed(2);
      eq(paris(BK, d), l.map(p => p[8]), large + ' lettres par ligne :\n' + t);
      eq([d.stake, d.baseOdds || d.totalOdds, !!d.isBoost, d.betType, d.eventDate, d.status, d._manque, d._ecart], [5, cote, boost > 0, l.length > 1 ? 'combine' : 'simple', '2027-01-03', 'pending', 0, false], t);
    }
  });

  essai('ticket du tabac, le modèle de la FDJ : un papier froissé, des logos dans les marges, des lettres mal lues n\'en font pas un autre pari', () => {
    const { BK } = site(), t = lu(tableau(TABLE.slice(0, 8), { mise: 2, boost: 10 }));
    const abime = (...l) => l.reduce((x, [a, b]) => { assert.ok(x.includes(a), 'l\'essai cherche « ' + a + ' »'); return x.replace(a, b); }, t);
    for (const x of [
      abime(['- Atl.\n', '- Atl\n'], [' Atl. Madrid 1,42', ' Ati. Madrid 2 1,42'], ['Lille-Bodo', 'Li lle-Bodo'], ['Kylian', 'kylian'], ['Humbert\nU.-', 'Humbert\ny.-']),
      abime(['15204', 'A 15204'], ['@ Football - L1', 'fr @ Football - L1'], ['1,28', '1,28 15'], [' Atl. Madrid 1,42', ' At .P Madrid 1,42'], ['Plus 2,5', 'Plus2,5'], ['son remplaçant', 'remplaçant']),
      abime(['Football - Europa League', 'Fooiball - Europa League'], ['Nul ou', '- Nulou'], ['1742', '4 1742'], ['Paris SG 1,28\n', 'Paris SG 1,28\n= ——iiisisssss\n'], ['Mise jouée 2 €', 'Misc j0uée 2 €'])
    ]) {
      const d = un(BK, x);
      eq([paris(BK, d), d.stake, d._manque, d._ecart], [TABLE.slice(0, 8).map(p => p[8]), 2, 0, false], x);
    }
    // Une ligne de cote pas lue : le match reste, sa cote se déduit des autres ; un pari entier pas lu est compté, et rien ne se déduit.
    const sans = un(BK, lu(tableau(TABLE.slice(0, 3), {})).replace(/Paris SG 1,28/, 'Paris SG'));
    eq([sans.selections.map(s => s.odds), sans._manque], [[1.42, 1.28, 1.7], 0]);
    const moins = un(BK, lu(tableau(TABLE.slice(0, 3), {})).replace(/@ Football - Europa League[^]*?1,70\n/, '').replace('Paris SG 1,28', 'Paris SG'));
    eq([moins.selections.map(s => s.odds), moins._manque], [[1.42, null], 1], 'la cote qui manque n\'est pas celle de deux matchs');
  });

  essai('ticket du tabac, le modèle de la FDJ : « J.Sinner-F.Auger-Aliassime », l\'initiale collée au nom, le nom composé, le joueur inconnu', () => {
    const { BK } = site(), nu = t => t.replace(/[^A-Za-zÀ-ÿ]/g, '');
    for (const J of [['J.Sinner', 'F.Auger-Aliassime', 'T.Martin Etcheverry', 'P.-H.Herbert', 'X.Inconnu', 'K.Nom-Compose'], ['Sinner J.', 'Auger-Aliassime F.', 'Martin Etcheverry T.', 'Herbert P.H.', 'Inconnu X.'], ['Sinner', 'Auger-Aliassime', 'Martin Etcheverry', 'Herbert']])
      for (const a of J) for (const b of J) if (a !== b) for (const [k, cote] of [[a, 'A'], [b, 'B']]) for (const large of [34, 37]) {
        const t = lu(tableau([['Tennis', 'Open d\'Australie', a, b, 'Face à Face', k, '1,83', 15204, '']], { mise: 5, large })), s = un(BK, t).selections[0], [A, B] = BK.Sports.sides(s.event);
        eq([nu(A), nu(B), (BK.Markets.parseAny(s.market, s.pick, A, B, 'Tennis') || {}).side], [nu(a), nu(b), cote], t);
      }
    // Le buteur d'un match de foot garde son initiale, lisible.
    const but = un(BK, lu(tableau([['Football', 'LaLiga', 'Real Madrid', 'Betis Séville', 'Buteur (Temps Réglementaire)', 'K.Mbappe', '1,60', 20231, '']], {})));
    eq([but.selections[0].market, but.selections[0].pick, but.competition], ['Buteur', 'K. Mbappe', 'Liga']);
    // Le point de l'initiale, trop petit, n'a pas été lu : rendu à un joueur connu, jamais à un autre nom.
    const nomme = (marche, nom) => { const s = un(BK, lu(tableau([['Football', 'ChampionsLeague', 'Paris SG', 'FC Barcelone', marche, nom, '5,10', 16518, '']], {}))).selections[0]; return BK.Markets.parseAny(s.market, s.pick, 'Paris SG', 'FC Barcelone', 'Football').player; };
    eq(['LYamal et D.Doue', 'LYamal et DDoue'].map(n => nomme('Combiné Buteur (Temps Réglementaire)', n)), ['L. Yamal & D. Doue', 'L. Yamal & D. Doue']);
    eq(['KMbappe', 'KDe Bruyne', 'MBappe', 'NDiaye', 'McTominay'].map(n => nomme('Buteur (Temps Réglementaire)', n)), ['K. Mbappe', 'K. De Bruyne', 'MBappe', 'NDiaye', 'McTominay']);
  });

  essai('ticket du tabac, le modèle de la FDJ : la mise mal lue se retrouve par la cote et le gain, sinon elle reste comme elle est écrite', () => {
    const { BK } = site(), t = lu(tableau([TABLE[5]], { mise: 50 })), deux = lu(tableau(TABLE.slice(8, 12), { mise: 20 }));
    for (const [texte, voulu] of [[t, 50], [t.replace('50 €', '5o €'), 50], [t.replace('50 €', '5 €'), 50], [t.replace('50 €', '500 €'), 50], [deux.replace('20 €', '1 a 20 €'), 20], [deux.replace('20 €', '26 €'), 20], [deux.replace(/Gain.*\n/, ''), 20], [deux.replace(/Gain.*\n/, '').replace('20 €', '26 €'), 26]])
      eq(un(BK, texte).stake, voulu, texte);
  });

  essai('ticket du tabac, le modèle de la FDJ : plusieurs paris simples, un multiple, un reçu déjà gagné ou perdu, des cotes qui ne tombent pas juste', () => {
    const { BK } = site(), lignes = l => lu(tableau(l, {})).split('\n').slice(0, -5).join('\n') + '\n', trois = [TABLE[0], TABLE[5], TABLE[7]];
    // Trois paris simples : trois paris, chacun sa mise. Le gain dit que la somme écrite vaut pour un seul.
    const s = lire(BK, lignes(trois).replace(/Jeu .*/, 'Jeu Simple à 3 paris') + 'Mise jouée par pari 5 €\nMise totale 15 €\nGain potentiel Max 103,70 €\nDate premier événement : 02/01/2027\nDate dernier événement : 03/01/2027', { papier: true, today: '2027-01-01' });
    eq(s.map(d => [d.betType, d.stake, d.totalOdds, d.sport, d.selections.length]), [['simple', 5, 1.42, 'Football', 1], ['simple', 5, 1.83, 'Tennis', 1], ['simple', 5, 17.5, 'Rugby', 1]]);
    const s2 = lire(BK, lignes(trois).replace(/Jeu .*/, 'Jeu Simple à 3 paris').replace(' 17,50', '') + 'Mise jouée par pari 5 €\nMise totale 15 €\nGain potentiel Max 103,70 €', { papier: true, today: '2027-01-01' });
    eq(s2.map(d => [d.stake, d.totalOdds]), [[5, 1.42], [5, 1.83], [5, null]], 'une cote pas lue ne se devine pas avec celles des autres paris');
    // « Multiple 2/3 » : un seul pari, réglé à la main ; sa cote est le gain sur la mise entière.
    const m = un(BK, lignes(trois).replace(/Jeu .*/, 'Jeu Multiple 2/3') + 'Nombre de combinaisons 3\nMise par combinaison 5 €\nMontant total 15 €\nGain potentiel Max 297,00 €');
    eq([m.betType, m.stake, m.totalOdds, paris(BK, m)], ['systeme', 15, 19.8, trois.map(p => p[8])]);
    // L'appli de la FDJ relit un reçu : elle écrit son verdict au-dessus.
    const fini = (mot, l) => un(BK, mot + '\nPARIONS SPORT POINT DE VENTE\n' + lu(tableau(l, { mise: 10 })) + '\nMONTANT TOTAL 10 €');
    eq([fini('GAGNÉ\nBIEN JOUÉ !', trois).status, fini('PERDU', [TABLE[0]]).status, fini('', [TABLE[0]]).status], ['won', 'lost', 'pending']);
    // « 1,42 » lu « 1,12 » : la cote totale imprimée le dit, l'outil demande de vérifier au lieu de choisir.
    const e = un(BK, lu(tableau(trois, {})).replace('1,42', '1,12'));
    eq([e._ecart, e.totalOdds, e.selections[0].odds, e._manque], [true, 45.48, 1.12, 0]);
  });

  essai('ticket du tabac, l\'appli de la FDJ : le panier donne le pari, la liste des matchs et les QR codes n\'en inventent aucun', () => {
    const { BK } = site(), voir = t => lire(BK, t, { today: '2027-01-01' });
    const [p] = voir('Mon Panier (2)\nSimple Combiné Multiple\nMetz-Red Star\nN°524 1/N/2 Metz 1,75\nLyon-Lens\nN°530 Plus/Moins 2,5 Plus 1,66\nÀ valider avant le : 02/01 à 18h40\nMise : Cote totale : 2,90\n2 €\nGain potentiel maximum : 5,80 €');
    eq(dire(BK, p), 'Metz - Red Star|res A|1.75 + Lyon - Lens|total over 2.5|1.66 // 2 @2.9 combine 2027-01-02');
    const l = voir('Tous les paris du jour\nMetz-Red Star Afficher\nLigue 2 BKT\nN°524 1/N/2 | Fin de valid. 02/01 20h00\n1 1,75 N 3,40 2 4,20\nLyon-Lens Afficher\nL1 McDonald\'s\nN°528 1/N/2 | Fin de valid. 02/01 21h00\n1 2,05 N 3,30 2 3,50');
    eq(l.map(d => [d.bookmaker, d._offre, d._empty, d.selections.length, d.stake, d.totalOdds]), [['ParionsSport', true, true, 0, null, null]]);
    const q = voir('Mes QR codes\nPARIS COMBINÉS\nMise totale : 2,00 €\nCote totale : 2,90\nÀ valider avant le : 02/01 à 18h40');
    eq(q.map(d => [d._muet, d.betType, d.stake, d.totalOdds, d.selections.length]), [[true, 'combine', 2, 2.9, 0]]);
  });

  // Un pari sur toute une journée, comme cet écran l'écrit : [titre, lignes après le numéro, cote].
  const multi = (n, c, quand, choix, cote) => ['Multibuts ' + c, ['+/- But(s) ' + n + ' matchs de ' + c, '(' + quand + ') (Journée) : ' + choix], cote];
  const SEUL = [carte('SIMPLE', [multi(6, 'Ligue 2', '9/01', 'Plus 17,5', '2,15')], '20,00', '43,00')], VOULU = '6 matchs de Ligue 2|multi_total 6 over 17.5|2.15 // 20 @2.15 simple Ligue 2 2027-01-09';
  const ecrit = (BK, t) => lire(BK, t, { today: '2027-01-08' }).map(d => dire(BK, d));

  essai('appli de la FDJ, « Mes QR codes » : ni l\'opérateur, ni le bandeau de prévention, ni les onglets ne deviennent un pari, où que les lignes se coupent', () => {
    const { BK } = site();
    for (const barre of BARRES) for (const phrase of BANDEAUX) for (const large of [20, 41, 58, 90]) for (const logo of [false, true]) {
      const t = qr(SEUL, { barre, bandeau: enLignes(phrase, large), logo });
      eq(ecrit(BK, t), [VOULU], t);
    }
    eq(lire(BK, qr(SEUL), { today: '2027-01-08' }).map(d => [d.bookmaker, d.sport, d._manque || 0]), [['ParionsSport', 'Football', 0]]);
  });

  essai('appli de la FDJ, « Mes QR codes » : simple ou combiné, plusieurs tickets à l\'écran, cote à la ligne ou pas lue', () => {
    const { BK } = site(), o = { barre: BARRES[1], bandeau: enLignes(BANDEAUX[0], 58) }, un = (type, paris, x) => ecrit(BK, qr([carte(type, paris, '10,00', x.gain, x)], o));
    const LYON = ['Lyon-Lens', ['1/N/2 : Lyon'], '1,82'], METZ = ['Metz-Red Star', ['Equipe mène de 2 buts ou', 'gagne : Metz'], '1,75'], JOURNEE = multi(6, 'Ligue 2', '9/01', 'Plus 17,5', '2,15');
    eq(un('SIMPLE', [LYON], { gain: '18,20' }), ['Lyon - Lens|res A|1.82 // 10 @1.82 simple']);
    eq(un('COMBINÉ', [LYON, METZ], { gain: '31,80', cote: '3,18' }), ['Lyon - Lens|res A|1.82 + Metz - Red Star|win_lead2 A|1.75 // 10 @3.18 combine']);
    // Dans un combiné, chaque journée garde son jour : les autres matchs se jouent un autre soir.
    eq(un('COMBINÉ', [JOURNEE, LYON], { gain: '39,10', cote: '3,91' }), ['6 matchs de Ligue 2 (9/01)|multi_total 6 over 17.5|2.15 + Lyon - Lens|res A|1.82 // 10 @3.91 combine 2027-01-09']);
    eq(un('COMBINÉ', [LYON, JOURNEE], { gain: '39,10', cote: '3,91' }), ['Lyon - Lens|res A|1.82 + 6 matchs de Ligue 2 (9/01)|multi_total 6 over 17.5|2.15 // 10 @3.91 combine 2027-01-09']);
    eq(un('SIMPLE', [multi(9, 'Ligue 1', 'du 8/01 au 10/01', 'Moins 27,5', '1,65')], { gain: '16,50' }), ['9 matchs de Ligue 1 (du 8/01 au 10/01)|multi_total 9 under 27.5|1.65 // 10 @1.65 simple Ligue 1 2027-01-10']);
    // Deux tickets dans l'onglet : deux paris. Le troisième, coupé par le bas de l'écran, n'en invente pas.
    const deux = [carte('SIMPLE', [JOURNEE], '20,00', '43,00'), carte('SIMPLE', [LYON], '5,00', '9,10', { avant: '20h55' })];
    eq(ecrit(BK, qr(deux, o)), [VOULU, 'Lyon - Lens|res A|1.82 // 5 @1.82 simple']);
    eq(ecrit(BK, qr(SEUL, o) + '\nCOMBINÉ\nÀ scanner avant 20h55'), [VOULU]);
    // La cote sur sa ligne, sans sa virgule, ou pas lue : le gain divisé par la mise la redonne.
    const t = qr(SEUL, o);
    for (const [a, b] of [[' 2,15', '\n2,15'], [' 2,15', ' 215'], [' 2,15', ''], ['N° 19329 ', ''], ['N° 19329 ', 'N° 19329\n'], ['Multibuts Ligue 2\n', ''], ['Multibuts Ligue 2', '@ Multibuts Ligue 2']]) eq(ecrit(BK, t.replace(a, b)), [VOULU], JSON.stringify([a, b]));
    // Ce que l'outil ne sait pas additionner garde les mots du ticket, et se règle à la main.
    eq(un('SIMPLE', [['Multibuts Ligue 2', ['+/- But(s) 6 matchs de Ligue 2', '(9/01) (1ère mi-temps) : Plus 7,5'], '1,90']], { gain: '19,00' }), ['6 matchs de Ligue 2|texte « +/- But(s) (1ère mi-temps) / Plus 7,5 »|1.9 // 10 @1.9 simple Ligue 2 2027-01-09']);
    eq(un('SIMPLE', [['Ligue 2', ['Nombre de matchs nuls 6 matchs de Ligue 2', '(9/01) (Journée) : Plus 1,5'], '1,75']], { gain: '17,50' }), ['6 matchs de Ligue 2|texte « Nombre de matchs nuls / Plus 1,5 »|1.75 // 10 @1.75 simple Ligue 2 2027-01-09']);
  });

  essai('appli de la FDJ, « Mes QR codes » : des lettres mal lues ne changent pas le pari', () => {
    const { BK } = site(), t = qr(SEUL, { barre: BARRES[1], bandeau: enLignes(BANDEAUX[0], 58) }), A = '+/- But(s) 6 matchs de Ligue 2', B = '(9/01) (Journée) : Plus 17,5 2,15';
    const faux = [[A, ['+/- BuUt(s) 6 matchs de Ligue 2', '+/- BUt(s) 6 Matchs de Ligue 2', '+/- 8ut(5) 6 matchs de Lique 2', '+/- But(s 6 matchs de ligue 2', '+1- But(s) 6 matchs de Ligue 2', 't/- But(s) 6 matchs de Ligue 2', '+/- But(s) 6 malchs de Ligue 2', '+/- But(s) 6 match de Ligue 2', '+/- But(s) G matchs de Ligue 2', '+/- But(s) 6matchs deLigue 2', '+/- But(s) 6 matchs de Liaue 2', '+/- But(s) 6 matchs de Ligue Z']],
      [B, ['(9/01) (Joumée) : Plus 17,5 2,15', '(9/01} (Journee) : PIus 17.5 2.15', '9/01) (Journée) : Plus 17,5 2,15', '(9101) (Journée) : Plus 17,5 2,15', '(9/01) (Journée) : Plus 175 2,15', '(9/01) (Journée) : Plus 17 5 2,15', '(9/01) (Journée) : Plus 17,5 2 15', '(9/01) (Journée) Plus 17,5 2,15']],
      ['N° 19329 ', ['n°19329 ', 'N* 19329 ', 'N°19 329 ', 'N 19329 ', 'N°l9329 ']], ['Multibuts Ligue 2', ['$) Multibuts Ligue 2', '4 Multibuts Ligue 2', 'Multi buts Ligue 2']]];
    for (const [bon, l] of faux) for (const x of l) { assert.ok(t.includes(bon), bon); eq(ecrit(BK, t.replace(bon, x)), [VOULU], x); }
  });

  essai('captures des autres applis : sous la barre du téléphone et un bandeau de prévention, elles se lisent comme sans', () => {
    const { BK } = site(), { TEXTES: T } = require('./tickets'), net = t => lire(BK, t).map(d => [d.bookmaker, d.sport, d.competition, d.betType, d.stake, d.totalOdds, d.eventDate, d.status, d.selections.map(s => [s.event, s.market, s.pick, s.odds])]);
    T.forEach(([nom, t], i) => {
      const seul = net(t);
      for (let k = 0; k < 4; k++) {
        const tete = BARRES[1 + (i + k) % 7].concat(k ? enLignes(BANDEAUX[(i + k) % 3], [24, 44, 60, 95][(i + k) % 4]) : [], k === 3 ? ['GOUVERNEMENT', 'Liberté', 'Égalité', 'Fraternité'] : []);
        eq(net(tete.join('\n') + '\n' + t), seul, nom + ', sous :\n' + tete.join('\n'));
      }
    });
  });

  essai('ticket du tabac : l\'écran d\'une appli n\'est jamais pris pour un reçu, et se lit comme avant', () => {
    const { BK } = site();
    require('./tickets').TEXTES.forEach(([nom, texte]) => {
      eq([BK.Recu.est(texte), lire(BK, texte)[0]._engine], [false, 'ocr'], nom);
    });
  });

  essai('ticket du tabac : code-barres, numéro du point de vente, date et heure ne deviennent ni une mise ni une cote', () => {
    const { BK } = site(), bas = '\n98765432109\n1234 5678 9012 3456 78\n064512 0045 2002';
    const d = lire(BK, 'PARIONS SPORT\npoint de vente 064512\n31/12/2026 18:02\nN° 315 FOOTBALL\nReal Madrid-Getafe\n1/N/2 : 1 1,35' + bas)[0];
    eq([d.stake, d.totalOdds, d.selections.length, d.selections[0].odds], [null, 1.35, 1, 1.35], 'la mise manque : elle est demandée, pas inventée');
    // « Montant total » est la mise ; le gain, lui, ne l'est jamais.
    const e = lire(BK, 'PARIONS SPORT\nN° 315 FOOTBALL\nReal Madrid-Getafe\n1/N/2 : 1 1,35\nGain potentiel maximum 27,00 €\nMontant total 20,00 €' + bas)[0];
    eq([e.stake, e.totalOdds], [20, 1.35]);
    // Un code-barres lu comme des mots, sous les sommes : ni un match, ni la cote du dernier pari.
    const f = lire(BK, 'PARIONS SPORT\nN° 315 FOOTBALL 1,72\nReal Madrid-Getafe\n1/N/2 : 1\nN° 316 FOOTBALL 1,65\nLyon-Lens\n1/N/2 : 1\nCote totale 2,84\nGain potentiel maximum 28,40 €\nMontant total 10,00 €\nBUCEU-BUUELEU/OUUELEENIOUEEEU ENT\nCETTE IT EI ET CRC INR CRC TEIEIEI' + bas)[0];
    eq([f.selections.map(s => [s.event, s.odds]), f.totalOdds, f.stake], [[['Real Madrid - Getafe', 1.72], ['Lyon - Lens', 1.65]], 2.84, 10]);
  });

  essai('ticket du tabac : le jour de l\'achat est celui du pari, jamais un jour à venir ; le dernier match donne le jour de l\'événement', () => {
    const { BK } = site(), jours = (t, auj) => { const d = lire(BK, 'PARIONS SPORT point de vente\n' + t, { today: auj || AUJ })[0]; return [d.betDate, d.eventDate]; };
    const pari = 'N° 315 FOOTBALL\nReal Madrid-Getafe\n1/N/2 : 1 1,35\nMontant total 5,00 €';
    eq(jours('28/12/2026 18:02\n' + pari), ['2026-12-28', null]);
    eq(jours('28/12/2026 18:02\n' + pari + '\nDu 30/12/2026 au 02/01/2027'), ['2026-12-28', '2027-01-02']);
    eq(jours('31/12/2026 18:02\n' + pari.replace('FOOTBALL', 'FOOTBALL 02/01 20h45'), '2027-01-01'), ['2026-12-31', '2027-01-02'], 'le lendemain, l\'année d\'après');
    eq(jours(pari), [null, null]);
  });

  essai('ticket du tabac : une grille Loto Foot est reconnue, sans inventer de paris ni de cotes', () => {
    const { BK } = site(), d = lire(BK, 'LOTO FOOT 7\nPOINT DE VENTE 064512\n31/12/2026 18:02\n1 Lyon-Lens 1\n2 Nice-Monaco N\n3 Lille-Rennes 2\nMontant total 8,00 €')[0];
    eq([d._loto, d._empty, d.selections.length, d.stake], [true, true, 0, 8]);
  });

  essai('ticket du tabac : gardé avec son origine, jusque dans l\'analyse ; noté quand il est pris en photo, joué le jour de l\'achat', () => {
    const { S, M, BK } = siteMonde([]), b = S.addBet({ source: 'papier', betDate: '2026-12-28', stake: 5, bookmaker: 'ParionsSport', totalOdds: 1.35, selections: [{ sport: 'Football', event: 'Real Madrid - Getafe', mk: { type: 'res', side: 'A' }, odds: 1.35 }] });
    const relu = S.normalizeBet(JSON.parse(JSON.stringify(b)));
    eq([relu.source, relu.betDate, BK.Stats.key(relu, 'source')], ['papier', '2026-12-28', 'Ticket papier']);
    assert.ok(Date.now() - Date.parse(b.createdAt) < 60e3, 'la preuve « noté avant le match » ne se recule pas');
    assert.ok(M.valid(b.selections[0].mk));
  });

  /* ── Son match ────────────────────────────────────────────────────────── */
  const { le, match, aLHeure } = sim.saison, FOOT = 'football', BUTS = (...l) => ({ joueurs: [], buts: l });
  const jour = t => new Date(le(t + ' 12:00')).toISOString().slice(0, 10);
  /** L'outil ouvert à cette heure-là, avec ce ticket pris en photo : ce que devient chaque ligne. */
  async function photo(saison, heure, pari, lignes, plus) {
    const x = siteMonde(() => aLHeure(saison, x.horloge.t), { heure: le(heure), plus: () => Object.assign({ heure: x.horloge.t }, TOUT) }), { S, L, R, P } = x;
    Object.assign(S.access, { detail: true, joueurs: true, sans: {} });
    const id = S.addBet(Object.assign({ source: 'papier', stake: 5, bookmaker: 'ParionsSport', totalOdds: 3 }, pari, { selections: lignes.map(([event, side, comp]) => ({ sport: 'Football', event, comp: comp || '', mk: { type: 'res', side }, odds: 1.5 })) })).id;
    if (plus) x.horloge.t = le(plus);
    await L.passer();
    await R.lire(R.besoins(S.state.bets)); await R.lireFiches(R.fiches(S.state.bets));
    S.applyPatches(P.refresh(S.state.bets).map(({ id: i, patch }) => ({ id: i, patch })));
    const b = S.state.bets.find(y => y.id === id);
    return [b.status].concat(b.selections.map(s => (s.ev ? s.ev.day.slice(8) + '/' + s.ev.day.slice(5, 7) : '-') + ' ' + s.result));
  }
  const saison = [
    match(1, '28/12 21:00', FOOT, 'Ligue 1', 'Paris Saint Germain', 'Marseille', BUTS(), { fin: [2, 1] }),
    match(2, '30/12 21:00', FOOT, 'Ligue 1', 'Lyon', 'Lens', BUTS(), { fin: [1, 0] }),
    match(3, '27/12 15:00', FOOT, 'Ligue 1', 'Lille', 'Rennes', BUTS(), { fin: [0, 3] }),
    match(4, '29/12 21:00', FOOT, 'Coupe de France', 'Lille', 'Rennes', BUTS(), { fin: [2, 0] }),
    match(5, '29/12 21:00', FOOT, 'Ligue 1', 'Nice', 'Monaco', BUTS(), { fin: [1, 1] }),
    match(6, '31/12 21:00', FOOT, 'Coupe de France', 'Monaco', 'Nice', BUTS(), { fin: [3, 0] }),
    match(7, '28/12 03:00', FOOT, 'Liga MX', 'Toluca', 'Pachuca', BUTS(), { fin: [0, 1] }),
    match(8, '30/12 03:00', FOOT, 'Liga MX', 'Toluca', 'Puebla', BUTS(), { fin: [4, 0] })
  ];

  essai('ticket du tabac : un combiné sur plusieurs jours retrouve chacun de ses matchs, entre l\'achat et le dernier match, puis se règle', async () => {
    const pari = { betType: 'combine', betDate: jour('28/12'), eventDate: jour('30/12') }, lignes = [['Paris Saint-Germain - Marseille', 'A'], ['Lille - Rennes', 'A'], ['Lyon - Lens', 'A']];
    eq(await photo(saison, '28/12 18:00', pari, lignes), ['pending', '28/12 pending', '29/12 pending', '- pending'], 'le soir de l\'achat : le serveur donne les matchs jusqu\'au lendemain');
    eq(await photo(saison, '28/12 18:00', pari, lignes, '31/12 10:00'), ['won', '28/12 won', '29/12 won', '30/12 won'], 'l\'outil rouvert deux jours après');
    eq(await photo(saison, '31/12 10:00', pari, lignes), ['won', '28/12 won', '29/12 won', '30/12 won'], 'pris en photo une fois tout joué');
  });

  essai('ticket du tabac, le modèle de la FDJ : pris en photo avant ou après ses matchs, chaque ligne retrouve le sien et se règle toute seule, les paris propres à la FDJ aussi', async () => {
    const but = (m, c, j) => ({ m, c, j, t: 'but', p: null }), la = (n, c, b) => ({ n, c, min: 90, tit: 1, b, p: 0, t: null, tc: null, k: 0 });
    const S = [
      match(21, '02/01 18:45', FOOT, 'Ligue 1', 'Lille', 'Brest', BUTS(), { fin: [2, 0] }),
      match(22, '02/01 21:00', FOOT, 'LaLiga', 'Real Madrid', 'Real Betis', { v: 1, complet: true, buts: [but(12, 'A', 'Kylian Mbappé'), but(70, 'A', 'Vinícius Júnior')], joueurs: [la('Kylian Mbappé', 'A', 1), la('Vinícius Júnior', 'A', 1), la('Isco', 'B', 0)] }, { fin: [2, 0] }),
      match(23, '03/01 17:00', FOOT, 'Bundesliga', 'VfB Stuttgart', 'Bayern Munich', { v: 1, complet: true, buts: [but(8, 'B', 'Harry Kane'), but(30, 'B', 'Michael Olise'), but(55, 'A', 'Deniz Undav'), but(88, 'B', 'Harry Kane')], joueurs: [] }, { fin: [1, 3] }),
      match(24, '04/01 20:45', FOOT, 'Serie A', 'AS Roma', 'Napoli', BUTS(), { fin: [1, 1] }),
      match(25, '03/01 21:00', FOOT, 'Serie A', 'Inter Milan', 'Lazio', { v: 1, complet: true, buts: [but(9, 'A', 'Lautaro Martínez'), but(31, 'A', 'Marcus Thuram'), but(60, 'B', 'Mattia Zaccagni'), but(90, 'B', 'Pedro')], joueurs: [la('Lautaro Martínez', 'A', 1), la('Marcus Thuram', 'A', 1), la('Nicolò Barella', 'A', 0), la('Mattia Zaccagni', 'B', 1), la('Pedro', 'B', 1)] }, { fin: [2, 2] })
    ];
    const L = [['Football', 'L1 McDonald\'s', 'Lille', 'Brest', '1/N/2 (Temps Réglementaire)', 'Lille', '1,72', 20117, ''], ['Football', 'LaLiga', 'Real Madrid', 'Betis Séville', 'Buteur (Temps Réglementaire)', 'K.Mbappe', '1,60', 20231, ''],
      ['Football', 'Bundesliga 1', 'Stuttgart', 'Bayern Munich', 'Plus/Moins (Temps Réglementaire)', 'Plus 2,5', '1,45', 20302, ''], ['Football', 'Serie A', 'AS Rome', 'Naples', 'Double chance', 'AS Rome ou Nul', '1,38', 20417, '']];
    const date = t => t.replace(/premier événement : \S+/, 'premier événement : 02/01/2027').replace(/dernier événement : \S+/, 'dernier événement : 04/01/2027');
    /** Ce texte lu à cette heure-là, gardé comme le fait l'écran « Ajouter », puis l'outil rouvert (plus). */
    const garder = async (texte, heure, plus) => {
      const x = siteMonde(() => aLHeure(S, x.horloge.t), { heure: le(heure), plus: () => Object.assign({ heure: x.horloge.t }, TOUT) }), { BK } = x, d = BK.Ocr.parseAll(texte, { papier: true, today: BK.U.today(x.horloge.t) })[0];
      Object.assign(x.S.access, { detail: true, joueurs: true, sans: {} });
      const id = x.S.addBet({ source: 'papier', bookmaker: d.bookmaker, stake: d.stake, totalOdds: d.totalOdds, betType: d.betType, betDate: d.betDate || undefined, eventDate: d.eventDate, selections: d.selections.map(s => { const [a, b] = BK.Sports.sides(s.event); return { sport: 'Football', event: s.event, market: s.market, pick: s.pick, odds: s.odds, mk: BK.Markets.parseAny(s.market, s.pick, a, b, 'Football') }; }) }).id;
      if (plus) x.horloge.t = le(plus);
      for (let i = 0; i < 2; i++) {
        await x.L.passer(); await x.R.lire(x.R.besoins(x.S.state.bets)); await x.R.lireFiches(x.R.fiches(x.S.state.bets));
        x.S.applyPatches(x.P.refresh(x.S.state.bets).map(({ id: k, patch }) => ({ id: k, patch })));
      }
      const b = x.S.state.bets.find(y => y.id === id);
      return [b.status, b.betDate.slice(5), b.selections.map(s => s.result).join(' ')];
    };
    const t = date(lu(tableau(L, { mise: 5, boost: 2 })));
    eq(await garder(t, '02/01 12:00'), ['pending', '01-02', 'pending pending pending pending']);
    eq(await garder(t, '02/01 12:00', '05/01 10:00'), ['won', '01-02', 'won won won won'], 'pris en photo avant, l\'outil rouvert après');
    eq(await garder(t, '05/01 10:00'), ['won', '01-02', 'won won won won'], 'pris en photo une fois tout joué : ses matchs sont entre le premier et le dernier imprimés');
    eq(await garder(t, '04/01 12:00', '05/01 10:00'), ['won', '01-02', 'won won won won'], 'pris en photo entre les deux');
    eq(await garder(t.replace('K.Mbappe', 'Vinicius Jr').replace('AS Rome ou Nul', 'AS Rome ou Naples'), '05/01 10:00'), ['lost', '01-02', 'won won won lost'], 'un match nul : la dernière ligne est perdue');
    // Ses paris à elle. L'Inter a mené 2-0, puis s'est fait rejoindre : « mène de 2 buts ou gagne » est gagné, la victoire sèche serait perdue.
    const INTER = ['Football', 'Serie A', 'Inter Milan', 'Lazio Rome'], pari = (m, nom, match) => (match || INTER).concat([m, nom, '1,90', 20511, '']);
    const fdj = l => date(lu(tableau(l, { mise: 5 })));
    eq(await garder(fdj([L[0], pari('Equipe mène de 2 buts ou gagne', 'Bayern Munich', L[2].slice(0, 4)), pari('Equipe mène de 2 buts ou gagne', 'Inter Milan')]), '05/01 10:00'), ['won', '01-02', 'won won won']);
    eq(await garder(fdj([L[0], pari('Equipe mène de 2 buts ou gagne', 'Lazio Rome')]), '05/01 10:00'), ['lost', '01-02', 'won lost'], 'revenue à 2-2, jamais devant de deux buts');
    eq(await garder(fdj([L[0], pari('1/N/2 (Temps Réglementaire)', 'Inter Milan')]), '05/01 10:00'), ['lost', '01-02', 'won lost'], 'le résultat du match n\'est pas ce pari-là');
    for (const [m, nom, voulu] of [['Buteur ou son remplaçant marque (Temps Réglementaire)', 'Lautaro Martinez', 'won'], ['Buteur ou son remplaçant marque (Temps Réglementaire)', 'Nicolo Barella', 'lost'], ['Combiné Buteur (Temps Réglementaire)', 'L.Martinez et M.Thuram', 'won'],
      ['Combiné Buteur (Temps Réglementaire)', 'L.Martinez et N.Barella', 'lost'], ['Double chance buteur', 'N.Barella ou M.Thuram', 'won'], ['Buteur (Mi-temps)', 'Marcus Thuram', 'won'], ['Buteur (Mi-temps)', 'Mattia Zaccagni', 'lost']])
      eq(await garder(fdj([L[0], pari(m, nom)]), '02/01 12:00', '05/01 10:00'), [voulu, '01-02', 'won ' + voulu], m + ' : ' + nom);
  });

  essai('ticket du tabac : acheté il y a quelques jours, sans date de match imprimée : le seul match qui suit l\'achat, jamais celui d\'avant', async () => {
    const achat = { betDate: jour('28/12') };
    eq(await photo(saison, '31/12 10:00', achat, [['Lyon - Lens', 'A']]), ['won', '30/12 won']);
    eq(await photo(saison, '31/12 10:00', achat, [['Lille - Rennes', 'A']]), ['won', '29/12 won'], 'pas celui de la veille de l\'achat');
    eq(await photo(saison, '31/12 10:00', achat, [['Toluca', 'A']]), ['won', '30/12 won'], 'un bureau de tabac n\'est pas ouvert à trois heures du matin');
    // Deux fois la même affiche dans ces jours-là : on ne choisit pas, sauf si la compétition est écrite.
    eq(await photo(saison, '31/12 23:55', achat, [['Nice - Monaco', 'B']]), ['pending', '- pending']);
    eq(await photo(saison, '31/12 23:55', achat, [['Nice - Monaco', 'B', 'Coupe de France']]), ['won', '31/12 won']);
  });
};
