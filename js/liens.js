/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le match retrouvé plus tard (BK.Liens)

   Un pari relié à son match se règle tout seul (js/settle.js, js/prog.js). Le
   lien se fait à la saisie, quand le match est déjà connu. Un pari noté trop
   tôt, sans réseau, écrit à la main ou importé n'en avait pas : il restait en
   attente jusqu'à ce qu'on tape son score. Ici, à chaque passage du règlement
   automatique, ses lignes en attente sont comparées aux matchs connus :
   - tennis, MatchUp Premium : le programme, puis les résultats des 14 derniers
     jours (js/passes.js) ;
   - sports d'équipe, tout compte qui a l'accès : le programme tous sports.

   Personne n'est là pour vérifier : au moindre doute, rien n'est relié.
   - Les deux camps écrits doivent être ceux du match. Un double, une équipe de
     jeunes, un prénom seul ne suffisent pas.
   - Le jour est celui du pari ; pour une affiche complète, à un jour près
     (heure du tournoi). Un pari daté du jour où il a été noté peut aussi
     attendre un match des 4 jours suivants : la date a pu rester telle quelle.
   - Un seul nom (« Sinner gagne ») : son match de ce jour-là, pas encore fini
     quand le pari a été noté, et personne d'autre qui porte ce nom.
   - Un seul match possible, sinon aucun.

   Relié plus d'une heure après la saisie (tard), le match n'est plus tel qu'il
   était au moment du pari : value et cotes du marché restent « non relevées ».
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, M = BK.Markets, SP = BK.Sports;
  var JOURS = 14, AVANCE = 4, DUREE = 3 * 3600e3, TARD = 3600e3, REPOS = 3600e3, CLE = 'bk_liens_v1';

  /* ── Où et quand chercher ─────────────────────────────────────────────── */
  /** Les camps écrits : [a, b], ou un seul nom [a] si le pari se comprend sans l'autre. null : rien à chercher. */
  function camps(s, sport) {
    return SP.sides(s.event) || (s.event && M.seul(s.mk, sport) && !M.surJoueur(s.mk) ? [s.event] : null);
  }
  /** D'où viendrait le match de cette ligne : 'mu' (tennis, MatchUp), 'prog' (programme tous sports), '' (rien à chercher). */
  function source(s, b) {
    var sp = SP.ofSel(s, b);
    if (s.mu || s.ev || s.review || (s.result && s.result !== 'pending') || !camps(s, sp)) return '';
    // « / », « & », « + » : un double, MatchUp n'a que les simples.
    if (sp === 'Tennis') return BK.Caps && BK.Caps.mu && !/[\/&+]/.test(s.event) ? 'mu' : '';
    return BK.Prog.ok() && BK.Prog.auto(sp) ? 'prog' : '';
  }
  function enAttente(b) { return !!b && b.status === 'pending' && !b.manualLock; }
  /** Quand le pari a été noté (pris), ce jour-là (note), et le jour qu'il porte (dit). */
  function quand(b, now) {
    var t = Date.parse(b.createdAt || ''), pris = isFinite(t) ? t : now, note = U.today(pris);
    return { pris: pris, note: note, dit: b.eventDate || b.betDate || note };
  }
  /** Premier et dernier jour où son match peut tomber. */
  function fenetre(j) {
    return j.dit === j.note ? [j.note, U.addDays(j.note, AVANCE)] : [U.addDays(j.dit, -1), U.addDays(j.dit, 1)];
  }
  /** Ce qu'il reste à retrouver : {mu, prog} (quoi lire), joues (les lignes de tennis dont le match a pu se jouer,
   *  avec l'empreinte de ce qui y est écrit : corrigée, une ligne est cherchée de nouveau sans attendre). */
  function reste(bets, now) {
    now = now || Date.now();
    var auj = U.today(now), o = { mu: false, prog: false, joues: '' };
    (bets || []).forEach(function (b) {
      if (!enAttente(b)) return;
      var j = quand(b, now), f = fenetre(j);
      if (f[1] < U.addDays(auj, -JOURS) || f[0] > U.addDays(auj, AVANCE)) return;
      (b.selections || []).forEach(function (s, k) {
        var q = source(s, b);
        if (!q) return;
        o[q] = true;
        if (q === 'mu' && f[0] <= auj) o.joues += b.id + ':' + k + ':' + U.hash(s.event + '|' + j.dit) + ' ';
      });
    });
    return o;
  }
  /** Ce jour-là ; « ce soir » en Amérique, c'est déjà demain ici. */
  function leJour(x, jour) { return x.day === jour || (x.day === U.addDays(jour, 1) && !!x.time && x.time < '08:00'); }

  /* ── Tennis : les joueurs écrits et ceux du match ─────────────────────── */
  var PARTICULE = /^(?:van|von|de|der|den|del|di|da|la|le|el)$/, lus = Object.create(null), nLus = 0;
  function mots(t) {
    if (lus[t]) return lus[t];
    if (++nLus > 6000) { lus = Object.create(null); nLus = 0; }
    return (lus[t] = U.normName(String(t).replace(/[([].*?[)\]]/g, ' ')).split(' ').filter(Boolean));
  }
  function famille(n) { return n.length > 1 ? n.slice(1) : n; }
  /** Ce qui est écrit désigne-t-il ce joueur ? Chaque mot est dans son nom, dont un de son nom de famille ; une lettre seule est une initiale. */
  function joueur(t, nom) {
    var m = mots(t), n = mots(nom), fam = famille(n);
    if (!m.length || !n.length) return false;
    if (m.join('') === fam.join('')) return true;                             // « OConnell »
    return m.every(function (w) { return w.length === 1 ? n.some(function (x) { return x[0] === w; }) : n.indexOf(w) !== -1; }) &&
      m.some(function (w) { return w.length > 1 && !PARTICULE.test(w) && fam.indexOf(w) !== -1; });
  }
  /** « Dan Evans » et « Daniel Evans » : le même joueur ; Francisco et Juan Manuel Cerundolo : non. */
  function memeJoueur(a, b) {
    var x = mots(a), y = mots(b);
    return x.join(' ') === y.join(' ') || (famille(x).join(' ') === famille(y).join(' ') && (x[0].indexOf(y[0]) === 0 || y[0].indexOf(x[0]) === 0));
  }
  /** Plusieurs joueurs portent-ils ce nom ? D'après les matchs lus et les joueurs connus. */
  function plusieurs(t, L) {
    var l = [];
    function voir(nom) { if (joueur(t, nom) && !l.some(function (x) { return memeJoueur(x, nom); })) l.push(nom); }
    L.forEach(function (c) { voir(c.pa); voir(c.pb); });
    BK.Noms.publics().forEach(function (p) { if (p.sport === 'Tennis') voir(p.nom); });
    return l.length > 1;
  }
  /** Les matchs de tennis connus, chacun une fois : joués (s'ils ont été lus), puis au programme. */
  function cartes() {
    var vus = Object.create(null);
    return BK.Passes.liste().concat(BK.MU.state.cards).filter(function (c) {
      if (c.full === false || !c.day || vus[c.key]) return false;
      return (vus[c.key] = true);
    });
  }
  function paire(c) { return [U.normName(c.pa), U.normName(c.pb)].sort().join('|'); }
  /** lu : les résultats viennent d'être lus. Sans eux, un match d'un autre jour que celui du pari attend : le bon a pu quitter le programme. */
  function tennis(n, j, L, now, lu) {
    var f = fenetre(j), l = [];
    L.forEach(function (c) {
      if (c.day < f[0] || c.day > f[1]) return;
      var d = joueur(n[0], c.pa) && (!n[1] || joueur(n[1], c.pb)), i = joueur(n[0], c.pb) && (!n[1] || joueur(n[1], c.pa));
      if (d !== i) l.push({ mu: c, sens: d ? 1 : -1, jour: c.day });
    });
    if (!n[1]) {
      l = l.filter(function (x) { return leJour(x.mu, j.dit) && (j.dit !== j.note || x.mu.start >= j.pris - DUREE); });
      return l.length === 1 && !plusieurs(n[0], L) ? l[0] : null;
    }
    // « Cerundolo - Etcheverry » : deux frères, deux matchs. Lequel ? On ne choisit pas.
    if (l.some(function (x) { return paire(x.mu) !== paire(l[0].mu); })) return null;
    if (l.length > 1) l = l.filter(function (x) { return x.jour === j.dit; });
    return l.length === 1 && (lu || l[0].jour === j.dit || (now - j.pris < TARD && j.dit >= j.note)) ? l[0] : null;
  }

  /* ── Sports d'équipe : le programme tous sports ───────────────────────── */
  function equipe(n, j, sport, comp) {
    if (!n[1] && BK.Prog.plusieurs(n[0], sport)) return null;
    var l = BK.Prog.candidats(n[0], n[1], sport), ce = l.filter(function (x) { return leJour(x.e, j.dit); });
    // Date laissée à celle de la saisie : les jours suivants aussi, si la compétition écrite est la même (championnat, puis coupe).
    if (!ce.length && n[1] && j.dit === j.note) {
      ce = l.filter(function (x) { return x.e.day > j.dit && x.e.day <= U.addDays(j.dit, AVANCE) && (!comp || comp === U.normName(x.e.comp)); });
    }
    if (j.dit >= j.note) {
      // Déjà fini quand le pari a été noté (en NBA, la nuit d'avant) : après les autres ; pour un seul nom, jamais.
      var apres = ce.filter(function (x) { return x.e.start >= j.pris - DUREE; });
      if (apres.length || !n[1]) ce = apres;
    }
    return ce.length === 1 ? { ev: ce[0].e, sens: ce[0].swapped ? -1 : 1, jour: ce[0].e.day } : null;
  }

  /* ── La ligne reliée ──────────────────────────────────────────────────── */
  /** Même ligne, son match en plus. Le pari, sa cote et son texte libre ne changent pas. */
  function poser(s, x, j, now) {
    var tard = now - j.pris >= TARD, o = Object.assign({}, s, { comp: '', mk: s.mk ? (x.sens < 0 ? M.flip(s.mk) : s.mk) : { type: 'other' } });
    if (x.mu) {
      o.mu = BK.MU.snapshot(x.mu);
      if (tard) { o.mu.tard = true; ['odds', 'mkt', 'signal', 'valueSide', 'valueEdge'].forEach(function (k) { o.mu[k] = null; }); }
    } else {
      // Pris au moment du pari, pas au moment du lien : la clôture relevée ensuite compte (CLV).
      o.ev = BK.Prog.snapshot(x.ev, j.pris);
      if (tard) o.ev.odds = null;
    }
    return o;
  }
  /** Les paris en attente dont le match est maintenant connu : [{id, patch}]. Rien n'est écrit ici. */
  function relier(bets, now, lu) {
    now = now || Date.now();
    var out = [], L = null;
    (bets || []).forEach(function (b) {
      if (!enAttente(b)) return;
      var j = quand(b, now), seul = (b.selections || []).length === 1, jour = null, sels = (b.selections || []).map(function (s) {
        var q = source(s, b), sp = SP.ofSel(s, b), x = null;
        if (q === 'mu') x = tennis(camps(s, sp), j, L || (L = cartes()), now, lu);
        else if (q === 'prog') x = equipe(camps(s, sp), j, sp, U.normName(s.comp || (seul && b.competition) || ''));
        if (!x) return s;
        jour = x.jour;
        return poser(s, x, j, now);
      });
      if (!jour) return;
      var patch = { selections: sels };
      if (seul) { patch.eventDate = jour; patch.competition = ''; }
      out.push({ id: b.id, patch: patch });
    });
    return out;
  }
  /** Cette ligne écrite à la main se règlera-t-elle toute seule, une fois son match trouvé ? */
  function promet(s, b) {
    var q = source(s, b);
    return M.valid(s.mk) && !M.surJoueur(s.mk) && (q === 'mu' || (q === 'prog' && BK.Prog.state.events.length > 0));
  }
  /** Ce pari attend-il un match que le site pourra trouver tout seul ? */
  function possible(b) {
    return enAttente(b) && b.selections.every(function (s) { return s.mu || s.ev || (s.result && s.result !== 'pending') || promet(s, b); });
  }
  /** Un seul nom écrit (« Alves gagne »), et son match n'est pas retrouvé : avec l'adversaire, il le serait. */
  function sansAdversaire(b) {
    return possible(b) && b.selections.some(function (s) { return source(s, b) && !SP.sides(s.event); });
  }

  /* ── Un passage ───────────────────────────────────────────────────────── */
  /** Les résultats pèsent lourd (2 Mo) : pas relus plus d'une fois par heure pour des lignes déjà cherchées sans succès. */
  function dejaCherche(joues, now) {
    try { var x = JSON.parse(localStorage.getItem(CLE) || 'null'); return !!x && x.l === joues && now >= x.at && now - x.at < REPOS; } catch (_) { return false; }
  }
  function noterCherche(joues, now) {
    try { if (joues) localStorage.setItem(CLE, JSON.stringify({ l: joues, at: now })); else localStorage.removeItem(CLE); } catch (_) { /* stockage plein ou fermé */ }
  }
  /** Lit ce qu'il faut, relie ce qui peut l'être. Rend les identifiants des paris reliés. */
  async function passer() {
    var S = BK.Store, r = reste(S.state.bets), faits = [];
    function lier(lu) {
      var p = S.canWrite() ? relier(S.state.bets, Date.now(), lu) : [];
      if (p.length) S.applyPatches(p);
      p.forEach(function (x) { faits.push(x.id); });
    }
    if (!r.mu && !r.prog) return faits;
    await Promise.all([r.prog ? BK.Prog.load() : null, r.mu ? BK.MU.load() : null]);
    lier(false);
    var j = reste(S.state.bets).joues;
    if (!j || dejaCherche(j, Date.now())) return faits;
    await BK.Passes.load();
    var lu = BK.Passes.lu('atp') && BK.Passes.lu('wta') && !BK.Passes.muets().length;
    lier(lu);
    if (lu) noterCherche(reste(S.state.bets).joues, Date.now());
    return faits;
  }

  BK.Liens = { passer: passer, relier: relier, reste: reste, source: source, promet: promet, possible: possible, sansAdversaire: sansAdversaire };
})(window.BK = window.BK || {});
