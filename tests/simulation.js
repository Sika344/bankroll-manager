/* ══════════════════════════════════════════════════════════════════════════
   Faux serveurs pour les essais du site dans le navigateur (Playwright).

   Tout passe par context.route : rien ne sort sur le réseau. Le site est
   servi depuis ce dépôt sous son adresse réelle (celle de js/adresse.js),
   ou sous une autre :
     ADRESSE=https://exemple.fr/ node tests/navigateur.js
   et toujours aussi à son ancienne adresse, sur GitHub Pages ;
   monde.nouvelle : l'adresse où elle envoie, le temps d'un essai,
   avec les en-têtes de l'hébergeur (vercel.json) et sans les fichiers qu'il
   ne sert pas (.vercelignore). Chaque service extérieur est simulé ici :
     - matchup-tennis.fr/horaire.js et drapeaux.js : versions minimales
       écrites ici (ce dépôt public ne lit rien des fichiers de MatchUp) ;
     - matchup-tennis.fr/api/bankroll : accès, abonnement, paris, avec la
       même forme de réponse que le vrai serveur (api/bankroll.js) ; et
       ?programme=1, le programme tous sports (cotes et scores) ;
       ?tennis=, les résultats du tennis ; ?scores= et ?details=, tous les
       matchs de neuf sports, leur score et leur fiche (buteurs, corners…) ;
     - matchup-tennis.fr/api/data/* : programme fictif. Chaque lecture est
       notée : sans Premium, il ne doit y en avoir AUCUNE ;
     - Supabase (connexion, inscription, table profiles) ; le mode potes, lui,
       répond avec le vrai sql/potes.sql, sur une vraie base (tests/base.js) ;
     - pages Stripe (paiement, portail) : une page avec les liens de retour.
   Toute autre adresse est bloquée et notée (monde.bloquees).
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RACINE = path.resolve(__dirname, '..');
const ANCIENNE = 'https://sika344.github.io/bankroll-manager/', NOUVELLE = /NOUVELLE = '([^']*)'/, MODE_POTES = /MODE_POTES: (?:true|false)/;
const SITE = process.env.ADRESSE || NOUVELLE.exec(fs.readFileSync(path.join(RACINE, 'js', 'adresse.js'), 'utf8'))[1] || ANCIENNE;
const APP = SITE + 'app.html', ORIGINE = new URL(SITE).origin;      // la page de vente est à SITE, l'outil à APP
const HEBERGEUR = JSON.parse(fs.readFileSync(path.join(RACINE, 'vercel.json'), 'utf8')).headers.map(x => [new RegExp('^' + x.source + '$'), x.headers]);
const NON_SERVIS = fs.readFileSync(path.join(RACINE, '.vercelignore'), 'utf8').split('\n').filter(l => l[0] === '/');
const SB_HOTE = 'jnthxdjcykkmgjjjivad.supabase.co';
const STATUTS_ACTIFS = ['active', 'trialing', 'past_due'];
const MARGE_MS = 3 * 24 * 3600e3;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json'
};

/* ── Jetons : format JWT lisible (signature factice) ─────────────────────── */
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function jeton(c, duree) {
  const exp = Math.floor(Date.now() / 1000) + duree;
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' +
    b64({ sub: c.id, email: c.email, role: 'authenticated', aud: 'authenticated', exp, iat: exp - duree }) + '.c2lnbmF0dXJl';
}
function lireJeton(entete) {
  const t = String(entete || '').replace(/^Bearer\s+/i, '');
  try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString('utf8')); } catch (_) { return null; }
}

/* ── Abonnement (mêmes règles que api/_bankroll-abonnement.js) ───────────── */
function actif(ab) {
  if (!ab || STATUTS_ACTIFS.indexOf(ab.statut) === -1) return false;
  const fin = Date.parse(ab.fin || '');
  return isFinite(fin) && fin > Date.now() - MARGE_MS;
}
function resume(ab) {
  return { actif: actif(ab), statut: (ab && ab.statut) || null, fin: (ab && ab.fin) || null,
    resilie: !!(ab && ab.resilie), client: !!(ab && ab.client), formule: (ab && ab.formule) || null };
}
/** Date ISO dans n jours (négatif = passé). */
function dans(jours) { return new Date(Date.now() + jours * 24 * 3600e3).toISOString(); }

/* ── Le « monde » : comptes et journal des requêtes ──────────────────────── */
function creerMonde() {
  const m = {
    comptes: [],
    requetes: [],          // api/bankroll et Supabase : {svc, methode, chemin, corps, uid}
    data: [],              // lectures api/data : {fichier, jeton}
    refusData: {},         // {fichier: n} : ses n prochaines lectures arrêtées avant d'arriver (réseau, pare-feu)
    cartes: null,          // (fichier, contenu) → contenu : le programme MatchUp tel qu'il est maintenant
    paires: [],            // lectures api/h2h-paire : {a, b, femmes, jeton}
    refusPaire: 0,         // ses n prochaines lectures arrêtées avant d'arriver
    checkouts: [],         // corps des demandes de paiement
    portails: [],          // corps des demandes de portail
    profilsEcrits: [],     // lignes profiles écrites par le navigateur
    bloquees: [],          // adresses non simulées
    paiementOuvert: true,  // false : Stripe pas encore configuré (503)
    aces: true,            // false : le serveur ne donne pas les aces, les doubles fautes et les breaks avec les scores du tennis
    horsLigne: false,      // true : plus aucune réponse (le réseau est coupé)
    nouvelle: null,        // l'adresse où js/adresse.js envoie depuis l'ancienne ; null : celle du fichier
    pannes: 0,             // prochaines lectures du compte arrêtées par le pare-feu de l'hébergeur : sans
                           // en-têtes CORS, une panne de réseau pour le navigateur (nombre impair) ; ou
                           // une page 403 lisible (nombre pair), qui n'est pas un refus d'accès
    annuel: true,          // false : serveur d'avant la formule annuelle (ni « formules » ni écho)
    mouvements: true,      // false : serveur d'avant le 21/12, qui rend les mouvements des bookmakers
                           // (data.kind 'mvt') mêlés aux paris, dans « bets »
    programme: undefined,  // matchs de ?programme=1 : tableau, fonction (relue à chaque lecture),
                           // undefined = matchsTousSports(), null = serveur d'avant le programme, 'jamais' = rien encore relevé
    lecturesProgramme: 0,
    tennis: [],            // lectures de ?tennis=… : {uid, jours} ; les résultats sont ceux que m.cartes pose (resultats())
    refusTennis: 0,        // ses n prochaines lectures arrêtées avant d'arriver
    monde: null,           // matchs de ?scores=… : tableau de rencontre(), ou fonction (relue à chaque lecture) ;
                           // null = le serveur n'en relève pas (sa clé n'est pas posée)
    lecturesScores: [],    // lectures de ?scores=…&details=… : {uid, scores: […], details: […]}
    refusScores: 0,        // ses n prochaines lectures arrêtées avant d'arriver
    plus: null,            // ce qu'un serveur récent ajoute aux scores : { detail, joueurs, sans }, et heure (ms) quand l'essai règle l'horloge ; ou une
                           // fonction (vueScores)
    potes: true,           // false : sql/potes.sql pas encore lancé (la porte n'existe pas)
    modePotes: null,       // true, false : le mode potes ouvert, ou mis de côté ; null : comme dans js/config.js
    avantGeste: null,      // (geste, p, compte) : appelé avant chaque geste du mode potes (attendre, couper)
    apresGeste: null,      // pareil, la réponse prête mais pas encore partie (réponse en retard)
    surVerifier: null,     // (compte, n) : appelé à chaque op « verifier »
    nVerifier: 0,
    retour: null,          // dernière adresse de retour reçue
    dureeJeton: 3600,
    /** Crée un compte. o : {email, password, premium, beta_until, abonnement, paris:[…], reglages, profil} */
    compte(o) {
      const c = Object.assign({ id: crypto.randomUUID(), password: 'secret12', premium: false, beta_until: null,
        abonnement: null, reglages: null, meta: {}, profil: true }, o);
      c.email = String(c.email).toLowerCase();
      c.paris = new Map((o.paris || []).map(p => [p.id, p]));
      m.comptes.push(c);
      return c;
    },
    trouver(email) { return m.comptes.find(c => c.email === String(email || '').toLowerCase().trim()) || null; },
    parId(id) { return m.comptes.find(c => c.id === id) || null; },
    /** Requêtes api/bankroll POST d'une op donnée. */
    ops(op) { return m.requetes.filter(r => r.svc === 'bankroll' && r.corps && r.corps.op === op); }
  };
  return m;
}

