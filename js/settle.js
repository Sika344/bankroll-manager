/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — règlement automatique des paris tennis (BK.Settle)

   Pour tout compte connecté, abonné ou non : le score final vient des
   résultats de MatchUp, lus jour par jour (js/finaux.js). Il suffit que la
   ligne soit reliée à son match : pris au programme, ou retrouvé tout seul
   (js/liens.js). Sans compte, le pari se règle en tapant son score.

   Un match n'est réglé qu'une fois TOUS les jours où il a pu se jouer lus :
   deux lignes qui se contredisent se voient, au lieu d'en croire une.

   Un match arrêté avant la fin (abandon, disqualification) ou pas joué
   (forfait) suit la règle du bookmaker du pari : js/abandon.js.

   Ce qui n'est JAMAIS réglé tout seul :
   - un abandon où le score ne suffit pas (on ne sait pas qui avait gagné le
     1er set, marché libre) : la ligne passe « à vérifier », avec le score ;
   - un score incohérent avec le drapeau de victoire (11 lignes ATP sur 44 406
     le 24/10) : on préfère ne rien dire que dire faux ;
   - un marché non structuré (« Autre ») : le résultat est montré, l'abonné
     règle ;
   - un pari système, un combiné à demi-résultat ou dont une cote manque.

   RÈGLEMENT PAR SCORE (21/12/2026, tous sports, tout le monde) : l'abonné
   tape le score d'un match (« 2-1 », « 6-4 3-6 7-5 », « Jones gagne ») et
   TOUTES les lignes en attente sur ce match, dans tous ses paris, se règlent
   d'un coup (byScore). Même prudence : marché libre ou incomplet → la ligne
   passe « à vérifier » avec le score rappelé, rien n'est deviné.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, M = BK.Markets, P = BK.Precis;
  function SP() { return BK.Sports; }

  var FIN_MIN_MS = 75 * 60e3;     // pas de recherche avant 1 h 15 après le début
  var FENETRE = [-1, 4];          // jours : report, ou date décalée d'un jour (fuseaux)

  /* ── Score ────────────────────────────────────────────────────────────── */
  function validSet(a, b) {
    var w = Math.max(a, b), l = Math.min(a, b);
    if (w === 7 && l === 6) return true;
    return w >= 6 && w - l >= 2;
  }

  function parseScore(raw) {
    var s = String(raw == null ? '' : raw).trim();
    var ret = /\bret\b|ret\.|\babd?\.|\babd\b|abandon|retired/i.test(s);
    // « 0-0 W/O », « n/p » (pas joué), « def. » sans un jeu : personne n'a joué.
    var wo = /\bw\s*\/\s*o\b|\bn\s*\/\s*p\b|walk\s*over|forfait/i.test(s) || /^def\.?$/i.test(s);
    var def = !wo && /\bdef\b|def\.|disq/i.test(s);
    var sets = [], tb = [], m, re = /(\d{1,2})-(\d{1,2})(?:\((\d{1,2})\))?/g;
    while ((m = re.exec(s))) {
      var a = +m[1], b = +m[2];
      if (wo && !a && !b) continue;
      sets.push([a, b]);
      tb.push((a === 7 && b === 6) || (a === 6 && b === 7));
    }
    var won = 0, lost = 0;
    sets.forEach(function (x) { if (x[0] > x[1]) won++; else if (x[1] > x[0]) lost++; });
    var need = Math.max(won, lost) >= 3 ? 3 : 2;
    // Next Gen ATP Finals : trois sets gagnants de quatre jeux, jeu décisif à 3-3.
    var courts = need === 3 && sets.every(function (x) { return Math.max(x[0], x[1]) === 4 && x[0] !== x[1]; });
    if (courts) tb = sets.map(function (x) { return x[0] + x[1] === 7; });
    var complete = !ret && !wo && !def && sets.length >= 2 &&
      (won === need || lost === need) && won + lost === sets.length &&
      (courts || sets.every(function (x) { return validSet(x[0], x[1]); }));
    return { raw: s, sets: sets, tb: tb, setsA: won, setsB: lost, bestOf: need === 3 ? 5 : 3,
      ret: ret, wo: wo, def: def, complete: complete };
  }

  function swap(sc) {
    return {
      raw: sc.raw, sets: sc.sets.map(function (x) { return [x[1], x[0]]; }), tb: sc.tb.slice(),
      setsA: sc.setsB, setsB: sc.setsA, bestOf: sc.bestOf, ret: sc.ret, wo: sc.wo, def: sc.def,
      complete: sc.complete, swapped: !sc.swapped, serv: sc.serv && envers(sc.serv),
      passe: sc.passe === 'A' ? 'B' : sc.passe === 'B' ? 'A' : undefined     // match arrêté : celui qui continue
    };
  }

  function envers(v) { return { aces: [v.aces[1], v.aces[0]], df: [v.df[1], v.df[0]], breaks: [v.breaks[1], v.breaks[0]] }; }
  /** Aces, doubles fautes, breaks d'une ligne de résultat (js/finaux.js, 8e élément), vus de A ; undefined : pas relevés. inverse : la ligne est celle de B. */
  function service(v, inverse) {
    if (!Array.isArray(v) || v.length < 6 || !v.slice(0, 6).every(entier)) return undefined;
    var o = { aces: [v[0], v[1]], df: [v[2], v[3]], breaks: [v[4], v[5]] };
    return inverse ? envers(o) : o;
  }

  function scoreText(sc) {
    var txt = sc.sets.map(function (x) { return x[0] + '-' + x[1]; }).join(' ');
    if (sc.wo) return (txt ? txt + ' ' : '') + 'forfait';
    if (sc.ret || sc.def) return txt + (sc.ret ? ' ab.' : ' disq.');
    return txt;
  }

  /* ── Évaluation d'un marché ───────────────────────────────────────────── */
  function signe(x) { return x > 1e-9 ? 'won' : x < -1e-9 ? 'lost' : 'void'; }
  function combine(a, b) {
    if (a === b) return a;
    var k = [a, b].sort().join('+');
    if (k === 'void+won') return 'halfwon';
    if (k === 'lost+void') return 'halflost';
    return null;
  }
  /** Lignes asiatiques en quart (−2,25 / 22,75) : la mise est coupée en deux. */
  function quart(line, f) {
    var q = Math.round(line * 4);
    if (Math.abs(q - line * 4) < 1e-9 && Math.abs(q) % 2 === 1) return combine(f(line - 0.25), f(line + 0.25));
    return f(line);
  }

  /** Résultat d'un marché structuré à partir du score vu du joueur A.
   *  'won' | 'lost' | 'void' | 'halfwon' | 'halflost' | null (non réglable). */
  function evaluate(mk, scA) {
    if (!M.valid(mk) || !scA || !scA.complete) return null;
    var sc = mk.side === 'B' ? swap(scA) : scA;
    if (P.est(mk.type)) return P.T[mk.type].t ? P.T[mk.type].t(mk, sc) : null;
    var sf = 0, sa = 0, gf = 0, ga = 0;
    sc.sets.forEach(function (x) { gf += x[0]; ga += x[1]; if (x[0] > x[1]) sf++; else sa++; });
    switch (mk.type) {
      case 'winner': return sf > sa ? 'won' : 'lost';
      case 'set1': return sc.sets[0][0] > sc.sets[0][1] ? 'won' : 'lost';
      case 'win_a_set': return sf >= 1 ? 'won' : 'lost';
      case 'set_score': return (sf + '-' + sa) === mk.score ? 'won' : 'lost';
      case 'games_ou': return quart(mk.line, function (l) { var t = gf + ga; return signe(mk.ou === 'over' ? t - l : l - t); });
      case 'sets_ou': return quart(mk.line, function (l) { var n = sf + sa; return signe(mk.ou === 'over' ? n - l : l - n); });
      case 'games_hcp': return quart(mk.line, function (l) { return signe(gf + l - ga); });
      case 'sets_hcp': return quart(mk.line, function (l) { return signe(sf + l - sa); });
      case 'tiebreak': return sc.tb.some(Boolean) === mk.yes ? 'won' : 'lost';
      case 'odd_even': return ((gf + ga) % 2 === 0 ? 'even' : 'odd') === mk.par ? 'won' : 'lost';
      case 'res_total': return sf > sa ? net(plusMoins(mk, gf + ga)) : 'lost';
      default: return null;
    }
  }

  /* ── Sports à score (football, basket, hockey, volley…) et duels ───────── */
  function entier(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && Math.round(v) === v; }

  /**
   * Résultat d'un match saisi, vu du camp A :
   *   sports à score : { a, b, ot }  (ot = 'A'|'B' : vainqueur de la
   *                    prolongation / des tirs au but quand a = b, hockey)
   *   duels          : { winner: 'A'|'B'|'X' }
   * Les résultats (js/resultats.js) y ajoutent, quand ils le savent : m (mi-temps
   * [a, b]), q (le score de chaque quart-temps, période ou set), prol (prolongation
   * jouée ?), p et t (score après prolongation, tirs au but), comp, corners, jaunes,
   * rouges, tirs, cadres, fautes, horsjeu ([a, b]), exclu (nombre d'expulsions), pen
   * (un penalty a été sifflé ?), premier et dernier ('A'|'B'|'X' : aucun but) ; en
   * MMA fin ('ko'|'sub'|'dec' ; 'lim' : avant la limite, sans dire comment), round
   * et minute (« 3:12 »).
   * Renvoie 'won' | 'lost' | 'void' | 'halfwon' | 'halflost' | null.
   */
  function evaluateTeam(mk, r, sport) {
    if (!M.valid(mk) || !r) return null;
    var I = SP().info(sport);
    if (I.kind === 'duel') {
      var w = r.winner;
      if (w !== 'A' && w !== 'B' && w !== 'X') return null;
      if (mk.type === 'fight_end' || mk.type === 'fight_dec' || mk.type === 'rounds') return combat(mk, r);
      if (P.est(mk.type)) return P.T[mk.type].j ? P.T[mk.type].j(mk, r, I) || null : null;
      if (mk.type === 'winner') return w === 'X' ? 'void' : w === mk.side ? 'won' : 'lost';
      if (mk.type === 'res') return w === mk.side ? 'won' : 'lost';
      return null;
    }
    var a = r.a, b = r.b, su = entier(a) && entier(b);
    if (!su && !M.horsScore(mk)) return null;
    if (P.est(mk.type)) return P.T[mk.type].j ? P.T[mk.type].j(mk, r, I) || null : null;
    var out = su ? camp([a, b]) : null, m = r.m || (su && !a && !b ? [0, 0] : null);             // 0-0 à la fin : 0-0 à la mi-temps
    switch (mk.type) {
      case 'res': return out === mk.side ? 'won' : 'lost';
      case 'dc': return mk.dc.indexOf(out === 'A' ? '1' : out === 'B' ? '2' : 'X') !== -1 ? 'won' : 'lost';
      case 'dnb': return out === 'X' ? 'void' : out === mk.side ? 'won' : 'lost';
      case 'winner':
        if (out !== 'X') return out === mk.side ? 'won' : 'lost';
        // Égalité : seul le vainqueur de la prolongation / des TAB tranche.
        if (r.ot === 'A' || r.ot === 'B') return r.ot === mk.side ? 'won' : 'lost';
        return null;
      case 'total': return quart(mk.line, function (l) { return signe(mk.ou === 'over' ? a + b - l : l - (a + b)); });
      case 'team_total': {
        var t = mk.side === 'A' ? a : b;
        return quart(mk.line, function (l) { return signe(mk.ou === 'over' ? t - l : l - t); });
      }
      case 'hcp': return quart(mk.line, function (l) { return signe((mk.side === 'A' ? a - b : b - a) + l); });
      case 'hcp3': {
        var d = a + mk.line - b, o3 = d > 0 ? 'A' : d < 0 ? 'B' : 'X';
        return o3 === mk.side ? 'won' : 'lost';
      }
      case 'btts': return ((a > 0 && b > 0) === mk.yes) ? 'won' : 'lost';
      case 'win_a_set': return I.kind !== 'sets' ? null : (mk.side === 'A' ? a : b) > 0 ? 'won' : 'lost';
      case 'score': return (a + '-' + b) === mk.score ? 'won' : 'lost';
      case 'odd_even': return ((a + b) % 2 === 0 ? 'even' : 'odd') === mk.par ? 'won' : 'lost';
      // Deux paris en un : perdu dès que l'un l'est ; ligne ronde atteinte pile, chaque bookmaker a sa règle.
      case 'res_total': return out !== mk.side ? 'lost' : net(plusMoins(mk, a + b));
      case 'res_btts': return out === mk.side && (a > 0 && b > 0) === mk.yes ? 'won' : 'lost';
      case 'first_team': {
        var p = r.premier || (!su ? null : !a && !b ? 'X' : !b ? 'A' : !a ? 'B' : null);         // une seule équipe a marqué : c'est elle
        return p && (p === mk.side ? 'won' : 'lost');
      }
      // Basket, à égalité à la pause : perdu si le pari était à trois issues, remboursé sinon. Rien ne le dit.
      case 'ht_res': return m && (camp(m) === mk.side ? 'won' : camp(m) === 'X' && I.kind === 'points' ? null : 'lost');
      case 'ht_total': return m && plusMoins(mk, m[0] + m[1]);
      // Au basket et en NFL, la prolongation compte chez les uns, pas chez les autres : avec elle, seul un pari déjà perdu à la pause se règle.
      case 'ht_ft':
        if (!m || !out) return null;
        if (camp(m) !== mk.mf.charAt(0)) return camp(m) === 'X' && I.kind === 'points' ? null : 'lost';
        return I.kind === 'points' && r.prol !== false ? null : out === mk.mf.charAt(1) ? 'won' : 'lost';
      case 'corners': return r.corners ? plusMoins(mk, r.corners[0] + r.corners[1]) : null;
      case 'cards': {
        if (!r.jaunes || !r.rouges) return null;
        // Un rouge vaut un ou deux cartons, ou ne compte pas, selon le bookmaker : réglé si ça ne change rien.
        var j = r.jaunes[0] + r.jaunes[1], ro = r.rouges[0] + r.rouges[1], l = [j, j + ro, j + 2 * ro].map(function (n) { return plusMoins(mk, n); });
        return l[0] === l[1] && l[1] === l[2] ? l[0] : null;
      }
      default: return null;
    }
  }
  function camp(s) { return s[0] > s[1] ? 'A' : s[0] < s[1] ? 'B' : 'X'; }
  function plusMoins(mk, n) { return quart(mk.line, function (l) { return signe(mk.ou === 'over' ? n - l : l - n); }); }
  function net(res) { return res === 'won' || res === 'lost' ? res : null; }
  /** MMA : comment le combat s'est fini, et quand. */
  function combat(mk, r) {
    if (mk.type === 'fight_end') {
      if (r.winner === 'X') return null;
      if (r.winner !== mk.side) return 'lost';
      return !r.fin ? null : mk.fin === r.fin || (mk.fin === 'lim' && r.fin !== 'dec') ? 'won' : r.fin === 'lim' && mk.fin !== 'dec' ? null : 'lost';
    }
    if (!r.fin) return null;
    if (mk.type === 'fight_dec') return (r.fin === 'dec') === mk.yes ? 'won' : 'lost';
    // « Plus de 1,5 round » : le combat passe la moitié du 2e, soit 2 min 30.
    var t = /^(\d):(\d\d)$/.exec(r.minute || ''), plein = Math.floor(mk.line), passe = null;
    if (Math.abs(mk.line % 1) !== 0.5) return null;
    if (r.fin === 'dec') passe = true;
    else if (r.round && r.round !== plein + 1) passe = r.round > plein;
    else if (r.round && t && +t[1] * 60 + +t[2] !== 150) passe = +t[1] * 60 + +t[2] > 150;
    return passe == null ? null : passe === (mk.ou === 'over') ? 'won' : 'lost';
  }

  /** Pari sur un joueur, d'après ce qu'il a fait : v = {absent} (pas joué : remboursé),
   *  {oui: true|false} (« Dembélé buteur ») ou {n} (« plus de 24,5 points » : 27). */
  function evaluatePlayer(mk, v) {
    if (!v || !M.surJoueur(mk) || !M.valid(mk)) return null;
    if (v.absent) return 'void';
    if (!M.JOUEUR[mk.type].unite) return v.oui === true ? 'won' : v.oui === false ? 'lost' : null;
    if (typeof v.n !== 'number' || !isFinite(v.n)) return null;
    return quart(mk.line, function (l) { return signe(mk.ou === 'over' ? v.n - l : l - v.n); });
  }

  /** Score tapé par l'abonné → résultat vu du camp A, ou null si illisible.
   *  Tennis / padel : « 6-4 3-6 7-5 » (sets). Autres : « 2-1 », « 2 - 1 », « 2:1 ». */
  function lireScore(txt, sport) {
    var k = SP().kind(sport);
    if (k === 'tennis') { var sc = parseScore(txt); return sc.sets.length ? sc : null; }
    if (k === 'duel') return null;
    var m = String(txt || '').trim().match(/^(\d{1,3})\s*[-:–]\s*(\d{1,3})$/);
    return m ? { a: +m[1], b: +m[2] } : null;
  }

  /** Score vu de l'autre camp (événement saisi à l'envers dans un autre pari). */
  function retourne(r, sport) {
    if (!r) return r;
    var k = SP().kind(sport);
    if (k === 'tennis') return swap(r);
    var inv = function (x) { return x === 'A' ? 'B' : x === 'B' ? 'A' : x; };
    if (k === 'duel') return { winner: inv(r.winner) };
    return { a: r.b, b: r.a, ot: inv(r.ot) };
  }

  /** Évaluation quel que soit le sport (tennis : score en sets complet exigé). */
  function evaluateAny(mk, r, sport) {
    return SP().kind(sport) === 'tennis' ? evaluate(mk, r) : evaluateTeam(mk, r, sport);
  }

  /** Texte court du résultat, pour l'historique et les rappels. */
  function resultText(r, sport, pa, pb) {
    if (!r) return '';
    var k = SP().kind(sport);
    if (k === 'tennis') return scoreText(r);
    if (k === 'duel') return r.winner === 'X' ? 'Nul' : (r.winner === 'A' ? pa : pb) + ' gagne';
    var t = r.a + '-' + r.b;
    if (r.a === r.b && (r.ot === 'A' || r.ot === 'B')) t += ' (' + (r.ot === 'A' ? pa : pb) + ' après prol./TAB)';
    return t;
  }

  /** Les deux camps d'une ligne : joueurs MatchUp, événement du programme, ou texte saisi. */
  function campsOf(sel) {
    if (!sel) return null;
    if (sel.mu && sel.mu.pa && sel.mu.pb) return [sel.mu.pa, sel.mu.pb];
    if (sel.ev && sel.ev.a && sel.ev.b) return [sel.ev.a, sel.ev.b];
    return SP().sides(sel.event);
  }

  /** Jour de l'événement d'une ligne (match MatchUp ou du programme, sinon celui du pari). */
  function jourOf(sel, bet) {
    if (sel && sel.mu && sel.mu.day) return sel.mu.day;
    if (sel && sel.ev && sel.ev.day) return sel.ev.day;
    return (bet && (bet.eventDate || bet.betDate)) || null;
  }

  /**
   * Même match ? Camps identiques (à l'endroit : 1, à l'envers : −1), même
   * sport, et jours à 3 jours près au plus (même affiche la saison suivante :
   * jamais confondue). 0 sinon.
   */
  function memeMatch(cible, sel, bet) {
    var camps = campsOf(sel);
    if (!camps || SP().ofSel(sel, bet) !== cible.sport) return 0;
    var a = U.normName(camps[0]), b = U.normName(camps[1]);
    var ca = U.normName(cible.a), cb = U.normName(cible.b);
    var sens = a === ca && b === cb ? 1 : a === cb && b === ca ? -1 : 0;
    if (!sens) return 0;
    var j = jourOf(sel, bet);
    if (cible.day && j && Math.abs(U.dayDiff(cible.day, j)) > 3) return 0;
    return sens;
  }

  /**
   * Passe sur les lignes en attente d'un match (cible = { sport, a, b, day }) :
   * dire(ligne, sens, pari) renvoie { result, settle } (réglée), { review } (à
   * trancher) ou null (pas concernée). Renvoie [{id, patch, lignes, regle}]
   * (lignes = nombre de lignes touchées dans ce pari).
   */
  function parLigne(bets, cible, now, dire) {
    now = now || Date.now();
    var out = [];
    (bets || []).forEach(function (bet) {
      if (!bet || bet.status !== 'pending') return;
      var touche = 0, dernier = null;
      var sels = (bet.selections || []).map(function (s) {
        if (s.result && s.result !== 'pending') return s;
        var sens = memeMatch(cible, s, bet), d = sens ? dire(s, sens, bet) : null;
        if (!d) return s;
        var x = Object.assign({}, s, d);
        if (d.result) delete x.review;
        touche++;
        if (cible.day && (!dernier || cible.day > dernier)) dernier = cible.day;
        return x;
      });
      if (!touche) return;
      var patch = { selections: sels };
      var agg = aggregate(bet, sels);
      if (agg) {
        patch.status = agg.status;
        patch.settledOdds = agg.odds || null;
        patch.settledAt = (dernier || U.today(now)) + 'T21:00:00.000Z';
        patch.manualLock = false;
      }
      out.push({ id: bet.id, patch: patch, lignes: touche, regle: !!agg });
    });
    return out;
  }

  /** Règle les lignes d'un match à partir du résultat saisi : r est vu de cible.a
   *  (lireScore, ou {winner} pour un duel). Match de tennis arrêté : r.passe dit qui continue. */
  function byScore(bets, cible, r, now) {
    return parLigne(bets, cible, now, function (s, sens, bet) {
      var rr = sens === 1 ? r : retourne(r, cible.sport), camps = campsOf(s);
      var lu = resultText(rr, cible.sport, camps[0], camps[1]), res = evaluateAny(s.mk, rr, cible.sport);
      var ab = rr.passe || rr.wo ? BK.Abandon.juger(s.mk, { sc: rr, winner: rr.passe }, BK.Abandon.contexte(s, bet)) : null;
      if (ab && ab.res) return { result: ab.res, settle: { by: 'score', at: new Date(now || Date.now()).toISOString(), score: lu, date: cible.day || null, winner: rr.passe, ab: ab.code, book: bet.bookmaker } };
      if (ab) return { review: { reason: 'ret', score: lu, winner: rr.passe, date: cible.day || null, manque: ab.manque, saisi: true } };
      if (res) return { result: res, settle: { by: 'score', at: new Date(now || Date.now()).toISOString(), score: lu, date: cible.day || null } };
      // Corners, mi-temps… : ce score n'en dit rien, la ligne reste en attente (js/resultats.js, ou un geste).
      if (M.horsScore(s.mk)) return null;
      // Un joueur (le score ne dit pas qui a marqué), un marché libre ou
      // incomplet : rappel du score, l'abonné règle d'un geste.
      return { review: { reason: M.valid(s.mk) && M.surJoueur(s.mk) ? 'joueur' : 'manual', score: lu } };
    });
  }

  /** La même question sur un joueur ? (« Dembélé a marqué ? » règle tous les paris « Dembélé buteur » du match) */
  function memeQuestion(a, b) {
    return !!a && !!b && a.type === b.type && M.cleJoueur(a.player) === M.cleJoueur(b.player) && U.normName(a.texte) === U.normName(b.texte);
  }
  /** Règle les paris d'un match sur un joueur, d'après ce qu'il a fait (evaluatePlayer) :
   *  mk = le marché de la question, quelle que soit la ligne jouée (24,5, 29,5…). */
  function byPlayer(bets, cible, mk, v, now) {
    return parLigne(bets, cible, now, function (s) {
      var res = memeQuestion(mk, s.mk) ? evaluatePlayer(s.mk, v) : null;
      return res && { result: res, settle: { by: 'joueur', at: new Date(now || Date.now()).toISOString(), score: M.constat(s.mk, v), date: cible.day || null } };
    });
  }

  /* ── Recherche du résultat ────────────────────────────────────────────── */
  function index(hist) {
    var m = new Map();
    if (!hist) return m;
    for (var k in hist) if (Object.prototype.hasOwnProperty.call(hist, k)) m.set(U.normName(k), hist[k]);
    return m;
  }
  /** 20261221 → « 2026-12-21 ». */
  function ymd(v) { var s = String(v); return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8); }

  /** Lignes contre cet adversaire dans la fenêtre, la plus proche d'abord.
   *  {row, conflict} : conflict = plusieurs lignes qui ne disent pas la même
   *  chose. Vécu le 24/10 : Saraiva Dos Santos–Bennani (Brazzaville) existe
   *  DEUX fois le même jour, « 4-6 6-1 6-7(4) » perdu ET « 6-4 1-6 » gagné
   *  (homonyme scindé, §19sexies). Prendre la première aurait réglé au hasard. */
  function findRow(rows, opp, day) {
    var on = U.normName(opp), cands = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      if (!r || r.length < 7 || U.normName(r[1]) !== on) continue;
      var d = U.dayDiff(day, ymd(r[0]));
      if (d < FENETRE[0] || d > FENETRE[1]) continue;
      cands.push({ row: r, d: Math.abs(d) });
    }
    if (!cands.length) return null;
    cands.sort(function (a, b) { return a.d - b.d; });
    var ref = cands[0].row, conflict = cands.some(function (c) {
      return String(c.row[6]) !== String(ref[6]) || String(c.row[4]).trim() !== String(ref[4]).trim();
    });
    return { row: ref, conflict: conflict };
  }

  /** Deux scores d'abandon écrits chacun du côté de son joueur : « 6-3 4-1 » et « 3-6 1-4 ». */
  function miroir(x, y) { return scoreText(swap(parseScore(x))) === scoreText(parseScore(y)); }
  /** {winner:'A'|'B', sc (vu de A), score (texte vu de A), date, coherent} ou null.
   *  sens : false = match arrêté dont on ne sait pas de quel joueur le score est écrit (sc est alors le texte tel quel). */
  function lookup(idx, pa, pb, day) {
    if (!idx || !pa || !pb || !day) return null;
    var ra = idx.get(U.normName(pa)), rb = idx.get(U.normName(pb));
    var fa = ra ? findRow(ra, pb, day) : null, fb = rb ? findRow(rb, pa, day) : null;
    if (fa) {
      var res = build(fa, false);
      // Les deux joueurs ont une ligne : elles doivent se répondre (l'un a
      // gagné, l'autre a perdu). Sinon la base se contredit → à vérifier.
      if (fb && String(fb.row[6]) === String(fa.row[6])) { res.coherent = false; res.conflict = true; }
      if (!res.sens && fb && miroir(fa.row[4], fb.row[4])) res.sens = true;
      if (!res.sc.serv && fb) res.sc.serv = service(fb.row[7], true);
      return res;
    }
    if (fb) return build(fb, true);
    return null;
    function build(found, inverse) {
      var row = found.row;
      var sc = parseScore(row[4]);
      var gagne = row[6] === 1 || row[6] === '1' || row[6] === true;
      var winner = (gagne !== inverse) ? 'A' : 'B';
      // Match arrêté : le score n'est pas remis du côté du joueur de la ligne. « ret. » (femmes, et hommes avant mai 2026)
      // est écrit du côté de celui qui passe : il mène le dernier set 19 fois sur 20. « RET » (hommes) l'est du côté du
      // premier joueur de l'affiche, que rien ne dit ici : rappelé tel quel.
      var arrete = !sc.complete && !sc.wo, passant = arrete && /\bret\./.test(sc.raw);
      var scA = arrete ? (passant && winner === 'B' ? swap(sc) : sc) : inverse ? swap(sc) : sc;
      scA.serv = service(row[7], inverse);
      // Le drapeau de victoire doit dire la même chose que le score, et
      // aucune autre ligne du même match ne doit dire autre chose.
      var coherent = !found.conflict && (!sc.complete || ((sc.setsA > sc.setsB) === gagne));
      return { winner: winner, sc: scA, score: scoreText(scA), date: ymd(row[0]), coherent: coherent, sens: !arrete || passant,
        conflict: found.conflict, tournament: row[2], round: row[5] };
    }
  }

  function circuitHist(mu) { return mu && (mu.circuit === 'WTA' || mu.circuit === 'ITF') ? 'wta' : 'atp'; }

  /** Le match de tennis d'une ligne reliée (photo MatchUp, programme tous sports, résultats) : {pa, pb, day, start, q} ; null sinon.
   *  q : 'atp' ou 'wta' ; null si rien ne le dit, on cherche alors dans les deux. */
  function matchDe(s) {
    var m = s && s.mu, e = s && s.ev;
    if (m) return m.pa && m.pb && m.day ? { pa: m.pa, pb: m.pb, day: m.day, start: m.start, q: circuitHist(m) } : null;
    // « A. Martin / B. Durand » : un double, les résultats n'ont que les simples.
    if (!e || !e.a || !e.b || !e.day || SP().canon(e.sport) !== 'Tennis' || /[\/&+]/.test(e.a + e.b)) return null;
    return { pa: e.a, pb: e.b, day: e.day, start: e.start, q: /wta|women|itf_?w/i.test(e.key) ? 'wta' : /atp|challenger|men/i.test(e.key) ? 'atp' : null };
  }
  /** Joué depuis plus de 2 jours, et son résultat n'est toujours pas là : on n'attend plus, le score peut être tapé. */
  function tarde(s) { var m = matchDe(s); return !!m && U.dayDiff(m.day, U.today()) > 2; }
  /** Les jours où ce match a pu se jouer, jusqu'à aujourd'hui. */
  function autour(day) { return BK.Finaux.jours(U.addDays(day, FENETRE[0]), U.addDays(day, FENETRE[1])); }

  /** La sélection attend-elle un résultat qui peut exister maintenant ? */
  function attend(s, now) {
    var m = !s || (s.result && s.result !== 'pending') ? null : matchDe(s);
    return !!m && (m.start ? now >= m.start + FIN_MIN_MS : U.dayDiff(m.day, U.today(now)) >= 0);
  }

  /** Les jours à lire pour régler ces paris. */
  function besoins(bets, now) {
    var vus = {};
    (bets || []).forEach(function (b) {
      if (b.status !== 'pending' || b.manualLock) return;
      (b.selections || []).forEach(function (s) { if (attend(s, now)) autour(matchDe(s).day).forEach(function (j) { vus[j] = 1; }); });
    });
    return Object.keys(vus).sort();
  }

  /** Le résultat du match d'une ligne reliée, vu de son premier joueur (lookup) ; null s'il n'est pas connu. idx : BK.Finaux.idx(). */
  function resultat(s, idx, now) {
    var m = attend(s, now) ? matchDe(s) : null, r = null, n;
    if (!m || (idx.lus && !idx.lus(autour(m.day)))) return null;
    (m.q ? [m.q] : ['atp', 'wta']).some(function (q) { return (r = lookup(idx[q], m.pa, m.pb, m.day)); });
    // Écrits autrement que dans les résultats (« Dan Evans ») : les noms qu'ils y portent.
    n = r || !idx.noms ? null : idx.noms(m.q, m.pa, m.pb, U.addDays(m.day, FENETRE[0]), U.addDays(m.day, FENETRE[1]));
    return n ? lookup(idx[n.q], n.a, n.b, m.day) : r;
  }

  /** Cote de chaque ligne d'un combiné. Une seule manque : la cote totale la donne. null : on ne sait pas. */
  function cotesDe(bet, sels) {
    var c = sels.map(function (s) { var o = U.num(s.odds); return o > 1 ? o : null; }), tot = U.num(bet.totalOdds), trous = c.filter(function (o) { return !o; }).length;
    if (trous !== 1 || !(tot > 1) || bet.isBoost) return c;
    var x = tot / c.reduce(function (a, o) { return a * (o || 1); }, 1);
    return c.map(function (o) { return o || (x > 1.005 ? x : null); });
  }
  function aggregate(bet, sels) {
    if (bet.betType === 'systeme') return null;
    var res = sels.map(function (s) { return s.result || 'pending'; });
    if (sels.length === 1) return res[0] !== 'pending' ? { status: res[0] } : null;
    if (res.indexOf('lost') !== -1) return { status: 'lost' };
    if (res.indexOf('pending') !== -1) return null;
    if (res.every(function (r) { return r === 'void'; })) return { status: 'void' };
    if (res.every(function (r) { return r === 'won'; })) return { status: 'won' };
    // Ligne remboursée (cote 1) ou coupée en deux (ligne asiatique) : la cote du combiné est recalculée.
    // Sans la cote des lignes gagnées, on ne devine pas → la fiche demande les cotes.
    var cotes = cotesDe(bet, sels), o = 1;
    for (var i = 0; i < res.length; i++) {
      if (res[i] === 'void') continue;
      if (res[i] === 'halflost') { o *= 0.5; continue; }
      if (!cotes[i]) return null;
      o *= res[i] === 'halfwon' ? (1 + cotes[i]) / 2 : cotes[i];
    }
    // Moins que la mise au final : aucun résultat ne le dit, le pari se règle à la main.
    return o > 1.0005 ? { status: 'won', odds: +o.toFixed(3) } : null;
  }

  function memeRevue(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }

  /** Les aces, doubles fautes et breaks de ce match peuvent-ils encore arriver ? Mesuré fin décembre 2026 : dans les 7 heures qui
   *  suivent le score, ou jamais (petits tournois). */
  function servArrive(r, now) { return BK.Finaux.detaille() && U.dayDiff(r.date, U.today(now)) < 2; }

  /**
   * Règle un pari si possible. Renvoie un patch {selections, status?, …} ou
   * null si rien ne change. idx = {atp: Map, wta: Map} (BK.Finaux.idx()).
   */
  function settleBet(bet, idx, now) {
    if (!bet || bet.status !== 'pending' || bet.manualLock) return null;
    var changed = false, dernier = null;
    var sels = (bet.selections || []).map(function (s) { return Object.assign({}, s); });
    sels.forEach(function (s) {
      var r = resultat(s, idx, now);
      if (!r) return;
      // Abandon, disqualification, forfait : la règle du bookmaker. Score tronqué sans explication
      // (« 6-4 1-6 » noté gagné : la ligne existe dans la base) → jamais deviné.
      var ab = r.coherent ? BK.Abandon.juger(s.mk, r, BK.Abandon.contexte(s, bet)) : null, revue = null;
      // Un pari sur les aces, que l'arrêt du match n'a pas déjà remboursé : il se juge avec leur nombre.
      var serv = r.coherent && BK.Precis.service(s.mk) && !(ab && ab.res);
      if (serv && !r.sc.serv && servArrive(r, now)) return;
      if (!r.coherent || (!r.sc.complete && !ab)) revue = { reason: 'data', score: r.score, winner: r.winner, date: r.date };
      else if (serv && !r.sc.serv) revue = { reason: 'serv', score: r.score, winner: r.winner, date: r.date };
      else if (ab && !ab.res) revue = { reason: 'ret', score: r.score, winner: r.winner, date: r.date, manque: ab.manque, flou: r.sens === false || undefined };
      else if (!ab && !M.valid(s.mk)) revue = { reason: 'market', score: r.score, winner: r.winner, date: r.date };
      else if (serv && !evaluate(s.mk, r.sc)) revue = { reason: 'autant', score: r.score, winner: r.winner, date: r.date, serv: r.sc.serv[s.mk.quoi] };
      if (revue) {
        if (!memeRevue(s.review, revue)) { s.review = revue; changed = true; }
        return;
      }
      var res = ab ? ab.res : evaluate(s.mk, r.sc);
      if (!res) return;
      s.result = res;
      s.settle = { by: 'matchup', at: new Date(now).toISOString(), score: r.score, date: r.date, winner: r.winner };
      if (BK.Precis.service(s.mk) && r.sc.serv) s.settle.serv = r.sc.serv[s.mk.quoi];     // [ceux de A, ceux de B]
      // ab : la règle appliquée (js/abandon.js) ; flou : on ne sait pas de quel joueur ce score est écrit.
      if (ab) { s.settle.ab = ab.code; s.settle.book = bet.bookmaker; if (r.sens === false) s.settle.flou = true; }
      delete s.review;
      changed = true;
      if (!dernier || r.date > dernier) dernier = r.date;
    });
    if (!changed) return null;
    var agg = aggregate(bet, sels);
    return Object.assign({ selections: sels }, agg ? clore(agg, dernier, now) : null);
  }
  /** Le pari réglé tout seul, au jour de son dernier match. */
  function clore(agg, jour, now) {
    return { status: agg.status, settledOdds: agg.odds || null, settledAt: (jour || U.today(now)) + 'T21:00:00.000Z', autoSettled: true };
  }
  /** Le même, quand toutes ses lignes portent déjà leur résultat. */
  function cloreLignes(agg, sels, now) {
    var jours = sels.map(function (s) { return (s.settle && s.settle.date) || ''; }).sort();
    return Object.assign(clore(agg, jours.pop(), now || Date.now()), { autoSettled: sels.every(function (s) { return !!s.settle && (s.settle.by === 'matchup' || s.settle.by === 'prog'); }) });
  }
  /** Combinés dont toutes les lignes ont leur résultat, mais pas le pari (il manquait une cote, déduite depuis). [{id, patch}] */
  function finir(bets, now) {
    return (bets || []).filter(function (b) { return b.status === 'pending' && !b.manualLock && (b.selections || []).length > 1; }).map(function (b) {
      var agg = aggregate(b, b.selections);
      return agg && { id: b.id, patch: cloreLignes(agg, b.selections, now) };
    }).filter(Boolean);
  }

  /* ── Un pari corrigé après coup ───────────────────────────────────────── */
  /** Le score gardé dans une ligne (réglée ou « à vérifier »), relu pour son marché et son bookmaker d'aujourd'hui.
   *  Rend la ligne réglée, ou null s'il n'en dit pas assez. */
  function rejouer(s, bet) {
    var t = s.settle || s.review || {}, txt = String(t.score || ''), sport = SP().ofSel(s, bet), k = SP().kind(sport), c = campsOf(s) || ['', ''], ab = null, res = null, r, m;
    if (!txt || t.reason === 'data' || (t.reason === 'ret' && !t.manque) || !M.valid(s.mk)) return null;
    // Relié aux résultats (js/resultats.js) : le score gardé suffit aux marchés du score. Les autres repartent en attente, jugés au passage suivant.
    var as = !!s.ev && /^as:/.test(s.ev.id);
    if ((as && BK.Resultats.source(sport, s.mk) !== 'score') || BK.Precis.service(s.mk)) return null;
    if (k === 'tennis') {
      r = parseScore(txt);
      ab = BK.Abandon.juger(s.mk, { sc: r, winner: t.winner, sens: t.flou ? false : undefined }, BK.Abandon.contexte(s, bet));
      res = ab ? ab.res : evaluate(s.mk, r);
    } else if (k === 'duel') {
      res = evaluateTeam(s.mk, { winner: txt === 'Nul' ? 'X' : txt === c[0] + ' gagne' ? 'A' : txt === c[1] + ' gagne' ? 'B' : '' }, sport);
    } else {
      // « 2-1 », « 2-2 (Lyon après prol./TAB) » ; programme : « Lyon 2-1 Lens ».
      if (txt.indexOf(c[0] + ' ') === 0 && txt.slice(-c[1].length - 1) === ' ' + c[1]) txt = txt.slice(c[0].length + 1, -c[1].length - 1);
      m = /^(\d{1,3})-(\d{1,3})(?: \((.+) après prol\.\/TAB\))?$/.exec(txt);
      r = m && { a: +m[1], b: +m[2], ot: !m[3] ? undefined : m[3] === c[0] ? 'A' : m[3] === c[1] ? 'B' : undefined };
      // Programme : le score compte la prolongation, certains marchés non (js/prog.js).
      if (r && s.ev && !as && BK.Prog.douteux({ sport: sport, key: s.ev.key, day: s.ev.day }, s.mk, r)) r = null;
      res = r && evaluateTeam(s.mk, r, sport);
    }
    if (!res) return null;
    var e = { by: s.settle ? t.by : t.saisi ? 'score' : t.reason === 'market' || t.reason === 'ret' ? 'matchup' : s.ev ? 'prog' : 'score', at: new Date().toISOString(), score: t.score, date: t.date || jourOf(s, bet) };
    if (t.winner) e.winner = t.winner;
    if (ab) { e.ab = ab.code; e.book = bet.bookmaker; if (t.flou) e.flou = true; }
    return Object.assign({}, s, { result: res, settle: e, review: null });
  }
  function memeAffiche(x, y) {
    if (x.mu || y.mu) return !!x.mu && !!y.mu && x.mu.id === y.mu.id;
    if (x.ev || y.ev) return !!x.ev && !!y.ev && x.ev.id === y.ev.id;
    return U.normName(x.event) === U.normName(y.event);
  }
  function memePari(x, y) {
    var libre = !x.mk || x.mk.type === 'other';
    return JSON.stringify(x.mk) === JSON.stringify(y.mk) && (!libre || (x.market === y.market && x.pick === y.pick));
  }
  /**
   * L'abonné a corrigé son pari (marché, camp, cote, bookmaker, « en live ») sans toucher à son statut : les lignes qui avaient
   * déjà un résultat suivent la correction, d'après le score qu'elles ont gardé, et le pari aussi. Autre match, ou score qui ne
   * suffit pas : la ligne repart en attente. avant, apres : le pari normalisé (js/store.js) ; rend apres, à jour.
   */
  function corriger(avant, apres, now) {
    if (apres.manualLock || apres.status === 'cashout' || apres.status !== avant.status) return apres;
    var regle = avant.bookmaker !== apres.bookmaker || avant.isLive !== apres.isLive, bouge = false;
    var sels = apres.selections.map(function (s) {
      var t = s.settle || s.review, memes = avant.selections.filter(function (x) { return memeAffiche(x, s); });
      if (!t || (memes.some(function (x) { return memePari(x, s); }) && !(regle && (t.ab ? t.ab !== 'toi' : t.reason === 'ret')))) return s;
      bouge = true;
      return (memes.length && rejouer(s, apres)) || Object.assign({}, s, { result: 'pending', settle: null, review: null });
    });
    var cotes = function (b) { return JSON.stringify([b.totalOdds].concat(b.selections.map(function (s) { return s.odds; }))); };
    if (!bouge && cotes(avant) === cotes(apres)) return apres;
    apres = Object.assign({}, apres, { selections: sels });
    var agg = sels.every(function (s) { return s.result !== 'pending'; }) || bouge ? aggregate(apres, sels) : null;
    if (agg && apres.status === 'pending') return Object.assign(apres, cloreLignes(agg, sels, now));
    if (agg) return Object.assign(apres, { status: agg.status, settledOdds: agg.odds || null });
    return bouge && apres.status !== 'pending' ? Object.assign(apres, { status: 'pending', settledOdds: null, settledAt: null, autoSettled: false }) : apres;
  }

  /* ── Un passage (navigateur) ──────────────────────────────────────────── */
  /**
   * Passe sur tous les paris en attente. Renvoie {patches: [{id, patch}],
   * checked, errors: […]}. Ne lit que les jours nécessaires.
   * bets : les paris, ou une fonction qui les rend (relus une fois les
   * résultats arrivés : un pari changé pendant la lecture reste comme il est).
   */
  async function run(bets, now) {
    function tous() { return (typeof bets === 'function' ? bets() : bets) || []; }
    now = now || Date.now();
    var jours = besoins(tous(), now), errors = [], patches = [];
    // Un raté n'empêche pas de régler ce qui a déjà été lu.
    if (jours.length) try { await BK.Finaux.lire(jours); } catch (e) { errors.push(e.message); }
    if (jours.length) {
      tous().forEach(function (b) {
        var p = settleBet(b, BK.Finaux.idx(), now);
        if (p) patches.push({ id: b.id, patch: p });
      });
    }
    return { patches: patches, checked: jours.length > 0, errors: errors };
  }

  BK.Settle = {
    quart: quart,
    parseScore: parseScore, swap: swap, scoreText: scoreText, validSet: validSet, evaluate: evaluate, index: index,
    evaluateTeam: evaluateTeam, evaluateAny: evaluateAny, lireScore: lireScore, retourne: retourne,
    resultText: resultText, campsOf: campsOf, jourOf: jourOf, memeMatch: memeMatch, byScore: byScore,
    evaluatePlayer: evaluatePlayer, memeQuestion: memeQuestion, byPlayer: byPlayer,
    lookup: lookup, resultat: resultat, settleBet: settleBet, aggregate: aggregate, clore: clore, finir: finir, corriger: corriger, besoins: besoins, attend: attend,
    matchDe: matchDe, tarde: tarde, ymd: ymd, run: run
  };
})(window.BK = window.BK || {});
