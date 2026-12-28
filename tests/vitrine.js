/* ══════════════════════════════════════════════════════════════════════════
   La page de vente (index.html) : ce qui y montre l'outil est fait par l'outil.

     node tests/vitrine.js        réécrit les blocs marqués d'index.html

   - bilan : la réponse à la question du titre. Ce qu'ont donné les paris
     d'exemple : le gain, sa courbe, le type de pari qui rapporte le plus et
     celui qui coûte le plus (les deux bouts du premier découpage de la page).
   - ticket : les tickets d'exemple, lus par le vrai moteur (js/phrase.js).
     Chaque morceau porte le nombre de lettres (data-p) auquel le site l'a
     compris : js/accueil.js n'a plus qu'à l'animer.
   - gestes : une photo, une phrase, la voix ; ce que le site en retient, lu par
     les vrais moteurs (js/ocr.js, js/phrase.js).
   - decoupes : « où tu gagnes, où tu perds », calculé par js/stats.js sur les
     données d'exemple (js/demo.js), fictives et signalées comme telles.
   - matchup : ce que rapportent les styles, les surfaces et les courts, calculé
     de la même façon sur une saison de tennis inventée (SAISON, ici).
   - potes : un pari, sa réaction, son commentaire et le classement du mois du
     groupe d'exemple de l'outil (js/potes-exemple.js), inventé lui aussi.
   - transfert : un fichier d'ailleurs, inventé (il ne vient d'aucune appli), lu
     par le vrai import (js/import.js) : combien de paris, et le profit écrit
     dans le fichier à côté de celui que l'outil compte.
   Ces blocs sont écrits d'avance : la page s'affiche entière sans script.
   tests/unitaires.js vérifie qu'elle dit bien ce que l'outil lit et calcule.
   ════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs'), path = require('path');
const PAGE = path.resolve(__dirname, '..', 'index.html');

/* ── Les tickets ─────────────────────────────────────────────────────────── */
const EXEMPLES = [
  'Sinner bat Ruud, 20 € à 1,85 winamax',
  'PSG Lyon : Dembélé et Barcola buteurs, 10 € à 6 betclic',
  'Alcaraz bat Zverev et Lakers bat Boston, 5 € à 2,60 unibet'
];
const LIGNES = [['Cote', 'cote'], ['Mise', 'mise'], ['Site', 'livre']];
const options = BK => ({ noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: null, bankroll: null,
  auj: '2026-12-22', now: Date.parse('2026-12-22T15:00:00Z'), sport: null });

/** Le ticket d'une phrase, morceau par morceau : l0, l1 (les lignes), cote, mise, livre, gain. Rien de ce que le site demanderait encore. */
function ticket(BK, o, t) {
  const { U, Markets: M } = BK, d = BK.Phrase.lire(t, o), p = {};
  if (!d) return p;
  d.lignes.forEach((s, i) => {
    if (s.rien || !s.mk || s.deduit || s.incertain || !s.nomA || !(s.nomB || M.surJoueur(s.mk))) return;
    const x = M.describe(s.mk, s.nomA, s.nomB, s.sport);
    p['l' + i] = '<small>' + U.esc([s.sport, x.market].filter(Boolean).join(' · ')) + '</small><b>' + U.esc(x.pick) + '</b><span>' + U.esc([s.nomA, s.nomB].filter(Boolean).join(' – ')) + '</span>';
  });
  const cote = d.lignes.length === 1 ? d.lignes[0].odds || d.cote : d.cote;
  if (cote) p.cote = U.odds(cote);
  if (d.mise) p.mise = U.money(d.mise, 'EUR');
  if (d.livre) p.livre = d.livre;
  if (cote && d.mise) p.gain = U.money(d.mise * cote, 'EUR');
  return p;
}

