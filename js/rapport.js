/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le rapport du mois et le bilan complet (BK.Rapport)

   Un mois (ou une année, ou tout) raconté : ce qu'il a donné, face au mois
   d'avant ; ce qui a marché et ce qui a coûté ; le joueur le plus joué, celui
   qui a le plus rapporté ; la discipline ; et quoi faire ensuite. Le bilan
   complet en PDF reprend tout, avec les tableaux et chaque pari.

   lire(etat, periode) est du calcul pur (essais : tests/unitaires.js) ;
   ouvrir() la fenêtre ; pdf(etat, periode) le document. Rien n'est envoyé :
   tout est fait sur l'appareil. Mêmes garde-fous que l'analyse : pas de
   pourcentage sous 5 paris, et le poids du hasard toujours dit.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats, S = BK.Store, esc = U.esc, NB = '\u00a0';
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MIN = ST.MIN_PCT;
  var etat = { p: null, euros: true };

  function ui() { return BK.UI; }
  function ico(n) { return ui().ico(n); }
  function cur() { return S.state.settings.currency; }
  function money(v, d) { return U.money(v, cur(), d); }
  function smoney(v, d) { return U.signMoney(v, cur(), d); }
  function pl(n, un, des) { return n + ' ' + (n > 1 ? des || un + 's' : un); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  /** « de novembre », « d'octobre ». */
  function de(nom) { return (/^[aeiouhéèà]/i.test(nom) ? 'd\'' : 'de ') + nom; }

  /* ── Périodes : 'm:AAAA-MM', 'an:AAAA', '' (depuis le début) ──────────── */
  function nomDe(p) {
    var m = /^m:(\d{4})-(\d{2})$/.exec(p || '');
    if (m) return MOIS[+m[2] - 1] + ' ' + m[1];
    m = /^an:(\d{4})$/.exec(p || '');
    return m ? 'année ' + m[1] : 'depuis le début';
  }
  /** La période juste avant, de même longueur (null : depuis le début). */
  function avant(p) {
    var m = /^m:(\d{4})-(\d{2})$/.exec(p || '');
    if (m) return 'm:' + (+m[2] === 1 ? (+m[1] - 1) + '-12' : m[1] + '-' + ('0' + (+m[2] - 1)).slice(-2));
    m = /^an:(\d{4})$/.exec(p || '');
    return m ? 'an:' + (+m[1] - 1) : null;
  }
  /** Les périodes qui ont des paris réglés, la plus récente d'abord : [{p, nom, n}] ; les années dès qu'il y a deux mois. */
  function periodes(state) {
    var mois = {}, ans = {}, n = 0;
    state.bets.forEach(function (b) {
      var j = ST.jourDe(b);
      if (!ST.isSettled(b) || !/^\d{4}-\d{2}/.test(j)) return;
      n++;
      mois[j.slice(0, 7)] = (mois[j.slice(0, 7)] || 0) + 1; ans[j.slice(0, 4)] = (ans[j.slice(0, 4)] || 0) + 1;
    });
    function liste(o, pre) { return Object.keys(o).sort().reverse().map(function (k) { return { p: pre + k, nom: cap(nomDe(pre + k)), n: o[k] }; }); }
    var l = liste(mois, 'm:');
    if (l.length > 1) l = l.concat(liste(ans, 'an:'), [{ p: '', nom: 'Depuis le début', n: n }]);
    return l;
  }
  /** Celle qu'on ouvre d'abord : le dernier mois qui a de quoi être raconté, sinon tout. */
  function defaut(state) {
    var l = periodes(state), m = l.filter(function (x) { return x.p.indexOf('m:') === 0 && x.n >= MIN; })[0];
    return m ? m.p : l.length ? l[l.length - 1].p : '';
  }

  /* ── Lecture ──────────────────────────────────────────────────────────── */
  /** Les noms joués en simple (joueur, équipe, buteur…) : [{nom, sport, n, profit, yield}]. */
  function noms(bets) {
    return ST.parNom(bets, true).map(function (x) {
      var g = Object.assign(ST.groupe(x.nom), { nom: x.nom, sport: x.sport });
      x.l.forEach(function (b) { ST.compter(g, b); });
      return ST.decorate(g);
    });
  }
  function meilleur(l, f) { return l.slice().sort(function (a, b) { return f(b) - f(a) || b.n - a.n; })[0] || null; }

  /**
   * Tout ce que dit le rapport. state : la bankroll affichée (S.vue()) ; p : la période ;
   * mu : analyse MatchUp comprise (jamais dans ce qui se partage) ; somme : comment écrire un montant (en unités, dans un PDF sans euros).
   */
  function lire(state, p, mu, somme) {
    var f = p ? { periode: p } : null, sub = ST.filtrer(state, f), regles = sub.bets.filter(ST.isSettled), b = ST.bornes(p);
    var av = avant(p), prec = av ? ST.filtrer(state, { periode: av }) : null, gp = prec ? ST.global(prec) : null, g = ST.global(sub);
    var auj = U.today(), jours = regles.map(ST.jourDe).sort();
    var x = {
      p: p || '', nom: cap(nomDe(p)), court: nomDe(p).replace(/ \d{4}$/, ''), n: regles.length, g: g, sub: sub, assez: regles.length >= MIN,
      enCours: !!(b.a && auj >= b.de && auj <= b.a), de: b.de || jours[0] || null, a: b.a && b.a < auj ? finDe(b.a) : jours[jours.length - 1] > auj ? jours[jours.length - 1] : auj,
      unites: ST.profitUnites(state, regles), attente: sub.bets.length - regles.length
    };
    x.avant = gp && gp.nSettled >= MIN ? { p: av, nom: nomDe(av), court: nomDe(av).replace(/ \d{4}$/, ''), n: gp.nSettled, yield: gp.yield, profit: gp.profit, winrate: gp.winrate } : null;
    x.ecart = x.avant && g.nSettled >= MIN && g.yield != null && x.avant.yield != null ? g.yield - x.avant.yield : null;
    // La bankroll, au début et à la fin : départ, apports et paris d'avant, puis ce qui s'est passé dedans.
    var ini = U.num(state.settings.initialBankroll) || 0, bk0 = ini, app = 0;
    if (!state.filtre) {
      (state.mvts || []).forEach(function (m) { var v = ST.fluxOf(m), d = String(m.date || ''); if (!v) return; if (b.de && d < b.de) bk0 += v; else if (!b.a || d <= b.a) app += v; });
      if (b.de) state.bets.forEach(function (y) { if (ST.isSettled(y) && ST.jourDe(y) < b.de) bk0 += ST.betProfit(y); });
      x.bk = bk0 > 0 || app > 0 ? { debut: bk0, apports: app, fin: bk0 + app + g.profit, pct: bk0 + Math.max(0, app) > 0 ? g.profit / (bk0 + Math.max(0, app)) * 100 : null } : null;
    }
    // La courbe : le gain cumulé à la fin de chaque jour joué.
    var c = 0, pts = [{ d: x.de, v: 0 }];
    ST.enOrdre(regles).slice().sort(function (y, z) { return ST.jourDe(y).localeCompare(ST.jourDe(z)); }).forEach(function (y) {
      var d = ST.jourDe(y); c += ST.betProfit(y);
      if (pts.length > 1 && pts[pts.length - 1].d === d) pts[pts.length - 1].v = +c.toFixed(2); else pts.push({ d: d, v: +c.toFixed(2) });
    });
    x.courbe = pts;
    // Ce qui sort du lot : dès 5 paris sur un mois, en disant que c'est à confirmer.
    var l = BK.Profil.groupes(sub, mu, { point: MIN, nom: MIN });
    x.marche = BK.Profil.choisir(l, 1, 3);
    x.coute = BK.Profil.choisir(l, -1, 3);
    // Un nom joué une seule fois ne dit rien de lui : son gain se lit dans « Ton plus beau gain ».
    var ns = noms(regles).filter(function (y) { return y.n >= 2; });
    x.joue = meilleur(ns.filter(function (y) { return y.n >= 3; }), function (y) { return y.n; });
    var haut = meilleur(ns, function (y) { return y.profit; }), bas = meilleur(ns, function (y) { return -y.profit; });
    x.gagne = haut && haut.profit > 0.5 ? haut : null;
    x.perd = bas && bas.profit < -0.5 ? bas : null;
    x.surface = ST.split(sub, 'surface').filter(function (y) { return y.n >= MIN && !/inconnu/i.test(y.key); }).sort(function (y, z) { return z.yield - y.yield; });
    x.top = regles.filter(function (y) { return ST.betProfit(y) > 0 && !y.isFreebet; }).sort(function (y, z) { return ST.betProfit(z) - ST.betProfit(y); })[0] || null;
    x.cote = regles.filter(function (y) { return y.status === 'won'; }).sort(function (y, z) { return ST.oddsOf(z) - ST.oddsOf(y); })[0] || null;
    // Discipline du mois, et du mois d'avant.
    var i = BK.Regles.indice(sub, somme), ip = prec ? BK.Regles.indice(prec) : null;
    x.indice = i ? { note: i.note, lignes: i.lignes, avant: ip ? ip.note : null } : null;
    x.marge = BK.Regles.marge(regles.filter(function (y) { return ST.realStake(y) > 0; }).map(function (y) { return ST.betProfit(y) / ST.realStake(y); }));
    x.cash = ST.cashouts(sub);
    x.rendu = ST.cashbacks(sub);
    x.conseils = conseils(x, sub, somme || money);
    return x;
  }
  /** Le dernier jour d'un mois (« 2026-02-31 » → « 2026-02-28 »). */
  function finDe(j) {
    var d = new Date(Date.UTC(+j.slice(0, 4), +j.slice(5, 7), 0)).toISOString().slice(0, 10);
    return j > d ? d : j;
  }

  /* ── Quoi faire ensuite ───────────────────────────────────────────────── */
  // Une habitude à corriger (ligne de l'indice de discipline) : le geste concret.
  var GESTES = {
    mises: ['Garde la même mise', 'Une unité par pari, deux au plus quand tu es très sûr : une seule grosse mise perdue efface des semaines.'],
    refaire: ['Après une perte, ne touche pas à ta mise', 'C\'est en voulant se refaire qu\'une bankroll fond. Même mise, ou pas de pari.'],
    limite: ['Reste sous ta limite par pari', 'Si elle te gêne, change-la à froid dans Réglages, pas au moment de miser.'],
    prep: ['Choisis tes paris à l\'avance', 'Fais ta sélection le matin et ne joue que celle-là.'],
    strat: ['Relis tes règles avant de valider', 'Un pari hors de tes règles fausse ce que tu mesures.'],
    recul: ['Un coup de tête ? Attends dix minutes', 'Si le pari te plaît encore après, il sera toujours là.'],
    noir: ['Tiens ta black list', 'Tu as mis ces noms de côté pour une raison.']
  };
  /** Cinq conseils au plus, tirés des chiffres du mois ; le poids du hasard, toujours en dernier : [{ico, t, d, act}]. */
  function conseils(x, sub, somme) {
    var out = [], g = x.g;
    if (x.indice) {
      x.indice.lignes.filter(function (l) { return l.note < 70 && GESTES[l.k]; }).sort(function (a, b) { return a.note - b.note; }).slice(0, 2)
        .forEach(function (l) { out.push({ ico: 'shield', t: GESTES[l.k][0], d: cap(l.dit) + '. ' + GESTES[l.k][1] }); });
    }
    var m = x.coute[0], b = x.marche[0];
    if (m) {
      out.push({ ico: 'trend-down', t: (m.dim === 'camp' ? 'Laisse ' + m.nom + ' de côté' : 'Lève le pied : ' + minus(m)), nom: m.dim === 'camp' ? m.nom : null, sport: m.sport || null,
        d: U.pct(m.yield) + ' de yield sur ' + m.n + ' paris' + (m.sur ? ' : ce n\'est plus de la malchance.' : '. Peut-être de la malchance : mise plus petit le temps de voir.') });
    }
    if (b) out.push({ ico: 'trend', t: (b.dim === 'camp' ? b.nom + ' te réussit' : 'Continue : ' + minus(b)), d: U.pct(b.yield) + ' de yield sur ' + b.n + ' paris' + (b.sur ? ', plus que ce que la chance explique.' : '. Encore à confirmer, sans augmenter tes mises.') });
    var prep = ST.split(sub, 'prep'), P = prep.filter(function (r) { return r.key === U.JOURNAL.prep.prepare; })[0], Q = prep.filter(function (r) { return r.key === U.JOURNAL.prep.moment; })[0];
    if (P && Q && P.n >= MIN && Q.n >= MIN && P.yield - Q.yield >= 5 && !out.some(function (y) { return y.t === GESTES.prep[0]; })) {
      out.push({ ico: 'calendar', t: GESTES.prep[0], d: 'Prévus à l\'avance : ' + U.pct(P.yield) + ' sur ' + P.n + ' paris. Sur le moment : ' + U.pct(Q.yield) + ' sur ' + Q.n + '.' });
    }
    if (g.clvN >= 10) {
      out.push(g.clvAvg > 0 ? { ico: 'target', t: 'Tu prends les bonnes cotes', d: 'Tu bats la cote de clôture sur ' + U.fr(g.clvBeat, 0) + NB + '% de tes paris (CLV ' + U.pct(g.clvAvg) + '). C\'est le signe le plus solide que ta méthode tient.' }
        : { ico: 'target', t: 'Compare les cotes avant de valider', d: 'Tu bats la cote de clôture sur ' + U.fr(g.clvBeat, 0) + NB + '% de tes paris seulement (CLV ' + U.pct(g.clvAvg) + ') : souvent, un autre site paie mieux.' });
    }
    if (x.cash.connus >= 2 && x.cash.ecart < -1) out.push({ ico: 'undo', t: 'Laisse courir tes paris', d: 'Tes cash-out t\'ont coûté ' + somme(-x.cash.ecart) + ' par rapport à la fin des matchs (' + pl(x.cash.connus, 'pari') + ').' });
    out = out.slice(0, 5);
    out.push({ ico: 'info', t: 'Ne juge pas sur ' + (x.p.indexOf('m:') === 0 ? 'un seul mois' : 'le yield seul'), d: x.marge != null
      ? 'Avec ' + x.n + ' paris à ces cotes, le hasard seul explique jusqu\'à ± ' + U.fr(x.marge, 0) + ' points de yield.' + (g.yield != null && Math.abs(g.yield) > x.marge ? ' Le tien sort de cette zone : ' + (g.yield > 0 ? 'c\'est bon signe.' : 'change quelque chose.') : '')
      : 'Avec ' + pl(x.n, 'pari') + ', la chance pèse plus que la méthode. Regarde ta tendance sur trois mois.' });
    return out;
  }
  /** Un groupe dans une phrase : « tennis », « cotes 2,00 – 2,99 », « combinés ». */
  function minus(g) {
    var n = /^[A-ZÉ][a-zé]/.test(g.nom) && g.dim !== 'tag' && g.dim !== 'cat' && !/^(ATP|WTA|NBA)/.test(g.nom) ? g.nom.charAt(0).toLowerCase() + g.nom.slice(1) : g.nom;
    return g.dim === 'oddsRange' ? 'cotes ' + n : g.dim === 'tag' ? '« ' + n + ' »' : g.dim === 'surface' ? 'tennis sur ' + n : /^(muOpp|styleAdv|ditAdv)$/.test(g.dim) ? 'tennis face à « ' + n + ' »' : /^(muArch|styleJoue|ditJoue)$/.test(g.dim) ? 'tennis avec « ' + n + ' »' : g.dim === 'live' ? 'paris ' + n : n;
  }

  /** « Mieux qu'en novembre (yield −2,1 %) » ; à moins d'un point près, c'est pareil. */
  function comparaison(x) {
    if (x.ecart == null) return '';
    var an = /^année /.test(x.avant.nom), quand = an ? 'en ' + x.avant.nom.slice(6) : 'en ' + x.avant.court, e = x.ecart;
    return (Math.abs(e) < 1 ? 'Comme ' + quand : (e > 0 ? 'Mieux qu\'' : 'Moins bien qu\'') + quand) + ' (yield ' + U.pct(x.avant.yield) + ')';
  }

  /* ── Fenêtre ──────────────────────────────────────────────────────────── */
  function compare(x) {
    if (x.ecart == null) return '';
    return '<p class="rp-c">' + ico(Math.abs(x.ecart) < 1 ? 'history' : x.ecart > 0 ? 'trend' : 'trend-down') + '<span>' + esc(comparaison(x)) + '</span></p>';
  }
  function point(g, signe) {
    return '<div class="pr-p ' + (signe > 0 ? 'ok' : 'ko') + '"><span class="pr-pi">' + ico(signe > 0 ? 'trend' : 'trend-down') + '</span><div><b>' + esc(g.nom) + '</b><span>' + esc(g.quoi) + ' · ' + g.n + ' paris' + (g.sur ? ' · <em class="sur">confirmé</em>' : '') + '</span></div>' +
      '<span class="pr-pv mono"><b class="' + U.pcls(g.yield) + '">' + U.pct(g.yield) + '</b><span>' + smoney(g.profit, 0) + '</span></span></div>';
  }
  function vedette(quoi, nom, sous, icone) {
    return '<div class="pr-m"><span>' + esc(quoi) + '</span><b>' + (icone ? '<i class="rp-e" aria-hidden="true">' + icone + '</i>' : '') + esc(nom) + '</b><em>' + sous + '</em></div>';
  }
  function deNom(g) { return pl(g.n, 'pari') + ' · <span class="' + U.cls(g.profit) + '">' + smoney(g.profit, 0) + '</span>'; }
  function vedettes(x) {
    var h = '', I = BK.Sports.icon;
    if (x.joue) h += vedette('Le plus joué', x.joue.nom, deNom(x.joue), I(x.joue.sport));
    if (x.gagne) h += vedette('Te rapporte le plus', x.gagne.nom, deNom(x.gagne), I(x.gagne.sport));
    if (x.perd) h += vedette('Te coûte le plus', x.perd.nom, deNom(x.perd), I(x.perd.sport));
    if (x.surface.length > 1) h += vedette('Ta meilleure surface', x.surface[0].key, pl(x.surface[0].n, 'pari') + ' · yield <span class="' + U.pcls(x.surface[0].yield) + '">' + U.pct(x.surface[0].yield) + '</span>');
    if (x.top) h += vedette('Ton plus beau gain', ui().title(x.top), '<span class="pos">' + smoney(ST.betProfit(x.top)) + '</span> · ' + esc(U.fdate(ST.jourDe(x.top))));
    if (x.cote && x.cote !== x.top) h += vedette('Ta plus belle cote', ui().title(x.cote), U.odds(ST.oddsOf(x.cote)) + ' passée · ' + esc(U.fdate(ST.jourDe(x.cote))));
    return h ? '<div class="card"><div class="card-h"><h3>' + ico('star') + 'En vedette</h3></div><div class="pr-g">' + h + '</div></div>' : '';
  }
  function discipline(x) {
    if (!x.indice) return '';
    var i = x.indice, d = i.avant != null ? i.note - i.avant : null, bas = i.lignes.slice().sort(function (a, b) { return a.note - b.note; }).slice(0, 3);
    return '<div class="card"><div class="card-h"><h3>' + ico('shield') + 'Ta discipline</h3>' + (d == null ? '' : '<span class="hint">' + (d === 0 ? 'comme' : (d > 0 ? '+' : '−') + Math.abs(d) + ' pt' + (Math.abs(d) > 1 ? 's' : '') + ' par rapport à') + ' ' + esc(x.avant ? x.avant.court : 'avant') + '</span>') + '</div>' +
      '<div class="idx-h rp-i">' + BK.Regles.anneau(i.note) + '<div><b class="idx-v">' + BK.Regles.verdict(i.note) + '</b>' + bas.map(function (l) {
        return '<p class="rp-l ' + (l.note >= 70 ? 'ok' : 'ko') + '">' + ico(l.note >= 70 ? 'check' : 'info') + '<span>' + esc(l.note >= 70 ? l.titre : l.mal) + '<em>' + esc(l.dit) + '</em></span></p>';
      }).join('') + '</div></div></div>';
  }
  function suite(x) {
    return '<div class="card rp-s"><div class="card-h"><h3>' + ico('flag') + (x.p.indexOf('m:') === 0 ? 'Pour le mois prochain' : 'Pour la suite') + '</h3></div><ol>' + x.conseils.map(function (c) {
      return '<li><span class="pr-pi">' + ico(c.ico) + '</span><div><b>' + esc(c.t) + '</b><span>' + esc(c.d) + '</span>' +
        (c.nom && S.canWrite() && !BK.Regles.noirs().some(function (f) { return BK.Regles.memeNom(f.nom, c.nom, c.sport); }) ? '<button type="button" class="lnk" data-act="noir-sug" data-nom="' + esc(c.nom) + '" data-sport="' + esc(c.sport || '') + '">Mettre sur ma black list</button>' : '') + '</div></li>';
    }).join('') + '</ol></div>';
  }
  function corps(x) {
    var g = x.g, col = U.cls(g.profit);
    if (!x.assez) {
      return '<div class="empty rp-0"><div class="empty-ico">' + ico('file') + '</div><h3>' + (x.n ? 'Encore ' + pl(MIN - x.n, 'pari réglé', 'paris réglés') : 'Rien de réglé ici') + '</h3>' +
        '<p>Le rapport se remplit à partir de ' + MIN + ' paris réglés sur la période.</p></div>';
    }
    var h = '<div class="card rp-h"><div class="rp-v ' + col + '">' + smoney(g.profit) + '</div>' +
      '<p class="rp-y">' + (g.yield == null ? '' : 'Yield <b class="' + U.pcls(g.yield) + '">' + U.pct(g.yield) + '</b> sur ' + money(g.staked, 0) + ' misés') + (x.unites != null ? ' · ' + (x.unites > 0 ? '+' : x.unites < 0 ? '−' : '') + U.fr(Math.abs(x.unites), 1) + NB + 'u' : '') +
      (x.bk && x.bk.pct != null ? '<br>Bankroll : ' + money(x.bk.debut, 0) + ' → ' + money(x.bk.fin, 0) + (Math.abs(x.bk.apports) >= 0.5 ? ' (dont ' + (x.bk.apports > 0 ? 'apports ' : 'retraits ') + smoney(x.bk.apports, 0) + ')' : '') : '') + '</p>' + compare(x) +
      '<div class="chart-box xs"><canvas id="ch-rap" role="img" aria-label="Gain cumulé, ' + esc(x.nom) + ' : ' + smoney(g.profit) + '"></canvas></div></div>' +
      '<div class="kpis st-k">' + ui().kpi('Paris réglés', String(x.n), x.attente ? x.attente + ' en cours' : pl(g.nWon, 'gagné') + ' sur ' + g.nDecided, '') +
      ui().kpi('Réussite', g.nDecided >= MIN ? U.fr(g.winrate, 0) + NB + '%' : g.nWon + '/' + g.nDecided, x.avant && x.avant.winrate != null ? U.fr(x.avant.winrate, 0) + NB + '% ' + (x.p.indexOf('an:') === 0 ? 'l\'année d\'avant' : 'en ' + esc(x.avant.court)) : '', '') +
      ui().kpi('Cote moyenne', g.avgOdds ? U.odds(g.avgOdds) : '—', x.cote ? 'la plus belle : ' + U.odds(ST.oddsOf(x.cote)) : '', '') +
      ui().kpi('Mise moyenne', money(g.avgStake), g.avgStakePct != null ? U.fr(g.avgStakePct, 1) + NB + '% de ta bankroll' : '', '') + '</div>';
    if (x.marche.length || x.coute.length) {
      h += '<div class="cols2"><div class="card"><div class="card-h"><h3>' + ico('trend') + 'Ce qui a marché</h3></div>' + (x.marche.length ? x.marche.map(function (y) { return point(y, 1); }).join('') : '<div class="emptyline">Rien ne sort du lot.</div>') + '</div>' +
        '<div class="card"><div class="card-h"><h3>' + ico('trend-down') + 'Ce qui a coûté</h3></div>' + (x.coute.length ? x.coute.map(function (y) { return point(y, -1); }).join('') : '<div class="emptyline">Rien d\'inquiétant.</div>') + '</div></div>';
    }
    return h + vedettes(x) + discipline(x) + suite(x) + BK.Fiche.carteCash(x.sub);
  }
  function courbe(x) {
    if (!x.assez) return;
    var haut = x.g.profit >= 0, c = haut ? '#4ade80' : '#f87171', l = x.courbe;
    ui().chart('ch-rap', { type: 'line', data: { labels: l.map(function (p, i) { return i ? U.fdate(p.d) : 'Début'; }),
      datasets: [{ data: l.map(function (p) { return p.v; }), borderColor: c, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, pointHitRadius: 12, pointBackgroundColor: c, tension: .25,
        fill: { target: 'origin', above: 'rgba(74,222,128,.12)', below: 'rgba(248,113,113,.12)' } }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (it) { return smoney(it.parsed.y) + ' depuis le début'; } } } },
        scales: { x: { grid: { display: false }, border: { display: false }, ticks: { autoSkip: false, maxRotation: 0, align: 'inner', callback: function (v, i, t) { return i === 0 || i === t.length - 1 ? this.getLabelForValue(v) : ''; } } },
          y: { position: 'right', grid: { color: 'rgba(255,255,255,.05)', drawTicks: false }, border: { display: false }, ticks: { maxTicksLimit: 4, padding: 8, callback: function (v) { return v ? smoney(v, 0) : money(0, 0); } } } } } });
  }
  function ouvrir(p) {
    var state = S.vue(), l = periodes(state);
    if (!l.length) { ui().toast('Ton rapport se remplit avec tes paris réglés.', 'info'); return; }
    if (p != null && l.some(function (x) { return x.p === p; })) etat.p = p;
    else if (etat.p == null || !l.some(function (x) { return x.p === etat.p; })) etat.p = defaut(state);
    var body = ui().modal('Ton rapport', '<div class="rp"><div class="rp-n"><button type="button" class="q" data-r="-1" aria-label="Période plus ancienne">' + ico('chev') + '</button>' +
      '<select class="fsel" data-r="p" aria-label="Période">' + l.map(function (x) { return '<option value="' + x.p + '">' + esc(x.nom) + ' · ' + pl(x.n, 'pari') + '</option>'; }).join('') + '</select>' +
      '<button type="button" class="q" data-r="1" aria-label="Période plus récente">' + ico('chev') + '</button></div><div data-z="rp"></div>' +
      '<div class="rp-b" data-z="rpb"><div class="checks"><label><input type="checkbox" data-r="eur"' + (etat.euros ? ' checked' : '') + '> Montants en euros dans le PDF</label></div>' +
      '<div class="row-btns"><button type="button" class="btn btn-primary" data-r="pdf">' + ico('file') + 'Bilan complet en PDF</button>' +
      '<button type="button" class="btn btn-ghost" data-act="bilan">' + ico('share') + 'Image à partager</button></div><p class="hint">Fait sur ton appareil : rien n\'est envoyé.</p></div></div>');
    if (!body) return;
    var sel = body.querySelector('[data-r=p]');
    function rendre() {
      var x = lire(S.vue(), etat.p, true), i = l.map(function (y) { return y.p; }).indexOf(etat.p);
      sel.value = etat.p;
      body.querySelector('[data-r="-1"]').disabled = i >= l.length - 1;
      body.querySelector('[data-r="1"]').disabled = i <= 0;
      body.querySelector('[data-z=rp]').innerHTML = (S.mode === 'demo' ? '<p class="hint rp-d">Exemple fictif.</p>' : '') + corps(x);
      body.querySelector('[data-z=rpb]').classList.toggle('hide', !x.assez);
      courbe(x);
      vu(etat.p);
    }
    sel.addEventListener('change', function () { etat.p = sel.value; rendre(); });
    body.querySelector('[data-r=eur]').addEventListener('change', function (e) { etat.euros = e.target.checked; });
    body.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-r]');
      if (!b) return;
      if (b.dataset.r === 'pdf') { fichier(b); return; }
      var i = l.map(function (y) { return y.p; }).indexOf(etat.p) - (+b.dataset.r);
      if (l[i]) { etat.p = l[i].p; rendre(); }
    });
    rendre();
  }
  /** Le PDF : par le menu de partage du téléphone quand il sait l'envoyer, sinon téléchargé. */
  function fichier(bouton) {
    var nom = 'bilan-' + nomDe(etat.p).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-') + '.pdf';
    var doc = pdf(S.vue(), etat.p, { euros: etat.euros, demo: S.mode === 'demo', bk: BK.Bilan.nomScope() }), bl = doc.blob();
    var tactile = window.matchMedia && matchMedia('(pointer: coarse)').matches;
    if (tactile && navigator.canShare && window.File) {
      var f = new File([bl], nom, { type: 'application/pdf' });
      if (navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: 'Bilan ' + nomDe(etat.p) }).catch(function (err) { if (!err || err.name !== 'AbortError') BK.Bilan.telecharger(bl, nom); });
        return;
      }
    }
    BK.Bilan.telecharger(bl, nom);
    if (bouton) ui().toast('Bilan téléchargé ✓', 'ok');
  }

  /* ── Rappel sur l'accueil : le mois passé est prêt ────────────────────── */
  function luJusqua() { try { return localStorage.getItem('bk_rapport_vu') || ''; } catch (_) { return ''; } }
  function vu(p) {
    var m = /^m:(\d{4}-\d{2})$/.exec(p || '');
    if (!m || S.mode === 'demo' || m[1] <= luJusqua()) return;
    try { localStorage.setItem('bk_rapport_vu', m[1]); } catch (_) {}
  }
  /** Les dix premiers jours d'un mois, tant qu'on n'a pas ouvert le rapport du mois d'avant : son nom, sinon null. */
  function pret(state, auj) {
    var j = auj || U.today(), p = avant('m:' + j.slice(0, 7));
    if (+j.slice(8, 10) > 10 || p.slice(2) <= luJusqua()) return null;
    return ST.filtrer(state, { periode: p }).bets.filter(ST.isSettled).length >= MIN ? { p: p, nom: nomDe(p).replace(/ \d{4}$/, '') } : null;
  }
  function rappel(state) {
    var r = S.mode === 'demo' ? null : pret(state);
    return r ? '<div class="alert rapp"><span>' + ico('file') + 'Ton rapport ' + esc(de(r.nom)) + ' est prêt.</span><span><button type="button" class="lnk" data-act="rapport" data-p="' + r.p + '">Le lire</button>' +
      '<button type="button" class="lnk dim" data-act="rapport-non" data-p="' + r.p + '">Plus tard</button></span></div>' : '';
  }
  function onClick(b) {
    if (b.dataset.act === 'rapport') { ouvrir(b.dataset.p || null); return true; }
    if (b.dataset.act === 'rapport-non') { vu(b.dataset.p); BK.UI.dash(); return true; }
    return false;
  }

  /* ── Le bilan complet en PDF ──────────────────────────────────────────── */
  var E = { txt: '#14181a', txt2: '#56606a', txt3: '#8a939b', trait: '#dfe4e2', fond: '#f5f7f6', vert: '#15803d', vert2: '#22a555', vert3: '#eaf6ee', rouge: '#b91c1c', rouge2: '#fbeceb', ambre: '#92560a' };
  function couleur(v, dec) { var r = +(+v || 0).toFixed(dec == null ? 2 : dec); return r > 0 ? E.vert : r < 0 ? E.rouge : E.txt; }

  /** o : {euros, demo, bk : nom de la bankroll}. Jamais d'analyse MatchUp dedans : un PDF s'envoie. */
  function pdf(state, p, o) {
    o = o || {};
    var euros = o.euros !== false, unite = uniteDe(state, p), M = 40, W = BK.PDF.L - 2 * M, R = M + W, y;
    // Sans les euros, tout s'écrit en unités ; b : le pari dont c'est la mise ou le gain (une unité en % change avec la bankroll).
    function enU(v, b) { return v / (b && unite.reglee && ST.uniteDe(b, state.settings, unite.v) || unite.v); }
    function signeU(u) { var r = +u.toFixed(1); return (r > 0 ? '+' : r < 0 ? '−' : '') + U.fr(Math.abs(r), 1) + NB + 'u'; }
    function argent(v, dec, b) { return euros ? smoney(v, dec) : signeU(enU(v, b)); }
    function somme(v, dec, b) { return euros ? money(v, dec) : U.fr(enU(v, b), 1) + NB + 'u'; }
    var x = lire(state, p, false, somme), g = x.g;
    var d = BK.PDF.nouveau({ titre: 'Bilan ' + nomDe(p) + ' — Bankroll Manager', sujet: pl(x.n, 'pari réglé', 'paris réglés') });
    function page(titre) {
      d.page();
      d.rect(M, 34, 20, 20, { fond: E.vert2, r: 5.5 });
      d.trait([[M + 4.5, 48], [M + 8.5, 43.5], [M + 11.5, 46], [M + 15.5, 40]], { coul: '#ffffff', ep: 1.7 });
      d.texte('Bankroll', M + 27, 48.5, { taille: 13, gras: true, coul: E.txt });
      d.texte('Manager', M + 27 + d.largeur('Bankroll ', 13, true), 48.5, { taille: 13, gras: true, coul: E.vert });
      d.texte(titre, R, 48.5, { taille: 9, coul: E.txt2, align: 'droite', max: 300 });
      d.trait([[M, 64], [R, 64]], { coul: E.trait, ep: 0.75 });
      y = 92;
    }
    function place(h) { if (y + h > 786) page(x.nom + (o.bk ? ' · ' + o.bk : '')); }
    function titre(t, h) { place((h || 40) + 26); d.texte(t, M, y, { taille: 12.5, gras: true, coul: E.txt }); y += 12; }

    // Page 1 : l'essentiel.
    page('Fait le ' + dateLongue(U.today()));
    d.texte(o.demo ? 'Exemple fictif · ' + x.nom : x.nom, M, y + 8, { taille: 25, gras: true, coul: E.txt, max: W });
    d.texte([o.bk, x.de ? 'du ' + dateLongue(x.de) + ' au ' + dateLongue(x.a) : '', pl(x.n, 'pari réglé', 'paris réglés'), euros ? '' : unite.reglee ? 'en unités' : '1 u = mise habituelle'].filter(Boolean).join(' · '), M, y + 27, { taille: 10, coul: E.txt2, max: W });
    y += 48;
    d.rect(M, y, W, 82, { fond: g.profit < -0.004 ? E.rouge2 : E.vert3, r: 12 });
    d.texte(!euros && x.unites != null ? signeU(x.unites) : argent(g.profit), M + 18, y + 48, { taille: 33, gras: true, coul: couleur(g.profit) });
    d.texte('résultat', M + 19, y + 65, { taille: 9.5, coul: E.txt2 });
    var cases = [['Yield', g.yield == null ? '—' : U.pct(g.yield), couleur(g.yield, 1)]];
    if (x.unites != null && euros) cases.push(['Unités', (x.unites > 0 ? '+' : x.unites < 0 ? '−' : '') + U.fr(Math.abs(x.unites), 1) + NB + 'u', couleur(x.unites, 1)]);
    if (x.bk && x.bk.pct != null) cases.push(['Bankroll', U.pct(x.bk.pct), couleur(x.bk.pct, 1)]);
    if (g.nDecided >= MIN) cases.push(['Réussite', U.fr(g.winrate, 0) + NB + '%', E.txt]);
    cases.forEach(function (c, i) {
      var cx = R - 18 - (cases.length - 1 - i) * 76;
      d.texte(c[1], cx, y + 42, { taille: 15, gras: true, coul: c[2], align: 'droite' });
      d.texte(c[0], cx, y + 57, { taille: 9, coul: E.txt2, align: 'droite' });
    });
    y += 96;
    if (x.ecart != null) {
      d.texte(comparaison(x) + '.', M, y + 6, { taille: 9.5, coul: E.txt2, max: W });
      y += 22;
    } else y += 4;
    // Quatre chiffres de plus.
    var st = g.streaks || {}, tuiles = [['Mises', somme(g.staked, 0), 'moyenne ' + somme(g.avgStake)], ['Cote moyenne', g.avgOdds ? U.odds(g.avgOdds) : '—', x.cote ? 'la plus belle : ' + U.odds(ST.oddsOf(x.cote)) : ''],
      ['Meilleure série', pl(st.bestWin || 0, 'gagné'), 'pire : ' + pl(st.bestLoss || 0, 'perdu')],
      g.clvN >= MIN ? ['Clôture battue', U.fr(g.clvBeat, 0) + NB + '%', 'CLV ' + U.pct(g.clvAvg)] : ['Plus grosse baisse', argent(-(g.maxDD && g.maxDD.value || 0), 0), 'depuis un plus haut']];
    var tw = (W - 30) / 4;
    tuiles.forEach(function (t, i) {
      var tx = M + i * (tw + 10);
      d.rect(tx, y, tw, 54, { fond: E.fond, r: 9 });
      d.texte(t[0], tx + 11, y + 16, { taille: 8.5, coul: E.txt2, max: tw - 20 });
      d.texte(t[1], tx + 11, y + 33, { taille: 14, gras: true, coul: E.txt, max: tw - 20 });
      d.texte(t[2], tx + 11, y + 46, { taille: 8, coul: E.txt3, max: tw - 20 });
    });
    y += 78;
    // La courbe du gain cumulé.
    if (x.courbe.length > 2) {
      titre('Gain cumulé', 150);
      var vs = x.courbe.map(function (q) { return q.v; }), lo = Math.min.apply(null, vs.concat(0)), hi = Math.max.apply(null, vs.concat(0)), h = 128, gx = M, gw = W - 58, py = function (v) { return y + 6 + h - (v - lo) / (hi - lo || 1) * h; };
      // Chaque point est à la fin de son jour ; la courbe part de zéro au matin du premier.
      var t0 = Date.parse(x.courbe[0].d || x.courbe[1].d), t1 = Date.parse(x.courbe[x.courbe.length - 1].d) + 864e5;
      var px = function (q, i) { return gx + (i ? Math.min(1, Math.max(0, (Date.parse(q.d) + 864e5 - t0) / (t1 - t0))) : 0) * gw; };
      [hi, lo].concat(hi > 0.5 && lo < -0.5 ? [0] : []).forEach(function (v) {
        d.trait([[gx, py(v)], [gx + gw, py(v)]], { coul: Math.abs(v) < 0.005 ? E.txt3 : E.trait, ep: 0.6, tirets: Math.abs(v) < 0.005 ? [3, 3] : null });
        d.texte(argent(v, 0).replace(/^\+?0/, '0'), R, py(v) + 3, { taille: 8.5, coul: E.txt2, align: 'droite' });
      });
      d.trait(x.courbe.map(function (q, i) { return [px(q, i), py(q.v)]; }), { coul: g.profit < -0.004 ? E.rouge : E.vert2, ep: 1.6, fond: g.profit < -0.004 ? '#fbeceb' : '#e4f4ea', base: py(0) });
      y += h + 22;
      d.texte(dateLongue(x.courbe[0].d || x.courbe[1].d), gx, y, { taille: 8.5, coul: E.txt3 });
      d.texte(dateLongue(x.courbe[x.courbe.length - 1].d), gx + gw, y, { taille: 8.5, coul: E.txt3, align: 'droite' });
      y += 30;
    }
    // Ce qui a marché, ce qui a coûté.
    if (x.marche.length || x.coute.length) {
      var hw = (W - 24) / 2, hb = 22 + Math.max(1, x.marche.length, x.coute.length) * 30;
      place(hb + 10);
      [['Ce qui a marché', x.marche, 'Rien ne sort du lot.'], ['Ce qui a coûté', x.coute, 'Rien d\'inquiétant.']].forEach(function (c, i) {
        var cx = M + i * (hw + 24);
        d.texte(c[0], cx, y, { taille: 12.5, gras: true, coul: E.txt });
        if (!c[1].length) d.texte(c[2], cx, y + 22, { taille: 9.5, coul: E.txt3 });
        c[1].forEach(function (z, k) {
          var ly = y + 24 + k * 30;
          d.texte(z.nom, cx, ly, { taille: 10.5, gras: true, coul: E.txt, max: hw - 66 });
          d.texte(z.quoi + ' · ' + z.n + ' paris' + (z.sur ? ' · confirmé' : ' · à confirmer'), cx, ly + 11.5, { taille: 8.5, coul: E.txt2, max: hw - 66 });
          d.texte(U.pct(z.yield), cx + hw, ly, { taille: 11, gras: true, coul: couleur(z.yield, 1), align: 'droite' });
          d.texte(argent(z.profit, 0), cx + hw, ly + 11.5, { taille: 8.5, coul: E.txt2, align: 'droite' });
        });
      });
      y += hb + 22;
    }
    // En vedette.
    var v = [x.joue && ['Le plus joué', x.joue.nom, pl(x.joue.n, 'pari') + ' · ' + argent(x.joue.profit, 0)], x.gagne && ['Te rapporte le plus', x.gagne.nom, pl(x.gagne.n, 'pari') + ' · ' + argent(x.gagne.profit, 0)],
      x.perd && ['Te coûte le plus', x.perd.nom, pl(x.perd.n, 'pari') + ' · ' + argent(x.perd.profit, 0)], x.top && ['Ton plus beau gain', ui().title(x.top), argent(ST.betProfit(x.top)) + ' · ' + U.fdate(ST.jourDe(x.top))]].filter(Boolean);
    if (v.length) {
      place(62);
      var vw = (W - 10 * (v.length - 1)) / v.length;
      v.forEach(function (c, i) {
        var cx = M + i * (vw + 10);
        d.rect(cx, y, vw, 52, { bord: E.trait, r: 9 });
        d.texte(c[0], cx + 11, y + 15, { taille: 8.5, coul: E.txt2, max: vw - 20 });
        d.texte(c[1], cx + 11, y + 30, { taille: 10.5, gras: true, coul: E.txt, max: vw - 20 });
        d.texte(c[2], cx + 11, y + 43, { taille: 8.5, coul: E.txt2, max: vw - 20 });
      });
      y += 78;
    }
    // Discipline et conseils.
    if (x.indice) {
      titre('Discipline : ' + x.indice.note + '/100, ' + BK.Regles.verdict(x.indice.note).toLowerCase(), 14 + x.indice.lignes.length * 16);
      y += 8;
      x.indice.lignes.forEach(function (l) {
        d.texte(l.titre, M, y + 4, { taille: 9.5, gras: true, coul: E.txt, max: 160 });
        d.rect(M + 170, y - 2, 90, 5, { fond: E.trait, r: 2.5 }); d.rect(M + 170, y - 2, 90 * l.note / 100, 5, { fond: l.note >= 70 ? E.vert2 : l.note >= 50 ? '#d9950f' : E.rouge, r: 2.5 });
        d.texte(l.dit, M + 274, y + 4, { taille: 9, coul: E.txt2, max: W - 274 });
        y += 16;
      });
      y += 20;
    }
    titre(p && p.indexOf('m:') === 0 ? 'Pour le mois prochain' : 'Pour la suite', 60);
    y += 8;
    x.conseils.forEach(function (c, i) {
      var l = BK.PDF.lignes(c.d, W - 24, 9.5);
      place(18 + l.length * 13);
      d.rect(M, y - 6, 15, 15, { fond: E.vert3, r: 7.5 }); d.texte(String(i + 1), M + 7.5, y + 4.8, { taille: 8.5, gras: true, coul: E.vert, align: 'centre' });
      d.texte(c.t, M + 24, y + 5, { taille: 10.5, gras: true, coul: E.txt, max: W - 24 });
      y = d.para(c.d, M + 24, y + 18, W - 24, { taille: 9.5, coul: E.txt2, pas: 13 }) + 5;
    });
    y += 12;
    // Les tableaux.
    var T = [['Par sport', 'sport'], ['Par marché', 'market'], ['Par cote', 'oddsRange'], ['Par bookmaker', 'bookmaker'], ['Par stratégie', 'tag'], ['Par surface', 'surface'], ['Par style adverse', 'ditAdv'], ['Par niveau de tournoi', 'cat'], ['Par jour', 'weekday']]
      .map(function (t) { return [t[0], ST.split(x.sub, t[1]).filter(function (r) { return r.key !== '—' && r.n && (t[1] !== 'ditAdv' || BK.Styles.est(r.key)); })]; }).filter(function (t) { return t[1].length > 1; });
    for (var i = 0; i < T.length; i += 2) {
      var paire = T.slice(i, i + 2), lg = (W - 24) / 2, hh = 34 + Math.max.apply(null, paire.map(function (t) { return Math.min(8, t[1].length); })) * 15;
      place(hh);
      paire.forEach(function (t, k) { tableau(d, t[0], t[1].slice(0, 8), M + k * (lg + 24), y, lg, argent); });
      y += hh + 16;
    }
    // Chaque pari.
    var bets = ST.enOrdre(x.sub.bets.filter(ST.isSettled)).slice().sort(function (a, b) { return ST.jourDe(a).localeCompare(ST.jourDe(b)); });
    // Date et pari à gauche ; cote, mise, résultat et gain alignés à droite.
    var col = [M, M + 42, R - 176, R - 122, R - 58, R], large = col[2] - 30 - col[1];
    var tete = function () {
      ['Date', 'Pari', 'Cote', 'Mise', 'Résultat', 'Gain'].forEach(function (t, k) { d.texte(t, col[k], y, { taille: 8, gras: true, coul: E.txt3, align: k > 1 ? 'droite' : '' }); });
      d.trait([[M, y + 5], [R, y + 5]], { coul: E.trait, ep: 0.6 });
      y += 17;
    };
    titre('Tous les paris réglés (' + bets.length + ')', 60);
    y += 8; tete();
    bets.forEach(function (b) {
      if (y > 780) { page(x.nom + (o.bk ? ' · ' + o.bk : '')); tete(); }
      var s = b.selections || [], pf = ST.betProfit(b), nom = ui().title(b), ev = s.length === 1 && s[0].event && s[0].event !== nom ? s[0].event : s.length > 1 ? s.length + ' sélections' : '';
      // Le nom garde ce dont il a besoin (les trois quarts au plus), le match prend le reste.
      var n1 = Math.min(d.largeur(nom, 9, true), ev ? large * 0.75 : large);
      d.texte(U.fdate(ST.jourDe(b)), col[0], y, { taille: 8.5, coul: E.txt2 });
      d.texte(nom, col[1], y, { taille: 9, gras: true, coul: E.txt, max: (ev ? large * 0.75 : large) + 0.1 });
      if (ev && large - n1 > 50) d.texte(ev, col[1] + n1 + 6, y, { taille: 8.5, coul: E.txt3, max: large - n1 - 6 });
      d.texte(U.odds(ST.oddsOf(b)), col[2], y, { taille: 9, coul: E.txt, align: 'droite' });
      d.texte(b.isFreebet ? 'freebet' : somme(ST.realStake(b), 2, b), col[3], y, { taille: 9, coul: E.txt, align: 'droite', max: 50 });
      d.texte((U.STATUS[b.status] || [b.status])[0], col[4], y, { taille: 8.5, coul: E.txt2, align: 'droite', max: 60 });
      d.texte(argent(pf, 2, b), col[5], y, { taille: 9, gras: true, coul: couleur(pf), align: 'droite' });
      y += 14;
    });
    // Pied de chaque page, une fois leur nombre connu.
    for (var q = 0; q < d.nPages(); q++) {
      d.sur(q, function () {
        d.trait([[M, 800], [R, 800]], { coul: E.trait, ep: 0.6 });
        d.texte('18+ · Jouer comporte des risques : endettement, isolement, dépendance. Pour être aidé, appelez le 09 74 75 13 13 (appel non surtaxé).', M, 814, { taille: 7.5, coul: E.txt3 });
        d.texte((q + 1) + ' / ' + d.nPages(), R, 814, { taille: 8, coul: E.txt3, align: 'droite' });
      });
    }
    return d;
  }
  /** L'unité du bilan : la tienne (en % de bankroll : sa moyenne sur la période), sinon ta mise habituelle. {v, reglee} */
  function uniteDe(state, p) {
    var l = ST.filtrer(state, p ? { periode: p } : null).bets.filter(ST.isSettled), actuelle = ST.unite(state);
    if (actuelle > 0) {
      var us = l.map(function (b) { return ST.uniteDe(b, state.settings, actuelle); }).filter(function (u) { return u > 0; });
      return { v: us.length ? us.reduce(function (a, u) { return a + u; }, 0) / us.length : actuelle, reglee: true };
    }
    var m = l.map(ST.realStake).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
    return { v: m.length ? m[Math.floor(m.length / 2)] : 1, reglee: false };
  }
  function dateLongue(j) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(j || ''); return m ? (+m[3] === 1 ? '1er' : +m[3]) + ' ' + MOIS[+m[2] - 1] + ' ' + m[1] : ''; }
  function tableau(d, titre, rows, x, y, w, argent) {
    d.texte(titre, x, y, { taille: 11, gras: true, coul: E.txt, max: w - 122 });
    [['Paris', w - 98], ['Yield', w - 46], ['Gain', w]].forEach(function (t) { d.texte(t[0], x + t[1], y, { taille: 8, gras: true, coul: E.txt3, align: 'droite' }); });
    d.trait([[x, y + 6], [x + w, y + 6]], { coul: E.trait, ep: 0.6 });
    rows.forEach(function (r, i) {
      var ly = y + 19 + i * 15;
      d.texte(r.key, x, ly, { taille: 9.5, coul: E.txt, max: w - 128 });
      d.texte(String(r.n), x + w - 98, ly, { taille: 9.5, coul: E.txt2, align: 'droite' });
      d.texte(r.yield == null || r.brut ? '—' : U.pct(r.yield), x + w - 46, ly, { taille: 9.5, gras: true, coul: r.yield == null || r.brut ? E.txt3 : couleur(r.yield, 1), align: 'droite' });
      d.texte(argent(r.profit, 0), x + w, ly, { taille: 9.5, coul: couleur(r.profit, 0), align: 'droite' });
    });
  }

  BK.Rapport = { lire: lire, periodes: periodes, defaut: defaut, avant: avant, nomDe: nomDe, ouvrir: ouvrir, pdf: pdf, pret: pret, rappel: rappel, onClick: onClick };
})(window.BK = window.BK || {});
