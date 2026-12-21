/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — marchés structurés, tous sports (BK.Markets)

   Une ligne de pari peut porter un marché STRUCTURÉ (sel.mk). C'est ce qui
   permet de la régler à partir du score, tout seul ou d'un geste
   (js/settle.js). Un marché non reconnu reste « other » : réglage à la main,
   jamais deviné.

     sel.mk = { type, side, ou, line, score, yes, dc, par }
       side  'A' | 'B' (camp de gauche / de droite de l'événement) ;
             'X' = nul, pour 1N2 et handicap à 3 issues seulement
       ou    'over' | 'under'        line  nombre (−1,5 ; 2,25 ; 220,5…)
       score « 2-1 » vu du camp A (tennis : sets du joueur choisi)
       yes   true | false            dc    '1X' | '12' | 'X2'
       par   'even' | 'odd'

   Tennis (et padel) : types historiques (winner, set1, games_ou…), inchangés.
   Autres sports : res (1N2), dc, dnb, winner, total, team_total, hcp (2
   issues, quarts de ligne compris), hcp3 (3 issues, ligne entière portée par
   A), btts, score, odd_even. La famille du sport (js/sports.js) dit comment
   le score se lit.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U;
  function S() { return BK.Sports; }

  /* Marchés tennis (liste du ticket d'un match MatchUp). */
  var TYPES = [
    ['winner', 'Vainqueur du match'],
    ['set1', 'Vainqueur du 1er set'],
    ['games_ou', 'Total de jeux'],
    ['games_hcp', 'Handicap jeux'],
    ['sets_ou', 'Nombre de sets'],
    ['sets_hcp', 'Handicap sets'],
    ['set_score', 'Score exact (sets)'],
    ['win_a_set', 'Gagne au moins un set'],
    ['tiebreak', 'Tie-break dans le match'],
    ['other', 'Autre marché']
  ];
  var LABEL = {};
  TYPES.forEach(function (t) { LABEL[t[0]] = t[1]; });
  // Libellés génériques (statistiques sans sport connu) ; à la saisie, label().
  LABEL.res = 'Résultat (1N2)'; LABEL.dc = 'Double chance'; LABEL.dnb = 'Remboursé si match nul';
  LABEL.total = 'Plus / moins'; LABEL.team_total = 'Total d\'une équipe'; LABEL.hcp = 'Handicap';
  LABEL.hcp3 = 'Handicap 3 issues'; LABEL.btts = 'Les deux équipes marquent'; LABEL.score = 'Score exact';
  LABEL.odd_even = 'Pair / impair';

  var NEEDS = {
    winner: ['side'], set1: ['side'], win_a_set: ['side'],
    games_ou: ['ou', 'line'], sets_ou: ['ou', 'line'],
    games_hcp: ['side', 'line'], sets_hcp: ['side', 'line'],
    set_score: ['side', 'score'], tiebreak: ['yes'],
    res: ['side3'], dc: ['dc'], dnb: ['side'], total: ['ou', 'line'], team_total: ['side', 'ou', 'line'],
    hcp: ['side', 'line'], hcp3: ['side3', 'iline'], btts: ['yes'], score: ['gscore'], odd_even: ['par'],
    other: []
  };
  var SCORES = ['2-0', '2-1', '1-2', '0-2', '3-0', '3-1', '3-2', '2-3', '1-3', '0-3'];
  var TENNIS = ['set1', 'games_ou', 'games_hcp', 'sets_ou', 'sets_hcp', 'set_score', 'win_a_set', 'tiebreak'];

  function finite(v) { return typeof v === 'number' && isFinite(v); }
  /** Ligne au quart près (2,25 · −1,75…) : au-delà, ce n'est pas une ligne de bookmaker. */
  function quarter(v) { return finite(v) && Math.abs(v * 4 - Math.round(v * 4)) < 1e-9; }

  /** Le marché est-il complet (donc réglable à partir du score) ? */
  function valid(mk) {
    if (!mk || !NEEDS[mk.type] || mk.type === 'other') return false;
    return NEEDS[mk.type].every(function (k) {
      if (k === 'side') return mk.side === 'A' || mk.side === 'B';
      if (k === 'side3') return mk.side === 'A' || mk.side === 'B' || mk.side === 'X';
      if (k === 'ou') return mk.ou === 'over' || mk.ou === 'under';
      if (k === 'line') return quarter(mk.line);
      if (k === 'iline') return finite(mk.line) && Math.round(mk.line) === mk.line;
      if (k === 'score') return SCORES.indexOf(mk.score) !== -1;
      if (k === 'gscore') return /^\d{1,3}-\d{1,3}$/.test(String(mk.score || ''));
      if (k === 'yes') return mk.yes === true || mk.yes === false;
      if (k === 'dc') return mk.dc === '1X' || mk.dc === '12' || mk.dc === 'X2';
      if (k === 'par') return mk.par === 'even' || mk.par === 'odd';
      return false;
    });
  }

  function signed(v) {
    if (v == null || !isFinite(v)) return '?';
    var s = Math.abs(v).toString().replace('.', ',');
    return (v > 0 ? '+' : v < 0 ? '−' : '') + s;
  }
  function frLine(v) { return v != null && isFinite(v) ? String(v).replace('.', ',') : '?'; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  /** Libellé d'un marché pour un sport donné (menu de saisie, statistiques). */
  function label(type, sport) {
    var I = S().info(sport || 'Tennis'), u = I.unit[1] || 'points';
    if (I.kind === 'tennis' && (TENNIS.indexOf(type) !== -1 || type === 'winner' || type === 'other')) return LABEL[type];
    switch (type) {
      case 'res': return I.ot ? 'Résultat 1N2 (temps réglementaire)' : 'Résultat (1N2)';
      case 'dc': return 'Double chance';
      case 'dnb': return 'Remboursé si match nul';
      case 'winner':
        if (I.kind === 'sets') return 'Vainqueur du match';
        if (I.ot) return 'Vainqueur (prolongation et TAB inclus)';
        if (I.kind === 'points') return I.name === 'Autre' ? 'Vainqueur' : 'Vainqueur (prolongations incluses)';
        if (I.kind === 'duel') return I.markets[0] === 'other' ? 'Face-à-face' : 'Vainqueur (nul = remboursé)';
        return 'Vainqueur';
      case 'total':
        if (I.kind === 'points') return 'Total de ' + u;
        return 'Nombre de ' + u + (I.ot ? ' (temps réglementaire)' : '');
      case 'team_total': return cap(u) + ' d\'une équipe';
      case 'hcp': return I.name === 'Football' ? 'Handicap asiatique' : I.kind === 'sets' ? 'Handicap (' + u + ')' : 'Handicap';
      case 'hcp3': return 'Handicap 3 issues (1N2)';
      case 'btts': return 'Les deux équipes marquent';
      case 'score': return 'Score exact';
      case 'odd_even': return 'Total pair / impair';
      case 'other': return 'Autre marché (texte libre)';
      default: return LABEL[type] || 'Autre marché';
    }
  }

  /** [[type, libellé], …] proposés pour un sport, dans l'ordre du menu. */
  function typesFor(sport) {
    return S().info(sport).markets.map(function (t) { return [t, label(t, sport)]; });
  }

  /** Texte lisible du pari : {market, pick}. sport absent = tennis (paris MatchUp). */
  function describe(mk, pa, pb, sport) {
    if (!mk) return { market: '', pick: '' };
    sport = sport || 'Tennis';
    var who = mk.side === 'A' ? pa : mk.side === 'B' ? pb : '?';
    var line = frLine(mk.line);
    var lbl = label(mk.type, sport);
    var u = function (n) { return S().unit(sport, n); };
    var ou = mk.ou === 'under' ? 'Moins de ' : 'Plus de ';
    switch (mk.type) {
      case 'winner': return { market: lbl, pick: who };
      case 'set1': return { market: lbl, pick: who };
      case 'win_a_set': return { market: lbl, pick: who };
      case 'games_ou': return { market: lbl, pick: ou + line + ' jeux' };
      case 'sets_ou': return { market: lbl, pick: ou + line + ' sets' };
      case 'games_hcp': return { market: lbl, pick: who + ' ' + signed(mk.line) + ' jeux' };
      case 'sets_hcp': return { market: lbl, pick: who + ' ' + signed(mk.line) + (Math.abs(mk.line) >= 2 ? ' sets' : ' set') };
      case 'set_score': return { market: lbl, pick: who + ' ' + (mk.score || '?') };
      case 'tiebreak': return { market: lbl, pick: mk.yes === false ? 'Non' : 'Oui' };
      case 'res': return { market: lbl, pick: mk.side === 'X' ? 'Match nul' : who };
      case 'dc': return { market: lbl, pick: mk.dc === '1X' ? pa + ' ou nul' : mk.dc === 'X2' ? 'Nul ou ' + pb : mk.dc === '12' ? pa + ' ou ' + pb : '?' };
      case 'dnb': return { market: lbl, pick: who };
      case 'total': return { market: lbl, pick: (ou + line + ' ' + u(mk.line)).trim() };
      case 'team_total': return { market: lbl, pick: (who + ' : ' + ou.toLowerCase() + line + ' ' + u(mk.line)).trim() };
      case 'hcp': return { market: lbl, pick: (who + ' ' + signed(mk.line) + (S().kind(sport) === 'sets' ? ' ' + u(mk.line) : '')).trim() };
      case 'hcp3': {
        var l = finite(mk.line) ? mk.line : 0;
        return { market: lbl, pick: mk.side === 'X' ? 'Nul (' + pa + ' ' + signed(l) + ')' : mk.side === 'B' ? pb + ' (' + signed(-l) + ')' : pa + ' (' + signed(l) + ')' };
      }
      case 'btts': return { market: lbl, pick: mk.yes === false ? 'Non' : 'Oui' };
      case 'score': return { market: lbl, pick: mk.score || '?' };
      case 'odd_even': return { market: lbl, pick: mk.par === 'odd' ? 'Impair' : 'Pair' };
      default: return { market: mk.text || LABEL.other, pick: mk.pick || '' };
    }
  }

  /** Le même pari, camps A et B échangés (affiche lue à l'envers du programme). */
  function flip(mk) {
    if (!mk) return mk;
    var m = Object.assign({}, mk);
    if (m.side === 'A' || m.side === 'B') m.side = m.side === 'A' ? 'B' : 'A';
    if (m.dc === '1X' || m.dc === 'X2') m.dc = m.dc === '1X' ? 'X2' : '1X';
    if (m.type === 'hcp3' && finite(m.line)) m.line = -m.line || 0;          // ligne portée par A
    if (m.type === 'score' && /^\d+-\d+$/.test(String(m.score || ''))) m.score = m.score.split('-').reverse().join('-');
    return m;
  }

  /* ── Lecture d'un libellé de bookmaker ──────────────────────────────────── */
  function low(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[−–—]/g, '-').replace(/(\d),(\d)/g, '$1.$2');
  }

  /** Mots du nom de famille d'un joueur (tout sauf le premier mot, ≥ 3 lettres).
   *  « Maria Camila Osorio Serrano » → camila, osorio, serrano : un bookmaker
   *  qui écrit « C. Osorio » est ainsi reconnu. */
  function surnameTokens(name) {
    var t = U.normName(name).split(' ').filter(Boolean);
    var rest = t.length > 1 ? t.slice(1) : t;
    return rest.filter(function (w) { return w.length >= 3; });
  }

  /** Quel joueur le texte désigne-t-il ? 'A', 'B' ou null (aucun / les deux). */
  function sideOf(text, pa, pb) {
    var nt = ' ' + U.normName(text) + ' ';
    function score(name) {
      return surnameTokens(name).reduce(function (n, w) { return n + (nt.indexOf(' ' + w + ' ') !== -1 ? 1 : 0); }, 0);
    }
    var a = pa ? score(pa) : 0, b = pb ? score(pb) : 0;
    if (a > b) return 'A';
    if (b > a) return 'B';
    return null;
  }

  /** Quel camp (équipe, combattant…) le texte désigne-t-il ? 'A', 'B', 'X'
   *  (nul) ou null. Tous les mots du nom comptent (« Paris SG » ↔ « Paris
   *  Saint-Germain »), « 1 » / « 2 » / « N » aussi. */
  function teamSide(text, pa, pb) {
    // Nombres isolés retirés (« G2 +1,5 » → « G2 ») : un chiffre DANS un nom reste.
    var t = (' ' + low(text).replace(/\(.*?\)/g, ' ') + ' ').replace(/\s[+-]?\d+(\.\d+)?(?=\s)/g, ' ').replace(/\s+/g, ' ').trim();
    if (/^(1|domicile|home)$/.test(t)) return 'A';
    if (/^(2|exterieur|away)$/.test(t)) return 'B';
    if (/^(n|x|nul|match nul|le nul|draw|egalite)$/.test(t)) return 'X';
    var nt = ' ' + U.normName(t) + ' ';
    function score(name) {
      var full = U.normName(name);
      if (!full) return 0;
      if (nt.trim() === full) return 100;
      return full.split(' ').filter(function (w) { return w.length >= 2; })
        .reduce(function (n, w) { return n + (nt.indexOf(' ' + w + ' ') !== -1 ? 1 : 0); }, 0);
    }
    var a = score(pa), b = score(pb);
    if (a > b) return 'A';
    if (b > a) return 'B';
    return null;
  }

  /** Double chance écrite dans le pick : « 1X », « X2 », « PSG ou nul », « Nul / Lyon », « PSG ou Lyon ». */
  function dcDe(p, pa, pb) {
    var q = p.replace(/\s/g, '');
    if (/^(1x|1n|x1|n1)$/.test(q)) return '1X';
    if (/^(x2|n2|2x|2n)$/.test(q)) return 'X2';
    var parts = p.split(/\bou\b|\/|\bor\b/);
    if (parts.length !== 2) return null;
    var s = parts.map(function (x) { return teamSide(x, pa, pb); });
    if (!s[0] || !s[1] || s[0] === s[1]) return null;
    var k = s.slice().sort().join('');
    return k === 'AX' ? '1X' : k === 'BX' ? 'X2' : k === 'AB' ? '12' : null;
  }

  function firstNumber(s, signedOnly) {
    var rx = signedOnly ? /(^|[^\d.])([+-]\s?\d{1,3}(?:\.\d{1,2})?)(?!\d)/ : /(^|[^\d.])([+-]?\s?\d{1,3}(?:\.\d{1,2})?)(?!\d)/;
    var m = String(s).match(rx);
    return m ? parseFloat(m[2].replace(/\s/g, '')) : null;
  }

  /**
   * Libellés de bookmaker → marché TENNIS structuré, ou null si on ne sait
   * pas. Sert à l'OCR et à la saisie libre d'un pari relié à un match MatchUp.
   * Règle : dans le doute, null (réglage manuel). Un marché mal compris
   * réglerait le pari dans le mauvais sens.
   */
  function parse(market, pick, pa, pb) {
    var m = low(market), p = low(pick), all = m + ' | ' + p;
    var side = sideOf(pick, pa, pb);
    var mSide = sideOf(market, pa, pb);

    // Total ou handicap PROPRE À UN JOUEUR (« jeux remportés par Sinner ») :
    // le score total ne suffit pas à le régler sans ambiguïté → manuel.
    if (mSide && /jeux|games|aces|points/.test(m) && !/handicap/.test(m)) return null;

    if (/tie[ -]?break|jeu decisif/.test(m)) {
      var yes = /\b(oui|yes)\b/.test(p) ? true : /\b(non|no)\b/.test(p) ? false : null;
      return yes == null ? null : { type: 'tiebreak', yes: yes };
    }
    if (/score (exact|final|du match)|resultat exact|correct score|score en sets/.test(m)) {
      var sm = p.match(/\b([0-3])\s*[-:]\s*([0-3])\b/);
      if (!sm || !side) return null;
      var sc = sm[1] + '-' + sm[2];
      return SCORES.indexOf(sc) !== -1 ? { type: 'set_score', side: side, score: sc } : null;
    }
    if (/au moins un set|gagne(r)? un set|remporte(r)? un set|un set gagne|to win a set/.test(all)) {
      return side ? { type: 'win_a_set', side: side } : null;
    }
    if (/(1er|premier|1st|first) set|set 1\b/.test(m) && /(vainqueur|gagnant|winner|resultat|gagne)/.test(m)) {
      return side ? { type: 'set1', side: side } : null;
    }
    if (/handicap/.test(m)) {
      var line = firstNumber(p, true);
      if (line == null || !side) return null;
      if (/\bsets?\b/.test(m) && !/jeu/.test(m)) return { type: 'sets_hcp', side: side, line: line };
      if (/jeu|game/.test(m)) return { type: 'games_hcp', side: side, line: line };
      return null;
    }
    var ou = /\b(plus|over)\b|\+ de/.test(p) ? 'over' : /\b(moins|under)\b|- de/.test(p) ? 'under' : null;
    if (/\bsets?\b/.test(m) && /(nombre|total)/.test(m)) {
      var ls = firstNumber(p.replace(/\b(plus|moins|de|over|under)\b/g, ' '), false);
      return ou && ls != null ? { type: 'sets_ou', ou: ou, line: Math.abs(ls) } : null;
    }
    if (/jeux|games/.test(m) || (/jeux|games/.test(p) && ou)) {
      var lg = firstNumber(p.replace(/\b(plus|moins|de|over|under)\b/g, ' '), false);
      if (lg == null) lg = firstNumber(m.replace(/\b(plus|moins|de|over|under)\b/g, ' '), false);
      return ou && lg != null ? { type: 'games_ou', ou: ou, line: Math.abs(lg) } : null;
    }
    if (/vainqueur|gagnant|face a face|resultat( du match| final)?|match winner|winner|victoire|qui (va )?gagne|1n2/.test(m)) {
      if (/\bset|jeu/.test(m)) return null;
      return side ? { type: 'winner', side: side } : null;
    }
    // Aucun libellé de marché, mais le pick désigne un des deux joueurs : c'est
    // la présentation par défaut du vainqueur chez la plupart des bookmakers.
    if (!m.trim() && side && !/\d/.test(p.replace(/\b\d{1,2}[.,]\d{2}\b/g, ''))) {
      return { type: 'winner', side: side, deduced: true };
    }
    return null;
  }

  /**
   * Libellés de bookmaker → marché structuré pour un sport À SCORE (football,
   * basket, hockey, volley…), ou null. Même règle : dans le doute, null.
   */
  function parseTeam(market, pick, pa, pb, sport) {
    var I = S().info(sport), m = low(market), p = low(pick), all = m + ' | ' + p;
    // Marché d'une partie du match (mi-temps, période, quart-temps, 1er set,
    // map 2…) : le score final ne le règle pas → réglage à la main.
    if (/mi-?temps|half|periode|quart-?temps|\bquart\b|\b(1er|2e|premier|second|1st|2nd)\b.*\b(set|map|manche|period)|\b(set|map|manche|frame) \d|prolongation seule|tirs au but seul/.test(m)) return null;
    var side = teamSide(pick, pa, pb), mSide = teamSide(market, pa, pb);
    var ou = /\b(plus|over)\b|\+ de/.test(p) ? 'over' : /\b(moins|under)\b|- de/.test(p) ? 'under' : null;
    var res = null;

    if (/deux equipes (marquent|marqueront|vont marquer)|both teams to score|\bbtts\b|chaque equipe marque/.test(all)) {
      var yes = /\b(oui|yes)\b/.test(p) ? true : /\b(non|no)\b/.test(p) ? false : null;
      // Le pick EST la phrase (« Les deux équipes marquent ») : oui.
      if (yes == null && /deux equipes (marquent|marqueront|vont marquer)|both teams to score|chaque equipe marque/.test(p)) yes = true;
      if (yes != null) res = { type: 'btts', yes: yes };
    } else if (/double chance/.test(m)) {
      var q = p.replace(/\s/g, ''), dc = null;
      if (/^(1x|1n)$/.test(q)) dc = '1X'; else if (/^(x2|n2)$/.test(q)) dc = 'X2'; else if (q === '12') dc = '12';
      else {
        var parts = p.split(/\bou\b|\/|\bor\b/).map(function (x) { return teamSide(x, pa, pb); });
        if (parts.length === 2 && parts[0] && parts[1]) {
          var k = parts.slice().sort().join('');
          dc = k === 'AX' ? '1X' : k === 'BX' ? 'X2' : k === 'AB' ? '12' : null;
        }
      }
      if (dc) res = { type: 'dc', dc: dc };
    } else if (/rembourse si (match )?nul|draw no bet|\bdnb\b|nul rembourse/.test(m)) {
      if (side === 'A' || side === 'B') res = { type: 'dnb', side: side };
    } else if (/score exact|resultat exact|correct score|score final/.test(m)) {
      var sm = p.match(/\b(\d{1,3})\s*[-:]\s*(\d{1,3})\b/);
      if (sm) res = { type: 'score', score: (+sm[1]) + '-' + (+sm[2]) };
    } else if (/\b(pair|impair)\b|odd\/even|odd or even/.test(all)) {
      var par = /\bimpair\b|\bodd\b/.test(p) ? 'odd' : /\bpair\b|\beven\b/.test(p) ? 'even' : null;
      if (par) res = { type: 'odd_even', par: par };
    } else if (/handicap|ecart|spread|run line|puck line/.test(m)) {
      var line = firstNumber(p, true);
      if (line == null) line = firstNumber(m, true);
      var hs = teamSide(p.replace(/\bnul\b/, ''), pa, pb), isX = /\bnul\b|\bdraw\b|^x\b/.test(p);
      if (line != null && (hs === 'A' || hs === 'B' || isX)) {
        if (I.draw && !/asiatique|asian/.test(m) && Math.round(line) === line) {
          // « OM (+1) » : la ligne est donnée pour B ; on la porte sur A.
          res = { type: 'hcp3', side: isX ? 'X' : hs, line: hs === 'B' && !isX ? -line : line };
        } else if (!isX) res = { type: 'hcp', side: hs, line: line };
      }
    } else if (ou && (/total|nombre|buts|points|plus\/moins|over\/under|o\/u|sets|maps|frames|manches/.test(m) || /buts?|points?|sets?|maps?|frames?/.test(p) || !m.trim())) {
      var ln = firstNumber(p.replace(/\b(plus|moins|de|over|under)\b/g, ' '), false);
      if (ln == null) ln = firstNumber(m, false);
      var who = mSide === 'A' || mSide === 'B' ? mSide : (side === 'A' || side === 'B') ? side : null;
      if (ln != null) res = who ? { type: 'team_total', side: who, ou: ou, line: Math.abs(ln) } : { type: 'total', ou: ou, line: Math.abs(ln) };
    } else if (/1n2|1x2|resultat( du match| final)?|temps reglementaire/.test(m)) {
      // 1N2 explicite. Hockey : temps réglementaire ; boxe : nul possible.
      if (I.draw && side) res = { type: 'res', side: side };
      else if (!I.draw && (side === 'A' || side === 'B')) res = { type: 'winner', side: side };
    } else if (/vainqueur|gagnant|victoire|match winner|winner|moneyline|qui (va )?gagne|face a face/.test(m)) {
      // « Vainqueur » sans nul : prolongations comprises (basket, hockey…),
      // nul remboursé (MMA, boxe). Sport à nul hors hockey et boxe : on ne
      // devine pas entre 1N2 et vainqueur qualifié → manuel.
      if ((side === 'A' || side === 'B') && (!I.draw || I.ot || I.name === 'Boxe')) res = { type: 'winner', side: side };
    } else if (!m.trim()) {
      // Pas de libellé de marché : le pick seul (tableur importé, ticket lu).
      var dcx = I.draw ? dcDe(p, pa, pb) : null, hl = firstNumber(p, true), hsd = teamSide(p, pa, pb);
      if (dcx) res = { type: 'dc', dc: dcx, deduced: true };
      // « PSG ou nul » sans nul possible, « A / B »… : on ne devine pas.
      else if (/\bou\b|\/|\bor\b/.test(p)) res = null;
      // « Toulouse -7,5 » : handicap ; demi-point seulement (pas d'égalité
      // possible, européen et asiatique se règlent pareil).
      else if (hl != null && (hsd === 'A' || hsd === 'B') && Math.abs(hl % 1) === 0.5) res = { type: 'hcp', side: hsd, line: hl, deduced: true };
      // Le pick nomme un camp (ou « 1 », « 2 » du 1N2) : vainqueur (1N2 si nul possible).
      else {
        var cs = /^[12]$/.test(p.trim()) ? (p.trim() === '1' ? 'A' : 'B') : !/\d/.test(p.replace(/\b\d{1,3}[.,]\d{2}\b/g, '')) ? side : null;
        if (cs && I.draw) res = { type: 'res', side: cs, deduced: true };
        else if (cs && cs !== 'X') res = { type: 'winner', side: cs, deduced: true };
      }
    }
    return res && I.markets.indexOf(res.type) !== -1 && valid(res) ? res : null;
  }

  /** Lecture d'un libellé pour n'importe quel sport (tennis : parse). */
  function parseAny(market, pick, pa, pb, sport) {
    var k = S().kind(sport || 'Autre');
    if (k === 'tennis') return parse(market, pick, pa, pb);
    return parseTeam(market, pick, pa, pb, sport);
  }

  BK.Markets = {
    TYPES: TYPES, LABEL: LABEL, NEEDS: NEEDS, SCORES: SCORES,
    valid: valid, describe: describe, label: label, typesFor: typesFor, parse: parse, parseTeam: parseTeam,
    parseAny: parseAny, sideOf: sideOf, teamSide: teamSide, signed: signed, flip: flip
  };
})(window.BK = window.BK || {});