/** Ce que la phrase donne, et la lettre où chaque morceau est compris. */
function etapes(BK, t) {
  const o = options(BK), d = BK.Phrase.lire(t, o), fin = ticket(BK, o, t), des = {};
  for (let n = 1; n <= t.length; n++) {
    const p = ticket(BK, o, t.slice(0, n));
    Object.keys(fin).forEach(k => { if (!des[k] && p[k] === fin[k]) des[k] = n; });
  }
  return { fin, des, manque: [...d.manque], lignes: d.lignes.length };
}
function tickets(BK) {
  const esc = BK.U.esc;
  return '\n' + EXEMPLES.map((t, i) => {
    const { fin, des, lignes } = etapes(BK, t);
    return '          <div class="tk' + (i ? '' : ' on') + '" data-t="' + esc(t) + '">\n            <p class="tk-h"><b>Bankroll Manager</b><span>Exemple</span></p>\n' +
      [...Array(lignes).keys()].map(n => '            <div class="tk-l" data-p="' + des['l' + n] + '">' + fin['l' + n] + '</div>\n').join('') +
      '            <dl>' + LIGNES.map(([nom, k]) => '<div><dt>' + nom + '</dt><dd data-p="' + des[k] + '">' + esc(fin[k]) + '</dd></div>').join('') + '</dl>\n' +
      '            <p class="tk-t"><span>Gain potentiel</span><b data-p="' + des.gain + '">' + esc(fin.gain) + '</b></p>\n            <p class="tk-c"></p>\n          </div>';
  }).join('\n') + '\n          ';
}

/* ── Trois gestes : une photo, une phrase, la voix ───────────────────────── */
// Le ticket « photographié » : ligne par ligne, le texte que le téléphone y lit.
const PHOTO = ['NBA', 'Lakers - Celtics', 'Vainqueur (prolongations incluses)', 'Lakers 1,90', 'Mise 10,00 €', 'Gain potentiel 19,00 €'];
const GESTES = [
  { titre: 'Importe une image', dit: 'Elle est lue sur ton appareil et n\'en sort pas.' },
  { titre: 'Écris ton pari', dit: 'Une phrase suffit, dans n\'importe quel sport.', phrase: 'Arsenal bat Chelsea, 20 € à 1,95 unibet', mots: ['Arsenal', '20 €', '1,95'] },
  { titre: 'Dicte-le', dit: '« Un quatre-vingt-dix » devient 1,90.', phrase: 'Toulouse gagne contre Toulon, dix euros à un quatre-vingt-dix', mots: ['Toulouse', 'dix euros', 'un quatre-vingt-dix'] }
];
/** Ce que le site a compris : [sport, choix, cote, mise]. */
function compris(BK, x) {
  const { U, Markets: M } = BK, somme = v => U.money(v, 'EUR').replace(/,00/, '');
  if (!x.phrase) {
    const t = BK.Ocr.parseAll(PHOTO.join('\n'))[0], s = t.selections[0];
    return [t.sport, s.pick, U.odds(s.odds), somme(t.stake)];
  }
  const d = BK.Phrase.lire(x.phrase, options(BK)), s = d.lignes[0];
  return [s.sport, M.describe(s.mk, s.nomA, s.nomB, s.sport).pick, U.odds(s.odds || d.cote), somme(d.mise)];
}
/** Le micro : des barres, toujours les mêmes. */
const ONDE = [3, 7, 12, 8, 15, 22, 13, 26, 18, 9, 20, 28, 16, 24, 11, 6, 14, 23, 17, 27, 12, 19, 8, 13, 21, 10, 5, 9, 4];
function gestes(BK) {
  const esc = BK.U.esc, [comp, match, marche, choix, mise, gain] = PHOTO.map(esc);
  // La phrase, avec ce qu'il y a pris souligné.
  const dite = x => x.mots.reduce((t, m) => t.replace(esc(m), '<u>' + esc(m).replace(/ /g, '\u00a0') + '</u>'), esc(x.phrase));
  const vues = [
    '<div class="g-p"><small>' + comp + '</small><b>' + match + '</b><small>' + marche + '</small><p class="g-c">' + choix.replace(/^(.*) ([\d,]+)$/, '<b>$1</b><b>$2</b>') + '</p><p class="g-m"><span>' + mise + '</span><span>' + gain + '</span></p></div>',
    '<p class="g-t">' + dite(GESTES[1]) + '</p>',
    '<p class="g-o"><svg class="i"><use href="#i-mic"/></svg>' + ONDE.map(h => '<i style="height:' + h + 'px"></i>').join('') + '</p><p class="g-q">« ' + dite(GESTES[2]) + ' »</p>'
  ];
  return '\n' + GESTES.map((x, i) => {
    const [sport, pari, cote, somme] = compris(BK, x).map(esc);
    return '      <li>\n        <h3>' + x.titre + '</h3>\n        <p>' + x.dit + '</p>\n        <div class="g-v' + (i ? '' : ' g-v1') + '" aria-hidden="true">' + vues[i] + '</div>\n' +
      '        <dl class="g-lu"><div><dt>' + sport + '</dt><dd>' + pari + '</dd></div><div><dt>Cote</dt><dd>' + cote + '</dd></div><div><dt>Mise</dt><dd>' + somme + '</dd></div></dl>\n      </li>';
  }).join('\n') + '\n      ';
}

