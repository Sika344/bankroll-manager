/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — photo d'un ticket papier (BK.Papier)

   Un ticket de bureau de tabac pris en photo n'a rien d'une capture d'écran : une table derrière, une ombre, le papier
   de travers ou bombé, l'encre pâle, le téléphone tenu dans l'autre sens. feuilles(img) rend chaque ticket de la photo
   seul, droit, noir sur blanc, prêt pour la lecture (js/ocr.js), que js/recu.js comprend ensuite. Tout se passe dans la
   page, comme pour les captures : la photo ne quitte pas le téléphone.

   photo(img) dit si l'image vient d'un appareil photo. L'écran d'une appli tient en deux ou trois couleurs, posées en
   aplats : des dizaines de points de suite exactement pareils, presque partout. Une photo, même lissée par le téléphone
   ou tassée par une messagerie, n'a jamais les deux à la fois. Dans le doute, c'est une photo : js/ocr.js essaie les deux.

   Dans l'ordre :
   1. fond() : le blanc du papier en chaque point, ombres comprises ; l'encre est ce qui est plus sombre que lui ;
   2. taches() : les lettres, une par une ; celles d'un logo, claires sur un bloc sombre, sont mises de côté (logo()) ;
   3. papiers() : les cases qui forment un même papier ; ses lettres disent où il est, le reste de la photo est ignoré ;
   4. sens() puis bosse() : la direction des lignes, et la courbe qui les rend droites ;
   5. rendu() : le ticket redressé, l'encre poussée au noir, le papier au blanc. Il s'arrête où s'arrêtent les lignes, pas
      où s'arrête le gros du texte : la colonne des cotes est souvent loin du reste (bord()). La FDJ imprime son logo,
      couché, dans les deux marges : lu, il collerait des lettres aux lignes, il reste dehors. Les filets qui séparent les
      paris sont effacés (traits()) : la lecture en ferait une ligne de lettres.
   À l'endroit ou à l'envers, les lignes ont le même sens : c'est la lecture qui tranche (retourne()).
   Pas de « ctx.filter » (Safari l'ignore), pas plus de 12 millions de points (un canevas d'iPhone reste vide au-delà).
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var CASE = 16, COTE = 1600;

  function toile(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function gris(d, n) { var g = new Uint8Array(n); for (var i = 0, j = 0; i < n; i++, j += 4) g[i] = (d[j] * 54 + d[j + 1] * 183 + d[j + 2] * 19) >> 8; return g; }
  function mediane(l, q) { l = l.slice().sort(function (a, b) { return a - b; }); return l.length ? l[Math.min(l.length - 1, Math.floor(l.length * q))] : 0; }

  /** Le plus clair des points à moins de r, en ligne puis en colonne : trois comparaisons par point, quel que soit r. */
  function clair(g, w, h, r) {
    var k = 2 * r + 1, n = w + 2 * r, t = new Uint8Array(w * h), A = new Uint8Array(n), B = new Uint8Array(n), x, y, i, v;
    for (y = 0; y < h; y++) {
      var o = y * w - r;
      for (i = 0; i < n; i++) { v = i >= r && i < n - r ? g[o + i] : 0; A[i] = i % k && A[i - 1] > v ? A[i - 1] : v; }
      for (i = n - 1; i >= 0; i--) { v = i >= r && i < n - r ? g[o + i] : 0; B[i] = i < n - 1 && (i + 1) % k && B[i + 1] > v ? B[i + 1] : v; }
      for (x = 0, i = y * w; x < w; x++, i++) t[i] = B[x] > A[x + 2 * r] ? B[x] : A[x + 2 * r];
    }
    var m = h + 2 * r, P = new Uint8Array(m * w), Q = new Uint8Array(m * w), s = new Uint8Array(w * h), a, b;
    for (y = 0; y < m; y++) { a = y * w; b = (y - r) * w; for (x = 0; x < w; x++) { v = y >= r && y < m - r ? t[b + x] : 0; P[a + x] = y % k && P[a - w + x] > v ? P[a - w + x] : v; } }
    for (y = m - 1; y >= 0; y--) { a = y * w; b = (y - r) * w; for (x = 0; x < w; x++) { v = y >= r && y < m - r ? t[b + x] : 0; Q[a + x] = y < m - 1 && (y + 1) % k && Q[a + w + x] > v ? Q[a + w + x] : v; } }
    for (y = 0; y < h; y++) { a = y * w; b = (y + 2 * r) * w; for (x = 0; x < w; x++) s[a + x] = Q[a + x] > P[b + x] ? Q[a + x] : P[b + x]; }
    return s;
  }
  /** Le grain de la photo adouci : sans lui, un point plus clair que ses voisins passerait pour du papier plus blanc. */
  function doux(g, w, h) {
    var l = new Uint8Array(w * h), x, y, i;
    for (y = 0, i = 0; y < h; y++) for (x = 0; x < w; x++, i++) l[i] = x && y && x < w - 1 && y < h - 1 ? (g[i] * 4 + (g[i - 1] + g[i + 1] + g[i - w] + g[i + w]) * 2 + g[i - w - 1] + g[i - w + 1] + g[i + w - 1] + g[i + w + 1] + 8) >> 4 : g[i];
    return l;
  }
  /** Le blanc du papier en chaque point : la photo dont on a effacé tout trait sombre plus fin que 2r + 1 points. Le bord net d'une ombre reste à sa place. */
  function fond(g, w, h, r) {
    var i, n = w * h, l = clair(g, w, h, r);
    for (i = 0; i < n; i++) l[i] = 255 - l[i];
    l = clair(l, w, h, r);
    for (i = 0; i < n; i++) l[i] = 255 - l[i];
    return l;
  }

  /** Les taches d'encre : [gauche, haut, droite, bas, points, noirceur moyenne] de chacune. */
  function taches(g, W, w, h, seuil) {
    var n = w * h, E = new Uint8Array(n), pile = new Int32Array(n), R = [], i;
    for (i = 0; i < n; i++) E[i] = W[i] > 24 && g[i] < W[i] * seuil - 2 ? 1 : 0;
    for (i = 0; i < n; i++) {
      if (E[i] !== 1) continue;
      var k = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, a = 0, q = 0;
      pile[k++] = i; E[i] = 2;
      while (k) {
        var p = pile[--k], x = p % w, y = (p / w) | 0; a++; q += g[p] / W[p];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (var Y = y ? y - 1 : 0; Y <= y + 1 && Y < h; Y++) for (var X = x ? x - 1 : 0; X <= x + 1 && X < w; X++) { var z = Y * w + X; if (E[z] === 1) { E[z] = 2; pile[k++] = z; } }
      }
      R.push([x0, y0, x1, y1, a, q / a]);
    }
    return R;
  }
  function grand(t) { return Math.max(t[2] - t[0], t[3] - t[1]) + 1; }
  function petit(t) { return Math.min(t[2] - t[0], t[3] - t[1]) + 1; }
  function lettre(t) { var g = grand(t), p = petit(t); return g >= 7 && g <= 110 && p >= 2 && g / p < 7 && t[4] > 14 && t[4] / (g * p) > .13; }
  /** Un morceau de logo plutôt qu'une lettre : autour de lui, le fond est plus sombre que le blanc qui le touche (« FDJ » en blanc sur un pavé bleu, dans la marge). */
  function logo(t, g, W, w, h) {
    var x = (t[0] + t[2]) >> 1, y = (t[1] + t[3]) >> 1, r = Math.max(8, Math.round(grand(t) * 1.3)), pas = Math.max(1, r >> 3), c = W[y * w + x] * .62, n = 0, s = 0;
    for (var Y = Math.max(0, y - r); Y <= y + r && Y < h; Y += pas) for (var X = Math.max(0, x - r); X <= x + r && X < w; X += pas) { n++; if (g[Y * w + X] < c) s++; }
    return s > n * .45;
  }
  /** Une lettre plutôt qu'un tiret, un « l » ou une barre de code. */
  function pleine(t) { return petit(t) / grand(t) > .36; }
  /** La hauteur des lettres : la taille qui revient le plus, les grandes comptant plus que les petites (un ticket a parfois plus de points de séparation que de lettres). */
  function hauteur(S) {
    var G = S.filter(pleine).map(grand), best = 0, H = 0, pres = function (g) { return g > H * .8 && g < H * 1.25; };
    for (var h = 8; h < 110; h *= 1.08) { var s = 0; G.forEach(function (g) { if (g > h * .8 && g < h * 1.25) s += g; }); if (s > best) { best = s; H = h; } }
    return mediane(G.filter(pres), .5);
  }

  /** Les lettres qui en ont d'autres à côté d'elles : le grain d'une table ou d'un tissu fait des taches isolées. */
  function ecrites(S) {
    var H = hauteur(S), pas = H * 1.9, G = {}, cle = function (t) { return Math.floor((t[0] + t[2]) / 2 / pas) + ':' + Math.floor((t[1] + t[3]) / 2 / pas); };
    if (!H) return [];
    S.forEach(function (t) { (G[cle(t)] = G[cle(t)] || []).push(t); });
    return S.filter(function (t) {
      var x = (t[0] + t[2]) / 2, y = (t[1] + t[3]) / 2, a = Math.floor(x / pas), b = Math.floor(y / pas), n = 0;
      for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) (G[(a + i) + ':' + (b + j)] || []).forEach(function (o) { var p = (o[0] + o[2]) / 2 - x, q = (o[1] + o[3]) / 2 - y; if (o !== t && p * p + q * q < pas * pas) n++; });
      return n > 1;
    });
  }

  /** La photo en cases : leur ton clair, leur couleur, et le morceau de même matière auquel chacune appartient. */
  function cases(d, g, W, w, h) {
    var cw = Math.ceil(w / CASE), ch = Math.ceil(h / CASE), n = cw * ch, L = new Float32Array(n), T = new Float32Array(n * 2), N = new Int32Array(n).fill(-1), hist = new Uint32Array(256), M = [], x, y, i, c;
    for (var cy = 0; cy < ch; cy++) for (var cx = 0; cx < cw; cx++) {
      var x0 = cx * CASE, y0 = cy * CASE, x1 = Math.min(w, x0 + CASE), y1 = Math.min(h, y0 + CASE), k = 255, s = 0, seuil = (x1 - x0) * (y1 - y0) * .15, r = 0, v = 0, b = 0;
      hist.fill(0);
      for (y = y0; y < y1; y++) for (x = x0; x < x1; x++) hist[W[y * w + x]]++;
      // Le ton que 15 % de la case dépasse : une case à cheval sur le bord du ticket est du papier, ou de la table, jamais un mélange.
      while (k > 0 && (s += hist[k]) < seuil) k--;
      for (y = y0; y < y1; y++) for (x = x0; x < x1; x++) { i = y * w + x; if (g[i] >= k * .92) { i *= 4; r += d[i]; v += d[i + 1]; b += d[i + 2]; } }
      c = cy * cw + cx; L[c] = k; T[c * 2] = r / (r + v + b || 1); T[c * 2 + 1] = b / (r + v + b || 1);
    }
    var loin = function (a, b) { return L[a] > 30 && L[b] > 30 ? Math.max(Math.abs(T[a * 2] - T[b * 2]), Math.abs(T[a * 2 + 1] - T[b * 2 + 1])) : 0; };
    for (var z = 0; z < n; z++) {
      if (N[z] >= 0) continue;
      var pile = [z], id = M.length; N[z] = id; M.push({ graine: z, n: 0, lettres: [], bords: {} });
      while (pile.length) {
        var p = pile.pop(); x = p % cw; M[id].n++;
        [x < cw - 1 ? p + 1 : -1, x ? p - 1 : -1, p + cw < n ? p + cw : -1, p - cw].forEach(function (q) {
          if (q < 0 || N[q] === id) return;
          var tient = Math.abs(L[p] - L[q]) <= Math.max(L[p], L[q]) * .13 + 2 && loin(p, q) < .025 && loin(z, q) < .045;
          if (N[q] < 0) { if (tient) { N[q] = id; pile.push(q); } }
          else { M[id].bords[N[q]] = (M[id].bords[N[q]] || 0) + 1; M[N[q]].bords[id] = (M[N[q]].bords[id] || 0) + 1; }
        });
      }
    }
    return { w: cw, h: ch, N: N, M: M, loin: loin, L: L };
  }
  /** Les papiers de la photo, le plus écrit d'abord : [{dans: Uint8Array par case, lettres}]. */
  function papiers(C, T, autres) {
    var M = C.M, ou = function (t) { return Math.floor((t[1] + t[3]) / 2 / CASE) * C.w + Math.floor((t[0] + t[2]) / 2 / CASE); }, chef = M.map(function (m, i) { return i; });
    var tete = function (i) { while (chef[i] !== i) i = chef[i]; return i; };
    T.forEach(function (t) { M[C.N[ou(t)]].lettres.push(t); });
    // L'ombre nette d'un téléphone coupe le papier en deux morceaux de même couleur, écrits tous les deux, qui se touchent.
    M.forEach(function (m, i) {
      if (m.lettres.length < 8) return;
      Object.keys(m.bords).forEach(function (j) { if (m.bords[j] >= 3 && M[j].lettres.length >= 8 && C.loin(m.graine, M[j].graine) < .05) chef[tete(+j)] = tete(i); });
    });
    var R = {};
    M.forEach(function (m, i) { var c = tete(i), r = R[c] = R[c] || { lettres: [], ids: {} }; r.lettres = r.lettres.concat(m.lettres); r.ids[i] = 1; });
    var l = Object.keys(R).map(function (c) { return R[c]; }).filter(function (r) { return r.lettres.length >= 12 && (r.lettres = ecrites(r.lettres)).length >= 12; }).sort(function (a, b) { return b.lettres.length - a.lettres.length; });
    // Le papier est ce que la photo a de plus clair ; une table qui a l'air écrite est plus sombre que lui.
    l.forEach(function (r) { r.clair = mediane(r.lettres.map(function (t) { return C.L[ou(t)]; }), .5); });
    var c0 = Math.max.apply(null, l.map(function (r) { return r.clair; }));
    l = l.filter(function (r) { return r.clair > c0 * .5; });
    return l.filter(function (r) { return r.lettres.length >= l[0].lettres.length * .3; }).slice(0, 6).map(function (r) {
      var D = new Uint8Array(C.w * C.h), i, x, y;
      for (i = 0; i < D.length; i++) if (r.ids[C.N[i]]) D[i] = 1;
      // Un trou dans le papier (un logo plein, un tampon) reste du papier.
      for (y = 1; y < C.h - 1; y++) for (x = 1; x < C.w - 1; x++) { i = y * C.w + x; if (!D[i] && D[i - 1] + D[i + 1] + D[i - C.w] + D[i + C.w] > 2) D[i] = 1; }
      return { dans: D, lettres: r.lettres, autres: autres.filter(function (t) { return D[ou(t)]; }) };
    });
  }

  /** La direction des lignes, en degrés (de -90 à 90) : celle des lettres voisines, puis celle qui les range le mieux en lignes. */
  function sens(P, H) {
    var pas = H * 3, grille = {}, bins = new Float32Array(90), i, j;
    P.forEach(function (p, k) { var c = Math.floor(p[0] / pas) + ':' + Math.floor(p[1] / pas); (grille[c] = grille[c] || []).push(k); });
    P.forEach(function (p, k) {
      var a = Math.floor(p[0] / pas), b = Math.floor(p[1] / pas), v = [];
      for (i = -1; i <= 1; i++) for (j = -1; j <= 1; j++) (grille[(a + i) + ':' + (b + j)] || []).forEach(function (q) { if (q === k) return; var dx = P[q][0] - p[0], dy = P[q][1] - p[1], d = Math.sqrt(dx * dx + dy * dy); if (d < H * 2.2 && d > H * .2) v.push([d, dx, dy]); });
      v.sort(function (m, n) { return m[0] - n[0]; }).slice(0, 2).forEach(function (m) { bins[Math.floor((Math.atan2(m[2], m[1]) * 180 / Math.PI + 360) / 2) % 90]++; });
    });
    var top = -1, A = 0;
    for (i = 0; i < 90; i++) { var s = 0; for (j = -3; j <= 3; j++) s += bins[(i + j + 90) % 90] * (4 - Math.abs(j)); if (s > top) { top = s; A = i * 2 + 1; } }
    var affine = function (c, large, p) {
      var m = -1, r = c;
      for (var a = c - large; a <= c + large + 1e-6; a += p) {
        var q = a * Math.PI / 180, sn = Math.sin(q), cs = Math.cos(q), hb = {}, e = 0;
        P.forEach(function (o) { var k = Math.floor((o[1] * cs - o[0] * sn) / H / .3); hb[k] = (hb[k] || 0) + 1; });
        for (var k in hb) { var z = hb[k] + .5 * (hb[+k + 1] || 0); e += z * z; }
        if (e > m) { m = e; r = a; }
      }
      return r;
    };
    A = affine(affine(A, 10, 1), 1, .2);
    return A > 90 ? A - 180 : A;
  }

  /** Le papier bombé, ou vu de biais : ce qu'il faut ajouter à la hauteur, en hauteurs de lettre, pour que chaque ligne soit droite.
   *  X et Y vont de -1 à 1 sur le ticket ; réglages : X, X², XY, X²Y, X³. */
  function courbe(c, X, Y) { return X * (c[0] + c[2] * Y + X * (c[1] + c[3] * Y + c[4] * X)); }
  function bosse(u, v, H) {
    var u0 = Math.min.apply(null, u), u1 = Math.max.apply(null, u), v0 = Math.min.apply(null, v), v1 = Math.max.apply(null, v), n = u.length, P = .28, i;
    var X = u.map(function (z) { return (z - u0) / (u1 - u0 || 1) * 2 - 1; }), Y = v.map(function (z) { return (z - v0) / (v1 - v0 || 1) * 2 - 1; }), nb = Math.ceil((v1 - v0) / H / P) + 80, hb = new Float32Array(nb);
    // Des lignes droites : beaucoup de lettres à la même hauteur, rien entre deux.
    var note = function (c) {
      hb.fill(0);
      for (i = 0; i < n; i++) { var k = (v[i] - v0) / H / P + 40 - courbe(c, X[i], Y[i]) / P, a = Math.floor(k), f = k - a; if (a >= 0 && a < nb - 1) { hb[a] += 1 - f; hb[a + 1] += f; } }
      var e = 0; for (i = 0; i < nb - 1; i++) { var z = hb[i] + .6 * hb[i + 1]; e += z * z; }
      return e - n * (Math.abs(c[1]) * .024 + Math.abs(c[2]) * .024 + Math.abs(c[3]) * .06 + Math.abs(c[4]) * .06);
    };
    var best = [0, 0, 0, 0, 0], m = note(best), essai = function (c) { var e = note(c); if (e > m) { m = e; best = c; return true; } return false; };
    for (var a = -4; a <= 4; a += .5) for (var b = -4; b <= 4; b += .5) for (var d = -1; d <= 1; d += .5) essai([d, a, b, 0, 0]);
    for (var pas = .4; pas > .04; pas /= 2) for (var t = 0; t < 6; t++) { var mieux = false; for (var k = 0; k < 5; k++) [-1, 1].forEach(function (s) { var c = best.slice(); c[k] += s * pas; if (essai(c)) mieux = true; }); if (!mieux) break; }
    return { c: best, u0: u0, u1: u1, v0: v0, v1: v1 };
  }

  /** Les hauteurs du ticket droit où il n'y a rien à lire : un trait de points entre deux paris, un code-barres. Lus, ils donnent des lignes de charabia. */
  function bandes(T, cs, sn, F, H, k, v0, h) {
    var vide = new Uint8Array(h), mots = new Uint8Array(h), points = [], barres = [], y;
    T.forEach(function (t) {
      var x = (t[0] + t[2]) / 2, z = (t[1] + t[3]) / 2, u = x * cs + z * sn, v = z * cs - x * sn, g = grand(t), p = petit(t);
      if (u < F.u0 - H || u > F.u1 + H) return;
      var Y = v - courbe(F.c, (u - F.u0) / (F.u1 - F.u0 || 1) * 2 - 1, (v - F.v0) / (F.v1 - F.v0 || 1) * 2 - 1) * H - v0;
      if (g < H * .6 && t[4] > 2) points.push(Y);
      else if (g > H * 2 && p / g < .34) barres.push([Y - g / 2, Y + g / 2]);
      else if (g >= H * .6) for (y = Math.max(0, Math.floor((Y - Math.min(g, H * 1.6) / 2) * k)); y < Math.min(h, (Y + Math.min(g, H * 1.6) / 2) * k); y++) mots[y] = 1;
    });
    var efface = function (a, b) { for (y = Math.max(0, Math.floor(a * k)); y < Math.min(h, b * k); y++) if (!mots[y]) vide[y] = 1; };
    points.forEach(function (Y) { if (points.filter(function (o) { return Math.abs(o - Y) < H * .2; }).length > 14) efface(Y - H * .28, Y + H * .28); });
    if (barres.length > 9) barres.forEach(function (b) { if (barres.filter(function (o) { return Math.abs(o[0] - b[0]) < H * .7 && Math.abs(o[1] - b[1]) < H * .7; }).length > 9) efface(b[0] - H * .2, b[1] + H * .2); });
    return vide;
  }

  /** Les traits entre les parties du ticket, effacés : la lecture les prend pour une ligne de lettres, et saute parfois celle qui les touche. Aucune lettre n'est aussi large. */
  function traits(D, w, h, H) {
    var mini = H * 6, bout = Math.max(2, Math.round(H * .12)), x, y, i, z;
    for (y = 0; y < h; y++) {
      var d = -1, f = -9;
      for (x = 0; x <= w; x++) {
        if (x < w && D[(y * w + x) * 4] < 150) { if (d < 0) d = x; f = x; continue; }
        if (d < 0 || (x < w && x - f < 4)) continue;
        if (f - d > mini) for (i = d; i <= f; i++) for (z = Math.max(0, y - bout); z <= y + bout && z < h; z++) { var p = (z * w + i) * 4; D[p] = D[p + 1] = D[p + 2] = 255; }
        d = -1;
      }
    }
  }
  /** Où finit le texte, à droite (s = 1) ou à gauche (s = -1 : rendu en négatif).
   *  Une colonne de cotes n'a que trois chiffres par pari, noyés parmi des centaines de lettres : ce qui suit une lettre, sur sa ligne, en fait partie.
   *  Les dessins des marges (le logo, « REÇU DE JEU » couché) n'en sont pas : un ou deux signes de large, du blanc entre eux et le texte sur toute la hauteur, et ils ne suivent pas ses lignes. */
  function bord(T, H, cs, sn, F, u, V, s) {
    var b = s > 0 ? mediane(u, .996) : -mediane(u, .004), l = [], E = [], i, j, aligne = function (p) { for (var n = 0, k = 0; k < V.length && n < 4; k++) if (Math.abs(V[k] - p[1]) < H * .3 && s * u[k] < p[0] - H * 2) n++; return n > 3; };
    T.forEach(function (t) {
      var g = grand(t), x = (t[0] + t[2]) / 2, y = (t[1] + t[3]) / 2, a = x * cs + y * sn, z = y * cs - x * sn;
      if (g >= H * .45 && g <= H * 1.6 && !t[6]) l.push([s * a, z - courbe(F.c, (a - F.u0) / (F.u1 - F.u0 || 1) * 2 - 1, (z - F.v0) / (F.v1 - F.v0 || 1) * 2 - 1) * H]);
    });
    l.sort(function (p, q) { return p[0] - q[0]; }).forEach(function (p) {
      if (p[0] > b) {
        for (j = E.length - 1; j >= 0 && E[j][0] > p[0] - H * 2.4; j--) if (E[j][0] < p[0] - H * .3 && Math.abs(E[j][1] - p[1]) < H * .35) { b = p[0]; break; }
        if (p[0] > b) return;
      }
      E.push(p);
    });
    if (E.length) b = E[E.length - 1][0];
    for (var tour = 0; tour < 3; tour++) {
      var fin = E.length - 1, suivent = 0;
      for (i = fin; i > 0 && E[i][0] - E[i - 1][0] < H * 2 && b - E[i - 1][0] < H * 3; i--);
      if (i < 1 || E[i][0] - E[i - 1][0] < H * 2) break;
      for (j = i; j <= fin; j++) suivent += aligne(E[j]);
      if (suivent > (fin - i + 1) * .65) break;
      E.length = i; b = E[i - 1][0];
    }
    return b;
  }
  /** Un papier de la photo → {canvas, angle, lettres, haut, x, y}, ou null. w, h : la photo réduite où les lettres ont été cherchées. */
  function rendu(img, w, h, P, C) {
    var S = P.lettres, H = hauteur(S);
    if (!H) return null;
    S = S.filter(function (t) { var g = grand(t); return g > H * .45 && g < H * 2.4 && (pleine(t) || g > H * .7); });
    if (S.length < 12) return null;
    var pts = S.map(function (t) { return [(t[0] + t[2]) / 2, (t[1] + t[3]) / 2]; }), A = sens(pts, H), q = A * Math.PI / 180, cs = Math.cos(q), sn = Math.sin(q);
    var u = pts.map(function (p) { return p[0] * cs + p[1] * sn; }), v = pts.map(function (p) { return p[1] * cs - p[0] * sn; }), F = bosse(u, v, H), m = H * 1.6;
    // Du texte est rangé en lignes : chaque lettre en a d'autres à sa hauteur, tout près.
    var V = v.map(function (z, i) { return z - courbe(F.c, (u[i] - F.u0) / (F.u1 - F.u0 || 1) * 2 - 1, (z - F.v0) / (F.v1 - F.v0 || 1) * 2 - 1) * H; });
    if (V.filter(function (z, i) { var n = 0; for (var j = 0; j < V.length && n < 4; j++) if (Math.abs(V[j] - z) < H * .35 && Math.abs(u[j] - u[i]) < H * 6) n++; return n > 3; }).length < V.length * .5) return null;
    var v0 = mediane(v, .004) - m, v1 = mediane(v, .996) + m, b0 = -bord(P.autres, H, cs, sn, F, u, V, -1), b1 = bord(P.autres, H, cs, sn, F, u, V, 1), u0 = b0 - m, u1 = b1 + m;
    // Des lettres de 30 points de haut, sans agrandir la photo d'origine plus de deux fois.
    var k = Math.min(30 / H, 2 * img.width / w, 2200 / (u1 - u0), Math.sqrt(12e6 / ((u1 - u0) * (v1 - v0)))), W2 = Math.round((u1 - u0) * k), H2 = Math.round((v1 - v0) * k);
    var o = toile(W2, H2), z = o.getContext('2d', { willReadFrequently: true }), X, Y, i;
    z.fillStyle = '#fff'; z.fillRect(0, 0, W2, H2);
    z.imageSmoothingEnabled = true; z.imageSmoothingQuality = 'high';
    z.setTransform(cs * k, -sn * k, sn * k, cs * k, -u0 * k, -v0 * k);
    z.drawImage(img, 0, 0, w, h);
    z.setTransform(1, 0, 0, 1, 0, 0);
    var im = z.getImageData(0, 0, W2, H2), D = im.data, g = doux(gris(D, W2 * H2), W2, H2), B = fond(g, W2, H2, Math.max(6, Math.round(H * k * .26))), vide = bandes(P.autres, cs, sn, F, H, k, v0, H2);
    // L'encre de ce ticket : noire, ou pâlie. Ce qu'elle a de plus clair va au noir, ce que le papier a de plus sombre au blanc.
    var encre = Math.min(.9, mediane(S.map(function (t) { return t[5]; }), .5)), bas = encre - .5 * (1 - encre), haut = 1 - .25 * (1 - encre);
    for (X = 0; X < W2; X++) {
      var a = X / k + u0, fx = (a - F.u0) / (F.u1 - F.u0 || 1) * 2 - 1, marge = a < b0 - H * .9 || a > b1 + H * .9;
      for (Y = 0; Y < H2; Y++) {
        if (marge || vide[Y]) { i = (Y * W2 + X) * 4; D[i] = D[i + 1] = D[i + 2] = D[i + 3] = 255; continue; }
        var b = Y / k + v0, dv = courbe(F.c, fx, (b - F.v0) / (F.v1 - F.v0 || 1) * 2 - 1) * H, bb = b + dv, sx = a * cs - bb * sn, sy = a * sn + bb * cs, y = Y + dv * k, y0 = Math.floor(y), r = 255;
        if (sx >= 0 && sy >= 0 && sx < w && sy < h && y0 >= 0 && y0 < H2 - 1 && P.dans[Math.floor(sy / CASE) * C.w + Math.floor(sx / CASE)]) {
          i = y0 * W2 + X;
          r = (g[i] * (y0 + 1 - y) + g[i + W2] * (y - y0)) / Math.max(20, B[i] * (y0 + 1 - y) + B[i + W2] * (y - y0));
          r = (r - bas) / (haut - bas) * 255;
        }
        i = (Y * W2 + X) * 4;
        D[i] = D[i + 1] = D[i + 2] = r; D[i + 3] = 255;
      }
    }
    traits(D, W2, H2, H * k);
    z.putImageData(im, 0, 0);
    return { canvas: o, angle: A, lettres: S.length, haut: H, x: (mediane(pts.map(function (p) { return p[0]; }), .5)) / w, y: (mediane(pts.map(function (p) { return p[1]; }), .5)) / h, encre: encre, bosse: F.c, k: k };
  }

  /** L'image vient-elle d'un appareil photo ? Ses quatre quarts, au milieu et sans les réduire (quatre dessins seulement : un téléphone peut relire toute la photo à chacun).
   *  Un écran : quatre gris en font la moitié, et la plupart de ses carrés sont des aplats. */
  function photo(img) {
    var S = 100, w = Math.min(500, img.width - img.width % S || img.width), h = Math.min(500, img.height - img.height % S || img.height), c = toile(w, h), x = c.getContext('2d', { willReadFrequently: true }), H = [], P = {}, n = 0, q, i;
    for (i = 0; i < 256; i++) H[i] = 0;
    for (q = 0; q < 4; q++) {
      x.clearRect(0, 0, w, h);
      x.drawImage(img, -Math.round((img.width - w) * (q % 2 ? .8 : .2)), -Math.round((img.height - h) * (q > 1 ? .8 : .2)));
      var g = gris(x.getImageData(0, 0, w, h).data, w * h), k = 0, p = -1;
      for (i = 0; i <= g.length; i++) {
        if (i < g.length) { H[g[i]]++; n++; }
        if (i < g.length && i % w % S && g[i] === p) { k++; continue; }
        // Une suite finie : elle compte dans son carré de cent points.
        if (i) { var j = i - 1, z = q + ',' + Math.floor(j % w / S) + ',' + Math.floor(j / w / S); P[z] = (P[z] || 0) + (k > 23 ? k : 0); }
        k = 1; p = g[i];
      }
    }
    c.width = c.height = 0;
    H.sort(function (a, b) { return b - a; });
    var aplats = Object.keys(P).map(function (z) { return P[z] / (S * S); });
    return (H[0] + H[1] + H[2] + H[3]) / n < .5 || mediane(aplats, .5) < .6;
  }

  /** Chaque ticket papier de la photo, seul et droit (à l'endroit ou à l'envers), de gauche à droite puis de haut en bas. [] : rien d'écrit sur du papier clair. */
  function feuilles(img) {
    var e = Math.min(1, COTE / Math.max(img.width, img.height)), w = Math.round(img.width * e), h = Math.round(img.height * e), c = toile(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(img, 0, 0, w, h);
    var d = x.getImageData(0, 0, w, h).data, g = gris(d, w * h), W = fond(doux(g, w, h), w, h, 6), P = [], C;
    c.width = c.height = 0;
    // L'encre d'un vieux ticket pâlit : si peu de lettres ressortent, on en cherche de plus claires.
    [.76, .86, .92].some(function (s) {
      var T = taches(g, W, w, h, s), K = cases(d, g, W, w, h), p;
      T.forEach(function (t) { t[6] = grand(t) >= 7 && grand(t) <= 110 && logo(t, g, W, w, h); });
      p = papiers(K, T.filter(function (t) { return lettre(t) && !t[6]; }), T);
      if (p.length && (!P.length || p[0].lettres.length > P[0].lettres.length * 1.4)) { P = p; C = K; }
      return P.length && P[0].lettres.length > 90;
    });
    // Des milliers de lettres : une page de journal, pas un ticket.
    if (P.length && P[0].lettres.length > 2500) return [];
    return P.map(function (p) { return rendu(img, w, h, p, C); }).filter(Boolean).sort(function (a, b) { return Math.abs(a.y - b.y) > .25 ? a.y - b.y : a.x - b.x; });
  }
  /** La même feuille, tête en bas. */
  function retourne(c) {
    var o = toile(c.width, c.height), x = o.getContext('2d');
    x.translate(c.width, c.height); x.rotate(Math.PI); x.drawImage(c, 0, 0);
    return o;
  }

  BK.Papier = { photo: photo, feuilles: feuilles, retourne: retourne };
})(window.BK = window.BK || {});
