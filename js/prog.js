/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le programme tous sports (BK.Prog)

   Les matchs à venir, puis leur score final. Deux sources, réunies par tous() :
   1. LES RÉSULTATS (js/resultats.js), gratuits, pour tout compte connecté : tous
      les matchs du monde de neuf sports, sans cotes. Ce sont eux qui règlent les
      paris (« as:football:1234 »). Choisir un match dans la liste d'aujourd'hui
      et de demain est réservé aux comptes qui ont l'accès (abonné Bankroll ou
      MatchUp Premium) ; un match écrit à la main est retrouvé pour tous
      (js/liens.js).
   2. LES COTES, lues sur api/bankroll?programme=1 (serveur MatchUp ; The Odds
      API, offre payante) : cotes moyennes des bookmakers, clôture, score final.
      Accès requis. Tant que cette source n'est pas ouverte, elle est vide.
   Le même match dans les deux n'est montré qu'une fois : celui des résultats,
   avec les cotes de l'autre. AUCUNE donnée MatchUp ici : ni analyse, ni modèle.

   Un pari pris dans le programme garde une PHOTO du match (sel.ev) : sport,
   compétition, équipes, horaire et cotes vues au moment du pari. Ensuite ne
   changent que l'horaire (report, tant que le match n'a pas commencé) et la
   clôture (ev.closing : dernières cotes avant le coup d'envoi, posées une
   fois par le serveur, recopiées une fois ici).

   RÈGLEMENT (refresh). Un match des résultats est jugé par js/resultats.js, qui
   connaît le temps réglementaire, la mi-temps, les buteurs, les corners… Un
   match qui ne vient que de la source 2 l'est ici, avec son seul score final, et
   seulement quand ce score ne peut pas mentir sur le marché joué. Sinon la ligne
   passe « à vérifier », score rappelé, et l'abonné tranche d'un geste :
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
  function R() { return BK.Resultats; }
  /** Match lu dans les résultats (js/resultats.js), pas dans le programme avec cotes. */
  function deResultats(id) { return /^as:/.test(String(id || '')); }

  /* ── Heure de Paris (celle du programme tennis aussi) ─────────────────── */
  var paris = U.paris;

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
  var state = { events: [], at: 0, srvAt: null, error: null, loading: null, locked: true, absent: false, uid: null };
  var TTL = 4 * 60e3;             // le serveur garde sa lecture 60 s, son cron passe toutes les 30 min
  var TTL_ABSENT = 60 * 60e3;     // serveur d'avant le programme : on ne le redemande pas sans cesse

  /** Le compte peut-il choisir un match dans la liste, et lire les cotes ? (accès : abonné ou Premium) */
  function ok() { return !!(BK.Auth && BK.Auth.user && BK.Caps && BK.Caps.acces); }

  function vider(locked) {
    state.events = []; state.at = 0; state.srvAt = null; state.error = null; state.locked = locked; state.absent = false;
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
        if (!data || !Array.isArray(data.events) || (!data.events.length && !data.at)) {
          // Serveur d'avant le programme (la même adresse rend les paris), ou qui n'a encore jamais rien relevé : rien à montrer.
          state.absent = true; state.events = [];
        } else {
          state.absent = false;
          state.events = data.events.map(norm).filter(Boolean).sort(function (x, y) { return x.start - y.start; });
          state.srvAt = typeof data.at === 'string' ? data.at : null;
        }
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

  /* ── Les deux sources réunies ─────────────────────────────────────────── */
  var CRENEAU = 2 * 3600e3, reunis = null;
  /** Ces cotes, vues de l'autre camp. */
  function retourner(c) {
    var env = function (t) { return t && t.slice().reverse(); };
    return c && Object.assign({}, c, { h2h: env(c.h2h), pin: env(c.pin), hcp: c.hcp && { line: -c.hcp.line || 0, a: c.hcp.b, b: c.hcp.a } });
  }
  /** Tous les matchs connus de ce compte, chacun une fois : { l, ids }. Un match des deux sources garde l'identifiant des résultats et prend les cotes. */
  function tous() {
    var P = ok() ? state.events : [], ouvert = R().ouvert(), cle = R().gen() + '|' + ouvert;
    if (reunis && reunis.cle === cle && reunis.P === P) return reunis;
    var l = ouvert ? R().tous() : [], ids = Object.create(null), par = Object.create(null), seuls;
    l.forEach(function (e) { ids[e.id] = e; });
    if (P.length && l.length) {
      l.forEach(function (e) { var k = e.sport + '|' + Math.floor(e.start / CRENEAU); (par[k] || (par[k] = [])).push(e.id); });
      seuls = P.filter(function (p) {
        var n = Math.floor(p.start / CRENEAU), sens = 0, id = [n - 1, n, n + 1].reduce(function (x, k) { return x.concat(par[p.sport + '|' + k] || []); }, []).filter(function (x) {
          var e = ids[x], d = memeCamp(p.a, e.a) && memeCamp(p.b, e.b), i = !d && memeCamp(p.a, e.b) && memeCamp(p.b, e.a);
          if (d || i) sens = d ? 1 : -1;
          return Math.abs(e.start - p.start) <= CRENEAU && (d || i);
        });
        if (id.length !== 1) return true;
        ids[id[0]] = Object.assign({}, ids[id[0]], { odds: sens > 0 ? p.odds : retourner(p.odds), close: sens > 0 ? p.close : retourner(p.close) });
        return false;
      });
      l = l.map(function (e) { return ids[e.id]; });
    } else seuls = P;
    l = l.concat(seuls);
    if (l.length > seuls.length && seuls.length) l.sort(function (x, y) { return x.start - y.start; });
    // Un pari déjà pris sur un match du programme le retrouve sous son ancien identifiant.
    P.forEach(function (p) { ids[p.id] = p; });
    return (reunis = { cle: cle, P: P, l: l, ids: ids });
  }
  function byId(id) { return tous().ids[id] || null; }
  /** Change dès qu'une des deux sources a répondu, même pour dire non. */
  function gen() { return state.at + '|' + R().gen(); }

  /** Matchs montrés : sans le tennis pour un Premium (il a le programme
   *  MatchUp, avec l'analyse : deux fois le même match prêterait à confusion). */
  function visibles() {
    var sansTennis = !!(BK.Caps && BK.Caps.mu);
    return tous().l.filter(function (e) { return !(sansTennis && e.sport === 'Tennis'); });
  }
  /** Lit la liste d'aujourd'hui et de demain, dans les deux sources. Ne lève jamais : etat() dit ce qu'il en est. */
  function agenda(force) {
    return Promise.all([load(force), ok() ? R().agenda(force).catch(function (e) { console.warn('[bk]', e.message); }) : null]);
  }
  /** Où en est la liste : 'lecture', 'absent' (aucune source ouverte), 'muet' (rien n'a répondu) ou 'pret'. */
  function etat() {
    var suivis = R().suivis().length > 0, lu = suivis && R().agendaLu();
    if (visibles().length) return 'pret';
    if (!state.at || (suivis && !lu && !R().muet())) return 'lecture';
    return lu ? 'pret' : suivis || state.error ? 'muet' : state.absent ? 'absent' : 'pret';
  }
  /** Le site a-t-il des matchs de ce sport ? */
  function couvre(sport) { return R().suit(sport) || visibles().some(function (e) { return e.sport === sport; }); }
  /** Un match qu'on peut encore jouer. */
  function jouable(e) { return !e.done && (!e.st || e.st === 'v' || e.st === 'j'); }
  /** Les compétitions déjà jouées : { « Football|Ligue 1 »: 1 }. */
  function miennes() {
    var m = {};
    BK.Store.state.bets.forEach(function (b) { (b.selections || []).forEach(function (s) { if (s.comp || (s.ev && s.ev.comp)) m[SP().ofSel(s, b) + '|' + (s.ev && s.ev.comp || s.comp)] = 1; }); });
    return m;
  }
  /** Matchs à montrer pour cette recherche (normalisée) ; garde(e) : ceux de l'écran (jour, sport). Sans recherche : les
   *  compétitions qu'on joue ici, pas les mille autres. { l, reste } */
  function aMontrer(q, garde) {
    var l = visibles().filter(function (e) { return jouable(e) && (!garde || garde(e)); }), m = miennes();
    if (q) return { l: l.filter(function (e) { return cherche(e, q); }), reste: 0 };
    var x = l.filter(function (e) { return !deResultats(e.id) || R().connu(e, m); });
    return { l: x, reste: l.length - x.length };
  }

  /* ── Marchés ──────────────────────────────────────────────────────────── */
  /** Ce match se joue-t-il à trois issues ? D'après ses cotes, sinon le marché courant de son sport. */
  function aTrois(e) { var h = e.odds && e.odds.h2h; return h ? h[1] != null : SP().info(e.sport).markets[0] === 'res'; }
  /** 1N2 si le marché a un nul, vainqueur sinon. */
  function mkH2h(e, side) {
    if (aTrois(e)) return { type: 'res', side: side === 'X' || side === 'B' ? side : 'A' };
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
    var mk = BK.Form.seedMk(type, prev, ev && ev.sport), c = ev && ev.odds;
    if (type === 'res' && prev && prev.side === 'X') mk.side = 'X';
    if (type === 'total' && c && c.tot) mk.line = c.tot.line;
    if (type === 'hcp' && c && c.hcp) mk.line = mk.side === 'B' ? -c.hcp.line || 0 : c.hcp.line;
    return mk;
  }

  /** Le score du programme avec cotes suffit-il à régler ce sport ? */
  function auto(sport) { var k = SP().kind(sport); return k === 'buts' || k === 'points'; }
  /** Cette ligne se règlera-t-elle toute seule ? (tennis : js/settle.js, tout compte connecté) */
  function regleSeul(sel) {
    if (!sel || !sel.ev || !M().valid(sel.mk)) return false;
    if (deResultats(sel.ev.id)) return R().promet(sel.ev.sport, sel.mk);
    if (M().surJoueur(sel.mk) || (M().horsScore(sel.mk) && !(BK.Precis.service(sel.mk) && BK.Finaux.detaille()))) return false;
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
      // Le nom est déjà celui de ce marché-là (js/form.js, lireJoueur).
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
    var t = get('type') || (s.mk && s.mk.type) || 'res';
    if (!s.mkAvant) s.mkAvant = Object.assign({}, s.mk);
    s.mk = BK.Form.lireMk(t, get, s);
    if (t === 'other') s.market = get('market') || '';
    return s;
  }

  /** Ce qui se passera au règlement, sous la ligne du ticket. */
  function autoLine(sel) {
    var ev = sel.ev, mk = sel.mk, k = SP().kind(ev.sport);
    var su = mk && mk.type === 'other' ? BK.Form.compris(sel, [ev.a, ev.b], ev.sport, function (x) { return autoLine(Object.assign({}, sel, { mk: x })); }) : null;
    if (su) return su;
    if (!mk || mk.type === 'other') return '<div class="leg-auto">✍️ Marché libre : tu le régleras d\'un geste après le match (le score te sera rappelé)</div>';
    if (M().surJoueur(mk)) return BK.Form.autoJoueur(mk, regleSeul(sel));
    if (!M().valid(mk)) return '<div class="leg-auto warn">Complète le marché pour le réglage automatique</div>';
    if (!regleSeul(sel)) return '<div class="leg-auto">Tu le règles d\'un geste après le match' + (M().horsScore(mk) ? ' (Gagné / Perdu)' : ' : ' + (k === 'tennis' ? 'tu tapes le score' : k === 'duel' ? 'tu dis qui a gagné' : 'tu tapes le score final')) + '</div>';
    if (deResultats(ev.id)) return '<div class="leg-auto ok">✓ Réglé automatiquement ' + (R().source(ev.sport, mk) === 'score' && k !== 'duel' ? 'au score final' : 'après le match') + '</div>';
    if (ev.sport === 'Hockey' && mk.type !== 'winner') return '<div class="leg-auto ok">✓ Réglé automatiquement au score final (prolongation : tu confirmes d\'un geste)</div>';
    if (SP().kind(ev.sport) === 'points' && mk.type === 'res') return '<div class="leg-auto">1N2 au temps réglementaire : tu confirmes d\'un geste après le match</div>';
    return '<div class="leg-auto ok">✓ Réglé automatiquement ' + (M().horsScore(mk) ? 'quelques heures après le match' : 'au score final') + '</div>';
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
      F.marcheHTML(M().typesFor(sport, mk.type), mk, I) +
      (mk.type === 'other'
        ? '<label class="f wide"><span>Libellé du pari</span><input data-f="market" value="' + esc(sel.market && sel.market !== M().LABEL.other ? sel.market : '') + '" placeholder="But avant la 30e minute : oui" autocomplete="off"></label>'
        : F.mkFields(mk, I, ev.a, ev.b, ctx, i)) +
      '<label class="f odds"><span>Cote</span><input data-f="odds" inputmode="decimal" value="' + esc(sel.odds == null ? '' : String(sel.odds).replace('.', ',')) + '" placeholder="ta cote"></label>' +
      (sport === 'Tennis' ? BK.Styles.champs(sel, [ev.a, ev.b]) : '') + '</div><div class="leg-ctx">' + chips(sel) + '</div>' + autoLine(sel) + '</div>';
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
    var trois = aTrois(e);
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
  function groupsHTML(list, now, vue) {
    var groups = [], byKey = {};
    list.forEach(function (e) {
      var k = e.sport + '|' + e.comp + '|' + e.day;
      if (!byKey[k]) { byKey[k] = { e: e, list: [] }; groups.push(byKey[k]); }
      byKey[k].list.push(e);
    });
    return groups.map(function (g) {
      var e = g.e;
      return '<div class="tgroup"><div class="thead"><span>' + SP().icon(e.sport) + ' ' + esc(e.comp) + '</span>' +
        '<span class="tmeta">' + esc([e.comp === e.sport ? '' : e.sport, vue === 'all' ? U.fdate(e.day) : vue === 'today' && e.day !== U.today() ? 'cette nuit' : ''].filter(Boolean).join(' · ')) + '</span></div>' +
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
  // Noms des bookmakers français, et façons d'écrire des deux sources → un seul nom.
  var SURNOMS = {
    psg: 'paris saint germain', om: 'marseille', ol: 'lyon', losc: 'lille', asse: 'saint etienne', ogcn: 'nice', 'ogc nice': 'nice',
    'stade rennais': 'rennes', 'stade toulousain': 'toulouse', 'stade rochelais': 'la rochelle', 'section paloise': 'pau',
    'aviron bayonnais': 'bayonne', barca: 'barcelona', 'fc barcelone': 'barcelona', naples: 'napoli', 'ssc naples': 'napoli',
    rome: 'roma', 'as rome': 'roma', 'lazio rome': 'lazio', juve: 'juventus', inter: 'inter milan', milan: 'ac milan', 'milan ac': 'ac milan',
    bvb: 'borussia dortmund', dortmund: 'borussia dortmund', wolves: 'wolverhampton wanderers', munich: 'bayern munich',
    'bayern munchen': 'bayern munich', 'betis seville': 'real betis', 'sporting portugal': 'sporting lisbon', 'sporting cp': 'sporting lisbon',
    'sporting lisbonne': 'sporting lisbon', 'benfica lisbonne': 'benfica', 'celtic glasgow': 'celtic', 'rangers glasgow': 'rangers',
    'etoile rouge belgrade': 'crvena zvezda', 'la haye': 'ado den haag', 'ado la haye': 'ado den haag', 'sint truiden': 'saint trond', 'st truiden': 'saint trond', 'sint truidense': 'saint trond', ohl: 'oh leuven',
    wba: 'west bromwich', 'sk beveren': 'waasland beveren', 'los angeles fc': 'lafc', nycfc: 'new york city fc', 'vitoria sc': 'vitoria guimaraes', 'ofi heraklion': 'ofi crete', 'hapoel be er sheva': 'hapoel beer sheva', 'kauno zalgiris': 'zalgiris kaunas', 'cs u craiova': 'universitatea craiova',
    erzurumspor: 'erzurum', amedspor: 'amed', 'al feiha': 'al fayha', 'al qadisiyah': 'al qadsiah', 'al qadisiya': 'al qadsiah', trevise: 'benetton trevise', treviso: 'benetton trevise', 'benetton treviso': 'benetton trevise', benetton: 'benetton trevise', 'benetton rugby': 'benetton trevise',
    'utah hockey club': 'utah mammoth', 'utah hc': 'utah mammoth', 'pays bas': 'netherlands', hollande: 'netherlands', 'pays de galles': 'wales', galles: 'wales',
    irlande: 'republic of ireland', ireland: 'republic of ireland', 'republique d irlande': 'republic of ireland', 'rep of ireland': 'republic of ireland', 'irlande du nord': 'northern ireland',
    'republique tcheque': 'czech republic', tchequie: 'czech republic', czechia: 'czech republic', 'etats unis': 'usa', 'united states': 'usa', 'coree du sud': 'south korea', 'korea republic': 'south korea',
    'cote d ivoire': 'ivory coast', 'rd congo': 'congo dr', rdc: 'congo dr', 'republique democratique du congo': 'congo dr', 'dr congo': 'congo dr', 'cap vert': 'cape verde', 'cape verde islands': 'cape verde',
    'macedoine du nord': 'macedonia', 'north macedonia': 'macedonia', 'fyr macedonia': 'macedonia', 'afrique du sud': 'south africa', 'emirats arabes unis': 'united arab emirates',
    'all blacks': 'new zealand', springboks: 'south africa', wallabies: 'australia', pumas: 'argentina', 'xv de france': 'france', 'quinze de france': 'france', 'equipe de france': 'france', 'les bleus': 'france', 'les bleues': 'france', bleues: 'france'
  };
  // Un surnom qui change de club avec le sport.
  var DU_SPORT = {
    'Football': { spurs: 'tottenham' }, 'Basketball': { wolves: 'minnesota timberwolves', milan: 'olimpia milano', bayern: 'bayern munich', vitoria: 'baskonia' },
    'Rugby': { asm: 'clermont', st: 'toulouse', paris: 'stade francais' }, 'Football US': { pats: 'new england patriots', jags: 'jacksonville jaguars' }
  };
  function duSport(nom, sport) { var l = DU_SPORT[sport], n = l && U.normName(nom); return n && Object.prototype.hasOwnProperty.call(l, n) ? l[n] : nom; }
  // Mot à mot : abréviations, villes et pays en français.
  var MOT = { st: 'saint', ste: 'sainte', utd: 'united', man: 'manchester', atl: 'atletico', ny: 'new york', nouvelle: 'new',
    francfort: 'frankfurt', cologne: 'koln', mayence: 'mainz', fribourg: 'freiburg', hambourg: 'hamburger', hamburg: 'hamburger', breme: 'bremen', augsbourg: 'augsburg', wolfsbourg: 'wolfsburg',
    flensbourg: 'flensburg', magdebourg: 'magdeburg', nuremberg: 'nurnberg', hanovre: 'hannover', munich: 'munchen', turin: 'torino', florence: 'fiorentina', genes: 'genoa', pise: 'pisa', venise: 'venezia', venice: 'venezia', rome: 'roma',
    perouse: 'perugia', trente: 'trentino', trento: 'trentino', londres: 'london', salonique: 'thessaloniki', thessalonique: 'thessaloniki', padoue: 'padova', bruges: 'brugge', anvers: 'antwerp', gand: 'gent', copenhague: 'copenhagen', kobenhavn: 'copenhagen', prague: 'praha', varsovie: 'warszawa', cracovie: 'krakow',
    kiev: 'kyiv', bale: 'basel', salzbourg: 'salzburg', vienne: 'wien', athenes: 'athens', piree: 'piraeus', olympiacos: 'olympiakos', bucarest: 'bucuresti', grenade: 'granada', corogne: 'coruna', dynamo: 'dinamo',
    chakhtar: 'shakhtar', shaktar: 'shakhtar', karabagh: 'qarabag', turkiye: 'turkey',
    louvain: 'leuven', malines: 'mechelen', courtrai: 'kortrijk', nimegue: 'nijmegen', groningue: 'groningen', thoune: 'thun', brunswick: 'braunschweig', pilsen: 'plzen', edimbourg: 'edinburgh',
    vicence: 'vicenza', mantoue: 'mantova', parme: 'parma', cadix: 'cadiz', cordoue: 'cordoba', carthagene: 'cartagena', saragosse: 'zaragoza',
    allemagne: 'germany', angleterre: 'england', espagne: 'spain', italie: 'italy', belgique: 'belgium', croatie: 'croatia',
    suisse: 'switzerland', autriche: 'austria', pologne: 'poland', danemark: 'denmark', suede: 'sweden', norvege: 'norway',
    ecosse: 'scotland', irlande: 'ireland', grece: 'greece', turquie: 'turkey', serbie: 'serbia', hongrie: 'hungary',
    roumanie: 'romania', slovaquie: 'slovakia', slovenie: 'slovenia', islande: 'iceland', finlande: 'finland', georgie: 'georgia',
    albanie: 'albania', bresil: 'brazil', argentine: 'argentina', maroc: 'morocco', algerie: 'algeria', tunisie: 'tunisia',
    japon: 'japan', mexique: 'mexico', colombie: 'colombia', cameroun: 'cameroon', egypte: 'egypt', chili: 'chile', perou: 'peru', bolivie: 'bolivia', equateur: 'ecuador', jamaique: 'jamaica',
    chypre: 'cyprus', malte: 'malta', lituanie: 'lithuania', lettonie: 'latvia', estonie: 'estonia', bielorussie: 'belarus', moldavie: 'moldova', armenie: 'armenia', azerbaidjan: 'azerbaijan', bosnie: 'bosnia',
    macedoine: 'macedonia', russie: 'russia', arabie: 'arabia', saoudite: 'saudi', irak: 'iraq', jordanie: 'jordan', liban: 'lebanon', syrie: 'syria', inde: 'india', chine: 'china', thailande: 'thailand',
    ouzbekistan: 'uzbekistan', guinee: 'guinea', equatoriale: 'equatorial', zambie: 'zambia', namibie: 'namibia', soudan: 'sudan', libye: 'libya', zelande: 'zealand', fidji: 'fiji' };
  // Ce qui n'identifie pas un club : sa forme (« FC », « VfL », « KV »), son année ou son département (« Mainz 05 », « Brest 29 »), le sport.
  var VIDES = { fc: 1, cf: 1, sc: 1, afc: 1, cfc: 1, fk: 1, sk: 1, sv: 1, ss: 1, ssc: 1, as: 1, rc: 1, us: 1, cd: 1, ud: 1, sd: 1,
    ac: 1, acf: 1, bc: 1, aj: 1, ea: 1, sm: 1, usl: 1, sco: 1, ogc: 1, bsc: 1, tsg: 1, vfl: 1, vfb: 1, fsv: 1, tsv: 1, kv: 1, krc: 1, rsc: 1, kaa: 1, ff: 1, bk: 1, tc: 1, cp: 1, sl: 1, rcd: 1, thw: 1, hbc: 1, vb: 1, hb: 1, csp: 1, jda: 1, sig: 1,
    de: 1, du: 1, des: 1, le: 1, les: 1, the: 1, of: 1, club: 1, calcio: 1, foot: 1, handball: 1, volley: 1, basket: 1, basketball: 1, rugby: 1 };
  function vide(x) { return !!VIDES[x] || /^\d+$/.test(x); }
  /** Le nom complet d'un surnom de club (« psg » → « paris saint germain »), ou le même. */
  function surnom(n) { return Object.prototype.hasOwnProperty.call(SURNOMS, n) ? SURNOMS[n] : n; }
  /** Les clubs de la liste publique (js/noms.js) qui portent ce nom, « FC », « AS »… en trop compris (« Toulouse FC »). */
  function clubs(nom) {
    var l = BK.Noms.connus(nom);
    if (!l.length) l = BK.Noms.connus(U.normName(nom).split(' ').filter(function (x) { return !vide(x); }).join(' '));
    return l.filter(function (q) { return q.genre === 'camp'; });
  }
  var lus = Object.create(null), nLus = 0;
  function mots(nom) {
    if (lus[nom]) return lus[nom];
    var p = aPart(nom), dit = U.normName(nom), n, tous = [];
    // « PSG Féminines » : le PSG, et son équipe féminine à part.
    if (p) dit = dit.replace(PART, ' ').replace(/(?: [wfb2-9])+ *$/, '').replace(/ +/g, ' ').trim() || dit;
    if (/^(?:ol )?lyonnes$/.test(dit)) dit = 'lyon';                                      // « OL Lyonnes » : « Lyon (F) » dans les résultats ; « Lyon » tout court, jamais (p)
    dit = dit.replace(/\b([a-z]) (?=[a-z]\b)/g, '$1');                                   // « D.C. United », « L.A. Galaxy »
    n = surnom(dit);
    n.split(' ').forEach(function (w) {
      if (w) (MOT[w] || w).split(' ').forEach(function (x) { if (x.length > 1) tous.push(x); });
    });
    var k = clubs(dit);
    if (!k.length && !p && /^[A-Z]{2,4} [A-Z\d]/.test(nom)) k = BK.Noms.connus(nom).filter(function (q) { return q.genre === 'camp'; });      // « PHX Suns »
    if (++nLus > 12000) { lus = Object.create(null); nLus = 0; }                       // relus sans cesse : à chaque lettre de la saisie express, et mille matchs par jour
    return (lus[nom] = { u: tous.filter(function (x) { return !vide(x); }), t: tous, k: k, p: p, n: dit.split(' ').filter(function (x) { return /^\d+$/.test(x); }) });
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
  /** Même équipe : chaque mot du nom le plus court se retrouve dans l'autre ; et la même équipe du club (« Lyon Féminines » n'est pas Lyon). */
  function memeCamp(t, n) {
    var A = mots(t), B = mots(n);
    if (A.p !== B.p) return false;
    // « Brest » est le « Stade Brestois 29 », mais « Équipe 11 » n'est pas « Équipe 12 » : chacun son nombre, deux équipes.
    if (A.n.some(function (x) { return B.n.indexOf(x) === -1; }) && B.n.some(function (x) { return A.n.indexOf(x) === -1; })) return false;
    // Deux clubs connus (js/noms.js) d'un même sport : le même (« UBB »), ou non (« Real » n'est pas la Real Sociedad, Kiel n'est pas Kielce).
    if (A.k.some(function (x) { return B.k.indexOf(x) !== -1; })) return true;
    if (A.k.some(function (x) { return B.k.some(function (y) { return x.sport === y.sport; }); })) return false;
    // Un seul des deux est connu : son nom courant aussi (« HSV », c'est Hambourg, donc le Hamburger SV).
    return memesMots(A, B) || (!B.k.length ? A.k.some(function (x) { return memesMots(mots(x.nom), B); }) : !A.k.length && B.k.some(function (y) { return memesMots(A, mots(y.nom)); }));
  }
  function memesMots(A, B) {
    if (!A.u.length || !B.u.length) return false;
    var court = A.u.length <= B.u.length ? A : B, long = court === A ? B : A;
    // « Paris FC » n'est pas « Paris Saint-Germain » : un nom ramené à un mot
    // en perdant son « FC », « AS »… ne suffit pas face à un nom de plusieurs
    // mots qui ne l'a pas.
    if (court.u.length === 1 && long.u.length >= 2 && court.t.some(function (x) { return vide(x) && long.t.indexOf(x) === -1; })) return false;
    return court.u.every(function (x) { return long.u.some(function (y) { return memeMot(x, y, court.u.length === 1 && long.u.length > 1); }) || initiales(x, long.u); });
  }
  // « France Espoirs » n'est pas la France, « Barcelone B » et « Barcelone 2 » ne sont pas Barcelone ; « B. Dortmund », si, et « Bonzi B. » est un joueur.
  var PART = /\b(?:u ?\d\d|espoirs?|femmes?|feminines?|feminins?|fem|femeni|femenino|women|ladies|dames|filles|jeunes|reserves?|ii|jong|castilla|3x3|7s|sevens)\b/g;
  /** Quelle équipe du club ? '' : la première. « Lyon Féminines », « Lyon (F) », « Lyon F » et « Lyon W » : la même ; « France Espoirs » et « France U21 » aussi. */
  function aPart(nom) {
    var n = U.normName(nom), l = {}, fin = /\.\s*$/.test(nom) ? null : n.match(/(?: [wfb2-9])+$/);
    (n.match(PART) || []).concat(fin ? fin[0].trim().split(' ') : [], /\((?:f|w)\)/i.test(nom) || /\b(?:bleues|lyonnes)\b/.test(n) ? 'w' : []).forEach(function (x) {
      l[/^u ?\d/.test(x) ? x.replace(' ', '') : /^esp/.test(x) ? 'u21' : /^(?:res|ii$|jong|cast|[b2]$)/.test(x) ? 'b' : /^(?:jeu|\d|sev)/.test(x) ? x : 'f'] = 1;
    });
    return Object.keys(l).sort().join(' ');
  }
  /**
   * Les écritures d'une même équipe réunies : {nom normalisé: {k, nom}}. « PSG »,
   * « Paris SG » et « Paris Saint-Germain » ne font qu'une ; « Manchester », qui
   * peut en être deux, reste à part. nom = l'écriture la plus fréquente.
   */
  function nomsEquipes(noms) {
    var m = {}, chefs = [], out = {};
    noms.forEach(function (nom) {
      var n = U.normName(nom); if (!n) return;
      var x = m[n] || (m[n] = { n: n, dit: nom, vus: {}, p: mots(nom).u.join('').length });
      x.vus[nom] = (x.vus[nom] || 0) + 1;
    });
    Object.keys(m).map(function (n) { return m[n]; }).sort(function (a, b) { return b.p - a.p || (a.n < b.n ? -1 : 1); }).forEach(function (x) {
      var l = chefs.filter(function (c) { return memeCamp(x.dit, c.dit); });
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
    var t = o.now || Date.now(), sp = SP().canon(o.sport), out = [], dits = {};
    visibles().forEach(function (e) {
      // Sport lu sur le ticket : le même (« Tennis » deviné d'après deux noms de personnes peut être un combat).
      if (sp && sp !== e.sport && !(sp === 'Tennis' && SP().info(e.sport).kind === 'duel')) return;
      var c = dits[e.sport] || (dits[e.sport] = camps.map(function (x) { return duSport(x, e.sport); }));
      var direct = memeCamp(c[0], e.a) && memeCamp(c[1], e.b);
      var inverse = !direct && memeCamp(c[0], e.b) && memeCamp(c[1], e.a);
      if (!direct && !inverse) return;
      var note = (o.day && e.day === o.day ? 4 : 0) + (direct ? 2 : 0) + ((o.fini ? e.done : e.start > t) ? 1 : 0);
      out.push({ e: e, swapped: inverse, note: note, d: Math.abs(e.start - t) });
    });
    if (!out.length) return null;
    out.sort(function (x, y) { return y.note - x.note || x.d - y.d; });
    if (out.length > 1 && out[1].note === out[0].note) return null;     // deux matchs possibles : on ne choisit pas
    return { e: out[0].e, swapped: out[0].swapped };
  }
  /** Un seul nom écrit : est-ce bien cette équipe, et pas une autre qui lui ressemble (« Lyon » n'est pas Lyon La Duchère) ? */
  function sansDoute(t, n, e) {
    var A = mots(t), B = mots(n);
    if (A.k.some(function (x) { return B.k.indexOf(x) !== -1; }) || A.u.slice().sort().join(' ') === B.u.slice().sort().join(' ')) return true;
    return !A.k.some(function (x) { return x.sport === e.sport; }) && (!deResultats(e.id) || R().connu(e));
  }
  /** Les matchs connus entre ces deux camps, de ce jour à celui-là (b absent : ceux de a) : [{e, swapped}]. Pour js/liens.js, qui choisit, ou non. */
  function candidats(a, b, sport, de, au) {
    var l = [];
    a = duSport(a, sport); b = b && duSport(b, sport);
    function camp(e, x, y) { return memeCamp(a, x) && (b ? memeCamp(b, y) : sansDoute(a, x, e)); }
    tous().l.forEach(function (e) {
      if (e.sport !== sport || (de && (e.day < de || e.day > au))) return;
      var d = camp(e, e.a, e.b), i = camp(e, e.b, e.a);
      if (d !== i) l.push({ e: e, swapped: i });
    });
    return l;
  }
  /** Ce nom peut-il désigner plusieurs équipes (« Manchester », « Los Angeles ») ? D'après les matchs lus et les clubs connus. */
  function plusieurs(nom, sport) {
    var l = [];
    nom = duSport(nom, sport);
    function voir(n) { if (memeCamp(nom, n) && !l.some(function (x) { return memeCamp(x, n); })) l.push(n); }
    tous().l.forEach(function (e) { if (e.sport === sport) [e.a, e.b].forEach(function (n) { if (memeCamp(nom, n) && sansDoute(nom, n, e)) voir(n); }); });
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
      var x = ok() ? etat() : 'absent';
      if (x === 'lecture') { ll.innerHTML = '<div class="emptyline"><span class="spin"></span> Chargement du programme…</div>'; return; }
      if (x !== 'pret') { ll.innerHTML = '<div class="emptyline">Le programme tous sports n\'est pas disponible pour le moment.</div>'; return; }
      var q = U.normName(inp.value), now = Date.now(), evs = aMontrer(q).l.slice(0, 40);
      ll.innerHTML = evs.length ? evs.map(function (e) {
        var meta = [e.comp, U.fdate(e.day)].join(' · ');
        return '<div class="tgroup"><div class="thead"><span>' + SP().icon(e.sport) + ' ' + esc(meta) + '</span></div>' + rowHTML(e, now) + '</div>';
      }).join('') : '<div class="emptyline">Aucun match à venir ne correspond. ' + (R().suivis().length ? 'La liste va jusqu\'à demain soir. Un match plus tard, ou déjà joué ? Écris-le « ' + esc('PSG - Lyon') + ' » dans la ligne : le site le retrouve tout seul.' : 'Le programme couvre les 4 prochains jours.') + '</div>';
    }
    inp.addEventListener('input', draw);
    ll.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-act=tpick]');
      if (!b) return;
      ev.stopPropagation();
      var e = byId(b.dataset.id), mk = e && fromBtn(e, b.dataset.m, b.dataset.side, b.dataset.ou);
      if (e && mk) { BK.UI.fermerFeuille(); cb(e, mk); }
    });
    agenda().then(draw, draw);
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

  /** Ce que le score du programme avec cotes dit d'une ligne : { res, dit } | { revue } | null (pas fini). */
  function auScore(s, e) {
    var ev = s.ev;
    if (!e.done || !e.score || !auto(ev.sport || e.sport)) return null;
    var r = { a: e.score[0], b: e.score[1] }, sport = SP().canon(ev.sport) || e.sport, res = null;
    // Même match, camps dans l'autre sens (nom d'équipe changé) : score retourné.
    if (envers(ev, e)) r = { a: r.b, b: r.a };
    var txt = ev.a + ' ' + r.a + '-' + r.b + ' ' + ev.b;
    function revue(reason) { return { revue: { reason: reason, score: txt } }; }
    if (!s.mk || !M().valid(s.mk)) return revue('libre');
    if (M().surJoueur(s.mk)) return revue('joueur');
    if (douteux({ sport: sport, key: ev.key || e.key, day: e.day }, s.mk, r) || !(res = BK.Settle.evaluateTeam(s.mk, r, sport))) return revue(M().horsScore(s.mk) ? 'stats' : s.mk.type === 'win_match' && r.a === r.b ? 'egal' : 'prol');
    return { res: res, dit: txt };
  }
  function envers(ev, e) { return U.normName(ev.a) === U.normName(e.b) && U.normName(ev.b) === U.normName(e.a); }
  /** Ce que les résultats disent d'une ligne, dans l'ordre où le pari écrit les camps. */
  function auxResultats(s, e, t) {
    var ev = s.ev;
    return envers(ev, e) ? R().juger(M().flip(s.mk), e, { a: ev.b, b: ev.a, start: ev.start }, t) : R().juger(s.mk, e, ev, t);
  }

  /**
   * Horaires (report), clôtures et règlement des paris en attente.
   * Renvoie [{id, patch, regle, revue}] ; rien n'est écrit ici.
   */
  function refresh(bets, now) {
    var t = now || Date.now(), out = [];
    (bets || []).forEach(function (b) {
      if (!b || b.status !== 'pending' || b.manualLock) return;
      var touche = false, revue = false, dernier = null, avant = null, apres = null;
      var sels = (b.selections || []).map(function (s, k) {
        if (!s || !s.ev || !s.ev.id || (s.result && s.result !== 'pending')) return s;
        var e = byId(s.ev.id), as = deResultats(s.ev.id);
        if (!e) {
          // Il a quitté les résultats : à vérifier, plutôt qu'en attente pour toujours.
          if (!as || (s.review && s.review.reason === 'perdu') || !R().perdu(s.ev, t)) return s;
          touche = revue = true;
          return Object.assign({}, s, { review: { reason: 'perdu' } });
        }
        var ev = Object.assign({}, s.ev), x = null;
        var copie = function () { if (!x) x = Object.assign({}, s); x.ev = ev; return x; };
        // Décalé, le pari suit. Déplacé de plus d'un jour et demi : reporté, chaque bookmaker a sa règle (js/resultats.js).
        if (!e.done && e.start > t && e.start !== ev.start && !(as && Math.abs(e.start - ev.start) > R().REPORT)) {
          if (k === 0) { avant = ev.day; apres = e.day; }
          ev.start = e.start; ev.day = e.day; ev.time = e.time; copie();
        }
        if (e.close && !ev.closing) { ev.closing = envers(ev, e) ? retourner(e.close) : e.close; copie(); }
        var v = as ? auxResultats(s, e, t) : auScore(s, e);
        if (v && v.res) {
          var y = copie();
          y.result = v.res;
          y.settle = { by: 'prog', at: new Date(t).toISOString(), score: v.dit, date: e.day };
          delete y.review;
          if (!dernier || e.day > dernier) dernier = e.day;
        } else if (v && JSON.stringify(s.review || null) !== JSON.stringify(v.revue)) {
          copie().review = v.revue;
          revue = true;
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
    // Une autre ligne, sans son match, que le site ne retrouvera pas : ce pari-là se finit à la main.
    var seul = legs.every(regleSeul) && (b.selections || []).every(function (s) { return s.ev || s.mu || (s.result && s.result !== 'pending') || BK.Liens.promet(s, b); }), detail = legs.some(function (s) { return M().surJoueur(s.mk) || M().horsScore(s.mk); });
    var next = legs.filter(function (s) { return s.ev.start > t; }).sort(function (x, y) { return x.ev.start - y.ev.start; })[0];
    if (next) return BK.Form.when(next.ev) + (seul ? ' — réglé automatiquement ' + (detail ? 'après le match' : 'au score final')
      : detail ? ' — tu le règles d\'un geste après le match' : ' — tu le règles avec le score');
    if (!seul) return null;
    var serv = legs.filter(function (s) { return BK.Precis.service(s.mk); })[0];
    if (serv) return BK.Precis.attenteService(serv.mk);
    if (legs.every(function (s) { return deResultats(s.ev.id); })) return detail ? 'En attente des statistiques du match (dans l\'heure qui suit la fin)' : 'En attente du score final (dans la demi-heure qui suit la fin)';
    return 'En attente du score final (' + (legs.some(function (s) { return !deResultats(s.ev.id) && !auto(s.ev.sport); }) ? 'mis à jour toutes les 3 h environ)' : 'relevé toutes les heures)');
  }

  BK.Prog = {
    state: state, ok: ok, load: load, invalidate: invalidate, byId: byId, visibles: visibles, norm: norm, paris: paris,
    tous: function () { return tous().l; }, gen: gen, agenda: agenda, etat: etat, couvre: couvre, aMontrer: aMontrer, jouable: jouable, miennes: miennes,
    aPart: aPart, deResultats: deResultats,
    mkH2h: mkH2h, fromBtn: fromBtn, oddsFor: oddsFor, fairFor: fairFor, seed: seed, auto: auto, regleSeul: regleSeul,
    snapshot: snapshot, legFromEvent: legFromEvent, libelle: libelle, onField: onField, readLeg: readLeg,
    autoLine: autoLine, chips: chips, legHTML: legHTML, rowHTML: rowHTML, groupsHTML: groupsHTML, cherche: cherche,
    picker: picker, douteux: douteux, refresh: refresh, attend: attend, attente: attente,
    matchText: matchText, candidats: candidats, plusieurs: plusieurs, memeCamp: memeCamp, vide: vide, surnom: surnom, nomsEquipes: nomsEquipes
  };
})(window.BK = window.BK || {});