/* ── Où tu gagnes, où tu perds ───────────────────────────────────────────── */
/** nom de l'onglet, axe de js/stats.js, lignes montrées (les plus parlantes : le haut et le bas), et comment on les range. */
const AXES = [
  { nom: 'Type de pari', axe: 'market', min: 2, max: 6 },
  { nom: 'Sport', axe: 'sport', min: 2 },
  { nom: 'Compétition', axe: 'competition', min: 4 },
  { nom: 'Cote', axe: 'oddsRange' }
];
function exemple(BK) {
  const S = BK.Store, r = BK.Demo.build();
  return { settings: S.cleanSettings(r.settings), bets: r.bets.map(S.normalizeBet), mvts: r.mvts.map(S.normalizeMvt) };
}
const euros = (BK, v) => (v < 0 ? '−' : '+') + BK.U.money(Math.abs(v), 'EUR');
/** Les lignes d'un axe : [nom, nombre de paris, profit]. */
function decoupe(BK, d, x) {
  let l = BK.Stats.split(d, x.axe).filter(y => y.n >= (x.min || 1));
  if (x.axe !== 'oddsRange') l = l.sort((a, b) => b.profit - a.profit);   // les cotes restent dans l'ordre des cotes
  if (x.max && l.length > x.max) l = l.slice(0, x.max / 2).concat(l.slice(-x.max / 2));
  return l.map(y => [y.key, y.n, +y.profit.toFixed(2)]);
}
function decoupes(BK) { return graphique(BK, exemple(BK), AXES, 'Exemple : N paris fictifs, comptés par l\'outil.'); }
function graphique(BK, d, axes, note) {
  const esc = BK.U.esc, n = BK.Stats.global(d).nSettled, t = axes.map(x => decoupe(BK, d, x));
  return '\n        <div class="ou-c" role="group" aria-label="Découper par">' + axes.map((x, i) => '<button type="button" data-ou="' + i + '" aria-pressed="' + !i + '">' + x.nom + '</button>').join('') + '</div>\n' +
    '        <div class="ou-z">\n' + t.map((l, i) => {
      const max = Math.max(...l.map(y => Math.abs(y[2])));
      return '          <ul class="ou-l' + (i ? '' : ' on') + '" aria-label="Résultat par ' + axes[i].nom.toLowerCase() + '">\n' + l.map(([nom, k, p]) =>
        '            <li class="' + (p < 0 ? 'ko' : 'ok') + '"><span>' + esc(nom) + '<small>' + k + ' paris</small></span><i style="--w:' + Math.max(1, Math.round(100 * Math.abs(p) / max)) + '%"></i><b>' + esc(euros(BK, p)) + '</b></li>\n').join('') + '          </ul>\n';
    }).join('') + '        </div>\n        <p class="ou-n">' + note.replace('N', n) + '</p>\n        ';
}

