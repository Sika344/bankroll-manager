/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — un parieur vu par les autres (BK.Cartes)

   Sa pastille, la carte d'un de ses paris, sa courbe en unités : dessinées une
   seule fois pour le fil des potes (js/potes.js), la page publique d'une
   bankroll (publique.html) et son aperçu dans l'outil (js/partage.js). L'outil
   y prend aussi ses titres de paris et ses pastilles de résultat (js/ui.js).

   Ne connaît ni le magasin ni le compte : publique.html le charge avec core.js
   et sports.js, rien d'autre. Tout texte vient d'un parieur : U.esc, toujours.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, esc = U.esc, NB = '\u00a0';

  // Une couleur par personne (rouge, vert, bleu), jamais le vert ni le rouge des gains et des pertes. Le numéro est gardé dans la base.
  var COUL = [['124,176,255', 'Bleu'], ['240,166,251', 'Rose'], ['251,191,36', 'Jaune'], ['103,232,249', 'Turquoise'], ['196,181,253', 'Violet'], ['253,186,116', 'Orange'], ['226,207,174', 'Sable'], ['185,196,214', 'Gris']];
  /** Icône décorative du jeu de symboles de la page (app.html, publique.html) (#i-…). */
  function ico(n) { return '<svg class="i" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }

  function badge(status) {
    var s = U.STATUS[status] || [status, 'b-gray', ''];
    return '<span class="badge ' + s[1] + '">' + s[2] + ' ' + esc(s[0]) + '</span>';
  }

  /** Ce que dit une ligne : son choix ; sans choix, le marché écrit à la main (« Premier break : Martin ») ; sinon le match. */
  function nom(s) { return s.pick || (s.market !== 'Autre marché' && s.market) || s.event || ''; }
  function title(b) {
    var sels = b.selections || [];
    if (sels.length > 1) return 'Combiné · ' + sels.length + ' lignes';
    return nom(sels[0] || {}) || 'Pari';
  }
  function sub(b) {
    var sels = b.selections || [], parts = [];
    if (sels.length > 1) parts.push(sels.map(nom).filter(Boolean).join(' + '));
    else {
      var s = sels[0] || {};
      if (s.mu) parts.push(s.mu.pa + ' – ' + s.mu.pb);
      else if (s.event && s.event !== s.pick) parts.push(s.event);
      // « 6 matchs de Ligue 2 (2/01) » dit tout : ni le marché, ni la compétition en plus. Reconnu à ses mots : la page publique
      // n'a ni le marché structuré, ni js/precis.js.
      if (BK.Sports.matchs(s.event) && /^Total de \S+ sur \d+ matchs$/.test(s.market || '') && parts.length && (!b.competition || parts[0].indexOf(b.competition) !== -1)) return parts[0];
      // « Dembélé buteur », « Sinner » : le pari dit déjà son marché.
      if (s.market && s.market !== nom(s) && !(s.mk && (s.mk.type === 'winner' || BK.Markets.surJoueur(s.mk)))) parts.push(s.market);
    }
    if (b.competition) parts.push(b.competition);
    return parts.join(' · ');
  }

  function av(x, taille) {
    var c = COUL[x.couleur] || COUL[7];
    return '<span class="av' + (taille ? ' ' + taille : '') + '" style="--c:' + c[0] + '" aria-hidden="true">' + esc((Array.from(x.ini || x.pseudo || '?')[0] || '?').toUpperCase()) + '</span>';
  }
  /** 1,5 → « 1,5 u » ; signe : « +0,85 u ». Deux décimales seulement s'il le faut. */
  function un(v, signe) {
    var r = Math.round((+v || 0) * 100) / 100, a = Math.abs(r);
    var t = a.toFixed(a % 1 === 0 ? 0 : Math.round(a * 100) % 10 ? 2 : 1).replace('.', ',') + NB + 'u';
    return (signe ? (r > 0 ? '+' : r < 0 ? '−' : '') : '') + t;
  }
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  function nomMois(ym) { return MOIS[+String(ym || '').slice(5, 7) - 1] || ''; }
  function semaine(jour) { return JOURS[new Date(jour + 'T12:00:00Z').getUTCDay()]; }
  function ilya(iso) {
    var t = Date.parse(iso || ''), s = (Date.now() - t) / 1000;
    if (!isFinite(t)) return '';
    if (s < 60) return 'à l\'instant';
    if (s < 3600) return 'il y a ' + Math.floor(s / 60) + NB + 'min';
    var j = U.dayDiff(U.today(t), U.today());
    if (j < 1 || s < 6 * 3600) return 'il y a ' + Math.floor(s / 3600) + NB + 'h';
    return j === 1 ? 'hier' : j < 7 ? semaine(U.today(t)) : U.fdate(U.today(t));
  }
  /** Quand se joue ce pari : « demain 21:00 », « samedi », « 12 déc. ». */
  function coup(c) {
    var d = c.sel.map(function (s) { return s.debut; }).filter(function (x) { return x > 0; }), jour = c.jour, h = '';
    if (d.length) { var q = U.paris(Math.min.apply(null, d)); jour = q.jour; h = ' ' + q.heure; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(jour || ''))) return '';
    var n = U.dayDiff(U.today(), jour);
    return (n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : n === -1 ? 'hier' : n > 1 && n < 7 ? semaine(jour) : U.fdate(jour)) + h;
  }

  /* ── La carte d'un pari ─────────────────────────────────────────────── */
  function moment(c) {
    if (c.live) return '<span class="avant ap" title="Pari pris pendant le match">En direct</span>';
    if (c.quand === 'avant') return '<span class="avant" title="Enregistré avant le début, et pas modifié depuis">' + ico('check') + 'Avant match</span>';
    if (c.quand === 'relie') return '<span class="avant ap" title="Enregistré avant le début, écrit à la main ; son match a été ajouté au pari ensuite">Match ajouté après le début</span>';
    if (c.quand === 'modifie') return '<span class="avant ap" title="Le pari a changé après le début du match">Modifié après le début</span>';
    if (c.quand === 'apres') return '<span class="avant ap" title="Enregistré une fois le match commencé">Noté après le début</span>';
    return '';
  }
  function cote(v) { return v > 1 ? '@' + U.odds(v) : ''; }
  function euros(v, c, signe) { return signe ? U.signMoney(v, c.eur.cur) : U.money(v, c.eur.cur, v % 1 ? 2 : 0); }
  /** À droite du pari : cote et mise en attente ; ensuite, ce qu'il a rapporté. */
  function droite(c) {
    var e = c.eur || {};
    if (c.st === 'pending') {
      return (c.cote > 1 ? '<span>' + cote(c.cote) + '</span>' : '') + (c.mise > 0 ? '<small>' + un(c.mise) + (c.fb ? ' offerte' : '') + '</small>' : '') + (e.mise > 0 ? '<small>' + euros(e.mise, c) + '</small>' : '');
    }
    return (c.gain != null ? '<span class="' + U.cls(c.gain) + '">' + un(c.gain, true) + '</span>' : '') +
      (e.gain != null ? (c.gain != null ? '<small>' + euros(e.gain, c, true) + '</small>' : '<span class="' + U.cls(e.gain) + '">' + euros(e.gain, c, true) + '</span>') : '') + badge(c.st);
  }
  function lignes(c) {
    if (c.sel.length < 2) return '';
    var n = c.sel.length > 5 ? 4 : c.sel.length;
    return '<ul class="pt-l">' + c.sel.slice(0, n).map(function (s) {
      var r = { won: ['✓', 'pos', 'gagné'], lost: ['✗', 'neg', 'perdu'], void: ['↩', 'flat', 'remboursé'] }[s.result];
      return '<li><span aria-hidden="true">' + BK.Sports.icon(BK.Sports.canon(s.sport) || 'Autre') + '</span><span><b>' + esc(nom(s) || 'Pari') + '</b>' + (s.event && s.event !== nom(s) ? ' <small>' + esc(s.event) + '</small>' : '') + '</span>' +
        (r ? '<i class="' + r[1] + '" role="img" aria-label="' + r[2] + '">' + r[0] + '</i>' : s.odds > 1 ? '<em>' + U.odds(s.odds) + '</em>' : '') + '</li>';
    }).join('') + (n < c.sel.length ? '<li class="dim">et ' + (c.sel.length - n) + ' autres lignes</li>' : '') + '</ul>';
  }
  function titreDe(c) { return title({ selections: c.sel }); }
  function corpsPari(c) {
    var combi = c.sel.length > 1, regle = c.st !== 'pending';
    var bas = [combi ? c.comp : sub({ selections: c.sel, competition: c.comp }), coup(c), regle ? [cote(c.cote), c.mise > 0 ? un(c.mise) : ''].filter(Boolean).join(', ') : '', c.book || ''].filter(Boolean);
    return '<div class="pt-b"><span class="flag" aria-hidden="true">' + (combi && c.sport === BK.Sports.MULTI ? '🧩' : BK.Sports.icon(BK.Sports.canon(c.sport) || 'Autre')) + '</span>' +
      '<div><b>' + esc(titreDe(c)) + '</b><small>' + esc(bas.join(' · ')) + '</small></div><div class="pt-r">' + droite(c) + '</div>' + lignes(c) + '</div>';
  }
  /** pts : le gain cumulé après chaque pari, en unités ; dit : ce que la courbe montre (lecteurs d'écran). */
  function courbe(pts, dit) {
    pts = [0].concat(pts);
    var W = 320, H = 120, g = 4, d = 58, h = 10, b = 12, mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts);
    var X = function (i) { return g + i / (pts.length - 1) * (W - g - d); }, Y = function (v) { return h + (mx - v) / (mx - mn || 1) * (H - h - b); };
    var l = pts.map(function (v, i) { return X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }).join(' L'), f = pts[pts.length - 1], c = f < 0 ? '#f87171' : '#4ade80', y0 = Y(0).toFixed(1), xf = X(pts.length - 1);
    return '<svg class="courbe" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (dit || 'Gains en unités, pari après pari') + '\u00a0: ' + un(f, true) + '"><defs><linearGradient id="ptc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".26"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="M' + X(0) + ' ' + y0 + 'H' + (W - d) + '" stroke="rgba(255,255,255,.16)" stroke-width="1"/><path d="M' + l + ' L' + xf.toFixed(1) + ' ' + y0 + ' L' + X(0) + ' ' + y0 + 'Z" fill="url(#ptc)"/>' +
      '<path d="M' + l + '" fill="none" stroke="' + c + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + xf.toFixed(1) + '" cy="' + Y(f).toFixed(1) + '" r="4.5" fill="' + c + '" stroke="#121217" stroke-width="2"/>' +
      '<text x="' + (W - d + 9) + '" y="' + (Y(f) + 4).toFixed(1) + '" fill="#f2f2f4" font-size="12.5" font-weight="800">' + un(f, true) + '</text></svg>';
  }

  BK.Cartes = { COUL: COUL, ico: ico, badge: badge, nom: nom, title: title, sub: sub, av: av, un: un, semaine: semaine, nomMois: nomMois, ilya: ilya, coup: coup, cote: cote, moment: moment, corps: corpsPari, titreDe: titreDe, courbe: courbe };
})(window.BK = window.BK || {});
