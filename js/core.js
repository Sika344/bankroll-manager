/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — outils communs (BK.U)
   Aucun accès au DOM ni au stockage au chargement : ce fichier est aussi
   chargé tel quel par les bancs d'essai Node (global.window = global).
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  /** Échappement HTML. TOUT texte venant d'un pari (saisi, importé, lu par
   *  l'OCR, reçu du programme) passe par ici avant innerHTML : un fichier
   *  importé peut contenir du HTML. */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

  function uid() {
    try {
      if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    } catch (_) { /* contexte non sécurisé : repli */ }
    var s = '';
    for (var i = 0; i < 4; i++) s += Math.random().toString(36).slice(2, 8);
    return ('bk' + Date.now().toString(36) + s).slice(0, 40);
  }

  /** Nombre saisi à la française (« 2,10 », « 1 250 ») → nombre, ou null. */
  function num(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var n = parseFloat(String(v).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.'));
    return isFinite(n) ? n : null;
  }

  var CUR = { EUR: '€', USD: '$', GBP: '£' };
  function money(v, cur, dec) {
    if (dec == null) dec = 2;
    var n = (v == null || !isFinite(v) ? 0 : v);
    var s = n.toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return s + '\u00a0' + (CUR[cur] || '€');
  }
  /** Le signe se lit sur la valeur ARRONDIE à l'affichage : −0,0004 € donnait « −0 € ». */
  function signMoney(v, cur, dec) {
    if (dec == null) dec = 2;
    var r = +(+v || 0).toFixed(dec);
    return (r > 0 ? '+' : r < 0 ? '−' : '') + money(Math.abs(r), cur, dec);
  }
  function pct(v, dec) {
    if (v == null || !isFinite(v)) return '—';
    if (dec == null) dec = 1;
    var r = +v.toFixed(dec);
    return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(dec).replace('.', ',') + '\u00a0%';
  }
  function odds(v) { return v ? Number(v).toFixed(2).replace('.', ',') : '—'; }
  function fr(v, dec) { return v == null || !isFinite(v) ? '—' : Number(v).toFixed(dec == null ? 1 : dec).replace('.', ','); }
  function cls(v) { return v > 0.004 ? 'pos' : v < -0.004 ? 'neg' : 'flat'; }
  /** Couleur d'un pourcentage d'après ce qui s'affiche : « 0,0 % » n'est ni vert ni rouge. */
  function pcls(v, dec) { return v == null || !isFinite(v) ? 'flat' : cls(+v.toFixed(dec == null ? 1 : dec)); }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoLocal(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  /** Jour calendaire de PARIS : c'est celui des cartes MatchUp (horaire.js). Tant que ce fichier n'est pas là, le même jour, calculé ici. */
  var PARIS = null;
  function today(ms) {
    var t = ms == null ? Date.now() : ms;
    var H = typeof window !== 'undefined' ? window.MU_HORAIRE : null;
    if (H && H.jourParis) return H.jourParis(t);
    try {
      PARIS = PARIS || new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
      var p = {};
      PARIS.formatToParts(new Date(t)).forEach(function (x) { p[x.type] = x.value; });
      return p.year + '-' + p.month + '-' + p.day;
    } catch (_) { return isoLocal(new Date(t)); }      // navigateur sans fuseaux horaires : le jour de l'appareil
  }
  /** Un instant (ms) à Paris : {jour: 'AAAA-MM-JJ', heure: 'HH:MM'}. */
  var FMT = null;
  try {
    FMT = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch (_) { FMT = null; }
  function paris(t) {
    if (FMT && FMT.formatToParts) {
      var p = {};
      FMT.formatToParts(new Date(t)).forEach(function (x) { p[x.type] = x.value; });
      if (p.year && p.month && p.day && p.hour && p.minute) return { jour: p.year + '-' + p.month + '-' + p.day, heure: (p.hour === '24' ? '00' : p.hour) + ':' + p.minute };
    }
    var d = new Date(t);
    return { jour: isoLocal(d), heure: pad(d.getHours()) + ':' + pad(d.getMinutes()) };
  }
  function addDays(day, n) {
    var d = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n));
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  /** Ce match est-il de ce jour-là ? La nuit qui suit compte avec : « ce soir » en Amérique ou en Australie, c'est déjà demain ici. x : {day, time}. */
  function duJour(x, jour) { return x.day === jour || (x.day === addDays(jour, 1) && !!x.time && x.time < '08:00'); }
  function dayDiff(a, b) {
    var ta = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
    var tb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
    return Math.round((tb - ta) / 864e5);
  }
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function fdate(day) {
    if (!day) return '—';
    var s = String(day).slice(0, 10);
    var m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '—';
    return (+m[3]) + ' ' + MOIS[+m[2] - 1];
  }

  /** Nom normalisé pour comparer des joueurs : sans accents, minuscules,
   *  ponctuation retirée. « Stan Wawrinka » == « stan  wawrinka ». */
  // Ces lettres-là ne se séparent pas de leur accent : « København », « Łódź », « Đoković ».
  var ENTIERES = { 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'ı': 'i', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'þ': 'th' };
  function normName(s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[øłđðıßæœþ]/g, function (c) { return ENTIERES[c]; }).replace(/[^a-z0-9]+/g, ' ').trim();
  }
  /** Empreinte courte d'un texte : le même texte donne toujours la même, et rien n'y est lisible. */
  function hash(s) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  /** Dernier mot d'un nom (« V. Golubic » → « golubic »). */
  function lastName(s) {
    var t = normName(s).split(' ').filter(Boolean);
    return t.length ? t[t.length - 1] : '';
  }

  var BOOKS = ['Winamax', 'Betclic', 'Unibet', 'ParionsSport', 'PMU', 'Bwin', 'ZEbet', 'Netbet',
    'Vbet', 'Olybet', 'Genybet', 'France Pari', 'Pinnacle', 'Bet365', 'Stake', '1xBet'];
  /** Bookmakers proposés : ceux du site + ceux ajoutés dans les réglages. */
  function books(settings) {
    var out = BOOKS.slice();
    var extra = settings && Array.isArray(settings.customBooks) ? settings.customBooks : [];
    extra.forEach(function (b) {
      b = String(b == null ? '' : b).trim().slice(0, 40);
      if (b && b !== 'Autre' && out.indexOf(b) === -1) out.push(b);
    });
    return out;
  }
  var SPORTS = ['Tennis', 'Basketball', 'Football', 'Rugby', 'Hockey', 'Baseball', 'MMA', 'Boxe',
    'Volleyball', 'Handball', 'Fléchettes', 'eSport', 'Autre'];

  var STATUS = {
    pending: ['En attente', 'b-amber', '⏳'],
    won: ['Gagné', 'b-green', '✓'],
    lost: ['Perdu', 'b-red', '✗'],
    halfwon: ['½ gagné', 'b-green', '½'],
    halflost: ['½ perdu', 'b-red', '½'],
    void: ['Remboursé', 'b-gray', '↩'],
    cashout: ['Cashout', 'b-violet', '💸']
  };

  /* Journal d'un pari (js/regles.js) : des réponses d'un geste, jamais obligatoires.
     pq : pourquoi ce pari ; prep : quand il a été décidé ; base : sur quoi il repose
     (plusieurs réponses ; « autre » se précise en deux mots, journal.autre) ; recul : avec le recul, une fois le match fini. */
  var JOURNAL = {
    pq: { analyse: 'Analyse', value: 'Cote trop haute', intuition: 'Intuition', suivi: 'Parieur suivi', fun: 'Pour vibrer' },
    prep: { prepare: 'Prévu à l\'avance', moment: 'Sur le moment' },
    base: { forme: 'Forme', h2h: 'Face-à-face', terrain: 'Surface, terrain', style: 'Style de jeu', stats: 'Stats', infos: 'Blessures, compos', vu: 'Je l\'ai vu jouer', matchup: 'MatchUp', autre: 'Autre' },
    recul: { oui: 'Je le referais', non: 'Hors de mon plan', emotion: 'Coup de l\'émotion' }
  };
  /* Surfaces d'un match de tennis, telles qu'on les choisit et les affiche. */
  var SURFACES = { Hard: 'Dur', HardIn: 'Dur (salle)', Clay: 'Terre battue', Grass: 'Gazon', Carpet: 'Moquette' };
  /* Styles de jeu des joueurs de tennis (js/styles.js). On nomme le jeu, pas le joueur : les mêmes mots pour les hommes et les femmes. */
  var STYLES = { service: 'Gros service', puissance: 'Grosse frappe', lift: 'Gros lift', contre: 'Contre-attaque', retour: 'Retour agressif', defense: 'Défense',
    solide: 'Jeu solide', complet: 'Jeu complet', terrien: 'Jeu de terrien', volee: 'Service-volée', irregulier: 'Jeu irrégulier' };

  /* ── Un appui en cours ────────────────────────────────────────────────── */
  /* Souris enfoncée ou doigt posé : rien ne se redessine dessous avant le clic, sinon il perd sa cible (le compte
     qui répond, le programme qui arrive, un champ quitté en touchant un bouton). L'appui d'abord, le dessin ensuite. */
  var appui = null, retard = [];
  /** Fait fn tout de suite, ou juste après l'appui en cours (une seule fois, même demandé plusieurs fois). */
  function apresAppui(fn) { if (!appui) fn(); else if (retard.indexOf(fn) === -1) retard.push(fn); }
  /** Ce qui attendait la fin de l'appui, maintenant. */
  function rattraper() { var l = retard; retard = []; l.forEach(function (fn) { fn(); }); }
  function fini() { clearTimeout(appui); appui = null; }
  function relacher() { fini(); rattraper(); }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('mousedown', function () { clearTimeout(appui); appui = setTimeout(relacher, 900); }, true);
    // Le clic suit le relâchement, dans la même tâche : il passe avant.
    document.addEventListener('mouseup', function () { if (appui) { clearTimeout(appui); appui = setTimeout(relacher, 0); } }, true);
    // Il a trouvé sa cible : ce qu'il fait se voit tout de suite, ce qui attendait vient juste après.
    document.addEventListener('click', function () { if (appui) { fini(); setTimeout(rattraper, 0); } }, true);
  }

  BK.U = {
    JOURNAL: JOURNAL, SURFACES: SURFACES, STYLES: STYLES, apresAppui: apresAppui, rattraper: rattraper,
    esc: esc, uid: uid, num: num, money: money, signMoney: signMoney, pct: pct, odds: odds, fr: fr,
    cls: cls, pcls: pcls, today: today, paris: paris, addDays: addDays, duJour: duJour, dayDiff: dayDiff, fdate: fdate, isoLocal: isoLocal,
    normName: normName, hash: hash, lastName: lastName, BOOKS: BOOKS, books: books, SPORTS: SPORTS, STATUS: STATUS
  };
})(window.BK = window.BK || {});
