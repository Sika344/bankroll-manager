/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — bilan partageable (BK.Bilan)

   Une image PNG 1080 × 1350 (le format portrait des réseaux), dessinée dans
   le navigateur : la période choisie, le yield en vedette, le nombre de
   paris, la réussite, la cote moyenne, la clôture battue (CLV), la courbe du
   profit et les sports. Les montants en euros n'y paraissent que si on le
   demande (unités sinon) : on partage une méthode, pas son compte en banque.
   Rien n'est envoyé : l'image se télécharge, se copie, ou part par le menu
   de partage du téléphone. L'exemple du visiteur est marqué « Exemple
   fictif » sur l'image. Mêmes garde-fous que l'analyse : pas d'image sous 5
   paris réglés, pas de pourcentage sous 5.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats;
  var W = 1080, H = 1350, M = 72;
  var C = { fond: '#07070a', carte: '#121217', bord: '#26262e', txt: '#f2f2f4', txt2: '#9e9eaa', txt3: '#7d7d89', em: '#4ade80', red: '#f87171', amber: '#fbbf24' };
  var SANS = "'Inter Tight', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var PERIODES = [['mois', 'Ce mois-ci'], ['mois-1', 'Mois dernier'], ['annee', 'Cette année'], ['tout', 'Depuis le début']];
  var DECIDES = ['won', 'lost', 'halfwon', 'halflost'];
  var etat = { p: 'mois', euros: false };

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function jourLong(j) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(j || ''); return m ? (+m[3]) + ' ' + MOIS[+m[2] - 1] + ' ' + m[1] : ''; }
  /** « +8,4 », « −3,0 » : signe lu sur la valeur arrondie. */
  function signe(v, dec) { var r = +(+v).toFixed(dec); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(dec).replace('.', ','); }
  function couleur(v) { return v > 0.004 ? C.em : v < -0.004 ? C.red : C.txt; }

  /** Bornes (jours ISO inclus) et nom d'une période. */
  function bornes(k, today) {
    var t = today || U.today(), y = +t.slice(0, 4), m = +t.slice(5, 7);
    if (k === 'mois') return { de: t.slice(0, 7) + '-01', a: t, nom: cap(MOIS[m - 1]) + ' ' + y };
    if (k === 'mois-1') {
      var py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1, mm = (pm < 10 ? '0' : '') + pm;
      return { de: py + '-' + mm + '-01', a: py + '-' + mm + '-31', nom: cap(MOIS[pm - 1]) + ' ' + py };
    }
    if (k === 'annee') return { de: y + '-01-01', a: t, nom: 'Année ' + y };
    return { de: '0000-00-00', a: '9999-12-31', nom: 'Depuis le début' };
  }

  /** Chiffres d'une période : paris réglés dont le match tombe dans la période. */
  function donnees(state, k, today) {
    var b = bornes(k, today);
    var bets = state.bets.filter(function (x) { var j = ST.jourDe(x); return ST.isSettled(x) && j >= b.de && j <= b.a; })
      .sort(function (x, y) { return (ST.jourDe(x) + ST.sortKey(x)).localeCompare(ST.jourDe(y) + ST.sortKey(y)); });
    var profit = 0, mise = 0, gagnes = 0, decides = 0, cotes = [], pts = [0], clv = [], sports = {}, top = null;
    bets.forEach(function (x) {
      var p = ST.betProfit(x), o = ST.oddsOf(x), c = ST.clvOf(x), sp = x.sport || 'Autre';
      profit += p; mise += ST.realStake(x); pts.push(profit);
      if (DECIDES.indexOf(x.status) !== -1) { decides++; if (x.status === 'won' || x.status === 'halfwon') gagnes++; }
      if (o > 1) cotes.push(o);
      if (c != null) clv.push(c);
      (sports[sp] = sports[sp] || { nom: sp, n: 0, p: 0, m: 0 });
      sports[sp].n++; sports[sp].p += p; sports[sp].m += ST.realStake(x);
      if (x.status === 'won' && o > 1 && (!top || o > ST.oddsOf(top))) top = x;
    });
    var moy = function (a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; };
    var assez = function (n) { return n >= ST.MIN_PCT; };
    return {
      k: k, nom: k === 'tout' && bets.length ? 'Depuis le ' + jourLong(ST.jourDe(bets[0])) : b.nom,
      n: bets.length, profit: profit, mise: mise, unites: ST.profitUnites(state, bets),
      yield: mise > 0 && assez(bets.length) ? profit / mise * 100 : null,
      reussite: assez(decides) ? gagnes / decides * 100 : null,
      cote: moy(cotes), clv: assez(clv.length) ? moy(clv) * 100 : null,
      clvBat: assez(clv.length) ? clv.filter(function (v) { return v > 0; }).length / clv.length * 100 : null,
      pts: pts, top: top,
      sports: Object.keys(sports).map(function (s) { var o = sports[s]; o.yield = o.m > 0 && assez(o.n) ? o.p / o.m * 100 : null; return o; })
        .sort(function (a, z) { return z.n - a.n || z.p - a.p; }).slice(0, 3)
    };
  }

  /* ── Dessin ───────────────────────────────────────────────────────────── */
  function rrect(x, a, b, w, h, r) {
    x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
    x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
  }
  function texte(x, s, a, b, font, coul, align) {
    x.font = font; x.fillStyle = coul; x.textAlign = align || 'left'; x.fillText(s, a, b);
  }
  /** Coupe un texte trop long (…) pour tenir dans w pixels. */
  function tient(x, s, w) {
    if (x.measureText(s).width <= w) return s;
    while (s.length > 1 && x.measureText(s + '…').width > w) s = s.slice(0, -1);
    return s.trim() + '…';
  }
  function site() {
    try { return (location.host + location.pathname).replace(/index\.html$/, '').replace(/\/$/, ''); } catch (_) { return ''; }
  }
  function montant(v, cur, dec) { return U.money(Math.abs(v), cur, dec == null ? 2 : dec); }
  /** Police réduite au besoin pour que tout le texte tienne : le message légal ne se coupe pas. */
  function police(x, s, w, poids, px) {
    var f;
    do { f = poids + ' ' + px + 'px ' + SANS; x.font = f; } while (x.measureText(s).width > w && --px > 12);
    return f;
  }

  /** Le cadre de toutes nos images : fond, marque à gauche, `droite` (période, date…) à droite,
      et le pied (d'où vient l'image, puis le message de jeu responsable). Rend le haut du pied. */
  function cadre(cv, droite) {
    cv.width = W; cv.height = H;
    var x = cv.getContext('2d'), lw = W - 2 * M;
    x.textBaseline = 'alphabetic';
    x.fillStyle = C.fond; x.fillRect(0, 0, W, H);
    var halo = x.createRadialGradient(W / 2, -120, 20, W / 2, -120, 760);
    halo.addColorStop(0, 'rgba(74,222,128,.11)'); halo.addColorStop(1, 'rgba(74,222,128,0)');
    x.fillStyle = halo; x.fillRect(0, 0, W, 700);
    rrect(x, M, M, 46, 46, 13); x.fillStyle = C.em; x.fill();
    texte(x, 'Bankroll', M + 64, M + 36, '800 40px ' + SANS, C.txt);
    var marque = 64 + x.measureText('Bankroll').width + 16;
    texte(x, 'MANAGER', M + marque, M + 35, '700 22px ' + SANS, C.em);
    marque += x.measureText('MANAGER').width;
    x.font = '600 30px ' + SANS;
    texte(x, tient(x, droite, lw - marque - 40), W - M, M + 35, '600 30px ' + SANS, C.txt2, 'right');
    var pied = H - 172, ligne1 = '18+ · Jouer comporte des risques : endettement, isolement, dépendance.',
      ligne2 = 'Pour être aidé, appelez le 09 74 75 13 13 (appel non surtaxé).';
    x.fillStyle = C.bord; x.fillRect(M, pied, lw, 2);
    x.font = '600 24px ' + SANS;
    texte(x, tient(x, 'Suivi avec Bankroll Manager' + (site() ? ' · ' + site() : ''), lw), M, pied + 46, '600 24px ' + SANS, C.txt2);
    texte(x, ligne1, M, pied + 90, police(x, ligne1, lw, 500, 22), C.txt3);
    texte(x, ligne2, M, pied + 122, police(x, ligne2, lw, 500, 22), C.txt3);
    return pied;
  }
  /** « Exemple fictif », en haut à droite : les paris d'exemple ne passent pas pour vrais. */
  function fictif(x, y) {
    rrect(x, W - M - 250, y, 250, 44, 10); x.fillStyle = 'rgba(251,191,36,.14)'; x.fill();
    texte(x, 'Exemple fictif', W - M - 125, y + 30, '700 24px ' + SANS, C.amber, 'center');
  }

  /** L'image, sur un canvas 1080 × 1350. o : {euros, cur, demo}.
      De haut en bas : en-tête, yield en vedette, quatre tuiles, courbe, sports,
      pied. Le pied est posé en bas, les sports juste au-dessus, et la courbe
      prend la hauteur qui reste : rien ne se chevauche, de 0 à 3 sports. */
  function dessiner(cv, d, o) {
    // Plusieurs bankrolls : son nom devant la période.
    var pied = cadre(cv, (o.bk ? o.bk + ' · ' : '') + d.nom), x = cv.getContext('2d'), lw = W - 2 * M;

    // Vedette : le yield ; sur l'exemple, « Exemple fictif » à droite de son titre.
    var y0 = M + 70;
    texte(x, 'Yield', M, y0 + 66, '600 32px ' + SANS, C.txt2);
    if (o.demo) fictif(x, y0 + 33);
    texte(x, signe(d.yield, 1) + ' %', M - 6, y0 + 190, '800 140px ' + SANS, couleur(d.yield));
    var sous = [];
    if (o.euros) sous.push(U.signMoney(d.profit, o.cur, 2) + ' de profit sur ' + montant(d.mise, o.cur, 0) + ' misés');
    else if (d.unites != null) sous.push(signe(d.unites, 1) + ' unités');
    sous.push(d.n + ' paris réglés');
    x.font = '500 30px ' + SANS;
    texte(x, tient(x, sous.join(' · '), lw), M, y0 + 252, '500 30px ' + SANS, C.txt2);

    // Quatre tuiles.
    var tuiles = [
      ['Paris', String(d.n), ''],
      ['Réussite', d.reussite != null ? U.fr(d.reussite, 0) + ' %' : '—', 'paris gagnés'],
      ['Cote moyenne', d.cote ? U.odds(d.cote) : '—', ''],
      d.clv != null ? ['Clôture battue', U.fr(d.clvBat, 0) + ' %', 'CLV ' + U.pct(d.clv)]
        : d.top ? ['Plus belle cote', U.odds(ST.oddsOf(d.top)), 'gagnée'] : ['Profit', o.euros ? U.signMoney(d.profit, o.cur, 0) : '—', '']
    ];
    var ty = y0 + 288, gap = 20, tw = (lw - gap) / 2, th = 128;
    tuiles.forEach(function (t, i) {
      var tx = M + (i % 2) * (tw + gap), yy = ty + Math.floor(i / 2) * (th + gap);
      rrect(x, tx, yy, tw, th, 22); x.fillStyle = C.carte; x.fill(); x.strokeStyle = C.bord; x.lineWidth = 2; x.stroke();
      texte(x, t[0], tx + 28, yy + 44, '600 24px ' + SANS, C.txt3);
      texte(x, t[1], tx + 28, yy + 104, '700 56px ' + SANS, C.txt);
      if (t[2]) {
        var wv = x.measureText(t[1]).width;
        x.font = '500 24px ' + SANS;
        texte(x, tient(x, t[2], tw - 56 - wv - 14), tx + 28 + wv + 14, yy + 102, '500 24px ' + SANS, C.txt2);
      }
    });

    // Sports, juste au-dessus du pied (un seul sport « Autre » n'apprend rien : on le tait).
    var sp = d.sports.length === 1 && d.sports[0].nom === 'Autre' ? [] : d.sports, pas = 48;
    var bas = pied - 36, sh = bas - sp.length * pas;
    if (sp.length) {
      texte(x, sp.length > 1 ? 'Par sport' : 'Sport', M, sh, '600 24px ' + SANS, C.txt3);
      sp.forEach(function (s, i) {
        var ly = sh + (i + 1) * pas;
        x.font = '600 30px ' + SANS;
        texte(x, tient(x, s.nom, 470), M, ly, '600 30px ' + SANS, C.txt);
        texte(x, s.n + ' pari' + (s.n > 1 ? 's' : ''), M + 640, ly, '500 28px ' + SANS, C.txt2, 'right');
        texte(x, s.yield != null ? signe(s.yield, 1) + ' %' : '—', W - M, ly, '700 30px ' + SANS, s.yield != null ? couleur(s.yield) : C.txt3, 'right');
      });
    }

    // Courbe : profit cumulé, ligne de zéro en pointillés, valeur finale au bout.
    var cy = ty + 2 * th + gap + 24, ch = (sp.length ? sh - 58 : bas + 8) - cy, cx = M, cw = lw;
    rrect(x, cx, cy, cw, ch, 22); x.fillStyle = C.carte; x.fill(); x.strokeStyle = C.bord; x.lineWidth = 2; x.stroke();
    texte(x, 'Profit cumulé', cx + 28, cy + 44, '600 24px ' + SANS, C.txt3);
    var pts = d.pts, fin = pts[pts.length - 1], lo = Math.min.apply(null, pts.concat([0])), hi = Math.max.apply(null, pts.concat([0]));
    if (hi - lo < 1e-9) hi = lo + 1;
    var lib = o.euros ? U.signMoney(fin, o.cur, 0) : d.unites != null ? signe(d.unites, 1) + ' u' : '';
    x.font = '700 30px ' + SANS;
    var wl = lib ? x.measureText(lib).width + 22 : 0;
    var px0 = cx + 28, px1 = cx + cw - 40 - wl, py0 = cy + 70, py1 = cy + ch - 28;
    var X = function (i) { return px0 + (pts.length > 1 ? i / (pts.length - 1) : 0) * (px1 - px0); };
    var Y = function (v) { return py1 - (v - lo) / (hi - lo) * (py1 - py0); };
    x.setLineDash([8, 10]); x.strokeStyle = C.txt3; x.lineWidth = 2;
    x.beginPath(); x.moveTo(px0, Y(0)); x.lineTo(px1, Y(0)); x.stroke(); x.setLineDash([]);
    var lc = couleur(fin) === C.txt ? C.em : couleur(fin);
    var aire = x.createLinearGradient(0, py0, 0, py1);
    aire.addColorStop(0, lc === C.red ? 'rgba(248,113,113,.20)' : 'rgba(74,222,128,.20)'); aire.addColorStop(1, 'rgba(0,0,0,0)');
    x.beginPath(); pts.forEach(function (v, i) { if (i) x.lineTo(X(i), Y(v)); else x.moveTo(X(i), Y(v)); });
    x.lineTo(X(pts.length - 1), Y(0)); x.lineTo(X(0), Y(0)); x.closePath(); x.fillStyle = aire; x.fill();
    x.beginPath(); pts.forEach(function (v, i) { if (i) x.lineTo(X(i), Y(v)); else x.moveTo(X(i), Y(v)); });
    x.strokeStyle = lc; x.lineWidth = 5; x.lineJoin = 'round'; x.lineCap = 'round'; x.stroke();
    var ex = X(pts.length - 1), ey = Y(fin);
    x.beginPath(); x.arc(ex, ey, 10, 0, 7); x.fillStyle = lc; x.fill(); x.lineWidth = 5; x.strokeStyle = C.carte; x.stroke();
    if (lib) { x.textBaseline = 'middle'; texte(x, lib, ex + 22, Math.max(py0 + 10, Math.min(py1 - 10, ey)), '700 30px ' + SANS, C.txt); x.textBaseline = 'alphabetic'; }
  }

  /* ── Fenêtre de partage ───────────────────────────────────────────────── */
  function polices() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var p = Promise.all(['500', '600', '700', '800', '900'].map(function (w) { return document.fonts.load(w + ' 40px "Inter Tight"').catch(function () {}); }));
    return Promise.race([p, new Promise(function (r) { setTimeout(r, 1500); })]);
  }
  function nomFichier(d) { return 'bilan-' + (d.k === 'tout' ? 'complet' : d.nom.toLowerCase().replace(/\s+/g, '-').normalize('NFD').replace(/[\u0300-\u036f]/g, '')) + '.png'; }
  function blob(cv) { return new Promise(function (r) { cv.toBlob(r, 'image/png'); }); }
  function telecharger(b, nom) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  /** Les boutons sous une image, et ce qu'ils font (partager, télécharger, copier). */
  function boutons() {
    return (navigator.share ? '<button type="button" class="btn btn-primary" data-b="share">Partager</button>' : '') +
      '<button type="button" class="btn ' + (navigator.share ? 'btn-ghost' : 'btn-primary') + '" data-b="dl">Télécharger l\'image</button>' +
      (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write ? '<button type="button" class="btn btn-ghost" data-b="copy">Copier</button>' : '');
  }
  function agir(quoi, cv, nom, titre) {
    blob(cv).then(function (bl) {
      if (!bl) return;
      if (quoi === 'dl') { telecharger(bl, nom); return; }
      if (quoi === 'copy') {
        navigator.clipboard.write([new ClipboardItem({ 'image/png': bl })]).then(function () { BK.UI.toast('Image copiée ✓', 'ok'); },
          function () { BK.UI.toast('Copie refusée par le navigateur : télécharge l\'image', 'err'); });
        return;
      }
      var f = new File([bl], nom, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: titre }).catch(function (err) { if (!err || err.name !== 'AbortError') telecharger(bl, nom); });
      } else telecharger(bl, nom);
    });
  }
  /** Nom de la bankroll affichée quand il y en a plusieurs ('' : la seule, ou le total). */
  function nomScope() {
    var sc = BK.Store.scope();
    return BK.Store.multi() && sc !== '*' ? (BK.Store.bankrolls().find(function (b) { return b.id === sc; }) || {}).nom || '' : '';
  }

  function ouvrir() {
    var body = BK.UI.modal('Partager mon bilan', '<div class="bilan">' +
      '<div class="chips" data-z="bper">' + PERIODES.map(function (p) { return '<button type="button" class="chip-b" data-b="p" data-k="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div>' +
      '<div class="checks"><label><input type="checkbox" data-z="beur"> Montrer les montants en euros</label></div>' +
      '<div class="bilan-img"><canvas data-z="bcv" width="' + W + '" height="' + H + '" role="img"></canvas></div>' +
      '<p class="hint" data-z="bmsg"></p>' +
      '<div class="row-btns" data-z="bact">' + boutons() +
      '</div><p class="hint">L\'image est faite sur ton appareil ; rien n\'est envoyé.</p></div>');
    if (!body) return;
    var cv = body.querySelector('[data-z=bcv]'), msg = body.querySelector('[data-z=bmsg]'), eur = body.querySelector('[data-z=beur]'), d = null;
    eur.checked = etat.euros;
    function rendre() {
      var S = BK.Store.vue();
      d = donnees(S, etat.p);
      body.querySelectorAll('[data-b=p]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.k === etat.p)); });
      var ok = d.n >= ST.MIN_PCT;
      body.querySelector('[data-z=bact]').hidden = !ok;
      body.querySelector('.bilan-img').hidden = !ok;
      msg.hidden = ok;
      msg.textContent = ok ? '' : 'Pas encore ' + ST.MIN_PCT + ' paris réglés sur cette période (' + d.n + ') : choisis une période plus longue.';
      if (!ok) return;
      var o = { euros: etat.euros, cur: S.settings.currency, demo: BK.Store.mode === 'demo', bk: nomScope() };
      dessiner(cv, d, o);
      etat.dernier = { nom: d.nom, n: d.n, euros: o.euros, demo: o.demo };
      cv.setAttribute('aria-label', 'Bilan ' + d.nom + ' : yield ' + U.pct(d.yield) + ' sur ' + d.n + ' paris');
    }
    body.addEventListener('click', function (e) {
      var b = e.target.closest('[data-b]');
      if (!b) return;
      if (b.dataset.b === 'p') { etat.p = b.dataset.k; rendre(); return; }
      agir(b.dataset.b, cv, nomFichier(d), 'Mon bilan · ' + d.nom);
    });
    eur.addEventListener('change', function () { etat.euros = eur.checked; rendre(); });
    // Une période trop courte : on prend la première qui a assez de paris.
    if (donnees(BK.Store.vue(), etat.p).n < ST.MIN_PCT) {
      var p = PERIODES.map(function (q) { return q[0]; }).filter(function (k) { return donnees(BK.Store.vue(), k).n >= ST.MIN_PCT; })[0];
      if (p) etat.p = p;
    }
    rendre();
    polices().then(function () { if (cv.isConnected && d && d.n >= ST.MIN_PCT) rendre(); });
  }

  BK.Bilan = {
    donnees: donnees, bornes: bornes, dessiner: dessiner, ouvrir: ouvrir, PERIODES: PERIODES, _etat: etat,
    // Pour les autres images du site (js/profil.js) et les fichiers (js/rapport.js).
    dessin: { W: W, H: H, M: M, C: C, SANS: SANS, cadre: cadre, fictif: fictif, rrect: rrect, texte: texte, tient: tient, police: police, signe: signe, couleur: couleur, polices: polices },
    boutons: boutons, agir: agir, telecharger: telecharger, nomScope: nomScope
  };
})(window.BK = window.BK || {});