/* ── Utilisateur et session Supabase ─────────────────────────────────────── */
function utilisateur(c) {
  const t = new Date().toISOString();
  return { id: c.id, aud: 'authenticated', role: 'authenticated', email: c.email, email_confirmed_at: t,
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: c.meta || {},
    identities: [{ id: c.id, user_id: c.id, identity_id: c.id, provider: 'email', identity_data: { email: c.email, sub: c.id } }],
    created_at: t, updated_at: t };
}
let nRafraichi = 0;
function session(c, duree) {
  return { access_token: jeton(c, duree), token_type: 'bearer', expires_in: duree,
    expires_at: Math.floor(Date.now() / 1000) + duree, refresh_token: 'rt-' + c.id + '-' + (++nRafraichi), user: utilisateur(c) };
}

/* ── Programme fictif (forme des fichiers matches / matches_wta) ─────────── */
function programme(fichier) {
  const h = n => new Date(Date.now() + n * 3600e3).toISOString();
  if (fichier === 'matches') {
    return [
      { id: 'A1', pa: 'Lucas Martin', pb: 'Paolo Rossi', tournament: 'Paris Indoor', country: 'France', surface: 'Hard', indoor: true,
        level: 'ATP', tierCode: '250', round: 'Quarterfinals', commence: h(2), oa: 1.85, ob: 1.95, marketOa: 1.9, marketOb: 1.92,
        rankA: 31, rankB: 44, prediction: { probA: 0.56, probB: 0.44, marketProbA: 0.51, marketProbB: 0.49, signal: 'MODERATE_VALUE', valueSide: 'A', valueEdge: 0.05, eloProbA: 0.55 },
        altitude: 35, detailA: { elo: 1840, eloSurf: 1902.4, form: 0.74, arch: 'Big Server' }, detailB: { elo: 1835, eloSurf: 1815.6, form: 0.61, arch: 'Counter Puncher Offensif' },
        idxA: { srv: 82, ret: 40 }, idxB: { srv: 47, ret: 66 }, h2hDetail: { matches: 3, winsA: 2, winsB: 1 } },
      { id: 'A2', pa: 'Jonas Berg', pb: 'Tomas Novak', tournament: 'Challenger Lyon', country: 'France', surface: 'Clay', indoor: false,
        level: 'CH', tierCode: 'C', round: 'Semi-finals', commence: h(5), oa: 1.6, ob: 2.3, rankA: 120, rankB: 151,
        prediction: { probA: 0.6, probB: 0.4, marketProbA: 0.6, marketProbB: 0.4 },
        altitude: 1230, detailA: { elo: 1610, eloSurf: 1655, form: 0.66, arch: 'Pur Terrien' }, detailB: { elo: 1580, eloSurf: 1490, form: 0.63, arch: 'Big Server' },
        idxA: { srv: 31 }, idxB: { srv: 77 }, h2hDetail: null },
      // Commencé il y a 3 h ; et une finale d'il y a deux jours, restée au programme sans résultat.
      { id: 'A3', pa: 'Hugo Blanc', pb: 'Ivan Petrov', tournament: 'Challenger Lyon', country: 'France', surface: 'Clay', indoor: false,
        level: 'CH', tierCode: 'C', round: 'Semi-finals', commence: h(-3), oa: 1.5, ob: 2.5 },
      { id: 'A4', pa: 'Pablo Ruiz', pb: 'Marco Bianchi', tournament: 'La Paz 2 (Bolivia)', country: 'Bolivia', surface: 'Clay', indoor: false,
        level: 'CH', tierCode: 'C', round: 'Finale', commence: h(depuis(2, 14)), oa: 2.06, ob: 1.82 }
    ];
  }
  if (fichier === 'matches_wta') {
    return [
      { id: 'W1', pa: 'Anna Keller', pb: 'Mia Dubois', tournament: 'WTA Linz', country: 'Austria', surface: 'Hard', indoor: true,
        catTier: 'WTA', round: 'R16', commence: h(3), oa: 1.7, ob: 2.1, prediction: { probA: 0.58, probB: 0.42 } }
    ];
  }
  // Vitesse des courts (fichier public) : un tournoi n'y entre qu'une fois mesuré ; « Challenger Lyon » ne l'est pas encore.
  if (fichier === 'currentEditionSpeed') {
    return { 'Paris Indoor': { speedIndex: 70, speedIndexUnified: 72, matches: 41, circuit: 'ATP' }, 'La Paz': { speedIndex: 59, speedIndexUnified: 59, matches: 79, circuit: 'CH' },
      'La Paz 2': { speedIndex: 45, speedIndexUnified: 45, matches: 54, circuit: 'CH' } };
  }
  if (fichier === 'currentEditionSpeed_wta') return {};
  return [];
}

/* ── Matchs déjà joués ───────────────────────────────────────────────────── */
/** Jour de Paris, il y a n jours. */
function jourParis(n) { return new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - (n || 0) * 864e5)); }
/** « Il y a deux jours à 14 h » (UTC), en heures à partir de maintenant : le bon jour, même si les essais tournent la nuit. */
function depuis(jours, heure) { return (Date.parse(jourParis(jours) + 'T' + String(heure).padStart(2, '0') + ':00:00Z') - Date.now()) / 3600e3; }
/**
 * Les résultats des derniers jours : {fichier: contenu}, à poser sur m.cartes. Mêmes formes que MatchUp : un match est
 * sur la ligne de ses deux joueurs, le score vu de chacun ; d'un abandon, le même texte des deux côtés. serv : ce que ?tennis= ajoute quand
 * c'est relevé, [aces du vainqueur, de l'autre, doubles fautes, breaks], vus eux aussi de chacun.
 */
