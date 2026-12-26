/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — écoute de la dictée (BK.Dictee)

   Le navigateur ou le téléphone (Google, Apple…) entend et transcrit ; ce
   fichier recolle ce qu'il rend, sans perdre ce qui est déjà écrit :
     · Chrome sur ordinateur rend des bouts qui se suivent ;
     · Android redonne toute la phrase à chaque fois, parfois deux fois ;
     · l'iPhone, après un silence, peut repartir de zéro et oublier le début ;
     · un téléphone cesse d'écouter à la première pause : l'écoute reprend
       toute seule tant que le pari n'est pas complet.
   Ni écran ni réseau ici : js/express.js affiche, tests/unitaires.js fait
   parler un faux moteur.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var M = BK.Markets, N = BK.Noms, P = BK.Phrase;
  /** L'heure et les minuteries : les essais y mettent les leurs. */
  var H = { now: function () { return Date.now(); }, set: function (f, ms) { return setTimeout(f, ms); }, clear: function (t) { clearTimeout(t); } };
  var PERMISSION = 60000,  // le temps de répondre à « Autoriser le micro ? »
    DEPART = 9000,         // … de commencer à parler
    COURT = 1800,          // silence qui clôt un pari complet
    LONG = 6000,           // … un pari où il manque quelque chose
    TROU = 800,            // après ce silence, un tout autre texte est une suite, pas une correction
    REPRISES = 8;          // relances d'affilée, au plus

  function moteur() { return typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition) || null; }

  /* ── Comparer deux transcriptions ─────────────────────────────────────── */
  /** « vingt euros » et « 20 € » : les mêmes mots. */
  function mots(t) { return M.plat(P.propre(t).replace(/€/g, ' euros')).split(/[^a-z0-9]+/).filter(Boolean); }
  /** Le même mot, ou presque : pas fini (« rou »), mal entendu d'abord (« sineur » pour Sinner). */
  function voisin(x, y) {
    var n = Math.min(x.length, y.length);
    if (x === y) return true;
    return n > 1 && !/\d/.test(x + y) && (x.indexOf(y) === 0 || y.indexOf(x) === 0 || (n > 3 && N.ecart(x, y, 2) <= (n > 5 ? 2 : 1)) || (n > 2 && N.son(x) === N.son(y)));
  }
  /** Part des mots de a qu'on retrouve dans b, dans le même ordre. */
  function part(a, b) {
    var p = b.map(function () { return 0; }).concat(0);
    a.forEach(function (x) {
      var c = [0];
      b.forEach(function (y, j) { c[j + 1] = voisin(x, y) ? p[j] + 1 : Math.max(p[j + 1], c[j]); });
      p = c;
    });
    return a.length ? p[b.length] / a.length : 1;
  }
  /** t redit a depuis le début, et plus loin (« Sinner bat », « Sinner bat Ruud 20 € »). libre : a peut encore être corrigé. */
  function reprend(t, a, libre) {
    var x = mots(a), y = mots(t);
    return !!x.length && ((x.length <= y.length && x.every(function (w, i) { return i < x.length - 1 ? y[i] === w : y[i].indexOf(w) === 0; })) || (!!libre && part(x, y) >= 0.6));
  }
  /** t n'est que la fin de a. */
  function fin(t, a) {
    var x = mots(a), y = mots(t);
    return y.length < x.length && y.every(function (w, i) { return w === x[x.length - y.length + i]; });
  }

  var LIAISON = /^(?:[ÀA]|Aux?|Avec|Chez|Contre|C[oô]tes?|De|Des?|Du|Elles?|En|Et|Face|Gagnent|Gagne|Ils?|La|Les?|Mise|Moins|Mises|Ou|Par|Plus|Pour|Puis|Sur|Un|Une|Vainqueur|Bat|Battent|Freebet|Buteur|Demain|Hier)(?=[ ,.]|$)/;
  /** a puis b : un seul espace, pas de point ni de majuscule au milieu de la phrase, pas deux fois le même mot à la jointure. */
  function joindre(a, b) {
    a = String(a || '').trim(); b = String(b || '').trim();
    if (!a || !b) return a || b;
    var x = a.replace(/[.…]+$/, ''), der = /(\S+)$/.exec(x), pre = /^(\S+)/.exec(b);
    if (der && pre && /^[a-zà-ÿ'-]{3,}$/i.test(der[1]) && M.plat(der[1]) === M.plat(pre[1])) x = x.slice(0, der.index).trim();
    return (x + ' ' + b.replace(LIAISON, function (m) { return m.charAt(0).toLowerCase() + m.slice(1); })).trim();
  }

  /**
   * Les bouts d'une même écoute, mis à la suite. Un bout qui redit le précédent,
   * ou tout depuis un certain point, le remplace. choisir(avant, bout) : la
   * meilleure des transcriptions proposées pour un bout définitif.
   */
  function recoller(res, choisir, avant) {
    var l = [];
    function dit(k) { return l.slice(k || 0).reduce(function (t, x) { return joindre(t, x.t); }, ''); }
    for (var i = 0; i < res.length; i++) {
      var r = res[i], k = 0, t = !r || !r[0] ? '' : String((r.isFinal && r.length > 1 && choisir ? choisir(joindre(avant, dit()), r) : r[0].transcript) || '').trim();
      if (!t) continue;
      while (k < l.length && !reprend(t, dit(k), l[l.length - 1].libre)) k++;
      l = l.slice(0, k);
      // Android dit « définitif, confiance zéro » d'un bout qu'il corrigera au suivant.
      l.push({ t: t, libre: !!r.isFinal && !(r[0].confidence > 0) });
    }
    return dit();
  }

  /**
   * Écoute jusqu'au silence. o : {
   *   moteur : le constructeur du navigateur ; continu : ordinateur, une seule écoute ;
   *   choisir(avant, bout) ; dit(texte) : tout ce qui est entendu, à chaque mot ;
   *   pret() : le micro est ouvert ; complet() : le pari l'est-il ? ;
   *   fini(souci, texte) : une fois, à la fin }.
   * Renvoie { cesser() : finit la phrase ; couper() : tout de suite, plus rien ne s'écrira ; texte() }, ou null si rien n'a démarré.
   */
  function ecouter(o) {
    var r = null, acquis = '', vu = '', quand = 0, debut = 0, silence = null, suite = null, ouvert = false, arret = false, ferme = false, grave = false, relances = 0, souci = '';

    function texte() { return joindre(acquis, vu); }
    function attendre(f, ms) { H.clear(silence); silence = H.set(f, ms); }
    function finir() {
      if (ferme) return;
      ferme = true;
      H.clear(silence); H.clear(suite);
      o.fini(texte() ? '' : souci || 'no-speech', texte());
    }
    /** Fin de phrase : le moteur rend encore son dernier texte. Certains ne préviennent pas qu'ils ont fini. */
    function cesser() {
      if (ferme) return;
      arret = true;
      H.clear(silence); H.clear(suite);
      try { r.stop(); } catch (_) { /* déjà arrêté */ }
      suite = H.set(finir, 1200);
    }
    function couper() {
      if (ferme) return;
      ferme = true;
      H.clear(silence); H.clear(suite);
      try { r.abort(); } catch (_) { /* déjà arrêté */ }
      o.fini('', texte());
    }
    /** Silence : court si le pari est complet, plus long s'il manque quelque chose. */
    function patience() { attendre(function () { if (o.complet()) cesser(); else attendre(cesser, LONG - COURT); }, COURT); }
    /** Le micro est vraiment ouvert : la permission a pu prendre du temps. */
    function ouvre() {
      if (ouvert || ferme) return;
      ouvert = true;
      if (!arret) attendre(cesser, DEPART);
      o.pret();
    }
    function entend(res) {
      var t = recoller(res, o.choisir, acquis), h = H.now();
      ouvre();
      // Un résultat vide, ou la fin de ce qui est déjà écrit, n'efface rien.
      if (!t || (vu && fin(t, vu))) return;
      // L'iPhone reparti de zéro après un silence : presque plus aucun mot commun. Ce qui était écrit est gardé.
      if (vu && h - quand >= TROU && part(mots(vu), mots(t)) < 0.34) acquis = joindre(acquis, vu);
      vu = t; quand = h;
      // La phrase entière revient d'un coup, ou on la redit après une pause : elle remplace.
      if (acquis && reprend(t, acquis, true)) acquis = '';
      if (!arret) patience();
      o.dit(texte());
    }
    function lancer() {
      if (ferme) return true;
      var m;
      try {
        m = r = new o.moteur();
        m.lang = 'fr-FR'; m.interimResults = true; m.maxAlternatives = 4; m.continuous = !!o.continu;
        m.onstart = m.onaudiostart = function () { if (m === r) ouvre(); };
        m.onresult = function (e) { if (m === r && !ferme) entend(e.results); };
        m.onerror = function (e) {
          if (m !== r) return;
          souci = e.error || 'inconnu';
          // Micro refusé, réseau coupé, écran quitté : inutile de relancer.
          if (souci !== 'no-speech') grave = true;
        };
        m.onend = function () {
          if (m !== r || ferme) return;
          acquis = texte(); vu = '';
          // Une pause, mais le pari n'est pas complet : on continue d'écouter. Un premier démarrage manqué : on réessaie une fois.
          var encore = !arret && !grave && (acquis ? relances < REPRISES && H.now() - quand < LONG && !o.complet() : !relances && !souci && H.now() - debut < 3000);
          if (!encore) { finir(); return; }
          relances++;
          H.clear(suite); suite = H.set(function () { if (!lancer()) finir(); }, 120);
        };
        debut = H.now();
        m.start();
        return true;
      } catch (_) { return false; }
    }

    if (!lancer()) return null;
    if (!ouvert) attendre(cesser, PERMISSION);
    return { cesser: cesser, couper: couper, texte: texte };
  }

  BK.Dictee = { moteur: moteur, ecouter: ecouter, recoller: recoller, joindre: joindre, H: H };
})(window.BK = window.BK || {});
