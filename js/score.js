/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — règlement par le score (BK.Score)

   Tous sports, pour tout le monde : on tape le résultat d'un match (« 2-1 »,
   « 6-4 3-6 7-5 », ou qui a gagné un combat) et TOUS les paris en attente
   sur ce match sont réglés d'un coup : simples, lignes de combinés, match
   saisi à l'envers dans un autre pari. Paris sur un joueur : le score ne dit
   pas qui a marqué, une question par joueur (« Dembélé a marqué ? »).
   Aperçu avant de valider ; rien n'est écrit sans « Régler ». Le calcul est
   celui de BK.Settle.byScore et byPlayer (essayé à part,
   tests/unitaires.js) ; ce fichier n'est que la fenêtre.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, esc = U.esc;
  function SP() { return BK.Sports; }
  function SE() { return BK.Settle; }
  function M() { return BK.Markets; }
  function cur() { return (BK.Store.state.settings || {}).currency; }

  /** La ligne peut-elle se régler d'ici ? Marché que le score ou un joueur décide, et deux camps connus. */
  function reglable(sel, bet) {
    if (!sel || (sel.result && sel.result !== 'pending')) return false;
    // Match MatchUp : il se règle tout seul. Rien au bout de deux jours : on peut taper son score.
    if (sel.mu && BK.Caps && BK.Caps.autoSettle && !SE().tarde(sel)) return false;
    if (!SE().campsOf(sel)) return false;
    return !!(sel.mk && sel.mk.type !== 'other' && M().valid(sel.mk) && !M().horsScore(sel.mk));
  }
  function aRegler(bet) {
    return !!bet && bet.status === 'pending' && (bet.selections || []).some(function (s) { return reglable(s, bet); });
  }
  /** Ce que ce pari attend : le score du match, ou seulement ce qu'a fait un joueur. */
  function attendScore(bet) {
    return (bet.selections || []).some(function (s) { return reglable(s, bet) && !M().surJoueur(s.mk); });
  }

  /** Matchs à régler, un par affiche (à l'endroit ou à l'envers), le plus ancien d'abord :
   *  { …, score: un pari attend le score, qs: les marchés « joueur », un par question }. */
  function matchs(bets) {
    var out = [];
    (bets || []).forEach(function (bet) {
      if (!bet || bet.status !== 'pending') return;
      (bet.selections || []).forEach(function (s) {
        if (!reglable(s, bet)) return;
        var deja = out.find(function (m) { return SE().memeMatch(m, s, bet); });
        if (!deja) {
          var c = SE().campsOf(s);
          deja = { sport: SP().ofSel(s, bet), a: c[0], b: c[1], day: SE().jourOf(s, bet), comp: s.comp || bet.competition || '', n: 0, score: false, qs: [] };
          out.push(deja);
        }
        deja.n++;
        if (!M().surJoueur(s.mk)) deja.score = true;
        else if (!deja.qs.some(function (q) { return SE().memeQuestion(q, s.mk); })) deja.qs.push(s.mk);
      });
    });
    return out.sort(function (x, y) { return String(x.day || '').localeCompare(String(y.day || '')); });
  }

  /** Matchs déjà joués (jour passé ou aujourd'hui) : pour « Saisir les scores ». */
  function joues(bets) {
    var t = U.today();
    return matchs(bets).filter(function (m) { return !m.day || m.day <= t; });
  }

  /** Une ligne « Vainqueur » sur ce match, dans n'importe quel pari ? (égalité → prolongation) */
  function marcheVainqueur(m) {
    return BK.Store.state.bets.some(function (bet) {
      return bet.status === 'pending' && (bet.selections || []).some(function (s) {
        return s.mk && s.mk.type === 'winner' && reglable(s, bet) && SE().memeMatch(m, s, bet);
      });
    });
  }

  /** Ce que veut dire le score demandé, sport par sport. */
  function quelScore(I) {
    if (I.kind === 'points') return I.name === 'Autre' ? 'Score final' : 'Score final, prolongations comprises';
    if (I.kind === 'sets') return 'Score en ' + I.unit[1] + ' (ex. ' + (I.name === 'Snooker' ? '10-7' : I.name === 'eSport' ? '2-1' : '3-1') + ')';
    if (I.name === 'Hockey') return 'Score à la fin du temps réglementaire (60 min), sans prolongation ni tirs au but';
    if (I.name === 'Football') return 'Score à la fin du temps réglementaire (90 min et arrêts de jeu), sans les prolongations';
    return 'Score à la fin du temps réglementaire, sans prolongation';
  }

  /** « Dembélé a marqué ? » Oui, Non ; « Wembanyama : combien de points ? » un nombre ; ou pas joué. */
  function questionHTML(mk, j) {
    var q = esc(M().question(mk));
    var bt = function (v, t) { return '<button type="button" class="chip-b" data-v="' + v + '" aria-pressed="false">' + t + '</button>'; };
    return '<div class="sc-q" data-q="' + j + '" role="group" aria-label="' + q + '"><div class="sc-qt">' + q + '</div><div class="sc-duel">' +
      (M().JOUEUR[mk.type].unite ? '<label class="sc-t sc-n"><input data-f="n" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="' + q + '"></label>' : bt('oui', 'Oui') + bt('non', 'Non')) +
      bt('absent', M().JOUEUR[mk.type].absent || 'N\'a pas joué') + '</div></div>';
  }

  function rowHTML(m, i) {
    var I = SP().info(m.sport), k = I.kind, A = esc(m.a), B = esc(m.b), champs;
    var meta = [m.comp, m.day ? U.fdate(m.day) : '', m.n > 1 ? m.n + ' lignes à régler' : ''].filter(Boolean).join(' · ');
    if (!m.score) champs = '';
    else if (k === 'duel') {
      var bt = function (w, t) { return '<button type="button" class="chip-b" data-w="' + w + '" aria-pressed="false">' + t + '</button>'; };
      champs = '<div class="sc-duel" role="group" aria-label="Résultat">' + bt('A', A + ' gagne') + bt('X', 'Nul') + bt('B', B + ' gagne') + '</div>';
    } else if (k === 'tennis') {
      var ar = function (w, t) { return '<button type="button" class="chip-b" data-ab="' + w + '" aria-pressed="false">' + t + '</button>'; };
      champs = '<label class="f"><span>Score, set par set (' + A + ' d\'abord)</span><input data-f="sets" placeholder="6-4 3-6 7-5" autocomplete="off" spellcheck="false"></label>' +
        '<div class="sc-ab" hidden role="group" aria-label="Qui a abandonné ?"><div class="sc-qt">Match pas fini : qui a abandonné ?</div><div class="sc-duel">' + ar('A', A) + ar('B', B) + '</div></div>';
    } else {
      champs = '<div class="sc-row">' +
        '<label class="sc-t"><span>' + A + '</span><input data-f="a" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="Score de ' + A + '"></label>' +
        '<span class="sc-dash" aria-hidden="true">–</span>' +
        '<label class="sc-t"><span>' + B + '</span><input data-f="b" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="Score de ' + B + '"></label>' +
        '</div><div class="hintline">' + esc(quelScore(I)) + '</div>' +
        (k === 'buts' && (I.ot || marcheVainqueur(m))
          ? '<label class="f sc-ot" hidden><span>Égalité : vainqueur ' + (I.ot ? 'après prolongation ou tirs au but' : 'après prolongation') + '</span>' +
            '<select data-f="ot"><option value="">Pas encore connu</option><option value="A">' + A + '</option><option value="B">' + B + '</option></select></label>'
          : '');
    }
    return '<div class="sc-m" data-i="' + i + '">' +
      '<div class="sc-h"><span class="flag">' + I.icon + '</span><b>' + A + '</b><span class="vs">–</span><b>' + B + '</b></div>' +
      (meta ? '<div class="tmeta">' + esc(meta) + '</div>' : '') + champs + m.qs.map(questionHTML).join('') +
      (m.qs.length ? '<div class="hintline">Pas entré en jeu : la plupart des bookmakers remboursent.</div>' : '') +
      '<div class="sc-prev" data-z="prev"></div></div>';
  }

  /** Résultat saisi pour un match : undefined (rien), null (illisible) ou r (vu de m.a). */
  function lire(m, row) {
    var k = SP().kind(m.sport);
    var v = function (n) { var x = row.querySelector('[data-f="' + n + '"]'); return x ? String(x.value || '').trim() : ''; };
    if (k === 'duel') return row.dataset.w ? { winner: row.dataset.w } : undefined;
    if (k === 'tennis') {
      var t = v('sets');
      if (!t) return undefined;
      var sc = SE().parseScore(t);
      if (!sc.sets.length) return null;
      // Match arrêté : celui qui continue passe, et la règle du bookmaker de chaque pari décide (js/abandon.js).
      if (!sc.complete && /^[AB]$/.test(row.dataset.ab || '')) { sc.ret = !sc.def; sc.passe = row.dataset.ab === 'A' ? 'B' : 'A'; }
      return sc;
    }
    var a = v('a'), b = v('b');
    if (!a && !b) return undefined;
    if (!/^\d{1,3}$/.test(a) || !/^\d{1,3}$/.test(b)) return a && b ? null : undefined;
    var r = { a: +a, b: +b };
    if (r.a === r.b) { var ot = v('ot'); if (ot === 'A' || ot === 'B') r.ot = ot; }
    return r;
  }

  /** Réponse à la question sur un joueur : undefined (rien), null (illisible) ou {absent} | {oui} | {n}. */
  function lireReponse(mk, z) {
    if (z.dataset.v === 'absent') return { absent: true };
    if (!M().JOUEUR[mk.type].unite) return z.dataset.v ? { oui: z.dataset.v === 'oui' } : undefined;
    var t = z.querySelector('[data-f=n]').value.replace(/\s/g, '').replace(/[−–]/, '-');
    return !t ? undefined : /^-?\d{1,3}$/.test(t) ? { n: +t } : null;
  }

  /**
   * Ce que donneraient les résultats saisis, sur TOUS les paris en attente :
   * [{cible, r}] (score) ou [{cible, q, v}] (question sur un joueur, réponse).
   * Plusieurs matchs d'un même combiné : les passes s'enchaînent sur une
   * copie (le pari reste « en attente » entre deux passes, sa dernière
   * agrégation fait foi). [{id, patch, bet}] ; rien n'est écrit.
   */
  function simuler(entrees, now) {
    now = now || Date.now();
    var bets = BK.Store.state.bets.slice(), patches = {}, ordre = [];
    entrees.forEach(function (e) {
      (e.q ? SE().byPlayer(bets, e.cible, e.q, e.v, now) : SE().byScore(bets, e.cible, e.r, now)).forEach(function (x) {
        if (!patches[x.id]) { patches[x.id] = {}; ordre.push(x.id); }
        Object.assign(patches[x.id], x.patch);
        bets = bets.map(function (b) { return b.id === x.id ? Object.assign({}, b, { selections: x.patch.selections }) : b; });
      });
    });
    var avant = {};
    BK.Store.state.bets.forEach(function (b) { avant[b.id] = b; });
    return ordre.map(function (id) { return { id: id, patch: patches[id], bet: avant[id] }; });
  }

  function resume(res) {
    if (!res.length) return '';
    var gain = 0, regles = 0;
    var lignes = res.map(function (x) {
      var b = x.bet, d;
      if (x.patch.status) {
        var p = BK.Stats.betProfit(Object.assign({}, b, x.patch));
        gain += p; regles++;
        d = BK.UI.badge(x.patch.status) + ' <b class="mono ' + U.cls(p) + '">' + esc(U.signMoney(p, cur())) + '</b>';
      } else {
        var sels = x.patch.selections || [];
        var revue = function (quoi) { return sels.some(function (s, k) { return s.review && s.review.reason === quoi && (b.selections[k] || {}).result === 'pending'; }); };
        var faites = sels.filter(function (s, k) { return s.result !== 'pending' && (b.selections[k] || {}).result === 'pending'; }).length;
        d = revue('manual') ? '<span class="sc-warn">à régler toi-même</span>'
          : revue('joueur') ? '<span class="sc-warn">réponds pour le joueur</span>'
          : '<span class="dim">' + faites + ' ligne' + (faites > 1 ? 's réglées' : ' réglée') + ', le reste en attente</span>';
      }
      return '<div class="sc-l"><span class="sc-lt">' + esc(BK.UI.title(b)) + '</span><span class="sc-lr">' + d + '</span></div>';
    });
    return '<div class="sc-sumh">' + res.length + ' pari' + (res.length > 1 ? 's concernés' : ' concerné') +
      (regles ? ' · <b class="mono ' + U.cls(gain) + '">' + esc(U.signMoney(gain, cur())) + '</b>' : '') + '</div>' + lignes.join('');
  }

  function build(body, liste) {
    var f = document.createElement('form');
    f.className = 'bk-form scoreform';
    f.noValidate = true;
    f.innerHTML = '<p class="hint">' + (liste.length > 1 ? 'Remplis les matchs terminés, laisse les autres vides. ' : '') +
      'Tous tes paris en attente sur ' + (liste.length > 1 ? 'ces matchs' : 'ce match') + ' sont réglés d\'un coup, lignes de combinés comprises.</p>' +
      liste.map(rowHTML).join('') +
      '<div class="sc-sum" data-z="sum" aria-live="polite"></div>' +
      '<div class="form-end"><button type="submit" class="btn btn-primary" disabled>Régler</button>' +
      '<button type="button" class="btn btn-ghost" data-act="mclose">Annuler</button></div>';
    body.appendChild(f);
    var rows = [].slice.call(f.querySelectorAll('.sc-m'));
    var sum = f.querySelector('[data-z=sum]'), go = f.querySelector('button[type=submit]');
    var dernier = [], scores = 0;

    function entrees() {
      var out = [];
      scores = 0;
      rows.forEach(function (row, i) {
        var m = liste[i], cible = { sport: m.sport, a: m.a, b: m.b, day: m.day }, prev = row.querySelector('[data-z=prev]');
        var r = m.score ? lire(m, row) : undefined, ot = row.querySelector('.sc-ot'), dit = '';
        var ab = row.querySelector('.sc-ab');
        if (ab) ab.hidden = true;
        if (ot) ot.hidden = !(r && r.a === r.b);
        if (r === null) {
          dit = '<span class="sc-warn">' + (SP().kind(m.sport) === 'tennis' ? 'Score non reconnu : écris les jeux de chaque set, « 6-4 3-6 7-5 »' : 'Score non reconnu : deux nombres, « 2 » et « 1 »') + '</span>';
        } else if (r) {
          var txt = SE().resultText(r, m.sport, m.a, m.b);
          var arrete = SP().kind(m.sport) === 'tennis' && !r.complete, attend = arrete && !r.passe;
          if (ab) ab.hidden = !arrete;
          dit = attend ? '' : '<span class="sc-ok">✓ ' + esc(arrete ? BK.Abandon.quoi(txt, r.passe === 'A' ? m.b : m.a) + ', réglé selon ton bookmaker' : txt) + '</span>';
          if (!attend) { out.push({ cible: cible, r: r }); scores++; }
        }
        m.qs.forEach(function (mk, j) {
          var v = lireReponse(mk, row.querySelector('[data-q="' + j + '"]'));
          if (v) out.push({ cible: cible, q: mk, v: v });
          if (v === undefined) return;
          dit += (dit ? '<br>' : '') + (v ? '<span class="sc-ok">✓ ' + esc(M().constat(mk, v)) + '</span>' : '<span class="sc-warn">' + esc(mk.player) + ' : écris juste un nombre, « 12 »</span>');
        });
        prev.innerHTML = dit;
      });
      return out;
    }
    function maj() {
      dernier = simuler(entrees());
      sum.innerHTML = resume(dernier);
      var n = dernier.filter(function (x) { return x.patch.status; }).length;
      go.disabled = !dernier.length;
      go.textContent = !dernier.length ? 'Régler' : n ? 'Régler ' + n + ' pari' + (n > 1 ? 's' : '') : scores ? 'Enregistrer le score' : 'Enregistrer';
    }

    f.addEventListener('input', function (e) {
      // Un nombre tapé : le joueur a joué.
      var z = e.target.closest('.sc-q');
      if (z && e.target.value) choix(z, '');
      maj();
    });
    f.addEventListener('change', maj);
    /** Réponse d'un geste à une question sur un joueur ('' : aucune). */
    function choix(z, v) {
      z.dataset.v = v;
      z.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(!!v && x.dataset.v === v)); });
    }
    f.addEventListener('click', function (e) {
      var w = e.target.closest('button[data-w]'), v = e.target.closest('button[data-v]'), q = e.target.closest('button[data-ab]');
      if (q) {
        var l = q.closest('.sc-m'), oui = l.dataset.ab !== q.dataset.ab;
        l.dataset.ab = oui ? q.dataset.ab : '';
        l.querySelectorAll('button[data-ab]').forEach(function (x) { x.setAttribute('aria-pressed', String(oui && x === q)); });
        maj();
      }
      if (v) {
        var z = v.closest('.sc-q'), n = z.querySelector('input');
        choix(z, z.dataset.v === v.dataset.v ? '' : v.dataset.v);
        if (n && z.dataset.v) n.value = '';
        maj();
      }
      if (!w) return;
      var row = w.closest('.sc-m');
      var deja = row.dataset.w === w.dataset.w;
      row.dataset.w = deja ? '' : w.dataset.w;
      row.querySelectorAll('button[data-w]').forEach(function (x) { x.setAttribute('aria-pressed', String(!deja && x === w)); });
      maj();
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      e.stopPropagation();
      maj();
      if (!dernier.length) return;
      try {
        BK.Store.applyUserPatches(dernier.map(function (x) { return { id: x.id, patch: x.patch }; }));
        var n = dernier.filter(function (x) { return x.patch.status; }).length;
        // Ce qui reste à trancher : un joueur, ou un marché libre.
        var joueur = dernier.some(function (x) { return !x.patch.status && x.patch.selections.some(function (s) { return s.review && s.review.reason === 'joueur'; }); });
        BK.UI.closeModal();
        BK.UI.toast(n ? n + ' pari' + (n > 1 ? 's réglés' : ' réglé') + (scores ? ' par le score' : '') + ' ✓'
          : !scores ? 'Résultat enregistré ✓' : joueur ? 'Score enregistré : il reste à dire ce qu\'a fait le joueur' : 'Score enregistré : à toi de trancher les marchés libres', n || !scores ? 'ok' : 'info');
      } catch (err) {
        BK.UI.toast(err && err.message || 'Règlement impossible', 'err');
      }
    });
    var first = f.querySelector('input, .chip-b');
    if (first && window.matchMedia && window.matchMedia('(pointer: fine)').matches) first.focus();
  }

  /** « Saisir le score », « Saisir les résultats »… selon ce qu'attendent ces matchs. */
  function titre(liste) {
    var s = liste.some(function (m) { return m.score; }) ? 'score' : 'résultat';
    return liste.length > 1 ? 'Saisir les ' + s + 's' : 'Saisir le ' + s;
  }

  /** Ouvre la saisie : pour un pari (id), sinon pour tous les matchs joués. */
  function open(id) {
    var bets = BK.Store.state.bets, liste;
    if (id) {
      // Les matchs de ce pari (dans son sens à lui), avec ce qu'en attendent tes autres paris.
      var bet = bets.find(function (b) { return b.id === id; });
      liste = !bet ? [] : matchs([bet].concat(bets.filter(function (b) { return b !== bet; }))).filter(function (m) {
        return bet.selections.some(function (s) { return reglable(s, bet) && SE().memeMatch(m, s, bet); });
      });
    } else {
      liste = joues(bets);
      if (!liste.length) liste = matchs(bets);
    }
    if (!liste.length) { BK.UI.toast('Aucun match à régler par le score ici : règle-le d\'un geste (✓ / ✗).', 'info'); return; }
    BK.UI.modal(titre(liste), function (body) { build(body, liste); });
  }

  BK.Score = { open: open, reglable: reglable, aRegler: aRegler, attendScore: attendScore, matchs: matchs, joues: joues, titre: titre, simuler: simuler, lire: lire };
})(window.BK = window.BK || {});
