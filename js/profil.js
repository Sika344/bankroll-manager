/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — ton profil de parieur (BK.Profil)

   Lu dans tes paris, jamais demandé : ton type, tes réglages (cotes, mises,
   sport, avant-match ou live, simples ou combinés), tes points forts, ce qui
   est à surveiller, ce que tu joues et comment tu mises ; avec MatchUp
   Premium, tes résultats par style de joueur et par matchup.

   Rien n'est affirmé sans de quoi le dire : pas de type sous 15 paris réglés,
   un point fort ou faible demande 10 paris et dit s'il est « confirmé »
   (au-delà de ce que la chance seule explique) ou « à confirmer ».

   BK.Profil.lire(etat) est du calcul pur (essais : tests/unitaires.js) ;
   html(etat) est l'onglet Analyse → Profil ; carte() l'image à partager.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats, S = BK.Store, esc = U.esc, NB = '\u00a0';
  var MIN = 15, MIN_POINT = 10, MIN_NOM = 6;

  function ui() { return BK.UI; }
  function ico(n) { return ui().ico(n); }
  function money(v, d) { return U.money(v, S.state.settings.currency, d); }
  function smoney(v, d) { return U.signMoney(v, S.state.settings.currency, d); }
  function part(n, sur) { return sur ? n / sur * 100 : 0; }
  function borne(x) { return Math.max(0, Math.min(100, Math.round(x))); }
  function mediane(a) { var t = a.slice().sort(function (x, y) { return x - y; }), n = t.length; return n ? (n % 2 ? t[(n - 1) / 2] : (t[n / 2 - 1] + t[n / 2]) / 2) : null; }
  function moyenne(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
  /** « Tennis » → « tennis » dans une phrase ; « MMA » et « eSport » ne bougent pas. */
  function bas(s) { return /^(?:[A-Z0-9]{2,}|e[A-Z].*)$/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1); }
  /** Place de v entre a (0) et b (100), en échelle logarithmique. */
  function place(v, a, b) { return borne((Math.log(v) - Math.log(a)) / (Math.log(b) - Math.log(a)) * 100); }

  /* ── Le type ──────────────────────────────────────────────────────────── */
  // Le premier qui correspond, du plus marquant au plus commun.
  var TYPES = [
    ['fonceur', 'Le fonceur', 'zap', 'Tu mises gros par rapport à ta bankroll. Quand ça passe, ça monte vite ; trois mauvais paris d\'affilée font très mal.',
      function (x) { return x.pct != null && x.pct >= 4; }],
    ['combineur', 'Le combineur', 'layers', 'Tu assembles plusieurs matchs pour faire grimper la cote. Chaque match ajouté est une chance de plus de tout perdre.',
      function (x) { return x.combi >= 50; }],
    ['reactif', 'Le réactif', 'clock', 'Tu paries surtout pendant les matchs, sur ce que tu vois.',
      function (x) { return x.live >= 50; }],
    ['chasseur', 'Le chasseur de cotes', 'target', 'Tu vas chercher les grosses cotes : tu gagnes moins souvent, mais plus à chaque fois. Les mauvaises séries sont normales, tes mises doivent les supporter.',
      function (x) { return x.cote >= 2.6; }],
    ['prudent', 'Le prudent', 'shield', 'Petites cotes, petites mises : tu gagnes souvent, un peu à la fois. Une seule surprise efface plusieurs gains.',
      function (x) { return x.cote < 1.6 && (x.pct == null || x.pct < 2.5); }],
    ['specialiste', 'Le spécialiste', 'flag', 'Tu joues presque toujours le même sport. C\'est ta meilleure chance de le connaître mieux que les bookmakers.',
      function (x) { return x.partSport >= 85; }],
    ['metronome', 'Le métronome', 'trend', 'Des cotes moyennes et des mises régulières, avant le match : tu avances toujours au même rythme.',
      function (x) { return x.varie < 45; }],
    ['curieux', 'Le touche-à-tout', 'sliders', 'Tu joues un peu de tout. Regarde lequel de tes sports te rapporte vraiment, et lequel tu joues par habitude.',
      function (x) { return x.nSports >= 4 && x.partSport < 50; }],
    ['equilibre', 'L\'équilibré', 'chart', 'Pas d\'excès : ni très grosses cotes, ni grosses mises, ni tout sur un seul sport.',
      function () { return true; }]
  ];

  /* ── Points forts, points faibles ─────────────────────────────────────── */
  /* Où chercher : [découpage, ce que c'est, MatchUp ? (1 : seulement avec, −1 : seulement sans)]. Un nom sans intérêt (« Autre »…) est écarté. */
  var OU = [['sport', 'Sport'], ['market', 'Marché'], ['surface', 'Surface'], ['cat', 'Niveau du tournoi'], ['circuit', 'Circuit'], ['oddsRange', 'Tranche de cotes'],
    ['favori', 'Cotes'], ['betType', 'Formule'], ['live', 'Moment'], ['tag', 'Stratégie'], ['muArch', 'Style joué', 1], ['muOpp', 'Style adverse', 1],
    ['styleJoue', 'Style joué', 1], ['styleAdv', 'Style adverse', 1], ['ditJoue', 'Style joué', -1], ['ditAdv', 'Style adverse', -1],
    ['muSpeed', 'Vitesse du court', 1], ['muElo', 'Écart d\'Elo', 1], ['muForm', 'Forme', 1], ['muServe', 'Service', 1], ['muH2H', 'Face-à-face', 1], ['muAlt', 'Altitude', 1]];
  // Analyse → MatchUp : les mêmes, vus sur les seuls paris reliés au programme.
  var OU_MU = [['muOpp', 'Style adverse'], ['muArch', 'Style joué'], ['muStyle', 'Avantage de style'], ['muElo', 'Écart d\'Elo'], ['muForm', 'Forme'], ['muServe', 'Service'], ['muH2H', 'Face-à-face'],
    ['muSurface', 'Surface'], ['muSpeed', 'Vitesse du court'], ['muAlt', 'Altitude'], ['muRound', 'Tour'], ['muValue', 'Value MatchUp'], ['muFav', 'D\'après le marché'], ['muPrice', 'Ta cote']];
  // « Outsiders » et « 2,00 – 2,99 » disent la même chose : un seul des deux. Un style de MatchUp et le nôtre, pareil.
  var FAMILLE = { favori: 'cotes', oddsRange: 'cotes', muOpp: 'adverse', styleAdv: 'adverse', ditAdv: 'adverse', muArch: 'joue', styleJoue: 'joue', ditJoue: 'joue' };
  var VIDES = ['Autre', 'Autre marché', 'Cote inconnue', 'Surface inconnue', 'Niveau inconnu', 'Circuit inconnu', 'Style inconnu', 'Marché sans côté (totaux…)',
    'Hors programme MatchUp', 'Combinés', 'Vitesse inconnue', 'Altitude inconnue', 'Elo inconnu', 'Forme inconnue', 'Service inconnu', 'Face-à-face inconnu', 'Style non mesuré',
    'Tour inconnu', 'Cote marché inconnue', 'Prix non comparable', ST.NON_VISIBLE, ST.NON_RELEVE, ST.SANS_TAG];
  // Ni pour ni contre : un groupe à ranger dans le découpage, pas un point fort ni un point faible.
  var NEUTRES = ['Style neutre', 'Formes proches', 'Services proches', 'Face-à-face à égalité', 'Au prix du marché'];
  /**
   * Les groupes de paris qui sortent du lot : [{dim, quoi, nom, n, profit, yield, sur, t}].
   * t : yield rapporté à son incertitude (2 et plus : au-delà de la chance, 19 fois sur 20).
   * Un groupe qui réunit presque tous les paris (ou presque tous ceux de son découpage : « en plaine ») n'apprend rien : il est laissé de côté.
   * min : le nombre de paris qu'il faut, {point, nom} (le rapport d'un mois se contente de moins). ou : où chercher, sans les noms.
   */
  function groupes(state, mu, min, ou) {
    var regles = state.bets.filter(ST.isSettled), out = [], MP = min && min.point || MIN_POINT, MN = min && min.nom || MIN_NOM;
    function ajouter(dim, quoi, nom, l, min, sport) {
      if (l.length < min || l.length > regles.length * 0.85) return;
      var g = ST.groupe(nom), r = [];
      l.forEach(function (b) { ST.compter(g, b); var m = ST.realStake(b); if (m > 0) r.push([ST.betProfit(b), m, ST.oddsOf(b)]); });
      ST.decorate(g);
      if (g.yield == null || r.length < 5) return;
      // Incertitude du yield affiché (gains / mises) : l'écart de chaque pari à ce yield, pesé par sa mise ; jamais moins que
      // ce que des paris à ces cotes varient par nature (cinq gagnés sur cinq ne sont pas une certitude).
      var mises = r.reduce(function (a, x) { return a + x[1]; }, 0), y = r.reduce(function (a, x) { return a + x[0]; }, 0) / mises;
      var se = Math.sqrt(r.reduce(function (a, x) { var e = x[0] - y * x[1]; return a + e * e; }, 0) * r.length / (r.length - 1)) / mises;
      se = Math.max(se, Math.sqrt(r.reduce(function (a, x) { return a + x[1] * x[1] * Math.max(0, x[2] - 1); }, 0)) / mises);
      var t = se > 0 ? y / se : 0;
      out.push({ dim: dim, quoi: quoi, nom: nom, n: g.n, profit: g.profit, yield: g.yield, won: g.won, decided: g.decided, sport: sport || null, t: t, sur: Math.abs(t) >= 1.96 && r.length >= MIN_POINT });
    }
    (ou || OU).forEach(function (d) {
      if (d[2] && (d[2] > 0) !== !!mu) return;
      var par = {}, tot = 0;
      regles.forEach(function (b) {
        ST.cles(b, d[0]).forEach(function (k) { if (VIDES.indexOf(k) === -1) { (par[k] = par[k] || []).push(b); tot++; } });
      });
      Object.keys(par).forEach(function (k) { if (NEUTRES.indexOf(k) === -1 && (d[0] === 'tag' || par[k].length <= tot * 0.85)) ajouter(d[0], d[1], k, par[k], MP); });
    });
    if (ou) return out;
    // Les camps joués, un par un : « Sinner », « PSG »…
    ST.parNom(regles).forEach(function (g) { ajouter('camp', BK.Sports.info(g.sport).side, g.nom, g.l, MN, g.sport); });
    return out;
  }
  /** Les meilleurs (signe 1) ou les pires (signe −1), un seul par famille, les plus sûrs d'abord ; un écart minuscule n'en est pas un. */
  function choisir(l, signe, max) {
    var vus = {};
    return l.filter(function (g) { return signe * g.profit > 0 && signe * g.yield >= 3 && signe * g.t >= 0.25; })
      .sort(function (a, b) { return signe * (b.t - a.t) || b.n - a.n; })
      .filter(function (g) { var f = FAMILLE[g.dim] || g.dim; if (vus[f]) return false; vus[f] = 1; return true; }).slice(0, max);
  }

  /* ── Lecture ──────────────────────────────────────────────────────────── */
  function lire(state, mu) {
    var bets = state.bets, regles = bets.filter(ST.isSettled), n = regles.length;
    if (n < MIN) return { n: n, assez: false };
    var g = ST.global(state), cotes = regles.map(ST.oddsOf).filter(function (o) { return o > 1; });
    var mises = ST.enOrdre(regles).map(ST.realStake), mm = moyenne(mises) || 0;
    var ecart = mises.length > 1 ? Math.sqrt(mises.reduce(function (a, m) { return a + (m - mm) * (m - mm); }, 0) / (mises.length - 1)) : 0;
    var sports = ST.split(state, 'sport').filter(function (r) { return r.key !== BK.Sports.MULTI && r.key !== 'Autre'; }), prem = sports[0];
    var pct = g.avgStakePct;
    var x = {
      n: n, assez: true, g: g,
      cote: mediane(cotes) || 0, pct: pct, mise: mediane(mises), varie: mm > 0 ? ecart / mm * 100 : 0,
      sport: prem ? prem.key : '', partSport: prem ? part(prem.n, n) : 0, nSports: sports.length,
      live: part(regles.filter(function (b) { return b.isLive; }).length, n),
      combi: part(regles.filter(function (b) { return b.betType !== 'simple'; }).length, n)
    };
    var type = TYPES.filter(function (t) { return t[4](x); })[0];
    x.type = { k: type[0], nom: type[0] === 'specialiste' && x.sport ? 'Le spécialiste ' + bas(x.sport) : type[1], ico: type[2], dit: type[3] };
    // Mises : contrôlées, engagées ou agressives, d'après la part de bankroll par pari.
    x.mises = pct == null ? '' : pct < 2 ? 'Contrôlé' : pct < 4 ? 'Engagé' : 'Agressif';
    x.traits = [x.mises && 'Style ' + x.mises.toLowerCase(),
      x.cote < 1.6 ? 'Petites cotes' : x.cote < 2.4 ? 'Cotes moyennes' : 'Grosses cotes',
      x.partSport >= 60 ? x.sport + ' d\'abord' : x.nSports > 1 ? x.nSports + ' sports' : '',
      x.live >= 50 ? 'Live' : x.live >= 20 ? 'Avant-match et live' : 'Avant-match',
      x.combi >= 50 ? 'Combinés' : x.combi >= 20 ? 'Simples et combinés' : 'Simples'].filter(Boolean);
    x.axes = [
      { k: 'cotes', a: 'Petites cotes', b: 'Grosses cotes', v: place(Math.max(x.cote, 1.01), 1.2, 4.2), dit: 'cote habituelle ' + U.odds(x.cote) },
      pct == null ? null : { k: 'mises', a: 'Contrôlé', b: 'Agressif', v: place(Math.max(pct, 0.1), 0.4, 8), dit: U.fr(pct, 1) + NB + '% de ta bankroll par pari' },
      { k: 'sports', a: 'Spécialiste', b: 'Touche-à-tout', v: borne((100 - x.partSport) / 65 * 100), dit: x.sport ? U.fr(x.partSport, 0) + NB + '% de tes paris : ' + x.sport : '' },
      { k: 'moment', a: 'Avant-match', b: 'Live', v: borne(x.live), dit: U.fr(x.live, 0) + NB + '% de paris live' },
      { k: 'formule', a: 'Simples', b: 'Combinés', v: borne(x.combi), dit: U.fr(x.combi, 0) + NB + '% de combinés' }
    ].filter(Boolean);
    var l = groupes(state, mu);
    x.forts = choisir(l, 1, 4);
    x.faibles = choisir(l, -1, 3);
    // Tes habitudes : ce que l'indice de discipline a relevé de plus bas (js/regles.js).
    var i = BK.Regles.indice(state);
    x.indice = i ? i.note : null;
    x.vigilance = i ? i.lignes.filter(function (y) { return y.note < 70; }).sort(function (a, b) { return a.note - b.note; }).slice(0, 2) : [];
    // Ce que tu joues le plus, et ce que ça donne.
    x.aime = [['market', 'Marché'], ['oddsRange', 'Cotes'], ['favori', 'Favori ou outsider', ' de tes paris sur un camp'], ['surface', 'Surface', ' de tes paris tennis'], ['cat', 'Tournois', ' de tes paris tennis'],
      ['muArch', 'Style de joueur', ' de tes paris tennis', 1], ['styleJoue', 'Style de joueur', ' de tes paris tennis', 1], ['ditJoue', 'Style de joueur', ' de tes paris tennis', -1]].map(function (d) {
      if (d[3] && (d[3] > 0) !== !!mu) return null;
      var rows = ST.split(state, d[0]).filter(function (r) { return VIDES.indexOf(r.key) === -1; }), tot = rows.reduce(function (a, r) { return a + r.n; }, 0);
      var r = rows.slice().sort(function (a, b) { return b.n - a.n; })[0];
      return r && tot >= 5 && rows.length > 1 ? Object.assign({ quoi: d[1], part: part(r.n, tot), sur: d[2] || ' de tes paris' }, r) : null;
    }).filter(function (y, i, l) { return y && !l.slice(0, i).some(function (z) { return z && z.quoi === y.quoi; }); });
    // Tes habitudes de mise.
    var jours = regles.map(ST.jourDe).filter(Boolean).sort(), sem = jours.length ? Math.max(1, (U.dayDiff(jours[0], jours[jours.length - 1]) + 1) / 7) : 1;
    var js = ST.split(state, 'weekday').slice().sort(function (a, b) { return b.n - a.n; })[0];
    x.rythme = n / sem; x.semaines = sem;
    x.jour = js && js.key !== '—' ? { nom: js.key.toLowerCase(), part: part(js.n, n) } : null;
    x.max = mises.length ? Math.max.apply(null, mises) : 0;
    var d = ST.discipline(state);
    x.apresPerte = d.nApresPerte >= 5 && d.nApresGain >= 5 && d.apresGain > 0 ? (d.apresPerte / d.apresGain - 1) * 100 : null;
    return x;
  }

  /* ── Onglet Analyse → Profil ──────────────────────────────────────────── */
  function axe(a) {
    return '<div class="pr-a"><span class="pr-a1">' + a.a + '</span><span class="pr-a2">' + a.b + '</span>' +
      '<span class="pr-b" role="img" aria-label="' + esc(a.a + ' ou ' + a.b.toLowerCase() + ' : ' + a.dit) + '"><i style="left:' + a.v + '%"></i></span><em>' + esc(a.dit) + '</em></div>';
  }
  function point(g, signe) {
    return '<div class="pr-p ' + (signe > 0 ? 'ok' : 'ko') + '"><span class="pr-pi">' + ico(signe > 0 ? 'trend' : 'trend-down') + '</span><div><b>' + esc(g.nom) + '</b>' +
      '<span>' + esc(g.quoi) + ' · ' + g.n + ' paris · <em class="' + (g.sur ? 'sur' : '') + '" title="' + (g.sur ? 'Au-delà de ce que la chance seule explique, 19 fois sur 20' : 'La chance seule peut encore l\'expliquer') + '">' + (g.sur ? 'confirmé' : 'à confirmer') + '</em></span></div>' +
      '<span class="pr-pv mono"><b class="' + U.pcls(g.yield) + '">' + U.pct(g.yield) + '</b><span>' + smoney(g.profit, 0) + '</span></span></div>';
  }
  /** Contre quel style tes paris passent : les styles exacts de MatchUp quand des paris y sont reliés, sinon ceux que tu as dits (js/styles.js). */
  function matchups(state) {
    function lignes(d) {
      var l = ST.split(state, d).filter(function (r) { return VIDES.indexOf(r.key) === -1; }), vus = l.filter(function (r) { return r.n >= 3; });
      return (vus.length >= 2 ? vus : l.slice(0, 4)).slice(0, d === 'muDuel' ? 5 : 7);
    }
    var mu = lignes('muOpp'), W = BK.Styles, contre = mu.length ? mu : lignes('styleAdv'), joue = lignes(mu.length ? 'muArch' : 'styleJoue'), duels = mu.length ? lignes('muDuel') : [];
    var dire = mu.length ? '' : W.invite();
    if (!contre.length && !dire) return '';
    return '<div class="card"><div class="card-h"><h3>' + ico('tennis') + 'Tes matchups</h3><span class="hint">' + (mu.length ? 'styles MatchUp' : 'au tennis') + '</span></div>' +
      (contre.length ? '<h4 class="rx-t">Contre quel style</h4>' + ui().splitTable(contre) + (joue.length ? '<h4 class="rx-t">Quel style tu joues</h4>' + ui().splitTable(joue) : '')
        : '<p class="hint">Contre quel style de joueur tes paris passent, et contre lequel ils coincent' + NB + '? Gros serveurs, défenseurs, terriens…</p>') +
      (duels.length > 1 ? '<h4 class="rx-t">Tes duels les plus joués</h4>' + ui().splitTable(duels) : '') + dire + (dire ? W.auto() : '') + '</div>';
  }
  /** Analyse → MatchUp : dans quelles conditions tes paris passent, et lesquelles te coûtent. lies : les paris reliés au programme. */
  function conditions(lies) {
    var l = groupes({ bets: lies }, true, null, OU_MU), bon = choisir(l, 1, 3), mal = choisir(l, -1, 3);
    if (!bon.length && !mal.length) return '';
    function col(titre, ic, g, signe) {
      return '<div><h4 class="rx-t">' + titre + '</h4>' + (g.length ? g.map(function (x) { return point(x, signe); }).join('') : '<div class="emptyline">Rien ne sort du lot pour l\'instant.</div>') + '</div>';
    }
    return '<div class="cols2 mu-s">' + col('Ce qui te réussit', 'trend', bon, 1) + col('Ce qui te coûte', 'trend-down', mal, -1) + '</div>';
  }
  function html(state) {
    var x = lire(state, true);
    if (!x.assez) {
      return '<div class="card pr"><div class="pr-h"><span class="pr-i">' + ico('user') + '</span><div><span class="kpi-l">Ton profil de parieur</span><b class="pr-n">Encore ' + (MIN - x.n) + ' pari' + (MIN - x.n > 1 ? 's' : '') + '</b></div></div>' +
        '<p class="hint">Il se dessine à partir de ' + MIN + ' paris réglés' + (state.filtre ? ' dans ce tri' : '') + ' : ton style, tes points forts, ce qui te coûte.</p></div>';
    }
    var h = '<div class="card pr"><div class="pr-h"><span class="pr-i">' + ico(x.type.ico) + '</span><div><span class="kpi-l">Ton profil de parieur</span><b class="pr-n">' + esc(x.type.nom) + '</b></div></div>' +
      '<p class="pr-d">' + esc(x.type.dit) + '</p><div class="pr-t">' + x.traits.map(function (t) { return '<i>' + esc(t) + '</i>'; }).join('') + '</div>' +
      '<div class="pr-x">' + x.axes.map(axe).join('') + '</div>' +
      '<div class="pr-f"><p class="hint">Lu dans tes ' + x.n + ' paris réglés' + (state.filtre ? ' de ce tri' : '') + '.</p><button type="button" class="btn btn-sm btn-ghost" data-act="profil-carte">' + ico('share') + 'Partager ma carte</button></div></div>';
    h += '<div class="cols2"><div class="card"><div class="card-h"><h3>' + ico('trend') + 'Tes points forts</h3></div>' +
      (x.forts.length ? x.forts.map(function (g) { return point(g, 1); }).join('') : '<div class="emptyline">Rien ne sort du lot pour l\'instant.</div>') + '</div>' +
      '<div class="card"><div class="card-h"><h3>' + ico('target') + 'À surveiller</h3></div>' +
      x.vigilance.map(function (v) { return '<div class="pr-p hab"><span class="pr-pi">' + ico('shield') + '</span><div><b>' + esc(v.mal || v.titre) + '</b><span>' + esc(v.dit) + '</span></div></div>'; }).join('') +
      x.faibles.map(function (g) { return point(g, -1); }).join('') +
      (x.vigilance.length || x.faibles.length ? '' : '<div class="emptyline">Rien d\'inquiétant à signaler.</div>') + '</div></div>';
    h += '<p class="disclaimer pr-w">«' + NB + 'Confirmé' + NB + '» : au-delà de ce que la chance seule explique, 19 fois sur 20. «' + NB + 'À confirmer' + NB + '» : joue encore, le chiffre peut se retourner. Le passé ne promet rien pour la suite.</p>';
    if (x.aime.length) {
      h += '<div class="card"><div class="card-h"><h3>' + ico('star') + 'Ce que tu joues le plus</h3></div><div class="pr-g">' + x.aime.map(function (r) {
        return '<div class="pr-m"><span>' + esc(r.quoi) + '</span><b>' + esc(r.key) + '</b><span class="st-p"><i style="width:' + Math.round(r.part) + '%"></i></span><em>' + U.fr(r.part, 0) + NB + '%' + r.sur + (r.brut ? '' : ' · yield <span class="' + U.pcls(r.yield) + '">' + U.pct(r.yield) + '</span>') + '</em></div>';
      }).join('') + '</div></div>';
    }
    h += '<div class="card"><div class="card-h"><h3>' + ico('wallet') + 'Comment tu mises</h3></div><div class="kpis st-k">' +
      ui().kpi('Mise habituelle', x.mise ? money(x.mise) : '—', x.pct != null ? U.fr(x.pct, 1) + NB + '% de ta bankroll' : 'la plus haute : ' + money(x.max, 0), '') +
      ui().kpi('Plus grosse mise', money(x.max, 0), x.mise ? 'soit ' + U.fr(x.max / x.mise, 1) + ' fois l\'habituelle' : '', '') +
      ui().kpi('Ton rythme', U.fr(x.rythme, x.rythme < 10 ? 1 : 0), 'paris par semaine', '') +
      ui().kpi('Ton jour', x.jour ? x.jour.nom : '—', x.jour ? U.fr(x.jour.part, 0) + NB + '% de tes paris' : '', '') + '</div>' +
      (x.apresPerte == null ? '' : '<p class="disc-v">' + (Math.abs(x.apresPerte) < 10 ? '✓ Tu mises à peu près pareil après une perte et après un gain.'
        : x.apresPerte > 0 ? 'Après une perte, tu mises ' + U.fr(x.apresPerte, 0) + NB + '% de plus qu\'après un gain. ' + (x.apresPerte >= 50 ? 'C\'est là que les bankrolls fondent.' : 'Garde la même mise, que le pari d\'avant soit passé ou non.')
          : 'Après une perte, tu mises ' + U.fr(-x.apresPerte, 0) + NB + '% de moins qu\'après un gain : tu ne cours pas après ton argent.') + '</p>') +
      '</div>' + matchups(state);
    return h;
  }

  /* ── La carte à partager ──────────────────────────────────────────────── */
  function dessiner(cv, x, o) {
    var D = BK.Bilan.dessin, C = D.C, M = D.M, W = D.W, F = D.SANS, lw = W - 2 * M;
    var pied = D.cadre(cv, (o.bk ? o.bk + ' · ' : '') + 'Mon profil'), c = cv.getContext('2d'), y = M + 136;
    D.texte(c, 'Profil de parieur', M, y, '600 32px ' + F, C.txt2);
    if (o.demo) D.fictif(c, y - 32);
    D.texte(c, x.type.nom, M - 3, y + 92, D.police(c, x.type.nom, lw, 800, 88), C.txt);
    // Les traits, en pastilles, sur deux lignes au plus.
    var px = M, py = y + 130;
    c.font = '600 27px ' + F;
    x.traits.forEach(function (t) {
      var w = c.measureText(t).width + 44;
      if (px + w > W - M) { px = M; py += 66; }
      D.rrect(c, px, py, w, 52, 26); c.fillStyle = 'rgba(74,222,128,.12)'; c.fill();
      D.texte(c, t, px + 22, py + 36, '600 27px ' + F, C.em);
      px += w + 14;
    });
    // Les réglages : un curseur par axe.
    y = py + 96;
    var pas = Math.min(92, (pied - 330 - y) / x.axes.length);
    x.axes.forEach(function (a, i) {
      var yy = y + i * pas;
      D.texte(c, a.a, M, yy + 18, '600 26px ' + F, a.v < 50 ? C.txt : C.txt3);
      D.texte(c, a.b, W - M, yy + 18, '600 26px ' + F, a.v >= 50 ? C.txt : C.txt3, 'right');
      D.rrect(c, M, yy + 38, lw, 10, 5); c.fillStyle = C.bord; c.fill();
      c.beginPath(); c.arc(M + 14 + (lw - 28) * a.v / 100, yy + 43, 14, 0, 7); c.fillStyle = C.em; c.fill(); c.lineWidth = 5; c.strokeStyle = C.fond; c.stroke();
    });
    // Trois chiffres, et le point fort.
    var ty = pied - 300, gap = 18, tw = (lw - 2 * gap) / 3, fort = x.forts[0];
    [['Yield', x.g.yield == null ? '—' : D.signe(x.g.yield, 1) + ' %', x.g.yield == null ? C.txt : D.couleur(x.g.yield)], ['Réussite', x.g.winrate == null ? '—' : U.fr(x.g.winrate, 0) + ' %', C.txt], ['Paris réglés', String(x.n), C.txt]].forEach(function (t, i) {
      var tx = M + i * (tw + gap);
      D.rrect(c, tx, ty, tw, 124, 22); c.fillStyle = C.carte; c.fill(); c.strokeStyle = C.bord; c.lineWidth = 2; c.stroke();
      D.texte(c, t[0], tx + 24, ty + 42, '600 24px ' + F, C.txt3);
      D.texte(c, t[1], tx + 24, ty + 98, D.police(c, t[1], tw - 48, 700, 48), t[2]);
    });
    if (fort) {
      D.rrect(c, M, ty + 142, lw, 112, 22); c.fillStyle = C.carte; c.fill(); c.strokeStyle = C.bord; c.stroke();
      D.texte(c, 'Mon point fort · ' + fort.quoi, M + 24, ty + 182, '600 24px ' + F, C.txt3);
      c.font = '700 36px ' + F;
      var v = D.signe(fort.yield, 1) + ' % sur ' + fort.n + ' paris', wv = c.measureText(v).width;
      D.texte(c, D.tient(c, fort.nom, lw - 48 - wv - 30), M + 24, ty + 230, '700 36px ' + F, C.txt);
      D.texte(c, v, W - M - 24, ty + 230, '700 36px ' + F, C.em, 'right');
    }
  }
  function carte() {
    var x = lire(S.vue(), false);
    if (!x.assez) { ui().toast('Il faut ' + MIN + ' paris réglés pour dessiner ta carte.', 'err'); return; }
    var body = ui().modal('Ma carte de parieur', '<div class="bilan"><div class="bilan-img"><canvas data-z="pcv" width="' + BK.Bilan.dessin.W + '" height="' + BK.Bilan.dessin.H + '" role="img" aria-label="' +
      esc('Carte de parieur : ' + x.type.nom + ', ' + x.traits.join(', ')) + '"></canvas></div><div class="row-btns">' + BK.Bilan.boutons() + '</div><p class="hint">Aucun montant en euros n\'y figure. L\'image est faite sur ton appareil ; rien n\'est envoyé.</p></div>');
    if (!body) return;
    var cv = body.querySelector('[data-z=pcv]'), o = { demo: S.mode === 'demo', bk: BK.Bilan.nomScope() };
    dessiner(cv, x, o);
    BK.Bilan.dessin.polices().then(function () { if (cv.isConnected) dessiner(cv, x, o); });
    body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-b]');
      if (b) BK.Bilan.agir(b.dataset.b, cv, 'profil-de-parieur.png', 'Mon profil de parieur');
    });
  }

  BK.Profil = { lire: lire, html: html, carte: carte, conditions: conditions, dessiner: dessiner, groupes: groupes, choisir: choisir, MIN: MIN };
})(window.BK = window.BK || {});
