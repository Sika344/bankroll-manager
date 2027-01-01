/* ══════════════════════════════════════════════════════════════════════════
   Essais des paris propres à la FDJ (Parions Sport, en bureau de tabac) :
   « Equipe mène de 2 buts ou gagne », « Buteur ou son remplaçant marque »,
   « Combiné Buteur », « Double chance buteur », « Buteur (Mi-temps) ». Lus
   partout où un pari s'écrit, réglés avec la feuille du match.
   Chargé par tests/unitaires-resultats.js, qui prête son site.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const sim = require('./simulation');
const { tableau, lu, dire } = require('./recus');

module.exports = function ({ essai, eq, site, siteMonde, avecFiche, TOUT }) {
  const D = 'Ousmane Dembélé', B = 'Bradley Barcola', DB = D + ' & ' + B;

  essai('paris de la FDJ : lus sous toutes leurs écritures ; une condition de plus, un mot de trop, et le texte reste', () => {
    const { BK } = site(), M = BK.Markets;
    const lire = (m, p) => { const mk = M.parseAny(m, p, 'PSG', 'OM', 'Football'); return mk ? [mk.type, mk.side || mk.player].join(' ') : null; };
    for (const [m, p, voulu] of [
      ['Equipe mène de 2 buts ou gagne', 'PSG', 'win_lead2 A'], ['Equipe mène de 2 buts ou gagne', 'OM', 'win_lead2 B'], ['', 'PSG mène de 2 buts ou gagne', 'win_lead2 A'], ['', 'L’OM gagne ou mène de deux buts', 'win_lead2 B'],
      ['L\'équipe mène par 2 buts d\'avance ou gagne', 'PSG', 'win_lead2 A'], ['Résultat (2 buts d\'avance = gagné)', 'PSG', 'win_lead2 A'], ['', 'PSG +2 buts d\'avance ou victoire', 'win_lead2 A'],
      // Gagner par deux buts d'écart, mener à la mi-temps, mener d'un but : d'autres paris.
      ['', 'PSG gagne avec 2 buts d\'avance', 'margin A'], ['Equipe mène de 2 buts ou gagne à la mi-temps', 'PSG', null], ['Equipe mène de 1 but ou gagne', 'PSG', null], ['Equipe mène de 2 buts ou gagne', 'Nul', null], ['', 'PSG mène de 2 buts', null],
      ['Buteur ou son remplaçant marque (Temps Réglementaire)', D, 'p_goalsub ' + D], ['', D + ' ou son remplaçant marque', 'p_goalsub ' + D], ['Buteur (ou remplaçant)', 'O. Dembélé', 'p_goalsub O. Dembélé'],
      ['Combiné Buteur (Temps Réglementaire)', 'L. Yamal et D. Doué', 'p_goalduo L. Yamal & D. Doué'], ['Combiné buteurs', 'Dembélé / Barcola', 'p_goalduo Dembélé & Barcola'], ['', 'Dembélé et Barcola buteurs', 'p_goalduo Dembélé & Barcola'],
      ['Double chance buteur', 'Dembélé, Barcola', 'p_goalany Dembélé & Barcola'], ['', 'Dembélé ou Barcola marque', 'p_goalany Dembélé & Barcola'], ['Buteur (Mi-temps)', D, 'p_goalh1 ' + D], ['', 'Dembélé marque avant la mi-temps', 'p_goalh1 Dembélé'],
      ['Combiné buteur', 'Dembélé', null], ['Combiné buteur', 'Dembélé et Ousmane Dembélé', null], ['', 'Dembélé, Barcola et Doué buteurs', null], ['', 'PSG et OM marquent', null], ['Combiné buteur', 'Dembélé et PSG', null], ['Buteur (2e mi-temps)', D, null], ['', 'Marseille marque', null]
    ]) assert.equal(lire(m, p) || null, voulu, m + ' | ' + p);
    // Écrit par le site, à l'endroit, à l'envers, et avec un seul des deux noms.
    eq([M.describe({ type: 'win_lead2', side: 'B' }, 'PSG', 'OM', 'Football'), M.flip({ type: 'win_lead2', side: 'A' })], [{ market: 'Mène de 2 buts ou gagne', pick: 'OM mène de 2 buts ou gagne' }, { type: 'win_lead2', side: 'B' }]);
    eq([M.describe({ type: 'p_goalduo', player: DB }, 'PSG', 'OM', 'Football'), M.describe({ type: 'p_goalany', player: DB }, 'PSG', 'OM', 'Football').pick, M.describe({ type: 'p_goalduo', player: D }, 'PSG', 'OM', 'Football').pick],
      [{ market: 'Combiné buteurs', pick: D + ' et ' + B + ' buteurs' }, D + ' ou ' + B + ' buteur', D + ' et ? buteurs']);
    eq([M.valid({ type: 'p_goalduo', player: DB }), M.valid({ type: 'p_goalduo', player: D }), M.valid({ type: 'p_goalduo', player: 'O. Dembélé & ' + D }), M.valid({ type: 'p_goalany', player: D + ' & O. Dembélé' }), M.valid({ type: 'p_goalany', player: D + ' & Dembélé' }), M.valid({ type: 'p_goalduo', player: 'L. Hernandez & T. Hernandez' }), M.valid({ type: 'p_goal', player: D })], [true, false, false, false, false, true, true]);
    eq([{ type: 'p_goalduo', player: 'A & B' }, { type: 'p_goalany', player: 'Yamal / Doué' }, { type: 'p_goalduo', player: 'Yamal et Doué' }, { type: 'p_goalduo', player: 'Yamal, Doué' }, { type: 'p_goal', player: 'Son' }, { type: 'res', side: 'A' }, null].map(x => M.joueurs(x)),
      [['A', 'B'], ['Yamal', 'Doué'], ['Yamal', 'Doué'], ['Yamal', 'Doué'], ['Son'], [], []]);
  });

  essai('« mène de 2 buts ou gagne » : gagné dès les deux buts d\'avance, même rejoint ; la prolongation ne compte pas ; sans la feuille, seulement quand c\'est sûr', async () => {
    const but = (m, c, x, t) => ({ m, x: x || 0, c, j: (c === 'A' ? 'Un' : 'Une') + ' ' + m, t: t || 'but', p: null }), suite = l => l.split(' ').map((c, i) => but(10 + 5 * i, c));
    const A = { type: 'win_lead2', side: 'A' }, Z = { type: 'win_lead2', side: 'B' };
    const juge = async (score, buts, d) => { const x = await avecFiche('Football', 'Lyon', 'Lille', { score, d: Object.assign({ m: null }, d) }, buts && { complet: true, buts, joueurs: [] }); return [x.dire(A), x.dire(Z)].concat(x.tout(A).dit || []); };
    eq(await juge([1, 0], null), ['won', 'lost', 'Lyon 1-0 Lille'], 'le score suffit : gagné ; Lille n\'a jamais marqué');
    eq(await juge([2, 2], suite('A A B B')), ['won', 'lost', 'Lyon 2-2 Lille, Lyon a mené de 2 buts']);
    eq(await juge([2, 2], suite('A B A B')), ['lost', 'lost', 'Lyon 2-2 Lille, Lyon n\'a jamais mené de 2 buts']);
    eq(await juge([2, 3], suite('A A B B B')), ['won', 'won', 'Lyon 2-3 Lille, Lyon a mené de 2 buts'], 'les deux équipes : l\'une a mené, l\'autre a gagné');
    eq((await juge([3, 3], suite('B B A A A B'))).slice(0, 2), ['lost', 'won']);
    eq((await juge([2, 2], [but(10, 'A'), but(20, 'A', 0, 'csc'), but(60, 'B'), but(80, 'B')])).slice(0, 2), ['won', 'lost'], 'un but contre son camp compte pour l\'équipe');
    // 1-1 après 90 minutes, 3-1 après la prolongation : ni deux buts d'avance, ni victoire.
    eq((await juge([1, 1], suite('A B').concat(but(95, 'A'), but(110, 'A')), { p: [3, 1] })).slice(0, 2), ['lost', 'lost']);
    // Le quatrième but dans les arrêts de jeu de la première mi-temps vient avant celui de la 46e.
    eq((await juge([2, 2], [but(44, 'A'), but(45, 'A', 3), but(46, 'B'), but(90, 'B', 4)])).slice(0, 2), ['won', 'lost']);
    // Sans la feuille : 0-0, 1-1, 0-1 ne laissent aucun doute ; 2-2, si, sauf quand la mi-temps le dit.
    const sans = async (score, m) => { const x = await avecFiche('Football', 'Lyon', 'Lille', { score, d: { m: m || null } }, { vide: true }); return [x.dire(A), x.dire(Z)]; };
    eq([await sans([0, 0]), await sans([1, 1]), await sans([0, 1]), await sans([2, 2]), await sans([2, 2], [2, 0]), await sans([2, 2], [1, 1]), await sans([1, 2])],
      [['lost', 'lost'], ['lost', 'lost'], ['lost', 'won'], ['? stats', '? stats'], ['won', 'lost'], ['lost', 'lost'], ['lost', 'won']]);
    // Deux buts à la même minute : l'ordre n'est pas dit. Une liste incomplète ne dit pas qui a mené.
    const x = await avecFiche('Football', 'Lyon', 'Lille', { score: [2, 2], d: { m: null } }, { complet: true, joueurs: [], buts: [but(10, 'A'), but(30, 'A'), but(30, 'B'), but(80, 'B')] });
    eq([x.dire(A), x.dire(Z)], ['? stats', 'lost']);
    const y = await avecFiche('Football', 'Lyon', 'Lille', { score: [2, 2], d: { m: null } }, { complet: false, joueurs: [], buts: suite('A A B B') });
    eq([y.dire(A), y.dire(Z)], ['? stats', '? stats']);
  });

  /* Une feuille : Lacazette débute et sort pour Fofana, qui marque ; Tolisso débute et marque en 1re mi-temps ; David marque ; Cherki ne joue pas. */
  const la = (n, c, tit, o) => Object.assign({ n, c, min: tit == null ? 0 : 1, tit: tit ? 1 : 0, b: 0, p: 0, t: null, tc: null, k: 0 }, o), BUT = (m, c, j, x) => ({ m, x: x || 0, c, j, t: 'but', p: null });
  const F = { complet: true, reg: true, buts: [BUT(45, 'A', 'Corentin Tolisso', 2), BUT(60, 'B', 'Jonathan David'), BUT(75, 'A', 'Malick Fofana')], joueurs: [la('Alexandre Lacazette', 'A', true), la('Corentin Tolisso', 'A', true, { b: 1 }), la('Nicolas Tagliafico', 'A', true),
    la('Malick Fofana', 'A', false, { b: 1 }), la('Ernest Nuamah', 'A', false), la('Rayan Cherki', 'A', null), la('Jonathan David', 'B', true, { b: 1 }), la('Benjamin André', 'B', true), la('Angel Gomes', 'B', false), la('Edon Zhegrova', 'B', null)] };
  const feuille = (o, m) => avecFiche('Football', 'Lyon', 'Lille', Object.assign({ score: [2, 1], d: { m: [1, 0] } }, m), Object.assign({}, F, o));
  const ditUn = x => x.dit || (x.revue && x.revue.dit);

  essai('« buteur ou son remplaçant » : lui, ou celui qui entre à sa place ; quand la feuille ne dit pas qui est entré pour qui, la question est posée', async () => {
    const p = n => ({ type: 'p_goalsub', player: n }), x = await feuille();
    eq(['Tolisso', 'A. Lacazette', 'Jonathan David', 'Benjamin André', 'Cherki', 'Fofana', 'Nuamah', 'Kylian Mbappé'].map(n => x.dire(p(n))), ['won', '? joueur', 'won', 'lost', 'void', '? joueur', '? joueur', '? joueur']);
    eq([ditUn(x.tout(p('Tolisso'))), ditUn(x.tout(p('Benjamin André'))), ditUn(x.tout(p('Lacazette')))], ['Tolisso a marqué', 'Benjamin André n\'a pas marqué, son remplaçant non plus',
      'Malick Fofana, entré en cours de match, a marqué : c\'est gagné s\'il a remplacé Lacazette, perdu sinon.']);
    assert.match(ditUn(x.tout(p('Fofana'))), /^Fofana n'a pas débuté le match, mais il a marqué\. Ce pari demande un titulaire/);
    // La feuille dit qui entre pour qui : plus de question. Le remplaçant du remplaçant ne compte pas.
    const y = await feuille({ remp: [['Alexandre Lacazette', 'Ernest Nuamah'], ['Ernest Nuamah', 'Malick Fofana'], ['Benjamin André', 'Angel Gomes']] }), z = await feuille({ remp: [['Alexandre Lacazette', 'Malick Fofana']] });
    eq([y.dire(p('Lacazette')), z.dire(p('Lacazette')), z.dire(p('Tagliafico')), ditUn(z.tout(p('Lacazette')))], ['lost', 'won', 'lost', 'Malick Fofana, entré à la place de Lacazette, a marqué']);
    const court = await feuille({ remp: [['Alexandre Lacazette', 'Malick Fofana']], buts: F.buts.slice(0, 2).concat(BUT(75, 'A', 'M. Fofana')) });
    assert.equal(court.dire(p('Lacazette')), 'won', 'les buts disent « M. Fofana »');
    // Ni but contre son camp, ni but en prolongation ; sans composition, un buteur n'est pas sûrement titulaire.
    const csc = await feuille({ buts: [Object.assign(BUT(45, 'A', 'Benjamin André'), { t: 'csc' }), F.buts[1], F.buts[2]], joueurs: F.joueurs.map(j => Object.assign({}, j, /Tolisso/.test(j.n) ? { b: 0 } : {})) });
    assert.equal(csc.dire(p('Benjamin André')), 'lost');
    const prol = await feuille({ reg: false, buts: F.buts.slice(0, 2).concat(BUT(105, 'A', 'Alexandre Lacazette')), joueurs: F.joueurs.map(j => Object.assign({}, j, /Lacazette/.test(j.n) ? { b: 1 } : /Fofana/.test(j.n) ? { b: 0 } : {})) }, { score: [1, 1], d: { m: [1, 0], p: [2, 1] } });
    assert.equal(prol.dire(p('Lacazette')), 'lost');
    const nu = await feuille({ joueurs: [] });
    eq([nu.dire(p('Tolisso')), ditUn(nu.tout(p('Tolisso')))], ['? joueur', 'Tolisso a marqué. La composition n\'a pas été publiée : s\'il a débuté le match, c\'est gagné.']);
  });

  essai('deux joueurs dans un pari : les deux marquent, l\'un des deux marque ; un absent se vérifie sur le ticket, deux absents sont remboursés ; buteur en 1re mi-temps', async () => {
    const tous = (a, b) => ({ type: 'p_goalduo', player: a + ' & ' + b }), un = (a, b) => ({ type: 'p_goalany', player: a + ' & ' + b }), x = await feuille();
    const paires = [['Tolisso', 'J. David'], ['Tolisso', 'Lacazette'], ['Lacazette', 'Benjamin André'], ['Tolisso', 'Cherki'], ['Lacazette', 'Cherki'], ['Cherki', 'Zhegrova'], ['Tolisso', 'Fofana'], ['Tolisso', 'Kylian Mbappé']];
    eq(paires.map(l => x.dire(tous(...l))), ['won', 'lost', 'lost', '? joueur', '? joueur', 'void', 'won', '? joueur']);
    eq(paires.map(l => x.dire(un(...l))), ['won', 'won', 'lost', '? joueur', '? joueur', 'void', 'won', '? joueur']);
    eq([tous('Tolisso', 'J. David'), tous('Tolisso', 'Lacazette'), un('Lacazette', 'Benjamin André'), un('Lacazette', 'Tolisso'), tous('Tolisso', 'Cherki')].map(mk => ditUn(x.tout(mk))), ['Tolisso et J. David ont marqué tous les deux', 'Tolisso a marqué, pas Lacazette', 'Ni Lacazette ni Benjamin André n\'a marqué', 'Tolisso a marqué, pas Lacazette',
      'Cherki n\'a pas joué, Tolisso a marqué. Quand un des deux ne joue pas, ce pari est en général remboursé : regarde ton ticket.']);
    const h = n => x.dire({ type: 'p_goalh1', player: n });
    eq([h('Tolisso'), h('David'), h('Lacazette'), h('Fofana'), h('Cherki')], ['won', 'lost', 'lost', '? joueur', 'void'], 'le but à la 45e + 2 est en première mi-temps ; entré plus tard, chaque site a sa règle');
  });

  essai('deux joueurs dans un pari : gardés ensemble, le même dans les deux sens, chacun retrouvé par la black list ; le match reste à dire', () => {
    const { S, BK, L, M } = siteMonde([]), auj = BK.U.today();
    const pose = (mk, o) => S.addBet(Object.assign({ stake: 5, bookmaker: 'ParionsSport', eventDate: auj, selections: [{ sport: 'Football', event: 'PSG - OM', mk, odds: 5 }] }, o));
    eq([pose({ type: 'p_goalduo', player: ' Yamal  et  Doué ' }), pose({ type: 'p_goalany', player: 'Yamal/Doué' }), pose({ type: 'p_goalduo', player: 'X'.repeat(50) + ' & ' + 'Y'.repeat(50) })].map(b => b.selections[0].mk.player.slice(0, 95)),
      ['Yamal & Doué', 'Yamal & Doué', 'X'.repeat(50) + ' & ' + 'Y'.repeat(42)]);
    assert.ok(JSON.stringify(pose({ type: 'p_goalduo', player: 'X'.repeat(60) + ' & ' + 'Y'.repeat(60) }).selections[0].mk).length < 400);
    assert.equal(M.cleJoueur('Yamal & Doué'), M.cleJoueur('Doué & Yamal'));
    // Un joueur seul se cherche tout seul ; à deux, il faut leur match.
    Object.assign(S.access, { joueurs: true, detail: true, sans: {} });
    const seul = (type, player, event) => L.joueurSeul({ sport: 'Football', event: event || '', mk: { type, player } }, 'Football');
    eq([seul('p_goal', D), seul('p_goalsub', D), seul('p_goalh1', D), seul('p_goalduo', DB), seul('p_goalany', DB), seul('p_goal', D, 'PSG - OM')], [true, true, true, false, false, false]);
    S.saveFiche({ type: 'noir', nom: 'Bradley Barcola', sport: 'Football' });
    const noir = player => !!BK.Regles.noirDe({ sport: 'Football', event: 'PSG - OM', mk: { type: 'p_goalduo', player }, odds: 5 }, {});
    eq([noir(DB), noir(D + ' & Désiré Doué')], [true, false], 'le second nom est surveillé aussi');
  });
};
