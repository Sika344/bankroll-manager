/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — matchs déjà joués de MatchUp (BK.Passes)

   Un pari noté après coup se relie quand même à son match : les résultats des
   14 derniers jours (js/finaux.js), rangés comme des cartes du programme.
   Tournoi, surface, tour, niveau et vitesse du court sont là tout de suite.
   Styles, service, face-à-face et Elo se lisent à part, pour le match choisi
   seulement (/api/h2h-paire).

   Réservé à MatchUp Premium, comme le programme ; rien n'est lu tant qu'on
   n'en a pas besoin. (Le score, lui, règle les paris de tous les comptes.)

   La photo gardée avec le pari décrit le match AVANT qu'il se joue :
   - face-à-face : sans ce match, ni ceux d'après ;
   - Elo : celui d'aujourd'hui, dont on retire les matchs joués depuis. Exact à
     quelques points près (mesuré le 23/12/2026 : l'écart entre deux joueurs
     est faux de 1 à 3 points le plus souvent, de 16 au plus 19 fois sur 20) ;
   - forme du jour, value, cotes du marché : perdues une fois le match joué.
     Elles restent vides, et l'analyse les dit « non relevées » (mu.passe).
   Match encore au programme : sa vraie carte est reprise, avec tout le reste.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, M = BK.Markets, SE = BK.Settle, F = BK.Finaux, gagne = F.gagne, paire = F.paire;
  var JOURS = 14, REPOS = 30e3;

  function num(v) { return U.num(v); }
  function own(o, k) { return o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined; }
  /** Premium, et pas en pause : la même règle que le programme. */
  function ouvert() { return !!(BK.Caps && BK.Caps.mu) && !(BK.Store.pause && BK.Store.pause()); }

  /* ── Lecture ──────────────────────────────────────────────────────────── */
  var en = null, rate = 0, vit = 0;
  /** Les résultats des derniers jours et la vitesse des courts ; une lecture à la fois. Ne lève jamais : un raté se voit à muet(). */
  function load(force) {
    if (!ouvert()) return Promise.resolve();
    if (en) return en;
    // Un jour de plus que ceux montrés : un match se règle quand la veille aussi a été lue (js/settle.js).
    var j = F.jours(U.addDays(U.today(), -JOURS - 1), U.today());
    if (!force && vit && !rate && F.frais(j)) return Promise.resolve();
    if (!force && rate > Date.now() - REPOS) return Promise.resolve();
    en = Promise.all([F.lire(j, force), BK.MU.vitesses()]).then(function () { rate = 0; }, function () { rate = Date.now(); }).then(function () { en = null; vit++; });
    return en;
  }
  function gen() { return F.gen() + vit; }

  var RANG = { G: 0, M: 1, '1000': 1, '500': 2, '250': 3, WTA: 3, '125': 5, C: 5, ITF: 6 }, TOURS = ['Finale', 'Demies', 'Quarts', 'Premiers tours', 'Poules', 'Tour inconnu', 'Qualifications'];
  function ordre(a, b) {
    return b.day.localeCompare(a.day) || (a.tier in RANG ? RANG[a.tier] : 2) - (b.tier in RANG ? RANG[b.tier] : 2) || a.src.localeCompare(b.src) ||
      a.tournament.localeCompare(b.tournament) || TOURS.indexOf(a.roundGroup) - TOURS.indexOf(b.roundGroup);
  }
  function inverse(r) {
    var sc = r.sc.complete || /\bret\./.test(r.sc.raw) ? SE.swap(r.sc) : r.sc;
    return { winner: r.winner === 'A' ? 'B' : 'A', sc: sc, score: SE.scoreText(sc), sur: r.sur };
  }
  var memo = { cle: '', l: [] }, court = { de: null, deb: '', l: [] };
  /** Les matchs joués déjà lus, du plus récent au plus ancien. Encore au programme : la vraie carte (cotes, value, relevés d'avant-match). */
  function toutes() {
    if (!(BK.Caps && BK.Caps.mu)) return [];
    var P = BK.MU.state, cle = [gen(), P.at, P.cards.length].join('|'), lieux = Object.create(null);
    if (memo.cle === cle) return memo.l;
    var prog = P.cards.filter(function (m) { return m.full; }).map(function (m) { return { c: m, k: paire(m.pa, m.pb) }; });
    /** Altitude, salle, pays : ceux du lieu. Lus sur un autre match du même tournoi, au programme ou déjà noté. */
    function lieu(c) {
      var k = c.src + '|' + c.tournament, l = lieux[k];
      if (l) return l;
      l = lieux[k] = { alt: null, indoor: null, country: null };
      function reprendre(m) {
        if (!m || m.src !== c.src || m.full === false || !BK.MU.memeTournoi(m.tournament, c.tournament)) return;
        ['alt', 'indoor', 'country'].forEach(function (x) { if (l[x] == null && m[x] != null) l[x] = m[x]; });
      }
      prog.forEach(function (x) { reprendre(x.c); });
      BK.Store.state.bets.forEach(function (b) { (b.selections || []).forEach(function (s) { reprendre(s.mu); }); });
      return l;
    }
    memo = { cle: cle, l: F.cartes().map(function (c) {
      var v = prog.filter(function (x) { return x.k === c.paire && x.c.src === c.src && Math.abs(U.dayDiff(x.c.day, c.day)) <= 1; })[0];
      if (v) return Object.assign({}, v.c, { res: U.normName(v.c.pa) === U.normName(c.pa) ? c.res : inverse(c.res) });
      return Object.assign({}, c, lieu(c), { speed: BK.MU.vitesse(c.tournament, c.src) });
    }).sort(ordre) };
    return memo.l;
  }
  /** Ceux que l'on montre : les 14 derniers jours. */
  function liste() {
    var l = ouvert() ? toutes() : [], deb = U.addDays(U.today(), -JOURS);
    if (court.de !== l || court.deb !== deb) court = { de: l, deb: deb, l: l.filter(function (c) { return c.day >= deb; }) };
    return court.l;
  }
  function parCle(cle) { return toutes().filter(function (c) { return c.key === cle; })[0] || null; }
  /** Le match de ces deux joueurs, d'après un texte (« Sinner - Ruud ») : ce jour-là, à un jour près ; sans jour, le plus récent. */
  function chercher(event, pick, jour) {
    var l = liste(), hit = null;
    (jour ? [0, 1] : [null]).some(function (n) {
      hit = BK.MU.matchText(event, pick, l.filter(function (c) { return n == null || Math.abs(U.dayDiff(c.day, jour)) === n; }).map(function (c) { return Object.assign({}, c, { start: null }); }));
      return !!hit;
    });
    if (hit) hit.card = parCle(hit.card.key);
    return hit;
  }

  /* ── Relevés d'avant-match des deux joueurs ───────────────────────────── */
  var ELO = { Hard: 'eloH', Clay: 'eloC', Grass: 'eloG' };
  // Ce qu'un match pèse dans l'Elo de MatchUp : les mêmes barèmes que ses calculs. null : il n'y compte pas.
  var K_H = { G: 40, M: 36, F: 40, '500': 32, '250': 28, C: 10 }, K_F = { GC: 40, 'WTA 1000': 36, 'WTA 500': 32 };
  function poids(d, q, nom) {
    if (q === 'atp') return /Davis Cup|Olympics|Laver Cup/.test(nom) ? null : K_H[(own(d.TN, nom) || {}).level] || 10;
    var c = F.categorie(q, nom);
    return /^(BJK Cup|United Cup|JO)$/.test(c) ? null : K_F[c] || 28;
  }
  /** Les derniers matchs d'un joueur, du plus récent au plus ancien, et le rang de celui-ci. */
  function derniers(d, x, adv, jour) {
    var l = (own(d.RH, x) || []).slice().sort(function (a, b) { return String(b[0]).localeCompare(String(a[0])); }), i = -1;
    l.some(function (r, n) { if (SE.ymd(r[0]) === jour && U.normName(r[1]) === U.normName(adv)) i = n; return i !== -1; });
    return { l: l, i: i };
  }
  /** Elo de x sur cette surface juste après ce match : celui d'aujourd'hui, ses matchs suivants défaits un à un. */
  function apres(d, q, x, adv, jour, surf) {
    var f = own(d.P, x) || {}, e = num(f[ELO[surf]]), g = num(f.elo), h = derniers(d, x, adv, jour);
    if (h.i === -1 || e == null || g == null) return null;
    for (var n = 0; n < h.i; n++) {
      var r = h.l[n], k = F.LETTRE[r[3]] === surf ? poids(d, q, r[2]) : null;
      if (k == null) continue;
      var o = num(own(d.ELO, r[1]));
      if (o == null) o = num((own(d.P, r[1]) || {}).elo);
      if (o == null) return null;
      var p = 1 / (1 + Math.pow(10, (o - g) / 400));
      e -= gagne(r) ? k * (1 - p) : -k * p;
    }
    return e;
  }
  /** Ce match-là défait à son tour : [vainqueur, vaincu] avant de jouer. */
  function defaire(w, l, k) {
    var D = w - l, lo = D - 2 * k, hi = D, m, g;
    for (var i = 0; i < 40; i++) {
      m = (lo + hi) / 2;
      if (m + 2 * k * (1 - 1 / (1 + Math.pow(10, -m / 400))) > D) hi = m; else lo = m;
    }
    g = (D - lo) / 2;
    return [w - g, l + g];
  }
  /** Au-delà, trop de matchs à défaire : l'écart ne serait plus juste, l'Elo reste vide. */
  var ELO_JOURS = 21;
  function eloAvant(d, q, mu) {
    var a = derniers(d, mu.pa, mu.pb, mu.day), r = a.l[a.i], x, y, k, v;
    // Femmes : le poids d'un match dépend du niveau du tournoi, lu avec les résultats de ce jour-là.
    if (!r || !ELO[mu.surface] || U.dayDiff(mu.day, U.today()) > ELO_JOURS || (q === 'wta' && !F.lus(F.jours(mu.day, U.today())))) return null;
    x = apres(d, q, mu.pa, mu.pb, mu.day, mu.surface); y = apres(d, q, mu.pb, mu.pa, mu.day, mu.surface);
    if (x == null || y == null) return null;
    k = poids(d, q, r[2]);
    v = k == null ? [x, y] : gagne(r) ? defaire(x, y, k) : defaire(y, x, k).reverse();
    return v.map(Math.round);
  }
  /** Victoires de chacun dans leurs face-à-face AVANT ce match. */
  function duels(d, q, mu) {
    var j = mu.day, n = [0, 0];
    if (q === 'wta') {
      (d.L || []).forEach(function (e) { if (SE.ymd(e[0]) < j) n[e[4] ? 0 : 1]++; });
      return d.L ? n : null;
    }
    var t = own(d.H2H, mu.pa + '|' + mu.pb), u = own(d.H2H, mu.pb + '|' + mu.pa), h = derniers(d, mu.pa, mu.pb, j);
    if (!(t || u) || h.i === -1) return null;
    n = t ? [num(t[0]), num(t[1])] : [num(u[1]), num(u[0])];
    // Le total compte déjà ce match, et ceux d'après.
    h.l.slice(0, h.i + 1).forEach(function (r) { if (U.normName(r[1]) === U.normName(mu.pb)) n[gagne(r) ? 0 : 1]--; });
    return n[0] >= 0 && n[1] >= 0 ? n : null;
  }
  function salle(d, q, mu) {
    var v = null, r;
    if (q === 'wta') (d.L || []).forEach(function (e) { if (SE.ymd(e[0]) === mu.day && e[7] != null) v = !!e[7]; });
    else if ((r = derniers(d, mu.pa, mu.pb, mu.day), r = r.l[r.i])) v = { I: true, O: false }[(own(d.TN, r[2]) || {}).indoor];
    return v == null ? null : v;
  }
  /** Ce que la réponse dit de ce match, vu avant qu'il se joue. Un relevé introuvable reste vide. */
  function calculer(d, mu) {
    var q = mu.src === 'wta' ? 'wta' : 'atp', a = own(d.P, mu.pa) || {}, b = own(d.P, mu.pb) || {}, o = { lu: true };
    function deux(k, x, y) { if (x != null || y != null) o[k] = [x == null ? null : x, y == null ? null : y]; }
    deux('arch', a.arch || null, b.arch || null);
    if (q === 'atp') deux('srv', num((a.idx || {}).srv), num((b.idx || {}).srv));
    var e = eloAvant(d, q, mu), h = duels(d, q, mu), s = salle(d, q, mu);
    if (e) o.elo = e;
    if (h) o.h2h = h;
    if (s != null) o.indoor = s;
    return o;
  }

  var lus = Object.create(null), cours = Object.create(null), rates = Object.create(null);
  function cle(mu) { return mu.src + ':' + mu.id; }
  /** Match déjà joué dont les joueurs n'ont pas encore été lus. */
  function attendus(mu) { return !!(mu && mu.passe && !mu.lu); }
  /** Lit les deux joueurs d'un match, une fois par affiche. Rend les relevés à poser sur la photo. */
  function relever(mu) {
    var k = cle(mu), q = mu.src === 'wta' ? 'wta' : 'atp';
    if (lus[k]) return Promise.resolve(lus[k]);
    if (!ouvert() || rates[k] > Date.now() - REPOS) return Promise.reject(new Error('MatchUp n\'a pas répondu'));
    if (!cours[k]) cours[k] = Promise.all([BK.MU.getUrl(function () {
      return BK.CONF.PAIRE + '?a=' + encodeURIComponent(mu.pa) + '&b=' + encodeURIComponent(mu.pb) + (q === 'wta' ? '&circuit=wta' : '');
    }, { auth: true }), q === 'wta' && U.dayDiff(mu.day, U.today()) <= ELO_JOURS ? F.lire(F.jours(mu.day, U.today())) : null]).then(function (r) { return calculer(r[0] || {}, mu); }, function (e) {
      // Un des deux n'a pas de fiche MatchUp : il n'y a rien d'autre à attendre.
      if (e.status === 404 || e.status === 400) return { lu: true };
      throw e;
    }).then(function (o) { delete cours[k]; return (lus[k] = o); }, function (e) { delete cours[k]; rates[k] = Date.now(); throw e; });
    return cours[k];
  }
  /** La photo complétée si ses joueurs ont été lus, sinon la même. Rien de déjà relevé n'est remplacé. */
  function complete(mu) {
    var o = attendus(mu) && lus[cle(mu)];
    if (!o) return mu;
    var n = Object.assign({}, mu);
    Object.keys(o).forEach(function (k) { if (n[k] == null) n[k] = o[k]; });
    return n;
  }
  var PAR_PASSAGE = 4;
  function aLire(bets) {
    var vus = {}, l = [];
    (bets || []).forEach(function (b) { (b.selections || []).forEach(function (s) {
      var mu = s.mu;
      if (attendus(mu) && mu.day && !vus[cle(mu)]) { vus[cle(mu)] = 1; l.push(mu); }
    }); });
    return l;
  }
  /** Paris enregistrés avant que les joueurs soient lus (réseau coupé, geste rapide) : quelques-uns à chaque passage. */
  function lireManquants(bets) { return Promise.allSettled(aLire(bets).slice(0, PAR_PASSAGE).map(relever)); }
  /** À faire ensuite, sur les paris tels qu'ils sont alors : [{id, patch}]. */
  function completer(bets) {
    var out = [];
    (bets || []).forEach(function (b) {
      var vu = false, sels = (b.selections || []).map(function (s) {
        var mu = complete(s.mu);
        if (mu === s.mu) return s;
        vu = true;
        return Object.assign({}, s, { mu: mu });
      });
      if (vu) out.push({ id: b.id, patch: { selections: sels } });
    });
    return out;
  }

  /* ── Le résultat, à la saisie ─────────────────────────────────────────── */
  var DIT = { won: 'gagné', lost: 'perdu', void: 'remboursé', halfwon: 'à moitié gagné', halflost: 'à moitié perdu' };
  /** Résultat connu d'un match relié (joué, au programme ou non), vu de pa ; null sinon. */
  function resultat(mu) {
    return mu && ouvert() ? SE.resultat({ mu: mu }, F.idx(), Date.now()) : null;
  }
  /** Ce que donne ce pari : {etat, dit, score} ; etat null = à trancher (pourquoi) ; null si le match n'a pas de résultat connu.
   *  Match arrêté avant la fin : la règle du bookmaker décide (pari : {bookmaker, isLive} ; js/abandon.js), ab dit laquelle. */
  function verdict(mu, mk, pari) {
    var r = resultat(mu), libre = mk && mk.type === 'other' ? 'libre' : 'marche', e, ab;
    if (!r) return null;
    ab = r.coherent ? BK.Abandon.juger(mk, r, BK.Abandon.contexte({ mu: mu }, pari)) : null;
    if (!r.coherent || (!r.sc.complete && !ab)) return { etat: null, pourquoi: 'data', score: '' };
    if (ab) return ab.res ? { etat: ab.res, dit: DIT[ab.res], score: r.score, ab: ab.code } : { etat: null, pourquoi: ab.manque === 'libre' ? libre : ab.manque === 'serv' ? 'serv' : 'ret', manque: ab.manque, score: r.score };
    e = M.valid(mk) ? SE.evaluate(mk, r.sc) : null;
    if (e) return { etat: e, dit: DIT[e], score: r.score };
    return { etat: null, pourquoi: BK.Precis.service(mk) && M.valid(mk) ? (r.sc.serv ? 'autant' : 'serv') : libre, score: r.score };
  }
  /** Ces lignes sont-elles toutes sur des matchs finis ? (le pari est noté après coup) */
  function finis(sels) { return !!(sels && sels.length) && sels.every(function (s) { return !!(s.mu && resultat(s.mu)); }); }
  /** Jour du premier match fini de ce ticket : un pari n'a pas pu être pris après. null : aucun. */
  function jourMax(sels) {
    var l = (sels || []).filter(function (s) { return s.mu && resultat(s.mu); }).map(function (s) { return s.mu.day; }).sort();
    return l[0] || null;
  }
  var AVOIR = { ret: 'match arrêté avant la fin', data: 'résultat pas sûr chez MatchUp', market: 'marché libre', serv: 'nombre pas relevé sur ce match', autant: 'autant des deux côtés' };
  /** « gagné, +18,50 € » */
  function bilan(bet) { return DIT[bet.status] + ', ' + U.signMoney(BK.Stats.betProfit(bet), BK.Store.state.settings.currency); }
  /** Enregistre un nouveau pari. Sur un match déjà joué : daté du jour du match au plus tard, et réglé tout de suite par son
   *  score, sauf résultat choisi à la main. Rend {bet, dit, ton} ; dit : ce qu'il faut en dire ('' : rien de plus que d'habitude). */
  function ajouter(raw) {
    var j = jourMax(raw.selections), choisi = raw.status && raw.status !== 'pending', p = null;
    raw.selections.forEach(function (s) { if (s.mu) s.mu = complete(s.mu); });
    if (j) {
      if (!raw.betDate || raw.betDate > j) raw.betDate = j;
      if (!choisi) p = SE.settleBet(Object.assign({}, raw, { status: 'pending', manualLock: false }), F.idx(), Date.now());
      if (p) Object.assign(raw, p);
    }
    var bet = BK.Store.addBet(raw), s = bet.selections[0];
    // Ses joueurs n'étaient pas encore lus : ils s'ajoutent au pari dès que possible.
    if (aLire([bet]).length) lireManquants([bet]).then(function () { BK.Store.applyPatches(completer(BK.Store.state.bets), true); });
    if (!j || choisi) return { bet: bet, dit: '', ton: 'ok' };
    if (bet.status !== 'pending') {
      return { bet: bet, ton: 'ok', dit: ' : ' + (bet.selections.length === 1 && s.settle ? bilan(bet).replace(',', ' (' + (s.settle.serv ? s.settle.serv.join('-') : s.settle.score) + '),') : bilan(bet)) };
    }
    var v = bet.selections.filter(function (x) { return x.review; })[0];
    v = v && v.review;
    return v ? { bet: bet, ton: 'warn', dit: '. À régler à la main : ' + (AVOIR[v.reason] || 'à vérifier') + (v.reason === 'ret' || v.reason === 'market' ? ' (' + v.score + ')' : '') } : { bet: bet, dit: '', ton: 'ok' };
  }

  BK.Passes = {
    JOURS: JOURS, ouvert: ouvert, load: load, toutes: toutes, liste: liste, parCle: parCle, chercher: chercher,
    /** Change à chaque lecture : ce qui en dépend se redessine. */
    gen: gen, enCours: function () { return !!en; },
    /** Les résultats n'ont pas répondu, et ne sont pas en train d'être relus. */
    muet: function () { return rate > 0 && !en; },
    attendus: attendus, relever: relever, complete: complete, aLire: aLire, lireManquants: lireManquants, completer: completer,
    resultat: resultat, verdict: verdict, finis: finis, jourMax: jourMax, ajouter: ajouter, bilan: bilan, _calculer: calculer
  };
})(window.BK = window.BK || {});
