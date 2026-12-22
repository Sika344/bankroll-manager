/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — écrire un PDF dans le navigateur (BK.PDF)

   Assez de PDF pour un rapport d'une ou plusieurs pages A4 : textes,
   rectangles, lignes, courbes et liens, en vectoriel (net à l'impression,
   texte qu'on peut chercher et copier). Rien n'est envoyé nulle part, aucune
   bibliothèque : Helvetica et Helvetica gras sont dans tous les lecteurs.
   Unités : points (A4 : 595 × 842), origine en haut à gauche.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var L = 595.28, H = 841.89;
  // Largeurs des caractères 32 à 255 (WinAnsi), en millièmes : « 556x10 » = dix fois 556.
  var LARGEURS = {
    N: '278x2 355 556x2 889 667 191 333x2 389 584 278 333 278x2 556x10 278x2 584x3 556 1015 667x2 722x2 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667x2 611 278x3 469 556 333 556x2 500 556x2 278 556x2 222x2 500 222 833 556x4 333 500 278 556 500 722 500x3 334 260 334 584 350 556 350 222 556 333 1000 556x2 333 1000 667 333 1000 350 611 350x2 222x2 333x2 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556x4 260 556 333 737 370 556 584 333 737 333 400 584 333x3 556 537 278 333x2 365 556 834x3 611 667x6 1000 722 667x4 278x4 722x2 778x5 584 778 722x4 667x2 611 556x6 889 500 556x4 278x4 556x7 584 611 556x4 500 556 500',
    G: '278 333 474 556x2 889 722 238 333x2 389 584 278 333 278x2 556x10 333x2 584x3 611 975 722x4 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667x2 611 333 278 333 584 556 333 556 611 556 611 556 333 611x2 278x2 556 278 889 611x4 389 556 333 611 556 778 556x2 500 389 280 389 584 350 556 350 278 556 500 1000 556x2 333 1000 667 333 1000 350 611 350x2 278x2 500x2 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556x4 280 556 333 737 370 556 584 333 737 333 400 584 333x3 611 556 278 333x2 365 556 834x3 611 722x6 1000 722 667x4 278x4 722x2 778x5 584 778 722x4 667x2 611 556x6 889 556x5 278x4 611x7 584 611x5 556 611 556'
  };
  var W = {};
  Object.keys(LARGEURS).forEach(function (k) {
    W[k] = [];
    LARGEURS[k].split(' ').forEach(function (x) { var p = x.split('x'); for (var i = 0; i < (+p[1] || 1); i++) W[k].push(+p[0]); });
  });
  // Les caractères de WinAnsi hors de Latin-1, et ceux qu'on remplace par un proche parent.
  var WIN = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
  var PROCHE = { '−': '–', '\u2010': '-', '\u2011': '-', '\u202f': '\u00a0', '\u2009': ' ', '→': '>', '←': '<', '≥': '>=', '≤': '<=', '✓': '', '★': '*', 'ᵉ': 'e' };

  /** Un texte en octets WinAnsi. Un nom étranger perd ses signes hors de l'alphabet (« Świątek » → « Swiatek »), jamais une lettre. */
  function octets(s) {
    var out = [], t = String(s == null ? '' : s);
    for (var i = 0; i < t.length; i++) {
      var c = t[i], n = t.charCodeAt(i);
      if (n >= 32 && n < 127 || n >= 160 && n < 256) { out.push(n); continue; }
      if (WIN[c]) { out.push(WIN[c]); continue; }
      if (PROCHE[c] != null) { out = out.concat(octets(PROCHE[c])); continue; }
      if (n === 9 || n === 10 || n === 13) { out.push(32); continue; }
      if (n >= 0xD800 && n < 0xE000 || n === 0xFE0F || n >= 0x2190 && n < 0x2C00) continue;     // émojis, pictogrammes
      var nu = c.normalize ? c.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : '';
      nu = { 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ı': 'i', 'ħ': 'h', 'ŧ': 't' }[nu || c] || nu;
      if (nu && nu !== c) out = out.concat(octets(nu));
      else if (nu && nu.charCodeAt(0) < 127) out.push(nu.charCodeAt(0));
      else out.push(63);
    }
    return out;
  }
  /** Largeur d'un texte, en points. */
  function largeur(s, taille, gras) {
    var w = W[gras ? 'G' : 'N'];
    return octets(s).reduce(function (a, n) { return a + (w[n - 32] || 0); }, 0) * taille / 1000;
  }
  function chaine(s) {
    return '(' + octets(s).map(function (n) {
      return n === 40 || n === 41 || n === 92 ? '\\' + String.fromCharCode(n) : n < 127 ? String.fromCharCode(n) : '\\' + ('00' + n.toString(8)).slice(-3);
    }).join('') + ')';
  }
  /** Texte d'un champ du document (titre) : UTF-16, tous les alphabets. */
  function champ(s) {
    var h = 'FEFF', t = String(s);
    for (var i = 0; i < t.length; i++) h += ('000' + t.charCodeAt(i).toString(16)).slice(-4);
    return '<' + h.toUpperCase() + '>';
  }
  function nb(x) { return String(+(+x).toFixed(2)); }
  /** « #4ade80 » → « 0.29 0.87 0.5 ». */
  function rvb(c) {
    var n = parseInt(String(c).replace('#', ''), 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255].map(function (x) { return +(x / 255).toFixed(3); }).join(' ');
  }

  /** Un document neuf. o : {titre, sujet}. */
  function document_(o) {
    o = o || {};
    var pages = [], p = null, D = {
      L: L, H: H, largeur: largeur,
      page: function () { p = { ops: [], liens: [] }; pages.push(p); return D; },
      nPages: function () { return pages.length; },
      /** Écrit sur une page déjà faite (pied de page « 2 / 3 »), puis revient à la dernière. */
      sur: function (i, fn) { var q = p; p = pages[i]; fn(); p = q; return D; },
      /** Texte ; o : {taille, gras, coul, align : 'droite' | 'centre', max : largeur (coupé par …)}. y : ligne de base. */
      texte: function (s, x, y, o2) {
        var q = o2 || {}, t = q.taille || 10, g = !!q.gras, txt = String(s == null ? '' : s);
        if (q.max) txt = tient(txt, q.max, t, g);
        var w = q.align ? largeur(txt, t, g) : 0;
        if (q.align === 'droite') x -= w; else if (q.align === 'centre') x -= w / 2;
        p.ops.push('BT /F' + (g ? 2 : 1) + ' ' + nb(t) + ' Tf ' + rvb(q.coul || '#111111') + ' rg ' + nb(x) + ' ' + nb(H - y) + ' Td ' + chaine(txt) + ' Tj ET');
        return D;
      },
      /** Paragraphe sur plusieurs lignes ; rend l'ordonnée sous la dernière. */
      para: function (s, x, y, max, o2) {
        var q = o2 || {}, t = q.taille || 10, pas = q.pas || t * 1.4;
        lignes(s, max, t, !!q.gras).forEach(function (l) { D.texte(l, x, y, q); y += pas; });
        return y;
      },
      /** Rectangle, coins arrondis (r) ; o : {fond, bord, ep}. */
      rect: function (x, y, w, h, o2) {
        var q = o2 || {}, r = Math.min(q.r || 0, w / 2, h / 2), k = r * 0.5523, b = H - y - h, a = [];
        if (!(w > 0 && h > 0)) return D;
        if (q.fond) a.push(rvb(q.fond) + ' rg');
        if (q.bord) a.push(rvb(q.bord) + ' RG ' + nb(q.ep || 0.75) + ' w');
        if (!r) a.push([x, b, w, h].map(nb).join(' ') + ' re');
        else {
          var X = x + w, Y = b + h;
          a.push([[x + r, b, 'm'], [X - r, b, 'l'], [X - r + k, b, X, b + r - k, X, b + r, 'c'], [X, Y - r, 'l'], [X, Y - r + k, X - r + k, Y, X - r, Y, 'c'], [x + r, Y, 'l'], [x + r - k, Y, x, Y - r + k, x, Y - r, 'c'], [x, b + r, 'l'], [x, b + r - k, x + r - k, b, x + r, b, 'c']]
            .map(function (l) { return l.map(function (v) { return typeof v === 'number' ? nb(v) : v; }).join(' '); }).join(' ') + ' h');
        }
        a.push(q.fond && q.bord ? 'B' : q.bord ? 'S' : 'f');
        p.ops.push(a.join(' '));
        return D;
      },
      /** Ligne brisée [[x, y], …] ; o : {coul, ep, tirets : [3, 3], fond : couleur sous la ligne, base : y du bas de l'aire}. */
      trait: function (pts, o2) {
        var q = o2 || {}, t = pts.map(function (v, i) { return nb(v[0]) + ' ' + nb(H - v[1]) + (i ? ' l' : ' m'); }).join(' ');
        if (pts.length < 2) return D;
        if (q.fond) p.ops.push(rvb(q.fond) + ' rg ' + t + ' ' + nb(pts[pts.length - 1][0]) + ' ' + nb(H - q.base) + ' l ' + nb(pts[0][0]) + ' ' + nb(H - q.base) + ' l h f');
        p.ops.push('q 1 J 1 j ' + rvb(q.coul || '#111111') + ' RG ' + nb(q.ep || 1) + ' w ' + (q.tirets ? '[' + q.tirets.join(' ') + '] 0 d ' : '') + t + ' S Q');
        return D;
      },
      /** Zone qu'on touche pour ouvrir une adresse. */
      lien: function (url, x, y, w, h) { p.liens.push({ url: url, r: [x, H - y - h, x + w, H - y] }); return D; },
      octets: function () { return assembler(pages, o); },
      blob: function () { return new Blob([assembler(pages, o)], { type: 'application/pdf' }); }
    };
    return D;
  }
  function tient(s, max, t, g) {
    if (largeur(s, t, g) <= max) return s;
    while (s.length > 1 && largeur(s + '…', t, g) > max) s = s.slice(0, -1);
    return s.replace(/\s+$/, '') + '…';
  }
  function lignes(s, max, t, g) {
    var out = [], l = '';
    // Espaces ordinaires seulement : « 12 % » et « 1 500 € » ne se coupent pas.
    String(s == null ? '' : s).split(/[ \n]+/).forEach(function (m) {
      var e = l ? l + ' ' + m : m;
      if (l && largeur(e, t, g) > max) { out.push(l); l = m; } else l = e;
    });
    if (l) out.push(l);
    return out.map(function (x) { return tient(x, max, t, g); });
  }

  /** Le fichier : objets, table des positions, fin. */
  function assembler(pages, o) {
    var objs = [], total = 0, bouts = [], pos = [];
    function obj(s) { objs.push(s); return objs.length; }
    var cat = obj(''), arbre = obj(''), f1 = obj('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'), f2 = obj('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
    var ids = pages.map(function (p) {
      var flux = p.ops.join('\n'), c = obj('<</Length ' + flux.length + '>>\nstream\n' + flux + '\nendstream');
      var an = p.liens.map(function (l) { return obj('<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[' + l.r.map(nb).join(' ') + ']/A<</S/URI/URI(' + String(l.url).replace(/[()\\]/g, '\\$&').replace(/[^\x20-\x7e]/g, encodeURIComponent) + ')>>>>') + ' 0 R'; });
      return obj('<</Type/Page/Parent ' + arbre + ' 0 R/MediaBox[0 0 ' + L + ' ' + H + ']/Resources<</Font<</F1 ' + f1 + ' 0 R/F2 ' + f2 + ' 0 R>>>>/Contents ' + c + ' 0 R' + (an.length ? '/Annots[' + an.join(' ') + ']' : '') + '>>');
    });
    objs[cat - 1] = '<</Type/Catalog/Pages ' + arbre + ' 0 R/Lang(fr-FR)/ViewerPreferences<</DisplayDocTitle true>>>>';
    objs[arbre - 1] = '<</Type/Pages/Count ' + ids.length + '/Kids[' + ids.map(function (i) { return i + ' 0 R'; }).join(' ') + ']>>';
    var info = obj('<</Title ' + champ(o.titre || 'Bilan') + (o.sujet ? '/Subject ' + champ(o.sujet) : '') + '/Producer(Bankroll Manager)>>');
    function ecrire(s) { bouts.push(s); total += s.length; }
    ecrire('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    objs.forEach(function (s, i) { pos.push(total); ecrire((i + 1) + ' 0 obj\n' + s + '\nendobj\n'); });
    var debut = total;
    ecrire('xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + pos.map(function (n) { return ('000000000' + n).slice(-10) + ' 00000 n \n'; }).join(''));
    ecrire('trailer\n<</Size ' + (objs.length + 1) + '/Root ' + cat + ' 0 R/Info ' + info + ' 0 R>>\nstartxref\n' + debut + '\n%%EOF\n');
    var s = bouts.join(''), u = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255;
    return u;
  }

  BK.PDF = { nouveau: document_, largeur: largeur, lignes: lignes, L: L, H: H };
})(window.BK = window.BK || {});