function resultats() {
  const H = {}, F = {}, vu = s => s.split(' ').map(x => { const y = /^(\d+)-(\d+)(.*)$/.exec(x); return y[2] + '-' + y[1] + y[3]; }).join(' ');
  function note(T, n, g, p, tournoi, surface, score, tour, serv) {
    const j = +jourParis(n).replace(/-/g, ''), fini = !/[a-z]/i.test(score);
    (T[g] = T[g] || []).push([String(j), p, tournoi, surface, score, tour, 1].concat(serv ? [serv] : []));
    (T[p] = T[p] || []).push([String(j), g, tournoi, surface, fini ? vu(score) : score, tour, 0].concat(serv ? [[serv[1], serv[0], serv[3], serv[2], serv[5], serv[4]]] : []));
  }
  note(H, 1, 'Lucas Martin', 'Victor Durand', 'Paris Indoor', 'H', '6-4 7-6(5)', 'R16', [9, 4, 2, 3, 1, 0]);
  note(H, 1, 'Paolo Rossi', 'Emil Larsson', 'Paris Indoor', 'H', '3-6 6-3 6-4', 'R16');
  note(H, 1, 'Jonas Berg', 'Nicolas Faure', 'Challenger Lyon', 'C', '6-3 4-1 ret.', 'QF', [5, 1, 0, 2, 3, 0]);
  note(H, 1, 'Tomas Novak', 'Bartholomew Featherstonehaugh', 'Challenger Lyon', 'C', '7-5 6-7(3) 7-6(8)', 'QF');
  note(H, 2, 'Pablo Ruiz', 'Marco Bianchi', 'La Paz 2 (Bolivia)', 'C', '6-4 6-3', 'F');
  note(H, 3, 'Lucas Martin', 'Emil Larsson', 'Challenger Bogota (Colombia) - Qualification', 'C', '6-1 6-2', 'QF');
  note(H, 5, 'Hugo Blanc', 'Ivan Petrov', 'Challenger Bogota (Colombia)', 'C', '0-0 W/O', 'R32');
  // Les deux lignes se contredisent : résultat pas sûr.
  note(H, 5, 'Paolo Rossi', 'Dmitri Volkov', 'Challenger Bogota (Colombia)', 'C', '6-4 6-4', 'R16');
  H['Dmitri Volkov'][0][4] = '6-3 6-3'; H['Dmitri Volkov'][0][6] = 1;
  note(H, 20, 'Lucas Martin', 'Paolo Rossi', 'Challenger Bogota (Colombia)', 'C', '6-4 6-4', 'F');
  note(F, 1, 'Anna Keller', 'Sofia Bruno', 'WTA Linz', 'H', '6-2 6-3', 'R128');
  note(F, 4, 'Riya Shah', 'Lena Vogt', 'W35 Pune', 'H', '6-7(3) 6-4 6-1', 'SF');
  const trie = T => { Object.values(T).forEach(l => l.sort((a, b) => b[0].localeCompare(a[0]))); return T; };
  return {
    recentHistory_v2: trie(H), recentHistory_wta: trie(F),
    tournaments_categories_atp: { libelles: { 'ATP 250': ['ATP 250', 'A'], 'CH 75': ['Challenger 75', 'C'] }, t: { 'Paris Indoor': 'ATP 250', 'Challenger Lyon': 'CH 75', 'Challenger Bogota (Colombia)': 'CH 75', 'La Paz 2 (Bolivia)': 'CH 75' } },
    tournaments_categories_wta: { libelles: { 'WTA 250': ['WTA 250', 'A'], W35: ['ITF W35', 'I'] }, t: { 'WTA Linz': 'WTA 250', 'W35 Pune': 'W35' } }
  };
}
/** Réponse de /api/bankroll?tennis=jour,jour d'après ces résultats (forme de resultats()). Comme le vrai serveur : 31 jours par lecture
 *  au plus, rien au-delà de 180 jours, le niveau des seuls tournois rendus. null : demande refusée (400). */
function vueTennis(R, demande) {
  const l = [...new Set(String(demande || '').split(',').filter(Boolean))].sort();
  if (!l.length || l.length > 31 || l.some(j => !/^\d{4}-\d{2}-\d{2}$/.test(j))) return null;
  const jours = l.filter(j => j >= jourParis(180) && j <= jourParis(-1)), o = { v: 1, jours, maj: { atp: null, wta: null }, cat: { atp: {}, wta: {} }, atp: {}, wta: {} };
  [['atp', 'recentHistory_v2'], ['wta', 'recentHistory_wta']].forEach(([q, f]) => {
    const H = R[f] || {}, N = R['tournaments_categories_' + q] || { t: {}, libelles: {} };
    Object.keys(H).forEach(p => H[p].forEach(r => {
      const j = String(r[0]).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'), v = N.t[r[2]];
      if (!jours.includes(j)) return;
      (o[q][p] = o[q][p] || []).push(r);
      const code = typeof v === 'string' || !v ? v : v[j.slice(0, 4)] || v[Object.keys(v).sort().pop()];
      if (code) o.cat[q][r[2]] = [code, (N.libelles[code] || [code])[0]];
    }));
  });
  return o;
}

/* ── Les matchs du monde (forme de api/bankroll?scores=…&details=…) ──────── */
const SPORTS = { football: 'Football', basketball: 'Basketball', rugby: 'Rugby', hockey: 'Hockey', handball: 'Handball', volleyball: 'Volleyball', 'football-us': 'Football US', baseball: 'Baseball', mma: 'MMA' };
/** Un match, tel que le vrai serveur l'écrit. sport : « football »… ; debut : heures à partir de maintenant ; x : { st: 'v' à venir (par défaut),
 *  'j' en jeu, 'f' fini, 'r' reporté, 'n' annulé, 'x' arrêté ; score, d: {m, p, t, g} ; fiche ; jour : sa journée, si elle n'est plus la bonne }. */
function rencontre(sport, id, comp, a, b, debut, x) {
  const t = Math.round((Date.now() + debut * 3600e3) / 60e3) * 60;          // en secondes, à la minute
  return Object.assign({ sport, id, comp, key: sport + '-' + comp, a, b, t, st: 'v', score: null, d: null, fiche: null, jour: new Date(t * 1000).toISOString().slice(0, 10) }, x);
}
/** Réponse à ?scores=football:jour,…&details=football:jour:1234,… d'après ces matchs. Comme le vrai serveur : 12 journées et 40 fiches par
 *  lecture au plus, journées UTC, rien au-delà de 60 jours ni d'après-demain. null : demande refusée (400). */
