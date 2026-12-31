/* ══════════════════════════════════════════════════════════════════════════
   Essais des noms difficiles : ceux qui ressemblent à un mot du ticket
   (« Paris SG », « Côte d'Ivoire »), qui portent un nombre (« Racing 92 »), un
   trait d'union, trois lettres (« Pau »), une initiale (« J. Sinner »), sur la
   capture d'une appli (js/ocr.js) comme sur un reçu du tabac (js/recu.js) ; et
   du sport, quand le reçu ne le dit pas.
   Chargé par tests/unitaires-resultats.js, qui prête son site.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const { FACONS, dire } = require('./recus');

const BAS = 'Mise\n10,00 €\nGains potentiels\n18,50 €', PIED = 'Mise 10,00€\nGains potentiels 18,50€';
/** Un pari sur l'écran d'une appli : (A, B, choix, marché, sport et compétition, rencontre d'à côté). */
const ECRANS = {
  'choix, marché, affiche et date': (A, B, P, M) => `Betclic\nSimple\n${P} 1,85\n${M}\n${A} - ${B} • 26/12 21:00\n${BAS}`,
  'compétition • affiche': (A, B, P, M, C) => `Betclic\nSimple 1,85\n${P}\n${M}\n${C} • ${A} - ${B}\n${PIED}`,
  'l\'un sous l\'autre': (A, B, P, M, C) => `Simple\n1,85\n${C}\n26 déc. à 21:00\n${A}\n${B}\n${M}\n${P}\n${PIED}`,
  'l\'un sous l\'autre, avec le score': (A, B, P, M, C) => `${C}\n${A} 2\n${B} 1\nTerminé\n${M}\n${P} 1,85\nMise 10,00€\nGain 18,50€\nGagné`,
  'score au milieu': (A, B, P, M) => `Simple\nPerdu\n${P}\n${M}\n${A} 2 - 1 ${B}\n1,85\n${BAS}`,
  'en direct': (A, B, P, M) => `Simple\nLive\n${A} 1\n${B} 0\n${P}\n${M}\n1,85\n${BAS}`,
  'affiche devant': (A, B, P, M, C) => `WINAMAX\nPari simple\n${C}\n${A} - ${B}\n27 décembre à 21:00\n${M}\n${P}\n1,85\nMise 10,00 €\nGain potentiel 18,50 €`,
  'barre oblique': (A, B, P, M) => `Parions Sport\nPari simple\n${A} / ${B}\n${M}\n${P}\nCote 1,85\nMise 10 €\nGains potentiels 18,50 €`,
  'vs': (A, B, P, M, C) => `Simple\n${C}\n${A} vs ${B}\n${P}\n${M}\n1,85\n${PIED}`,
  'combiné, l\'un sous l\'autre': (A, B, P, M, C, D) => `Combiné 2\n3,42\n${A}\n${B}\n${M}\n${P} 1,85\n${D[0]}\n${D[1]}\n${M}\n${D[0]} 1,85\nMise 10,00€\nGains potentiels 34,20€`
};
const SPORTS = {
  Football: ['Football - Ligue 1', 'Résultat du match', ['Rennes', 'Nantes']], Basketball: ['Basketball - NBA', 'Vainqueur du match', ['Dallas Mavericks', 'Miami Heat']],
  Rugby: ['Rugby - Top 14', 'Résultat du match', ['Toulon', 'Castres']], Hockey: ['Hockey - NHL', 'Vainqueur du match', ['Boston Bruins', 'Dallas Stars']],
  Handball: ['Handball - Starligue', 'Résultat du match', ['Montpellier', 'Nantes']], Tennis: ['Tennis - ATP Melbourne', 'Vainqueur du match', ['Casper Ruud', 'Taylor Fritz']]
};
const RENCONTRES = [
  ['Football', 'Paris Saint-Germain', 'Marseille'], ['Football', 'Lyon', 'Paris SG'], ['Football', 'Paris FC', 'Lille'], ['Football', 'Cote d\'Ivoire', 'Mali'], ['Football', 'Pau', 'Troyes'],
  ['Football', 'Inter Milan', 'Betis Séville'], ['Football', 'Bodo/Glimt', 'Al-Nassr'], ['Football', 'Manchester City', 'Manchester United'],
  ['Basketball', 'Paris Basketball', 'Monaco'], ['Basketball', 'Los Angeles Lakers', 'Philadelphia 76ers'], ['Rugby', 'Racing 92', 'Pau'], ['Rugby', 'Stade Français Paris', 'Racing 92'],
  ['Hockey', 'New York Rangers', 'Tampa Bay Lightning'], ['Handball', 'Aix', 'Flensbourg'],
  ['Tennis', 'J. Sinner', 'A. de Minaur'], ['Tennis', 'Rublev A.', 'Auger-Aliassime F.'], ['Tennis', 'DJOKOVIC N', 'SINNER J'], ['Tennis', 'M. McDonald', 'B. van de Zandschulp']
];

