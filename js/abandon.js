/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — abandon, disqualification, forfait au tennis (BK.Abandon)

   Un match arrêté avant la fin : ce que devient le pari dépend du bookmaker.
   Presque tous suivent la même règle, écrite dans leurs propres règlements :
   ce qui était déjà joué compte (1er set terminé, ligne de jeux dépassée…), le
   reste est remboursé. Ceux qui s'en écartent sont dans REGLES, avec la page
   d'où vient la règle, lue le 23/12/2026.

   Rien n'est deviné : quand le score ne suffit pas (on ne sait pas qui avait
   gagné le 1er set), juger() le dit et la ligne reste « à vérifier ». La fiche
   du pari donne toujours la règle appliquée, et un geste la corrige.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, M = BK.Markets;
  function SE() { return BK.Settle; }

  /* « Vainqueur du match », le pari le plus courant (gagnant ; rien : remboursé)
       'garantie' : ton joueur passe après le 1er set, pari pris avant le match, circuits ATP et WTA → gagné
       'avant'    : ton joueur passe, pari pris avant le match, hors Challenger et ITF → gagné
       'set'      : dès qu'un set est terminé, le pari compte, gagné ou perdu
     Total de jeux (jeux ; rien : compte si la ligne est déjà dépassée)
       'certain'  : compte aussi si la suite du match y menait forcément (plus de 19,5 jeux à 6-4 4-4)
     Total de sets (sets ; rien : compte dès qu'il est certain, un set partout)
       'finis'    : seuls les sets terminés comptent
       'non'      : toujours remboursé
     seul : true : en dehors du vainqueur et du 1er set, tout est remboursé. */
  var REGLES = {
    // winamax.fr/garantie-abandon, et le règlement (winamax.fr/cgu-paris-sportifs) pour le reste
    winamax: { nom: 'Winamax', gagnant: 'garantie' },
    // betclic.fr/content/rcgnd : « si mathématiquement le nombre de jeux allait nécessairement être atteint »
    betclic: { nom: 'Betclic', jeux: 'certain' },
    // xauth.unibet.fr/fr/document/4/sport/pdf : période terminée, ou valeur seuil atteinte
    unibet: { nom: 'Unibet' },
    // faq.enligne.parionssport.fdj.fr, « Tennis - En cas d'abandon » : tout est annulé, sauf les résultats déjà connus
    parionssport: { nom: 'Parions Sport' },
    // communaute-aide.pmu.fr/questions/1332350 : vainqueur remboursé, 1er set terminé maintenu
    pmu: { nom: 'PMU' },
    // netbet.fr/reglement-des-paris : nombre de sets remboursé si le set en cours n'était pas fini
    netbet: { nom: 'NetBet', sets: 'finis' },
    // vbet.fr/reglement-general-des-paris-sportifs-proposes : total de sets remboursé ; le marché « assurance abandon » est à part
    vbet: { nom: 'Vbet', sets: 'non' },
    // olybet.fr/reglement-des-paris ; france-pari.fr/informations/reglement-des-paris ; support.betsson.fr/hc/fr/articles/11013372922258
    olybet: { nom: 'OlyBet' },
    francepari: { nom: 'France Pari' },
    betsson: { nom: 'Betsson' },
    // stake.com/policies/sportsbook : tout est annulé, sauf ce qui est déjà décidé
    stake: { nom: 'Stake' },
    // pinnacle.com/en/future/betting-rules : un set terminé suffit pour le vainqueur ; jeux, sets et handicaps annulés
    pinnacle: { nom: 'Pinnacle', gagnant: 'set', seul: true },
    // help.bet365.com/s/en/sportsrules/tennis, et sa garantie abandon
    bet365: { nom: 'bet365', gagnant: 'avant', jeux: 'certain' }
  };
  var AUTRES = { psel: 'parionssport', fdj: 'parionssport' };

  /** La règle d'un bookmaker (« Winamax 2 », « ParionsSport en ligne ») ; inconnu : la règle commune, sans nom. */
  function regleDe(book) {
    var n = U.normName(book || '').replace(/[^a-z0-9]/g, ''), k = Object.keys(REGLES).filter(function (x) { return n.indexOf(x) === 0; })[0] ||
      AUTRES[Object.keys(AUTRES).filter(function (x) { return n.indexOf(x) === 0; })[0]];
    return REGLES[k] || {};
  }

  /* ── Lire un score arrêté ─────────────────────────────────────────────── */
  /** Les sets terminés, celui en cours, le nombre de jeux joués. */
  function lire(sc) {
    var l = sc.sets, n = l.length, bon = SE().validSet, fin = n && bon(l[n - 1][0], l[n - 1][1]) ? n : Math.max(0, n - 1), g = [0, 0], jeux = 0;
    l.forEach(function (x, i) { jeux += x[0] + x[1]; if (i < fin) g[x[0] > x[1] ? 0 : 1]++; });
    return {
      finis: l.slice(0, fin), cours: fin < n ? l[n - 1] : [0, 0], g: g, jeux: jeux, tb: sc.tb.slice(0, fin).some(Boolean), vide: !n,
      // Next Gen ATP Finals : trois sets gagnants, de quatre jeux.
      courts: l.slice(0, fin).some(function (x) { return !bon(x[0], x[1]); })
    };
  }
  /** Sets à gagner : 3 dans un tableau de Grand Chelem masculin, ou si le score ou la ligne le montrent. */
  function aGagner(e, mk, o) {
    return o.cinq || e.courts || Math.max(e.g[0], e.g[1]) > 1 || e.finis.length > 2 || (mk.type === 'sets_ou' && mk.line >= 3) || (mk.type === 'sets_hcp' && Math.abs(mk.line) > 2) || mk.n > 3 || mk.set > 3 ? 3 : 2;
  }
  /** Toutes les fins possibles, en sets : à un set partout, [2, 1] et [1, 2]. */
  function fins(g, n) {
    var l = [], i;
    for (i = g[1]; i < n; i++) l.push([n, i]);
    for (i = g[0]; i < n; i++) l.push([i, n]);
    return l;
  }
  function enSets(f) {
    var l = [], i;
    for (i = 0; i < f[0]; i++) l.push([6, 0]);
    for (i = 0; i < f[1]; i++) l.push([0, 6]);
    return { sets: l, tb: [], setsA: f[0], setsB: f[1], complete: true };
  }
  /** Le plus petit nombre de jeux avec lequel ce match pouvait finir. */
  function jeuxMin(e, n) {
    var c = e.cours, g = e.g;
    function finir(a, b) { return b > 5 ? 7 - a : Math.max(6, b + 2) - a; }                 // jeux qu'il manque à celui qui en a a
    function reste(x, y) { return x >= n || y >= n ? 0 : 6 * (n - Math.max(x, y)); }        // puis des sets à 6-0
    return e.jeux + Math.min(finir(c[0], c[1]) + reste(g[0] + 1, g[1]), finir(c[1], c[0]) + reste(g[0], g[1] + 1));
  }

  /* ── Ce que devient la ligne ──────────────────────────────────────────── */
  function ok(gagne, code) { return { res: gagne ? 'won' : 'lost', code: code }; }
  function rendu() { return { res: 'void', code: 'rendu' }; }
  /** Le score ne suffit pas ; manque : 'camp' (qui menait ?), 'score', 'garantie' (ce tournoi est-il couvert ?), 'libre' (marché libre), 'regle' (la règle du bookmaker n'en dit rien), 'serv' (les aces ne sont pas relevés). */
  function rien(manque) { return { res: null, manque: manque }; }

  function vainqueur(passe, mk, e, R, o) {
    if (mk.assur) return ok(passe, 'assurance');
    if (R.gagnant === 'set') return e.vide ? rien('score') : e.finis.length ? ok(passe, 'set') : rendu();
    if (!R.gagnant || !passe || o.live || o.niveau === 'bas') return rendu();
    if (R.gagnant === 'garantie') {
      if (e.vide) return rien('score');
      if (!e.finis.length) return rendu();
    }
    return o.niveau === 'haut' ? ok(true, R.gagnant) : rien('garantie');
  }

  function trancher(mk, sc, passe, R, o) {
    var e = lire(sc), n = aGagner(e, mk, o), seuil, l;
    if (mk.type === 'winner') return vainqueur(mk.side === passe, mk, e, R, o);
    if (mk.type === 'set1') {
      if (e.vide) return rien('score');
      return e.finis.length ? ok((e.finis[0][0] > e.finis[0][1]) === (mk.side === 'A'), 'joue') : rendu();
    }
    // Un 2e set terminé, chez le bookmaker qui ne garde que le vainqueur et le 1er set : sa règle n'en parle pas.
    if (R.seul) return mk.set && e.finis.length >= mk.set ? rien('regle') : rendu();
    if (mk.type === 'games_hcp' || mk.type === 'set_score' || mk.type === 'win_sets' || mk.type === 'win_nil' || mk.type === 'odd_even') return rendu();
    if (e.vide) return rien('score');
    // Un set, les jeux d'un joueur, les deux gagnent un set… : ce qui est joué compte, le reste est remboursé (js/precis.js).
    if (mk.type !== 'sets_exact' && (BK.Precis.est(mk.type) || mk.type === 'res_total')) {
      l = BK.Precis.arrete(mk, e);
      return l === undefined ? rien('regle') : l === null ? rendu() : ok(l, 'joue');
    }
    switch (mk.type) {
      case 'games_ou':
        // Ligne en quart (22,25) : les deux moitiés doivent être passées.
        seuil = mk.line + (Math.abs(Math.round(mk.line * 4)) % 2 ? 0.25 : 0);
        if (e.jeux > seuil) return ok(mk.ou === 'over', 'joue');
        return R.jeux === 'certain' && !e.courts && jeuxMin(e, n) > seuil ? ok(mk.ou === 'over', 'certain') : rendu();
      case 'tiebreak': return e.tb ? ok(mk.yes, 'joue') : rendu();
      case 'sets_ou':
        if (R.sets === 'non') return rendu();
        if (R.sets === 'finis') return e.finis.length > mk.line ? ok(mk.ou === 'over', 'joue') : rendu();
        /* falls through */
      case 'sets_exact':
        if (R.sets) return rendu();
        /* falls through */
      case 'sets_hcp':
      case 'win_a_set':
        // Toutes les fins possibles donnent le même résultat : il est déjà acquis.
        l = fins(e.g, n).map(function (f) { return SE().evaluate(mk, enSets(f)); });
        return l[0] && l.every(function (x) { return x === l[0]; }) ? { res: l[0], code: mk.type === 'win_a_set' ? 'joue' : 'certain' } : rendu();
    }
    return rien('libre');
  }

  /**
   * Ce que devient une ligne quand le match s'est arrêté avant la fin.
   *   r : { sc (score vu de A), winner ('A' | 'B' : celui qui passe), sens (false : on ne sait pas de quel joueur le score est écrit) }
   *   o : { book, live, niveau ('haut' | 'bas' | null), cinq (match en trois sets gagnants) } — contexte()
   * Rend { res, code } ; { res: null, manque } si ça ne suffit pas ; null si le match n'a pas été arrêté.
   */
  function juger(mk, r, o) {
    var sc = r && r.sc, a, b, R;
    if (!sc || !(sc.wo || sc.ret || sc.def)) return null;
    if (sc.wo) return { res: 'void', code: 'forfait' };            // pas joué : tout est remboursé, marché libre compris
    if (!M.valid(mk) || mk.type === 'other') return rien('libre');
    o = o || {}; R = regleDe(o.book);
    // Aces, doubles fautes, breaks : la ligne déjà passée compte, le reste est remboursé. Ils sont toujours vus de A, même quand le score ne dit pas de qui il est.
    if (BK.Precis.service(mk)) {
      a = R.seul || !mk.ou ? null : BK.Precis.arrete(mk, { finis: [], serv: sc.serv });
      return a === undefined ? rien('serv') : a === null ? rendu() : ok(a, 'joue');
    }
    a = trancher(mk, sc, r.winner, R, o);
    if (r.sens !== false) return a;
    b = trancher(mk, SE().swap(sc), r.winner, R, o);
    return a.res === b.res ? a : rien('camp');
  }

  /** Le pari vu par la règle : bookmaker, pari en live, niveau du tournoi. */
  function contexte(s, b) {
    var f = BK.Tournois.fiche(s), m = s.mu || s.ev || {};
    // « ATP et WTA » : un WTA 125 et la Coupe Davis ne sont cités ni d'un côté ni de l'autre.
    var bas = (f.cat === 'C' && f.circuit !== 'WTA') || f.cat === 'I' || f.circuit === 'CH' || f.circuit === 'ITF';
    var haut = /^(G|M|500|250|F)$/.test(f.cat || '') || (!f.cat && f.circuit === 'ATP');
    return {
      book: b && b.bookmaker, live: !!(b && b.isLive), niveau: bas ? 'bas' : haut ? 'haut' : null,
      cinq: f.cat === 'G' && f.circuit === 'ATP' && !m.qualif
    };
  }

  /* ── En clair ─────────────────────────────────────────────────────────── */
  function chez(book) {
    var R = regleDe(book), n = R.nom || (book && book !== 'Autre' ? book : '');
    return { nom: n, connu: !!R.nom };
  }
  /** « Abandon de Faure à 6-3 4-1 », « Forfait avant le match ». nom : celui qui s'arrête, s'il est connu. */
  function quoi(score, nom) {
    var t = String(score || ''), sc = t.replace(/ ?(?:ab\.|disq\.|forfait)$/, '').trim(), de = nom ? (/^[aeiouyàâéèêëîïôöûü]/i.test(nom) ? ' d\'' : ' de ') + nom : '';
    if (/forfait$/.test(t)) return 'Forfait' + de + ' avant le match';
    return (/disq\.$/.test(t) ? 'Disqualification' : 'Abandon') + de + (sc ? ' à ' + sc : '');
  }
  /** Pourquoi la ligne a été réglée comme ça (code : juger().code), à la suite de « Abandon à 6-3 4-1 : ». */
  function raison(code, book) {
    var c = chez(book);
    switch (code) {
      case 'forfait': return 'le pari est remboursé';
      case 'garantie': return 'ton joueur passe après le 1er set, la Garantie Abandon de Winamax le paie gagnant';
      case 'avant': return 'ton joueur passe, ' + c.nom + ' paie les paris pris avant le match';
      case 'set': return 'un set était terminé, chez ' + c.nom + ' le pari compte';
      case 'assurance': return 'avec l\'assurance abandon, le joueur qui passe est gagnant';
      case 'joue': return 'c\'était déjà joué, le pari compte';
      case 'certain': return 'c\'était déjà certain, le pari compte';
      case 'toi': return 'réglé comme tu l\'as dit';
      default: return (c.connu ? 'chez ' + c.nom + ', ' : '') + 'ce qui n\'était pas encore joué est remboursé';
    }
  }
  /** Le bookmaker n'est pas dans la table : la règle appliquée est la plus courante, on le dit. */
  function reserve(code, book) {
    var c = chez(book);
    return code === 'forfait' || code === 'toi' || c.connu ? '' : 'C\'est la règle la plus courante' + (c.nom ? ' : celle de ' + c.nom + ' n\'est pas dans nos fiches' : '') + '.';
  }
  /** « Abandon à 6-3 4-1 : chez Betclic, ce qui n'était pas encore joué est remboursé. » */
  function phrase(score, code, book, nom) {
    return quoi(score, nom) + ' : ' + raison(code, book) + '.' + (reserve(code, book) ? ' ' + reserve(code, book) : '');
  }
  /** Une ligne que la règle ne suffit pas à régler : ce qui manque. futur : le pari n'est pas encore enregistré. */
  function attente(v, futur) {
    var toi = futur ? 'tu le régleras d\'un geste.' : 'règle-le d\'un geste.';
    return quoi(v.score) + '. ' + ({
      camp: 'Le score ne dit pas qui avait gagné le 1er set : ' + toi,
      score: 'On n\'a pas le score au moment de l\'arrêt : ' + toi,
      garantie: 'La garantie de ton bookmaker ne dit pas si elle couvre ce tournoi : regarde ton ticket, ' + (futur ? '' : 'puis ') + toi,
      regle: 'D\'un bookmaker à l\'autre, ce pari est jugé ou remboursé : regarde ton ticket, ' + (futur ? '' : 'puis ') + toi,
      serv: 'On n\'a pas le nombre au moment de l\'arrêt : ' + toi,
      libre: 'Marché libre : ' + toi
    }[v.manque] || 'Regarde ton ticket, ' + (futur ? '' : 'puis ') + toi);
  }

  BK.Abandon = { juger: juger, contexte: contexte, regleDe: regleDe, quoi: quoi, phrase: phrase, attente: attente, _lire: lire, _jeuxMin: jeuxMin };
})(window.BK = window.BK || {});
