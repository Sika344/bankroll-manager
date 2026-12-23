/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — l'accueil du visiteur (BK.Vitrine)

   1. Le ticket rapide, en exemple. La carte est écrite d'avance dans
      index.html (tests/vitrine.js la fabrique avec le vrai moteur de lecture) :
      elle s'affiche avant les scripts. Ici, seulement l'animation : une phrase
      s'écrit, et chaque morceau du ticket arrive à la lettre où le site l'a
      compris (data-p). Rien n'est calculé, rien n'est envoyé.
      Elle joue une fois, quand la carte est à l'écran, puis se tait. Un point
      choisit un exemple. Avec « réduire les animations », aucun mouvement.

   2. Ce que l'outil apprend, avec les vrais calculs du site sur les données
      d'exemple (js/demo.js, fictives et signalées comme telles) : le profit
      pari après pari, et les sports où l'on gagne ou perd.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats, esc = U.esc;

  /* ── 1. Le ticket qui se remplit ──────────────────────────────────────── */
  var LIRE = 2200, SUITE = 3400;               // avant la première phrase ; entre deux phrases
  /** i : l'exemple affiché ; reste : ceux à jouer ; t : le minuteur ; vue : la carte est à l'écran. */
  var V = { i: 0, reste: [1, 2, 0], t: 0, vue: false };
  function racine() { return document.getElementById('bk-vitrine'); }
  function calme() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function billets(z) { return z.querySelectorAll('.vit-e'); }
  function phrase(i) { var z = racine(), e = z && billets(z)[i == null ? V.i : i]; return e ? e.dataset.t : ''; }

  /** Montre l'exemple i, écrit jusqu'à la lettre n. */
  function poser(i, n) {
    var z = racine(), t = phrase(i);
    if (i !== V.i || !z.querySelector('.vit-e.on')) {
      V.i = i;
      billets(z).forEach(function (e, k) { e.classList.toggle('on', k === i); });
      z.querySelectorAll('.vit-d button').forEach(function (b, k) { b.setAttribute('aria-pressed', String(k === i)); });
    }
    z.classList.toggle('ecrit', n < t.length);
    z.querySelector('[data-v=t]').textContent = t.slice(0, n);
    billets(z)[i].querySelectorAll('[data-p]').forEach(function (m) { m.classList.toggle('vu', +m.dataset.p <= n); });
  }
  /** Un rythme de frappe : jamais tout à fait régulier, une pause après une virgule. */
  function delai(t, n) { return 32 + n * 37 % 38 + (/[,:]/.test(t.charAt(n - 1)) ? 190 : 0); }
  function jouer(i) {
    var t = phrase(i), n = 0;
    clearTimeout(V.t);
    if (calme()) { poser(i, t.length); return; }
    (function lettre() {
      poser(i, n);
      if (n++ < t.length) V.t = setTimeout(lettre, delai(t, n - 1));
      else suivant(SUITE);
    })();
  }
  function suivant(ms) {
    clearTimeout(V.t);
    if (V.vue && V.reste.length && !calme()) V.t = setTimeout(function () { jouer(V.reste.shift()); }, ms);
  }
  /** Un exemple choisi d'un geste : il se joue, et le défilé s'arrête là. */
  function voir(i) {
    if (!phrase(i)) return;
    V.reste = [];
    jouer(i);
  }
  /** À l'écran, elle joue ; ailleurs (page descendue, autre onglet), elle s'arrête sur un ticket complet. */
  function regarde(vue) {
    if (vue === V.vue) return;
    V.vue = vue;
    if (vue) { suivant(LIRE); return; }
    clearTimeout(V.t);
    poser(V.i, phrase().length);
  }
  function demarrer() {
    var z = racine(), visible = false;
    if (!z || !window.IntersectionObserver || calme()) return;
    new IntersectionObserver(function (l) {
      visible = l[l.length - 1].intersectionRatio >= 0.5;
      regarde(visible && !document.hidden);
    }, { threshold: [0, 0.5] }).observe(z);
    document.addEventListener('visibilitychange', function () { regarde(visible && !document.hidden); });
  }

  /* ── 2. Ce que l'outil apprend ────────────────────────────────────────── */
  var appris = null;
  /** Calculé une fois : le profit cumulé, et le résultat des sports joués au moins cinq fois. */
  function exemple() {
    if (!appris) {
      var S = BK.Store, r = BK.Demo.build(), cumul = 0;
      var d = { settings: S.cleanSettings(r.settings), bets: r.bets.map(S.normalizeBet), mvts: [] };
      appris = {
        g: ST.global(d),
        pts: [0].concat(ST.enOrdre(d.bets.filter(ST.isSettled)).map(function (b) { cumul += ST.betProfit(b); return +cumul.toFixed(2); })),
        sports: ST.split(d, 'sport').filter(function (x) { return x.n >= ST.MIN_PCT && x.key !== BK.Sports.MULTI; }).sort(function (a, b) { return b.profit - a.profit; })
      };
    }
    return appris;
  }
  function euros(v) { return (v < 0 ? '−' : '+') + U.money(Math.abs(v), 'EUR'); }
  function courbe(pts) {
    var L = 300, H = 72, haut = Math.max.apply(null, pts), bas = Math.min.apply(null, pts);
    function y(v) { return +(4 + (H - 8) * (haut - v) / (haut - bas || 1)).toFixed(1); }
    var trace = pts.map(function (v, i) { return (i ? 'L' : 'M') + (L * i / (pts.length - 1)).toFixed(1) + ' ' + y(v); }).join('');
    return '<svg class="apr-c" viewBox="0 0 ' + L + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Profit pari après pari : ' + esc(euros(pts[pts.length - 1])) + ' à la fin, après des hauts et des bas">' +
      '<path class="apr-z" d="M0 ' + y(0) + 'H' + L + '"/><path class="apr-a" d="' + trace + 'V' + y(0) + 'H0Z"/><path class="apr-t" d="' + trace + '"/></svg>';
  }
  function barres(l) {
    var max = l.reduce(function (a, x) { return Math.max(a, Math.abs(x.profit)); }, 0) || 1;
    return '<ul class="apr-b" aria-label="Résultat par sport">' + l.map(function (x) {
      return '<li class="' + (x.profit < 0 ? 'ko' : 'ok') + '"><span class="flag" aria-hidden="true">' + BK.Sports.icon(x.key) + '</span><span class="apr-n">' + esc(x.key) + '<small>' + x.n + ' paris</small></span>' +
        '<span class="apr-r" aria-hidden="true"><i style="width:' + Math.max(3, Math.round(50 * Math.abs(x.profit) / max)) + '%"></i></span><b class="mono ' + U.cls(x.profit) + '">' + esc(euros(x.profit)) + '</b></li>';
    }).join('') + '</ul>';
  }
  /** La carte de l'accueil, à la place d'« Aucun pari pour l'instant » : ce qu'on y gagnera. */
  function apprend() {
    var x = exemple(), g = x.g;
    function k(nom, v, cls) { return '<div><span>' + nom + '</span><b class="mono ' + (cls || '') + '">' + esc(v) + '</b></div>'; }
    return '<section class="card apr" aria-labelledby="apr-h"><div class="card-h"><h3 id="apr-h">Après quelques paris, tu sais où tu gagnes et où tu perds</h3><span class="chip">Exemple</span></div>' +
      '<div class="apr-g"><div class="apr-k"><div class="apr-v">' + k('Profit', euros(g.profit), U.cls(g.profit)) + k('Yield', U.pct(g.yield), U.pcls(g.yield)) + k('Paris réglés', String(g.nSettled)) + '</div>' + courbe(x.pts) + '</div>' +
      '<div>' + barres(x.sports) + '</div></div>' +
      '<div class="apr-f"><p class="hint">Pareil par type de pari, tranche de cotes, surface, joueur, équipe, jour de la semaine…</p>' +
      '<button type="button" class="btn btn-ghost" data-act="demo">Voir l\'exemple complet</button></div></section>';
  }
  /** MatchUp et le Bankroll Manager : l'un trouve, l'autre mesure. */
  function matchup() {
    return '<div class="card soft pont"><p><b>Tu joues au tennis ?</b> MatchUp analyse les matchs du jour : styles de jeu, vitesse du court, Elo, forme. Avec MatchUp Premium, le Bankroll Manager est inclus et chaque pari garde ces chiffres.</p>' +
      '<a class="btn btn-ghost btn-sm" href="' + esc(BK.CONF.LINKS.home) + '" target="_blank" rel="noopener">Découvrir MatchUp ↗</a></div>';
  }

  BK.Vitrine = { voir: voir, phrase: function () { return phrase(); }, apprend: apprend, matchup: matchup, exemple: exemple };
  demarrer();
})(window.BK = window.BK || {});
