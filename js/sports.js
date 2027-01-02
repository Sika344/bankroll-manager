/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — les sports (BK.Sports)

   Un seul endroit pour tout ce qui change d'un sport à l'autre : icône,
   unité du score, marchés proposés à la saisie, compétitions suggérées,
   exemples dans les champs, et la FAMILLE du sport, qui dit comment un pari
   se règle à partir du score (js/settle.js) :

     tennis  — score en sets et jeux (« 6-4 3-6 7-5 ») : tennis, padel ;
     buts    — score entier, nul possible au temps réglementaire : football,
               rugby, handball, hockey (hockey : vainqueur après prolongation
               ou tirs au but en plus, pour le marché « Vainqueur ») ;
     points  — score final prolongations comprises, jamais de nul :
               basket, football américain, baseball ;
     sets    — score en sets, frames ou maps (« 3-1 ») : volley, fléchettes,
               snooker, tennis de table, badminton, eSport ;
     duel    — pas de score, un vainqueur (ou nul) : MMA, boxe ; golf, F1 et
               cyclisme pour les face-à-face (le reste en texte libre).

   Les sports d'équipe ont en plus leurs paris sur un JOUEUR (buteur, points
   d'un basketteur, marqueur d'essai…) : table JOUEURS ci-dessous.

   Aucun accès au DOM ni au stockage : chargé tel quel par les bancs Node.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';

  /* Marchés proposés à la saisie, par groupes, dans l'ordre du menu (le premier
     est le choix par défaut). Les libellés vivent dans js/markets.js et
     js/precis.js. « ~ » : compris sur un ticket, dans une phrase ou en texte
     libre, mais trop rare pour encombrer le menu. */
  var MK = {
    foot: menu([['Les plus joués', 'res dc total btts score'],
      ['Résultat', 'dnb win_lead2 hcp3 hcp margin win_nil qualif ~win_match ~overtime'],
      ['Buts', 'team_total range odd_even first_team last_team clean ~multi_total'],
      ['Deux paris en un', 'res_total res_btts dc_total dc_btts btts_total'],
      ['Mi-temps', 'ht_res ht_total ht_ft per_res per_total per_team per_btts ht_most win_half ~win_both ~both_halves ~per_dc ~per_hcp ~per_score'],
      ['Corners, cartons, tirs', 'corners cards stat_team stat_most stat_ou red pen']]),
    main: menu([['Les plus joués', 'res hcp total dc'],
      ['Autour du score', 'margin dnb hcp3 team_total res_total odd_even ~dc_total ~range ~win_match ~qualif ~overtime'],
      ['Mi-temps', 'ht_res ht_total ht_ft per_res per_total per_hcp per_team win_half ~ht_most ~win_both ~both_halves ~per_dc ~per_score']]),
    hockey: menu([['Les plus joués', 'res winner total dc btts'],
      ['Autour du score', 'dnb hcp3 hcp team_total score res_total overtime odd_even ~range ~clean ~win_nil ~dc_total ~dc_btts ~btts_total'],
      ['Une période', 'ht_res ht_total per_res per_total per_team ~per_btts ~per_dc ~per_hcp ~per_score']]),
    points: menu([['Les plus joués', 'winner hcp total team_total'],
      ['Autour du score', 'margin res_total overtime odd_even'],
      ['Mi-temps, quart-temps', 'ht_res ht_total ht_ft per_res per_total per_hcp per_team ~ht_most ~win_half ~win_both ~per_dc']]),
    baseball: menu([['', 'winner hcp total team_total margin res_total odd_even']]),
    volley: menu([['Le match', 'winner hcp total score win_a_set both_set'], ['Un set, les points', 'per_res per_total per_hcp pts_ou pts_hcp']]),
    sets: menu([['', 'winner hcp total score win_a_set both_set']]),
    longs: menu([['', 'winner hcp total score']]),
    tennis: menu([['Le match', 'winner sets_ou sets_hcp set_score win_a_set tiebreak both_set sets_exact set1_match ~win_nil ~win_sets'],
      ['Les jeux', 'games_ou games_hcp games_player res_total odd_even'],
      ['Un set', 'set1 setn set_ou set_hcp set_exact set_tb'],
      ['Aces, doubles fautes, breaks', 'serv_ou serv_player serv_most serv_hcp']]),
    mma: menu([['', 'winner fight_end fight_how fight_dec rounds fight_round fight_win_round']]),
    boxe: menu([['', 'winner res']]),
    libre: menu([['', 'winner']], true),
    autre: menu([['', 'winner res total hcp score']])
  };
  /** { tous : les marchés compris, menu : ceux du menu, dans : { type: son groupe } } ; libre : le texte libre d'abord. */
  function menu(groupes, libre) {
    var m = { tous: [], menu: [], dans: {}, libre: !!libre };
    groupes.forEach(function (g) {
      g[1].split(' ').forEach(function (t) {
        var rare = t.charAt(0) === '~', x = rare ? t.slice(1) : t;
        m.tous.push(x); m.dans[x] = g[0];
        if (!rare) m.menu.push(x);
      });
    });
    return m;
  }

  /* nom : [icône, famille, marchés, unité [1, plusieurs], côté, exemple A, exemple B,
            ligne de total, ligne de handicap, compétitions suggérées] */
  var DEF = {
    'Football': ['⚽', 'buts', MK.foot, ['but', 'buts'], 'Équipe', 'PSG', 'OM', '2,5', '-1,5',
      ['Ligue 1', 'Ligue 2', 'Premier League', 'Liga', 'Serie A', 'Bundesliga', 'Ligue des champions', 'Ligue Europa',
        'Ligue Conférence', 'Coupe de France', 'Liga Portugal', 'Eredivisie', 'Pro League', 'Championship', 'Ligue des nations',
        'Coupe du monde', 'Euro', 'MLS', 'Saudi Pro League', 'National']],
    'Tennis': ['🎾', 'tennis', MK.tennis, ['jeu', 'jeux'], 'Joueur', 'Sinner', 'Alcaraz', '22,5', '-3,5',
      ['Open d\'Australie', 'Roland-Garros', 'Wimbledon', 'US Open', 'Masters 1000', 'ATP 500', 'ATP 250', 'WTA 1000',
        'WTA 500', 'WTA 250', 'Challenger', 'ITF', 'ATP Finals', 'WTA Finals', 'Coupe Davis', 'United Cup']],
    'Basketball': ['🏀', 'points', MK.points, ['point', 'points'], 'Équipe', 'Lakers', 'Celtics', '220,5', '-5,5',
      ['NBA', 'Euroligue', 'Betclic Élite', 'Eurocoupe', 'Liga ACB', 'WNBA', 'Coupe du monde FIBA', 'EuroBasket']],
    'Rugby': ['🏉', 'buts', MK.main, ['point', 'points'], 'Équipe', 'Toulouse', 'La Rochelle', '45,5', '-7,5',
      ['Top 14', 'Pro D2', 'Champions Cup', 'Challenge Cup', 'Tournoi des Six Nations', 'Coupe du monde', 'Premiership',
        'United Rugby Championship', 'Super Rugby', 'Test-match']],
    'Hockey': ['🏒', 'buts', MK.hockey, ['but', 'buts'], 'Équipe', 'Rangers', 'Bruins', '5,5', '-1,5',
      ['NHL', 'Ligue Magnus', 'KHL', 'SHL', 'Liiga', 'DEL', 'Championnat du monde']],
    'Handball': ['🤾', 'buts', MK.main, ['but', 'buts'], 'Équipe', 'PSG', 'Montpellier', '58,5', '-3,5',
      ['Starligue', 'Ligue des champions EHF', 'Ligue Butagaz Énergie', 'Championnat du monde', 'Euro']],
    'Volleyball': ['🏐', 'sets', MK.volley, ['set', 'sets'], 'Équipe', 'Tours', 'Chaumont', '3,5', '-1,5',
      ['Ligue A', 'Ligue des champions CEV', 'Ligue des nations', 'Championnat du monde', 'SuperLega']],
    'Football US': ['🏈', 'points', MK.points, ['point', 'points'], 'Équipe', 'Chiefs', 'Eagles', '45,5', '-3,5',
      ['NFL', 'NCAA']],
    'Baseball': ['⚾', 'points', MK.baseball, ['point', 'points'], 'Équipe', 'Yankees', 'Dodgers', '8,5', '-1,5',
      ['MLB', 'NPB', 'KBO']],
    'MMA': ['🥊', 'duel', MK.mma, ['', ''], 'Combattant', 'Jones', 'Aspinall', '', '',
      ['UFC', 'PFL', 'ARES', 'Hexagone MMA']],
    'Boxe': ['🥊', 'duel', MK.boxe, ['', ''], 'Boxeur', 'Usyk', 'Joshua', '', '',
      ['Championnat du monde', 'Gala']],
    'Fléchettes': ['🎯', 'sets', MK.longs, ['set', 'sets'], 'Joueur', 'Littler', 'Humphries', '6,5', '-1,5',
      ['PDC World Championship', 'Premier League', 'World Matchplay', 'Grand Slam of Darts', 'European Tour']],
    'Snooker': ['🎱', 'sets', MK.longs, ['frame', 'frames'], 'Joueur', 'O\'Sullivan', 'Trump', '9,5', '-1,5',
      ['Championnat du monde', 'UK Championship', 'Masters', 'Ranking event']],
    'Tennis de table': ['🏓', 'sets', MK.sets, ['set', 'sets'], 'Joueur', 'Lebrun', 'Wang', '3,5', '-1,5',
      ['WTT Champions', 'WTT Star Contender', 'Championnat du monde', 'Pro A']],
    'Badminton': ['🏸', 'sets', MK.sets, ['set', 'sets'], 'Joueur', 'Popov', 'Axelsen', '2,5', '-1,5',
      ['BWF World Tour', 'Championnat du monde']],
    'Padel': ['🎾', 'tennis', MK.tennis, ['jeu', 'jeux'], 'Paire', 'Coello/Tapia', 'Galán/Chingotto', '20,5', '-3,5',
      ['Premier Padel', 'Major', 'P1', 'P2']],
    'eSport': ['🎮', 'sets', MK.sets, ['map', 'maps'], 'Équipe', 'Vitality', 'G2', '2,5', '-1,5',
      ['Counter-Strike 2', 'League of Legends', 'Valorant', 'Dota 2', 'Rocket League', 'LEC', 'Worlds', 'Major CS2']],
    'Golf': ['⛳', 'duel', MK.libre, ['', ''], 'Joueur', 'Scheffler', 'McIlroy', '', '',
      ['Masters', 'PGA Championship', 'US Open', 'The Open', 'Ryder Cup', 'PGA Tour', 'DP World Tour']],
    'F1': ['🏎️', 'duel', MK.libre, ['', ''], 'Pilote', 'Verstappen', 'Norris', '', '',
      ['Grand Prix', 'Sprint', 'Qualifications']],
    'Cyclisme': ['🚴', 'duel', MK.libre, ['', ''], 'Coureur', 'Pogačar', 'Vingegaard', '', '',
      ['Tour de France', 'Giro', 'Vuelta', 'Classiques', 'Championnat du monde']],
    'Autre': ['🎲', 'points', MK.autre, ['point', 'points'], 'Participant', 'Équipe A', 'Équipe B', '', '', []]
  };
  /* Paris sur un joueur, dans les sports d'équipe (js/markets.js, JOUEUR) :
     [marchés dans l'ordre du menu (« ~ » : compris, mais trop rare pour le menu), joueur en exemple, lignes d'exemple propres au sport,
      un second joueur pour les paris à deux]. */
  var JOUEURS = {
    'Football': [['p_goal', 'p_goalsub', 'p_goalduo', '~p_goalany', '~p_goalh1', 'p_first', 'p_goals2', 'p_assist', 'p_goalassist', 'p_sot', 'p_shots', 'p_card', 'p_other'], 'Ousmane Dembélé', { p_other: 'plus de 1,5 faute' }, 'Bradley Barcola'],
    'Basketball': [['p_pts', 'p_reb', 'p_ast', 'p_3pt', 'p_pra', 'p_pr', 'p_pa', 'p_dd', 'p_tdbl', 'p_other'], 'Victor Wembanyama', { p_other: 'plus de 2,5 contres' }],
    'Rugby': [['p_try', 'p_try1', 'p_try2', 'p_pts', 'p_other'], 'Antoine Dupont', { p_pts: '9,5', p_other: 'plus de 9,5 plaquages' }],
    'Hockey': [['p_goal', 'p_first', 'p_goals2', 'p_pts', 'p_ast', 'p_sot', 'p_other'], 'David Pastrnak', { p_pts: '1,5', p_ast: '0,5', p_sot: '3,5', p_other: 'plus de 1,5 tir bloqué' }],
    'Handball': [['p_goals', 'p_other'], 'Elohim Prandi', { p_other: 'plus de 2,5 passes décisives' }],
    'Volleyball': [['p_pts', 'p_other'], 'Earvin Ngapeth', { p_pts: '14,5', p_other: 'plus de 1,5 ace' }],
    'Football US': [['p_td', 'p_td1', 'p_td2', 'p_passyd', 'p_rushyd', 'p_recyd', 'p_rec', 'p_passtd', 'p_other'], 'Patrick Mahomes', { p_other: 'plus de 0,5 interception' }],
    'Baseball': [['p_hr', 'p_hits', 'p_ks', 'p_other'], 'Aaron Judge', { p_other: 'plus de 0,5 base volée' }],
    'eSport': [['p_kills', 'p_other'], 'ZywOo', { p_other: 'plus de 6,5 headshots' }]
  };
  // Le nom de la compétition dans chaque sport (« Tournoi préféré », « Course préférée »…).
  var COMP = {
    'Tennis': 'Tournoi', 'Padel': 'Tournoi', 'Golf': 'Tournoi', 'Fléchettes': 'Tournoi', 'Snooker': 'Tournoi',
    'Tennis de table': 'Tournoi', 'Badminton': 'Tournoi', 'F1': 'Course', 'Cyclisme': 'Course', 'MMA': 'Organisation'
  };
  var LIST = Object.keys(DEF);
  var MULTI = 'Multi-sports';

  /* Anciens noms rencontrés dans des paris importés ou lus sur une capture. */
  var ALIAS = {
    foot: 'Football', soccer: 'Football', basket: 'Basketball', nba: 'Basketball', rugby: 'Rugby',
    'hockey sur glace': 'Hockey', 'ice hockey': 'Hockey', nhl: 'Hockey', volley: 'Volleyball', 'volley-ball': 'Volleyball',
    'football americain': 'Football US', 'american football': 'Football US', 'foot americain': 'Football US', 'foot us': 'Football US', nfl: 'Football US', mlb: 'Baseball', hand: 'Handball',
    ufc: 'MMA', boxing: 'Boxe', darts: 'Fléchettes', flechettes: 'Fléchettes', 'ping-pong': 'Tennis de table', 'ping pong': 'Tennis de table',
    'table tennis': 'Tennis de table', esport: 'eSport', 'e-sport': 'eSport', esports: 'eSport', 'e-sports': 'eSport', 'formule 1': 'F1',
    'formula 1': 'F1', cycling: 'Cyclisme', velo: 'Cyclisme', 'multi sports': MULTI, 'multi-sport': MULTI, multisport: MULTI
  };
  function sans(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }

  /** Nom officiel d'un sport (« foot » → « Football »), ou null si inconnu. */
  function canon(name) {
    var n = String(name || '').trim();
    if (!n) return null;
    if (DEF[n] || n === MULTI) return n;
    var s = sans(n);
    for (var i = 0; i < LIST.length; i++) if (sans(LIST[i]) === s) return LIST[i];
    return ALIAS[s] || null;
  }

  function def(name) { return DEF[canon(name)] || DEF.Autre; }
  function info(name) {
    var c = canon(name) || 'Autre', d = DEF[c] || DEF.Autre, j = JOUEURS[c], m = d[2];
    // Le match, puis un joueur ; « Autre marché » (texte libre) reste le dernier.
    var jt = j ? j[0].map(function (t) { return t.replace('~', ''); }) : [], jm = j ? j[0].filter(function (t) { return t.charAt(0) !== '~'; }) : [];
    function range(l, lj) { return m.libre ? ['other'].concat(l) : l.concat(lj, 'other'); }
    return {
      name: c, icon: c === MULTI ? '🧩' : d[0], kind: d[1], unit: d[3], side: d[4],
      // markets : tout ce qui se comprend et se règle ; menu : ce que la saisie propose ; groupes : { type: son groupe }.
      markets: range(m.tous, jt), menu: range(m.menu, jm), groupes: m.dans,
      // Paris sur un joueur : null dans un sport qui n'en a pas (le joueur y est le camp).
      joueurs: j ? { markets: jt, ex: j[1], lignes: j[2] || {}, ex2: j[3] || '' } : null,
      exA: d[5], exB: d[6], exTotal: d[7], exHcp: d[8], comps: d[9].slice(), compName: COMP[c] || 'Compétition',
      // Nul possible au temps réglementaire (résultat 1N2 proposé).
      draw: d[1] === 'buts' || c === 'Boxe' || c === 'Autre',
      // Hockey : prolongation puis tirs au but si égalité, le marché
      // « Vainqueur » les compte, le 1N2 et les totaux non.
      ot: c === 'Hockey'
    };
  }
  function icon(name) { return name === MULTI ? '🧩' : def(name)[0]; }
  function kind(name) { return def(name)[1]; }
  /** Un sport où l'on s'affronte seul : le nom de famille suffit à dire qui joue. */
  function individuel(name) { var k = kind(name); return k === 'tennis' || k === 'duel' || ['Fléchettes', 'Snooker', 'Tennis de table', 'Badminton', 'Golf', 'F1', 'Cyclisme'].indexOf(name) !== -1; }
  function unit(name, n) { var u = def(name)[3]; return Math.abs(n) >= 2 ? u[1] : u[0]; }

  /** « PSG-OM », « Saint-Étienne-Lyon » : coupé au seul trait d'union qui n'est pas dans un nom. */
  function serre(s) {
    function entier(t) { return t.indexOf('-') === -1 || !!(BK.Noms && BK.Noms.compose(t)); }
    var l = [];
    if (entier(s)) return null;
    for (var i = s.indexOf('-'); i !== -1; i = s.indexOf('-', i + 1)) {
      if (s.slice(0, i).trim() && s.slice(i + 1).trim() && entier(s.slice(0, i)) && entier(s.slice(i + 1))) l.push([s, s.slice(0, i), s.slice(i + 1)]);
    }
    return l.length === 1 ? l[0] : null;
  }
  /** « 6 matchs de Ligue 2 » : un pari sur plusieurs matchs à la fois (js/multi.js), pas une affiche. Leur nombre, ou 0. */
  function matchs(event) { var m = /^\W*(\d{1,2})\s+(?:matchs|matches|rencontres)(?![a-zà-ÿ])/i.exec(event || ''); return m && +m[1] > 1 ? +m[1] : 0; }
  /**
   * Les deux camps d'un événement saisi (« PSG - OM », « Lakers vs Celtics »,
   * « Jones contre Aspinall »). Trait d'union seul (« PSG-OM ») accepté, sauf
   * dans un nom (« Paris Saint-Germain »). null si on ne sait pas couper.
   */
  function sides(event) {
    var s = String(event || '').replace(/\s+/g, ' ').trim();
    if (!s || matchs(s)) return null;
    // « Kopriva V. - Ruud C. » : le « V. » d'une initiale n'est pas « versus ».
    var m = s.match(/^(.+?)\s+(?:-|–|—|[vV][sS]\.?|v\.?(?!\s+[-–—@]\s)|[cC][oO][nN][tT][rR][eE]|@)\s+(.+)$/) || s.match(/^(.+?)\s+V\.?\s+(.+)$/) || serre(s);
    if (!m) return null;
    var a = m[1].trim(), b = m[2].trim();
    return a && b && a.toLowerCase() !== b.toLowerCase() ? [a, b] : null;
  }

  /** Sport d'une ligne de pari : le sien, sinon celui du match MatchUp, sinon celui du pari. */
  function ofSel(sel, bet) {
    if (sel && sel.sport) return canon(sel.sport) || 'Autre';
    if (sel && sel.mu) return 'Tennis';
    if (sel && sel.ev && sel.ev.sport) return canon(sel.ev.sport) || 'Autre';
    var b = bet && canon(bet.sport);
    return b && b !== MULTI ? b : 'Autre';
  }

  /** Sport d'un pari d'après ses lignes : commun à toutes, sinon « Multi-sports ». */
  function ofBet(sels, fallback) {
    var seen = [];
    (sels || []).forEach(function (s) {
      var sp = s && (s.sport ? canon(s.sport) : s.mu ? 'Tennis' : s.ev && s.ev.sport ? canon(s.ev.sport) : null);
      if (sp && seen.indexOf(sp) === -1) seen.push(sp);
    });
    if (seen.length === 1) return seen[0];
    if (seen.length > 1) return MULTI;
    return canon(fallback) || null;
  }

  BK.Sports = {
    LIST: LIST, MULTI: MULTI, canon: canon, info: info, icon: icon, kind: kind, individuel: individuel, unit: unit,
    sides: sides, matchs: matchs, ofSel: ofSel, ofBet: ofBet
  };
})(window.BK = window.BK || {});