/* ── Le bilan de l'accroche : rentable, ou pas ? ─────────────────────────── */
const TRAIT = { l: 326, h: 76, bord: 4 };
/** Un cercle au stylo rouge, d'un seul trait qui dépasse un peu son départ. */
const ROUGE = 'M262 6C176 -1 44 0 15 10C-3 17 0 33 24 38C84 46 246 45 316 39C349 35 352 18 334 11C306 2 236 3 158 8';
/** Les paris d'exemple : combien, ce qu'ils ont donné, le type de pari en tête et le dernier, et le gain après chaque pari. */
function resultat(BK) {
  const d = exemple(BK), g = BK.Stats.global(d), l = decoupe(BK, d, AXES[0]), suite = [0];
  g.curve.filter(p => p.bet).forEach(p => suite.push(suite[suite.length - 1] + BK.Stats.betProfit(p.bet)));
  return { n: g.nSettled, profit: +g.profit.toFixed(2), haut: l[0], bas: l[l.length - 1], suite };
}
function bilan(BK) {
  const esc = BK.U.esc, r = resultat(BK), { l, h, bord } = TRAIT, bas = Math.min(...r.suite), haut = Math.max(...r.suite);
  if (!(r.profit > 0 && r.haut[2] > 0 && r.bas[2] < 0)) throw new Error('le bilan montré est « rentable », avec un type de pari qui rapporte et un qui coûte');
  const y = v => +(bord + (h - 2 * bord) * (1 - (v - bas) / (haut - bas))).toFixed(1), ligne = x => esc(x[0]) + ' <b>' + esc(euros(BK, x[2])) + '</b>';
  const dit = x => esc(x[0]) + '\u00a0: ' + esc(euros(BK, x[2]));
  return '\n      <a class="bilan" href="app.html#exemple" aria-label="Ton bilan, un exemple\u00a0: ' + r.n + ' paris, ' + esc(euros(BK, r.profit)) + ', rentable. ' + dit(r.haut) + '. ' + dit(r.bas) + '. Ouvrir l\'exemple"><div class="bilan-p">\n' +
    '        <p class="bilan-h"><b>Ton bilan, ' + r.n + ' paris</b><span>Exemple<svg class="i" aria-hidden="true"><use href="#i-arrow"/></svg></span></p>\n' +
    '        <p class="bilan-v"><b>' + esc(euros(BK, r.profit)) + '</b><i>Rentable</i></p>\n' +
    '        <svg class="bilan-c" viewBox="0 0 ' + l + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path class="zero" d="M0 ' + y(0) + 'H' + l + '"/><path d="' +
      r.suite.map((v, i) => (i ? 'L' : 'M') + +(l * i / (r.suite.length - 1)).toFixed(1) + ' ' + y(v)).join('') + '"/></svg>\n' +
    '        <ul><li class="ok">' + ligne(r.haut) + '</li><li class="ko">' + ligne(r.bas) + '<svg viewBox="0 0 350 44" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="' + ROUGE + '"/></svg></li></ul>\n' +
    '      </div></a>\n      ';
}

