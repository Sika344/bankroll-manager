/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — soldes par bookmaker et freebets (BK.Soldes)

   Combien il y a sur chaque site, sans rien relier aux comptes des
   bookmakers. Le solde d'un site suivi = l'argent qu'on y a posé (dépôts,
   retraits, soldes réels) + le résultat des paris réglés chez lui − les mises
   des paris en cours. « Soldes réels » recale un site sur ce que le bookmaker
   affiche. Ce qui n'est sur aucun site suivi est « non réparti » (réserve,
   autres sites) : sites + non réparti = bankroll, toujours.

   Un dépôt est soit de l'argent de la bankroll posé sur un site (elle ne
   bouge pas), soit de l'argent EN PLUS (elle grossit) ; un retrait est soit
   sorti de la bankroll (elle diminue), soit gardé pour parier. La question
   est posée à chaque fois, avec son effet sur la bankroll sous les yeux.
   Rien de tout ça ne compte dans le yield : ce ne sont pas des paris.

   Freebets : reçus (site, montant, date de fin), utilisés par un pari
   freebet (choisi dans le formulaire du pari), rappel 3 jours avant la fin.
   Les mouvements sont gardés par BK.Store (S.state.mvts, normalizeMvt).
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats, esc = U.esc;
  var BIENTOT = 3;            // jours : rappel d'un freebet qui va expirer
  var MASQUE = 'bk_soldes_masque';

  function cur() { return (BK.Store.state.settings || {}).currency; }
  function money(v, dec) { return U.money(v, cur(), dec); }
  function smoney(v, dec) { return U.signMoney(v, cur(), dec); }
  function mvts(state) { return BK.Store.vraisMvts(state.mvts); }
  function parDate(a, b) { return String(a.date).localeCompare(String(b.date)) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')); }
  function nul(v) { return Math.abs(v) < 0.005; }

  /* ── Calculs ──────────────────────────────────────────────────────────── */
  /** Sites suivis : au moins un mouvement d'argent (dans l'ordre du premier). */
  function suivis(state) {
    var out = [];
    mvts(state).filter(function (m) { return m.type !== 'freebet' && m.book; }).sort(parDate)
      .forEach(function (m) { if (out.indexOf(m.book) === -1) out.push(m.book); });
    return out;
  }
  /** Solde estimé d'un site : {nom, solde, enJeu} (solde hors paris en cours). */
  function site(state, book) {
    var pose = 0, res = 0, enJeu = 0;
    mvts(state).forEach(function (m) {
      if (m.book !== book || m.type === 'freebet') return;
      pose += m.type === 'retrait' ? -m.montant : m.montant;
    });
    state.bets.forEach(function (b) {
      if (b.bookmaker !== book) return;
      if (ST.isSettled(b)) res += ST.betProfit(b);
      else if (b.status === 'pending') enJeu += ST.realStake(b);
    });
    return { nom: book, solde: +(pose + res - enJeu).toFixed(2), enJeu: +enJeu.toFixed(2) };
  }
  /** Solde d'un site suivi, ou null (site jamais suivi). */
  function soldeDe(state, book) { return book && suivis(state).indexOf(book) !== -1 ? site(state, book) : null; }

  function freebets(state, today) {
    today = today || U.today();
    var ids = new Set(state.bets.map(function (b) { return b.id; }));
    var o = { dispo: [], utilises: [], expires: [] };
    mvts(state).forEach(function (m) {
      if (m.type !== 'freebet') return;
      if (m.betId && ids.has(m.betId)) o.utilises.push(m);
      else if (m.expire && m.expire < today) o.expires.push(m);
      else o.dispo.push(m);
    });
    o.dispo.sort(function (a, b) { return String(a.expire || '9999').localeCompare(String(b.expire || '9999')) || parDate(a, b); });
    o.utilises.sort(parDate).reverse();
    o.expires.sort(parDate).reverse();
    o.total = o.dispo.reduce(function (a, m) { return a + m.montant; }, 0);
    return o;
  }
  /** Freebets disponibles qui expirent dans BIENTOT jours ou moins. */
  function bientot(state, today) {
    today = today || U.today();
    return freebets(state, today).dispo.filter(function (m) { return m.expire && U.dayDiff(today, m.expire) <= BIENTOT; });
  }
  /** Freebets qu'un pari peut utiliser : les disponibles, plus le sien. */
  function choix(state, betId) {
    var l = freebets(state).dispo.slice();
    mvts(state).forEach(function (m) { if (m.type === 'freebet' && betId && m.betId === betId && l.indexOf(m) === -1) l.unshift(m); });
    return l;
  }
  function freebetDe(state, betId) {
    return betId ? mvts(state).filter(function (m) { return m.type === 'freebet' && m.betId === betId; })[0] || null : null;
  }

  function vue(state, today) {
    var fb = freebets(state, today);
    var sites = suivis(state).map(function (n) {
      var s = site(state, n);
      s.fb = fb.dispo.filter(function (m) { return m.book === n; });
      return s;
    }).sort(function (a, b) { return b.solde + b.enJeu - a.solde - a.enJeu; });
    // Au centime, comme à l'écran : sites + non réparti = bankroll affichée.
    var total = Math.round(ST.currentBankroll(state) * 100) / 100, sur = sites.reduce(function (a, s) { return a + s.solde + s.enJeu; }, 0);
    var depots = 0, sortis = 0;
    mvts(state).forEach(function (m) { if (m.type === 'depot') depots += m.montant; else if (m.type === 'retrait') sortis += m.montant; });
    return { sites: sites, horsSites: +(total - sur).toFixed(2), total: total, fb: fb, depots: depots, sortis: sortis, vide: !mvts(state).length };
  }

  /* ── Textes ───────────────────────────────────────────────────────────── */
  function fin(m, today) {
    if (!m.expire) return 'sans date de fin';
    var j = U.dayDiff(today || U.today(), m.expire);
    if (j < 0) return 'expiré le ' + U.fdate(m.expire);
    if (j === 0) return 'expire aujourd\'hui';
    if (j === 1) return 'expire demain';
    if (j <= 7) return 'expire dans ' + j + ' jours';
    return 'jusqu\'au ' + U.fdate(m.expire);
  }
  function libelle(m) {
    var s = m.book || 'Hors bookmaker';
    if (m.type === 'freebet') return 'Freebet ' + s;
    if (m.type === 'depot') return 'Dépôt ' + s + ' · argent en plus';
    if (m.type === 'retrait') return 'Retrait ' + s + ' · sorti de la bankroll';
    if (m.src === 'solde') return 'Solde ' + s + ' recalé';
    return m.montant >= 0 ? 'Dépôt ' + s + ' · depuis la bankroll' : 'Retrait ' + s + ' · gardé pour parier';
  }
  function montantDe(m) {
    if (m.type === 'freebet') return money(m.montant) + ' FB';
    return smoney(m.type === 'retrait' ? -m.montant : m.montant);
  }
  /** Texte d'un freebet dans une liste de choix. */
  function fbTexte(m) { return m.book + ' · ' + money(m.montant) + ' · ' + fin(m); }

  /* ── Carte du tableau de bord ─────────────────────────────────────────── */
  function masque() { try { return localStorage.getItem(MASQUE) === '1'; } catch (_) { return false; } }
  function masquer() { try { localStorage.setItem(MASQUE, '1'); } catch (_) { /* rien */ } }

  function boutons() {
    return '<button type="button" class="btn btn-ghost btn-sm" data-act="soldes" data-f="depot">' + BK.UI.ico('plus') + 'Dépôt</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="soldes" data-f="retrait">' + BK.UI.ico('minus') + 'Retrait</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="soldes" data-f="freebet">' + BK.UI.ico('gift') + 'Freebet</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-act="soldes" data-f="reel">Soldes réels</button>';
  }
  /** Non réparti : une ligne de la carte ; dans la fenêtre, une ligne du
   *  tableau (vueHTML) et ici seulement l'avertissement s'il est négatif. */
  function horsHTML(v, dans) {
    if (!v.sites.length || nul(v.horsSites)) return '';
    var oubli = 'tes sites ont plus que ta bankroll : un dépôt d\'argent en plus oublié ?';
    if (dans) {
      return v.horsSites < 0 ? '<div class="sold-hors neg"><em>' + oubli.charAt(0).toUpperCase() + oubli.slice(1) +
        (BK.Store.canWrite() ? ' <button type="button" class="lnk" data-s="combler">L\'ajouter (' + smoney(-v.horsSites) + ')</button>' : '') + '</em></div>' : '';
    }
    if (v.horsSites < 0) return '<div class="sold-hors neg"><span>Non réparti</span><b class="mono">' + money(v.horsSites) + '</b><em>' + oubli + '</em></div>';
    return '<div class="sold-hors"><span>Non réparti</span><b class="mono">' + money(v.horsSites) + '</b><em>sur aucun site suivi (réserve, autres sites)</em></div>';
  }
  function carte(state) {
    var v = vue(state), w = BK.Store.canWrite();
    if (v.vide) {
      if (!w || masque()) return '';
      return '<div class="card sold-inv"><div class="card-h"><h3>' + BK.UI.ico('bank') + 'Mes bookmakers</h3></div><p>Suis ton argent site par site : soldes, dépôts, retraits, et tes freebets avec un rappel avant qu\'ils expirent.</p>' +
        '<div class="row-btns"><button type="button" class="btn btn-ghost btn-sm" data-act="soldes" data-f="reel">Indiquer mes soldes</button>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="soldes" data-f="freebet">' + BK.UI.ico('gift') + 'Ajouter un freebet</button>' +
        '<button type="button" class="lnk" data-act="soldes-masquer">Masquer</button></div></div>';
    }
    var sites = v.sites.map(function (s) {
      var sous = [];
      if (s.enJeu > 0) sous.push(money(s.enJeu, 0) + ' en jeu');
      if (s.fb.length) sous.push('🎁 ' + money(s.fb.reduce(function (a, m) { return a + m.montant; }, 0), 0));
      return '<button type="button" class="sold" data-act="soldes" data-book="' + esc(s.nom) + '"><span>' + esc(s.nom) + '</span>' +
        '<b class="mono' + (s.solde < -0.004 ? ' neg' : '') + '">' + money(s.solde) + '</b>' + (sous.length ? '<em>' + sous.join(' · ') + '</em>' : '') + '</button>';
    }).join('');
    var fb = v.fb.dispo, proche = fb.filter(function (m) { return m.expire; })[0];
    return '<div class="card sold-c"><div class="card-h"><h3>' + BK.UI.ico('bank') + 'Mes bookmakers</h3><button type="button" class="lnk" data-act="soldes">Détails →</button></div>' +
      (sites ? '<div class="sold-g">' + sites + '</div>' : '') + horsHTML(v, false) +
      (fb.length ? '<div class="sold-fb">🎁 ' + fb.length + ' freebet' + (fb.length > 1 ? 's' : '') + ' à utiliser · ' + money(v.fb.total) +
        (proche ? ' — ' + esc(proche.book) + ' ' + money(proche.montant) + ' ' + esc(fin(proche)) : '') + '</div>' : '') +
      (w ? '<div class="row-btns">' + boutons() + '</div>' : '') + '</div>';
  }

  /** Rappels pour le tableau de bord : freebets qui expirent bientôt. */
  function alertes(state) {
    return bientot(state).map(function (m) {
      return '🎁 Freebet ' + m.book + ' de ' + money(m.montant) + ' : ' + fin(m) + '.';
    });
  }

  /* ── Fenêtre « Mes bookmakers » ───────────────────────────────────────── */
  function optionsSites(state, choisi, avecHors) {
    var l = suivis(state);
    U.books(state.settings).forEach(function (b) { if (l.indexOf(b) === -1) l.push(b); });
    state.bets.forEach(function (b) { if (b.bookmaker && b.bookmaker !== 'Autre' && l.indexOf(b.bookmaker) === -1) l.push(b.bookmaker); });
    return l.map(function (b) { return '<option' + (b === choisi ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') +
      (avecHors ? '<option value=""' + (choisi === '' ? ' selected' : '') + '>Hors bookmaker (non réparti)</option>' : '');
  }

  function vueHTML(state) {
    var v = vue(state), w = BK.Store.canWrite(), g = ST.global(state);
    var lignes = v.sites.map(function (s) {
      return '<div class="sold-l"><span>' + esc(s.nom) + (s.fb.length ? ' <em class="fbtag">🎁 ' + s.fb.length + '</em>' : '') + '</span>' +
        '<b class="mono' + (s.solde < -0.004 ? ' neg' : '') + '">' + money(s.solde) + '</b><span class="mono dim">' + (s.enJeu > 0 ? money(s.enJeu) : '—') + '</span></div>';
    }).join('');
    // Non réparti dans le tableau : les soldes et l'en-jeu s'additionnent en bankroll.
    if (v.sites.length && !nul(v.horsSites)) {
      lignes += '<div class="sold-l sold-nr' + (v.horsSites < 0 ? ' neg' : '') + '"><span>Non réparti <em>réserve, autres sites</em></span>' +
        '<b class="mono">' + money(v.horsSites) + '</b><span class="mono dim">—</span></div>';
    }
    var h = (v.sites.length
      ? '<div class="sold-tab"><div class="sold-l sold-th"><span>Site</span><span>Solde</span><span>En jeu</span></div>' + lignes +
        '<div class="sold-l sold-tot"><span>Bankroll <em>soldes + en jeu</em></span><b class="mono">' + money(v.total) + '</b><span class="mono dim">' + (g.exposure > 0 ? money(g.exposure) : '—') + '</span></div></div>' + horsHTML(v, true)
      : '<p class="hint">Aucun site suivi pour l\'instant. Commence par « Soldes réels » : recopie ce qu\'affiche chaque bookmaker, le reste se calcule tout seul au fil de tes paris.</p>');
    if (w) h += '<div class="row-btns">' + boutons().replace(/data-act="soldes" data-f=/g, 'data-s=') + '</div>';
    if (v.depots || v.sortis) {
      h += '<p class="hint">Argent en plus déposé : <b>' + money(v.depots) + '</b> · sorti de la bankroll : <b>' + money(v.sortis) + '</b>' +
        ' · net ' + (v.depots - v.sortis >= 0 ? 'de ta poche' : 'récupéré') + ' : <b>' + money(Math.abs(v.depots - v.sortis)) + '</b></p>';
    }
    // Freebets.
    var fb = v.fb;
    h += '<h4 class="sold-h">Freebets à utiliser</h4>' + (fb.dispo.length ? fb.dispo.map(function (m) { return mvtHTML(m, w, true); }).join('')
      : '<div class="emptyline">Aucun freebet en attente.</div>');
    if (fb.utilises.length || fb.expires.length) {
      h += '<details class="more"><summary>Utilisés ou expirés (' + (fb.utilises.length + fb.expires.length) + ')</summary>' +
        fb.utilises.concat(fb.expires).map(function (m) { return mvtHTML(m, w, true); }).join('') + '</details>';
    }
    // Mouvements d'argent.
    var l = mvts(state).filter(function (m) { return m.type !== 'freebet'; }).sort(parDate).reverse();
    h += '<h4 class="sold-h">Mouvements</h4>' + (l.length ? l.slice(0, 40).map(function (m) { return mvtHTML(m, w); }).join('') +
      (l.length > 40 ? '<p class="hint">Et ' + (l.length - 40) + ' plus anciens (dans ta sauvegarde JSON).</p>' : '')
      : '<div class="emptyline">Aucun dépôt ni retrait noté.</div>');
    return h;
  }
  function mvtHTML(m, w, estFb) {
    var sous = [U.fdate(m.date)];
    if (estFb) {
      var bet = m.betId ? BK.Store.state.bets.find(function (b) { return b.id === m.betId; }) : null;
      sous.push(bet ? 'utilisé : ' + BK.UI.title(bet) : fin(m));
    }
    if (m.note) sous.push(m.note);
    if (m.src === 'solde') sous.push('écart avec l\'estimé');
    // Plusieurs bankrolls : celle qu'un dépôt ou un retrait a changée.
    if ((m.type === 'depot' || m.type === 'retrait') && BK.Store.multi()) {
      var idb = BK.Store.bkDe(m), nb = BK.Store.bankrolls().find(function (k) { return k.id === idb; });
      if (nb) sous.push(nb.nom);
    }
    return '<div class="mvt" data-id="' + esc(m.id) + '"><div class="mvt-t"><b>' + esc(libelle(m)) + '</b><span>' + esc(sous.join(' · ')) + '</span></div>' +
      '<span class="mono ' + (m.type === 'freebet' ? '' : U.cls(m.type === 'retrait' ? -m.montant : m.montant)) + '">' + esc(montantDe(m)) + '</span>' +
      (w ? '<button type="button" class="q" data-s="del" data-id="' + esc(m.id) + '" title="Supprimer" aria-label="Supprimer">✕</button>' : '') + '</div>';
  }

  var TITRES = { depot: 'Dépôt', retrait: 'Retrait', freebet: 'Freebet reçu', reel: 'Soldes réels' };
  function formHTML(state, f, book) {
    var v = vue(state), today = U.today();
    var choisi = book != null && book !== '' ? book : f === 'freebet' ? (state.settings.defaultBook || (v.sites[0] && v.sites[0].nom) || '') : ((v.sites[0] && v.sites[0].nom) || state.settings.defaultBook || '');
    var h = '<form class="bk-form" data-sf="' + f + '" novalidate autocomplete="off"><h4 class="sold-h">' + TITRES[f] + '</h4>';
    if (f === 'reel') {
      // Sites suivis, puis ceux de tes paris, ton site par défaut et tes sites
      // ajoutés ; rien de tout ça (nouveau venu) : les cinq plus courants.
      var noms = suivis(state), ajout = function (b) { if (b && b !== 'Autre' && noms.indexOf(b) === -1) noms.push(b); };
      state.bets.forEach(function (b) { ajout(b.bookmaker); });
      ajout(state.settings.defaultBook);
      (state.settings.customBooks || []).forEach(ajout);
      if (!noms.length) U.books(state.settings).slice(0, 5).forEach(ajout);
      h += '<p class="hint">Recopie le solde affiché par chaque bookmaker (sans les paris en cours). Laisse vide un site que tu ne veux pas suivre. ' +
        'L\'écart avec le solde estimé est noté ; ta bankroll ne change pas.</p><div class="sold-reel">' +
        noms.map(function (n) {
          var s = soldeDe(state, n);
          return '<label class="f"><span>' + esc(n) + (s ? ' <em>estimé ' + esc(money(s.solde)) + '</em>' : '') + '</span>' +
            '<input name="r" data-book="' + esc(n) + '" inputmode="decimal" placeholder="' + (s ? esc(String(s.solde).replace('.', ',')) : 'solde') + '"></label>';
        }).join('') +
        '<label class="f"><span>Autre site</span><input name="autre" list="sold-books" placeholder="Nom du site"></label>' +
        '<label class="f"><span>Son solde</span><input name="autreR" inputmode="decimal" placeholder="solde"></label>' +
        '<datalist id="sold-books">' + U.books(state.settings).map(function (b) { return '<option value="' + esc(b) + '">'; }).join('') + '</datalist></div>';
    } else {
      h += '<div class="grid3">' +
        '<label class="f"><span>Bookmaker</span><select name="book">' + (f === 'freebet' && !choisi ? '<option value="">Choisir…</option>' : '') + optionsSites(state, choisi, f !== 'freebet') + '</select></label>' +
        '<label class="f"><span>Montant</span><input name="montant" inputmode="decimal" placeholder="' + (f === 'freebet' ? '10' : '50') + '"></label>' +
        (f === 'freebet'
          ? '<label class="f"><span>Valable jusqu\'au</span><input type="date" name="expire" min="' + today + '"></label>'
          : '<label class="f"><span>Date</span><input type="date" name="date" value="' + today + '" max="' + today + '"></label>') +
        '</div>';
      if (f === 'depot') {
        h += '<fieldset class="radios" data-z="orig"><legend>D\'où vient cet argent ?</legend>' +
          '<label><input type="radio" name="orig" value="placement"' + (v.horsSites > 0.004 ? ' checked' : '') + '> De ma bankroll <span class="hint">(non réparti : ' + esc(money(v.horsSites)) + ')</span></label>' +
          '<label><input type="radio" name="orig" value="depot"' + (v.horsSites > 0.004 ? '' : ' checked') + '> Argent en plus : ma bankroll grossit</label></fieldset>';
      } else if (f === 'retrait') {
        h += '<fieldset class="radios" data-z="orig"><legend>Où va cet argent ?</legend>' +
          '<label><input type="radio" name="orig" value="retrait" checked> Je le sors de ma bankroll : elle diminue</label>' +
          '<label><input type="radio" name="orig" value="placement"> Je le garde pour parier (non réparti)</label></fieldset>';
      }
      // Plusieurs bankrolls : celle qui grossit ou diminue (dépôt, retrait).
      if ((f === 'depot' || f === 'retrait') && BK.Store.multi()) {
        var defBk = BK.Store.bkParDefaut();
        h += '<label class="f" data-z="sbk"><span>Bankroll concernée</span><select name="bk">' + BK.Store.bankrolls().map(function (b) {
          return '<option value="' + esc(b.id) + '"' + (b.id === defBk ? ' selected' : '') + '>' + esc(b.nom) + '</option>';
        }).join('') + '</select></label>';
      }
      h += '<label class="f"><span>Note</span><input name="note" maxlength="200" placeholder="optionnel"></label><div class="aid" data-z="effet"></div>';
    }
    return h + '<div class="form-end"><button type="submit" class="btn btn-primary">Enregistrer</button>' +
      '<button type="button" class="btn btn-ghost" data-s="vue">Retour</button></div></form>';
  }

  /** Effet sur la bankroll, sous le formulaire de dépôt ou de retrait. */
  function effet(state, f, form) {
    var z = form.querySelector('[data-z=effet]');
    if (!z || (f !== 'depot' && f !== 'retrait')) return;
    var m = U.num(form.montant.value) || 0, book = form.book.value, orig = form.querySelector('[name=orig]:checked');
    var fs = form.querySelector('[data-z=orig]'), v = vue(state), T = v.total, out = [];
    if (fs) fs.hidden = book === '';
    var type = book === '' ? (f === 'depot' ? 'depot' : 'retrait') : orig ? orig.value : f;
    // Plusieurs bankrolls : le dépôt ou le retrait change celle qui est choisie.
    var sbk = form.querySelector('[data-z=sbk]'), qui = 'Ta bankroll', Tb = T;
    if (sbk) {
      sbk.hidden = type === 'placement';
      var idb = form.bk.value, nb = BK.Store.bankrolls().find(function (b) { return b.id === idb; });
      if (nb) { qui = '« ' + esc(nb.nom) + ' »'; Tb = ST.currentBankroll(BK.Store.vue(idb)); }
    }
    if (m > 0) {
      if (type === 'depot') out.push(qui + ' passe de <b>' + money(Tb) + '</b> à <b>' + money(Tb + m) + '</b>.');
      else if (type === 'retrait') out.push(qui + ' passe de <b>' + money(Tb) + '</b> à <b>' + money(Tb - m) + '</b>.');
      else out.push((sbk ? 'Tes bankrolls ne changent pas (' : 'Ta bankroll ne change pas (') + money(T) + ') : ' + (f === 'depot' ? 'cet argent en faisait déjà partie.' : 'l\'argent reste à parier, hors site.'));
    }
    var warn = '';
    if (f === 'depot' && type === 'placement' && m > v.horsSites + 0.004) {
      warn = '<div class="warnline">C\'est plus que ton argent non réparti (' + money(v.horsSites) + ') : si c\'est de l\'argent en plus, choisis « Argent en plus ».</div>';
    }
    var s = f === 'retrait' && book ? soldeDe(state, book) : null;
    if (s && m > s.solde + 0.004) warn += '<div class="warnline">C\'est plus que ton solde estimé chez ' + esc(book) + ' (' + money(s.solde) + ').</div>';
    z.innerHTML = out.join(' ') + warn;
  }

  function lireForm(state, f, form) {
    if (f === 'reel') {
      var list = [], aJour = 0;
      var ajoute = function (book, val) {
        var r = U.num(val);
        if (!book || r == null) return;
        var e = site(state, book).solde, ecart = +(r - e).toFixed(2);
        // Site déjà suivi, solde exact : rien à noter.
        if (nul(ecart) && soldeDe(state, book)) { aJour++; return; }
        list.push({ type: 'placement', src: 'solde', book: book, montant: ecart, date: U.today(), note: 'Solde réel : ' + money(r) });
      };
      form.querySelectorAll('[name=r]').forEach(function (i) { ajoute(i.dataset.book, i.value); });
      var autre = String(form.autre.value || '').trim().slice(0, 40);
      if (autre && autre !== 'Autre') ajoute(autre, form.autreR.value);
      if (!list.length && !aJour) throw new Error('Indique au moins un solde.');
      return list;
    }
    var montant = U.num(form.montant.value), book = form.book.value;
    if (!(montant > 0)) throw new Error('Indique un montant.');
    if (f === 'freebet') {
      if (!book) throw new Error('Choisis le bookmaker du freebet.');
      return [{ type: 'freebet', book: book, montant: montant, date: U.today(), expire: form.expire.value || null, note: form.note.value }];
    }
    var orig = form.querySelector('[name=orig]:checked'), type = book === '' ? (f === 'depot' ? 'depot' : 'retrait') : orig ? orig.value : f;
    var o = { type: type, book: book, montant: f === 'retrait' && type === 'placement' ? -montant : montant, date: form.date.value || U.today(), note: form.note.value };
    if (form.bk && type !== 'placement') o.bk = form.bk.value;
    return [o];
  }

  function ouvrir(f, book) {
    var body = BK.UI.modal('Mes bookmakers', '<div class="soldes" data-z="sbody"></div>');
    if (!body) return;
    var z = body.querySelector('[data-z=sbody]'), ctx = { f: TITRES[f] ? f : 'vue', book: book };
    if (!BK.Store.canWrite() && ctx.f !== 'vue') ctx.f = 'vue';
    // Les sites gardent l'argent de toutes les bankrolls : vue d'ensemble.
    function S() { return BK.Store.vue('*'); }
    function rendre() {
      z.innerHTML = ctx.f === 'vue' ? vueHTML(S()) : formHTML(S(), ctx.f, ctx.book);
      var form = z.querySelector('form');
      if (form) { effet(S(), ctx.f, form); var i = form.querySelector('[name=montant],[name=r]'); if (i && !matchMedia('(pointer:coarse)').matches) i.focus(); }
    }
    body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-s]');
      if (!b || !z.contains(b)) return;
      var a = b.dataset.s;
      if (TITRES[a] || a === 'vue') { ctx.f = a; ctx.book = null; rendre(); return; }
      try {
        if (a === 'del') {
          var m = S().mvts.find(function (x) { return x.id === b.dataset.id; });
          if (m && confirm('Supprimer « ' + libelle(m) + ' » (' + montantDe(m) + ') ?')) { BK.Store.deleteMvt(m.id); BK.UI.toast('Supprimé', 'info'); rendre(); }
        } else if (a === 'combler') {
          var h = vue(S()).horsSites;
          if (h < 0) { BK.Store.addMvt({ type: 'depot', book: '', montant: -h, date: U.today(), note: 'Écart des soldes réels' }); BK.UI.toast('Dépôt noté : ta bankroll est à jour ✓', 'ok'); rendre(); }
        }
      } catch (err) { BK.UI.toast(err.message || 'Impossible', 'err'); }
    });
    body.addEventListener('input', function (e) { var form = e.target.form; if (form) effet(S(), ctx.f, form); });
    body.addEventListener('change', function (e) { var form = e.target.form; if (form) effet(S(), ctx.f, form); });
    body.addEventListener('submit', function (e) {
      e.preventDefault();
      var form = e.target;
      try {
        var list = lireForm(S(), ctx.f, form);
        var faits = ctx.f === 'reel' ? BK.Store.addMvts(list) : [BK.Store.addMvt(list[0])];
        BK.UI.toast(ctx.f === 'reel' ? (faits.length > 1 ? faits.length + ' soldes enregistrés ✓' : faits.length ? 'Solde enregistré ✓' : 'Soldes déjà à jour ✓')
          : ctx.f === 'freebet' ? 'Freebet ajouté ✓' : TITRES[ctx.f] + ' noté ✓', 'ok');
        ctx.f = 'vue'; ctx.book = null;
        rendre();
      } catch (err) { BK.UI.toast(err.message || 'Enregistrement impossible', 'err'); }
    });
    rendre();
  }

  BK.Soldes = {
    suivis: suivis, site: site, soldeDe: soldeDe, freebets: freebets, bientot: bientot, choix: choix, freebetDe: freebetDe,
    vue: vue, fin: fin, libelle: libelle, fbTexte: fbTexte, carte: carte, alertes: alertes, ouvrir: ouvrir, masquer: masquer, BIENTOT: BIENTOT
  };
})(window.BK = window.BK || {});