/** plus : ce qu'un serveur récent ajoute ({ detail, joueurs, sans }), les journées qu'il n'a lues qu'en partie ({ trous: ['basketball:2026-12-28'] }), et
 *  l'heure qu'il est pour lui (heure, en ms ; sinon la vraie). */
function vueScores(l, scores, details, plus) {
  const suite = v => [...new Set(String(v || '').split(',').filter(Boolean))], J = suite(scores), D = suite(details), jourUTC = n => new Date((plus && plus.heure || Date.now()) + n * 86400e3).toISOString().slice(0, 10);
  if ((!J.length && !D.length) || J.length > 12 || D.length > 40) return null;
  const mj = J.map(x => /^([a-z-]+):(\d{4}-\d{2}-\d{2})$/.exec(x)), md = D.map(x => /^([a-z-]+):(\d{4}-\d{2}-\d{2}):(\d{1,12})$/.exec(x));
  if (mj.concat(md).some(m => !m || !SPORTS[m[1]])) return null;
  const { trous, heure, ...dit } = plus || {}, o = Object.assign({ v: 1, sports: l ? Object.values(SPORTS) : [], jours: {}, details: {} }, dit);
  mj.forEach(m => {
    if (m[2] < jourUTC(-60) || m[2] > jourUTC(1)) return;
    if (!l) { o.jours[m[0]] = null; return; }
    const c = [], du = l.filter(e => e.sport === m[1] && e.jour === m[2]).sort((x, y) => x.t - y.t);
    o.jours[m[0]] = { at: new Date().toISOString(), c, m: du.map(e => {
      let k = c.findIndex(x => x[0] === e.comp && x[1] === e.key);
      if (k < 0) k = c.push([e.comp, e.key]) - 1;
      return [e.id, e.t, e.st, k, e.a, e.b, e.score, e.d];
    }), ...((trous || []).includes(m[0]) ? { trous: true } : {}) };
  });
  md.forEach(m => { const e = l && l.find(x => x.sport === m[1] && x.id === +m[3]); o.details[m[1] + ':' + +m[3]] = (e && e.st === 'f' && e.fiche) || null; });
  return o;
}
/* ── Une petite saison inventée, vue à une heure donnée ──────────────────── */
/* Des clubs et des joueurs connus ; les dates, les scores et les points sont imaginés. */
const DUREE = { basketball: 2.5, football: 2, rugby: 2, hockey: 2.7, 'football-us': 3.2, baseball: 3 };
/** « 29/12 23:10 » : cette heure-là, à Paris, l'hiver de la saison. */
const le = t => { const m = /^(\d\d)\/(\d\d) (\d\d:\d\d)$/.exec(t); return Date.parse((+m[2] > 6 ? 2026 : 2027) + '-' + m[2] + '-' + m[1] + 'T' + m[3] + ':00+01:00'); };
/** Un match : son heure, son sport, sa compétition, ses camps, et sa feuille une fois fini. x : { fin: score, st: reporté…, paru: heures avant que la feuille sorte }. */
function match(id, quand, slug, comp, a, b, feuille, x) {
  const t = le(quand);
  return Object.assign(rencontre(slug, id, comp, a, b, 0, { t: t / 1000, jour: new Date(t).toISOString().slice(0, 10) }), { fin: [100, 90], feuille }, x);
}
/** Les matchs tels que le serveur les voit à cette heure-là : à venir, en jeu, finis ; la feuille quand elle est parue. */
const aLHeure = (l, T) => l.map(e => {
  const fin = e.t * 1000 + DUREE[e.sport] * 36e5, st = 'vf'.includes(e.st) ? (T < e.t * 1000 ? 'v' : T < fin ? 'j' : 'f') : e.st;
  return Object.assign({}, e, { st, score: st === 'f' ? e.fin : null, fiche: st === 'f' && T >= fin + (e.paru || 0) * 36e5 ? e.feuille : null });
});
/** Une feuille de basket : { nom: points } de chaque camp ; null : sur la feuille, mais resté sur le banc. */
const basket = (a, b) => ({ joueurs: [a, b].flatMap((l, e) => Object.keys(l).map(n => ({ n, e, min: l[n] == null ? 0 : 30, pts: l[n] || 0, reb: 5, pd: 4, p3: 1, int: 0, ctr: 0 }))) });
const nba = (id, quand, a, b, ja, jb, x) => match(id, quand, 'basketball', 'NBA', a, b, basket(ja, jb), x);
const CLUBS = { PHI: 'Philadelphia 76ers', SAC: 'Sacramento Kings', PHX: 'Phoenix Suns', LAC: 'LA Clippers', CHI: 'Chicago Bulls', OKC: 'Oklahoma City Thunder' }, { PHI, SAC, PHX, LAC, CHI, OKC } = CLUBS;
/** Quatre nuits de NBA. Philadelphie joue les 28, 30 et 31 : 31, 18 puis 40 points pour Embiid. x : { id: ce qui change }. */
const nuitsNBA = x => [
  nba(1, '27/12 01:00', SAC, PHX, { 'Domantas Sabonis': 20, 'Zach LaVine': 22 }, { 'Devin Booker': 30, 'Dillon Brooks': 11 }),
  nba(2, '28/12 02:00', OKC, CHI, { 'Shai Gilgeous-Alexander': 33, 'Jalen Williams': 21, 'Jaylin Williams': 6 }, { 'Coby White': 19, 'Patrick Williams': 9 }),
  nba(3, '28/12 03:00', LAC, PHI, { 'Kawhi Leonard': 25, 'James Harden': 17 }, { 'Joel Embiid': 31, 'Tyrese Maxey': 24, 'Paul George': 15, 'Andre Drummond': 4 }),
  nba(4, '30/12 02:00', CHI, OKC, { 'Coby White': 14, 'Patrick Williams': 12 }, { 'Shai Gilgeous-Alexander': 28, 'Jalen Williams': 25, 'Jaylin Williams': 3 }),
  nba(5, '30/12 04:00', SAC, PHI, { 'Domantas Sabonis': 24, 'Zach LaVine': 16 }, { 'Joel Embiid': 18, 'Tyrese Maxey': 27, 'Andre Drummond': null }, { fin: [85, 128] }),
  nba(6, '31/12 03:00', PHX, PHI, { 'Devin Booker': 26, 'Dillon Brooks': 9 }, { 'Joel Embiid': 40, 'Tyrese Maxey': 20, 'Paul George': 22, 'Andre Drummond': 8 })
].map(e => (x && x[e.id] ? Object.assign(e, x[e.id]) : e));

