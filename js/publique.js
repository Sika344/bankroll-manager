/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — la page publique d'une bankroll (BK.Publique)

   Ce que voit la personne à qui on envoie le lien. Le même dessin à deux
   endroits : la vraie page (publique.html, js/page-publique.js) et son aperçu
   dans l'outil (js/partage.js).

   - rendu(d, o) : le HTML. d vient de la base (sql/potes.sql, g_publique), qui
     décide seule de ce qui sort. Tout texte vient d'un parieur : U.esc.
   - resumer(state, montre) : la même réponse, refaite avec les paris de
     l'appareil. Elle sert à l'aperçu, et de preuve : tests/potes.js vérifie que
     la base et l'outil donnent les mêmes chiffres.

   Même garde-fou que partout : pas de pourcentage sous 5 paris, gris sous 20.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, C = BK.Cartes, esc = U.esc, ico = C.ico, un = C.un, NB = '\u00a0';
  var MIN_PCT = 5, FRAGILE = 20, MOIS_VUS = 6, COURS_VUS = 5, PAR_PAGE = 10;
  var MONTRE = { encours: true, book: false, euros: false };     // ce qu'une page montre tant qu'on n'a rien changé

  /* ── La réponse de la base, refaite avec les paris de l'appareil ──────── */
  function r2(v) { return +(+v || 0).toFixed(2); }
  function montreDe(m) { var o = {}; Object.keys(MONTRE).forEach(function (k) { o[k] = m && typeof m[k] === 'boolean' ? m[k] : MONTRE[k]; }); return o; }
  function debutDe(s) { return (s.mu && +s.mu.start) || (s.ev && +s.ev.start) || 0; }
  /** Noté avant le match ? D'après l'appareil : la vraie page, elle, se fie à l'heure du serveur. */
  function momentLocal(b) {
    var pose = Date.parse(b.createdAt || ''), d = b.selections.map(debutDe);
    if (!isFinite(pose) || !d.length) return null;
    if (d.every(Boolean)) return pose < Math.min.apply(null, d) ? 'avant' : 'apres';
    if (d.length > 1 || !/^\d{4}-\d{2}-\d{2}$/.test(b.eventDate || '')) return null;
    var j = U.today(pose);
    return j < b.eventDate ? 'avant' : j > b.eventDate ? 'apres' : null;
  }
  function carteDe(b, u, m, cur) {
    var ST = BK.Stats, fini = ST.isSettled(b), mise = Math.max(0, U.num(b.stake) || 0), combi = b.selections.length > 1;
    return {
      id: b.id, le: b.createdAt, regle: fini ? b.settledAt : null, st: fini ? b.status : 'pending',
      sel: b.selections.slice(0, 20).map(function (s) {
        var muet = s.mk && (s.mk.type === 'winner' || s.mk.player);      // « Sinner », « Dembélé buteur » : le pari dit déjà son marché
        return { event: s.event, market: muet ? '' : s.market, pick: s.pick, sport: s.mu ? 'Tennis' : s.sport, comp: s.comp, result: s.result, odds: s.odds, debut: debutDe(s) };
      }),
      sport: b.sport, comp: combi ? '' : b.competition, jour: b.eventDate, cote: U.num(b.settledOdds) || U.num(b.totalOdds), mise: u > 0 ? r2(mise / u) : null,
      gain: fini && u > 0 ? r2(ST.betProfit(b) / u) : null, eur: m.euros ? { mise: r2(mise), gain: fini ? r2(ST.betProfit(b)) : null, cur: cur } : null,
      book: m.book ? b.bookmaker : '', live: !!b.isLive, fb: !!b.isFreebet, quand: momentLocal(b), k: fini ? ST.sortKey(b) : null
    };
  }
  /** La mise habituelle (médiane des 30 dernières) : l'unité de qui n'en a pas réglé. */
  function habituelle(bets) {
    var l = bets.filter(function (b) { return BK.Stats.realStake(b) > 0; }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); })
      .slice(0, 30).map(BK.Stats.realStake).sort(function (a, b) { return a - b; }), n = l.length;
    return !n ? 0 : n % 2 ? l[(n - 1) / 2] : (l[n / 2 - 1] + l[n / 2]) / 2;
  }
  /** Une bankroll (BK.Store.vue(id)) telle que sa page la montrera. */
  function resumer(state, montre) {
    var ST = BK.Stats, m = montreDe(montre), s = state.settings || {}, g = ST.global(state), fixe = ST.unite(state), hab = !(fixe > 0), mediane = hab ? habituelle(state.bets) : 0;
    var uDe = function (b) { return hab ? mediane : ST.uniteDe(b, s, fixe); };
    var fini = state.bets.filter(ST.isSettled).sort(function (a, b) { return ST.sortKey(a).localeCompare(ST.sortKey(b)) || String(a.id).localeCompare(String(b.id)); });
    var cours = state.bets.filter(function (b) { return !ST.isSettled(b); }).sort(function (a, b) { return String(a.eventDate || '9').localeCompare(String(b.eventDate || '9')) || String(b.id).localeCompare(String(a.id)); });
    var vus = function (l) { return l.filter(function (b) { return !b.prive; }); }, carte = function (b) { return carteDe(b, uDe(b), m, s.currency); };
    var cumul = 0, pts = [];
    fini.forEach(function (b) { var u = uDe(b); if (u > 0) pts.push(cumul += ST.betProfit(b) / u); });
    var pas = Math.max(1, Math.ceil(pts.length / 120));
    var ranger = function (cle, l) {
      var o = {}, ordre = [];
      l.forEach(function (b) {
        var k = cle(b), u = uDe(b); if (!k) return;
        var x = o[k] || (ordre.push(k), o[k] = { k: k, n: 0, g: 0, d: 0, u: 0, mise: 0, gain: 0 });
        x.n++; x.u += u > 0 ? ST.betProfit(b) / u : 0; x.mise += ST.realStake(b); x.gain += ST.betProfit(b);
        if (b.status === 'won' || b.status === 'halfwon') x.g++;
        if (/^(won|lost|halfwon|halflost)$/.test(b.status)) x.d++;
      });
      return ordre.map(function (k) { return o[k]; });
    };
    return {
      depuis: state.bets.map(ST.jourDe).filter(function (j) { return /^\d{4}-\d{2}-\d{2}$/.test(j); }).sort()[0] || null,
      n: g.nSettled, g: g.nWon, d: g.nDecided, u: r2(cumul), m: r2(fini.reduce(function (a, b) { var u = uDe(b); return a + (u > 0 ? ST.realStake(b) / u : 0); }, 0)),
      y: g.yield == null ? null : r2(g.yield), cote: g.avgOdds, prog: g.growth == null ? null : r2(g.growth),
      avant: fini.filter(function (b) { return b.source !== 'import' && momentLocal(b) === 'avant'; }).length,
      importes: fini.filter(function (b) { return b.source === 'import'; }).length, caches: fini.length - vus(fini).length,
      cours: cours.length, habituelle: hab || undefined,
      eur: m.euros ? { gain: r2(g.profit), depart: r2(g.initial), unite: s.unitMode === 'pct' && !hab ? null : r2(hab ? mediane : fixe), cur: s.currency } : null,
      courbe: pts.filter(function (_, i) { return (i + 1) % pas === 0 || i === pts.length - 1; }).map(r2),
      mois: ranger(function (b) { return String(ST.jourDe(b) || '').slice(0, 7); }, fini).sort(function (a, b) { return b.k.localeCompare(a.k); }).slice(0, 12).map(function (x) { return { m: x.k, n: x.n, u: r2(x.u) }; }),
      sports: ranger(function (b) { return b.sport; }, fini).sort(function (a, b) { return b.n - a.n || a.k.localeCompare(b.k); }).slice(0, 8)
        .map(function (x) { return { s: x.k, n: x.n, g: x.g, d: x.d, u: r2(x.u), y: x.mise > 0 ? r2(x.gain / x.mise * 100) : null }; }),
      paris: vus(fini).reverse().slice(0, PAR_PAGE).map(carte), encours: m.encours ? vus(cours).slice(0, 40).map(carte) : [], montre: m
    };
  }

  /* ── L'affichage ──────────────────────────────────────────────────────── */
  function paris(n) { return n + NB + (n > 1 ? 'paris' : 'pari'); }
  function gris(n) { return n < FRAGILE; }
  function kpi(l, v, s, cls) { return '<div class="kpi"><div class="kpi-l">' + l + '</div><div class="kpi-v ' + (cls || '') + '">' + v + '</div><div class="kpi-s">' + s + '</div></div>'; }

  /** La courbe, large : du premier pari au dernier, en unités. */
  function courbe(pts) {
    pts = [0].concat(pts);
    var W = 640, H = 170, h = 8, bas = 8, mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts), f = pts[pts.length - 1], c = f < 0 ? '#f87171' : '#4ade80';
    var X = function (i) { return (i / (pts.length - 1) * W).toFixed(1); }, Y = function (v) { return (h + (mx - v) / (mx - mn || 1) * (H - h - bas)).toFixed(1); };
    var l = pts.map(function (v, i) { return X(i) + ' ' + Y(v); }).join(' L'), y0 = Y(0);
    return '<svg class="pub-c" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Gains en unités, pari après pari\u00a0: plus bas ' + un(mn, true) + ', plus haut ' + un(mx, true) + ', à la fin ' + un(f, true) + '">' +
      '<defs><linearGradient id="pub-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".28"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="M0 ' + y0 + 'H' + W + '" stroke="rgba(255,255,255,.2)" stroke-width="1" stroke-dasharray="3 5" vector-effect="non-scaling-stroke"/>' +
      '<path d="M' + l + ' L' + W + ' ' + y0 + ' L0 ' + y0 + 'Z" fill="url(#pub-g)"/><path d="M' + l + '" fill="none" stroke="' + c + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>';
  }
  /** Une ligne par mois ou par sport : le nom, combien de paris, ce que ça a donné, et sa barre (à droite les gains, à gauche les pertes). */
  function barres(l) {
    var max = l.reduce(function (a, x) { return Math.max(a, Math.abs(x.u)); }, 0.01);
    return '<ul class="pub-b">' + l.map(function (x) {
      var w = Math.abs(x.u) / max * 50;
      return '<li><span class="pub-bn">' + x.nom + '</span><span class="pub-bs">' + x.sous + '</span><b class="' + U.cls(x.u) + '">' + un(x.u, true) + '</b>' +
        '<i aria-hidden="true"><i class="' + U.cls(x.u) + '" style="' + (x.u < 0 ? 'right' : 'left') + ':50%;width:' + w.toFixed(1) + '%"></i></i></li>';
    }).join('') + '</ul>';
  }
  function quand(iso) {
    var t = Date.parse(iso || ''), q = isFinite(t) && U.paris(t);
    if (!q) return '';
    var j = U.dayDiff(q.jour, U.today());
    return (j < 1 ? 'aujourd\'hui' : j === 1 ? 'hier' : 'le ' + U.fdate(q.jour)) + ' à ' + q.heure;
  }
  function pari(c) {
    return '<li class="pub-p" data-id="' + esc(c.id) + '" data-k="' + esc(c.k || '') + '">' + C.corps(c) + '<p>' + [C.moment(c), c.le ? '<span>' + (c.quand === 'apres' && !c.live ? '' : 'noté ') + quand(c.le) + '</span>' : ''].filter(Boolean).join('') + '</p></li>';
  }
  function liste(l) { return l.map(pari).join(''); }
  /** Les paris en cours au-delà des premiers : repliés. */
  function autres(l) { return !l.length ? '' : '<details class="pub-d"><summary>' + (l.length > 1 ? 'Les ' + l.length + ' autres' : 'Le dernier') + ico('chev') + '</summary><ul class="pub-l">' + liste(l) + '</ul></details>'; }
  function moisDit(ym) { return C.nomMois(ym) + ' ' + String(ym).slice(0, 4); }

  /** d : la réponse de la base ; o.apercu : dans l'outil (ni signalement, ni invitation à s'inscrire) ;
   *  o.heure === false : fait ici, sans savoir quand le SERVEUR a reçu chaque pari (essai gratuit, sans réseau…). On ne l'invente pas. */
  function rendu(d, o) {
    var muet = !!o && o.heure === false, taire = function (c) { return Object.assign({}, c, { le: null, quand: null }); };
    if (muet) d = Object.assign({}, d, { avant: 0, paris: d.paris.map(taire), encours: d.encours.map(taire) });
    var ap = o && o.apercu, T = ap ? 'h3' : 'h2', cur = (d.eur || {}).cur, qui = esc(d.pseudo || 'Ton pseudo'), peu = d.n < MIN_PCT, tete = ap ? 'h2' : 'h1';
    var h = '<section class="hero pub-h"><div class="pub-q">' + C.av({ pseudo: d.pseudo || '?', couleur: d.couleur || 0 }, 'm') + '<div><' + tete + '>' + qui + '</' + tete + '>' +
      '<p>' + (d.nom ? esc(d.nom) : 'Bankroll') + (d.depuis ? ' · depuis ' + C.nomMois(d.depuis).toLowerCase() + ' ' + d.depuis.slice(0, 4) : '') + '</p></div></div>';
    if (d.n) {
      h += '<div class="pub-v"><b class="hero-v ' + U.cls(d.u) + '">' + un(d.u, true) + '</b><span>' + (d.eur ? U.signMoney(d.eur.gain, cur) + ', ' : '') + 'sur ' + (d.n > 1 ? d.n + ' paris réglés' : '1 pari réglé') + '</span></div>' +
        (d.courbe.length > 1 ? courbe(d.courbe) : '') +
        (d.n > d.importes ? '<p class="pub-a' + (d.avant ? '' : ' non') + '">' + ico(d.avant ? 'check' : 'clock') + '<span>' + (d.avant ? '<b>' + d.avant + NB + 'sur' + NB + d.n + '</b> ' + (d.avant > 1 ? 'enregistrés' : 'enregistré') + ' avant le match' : muet ? 'Ici, ta page dira combien de paris étaient sur ton compte avant leur match.' : 'Aucun pari enregistré avant son match') + '</span></p>' : '');
    } else h += '<p class="pub-vide">' + (d.cours ? 'Aucun pari terminé pour l\'instant\u00a0: les résultats arrivent.' : 'Aucun pari pour l\'instant.') + '</p>';
    h += '</section>';
    if (d.n) {
      h += '<div class="kpis pub-k">' + kpi('Yield', peu || d.y == null ? '—' : U.pct(d.y), peu ? 'à partir de ' + MIN_PCT + ' paris' : 'sur ' + un(Math.round(d.m)) + ' misées', peu || gris(d.n) ? 'flat' : U.pcls(d.y)) +
        kpi('Réussite', !d.d ? '—' : d.d < MIN_PCT ? d.g + '/' + d.d : U.fr(d.g / d.d * 100, 0) + NB + '%', d.g + ' gagné' + (d.g > 1 ? 's' : '') + ' sur ' + d.d, gris(d.d) ? 'flat' : '') +
        kpi('Cote moyenne', d.cote > 1 ? U.odds(d.cote) : '—', 'de ses paris réglés') +
        kpi('Bankroll', d.prog == null ? '—' : U.pct(d.prog), d.prog == null ? 'départ non indiqué' : 'depuis le départ', d.prog == null || gris(d.n) ? 'flat' : U.pcls(d.prog)) + '</div>';
    }
    if (d.cours) {
      h += '<section class="card pub-s"><' + T + '>' + ico('clock') + 'En cours <span class="cnt">' + d.cours + '</span></' + T + '>' +
        (d.encours.length ? '<ul class="pub-l">' + liste(d.encours.slice(0, COURS_VUS)) + '</ul>' + autres(d.encours.slice(COURS_VUS)) + (d.cours > d.encours.length ? '<p class="hint">' + (d.cours - d.encours.length) + (d.cours - d.encours.length > 1 ? ' autres paris ne sont pas montrés ici.' : ' autre pari n\'est pas montré ici.') + '</p>' : '')
          : '<p class="prive">' + ico('lock') + '<span>' + (d.cours > 1 ? qui + ' garde ses paris en cours pour soi. Ils apparaissent une fois réglés.' : qui + ' garde son pari en cours pour soi. Il apparaît une fois réglé.') + '</span></p>') + '</section>';
    }
    var mois = d.mois.map(function (x) { return { nom: moisDit(x.m), sous: paris(x.n), u: x.u }; });
    if (d.n) {
      h += '<div class="pub-2">' + (mois.length ? '<section class="card pub-s"><' + T + '>' + ico('calendar') + 'Mois par mois</' + T + '>' + barres(mois.slice(0, MOIS_VUS)) +
          (mois.length > MOIS_VUS ? '<details class="pub-d"><summary>Les mois d\'avant' + ico('chev') + '</summary>' + barres(mois.slice(MOIS_VUS)) + '</details>' : '') + '</section>' : '') +
        (d.sports.length ? '<section class="card pub-s"><' + T + '>' + ico('target') + 'Sport par sport</' + T + '>' + barres(d.sports.map(function (x) {
          return { nom: '<span aria-hidden="true">' + BK.Sports.icon(BK.Sports.canon(x.s) || 'Autre') + '</span> ' + esc(x.s), sous: paris(x.n) + (x.n >= MIN_PCT && x.y != null ? ' · yield ' + U.pct(x.y) : ''), u: x.u };
        })) + '</section>' : '') + '</div>';
    }
    if (d.paris.length) {
      h += '<section class="card pub-s"><' + T + '>' + ico('history') + 'Derniers paris</' + T + '><ul class="pub-l" data-z="paris">' + liste(d.paris) + '</ul>' +
        (!ap && d.n - d.caches > d.paris.length ? '<button type="button" class="btn btn-ghost" data-act="suite">Voir la suite</button>' : '') + '</section>';
    }
    if (d.n || d.cours) {
      h += '<details class="card pub-d pub-r"><summary>Comment c\'est compté' + ico('chev') + '</summary><ul>' +
        '<li><b>1' + NB + 'u, une unité</b>, c\'est ' + (d.habituelle ? 'sa mise habituelle' : 'sa mise de base') + (d.eur && d.eur.unite > 0 ? ' (' + U.money(d.eur.unite, cur, d.eur.unite % 1 ? 2 : 0) + ')' : '') + '. On compare des paris, pas des portefeuilles.</li>' +
        '<li><b>Avant match</b>\u00a0: d\'après l\'heure de notre serveur, pas celle de son téléphone. Un pari noté ou changé après le début n\'a pas la mention.</li>' +
        '<li><b>Les résultats</b> sont ceux de son suivi. On ne les compare pas avec son compte chez le bookmaker.</li>' +
        (d.caches ? '<li><b>' + (d.caches > 1 ? d.caches + ' paris cachés' : '1 pari caché') + '</b>\u00a0: on ne voit pas ' + (d.caches > 1 ? 'lesquels, mais ils comptent' : 'lequel, mais il compte') + ' dans tous les chiffres.</li>' : '') +
        (d.importes ? '<li><b>' + (d.importes > 1 ? d.importes + ' paris importés' : '1 pari importé') + '</b> d\'un fichier\u00a0: on ne sait pas quand ' + (d.importes > 1 ? 'ils ont été notés' : 'il a été noté') + '.</li>' : '') + '</ul></details>';
    }
    return h;
  }

  BK.Publique = { PAR_PAGE: PAR_PAGE, MONTRE: MONTRE, montreDe: montreDe, resumer: resumer, rendu: rendu, liste: liste };
})(window.BK = window.BK || {});
