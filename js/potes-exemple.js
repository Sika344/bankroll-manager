/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le groupe d'EXEMPLE du mode potes (BK.PotesExemple)

   Pour qui n'a pas de compte : un groupe inventé, dit comme tel à l'écran,
   où l'on peut tout toucher (réagir, commenter, « Je l'ai aussi », valider un
   résultat). Rien n'est envoyé ni enregistré ; tout repart de zéro à la
   prochaine ouverture.

   repondre(geste, p) rend les mêmes formes que la porte de la base
   (sql/potes.sql) : js/potes.js affiche l'exemple et les vrais groupes avec
   le même code. Classement, profils et semaine sont CALCULÉS sur les listes
   de paris ci-dessous, et volontairement modestes : la plupart perdent un
   peu, comme dans la vraie vie.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, MOI = 'toi', G = 'exemple';
  var SPORT = { f: 'Football', t: 'Tennis', b: 'Basketball', r: 'Rugby', a: 'Football US' };

  // Paris d'un mois, dans l'ordre : sport, cote, x mise en unités (1 par défaut), G gagné / P perdu.
  // sem : combien des derniers tombent dans les 7 derniers jours ; j : jours depuis l'arrivée dans le groupe.
  var GENS = {
    toi: { nom: 'Toi', c: 4, chef: true, j: 72, sem: 6,
      mois: 't1.8G t2.05P f1.65G t1.9G t2.2P f1.72G f1.55G t1.88P f2.4P t1.7G t1.95G f1.6P t1.85P f2.1G t1.75G t1.9P f1.68G f2.02P t1.83G',
      avant: 't1.72P t1.9G f1.85P f1.6G t2.1P t1.66G t1.95P f1.7G t1.8P t1.75G f2.3P t1.88G t1.62P f1.9G' },
    lucas: { nom: 'Lucas', c: 0, j: 70, sem: 5,
      mois: 'f1.85G f2.1P t1.62G f1.95P f2.3G f1.7G f1.5G t2.05P f1.9P f1.75G f3.1P f1.66G t2.2G f1.8P f1.58G t1.92P f1.85G',
      avant: 'f1.8P f1.62G f2.05P f1.7G f1.9P f1.55G t1.85G f2.2P f1.66P f1.75G f1.95G f1.8P' },
    ines: { nom: 'Inès', c: 1, j: 66, sem: 5,
      mois: 'b1.87G b1.72G b1.9P b1.65G b2P b1.8G b1.95P b1.7P b1.55G b1.88P b1.91G b1.76P b1.83G b1.87G',
      avant: 'b1.9G b1.8P b1.75G b1.95G b1.7P b1.85G b2.05P b1.6G b1.9P b1.82G b1.77G' },
    karim: { nom: 'Karim', c: 2, j: 38, sem: 8,
      mois: 'f1.7G f5.2x0.5P r1.85P f1.6G f2.05G f4.8x0.5P r1.75P f1.9G f1.66P f2.1P r1.8G f1.72P f1.95G f5.6x0.5P f1.58G f2.2P r1.85G f1.9P f1.7G f1.65P f6.4x0.5P',
      avant: 'f1.8G f1.75P r1.9P f1.65G f4.5x0.5P r1.7G f1.85P f2.1G f1.6P f1.72G f1.95P f5.1x0.5P' },
    sami: { nom: 'Sami', c: 3, j: 4, sem: 6,
      mois: 'a1.91G a1.87P a2.05G a1.8P a1.95G a1.9P', avant: '' }
  };

  var E = null;                        // l'exemple en cours (une copie neuve à chaque ouverture)
  var no = 0;

  function ilya(min) { return new Date(Date.now() - min * 60e3).toISOString(); }
  function ligne(o, sport, comp, event, mk, cote, plus) {
    var c = BK.Sports.sides(event), d = BK.Markets.describe(mk, c[0], c[1], sport);
    return Object.assign({ sport: sport, comp: comp, event: event, market: d.market, pick: d.pick, mk: mk, odds: cote }, plus);
  }
  function com(u, min, t) { return { id: ++no, u: u, t: t, le: ilya(min) }; }

  function ouvrir() {
    var j = function (n) { return U.addDays(U.today(), n); }, h = function (jour, heure) { return Date.parse(jour + 'T' + heure + ':00Z'); };
    no = 0;
    E = {
      mois: {}, avant: {},
      cartes: [
        { u: 'lucas', id: 'ex-haaland', le: ilya(12), st: 'pending', sport: 'Football', comp: 'Premier League', jour: j(1), cote: 1.55, mise: 1, quand: 'avant', avec: ['ines'],
          sel: [ligne(0, 'Football', 'Premier League', 'Newcastle - Man. City', { type: 'p_goal', player: 'Erling Haaland' }, 1.55, { result: 'pending', debut: h(j(1), '20:00') })],
          re: [{ s: 'feu', n: 2 }, { s: 'oeil', n: 1 }],
          com: [com('karim', 9, '1,55 c\'est trop court pour moi, je passe'), com('ines', 5, 'Je l\'ai aussi, à 1,60')] },
        { u: 'ines', id: 'ex-wemby', le: ilya(64), regle: ilya(64), st: 'won', sport: 'Basketball', comp: 'NBA', jour: U.today(), cote: 1.87, mise: 1, gain: 0.87, quand: 'avant',
          sel: [ligne(0, 'Basketball', 'NBA', 'San Antonio Spurs - Houston Rockets', { type: 'p_pts', player: 'Victor Wembanyama', ou: 'over', line: 30.5 }, 1.87, { result: 'won' })],
          re: [{ s: 'bravo', n: 3 }, { s: 'feu', n: 1 }], com: [com('lucas', 48, 'La reine de la NBA')] },
        { u: 'toi', id: 'ex-toi', le: ilya(190), st: 'pending', sport: 'Tennis', comp: 'United Cup', jour: j(2), cote: 1.8, mise: 1, quand: 'avant',
          sel: [ligne(0, 'Tennis', 'United Cup', 'Ugo Humbert - Alex de Minaur', { type: 'games_ou', ou: 'over', line: 22.5 }, 1.8, { result: 'pending' })],
          re: [{ s: 'feu', n: 1 }], com: [com('sami', 150, 'Ça part en trois sets, je te suis')] },
        { u: 'karim', id: 'ex-combi', le: ilya(26 * 60), regle: ilya(26 * 60), st: 'lost', sport: 'Football', comp: '', jour: j(-1), cote: 6.4, mise: 0.5, gain: -0.5, quand: 'avant',
          sel: [ligne(0, 'Football', 'Ligue 1', 'Marseille - Nice', { type: 'res', side: 'A' }, 1.62, { result: 'won' }),
            ligne(0, 'Football', 'Premier League', 'Arsenal - Fulham', { type: 'res', side: 'A' }, 1.4, { result: 'won' }),
            ligne(0, 'Football', 'Ligue 1', 'Lyon - Rennes', { type: 'total', ou: 'over', line: 2.5 }, 1.75, { result: 'won' }),
            ligne(0, 'Football', 'Premier League', 'Chelsea - Brentford', { type: 'res', side: 'A' }, 1.61, { result: 'lost' })],
          re: [{ s: 'rire', n: 3 }],
          com: [com('sami', 25 * 60, 'Le combiné à 4, classique'), com('ines', 24.6 * 60, 'Une demi-unité, ça va. Bien joué la petite mise'), com('karim', 24.4 * 60, 'Promis, que des simples jusqu\'à Noël prochain')] }
      ],
      reponse: { k: 'exemple', res: 'won', gain: 0.85, qui: ['lucas'], sel: { event: 'Paris SG - Lille', pick: 'Ousmane Dembélé buteur' } }
    };
    Object.keys(GENS).forEach(function (u) { E.mois[u] = lire(GENS[u].mois); E.avant[u] = lire(GENS[u].avant); });
  }

  /* ── Les listes de paris, et ce qu'on en calcule ──────────────────────── */
  function lire(t) {
    return t.split(' ').filter(Boolean).map(function (x) {
      var m = /^([a-z])([\d.]+)(?:x([\d.]+))?([GP])$/.exec(x), mise = m[3] ? +m[3] : 1;
      return { s: SPORT[m[1]], mise: mise, g: m[4] === 'G', gain: m[4] === 'G' ? mise * (m[2] - 1) : -mise };
    });
  }
  function calc(l) {
    var r = { n: l.length, d: l.length, g: 0, r: 0, mise: 0, gain: 0, courbe: [], s: {} };
    l.forEach(function (b) {
      r.mise += b.mise; r.gain += b.gain; if (b.g) r.g++;
      r.courbe.push(+r.gain.toFixed(2));
      r.s[b.s] = (r.s[b.s] || 0) + 1;
    });
    r.y = r.mise ? +(r.gain / r.mise * 100).toFixed(2) : null;
    return r;
  }
  function mois(p) {
    var ym = U.today().slice(0, 7);
    if (p.mois !== 'avant') return ym;
    return +ym.slice(5) === 1 ? (+ym.slice(0, 4) - 1) + '-12' : ym.slice(0, 5) + String(+ym.slice(5) - 1).padStart(2, '0');
  }

  /* ── Les réponses, dans les formes de la porte ────────────────────────── */
  function carte(c) {
    var o = Object.assign({}, c), d = c.com[c.com.length - 1];
    delete o.com;
    o.nc = c.com.length;
    if (d) o.der = { u: d.u, t: d.t, le: d.le };
    return o;
  }
  function trouver(p) {
    var c = E.cartes.find(function (x) { return x.u === p.u && x.id === p.id; });
    if (!c) throw new Error('pari_introuvable');
    return c;
  }
  function fiche() {
    return { id: G, nom: 'Les Frérots', ouvert: true, chef: true, membres: Object.keys(GENS).map(function (u) {
      return { u: u, pseudo: GENS[u].nom, couleur: GENS[u].c, chef: GENS[u].chef, depuis: ilya(GENS[u].j * 1440) };
    }) };
  }
  var GESTES = {
    etat: function () {
      ouvrir();
      return { v: 1, profil: { pseudo: 'Toi', couleur: GENS.toi.c, regles: '', exclu: false, montre: { unites: true, stats: true, book: false, euros: false } },
        groupes: [{ id: G, nom: 'Les Frérots', chef: true, partage: true, n: Object.keys(GENS).length, neufs: { com: 0, moi: 0, paris: 0 } }], bloques: [], unite: 10, signalements: null };
    },
    fil: function () { return { groupe: fiche(), fil: E.cartes.map(carte), vu: ilya(30), pour_moi: [], reponses: [], exemple: E.reponse }; },
    classement: function (p) {
      var ce = p.mois !== 'avant';
      return { mois: mois(p), lignes: Object.keys(GENS).map(function (u) { var r = calc(E[ce ? 'mois' : 'avant'][u]); return { u: u, n: r.n, g: r.g, d: r.d, r: 0, y: r.y }; }),
        semaine: ce ? Object.keys(GENS).map(function (u) { var r = calc(E.mois[u].slice(-GENS[u].sem)); return { u: u, n: r.n, g: r.g, d: r.d, mise: r.mise, gain: r.gain }; }) : null };
    },
    membre: function (p) {
      var x = GENS[p.u], r = calc(E[p.mois === 'avant' ? 'avant' : 'mois'][p.u]);
      return { u: p.u, pseudo: x.nom, couleur: x.c, chef: !!x.chef, depuis: ilya(x.j * 1440), partage: true, unites: true, stats: true, book: false, euros: false, mois: mois(p),
        fil: E.cartes.filter(function (c) { return c.u === p.u; }).map(carte), n: r.n, g: r.g, d: r.d, r: 0, y: r.y, courbe: r.courbe,
        sports: Object.keys(r.s).map(function (s) { return { s: s, n: r.s[s] }; }).sort(function (a, b) { return b.n - a.n; }) };
    },
    commentaires: function (p) { var c = trouver(p); return { carte: carte(c), com: c.com.slice() }; },
    commenter: function (p) { var c = trouver(p); c.com.push(com(MOI, 0, String(p.t).slice(0, 280))); return GESTES.commentaires(p); },
    effacer: function (p) {
      var c = E.cartes.find(function (x) { return x.com.some(function (y) { return y.id === p.com; }); });
      if (!c) throw new Error('commentaire_introuvable');
      c.com = c.com.filter(function (y) { return y.id !== p.com; });
      return { com: c.com.slice() };
    },
    reagir: function (p) {
      var c = trouver(p), r = c.re.find(function (x) { return x.s === p.s; });
      if (!r) c.re = c.re.concat(r = { s: p.s, n: 0 });
      if (!!r.moi !== !!p.on) { r.n += p.on ? 1 : -1; r.moi = !!p.on; }
      c.re = c.re.filter(function (x) { return x.n > 0; }).map(function (x) { return Object.assign({}, x); });
      return { carte: carte(c) };
    },
    // Propres à l'exemple : sur un vrai groupe, ces deux gestes écrivent dans la bankroll.
    aussi: function (p) { var c = trouver(p); c.avec = (c.avec || []).filter(function (u) { return u !== MOI; }).concat(MOI); return { carte: carte(c) }; },
    regler: function () { if (E.reponse) E.mois.toi = E.mois.toi.concat(lire('f1.85G')); E.reponse = null; return {}; }
  };

  BK.PotesExemple = {
    MOI: MOI,
    repondre: function (geste, p) {
      if (!E) ouvrir();
      if (!GESTES[geste]) throw new Error('geste_inconnu');
      return GESTES[geste](p || {});
    }
  };
})(window.BK = window.BK || {});
