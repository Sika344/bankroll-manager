/* ═══════════════════════════════════════════════════════════════════════
   Bankroll Manager — le style de jeu des joueurs de tennis (BK.Styles)

   « Contre quel style de joueur est-ce que je gagne ? » Il faut savoir qui
   joue comment. Trois sources, dans cet ordre :
     1. ce que tu en dis, une fois par joueur : tous tes paris sur lui sont
        rangés, ceux d'avant comme ceux d'après (une fiche « joueur », gardée
        avec la black list, js/store.js) ;
     2. ce que MatchUp en dit, sur un pari relié à son programme (sel.mu.arch,
        MatchUp Premium), ramené aux onze styles d'ici ;
     3. rien : « Style inconnu ». Jamais deviné.
   Un adversaire sans nom (« Sinner gagne ») garde son style sur la ligne du
   pari (sel.styles), puisqu'aucune fiche ne peut le porter.

   Lu par js/stats.js (découpages styleAdv et styleJoue ; ditAdv et ditJoue
   n'ont rien de MatchUp : pour ce qui sort du site), js/form.js et js/prog.js
   (les deux menus du ticket), js/fiche.js, js/profil.js et js/ui.js.
   ═══════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, esc = U.esc, NB = '\u00a0';
  function S() { return BK.Store; }
  function M() { return BK.Markets; }
  function pl(n, un) { return n + NB + un + (n > 1 ? 's' : ''); }

  /* Ce que chaque style veut dire, pour choisir sans hésiter. */
  var CLAIR = {
    service: 'Beaucoup de points gratuits au service, peu de breaks dans ses matchs.',
    puissance: 'Frappe fort et à plat pour finir le point vite.',
    lift: 'Des balles qui giclent haut et font reculer l\'autre.',
    contre: 'Laisse venir, puis punit dès que l\'autre s\'expose.',
    retour: 'Met la pression dès le retour, prend souvent le service adverse.',
    defense: 'Remet tout et use l\'autre dans de longs échanges.',
    solide: 'Peu de fautes, sans arme qui fait vraiment la différence.',
    complet: 'Fort partout : service, fond de court, défense, volée.',
    terrien: 'Bien meilleur sur terre battue qu\'ailleurs.',
    volee: 'Monte au filet derrière son service.',
    irregulier: 'Capable de tout, du coup gagnant à la faute.'
  };
  function nom(k) { return Object.prototype.hasOwnProperty.call(U.STYLES, k) ? U.STYLES[k] : ''; }
  /** Ce libellé est-il un style (et non « Style inconnu », « Marché sans côté »…) ? */
  function est(libelle) { return Object.keys(U.STYLES).some(function (k) { return U.STYLES[k] === libelle; }); }

  /* Les styles de MatchUp (« Solide Offensif Retourneur », « Murailleuse Défensive »…), du mot le plus précis au plus large. */
  var MATCHUP = [[/volley/, 'volee'], [/irregul/, 'irregulier'], [/terrien/, 'terrien'], [/elite/, 'complet'], [/retourn/, 'retour'], [/server|serveu/, 'service'],
    [/counter|contre/, 'contre'], [/defensi|muraill/, 'defense'], [/\blift/, 'lift'], [/attaquant|power/, 'puissance'], [/solide|polyvalent/, 'solide']];
  var lus = {};
  /** Un style de MatchUp → sa clé ici, ou null. */
  function famille(arch) {
    var t = String(arch == null ? '' : arch), n;
    if (!t) return null;
    if (!Object.prototype.hasOwnProperty.call(lus, t)) { n = U.normName(t); lus[t] = (MATCHUP.filter(function (x) { return x[0].test(n); })[0] || [])[1] || null; }
    return lus[t];
  }

  /* ── Qui joue ─────────────────────────────────────────────────────────── */
  function estTennis(sel, bet) { return !!sel && (!!sel.mu || BK.Sports.ofSel(sel, bet || {}) === 'Tennis'); }
  /** Un nom de joueur ; '' pour une paire de double. */
  function net(n) { n = String(n == null ? '' : n).replace(/\s+/g, ' ').trim(); return /[\/&]/.test(n) ? '' : n; }
  /** Les deux joueurs d'une ligne, '' pour celui qu'on ne connaît pas (« Sinner » tout seul). */
  function noms(sel) {
    var c = BK.Settle.campsOf(sel) || [sel.event && M().seul(sel.mk, 'Tennis') ? sel.event : '', ''];
    return [net(c[0]), net(c[1])];
  }
  var memo = null;
  /**
   * Ce qu'on sait de chaque joueur : dit (ses fiches, la dernière compte) et mu
   * (ce que MatchUp a dit de lui sur un pari relié). Les écritures d'un même
   * nom sont réunies : « Sinner », « J. Sinner », « Sinner Jannik ».
   */
  function table() {
    var st = S().state, b = st.bets || [], m = st.mvts || [];
    if (memo && memo.b === b && memo.nb === b.length && memo.m === m && memo.nm === m.length) return memo;
    var f = S().fiches('joueur').slice().sort(function (x, y) { return String(x.updatedAt || '').localeCompare(String(y.updatedAt || '')); });
    var l = f.map(function (x) { return x.nom; }), arch = [];
    b.forEach(function (bet) {
      (bet.selections || []).forEach(function (s) {
        if (!estTennis(s, bet)) return;
        noms(s).forEach(function (n, i) {
          if (!n) return;
          l.push(n);
          var a = s.mu && s.mu.arch && famille(s.mu.arch[i]);
          if (a) arch.push([n, a]);
        });
      });
    });
    var ids = M().nomsJoueurs(l), uns = {};
    Object.keys(ids).forEach(function (c) { uns[ids[c].k] = ids[c].k.split(' '); });
    var t = { b: b, nb: b.length, m: m, nm: m.length, ids: ids, uns: uns, dit: {}, mu: {} };
    f.forEach(function (x) { t.dit[cle(x.nom, t)] = x; });
    arch.forEach(function (x) { t.mu[cle(x[0], t)] = x[1]; });
    return memo = t;
  }
  /** La clé d'un joueur. Une écriture jamais vue rejoint le seul joueur possible ; deux possibles, elle reste à part. */
  function cle(n, t) {
    t = t || table();
    var c = M().cleJoueur(n);
    if (t.ids[c]) return t.ids[c].k;
    var mots = c.split(' '), l = Object.keys(t.uns).filter(function (k) { return M().abrege(mots, t.uns[k]) || M().abrege(t.uns[k], mots); });
    return l.length === 1 ? l[0] : c;
  }
  /** Le style d'un joueur : {k, toi : tu l'as dit}, ou null. Celui que MatchUp lui a donné sur un autre pari : avec MatchUp Premium seulement. */
  function du(n) {
    n = net(n);
    if (!n) return null;
    var t = table(), k = cle(n, t), f = t.dit[k];
    if (f && f.style) return { k: f.style, toi: true };
    return t.mu[k] && BK.Caps && BK.Caps.mu ? { k: t.mu[k], toi: false } : null;
  }
  /** Les styles des deux joueurs d'une ligne : [{k, toi} ou null, {k, toi} ou null]. */
  function lire(sel) {
    var n = noms(sel);
    return [0, 1].map(function (i) {
      var t = table(), f = n[i] ? t.dit[cle(n[i], t)] : null, a;
      if (f && f.style) return { k: f.style, toi: true };
      if (!f && sel.styles && sel.styles[i]) return { k: sel.styles[i], toi: true };
      a = sel.mu && sel.mu.arch && famille(sel.mu.arch[i]);
      return a ? { k: a, toi: false } : du(n[i]);
    });
  }
  /** Leurs clés. dit : seulement ce que tu as dit toi-même. */
  function ligne(sel, dit) { return lire(sel).map(function (x) { return x && (x.toi || !dit) ? x.k : null; }); }

  /** Note le style de ces joueurs : [{nom, style (null : non précisé)}]. Rien n'est écrit si rien ne change. */
  function noter(l) {
    l.forEach(function (x) {
      var n = net(x.nom), f = n && table().dit[cle(n)], s = nom(x.style) ? x.style : null;
      if (!n || (f ? f.style === s : !s)) return;
      S().saveFiche({ id: f ? f.id : null, type: 'joueur', nom: f ? f.nom : n, style: s });
    });
  }
  /** Lignes d'un formulaire : les styles choisis pour un joueur qui a un nom, à noter sur lui ; les autres restent sur la ligne. */
  function prendre(sels) {
    var out = [];
    sels.forEach(function (s) {
      if (!s.styles) return;
      var n = estTennis(s) ? noms(s) : null, reste = [null, null];
      if (n) s.styles.forEach(function (k, i) { if (k && n[i]) out.push({ nom: n[i], style: k }); else if (k) reste[i] = k; });
      if (reste[0] || reste[1]) s.styles = reste; else delete s.styles;
    });
    return out;
  }
  /** Les joueurs de ces paris, du plus joué au moins joué : [{nom, n : paris, su : {k, toi} ou null, mu : style MatchUp ou null}]. */
  function joueurs(bets) {
    var t = table(), g = {}, premium = BK.Caps && BK.Caps.mu;
    (bets || S().state.bets).forEach(function (b) {
      var vus = {};
      (b.selections || []).forEach(function (s) {
        if (!estTennis(s, b)) return;
        noms(s).forEach(function (n) {
          var k = n && cle(n, t);
          if (!k || vus[k]) return;
          vus[k] = 1;
          (g[k] = g[k] || { nom: (t.ids[k] || {}).nom || n, k: k, n: 0, mu: premium && t.mu[k] || null }).n++;
        });
      });
    });
    return Object.keys(g).map(function (k) {
      var x = g[k], f = t.dit[k];
      x.su = f && f.style ? { k: f.style, toi: true } : x.mu ? { k: x.mu, toi: false } : null;
      return x;
    }).sort(function (a, b) { return b.n - a.n || a.nom.localeCompare(b.nom); });
  }

  /* ── Les menus ────────────────────────────────────────────────────────── */
  function ico(n) { return BK.UI.ico(n); }
  /** « de Sinner », « d'Alcaraz ». */
  function de(n) { return (/^[aeiouyéèêàâîôœ]/i.test(n) ? 'd\'' : 'de ') + n; }
  /** Le nom de famille, pour une étiquette courte : « Jannik Sinner » → « Sinner », « Ruud C. » → « Ruud ». */
  function court(n) {
    var m = String(n).split(' ');
    if (m.length < 2) return n;
    return /^.\.?$/.test(m[m.length - 1]) ? m.slice(0, -1).join(' ') : m.slice(1).join(' ');
  }
  function options(choix) {
    return Object.keys(U.STYLES).map(function (k) { return '<option value="' + k + '"' + (choix === k ? ' selected' : '') + '>' + esc(U.STYLES[k]) + '</option>'; }).join('');
  }
  /** Étiquette et style déjà connu d'un menu du ticket. c : les noms affichés (« Sinner », « L'adversaire », « Joueur 1 »). */
  function entete(sel, c, i) {
    var n = noms(sel)[i], su = n ? du(n) : null;
    return { titre: 'Style ' + (n ? de(court(n)) : /^Joueur \d$/.test(c[i]) ? 'du joueur ' + c[i].slice(7) : i ? 'de l\'adversaire' : 'du joueur'),
      auto: su ? nom(su.k) : 'Non précisé', em: su ? (su.toi ? ' · déjà noté' : ' · MatchUp') : '' };
  }
  /** Les deux menus d'une ligne de ticket. Un style que MatchUp donne avec le match ne se demande pas. */
  function champs(sel, c) {
    var st = sel.styles || [], mu = sel.mu && sel.mu.arch;
    return [0, 1].map(function (i) {
      if (mu && famille(mu[i])) return '';
      var e = entete(sel, c, i);
      return '<label class="f"><span><span data-z="style' + i + '">' + esc(e.titre) + '</span><em data-auto="style' + i + '">' + (st[i] ? '' : e.em) + '</em></span>' +
        '<select data-f="style' + i + '"><option value="">' + esc(e.auto) + '</option>' + options(st[i]) + '</select></label>';
    }).join('');
  }
  /** L'affiche vient d'être retapée : les étiquettes et les styles déjà connus suivent. */
  function relire(row, sel, c) {
    [0, 1].forEach(function (i) {
      var x = row.querySelector('[data-f=style' + i + ']');
      if (!x) return;
      var e = entete(sel, c, i);
      x.options[0].textContent = e.auto;
      row.querySelector('[data-z=style' + i + ']').textContent = e.titre;
      row.querySelector('[data-auto=style' + i + ']').textContent = x.value ? '' : e.em;
    });
  }
  /** Le menu d'un joueur qui s'enregistre tout seul (fenêtre des styles, détail d'un pari). */
  function menu(x) {
    return '<select data-f="joueur" data-nom="' + esc(x.nom) + '" aria-label="Style ' + esc(de(x.nom)) + '"><option value="">' + (x.mu ? esc(nom(x.mu)) + ' (MatchUp)' : 'Non précisé') + '</option>' +
      options(x.su && x.su.toi ? x.su.k : '') + '</select>';
  }
  /** Détail d'un pari : les deux joueurs et leur style, à dire ou à corriger d'un geste. '' quand MatchUp les donne déjà. */
  function detail(b) {
    var vus = {}, l = [];
    (b.selections || []).forEach(function (s) {
      if (!estTennis(s, b)) return;
      var su = lire(s);
      noms(s).forEach(function (n, i) {
        if (!n || vus[n] || (s.mu && s.mu.arch && famille(s.mu.arch[i]) && !(su[i] && su[i].toi))) return;
        vus[n] = 1; l.push({ nom: n, su: su[i], mu: su[i] && !su[i].toi ? su[i].k : null });
      });
    });
    if (!l.length) return '';
    if (!S().canWrite()) {
      l = l.filter(function (x) { return x.su; });
      return l.length ? '<div class="leg-ctx">' + l.map(function (x) { return '<span class="chip">' + esc(court(x.nom) + ' : ' + nom(x.su.k).toLowerCase()) + '</span>'; }).join('') + '</div>' : '';
    }
    return '<div class="fp-q"><h4>Style de jeu</h4><div class="stj-l">' + l.map(function (x) { return '<label class="stj"><span><b>' + esc(x.nom) + '</b></span>' + menu(x) + '</label>'; }).join('') + '</div></div>';
  }

  /* ── « Le style de tes joueurs » ──────────────────────────────────────── */
  var LIM = 12;
  function rang(x) { return '<label class="stj"><span><b>' + esc(x.nom) + '</b><em>' + pl(x.n, 'pari') + '<i data-z="ok" role="status"></i></em></span>' + menu(x) + '</label>'; }
  function liste(l, tout) {
    var n = tout ? l.length : LIM;
    return '<div class="stj-l">' + l.slice(0, n).map(rang).join('') + '</div>' +
      (l.length > n ? '<button type="button" class="btn btn-sm btn-ghost" data-act="styles-tout">Voir les ' + (l.length - n) + ' autres</button>' : '');
  }
  function clair() {
    return '<details class="more"><summary>C\'est quoi, ces styles' + NB + '?</summary><dl class="stj-d">' + Object.keys(CLAIR).map(function (k) { return '<div><dt>' + esc(nom(k)) + '</dt><dd>' + esc(CLAIR[k]) + '</dd></div>'; }).join('') + '</dl></details>';
  }
  /** Avec MatchUp Premium, rien à remplir : dit une fois, là où on remplit. */
  function auto() {
    return BK.Caps && BK.Caps.mu ? '' : '<p class="hint">Avec <a href="' + esc(BK.CONF.LINKS.premium) + '" target="_blank" rel="noopener">MatchUp Premium</a>, le style des joueurs se remplit tout seul quand tu choisis le match.</p>';
  }
  function ouvrir(tout) {
    var l = joueurs(), sans = l.filter(function (x) { return !x.su; }), avec = l.filter(function (x) { return x.su; });
    BK.UI.modal('Le style de tes joueurs', '<div class="rx">' +
      '<p class="hint rx-i">Choisis-le une fois\u00a0: il vaut pour tous tes paris sur ce joueur, les anciens comme les prochains.</p>' + clair() +
      (sans.length ? '<div class="stj-b"><h4>Sans style · ' + sans.length + '</h4>' + liste(sans, tout) + '</div>' : '<div class="emptyline">' + (l.length ? 'Tous tes joueurs ont leur style ✓' : 'Ajoute un pari de tennis : ses joueurs apparaîtront ici.') + '</div>') +
      (avec.length ? '<details class="more"' + (sans.length ? '' : ' open') + '><summary>Déjà connus<em> · ' + avec.length + '</em></summary>' + liste(avec, true) + '</details>' : '') + (sans.length ? auto() : '') + '</div>');
  }
  /** Sous un découpage par style : ce qu'il reste à dire, et où. '' dans l'exemple, ou sans pari de tennis. */
  function invite() {
    if (!S().canWrite()) return '';
    var l = joueurs(), sans = l.filter(function (x) { return !x.su; }).length;
    if (!l.length) return '';
    return '<div class="stj-i"><p>' + (sans ? '<b>' + pl(sans, 'joueur') + ' sans style.</b> Choisis-le une fois par joueur\u00a0: tous tes paris sur lui se classent, même les anciens.' : 'Tous tes joueurs ont leur style ✓') + '</p>' +
      '<button type="button" class="btn btn-sm' + (sans ? ' btn-primary' : ' btn-ghost') + '" data-act="styles">' + ico('tennis') + (sans ? 'Choisir leur style' : 'Voir ou corriger') + '</button></div>';
  }

  function onClick(b) {
    if (b.dataset.act !== 'styles' && b.dataset.act !== 'styles-tout') return false;
    ouvrir(b.dataset.act === 'styles-tout');
    return true;
  }
  function onChange(e) {
    var x = e.target;
    if (!x || !x.matches || !x.matches('select[data-f=joueur]')) return false;
    var n = x.dataset.nom, k = x.value;
    try { noter([{ nom: n, style: k || null }]); } catch (err) { BK.UI.toast(err.message || 'Enregistrement impossible', 'err'); return true; }
    // Dans la liste, la confirmation reste sur la ligne : dix joueurs remplis d'affilée ne font pas dix messages.
    var z = x.closest('.stj').querySelector('[data-z=ok]');
    if (z) z.textContent = k ? ' · noté ✓' : ' · effacé';
    else BK.UI.toast(k ? n + ' : ' + nom(k).toLowerCase() + ' ✓' : 'Style ' + de(n) + ' effacé', 'ok');
    return true;
  }

  // Un pari, une fiche ou un compte qui change : ce qu'on savait des joueurs est à relire.
  S().on(function () { memo = null; });

  BK.Styles = { nom: nom, est: est, famille: famille, du: du, lire: lire, ligne: ligne, noms: noms, noter: noter, prendre: prendre, joueurs: joueurs, champs: champs, relire: relire, detail: detail,
    invite: invite, auto: auto, ouvrir: ouvrir, onClick: onClick, onChange: onChange };
})(window.BK = window.BK || {});
