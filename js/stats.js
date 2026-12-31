/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — calculs (BK.Stats)
   Profit, bankroll, courbe, drawdown, séries, découpages classiques ET
   découpages « Lecture MatchUp » (value, style, surface, circuit, prix…).

   Garde-fou d'échantillon, même règle que le reste du produit : sous 5 paris
   on ne donne JAMAIS de pourcentage (juste « 2/3 »), et sous 20 le chiffre est
   marqué fragile. Un yield de +80 % sur 4 paris n'apprend rien à personne.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U;

  var MIN_PCT = 5, FRAGILE = 20;
  var SETTLED = ['won', 'lost', 'halfwon', 'halflost', 'void', 'cashout'];
  var DECIDED = ['won', 'lost', 'halfwon', 'halflost'];

  function isSettled(b) { return SETTLED.indexOf(b.status) !== -1; }
  function oddsOf(b) { return U.num(b.settledOdds) || U.num(b.totalOdds) || 0; }

  /** Profit net. Freebet : la mise n'est pas débitée (perdu = 0, gagné = mise × (cote − 1)).
   *  Un remboursement offert par le site (cashback) s'ajoute une fois le pari réglé. */
  function betProfit(b) { return isSettled(b) ? profitNu(b) + (U.num(b.cashback) || 0) : 0; }
  /** Le même sans le cashback ; statut : le résultat à supposer (défaut : le sien). */
  function profitNu(b, statut) {
    var s = U.num(b.stake) || 0, o = statut ? U.num(b.totalOdds) || 0 : oddsOf(b);
    switch (statut || b.status) {
      case 'won': return s * (o - 1);
      case 'lost': return b.isFreebet ? 0 : -s;
      case 'halfwon': return s * (o - 1) / 2;
      case 'halflost': return b.isFreebet ? 0 : -s / 2;
      case 'void': return 0;
      case 'cashout': return (U.num(b.cashoutAmount) || 0) - (b.isFreebet ? 0 : s);
      default: return 0;
    }
  }
  function realStake(b) { return b.isFreebet ? 0 : (U.num(b.stake) || 0); }

  /* ── Unités ───────────────────────────────────────────────────────────
     Une somme fixe ; un pourcentage de la bankroll de départ, fixe aussi
     (chaque bankroll a la sienne) ; ou un pourcentage de la bankroll du moment :
     l'unité d'un pari est alors celle du jour où il a été pris (bankrollBefore). */
  function enPct(s, mode) { return !!s && s.unitMode === (mode || 'pct') && U.num(s.unitPct) > 0; }
  /** Départ de la bankroll où ce pari est rangé (vue d'ensemble : plusieurs départs). */
  function departDe(b, s) {
    var x = (s.bankrolls || []).filter(function (k) { return k.id === b.bk; })[0];
    return U.num(x ? x.initial : s.departPrincipale != null ? s.departPrincipale : s.initialBankroll) || 0;
  }
  /** Ce que vaut une unité aujourd'hui (€), ou 0 : pas réglée. */
  function unite(state) {
    var s = state.settings || {};
    if (enPct(s, 'depart')) return +(initial(state) * U.num(s.unitPct) / 100).toFixed(2);
    if (enPct(s)) { var bk = currentBankroll(state); return bk > 0 ? +(bk * U.num(s.unitPct) / 100).toFixed(2) : 0; }
    return Math.max(0, U.num(s.unitValue) || 0);
  }
  /** Ce qu'elle valait pour ce pari. */
  function uniteDe(b, s, actuelle) {
    if (enPct(s, 'depart')) return +(departDe(b, s) * U.num(s.unitPct) / 100).toFixed(2);
    if (!enPct(s)) return Math.max(0, U.num(s && s.unitValue) || 0);
    var bk = U.num(b.bankrollBefore);
    return bk > 0 ? bk * U.num(s.unitPct) / 100 : actuelle || 0;
  }
  /** Profit d'une liste de paris réglés, en unités ; null : pas d'unité. */
  function profitUnites(state, bets) {
    var u = unite(state);
    if (!(u > 0)) return null;
    return (bets || state.bets).filter(isSettled).reduce(function (a, b) {
      var x = uniteDe(b, state.settings, u);
      return x > 0 ? a + betProfit(b) / x : a;
    }, 0);
  }
  function sortKey(b) { return String(b.settledAt || b.eventDate || b.betDate || b.createdAt || ''); }

  function initial(state) { return U.num(state.settings && state.settings.initialBankroll) || 0; }

  /** Effet d'un mouvement sur la bankroll : un dépôt d'argent EN PLUS la
   *  grossit, un retrait SORTI la diminue ; poser sur un site l'argent de la
   *  bankroll (placement), ou un freebet, ne la change pas (js/soldes.js). */
  function fluxOf(m) { return m.type === 'depot' ? U.num(m.montant) || 0 : m.type === 'retrait' ? -(U.num(m.montant) || 0) : 0; }
  function flux(state) { return (state.mvts || []).reduce(function (a, m) { return a + fluxOf(m); }, 0); }

  function currentBankroll(state) {
    return initial(state) + flux(state) + state.bets.filter(isSettled).reduce(function (a, b) { return a + betProfit(b); }, 0);
  }

  /** Points de la courbe : départ, puis chaque pari réglé et chaque dépôt ou
   *  retrait (p.flux, à sa date, avant les paris du jour). */
  function curve(state) {
    var bk = initial(state);
    var pts = [{ value: bk, date: null, bet: null }];
    var evts = state.bets.filter(isSettled).map(function (b) { return { k: sortKey(b), bet: b }; })
      .concat((state.mvts || []).filter(function (m) { return fluxOf(m); }).map(function (m) { return { k: m.date, mvt: m }; }));
    evts.sort(function (a, b) { return a.k.localeCompare(b.k) || (a.mvt ? -1 : 0) - (b.mvt ? -1 : 0); })
      .forEach(function (e) {
        if (e.mvt) {
          var f = fluxOf(e.mvt);
          bk += f;
          pts.push({ value: +bk.toFixed(2), date: e.k.slice(0, 10), bet: null, mvt: e.mvt, flux: f });
          return;
        }
        bk += betProfit(e.bet);
        pts.push({ value: +bk.toFixed(2), date: e.k.slice(0, 10), bet: e.bet });
      });
    return pts;
  }

  /** Plus forte baisse depuis un plus haut, dues aux paris seulement : un
   *  dépôt ou un retrait déplace le plus haut d'autant (un retrait n'est
   *  pas une perte, un dépôt n'efface pas une baisse). */
  function maxDrawdown(pts) {
    var peak = -Infinity, mdd = 0, pct = 0;
    pts.forEach(function (p) {
      if (p.flux) { peak += p.flux; return; }
      if (p.value > peak) peak = p.value;
      var dd = peak - p.value;
      if (dd > mdd) { mdd = dd; pct = peak > 0 ? dd / peak * 100 : 0; }
    });
    return { value: mdd, pct: pct };
  }

  /** Plus forte montée depuis un plus bas, due aux paris seulement (l'inverse de maxDrawdown). */
  function maxRise(pts) {
    var bas = Infinity, best = 0, pct = 0;
    pts.forEach(function (p) {
      if (p.flux) { bas += p.flux; return; }
      if (p.value < bas) bas = p.value;
      var h = p.value - bas;
      if (h > best) { best = h; pct = bas > 0 ? h / bas * 100 : 0; }
    });
    return { value: best, pct: pct };
  }

  /** La courbe depuis `jours` jours (null : tout) : son point de départ est la
   *  bankroll de la veille. {pts, gain : dû aux paris seulement, n : paris réglés}. */
  function courbeDepuis(pts, jours, auj) {
    var de = jours ? U.addDays(auj || U.today(), -(jours - 1)) : null, avant = null, out = [];
    pts.forEach(function (p) {
      if (de && (!p.date || p.date < de)) avant = p; else out.push(p);
    });
    if (de && avant) out.unshift({ value: avant.value, date: null, bet: null });
    var g = 0, n = 0;
    out.forEach(function (p) { if (p.bet) { g += betProfit(p.bet); n++; } });
    return { pts: out, gain: +g.toFixed(2), n: n, de: de };
  }

  function streaks(state) {
    var bestW = 0, bestL = 0, cur = 0, type = null;
    state.bets.filter(function (b) { return DECIDED.indexOf(b.status) !== -1; })
      .sort(function (a, b) { return sortKey(a).localeCompare(sortKey(b)); })
      .forEach(function (b) {
        var w = b.status === 'won' || b.status === 'halfwon';
        if ((w && type === 'W') || (!w && type === 'L')) cur++;
        else { cur = 1; type = w ? 'W' : 'L'; }
        if (type === 'W') bestW = Math.max(bestW, cur); else bestL = Math.max(bestL, cur);
      });
    return { bestWin: bestW, bestLoss: bestL, current: cur, type: type };
  }

  /* ── Lecture MatchUp : ce que la photo du match dit du pari ───────────── */
  function single(b) { return b.selections && b.selections.length === 1 ? b.selections[0] : null; }
  var SIDE_TYPES = ['winner', 'set1', 'win_a_set', 'games_hcp', 'sets_hcp', 'set_score', 'res_total'];
  function side(sel) {
    var mk = sel && sel.mk;
    if (!mk) return null;
    if (SIDE_TYPES.indexOf(mk.type) !== -1) return mk.side;
    // Un 2e set, son score, « sans perdre un set »… Le nombre de ses jeux ou de ses aces, lui, ne dit pas qu'il gagne.
    return BK.Precis.est(mk.type) && mk.type !== 'games_player' && !BK.Precis.service(mk) ? BK.Precis.joue(mk) : null;
  }

  /** true = dans le sens de la value MatchUp, false = contre, null = pas de signal / sans objet. */
  function follows(sel) {
    var s = side(sel), mu = sel && sel.mu;
    if (!s || !mu || !mu.signal || !mu.valueSide) return null;
    return mu.valueSide === s;
  }
  function sideVal(mu, s, arrKey) {
    if (!mu || !s || !mu[arrKey]) return null;
    var v = mu[arrKey][s === 'A' ? 0 : 1];
    return v == null ? null : v;
  }
  function autre(s) { return s === 'A' ? 'B' : s === 'B' ? 'A' : null; }
  /** Proba du marché (Pinnacle) du joueur choisi au moment de l'ajout. */
  function pMarket(sel) { return sideVal(sel.mu, side(sel), 'pMkt'); }

  /** Cote de clôture relevée d'une ligne : juste prix (sans marge) du
   *  marché joué, programme tous sports (js/prog.js) ou MatchUp (vainqueur). */
  function legClose(sel) {
    if (!sel || !sel.mk) return null;
    if (sel.ev && sel.ev.closing && BK.Prog) {
      // Pari pris après le coup d'envoi (live) : la clôture d'avant-match ne dit rien.
      var pris = Date.parse(sel.ev.at || '');
      if (isFinite(pris) && sel.ev.start && pris >= sel.ev.start) return null;
      var f = BK.Prog.fairFor(sel.ev.closing, sel.mk);
      return f ? f.odds : null;
    }
    if (sel.mu && sel.mu.closing && sel.mk.type === 'winner') {
      var s = side(sel);
      return sideVal(sel.mu.closing, s, 'mkt') || sideVal(sel.mu.closing, s, 'odds');
    }
    return null;
  }
  /** Cote de clôture du pari : celle que l'abonné a tapée, sinon celle
   *  relevée (combiné : produit des lignes, toutes connues), sinon null. */
  function closeOf(b) {
    var c = U.num(b && b.closingOdds);
    if (c > 1) return c;
    if (!b || b.isBoost || !b.selections || !b.selections.length) return null;
    var p = 1;
    for (var i = 0; i < b.selections.length; i++) {
      var x = legClose(b.selections[i]);
      if (!(x > 1)) return null;
      p *= x;
    }
    return +p.toFixed(3);
  }
  /** CLV : cote obtenue / cote de clôture − 1. Clôture relevée : la cote
   *  prise au départ (totale), une ligne remboursée ne change rien. */
  function clvOf(b) {
    var close = closeOf(b);
    if (!(close > 1)) return null;
    var tapee = U.num(b.closingOdds) > 1, sel = single(b);
    var t = tapee ? oddsOf(b) : (sel && U.num(sel.odds)) || U.num(b.totalOdds) || oddsOf(b);
    return t > 1 ? t / close - 1 : null;
  }

  var SURF = { Hard: 'Dur', Clay: 'Terre battue', Grass: 'Gazon', Carpet: 'Moquette' };
  var NON_VISIBLE = 'Analyse non visible';
  // Pari pris avant que ce relevé soit gardé avec lui : ce n'est pas « inconnu », on le dit à part.
  var NON_RELEVE = 'Non relevé', SANS_COTE = 'Marché sans côté (totaux…)';
  var MU_CACHE = ['muValue', 'muFav', 'muStyle', 'muPrice', 'muArch', 'muOpp', 'muDuel', 'muSpeed', 'muAlt', 'muElo', 'muForm', 'muServe', 'muH2H'];
  var ROUND_ORDER = ['Qualifications', 'Poules', 'Premiers tours', 'Quarts', 'Demies', 'Finale', 'Tour inconnu'];

  /** Relevé absent : pas encore gardé quand le pari a été pris, perdu parce que le match était déjà joué quand le
   *  pari a été noté (mu.passe, js/passes.js), ou match retrouvé plus tard (mu.tard, js/liens.js). « Sans value »
   *  ou « forme inconnue » serait faux. */
  function absent(mu, v, inconnu) { return v === undefined || mu.passe || mu.tard ? NON_RELEVE : inconnu; }
  /** Écart d'un relevé (Elo, forme…) entre ton joueur et l'autre, rangé : [mieux, égal, moins bien] selon le seuil. */
  function ecartMu(sel, k, seuil, noms, inconnu) {
    var mu = sel.mu, s = side(sel);
    if (!s) return SANS_COTE;
    var moi = sideVal(mu, s, k), lui = sideVal(mu, autre(s), k);
    if (moi == null || lui == null) return absent(mu, mu[k], inconnu);
    var d = moi - lui;
    return noms[d >= seuil - 1e-9 ? 0 : d <= -seuil + 1e-9 ? 2 : 1];
  }
  /** Style absent : « inconnu » si MatchUp n'en a pas pour ce joueur ; d'un match déjà joué, ses joueurs sont peut-être encore à lire. */
  function sansStyle(sel) { return !side(sel) ? SANS_COTE : sel.mu.passe && !sel.mu.lu ? NON_RELEVE : 'Style inconnu'; }
  function muKey(b, dim) {
    if (b.selections && b.selections.length > 1) return 'Combinés';
    var sel = single(b), mu = sel && sel.mu;
    if (!mu) return 'Hors programme MatchUp';
    // Photo prise sur une carte RÉDUITE (sans abonnement) : value, style et cote
    // du marché y sont INCONNUS. Les ranger dans « sans value » ou « style
    // neutre » serait faux : on le dit.
    if (mu.full === false && MU_CACHE.indexOf(dim) !== -1) return NON_VISIBLE;
    switch (dim) {
      case 'muValue': {
        var f = follows(sel);
        return f === true ? 'Dans le sens de la value' : f === false ? 'Contre la value' : absent(mu, null, 'Sans value MatchUp');
      }
      case 'muSurface': {
        var s = SURF[mu.surface] || 'Surface inconnue';
        return s === 'Dur' && mu.indoor === true ? 'Dur (salle)' : s;
      }
      case 'muCircuit': return { ATP: 'ATP', CH: 'Challenger', WTA: 'WTA', ITF: 'ITF' }[mu.circuit] || 'Circuit inconnu';
      // Relu dans le tour lui-même : avant le 23/12/2026, « First » (ITF) était inconnu, et la finale d'un tournoi
      // nommé « … - Qualification » était rangée dans les qualifications.
      case 'muRound': {
        var tour = BK.MU.roundGroup(mu.round, !mu.round && mu.qualif);
        return tour === 'Tour inconnu' && ROUND_ORDER.indexOf(mu.roundGroup) !== -1 ? mu.roundGroup : tour;
      }
      case 'muFav': {
        var p = pMarket(sel);
        if (p == null) return side(sel) ? absent(mu, null, 'Cote marché inconnue') : SANS_COTE;
        return p >= 0.5 ? 'Favori du marché' : 'Outsider du marché';
      }
      case 'muStyle': {
        var e = sideVal(mu, side(sel), 'styleEdge');
        if (e == null) return side(sel) ? absent(mu, null, 'Style non mesuré') : SANS_COTE;
        // archetypeEdge (matrice style × style × surface) : médiane |0,047|,
        // max 0,19 sur le programme du 24/10. Sous 2 points : neutre.
        return e > 0.02 ? 'Le style favorise ton joueur' : e < -0.02 ? 'Le style le défavorise' : 'Style neutre';
      }
      case 'muPrice': {
        var mk = sideVal(mu, side(sel), 'mkt'), taken = U.num(sel.odds);
        if (!(sel.mk && sel.mk.type === 'winner') || !mk || !taken) return absent(mu, null, 'Prix non comparable');
        var r = taken / mk - 1;
        return r > 0.02 ? 'Mieux payé que le marché' : r < -0.02 ? 'Moins bien payé que le marché' : 'Au prix du marché';
      }
      case 'muMarket': return sel.mk ? BK.Markets.label(sel.mk.type, 'Tennis') : 'Autre marché';
      case 'muArch': return sideVal(mu, side(sel), 'arch') || sansStyle(sel);
      case 'muOpp': return sideVal(mu, autre(side(sel)), 'arch') || sansStyle(sel);
      case 'muDuel': {
        var moi = sideVal(mu, side(sel), 'arch'), lui = sideVal(mu, autre(side(sel)), 'arch');
        return moi && lui ? moi + ' contre ' + lui : sansStyle(sel);
      }
      case 'muSpeed': return mu.speed == null ? (mu.speed === undefined ? NON_RELEVE : 'Vitesse inconnue') : 'Court ' + BK.MU.vitesseNom(mu.speed);
      case 'muAlt': {
        var h = mu.alt;
        if (h == null) return absent(mu, h, 'Altitude inconnue');
        return ORDRE.muAlt[h < 500 ? 0 : h < 1000 ? 1 : h < 2000 ? 2 : 3];
      }
      case 'muElo': {
        var gros = ecartMu(sel, 'elo', 150, [0, 1, 4], 'Elo inconnu');
        return typeof gros === 'string' ? gros : ORDRE.muElo[gros === 1 ? ecartMu(sel, 'elo', 50, [1, 2, 3]) : gros];
      }
      case 'muForm': return ecartMu(sel, 'form', 0.07, ORDRE.muForm, 'Forme inconnue');
      case 'muServe': return ecartMu(sel, 'srv', 10, ORDRE.muServe, 'Service inconnu');
      case 'muH2H': {
        var v = mu.h2h && mu.h2h[0] + mu.h2h[1];
        return mu.h2h && !v ? 'Première rencontre' : ecartMu(sel, 'h2h', 1, ORDRE.muH2H, 'Face-à-face inconnu');
      }
      default: return 'Autre';
    }
  }

  /* ── Découpages ───────────────────────────────────────────────────────── */
  var WEEKDAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  var ODDS_ORDER = ['< 1,50', '1,50 – 1,99', '2,00 – 2,99', '3,00 – 4,99', '≥ 5,00', 'Cote inconnue'];
  function oddsRange(o) {
    if (!o) return 'Cote inconnue';
    if (o < 1.5) return '< 1,50';
    if (o < 2) return '1,50 – 1,99';
    if (o < 3) return '2,00 – 2,99';
    if (o < 5) return '3,00 – 4,99';
    return '≥ 5,00';
  }

  /* Découpages où un pari peut compter dans plusieurs groupes (deux
     étiquettes, plusieurs raisons) : la somme des groupes dépasse alors le total. */
  var MULTI = {
    tag: function (b) { return b.tags && b.tags.length ? b.tags : [SANS_TAG]; },
    // « Autre », précisé : son mot fait son propre groupe (« Météo »).
    base: function (b) { var j = b.journal || {}; return (j.base || []).map(function (x) { return x === 'autre' && j.autre ? j.autre.charAt(0).toUpperCase() + j.autre.slice(1) : U.JOURNAL.base[x]; }); }
  };
  var SANS_TAG = 'Sans stratégie';
  /** Fiche tournoi d'un pari simple de tennis {surface, cat, circuit}, ou null (autre sport, combiné). */
  function tennis(b) {
    var s = single(b);
    return s && BK.Tournois && BK.Sports.ofSel(s, b) === 'Tennis' ? BK.Tournois.fiche(s) : null;
  }
  /* Ce qui ne s'applique pas à un pari ('' : il ne compte pas dans ce découpage). */
  function optionnel(b, dim) {
    var t, j = b.journal || {};
    switch (dim) {
      case 'surface': t = tennis(b); return t ? U.SURFACES[t.surface] || 'Surface inconnue' : '';
      case 'cat': t = tennis(b); return t ? BK.Tournois.CAT[t.cat] || 'Niveau inconnu' : '';
      case 'circuit': t = tennis(b); return t ? BK.Tournois.CIRCUIT[t.circuit] || 'Circuit inconnu' : '';
      case 'styleAdv': case 'styleJoue': case 'ditAdv': case 'ditJoue': return styleDe(b, dim);
      case 'pq': return U.JOURNAL.pq[j.pq] || '';
      case 'prep': return U.JOURNAL.prep[j.prep] || '';
      case 'recul': return U.JOURNAL.recul[j.recul] || '';
      case 'favori': {
        var sf = single(b), of = U.num(b.totalOdds);
        return sf && sf.mk && ['winner', 'res', 'dnb'].indexOf(sf.mk.type) !== -1 && campJoue(sf) && of > 1 ? ORDRE.favori[of < 2 ? 0 : 1] : '';
      }
      case 'edge': t = edgeDe(b); return t == null ? '' : t >= 0.05 ? 'Value nette (5 % et plus)' : t > 0 ? 'Petite value (0 à 5 %)' : 'Sans value';
      default: return null;
    }
  }
  /** Style de jeu (js/styles.js) de ton joueur (…Joue) ou de l'autre (…Adv) ; dit… : seulement ce que tu as noté, rien de MatchUp. */
  function styleDe(b, dim) {
    var s = single(b), c = side(s);
    if (!s || BK.Sports.ofSel(s, b) !== 'Tennis') return '';
    if (!c) return SANS_COTE;
    return BK.Styles.nom(BK.Styles.ligne(s, dim.indexOf('dit') === 0)[(c === 'A') === /Joue$/.test(dim) ? 0 : 1]) || 'Style inconnu';
  }
  /** Avantage annoncé : ta proba × la cote − 1 ; null sans proba notée. */
  function edgeDe(b) {
    var p = U.num(b.estimatedProb), o = U.num(b.totalOdds);
    if (!(p > 0) || !(o > 1)) return null;
    return (p > 1 ? p / 100 : p) * o - 1;
  }
  /** Les groupes d'un pari dans un découpage (souvent un seul, parfois aucun). */
  function cles(b, dim) {
    if (MULTI[dim]) return MULTI[dim](b);
    var k = key(b, dim);
    return k === '' ? [] : [k];
  }

  function key(b, dim) {
    if (dim.indexOf('mu') === 0) return muKey(b, dim);
    var libre = optionnel(b, dim);
    if (libre != null) return libre;
    var s0 = (b.selections || [])[0] || {};
    switch (dim) {
      case 'bookmaker': return b.bookmaker || 'Autre';
      case 'sport': return b.sport || 'Autre';
      case 'competition':
        if (b.competition) return b.competition;
        return b.selections && b.selections.length > 1 ? 'Combinés sur plusieurs compétitions' : 'Compétition non précisée';
      case 'tipster': return b.tipster || 'Perso';
      case 'betType': return { simple: 'Simple', combine: 'Combiné', systeme: 'Système' }[b.betType] || 'Simple';
      case 'oddsRange': return oddsRange(oddsOf(b));
      case 'live': return b.isLive ? 'Live' : 'Avant-match';
      case 'confidence': return b.confidence ? '★'.repeat(b.confidence) : 'Non notée';
      case 'month': return sortKey(b).slice(0, 7);
      case 'weekday': return WEEKDAYS[new Date(sortKey(b).slice(0, 10) + 'T12:00:00Z').getUTCDay()] || '—';
      case 'market':
        if (b.selections && b.selections.length > 1) return 'Combiné';
        // Libellé du sport (« Nombre de buts », « Total de points »…) ; marché libre : son texte.
        if (s0.mk && s0.mk.type !== 'other') return BK.Markets.label(s0.mk.type, s0.mu ? 'Tennis' : BK.Sports.ofSel(s0, b));
        return s0.market || 'Autre';
      case 'source': return { matchup: 'Programme MatchUp', prog: 'Programme tous sports', ocr: 'Capture d\'écran', papier: 'Ticket papier', manual: 'Saisie manuelle', import: 'Import' }[b.source] || 'Saisie manuelle';
      default: return 'Autre';
    }
  }

  function decorate(g) {
    g.winrate = g.decided ? g.won / g.decided * 100 : null;
    g.yield = g.staked > 0 ? g.profit / g.staked * 100 : null;
    g.brut = g.n < MIN_PCT;
    g.fragile = g.n < FRAGILE;
    return g;
  }

  function groupe(nom) { return { key: nom, n: 0, won: 0, decided: 0, staked: 0, profit: 0 }; }
  /** Ajoute un pari réglé à un groupe. */
  function compter(g, b) {
    g.n++;
    g.staked += realStake(b);
    g.profit += betProfit(b);
    if (DECIDED.indexOf(b.status) !== -1) {
      g.decided++;
      if (b.status === 'won' || b.status === 'halfwon') g.won++;
    }
    return g;
  }

  function rang(l, k) { var i = l.indexOf(k); return i === -1 ? 99 : i; }
  /* Découpages dont les groupes gardent un ordre naturel. */
  var ORDRE = {
    // Relevés MatchUp : du plus au moins favorable à ton joueur ; les conditions, du plus lent au plus rapide, du plus bas au plus haut.
    muSpeed: ['Court très lent', 'Court lent', 'Court moyen', 'Court rapide', 'Court très rapide'],
    muAlt: ['En plaine (moins de 500\u00a0m)', 'Altitude modérée (500 à 1\u00a0000\u00a0m)', 'Haute altitude (1\u00a0000 à 2\u00a0000\u00a0m)', 'Très haute altitude (2\u00a0000\u00a0m et plus)'],
    muElo: ['Elo très supérieur (+150 et plus)', 'Elo supérieur (+50 à +150)', 'Elo proches (moins de 50)', 'Elo inférieur (−50 à −150)', 'Elo très inférieur (−150 et plus)'],
    muForm: ['Ton joueur plus en forme', 'Formes proches', 'L\'adversaire plus en forme'],
    muServe: ['Ton joueur sert mieux', 'Services proches', 'L\'adversaire sert mieux'],
    muH2H: ['Ton joueur mène les face-à-face', 'Face-à-face à égalité', 'L\'adversaire mène les face-à-face', 'Première rencontre'],
    favori: ['Favoris (cote sous 2,00)', 'Outsiders (2,00 et plus)'],
    edge: ['Value nette (5 % et plus)', 'Petite value (0 à 5 %)', 'Sans value'],
    recul: Object.keys(U.JOURNAL.recul).map(function (k) { return U.JOURNAL.recul[k]; }),
    prep: Object.keys(U.JOURNAL.prep).map(function (k) { return U.JOURNAL.prep[k]; })
  };
  if (BK.Tournois) ORDRE.cat = Object.keys(BK.Tournois.CAT).map(function (k) { return BK.Tournois.CAT[k]; });

  function split(state, dim, filter) {
    var groups = {};
    state.bets.filter(isSettled).filter(filter || function () { return true; }).forEach(function (b) {
      cles(b, dim).forEach(function (nom) {
        // Étiquettes : « Outsiders » et « outsiders » sont la même.
        var k = dim === 'tag' ? BK.Store.cleTag(nom) : nom;
        compter(groups[k] || (groups[k] = groupe(nom)), b);
      });
    });
    var arr = Object.keys(groups).map(function (k) { return decorate(groups[k]); });
    if (dim === 'month') arr.sort(function (a, b) { return a.key.localeCompare(b.key); });
    else if (dim === 'weekday') arr.sort(function (a, b) { return WEEKDAYS.indexOf(a.key) - WEEKDAYS.indexOf(b.key); });
    else if (dim === 'oddsRange') arr.sort(function (a, b) { return ODDS_ORDER.indexOf(a.key) - ODDS_ORDER.indexOf(b.key); });
    else if (ORDRE[dim]) arr.sort(function (a, b) { return rang(ORDRE[dim], a.key) - rang(ORDRE[dim], b.key); });
    else if (dim === 'muRound') arr.sort(function (a, b) { return ROUND_ORDER.indexOf(a.key) - ROUND_ORDER.indexOf(b.key); });
    else arr.sort(function (a, b) { return b.n - a.n || b.profit - a.profit; });
    return arr;
  }

  /* ── Tes préférés, sport par sport ────────────────────────────────────── */
  // Marchés où l'on joue un camp (l'équipe, le joueur…). Le nul (« X ») n'en
  // est pas un, ni un total ou « les deux équipes marquent ».
  var CAMP_TYPES = ['winner', 'set1', 'win_a_set', 'games_hcp', 'sets_hcp', 'set_score', 'res', 'dnb', 'hcp', 'hcp3', 'team_total', 'res_total', 'res_btts', 'ht_res', 'first_team', 'fight_end'];
  /** Le camp joué sur une ligne (« PSG », « Sinner »), ou null. */
  function campJoue(sel) {
    var mk = sel && sel.mk, s = null;
    if (mk && CAMP_TYPES.indexOf(mk.type) !== -1) s = mk.side;
    else if (mk && mk.type === 'dc') s = mk.dc === '1X' ? 'A' : mk.dc === 'X2' ? 'B' : null;
    else if (mk && mk.type === 'ht_ft') s = String(mk.mf || '')[1];            // celui qui gagne à la fin
    else if (mk && BK.Precis.est(mk.type)) s = BK.Precis.joue(mk);
    if (s !== 'A' && s !== 'B') return null;
    // Sans adversaire (« Sinner ») : le seul nom écrit.
    var c = BK.Settle.campsOf(sel) || (sel.event && sel.sport && BK.Markets.seul(mk, sel.sport) ? [sel.event] : null);
    return c && c[s === 'A' ? 0 : 1] ? String(c[s === 'A' ? 0 : 1]).trim() : null;
  }
  /* Ce qu'un pari SIMPLE dit sur chaque axe : le camp joué, le joueur (buteur,
     points d'un basketteur…), la compétition, le type de pari, le bookmaker. Un
     combiné n'en dit rien : il mélange plusieurs matchs, son gain ne se partage
     pas entre eux. */
  var AXES = {
    who: function (b, s) { return campJoue(s); },
    player: function (b, s) { return BK.Markets.surJoueur(s.mk) ? s.mk.player : null; },
    comp: function (b, s) { return s.comp || (s.mu && s.mu.tournament) || b.competition; },
    market: function (b) { var m = key(b, 'market'); return m === 'Autre' || m === 'Autre marché' ? null : m; },
    book: function (b) { return b.bookmaker; }
  };
  /** Nom d'un pari sur un axe (« PSG », « Ligue 1 »…), ou '' : combiné, autre sport, rien à en dire. */
  function favNom(b, axe, sport) {
    var s = single(b);
    if (!s || !AXES[axe] || BK.Sports.ofSel(s, b) !== sport) return '';
    return String(AXES[axe](b, s) || '').trim();
  }
  /**
   * Les écritures d'un même nom réunies : « Sinner » et « J. Sinner » (js/markets.js
   * nomsJoueurs), « PSG » et « Paris SG » (js/prog.js nomsEquipes). personnes : des
   * joueurs, pas des équipes. Rend une fonction nom → {k: sa clé, nom}, ou null.
   */
  function reunir(noms, personnes) {
    function duo(n) { return /[\/&]/.test(n); }                                       // une paire de double n'est pas un joueur
    var m = personnes ? BK.Markets.nomsJoueurs(noms.filter(function (n) { return !duo(n); })) : BK.Prog ? BK.Prog.nomsEquipes(noms) : {};
    return function (nom) {
      var k = U.normName(nom);
      return !k ? null : (personnes ? !duo(nom) && m[BK.Markets.cleJoueur(nom)] : m[k]) || { k: k, nom: nom };
    };
  }
  /** Un axe d'un sport : fonction pari → {k: sa clé, nom}, ou null. Majuscules et accents ne comptent pas. */
  function favLire(state, sport, axe) {
    var unir = axe === 'player' || axe === 'who' ? reunir(state.bets.map(function (b) { return favNom(b, axe, sport); }), axe === 'player' || BK.Sports.individuel(sport)) : null;
    return function (b) {
      var nom = favNom(b, axe, sport), k = U.normName(nom);
      return !k ? null : unir ? unir(nom) : { k: k, nom: nom };
    };
  }
  /** Les paris simples rangés par nom joué (un camp ; un joueur aussi, si joueurs) : [{nom, sport, l: [paris]}]. */
  function parNom(bets, joueurs) {
    var g = {}, noms = {}, lus = [];
    bets.forEach(function (b) {
      var s = single(b), j = joueurs && s && s.mk && s.mk.player, n = s && (j || campJoue(s)), sp = n && BK.Sports.ofSel(s, b), cle = sp + (j ? '|joueur' : '');
      if (!n) return;
      (noms[cle] = noms[cle] || { sport: sp, j: !!j || BK.Sports.individuel(sp), l: [] }).l.push(n);
      lus.push({ b: b, n: n, cle: cle });
    });
    Object.keys(noms).forEach(function (c) { noms[c].f = reunir(noms[c].l, noms[c].j); });
    lus.forEach(function (x) {
      var y = noms[x.cle].f(x.n), k = y && x.cle + '|' + y.k;
      if (y) (g[k] = g[k] || { nom: y.nom, sport: noms[x.cle].sport, l: [] }).l.push(x.b);
    });
    return Object.keys(g).map(function (k) { return g[k]; });
  }
  /** Le tri de l'historique : ce pari est-il de ce nom (clé k) ? */
  function favFiltre(state, sport, axe, k) {
    var lire = favLire(state, sport, axe);
    return function (b) { var x = lire(b); return !!x && x.k === k; };
  }

  // À égalité de paris : celui où tu as misé le plus.
  var TRIS = {
    n: function (a, b) { return b.n - a.n || b.staked - a.staked || b.profit - a.profit || a.key.localeCompare(b.key); },
    best: function (a, b) { return b.profit - a.profit || b.n - a.n || a.key.localeCompare(b.key); },
    worst: function (a, b) { return a.profit - b.profit || b.n - a.n || a.key.localeCompare(b.key); }
  };
  /** Les noms d'un axe et leurs chiffres, sur les paris simples réglés d'un sport : {n: paris comptés, rows}. */
  function favNoms(state, sport, axe) {
    var m = {}, n = 0, lire = favLire(state, sport, axe);
    state.bets.filter(isSettled).forEach(function (b) {
      var x = lire(b);
      if (!x) return;
      n++;
      if (!m[x.k]) { m[x.k] = groupe(x.nom); m[x.k].k = x.k; }
      compter(m[x.k], b);
    });
    return { n: n, rows: Object.keys(m).map(function (k) { return decorate(m[k]); }) };
  }
  /** Classés : 'n' (les plus joués), 'best' (rapportent le plus), 'worst' (coûtent le plus). Un nom
   *  joué une seule fois passe après les autres : un pari seul ne dit pas ce qui rapporte. */
  function ranger(rows, tri) {
    var ordre = TRIS[tri] || TRIS.n;
    return rows.slice().sort(function (a, b) { return (a.n < 2) - (b.n < 2) || ordre(a, b); });
  }
  /** Tout un axe d'un sport (toutes tes équipes, tous tes tournois…), classé. */
  function favAxe(state, sport, axe, tri) {
    var x = favNoms(state, sport, axe);
    return { n: x.n, rows: ranger(x.rows, tri) };
  }
  /**
   * Tes préférés dans un sport. Pour chaque axe (camp joué, joueur, compétition,
   * marché, bookmaker) : le plus joué (top), celui qui rapporte le plus (best)
   * et celui qui coûte le plus (worst), à partir de 2 paris sur le même nom.
   */
  function favorites(state, sport) {
    function lire(axe) {
      var rows = favNoms(state, sport, axe).rows;
      function premier(tri) { var g = ranger(rows, tri)[0]; return g && g.n >= 2 ? g : null; }
      var best = premier('best'), worst = premier('worst');
      return { n: rows.length, top: premier('n'), best: best && best.profit >= 0.005 ? best : null, worst: worst && worst.profit <= -0.005 ? worst : null };
    }
    return {
      sport: sport,
      n: state.bets.filter(function (b) { var s = single(b); return s && isSettled(b) && BK.Sports.ofSel(s, b) === sport; }).length,
      who: lire('who'), player: lire('player'), comp: lire('comp'), market: lire('market'), book: lire('book')
    };
  }

  // Les buts, les corners, les jeux d'un camp : le sens et la ligne comptent autant que son nom.
  var SES = { team_total: 1, per_team: 1, stat_team: 1, games_player: 1 };
  /** Ce que tu as joué dans un type de pari : le camp, sinon l'option (« Plus de 2,5 buts », « Match nul »). */
  function favOption(b) {
    var s = single(b), camp = s && s.mk && !SES[s.mk.type] ? campJoue(s) : null;
    if (camp || !s) return camp || '';
    var c = BK.Settle.campsOf(s) || [s.event];
    return String((s.mk && s.mk.type !== 'other' && BK.Markets.describe(s.mk, c[0] || '?', c[1] || '?', BK.Sports.ofSel(s, b)).pick) || s.pick || '').trim();
  }
  // Découpages montrés dans le détail d'un nom, du plus parlant au moins parlant.
  var CROIX = { who: ['market', 'comp'], player: ['market', 'comp'], comp: ['market', 'who'], market: ['option', 'comp'], book: ['market', 'comp'] };
  /**
   * Le détail d'un nom (une équipe, un tournoi, un type de pari…) : son
   * groupe, cote et mise moyennes, ses paris du plus récent au plus ancien, et
   * ses deux découpages {axe, rows}. Tennis : la surface à la place du tournoi
   * dès qu'un pari relié à MatchUp la connaît. null si aucun pari réglé.
   */
  function favDetail(state, sport, axe, k) {
    var sien = favFiltre(state, sport, axe, k);
    var paris = state.bets.filter(function (b) { return isSettled(b) && sien(b); }).sort(recents);
    if (!paris.length) return null;
    var g = paris.reduce(compter, groupe(favLire(state, sport, axe)(paris[0]).nom)), joueur = favLire(state, sport, 'player');
    var cotes = paris.map(oddsOf).filter(function (o) { return o > 0; });
    function surface(b) { var mu = single(b).mu; return mu && SURF[mu.surface] ? muKey(b, 'muSurface') : ''; }
    // Totaux : la ligne quand il y en a peu (2,5 buts…), sinon seulement le sens (basket : 220,5, 223,5…).
    var lignes = {};
    function ligne(b) { var mk = single(b).mk; return mk && mk.ou && !mk.side && !mk.dc && mk.yes == null && !BK.Markets.surJoueur(mk) ? mk : null; }
    paris.forEach(function (b) { var mk = ligne(b); if (mk) lignes[mk.line] = true; });
    var sens = Object.keys(lignes).length > 4;
    /** Dans un type de pari sur un joueur (« Buteur »), ce que tu joues, c'est le joueur. */
    function option(b) {
      var mk = ligne(b), j = joueur(b);
      return j ? j.nom : sens && mk ? (mk.ou === 'under' ? 'Moins de…' : 'Plus de…') : favOption(b);
    }
    function couper(a) {
      var m = {}, lire = AXES[a] && favLire(state, sport, a);
      paris.forEach(function (b) {
        // Signes gardés (« −1,5 » n'est pas « +1,5 ») ; majuscules et accents, non.
        var nom = lire ? '' : a === 'option' ? option(b) : surface(b), x = lire ? lire(b) : nom && { k: nom.toLowerCase(), nom: nom };
        if (x) compter(m[x.k] || (m[x.k] = groupe(x.nom)), b);
      });
      return { axe: a, rows: Object.keys(m).map(function (c) { return decorate(m[c]); }).sort(TRIS.n) };
    }
    var coupes = CROIX[axe].map(couper), surf = coupes[1].axe === 'comp' ? couper('surface') : null;
    if (surf && surf.rows.length) coupes[1] = surf;
    decorate(g);
    g.k = k;
    g.cote = cotes.length ? cotes.reduce(function (a, b) { return a + b; }, 0) / cotes.length : null;
    g.mise = g.staked / g.n;
    g.paris = paris;
    g.coupes = coupes.filter(function (c) { return c.rows.length; });
    return g;
  }

  /* ── Calendrier des gains ─────────────────────────────────────────────── */
  /** Jour d'un pari pour le calendrier : celui du match (sinon du règlement). */
  function jourDe(b) { return String(b.eventDate || sortKey(b)).slice(0, 10); }
  /** L'ordre de l'historique : le match le plus récent d'abord, puis le dernier réglé. */
  function recents(a, b) {
    function j(x) { return String(x.eventDate || x.betDate || '').slice(0, 10); }
    return j(b).localeCompare(j(a)) || String(b.settledAt || '').localeCompare(String(a.settledAt || '')) || String(b.createdAt).localeCompare(String(a.createdAt));
  }
  /** Mois (« 2026-12 ») qui ont des paris réglés, du plus ancien au plus récent. */
  function calMonths(state) {
    var m = {};
    state.bets.filter(isSettled).forEach(function (b) { var d = jourDe(b); if (/^\d{4}-\d{2}/.test(d)) m[d.slice(0, 7)] = true; });
    return Object.keys(m).sort();
  }
  /** Un mois jour par jour : {jours: {aaaa-mm-jj: {n, profit, staked}}, profit, n, gagnants, perdants}. */
  function calendar(state, ym) {
    var out = { ym: ym, jours: {}, profit: 0, staked: 0, n: 0, gagnants: 0, perdants: 0 };
    state.bets.filter(isSettled).forEach(function (b) {
      var d = jourDe(b);
      if (d.slice(0, 7) !== ym) return;
      var x = out.jours[d] || (out.jours[d] = { day: d, n: 0, profit: 0, staked: 0 });
      x.n++; x.profit += betProfit(b); x.staked += realStake(b);
      out.n++; out.profit += betProfit(b); out.staked += realStake(b);
    });
    Object.keys(out.jours).forEach(function (d) {
      var p = +out.jours[d].profit.toFixed(2);
      if (p > 0) out.gagnants++; else if (p < 0) out.perdants++;
    });
    return out;
  }

  /* ── Filtrer ──────────────────────────────────────────────────────────── */
  /** Bornes d'une période : 'j7', 'j30', 'j90', 'j365', 'm:2026-12', 'an:2026', 'du:2026-10-01:2026-10-31' ; '' = tout. */
  function bornes(p, auj) {
    auj = auj || U.today();
    var m = String(p || '').match(/^j(\d+)$/);
    if (m) return { de: U.addDays(auj, -(+m[1] - 1)), a: null };
    m = String(p || '').match(/^m:(\d{4}-\d{2})$/);
    if (m) return { de: m[1] + '-01', a: m[1] + '-31' };
    m = String(p || '').match(/^an:(\d{4})$/);
    if (m) return { de: m[1] + '-01-01', a: m[1] + '-12-31' };
    m = String(p || '').match(/^du:(\d{4}-\d{2}-\d{2})?:(\d{4}-\d{2}-\d{2})?$/);
    if (m) return { de: m[1] || null, a: m[2] || null };
    return { de: null, a: null };
  }
  /** Sports qu'un pari contient (un combiné peut en mêler plusieurs). */
  function sportsDe(b) { return (b.selections || []).map(function (s) { return BK.Sports.ofSel(s, b); }).concat(b.sport || []); }
  /** Un pari est-il dans ce tri ? f : {periode, sport, tag, surface…} ('' ou absent : pas de tri). */
  function passe(b, f) {
    if (f.periode) {
      var x = bornes(f.periode), j = isSettled(b) ? jourDe(b) : String(b.eventDate || b.betDate || '').slice(0, 10);
      if ((x.de && j < x.de) || (x.a && j > x.a)) return false;
    }
    if (f.sport && sportsDe(b).indexOf(f.sport) === -1) return false;
    if (f.tag) {
      var k = BK.Store.cleTag(f.tag), sans = f.tag === SANS_TAG;
      if (sans ? (b.tags || []).length : !(b.tags || []).some(function (t) { return BK.Store.cleTag(t) === k; })) return false;
    }
    if (f.comp && compDe(b) !== f.comp) return false;
    return true;
  }
  /** Compétition d'un pari, telle qu'on la trie : celle du pari, sinon celle de son unique ligne. */
  function compDe(b) { var s = single(b); return b.competition || (s && (s.comp || (s.mu && s.mu.tournament))) || ''; }
  /** Le même état, avec seulement les paris du tri (rien à trier : l'état lui-même). */
  function filtrer(state, f) {
    if (!f || !Object.keys(f).some(function (k) { return f[k]; })) return state;
    return Object.assign({}, state, { bets: state.bets.filter(function (b) { return passe(b, f); }), mvts: [], filtre: true });
  }

  /* ── Cash-out et cashback : ce qu'ils ont changé ──────────────────────── */
  /** {n, encaisse : profit réel, connus, sans : profit si tu les avais laissés courir, ecart (connus seulement), attente : paris sans réponse}. */
  function cashouts(state) {
    var l = state.bets.filter(function (b) { return b.status === 'cashout'; }).sort(recents);
    var o = { n: l.length, encaisse: 0, connus: 0, encaisseConnus: 0, sans: 0, ecart: 0, attente: [], gagnants: 0 };
    l.forEach(function (b) {
      var p = betProfit(b);
      o.encaisse += p;
      if (!b.sansCashout) { o.attente.push(b); return; }
      var s = profitNu(b, b.sansCashout) + (U.num(b.cashback) || 0);
      o.connus++; o.encaisseConnus += p; o.sans += s;
      if (p > s) o.gagnants++;
    });
    o.ecart = o.encaisseConnus - o.sans;
    return o;
  }
  /** {n, total, profit : tout compris, sans : le profit sans ces remboursements}. */
  function cashbacks(state) {
    var l = state.bets.filter(function (b) { return isSettled(b) && U.num(b.cashback) > 0; });
    var t = l.reduce(function (a, b) { return a + U.num(b.cashback); }, 0);
    var p = state.bets.filter(isSettled).reduce(function (a, b) { return a + betProfit(b); }, 0);
    return { n: l.length, total: t, profit: p, sans: p - t };
  }

  /** Ta proba face à la réalité : par tranche annoncée, {k, n, annonce, reel} (en %), paris gagnés ou perdus seulement. */
  function calibration(state) {
    var T = [[0, 40, 'Moins de 40 %'], [40, 50, '40 à 50 %'], [50, 60, '50 à 60 %'], [60, 70, '60 à 70 %'], [70, 101, '70 % et plus']];
    var out = T.map(function (t) { return { k: t[2], n: 0, annonce: 0, gagnes: 0 }; }), n = 0, a = 0, g = 0;
    state.bets.forEach(function (b) {
      var p = U.num(b.estimatedProb);
      if (!(p > 0) || DECIDED.indexOf(b.status) === -1) return;
      if (p <= 1) p *= 100;
      var i = T.findIndex(function (t) { return p >= t[0] && p < t[1]; });
      if (i === -1) return;
      var w = b.status === 'won' || b.status === 'halfwon' ? 1 : 0;
      out[i].n++; out[i].annonce += p; out[i].gagnes += w; n++; a += p; g += w;
    });
    return {
      n: n, annonce: n ? a / n : null, reel: n ? g / n * 100 : null,
      rows: out.filter(function (x) { return x.n; }).map(function (x) { return { k: x.k, n: x.n, annonce: x.annonce / x.n, reel: x.gagnes / x.n * 100 }; })
    };
  }

  /* ── Vue d'ensemble ───────────────────────────────────────────────────── */
  function global(state) {
    var bets = state.bets, settled = bets.filter(isSettled);
    var pending = bets.filter(function (b) { return b.status === 'pending'; });
    var decided = settled.filter(function (b) { return DECIDED.indexOf(b.status) !== -1; });
    var wins = decided.filter(function (b) { return b.status === 'won' || b.status === 'halfwon'; });
    var staked = settled.reduce(function (a, b) { return a + realStake(b); }, 0);
    var profit = settled.reduce(function (a, b) { return a + betProfit(b); }, 0);
    var grossW = 0, grossL = 0;
    settled.forEach(function (b) { var p = betProfit(b); if (p > 0) grossW += p; else grossL += p; });
    var profits = settled.map(betProfit);
    var mean = profits.length ? profit / profits.length : 0;
    var variance = profits.length > 1 ? profits.reduce(function (a, p) { return a + (p - mean) * (p - mean); }, 0) / (profits.length - 1) : 0;
    var pts = curve(state), dd = maxDrawdown(pts);
    var withOdds = settled.filter(function (b) { return oddsOf(b) > 0; });
    var pctStakes = settled.filter(function (b) { return U.num(b.stakePercent) != null; });

    var best = null, worst = null;
    settled.forEach(function (b) {
      var p = betProfit(b);
      if (!best || p > betProfit(best)) best = b;
      if (!worst || p < betProfit(worst)) worst = b;
    });

    var clvs = settled.map(clvOf).filter(function (v) { return v != null; });
    var month = U.today().slice(0, 7);
    var monthBets = settled.filter(function (b) { return sortKey(b).slice(0, 7) === month; });
    var muBets = settled.filter(function (b) { var s = single(b); return s && s.mu; });

    var ini = initial(state), fl = flux(state);
    var depots = (state.mvts || []).filter(function (m) { return m.type === 'depot'; }).reduce(function (a, m) { return a + (U.num(m.montant) || 0); }, 0);
    return {
      bankroll: ini + fl + profit, initial: ini, profit: profit, staked: staked,
      flux: fl, depots: depots, retraits: depots - fl,
      // Croissance : profit sur l'argent mis (départ + dépôts d'argent en plus).
      growth: ini + depots > 0 ? profit / (ini + depots) * 100 : null,
      yield: staked > 0 ? profit / staked * 100 : null,
      nTotal: bets.length, nSettled: settled.length, nPending: pending.length,
      nWon: wins.length, nDecided: decided.length,
      winrate: decided.length ? wins.length / decided.length * 100 : null,
      avgStake: settled.length ? staked / settled.length : 0,
      avgStakePct: pctStakes.length ? pctStakes.reduce(function (a, b) { return a + U.num(b.stakePercent); }, 0) / pctStakes.length : null,
      avgOdds: withOdds.length ? withOdds.reduce(function (a, b) { return a + oddsOf(b); }, 0) / withOdds.length : null,
      exposure: pending.reduce(function (a, b) { return a + realStake(b); }, 0),
      potential: pending.reduce(function (a, b) { return a + (U.num(b.stake) || 0) * ((U.num(b.totalOdds) || 1) - 1); }, 0),
      evPerBet: mean, stdDev: Math.sqrt(variance),
      profitFactor: grossL < 0 ? grossW / -grossL : (grossW > 0 ? Infinity : null),
      maxDD: dd, maxUp: maxRise(pts), units: profitUnites(state, settled), streaks: streaks(state), curve: pts, best: best, worst: worst,
      clvAvg: clvs.length ? clvs.reduce(function (a, v) { return a + v; }, 0) / clvs.length * 100 : null,
      clvBeat: clvs.length ? clvs.filter(function (v) { return v > 0; }).length / clvs.length * 100 : null,
      clvN: clvs.length,
      monthProfit: monthBets.reduce(function (a, b) { return a + betProfit(b); }, 0),
      monthLoss: Math.min(0, monthBets.reduce(function (a, b) { return a + betProfit(b); }, 0)),
      nAuto: settled.filter(function (b) { return b.autoSettled; }).length,
      nMu: muBets.length
    };
  }

  /* ── Discipline (jeu responsable) ─────────────────────────────────────── */
  // Des repères, pas un diagnostic. « Se refaire » : miser nettement plus que
  // d'habitude (≥ 2 × la médiane des 30 mises d'avant) juste après une perte.
  // Ordre des paris : jour du match, puis moment de la saisie.
  var HAUSSE = 2, MIN_HISTO = 10;
  function mediane(a) {
    var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length;
    return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0;
  }
  function enOrdre(bets) {
    return bets.filter(function (b) { return realStake(b) > 0; }).sort(function (a, b) {
      return (jourDe(a) + '|' + (a.createdAt || '')).localeCompare(jourDe(b) + '|' + (b.createdAt || ''));
    });
  }
  /** Mise habituelle : médiane des 30 dernières mises réelles (null sous 10 paris). */
  function miseHabituelle(state, sauf) {
    var m = enOrdre(state.bets.filter(function (b) { return b.id !== sauf; })).map(realStake);
    return m.length >= MIN_HISTO ? mediane(m.slice(-30)) : null;
  }
  /**
   * Mise qu'on tape juste après des pertes : {perte, ratio, habituelle} si
   * elle fait au moins 2 fois la mise habituelle ET qu'on a perdu depuis
   * hier (matchs d'hier ou d'aujourd'hui, réglés : un vieux pari saisi
   * aujourd'hui ne compte pas). Sinon null.
   */
  function chasing(state, stake, sauf, now) {
    var h = miseHabituelle(state, sauf), st = U.num(stake) || 0;
    if (!(h > 0) || st < HAUSSE * h - 1e-9) return null;
    var t = now || Date.now(), hier = U.today(t - 864e5);
    var net = state.bets.filter(function (b) { return b.id !== sauf && isSettled(b) && jourDe(b) >= hier && jourDe(b) <= U.today(t); })
      .reduce(function (a, b) { return a + betProfit(b); }, 0);
    return net < -1e-9 ? { perte: -net, ratio: st / h, habituelle: h } : null;
  }
  /** Vue d'ensemble : mise après une perte / après un gain, mises en hausse après une perte, mises au-dessus de la limite. */
  function discipline(state) {
    var bets = enOrdre(state.bets), apresP = [], apresG = [], hausses = [], mises = [], dernier = null;
    bets.forEach(function (b) {
      var m = realStake(b);
      if (dernier) (dernier === 'L' ? apresP : apresG).push(m);
      if (dernier === 'L' && mises.length >= MIN_HISTO && m >= HAUSSE * mediane(mises.slice(-30)) - 1e-9) hausses.push(b);
      mises.push(m);
      if (DECIDED.indexOf(b.status) !== -1) dernier = b.status === 'won' || b.status === 'halfwon' ? 'W' : 'L';
    });
    var moy = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
    var reglees = hausses.filter(isSettled), mis = reglees.reduce(function (a, b) { return a + realStake(b); }, 0);
    var profit = reglees.reduce(function (a, b) { return a + betProfit(b); }, 0);
    var lim = U.num(state.settings && state.settings.maxStakePct), avecPct = bets.filter(function (b) { return U.num(b.stakePercent) != null; });
    return {
      n: bets.length, habituelle: bets.length >= MIN_HISTO ? mediane(mises.slice(-30)) : null,
      apresPerte: moy(apresP), apresGain: moy(apresG), nApresPerte: apresP.length, nApresGain: apresG.length,
      hausses: hausses.length, haussesReglees: reglees.length, haussesProfit: profit, haussesYield: mis > 0 ? profit / mis * 100 : null,
      limite: lim > 0 ? lim : null, nAvecPct: avecPct.length,
      horsLimite: lim > 0 ? avecPct.filter(function (b) { return U.num(b.stakePercent) > lim + 1e-9; }).length : null
    };
  }

  BK.Stats = {
    MIN_PCT: MIN_PCT, FRAGILE: FRAGILE, WEEKDAYS: WEEKDAYS, NON_VISIBLE: NON_VISIBLE, NON_RELEVE: NON_RELEVE,
    isSettled: isSettled, betProfit: betProfit, oddsOf: oddsOf, realStake: realStake, sortKey: sortKey,
    unite: unite, uniteDe: uniteDe, profitUnites: profitUnites, profitNu: profitNu,
    bornes: bornes, passe: passe, filtrer: filtrer, compDe: compDe, sportsDe: sportsDe, tennis: tennis, cles: cles, edgeDe: edgeDe, SANS_TAG: SANS_TAG,
    cashouts: cashouts, cashbacks: cashbacks, calibration: calibration, courbeDepuis: courbeDepuis, maxRise: maxRise,
    enOrdre: enOrdre, groupe: groupe, compter: compter, decorate: decorate,
    currentBankroll: currentBankroll, curve: curve, maxDrawdown: maxDrawdown, streaks: streaks, flux: flux, fluxOf: fluxOf,
    follows: follows, side: side, clvOf: clvOf, closeOf: closeOf, legClose: legClose, key: key, split: split, global: global, oddsRange: oddsRange,
    calMonths: calMonths, calendar: calendar, jourDe: jourDe, recents: recents, campJoue: campJoue, parNom: parNom,
    favorites: favorites, favAxe: favAxe, favFiltre: favFiltre, favDetail: favDetail,
    miseHabituelle: miseHabituelle, chasing: chasing, discipline: discipline
  };
})(window.BK = window.BK || {});