/* ── Avec MatchUp : ce que rapportent les styles, les surfaces, les courts ── */
const AXES_MU = [{ nom: 'Style adverse', axe: 'styleAdv' }, { nom: 'Surface', axe: 'surface' }, { nom: 'Vitesse', axe: 'muSpeed' }];
// Une saison inventée, toujours la même : un parieur à l'aise contre les contreurs et sur les courts lents, moins contre les gros serveurs.
// [style du joueur d'en face, surface, en salle, vitesse du court, issues des paris de 10 € : gagné, perdu]
const SAISON = [
  ['Counter Puncher Offensif', 'Clay', false, 27, 'WWLWWLWW'], ['Counter Puncher Offensif', 'Hard', false, 46, 'WLWWLW'], ['Counter Puncher Offensif', 'Hard', true, 66, 'LWWL'],
  ['Solide Défensif', 'Clay', false, 24, 'WLWWL'], ['Solide Défensif', 'Hard', false, 52, 'WLWL'],
  ['Solide Offensif Core', 'Hard', false, 44, 'WWLLW'], ['Solide Offensif Core', 'Grass', false, 71, 'WL'], ['Solide Offensif Core', 'Clay', false, 35, 'WLW'],
  ['Attaquant de Fond (Power)', 'Hard', true, 63, 'LWLLWL'], ['Attaquant de Fond (Power)', 'Clay', false, 33, 'WLW'], ['Attaquant de Fond (Power)', 'Hard', false, 57, 'WLLW'],
  ['Big Server', 'Grass', false, 78, 'LLWLL'], ['Big Server', 'Hard', true, 81, 'LWLLL'], ['Big Server', 'Hard', false, 62, 'WLWLL'], ['Big Server', 'Clay', false, 38, 'WL']
];
const COTES = [1.85, 1.72, 2.1, 1.95, 1.66, 2.25];
function saison(BK) {
  const S = BK.Store;
  let n = 0;
  const bets = SAISON.flatMap(([style, surface, indoor, speed, issues]) => [...issues].map(r => {
    const k = n++, jour = BK.U.addDays('2026-01-05', k * 4), res = r === 'W' ? 'won' : 'lost', odds = COTES[k % COTES.length];
    return S.normalizeBet({ id: 'saison-' + String(k).padStart(4, '0'), betDate: jour, eventDate: jour, sport: 'Tennis', competition: 'Tournoi', bookmaker: 'Winamax', totalOdds: odds, stake: 10, status: res,
      selections: [{ sport: 'Tennis', event: 'Joueur A – Joueur B', market: 'Vainqueur du match', pick: 'Joueur A', mk: { type: 'winner', side: 'A' }, odds, result: res,
        mu: { id: 'saison-' + k, src: 'atp', circuit: 'ATP', tournament: 'Tournoi', surface, indoor, day: jour, start: Date.parse(jour + 'T13:00:00Z'), pa: 'Joueur A', pb: 'Joueur B', arch: ['Solide Polyvalent', style], speed } }] });
  }));
  return { settings: S.cleanSettings({ initialBankroll: 500 }), bets, mvts: [] };
}
function matchup(BK) {
  const d = saison(BK), g = BK.Stats.global(d);
  return graphique(BK, d, AXES_MU, 'Exemple : N paris de tennis fictifs, ' + euros(BK, g.profit) + ' au total, comptés par l\'outil.');
}

