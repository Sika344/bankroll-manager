/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — les résultats des autres sports (BK.Resultats)

   Football, basket, rugby, hockey, handball, volley, football US, baseball et
   MMA : tous les matchs du monde, jour par jour, avec leur score final, lus sur
   api/bankroll?scores=football:jour,… (serveur MatchUp ; AUCUNE donnée MatchUp
   n'y passe). Ouvert à TOUT compte connecté, abonné ou non, comme le tennis
   (js/finaux.js) : c'est ce qui retrouve le match d'un pari (js/liens.js) et le
   règle tout seul (js/prog.js, refresh). Sans compte : pas une requête. Le
   serveur dit quels sports il suit en ce moment (« scores », dans l'état du
   compte) et lesquelles de nos compétitions il n'a pas (« scoresSans ») : le site
   n'en promet pas d'autres.

   Un match gardé dans un pari s'appelle « as:football:1234 ». Il devient un
   match du programme comme un autre (js/prog.js), sans cotes, avec en plus :
     st     'v' à venir · 'j' en jeu · 'f' fini · 'r' reporté · 'n' annulé ·
            'x' arrêté, ou gagné sur tapis vert ;
     score  celui que règlent les bookmakers français : temps réglementaire au
            football, au rugby, au handball et au hockey, prolongations comprises
            au basket, en NFL et au baseball, sets au volley ; null au doute ;
     d      { m: mi-temps, p: score après prolongation, t: tirs au but,
            g: 1 | 2 le vainqueur au bout du compte (MMA : 0 = ni l'un ni l'autre),
            q: le score de chaque quart-temps (au-delà de quatre : la prolongation),
               de chaque période au hockey, de chaque set au volley (en points),
            e: 0 = pas de prolongation, c'est sûr,
            v: 1 | 2 celui qui passe au tour suivant, quand le serveur le sait }.

   LA FICHE D'UN MATCH (buteurs, joueurs, corners, cartons, fin d'un combat)
   n'est lue que si un pari en a besoin : ?details=football:jour:1234. Demandée
   dès que le pari est noté, elle arrive dans l'heure qui suit la fin du match.
   « joueurs: true » dans la réponse : elle dit aussi les essais et les points au
   rugby (avec la mi-temps), les tirs au hockey, l'ordre des touchdowns, les
   frappeurs et les lanceurs au baseball.

   juger() dit ce que devient un marché. Même règle que partout : au moindre
   doute rien n'est réglé, la ligne passe « à vérifier », et on dit pourquoi.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, P = BK.Precis;
  function M() { return BK.Markets; }

  var SLUG = { 'Football': 'football', 'Basketball': 'basketball', 'Rugby': 'rugby', 'Hockey': 'hockey', 'Handball': 'handball', 'Volleyball': 'volleyball',
    'Football US': 'football-us', 'Baseball': 'baseball', 'MMA': 'mma' };
  var NOM = {};
  Object.keys(SLUG).forEach(function (n) { NOM[SLUG[n]] = n; });
  var MIN = 60e3, HEURE = 3600e3, JOUR = 86400e3;
  var AGE = 60, LOT = 12, LOT_F = 40;      // le serveur ne remonte pas plus loin, et rend 12 journées, 40 fiches à la fois (api/_bankroll-scores.js)
  var RECENT = 10 * MIN, VIEUX = 6 * HEURE, REPOS = 30e3, MUET = 'Les scores n\'ont pas répondu';
  var FIN_MIN = 50 * MIN;                  // pas de recherche avant : aucun de ces matchs n'est fini
  var CORRIGE = 12 * HEURE;                // un score douteux est souvent corrigé dans les heures qui suivent : on attend avant de le dire
  var FICHE_MAX = 3;                       // jours : au-delà, le serveur ne va plus chercher la fiche
  var REPORT = 36 * HEURE;                 // déplacé de plus que ça : reporté, chaque bookmaker a sa règle

  /** J : « football:2026-12-23 » → { at, gen, su, l } (gen : la lecture qui l'a rendu ; su : le serveur avait cette journée, entière) ; F : les fiches lues. */
  var J = Object.create(null), F = Object.create(null), dits = null, detail = null, plein = null, sans = null;
  var gen = 0, lit = 0, rate = 0, file = Promise.resolve(), memo = null;

  function ouvert() { return !!(BK.Auth && BK.Auth.user); }
  /** Les sports que le serveur relève en ce moment (sa dernière réponse, sinon l'état du compte). */
  function suivis() {
    var a = BK.Store && BK.Store.access;
    return ouvert() ? (dits || (a && a.scores) || []).filter(function (s) { return !!SLUG[s]; }) : [];
  }
  function suit(sport) { return suivis().indexOf(sport) !== -1; }
  /** Ce que le serveur donne : l'état du compte ; avant la connexion, ce qu'en dit le réglage REGLES_SEULS (js/config.js). */
  function etat() { return ouvert() ? (BK.Store && BK.Store.access) || {} : { detail: true, joueurs: true, sans: AVANT.sans }; }
  var AVANT = (BK.CONF && BK.CONF.REGLES_SEULS) || { sports: [], sans: {} };
  /** Le serveur donne-t-il le détail (chaque quart-temps, période ou set ; penaltys, fautes, hors-jeu) ? Sa dernière réponse, sinon l'état du compte. */
  function detaille() { return detail != null ? detail : !!etat().detail; }
  /** Ses fiches disent-elles aussi les joueurs du rugby et du baseball, les tirs du hockey, l'ordre des touchdowns ? */
  function complet() { return plein != null ? plein : !!etat().joueurs; }
  /** Cette compétition a-t-elle une source ? Oui, tant que le serveur ne dit pas le contraire. Pas écrite, ou inconnue de lui : on cherche, on verra. */
  function couvre(sport, comp) {
    var l = (sans || etat().sans || {})[sport], n = U.normName(comp || '');
    return !n || !Array.isArray(l) || !l.some(function (c) { return U.normName(c) === n; });
  }
  function jourUTC(t) { return new Date(t).toISOString().slice(0, 10); }

  /* ── Lecture, par journées (UTC, comme chez le fournisseur) ───────────── */
  /** Les journées à lire pour voir tous les matchs de ce sport entre ces deux jours de Paris, nuit suivante comprise (la NBA). */
  function cles(sport, de, a) {
    var auj = jourUTC(Date.now()), min = U.addDays(auj, -AGE), max = U.addDays(auj, 1), l = [];
    if (!SLUG[sport] || !/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(a)) return l;
    var j = U.addDays(de, -1), fin = U.addDays(a, 1);
    for (j = j < min ? min : j; j <= fin && j <= max; j = U.addDays(j, 1)) l.push(SLUG[sport] + ':' + j);
    return l;
  }
  function frais(k, apres) {
    var x = J[k], d = U.dayDiff(k.slice(-10), jourUTC(Date.now()));
    return !!x && x.gen > (apres || 0) && Date.now() - x.at < (d < 0 ? HEURE : d <= 1 ? RECENT : VIEUX);
  }
  function manquants(l, apres) { return l.filter(function (k, i) { return l.indexOf(k) === i && !frais(k, apres); }); }
  /** Un appel après l'autre, jamais deux à la fois. Lève si le serveur ne répond pas ; il n'est alors pas redemandé avant 30 secondes. */
  function enFile(fn, force) {
    function repos() { return !force && rate > Date.now() - REPOS; }
    if (repos()) return Promise.reject(new Error(MUET));
    lit++;
    var p = file.then(function () { if (repos()) throw new Error(MUET); return fn(); });
    function fini() { lit--; }
    file = p.then(fini, fini);
    return p;
  }
  async function demander(params) {
    try {
      var d = await BK.MU.getUrl(function () { return BK.CONF.SYNC + '?' + params; }, { auth: true });
      if (!d || d.v !== 1 || !d.jours || !d.details) throw new Error('réponse inattendue');
      rate = 0; gen++;
      if (Array.isArray(d.sports)) dits = d.sports;
      detail = d.detail === true; plein = d.joueurs === true;
      sans = d.sans && typeof d.sans === 'object' ? d.sans : null;
      return d;
    } catch (e) { rate = Date.now(); gen++; throw new Error(MUET + ' (' + e.message + ')'); }
  }
  /** Lit ces journées, sauf celles qui viennent de l'être (force : toutes). */
  function lire(l, force) {
    var apres = force ? gen : 0;
    if (!ouvert() || !manquants(l, apres).length) return Promise.resolve();
    return enFile(async function () {
      for (var reste = manquants(l, apres); reste.length; reste = reste.slice(LOT)) {
        var lot = reste.slice(0, LOT), d = await demander('scores=' + lot.join(','));
        lot.forEach(function (k) { ranger(k, d.jours[k]); });
      }
    }, force);
  }
  function ranger(k, x) {
    var slug = k.slice(0, -11), sport = NOM[slug], jour = k.slice(-10), c = (x && x.c) || [];
    J[k] = { at: Date.now(), gen: gen, su: !!x && x.trous !== true, l: ((x && x.m) || []).map(function (m) { return match(sport, slug, jour, m, c); }).filter(Boolean) };
  }
  var heures = Object.create(null), nHeures = 0;
  /** Jour et heure de Paris ; mille matchs commencent aux mêmes heures. */
  function paris(t) {
    if (!heures[t]) { if (++nHeures > 4000) { heures = Object.create(null); nHeures = 0; } heures[t] = BK.Prog.paris(t); }
    return heures[t];
  }
  function duo(s) { return Array.isArray(s) && s.length === 2 && s.every(function (x) { return Number.isInteger(x) && x >= 0; }) ? [s[0], s[1]] : null; }
  /** Les scores de chaque période : tous lisibles, ou rien. */
  function duos(l) { l = Array.isArray(l) && l.length ? l.map(duo) : null; return l && l.every(Boolean) ? l : null; }
  /** Une ligne du serveur [id, début (s), statut, rang, A, B, score, détail] → un match du programme. */
  function match(sport, slug, jour, m, c) {
    if (!Array.isArray(m) || !m[0] || !(m[1] > 0) || !m[4] || !m[5]) return null;
    var t = m[1] * 1000, p = paris(t), k = c[m[3]] || [sport, ''], d = m[7] || {};
    return { id: 'as:' + slug + ':' + m[0], sport: sport, comp: String(k[0] || sport), key: String(k[1] || ''), start: t, day: p.jour, time: p.heure, a: String(m[4]), b: String(m[5]),
      odds: null, close: null, done: m[2] === 'f', score: duo(m[6]), st: m[2], jour: jour, d: { m: duo(d.m), p: duo(d.p), t: duo(d.t), q: duos(d.q), g: d.g === 0 || d.g === 1 || d.g === 2 ? d.g : null, e: d.e === 0 ? 0 : null, v: d.v === 1 || d.v === 2 ? d.v : null } };
  }
  /** Ces journées ont-elles toutes été lues ? Et entières : aucune source ne manquait ? */
  function lues(l) { return l.every(function (k) { return !!J[k]; }); }
  function entieres(l) { return l.every(function (k) { return !!J[k] && J[k].su; }); }

  /** Tous les matchs lus, chacun une fois : { l, ids }. Un match qui a changé de date est resté « reporté » à l'ancienne : la nouvelle compte. */
  function tous() {
    if (memo && memo.gen === gen) return memo;
    var ids = Object.create(null);
    Object.keys(J).forEach(function (k) {
      J[k].l.forEach(function (e) {
        var x = ids[e.id];
        if (!x || (x.st === 'r' && e.st !== 'r') || ((x.st === 'r') === (e.st === 'r') && e.start > x.start)) ids[e.id] = e;
      });
    });
    return (memo = { gen: gen, ids: ids, l: Object.keys(ids).map(function (id) { return ids[id]; }).sort(function (x, y) { return x.start - y.start; }) });
  }
  function parId(id) { return tous().ids[id] || null; }

  /* ── Le programme : aujourd'hui et demain ─────────────────────────────── */
  function journees() {
    var auj = jourUTC(Date.now()), l = [];
    suivis().forEach(function (s) { [auj, U.addDays(auj, 1)].forEach(function (j) { l.push(SLUG[s] + ':' + j); }); });
    return l;
  }
  function agenda(force) { return lire(journees(), force); }
  function agendaLu() { return lues(journees()); }
  // Au-delà des compétitions proposées à la saisie (js/sports.js) : celles qu'un parieur français cherche aussi.
  var AUSSI = {
    'Football': ['Trophée des champions', 'Première Ligue (femmes)', 'FA Cup', 'Carabao Cup', 'Coupe du Roi', 'Coupe d\'Italie', 'Coupe d\'Allemagne', 'Liga 2', 'Serie B', 'Bundesliga 2',
      'Premiership (Écosse)', 'Süper Lig', 'CAN', 'Copa América', 'Coupe du monde des clubs'],
    'Basketball': ['Pro B'], 'Rugby': ['Six Nations'], 'MMA': ['Bellator', 'KSW', 'OKTAGON', 'Cage Warriors', 'ONE']
  };
  /** Un match qu'on montre sans qu'il soit cherché ? miennes : les compétitions déjà jouées ({« Football|Ligue 1 »: 1}). */
  function connu(e, miennes) {
    return !!(miennes && miennes[e.sport + '|' + e.comp]) || BK.Sports.info(e.sport).comps.indexOf(e.comp) !== -1 || (AUSSI[e.sport] || []).indexOf(e.comp) !== -1;
  }

  /* ── Ce qui règle un marché ───────────────────────────────────────────── */
  var SCORE = { res: 1, dc: 1, dnb: 1, winner: 1, total: 1, team_total: 1, hcp: 1, hcp3: 1, btts: 1, score: 1, odd_even: 1, res_total: 1, res_btts: 1, win_a_set: 1 };
  var MI = { ht_res: 1, ht_total: 1, ht_ft: 1 };
  /* Ce que dit la fiche, sport par sport ; PLUS : quand elle est complète (complet). Au handball et au volley, elle ne dit rien des joueurs. */
  var FICHE = {
    'Football': ['p_goal', 'p_goalsub', 'p_goalduo', 'p_goalany', 'p_goalh1', 'p_first', 'p_goals2', 'p_assist', 'p_goalassist', 'p_sot', 'p_shots', 'p_card', 'corners', 'cards', 'first_team'],
    'Basketball': ['p_pts', 'p_reb', 'p_ast', 'p_3pt', 'p_pra', 'p_pr', 'p_pa', 'p_dd', 'p_tdbl'],
    'Hockey': ['p_goal', 'p_first', 'p_goals2', 'p_pts', 'p_ast'],
    'Football US': ['p_td', 'p_td2', 'p_passyd', 'p_rushyd', 'p_recyd', 'p_rec', 'p_passtd'],
    'MMA': ['fight_end', 'fight_dec', 'rounds']
  };
  var PLUS = { 'Rugby': ['p_try', 'p_try1', 'p_try2', 'p_pts'], 'Hockey': ['p_sot'], 'Football US': ['p_td1'], 'Baseball': ['p_hr', 'p_hits', 'p_ks'] };
  // Au basket, en NFL et au baseball, le score compte les prolongations ; ces paris-là s'arrêtent au temps réglementaire.
  var REGLEMENTAIRE = { res: 1, dc: 1, dnb: 1, hcp3: 1 };
  /** D'où vient la réponse : 'score', 'mi' (la mi-temps, une période), 'fiche', ou '' : le site ne peut pas la connaître. */
  function source(sport, mk) {
    var t = mk && mk.type;
    if (!t || !SLUG[sport] || (REGLEMENTAIRE[t] && BK.Sports.kind(sport) === 'points')) return '';
    if (P.est(t)) return precise(sport, mk);
    if ((FICHE[sport] || []).indexOf(t) !== -1 || (complet() && (PLUS[sport] || []).indexOf(t) !== -1)) return 'fiche';
    // Basket et NFL : sans savoir s'il y a eu prolongation, le résultat de la fin ne se lit pas toujours.
    if (t === 'ht_ft' && BK.Sports.kind(sport) === 'points' && !detaille()) return '';
    if (MI[t]) return BK.Sports.info(sport).markets.indexOf(t) !== -1 ? pause(sport) : '';
    return SCORE[t] ? 'score' : '';
  }
  /** Qui dit le score à la pause ? La journée ; au rugby, quand la fiche est complète, elle seule. */
  function pause(sport) { return sport === 'Rugby' && complet() ? 'fiche' : 'mi'; }
  /** Un marché précis (js/precis.js). Au football, au rugby et au handball, la 2e mi-temps est le score moins la 1re ; ailleurs, il faut le détail. */
  function precise(sport, mk) {
    var I = BK.Sports.info(sport), s = P.T[mk.type].s;
    if (I.markets.indexOf(mk.type) === -1) return '';
    if (mk.type === 'qualif') return 'score';
    if (mk.type === 'overtime') return I.kind === 'buts' ? 'score' : detaille() ? 'mi' : '';
    if (s === 'fiche') return mk.type === 'pen' || mk.type === 'red' || mk.quoi === 'fouls' || mk.quoi === 'offs' ? (detaille() ? s : '') : s;
    if (s) return s;
    return (I.kind === 'buts' && !I.ot) || (mk.per === 'h1' && mk.type !== 'ht_most') || detaille() ? pause(sport) : '';
  }
  /** Ce marché, dans ce sport et cette compétition, se règlera-t-il tout seul ? Une qualification, pas toujours : sur deux matchs, le score du retour ne la dit pas. */
  function promet(sport, mk, comp) { return suit(sport) && tenable(sport, mk, comp); }
  function tenable(sport, mk, comp) { return couvre(sport, comp) && M().valid(mk) && mk.type !== 'qualif' && !!source(sport, mk); }
  /** Sans compte, rien n'est lu : un compte gratuit règlerait-il ce marché tout seul ? */
  function avecCompte(sport, mk, comp) { return !ouvert() && AVANT.sports.indexOf(sport) !== -1 && tenable(sport, mk, comp); }
  /** Un pari sur un joueur noté sans son match : les fiches de ce sport disent-elles qui joue où (js/joueurs.js) ? Seulement si le serveur les
   *  donne toutes (joueurs) : les autres sources comptent les demandes. */
  function cherchable(sport, mk) { return source(sport, mk) === 'fiche' && complet(); }
  /** « tennis, football, basket, rugby et NHL » : les sports réglés tout seuls pour ce compte ; avant la connexion, avec un compte gratuit. */
  function enClair() {
    var l = ['Tennis'].concat(ouvert() ? suivis() : AVANT.sports).map(function (n) {
      return n === 'Hockey' && !couvre(n, 'Ligue Magnus') ? 'NHL' : { 'Basketball': 'basket', 'Volleyball': 'volley', 'Football US': 'football US', 'MMA': 'MMA' }[n] || n.toLowerCase();
    });
    return l.length > 1 ? l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1] : l[0];
  }
  /** D'où vient la réponse pour ce match-là : après une prolongation au rugby, seul son déroulé dit le score des 80 minutes. */
  function sourceDe(sport, mk, e) {
    var q = source(sport, mk);
    return q === 'score' && e && sport === 'Rugby' && !e.score && e.d.p && complet() ? 'fiche' : q;
  }

  /* ── Les fiches (buteurs, joueurs, corners…) ──────────────────────────── */
  function cleFiche(e) { return e.id.slice(3); }
  /** La fiche d'un match : ce qu'elle contient, 'vide' (rien n'a été publié), null (pas encore là) ; undefined : pas demandée. */
  function fiche(e) { var x = F[cleFiche(e)]; return !x ? undefined : !x.v ? null : x.v.vide ? 'vide' : x.v; }
  /** l : [« football:2026-12-23:1234 »…]. Les demander les inscrit chez le serveur, même avant la fin du match. */
  function lireFiches(l) {
    l = l.filter(function (k) { var x = F[k.replace(/:\d{4}-\d{2}-\d{2}:/, ':')]; return !x || (!x.v && Date.now() - x.at > 5 * MIN); });
    if (!ouvert() || !l.length) return Promise.resolve();
    return enFile(async function () {
      for (; l.length; l = l.slice(LOT_F)) {
        var lot = l.slice(0, LOT_F), d = await demander('details=' + lot.join(','));
        lot.forEach(function (k) { k = k.replace(/:\d{4}-\d{2}-\d{2}:/, ':'); F[k] = { at: Date.now(), v: d.details[k] || null }; });
      }
    });
  }

  /* ── Ce qu'il reste à lire pour les paris en attente ──────────────────── */
  function reliee(s) { return !!(s && s.ev && /^as:/.test(s.ev.id) && s.ev.start && (!s.result || s.result === 'pending')); }
  /** Un match sorti de sa journée : les jours où il a pu être remis. */
  function suite(e) {
    var l = [], max = U.addDays(jourUTC(Date.now()), 1);
    for (var j = U.addDays(e.jour, 1), n = 0; n < 3 && j <= max; j = U.addDays(j, 1), n++) l.push(SLUG[e.sport] + ':' + j);
    return l;
  }
  function chaque(bets, fn) {
    (bets || []).forEach(function (b) {
      if (b && b.status === 'pending' && !b.manualLock) (b.selections || []).forEach(function (s) { if (reliee(s)) fn(s, b); });
    });
  }
  /** Les journées où chercher un match qui n'est plus dans la sienne : la veille, et les trois jours qui suivent. */
  function autour(ev) {
    var l = [], j = jourUTC(ev.start), max = U.addDays(jourUTC(Date.now()), 1);
    for (var n = -1; n < 4 && U.addDays(j, n) <= max; n++) l.push(ev.id.split(':')[1] + ':' + U.addDays(j, n));
    return l;
  }
  /** Ce match a-t-il quitté les résultats (reporté sans date, retiré) ? Un jour après son début, toutes ces journées-là ont été lues,
   *  entières, et il n'est dans aucune. Trop vieux pour le serveur : on ne le saura plus. */
  function perdu(ev, now) {
    var t = now || Date.now();
    return !parId(ev.id) && (ev.start < t - AGE * JOUR || (ev.start < t - JOUR && autour(ev).every(function (k) { return J[k] && J[k].su && J[k].at > ev.start + JOUR; })));
  }
  /** Déjà « à vérifier » : seul un score ou une fiche qui manquait peut encore arriver, dans les trois jours. */
  function clos(s, t) { return !!s.review && !(/^(?:prol|stats|muet|perdu)$/.test(s.review.reason) && t < s.ev.start + FICHE_MAX * JOUR); }
  /** Les journées à relire : celles des matchs reliés qui ont pu se finir. */
  function besoins(bets, now) {
    var t = now || Date.now(), vus = {}, min = U.addDays(jourUTC(t), -AGE);
    chaque(bets, function (s) {
      if (t < s.ev.start + FIN_MIN || clos(s, t)) return;
      var e = parId(s.ev.id), slug = s.ev.id.split(':')[1], sien = J[slug + ':' + jourUTC(s.ev.start)];
      [jourUTC(s.ev.start)].concat(e ? [e.jour] : []).forEach(function (j) { if (j >= min) vus[slug + ':' + j] = 1; });
      if (e && e.st === 'r') suite(e).forEach(function (k) { vus[k] = 1; });
      // Sa journée est lue et il n'y est plus : a-t-il seulement changé de jour ?
      if (!e && sien && sien.su && t > s.ev.start + JOUR) autour(s.ev).forEach(function (k) { if (k.slice(-10) >= min) vus[k] = 1; });
    });
    return Object.keys(vus).sort();
  }
  /** Les fiches qu'attendent les paris reliés, dès la veille du match. */
  function fiches(bets, now) {
    var t = now || Date.now(), vus = {};
    chaque(bets, function (s) {
      var p = s.ev.id.split(':'), sport = NOM[p[1]], e = parId(s.ev.id);
      if (clos(s, t) || sourceDe(sport, s.mk, e) !== 'fiche' || !M().valid(s.mk) || s.ev.start > t + JOUR || s.ev.start < t - AGE * JOUR) return;
      vus[p[1] + ':' + (e ? e.jour : jourUTC(s.ev.start)) + ':' + p[2]] = 1;
    });
    return Object.keys(vus).sort();
  }

  /* ── Un joueur dans la fiche ──────────────────────────────────────────── */
  /** Le même nom : « K. Mbappé » et « Kylian Mbappé », « Dani Olmo » et « Daniel Olmo Carvajal ». */
  function memeNom(x, y) {
    var a = M().motsNom(x), b = M().motsNom(y), c = a.length <= b.length ? a : b, l = (c === a ? b : a).slice(), plein = false;
    return c.length > 0 && c.slice().sort(function (u, v) { return v.length - u.length; }).every(function (m) {
      var i = l.indexOf(m);
      if (i !== -1) { if (m.length > 2) plein = true; }
      else l.some(function (w, j) { if (m.length === 1 || w.length === 1 ? w[0] === m[0] : Math.min(m.length, w.length) > 2 && (w.indexOf(m) === 0 || m.indexOf(w) === 0)) i = j; return i !== -1; });
      if (i !== -1) l.splice(i, 1);
      return i !== -1;
    }) && plein;
  }
  /** Le joueur de la liste que ce nom désigne : { j }, { flou: true } (ils sont deux) ou {} (pas dans la liste). */
  function trouver(nom, l, cle) {
    var k = M().cleJoueur(nom), x = l.filter(function (j) { return M().cleJoueur(j[cle]) === k; });
    if (!x.length) x = l.filter(function (j) { return memeNom(nom, j[cle]); });
    return x.length === 1 ? { j: x[0] } : x.length ? { flou: true } : {};
  }

  function nomDe(mk) { return String(mk.player || '').trim(); }
  function flou(mk) { return { doute: 'Plusieurs joueurs du match s\'appellent ' + nomDe(mk) + '.' }; }
  function hors(mk) { return { doute: nomDe(mk) + ' n\'est pas dans la feuille de match, ou pas sous ce nom.' }; }

  /**
   * « Yamal et Doué buteurs », « Dembélé ou Barcola buteur » : chacun se règle comme un buteur, puis les deux ensemble. Si un seul des deux a joué, le pari
   * est en général remboursé : l'abonné le vérifie sur son ticket. Aucun n'a joué : remboursé.
   */
  function deuxJoueurs(mk, f, prol) {
    var l = M().joueurs(mk), tous = mk.type === 'p_goalduo';
    var v = l.map(function (n) { return joueurFoot({ type: 'p_goal', player: n }, f, prol) || { doute: '' }; });
    function qui(cle) { return l.filter(function (n, i) { return cle(v[i]); }); }
    var oui = qui(function (x) { return x.oui === true; }), non = qui(function (x) { return x.oui === false; }), absents = qui(function (x) { return x.absent; }), doute = v.filter(function (x) { return x.doute != null; })[0];
    if (absents.length === 2) return { absent: true, dit: l.join(' et ') + ' n\'ont pas joué' };
    if (doute) return doute;
    if (absents.length) return { doute: absents[0] + ' n\'a pas joué' + (oui.length ? ', ' + oui[0] + ' a marqué' : ', ' + non[0] + ' n\'a pas marqué') + '. Quand un des deux ne joue pas, ce pari est en général remboursé : regarde ton ticket.' };
    return { oui: tous ? !non.length : !!oui.length, dit: !non.length ? oui.join(' et ') + ' ont marqué tous les deux' : !oui.length ? 'Ni ' + non.join(' ni ') + ' n\'a marqué' : oui[0] + ' a marqué, pas ' + non[0] };
  }

  /** Football : { absent } | { oui } | { n } | { doute: pourquoi }. prol : une prolongation a été jouée, les statistiques la comptent. */
  function joueurFoot(mk, f, prol) {
    if (M().duo(mk)) return deuxJoueurs(mk, f, prol);
    var J1 = Array.isArray(f.joueurs) ? f.joueurs : [], buts = (Array.isArray(f.buts) ? f.buts : []).filter(function (b) { return b.m <= 90; }), siens = buts.filter(function (b) { return b.t !== 'csc'; });
    var r = trouver(nomDe(mk), J1, 'n'), j = r.j;
    // Pas de liste de joueurs : les buteurs et les passeurs ont au moins leur nom.
    if (!J1.length) {
      r = trouver(nomDe(mk), siens.reduce(function (l, b) { [b.j, b.p].forEach(function (n) { if (n && !l.some(function (x) { return x.n === n; })) l.push({ n: n }); }); return l; }, []), 'n');
      j = r.j;
    }
    if (r.flou) return flou(mk);
    /** Les buts disent parfois « A. Lacazette », la composition « Alexandre Lacazette » (nom) : lui, si personne d'autre ne peut s'appeler ainsi. */
    function est(n, nom) {
      return !!n && (n === nom || M().cleJoueur(n) === M().cleJoueur(nom) || (memeNom(n, nom) && !J1.some(function (y) { return y.n !== nom && memeNom(n, y.n); })));
    }
    function lui(n) { return !!j && est(n, j.n); }
    var nb = siens.filter(function (b) { return lui(b.j); }).length, np = siens.filter(function (b) { return lui(b.p); }).length;
    var joue = !!j && j.min > 0, banc = !!j && j.min === 0;
    /** A-t-il fait une passe décisive ? 'oui', 'non', 'doute' ; '' : la liste des buts seule le dit. Le serveur récent (reg) lit ses
     *  statistiques, plus sûres que la liste, qui oublie des passeurs ; mais elles comptent la prolongation, s'il y en a eu une. */
    function passe() {
      if (np) return 'oui';
      if (typeof f.reg !== 'boolean' || !j || !(j.p >= 0)) return '';
      var tard = (f.buts || []).filter(function (b) { return b.m > 90 && lui(b.p); }).length;
      return j.p <= tard ? 'non' : f.reg ? 'oui' : 'doute';
    }
    var p = passe(), douteuse = { doute: 'Sa passe décisive a pu être faite en prolongation, qui ne compte pas dans ton pari.' };
    /** Il ne l'a pas fait : s'il a joué, et si la feuille est complète. */
    function non(sur) {
      if (!j) return hors(mk);
      if (banc) return { absent: true };
      if (!joue) return { doute: 'Rien ne dit si ' + nomDe(mk) + ' est entré en jeu.' };
      return sur ? { oui: false } : { doute: 'La liste des buteurs publiée est incomplète.' };
    }
    /**
     * « Dembélé ou son remplaçant marque » (Parions Sport) : son remplaçant direct compte, pas le remplaçant du remplaçant. Le joueur doit débuter
     * le match, sinon c'est remboursé. f.remp : [[sorti, entré], …], quand la feuille le dit ; sans elle, le but d'un joueur entré en jeu dans la
     * même équipe ne dit pas pour qui il est entré.
     */
    function remplacant() {
      var n = nomDe(mk), perdu = non(f.complet && (prol || nb || !(j && j.b > 0))), sorti, l;
      if (!joue) return nb ? { doute: n + ' a marqué. La composition n\'a pas été publiée : s\'il a débuté le match, c\'est gagné.' } : perdu;
      if (j.tit !== 1) return { doute: n + ' n\'a pas débuté le match' + (nb ? ', mais il a marqué' : '') + '. Ce pari demande un titulaire : il est en général remboursé. Regarde ton ticket.' };
      if (nb) return { oui: true, dit: n + ' a marqué' };
      if (perdu.oui !== false) return perdu;
      if (Array.isArray(f.remp)) {
        sorti = f.remp.filter(function (x) { return lui(x[0]); })[0];
        return sorti && siens.some(function (b) { return est(b.j, sorti[1]); }) ? { oui: true, dit: sorti[1] + ', entré à la place de ' + n + ', a marqué' } : perdu;
      }
      l = siens.filter(function (b) { var y = trouver(b.j || '', J1, 'n').j; return b.c === j.c && !(y && y.tit === 1); }).map(function (b) { return b.j || 'Un joueur'; }).filter(function (x, i, tous) { return tous.indexOf(x) === i; });
      return !l.length ? perdu : { doute: l.join(' et ') + (l.length > 1 ? ', entrés en cours de match, ont marqué : c\'est gagné si l\'un d\'eux' : ', entré en cours de match, a marqué : c\'est gagné s\'il') + ' a remplacé ' + n + ', perdu sinon.' };
    }
    switch (mk.type) {
      // Un but de plus dans ses statistiques que dans la liste : l'un des deux se trompe.
      case 'p_goal': return nb ? { oui: true } : non(f.complet && (prol || !(j && j.b > 0)));
      case 'p_goalsub': return remplacant();
      // En 1re mi-temps, arrêts de jeu compris (45+2). Entré plus tard, il n'a pas pu marquer avant : perdu ou remboursé, selon le bookmaker.
      case 'p_goalh1': {
        if (siens.some(function (b) { return b.m <= 45 && lui(b.j); })) return { oui: true };
        return joue && j.tit !== 1 ? { doute: nomDe(mk) + ' n\'a pas débuté le match : selon les bookmakers, c\'est remboursé ou perdu.' } : non(f.complet && (prol || nb || !(j && j.b > 0)));
      }
      case 'p_goals2': return nb > 1 ? { oui: true } : non(f.complet && (prol || !(j && j.b > 1)));
      case 'p_first': {
        if (!f.complet) return j ? { doute: 'La liste des buteurs publiée est incomplète.' } : hors(mk);
        if (siens[0] && lui(siens[0].j)) return { oui: true };
        // Entré en cours de jeu : remboursé ou perdu, selon le bookmaker et la minute du premier but.
        return joue && j.tit !== 1 ? { doute: nomDe(mk) + ' n\'a pas débuté le match : selon les bookmakers, c\'est remboursé ou perdu.' } : non(true);
      }
      case 'p_assist': return p === 'oui' ? { oui: true } : p === 'doute' ? douteuse : non(p === 'non' || (f.complet && (prol || !(j && j.p > 0))));
      case 'p_goalassist': return nb || p === 'oui' ? { oui: true } : p === 'doute' ? douteuse : non(f.complet && (prol || !(j && (j.b > 0 || (!p && j.p > 0)))));
      case 'p_card': return j && j.k === 1 ? { oui: true } : non(!!j && j.k === 0);
      case 'p_shots': case 'p_sot': {
        var n = j && j[mk.type === 'p_sot' ? 'tc' : 't'];
        if (!joue || n == null) return !j || banc ? non(false) : { doute: 'Ses tirs n\'ont pas été publiés.' };
        return prol ? { doute: 'Ses statistiques comptent la prolongation, pas ton pari.' } : { n: n };
      }
      default: return null;
    }
  }
  function joueurBasket(mk, f) {
    var r = trouver(nomDe(mk), f.joueurs || [], 'n'), j = r.j, n;
    if (r.flou) return flou(mk);
    if (!j) return hors(mk);
    if (!j.min) return { absent: true };
    n = [j.pts, j.reb, j.pd, j.int, j.ctr].filter(function (x) { return x >= 10; }).length;
    switch (mk.type) {
      case 'p_pts': return { n: j.pts };
      case 'p_reb': return { n: j.reb };
      case 'p_ast': return { n: j.pd };
      case 'p_3pt': return { n: j.p3 };
      case 'p_pra': return { n: j.pts + j.reb + j.pd };
      case 'p_pr': return { n: j.pts + j.reb };
      case 'p_pa': return { n: j.pts + j.pd };
      case 'p_dd': return { oui: n >= 2 };
      // Le troisième « double » peut venir des contres ou des interceptions, que toutes les fiches ne donnent pas.
      case 'p_tdbl': return n === 2 && (j.int == null || j.ctr == null) ? { doute: nomDe(mk) + ' a un double-double (' + j.pts + ' points, ' + j.reb + ' rebonds, ' + j.pd + ' passes). Les contres et les interceptions ne sont pas publiés.' } : { oui: n > 2 };
      default: return null;
    }
  }
  function joueurUS(mk, f) {
    var r = trouver(nomDe(mk), f.joueurs || [], 'n'), j = r.j;
    if (r.flou) return flou(mk);
    // Seuls ceux qui ont au moins une statistique y sont.
    if (!j) return hors(mk);
    var champ = { p_passyd: 'yp', p_rushyd: 'yc', p_recyd: 'yr', p_rec: 'rec', p_passtd: 'tdp' }[mk.type];
    if (champ) return { n: j[champ] };
    // tds : qui a marqué chaque touchdown, dans l'ordre.
    var tds = Array.isArray(f.tds) ? f.tds.map(function (x) { return x.n === j.n || memeNom(x.n, j.n); }) : null;
    if (mk.type === 'p_td1') return tds ? { oui: !!tds[0] } : { doute: 'L\'ordre des touchdowns n\'a pas été publié.' };
    if (tds && mk.type === 'p_td2') return { oui: tds.filter(Boolean).length > 1 };
    // td : à la course ou sur une passe reçue ; ta : aussi sur un retour, une interception ou un ballon ramassé, on ne sait pas combien.
    if (mk.type === 'p_td') return { oui: j.td > 0 || j.ta > 0 };
    return mk.type !== 'p_td2' ? null : j.td > 1 || !j.ta ? { oui: j.td > 1 } : { doute: nomDe(mk) + ' a aussi marqué sur un retour ou une interception. La feuille de match ne dit pas combien de fois.' };
  }
  /** Hockey : les buts et leurs passeurs ; avec la fiche complète, tous ceux qui ont joué et leurs tirs. Sans elle, rien ne dit si un joueur sans but ni passe a joué. */
  function joueurHockey(mk, f) {
    var buts = f.buts || [], feuille = Array.isArray(f.joueurs) ? f.joueurs : [], noms = feuille.slice();
    buts.forEach(function (b) { [b.j].concat(b.p || []).forEach(function (n) { if (n && !noms.some(function (x) { return x.n === n; })) noms.push({ n: n }); }); });
    var r = trouver(nomDe(mk), noms, 'n'), j = r.j;
    if (r.flou) return flou(mk);
    if (!j && feuille.length) return hors(mk);
    if (j && j.min === 0) return { absent: true };
    function lui(n) { return !!j && n === j.n; }
    function compte(l) { return { b: l.filter(function (b) { return lui(b.j); }).length, p: l.filter(function (b) { return (b.p || []).some(lui); }).length }; }
    var regle = compte(buts.filter(function (b) { return b.q < 4; })), apres = compte(buts.filter(function (b) { return b.q > 3; })), premier = buts[0];
    var absent = { doute: nomDe(mk) + ' n\'a ni but ni passe dans ce match. S\'il a joué, c\'est perdu ; sinon, c\'est en général remboursé.' };
    var plus = { doute: 'Son but ou sa passe en prolongation compte chez certains bookmakers, pas chez tous.' };
    /** x dans les trois tiers, y avec la prolongation : réglé si ça ne change rien au pari. */
    function deux(x, y, doute) {
      function sort(n) { return BK.Settle.evaluatePlayer(mk, { n: n }); }
      return x === y || sort(x) === sort(y) ? { n: y } : doute;
    }
    switch (mk.type) {
      case 'p_goal': return regle.b ? { oui: true } : apres.b ? plus : j ? { oui: false } : absent;
      case 'p_goals2': return regle.b > 1 ? { oui: true } : regle.b + apres.b > 1 ? plus : j ? { oui: false } : absent;
      case 'p_first': return premier && lui(premier.j) ? (premier.q < 4 ? { oui: true } : plus) : j ? { oui: false } : absent;
      case 'p_ast': return j ? deux(regle.p, regle.p + apres.p, plus) : absent;
      case 'p_pts': return j ? deux(regle.p + regle.b, regle.p + regle.b + apres.p + apres.b, plus) : absent;
      case 'p_sot': return !j || j.t == null ? { doute: 'Ses tirs n\'ont pas été publiés.' }
        : deux(j.t, j.tt == null ? j.t : j.tt, { doute: nomDe(mk) + ' a ' + j.t + ' tir' + (j.t > 1 ? 's' : '') + ' cadré' + (j.t > 1 ? 's' : '') + ' dans le temps réglementaire, ' + j.tt + ' avec la prolongation. Elle compte chez certains bookmakers, pas chez tous.' });
      default: return null;
    }
  }
  /** Rugby : les essais dans l'ordre, et les points de chacun quand rien ne manque à la liste (complet). */
  function joueurRugby(mk, f) {
    var essais = f.essais || [], l = Array.isArray(f.joueurs) && f.joueurs.length ? f.joueurs : essais.reduce(function (o, x) { if (x.j && !o.some(function (y) { return y.n === x.j; })) o.push({ n: x.j }); return o; }, []);
    var r = trouver(nomDe(mk), l, 'n'), j = r.j, nb;
    if (r.flou) return flou(mk);
    if (!j) return hors(mk);
    if (j.min === 0) return { absent: true };
    nb = essais.filter(function (x) { return x.j === j.n && !(x.per > 2); }).length;
    var troue = { doute: 'La liste des marqueurs publiée est incomplète.' };
    switch (mk.type) {
      case 'p_try': return nb ? { oui: true } : f.complet ? { oui: false } : troue;
      case 'p_try2': return nb > 1 ? { oui: true } : f.complet ? { oui: false } : troue;
      case 'p_try1':
        if (!f.complet) return troue;
        if (essais[0] && essais[0].j === j.n) return { oui: true };
        return j.tit === 1 ? { oui: false } : { doute: nomDe(mk) + ' n\'a pas débuté le match : selon les bookmakers, c\'est remboursé ou perdu.' };
      case 'p_pts': return j.pts >= 0 ? { n: j.pts } : { doute: 'Ses points n\'ont pas été publiés.' };
      default: return null;
    }
  }
  /** Baseball : les frappeurs et les lanceurs. Entré en cours de match, un joueur est souvent remboursé, pas toujours. */
  function joueurBaseball(mk, f) {
    var r = trouver(nomDe(mk), f.joueurs || [], 'n'), j = r.j, lance = mk.type === 'p_ks', n;
    if (r.flou) return flou(mk);
    if (!j) return hors(mk);
    n = lance ? j.k : mk.type === 'p_hr' ? j.hr : j.h;
    if (n == null) return { doute: lance ? nomDe(mk) + ' n\'a pas lancé dans ce match.' : 'Ses frappes n\'ont pas été publiées.' };
    if (lance ? j.tl !== 1 : j.tit !== 1) return { doute: nomDe(mk) + ' n\'a pas débuté le match : selon les bookmakers, c\'est remboursé ou réglé comme d\'habitude.' };
    return mk.type === 'p_hr' ? { oui: n > 0 } : { n: n };
  }
  function joueur(mk, sport, f, prol) {
    var fn = { 'Football': joueurFoot, 'Basketball': joueurBasket, 'Football US': joueurUS, 'Hockey': joueurHockey, 'Rugby': joueurRugby, 'Baseball': joueurBaseball }[sport];
    return fn ? fn(mk, f, prol) : null;
  }

  /* ── Ce que devient un marché ─────────────────────────────────────────── */
  /** « PSG 2-1 OM », « Jones gagne ». a, b : les camps tels qu'ils sont écrits dans le pari. */
  function dire(e, a, b) {
    var s = e.score || e.d.p;
    if (e.sport === 'MMA') return e.d.g === 1 ? a + ' gagne' : e.d.g === 2 ? b + ' gagne' : e.d.g === 0 ? 'Combat sans vainqueur' : '';
    if (!s) return '';
    // Hockey : le score du temps réglementaire, puis qui l'emporte au bout.
    return a + ' ' + s[0] + '-' + s[1] + ' ' + b + (s[0] === s[1] && e.sport === 'Hockey' && e.d.g ? ' (' + (e.d.g === 1 ? a : b) + ' après prol./TAB)' : '');
  }
  /** Les faits du match, tels que js/settle.js les attend : {a, b, ot} ou {winner}, avec la mi-temps et ce que la fiche ajoute. */
  function faits(e, f, prol) {
    var s = e.score || (f && duo(f.regle)), points = BK.Sports.kind(e.sport) === 'points', r = e.sport === 'MMA' ? { winner: e.d.g === 1 ? 'A' : e.d.g === 2 ? 'B' : 'X' } : { a: s ? s[0] : null, b: s ? s[1] : null, ot: e.d.g === 1 ? 'A' : e.d.g === 2 ? 'B' : undefined };
    r.m = e.d.m || (f && duo(f.mt)); r.q = e.d.q; r.p = e.d.p; r.t = e.d.t; r.v = e.d.v; r.comp = e.comp;
    // Prolongation : un score après elle ; au basket et en NFL, une cinquième période. Des tirs au but seuls n'en disent rien, sauf si le serveur sait qu'il n'y en a pas eu (e).
    r.prol = points && r.q && r.q.length >= 4 ? r.q.length > 4 : e.d.p ? true : e.d.e === 0 ? false : points || !s || e.d.t ? undefined : false;
    if (!f) return r;
    // Arrêté avant la limite, sans que la source dise comment : « lim ».
    if (e.sport === 'MMA') { r.fin = f.fin || (f.avant ? 'lim' : undefined); r.round = f.round; r.minute = f.minute; return r; }
    var x = f.stats || {}, buts = (f.buts || []).filter(function (b) { return b.m <= 90; }), n = f.pens;
    // Les statistiques comptent la prolongation ; les cartons du serveur récent (reg), datés, s'arrêtent à la 90e.
    if (!prol) { r.corners = duo(x.corners); r.tirs = duo(x.tirs); r.cadres = duo(x.cadres); r.fautes = duo(x.fautes); r.horsjeu = duo(x.horsjeu); }
    if (!prol || f.reg === false) { r.jaunes = duo(x.jaunes); r.rouges = duo(x.rouges) || (r.jaunes ? [0, 0] : null); }
    if (f.complet) { r.premier = buts.length ? buts[0].c : 'X'; r.dernier = buts.length ? buts[buts.length - 1].c : 'X'; r.mene = avances(buts); }
    // Un penalty, un carton rouge : vus dans le déroulé du match, ils ont eu lieu. « Aucun » : seulement si le serveur les a comptés.
    r.pen = buts.some(function (b) { return b.t === 'pen'; }) || n > 0 ? true : n === 0 ? false : undefined;
    r.exclu = f.exclus > 0 || f.exclus === 0 ? f.exclus : r.rouges && r.rouges[0] + r.rouges[1] ? r.rouges[0] + r.rouges[1] : undefined;
    return r;
  }
  /** La plus grande avance de chaque équipe pendant le match, d'après ses buts dans l'ordre : [au moins, au plus] pour A, puis pour B. Deux buts de la
   *  même minute : on ne sait pas lequel est venu le premier, les deux ordres comptent. */
  function avances(buts) {
    var o = [[0, 0], [0, 0]], d = 0, i = 0, j, a, b;
    while (i < buts.length) {
      for (a = b = 0, j = i; j < buts.length && buts[j].m === buts[i].m && (buts[j].x || 0) === (buts[i].x || 0); j++) { if (buts[j].c === 'A') a++; else b++; }
      o[0] = [Math.max(o[0][0], d + a - b), Math.max(o[0][1], d + a)];
      o[1] = [Math.max(o[1][0], b - a - d), Math.max(o[1][1], b - d)];
      d += a - b; i = j;
    }
    return o;
  }
  /** Les statistiques de ce match comptent-elles une prolongation ? Le serveur récent le dit dans la fiche (reg). */
  function avecProl(e, f) { return f && typeof f.reg === 'boolean' ? !f.reg : !!(e.d.p || (e.d.t && e.d.e !== 0)); }
  /**
   * Le sort d'une ligne reliée à ce match : { res, dit } réglée ; { revue } à
   * trancher à la main ; null : pas encore. ev : la photo du match dans le pari.
   */
  function juger(mk, e, ev, now) {
    var t = now || Date.now(), txt = dire(e, ev.a, ev.b), q, f = null, v, res, lue = J[SLUG[e.sport] + ':' + e.jour];
    function revue(reason, dit) { return { revue: dit ? { reason: reason, score: txt, dit: dit } : { reason: reason, score: txt } }; }
    if (e.st === 'n') return { res: 'void', dit: 'Match annulé' };
    // Sorti de sa journée : on regarde d'abord s'il a seulement changé de jour.
    if (e.st === 'r') return lues(suite(e)) ? revue('report') : null;
    if (Math.abs(e.start - ev.start) > REPORT) return revue('report');
    if (e.st === 'x') return revue('arrete');
    // Un jour après, toujours « à venir » (trois jours après, « en jeu ») : ce résultat-là n'a jamais été publié.
    if (e.st !== 'f') return lue && lue.at > e.start + (e.st === 'v' ? 1 : 3) * JOUR ? revue('muet') : null;
    if (!M().valid(mk)) return revue('libre');
    q = sourceDe(e.sport, mk, e);
    if (!q) return revue(M().surJoueur(mk) ? 'joueur' : 'libre');
    if (e.sport === 'MMA') {
      if (e.d.g == null) return t < e.start + CORRIGE ? null : revue('stats');
      // Ni vainqueur ni perdant : nul (remboursé) ou combat sans décision, ce n'est pas toujours la même règle.
      if (!e.d.g && mk.type !== 'fight_dec' && mk.type !== 'rounds') return revue('nul');
    }
    function sort() {
      var r = faits(e, f, avecProl(e, f)), res = M().surJoueur(mk) ? null : BK.Settle.evaluateTeam(mk, r, e.sport);
      return res && { res: res, dit: M().releve(mk, r, ev.a, ev.b, e.sport) || txt };
    }
    // Le score suffit parfois : à 2-0, on sait qui a marqué en premier.
    if ((v = sort())) return v;
    // Match aller, match retour : le score d'un seul match ne dit pas qui passe.
    if (mk.type === 'qualif' && e.score) return revue('qualif');
    if (mk.type === 'win_match' && e.score) return revue('egal');
    if (q !== 'fiche') return t < e.start + CORRIGE ? null : revue(q === 'score' ? 'prol' : 'stats');        // le score, la mi-temps qui manque arrive souvent dans la journée
    f = fiche(e);
    if (f === undefined || (!f && t < e.start + FICHE_MAX * JOUR)) return null;
    if (!f || f === 'vide') return revue('stats');
    if (!M().surJoueur(mk)) return sort() || revue('stats');
    v = joueur(mk, e.sport, f, avecProl(e, f));
    res = v && !v.doute ? BK.Settle.evaluatePlayer(mk, v) : null;
    return res ? { res: res, dit: M().constat(mk, v) } : revue('joueur', v && v.doute);
  }

  BK.Resultats = {
    SLUG: SLUG, AGE: AGE, ouvert: ouvert, suivis: suivis, suit: suit, cles: cles, lire: lire, lues: lues, entieres: entieres, tous: function () { return tous().l; }, parId: parId,
    agenda: agenda, agendaLu: agendaLu, connu: connu, source: source, promet: promet, avecCompte: avecCompte, cherchable: cherchable, enClair: enClair, detaille: detaille, lireFiches: lireFiches, fiche: fiche,
    couvre: couvre, besoins: besoins, fiches: fiches, juger: juger, perdu: perdu, dire: dire, memeNom: memeNom, joueur: joueur, REPORT: REPORT,
    /** Change à chaque lecture, réussie ou non : ce qui en dépend se redessine. */
    gen: function () { return gen; },
    muet: function () { return rate > 0 && !lit; }
  };
})(window.BK = window.BK || {});
