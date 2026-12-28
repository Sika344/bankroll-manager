/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — lire un tableau, d'où qu'il vienne (BK.Tableau)

   Un fichier de tableur ou d'une appli de suivi → des feuilles {nom, lignes},
   chaque ligne étant une liste de cases (ligne.n : son numéro dans le fichier).
   - texte : CSV (« ; », tabulation, « , », « | »), en UTF-8, UTF-16 ou
     Windows-1252 ;
   - classeurs : Excel .xlsx, ancien Excel .xls, LibreOffice .ods ;
   - les faux « .xls » de beaucoup de sites (un tableau HTML ou XML) ;
   - une liste JSON (une sauvegarde de CE site est rendue telle quelle : json) ;
   - un tableau collé (Google Sheets, page web, liste d'une case par ligne).

   Le contenu décide, pas l'extension : un CSV nommé .xls se lit quand même.
   Tout se passe DANS le navigateur : le fichier ne quitte pas l'appareil.
   Ce que veulent dire les colonnes : js/colonnes.js.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var MAX_LIGNES = 20000, MAX_COLS = 200;

  function pleine(l) { return l.some(function (x) { return String(x == null ? '' : x).trim(); }); }

  /* ── Texte ────────────────────────────────────────────────────────────── */
  function decouper(ligne, sep) {
    var out = [], champ = '', guil = false;
    for (var i = 0; i < ligne.length; i++) {
      var c = ligne[i];
      if (guil) {
        if (c === '"') { if (ligne[i + 1] === '"') { champ += '"'; i++; } else guil = false; } else champ += c;
      } else if (c === '"' && champ === '') guil = true;
      else if (c === sep) { out.push(champ); champ = ''; } else champ += c;
    }
    out.push(champ);
    return out;
  }
  /** Séparateur : celui qui donne le même nombre de colonnes (au moins 2) au
   *  plus de lignes du début du fichier. */
  function separateur(texte) {
    var lignes = texte.split(/\r\n|\n|\r/).filter(function (l) { return l.trim(); }).slice(0, 12);
    var meilleur = ';', note = -1;
    [';', '\t', ',', '|'].forEach(function (s) {
      var n = lignes.map(function (l) { return decouper(l, s).length; });
      var max = Math.max.apply(null, n.concat([0]));
      if (max < 2) return;
      var x = n.filter(function (k) { return k === max; }).length * 1000 + max;
      if (x > note) { note = x; meilleur = s; }
    });
    return meilleur;
  }
  function lireCSV(texte) {
    texte = String(texte || '').replace(/^\uFEFF/, '');
    // « sep=; » : la première ligne qu'écrivent certains exports pour Excel.
    var dit = /^"?sep=(.)"?[ \t]*(?:\r\n|\n|\r)/i.exec(texte), sep = dit ? dit[1] : separateur(texte), depart = 0;
    if (dit) { texte = texte.slice(dit[0].length); depart = 1; }
    var lignes = [], ligne = [], champ = '', guil = false, n = depart;
    for (var i = 0; i < texte.length; i++) {
      var c = texte[i];
      if (guil) {
        if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else guil = false; } else champ += c;
      } else if (c === '"' && champ === '') guil = true;
      else if (c === sep) { ligne.push(champ); champ = ''; } else if (c === '\n' || c === '\r') {
        if (c === '\r' && texte[i + 1] === '\n') i++;
        ligne.push(champ); ligne.n = ++n; lignes.push(ligne); ligne = []; champ = '';
        if (lignes.length > MAX_LIGNES) break;
      } else champ += c;
    }
    if (champ !== '' || ligne.length) { ligne.push(champ); ligne.n = ++n; lignes.push(ligne); }
    // Lignes vides retirées ; chaque ligne garde son numéro (l.n) pour les messages.
    return { sep: sep, lignes: lignes.filter(pleine) };
  }

  /** Octets d'un fichier texte → texte. Excel enregistre souvent ses CSV en
   *  Windows-1252 (« CSV (séparateur : point-virgule) ») : lu en UTF-8, chaque
   *  accent deviendrait « � » et « Événement », « Gagné » ne seraient plus reconnus. */
  function decoder(buf) {
    var o = new Uint8Array(buf);
    if (o[0] === 0xFF && o[1] === 0xFE) return new TextDecoder('utf-16le').decode(o.subarray(2));
    if (o[0] === 0xFE && o[1] === 0xFF) return new TextDecoder('utf-16be').decode(o.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(o); } catch (_) { return new TextDecoder('windows-1252').decode(o); }
  }

  /* ── Dates et nombres d'un classeur ───────────────────────────────────── */
  /** Ce qu'affiche un format de nombre : 'd' une date ou une heure, '%', 'u' des unités, ou ''. */
  function genreFormat(id, code) {
    if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return 'd';
    if (id === 9 || id === 10) return '%';
    if (!code) return '';
    if (/"\s*u(?:nit[ée]s?)?\s*"/i.test(code)) return 'u';
    var c = String(code).replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    if (/%/.test(c)) return '%';
    return /[dmyhj]/i.test(c) && !/^[#0.,%\s?E+-]*$/.test(c) && !/^(?:general|standard)$/i.test(c.trim()) ? 'd' : '';
  }
  /** Numéro de série Excel → « AAAA-MM-JJ » (« AAAA-MM-JJ HH:MM » avec l'heure). */
  function serie(x) {
    var t = Math.round((x - 25569) * 86400e3), dt = new Date(t);
    if (!isFinite(t)) return '';
    var j = dt.toISOString();
    return x % 1 ? j.slice(0, 10) + ' ' + j.slice(11, 16) : j.slice(0, 10);
  }
  /** Un nombre du classeur, comme on le lit à l'écran. */
  function valeur(x, genre) {
    if (genre === 'd') return x >= 1 ? serie(x) : '';
    if (genre === '%') return String(+(x * 100).toFixed(4)) + '%';
    if (genre === 'u') return String(+x.toFixed(6)) + 'u';
    return x;
  }

  /* ── Zip (.xlsx, .ods) ────────────────────────────────────────────────── */
  /** Le navigateur sait-il décompresser (« deflate-raw ») ? */
  function lecteurZip() {
    try { return typeof DecompressionStream !== 'undefined' && !!new DecompressionStream('deflate-raw'); } catch (_) { return false; }
  }
  function gonfler(octets) {
    var flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(flux).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function dezipper(buf, voulu) {
    var d = new DataView(buf), n = buf.byteLength, fin = -1, dec = new TextDecoder('utf-8');
    for (var i = n - 22; i >= Math.max(0, n - 65557); i--) if (d.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) return Promise.reject(new Error('fichier abîmé ou incomplet'));
    var total = d.getUint16(fin + 10, true), p = d.getUint32(fin + 16, true), taches = [], out = {}, noms = [];
    for (var k = 0; k < total && d.getUint32(p, true) === 0x02014b50; k++) {
      var meth = d.getUint16(p + 10, true), taille = d.getUint32(p + 20, true);
      var ln = d.getUint16(p + 28, true), lx = d.getUint16(p + 30, true), lc = d.getUint16(p + 32, true), loc = d.getUint32(p + 42, true);
      var nom = dec.decode(new Uint8Array(buf, p + 46, ln));
      p += 46 + ln + lx + lc;
      noms.push(nom);
      if (!voulu(nom)) continue;
      var debut = loc + 30 + d.getUint16(loc + 26, true) + d.getUint16(loc + 28, true);
      var brut = new Uint8Array(buf, debut, taille);
      taches.push((meth === 0 ? Promise.resolve(brut) : meth === 8 ? gonfler(brut) : Promise.resolve(null))
        .then(function (nm) { return function (o) { out[nm] = o; }; }(nom)));
    }
    return Promise.all(taches).then(function () { out['*'] = noms; return out; });
  }
  function doc(octets) {
    return octets ? new DOMParser().parseFromString(new TextDecoder('utf-8').decode(octets), 'application/xml') : null;
  }
  function tous(noeud, nom) { return noeud ? Array.prototype.slice.call(noeud.getElementsByTagNameNS('*', nom)) : []; }
  function texteDe(noeud) { return tous(noeud, 't').map(function (t) { return t.textContent; }).join(''); }
  function attribut(n, nom) {
    for (var i = 0; i < n.attributes.length; i++) if (n.attributes[i].localName === nom) return n.attributes[i].value;
    return null;
  }

  /* ── Excel .xlsx ──────────────────────────────────────────────────────── */
  function colonne(ref) {
    var m = /^([A-Z]+)/.exec(ref || ''), n = 0;
    if (!m) return -1;
    for (var i = 0; i < m[1].length; i++) n = n * 26 + m[1].charCodeAt(i) - 64;
    return n - 1;
  }
  function classeur(f) {
    var partages = tous(doc(f['xl/sharedStrings.xml']), 'si').map(texteDe);
    var st = doc(f['xl/styles.xml']), codes = {};
    tous(st, 'numFmt').forEach(function (x) { codes[x.getAttribute('numFmtId')] = x.getAttribute('formatCode'); });
    var xfs = tous(tous(st, 'cellXfs')[0], 'xf').map(function (x) { var id = +x.getAttribute('numFmtId') || 0; return genreFormat(id, codes[id]); });
    var liens = {};
    tous(doc(f['xl/_rels/workbook.xml.rels']), 'Relationship').forEach(function (r) {
      var t = r.getAttribute('Target') || '';
      liens[r.getAttribute('Id')] = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
    });
    return tous(doc(f['xl/workbook.xml']), 'sheet').map(function (s) {
      var rid = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id');
      return { nom: s.getAttribute('name') || 'Feuille', lignes: feuille(doc(f[liens[rid]]), partages, xfs) };
    }).filter(function (x) { return x.lignes.length; });
  }
  function feuille(d, partages, xfs) {
    var lignes = [], rang = 0;
    tous(d, 'row').forEach(function (row) {
      if (lignes.length > MAX_LIGNES) return;
      var l = [], suivante = 0;
      rang = +row.getAttribute('r') || rang + 1;
      l.n = rang;
      Array.prototype.forEach.call(row.childNodes, function (c) {
        if (c.localName !== 'c') return;
        var col = c.getAttribute('r') ? colonne(c.getAttribute('r')) : suivante;
        suivante = col + 1;
        if (col >= MAX_COLS) return;
        var t = c.getAttribute('t'), v = tous(c, 'v')[0], brut = v ? v.textContent : '', val = '';
        if (t === 's') val = partages[+brut] || '';
        else if (t === 'inlineStr') val = texteDe(tous(c, 'is')[0]);
        else if (t === 'b') val = brut === '1' ? 'oui' : 'non';
        else if (t === 'd') val = brut;
        else if (t === 'str') val = brut;
        else if (t === 'e') val = '';
        else if (brut !== '' && isFinite(+brut)) val = valeur(+brut, xfs[+c.getAttribute('s') || 0]);
        l[col] = val;
      });
      boucher(l);
      if (pleine(l)) lignes.push(l);
    });
    return lignes;
  }
  function boucher(l) { for (var i = 0; i < l.length; i++) if (l[i] == null) l[i] = ''; return l; }

  /* ── LibreOffice .ods ─────────────────────────────────────────────────── */
  function lireODS(octets) {
    return tous(doc(octets), 'table').map(function (t) {
      var lignes = [], rang = 0;
      tous(t, 'table-row').forEach(function (row) {
        var fois = +attribut(row, 'number-rows-repeated') || 1, l = [];
        Array.prototype.forEach.call(row.childNodes, function (c) {
          if (c.localName !== 'table-cell' && c.localName !== 'covered-table-cell') return;
          var n = +attribut(c, 'number-columns-repeated') || 1, g = attribut(c, 'value-type'), v = attribut(c, 'value'), x;
          if (g === 'date') x = String(attribut(c, 'date-value') || '').replace('T', ' ').replace(/^(\d{4}-\d\d-\d\d) 00:00(?::00)?.*$/, '$1');
          else if (g === 'percentage') x = valeur(+v, '%');
          else if (g === 'boolean') x = attribut(c, 'boolean-value') === 'true' ? 'oui' : 'non';
          else if ((g === 'float' || g === 'currency') && v != null && isFinite(+v)) x = /\d\s*u(?:nit[ée]s?)?\s*$/i.test(c.textContent) ? valeur(+v, 'u') : +v;
          else x = tous(c, 'p').map(function (p) { return p.textContent; }).join('\n');
          // Une case vide répétée jusqu'au bout de la feuille : inutile de la garder.
          for (var k = 0; k < n && l.length < MAX_COLS; k++) l.push(x);
        });
        while (l.length && !String(l[l.length - 1]).trim()) l.pop();
        for (var k = 0; k < fois && pleine(l) && lignes.length <= MAX_LIGNES; k++) { var y = l.slice(); y.n = rang + k + 1; lignes.push(y); }
        rang += fois;
      });
      return { nom: attribut(t, 'name') || 'Feuille', lignes: lignes };
    }).filter(function (x) { return x.lignes.length; });
  }

  /* ── Ancien Excel .xls (97 à 2003) ────────────────────────────────────── */
  var FIN = 0xFFFFFFFC;
  /** Le flux « Workbook » de la boîte OLE : le vieux classeur est un petit disque dans un fichier. */
  function fluxOLE(buf) {
    var d = new DataView(buf), o = new Uint8Array(buf), u = function (p) { return p + 4 <= buf.byteLength ? d.getUint32(p, true) : 0xFFFFFFFF; };
    var ss = 1 << d.getUint16(30, true), ms = 1 << d.getUint16(32, true), par = ss / 4, nFat = u(44), coupe = u(56), dif = u(68), fats = [], fat = [], i;
    function pos(s) { return (s + 1) * ss; }
    for (i = 0; i < 109 && fats.length < nFat; i++) if (u(76 + 4 * i) < FIN) fats.push(u(76 + 4 * i));
    for (var tour = 0; dif < FIN && tour < 1000; tour++) {
      for (i = 0; i < par - 1 && fats.length < nFat; i++) if (u(pos(dif) + 4 * i) < FIN) fats.push(u(pos(dif) + 4 * i));
      dif = u(pos(dif) + ss - 4);
    }
    fats.forEach(function (s) { for (var k = 0; k < par; k++) fat.push(u(pos(s) + 4 * k)); });
    function suite(s, table) { var l = []; while (s < FIN && l.length <= table.length) { l.push(s); s = table[s]; } return l; }
    function coller(l, taille, morceau) {
      var out = new Uint8Array(l.length * taille), k = 0;
      l.forEach(function (s) { out.set(morceau(s), k); k += taille; });
      return out;
    }
    function gros(s) { return coller(suite(s, fat), ss, function (x) { return o.subarray(pos(x), pos(x) + ss); }); }
    var rep = gros(u(48)), dr = new DataView(rep.buffer), racine = null, livre = null;
    for (var p = 0; p + 128 <= rep.length; p += 128) {
      var ln = dr.getUint16(p + 64, true), nom = '';
      for (i = 0; i < ln - 2 && i < 62; i += 2) nom += String.fromCharCode(dr.getUint16(p + i, true));
      var e = { debut: dr.getUint32(p + 116, true), taille: dr.getUint32(p + 120, true) };
      if (rep[p + 66] === 5) racine = e; else if (/^(?:workbook|book)$/i.test(nom)) livre = livre || e;
    }
    if (!livre) return null;
    if (livre.taille >= coupe || !racine) return gros(livre.debut).subarray(0, livre.taille);
    // Petit classeur : rangé dans le « mini-disque » de la racine.
    var mini = gros(racine.debut), mf = gros(u(60)), dm = new DataView(mf.buffer), t = [];
    for (i = 0; i + 4 <= mf.length; i += 4) t.push(dm.getUint32(i, true));
    return coller(suite(livre.debut, t), ms, function (x) { return mini.subarray(x * ms, x * ms + ms); }).subarray(0, livre.taille);
  }
  function lireXLS(buf) {
    var o = fluxOLE(buf);
    if (!o) throw new Error('ce fichier .xls ne contient pas de classeur Excel');
    var d = new DataView(o.buffer, o.byteOffset, o.byteLength), u16 = function (p) { return d.getUint16(p, true); };
    if (o.length < 8 || u16(0) !== 0x809 || u16(4) !== 0x600) throw new Error('classeur Excel trop ancien\u00a0: ouvre-le et enregistre-le en .xlsx ou en .csv');
    /** n caractères à partir de p ; large : sur deux octets. */
    function car(p, n, large) { var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(large ? u16(p + 2 * i) : o[p + i]); return s; }
    function chaine(p) { return car(p + 3, u16(p), o[p + 2] & 1); }
    /** Les textes partagés, coupés en morceaux de 8 ko (enregistrements « suite »). */
    function textes(m) {
      var out = [], k = 0, p = m[0].i + 8, fin = m[0].i + m[0].n, total = d.getUint32(m[0].i + 4, true);
      function reste() { while (p >= fin && k + 1 < m.length) { k++; p = m[k].i; fin = p + m[k].n; return true; } return false; }
      function saute(n) { while (n > 0) { if (p >= fin && !reste()) return; var x = Math.min(n, fin - p); p += x; n -= x; } }
      for (var i = 0; i < total; i++) {
        reste();
        if (p + 3 > fin) break;
        var n = u16(p), g = o[p + 2], riche = 0, plus = 0, s = '';
        p += 3;
        if (g & 8) { riche = u16(p); p += 2; }
        if (g & 4) { plus = d.getUint32(p, true); p += 4; }
        while (n > 0) {
          if (p >= fin) { if (!reste()) break; g = o[p++]; }     // le texte continue : un octet redit sa largeur
          var pas = g & 1 ? 2 : 1, x = Math.min(n, Math.floor((fin - p) / pas));
          if (x <= 0) { p = fin; continue; }
          s += car(p, x, g & 1); p += x * pas; n -= x;
        }
        saute(riche * 4 + plus);
        out.push(s);
      }
      return out;
    }
    function rk(v) { var x; if (v & 2) x = v >> 2; else { var b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xFFFFFFFC, true); x = b.getFloat64(0, true); } return v & 1 ? x / 100 : x; }
    var feuilles = [], sst = [], codes = {}, xfs = [], base = 0, p, t, n;
    for (p = 0; p + 4 <= o.length; p += 4 + n) {
      t = u16(p); n = u16(p + 2);
      var q = p + 4;
      if (t === 0x0A) break;
      if (t === 0x22) base = u16(q) ? 1462 : 0;                                  // dates comptées depuis 1904 (Mac)
      else if (t === 0x41E) codes[u16(q)] = chaine(q + 2);
      else if (t === 0xE0) xfs.push(u16(q + 2));
      else if (t === 0x85 && o[q + 5] === 0) feuilles.push({ nom: car(q + 8, o[q + 6], o[q + 7] & 1), i: d.getUint32(q, true) });
      else if (t === 0xFC) {
        var m = [{ i: q, n: n }];
        while (u16(p + 4 + n) === 0x3C) { p += 4 + n; n = u16(p + 2); m.push({ i: p + 4, n: n }); }
        sst = textes(m);
      }
    }
    var genres = xfs.map(function (id) { return genreFormat(id, codes[id]); });
    return feuilles.map(function (f) {
      var parRang = {}, dernier = null, prof = 0;
      function pose(r, c, v) { if (c < MAX_COLS) { (parRang[r] || (parRang[r] = []))[c] = v; } }
      function num(r, c, xf, x) { var g = genres[xf]; pose(r, c, valeur(g === 'd' ? x + base : x, g)); }
      for (var p = f.i, n; p + 4 <= o.length; p += 4 + n) {
        var t = u16(p), q = p + 4, r, c;
        n = u16(p + 2);
        if (t === 0x809) { prof++; continue; }                                   // un graphique dans la feuille a son propre début
        if (t === 0x0A) { if (--prof <= 0) break; continue; }
        if (prof > 1) continue;
        r = n >= 6 ? u16(q) : 0; c = n >= 6 ? u16(q + 2) : 0;
        if (t === 0xFD) pose(r, c, sst[d.getUint32(q + 6, true)] || '');
        else if (t === 0x203) num(r, c, u16(q + 4), d.getFloat64(q + 6, true));
        else if (t === 0x27E) num(r, c, u16(q + 4), rk(d.getInt32(q + 6, true)));
        else if (t === 0xBD) for (var k = 0; k < (n - 6) / 6; k++) num(r, c + k, u16(q + 4 + 6 * k), rk(d.getInt32(q + 6 + 6 * k, true)));
        else if (t === 0x204 || t === 0xD6) pose(r, c, chaine(q + 6));
        else if (t === 0x205) pose(r, c, o[q + 7] ? '' : o[q + 6] ? 'oui' : 'non');
        else if (t === 0x06) {
          if (u16(q + 12) !== 0xFFFF) num(r, c, u16(q + 4), d.getFloat64(q + 6, true));
          else if (o[q + 6] === 0) dernier = [r, c];                             // une formule qui rend un texte : il suit
          else if (o[q + 6] === 1) pose(r, c, o[q + 8] ? 'oui' : 'non');
        } else if (t === 0x207 && dernier) { pose(dernier[0], dernier[1], chaine(q)); dernier = null; }
      }
      var lignes = Object.keys(parRang).map(Number).sort(function (a, b) { return a - b; }).slice(0, MAX_LIGNES + 1).map(function (r) {
        var l = boucher(parRang[r]); l.n = r + 1; return l;
      }).filter(pleine);
      return { nom: f.nom || 'Feuille', lignes: lignes };
    }).filter(function (x) { return x.lignes.length; });
  }

  /* ── Tableau HTML (faux « .xls », page copiée) et XML d'Excel 2003 ────── */
  function texteCase(td) {
    var t = '';
    (function lire(n) {
      Array.prototype.forEach.call(n.childNodes, function (x) {
        if (x.nodeType === 3) t += x.nodeValue;
        else if (x.nodeType === 1 && !/^(?:script|style)$/i.test(x.localName)) {
          if (/^(?:br|div|p|li|tr)$/i.test(x.localName) && t.trim()) t += '\n';
          // Une coche ou un logo sans texte : ce que l'image dit d'elle-même.
          if (/^img$/i.test(x.localName)) t += ' ' + (x.getAttribute('alt') || x.getAttribute('title') || '') + ' ';
          lire(x);
        }
      });
    })(td);
    return t.split('\n').map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean).join('\n');
  }
  function lireHTML(html) {
    var d = new DOMParser().parseFromString(html, 'text/html');
    return Array.prototype.map.call(d.querySelectorAll('table'), function (t, i) {
      var lignes = [];
      Array.prototype.forEach.call(t.rows, function (tr, r) {
        if (lignes.length > MAX_LIGNES) return;
        var l = [];
        Array.prototype.forEach.call(tr.cells, function (td) {
          l.push(texteCase(td));
          for (var k = 1; k < Math.min(td.colSpan || 1, 50) && l.length < MAX_COLS; k++) l.push('');
        });
        l.n = r + 1;
        if (pleine(l)) lignes.push(l);
      });
      return { nom: (t.caption && t.caption.textContent.trim()) || 'Tableau ' + (i + 1), lignes: lignes };
    }).filter(function (x) { return x.lignes.length; });
  }
  function lireXML2003(xml) {
    return tous(new DOMParser().parseFromString(xml, 'application/xml'), 'Worksheet').map(function (w) {
      var lignes = [], rang = 0;
      tous(w, 'Row').forEach(function (row) {
        rang = +attribut(row, 'Index') || rang + 1;
        var l = [], c = 0;
        tous(row, 'Cell').forEach(function (cell) {
          c = +attribut(cell, 'Index') || c + 1;
          var x = tous(cell, 'Data')[0], g = x && attribut(x, 'Type'), v = x ? x.textContent : '';
          if (c <= MAX_COLS) l[c - 1] = g === 'Number' && isFinite(+v) ? +v : g === 'DateTime' ? v.replace('T', ' ').replace(/ 00:00.*$/, '').replace(/^(\S+ \d\d:\d\d).*$/, '$1') : v;
        });
        boucher(l); l.n = rang;
        if (pleine(l) && lignes.length <= MAX_LIGNES) lignes.push(l);
      });
      return { nom: attribut(w, 'Name') || 'Feuille', lignes: lignes };
    }).filter(function (x) { return x.lignes.length; });
  }

  /* ── JSON ─────────────────────────────────────────────────────────────── */
  function objet(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  /** Une sauvegarde de ce site (ancienne version comprise) ? */
  function sauvegarde(j) {
    var l = Array.isArray(j) ? j : objet(j) ? j.bets : null;
    if (!Array.isArray(l)) return null;
    if (!l.length) return objet(j) && (j.settings || j.mouvements) ? j : null;
    return l.some(function (b) { return objet(b) && (Array.isArray(b.selections) || (b.eventDate && b.totalOdds !== undefined)); }) ? Array.isArray(j) ? { bets: j } : j : null;
  }
  /** Une liste d'objets, où qu'elle soit → un tableau, une colonne par nom. */
  function lireJSON(j) {
    var liste = null;
    (function chercher(x, prof) {
      if (Array.isArray(x)) { if (x.filter(objet).length > (liste ? liste.length : 0)) liste = x.filter(objet); }
      else if (objet(x) && prof < 4) Object.keys(x).forEach(function (k) { chercher(x[k], prof + 1); });
    })(j, 0);
    if (!liste) return [];
    var cols = [], rang = Object.create(null);
    var plats = liste.slice(0, MAX_LIGNES).map(function (x) {
      var p = Object.create(null);
      (function aplatir(o, avant, prof) {
        Object.keys(o).forEach(function (k) {
          var v = o[k], nom = avant + k;
          if (Array.isArray(v)) {
            // Les lignes d'un combiné : « A + B », colonne par colonne.
            if (v.length && v.every(objet) && prof < 2) {
              var sous = Object.create(null);
              v.forEach(function (y) { Object.keys(y).forEach(function (z) { if (!objet(y[z]) && !Array.isArray(y[z])) sous[z] = 1; }); });
              Object.keys(sous).forEach(function (z) { note(k + ' ' + z, v.map(function (y) { return y[z] == null ? '' : y[z]; }).join(' + ')); });
            } else if (v.length && !v.some(objet)) note(nom, v.join(', '));
          } else if (objet(v)) { if (prof < 2) aplatir(v, nom + ' ', prof + 1); }
          else note(nom, v == null ? '' : v === true ? 'oui' : v === false ? 'non' : v);
        });
      })(x, '', 0);
      function note(nom, v) { if (rang[nom] == null && cols.length < MAX_COLS) { rang[nom] = cols.length; cols.push(nom.replace(/([a-z\d])([A-Z])/g, '$1 $2')); } p[nom] = v; }
      return p;
    });
    var noms = Object.keys(rang), lignes = [cols];
    lignes[0].n = 1;
    plats.forEach(function (p, i) { var l = noms.map(function (k) { return p[k] == null ? '' : p[k]; }); l.n = i + 2; if (pleine(l)) lignes.push(l); });
    return [{ nom: 'Liste', lignes: lignes }];
  }

  /* ── Tableau collé ────────────────────────────────────────────────────── */
  /** Une page sans vrai tableau se copie une case par ligne : si la date revient toutes les k lignes, chaque pari fait k cases. */
  function enColonnes(texte, estDate) {
    var l = texte.split(/\r\n|\n|\r/).map(function (x) { return x.trim(); }).filter(Boolean), d = [];
    l.forEach(function (x, i) { if (x.length < 40 && estDate(x)) d.push(i); });
    var k = d.length > 1 ? d[1] - d[0] : 0;
    // La date doit ouvrir chaque pari, ou se trouver dans le premier : sinon rien ne dit à quel pari elle va.
    if (d.length < 2 || k < 3 || k > 20 || d[0] >= k || !d.every(function (x, i) { return x === d[0] + i * k; }) || l.length > d.length * k) return null;
    var out = [];
    for (var i = 0; i < l.length; i += k) { var y = l.slice(i, i + k); y.n = i / k + 1; out.push(y); }
    return out;
  }
  /** Ce qui est collé → {nom, feuilles}, ou null si ce n'est pas un tableau. estDate : js/colonnes.js. */
  function coller(texte, html, estDate) {
    var f = html && /<table/i.test(html) ? lireHTML(html).filter(function (x) { return x.lignes.length > 1 && x.lignes[1].length > 2; }) : [];
    texte = String(texte || '').replace(/^\s*\n/, '');
    if (!f.length && /<table/i.test(texte)) f = lireHTML(texte);
    if (!f.length) {
      var c = lireCSV(texte), large = c.lignes.filter(function (l) { return l.length > 2; }).length;
      if (c.lignes.length > 1 && large >= c.lignes.length / 2) f = [{ nom: 'Tableau collé', lignes: c.lignes }];
      else { var l = estDate ? enColonnes(texte, estDate) : null; if (l) f = [{ nom: 'Tableau collé', lignes: l }]; }
    }
    return f.length ? { nom: 'Tableau collé', feuilles: f } : null;
  }

  /* ── Un fichier, quel qu'il soit ──────────────────────────────────────── */
  function erreur(t) { return Promise.reject(new Error(t)); }
  function lire(fichier) {
    var nom = String(fichier.name || ''), vide = 'fichier vide';
    return fichier.arrayBuffer().then(function (buf) {
      var o = new Uint8Array(buf), sig = o.length > 3 ? o[0] * 16777216 + o[1] * 65536 + o[2] * 256 + o[3] : 0;
      if (!o.length) return erreur(vide);
      if (sig === 0x504B0304) {
        if (!lecteurZip()) return erreur('ce navigateur ne lit pas les fichiers Excel\u00a0: mets-le à jour, ou enregistre ton fichier au format .csv');
        return dezipper(buf, function (n) { return /^(?:content\.xml|xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml))$/.test(n); }).then(function (f) {
          var l = f['xl/workbook.xml'] ? classeur(f) : f['content.xml'] ? lireODS(f['content.xml']) : null;
          if (!l && f['*'].some(function (n) { return /^Index\/|\.iwa$/.test(n); })) return erreur('fichier Numbers\u00a0: dans Numbers, fais Partager → Exporter → CSV (ou Excel), puis choisis ce nouveau fichier');
          if (!l && f['*'].some(function (n) { return /\.(?:csv|xlsx?|ods|json|txt)$/i.test(n); })) return erreur('fichier zip\u00a0: ouvre-le d\'abord, puis choisis le fichier qui est dedans');
          if (!l) return erreur('ce n\'est pas un tableur');
          return l.length ? { nom: nom, feuilles: l } : erreur('classeur vide');
        });
      }
      if (sig === 0xD0CF11E0) { var x = lireXLS(buf); return x.length ? { nom: nom, feuilles: x } : erreur('classeur vide'); }
      if (sig === 0x25504446) return erreur('un PDF ne se lit pas ligne par ligne\u00a0: cherche un export CSV ou Excel dans ton appli');
      if (sig === 0x89504E47 || (sig >>> 8) === 0xFFD8FF || sig === 0x47494638 || sig === 0x52494646 || /^image\//.test(fichier.type || '')) { var im = new Error('c\'est une image'); im.image = true; return Promise.reject(im); }
      var t = decoder(buf), f;
      if (/^\s*[{[]/.test(t)) {
        var j = null;
        try { j = JSON.parse(t); } catch (_) { /* pas du JSON : lu comme un tableur */ }
        if (j) {
          var s = sauvegarde(j);
          if (s) return { nom: nom, json: s };
          f = lireJSON(j);
          return f.length ? { nom: nom, feuilles: f } : erreur('aucune liste de paris dans ce fichier');
        }
      }
      if (/^\s*(?:<\?xml|<\?mso)/i.test(t) && /schemas-microsoft-com:office:spreadsheet/i.test(t.slice(0, 3000))) f = lireXML2003(t);
      else if (/<table[\s>]/i.test(t)) f = lireHTML(t);
      if (f && f.length) return { nom: nom, feuilles: f };
      // Des octets illisibles : autre chose qu'un tableur.
      if (/[\u0000-\u0008]/.test(t.slice(0, 2000))) return erreur('ce fichier n\'est pas un tableur (Excel, CSV…)');
      var c = lireCSV(t);
      if (!c.lignes.length) return erreur(vide);
      return { nom: nom, sep: c.sep, feuilles: [{ nom: nom, lignes: c.lignes }] };
    });
  }

  BK.Tableau = { lire: lire, coller: coller, lireCSV: lireCSV, lireXLS: lireXLS, lireHTML: lireHTML, lireJSON: lireJSON, decoder: decoder, serie: serie, MAX_LIGNES: MAX_LIGNES };
})(window.BK = window.BK || {});