/** Fiches des joueurs (forme de /api/h2h-paire), avec leurs derniers résultats. */
const FICHES = { 'Lucas Martin': ['Big Server', 1902, 82], 'Victor Durand': ['Pur Terrien', 1768, 44], 'Paolo Rossi': ['Counter Puncher Offensif', 1816, 47], 'Jonas Berg': ['Pur Terrien', 1655, 31], 'Pablo Ruiz': ['Pur Terrien', 1702, 38], 'Marco Bianchi': ['Big Server', 1688, 71],
  'Anna Keller': ['Serveuse-Puncheuse', 1955], 'Sofia Bruno': ['Contre-Attaquante', 1890] };
function paire(a, b, femmes) {
  const R = resultats()[femmes ? 'recentHistory_wta' : 'recentHistory_v2'], P = {}, RH = {}, ELO = {};
  [a, b].forEach(n => {
    const f = FICHES[n] || [null, 1700, 50];
    P[n] = { arch: f[0], elo: f[1], eloH: f[1], eloC: f[1], eloG: f[1], form: 0.5, idx: { srv: f[2] } };
    RH[n] = (R[n] || []).slice(0, 10);
    RH[n].forEach(r => { ELO[r[1]] = (FICHES[r[1]] || [null, 1700])[1]; });
  });
  if (femmes) return { circuit: 'wta', maj: jourParis(), P, RH, ELO, H2H: {}, HSF: {}, L: RH[a].filter(r => r[1] === b).map(r => [r[0], r[2], r[5], r[4], r[6], r[3], 1, 'WTA 250', '']) };
  const n = RH[a].filter(r => r[1] === b), g = n.filter(r => r[6]).length;
  return { P, RH, ELO, TH: {}, TN: { 'Paris Indoor': { level: '250', surface: 'Hard', indoor: 'I' } }, HSF: {}, H2H: n.length ? { [a + '|' + b]: [g + 1, n.length - g] } : {} };
}

/* ── Programme tous sports (forme de api/bankroll?programme=1) ───────────── */
/** Matchs autour de maintenant : à venir (foot, basket, hockey, rugby,
 *  tennis, MMA), un commencé, un fini avec son score. o.decalage : heures
 *  ajoutées à chaque coup d'envoi. */
function matchsTousSports(o) {
  const d = (o && o.decalage) || 0;
  const h = n => new Date(Date.now() + (n + d) * 3600e3).toISOString();
  const m = (id, sport, comp, key, a, b, debut, odds, x) => Object.assign({ id: 'oa:' + id, sport, comp, key, start: h(debut), a, b,
    odds: Object.assign({ n: 6, src: 'fr', at: h(-1) }, odds), close: null, done: false, score: null }, x);
  return [
    m('l1-psg-om', 'Football', 'Ligue 1', 'soccer_france_ligue_one', 'Paris SG', 'Marseille', 3,
      { h2h: [1.5, 4.4, 6.2], tot: { line: 2.5, over: 1.8, under: 2 }, hcp: { line: -1.5, a: 2.3, b: 1.62 }, pin: [1.53, 4.6, 6.9] }),
    m('l1-ol-losc', 'Football', 'Ligue 1', 'soccer_france_ligue_one', 'Lyon', 'Lille', 1.5,
      { h2h: [2.25, 3.4, 3.1], tot: { line: 2.5, over: 1.9, under: 1.9 }, pin: [2.32, 3.55, 3.25] }),
    m('pl-ars-che', 'Football', 'Premier League', 'soccer_epl', 'Arsenal', 'Chelsea', 26,
      { h2h: [1.95, 3.6, 3.9], tot: { line: 2.5, over: 1.75, under: 2.05 }, hcp: { line: -0.5, a: 1.95, b: 1.9 }, pin: [2, 3.75, 4.1], n: 7 }),
    m('cl-rma-bay', 'Football', 'Ligue des champions', 'soccer_uefa_champs_league', 'Real Madrid', 'Bayern Munich', 27,
      { h2h: [2.3, 3.6, 2.9], tot: { line: 3.5, over: 2.1, under: 1.7 }, n: 5 }),
    m('uel-bmg-wol', 'Football', 'Ligue Europa', 'soccer_uefa_europa_league', 'Borussia Mönchengladbach', 'Wolverhampton Wanderers', 50,
      { h2h: [2.45, 3.5, 2.75], tot: { line: 2.75, over: 1.95, under: 1.85 }, hcp: { line: 0.25, a: 1.85, b: 2 }, n: 6 }),
    m('nba-lal-bos', 'Basketball', 'NBA', 'basketball_nba', 'Los Angeles Lakers', 'Boston Celtics', 4,
      { h2h: [2.4, null, 1.6], tot: { line: 228.5, over: 1.9, under: 1.9 }, hcp: { line: 4.5, a: 1.9, b: 1.9 }, n: 5 }),
    m('nhl-nyr-bos', 'Hockey', 'NHL', 'icehockey_nhl', 'New York Rangers', 'Boston Bruins', 5,
      { h2h: [2.05, null, 1.8], tot: { line: 5.5, over: 1.95, under: 1.85 }, n: 4, src: 'eu' }),
    m('t14-st-lr', 'Rugby', 'Top 14', 'rugbyunion_top_14', 'Toulouse', 'La Rochelle', 2,
      { h2h: [1.4, 21, 3.1], tot: { line: 45.5, over: 1.9, under: 1.9 }, hcp: { line: -8.5, a: 1.9, b: 1.9 }, n: 4 }),
    m('atp-sin-alc', 'Tennis', 'ATP Brisbane', 'tennis_atp_brisbane', 'Jannik Sinner', 'Carlos Alcaraz', 6, { h2h: [1.85, null, 1.95], n: 5 }),
    m('ufc-gane-asp', 'MMA', 'MMA', 'mma_mixed_martial_arts', 'Ciryl Gane', 'Tom Aspinall', 28, { h2h: [3.4, null, 1.33], n: 3 }),
    m('l1-om-ol', 'Football', 'Ligue 1', 'soccer_france_ligue_one', 'Monaco', 'Nice', -0.5,
      { h2h: [1.9, 3.5, 4], tot: { line: 2.5, over: 1.85, under: 1.95 } },
      { close: { h2h: [1.85, 3.6, 4.2], tot: { line: 2.5, over: 1.8, under: 2 }, pin: [1.9, 3.75, 4.4], n: 6, src: 'fr', at: h(-0.6) } }),
    m('l1-rcl-fcn', 'Football', 'Ligue 1', 'soccer_france_ligue_one', 'Lens', 'Nantes', -20,
      { h2h: [1.7, 3.7, 5] }, { done: true, score: [2, 1], close: { h2h: [1.65, 3.8, 5.4], pin: [1.7, 3.9, 5.6], n: 6, src: 'fr', at: h(-20.2) } })
  ];
}