module.exports = function ({ essai, eq, site }) {
  const SPORT = { FOOTBALL: 'Football', TENNIS: 'Tennis', RUGBY: 'Rugby', BASKET: 'Basketball', 'TENNIS DE TABLE': 'Tennis de table' };
  const AUJ = '2026-12-31', lire = (BK, t, o) => BK.Ocr.parseAll(t, Object.assign({ today: AUJ }, o));
  const nom = (BK, x) => BK.U.normName(x).split(' ').filter(Boolean).sort().join(' ');

  essai('noms difficiles, capture d\'une appli : ' + RENCONTRES.length + ' rencontres, ' + Object.keys(ECRANS).length + ' mises en page : le bon match, le bon choix, la mise', () => {
    const { BK } = site(), rates = [];
    RENCONTRES.forEach(([sport, x, y], r) => Object.entries(ECRANS).forEach(([page, ecran], k) => {
      const [C, M, D] = SPORTS[sport], [A, B] = (r + k) % 2 ? [y, x] : [x, y], P = k % 3 ? B : A;
      const l = lire(BK, ecran(A, B, P, M, C, D)), s = l[0].selections[0], c = BK.Sports.sides(s.event || '') || [], mk = BK.Markets.parseAny(s.market, s.pick, c[0], c[1], s.sport || l[0].sport);
      const lu = [l.length, l[0].selections.length, s.sport || l[0].sport, nom(BK, c[0] || ''), nom(BK, c[1] || ''), mk && mk.side, l[0].stake], voulu = [1, /combiné/.test(page) ? 2 : 1, sport, nom(BK, A), nom(BK, B), P === A ? 'A' : 'B', 10];
      if (JSON.stringify(lu) !== JSON.stringify(voulu)) rates.push(page + ' : ' + JSON.stringify(lu) + ' au lieu de ' + JSON.stringify(voulu));
    }));
    eq(rates, []);
  });

  essai('noms difficiles, capture d\'une appli : un joueur que l\'outil ne connaît pas, reconnu à son initiale ; un double, deux buteurs, un choix « A / B » restent ce qu\'ils sont', () => {
    const { BK } = site(), dit = t => lire(BK, t)[0].selections.map(s => [s.event, s.market, s.pick].join(' | ')).join(' + ');
    for (const [t, voulu] of [
      ['Simple\nATP Melbourne\nJ.-L. Struff\nH. Dellien\nVainqueur du match\nH. Dellien\n1,72\nMise 10,00 €', 'J.-L. Struff - H. Dellien | Vainqueur du match | H. Dellien'],
      ['Simple\nTennis\nStruff J.-L. 6 4 7\nDellien H. 4 6 5\nVainqueur du match\nStruff J.-L.\n1,72\nMise 10,00 €', 'Struff J.-L. - Dellien H. | Vainqueur du match | Struff J.-L.'],
      ['Simple\nParis SG\nLyon\nButeur\nO. Dembélé\n1,72\nMise 10,00 €', 'Paris SG - Lyon | Buteur | O. Dembélé'],
      ['Simple\nTennis - double messieurs\nMahut / Roger-Vasselin\nVainqueur du match\nMahut / Roger-Vasselin - Krawietz / Puetz\n1,72\nMise 10,00 €', 'Mahut / Roger-Vasselin - Krawietz / Puetz | Vainqueur du match | Mahut / Roger-Vasselin'],
      ['Simple\nLyon - Lille\nMi-temps / fin de match\nLyon / Lille\n24,00\nMise 10,00 €', 'Lyon - Lille | Mi-temps / fin de match | Lyon / Lille'],
      ['Simple\nLyon - Lille\nDouble chance\nLyon / Lille\n1,30\nMise 10,00 €', 'Lyon - Lille | Double chance | Lyon / Lille'],
      ['Simple\nLigue 1 • Lyon / Lille • 02/01 21:00\nRésultat du match\nLyon\n1,95\nMise 10,00 €', 'Lyon - Lille | Résultat du match | Lyon'],
      // « Paris » tout seul : l'onglet de l'appli, pas le club.
      ['Paris\nMes paris\nSimple\nLyon - Lille\nRésultat du match\nLyon\n1,95\nMise 10,00 €', 'Lyon - Lille | Résultat du match | Lyon'],
      ['Simple\nParis - Lille\nRésultat du match\nParis\n1,95\nMise 10,00 €', 'Paris - Lille | Résultat du match | Paris'],
      ['Simple\nParis\nVainqueur du match\n1,95\nMise 10,00 €', 'Paris | Vainqueur du match | Paris'],
      // Un joueur inconnu à côté de son adversaire : le match touche le marché, la ville du tournoi est au-dessus et n'est pas du choix.
      ['Simple\nATP Challenger\nNouméa\nHolger Rune\nJules Marie\nVainqueur du match\nJules Marie\n1,85\nMise 10,00 €', 'Holger Rune - Jules Marie | Vainqueur du match | Jules Marie'],
      ['Simple\nMelbourne\nHolger Rune\nChun Hsin Tseng\nNombre de jeux\nPlus de 22,5\n1,85\nMise 10,00 €', 'Holger Rune - Chun Hsin Tseng | Nombre de jeux | Plus de 22,5'],
      ['Simple\nRuud / Dellien\nVainqueur du match\nDellien\n1,85\nMise 10,00 €', 'Ruud - Dellien | Vainqueur du match | Dellien'],
      ['Simple\nHerbert / Mahut\nVainqueur du match\n1,85\nMise 10,00 €', ' | Vainqueur du match | Herbert / Mahut'],
      ['Betclic\nSimple\nde Minaur A. 1,85\nVainqueur du match\nde Minaur A. - Sandgren T. • 26/12 21:00\nMise 10,00 €', 'de Minaur A. - Sandgren T. | Vainqueur du match | de Minaur A.'],
      ['Simple\nVillefranche\nvs\nQuevilly\nRésultat du match\nQuevilly\n3,10\nMise 10,00 €', 'Villefranche - Quevilly | Résultat du match | Quevilly'],
      ['Simple\nNouméa\nLyon - Lille\nRésultat du match\nLyon\n1,85\nMise 10,00 €', 'Lyon - Lille | Résultat du match | Lyon'],
      ['Simple\nLyon - Lille\nDouble chance\nNul ou\nLyon\n1,25\nMise 10,00 €', 'Lyon - Lille | Double chance | Nul ou Lyon']
    ]) eq(dit(t), voulu, t);
    // Le « V. » d'une initiale n'est pas « versus ».
    eq(['Kopriva V. - Ruud C.', 'Mboko V - Bencic B', 'A. Li vs V. Golubic', 'V. Golubic - A. Li', 'mboko v. - bencic b.', 'LYON V LILLE', 'Lyon v. Lille', 'PSG CONTRE OM'].map(x => BK.Sports.sides(x).join('|')),
      ['Kopriva V.|Ruud C.', 'Mboko V|Bencic B', 'A. Li|V. Golubic', 'V. Golubic|A. Li', 'mboko v.|bencic b.', 'LYON|LILLE', 'Lyon|Lille', 'PSG|OM']);
    const camp = x => (BK.Ocr.camp(x) || {}).nom || null;
    eq(['J. Sinner', 'SINNER J', 'Jannik Sinner O', 'Jannik Sinner ITA', 'J. Lens', 'Lyon F', 'Lyon B', 'New York Rangers 2', 'Racing 92', 'M. McDonald', 'ParisSG'].map(camp),
      ['J. Sinner', 'SINNER J', 'Jannik Sinner', 'Jannik Sinner', null, null, null, null, 'Racing 92', 'M. McDonald', 'Paris Saint-Germain']);
  });

  essai('noms difficiles, ticket du tabac : nombre, trait d\'union, initiale, nom qui ressemble à une cote, quelle que soit la mise en page', () => {
    const { BK } = site(), rates = [], pages = Object.entries(FACONS);
    const F = ['FOOTBALL', 'Ligue 1', '1/N/2', 'res'], T = ['TENNIS', 'ATP', 'Face à Face', 'winner'];
    [[F, 'Côte d\'Ivoire', 'Pays-Bas'], [F, 'Schalke 04', 'Mainz 05', 'Schalke', 'Mayence'], [F, '1860 Munich', '1. FC Köln', '1860 Munich', 'Cologne'], [F, 'Bodo/Glimt', 'Saint-Etienne', 'Bodo/Glimt', 'Saint-Étienne'], [F, 'Paris FC', 'Lyon'],
      [['RUGBY', 'Top 14', '1/N/2', 'res'], 'Racing 92', 'Pau'], [['BASKET', 'Euroligue', 'Face à Face', 'winner'], 'Paris Basketball', 'Monaco'],
      [T, 'J. Sinner', 'B. Shelton'], [T, 'Djokovic N.', 'O\'Connell C.'], [T, 'Auger-Aliassime F.', 'Wu Y.'], [T, 'SINNER J', 'DJOKOVIC N'], [T, 'Kwon S.W.', 'Djokovic N.'], [T, 'Tabilo', 'Carreno Busta'], [T, 'Hontama M.', 'Mpetshi-Perricard G.'], [['TENNIS DE TABLE', 'WTT', 'Face à Face', 'winner'], 'Lebrun F.', 'Calderano H.']
    ].forEach(([s, A, B, a, b], r) => pages.forEach(([page, facon], k) => {
      // « / » entre deux équipes dont l'une en contient un : le reçu ne l'écrit pas ainsi.
      if ((r + k) % 2 || (/\//.test(A) && /choix et cote devant/.test(page))) return;
      const cote = '1,85', un = k % 3 > 0, texte = ['PARIONS SPORT', 'point de vente', '28/12/2026 11:04', 'SIMPLE'].concat(facon([315, s[0], s[1], A, B, s[2], un ? '2' : '1', un ? B : A, cote], un ? '2' : '1', 0), ['Mise 5,00 €', 'Montant total 5,00 €']).join('\n');
      const l = lire(BK, texte, { papier: true }), d = l[0], z = Object.assign({}, d.selections[0], (d.selections[0]._sports || {})[SPORT[s[0]]]), c = BK.Sports.sides(z.event || '') || [], mk = BK.Markets.parseAny(z.market, z.pick, c[0], c[1], z.sport || d.sport || SPORT[s[0]]);
      const lu = [l.length, d.selections.length, nom(BK, c[0] || ''), nom(BK, c[1] || ''), mk && mk.type, mk && mk.side, z.odds, d.stake], voulu = [1, 1, nom(BK, a || A), nom(BK, b || B), s[3], un ? 'B' : 'A', 1.85, 5];
      if (JSON.stringify(lu) !== JSON.stringify(voulu)) rates.push(page + '\n' + texte + '\n→ ' + JSON.stringify(lu) + ' au lieu de ' + JSON.stringify(voulu));
    }));
    assert.equal(rates.length, 0, rates.slice(0, 3).join('\n\n'));
  });

  essai('ticket du tabac : le chiffre joué, abîmé par un pli, se retrouve ; « 2 Marseille » n\'est pas une date ; le tennis de table n\'est pas du tennis', () => {
    const { BK } = site(), un = t => { const d = lire(BK, 'PARIONS SPORT point de vente\n28/12/2026 11:04\n' + t + '\nMontant total 5,00 €', { papier: true })[0]; return [dire(BK, d).split(' // ')[0], d.sport, d.eventDate]; };
    for (const [c, voulu] of [['4', 'res A'], ['I', 'res A'], ['l', 'res A'], ['Z', 'res B'], ['H', 'res X']]) eq(un('N° 101 FOOTBALL\nLyon-Lens\n1/N/2 : ' + c + ' 1,82')[0], 'Lyon - Lens|' + voulu + '|1.82', c);
    // Un 7 peut être un 1 comme un 2 : les mots du reçu restent, à vérifier.
    assert.match(un('N° 101 FOOTBALL\nLyon-Lens\n1/N/2 : 7 1,82')[0], /\|texte « 1\/N\/2 \/ 7 »\|/);
    eq(un('N° 101 FOOTBALL\nLyon-Marseille\n1/N/2 : 2 Marseille 2,10'), ['Lyon - Marseille|res B|2.1', 'Football', null]);
    eq(un('N° 12 TENNIS DE TABLE\nLebrun F.-Calderano H.\nFace à Face : 1 1,60').slice(0, 2), ['Lebrun F. - Calderano H|winner A|1.6', 'Tennis de table']);
    // Deux lettres suffisent quand le nom n'en a pas plus.
    const cote = (p, a, b) => (BK.Markets.parseAny('Vainqueur du match', p, a, b, 'Tennis') || {}).side;
    eq([cote('Li A.', 'Wu Y.', 'Li A.'), cote('Wu Y.', 'Wu Y.', 'Li A.'), cote('Xu Y.', 'Li N.', 'Xu Y.')], ['B', 'A', 'B']);
  });

  essai('ticket du tabac : le sport qui n\'est pas écrit se déduit du pari ; s\'il en reste plusieurs, chacun a ses mots et l\'abonné vérifie', () => {
    const { BK } = site(), un = t => lire(BK, 'PARIONS SPORT point de vente\n28/12/2026 11:04\nN° 402\n' + t + '\nMontant total 5,00 €', { papier: true })[0];
    eq([['Lyon-Toulouse', 'Plus/Moins 2,5 buts : Plus 1,85'], ['Monaco-Strasbourg', 'Plus/Moins 160,5 pts : Plus 1,85'], ['Sinner J.-Alcaraz C.', 'Nombre de sets : 3 2,10'], ['J. Sinner - B. Shelton', 'Face à Face : 1 1,30']].map(x => un(x.join('\n')).sport),
      ['Football', 'Basketball', 'Tennis', 'Tennis']);
    const d = un('Toulouse-Montpellier\n1/N/2 : 1 1,75'), s = d.selections[0];
    eq([d.sport, s.event, Object.keys(s._sports).sort()], [null, 'Toulouse - Montpellier', ['Football', 'Handball', 'Rugby']]);
    Object.entries(s._sports).forEach(([sport, x]) => eq(BK.Markets.parseAny(x.market, x.pick, 'Toulouse', 'Montpellier', sport), { type: 'res', side: 'A' }, sport));
  });
};
