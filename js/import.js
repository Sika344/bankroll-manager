/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — reprendre l'historique d'ailleurs (BK.Import)

   L'export d'une autre appli de suivi, un classeur Excel, un tableau collé :
   lu DANS le navigateur (js/tableau.js), le fichier ne quitte pas l'appareil.
   Les colonnes sont reconnues toutes seules (js/colonnes.js), les intitulés
   aussi (js/titres.js) ; tout se vérifie et se corrige dans l'aperçu.

   - L'argent du fichier fait foi : un profit qui ne colle pas à mise × cote
     (cote boostée, commission, ligne remboursée) est repris tel quel. Le total
     affiché ici est celui du fichier, à comparer avec l'ancienne appli.
   - Mises en unités ou en % : converties (une unité vaut tant), profits compris.
   - Statut lu, sinon déduit du profit ou du gain ; date écrite une seule fois
     pour plusieurs paris, dates sans année, plusieurs feuilles (un onglet par
     mois), combinés sur une ou plusieurs lignes.
   - Chaque pari a un identifiant tiré de son contenu : le même fichier déposé
     deux fois n'ajoute rien, et un pari encore en cours prend son résultat.
   - Un transfert (« lot ») s'annule d'un geste, même des jours plus tard.

   Aucun accès au DOM : la fenêtre qui guide d'une appli à l'autre, l'aperçu et
   l'annulation sont dans js/transfert.js.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, C = BK.Colonnes, T = BK.Tableau, cle = C.cle, plein = C.plein;

  /* ── Conversion des lignes en paris ───────────────────────────────────── */
  /** Même jour, mêmes lignes, même cote, même mise, même bookmaker : le même
   *  pari. Sert à ne pas doubler un export de ce site réimporté. */
  function cleContenu(b) {
    var o = U.num(b.settledOdds) || U.num(b.totalOdds) || 0;
    return [String(b.eventDate || b.betDate || '').slice(0, 10), (b.selections || []).map(function (s) { return cle(s.event) + '>' + cle(s.pick); }).join('|'),
      (+o).toFixed(2), (U.num(b.stake) || 0).toFixed(2), cle(b.bookmaker || 'Autre')].join('#');
  }
  function cellule(l, carte, k) { var i = carte[k]; return i == null || i < 0 ? '' : l[i] == null ? '' : l[i]; }
  // L'export de ce site met une apostrophe devant « +1,5 » (sinon Excel y voit une formule) : retirée.
  function txt(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().replace(/^'(?=[=+\-@])/, '').slice(0, max || 200); }

  var TOTAL = /^(?:(?:sous |grand )?tota(?:l|ux)|bilan|moyennes?|sommes?|sum|average|roi|yield|rendement|cumul|reports?|resume|recap|solde)\b/;
  var COMBI = /^(?:(?:le|mon|un) )?(?:combi|combine|combo|parlay|multiple|multi|accumulator|acca|accu|systeme|ticket|double|triple)\b/;
  // Le résultat du match, dit de mille façons : le choix suffit.
  var VAINQUEUR = /^(?:1n2|1x2|money ?line|ml|match winner|winner|h2h|head to head|match result|(?:full time )?result|ftr?|match odds|match|to win|win|vainqueur(?: du match)?|resultat(?: du match| final)?|victoire|gagnant|face a face|duel|simple|single)$/;

  /** Une colonne de tickets réunit les lignes d'un même combiné ; un numéro
   *  qui revient à des dates différentes (un compte, un sport) n'en est pas une. */
  function tickets(lignes, carte) {
    if (carte.ticket == null) return null;
    var par = {}, faux = 0, multiples = 0, nums = [];
    lignes.forEach(function (l) { var t = '_' + txt(cellule(l, carte, 'ticket'), 60); if (t !== '_') (par[t] || (par[t] = [])).push(l); });
    Object.keys(par).forEach(function (t) {
      var g = par[t], j = {};
      if (/^_\d{1,6}$/.test(t)) nums.push(+t.slice(1));
      if (g.length < 2) return;
      multiples++;
      g.forEach(function (l) { var d = cle(cellule(l, carte, 'date')); if (d) j[d] = 1; });
      if (Object.keys(j).length > 1 || g.length > 40) faux++;
    });
    if (multiples && faux > multiples * 0.2) return null;
    // « 1, 2, 3… » : un compteur, qui change d'un export à l'autre. Il ne dit rien du pari.
    var compteur = nums.length === Object.keys(par).length && nums.length > 0 && Math.max.apply(null, nums) - Math.min.apply(null, nums) < nums.length * 1.5;
    return { compteur: compteur };
  }
  /** Les lignes, pari par pari : un même ticket réuni, les totaux, les titres et les lignes vides passés. */
  function grouper(lignes, carte, tete, ct) {
    var out = [], par = {}, avecTicket = tickets(lignes, carte), tt = tete.map(cle), dernier = null, report = '', passees = 0;
    lignes.forEach(function (l, i) {
      var remplies = l.filter(plein), ev = plein(cellule(l, carte, 'event')) || plein(cellule(l, carte, 'pick')) || plein(cellule(l, carte, 'home'));
      var mise = C.montant(cellule(l, carte, 'stake')) > 0, c = ct(l), j = cellule(l, carte, 'date'), x = { l: l, n: i, j: j };
      if (tt.length && l.filter(function (v, k) { return tt[k] && cle(v) === tt[k]; }).length >= 3) { passees++; return; }   // l'en-tête, répété
      if (TOTAL.test(cle(remplies[0])) && !(ev && mise && c)) { passees++; return; }
      if (!mise && !c && (!ev || remplies.length < 2)) {
        // Un jour écrit seul, au-dessus de ses paris.
        var seul = remplies.length < 3 && remplies.filter(C.estDate)[0];
        if (seul) { report = seul; dernier = null; }
        if (seul || !ev) { passees++; return; }
      }
      if (plein(j)) { if (C.quand(j)) report = j; } else if (plein(report)) { x.j = report; x.reprise = true; }
      var t = avecTicket ? '_' + txt(cellule(l, carte, 'ticket'), 60) : '_';
      if (t !== '_' && par[t]) { par[t].push(x); return; }
      // Les lignes d'un combiné, sous le combiné : sans mise à elles.
      if (t === '_' && ev && !mise && dernier && dernier.combi && (!plein(j) || cle(j) === cle(dernier[0].j))) { dernier.push(x); return; }
      var g = [x];
      g.combi = C.typeDe(cellule(l, carte, 'type')) === 'combine' || COMBI.test(cle(cellule(l, carte, 'event') || cellule(l, carte, 'pick')));
      out.push(g); dernier = g;
      if (t !== '_') par[t] = g;
    });
    return { groupes: out, passees: passees, compteur: !!avecTicket && avecTicket.compteur, tickets: !!avecTicket };
  }

  /**
   * En quoi sont les montants : '€', 'u' (unités) ou '%' (de la bankroll). Dit
   * par l'en-tête ou les cases ; ou par le calcul : des pertes toujours k fois
   * plus grosses que la mise, c'est une mise en unités de k €. choix : {u, vaut}
   * réglé dans l'aperçu. → {u, vaut, f: {champ: multiplicateur, 0 : inutilisable}}
   */
  function unites(lignes, carte, tete, ct, choix, defaut) {
    var ch = ['stake', 'profit', 'payout', 'perte', 'cash', 'cashback', 'possible'], m = {}, r = [];
    ch.forEach(function (k) { m[k] = carte[k] == null ? '' : C.uniteDe(tete[carte[k]], lignes.slice(0, 300).map(function (l) { return cellule(l, carte, k); })); });
    lignes.forEach(function (l) {
      var s = C.montant(cellule(l, carte, 'stake')), p = C.montant(cellule(l, carte, 'profit')), g = carte.profit == null ? C.montant(cellule(l, carte, 'payout')) : null, c = ct(l);
      if (!(s > 0)) return;
      if (p) r.push(p < 0 ? -p / s : c > 1 ? p / (s * (c - 1)) : 0); else if (g > 0 && c > 1) r.push(g / (s * c));
    });
    r = r.filter(function (x) { return x > 0; }).sort(function (a, b) { return a - b; });
    var med = r[r.length >> 1] || 0, stable = r.length >= 3 && r.filter(function (x) { return Math.abs(x / med - 1) < 0.03; }).length >= r.length * 0.6;
    var rapport = stable && Math.abs(med - 1) > 0.05 ? +med.toFixed(2) : 0;
    var u = choix && choix.u || (m.stake === 'u' || m.stake === '%' ? m.stake : m.stake === '' && rapport > 1.5 ? 'u' : '€');
    if (typeof defaut === 'function') defaut = defaut(u);
    var vaut = u === '€' ? 1 : choix && choix.vaut > 0 ? choix.vaut : rapport > 0 ? rapport : defaut > 0 ? defaut : 10;
    var f = {};
    ch.forEach(function (k) {
      f[k] = u === '€' ? (!choix && k !== 'stake' && (m[k] === 'u' || m[k] === '%') ? 0 : 1)
        : k !== 'stake' && (m[k] === '€' || (rapport > 0 && m[k] === '')) ? 1 : vaut;
    });
    return { u: u, vaut: vaut, lue: m.stake === 'u' || m.stake === '%' || rapport > 1.5, calculee: rapport > 1.5 ? rapport : 0, f: f };
  }

  /** Statut, cote et cash-out d'un pari d'après ce que dit le fichier. Un
   *  profit écrit fait foi : la cote réglée s'y plie (r.reglee). */
  function issue(o) {
    var st = o.statut, mise = o.mise, c = o.cote, pr = o.profit, g = o.gain, tol = Math.max(0.02, mise * 0.01);
    var r = { statut: st, cote: c, cash: o.cash > 0 ? o.cash : null, deduit: false, reglee: null, freebet: o.freebet, ecart: null };
    var proche = function (a, b) { return Math.abs(a - b) <= tol; };
    if (pr == null && g != null && st !== 'pending') {
      // Une colonne « gain » avec des négatifs est un profit.
      if (g < 0) pr = g; else pr = g - (o.freebet ? 0 : mise);
      if (!st && g === 0) pr = -mise;
      if (g === 0 && (st === 'void' || st === 'won' || st === 'halfwon' || st === 'cashout')) pr = null;   // rien d'écrit
    }
    if (!st && r.cash && !(pr != null && pr !== 0 && !proche(mise + pr, r.cash))) { st = 'cashout'; r.deduit = true; }
    if (!st && pr != null) {
      r.deduit = true;
      if (Math.abs(pr) < 0.005) st = o.freebet ? 'lost' : 'void';
      else if (pr > 0) {
        if (!c) { st = 'won'; r.cote = +(1 + pr / mise).toFixed(3); }
        else if (proche(pr, mise * (c - 1))) st = 'won';
        else if (proche(pr, mise * (c - 1) / 2)) st = 'halfwon';
        else { st = 'cashout'; r.cash = +(mise + pr).toFixed(2); }
      } else if (proche(pr, -mise)) st = 'lost';
      else if (proche(pr, -mise / 2)) st = 'halflost';
      else if (pr > -mise) { st = 'cashout'; r.cash = +(mise + pr).toFixed(2); }
      else { st = 'lost'; r.ecart = 'perte plus grosse que la mise'; }
    }
    if (st === 'won' && !r.cote && pr > 0) r.cote = +(1 + pr / mise).toFixed(3);
    if (st === 'cashout') { if (r.cash == null) r.cash = pr != null ? +(mise * (o.freebet ? 0 : 1) + pr).toFixed(2) : g; }
    else if (pr != null && st && st !== 'pending') {
      var a = { won: r.cote ? mise * (r.cote - 1) : null, lost: o.freebet ? 0 : -mise, 'void': 0, halfwon: r.cote ? mise * (r.cote - 1) / 2 : null, halflost: o.freebet ? 0 : -mise / 2 }[st];
      if (a != null && Math.abs(pr - a) > 0.0015) {
        // L'arrondi de la cote (−120 : 1,833) n'est pas un écart à signaler.
        r.arrondi = Math.abs(pr - a) <= Math.max(0.011, mise * 0.0051);
        if (st === 'won' && pr > 0) r.reglee = 1 + pr / mise;
        else if (st === 'halfwon' && pr > 0) r.reglee = 1 + 2 * pr / mise;
        else if (st === 'void' && pr > 0 && r.cote) { st = 'won'; r.reglee = 1 + pr / mise; }
        else if (st === 'lost' && pr === 0) r.freebet = true;                       // perdu sans perdre sa mise
        else if (pr < 0 && pr > -mise && !proche(pr, a)) { st = proche(pr, -mise / 2) ? 'halflost' : 'cashout'; r.cash = st === 'cashout' ? +(mise + pr).toFixed(2) : null; }
        else if (!proche(pr, a)) r.ecart = pr < -mise ? 'perte plus grosse que la mise' : 'le profit écrit ne va pas avec « ' + (U.STATUS[st] || [st])[0] + ' »';
      }
    }
    r.statut = st || 'pending';
    if (r.statut !== 'cashout') r.cash = null;
    return r;
  }
  function gagne(b) { return BK.Stats.betProfit(b); }

  /* ── Ce qu'une ligne parie : son match, son choix, son marché ─────────── */
  /** Le marché d'un choix écrit à part de son match (« Over/Under | O2.5 », « Moneyline | PSG »), ou null. */
  function marche(m, p, a, b, sport) {
    function lu(x, y) {
      var mk = BK.Markets.parseAny(x, y, a, b, sport);
      return mk && BK.Markets.valid(mk) ? mk : null;
    }
    var c = cle(m), tout = cle(m + ' ' + p), k, s;
    // « PSG DNB », « PSG remboursé si nul » : pas une simple victoire.
    if (/\b(?:dnb|draw no bet|rembourse si (?:match )?nul)\b/.test(tout)) {
      s = lu('', String(p).replace(/[([]?\s*(?:\bdnb\b|\bdraw no bet\b|rembours[ée]e? si (?:match )?nul)\s*[)\]]?/i, ' ').trim());
      return s && (s.side === 'A' || s.side === 'B') ? { type: 'dnb', side: s.side } : null;
    }
    var gagnant = !c || VAINQUEUR.test(c);
    k = lu(m, p) || (gagnant && c ? lu('', p) : null);
    if (!k) {
      var q = BK.Titres ? BK.Titres.traduire(p) : p;
      if (/^(?:btts|gg ?ng|both teams? to score|both to score)\b/.test(c)) k = lu('BTTS', q);
      else if (/\b(?:spread|handicap|ah|hcp|hdp|run line|puck line)\b/.test(c)) k = lu('Handicap', q);
      else if (/^(?:totals?|over under|under over|o u|ou|plus moins)$/.test(c)) k = lu('Total', q);
      else k = lu(gagnant ? '' : m, q);
    }
    // « 1 », « 2 » dans un sport sans match nul.
    if (!k && gagnant && /^[12]$/.test(cle(p)) && (s = lu('', a)) && s.type === 'winner') k = { type: 'winner', side: cle(p) === '1' ? 'A' : 'B' };
    // Le nom exact d'un camp, même quand il ressemble à autre chose (« Arsenal U21 ») ou à l'autre camp (« Cerundolo F. »).
    if (!k && gagnant && cle(a) !== cle(b) && (cle(p) === cle(a) || cle(p) === cle(b))) k = { type: (s = lu('', '1')) && s.type === 'res' ? 'res' : 'winner', side: cle(p) === cle(a) ? 'A' : 'B' };
    if (k && !BK.Markets.valid(k)) k = null;
    return k && !(BK.Titres && BK.Titres.partiel(k, tout)) ? k : null;
  }

  var SEPARE = [/ \+ /, /\s*[\r\n]+\s*/, /\s+\|\s+/, /\s*;\s*/, /\s*•\s*/], SEPARE_MATCHS = SEPARE.concat([/\s+\/\s+/]), SEPARE_COMBI = SEPARE_MATCHS.concat([/,\s+/]);
  /** « Lens - Lille », mais pas « ATP Masters 1000 - Paris », ni « Lens -1,5 ». */
  function estMatch(t) { var s = BK.Sports.sides(t); return !!s && !/^[\d.,]+(?:\s*(?:jeux|games|sets?|points?|pts|buts?|goals?))?$/i.test(s[1]) && !C.sportDe('', s[0]); }
  /** Un choix, pas un second match : « Foo », « Foo -1,5 », mais pas « Foo - Bar ». */
  function estChoix(t) { var s = BK.Sports.sides(t); return plein(t) && (!s || /^[\d.,]/.test(s[1])); }
  /** Le choix nomme-t-il un des camps ? « Foo », « Foo -1 », « 1N2 Foo » ; debut : par son nom entier. */
  function nomme(p, camps, debut) {
    var c = cle(p).replace(/^(?:1n2|1x2|ml|vainqueur|gagnant|victoire(?: de)?)\s+/, '');
    return camps.some(function (n) {
      n = cle(n);
      return n.length > 1 && (c === n || c.indexOf(n + ' ') === 0 || (!debut && c.length > 2 && (n.indexOf(c + ' ') === 0 || n.slice(-c.length - 1) === ' ' + c)));
    });
  }
  /** Un match et rien d'autre : ni choix, ni second match. */
  function propre(e) { return !/ \+ |[|;:\n→⇒]/.test(e) && !!BK.Sports.sides(e); }
  /** p parle de ce match : il nomme un camp, ou c'est un pari connu (« over 2.5 », « BTTS », « 1 »). Un score seul peut être le résultat. */
  function parle(e, p, sp) {
    var s = propre(e) && estMatch(e) && !/,\s/.test(e) && BK.Sports.sides(e);
    if (!s || BK.Sports.sides(s[1]) || !estChoix(p) || /:/.test(p) || /^\s*\d+\s*[-:]\s*\d+\s*$/.test(p)) return false;
    return nomme(p, s) || !!marche('', p, s[0], s[1], BK.Sports.LIST.indexOf(sp) !== -1 && sp !== 'Autre' ? sp : 'Football');
  }
  var COUPES = [/\s*(?:=>|->|→|⇒)\s*/g, /\s*[\r\n]+\s*/g, /\s+\|\s+/g, /\s+\/\s+/g, /[,;]\s+/g, /\s+[-–—]\s+/g], PRENOM = /^(?:real|atletico|deportivo|sporting|racing|inter|union|club|olympique|stade|[a-z]{1,3}|1 fc)$/;
  /**
   * Le match et le choix écrits dans une même case, sans connaître aucun nom : « Foo - Bar : Foo », « Foo -1 (Foo - Bar) »,
   * « Foo - Bar → Foo », « Foo - Bar Foo », « Foo bat Bar ». → {event, pick, comp}, ou null dans le doute.
   */
  function couper(t, sp) {
    var tag = /^[([]([^()[\]]{2,60})[)\]]\s*[:-]?\s*(?=\S)/.exec(t), comp = tag ? tag[1].trim() : '', m, r, k, x, l, s, mots, fin;
    if (tag) t = t.slice(tag[0].length);
    // « Ligue 1 : Foo - Bar : Foo ».
    if ((m = /^([^:]+?)\s*:\s+(.+)$/.exec(t)) && !BK.Sports.sides(m[1]) && BK.Sports.sides(m[2]) && C.sportDe('', m[1])) { comp = comp || m[1].trim(); t = m[2]; }
    function oui(e, p) { return { event: e.trim(), pick: p.trim(), comp: comp }; }
    function si(e, p) { return parle(e, p, sp) ? oui(e, p) : null; }
    // « Ligue 1 | Foo - Bar | Foo ».
    if ((m = /^([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+)$/.exec(t)) && !BK.Sports.sides(m[1]) && parle(m[2], m[3], sp)) { comp = comp || m[1].trim(); return oui(m[2], m[3]); }
    if ((m = /^(.+?)\s*:\s+([^:]+)$/.exec(t))) {
      if (propre(m[1]) && estChoix(m[2])) return oui(m[1], m[2]);
      if ((r = si(m[2], m[1]))) return r;
    }
    if ((m = /^(.+?)\s*[([]([^()[\]]+)[)\]]$/.exec(t)) && (r = si(m[2], m[1]) || si(m[1], m[2]))) return r;
    if ((m = /^((?:(?:over|under|plus de|moins de)\s?\d+(?:[.,]\d+)?|[ou]\s?\d+[.,]\d+)(?:\s+(?:goals?|buts?|points?|pts|games?|jeux|sets?|runs?))?)\s+([^\d\s-].*)$/i.exec(t)) && (r = si(m[2], m[1]))) return r;
    if ((m = /^(\D+?)\s+(?:bat|gagne contre|beats|to beat)\s+(\D+)$/i.exec(t)) && !BK.Sports.sides(m[1]) && !BK.Sports.sides(m[2])) return oui(m[1] + ' - ' + m[2], m[1]);
    s = BK.Sports.sides(t);
    if (!s) return null;
    for (k = 0; k < COUPES.length; k++) {
      for (l = [], COUPES[k].lastIndex = 0; (x = COUPES[k].exec(t));) l.push([x.index, x.index + x[0].length]);
      if (l.length && (r = si(t.slice(0, l[l.length - 1][0]), t.slice(l[l.length - 1][1])) || si(t.slice(l[0][1]), t.slice(0, l[0][0])))) return r;
    }
    // « Foo - Bar Foo » : rien ne les sépare.
    for (mots = s[1].split(' '), k = 1; k < mots.length; k++) {
      x = mots.slice(0, k).join(' '); fin = mots.slice(k).join(' ');
      if (!PRENOM.test(cle(x)) && nomme(fin, [s[0], x], true) && estChoix(fin) && !/:/.test(fin) && t.slice(-fin.length) === fin && propre(t.slice(0, -fin.length))) return oui(t.slice(0, -fin.length), fin);
    }
    // « Foo ML Foo vs Bar », « Bar +3,5 Foo vs Bar » : le choix d'abord.
    for (l = s[0].split(' '), k = l.length - 1; k > 0; k--) {
      x = l.slice(0, k).join(' '); fin = cle(x.replace(/\s+(?:ml|moneyline|wins?|gagne|vainqueur|[+\-−]\d+(?:[.,]\d+)?)$/i, ''));
      if (t.indexOf(x) === 0 && fin && (fin === cle(l.slice(k).join(' ')) || fin === cle(s[1])) && propre(t.slice(x.length))) return oui(t.slice(x.length), x);
    }
    // « Foo - Bar over 2,5 », « Foo - Bar BTTS » (« Foo - Atletico Foo » n'est qu'un match).
    for (k = 1; k < mots.length; k++) {
      x = mots.slice(0, k).join(' '); fin = mots.slice(k).join(' ');
      if (t.slice(-fin.length) === fin && !nomme(fin, [s[0], x]) && (r = si(t.slice(0, -fin.length).trim(), fin))) return r;
    }
    return null;
  }
  /** Le lecteur d'intitulés (js/titres.js), cru seulement s'il a gardé le match écrit : « Atletico Mineiro » n'est pas l'Atlético Madrid. */
  function relire(t, sp, x) {
    var l = x.lire(t, sp), c = l || x.releve ? couper(t, sp) : null, r, s, k, sec, ordre;
    if (x.releve && c) x.lire(c.event + ' : ' + c.pick, sp);
    if (!l) return null;
    // « Knicks ML », puis « Knicks vs Heat » à la ligne : un seul pari, pas deux.
    if (l.length > 1) return c ? null : l;
    r = l[0];
    // « Nacional - Atletico Nacional » tout court : un match, pas un pari sur le premier.
    sec = !c && r.mk && /^(?:res|winner)$/.test(r.mk.type) && !/[\d:(|]/.test(t) && estMatch(t);
    if ((c || sec) && !(ordre = BK.Titres.fidele(r.event, c ? c.event : t, r.sport))) return null;
    // Le lecteur hésite sur le pari, ou se trompe de camp (« Bar ML Foo vs Bar ») : le choix, lu à part, tranche.
    s = c && BK.Sports.sides(c.event); k = s && marche('', c.pick, s[0], s[1], r.sport);
    if (k && !BK.Titres.partie(k, cle(c.event)) && (!r.mk || (k.type === r.mk.type && /^[AB]$/.test(k.side) && (k.side === r.mk.side) !== (ordre === 1)))) return [Object.assign({}, r, { event: c.event, pick: c.pick, mk: k })];
    // Le pari reste en toutes lettres ; « (mi-temps) », écrit avec le match, y reste aussi.
    if (c && !r.mk) return [Object.assign({}, r, { event: BK.Titres.partie({}, cle(c.event)) ? c.event : r.event, pick: c.pick })];
    return l;
  }
  /** Une ligne du fichier → ses sélections [{event, pick, market, sportTxt, comp, odds, lu}], et .brut : ce qui y est écrit. x : {lire, sport…}. */
  function legsDe(l, carte, x) {
    function brut(k, max) { return String(cellule(l, carte, k)).replace(/[ \t\u00a0\u202f]+/g, ' ').trim().replace(/^'(?=[=+\-@])/, '').slice(0, max || 600); }
    var ev = brut('event'), pk = brut('pick'), dom = txt(cellule(l, carte, 'home'), 80), ext = txt(cellule(l, carte, 'away'), 80);
    if (!ev && dom && ext) ev = dom + ' - ' + ext;
    var out = legsDits(l, carte, x, ev, pk, brut('market', 240));
    out.brut = cle(ev) + '>' + cle(pk || ev);
    return out;
  }
  function legsDits(l, carte, x, ev, pk, mk) {
    var spt = txt(cellule(l, carte, 'sport'), 240), cp = txt(cellule(l, carte, 'comp'), 480);
    // « Combiné 3 » d'un côté, le détail de l'autre.
    if (ev && pk && COMBI.test(cle(ev)) && !BK.Sports.sides(ev)) ev = '';
    else if (ev && pk && COMBI.test(cle(pk)) && !BK.Sports.sides(pk)) pk = '';
    var un = function (e, p, m, k, n) {
      function part(t) { var ts = t.split(' + '); return n > 1 && ts.length === n ? ts[k].trim() : t; }
      return { event: txt(e, 200), pick: txt(p, 200), market: txt(m, 120), sportTxt: part(spt).slice(0, 120), comp: (n > 1 && part(cp) === cp && cp.indexOf(' + ') !== -1 ? '' : part(cp)).slice(0, 120), odds: null, lu: null };
    };
    var seps = x.combi ? SEPARE_COMBI : SEPARE, i, E, P, M;
    if (ev && pk && cle(ev) !== cle(pk)) {
      // « A + B » dans chaque colonne : la k-ième partie de l'une va avec la k-ième de l'autre.
      for (i = 0; i < seps.length; i++) {
        E = ev.split(seps[i]).filter(plein); P = pk.split(seps[i]).filter(plein); M = mk.split(seps[i]);
        if (E.length > 1 && E.length === P.length) return E.map(function (e, k) { return un(e, P[k], M.length === E.length ? M[k] : '', k, E.length); });
      }
      return [un(ev, pk, mk, 0, 1)];
    }
    var t = ev || pk, sp = C.sportDe(spt, cp), connu = !sp || BK.Sports.LIST.indexOf(sp) !== -1;
    if (!t) return [];
    var seul = un(t, pk, mk, 0, 1);
    /** Le match d'un côté, le choix de l'autre, même quand aucun nom n'est connu. */
    function range(s, e) {
      var c = x.releve ? null : couper(e, sp);
      if (c) { s.event = txt(c.event, 200); s.pick = txt(c.pick, 200); s.comp = s.comp || txt(c.comp, 120); }
      return s;
    }
    if (!connu) return [range(seul, t)];
    // Tout dans une case : le lecteur d'intitulés dit s'il y a un pari ou plusieurs.
    var lu = relire(t, sp, x), coupe = !x.simple && morceaux(x.combi ? SEPARE_COMBI : SEPARE_MATCHS, true);
    // « Lens - Lille / Nice - Brest » : un match par morceau, même si le lecteur n'y voit qu'un pari.
    if (coupe && !(lu && lu.length > 1 && lu.length !== coupe.length && lu.length !== 2 * coupe.length)) return coupe;
    if (lu && !(x.simple && lu.length > 1)) {
      return lu.map(function (r, k) {
        var s = lu.length > 1 ? un(r.event || r.pick, r.pick, '', k, lu.length) : seul;
        s.lu = r;
        return s;
      });
    }
    return !x.simple && !couper(t, sp) && morceaux(seps, false) || [range(seul, t)];

    /** Les sélections d'une case coupée à ses séparateurs, ou null ; matchs : un match dans chaque morceau. */
    function morceaux(liste, matchs) {
      function deux(l, e, k) { if (k % 2) l.push(couper(l.pop() + '\n' + e, sp)); else l.push(e); return l; }
      for (var i = 0; i < liste.length; i++) {
        var E = t.split(liste[i]).filter(plein), D = matchs && E.length > 3 && E.length % 2 === 0 && !E.every(estMatch) ? E.reduce(deux, []) : [null];
        // « Knicks ML », « Knicks vs Heat », « Lakers ML », « Lakers vs Celtics » : le choix et son match, à la ligne.
        if (D.every(Boolean)) E = D.map(function (d) { return d.event + ' : ' + d.pick; });
        if (E.length < 2 || E.length > 30 || (matchs && !E.every(estMatch))) continue;
        var lus = E.map(function (e) { return relire(e, sp, x); });
        // Un morceau qui n'est ni un match ni un pari : ce n'est pas une liste de sélections.
        if (!E.every(function (e, k) { return (lus[k] && lus[k].length === 1) || BK.Sports.sides(e); })) continue;
        return E.map(function (e, k) { var s = un(e, '', '', k, E.length); s.lu = lus[k] && lus[k].length === 1 ? lus[k][0] : null; return s.lu ? s : range(s, e); });
      }
      return null;
    }
  }
  /** La sélection telle que le site la range : un marché reconnu compte dans l'analyse par équipe, joueur, type de pari. */
  function selection(s, compBet, x) {
    var sp = C.sportDe(s.sportTxt, s.comp || compBet), camps = BK.Sports.sides(s.event), r = s.lu, mk = null;
    var sel = { event: s.event, pick: s.pick || s.event, market: s.market, odds: s.odds, sport: sp, comp: s.comp || compBet };
    function avecSport(y) {
      var k = camps && y && (s.pick || s.market) ? s.pick ? marche(s.market, s.pick, camps[0], camps[1], y) : marche('', s.market, camps[0], camps[1], y) : null;
      return k && BK.Titres && BK.Titres.partie(k, cle(s.event)) ? null : k;
    }
    if (!r) mk = avecSport(sp);
    if (!s.vide && !r && !mk && s.event && s.pick && s.pick !== s.event && (!sp || BK.Sports.LIST.indexOf(sp) !== -1)) {
      var m = VAINQUEUR.test(cle(s.market)) ? '' : s.market;
      r = x.lire(s.event + ' : ' + (m ? m + ' ' : '') + s.pick, sp);
      r = r && r.length === 1 ? r[0] : null;
      // Le match est écrit à part : lu autrement (« HT - Toulouse », « Atletico Mineiro » pris pour l'Atlético Madrid), il ne compte pas.
      if (r && camps && !BK.Titres.fidele(r.event, s.event, r.sport)) r = null;
      if (r && !r.mk) { sel.sport = sp || r.sport; r = null; }
    }
    if (mk) sel.mk = mk;
    else if (r) {
      sel.sport = sp || r.sport;
      if (r.comp && !sel.comp) sel.comp = r.comp;
      if (r.mk) { sel.mk = r.mk; sel.event = r.event; if (!s.market || r !== s.lu) sel.market = ''; }
      else { sel.event = r.event || sel.event; sel.pick = r.pick || sel.pick; sel.market = r.market || sel.market; }
      if (!sel.odds && r.odds) sel.odds = r.odds;
    }
    // Aucun indice sur le sport : celui choisi dans l'aperçu.
    if (!sel.sport) {
      sel.libre = true;
      if (x.sport) { sel.sport = x.sport; if (!sel.mk && (mk = avecSport(x.sport))) sel.mk = mk; }
    }
    return sel;
  }

  /** Ce que compte une colonne d'argent, vu sur les paris dont on connaît la cote et le résultat :
   *  'profit' (net, pertes en négatif), 'net' (gain net des seuls gagnés), 'retour' (mise comprise),
   *  'absolu' (la perte écrite sans son signe), 'possible' (écrit même quand c'est perdu). */
  function genreArgent(lignes, val, mise, ct, st, estGain) {
    var n = { neg: 0, ret: 0, net: 0, pot: 0, abs: 0, zero: 0, perdus: 0 };
    lignes.forEach(function (l) {
      var x = val(l), m = mise(l), c = ct(l), t = Math.max(0.02, m * 0.01);
      if (x == null || !(m > 0)) return;
      function vaut(a) { return Math.abs(x - a) <= t; }
      if (x < 0) n.neg++;
      else if (st(l) === 'lost') {
        n.perdus++;
        if (x === 0) n.zero++; else if (c && (vaut(m * c) || vaut(m * (c - 1)))) n.pot++; else if (vaut(m)) n.abs++;
      } else if (x > 0 && c) { if (vaut(m * c)) n.ret++; else if (vaut(m * (c - 1))) n.net++; }
    });
    var majorite = n.perdus / 2;
    var g = n.neg ? 'profit' : n.pot > majorite ? 'possible' : n.abs > majorite ? 'absolu' : estGain ? (n.net > n.ret ? 'net' : 'retour') : n.ret > n.net ? 'retour' : n.zero > majorite ? 'net' : 'profit';
    return { genre: g, retour: n.ret > n.net };
  }

  /**
   * lignes : lignes de données (sans l'en-tête) ; carte : {champ: colonne} ;
   * o : {entete, ordre: 'jm'|'mj', an: année de la date la plus récente quand
   * elles n'en ont pas, unite: {u, vaut}, vautDefaut (ou une fonction de l'unité), sport: celui des paris
   * qui n'en disent aucun, mots: {mot du fichier: statut} traduits à la main, existants: les paris déjà là (Map identifiant → pari ; ou un Set
   * d'identifiants, avec contenus: Map contenu → combien), premiere: n° de la 1re ligne,
   * releve: [] pour ne faire que la liste des intitulés à lire}.
   * → {paris: à ajouter, maj: ceux du site qui prennent leur résultat [{id, patch}], lus: tous,
   * erreurs: [{ligne, raison}], ecarts, deja, deduits, ordre…}
   */
  function convertir(lignes, carte, o) {
    o = o || {};
    var tete = o.entete || [], livres = U.books(BK.Store.state.settings);
    function col(k) { return carte[k] == null ? [] : lignes.map(function (l) { return cellule(l, carte, k); }); }
    var us = C.americaines(col('odds')), usF = C.americaines(col('closing'));
    function ct(l) { return C.cote(cellule(l, carte, 'odds'), us); }
    var ordre = o.ordre || C.ordreDates(col('date').concat(col('fin')));
    var lireStatut = C.lecteurStatut(col('status'), carte.status == null ? '' : tete[carte.status]), mots = o.mots || {};
    // Deux colonnes à cocher, « Gagné | Perdu » : ni l'une ni l'autre, c'est en cours.
    var croix = carte.perte != null && C.cochee(col('perte')), gagneCoche = croix && C.cochee(col('status'));
    function st(l) {
      var v = cellule(l, carte, 'status');
      if (croix && C.oui(cellule(l, carte, 'perte'))) return 'lost';
      return gagneCoche ? (C.oui(v) ? 'won' : null) : mots[cle(v)] || lireStatut(v);
    }
    var suivis = col('status').filter(plein).length >= lignes.length * 0.6;   // la colonne est tenue : une case vide, c'est « en cours »
    var un = unites(lignes, carte, tete, ct, o.unite, o.vautDefaut);
    if (croix) un.f.perte = 0;
    function mt(l, k) { var f = un.f[k], n = f ? C.montant(cellule(l, carte, k)) : null; return n == null || f === 1 ? n : +(n * f).toFixed(2); }
    function mis(l) { return mt(l, 'stake'); }
    var gP = genreArgent(lignes, function (l) { return mt(l, 'profit'); }, mis, ct, st, false), gG = genreArgent(lignes, function (l) { return mt(l, 'payout'); }, mis, ct, st, true);
    var gX = genreArgent(lignes, function (l) { return mt(l, 'possible'); }, mis, ct, function () { return null; }, true);
    if (!gX.retour && carte.possible != null) gX.retour = !/\b(?:profit|benefice|to win|net|gain possible)\b/.test(cle(tete[carte.possible])) && col('possible').length > 0 && !lignes.some(function (l) { var x = mt(l, 'possible'), m = mis(l); return x != null && m > 0 && x < m; });
    /** {pr: profit net, g: retour} qu'une colonne dit d'un pari, selon son genre. */
    function dit(x, genre, s, mise) {
      if (x == null) return {};
      if (genre.genre === 'profit') return { pr: x };
      if (genre.genre === 'absolu') return { pr: s === 'lost' && x > 0 ? -x : x };
      if (genre.genre === 'net') return x > 0 ? { pr: x } : s ? {} : { pr: -mise };
      if (genre.genre === 'retour') return { g: x };
      return s === 'won' || s === 'halfwon' ? genre.retour ? { g: x } : { pr: x } : {};
    }
    function lire1(t, sp) { if (o.releve) { o.releve.push([t, sp]); return null; } return BK.Titres ? BK.Titres.lire(t, sp) : null; }
    function lire(t, sp) { return lire1(t, sp) || (!sp && o.sport ? lire1(t, o.sport) : null); }

    var gr = grouper(lignes, carte, tete, ct);
    var r = { paris: [], maj: [], erreurs: [], ecarts: [], deja: 0, deduits: 0, ajustes: 0, reprises: 0, sansSport: 0, sansNom: 0, passees: gr.passees, sansAn: 0, an: null, inconnus: {}, ordre: ordre, unites: un, lus: [], fichier: { n: 0, profit: 0, site: 0 }, depart: null };
    // Dates sans année : retrouvées dans l'ordre du fichier.
    var jours = gr.groupes.map(function (g) { return C.quand(g[0].j, ordre, g[0].l.an); });
    var ans = C.annees(jours.map(function (q) { return q && q.jm ? q.jm : null; }), o.an);
    jours = jours.map(function (q, i) {
      if (!q || !q.jm) return q;
      r.sansAn++;
      if (r.an == null || ans[i] > r.an) r.an = ans[i];
      return C.quand(gr.groupes[i][0].j, ordre, ans[i]);
    });
    var echelle = col('conf').reduce(function (a, v) { return Math.max(a, C.nombre(v) || 0); }, 0), surUn = !col('proba').some(function (v) { return C.nombre(v) > 1; });
    // « Réglé le » : un match fini après minuit reste au jour du pari.
    var regle = carte.fin != null && /\b(?:regle|reglement|settled?|settlement|graded|closed|resultat|fin)\b/.test(cle(tete[carte.fin]));
    var vus = {}, sens = 0, avant = '', infos = [];

    gr.groupes.forEach(function (g, ig) {
      var x0 = g[0], l0 = x0.l, num = l0.n || (o.premiere || 2) + x0.n, ou = { ligne: num };
      if (l0.f) ou.feuille = l0.f;
      function note(liste, raison) { liste.push(Object.assign({ raison: raison }, ou)); }
      function err(raison) { note(r.erreurs, raison); }
      var q = jours[ig], d = q && q.jour, brutMise = cellule(l0, carte, 'stake');
      if (!d) return err(plein(x0.j) ? 'date illisible (« ' + txt(x0.j, 30) + ' »)' : 'pas de date');
      var type = C.typeDe(cellule(l0, carte, 'type')), mise = mis(l0), free = C.oui(cellule(l0, carte, 'freebet')) || /\bfree ?bet\b/i.test(brutMise + ' ' + cellule(l0, carte, 'type'));
      // Freebet noté avec une mise de 0 : retrouvée par son gain.
      if (mise === 0 && mt(l0, 'profit') > 0 && ct(l0)) { free = true; mise = +(mt(l0, 'profit') / (ct(l0) - 1)).toFixed(2); }
      if (!(mise > 0)) return err(!plein(brutMise) ? 'pas de mise' : mise === 0 ? 'mise à 0' : 'mise illisible (« ' + txt(brutMise, 20) + ' »)');
      var compBet = txt(cellule(l0, carte, 'comp'), 240);
      if (compBet.indexOf(' + ') !== -1) compBet = '';   // une compétition par ligne du combiné
      compBet = compBet.slice(0, 120);

      // Le combiné sur sa ligne, ses sélections dessous : la première ligne n'en est pas une.
      var chapeau = g.length > 1 && g.combi && !BK.Sports.sides(txt(cellule(l0, carte, 'event') || cellule(l0, carte, 'pick'))), lg = chapeau ? g.slice(1) : g, legs = [], ecrit = [];
      lg.forEach(function (x) {
        var ls = legsDe(x.l, carte, { lire: lire, releve: !!o.releve, simple: type === 'simple' && g.length === 1, combi: type === 'combine' || type === 'systeme' });
        ecrit.push(ls.brut);
        if (lg.length > 1 && ls.length > 1) ls = ls.slice(0, 1);
        ls.forEach(function (s) { if (lg.length > 1) s.odds = ct(x.l); legs.push(s); });
      });
      // Un suivi sans le nom des matchs : l'argent, la cote et le sport comptent quand même.
      if (!legs.some(function (s) { return s.event || s.pick; })) {
        r.sansNom++;
        legs = [{ event: 'Match non précisé', pick: txt(cellule(l0, carte, 'market'), 120) || 'Pari', market: '', sportTxt: txt(cellule(l0, carte, 'sport'), 120), comp: '', odds: null, lu: null, vide: true }];
      }
      var coteTot = chapeau || lg.length < 2 ? ct(l0) : null;
      if (lg.length > 1) {
        var cs = legs.map(function (s) { return s.odds; }), prod = cs.every(function (x) { return x > 1; }) ? +cs.reduce(function (a, x) { return a * x; }, 1).toFixed(3) : null;
        var egales = prod && cs.every(function (x) { return x === cs[0]; }), p0 = mt(l0, 'profit') || (mt(l0, 'payout') || 0) - mise;
        // La même cote répétée sur chaque ligne : celle du ticket.
        if (egales && (cs.length > 2 || Math.abs(p0 - mise * (cs[0] - 1)) <= mise * 0.01)) { coteTot = coteTot || cs[0]; legs.forEach(function (s) { s.odds = null; }); }
        else if (prod) coteTot = coteTot || prod;
        // Cote sur la seule première ligne du ticket : c'est la cote totale.
        else if (!coteTot && cs[0] > 1 && cs.slice(1).every(function (x) { return !x; })) { coteTot = cs[0]; legs.forEach(function (s) { s.odds = null; }); }
      } else if (legs.length > 1) legs.forEach(function (s) { if (s.lu) s.odds = s.lu.odds || null; });

      // Montants du ticket : écrits sur sa première ligne, ou répétés sur chacune.
      function premier(k) { for (var i = 0; i < g.length; i++) { var n = mt(g[i].l, k); if (n != null) return n; } return null; }
      // Statut : le même sur toutes les lignes = celui du ticket ; des statuts
      // différents = un par sélection (le combiné est réglé comme sur le site).
      var sts = lg.map(function (x) { return st(x.l); }), connus = sts.filter(Boolean), stTxt = chapeau ? st(l0) : connus.length && connus.every(function (s) { return s === connus[0]; }) ? connus[0] : null;
      var parLigne = lg.length > 1 && connus.length > 0 && !(stTxt && !chapeau), agg = null;
      if (parLigne) {
        legs.forEach(function (s, k) { s.result = sts[k] || 'pending'; });
        if (!stTxt) agg = BK.Settle.aggregate({ betType: 'combine' }, legs.map(function (s) { return { result: s.result, odds: s.odds }; }));
        if (agg) stTxt = agg.status;
      }
      var mot = gagneCoche ? '' : txt(cellule(l0, carte, 'status'), 40);
      var a = dit(premier('profit'), gP, stTxt, mise), b2 = a.pr == null && a.g == null ? dit(premier('payout'), gG, stTxt, mise) : {};
      var pr = a.pr, gain = a.g != null ? a.g : b2.g, cash = premier('cash'), cb = premier('cashback'), poss = premier('possible');
      if (pr == null) pr = b2.pr;
      if (pr == null) pr = null;
      if (gain == null) gain = null;
      // Case du statut vide dans une colonne bien tenue, ou profit pas encore écrit : un gain annoncé n'est pas un gain.
      if (!stTxt && !mot && gain != null && (suivis || (carte.profit != null && a.pr == null && !gain))) gain = null;
      if (!stTxt && !mot && suivis && pr === 0) pr = null;
      // « Gagné | Perdu » : la perte a sa colonne.
      var perte = premier('perte');
      if (perte && !(pr > 0) && !(gain > 0)) { pr = -Math.abs(perte); gain = null; }
      // Le profit de l'export de ce site compte déjà le cashback : on le retire pour lire le résultat du pari.
      if (cb > 0 && pr != null) pr = +(pr - cb).toFixed(2);
      if (!stTxt && C.oui(cellule(l0, carte, 'cash')) && cash == null) stTxt = 'cashout';
      if (!coteTot && poss > 0) coteTot = +((gX.retour ? poss / mise : 1 + poss / mise)).toFixed(3);
      if (!(coteTot > 1)) coteTot = null;
      var is = issue({ statut: stTxt, mise: mise, cote: coteTot, profit: pr, gain: gain, cash: cash, freebet: free });
      // Un mot qui n'est pas compris, et rien d'autre pour dire le résultat : à traduire dans l'aperçu.
      if (!stTxt && mot && is.statut === 'pending') r.inconnus[mot] = (r.inconnus[mot] || 0) + 1;
      if (!is.cote && (is.statut === 'pending' || is.statut === 'won' || is.statut === 'halfwon')) return err('pas de cote');
      if (is.statut === 'cashout' && !(is.cash >= 0)) return err('cash-out sans montant');
      if (is.deduit) r.deduits++;
      if (is.ecart) note(r.ecarts, is.ecart);
      if (is.reglee && !is.arrondi) r.ajustes++;
      if (x0.reprise) r.reprises++;

      var bk = C.bookDe(txt(cellule(l0, carte, 'book'), 40), livres), f = C.quand(cellule(l0, carte, 'fin'), ordre, +d.slice(0, 4)), fin = f && f.jour && f.jour > d && !(regle && U.dayDiff(d, f.jour) < 2) ? f.jour : d;
      var sels = legs.map(function (s) {
        var sel = selection(s, compBet, { lire: lire, sport: o.sport });
        if (legs.length === 1) { sel.odds = is.cote; if (['won', 'lost', 'void', 'halfwon', 'halflost'].indexOf(is.statut) !== -1) sel.result = is.statut; }
        else if (parLigne) sel.result = s.result;
        else if (is.statut === 'won' || is.statut === 'void') sel.result = is.statut;
        return sel;
      });
      if (sels.some(function (s) { return s.libre; })) r.sansSport++;
      sels.forEach(function (s) { delete s.libre; });
      var ferme = is.statut !== 'pending', cf = C.nombre(String(cellule(l0, carte, 'conf')).replace(/\s*\/\s*(?:5|10|100)\s*$/, '')) || (String(cellule(l0, carte, 'conf')).match(/[★⭐]/g) || []).length || null, pb = C.nombre(cellule(l0, carte, 'proba'));
      var bet = {
        betDate: d, eventDate: fin, bookmaker: bk || 'Autre', stake: mise, totalOdds: is.cote,
        betType: type || (sels.length > 1 ? 'combine' : 'simple'),
        status: is.statut, settledAt: ferme ? fin + 'T21:00:00.000Z' : null,
        cashoutAmount: is.statut === 'cashout' ? is.cash : null,
        settledOdds: !ferme ? null : is.reglee ? +is.reglee.toFixed(6) : agg && agg.odds && is.statut === 'won' ? agg.odds : null,
        closingOdds: C.cote(cellule(l0, carte, 'closing'), usF),
        isLive: C.oui(cellule(l0, carte, 'live')), isFreebet: !!is.freebet, isBoost: C.oui(cellule(l0, carte, 'boost')),
        tipster: txt(cellule(l0, carte, 'tipster'), 60) || undefined, notes: String(cellule(l0, carte, 'notes')).trim().replace(/^'(?=[=+\-@])/, '').slice(0, 2000),
        source: 'import', manualLock: ferme, selections: sels,
        tags: txt(cellule(l0, carte, 'tags'), 300).split(/[,;|]/), cashback: cb > 0 ? cb : null,
        confidence: cf && +(cf / (echelle > 10 ? 20 : echelle > 5 ? 2 : 1)).toFixed(2), estimatedProb: pb && surUn ? +(pb * 100).toFixed(2) : pb
      };
      // Identifiant tiré de ce qui est ÉCRIT dans le fichier : le même pari importé deux
      // fois reste un seul pari, même si ce site a appris entre-temps à mieux le lire.
      var ticket = gr.compteur ? '' : txt(cellule(l0, carte, 'ticket'), 60);
      var empreinte = [d, ecrit.join('|'), is.cote, C.montant(brutMise), cle(bk), ticket].join('#');
      vus[empreinte] = (vus[empreinte] || 0) + 1;
      bet.id = 'imp-' + U.hash(empreinte + '#' + vus[empreinte]);

      // Le compte du fichier, à comparer avec celui du site.
      var dit0 = pr != null ? pr : gain != null && ferme ? gain - (is.freebet ? 0 : mise) : null;
      if (ferme && dit0 != null) { r.fichier.n++; r.fichier.profit += dit0 + (cb > 0 ? cb : 0); r.fichier.site += gagne(bet); }
      r.lus.push(bet);
      if (avant && d !== avant) sens += d > avant ? 1 : -1;
      avant = d;
      infos.push({ bet: bet, heure: q.heure, solde: mt0(l0, 'solde') });
    });
    function mt0(l, k) { return carte[k] == null ? null : C.montant(cellule(l, carte, k)); }

    // Dans une même journée, l'ordre du fichier est gardé (l'heure, quand elle est écrite).
    var parJour = {};
    infos.forEach(function (x, i) { x.i = sens < 0 ? -i : i; if (x.bet.settledAt) (parJour[x.bet.eventDate] || (parJour[x.bet.eventDate] = [])).push(x); });
    Object.keys(parJour).forEach(function (j) {
      if (parJour[j].length < 2) return;
      parJour[j].sort(function (a, b) { return a.heure && b.heure && a.heure !== b.heure ? (a.heure < b.heure ? -1 : 1) : a.i - b.i; })
        .forEach(function (x, k) { x.bet.settledAt = j + 'T21:' + new Date(Math.min(3599, k) * 1000).toISOString().slice(14, 19) + '.000Z'; });
    });
    trier(r, o);
    r.depart = depart(infos, sens);
    r.fichier.profit = +r.fichier.profit.toFixed(2); r.fichier.site = +r.fichier.site.toFixed(2);
    return r;
  }
  /** Les paris lus : à ajouter, déjà là, ou en cours ici et réglés dans le fichier. Le même pari se
   *  reconnaît à son identifiant (fichier déjà importé) ou à son contenu (export de ce site) ;
   *  chaque pari du site n'en écarte qu'un, ceux reconnus à leur identifiant d'abord. */
  function trier(r, o) {
    var la = o.existants || new Map(), fiches = !!la.get, par = new Map(), vus = {};
    if (o.contenus) o.contenus.forEach(function (n, k) { par.set(k, new Array(n).fill(null)); });
    else if (fiches) la.forEach(function (b) { var k = cleContenu(b); if (!par.has(k)) par.set(k, []); par.get(k).push(b); });
    function sortir(b, lui) {
      var l = par.get(cleContenu(b));
      if (!lui && !(l && l.length)) l = par.get(cleContenu(BK.Store.normalizeBet(b)));
      if (!l || !l.length) return undefined;
      return l.splice(lui ? Math.max(0, l.indexOf(b)) : 0, 1)[0];
    }
    function present(b, x) {
      if (x && x.status === 'pending' && b.status !== 'pending') r.maj.push({ id: x.id, patch: resultat(b, x) }); else r.deja++;
    }
    r.lus.forEach(function (b) {
      if (!la.has(b.id)) return;
      var x = fiches ? la.get(b.id) : null;
      vus[b.id] = 1;
      sortir(x || b, x);
      present(b, x);
    });
    r.lus.forEach(function (b) {
      if (vus[b.id]) return;
      var x = par.size ? sortir(b) : undefined;
      if (x === undefined) r.paris.push(b); else present(b, x);
    });
  }
  /** Ce que le fichier apprend sur un pari noté ici, encore en cours : son résultat, rien d'autre. */
  function resultat(b, x) {
    var p = { status: b.status, settledAt: b.settledAt, settledOdds: b.settledOdds, cashoutAmount: b.cashoutAmount, cashback: b.cashback || x.cashback, manualLock: true };
    if (b.selections.length === x.selections.length) p.selections = x.selections.map(function (s, i) { return Object.assign({}, s, { result: b.selections[i].result || s.result }); });
    return p;
  }

  /** La bankroll d'avant le premier pari, d'après une colonne « Bankroll » qui suit les paris un à un ; sinon null. */
  function depart(infos, sens) {
    var l = infos.filter(function (x) { return x.solde != null && x.bet.settledAt; }), n = 0, apres = 0, avant = 0;
    if (l.length < 3) return null;
    if (sens < 0) l.reverse();
    for (var i = 1; i < l.length; i++) {
      var e = l[i].solde - l[i - 1].solde;
      n++;
      if (Math.abs(e - gagne(l[i].bet)) < 0.02) apres++;
      if (Math.abs(e - gagne(l[i - 1].bet)) < 0.02) avant++;
    }
    var d = apres >= n * 0.7 ? l[0].solde - gagne(l[0].bet) : avant >= n * 0.7 ? l[0].solde : null;
    return d > 0 ? +d.toFixed(2) : null;
  }

  /* ── Les tableaux d'un ou de plusieurs fichiers ───────────────────────── */
  /** L'année qu'annonce un nom (« Paris 2025 »), sauf si c'est le jour d'un export (« export-2026-12-28 »). */
  function anDe(nom) {
    var m = /(?:^|\D)(20[0-4]\d)(?!\d|[-_. ]?(?:0\d|1[0-2])(?!\d)|[-_. ]?(?:0\d|1[0-2])[-_. ]?[0-3]\d)/.exec(String(nom || ''));
    return m ? +m[1] : null;
  }
  /** Ce qu'il manque pour faire des paris : 'date', 'stake', 'odds' (sauf si un gain la dit). */
  function manque(carte) {
    var l = ['date', 'stake'].filter(function (k) { return carte[k] == null; });
    if (['odds', 'possible', 'profit', 'payout'].every(function (k) { return carte[k] == null; })) l.push('odds');
    return l;
  }
  /**
   * sources : [{nom, feuilles}] (js/tableau.js) → les tableaux à proposer, le plus
   * prometteur d'abord : [{nom, entete, donnees, h, carte, pret, dans}]. Des feuilles aux
   * mêmes colonnes (un onglet par mois, un fichier par année) sont réunies ;
   * dans : les noms de celles qu'un tableau contient.
   */
  function tableaux(sources) {
    var l = [], par = {};
    sources.forEach(function (s, i) {
      s.feuilles.forEach(function (f) {
        var x = C.reconnaitre(f.lignes), nom = s.feuilles.length > 1 ? (sources.length > 1 ? s.nom + ' · ' : '') + f.nom : s.nom, an = anDe(f.nom) || anDe(s.nom);
        if (!x.donnees.length) return;
        x.nom = nom; x.dans = [nom]; x.fichier = i;
        x.pret = !manque(x.carte).length;
        x.donnees.forEach(function (y) { y.f = nom; y.an = an; });
        x.signe = x.entete.map(cle).join('|').replace(/\|+$/, '') + '#' + Object.keys(x.carte).sort().map(function (k) { return k + x.carte[k]; });
        l.push(x);
        if (x.pret) (par['_' + x.signe] || (par['_' + x.signe] = [])).push(x);
      });
    });
    Object.keys(par).forEach(function (k) {
      var g = par[k];
      if (g.length < 2) { g.forEach(function (x) { x.donnees.forEach(function (y) { delete y.f; }); }); return; }
      var fichiers = g.every(function (x) { return x.fichier !== g[0].fichier || x === g[0]; });
      l.push({ nom: (g.length === l.length ? (fichiers ? 'Les ' : 'Toutes les ') : '') + g.length + (fichiers ? ' fichiers' : ' feuilles') + (g.length === l.length ? '' : ' réunies'), h: g[0].h, entete: g[0].entete, carte: g[0].carte, pret: true,
        donnees: [].concat.apply([], g.map(function (x) { return x.donnees; })), dans: g.map(function (x) { return x.nom; }) });
    });
    return l.sort(function (a, b) { return b.pret - a.pret || (a.pret ? b.donnees.length - a.donnees.length : C.noteCarte(b.carte) - C.noteCarte(a.carte)); });
  }

  BK.Import = {
    convertir: convertir, tableaux: tableaux, manque: manque, cleContenu: cleContenu, cellule: cellule, marche: marche,
    // Le détail, chez les deux fichiers dont c'est le métier.
    decoder: T.decoder, lireCSV: T.lireCSV, lire: T.lire, carteDe: C.carteDe, ajuster: C.ajuster, entete: C.entete,
    nombre: C.nombre, cote: C.cote, date: C.date, statut: C.statut, lettres: C.lettres, sportDe: C.sportDe, CHAMPS: C.CHAMPS
  };
})(window.BK = window.BK || {});