/* ── Scripts de MatchUp, réécrits au minimum ─────────────────────────────── */
const HORAIRE = `window.MU_HORAIRE = (function () {
  var F = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function parts(ms) { var o = {}; F.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; }); return o; }
  function instant(c) { var t = Date.parse(c || ''); return isFinite(t) ? t : null; }
  function jourParis(ms) { var p = parts(ms); return p.year + '-' + p.month + '-' + p.day; }
  function paris(c) {
    var t = instant(c);
    if (t == null) { var j = /(\\d{4})-(\\d{2})-(\\d{2})/.exec(String(c || '')); return j ? { jour: j[1] + '-' + j[2] + '-' + j[3], date: j[3] + '/' + j[2], heure: '', ms: null } : null; }
    var p = parts(t);
    return { jour: p.year + '-' + p.month + '-' + p.day, date: p.day + '/' + p.month, heure: p.hour + ':' + p.minute, ms: t };
  }
  return { instant: instant, paris: paris, jourParis: jourParis };
})();`;
const DRAPEAUX = 'window.tFlag = function () { return "🎾"; };';

/* ── Gestionnaires ───────────────────────────────────────────────────────── */
function corpsDe(req) { try { return JSON.parse(req.postData() || 'null'); } catch (_) { return null; } }

/** chez : l'adresse du site demandée (SITE, l'ancienne, ou celle d'un essai). */
function site(route, chez, m) {
  const u = new URL(route.request().url());
  let p = decodeURIComponent(u.pathname.slice(chez.pathname.length));
  if (!p || p.endsWith('/')) p += 'index.html';
  const f = path.join(RACINE, p);
  if (!f.startsWith(RACINE + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory() || NON_SERVIS.some(x => ('/' + p + '/').startsWith(x + '/'))) {
    return route.fulfill({ status: 404, body: 'introuvable' });
  }
  const headers = { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' };
  HEBERGEUR.forEach(([source, l]) => { if (source.test('/' + p)) l.forEach(x => { headers[x.key.toLowerCase()] = x.value; }); });
  let body = fs.readFileSync(f);
  if (p === 'js/adresse.js' && m.nouvelle != null) body = String(body).replace(NOUVELLE, "NOUVELLE = '" + m.nouvelle + "'");
  if (p === 'js/config.js' && m.modePotes != null) body = String(body).replace(MODE_POTES, 'MODE_POTES: ' + m.modePotes);
  return route.fulfill({ status: 200, body, headers });
}

function cors(req) {
  return { 'access-control-allow-origin': req.headers().origin || ORIGINE, 'access-control-allow-headers': 'Content-Type, Authorization',
    'access-control-allow-methods': 'GET, POST, OPTIONS', 'content-type': 'application/json', vary: 'Origin, Authorization' };
}

async function apiBankroll(route, m) {
  const req = route.request(), h = cors(req);
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: h, body: '' });
  const rep = (status, obj) => route.fulfill({ status, headers: h, body: JSON.stringify(obj) });
  const cl = lireJeton(req.headers().authorization);
  const c = cl && m.parId(cl.sub);
  const corps = corpsDe(req);
  // ?programme=1 : un serveur d'avant le programme (m.programme === null)
  // ne lit pas le paramètre et rend les paris, comme le vrai.
  const demande = req.method() === 'GET' ? new URL(req.url()).searchParams : new URLSearchParams(), tennis = demande.get('tennis'), scores = demande.has('scores') || demande.has('details');
  const prog = demande.get('programme') === '1' && m.programme !== null;
  if (tennis !== null) {
    m.tennis.push({ uid: c && c.id, jours: tennis.split(',') });
    if (m.refusTennis > 0) { m.refusTennis--; return route.abort('failed'); }
  } else if (scores) {
    m.lecturesScores.push({ uid: c && c.id, scores: (demande.get('scores') || '').split(',').filter(Boolean), details: (demande.get('details') || '').split(',').filter(Boolean) });
    if (m.refusScores > 0) { m.refusScores--; return route.abort('failed'); }
  } else m.requetes.push({ svc: 'bankroll', methode: req.method(), corps, uid: c && c.id, programme: prog });
  if (m.pannes > 0 && req.method() === 'GET' && !prog && tennis === null && !scores) {
    if (m.pannes-- % 2) return route.abort('failed');
    return route.fulfill({ status: 403, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<!DOCTYPE html><title>Vérification</title>' });
  }
  if (!c || cl.exp * 1000 < Date.now()) return rep(401, { error: 'invalid_token' });
  const premium = !!(c.premium && !(c.beta_until && Date.parse(c.beta_until) < Date.now()));
  const acces = () => premium || actif(c.abonnement);
  const plus = (typeof m.plus === 'function' ? m.plus() : m.plus) || {};
  const etat = () => Object.assign({ premium, acces: acces(), abonnement: resume(c.abonnement), paiement: m.paiementOuvert },
    m.annuel ? { formules: m.paiementOuvert ? ['mensuel', 'annuel'] : [] } : {}, { scores: m.monde ? Object.values(SPORTS) : [] }, m.aces ? { tennisDetail: true } : {},
    plus.detail ? { scoresDetail: true, scoresJoueurs: !!plus.joueurs, scoresSans: plus.sans || {} } : {});

  // Les résultats du tennis : tout compte connecté, abonné ou non.
  if (tennis !== null) {
    const R = {};
    if (m.cartes) ['recentHistory_v2', 'recentHistory_wta', 'tournaments_categories_atp', 'tournaments_categories_wta'].forEach(f => { R[f] = m.cartes(f, undefined); });
    const v = vueTennis(R, tennis);
    return v ? rep(200, v) : rep(400, { error: 'jours_invalides', max: 31 });
  }
  // Les scores des autres sports : pareil.
  if (scores) {
    const v = vueScores(typeof m.monde === 'function' ? m.monde() : m.monde, demande.get('scores'), demande.get('details'), plus);
    return v ? rep(200, v) : rep(400, { error: 'demande_invalide', max: 12, max_details: 40 });
  }
  if (prog) {
    m.lecturesProgramme++;
    if (!acces()) return rep(403, { error: 'acces_requis' });
    let evs;
    try { evs = typeof m.programme === 'function' ? m.programme() : m.programme || matchsTousSports(); }
    catch (_) { return rep(500, { error: 'erreur' }); }
    return rep(200, Array.isArray(evs) ? { v: 1, at: new Date().toISOString(), events: evs } : { v: 1, at: null, events: [] });
  }
  if (req.method() === 'GET') {
    const lignes = Array.from(c.paris.values()).map(d => ({ id: d.id, data: d, updated_at: d.updatedAt || null }));
    if (!m.mouvements) return rep(200, Object.assign(etat(), { bets: lignes, settings: c.reglages, total: lignes.length, server_time: new Date().toISOString() }));
    const mvt = l => l.data && l.data.kind === 'mvt';
    const bets = lignes.filter(l => !mvt(l)), mouvements = lignes.filter(mvt);
    return rep(200, Object.assign(etat(), { bets, mouvements, settings: c.reglages, total: bets.length, server_time: new Date().toISOString() }));
  }
  const op = String((corps && corps.op) || '');
  if (op === 'checkout' || op === 'portail' || op === 'verifier') {
    if (!m.paiementOuvert) return rep(503, { error: 'paiement_indisponible', message: 'L\'abonnement n\'est pas encore ouvert. Réessaie bientôt.' });
    if (op === 'verifier') {
      m.nVerifier++;
      if (m.surVerifier) m.surVerifier(c, m.nVerifier);
      return rep(200, etat());
    }
    if (op === 'portail') {
      if (!(c.abonnement && c.abonnement.client)) return rep(404, { error: 'aucun_abonnement' });
      m.portails.push(corps); m.retour = corps.retour;
      return rep(200, { url: 'https://billing.stripe.com/p/session/test_' + m.portails.length });
    }
    if (premium) return rep(409, Object.assign({ error: 'deja_premium' }, etat()));
    if (acces()) return rep(409, Object.assign({ error: 'deja_abonne' }, etat()));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(corps.cgv || '')) || corps.acces_immediat !== true) {
      return rep(400, { error: 'cgv_requises', message: 'Accepte les conditions générales de vente pour t\'abonner.' });
    }
    // Serveur à jour : formule « mensuel » ou « annuel », renvoyée. Ancien
    // serveur : champ ignoré, paiement MENSUEL, rien de renvoyé.
    const formule = m.annuel ? String(corps.formule || 'mensuel') : 'mensuel';
    if (m.annuel && formule !== 'mensuel' && formule !== 'annuel') return rep(400, { error: 'formule_invalide' });
    m.checkouts.push(Object.assign({ uid: c.id, formuleVendue: formule }, corps)); m.retour = corps.retour;
    c.abonnement = Object.assign({ statut: null, fin: null, resilie: false }, c.abonnement, { client: true, formule });
    return rep(200, Object.assign({ url: 'https://checkout.stripe.com/c/pay/cs_test_' + m.checkouts.length }, m.annuel ? { formule } : {}));
  }
  if (!acces()) return rep(403, { error: 'acces_requis' });
  // Mode potes : les mêmes écritures vont dans la vraie base des essais, comme en vrai (une seule base).
  const B = c.enBase ? await laBase() : null;
  if (op === 'upsert') {
    corps.bets.forEach(p => c.paris.set(p.id, p.data));
    if (B) for (const p of corps.bets) await B.ecrire(c.id, p.id, p.data);
    return rep(200, { ok: true, saved: corps.bets.length });
  }
  if (op === 'delete') {
    corps.ids.forEach(id => c.paris.delete(id));
    if (B) await B.retirer(c.id, corps.ids);
    return rep(200, { ok: true, deleted: corps.ids.length });
  }
  if (op === 'settings') { c.reglages = corps.settings; if (B) await B.reglages(c.id, corps.settings); return rep(200, { ok: true }); }
  if (op === 'reset') { c.paris.clear(); c.reglages = null; if (B) { await B.retirer(c.id); await B.reglages(c.id, {}); } return rep(200, { ok: true }); }
  return rep(400, { error: 'op_inconnue' });
}

