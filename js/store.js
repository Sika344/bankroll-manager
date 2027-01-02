/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — état, persistance et synchro (BK.Store)

   Deux endroits où vivent les paris :

   1. L'APPAREIL (mode « device ») — pour tout le monde, sans compte. Tout
      est gardé dans ce navigateur ; export / import pour changer d'appareil.
      Au premier passage, les paris du Bankroll Manager de juillet
      (bkm_state_v1, même adresse) sont repris tels quels.

   2. LE COMPTE (mode « cloud ») — compte qui a l'ACCÈS : abonné Bankroll à
      5 €/mois, ou MatchUp Premium (inclus). C'est le serveur qui le dit
      (api/bankroll de MatchUp : réponse « acces »). Le serveur fait foi ; le
      navigateur garde une copie (affichage instantané, hors connexion) et une
      FILE d'écritures non encore confirmées. Une écriture ne sort de la file
      que sur réponse OK : rien ne se perd si le réseau tombe ou si le jeton
      expire.

   ESSAI GRATUIT (20/12/2026) : sans accès, BK.CONF.ESSAI paris (20) sur
   l'appareil. Au-delà, addBet refuse (erreur code « essai », le site ouvre
   l'offre). Les paris déjà là restent lisibles, réglables, modifiables,
   exportables ; l'import (restauration d'une sauvegarde) et la recopie d'un
   ancien compte ne sont pas bornés : on ne prend pas les données en otage.

   Passages de l'un à l'autre, toujours sans perte :
     - abonné qui se connecte avec des paris sur l'appareil → proposition de
       les ajouter à son compte (jamais en silence : l'appareil peut être
       partagé) ;
     - compte sans accès qui a des paris sur le serveur (ancien abonné) →
       proposition de les copier sur l'appareil ;
     - accès qui s'arrête pendant la session (403) → les paris passent sur
       l'appareil automatiquement, la synchro s'arrête ;
     - synchro pas encore activée (table absente) → appareil, sans bruit.

   MOUVEMENTS (21/12/2026) : dépôts, retraits, soldes réels et freebets des
   bookmakers (js/soldes.js), dans S.state.mvts. Ils voyagent avec les paris
   (mêmes lignes côté serveur, marquées kind: 'mvt', même file d'envoi), mais
   ne sont JAMAIS des paris : le serveur les rend à part (« mouvements »), et
   une réponse d'un serveur d'avant, qui les mêlerait aux paris, est triée
   ici. Un mouvement ne compte pas dans l'essai gratuit.

   PLUSIEURS BANKROLLS (21/12/2026) : la principale (settings.initialBankroll,
   nom settings.nomPrincipale) et jusqu'à MAX_BK autres (settings.bankrolls :
   {id, nom, initial}). Un pari, un dépôt ou un retrait porte « bk » (id de
   sa bankroll, '' = la principale ; id inconnu = la principale). La
   bankroll affichée (scope : '', un id, ou '*' = vue d'ensemble) est gardée
   sur l'appareil ; vue() rend l'état qu'elle montre (paris, apports et
   départ filtrés) pour les chiffres. Les soldes des sites, les scores et les
   garde-fous de jeu responsable restent sur tout (S.state).
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U;
  var LOT = 200;
  var RESULTS = ['pending', 'won', 'lost', 'void', 'halfwon', 'halflost'];
  var LOT_RX = /^[a-z0-9]{6,12}$/;
  var STATUSES = ['pending', 'won', 'lost', 'halfwon', 'halflost', 'void', 'cashout'];
  var ID_RX = /^[A-Za-z0-9_-]{6,64}$/;
  var BKID_RX = /^b[a-z0-9]{5,15}$/;          // id d'une bankroll en plus
  var COPIE_RX = /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{6,64}$/;   // « Je l'ai aussi » : le pari d'un pote
  var MAX_BK = 9;                             // bankrolls en plus de la principale
  var K = {
    device: 'bk_device_v2',
    scope: 'bk_scope_v1',                     // bankroll affichée sur cet appareil
    v1: 'bkm_state_v1',                       // Bankroll Manager de juillet
    flags: 'bk_flags_v2',
    cache: function (uid) { return 'bk_cloud_v2:' + uid; },
    queue: function (uid) { return 'bk_queue_v2:' + uid; }
  };

  function defaults() {
    return {
      settings: {
        initialBankroll: 0, unitValue: 0, currency: 'EUR',
        maxStakePct: 5, monthlyLossLimit: null, lossStreakAlert: 5,
        pauseUntil: null, pauseStart: null,
        defaultBook: '', customBooks: [], initialized: false,
        bankrolls: [], nomPrincipale: '',
        // Unité : une somme fixe (unitValue), un % (unitPct) de la bankroll de départ, qui ne bouge plus ('depart'), ou de celle du moment ('pct').
        unitMode: 'fixe', unitPct: 1,
        maxExposurePct: null, maxBetsDay: null,
        lots: {}                                // de combien chaque transfert a fait reculer la bankroll de départ (departLot)
      },
      bets: [],
      mvts: []
    };
  }

  var S = {
    state: defaults(),
    device: null,        // jeu de l'appareil {settings, bets, meta}
    mode: 'device',      // device | cloud | demo
    reason: 'anon',      // en mode device : anon | free | unavailable | lapsed | pending
    uid: null,           // compte synchronisé (mode cloud)
    account: null,       // compte connecté, synchronisé ou non
    sync: { status: 'device', pending: 0, error: null, lastOk: null },
    offers: { merge: 0, copy: null },
    // Ce que le serveur dit du compte connecté (api/bankroll) : connu = une
    // réponse reçue depuis la connexion.
    access: noAccess(),
    lecture: false,      // lecture du compte en cours
    luA: 0,              // début de la dernière lecture réussie (ms)
    notice: null,
    _before: null,
    _listeners: []
  };

  function noAccess() { return { connu: false, premium: false, acces: false, abonnement: null, paiement: false, formules: null, scores: [], detail: false, serv: false }; }
  function on(fn) { S._listeners.push(fn); }
  function emit(reason) { S._listeners.forEach(function (fn) { try { fn(reason); } catch (e) { console.error('[bk/store]', e); } }); }

  /* ── Stockage local (toujours sous try : navigation privée, quota…) ───── */
  function readLS(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
    catch (_) { return fallback; }
  }
  /** silencieux : l'échec est traité par l'appelant (copie du compte, file
   *  d'envoi) ; sinon il est annoncé, car les paris ne sont nulle part ailleurs. */
  function writeLS(key, val, silencieux) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) {
      console.warn('[bk/store] stockage local indisponible', e && e.message);
      if (!silencieux) S.notice = { type: 'err', text: 'Ton navigateur refuse d\'enregistrer (navigation privée ou mémoire pleine) : exporte tes paris pour ne pas les perdre.' };
      return false;
    }
  }
  function removeLS(key) { try { localStorage.removeItem(key); } catch (_) { /* rien */ } }

  function flags() { return readLS(K.flags, {}) || {}; }
  function setFlag(name, uid, val) {
    var f = flags(); f[name] = f[name] || {};
    if (val) f[name][uid] = Date.now(); else delete f[name][uid];
    writeLS(K.flags, f);
  }
  function flag(name, uid) { var f = flags(); return !!(f[name] && f[name][uid]); }

  function cleanSettings(s) {
    var d = defaults().settings, o = Object.assign({}, d, s || {});
    o.currency = ['EUR', 'USD', 'GBP'].indexOf(o.currency) !== -1 ? o.currency : 'EUR';
    ['initialBankroll', 'unitValue'].forEach(function (k) { o[k] = U.num(o[k]) || 0; });
    ['maxStakePct', 'monthlyLossLimit', 'lossStreakAlert'].forEach(function (k) { o[k] = U.num(o[k]); });
    o.defaultBook = str(o.defaultBook, 40);
    o.customBooks = (Array.isArray(o.customBooks) ? o.customBooks : []).map(function (b) { return String(b == null ? '' : b).trim().slice(0, 40); })
      .filter(function (b, i, a) { return b && a.indexOf(b) === i; }).slice(0, 30);
    ['pauseUntil', 'pauseStart'].forEach(function (k) { o[k] = isFinite(Date.parse(o[k] || '')) ? new Date(Date.parse(o[k])).toISOString() : null; });
    var vus = {};
    o.bankrolls = (Array.isArray(o.bankrolls) ? o.bankrolls : []).map(function (b) {
      b = b && typeof b === 'object' ? b : {};
      return { id: BKID_RX.test(String(b.id || '')) ? String(b.id) : '', nom: String(b.nom == null ? '' : b.nom).trim().slice(0, 30), initial: Math.max(0, U.num(b.initial) || 0) };
    }).filter(function (b) { if (!b.id || !b.nom || vus[b.id]) return false; vus[b.id] = 1; return true; }).slice(0, MAX_BK);
    o.nomPrincipale = String(o.nomPrincipale == null ? '' : o.nomPrincipale).trim().slice(0, 30);
    o.unitMode = o.unitMode === 'pct' || o.unitMode === 'depart' ? o.unitMode : 'fixe';
    var up = U.num(o.unitPct); o.unitPct = up > 0 ? Math.min(20, +up.toFixed(2)) : 1;
    // Un % du départ : sa valeur est aussi écrite, pour ce qui ne lit qu'elle (mode potes, retour à une somme fixe).
    if (o.unitMode === 'depart' && U.num(o.initialBankroll) > 0) o.unitValue = +(U.num(o.initialBankroll) * o.unitPct / 100).toFixed(2);
    var me = U.num(o.maxExposurePct); o.maxExposurePct = me > 0 ? Math.min(100, +me.toFixed(1)) : null;
    var mj = U.num(o.maxBetsDay); o.maxBetsDay = mj >= 1 ? Math.min(99, Math.round(mj)) : null;
    var lo = o.lots && typeof o.lots === 'object' ? o.lots : {};
    o.lots = {};
    Object.keys(lo).filter(function (k) { return LOT_RX.test(k) && isFinite(lo[k]) && +lo[k]; }).sort().slice(-20).forEach(function (k) { o.lots[k] = +(+lo[k]).toFixed(2); });
    return o;
  }

  function readDevice() {
    var d = readLS(K.device, null) || {};
    var t = trier(Array.isArray(d.bets) ? d.bets : []);
    return { settings: cleanSettings(d.settings), bets: t.bets, mvts: (Array.isArray(d.mvts) ? d.mvts : []).filter(estMvt).concat(t.mvts),
      meta: d.meta && typeof d.meta === 'object' ? d.meta : {} };
  }
  function writeDevice() {
    var d = S.device;
    writeLS(K.device, { settings: d.settings, bets: d.bets, mvts: d.mvts || [], meta: d.meta, at: new Date().toISOString() });
  }
  function persist() {
    if (S.mode === 'device') { writeDevice(); return; }
    if (S.mode === 'cloud' && S.uid) {
      // Copie locale du compte : un confort (affichage immédiat), le compte
      // garde tout. Mémoire pleine (gros import) : elle laisse la place à la
      // file d'envoi, et revient quand la file est vidée.
      if (writeLS(K.cache(S.uid), { settings: S.state.settings, bets: S.state.bets, mvts: S.state.mvts || [], at: new Date().toISOString() }, true)) delete sansCopie[S.uid];
      else { removeLS(K.cache(S.uid)); sansCopie[S.uid] = true; }
    }
  }

  /* ── Modèle ───────────────────────────────────────────────────────────── */
  function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); }

  function cleanMk(mk) {
    if (!mk || typeof mk !== 'object' || !BK.Markets.NEEDS[mk.type]) return null;
    var o = { type: mk.type };
    if (mk.side === 'A' || mk.side === 'B') o.side = mk.side;
    // Nul : seulement là où il est une issue (1N2, handicap à 3 issues, résultat à la mi-temps…).
    else if (mk.side === 'X' && BK.Markets.NEEDS[mk.type].indexOf('side3') !== -1) o.side = 'X';
    if (mk.ou === 'over' || mk.ou === 'under') o.ou = mk.ou;
    var l = U.num(mk.line); if (l != null) o.line = l;
    if (typeof mk.score === 'string') o.score = mk.score.replace(/\s/g, '').slice(0, 7);
    if (mk.yes === true || mk.yes === false) o.yes = mk.yes;
    if (mk.dc === '1X' || mk.dc === '12' || mk.dc === 'X2') o.dc = mk.dc;
    if (mk.par === 'even' || mk.par === 'odd') o.par = mk.par;
    if (mk.type === 'ht_ft' && /^[ABX][ABX]$/.test(String(mk.mf || ''))) o.mf = mk.mf;
    if (BK.Markets.NEEDS[mk.type].indexOf('fin') !== -1 && Object.prototype.hasOwnProperty.call(BK.Markets.FINS, mk.fin)) o.fin = mk.fin;
    BK.Precis.garder(mk, o);                                       // le set, la période, la fourchette… (js/precis.js)
    if (mk.assur === true && mk.type === 'winner') o.assur = true;
    if (BK.Markets.surJoueur(mk)) {
      o.player = BK.Markets.duo(mk) ? str(BK.Markets.joueurs(mk).join(' & '), 95) : str(mk.player, 60).replace(/\s+/g, ' ');
      if (mk.type === 'p_other') o.texte = str(mk.texte, 120).replace(/\s+/g, ' ');
    }
    if (mk.deduced) o.deduced = true;
    return o;
  }

  /** Sport d'une ligne : nom officiel (js/sports.js) ou texte court gardé tel quel. */
  function cleanSport(v) {
    var c = BK.Sports.canon(v);
    return c || str(v, 40) || null;
  }

  /**
   * « Joel Embiid : plus de 24,5 points » écrit en toutes lettres, avec ou sans son match : le même pari que par le menu, js/joueurs.js trouve le
   * match et il se règle tout seul. null : pas sûr de lire un joueur (une équipe connue n'en est pas un), le texte reste.
   */
  function joueurEcrit(sel, camps) {
    var l = sel.mk && sel.mk.type === 'p_other', M = BK.Markets, c = camps || ['', ''], mk, nom, dit;
    if (!sel.sport || !BK.Noms) return null;
    mk = l ? M.parsePlayer('', sel.mk.player + ' : ' + sel.mk.texte, c[0], c[1], sel.sport) : M.parsePlayer(sel.market, sel.pick, c[0], c[1], sel.sport);
    // « Dembélé : va marquer », « Embiid : met plus de 24,5 points » : noté quand le site ne comprenait pas encore un pari raconté (js/phrase.js).
    if (!mk && l && BK.Phrase && (nom = sel.mk.player + ' ') && (dit = BK.Phrase.propre(nom + sel.mk.texte)).indexOf(nom) === 0) mk = M.parsePlayer('', sel.mk.player + ' : ' + dit.slice(nom.length), c[0], c[1], sel.sport);
    if (!mk || mk.type === 'p_other' || !M.valid(mk) || M.joueurs(mk).some(function (n) { return BK.Noms.connus(n).some(function (x) { return x.genre === 'camp'; }); })) return null;
    return l && M.cleJoueur(mk.player) !== M.cleJoueur(sel.mk.player) ? null : mk;
  }
  /**
   * La case du match ne contient pas un match : tout le pari (« Joel Embiid - plus de 24,5 points »), ou seulement le joueur (« Joel Embiid », puis
   * « plus de 24,5 points » ou « Total de points » : aucun match de basket ne finit à moins de 80). Le pari sur lui, ou null.
   */
  function joueurDansMatch(sel) {
    var N = BK.Noms, mk = sel.mk, l = enLettres(mk) && (!mk || mk.type === 'other');
    if (!sel.event || !sel.sport || !N || N.individuel(sel.sport)) return null;
    if (l && !sel.market && !sel.pick) return joueurEcrit({ sport: sel.sport, market: '', pick: sel.event.replace(/ [-–—] /, ' : ') }, null);
    if (BK.Sports.sides(sel.event) || !N.joueurConnu(sel.event, sel.sport) || N.connus(sel.event).some(function (x) { return x.genre === 'camp'; })) return null;
    if (l) return joueurEcrit({ sport: sel.sport, market: sel.market, pick: sel.event + ' : ' + sel.pick }, null);
    return mk.type === 'total' && sel.sport === 'Basketball' && mk.line < 80 ? { type: 'p_pts', player: sel.event, ou: mk.ou, line: mk.line } : null;
  }

  var QUALIF_RX = /\s*[-–,]\s*(qualifications?|qualifying|qualif\.?|quals?)\s*$/i;
  function normSel(s, sportPari) {
    s = s || {};
    var sel = {
      event: str(s.event), market: str(s.market), pick: str(s.pick),
      odds: U.num(s.odds),
      result: RESULTS.indexOf(s.result) !== -1 ? s.result : 'pending',
      mk: cleanMk(s.mk),
      mu: s.mu && typeof s.mu === 'object' ? s.mu : null,
      // Match du programme multi-sport (js/prog.js) : photo au moment du pari.
      ev: s.ev && typeof s.ev === 'object' ? s.ev : null,
      sport: cleanSport(s.sport),
      comp: str(s.comp, 120),
      surface: U.SURFACES[s.surface] ? s.surface : null,          // tennis : choisie à la main
      cat: BK.Tournois.CAT[s.cat] ? s.cat : null,                  // tennis : niveau du tournoi (js/tournois.js)
      styles: cleanStyles(s.styles),                               // tennis : style d'un joueur sans nom sur la ligne (js/styles.js)
      settle: s.settle && typeof s.settle === 'object' ? s.settle : null,
      review: s.review && typeof s.review === 'object' ? s.review : null
    };
    if (sel.mu) sel.sport = 'Tennis';
    else if (!sel.sport && sel.ev && sel.ev.sport) sel.sport = cleanSport(sel.ev.sport);
    else if (!sel.sport && sportPari && sportPari !== BK.Sports.MULTI) sel.sport = cleanSport(sportPari);
    if (!sel.comp) sel.comp = sel.mu ? str(sel.mu.tournament, 120) : sel.ev ? str(sel.ev.comp, 120) : '';
    // Paris tennis d'avant : « Brisbane - Qualification » → « Brisbane ».
    if (sel.mu) sel.comp = sel.comp.replace(QUALIF_RX, '');
    // Surface et catégorie : seulement pour un match de tennis non relié (la fiche MatchUp les a déjà).
    if (sel.mu || sel.sport !== 'Tennis' || !sel.surface) delete sel.surface;
    if (sel.mu || sel.sport !== 'Tennis' || !sel.cat) delete sel.cat;
    if (sel.sport !== 'Tennis' || !sel.styles) delete sel.styles;
    // Texte lisible recalculé depuis le marché structuré : l'historique, le
    // CSV et la recherche lisent les mêmes mots que la carte.
    var camps = sel.mu ? [sel.mu.pa, sel.mu.pb] : sel.ev ? [sel.ev.a, sel.ev.b] : BK.Sports.sides(sel.event);
    if (camps && (sel.mu || sel.ev)) sel.event = camps[0] + ' - ' + camps[1];
    // « Buteur » / « Dembélé » en texte libre : le même pari que par le menu, il compte dans l'analyse des joueurs.
    if (camps && !sel.mu && (!sel.mk || sel.mk.type === 'other')) sel.mk = BK.Markets.parsePlayer(sel.market, sel.pick, camps[0], camps[1], sel.sport) || sel.mk;
    // Écrit en toutes lettres, encore en attente, et le site sait le lire : le même pari que par le menu, il se règle tout seul.
    if (camps && (!sel.mk || sel.mk.type === 'other') && sel.result === 'pending') sel.mk = BK.Markets.relire(sel.market, sel.pick, camps, sel.mu ? 'Tennis' : sel.sport) || sel.mk;
    // « 6 matchs de Ligue 2 » : pas une affiche, mais le site sait les additionner (js/multi.js). Réglé aussi (un fichier relu) : il compte avec les autres.
    var somme = !camps && (!sel.mk || sel.mk.type === 'other') && BK.Sports.matchs(sel.event) ? BK.Markets.parseAny(sel.market, sel.pick, sel.event, '', sel.sport) : null;
    if (BK.Precis.multi(somme)) sel.mk = somme;
    // Un pari sur un joueur resté en texte : noté sans son match, ou par « Autre pari sur un joueur ».
    if (sel.result === 'pending' && !sel.mu && (sel.mk ? sel.mk.type === 'p_other' || (!camps && sel.mk.type === 'other') : !camps)) sel.mk = joueurEcrit(sel, camps) || sel.mk;
    var ici = sel.result === 'pending' && !sel.mu && !sel.ev && (camps ? !sel.mk : !BK.Markets.surJoueur(sel.mk) || sel.mk.type === 'p_other') && joueurDansMatch(sel);
    if (ici) { sel.mk = ici; sel.event = ''; camps = null; }
    // Un seul nom (« Sinner »), ou un pari sur un joueur sans son match : le marché se dit quand même.
    if (!camps && sel.mk && (sel.event || BK.Markets.surJoueur(sel.mk)) && BK.Markets.seul(sel.mk, sel.sport)) camps = [sel.event, ''];
    // Seulement un marché complet : sinon le texte saisi reste tel quel.
    if (sel.mk && sel.mk.type !== 'other' && camps && BK.Markets.valid(sel.mk)) {
      var d = BK.Markets.describe(sel.mk, camps[0], camps[1], sel.mu ? 'Tennis' : sel.sport || 'Autre');
      sel.market = d.market; sel.pick = d.pick;
    }
    return sel;
  }

  function normalizeBet(b) {
    b = b || {};
    var now = new Date().toISOString(), today = U.today();
    var sels = (Array.isArray(b.selections) && b.selections.length ? b.selections : [{}]).map(function (x) { return normSel(x, b.sport); });
    var bet = {
      v: 2,
      id: ID_RX.test(String(b.id || '')) ? String(b.id) : U.uid(),
      createdAt: b.createdAt || now,
      updatedAt: now,
      betDate: str(b.betDate, 10) || today,
      eventDate: str(b.eventDate, 10) || (sels[0].mu && sels[0].mu.day) || (sels[0].ev && str(sels[0].ev.day, 10)) || str(b.betDate, 10) || today,
      // Sport du pari : celui de ses lignes (« Multi-sports » si elles diffèrent).
      sport: BK.Sports.ofBet(sels) || cleanSport(b.sport) || 'Autre',
      competition: (sels.every(function (x) { return x.mu; }) ? str(b.competition, 120).replace(QUALIF_RX, '') : str(b.competition, 120)) || compDe(sels),
      bookmaker: str(b.bookmaker, 40) || 'Autre',
      betType: ['simple', 'combine', 'systeme'].indexOf(b.betType) !== -1 ? b.betType : (sels.length > 1 ? 'combine' : 'simple'),
      selections: sels,
      totalOdds: U.num(b.totalOdds),
      settledOdds: U.num(b.settledOdds),
      stake: Math.max(0, U.num(b.stake) || 0),
      stakePercent: U.num(b.stakePercent),
      bankrollBefore: U.num(b.bankrollBefore),
      isLive: !!b.isLive, isFreebet: !!b.isFreebet, isBoost: !!b.isBoost,
      baseOdds: U.num(b.baseOdds),
      status: STATUSES.indexOf(b.status) !== -1 ? b.status : 'pending',
      cashoutAmount: U.num(b.cashoutAmount),
      closingOdds: U.num(b.closingOdds),
      tipster: str(b.tipster, 60) || 'Perso',
      confidence: U.num(b.confidence) ? Math.min(5, Math.max(1, Math.round(U.num(b.confidence)))) : null,
      estimatedProb: U.num(b.estimatedProb),
      notes: str(b.notes, 2000),
      settledAt: b.settledAt || null,
      autoSettled: !!b.autoSettled,
      manualLock: !!b.manualLock,
      source: ['matchup', 'prog', 'ocr', 'papier', 'manual', 'import'].indexOf(b.source) !== -1 ? b.source : 'manual'
    };
    // Bankroll du pari (absent : la principale).
    if (BKID_RX.test(String(b.bk || ''))) bet.bk = String(b.bk);
    // Mode potes (js/potes.js) : caché à mes potes ; et « Je l'ai aussi », le pari d'origine (uid/id).
    if (b.prive === true) bet.prive = true;
    if (COPIE_RX.test(String(b.copie || ''))) bet.copie = String(b.copie);
    // Le transfert qui l'a apporté (js/transfert.js) : annulable en bloc.
    if (LOT_RX.test(String(b.lot || ''))) bet.lot = String(b.lot);
    // Stratégies et étiquettes (js/regles.js) : gardées par leur nom.
    var tags = cleanTags(b.tags);
    if (tags.length) bet.tags = tags;
    var j = cleanJournal(b.journal);
    if (j) bet.journal = j;
    // Remboursement offert par le site (« cashback ») : compté dans le gain une fois le pari réglé.
    var cb = U.num(b.cashback);
    if (cb > 0) bet.cashback = +cb.toFixed(2);
    // Pari encaissé avant la fin : ce qu'il aurait donné sans ça.
    if (bet.status === 'cashout' && ['won', 'lost', 'void'].indexOf(b.sansCashout) !== -1) bet.sansCashout = b.sansCashout;
    if (bet.betType === 'simple' && sels.length > 1) bet.betType = 'combine';
    if (!bet.totalOdds) {
      var o = sels.map(function (s) { return s.odds; }).filter(function (x) { return x > 1; });
      if (o.length && o.length === sels.length) bet.totalOdds = +o.reduce(function (a, x) { return a * x; }, 1).toFixed(3);
    }
    if (bet.status === 'pending') { bet.settledAt = null; bet.settledOdds = null; }
    else if (!bet.settledAt) bet.settledAt = now;
    return bet;
  }

  function connue(liste, cle) { return Object.prototype.hasOwnProperty.call(liste, cle); }
  /** Styles des deux joueurs d'une ligne, [clé ou null, clé ou null], ou null s'il n'y en a aucun. */
  function cleanStyles(l) {
    l = Array.isArray(l) ? [0, 1].map(function (i) { return connue(U.STYLES, l[i]) ? l[i] : null; }) : [];
    return l[0] || l[1] ? l : null;
  }
  /** Étiquettes : texte court, sans doublon (majuscules et accents ignorés), 6 au plus. */
  function cleanTags(l) {
    var vus = {}, out = [];
    (Array.isArray(l) ? l : []).forEach(function (t) {
      t = str(t, 40).replace(/\s+/g, ' ');
      var k = cleTag(t);
      if (!k || vus[k] || out.length >= 6) return;
      vus[k] = 1; out.push(t);
    });
    return out;
  }
  /** Deux étiquettes de même clé sont la même (« Outsiders terre » = « outsiders  terre »). */
  function cleTag(t) { return U.normName(t) || String(t == null ? '' : t).trim().toLowerCase(); }
  /** Journal d'un pari : seulement les réponses connues (js/core.js, U.JOURNAL). */
  function cleanJournal(j) {
    if (!j || typeof j !== 'object') return null;
    var o = {};
    ['pq', 'prep', 'recul'].forEach(function (k) { if (connue(U.JOURNAL[k], j[k])) o[k] = j[k]; });
    var base = (Array.isArray(j.base) ? j.base : []).filter(function (x, i, l) { return connue(U.JOURNAL.base, x) && l.indexOf(x) === i; });
    if (base.length) o.base = base;
    // « Autre » : ce que c'est, en deux mots (sans la réponse « autre », il n'a rien à préciser).
    var autre = str(j.autre, 40).replace(/\s+/g, ' ');
    if (autre && base.indexOf('autre') !== -1) o.autre = autre;
    return Object.keys(o).length ? o : null;
  }

  /** Compétition d'un pari d'après ses lignes : commune à toutes, sinon rien. */
  function compDe(sels) {
    var c = sels.map(function (s) { return s.comp || ''; });
    return c.length && c[0] && c.every(function (x) { return x === c[0]; }) ? c[0] : '';
  }

  /* ── Mouvements des bookmakers ─────────────────────────────────────────
     depot     : argent EN PLUS posé sur un site (la bankroll grossit) ;
     retrait   : argent SORTI d'un site (la bankroll diminue) ;
     placement : argent de la bankroll posé sur un site (montant > 0) ou
                 repris d'un site et gardé (montant < 0) — la bankroll ne
                 bouge pas ; c'est aussi l'écart d'un « solde réel » ;
     freebet   : pari gratuit reçu (montant, date de fin), lié au pari qui
                 l'a utilisé (betId). Pas de l'argent : rien ne bouge.
     book '' : hors bookmaker (réserve de la bankroll). */
  var MVT_TYPES = ['depot', 'retrait', 'placement', 'freebet'];
  var JOUR_RX = /^\d{4}-\d{2}-\d{2}$/;
  function normalizeMvt(m) {
    m = m || {};
    if (FICHES.indexOf(m.type) !== -1) return normalizeFiche(m);
    var now = new Date().toISOString(), type = MVT_TYPES.indexOf(m.type) !== -1 ? m.type : 'depot';
    var montant = +(U.num(m.montant) || 0).toFixed(2);
    if (type !== 'placement') montant = Math.abs(montant);
    var o = {
      kind: 'mvt', v: 1,
      id: ID_RX.test(String(m.id || '')) ? String(m.id) : U.uid(),
      type: type,
      date: JOUR_RX.test(String(m.date || '')) ? m.date : U.today(),
      book: str(m.book, 40),
      montant: montant,
      note: str(m.note, 200),
      createdAt: m.createdAt || now,
      updatedAt: now
    };
    if (type === 'freebet') {
      o.expire = JOUR_RX.test(String(m.expire || '')) ? m.expire : null;
      o.betId = ID_RX.test(String(m.betId || '')) ? String(m.betId) : null;
    }
    // Écart d'un « solde réel » (montant 0 permis : le site devient suivi).
    if (type === 'placement' && m.src === 'solde') o.src = 'solde';
    // Dépôt ou retrait : la bankroll qui grossit ou diminue (absent : la principale).
    if ((type === 'depot' || type === 'retrait') && BKID_RX.test(String(m.bk || ''))) o.bk = String(m.bk);
    return o;
  }
  function estMvt(x) { return !!(x && x.kind === 'mvt'); }

  /* ── Fiches : black list, stratégies (js/regles.js), styles de jeu ─────
     Rangées et synchronisées comme un mouvement (kind 'mvt', le serveur n'a
     rien à savoir de plus), mais ce n'est jamais de l'argent : les écrans des
     bookmakers et les calculs ne les voient pas (vraisMvts).
       noir  : un nom à éviter {nom, sport, min : cote à partir de laquelle on
               le joue quand même, note} ;
       strat : une stratégie {nom, sport, surface, min, max : cotes, mise :
               unités au plus, avant : avant-match seulement, simple : simples
               seulement, but : nombre de paris visé, note, fini} ;
       joueur: un joueur de tennis et son style de jeu {nom, sport, style : clé
               de U.STYLES, ou null (« non précisé »)} (js/styles.js). */
  var FICHES = ['noir', 'strat', 'joueur'];
  function estFiche(x) { return !!x && FICHES.indexOf(x.type) !== -1; }
  function vraisMvts(l) { return (l || []).filter(function (m) { return !estFiche(m); }); }
  function cote(v) { v = U.num(v); return v > 1 ? Math.min(1000, +v.toFixed(3)) : null; }
  function normalizeFiche(m) {
    var now = new Date().toISOString();
    var o = {
      kind: 'mvt', v: 1, id: ID_RX.test(String(m.id || '')) ? String(m.id) : U.uid(), type: m.type,
      date: JOUR_RX.test(String(m.date || '')) ? m.date : U.today(),
      nom: str(m.nom, m.type === 'strat' ? 40 : 60).replace(/\s+/g, ' '),
      sport: BK.Sports.canon(m.sport) || null,
      min: cote(m.min), note: str(m.note, 500),
      createdAt: m.createdAt || now, updatedAt: now
    };
    if (m.type === 'joueur') { delete o.min; delete o.note; o.sport = 'Tennis'; o.style = connue(U.STYLES, m.style) ? m.style : null; }
    if (m.type === 'strat') {
      o.max = cote(m.max);
      if (o.min && o.max && o.min > o.max) { var x = o.min; o.min = o.max; o.max = x; }
      o.surface = o.sport === 'Tennis' && U.SURFACES[m.surface] ? m.surface : null;
      var mise = U.num(m.mise); o.mise = mise > 0 ? Math.min(1000, +mise.toFixed(2)) : null;
      o.avant = m.avant === true; o.simple = m.simple === true;
      var but = U.num(m.but); o.but = but >= 1 ? Math.min(9999, Math.round(but)) : null;
      o.fini = m.fini === true;
    }
    return o;
  }
  /** Lignes du compte (ou de l'appareil) → paris d'un côté, mouvements de l'autre. */
  function trier(rows) {
    var bets = [], mvts = [];
    (rows || []).forEach(function (x) { if (estMvt(x)) mvts.push(x); else bets.push(relireEcrit(x)); });
    return { bets: bets, mvts: mvts };
  }
  /** Un pari en attente gardé en toutes lettres par une version d'avant, et que le site sait lire maintenant : relu comme s'il venait d'être saisi,
   *  il se règlera tout seul. Rien ne part au compte ici : ce sera gardé avec son match ou son résultat. */
  function relireEcrit(b) {
    if (!b || b.status !== 'pending' || !Array.isArray(b.selections)) return b;
    var lu = false, sels = b.selections.map(function (s) {
      if (!s || (s.result && s.result !== 'pending') || !(enLettres(s.mk) || s.mk.type === 'total')) return s;
      var n;
      try { n = normSel(s, b.sport); } catch (e) { return s; }
      if (enLettres(n.mk) || (s.mk && n.mk.type === s.mk.type)) return s;
      // « Marché libre : règle-le toi-même » n'est plus vrai.
      if (n.review && (n.review.reason === 'libre' || n.review.reason === 'market')) n.review = null;
      lu = true;
      return n;
    });
    return lu ? Object.assign({}, b, { selections: sels }) : b;
  }
  function enLettres(mk) { return !mk || mk.type === 'other' || mk.type === 'p_other'; }

  /** Union par identifiant : à identifiant égal, la version la plus récente gagne. */
  function union(a, b) {
    var map = new Map();
    (a || []).concat(b || []).forEach(function (x) {
      if (!x || !x.id) return;
      var y = map.get(x.id);
      if (!y || String(x.updatedAt || '') > String(y.updatedAt || '')) map.set(x.id, x);
    });
    return Array.from(map.values());
  }
  /** Paris de `from` absents de `into` (ou plus récents que leur copie). */
  function nouveaux(from, into) {
    var m = new Map((into || []).map(function (b) { return [b.id, b]; }));
    return (from || []).filter(function (b) { var y = m.get(b.id); return !y || String(b.updatedAt || '') > String(y.updatedAt || ''); });
  }

  /** Les bankrolls de `la` où ces lignes sont rangées, et que `ici` ne connaît pas encore : elles suivent. */
  function bankrollsDe(lignes, la, ici) {
    var connues = (ici || []).map(function (b) { return b.id; }), sert = lignes.map(function (x) { return x && x.bk; });
    return (la || []).filter(function (b) { return connues.indexOf(b.id) === -1 && sert.indexOf(b.id) !== -1; });
  }

  /* ── Démarrage : appareil + reprise du Bankroll Manager de juillet ────── */
  function migrateV1() {
    var dev = S.device;
    if (dev.meta.v1) return 0;
    var old = readLS(K.v1, null), n = 0;
    if (old && Array.isArray(old.bets) && old.bets.length) {
      var have = new Set(dev.bets.map(function (b) { return b.id; }));
      old.bets.forEach(function (raw) {
        var b = normalizeBet(Object.assign({}, raw, { source: 'import' }));
        if (have.has(b.id)) return;
        have.add(b.id); dev.bets.push(b); n++;
      });
      var os = old.settings || {};
      if (!dev.settings.initialized && U.num(os.initialBankroll) > 0) {
        dev.settings = cleanSettings(Object.assign({}, dev.settings, {
          initialBankroll: U.num(os.initialBankroll), unitValue: U.num(os.unitValue) || 0,
          currency: os.currency, initialized: true
        }));
      }
      if (Array.isArray(os.customBooks) && os.customBooks.length) {
        dev.settings = cleanSettings(Object.assign({}, dev.settings, { customBooks: (dev.settings.customBooks || []).concat(os.customBooks) }));
      }
    }
    // L'ancienne version gardait une clé API Claude et un jeton GitHub (sauvegarde
    // Gist). Plus aucun code ne les lit : on ne les laisse pas traîner dans le
    // navigateur. Le reste de l'ancien fichier reste en place (sauvegarde).
    if (old && old.settings && (old.settings.apiKey || old.settings.ghPat)) {
      delete old.settings.apiKey; delete old.settings.ghPat;
      writeLS(K.v1, old);
      dev.meta.v1Secrets = true;
    }
    dev.meta.v1 = { at: new Date().toISOString(), n: n };
    writeDevice();
    return n;
  }

  /** Les paris gardés à l'ancienne adresse du site (js/adresse.js) entrent sur cet appareil, avec leurs réglages s'il n'en a pas.
   *  Jamais à la place d'un pari d'ici, jamais deux fois : un pari effacé depuis ne revient pas. Rend combien sont arrivés. */
  function emmenager(a) {
    var dev = S.device, vus = new Set((dev.meta.venus || []).concat(dev.bets.concat(dev.mvts).map(function (x) { return x.id; })));
    function neufs(l, propre) {
      return (Array.isArray(l) ? l : []).filter(function (x) {
        if (!x || typeof x !== 'object' || vus.has(x.id)) return false;
        vus.add(x.id); return true;
      }).map(function (x) {
        var y = propre(x), t = Date.parse(x.updatedAt);
        if (isFinite(t)) y.updatedAt = new Date(t).toISOString();      // pas « modifié aujourd'hui » : un compte garderait la mauvaise version
        return y;
      });
    }
    var bets = neufs(a.bets, normalizeBet), mvts = neufs(a.mvts, normalizeMvt), venus = bets.concat(mvts), s = a.settings && cleanSettings(a.settings);
    if (s && s.initialized && !dev.settings.initialized) dev.settings = s;
    else if (s) dev.settings.bankrolls = cleanSettings({ bankrolls: dev.settings.bankrolls.concat(bankrollsDe(venus, s.bankrolls, dev.settings.bankrolls)) }).bankrolls;
    dev.bets = dev.bets.concat(bets);
    dev.mvts = dev.mvts.concat(mvts);
    dev.meta.venus = (dev.meta.venus || []).concat(venus.map(function (x) { return x.id; }));
    writeDevice();
    computeOffers();
    return bets.length;
  }

  /** hint = {uid} : session MatchUp présente sur l'appareil et compte
   *  synchronisé la dernière fois. On affiche alors sa copie locale tout de
   *  suite, sans attendre la réponse du serveur (sinon un abonné verrait une
   *  seconde « aucun pari » à chaque ouverture). connect() tranche ensuite. */
  function boot(hint) {
    S.device = readDevice();
    var n = migrateV1();
    useDevice('anon', true);
    var c = hint && hint.uid ? cachedAccount(hint.uid) : null;
    if (c) {
      S.uid = hint.uid; S.account = hint.uid;
      S.mode = 'cloud'; S.reason = null;
      S.state = { settings: cleanSettings(c.settings), bets: c.bets, mvts: c.mvts };
      S.sync = { status: 'loading', pending: queue().length, error: null, lastOk: null };
      computeOffers();
      emit('cache');
    }
    return n;
  }

  function useDevice(reason, gardeIndice) {
    clearTimeout(flushTimer);
    recents = [];
    if (!gardeIndice && reason !== 'pending') removeLS('bk_last_cloud_v2');
    S.mode = 'device';
    S.uid = null;
    S.reason = reason || 'anon';
    S.state = S.device;
    S.offers.merge = 0;
    S._before = null;
    S.sync = { status: 'device', pending: 0, error: null, lastOk: null };
    emit('mode');
  }

  /* ── File d'écritures (mode cloud) ────────────────────────────────────── */
  /* File d'envoi d'un compte : dans le stockage du navigateur (relue à
     chaque fois : plusieurs onglets la partagent). Stockage plein : la copie
     locale lui cède la place ; plein malgré tout, elle reste en mémoire le
     temps de l'envoi — jamais une file périmée laissée dans le stockage, qui
     renverrait plus tard d'anciennes versions des paris. */
  var fileMem = {}, sansCopie = {};
  /* Les dernières écritures, même déjà parties : la réponse à une lecture du
     compte commencée avant elles ne les connaît pas (applyQueue). */
  var recents = [];
  function queue(uid) { uid = uid || S.uid; return !uid ? [] : fileMem[uid] || readLS(K.queue(uid), []); }
  function saveQueue(q) {
    var uid = S.uid;
    if (uid) {
      var ok = writeLS(K.queue(uid), q, true);
      if (!ok) { removeLS(K.cache(uid)); sansCopie[uid] = true; ok = writeLS(K.queue(uid), q, true); }
      if (ok) delete fileMem[uid];
      else {
        removeLS(K.queue(uid));
        fileMem[uid] = q;
        S.notice = { type: 'warn', memoire: true, text: 'Mémoire du navigateur pleine : tes paris partent vers ton compte. Garde la page ouverte jusqu\'à « Synchronisé ».' };
        emit('notice');
      }
    }
    S.sync.pending = q.length;
  }
  function oublierFile(uid) { removeLS(K.queue(uid)); delete fileMem[uid]; }
  /** Ajoute des écritures à la file en UNE lecture / UNE écriture du stockage
   *  (un import de 2 000 paris faisait 2 000 relectures de la file). Une
   *  écriture remplace la précédente du même pari, des réglages idem. */
  function enqueueMany(ops) {
    if (S.mode !== 'cloud' || !ops.length) return;
    var ids = new Set(ops.filter(function (o) { return o.op !== 'set'; }).map(function (o) { return o.id; }));
    var reglages = ops.some(function (o) { return o.op === 'set'; });
    var q = queue().filter(function (x) { return x.op === 'set' ? !reglages : !ids.has(x.id); });
    var t = Date.now();
    ops.forEach(function (o) { o.t = t; q.push(o); });
    recents = recents.filter(function (x) { return x.o.t > t - 3 * 60e3; }).concat(ops.map(function (o) { return { u: S.uid, o: o }; }));
    saveQueue(q);
    scheduleFlush();
  }
  function enqueue(op) { enqueueMany([op]); }

  var flushTimer = null, flushing = null;
  function scheduleFlush(ms) {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(function () { flush(); }, ms == null ? 700 : ms);
  }

  async function api(method, body) {
    var t = BK.Auth ? await BK.Auth.token() : null;
    if (!t) { var e0 = new Error('Session expirée — reconnecte-toi'); e0.status = 401; throw e0; }
    var res;
    try {
      res = await fetch(BK.CONF.SYNC, {
        method: method,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + t },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store', credentials: 'omit'
      });
    } catch (net) {
      var e1 = new Error('Pas de connexion'); e1.status = 0; throw e1;
    }
    var data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (!res.ok) {
      var e = new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
      // Page d'un intermédiaire (pare-feu de l'hébergeur) et non réponse du
      // serveur de paris : le compte est injoignable, l'accès n'est pas refusé.
      var intermediaire = !data && (res.status === 403 || res.status === 429);
      e.status = intermediaire ? 0 : res.status; e.code = data && data.code; e.body = data;
      throw e;
    }
    return data || {};
  }

  /** Synchro pas encore en place côté MatchUp : table absente (42P01 /
   *  PGRST205) ou fonction pas déployée (404). */
  function indisponible(e) {
    if (!e) return false;
    if (e.status === 404) return true;
    return e.status === 500 && /42P01|PGRST20[25]/.test(String(e.code || '') + ' ' + String(e.message || ''));
  }

  function setStatus(status, error) {
    S.sync.status = status;
    S.sync.error = error || null;
    S.sync.pending = queue().length;
    if (status === 'synced') S.sync.lastOk = new Date().toISOString();
    emit('sync');
  }

  function erreur(e) {
    if (e.status === 403) return lapse();
    if (indisponible(e)) return toDevice('unavailable');
    if (e.status === 0) return setStatus('offline', 'Hors connexion : tes modifications partiront au retour du réseau.');
    if (e.status === 401) return setStatus('error', 'Session expirée — reconnecte-toi pour synchroniser.');
    return setStatus('error', 'Synchronisation en échec (' + (e.message || 'erreur') + ') — nouvel essai automatique.');
  }

  /** Quitte le compte en recopiant TOUT ce qu'il contenait ici (y compris les
   *  écritures pas encore envoyées) sur l'appareil, puis efface sa copie. */
  function toDevice(reason) {
    var uid = S.uid, copie = false;
    if (S.mode === 'cloud' && uid) {
      S.device.bets = union(S.device.bets, S.state.bets);
      S.device.mvts = union(S.device.mvts, S.state.mvts);
      if (!S.device.settings.initialized && S.state.settings && S.state.settings.initialized) S.device.settings = cleanSettings(S.state.settings);
      writeDevice();
      oublierFile(uid); removeLS(K.cache(uid));
      copie = true;
    }
    useDevice(reason);
    if (copie && (reason === 'free' || reason === 'lapsed')) {
      S.notice = { type: 'warn', text: 'Ton abonnement n\'est plus actif : la synchro est coupée. Tes paris restent sur cet appareil, lisibles et exportables ; pour en ajouter au-delà de l\'essai gratuit, réabonne-toi.' };
      emit('notice');
    }
  }
  /** Le serveur refuse l'écriture (403) : l'accès s'est arrêté. On le note
   *  aussi dans S.access, sinon illimite() le croirait encore ouvert. */
  function lapse() {
    var ab = S.access.abonnement;
    S.access = Object.assign({}, S.access, { connu: true, premium: false, acces: false,
      abonnement: ab ? Object.assign({}, ab, { actif: false }) : null });
    toDevice('lapsed');
  }

  async function flush() {
    if (S.mode !== 'cloud') return;
    if (flushing) return flushing;
    var q = queue();
    // Rien à envoyer, mais le compte n'a pas pu être lu : le relire, plutôt
    // que d'annoncer « synchronisé » sur une copie peut-être ancienne.
    if (!q.length) { if (relire) await pull(); else setStatus('synced'); return; }
    flushing = (async function () {
      setStatus('saving');
      try {
        var set = q.filter(function (x) { return x.op === 'set'; }).pop();
        if (set) {
          await api('POST', { op: 'settings', settings: set.data });
          drop(function (x) { return x.op === 'set' && x.t <= set.t; });
        }
        var ups = q.filter(function (x) { return x.op === 'up'; });
        for (var i = 0; i < ups.length; i += LOT) {
          var lot = ups.slice(i, i + LOT);
          await api('POST', { op: 'upsert', bets: lot.map(function (x) { return { id: x.id, data: x.data }; }) });
          drop(function (x) { return x.op === 'up' && lot.some(function (y) { return y.id === x.id && x.t <= y.t; }); });
        }
        var dels = q.filter(function (x) { return x.op === 'del'; });
        for (var j = 0; j < dels.length; j += LOT) {
          var lotD = dels.slice(j, j + LOT);
          await api('POST', { op: 'delete', ids: lotD.map(function (x) { return x.id; }) });
          drop(function (x) { return x.op === 'del' && lotD.some(function (y) { return y.id === x.id && x.t <= y.t; }); });
        }
        setStatus(queue().length ? 'saving' : relire ? 'loading' : 'synced');
        if (queue().length) scheduleFlush(300);
        else {
          if (relire) scheduleFlush(0);
          if (sansCopie[S.uid]) persist();
          if (S.notice && S.notice.memoire) { S.notice = null; emit('notice'); }
        }
      } catch (e) {
        if (S.mode === 'cloud') {
          erreur(e);
          if (S.mode === 'cloud' && (e.status === 0 || e.status >= 500)) scheduleFlush(15000);
        }
      } finally {
        flushing = null;
      }
    })();
    return flushing;
  }
  /** Retire de la file les opérations confirmées (relue : une écriture plus
   *  récente du même pari, faite pendant l'envoi, y reste). */
  function drop(pred) { saveQueue(queue().filter(function (x) { return !pred(x); })); }

  /* ── Compte ───────────────────────────────────────────────────────────── */
  /** Les lignes du compte, avec ce qui n'y est pas encore. depuis : l'heure où sa lecture a commencé ;
   *  ce qui a été écrit pendant, même déjà parti, manque à sa réponse. */
  function applyQueue(bets, settings, uid, depuis) {
    var map = new Map(bets.map(function (b) { return [b.id, b]; })), ops = queue(uid);
    if (depuis) {
      ops = ops.concat(recents.filter(function (x) { return x.u === uid && x.o.t >= depuis; }).map(function (x) { return x.o; }))
        .sort(function (a, b) { return a.t - b.t; });
    }
    ops.forEach(function (x) {
      if (x.op === 'up' && x.data) map.set(x.id, x.data);
      if (x.op === 'del') map.delete(x.id);
      if (x.op === 'set' && x.data) settings = x.data;
    });
    return { bets: Array.from(map.values()), settings: settings };
  }
  /** Ce que la copie locale d'un compte contient (cache + file), sans serveur. */
  function cachedAccount(uid) {
    var c = readLS(K.cache(uid), null);
    if (!c && !queue(uid).length) return null;
    var m = applyQueue(((c && c.bets) || []).concat((c && c.mvts) || []), c && c.settings ? c.settings : null, uid);
    var t = trier(m.bets);
    return { bets: t.bets, mvts: t.mvts, settings: m.settings };
  }
  function rowsToBets(rows) {
    return (rows || []).map(function (row) { var d = Object.assign({}, row.data || {}); d.id = row.id; return d; })
      .filter(function (b) { return ID_RX.test(String(b.id || '')); });
  }
  /** Toutes les lignes d'une réponse : paris et mouvements (rendus à part par
   *  le serveur, ou mêlés aux paris par un serveur d'avant). */
  function lignesDe(r) { return rowsToBets(r.bets).concat(rowsToBets(r.mouvements)); }

  function computeOffers() {
    S.offers.merge = 0;
    if (S.mode === 'cloud' && S.uid) S.offers.merge = nouveaux(S.device.bets, S.state.bets).length;
  }

  /**
   * Branche le compte connecté. C'est le SERVEUR qui dit s'il a l'accès
   * (abonnement Bankroll ou Premium) : toujours un aller-retour (pull). Avec
   * accès → synchro ; sans → appareil, et on regarde si le compte garde des
   * paris d'une époque abonnée (proposition de copie).
   */
  async function connect(uid) {
    if (!uid) { await disconnect(); return 'anon'; }
    if (S.account !== uid) S.access = noAccess();
    S.account = uid;
    if (S.mode === 'cloud' && S.uid === uid) { await pull(); return S.mode; }
    S.uid = uid;
    S.offers.copy = null;
    var c = cachedAccount(uid);
    if (c) {
      S.mode = 'cloud';
      S.state = { settings: cleanSettings(c.settings), bets: c.bets, mvts: c.mvts };
      S.sync = { status: 'loading', pending: queue().length, error: null, lastOk: null };
      computeOffers();
      emit('cache');
    }
    await pull();
    return S.mode;
  }

  /* Dernière lecture du compte ratée (réseau, serveur muet) : ce qui s'affiche
     n'est pas forcément à jour. L'application réessaie (js/app.js, brancher). */
  var relire = false;
  function aRelire() { return S.mode === 'cloud' ? relire : S.mode === 'device' && S.reason === 'pending'; }

  /** Même contenu, quel que soit l'ordre des champs (la base les range à sa façon). */
  function empreinte(x) {
    if (x == null || typeof x !== 'object') return JSON.stringify(x == null ? null : x);
    if (Array.isArray(x)) return '[' + x.map(empreinte).join() + ']';
    return '{' + Object.keys(x).filter(function (k) { return x[k] !== undefined; }).sort().map(function (k) { return k + ':' + empreinte(x[k]); }).join() + '}';
  }
  function pareil(a, b) { return JSON.stringify(a) === JSON.stringify(b) || empreinte(a) === empreinte(b); }
  function memesLignes(a, b) {
    var m = new Map(a.map(function (x) { return [x.id, x]; }));
    return a.length === b.length && b.every(function (x) { return m.has(x.id) && pareil(x, m.get(x.id)); });
  }

  /** De retour sur la page : un pari ajouté ou réglé sur un autre appareil arrive ici, sans recharger.
   *  age (ms) : lu il y a moins longtemps, le compte n'est pas relu. Promesse : du neuf ? */
  function rafraichir(age) {
    if (S.mode !== 'cloud' || S.lecture || flushing || queue().length || Date.now() - S.luA < age) return Promise.resolve(false);
    return pull(true);
  }

  /** discret (rafraichir) : rien de neuf, ou compte muet, l'écran ne bouge pas. */
  async function pull(discret) {
    var uid = S.uid, debut = Date.now();
    if (!uid) return false;
    if (S.mode === 'cloud' && !discret) setStatus('loading');
    var r;
    S.lecture = true;
    try { r = await api('GET'); S.lecture = relire = false; }
    catch (e) {
      S.lecture = false;
      if (S.uid !== uid || (discret && e.status !== 403)) return false;
      relire = true;
      if (S.mode !== 'cloud') {
        // Jamais synchronisé sur cet appareil et serveur muet : on reste sur
        // l'appareil, l'application réessaiera.
        if (indisponible(e)) { useDevice('unavailable'); return false; }
        if (e.status === 403) { S.access = Object.assign(noAccess(), { connu: true }); useDevice('free'); return false; }
        useDevice('pending');
        return false;
      }
      erreur(e); emit('pull'); return false;
    }
    if (S.uid !== uid || (discret && S.mode !== 'cloud')) return false;
    S.luA = debut;
    var avant = S.mode === 'cloud' ? S.state.settings : null;
    setAccess(r, discret);
    if (!S.access.acces) {
      // Le serveur ne voit ni abonnement ni Premium : pas de synchro.
      if (S.mode === 'cloud') toDevice('free'); else useDevice('free');
      offerCopy(uid, lignesDe(r), r.settings);
      return false;
    }
    var serverSettings = r.settings ? r.settings : null;
    var merged = applyQueue(lignesDe(r), serverSettings, uid, debut);
    var hadSettings = !!merged.settings, tri = trier(merged.bets), lu = { settings: cleanSettings(merged.settings || avant), bets: tri.bets, mvts: tri.mvts };
    if (discret && S.mode === 'cloud' && pareil(lu.settings, avant) && memesLignes(lu.bets, S.state.bets) && memesLignes(lu.mvts, S.state.mvts)) return false;
    S.mode = 'cloud';
    S.reason = null;
    S.state = lu;
    // Compte sans réglages (première connexion) : on reprend ceux de l'appareil.
    if (!hadSettings && !(avant && avant.initialized) && S.device.settings.initialized && !queue(uid).some(function (x) { return x.op === 'set'; })) {
      S.state.settings = cleanSettings(S.device.settings);
      enqueue({ op: 'set', data: S.state.settings });
    }
    persist();
    writeLS('bk_last_cloud_v2', { uid: uid, at: new Date().toISOString() });
    computeOffers();
    emit('pull');
    if (queue(uid).length) await flush(); else setStatus('synced');
    return true;
  }

  /** Réponse du serveur → S.access. Un serveur d'avant l'abonnement (sans
   *  « acces ») : l'accès est Premium, comme alors. discret : inchangé, rien n'est annoncé. */
  function setAccess(r, discret) {
    r = r || {};
    var avant = S.access;
    S.access = {
      connu: true,
      premium: !!r.premium,
      acces: r.acces != null ? !!r.acces : !!r.premium,
      abonnement: r.abonnement && typeof r.abonnement === 'object' ? r.abonnement : null,
      paiement: r.paiement !== false,
      // Formules en vente ; null = serveur d'avant la formule annuelle (mensuel seul).
      formules: Array.isArray(r.formules) ? r.formules.filter(function (f) { return f === 'mensuel' || f === 'annuel'; }) : null,
      // Les sports dont le serveur relève les scores en ce moment, pour tout compte connecté (js/resultats.js).
      scores: Array.isArray(r.scores) ? r.scores : [],
      detail: r.scoresDetail === true,          // quart-temps, périodes, penaltys… relevés aussi
      joueurs: r.scoresJoueurs === true,        // et les joueurs du rugby, du baseball, les tirs du hockey
      sans: r.scoresSans && typeof r.scoresSans === 'object' ? r.scoresSans : null,   // { sport: [compétitions du site que personne ne relève] }
      serv: r.tennisDetail === true             // aces, doubles fautes et breaks aussi (js/finaux.js)
    };
    if (!discret || !pareil(avant, S.access)) emit('access');
  }

  function offerCopy(uid, serverRows, serverSettings) {
    var local = cachedAccount(uid), t = trier(serverRows);
    var bets = union(t.bets, local ? local.bets : []), mvts = union(t.mvts, local ? local.mvts : []);
    var n = nouveaux(bets, S.device.bets).length;
    S.offers.copy = n ? { uid: uid, n: n, bets: bets, mvts: mvts, settings: serverSettings || (local && local.settings) || null } : null;
    emit('offers');
  }

  /** Ajoute au compte les paris de l'appareil (proposition acceptée). */
  function mergeDevice() {
    if (S.mode !== 'cloud') return 0;
    var add = nouveaux(S.device.bets, S.state.bets), mv = nouveaux(S.device.mvts, S.state.mvts);
    if (!S.state.settings.initialized && S.device.settings.initialized) {
      S.state.settings = cleanSettings(S.device.settings);
      persist();
      enqueue({ op: 'set', data: S.state.settings });
    } else {
      // Un compte déjà réglé garde ses réglages ; les bankrolls où ces paris sont rangés le suivent.
      var plus = bankrollsDe(add.concat(mv), S.device.settings.bankrolls, S.state.settings.bankrolls);
      if (plus.length) saveSettings({ bankrolls: (S.state.settings.bankrolls || []).concat(plus) });
    }
    putMany(add);
    putMvts(mv);
    // Ils vivent maintenant sur le compte : l'appareil n'en garde pas de
    // seconde copie (sinon on les proposerait à nouveau, ou une version
    // périmée réapparaîtrait après la déconnexion).
    var ids = new Set(S.state.bets.map(function (b) { return b.id; }).concat(S.state.mvts.map(function (m) { return m.id; })));
    S.device.bets = S.device.bets.filter(function (b) { return !ids.has(b.id); });
    S.device.mvts = S.device.mvts.filter(function (m) { return !ids.has(m.id); });
    writeDevice();
    setFlag('mergeLater', S.uid, false);
    computeOffers();
    emit('merge');
    return add.length;
  }
  function mergeLater() { if (S.uid) setFlag('mergeLater', S.uid, true); emit('offers'); }
  function mergeDismissed() { return !!(S.uid && flag('mergeLater', S.uid)); }

  /** Copie sur l'appareil les paris du compte (proposition acceptée). */
  function copyAccount() {
    var o = S.offers.copy;
    if (!o) return 0;
    var n = nouveaux(o.bets, S.device.bets).length;
    S.device.bets = union(S.device.bets, o.bets);
    S.device.mvts = union(S.device.mvts, o.mvts || []);
    if (!S.device.settings.initialized && o.settings && o.settings.initialized) S.device.settings = cleanSettings(o.settings);
    writeDevice();
    oublierFile(o.uid); removeLS(K.cache(o.uid));
    setFlag('copyLater', o.uid, false);
    S.offers.copy = null;
    if (S.mode === 'device') S.state = S.device;
    emit('copy');
    return n;
  }
  function copyLater() { var o = S.offers.copy; if (o) setFlag('copyLater', o.uid, true); emit('offers'); }
  function copyDismissed() { var o = S.offers.copy; return !!(o && flag('copyLater', o.uid)); }

  /** Déconnexion : la copie du compte quitte l'appareil, sauf des écritures
   *  pas encore envoyées (gardées pour la prochaine connexion ici). Renvoie
   *  leur nombre. */
  async function disconnect() {
    var uid = S.uid, reste = 0;
    if (S.mode === 'cloud' && uid) {
      try { if (queue(uid).length) await flush(); } catch (_) { /* gardé dans la file */ }
      reste = queue(uid).length;
      if (!reste) { removeLS(K.cache(uid)); oublierFile(uid); }
    }
    S.offers.copy = null;
    S.account = null;
    S.access = noAccess();
    useDevice('anon');
    return reste;
  }
  function pendingWrites() { return S.mode === 'cloud' ? queue().length : 0; }

  /* ── Abonnement (5 €/mois ; inclus dans MatchUp Premium) ───────────────── */
  /** Paris illimités : synchro active, ou accès connu (abonné, Premium) même
   *  quand la synchro est indisponible. */
  function illimite() {
    return S.mode === 'cloud' || !!S.access.acces || !!(BK.Caps && BK.Caps.premium);
  }
  /** Essai gratuit : { limite, utilises, restants, plein }, ou null (illimité). */
  function essai() {
    if (illimite()) return null;
    var lim = (BK.CONF && BK.CONF.ESSAI) || 20;
    var n = S.device ? S.device.bets.length : 0;
    return { limite: lim, utilises: n, restants: Math.max(0, lim - n), plein: n >= lim };
  }
  /** Où Stripe ramène : l'adresse du site, sans le nom de la page (le serveur n'accepte qu'elle). js/avant.js rouvre l'outil. */
  function retour() {
    try { return location.origin + location.pathname.replace(/[^/]*$/, ''); } catch (_) { return ''; }
  }
  /** La formule annuelle est-elle en vente ? Compte connu : le serveur le
   *  dit (formules) ; sinon (visiteur) : BK.CONF.ANNUEL. */
  function annuel() {
    if (S.access && S.access.connu) return !!(S.access.formules && S.access.formules.indexOf('annuel') !== -1);
    return !!(BK.CONF && BK.CONF.ANNUEL);
  }
  /** Ouvre la page de paiement Stripe (renvoie son adresse). formule :
   *  'mensuel' (défaut) ou 'annuel'. Un serveur qui ne connaît pas l'annuel
   *  ouvrirait un paiement MENSUEL : on vérifie la formule qu'il renvoie et
   *  on ne va jamais payer autre chose que ce qui a été choisi. */
  async function checkout(formule) {
    var f = formule === 'annuel' ? 'annuel' : 'mensuel';
    var r = await api('POST', { op: 'checkout', formule: f, cgv: BK.CONF.CGV, acces_immediat: true, retour: retour() });
    if (!r.url) throw new Error('Page de paiement indisponible : réessaie dans un instant.');
    if (f === 'annuel' && r.formule !== 'annuel') {
      S.access = Object.assign({}, S.access, { formules: ['mensuel'] });
      emit('access');
      var e = new Error('La formule annuelle n\'est pas encore ouverte : choisis la formule mensuelle.');
      e.code = 'formule_indisponible';
      throw e;
    }
    return r.url;
  }
  /** Portail Stripe : factures, carte, résiliation (renvoie son adresse). */
  async function portail() {
    var r = await api('POST', { op: 'portail', retour: retour() });
    if (!r.url) throw new Error('Gestion de l\'abonnement indisponible pour l\'instant.');
    return r.url;
  }
  /** Relit l'abonnement chez Stripe (retour de paiement) ; passe en synchro
   *  si l'accès vient de s'ouvrir. Renvoie S.access. */
  async function verifier() {
    var r = await api('POST', { op: 'verifier' });
    var avant = S.access.acces;
    setAccess(r);
    if (S.access.acces && (S.mode !== 'cloud' || !avant)) {
      if (S.account && S.mode !== 'cloud') S.uid = S.account;
      await pull();
    }
    return S.access;
  }

  /* ── Démo ─────────────────────────────────────────────────────────────── */
  function startDemo(data) {
    if (S.mode !== 'demo') S._before = { mode: S.mode, state: S.state, sync: S.sync, reason: S.reason };
    clearTimeout(flushTimer);
    S.mode = 'demo';
    S.state = { settings: cleanSettings(data.settings), bets: (data.bets || []).map(normalizeBet), mvts: (data.mvts || []).map(normalizeMvt) };
    S.sync = { status: 'demo', pending: 0, error: null, lastOk: null };
    emit('demo');
  }
  function stopDemo() {
    if (S.mode !== 'demo') return;
    var b = S._before;
    S._before = null;
    if (!b) { useDevice('anon'); return; }
    // S.uid reste tel quel : un compte branché pendant l'exemple est peut-être en train d'être lu (pull), sa réponse doit pouvoir arriver.
    S.mode = b.mode; S.state = b.mode === 'device' ? S.device : b.state; S.sync = b.sync; S.reason = b.reason;
    emit('mode');
  }

  /* ── Écritures ────────────────────────────────────────────────────────── */
  function canWrite() { return S.mode === 'cloud' || S.mode === 'device'; }
  function guard() {
    if (!canWrite()) { var e = new Error('Exemple : rien n\'est enregistré. Quitte l\'exemple pour ajouter tes paris.'); e.readonly = true; throw e; }
  }

  /** Écrit des paris (état + stockage + file) en une seule passe. */
  function putMany(list) {
    if (!list || !list.length) return;
    var pos = new Map(S.state.bets.map(function (b, i) { return [b.id, i]; }));
    list.forEach(function (bet) {
      var i = pos.get(bet.id);
      if (i == null) { pos.set(bet.id, S.state.bets.length); S.state.bets.push(bet); } else S.state.bets[i] = bet;
    });
    persist();
    enqueueMany(list.map(function (bet) { return { op: 'up', id: bet.id, data: bet }; }));
  }
  function put(bet) { putMany([bet]); }

  /** Écrit des mouvements (état + stockage + file), comme putMany. */
  function putMvts(list) {
    if (!list || !list.length) return;
    var pos = new Map(S.state.mvts.map(function (m, i) { return [m.id, i]; }));
    list.forEach(function (m) {
      var i = pos.get(m.id);
      if (i == null) { pos.set(m.id, S.state.mvts.length); S.state.mvts.push(m); } else S.state.mvts[i] = m;
    });
    persist();
    enqueueMany(list.map(function (m) { return { op: 'up', id: m.id, data: m }; }));
  }
  /** Mouvement saisi (dépôt, retrait, solde réel, freebet). Pas borné par l'essai. */
  function addMvt(raw) {
    guard();
    if (raw && (raw.type === 'depot' || raw.type === 'retrait') && raw.bk == null && multi()) raw = Object.assign({}, raw, { bk: bkParDefaut() });
    var m = normalizeMvt(raw);
    while (S.state.mvts.some(function (x) { return x.id === m.id; }) || S.state.bets.some(function (b) { return b.id === m.id; })) m.id = U.uid();
    if (!m.montant) { var e = new Error('Indique un montant.'); e.code = 'montant'; throw e; }
    putMvts([m]);
    emit('mvt');
    return m;
  }
  /** Plusieurs mouvements d'un coup (soldes réels) : une seule mise à jour de l'écran. */
  function addMvts(list) {
    guard();
    var out = (list || []).map(normalizeMvt).filter(function (m) { return m.montant || m.src === 'solde'; });
    var pris = new Set(S.state.mvts.map(function (x) { return x.id; }).concat(S.state.bets.map(function (b) { return b.id; })));
    out.forEach(function (m) { while (pris.has(m.id)) m.id = U.uid(); pris.add(m.id); });
    putMvts(out);
    if (out.length) emit('mvt');
    return out;
  }
  /** Black list, stratégies ou styles des joueurs, dans l'ordre où elles ont été créées. */
  function fiches(type) {
    return (S.state.mvts || []).filter(function (m) { return m.type === type; })
      .sort(function (a, b) { return String(a.createdAt || '').localeCompare(String(b.createdAt || '')); });
  }
  /** Crée une fiche (sans id), ou enregistre celle de même id. */
  function saveFiche(raw) {
    guard();
    var prev = raw && raw.id && S.state.mvts.find(function (m) { return m.id === raw.id && estFiche(m); });
    var f = normalizeMvt(Object.assign({}, prev || {}, raw, prev ? { id: prev.id, createdAt: prev.createdAt, type: prev.type } : { id: null }));
    if (!estFiche(f)) throw new Error('Fiche inconnue');
    if (!f.nom) { var e = new Error('Donne un nom.'); e.code = 'nom'; throw e; }
    putMvts([f]);
    emit('fiche');
    return f;
  }
  /** Une étiquette change de nom sur tous ses paris (vers '' : elle en est retirée). Rend leur nombre. */
  function renommerTag(de, vers) {
    guard();
    var k = cleTag(de), out = [];
    S.state.bets.forEach(function (b) {
      if (!(b.tags || []).some(function (t) { return cleTag(t) === k; })) return;
      out.push(normalizeBet(Object.assign({}, b, { tags: b.tags.map(function (t) { return cleTag(t) === k ? vers : t; }) })));
    });
    putMany(out);
    if (out.length) emit('update');
    return out.length;
  }
  function updateMvt(id, patch) {
    guard();
    var prev = S.state.mvts.find(function (m) { return m.id === id; });
    if (!prev) return null;
    var next = normalizeMvt(Object.assign({}, prev, patch, { id: prev.id, createdAt: prev.createdAt }));
    putMvts([next]);
    emit('mvt');
    return next;
  }
  function deleteMvt(id) {
    guard();
    if (!S.state.mvts.some(function (m) { return m.id === id; })) return;
    S.state.mvts = S.state.mvts.filter(function (m) { return m.id !== id; });
    if (S.mode === 'device') S.device = S.state;
    persist();
    enqueue({ op: 'del', id: id });
    emit('mvt');
  }

  /** Relie le pari betId au freebet fbId ('' : à aucun) ; un autre freebet
   *  qu'il utilisait redevient disponible. */
  function lierFreebet(betId, fbId) {
    var out = [];
    S.state.mvts.forEach(function (m) {
      if (m.type !== 'freebet') return;
      if (m.id === fbId && m.betId !== betId) out.push(normalizeMvt(Object.assign({}, m, { betId: betId })));
      else if (m.id !== fbId && m.betId === betId) out.push(normalizeMvt(Object.assign({}, m, { betId: null })));
    });
    putMvts(out);
  }

  function addBet(raw) {
    guard();
    var e = essai();
    if (S.mode === 'device' && e && e.plein) {
      var x = new Error('Ton essai gratuit est terminé (' + e.limite + ' paris). Abonne-toi pour ajouter tes prochains paris.');
      x.code = 'essai';
      throw x;
    }
    // Sans bankroll dite : celle qui est affichée (la principale depuis la vue d'ensemble).
    if (raw && raw.bk == null && multi()) raw = Object.assign({}, raw, { bk: bkParDefaut() });
    var bet = normalizeBet(raw);
    while (S.state.bets.some(function (b) { return b.id === bet.id; })) bet.id = U.uid();
    // Noté après coup, déjà réglé : son résultat compte au jour du match, pas au jour de la saisie.
    if (bet.status !== 'pending' && !(raw && raw.settledAt) && bet.eventDate < U.today()) bet.settledAt = bet.eventDate + 'T21:00:00.000Z';
    if (bet.bankrollBefore == null) {
      var bk = BK.Stats.currentBankroll(vue(bkDe(bet)));
      bet.bankrollBefore = +bk.toFixed(2);
      bet.stakePercent = bk > 0 ? +(bet.stake / bk * 100).toFixed(2) : null;
    }
    put(bet);
    if (raw && raw._fbId != null) lierFreebet(bet.id, bet.isFreebet ? String(raw._fbId) : '');
    emit('add');
    return bet;
  }

  /** opts.manual : changement fait par l'utilisateur → le règlement
   *  automatique ne touchera plus jamais à ce pari (manualLock). */
  function updateBet(id, patch, opts) {
    guard();
    var prev = S.state.bets.find(function (b) { return b.id === id; });
    if (!prev) return null;
    var next = normalizeBet(Object.assign({}, prev, patch, { id: prev.id, createdAt: prev.createdAt }));
    if (opts && opts.manual) {
      if (patch.status != null && patch.status !== prev.status) {
        next.manualLock = next.status !== 'pending'; next.autoSettled = false;
        // Remis en attente : tout repart.
        if (next.status === 'pending') next.selections = next.selections.map(function (s) { return Object.assign({}, s, { result: 'pending', settle: null }); });
      } else {
        if (next.status === 'pending') next.manualLock = false;                  // repris en attente : il peut de nouveau se régler tout seul
        if (patch.selections) next = BK.Settle.corriger(prev, next);             // corrigé : son résultat suit
      }
    }
    put(next);
    if (patch && patch._fbId != null) lierFreebet(next.id, next.isFreebet ? String(patch._fbId) : '');
    else if (prev.isFreebet && !next.isFreebet) lierFreebet(next.id, '');
    emit('update');
    return next;
  }

  /** Lot de patches machine (règlement automatique, horaires, clôtures). tous : aussi les paris verrouillés
   *  à la main, pour un relevé qui ne touche pas à leur résultat (vitesse du court). */
  function applyPatches(list, tous) {
    if (!canWrite() || !list || !list.length) return 0;
    var byId = new Map(S.state.bets.map(function (b) { return [b.id, b]; })), out = [];
    list.forEach(function (x) {
      var prev = byId.get(x.id);
      if (!prev || prev.manualLock && !tous) return;
      out.push(normalizeBet(Object.assign({}, prev, x.patch, { id: prev.id, createdAt: prev.createdAt })));
    });
    putMany(out);
    if (out.length) emit('patches');
    return out.length;
  }

  /** Lot de patches DEMANDÉ par l'utilisateur (score saisi) : appliqué même
   *  aux paris verrouillés à la main, c'est lui qui vient de trancher. */
  function applyUserPatches(list) {
    guard();
    if (!list || !list.length) return 0;
    var byId = new Map(S.state.bets.map(function (b) { return [b.id, b]; })), out = [];
    list.forEach(function (x) {
      var prev = byId.get(x.id);
      if (!prev) return;
      out.push(normalizeBet(Object.assign({}, prev, x.patch, { id: prev.id, createdAt: prev.createdAt })));
    });
    putMany(out);
    if (out.length) emit('patches');
    return out.length;
  }

  function deleteBet(id) { deleteMany([id]); }
  /** Enlève des paris en une seule passe. → combien. */
  function deleteMany(liste) {
    guard();
    var ids = new Set(liste), avant = S.state.bets.length;
    S.state.bets = S.state.bets.filter(function (b) { return !ids.has(b.id); });
    if (S.mode === 'device') S.device = S.state;
    // Le freebet qu'un pari avait utilisé redevient disponible.
    var libres = S.state.mvts.filter(function (m) { return m.type === 'freebet' && m.betId && ids.has(m.betId); })
      .map(function (m) { return normalizeMvt(Object.assign({}, m, { betId: null })); });
    if (libres.length) putMvts(libres); else persist();
    enqueueMany(liste.map(function (id) { return { op: 'del', id: id }; }));
    emit('delete');
    return avant - S.state.bets.length;
  }

  /** Les transferts encore là, le plus récent d'abord : [{lot, n, t: quand (ms)}]. */
  function lots() {
    var par = {};
    S.state.bets.forEach(function (b) { if (b.lot) par[b.lot] = (par[b.lot] || 0) + 1; });
    return Object.keys(par).map(function (k) { return { lot: k, n: par[k], t: parseInt(k, 36) }; }).sort(function (a, b) { return b.t - a.t; });
  }
  /** Annule un transfert : ses paris s'en vont, les autres restent, et la bankroll de départ revient où elle était. */
  function annulerLot(lot) {
    var l = S.state.bets.filter(function (b) { return b.lot === lot; }), d = (S.state.settings.lots || {})[lot];
    if (!l.length) return 0;
    var bk = bkDe(l[0]), n = deleteMany(l.map(function (b) { return b.id; }));
    if (d) departLot(lot, bk, Math.max(0, depart(bk) - d));
    return n;
  }
  function depart(bk) { return (bankrolls().find(function (b) { return b.id === (bk || ''); }) || {}).initial || 0; }
  /** La bankroll de départ, recalculée par un transfert (js/transfert.js) : l'écart est gardé, pour revenir en arrière. */
  function departLot(lot, bk, montant) {
    var s = S.state.settings, l = Object.assign({}, s.lots), m = +(+montant).toFixed(2);
    l[lot] = (l[lot] || 0) + m - depart(bk);
    saveSettings(bk ? { lots: l, bankrolls: (s.bankrolls || []).map(function (b) { return b.id === bk ? Object.assign({}, b, { initial: m }) : b; }) } : { lots: l, initialBankroll: m });
  }

  function saveSettings(patch) {
    guard();
    S.state.settings = cleanSettings(Object.assign({}, S.state.settings, patch, { initialized: true }));
    persist();
    enqueue({ op: 'set', data: S.state.settings });
    emit('settings');
  }

  /* ── Plusieurs bankrolls ──────────────────────────────────────────────── */
  /** Toutes les bankrolls, la principale d'abord : [{id: '', nom, initial}, …]. */
  function bankrolls() {
    var s = S.state.settings || {};
    return [{ id: '', nom: s.nomPrincipale || 'Principale', initial: U.num(s.initialBankroll) || 0 }].concat(s.bankrolls || []);
  }
  function multi() { return !!((S.state.settings || {}).bankrolls || []).length; }
  /** Bankroll d'un pari ou d'un mouvement : la sienne si elle existe encore, sinon la principale. */
  function bkDe(x, ids) {
    if (!x || !x.bk) return '';
    if (!ids) { ids = {}; ((S.state.settings || {}).bankrolls || []).forEach(function (b) { ids[b.id] = 1; }); }
    return ids[x.bk] ? x.bk : '';
  }
  /** Bankroll affichée : '' (principale), un id, ou '*' (vue d'ensemble).
   *  Gardée sur l'appareil ; l'exemple a la sienne, en mémoire. */
  function scope() {
    if (!multi()) return '';
    var sc = S.mode === 'demo' ? S._scopeDemo : (S._scope != null ? S._scope : (S._scope = String(readLS(K.scope, '') || '')));
    if (sc === '*') return '*';
    return ((S.state.settings || {}).bankrolls || []).some(function (b) { return b.id === sc; }) ? sc : '';
  }
  function setScope(id) {
    id = id === '*' || BKID_RX.test(String(id || '')) ? String(id) : '';
    if (S.mode === 'demo') S._scopeDemo = id;
    else { S._scope = id; writeLS(K.scope, id, true); }
    emit('scope');
  }
  /** Bankroll d'un nouveau pari ou apport : l'affichée (la principale depuis la vue d'ensemble). */
  function bkParDefaut() { var sc = scope(); return sc === '*' ? '' : sc; }
  /** Ce que montre une bankroll (id : '' principale, un id, '*' toutes ;
   *  défaut : l'affichée) : ses paris, ses dépôts et retraits, son départ
   *  (vue d'ensemble : tout, départs additionnés). Une seule bankroll :
   *  S.state tel quel. */
  function vue(id) {
    if (!multi()) return S.state;
    if (id == null) id = scope();
    var l = bankrolls(), ids = {};
    l.forEach(function (b) { if (b.id) ids[b.id] = 1; });
    var tous = id === '*';
    if (!tous && id && !ids[id]) id = '';
    var ini = tous ? l.reduce(function (a, b) { return a + b.initial; }, 0) : (l.find(function (b) { return b.id === id; }) || l[0]).initial;
    return {
      settings: Object.assign({}, S.state.settings, { initialBankroll: ini, departPrincipale: l[0].initial }),
      bets: tous ? S.state.bets : S.state.bets.filter(function (b) { return bkDe(b, ids) === id; }),
      // Vue d'ensemble : tous les mouvements (soldes des sites, freebets) ;
      // une bankroll : ses dépôts et retraits seulement.
      mvts: tous ? vraisMvts(S.state.mvts) : (S.state.mvts || []).filter(function (m) { return (m.type === 'depot' || m.type === 'retrait') && bkDe(m, ids) === id; }),
      scope: id
    };
  }
  function nomLibre(nom, sauf) {
    var n = String(nom == null ? '' : nom).trim().slice(0, 30);
    if (!n) throw new Error('Donne un nom à ta bankroll.');
    if (bankrolls().some(function (b) { return b.id !== sauf && b.nom.toLowerCase() === n.toLowerCase(); })) throw new Error('Tu as déjà une bankroll « ' + n + ' ».');
    return n;
  }
  /** Nouvelle bankroll {nom, initial} → {id, nom, initial}. */
  function addBankroll(o) {
    guard();
    o = o || {};
    var l = (S.state.settings.bankrolls || []).slice();
    if (l.length >= MAX_BK) throw new Error((MAX_BK + 1) + ' bankrolls au plus.');
    var nom = nomLibre(o.nom, null), ini = U.num(o.initial);
    if (!(ini > 0)) throw new Error('Indique sa bankroll de départ.');
    var id;
    do { id = 'b' + Math.random().toString(36).slice(2, 9); } while (!BKID_RX.test(id) || l.some(function (b) { return b.id === id; }));
    var b = { id: id, nom: nom, initial: +ini.toFixed(2) };
    l.push(b);
    saveSettings({ bankrolls: l });
    return b;
  }
  /** Renomme une bankroll ou change son départ ('' : la principale). */
  function updateBankroll(id, o) {
    guard();
    o = o || {};
    var ini = o.initial != null ? U.num(o.initial) : null;
    if (ini != null && !(ini >= 0)) throw new Error('Bankroll de départ invalide.');
    if (!id) {
      var p = {};
      if (o.nom != null) p.nomPrincipale = nomLibre(o.nom, '');
      if (ini != null) p.initialBankroll = ini;
      saveSettings(p);
      return;
    }
    saveSettings({ bankrolls: (S.state.settings.bankrolls || []).map(function (b) {
      return b.id !== id ? b : { id: b.id, nom: o.nom != null ? nomLibre(o.nom, id) : b.nom, initial: ini != null ? ini : b.initial };
    }) });
  }
  /** Supprime une bankroll. Vide : elle disparaît. Sinon elle rejoint la
   *  principale : ses paris, ses apports et son départ (rien ne se perd, le
   *  total ne bouge pas). Rend le nombre de paris déplacés. */
  function deleteBankroll(id) {
    guard();
    var b = (S.state.settings.bankrolls || []).find(function (x) { return x.id === id; });
    if (!b) return 0;
    var bets = S.state.bets.filter(function (x) { return x.bk === id; }).map(function (x) { var c = Object.assign({}, x); delete c.bk; return normalizeBet(c); });
    var mv = (S.state.mvts || []).filter(function (m) { return m.bk === id; }).map(function (m) { var c = Object.assign({}, m); delete c.bk; return normalizeMvt(c); });
    if (bets.length) putMany(bets);
    if (mv.length) putMvts(mv);
    var p = { bankrolls: S.state.settings.bankrolls.filter(function (x) { return x.id !== id; }) };
    if (bets.length || mv.length) p.initialBankroll = +((U.num(S.state.settings.initialBankroll) || 0) + b.initial).toFixed(2);
    saveSettings(p);
    if (scope() === '' && (S.mode === 'demo' ? S._scopeDemo : S._scope) === id) setScope('');
    return bets.length;
  }

  async function resetAll() {
    guard();
    var p = pause();
    if (S.mode === 'cloud') {
      await api('POST', { op: 'reset' });
      saveQueue([]);
      S.state = defaults();
      persist();
    } else {
      S.device.bets = []; S.device.mvts = []; S.device.settings = cleanSettings(null);
      writeDevice();
      S.state = S.device;
    }
    // Tout effacer n'arrête pas une pause choisie.
    if (p) ecrirePause(p.fin, p.debut);
    emit('reset');
  }

  /* ── Pause choisie (garde-fous) ───────────────────────────────────────── */
  // Programme et cotes masqués, ajout d'un pari sur confirmation. Elle ne
  // s'arrête pas avant la fin ; on peut la prolonger.
  /** {debut, fin} (ISO) tant que la pause court, sinon null. */
  function pause(now) {
    if (S.mode === 'demo') return null;
    var st = S.state.settings || {}, fin = Date.parse(st.pauseUntil || '');
    return fin > (now || Date.now()) ? { fin: new Date(fin).toISOString(), debut: st.pauseStart || null } : null;
  }
  /** Les deux champs de la pause, sans toucher au reste des réglages. */
  function ecrirePause(fin, debut) {
    S.state.settings = cleanSettings(Object.assign({}, S.state.settings, { pauseUntil: fin, pauseStart: debut }));
    persist();
    enqueue({ op: 'set', data: S.state.settings });
    emit('settings');
  }
  /** Commence une pause de n jours, ou prolonge celle qui court de n jours. */
  function startPause(jours) {
    guard();
    var n = Math.max(1, Math.min(365, Math.round(U.num(jours) || 0))), cur = pause(), t = Date.now();
    ecrirePause(new Date((cur ? Date.parse(cur.fin) : t) + n * 864e5).toISOString(), cur && cur.debut ? cur.debut : new Date(t).toISOString());
    emit('pause');
    return pause();
  }

  /* ── Import / export ──────────────────────────────────────────────────── */
  function exportData() {
    return { app: 'Bankroll Manager', version: 2, exportedAt: new Date().toISOString(),
      settings: S.state.settings, bets: S.state.bets, mouvements: S.state.mvts || [] };
  }

  /** Accepte les sauvegardes de ce site et celles de la version de juillet
   *  ({settings:{initialBankroll…}, bets:[…]}), et les paris lus dans un
   *  tableur (BK.Import, opts.essai). Fusion : un pari de même id est
   *  remplacé, les autres sont ajoutés. S.lastImport : {importes, refuses}. */
  function importData(obj, opts) {
    guard();
    if (!obj || !Array.isArray(obj.bets)) throw new Error('Fichier non reconnu (aucune liste de paris)');
    // Tableur (opts.essai) : ses paris vont dans la bankroll choisie (opts.bk),
    // sinon l'affichée. Sauvegarde de ce site : chaque pari garde la sienne.
    var bkTab = opts && opts.essai && multi() ? (opts.bk != null ? String(opts.bk) : bkParDefaut()) : null;
    var list = obj.bets.filter(function (raw) { return raw && typeof raw === 'object'; }).map(function (raw) {
      return normalizeBet(Object.assign({}, raw, { source: raw.source || 'import' }, bkTab != null && raw.bk == null ? { bk: bkTab } : {}));
    });
    // Bankrolls d'une sauvegarde que cet appareil ne connaît pas encore :
    // reprises si des paris ou des apports y sont rangés.
    var defs = obj.settings && Array.isArray(obj.settings.bankrolls) ? cleanSettings({ bankrolls: obj.settings.bankrolls }).bankrolls : [];
    var reprises = bankrollsDe(list.concat(Array.isArray(obj.mouvements) ? obj.mouvements : []), defs, S.state.settings.bankrolls);
    if (reprises.length) saveSettings({ bankrolls: (S.state.settings.bankrolls || []).concat(reprises) });
    // opts.essai (tableur venu d'ailleurs) : l'essai gratuit vaut comme pour
    // une saisie, les paris nouveaux les plus récents entrent, les autres
    // attendent l'abonnement. Une sauvegarde de ce site n'est JAMAIS bornée :
    // pas de données en otage (fin d'abonnement, changement d'appareil).
    var e = opts && opts.essai && S.mode === 'device' ? essai() : null, refuses = 0;
    if (e) {
      var ids = new Set(S.state.bets.map(function (b) { return b.id; }));
      var neufs = list.filter(function (b) { return !ids.has(b.id); });
      if (neufs.length > e.restants) {
        var gardes = new Set(neufs.slice().sort(function (a, b) { return String(b.eventDate).localeCompare(String(a.eventDate)); })
          .slice(0, e.restants).map(function (b) { return b.id; }));
        refuses = neufs.length - gardes.size;
        list = list.filter(function (b) { return ids.has(b.id) || gardes.has(b.id); });
      }
    }
    putMany(list);
    // Mouvements d'une sauvegarde de ce site : repris tels quels (même id = remplacé).
    if (Array.isArray(obj.mouvements)) putMvts(obj.mouvements.filter(function (m) { return m && typeof m === 'object'; }).map(normalizeMvt));
    var n = list.length;
    S.lastImport = { importes: n, refuses: refuses };
    if (obj.settings && (opts && opts.withSettings || !S.state.settings.initialized)) {
      var s = obj.settings;
      saveSettings({
        initialBankroll: U.num(s.initialBankroll) || 0, unitValue: U.num(s.unitValue) || 0,
        currency: s.currency, unitMode: s.unitMode, unitPct: s.unitPct,
        customBooks: (S.state.settings.customBooks || []).concat(Array.isArray(s.customBooks) ? s.customBooks : [])
      });
    }
    emit('import');
    return n;
  }

  BK.Store = Object.assign(S, {
    K: K, defaults: defaults, normalizeBet: normalizeBet, normalizeMvt: normalizeMvt, cleanSettings: cleanSettings, on: on, emit: emit,
    boot: boot, emmenager: emmenager, connect: connect, disconnect: disconnect, pull: pull, flush: flush, aRelire: aRelire, rafraichir: rafraichir, pendingWrites: pendingWrites,
    mergeDevice: mergeDevice, mergeLater: mergeLater, mergeDismissed: mergeDismissed,
    copyAccount: copyAccount, copyLater: copyLater, copyDismissed: copyDismissed,
    startDemo: startDemo, stopDemo: stopDemo, canWrite: canWrite,
    addBet: addBet, updateBet: updateBet, applyPatches: applyPatches, applyUserPatches: applyUserPatches, deleteBet: deleteBet, lots: lots, annulerLot: annulerLot, departLot: departLot,
    addMvt: addMvt, addMvts: addMvts, updateMvt: updateMvt, deleteMvt: deleteMvt, vraisMvts: vraisMvts,
    fiches: fiches, saveFiche: saveFiche, renommerTag: renommerTag, cleTag: cleTag,
    saveSettings: saveSettings, resetAll: resetAll, exportData: exportData, importData: importData, pause: pause, startPause: startPause,
    bankrolls: bankrolls, multi: multi, bkDe: bkDe, scope: scope, setScope: setScope, bkParDefaut: bkParDefaut, vue: vue,
    addBankroll: addBankroll, updateBankroll: updateBankroll, deleteBankroll: deleteBankroll, MAX_BK: MAX_BK,
    illimite: illimite, essai: essai, checkout: checkout, annuel: annuel, portail: portail, verifier: verifier,
    _queue: queue, _indisponible: indisponible, _union: union
  });
})(window.BK = window.BK || {});
