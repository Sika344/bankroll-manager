/* ══════════════════════════════════════════════════════════════════════════
   Essais du transfert d'un historique venu d'ailleurs : lire le fichier
   (js/tableau.js), comprendre ses colonnes (js/colonnes.js) et ses intitulés
   (js/titres.js), en faire des paris (js/import.js), les enregistrer d'un
   geste et pouvoir revenir en arrière (js/transfert.js, js/store.js).
   Chargé par tests/unitaires.js, qui prête ses outils.

   Tous ces fichiers sont inventés : ils reprennent des façons d'écrire vues
   dans des tableurs et décrites par les sites, pas l'export d'une appli.
   tests/fichiers/suivi.xls et .ods : un classeur inventé lui aussi (un onglet
   par mois, un bilan), enregistré par LibreOffice.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const fs = require('fs'), path = require('path');

/** Chaque forme : le fichier, puis ses paris « jour statut cote mise profit ». */
const FORMES = {
  'codes W, L, R, C, HW, HL et CASH ; match et pari dans la même case': [`Date;Type;Sport;Label;Odds;Stake;State;Bookmaker;Closing;Cashout
2026-11-03 20:45;S;Football;PSG - Lyon : PSG;1.55;20;W;Winamax;1.50;
2026-11-05 21:00;S;Tennis;Sinner - Zverev : Sinner;1.80;10;L;Betclic;;
2026-11-07 21:00;S;Rugby;Toulouse - Castres : Toulouse -7.5;1.85;10;R;Unibet;;
2026-11-08 21:00;S;Football;Lens - Lille : Lens;2.10;10;C;Unibet;;
2026-11-09 21:00;S;Football;Nice - Brest : Nice -0.25;1.90;10;HW;Unibet;;
2026-11-10 21:00;S;Football;Metz - Nantes : Metz -0.25;1.90;10;HL;Unibet;;
2026-11-11 21:00;S;Football;Real - Barça : Real;2.50;10;CASH;Unibet;;14.5`,
    ['2026-11-03 won 1.55 20 +11', '2026-11-05 lost 1.8 10 -10', '2026-11-07 void 1.85 10 0', '2026-11-08 void 2.1 10 0', '2026-11-09 halfwon 1.9 10 +4.5', '2026-11-10 halflost 1.9 10 -5', '2026-11-11 cashout 2.5 10 +4.5'],
    ({ p, eq }) => eq(p.map(b => b.selections[0].mk.type), ['res', 'winner', 'hcp', 'res', 'hcp', 'hcp', 'res'], 'le marché est lu dans la case')],

  'SETTLED_WIN, amount, combiné écrit « A | B », heure de pose et de fin': [`bet_id,sportsbook,type,status,odds,amount,profit,time_placed,time_settled,bet_info,sports,leagues
a1,DraftKings,straight,SETTLED_WIN,1.91,10,9.1,11/03/2026 20:45:00 GMT,11/03/2026 23:45:00 GMT,Lakers -3.5 Lakers vs Celtics,Basketball,NBA
a2,FanDuel,straight,SETTLED_LOSS,2.5,10,-10,11/14/2026 20:45:00 GMT,11/14/2026 23:45:00 GMT,Over 2.5 Arsenal vs Chelsea,Soccer,EPL
a3,FanDuel,parlay,SETTLED_LOSS,6.2,5,-5,11/15/2026 20:45:00 GMT,11/15/2026 23:45:00 GMT,Lakers ML | Celtics ML,Basketball,NBA
a4,FanDuel,straight,SETTLED_VOID,1.9,5,0,11/16/2026 20:45:00 GMT,11/16/2026 23:45:00 GMT,Knicks ML Knicks vs Heat,Basketball,NBA`,
    ['2026-11-03 won 1.91 10 +9.1', '2026-11-14 lost 2.5 10 -10', '2026-11-15 lost 6.2 5 -5', '2026-11-16 void 1.9 5 0'],
    ({ p, eq }) => { eq(p.map(b => b.selections.length), [1, 1, 2, 1]); eq([p[0].selections[0].event, p[0].competition], ['Los Angeles Lakers - Boston Celtics', 'NBA']); }],

  '« amount » est le gain net, le pari est une phrase': [`date,status,stake,odds,amount,sport,book,bet_type,note
2026-11-03,won,10,1.9,9,Tennis,Winamax,single,Sinner bat Zverev
2026-11-04,lost,10,1.9,-10,Tennis,Winamax,single,Fils bat Ruud`,
    ['2026-11-03 won 1.9 10 +9', '2026-11-04 lost 1.9 10 -10'],
    ({ p, eq }) => eq(p.map(b => b.selections[0].event), ['Jannik Sinner - Alexander Zverev', 'Arthur Fils - Casper Ruud'])],

  '« Gain potentiel » n\'est pas un gain ; « Gagné ? » oui ou non': [`Date;Match;Pari;Cote;Mise;Gain potentiel;Gagné ?
03/11/2026;PSG - Lyon;PSG;1,55;20;31;oui
04/11/2026;Lens - Lille;Lens;2,10;10;21;non`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10']],

  'le gain potentiel écrit pour tous, même perdus': [`Date;Match;Pari;Cote;Mise;Résultat;Gains
03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné;31
04/11/2026;Lens - Lille;Lens;2,10;10;Perdu;21
05/11/2026;Nice - Brest;Nice;2,10;10;Perdu;21
06/11/2026;Nice - Metz;Nice;2,10;10;En cours;21`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 lost 2.1 10 -10', '2026-11-06 pending 2.1 10 0']],

  'mises en unités, profit en unités': [`Date;Match;Pari;Cote;Unités;Résultat;Profit (u)
03/11/2026;PSG - Lyon;PSG;1,55;2;G;1,1
04/11/2026;Lens - Lille;Lens;2,10;1;P;-1`, ['2026-11-03 won 1.55 50 +27.5', '2026-11-04 lost 2.1 25 -25'],
    ({ r, eq }) => eq([r.unites.u, r.unites.vaut, r.unites.lue, r.fichier.profit], ['u', 25, true, 2.5]), { vautDefaut: () => 25 }],

  'émojis': [`Date;Match;Pari;Cote;Mise;Résultat
03/11/2026;PSG - Lyon;PSG;1,55;2;✅
04/11/2026;Lens - Lille;Lens;2,10;1;❌
05/11/2026;Lens - Lille;Lens;2,10;1;♻️`, ['2026-11-03 won 1.55 2 +1.1', '2026-11-04 lost 2.1 1 -1', '2026-11-05 void 2.1 1 0']],

  'en espagnol': [`Fecha;Evento;Pronóstico;Cuota;Importe;Estado;Beneficio
03/11/2026;Real - Barça;Real;1,55;20;Ganada;11
04/11/2026;Sevilla - Betis;Betis;2,10;10;Perdida;-10`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10']],

  'des titres que personne ne connaît : les valeurs parlent': [`Quand;Quoi;C.;€;V/D;+/-
03/11/2026;Real - Barça : Real;1,55;20;V;11
04/11/2026;Sevilla - Betis : Betis;2,10;10;D;-10`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10']],

  'aucun titre': [`03/11/2026;PSG - Lyon;1,55;20;11
04/11/2026;Lens - Lille;2,10;10;-10
05/11/2026;Nice - Brest;1,90;10;9`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 won 1.9 10 +9'], ({ r }) => assert.equal(r.deduits, 3)],

  'dates en secondes depuis 1970': [`timestamp,event,selection,odds,stake,result
1793739600,PSG - Lyon,PSG,1.55,20,win
1793826000,Lens - Lille,Lens,2.10,10,loss`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10']],

  'la date écrite une fois par jour, sans année, un total en bas': [`Suivi 2026
Date;Match;Pari;Cote;Mise;Résultat;Gain
03/11;PSG - Lyon;PSG;1,55;20;Gagné;31
;Lens - Lille;Lens;2,10;10;Perdu;0
;Nice - Brest;Nul;3,20;5;Remboursé;5
04/11;Sinner - Zverev;Sinner;1,80;10;Gagné;18
05/11;;;;;;
Total;;;;45;;54`, ['2026-11-03 won 1.55 20 +11', '2026-11-03 lost 2.1 10 -10', '2026-11-03 void 3.2 5 0', '2026-11-04 won 1.8 10 +8'],
    ({ r, eq }) => eq([r.reprises, r.passees, r.sansAn, r.an, r.erreurs.length], [2, 2, 4, 2026, 0])],

  'un combiné, puis ses lignes dessous': [`Date;Match;Pari;Cote;Mise;Résultat;Profit
03/11/2026;Combiné 3;;5,40;10;Perdu;-10
;PSG - Lyon;PSG;1,55;;Gagné;
;Lens - Lille;Lens;2,10;;Perdu;
;Sinner - Zverev;Sinner;1,66;;Gagné;
04/11/2026;Nice - Brest;Nice;1,90;10;Gagné;9`, ['2026-11-03 lost 5.4 10 -10', '2026-11-04 won 1.9 10 +9'],
    ({ p, eq }) => eq(p[0].selections.map(s => [s.sport, s.odds, s.result]), [['Football', 1.55, 'won'], ['Football', 2.1, 'lost'], ['Tennis', 1.66, 'won']])],

  'un bénéfice de 0 quand c\'est perdu': [`Date;Match;Pari;Cote;Mise;Résultat;Bénéfice
03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné;11
04/11/2026;Lens - Lille;Lens;2,10;10;Perdu;0
05/11/2026;Nice - Brest;Nice;2,10;10;Perdu;0`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 lost 2.1 10 -10']],

  'une perte écrite sans son signe': [`Date;Match;Pari;Cote;Mise;Résultat;Profit
03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné;11
04/11/2026;Lens - Lille;Lens;2,30;10;Perdu;10
05/11/2026;Nice - Brest;Nice;2,60;10;Perdu;10`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.3 10 -10', '2026-11-05 lost 2.6 10 -10']],

  'cotes américaines, « Risk » et « To Win », P = push': [`Date,Matchup,Pick,Odds,Risk,To Win,W/L,Net
11/03/2026,Lakers @ Celtics,Lakers ML,-120,12,10,W,10
11/14/2026,Arsenal vs Chelsea,Over 2.5,150,10,15,L,-10
11/15/2026,Knicks vs Heat,Knicks -3.5,-110,11,10,W,10
11/16/2026,Jets @ Bills,Bills -7,-110,11,10,P,0`, ['2026-11-03 won 1.833 12 +10', '2026-11-14 lost 2.5 10 -10', '2026-11-15 won 1.909 11 +10', '2026-11-16 void 1.909 11 0'],
    ({ p, eq }) => eq(p.map(b => b.sport), ['Basketball', 'Football', 'Basketball', 'Football US'])],

  'le solde après chaque pari : la bankroll de départ s\'en déduit': [`Date;Match;Pari;Cote;Mise;Résultat;Profit;Bankroll
03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné;11;511
04/11/2026;Lens - Lille;Lens;2,10;10;Perdu;-10;501
05/11/2026;Nice - Brest;Nice;1,90;10;Gagné;9;510
06/11/2026;Nice - Metz;Nice;2,00;10;Gagné;10;520`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 won 1.9 10 +9', '2026-11-06 won 2 10 +10'], ({ r }) => assert.equal(r.depart, 500)],

  'freebets, cash-out, cote boostée, demi-perdu ; une perte impossible est signalée': [`Date;Match;Pari;Cote;Mise;Résultat;Profit;Freebet
03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné;11;non
04/11/2026;Lens - Lille;Lens;2,10;10;Perdu;0;oui
05/11/2026;Nice - Brest;Nice;3,00;10;Gagné;20;oui
06/11/2026;Nice - Metz;Nice;2,00;10;Cash out;4,5;non
07/11/2026;Metz - Nice;Nice;2,00;10;Gagné;12;non
08/11/2026;Metz - Brest;Metz -0,25;1,90;10;Demi perdu;-5;non
09/11/2026;Metz - Lens;Metz;1,90;10;Perdu;-15;non`,
    ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost/freebet 2.1 10 0', '2026-11-05 won/freebet 3 10 +20', '2026-11-06 cashout 2 10 +4.5', '2026-11-07 won 2 10 +12', '2026-11-08 halflost 1.9 10 -5', '2026-11-09 lost 1.9 10 -10'],
    ({ r, eq }) => eq([r.ajustes, r.ecarts], [1, [{ ligne: 8, raison: 'perte plus grosse que la mise' }]])],

  'une seule case de texte, sans sport': [`Date;Pari;Cote;Mise;Statut
03/11/2026;PSG - Lyon : PSG;1,55;20;G
04/11/2026;Lakers ML;2,10;10;P
05/11/2026;Mbappé buteur (Real - Barça);2,40;5;P
06/11/2026;PSG gagne + Lens gagne;3,20;5;G
07/11/2026;Foo Baz - Bar Qux : Foo Baz;1,80;5;G
08/11/2026;Montante palier 4;1,30;50;G`,
    ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 lost 2.4 5 -5', '2026-11-06 won 3.2 5 +11', '2026-11-07 won 1.8 5 +4', '2026-11-08 won 1.3 50 +15'],
    ({ p, r, eq }) => {
      eq(p.map(b => b.sport), ['Football', 'Basketball', 'Football', 'Football', 'Autre', 'Autre'], 'dans le doute, pas de sport');
      eq([p[2].selections[0].mk.type, p[2].selections[0].mk.player, p[2].selections[0].event], ['p_goal', 'Kylian Mbappé', 'Real Madrid - FC Barcelone']);
      eq(p[3].selections.length, 2);
      eq([p[5].selections[0].pick, p[5].selections[0].mk, r.sansSport], ['Montante palier 4', null, 2], 'un intitulé obscur reste en toutes lettres');
    }],

  'domicile et extérieur dans deux colonnes, choix « 1 » ou « 2 »': [`Placed At,Home,Away,League,Market,Selection,Price,Stake,Outcome,Returns
2026-11-03T20:45:00Z,PSG,Lyon,Ligue 1,1X2,1,1.55,20,Won,31
2026-11-04T20:45:00Z,Lens,Lille,Ligue 1,Over/Under,Under 2.5,2.10,10,Lost,0
2026-11-05T20:45:00Z,Lakers,Celtics,NBA,Spread,Lakers -3.5,1.91,10,Won,19.1
2026-11-06T20:45:00Z,Sinner,Zverev,ATP Turin,Match Winner,2,2.10,10,Lost,0
2026-11-07T20:45:00Z,PSG,Lens,Ligue 1,BTTS,Yes,1.80,10,Pending,`,
    ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 won 1.91 10 +9.1', '2026-11-06 lost 2.1 10 -10', '2026-11-07 pending 1.8 10 0'],
    ({ p, eq }) => eq(p.map(b => [b.selections[0].event, b.selections[0].pick]), [['PSG - Lyon', 'PSG'], ['Lens - Lille', 'Moins de 2,5 buts'], ['Lakers - Celtics', 'Lakers −3,5'], ['Sinner - Zverev', 'Zverev'], ['PSG - Lens', 'Oui']])],

  'des jambes séparées par « + », sans dire que c\'est un combiné': [`placedAt;stake;odds;status;profit;legs event;legs selection;legs odds
2026-11-03 20:45;10;3.26;lost;-10;PSG - Lyon + Lens - Lille;PSG + Lens;1.55 + 2.10
2026-11-04 20:45;10;1.55;won;5.5;PSG - Nice;PSG;1.55`, ['2026-11-03 lost 3.26 10 -10', '2026-11-04 won 1.55 10 +5.5'], ({ p, eq }) => eq(p.map(b => b.selections.length), [2, 1])],

  'ni match ni pari : la cote, la mise et le résultat suffisent': [`Date;Sport;Cote;Mise;Résultat
03/11/2026;Tennis;1,80;10;Gagné
04/11/2026;Football;2,10;10;Perdu`, ['2026-11-03 won 1.8 10 +8', '2026-11-04 lost 2.1 10 -10'],
    ({ p, r, eq }) => eq([r.sansNom, p.map(b => [b.sport, b.selections[0].event])], [2, [['Tennis', 'Match non précisé'], ['Football', 'Match non précisé']]])],

  '« Status : Settled » n\'est pas le résultat, « Result : Push » si ; le marché a sa colonne': [`Bet Slip ID,Date Placed,Status,League,Match,Bet Type,Market,Price,Wager,Winnings,Payout,Potential Payout,Result,Live Bet
1001,2026-11-13 19:30:00,Settled,NBA,Los Angeles Lakers vs Boston Celtics,Single,Moneyline,-120,12,10,22,22,Win,No
1002,2026-11-14 15:00:00,Settled,EPL,Arsenal vs Chelsea,Single,Total,+150,10,0,0,25,Loss,Yes
1003,2026-11-15 19:30:00,Settled,NBA,New York Knicks vs Miami Heat,Single,Spread,-110,11,0,11,21,Push,No
1004,2026-11-16 18:00:00,Open,NFL,New York Jets vs Buffalo Bills,Single,Spread,-110,11,,,21,Pending,No`,
    ['2026-11-13 won 1.833 12 +10', '2026-11-14 lost 2.5 10 -10', '2026-11-15 void 1.909 11 0', '2026-11-16 pending 1.909 11 0'],
    ({ p, r, eq }) => eq([p.map(b => b.selections[0].market), p.map(b => b.isLive), r.ajustes], [['Moneyline', 'Total', 'Spread', 'Spread'], [false, true, false, false], 0], 'l\'arrondi de la cote ne se signale pas')],

  'l\'argent gagné et l\'argent perdu dans deux colonnes': [`Date;Match;Pari;Cote;Mise;Gagné;Perdu
03/11/2026;PSG - Lyon;PSG;1,55;20;11;
04/11/2026;Lens - Lille;Lens;2,10;10;;10
05/11/2026;Nice - Brest;Nice;1,90;10;9;
06/11/2026;Nice - Metz;Nice;1,90;10;;`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 won 1.9 10 +9', '2026-11-06 pending 1.9 10 0'],
    ({ r, eq }) => eq(r.fichier, { n: 3, profit: 10, site: 10 })],

  'une croix dans « Gagné » ou dans « Perdu »': [`Date;Match;Pari;Cote;Mise;Gagné;Perdu
03/11/2026;PSG - Lyon;PSG;1,55;20;x;
04/11/2026;Lens - Lille;Lens;2,10;10;;x
05/11/2026;Nice - Brest;Nice;1,90;10;;`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 pending 1.9 10 0']],

  '1 et 0 dans « Gagné » et « Perdu » ; deux zéros : en cours': [`Date;Match;Pari;Cote;Mise;Gagné;Perdu
03/11/2026;PSG - Lyon;PSG;1,55;20;1;0
04/11/2026;Lens - Lille;Lens;2,10;10;0;1
05/11/2026;Nice - Brest;Nice;1,90;10;0;0`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 pending 1.9 10 0'], ({ r, eq }) => eq(r.inconnus, {}, 'un zéro n\'est pas un mot à traduire')],

  'mise en % et en € : les euros ; OK, NOK et « Remb. » compris': [`Date;Match;Score;Pari;Cote;Mise en %;Mise en €;Issue
03/11/2026;PSG - Lyon;2-1;PSG;1,55;4%;20;OK
04/11/2026;Lens - Lille;0-1;Lens;2,10;2%;10;NOK
05/11/2026;Nice - Brest;1-1;Nice;1,90;2%;10;Remb.`, ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-05 void 1.9 10 0'], ({ r, eq }) => eq([r.unites.u, r.inconnus], ['€', {}])],

  'deux matchs séparés par « / » : un combiné ; une paire de double reste entière': [`Date;Type;Sport;Intitulé;Cote;Mise;État
03/11/2026;Combiné;Football;Lens - Lille / Nice - Brest;3,40;5;Remboursé
04/11/2026;Combiné;Football;PSG - Lyon : PSG / Lens - Lille : Lens;3,26;10;Gagné
05/11/2026;;Tennis;Herbert / Mahut - Ram / Salisbury : Herbert / Mahut;1,80;10;Gagné
06/11/2026;;Tennis;Sinner - Zverev / ATP Masters 1000 - Paris;1,50;10;Gagné`,
    ['2026-11-03 void 3.4 5 0', '2026-11-04 won 3.26 10 +22.6', '2026-11-05 won 1.8 10 +8', '2026-11-06 won 1.5 10 +5'],
    ({ p, eq }) => { eq(p.map(b => b.selections.length), [2, 2, 1, 1]); eq(p[1].selections.map(s => s.mk.type), ['res', 'res']); }]
};

module.exports = function ({ essai, site, eq, brut }) {
  /** Un ou plusieurs fichiers, lus comme par la fenêtre : leurs tableaux, le meilleur d'abord, puis les paris de celui-là. */
  function lu(BK, fichiers, o) {
    const src = [].concat(fichiers).map((f, i) => typeof f === 'string' ? { nom: 'fichier' + i + '.csv', feuilles: [{ nom: 'fichier' + i, lignes: BK.Tableau.lireCSV(f).lignes }] } : f);
    const l = BK.Import.tableaux(src), t = l[0], r = BK.Import.convertir(t.donnees, t.carte, Object.assign({ entete: t.entete }, o));
    return { l, t, r, p: r.paris.map(b => BK.Store.normalizeBet(b)) };
  }
  const ligne = (BK, b) => { const g = +BK.Stats.betProfit(b).toFixed(2); return [b.eventDate, b.status + (b.isFreebet ? '/freebet' : ''), b.totalOdds, b.stake, (g > 0 ? '+' : '') + g].join(' '); };
  const buffer = f => { const b = fs.readFileSync(path.join(__dirname, 'fichiers', f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  const classeur = (nom, feuilles) => ({ nom, feuilles: Object.entries(feuilles).map(([n, t]) => ({ nom: n, lignes: t.split('\n').map(l => l.split(';')) })) });
  /** Le site, avec juste ce qu'il faut d'écran pour la fenêtre de transfert ; vues : les fenêtres et les messages qu'elle aurait montrés. */
  function fenetre(...a) {
    const s = site(...a), vues = [];
    s.BK.UI = { ico: () => '', modal: t => { vues.push(t); return null; }, closeModal: () => {}, toast: t => vues.push(t) };
    s.BK.App = { go: () => {} };
    s.ctx.confirm = () => true;
    return Object.assign(s, { vues, S: s.BK.Store, T: s.BK.Transfert });
  }
  const solde = (S, BK, bk) => +BK.Stats.currentBankroll(S.vue(bk || '')).toFixed(2);

  for (const [nom, [texte, attendu, plus, o]] of Object.entries(FORMES)) {
    essai('transfert : ' + nom, () => {
      const { BK } = site();
      BK.Store.boot(null);
      const x = lu(BK, texte, o);
      eq(x.p.map(b => ligne(BK, b)), attendu);
      eq(x.r.erreurs, [], 'aucune ligne écartée');
      if (x.r.fichier.n) assert.ok(Math.abs(x.r.fichier.profit - x.r.fichier.site) < 0.02 || x.r.ecarts.length, 'le même profit que dans le fichier');
      if (plus) plus(Object.assign({ BK, eq }, x));
    });
  }

  essai('transfert : match et pari dans une même case, équipes inconnues ou qui ressemblent à d\'autres', () => {
    const { BK } = site();
    BK.Store.boot(null);
    // [sport, l'intitulé, ce qui en est lu : « match / marché » ; « · » : le pari reste en toutes lettres]
    const cas = [
      // Aucun des deux noms n'est connu du site : la forme suffit.
      ['Football', 'Vasteras - Hammarby : Hammarby', 'Vasteras - Hammarby / res B'],
      ['Football', 'Vasteras - Hammarby : Hammarby -1,5', 'Vasteras - Hammarby / hcp B -1.5'],
      ['Football', 'Vasteras - Hammarby - Hammarby', 'Vasteras - Hammarby / res B'],
      ['Football', 'Vasteras - Hammarby (Hammarby)', 'Vasteras - Hammarby / res B'],
      ['Football', 'Hammarby (Vasteras - Hammarby)', 'Vasteras - Hammarby / res B'],
      ['Football', 'Vasteras - Hammarby → Hammarby', 'Vasteras - Hammarby / res B'],
      ['Football', 'Vasteras vs Hammarby Hammarby', 'Vasteras vs Hammarby / res B'],
      ['Football', 'Over 2.5 Goals - Vasteras v Hammarby', 'Vasteras v Hammarby / total 2.5'],
      ['Football', 'Hammarby ML Vasteras vs Hammarby', 'Vasteras vs Hammarby / res B'],
      ['Football', 'Allsvenskan | Vasteras - Hammarby | Hammarby', 'Vasteras - Hammarby / res B'],
      ['Football', 'Ligue 1 : Vasteras - Hammarby : Hammarby', 'Vasteras - Hammarby / res B'],
      ['Football', 'Vasteras - Hammarby : Larsson buteur', 'Vasteras - Hammarby / p_goal'],
      ['Tennis', 'Durand bat Lefort', 'Durand - Lefort / winner A'],
      ['Basketball', 'Knicks ML\nKnicks vs Heat', 'Knicks vs Heat / winner A'],
      ['Basketball', 'Knicks ML\nKnicks vs Heat\nLakers ML\nLakers vs Celtics', 'New York Knicks - Miami Heat / winner A + Los Angeles Lakers - Boston Celtics / winner A'],
      // Un nom qui en rappelle un autre n'est pas l'autre.
      ['Football', 'Corinthians - Atletico Mineiro : Corinthians', 'Corinthians - Atlético Mineiro / res A'],
      ['Football', 'Sporting KC - LA Galaxy : over 2.5', 'Sporting Kansas City - LA Galaxy / total 2.5'],
      ['Football', 'Nancy - Boulogne : Nancy', 'Nancy - Boulogne / res A'],
      ['Football', 'Chelsea U21 - Arsenal U21 : Arsenal U21', 'Chelsea U21 - Arsenal U21 / res B'],
      ['Football', 'PSG féminines - Lyon féminines : Lyon féminines', 'PSG féminines - Lyon féminines / res B'],
      ['Football', 'Mainz 05 - Türkgücü Munich 1', 'Mayence - Türkgücü Munich / res A'],
      ['Football', 'Mainz 05 - 1860 Munich 1', 'Mayence - 1860 Munich / res A'],
      ['Tennis', 'Zverev M. - Durand : Durand', 'Zverev M. - Durand / winner B'],
      ['Tennis', 'Cerundolo J.M. - Cerundolo F. : Cerundolo F.', 'Juan Manuel Cerundolo - Francisco Cerundolo / winner B'],
      ['Football', 'Hammarby ML Real Betis vs Hammarby', 'Real Betis vs Hammarby / res B'],
      // Les noms connus, écrits autrement, sont bien reconnus.
      ['Football', 'Paris SG - Olympique Lyonnais : Paris SG', 'Paris Saint-Germain - Lyon / res A'],
      ['Basketball', 'LA Lakers - Boston Celtics : LA Lakers', 'Los Angeles Lakers - Boston Celtics / winner A'],
      ['Tennis', 'Djokovitch - Alcarez : Alcarez 2-0', 'Novak Djokovic - Carlos Alcaraz / set_score B'],
      ['eSport', 'Team Liquid - Cloud9 : Cloud9 -1.5', 'Team Liquid - Cloud9 / hcp B -1.5'],
      // Dans le doute, rien n'est inventé.
      ['Football', 'Vasteras - Hammarby (Allsvenskan)', 'Vasteras - Hammarby (Allsvenskan) / ·'],
      // Le match est connu ; « (2-1) » en est sans doute le résultat, pas un pari.
      ['Football', 'Vasteras - Hammarby (2-1)', 'Vasteras - Hammarby / ·'],
      ['Football', 'PSG - Lyon (2-1)', 'Paris Saint-Germain - Lyon / ·'],
      ['Football', 'PSG - Lyon : score exact (2-1)', 'Paris Saint-Germain - Lyon / score'],
      ['Football', 'PSG - Lyon : 2-1', 'Paris Saint-Germain - Lyon / score'],
      ['Football', 'Nacional - Atletico Nacional', 'Nacional - Atletico Nacional / ·'],
      ['Football', 'Vasteras - Hammarby (mi-temps) : Hammarby', 'Vasteras - Hammarby (mi-temps) / ·'],
      ['Tennis', 'Durand/Lefort - Petit/Grand : Durand/Lefort', 'Durand/Lefort - Petit/Grand / winner A'],
      ['Cyclisme', 'Paris - Roubaix (Van Aert)', 'Paris - Roubaix (Van Aert) / ·']
    ];
    const lignes = [['Date', 'Sport', 'Intitulé', 'Cote', 'Mise', 'Résultat']].concat(cas.map((c, i) => [`${String(i % 28 + 1).padStart(2, '0')}/11/2026`, c[0], c[1], '1,90', '10', 'Gagné']));
    const { p, r } = lu(BK, { nom: 'intitules.xlsx', feuilles: [{ nom: 'Paris', lignes }] });
    eq(r.erreurs, []);
    p.forEach((b, i) => eq(b.selections.map(s => s.event + ' / ' + (s.mk ? [s.mk.type, s.mk.side, s.mk.line].filter(x => x != null).join(' ') : '·')).join(' + '), cas[i][2], cas[i][1]));
  });

  essai('transfert : un mot de résultat inconnu est demandé, puis traduit ; en attendant, le pari est « en cours »', () => {
    const { BK } = site(), f = 'Date;Match;Pari;Cote;Mise;Résultat\n03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné\n04/11/2026;Lens - Lille;Lens;2,10;10;Zut\n05/11/2026;Lens - Metz;Lens;2,10;10;Perdu\n06/11/2026;Lens - Metz;Lens;2,10;10;';
    BK.Store.boot(null);
    const a = lu(BK, f);
    eq(a.r.inconnus, { Zut: 1 });
    eq(a.p.map(b => b.status), ['won', 'pending', 'lost', 'pending']);
    const b = lu(BK, f, { mots: { [BK.Colonnes.cle('Zut')]: 'lost' } });
    eq(b.p.map(x => x.status), ['won', 'lost', 'lost', 'pending']);
  });

  essai('transfert : un onglet par mois, réunis ; l\'année vient du nom de l\'onglet, le bilan reste de côté', () => {
    const { BK } = site(), T = 'Date;Match;Pari;Cote;Mise;Résultat\n';
    BK.Store.boot(null);
    const { l, t, r, p } = lu(BK, classeur('Suivi.xlsx', {
      'Décembre 2025': T + '30/12;PSG - Lyon;PSG;1,55;20;Gagné\n31/12;Lens - Lille;Lens;2,10;10;Perdu',
      'Janvier 2026': T + '02/01;Nice - Brest;Nice;1,90;10;Gagné\nsans date;Metz - Nice;Metz;1,90;10;Gagné',
      Bilan: 'Mois;Profit\nDécembre;1\nJanvier;9'
    }));
    eq([t.nom, l.map(x => [x.nom, x.pret])], ['2 feuilles réunies', [['2 feuilles réunies', true], ['Décembre 2025', true], ['Janvier 2026', true], ['Bilan', false]]]);
    eq(p.map(b => ligne(BK, b)), ['2025-12-30 won 1.55 20 +11', '2025-12-31 lost 2.1 10 -10', '2026-01-02 won 1.9 10 +9']);
    eq(r.erreurs.map(e => e.feuille), ['Janvier 2026'], 'une ligne écartée dit son onglet');
  });

  essai('transfert : deux fichiers aux mêmes colonnes ne font qu\'un ; d\'autres colonnes restent à part', () => {
    const { BK } = site();
    BK.Store.boot(null);
    const T = 'Date;Match;Pari;Cote;Mise;Résultat\n', a = T + '03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné', b = T + '04/11/2026;Lens - Lille;Lens;2,10;10;Perdu';
    eq(lu(BK, [a, b]).l.map(x => x.nom), ['Les 2 fichiers', 'fichier0.csv', 'fichier1.csv']);
    eq(lu(BK, [a, T + '05/11/2026;Lens - Metz;Lens;2,10;10;Zut']).l.length, 3, 'des mots inconnus dans l\'un ne les séparent pas');
    eq(lu(BK, [a, 'Fecha;Evento;Cuota;Importe;Estado\n03/11/2026;Real - Betis;1,55;20;Ganada']).l.map(x => x.nom), ['fichier0.csv', 'fichier1.csv']);
  });

  essai('transfert : un vrai classeur Excel 97 (.xls), lu octet par octet', async () => {
    const { BK } = site();
    BK.Store.boot(null);
    const s = await BK.Tableau.lire({ name: 'suivi.xls', type: 'application/vnd.ms-excel', arrayBuffer: async () => buffer('suivi.xls') }), { t, r, p } = lu(BK, s);
    eq(s.feuilles.map(f => f.nom), ['Novembre 2026', 'Décembre 2026', 'Bilan']);
    assert.equal(t.nom, '2 feuilles réunies');
    eq(p.map(b => ligne(BK, b)), ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10', '2026-11-14 won 1.8 10 +8', '2026-11-15 void 1.9 10 0', '2026-12-02 won 1.9 10 +9', '2026-12-05 lost 1.85 10 -10', '2026-12-27 pending 1.6 10 0']);
    eq([r.erreurs.length, r.passees, r.fichier.profit], [0, 2, 8]);
  });

  essai('transfert : un tableau collé (tabulations) ; une phrase, un seul mot : rien', () => {
    const { BK } = site(), c = t => BK.Tableau.coller(t, '', BK.Colonnes.estDate);
    BK.Store.boot(null);
    const s = c('Date\tMatch\tPari\tCote\tMise\tRésultat\n03/11/2026\tPSG - Lyon\tPSG\t1,55\t20\tGagné\n04/11/2026\tLens - Lille\tLens\t2,10\t10\tPerdu');
    eq(lu(BK, s).p.map(b => ligne(BK, b)), ['2026-11-03 won 1.55 20 +11', '2026-11-04 lost 2.1 10 -10']);
    eq([c('bonjour'), c('Salut, je te colle mes paris\nà plus')], [null, null]);
  });

  essai('transfert : un pari en cours ici reçoit le résultat écrit dans le fichier, rien n\'est doublé', () => {
    const { BK } = site(), S = BK.Store, T = 'Date;Match;Pari;Cote;Mise;Résultat\n', existants = () => ({ existants: new Map(S.state.bets.map(b => [b.id, b])) });
    S.boot(null);
    const a = lu(BK, T + '03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné\n04/11/2026;Lens - Lille;Lens;2,10;10;En cours', existants());
    S.importData({ bets: a.r.paris });
    const b = lu(BK, T + '03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné\n04/11/2026;Lens - Lille;Lens;2,10;10;Gagné\n05/11/2026;Nice - Brest;Nice;1,90;10;Perdu', existants());
    eq([b.r.paris.length, b.r.maj.length, b.r.deja], [1, 1, 1]);
    S.applyUserPatches(b.r.maj);
    S.importData({ bets: b.r.paris });
    eq(S.state.bets.map(x => ligne(BK, x)).sort(), ['2026-11-03 won 1.55 20 +11', '2026-11-04 won 2.1 10 +11', '2026-11-05 lost 1.9 10 -10']);
  });

  essai('transfert : des paris d\'avant ne changent pas l\'argent d\'aujourd\'hui ; annulé, tout redevient comme avant', () => {
    const { BK, S, T } = fenetre();
    S.boot(null);
    S.saveSettings({ initialBankroll: 500 });
    S.addBet({ eventDate: '2026-12-01', stake: 10, totalOdds: 2, status: 'won', selections: [{ sport: 'Football', event: 'PSG - Nice', pick: 'PSG', odds: 2 }] });
    assert.equal(solde(S, BK), 510);
    const { r } = lu(BK, 'Date;Match;Pari;Cote;Mise;Résultat\n03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné\n04/11/2026;Lens - Lille;Lens;2,10;10;Perdu\n05/12/2026;Nice - Brest;Nice;1,90;10;Gagné');
    const x = T.ensemble('', lot => S.importData({ bets: r.paris.map(b => Object.assign({}, b, { lot })) }, { essai: true, bk: '' }));
    // Deux paris d'avant le dernier noté ici : le départ recule. Un pari d'après : il compte, comme s'il était saisi.
    eq([x.paris.length, S.state.settings.initialBankroll, solde(S, BK)], [3, 499, 519]);
    eq(S.lots().map(l => [l.lot, l.n]), [[x.lot, 3]]);
    // Le départ corrigé par lui : l'écart s'ajoute, et repart avec le transfert.
    S.departLot(x.lot, '', 300);
    T.annuler(x.lot, 3);
    eq([S.state.bets.length, S.state.settings.initialBankroll, solde(S, BK), S.lots().length], [1, 500, 510, 0]);
  });

  essai('transfert : ce que l\'essai n\'a pas pris attend, chacun avec sa bankroll ; une fois abonné, tout entre d\'un geste et s\'annule d\'un geste', () => {
    const { BK, S, T, ls, vues } = fenetre(), T0 = 'Date;Match;Pari;Cote;Mise;Résultat\n';
    S.boot(null);
    S.saveSettings({ initialBankroll: 200 });
    const a = lu(BK, T0 + '03/11/2026;PSG - Lyon;PSG;1,55;20;Gagné\n04/11/2026;Lens - Lille;Lens;2,10;10;Perdu').p, b = lu(BK, T0 + '05/11/2026;Sinner - Zverev;Sinner;1,80;10;Gagné').p;
    assert.equal(T.attente(), null);
    T.garder('a.csv', a, '', null);
    // Le même fichier deux fois : rien n'est compté deux fois ; un autre, vers une bankroll à créer.
    T.garder('a.csv', a.slice(0, 1), '', null);
    eq(T.attente(), { nom: 'a.csv', n: 2 });
    T.garder('b.csv', b, '+', { nom: 'Tennis', initial: '100' });
    eq([T.attente(), JSON.parse(ls.get('bk_transfert_v1')).length], [{ nom: '', n: 3 }, 2]);
    S.access.acces = true;
    assert.equal(T.reprendre(), true);
    eq(S.bankrolls().map(k => [k.nom, S.vue(k.id).bets.length]), [['Principale', 2], ['Tennis', 1]]);
    eq([solde(S, BK), T.attente(), ls.has('bk_transfert_v1'), vues], [200, null, false, ['C\'est fait']]);
    assert.equal(S.lots().length, 2);
    T.annuler(S.lots().map(l => l.lot), 3);
    eq([S.state.bets.length, S.state.settings.initialBankroll], [0, 200]);
    assert.equal(T.reprendre(), false, 'plus rien n\'attend');
  });

  essai('transfert : rejoindre un compte déjà réglé — les paris de l\'appareil gardent leur bankroll', async () => {
    const compte = { ici: { initialized: true, initialBankroll: 1000, bankrolls: [{ id: 'bcompte1', nom: 'Du compte', initial: 50 }] } };
    const { BK, S } = fenetre((m) => m === 'GET' ? { status: 200, data: { premium: false, acces: true, abonnement: { actif: true, statut: 'active', fin: '2027-01-20T00:00:00Z', resilie: false, client: true }, paiement: true, bets: [], settings: compte.ici, total: 0 } } : { status: 200, data: { ok: true } });
    S.boot(null);
    S.saveSettings({ initialBankroll: 200 });
    const k = S.addBankroll({ nom: 'Mon ancienne appli', initial: 400 }), vide = S.addBankroll({ nom: 'Vide', initial: 10 });
    S.addBet({ eventDate: '2026-12-01', bk: k.id, stake: 10, totalOdds: 2, status: 'won', selections: [{ sport: 'Football', event: 'PSG - Nice', pick: 'PSG', odds: 2 }] });
    assert.equal(await S.connect('u1'), 'cloud');
    assert.equal(S.mergeDevice(), 1);
    eq(S.bankrolls().map(x => [x.nom, x.initial, S.vue(x.id).bets.length]), [['Principale', 1000, 0], ['Du compte', 50, 0], ['Mon ancienne appli', 400, 1]], 'réglages du compte gardés, « ' + vide.nom + ' » inutile laissée');
    assert.equal(solde(S, BK, k.id), 410);
  });

  /* ── Les captures d'un historique (js/ocr.js) ───────────────────────────── */
  const ticket = (...l) => ['Betclic', 'Simple'].concat(l).join('\n');
  essai('capture d\'un historique : la date derrière l\'affiche, la puce lue de travers', () => {
    const { BK } = site(), jour = l => { const d = BK.Ocr.parseAll(ticket('Paris SG', 'Résultat du match', l, '1,50', 'Mise 20,00 €'), { today: '2026-12-28' })[0]; return [d.eventDate, d.selections[0].event]; };
    for (const l of ['Paris SG - Lyon • 05/12 21:00', 'Paris SG - Lyon * 05/12 21:00', 'Paris SG - Lyon 05/12 21:00', 'Paris SG - Lyon | 05/12 à 21h00', 'Paris SG - Lyon 5 déc. 21:00']) eq(jour(l), ['2026-12-05', 'Paris SG - Lyon'], l);
    eq(jour('Paris SG - Lyon'), [null, 'Paris SG - Lyon']);
  });
  essai('capture d\'un historique : gagné ou perdu, le match est passé ; « 28/06 » lu en décembre est de juin dernier', () => {
    const { BK } = site(), jour = (l, etat, auj) => BK.Ocr.parseAll(ticket('Paris SG', 'Résultat du match', 'Paris SG - Lyon', l, '1,50', etat, 'Mise 20,00 €'), { today: auj || '2026-12-28' })[0].eventDate;
    eq([jour('28/06 21:00', 'Perdu'), jour('02/02 21:00', 'Gagné'), jour('27/12 21:00', 'Gagné')], ['2026-06-28', '2026-02-02', '2026-12-27']);
    eq([jour('03/01 21:00', ''), jour('28/12 21:00', 'Gagné', '2027-01-02')], ['2027-01-03', '2026-12-28'], 'pas encore joué : l\'année la plus proche');
  });
  essai('capture d\'un historique : la virgule d\'une cote pas lue, prouvée par les gains ; un nombre du pari n\'y touche pas', () => {
    const { BK } = site(), un = (...l) => { const d = BK.Ocr.parseAll(ticket(...l), { today: '2026-12-28' })[0], s = d.selections[0]; return [d.totalOdds, s.market, s.pick]; };
    const lu = un('LeBron James : plus de 24,5', 'Nombre de points du joueur 185', 'Los Angeles Lakers - Golden State Warriors', 'Mise 10,00 €', 'Gains 18,50 €');
    eq([lu[0], lu[2]], [1.85, 'LeBron James : plus de 24,5']);
    assert.ok(!/185/.test(lu.join(' ')), 'la cote ne traîne pas dans l\'intitulé : ' + lu);
    // Une ligne à 220 points n'est pas une cote de 2,20.
    assert.equal(un('Total de points', 'Plus de 220', 'Los Angeles Lakers - Boston Celtics', '1,90', 'Mise 10,00 €')[0], 1.9);
  });
};