async function apiData(route, m) {
  const req = route.request(), u = new URL(req.url()), h = cors(req);
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: h, body: '' });
  const fichier = u.pathname.split('/').pop();
  const cl = lireJeton(req.headers().authorization);
  m.data.push({ fichier, jeton: !!(cl && cl.sub) });
  if (m.refusData[fichier] > 0) { m.refusData[fichier]--; return route.abort('failed'); }
  const contenu = programme(fichier);
  return route.fulfill({ status: 200, headers: h, body: JSON.stringify(m.cartes ? m.cartes(fichier, contenu) : contenu) });
}

async function apiPaire(route, m) {
  const req = route.request(), u = new URL(req.url()), h = cors(req);
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: h, body: '' });
  const cl = lireJeton(req.headers().authorization), c = cl && m.parId(cl.sub), q = n => u.searchParams.get(n);
  m.paires.push({ a: q('a'), b: q('b'), femmes: q('circuit') === 'wta', jeton: !!c });
  if (m.refusPaire > 0) { m.refusPaire--; return route.abort('failed'); }
  if (m.attentePaire) await m.attentePaire();
  if (!c || !c.premium) return route.fulfill({ status: c ? 403 : 401, headers: h, body: '{"error":"premium"}' });
  return route.fulfill({ status: 200, headers: h, body: JSON.stringify(paire(q('a'), q('b'), q('circuit') === 'wta')) });
}

/* ── Mode potes : la vraie base ──────────────────────────────────────────
   sql/potes.sql tourne sur une vraie base Postgres (tests/base.js), partagée
   par tous les scénarios : les comptes y ont des numéros au hasard, ils ne se
   croisent pas. Démarrée avant l'essai ({ base: true }). Un compte y entre avec ses paris la
   première fois qu'il s'en sert ; ses écritures suivent (apiBankroll). */
let BASE = null;
function laBase() { return BASE || (BASE = require('./base').base()); }
async function fermer() { if (BASE) await (await BASE).fermer(); BASE = null; }
async function assurer(c) {
  if (!c || c.enBase) return;
  c.enBase = true;
  const B = await laBase();
  await B.compte(c.id, c.email);
  if (c.reglages) await B.reglages(c.id, c.reglages);
  for (const d of c.paris.values()) await B.ecrire(c.id, d.id, d, { cree: d.createdAt, maj: d.updatedAt || d.createdAt });
}
/** Un geste du mode potes fait par un compte sans passer par le navigateur (préparer un groupe). */
async function geste(c, nom, p) {
  await assurer(c);
  const x = await (await laBase()).appeler(c.id, nom, p);
  if (!x.ok) throw new Error('geste « ' + nom + ' » : ' + x.message);
  return x.r;
}
/** rpc('potes', …) : la forme des réponses et des erreurs de l'API de Supabase. */
async function porte(corps, cl, moi, m, rep) {
  const non = (status, code, message) => rep(status, { code, message, details: null, hint: null });
  // sql/potes.sql pas encore lancé : la fonction n'existe pas.
  if (m.potes === false) return non(404, 'PGRST202', 'Could not find the function public.potes(geste, p) in the schema cache');
  if (cl && cl.exp * 1000 < Date.now()) return non(401, 'PGRST303', 'JWT expired');
  if (corps.geste === 'ouvert' && !BASE) return rep(200, {});     // un visiteur qui passe : la base des essais n'a pas à démarrer pour ça
  // Demandé pour l'étiquette « Privée / Publique » de tout compte abonné : personne n'a de page tant que la base n'a pas démarré.
  if (corps.geste === 'pages' && !BASE) return rep(200, { profil: null, pages: [] });
  // Mode potes de côté : « es-tu de la modération ? », une fois par compte et par appareil. Non.
  if (corps.geste === 'etat' && !BASE) return rep(200, { profil: null, groupes: [], signalements: null });
  // Démarrer la base fige ce programme, donc tout le faux site, une à dix secondes selon la machine : jamais au milieu d'un essai.
  if (!BASE) m.bloquees.push('potes/' + corps.geste + ' : cet essai se sert de la base, à déclarer { base: true }');
  await assurer(moi);
  if (m.avantGeste) await m.avantGeste(corps.geste, corps.p, moi);
  const x = await (await laBase()).appeler(moi && moi.id, corps.geste, corps.p);
  if (m.apresGeste) await m.apresGeste(corps.geste, corps.p, moi);
  return x.ok ? rep(200, x.r) : non(x.code === 'P0001' ? 400 : x.code === '42501' ? 403 : 500, x.code, x.message);
}

