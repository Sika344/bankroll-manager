/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — saisie express (BK.Express)

   En haut de « Ajouter » : une phrase, écrite ou dictée, devient un ticket
   pendant qu'on l'écrit.

     « Sinner bat Ruud, 20 € à 1,85 »       → un pari
     une liste collée, un pari par ligne    → autant de tickets

   js/phrase.js lit la phrase, js/noms.js reconnaît les noms ; le match du
   programme est relié quand le compte y a droit, ou celui des derniers jours
   (js/passes.js) si le pari est déjà joué. Rien ne s'enregistre sans un
   geste : le ticket montre ce qui est compris et ne demande que ce qui manque.
   L'enregistrement passe par le formulaire commun (BK.Form, monté hors de la
   page) : mêmes contrôles, mêmes alertes ; « Modifier » l'affiche.

   Dictée : celle du navigateur ou du téléphone (Google, Apple…), recollée par
   js/dictee.js. Le site n'en reçoit que le texte. Sans elle, pas de bouton
   micro : celui du clavier suffit.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, esc = U.esc, P = BK.Phrase, M = BK.Markets, SP = BK.Sports, S = BK.Store;
  var LIGNES_MAX = 40, GARDE = 'bk_phrase';
  /** t : le texte ; l : un ticket par pari {brut, t, lu, rep, f…} ; forme : celui ouvert dans le
   *  formulaire ; faits : enregistrés à l'instant ; aide : exemples montrés ; rec : dictée en cours, micro : ouvert. */
  var E = { t: '', l: [], forme: null, faits: [], aide: false, rec: null, micro: false, msg: '', livre: '', root: null };
  function ico(n) { return BK.UI.ico(n); }
  function cur() { return S.state.settings.currency; }
  function fr(v) { return v == null ? '' : String(v).replace('.', ','); }
  /** « 2,10 », comme sur un ticket ; une cote à trois décimales reste entière. */
  function cote2(v) { return v == null ? '' : fr(+(+v).toFixed(2) === +v ? (+v).toFixed(2) : v); }
  function enPause() { return !!(S.pause && S.pause()); }

  /* ── Ce que la phrase peut citer ──────────────────────────────────────── */
  var cache = null;
  S.on(function (raison) { if (raison !== 'sync') cache = null; });

  /** Les matchs des programmes ouverts à ce compte ; aucun pendant une pause. Des mille matchs du jour, ceux qu'on joue ici :
   *  une réserve ou une équipe de jeunes porte le nom d'un grand club. Les autres sont retrouvés après coup (js/liens.js). */
  function matchs() {
    var out = [], hier = Date.now() - 24 * 3600e3, Pr = BK.Prog, mi = null;
    if (enPause()) return out;
    if (BK.Caps && BK.Caps.mu) {
      BK.MU.state.cards.forEach(function (c) { out.push({ sport: 'Tennis', comp: c.tournament, a: c.pa, b: c.pb, start: c.start, day: c.day, done: !!c.start && c.start < hier, mu: c }); });
    }
    if (Pr && Pr.ok()) {
      Pr.visibles().forEach(function (e) {
        if (Pr.deResultats(e.id) && (Pr.aPart(e.a) || Pr.aPart(e.b) || !BK.Resultats.connu(e, mi || (mi = Pr.miennes())))) return;
        out.push({ sport: e.sport, comp: e.comp, a: e.a, b: e.b, start: e.start, day: e.day, done: !!e.done, ev: e });
      });
    }
    return out;
  }
  function nomsDes(ms) {
    var l = [];
    ms.forEach(function (m) { ['A', 'B'].forEach(function (c) { l.push({ nom: c === 'A' ? m.a : m.b, sport: m.sport, genre: 'camp', rang: 0, match: m, camp: c }); }); });
    return l;
  }
  /** Noms, matchs, compétitions, sites… : relus seulement quand les paris ou les programmes ont changé. */
  function contexte() {
    var C = BK.Caps || {}, cle = [S.mode, C.mu, C.acces, enPause(), BK.MU.state.at, BK.MU.state.cards.length, BK.Prog && BK.Prog.gen()].join('|');
    if (!cache || cache.cle !== cle) {
      var ms = matchs(), noms = [], vus = Object.create(null), comps = [];
      function note(nom, sport, genre) {
        var k = genre + '|' + sport + '|' + U.normName(nom);
        if (!nom || vus[k]) return;
        vus[k] = 1;
        if (genre === 'comp') comps.push({ nom: nom, sport: sport }); else noms.push({ nom: nom, sport: sport, genre: genre, rang: 1 });
      }
      S.state.bets.slice().reverse().forEach(function (b) {
        (b.selections || []).forEach(function (s) {
          var sp = SP.ofSel(s, b), c = BK.Settle.campsOf(s) || (s.event && s.mk && !M.surJoueur(s.mk) && !BK.Precis.multi(s.mk) && M.seul(s.mk, sp) ? [s.event] : []);
          c.forEach(function (n) { note(n, sp, 'camp'); });
          M.joueurs(s.mk).forEach(function (n) { note(n, sp, 'joueur'); });
          note(s.comp, sp, 'comp');
        });
      });
      var vue = S.vue(S.bkParDefaut());
      cache = { cle: cle, lus: Object.create(null), noms: noms, o: {
        matchs: ms, noms: BK.Noms.index(nomsDes(ms).concat(noms)), comps: P.competitions(comps), livres: U.books(S.state.settings),
        tags: BK.Regles.tags().map(function (t) { return t.nom; }), unite: BK.Stats.unite(vue), bankroll: BK.Stats.currentBankroll(vue)
      } };
    }
    cache.o.now = Date.now(); cache.o.auj = U.today(); cache.o.sport = BK.Form.lastSport(); cache.o.impose = null;
    return cache.o;
  }
  /** Le même, avec les matchs des derniers jours. À part : sans jour ni résultat dit, une affiche d'hier se mêlerait à celles de ce soir. */
  function contextePasse() {
    var o = contexte(), g = BK.Passes.gen();
    if (!cache.p || cache.p.gen !== g) {
      var vus = Object.create(null), l = BK.Passes.liste().map(function (c) { vus[c.key] = 1; return { sport: 'Tennis', comp: c.tournament, a: c.pa, b: c.pb, start: null, day: c.day, done: true, passe: true, mu: c }; });
      var ms = o.matchs.filter(function (m) { return !(m.mu && vus[m.mu.key]); }).concat(l);
      cache.p = { gen: g, matchs: ms, noms: l.length ? BK.Noms.index(nomsDes(ms).concat(cache.noms)) : null };
    }
    return cache.p.noms && Object.assign({}, o, { matchs: cache.p.matchs, noms: cache.p.noms });
  }
  /** Un pari de tennis déjà joué, dont une ligne n'est reliée à rien : son match est peut-être dans les derniers jours. */
  function dejaJoue(d) {
    return !!d && BK.Passes.ouvert() && !!(d.statut || (d.jour && d.jour < U.today())) && d.lignes.some(function (s) { return !s.match && !s.titre && (!s.sur || s.sport === 'Tennis'); });
  }
  /** Une phrase que la lecture ne supporte pas n'est « pas un pari » : jamais l'ancien ticket resté à l'écran. */
  function sure(t, o) { try { return P.lire(t, o); } catch (e) { console.warn('[bk] phrase', e); return null; } }
  /** Lit la phrase, avec les réponses de l'écran s'il y en a : {d, passe (relue avec les matchs déjà joués), gen}. */
  function lirePhrase(t, impose) {
    var o = Object.assign({}, contexte(), { impose: impose }), d = sure(t, o), g = BK.Passes.gen(), q, e;
    if (!dejaJoue(d)) return { d: d };
    BK.Passes.load().then(function () { if (BK.Passes.gen() !== g) redessiner(); });
    q = contextePasse();
    e = q && sure(t, Object.assign(q, { impose: impose }));
    return { d: e && e.lignes.some(function (s) { return s.match && s.match.passe; }) ? e : d, passe: true, gen: g };
  }
  /** La phrase seule, sans les réponses de l'écran. Gardée : une liste collée est relue à chaque touche. */
  function lireNu(t) {
    contexte();
    var k = cache.lus[t];
    if (!k || (k.passe && k.gen !== BK.Passes.gen())) k = cache.lus[t] = lirePhrase(t, null);
    return k.d;
  }

  /* ── Le texte → un ticket par pari ────────────────────────────────────── */
  /** Un nom ou un marché, et de l'argent ou une cote : un pari à lui seul. */
  function plein(d) { return !!d && d.lignes.some(function (s) { return !s.rien; }) && (mis(d) || !!d.cote || d.lignes.some(function (s) { return s.odds; })); }
  function mis(d) { return !!d && (d.mise != null || d.unites != null || d.part != null); }
  function grouper(t) {
    var l = t.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, LIGNES_MAX);
    if (l.length > 1) {
      var lus = l.map(lireNu), mises = lus.filter(mis).length;
      // Un ticket recopié (le match, le pari, la cote et la mise à la ligne), ou un combiné, un match par ligne : un seul pari.
      if ((!plein(lus[0]) && lus.filter(plein).length < 2) || (/\bcombi|\bmultiple\b/i.test(t) && mises < 2)) return [{ brut: l.join('\n'), t: l.join(', ') }];
    }
    return l.map(function (x) { return { brut: x, t: x }; });
  }
  /** Texte changé : les lignes intactes gardent leur ticket, celle qu'on écrit garde sa place. */
  function decouper() {
    var restes = E.l.slice(), l = grouper(E.t).map(function (g) {
      for (var k = 0; k < restes.length; k++) if (restes[k].t === g.t) return restes.splice(k, 1)[0];
      return { brut: g.brut, t: g.t, neuf: true };
    });
    E.l = l.map(function (x) {
      if (!x.neuf) return x;
      var a = restes.shift() || { rep: reponses() };
      a.brut = x.brut; a.t = x.t; a.cle = null;
      return a;
    });
  }
  /** Ce que l'écran a demandé en plus de la phrase. lignes : par bout de phrase. */
  function reponses(garde) { return { cote: null, mise: null, livre: garde ? garde.livre : null, bk: garde ? garde.bk : null, lignes: {} }; }

  /* ── Un ticket : ce qui est lu, ce qui manque, le brouillon du formulaire ─ */
  function calculer(x) {
    var nu = lireNu(x.t), cle = cleDe(x);
    if (x.cle === cle && x.gen === cache) return;
    x.gen = cache;
    x.lu = nu;
    if (!nu) { x.rep = reponses(x.rep); x.cle = cle; x.f = x.d = null; return; }
    // Un autre match : les réponses données pour le précédent ne valent plus (sauf le même texte, relié entre-temps). Une valeur redite dans la phrase l'emporte.
    var qui = nu.lignes.map(function (s) { return [s.nomA, s.nomB, s.seul, s.mk && s.mk.player].join('|'); }).join('/'), dit = [nu.mise, nu.unites, nu.part].join('|'), c = coteDite(nu);
    if (x.qui != null && x.qui !== qui && x.tq !== x.t) x.rep = reponses(x.rep);
    if (x.dit != null && x.dit !== dit && mis(nu)) x.rep.mise = null;
    if (x.cote != null && x.cote !== c && c) x.rep.cote = null;
    if (nu.livre && nu.livre !== x.livre) x.rep.livre = null;
    x.qui = qui; x.tq = x.t; x.dit = dit; x.cote = c; x.livre = nu.livre;
    if (Object.keys(x.rep.lignes).length) x.lu = lirePhrase(x.t, x.rep.lignes).d || nu;
    preparer(x);
    x.cle = cleDe(x);
  }
  function cleDe(x) { return JSON.stringify([x.t, x.rep, cache.cle, (cache.lus[x.t] || {}).gen, S.state.bets.length, S.bkParDefaut(), E.livre]); }
  function coteDite(d) { return d.lignes.length > 1 ? d.cote || 0 : d.lignes[0].odds || 0; }
  /** Le brouillon et son formulaire, hors de la page : il contrôle, conseille et enregistre. */
  function preparer(x) {
    x.d = brouillon(x);
    x.hote = document.createElement('div');
    x.f = BK.Form.mount(x.hote, x.d, {
      full: true, saveLabel: 'Enregistrer le pari', linkPicker: BK.Add.lien(), progPicker: BK.Add.choix(), toast: BK.UI.toast,
      onSave: function (raw) { return sauver(x, raw); }
    });
    x.deja = deja(x);
    x.trous = trous(x);
  }

  /** Une ligne lue → une ligne du formulaire. */
  function selection(s) {
    var m = s.match, now = Date.now(), mk = s.mk || { type: 'other' }, libre = s.mk ? '' : s.texte || '', sel;
    if (m && m.mu) {
      sel = { mu: BK.Passes.complete(BK.MU.snapshot(m.mu)), mk: mk, market: libre, result: 'pending' };
      sel.odds = mk.type === 'winner' && m.start > now && m.mu.odds ? m.mu.odds[mk.side === 'B' ? 1 : 0] || null : null;
    } else if (m) {
      sel = BK.Prog.legFromEvent(m.ev, mk, now);
      if (!s.mk) sel.market = libre;
    } else if (s.titre) {
      sel = { sport: s.sport, comp: s.comp, event: s.comp, market: 'Vainqueur', pick: s.nomA, mk: mk };
    } else {
      sel = { sport: s.sport, comp: s.comp || '', event: s.nomA && s.nomB ? s.nomA + ' - ' + s.nomB : s.nomA || '', market: '', pick: libre, mk: mk };
    }
    return sel;
  }
  function brouillon(x) {
    var d = x.lu, r = x.rep, seule = d.lignes.length === 1, auj = U.today(), jour = d.jour, joue = null;
    x.auto = false;
    var sels = d.lignes.map(function (s) {
      var sel = selection(s), prog = U.num(sel.odds);
      sel.odds = seule && r.cote != null ? U.num(r.cote) : s.odds || null;
      // Aucune cote dite : celle du programme, à vérifier. Pas à côté d'une cote totale : ce serait une moyenne, pas celle du ticket.
      if (sel.odds == null && prog > 1 && !d.cote && (seule ? r.cote == null : true)) { sel.odds = prog; x.auto = true; }
      // Déjà joué : le jour du match, même si la phrase le dit à un jour près.
      if (s.match && (s.match.passe ? !joue : !jour)) jour = s.match.day;
      if (s.match && s.match.passe) joue = joue || jour;
      return sel;
    });
    return {
      selections: sels, bookmaker: r.livre != null ? r.livre : d.livre || S.state.settings.defaultBook || E.livre || '',
      stake: r.mise != null ? U.num(r.mise) : d.mise, totalOdds: seule ? null : r.cote != null ? U.num(r.cote) : d.cote,
      isLive: d.live || d.lignes.some(function (s) { return s.match && !d.statut && s.match.start && s.match.start <= Date.now() && !(s.match.mu && BK.Passes.resultat(s.match.mu)); }), isFreebet: d.freebet, isBoost: d.boost || !!d.base, baseOdds: d.base,
      status: d.statut || 'pending', cashoutAmount: d.cashout, cashback: d.cashback,
      betDate: jour && jour < auj ? jour : auj, eventDate: jour || '',
      tipster: d.source || 'Perso', confidence: d.confiance, estimatedProb: d.proba, tags: d.tags, bk: r.bk != null ? r.bk : undefined, source: 'manual'
    };
  }
  /** La cote du pari : tapée, dite, du programme, ou le produit des lignes d'un combiné. */
  function coteDe(d) {
    var t = U.num(d.totalOdds), o = d.selections.map(function (s) { return U.num(s.odds); });
    return t > 1 ? t : o.every(function (v) { return v > 1; }) ? +o.reduce(function (a, v) { return a * v; }, 1).toFixed(2) : null;
  }
  /** Le camp joué n'a pas de nom (« victoire contre Ruud ») : le pari ne se dit pas sans lui. */
  function sansNom(s) { return !s.match && !s.titre && !!s.mk && !s.nomB && !M.seul(s.mk, s.sport); }
  /** « victoire contre Ruud » : il manque le camp joué ; « PSG ne gagne pas » : il manque l'adversaire. */
  function ditContre(x) { return /\b(?:contre|face a|vs)\b/.test(M.plat(x.t || '')); }
  /** Ce qui manque pour enregistrer : [{k, i}]. */
  function trous(x) {
    var out = [];
    x.lu.lignes.forEach(function (s, i) {
      if (!s.rien && !s.sport) out.push({ k: 'sport', i: i });
      if (s.seul && s.rien) out.push({ k: 'pari', i: i });
      else if (!s.match && !s.nomA && !s.joueur) out.push({ k: 'match', i: i });
      else if (!s.mk && !s.texte) out.push({ k: 'pari', i: i });
      else if (sansNom(s)) out.push({ k: !ditContre(x) ? 'face' : SP.individuel(s.sport || 'Tennis') ? 'qui' : 'equipe', i: i });
      else if (s.deduit) out.push({ k: 'camp', i: i });
    });
    if (!(coteDe(x.d) > 1) && x.d.status !== 'void') out.push({ k: 'cote' });
    if (!(x.d.stake > 0)) out.push({ k: 'mise' });
    return out;
  }
  function deja(x) {
    var d = x.d, l = x.lu.lignes;
    if (!(d.stake > 0)) return null;
    return BK.Add.dejaLa({ stake: d.stake, totalOdds: coteDe(d), eventDate: d.eventDate, selections: l.map(function (s) { return { event: s.nomA && s.nomB ? s.nomA + ' - ' + s.nomB : s.nomA, mk: s.mk, odds: s.odds }; }) });
  }

  /* ── Affichage ────────────────────────────────────────────────────────── */
  function quand(m) {
    var j = m.day ? U.dayDiff(U.today(), m.day) : null, h = m.mu ? m.mu.time || '' : '';
    if (!h && m.start) try { h = new Date(m.start).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }); } catch (_) { h = ''; }
    return [j === 0 ? 'aujourd\'hui' : j === 1 ? 'demain' : j === -1 ? 'hier' : m.day ? U.fdate(m.day) : '', h].filter(Boolean).join(' ');
  }
  function puce(act, v, i, nom, on) { return '<button type="button" class="chip-b" data-xp="' + act + '" data-v="' + esc(v) + '" data-i="' + i + '" aria-pressed="' + !!on + '">' + esc(nom) + '</button>'; }
  function question(titre, corps, vide) { return '<div class="xp-q' + (vide ? ' vide' : '') + '"><span>' + titre + '</span><div class="xp-qc">' + corps + '</div></div>'; }
  function saisie(k, i, ex, dit) { return '<input class="xp-i" data-xp-f="' + k + '" data-i="' + i + '" value="' + esc(dit || '') + '" placeholder="' + esc(ex) + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done">'; }

  /** « Relié au programme » ; d'un match fini, ce que donne le pari. */
  function relie(x, s, ouvert) {
    var m = s.match, v = m.mu && BK.Passes.verdict(m.mu, s.mk, x.d), f;
    if (!v) return '<small class="xp-r">' + ico('check') + (m.mu ? 'Relié au programme MatchUp' : 'Relié au programme') + '</small>';
    if (ouvert) return '<small class="xp-r">' + ico('check') + 'Relié à un match déjà joué</small>';
    f = BK.Form.finiDit(v, s.mk, { statut: x.lu.statut, combi: x.lu.lignes.length > 1, bookmaker: x.d.bookmaker });
    return '<small class="' + (f.ton === 'ok' ? 'xp-r' : f.ton === 'warn' ? 'xp-w' : '') + '">' + f.html.replace(/^✓ /, ico('check')) + '</small>';
  }
  /** Une ligne du ticket : le pari d'abord, comme dans l'historique ; puis le match, et ce qu'il faut encore dire. */
  function ligneHTML(x, s, i) {
    var I = SP.info(s.sport || 'Autre'), m = s.match, r = x.rep.lignes[s.bout] || {}, h = '', multi = x.lu.lignes.length > 1;
    var match = s.nomA && s.nomB ? s.nomA + ' – ' + s.nomB : s.titre ? '' : s.nomA, txt = s.mk && !s.rien ? M.describe(s.mk, s.nomA || '?', s.nomB || 'l\'adversaire', s.sport) : { market: s.titre ? 'Vainqueur' : '', pick: s.texte || '' };
    var ouvert = s.deduit || sansNom(s), titre = s.rien ? s.seul || 'Quel match ?' : ouvert ? match : txt.pick || match || 'Ton pari';
    var sous = [ouvert || titre === match || (M.surJoueur(s.mk) && !match) ? '' : match, txt.market && !M.surJoueur(s.mk) && !s.rien ? txt.market : '', s.comp || '', m ? quand(m) : ''].filter(Boolean);
    h += '<div class="xp-l"><span class="flag" aria-hidden="true">' + (s.rien && !s.seul ? '❔' : m && m.mu && window.tFlag ? window.tFlag(m.mu.tournament, m.mu.country) : SP.icon(s.sport || 'Autre')) + '</span>' +
      '<div class="xp-m"><b>' + esc(titre) + '</b>' + (s.incertain && !ouvert ? ' <span class="badge b-amber">à vérifier</span>' : '') +
      (sous.length ? '<small>' + esc(sous.join(' · ')) + '</small>' : '') +
      (m ? relie(x, s, ouvert) : s.joueur && !match && !x.lu.statut && x.d.selections[i] && BK.Liens.promet(x.d.selections[i], {}) ? '<small class="xp-r">' + ico('check') + 'Le site trouve son match et règle le pari tout seul</small>' : '') +
      (m && m.mu ? '<small>' + BK.Form.brefHTML(m.mu, ouvert ? null : BK.Stats.side({ mk: s.mk })) + '</small>' : '') +
      (s.corrige && s.corrige.length ? '<small class="xp-x">' + s.corrige.map(function (c) { return 'Compris « ' + esc(c.nom) + ' » pour « ' + esc(c.dit) + ' »'; }).join('<br>') + '</small>' : '') +
      (s.reste && s.reste.length ? '<small class="xp-x">Pas compris : « ' + esc(s.reste.join(' », « ')) + ' »</small>' : '') + '</div>' +
      (multi && x.d.selections[i] && x.d.selections[i].odds ? '<span class="mono xp-o">' + U.odds(x.d.selections[i].odds) + '</span>' : '') + '</div>';
    // Deux paris du même match dits d'une traite (« les deux marquent et plus de 2,5 buts ») : ce qui manque se demande une fois.
    if (i > 0 && x.lu.lignes[i - 1].bout === s.bout) return h;
    // Foot ou rugby ? (« Toulouse »)
    if (s.sports.length > 1 || r.parmi) {
      h += question('Quel sport ?', (s.sports.length > 1 ? s.sports : r.parmi).map(function (n) { return puce('sport', n, s.bout, n, n === s.sport); }).join(''));
    } else if (!s.rien && (!s.sur || r.sport)) {
      // Deux noms inconnus : rien ne dit le sport. Le dernier saisi est proposé, on peut en changer.
      h += question('Quel sport ?', '<select class="xp-i" data-xp-f="sport" data-i="' + s.bout + '">' + (s.sport ? '' : '<option value="">Choisir…</option>') + BK.Form.sportOptions(s.sport || 'Autre').replace(s.sport ? '' : ' selected', '') + '</select>', !s.sport);
    }
    if (s.rien) return h + (s.seul ? question('Quel pari sur ' + esc(s.seul) + ' ?', saisie('ajout', s.bout, 'buteur, plus de 24,5 points…', r.dit), true) : question('Quel match ?', saisie('avant', s.bout, I.exA + ' - ' + I.exB, r.dit), true));
    if (!s.mk && !s.texte) h += question('Quel pari ?', saisie('ajout', s.bout, 'plus de 2,5 buts…', r.dit), true);
    // Le camp : demandé s'il n'est pas sûr ; après la réponse, on peut encore en changer.
    if (s.deduit || r.choix) {
      var gagne = s.mk && ['winner', 'res', 'dnb'].indexOf(s.mk.type) !== -1, dit = s.deduit ? null : r.choix, inv = s.envers;
      h += question(gagne ? 'Qui gagne ?' : 'Pour qui ?', ['A', 'B'].map(function (c) {
        var camp = inv ? (c === 'A' ? 'B' : 'A') : c, nom = c === 'A' ? s.nomA : s.nomB;
        return nom ? puce('choix', camp, s.bout, nom, dit === camp) : '';
      }).join('') + (gagne && I.draw && s.mk.type === 'res' ? puce('choix', 'X', s.bout, 'Match nul', dit === 'X') : ''), s.deduit);
    }
    // L'exemple n'est pas l'équipe déjà dite : « Contre qui joue Paris Saint-Germain ? », « OM ».
    if (sansNom(s)) return h + question((ditContre(x) ? 'Qui joues-tu contre ' : 'Contre qui joue ') + esc(s.nomA) + ' ?', saisie('avant', s.bout, BK.Resultats.memeNom(s.nomA, I.exA) || (I.exA === 'PSG' && /^paris/i.test(s.nomA)) ? I.exB : I.exA, r.dit), true);
    // L'adversaire, le match d'un pari sur un joueur : facultatifs. Un lien, puis un champ.
    var k = r.k === 'match' || r.k === 'contre' ? r.k : !m && !s.titre && (s.joueur ? !match : s.nomA && !s.nomB) ? (s.joueur ? 'match' : 'contre') : '';
    // « PSG bat Lyon et Dembélé buteur » : sans doute le même match. D'un geste, jamais tout seul.
    var y = k === 'match' && !r.ouvre && x.lu.lignes.filter(function (l) { return l !== s && l.nomA && l.nomB && l.sport === s.sport; })[0], meme = y && y.nomA + ' - ' + y.nomB;
    if (meme && (!r.k || r.dit === meme)) h += question('Quel match ?', puce('meme', meme, s.bout, y.nomA + ' – ' + y.nomB, r.dit === meme) + puce('autre', k, s.bout, 'Un autre'));
    else if (k && (r.k || r.ouvre || M.duo(s.mk))) h += question(k === 'match' ? 'Quel match ?' : 'Contre qui ?', saisie(k, s.bout, k === 'match' ? I.exA + ' - ' + I.exB : U.normName(s.nomA).indexOf(U.normName(I.exB)) !== -1 ? I.exA : I.exB, r.dit));
    else if (k) h += '<button type="button" class="lnk xp-plus" data-xp="preciser" data-i="' + s.bout + '" data-v="' + k + '">' + ico('plus') + (k === 'match' ? 'Quel match ?' : 'Contre qui ?') + '</button>';
    return h;
  }
  /** Ce que la phrase dit d'autre : freebet, live, date, résultat, stratégie… */
  function etiquettes(x) {
    var d = x.lu, l = [], ST = U.STATUS;
    if (d.statut) l.push(BK.UI.badge(d.statut) + (d.cashout ? ' <span class="badge b-gray">' + esc(U.money(d.cashout, cur())) + '</span>' : ''));
    function b(t) { l.push('<span class="badge b-gray">' + t + '</span>'); }
    if (d.freebet) b(ico('gift') + 'Freebet');
    if (x.d.isLive) b('Live');
    if (x.d.isBoost) b('Cote boostée' + (d.base ? ' (avant : ' + U.odds(d.base) + ')' : ''));
    if (d.jour && !d.lignes.some(function (s) { return s.match; })) b(ico('calendar') + esc(quand({ day: d.jour })));
    if (d.cashback) b('Cashback ' + esc(U.money(d.cashback, cur())));
    if (d.confiance) b('Confiance ' + '★'.repeat(d.confiance));
    if (d.proba) b('Ta proba : ' + U.fr(d.proba, 0) + ' %');
    if (d.source) b('Vu chez ' + esc(d.source));
    d.tags.forEach(function (t) { b(ico('flag') + esc(t)); });
    return ST && l.length ? '<div class="xp-e">' + l.join('') + '</div>' : '';
  }
  function champHTML(k, titre, corps) { return '<label class="f xp-c" data-xp-c="' + k + '"><span>' + titre + '</span>' + corps + '</label>'; }
  /** Les champs sans leurs valeurs (posées par champs) : la grille reste en place, une liste ouverte ne se referme pas. */
  function champsHTML(x) {
    var d = x.d, combi = d.selections.length > 1;
    var livres = U.books(S.state.settings), choisi = d.bookmaker;
    if (choisi && livres.indexOf(choisi) === -1 && choisi !== 'Autre') livres = livres.concat([choisi]);
    return '<div class="xp-g">' +
      champHTML('cote', combi ? 'Cote totale' : 'Cote', '<input data-xp-f="cote" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="1,85">') +
      champHTML('mise', (d.isFreebet ? 'Freebet' : 'Mise') + ' (' + esc(U.money(0, cur(), 0).replace(/[\d\s,.\u00a0]/g, '')) + ')', '<input data-xp-f="mise" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="10">') +
      champHTML('livre', 'Site', '<select data-xp-f="livre"><option value="">Choisir…</option>' + livres.concat(['Autre']).map(function (b) { return BK.Form.opt(b, b); }).join('') + '</select>') +
      (S.multi() ? champHTML('bk', 'Bankroll', '<select data-xp-f="bk">' + S.bankrolls().map(function (b) { return BK.Form.opt(b.id, b.nom); }).join('') + '</select>') : '') + '</div>';
  }
  function misesHTML(x) {
    var u = contexte().unite, h = '', manque = x.trous.some(function (t) { return t.k === 'mise'; });
    // La mise manque : une unité d'un geste. « 2 unités » dites sans unité réglée : on le dit.
    if (manque && u > 0) h += '<div class="mises">' + [0.5, 1, 2, 3].map(function (n) { return '<button type="button" class="chip-b" data-xp="mise" data-v="' + +(n * u).toFixed(2) + '" title="' + esc(U.money(n * u, cur())) + '">' + (n === 0.5 ? '½' : n) + '\u00a0u</button>'; }).join('') + '</div>';
    else if (manque && x.lu.unites) h += '<p class="warnline">Tu parles en unités, mais la tienne n\'est pas encore réglée. <button type="button" class="lnk" data-act="go" data-view="set">Dire ce que vaut 1 unité</button></p>';
    return h;
  }
  var NOMS = { sport: 'le sport', pari: 'ton pari', match: 'le match', qui: 'le nom de ton joueur', equipe: 'le nom de ton équipe', face: 'l\'adversaire', camp: 'ton choix', cote: 'la cote', mise: 'la mise' };
  /** « ton choix, la mise et la cote » ; '' quand tout est dit. */
  function manqueDit(x) {
    var l = [];
    x.trous.forEach(function (y) { var n = NOMS[y.k]; if (l.indexOf(n) === -1) l.push(n); });
    return l.length > 1 ? l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1] : l[0] || '';
  }
  function piedHTML(x) {
    var dit = manqueDit(x);
    return (dit ? '<span class="xp-mq">' + ico('edit') + 'Il manque ' + dit + '</span>' : '') +
      (!dit && x.auto ? '<span class="xp-mq">Cote du programme : mets celle de ton ticket si elle est différente</span>' : '') +
      (x.deja ? '<span class="xp-mq">' + ico('alert') + 'Un pari identique est déjà dans ta liste (même match, même mise, même cote)' +
        // Dans une liste, le ticket est replié, sans son bouton : le doublon voulu s'enregistre d'ici.
        (x.el.classList.contains('serre') ? '. <button type="button" class="lnk" data-xp="ok">Enregistrer quand même</button>' : '') + '</span>' : '');
  }
  /** serre : dans une liste, seulement ce qui alerte (limite dépassée, black list…). */
  function aideHTML(x, serre) {
    if (serre) {
      var d = document.createElement('div');
      d.innerHTML = x.f.aide();
      return Array.from(d.querySelectorAll('.warnline')).map(function (w) { return w.outerHTML; }).join('');
    }
    var fb = x.d.isFreebet && x.hote.querySelector('select[name=fbId]'), o = fb && fb.options[fb.selectedIndex];
    return x.f.aide() + (o && o.value ? '<div class="hintline">' + ico('gift') + ' Pris dans ton portefeuille : ' + esc(o.textContent) + '</div>' : '');
  }

  /** Le HTML d'une zone n'est remplacé que s'il change ; le champ en cours de frappe garde le doigt et le curseur. */
  function poser(z, html) {
    if (z._h === html) return;
    var a = document.activeElement, dedans = a && a !== z && z.contains(a) ? a : null, f = dedans && dedans.dataset.xpF, i = dedans && dedans.dataset.i, p = dedans && dedans.selectionStart;
    z._h = html; z.innerHTML = html;
    if (!f) return;
    var n = z.querySelector('[data-xp-f="' + f + '"]' + (i != null ? '[data-i="' + i + '"]' : ''));
    if (n) { n.focus({ preventScroll: true }); try { if (p != null) n.setSelectionRange(p, p); } catch (_) { /* liste */ } }
  }
  function zone(el, n) { return el.querySelector('[data-xp-z="' + n + '"]'); }
  /** Les champs du ticket et leurs valeurs ; celui qu'on tape garde son curseur. */
  function champs(x) {
    var z = zone(x.el, 'champs'), d = x.d, v = {
      cote: x.rep.cote != null ? fr(x.rep.cote) : cote2(coteDe(d)), mise: fr(x.rep.mise != null ? x.rep.mise : d.stake),
      livre: d.bookmaker || '', bk: S.multi() ? S.bkDe({ bk: d.bk != null ? d.bk : S.bkParDefaut() }) : ''
    };
    poser(z, champsHTML(x));
    Object.keys(v).forEach(function (k) {
      var c = z.querySelector('[data-xp-f="' + k + '"]');
      if (!c || c.value === v[k]) return;
      var p = c === document.activeElement && c.tagName === 'INPUT' ? c.selectionStart : null;
      c.value = v[k];
      if (p != null) c.setSelectionRange(p, p);
    });
    poser(zone(x.el, 'mises'), misesHTML(x));
  }
  /** Le ticket : ses zones se mettent à jour, ses boutons restent en place (un doigt déjà posé n'est jamais perdu). */
  function ticket(x) {
    if (!x.el) {
      x.el = document.createElement('div');
      x.el.className = 'xp-t';
      x.el.innerHTML = '<p class="xp-brut" data-xp-z="brut" hidden></p><div data-xp-z="lignes"></div><div class="xp-res" data-xp-z="resume"></div><div data-xp-z="champs"></div><div data-xp-z="mises"></div><div class="aid" data-xp-z="aide"></div><p class="xp-mqs" role="status" data-xp-z="pied"></p>' +
        '<div class="xp-f"><button type="button" class="btn btn-primary" data-xp="ok">' + ico('check') + '<span>Enregistrer</span></button><button type="button" class="btn btn-ghost" data-xp="modifier">' + ico('sliders') + '<span>Modifier</span></button></div>';
      x.el._x = x;
    }
    if (!x.lu) return x.el;
    x.el.classList.toggle('incomplet', x.trous.length > 0);
    // Dans une liste, un pari complet tient en deux lignes ; « Ajuster » rouvre ses champs.
    x.el.classList.toggle('serre', E.l.length > 1 && !x.plus && !x.trous.length);
    poser(zone(x.el, 'lignes'), x.lu.lignes.map(function (s, i) { return ligneHTML(x, s, i); }).join('') + etiquettes(x));
    champs(x);
    suite(x);
    return x.el;
  }
  /** Ce qui suit une valeur tapée : conseils, manques, étiquettes des champs. */
  function suite(x) {
    var manque = {};
    x.trous.forEach(function (t) { manque[t.k] = 1; });
    x.el.querySelectorAll('[data-xp-c]').forEach(function (l) { l.classList.toggle('vide', !!manque[l.dataset.xpC]); });
    poser(zone(x.el, 'resume'), '<span>' + esc(U.money(x.d.stake, cur())) + ' à ' + U.odds(coteDe(x.d)) + (x.d.bookmaker ? ' · ' + esc(x.d.bookmaker) : '') + '</span><button type="button" class="lnk" data-xp="ajuster">Ajuster</button>');
    poser(zone(x.el, 'aide'), aideHTML(x, x.el.classList.contains('serre')));
    poser(zone(x.el, 'pied'), piedHTML(x));
  }

  function exemples() {
    var u = contexte().unite > 0;
    return ['Sinner bat Ruud, 20 € à 1,85 chez Winamax', 'PSG - OM plus de 2,5 buts, ' + (u ? '2 u' : '15 €') + ' à 1,75', 'Mbappé buteur, 10 € à 2,10', 'Combiné Sinner et Alcaraz gagnent, 10 € à 2,10'];
  }
  function aidePage() {
    return '<p class="hint">Écris comme tu parles : le match, ton choix, la mise, la cote. Touche un exemple pour voir :</p>' +
      exemples().map(function (t) { return '<button type="button" class="xp-ex" data-xp="exemple">' + esc(t) + '</button>'; }).join('') +
      '<p class="hint">Plusieurs paris ? Un par ligne : colle ta liste. Tu peux aussi dire « freebet », « live », « demain », « hier, gagné », « confiance 4 » ou « #ma-stratégie ».' +
      (BK.Finaux.ouvert() ? ' Un pari ' + (BK.Resultats.suivis().length ? '' : 'de tennis ') + '« d\'hier » ou « de samedi » retrouve son match et se règle tout seul.' : '') +
      (Rec() ? ' Ta voix est transcrite par ton navigateur ou ton téléphone : le site n\'en reçoit que le texte.' : ' Le micro de ton clavier marche aussi.') + '</p>';
  }
  function faitsHTML() {
    return E.faits.map(function (f) {
      var b = S.state.bets.find(function (y) { return y.id === f.id; });
      if (!b) return '';
      return '<div class="xp-ok">' + ico('check') + '<span><b>' + esc(BK.UI.title(b)) + '</b> · ' + esc(U.money(b.stake, cur())) + ' à ' + U.odds(BK.Stats.oddsOf(b)) + '</span>' +
        '<button type="button" class="lnk" data-xp="voir" data-id="' + esc(b.id) + '">Voir</button><button type="button" class="lnk muted" data-xp="annuler" data-id="' + esc(b.id) + '">Annuler</button></div>';
    }).join('');
  }

  function champ() { return E.root.querySelector('[data-xp-z=t]'); }
  /** Le champ suit le texte, sans barre de défilement. */
  function hauteur() { var t = champ(); t.style.height = 'auto'; if (t.scrollHeight) t.style.height = t.scrollHeight + 'px'; }
  function monter(hote) {
    hote.innerHTML = '<section class="card xp" aria-labelledby="xp-h"><div class="card-h"><h3 id="xp-h">' + ico('zap') + (Rec() ? 'Écris ou dicte ton pari' : 'Écris ton pari en une phrase') + '</h3>' +
      '<button type="button" class="lnk muted" data-xp="aide" aria-expanded="false">Exemples</button><button type="button" class="lnk" data-xp="retour" hidden>Revenir à la phrase</button></div>' +
      '<div class="xp-in"><textarea data-xp-z="t" rows="1" placeholder="Sinner bat Ruud, 20 € à 1,85" aria-labelledby="xp-h" enterkeyhint="done" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="6000"></textarea>' +
      '<button type="button" class="xp-b" data-xp="vider" aria-label="Effacer la phrase" hidden>' + ico('x') + '</button>' +
      (Rec() ? '<button type="button" class="xp-b xp-mic" data-xp="mic" aria-label="Dicter ton pari" aria-pressed="false">' + ico('mic') + '</button>' : '') + '</div>' +
      '<p class="xp-etat" role="status" data-xp-z="etat" hidden></p><div class="xp-aide" data-xp-z="aide-page" hidden></div>' +
      '<div data-xp-z="tickets"></div><div data-xp-z="tout" hidden></div><div data-xp-z="forme" hidden></div><div data-xp-z="faits"></div></section>';
    E.root = hote.firstChild;
    E.root.addEventListener('click', clic);
    E.root.addEventListener('input', frappe);
    E.root.addEventListener('change', change);
    E.root.addEventListener('keydown', touche);
    E.root.addEventListener('paste', coller);
    E.root.addEventListener('focusin', function (e) { if (e.target === champ()) programmes(); });
    try { E.t = sessionStorage.getItem(GARDE) || ''; } catch (_) { /* pas gardé */ }
    champ().value = E.t;
    decouper();
  }
  /** Une phrase se relie mieux avec les matchs du jour : lus dès qu'on touche au champ. */
  function programmes() {
    if (enPause()) return;
    var l = [];
    if (BK.Caps && BK.Caps.mu) l.push(BK.MU.load());
    if (BK.Prog && BK.Prog.ok()) l.push(BK.Prog.agenda());
    l.forEach(function (p) { Promise.resolve(p).then(redessiner, function () { /* lu sans le programme */ }); });
  }
  var prevu = false;
  function redessiner() {
    if (prevu || !E.root) return;
    prevu = true;
    requestAnimationFrame(function () { prevu = false; U.apresAppui(rendre); });
  }

  function rendre() {
    if (!E.root || E.root.closest('[hidden]')) return;
    var t = champ(), z = zone(E.root, 'tickets'), zf = zone(E.root, 'forme'), za = zone(E.root, 'aide-page');
    if (t.value !== E.t) t.value = E.t;
    E.root.classList.toggle('ouvert', !!E.forme);
    E.root.querySelector('[data-xp=retour]').hidden = !E.forme;
    E.root.querySelector('[data-xp=aide]').hidden = !!E.forme;
    E.root.querySelector('[data-xp=vider]').hidden = !E.t || !!E.rec;
    hauteur();
    // Le formulaire complet, à la place du ticket : rien n'y bouge tant qu'il est ouvert.
    zf.hidden = !E.forme;
    if (E.forme) { if (zf.firstChild !== E.forme.hote) { zf.textContent = ''; zf.appendChild(E.forme.hote); E.forme.f.lire(); } } else if (zf.firstChild) zf.textContent = '';
    E.l.forEach(function (x) { if (x !== E.forme) calculer(x); });
    var lus = E.l.filter(function (x) { return x.lu; }), multi = E.l.length > 1;
    E.root.classList.toggle('multi', multi);
    var voulus = E.forme ? [] : E.l.map(function (x) { return x.lu || multi ? ticket(x) : null; }).filter(Boolean);
    voulus.forEach(function (el, i) { if (z.children[i] !== el) z.insertBefore(el, z.children[i] || null); });
    while (z.children.length > voulus.length) z.removeChild(z.lastChild);
    if (multi) E.l.forEach(function (x) { var b = zone(x.el, 'brut'); b.hidden = false; b.textContent = x.lu ? '« ' + x.brut + ' »' : 'Pas un pari : « ' + x.brut + ' »'; x.el.classList.toggle('rien', !x.lu); });
    else if (E.l[0] && E.l[0].el) { zone(E.l[0].el, 'brut').hidden = true; E.l[0].el.classList.remove('rien'); }
    // Plusieurs paris : les complets s'enregistrent ensemble.
    var tout = zone(E.root, 'tout'), prets = lus.filter(pret);
    tout.hidden = !multi || !!E.forme || !lus.length;
    poser(tout, '<span class="hint">' + lus.length + ' pari' + (lus.length > 1 ? 's lus' : ' lu') + (prets.length < lus.length ? ' · ' + (lus.length - prets.length) + ' à compléter' : '') + '</span>' +
      (prets.length ? '<button type="button" class="btn btn-primary" data-xp="tout">' + ico('check') + (prets.length === lus.length ? 'Tout enregistrer (' + prets.length + ')' : prets.length > 1 ? 'Enregistrer les ' + prets.length + ' complets' : 'Enregistrer le complet') + '</button>' : ''));
    za.hidden = !E.aide || !!E.forme;
    if (E.aide) poser(za, aidePage());
    E.root.querySelector('[data-xp=aide]').setAttribute('aria-expanded', String(E.aide));
    var mic = E.root.querySelector('[data-xp=mic]');
    if (mic) { mic.classList.toggle('on', !!E.rec); mic.classList.toggle('attend', !!E.rec && !E.micro); mic.setAttribute('aria-pressed', String(!!E.rec)); mic.setAttribute('aria-label', E.rec ? 'Arrêter la dictée' : 'Dicter ton pari'); }
    var et = zone(E.root, 'etat'), dit = E.rec ? ecoute() : E.msg || (E.t.length > 14 && !lus.length ? 'Continue : le match, ton choix, la mise et la cote.' : '');
    et.hidden = !dit || !!E.forme;
    if (et.textContent !== dit) et.textContent = dit;
    poser(zone(E.root, 'faits'), E.t || E.forme ? '' : faitsHTML());
  }
  /** Ce que l'écoute attend encore. */
  function ecoute() {
    var x = E.l[E.l.length - 1], m = x && x.lu ? manqueDit(x) : 'x';
    return !E.micro ? 'Un instant… autorise le micro si on te le demande.' : m === 'x' ? 'J\'écoute… dis le match, ton choix, la mise et la cote.' :
      m ? 'J\'écoute… il manque ' + m + '.' : 'C\'est complet ! Tu peux encore dire le site de paris.';
  }
  /** Complet, et pas déjà dans la liste. */
  function pret(x) { return !!x.lu && !x.trous.length && !x.deja; }

  /** Le texte a changé (frappe, dictée, exemple). */
  function ecrire(t) {
    E.t = t; E.msg = '';
    try { if (t) sessionStorage.setItem(GARDE, t); else sessionStorage.removeItem(GARDE); } catch (_) { /* pas gardé */ }
    if (t) E.aide = false;
    decouper();
  }

  /* ── Enregistrer ──────────────────────────────────────────────────────── */
  function enregistrer(x) {
    if (x.envoi) return Promise.resolve(false);
    if (x.trous.length) { viser(x, x.trous[0]); return Promise.resolve(false); }
    x.envoi = true;
    return x.f.envoyer().then(function (ok) { x.envoi = false; return ok; });
  }
  /** Appelé par le formulaire, une fois ses contrôles passés. Une erreur (essai terminé…) y remonte. */
  function sauver(x, raw) {
    var sels = raw.selections;
    // Le micro encore ouvert réécrirait la phrase qu'on vient d'enregistrer.
    if (E.rec) E.rec.couper();
    raw.source = sels.some(function (s) { return s.mu; }) ? 'matchup' : sels.some(function (s) { return s.ev; }) ? 'prog' : 'manual';
    if (raw.status && raw.status !== 'pending') raw.manualLock = true;
    // Match déjà joué : daté de ce jour-là, et réglé tout de suite par son score (js/passes.js).
    var note = BK.Passes.ajouter(raw), bet = note.bet;
    if (raw.bookmaker && raw.bookmaker !== 'Autre' && x.rep.livre != null) E.livre = raw.bookmaker;
    E.faits = [{ id: bet.id, t: x.brut }].concat(E.faits).slice(0, 3);
    E.l = E.l.filter(function (y) { return y !== x; });
    E.forme = null;
    ecrire(E.l.map(function (y) { return y.brut; }).join('\n'));
    var seul = bet.status === 'pending' && bet.selections.every(function (s) { return s.mu ? BK.Caps.autoSettle && s.mk && s.mk.type !== 'other' : s.ev && BK.Prog.regleSeul(s); });
    if (!E.lot) BK.UI.toast('Pari enregistré ✓' + (note.dit || (seul ? ' — il se règlera tout seul après le match' : '')), note.ton);
    // Un autre sport, déjà joué : réglé tout de suite si le score est connu.
    if (bet.selections.some(function (s) { return s.ev; }) && BK.App) BK.App.autoSettle(true);
    if (!E.lot) {
      rendre();
      // Au clavier, le pari suivant s'enchaîne ; au doigt, le clavier ne cache pas la confirmation.
      if (window.matchMedia && matchMedia('(pointer: fine)').matches) champ().focus();
    }
  }
  /** Les paris complets, l'un après l'autre ; on s'arrête au premier refus (essai terminé). */
  async function toutEnregistrer() {
    if (E.lot) return;
    var l = E.l.filter(pret), n = 0;
    E.lot = true;
    try {
      for (var i = 0; i < l.length; i++) {
        calculer(l[i]);                                                     // les alertes et le solde suivent ceux qu'on vient d'enregistrer
        if (!pret(l[i])) continue;
        if (!(await enregistrer(l[i]))) break;
        n++;
      }
    } finally { E.lot = false; }
    if (n) BK.UI.toast(n + ' pari' + (n > 1 ? 's enregistrés' : ' enregistré') + ' ✓', 'ok');
    rendre();
    // Leurs tickets partis, la page raccourcit : sans ce retour, on resterait tout en bas, loin de la confirmation.
    if (n && E.root.getBoundingClientRect().top < 0) E.root.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  /** Le premier trou : on y amène le doigt. */
  function viser(x, t) {
    if (!x.plus) { x.plus = true; rendre(); }
    var q = t.k === 'cote' || t.k === 'mise' ? '[data-xp-f=' + t.k + ']' : '.xp-q.vide input, .xp-q.vide select, .xp-q.vide button', f = x.el.querySelector(q);
    if (f) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }

  /* ── Gestes ───────────────────────────────────────────────────────────── */
  function xDe(n) { var t = n.closest('.xp-t'); return t ? t._x : null; }
  function repondre(x, i, r) { x.rep.lignes[i] = Object.assign({}, x.rep.lignes[i], r); rendre(); }
  function clic(e) {
    var b = e.target.closest('[data-xp]');
    if (!b) return;
    var act = b.dataset.xp, x = xDe(b), i = b.dataset.i;
    // Ce qu'on vient de taper compte avant le bouton touché.
    U.rattraper();
    if (act === 'mic') { if (E.rec) E.rec.cesser(); else dicter(); return; }
    if (act === 'aide') { E.aide = !E.aide; rendre(); return; }
    // Une autre phrase, ou celle-ci qui s'en va : l'écoute ne doit plus rien y écrire.
    if (E.rec && ['ok', 'tout', 'modifier', 'exemple', 'vider', 'annuler'].indexOf(act) !== -1) E.rec.couper();
    if (act === 'exemple') { ecrire(b.textContent); rendre(); champ().focus(); return; }
    if (act === 'vider') { ecrire(''); E.l = []; rendre(); champ().focus(); return; }
    if (act === 'tout') { toutEnregistrer(); return; }
    if (act === 'retour') { E.forme.cle = null; E.forme = null; rendre(); champ().focus(); return; }
    if (act === 'voir') { BK.Fiche.ouvrir(b.dataset.id); return; }
    if (act === 'annuler') {
      var f = E.faits.filter(function (y) { return y.id === b.dataset.id; })[0];
      E.faits = E.faits.filter(function (y) { return y !== f; });
      try { S.deleteBet(b.dataset.id); } catch (err) { BK.UI.toast(err.message, 'err'); return; }
      ecrire(f.t + (E.t ? '\n' + E.t : ''));
      rendre(); champ().focus();
      BK.UI.toast('Pari retiré : ta phrase est revenue', 'info');
      return;
    }
    if (!x) return;
    if (act === 'ok') enregistrer(x);
    else if (act === 'modifier') { E.forme = x; x.cle = null; rendre(); E.root.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    else if (act === 'choix') repondre(x, i, { choix: b.dataset.v });
    else if (act === 'sport') { var s = x.lu.lignes.filter(function (y) { return String(y.bout) === i; })[0], r = x.rep.lignes[i] || {}; repondre(x, i, { sport: b.dataset.v, parmi: s && s.sports.length > 1 ? s.sports : r.parmi }); }
    else if (act === 'mise') { x.rep.mise = b.dataset.v; rendre(); }
    else if (act === 'ajuster') { x.plus = true; rendre(); }
    else if (act === 'meme') { if (b.getAttribute('aria-pressed') === 'true') repondre(x, i, { dit: '', k: null, ajout: null }); else changer(x, 'match', i, b.dataset.v); }
    else if (act === 'preciser' || act === 'autre') {
      repondre(x, i, act === 'autre' ? { ouvre: true, dit: '', k: null, ajout: null } : { ouvre: true });
      var c = x.el.querySelector('[data-xp-f="' + b.dataset.v + '"][data-i="' + i + '"]');
      if (c) c.focus();
    }
  }
  function frappe(e) {
    var t = e.target, f = t.dataset.xpF;
    // On corrige à la main : ce qui est tapé d'abord, puis l'écoute s'arrête, elle l'effacerait.
    if (t === champ()) { ecrire(t.value); if (E.rec) E.rec.couper(); else redessiner(); return; }
    var x = xDe(t);
    if (!x || (f !== 'cote' && f !== 'mise')) return;
    // La valeur tapée : le ticket suit, le champ ne bouge pas sous le doigt.
    x.rep[f] = t.value;
    preparer(x);
    x.cle = null;
    suite(x);
  }
  /* Taper la cote puis toucher « 2 u », c'est aussi quitter le champ de la cote : l'appui d'abord, le dessin ensuite. */
  function change(e) {
    var t = e.target, f = t.dataset.xpF, x = xDe(t);
    if (!x || !f) return;
    if (t.tagName === 'INPUT' && e.type === 'change') { var v = t.value; U.apresAppui(function () { changer(x, f, t.dataset.i, v); }); } else changer(x, f, t.dataset.i, t.value);
  }
  function changer(x, f, i, brut) {
    var v = brut.trim();
    if (f === 'livre' || f === 'bk') { x.rep[f] = brut; if (f === 'livre') E.livre = brut; x.cle = null; rendre(); return; }
    if (f === 'sport') { repondre(x, i, { sport: brut || null }); return; }
    if (f === 'cote' || f === 'mise') { x.cle = null; redessiner(); return; }
    // Le match, l'adversaire, le pari : des mots de plus dans la phrase.
    var r = { dit: v, k: f, avant: null, ajout: null };
    if (v && f === 'avant') r.avant = v; else if (v) r.ajout = (f === 'contre' && !/^(?:contre|vs|face)\b/i.test(v) ? 'contre ' : f === 'match' ? ', ' : '') + v;
    if (!v) { x.rep.lignes[i] = Object.assign({}, x.rep.lignes[i], { dit: '', k: null, avant: null, ajout: null, ouvre: true }); rendre(); return; }
    repondre(x, i, r);
  }
  function touche(e) {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    var t = e.target;
    if (t === champ()) {
      e.preventDefault();
      if (E.rec) E.rec.couper();
      rendre();
      var l = E.l.filter(function (x) { return x.lu; });
      if (!l.length) return;
      var x = l.filter(function (y) { return y.trous.length; })[0];
      // Complet : le bouton prend la main, une seconde Entrée enregistre. Sinon, ce qui manque.
      if (x) viser(x, x.trous[0]);
      else { var b = E.root.querySelector(l.length > 1 ? '[data-xp=tout]' : '.xp-f [data-xp=ok]'); if (!b) return; b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    } else if (t.dataset.xpF && t.tagName === 'INPUT') {
      e.preventDefault();
      var y = xDe(t);
      if (t.dataset.xpF !== 'cote' && t.dataset.xpF !== 'mise') change(e); else { y.cle = null; rendre(); }
      if (y.trous.length) viser(y, y.trous[0]); else y.el.querySelector('.xp-f [data-xp=ok]').focus();
    }
  }
  /** Une capture collée dans la phrase : elle part à la lecture d'image. */
  function coller(e) {
    var f = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(function (x) { return /^image\//.test(x.type); });
    if (f.length && !(e.clipboardData.getData && e.clipboardData.getData('text'))) { e.preventDefault(); BK.Add.capture(f); }
  }

  /* ── Dictée (l'écoute : js/dictee.js) ─────────────────────────────────── */
  function Rec() { return BK.Dictee.moteur(); }
  var CLAVIER = 'Tu peux aussi toucher le champ et utiliser le micro de ton clavier : ça marche pareil.';
  var SOUCIS = {
    'not-allowed': 'Le micro est bloqué pour ce site : autorise-le dans ton navigateur. ' + CLAVIER, 'service-not-allowed': 'La dictée n\'est pas permise ici. ' + CLAVIER,
    'audio-capture': 'Aucun micro trouvé sur cet appareil.', 'network': 'La dictée a besoin d\'internet. ' + CLAVIER, 'language-not-supported': 'Ton navigateur ne sait pas dicter en français. ' + CLAVIER,
    'no-speech': 'Je n\'ai rien entendu. Touche le micro et parle tout de suite.', 'aborted': ''
  };
  /** De plusieurs transcriptions, celle qui fait le pari le plus complet. */
  function meilleure(avant, res) {
    var best = null;
    for (var k = 0; k < res.length; k++) {
      var t = String(res[k].transcript || '').trim(), d = t ? lireNu(avant + t) : null;
      // Ce qui manque d'abord ; puis un match du programme, des noms sans correction, pas de mot en trop.
      var note = !d ? 99 : d.manque.filter(function (m) { return m !== 'livre'; }).length * 10 + d.lignes.reduce(function (a, s) {
        return a + (s.reste || []).length * 3 + (s.corrige || []).length * 2 + (s.vague ? 4 : 0) + (s.incertain ? 2 : 0) + (s.match ? 0 : 1) + (s.nomA && s.nomB ? 0 : 1);
      }, 0);
      if (t && (!best || note < best.note)) best = { t: t, note: note };
    }
    return best ? best.t : '';
  }
  function complet(t) { var d = t ? lireNu(t) : null; return !!d && !d.manque.filter(function (m) { return m !== 'livre' && m !== 'adversaire'; }).length; }
  /** « chez Betclic », « cote 1,90 », « en freebet », dits après un pari complet : la suite de ce pari, pas un nouveau. */
  function complement(t) {
    if (/^(?:(?:et|en|avec|mon|un|c'est|c'était|pari|pour) )*(?:live|direct|freebet|gagn[ée]s?|perdus?|rembours[ée]s?|annul[ée]s?|cote boost[ée]e|boost[ée]e?|hier|aujourd'hui|demain|ce soir)[ .!]*$/i.test(t)) return true;
    var d = lireNu(t);
    return !!d && d.mise == null && d.unites == null && d.part == null && !!(d.livre || d.cote || d.lignes.some(function (s) { return s.odds; })) && d.lignes.every(function (s) { return s.rien && !s.seul; });
  }
  /** Un ordinateur écoute d'une traite ; un téléphone, par phrases (en continu, Android répète tout). */
  function ordinateur() { return !!(window.matchMedia && matchMedia('(pointer: fine)').matches) && !/android|iphone|ipad/i.test(navigator.userAgent); }
  var bientot = null;
  /** Pendant la dictée, les mots s'affichent tout de suite ; le ticket suit, quatre fois par seconde au plus. */
  function doucement() { if (!bientot) bientot = setTimeout(function () { bientot = null; redessiner(); }, 250); }

  function dicter() {
    var R = Rec();
    if (!R) return;
    // La phrase en cours est incomplète : on la continue. Sinon, un nouveau pari, à la ligne.
    var lignes = E.t.split('\n').filter(function (x) { return x.trim(); }), der = lignes.length ? lignes[lignes.length - 1].trim() : '', plein = complet(der);
    var tete = (plein ? lignes : lignes.slice(0, -1)).map(function (x) { return x + '\n'; }).join(''), avant = der && !plein ? der + ' ' : '';
    /** Ce qui est entendu, écrit comme on l'écrirait : « vingt euros à 1h85 » → « 20 € à 1,85 ». La phrase déjà tapée ne change pas. */
    function pose(brut) {
      var t = P.propre(avant + brut), dit = (t.indexOf(avant) === 0 ? t.slice(avant.length) : P.propre(brut)).replace(/(\d) ?euros?(?![a-zà-ÿ])/gi, '$1 €');
      ecrire(plein && complement(dit) ? tete.replace(/\s+$/, '') + ' ' + dit : tete + avant + dit);
      if (!E.root || E.root.closest('[hidden]')) return;
      champ().value = E.t;
      hauteur();
      doucement();
    }
    E.msg = ''; E.aide = false; E.micro = false;
    E.rec = BK.Dictee.ecouter({
      moteur: R, continu: ordinateur(), dit: pose,
      choisir: function (dit, bout) { return meilleure(avant + (dit ? dit + ' ' : ''), bout); },
      complet: function () { return complet(E.t.split('\n').pop()); },
      pret: function () { E.micro = true; redessiner(); },
      fini: function (souci) {
        E.rec = null; E.micro = false;
        if (souci) E.msg = SOUCIS[souci] != null ? SOUCIS[souci] : 'La dictée s\'est arrêtée. ' + CLAVIER;
        clearTimeout(bientot); bientot = null;
        rendre();
      }
    });
    if (!E.rec) E.msg = SOUCIS['service-not-allowed'];
    programmes();
    rendre();
  }
  // L'écran quitté, le micro ne reste pas ouvert.
  document.addEventListener('visibilitychange', function () { if (document.hidden && E.rec) E.rec.cesser(); });

  /** hote : la zone en haut de « Ajouter » ; visible : ce compte peut écrire. */
  function afficher(hote, visible) {
    hote.hidden = !visible;
    if (!visible) { if (E.rec) E.rec.cesser(); return; }
    if (!E.root || E.root.parentNode !== hote) monter(hote);
    rendre();
  }

  /** Depuis l'accueil : un exemple écrit dans le champ, ou le champ vide prêt à écrire. Une phrase déjà commencée reste. */
  function essayer(t) {
    if (!E.root || E.root.parentNode.hidden) return;
    if (t && !E.t.trim()) { ecrire(t); rendre(); }
    if (!t) champ().focus({ preventScroll: true });
  }

  BK.Express = { afficher: afficher, ecrire: function (t) { ecrire(t); rendre(); }, essayer: essayer, E: E };
})(window.BK = window.BK || {});
