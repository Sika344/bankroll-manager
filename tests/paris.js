/* ══════════════════════════════════════════════════════════════════════════
   Tous les paris que le site sait écrire dans un sport (hors paris sur un
   joueur) : chaque marché, avec chaque valeur qui change la phrase. Pour les
   allers-retours : écrit par le site, relu par le site, gardé, retourné,
   réglé. Un marché ajouté à js/markets.js ou à js/precis.js est essayé sans
   rien écrire de plus ici, sauf s'il lui faut un champ nouveau.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

/* Lignes vraisemblables : au basket, « plus de 1,5 point » pour une équipe n'est pas un pari. */
const LIGNES = {
  games_ou: [22.5, 21], sets_ou: [2.5], games_hcp: [3.5, 1], sets_hcp: [1.5], corners: [9.5, 10], cards: [4.5], rounds: [2.5, 1.5],
  set_ou: [9.5, 10], set_hcp: [1.5, 2], games_player: [12.5, 10], pts_ou: [180.5], pts_hcp: [5.5]
};
const nombre = t => +String(t).replace(',', '.');

module.exports = function paris(BK, sport) {
  const { Markets: M, Sports: S, Precis: P } = BK, I = S.info(sport), out = [];
  const total = nombre(I.exTotal || '2,5'), hcp = Math.abs(nombre(I.exHcp || '-1,5'));
  const lignes = type => {
    if (LIGNES[type]) return LIGNES[type];
    // Un handicap rond se lit « à trois issues » là où le nul existe : celui-là a son propre marché (hcp3).
    if (type === 'hcp') return I.draw ? [hcp, 0.5, 0.25] : [hcp, 1, 0.5];
    if (type === 'ht_total') return [Math.floor(total / 2) + 0.5];
    if (type === 'team_total') return [Math.floor(total / 2) + 0.5].concat(total < 20 ? [1] : []);
    if (P.est(type)) return [Math.abs(nombre(P.exemple(P.semer({ type }, null, sport), I)))];
    return type === 'total' ? [total, Math.floor(total)] : [total];
  };
  const VALEURS = {
    side: () => ['A', 'B'].map(side => ({ side })), yes: () => [true, false].map(yes => ({ yes })), ou: () => ['over', 'under'].map(ou => ({ ou })),
    // Pas de nul au tennis, ni pour le vainqueur d'un match de basket.
    side3: t => (t === 'res_total' && !I.draw ? ['A', 'B'] : ['A', 'B', 'X']).map(side => ({ side })),
    line: t => (M.NEEDS[t].includes('ou') ? lignes(t).map(line => ({ line })) : lignes(t).flatMap(line => [{ line: -line }, { line }])),
    iline: () => [-1, 1, 2].map(line => ({ line })), dc: () => ['1X', 'X2', '12'].map(dc => ({ dc })), par: () => ['even', 'odd'].map(par => ({ par })),
    mf: () => ['AA', 'AX', 'AB', 'XA', 'XX', 'XB', 'BA', 'BX', 'BB'].map(mf => ({ mf })), mf2: () => ['AA', 'AB', 'BA', 'BB'].map(mf => ({ mf })),
    fin: () => Object.keys(M.FINS).map(fin => ({ fin })), score: () => M.SCORES.map(score => ({ score })), jscore: () => P.SCORES_SET.map(score => ({ score })),
    gscore: () => (I.kind === 'sets' ? ['3-1', '0-3'] : ['2-1', '0-0', '1-3']).map(score => ({ score })),
    set: t => (P.T[t].sets || [1, 2, 3, 4, 5]).map(set => ({ set })), per: t => P.morceaux(t, sport).map(per => ({ per })), per3: () => ['h1', 'h2', 'eg'].map(per => ({ per })),
    n: t => P.T[t].n.map(n => ({ n })), quoi: t => P.T[t].quoi.map(quoi => ({ quoi })),
    // « 4 buts ou plus » se relit « plus de 3,5 buts » : le même pari, sous son nom courant.
    bornes: t => [{ min: 2, max: 3 }, { min: 1, max: 1 }, { min: 2, max: 2 }, { min: 1, max: 12 }].concat(t === 'margin' ? [{ min: 4 }, { min: 1 }] : [{ min: 0, max: 0 }, { min: 0, max: 1 }])
  };
  I.markets.filter(t => t !== 'other' && !/^p_/.test(t)).forEach(type => {
    let l = [{ type }];
    M.NEEDS[type].forEach(k => {
      if (!VALEURS[k]) throw new Error('tests/paris.js : que mettre dans « ' + k + ' » (' + type + ') ?');
      const v = VALEURS[k](type);
      l = l.flatMap(mk => v.map(x => Object.assign({}, mk, x)));
    });
    out.push(...l);
  });
  return out;
};
/** n paris par marché, bien répartis (les essais plus lents). */
module.exports.quelques = function (BK, sport, n) {
  const par = new Map();
  module.exports(BK, sport).forEach(mk => par.set(mk.type, (par.get(mk.type) || []).concat([mk])));
  return [...par.values()].flatMap(l => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.round(i * (l.length - 1) / (n - 1))])));
};
/** Deux camps connus de js/noms.js, par sport. */
module.exports.CAMPS = {
  Tennis: ['Jannik Sinner', 'Casper Ruud'], Football: ['Lyon', 'Lille', 'Ousmane Dembélé'], Basketball: ['Los Angeles Lakers', 'Boston Celtics', 'LeBron James'], Rugby: ['La Rochelle', 'Clermont', 'Antoine Dupont'],
  Hockey: ['Boston Bruins', 'Edmonton Oilers', 'Connor McDavid'], Handball: ['Montpellier', 'Nantes'], Volleyball: ['Tours', 'Chaumont'], MMA: ['Ciryl Gane', 'Tom Aspinall'], Boxe: ['Oleksandr Usyk', 'Tyson Fury'],
  'Football US': ['Kansas City Chiefs', 'Buffalo Bills', 'Patrick Mahomes'], Baseball: ['New York Yankees', 'Boston Red Sox', 'Aaron Judge'], eSport: ['Vitality', 'G2'], Snooker: ['Judd Trump', 'Mark Selby']
};
