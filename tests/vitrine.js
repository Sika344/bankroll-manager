/* ══════════════════════════════════════════════════════════════════════════
   La page de vente (index.html) : ce qui y montre l'outil est fait par l'outil.

     node tests/vitrine.js        réécrit les blocs marqués d'index.html

   - ticket : les tickets d'exemple, lus par le vrai moteur (js/phrase.js).
     Chaque morceau porte le nombre de lettres (data-p) auquel le site l'a
     compris : js/accueil.js n'a plus qu'à l'animer.
   - decoupes : « où tu gagnes, où tu perds », calculé par js/stats.js sur les
     données d'exemple (js/demo.js), fictives et signalées comme telles.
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
function decoupes(BK) {
  const d = exemple(BK), esc = BK.U.esc, n = BK.Stats.global(d).nSettled, t = AXES.map(x => decoupe(BK, d, x));
  return '\n        <div class="ou-c" role="group" aria-label="Découper par">' + AXES.map((x, i) => '<button type="button" data-ou="' + i + '" aria-pressed="' + !i + '">' + x.nom + '</button>').join('') + '</div>\n' +
    '        <div class="ou-z">\n' + t.map((l, i) => {
      const max = Math.max(...l.map(y => Math.abs(y[2])));
      return '          <ul class="ou-l' + (i ? '' : ' on') + '" aria-label="Résultat par ' + AXES[i].nom.toLowerCase() + '">\n' + l.map(([nom, k, p]) =>
        '            <li class="' + (p < 0 ? 'ko' : 'ok') + '"><span>' + esc(nom) + '<small>' + k + ' paris</small></span><i style="--w:' + Math.max(1, Math.round(100 * Math.abs(p) / max)) + '%"></i><b>' + esc(euros(BK, p)) + '</b></li>\n').join('') + '          </ul>\n';
    }).join('') + '        </div>\n        <p class="ou-n">Exemple : ' + n + ' paris fictifs, comptés par l\'outil.</p>\n        ';
}

const BLOCS = { ticket: tickets, decoupes: decoupes };
/** Un bloc tel qu'il est écrit dans la page. */
function dansLaPage(nom) {
  const s = fs.readFileSync(PAGE, 'utf8'), debut = '<!-- ' + nom + ' -->', a = s.indexOf(debut), b = s.indexOf('<!-- /' + nom + ' -->');
  return a === -1 || b === -1 ? null : { s, a: a + debut.length, b, bloc: s.slice(a + debut.length, b) };
}

module.exports = { EXEMPLES, AXES, BLOCS, etapes, decoupe, exemple, dansLaPage };

if (require.main === module) {
  global.window = global;
  ['config', 'core', 'sports', 'markets', 'tournois', 'abandon', 'settle', 'stats', 'mu', 'prog', 'noms', 'phrase', 'store', 'demo'].forEach(f => require(path.resolve(__dirname, '..', 'js', f + '.js')));
  Object.keys(BLOCS).forEach(nom => {
    const p = dansLaPage(nom), h = BLOCS[nom](global.BK);
    if (!p) throw new Error('index.html : repères « ' + nom + ' » introuvables');
    if (p.bloc !== h) fs.writeFileSync(PAGE, p.s.slice(0, p.a) + h + p.s.slice(p.b));
    console.log('index.html, ' + nom + ' : ' + (p.bloc === h ? 'à jour.' : 'réécrit.'));
  });
}
