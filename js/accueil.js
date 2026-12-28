/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — la page de vente (index.html)

   La page s'affiche et se lit entière sans ce script. Il ajoute :
   1. le ticket : les exemples s'écrivent tout seuls, une fois chacun, et le ticket s'imprime ;
      dès que le visiteur touche au champ, c'est SON pari qui est lu, par le
      vrai moteur de l'outil (js/phrase.js), chargé à ce moment-là seulement.
      Rien n'est envoyé : la lecture se fait dans le navigateur ;
   2. le score : chaque ticket du match trouve son résultat
      (tests/unitaires.js compare aux vraies règles, js/settle.js) ;
   3. « où tu gagnes » : les onglets ;
   4. entre potes : la scène se joue une fois, on peut rire avec eux ; privée ou publique ;
   5. le bouton qui revient en bas du téléphone.
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var doc = document, V = (/\?v=[\w-]+/.exec((doc.currentScript || {}).src || '') || [''])[0];
  function un(s, d) { return (d || doc).querySelector(s); }
  function tous(s, d) { return [].slice.call((d || doc).querySelectorAll(s)); }
  var calme = false;
  try { calme = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { /* vieux navigateur */ }
  /** Rappelle f(visible) quand l'élément entre ou sort de l'écran (part : la part qui doit se voir). */
  function guetter(el, part, f) {
    if (!window.IntersectionObserver) { f(true); return; }
    new IntersectionObserver(function (l) { f(l[l.length - 1].intersectionRatio >= part); }, { threshold: [0, part, 1] }).observe(el);
  }
  /** f(), la première fois que el se voit d'au moins cette part. */
  function uneFois(el, part, f) { var fait = false; guetter(el, part, function (v) { if (v && !fait) { fait = true; f(); } }); }

  /* ── 1. Le ticket ──────────────────────────────────────────────────────── */
  var champ = un('#phrase'), ecran = un('.imp-x'), texte = un('.imp-x [data-v=t]'), hote = un('.imp-e'), mien = un('#mien'), exemples = tous('.imp-e .tk');
  var LIRE = 2600, SUITE = 3600;        // ms : le temps de lire un ticket fini
  var ex = { i: 0, n: 0, t: null, vue: false, pris: false, tour: false };

  /** Une lettre après l'autre, avec les temps d'arrêt d'une vraie main. */
  function delai(t, n) { return 30 + n * 37 % 36 + (/[,:]/.test(t.charAt(n - 1)) ? 190 : 0); }
  function phraseDe(i) { return exemples[i].getAttribute('data-t'); }
  /** Le ticket i tel qu'il est quand n lettres sont écrites. */
  function imprimer(i, n) {
    texte.textContent = phraseDe(i).slice(0, n);
    tous('[data-p]', exemples[i]).forEach(function (x) { x.classList.toggle('vide', +x.getAttribute('data-p') > n); });
  }
  function plusTard(f, ms) { clearTimeout(ex.t); ex.t = setTimeout(f, ms); }
  function taper() {
    var t = phraseDe(ex.i);
    if (ex.n >= t.length) { ecran.className = 'imp-x lu'; exemples[ex.i].classList.add('fini'); if (ex.i) plusTard(changer, SUITE); else ex.tour = true; return; }
    ecran.className = 'imp-x tape';
    ex.n++;
    imprimer(ex.i, ex.n);
    plusTard(taper, ex.n >= t.length ? 260 : delai(t, ex.n));
  }
  /** Le ticket lu s'en va, un ticket vierge sort de la fente. */
  function changer() {
    var a = exemples[ex.i];
    ex.i = (ex.i + 1) % exemples.length; ex.n = 0;
    var b = exemples[ex.i];
    a.className = 'tk part';
    ecran.className = 'imp-x tape';
    imprimer(ex.i, 0);
    plusTard(function () {
      a.className = 'tk';
      b.className = 'tk on sort';
      plusTard(function () { b.className = 'tk on'; taper(); }, 700);
    }, 330);
  }
  function reprendre() {
    if (calme || ex.tour || ex.pris || !ex.vue || doc.hidden) { clearTimeout(ex.t); return; }
    var fini = !ex.n || ex.n >= phraseDe(ex.i).length;      // au départ, le premier exemple est déjà écrit
    exemples.forEach(function (x, k) { x.className = 'tk' + (k === ex.i ? ' on' + (fini ? ' fini' : '') : ''); });
    plusTard(fini ? changer : taper, fini ? LIRE : 300);
  }

  /* Le pari du visiteur. */
  var moteur = null, lu = null, dit = null;
  function charger() {
    if (moteur) return moteur;
    moteur = Promise.all(['core', 'sports', 'markets', 'tournois', 'noms', 'phrase'].map(function (nom) {
      return new Promise(function (ok, ko) {
        var s = doc.createElement('script');
        s.async = false;                                      // demandés ensemble, exécutés dans cet ordre
        s.src = 'js/' + nom + '.js' + V; s.onload = ok; s.onerror = ko;
        doc.head.appendChild(s);
      });
    })).then(function () {
      var BK = window.BK, d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; };
      moteur.o = { noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: null, bankroll: null,
        auj: d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()), now: +d, sport: null };
      return BK;
    });
    moteur.then(null, function () { moteur = null; });      // réseau coupé : on retente à la prochaine lettre
    return moteur;
  }
  /** Ce que la phrase dit : { lignes: [{info, choix, match}], cote, mise, livre, gain, manque: [mots] }. */
  function comprendre(BK, s) {
    var d = s ? BK.Phrase.lire(s, moteur.o) : null, U = BK.U, r = { lignes: [], cote: '', mise: '', livre: '', gain: '', manque: [] };
    if (!d) return r;
    d.lignes.forEach(function (x) {
      if (x.rien || !x.mk) return;
      var m = BK.Markets.describe(x.mk, x.nomA, x.nomB, x.sport);
      if (m.pick) r.lignes.push({ info: [x.sport, m.market].filter(Boolean).join(' · '), choix: m.pick, match: [x.nomA, x.nomB].filter(Boolean).join(' – ') });
    });
    var cote = d.lignes.length === 1 ? d.lignes[0].odds || d.cote : d.cote;
    if (cote) r.cote = U.odds(cote);
    if (d.mise) r.mise = U.money(d.mise, 'EUR');
    r.livre = d.livre || '';
    if (cote && d.mise) r.gain = U.money(d.mise * cote, 'EUR');
    if (!r.lignes.length) r.manque.push('ton choix');
    if (!cote) r.manque.push('la cote');
    if (!d.mise) r.manque.push('la mise');
    return r;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function trou(n) { return new Array(n + 1).join('\u00a0'); }
  function case_(nom, v, n) { return '<div><dt>' + nom + '</dt><dd' + (v ? '>' + esc(v) : ' class="vide">' + trou(n)) + '</dd></div>'; }
  function dessiner(r, s) {
    var pret = r.lignes.length && !r.manque.length;
    var mot = !s ? '<b>À toi.</b> Ton choix, une cote, une mise, dans l\'ordre que tu veux. Rien n\'est envoyé.'
      : !r.lignes.length && !r.cote && !r.mise ? 'Écris le nom d\'un joueur ou d\'une équipe, puis la cote et la mise.'
      : r.manque.length ? 'Il manque <b>' + r.manque.join(', ').replace(/, ([^,]*)$/, ' et $1') + '</b>.' : '<b>Tout y est.</b> Il ne reste qu\'à l\'enregistrer.';
    un('[data-z=lu]', mien).innerHTML =
      (r.lignes.length ? r.lignes : [null]).map(function (l) {
        return l ? '<div class="tk-l"><small>' + esc(l.info) + '</small><b>' + esc(l.choix) + '</b><span>' + (esc(l.match) || '\u00a0') + '</span></div>'
          : '<div class="tk-l vide"><small>' + trou(34) + '</small><b>' + trou(26) + '</b><span>' + trou(42) + '</span></div>';
      }).join('') +
      '<dl>' + case_('Cote', r.cote, 9) + case_('Mise', r.mise, 13) + case_('Site', r.livre, 15) + '</dl>' +
      '<p class="tk-t"><span>Gain potentiel</span><b' + (r.gain ? '>' + esc(r.gain) : ' class="vide">' + trou(13)) + '</b></p><p class="tk-m">' + mot + '</p>';
    var b = un('[data-z=noter]', mien);
    b.hidden = !r.lignes.length;
    b.textContent = pret ? 'L\'enregistrer dans mon suivi' : 'Le continuer dans mon suivi';
    // Lu à voix haute une fois la phrase posée, pas à chaque lettre.
    clearTimeout(dit);
    dit = setTimeout(function () { un('[data-z=dit]', mien).textContent = s ? r.lignes.map(function (l) { return l.choix; }).concat(un('.tk-m', mien).textContent).join('. ') : ''; }, 1100);
  }
  var RIEN = { lignes: [], manque: [] };
  function lire() {
    var s = champ.value.replace(/\s+/g, ' ').trim();
    if (s === lu) return;
    lu = s;
    if (!s) { dessiner(RIEN, ''); return; }
    charger().then(function (BK) { if (lu === s) dessiner(comprendre(BK, s), s); }, function () { lu = null; });
  }
  function prendre() {
    if (ex.pris) return;
    ex.pris = true;
    clearTimeout(ex.t);
    ecran.hidden = true; hote.hidden = true;
    mien.innerHTML = '<div class="tk"><p class="tk-h"><b>Bankroll Manager</b><span>Ton pari</span></p><div data-z="lu"></div>' +
      '<button type="button" class="btn btn-n" data-z="noter" hidden></button><p class="vh" role="status" data-z="dit"></p></div>';
    mien.hidden = false;
    un('[data-z=noter]', mien).addEventListener('click', noter);
    champ.placeholder = 'Lens gagne contre Lille, 10 € à 2,10';
    lu = null;
    lire();
    charger().then(null, function () { /* on retentera à la frappe */ });
  }
  function rendre() {
    if (!ex.pris || champ.value.trim()) return;
    ex.pris = false; ex.n = 0;
    champ.placeholder = '';
    mien.hidden = true; mien.innerHTML = '';
    ecran.hidden = false; hote.hidden = false;
    imprimer(ex.i, phraseDe(ex.i).length);
    exemples.forEach(function (x, k) { x.className = 'tk' + (k === ex.i ? ' on' : ''); });
    reprendre();
  }
  /** La phrase suit le visiteur dans l'outil : elle l'y attend, déjà lue (GARDE de js/express.js). */
  function noter() {
    try { sessionStorage.setItem('bk_phrase', champ.value.trim()); } catch (_) { /* stockage fermé : il l'écrira dans l'outil */ }
    location.href = 'app.html#add';
  }
  if (champ && exemples.length) {
    champ.addEventListener('focus', prendre);
    champ.addEventListener('input', function () { prendre(); lire(); });
    champ.addEventListener('blur', function () { setTimeout(function () { if (doc.activeElement !== champ) rendre(); }, 250); });
    champ.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      var b = un('[data-z=noter]', mien);
      if (b && !b.hidden) { champ.blur(); b.focus(); }
    });
    if (champ.value.trim()) prendre();                       // page revenue avec sa phrase
    guetter(hote, .5, function (v) { ex.vue = v; reprendre(); });
    doc.addEventListener('visibilitychange', reprendre);
  }

  /* ── 2. Le score ───────────────────────────────────────────────────────── */
  var score = { A: 2, B: 1 }, billets = tous('#billets li'), MISE = 10;
  /** 1 gagné, 0 remboursé, -1 perdu : les règles des quatre paris montrés. */
  var REGLES = {
    res: function (a, b) { return a > b ? 1 : -1; },
    total: function (a, b) { return a + b > 2.5 ? 1 : -1; },
    btts: function (a, b) { return a > 0 && b > 0 ? 1 : -1; },
    ah: function (a, b) { var e = a - b - 1; return e > 0 ? 1 : e < 0 ? -1 : 0; }
  };
  function euros(v) { return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(2).replace('.', ',') + '\u00a0€'; }
  function regler() {
    var total = 0;
    ['A', 'B'].forEach(function (c) {
      un('[data-v=' + c + ']').textContent = score[c];
      un('[data-but="' + c + '-"]').disabled = score[c] === 0;
      un('[data-but="' + c + '+"]').disabled = score[c] === 9;
    });
    billets.forEach(function (li) {
      var r = REGLES[li.getAttribute('data-m')](score.A, score.B), p = r > 0 ? MISE * (+li.getAttribute('data-c') - 1) : r * MISE;
      var c = r > 0 ? 'won' : r < 0 ? 'lost' : 'void', change = !li.classList.contains(c);
      total += p;
      li.className = c;
      un('i', li).textContent = r > 0 ? 'Gagné' : r < 0 ? 'Perdu' : 'Remboursé';
      un('em', li).textContent = euros(p);
      if (change) { void li.offsetWidth; li.className = c + ' tamp'; }      // le tampon retombe
    });
    var s = un('#somme');
    s.textContent = euros(Math.round(total * 100) / 100);
    s.className = total < 0 ? 'ko' : total > 0 ? 'ok' : '';
  }
  tous('[data-but]').forEach(function (b) {
    b.addEventListener('click', function () {
      var c = b.getAttribute('data-but');
      score[c.charAt(0)] = Math.max(0, Math.min(9, score[c.charAt(0)] + (c.charAt(1) === '+' ? 1 : -1)));
      regler();
    });
  });

  /* ── 3. Où tu gagnes : tous sports, puis au tennis avec MatchUp ────────── */
  tous('.ou-g').forEach(function (g) {
    var onglets = tous('[data-ou]', g), listes = tous('.ou-l', g);
    onglets.forEach(function (b, k) {
      b.addEventListener('click', function () {
        onglets.forEach(function (x, i) { x.setAttribute('aria-pressed', String(i === k)); });
        listes.forEach(function (x, i) { x.className = 'ou-l' + (i === k ? ' on trace' : ''); });
        if (b.scrollIntoView && b.parentNode.scrollWidth > b.parentNode.clientWidth) b.parentNode.scrollTo({ left: b.offsetLeft - 60, behavior: calme ? 'auto' : 'smooth' });
      });
    });
    if (!calme) uneFois(un('.ou-z', g), .35, function () { un('.ou-l.on', g).classList.add('trace'); });
  });

  /* ── Ce qui se joue une fois, quand on arrive dessus ───────────────────── */
  /** el attend hors de l'écran (classe « attend »), puis se joue dès que « vu » se voit d'au moins cette part. */
  function jouer(el, vu, part, classe) {
    if (calme || !window.IntersectionObserver || el.getBoundingClientRect().top < window.innerHeight) return;      // déjà à l'écran : rien ne disparaît
    el.classList.add('attend');
    uneFois(vu, part, function () { el.classList.remove('attend'); el.classList.add(classe); });
  }
  // Trois gestes : le ticket sort.
  tous('.gestes li').forEach(function (li) { jouer(li, un('.g-lu', li), .1, 'sort'); });

  /* ── 4. Entre potes ────────────────────────────────────────────────────── */
  jouer(un('.fil'), un('.fil'), .3, 'joue');
  jouer(un('.rang'), un('.rang ol'), .4, 'joue');
  un('.re').addEventListener('click', function () {
    var on = this.getAttribute('aria-pressed') !== 'true', b = un('b', this);
    this.setAttribute('aria-pressed', String(on));
    b.textContent = +b.textContent + (on ? 1 : -1);
  });
  var voit = tous('.vis-b button');
  voit.forEach(function (b, k) {
    b.addEventListener('click', function () {
      voit.forEach(function (x, i) { x.setAttribute('aria-pressed', String(i === k)); });
      tous('.vis-z p').forEach(function (x, i) { x.className = i === k ? 'on' : ''; });
    });
  });

  /* ── Il vient d'une autre appli : la feuille s'imprime, le ticket tombe dessus, le compte est bon. ── */
  jouer(un('.ve'), un('.ve-t'), .25, 'joue');

  /* ── 5. La barre du haut et le bouton du bas ───────────────────────────── */
  var haut = un('.haut'), colle = un('#colle'), caches = {};
  function filet() { haut.classList.toggle('colle-haut', (window.pageYOffset || 0) > 8); }
  window.addEventListener('scroll', filet, { passive: true });
  filet();
  if (colle && window.IntersectionObserver) {
    colle.hidden = false;
    // Un vrai bouton est déjà à l'écran (l'accroche, le transfert, les prix, la fin), ou le visiteur écrit : celui-ci s'efface.
    var maj = function () { var o = caches.a || caches.b || caches.c || caches.d || doc.activeElement === champ; colle.classList.toggle('on', !o); };
    [['a', '.hero'], ['b', '.tarifs'], ['c', '.fin'], ['d', '.venir .btn']].forEach(function (x) {
      caches[x[0]] = x[0] === 'a';
      new IntersectionObserver(function (l) { caches[x[0]] = l[l.length - 1].isIntersecting; maj(); }).observe(un(x[1]));
    });
  }
})();