/* ── Entre potes : ce que dit Karim, ce qu'il a joué, où il en est ───────── */
const VANTARD = 'karim', VANTARDISE = 'Les gars, ce mois-ci je suis injouable\u00a0🔥';
/** Il faut autant de paris réglés dans le mois pour être classé (js/potes.js). */
const CLASSE = +/\bvar MIN = (\d+);/.exec(fs.readFileSync(path.resolve(__dirname, '..', 'js', 'potes.js'), 'utf8'))[1];
/** Le groupe d'exemple : ses gens, le pari de Karim avec ses commentaires, le classement. */
function groupe(BK) {
  const demander = (geste, p) => BK.PotesExemple.repondre(geste, p || {});
  demander('etat');
  const f = demander('fil'), carte = f.fil.find(c => c.u === VANTARD), gens = {};
  f.groupe.membres.forEach(m => { gens[m.u] = m; });
  return { gens, carte, com: demander('commentaires', { u: carte.u, id: carte.id }).com, rangs: demander('classement').lignes.filter(x => x.n >= CLASSE).sort((a, b) => b.y - a.y) };
}
function potes(BK) {
  const { U, Cartes: C } = BK, { gens, carte: c, com, rangs } = groupe(BK), k = gens[VANTARD], rire = c.re.find(r => r.s === 'rire'), mot = com.filter(x => x.u === VANTARD).pop();
  const ico = i => '<svg class="i" aria-hidden="true"><use href="#i-' + i + '"/></svg>';
  const bulle = t => '        <p class="bulle" style="--c:' + C.COUL[k.couleur][0] + '">' + C.av(k) + '<span><b>' + U.esc(k.pseudo) + '</b> ' + U.esc(t) + '</span></p>\n';
  return '\n      <div class="fil">\n' + bulle(VANTARDISE) +
    '        <div class="fil-t">\n          <p class="fil-h"><b>' + U.esc(k.pseudo) + '</b><span>hier</span></p>\n' +
    '          <p class="fil-p"><b>Combiné, ' + c.sel.length + ' lignes</b><span>' + C.un(c.mise) + ' à ' + U.odds(c.cote) + '</span></p>\n' +
    '          <ul>' + c.sel.map(s => { const ok = s.result === 'won'; return '<li' + (ok ? '' : ' class="ko"') + '>' + ico(ok ? 'check' : 'non') + U.esc(s.pick) + '<span class="vh">, ' + (ok ? 'gagné' : 'perdu') + '</span></li>'; }).join('') + '</ul>\n' +
    '          <p class="fil-r"><i>Perdu</i><em>' + C.un(c.gain, true) + '</em></p>\n        </div>\n' +
    '        <button type="button" class="re" aria-pressed="false"><span class="vh">Réagir\u00a0: drôle, </span><span aria-hidden="true">😂</span> <b>' + rire.n + '</b></button>\n' + bulle(mot.t) + '      </div>\n' +
    '      <div class="rang">\n        <h3>Classement du mois</h3>\n        <ol>\n' + rangs.map(r => '          <li' + (r.u === VANTARD ? ' class="lui"' : '') + '>' + C.av(gens[r.u]) + '<b>' + U.esc(gens[r.u].pseudo) + '</b><small>' + r.g + '/' + r.d + '<span> gagnés</span></small><em class="' + (r.y < 0 ? 'ko' : 'ok') + '">' + U.pct(r.y) + '</em></li>\n').join('') +
    '        </ol>\n        <p>Au yield, dès ' + CLASSE + ' paris réglés dans le mois. Tous comptent, on ne trie pas.</p>\n      </div>\n      ';
}

/* ── Il vient d'une autre appli : son fichier, et ce qu'il devient ici ───── */
// Treize mois de paris inventés, toujours les mêmes : [match, pari, cote habituelle].
const AFFICHES = [['PSG - Lyon', 'PSG', 1.55], ['Lens - Lille', 'Lens', 2.1], ['Real - Betis', 'Real', 1.4], ['Arsenal - Chelsea', 'Arsenal', 1.95], ['Marseille - Nice', 'Nice', 3.1],
  ['Sinner - Zverev', 'Sinner', 1.62], ['Alcaraz - Ruud', 'Alcaraz', 1.3], ['Fils - Rublev', 'Fils', 2.05], ['Lakers - Celtics', 'Celtics', 1.75], ['Spurs - Rockets', 'Spurs', 1.9],
  ['Toulouse - Toulon', 'Toulouse', 1.45], ['Bayern - Dortmund', 'Bayern', 1.65], ['Monaco - Rennes', 'Monaco', 1.85], ['Swiatek - Gauff', 'Gauff', 2.35]];
