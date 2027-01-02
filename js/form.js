/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — ticket / formulaire de pari (BK.Form)

   Un seul composant pour tous les cas : ticket construit depuis le programme
   MatchUp, ticket lu sur une capture, saisie à la main, édition d'un pari.
   Une ligne RELIÉE à un match MatchUp porte un marché structuré (réglage
   automatique) et le contexte du match. Une ligne SAISIE choisit son sport
   (js/sports.js) puis un marché guidé (1N2, buts, handicap…) : elle se règle
   ensuite d'un geste en tapant le score ; « Autre marché » garde le texte.
   Sports d'équipe : le pari porte sur le match ou sur un joueur (buteur,
   points d'un basketteur…), avec le nom du joueur.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, M = BK.Markets, SP = BK.Sports, P = BK.Precis;
  /** Icône décorative du jeu de symboles d'index.html. */
  function ico(n) { return '<svg class="i" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
  var esc = U.esc;
  var PREFS = 'bk_prefs_v2';

  /** Dernier sport saisi sur cet appareil : proposé par défaut à la ligne suivante. */
  function lastSport() {
    try { var p = JSON.parse(localStorage.getItem(PREFS) || '{}'); return SP.canon(p.sport) || null; } catch (_) { return null; }
  }
  function rememberSport(sport) {
    var c = SP.canon(sport);
    if (!c || c === SP.MULTI) return;
    try { var p = JSON.parse(localStorage.getItem(PREFS) || '{}'); p.sport = c; localStorage.setItem(PREFS, JSON.stringify(p)); } catch (_) { /* navigation privée */ }
  }

  function opt(v, label, sel) { return '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function short(name) { var t = String(name || '').trim().split(/\s+/); return t.length > 1 ? t.slice(1).join(' ') : name; }
  function idx(side) { return side === 'B' ? 1 : 0; }
  function at(arr, side) { return arr && arr[idx(side)] != null ? arr[idx(side)] : null; }

  /** Ligne de ticket depuis une carte du programme : vainqueur, cote MatchUp. */
  function legFromCard(card, side) {
    return { mu: BK.MU.snapshot(card), mk: { type: 'winner', side: side }, odds: at(card.odds, side), result: 'pending' };
  }

  var WD = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  function when(mu) {
    if (!mu || !mu.day) return '';
    var d = new Date(mu.day + 'T12:00:00Z');
    var n = U.dayDiff(U.today(), mu.day), label = n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : n === -1 ? 'hier' : WD[d.getUTCDay()] + ' ' + U.fdate(mu.day);
    return label + (mu.time ? ' ' + mu.time : '');
  }

  /** Le contexte MatchUp de la ligne, vu du côté joué. */
  function contextChips(sel) {
    var mu = sel.mu, mk = sel.mk || {};
    if (!mu) return '';
    // Carte réduite (sans abonnement) : rien à afficher, et on ne fait pas
    // comme si le match n'avait ni value ni style : on dit que c'est réservé.
    if (mu.full === false) return '<span class="chip c-lock">' + ico('lock') + ' Cote et analyse MatchUp : réservées aux abonnés</span>';
    var side = BK.Stats.side(sel), chips = [];
    var name = side ? short(side === 'A' ? mu.pa : mu.pb) : null;
    if (mu.signal && mu.valueSide) {
      var vName = short(mu.valueSide === 'A' ? mu.pa : mu.pb);
      var lbl = mu.signal === 'STRONG_VALUE' ? 'Value forte' : 'Value modérée';
      if (side && side === mu.valueSide) chips.push('<span class="chip c-val">💎 ' + lbl + ' MatchUp sur ' + esc(vName) + '</span>');
      else if (side) chips.push('<span class="chip c-warn">La value MatchUp est sur ' + esc(vName) + '</span>');
      else chips.push('<span class="chip c-val">💎 ' + lbl + ' sur ' + esc(vName) + '</span>');
    }
    if (side) {
      var p = at(mu.pMkt, side);
      if (p != null) chips.push('<span class="chip">' + (p >= 0.5 ? 'Favori' : 'Outsider') + ' du marché · ' + Math.round(p * 100) + ' %</span>');
      var vs = at(mu.vsStyle, side);
      if (vs && vs.m >= 5 && vs.wr != null) {
        var w = Math.round(vs.wr * 100);
        chips.push('<span class="chip ' + (w >= 60 ? 'c-pos' : w < 45 ? 'c-neg' : '') + '">' + esc(name) + ' : ' + w + ' % face à ce style (' + vs.m + ' m.)</span>');
      }
      var e = at(mu.styleEdge, side);
      if (e != null && Math.abs(e) >= 0.02) chips.push('<span class="chip ' + (e > 0 ? 'c-pos' : 'c-neg') + '">Matrice des styles : ' + (e > 0 ? '+' : '−') + U.fr(Math.abs(e) * 100) + ' pts</span>');
      var pm = at(mu.pModel, side), o = U.num(sel.odds);
      if (mk.type === 'winner' && pm != null && o > 1) {
        var ev = (pm * o - 1) * 100;
        chips.push('<span class="chip ' + (ev >= 0 ? 'c-pos' : 'c-neg') + '" title="Estimation du modèle MatchUp à ta cote. Une aide à la décision, pas une promesse.">Proba MatchUp ' + Math.round(pm * 100) + ' % · espérance ' + U.pct(ev) + '</span>');
      }
      var mkt = at(mu.mkt, side);
      if (mk.type === 'winner' && mkt && o > 1) {
        var r = (o / mkt - 1) * 100;
        if (Math.abs(r) >= 1) chips.push('<span class="chip ' + (r > 0 ? 'c-pos' : 'c-neg') + '">Ta cote vs marché (' + U.odds(mkt) + ') : ' + U.pct(r) + '</span>');
      }
    }
    return chips.join('');
  }

  /* ── Le match en chiffres (relevés MatchUp gardés avec le pari) ─────── */
  function entier(v) { return U.fr(v, 0).replace(/\B(?=(\d{3})+$)/g, '\u00a0'); }
  function pc(v) { return Math.round(v * 100) + '\u00a0%'; }
  /** [ton joueur, l'autre] d'un relevé ; null s'il manque l'un des deux. Sans côté joué : dans l'ordre de l'affiche. */
  function deux(mu, k, side) {
    var p = mu[k], a = side === 'B' ? 1 : 0;
    return p && p[a] != null && p[1 - a] != null ? [p[a], p[1 - a]] : null;
  }
  /** Le lieu : « court rapide », « 1 230 m ». L'altitude ne compte qu'à partir de 500 m. */
  function lieuMu(mu) {
    return [mu.speed != null ? 'court ' + BK.MU.vitesseNom(mu.speed) : '', mu.alt >= 500 ? entier(mu.alt) + '\u00a0m d\'altitude' : ''].filter(Boolean);
  }
  /** En une ligne : le court, puis l'écart entre les deux joueurs, vu du côté joué. */
  function brefMu(mu, side) {
    if (!mu || mu.full === false) return [];
    var l = lieuMu(mu), e = deux(mu, 'elo', side), f = deux(mu, 'form', side), h = deux(mu, 'h2h', side);
    if (e) l.push('Elo ' + (side ? (e[0] >= e[1] ? '+' : '−') + entier(Math.abs(e[0] - e[1])) : entier(e[0]) + ' / ' + entier(e[1])));
    if (f) l.push('forme ' + pc(f[0]) + ' / ' + pc(f[1]));
    if (h && h[0] + h[1]) l.push('face-à-face ' + h[0] + '-' + h[1]);
    if (l[0]) l[0] = l[0].charAt(0).toUpperCase() + l[0].slice(1);
    return l;
  }
  /** La même ligne, prête à écrire : elle passe à la ligne entre deux relevés, jamais au milieu. */
  function brefHTML(mu, side) { return brefMu(mu, side).map(function (x) { return '<span class="mx-i">' + esc(x) + '</span>'; }).join(' · '); }
  var ELO_SUR = { Hard: 'Elo sur dur', Clay: 'Elo sur terre', Grass: 'Elo sur gazon' };
  /** Les deux joueurs face à face : Elo, forme, service, face-à-face, style. '' si rien n'a été relevé. */
  function ficheMu(sel) {
    var mu = sel.mu;
    if (!mu || mu.full === false) return '';
    function ligne(nom, k, dire, seuil) {
      var v = deux(mu, k);
      if (!v) return '';
      var d = v[0] - v[1];
      return '<tr><td class="' + (d >= seuil ? 'pos' : '') + '">' + dire(v[0]) + '</td><th scope="row">' + nom + '</th><td class="' + (d <= -seuil ? 'pos' : '') + '">' + dire(v[1]) + '</td></tr>';
    }
    var h = mu.h2h, s = mu.arch, corps = ligne(ELO_SUR[mu.surface] || 'Elo', 'elo', entier, 1) + ligne('Forme', 'form', pc, 0.01) + ligne('Service', 'srv', function (v) { return entier(v) + '<small>/100</small>'; }, 1) +
      (h && !(h[0] + h[1]) ? '<tr><td colspan="3" class="mx-n">Première rencontre</td></tr>' : ligne('Face-à-face', 'h2h', entier, 1)) +
      (s && s[0] && s[1] ? '<tr class="mx-s"><td>' + esc(s[0]) + '</td><th scope="row">Style</th><td>' + esc(s[1]) + '</td></tr>' : '');
    if (!deux(mu, 'elo') && !deux(mu, 'form') && !deux(mu, 'srv')) return '';
    var lieu = [BK.MU.surfaceLabel(mu.surface, mu.indoor)].concat(mu.speed != null ? 'Court ' + BK.MU.vitesseNom(mu.speed) + ' (' + Math.round(mu.speed) + '/100)' : [], mu.alt != null ? (mu.alt >= 500 ? 'Altitude ' + entier(mu.alt) + '\u00a0m' : 'En plaine') : []).filter(Boolean);
    var cote = BK.Stats.side(sel);
    function camp(nom, c) { return '<th scope="col">' + esc(short(nom)) + (cote === c ? '<small>ton joueur</small>' : '') + '</th>'; }
    return '<div class="mx"><div class="mx-l">' + lieu.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</div>' +
      '<table><thead><tr>' + camp(mu.pa, 'A') + '<td></td>' + camp(mu.pb, 'B') + '</tr></thead><tbody>' + corps + '</tbody></table>' +
      (mu.passe ? '<p class="mx-p">Match ' + (mu.tard ? 'retrouvé' : 'noté') + ' après coup : l\'Elo est recalculé à la date du match, à quelques points près. La forme du jour et la value ne sont plus connues.</p>' : '') + '</div>';
  }
  var mxOuvert = false;   // « Le match en chiffres » : ouvert une fois, il le reste pour les tickets suivants
  function mxHTML(sel) {
    var t = ficheMu(sel);
    // Match déjà joué : ses deux joueurs se lisent à part (js/passes.js), la place est prête.
    if (sel.mu && BK.Passes.attendus(sel.mu)) return '<p class="mx-a">' + (sel.sansLire ? 'Styles, Elo et face-à-face pas encore lus : ils s\'ajouteront au pari tout seuls.' : '<span class="spin"></span> Styles, Elo et face-à-face des deux joueurs…') + '</p>';
    return t ? '<details class="more mx-d" data-c="' + BK.Stats.side(sel) + '"' + (mxOuvert ? ' open' : '') + '><summary>Le match en chiffres<em>' + brefHTML(sel.mu, BK.Stats.side(sel)) + '</em></summary>' + t + '</details>' : '';
  }

  /** Match déjà joué : ce que donne ce pari, {ton: 'ok' | 'warn' | '', html}. v : BK.Passes.verdict ;
   *  o : {statut (celui choisi pour le ticket), id (pari déjà enregistré), combi, bookmaker, isLive}. */
  function finiDit(v, mk, o) {
    var st = o.statut && o.statut !== 'pending' ? U.STATUS[o.statut] : null, sc = esc(v.score.replace(/ ?(?:ab\.|disq\.|forfait)$/, ''));
    var arrete = / ?(?:ab\.|disq\.|forfait)$/.test(v.score), fin = arrete ? esc(BK.Abandon.quoi(v.score)) : 'Match terminé, ' + sc;
    if (v.etat) {
      var regle = v.ab ? ' ' + esc(BK.Abandon.phrase(v.score, v.ab, o.bookmaker)) : '';
      // Un combiné perdu peut avoir des lignes gagnées ; gagné, il n'en a aucune perdue.
      if (st && o.statut !== 'cashout' && o.statut !== v.etat && (!o.combi || (o.statut === 'won' && v.etat === 'lost'))) {
        return { ton: 'warn', html: v.ab ? 'Tu as mis « ' + st[0] + ' ».' + regle + ' Vérifie ton ticket.' : 'Tu as mis « ' + st[0] + ' », mais MatchUp a noté ' + sc + ' : ' + v.dit + '. Vérifie ton ticket.' };
      }
      return { ton: v.etat === 'lost' ? '' : 'ok', html: (v.etat === 'lost' ? '' : '✓ ') + (v.ab ? v.dit.charAt(0).toUpperCase() + v.dit.slice(1) : fin + ' : ' + v.dit) + (st || o.id ? '' : ', réglé dès l\'enregistrement') + (v.ab ? '.' + regle : '') };
    }
    return { ton: st ? '' : 'warn', html: {
      ret: st ? fin : esc(BK.Abandon.attente(v, true)),
      data: 'Résultat pas sûr chez MatchUp' + (st ? '' : ' : tu le régleras à la main'),
      libre: fin + (st ? '' : '. Marché libre : tu le régleras à la main'),
      marche: fin + (st ? '' : '. Complète le marché pour le régler tout de suite'),
      serv: fin + (st ? '' : '. ' + (BK.Finaux.detaille() ? P.sansService(mk, true) + ' : s\'ils arrivent, il se réglera tout seul' : 'Tu le régleras d\'un geste (Gagné / Perdu)')),
      autant: fin + (st ? '' : ', autant des deux côtés : regarde ton ticket, tu le régleras d\'un geste')
    }[v.pourquoi] };
  }
  /** Marché écrit en toutes lettres : s'il est compris, la ligne d'état le redit avec les mots du site, puis ce qui se passera. */
  function compris(sel, camps, sport, suite) {
    var mk = M.relire(sel.market, sel.pick, camps, sport), d = mk && M.describe(mk, camps[0], camps[1], sport);
    return d ? suite(mk).replace(/^(<div class="leg-auto[^"]*">)/, function (x) { return x + 'Compris : <b>' + esc(d.market + ' · ' + d.pick) + '</b><br>'; }) : null;
  }
  /** Ligne d'état du règlement (recalculée à chaque saisie) : automatique pour tout compte connecté. texte : le marché écrit en toutes lettres. */
  function autoLine(mk, mu, o, texte) {
    var su = texte && mk && mk.type === 'other' && mu ? compris({ market: texte }, [mu.pa, mu.pb], 'Tennis', function (x) { return autoLine(x, mu, o); }) : null;
    if (su) return su;
    var auto = !!(BK.Caps && BK.Caps.autoSettle), v = BK.Passes.verdict(mu, mk, o), f = v && finiDit(v, mk, o || {});
    if (f) return '<div class="leg-auto ' + f.ton + '">' + f.html + '</div>';
    if (M.valid(mk) && P.service(mk)) return auto && BK.Finaux.detaille() ? '<div class="leg-auto ok">✓ Réglé automatiquement quelques heures après le match</div>' : '<div class="leg-auto">Tu le règles d\'un geste (Gagné / Perdu) après le match</div>';
    return M.valid(mk)
      ? (auto ? '<div class="leg-auto ok">✓ Réglé automatiquement au score final</div>'
        : '<div class="leg-auto">Tu le règles d\'un geste après le match <span class="dim">· automatique avec un <button type="button" class="lnk" data-act="compte">compte gratuit</button></span></div>')
      : mk && mk.type === 'other'
        ? '<div class="leg-auto">Marché libre : tu le régleras à la main (le score te sera rappelé)</div>'
        : '<div class="leg-auto warn">Complète le marché pour le réglage automatique</div>';
  }

  /* ── Ligne saisie (tous sports) ─────────────────────────────────────── */
  /** Exemples de marché libre, par famille de sport. */
  var LIBRE = {
    buts: ['But avant la 30e minute', 'Oui'], points: ['Première équipe à 20 points', 'Lakers'], sets: ['Premier à 5 manches', 'Oui'],
    tennis: ['Premier break', 'Sinner'], duel: ['Coups portés par Jones', 'Plus de 60,5']
  };
  /** Camps de la ligne : d'après l'événement saisi (un seul nom : le premier camp), sinon « Équipe 1 / 2 ». */
  function camps(sel, I) {
    var c = SP.sides(sel.event), un = String(sel.event || '').trim();
    return c || [un || I.side + ' 1', un ? 'L\'adversaire' : I.side + ' 2'];
  }
  /** Marché de départ d'une ligne saisie : le sien, « autre » si elle n'a que du texte. */
  function mkOf(sel, I) {
    if (sel.mk && M.NEEDS[sel.mk.type] && I.markets.indexOf(sel.mk.type) !== -1) return sel.mk;
    if (sel.mk && sel.mk.type === 'other') return sel.mk;
    if (sel.market || sel.pick) return { type: 'other' };
    return seedMk(I.markets[0], null, I.name);
  }
  /** Quelque chose est écrit sur cette ligne : elle est gardée (la ligne vide qui attend en bas du ticket ne l'est pas).
   *  « Dembélé buteur », sans son match ni sa cote, est un pari : le perdre ferait gagner le combiné sans lui. */
  function ecrite(s) {
    var mk = s.mk || {};
    return !!(s.mu || s.ev || s.event || s.pick || U.num(s.odds) || String(mk.player || '').trim() || String(mk.texte || '').trim() || U.num(mk.line) != null);
  }
  /** Marché vierge d'un type, en gardant le camp choisi si possible. */
  function seedMk(type, prev, sport) {
    var mk = { type: type }, need = M.NEEDS[type] || [];
    var side = prev && (prev.side === 'A' || prev.side === 'B') ? prev.side : 'A';
    if (need.indexOf('side') !== -1 || need.indexOf('side3') !== -1) mk.side = side;
    if (need.indexOf('ou') !== -1) mk.ou = 'over';
    if (need.indexOf('yes') !== -1) mk.yes = true;
    if (need.indexOf('dc') !== -1) mk.dc = '1X';
    if (need.indexOf('par') !== -1) mk.par = 'even';
    if (need.indexOf('mf') !== -1) mk.mf = side + side;
    if (need.indexOf('fin') !== -1) mk.fin = 'ko';
    if (type === 'set_score') mk.score = '2-0';
    // Le joueur reste d'un marché à l'autre (« Dembélé » buteur → passeur).
    if (need.indexOf('player') !== -1) mk.player = nomGarde(type, prev);
    if (need.indexOf('texte') !== -1) mk.texte = (prev && prev.texte) || '';
    return P.est(type) ? P.semer(mk, prev, sport) : mk;
  }
  /** Le marché d'une ligne, tel que ses champs le disent (get : la valeur d'un champ, null s'il n'est pas là ; s.mk : le marché d'avant). */
  function lireMk(type, get, s) {
    var mk = { type: type }, need = M.NEEDS[type] || [], pv = s.mk || {}, x;
    function a(k) { return need.indexOf(k) !== -1; }
    if (a('side') || a('side3')) mk.side = get('side') || pv.side || 'A';
    if (a('ou')) mk.ou = get('ou') || pv.ou || 'over';
    if (a('line') || a('iline')) { x = U.num(get('line')); if (x != null) mk.line = x; }
    if (a('score')) mk.score = get('score') || pv.score || '2-0';
    if (a('gscore')) mk.score = String(get('gscore') || '').replace(/\s/g, '').replace(/[:–]/, '-');
    if (a('jscore')) mk.score = get('jscore') || '6-4';
    if (a('yes')) mk.yes = get('yes') !== '0';
    if (a('dc')) mk.dc = get('dc') || pv.dc || '1X';
    if (a('par')) mk.par = get('par') || pv.par || 'even';
    if (a('mf') || a('mf2')) mk.mf = lireMf(get, pv);
    if (a('fin')) mk.fin = get('fin') || pv.fin || 'ko';
    if (a('set')) mk.set = +get('set') || pv.set;
    if (a('n')) mk.n = +get('n') || pv.n;
    if (a('per') || a('per3')) mk.per = get('per') || pv.per;
    if (a('quoi')) mk.quoi = get('quoi') || pv.quoi;
    if (a('bornes') && (x = P.bornes(get('bornes') || ''))) { mk.min = type === 'margin' ? Math.max(1, x[0]) : x[0]; if (x[1] != null) mk.max = x[1]; }
    if (pv.assur && type === 'winner') mk.assur = true;            // « assurance abandon », lue sur le ticket
    lireJoueur(mk, s, get);
    return mk;
  }

  /* ── Pari sur un joueur (sports d'équipe) ───────────────────────────── */
  /** Le choix du marché : sur le match ou sur un joueur, puis lequel. types : [[type, libellé]…]. */
  function marcheHTML(types, mk, I) {
    var j = M.surJoueur(mk), l = I.joueurs ? types.filter(function (t) { return M.surJoueur(t[0]) === j; }) : types;
    return (I.joueurs ? '<div class="f wide sur"><span>Pari sur</span><div class="anav" role="group" aria-label="Pari sur">' + [['match', 'Le match'], ['joueur', 'Un joueur']].map(function (x) {
      return '<button type="button" data-act="leg-sur" data-v="' + x[0] + '" aria-pressed="' + ((x[0] === 'joueur') === j) + '">' + x[1] + '</button>';
    }).join('') + '</div></div>' : '') +
      '<label class="f wide"><span>Marché</span><select data-f="type">' + marchesOpts(l, mk.type, I.name) + '</select></label>';
  }
  /** Une longue liste de marchés se range par groupes (mi-temps, corners…) ; une courte reste d'un seul tenant. */
  function marchesOpts(l, cur, sport) {
    var g = [];
    l.forEach(function (t) {
      var n = M.surJoueur(t[0]) ? '' : M.groupe(t[0], sport), d = g[g.length - 1];
      if (!d || d.n !== n) g.push(d = { n: n, l: [] });
      d.l.push(opt(t[0], t[1], t[0] === cur));
    });
    var long = g.filter(function (x) { return x.n; }).length > 1;
    return g.map(function (x) { return long && x.n ? '<optgroup label="' + esc(x.n) + '">' + x.l.join('') + '</optgroup>' : x.l.join(''); }).join('');
  }
  /** Mi-temps / fin de match : les deux menus de la ligne, en « AX ». */
  function lireMf(get, avant) {
    var p = String(avant && avant.mf || 'AA');
    return (get('mf1') || p[0]) + (get('mf2') || p[1]);
  }
  /** Le nom du joueur, avec ceux que tu as déjà joués dans ce sport en suggestion ; deux cases pour un pari sur deux joueurs. */
  function joueurHTML(mk, I, ctx, i) {
    var id = ((ctx && ctx.fid) || 'f') + '-j' + (i || 0), noms = (ctx && ctx.joueurs && ctx.joueurs[I.name]) || [], J = I.joueurs || {}, deux = !!M.duo(mk);
    return (deux ? casesDeux(mk) : [mk.player || '']).map(function (n, k) {
      return '<label class="f jr"><span>Joueur' + (deux ? ' ' + (k + 1) : '') + '</span><input data-f="player' + (k ? k + 1 : '') + '" value="' + esc(n) + '" list="' + id + '" placeholder="' + esc((k ? J.ex2 : J.ex) || '') + '" maxlength="60" autocomplete="off" autocapitalize="words" spellcheck="false">' +
        (k ? '' : '<datalist id="' + id + '">' + noms.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>') + '</label>';
    }).join('');
  }
  /** Les deux cases d'un pari sur deux joueurs (« Yamal & Doué »), chacune à sa place même quand l'autre est vide. */
  function casesDeux(mk) {
    var l = M.joueurs(mk), t = String(mk.player || ''), k = t.indexOf('&');
    return l.length > 1 ? [l[0], l.slice(1).join(' & ')] : k === -1 ? [t.trim(), ''] : [t.slice(0, k).trim(), t.slice(k + 1).trim()];
  }
  /** Le nom gardé d'un marché à l'autre : les deux, ou le premier quand le nouveau n'en a qu'un. */
  function nomGarde(type, avant) { return !avant || !avant.player ? '' : M.duo(type) ? avant.player : M.joueurs(avant)[0] || ''; }
  /** Nom du joueur et texte du pari, tels qu'ils sont tapés dans la ligne. */
  function lireJoueur(mk, s, get) {
    var need = M.NEEDS[mk.type] || [], pv = s.mk || {}, v = get('player'), w = M.duo(mk) ? get('player2') : null, t = get('texte');
    if (need.indexOf('player') === -1) return;
    mk.player = v == null ? nomGarde(mk.type, pv) || s.joueur || '' : w && w.trim() ? v.trim() + ' & ' + w.trim() : v.trim();
    if (mk.player) s.joueur = M.joueurs(mk)[0];
    if (need.indexOf('texte') !== -1) mk.texte = t != null ? t.trim() : pv.texte || '';
  }
  /** Sous la ligne : ce qui manque, sinon comment le pari se règle. seul : sans rien faire (js/resultats.js). */
  function autoJoueur(mk, seul, plus) {
    var J = M.JOUEUR[mk.type], nom = M.nommes(mk);
    var manque = J.duo && !M.valid(mk) ? (M.joueurs(mk).length === 2 ? 'Écris deux joueurs différents' : 'Écris le nom des deux joueurs') : nom.length < 2 ? 'Écris le nom du joueur' : M.valid(mk) ? '' : J.unite ? 'Ajoute la ligne de ton ticket, par exemple ' + J.ex : 'Écris ton pari sur ' + nom;
    if (manque) return '<div class="leg-auto warn">' + esc(manque) + '</div>';
    if (J.unite && mk.line % 1 === 0) {
      return '<div class="leg-auto warn">' + esc(mk.line + ' tout rond : remboursé.' + (mk.ou === 'over' ? ' Si ton ticket dit « ' + mk.line + ' ou plus », écris ' + String(mk.line - 0.5).replace('.', ',') + '.' : '')) + '</div>';
    }
    if (seul) return '<div class="leg-auto ok">✓ Réglé automatiquement après le match, avec ' + (J.unite ? 'ses statistiques' : 'la feuille de match') + '</div>';
    return '<div class="leg-auto ok">✓ ' + esc('Se règle d\'un geste après le match : ' + (J.unite ? 'tu tapes son nombre de ' + J.unite[1] : J.oui ? 'tu dis si ' + nom + ' ' + J.oui : 'tu dis si c\'est passé')) + (plus || '') + '</div>';
  }
  function sportOptions(sport) {
    var list = SP.LIST.slice();
    if (list.indexOf(sport) === -1) list.push(sport);
    return list.map(function (n) { return opt(n, SP.icon(n) + ' ' + n, n === sport); }).join('');
  }
  function sideOpts(mk, A, B, nul) {
    return opt('A', A, mk.side === 'A') + (nul ? opt('X', nul, mk.side === 'X') : '') + opt('B', B, mk.side === 'B');
  }
  function dcOpts(mk, A, B) {
    return opt('1X', A + ' ou nul', mk.dc === '1X') + opt('12', A + ' ou ' + B, mk.dc === '12') + opt('X2', 'Nul ou ' + B, mk.dc === 'X2');
  }
  var EX_LIGNE = { corners: '9,5', cards: '4,5', rounds: '1,5' };
  /** Une ligne plausible pour une mi-temps : la moitié de celle du match. */
  function moitie(t) { var n = U.num(t) || 2.5; return String(Math.floor(n / 2) + 0.5).replace('.', ','); }
  /** La ligne donnée en exemple dans la case vide. */
  function exLigne(mk, I) {
    var J = M.JOUEUR[mk.type], tennis = I.kind === 'tennis';
    if (J) return (I.joueurs && I.joueurs.lignes[mk.type]) || J.ex;
    if (P.est(mk.type) || (tennis && mk.type === 'res_total')) return P.exemple(mk, I);
    if (mk.type === 'hcp3') return '-1';
    if (/hcp/.test(mk.type)) return tennis ? (mk.type === 'games_hcp' ? '-3,5' : '+1,5') : I.exHcp || '-1,5';
    if (tennis) return mk.type === 'sets_ou' ? '2,5' : '22,5';
    if (mk.type === 'team_total') return I.kind === 'points' && I.name !== 'Baseball' && I.name !== 'Autre' ? moitie(I.exTotal) : '1,5';
    return EX_LIGNE[mk.type] || (mk.type === 'ht_total' ? moitie(I.exTotal) : I.exTotal || '2,5');
  }
  function choix(f, nom, l, cur, classe) {
    return '<label class="f' + (classe ? ' ' + classe : '') + '"><span>' + esc(nom) + '</span><select data-f="' + f + '">' + l.map(function (x) { return opt(String(x[0]), x[1], x[0] === cur); }).join('') + '</select></label>';
  }
  /* Ce que veut dire « nul » dans un pari à trois issues, et la question posée. */
  var ISSUES = { first_team: ['Marque en premier', 'Aucun but'], last_team: ['Marque en dernier', 'Aucun but'], stat_most: ['En a le plus', 'Égalité'], serv_most: ['En a le plus', 'Égalité'], per_res: ['Pari', 'Égalité'] };
  var OUI = { tiebreak: 'Tie-break', set_tb: 'Tie-break', res_btts: 'Les deux marquent', dc_btts: 'Les deux marquent', btts_total: 'Les deux marquent' };
  /** Champs propres au marché (joueur, côté, sens, ligne, score…). */
  function mkFields(mk, I, A, B, ctx, i) {
    var need = M.NEEDS[mk.type] || [], h = need.indexOf('player') !== -1 ? joueurHTML(mk, I, ctx, i) : '', x = P.T[mk.type], parts;
    var lineVal = mk.line == null ? '' : String(mk.line).replace('.', ',');
    // D'abord le morceau du match dont on parle, puis le camp, puis le reste.
    if (need.indexOf('set') !== -1) h += choix('set', 'Set', (x.sets || [1, 2, 3, 4, 5]).map(function (n) { return [n, P.rangSet(n) + ' set']; }), mk.set);
    // Un seul morceau possible (« Résultat de la 2e mi-temps ») : le nom du marché le dit déjà.
    if (need.indexOf('per') !== -1 && (parts = P.morceaux(mk.type, I.name)).length > 1) h += choix('per', 'Partie du match', parts.map(function (p) { return [p, P.cap(P.PER[p][0])]; }), mk.per);
    if (need.indexOf('per3') !== -1) h += choix('per', 'Le plus de ' + I.unit[1], [['h1', '1re mi-temps'], ['h2', '2e mi-temps'], ['eg', 'Autant dans les deux']], mk.per);
    if (need.indexOf('quoi') !== -1) h += choix('quoi', 'Quoi', x.quoi.map(function (q) { return [q, P.cap(P.QUOI[q][1])]; }), mk.quoi);
    if (need.indexOf('side') !== -1) h += '<label class="f"><span>' + esc(I.side) + '</span><select data-f="side">' + sideOpts(mk, A, B, '') + '</select></label>';
    if (need.indexOf('side3') !== -1) {
      // Pas de nul au tennis (sauf autant d'aces), dans un set, ni avec le vainqueur d'un match de basket.
      var iss = ISSUES[mk.type] || ['Pari', 'Match nul'], sansNul = mk.side !== 'X' && !P.service(mk) && (I.kind === 'sets' || I.kind === 'tennis' || (mk.type === 'res_total' && !I.draw));
      h += '<label class="f"><span>' + iss[0] + '</span><select data-f="side">' + sideOpts(mk, A, B, sansNul ? '' : iss[1]) + '</select></label>';
    }
    if (need.indexOf('mf') !== -1 || need.indexOf('mf2') !== -1) {
      h += (need.indexOf('mf') !== -1 ? [['mf1', 'À la mi-temps', 0], ['mf2', 'À la fin', 1]] : [['mf1', 'Gagne le 1er set', 0], ['mf2', 'Gagne le match', 1]]).map(function (y) {
        return '<label class="f"><span>' + y[1] + '</span><select data-f="' + y[0] + '">' + sideOpts({ side: String(mk.mf || 'AA')[y[2]] }, A, B, need.indexOf('mf') !== -1 ? 'Match nul' : '') + '</select></label>';
      }).join('');
    }
    if (need.indexOf('n') !== -1) h += choix('n', x.multi ? 'Nombre de matchs' : x.n[0] !== 1 ? 'Nombre de sets' : 'Round', x.n.map(function (n) { return [n, x.multi ? n + ' matchs' : x.n[0] !== 1 ? n + ' sets' : P.rangSet(n) + ' round']; }), mk.n);
    if (need.indexOf('bornes') !== -1) {
      h += '<label class="f"><span>' + (mk.type === 'margin' ? 'Écart' : 'Nombre') + '</span><input data-f="bornes" value="' + esc(P.ecrit(mk)) + '" placeholder="' + (I.unit[1] === 'buts' ? '2, 2-3 ou 4+' : '1-12 ou 13+') + '" autocomplete="off"></label>';
    }
    if (need.indexOf('fin') !== -1) h += '<label class="f"><span>Comment</span><select data-f="fin">' + Object.keys(M.FINS).map(function (k) { return opt(k, M.FINS[k][0], mk.fin === k); }).join('') + '</select></label>';
    if (need.indexOf('dc') !== -1) h += '<label class="f wide"><span>Pari</span><select data-f="dc">' + dcOpts(mk, A, B) + '</select></label>';
    if (need.indexOf('ou') !== -1) h += '<label class="f"><span>Sens</span><select data-f="ou">' + opt('over', 'Plus de', mk.ou !== 'under') + opt('under', 'Moins de', mk.ou === 'under') + '</select></label>';
    if (need.indexOf('line') !== -1 || need.indexOf('iline') !== -1) {
      h += '<label class="f sm"><span>' + (/hcp/.test(mk.type) ? 'Handicap' + (mk.type === 'hcp3' ? ' de ' + esc(A) : '') : 'Ligne') + '</span><input data-f="line" inputmode="decimal" value="' + esc(lineVal) + '" placeholder="' + esc(exLigne(mk, I)) + '"></label>';
    }
    if (need.indexOf('texte') !== -1) h += '<label class="f wide"><span>Ton pari sur ce joueur</span><input data-f="texte" value="' + esc(mk.texte || '') + '" placeholder="' + esc((I.joueurs && I.joueurs.lignes.p_other) || 'plus de 2,5 fautes') + '" maxlength="120" autocomplete="off"></label>';
    if (need.indexOf('score') !== -1) h += '<label class="f sm"><span>Score</span><select data-f="score">' + M.SCORES.map(function (x) { return opt(x, x, mk.score === x); }).join('') + '</select></label>';
    if (need.indexOf('gscore') !== -1) h += '<label class="f sm"><span>Score (' + esc(A) + ' d\'abord)</span><input data-f="gscore" inputmode="numeric" value="' + esc(mk.score || '') + '" placeholder="' + (I.kind === 'sets' ? '3-1' : '2-1') + '"></label>';
    if (need.indexOf('jscore') !== -1) h += choix('jscore', 'Score du set', P.SCORES_SET.map(function (y) { return [y, y]; }), mk.score, 'sm');
    if (need.indexOf('yes') !== -1) h += '<label class="f sm"><span>' + (OUI[mk.type] || 'Pari') + '</span><select data-f="yes">' + opt('1', 'Oui', mk.yes !== false) + opt('0', 'Non', mk.yes === false) + '</select></label>';
    if (need.indexOf('par') !== -1) h += '<label class="f sm"><span>Pari</span><select data-f="par">' + opt('even', 'Pair', mk.par !== 'odd') + opt('odd', 'Impair', mk.par === 'odd') + '</select></label>';
    return h;
  }
  /** Plusieurs matchs à la fois (js/multi.js) : le site additionne leurs scores, s'il sait de quelle compétition on parle. */
  function autoMulti(sel) {
    var mk = sel.mk, n = mk.n, geste = 'd\'un geste (Gagné / Perdu)';
    if (!M.valid(mk)) return '<div class="leg-auto warn">Complète le marché pour pouvoir le régler</div>';
    if (BK.Multi.promet(sel, {})) return '<div class="leg-auto ok">✓ Se règle tout seul quand les ' + n + ' matchs sont finis : le site additionne les buts</div>';
    if (!BK.Multi.comp(sel, {})) return '<div class="leg-auto">Écris la compétition (« ' + esc(n + ' matchs de Ligue 2') + ' ») : sans elle, tu règles le pari ' + geste + '</div>';
    return '<div class="leg-auto">Tu le règles ' + geste + ' après le dernier match' + (BK.Multi.avecCompte(sel, {}) ? ' <span class="dim">· tout seul avec un <button type="button" class="lnk" data-act="compte">compte gratuit</button></span>' : '') + '</div>';
  }
  /** Ce qui se passera au règlement d'une ligne saisie. */
  function freeAuto(sel, mk, I) {
    if (mk.type === 'other') return compris(sel, SP.sides(sel.event), I.name, function (x) { return freeAuto(sel, x, I); }) || '<div class="leg-auto">Marché libre : tu le régleras d\'un geste (Gagné / Perdu) après le match</div>';
    if (P.multi(mk)) return autoMulti(Object.assign({}, sel, { mk: mk }));
    var seul = BK.Liens.promet(Object.assign({}, sel, { mk: mk }), {});   // le site cherchera son match (js/liens.js)
    if (!SP.sides(sel.event)) {
      var un = String(sel.event || '').trim(), exe = ' (« ' + esc(I.exA + ' - ' + I.exB) + ' »)';
      if (seul && mk.line % 1 !== 0 && BK.Liens.joueurSeul(Object.assign({}, sel, { mk: mk }), I.name)) {
        return '<div class="leg-auto ok">✓ ' + esc('Le site trouve le match de ' + mk.player + ' et règle le pari tout seul') + '. Tu peux aussi l\'écrire' + exe + '</div>';
      }
      if (M.surJoueur(mk) && !(un && seul)) return '<div class="leg-auto">Ajoute le match' + exe + (BK.Resultats.promet(I.name, mk, sel.comp) ? ' : le site le retrouve et règle le pari tout seul' : ' pour le retrouver facilement') + '. Sans lui, tu règles le pari d\'un geste (Gagné / Perdu)</div>';
      return un ? '<div class="leg-auto">Avec l\'adversaire' + exe + (seul || BK.Resultats.promet(I.name, mk, sel.comp) ? ', le site retrouve le match et règle le pari tout seul. Avec un seul nom, pas toujours</div>' : M.horsScore(mk) ? ', on sait de quel match il s\'agit. Tu le règles d\'un geste (Gagné / Perdu)</div>' : ', le score suffit à le régler. Sans lui, tu le règles d\'un geste (Gagné / Perdu)</div>')
        : '<div class="leg-auto warn">Écris le match' + exe + '</div>';
    }
    // Sans compte, rien ne se règle tout seul : ce qu'un compte gratuit changerait pour ce pari-là.
    var cpt = BK.Liens.avecCompte({ status: 'pending', selections: [Object.assign({}, sel, { sport: I.name, mk: mk })] })
      ? ' <span class="dim">· tout seul avec un <button type="button" class="lnk" data-act="compte">compte gratuit</button></span>' : '';
    if (M.surJoueur(mk) && !(seul && M.valid(mk) && mk.line % 1 !== 0)) return autoJoueur(mk, false, cpt);
    if (!M.valid(mk)) return '<div class="leg-auto warn">Complète le marché pour pouvoir le régler' + (M.horsScore(mk) ? '' : ' par le score') + '</div>';
    var ex = I.kind === 'tennis' ? '6-4 3-6 7-5' : I.kind === 'duel' ? 'qui a gagné' : I.kind === 'sets' ? '3-1' : '2-1';
    if (M.surJoueur(mk) || M.horsScore(mk)) return seul ? '<div class="leg-auto ok">✓ Se règle tout seul quand le site a trouvé le match. Sinon, d\'un geste (Gagné / Perdu)</div>' : '<div class="leg-auto">Tu le règles d\'un geste (Gagné / Perdu) après le match' + cpt + '</div>';
    if (seul) return '<div class="leg-auto ok">✓ Se règle tout seul quand le site a trouvé le match. Sinon, tu tapes le résultat (« ' + esc(ex) + ' »)</div>';
    return '<div class="leg-auto ok">✓ Se règle d\'un geste : tu tapes le résultat (« ' + esc(ex) + ' ») et tous tes paris sur ce match sont réglés' + cpt + '</div>';
  }
  /** Tennis saisi à la main : la surface et le niveau se lisent dans le nom du tournoi, et se corrigent d'un menu. */
  function terrainHTML(sel) {
    var l = BK.Tournois.lire(sel.comp) || {}, C = BK.Tournois.CAT;
    // Lu dans le nom du tournoi : la première ligne le dit, et l'étiquette « auto » le signale.
    function menu(f, nom, choix, auto) {
      return '<label class="f"><span>' + nom + '<em data-auto="' + f + '">' + (auto && !sel[f] ? ' · auto' : '') + '</em></span><select data-f="' + f + '">' + opt('', auto || 'Non précisé', !sel[f]) +
        Object.keys(choix).map(function (k) { return opt(k, choix[k], sel[f] === k); }).join('') + '</select></label>';
    }
    return menu('surface', 'Surface', U.SURFACES, U.SURFACES[l.surface]) + menu('cat', 'Niveau', C, C[l.cat]);
  }
  function freeLegHTML(sel, i, lier, ctx) {
    var sport = SP.canon(sel.sport) || ctx.sport || lastSport() || 'Football';
    var I = SP.info(sport), mk = mkOf(sel, I), c = camps(sel, I);
    // Ce qui est affiché est ce qui sera enregistré, même sans toucher aux menus.
    sel.sport = sport; sel.mk = mk;
    var ex = LIBRE[I.kind] || LIBRE.buts;
    var comps = I.comps.concat(ctx.comps[sport] || []).filter(function (x, k, a) { return x && a.indexOf(x) === k; });
    var dl = ctx.fid + '-c' + i;
    return '<div class="leg free" data-i="' + i + '" data-sport="' + esc(sport) + '">' +
      '<div class="leg-grid">' +
      '<label class="f"><span>Sport</span><select data-f="sport">' + sportOptions(sport) + '</select></label>' +
      '<label class="f"><span>Compétition</span><input data-f="comp" value="' + esc(sel.comp || ctx.comp || '') + '" list="' + dl + '" placeholder="' + esc(I.comps[0] || 'facultatif') + '" autocomplete="off">' +
      '<datalist id="' + dl + '">' + comps.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist></label>' +
      '<label class="f wide"><span>Événement</span><input data-f="event" value="' + esc(sel.event) + '" placeholder="' + esc(I.exA + ' - ' + I.exB) + '" autocomplete="off"></label>' +
      marcheHTML(M.typesFor(sport, mk.type), mk, I) +
      (mk.type === 'other'
        ? '<label class="f"><span>Marché (texte)</span><input data-f="market" value="' + esc(sel.market) + '" placeholder="' + esc(ex[0]) + '" autocomplete="off"></label>' +
          '<label class="f"><span>Sélection</span><input data-f="pick" value="' + esc(sel.pick) + '" placeholder="' + esc(ex[1]) + '" autocomplete="off"></label>'
        : mkFields(mk, I, c[0], c[1], ctx, i)) +
      '<label class="f odds"><span>Cote</span><input data-f="odds" inputmode="decimal" value="' + esc(sel.odds == null ? '' : String(sel.odds).replace('.', ',')) + '" placeholder="1,85"></label>' +
      (sport === 'Tennis' ? terrainHTML(sel) + BK.Styles.champs(sel, c) : '') +
      '</div>' + freeAuto(sel, mk, I) +
      '<div class="leg-actions">' +
      (lier && I.kind === 'tennis' && sport === 'Tennis' ? '<button type="button" class="lnk" data-act="leg-link">' + ico('tennis') + ' Relier à un match MatchUp</button>' : '') +
      (ctx.prog && !(lier && sport === 'Tennis') && !P.multi(mk) ? '<button type="button" class="lnk" data-act="leg-prog">' + ico('calendar') + ' Relier à un match du programme</button>' : '') +
      '<button type="button" class="lnk muted" data-act="leg-del">Retirer la ligne</button>' +
      '</div></div>';
  }

  /** lier : le choix d'un match MatchUp est proposé (MatchUp Premium). */
  function legHTML(sel, i, lier, ctx) {
    if (!sel.mu && !sel.ev) return freeLegHTML(sel, i, lier, ctx || { sport: null, comps: {}, fid: 'f', comp: '', prog: false });
    if (sel.ev && BK.Prog) return BK.Prog.legHTML(sel, i, ctx);
    var mu = sel.mu, mk = sel.mk || { type: 'winner', side: 'A' }, I = SP.info('Tennis');
    var flag = typeof window !== 'undefined' && window.tFlag ? window.tFlag(mu.tournament, mu.country) : '🎾';
    // Déjà joué, le jour d'abord : c'est lui qui dit que c'est le bon match, et la ligne peut être coupée.
    var meta = [mu.passe ? when(mu) : '', mu.tournament, mu.round, BK.MU.surfaceLabel(mu.surface, mu.indoor), mu.passe ? '' : when(mu)].filter(Boolean).join(' · ');
    return '<div class="leg linked" data-i="' + i + '">' +
      '<div class="leg-top"><span class="leg-meta">' + flag + ' ' + esc(meta) + '</span>' +
      '<span class="pill pill-' + esc(mu.circuit) + '">' + esc(BK.MU.CIRCUIT[mu.circuit] || mu.circuit) + '</span>' +
      '<button type="button" class="leg-x" data-act="leg-del" aria-label="Retirer cette ligne">' + ico('x') + '</button></div>' +
      '<div class="leg-title">' + esc(mu.pa) + ' <span class="vs">–</span> ' + esc(mu.pb) + '</div>' +
      '<div class="leg-grid">' +
      marcheHTML(M.typesFor('Tennis', mk.type), mk, I) +
      (mk.type === 'other' ? '' : mkFields(mk, I, mu.pa, mu.pb, ctx, i)) +
      (mk.type === 'other' ? '<label class="f wide"><span>Libellé du pari</span><input data-f="market" value="' + esc(sel.market && sel.market !== M.LABEL.other ? sel.market : '') + '" placeholder="Premier break : Sinner" autocomplete="off"></label>' : '') +
      '<label class="f odds"><span>Cote</span><input data-f="odds" inputmode="decimal" value="' + esc(sel.odds == null ? '' : String(sel.odds).replace('.', ',')) + '" placeholder="1,85"></label>' +
      BK.Styles.champs(sel, [mu.pa, mu.pb]) + '</div>' +
      '<div class="leg-ctx">' + contextChips(Object.assign({}, sel, { mk: mk })) + '</div><div data-z="mx">' + mxHTML(Object.assign({}, sel, { mk: mk })) + '</div>' + autoLine(mk, mu, ctx && ctx.pari, sel.market) + '</div>';
  }

  /**
   * Monte le formulaire. draft = pari (ou brouillon) ; opts :
   *   full       — champs complets (statut, dates, sport…) : édition / saisie
   *   saveLabel, onSave(raw) → true|Promise, onCancel(), cancelLabel
   *   linkPicker(cb, ligne, {jour}) — ouvre le choix d'un match MatchUp, cb(card, side)
   *   toast(msg, type)
   */
  function mount(hote, draft, opts) {
    opts = opts || {};
    // Un cadre neuf à chaque fois : les écouteurs du formulaire d'avant partent
    // avec lui. Posés sur l'hôte, ils répondaient encore après un premier pari,
    // et le suivant gardait la mise, le bookmaker et même le match du premier.
    var el = document.createElement('div');
    hote.textContent = '';
    hote.appendChild(el);
    var d = JSON.parse(JSON.stringify(draft || {}));
    d.selections = d.selections && d.selections.length ? d.selections : (opts.allowEmpty ? [] : [{}]);
    var settings = BK.Store.state.settings;
    if (!d.bookmaker) d.bookmaker = settings.defaultBook || '';
    // Freebet du portefeuille déjà relié à ce pari (édition) : choix gardé.
    var lie = d.id && BK.Soldes ? BK.Soldes.freebetDe(BK.Store.state, d.id) : null;
    if (lie) d.fbId = lie.id;
    // Plusieurs bankrolls : celle du pari (édité), sinon l'affichée.
    d.bk = d.id || d.bk != null ? BK.Store.bkDe(d) : BK.Store.bkParDefaut();
    var fid = 'f' + Math.random().toString(36).slice(2, 8);
    // Stratégie et journal : replié la première fois, puis comme tu l'as laissé.
    var R = BK.Regles, jouvert = !!((d.tags || []).length || d.journal);
    try { jouvert = jouvert || localStorage.getItem('bk_journal') === '1'; } catch (_) { /* pas gardé */ }
    /** La bankroll du pari (plusieurs bankrolls) et ce qu'y vaut une unité. */
    function vueBk() { return BK.Store.vue(F('bk') ? F('bk').value : d.bk); }
    function miseTapee() { return U.num(F('stake') && F('stake').value) || 0; }
    function poserMise(v) {
      var x = F('stake');
      if (!x) return;
      x.value = String(+v.toFixed(2)).replace('.', ',');
      d.stake = x.value;
      aids();
    }
    /** ½, 1, 2 et 3 unités d'un geste, et le calculateur, déjà rempli. */
    function misesHTML() {
      var u = BK.Stats.unite(vueBk());
      return (u > 0 ? [0.5, 1, 2, 3].map(function (n) {
        return '<button type="button" class="chip-b" data-act="mise-u" data-u="' + n + '" title="' + esc(U.money(n * u, settings.currency)) + '">' + (n === 0.5 ? '½' : n) + '\u00a0u</button>';
      }).join('') : '') + (BK.Outils ? '<button type="button" class="lnk" data-act="mise-calc">' + ico('calc') + ' ' + (u > 0 ? 'Calculer' : 'Calculer ma mise') + '</button>' : '');
    }
    function journalHTML() {
      if (!R) return '';
      var dit = (d.tags || []).concat(d.journal && d.journal.pq ? [U.JOURNAL.pq[d.journal.pq]] : []);
      return '<details class="more jr" data-z="journal"' + (jouvert ? ' open' : '') + '><summary>Stratégie et journal<em>' + esc(dit.length ? ' · ' + dit.join(', ') : ' · 10 secondes') + '</em></summary><div data-z="jr">' + jrDedans() + '</div></details>';
    }
    function jrDedans() { return R.champTags(d) + R.champJournal(d.journal, !!opts.full && d.status && d.status !== 'pending'); }
    /** Une réponse ou une étiquette touchée : seul ce bloc est redessiné, la saisie autour ne bouge pas. */
    function jrMaj(sel) {
      var z = el.querySelector('[data-z=jr]');
      if (!z) return;
      z.innerHTML = jrDedans();
      var f = sel && z.querySelector(sel);
      if (f) f.focus({ preventScroll: true });
      aids();
    }
    function ajouterTag(nom) {
      nom = String(nom || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      if (!nom) return;
      d.tags = (d.tags || []).filter(function (t) { return BK.Store.cleTag(t) !== BK.Store.cleTag(nom); }).concat([nom]).slice(-6);
    }

    function books() {
      var list = U.books(settings);
      if (d.bookmaker && list.indexOf(d.bookmaker) === -1 && d.bookmaker !== 'Autre') list.push(d.bookmaker);
      return '<option value="">Choisir…</option>' + list.map(function (b) { return opt(b, b, b === d.bookmaker); }).join('') + opt('Autre', 'Autre', d.bookmaker === 'Autre');
    }
    /** Le match d'une ligne, pour reconnaître deux paris sur le même ; '' tant qu'il n'est pas dit. */
    function match(s) {
      return s.ev ? 'e' + s.ev.id : s.mu ? 'm' + (s.mu.src || '') + s.mu.id : SP.sides(s.event) ? 't' + U.normName(s.event) : '';
    }
    /** Deux paris sur un même match : leur cote se lit sur le ticket du bookmaker, ce n'est pas l'une fois l'autre. */
    function memeMatch() {
      return d.selections.some(function (s, i) { var m = match(s); return !!m && d.selections.some(function (y, j) { return j < i && match(y) === m; }); });
    }
    /** Un autre pari sur le match de la dernière ligne : le total d'abord, sinon le premier marché pas encore pris. */
    function autrePari() {
      var s = d.selections[d.selections.length - 1], m = match(s), pris = d.selections.filter(function (y) { return match(y) === m; }).map(function (y) { return (y.mk && y.mk.type) || 'winner'; });
      var sport = s.mu ? 'Tennis' : s.ev ? s.ev.sport : s.sport || ctx().sport || 'Autre', l = SP.info(sport).menu, k = SP.info(sport).kind;
      var t = [k === 'tennis' ? 'games_ou' : 'total', 'btts'].concat(l).filter(function (x) { return l.indexOf(x) !== -1 && pris.indexOf(x) === -1 && !M.surJoueur({ type: x }); })[0] || 'other';
      var n = { mk: s.ev && BK.Prog ? BK.Prog.seed(s.ev, t, null) : seedMk(t, null, sport), odds: null, result: 'pending' };
      if (s.ev) n.ev = JSON.parse(JSON.stringify(s.ev)); else if (s.mu) n.mu = JSON.parse(JSON.stringify(s.mu));
      else ['sport', 'event', 'comp', 'surface', 'cat'].forEach(function (c) { if (s[c] != null) n[c] = s[c]; });
      if (s.styles) n.styles = s.styles.slice();
      return n;
    }
    function autoOdds() {
      if (memeMatch()) return null;
      var o = d.selections.map(function (s) { return U.num(s.odds); });
      return o.length && o.every(function (x) { return x > 1; }) ? o.reduce(function (a, x) { return a * x; }, 1) : null;
    }
    function num(v) { return v == null ? '' : String(v).replace('.', ','); }
    /** Y a-t-il un programme où choisir un match ? */
    function programme() { return !!opts.progPicker && BK.Prog.etat() !== 'absent'; }

    /** Contexte des lignes saisies : sport par défaut, compétitions et joueurs
     *  déjà joués par sport (suggestions), compétition du pari édité. */
    function ctx() {
      var comps = {}, joueurs = {};
      BK.Store.state.bets.slice(-400).forEach(function (b) {
        (b.selections || []).forEach(function (x) {
          var sp = SP.ofSel(x, b), c = x.comp || (b.selections.length === 1 ? b.competition : '');
          // Le dernier joué en tête, chaque nom une fois.
          M.joueurs(x.mk).forEach(function (j) { joueurs[sp] = [j].concat((joueurs[sp] || []).filter(function (n) { return M.cleJoueur(n) !== M.cleJoueur(j); })).slice(0, 60); });
          if (!c) return;
          (comps[sp] = comps[sp] || []);
          if (comps[sp].indexOf(c) === -1 && comps[sp].length < 40) comps[sp].push(c);
        });
      });
      var last = d.selections.filter(function (x) { return x.sport && !x.mu; }).pop();
      var sp = SP.canon(d.sport) && d.sport !== SP.MULTI ? SP.canon(d.sport) : null;
      return { sport: (last && SP.canon(last.sport)) || sp, comps: comps, joueurs: joueurs, fid: fid, comp: d.selections.length === 1 ? d.competition || '' : '',
        prog: programme(), pari: { id: d.id, statut: opts.full ? d.status : '', combi: d.selections.length > 1, bookmaker: d.bookmaker, isLive: d.isLive } };
    }
    /** Match déjà joué : ses deux joueurs sont lus à part, et la ligne se complète sans que rien d'autre ne bouge. */
    function lireJoueurs() {
      d.selections.forEach(function (s) {
        if (!s.mu || s.enLecture || s.sansLire || !BK.Passes.attendus(s.mu)) return;
        s.enLecture = true;
        BK.Passes.relever(s.mu).then(function () { s.mu = BK.Passes.complete(s.mu); }, function () { s.sansLire = true; }).then(function () {
          s.enLecture = false;
          U.apresAppui(function () {
            var row = el.querySelector('.leg[data-i="' + d.selections.indexOf(s) + '"]'), z = row && row.querySelector('[data-z=mx]');
            if (z && s.mu) z.innerHTML = mxHTML(s);
          });
        });
      });
    }
    /** Un nouveau pari sur un match déjà joué a été pris ce jour-là, au plus tard. */
    function dater() {
      var j = d.id || !opts.full ? null : BK.Passes.jourMax(d.selections);
      if (!j) return;
      if (!d.betDate || d.betDate > j) d.betDate = j;
      if (d.selections.length === 1) d.eventDate = d.selections[0].mu.day;
    }
    function leg(s, i) { return legHTML(s, i, !!opts.linkPicker, ctx()); }

    function render() {
      var full = !!opts.full;
      var st = d.status || 'pending';
      el.innerHTML = '<form class="bk-form" id="' + fid + '" novalidate autocomplete="off">' +
        '<div class="legs">' + d.selections.map(leg).join('') + '</div>' +
        '<div class="legs-add">' +
        (opts.linkPicker ? '<button type="button" class="btn btn-ghost btn-sm" data-act="add-linked">' + ico('tennis') + 'Match MatchUp</button>' : '') +
        (programme() ? '<button type="button" class="btn btn-ghost btn-sm" data-act="add-prog">' + ico('calendar') + 'Match du programme</button>' : '') +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="add-free">' + ico('plus') + (d.selections.length ? 'Ligne (combiné)' : 'Ligne') + '</button>' +
        (d.selections.length ? '<button type="button" class="btn btn-ghost btn-sm" data-act="add-meme">' + ico('plus') + 'Même match</button>' : '') +
        (d.selections.length > 1 ? '<span class="hint">Combiné de ' + d.selections.length + ' lignes' + (memeMatch() ? ' : pour des paris sur un même match, mets la cote totale de ton ticket' : '') + '</span>' : '') +
        '</div>' +
        '<div class="grid3">' +
        '<label class="f"><span>Bookmaker</span><select name="bookmaker">' + books() + '</select></label>' +
        '<label class="f"><span>Mise (' + esc(U.money(0, settings.currency, 0).replace(/[\d\s,.\u00a0]/g, '')) + ')</span><input name="stake" inputmode="decimal" value="' + esc(num(d.stake)) + '" placeholder="10"></label>' +
        '<label class="f"><span>Cote totale</span><input name="totalOdds" inputmode="decimal" value="' + esc(num(d.totalOdds)) + '" placeholder="auto"></label>' +
        (BK.Store.multi() && BK.Store.canWrite() ? '<label class="f"><span>Bankroll</span><select name="bk"' + (d.bkTouche ? ' data-touche="1"' : '') + '>' +
          BK.Store.bankrolls().map(function (b) { return opt(b.id, b.nom, b.id === d.bk); }).join('') + '</select></label>' : '') +
        '</div>' +
        '<div class="mises" data-z="mises"></div>' +
        '<div class="aid" data-z="aid"></div>' +
        '<div class="checks">' +
        '<label><input type="checkbox" name="isLive"' + (d.isLive ? ' checked' : '') + '> Live</label>' +
        '<label><input type="checkbox" name="isFreebet"' + (d.isFreebet ? ' checked' : '') + '> Freebet</label>' +
        '<label><input type="checkbox" name="isBoost"' + (d.isBoost ? ' checked' : '') + '> Cote boostée</label>' +
        // Seulement pour qui montre ses paris, à un groupe ou sur sa page publique, ou pour rendre visible un pari caché.
        (d.prive || (BK.Potes && BK.Potes.partageOuvert()) || (BK.Partage && BK.Partage.ouverte()) ? '<label><input type="checkbox" name="prive"' + (d.prive ? ' checked' : '') + '> Caché aux autres</label>' : '') +
        '</div>' +
        '<div data-z="fb"></div>' +
        (full ? '<div class="grid3">' +
          '<label class="f"><span>Statut</span><select name="status">' + Object.keys(U.STATUS).map(function (k) { return opt(k, U.STATUS[k][2] + ' ' + U.STATUS[k][0], k === st); }).join('') + '</select></label>' +
          '<label class="f' + (st === 'cashout' ? '' : ' hide') + '" data-z="cashout"><span>Montant du cashout</span><input name="cashoutAmount" inputmode="decimal" value="' + esc(num(d.cashoutAmount)) + '"></label>' +
          '<label class="f"><span>Date du pari</span><input type="date" name="betDate" value="' + esc(d.betDate || U.today()) + '"></label>' +
          '<label class="f"><span>Date de l\'événement</span><input type="date" name="eventDate" value="' + esc(d.eventDate || '') + '"></label>' +
          '<label class="f' + (st === 'pending' ? ' hide' : '') + '" data-z="cashback"><span>Cashback reçu</span><input name="cashback" inputmode="decimal" value="' + esc(num(d.cashback)) + '" placeholder="remboursé par le site"></label>' +
          '</div>' : '') +
        journalHTML() +
        '<details class="more"' + (d.notes || d.tipster && d.tipster !== 'Perso' || d.estimatedProb || d.baseOdds || d.closingOdds ? ' open' : '') + '><summary>Plus d\'options (source, confiance, notes…)</summary>' +
        '<div class="grid3">' +
        '<label class="f"><span>Source / tipster</span><input name="tipster" value="' + esc(d.tipster || 'Perso') + '" list="' + fid + '-t"><datalist id="' + fid + '-t">' +
        Array.from(new Set(BK.Store.state.bets.map(function (b) { return b.tipster; }).filter(Boolean))).slice(0, 30).map(function (t) { return '<option value="' + esc(t) + '">'; }).join('') + '</datalist></label>' +
        '<label class="f"><span>Confiance</span><select name="confidence">' + opt('', '—', !d.confidence) + [1, 2, 3, 4, 5].map(function (n) { return opt(n, '★'.repeat(n), +d.confidence === n); }).join('') + '</select></label>' +
        '<label class="f"><span>Ta proba (%)</span><input name="estimatedProb" inputmode="decimal" value="' + esc(num(d.estimatedProb)) + '" placeholder="optionnel"></label>' +
        '<label class="f"><span>Cote avant boost</span><input name="baseOdds" inputmode="decimal" value="' + esc(num(d.baseOdds)) + '"></label>' +
        '<label class="f"><span>Cote de clôture</span><input name="closingOdds" inputmode="decimal" value="' + esc(num(d.closingOdds)) + '" placeholder="auto si relié"></label>' +
        '<label class="f wide3"><span>Notes</span><textarea name="notes" rows="2" placeholder="Pourquoi ce pari ?">' + esc(d.notes || '') + '</textarea></label>' +
        '</div></details>' +
        '<div class="form-end">' +
        '<button type="submit" class="btn btn-primary">' + esc(opts.saveLabel || 'Enregistrer le pari') + '</button>' +
        (opts.onCancel ? '<button type="button" class="btn btn-ghost" data-act="cancel">' + esc(opts.cancelLabel || 'Annuler') + '</button>' : '') +
        '</div></form>';
      el.querySelector('[data-z=mises]').innerHTML = misesHTML();
      var dj = el.querySelector('[data-z=journal]');
      if (dj) dj.addEventListener('toggle', function () { jouvert = dj.open; try { localStorage.setItem('bk_journal', dj.open ? '1' : '0'); } catch (_) { /* pas gardé */ } });
      fbZone();
      aids();
      // Hors de la page (saisie express), rien n'est lu tant que le formulaire n'est pas montré.
      if (el.isConnected) lireJoueurs();
    }

    /** Freebet du portefeuille (js/soldes.js) que ce pari utilise : proposé
     *  quand la case Freebet est cochée ; par défaut celui du même site qui
     *  expire le premier. */
    function fbZone() {
      var z = el.querySelector('[data-z=fb]');
      if (!z) return;
      var on = F('isFreebet') && F('isFreebet').checked;
      var l = on && BK.Soldes && BK.Store.mode !== 'demo' ? BK.Soldes.choix(BK.Store.state, d.id) : [];
      if (!l.length) { z.innerHTML = ''; return; }
      var book = F('bookmaker') ? F('bookmaker').value : d.bookmaker;
      var choisi = d.fbId != null ? d.fbId : ((l.filter(function (m) { return m.book === book; })[0] || {}).id || '');
      z.innerHTML = '<label class="f fbpick"><span>🎁 Freebet de ton portefeuille</span><select name="fbId">' +
        opt('', 'Aucun (pas dans mon portefeuille)', !choisi) +
        l.map(function (m) { return opt(m.id, BK.Soldes.fbTexte(m), m.id === choisi); }).join('') + '</select></label>';
    }

    var form = function () { return el.querySelector('#' + fid); };
    function F(n) { var f = form(); return f ? f.querySelector('[name="' + n + '"]') : null; }

    function aids() {
      var z = el.querySelector('[data-z=aid]');
      if (!z) return;
      var stake = U.num(F('stake') && F('stake').value) || 0;
      var tot = U.num(F('totalOdds') && F('totalOdds').value) || autoOdds();
      var t = F('totalOdds');
      if (t) t.placeholder = autoOdds() ? U.odds(autoOdds()) + ' (auto)' : memeMatch() ? 'celle du ticket' : 'auto';
      // Bankroll du pari (plusieurs bankrolls) : son montant, sa limite par pari.
      var idBk = F('bk') ? F('bk').value : d.bk, vb = BK.Store.vue(idBk), bk = BK.Stats.currentBankroll(vb), un = BK.Stats.unite(vb), cur = settings.currency;
      var nomBk = BK.Store.multi() ? (BK.Store.bankrolls().find(function (b) { return b.id === BK.Store.bkDe({ bk: idBk }); }) || {}).nom : '';
      var parts = [], fbOn = F('isFreebet') && F('isFreebet').checked;
      // Match déjà joué : le pari est pris depuis longtemps, il ne met rien en jeu et n'est pas celui du jour.
      var fini = BK.Passes.finis(d.selections);
      // Freebet : la mise n'est pas prise sur la bankroll (ni %, ni garde-fou).
      if (stake > 0 && fbOn) parts.push('Freebet : rien de ta bankroll en jeu');
      else if (stake > 0 && bk > 0) {
        var pc = stake / bk * 100;
        parts.push('<b>' + U.fr(pc, 2) + ' %</b> de ' + (nomBk ? '« ' + esc(nomBk) + ' »' : 'ta bankroll') + ' (' + U.money(bk, cur) + ')');
        if (un > 0) parts.push(U.fr(stake / un, 1) + ' u');
      }
      if (stake > 0 && tot > 1) parts.push('gain potentiel <b>' + U.money(fbOn ? stake * (tot - 1) : stake * tot, cur) + '</b>');
      // Site suivi (js/soldes.js) : son solde, et une mise qui le dépasse.
      var bookSel = F('bookmaker') && F('bookmaker').value;
      var so = !d.id && bookSel && BK.Soldes && BK.Store.mode !== 'demo' ? BK.Soldes.soldeDe(BK.Store.state, bookSel) : null;
      if (so) parts.push('solde ' + esc(bookSel) + ' <b>' + U.money(so.solde, cur) + '</b>');
      var p = U.num(F('estimatedProb') && F('estimatedProb').value);
      if (p > 0 && p < 100 && tot > 1) {
        var e = (p / 100 * tot - 1) * 100, kelly = Math.max(0, (p / 100 * tot - 1) / (tot - 1) * 100);
        parts.push('ton edge <b class="' + U.pcls(e) + '">' + U.pct(e) + '</b> · Kelly ' + U.fr(kelly, 1) + ' %');
      }
      var warn = '';
      if (so && !fbOn && stake > so.solde + 0.004) {
        warn += '<div class="warnline">⚠️ Ta mise dépasse ton solde ' + esc(bookSel) + ' (' + U.money(so.solde, cur) + ') : un dépôt à noter dans « Mes bookmakers » ?</div>';
      }
      var lim = U.num(settings.maxStakePct);
      if (stake > 0 && !fbOn && bk > 0 && lim > 0 && stake / bk * 100 > lim + 1e-9) {
        warn += '<div class="warnline">⚠️ Au-dessus de ta limite de ' + U.fr(lim, 1) + ' % par pari (Réglages → garde-fous).</div>';
      }
      // « Se refaire » : nouvelle mise ≥ 2 fois l'habituelle, juste après des pertes.
      var ch = !d.id && !fini && stake > 0 && !fbOn && BK.Store.mode !== 'demo' ? BK.Stats.chasing(BK.Store.state, stake) : null;
      if (ch) {
        warn += '<div class="warnline chase">✋ Tu as perdu ' + U.money(ch.perte, cur) + ' depuis hier, et cette mise fait ' + U.fr(ch.ratio, 1) +
          ' fois ta mise habituelle (' + U.money(ch.habituelle, cur) + '). Miser plus pour se refaire, c\'est le piège classique : prends le temps d\'y repenser.</div>';
      }
      // Tes règles : black list, stratégies choisies, part de bankroll en jeu, paris du jour (js/regles.js).
      if (R) {
        warn += R.alertes({ id: d.id, fini: fini, betDate: F('betDate') && F('betDate').value, selections: d.selections, stake: stake, totalOdds: tot, isLive: !!(F('isLive') && F('isLive').checked), isFreebet: !!fbOn, tags: d.tags,
          bankroll: bk, attente: vb.bets.reduce(function (a, b) { return b.status === 'pending' ? a + BK.Stats.realStake(b) : a; }, 0) });
      }
      z.innerHTML = (parts.length ? (stake > 0 && fbOn ? '' : '= ') + parts.join(' · ') : '') + warn;
      d.selections.forEach(function (s, i) {
        var row = el.querySelector('.leg[data-i="' + i + '"]');
        if (!row) return;
        var cx = row.querySelector('.leg-ctx');
        if (s.mu) {
          if (cx) cx.innerHTML = contextChips(s);
          // Vu de l'autre côté quand le joueur change ; sinon rien ne bouge (un appui sur la ligne ne se perd pas).
          var mx = row.querySelector('.mx-d'), cote = String(BK.Stats.side(s));
          if (mx && mx.dataset.c !== cote) { mx.dataset.c = cote; mx.querySelector('summary em').innerHTML = brefHTML(s.mu, BK.Stats.side(s)); mx.querySelector('.mx').outerHTML = ficheMu(s); }
          etat(row, autoLine(s.mk, s.mu, { id: d.id, statut: F('status') ? F('status').value : '', combi: d.selections.length > 1, bookmaker: bookSel, isLive: !!(F('isLive') && F('isLive').checked) }, s.market));
        } else if (s.ev && BK.Prog) {
          if (cx) cx.innerHTML = BK.Prog.chips(s);
          etat(row, BK.Prog.autoLine(s));
        } else {
          etat(row, freeAuto(s, s.mk || { type: 'other' }, SP.info(s.sport || 'Autre')));
        }
      });
    }
    /** La ligne d'état d'une ligne de ticket, réécrite seulement si elle change : un appui sur son lien ne se perd pas. */
    function etat(row, html) {
      var st = row.querySelector('.leg-auto');
      if (!st || st._h === html) return;
      st.outerHTML = html;
      st = row.querySelector('.leg-auto');
      if (st) st._h = html;
    }

    /** Événement retapé : les noms des camps suivent dans les menus. */
    function relabel(row, s) {
      var I = SP.info(s.sport || 'Autre'), c = camps(s, I);
      var set = function (sel, v, txt) { var o = row.querySelector('select[data-f="' + sel + '"] option[value="' + v + '"]'); if (o) o.textContent = txt; };
      set('side', 'A', c[0]); set('side', 'B', c[1]);
      ['mf1', 'mf2'].forEach(function (f) { set(f, 'A', c[0]); set(f, 'B', c[1]); });
      set('dc', '1X', c[0] + ' ou nul'); set('dc', '12', c[0] + ' ou ' + c[1]); set('dc', 'X2', 'Nul ou ' + c[1]);
      var g = row.querySelector('[data-f="gscore"]');
      if (g && g.previousElementSibling) g.previousElementSibling.textContent = 'Score (' + c[0] + ' d\'abord)';
      var l = row.querySelector('[data-f="line"]');
      if (l && s.mk && s.mk.type === 'hcp3' && l.previousElementSibling) l.previousElementSibling.textContent = 'Handicap de ' + c[0];
      BK.Styles.relire(row, s, c);
    }

    function readLeg(row) {
      var i = +row.dataset.i, s = d.selections[i];
      if (!s) return null;
      var get = function (f) { var x = row.querySelector('[data-f="' + f + '"]'); return x ? x.value : null; };
      s.odds = U.num(get('odds'));
      if (get('style0') != null || get('style1') != null) s.styles = [get('style0') || null, get('style1') || null];
      if (s.mu) {
        s.mk = lireMk(get('type') || 'winner', get, s);
        if (s.mk.type === 'other') s.market = get('market') || '';
      } else if (s.ev) {
        if (BK.Prog) BK.Prog.readLeg(row, s, get);
      } else {
        s.sport = get('sport') || s.sport;
        s.comp = get('comp') || '';
        if (get('surface') != null) { s.surface = get('surface') || null; s.cat = get('cat') || null; }
        s.event = get('event') || '';
        var t = get('type');
        if (t === 'other' || !t) { s.mk = { type: 'other' }; s.market = get('market') || ''; s.pick = get('pick') || ''; }
        else s.mk = lireMk(t, get, s);
      }
      return s;
    }

    // « toggle » ne remonte pas : on l'attrape en descendant.
    el.addEventListener('toggle', function (e) { if (e.target.classList.contains('mx-d')) mxOuvert = e.target.open; }, true);
    el.addEventListener('input', function (e) {
      if (e.target.dataset.z === 'jautre') { d.journal = Object.assign({}, d.journal, { autre: e.target.value }); return; }
      var row = e.target.closest('.leg');
      if (row) {
        var s0 = readLeg(row);
        if (s0 && !s0.mu && !s0.ev && e.target.dataset.f === 'event') relabel(row, s0);
        // Tournoi tapé : la surface et le niveau devinés suivent dans les menus.
        if (s0 && !s0.mu && !s0.ev && e.target.dataset.f === 'comp' && row.querySelector('[data-f=surface]')) {
          var tl = BK.Tournois.lire(s0.comp) || {};
          [['surface', U.SURFACES[tl.surface]], ['cat', BK.Tournois.CAT[tl.cat]]].forEach(function (x) {
            row.querySelector('[data-f=' + x[0] + '] option').textContent = x[1] || 'Non précisé';
            row.querySelector('[data-auto=' + x[0] + ']').textContent = x[1] && !s0[x[0]] ? ' · auto' : '';
          });
        }
      }
      aids();
    });
    el.addEventListener('change', function (e) {
      var row = e.target.closest('.leg');
      if (row) {
        readLeg(row);
        var i0 = +row.dataset.i, s0 = d.selections[i0];
        // Une autre période, une autre statistique : l'exemple de la case vide suit.
        if (s0 && s0.mk && (e.target.dataset.f === 'per' || e.target.dataset.f === 'quoi') && row.querySelector('[data-f=line]')) row.querySelector('[data-f=line]').placeholder = exLigne(s0.mk, SP.info(s0.ev ? s0.ev.sport : s0.sport || 'Autre'));
        if (s0 && s0.ev && BK.Prog && ['type', 'side', 'ou', 'line', 'dc'].indexOf(e.target.dataset.f) !== -1) {
          var quoi = BK.Prog.onField(s0, e.target.dataset.f);
          if (quoi === 'render') row.outerHTML = leg(s0, i0);
          else if (quoi === 'odds') {
            var oi = row.querySelector('[data-f="odds"]');
            if (oi) oi.value = s0.odds == null ? '' : String(s0.odds).replace('.', ',');
          }
          aids();
          return;
        }
        if (s0 && !s0.mu && !s0.ev && (e.target.dataset.f === 'sport' || e.target.dataset.f === 'type')) {
          var I0 = SP.info(s0.sport || 'Autre');
          if (e.target.dataset.f === 'sport') {
            // Marché gardé s'il existe dans le nouveau sport, sinon le premier.
            var garde = s0.mk && I0.markets.indexOf(s0.mk.type) !== -1;
            if (!garde && !(s0.market || s0.pick)) s0.mk = seedMk(M.surJoueur(s0.mk) && I0.joueurs ? I0.joueurs.markets[0] : I0.markets[0], s0.mk, I0.name);
            else if (!garde) s0.mk = null;
            // Une période d'un autre sport (« 1er quart-temps » au football) : celle de ce sport.
            else if (s0.mk.per && P.morceaux(s0.mk.type, I0.name).indexOf(s0.mk.per) === -1) s0.mk = seedMk(s0.mk.type, s0.mk, I0.name);
          } else if (s0.mk) s0.mk = seedMk(s0.mk.type, d.selections[i0].mk, I0.name);
          row.outerHTML = leg(s0, i0);
          aids();
          return;
        }
        if (e.target.dataset.f === 'type') {
          // Match MatchUp : le côté reste d'un marché à l'autre, la ligne repart de zéro.
          s0.mk = seedMk(s0.mk.type, s0.mk, 'Tennis');
          row.outerHTML = leg(s0, i0);
        }
      }
      if (e.target.name === 'status') {
        var c = el.querySelector('[data-z=cashout]');
        if (c) c.classList.toggle('hide', e.target.value !== 'cashout');
        var cbk = el.querySelector('[data-z=cashback]');
        if (cbk) cbk.classList.toggle('hide', e.target.value === 'pending');
        d.status = e.target.value;
        jrMaj();
      }
      if (e.target.name === 'fbId') {
        d.fbId = e.target.value;
        var fb = d.fbId ? (BK.Store.state.mvts || []).find(function (m) { return m.id === d.fbId; }) : null;
        if (fb) {
          var bs = F('bookmaker');
          if (bs) {
            if (!Array.prototype.some.call(bs.options, function (o) { return o.value === fb.book; })) bs.add(new Option(fb.book, fb.book));
            bs.value = fb.book; d.bookmaker = fb.book;
          }
          var stIn = F('stake');
          if (stIn && !U.num(stIn.value)) stIn.value = String(fb.montant).replace('.', ',');
        }
      }
      if (e.target.name === 'isFreebet' || e.target.name === 'bookmaker') fbZone();
      // Bankroll choisie à la main : elle ne suit plus la bankroll affichée.
      if (e.target.name === 'bk') { d.bk = e.target.value; d.bkTouche = true; e.target.dataset.touche = '1'; el.querySelector('[data-z=mises]').innerHTML = misesHTML(); }
      aids();
    });
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b || !el.contains(b)) return;
      var act = b.dataset.act, row = b.closest('.leg');
      if (act === 'mise-u') {
        poserMise(BK.Stats.unite(vueBk()) * +b.dataset.u);
      } else if (act === 'mise-calc') {
        snapshotInputs();
        var pr = U.num(d.estimatedProb);
        BK.Outils.ouvrir({ feuille: true, bk: d.bk, mise: miseTapee() || null, cote: U.num(d.totalOdds) || autoOdds(), proba: pr, onglet: pr > 0 ? 'kelly' : 'mise', utiliser: poserMise });
      } else if (act === 'tag-on') {
        var tk = BK.Store.cleTag(b.dataset.t), avait = (d.tags || []).some(function (t) { return BK.Store.cleTag(t) === tk; });
        if (avait) d.tags = d.tags.filter(function (t) { return BK.Store.cleTag(t) !== tk; }); else ajouterTag(b.dataset.t);
        jrMaj('[data-act=tag-on][data-t="' + (window.CSS && CSS.escape ? CSS.escape(b.dataset.t) : b.dataset.t) + '"]');
      } else if (act === 'tag-plus') {
        ajouterTag(el.querySelector('[data-z=tagn]').value);
        jrMaj('[data-z=tagn]');
      } else if (act === 'journal') {
        d.journal = R.repondre(d.journal, b.dataset.c, b.dataset.v);
        jrMaj('[data-act=journal][data-c="' + b.dataset.c + '"][data-v="' + b.dataset.v + '"]');
      } else if (act === 'leg-del') {
        snapshotInputs();
        d.selections.splice(+row.dataset.i, 1);
        if (!d.selections.length && !opts.allowEmpty) d.selections.push({});
        render();
      } else if (act === 'leg-sur') {
        // « Le match » / « Un joueur » : le premier marché de ce côté, ou celui qui y était déjà choisi.
        snapshotInputs();
        var js = +row.dataset.i, sj = d.selections[js], Ij = SP.info(sj.ev ? sj.ev.sport : sj.sport), vj = b.dataset.v === 'joueur';
        if (M.surJoueur(sj.mk) !== vj) {
          var ancien = sj.mk, avant = sj.surAvant && Ij.markets.concat('other').indexOf(sj.surAvant.type) !== -1 ? sj.surAvant : null;
          sj.mk = avant || seedMk(vj ? Ij.joueurs.markets[0] : Ij.markets[0], ancien, Ij.name);
          if (vj) sj.mk.player = sj.mk.player || sj.joueur || '';
          sj.surAvant = ancien;
          if (sj.ev && BK.Prog) BK.Prog.onField(sj, avant ? 'side' : 'type');
          row.outerHTML = leg(sj, js);
          var suite = el.querySelector('.leg[data-i="' + js + '"] [data-act=leg-sur][data-v="' + b.dataset.v + '"]');
          if (suite) suite.focus({ preventScroll: true });
          aids();
        }
      } else if (act === 'add-free') {
        snapshotInputs(); d.selections.push({}); render();
      } else if (act === 'add-meme') {
        snapshotInputs();
        var dl = d.selections[d.selections.length - 1];
        if (!match(dl)) { opts.toast && opts.toast('Écris d\'abord le match, puis ajoute un autre pari dessus', 'warn'); return; }
        d.selections.push(autrePari()); render();
      } else if (act === 'add-prog' && opts.progPicker) {
        snapshotInputs();
        opts.progPicker(function (ev, mk) { api.addEvent(ev, mk); });
      } else if (act === 'add-linked' && opts.linkPicker) {
        snapshotInputs();
        opts.linkPicker(function (card, side) { api.addLeg(card, side); });
      } else if (act === 'leg-link' && opts.linkPicker) {
        snapshotInputs();
        var i = +row.dataset.i;
        opts.linkPicker(function (card, side) {
          var s = d.selections[i] || {};
          var mk = M.parse(s.market, s.pick, card.pa, card.pb) || (side ? { type: 'winner', side: side } : { type: 'other' });
          // Déjà réglée, la ligne le reste : elle gagne son match, elle ne perd pas son résultat.
          d.selections[i] = { mu: BK.MU.snapshot(card), mk: mk, odds: s.odds || at(card.odds, mk.side || side), market: mk.type === 'other' ? s.market : '', result: s.result || 'pending', settle: s.settle || null };
          dater();
          render();
        }, d.selections[i], { jour: d.eventDate || d.betDate });
      } else if (act === 'leg-prog' && opts.progPicker && BK.Prog) {
        snapshotInputs();
        var j = +row.dataset.i;
        opts.progPicker(function (ev, mk) {
          var s = d.selections[j] || {};
          // Le marché saisi est relu avec les camps du programme (l'événement
          // a pu être tapé à l'envers) ; sinon, celui de la cote touchée.
          var camps = SP.sides(s.event);
          var txt = s.mk && s.mk.type !== 'other' && camps && M.valid(s.mk) ? M.describe(s.mk, camps[0], camps[1], s.sport || ev.sport) : { market: s.market, pick: s.pick };
          var mk2 = txt.market || txt.pick ? M.parseAny(txt.market, txt.pick, ev.a, ev.b, ev.sport) : null;
          var l = BK.Prog.legFromEvent(ev, mk2 && M.valid(mk2) ? mk2 : mk);
          if (U.num(s.odds)) { l.odds = U.num(s.odds); l.oddsAuto = null; }
          d.selections[j] = l;
          render();
        }, d.selections[j]);
      } else if (act === 'cancel' && opts.onCancel) {
        opts.onCancel();
      }
    });
    // Une étiquette tapée : Entrée l'ajoute (et n'enregistre pas le pari).
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.dataset && e.target.dataset.z === 'jautre') { e.preventDefault(); e.target.blur(); return; }
      if (e.key !== 'Enter' || !e.target.matches || !e.target.matches('[data-z=tagn]')) return;
      e.preventDefault();
      ajouterTag(e.target.value);
      jrMaj('[data-z=tagn]');
    });
    el.addEventListener('submit', function (e) { e.preventDefault(); envoyer(); });
    /** Contrôle, puis enregistre (opts.onSave). Rend une promesse : vrai si le pari est enregistré. */
    function envoyer() {
      // Une étiquette restée dans le champ compte aussi.
      var reste = el.querySelector('[data-z=tagn]');
      if (reste && reste.value.trim()) ajouterTag(reste.value);
      snapshotInputs();
      var raw = collect();
      var err = validate(raw);
      if (err) { if (opts.toast) opts.toast(err, 'err'); return Promise.resolve(false); }
      var btn = el.querySelector('button[type=submit]'), bon = false;
      // Le style de jeu se note sur le joueur, une fois pour tous ses paris (js/styles.js) ; après le pari, pour ne rien garder d'un pari refusé.
      var styles = BK.Styles.prendre(raw.selections);
      if (btn) btn.disabled = true;
      // Une erreur levée DANS onSave (essai gratuit plein…) passe aussi par ici.
      return Promise.resolve().then(function () { return opts.onSave ? opts.onSave(raw) : true; }).then(function () {
        bon = true;
        BK.Styles.noter(styles);
        var libre = raw.selections.filter(function (x) { return !x.mu && x.sport; }).pop();
        if (libre) rememberSport(libre.sport);
      }).catch(function (x) {
        if (x && x.code === 'essai' && BK.UI && BK.UI.paywall) { BK.UI.paywall('essai'); return; }
        if (opts.toast) opts.toast(x && x.message || 'Enregistrement impossible', 'err');
      }).then(function () { if (btn) btn.disabled = false; return bon; });
    }

    /** Relit tous les champs dans le brouillon (avant un nouveau rendu). */
    function snapshotInputs() {
      el.querySelectorAll('.leg').forEach(readLeg);
      ['bookmaker', 'stake', 'totalOdds', 'bk', 'status', 'cashoutAmount', 'cashback', 'betDate', 'eventDate',
        'tipster', 'confidence', 'estimatedProb', 'baseOdds', 'closingOdds', 'notes'].forEach(function (n) {
        var x = F(n); if (x) d[n] = x.value;
      });
      ['isLive', 'isFreebet', 'isBoost', 'prive'].forEach(function (n) { var x = F(n); if (x) d[n] = x.checked; });
      if (F('fbId')) d.fbId = F('fbId').value;
    }

    function collect() {
      var sels = d.selections.filter(ecrite).map(function (s) {
        // « On n'a pas trouvé son match » : corrigé, on cherche à nouveau.
        var o = { odds: U.num(s.odds), result: s.result || 'pending', settle: s.settle || null, review: s.review && s.review.reason !== 'introuvable' ? s.review : null };
        if (s.mu) { o.mu = s.mu; o.mk = s.mk; if (s.mk && s.mk.type === 'other') o.market = s.market || ''; }
        else if (s.ev) { o.ev = s.ev; o.mk = s.mk; o.sport = s.ev.sport; o.comp = s.ev.comp; if (s.mk && s.mk.type === 'other') o.market = s.market || ''; }
        else {
          o.sport = s.sport || ctx().sport || 'Autre'; o.comp = s.comp || '';
          o.event = s.event; o.market = s.market; o.pick = s.pick;
          o.surface = s.surface || null; o.cat = s.cat || null;
          if (s.mk && s.mk.type !== 'other') o.mk = s.mk;
        }
        if (s.styles) o.styles = s.styles;
        return o;
      });
      var raw = Object.assign({}, draft || {}, {
        selections: sels,
        bookmaker: d.bookmaker || 'Autre',
        stake: U.num(d.stake),
        totalOdds: U.num(d.totalOdds) || null,
        isLive: !!d.isLive, isFreebet: !!d.isFreebet, isBoost: !!d.isBoost, prive: !!d.prive,
        tipster: d.tipster, confidence: U.num(d.confidence), estimatedProb: U.num(d.estimatedProb),
        baseOdds: U.num(d.baseOdds), closingOdds: U.num(d.closingOdds), notes: d.notes || '',
        tags: d.tags || [], journal: d.journal || null
      });
      if (F('bk')) raw.bk = F('bk').value;
      // Freebet du portefeuille : '' = aucun ; absent = rien à changer (js/store.js).
      var fbSel = F('fbId');
      raw._fbId = !raw.isFreebet ? '' : fbSel ? fbSel.value : undefined;
      if (raw._fbId === undefined) delete raw._fbId;
      if (sels.length > 1 && raw.betType !== 'systeme') raw.betType = 'combine';
      if (sels.length === 1) raw.betType = 'simple';
      if (opts.full) {
        raw.status = d.status || 'pending';
        raw.cashoutAmount = U.num(d.cashoutAmount);
        raw.cashback = raw.status === 'pending' ? null : U.num(d.cashback);
        raw.betDate = d.betDate; raw.eventDate = d.eventDate;
      }
      // Sport et compétition du pari : déduits de ses lignes (js/store.js).
      delete raw.sport; delete raw.competition;
      return raw;
    }

    /** Ce qu'il reste à écrire dans une ligne de marché. */
    function manque(mk) {
      var need = M.NEEDS[mk.type] || [];
      return need.indexOf('gscore') !== -1 ? 'score au format 2-1' : need.indexOf('bornes') !== -1 ? 'écris par exemple 2, 2-3 ou 4+' : 'ligne manquante';
    }
    function validate(raw) {
      if (!raw.selections.length) return 'Ajoute au moins une ligne au ticket';
      if (!(raw.stake > 0)) return 'Indique ta mise';
      if (!raw.bookmaker || raw.bookmaker === '') return 'Choisis le bookmaker';
      var missing = raw.selections.some(function (s) { return !(s.odds > 1); });
      if (raw.selections.length > 1 && memeMatch() && !(raw.totalOdds > 1) && raw.status !== 'void') return 'Deux paris sur un même match : mets la cote totale de ton ticket';
      if (missing && !(raw.totalOdds > 1) && raw.status !== 'void') return raw.selections.length > 1 ? 'Indique la cote de chaque ligne (ou la cote totale)' : 'Indique la cote de ton pari';
      var jo = raw.selections.find(function (s) { return M.surJoueur(s.mk) && !M.valid(s.mk); });
      if (jo) {
        var nm = 'Complète le marché « ' + M.label(jo.mk.type, jo.sport) + ' » : ';
        return nm + (M.duo(jo.mk) ? 'écris le nom des deux joueurs' : String(jo.mk.player || '').trim().length < 2 ? 'écris le nom du joueur' : jo.mk.type === 'p_other' ? 'écris ton pari sur ce joueur' : 'il manque la ligne (par exemple ' + M.JOUEUR[jo.mk.type].ex + ')');
      }
      var bad = raw.selections.find(function (s) { return (s.mu || s.ev) && s.mk && s.mk.type !== 'other' && !M.valid(s.mk); });
      if (bad) return 'Complète le marché « ' + M.label(bad.mk.type, bad.mu ? 'Tennis' : bad.sport) + ' » (' + manque(bad.mk) + ')';
      var libre = raw.selections.filter(function (s) { return !s.mu && !s.ev && s.mk; });
      // Un seul nom suffit si le pari se dit avec lui (« Sinner gagne ») ; un pari sur un joueur se passe du match.
      var sansCamps = libre.find(function (s) { return !SP.sides(s.event) && !M.surJoueur(s.mk) && (!String(s.event || '').trim() || (M.valid(s.mk) && !M.seul(s.mk, s.sport))); });
      if (sansCamps) {
        var I = SP.info(sansCamps.sport);
        return String(sansCamps.event || '').trim() ? 'Pour ce pari, écris les deux camps, par exemple « ' + I.exA + ' - ' + I.exB + ' »'
          : 'Écris le match, par exemple « ' + I.exA + ' - ' + I.exB + ' » (ou choisis « Autre marché »)';
      }
      var inc = libre.find(function (s) { return !M.valid(s.mk); });
      if (inc) return 'Complète le marché « ' + M.label(inc.mk.type, inc.sport) + ' » (' + manque(inc.mk) + ')';
      return null;
    }

    var api = {
      draft: d,
      render: render,
      envoyer: envoyer,
      /** Le pari tel qu'il est rempli, complet ou non. */
      brut: function () { snapshotInputs(); return collect(); },
      lire: lireJoueurs,
      /** Ce que le formulaire dit de ce pari : % de la bankroll, gain, alertes (HTML) ; et ce qui lui manque. */
      aide: function () { return el.querySelector('[data-z=aid]').innerHTML; },
      manque: function () { snapshotInputs(); return validate(collect()); },
      addLeg: function (card, side) {
        snapshotInputs();
        // Ligne vide de départ remplacée par la première sélection.
        if (d.selections.length === 1 && !ecrite(d.selections[0])) d.selections = [];
        var dup = d.selections.find(function (s) { return s.mu && s.mu.id === card.id && s.mu.src === card.src && s.mk && s.mk.type === 'winner'; });
        if (dup) { dup.mk.side = side; dup.odds = at(card.odds, side); }
        else d.selections.push(legFromCard(card, side));
        dater();
        render();
      },
      addEvent: function (ev, mk) {
        snapshotInputs();
        if (d.selections.length === 1 && !ecrite(d.selections[0])) d.selections = [];
        if (!BK.Prog) return;
        var l = BK.Prog.legFromEvent(ev, mk);
        var k = d.selections.findIndex(function (s) { return s.ev && s.ev.id === ev.id && s.mk && l.mk && s.mk.type === l.mk.type; });
        if (k !== -1) d.selections[k] = l; else d.selections.push(l);
        // Match commencé : pari en live (la cote se tape, celle du programme ne vaut plus).
        if (ev.start <= Date.now()) d.isLive = true;
        render();
      },
      count: function () { return d.selections.filter(ecrite).length; }
    };
    render();
    // Programme pas encore lu : s'il n'y en a pas, les boutons qui y mènent s'en vont.
    if (opts.progPicker && BK.Prog.etat() === 'lecture') BK.Prog.agenda().then(function () {
      if (!programme()) U.apresAppui(function () { el.querySelectorAll('[data-act=add-prog],[data-act=leg-prog]').forEach(function (b) { b.remove(); }); });
    });
    return api;
  }

  BK.Form = { sportOptions: sportOptions, mount: mount, legFromCard: legFromCard, contextChips: contextChips, lieuMu: lieuMu, brefHTML: brefHTML, ficheMu: ficheMu, finiDit: finiDit, when: when, short: short,
    rememberSport: rememberSport, lastSport: lastSport, seedMk: seedMk, mkFields: mkFields, opt: opt,
    marcheHTML: marcheHTML, lireMk: lireMk, autoJoueur: autoJoueur, compris: compris };
})(window.BK = window.BK || {});
