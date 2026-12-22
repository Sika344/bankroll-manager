/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — calculateur (BK.Outils)

   Cinq calculs, chacun sur un écran :
     mise     — une mise en €, en % de la bankroll et en unités (chaque champ
                remplit les autres), et la bankroll si ça gagne ou si ça perd ;
     value    — ta proba (ou ta cote juste) contre la cote proposée ; et les
                probas du marché une fois sa marge retirée ;
     kelly    — la mise de Kelly, entière ou fractionnée, bornée par ta limite ;
     repartir — plusieurs sélections, la mise partagée pour le même gain ;
     cotes    — cote ↔ probabilité ↔ fraction ↔ américaine.

   Rien n'est enregistré. Ouvert depuis un pari, « Utiliser cette mise » la
   reporte dans le champ du pari.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats, S = BK.Store, esc = U.esc, NB = '\u00a0';

  /* ── Calculs (sans écran : essayés à part) ────────────────────────────── */
  /** Avantage d'un pari : proba (0 à 1) × cote − 1. */
  function edge(p, o) { return p * o - 1; }
  /** Part de la bankroll selon Kelly (0 si pas de value), × la fraction choisie. */
  function kelly(p, o, fraction) {
    if (!(p > 0 && p < 1) || !(o > 1)) return 0;
    return Math.max(0, (p * o - 1) / (o - 1)) * (fraction || 1);
  }
  /** Cotes d'un même match → {marge, probas sans marge} (marge répartie au prorata), ou null. */
  function sansMarge(cotes) {
    var l = cotes.filter(function (o) { return o > 1; });
    if (l.length < 2) return null;
    var s = l.reduce(function (a, o) { return a + 1 / o; }, 0);
    return { marge: s - 1, probas: l.map(function (o) { return 1 / o / s; }) };
  }
  /** Une mise totale partagée entre plusieurs cotes pour le même retour : {mises, retour, gain, couverture}. */
  function repartir(total, cotes) {
    var s = cotes.reduce(function (a, o) { return a + 1 / o; }, 0);
    if (!(total > 0) || !cotes.length || cotes.some(function (o) { return !(o > 1); })) return null;
    var mises = cotes.map(function (o) { return Math.round(total / o / s * 100) / 100; });
    // L'arrondi au centime tombe sur la plus grosse mise : le total reste le bon.
    var ecart = +(total - mises.reduce(function (a, m) { return a + m; }, 0)).toFixed(2), i = mises.indexOf(Math.max.apply(null, mises));
    mises[i] = +(mises[i] + ecart).toFixed(2);
    return { mises: mises, retour: total / s, gain: total / s - total, couverture: s };
  }
  function pgcd(a, b) { return b ? pgcd(b, a % b) : a; }
  /** 2,50 → « 3/2 » (la fraction la plus simple à moins d'un centième). */
  function fraction(o) {
    var x = o - 1;
    if (!(x > 0)) return '';
    for (var d = 1; d <= 100; d++) { var n = Math.round(x * d); if (n > 0 && Math.abs(n / d - x) < (x < 0.2 ? x * 0.005 : 0.005)) { var g = pgcd(n, d); return n / g + '/' + d / g; } }
    return Math.round(x * 100) + '/100';
  }
  function americaine(o) { return !(o > 1) ? '' : o >= 2 ? '+' + Math.round((o - 1) * 100) : '−' + Math.round(100 / (o - 1)); }
  /** Cote décimale d'un texte : « 3/2 », « +150 », « -200 », « 2,5 » ; null si illisible. */
  function lireCote(t, type) {
    t = String(t || '').replace(/\s/g, '').replace(/−/g, '-');
    var m;
    if (type === 'frac') { m = t.match(/^(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)$/); return m && U.num(m[2]) > 0 ? 1 + U.num(m[1]) / U.num(m[2]) : null; }
    if (type === 'us') { m = t.match(/^([+-]?)(\d{2,5})$/); if (!m || +m[2] < 100) return null; return m[1] === '-' ? 1 + 100 / +m[2] : 1 + +m[2] / 100; }
    var v = U.num(t);
    if (type === 'pct') return v > 0 && v < 100 ? 100 / v : null;
    return v > 1 ? v : null;
  }

  /* ── Écran ────────────────────────────────────────────────────────────── */
  var ONGLETS = [['mise', 'Mise'], ['value', 'Value'], ['kelly', 'Kelly'], ['repartir', 'Répartir'], ['cotes', 'Cotes']];
  var FRACTIONS = [['0.25', 'Quart (prudent)'], ['0.5', 'Demi'], ['1', 'Entier']];
  var C = null;      // {onglet, corps, utiliser, bk, u, v : valeurs tapées}

  function ui() { return BK.UI; }
  function ico(n) { return ui().ico(n); }
  function cur() { return S.state.settings.currency; }
  function money(v, d) { return U.money(v, cur(), d); }
  function smoney(v, d) { return U.signMoney(v, cur(), d); }
  /** Valeur d'un champ : virgule, sans espaces ni zéros inutiles. */
  function champ(v, dec) { return v == null || !isFinite(v) ? '' : String(+(+v).toFixed(dec == null ? 2 : dec)).replace('.', ','); }
  function n(k) { return U.num(C.v[k]); }

  /** o : {onglet, mise, cote, proba, bk : id de la bankroll, utiliser : fn(mise), feuille : par-dessus une fenêtre}. */
  function ouvrir(o) {
    o = o || {};
    var vue = S.vue(o.bk), bk = ST.currentBankroll(vue);
    C = { onglet: o.onglet || (C && C.onglet) || 'mise', utiliser: o.utiliser || null, u: ST.unite(vue),
      v: { bk: champ(bk > 0 ? bk : null), mise: champ(o.mise), cote: o.cote > 1 ? String((+o.cote).toFixed(2)).replace('.', ',') : '', proba: champ(o.proba, 1), fraction: '0.25', total: champ(o.mise) || '20', cotes: ['', ''] } };
    var build = function (body) {
      C.corps = body;
      body.addEventListener('input', saisie);
      body.addEventListener('change', saisie);
      body.addEventListener('click', clic);
      dessiner();
    };
    if (o.feuille) ui().feuille('Calculateur', build); else ui().modal('Calculateur', build);
  }
  function f(nom, label, ph, extra) {
    return '<label class="f"><span>' + label + '</span><input data-c="' + nom + '" inputmode="decimal" autocomplete="off" value="' + esc(C.v[nom] || '') + '" placeholder="' + (ph || '') + '"' + (extra || '') + '></label>';
  }
  function dessiner() {
    var o = C.onglet, h = '<div class="ka"><div class="anav" role="tablist" aria-label="Calculateur">' + ONGLETS.map(function (t) {
      return '<button type="button" role="tab" data-o="' + t[0] + '" aria-selected="' + (t[0] === o) + '"><span>' + t[1] + '</span></button>';
    }).join('') + '</div>';
    if (o === 'mise') {
      h += '<div class="ka-g">' + f('bk', 'Bankroll (€)', '500') + f('cote', 'Cote', 'facultatif') + '</div>' +
        '<div class="ka-l">' + f('mise', 'Mise (€)', '10') + '<i>=</i>' + f('pct', '% de la bankroll', '2') + '<i>=</i>' + f('unites', 'Unités', '1') + '</div>' +
        (C.u > 0 ? '<div class="jrow-c ka-u">' + [0.5, 1, 2, 3].map(function (x) { return '<button type="button" class="chip-b" data-u="' + x + '">' + (x === 0.5 ? '½' : x) + NB + 'u</button>'; }).join('') + '<span class="hint">1' + NB + 'u = ' + money(C.u) + '</span></div>'
          : '<p class="hint">Règle ton unité dans Réglages pour compter en unités.</p>');
    } else if (o === 'value') {
      h += '<div class="ka-g">' + f('cote', 'Cote proposée', '2,10') + f('mise', 'Mise (€)', '10') + '</div><div class="ka-l a2">' + f('proba', 'Ta proba (%)', '52') + '<i>=</i>' + f('juste', 'Ta cote juste', '1,92') + '</div>';
    } else if (o === 'kelly') {
      h += '<div class="ka-g">' + f('cote', 'Cote proposée', '2,10') + f('proba', 'Ta proba (%)', '52') + f('bk', 'Bankroll (€)', '500') +
        '<label class="f"><span>Prudence</span><select data-c="fraction">' + FRACTIONS.map(function (x) { return '<option value="' + x[0] + '"' + (C.v.fraction === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label></div>';
    } else if (o === 'repartir') {
      h += '<div class="ka-g">' + f('total', 'Mise totale (€)', '20') + '</div><div class="ka-r">' + C.v.cotes.map(function (x, i) {
        return '<div class="ka-x"><label class="f"><span>Cote ' + (i + 1) + '</span><input data-i="' + i + '" inputmode="decimal" autocomplete="off" value="' + esc(x) + '" placeholder="' + ['2,40', '3,50', '6,00'][i % 3] + '"></label><b class="mono" data-m="' + i + '"></b>' +
          (C.v.cotes.length > 2 ? '<button type="button" class="q" data-r="' + i + '" aria-label="Retirer cette cote">' + ico('x') + '</button>' : '') + '</div>';
      }).join('') + '</div>' + (C.v.cotes.length < 6 ? '<button type="button" class="btn btn-sm btn-ghost" data-plus="1">' + ico('plus') + 'Une cote de plus</button>' : '');
    } else {
      h += '<div class="ka-g quatre">' + f('dec', 'Cote', '2,50') + f('imp', 'Probabilité (%)', '40') + f('frac', 'Fraction', '3/2', ' inputmode="text"') + f('us', 'Américaine', '+150', ' inputmode="text"') + '</div>';
    }
    h += '<div class="ka-out" data-z="out" aria-live="polite"></div>';
    if (o === 'value') {
      h += '<details class="more"' + (C.v.m1 || C.v.m2 ? ' open' : '') + '><summary>Partir des cotes du marché</summary><p class="hint">Tape les cotes d\'un même match chez un bookmaker : sa marge est retirée, il reste la vraie proba selon lui.</p>' +
        '<div class="ka-g trois">' + f('m1', 'Cote 1', '1,85') + f('mx', 'Nul', 'si possible') + f('m2', 'Cote 2', '1,95') + '</div><div data-z="marche"></div></details>';
    }
    h += (C.utiliser && (o === 'mise' || o === 'kelly' || o === 'value') ? '<div class="form-end"><button type="button" class="btn btn-primary" data-ok="1" disabled>Utiliser cette mise</button></div>' : '') + '</div>';
    C.corps.innerHTML = h;
    lier(null);
    resultats();
  }

  function poser(k, v) {
    C.v[k] = v;
    var x = C.corps.querySelector('[data-c="' + k + '"]');
    if (x && x !== document.activeElement) x.value = v;
  }
  /** Le champ touché remplit ceux qui disent la même chose. */
  function lier(k) {
    var bk = n('bk'), o = C.onglet;
    if (o === 'mise') {
      if (k === 'pct') poser('mise', n('pct') > 0 && bk > 0 ? champ(bk * n('pct') / 100) : '');
      if (k === 'unites') poser('mise', n('unites') > 0 && C.u > 0 ? champ(C.u * n('unites')) : '');
      var m = n('mise');
      if (k !== 'pct') poser('pct', m > 0 && bk > 0 ? champ(m / bk * 100) : '');
      if (k !== 'unites') poser('unites', m > 0 && C.u > 0 ? champ(m / C.u) : '');
    } else if (o === 'value') {
      if (k === 'juste') poser('proba', n('juste') > 1 ? champ(100 / n('juste'), 1) : '');
      else poser('juste', n('proba') > 0 && n('proba') < 100 ? champ(100 / n('proba')) : '');
    } else if (o === 'cotes' && k) {
      var c = lireCote(C.v[k], { dec: 'dec', imp: 'pct', frac: 'frac', us: 'us' }[k]);
      if (k !== 'dec') poser('dec', c ? champ(c, 2) : '');
      if (k !== 'imp') poser('imp', c ? champ(100 / c, 1) : '');
      if (k !== 'frac') poser('frac', c ? fraction(c) : '');
      if (k !== 'us') poser('us', c ? americaine(c) : '');
    }
  }
  function bloc(v, cls, sous) { return '<div class="ka-v"><b class="' + (cls || '') + '">' + v + '</b><span>' + sous + '</span></div>'; }
  function resultats() {
    var z = C.corps.querySelector('[data-z=out]'), o = C.onglet, h = '', bk = n('bk'), cote = n('cote'), p = n('proba') / 100, mise = n('mise');
    C.ok = null;
    if (o === 'mise') {
      if (mise > 0) {
        C.ok = mise;
        var lim = U.num(S.state.settings.maxStakePct), pc = bk > 0 ? mise / bk * 100 : null;
        if (cote > 1) h += bloc(smoney(mise * (cote - 1)), 'pos', 'si ça gagne' + (bk > 0 ? ', bankroll à ' + money(bk + mise * (cote - 1)) : '')) + bloc(smoney(-mise), 'neg', 'si ça perd' + (bk > 0 ? ', bankroll à ' + money(bk - mise) : ''));
        else if (pc != null) h += bloc(U.fr(pc, 2) + NB + '%', '', 'de ta bankroll : tu peux perdre cette mise ' + Math.floor(bk / mise) + ' fois avant zéro');
        if (pc != null && lim > 0 && pc > lim + 1e-9) h += '<p class="warnline">⚠️ Au-dessus de ta limite de ' + U.fr(lim, 1) + NB + '% par pari.</p>';
      } else h = '<p class="hint">Tape un montant, un pourcentage ou un nombre d\'unités : les deux autres suivent.</p>';
    } else if (o === 'value') {
      if (cote > 1 && p > 0 && p < 1) {
        var e = edge(p, cote);
        if (mise > 0) C.ok = mise;
        h += bloc(U.pct(e * 100), e > 0 ? 'pos' : 'neg', e > 0.0005 ? 'de value : la cote paie plus que ton estimation' : e < -0.0005 ? 'pas de value : la cote paie moins que ton estimation' : 'pile au juste prix') +
          bloc(U.odds(1 / p), '', 'la cote minimale à prendre avec ' + U.fr(p * 100, 1) + NB + '% de chances') +
          (mise > 0 ? bloc(smoney(e * mise), e > 0 ? 'pos' : 'neg', 'en moyenne par pari de ' + money(mise)) : '');
      } else h = '<p class="hint">La cote dit que le pari passe ' + (cote > 1 ? U.fr(100 / cote, 1) + NB + '% du temps. Et toi, tu dirais combien' + NB + '?' : 'un certain nombre de fois sur 100. Si tu penses qu\'il passe plus souvent, il y a de la value.') + '</p>';
      marche();
    } else if (o === 'kelly') {
      if (cote > 1 && p > 0 && p < 1) {
        var fr = U.num(C.v.fraction) || 0.25, k = kelly(p, cote, fr), max = U.num(S.state.settings.maxStakePct), borne = max > 0 && k * 100 > max;
        var part = borne ? max / 100 : k;
        if (!(k > 0)) h += bloc('0' + NB + '€', 'neg', 'pas de value à cette cote (il faudrait ' + U.odds(1 / p) + ' au moins) : Kelly dit de passer');
        else {
          if (bk > 0) { C.ok = Math.round(bk * part * 100) / 100; h += bloc(money(bk * part), 'pos', 'mise conseillée' + (C.u > 0 ? ', soit ' + U.fr(bk * part / C.u, 1) + NB + 'u' : '')); }
          h += bloc(U.fr(part * 100, 2) + NB + '%', '', 'de ta bankroll' + (borne ? ', ramenée à ta limite par pari' : fr < 1 ? ' (Kelly entier : ' + U.fr(k / fr * 100, 1) + NB + '%)' : ''));
          // Cinq points d'erreur sur la proba : la mise change-t-elle du tout au tout ?
          var bas = kelly(Math.max(0.001, p - 0.05), cote, fr);
          h += '<p class="hint">Si tu te trompes de 5 points (' + U.fr(p * 100 - 5, 0) + NB + '% au lieu de ' + U.fr(p * 100, 0) + NB + '%), Kelly dirait ' + (bas > 0 ? U.fr(bas * 100, 2) + NB + '%' : 'de ne pas jouer') + '. D\'où le quart de Kelly, plus prudent.</p>';
        }
      } else h = '<p class="hint">Kelly calcule la part de bankroll à miser selon ton avantage. Il ne vaut que ce que vaut ta proba.</p>';
    } else if (o === 'repartir') {
      var cs = C.v.cotes.map(U.num).map(function (x) { return x > 1 ? x : null; }), pleines = cs.filter(Boolean), r = pleines.length >= 2 ? repartir(n('total'), pleines) : null, j = 0;
      cs.forEach(function (x, i) { var b = C.corps.querySelector('[data-m="' + i + '"]'); if (b) b.textContent = r && x ? money(r.mises[j++]) : ''; });
      if (r) {
        h += bloc(smoney(r.gain), r.gain >= 0 ? 'pos' : 'neg', 'quelle que soit celle qui passe (retour ' + money(r.retour) + ')') +
          (r.gain < 0 ? '<p class="warnline">⚠️ Ces cotes couvrent ' + U.fr(r.couverture * 100, 0) + NB + '% : tu perds dans tous les cas. Enlève une sélection ou trouve mieux payé.</p>'
            : '<p class="hint">Si aucune ne passe, tu perds ' + money(n('total')) + '. Ces cotes couvrent ' + U.fr(r.couverture * 100, 0) + NB + '% des issues, selon elles.</p>');
      } else h = '<p class="hint">Plusieurs sélections sur le même événement, une seule peut passer : la mise est partagée pour gagner pareil dans chaque cas.</p>';
    } else {
      var d = n('dec');
      h = d > 1 ? bloc(U.fr(100 / d, 1) + NB + '%', '', 'du temps, c\'est ce que dit cette cote') + bloc(money(10 * d), '', 'pour 10' + NB + '€ misés, mise comprise') : '';
      h += '<div class="ka-t">' + [1.2, 1.4, 1.5, 1.7, 1.85, 2, 2.5, 3, 4, 5, 8, 10].map(function (x) { return '<button type="button" data-dec="' + x + '"><b class="mono">' + U.odds(x) + '</b><span class="mono">' + U.fr(100 / x, 0) + NB + '%</span></button>'; }).join('') + '</div>';
    }
    z.innerHTML = h;
    var ok = C.corps.querySelector('[data-ok]');
    if (ok) { ok.disabled = !(C.ok > 0); ok.textContent = C.ok > 0 ? 'Utiliser cette mise (' + money(C.ok) + ')' : 'Utiliser cette mise'; }
  }
  function marche() {
    var z = C.corps.querySelector('[data-z=marche]'); if (!z) return;
    var a = n('m1'), x = n('mx'), b = n('m2'), l = x > 1 ? [a, x, b] : [a, b], r = a > 1 && b > 1 ? sansMarge(l) : null;
    if (!r) { z.innerHTML = ''; return; }
    var noms = x > 1 ? ['1', 'Nul', '2'] : ['1', '2'];
    z.innerHTML = '<p class="hint">Marge du bookmaker : ' + U.fr(r.marge * 100, 1) + NB + '%</p><div class="jrow-c">' + r.probas.map(function (p, i) {
      return '<button type="button" class="chip-b" data-p="' + (p * 100).toFixed(1) + '">' + noms[i] + ' : ' + U.fr(p * 100, 1) + NB + '%</button>';
    }).join('') + '</div><p class="hint">Touche une proba pour la mettre à la place de la tienne.</p>';
  }

  function saisie(e) {
    var t = e.target, k = t.dataset.c;
    // Un champ quitté (« change ») a déjà été lu lettre par lettre : tout redessiner à cet instant
    // enlèverait le bouton sous le doigt, et le geste serait perdu.
    if (e.type === 'change' && t.tagName !== 'SELECT') return;
    if (t.dataset.i != null) C.v.cotes[+t.dataset.i] = t.value;
    else if (k) { C.v[k] = t.value; lier(k); }
    else return;
    resultats();
  }
  function clic(e) {
    var b = e.target.closest('button');
    if (!b) return;
    var d = b.dataset;
    if (d.o) { C.onglet = d.o; dessiner(); var t = C.corps.querySelector('[data-o="' + d.o + '"]'); if (t) t.focus({ preventScroll: true }); }
    else if (d.u) { poser('mise', champ(C.u * +d.u)); lier('mise'); resultats(); }
    else if (d.plus) { C.v.cotes.push(''); dessiner(); }
    else if (d.r != null) { C.v.cotes.splice(+d.r, 1); dessiner(); }
    else if (d.p) { poser('proba', d.p.replace('.', ',')); lier('proba'); resultats(); }
    else if (d.dec) { poser('dec', champ(+d.dec)); lier('dec'); resultats(); }
    else if (d.ok && C.ok > 0 && C.utiliser) { var fn = C.utiliser, m = C.ok; ui().fermerFeuille(); fn(m); }
  }

  BK.Outils = { ouvrir: ouvrir, edge: edge, kelly: kelly, sansMarge: sansMarge, repartir: repartir, fraction: fraction, americaine: americaine, lireCote: lireCote };
})(window.BK = window.BK || {});
