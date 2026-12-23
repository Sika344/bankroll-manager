/* ══════════════════════════════════════════════════════════════════════════
   Le ticket rapide montré sur l'accueil : son texte, lu par le vrai moteur.

     node tests/vitrine.js        réécrit le bloc « vitrine » d'index.html

   Ce bloc est écrit d'avance dans la page : il s'affiche avant les scripts,
   et js/vitrine.js n'a plus qu'à l'animer. Chaque morceau du ticket porte le
   nombre de lettres (data-p) auquel le site l'a compris.
   tests/unitaires.js vérifie que la page dit bien ce que le site lit.
   ════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs'), path = require('path');
const PAGE = path.resolve(__dirname, '..', 'index.html'), DEBUT = '<!-- vitrine -->', FIN = '<!-- /vitrine -->';

// matchup : ce que MatchUp Premium ajoute à un pari de tennis. Relevé inventé, comme tout l'exemple.
const EXEMPLES = [
  { nom: 'tennis', t: 'Sinner bat Ruud, 20 € à 1,85 winamax', matchup: { speed: 66, elo: [2180, 2000], form: [0.78, 0.64], full: true } },
  { nom: 'buteurs', t: 'PSG Lyon : Dembélé et Barcola buteurs, 10 € à 6 betclic' },
  { nom: 'combiné', t: 'Alcaraz bat Zverev et Lakers bat Boston, 5 € à 2,60 unibet' }
];
const RELEVE = 'Court rapide · Elo +180 · forme 78 % / 64 %';

const ico = n => '<svg class="i" aria-hidden="true"><use href="#i-' + n + '"/></svg>';

/** Le ticket d'une phrase, morceau par morceau : l0, l1 (les lignes), cote, mise, livre, gain. Rien de ce que le site demanderait encore. */
function ticket(BK, o, t) {
  const { U, Markets: M, Sports: SP } = BK, d = BK.Phrase.lire(t, o), p = {};
  if (!d) return p;
  d.lignes.forEach((s, i) => {
    if (s.rien || !s.mk || s.deduit || s.incertain || !s.nomA || !(s.nomB || M.surJoueur(s.mk))) return;
    // Le choix, puis le match. Le marché ne se dit que s'il n'est pas dans le choix (« Sinner » : il gagne ; « Dembélé buteur »).
    const x = M.describe(s.mk, s.nomA, s.nomB, s.sport), match = [s.nomA, s.nomB].filter(Boolean).join(' – '), dit = M.surJoueur(s.mk) || s.mk.type === 'winner';
    p['l' + i] = '<span class="flag">' + SP.icon(s.sport) + '</span><span class="xp-m"><b>' + U.esc(x.pick) + '</b><small>' + U.esc(dit ? match : match + ' · ' + x.market) + '</small></span>';
  });
  const cote = d.lignes.length === 1 ? d.lignes[0].odds || d.cote : d.cote;
  if (cote) p.cote = U.odds(cote);
  if (d.mise) p.mise = U.money(d.mise, 'EUR').replace(',00', '');
  if (d.livre) p.livre = d.livre;
  if (cote && d.mise) p.gain = U.money(d.mise * cote, 'EUR');
  return p;
}

/** Ce que la phrase donne, et la lettre où chaque morceau est compris. */
function etapes(BK, t) {
  const o = { noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: null, bankroll: null, auj: '2026-12-22', now: Date.parse('2026-12-22T15:00:00Z'), sport: null };
  const d = BK.Phrase.lire(t, o), fin = ticket(BK, o, t), des = {};
  for (let n = 1; n <= t.length; n++) {
    const p = ticket(BK, o, t.slice(0, n));
    Object.keys(fin).forEach(k => { if (!des[k] && p[k] === fin[k]) des[k] = n; });
  }
  return { fin, des, manque: [...d.manque], lignes: d.lignes.length };
}

function html(BK) {
  const esc = BK.U.esc, lus = EXEMPLES.map(x => Object.assign({ x }, etapes(BK, x.t)));
  const bloc = ({ x, fin, des, lignes }, i) => {
    const l = [...Array(lignes).keys()].map(n => '<div class="xp-l" data-p="' + des['l' + n] + '">' + fin['l' + n] + '</div>');
    if (x.matchup) l.push('<div class="vit-m" data-p="' + (des.l0 + 3) + '"><b>' + ico('tennis') + 'Avec MatchUp Premium</b><small>' + esc(RELEVE) + '</small></div>');
    return '      <div class="vit-e' + (i ? '' : ' on') + '" data-t="' + esc(x.t) + '">\n        ' + l.join('\n        ') + '\n        <dl class="vit-g">' +
      [['Cote', 'cote'], ['Mise', 'mise'], ['Site', 'livre'], ['Gain potentiel', 'gain']].map(([nom, k]) => '<div><dt>' + nom + '</dt><dd data-p="' + des[k] + '">' + esc(fin[k]) + '</dd></div>').join('') + '</dl>\n      </div>';
  };
  return `
    <div class="card-h"><h3>${ico('zap')}Tu écris, le ticket se remplit</h3><span class="chip">Exemple</span></div>
    <button type="button" class="xp-in vit-p" data-act="vitrine" data-phrase="1"><span class="vh">Ouvrir cet exemple dans le ticket rapide : </span>
      <span class="vit-t">${EXEMPLES.map(x => '<span class="vit-z">' + esc(x.t) + '</span>').join('')}<span data-v="t">${esc(EXEMPLES[0].t)}</span></span><span class="xp-b xp-mic">${ico('mic')}</span>
    </button>
    <p class="vh">Tu écris « ${esc(EXEMPLES[0].t)} » : le site trouve le match, ton choix, la cote, la mise, le site de paris et le gain potentiel. Pareil pour un buteur ou un combiné.</p>
    <div class="vit-l" aria-hidden="true">
${lus.map(bloc).join('\n')}
    </div>
    <div class="vit-f"><button type="button" class="btn btn-primary" data-act="vitrine">Essaie avec ton pari</button><span class="vit-d" role="group" aria-label="Exemples">${EXEMPLES.map((x, i) => '<button type="button" data-act="vit-voir" data-i="' + i + '" aria-pressed="' + !i + '" aria-label="Exemple ' + (i + 1) + ' : ' + x.nom + '"></button>').join('')}</span></div>
  `;
}

/** Le bloc écrit dans la page. */
function dansLaPage() {
  const s = fs.readFileSync(PAGE, 'utf8'), a = s.indexOf(DEBUT), b = s.indexOf(FIN);
  return { s, a: a + DEBUT.length, b, bloc: a === -1 || b === -1 ? null : s.slice(a + DEBUT.length, b) };
}

module.exports = { EXEMPLES, RELEVE, etapes, html, dansLaPage };

if (require.main === module) {
  global.window = global;
  ['config', 'core', 'sports', 'markets', 'tournois', 'abandon', 'settle', 'stats', 'mu', 'prog', 'noms', 'phrase'].forEach(f => require(path.resolve(__dirname, '..', 'js', f + '.js')));
  const p = dansLaPage(), h = html(global.BK);
  if (p.bloc == null) throw new Error('index.html : repères ' + DEBUT + ' … ' + FIN + ' introuvables');
  if (p.bloc === h) console.log('index.html est à jour.');
  else { fs.writeFileSync(PAGE, p.s.slice(0, p.a) + h + p.s.slice(p.b)); console.log('index.html : bloc « vitrine » réécrit.'); }
}
