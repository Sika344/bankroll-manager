/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — l'intitulé d'un pari venu d'ailleurs (BK.Titres)

   Beaucoup d'applis gardent le pari dans une seule case : « PSG - Lyon : PSG »,
   « Lakers ML », « Over 2.5 Arsenal vs Chelsea », « Mbappé buteur (Real - Barça) ».
   Le lecteur de phrases du site (js/phrase.js) en tire le match, le sport et le
   marché : un pari transféré compte alors dans l'analyse par équipe, par joueur
   et par type de pari, comme un pari noté ici.

   Règle : dans le doute, rien. Match reconnu mais pari obscur (« PSG - Lyon :
   penalty ») : le match et le sport sont gardés, le pari reste en toutes
   lettres. Lire coûte moins d'une milliseconde, mais un historique en a des
   milliers : precharger() les lit par petites tranches, sans figer la page, et
   lire() répond ensuite de mémoire.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var lus = new Map(), contexte = null, MAX = 8000;

  /* ── Les abréviations des applis, en toutes lettres ───────────────────── */
  var MOTS = [
    [/\u00a0|\u202f/g, ' '],
    [/\b(?:money ?line|m\/?l)\b/gi, ' vainqueur '],
    [/\b(?:to win(?: (?:the )?match| outright)?|match winner|h2h|head to head)\b/gi, ' vainqueur '],
    [/\bfull[- ]?time(?: result)?\b|\bft\b/gi, ' '],
    [/\b(?:o|ov)\s?(\d{1,3}[.,](?:5|25|75|0))\b/gi, 'plus de $1'],
    [/\b(?:u|un)\s?(\d{1,3}[.,](?:5|25|75|0))\b/gi, 'moins de $1'],
    [/\b(?:ah|hdp|hcp|asian handicap|handicap asiatique|spread|puck line|run line)\b/gi, 'handicap'],
    [/\bdraw no bet\b/gi, 'dnb'],
    [/\b(?:anytime|any time) (?:goal ?)?scorer\b|\bto score(?: anytime)?\b|\bags\b/gi, 'buteur'],
    [/\b(?:rebounds?|rebs?|rbs)\b/gi, 'rebonds'], [/\b(?:asts?|assists)\b/gi, 'passes décisives'], [/\bpts\b/gi, 'points'],
    [/\bdraw\b/gi, 'nul'], [/\bwinner\b/gi, 'vainqueur'],
    // « Lakers @ Celtics » : un lieu, pas une cote. « PSG - OM (1) » : le choix.
    [/([a-zà-ÿ.)])\s+@\s+(?=[a-zà-ÿ])/gi, '$1 - '], [/\(\s*([12xn]|1x|x2|12|1n|n2)\s*\)\s*$/i, ' : $1']
  ];
  var DEUX = /\s*[:,(]?\s*\b(?:btts|gg|both teams? to score|both to score|(?:les )?(?:deux|2) (?:équipes|equipes) (?:à marquer|a marquer|marquent)?)\b\s*[:-]?\s*(oui|non|yes|no|ng)?\)?/i;
  function traduire(t) {
    t = String(t || '');
    MOTS.forEach(function (m) { t = t.replace(m[0], m[1]); });
    // « BTTS PSG - OM » : le match d'abord, le pari ensuite.
    var d = DEUX.exec(t);
    if (d) t = (t.slice(0, d.index) + ' ' + t.slice(d.index + d[0].length)).replace(/^[\s:,-]+|[\s:,-]+$/g, '') + ' : les deux équipes ' + (/^n/i.test(d[1] || '') ? 'ne marquent pas' : 'marquent');
    return t.replace(/\s+/g, ' ').trim();
  }

  function contexteDe(sport) {
    var U = BK.U, st = BK.Store && BK.Store.state;
    if (!contexte) contexte = { matchs: [], noms: BK.Noms.index([]), comps: BK.Phrase.competitions([]), livres: U.books(st && st.settings), tags: [], unite: 0, bankroll: 0, impose: null };
    return Object.assign({}, contexte, { now: Date.now(), auj: U.today(), sport: BK.Sports.LIST.indexOf(sport) !== -1 && sport !== 'Autre' ? sport : null });
  }
  // Des mots qui changent le pari, et que le marché trouvé ne reprend pas toujours : « gagne la mi-temps », « Q1 », « sans encaisser »…
  var PARTIE = /\b(?:mt ?[12]?|[12](?:ere?|re|er|e|nde?|st|nd)? ?mt|mi ?temps|half|halves|[12]h|q[1-4]|[1-4]q|quart|quarter|qt ?[1-4]?|tiers|periode|period|inning|ht|ft)\b/;
  var NUANCE = /\b(?:tt|team total|encaisser|nil|clean sheet|margin|marge|ecart|qualif\w*|prolong\w*|overtime|les (?:2|deux) (?!equipes)\w+)\b/;
  var MOITIE = { ht_res: 1, ht_total: 1, ht_ft: 1 };
  function redit(c) { var vus = {}; return c.split(' ').some(function (m) { if (m.length < 3 || /^\d+$/.test(m)) return false; if (vus['_' + m]) return true; vus['_' + m] = 1; return false; }); }
  /** Le marché trouvé laisse-t-il de côté un mot qui change le pari ? c : le texte, à plat. */
  function partiel(mk, c) { return BK.Precis.est(mk.type) ? false : NUANCE.test(c) && mk.type !== 'team_total' || PARTIE.test(c) && !MOITIE[mk.type]; }
  /** « PSG - Lyon (mi-temps) », « Fils - Ruud 1er set » : le match écrit dit que le pari n'en couvre qu'un morceau. */
  function partie(mk, c) {
    c = c.replace(/\b(?:quarts? de finale|quarter ?finals?)\b/g, ' ');
    return !MOITIE[mk.type] && !/^set/.test(mk.type) && !mk.per && !/^(?:ht_most|both_halves|win_half|win_both)$/.test(mk.type) && (PARTIE.test(c) || /\b(?:1er|1ere|premier|2e|2eme|2nd|deuxieme|3e|3eme|1st|first|second|3rd) set\b/.test(c));
  }
  // « Plus de 1,5 but PSG » : le total du match, ou celui de l'équipe ? « PSG -1,5 » : jamais une simple victoire.
  // « PSG - Lyon (2-1) » : le résultat du match, sans doute, pas un score exact.
  var RESULTAT = /\(\s*\d{1,3}\s*[-–:]\s*\d{1,3}\s*\)\s*$/;
  function doute(mk, c, seul, texte) {
    return partiel(mk, c) || /^(?:score|set_score)$/.test(mk.type) && RESULTAT.test(texte) && !/\b(?:scores?|exacts?|correct|sets?)\b/.test(c) || mk.type === 'total' && (seul || redit(c)) || /^(?:res|winner|dc|dnb)$/.test(mk.type) && /(?:^|[\s(])[+\-−–]\d+[.,](?:0|00|5|50|25|75)(?![\d.,])/.test(texte);
  }
  /** Une ligne lue, si tout y est sûr. Match sûr, pari douteux : mk vaut null et pick garde les mots. */
  function sure(s, sport, texte) {
    if (!s || !s.sur || s.deduit || s.incertain || !s.sport || (sport && s.sport !== sport)) return null;
    var r = { event: s.nomA && s.nomB ? s.nomA + ' - ' + s.nomB : s.nomA || '', mk: null, pick: '', market: '', sport: s.sport, comp: s.comp || '', odds: s.odds > 1 ? s.odds : null };
    // « Vainqueur Ligue des champions : PSG » : pas de match, mais un pari clair.
    if (s.titre && s.comp && s.nomA) { r.event = s.comp; r.pick = s.nomA; r.market = 'Vainqueur'; return r; }
    var mk = s.mk && BK.Markets.valid(s.mk) ? s.mk : null, joueur = mk && BK.Markets.surJoueur(mk);
    if (mk && (joueur || (r.event && (s.nomB || BK.Markets.seul(mk, s.sport)))) && !doute(mk, BK.Colonnes.cle(texte), !s.nomB && !joueur, texte)) { r.mk = mk; return r; }
    // Un sigle pris pour une équipe (« TT », « HT ») : pas un match.
    if ([s.nomA, s.nomB].some(function (n) { return n && n.length < 3; })) r.event = '';
    var bouts = texte.split(/\s*:\s+/);
    r.pick = !mk && s.texte ? s.texte : bouts.length === 2 ? bouts[1] : texte;
    r.event = r.event || texte;
    return r;
  }
  /** Ce nom est-il celui d'une équipe ou d'un joueur connus dans ce sport ? */
  function connu(nom, sport) {
    var n = BK.U.normName(nom);
    return contexte.noms.reperer(n, function () { return false; }).some(function (g) {
      return !g.flou && g.i === 0 && g.j === n.length && g.l.some(function (y) { return y.poids > 1 && y.x.sport === sport; });
    });
  }
  // Des mots qui parlent du pari, pas du nom qu'ils suivent.
  var NEUTRE = /\b(?:\d(?:er|ere|e|eme|st|nd|rd)|sets?|mi temps|[12]?mt|half|first|second|premiere?|quarts?|demi|de finale|finale?|live|gagne|bat|vainqueur|victoire|ml|money ?line|to win|wins?)\b/g;
  var LIEN = /^(?:vs?|contre|bat|beats?|et|ou|puis|face|chez|sur|gagne|vainqueur|victoire|de|du|a|au|aux)$/;
  /**
   * Le nom reconnu est-il bien celui qui est écrit ? Chaque mot doit y être : « Atletico Mineiro » n'est pas
   * l'Atlético Madrid, « Lyon féminines » n'est pas Lyon, « Zverev M. » n'est pas Alexander Zverev.
   */
  function meme(dit, nom, sport) {
    var n = BK.U.normName(nom), mots = n.split(' '), dans;
    // « Knicks ML Knicks » : chaque mot une fois.
    var d = BK.U.normName(dit).replace(NEUTRE, ' ').split(' ').filter(function (m, i, l) { return m && l.indexOf(m) === i; }).join(' ');
    function est(q) { return q.nom === nom; }
    if (d === n || BK.Noms.connus(dit).some(est) || BK.Noms.connus(d).some(est)) return true;
    if (!BK.Noms.individuel(sport)) return BK.Noms.connus(nom).some(est) && BK.Prog.memeCamp(d, nom);
    contexteDe(null);
    dans = contexte.noms.reperer(d, function () { return false; }).filter(function (r) { return !r.flou && r.l.some(function (y) { return est(y.x); }); });
    // Une faute de frappe (« Djokovitch »).
    if (!dans.length) return d.length > 5 && !/\b[a-z]{1,2}\b/.test(d) && (contexte.noms.proche(d, sport) || []).some(function (y) { return est(y.x); });
    dans.forEach(function (r) { d = d.slice(0, r.i) + d.slice(r.i, r.j).replace(/./g, ' ') + d.slice(r.j); });
    // Il ne reste que le prénom, ou son initiale.
    return d.split(' ').every(function (m) { return !m || mots.indexOf(m) !== -1 || (m.length < 3 && mots.some(function (p) { return p.indexOf(m) === 0; })); });
  }
  /** Le match du lecteur est-il celui qui est écrit, camp pour camp ? 1 : oui ; -1 : oui, les camps dans l'autre ordre ; 0 : non. */
  function fidele(ev, dit, sport) {
    var a = BK.Sports.sides(ev), b = BK.Sports.sides(dit);
    if (!a || !b) return 0;
    return meme(b[0], a[0], sport) && meme(b[1], a[1], sport) ? 1 : meme(b[0], a[1], sport) && meme(b[1], a[0], sport) ? -1 : 0;
  }
  /** Un mot du nom laissé de côté (« Sporting KC - LA Galaxy »), pris pour l'adversaire (« Atletico Mineiro gagne ») ou pour un club qui lui ressemble (« Hannover », Anvers) ? */
  function tronque(s, texte) {
    var noms = BK.U.normName(s.nomA + ' ' + s.nomB).split(' '), m;
    if ((s.corrige || []).length && s.sport && !BK.Noms.individuel(s.sport)) return true;
    if ((s.reste || []).some(function (w) { return w.length > 2 && /^[A-ZÀ-Þ]/.test(w) && noms.indexOf(BK.U.normName(w)) === -1 && !BK.Noms.pareil(w, s.nomA || '') && !BK.Noms.pareil(w, s.nomB || ''); })) return true;
    if (!s.nomA || !s.nomB || connu(s.nomB, s.sport)) return false;
    m = new RegExp('([^\\s:,;/|()\\-–—@]+) ' + s.nomB.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').exec(texte);
    return !!m && /[a-zà-ÿ]/i.test(m[1]) && !LIEN.test(BK.U.normName(m[1]));
  }
  /** « PSG - Lyon » tout court : le match et son sport, quand les deux noms sont connus. */
  function sansChoix(l, sp, texte) {
    var s = l.length === 1 ? l[0] : null;
    if (!s || !s.sur || s.incertain || !s.nomA || !s.nomB || (sp && s.sport !== sp) || !connu(s.nomA, s.sport) || !connu(s.nomB, s.sport)) return null;
    var event = s.nomA + ' - ' + s.nomB;
    return [{ event: event, mk: null, pick: /[\d:()]/.test(texte) ? texte : event, market: '', sport: s.sport, comp: s.comp || '', odds: null }];
  }
  /** Le texte et son sport, à l'identique d'une lecture à l'autre. */
  function net(t) { return String(t || '').replace(/[ \t\u00a0\u202f]+/g, ' ').replace(/ ?[\r\n]+ ?/g, ' | ').trim(); }
  function clef(texte, sport) { return (sport || '') + '\n' + net(texte); }
  function phrase(texte, sp) {
    if (texte.length < 2 || texte.length > 400) return null;
    var d = BK.Phrase.lire(traduire(texte), contexteDe(sp));
    if (!d || !d.lignes.length) return null;
    if (d.lignes.some(function (s) { return tronque(s, texte); })) return null;
    if ((d.manque || []).indexOf('choix') !== -1) return sansChoix(d.lignes, sp, texte);
    var r = d.lignes.map(function (s) { return sure(s, sp, texte); });
    if (!r.every(Boolean)) return null;
    if (r.length > 1) {
      // « PSG gagne et plus de 2,5 buts (PSG - Lyon) » : un seul match, un seul pari.
      var duel = d.lignes.filter(function (s) { return s.nomA && s.nomB; }), un = duel[0];
      if (duel.length === 1 && d.lignes.some(function (s) { return s !== un && !s.nomB && (s.nomA === un.nomA || s.nomA === un.nomB); })) {
        r = [r[d.lignes.indexOf(un)]]; r[0].mk = null; r[0].pick = texte;
      } else if (r.some(function (x) { return !x.mk && x.pick === texte; })) return null;
    }
    return r;
  }
  /** L'intitulé → [{event, mk, pick, market, sport, comp, odds}, …] (plusieurs : un combiné), ou null s'il n'est pas compris. */
  function lire(texte, sport) {
    texte = net(texte);
    if (texte.length < 2) return null;
    var k = clef(texte, sport);
    if (lus.has(k)) return lus.get(k);
    var r = null, sp = BK.Sports.LIST.indexOf(sport) !== -1 && sport !== 'Autre' ? sport : null;
    try {
      // « Lakers ML | Celtics ML », une sélection par ligne de la case : chaque morceau doit se lire seul. Sinon « PSG - Lyon | PSG » se lit d'un bloc.
      var parts = texte.split(/\s*(?:\||;|\/\/|•)\s*/).filter(Boolean);
      if (parts.length > 1) {
        var l = parts.map(function (t) { return phrase(t, sp); });
        if (l.every(Boolean)) r = [].concat.apply([], l);
      }
      r = r || phrase(texte.replace(/ \| /g, ' - '), sp);
    } catch (_) { r = null; }
    if (lus.size > MAX) lus.clear();
    lus.set(k, r);
    return r;
  }
  /** Lit d'avance une liste de [texte, sport], par tranches ; avance(fait, total) à chaque pause. → Promise. stop() vrai : on arrête. */
  function precharger(liste, avance, stop) {
    var vus = {}, reste = liste.filter(function (x) { var k = clef(x[0], x[1]); if (vus['_' + k] || lus.has(k)) return false; vus['_' + k] = 1; return true; });
    var i = 0;
    return new Promise(function (fini) {
      (function tranche() {
        if (stop && stop()) return fini(false);
        var t = Date.now();
        while (i < reste.length && Date.now() - t < 24) { lire(reste[i][0], reste[i][1]); i++; }
        if (avance) avance(i, reste.length);
        if (i < reste.length) setTimeout(tranche, 0); else fini(true);
      })();
    });
  }

  BK.Titres = { lire: lire, precharger: precharger, traduire: traduire, partiel: partiel, partie: partie, fidele: fidele, oublier: function () { lus.clear(); contexte = null; } };
})(window.BK = window.BK || {});