async function supabase(route, m) {
  const req = route.request(), u = new URL(req.url());
  const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS', 'content-type': 'application/json' };
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: h, body: '' });
  const rep = (status, obj) => route.fulfill({ status, headers: h, body: obj == null ? '' : JSON.stringify(obj) });
  const corps = corpsDe(req), p = u.pathname;
  const cl = lireJeton(req.headers().authorization), moi = cl && cl.sub ? m.parId(cl.sub) : null;
  m.requetes.push({ svc: 'supabase', methode: req.method(), chemin: p + u.search, corps, uid: moi && moi.id });

  if (p === '/auth/v1/signup') {
    if (m.inscriptionsFermees) return rep(422, { code: 422, error_code: 'signup_disabled', msg: 'Signups not allowed for this instance' });
    if (m.trouver(corps.email)) return rep(422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
    const c = m.compte({ email: corps.email, password: corps.password, meta: corps.data || {}, profil: false });
    return rep(200, session(c, m.dureeJeton));
  }
  if (p === '/auth/v1/token') {
    const gt = u.searchParams.get('grant_type');
    if (gt === 'password') {
      const c = m.trouver(corps.email);
      if (!c || c.password !== corps.password) return rep(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return rep(200, session(c, m.dureeJeton));
    }
    if (gt === 'refresh_token') {
      const x = /^rt-(.+)-\d+$/.exec(String(corps.refresh_token || ''));
      const c = x && m.parId(x[1]);
      if (!c) return rep(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
      return rep(200, session(c, m.dureeJeton));
    }
  }
  if (p === '/auth/v1/logout') return rep(204, null);
  if (p === '/auth/v1/user') return moi ? rep(200, utilisateur(moi)) : rep(401, { code: 401, msg: 'invalid JWT' });
  if (p === '/rest/v1/profiles') {
    if (req.method() === 'GET') {
      const id = String(u.searchParams.get('id') || '').replace(/^eq\./, '');
      // Règles de la base : chacun ne lit que SA ligne.
      if (!moi || moi.id !== id || !moi.profil) return rep(200, []);
      return rep(200, [{ is_premium: !!moi.premium, beta_until: moi.beta_until || null }]);
    }
    if (req.method() === 'POST') {
      m.profilsEcrits.push(corps);
      if (moi && corps && corps.id === moi.id) moi.profil = true;
      return rep(201, null);
    }
  }
  if (p === '/rest/v1/rpc/potes' && req.method() === 'POST') return m.potesCoupe ? route.abort() : porte(corps, cl, moi, m, rep);     // potesCoupe : le réseau tombe à ce moment-là
  return rep(404, { message: 'route simulée absente : ' + req.method() + ' ' + p });
}

function pageStripe(route, m) {
  const u = new URL(route.request().url());
  const retour = m.retour || SITE;
  const html = u.host === 'checkout.stripe.com'
    ? '<!DOCTYPE html><meta charset="utf-8"><title>Stripe (simulé)</title><h1>Paiement Stripe (simulé)</h1>' +
      '<a id="payer" href="' + retour + '?abonnement=ok">Payer</a> <a id="annuler" href="' + retour + '?abonnement=annule">Retour</a>'
    : '<!DOCTYPE html><meta charset="utf-8"><title>Portail Stripe (simulé)</title><h1>Portail client Stripe (simulé)</h1>' +
      '<a id="retour" href="' + retour + '">Retour au site</a>';
  return route.fulfill({ status: 200, body: html, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

/** Branche toutes les routes simulées sur un contexte Playwright. */
async function brancher(ctx, m) {
  await ctx.route('**/*', route => {
    if (m.horsLigne) return route.abort('internetdisconnected');
    const u = new URL(route.request().url());
    const chez = [SITE, ANCIENNE, m.nouvelle].filter(Boolean).map(x => new URL(x)).find(x => u.origin === x.origin && (u.pathname + '/').startsWith(x.pathname));
    if (chez) return site(route, chez, m);
    if (u.host === 'matchup-tennis.fr') {
      if (u.pathname === '/horaire.js') return route.fulfill({ status: 200, body: HORAIRE, headers: { 'content-type': 'application/javascript' } });
      if (u.pathname === '/drapeaux.js') return route.fulfill({ status: 200, body: DRAPEAUX, headers: { 'content-type': 'application/javascript' } });
      if (u.pathname === '/api/bankroll') return apiBankroll(route, m);
      if (u.pathname.startsWith('/api/data/')) return apiData(route, m);
      if (u.pathname === '/api/h2h-paire') return apiPaire(route, m);
    }
    if (u.host === SB_HOTE) return supabase(route, m);
    if (u.host === 'checkout.stripe.com' || u.host === 'billing.stripe.com') return pageStripe(route, m);
    if (/(^|\.)fontshare\.com$/.test(u.host)) return route.fulfill({ status: 200, body: '', headers: { 'content-type': 'text/css' } });
    m.bloquees.push(u.host + u.pathname);
    return route.abort();
  });
}

/** Pari complet (forme enregistrée par le site), pour garnir un compte. */
function pari(i, o) {
  const t = new Date(Date.now() - (40 - i) * 3600e3).toISOString();
  return Object.assign({ v: 2, id: 'srv' + String(i).padStart(5, '0'), createdAt: t, updatedAt: t, betDate: t.slice(0, 10), eventDate: t.slice(0, 10),
    sport: 'Football', competition: 'Ligue 1', bookmaker: 'Winamax', betType: 'simple',
    selections: [{ event: 'Équipe ' + i + ' - Équipe ' + (i + 1), market: '1N2', pick: 'Équipe ' + i, odds: 1.9, result: 'pending', mk: null, mu: null, settle: null, review: null }],
    totalOdds: 1.9, settledOdds: null, stake: 10, stakePercent: 1, bankrollBefore: 1000, isLive: false, isFreebet: false, isBoost: false,
    baseOdds: null, status: i % 2 ? 'won' : 'lost', cashoutAmount: null, closingOdds: null, tipster: 'Perso', confidence: null,
    estimatedProb: null, notes: '', settledAt: t, autoSettled: false, manualLock: true, source: 'manual' }, o || {});
}

module.exports = { SITE, APP, ORIGINE, ANCIENNE, HORAIRE, creerMonde, brancher, pari, dans, jourParis, depuis, resultats, vueTennis, rencontre, vueScores, saison: { le, match, aLHeure, basket, nuitsNBA, CLUBS }, paire, actif, resume, lireJeton, programme, matchsTousSports, geste, laBase, fermer, HORAIRE };
