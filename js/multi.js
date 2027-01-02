/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — un pari sur plusieurs matchs à la fois (BK.Multi)

   « Multibuts Ligue 2 » (Parions Sport) : « +/- But(s) 6 matchs de Ligue 2
   (2/01) (Journée) : Plus 17,5 ». Pas d'affiche, donc aucun match à relier
   (js/liens.js) : le pari dit une compétition, un jour et un nombre de matchs.
   Ici, leurs scores (js/resultats.js) sont additionnés, pour tout compte
   connecté, et le pari se règle quand le dernier match est fini.

   Personne n'est là pour vérifier : au moindre doute, rien n'est réglé.
   - La compétition est celle du texte (« 6 matchs de Ligue 2 »), sinon celle du
     pari. Inconnue, ou les deux ne disent pas la même chose : à la main.
   - Le jour est celui écrit dans le texte (« (2/01) », « (du 2/01 au 4/01) »),
     sinon celui du pari. Une ligne de combiné doit l'écrire : le combiné a
     d'autres matchs, d'autres jours. Date laissée à celle de la saisie, et
     cette compétition ne joue pas ce jour-là : le jour suivant où elle joue.
     Noté une fois ces matchs finis, et il y en a autant le lendemain : lesquels
     sont joués ? À la main.
   - Il faut exactement le nombre de matchs annoncé, tous finis, avec le score
     du temps réglementaire.
   - Un match reporté, annulé, arrêté, ou un de trop : chaque bookmaker a sa
     règle. Le pari passe « à vérifier », et on dit pourquoi.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, P = BK.Precis, M = BK.Markets, SPORT = 'Football';
  var FIN = 50 * 60e3, GARDE = 3;          // FIN : aucun match n'est fini avant ; GARDE : jours pendant lesquels un score qui manquait peut encore arriver
  function R() { return BK.Resultats; }
  function L() { return BK.Liens; }

  function est(s) { return !!s && P.multi(s.mk); }
  function attendue(s) { return !!s && (!s.result || s.result === 'pending'); }

  /* ── Quels matchs ─────────────────────────────────────────────────────── */
  function connue(c) {
    var n = U.normName(c || '');
    return !!n && (BK.Sports.info(SPORT).comps.some(function (x) { return U.normName(x) === n; }) || R().connu({ sport: SPORT, comp: c }));
  }
  /** La compétition dont on additionne les matchs, ou ''. */
  function comp(s, b) {
    var m = /(?:matchs|matches|rencontres)\s+(?:de\s+la\s+|de\s+l['’]\s?|de\s+|du\s+|des\s+|d['’]\s?|en\s+)([^(|:,]+)/i.exec(s.event || ''), a = m ? m[1].trim() : '', c = L().compet(s, b);
    if (!connue(a)) return connue(c) ? c : '';
    return connue(c) && U.normName(a) !== U.normName(c) ? '' : a;
  }
  /** Ce jour et ce mois, dans l'année qui les met au plus près de ce jour-là. '' : pas une date. */
  function pres(j, m, ref) {
    var l = [-1, 0, 1].map(function (k) { return (+ref.slice(0, 4) + k) + '-' + ('0' + m).slice(-2) + '-' + ('0' + j).slice(-2); }).filter(function (d) { return U.addDays(d, 0) === d; });
    return l.sort(function (x, y) { return Math.abs(U.dayDiff(x, ref)) - Math.abs(U.dayDiff(y, ref)); })[0] || '';
  }
  /** Les jours écrits dans ce texte : « (2/01) », « (du 2/01 au 4/01) », « (2-4/01) ». [premier, dernier], ou null. ref : le jour du pari. */
  function jours(texte, ref) {
    var m = /\(\s?(?:du\s+)?(?:(\d{1,2})(?:\s?\/\s?(\d{1,2}))?\s*(?:-|–|au|et)\s*)?(\d{1,2})\s?\/\s?(\d{1,2})(?:\s?\/\s?\d{2,4})?\s?\)/i.exec(texte || ''), z = m && pres(+m[3], +m[4], ref), a = z && m[1] ? pres(+m[1], +(m[2] || m[4]), z) : z;
    return a && a <= z && U.dayDiff(a, z) <= 7 ? [a, z] : null;
  }
  /** Les journées (UTC) qui contiennent ces jours de Paris : pas celle d'après, aucun de ces matchs n'y est. */
  function cles(de, a) { return R().cles(SPORT, de, a).filter(function (k) { return k.slice(-10) <= a; }); }
  /** Les matchs lus de cette compétition, du premier au dernier de ces jours (heure de Paris). */
  function matchs(c, de, a) {
    var n = U.normName(c);
    return R().tous().filter(function (e) { return e.sport === SPORT && e.day >= de && e.day <= a && U.normName(e.comp) === n; });
  }
  /**
   * Où en est cette ligne : { comp, n, de, a, cles (les journées à lire), lu (elles le sont toutes), l (les matchs déjà connus), cherche (le jour n'est pas encore trouvé), vide (il ne le sera plus) }.
   * null : rien ne la règlera toute seule.
   */
  function etat(s, b, t) {
    if (!est(s) || !M.valid(s.mk) || !R().suit(SPORT)) return null;
    var c = comp(s, b), auj = U.today(t), q = L().quand(b, t), j = jours(s.event, q.dit), o, d, i, k;
    // Le texte et la date du pari, à plus d'une semaine l'un de l'autre : l'un des deux est faux.
    if (!c || !R().couvre(SPORT, c) || (j ? Math.abs(U.dayDiff(j[1], q.dit)) > 7 : (b.selections || []).length > 1)) return null;
    o = { comp: c, n: s.mk.n, de: j ? j[0] : q.dit, a: j ? j[1] : q.dit, cles: [], lu: false, l: [], vide: false };
    if (o.de < U.addDays(auj, 1 - R().AGE)) return null;
    if (!j && q.dit === q.note) {
      // Le jour de la saisie, ou l'un des suivants : le premier où cette compétition joue.
      o.cles = cles(q.dit, U.addDays(q.dit, L().AVANCE));
      o.cherche = true;
      for (i = 0; i <= L().AVANCE; i++) {
        d = U.addDays(q.dit, i); k = cles(d, d);
        if (d > U.addDays(auj, 1) || !R().entieres(k)) return o;
        o.de = o.a = d; o.l = matchs(c, d, d);
        if (!o.l.length) continue;
        o.cles = k; o.lu = true; o.cherche = false;
        if (o.l[o.l.length - 1].start >= q.pris - L().DUREE) return o;
        k = cles(U.addDays(d, 1), U.addDays(d, 1));
        o.cles = o.cles.concat(k); o.lu = R().entieres(k);
        return o.lu && matchs(c, U.addDays(d, 1), U.addDays(d, 1)).length === o.n ? null : o;
      }
      o.vide = o.lu = true;
      return o;
    }
    o.cles = cles(o.de, o.a);
    o.lu = o.a <= U.addDays(auj, 1) && R().entieres(o.cles);
    o.l = matchs(c, o.de, o.a);
    return o;
  }

  /* ── Combien de buts ──────────────────────────────────────────────────── */
  function fini(e) { return e.st === 'f' && !!e.score; }
  /** Reporté, annulé, arrêté avant la fin. */
  function dehors(e) { return e.st === 'r' || e.st === 'n' || e.st === 'x'; }
  function buts(l) { return P.somme(l.map(function (e) { return e.score; })); }
  function dire(l, lien) { var n = buts(l); return n + ' but' + (n > 1 ? 's' : '') + (lien || ' en ') + l.length + ' match' + (l.length > 1 ? 's' : ''); }
  /** « Rodez – Red Star : match reporté », « 2 matchs reportés ». */
  function nommer(l) {
    var M0 = { r: 'reporté', n: 'annulé', x: 'arrêté avant la fin' }, memes = l.every(function (e) { return e.st === l[0].st; });
    return l.length === 1 ? l[0].a + ' – ' + l[0].b + ' : match ' + M0[l[0].st] : l.length + ' matchs ' + (memes ? M0[l[0].st].replace(/é(?= |$)/, 'és') : 'reportés ou annulés');
  }
  /** Le sort de la ligne : { res, dit, jour, matchs } réglée ; { revue } à trancher à la main ; null : pas encore. */
  function juger(s, b, now) {
    var t = now || Date.now(), o = etat(s, b, t), auj = U.today(t), ok, hors, reste;
    if (!o || !o.lu) return null;
    function revue(dit) { return { revue: { reason: 'multi', dit: (ok.length ? dire(ok, ' pour ') + (ok.length > 1 ? ' joués. ' : ' joué. ') : '') + dit } }; }
    ok = o.l.filter(fini);
    if (o.vide) return revue('Aucun match de ' + o.comp + ' trouvé ces jours-là.');
    hors = o.l.filter(dehors);
    reste = o.l.length - ok.length - hors.length;
    if (ok.length === o.n && !reste && !hors.length) {
      var res = BK.Settle.evaluateTeam(s.mk, { matchs: ok.map(function (e) { return e.score; }) }, SPORT);
      return res && { res: res, dit: dire(ok), jour: o.a, matchs: ok.map(function (e) { return e.a + ' ' + e.score[0] + '-' + e.score[1] + ' ' + e.b; }) };
    }
    // Il en manque : la journée n'est pas finie, ou un score peut encore tomber dans la nuit. Le lendemain passé, il ne viendra plus.
    if (auj <= U.addDays(o.a, reste ? 1 : 0)) return null;
    if (hors.length) return revue(nommer(hors) + '.');
    if (reste) return revue(reste > 1 ? reste + ' scores n\'ont pas été publiés.' : 'Un score n\'a pas été publié.');
    return revue('On a trouvé ' + o.l.length + ' match' + (o.l.length > 1 ? 's' : '') + ' de ' + o.comp + ', pas ' + o.n + '.');
  }

  /* ── Un passage ───────────────────────────────────────────────────────── */
  function chaque(bets, fn) {
    (bets || []).forEach(function (b) { if (L().enAttente(b)) (b.selections || []).forEach(function (s) { if (est(s) && attendue(s)) fn(s, b); }); });
  }
  /** Ce pari a-t-il une ligne à régler ici ? */
  function attend(b) { var oui = false; chaque([b], function () { oui = true; }); return oui; }
  /** Les journées à lire : dès la veille, pour savoir à quelle heure ils jouent ; puis chaque fois qu'un match a pu finir. */
  function besoins(bets, now) {
    var t = now || Date.now(), vus = {};
    chaque(bets, function (s, b) {
      var o = etat(s, b, t);
      if (!o || (s.review && U.today(t) > U.addDays(o.a, GARDE))) return;
      // Tout est là et aucun ne vient de finir : rien de neuf à attendre.
      if (R().entieres(o.cles) && !(o.lu && o.l.length !== o.n) && !o.l.some(function (e) { return dehors(e) || (!fini(e) && e.start + FIN <= t); })) return;
      o.cles.forEach(function (k) { vus[k] = 1; });
    });
    return Object.keys(vus).sort();
  }
  /** Règle ce qui peut l'être : [{id, patch, regle, revue}], comme BK.Prog.refresh. Rien n'est écrit ici. */
  function refresh(bets, now) {
    var t = now || Date.now(), out = [];
    (bets || []).forEach(function (b) {
      if (!L().enAttente(b)) return;
      var touche = false, revue = false, dernier = null, sels = (b.selections || []).map(function (s) {
        var v = est(s) && attendue(s) ? juger(s, b, t) : null, x;
        if (!v || (v.revue && JSON.stringify(s.review || null) === JSON.stringify(v.revue))) return s;
        touche = true;
        x = Object.assign({}, s);
        if (v.revue) { x.review = v.revue; revue = true; return x; }
        x.result = v.res;
        x.settle = { by: 'prog', at: new Date(t).toISOString(), score: v.dit, date: v.jour, matchs: v.matchs };
        delete x.review;
        if (!dernier || v.jour > dernier) dernier = v.jour;
        return x;
      });
      if (!touche) return;
      var patch = { selections: sels }, agg = BK.Settle.aggregate(b, sels);
      if (agg) Object.assign(patch, BK.Settle.clore(agg, dernier, t));
      out.push({ id: b.id, patch: patch, regle: !!agg, revue: revue });
    });
    return out;
  }

  /* ── Ce qu'on en dit ──────────────────────────────────────────────────── */
  /** Cette ligne se règlera-t-elle toute seule ? */
  function promet(s, b) { return est(s) && attendue(s) && !!etat(s, b || {}, Date.now()); }
  /** Sans compte, rien n'est lu : se règlerait-elle toute seule avec un compte gratuit ? */
  function avecCompte(s, b) {
    var c = est(s) && M.valid(s.mk) ? comp(s, b) : '';
    return !!c && R().avecCompte(SPORT, s.mk, c) && (((b.selections || []).length < 2) || !!jours(s.event, L().quand(b, Date.now()).dit));
  }
  /** Ce qu'attend ce pari, s'il ne lui manque que des journées de championnat. null : autre chose. */
  function attente(b, now) {
    var t = now || Date.now(), l = (b.selections || []).filter(attendue), s = l[0], o, ok, e;
    if (!l.length || !l.every(function (x) { return est(x) && !!etat(x, b, t); })) return null;
    o = etat(s, b, t); ok = o.l.filter(fini); e = o.l[0];
    if (e ? e.start > t : o.cherche || o.de >= U.today(t)) return (o.cherche ? '' : BK.Form.when(e || { day: o.de }) + ' — ') + 'réglé automatiquement quand les ' + o.n + ' matchs sont finis';
    return 'En attente des ' + o.n + ' scores' + (ok.length ? ' : ' + dire(ok, ' en ') + (ok.length > 1 ? ' finis' : ' fini') : '');
  }

  BK.Multi = { est: est, comp: comp, jours: jours, juger: juger, attend: attend, besoins: besoins, refresh: refresh, promet: promet, avecCompte: avecCompte, attente: attente };
})(window.BK = window.BK || {});
