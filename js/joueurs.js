/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le match d'un joueur (BK.Joueurs)

   « Joel Embiid : plus de 24,5 points », noté sans son match : rien ne dit qui
   joue contre qui. Les feuilles de match, elles, disent dans quelle équipe joue
   chaque joueur (js/resultats.js, tout compte connecté). Pour chaque pari en
   attente de ce genre :
   1. les matchs possibles : son sport, les compétitions connues (celle du pari
      si elle est écrite), le jour du pari, nuit comprise ; quand la date est
      restée celle de la saisie, la semaine qui suit aussi ;
   2. son équipe : celle de la feuille où son nom est écrit. Match fini : sa
      propre feuille. Pas encore joué : la dernière de chacune des deux équipes ;
   3. son match : le PREMIER de cette équipe après la saisie, même s'il n'y a pas
      joué. Jamais « celui où on a trouvé son nom » : ce serait régler avec les
      points d'un autre jour.
   Relié, il se règle comme les autres (js/prog.js, js/resultats.js).

   Au moindre doute, rien n'est relié : on demande « Quel match ? », et un
   toucher suffit (choisir). Le doute :
   - deux joueurs de ce nom, dans deux équipes ou dans la même ;
   - un nom de famille seul (« Williams ») quand une feuille ne se lit pas ;
   - son équipe venait de jouer quand le pari a été noté : ce match, ou le suivant ?
   - son équipe a joué, et il n'est pas sur la feuille ;
   - son premier match est à plus de 4 jours de la saisie ;
   - personne de ce nom, mais un autre à une lettre près (« Joel Embid »).
   Cherché partout sans être trouvé, une fois les jours possibles passés : « à
   vérifier », et on dit quoi faire (review « introuvable »).

   Une équipe écrite seule (« PSG gagne ») : js/liens.js relie son match du jour.
   Pas de match ce jour-là : son premier des jours suivants, sous les mêmes
   conditions, sinon la même question.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, M = BK.Markets, SP = BK.Sports, R = BK.Resultats, L = BK.Liens;
  var HEURE = 3600e3, JOUR = 24 * HEURE, AVANCE = 7;
  // Jusqu'où remonter pour la dernière feuille d'une équipe : la semaine, puis trois si elle n'a pas joué (la trêve d'hiver).
  var RECUL = [8, 20];
  // Feuilles lues par demande et par passage, allers-retours, matchs proposés. FOULE : au-delà, on ne cherche plus qui était absent ce soir-là.
  var LOT = 40, PASSAGE = 320, TOURS = 24, MAX = 4, FOULE = 40;

  /* ── Les noms ─────────────────────────────────────────────────────────── */
  function qui(nom) {
    var m = M.motsNom(nom);
    return { nom: String(nom), mots: m, cle: m.slice().sort().join(' '), n: m.filter(function (x) { return x.length > 1; }).length };
  }
  /** Le joueur du pari. connu : celui que tout le monde comprend (« Embiid », « J. Embiid », « SGA »), s'il n'y en a qu'un dans ce sport (js/noms.js).
   *  C'est lui et personne d'autre : « Dembélé » n'est pas Karamoko Dembele, comme dans le ticket rapide. */
  function cherchee(nom, sport) {
    var q = qui(nom), x = BK.Noms.joueurConnu(nom, sport);
    q.connu = x ? qui(x.nom) : null;
    return q;
  }
  /** À quel point ce nom de feuille est celui du pari. 5 : le joueur connu ; 4 : le même, prénom et nom ; 3 : abrégé (« Cam Johnson ») ; 2 : le même,
   *  d'un seul mot (« Pedri ») ; 1 : une partie (« Williams », « J. Williams ») ; 0 : un autre (« Pablo » n'est pas Pablo Sarabia, et Mohamed Salah
   *  El Boukammiri n'est pas Mohamed Salah). */
  function force(q, p) {
    if (q.faute) return faute(q, p) ? 1 : 0;
    if (q.connu && p.cle === q.connu.cle) return 5;
    if (p.cle === q.cle) return q.n > 1 ? 4 : 2;
    if ((p.mots.length < 2 && q.n > 1) || !R.memeNom(q.nom, p.nom)) return 0;
    if (q.connu) return p.mots.length <= q.connu.mots.length && R.memeNom(q.connu.nom, p.nom) ? 3 : 0;
    return q.n > 1 && p.n > 1 && p.mots.length <= q.mots.length ? 3 : 1;
  }
  /** Une faute de frappe : « Joel Embid », « Wembayama ». */
  function faute(q, p) {
    function pres(a, b) { var max = a.length > 14 ? 2 : 1; return a.length > 5 && BK.Noms.ecart(a, b, max) <= max; }
    return q.n > 1 ? p.n > 1 && pres(q.cle, p.cle) : p.mots.some(function (m) { return pres(q.cle, m); });
  }

  /* ── Les équipes ──────────────────────────────────────────────────────── */
  /** Le soir d'un match : celui qui commence avant 8 h du matin (la NBA) est de la veille. */
  function soir(e) { return e.time && e.time < '08:00' ? U.addDays(e.day, -1) : e.day; }
  /** Les féminines et les jeunes d'un club portent souvent son nom. */
  function genre(comp) { return /femme|f[ée]minin|women/i.test(comp) ? '|f' : /\bU-?\d\d\b|jeunes|espoirs/i.test(comp) ? '|j' : ''; }
  function camp(e, c) { return e.sport + '|' + U.normName(c === 'A' ? e.a : e.b) + genre(e.comp); }
  function cote(e, t) { return camp(e, 'A') === t ? 'A' : camp(e, 'B') === t ? 'B' : ''; }
  var vus = { gen: -1, feuilles: Object.create(null), finis: null, avis: null };
  function ajour() { if (vus.gen !== R.gen()) { vus.gen = R.gen(); vus.finis = null; vus.avis = Object.create(null); } }
  /** Les matchs finis de chaque équipe, du plus ancien au plus récent. */
  function finis(t) {
    ajour();
    if (!vus.finis) {
      vus.finis = Object.create(null);
      R.tous().forEach(function (e) {
        if (e.st === 'f') ['A', 'B'].forEach(function (c) { var k = camp(e, c); (vus.finis[k] = vus.finis[k] || []).push(e); });
      });
    }
    return vus.finis[t] || [];
  }

  /* ── Les feuilles ─────────────────────────────────────────────────────── */
  /* Une feuille ne change plus : celles déjà lues restent sur l'appareil (les noms et leur camp, rien du pari), rouvrir l'outil ne les redemande
     pas. [entière, « Nom;Nom… » du camp A, du camp B], ou 0 : rien dedans. Mémoire pleine : elles laissent la place aux paris. */
  var CLE = 'bk_feuilles_v1', GARDE = 400, gardees = null;
  function garde() {
    if (!gardees) {
      try { gardees = JSON.parse(localStorage.getItem(CLE)); } catch (_) { /* illisible : on relira */ }
      if (!gardees || typeof gardees !== 'object' || Array.isArray(gardees)) gardees = {};
    }
    return gardees;
  }
  function garder(now) {
    var g = garde(), neuf = false, ids;
    Object.keys(vus.feuilles).forEach(function (id) {
      var x = vus.feuilles[id];
      if (g[id] !== undefined || now < x.debut + JOUR / 2) return;     // un match à peine fini : sa feuille peut encore être corrigée
      g[id] = x.l.length ? [x.entiere ? 1 : 0].concat(['A', 'B'].map(function (c) {
        return x.l.filter(function (p) { return p.c === c; }).map(function (p) { return p.nom.replace(/;/g, ' '); }).join(';');
      })) : 0;
      neuf = true;
    });
    if (!neuf) return;
    ids = Object.keys(g);
    ids.slice(0, Math.max(0, ids.length - GARDE)).forEach(function (id) { delete g[id]; });
    try { localStorage.setItem(CLE, JSON.stringify(g)); } catch (_) { try { localStorage.removeItem(CLE); } catch (_) { /* rien */ } }
  }
  function deplier(g) {
    return !Array.isArray(g) ? [] : ['A', 'B'].reduce(function (l, c, i) {
      return l.concat(String(g[i + 1] || '').split(';').filter(Boolean).map(function (n) { var y = qui(n); y.c = c; return y; }));
    }, []);
  }
  function noms(f) {
    var l = f === 'vide' ? [] : f.joueurs && f.joueurs.length ? f.joueurs
      : (f.buts || []).filter(function (b) { return b.t !== 'csc'; }).concat(f.essais || []).map(function (b) { return { n: b.j, c: b.c, e: b.e }; });
    return l.filter(function (p) { return p && p.n; }).map(function (p) { var y = qui(p.n); y.c = p.c || (p.e === 0 ? 'A' : 'B'); return y; });
  }
  /** La feuille d'un match : { l: [{ nom, mots, cle, c: 'A' | 'B' }], entiere } ; undefined : pas lue ; null : pas encore publiée ; false : il n'y en aura pas.
   *  entiere : tous ceux qui ont joué y sont. Pas en NFL : seulement ceux qui ont une statistique. */
  function feuille(e, now) {
    var id = e.id.slice(3), f = R.fiche(e), x = vus.feuilles[id], g;
    if (f && (!x || x.f !== f)) x = vus.feuilles[id] = { f: f, debut: e.start, l: noms(f), entiere: !!(f.joueurs && f.joueurs.length) && e.sport !== 'Football US' };
    if (!x) {
      g = garde()[id];
      if (g === undefined) return f === undefined ? undefined : now < e.start + 3 * JOUR ? null : false;
      x = vus.feuilles[id] = { f: null, debut: e.start, l: deplier(g), entiere: !!(g && g[0]) };
    }
    return x.l.length ? x : false;
  }
  function dedans(f, q, c) { return f.l.some(function (p) { return p.c === c && force(q, p) > 0; }); }

  /**
   * Les joueurs de ce nom dans les équipes de ces matchs : { l: [{ t: l'équipe, nom, f: force }] }, avec ce qu'il faut lire avant de répondre
   * (jours, fiches), ce qui n'est pas encore publié (attendues), et ce qui manque : ouvert (un match n'est pas fini), muet (une feuille ne se lit
   * pas), inconnue (une équipe sans feuille récente). veille : pour un match fini aussi, la feuille d'avant de chaque équipe.
   */
  function chercher(l, q, now, veille) {
    var o = { l: [], jours: [], fiches: [], attendues: [], ouvert: false, muet: false, inconnue: false };
    function lire(e, c, t) {
      var f = feuille(e, now);
      if (f === undefined) o.fiches.push(e);
      else if (f === null) o.attendues.push(e);
      else if (f) f.l.forEach(function (p) { var n = (!c || p.c === c) && force(q, p); if (n) o.l.push({ t: t || camp(e, p.c), nom: p.nom, f: n }); });
      return f;
    }
    l.forEach(function (e) {
      if (e.st === 'f' && !veille) {
        var f = lire(e);
        if (f === null) o.ouvert = true;
        if (f === false) o.muet = true;
        return;
      }
      // Toujours « à venir » un jour après : ce résultat-là n'arrivera plus.
      if ((e.st === 'v' || e.st === 'j') && now < e.start + JOUR) o.ouvert = true;
      var k = RECUL.map(function (n) { return R.cles(e.sport, U.addDays(soir(e), -n), soir(e)); });
      if (!R.lues(k[0])) { o.jours = o.jours.concat(k[0]); return; }
      ['A', 'B'].forEach(function (c) {
        var t = camp(e, c), avant = finis(t).filter(function (x) { return x.start < e.start; }).slice(-3).reverse(), f = false;
        for (var i = 0; i < avant.length && !f; i++) { f = lire(avant[i], cote(avant[i], t), t); if (f === undefined) return; }
        if (!f && !avant.length && !R.lues(k[1])) o.jours = o.jours.concat(k[1]);
        else if (!f) o.inconnue = true;
      });
    });
    return o;
  }
  function plus(a, b) {
    return { l: a.l.concat(b.l), jours: a.jours.concat(b.jours), fiches: a.fiches.concat(b.fiches), attendues: a.attendues.concat(b.attendues),
      ouvert: a.ouvert || b.ouvert, muet: a.muet || b.muet, inconnue: a.inconnue || b.inconnue };
  }
  /** Les noms les plus proches de celui du pari, chacun une fois par équipe. */
  function meilleurs(r) {
    var f = Math.max.apply(null, r.l.map(function (x) { return x.f; }).concat(0)), vu = {};
    return r.l.filter(function (x) { var k = x.t + '|' + M.cleJoueur(x.nom); return x.f === f && !vu[k] && (vu[k] = true); });
  }
  /** Ce qu'il reste à lire avant de répondre. Rien si le joueur connu est déjà trouvé : un seul homme s'appelle ainsi. */
  function besoin(r, l) { return l.length && l[0].f === 5 ? null : r.jours.length ? { jours: r.jours } : r.fiches.length ? { fiches: r.fiches } : null; }

  /* ── Où en est la recherche ───────────────────────────────────────────── */
  /** La compétition écrite, quand elle dit où chercher (« NBA ») ; sinon ''. */
  function voulue(sport, comp) { return comp && R.connu({ sport: sport, comp: comp }) ? U.normName(comp) : ''; }
  /** Ce que la ligne dit d'autre que le joueur, le sport ou la compétition : peut-être son équipe. */
  function ecrit(s, sport, comp) {
    var n = U.normName(s.event || ''), p = U.normName(s.mk.player);
    return !n || n === p || (n + ' ').indexOf(p + ' ') === 0 || SP.canon(s.event) || n === U.normName(comp) || voulue(sport, s.event) ? '' : s.event;
  }
  /**
   * Avec ce qui est déjà lu, le match de cette ligne :
   *   { e, nom } trouvé · { choix: [{ e, nom }], … } à demander (juste : son équipe venait de jouer ; sans : elle a joué sans lui ; faute : un
   *   nom qui ressemble) ·
   *   { jours } ou { fiches } à lire d'abord · { attend: true, absent: le premier jour où il n'était dans aucun match, saisi: les suivants
   *   comptent aussi } · { fini: true } introuvable.
   * Rien n'est demandé au serveur, rien n'est écrit.
   */
  function avis(s, b, now) {
    now = now || Date.now();
    var sport = SP.ofSel(s, b), j = L.quand(b, now), q = cherchee(s.mk.player, sport), saisi = j.dit === j.note, attendues = [], absent = '';
    var dernier = saisi ? U.addDays(j.note, AVANCE) : j.dit, k = R.cles(sport, saisi ? U.addDays(j.note, -1) : j.dit, dernier);
    if (!R.lues(k)) return { jours: k };
    var comp = voulue(sport, L.compet(s, b)) || voulue(sport, s.event), miennes = BK.Prog.miennes(), menu = SP.info(sport).comps, note = ecrit(s, sport, L.compet(s, b));
    var tout = R.tous().filter(function (e) { return e.sport === sport && (!comp || U.normName(e.comp) === comp); });
    var ici = tout.filter(function (e) { return saisi ? e.start >= j.pris - L.DUREE && soir(e) <= dernier : U.duJour(e, j.dit); });
    function rang(e) { var i = menu.indexOf(e.comp); return i === -1 ? menu.length : i; }
    function parRang(x, y) { return rang(x) - rang(y); }
    function connue(e) { return !!comp || R.connu(e, miennes); }
    function grande(e) { return !!comp || rang(e) < menu.length; }
    function petite(e) { return !grande(e); }
    function fini(e) { return e.st === 'f'; }
    function siens(t, l) { return l.filter(function (e) { return cote(e, t); }); }
    function attendre() { return { attend: true, attendues: attendues, absent: absent, saisi: saisi, jour: j.dit }; }
    function demander(l, x) {
      var ids = {};
      l = l.filter(function (c) { var k = c.e && c.e.id + '|' + c.nom; return k && !ids[k] && (ids[k] = true); }).sort(function (x, y) { return parRang(x.e, y.e); }).slice(0, MAX);
      return Object.assign({ choix: l.sort(function (x, y) { return x.e.start - y.e.start; }), attendues: attendues }, x);
    }
    /** Son équipe est connue : lequel de ses matchs ? */
    function conclure(l, doute) {
      var x = l.map(function (y) { return { t: y.t, nom: y.nom, e: siens(y.t, ici)[0] }; }), e = x[0].e, t = x[0].t, nom = x[0].nom, f, suite, av, ecart;
      function parmi(l, o) { return demander(l.map(function (y) { return { e: y, nom: nom }; }), o); }
      if (doute || x.length > 1 || (note && !BK.Prog.memeCamp(note, e.a) && !BK.Prog.memeCamp(note, e.b))) return demander(x);
      suite = siens(t, ici).slice(1);
      if (fini(e)) {
        f = feuille(e, now);
        if (f === undefined) return { fiches: [e] };
        if (f && f.entiere && !dedans(f, q, cote(e, t))) return parmi([e].concat(suite.slice(0, 1)), { sans: e });
      }
      // Reporté ou annulé, et son équipe joue bientôt un autre match.
      if ((e.st === 'r' || e.st === 'n') && suite[0]) return parmi([e, suite[0]]);
      // Deux matchs le même soir (au baseball) ; à la date écrite, celui de la nuit et celui du soir.
      if (suite[0] && (!saisi || soir(suite[0]) === soir(e))) return parmi([e].concat(suite).filter(function (y) { return !saisi || soir(y) === soir(e); }));
      if (saisi) {
        av = siens(t, tout).filter(function (y) { return y.start < j.pris - L.DUREE && (fini(y) || y.st === 'j' || y.st === 'x'); }).pop();
        ecart = av ? j.pris - av.start : Infinity;
        if (ecart <= 12 * HEURE || (ecart <= 36 * HEURE && soir(e) > j.note)) {
          f = feuille(av, now);
          if (f === undefined && fini(av)) return { fiches: [av] };
          if (!f || !f.entiere || dedans(f, q, cote(av, t))) return parmi([av, e], { juste: av });
        }
        if (soir(e) > U.addDays(j.note, L.AVANCE)) return parmi([e]);
      }
      return { e: e, nom: nom };
    }

    // Soir après soir : les compétitions du menu d'abord. Un prénom et un nom trouvés là suffisent ; sinon, les autres aussi.
    var soirs = {}, bloque = false, ouvert = false, r, l, i, g, a, ordre;
    function lu(x) { r = r ? plus(r, x) : x; l = meilleurs(r); a = besoin(r, l); return !a; }
    ici.filter(connue).sort(parRang).forEach(function (e) { var x = soir(e); (soirs[x] = soirs[x] || []).push(e); });
    ordre = Object.keys(soirs).sort();
    for (i = 0; i < ordre.length; i++) {
      g = soirs[ordre[i]];
      r = null;
      if (!lu(chercher(g.filter(grande), q, now))) return a;
      if ((!l.length || l[0].f < 3) && !lu(chercher(g.filter(petite), q, now))) return a;
      // Personne, ou un seul mot en commun : les feuilles d'avant disent si son équipe a joué sans lui, et si un autre porte ce nom.
      if (l.length ? l[0].f === 1 : !r.ouvert) {
        if (g.filter(fini).length > FOULE) r.inconnue = true;
        else if (!lu(chercher(g.filter(fini), q, now, true))) return a;
      }
      attendues = attendues.concat(r.attendues);
      // Un match d'avant n'est pas fini, et on ne sait rien d'une de ses équipes : ce pourrait être la sienne.
      if (l.length) return bloque ? attendre() : conclure(l, l[0].f === 1 && (r.muet || r.inconnue || r.attendues.length > 0));
      if (r.ouvert || !R.entieres(R.cles(sport, ordre[i], ordre[i]))) { ouvert = true; bloque = bloque || r.inconnue; } else absent = absent || ordre[i];
    }
    // Rien dans ce qui vient : jouait-il juste avant la saisie ? Ce match-là, ou le prochain, pas encore annoncé.
    if (saisi) {
      g = tout.filter(function (e) { return connue(e) && fini(e) && e.start < j.pris - L.DUREE && e.start > j.pris - 36 * HEURE; }).sort(parRang);
      r = null;
      if (!lu(chercher(g.filter(grande), q, now))) return a;
      if (!l.length && !lu(chercher(g.filter(petite), q, now))) return a;
      if (l.length) return demander(l.map(function (x) { return { e: siens(x.t, g).pop(), nom: x.nom }; }), { juste: true });
    }
    // Personne : le nom est peut-être mal écrit. Celui d'un joueur connu est bon.
    l = q.connu ? [] : meilleurs(chercher(ici.filter(connue), Object.assign({}, q, { faute: true }), now));
    if (l.length) return demander(l.map(function (x) { return { e: siens(x.t, ici)[0], nom: x.nom }; }), { faute: true });
    // Une journée illisible (une source en panne) : on attend encore, mais pas toujours.
    ouvert = ouvert || (!R.entieres(k) && U.today(now) <= U.addDays(dernier, 5));
    return ouvert || attendues.length || U.today(now) <= U.addDays(dernier, 1) ? attendre() : { fini: true };
  }

  /**
   * Une équipe écrite seule, sans match le jour du pari : { e, sens } son premier match après la saisie, si les jours d'avant ont été lus en
   * entier et si elle ne venait pas de jouer ; { choix: [{ e, sens }] } au moindre doute ; null : aucun match connu.
   */
  function avisEquipe(s, b, now) {
    var sport = SP.ofSel(s, b), j = L.quand(b, now), saisi = j.dit === j.note, comp = U.normName(L.compet(s, b)), de = U.addDays(j.dit, -1), x;
    var l = BK.Prog.candidats(s.event, undefined, sport, de, U.addDays(j.dit, saisi ? AVANCE : 1)).filter(function (y) { return !saisi || y.e.start >= j.pris - 36 * HEURE; })
      .sort(function (y, z) { return y.e.start - z.e.start; }).map(function (y) { return { e: y.e, sens: y.swapped ? -1 : 1 }; });
    if (!l.length) return null;
    x = l[0];
    return saisi && x.e.start >= j.pris - L.DUREE && soir(x.e) <= U.addDays(j.note, L.AVANCE) && !(l[1] && soir(l[1].e) === soir(x.e)) && x.e.st !== 'r' && x.e.st !== 'n' &&
      (!comp || comp === U.normName(x.e.comp)) && !BK.Prog.plusieurs(s.event, sport) && R.entieres(R.cles(sport, de, x.e.day)) ? x : { choix: l.slice(0, MAX) };
  }

  /* ── Un passage ───────────────────────────────────────────────────────── */
  /** Ce que cette ligne cherche : 'joueur', 'equipe' (js/liens.js ne l'a pas reliée), ou ''. Trop vieille pour le serveur : rien. */
  function cherche(s, b, now) {
    if (L.source(s, b) !== 'prog' || L.quand(b, now).dit <= U.addDays(U.today(now), 1 - R.AGE)) return '';
    return L.joueurSeul(s, SP.ofSel(s, b)) ? 'joueur' : s.event && !SP.sides(s.event) ? 'equipe' : '';
  }
  function chaque(bets, fn) {
    var now = Date.now();
    (bets || []).forEach(function (b) {
      if (L.enAttente(b)) (b.selections || []).forEach(function (s, i) { var c = cherche(s, b, now); if (c) fn(s, b, i, c === 'joueur'); });
    });
  }
  function reste(bets) { var n = 0; chaque(bets, function () { n++; }); return n > 0; }
  function cle(e) { return e.id.slice(3).replace(':', ':' + e.jour + ':'); }
  /** « Embiid », « J. Embiid » : le nom entier de la feuille. Un prénom et un nom déjà écrits restent tels quels. */
  function complete(ecrit, nom) { return nom && qui(ecrit).n < 2 ? nom : ''; }
  /** Même pari, cette ligne reliée à ce match. nom : le joueur, s'il faut le compléter. */
  function relie(b, i, c, now) {
    var j = L.quand(b, now), sels = b.selections.map(function (s, k) {
      return k !== i ? s : L.poser(c.nom ? Object.assign({}, s, { mk: Object.assign({}, s.mk, { player: c.nom }) }) : s, { c: { ev: c.e }, sens: c.sens || 1 }, j, now, 'prog');
    }), p = { selections: sels };
    if (sels.length === 1) { p.eventDate = c.e.day; p.competition = ''; }
    return p;
  }
  /** Ce qu'il faut lire pour avancer, pour tous ces paris : jours, fiches, et celles qui n'étaient pas encore publiées (encore). */
  function aLire(bets) {
    var jours = {}, fiches = {}, encore = {};
    chaque(bets, function (s, b, i, joueur) {
      var a = joueur ? avis(s, b) : {};
      (a.jours || []).forEach(function (k) { jours[k] = 1; });
      (a.fiches || []).forEach(function (e) { fiches[cle(e)] = 1; });
      (a.attendues || []).forEach(function (e) { encore[cle(e)] = 1; });
    });
    return { jours: Object.keys(jours).sort(), fiches: Object.keys(fiches), encore: Object.keys(encore) };
  }
  /** Les journées de leurs matchs possibles : les scores ont pu changer depuis la dernière lecture (R.lire ne redemande que ce qui date). */
  function journees(bets) {
    var t = {};
    chaque(bets, function (s, b) {
      var j = L.quand(b, Date.now()), saisi = j.dit === j.note;
      R.cles(SP.ofSel(s, b), U.addDays(j.dit, saisi ? -1 : 0), U.addDays(j.dit, saisi ? AVANCE : 0)).forEach(function (k) { t[k] = 1; });
    });
    return Object.keys(t).sort();
  }
  /** Lit ce qu'il faut, relie ce qui est sûr. Rend { lies: les paris reliés, perdus: combien sont devenus « introuvables » }. */
  async function passer() {
    var S = BK.Store, o = { lies: [], perdus: 0 }, place = PASSAGE, l = [], n, t, g;
    if (!R.ouvert() || !S.canWrite() || !reste(S.state.bets)) return o;
    try {
      await R.lire(journees(S.state.bets));
      for (n = 0; n < TOURS; n++) {
        t = aLire(S.state.bets);
        g = R.gen();
        if (t.jours.length) await R.lire(t.jours);
        else if (t.fiches.length && place > 0) { t = t.fiches.slice(0, LOT); place -= t.length; await R.lireFiches(t); }
        else await R.lireFiches(t.encore);
        if (R.gen() === g) break;                                      // plus rien de neuf à lire
      }
    } catch (e) { console.warn('[bk] match du joueur', e); }           // le serveur ne répond plus : ce qui est déjà sûr se fait quand même
    garder(Date.now());
    if (!S.canWrite()) return o;
    S.state.bets.forEach(function (b) {
      var now = Date.now(), y = b, p = null, lie = false, perdu = false;
      if (!L.enAttente(b)) return;
      (b.selections || []).forEach(function (s, i) {
        var c = cherche(s, b, now), a = c === 'joueur' ? avis(s, b, now) : c && !L.relier([b], now).length && avisEquipe(s, b, now) || {};
        if (a.e) { p = Object.assign(p || {}, relie(y, i, { e: a.e, sens: a.sens, nom: a.sens ? '' : complete(s.mk.player, a.nom) }, now)); lie = true; }
        else if (a.fini) { p = Object.assign(p || {}, { selections: y.selections.map(function (x, k) { return k === i ? Object.assign({}, x, { review: { reason: 'introuvable' } }) : x; }) }); perdu = true; }
        if (p) y = Object.assign({}, b, p);
      });
      if (!p) return;
      l.push({ id: b.id, patch: p });
      if (lie) o.lies.push(b.id);
      if (perdu) o.perdus++;
    });
    if (l.length) S.applyPatches(l);
    return o;
  }

  /* ── Ce qu'on en dit, sous le pari ────────────────────────────────────── */
  /** Où en est ce pari ? { i: la ligne, nom, choix, juste, sans, faute, attend, absent } ou null (rien à chercher). Une question passe devant une attente. */
  function etat(b, now) {
    var vu = null;
    if (!L.enAttente(b)) return null;
    now = now || Date.now();
    ajour();
    (b.selections || []).some(function (s, i) {
      var k, a, c = cherche(s, b, now);
      if (c === 'joueur') {
        k = [b.id, i, s.mk.player, s.event, L.compet(s, b), b.eventDate, b.createdAt, U.today(now)].join('|');
        a = vus.avis[k] || (vus.avis[k] = avis(s, b, now));
        a = Object.assign({ i: i, nom: s.mk.player, joueur: true }, a);
      } else if (c && !L.relier([b], now).length) {
        a = avisEquipe(s, b, now);
        a = a && a.choix ? { i: i, nom: s.event, choix: a.choix } : null;
      }
      if (a && (a.choix || !vu)) vu = a;
      return !!(a && a.choix);
    });
    return vu;
  }
  /** Un match proposé, touché (nom : le joueur écrit dessus). Vrai si le pari est maintenant relié. */
  function choisir(id, i, match, nom) {
    var S = BK.Store, now = Date.now(), b = S.state.bets.find(function (x) { return x.id === id; }), v = b && etat(b, now), c;
    if (!v || v.i !== i || !v.choix) return false;
    c = v.choix.filter(function (x) { return x.e.id === match && (x.nom || '') === (nom || ''); })[0];
    return !!c && S.applyPatches([{ id: id, patch: relie(b, i, { e: c.e, sens: c.sens, nom: v.faute ? c.nom : v.joueur ? complete(v.nom, c.nom) : '' }, now) }]) > 0;
  }

  BK.Joueurs = { avis: avis, passer: passer, reste: reste, etat: etat, choisir: choisir };
})(window.BK = window.BK || {});
