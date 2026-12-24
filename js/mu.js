/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — lien avec le programme MatchUp Tennis (BK.MU)

   Lit le programme du jour sur l'API de MatchUp (matches = ATP + Challenger,
   matches_wta = WTA + ITF), cartes entières (cotes, analyse du match), pour
   un compte MatchUp PREMIUM SEULEMENT (20/12/2026 : le Bankroll à 5 €/mois
   ne donne aucune donnée MatchUp). Pour tout autre visiteur, load() ne fait
   aucune requête et rend un programme vide (state.locked).

   Quand un pari est relié à un match, on enregistre une PHOTO du match au
   moment du pari (sel.mu) : cotes, proba du marché, signal value, styles.
   Elle n'est JAMAIS recalculée ensuite : « as-tu suivi la value MatchUp »
   doit décrire ce que tu voyais quand tu as parié, pas ce que le modèle a dit
   plus tard. Seuls l'horaire (report) et la cote de clôture sont mis à jour ;
   un relevé encore absent (vitesse d'un court pas encore mesurée) est complété,
   jamais remplacé.
   Une photo prise sur une carte réduite porte full:false : la value, le style
   ou la proba y sont INCONNUS (et non « absents »), les découpages le disent.

   Horaires : TOUJOURS via horaire.js de MatchUp (window.MU_HORAIRE, chargé
   depuis matchup-tennis.fr, source unique) : l'ATP est en heure de Paris au
   « Z » trompeur, la WTA en vrai UTC.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, M = BK.Markets;

  function horaire() { return (typeof window !== 'undefined' && window.MU_HORAIRE) || null; }

  /* horaire.js et drapeaux.js viennent de matchup-tennis.fr. L'outil ne les attend pas : il s'ouvre tout de suite,
     même si ce site-là traîne ou ne répond pas. Un fichier perdu est redemandé au prochain appel. */
  var FICHIERS = {}, PATIENCE = 8000;
  /** Un de ces fichiers, demandé une seule fois. Promesse : true s'il est là, false s'il s'est perdu. */
  function fichier(nom) {
    if (FICHIERS[nom]) return FICHIERS[nom];
    if (typeof document === 'undefined' || !document.head) return Promise.resolve(false);
    FICHIERS[nom] = new Promise(function (rendre) {
      var s = document.createElement('script');
      s.src = 'https://matchup-tennis.fr/' + nom;
      s.onload = function () { rendre(true); };
      s.onerror = function () { FICHIERS[nom] = null; s.remove(); rendre(false); };
      document.head.appendChild(s);
    });
    return FICHIERS[nom];
  }
  /** Sans horaire.js, un match n'aurait ni jour ni heure : le programme l'attend, un temps. */
  function pretHoraire() {
    if (horaire()) return Promise.resolve();
    return new Promise(function (ok) {
      var t = setTimeout(ok, PATIENCE);
      fichier('horaire.js').then(function () { clearTimeout(t); ok(); });
    });
  }

  var CIRCUIT = { ATP: 'ATP', CH: 'Challenger', WTA: 'WTA', ITF: 'ITF' };
  var SURFACE = { Hard: 'Dur', Clay: 'Terre', Grass: 'Gazon', Carpet: 'Moquette' };
  var TIER = {
    atp: { G: 'Grand Chelem', M: 'Masters 1000', '500': 'ATP 500', '250': 'ATP 250', C: 'Challenger' },
    wta: { G: 'Grand Chelem', '1000': 'WTA 1000', WTA: 'WTA 250/500', '125': 'WTA 125', ITF: 'ITF', BJK: 'BJK Cup' }
  };

  function surfaceLabel(surface, indoor) {
    var s = SURFACE[surface] || surface || 'Surface ?';
    return indoor === true ? s + ' (salle)' : s;
  }

  var RANG = { first: '1er tour', second: '2e tour', third: '3e tour', fourth: '4e tour' };
  /** « ATP Almaty - Semi-finals » → « Demi-finale » ; « 1/2 » → idem ; « Q1 » → « Qualif. T1 » ; « First » → « 1er tour ». */
  function roundLabel(r) {
    var s = String(r || '').split(' - ').pop().trim();
    if (!s) return '';
    var t = s.toLowerCase(), x = /^(first|second|third|fourth)(?: round)?$/.exec(t) || /^rubber (\d)$/.exec(t);
    if (x) return RANG[x[1]] || 'Match ' + x[1];
    if (/^(rr|round robin|group stage)$/.test(t)) return 'Poule';
    if (/^q(\d)$/.test(t)) return 'Qualif. T' + t.slice(1);
    if (/semi|^1\/2/.test(t) || t === 'sf') return 'Demi-finale';
    if (/quarter|^1\/4/.test(t) || t === 'qf') return 'Quart de finale';
    if (/^1\/8/.test(t) || t === 'r16') return '8e de finale';
    if (/^1\/16/.test(t) || t === 'r32') return '16e de finale';
    if (/^1\/32/.test(t) || t === 'r64') return '32e de finale';
    if (/^1\/64/.test(t) || t === 'r128') return '1er tour';
    if (/^(final|finale|f)$/.test(t)) return 'Finale';
    return s;
  }
  /** Tour de l'API (« La Paz 2 - Final », « R16 ») ou libellé déjà traduit (« 8e de finale »). */
  function roundGroup(r, qualif) {
    var t = String(r || '').split(' - ').pop().trim().toLowerCase();
    if (qualif || /(^|\s|-)q\d\b|qualif/.test(t)) return 'Qualifications';
    if (/semi|1\/2\b|\bsf\b|demi/.test(t)) return 'Demies';
    if (/quarter|1\/4\b|\bqf\b|quart/.test(t)) return 'Quarts';
    if (/\de de finale/.test(t)) return 'Premiers tours';
    if (/(^|\s|-)(final|finale|f)$/.test(t)) return 'Finale';
    if (/\brr\b|round robin|group stage|rubber|poule|^match \d/.test(t)) return 'Poules';
    if (/1\/8|1\/16|1\/32|1\/64|\br(16|32|64|128)\b|round|tour|first|second|third|fourth/.test(t)) return 'Premiers tours';
    return 'Tour inconnu';
  }

  /** « Brisbane - Qualification » → « Brisbane » (le tour dit déjà « Qualifications »). */
  var QUALIF_RX = /\s*[-–,]\s*(qualifications?|qualifying|qualif\.?|quals?)\s*$/i;
  function tournoi(nom) { return String(nom || '').replace(QUALIF_RX, '').trim(); }

  function num(v) { var n = U.num(v); return n == null ? null : n; }
  function pair(a, b) { return a == null && b == null ? null : [a == null ? null : a, b == null ? null : b]; }

  /** Elo sur la surface du match, celui que montre la carte MatchUp ; à défaut, l'Elo général. */
  function elo(d, general) { var v = d && (num(d.eloSurf) || num(d.elo)) || num(general); return v ? Math.round(v) : null; }
  /** Victoires de chacun dans leurs face-à-face. Sur une carte complète, rien d'écrit = première rencontre. */
  function duels(m) {
    var h = m.h2hDetail;
    return h ? [num(h.winsA) || 0, num(h.winsB) || 0] : m.detailA && m.detailB ? [0, 0] : null;
  }

  /** Carte compacte d'un match du programme. src = 'atp' | 'wta'. */
  function normalize(m, src) {
    if (!m || !m.pa || !m.pb) return null;
    var H = horaire();
    var p = m.prediction || {};
    var par = H ? H.paris(m.commence) : null;
    var start = H ? H.instant(m.commence) : null;
    var circuit = src === 'wta' ? (m.catTier === 'ITF' ? 'ITF' : 'WTA') : (m.level === 'CH' ? 'CH' : 'ATP');
    var tier = src === 'wta' ? (m.catTier || null) : (m.tierCode || null);
    // « La Paz 2 - Qualification » joue aussi son tableau final sous ce nom : le nom ne compte que si le tour manque.
    var tour = String(m.round || '').split(' - ').pop().trim();
    var qualif = m.qualif === true || /^q\d$/i.test(tour) || (!tour && m.qualif !== false && QUALIF_RX.test(String(m.tournament || '')));
    var e = num(p.archetypeEdge != null ? p.archetypeEdge : m.archetypeEdge);
    var pA = num(p.eloProbA), dA = m.detailA || {}, dB = m.detailB || {};
    var signal = p.signal === 'STRONG_VALUE' || p.signal === 'MODERATE_VALUE' ? p.signal : null;
    return {
      key: src + ':' + m.id, id: String(m.id), src: src, circuit: circuit, tier: tier,
      // premium_locked : posé par l'API de MatchUp sur les cartes réduites.
      full: m.premium_locked !== true,
      tierLabel: (TIER[src] || {})[tier] || null,
      tournament: tournoi(m.tournament), country: m.country || null,
      surface: m.surface || null, indoor: m.indoor === true ? true : m.indoor === false ? false : null,
      round: roundLabel(m.round), roundGroup: roundGroup(m.round, qualif), qualif: qualif,
      commence: m.commence || null, start: start == null ? null : start,
      day: par ? par.jour : String(m.commence || '').slice(0, 10), time: par ? par.heure : '',
      pa: m.pa, pb: m.pb,
      odds: pair(num(m.oa), num(m.ob)),
      mkt: pair(num(m.marketOa), num(m.marketOb)),
      pModel: pair(num(p.probA), num(p.probB)),
      pMkt: pair(num(p.marketProbA), num(p.marketProbB)),
      pElo: pA == null ? null : [pA, +(1 - pA).toFixed(4)],
      signal: signal, valueSide: signal && (p.valueSide === 'A' || p.valueSide === 'B') ? p.valueSide : null,
      valueEdge: signal ? num(p.valueEdge) : null,
      arch: pair(p.archA || (m.detailA && m.detailA.arch) || null, p.archB || (m.detailB && m.detailB.arch) || null),
      styleEdge: e == null ? null : [e, -e],
      vsStyle: pair(m.vsArchA || null, m.vsArchB || null),
      rank: pair(num(m.rankA), num(m.rankB)),
      // Les conditions, et ce qui sépare les deux joueurs. La vitesse du court vient d'un autre fichier (vitesses()).
      alt: num(m.altitude), speed: null,
      elo: pair(elo(m.detailA, p.eloA), elo(m.detailB, p.eloB)), form: pair(num(dA.form), num(dB.form)),
      srv: pair(num((m.idxA || {}).srv), num((m.idxB || {}).srv)), h2h: duels(m)
    };
  }

  /** Relevés de MatchUp gardés avec le pari : l'analyse s'en sert (vitesse, altitude, Elo, forme, service, face-à-face). */
  var RELEVES = ['alt', 'speed', 'elo', 'form', 'srv', 'h2h'];
  /** La photo enregistrée dans sel.mu (les deux côtés : le marché peut changer). */
  function snapshot(card) {
    var mu = {};
    ['id', 'src', 'full', 'circuit', 'tier', 'tierLabel', 'tournament', 'country', 'surface', 'indoor', 'round', 'roundGroup',
      'qualif', 'commence', 'start', 'day', 'time', 'pa', 'pb', 'odds', 'mkt', 'pModel', 'pMkt', 'pElo', 'signal',
      'valueSide', 'valueEdge', 'arch', 'styleEdge', 'vsStyle', 'rank'].concat(RELEVES).forEach(function (k) { mu[k] = card[k] == null ? null : card[k]; });
    mu.at = new Date().toISOString();
    mu.closing = null;
    // Match déjà joué quand le pari est noté (js/passes.js) : ses relevés d'avant-match arrivent à part (lu).
    if (card.passe) { mu.passe = true; if (card.lu) mu.lu = true; }
    return mu;
  }

  /* ── Lecture de l'API de MatchUp ──────────────────────────────────────── */
  /** GET d'un fichier de données de MatchUp. opts.auth : envoyer le jeton du
   *  compte connecté (abonné). Lève une erreur parlante, jamais muette. */
  function getData(file, opts) { return getUrl(function () { return BK.CONF.DATA + file + '?v=' + Date.now(); }, opts); }
  /** Un refus passager (réseau, pare-feu de l'hébergeur, serveur qui démarre) : relu une fois, un instant après. */
  var RELIRE = 900;
  async function getUrl(adresse, opts) {
    try { return await lireUrl(adresse(), opts); }
    catch (e) {
      if (e.status && e.status !== 429 && e.status < 500) throw e;
      await new Promise(function (ok) { setTimeout(ok, RELIRE); });
      return lireUrl(adresse(), opts);
    }
  }
  async function lireUrl(url, opts) {
    var headers = {};
    if (opts && opts.auth && BK.Auth) {
      var t = await BK.Auth.token();
      if (t) headers.Authorization = 'Bearer ' + t;
    }
    var res;
    try {
      res = await fetch(url, { headers: headers, cache: 'no-store', credentials: 'omit' });
    } catch (e) {
      var e0 = new Error('MatchUp injoignable (connexion ?)'); e0.status = 0; throw e0;
    }
    if (!res.ok) { var e1 = new Error('HTTP ' + res.status); e1.status = res.status; throw e1; }
    return res.json();
  }

  /* ── Vitesse des courts ───────────────────────────────────────────────── */
  // Fichiers publics de MatchUp : l'édition en cours de chaque tournoi, mesurée sur ses matchs déjà joués.
  var VIT = { at: 0, atp: {}, wta: {}, en: null }, VIT_TTL = 6 * 3600e3;
  /** Lus une fois, relus toutes les 6 h. Un raté ne gêne rien : la vitesse reste inconnue. */
  function vitesses() {
    if (VIT.en) return VIT.en;
    if (Date.now() - VIT.at < VIT_TTL) return Promise.resolve();
    VIT.en = Promise.allSettled([getData('currentEditionSpeed'), getData('currentEditionSpeed_wta')]).then(function (r) {
      ['atp', 'wta'].forEach(function (k, i) { if (r[i].status === 'fulfilled' && r[i].value && !Array.isArray(r[i].value)) VIT[k] = r[i].value; });
      if (r[0].status === 'fulfilled') VIT.at = Date.now();
      VIT.en = null;
    });
    return VIT.en;
  }
  function cleTournoi(s) { return String(s || '').toLowerCase().replace(/^atp\s+/, '').replace(/\s+masters?\s*(1000)?$/, '').replace(/\s+/g, ' ').trim(); }
  /** Même tournoi ? L'un contient l'autre, au mot près, et ce qui suit n'est pas un numéro : « Genova 2 » n'est pas « Genova ». */
  function memeTournoi(a, b) {
    if (a === b) return true;
    var lg = a.length >= b.length ? a : b, ct = lg === a ? b : a, i = ct ? lg.indexOf(ct) : -1, suite = lg.slice(i + ct.length);
    return i !== -1 && !/[a-zà-ÿ0-9]$/.test(lg.slice(0, i)) && !/^[a-zà-ÿ0-9]/.test(suite) && !/^\s*(\d+|[ivx]+)\b/.test(suite);
  }
  /** Indice de vitesse d'un court, de 0 à 100, ou null s'il n'est pas encore mesuré. */
  function vitesse(nom, src) {
    var t = VIT[src === 'wta' ? 'wta' : 'atp'], n = cleTournoi(nom), noms = Object.keys(t), v;
    var k = noms.filter(function (x) { return cleTournoi(x) === n; })[0] || noms.filter(function (x) { return memeTournoi(cleTournoi(x), n); })
      .sort(function (a, b) { return b.length - a.length; })[0];
    if (!n || !k || !t[k]) return null;
    // Tournoi hommes et femmes : l'indice commun. Sous 5, ce n'est pas une mesure.
    v = num(t[k].speedIndexUnified);
    if (v == null) v = num(t[k].speedIndex) >= 5 ? num(t[k].speedIndex) : null;
    return v == null ? null : Math.max(0, Math.min(100, Math.round(v)));
  }
  var VIT_JOURS = 21;
  /** Ligne récente sans vitesse : le court n'était pas encore mesuré quand le pari a été pris. */
  function aMesurer(s) {
    var mu = s.mu;
    return !!(mu && mu.full !== false && mu.speed == null && mu.day && U.dayDiff(mu.day, U.today()) <= VIT_JOURS);
  }
  function sansVitesse(bets) { return (bets || []).some(function (b) { return (b.selections || []).some(aMesurer); }); }
  /** Vitesse connue après coup : MatchUp mesure un court au fil du tournoi, et garde sa mesure trois semaines.
   *  C'est celle du lieu : elle se pose aussi sur un pari déjà réglé. Après vitesses(). Renvoie [{id, patch}]. */
  function completerVitesses(bets) {
    var out = [];
    (bets || []).forEach(function (b) {
      var vu = false, sels = (b.selections || []).map(function (s) {
        var v = aMesurer(s) ? vitesse(s.mu.tournament, s.mu.src) : null;
        if (v == null) return s;
        vu = true;
        return Object.assign({}, s, { mu: Object.assign({}, s.mu, { speed: v }) });
      });
      if (vu) out.push({ id: b.id, patch: { selections: sels } });
    });
    return out;
  }
  /** Les paliers de MatchUp : « très rapide » dès 75, « très lent » sous 20. */
  function vitesseNom(v) { return v == null ? '' : v >= 75 ? 'très rapide' : v >= 60 ? 'rapide' : v >= 40 ? 'moyen' : v >= 20 ? 'lent' : 'très lent'; }

  /* ── Chargement du programme ──────────────────────────────────────────── */
  // muets : les circuits qui n'ont pas répondu ('atp', 'wta') ; leurs derniers matchs connus restent là.
  var state = { cards: [], at: 0, errors: [], muets: [], loading: null, full: false, locked: false };
  var TTL = 5 * 60e3, TTL_MUET = 30e3;

  async function lire(file, src, auth) {
    var data;
    try { data = await getData(file, { auth: auth }); }
    catch (e) { throw new Error((src === 'wta' ? 'Programme WTA' : 'Programme ATP') + ' : ' + e.message); }
    var list = Array.isArray(data) ? data : (data && data.matches) || [];
    if (list.length) await pretHoraire();
    return list.map(function (m) { return normalize(m, src); }).filter(Boolean);
  }

  function premium() { return !!(BK.Auth && BK.Auth.user && BK.Auth.premium); }

  async function load(force) {
    var p = premium();
    // Rien de MatchUp sans Premium (20/12/2026 : l'abonnement Bankroll à
    // 5 € n'en donne aucune donnée) : pas une seule requête, programme vide.
    if (!p) {
      state.cards = []; state.full = false; state.errors = []; state.muets = []; state.at = Date.now(); state.locked = true;
      return state;
    }
    state.locked = false;
    // Un programme chargé sans jeton ne doit pas servir à un abonné (ni
    // l'inverse) : le statut fait partie de la clé du cache.
    // Lu sans horaire.js, arrivé depuis : relu tout de suite, avec les heures.
    if (!force && state.at && state.full === p && !(state.sansHeures && horaire()) && Date.now() - state.at < (state.muets.length ? TTL_MUET : TTL)) return state;
    if (state.loading) {
      // Chargement en cours avec l'AUTRE statut (connexion pendant la lecture) :
      // on attend qu'il finisse, puis on relit avec le bon.
      if (state.loadingFull === p) return state.loading;
      return state.loading.then(function () { return load(force); }, function () { return load(force); });
    }
    state.loadingFull = p;
    state.loading = (async function () {
      try {
        // La vitesse des courts part en même temps ; en retard, elle n'attend pas : elle est posée quand elle arrive.
        var mesurer = function (l) { l.forEach(function (c) { if (c.full) c.speed = vitesse(c.tournament, c.src); }); };
        var v = vitesses().then(function () { mesurer(state.cards); });
        var r = await Promise.allSettled([lire('matches', 'atp', p), lire('matches_wta', 'wta', p)]);
        await Promise.race([v, new Promise(function (ok) { setTimeout(ok, 1200); })]);
        var cards = [], errors = [], muets = [], avant = state.full === p ? state.cards : [];
        r.forEach(function (x, i) {
          if (x.status === 'fulfilled') { cards = cards.concat(x.value); return; }
          var src = i ? 'wta' : 'atp';
          muets.push(src); errors.push(x.reason && x.reason.message);
          cards = cards.concat(avant.filter(function (c) { return c.src === src; }));
        });
        mesurer(cards);
        cards.sort(function (a, b) { return (a.start || 0) - (b.start || 0) || a.tournament.localeCompare(b.tournament); });
        // Panne totale : on garde le dernier programme connu plutôt qu'une liste vide.
        if (cards.length || !state.cards.length) { state.cards = cards; state.full = p; }
        state.errors = errors; state.muets = muets; state.at = Date.now(); state.sansHeures = !horaire();
        return state;
      } finally { state.loading = null; }
    })();
    return state.loading;
  }
  function invalidate() { state.at = 0; }

  function byId(id, src) {
    for (var i = 0; i < state.cards.length; i++) {
      var c = state.cards[i];
      if (c.id === id && (!src || c.src === src)) return c;
    }
    return null;
  }

  function started(card, now) { return !!(card && card.start && card.start <= (now || Date.now())); }

  /* ── Capture d'écran → match du programme ─────────────────────────────── */
  /** Retrouve le match d'une ligne lue par l'OCR. Exige les DEUX joueurs dans
   *  le texte (affiche + sélection) : un seul nom commun ne suffit pas. */
  function matchText(event, pick, cards, now) {
    var txt = (event || '') + ' ' + (pick || '');
    if (!txt.trim()) return null;
    var cands = (cards || state.cards).filter(function (c) {
      var a = M.sideOf(txt, c.pa, '__'), b = M.sideOf(txt, '__', c.pb);
      return a === 'A' && b === 'B';
    });
    if (!cands.length) return null;
    var t = now || Date.now();
    cands.sort(function (x, y) {
      var fx = x.start && x.start > t ? 0 : 1, fy = y.start && y.start > t ? 0 : 1;
      return fx - fy || Math.abs((x.start || t) - t) - Math.abs((y.start || t) - t);
    });
    var card = cands[0];
    return { card: card, side: M.sideOf(pick || '', card.pa, card.pb), ambiguous: cands.length > 1 };
  }

  /* ── Mise à jour des paris en attente depuis le programme ─────────────── */
  /** Report d'horaire, relevés encore absents du pari, cote de clôture (dernier
   *  relevé avant le coup d'envoi : le pipeline garde les matchs commencés « tels
   *  quels » jusqu'au soir, cf. rétention d'update_daily_v2). Renvoie [{id, patch}]. */
  function refreshFromSlate(bets, now) {
    var t = now || Date.now(), out = [];
    (bets || []).forEach(function (b) {
      if (b.status !== 'pending') return;
      var changed = false;
      var sels = (b.selections || []).map(function (s) {
        if (!s.mu || !s.mu.id || (s.result && s.result !== 'pending')) return s;
        var c = byId(s.mu.id, s.mu.src);
        if (!c) return s;
        var mu = Object.assign({}, s.mu), touched = false;
        if (!started(c, t) && c.start && c.start !== mu.start) {
          mu.start = c.start; mu.commence = c.commence; mu.day = c.day; mu.time = c.time; touched = true;
        }
        // Relevé absent du pari : la vitesse et l'altitude sont celles du lieu, elles se reprennent tant que
        // le match est au programme ; ce qui touche aux joueurs, seulement avant le coup d'envoi.
        if (mu.full !== false && c.full) RELEVES.forEach(function (k) {
          if (mu[k] == null && c[k] != null && (k === 'alt' || k === 'speed' || !started(c, t))) { mu[k] = c[k]; touched = true; }
        });
        if (started(c, t) && !mu.closing && (c.odds || c.mkt)) {
          mu.closing = { odds: c.odds, mkt: c.mkt, at: new Date(t).toISOString() };
          touched = true;
        }
        if (!touched) return s;
        changed = true;
        return Object.assign({}, s, { mu: mu });
      });
      if (changed) out.push({ id: b.id, patch: { selections: sels } });
    });
    return out;
  }

  BK.MU = {
    CIRCUIT: CIRCUIT, TIER: TIER, surfaceLabel: surfaceLabel, roundLabel: roundLabel, roundGroup: roundGroup, tournoi: tournoi,
    memeTournoi: function (a, b) { return memeTournoi(cleTournoi(a), cleTournoi(b)); },
    fichier: fichier, normalize: normalize, snapshot: snapshot, load: load, invalidate: invalidate, getData: getData, getUrl: getUrl, byId: byId, started: started,
    matchText: matchText, refreshFromSlate: refreshFromSlate, state: state,
    vitesses: vitesses, vitesse: vitesse, vitesseNom: vitesseNom, sansVitesse: sansVitesse, completerVitesses: completerVitesses
  };
})(window.BK = window.BK || {});
