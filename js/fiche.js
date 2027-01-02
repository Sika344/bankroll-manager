/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — la fiche d'un pari (BK.Fiche)

   Toucher un pari (Accueil, Historique, détail d'un préféré) ouvre tout ce
   qu'on sait de lui : cote, mise en unités, value annoncée, lignes d'un
   combiné, stratégies et leurs règles, journal, notes. Une fois réglé, deux
   questions d'un geste : « avec le recul ? », et, pour un pari encaissé avant
   la fin, « qu'aurait-il donné sans cash-out ? ».
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats, S = BK.Store, UI = BK.UI, R = BK.Regles, esc = U.esc, NB = '\u00a0';
  var ouverte = null;      // {id, corps} : la fiche affichée

  function ico(n) { return UI.ico(n); }
  function money(v, d) { return U.money(v, S.state.settings.currency, d); }
  function smoney(v, d) { return U.signMoney(v, S.state.settings.currency, d); }
  function pari(id) { return S.state.bets.filter(function (b) { return b.id === id; })[0] || null; }
  function jourLong(d) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(d || '')) return '';
    return new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  function cases(b) {
    var vue = S.vue(S.bkDe(b)), u = ST.uniteDe(b, vue.settings, ST.unite(vue)), m = U.num(b.stake) || 0, l = [];
    l.push(['Cote', '<b class="mono">' + U.odds(ST.oddsOf(b)) + '</b>' + (b.isBoost && U.num(b.baseOdds) > 1 ? '<em>au lieu de ' + U.odds(b.baseOdds) + '</em>' : b.isBoost ? '<em>boostée</em>' : '')]);
    l.push(['Mise', '<b class="mono">' + money(m) + '</b>' + '<em>' + (b.isFreebet ? 'freebet' : [u > 0 ? U.fr(m / u, 1) + NB + 'u' : '', U.num(b.stakePercent) > 0 ? U.fr(b.stakePercent, 1) + NB + '%' : ''].filter(Boolean).join(' · ')) + '</em>']);
    if (b.status === 'pending') l.push(['Gain possible', '<b class="mono pos">+' + money(m * ((U.num(b.totalOdds) || 1) - 1)) + '</b>']);
    if (b.status === 'cashout') l.push(['Encaissé', '<b class="mono">' + money(U.num(b.cashoutAmount) || 0) + '</b>']);
    l.push(['Bookmaker', '<b>' + esc(b.bookmaker || '—') + '</b>']);
    var e = ST.edgeDe(b), c = ST.clvOf(b);
    if (e != null) l.push(['Ta proba', '<b class="mono">' + U.fr((U.num(b.estimatedProb) > 1 ? 1 : 100) * U.num(b.estimatedProb), 0) + NB + '%</b><em>' + (e > 0 ? 'value ' + U.pct(e * 100) : 'sans value') + '</em>']);
    if (c != null) l.push(['Clôture', '<b class="mono ' + U.pcls(c * 100) + '">' + U.pct(c * 100) + '</b><em>CLV</em>']);
    if (U.num(b.cashback) > 0) l.push(['Cashback', '<b class="mono pos">+' + money(b.cashback) + '</b>']);
    if (U.num(b.confidence) > 0) l.push(['Confiance', '<b>' + '★'.repeat(Math.min(5, Math.round(b.confidence))) + '</b>']);
    if (b.tipster && b.tipster !== 'Perso') l.push(['Source', '<b>' + esc(b.tipster) + '</b>']);
    return '<div class="fp-g">' + l.map(function (x) { return '<div><span>' + x[0] + '</span>' + x[1] + '</div>'; }).join('') + '</div>';
  }
  /** Contexte d'une ligne : MatchUp si elle est reliée (vu au moment du pari), sinon ce que disent les résultats ou le tournoi. */
  function contexte(s, b) {
    if (s.mu) return BK.Form.contextChips(s);
    if (BK.Sports.ofSel(s, b) !== 'Tennis') return '';
    var t = BK.Tournois.fiche(s);
    return [U.SURFACES[t.surface], BK.Tournois.CAT[t.cat], BK.Tournois.CIRCUIT[t.circuit], s.ev && s.ev.round].filter(Boolean).map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('');
  }
  /** Le même, avec ce que le score ne dit pas : « Lucas Martin gagne 6-4 7-6. Aces : Martin 9, Durand 4 », « 19 buts en 6 matchs. Rodez 1-2 Red Star, … ». */
  function constat(s) {
    if (s.settle && Array.isArray(s.settle.matchs) && s.settle.score) return s.settle.score + '. ' + s.settle.matchs.join(', ');
    var t = parScore(s), c = t && s.settle.serv && BK.Precis.service(s.mk) ? BK.Settle.campsOf(s) : null;
    return c ? t.replace(/[.]$/, '') + '. ' + BK.Precis.releveService(s.mk, s.settle.serv, BK.Form.short(c[0]), BK.Form.short(c[1])) : t;
  }
  /** Le résultat qui a réglé une ligne, en clair : « Lucas Martin gagne 6-4 7-6 », « Lyon 2-1 Lens », « 2-1 ». */
  function parScore(s) {
    var e = s.settle, SE = BK.Settle, c, sc;
    if (!e || !e.score) return '';
    if (e.ab) {
      // Match arrêté : qui s'est arrêté, à quel score (vu de celui qui passe), et la règle appliquée.
      c = e.winner ? SE.campsOf(s) : null;
      sc = e.winner === 'B' && !e.flou ? SE.scoreText(SE.swap(SE.parseScore(e.score))) : e.score;
      return BK.Abandon.phrase(sc, e.ab, e.book, c && BK.Form.short(c[e.winner === 'A' ? 1 : 0]));
    }
    c = SE.campsOf(s);
    if (e.by !== 'matchup' || !c || !e.winner) return e.score;
    return e.winner === 'A' ? c[0] + ' gagne ' + e.score : c[1] + ' gagne ' + SE.scoreText(SE.swap(SE.parseScore(e.score)));
  }
  /** Pourquoi c'est gagné ou perdu, à vérifier d'un coup d'œil (un combiné le dit ligne par ligne). */
  function pourquoi(b) {
    var l = b.selections || [], c = l.length === 1 ? constat(l[0]) : '';
    if (!ST.isSettled(b) || !(c || b.autoSettled)) return '';
    var ab = l.length === 1 && l[0].settle && l[0].settle.ab;
    return '<div class="fp-j">' + ico('check') + '<span>' + (b.autoSettled ? 'Réglé tout seul' + (ab ? '. ' : c ? ' : ' : ', avec le score de chaque match') : ab || l[0].settle.by === 'joueur' ? '' : 'Score : ') + esc(c) + '</span></div>';
  }
  /** Match arrêté avant la fin : le bookmaker a pu régler autrement, un geste suffit à le dire (ligne par ligne). */
  function abandons(b, w) {
    var l = b.selections || [];
    if (!w || b.status === 'cashout' || b.betType === 'systeme') return '';
    return l.map(function (s, i) {
      if (!s.settle || !s.settle.ab || !RES[s.result]) return '';
      return '<div class="fp-q"><h4>' + (l.length > 1 ? esc(BK.Cartes.nom(s)) + ' : ton' : 'Ton') + ' bookmaker a fait autrement ?</h4><div class="jrow-c">' + ['won', 'lost', 'void'].map(function (v) {
        return '<button type="button" class="chip-b" data-act="ab-regle" data-id="' + esc(b.id) + '" data-i="' + i + '" data-v="' + v + '" aria-pressed="' + (s.result === v) + '">' + RES[v][2] + '</button>';
      }).join('') + '</div></div>';
    }).join('');
  }
  /** Cette ligne prend le résultat donné par le bookmaker, et le pari suit. */
  function corriger(b, i, v) {
    var s = b.selections[i];
    if (!s || !s.settle || s.result === v) return;
    var sels = b.selections.map(function (x, k) { return k === i ? Object.assign({}, x, { result: v, settle: Object.assign({}, x.settle, { ab: 'toi' }) }) : x; });
    var a = BK.Settle.aggregate(b, sels);
    S.updateBet(b.id, { selections: sels, status: a ? a.status : 'pending', settledOdds: a && a.odds || null,
      settledAt: a ? b.settledAt || (s.settle.date ? s.settle.date + 'T21:00:00.000Z' : null) : null, autoSettled: false, manualLock: !!a });
  }
  var RES = { won: ['check', 'pos', 'Gagné'], lost: ['x', 'neg', 'Perdu'], void: ['undo', 'dim', 'Remboursé'], pending: ['clock', 'dim', 'En attente'] };
  function lignes(b) {
    var l = b.selections || [];
    if (l.length < 2) return l[0] ? '<div class="leg-ctx">' + contexte(l[0], b) + '</div>' + BK.Form.ficheMu(l[0]) : '';
    return '<div class="fp-l">' + l.map(function (s) {
      var r = RES[s.result] || RES.pending, n = BK.Cartes.nom(s);
      return '<div><span class="' + r[1] + '" title="' + r[2] + '">' + ico(r[0]) + '</span><div><b>' + esc(n || 'Ligne') + '</b><span>' + esc([s.event !== n ? s.event : '', s.market !== n ? s.market : '', s.comp, constat(s)].filter(Boolean).join(' · ')) + '</span></div><span class="mono">' + (U.num(s.odds) ? U.odds(s.odds) : '') + '</span></div>';
    }).join('') + '</div>';
  }
  function etiquettes(b) {
    var h = (b.tags || []).map(function (t) {
      var f = R.stratDe(t), e = R.aRegles(f) ? R.ecarts(f, b) : null;
      return '<div class="fp-t"><button type="button" class="chip-b" data-act="tag-voir" data-t="' + esc(t) + '">' + (f ? ico('flag') : '') + esc(t) + '</button>' +
        (e ? '<span class="' + (e.length ? 'warnline' : 'hint') + '">' + (e.length ? 'Hors de tes règles : ' + esc(e.join(', ')) : '✓ dans tes règles') + '</span>' : '') + '</div>';
    }).join('');
    var noirs = R.noirs();
    (b.selections || []).forEach(function (s) {
      var x = noirs.length ? R.noirDe(s, b, noirs) : null;
      if (x) h += '<p class="' + (x.ok ? 'hintline' : 'warnline') + '">' + ico('ban') + ' ' + esc(x.f.nom) + ' est sur ta black list' + (x.f.note ? ' : «' + NB + esc(x.f.note) + NB + '»' : '') + '</p>';
    });
    return h;
  }
  function journal(b) {
    var j = b.journal, J = U.JOURNAL, l = [];
    if (j) {
      if (j.pq) l.push(J.pq[j.pq]);
      if (j.prep) l.push(J.prep[j.prep]);
      (j.base || []).forEach(function (x) { l.push(x === 'autre' && j.autre || J.base[x]); });
    }
    return (l.length ? '<div class="fp-j">' + ico('book') + '<span>' + esc(l.join(' · ')) + '</span></div>' : '') + (b.notes ? '<p class="fp-n">' + esc(b.notes) + '</p>' : '');
  }
  /** Sans cash-out : la question, ou ce que ça a changé. */
  function sansCash(b, w) {
    if (b.status !== 'cashout') return '';
    var rep = b.sansCashout, h = '';
    if (rep) {
      var sans = ST.profitNu(b, rep) + (U.num(b.cashback) || 0), e = ST.betProfit(b) - sans;
      h = '<p class="disc-v">Sans cash-out : <b class="' + U.cls(sans) + '">' + smoney(sans) + '</b>. ' + (Math.abs(e) < 0.005 ? 'Ça n\'a rien changé.' : e > 0 ? 'Il t\'a fait gagner <b class="pos">' + money(e) + '</b>.' : 'Il t\'a coûté <b class="neg">' + money(-e) + '</b>.') + '</p>';
    }
    if (!w && !rep) return '';
    return '<div class="fp-q"><h4>' + (w ? 'Sans cash-out, ton pari aurait été…' : 'Et sans cash-out ?') + '</h4>' + (w ? boutonsCash(b, rep) : '') + h + '</div>';
  }
  function boutonsCash(b, rep) {
    return '<div class="jrow-c">' + [['won', 'Gagné'], ['lost', 'Perdu'], ['void', 'Remboursé']].map(function (x) {
      return '<button type="button" class="chip-b" data-act="sanscash" data-id="' + esc(b.id) + '" data-v="' + x[0] + '" aria-pressed="' + (rep === x[0]) + '">' + x[1] + '</button>';
    }).join('') + '</div>';
  }
  function html(b) {
    var w = S.canWrite(), regle = ST.isSettled(b), p = ST.betProfit(b), id = esc(b.id), j = b.journal || {};
    return '<div class="fp">' +
      '<div class="fp-h"><span class="flag" aria-hidden="true">' + UI.flagOf(b) + '</span><div><p>' + esc(UI.sub(b)) + '</p><p class="hint">' + esc([jourLong(ST.jourDe(b)), b.isLive ? 'pari en live' : ''].filter(Boolean).join(' · ')) + '</p></div>' +
      '<div class="fp-r">' + (regle ? '<b class="mono ' + U.cls(p) + '">' + smoney(p) + '</b>' : '') + UI.badge(b.status) + '</div></div>' +
      pourquoi(b) + (regle ? '' : UI.pendingLine(b)) + cases(b) + lignes(b) + BK.Styles.detail(b) + abandons(b, w) + etiquettes(b) + journal(b) + sansCash(b, w) +
      (regle && w ? '<div class="fp-q"><h4>Avec le recul ?</h4><div class="jrow-c">' + Object.keys(U.JOURNAL.recul).map(function (k) {
        return '<button type="button" class="chip-b" data-act="recul" data-id="' + id + '" data-v="' + k + '" aria-pressed="' + (j.recul === k) + '">' + esc(U.JOURNAL.recul[k]) + '</button>';
      }).join('') + '</div></div>' : '') +
      (w ? '<div class="row-btns">' + (regle ? '' : '<button type="button" class="q q-won" data-act="settle" data-id="' + id + '" data-st="won">' + ico('check') + 'Gagné</button><button type="button" class="q q-lost" data-act="settle" data-id="' + id + '" data-st="lost">' + ico('x') + 'Perdu</button>') +
        '<button type="button" class="btn btn-sm btn-ghost" data-act="edit" data-id="' + id + '">' + ico('edit') + 'Modifier</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-act="dupliquer" data-id="' + id + '">' + ico('copy') + 'Refaire ce pari</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-act="del" data-id="' + id + '">' + ico('trash') + 'Supprimer</button></div>' : '') + '</div>';
  }

  /** Ouvre la fiche ; par-dessus la fenêtre déjà ouverte s'il y en a une. */
  function ouvrir(id) {
    var b = pari(id);
    if (!b) return;
    var dessus = !document.getElementById('bk-modal').hidden, titre = UI.title(b);
    var build = function (corps) { ouverte = { id: id, corps: corps }; corps.innerHTML = html(b); };
    if (dessus) UI.feuille(titre, build); else UI.modal(titre, build);
  }
  /** Les paris ont changé : la fiche ouverte aussi (un pari supprimé la ferme). */
  function maj() {
    if (!ouverte) return;
    if (!document.contains(ouverte.corps) || !ouverte.corps.querySelector('.fp')) { ouverte = null; return; }
    var b = pari(ouverte.id);
    if (!b) { ouverte = null; if (!UI.fermerFeuille()) UI.closeModal(); return; }
    var act = document.activeElement, cle = act && ouverte.corps.contains(act) ? [act.dataset.act, act.dataset.v] : null, joueur = cle && act.dataset.nom;
    ouverte.corps.innerHTML = html(b);
    // Le bouton (ou le menu) touché garde le focus (clavier, lecteur d'écran).
    var suite = joueur ? [].slice.call(ouverte.corps.querySelectorAll('[data-nom]')).filter(function (x) { return x.dataset.nom === joueur; })[0]
      : cle && cle[0] ? ouverte.corps.querySelector('[data-act="' + cle[0] + '"]' + (cle[1] ? '[data-v="' + cle[1] + '"]' : '')) : null;
    if (suite) suite.focus({ preventScroll: true });
  }
  /** Le même pari, à refaire : nouvelle date, rien de réglé, à vérifier avant d'enregistrer. */
  function dupliquer(id) {
    var b = pari(id);
    if (!b) return;
    var d = JSON.parse(JSON.stringify(b));
    ['id', 'createdAt', 'updatedAt', 'settledAt', 'settledOdds', 'cashoutAmount', 'sansCashout', 'cashback', 'autoSettled', 'manualLock', 'closingOdds', 'bankrollBefore', 'bankrollAfter', 'stakePercent', 'copie', 'source'].forEach(function (k) { delete d[k]; });
    d.status = 'pending'; d.betDate = U.today();
    if (d.eventDate && d.eventDate < U.today()) d.eventDate = '';
    if (d.journal) delete d.journal.recul;
    d.selections = d.selections.map(function (s) {
      var o = { odds: s.odds, result: 'pending' };
      ['mu', 'ev', 'mk', 'sport', 'comp', 'event', 'market', 'pick', 'surface', 'cat', 'styles'].forEach(function (k) { if (s[k] != null) o[k] = s[k]; });
      return o;
    });
    UI.fermerFeuille();
    UI.modal('Refaire ce pari', function (body) {
      BK.Form.mount(body, d, { full: true, saveLabel: 'Ajouter ce pari', toast: UI.toast, onCancel: UI.closeModal,
        onSave: function (raw) { var r = BK.Passes.ajouter(raw); UI.closeModal(); UI.toast('Pari ajouté ✓' + r.dit, r.ton); } });
    });
  }

  /* ── Cash-out et cashback : la carte de l'Analyse ─────────────────────── */
  function carteCash(state) {
    var c = ST.cashouts(state), r = ST.cashbacks(state);
    if (!c.n && !r.n) return '';
    var h = '';
    if (c.n) {
      h += '<p class="disc-v"><b>' + c.n + ' pari' + (c.n > 1 ? 's' : '') + '</b> encaissé' + (c.n > 1 ? 's' : '') + ' avant la fin : <b class="' + U.cls(c.encaisse) + '">' + smoney(c.encaisse) + '</b>.' +
        (c.connus ? ' ' + (c.connus < c.n ? 'Sur les ' + c.connus + ' dont tu connais la fin, sans' : 'Sans') + ' cash-out tu aurais fait <b class="' + U.cls(c.sans) + '">' + smoney(c.sans) + '</b> : ' +
          (Math.abs(c.ecart) < 0.005 ? 'ça n\'a rien changé.' : c.ecart > 0 ? 'il t\'a fait gagner <b class="pos">' + money(c.ecart) + '</b>.' : 'il t\'a coûté <b class="neg">' + money(-c.ecart) + '</b>.') : '') + '</p>' +
        (c.attente.length && S.canWrite() ? '<button type="button" class="btn btn-sm btn-ghost" data-act="cash-liste">' + ico('refresh') + (c.attente.length > 1 ? 'Dire comment ces ' + c.attente.length + ' paris ont fini' : 'Dire comment ce pari a fini') + '</button>' : '');
    }
    if (r.n) h += '<p class="disc-v">Cashback : <b class="pos">+' + money(r.total) + '</b> sur ' + r.n + ' pari' + (r.n > 1 ? 's' : '') + '. Sans lui, ton profit serait de <b class="' + U.cls(r.sans) + '">' + smoney(r.sans) + '</b> au lieu de ' + smoney(r.profit) + '.</p>';
    return '<div class="card"><div class="card-h"><h3>' + ico('undo') + (c.n && r.n ? 'Cash-out et cashback' : c.n ? 'Et sans cash-out ?' : 'Et sans cashback ?') + '</h3></div>' + h + '</div>';
  }
  function listeCash() {
    var l = ST.cashouts(S.vue()).attente;
    if (!l.length) { UI.closeModal(); return; }
    UI.modal('Et sans cash-out ?', '<div class="fp"><p class="hint">Ces paris, encaissés avant la fin, auraient donné quoi ?</p>' + l.slice(0, 30).map(function (b) {
      return '<div class="fp-c"><div class="brow-t">' + esc(UI.title(b)) + '</div><div class="brow-s">' + esc(U.fdate(ST.jourDe(b)) + ' · ' + UI.sub(b)) + ' · <span class="mono ' + U.cls(ST.betProfit(b)) + '">' + smoney(ST.betProfit(b)) + '</span></div>' + boutonsCash(b, null) + '</div>';
    }).join('') + '</div>');
  }

  function onClick(b) {
    switch (b.dataset.act) {
      case 'fiche': ouvrir(b.dataset.id || (b.closest('[data-id]') || {}).dataset.id); return true;
      case 'dupliquer': dupliquer(b.dataset.id); return true;
      case 'cash-liste': listeCash(); return true;
      case 'ab-regle': { var q = pari(b.dataset.id); if (q) corriger(q, +b.dataset.i, b.dataset.v); return true; }
      case 'sanscash': {
        var p = pari(b.dataset.id), liste = b.closest('.fp-c');
        if (p) S.updateBet(p.id, { sansCashout: p.sansCashout === b.dataset.v ? null : b.dataset.v });
        if (liste) listeCash();
        return true;
      }
    }
    return false;
  }

  BK.Fiche = { ouvrir: ouvrir, maj: maj, dupliquer: dupliquer, carteCash: carteCash, listeCash: listeCash, onClick: onClick };
})(window.BK = window.BK || {});
