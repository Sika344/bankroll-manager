/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — les résultats du tennis (BK.Finaux)

   Le score final des matchs de simple (ATP, Challenger, WTA, ITF femmes), jour
   par jour, lu sur api/bankroll?tennis=jour,jour (serveur MatchUp). Ouvert à
   TOUT compte connecté, abonné ou non : c'est ce qui règle les paris de tennis
   tout seuls (js/settle.js) et retrouve le match d'un pari écrit à la main
   (js/liens.js). Rien d'autre n'y passe : ni programme, ni cote, ni analyse.
   Sans compte : pas une requête, le pari se règle en tapant son score.

   Seulement les jours utiles, quelques Ko chacun : relus au bout de 10 minutes
   tant qu'un résultat peut encore y arriver, de 6 heures ensuite. MatchUp met
   ses résultats à jour toutes les 3 heures environ.

   Une ligne = [aaaammjj, adversaire, tournoi, surface, score, tour, gagné(0/1), service]
   sous le nom de chaque joueur, le score étant écrit de son point de vue ; un
   match a donc une ou deux lignes. Celui d'un abandon est le même chez les
   deux : vu de celui qui passe (« … ret. »), ou on ne sait pas duquel (« … RET »).
   service = [ses aces, ceux de l'autre, ses doubles fautes, celles de l'autre, ses
   breaks, ceux de l'autre]. Il manque tant qu'ils ne sont pas relevés, quelques
   heures après le score, et pour toujours dans certains petits tournois.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ymd = BK.Settle.ymd;
  var AGE = 180, LOT = 31;        // le serveur ne remonte pas plus loin, et rend 31 jours à la fois (api/_bankroll-tennis.js)
  var RECENT = 10 * 60e3, VIEUX = 6 * 3600e3, REPOS = 30e3, MUET = 'Les résultats du tennis n\'ont pas répondu';
  var LETTRE = { H: 'Hard', C: 'Clay', G: 'Grass' };
  /** J : jour → { at, gen, su, l: [[circuit, joueur, ligne]…] } (gen : la lecture qui l'a rendu ; su : le serveur l'a servi, il n'était
   *  pas trop vieux) ; NIV : tournoi → [code, libellé], par circuit. */
  var J = Object.create(null), NIV = { atp: Object.create(null), wta: Object.create(null) };
  var gen = 0, lit = 0, rate = 0, file = Promise.resolve(), memoI = null, memoC = null;

  function gagne(r) { return r[6] === 1 || r[6] === '1' || r[6] === true; }
  function paire(a, b) { return [U.normName(a), U.normName(b)].sort().join('|'); }
  function ouvert() { return !!(BK.Auth && BK.Auth.user); }

  /* ── Lecture, par jours ───────────────────────────────────────────────── */
  /** Les jours de « de » à « a », sans dépasser aujourd'hui ni ce que le serveur garde. */
  function jours(de, a) {
    var jour = /^\d{4}-\d{2}-\d{2}$/, auj = U.today(), deb = U.addDays(auj, -AGE), l = [];
    if (!jour.test(de) || !jour.test(a)) return l;
    for (var j = de < deb ? deb : de, fin = a < auj ? a : auj; j <= fin; j = U.addDays(j, 1)) l.push(j);
    return l;
  }
  /** apres : le numéro de la lecture d'avant ; il en faut une plus récente. */
  function frais(j, apres) {
    var x = J[j];
    return !!x && x.gen > (apres || 0) && Date.now() - x.at < (U.dayDiff(j, U.today()) <= 2 ? RECENT : VIEUX);
  }
  function manquants(l, apres) { return l.filter(function (j, i) { return l.indexOf(j) === i && !frais(j, apres); }); }
  /** Lit ces jours-là, sauf ceux qui viennent de l'être (force : tous). Les appels se suivent, jamais deux à la fois.
   *  Lève si le serveur ne répond pas ; sans force, il n'est alors pas redemandé avant 30 secondes. */
  function lire(l, force) {
    var apres = force ? gen : 0;
    if (!ouvert() || !manquants(l, apres).length) return Promise.resolve();
    function repos() { return !force && rate > Date.now() - REPOS; }
    if (repos()) return Promise.reject(new Error(MUET));
    lit++;
    var p = file.then(function () {
      if (repos()) throw new Error(MUET);
      return parLots(manquants(l, apres));
    });
    function fini() { lit--; }
    file = p.then(fini, fini);
    return p;
  }
  async function parLots(l) {
    try {
      for (var i = 0; i < l.length; i += LOT) ranger(l.slice(i, i + LOT), await demander(l.slice(i, i + LOT)));
      rate = 0;
    } catch (e) { rate = Date.now(); gen++; throw new Error(MUET + ' (' + e.message + ')'); }
  }
  async function demander(l) {
    var d = await BK.MU.getUrl(function () { return BK.CONF.SYNC + '?tennis=' + l.join(','); }, { auth: true });
    if (!d || d.v !== 1 || !d.atp || !d.wta) throw new Error('réponse inattendue');
    return d;
  }
  function ranger(l, d) {
    var t = Date.now(), su = Array.isArray(d.jours) ? d.jours : l;
    gen++;
    l.forEach(function (j) { J[j] = { at: t, gen: gen, su: su.indexOf(j) !== -1, l: [] }; });
    ['atp', 'wta'].forEach(function (q) {
      var H = d[q], c = (d.cat || {})[q] || {};
      Object.keys(c).forEach(function (n) { NIV[q][n] = c[n]; });
      Object.keys(H).forEach(function (p) {
        (Array.isArray(H[p]) ? H[p] : []).forEach(function (r) {
          var j = r && r.length > 6 && r[1] ? ymd(r[0]) : '';
          if (l.indexOf(j) !== -1) J[j].l.push([q, p, r]);
        });
      });
    });
  }
  /** Tous ces jours ont-ils été lus ? (un résultat vu reste vu, même s'il est temps d'y revenir) */
  function lus(l) { return l.every(function (j) { return !!J[j] && J[j].su; }); }
  function tousFrais(l) { return l.every(function (j) { return frais(j); }); }

  /* ── Les noms des joueurs ─────────────────────────────────────────────── */
  var PARTICULE = /^(?:van|von|de|der|den|del|di|da|la|le|el)$/, dits = Object.create(null), nDits = 0;
  function mots(t) {
    if (dits[t]) return dits[t];
    if (++nDits > 6000) { dits = Object.create(null); nDits = 0; }
    // Coco Gauff : son vrai prénom, Cori, dans les résultats.
    return (dits[t] = U.normName(String(t).replace(/[([].*?[)\]]/g, ' ')).replace(/\bcoco(?= gauff\b)/, 'cori').split(' ').filter(Boolean));
  }
  function famille(n) { return n.length > 1 ? n.slice(1) : n; }
  /** Ce qui est écrit désigne-t-il ce joueur ? Chaque mot est dans son nom, dont un de son nom de famille ; une lettre seule est une initiale. */
  function joueur(t, nom) {
    var m = mots(t), n = mots(nom), fam = famille(n);
    if (!m.length || !n.length) return false;
    if (m.join('') === fam.join('')) return true;                             // « OConnell »
    return m.every(function (w) { return w.length === 1 ? n.some(function (x) { return x[0] === w; }) : n.indexOf(w) !== -1; }) &&
      m.some(function (w) { return w.length > 1 && !PARTICULE.test(w) && fam.indexOf(w) !== -1; });
  }
  /** « Dan Evans » et « Daniel Evans » : le même joueur ; Francisco et Juan Manuel Cerundolo : non. */
  function memeJoueur(a, b) {
    var x = mots(a), y = mots(b);
    return x.join(' ') === y.join(' ') || (famille(x).join(' ') === famille(y).join(' ') && (x[0].indexOf(y[0]) === 0 || y[0].indexOf(x[0]) === 0));
  }
  function pareil(a, b) { return memeJoueur(a, b) || joueur(a, b) || joueur(b, a); }

  /* ── Niveau d'un tournoi ──────────────────────────────────────────────── */
  /** « ATP 250 », « CH 75 », « W35 »… ou '' si inconnu. */
  function categorie(q, nom) { return (NIV[q][nom] || NIV[q][BK.MU.tournoi(nom)] || [''])[0]; }
  var TIER = { GC: 'G', 'ATP 1000': 'M', 'ATP 500': '500', 'ATP 250': '250', 'WTA 1000': '1000', 'WTA 500': '500', 'WTA 250': '250', 'WTA 125': '125', WTA: 'WTA', 'BJK Cup': 'BJK' };
  /** Circuit, niveau et libellé, comme sur une carte du programme. */
  function niveau(q, nom) {
    var x = NIV[q][nom] || NIV[q][BK.MU.tournoi(nom)] || [], c = x[0] || '', l = x[1] || null;
    if (q === 'wta') return /^(W\d|ITF)/.test(c || nom) ? { circuit: 'ITF', tier: 'ITF', nom: /^W\d/.test(c) ? c : 'ITF' } : { circuit: 'WTA', tier: TIER[c] || null, nom: l };
    // Niveau inconnu : un Challenger se reconnaît à son nom (« Copenhagen (Denmark) », « Nonthaburi 4 »).
    return /^CH/.test(c) || (!c && /challenger|\)\s*(-|$)|\s\d$/i.test(nom)) ? { circuit: 'CH', tier: 'C', nom: l || 'Challenger' } : { circuit: 'ATP', tier: TIER[c] || null, nom: l };
  }

  /* ── Une ligne de résultat → une carte ────────────────────────────────── */
  // Le tour, dans les résultats des femmes, est un rang : « R128 » est le 1er tour, même d'un tableau de 32.
  // « Q3 » y est le dernier tour des qualifications, qu'il y en ait deux ou trois.
  var TOUR_F = { R128: '1er tour', R64: '2e tour', R32: '3e tour', R16: '4e tour', Q3: 'Qualif.' };
  /** Nom court et stable d'un match : le même sur tous les appareils. */
  function court(s) { for (var h = 2166136261, i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }
  /** Le vainqueur d'abord, comme on lit un résultat. Les relevés de MatchUp (vitesse, altitude…) s'y ajoutent pour Premium (js/passes.js). */
  function carte(q, p, r, jour, cle) {
    var SE = BK.Settle, g = gagne(r), sc = SE.parseScore(r[4]), n = niveau(q, r[2]), id = 'p' + jour.replace(/-/g, '') + '-' + court(cle);
    var tour = (q === 'wta' && TOUR_F[r[5]]) || BK.MU.roundLabel(r[5]), groupe = BK.MU.roundGroup(tour);
    // Un abandon porte le même score chez les deux joueurs : déjà celui du vainqueur (« ret. »), ou on ne sait pas duquel (« RET »).
    if (!g && sc.complete) sc = SE.swap(sc);
    return {
      key: q + ':' + id, id: id, src: q, full: true, passe: true, circuit: n.circuit, tier: n.tier, tierLabel: n.nom,
      tournament: BK.MU.tournoi(r[2]), country: null, surface: LETTRE[r[3]] || null, indoor: null, round: tour, roundGroup: groupe, qualif: groupe === 'Qualifications',
      commence: null, start: null, day: jour, time: '', pa: g ? p : r[1], pb: g ? r[1] : p, alt: null, speed: null,
      paire: cle, res: { winner: 'A', sc: sc, score: SE.scoreText(sc), sur: !sc.complete || sc.setsA > sc.setsB }
    };
  }
  function chaque(fn) { Object.keys(J).sort().forEach(function (j) { J[j].l.forEach(function (x) { fn(x[0], x[1], x[2], j); }); }); }
  /** Tous les matchs lus, chacun une fois : ses deux joueurs ont souvent chacun leur ligne. Si elles se contredisent, son résultat n'est pas sûr. */
  function cartes() {
    if (memoC && memoC.gen === gen) return memoC.l;
    var vus = Object.create(null), out = [];
    chaque(function (q, p, r, j) {
      var k = paire(p, r[1]), l = vus[q + k] || (vus[q + k] = []), d = carte(q, p, r, j, k), c = l.filter(function (x) { return Math.abs(U.dayDiff(x.day, j)) <= 1; })[0];
      if (!c) { l.push(d); out.push(d); } else if (U.normName(c.pa) !== U.normName(d.pa) || c.res.score !== d.res.score) c.res.sur = false;
    });
    memoC = { gen: gen, l: out };
    return out;
  }

  /* ── Pour le règlement (js/settle.js) ─────────────────────────────────── */
  /** Deux joueurs écrits autrement que dans les résultats (« Dan Evans ») : {q, a, b} tels qu'ils y sont, s'il n'y a qu'un match possible
   *  entre eux ces jours-là ; null sinon. q : le circuit, s'il est connu. */
  function noms(q, pa, pb, de, a) {
    var vu = null, flou = false;
    cartes().forEach(function (c) {
      if ((q && c.src !== q) || c.day < de || c.day > a) return;
      var d = pareil(pa, c.pa) && pareil(pb, c.pb), i = pareil(pa, c.pb) && pareil(pb, c.pa);
      if (d === i) return;
      if (vu && vu.paire !== c.paire) flou = true;
      vu = { q: c.src, a: d ? c.pa : c.pb, b: d ? c.pb : c.pa, paire: c.paire };
    });
    return flou ? null : vu;
  }
  /** Les lignes lues, joueur par joueur : {atp: Map, wta: Map} (nom simplifié → lignes), avec de quoi reconnaître un nom et savoir ce qui a été lu. */
  function idx() {
    if (memoI && memoI.gen === gen) return memoI;
    var o = { gen: gen, atp: new Map(), wta: new Map(), noms: noms, lus: lus };
    chaque(function (q, p, r) {
      var k = U.normName(p), l = o[q].get(k);
      if (l) l.push(r); else o[q].set(k, [r]);
    });
    return (memoI = o);
  }

  BK.Finaux = {
    AGE: AGE, LETTRE: LETTRE, ouvert: ouvert, jours: jours, lire: lire, lus: lus, frais: tousFrais, idx: idx, cartes: cartes,
    categorie: categorie, niveau: niveau, joueur: joueur, memeJoueur: memeJoueur, pareil: pareil, gagne: gagne, paire: paire,
    /** Change à chaque lecture, réussie ou non : ce qui en dépend se redessine. */
    gen: function () { return gen; },
    enCours: function () { return lit > 0; },
    /** Le serveur donne-t-il aussi les aces, les doubles fautes et les breaks ? L'état du compte le dit (js/store.js). */
    detaille: function () { var a = BK.Store && BK.Store.access; return !!(a && a.serv); },
    /** Le serveur n'a pas répondu, et rien n'est en train d'être relu. */
    muet: function () { return rate > 0 && !lit; }
  };
})(window.BK = window.BK || {});
