/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le programme tous sports (BK.Prog)

   Les matchs des prochains jours avec les cotes moyennes des bookmakers,
   puis le score final, lus sur api/bankroll?programme=1 (serveur MatchUp ;
   cotes et scores de The Odds API, AUCUNE donnée MatchUp : ni analyse, ni
   modèle). Ouvert à tout compte qui a l'accès : abonné Bankroll (5 €/mois,
   39 €/an) ou MatchUp Premium. Sans accès (essai gratuit, visiteur) : pas
   une requête, l'onglet présente l'offre.

   Un pari pris dans le programme garde une PHOTO du match (sel.ev) : sport,
   compétition, équipes, horaire et cotes vues au moment du pari. Ensuite ne
   changent que l'horaire (report, tant que le match n'a pas commencé) et la
   clôture (ev.closing : dernières cotes avant le coup d'envoi, posées une
   fois par le serveur, recopiées une fois ici).

   RÈGLEMENT AU SCORE FINAL (refresh) : seulement quand le score ne peut pas
   mentir sur le marché joué. Sinon la ligne passe « à vérifier », score
   rappelé, et l'abonné tranche d'un geste :
   - football : le score de The Odds API ne dit pas s'il y a eu prolongation.
     Rien de réglé seul quand elle est possible : coupes (Ligue des
     champions, Ligue Europa, Ligue Conférence, Ligue des nations, barrages de
     qualification) de février à août, phases à élimination directe ; ligues
     du 16 mai à fin juillet (barrages de fin de saison) ;
   - rugby : tout se règle sur 80 minutes ; en phase finale (avril à juin,
     Coupe du monde en octobre-novembre) une prolongation est possible :
     rien de réglé seul à moins de 15 points d'écart (20 minutes de
     prolongation ne les font pas) ;
   - hockey : le score final compte la prolongation et les tirs au but. Le
     vainqueur se règle toujours ; les autres marchés (temps réglementaire
     chez les bookmakers français) seulement avec 2 buts d'écart ou plus
     (une prolongation se gagne d'un but, les tirs au but en ajoutent un) ;
   - basket, football américain, baseball : prolongations comprises, comme
     les marchés principaux des bookmakers ; un 1N2 (temps réglementaire) ne
     se règle jamais seul ;
   - tennis : jamais par ce score-ci, qui ne dit rien d'un abandon. Les
     résultats de MatchUp le règlent (js/settle.js), pour tout compte ;
   - MMA, boxe : jamais (décision, arrêt : pas de score) ;
   - marché libre ou incomplet : jamais.

   COTE DE CLÔTURE (CLV) : juste prix SANS MARGE du marché joué, à la même
   ligne : Pinnacle quand il cote le match (1N2 et ses dérivés), sinon la
   moyenne des bookmakers. Calculée à la lecture (fairFor, js/stats.js),
   jamais écrite dans closingOdds : une cote de clôture tapée par l'abonné
   reste la sienne.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, esc = U.esc;
  function SP() { return BK.Sports; }
  function M() { return BK.Markets; }

  /* ── Heure de Paris (celle du programme tennis aussi) ─────────────────── */
  var FMT = null;
  try {
    FMT = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch (_) { FMT = null; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function paris(t) {
    if (FMT && FMT.formatToParts) {
      var p = {};
      FMT.formatToParts(new Date(t)).forEach(function (x) { p[x.type] = x.value; });
      if (p.year && p.month && p.day && p.hour && p.minute) return { jour: p.year + '-' + p.month + '-' + p.day, heure: (p.hour === '24' ? '00' : p.hour) + ':' + p.minute };
    }
    var d = new Date(t);
    return { jour: U.isoLocal(d), heure: pad(d.getHours()) + ':' + pad(d.getMinutes()) };
  }

  /* ── Lecture de la réponse du serveur ─────────────────────────────────── */
  function cote(x) { return typeof x === 'number' && isFinite(x) && x > 1 && x < 1000 ? x : null; }
  function ligne(x) { return typeof x === 'number' && isFinite(x) ? x : null; }
  function trio(t) {
    if (!Array.isArray(t) || t.length !== 3) return null;
    var a = cote(t[0]), b = cote(t[2]);
    return a && b ? [a, cote(t[1]), b] : null;
  }
  /** Relevé de cotes { h2h, tot, hcp, pin, n, src, at } nettoyé, ou null. */
  function cotes(c) {
    if (!c || typeof c !== 'object') return null;
    var tot = c.tot && ligne(c.tot.line) != null && cote(c.tot.over) && cote(c.tot.under) ? { line: c.tot.line, over: c.tot.over, under: c.tot.under } : null;
    var hcp = c.hcp && ligne(c.hcp.line) != null && cote(c.hcp.a) && cote(c.hcp.b) ? { line: c.hcp.line, a: c.hcp.a, b: c.hcp.b } : null;
    var o = { h2h: trio(c.h2h), tot: tot, hcp: hcp, pin: trio(c.pin), n: Number.isInteger(c.n) && c.n >= 0 ? c.n : 0,
      src: c.src === 'fr' ? 'fr' : 'eu', at: typeof c.at === 'string' ? c.at : null };
    return o.h2h || o.tot || o.hcp || o.pin ? o : null;
  }
  function scoreDe(s) {
    return Array.isArray(s) && s.length === 2 && s.every(function (x) { return Number.isInteger(x) && x >= 0; }) ? [s[0], s[1]] : null;
  }

  /** Match du programme, tel que le site s'en sert. null si illisible. */
  function norm(e) {
    if (!e || typeof e.id !== 'string' || !e.id || !e.a || !e.b) return null;
    var t = Date.parse(e.start);
    if (!isFinite(t)) return null;
    var sport = SP().canon(e.sport);
    if (!sport || sport === SP().MULTI) return null;
    var p = paris(t);
    return {
      id: e.id, sport: sport, comp: String(e.comp || '').trim().slice(0, 120) || sport, key: String(e.key || ''),
      start: t, day: p.jour, time: p.heure, a: String(e.a).trim(), b: String(e.b).trim(),
      odds: cotes(e.odds), close: cotes(e.close), done: e.done === true, score: scoreDe(e.score)
    };
  }

  /* ── Chargement ───────────────────────────────────────────────────────── */
  var state = { events: [], byId: {}, at: 0, srvAt: null, error: null, loading: null, locked: true, absent: false, uid: null };
  var TTL = 4 * 60e3;             // le serveur garde sa lecture 60 s, son cron passe toutes les 30 min
  var TTL_ABSENT = 60 * 60e3;     // serveur d'avant le programme : on ne le redemande pas sans cesse

  /** Le compte peut-il lire le programme ? (accès : abonné ou Premium) */
  function ok() { return !!(BK.Auth && BK.Auth.user && BK.Caps && BK.Caps.acces); }

  function indexer() {
    state.byId = {};
    state.events.forEach(function (e) { state.byId[e.id] = e; });
  }
  function vider(locked) {
    state.events = []; state.byId = {}; state.at = 0; state.srvAt = null; state.error = null; state.locked = locked; state.absent = false;
  }

  async function lire(force) {
    var t = BK.Auth ? await BK.Auth.token() : null;
    if (!t) { var e0 = new Error('Session expirée : reconnecte-toi'); e0.status = 401; throw e0; }
    var res;
    try {
      res = await fetch(BK.CONF.SYNC + '?programme=1', {
        headers: { Authorization: 'Bearer ' + t }, cache: force ? 'no-cache' : 'default', credentials: 'omit'
      });
    } catch (net) { var e1 = new Error('Pas de connexion'); e1.status = 0; throw e1; }
    var data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (!res.ok) {
      var e2 = new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
      // 403 sans réponse de l'API : la page d'un pare-feu, pas un abonnement fini.
      e2.status = !data && res.status === 403 ? 0 : res.status;
      throw e2;
    }
    return data;
  }

  async function load(force) {
    if (!ok()) { vider(true); return state; }
    var uid = BK.Auth.user.id;
    if (state.uid !== uid) { vider(false); state.uid = uid; }
    state.locked = false;
    if (!force && state.at && Date.now() - state.at < (state.absent ? TTL_ABSENT : TTL)) return state;
    if (state.loading) return state.loading;
    state.loading = (async function () {
      try {
        var data = await lire(force);
        if (state.uid !== uid) return state;          // compte changé pendant la lecture
        if (!data || !Array.isArray(data.events)) {
          // Serveur d'avant le programme (la même adresse rend les paris) : rien à montrer.
          state.absent = true; state.events = [];
        } else {
          state.absent = false;
          state.events = data.events.map(norm).filter(Boolean).sort(function (x, y) { return x.start - y.start; });
          state.srvAt = typeof data.at === 'string' ? data.at : null;
        }
        indexer();
        state.error = null;
      } catch (e) {
        if (e.status === 403) { vider(true); state.uid = uid; }
        else state.error = e.message || 'Programme indisponible';   // le dernier programme connu reste
      }
      state.at = Date.now();
      return state;
    })();
    try { return await state.loading; } finally { state.loading = null; }
  }
  function invalidate() { state.at = 0; }
  function byId(id) { return state.byId[id] || null; }

  /** Matchs montrés : sans le tennis pour un Premium (il a le programme
   *  MatchUp, avec l'analyse : deux fois le même match prêterait à confusion). */
  function visibles() {
    var sansTennis = !!(BK.Caps && BK.Caps.mu);
    return state.events.filter(function (e) { return !(sansTennis && e.sport === 'Tennis'); });
  }

  /* ── Marchés ──────────────────────────────────────────────────────────── */
  /** 1N2 si le marché a un nul (cotes, sinon sport), vainqueur sinon. */
  function mkH2h(e, side) {
    var h = e.odds && e.odds.h2h;
    var trois = h ? h[1] != null : (e.sport === 'Football' || e.sport === 'Rugby');
    if (trois) return { type: 'res', side: side === 'X' || side === 'B' ? side : 'A' };
    return { type: 'winner', side: side === 'B' ? 'B' : 'A' };
  }
  /** Marché d'une cote touchée dans la liste : m = h2h | tot | hcp. */
  function fromBtn(e, m, side, ou) {
    var c = e && e.odds;
    if (!e) return null;
    if (m === 'tot') return c && c.tot ? { type: 'total', ou: ou === 'under' ? 'under' : 'over', line: c.tot.line } : null;
    if (m === 'hcp') return c && c.hcp ? { type: 'hcp', side: side === 'B' ? 'B' : 'A', line: side === 'B' ? -c.hcp.line || 0 : c.hcp.line } : null;
    return mkH2h(e, side);
  }

  /** Cote d'un marché dans un relevé, telle que les bookmakers l'affichent, ou null. */
  function oddsFor(c, mk) {
    if (!c || !mk) return null;
    var h = c.h2h;
    switch (mk.type) {
      case 'res': return h && h[1] != null ? (mk.side === 'A' ? h[0] : mk.side === 'B' ? h[2] : mk.side === 'X' ? h[1] : null) : null;
      case 'winner': return h && h[1] == null ? (mk.side === 'A' ? h[0] : mk.side === 'B' ? h[2] : null) : null;
      case 'total': return c.tot && mk.line === c.tot.line ? (mk.ou === 'over' ? c.tot.over : mk.ou === 'under' ? c.tot.under : null) : null;
      case 'hcp':
        if (!c.hcp) return null;
        if (mk.side === 'A' && mk.line === c.hcp.line) return c.hcp.a;
        if (mk.side === 'B' && mk.line === -c.hcp.line) return c.hcp.b;
        return null;
      default: return null;
    }
  }

  /** Probabilités sans marge d'un marché [x, nul|null, y]. */
  function probas(t) {
    if (!t) return null;
    var inv = t.map(function (x) { return x ? 1 / x : 0; }), s = inv[0] + inv[1] + inv[2];
    return s > 0 ? inv.map(function (x) { return x / s; }) : null;
  }
  function juste(p, src) { return p > 0 && p < 1 ? { odds: +(1 / p).toFixed(3), src: src } : null; }
  /**
   * Juste prix (sans marge) du marché joué dans un relevé : {odds, src} ou
   * null. 1N2, vainqueur, double chance, remboursé si nul : Pinnacle d'abord
   * (s'il cote le même marché, à 3 issues ou à 2). Plus/moins et handicap :
   * la moyenne, à la même ligne seulement.
   */
  function fairFor(c, mk) {
    if (!c || !mk) return null;
    var ref = null, src = null;
    if (c.pin && (!c.h2h || (c.pin[1] == null) === (c.h2h[1] == null))) { ref = c.pin; src = 'pin'; }
    else if (c.h2h) { ref = c.h2h; src = c.src; }
    var p = probas(ref), trois = !!(ref && ref[1] != null);
    switch (mk.type) {
      case 'res': return p && trois ? juste(p[mk.side === 'A' ? 0 : mk.side === 'B' ? 2 : 1], src) : null;
      case 'winner': return p && !trois && (mk.side === 'A' || mk.side === 'B') ? juste(p[mk.side === 'A' ? 0 : 2], src) : null;
      case 'dnb': return p && (mk.side === 'A' || mk.side === 'B') ? juste(p[mk.side === 'A' ? 0 : 2] / (p[0] + p[2]), src) : null;
      case 'dc':
        if (!p || !trois) return null;
        return juste({ '1X': p[0] + p[1], '12': p[0] + p[2], 'X2': p[1] + p[2] }[mk.dc], src);
      case 'total': {
        if (!c.tot || mk.line !== c.tot.line) return null;
        var q = probas([c.tot.over, null, c.tot.under]);
        return juste(mk.ou === 'over' ? q[0] : mk.ou === 'under' ? q[2] : 0, c.src);
      }
      case 'hcp': {
        if (!c.hcp || !((mk.side === 'A' && mk.line === c.hcp.line) || (mk.side === 'B' && mk.line === -c.hcp.line))) return null;
        var q2 = probas([c.hcp.a, null, c.hcp.b]);
        return juste(mk.side === 'A' ? q2[0] : q2[2], c.src);
      }
      default: return null;
    }
  }

  /** Marché vierge d'un type pour un match du programme : ligne du programme. */
  function seed(ev, type, prev) {
    var mk = BK.Form.seedMk(type, prev), c = ev && ev.odds;
    if (type === 'res' && prev && prev.side === 'X') mk.side = 'X';
    if (type === 'total' && c && c.tot) mk.line = c.tot.line;
    if (type === 'hcp' && c && c.hcp) mk.line = mk.side === 'B' ? -c.hcp.line || 0 : c.hcp.line;
    return mk;
  }

  /** Le score du programme suffit-il à régler ce sport ? */
  function auto(sport) { var k = SP().kind(sport); return k === 'buts' || k === 'points'; }
  /** Cette ligne se règlera-t-elle toute seule au score final ? (tennis : js/settle.js, tout compte connecté) */
  function regleSeul(sel) {
    if (!sel || !sel.ev || !M().valid(sel.mk) || M().surJoueur(sel.mk)) return false;
    return auto(sel.ev.sport) || (BK.Caps.autoSettle && !!BK.Settle.matchDe(sel));
  }

  /* ── Photo du match et ligne de ticket ────────────────────────────────── */
  function snapshot(e, t) {
    return { id: e.id, sport: e.sport, comp: e.comp, key: e.key, start: e.start, day: e.day, time: e.time,
      a: e.a, b: e.b, odds: e.odds || null, at: new Date(t || Date.now()).toISOString(), closing: null };
  }
  /** Ligne de ticket : cote du programme, sauf match commencé (pari en live :
   *  la cote d'avant-match ne vaut plus, l'abonné tape la sienne). */
  function legFromEvent(e, mk, now) {
    var t = now || Date.now(), m = mk || mkH2h(e, 'A');
    var o = e.start > t ? oddsFor(e.odds, m) : null;
    return { ev: snapshot(e, t), mk: m, odds: o, oddsAuto: o, result: 'pending' };
  }
  /** « PSG », « Match nul », « Plus de 2,5 buts » : le choix, en clair. */
  function libelle(e, mk) { return M().describe(mk, e.a, e.b, e.sport).pick; }

  /** Champ du marché changé dans le ticket : 'render' (redessiner la ligne),
   *  'odds' (la cote seule) ou null. La cote suit le marché tant que
   *  l'abonné n'a pas tapé la sienne. */
  function onField(s, f) {
    if (!s || !s.ev) return null;
    var c = s.ev.odds, mk = s.mk || {}, nom = mk.player;
    if (f === 'type') {
      s.mk = mk = seed(s.ev, mk.type, s.mkAvant || mk);
      if (M().surJoueur(mk)) mk.player = nom || s.joueur || '';
    }
    if (f === 'side' && mk.type === 'hcp' && c && c.hcp && mk.line != null) {
      // Changement de camp sur la ligne du programme : la ligne de l'autre camp.
      if (mk.side === 'B' && mk.line === c.hcp.line) mk.line = -c.hcp.line || 0;
      else if (mk.side === 'A' && mk.line === -c.hcp.line) mk.line = c.hcp.line;
    }
    var libre = s.odds == null || s.odds === s.oddsAuto;
    var live = s.ev.start <= Date.now() && !(s.ev.at && Date.parse(s.ev.at) < s.ev.start);
    if (libre && !live) { s.odds = oddsFor(c, mk); s.oddsAuto = s.odds; }
    s.mkAvant = Object.assign({}, s.mk);
    return f === 'line' ? 'odds' : 'render';
  }

  function readLeg(row, s, get) {
    var t = get('type') || (s.mk && s.mk.type) || 'res', pv = s.mk || {}, nd = M().NEEDS[t] || [], mk = { type: t };
    if (!s.mkAvant) s.mkAvant = Object.assign({}, pv);
    if (t === 'other') { s.mk = mk; s.market = get('market') || ''; return s; }
    if (nd.indexOf('side') !== -1 || nd.indexOf('side3') !== -1) mk.side = get('side') || pv.side || 'A';
    if (nd.indexOf('ou') !== -1) mk.ou = get('ou') || pv.ou || 'over';
    if (nd.indexOf('line') !== -1 || nd.indexOf('iline') !== -1) { var l = U.num(get('line')); if (l != null) mk.line = l; }
    if (nd.indexOf('score') !== -1) mk.score = get('score') || pv.score || '2-0';
    if (nd.indexOf('gscore') !== -1) mk.score = String(get('gscore') || '').replace(/\s/g, '').replace(/[:–]/, '-');
    if (nd.indexOf('yes') !== -1) mk.yes = get('yes') !== '0';
    if (nd.indexOf('dc') !== -1) mk.dc = get('dc') || pv.dc || '1X';
    if (nd.indexOf('par') !== -1) mk.par = get('par') || pv.par || 'even';
    BK.Form.lireJoueur(mk, s, get);
    s.mk = mk;
    return s;
  }

  /** Ce qui se passera au règlement, sous la ligne du ticket. */
  function autoLine(sel) {
    var ev = sel.ev, mk = sel.mk, k = SP().kind(ev.sport);
    if (!mk || mk.type === 'other') return '<div class="leg-auto">✍️ Marché libre : tu le régleras d\'un geste après le match (le score te sera rappelé)</div>';
    if (M().surJoueur(mk)) return BK.Form.autoJoueur(mk);
    if (!M().valid(mk)) return '<div class="leg-auto warn">Complète le marché pour le réglage automatique</div>';
    if (!regleSeul(sel)) return '<div class="leg-auto">Tu le règles d\'un geste après le match : ' + (k === 'tennis' ? 'tu tapes le score' : 'tu dis qui a gagné') + '</div>';
    if (ev.sport === 'Hockey' && mk.type !== 'winner') return '<div class="leg-auto ok">✓ Réglé automatiquement au score final (prolongation : tu confirmes d\'un geste)</div>';
    if (SP().kind(ev.sport) === 'points' && mk.type === 'res') return '<div class="leg-auto">1N2 au temps réglementaire : tu confirmes d\'un geste après le match</div>';
    return '<div class="leg-auto ok">✓ Réglé automatiquement au score final</div>';
  }

  /** La cote prise face au marché, au moment du pari (photo du match). */
  function chips(sel) {
    var ev = sel.ev, mk = sel.mk, c = ev && ev.odds;
    if (!c || !mk || !M().valid(mk)) return '';
    var out = [], o = U.num(sel.odds), moy = oddsFor(c, mk), f = fairFor(c, mk);
    // n : bookmakers du 1N2 (le serveur ne compte que celui-là).
    var n = (mk.type === 'res' || mk.type === 'winner') && c.n > 1 ? c.n : 0;
    if (moy) out.push('<span class="chip">Cote moyenne ' + U.odds(moy) + (n ? ' · ' + n + ' bookmakers' : '') + '</span>');
    if (f) {
      out.push('<span class="chip" title="Cote sans la marge du bookmaker : la probabilité du marché, en cote.">Juste prix ' + (f.src === 'pin' ? 'Pinnacle ' : '') + U.odds(f.odds) + '</span>');
      if (o > 1) {
        var r = (o / f.odds - 1) * 100;
        if (Math.abs(r) >= 0.5) out.push('<span class="chip ' + (r > 0 ? 'c-pos' : 'c-neg') + '" title="Au-dessus du juste prix, ta cote paie plus que la probabilité du marché.">Ta cote ' + U.pct(r) + ' vs juste prix</span>');
      }
    }
    return out.join('');
  }

  function typesOf(sport, cur) {
    var l = M().typesFor(sport);
    if (cur && !l.some(function (t) { return t[0] === cur; })) l.unshift([cur, M().label(cur, sport)]);
    return l;
  }

  /** Ligne de ticket d'un match du programme (appelée par BK.Form). */
  function legHTML(sel, i, ctx) {
    var ev = sel.ev, sport = SP().canon(ev.sport) || 'Autre', I = SP().info(sport);
    var mk = sel.mk || mkH2h(ev, 'A'), F = BK.Form;
    sel.mk = mk;
    var meta = [ev.comp, F.when(ev)].filter(Boolean).join(' · ');
    return '<div class="leg linked ev" data-i="' + i + '">' +
      '<div class="leg-top"><span class="leg-meta">' + I.icon + ' ' + esc(meta) + '</span>' +
      '<span class="pill pill-prog">' + esc(sport) + '</span>' +
      '<button type="button" class="leg-x" data-act="leg-del" aria-label="Retirer cette ligne"><svg class="i" aria-hidden="true"><use href="#i-x"/></svg></button></div>' +
      '<div class="leg-title">' + esc(ev.a) + ' <span class="vs">–</span> ' + esc(ev.b) + '</div>' +
      '<div class="leg-grid">' +
      F.marcheHTML(typesOf(sport, mk.type), mk, I) +
      (mk.type === 'other'
        ? '<label class="f wide"><span>Libellé du pari</span><input data-f="market" value="' + esc(sel.market && sel.market !== M().LABEL.other ? sel.market : '') + '" placeholder="Corners : plus de 9,5" autocomplete="off"></label>'
        : F.mkFields(mk, I, ev.a, ev.b, ctx, i)) +
      '<label class="f odds"><span>Cote</span><input data-f="odds" inputmode="decimal" value="' + esc(sel.odds == null ? '' : String(sel.odds).replace('.', ',')) + '" placeholder="ta cote"></label>' +
      '</div><div class="leg-ctx">' + chips(sel) + '</div>' + autoLine(sel) + '</div>';
  }

  /* ── La liste (vue « Ajouter ») ───────────────────────────────────────── */
  function bouton(e, m, side, ou, label, odd, title) {
    return '<button class="ob ob-s" data-act="tpick" data-id="' + esc(e.id) + '" data-m="' + m + '"' +
      (side ? ' data-side="' + side + '"' : '') + (ou ? ' data-ou="' + ou + '"' : '') + ' title="' + esc(title) + '">' +
      '<span class="ob-n">' + esc(label) + '</span>' +
      (odd ? '<span class="ob-o mono">' + U.odds(odd) + '</span>' : '<span class="ob-o ob-pick">＋</span>') + '</button>';
  }
  /** Une ligne de match : le 1N2 (ou les deux camps), puis plus/moins et handicap. */
  function rowHTML(e, now) {
    var started = e.start <= now, c = (!started && e.odds) || {}, h = c.h2h, I = SP().info(e.sport);
    var trois = e.odds && e.odds.h2h ? e.odds.h2h[1] != null : (e.sport === 'Football' || e.sport === 'Rugby');
    var noms = I.kind === 'tennis' || I.kind === 'duel';
    var A = noms ? e.a : '1', B = noms ? e.b : '2';
    var g = bouton(e, 'h2h', 'A', '', A, h && h[0], e.a + (trois ? ' gagne (temps réglementaire)' : ' gagne')) +
      (trois ? bouton(e, 'h2h', 'X', '', 'N', h && h[1], 'Match nul') : '') +
      bouton(e, 'h2h', 'B', '', B, h && h[2], e.b + (trois ? ' gagne (temps réglementaire)' : ' gagne'));
    var plus = '';
    if (c.tot) {
      var l = String(c.tot.line).replace('.', ','), u = SP().unit(e.sport, c.tot.line);
      plus += bouton(e, 'tot', '', 'over', 'Plus ' + l, c.tot.over, 'Plus de ' + l + ' ' + u) +
        bouton(e, 'tot', '', 'under', 'Moins ' + l, c.tot.under, 'Moins de ' + l + ' ' + u);
    }
    if (c.hcp) {
      plus += bouton(e, 'hcp', 'A', '', (noms ? e.a : '1') + ' ' + M().signed(c.hcp.line), c.hcp.a, 'Handicap ' + e.a + ' ' + M().signed(c.hcp.line)) +
        bouton(e, 'hcp', 'B', '', (noms ? e.b : '2') + ' ' + M().signed(-c.hcp.line || 0), c.hcp.b, 'Handicap ' + e.b + ' ' + M().signed(-c.hcp.line || 0));
    }
    return '<div class="mrow ev' + (started ? ' started' : '') + '">' +
      '<div class="mtime mono">' + esc(e.time || '—') + '<small>' + (started ? 'commencé' : '') + '</small></div>' +
      '<div class="evb"><div class="evt"><span class="evh mono">' + esc(e.time || '') + '</span>' + esc(e.a) + ' <span class="vs">–</span> ' + esc(e.b) + '</div>' +
      '<div class="obs ' + (noms ? 'n2 nm' : trois ? 'n3' : 'n2') + '">' + g + '</div>' +
      (plus ? '<div class="obs mk2">' + plus + '</div>' : '') + '</div></div>';
  }
  /** Matchs groupés par compétition et par jour, dans l'ordre des horaires. */
  function groupsHTML(list, now, jours) {
    var groups = [], byKey = {};
    list.forEach(function (e) {
      var k = e.sport + '|' + e.comp + '|' + e.day;
      if (!byKey[k]) { byKey[k] = { e: e, list: [] }; groups.push(byKey[k]); }
      byKey[k].list.push(e);
    });
    return groups.map(function (g) {
      var e = g.e;
      return '<div class="tgroup"><div class="thead"><span>' + SP().icon(e.sport) + ' ' + esc(e.comp) + '</span>' +
        '<span class="tmeta">' + esc([e.comp === e.sport ? '' : e.sport, jours ? U.fdate(e.day) : ''].filter(Boolean).join(' · ')) + '</span></div>' +
        g.list.map(function (x) { return rowHTML(x, now); }).join('') + '</div>';
    }).join('');
  }

  /** Recherche : tous les mots, dans n'importe quel ordre. */
  function cherche(e, q) {
    if (!q) return true;
    var t = U.normName(e.a + ' ' + e.b + ' ' + e.comp + ' ' + e.sport);
    return q.split(' ').every(function (w) { return t.indexOf(w) !== -1; });
  }

  /* ── Un ticket lu (capture) → son match dans le programme ──────────────── */
  // Noms des bookmakers français → noms du programme (The Odds API).
  var SURNOMS = {
    psg: 'paris saint germain', om: 'marseille', ol: 'lyon', losc: 'lille', asse: 'saint etienne', ogcn: 'nice', 'ogc nice': 'nice',
    'stade rennais': 'rennes', 'stade toulousain': 'toulouse', 'stade rochelais': 'la rochelle', 'section paloise': 'pau',
    'aviron bayonnais': 'bayonne', barca: 'barcelona', 'fc barcelone': 'barcelona', naples: 'napoli', 'ssc naples': 'napoli',
    rome: 'roma', 'as rome': 'roma', 'lazio rome': 'lazio', juve: 'juventus', inter: 'inter milan', milan: 'ac milan', 'milan ac': 'ac milan',
    bvb: 'borussia dortmund', dortmund: 'borussia dortmund', wolves: 'wolverhampton wanderers', munich: 'bayern munich',
    'bayern munchen': 'bayern munich', 'betis seville': 'real betis', 'sporting portugal': 'sporting lisbon', 'sporting cp': 'sporting lisbon',
    'sporting lisbonne': 'sporting lisbon', 'benfica lisbonne': 'benfica', 'celtic glasgow': 'celtic', 'rangers glasgow': 'rangers',
    'etoile rouge belgrade': 'crvena zvezda', 'pays bas': 'netherlands', 'pays de galles': 'wales', 'irlande du nord': 'northern ireland',
    'republique tcheque': 'czech republic', tchequie: 'czech republic', 'etats unis': 'usa', 'coree du sud': 'south korea'
  };
  // Mot à mot : abréviations, villes et pays en français.
  var MOT = { st: 'saint', ste: 'sainte', utd: 'united', man: 'manchester', atl: 'atletico', ny: 'new york', nouvelle: 'new',
    francfort: 'frankfurt', cologne: 'koln', mayence: 'mainz', fribourg: 'freiburg', hambourg: 'hamburger', breme: 'bremen',
    turin: 'torino', florence: 'fiorentina', genes: 'genoa', bruges: 'brugge',
    allemagne: 'germany', angleterre: 'england', espagne: 'spain', italie: 'italy', belgique: 'belgium', croatie: 'croatia',
    suisse: 'switzerland', autriche: 'austria', pologne: 'poland', danemark: 'denmark', suede: 'sweden', norvege: 'norway',
    ecosse: 'scotland', irlande: 'ireland', grece: 'greece', turquie: 'turkey', serbie: 'serbia', hongrie: 'hungary',
    roumanie: 'romania', slovaquie: 'slovakia', slovenie: 'slovenia', islande: 'iceland', finlande: 'finland', georgie: 'georgia',
    albanie: 'albania', bresil: 'brazil', argentine: 'argentina', maroc: 'morocco', algerie: 'algeria', tunisie: 'tunisia',
    japon: 'japan', mexique: 'mexico', colombie: 'colombia', cameroun: 'cameroon', egypte: 'egypt' };
  var VIDES = { fc: 1, cf: 1, sc: 1, afc: 1, cfc: 1, fk: 1, sk: 1, sv: 1, ss: 1, ssc: 1, as: 1, rc: 1, us: 1, cd: 1, ud: 1, sd: 1,
    de: 1, du: 1, des: 1, le: 1, les: 1, the: 1, club: 1, calcio: 1 };
  /** Le nom complet d'un surnom de club (« psg » → « paris saint germain »), ou le même. */
  function surnom(n) { return Object.prototype.hasOwnProperty.call(SURNOMS, n) ? SURNOMS[n] : n; }
  /** Les clubs de la liste publique (js/noms.js) qui portent ce nom, « FC », « AS »… en trop compris (« Toulouse FC »). */
  function clubs(nom) {
    var l = BK.Noms.connus(nom);
    if (!l.length) l = BK.Noms.connus(U.normName(nom).split(' ').filter(function (x) { return !VIDES[x]; }).join(' '));
    return l.filter(function (q) { return q.genre === 'camp'; });
  }
  var lus = Object.create(null), nLus = 0;
  function mots(nom) {
    if (lus[nom]) return lus[nom];
    var n = surnom(U.normName(nom));
    var tous = [];
    n.split(' ').forEach(function (w) {
      if (w) (MOT[w] || w).split(' ').forEach(function (x) { if (x.length > 1) tous.push(x); });
    });
    if (++nLus > 3000) { lus = Object.create(null); nLus = 0; }                        // la saisie express relit les mêmes noms à chaque lettre
    return (lus[nom] = { u: tous.filter(function (x) { return !VIDES[x]; }), t: tous, k: clubs(nom) });
  }
  /** Deux mots du même nom : égaux, l'un début de l'autre (lyon / lyonnais),
   *  l'un dans l'autre (gladbach), ou même racine (seville / sevilla). seul : a
   *  est tout le nom ; un mot plus court de l'autre n'en est pas l'abrégé
   *  (Villarreal et Aston « Villa », Hambourg et West « Ham »). */
  function memeMot(a, b, seul) {
    if (a === b) return true;
    var c = a.length <= b.length ? a : b, l = c === a ? b : a;
    if (c.length >= 3 && l.indexOf(c) === 0 && !(seul && c === b)) return true;
    if (c.length >= 8 && l.indexOf(c) !== -1) return true;                               // « Angers » n'est pas dans « Rangers »
    var k = 0;
    while (k < c.length && c[k] === l[k]) k++;
    return k >= 5 && l.length - k <= 2 && c.length - k <= 2 && l.length + c.length - 2 * k <= 3;     // germain / germany : non
  }
  /** « sg » = Saint-Germain, « la » = Los Angeles : initiales de mots qui se suivent. */
  function initiales(t, toks) {
    if (t.length < 2 || t.length > 4) return false;
    for (var i = 0; i + t.length <= toks.length; i++) {
      var s = '';
      for (var j = 0; j < t.length; j++) s += toks[i + j][0];
      if (s === t) return true;
    }
    return false;
  }
  /** Même camp : chaque mot du nom le plus court se retrouve dans l'autre. */
  function memeCamp(t, n) {
    var A = mots(t), B = mots(n);
    // Deux clubs connus (js/noms.js) d'un même sport : le même (« UBB »), ou non (« Real » n'est pas la Real Sociedad, Kiel n'est pas Kielce).
    if (A.k.some(function (x) { return B.k.indexOf(x) !== -1; })) return true;
    if (A.k.some(function (x) { return B.k.some(function (y) { return x.sport === y.sport; }); })) return false;
    if (!A.u.length || !B.u.length) return false;
    var court = A.u.length <= B.u.length ? A : B, long = court === A ? B : A;
    // « Paris FC » n'est pas « Paris Saint-Germain » : un nom ramené à un mot
    // en perdant son « FC », « AS »… ne suffit pas face à un nom de plusieurs
    // mots qui ne l'a pas.
    if (court.u.length === 1 && long.u.length >= 2 && court.t.some(function (x) { return VIDES[x] && long.t.indexOf(x) === -1; })) return false;
    return court.u.every(function (x) { return long.u.some(function (y) { return memeMot(x, y, court.u.length === 1 && long.u.length > 1); }) || initiales(x, long.u); });
  }
  // « France Espoirs » n'est pas la France, « Barcelone B » n'est pas Barcelone.
  var A_PART = /\b(?:u ?\d\d|espoirs?|femmes?|feminines?|feminins?|women|ladies|dames|jeunes|reserve|b|ii)\b/;
  /**
   * Les écritures d'une même équipe réunies : {nom normalisé: {k, nom}}. « PSG »,
   * « Paris SG » et « Paris Saint-Germain » ne font qu'une ; « Manchester », qui
   * peut en être deux, reste à part. nom = l'écriture la plus fréquente.
   */
  function nomsEquipes(noms) {
    var m = {}, chefs = [], out = {};
    noms.forEach(function (nom) {
      var n = U.normName(nom); if (!n) return;
      var x = m[n] || (m[n] = { n: n, vus: {}, p: mots(nom).u.join('').length });
      x.vus[nom] = (x.vus[nom] || 0) + 1;
    });
    Object.keys(m).map(function (n) { return m[n]; }).sort(function (a, b) { return b.p - a.p || (a.n < b.n ? -1 : 1); }).forEach(function (x) {
      var l = chefs.filter(function (c) { return (A_PART.exec(x.n) || [''])[0] === (A_PART.exec(c.n) || [''])[0] && memeCamp(x.n, c.n); });
      if (l.length !== 1) { chefs.push(x); x.c = x; return; }
      x.c = l[0];
      Object.keys(x.vus).forEach(function (v) { l[0].vus[v] = (l[0].vus[v] || 0) + x.vus[v]; });
    });
    Object.keys(m).forEach(function (n) { var c = m[n].c; out[n] = { k: c.n, nom: Object.keys(c.vus).sort(function (a, b) { return c.vus[b] - c.vus[a]; })[0] }; });
    return out;
  }
  /**
   * Le match du programme d'une affiche lue sur un ticket (« PSG - OM »).
   * o : {sport, day (jour lu sur le ticket), fini (ticket déjà réglé), now}.
   * Renvoie {e, swapped} ou null : rien de sûr (deux matchs possibles sans
   * date pour trancher, sport lu différent…) → la ligne reste libre.
   */
  function matchText(event, o) {
    o = o || {};
    var camps = SP().sides(event);
    if (!camps) return null;
    var t = o.now || Date.now(), sp = SP().canon(o.sport), out = [];
    visibles().forEach(function (e) {
      // Sport lu sur le ticket : le même (« Tennis » deviné d'après deux noms de personnes peut être un combat).
      if (sp && sp !== e.sport && !(sp === 'Tennis' && SP().info(e.sport).kind === 'duel')) return;
      var direct = memeCamp(camps[0], e.a) && memeCamp(camps[1], e.b);
      var inverse = !direct && memeCamp(camps[0], e.b) && memeCamp(camps[1], e.a);
      if (!direct && !inverse) return;
      var note = (o.day && e.day === o.day ? 4 : 0) + (direct ? 2 : 0) + ((o.fini ? e.done : e.start > t) ? 1 : 0);
      out.push({ e: e, swapped: inverse, note: note, d: Math.abs(e.start - t) });
    });
    if (!out.length) return null;
    out.sort(function (x, y) { return y.note - x.note || x.d - y.d; });
    if (out.length > 1 && out[1].note === out[0].note) return null;     // deux matchs possibles : on ne choisit pas
    return { e: out[0].e, swapped: out[0].swapped };
  }
  /** Même camp, et la même équipe du club : « Lyon Féminines » n'est pas Lyon. */
  function memeEquipe(t, n) {
    return memeCamp(t, n) && (A_PART.exec(U.normName(t)) || [''])[0] === (A_PART.exec(U.normName(n)) || [''])[0];
  }
  /** Tous les matchs du programme entre ces deux camps (b absent : ceux de a) : [{e, swapped}]. Pour js/liens.js, qui choisit, ou non. */
  function candidats(a, b, sport) {
    var l = [];
    state.events.forEach(function (e) {
      if (e.sport !== sport) return;
      var d = memeEquipe(a, e.a) && (!b || memeEquipe(b, e.b)), i = memeEquipe(a, e.b) && (!b || memeEquipe(b, e.a));
      if (d !== i) l.push({ e: e, swapped: i });
    });
    return l;
  }
  /** Ce nom peut-il désigner plusieurs équipes (« Manchester », « Los Angeles ») ? D'après le programme et les clubs connus. */
  function plusieurs(nom, sport) {
    var l = [];
    function voir(n) { if (memeEquipe(nom, n) && !l.some(function (x) { return memeEquipe(x, n); })) l.push(n); }
    state.events.forEach(function (e) { if (e.sport === sport) { voir(e.a); voir(e.b); } });
    BK.Noms.publics().forEach(function (p) { if (p.sport === sport && p.genre === 'camp') voir(p.nom); });
    return l.length > 1;
  }

  /* ── Choix d'un match (ticket, saisie à la main, modification) ────────── */
  function picker(cb, sel) {
    // En feuille, par-dessus : « Modifier un pari » est lui-même une fenêtre, sa saisie doit rester.
    var body = BK.UI.feuille('Choisir un match du programme', '<input class="fin" data-z="pq" placeholder="Équipe, joueur ou compétition…" autocomplete="off">' +
      '<div data-z="pl" class="plist pick-list"></div>');
    var inp = body.querySelector('[data-z=pq]'), ll = body.querySelector('[data-z=pl]');
    var camps = sel && SP().sides(sel.event);
    inp.value = camps ? camps[0] : sel && sel.event ? String(sel.event) : '';
    function draw() {
      if (!state.at) { ll.innerHTML = '<div class="emptyline"><span class="spin"></span> Chargement du programme…</div>'; return; }
      if (state.absent || state.locked) { ll.innerHTML = '<div class="emptyline">Le programme tous sports n\'est pas disponible pour le moment.</div>'; return; }
      var q = U.normName(inp.value), now = Date.now();
      var evs = visibles().filter(function (e) { return !e.done && cherche(e, q); }).slice(0, 40);
      ll.innerHTML = evs.length ? evs.map(function (e) {
        var meta = [e.comp, U.fdate(e.day)].join(' · ');
        return '<div class="tgroup"><div class="thead"><span>' + SP().icon(e.sport) + ' ' + esc(meta) + '</span></div>' + rowHTML(e, now) + '</div>';
      }).join('') : '<div class="emptyline">Aucun match du programme ne correspond. Le programme couvre les 4 prochains jours.</div>';
    }
    inp.addEventListener('input', draw);
    ll.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act=tpick]');
      if (!b) return;
      ev.stopPropagation();
      var e = byId(b.dataset.id), mk = e && fromBtn(e, b.dataset.m, b.dataset.side, b.dataset.ou);
      if (e && mk) { BK.UI.fermerFeuille(); cb(e, mk); }
    });
    load().then(draw, draw);
    draw();
    setTimeout(function () { if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) inp.focus(); }, 30);
  }

  /* ── Mise à jour des paris en attente ─────────────────────────────────── */
  var LIGUES = {
    soccer_france_ligue_one: 1, soccer_france_ligue_two: 1, soccer_epl: 1, soccer_spain_la_liga: 1, soccer_italy_serie_a: 1,
    soccer_germany_bundesliga: 1, soccer_portugal_primeira_liga: 1, soccer_netherlands_eredivisie: 1, soccer_belgium_first_div: 1
  };
  /** Le score final peut-il ne pas être celui du marché joué ? */
  function douteux(ev, mk, r) {
    var md = String(ev.day || '').slice(5);           // « 12-21 »
    if (ev.sport === 'Football') return LIGUES[ev.key] ? md >= '05-16' && md <= '07-31' : md >= '02-01' && md <= '08-31';
    if (ev.sport === 'Rugby') return ['04', '05', '06', '10', '11'].indexOf(md.slice(0, 2)) !== -1 && Math.abs(r.a - r.b) < 15;
    if (ev.sport === 'Hockey') return mk.type !== 'winner' && Math.abs(r.a - r.b) < 2;
    if (SP().kind(ev.sport) === 'points') return mk.type === 'res';
    return false;
  }

  /**
   * Horaires (report), clôtures et règlement au score final des paris en
   * attente. Renvoie [{id, patch, regle, revue}] ; rien n'est écrit ici.
   */
  function refresh(bets, now) {
    var t = now || Date.now(), out = [];
    (bets || []).forEach(function (b) {
      if (!b || b.status !== 'pending' || b.manualLock) return;
      var touche = false, revue = false, dernier = null, avant = null, apres = null;
      var sels = (b.selections || []).map(function (s, k) {
        if (!s || !s.ev || !s.ev.id || (s.result && s.result !== 'pending')) return s;
        var e = state.byId[s.ev.id];
        if (!e) return s;
        var ev = Object.assign({}, s.ev), x = null;
        var copie = function () { if (!x) x = Object.assign({}, s); x.ev = ev; return x; };
        if (!e.done && e.start > t && e.start !== ev.start) {
          if (k === 0) { avant = ev.day; apres = e.day; }
          ev.start = e.start; ev.day = e.day; ev.time = e.time; copie();
        }
        if (e.close && !ev.closing) { ev.closing = e.close; copie(); }
        if (e.done && e.score && auto(ev.sport || e.sport)) {
          var r = { a: e.score[0], b: e.score[1] };
          // Même match, camps dans l'autre sens (nom d'équipe changé) : score retourné.
          if (U.normName(ev.a) === U.normName(e.b) && U.normName(ev.b) === U.normName(e.a)) r = { a: r.b, b: r.a };
          var txt = ev.a + ' ' + r.a + '-' + r.b + ' ' + ev.b, sport = SP().canon(ev.sport) || e.sport;
          var res = null, rv = null;
          if (!s.mk || !M().valid(s.mk)) rv = { reason: 'libre', score: txt };
          else if (M().surJoueur(s.mk)) rv = { reason: 'joueur', score: txt };
          else if (douteux({ sport: sport, key: ev.key || e.key, day: e.day }, s.mk, r)) rv = { reason: 'prol', score: txt };
          else if (!(res = BK.Settle.evaluateTeam(s.mk, r, sport))) rv = { reason: 'prol', score: txt };
          if (res) {
            var y = copie();
            y.result = res;
            y.settle = { by: 'prog', at: new Date(t).toISOString(), score: txt, date: e.day };
            delete y.review;
            if (!dernier || e.day > dernier) dernier = e.day;
          } else if (JSON.stringify(s.review || null) !== JSON.stringify(rv)) {
            copie().review = rv;
            revue = true;
          }
        }
        if (x) touche = true;
        return x || s;
      });
      if (!touche) return;
      var patch = { selections: sels };
      if (apres && b.eventDate === avant) patch.eventDate = apres;
      var agg = BK.Settle.aggregate(b, sels);
      if (agg) Object.assign(patch, BK.Settle.clore(agg, dernier, t));
      out.push({ id: b.id, patch: patch, regle: !!agg, revue: revue });
    });
    return out;
  }

  /** Le pari attend-il quelque chose du programme ? (règlement, clôture, horaire) */
  function attend(b) {
    // « mt: » : retrouvé dans les résultats du tennis (js/liens.js), le programme n'en sait rien.
    return !!b && b.status === 'pending' && !b.manualLock && (b.selections || []).some(function (s) {
      return s.ev && s.ev.id && !/^mt:/.test(s.ev.id) && (!s.result || s.result === 'pending');
    });
  }

  /** Ligne d'attente d'un pari pris dans le programme (tableau de bord). */
  function attente(b, now) {
    var t = now || Date.now();
    var legs = (b.selections || []).filter(function (s) { return s.ev && (!s.result || s.result === 'pending'); });
    if (!legs.length) return null;
    var seul = legs.every(regleSeul);
    var next = legs.filter(function (s) { return s.ev.start > t; }).sort(function (x, y) { return x.ev.start - y.ev.start; })[0];
    if (next) return BK.Form.when(next.ev) + (seul ? ' — réglé automatiquement au score final'
      : legs.some(function (s) { return M().surJoueur(s.mk); }) ? ' — tu le règles d\'un geste après le match' : ' — tu le règles avec le score');
    return seul ? 'En attente du score final (' + (legs.some(function (s) { return !auto(s.ev.sport); }) ? 'mis à jour toutes les 3 h environ)' : 'relevé toutes les heures)') : null;
  }

  BK.Prog = {
    state: state, ok: ok, load: load, invalidate: invalidate, byId: byId, visibles: visibles, norm: norm, paris: paris,
    mkH2h: mkH2h, fromBtn: fromBtn, oddsFor: oddsFor, fairFor: fairFor, seed: seed, auto: auto, regleSeul: regleSeul,
    snapshot: snapshot, legFromEvent: legFromEvent, libelle: libelle, onField: onField, readLeg: readLeg,
    autoLine: autoLine, chips: chips, legHTML: legHTML, rowHTML: rowHTML, groupsHTML: groupsHTML, cherche: cherche,
    picker: picker, douteux: douteux, refresh: refresh, attend: attend, attente: attente,
    matchText: matchText, candidats: candidats, plusieurs: plusieurs, memeCamp: memeCamp, surnom: surnom, nomsEquipes: nomsEquipes
  };
})(window.BK = window.BK || {});
