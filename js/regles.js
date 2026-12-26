/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — tes règles (BK.Regles)

   Ce qui aide à jouer comme on l'a décidé, pas comme on le sent :
     - la black list : les joueurs et les équipes à ne plus jouer (ou seulement
       à partir d'une certaine cote), avec la raison. On est prévenu au moment
       de saisir le pari ;
     - les stratégies : des règles qu'on se fixe (sport, surface, cotes, mise)
       et un nombre de paris pour les juger. Une stratégie est une étiquette
       avec des règles ; une étiquette toute seule sert juste à ranger ;
     - le journal : pourquoi ce pari, décidé quand, et, une fois le match
       fini, est-ce qu'on le referait. Des réponses d'un geste ;
     - l'indice de discipline : ce que tout ça dit, chiffres à l'appui.

   Black list et stratégies sont des fiches gardées par js/store.js (kind
   'mvt', types 'noir' et 'strat') ; étiquettes et journal vivent dans le pari
   (bet.tags, bet.journal). Rien de tout ça n'est montré aux potes.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats, S = BK.Store, esc = U.esc, NB = '\u00a0';

  function ui() { return BK.UI; }
  function ico(n) { return ui().ico(n); }
  function money(v, d) { return U.money(v, S.state.settings.currency, d); }
  function smoney(v, d) { return U.signMoney(v, S.state.settings.currency, d); }
  function pl(n, un, plusieurs) { return n + NB + (n > 1 ? plusieurs || un + 's' : un); }
  function c2(v) { return v == null ? '' : U.odds(v); }

  /* ── Même nom ? ───────────────────────────────────────────────────────── */
  function mots(s) { return U.normName(s).split(' ').filter(Boolean); }
  /** « Zverev » = « Alexander Zverev » = « Zverev A. » ; « M. Zverev » n'est pas « Alexander Zverev ». */
  function memePersonne(a, b) {
    var x = mots(a), y = mots(b);
    if (!x.length || !y.length) return false;
    if (x.join(' ') === y.join(' ')) return true;
    if (x.length > y.length) { var t = x; x = y; y = t; }
    var pris = {}, plein = false;
    return x.every(function (m) {
      for (var i = 0; i < y.length; i++) {
        if (pris[i]) continue;
        var n = y[i];
        if (n === m) { pris[i] = 1; if (m.length > 2) plein = true; return true; }
        if ((m.length === 1 && n[0] === m) || (n.length === 1 && m[0] === n)) { pris[i] = 1; return true; }
      }
      return false;
    }) && plein;
  }
  /** Équipes : surnoms, villes et initiales aussi (« PSG » = « Paris Saint-Germain », js/prog.js). */
  function memeNom(a, b, sport) {
    if (memePersonne(a, b)) return true;
    var k = sport ? BK.Sports.kind(sport) : null;
    return k !== 'tennis' && k !== 'duel' && !!BK.Prog && BK.Prog.memeCamp(a, b);
  }

  /* ── Black list ───────────────────────────────────────────────────────── */
  /** La liste, un nom une seule fois par sport (deux appareils ont pu l'ajouter chacun). */
  function noirs() {
    var vus = {}, out = [];
    S.fiches('noir').slice().reverse().forEach(function (f) {
      var k = (f.sport || '') + '|' + mots(f.nom).join(' ');
      if (!vus[k]) { vus[k] = 1; out.push(f); }
    });
    return out;
  }
  /** Ce sur quoi porte une ligne : le camp joué, le joueur du pari, sinon le texte libre. */
  function surQui(sel) {
    var out = [], camp = ST.campJoue(sel), mk = sel && sel.mk;
    if (camp) out.push(camp);
    if (mk && BK.Markets.surJoueur(mk) && mk.player) out.push(mk.player);
    return out;
  }
  /** Le nom de la liste joué par cette ligne : {f, ok : la cote atteint son minimum}, ou null. */
  function noirDe(sel, bet, liste) {
    var l = liste || noirs();
    if (!l.length || !sel) return null;
    var sp = BK.Sports.ofSel(sel, bet), qui = surQui(sel);
    var libre = !qui.length && (!sel.mk || sel.mk.type === 'other') ? ' ' + U.normName([sel.pick, sel.market].join(' ')) + ' ' : '';
    for (var i = 0; i < l.length; i++) {
      var f = l[i];
      if (f.sport && f.sport !== sp) continue;
      var touche = qui.some(function (q) { return memeNom(f.nom, q, sp); });
      if (!touche && libre) { var m = mots(f.nom), nom = m[m.length - 1]; touche = !!nom && nom.length > 2 && libre.indexOf(' ' + (m.length > 1 && libre.indexOf(' ' + m.join(' ') + ' ') !== -1 ? m.join(' ') : nom) + ' ') !== -1; }
      if (touche) return { f: f, ok: !!f.min && U.num(sel.odds) >= f.min - 1e-9 };
    }
    return null;
  }
  /** Paris pris sur ce nom : {g : ses paris simples réglés, malgre : pris depuis l'ajout à la liste, sous la cote mini}. */
  function bilanNoir(f, state) {
    var g = ST.groupe(f.nom), malgre = ST.groupe(f.nom), l = [f];
    (state || S.state).bets.forEach(function (b) {
      (b.selections || []).some(function (s) {
        var x = noirDe(s, b, l);
        if (!x) return false;
        if (b.selections.length === 1 && ST.isSettled(b)) ST.compter(g, b);
        // Malgré la liste : pris après y avoir mis ce nom (le jour même, l'ordre de saisie tranche).
        if (!x.ok && (b.betDate > f.date || b.betDate === f.date && String(b.createdAt || '') > String(f.createdAt || ''))) {
          if (ST.isSettled(b)) ST.compter(malgre, b); else malgre.n++;
        }
        return true;
      });
    });
    return { g: ST.decorate(g), malgre: malgre };
  }
  /** Noms qui t'ont le plus coûté et ne sont pas dans la liste (3 paris au moins, en perte). */
  function suggestions(state, max) {
    var st = state || S.state, l = noirs(), out = [];
    ST.split(st, 'sport').forEach(function (r) {
      if (!BK.Sports.canon(r.key) || r.key === BK.Sports.MULTI) return;
      ['who', 'player'].forEach(function (axe) {
        ST.favAxe(st, r.key, axe, 'worst').rows.forEach(function (g) {
          if (g.n < 3 || g.profit > -0.5 || (g.yield != null && g.yield > -15)) return;
          if (l.some(function (f) { return (!f.sport || f.sport === r.key) && memeNom(f.nom, g.key, r.key); })) return;
          if (!out.some(function (x) { return x.sport === r.key && memeNom(x.nom, g.key, r.key); })) out.push({ nom: g.key, sport: r.key, g: g });
        });
      });
    });
    return out.sort(function (a, b) { return a.g.profit - b.g.profit; }).slice(0, max || 4);
  }

  /* ── Stratégies et étiquettes ─────────────────────────────────────────── */
  function strats() {
    var vus = {}, out = [];
    S.fiches('strat').slice().reverse().forEach(function (f) { var k = S.cleTag(f.nom); if (!vus[k]) { vus[k] = 1; out.unshift(f); } });
    return out;
  }
  function stratDe(nom) { var k = S.cleTag(nom); return strats().filter(function (f) { return S.cleTag(f.nom) === k; })[0] || null; }
  /** Toutes les étiquettes : stratégies en cours d'abord, puis celles posées sur des paris, puis les stratégies finies. {nom, n, f}. */
  function tags(state) {
    var m = {}, l = strats();
    (state || S.state).bets.forEach(function (b) {
      (b.tags || []).forEach(function (t) { var k = S.cleTag(t); (m[k] = m[k] || { nom: t, n: 0, f: null }).n++; });
    });
    l.forEach(function (f) { var k = S.cleTag(f.nom); m[k] = m[k] || { nom: f.nom, n: 0, f: null }; m[k].f = f; m[k].nom = f.nom; });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) {
      function rang(x) { return x.f ? (x.f.fini ? 2 : 0) : 1; }
      return rang(a) - rang(b) || b.n - a.n || a.nom.localeCompare(b.nom);
    });
  }
  /** Les règles d'une stratégie, en mots. */
  function regles(f) {
    var out = [];
    if (f.sport) out.push(BK.Sports.icon(f.sport) + ' ' + f.sport);
    if (f.surface) out.push(U.SURFACES[f.surface]);
    if (f.min && f.max) out.push('cote ' + c2(f.min) + ' à ' + c2(f.max));
    else if (f.min) out.push('cote ' + c2(f.min) + ' et plus');
    else if (f.max) out.push('cote ' + c2(f.max) + ' au plus');
    if (f.mise) out.push(U.fr(f.mise, f.mise % 1 ? 1 : 0) + NB + 'u au plus');
    if (f.avant) out.push('avant-match');
    if (f.simple) out.push('simples');
    return out;
  }
  function aRegles(f) { return !!(f && (f.sport || f.surface || f.min || f.max || f.mise || f.avant || f.simple)); }
  /** Ce qui, dans ce pari, sort des règles de la stratégie (phrases courtes ; vide : dans les règles). */
  function ecarts(f, b, state) {
    var out = [], sels = b.selections || [], st = state || S.state;
    if (f.sport) {
      var autre = sels.map(function (s) { return BK.Sports.ofSel(s, b); }).filter(function (x) { return x !== f.sport; })[0];
      if (autre) out.push(autre + ' au lieu de ' + f.sport);
    }
    if (f.surface && BK.Tournois) {
      sels.some(function (s) {
        if (BK.Sports.ofSel(s, b) !== 'Tennis') return false;
        var x = BK.Tournois.fiche(s).surface;
        // « Dur » accepte le dur en salle ; « Dur (salle) » ne veut que lui.
        if (!x || x === f.surface || (f.surface === 'Hard' && x === 'HardIn')) return false;
        out.push(U.SURFACES[x].toLowerCase() + ' au lieu de ' + U.SURFACES[f.surface].toLowerCase());
        return true;
      });
    }
    var o = U.num(b.totalOdds);
    if (o > 1 && f.min && o < f.min - 1e-9) out.push('cote ' + c2(o) + ' sous ton minimum de ' + c2(f.min));
    if (o > 1 && f.max && o > f.max + 1e-9) out.push('cote ' + c2(o) + ' au-dessus de ton maximum de ' + c2(f.max));
    var u = ST.uniteDe(b, st.settings, ST.unite(st)) || ST.unite(st), m = ST.realStake(b);
    if (f.mise && u > 0 && m > f.mise * u * 1.005) out.push('mise de ' + U.fr(m / u, 1) + NB + 'u au lieu de ' + U.fr(f.mise, f.mise % 1 ? 1 : 0) + NB + 'u au plus');
    if (f.avant && b.isLive) out.push('pari en live');
    if (f.simple && sels.length > 1) out.push('combiné');
    return out;
  }
  /** Un pari respecte-t-il toutes ses stratégies ? null : aucune n'a de règles. */
  function respecte(b, state) {
    var l = (b.tags || []).map(stratDe).filter(aRegles);
    if (!l.length) return null;
    return l.every(function (f) { return !ecarts(f, b, state).length; });
  }
  function aLeTag(b, nom) { var k = S.cleTag(nom); return (b.tags || []).some(function (t) { return S.cleTag(t) === k; }); }
  /** Résultats d'une étiquette : {g, dedans, dehors, cours : paris en attente, n : paris pris, marge : écart de yield que la chance seule explique}. */
  function bilanTag(nom, state) {
    var st = state || S.state, f = stratDe(nom);
    var o = { g: ST.groupe(nom), dedans: ST.groupe('Dans tes règles'), dehors: ST.groupe('Hors de tes règles'), cours: 0, n: 0, f: f, marge: null, courbe: [0], paris: [] };
    var r = [], cumul = 0;
    st.bets.filter(function (b) { return aLeTag(b, nom); }).sort(function (a, b) { return ST.sortKey(a).localeCompare(ST.sortKey(b)); }).forEach(function (b) {
      o.n++; o.paris.push(b);
      if (!ST.isSettled(b)) { o.cours++; return; }
      ST.compter(o.g, b);
      if (aRegles(f)) ST.compter(ecarts(f, b, st).length ? o.dehors : o.dedans, b);
      cumul += ST.betProfit(b); o.courbe.push(+cumul.toFixed(2));
      var m = ST.realStake(b);
      if (m > 0) r.push(ST.betProfit(b) / m);
    });
    [o.g, o.dedans, o.dehors].forEach(ST.decorate);
    o.marge = marge(r);
    return o;
  }
  /** Avec n paris, l'écart de yield (en points) que la chance seule explique 19 fois sur 20 ; null sous 20 paris. */
  function marge(r) {
    if (r.length < 20) return null;
    var m = r.reduce(function (a, x) { return a + x; }, 0) / r.length;
    var v = r.reduce(function (a, x) { return a + (x - m) * (x - m); }, 0) / (r.length - 1);
    return v > 0 ? 1.96 * Math.sqrt(v / r.length) * 100 : null;
  }

  /* ── Alertes à la saisie ──────────────────────────────────────────────── */
  /** Lignes d'alerte sous la mise. d : {selections, stake, totalOdds, isLive, isFreebet, tags, id, bankroll (€), fini (match déjà joué)}. */
  function alertes(d) {
    var h = '', st = S.state, set = st.settings, l = noirs(), vus = {};
    (d.selections || []).forEach(function (s) {
      var x = noirDe(s, d, l);
      if (!x || vus[x.f.id]) return;
      vus[x.f.id] = 1;
      var note = x.f.note ? ' «' + NB + esc(x.f.note) + NB + '»' : '';
      if (x.ok) h += '<div class="hintline">' + ico('ban') + ' ' + esc(x.f.nom) + ' est sur ta black list, mais la cote atteint ton minimum de ' + c2(x.f.min) + '.' + note + '</div>';
      else h += '<div class="warnline chase">' + ico('ban') + ' <b>' + esc(x.f.nom) + ' est sur ta black list</b>' + (x.f.min ? ' sous ' + c2(x.f.min) + (U.num(s.odds) ? ' (ici ' + c2(U.num(s.odds)) + ')' : '') : '') + '.' + note + '</div>';
    });
    (d.tags || []).forEach(function (t) {
      var f = stratDe(t);
      if (!aRegles(f)) return;
      var e = ecarts(f, d, st);
      if (e.length) h += '<div class="warnline">⚠️ Hors de «' + NB + esc(f.nom) + NB + '» : ' + esc(e.join(', ')) + '.</div>';
    });
    if (!d.id && !d.fini && S.mode !== 'demo') {
      var mise = d.isFreebet ? 0 : U.num(d.stake) || 0, lim = U.num(set.maxExposurePct);
      var enJeu = d.attente != null ? d.attente : 0;
      if (lim > 0 && mise > 0 && d.bankroll > 0 && (enJeu + mise) / d.bankroll * 100 > lim + 1e-9) {
        h += '<div class="warnline">⚠️ Avec ce pari, ' + U.fr((enJeu + mise) / d.bankroll * 100, 0) + NB + '% de ta bankroll serait en jeu en même temps (ta limite : ' + U.fr(lim, 0) + NB + '%).</div>';
      }
      var max = U.num(set.maxBetsDay), auj = U.today();
      // Le jour où le pari est PRIS : rentrer ses paris de la semaine d'un coup ne déclenche rien.
      var nj = max ? st.bets.filter(function (b) { return b.betDate === auj; }).length : 0;
      if (max && nj >= max && (!d.betDate || d.betDate === auj)) h += '<div class="warnline chase">✋ Ce serait ton ' + (nj + 1) + 'ᵉ pari du jour. Ta limite : ' + pl(max, 'pari') + '.</div>';
    }
    return h;
  }

  /* ── Champs du formulaire ─────────────────────────────────────────────── */
  /** Étiquettes : celles qu'on a déjà, à toucher, et une nouvelle à écrire. */
  function champTags(d) {
    var choisis = d.tags || [], k = {}, l = tags().filter(function (t) { return !(t.f && t.f.fini) || choisis.some(function (c) { return S.cleTag(c) === S.cleTag(t.nom); }); });
    l.slice(0, 14).forEach(function (t) { k[S.cleTag(t.nom)] = 1; });
    var noms = l.slice(0, 14).map(function (t) { return { nom: t.nom, strat: !!t.f }; });
    choisis.forEach(function (c) { if (!k[S.cleTag(c)]) noms.push({ nom: c, strat: false }); });
    return '<div class="jrow"><span class="jrow-l">Stratégie, étiquette</span><div class="jrow-c">' + noms.map(function (t) {
      var on = choisis.some(function (c) { return S.cleTag(c) === S.cleTag(t.nom); });
      return '<button type="button" class="chip-b" data-act="tag-on" data-t="' + esc(t.nom) + '" aria-pressed="' + on + '">' + (t.strat ? ico('flag') : '') + esc(t.nom) + '</button>';
    }).join('') + '<span class="tag-n"><input data-z="tagn" maxlength="40" placeholder="' + (noms.length ? 'Nouvelle…' : 'Outsiders, value, fun…') + '" aria-label="Nouvelle étiquette" autocomplete="off" enterkeyhint="done">' +
      '<button type="button" class="q" data-act="tag-plus" aria-label="Ajouter l\'étiquette">' + ico('plus') + '</button></span></div></div>';
  }
  var QUESTIONS = { pq: 'Pourquoi ce pari', prep: 'Décidé quand', base: 'Sur quoi tu t\'appuies', recul: 'Avec le recul' };
  function rangee(champ, val, suite) {
    var J = U.JOURNAL[champ], multi = champ === 'base';
    return '<div class="jrow"><span class="jrow-l">' + QUESTIONS[champ] + '</span><div class="jrow-c">' + Object.keys(J).map(function (k) {
      if (k === 'matchup' && !(BK.Caps && BK.Caps.mu) && (val || []).indexOf(k) === -1) return '';
      var on = multi ? (val || []).indexOf(k) !== -1 : val === k;
      return '<button type="button" class="chip-b" data-act="journal" data-c="' + champ + '" data-v="' + k + '" aria-pressed="' + on + '">' + esc(J[k]) + '</button>';
    }).join('') + (suite || '') + '</div></div>';
  }
  /** « Autre » choisi : ce que c'est, en deux mots, avec ceux déjà écrits en suggestion. */
  function champAutre(j) {
    if ((j.base || []).indexOf('autre') === -1) return '';
    var vus = {}, l = [];
    S.state.bets.forEach(function (b) {
      var m = b.journal && b.journal.autre, k = U.normName(m);
      if (m && !vus[k]) { vus[k] = 1; l.push(m); }
    });
    return '<input class="jr-a" data-z="jautre" maxlength="40" value="' + esc(j.autre || '') + '" placeholder="En deux mots : météo, motivation…" aria-label="Autre, en deux mots" autocomplete="off" enterkeyhint="done"' + (l.length ? ' list="jr-autres"' : '') + '>' +
      (l.length ? '<datalist id="jr-autres">' + l.slice(-20).reverse().map(function (m) { return '<option value="' + esc(m) + '">'; }).join('') + '</datalist>' : '');
  }
  /** Le journal d'un pari : avant (pourquoi, quand, sur quoi), et après si le pari est réglé. */
  function champJournal(j, apres) {
    j = j || {};
    return rangee('pq', j.pq) + rangee('prep', j.prep) + rangee('base', j.base, champAutre(j)) + (apres ? rangee('recul', j.recul) : '');
  }
  /** Une réponse touchée : la même une deuxième fois l'enlève. Rend le journal à jour (null : vide). */
  function repondre(j, champ, v) {
    var o = Object.assign({}, j || {});
    if (champ === 'base') {
      var l = (o.base || []).slice(), i = l.indexOf(v);
      if (i === -1) l.push(v); else l.splice(i, 1);
      if (l.length) o.base = l; else delete o.base;
      if (l.indexOf('autre') === -1) delete o.autre;
    } else if (o[champ] === v) delete o[champ]; else o[champ] = v;
    return Object.keys(o).length ? o : null;
  }

  /* ── Indice de discipline ─────────────────────────────────────────────── */
  var MIN_INDICE = 15;
  function borne(x) { return Math.max(0, Math.min(100, Math.round(x))); }
  /**
   * De 0 à 100 : la moyenne pondérée de ce qu'on sait mesurer, jamais une
   * boîte noire. Chaque ligne dit ce qu'elle compte ; une ligne sans assez de
   * données est laissée de côté (elle ne compte ni pour ni contre).
   * {n, note, lignes : [{k, titre, mal (le même, dit comme un point à surveiller), note, poids, dit}],
   *  manque : ce qui l'enrichirait}, ou null sous 15 paris.
   */
  function indice(state, somme) {
    var d = ST.discipline(state), bets = state.bets, out = [], manque = [], argent = somme || money;
    if (d.n < MIN_INDICE) return null;
    var mises = ST.enOrdre(bets).map(ST.realStake), tri = mises.slice().sort(function (a, b) { return a - b; }), med = tri[Math.floor(tri.length / 2)];
    var fortes = mises.filter(function (m) { return m > 3 * med + 1e-9; }).length;
    out.push({ k: 'mises', titre: 'Mises régulières', mal: 'Des mises irrégulières', note: borne(100 - 400 * fortes / mises.length), poids: 2,
      dit: fortes ? pl(fortes, 'mise') + ' à plus de 3 fois ta mise habituelle (' + argent(med) + ')' : 'aucune mise à plus de 3 fois ta mise habituelle (' + argent(med) + ')' });
    if (d.nApresPerte >= 5) out.push({ k: 'refaire', titre: 'Sang-froid après une perte', mal: 'Tu doubles après une perte', note: borne(100 - 500 * d.hausses / d.nApresPerte), poids: 2,
      dit: d.hausses ? pl(d.hausses, 'mise doublée', 'mises doublées') + ' ou plus juste après une perte, sur ' + d.nApresPerte : 'jamais de mise doublée juste après une perte' });
    if (d.limite && d.nAvecPct >= 5) out.push({ k: 'limite', titre: 'Limite par pari', mal: 'Limite par pari dépassée', note: borne(100 - 300 * d.horsLimite / d.nAvecPct), poids: 2,
      dit: d.horsLimite ? pl(d.horsLimite, 'pari') + ' au-dessus de tes ' + U.fr(d.limite, 1) + NB + '%' : 'toujours sous tes ' + U.fr(d.limite, 1) + NB + '%' });
    var prep = bets.filter(function (b) { return b.journal && b.journal.prep; }), pr = prep.filter(function (b) { return b.journal.prep === 'prepare'; }).length;
    if (prep.length >= 5) out.push({ k: 'prep', titre: 'Paris préparés', mal: 'Beaucoup de paris sur le moment', note: borne(100 * pr / prep.length), poids: 1, dit: pr + ' sur ' + prep.length + ' prévus à l\'avance' });
    else manque.push('dis si tes paris étaient prévus à l\'avance');
    var suivis = bets.map(function (b) { return respecte(b, state); }).filter(function (x) { return x != null; }), bons = suivis.filter(Boolean).length;
    if (suivis.length >= 5) out.push({ k: 'strat', titre: 'Stratégies suivies', mal: 'Des paris hors de tes stratégies', note: borne(100 * bons / suivis.length), poids: 2, dit: bons + ' sur ' + suivis.length + ' dans tes règles' });
    else if (!strats().length) manque.push('crée une stratégie');
    var recul = bets.filter(function (b) { return b.journal && b.journal.recul; }), emo = recul.filter(function (b) { return b.journal.recul === 'emotion'; }).length;
    if (recul.length >= 5) out.push({ k: 'recul', titre: 'Pas de coup de l\'émotion', mal: 'Des paris de l\'émotion', note: borne(100 - 250 * emo / recul.length), poids: 1, dit: emo ? pl(emo, 'pari') + ' de l\'émotion sur ' + recul.length : 'aucun sur ' + recul.length });
    else manque.push('note tes paris une fois finis («' + NB + 'Avec le recul' + NB + '»)');
    var l = noirs();
    if (l.length) {
      var mal = l.reduce(function (a, f) { return a + bilanNoir(f, state).malgre.n; }, 0);
      out.push({ k: 'noir', titre: 'Black list tenue', mal: 'Des paris malgré ta black list', note: borne(100 - 25 * mal), poids: 1, dit: mal ? pl(mal, 'pari') + ' malgré ta liste' : 'aucun pari malgré ta liste' });
    }
    var p = out.reduce(function (a, x) { return a + x.poids; }, 0);
    return { n: d.n, note: Math.round(out.reduce(function (a, x) { return a + x.note * x.poids; }, 0) / p), lignes: out, manque: manque };
  }
  function verdict(note) { return note >= 85 ? 'Carré' : note >= 70 ? 'Solide' : note >= 50 ? 'À surveiller' : 'Ça dérape'; }

  /* ── Tendances ────────────────────────────────────────────────────────── */
  /** Chaque pari réglé, avec le nombre de défaites de suite juste avant lui. */
  function apresSerie(state) {
    var serie = 0, a = ST.groupe('Après 3 défaites de suite'), r = ST.groupe('Le reste du temps');
    ST.enOrdre(state.bets).forEach(function (b) {
      if (ST.isSettled(b)) ST.compter(serie >= 3 ? a : r, b);
      if (b.status === 'lost' || b.status === 'halflost') serie++;
      else if (b.status === 'won' || b.status === 'halfwon') serie = 0;
    });
    return [a, r].filter(function (g) { return g.n; }).map(ST.decorate);
  }
  /** [{titre, aide, rows}] : seulement les comparaisons qui ont de quoi comparer. */
  function tendances(state) {
    function dim(titre, d, aide) { return { titre: titre, aide: aide || '', rows: ST.split(state, d) }; }
    var regl = { d: ST.groupe('Dans tes règles'), h: ST.groupe('Hors de tes règles') };
    state.bets.filter(ST.isSettled).forEach(function (b) { var r = respecte(b, state); if (r != null) ST.compter(r ? regl.d : regl.h, b); });
    var avec = ST.groupe('Avec une étiquette'), sans = ST.groupe('Hors de toute stratégie');
    state.bets.filter(ST.isSettled).forEach(function (b) { ST.compter((b.tags || []).length ? avec : sans, b); });
    var l = [
      dim('Prévu ou sur le moment', 'prep'),
      dim('Pourquoi tu paries', 'pq'),
      dim('Sur quoi tu t\'appuies', 'base', 'Un pari peut reposer sur plusieurs choses : il compte dans chacune.'),
      { titre: 'Tes stratégies', aide: '', rows: [regl.d, regl.h].filter(function (g) { return g.n; }).map(ST.decorate) },
      { titre: 'Avec ou sans stratégie', aide: '', rows: avec.n ? [avec, sans].filter(function (g) { return g.n; }).map(ST.decorate) : [] },
      { titre: 'Après une mauvaise série', aide: '', rows: apresSerie(state) },
      dim('Live ou avant-match', 'live'),
      dim('Avec le recul', 'recul'),
      dim('Ta proba contre la cote', 'edge', 'Sur les paris où tu as noté ta probabilité.')
    ];
    return l.filter(function (t) { return t.rows.length > 1 || (t.rows.length === 1 && ['Pourquoi tu paries', 'Sur quoi tu t\'appuies', 'Tes stratégies'].indexOf(t.titre) !== -1); });
  }

  /* ── Onglet Discipline (Analyse) ──────────────────────────────────────── */
  function anneau(note) {
    var r = 42, c = 2 * Math.PI * r, col = note >= 70 ? 'var(--em)' : note >= 50 ? 'var(--amber)' : 'var(--red2)';
    return '<svg class="idx-r" viewBox="0 0 100 100" role="img" aria-label="' + note + ' sur 100"><circle cx="50" cy="50" r="' + r + '" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="9"/>' +
      '<circle cx="50" cy="50" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (c * note / 100).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 50 50)"/>' +
      '<text x="50" y="59" text-anchor="middle" class="idx-t">' + note + '</text></svg>';
  }
  function onglet(state) {
    var x = indice(state), h = '', reg = state.bets.filter(ST.isSettled);
    var nj = reg.filter(function (b) { return b.journal && (b.journal.pq || b.journal.prep || b.journal.base); }).length;
    if (!x) {
      h += '<div class="card"><div class="card-h"><h3>' + ico('shield') + 'Ton indice de discipline</h3></div>' +
        '<p class="hint">Il arrive à partir de ' + MIN_INDICE + ' paris' + (state.filtre ? ' dans ce tri' : '') + ' : mises régulières, sang-froid après une perte, limites tenues, stratégies suivies. Chaque point est expliqué, rien n\'est caché.</p></div>';
    } else {
      h += '<div class="card idx"><div class="idx-h">' + anneau(x.note) + '<div><span class="kpi-l">Indice de discipline</span><b class="idx-v">' + verdict(x.note) + '</b>' +
        '<p class="hint">Calculé sur ' + x.n + ' paris. Il mesure ta façon de jouer, pas tes gains.</p></div></div>' +
        '<div class="idx-l">' + x.lignes.slice().sort(function (a, b) { return a.note - b.note; }).map(function (l) {
          var cls = l.note >= 70 ? 'pos' : l.note >= 50 ? 'moy' : 'neg';
          return '<div class="idx-i"><span class="idx-k">' + esc(l.titre) + '</span><b class="mono ' + cls + '">' + l.note + '</b><span class="idx-b"><i class="' + cls + '" style="width:' + l.note + '%"></i></span><em>' + esc(l.dit) + '</em></div>';
        }).join('') + '</div>' +
        (x.manque.length ? '<p class="hint idx-m">' + ico('info') + ' Pour l\'affiner : ' + esc(x.manque.join(', ')) + '.</p>' : '') + '</div>';
    }
    h += ui().discCard(state);
    var t = tendances(state);
    if (t.length) {
      h += '<div class="card"><div class="card-h"><h3>' + ico('book') + 'Ce qui marche pour toi</h3><span class="hint">' + (nj ? 'journal rempli sur ' + pl(nj, 'pari') : '') + '</span></div>' +
        t.map(function (x) { return '<div class="tdc"><h4>' + esc(x.titre) + '</h4>' + ui().splitTable(x.rows) + (x.aide ? '<p class="hint">' + esc(x.aide) + '</p>' : '') + '</div>'; }).join('') + '</div>';
    }
    if (nj < 5) {
      h += '<div class="card soft"><div class="card-h"><h3>' + ico('book') + 'Ton journal</h3></div><p class="hint">Au moment d\'ajouter un pari, touche deux ou trois réponses dans «' + NB + 'Journal' + NB + '» : pourquoi ce pari, prévu ou sur le moment, sur quoi tu t\'appuies. Une fois le match fini, ouvre le pari et dis si tu le referais. Tes tendances s\'affichent ici.</p>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-act="go" data-view="add">' + ico('plus') + 'Ajouter un pari</button></div>';
    }
    h += calibre(state);
    return h;
  }
  /** Ta proba face à la réalité (à partir de 10 paris où elle est notée). */
  function calibre(state) {
    var c = ST.calibration(state);
    if (c.n < 10) return '';
    var e = c.annonce - c.reel;
    return '<div class="card"><div class="card-h"><h3>' + ico('target') + 'Tes probas face à la réalité</h3><span class="hint">' + pl(c.n, 'pari') + '</span></div>' +
      '<p class="disc-v">' + (Math.abs(e) < 3 ? '✓ Tu estimes juste : ' + U.fr(c.annonce, 0) + NB + '% annoncés, ' + U.fr(c.reel, 0) + NB + '% réussis.'
        : e > 0 ? 'Tu es trop optimiste : ' + U.fr(c.annonce, 0) + NB + '% annoncés en moyenne, ' + U.fr(c.reel, 0) + NB + '% réussis.'
        : 'Tu es trop prudent : ' + U.fr(c.annonce, 0) + NB + '% annoncés en moyenne, ' + U.fr(c.reel, 0) + NB + '% réussis.') + '</p>' +
      '<div class="cal-t"><div class="cal-r head"><span>Tu annonces</span><span>Paris</span><span>Réussis</span></div>' + c.rows.map(function (r) {
        return '<div class="cal-r' + (r.n < ST.MIN_PCT ? ' brut' : '') + '"><span>' + esc(r.k) + '</span><span class="mono">' + r.n + '</span><b class="mono">' + (r.n < ST.MIN_PCT ? Math.round(r.reel * r.n / 100) + '/' + r.n : U.fr(r.reel, 0) + NB + '%') + '</b></div>';
      }).join('') + '</div></div>';
  }

  /* ── Écran : black list ───────────────────────────────────────────────── */
  function sports(choisi, tous) {
    return '<option value="">' + (tous || 'Tous les sports') + '</option>' + BK.Sports.LIST.filter(function (x) { return x !== 'Autre'; })
      .map(function (x) { return '<option' + (x === choisi ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('');
  }
  /** Noms déjà joués, pour l'écriture assistée. */
  function nomsJoues() {
    var m = {};
    S.state.bets.slice(-600).forEach(function (b) {
      (b.selections || []).forEach(function (s) {
        (BK.Settle.campsOf(s) || []).concat(s.mk && s.mk.player ? [s.mk.player] : []).forEach(function (n) { if (n) m[n] = (m[n] || 0) + 1; });
      });
    });
    return Object.keys(m).sort(function (a, b) { return m[b] - m[a]; }).slice(0, 200);
  }
  /** Tapé tout en minuscules : écrit comme dans tes paris, sinon avec ses majuscules (« zverev » → « Zverev », « om » → « OM »). */
  function nomPropre(t) {
    var n = String(t || '').trim().replace(/\s+/g, ' ');
    if (!n || n !== n.toLowerCase()) return n;
    var connu = nomsJoues().filter(function (x) { return x.toLowerCase() === n; })[0];
    return connu || (n.length <= 3 ? n.toUpperCase() : n.replace(/(^|[\s\-'’])([^\s\-'’])/g, function (_, a, b) { return a + b.toUpperCase(); }));
  }
  function sportFrequent() { var r = ST.split(S.state, 'sport')[0]; return r && BK.Sports.canon(r.key) && r.key !== BK.Sports.MULTI ? r.key : ''; }

  function formNoir(f) {
    f = f || {};
    return '<form data-form="noir" class="bk-form rx-f"><input type="hidden" name="id" value="' + esc(f.id || '') + '">' +
      '<div class="grid3"><label class="f"><span>Joueur ou équipe</span><input name="nom" value="' + esc(f.nom || '') + '" list="rg-noms" placeholder="Zverev, OM…" autocomplete="off" required></label>' +
      '<datalist id="rg-noms">' + nomsJoues().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
      '<label class="f"><span>Sport</span><select name="sport">' + sports(f.id ? f.sport : f.sport || sportFrequent()) + '</select></label>' +
      '<label class="f"><span>Jouable à partir de</span><input name="min" inputmode="decimal" value="' + esc(f.min ? String(f.min).replace('.', ',') : '') + '" placeholder="cote, facultatif"></label>' +
      '<label class="f wide3"><span>Pourquoi</span><input name="note" value="' + esc(f.note || '') + '" maxlength="300" placeholder="Je le surcote à chaque fois…" autocomplete="off"></label></div>' +
      '<div class="form-end"><button type="submit" class="btn btn-primary">' + (f.id ? 'Enregistrer' : ico('plus') + 'Ajouter à la black list') + '</button>' +
      (f.id ? '<button type="button" class="btn btn-ghost" data-act="noir">Annuler</button>' : '') + '</div></form>';
  }
  function ouvrirNoir(edite) {
    var l = noirs(), sug = S.canWrite() || S.mode === 'demo' ? suggestions(null, 4) : [];
    var f = edite ? l.filter(function (x) { return x.id === edite; })[0] : null;
    ui().modal('Black list', '<div class="rx">' +
      '<p class="hint rx-i">Ceux que tu ne veux plus jouer. Dès que tu saisis un pari sur l\'un d\'eux, tu es prévenu, avec ta raison.</p>' +
      (S.canWrite() ? formNoir(f) : '') +
      (l.length ? '<div class="rx-l">' + l.map(ligneNoir).join('') + '</div>' : '<div class="emptyline">Ta liste est vide pour l\'instant.</div>') +
      (sug.length && !f ? '<div class="rx-s"><h4>Ceux qui t\'ont le plus coûté</h4>' + sug.map(function (x) {
        return '<div class="rx-x"><span class="flag" aria-hidden="true">' + BK.Sports.icon(x.sport) + '</span><div><b>' + esc(x.nom) + '</b><span>' + pl(x.g.n, 'pari') + ' · <span class="neg">' + smoney(x.g.profit, 0) + '</span></span></div>' +
          (S.canWrite() ? '<button type="button" class="btn btn-sm btn-ghost" data-act="noir-sug" data-nom="' + esc(x.nom) + '" data-sport="' + esc(x.sport) + '">' + ico('ban') + 'Ajouter</button>' : '') + '</div>';
      }).join('') + '</div>' : '') + '</div>');
  }
  function ligneNoir(f) {
    var b = bilanNoir(f), g = b.g;
    return '<div class="rx-x"><span class="flag" aria-hidden="true">' + (f.sport ? BK.Sports.icon(f.sport) : ico('ban')) + '</span><div><b>' + esc(f.nom) + '</b>' +
      '<span>' + (f.min ? 'jouable à partir de <b class="mono">' + c2(f.min) + '</b>' : 'à ne plus jouer') +
      (g.n ? ' · ' + pl(g.n, 'pari') + ' <span class="' + U.pcls(g.profit, 0) + '">' + smoney(g.profit, 0) + '</span>' : '') + '</span>' +
      (f.note ? '<em>«' + NB + esc(f.note) + NB + '»</em>' : '') +
      (b.malgre.n ? '<span class="neg">' + pl(b.malgre.n, 'pari pris', 'paris pris') + ' malgré la liste' + (Math.abs(b.malgre.profit) >= 0.005 ? ' : ' + smoney(b.malgre.profit, 0) : '') + '</span>' : '') + '</div>' +
      (S.canWrite() ? '<span class="rx-b"><button type="button" class="q" data-act="noir-edit" data-id="' + esc(f.id) + '" aria-label="Modifier ' + esc(f.nom) + '">' + ico('edit') + '</button>' +
        '<button type="button" class="q" data-act="noir-del" data-id="' + esc(f.id) + '" aria-label="Retirer ' + esc(f.nom) + '">' + ico('trash') + '</button></span>' : '') + '</div>';
  }

  /* ── Écran : stratégies ───────────────────────────────────────────────── */
  /* Des points de départ, à régler à sa main : rien ne dit qu'ils gagnent. */
  var MODELES = [
    ['Favoris en simple', { min: 1.3, max: 1.6, mise: 1, avant: true, simple: true, but: 100 }],
    ['Outsiders', { min: 2.2, max: 4, mise: 0.5, avant: true, simple: true, but: 100 }],
    ['Terre battue', { sport: 'Tennis', surface: 'Clay', mise: 1, simple: true, but: 50 }]
  ];
  function barre(n, but) { return '<span class="st-p"><i style="width:' + Math.min(100, Math.round(n / but * 100)) + '%"></i></span>'; }
  function carteStrat(t) {
    var x = bilanTag(t.nom), g = x.g, f = t.f, r = f ? regles(f) : [];
    return '<button type="button" class="st-c' + (f && f.fini ? ' fini' : '') + '" data-act="tag-voir" data-t="' + esc(t.nom) + '"><span class="st-h"><b>' + esc(t.nom) + '</b>' +
      (g.n ? '<span class="mono ' + U.pcls(g.profit, 0) + '">' + smoney(g.profit, 0) + '</span>' : '') + '</span>' +
      (r.length ? '<span class="st-r">' + r.map(function (y) { return '<i>' + esc(y) + '</i>'; }).join('') + '</span>' : '') +
      '<span class="st-s">' + pl(x.n, 'pari') + (f && f.but ? ' sur ' + f.but : '') + (g.n >= ST.MIN_PCT ? ' · yield <span class="' + U.pcls(g.yield) + '">' + U.pct(g.yield) + '</span>' : '') + (x.cours ? ' · ' + x.cours + ' en cours' : '') + (f && f.fini ? ' · terminée' : '') + '</span>' +
      (f && f.but ? barre(x.n, f.but) : '') + ico('chev') + '</button>';
  }
  function ouvrirStrats() {
    var l = tags(), st = l.filter(function (t) { return t.f; }), libres = l.filter(function (t) { return !t.f; });
    ui().modal('Mes stratégies', '<div class="rx">' +
      '<p class="hint rx-i">Fixe tes règles, colle la stratégie à tes paris, et vois si elle gagne vraiment. Un pari hors de tes règles est signalé au moment de le saisir.</p>' +
      (st.length ? '<div class="st-l">' + st.map(carteStrat).join('') + '</div>' : '') +
      (S.canWrite() ? '<div class="st-n"><button type="button" class="btn btn-primary" data-act="strat-new">' + ico('flag') + 'Créer une stratégie</button></div>' +
        '<div class="st-m"><span class="hint">Ou pars d\'un modèle (à régler, rien ne garantit qu\'il gagne) :</span><div class="jrow-c">' + MODELES.map(function (m, i) {
          return '<button type="button" class="chip-b" data-act="strat-new" data-m="' + i + '">' + esc(m[0]) + '</button>';
        }).join('') + '</div></div>' : '') +
      (libres.length ? '<h4 class="rx-t">Étiquettes sans règles</h4><div class="st-l">' + libres.map(carteStrat).join('') + '</div>' : '') + '</div>');
  }
  function formStrat(f, titre) {
    f = f || {};
    function v(x) { return x == null ? '' : String(x).replace('.', ','); }
    ui().modal(titre || (f.id ? 'Modifier la stratégie' : 'Nouvelle stratégie'), '<form data-form="strat" class="bk-form rx-f"><input type="hidden" name="id" value="' + esc(f.id || '') + '"><input type="hidden" name="ancien" value="' + esc(f.ancien || f.nom || '') + '">' +
      '<label class="f"><span>Nom</span><input name="nom" value="' + esc(f.nom || '') + '" maxlength="40" placeholder="Outsiders sur terre" autocomplete="off" required></label>' +
      '<div class="grid3"><label class="f"><span>Sport</span><select name="sport">' + sports(f.sport) + '</select></label>' +
      '<label class="f' + (f.sport === 'Tennis' ? '' : ' hide') + '" data-z="surf"><span>Surface</span><select name="surface"><option value="">Toutes</option>' + Object.keys(U.SURFACES).map(function (k) { return '<option value="' + k + '"' + (f.surface === k ? ' selected' : '') + '>' + U.SURFACES[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="f"><span>Cote mini</span><input name="min" inputmode="decimal" value="' + v(f.min) + '" placeholder="1,50"></label>' +
      '<label class="f"><span>Cote maxi</span><input name="max" inputmode="decimal" value="' + v(f.max) + '" placeholder="2,50"></label>' +
      '<label class="f"><span>Mise maxi (unités)</span><input name="mise" inputmode="decimal" value="' + v(f.mise) + '" placeholder="1"></label>' +
      '<label class="f"><span>Paris pour la juger</span><input name="but" inputmode="numeric" value="' + v(f.but) + '" placeholder="100"></label></div>' +
      '<div class="checks"><label><input type="checkbox" name="avant"' + (f.avant ? ' checked' : '') + '> Avant-match seulement</label><label><input type="checkbox" name="simple"' + (f.simple ? ' checked' : '') + '> Simples seulement</label></div>' +
      '<label class="f"><span>L\'idée</span><textarea name="note" rows="2" maxlength="500" placeholder="Pourquoi ça devrait marcher, quand t\'arrêter…">' + esc(f.note || '') + '</textarea></label>' +
      '<p class="hint">Tout est facultatif, sauf le nom : une règle laissée vide ne compte pas.</p>' +
      '<div class="form-end"><button type="submit" class="btn btn-primary">' + (f.id ? 'Enregistrer' : 'Créer la stratégie') + '</button><button type="button" class="btn btn-ghost" data-act="strats">Annuler</button></div></form>');
  }
  function voirTag(nom) {
    var x = bilanTag(nom), f = x.f, g = x.g, r = f ? regles(f) : [], w = S.canWrite();
    var cotes = x.paris.filter(ST.isSettled).map(ST.oddsOf).filter(Boolean), cm = cotes.length ? cotes.reduce(function (a, b) { return a + b; }, 0) / cotes.length : null;
    var atteint = f && f.but && x.n - x.cours >= f.but;
    var h = '<div class="rx"><div class="st-r">' + r.map(function (y) { return '<i>' + esc(y) + '</i>'; }).join('') + '</div>' + (f && f.note ? '<p class="hint rx-i">«' + NB + esc(f.note) + NB + '»</p>' : '') +
      (f && f.but ? '<p class="st-s">' + (x.n - x.cours) + ' paris réglés sur ' + f.but + '</p>' + barre(x.n - x.cours, f.but) : '');
    if (g.n) {
      h += '<div class="kpis st-k">' + ui().kpi('Profit', smoney(g.profit), money(g.staked, 0) + ' misés', U.cls(g.profit)) +
        ui().kpi('Yield', g.brut ? '—' : U.pct(g.yield), pl(g.n, 'pari réglé', 'paris réglés'), g.brut ? '' : U.pcls(g.yield)) +
        ui().kpi('Réussite', g.brut ? g.won + '/' + g.decided : U.fr(g.winrate, 0) + NB + '%', g.won + ' sur ' + g.decided, '') +
        ui().kpi('Cote moyenne', cm ? c2(cm) : '—', x.cours ? x.cours + ' en cours' : '', '') + '</div>' +
        (x.courbe.length > 3 ? '<div class="chart-box xs"><canvas id="ch-tag" role="img" aria-label="Profit cumulé, pari après pari"></canvas></div>' : '');
      if (x.marge != null) {
        h += '<p class="disc-v">' + (Math.abs(g.yield) > x.marge
          ? (g.yield > 0 ? '✓ Un yield de ' + U.pct(g.yield) + ' sur ' + g.n + ' paris dépasse ce que la chance seule explique d\'habitude (± ' + U.fr(x.marge, 0) + ' points). Continue.'
            : 'Un yield de ' + U.pct(g.yield) + ' sur ' + g.n + ' paris n\'est plus de la malchance (± ' + U.fr(x.marge, 0) + ' points s\'expliquent par le hasard). Change quelque chose, ou arrête.')
          : 'Avec ' + g.n + ' paris à ces cotes, le hasard seul explique jusqu\'à ± ' + U.fr(x.marge, 0) + ' points de yield : ' + (atteint ? 'même au bout de ton objectif, ce n\'est pas encore une preuve.' : 'trop tôt pour conclure.')) + '</p>';
      }
      if (x.dehors.n) h += '<h4 class="rx-t">Quand tu suis tes règles, et quand tu en sors</h4>' + ui().splitTable([x.dedans, x.dehors].filter(function (y) { return y.n; }));
    } else h += '<div class="emptyline">' + (x.n ? pl(x.n, 'pari') + ' en cours, aucun réglé pour l\'instant.' : 'Aucun pari pour l\'instant : choisis «' + NB + esc(nom) + NB + '» en ajoutant ton prochain pari.') + '</div>';
    h += '<div class="row-btns">' + (x.n ? '<button type="button" class="btn btn-sm btn-ghost" data-act="tag-hist" data-t="' + esc(nom) + '">' + ico('history') + 'Voir les paris</button>' : '');
    if (w) {
      h += '<button type="button" class="btn btn-sm btn-ghost" data-act="strat-edit" data-t="' + esc(nom) + '">' + ico(f ? 'edit' : 'flag') + (f ? 'Modifier' : 'Lui donner des règles') + '</button>' +
        (f ? '<button type="button" class="btn btn-sm btn-ghost" data-act="strat-fini" data-id="' + esc(f.id) + '">' + ico(f.fini ? 'undo' : 'check') + (f.fini ? 'Reprendre' : 'Terminer') + '</button>' : '') +
        '<button type="button" class="btn btn-sm btn-ghost" data-act="tag-del" data-t="' + esc(nom) + '">' + ico('trash') + 'Supprimer</button>';
    }
    ui().modal(nom, h + '</div><button type="button" class="lnk" data-act="strats">← Toutes mes stratégies</button></div>');
    if (g.n && x.courbe.length > 3) ui().courbeGain('ch-tag', x.courbe);
  }

  /* ── Actions ──────────────────────────────────────────────────────────── */
  /** Un bouton data-act de ce module ? Rend true s'il est traité. */
  function onClick(b) {
    var a = b.dataset.act, f;
    switch (a) {
      case 'noir': ouvrirNoir(); return true;
      case 'noir-edit': ouvrirNoir(b.dataset.id); return true;
      case 'noir-sug': S.saveFiche({ type: 'noir', nom: b.dataset.nom, sport: b.dataset.sport }); ui().toast(b.dataset.nom + ' est sur ta black list ✓', 'ok'); ouvrirNoir(); return true;
      case 'noir-del':
        f = noirs().filter(function (x) { return x.id === b.dataset.id; })[0];
        if (f && confirm('Retirer ' + f.nom + ' de ta black list ?')) {
          // Le même nom ajouté deux fois (deux appareils) : les deux partent.
          S.fiches('noir').filter(function (x) { return x.id === f.id || (x.sport === f.sport && mots(x.nom).join(' ') === mots(f.nom).join(' ')); }).forEach(function (x) { S.deleteMvt(x.id); });
          ouvrirNoir();
        }
        return true;
      case 'strats': ouvrirStrats(); return true;
      case 'strat-new': {
        var m = MODELES[+b.dataset.m];
        formStrat(m ? Object.assign({ nom: m[0], ancien: '' }, m[1]) : null);
        return true;
      }
      case 'strat-edit': f = stratDe(b.dataset.t); formStrat(f || { nom: b.dataset.t, ancien: b.dataset.t }, f ? null : 'Donner des règles'); return true;
      case 'strat-fini':
        f = strats().filter(function (x) { return x.id === b.dataset.id; })[0];
        if (f) { S.saveFiche({ id: f.id, type: 'strat', fini: !f.fini }); voirTag(f.nom); }
        return true;
      case 'tag-voir': voirTag(b.dataset.t); return true;
      case 'tag-hist': ui().histTag(b.dataset.t); ui().closeModal(); BK.App.go('hist'); window.scrollTo({ top: 0 }); return true;
      case 'tag-del': {
        var nom = b.dataset.t, n = S.state.bets.filter(function (x) { return aLeTag(x, nom); }).length;
        if (!confirm('Supprimer « ' + nom + ' » ?' + (n ? ' Elle est enlevée de ' + (n > 1 ? 'ses ' + n + ' paris (les paris' : 'son pari (le pari') + ', eux, ne bougent pas).' : ''))) return true;
        S.fiches('strat').filter(function (x) { return S.cleTag(x.nom) === S.cleTag(nom); }).forEach(function (x) { S.deleteMvt(x.id); });
        S.renommerTag(nom, '');
        ouvrirStrats();
        return true;
      }
      case 'recul': {
        var p = S.state.bets.filter(function (x) { return x.id === b.dataset.id; })[0];
        if (p) S.updateBet(p.id, { journal: repondre(p.journal, b.dataset.c || 'recul', b.dataset.v) });
        return true;
      }
    }
    return false;
  }
  function onSubmit(f) {
    var q = f.dataset.form;
    if (q !== 'noir' && q !== 'strat') return false;
    function val(n) { var x = f.querySelector('[name="' + n + '"]'); return !x ? null : x.type === 'checkbox' ? x.checked : x.value; }
    if (q === 'noir') {
      var nom = nomPropre(val('nom')), sport = val('sport') || null, id = val('id') || null;
      // Déjà dans la liste : on complète sa fiche au lieu d'en créer une deuxième.
      var deja = !id && noirs().filter(function (x) { return (x.sport || null) === sport && mots(x.nom).join(' ') === mots(nom).join(' '); })[0];
      if (deja) nom = deja.nom;
      S.saveFiche({ id: id || (deja && deja.id) || null, type: 'noir', nom: nom, sport: sport, min: val('min'), note: val('note') });
      ui().toast(id ? 'Enregistré ✓' : nom + ' est sur ta black list ✓', 'ok');
      ouvrirNoir();
      return true;
    }
    var n2 = String(val('nom') || '').trim().replace(/\s+/g, ' '), ancien = val('ancien') || '', id2 = val('id') || null, meme = stratDe(n2);
    if (meme && meme.id !== id2) throw new Error('Tu as déjà une stratégie « ' + meme.nom + ' ».');
    S.saveFiche({ id: id2, type: 'strat', nom: n2, sport: val('sport') || null, surface: val('surface') || null, min: val('min'), max: val('max'), mise: val('mise'), but: val('but'),
      avant: val('avant'), simple: val('simple'), note: val('note') });
    if (ancien && S.cleTag(ancien) !== S.cleTag(n2)) S.renommerTag(ancien, n2);
    ui().toast(id2 ? 'Stratégie enregistrée ✓' : 'Stratégie créée ✓ Choisis-la en ajoutant tes paris.', 'ok');
    voirTag(n2);
    return true;
  }
  /** Le sport choisi montre ou cache la surface (tennis). */
  function onChange(e) {
    var f = e.target.closest && e.target.closest('form[data-form=strat]');
    if (!f || e.target.name !== 'sport') return false;
    var z = f.querySelector('[data-z=surf]');
    if (z) z.classList.toggle('hide', e.target.value !== 'Tennis');
    return true;
  }

  BK.Regles = {
    noirs: noirs, noirDe: noirDe, bilanNoir: bilanNoir, suggestions: suggestions, memeNom: memeNom,
    strats: strats, stratDe: stratDe, tags: tags, regles: regles, ecarts: ecarts, respecte: respecte, bilanTag: bilanTag, marge: marge, aRegles: aRegles,
    alertes: alertes, nomPropre: nomPropre, champTags: champTags, champJournal: champJournal, rangee: rangee, repondre: repondre,
    indice: indice, verdict: verdict, tendances: tendances, onglet: onglet, anneau: anneau,
    ouvrirNoir: ouvrirNoir, ouvrirStrats: ouvrirStrats, voirTag: voirTag,
    onClick: onClick, onSubmit: onSubmit, onChange: onChange, MIN_INDICE: MIN_INDICE
  };
})(window.BK = window.BK || {});
