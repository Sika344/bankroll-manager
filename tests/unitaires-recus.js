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
const { TEXTES, PARIS, FACONS, dire } = require('./recus');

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