const IMPRIMEES = 7;
/** Le fichier : une ligne par pari, W ou L, comme en écrivent les applis de suivi. */
function fichier(BK) {
  let g = 46 * 7919;
  const de = n => (g = g * 16807 % 2147483647) % n, l = ['date;match;pari;cote;mise;res;profit'], fr = v => String(v).replace('.', ',');
  for (let i = 0; i < 312; i++) {
    const [match, pari, base] = AFFICHES[de(AFFICHES.length)], cote = +(base + (de(7) - 3) * 0.05).toFixed(2), mise = [10, 10, 15, 20, 25][de(5)], gagne = de(1000) < 1000 / cote;
    const [a, m, j] = BK.U.addDays('2025-11-23', Math.floor(i * 1.26)).split('-');
    l.push([j + '/' + m + '/' + a.slice(2), match, pari, cote.toFixed(2).replace('.', ','), mise, gagne ? 'W' : 'L', fr(gagne ? +(mise * (cote - 1)).toFixed(2) : -mise)].join(';'));
  }
  return l;
}
/** Le même fichier passé par l'import de l'outil. */
function transfere(BK) {
  const l = fichier(BK), t = BK.Import.tableaux([{ nom: 'export.csv', feuilles: [{ nom: 'export', lignes: BK.Tableau.lireCSV(l.join('\n')).lignes }] }])[0], r = BK.Import.convertir(t.donnees, t.carte, { entete: t.entete });
  const jours = r.paris.map(b => b.eventDate).sort(), mois = Math.round(BK.U.dayDiff(jours[0], jours[jours.length - 1]) / 30.44);
  return { l, n: r.paris.length, mois, ecartes: r.erreurs.length, la: r.fichier.profit, ici: r.fichier.site, compares: r.fichier.n };
}
function transfert(BK) {
  const esc = BK.U.esc, r = transfere(BK), m = v => esc(euros(BK, v));
  if (r.ecartes || r.compares !== r.n || Math.abs(r.la - r.ici) > 0.004 || r.n !== r.l.length - 1) throw new Error('le compte n\'est pas bon : ' + JSON.stringify(Object.assign({}, r, { l: 0 })));
  return '\n      <div class="ve-l" aria-hidden="true">' + [r.l[0]].concat(r.l.slice(-IMPRIMEES)).map(x => '<p>' + esc(x) + '</p>').join('') + '</div>\n' +
    '      <div class="ve-o"><div class="ve-t">\n        <p class="tk-h"><b>Transfert</b><span>Exemple</span></p>\n        <p class="ve-n"><b>' + r.n + ' paris</b><span>' + r.mois + ' mois</span></p>\n' +
    '        <dl><div><dt>Profit dans l\'autre appli</dt><dd>' + m(r.la) + '</dd></div><div><dt>Profit ici</dt><dd>' + m(r.ici) + '</dd></div></dl>\n        <p class="ve-c"><i>Le compte est bon</i></p>\n      </div></div>\n      ';
}

const BLOCS = { bilan, ticket: tickets, gestes, decoupes, matchup, potes, transfert };
/** Un bloc tel qu'il est écrit dans la page. */
function dansLaPage(nom) {
  const s = fs.readFileSync(PAGE, 'utf8'), debut = '<!-- ' + nom + ' -->', a = s.indexOf(debut), b = s.indexOf('<!-- /' + nom + ' -->');
  return a === -1 || b === -1 ? null : { s, a: a + debut.length, b, bloc: s.slice(a + debut.length, b) };
}

module.exports = { EXEMPLES, GESTES, AXES, AXES_MU, BLOCS, etapes, compris, decoupe, exemple, resultat, saison, groupe, transfere, dansLaPage };

if (require.main === module) {
  global.window = global;
  ['config', 'core', 'sports', 'markets', 'tournois', 'abandon', 'settle', 'stats', 'cartes', 'mu', 'prog', 'noms', 'phrase', 'store', 'styles', 'ocr', 'demo', 'potes-exemple', 'profil', 'tableau', 'colonnes', 'titres', 'import'].forEach(f => require(path.resolve(__dirname, '..', 'js', f + '.js')));
  Object.keys(BLOCS).forEach(nom => {
    const p = dansLaPage(nom), h = BLOCS[nom](global.BK);
    if (!p) throw new Error('index.html : repères « ' + nom + ' » introuvables');
    if (p.bloc !== h) fs.writeFileSync(PAGE, p.s.slice(0, p.a) + h + p.s.slice(p.b));
    console.log('index.html, ' + nom + ' : ' + (p.bloc === h ? 'à jour.' : 'réécrit.'));
  });
}
