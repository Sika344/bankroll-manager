/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le match retrouvé plus tard (BK.Liens)

   Un pari relié à son match se règle tout seul (js/settle.js, js/prog.js). Le
   lien se fait à la saisie, quand le match est déjà connu. Un pari noté trop
   tôt, sans réseau, écrit à la main ou importé n'en avait pas : il restait en
   attente jusqu'à ce qu'on tape son score. Ici, à chaque passage du règlement
   automatique, ses lignes en attente sont comparées aux matchs connus :
   - tennis, tout compte connecté : les résultats (js/finaux.js), et avant le
     match le programme que ce compte peut lire. MatchUp Premium y gagne
     l'analyse du match ; les autres, l'affiche et le score, rien de plus ;
   - neuf autres sports, tout compte connecté : les résultats (js/resultats.js),
     jour par jour, matchs d'aujourd'hui et de demain compris. Comptes qui ont
     l'accès : le programme avec cotes aussi (js/prog.js).

   Personne n'est là pour vérifier : au moindre doute, rien n'est relié.
   - Les deux camps écrits doivent être ceux du match. Un double, une équipe de
     jeunes, un prénom seul ne suffisent pas.
   - Le jour est celui du pari ; pour une affiche complète, à un jour près
     (heure du tournoi). Un pari daté du jour où il a été noté peut aussi
     attendre un match des 4 jours suivants : la date a pu rester telle quelle.
   - Un ticket en papier, pris en photo : ses matchs tombent entre le jour de
     l'achat et celui du dernier match imprimé ; s'il ne l'est pas, dans les 4
     jours qui suivent l'achat.
   - Un seul nom (« Sinner gagne ») : son match de ce jour-là, pas encore fini
     quand le pari a été noté, et personne d'autre qui porte ce nom (« Lyon »
     n'est ni Lyon La Duchère, ni Lyon Féminines). Heure du
     match inconnue : on attend 5 jours, et c'est celui-là s'il n'a joué qu'une
     fois, ce jour-là ou le lendemain. Une équipe qui ne joue pas ce jour-là :
     js/joueurs.js regarde son match suivant.
   - Un seul match possible, sinon aucun.
   - Un pari sur un joueur, sans aucun nom d'équipe (« Embiid, plus de 24,5
     points ») : js/joueurs.js trouve son équipe, donc son match.

   Relié plus d'une heure après la saisie (tard), le match n'est plus tel qu'il
   était au moment du pari : value et cotes du marché restent « non relevées ».
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, M = BK.Markets, SP = BK.Sports, F = BK.Finaux;
  var JOURS = 14, AVANCE = 4, DUREE = 3 * 3600e3, TARD = 3600e3;

  /* ── Où et quand chercher ─────────────────────────────────────────────── */
  /** Une équipe connue de ce sport : le seul nom écrit d'un pari sur un joueur peut aussi être le sien. */
  function club(t, sport) { return BK.Noms.connus(t).some(function (x) { return x.genre === 'camp' && x.sport === sport; }); }
  /** Un pari sur un joueur, sans son match ni son équipe : c'est js/joueurs.js qui le trouve, dans les feuilles de match. Deux joueurs : il faut leur match. */
  function joueurSeul(s, sport) {
    return M.surJoueur(s.mk) && !M.duo(s.mk) && M.valid(s.mk) && !SP.sides(s.event) && !(s.event && club(s.event, sport)) && BK.Resultats.cherchable(sport, s.mk);
  }
  /** Les camps écrits : [a, b], un seul nom [a] si le pari se comprend sans l'autre, [] pour un joueur seul. null : rien à chercher. */
  function camps(s, sport) {
    if (BK.Precis.multi(s.mk)) return null;                                      // « 6 matchs de Ligue 2 » : pas une affiche (js/multi.js)
    return SP.sides(s.event) || (s.event && M.seul(s.mk, sport) && (!M.surJoueur(s.mk) || club(s.event, sport)) ? [s.event] : joueurSeul(s, sport) ? [] : null);
  }
  /** D'où viendrait le match de cette ligne : 'mu' (tennis, avec l'analyse MatchUp : Premium), 'fin' (tennis, l'affiche et le score :
   *  tout autre compte connecté), 'prog' (les autres sports), '' (rien à chercher). */
  function source(s, b) {
    if (s.mu || s.ev || s.review || (s.result && s.result !== 'pending')) return '';
    var sp = SP.ofSel(s, b), c = camps(s, sp);
    if (!c) return '';
    // « / », « & », « + » : un double, les résultats n'ont que les simples.
    if (sp === 'Tennis') return !F.ouvert() || /[\/&+]/.test(s.event) ? '' : BK.Caps && BK.Caps.mu ? 'mu' : 'fin';
    return BK.Resultats.suit(sp) || (c.length && BK.Prog.ok() && BK.Prog.auto(sp)) ? 'prog' : '';
  }
  function enAttente(b) { return !!b && b.status === 'pending' && !b.manualLock; }
  /** Quand le pari a été noté (pris), ce jour-là (note), et le jour qu'il porte (dit). Un ticket en papier dit le jour de son achat, et
   *  celui de son dernier match s'il est imprimé : tous ses matchs tombent entre les deux (du, au). Noté la nuit sans dire le jour : la soirée
   *  n'est pas finie, son match a pu commencer la veille (veille). */
  function quand(b, now) {
    var t = Date.parse(b.createdAt || ''), pris = isFinite(t) ? t : now, note = U.today(pris), j = { pris: pris, note: note, dit: b.eventDate || b.betDate || note };
    if (j.dit === note && U.paris(pris).heure < '06:00') j.veille = U.addDays(note, -1);
    if (b.source === 'papier' && b.betDate && (b.betDate < j.dit ? (b.selections || []).length > 1 : b.betDate === j.dit && j.dit < note)) {
      j.du = b.betDate;
      j.au = b.betDate < j.dit ? j.dit : U.addDays(b.betDate, AVANCE);
    }
    return j;
  }
  /** Premier et dernier jour où son match peut tomber. */
  function fenetre(j) {
    return j.du ? [j.du, U.addDays(j.au, 1)] : j.dit === j.note ? [j.veille || j.note, U.addDays(j.note, AVANCE)] : [U.addDays(j.dit, -1), U.addDays(j.dit, 1)];
  }
  /** Ce match est-il celui du jour dit ? Ou de la veille au soir, pour un pari noté dans la nuit. */
  function duJour(x, j) { return U.duJour(x, j.dit) || (!!j.veille && x.day === j.veille); }
  /** Les jours de résultats à lire pour cette ligne de tennis. Un seul nom : deux semaines de plus, pour voir si d'autres joueurs le portent. */
  function joursDe(s, f) { return F.jours(SP.sides(s.event) ? f[0] : U.addDays(f[0], -JOURS), f[1]); }
  /** Tous ces jours viennent-ils d'être lus ? Pas si le premier est trop vieux pour le serveur : son match a pu tomber ce jour-là. */
  function connus(s, f) { var l = joursDe(s, f); return f[0] >= U.addDays(U.today(), -F.AGE) && F.frais(l) && F.lus(l); }
  /** Ce qu'il reste à retrouver : mu, fin, prog (y a-t-il des lignes de cette source ?), jours (les résultats de tennis à lire) et
   *  journees (ceux des autres sports : « football:2026-12-23 »). */
  function reste(bets, now) {
    now = now || Date.now();
    var auj = U.today(now), o = { mu: false, fin: false, prog: false, jours: [], journees: [] }, vus = {}, vues = {};
    (bets || []).forEach(function (b) {
      if (!enAttente(b)) return;
      var f = fenetre(quand(b, now));
      if (f[0] > U.addDays(auj, AVANCE)) return;
      (b.selections || []).forEach(function (s) {
        var q = source(s, b), sp = SP.ofSel(s, b), suivi = q === 'prog' && BK.Resultats.suit(sp);
        if (!q || f[1] < U.addDays(auj, suivi ? -BK.Resultats.AGE : q === 'prog' ? -JOURS : -F.AGE)) return;
        o[q] = true;
        if (q !== 'prog') joursDe(s, f).forEach(function (j) { vus[j] = 1; });
        else if (suivi) BK.Resultats.cles(sp, f[0], f[1]).forEach(function (k) { vues[k] = 1; });
      });
    });
    o.jours = Object.keys(vus).sort();
    o.journees = Object.keys(vues).sort();
    return o;
  }

  /* ── Tennis : les joueurs écrits et ceux du match ─────────────────────── */
  var joueur = F.joueur, memeJoueur = F.memeJoueur;
  /** Plusieurs joueurs portent-ils ce nom ? D'après les matchs lus et les joueurs connus. */
  function plusieurs(t, L) {
    var l = [];
    function voir(nom) { if (joueur(t, nom) && !l.some(function (x) { return memeJoueur(x, nom); })) l.push(nom); }
    L.forEach(function (c) { voir(c.pa); voir(c.pb); });
    BK.Noms.publics().forEach(function (p) { if (p.sport === 'Tennis') voir(p.nom); });
    return l.length > 1;
  }
  /** Les matchs de tennis connus. Premium : ceux de MatchUp, joués puis au programme. Les autres comptes : ceux du programme tous sports
   *  (l'heure, la clôture), puis les matchs joués. */
  function cartes(q) {
    var vus = Object.create(null);
    if (q === 'mu') {
      return BK.Passes.toutes().concat(BK.MU.state.cards).filter(function (c) {
        if (c.full === false || !c.day || vus[c.key]) return false;
        return (vus[c.key] = true);
      });
    }
    return (BK.Prog.ok() ? BK.Prog.state.events : []).filter(function (e) { return e.sport === 'Tennis'; }).map(function (e) {
      return { pa: e.a, pb: e.b, day: e.day, time: e.time, start: e.start, ev: e };
    }).concat(F.cartes());
  }
  /** Le même match, vu au programme et dans les résultats, où les noms s'écrivent parfois autrement. */
  function memeCarte(a, b) {
    return Math.abs(U.dayDiff(a.day, b.day)) <= 1 && ((F.pareil(a.pa, b.pa) && F.pareil(a.pb, b.pb)) || (F.pareil(a.pa, b.pb) && F.pareil(a.pb, b.pa)));
  }
  /** lu : les résultats de ces jours-là viennent d'être lus. Sans eux, un match d'un autre jour que celui du pari attend : le bon a pu quitter le programme. */
  function tennis(n, j, L, now, lu) {
    var f = fenetre(j), l = [];
    L.forEach(function (c) {
      if (c.day < f[0] || c.day > f[1]) return;
      var d = joueur(n[0], c.pa) && (!n[1] || joueur(n[1], c.pb)), i = joueur(n[0], c.pb) && (!n[1] || joueur(n[1], c.pa));
      if (d !== i && !l.some(function (x) { return memeCarte(x.c, c); })) l.push({ c: c, sens: d ? 1 : -1, jour: c.day });
    });
    if (!n[1]) {
      var ce = l.filter(function (x) { return duJour(x.c, j) && (j.dit !== j.note || x.c.start >= j.pris - DUREE); });
      // Un match de la veille dont on ne sait pas l'heure : sans doute déjà fini.
      if (j.veille) l = l.filter(function (x) { return x.jour !== j.veille; });
      if (!ce.length && j.dit === j.note && lu && f[1] < U.today(now) && l.length === 1 && l[0].jour <= U.addDays(j.note, 1)) ce = l;
      return ce.length === 1 && !plusieurs(n[0], L) ? ce[0] : null;
    }
    // « Cerundolo - Etcheverry » : deux frères, deux matchs. Lequel ? On ne choisit pas.
    if (l.some(function (x) { return F.paire(x.c.pa, x.c.pb) !== F.paire(l[0].c.pa, l[0].c.pb); })) return null;
    if (l.length > 1) l = l.filter(function (x) { return x.jour === j.dit; }).concat(j.veille ? l.filter(function (x) { return x.jour === j.veille; }) : []);
    return l.length === 1 && (lu || l[0].jour === j.dit || l[0].jour === j.veille || (now - j.pris < TARD && j.dit >= j.note)) ? l[0] : null;
  }

  /* ── Les autres sports ────────────────────────────────────────────────── */
  function equipe(n, j, sport, comp) {
    if (!n[1] && BK.Prog.plusieurs(n[0], sport)) return null;
    if (j.du) {
      // Un ticket acheté chez le buraliste : ni un match de la nuit d'avant, ni un autre que le seul de ces jours-là.
      var seuls = BK.Prog.candidats(n[0], n[1], sport, j.du, U.addDays(j.au, 1)).filter(function (x) {
        return (x.e.day > j.du || !x.e.time || x.e.time >= '06:00') && (x.e.day <= j.au || U.duJour(x.e, j.au)) && (!comp || comp === U.normName(x.e.comp));
      });
      return seuls.length === 1 ? { c: { ev: seuls[0].e }, sens: seuls[0].swapped ? -1 : 1, jour: seuls[0].e.day } : null;
    }
    var l = BK.Prog.candidats(n[0], n[1], sport, j.veille || j.dit, U.addDays(j.dit, AVANCE)), ce = l.filter(function (x) { return duJour(x.e, j); });
    // Date laissée à celle de la saisie : les jours suivants aussi, si la compétition écrite est la même (championnat, puis coupe).
    if (!ce.length && n[1] && j.dit === j.note) {
      ce = l.filter(function (x) { return x.e.day > j.dit && x.e.day <= U.addDays(j.dit, AVANCE) && (!comp || comp === U.normName(x.e.comp)); });
    }
    if (j.dit >= j.note) {
      // Déjà fini quand le pari a été noté (en NBA, la nuit d'avant) : après les autres ; pour un seul nom, jamais.
      var apres = ce.filter(function (x) { return x.e.start >= j.pris - DUREE; });
      if (apres.length || !n[1]) ce = apres;
    }
    return ce.length === 1 ? { c: { ev: ce[0].e }, sens: ce[0].swapped ? -1 : 1, jour: ce[0].e.day } : null;
  }

  /* ── La ligne reliée ──────────────────────────────────────────────────── */
  /** Un match joué, pour un compte sans MatchUp Premium : l'affiche dans l'ordre où elle a été écrite, le tournoi, la surface, le tour. */
  function photo(x, pris) {
    var c = x.c, a = x.sens < 0;
    return { id: 'mt:' + c.key, sport: 'Tennis', comp: c.tournament, key: c.src, start: null, day: c.day, time: '', a: a ? c.pb : c.pa, b: a ? c.pa : c.pb,
      odds: null, at: new Date(pris).toISOString(), closing: null, circuit: c.circuit, tier: c.tier, surface: c.surface, round: c.round, qualif: c.qualif };
  }
  /** Même ligne, son match en plus. Le pari, sa cote et son texte libre ne changent pas. */
  function poser(s, x, j, now, q) {
    var tard = now - j.pris >= TARD, o = Object.assign({}, s, { comp: '', mk: s.mk || { type: 'other' } });
    if (q === 'fin' && !x.c.ev) { o.ev = photo(x, j.pris); return o; }
    if (x.sens < 0 && s.mk) o.mk = M.flip(s.mk);
    if (x.sens < 0 && s.styles) o.styles = s.styles.slice().reverse();
    if (x.c.ev) {
      // Pris au moment du pari, pas au moment du lien : la clôture relevée ensuite compte (CLV).
      o.ev = BK.Prog.snapshot(x.c.ev, j.pris);
      if (tard) o.ev.odds = null;
    } else {
      o.mu = BK.MU.snapshot(x.c);
      if (tard) { o.mu.tard = true; ['odds', 'mkt', 'signal', 'valueSide', 'valueEdge'].forEach(function (k) { o.mu[k] = null; }); }
    }
    return o;
  }
  /** Les paris en attente dont le match est maintenant connu : [{id, patch}]. Rien n'est écrit ici. */
  function relier(bets, now) {
    now = now || Date.now();
    var out = [], L = null;
    (bets || []).forEach(function (b) {
      if (!enAttente(b)) return;
      var j = quand(b, now), seul = (b.selections || []).length === 1, jour = null, sels = (b.selections || []).map(function (s) {
        var q = source(s, b), sp = SP.ofSel(s, b), c = q && camps(s, sp), x = null;
        if (q === 'prog') x = c.length ? equipe(c, j, sp, U.normName(compet(s, b))) : null;
        else if (q) x = tennis(c, j, L || (L = cartes(q)), now, connus(s, fenetre(j)));
        if (!x) return s;
        jour = x.jour;
        return poser(s, x, j, now, q);
      });
      if (!jour) return;
      var patch = { selections: sels };
      if (seul) { patch.eventDate = jour; patch.competition = ''; }
      out.push({ id: b.id, patch: patch });
    });
    return out;
  }
  /** La compétition écrite : celle de la ligne, sinon celle du pari s'il n'en a qu'une. */
  function compet(s, b) { return s.comp || ((b.selections || []).length === 1 && b.competition) || ''; }
  /** Cette ligne écrite à la main se règlera-t-elle toute seule, une fois son match trouvé ? */
  function promet(s, b) {
    if (BK.Precis.multi(s.mk)) return BK.Multi.promet(s, b);
    var q = source(s, b), sp = SP.ofSel(s, b);
    if (!q || !M.valid(s.mk)) return false;
    if (q === 'prog' && BK.Resultats.suit(sp)) return BK.Resultats.promet(sp, s.mk, compet(s, b));
    if (BK.Precis.service(s.mk)) return q !== 'prog' && BK.Finaux.detaille();
    return !M.surJoueur(s.mk) && !M.horsScore(s.mk) && (q !== 'prog' || BK.Prog.state.events.length > 0);
  }
  /** Ce pari attend-il un match que le site pourra trouver tout seul ? */
  function possible(b) {
    return enAttente(b) && b.selections.every(function (s) { return s.mu || s.ev || (s.result && s.result !== 'pending') || promet(s, b); });
  }
  /** Tennis du jour, ou presque : son résultat n'est pas encore tombé, il n'y a rien à faire. */
  function bientot(b) {
    return possible(b) && U.dayDiff(b.eventDate || b.betDate, U.today()) <= 2 && b.selections.every(function (s) { return source(s, b) !== 'prog'; });
  }
  /** Un seul nom écrit (« Alves gagne »), et son match n'est pas retrouvé : avec l'adversaire, il le serait. */
  function sansAdversaire(b) {
    return possible(b) && b.selections.some(function (s) { return source(s, b) && !SP.sides(s.event) && !joueurSeul(s, SP.ofSel(s, b)); });
  }

  /** Sans compte, rien n'est lu : ce pari se règlerait-il tout seul avec un compte gratuit ? */
  function avecCompte(b) {
    return enAttente(b) && !F.ouvert() && b.selections.every(function (s) {
      var sp = SP.ofSel(s, b);
      if (BK.Precis.multi(s.mk)) return (s.result && s.result !== 'pending') || BK.Multi.avecCompte(s, b);
      return (s.result && s.result !== 'pending') || (!!camps(s, sp) && (sp === 'Tennis' ? !/[\/&+]/.test(s.event) && M.valid(s.mk) : BK.Resultats.avecCompte(sp, s.mk, compet(s, b))));
    });
  }

  /* ── Un passage ───────────────────────────────────────────────────────── */
  /** Lit ce qu'il faut, relie ce qui peut l'être. Rend les identifiants des paris reliés. */
  async function passer() {
    var S = BK.Store, r = reste(S.state.bets), faits = [];
    function lier() {
      var p = S.canWrite() ? relier(S.state.bets) : [];
      if (p.length) S.applyPatches(p);
      p.forEach(function (x) { faits.push(x.id); });
    }
    /** Une source muette n'empêche pas les autres de relier les leurs. */
    function essayer(p) { return Promise.resolve(p).catch(function (e) { console.warn('[bk]', e.message); }); }
    if (!r.mu && !r.fin && !r.prog) return faits;
    await Promise.all([r.prog || r.fin ? BK.Prog.load() : null, r.mu ? BK.MU.load() : null]);
    lier();
    r = reste(S.state.bets);
    if (!r.jours.length && !r.journees.length) return faits;
    await Promise.all([r.jours.length ? essayer(F.lire(r.jours)) : null, r.jours.length && r.mu ? essayer(BK.MU.vitesses()) : null, r.journees.length ? essayer(BK.Resultats.lire(r.journees)) : null]);
    lier();
    return faits;
  }

  BK.Liens = {
    passer: passer, relier: relier, reste: reste, source: source, promet: promet, possible: possible, bientot: bientot, sansAdversaire: sansAdversaire, avecCompte: avecCompte,
    /* Pour js/joueurs.js, qui suit les mêmes règles. */
    AVANCE: AVANCE, DUREE: DUREE, enAttente: enAttente, quand: quand, compet: compet, joueurSeul: joueurSeul, poser: poser
  };
})(window.BK = window.BK || {});
