/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — les marchés précis (BK.Precis)

   Un set, une mi-temps, un quart-temps, un écart, les corners d'une équipe,
   une qualification… : ce qui se règle avec autre chose que « qui gagne » et
   « combien ». Un seul tableau, T, dit tout de chaque marché : son nom, ce
   qu'il lui faut, comment il s'écrit, comment il se juge. js/markets.js,
   js/settle.js, js/abandon.js, js/resultats.js et js/form.js s'y réfèrent.

   sel.mk porte, en plus de ce que décrit js/markets.js :
     set       1 à 5 : le set dont on parle (tennis)
     per       'h1' 'h2' mi-temps · 'q1'…'q4' quart-temps · 'p1'…'p3' périodes
               du hockey · 's1'…'s5' sets du volley ; ht_most : 'eg' = autant
     n         un nombre exact (sets du match, round de la fin d'un combat),
               ou le nombre de matchs d'un pari qui en réunit plusieurs
     min, max  une fourchette (2 à 3 buts, écart de 1 à 12) ; sans max : « ou plus »
     quoi      'corners' 'cards' 'sot' (tirs cadrés) 'shots' 'fouls' 'offs' ;
               au tennis 'aces' 'df' (doubles fautes) 'breaks'

   Des TYPES nouveaux, jamais un champ de plus sur un ancien : un téléphone qui
   a gardé une vieille version du site ne connaît pas « set_ou » et ne règle
   rien ; il aurait pris « games_ou » pour le total du match. Pour la même
   raison, le 1er set et la 1re mi-temps gardent leurs types d'origine (set1,
   ht_res, ht_total) : chaque pari ne s'écrit que d'une façon.

   LECTURE d'un ticket ou d'une phrase (lireTennis, lireEquipes, lireMulti) : tout ce qui
   est compris est ôté du texte ; s'il reste un mot que rien n'explique, on ne
   devine pas (null), et le pari reste en toutes lettres.

   Ni DOM ni stockage : chargé tel quel par les bancs Node.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  function M() { return BK.Markets; }
  function SP() { return BK.Sports; }
  function SE() { return BK.Settle; }

  /* ── Les mots ─────────────────────────────────────────────────────────── */
  /* Un morceau de match : [son nom, « en … »]. */
  var PER = {
    h1: ['1re mi-temps', 'en 1re mi-temps'], h2: ['2e mi-temps', 'en 2e mi-temps'],
    q1: ['1er quart-temps', 'au 1er quart-temps'], q2: ['2e quart-temps', 'au 2e quart-temps'], q3: ['3e quart-temps', 'au 3e quart-temps'], q4: ['4e quart-temps', 'au 4e quart-temps'],
    p1: ['1re période', 'en 1re période'], p2: ['2e période', 'en 2e période'], p3: ['3e période', 'en 3e période'],
    s1: ['1er set', 'au 1er set'], s2: ['2e set', 'au 2e set'], s3: ['3e set', 'au 3e set'], s4: ['4e set', 'au 4e set'], s5: ['5e set', 'au 5e set']
  };
  var MT = ['h1', 'h2'], QT = ['h1', 'h2', 'q1', 'q2', 'q3', 'q4'];
  var MORCEAUX = { 'Football': MT, 'Rugby': MT, 'Handball': MT, 'Hockey': ['p1', 'p2', 'p3'], 'Basketball': QT, 'Football US': QT, 'Volleyball': ['s1', 's2', 's3', 's4', 's5'] };
  /* Ce qu'on compte pendant un match : [un, plusieurs, le nom du marché du match, celui d'une équipe]. */
  var QUOI = {
    corners: ['corner', 'corners'], cards: ['carton', 'cartons'], sot: ['tir cadré', 'tirs cadrés'], shots: ['tir', 'tirs'], fouls: ['faute', 'fautes'], offs: ['hors-jeu', 'hors-jeu'],
    aces: ['ace', 'aces'], df: ['double faute', 'doubles fautes'], breaks: ['break', 'breaks']
  };
  var SERVICE = ['aces', 'df', 'breaks'];
  var SCORES_SET = ['6-0', '6-1', '6-2', '6-3', '6-4', '7-5', '7-6'];
  /* Un pari sur plusieurs matchs en réunit de 2 à 20. */
  var NB_MATCHS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

  function finite(v) { return typeof v === 'number' && isFinite(v); }
  function entier(v) { return finite(v) && Math.round(v) === v; }
  function fr(v) { return finite(v) ? String(v).replace('.', ',') : '?'; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function rangSet(n) { return n === 1 ? '1er' : n ? n + 'e' : '?'; }
  function nomPer(p) { return (PER[p] || ['?', '?'])[0]; }
  function en(p) { return (PER[p] || ['?', '?'])[1]; }
  function du(p) { return (/^[hp]/.test(p || '') ? 'de la ' : 'du ') + nomPer(p); }
  function sens(mk) { return mk.ou === 'under' ? 'moins de ' : 'plus de '; }
  function OuiNon(mk) { return mk.yes === false ? 'Non' : 'Oui'; }
  /** « Lyon n'encaisse pas », « Lyon encaisse » : un pari oui / non sur un camp se dit en entier. */
  function phrase(mk, qui, oui, non) { return qui + ' ' + (mk.yes === false ? non : oui); }
  function quoi(mk, n) { return (QUOI[mk.quoi] || ['?', '?'])[Math.abs(n) >= 2 ? 1 : 0]; }
  /** « d'aces », « de breaks ». */
  function deQuoi(mk) { var q = quoi(mk, 2); return (/^[aeiou]/.test(q) ? 'd\'' : 'de ') + q; }
  /** « plus de 9,5 jeux » ; u : fonction nombre → unité. */
  function combien(mk, u) { return sens(mk) + fr(mk.line) + ' ' + u(mk.line); }
  function jeux(n) { return Math.abs(n) >= 2 ? 'jeux' : 'jeu'; }
  function points(n) { return Math.abs(n) >= 2 ? 'points' : 'point'; }
  /** « une mi-temps », « une période », « un quart-temps » : le morceau dont parlent les marchés d'un sport. */
  function unMorceau(I) { return I.kind === 'sets' ? 'un set' : I.kind === 'points' ? 'une mi-temps ou un quart-temps' : I.ot ? 'une période' : 'une mi-temps'; }
  function dUn(I) { return I.kind === 'sets' ? 'd\'un set' : I.kind === 'points' ? 'd\'un quart-temps ou de la 2e mi-temps' : I.ot ? 'de la 2e ou 3e période' : 'de la 2e mi-temps'; }
  /** L'unité comptée dans un morceau de match : les points au volley, celle du sport ailleurs. */
  function uniteDe(sport) { return SP().kind(sport) === 'sets' ? points : function (n) { return SP().unit(sport, n); }; }
  /** « 2 buts », « 2 à 3 buts », « 13 points ou plus ». */
  function fourchette(mk, u) {
    if (!entier(mk.min)) return '?';
    if (!entier(mk.max)) return mk.min + ' ' + u(mk.min) + ' ou plus';
    return mk.max === mk.min ? mk.min + ' ' + u(mk.min) : mk.min + ' à ' + mk.max + ' ' + u(mk.max);
  }

  /* ── Juger : ce que valent les faits ──────────────────────────────────── */
  function signe(x) { return x > 1e-9 ? 'won' : x < -1e-9 ? 'lost' : 'void'; }
  function camp(s) { return s[0] > s[1] ? 'A' : s[0] < s[1] ? 'B' : 'X'; }
  function dit(v) { return v ? 'won' : 'lost'; }
  function plusMoins(mk, n) { return SE().quart(mk.line, function (l) { return signe(mk.ou === 'over' ? n - l : l - n); }); }
  /** Deux paris en un : une ligne ronde atteinte pile se règle de plusieurs façons, on ne tranche pas. */
  function net(res) { return res === 'won' || res === 'lost' ? res : null; }
  /** Toutes les lectures possibles donnent le même sort ? Lui. Sinon, null. */
  function accord(l) { return l.length && l.every(function (x) { return x === l[0]; }) ? l[0] : null; }

  /** Le score d'un morceau, vu de A : [[a, b]…] (toutes les lectures possibles), 'void' (pas joué), null (on ne sait pas).
   *  Au basket et en NFL, la 2e mi-temps compte la prolongation chez un bookmaker sur deux : les deux lectures. */
  function morceau(r, per, I) {
    var k = per.charAt(0), i = +per.charAt(1) - 1, q = r.q, fin = entier(r.a) && entier(r.b), m = r.m || (fin && !r.a && !r.b ? [0, 0] : null), x;
    if (k === 's') return !q || !fin || q.length !== r.a + r.b ? null : q[i] ? [q[i]] : 'void';
    if (per === 'h1' || per === 'p1') return m ? [m] : q && q[0] && per === 'p1' ? [q[0]] : null;
    if (k === 'q' || k === 'p') return q && q[i] ? [q[i]] : null;
    if (!m || !fin) return null;
    x = [r.a - m[0], r.b - m[1]];
    if (x[0] < 0 || x[1] < 0) return null;
    if (I.kind !== 'points') return [x];
    // Prolongation : connue si les quatre quart-temps le sont ; sinon le total ne dit pas ce qu'elle a donné.
    if (q && q.length >= 4) return r.prol || x[0] !== q[2][0] + q[3][0] || x[1] !== q[2][1] + q[3][1] ? [x, [q[2][0] + q[3][0], q[2][1] + q[3][1]]] : [x];
    return r.prol === false ? [x] : null;
  }
  /** Juge un morceau de match ; f reçoit son score [a, b] vu de A. */
  function surMorceau(f) {
    return function (mk, r, I) {
      var l = morceau(r, mk.per, I);
      return l === 'void' ? 'void' : l && accord(l.map(function (s) { return f(mk, s, I); }));
    };
  }
  /** Les deux mi-temps ensemble. f(mk, s1, s2). */
  function surDeux(f) {
    return function (mk, r, I) {
      var a = morceau(r, 'h1', I), b = morceau(r, 'h2', I);
      return a && b && accord(b.map(function (s) { return f(mk, a[0], s, I); }));
    };
  }
  function de(mk, s) { return s[mk.side === 'A' ? 0 : 1]; }
  function face(mk, s) { return s[mk.side === 'A' ? 1 : 0]; }
  /** Au score final [a, b]. */
  function auScore(f) { return function (mk, r) { return entier(r.a) && entier(r.b) ? f(mk, [r.a, r.b], r) : null; }; }
  function dc(mk, s) { return mk.dc.indexOf({ A: '1', B: '2', X: 'X' }[camp(s)]) !== -1; }
  function deuxMarquent(s) { return s[0] > 0 && s[1] > 0; }
  /** Deux conditions : perdu dès que l'une l'est ; gagné si les deux le sont. */
  function et(a, res) { return a === false || res === 'lost' ? 'lost' : net(res); }
  function dans(mk, n) { return n >= mk.min && (!entier(mk.max) || n <= mk.max); }

  /** Une statistique du match [a, b] ; les cartons ont trois lectures (un rouge vaut un, deux, ou ne compte pas). */
  function stats(mk, r) {
    if (mk.quoi === 'cards') {
      return r.jaunes && r.rouges ? [0, 1, 2].map(function (p) { return [r.jaunes[0] + p * r.rouges[0], r.jaunes[1] + p * r.rouges[1]]; }) : null;
    }
    var s = { corners: r.corners, sot: r.cadres, shots: r.tirs, fouls: r.fautes, offs: r.horsjeu }[mk.quoi];
    return s ? [s] : null;
  }
  function surStats(f) { return function (mk, r) { var l = stats(mk, r); return l && accord(l.map(function (s) { return f(mk, s); })); }; }
  /** Aces, doubles fautes, breaks [ceux du camp du pari, ceux de l'autre] ; null tant que le match ne les dit pas. sc : js/settle.js, evaluate. */
  function surService(f) { return function (mk, sc) { var s = sc.serv && sc.serv[mk.quoi]; return s ? f(mk, s) : null; }; }

  // Coupes où chaque tour se joue sur un seul match : le vainqueur passe, sans autre calcul.
  var UN_MATCH = /^(?:Coupe de France|FA Cup|Coupe d'Allemagne)$/;
  /** Qui se qualifie ? Le serveur le dit parfois (v). Les tirs au but, puis la prolongation, le disent toujours ; un match gagné en 90 minutes, seulement dans une coupe à un match. */
  function qualifie(r) {
    if (r.v) return r.v === 1 ? 'A' : 'B';
    if (r.t && r.t[0] !== r.t[1]) return camp(r.t);
    // Prolongation : à égalité avant elle (sur un match ou sur deux), ce sont ses buts qui font la différence.
    if (r.p && entier(r.a) && entier(r.b)) { var x = camp([r.p[0] - r.a, r.p[1] - r.b]); return x === 'X' ? null : x; }
    if (r.p || !UN_MATCH.test(r.comp || '') || !entier(r.a) || r.a === r.b) return null;
    return camp([r.a, r.b]);
  }

  /** Les jeux d'un set joué, vus du camp du pari ; 'void' : le match s'est fini avant. sc : js/settle.js, evaluate. */
  function set(f) { return function (mk, sc) { var s = sc.sets[mk.set - 1]; return s ? f(mk, s, sc.tb[mk.set - 1]) : 'void'; }; }
  function setsDe(sc) { var g = [0, 0]; sc.sets.forEach(function (x) { g[x[0] > x[1] ? 0 : 1]++; }); return g; }
  function jeuxDe(sc) { return sc.sets.reduce(function (g, x) { return [g[0] + x[0], g[1] + x[1]]; }, [0, 0]); }

  /* ── Le tableau ───────────────────────────────────────────────────────────
     l      son nom au menu et dans l'analyse (texte, ou fonction du sport) ;
     b      ce qu'il lui faut (valid, js/markets.js ; champs, js/form.js) ;
     d      comment il s'écrit : (mk, qui, a, b, sport) → [marché, pari] ;
     t      son verdict au tennis (mk, score vu du camp du pari) ;
     j      ailleurs (mk, faits vus de A, infos du sport) ;
     s      d'où vient la réponse : 'score', 'mi' (la mi-temps), 'fiche', '' (rarement sûre) ;
            'serv' au tennis : relevée à part, quelques heures après le score (js/settle.js) ;
     hors   le score final n'en dit rien (js/markets.js, horsScore).            */
  var T = {
    /* Tennis */
    setn: { l: 'Vainqueur d\'un autre set', b: ['set', 'side'], sets: [2, 3, 4, 5],
      d: function (mk, qui) { return ['Vainqueur du ' + rangSet(mk.set) + ' set', qui]; }, t: set(function (mk, s) { return dit(s[0] > s[1]); }) },
    set_ou: { l: 'Nombre de jeux d\'un set', b: ['set', 'ou', 'line'],
      d: function (mk) { return ['Nombre de jeux du ' + rangSet(mk.set) + ' set', cap(combien(mk, jeux))]; }, t: set(function (mk, s) { return plusMoins(mk, s[0] + s[1]); }) },
    set_hcp: { l: 'Handicap jeux d\'un set', b: ['set', 'side', 'line'],
      d: function (mk, qui) { return ['Handicap jeux du ' + rangSet(mk.set) + ' set', qui + ' ' + M().signed(mk.line) + ' jeux']; },
      t: set(function (mk, s) { return SE().quart(mk.line, function (l) { return signe(s[0] + l - s[1]); }); }) },
    set_exact: { l: 'Score exact d\'un set', b: ['set', 'side', 'jscore'],
      d: function (mk, qui) { return ['Score exact du ' + rangSet(mk.set) + ' set', qui + ' ' + (mk.score || '?')]; }, t: set(function (mk, s) { return dit(s.join('-') === mk.score); }) },
    set_tb: { l: 'Tie-break dans un set', b: ['set', 'yes'],
      d: function (mk) { return ['Tie-break dans le ' + rangSet(mk.set) + ' set', OuiNon(mk)]; }, t: set(function (mk, s, tb) { return dit(!!tb === mk.yes); }) },
    set1_match: { l: '1er set / match', b: ['mf2'],
      d: function (mk, qui, a, b) { return ['1er set / match', String(mk.mf || '??').split('').map(function (c) { return c === 'A' ? a : c === 'B' ? b : '?'; }).join(' / ')]; },
      t: function (mk, sc) { var g = setsDe(sc); return dit(camp(sc.sets[0]) + camp(g) === mk.mf); } },
    games_player: { l: 'Jeux gagnés par un joueur', b: ['side', 'ou', 'line'],
      d: function (mk, qui) { return ['Jeux gagnés par un joueur', qui + ' : ' + combien(mk, jeux)]; }, t: function (mk, sc) { return plusMoins(mk, jeuxDe(sc)[0]); } },
    both_set: { l: function (I) { return 'Les deux ' + I.side.toLowerCase() + 's gagnent ' + (I.kind === 'tennis' || I.unit[0] === 'set' ? 'un set' : 'une ' + I.unit[0]); }, b: ['yes'], s: 'score',
      d: function (mk, qui, a, b, sport) { return [nom('both_set', sport), OuiNon(mk)]; },
      t: function (mk, sc) { return dit(deuxMarquent(setsDe(sc)) === mk.yes); }, j: auScore(function (mk, s) { return dit(deuxMarquent(s) === mk.yes); }) },
    sets_exact: { l: 'Nombre exact de sets', b: ['n'], n: [2, 3, 4, 5],
      d: function (mk) { return ['Nombre exact de sets', (mk.n || '?') + ' sets']; }, t: function (mk, sc) { return dit(sc.sets.length === mk.n); } },
    // « Sinner gagne en 3 sets » : 2-1, ou 3-0 en trois sets gagnants. Il gagne, et le match compte trois sets : pas besoin de savoir le format. (En 2 sets : set_score, 2-0.)
    win_sets: { l: 'Gagne en 3, 4 ou 5 sets', b: ['side', 'n'], n: [3, 4, 5],
      d: function (mk, qui) { return ['Vainqueur et nombre de sets', qui + ' gagne en ' + (mk.n || '?') + ' sets']; },
      t: function (mk, sc) { var g = setsDe(sc); return dit(g[0] > g[1] && sc.sets.length === mk.n); } },
    serv_ou: { l: 'Nombre d\'aces, de doubles fautes, de breaks', b: ['quoi', 'ou', 'line'], quoi: SERVICE, s: 'serv', hors: true,
      d: function (mk) { return ['Nombre ' + deQuoi(mk), cap(combien(mk, function (n) { return quoi(mk, n); }))]; }, t: surService(function (mk, s) { return plusMoins(mk, s[0] + s[1]); }) },
    serv_player: { l: 'Aces, doubles fautes ou breaks d\'un joueur', b: ['quoi', 'side', 'ou', 'line'], quoi: SERVICE, s: 'serv', hors: true,
      d: function (mk, qui) { return [cap(quoi(mk, 2)) + ' d\'un joueur', qui + ' : ' + combien(mk, function (n) { return quoi(mk, n); })]; }, t: surService(function (mk, s) { return plusMoins(mk, s[0]); }) },
    // Autant des deux côtés : perdu chez l'un, remboursé chez l'autre. On ne tranche pas.
    serv_most: { l: 'Joueur avec le plus d\'aces, de doubles fautes, de breaks', b: ['quoi', 'side3'], quoi: SERVICE, s: 'serv', hors: true,
      d: function (mk, qui) { return ['Joueur avec le plus ' + deQuoi(mk), mk.side === 'X' ? 'Égalité' : qui]; },
      t: surService(function (mk, s) { var c = camp(s); return mk.side === 'X' ? dit(c === 'X') : c === 'X' ? null : dit(c === 'A'); }) },
    serv_hcp: { l: 'Handicap aces, doubles fautes, breaks', b: ['quoi', 'side', 'line'], quoi: SERVICE, s: 'serv', hors: true,
      d: function (mk, qui) { return ['Handicap ' + quoi(mk, 2), qui + ' ' + M().signed(mk.line) + ' ' + quoi(mk, mk.line)]; },
      t: surService(function (mk, s) { return SE().quart(mk.line, function (l) { return signe(s[0] + l - s[1]); }); }) },

    /* Au score final */
    margin: { l: function (I) { return 'Écart ' + (I.unit[1] === 'buts' ? 'de buts' : 'de points') + ' (marge de victoire)'; }, b: ['side', 'bornes'], s: 'score',
      d: function (mk, qui, a, b, sport) { return [nom('margin', sport), qui + ' de ' + fourchette(mk, function (n) { return SP().unit(sport, n); })]; },
      j: auScore(function (mk, s) { return dit(dans(mk, de(mk, s) - face(mk, s))); }) },
    range: { l: function (I) { return 'Nombre exact de ' + I.unit[1] + ', ou fourchette'; }, b: ['bornes'], s: 'score',
      d: function (mk, qui, a, b, sport) { return [nom('range', sport), fourchette(mk, function (n) { return SP().unit(sport, n); })]; },
      j: auScore(function (mk, s) { return dit(dans(mk, s[0] + s[1])); }) },
    clean: { l: 'Une équipe n\'encaisse pas', b: ['side', 'yes'], s: 'score',
      d: function (mk, qui) { return ['N\'encaisse pas de but', phrase(mk, qui, 'n\'encaisse pas', 'encaisse')]; }, j: auScore(function (mk, s) { return dit((face(mk, s) === 0) === mk.yes); }) },
    win_nil: { l: function (I) { return I.kind === 'tennis' ? 'Gagne sans perdre un set' : 'Gagne sans encaisser'; }, b: ['side', 'yes'], s: 'score',
      d: function (mk, qui, a, b, sport) { var sans = SP().kind(sport) === 'tennis' ? 'sans perdre un set' : 'sans encaisser'; return [nom('win_nil', sport), phrase(mk, qui, 'gagne ' + sans, 'ne gagne pas ' + sans)]; },
      t: function (mk, sc) { var g = setsDe(sc); return dit((g[0] > g[1] && !g[1]) === mk.yes); }, j: auScore(function (mk, s) { return dit((de(mk, s) > 0 && !face(mk, s)) === mk.yes); }) },
    dc_total: { l: function (I) { return 'Double chance et nombre de ' + I.unit[1]; }, b: ['dc', 'ou', 'line'], s: 'score',
      d: function (mk, qui, a, b, sport) { return [nom('dc_total', sport), ditDc(mk, a, b) + ' et ' + combien(mk, function (n) { return SP().unit(sport, n); })]; },
      j: auScore(function (mk, s) { return et(dc(mk, s), plusMoins(mk, s[0] + s[1])); }) },
    dc_btts: { l: 'Double chance et les deux équipes marquent', b: ['dc', 'yes'], s: 'score',
      d: function (mk, qui, a, b) { return ['Double chance et les deux équipes marquent', ditDc(mk, a, b) + (mk.yes === false ? ' et pas de but d\'un côté' : ' et les deux équipes marquent')]; },
      j: auScore(function (mk, s) { return dit(dc(mk, s) && deuxMarquent(s) === mk.yes); }) },
    btts_total: { l: function (I) { return 'Les deux équipes marquent et nombre de ' + I.unit[1]; }, b: ['yes', 'ou', 'line'], s: 'score',
      d: function (mk, qui, a, b, sport) { return [nom('btts_total', sport), (mk.yes === false ? 'Pas de but d\'un côté' : 'Les deux équipes marquent') + ' et ' + combien(mk, function (n) { return SP().unit(sport, n); })]; },
      j: auScore(function (mk, s) { return et(deuxMarquent(s) === mk.yes, plusMoins(mk, s[0] + s[1])); }) },
    // « Multibuts » (Parions Sport) : tous les buts d'une journée de championnat. Pas d'affiche, le pari porte sur « 6 matchs de Ligue 2 » ; js/multi.js fait l'addition.
    multi_total: { l: 'Total de buts sur plusieurs matchs', b: ['n', 'ou', 'line'], n: NB_MATCHS, s: 'score', hors: true, multi: true,
      d: function (mk, qui, a, b, sport) { return ['Total de ' + SP().unit(sport, 2) + ' sur ' + (mk.n || '?') + ' matchs', cap(combien(mk, function (n) { return SP().unit(sport, n); }))]; },
      j: function (mk, r) { return r.matchs && r.matchs.length === mk.n ? plusMoins(mk, somme(r.matchs)) : null; } },
    qualif: { l: 'Se qualifie', b: ['side'], s: '', hors: true,
      d: function (mk, qui) { return ['Qualification', qui + ' se qualifie']; }, j: function (mk, r) { var q = qualifie(r); return q && dit(q === mk.side); } },
    // « Vainqueur du match » dans un sport à nul : tout le monde est d'accord sur le gagné et le perdu ; un nul, lui, est perdu chez l'un, remboursé chez l'autre.
    win_match: { l: 'Vainqueur du match', b: ['side'], s: 'score',
      d: function (mk, qui) { return ['Vainqueur du match', qui + ' gagne']; }, j: auScore(function (mk, s) { return camp(s) === 'X' ? null : dit(camp(s) === mk.side); }) },
    overtime: { l: 'Prolongation', b: ['yes'], s: 'mi', hors: true,
      d: function (mk) { return ['Prolongation dans le match', OuiNon(mk)]; },
      j: function (mk, r, I) { var p = I.ot ? (entier(r.a) && entier(r.b) ? r.a === r.b : null) : r.prol == null ? null : r.prol; return p == null ? null : dit(p === mk.yes); } },

    /* Une partie du match */
    per_res: { l: function (I) { return (I.kind === 'buts' ? 'Résultat ' : 'Vainqueur ') + dUn(I); }, b: ['per', 'side3'], hors: true,
      d: function (mk, qui) { return [(/^s/.test(mk.per || '') ? 'Vainqueur ' : 'Résultat ') + du(mk.per), (mk.side === 'X' ? 'Nul' : qui) + ' ' + en(mk.per)]; },
      j: surMorceau(function (mk, s, I) { return camp(s) === 'X' && mk.side !== 'X' && I.kind === 'points' ? null : dit(camp(s) === mk.side); }) },
    per_dc: { l: function (I) { return 'Double chance sur ' + unMorceau(I); }, b: ['per', 'dc'], hors: true,
      d: function (mk, qui, a, b) { return ['Double chance ' + en(mk.per), ditDc(mk, a, b) + ' ' + en(mk.per)]; }, j: surMorceau(function (mk, s) { return dit(dc(mk, s)); }) },
    per_total: { l: function (I) { return I.kind === 'buts' ? cap(I.unit[1]) + (I.ot ? ' en 2e ou 3e période' : ' en 2e mi-temps') : 'Points ' + dUn(I); }, b: ['per', 'ou', 'line'], hors: true,
      d: function (mk, qui, a, b, sport) { return ['Nombre de ' + uniteDe(sport)(2) + ' ' + en(mk.per), cap(combien(mk, uniteDe(sport))) + ' ' + en(mk.per)]; },
      j: surMorceau(function (mk, s) { return plusMoins(mk, s[0] + s[1]); }) },
    per_team: { l: function (I) { return cap(uniteDe(I.name)(2)) + ' d\'une équipe sur ' + unMorceau(I); }, b: ['per', 'side', 'ou', 'line'], hors: true,
      d: function (mk, qui, a, b, sport) { return [cap(uniteDe(sport)(2)) + ' d\'une équipe ' + en(mk.per), qui + ' : ' + combien(mk, uniteDe(sport)) + ' ' + en(mk.per)]; },
      j: surMorceau(function (mk, s) { return plusMoins(mk, de(mk, s)); }) },
    per_hcp: { l: function (I) { return I.kind === 'sets' ? 'Handicap points d\'un set' : 'Handicap sur ' + unMorceau(I); }, b: ['per', 'side', 'line'], hors: true,
      d: function (mk, qui) { return ['Handicap ' + en(mk.per), qui + ' ' + M().signed(mk.line) + ' ' + en(mk.per)]; },
      j: surMorceau(function (mk, s) { return SE().quart(mk.line, function (l) { return signe(de(mk, s) + l - face(mk, s)); }); }) },
    per_btts: { l: function (I) { return 'Les deux équipes marquent dans ' + unMorceau(I); }, b: ['per', 'yes'], hors: true,
      d: function (mk) { return ['Les deux équipes marquent ' + en(mk.per), OuiNon(mk)]; }, j: surMorceau(function (mk, s) { return dit(deuxMarquent(s) === mk.yes); }) },
    per_score: { l: function (I) { return 'Score exact d\'' + unMorceau(I); }, b: ['per', 'gscore'], hors: true,
      d: function (mk) { return ['Score exact ' + du(mk.per), (mk.score || '?') + ' ' + en(mk.per)]; }, j: surMorceau(function (mk, s) { return dit(s.join('-') === mk.score); }) },
    ht_most: { l: function (I) { return 'Mi-temps avec le plus de ' + I.unit[1]; }, b: ['per3'], hors: true,
      d: function (mk, qui, a, b, sport) { return [nom('ht_most', sport), mk.per === 'eg' ? 'Autant dans les deux' : cap(nomPer(mk.per))]; },
      j: surDeux(function (mk, x, y, I) { var c = camp([x[0] + x[1], y[0] + y[1]]); return c === 'X' && mk.per !== 'eg' && I.kind === 'points' ? null : dit({ A: 'h1', B: 'h2', X: 'eg' }[c] === mk.per); }) },
    both_halves: { l: 'Marque dans les deux mi-temps', b: ['side', 'yes'], hors: true,
      d: function (mk, qui) { return ['Marque dans les deux mi-temps', phrase(mk, qui, 'marque dans les deux mi-temps', 'ne marque pas dans les deux mi-temps')]; }, j: surDeux(function (mk, x, y) { return dit((de(mk, x) > 0 && de(mk, y) > 0) === mk.yes); }) },
    win_half: { l: 'Gagne au moins une mi-temps', b: ['side', 'yes'], hors: true,
      d: function (mk, qui) { return ['Gagne au moins une mi-temps', phrase(mk, qui, 'gagne au moins une mi-temps', 'ne gagne aucune mi-temps')]; }, j: surDeux(function (mk, x, y) { return dit((camp(x) === mk.side || camp(y) === mk.side) === mk.yes); }) },
    win_both: { l: 'Gagne les deux mi-temps', b: ['side', 'yes'], hors: true,
      d: function (mk, qui) { return ['Gagne les deux mi-temps', phrase(mk, qui, 'gagne les deux mi-temps', 'ne gagne pas les deux mi-temps')]; }, j: surDeux(function (mk, x, y) { return dit((camp(x) === mk.side && camp(y) === mk.side) === mk.yes); }) },
    pts_ou: { l: 'Nombre de points du match', b: ['ou', 'line'], hors: true,
      d: function (mk) { return ['Nombre de points du match', cap(combien(mk, points))]; }, j: function (mk, r) { var t = pointsVolley(r); return t && plusMoins(mk, t[0] + t[1]); } },
    pts_hcp: { l: 'Handicap points', b: ['side', 'line'], hors: true,
      d: function (mk, qui) { return ['Handicap points', qui + ' ' + M().signed(mk.line) + ' points']; },
      j: function (mk, r) { var t = pointsVolley(r); return t && SE().quart(mk.line, function (l) { return signe(de(mk, t) + l - face(mk, t)); }); } },

    /* La feuille de match */
    stat_ou: { l: 'Nombre de tirs, de fautes, de hors-jeu', b: ['quoi', 'ou', 'line'], quoi: ['sot', 'shots', 'fouls', 'offs'], s: 'fiche', hors: true,
      d: function (mk) { return ['Nombre de ' + quoi(mk, 2), cap(combien(mk, function (n) { return quoi(mk, n); }))]; }, j: surStats(function (mk, s) { return plusMoins(mk, s[0] + s[1]); }) },
    stat_team: { l: 'Corners, cartons ou tirs d\'une équipe', b: ['quoi', 'side', 'ou', 'line'], quoi: ['corners', 'cards', 'sot', 'shots', 'fouls', 'offs'], s: 'fiche', hors: true,
      d: function (mk, qui) { return [cap(quoi(mk, 2)) + ' d\'une équipe', qui + ' : ' + combien(mk, function (n) { return quoi(mk, n); })]; }, j: surStats(function (mk, s) { return plusMoins(mk, de(mk, s)); }) },
    stat_most: { l: 'Équipe avec le plus de corners, cartons, tirs', b: ['quoi', 'side3'], quoi: ['corners', 'cards', 'sot', 'shots', 'fouls', 'offs'], s: 'fiche', hors: true,
      d: function (mk, qui) { return ['Équipe avec le plus de ' + quoi(mk, 2), mk.side === 'X' ? 'Égalité' : qui]; }, j: surStats(function (mk, s) { return dit(camp(s) === mk.side); }) },
    red: { l: 'Carton rouge dans le match', b: ['yes'], s: 'fiche', hors: true,
      d: function (mk) { return ['Carton rouge dans le match', OuiNon(mk)]; }, j: function (mk, r) { return r.exclu == null ? null : dit((r.exclu > 0) === mk.yes); } },
    pen: { l: 'Penalty dans le match', b: ['yes'], s: 'fiche', hors: true,
      d: function (mk) { return ['Penalty dans le match', OuiNon(mk)]; }, j: function (mk, r) { return r.pen == null ? null : dit(r.pen === mk.yes); } },
    last_team: { l: 'Dernière équipe à marquer', b: ['side3'], s: 'fiche', hors: true,
      d: function (mk, qui) { return ['Dernière équipe à marquer', mk.side === 'X' ? 'Aucun but' : qui + ' marque en dernier']; },
      j: function (mk, r) { var p = r.dernier || seulBut(r); return p ? dit(p === mk.side) : null; } },
    win_lead2: { l: 'Mène de 2 buts ou gagne', b: ['side'], s: 'fiche', hors: true,
      d: function (mk, qui) { return ['Mène de 2 buts ou gagne', qui + ' mène de 2 buts ou gagne']; },
      j: function (mk, r) { var v = mene2(mk, r); return v == null ? null : dit(v); } },

    /* Un combat */
    fight_how: { l: 'Méthode de victoire', b: ['fin'], s: 'fiche', hors: true,
      d: function (mk) { return ['Méthode de victoire', (M().FINS[mk.fin] || ['?'])[0]]; }, j: function (mk, r) { return r.winner === 'X' || !r.fin || (r.fin === 'lim' && /^(?:ko|sub)$/.test(mk.fin)) ? null : dit(mk.fin === r.fin || (mk.fin === 'lim' && r.fin !== 'dec')); } },
    fight_round: { l: 'Round de la fin du combat', b: ['n'], n: [1, 2, 3, 4, 5], s: 'fiche', hors: true,
      d: function (mk) { return ['Round de la fin du combat', 'Au ' + rangSet(mk.n) + ' round']; }, j: function (mk, r) { return auRound(mk, r); } },
    fight_win_round: { l: 'Vainqueur et round', b: ['side', 'n'], n: [1, 2, 3, 4, 5], s: 'fiche', hors: true,
      d: function (mk, qui) { return ['Vainqueur et round', qui + ' au ' + rangSet(mk.n) + ' round']; },
      j: function (mk, r) { return r.winner === 'A' || r.winner === 'B' ? (r.winner !== mk.side ? 'lost' : auRound(mk, r)) : null; } }
  };
  function auRound(mk, r) { return !r.fin ? null : r.fin === 'dec' ? 'lost' : r.round ? dit(r.round === mk.n) : null; }
  function ditDc(mk, a, b) { return mk.dc === '1X' ? a + ' ou nul' : mk.dc === 'X2' ? 'Nul ou ' + b : mk.dc === '12' ? a + ' ou ' + b : '?'; }
  /** Une seule équipe a marqué : la première et la dernière, c'est elle ; 'X' : aucun but. */
  function seulBut(r) { return !entier(r.a) || !entier(r.b) || (r.a && r.b) ? null : r.a ? 'A' : r.b ? 'B' : 'X'; }
  /**
   * « Mène de 2 buts ou gagne » (Parions Sport) : gagné dès que l'équipe a deux buts d'avance, même rejointe ensuite, ou si elle gagne à la fin du
   * temps réglementaire. true, false ; null : il faut la liste des buts (r.mene, js/resultats.js). Le score suffit souvent : elle gagne, ou elle
   * n'a jamais pu avoir deux buts d'avance, même en marquant tous les siens d'abord (avec la mi-temps : ceux de chaque moitié).
   */
  function mene2(mk, r) {
    if (!entier(r.a) || !entier(r.b)) return null;
    var s = [r.a, r.b], n = de(mk, s), m = r.m && r.m[0] <= r.a && r.m[1] <= r.b ? r.m : null, e = r.mene && r.mene[mk.side === 'A' ? 0 : 1];
    if (n > face(mk, s)) return true;
    if ((m ? Math.max(de(mk, m), n - face(mk, m)) : n) < 2) return false;
    if (m && de(mk, m) - face(mk, m) > 1) return true;
    return !e ? null : e[0] > 1 ? true : e[1] < 2 ? false : null;
  }
  /** Volley : les points du match, tous sets réunis, s'ils sont tous là. */
  function pointsVolley(r) {
    return r.q && entier(r.a) && r.q.length === r.a + r.b ? r.q.reduce(function (t, s) { return [t[0] + s[0], t[1] + s[1]]; }, [0, 0]) : null;
  }

  function est(type) { return Object.prototype.hasOwnProperty.call(T, type); }
  /** Un pari sur plusieurs matchs à la fois (js/multi.js) ? */
  function multi(mk) { return !!mk && est(mk.type) && !!T[mk.type].multi; }
  /** Tous les buts de ces scores [[a, b]…]. */
  function somme(l) { return l.reduce(function (t, s) { return t + s[0] + s[1]; }, 0); }
  /** Un pari sur les aces, les doubles fautes, les breaks ? Le score ne le règle pas, mais le tennis le dit (js/finaux.js). */
  function service(mk) { return !!mk && est(mk.type) && T[mk.type].s === 'serv'; }
  /** « Aces : Sinner 9, Ruud 4 ». s : [ceux de A, ceux de B]. */
  function releveService(mk, s, a, b) { return s ? cap(quoi(mk, 2)) + ' : ' + a + ' ' + s[0] + ', ' + b + ' ' + s[1] : ''; }
  /** « Les aces de ce match n'ont pas été relevés » (encore : « ne sont pas encore relevés »), « En attente des aces (relevés quelques heures après le match) ». */
  function sansService(mk, encore) { return 'Les ' + quoi(mk, 2) + ' de ce match ' + (encore ? 'ne sont pas encore' : 'n\'ont pas été') + ' relevé' + (mk.quoi === 'df' ? 'es' : 's'); }
  function attenteService(mk) { return 'En attente des ' + quoi(mk, 2) + ' (relevé' + (mk.quoi === 'df' ? 'es' : 's') + ' quelques heures après le match)'; }
  /** Son nom au menu et dans l'analyse. */
  function nom(type, sport) { var l = T[type].l; return typeof l === 'function' ? l(SP().info(sport || 'Tennis')) : l; }
  /** « Vainqueur du 2e set » / « Sinner » : [marché, pari]. */
  function dire(mk, a, b, sport) { return T[mk.type].d(mk, mk.side === 'A' ? a : mk.side === 'B' ? b : '?', a, b, sport); }

  /** Les morceaux proposés à la saisie pour ce marché : la 1re mi-temps du résultat et du total a déjà son marché (ht_res, ht_total). */
  function morceaux(type, sport) {
    var l = MORCEAUX[sport] || MT, tete = (type === 'per_res' || type === 'per_total') && /^[hp]1$/.test(l[0]);
    return tete ? l.slice(1) : l.slice();
  }
  /** Un marché par set, par période, par statistique : tous les noms qu'il peut porter dans ce sport (js/markets.js, couper). */
  function variantes(type, sport) {
    var x = T[type], l = [semer({ type: type }, null, sport)];
    function chaque(f, v) { l = l.reduce(function (r, mk) { return r.concat(v.map(function (y) { var o = Object.assign({}, mk); o[f] = y; return o; })); }, []); }
    if (x.b.indexOf('set') !== -1) chaque('set', x.sets || [1, 2, 3, 4, 5]);
    if (x.b.indexOf('per') !== -1) chaque('per', morceaux(type, sport));
    if (x.b.indexOf('quoi') !== -1) chaque('quoi', x.quoi);
    if (x.b.indexOf('n') !== -1) chaque('n', x.n);
    return l;
  }
  /** Un champ propre à ces marchés est-il bon ? undefined : ce n'est pas l'un d'eux. */
  function champ(k, mk) {
    var x = T[mk.type] || {};
    switch (k) {
      case 'set': return entier(mk.set) && (x.sets || [1, 2, 3, 4, 5]).indexOf(mk.set) !== -1;
      case 'per': return Object.prototype.hasOwnProperty.call(PER, mk.per);
      case 'per3': return ['h1', 'h2', 'eg'].indexOf(mk.per) !== -1;
      case 'n': return (x.n || []).indexOf(mk.n) !== -1;
      case 'bornes': return entier(mk.min) && mk.min >= (mk.type === 'margin' ? 1 : 0) && (mk.max == null || (entier(mk.max) && mk.max >= mk.min));
      case 'quoi': return (x.quoi || []).indexOf(mk.quoi) !== -1;
      case 'jscore': return SCORES_SET.indexOf(mk.score) !== -1;
      case 'mf2': return /^[AB][AB]$/.test(String(mk.mf || ''));
      default: return undefined;
    }
  }
  /** Ces champs, recopiés s'ils sont bons (js/store.js, cleanMk : ce qui n'est pas recopié est perdu). */
  function garder(mk, o) {
    if (!est(mk.type)) return;
    T[mk.type].b.forEach(function (k) {
      if (k === 'bornes') { if (champ(k, mk)) { o.min = mk.min; if (mk.max != null) o.max = mk.max; } return; }
      var f = { set: 'set', per: 'per', per3: 'per', n: 'n', quoi: 'quoi', mf2: 'mf' }[k];
      if (f && champ(k, mk)) o[f] = mk[f];
    });
  }
  /** Marché vierge (js/form.js, seedMk) : le set, la période, la statistique déjà choisis restent d'un marché à l'autre. */
  function semer(mk, prev, sport) {
    var p = prev || {}, x = T[mk.type];
    function garde(k, f, defaut) { var o = { type: mk.type }; o[f] = p[f]; mk[f] = champ(k, o) ? p[f] : defaut; }
    x.b.forEach(function (k) {
      if (k === 'set') garde('set', 'set', (x.sets || [1])[0]);
      else if (k === 'per') { var l = morceaux(mk.type, sport); mk.per = l.indexOf(p.per) !== -1 ? p.per : l[0]; }
      else if (k === 'per3') garde('per3', 'per', 'h2');
      else if (k === 'n') garde('n', 'n', x.n[0] === 1 ? 1 : x.multi ? 6 : 3);
      else if (k === 'quoi') garde('quoi', 'quoi', x.quoi[0]);
      else if (k === 'jscore') mk.score = '6-4';
      else if (k === 'mf2') garde('mf2', 'mf', p.side === 'B' ? 'BB' : 'AA');
    });
    return mk;
  }
  /* Une ligne plausible, en exemple dans la case vide. */
  var EX = { set_ou: '9,5', set_hcp: '-1,5', games_player: '12,5', pts_ou: '180,5', pts_hcp: '-5,5', res_total: '21,5', multi_total: '17,5',
    serv_ou: { aces: '12,5', df: '6,5', breaks: '5,5' }, serv_player: { aces: '6,5', df: '2,5', breaks: '2,5' }, serv_hcp: { aces: '-2,5', df: '-1,5', breaks: '-1,5' },
    stat_ou: { sot: '8,5', shots: '24,5', fouls: '22,5', offs: '3,5' }, stat_team: { corners: '5,5', cards: '1,5', sot: '4,5', shots: '12,5', fouls: '11,5', offs: '1,5' } };
  function exemple(mk, I) {
    var x = EX[mk.type], n, total = +String(I.exTotal || '2,5').replace(',', '.');
    if (x) return typeof x === 'object' ? x[mk.quoi] || '4,5' : x;
    if (!/^per_/.test(mk.type)) return I.exTotal || '2,5';
    if (I.kind === 'sets') return mk.type === 'per_hcp' ? '-2,5' : '45,5';
    // Une mi-temps vaut la moitié du match, un quart-temps le quart, une période de hockey le tiers.
    n = total / (/^q/.test(mk.per) ? 4 : /^p/.test(mk.per) ? 3 : 2);
    if (mk.type === 'per_hcp') return total > 20 ? (/^q/.test(mk.per) ? '-1,5' : '-3,5') : '-0,5';
    return fr(Math.floor(mk.type === 'per_team' ? n / 2 : n) + 0.5);
  }
  /** La fourchette telle qu'on la tape : « 2-3 », « 13+ », « 2 ». */
  function ecrit(mk) { return !entier(mk.min) ? '' : mk.max == null ? mk.min + '+' : mk.max === mk.min ? String(mk.min) : mk.min + '-' + mk.max; }

  /** Le camp joué ('A' | 'B') : celui d'un 2e set, d'un écart, de ses corners… ; null : aucun (un total, le nul, « non »). */
  function joue(mk) {
    var s = mk.dc ? { '1X': 'A', X2: 'B' }[mk.dc] : mk.mf ? String(mk.mf).charAt(1) : mk.yes === false ? null : mk.side;
    return s === 'A' || s === 'B' ? s : null;
  }
  /** La 1re mi-temps d'un résultat ou d'un total s'écrit ht_res, ht_total (js/markets.js) ; le 1er set d'un match de tennis, set1. */
  function range1(mk) {
    if (mk.type === 'setn' && mk.set === 1) return { type: 'set1', side: mk.side };
    if (!/^[hp]1$/.test(mk.per || '')) return mk;
    if (mk.type === 'per_res') return { type: 'ht_res', side: mk.side };
    return mk.type === 'per_total' ? { type: 'ht_total', ou: mk.ou, line: mk.line } : mk;
  }

  /* ── Ce que le match a donné, en clair (js/markets.js, releve) ─────────── */
  function fois(n, q) { return n + ' ' + q[n >= 2 ? 1 : 0]; }
  function releve(mk, r, a, b, sport) {
    var I = SP().info(sport), l, s, n;
    if (/^per_/.test(mk.type)) {
      l = morceau(r, mk.per, I);
      return l === 'void' ? 'pas de ' + nomPer(mk.per) : l ? l[0].join('-') + ' ' + en(mk.per) : '';
    }
    switch (mk.type) {
      case 'ht_most': case 'both_halves': case 'win_half': case 'win_both':
        l = [morceau(r, 'h1', I), morceau(r, 'h2', I)];
        return l[0] && l[1] ? l[0][0].join('-') + ' puis ' + l[1][0].join('-') : '';
      case 'stat_ou': case 'stat_team': case 'stat_most':
        if (!(l = stats(mk, r))) return '';
        s = l[0]; n = mk.quoi === 'cards' && r.rouges[0] + r.rouges[1];
        return QUOI[mk.quoi][1] + ' : ' + s.join('-') + (n ? ' (et ' + fois(n, ['rouge', 'rouges']) + ')' : '');
      case 'red': return r.exclu == null ? '' : r.exclu ? fois(r.exclu, ['carton rouge', 'cartons rouges']) : 'pas de carton rouge';
      case 'pen': return r.pen == null ? '' : r.pen ? 'penalty accordé' : 'pas de penalty';
      case 'last_team': s = r.dernier || seulBut(r); return s === 'X' ? 'aucun but' : s ? 'dernier but pour ' + (s === 'A' ? a : b) : '';
      case 'win_lead2': s = mene2(mk, r); l = [r.a, r.b]; return s == null || de(mk, l) > face(mk, l) ? '' : (mk.side === 'A' ? a : b) + (s ? ' a mené de 2 buts' : ' n\'a jamais mené de 2 buts');
      case 'qualif': s = qualifie(r); return s ? (s === 'A' ? a : b) + ' passe' + (r.t ? ' aux tirs au but (' + r.t.join('-') + ')' : r.p ? ' après prolongation' : '') : '';
      case 'overtime': return r.prol || (I.ot && r.a === r.b) ? 'prolongation jouée' : 'pas de prolongation';
      case 'pts_ou': case 'pts_hcp': s = pointsVolley(r); return s ? s.join('-') + ' aux points' : '';
      default: return '';
    }
  }

  /* ── Tennis : un match arrêté avant la fin (js/abandon.js) ─────────────── */
  /**
   * e : le score arrêté (js/abandon.js, lire). Même règle partout : ce qui est déjà joué compte, le reste est
   * remboursé. Rend true / false (déjà gagné, déjà perdu), null (remboursé), undefined (deux paris en un dont une
   * moitié est déjà perdue : perdu chez l'un, remboursé chez l'autre ; ou des aces pas relevés). e.serv : ceux du match, s'ils le sont.
   */
  function arrete(mk, e) {
    var i = (mk.set || 0) - 1, s = e.finis[i], enCours = !s && i === e.finis.length ? e.cours : null, v, g;
    function moi(x) { return mk.side === 'B' ? [x[1], x[0]] : x; }
    function juste(res) { return res === 'won' ? true : res === 'lost' ? false : null; }
    // La ligne est-elle déjà passée ? En quart (9,25), les deux moitiés doivent l'être.
    function passee(n) { return n > mk.line + (Math.abs(Math.round(mk.line * 4)) % 2 ? 0.25 : 0) ? mk.ou === 'over' : null; }
    if (mk.set) {
      // Un set terminé se règle comme d'habitude.
      if (s) return juste(T[mk.type].t(Object.assign({}, mk, { set: 1 }), { sets: [moi(s)], tb: [s[0] + s[1] === (e.courts ? 7 : 13)] }));
      if (!enCours) return null;
      if (mk.type === 'set_ou') return passee(enCours[0] + enCours[1]);
      return mk.type === 'set_tb' && enCours[0] === 6 && enCours[1] === 6 ? mk.yes : null;
    }
    switch (mk.type) {
      case 'games_player':
        g = e.finis.concat([e.cours]).reduce(function (n, x) { return n + moi(x)[0]; }, 0);
        return passee(g);
      case 'set1_match': v = e.finis[0]; return v && camp(v) !== mk.mf.charAt(0) ? undefined : null;
      case 'both_set': return e.g[0] && e.g[1] ? mk.yes : null;
      case 'serv_ou': case 'serv_player':
        g = e.serv && e.serv[mk.quoi];
        return g ? passee(mk.type === 'serv_ou' ? g[0] + g[1] : moi(g)[0]) : undefined;
      case 'res_total': return passee(e.jeux) === false ? undefined : null;
      default: return null;
    }
  }

  /* ══ Lire un ticket, une phrase ══════════════════════════════════════════ */
  var ORD = ['', '1(?:er|ere|re|st)|premiere?|first', '2(?:e|eme|nde?|d)|deuxieme|seconde?', '3(?:e|eme|rd)|troisieme|third', '4(?:e|eme|th)|quatrieme|fourth', '5(?:e|eme|th)|cinquieme|fifth'];
  /** « 2e set », « set 2 » : { n, rx (ce qui le dit) } ; n = 0 : aucun ; null : il y en a plusieurs. */
  function rang(t, mots, max) {
    var out = { n: 0, rx: null };
    for (var i = 1; i <= (max || 5); i++) {
      var rx = new RegExp('(?:\\b(?:au|du|le|la|dans le|dans la|de la|en|sur le|sur la|pour le|pour la|a la|apres le|apres la) )?\\b(?:(?:' + ORD[i] + ')[ -]?(?:' + mots + ')|(?:' + mots + ') ?(?:n ?[o°]? ?)?' + i + ')\\b(?![.]\\d|-\\d)');
      if (rx.test(t)) { if (out.n) return { n: null, rx: null }; out = { n: i, rx: new RegExp(rx.source, 'g') }; }
    }
    return out;
  }
  /**
   * « Au moins 2 buts », « 2 buts ou plus », « 2+ » : 2 suffit, donc plus de 1,5. « Au plus 2 », « 2 ou moins »,
   * « 2 maximum » : moins de 2,5 ; « plus d'un but » : plus de 1,5. Sans ça, « au moins 10 corners » se lisait « moins de 10 ». t : à plat.
   */
  var UNITE = '(?: ?(?:buts?|goals?|points?|pts|corners?|cartons?(?: (?:jaunes?|recus?))?|(?:tirs?|frappes?)(?: cadree?s?)?|fautes?|hors[- ]jeux?|jeux|games?|rounds?|sets?|maps?|frames?|manches?|aces?|doubles? fautes?|breaks?))?';
  var UN = new RegExp('\\b(au moins|au plus|(?:au )?minimum|(?:au )?maximum) une?(?=' + UNITE.slice(0, -1).replace('(?: ?', '(?: ') + ')', 'g');
  var AU_MOINS = new RegExp('\\b(?:au moins|(?:au )?minimum|mini) (\\d{1,3})(?![\\d.])|(^|[^\\d.])(\\d{1,3})(?:( ?)\\+(?! ?\\d)|(' + UNITE + ') (?:(?:ou|et) plus|au moins|(?:au )?minimum|mini)\\b)(?! de)', 'g');
  var AU_PLUS = new RegExp('\\b(?:au plus|(?:au )?maximum|maxi?) (\\d{1,3})(?![\\d.])|(^|[^\\d.])(\\d{1,3})(' + UNITE + ') (?:(?:ou|et) moins|au plus|(?:au )?maximum|maxi?)\\b(?! de)', 'g');
  // « 3 buts en 1re mi-temps ou plus » : le moment, entre le nombre et « ou plus ».
  var PUIS_PLUS = new RegExp('(^|[^\\d.])(\\d{1,3})(' + UNITE.slice(0, -1) + ') ((?:en|au|a la|(?:dans|pendant|sur|durant) (?:le|la)) (?:(?:\\d(?:re|er|ere|e|eme|nde?)|premiere?|seconde?|deuxieme) )?(?:mi-?temps|periode|quart-?temps|set|tiers(?:-temps)?|manche|map)) (?:ou|et) (plus|moins)\\b', 'g');
  function seuils(t) {
    return t.replace(PUIS_PLUS, function (x, av, n, u, per, s) { return av + s + ' de ' + (+n + (s === 'plus' ? -0.5 : 0.5)) + u + ' ' + per; }).replace(/\b(plus|moins) d'une? (?=(?:buts?|goals?|points?|corners?|cartons?|tirs?|frappes?|fautes?|jeux?|sets?|rounds?|aces?|doubles? fautes?|breaks?)\b)/g, function (x, s) { return s + ' de ' + (s === 'plus' ? 1.5 : 0.5) + ' '; }).replace(UN, '$1 1').replace(AU_MOINS, function (x, n, av, k, esp, u) { return n != null ? 'plus de ' + (n - 0.5) : av + 'plus de ' + (k - 0.5) + (u || ''); })
      .replace(AU_PLUS, function (x, n, av, k, u) { return n != null ? 'moins de ' + (+n + 0.5) : av + 'moins de ' + (+k + 0.5) + (u || ''); });
  }
  function sensLu(p) {
    p = p.replace(/\bau (?:moins|plus)\b/g, ' ');                       // « au moins une mi-temps » : seuils() a déjà lu ceux qui comptent
    return /\b(?:plus|over)\b|\+ ?de\b/.test(p) ? 'over' : /\b(?:moins|under)\b|- ?de\b/.test(p) ? 'under' : null;
  }
  function ouiLu(t) { return /\b(?:non|no)\b/.test(t) ? false : /\b(?:oui|yes)\b/.test(t) ? true : null; }
  // « 2e mi-temps », « 1er set », « Q1 » : un rang, jamais la ligne du pari.
  var RANG = /\b\d{1,2}(?:re|ere|er|e|eme|nde?|st|rd|th)\b|\b(?:q|qt|mt|set|map|round|periode|mi-?temps|quart(?:-? ?temps)?|tiers(?:-? ?temps)?) ?\d\b(?![.]\d)/g;
  /** Le seuil : ce qui suit « plus de », « moins de » (« les 2 équipes marquent et plus de 2,5 buts » : 2,5), sinon le premier nombre venu. */
  function nombreLu(p) {
    var t = p.replace(RANG, ' '), x = /(?:\b(?:plus|moins)(?: de| que)?|\b(?:over|under)|[+-] ?de) *()(\d{1,3}(?:\.\d{1,2})?)(?!\d)/.exec(t);
    x = x || t.replace(/\b(?:plus|moins|de|over|under)\b/g, ' ').match(/(^|[^\d.])(\d{1,3}(?:\.\d{1,2})?)(?!\d)/);
    return x ? +x[2] : null;
  }
  function signeLu(p) { var x = p.match(/(^|[^\d.])([+-]) ?(\d{1,3}(?:\.\d{1,2})?)(?!\d)/); return x ? +(x[2] + x[3]) : null; }

  function autre(s) { return s === 'A' ? 'B' : 'A'; }

  /* ── Aces, doubles fautes, breaks ── */
  var SERV = [['df', /\bdoubles?[- ]?fautes?\b|\bdouble faults?\b/g], ['aces', /\baces?\b/g], ['breaks', /\bbreaks?\b(?! points?)/g]];
  var PARLE_SERV = /\baces?\b|\bdoubles?[- ]?fautes?\b|\bdouble faults?\b|\b(?:de)?break/;
  // Au-delà, ce n'est pas une ligne de bookmaker : [au match, un joueur].
  var MAX_SERV = { aces: [80, 60], df: [40, 25], breaks: [30, 18] };
  // Les mots qui ne changent rien au pari. Ni « set », ni « jeu », ni « premier », ni « gagne », ni « pas » : ceux-là disent autre chose.
  var DECOR_SERV = new RegExp('\\b(?:le|la|les|l|un|une|de|du|des|d|en|au|aux|a|dans|sur|pour|par|et|pendant|durant|match|rencontre|partie|joueu(?:rs?|ses?)|nombre|nbre?|total|totaux|totale|tous|tout|plus|moins|ou|over|under|oui|yes|que|qu|qui|il|elle|y|' +
    'aura|sera|est|son|sa|ses|ce|cette|se|pari|fait|fera|font|feront|faire|reali[sz]e(?:ra|r)?|sert|servira|servis?|claque(?:ra|r)?|met|mettra|aligne(?:ra)?|reussit|reussira|reussis?|reussissant|realisant|servant|ayant|frappe(?:ra)?|commet(?:tra)?|commises?|totalise(?:ra)?|inscri(?:t|ra)|signe(?:ra)?|envoie|obtient|' +
    'the|of|in|by|player|most|grand|handicap|asiatique|vs|contre|face|avec|entre|cumules?|ensemble|service|live|direct|supplementaires?|alternatifs?|lignes?)\\b|\\b[a-z]\\b', 'g');
  /** Le même contrat que lireTennis, dès que le texte parle d'aces, de doubles fautes ou de breaks. */
  function lireService(m, p, market, pick, pa, pb) {
    if (/^\W*(?:oui|non|yes|no)\W*$/.test(p)) m = seuils(m);                 // « Sinner : au moins 10 aces » / « Oui »
    var t = ' ' + m + ' | ' + p + ' ', q = null, n = 0, line, ou, who, chez, x, plein;
    SERV.forEach(function (y) { var u = t.replace(y[1], ' # '); if (u !== t) { n++; q = y[0]; } t = u; });
    // « Aces et doubles fautes », « balles de break », « débreak » : autre chose.
    if (n !== 1 || /\b(?:de)?break|\bballes?\b/.test(t)) return null;
    function un(s, cote) { return M().sideOf(s, cote ? null : pa, cote ? pb : null) !== null; }
    /** Le joueur dont parle ce texte : 'A' | 'B', null (aucun, ou les deux ensemble), undefined (on ne sait pas). */
    function nomme(s) {
      var a = un(s, 0), b = un(s, 1), y = BK.U.normName(s), z;
      if (!a || !b) return a ? 'A' : b ? 'B' : null;
      // Les deux : le même nom de famille, ou « aces de Sinner contre Ruud » ? « Sinner - Ruud » est le nom du match.
      [pa, pb].forEach(function (nom, i) { BK.U.normName(nom).split(' ').forEach(function (w) { if (w.length > 1) y = (' ' + y + ' ').split(' ' + w + ' ').join(i ? ' 2 ' : ' 1 ').trim(); }); });
      if ((z = /\b(?:de|d|du|pour|par) ([12]) (?:contre|vs?|versus|face|devant) (?:a )?[12]\b/.exec(y))) return z[1] === '1' ? 'A' : 'B';
      return /1.*2|2.*1/.test(y) && !/\b(?:de|d|du|pour|par) [12]\b(?! et (?:de |d )?[12]\b)/.test(y) ? null : undefined;
    }
    // « Sinner fait plus d'aces que Ruud », « le plus d'aces » / « Sinner », « Aces 1N2 ».
    plein = t.replace(/\b(?:le |la )?plus (?:grand nombre )?(?:de |d')(?= *#)|\bmost (?= *#)/g, ' @ ');
    x = /@ *# *qu(?:e |')/.test(plein) ? pick.split(/\bplus\b/i) : null;
    who = nomme(x && x.length === 2 ? x[0] : pick); chez = nomme(market);
    if (who === undefined || chez === undefined || (who && chez && who !== chez)) return null;
    if (x && (x.length !== 2 || !who || nomme(x[1]) !== autre(who))) return null;
    who = who || chez;
    [pa, pb].forEach(function (nom) { BK.U.normName(nom).split(' ').forEach(function (w) { if (w.length > 1) plein = plein.replace(new RegExp('(^|[^a-z0-9])' + w + '(?![a-z0-9])', 'g'), '$1 '); }); });
    var most = /@/.test(plein) || /\b1[nx]2\b/.test(m), nul = /\b(?:egalite|nul|autant|draw)\b/.test(p), hcp = /\bhandicap\b/.test(plein), yes = ouiLu(p);
    var nombres = (plein.replace(/\b1[nx]2\b/g, ' ').match(/\d+(?:[.]\d+)?/g) || []).filter(function (y, i, l) { return l.indexOf(y) === i; });
    plein = plein.replace(/\b(?:non|no)\b(?=[^a-z0-9]*$)/, ' ');
    if (plein.replace(/\b1[nx]2\b|\b(?:match )?(?:egalite|nul|autant|draw)\b/g, most ? ' ' : '$&').replace(/[+-]? ?\d+(?:[.]\d+)?\+?/g, ' ').replace(DECOR_SERV, ' ').replace(/[^a-z]+/g, '')) return null;
    function ok(mk) { return M().valid(mk) ? mk : null; }
    if (most) return nombres.length || hcp || yes === false || (nul && who) ? null : ok({ type: 'serv_most', quoi: q, side: nul ? 'X' : who });
    if (nombres.length !== 1) return null;
    if (hcp) {
      line = signeLu(p);
      return who && line != null && yes == null && Math.abs(line) <= MAX_SERV[q][1] ? ok({ type: 'serv_hcp', quoi: q, side: who, line: line }) : null;
    }
    ou = sensLu(p) || sensLu(m); line = +nombres[0];
    // « Au moins 10 aces » / « Non » : moins de 9,5.
    if (yes === false && ou) { if (line % 1 !== 0.5) return null; ou = ou === 'over' ? 'under' : 'over'; }
    if (!ou || line < 0.5 || line > MAX_SERV[q][who ? 1 : 0] || (!who && /\bd'une? joueu|\bjoueur [ab12]\b/.test(t))) return null;
    return ok(who ? { type: 'serv_player', quoi: q, side: who, ou: ou, line: line } : { type: 'serv_ou', quoi: q, ou: ou, line: line });
  }
  /** Libellé de tennis → marché précis ; null : c'en est un, qu'on ne sait pas lire ; undefined : ce n'en est pas un.
   *  market, pick : le texte d'origine ; m, p : le même à plat (js/markets.js, low). */
  function lireTennis(m, p, market, pick, pa, pb) {
    var all = m + ' | ' + p, r = rang(all, 'set|manche'), who = M().sideOf(pick, pa, pb), chez = M().sideOf(market, pa, pb), ou = sensLu(p), line = nombreLu(p), yes = ouiLu(p), x, l;
    var tb = /tie[ -]?breaks?|jeux? decisifs?/.test(all), sansTb = all.replace(/tie[ -]?breaks?|jeux? decisifs?/g, ' ');
    function ok(mk) { mk = range1(mk); return M().valid(mk) ? mk : null; }

    // « Las Vegas Aces » : un nom, pas un pari.
    if (PARLE_SERV.test(M().sansNoms(sansTb, pa, pb))) return lireService(m, p, market, pick, pa, pb);
    // « Sinner perd le 1er set mais gagne le match », « 1er set Sinner, match Ruud » : chacun son gagnant.
    if (!m.trim() && (x = /^(.*?\b(?:1er|premier|1) set\b.*?)(?:,? ?\b(?:et|mais|puis)\b|[,&+;\/]| - ) ?(?:(?:et|mais|puis) )?(.*\b(?:match|rencontre|(?:gagne|perd|remporte|l'emporte|s'impose)(?:ra)?)\b.*)$/.exec(p))) {
      l = [x[1], x[2]].map(function (y) {
        if (/\d|\b(?:pas|ne|sans|tie|jeux?|score|handicap|ou|chaque|deux|premiere?)\b|\bn'/.test(y.replace(/\b(?:1er|premier|1) set\b/, ' '))) return null;
        return { qui: M().sideOf(y, pa, pb), perd: /\bperd(?:ra)?\b/.test(y), verbe: /\b(?:gagne|perd|remporte|prend|l'emporte|s'impose)(?:ra)?\b/.test(y) };
      });
      if (!l[0] || !l[1] || !l[0].qui) return null;
      // « … et le match » : sans nom ni verbe, comme le 1er set. « … et gagne le match » : le même joueur.
      if (!l[1].verbe && !l[1].qui) l[1].perd = l[0].perd;
      l[1].qui = l[1].qui || l[0].qui;
      return ok({ type: 'set1_match', mf: l.map(function (y) { return y.perd ? autre(y.qui) : y.qui; }).join('') });
    }
    // Le 1er set et le match, en un seul pari.
    if (/\b(?:1er|premier|1st|first) set ?(?:\/|-|&|\+|et|puis) ?(?:le |du |vainqueur (?:du )?|resultat (?:du )?)?(?:match|rencontre|fin)\b|\bset 1 ?(?:\/|-) ?match\b|\bdouble resultat\b/.test(m || p)) {
      if (/\d/.test(p.replace(/\b(?:1er|1st) set\b|\bset 1\b/g, ''))) return null;
      l = pick.split(/\s+\/\s+/);                                          // « Coello/Tapia » est une paire
      if (l.length !== 2) l = pick.split(/\s*\/\s*/);
      if (l.length !== 2) l = pick.split(/\s+(?:-|–|&|et|puis)\s+/);
      l = l.map(function (y) { return M().sideOf(y, pa, pb); });
      if (l.length === 2 && l[0] && l[1]) return ok({ type: 'set1_match', mf: l[0] + l[1] });
      // « Sinner gagne le 1er set et le match » : le même, deux fois.
      return !m && who ? ok({ type: 'set1_match', mf: who + who }) : null;
    }
    if (r.n === null) return null;
    // « Sinner 2-0 », sans autre mot : le score du match, en sets.
    if (!m.trim() && who && !r.n && (x = p.match(/^[a-z.' -]+?[ :(]+([0-3]) ?[-:\/] ?([0-3])(?: (?:en )?sets?)?\)?$/)) && M().SCORES.indexOf(x[1] + '-' + x[2]) !== -1) return ok({ type: 'set_score', side: who, score: x[1] + '-' + x[2] });
    if (r.n) {
      // Un set, et ce qu'on y joue. Un jeu précis, un service, un break : le score ne le dit pas.
      if (/\b(?:aces?|points?|fautes?|breaks?|debreaks?|service|jeu|pair|impair|minutes?|duree|match|premiers?|deuxieme|troisieme|apres|avant|puis|sauf)\b/.test(sansTb.replace(r.rx, ' ').replace(/(?:\b(?:plus|moins) de |[+-] ?)[\d.]+ jeu\b/g, ' '))) return null;
      // « Sinner gagne le 1er set au tie-break » : 7-6 pour lui.
      if (tb && who) return !/\d/.test(p.replace(r.rx, ' ')) && yes == null && /gagne|remporte|vainqueur/.test(p) && !/\bsans\b|\bpas\b/.test(all) ? ok({ type: 'set_exact', set: r.n, side: who, score: '7-6' }) : null;
      if (/\bsans\b/.test(sansTb) && !tb) return null;
      if (tb) return /\d/.test(p.replace(r.rx, ' ')) ? null : ok({ type: 'set_tb', set: r.n, yes: yes != null ? yes : /\b(?:pas|sans|aucun)\b/.test(all) ? false : !m || /tie|decisif/.test(p) ? true : null });
      x = p.replace(r.rx, ' ').match(/(^|[^\d.])([0-7]) ?[-:\/] ?([0-7])(?![\d.])/);
      if (x) {
        // « 6-3 ou 6-4 » : plusieurs scores en un pari.
        if (/\d/.test(p.replace(r.rx, ' ').replace(x[0], ' '))) return null;
        // Vu du joueur nommé ; sans nom, du premier de l'affiche. « Sinner 4-6 » ne dit pas qui gagne.
        var g = +x[2], f = +x[3], s = who || (g > f ? 'A' : 'B');
        return who && g < f ? null : ok({ type: 'set_exact', set: r.n, side: s, score: Math.max(g, f) + '-' + Math.min(g, f) });
      }
      if (/score|exact/.test(all)) return null;
      if (/handicap/.test(all) || (!ou && signeLu(p.replace(r.rx, ' ')) != null)) {
        line = signeLu(p.replace(r.rx, ' '));
        return who && line != null && !/\bsets\b/.test(all) ? ok({ type: 'set_hcp', set: r.n, side: who, line: line }) : null;
      }
      if (ou) {
        line = nombreLu(p.replace(r.rx, ' '));
        if (line == null) line = nombreLu(m.replace(r.rx, ' '));
        // Les jeux d'un seul joueur dans un set : à la main.
        return chez || who || line == null || line < 5.5 || line > 13 || /vainqueur|gagnant|\bsets\b/.test(all) ? null : ok({ type: 'set_ou', set: r.n, ou: ou, line: line });
      }
      // « Sinner perd le 1er set », « Sinner ne gagne pas le 1er set » : c'est l'autre.
      x = /\bne (?:gagne|remporte|prend)(?:ra)? pas\b/.test(p);
      if (/\d/.test(p.replace(r.rx, ' ')) || (!x && /\bpas\b/.test(p))) return null;
      if (x || /\bperd(?:ra)?\b/.test(p)) return who ? ok({ type: 'setn', set: r.n, side: autre(who) }) : null;
      return who && yes !== false ? ok({ type: 'setn', set: r.n, side: who }) : null;
    }

    // Tout le match. « Sinner perd un set » : l'autre en gagne un ; « Sinner ne perd pas un set » : il gagne sans en perdre.
    if (who && (x = p.match(/\b(?:ne )?perd(?:ra)? (pas |aucun )?(?:au moins )?(?:un |1 |de |le moindre )?sets?\b/))) {
      return /\d/.test(p.replace(x[0], ' ')) ? null : x[1] ? ok({ type: 'win_nil', side: who, yes: true }) : ok({ type: 'win_a_set', side: autre(who) });
    }
    if (/(?:les (?:2|deux)|chaque|both)(?: joueu(?:rs?|ses?))?\b.{0,24}\b(?:un|1|a) set\b/.test(all)) {
      x = /\b(?:ne|pas)\b/.test(all) ? false : yes != null ? yes : true;
      return /\bou plus\b|\d[.]\d/.test(p) ? null : ok({ type: 'both_set', yes: x });
    }
    if (/\bsans (?:perdre|ceder|conceder|lacher|perte)(?: d'| de| un| le moindre| aucun)* ?set\b/.test(all)) {
      return who || chez ? ok({ type: 'win_nil', side: who || chez, yes: yes == null ? !/\bpas\b/.test(p) : yes }) : null;
    }
    if (/\b(?:pair|impair|odd|even)\b/.test(all)) {
      x = /\bimpair\b|\bodd\b/.test(p) ? 'odd' : /\bpair\b|\beven\b/.test(p) ? 'even' : null;
      return x && !/\bsets?\b|\bpoints?\b|\baces?\b/.test(all) && !who && !chez ? ok({ type: 'odd_even', par: x }) : null;
    }
    // « Nombre exact de sets » / « 3 », « Nombre de sets » / « 2 sets ».
    if (/\bsets?\b/.test(m) && /nombre|total|exact|combien/.test(m) && !ou && !who && !chez && !/score|handicap|jeux/.test(m)) {
      x = p.match(/^(?:exactement )?([2-5])(?: sets?)?(?: exactement| dans le match)?$/);
      return x ? ok({ type: 'sets_exact', n: +x[1] }) : null;
    }
    // « Sinner gagne en 2 sets » : 2-0. En 3, 4 ou 5 sets : il gagne, et c'est le nombre de sets du match. « Vainqueur et nombre de sets » / « Sinner et 3 sets ».
    l = /\b(?:vainqueur|gagnant|resultat)\b.*\bsets\b/.test(m);
    if ((!m.trim() || l) && who && !/\b(?:ne|pas|perd|perdra)\b/.test(p) && ((x = p.match(/^[a-z.' -]+ (?:gagne(?:ra)?|s'impose(?:ra)?|l'emporte(?:ra)?|vainqueur)(?: le match)? en (?:exactement )?([2-5]|deux|trois|quatre|cinq) sets(?: secs?)?$/)) ||
      (l && (x = p.match(/^[a-z.' -]+?(?: et| en|,| -| :|:)? (?:exactement )?([2-5]) sets?(?: exactement)?$/))))) {
      x = +x[1] || ['deux', 'trois', 'quatre', 'cinq'].indexOf(x[1]) + 2;
      return ok(x === 2 ? { type: 'set_score', side: who, score: '2-0' } : { type: 'win_sets', side: who, n: x });
    }
    // « Match en 3 sets », sans dire qui gagne.
    if (!m.trim() && !who && (x = p.match(/^(?:le )?(?:match |partie )?(?:se joue |joue )?(?:en )?(?:exactement )?([2-5]) sets?(?: exactement| dans le match)?$/))) return ok({ type: 'sets_exact', n: +x[1] });
    // Le vainqueur ET le nombre de jeux.
    if (/(?:vainqueur|resultat|gagnant)\b.*(?:et|&|\+|\/) ?(?:le )?(?:nombre|total)?(?: total)?(?: de)? ?jeux/.test(m)) {
      return who && ou && line != null && line > 11 ? ok({ type: 'res_total', side: who, ou: ou, line: line }) : null;
    }
    // Les jeux d'un seul joueur : son nom est dans le marché, ou devant la ligne.
    if ((who || chez) && ou && /\bjeux\b|\bgames\b/.test(all) && !/handicap|\baces?\b|\bpoints?\b|\bsets?\b|\bfautes?\b|\bbreaks?\b|\bservice\b/.test(sansTb) && !tb) {
      if (who && chez && who !== chez) return null;
      return /vainqueur|gagnant|\bet\b|&/.test(p) || line == null || line < 3 || line > 30 ? null : ok({ type: 'games_player', side: who || chez, ou: ou, line: line });
    }
    return undefined;
  }

  /* ── Sports d'équipe ── */
  var NUL = '(?:match )?(?:nul|egalite|draw)';
  /* « Mène de 2 buts », « a 2 buts d'avance » : pendant le match. Le score de la fin n'en dit rien : seul « … ou gagne » se lit (mene2). */
  var DEUX_AVANCE = '(?:\\+ ?)?(?:2|deux) buts d\'avance', AVANCE2 = '(?:mene(?:ra|r)? (?:de |d\'|par |avec )(?:au moins )?(?:2|deux) buts(?: d\'(?:avance|ecart))?|(?:a(?:ura|voir)? |prend(?:ra|re)? )?' + DEUX_AVANCE + ')(?: ou plus)?';
  var GAGNE = '(?:gagne(?:ra|r)?|remporte(?:ra|r)?|s\'impose(?:ra)?|l\'emporte(?:ra)?|victoire)(?: le match| la rencontre)?';
  var PENDANT = /\bmene(?:ra|r)? (?:de |d'|par |avec )|\bbuts? d'avance\b|\bpaiement anticipe\b/, A_LA_FIN = /\b(?:gagne(?:ra|r)?|s'impose(?:ra)?|l'emporte(?:ra)?|victoire|vainqueur)(?: le match)? (?:avec|de|d'|par) ?/;
  /* Ce que chaque marché a de particulier, du plus précis au plus général. Chacun est ôté du texte une fois lu. */
  var MOTS = [
    ['btts', /(?:\bles )?\b(?:2|deux)(?: equipes)? (?:(?:qui )?marquent|marqueront|vont marquer|a marquer|marquer)(?: (?:au moins )?(?:un|1) but)?\b|\bboth teams to score\b|\bbtts\b|\b(?:un )?buts? (?:pour|des|de|d') ?(?:les )?(?:2|deux) (?:equipes|cotes)\b|\bchaque equipe marque\b/],
    ['bttsnon', /(?:\bles )?\b(?:2|deux)(?: equipes)? ne (?:marquent|marqueront) pas(?: toutes les deux)?\b|\bpas de but d'un cote\b/],
    ['deuxmt', /\b(?:dans |en |sur |pendant )?(?:les (?:2|deux)|chaque|chacune des (?:2|deux)) mi-?temps\b|\bboth halves\b/],
    ['unemt', /\b(?:au moins )?(?:une|1)(?: des (?:2|deux))? mi-?temps\b|\beither half\b/],
    ['zeromt', /\baucune(?: des (?:2|deux))? mi-?temps\b/],
    ['plusmt', /\b(?:quelle )?mi-?temps (?:avec )?(?:la plus prolifique|(?:le |la )?plus (?!(?:de |d')?\d)(?:de |grand nombre de )?(?:buts?|points?)?|ou (?:il y aura|seront marques) le plus de (?:buts|points))\b|\bplus de (?:buts|points) en quelle mi-?temps\b/],
    ['mene2', new RegExp('(?:\\b(?:l\'|une )?(?:equipe )?|(?=\\+))' + AVANCE2 + '(?: a un moment)? ?,? ou ' + GAGNE + '\\b|\\b' + GAGNE + ' ?,? ou ' + AVANCE2 + '(?: a un moment)?\\b|' +
      '\\b(?:paiement anticipe[ :(-]*(?:des |a |si |avec )?|(?:pari )?gagnee? (?:des |si ))' + DEUX_AVANCE + '\\b|\\b' + DEUX_AVANCE + ' ?[=:] ?(?:pari )?gagnee?\\b')],
    ['nilnon', /\bne (?:gagne(?:ra)?|remporte(?:ra)?|s'impose(?:ra)?) pas(?: le match)? sans (?:encaisser|prendre|conceder)(?: (?:de|un))?(?: buts?)?\b/],
    ['nil', /\b(?:gagne(?:ra|r)?|remporte(?:ra|r)?|victoire|vainqueur|l'emporte(?:ra)?|s'impose(?:ra)?)(?: le match| la rencontre)?,? (?:et )?(?:sans (?:encaisser|prendre|conceder)|n'encaisse pas)(?: (?:de|un|le moindre|aucun))?(?: buts?)?\b|\bwin to nil\b/],
    ['clean', /\bclean ?-?sheets?\b|\b(?:ne |n')?(?:encaisse|prend|concede)(?:ra)? (?:pas|aucun)(?: (?:de|un))?(?: buts?)?\b|\bsans encaisser(?: (?:de|un|aucun))?(?: buts?)?\b|\bcages? (?:inviolees?|vierges?)\b|\bblanchissage\b/],
    ['encaisse', /\bencaisse(?:ra)?(?: au moins)?(?: (?:un|1))?(?: buts?)?\b/],
    ['rouge', /\b(?:un |au moins (?:un|1) |1 )?cartons? rouges?(?: (?:dans|pendant) le match)?\b|\bred cards?\b|\bexpulsions?\b/],
    ['pen', /\b(?:un |au moins (?:un|1) |1 )?penalt(?:y|ys|ies)(?: (?:siffle|accorde|obtenu)s?)?(?: (?:dans|pendant) (?:le match|la rencontre))?\b/],
    ['dernier', /\bderniere equipe (?:a|qui) (?:marquer|marque)\b|\bmarque(?:ra)? (?:en dernier|le dernier but)\b|\b(?:l'equipe du )?dernier but(?: du match)?\b|\blast team to score\b/],
    ['qualif', /\b(?:se |va se )?qualifi(?:e|era|er|ee?|ees|cation|cations|fie)?\b(?: pour (?:le tour suivant|la suite|la finale|les (?:1\/[248]|quarts?|demies?|huitiemes?)(?: de finale)?))?|\bequipe qualifiee\b|\bqualif\b|\b(?:to )?qualify\b|\bpasse(?:ra)? (?:au|le) (?:tour suivant|prochain tour|tour)\b|\baccede(?:ra)? au tour suivant\b/],
    ['prolnon', /\b(?:pas de|aucune) prolongations?\b/],
    ['prol', /\b(?:y aura-?t-?il |il y aura |va en |va aux |match (?:avec|en) |jouer |aller en )(?:une |des )?prolongations?\b|^ ?prolongations?(?: dans le match)?(?= ?\|)|\| ?prolongations?(?: dans le match)?(?= ?:| ?$| oui| non)|^ ?(?:y a t il |y aura t il )(?:une )?prolongation\b/],
    ['dc', /\bdouble chance\b/],
    ['marge', /\b(?:marge|ecart|avance|difference)(?: de (?:victoire|buts?|points?|la victoire))?(?: (?:exacte?|precise?))?(?: (?:a la fin|en fin) d[ue] match)?\b|\b(?:gagne(?:ra|nt|ront)?|s'impose(?:ra)?|l'emporte(?:ra)?|victoire|vainqueur)(?: le match)? (?:avec (?=(?:exactement |plus de )?\d+ )|(?:de |d'|par )(?=(?:exactement |(?:plus|moins) de |au (?:plus|moins) )?\d+ ))/],
    ['fourch', /\b(?:nombre|total) (?:exact|precis)(?: total)?(?: de (?:buts|points))?\b|\bfourchettes?(?: de (?:buts|points))?\b|\bintervalles?(?: de (?:buts|points))?\b|\bmulti-? ?buts?\b|\bexactement\b/],
    ['plusque', /\b(?:l')?equipe (?:avec|qui (?:a|aura|obtient|tire|tirera|recoit|recevra|commet)) (?:le )?plus (?:grand nombre )?(?:de |d')|\b(?:le )?plus (?:grand nombre )?(?:de |d')(?=corner|carton|tir|frappe|faute|hors)|\ble plus (?:grand nombre )?(?:de |d')/],
    ['score', /\bscore (?:exact|final|correct)?|\bresultat exact\b/],
    ['handicap', /\bhandicap\b|\bspread\b/],
    ['res', /\b(?:resultat|1n2|1x2|issue|vainqueur|gagnant|gagne(?:ra|r)?|remporte(?:ra|r)?|victoire|s'impose(?:ra)?|l'emporte(?:ra)?|mene(?:ra)?|qui gagne)\b/]
  ];
  var STAT = [
    ['corners', /\b(?:nombre |total )?(?:de |des |du )?corners?\b/], ['cards', /\b(?:nombre |total )?(?:de |des |du )?cartons?(?: (?:jaunes?|recus?))?\b(?! rouges?)/],
    ['sot', /\b(?:nombre |total )?(?:de |des |du )?(?:tirs?|frappes?) cadre(?:e?s?)\b|\bshots? on target\b/], ['shots', /\b(?:nombre |total )?(?:de |des |du )?(?:tirs?|frappes?)(?! au but)\b/],
    ['fouls', /\b(?:nombre |total )?(?:de |des |du )?fautes?(?: commises?)?\b/], ['offs', /\b(?:nombre |total )?(?:de |des |du )?hors[- ]jeux?\b|\boffsides?\b/]
  ];
  // Ce qui dit que le texte parle d'un de ces marchés. Rien de tout ça : on laisse js/markets.js lire.
  var UNE_MT = /\b((?:gagne|remporte)(?:r|ra)?) une mi-?temps\b/;
  var PARLE = new RegExp('mi-?temps|\\bhalf\\b|\\bperiode|tiers|quart|\\bq ?[1-4]\\b|\\bqt ?[1-4]\\b|\\b[12](?:re|ere|e|eme)? ?mt\\b|\\bmt ?[12]\\b|corner|carton|\\btirs?\\b|frappe|faute|hors[- ]jeu|penalt|qualif|qualify|tour suivant|clean|encaiss|inviolee|vierge|marge|\\becart|difference|' +
    'dernie|last team|win to nil|mene(?:ra|r)? (?:de |d\'|par |avec )|buts? d\'avance|paiement anticipe|sans (?:prendre|conceder)|fourchette|intervalle|multi-?buts|exact|prolongation|red card|expulsion|offside|(?:nombre|total) de buts');
  // Les mots qui ne changent rien au pari.
  var DECOR = new RegExp('\\b(?:le|la|les|l|un|une|entre|de|du|des|d|en|au|aux|a|dans|sur|pour|par|et|pendant|durant|match|matchs|rencontre|partie|equipes?|joueurs?|nombre|total|totaux|totale|buts?|goals?|points?|pts|temps|reglementaire|hors|avec|sans|prolongations?|' +
    'prol|incluses?|inclus|comprises?|compris|asiatiques?|marques?|inscrits?|plus|moins|ou|over|under|oui|non|yes|no|que|qui|il|y|elle|sera|aura|est|ne|n|pas|aucun|son|sa|ses|domicile|exterieur|au moins|minimum|maximum|mini|maxi?|set|sets|jeu|football|ce|cette|se|va|pari|fait|faire|the|of|in|team|total|asiatique|vs|final|finale|fin|joue|jouee?s?|nb|lignes?|alternati\\w*|principale?|supplementaires?|live|direct|cotes?|boostee?s?)\\b', 'g');

  /** « 2 a 3 », « 1-12 », « 13 ou plus », « 2 maximum », « moins de 3 », « exactement 2 », « 0 ou 1 but » → [min, max] ; max null : « ou plus » ; null : illisible. */
  function bornesDe(p) {
    var t = seuils(p.replace(/ ?\b(?:d')?(?:ecart|avance)\b/g, '')).replace(/\bd'(?=(?:plus|moins) de )|\b(?:buts?|points?|pts|goals?|exactement|entre)\b/g, ' ').replace(/\s+/g, ' ').trim(), x;
    if ((x = t.match(/(?:^|\s)(plus|moins) de (\d{1,3}(?:[.]\d{1,2})?)(?![\d.])/))) {
      if (/\d/.test(t.replace(x[0], ' '))) return null;
      return x[1] === 'plus' ? [Math.floor(+x[2]) + 1, null] : +x[2] > 0 ? [0, Math.ceil(+x[2]) - 1] : null;
    }
    if (/\d[.]\d/.test(t)) return null;
    if ((x = t.match(/(?:^|\s)\+ ?(\d{1,3})(?![\d.])/))) return [+x[1], null];
    if ((x = t.match(/(?:^|\s)(\d{1,3}) ?(?:-|a|et|ou|\/) ?(\d{1,3})(?![\d.])/))) return +x[1] < +x[2] ? [+x[1], +x[2]] : null;
    if ((x = t.match(/(?:^|\s)(\d{1,3})(?![\d.])/)) && !/\d/.test(t.replace(x[0], ' '))) return [+x[1], +x[1]];
    return /\baucun\b|\bpas de\b/.test(p) && !/\d/.test(t) ? [0, 0] : null;
  }

  // « Les Lakers gagnent » : comme « gagne ».
  function auSingulier(t) {
    return t.replace(/\b(gagne|remporte|s'impose|l'emporte|encaisse|mene|se qualifie|passe)(?:nt|ront)\b/g, '$1').replace(/\b(?:prennent|obtiennent)\b/g, function (x) { return x === 'prennent' ? 'prend' : 'obtient'; });
  }
  /** Sports à score : le même contrat que lireTennis. */
  function lireEquipes(m, p, market, pick, pa, pb, I) {
    // « Gagne une mi-temps » : l'une des deux, pas la première.
    m = auSingulier(m.replace(UNE_MT, '$1 au moins une mi-temps')); p = auSingulier(p.replace(UNE_MT, '$1 au moins une mi-temps')).replace(/\bau moins 1 (?=mi-?temps|equipe)/g, 'au moins une ').replace(/\b(?:d'|de |par |avec )un(?: seul| petit)? (but|point)(?= d'(?:ecart|avance)\b)/, 'de 1 $1').replace(/\b(par|de) plus d'un (but|point)\b/, '$1 plus de 1 $2');
    var tout = m + ' | ' + p, volley = I.name === 'Volleyball', parle = PARLE.test(tout) || (volley && /\bpoints?\b|\bset\b/.test(tout));
    var x, f = {}, t = ' ' + tout + ' ', camps, who, per = null, ou, line, yes, deuxPeriodes = false;
    function ok(mk) { mk = range1(mk); return M().valid(mk) ? mk : null; }
    // Volley, eSport, badminton… : un set (une map) au moins, pour l'un ou pour les deux.
    if (I.kind === 'sets' && (x = /\b(?:un|une|1) (?:set|map|manche|frame)\b/.exec(tout)) && !/\d[.]\d|\bou plus\b/.test(p)) {
      if (/\b(?:les (?:2|deux)|chaque|both)\b/.test(tout)) return ok({ type: 'both_set', yes: /\b(?:ne|pas)\b/.test(tout) ? false : ouiLu(p) !== false });
      who = M().teamSide(sansMots(pick), pa, pb) || M().teamSide(sansMots(market), pa, pb);
      if (/\b(?:gagne|remporte|prend)(?:ra|r)?\b/.test(tout)) return /\b(?:ne|pas|aucune?|non|sans)\b/.test(tout) || (who !== 'A' && who !== 'B') ? null : ok({ type: 'win_a_set', side: who });
    }
    // « 2 à 3 buts », « Lyon gagne de 1 à 12 points » : sans autre mot.
    var seulsNombres = /^\W*(?:\d{1,2} ?(?:-|a|ou)|entre \d{1,2} (?:et|a)) ?\d{1,2} (?:buts?|points?|pts)(?: (?:dans|pendant|sur) (?:le match|la rencontre)| au total| en tout)?\W*$/.test(p) && !m.trim();
    parle = parle || seulsNombres || /\b(?:gagne(?:ra|nt|ront)?|s'impose(?:ra)?|l'emporte(?:ra)?|victoire|vainqueur)(?: le match)? (?:avec (?:exactement |plus de )?|(?:de |d'|par )(?:exactement |(?:plus|moins) de |au (?:plus|moins) )?)\d/.test(tout);
    if (!parle && !(/\b(?:2|deux) equipes|\bbtts\b|double chance/.test(tout) && /\b(?:total|nombre)\b|\b(?:plus|moins) de\b|&|\bet\b/.test(tout))) return undefined;
    function prend(rx) { var y = rx.exec(t); if (y) t = t.slice(0, y.index) + ' ' + t.slice(y.index + y[0].length); return y; }
    prend(/\b(?:et |ou |, ?|\/ ?)?(?:tab|tirs? au but)(?=[ ,]*(?:et |ou )?(?:prolongations? )?(?:inclus|compris))/);             // « Vainqueur (prolongation et TAB inclus) »

    // Quel morceau du match ?
    // Les premiers parlent des moitiés du match ; les autres se cherchent une fois la période ôtée.
    var MOITIES = 6;
    function cherche(y) { while (prend(y[1])) f[y[0]] = true; }                              // redit : dans le marché et dans le pari
    MOTS.slice(0, MOITIES).forEach(cherche);
    if (f.zeromt) f.unemt = true;
    if (volley) x = [['s', 'set|manche', 5]];
    else if (I.name === 'Hockey') x = [['p', 'periode|tiers-? ?temps|tiers|tt', 3]];
    else x = [['q', 'quart-? ?temps|quart|quarter|qt|q', 4], ['h', 'mi-? ?temps|half|mt|periode', 2]];
    x.forEach(function (y) {
      var r = rang(t, y[1], y[2]);
      if (r.n === null || (r.n && per)) { deuxPeriodes = true; return; }
      if (r.n) { per = y[0] + r.n; t = t.replace(r.rx, ' '); }
    });
    if (f.plusmt) {
      // « Mi-temps avec le plus de buts » / « 2e mi-temps » ; « égalité ».
      if (!per && /\b(?:egalite|autant|nul|aucune|memes?|egal)\b/.test(p)) per = 'eg';
      return deuxPeriodes ? null : ok({ type: 'ht_most', per: per });
    }
    if (deuxPeriodes) return null;
    // « à la mi-temps », « mi-temps : … » : la première. Au hockey, le mot ne dit rien.
    if (!per && !volley && I.name !== 'Hockey' && prend(/\b(?:a la |de la |en |a )?mi-? ?temps\b|\bhalf-? ?time\b/)) per = 'h1';
    if (/mi-? ?temps|\bhalf\b|\bperiode|\btiers\b|\bquart/.test(t)) return null;

    MOTS.slice(MOITIES).forEach(cherche);
    if (f.prolnon) f.prol = true;
    if (f.nilnon) f.nil = true;
    // Les camps nommés, puis leurs mots ôtés du texte.
    camps = [M().teamSide(sansMots(pick), pa, pb), M().teamSide(sansMots(market), pa, pb)];
    [pa, pb].forEach(function (n) { BK.U.normName(n).split(' ').forEach(function (w) { if (w.length > 1) t = t.replace(new RegExp('(^|[^a-z0-9])' + w + '(?![a-z0-9])', 'g'), '$1 '); }); });
    var nul = new RegExp('\\b' + NUL + '\\b').test(p), dcx = f.dc || (nul && /\bou\b/.test(p)) ? doubleChance(pick, pa, pb) : null;
    who = camps[0] === 'A' || camps[0] === 'B' ? camps[0] : camps[1] === 'A' || camps[1] === 'B' ? camps[1] : null;
    if (camps[0] && camps[1] && camps[0] !== 'X' && camps[1] !== 'X' && camps[0] !== camps[1]) return null;
    if (!who && /\bdomicile\b/.test(t) !== /\bexterieur\b|\bvisiteurs?\b/.test(t)) who = /\bdomicile\b/.test(t) ? 'A' : 'B';
    if (nul) t = t.replace(new RegExp('\\b' + NUL + '\\b', 'g'), ' ');
    // « Lyon a le plus de corners » : pas « plus de » quelque chose.
    var plein = f.marge || f.fourch ? p : seuils(p);
    ou = sensLu(plein.replace(/\b(?:le )?plus (?:grand nombre )?(?:de |d')(?=[a-z])/g, ' ')); yes = ouiLu(p);

    // Les statistiques du match : les corners, les cartons, les tirs…
    var st = null;
    STAT.forEach(function (y) { if (y[1].test(t)) { if (st) st = 'trop'; else st = y[0]; while (prend(y[1])) { /* redit */ } } });
    line = ou ? nombreLu(plein) : null;
    if (ou && line == null) line = nombreLu(m);
    var plusBornes = !ou && !f.marge && !f.fourch ? null : bornesDe(p.replace(/\b(?:1re|1ere|1er|2e|2eme|2nde|3e|4e)\b[^|]*$/, ''));
    // Il ne doit rien rester que rien n'explique.
    var reste = t.replace(/[+-]? ?\d+(?:[.]\d+)?\+?/g, ' ').replace(DECOR, ' ').replace(/[^a-z]+/g, ' ').trim();
    if (reste) return null;
    if (f.zeromt || f.nilnon || f.prolnon) yes = false;
    // Un « pas » que rien d'autre n'explique : « Lyon ne marque pas en 2e mi-temps ».
    if (yes == null) yes = /\b(?:pas|aucune?|ne)\b/.test(t) ? false : null;
    function siOui() { return yes == null ? true : yes; }

    if (st) {
      // « Points de cartons » (10 le jaune, 25 le rouge) n'est pas le nombre de cartons.
      if (st === 'trop' || per || f.handicap || f.btts || f.dc || f.marge || f.fourch || f.deuxmt || f.unemt || f.score || /\bpair|impair|\bpremier|\b1er\b|\bpoints?\b/.test(tout)) return null;
      if (f.rouge || f.pen) return null;
      if (f.plusque || (f.res && !ou)) return ou || yes === false ? null : ok({ type: 'stat_most', quoi: st, side: who || (nul ? 'X' : null) });
      if (!ou || line == null || f.res) return null;
      if (who) return ok({ type: 'stat_team', quoi: st, side: who, ou: ou, line: line });
      if (/\bequipe\b|domicile|exterieur/.test(tout)) return null;
      return ok(st === 'corners' || st === 'cards' ? { type: st, ou: ou, line: line } : { type: 'stat_ou', quoi: st, ou: ou, line: line });
    }
    if (f.rouge || f.pen) {
      // « Penalty pour Lyon », « carton rouge en 2e mi-temps », « penalty marqué » : plus précis.
      // Combien ? « Au moins un », « plus de 0,5 » : il y en a un. « 2 cartons rouges », « plus d'un » : plus précis aussi.
      x = t.match(/\d+(?:[.]\d+)?/g) || [];
      if (x.some(function (n) { return n !== '0.5'; }) || /\b(?:plus|moins) d'/.test(t) || (!x.length && /\b(?:nombre|total)\b/.test(m))) return null;
      if (x.length ? !ou : ou && !/\b(?:au moins|minimum) (?:un|une|1) (?:carton|penalt|expulsion)/.test(tout)) return null;
      if (x.length && ou === 'under') yes = yes === false;
      if (who || per || (f.rouge && f.pen) || /\bmarque|\brate|\bmanque|\bpremier|\b1er\b|\btransforme/.test(tout) || f.btts || f.res) return null;
      return m || /penalt|rouge|expuls|red card/.test(p) ? ok({ type: f.rouge ? 'red' : 'pen', yes: siOui() }) : null;
    }
    // « Gagne et se qualifie », « Qualification et vainqueur » : deux conditions.
    if (f.qualif && f.res && /\bet\b|[&+]/.test(tout)) return null;
    if (f.qualif) return who && !per && !ou && !f.btts && !f.marge && yes !== false && !/groupe|poule|finale|1er|premier/.test(tout) ? ok({ type: 'qualif', side: who }) : null;
    if (f.prol) return who || ou || per ? null : ok({ type: 'overtime', yes: siOui() });
    if (f.mene2) return who && !nul && !per && !ou && yes !== false && !['btts', 'bttsnon', 'deuxmt', 'unemt', 'nil', 'clean', 'encaisse', 'dernier', 'dc', 'marge', 'fourch', 'plusque', 'score', 'handicap'].some(function (k) { return f[k]; }) ? ok({ type: 'win_lead2', side: who }) : null;
    // « Mène de 3 buts », « 2 buts d'avance », « paiement anticipé » : pendant le match. « Gagne avec 2 buts d'avance » : à la fin, un écart.
    if (PENDANT.test(tout) && !per && !A_LA_FIN.test(tout)) return null;
    if (f.dernier) return per || ou ? null : ok({ type: 'last_team', side: who || (/\baucun|pas de but|no goal|personne/.test(p) || nul ? 'X' : null) });
    if (f.nil) return who && !per && !ou ? ok({ type: 'win_nil', side: who, yes: siOui() }) : null;
    if (f.clean || f.encaisse) {
      // « Lyon encaisse (au moins un but) » : le contraire de « Lyon n'encaisse pas ».
      x = seuils(tout).replace(/\bequipe [12]\b/g, ' ');
      if (!who || per || f.res || (/\d/.test(x) && !(f.encaisse && /^\D*\bplus de 0\.5\D*$/.test(x)))) return null;
      return ok({ type: 'clean', side: who, yes: f.encaisse ? yes === false : siOui() });
    }

    // Une moitié, l'autre, ou les deux.
    if (f.deuxmt || f.unemt) {
      if (!who || per || ou || f.btts || f.dc || nul) return null;
      // « Gagne et marque dans les deux mi-temps » : deux conditions.
      if (f.res) return /\bmarque/.test(tout) ? null : ok({ type: f.deuxmt ? 'win_both' : 'win_half', side: who, yes: siOui() });
      return f.deuxmt && /\bmarque|\bbut/.test(tout) ? ok({ type: 'both_halves', side: who, yes: siOui() }) : null;
    }
    if (per) {
      if (f.marge || f.fourch || f.plusque) return null;
      if (f.btts || f.bttsnon) return ou || who || f.res || f.dc ? null : ok({ type: 'per_btts', per: per, yes: f.bttsnon ? false : siOui() });
      if (f.score) { x = p.match(/(^|[^\d.])(\d{1,2}) ?[-:] ?(\d{1,2})(?![\d.])/); return x && !ou ? ok({ type: 'per_score', per: per, score: +x[2] + '-' + +x[3] }) : null; }
      if (f.dc || dcx) return dcx && !ou ? ok({ type: 'per_dc', per: per, dc: dcx }) : null;
      if (f.handicap || (!ou && who && signeLu(p) != null)) { x = signeLu(p); return who && x != null && !ou ? ok({ type: 'per_hcp', per: per, side: who, line: x }) : null; }
      // « Buts d'une équipe en 2e mi-temps », sans qu'on sache laquelle : pas le total des deux.
      if (ou && !who && /\bequipe\b|domicile|exterieur/.test(tout)) return null;
      if (ou) return line == null || f.res ? null : ok(who ? { type: 'per_team', per: per, side: who, ou: ou, line: line } : { type: 'per_total', per: per, ou: ou, line: line });
      if (/\d/.test(p.replace(/\b(?:1re|1ere|1er|2e|2eme|2nde?|3e|3eme|4e|4eme|5e)\b|\b(?:q|qt|mt|set|periode|quart|quart-?temps) ?\d\b/g, ''))) return null;
      // « But en 2e mi-temps », « pas de but en 1re mi-temps ».
      if (!who && !nul && I.unit[1] === 'buts' && !f.res && /\bbut\b/.test(tout) && !/\b(?:nombre|total|equipe|ou)\b/.test(tout)) return ok({ type: 'per_total', per: per, ou: yes === false ? 'under' : 'over', line: 0.5 });
      // « Lyon marque en 2e mi-temps ».
      if (who && /\bmarque/.test(tout) && !f.res) return ok({ type: 'per_team', per: per, side: who, ou: yes === false ? 'under' : 'over', line: 0.5 });
      // « Lakers gagnent le 1er quart-temps et le match » : deux conditions.
      if (/\bou\b/.test(p) || /(?:\b(?:et|puis|mais)\b|[,+&]) ?(?:[\w'-]+ ){0,4}?(?:gagn\w+|perd\w*|remport\w+|l'emport\w+|s'impos\w+|vainqueurs?|victoires?|match|rencontre)\b/.test(p)) return null;
      return who || nul ? (yes === false ? null : ok({ type: 'per_res', per: per, side: who || 'X' })) : null;
    }
    // Volley : les points de tout le match.
    if (volley) {
      if (!/\bpoints?\b/.test(tout)) return undefined;
      if (f.handicap) { x = signeLu(p); return who && x != null ? ok({ type: 'pts_hcp', side: who, line: x }) : null; }
      return ou && line > 60 && !who && !f.res ? ok({ type: 'pts_ou', ou: ou, line: line }) : null;
    }

    // Deux paris en un.
    if (f.btts || f.bttsnon) {
      if (f.marge || f.fourch || f.score || f.handicap) return null;
      x = f.bttsnon ? false : /\bnon\b|pas de but d'un/.test(p) ? false : true;
      if ((f.dc || dcx) && ou) return null;
      if (f.dc || dcx) return dcx ? ok({ type: 'dc_btts', dc: dcx, yes: x }) : null;
      if (ou && line != null && !who && !nul && !f.res) return ok({ type: 'btts_total', yes: x, ou: ou, line: line });
      return ou ? null : undefined;
    }
    if (f.dc || dcx) return ou ? (dcx && line != null && !f.marge ? ok({ type: 'dc_total', dc: dcx, ou: ou, line: line }) : null) : undefined;

    // Un écart, une fourchette.
    if (f.marge) {
      if (signeLu(p) != null && /[.]5/.test(p)) return undefined;                          // « Écart » / « Lyon −1,5 » : un handicap
      if (!who || !plusBornes || nul) return null;
      x = Math.max(1, plusBornes[0]);                                                         // « par 2 buts ou moins » : 1 ou 2, il gagne
      return ok(plusBornes[1] === null ? { type: 'margin', side: who, min: x } : { type: 'margin', side: who, min: x, max: plusBornes[1] });
    }
    if (f.fourch || (!ou && !who && !nul && !f.res && !f.score && !f.handicap && (seulsNombres || /\b(?:nombre|total) de (?:buts|points)\b/.test(m)) && /\d/.test(p))) {
      x = f.score || who || nul || f.handicap ? null : bornesDe(p);
      return !x ? null : x[1] === null ? ok({ type: 'total', ou: 'over', line: x[0] - 0.5 }) : ok({ type: 'range', min: x[0], max: x[1] });
    }
    return undefined;
  }

  /* ── Plusieurs matchs à la fois ── */
  var EN_LETTRES = { deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };
  // « 6 matchs de Ligue 2 » : leur nombre, puis leur compétition, jusqu'au pari.
  var DES_MATCHS = new RegExp('\\b(\\d{1,2}|' + Object.keys(EN_LETTRES).join('|') + ') (?:matchs|matches|rencontres)\\b(?: (?:de la |de l\'|de |du |des |d\'|en )(?:(?!(?:plus|moins|over|under|total|nombre|buts?|avec|qui|dont|ou|sans)\\b)[a-z0-9\'.&-]+ ?)+)?', 'g');
  var SANS_NOMBRE = /\b(?:plusieurs|tous les) (?:matchs|matches|rencontres)\b|\bmatchs (?:de|du|des) /;
  var DECOR_MULTI = /\b(?:total|nombre|cumuls?|cumules?|ensemble|de|du|des|d|le|la|les|l|ces|ce|sur|dans|pour|en|au|aux|et|a|buts?|goals?|marques?|inscrits?|multi|plusieurs|matchs?|rencontres?|journee|soiree|jour|soir|football|foot|plus|moins|over|under|temps|reglementaire)\b/g;
  /**
   * « +/- But(s) 6 matchs de Ligue 2 (2/01) (Journée) » / « Plus 17,5 », « plus de 17,5 buts sur les 6 matchs de Ligue 2 » : tous leurs buts.
   * lieu : la case du match (« 6 matchs de Ligue 2 »). Le même contrat que lireTennis : undefined, ce texte ne parle pas de plusieurs matchs.
   */
  function lireMulti(m, p, lieu, I) {
    if (I.kind === 'tennis' || I.kind === 'duel') return undefined;
    var t = (' ' + m + ' | ' + p + ' ').replace(/\(s\)/g, 's'), l = [], x, ou, line, plein;        // « But(s) »
    (t + ' | ' + lieu).replace(DES_MATCHS, function (z, n) { n = EN_LETTRES[n] || +n; if (l.indexOf(n) === -1) l.push(n); });
    if (!l.length) return SANS_NOMBRE.test(t) ? null : undefined;
    if (l.length > 1 || I.name !== 'Football') return null;
    // « 2/01 », « du 2 au 4/01 », « J17 », « 17e journée » : quand, pas combien.
    plein = t.replace(DES_MATCHS, ' ').replace(/\b(?:\d{1,2} ?(?:\/\d{1,2})? ?(?:-|au|et) ?)?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ').replace(/\bj ?\d{1,2}\b|\b\d{1,2}(?:e|eme|re|ere) journee\b/g, ' ');
    var nomme = /\b(?:total|nombre|cumul\w*)\b|\bmulti-? ?buts?|\+ ?\/ ?-|\bplus ?\/ ?moins/.test(plein);
    plein = seuils(plein.replace(/\+ ?\/ ?-|\bplus ?(?:\/|ou) ?moins(?: de)?\b/g, ' '));
    x = plein.match(/\b(?:plus|moins|over|under)\b|(?:^|[ :|(])[+-](?= ?(?:de )?\d)/g) || [];
    ou = x.map(function (y) { return /plus|over|\+/.test(y) ? 'over' : 'under'; });
    line = plein.match(/\d+(?:[.]\d+)?/g) || [];
    if (!ou.length || ou.some(function (y) { return y !== ou[0]; }) || line.length !== 1) return null;
    if (/[a-z]/.test(plein.replace(DECOR_MULTI, ' '))) return null;
    // « Plus de 2,5 buts dans les 3 matchs » : dans chacun, sans doute. Sans le nom du pari, il faut une ligne qui soit celle de tous ces matchs.
    return nomme || +line[0] >= l[0] * 1.25 ? (x = { type: 'multi_total', n: l[0], ou: ou[0], line: +line[0] }, M().valid(x) ? x : null) : null;
  }
  /** Le nom d'un camp se cherche sans ces mots : « Corners d'une équipe » n'est pas « Équipe 1 ». */
  function sansMots(s) { return String(s || '').replace(/\b(?:double chance|et|oui|non|nul|mi-temps)\b/gi, ' '); }
  /** « PSG ou nul », « 1X », « Nul ou Lyon et … » → '1X' | 'X2' | '12' | null. */
  function doubleChance(pick, pa, pb) {
    var t = String(pick || '').replace(/^\W*double chance\W*/i, '').replace(/(?:\s(?:et|&|\+|avec)\s|\s*[&+]\s*|\s+(?:en|a la|à la|au)\s+(?=\d|1|mi)).*$/i, ''), q = t.toLowerCase().replace(/[^0-9a-z]/g, '');
    if (/^(?:1x|1n|x1|n1)$/.test(q)) return '1X';
    if (/^(?:x2|n2|2x|2n)$/.test(q)) return 'X2';
    if (/^(?:12|21)$/.test(q)) return '12';
    var l = t.split(/\s+ou\s+|\s*\/\s*|\s+or\s+/i).map(function (x) { return new RegExp('^\\W*(?:le |un )?' + NUL + '\\W*$', 'i').test(M().plat(x)) ? 'X' : M().teamSide(x, pa, pb); });
    if (l.length !== 2 || !l[0] || !l[1] || l[0] === l[1]) return null;
    return { AX: '1X', BX: 'X2', AB: '12' }[l.sort().join('')] || null;
  }

  BK.Precis = {
    service: service, releveService: releveService, sansService: sansService, attenteService: attenteService,
    T: T, PER: PER, QUOI: QUOI, SCORES_SET: SCORES_SET, cap: cap, est: est, nom: nom, dire: dire, morceaux: morceaux, champ: champ, range1: range1, joue: joue, rangSet: rangSet, seuils: seuils,
    garder: garder, semer: semer, variantes: variantes, exemple: exemple, ecrit: ecrit, bornes: function (t) { return bornesDe(M().plat(t).replace(/,/g, '.')); },
    releve: releve, arrete: arrete, rang: rang, nombreLu: nombreLu, lireTennis: lireTennis, lireEquipes: lireEquipes, lireMulti: lireMulti, multi: multi, somme: somme, NB_MATCHS: NB_MATCHS
  };
})(window.BK = window.BK || {});
