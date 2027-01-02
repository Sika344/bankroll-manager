/* ══════════════════════════════════════════════════════════════════════════
   Essais du match d'un joueur (js/joueurs.js) : « Joel Embiid : plus de 24,5
   points », noté sans son match. La saison inventée de simulation.js, et une
   horloge qu'on avance : le soir du pari, la nuit, le lendemain matin.
   Chargé par tests/unitaires-resultats.js, qui prête son site.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const sim = require('./simulation');

module.exports = function ({ essai, eq, siteMonde, TOUT }) {
  const { le, match, basket, nuitsNBA: NBA, aLHeure } = sim.saison, { PHI, SAC, PHX, LAC, CHI, OKC } = sim.saison.CLUBS;
  /** « 30/12 » : ce jour de la saison (« 02/01 » : l'année d'après), comme dans un pari. */
  const jour = t => new Date(le(t + ' 12:00')).toISOString().slice(0, 10);

  /* ── L'outil, à l'heure dite ──────────────────────────────────────────── */
  /** Le site à cette heure-là. a(heure) l'avance ; noter(marché, reste du pari) ; passe() : ce que fait l'outil ouvert (js/app.js, autoSettle). */
  function scene(saison, heure, o) {
    const x = siteMonde(() => aLHeure(typeof saison === 'function' ? saison() : saison, x.horloge.t), Object.assign({ heure: le(heure), plus: () => Object.assign({ heure: x.horloge.t }, TOUT) }, o)), { S, L, R, P, J, U } = x;
    Object.assign(S.access, { detail: true, joueurs: true, sans: {} });
    const regler = async () => {
      await R.lire(R.besoins(S.state.bets)); await R.lireFiches(R.fiches(S.state.bets));
      S.applyPatches(P.refresh(S.state.bets).map(({ id, patch }) => ({ id, patch })));
    };
    const de = id => S.state.bets.find(b => b.id === id);
    return Object.assign(x, {
      de, a: h => { x.horloge.t = le(h); },
      noter: (mk, l) => { const { sport, event, comp, ...pari } = l || {}; return S.addBet(Object.assign({ stake: 10, totalOdds: 2, bookmaker: 'Autre', betDate: U.today(), eventDate: U.today(), selections: [].concat(mk).map(m => ({ sport: sport || 'Basketball', event: event || '', comp: comp || '', mk: m, odds: 2 })) }, pari)).id; },
      passe: async () => { await L.passer(); await regler(); const r = await J.passer(); await regler(); return r; },
      /** [son match, son état, ce qui l'a réglé ou ce qui reste à vérifier] */
      vu: id => { const b = de(id), s = b.selections[0]; return [s.ev ? s.ev.a + ' – ' + s.ev.b + ' ' + s.ev.day.slice(8) + '/' + s.ev.day.slice(5, 7) + ' ' + s.ev.time : '', b.status].concat(s.settle ? s.settle.score : s.review ? '? ' + s.review.reason : []); },
      /** La question posée (les matchs, le joueur devant s'ils sont plusieurs), ou ce qu'on attend. */
      dit: id => {
        const e = J.etat(de(id));
        if (!e) return '';
        const c = (e.choix || []).map(y => (y.nom || '?') + ' ' + y.e.a + ' – ' + y.e.b + ' ' + y.e.day.slice(8) + ' ' + y.e.time);
        return e.choix ? (e.faute ? 'faute : ' : e.sans ? 'sans lui : ' : e.juste ? 'venait de jouer : ' : 'quel match : ') + c.join(' ; ') : 'attend' + (e.absent ? ', pas vu le ' + e.absent.slice(8) : '');
      }
    });
  }
  const points = (player, line, ou) => ({ type: 'p_pts', player, ou: ou || 'over', line });

  essai('match retrouvé : un pari noté après minuit est celui de la soirée, pas encore celui du lendemain', async () => {
    const foot = (id, quand, a, b, fin) => match(id, quand, 'football', 'Ligue 1', a, b, {}, { fin }), un = { type: 'res', side: 'A' };
    const saison = () => [foot(1, '29/12 21:00', 'Paris Saint Germain', 'Lens', [2, 1]), foot(2, '29/12 23:30', 'Lyon', 'Nice', [0, 1]), foot(3, '31/12 21:00', 'Monaco', 'Paris Saint Germain', [0, 0])].concat(NBA());
    const noter = heure => {
      const x = scene(saison(), heure), n = (event, sport, mk) => x.noter(mk || un, { sport: sport || 'Football', event });
      return Object.assign(x, { deux: n('Paris Saint-Germain - Lens'), finie: n('Paris Saint-Germain'), encours: n('Lyon'), nba: n('Chicago Bulls - Oklahoma City Thunder', 'Basketball', { type: 'winner', side: 'B' }) });
    };
    const x = noter('30/12 00:40');
    // Le lendemain matin : les deux équipes dites, c'est le match de la soirée. Une seule : son match encore en jeu à minuit, jamais celui déjà fini.
    x.a('30/12 09:00');
    await x.passe();
    eq([x.deux, x.finie, x.encours, x.nba].map(x.vu), [['Paris Saint Germain – Lens 29/12 21:00', 'won', 'Paris Saint Germain 2-1 Lens'], ['', 'pending'], ['Lyon – Nice 29/12 23:30', 'lost', 'Lyon 0-1 Nice'], ['Chicago Bulls – Oklahoma City Thunder 30/12 02:00', 'lost', 'Chicago Bulls 100-90 Oklahoma City Thunder']]);
    eq(x.de(x.deux).eventDate, jour('29/12'), 'la date du match, pas celle de la nuit');
    // Noté au matin : la veille est passée, « PSG - Lens » n'est plus à jouer.
    const y = noter('30/12 09:00');
    y.a('30/12 12:00');
    await y.passe();
    eq([y.deux, y.finie, y.encours].map(y.vu), [['', 'pending'], ['', 'pending'], ['', 'pending']]);
  });

  essai('tennis : un pari noté après minuit retrouve le match de la soirée', async () => {
    const soir = { atp: { 'Paolo Rossi': [['20261229', 'Emil Larsson', 'Paris Indoor', 'H', '3-6 6-3 6-4', 'R16', 1]], 'Emil Larsson': [['20261229', 'Paolo Rossi', 'Paris Indoor', 'H', '6-3 3-6 4-6', 'R16', 0]] }, wta: {} };
    const tennis = jours => Object.assign({ v: 1, jours, maj: { atp: null, wta: null }, cat: { atp: { 'Paris Indoor': ['ATP 250', 'ATP 250'] }, wta: {} } }, jours.includes('2026-12-29') ? soir : { atp: {}, wta: {} });
    const note = async (heure, l) => {
      const x = scene([], heure, { tennis });
      x.BK.Auth = { user: { id: 'u1' }, token: async () => 'jeton' };
      const ids = l.map(([event, mk]) => x.noter(mk, { sport: 'Tennis', event }));
      x.a('30/12 09:30');
      await x.passe();
      x.S.applyPatches((await x.BK.Settle.run(() => x.S.state.bets)).patches);
      return ids.map(id => { const b = x.de(id), s = b.selections[0]; return [b.status, b.eventDate, s.settle ? s.settle.score : '']; });
    };
    const gagne = { type: 'winner', side: 'A' }, trois = { type: 'win_sets', side: 'A', n: 3 };
    eq(await note('30/12 00:40', [['Paolo Rossi - Emil Larsson', gagne], ['Rossi - Larsson', trois], ['Paolo Rossi', gagne]]),
      [['won', '2026-12-29', '3-6 6-3 6-4'], ['won', '2026-12-29', '3-6 6-3 6-4'], ['pending', '2026-12-30', '']]);
    // Au matin, « aujourd'hui » est le lendemain.
    eq(await note('30/12 08:30', [['Paolo Rossi - Emil Larsson', gagne]]), [['pending', '2026-12-30', '']]);
  });
  const nuit = SAC + ' – ' + PHI + ' 30/12 04:00', demain = PHX + ' – ' + PHI + ' 31/12 03:00', hier = LAC + ' – ' + PHI + ' 28/12 03:00';
  /** La même affiche dans une question : « Joel Embiid Sacramento Kings – Philadelphia 76ers 30 04:00 ». */
  const q = (nom, m) => nom + ' ' + m.replace(/\/\d\d /, ' ');

  essai('le match d\'un joueur : deux paris NBA notés le soir sans leur match ; au matin, trouvés et réglés tout seuls', async () => {
    const x = scene(NBA(), '29/12 23:10'), avant = x.noter(points('Joel Embiid', 24.5)), haut = x.noter(points('Joel Embiid', 29.5)), bas = x.noter(points('Joel Embiid', 17.5));
    const seul = x.noter(points('Embiid', 24.5)), abrege = x.noter(points('J. Embiid', 24.5)), moins = x.noter(points('Joel Embiid', 20.5, 'under'));
    const banc = x.noter(points('Andre Drummond', 5.5)), plusieurs = x.noter([points('Joel Embiid', 15.5), points('Tyrese Maxey', 26.5)]), pris = x.de(avant).createdAt;
    // L'outil n'est rouvert que le lendemain matin.
    x.a('30/12 09:55');
    const r = await x.passe();
    eq([r.lies.length, r.perdus], [8, 0]);
    eq([avant, haut, bas, seul, abrege, moins].map(x.vu), ['lost', 'lost', 'won', 'lost', 'lost', 'won'].map(st => [nuit, st, 'Joel Embiid : 18 points']));
    eq([x.vu(banc)[1], x.de(plusieurs).status, x.de(plusieurs).selections.map(s => s.settle.score)], ['void', 'won', ['Joel Embiid : 18 points', 'Tyrese Maxey : 27 points']], 'resté sur le banc : remboursé ; les deux lignes d\'un combiné');
    const b = x.de(seul);
    eq([b.eventDate, b.selections[0].mk.player, b.selections[0].pick, x.de(avant).createdAt === pris, b.autoSettled], [jour('30/12'), 'Joel Embiid', 'Joel Embiid : plus de 24,5 points', true, true]);
    assert.ok(x.lus.length <= 5, x.lus.length + ' demandes : les journées, les feuilles, puis le règlement');
    assert.equal(x.J.reste(x.S.state.bets), false, 'plus rien à chercher');
    eq((await x.passe()).lies, []);
  });

  essai('le match d\'un joueur : trouvé dès le soir grâce à la dernière feuille de son équipe ; jamais réglé avec les points d\'un autre jour', async () => {
    const x = scene(NBA(), '29/12 23:10'), a = x.noter(points('Joel Embiid', 24.5)), p = x.noter(points('Paul George', 10.5));
    await x.passe();
    eq([x.vu(a), x.vu(p)], [[nuit, 'pending'], [nuit, 'pending']], 'avant le match');
    // Paul George a joué le 28 et jouera le 31, pas cette nuit-là : son pari n'attend pas le match suivant, il est à vérifier.
    x.a('30/12 09:55');
    await x.passe();
    eq([x.vu(a), x.vu(p).slice(0, 2), x.vu(p)[2]], [[nuit, 'lost', 'Joel Embiid : 18 points'], [nuit, 'pending'], '? joueur']);
    // Le même, noté le soir, l'outil rouvert le lendemain seulement : son équipe a joué sans lui, on demande.
    const y = scene(NBA(), '29/12 23:10'), z = y.noter(points('Paul George', 10.5));
    y.a('30/12 09:55');
    await y.passe();
    eq([y.vu(z), y.dit(z)], [['', 'pending'], 'sans lui : ' + q('Paul George', nuit) + ' ; ' + q('Paul George', demain)]);
    y.a('31/12 09:00');
    await y.passe();
    eq(y.vu(z), ['', 'pending'], 'toujours pas réglé avec ses points du 31');
  });

  essai('le match d\'un joueur : noté la nuit, pendant le match, au matin, la veille ; la date écrite', async () => {
    /** Noté à cette heure-là (jour écrit), l'outil rouvert plus tard : son match réglé, ou la question. */
    async function cas(note, ecrit, plusTard) {
      const x = scene(NBA(), note), id = x.noter(points('Joel Embiid', 24.5), ecrit && { eventDate: jour(ecrit) });
      if (plusTard) x.a(plusTard);
      await x.passe();
      const v = x.vu(id);
      return v[0] ? v[0] + ' ' + (v[2] || v[1]) : x.dit(id);
    }
    eq(await Promise.all([cas('30/12 02:30', '', '30/12 09:55'), cas('30/12 05:30', '', '30/12 09:55'), cas('30/12 09:50', '29/12'), cas('30/12 19:00', '', '31/12 09:00'), cas('29/12 12:00', '', '30/12 09:55')]),
      [nuit, nuit, nuit, demain, nuit].map(m => m + ' Joel Embiid : ' + (m === demain ? 40 : 18) + ' points'), 'après minuit ; pendant le match ; au matin, daté de la veille ; le soir d\'après ; à midi');
    // Son équipe venait de jouer : ce match, ou le suivant ? Le suivant n'est pas encore connu : on demande quand même.
    const deux = 'venait de jouer : ' + q('Joel Embiid', nuit) + ' ; ' + q('Joel Embiid', demain);
    eq(await Promise.all([cas('30/12 09:50'), cas('30/12 09:50', '', '31/12 09:00'), cas('28/12 20:00', '', '30/12 09:55'), cas('31/12 09:00')]),
      [deux, deux, 'venait de jouer : ' + q('Joel Embiid', hier) + ' ; ' + q('Joel Embiid', nuit), 'venait de jouer : ' + q('Joel Embiid', demain)]);
    // « 30/12 » écrit la veille : le match de 4 h ce jour-là, ou celui de la nuit d'après ?
    assert.equal(await cas('29/12 23:10', '30/12', '31/12 09:00'), 'quel match : ' + q('Joel Embiid', nuit) + ' ; ' + q('Joel Embiid', demain));
  });

  essai('le match d\'un joueur : au moindre doute, la question ; un toucher relie et règle', async () => {
    const x = scene(NBA(), '29/12 23:10'), n = (nom, l) => x.noter(points(nom, l || 10.5));
    const w = n('Williams'), j = n('J. Williams'), jalen = n('Jalen Williams', 24.5), faute = n('Joel Embid', 17.5), inconnu = n('Martin Dupré');
    x.a('30/12 09:55');
    await x.passe();
    const bulls = CHI + ' – ' + OKC + ' 30/12 02:00';
    eq([w, j, faute, inconnu].map(x.dit), ['quel match : ' + ['Patrick Williams', 'Jalen Williams', 'Jaylin Williams'].map(y => q(y, bulls)).join(' ; '), 'quel match : ' + ['Jalen Williams', 'Jaylin Williams'].map(y => q(y, bulls)).join(' ; '),
      'faute : ' + q('Joel Embiid', nuit), 'attend, pas vu le 29'], 'trois joueurs de ce nom, deux coéquipiers, une faute de frappe, personne');
    eq([[w, j, faute, inconnu].map(y => x.vu(y)[0]), x.vu(jalen)], [['', '', '', ''], [bulls, 'won', 'Jalen Williams : 25 points']], 'rien n\'est relié sans être sûr');
    // Toucher un match : le joueur touché est écrit en entier, et le pari se règle au passage suivant.
    const lien = id => x.J.etat(x.de(id)).choix, k = lien(w).find(c => c.nom === 'Patrick Williams');
    eq([x.J.choisir(w, 0, 'as:basketball:999', 'Patrick Williams'), x.J.choisir(w, 0, k.e.id, 'Personne'), x.J.choisir(w, 1, k.e.id, k.nom), x.J.choisir('zz', 0, k.e.id, k.nom), x.J.choisir(inconnu, 0, k.e.id, '')], Array(5).fill(false));
    eq([x.J.choisir(w, 0, k.e.id, k.nom), x.J.choisir(faute, 0, lien(faute)[0].e.id, 'Joel Embiid'), x.J.choisir(w, 0, k.e.id, k.nom)], [true, true, false], 'une seule fois');
    await x.passe();
    eq([x.vu(w), x.vu(faute), x.de(faute).selections[0].mk.player], [[bulls, 'won', 'Patrick Williams : 12 points'], [nuit, 'won', 'Joel Embiid : 18 points'], 'Joel Embiid']);
    // Réglé à la main entre-temps : le site n'y touche plus.
    x.S.updateBet(j, { status: 'lost' }, { manual: true });
    eq([x.dit(j), x.J.reste([x.de(j)])], ['', false]);
  });

  essai('le match d\'un joueur : « Mohamed Salah » n\'est pas Mohamed Salah El Quelqu\'un ; « Dembélé » est celui qu\'on connaît', async () => {
    const foot = (a, b) => ({ v: 1, complet: true, buts: [a, b].flatMap((l, i) => l.filter(n => /Salah|Dembele/.test(n)).map(n => ({ m: 60, c: 'AB'[i], j: n, t: 'but', p: null }))), joueurs: [a, b].flatMap((l, i) => l.map(n => ({ n, c: 'AB'[i], min: 90, tit: 1, b: /Salah|Dembele/.test(n) ? 1 : 0, p: 0, t: 2, tc: 1, k: 0 }))), stats: null });
    const l = [match(1, '29/12 18:45', 'football', 'Liga Portugal', 'Casa Pia', 'Famalicão', foot(['Mohamed Salah El Boukammiri'], ['Rodrigo Pinheiro']), { fin: [1, 0] }),
      match(2, '29/12 20:45', 'football', 'Championship', 'Swansea', 'Queens Park Rangers', foot(['Joel Ward'], ['Karamoko Dembele']), { fin: [0, 1] })];
    const x = scene(l, '29/12 12:00'), but = n => x.noter({ type: 'p_goal', player: n }, { sport: 'Football' }), a = but('Mohamed Salah'), b = but('Dembélé'), c = but('Karamoko Dembélé');
    x.a('30/12 09:00');
    await x.passe();
    eq([x.vu(a), x.dit(a), x.vu(b), x.dit(b), x.vu(c).slice(1)], [['', 'pending'], 'attend, pas vu le 29', ['', 'pending'], 'attend, pas vu le 29', ['won', 'Karamoko Dembélé a marqué']]);
  });

  essai('le match d\'un joueur : deux matchs le même soir, un match reporté, une feuille qui tarde, une journée lue en partie', async () => {
    // Un double programme au baseball : le premier, ou le second ?
    const mlb = (id, h) => match(id, h, 'baseball', 'MLB', 'New York Yankees', 'Boston Red Sox', { joueurs: [{ n: 'Aaron Judge', e: 0, tit: 1, h: 2, hr: id - 1, ab: 4, k: 1 }, { n: 'Rafael Devers', e: 1, tit: 1, h: 1, hr: 0, ab: 4, k: 0 }] }, { fin: [5, 3] });
    const x = scene([mlb(1, '29/12 19:00'), mlb(2, '29/12 23:30')], '29/12 12:00'), a = x.noter({ type: 'p_hr', player: 'Aaron Judge' }, { sport: 'Baseball' });
    x.a('30/12 09:00');
    await x.passe();
    eq([x.vu(a)[0], x.dit(a)], ['', 'quel match : ' + ['19:00', '23:30'].map(h => 'Aaron Judge New York Yankees – Boston Red Sox 29 ' + h).join(' ; ')]);
    // Reporté, et son équipe rejoue le lendemain : lequel compte ? C'est au bookmaker de le dire.
    const y = scene(NBA({ 5: { st: 'r' } }), '29/12 23:10'), b = y.noter(points('Joel Embiid', 24.5));
    y.a('30/12 09:55');
    await y.passe();
    eq([y.vu(b)[0], y.dit(b)], ['', 'quel match : ' + q('Joel Embiid', nuit) + ' ; ' + q('Joel Embiid', demain)]);
    // La feuille du match n'est pas encore sortie : celle d'avant suffit à trouver son équipe, et le pari attend ses points.
    const z = scene(NBA({ 5: { paru: 6 } }), '29/12 23:10'), c = z.noter(points('Joel Embiid', 24.5));
    z.a('30/12 08:30');
    await z.passe();
    eq(z.vu(c), [nuit, 'pending']);
    z.a('30/12 13:00');
    await z.passe();
    eq(z.vu(c), [nuit, 'lost', 'Joel Embiid : 18 points']);
    // Une source n'a pas répondu : son match manque peut-être, rien n'est dit « introuvable ».
    let trous = ['basketball:2026-12-29', 'basketball:2026-12-30'];
    const sans5 = NBA().filter(e => e.id !== 5), v = scene(() => (trous.length ? sans5 : NBA()), '29/12 23:10', { plus: () => Object.assign({ heure: v.horloge.t, trous }, TOUT) }), d = v.noter(points('Zach LaVine', 14.5), { eventDate: jour('29/12') });
    v.a('30/12 09:55');
    await v.passe();
    eq([v.vu(d)[0], v.dit(d)], ['', 'attend']);
    trous = [];
    v.a('30/12 12:00');
    await v.passe();
    eq(v.vu(d), [nuit, 'won', 'Zach LaVine : 16 points']);
  });

  essai('le match d\'un joueur : introuvable après une semaine, « à vérifier » ; corrigé, il est cherché à nouveau', async () => {
    const x = scene(NBA(), '29/12 23:10'), a = x.noter(points('Nikola Jokic', 24.5)), b = x.noter(points('Nikola Jokic', 24.5), { eventDate: jour('30/12') });
    x.a('30/12 09:55');
    eq([(await x.passe()).perdus, x.dit(a), x.dit(b)], [0, 'attend, pas vu le 29', 'attend, pas vu le 29']);
    x.a('01/01 12:00');
    eq([(await x.passe()).perdus, x.vu(b), x.dit(a)], [1, ['', 'pending', '? introuvable'], 'attend, pas vu le 29'], 'sa date est passée ; sans date écrite, la semaine continue');
    x.a('07/01 09:00');
    eq([(await x.passe()).perdus, x.vu(a), x.dit(a)], [1, ['', 'pending', '? introuvable'], '']);
    eq([(await x.passe()).perdus, x.J.reste(x.S.state.bets)], [0, false], 'dit une fois');
    // Le nom corrigé (js/form.js enlève la remarque) : on repart.
    const c = x.S.updateBet(b, { eventDate: jour('29/12'), selections: [{ sport: 'Basketball', event: '', mk: points('Joel Embiid', 17.5), odds: 2, review: null }] });
    await x.passe();
    eq(x.vu(c.id || b), [nuit, 'won', 'Joel Embiid : 18 points']);
  });

  essai('le match d\'un joueur : foot, rugby, NHL, NFL, baseball, chacun avec ses feuilles', async () => {
    const F = { foot: { v: 1, complet: true, buts: [{ m: 30, c: 'A', j: 'O. Dembele', t: 'but', p: null }], joueurs: [['Ousmane Dembele', 'A', 1], ['Bradley Barcola', 'A', 0], ['Vitinha', 'A', 0], ['Florian Sotoca', 'B', 0]].map(([n, c, b]) => ({ n, c, min: 90, tit: 1, b, p: 0, t: 2, tc: 1, k: 0 })), stats: null },
      rugby: { complet: true, essais: [{ m: 12, per: 1, c: 'A', j: 'Antoine Dupont' }], joueurs: [{ n: 'Antoine Dupont', c: 'A', min: 80, tit: 1, e: 1, pts: 5 }, { n: 'Thomas Ramos', c: 'A', min: 80, tit: 1, e: 0, pts: 16 }, { n: 'Baptiste Serin', c: 'B', min: 60, tit: 1, e: 0, pts: 6 }] },
      nhl: { buts: [{ q: 1, m: 5, e: 0, en: 0, j: 'Connor McDavid', p: [] }], joueurs: [{ n: 'Connor McDavid', e: 0, min: 1, b: 1, p: 1, t: 4 }, { n: 'Leon Draisaitl', e: 0, min: 1, b: 0, p: 0, t: 2 }, { n: 'Nazem Kadri', e: 1, min: 1, b: 0, p: 0, t: 1 }] },
      nfl: { joueurs: [{ n: 'Patrick Mahomes', e: 0, min: 1, yp: 260, yc: 12, yr: 0, rec: 0, tdp: 2, td: 0, ta: 2 }, { n: 'Travis Kelce', e: 0, min: 1, yp: 0, yc: 0, yr: 71, rec: 6, tdp: 0, td: 1, ta: 0 }, { n: 'Josh Allen', e: 1, min: 1, yp: 190, yc: 40, yr: 0, rec: 0, tdp: 1, td: 0, ta: 1 }] },
      mlb: { joueurs: [{ n: 'Aaron Judge', e: 0, tit: 1, h: 2, hr: 1, ab: 4, k: 1 }, { n: 'Rafael Devers', e: 1, tit: 1, h: 0, hr: 0, ab: 4, k: 0 }] } };
    const deux = (id, j1, j2, slug, comp, a, b, f, fin) => [match(id, j1, slug, comp, b, a, slug === 'football' || slug === 'rugby' ? Object.assign({}, f, { joueurs: f.joueurs.map(p => Object.assign({}, p, { c: p.c === 'A' ? 'B' : 'A' })) }) : { joueurs: f.joueurs.map(p => Object.assign({}, p, { e: 1 - p.e })) }, { fin }), match(id + 1, j2, slug, comp, a, b, f, { fin })];
    const l = [].concat(deux(1, '20/12 21:00', '02/01 21:00', 'football', 'Ligue 1', 'Paris Saint-Germain', 'Lens', F.foot, [1, 0]), deux(3, '26/12 21:00', '02/01 21:05', 'rugby', 'Top 14', 'Toulouse', 'Toulon', F.rugby, [31, 6]),
      deux(5, '30/12 02:00', '02/01 03:00', 'hockey', 'NHL', 'Edmonton Oilers', 'Calgary Flames', F.nhl, [2, 1]), deux(7, '28/12 22:25', '02/01 22:25', 'football-us', 'NFL', 'Kansas City Chiefs', 'Buffalo Bills', F.nfl, [27, 20]), deux(9, '30/12 19:00', '02/01 19:00', 'baseball', 'MLB', 'New York Yankees', 'Boston Red Sox', F.mlb, [5, 3]));
    const x = scene(l, '01/01 18:00'), n = (sport, mk) => x.noter(mk, { sport });
    const ids = [n('Football', { type: 'p_goal', player: 'Dembélé' }), n('Football', { type: 'p_goal', player: 'Vitinha' }), n('Rugby', { type: 'p_try', player: 'Antoine Dupont' }), n('Rugby', { type: 'p_pts', player: 'Thomas Ramos', ou: 'over', line: 12.5 }), n('Hockey', { type: 'p_goal', player: 'McDavid' }),
      n('Football US', { type: 'p_passyd', player: 'Mahomes', ou: 'over', line: 249.5 }), n('Football US', { type: 'p_td', player: 'Travis Kelce' }), n('Baseball', { type: 'p_hr', player: 'Judge' })];
    x.a('02/01 12:00');
    await x.passe();
    eq(ids.map(i => x.vu(i)[0]), ['Paris Saint-Germain – Lens 02/01 21:00', 'Paris Saint-Germain – Lens 02/01 21:00', 'Toulouse – Toulon 02/01 21:05', 'Toulouse – Toulon 02/01 21:05', 'Edmonton Oilers – Calgary Flames 02/01 03:00',
      'Kansas City Chiefs – Buffalo Bills 02/01 22:25', 'Kansas City Chiefs – Buffalo Bills 02/01 22:25', 'New York Yankees – Boston Red Sox 02/01 19:00'], 'la dernière feuille : la semaine d\'avant, ou trois semaines si l\'équipe n\'a pas joué');
    x.a('03/01 12:00');
    await x.passe();
    eq(ids.map(i => x.vu(i).slice(1).join(' · ')), ['won · Ousmane Dembele a marqué', 'lost · Vitinha n\'a pas marqué', 'won · Antoine Dupont a marqué un essai', 'won · Thomas Ramos : 16 points', 'won · Connor McDavid a marqué',
      'won · Patrick Mahomes : 260 yards à la passe', 'won · Travis Kelce a marqué un touchdown', 'won · Aaron Judge a frappé un home run'].map((t, i) => t.replace('Ousmane Dembele', x.de(ids[0]).selections[0].mk.player)));
  });

  essai('le match d\'un joueur : la compétition écrite dit où chercher ; un texte qui dit une autre équipe fait douter', async () => {
    const euro = match(20, '29/12 20:45', 'basketball', 'Euroligue', 'Real Madrid', 'Paris Basketball', basket({ 'Tyrese Maxey Junior': 12, 'Mario Hezonja': 15 }, { 'Nadir Hifi': 21 }));
    const x = scene(NBA().concat(euro), '29/12 12:00'), n = (nom, l) => x.noter(points(nom, 10.5), l);
    const a = n('Joel Embiid', { comp: 'NBA' }), b = n('Joel Embiid', { event: 'NBA' }), c = n('Mario Hezonja', { comp: 'NBA' }), d = n('Mario Hezonja'), e = n('Joel Embiid', { event: 'match des Nets' }), f = n('Joel Embiid', { event: 'Joel Embiid' });
    x.a('30/12 09:55');
    await x.passe();
    eq([a, b, c, d, e, f].map(y => x.vu(y)[0] || x.dit(y)), [nuit, nuit, 'attend, pas vu le 29', 'Real Madrid – Paris Basketball 29/12 20:45', 'quel match : ' + q('Joel Embiid', nuit), nuit]);
  });

  essai('une équipe écrite seule, sans match ce jour-là : son match suivant ; au moindre doute, la question', async () => {
    const foot = (id, h, a, b, fin) => match(id, h, 'football', 'Ligue 1', a, b, { vide: true }, { fin });
    const l = [foot(1, '28/12 21:00', 'Lyon', 'Nantes', [1, 1]), foot(2, '31/12 21:00', 'Paris Saint-Germain', 'Lens', [2, 1]), foot(3, '31/12 19:00', 'Lyon', 'Nice', [0, 2]), foot(4, '04/01 21:00', 'Marseille', 'Rennes', [1, 0]),
      foot(5, '03/01 21:00', 'Paris Saint-Germain', 'Lille', [0, 0])];
    let trous = [];
    const x = scene(l, '29/12 18:00', { plus: () => Object.assign({ heure: x.horloge.t, trous }, TOUT) }), n = (event, o) => x.noter({ type: 'res', side: 'A' }, Object.assign({ sport: 'Football', event }, o));
    const psg = n('PSG'), lens = n('Lens'), lyon = n('Lyon'), om = n('OM'), coupe = n('PSG', { comp: 'Ligue des champions' });
    await x.passe();
    eq([psg, lens, lyon, om].map(x.dit), ['', '', 'quel match : ? Lyon – Nantes 28 21:00', ''], 'le lendemain n\'est pas encore connu ; Lyon a joué hier');
    x.a('31/12 09:00');
    trous = ['football:2026-12-30'];
    await x.passe();
    eq([psg, lens, lyon].map(y => x.vu(y)[0] || x.dit(y)), ['quel match : ? Paris Saint-Germain – Lens 31 21:00', 'quel match : ? Paris Saint-Germain – Lens 31 21:00', 'quel match : ? Lyon – Nantes 28 21:00 ; ? Lyon – Nice 31 19:00'], 'une journée lue en partie : on demande');
    trous = [];
    x.a('31/12 12:00');
    eq((await x.passe()).lies.length, 2);
    eq([psg, lens, lyon, coupe].map(y => x.vu(y)[0] || x.dit(y)), ['Paris Saint-Germain – Lens 31/12 21:00', 'Paris Saint-Germain – Lens 31/12 21:00', 'quel match : ? Lyon – Nantes 28 21:00 ; ? Lyon – Nice 31 19:00', 'quel match : ? Paris Saint-Germain – Lens 31 21:00']);
    assert.equal(x.J.choisir(lyon, 0, 'as:football:3', ''), true);
    x.a('05/01 09:00');
    await x.passe();
    eq([psg, lens, lyon].map(x.vu), [['Paris Saint-Germain – Lens 31/12 21:00', 'won', 'Paris Saint-Germain 2-1 Lens'], ['Paris Saint-Germain – Lens 31/12 21:00', 'lost', 'Paris Saint-Germain 2-1 Lens'], ['Lyon – Nice 31/12 19:00', 'lost', 'Lyon 0-2 Nice']], 'le deuxième camp reste celui qui a été choisi');
    assert.equal(x.dit(om), 'quel match : ? Marseille – Rennes 04 21:00', 'six jours après la saisie : on demande');
  });

  essai('le match d\'un joueur : un samedi de foot, peu de demandes ; les feuilles lues restent sur l\'appareil', async () => {
    const equipe = i => 'Club ' + String.fromCharCode(65 + i % 26) + (i > 25 ? String.fromCharCode(65 + Math.floor(i / 26)) : '') + 'x', gens = i => Array.from({ length: 14 }, (y, k) => 'Prénom' + i + ' Joueur' + i + '-' + k);
    const f = i => ({ v: 1, complet: true, buts: [2 * i, 2 * i + 1].map((e, c) => ({ m: 50 + c, c: 'AB'[c], j: gens(e)[3], t: 'but', p: null })), joueurs: [2 * i, 2 * i + 1].flatMap((e, c) => gens(e).map((n, k) => ({ n, c: 'AB'[c], min: 90, tit: 1, b: k === 3 ? 1 : 0, p: 0, t: 1, tc: 1, k: 0 }))), stats: null });
    const l = Array.from({ length: 90 }, (y, i) => match(i + 1, '02/01 ' + (i % 2 ? '16:00' : '18:30'), 'football', 'Ligue 1', equipe(2 * i), equipe(2 * i + 1), f(i), { fin: [1, 1] }));
    const suite = async (ls, quota) => {
      const x = scene(l, '02/01 11:00', { quota });
      (ls || []).forEach((v, k) => x.ls.set(k, v));
      const a = x.noter({ type: 'p_goal', player: 'Prénom170 Joueur170-3' }, { sport: 'Football' }), b = x.noter({ type: 'p_goal', player: 'Personne Dutout' }, { sport: 'Football' });
      x.a('03/01 12:00');
      await x.passe();
      return { x, a, b, feuilles: x.lus.reduce((n, y) => n + y.details.length, 0), demandes: x.lus.length, max: Math.max(...x.lus.map(y => y.details.length)) };
    };
    const un = await suite();
    eq([un.x.vu(un.a).slice(1), un.x.dit(un.b)], [['won', 'Prénom170 Joueur170-3 a marqué'], 'attend, pas vu le 02']);
    assert.ok(un.feuilles <= 92 && un.demandes <= 8 && un.max <= 40, [un.feuilles, un.demandes, un.max].join(' / '));
    // Le lendemain, l'outil rouvert : seule la feuille de son match est relue, pour le règlement.
    const g = new Map([['bk_feuilles_v1', un.x.ls.get('bk_feuilles_v1')]]), deux = await suite(g);
    eq([deux.x.vu(deux.a).slice(1), deux.x.dit(deux.b), deux.feuilles], [un.x.vu(un.a).slice(1), 'attend, pas vu le 02', 1]);
    assert.ok(!/bk_|mise|stake|pari/.test(un.x.ls.get('bk_feuilles_v1')), 'des noms, rien des paris');
    // Mémoire de l'appareil pleine : les paris d'abord, les feuilles s'en vont ; et une mémoire abîmée se relit.
    const plein = await suite(null, 9000), abime = await suite(new Map([['bk_feuilles_v1', '{"football:1":[']]));
    eq([plein.x.vu(plein.a)[1], plein.x.ls.has('bk_feuilles_v1'), abime.x.vu(abime.a)[1]], ['won', false, 'won']);
  });

  essai('le match d\'un joueur : serveur en panne, serveur d\'avant, pas de compte : rien ne casse, rien n\'est promis', async () => {
    let panne = true;
    const x = scene(NBA(), '29/12 23:10', { panne: () => panne }), a = x.noter(points('Joel Embiid', 24.5));
    x.a('30/12 09:55');
    const r = await x.J.passer();
    eq([r, x.vu(a), x.dit(a)], [{ lies: [], perdus: 0 }, ['', 'pending'], 'attend']);
    panne = false;
    x.a('30/12 10:05');
    await x.passe();
    eq(x.vu(a)[1], 'lost');
    // Un serveur qui ne donne pas les feuilles entières : on ne cherche pas, et on ne le promet pas.
    const y = scene(NBA(), '29/12 23:10', { plus: () => ({ heure: y.horloge.t, detail: true }) });
    Object.assign(y.S.access, { joueurs: false });
    const b = y.noter(points('Joel Embiid', 24.5));
    y.a('30/12 09:55');
    eq([(await y.J.passer()).lies, y.lus.length, y.dit(b), y.L.promet(y.de(b).selections[0], y.de(b)), y.L.possible(y.de(b))], [[], 0, '', false, false]);
    // Sans compte : rien ne part, mais un compte gratuit le règlerait.
    const z = scene(NBA(), '29/12 23:10'), c = z.noter(points('Joel Embiid', 24.5));
    eq([z.L.promet(z.de(c).selections[0], z.de(c)), z.L.possible(z.de(c)), z.L.sansAdversaire(z.de(c)), z.L.avecCompte(z.de(c))], [true, true, false, false]);
    z.BK.Auth.user = null; z.BK.Caps = { account: false };
    z.a('30/12 09:55');
    eq([(await z.J.passer()).lies, z.lus.length, z.dit(c), z.L.avecCompte(z.de(c))], [[], 0, '', true]);
    // Trop vieux pour le serveur : plus cherché.
    const v = scene(NBA(), '30/12 12:00'), d = v.noter(points('Joel Embiid', 24.5), { eventDate: '2026-10-20' });
    eq([v.J.reste([v.de(d)]), v.dit(d)], [false, '']);
  });

  essai('un pari sur un joueur écrit en toutes lettres : le même que par le menu ; une équipe n\'est pas un joueur', async () => {
    const x = scene(NBA(), '29/12 23:10'), S = x.S;
    const lu = (sport, o) => { const s = S.normalizeBet({ stake: 5, selections: [Object.assign({ sport, odds: 2 }, o)] }).selections[0]; return s.mk ? s.mk.type + (s.mk.player ? ' ' + s.mk.player : '') + (s.mk.line ? ' ' + s.mk.ou + ' ' + s.mk.line : '') : null; };
    const texte = (sport, pick, event) => lu(sport, { event: event || '', pick }), menu = (sport, player, t) => lu(sport, { event: '', mk: { type: 'p_other', player, texte: t } });
    eq([texte('Basketball', 'Joel Embiid : plus de 24,5 points'), menu('Basketball', 'Joel Embiid', 'plus de 24,5 points'), texte('Football', 'Mbappé buteur'), texte('Rugby', 'Dupont marque un essai'), menu('Football', 'Kylian Mbappé', 'but'), menu('Football US', 'Travis Kelce', 'touchdown')],
      ['p_pts Joel Embiid over 24.5', 'p_pts Joel Embiid over 24.5', 'p_goal Mbappé', 'p_try Dupont', 'p_goal Kylian Mbappé', 'p_td Travis Kelce']);
    const libres = [['Basketball', 'Lakers : plus de 110,5 points'], ['Basketball', 'Plus de 220,5'], ['Football', 'PSG gagne la Ligue 1'], ['Football', 'PSG plus de 2,5 buts'], ['Football', 'Marseille buteur'], ['Basketball', 'Embiid + Maxey plus de 50,5 points'], ['Rugby', 'France plus de 80,5 points'], ['Football', 'Prochain but', 'Lyon - Lille']];
    libres.forEach(l => assert.ok(/^(null|other)$/.test(String(texte(...l))), l.join(' | ') + ' → ' + texte(...l)));
    assert.equal(menu('Football', 'Kylian Mbappé', 'plus de 1,5 faute'), 'p_other Kylian Mbappé');
    // Noté quand le site ne comprenait pas encore un pari raconté (js/phrase.js) : relu de la même façon. Le contraire, ou plus que le pari : jamais.
    eq(['va marquer', 'qui marque', 'met un but', 'met un doublé', 'prend un jaune', 'donne une passe décisive'].map(t => menu('Football', 'Ousmane Dembélé', t)), ['p_goal', 'p_goal', 'p_goal', 'p_goals2', 'p_card', 'p_assist'].map(t => t + ' Ousmane Dembélé'));
    eq(['met plus de 24,5 points', 'fait un triple double'].map(t => menu('Basketball', 'Joel Embiid', t)), ['p_pts Joel Embiid over 24.5', 'p_tdbl Joel Embiid']);
    ['ne va pas marquer', 'va pas marquer', 'marque sur penalty', 'va marquer et PSG gagne', 'marque en 2e mi-temps', 'marque le dernier but'].forEach(t => assert.equal(menu('Football', 'Ousmane Dembélé', t), 'p_other Ousmane Dembélé', t));
    // Dans la case du match : tout le pari, ou le joueur seul. Le match reste à trouver, la case se vide.
    const dans = (sport, event, o) => { const s = S.normalizeBet({ stake: 5, selections: [Object.assign({ sport, event, odds: 2 }, o)] }).selections[0]; return (s.mk ? s.mk.type + (s.mk.player ? ' ' + s.mk.player : '') + (s.mk.line ? ' ' + s.mk.ou + ' ' + s.mk.line : '') : 'texte') + ' | ' + s.event; };
    const points = 'p_pts Joel Embiid over 24.5 | ', total = line => ({ mk: { type: 'total', ou: 'over', line } });
    [['Joel Embiid : plus de 24,5 points', {}], ['Joel Embiid - plus de 24,5 points', {}], ['Joel Embiid', { pick: 'plus de 24,5 points' }], ['Joel Embiid', { market: 'Points', pick: 'Plus de 24,5' }], ['Joel Embiid', total(24.5)]].forEach(c => assert.equal(dans('Basketball', c[0], c[1]), points, JSON.stringify(c)));
    eq([dans('Football', 'Mohamed Salah', { market: 'Buteur' }), dans('Baseball', 'Aaron Judge', { pick: 'home run' })], ['p_goal Mohamed Salah | ', 'p_hr Aaron Judge | ']);
    // Une équipe, deux noms, un vainqueur, le tennis : tels quels.
    eq([dans('Basketball', 'Lakers', total(110.5)), dans('Basketball', 'Philadelphie', total(24.5)), dans('Basketball', 'Lakers', { pick: 'plus de 24,5 points' }), dans('Football', 'PSG - Lyon', {}), dans('Football', 'Mbappé - Haaland', {}), dans('Football', 'Real Madrid - Barcelone : Mbappé buteur', {}), dans('Football', 'Rodrygo', { pick: 'gagne' }), dans('Tennis', 'Sinner', total(22.5))],
      ['total over 110.5 | Lakers', 'total over 24.5 | Philadelphie', 'texte | Lakers', 'texte | PSG - Lyon', 'texte | Mbappé - Haaland', 'texte | Real Madrid - Barcelone : Mbappé buteur', 'texte | Rodrygo', 'total over 22.5 | Sinner']);
    // Déjà réglé : son texte ne change plus.
    assert.equal(S.normalizeBet({ stake: 5, status: 'won', selections: [{ sport: 'Football', event: '', mk: { type: 'p_other', player: 'Kylian Mbappé', texte: 'but' }, odds: 2, result: 'won' }] }).selections[0].mk.type, 'p_other');
  });

  essai('un pari gardé en toutes lettres par une version d\'avant : relu à l\'ouverture, puis trouvé et réglé ; le reste n\'est pas touché', async () => {
    const brut = (id, s, o) => Object.assign({ v: 2, id, createdAt: '2026-12-29T22:10:00.000Z', updatedAt: '2026-12-29T22:10:00.000Z', betDate: '2026-12-29', eventDate: '2026-12-29', sport: 'Basketball', stake: 10, totalOdds: 2, status: 'pending', betType: 'simple', source: 'manual',
      selections: [].concat(s).map(y => Object.assign({ sport: 'Basketball', event: '', market: '', pick: '', odds: 2, mk: null, result: 'pending', mu: null, ev: null, settle: null, review: null }, y)) }, o);
    const T = 'Joel Embiid : plus de 24,5 points', lus = [brut('libre001', { market: 'Points', pick: T }), brut('libre002', { pick: T }), brut('libre003', { mk: { type: 'other' }, market: T, pick: T }), brut('libre004', { event: T }), brut('libre005', { mk: { type: 'p_other', player: 'Joel Embiid', texte: 'plus de 24,5 points' } }),
      brut('libre006', { mk: undefined, pick: T, review: { reason: 'libre', score: 'Sacramento Kings 85-128 Philadelphia 76ers' } }), brut('libre007', { event: 'Joel Embiid', mk: { type: 'total', ou: 'over', line: 24.5 }, market: 'Total de points', pick: 'Plus de 24,5 points' })], n = lus.length;
    const tels = [brut('reste001', { market: 'Autre', pick: 'Le plus beau dunk' }), brut('reste002', { pick: 'Lakers : plus de 110,5 points' }), brut('reste003', { mk: { type: 'p_other', player: 'Joel Embiid', texte: 'plus de 24,5 points' }, result: 'won' }, { status: 'won' }), brut('reste004', [{ pick: T, result: 'lost' }, { pick: 'Un dunk' }]),
      { id: 'abime001', status: 'pending', selections: [null, { pick: 12 }] }, { id: 'abime002', status: 'pending' }];
    const avant = JSON.stringify(tels), x = scene(NBA(), '30/12 09:55');
    x.ls.set('bk_device_v2', JSON.stringify({ settings: { initialBankroll: 100, initialized: true }, bets: lus.concat(tels), mvts: [], meta: {} }));
    x.S.boot(null);
    Object.assign(x.S.access, { scores: ['Basketball'], detail: true, joueurs: true, sans: {} });
    eq(lus.map(b => { const s = x.de(b.id).selections[0]; return [s.mk.type, s.mk.player, s.mk.line, s.review]; }), Array(n).fill(['p_pts', 'Joel Embiid', 24.5, null]));
    assert.equal(JSON.stringify(x.S.state.bets.slice(n)), avant, 'ce qu\'on ne sait pas lire, ce qui est réglé, ce qui est abîmé : tel quel');
    x.S.state.bets = x.S.state.bets.slice(0, n + 4);
    await x.passe();
    eq(lus.map(b => x.vu(b.id)), Array(n).fill([nuit, 'lost', 'Joel Embiid : 18 points']));
    const garde = JSON.parse(x.ls.get('bk_device_v2')).bets.find(b => b.id === 'libre002');
    eq([garde.status, garde.selections[0].mk.type, garde.selections[0].settle.score], ['lost', 'p_pts', 'Joel Embiid : 18 points']);
    // Avec son match écrit, pareil : un marché que cette version sait lire.
    x.ls.set('bk_device_v2', JSON.stringify({ settings: {}, bets: [brut('match001', { sport: 'Football', event: 'Lyon - Lille', market: 'Nombre de buts', pick: 'Plus de 2,5' }, { sport: 'Football' })], mvts: [], meta: {} }));
    x.S.boot(null);
    eq([x.de('match001').selections[0].mk.type, x.de('match001').selections[0].mk.line], ['total', 2.5]);
  });

  /**
   * Ce que le ticket rapide lit : « Basketball p_pts Joel Embiid over 24.5 » par pari, le match devant s'il est dit, « texte » si rien n'est réglable.
   * jour : [[sport, A, B], …] les matchs du programme, dont les noms sont lus aussi, comme à l'écran.
   */
  function phrase(jour) {
    const { BK } = scene(NBA(), '30/12 09:00');
    const ms = (jour || []).map(([sport, a, b]) => ({ sport, a, b, comp: '', start: le('30/12 21:00'), day: '2026-12-30', done: false }));
    const camps = [].concat(...ms.map(m => ['A', 'B'].map(c => ({ nom: c === 'A' ? m.a : m.b, sport: m.sport, genre: 'camp', rang: 0, match: m, camp: c }))));
    const O = { noms: BK.Noms.index(camps), matchs: ms, comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: 10, bankroll: 1000, auj: '2026-12-30', now: le('30/12 09:00') };
    const lignes = t => ((BK.Phrase.lire(t, O) || {}).lignes || []).map(s => ({ match: [s.nomA, s.nomB].filter(Boolean).join(' - '), pari: s.mk ? [s.sport, s.mk.type, s.mk.player].filter(Boolean).join(' ') + (s.mk.line ? ' ' + s.mk.ou + ' ' + s.mk.line : '') : 'texte' }));
    return { lire: t => lignes(t).map(l => l.pari).join(' + ') || 'rien', entier: t => lignes(t).map(l => (l.match ? l.match + ' : ' : '') + l.pari).join(' + ') || 'rien' };
  }
  essai('un joueur écrit avec son prénom : lui, pas un autre du même nom ou du même prénom ; le sport est celui du pari', () => {
    const { lire } = phrase();
    const points = ' plus de 14,5 points 10€ à 1,90', lui = (dit, nom) => assert.equal(lire(dit + points), 'Basketball p_pts ' + (nom || dit) + ' over 14.5', dit), buteur = (dit, nom) => assert.equal(lire(dit + ' buteur 10€ à 3'), 'Football p_goal ' + (nom || dit), dit);
    // Ni Zach LaVine, ni Anthony Edwards, ni Nikola Jokic, ni De'Aaron Fox, ni Mark Williams (snooker), ni Josh Allen (NFL). « Ace », « Max », « Kelly » : des prénoms.
    ['Zach Collins', 'Carsen Edwards', 'Nikola Topic', 'Aaron Gordon', 'Bronny James', 'Jalen Williams', 'Patrick Williams', 'Grayson Allen', 'Harrison Barnes', 'Nigel Williams-Goss', 'Moritz Wagner', 'AJ Green', 'T.J. McConnell',
      'Ace Bailey', 'Max Christie', 'Kelly Oubre Jr.'].forEach(n => lui(n));
    lui('zach collins', 'Zach Collins');
    // Un nom de famille que le site connaît ailleurs : ni du snooker, ni du MMA, ni Wolfsburg.
    ['Williams', 'Johnson', 'Allen', 'Wolf'].forEach(n => lui(n));
    // Celui qu'on connaît, même abrégé ou mal écrit.
    [['Alex Sarr', 'Alexandre Sarr'], ['Giannis Antetokumpo', 'Giannis Antetokounmpo'], ['Embid', 'Joel Embiid'], ['joel embiid', 'Joel Embiid'], ['Ball', 'LaMelo Ball']].forEach(l => lui(...l));
    [['Kilian Mbappé', 'Kylian Mbappé'], ['Halland', 'Erling Haaland'], ['Porro', 'Pedro Porro'], ['Kean', 'Moise Kean'], ['Koné'], ['Kone', 'Koné'], ['Manu Koné'], ['De Bruyne', 'Kevin De Bruyne'], ['Harry Wilson'], ['Sam Greenwood'], ['Karamoko Dembélé'], ['Max Kilman'], ['Ben Davies'],
      ['José Sá'], ['Micky van de Ven'], ['van de Ven'], ['Antonio']].forEach(l => buteur(...l));
    // Avec son match, ou son équipe.
    eq([lire('Suns - Lakers : Zach Collins plus de 14,5 points'), lire('Tottenham - Arsenal : Porro buteur'), lire('Tottenham - Arsenal : Micky van de Ven buteur'), lire('Thunder Williams plus de 14,5 points')],
      ['Basketball p_pts Zach Collins over 14.5', 'Football p_goal Pedro Porro', 'Football p_goal Micky van de Ven', 'Basketball p_pts Williams over 14.5']);
    // Ce qui se compte autrement.
    eq([lire('Tim Hardaway Jr plus de 2,5 paniers à 3 points'), lire('Chris Paul plus de 7,5 passes'), lire('Points + Rebonds + Passes de Victor Wembanyama plus de 39,5'), lire('Dillon Mitchell plus de 7,5 rebonds')],
      ['Basketball p_3pt Tim Hardaway Jr over 2.5', 'Basketball p_ast Chris Paul over 7.5', 'Basketball p_pra Victor Wembanyama over 39.5', 'Basketball p_reb Dillon Mitchell over 7.5']);
    // Une équipe reste une équipe, un duel de tennis un duel, et « joueur », « course » ne sont personne.
    eq([lire('Lakers plus de 110,5 points'), lire('Toulonn plus de 20,5 points'), lire('Sinner plus de 10,5 aces'), lire('Sinner - Fritz : Fritz gagne'), lire('Gane gagne aux points')], ['Basketball team_total over 110.5', 'Rugby total over 20.5', 'Tennis serv_player over 10.5', 'Tennis winner', 'MMA fight_end']);
    ['Lakers plus de 12,5 paniers à 3 points', 'joueur 25+ points', 'course à 20 points', 'Points + Rebonds + Passes'].forEach(t => assert.match(lire(t), /^(?:rien|texte)$/, t));
    // Un nom composé n'est pas l'une de ses moitiés ; « White » n'est ni Derrick White ni les White Sox avec un autre prénom. « Clermont-Ferrand » est un club.
    eq([lire('Murray-Boyles plus de 14,5 points'), lire('Gilgeous-Alexander plus de 30,5 points'), lire('Coby White plus de 20,5 points'), lire('White plus de 14,5 points'), lire('Morgan Gibbs-White passeur'), lire('Clermont-Ferrand plus de 20,5 points'), lire('White Sox - Yankees : White Sox gagne')],
      ['Basketball p_pts Murray-Boyles over 14.5', 'Basketball p_pts Shai Gilgeous-Alexander over 30.5', 'Basketball p_pts Coby White over 20.5', 'Basketball p_pts Derrick White over 14.5', 'Football p_assist Morgan Gibbs-White', 'Rugby total over 20.5', 'Baseball winner']);
    // Une équipe mal écrite à côté d'un joueur connu reste une équipe ; « black list » n'est personne.
    eq([lire('Mbappé buteur Marseile'), lire('black list'), lire('Dort gagne'), lire('Montréal - Dallas : Lane Hutson plus de 0,5 point')], ['Football p_goal Kylian Mbappé', 'rien', 'Football res', 'Hockey p_pts Lane Hutson over 0.5']);
  });

  essai('pari sur un joueur dit en trois mots : « Embiid 25+ », « Trossard but », « Woki essai » ; « Sixers - Kings » ; un total à deux reste un seul pari', () => {
    const { lire, entier } = phrase();
    // Sans dire quoi, à partir de 16 : des points. En dessous, ce pourrait être ses rebonds ; au-delà de 45, les trois ensemble.
    ['Joel Embiid plus de 24,5', 'Embiid + de 24,5', 'Embiid 25+', 'Embiid : plus de 24,5', 'Embiid over 24,5 10€ à 2,32', 'Embiid 25 ou plus'].forEach(t => assert.equal(lire(t), 'Basketball p_pts Joel Embiid over 24.5', t));
    eq([lire('Embiid moins de 24,5'), lire('Embiid 25'), lire('Gobert plus de 12,5'), lire('Jokic plus de 50,5'), lire('Lakers plus de 24,5')],
      ['Basketball p_pts Joel Embiid under 24.5', 'Basketball p_other Joel Embiid', 'Basketball p_other Rudy Gobert', 'Basketball p_other Nikola Jokic', 'texte']);
    // Un joueur que le site ne connaît pas, un seul but ou un seul essai, rien d'autre : le sien.
    eq([lire('Trossard but 10€ à 3'), lire('un but de Merino'), lire('Joshua Zirkzee but'), lire('Woki essai 10€ à 4'), lire('Fernandez essai'), entier('Arsenal - Chelsea : Trossard but'), entier('Trossard but, Arsenal - Chelsea'), entier('Toulouse - Bordeaux : Woki essai'),
      lire('PSG gagne et Trossard but'), lire('Mbappé et Trossard but')],
      ['Football p_goal Trossard', 'Football p_goal Merino', 'Football p_goal Joshua Zirkzee', 'Rugby p_try Woki', 'Rugby p_try Fernandez', 'Arsenal - Chelsea : Football p_goal Trossard', 'Arsenal - Chelsea : Football p_goal Trossard', 'Toulouse - Bordeaux-Bègles : Rugby p_try Woki',
        'Football res + Football p_goal Trossard', 'Football p_goal Kylian Mbappé + Football p_goal Trossard']);
    ['Aucun but dans le match', 'Arsenal - Trifouilly but', '1er but Trossard', 'But en 1re mi-temps', 'Essai gratuit', 'Arsenal but'].forEach(t => assert.doesNotMatch(lire(t), /p_/, t));
    // « Kings », « Magic », « Jazz », « Wolves » : une équipe à côté d'un nom de leur ligue ; Wolverhampton reste Wolverhampton.
    eq([entier('Sixers - Kings : Embiid plus de 24,5 points'), entier('Kings - Sixers : Embiid 25+'), entier('Oilers - Kings : McDavid plus de 1,5 points'), entier('Thunder - Wolves : SGA plus de 30,5 points'), entier('Magic - Jazz : Magic gagne'), entier('Wolves - Kings : Kings gagne'), entier('Wolves - Arsenal : Arsenal gagne')],
      ['Philadelphia 76ers - Sacramento Kings : Basketball p_pts Joel Embiid over 24.5', 'Sacramento Kings - Philadelphia 76ers : Basketball p_pts Joel Embiid over 24.5', 'Edmonton Oilers - Los Angeles Kings : Hockey p_pts Connor McDavid over 1.5',
        'Oklahoma City Thunder - Minnesota Timberwolves : Basketball p_pts Shai Gilgeous-Alexander over 30.5', 'Orlando Magic - Utah Jazz : Basketball winner', 'Minnesota Timberwolves - Sacramento Kings : Basketball winner', 'Wolverhampton - Arsenal : Football res']);
    // Toutes les affiches de ces deux ligues dites par leurs surnoms ; pareil quand le programme du jour redit ces noms.
    const NBA30 = 'Hawks|Celtics|Nets|Hornets|Bulls|Cavs|Mavs|Nuggets|Pistons|Warriors|Rockets|Pacers|Clippers|Lakers|Grizzlies|Heat|Bucks|Wolves|Pelicans|Knicks|Thunder|Magic|Sixers|Suns|Blazers|Kings|Spurs|Raptors|Jazz|Wizards'.split('|');
    const NHL = 'Ducks|Bruins|Sabres|Flames|Hurricanes|Blackhawks|Avalanche|Stars|Oilers|Kings|Wild|Canadiens|Predators|Devils|Islanders|Rangers|Senators|Flyers|Penguins|Sharks|Kraken|Blues|Lightning|Canucks|Capitals|Jets'.split('|');
    const jour = phrase([['Basketball', 'Sacramento Kings', 'Philadelphia 76ers'], ['Basketball', 'Orlando Magic', 'Minnesota Timberwolves'], ['Hockey', 'Los Angeles Kings', 'Dallas Stars'], ['Football', 'Wolverhampton', 'Arsenal']]);
    [['Basketball', NBA30], ['Hockey', NHL]].forEach(([sport, l]) => [entier, jour.entier].forEach(dit => {
      eq(l.map((a, i) => { const b = l[(i + 7) % l.length], r = dit(a + ' - ' + b); return new RegExp('^\\S.* - \\S.* : ' + sport + ' ').test(r) ? null : a + ' - ' + b + ' → ' + r; }).filter(Boolean), []);
      ['Kings', 'Magic', 'Jazz', 'Wolves', 'Wild', 'Stars', 'Blues'].filter(n => l.includes(n)).forEach(a => eq(l.filter(b => b !== a && !new RegExp(' : ' + sport + ' ').test(dit(a + ' - ' + b))), [], a));
    }));
    eq([jour.entier('Sixers - Kings : Embiid 25+'), jour.entier('Kings - Stars'), jour.entier('Wolves - Arsenal : Wolves gagne'), jour.entier('Wolves - Magic : Magic gagne')],
      ['Sacramento Kings - Philadelphia 76ers : Basketball p_pts Joel Embiid over 24.5', 'Los Angeles Kings - Dallas Stars : Hockey res', 'Wolverhampton - Arsenal : Football res', 'Orlando Magic - Minnesota Timberwolves : Basketball winner']);
    // Leur total à tous les deux : un seul pari, à la main. « et » : chacun le sien, sauf un nombre que personne ne promet à chacun.
    ['Embiid + Maxey plus de 50,5 points', 'Embiid et Maxey plus de 50,5 points', 'Embiid + Maxey : 51+ points', 'Embiid + Maxey + George plus de 70,5 points', 'Jokic + Murray plus de 20,5 rebonds', 'Points Embiid + points Maxey plus de 50,5'].forEach(t => assert.equal(lire(t), 'texte', t));
    eq([lire('Curry et Durant plus de 20,5 points'), lire('Embiid plus de 24,5 points + Maxey plus de 20,5 points'), lire('Mbappé + Haaland buteurs')],
      ['Basketball p_pts Stephen Curry over 20.5 + Basketball p_pts Kevin Durant over 20.5', 'Basketball p_pts Joel Embiid over 24.5 + Basketball p_pts Tyrese Maxey over 20.5', 'Football p_goal Kylian Mbappé + Football p_goal Erling Haaland']);
  });

  essai('paris sur un joueur dits court : « Mbappé but », « Dupont 1 essai », « plus de 0,5 but » ; pas pour une équipe', () => {
    const x = scene([], '29/12 23:10'), M = x.M, lire = (sport, t, a, b) => { const mk = M.parsePlayer('', t, a || '', b || '', sport); return mk ? mk.type + ' ' + mk.player : null; };
    const oui = { Football: { 'Mbappé but': 'p_goal Mbappé', 'Mbappé : un but': 'p_goal Mbappé', '1 but Mbappé': 'p_goal Mbappé', 'Mbappé 1+ but': 'p_goal Mbappé', 'Mbappé au moins un but': 'p_goal Mbappé', 'Mbappé 1 but ou plus': 'p_goal Mbappé', 'Mbappé plus de 0,5 but': 'p_goal Mbappé', 'Mbappé +0,5 but': 'p_goal Mbappé', 'Mbappé but à tout moment': 'p_goal Mbappé', 'Mbappé but en 1ère mi-temps': 'p_goalh1 Mbappé',
      'Mbappé plus de 1,5 but': 'p_goals2 Mbappé', 'Mbappé 1er but': 'p_first Mbappé', 'Mbappé passe décisive': 'p_assist Mbappé', 'Mbappé plus de 0,5 passe décisive': 'p_assist Mbappé', 'Mbappé but ou passe décisive': 'p_goalassist Mbappé', 'Mbappé carton jaune': 'p_card Mbappé', 'Joshua Zirkzee but': 'p_goal Joshua Zirkzee' },
      Rugby: { 'Dupont essai': 'p_try Dupont', 'Dupont 1 essai': 'p_try Dupont', 'Dupont plus de 0,5 essai': 'p_try Dupont', 'Dupont plus de 1,5 essai': 'p_try2 Dupont', 'Dupont premier essai': 'p_try1 Dupont' },
      'Football US': { 'Kelce touchdown': 'p_td Kelce', 'Kelce TD': 'p_td Kelce', 'Kelce plus de 0,5 TD': 'p_td Kelce', 'Kelce plus de 1,5 touchdown': 'p_td2 Kelce' }, Hockey: { 'McDavid but': 'p_goal McDavid', 'McDavid plus de 0,5 but': 'p_goal McDavid' },
      Baseball: { 'Judge home run': 'p_hr Judge', 'Judge 1 home run': 'p_hr Judge', 'Judge plus de 0,5 home run': 'p_hr Judge' } };
    Object.keys(oui).forEach(s => Object.keys(oui[s]).forEach(t => assert.equal(lire(s, t), oui[s][t], s + ' : ' + t)));
    const non = { Football: ['Mbappé pas de but', 'Mbappé 0 but', 'Mbappé moins de 0,5 but', 'Mbappé dernier but', 'Mbappé 3 buts', 'Mbappé plus de 2,5 buts', 'Mbappé but de la tête', 'Mbappé but en 2ème mi-temps', 'Mbappé but et passe décisive', 'Mbappé 1 but exactement', 'Mbappé carton rouge',
      'PSG but', 'PSG plus de 0,5 but', 'Kairat plus de 0,5 but', 'Prochain but', 'Temps du 1er but', 'But rapide', 'zirkzee but', 'Marseille premier but', 'Plus de 0,5 but'], Rugby: ['Toulouse plus de 1,5 essai', 'Toulouse essai', 'Premier essai'], 'Football US': ['Chiefs plus de 1,5 touchdown', 'Mahomes 2 TD à la passe', 'Plus de 4,5 touchdowns'],
      Handball: ['Prandi but'], Baseball: ['Yankees plus de 0,5 home run', 'Judge 2 home runs'] };
    Object.keys(non).forEach(s => non[s].forEach(t => assert.equal(lire(s, t), null, s + ' : ' + t)));
    eq([lire('Football', 'OM plus de 0,5 but', 'Marseille', 'Lens'), lire('Football', 'Mbappé but', 'Real Madrid', 'Betis'), M.parsePlayer('', 'Mahomes plus de 1,5 touchdown à la passe', '', '', 'Football US').line], [null, 'p_goal Mbappé', 1.5]);
  });
};
