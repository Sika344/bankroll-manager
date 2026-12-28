/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — transférer son historique (BK.Transfert)

   La fenêtre qui fait passer d'une autre appli de suivi, d'un tableur ou d'un
   bookmaker à ce site :
   1. d'où viennent les paris, et comment en sortir un fichier ;
   2. l'aperçu : les questions utiles (unités, dates, sport), les mêmes
      chiffres que là-bas, les colonnes à corriger, les lignes écartées ;
   3. l'import, qui s'annule d'un geste (paris marqués d'un même « lot »), et
      la bankroll remise d'aplomb : des paris d'avant ne changent pas l'argent
      d'aujourd'hui, c'est le départ qui se recalcule.
   Lire un fichier : js/tableau.js ; comprendre ses colonnes : js/colonnes.js ;
   en faire des paris : js/import.js. Rien ne quitte l'appareil.

   Le nom des autres sites dit seulement d'où vient le fichier : aucun lien
   avec eux. La marche à suivre reste générale (« cherche Exporter ») : leurs
   écrans changent, et nous ne les voyons pas.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, I = BK.Import, C = BK.Colonnes, T = BK.Tableau, S = BK.Store, ST = BK.Stats, esc = U.esc, NB = '\u00a0';
  var A = null;                 // le transfert en cours
  var source = '';              // d'où viennent les paris (SOURCES)

  function ui() { return BK.UI; }
  function ico(n) { return ui().ico(n); }
  function dev() { return S.state.settings.currency; }
  function sigle() { return esc(U.money(0, dev(), 0).replace(/[\d\s,.\u00a0]/g, '')); }
  function pl(n, un, des) { return n + NB + (n > 1 ? des || un + 's' : un); }
  function prix() { return esc((BK.CONF && BK.CONF.PRIX) || '5' + NB + '€/mois'); }
  function num(v) { return String(+(+v).toFixed(2)).replace('.', ','); }
  function ton(v) { return v > 0.004 ? 'pos' : v < -0.004 ? 'neg' : ''; }
  /** « du 4 sept. 2025 au 25 déc. 2026 » : l'année, quand elle n'est pas celle en cours. */
  function periode(l) {
    var j = l.map(function (b) { return b.eventDate; }).sort(), de = j[0], a = j[j.length - 1], y = U.today().slice(0, 4), deux = de.slice(0, 4) !== a.slice(0, 4);
    function dit(d, an) { return U.fdate(d) + (an ? ' ' + d.slice(0, 4) : ''); }
    return de === a ? 'le ' + dit(a, a.slice(0, 4) !== y) : 'du ' + dit(de, deux) + ' au ' + dit(a, deux || a.slice(0, 4) !== y);
  }
  function chiffres(l) { return ST.global({ bets: l, mvts: [], settings: S.state.settings }); }

  /* ── 1. D'où viennent tes paris ? ─────────────────────────────────────── */
  var CHACUNE = 'Plusieurs bankrolls là-bas ? Un fichier pour chacune : choisis-les tous ensemble.';
  var SOURCES = [
    { id: 'betanalytix', nom: 'Bet-Analytix', m: 'BA', pas: ['Ouvre ta bankroll sur leur site et <b>enlève les filtres</b> : l\'export ne prend que les paris affichés.', 'Cherche <b>« Exporter »</b>, au format CSV.', CHACUNE] },
    { id: 'mabankroll', nom: 'MaBankroll', m: 'Ma', pas: ['Ouvre ta bankroll et cherche <b>« Exporter »</b>, au format CSV.', CHACUNE] },
    { id: 'mybankroll', nom: 'MyBankroll', m: 'My', pas: ['Ouvre ton historique et cherche <b>« Exporter »</b>, au format CSV.', CHACUNE] },
    { id: 'pikkit', nom: 'Pikkit', m: 'Pi', pas: ['Dans l\'appli, cherche <b>« Export »</b> (CSV), dans les réglages ou l\'historique.', 'Pas d\'export dans ta formule ? Prends « Mon bookmaker », avec des captures.'] },
    { id: 'tableur', nom: 'Excel, Google Sheets', i: 'file', pas: ['<b>Excel, LibreOffice</b> : ton classeur tel quel, tous ses onglets sont lus.', '<b>Google Sheets</b> : Fichier → Télécharger → Microsoft Excel. <b>Numbers</b> : Partager → Exporter, en Excel ou CSV.', 'Ou copie le tableau, titres compris, et colle-le plus bas.'] },
    { id: 'autre', nom: 'Une autre appli', i: 'phone', pas: ['Cherche <b>« Exporter »</b>, « Télécharger mes données » ou « CSV », dans les réglages ou au-dessus de la liste des paris.', 'Une date, une mise et une cote suffisent : les colonnes sont reconnues, dans n\'importe quel ordre.'] },
    { id: 'captures', nom: 'Mon bookmaker', dit: 'avec des captures d\'écran', i: 'camera', pas: ['Ouvre <b>« Mes paris »</b>, terminés, chez ton bookmaker.', 'Fais des <b>captures d\'écran</b> : plusieurs paris par capture, autant de captures que tu veux.', 'Choisis-les toutes ici : chaque pari est lu, tu vérifies, tu enregistres.'] }
  ];
  var MESSAGE = 'Bonjour,\nJe souhaite recevoir une copie des données de mon compte, dont l\'historique complet de mes paris, dans un format lisible par un tableur (CSV ou Excel), comme le prévoient les articles 15 et 20 du RGPD.\nMerci.';

  function pasHTML() {
    var s = SOURCES.find(function (x) { return x.id === source; });
    if (!s) return '';
    return '<ol class="tr-pas">' + s.pas.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ol>' +
      (source === 'captures' || source === 'autre' ? '<details class="imp-err tr-rgpd"><summary>Pas moyen de récupérer tes paris ?</summary><p>En Europe, un site doit te donner une copie de tes données quand tu la demandes, sous un mois. Envoie-lui ce message :</p>' +
        '<blockquote data-z="tr-msg">' + esc(MESSAGE).replace(/\n/g, '<br>') + '</blockquote><button type="button" class="btn btn-ghost btn-sm" data-t="msg">' + ico('copy') + 'Copier le message</button></details>' : '');
  }
  function zoneHTML() {
    var capt = source === 'captures';
    return '<button type="button" class="dropzone tr-drop" data-t="' + (capt ? 'captures' : 'fichier') + '"><span class="dz-ico">' + ico(capt ? 'camera' : 'upload') + '</span>' +
      '<span class="dz-main">' + (capt ? 'Choisir mes captures' : 'Choisir mon fichier') + '</span>' +
      '<span class="dz-sub">' + (capt ? 'elles sont lues ici, sur ton appareil' : 'Excel, CSV, OpenDocument…<span class="tr-ordi"> ou glisse-le ici</span>') + '</span></button>' +
      (capt ? '<input type="file" accept="image/*" multiple hidden data-t="images">' : '<p class="tr-ou"><button type="button" class="lnk" data-t="coller">ou colle un tableau copié</button></p>');
  }
  function essaiAvantHTML() {
    var e = essai();
    return e ? '<p class="hint tr-essai">' + (e.plein ? 'Ton essai gratuit est complet (' + e.limite + ' paris) : tu peux déjà voir ce que donne ton fichier.' : 'Essai gratuit : tes ' + pl(e.restants, 'pari le plus récent', 'paris les plus récents') + '. Avec l\'abonnement (' + prix() + ') : tous, d\'un coup.') + '</p>' : '';
  }
  function accueil(erreur) {
    var body = ui().modal('Transférer mon historique', '<div class="tr">' +
      (erreur ? '<div class="gate err tr-erreur" role="alert"><div class="gate-txt">' + erreur + '</div></div>' : '') +
      '<p class="tr-intro">Tous tes paris, d\'un coup. Tu vérifies les chiffres avant, et ça s\'annule d\'un geste.</p>' +
      '<h4 class="tr-h">D\'où viennent tes paris ?</h4>' +
      '<div class="tr-src">' + SOURCES.map(function (s) {
        return '<button type="button" class="tr-s" data-t="src" data-s="' + s.id + '" aria-pressed="' + (s.id === source) + '"><i aria-hidden="true">' + (s.i ? ico(s.i) : s.m) + '</i><span>' + s.nom + (s.dit ? '<small>' + s.dit + '</small>' : '') + '</span></button>';
      }).join('') + '</div>' +
      '<div data-z="tr-pas">' + pasHTML() + '</div><div data-z="tr-zone">' + zoneHTML() + '</div><div data-z="tr-colle"></div>' + essaiAvantHTML() +
      '<p class="hint tr-note">Ton fichier est lu sur ton appareil et n\'est envoyé nulle part. Bet-Analytix, MaBankroll, MyBankroll et Pikkit sont des sites indépendants, sans lien avec celui-ci.</p></div>');
    if (!body) return;
    body.addEventListener('click', clicAccueil);
    body.addEventListener('change', function (e) { if (e.target.dataset.t === 'images') recevoir(e.target.files); });
    deposable(body);
  }
  function clicAccueil(e) {
    var b = e.target.closest('[data-t]'), z = this, t = b && b.dataset.t;
    if (t === 'src') {
      source = source === b.dataset.s ? '' : b.dataset.s;
      z.querySelectorAll('[data-t=src]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.s === source)); });
      z.querySelector('[data-z=tr-pas]').innerHTML = pasHTML();
      z.querySelector('[data-z=tr-zone]').innerHTML = zoneHTML();
      z.querySelector('[data-z=tr-colle]').innerHTML = '';
      // La marche à suivre repousse le bouton : il revient à l'écran.
      if (source) z.querySelector('[data-z=tr-zone]').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
    } else if (t === 'fichier') { var f = document.querySelector('[data-z=import]'); if (f) f.click(); }
    else if (t === 'captures') z.querySelector('[data-t=images]').click();
    else if (t === 'msg') ui().copier(MESSAGE, z.querySelector('[data-z=tr-msg]'), 'Message copié ✓');
    else if (t === 'coller') collage(z.querySelector('[data-z=tr-colle]'));
  }
  /** Glisser un fichier n'importe où dans la fenêtre. */
  function deposable(body) {
    function tenu(on) { var x = body.querySelector('.tr-drop'); if (x) x.classList.toggle('drag', on); }
    body.addEventListener('dragover', function (e) { e.preventDefault(); tenu(true); });
    body.addEventListener('dragleave', function (e) { if (!body.contains(e.relatedTarget)) tenu(false); });
    body.addEventListener('drop', function (e) { e.preventDefault(); tenu(false); if (e.dataTransfer && e.dataTransfer.files.length) recevoir(e.dataTransfer.files); });
  }
  function collage(z) {
    z.innerHTML = '<label class="f tr-colle"><span>Colle ton tableau, titres compris</span><textarea rows="4" data-z="tr-texte" placeholder="Date   Match   Pari   Cote   Mise   Résultat"></textarea></label><p class="loginmsg" data-z="tr-cmsg" role="alert"></p>';
    var a = z.querySelector('textarea'), minuterie = null;
    function lu(texte, html) {
      var x = T.coller(texte, html, C.estDate);
      if (x) preparer([x]);
      else z.querySelector('[data-z=tr-cmsg]').textContent = 'Je ne vois pas de tableau là-dedans : copie plusieurs lignes entières, avec leurs titres.';
    }
    a.addEventListener('paste', function (e) {
      var c = e.clipboardData;
      if (!c) return;
      e.preventDefault();
      if (c.files && c.files.length) { recevoir(c.files); return; }
      a.value = c.getData('text/plain');
      lu(a.value, c.getData('text/html'));
    });
    // Un clavier de téléphone qui colle sans le dire.
    a.addEventListener('input', function () { clearTimeout(minuterie); minuterie = setTimeout(function () { if (/\n.*\n/.test(a.value) && document.contains(a)) lu(a.value, ''); }, 700); });
    a.focus();
  }

  /* ── Recevoir des fichiers ────────────────────────────────────────────── */
  /** L'exemple se ferme tout seul : ses données ne se mélangent à rien. */
  function quitterExemple() { if (S.mode === 'demo') { S.stopDemo(); if (BK.App) BK.App.go('dash'); } }
  function ouvrir() { quitterExemple(); accueil(); }
  function image(f) { return /^image\//.test(f.type || '') || /\.(?:png|jpe?g|webp|heic|gif)$/i.test(f.name || ''); }
  function lecture(t) { return ui().modal('Transférer mon historique', '<div class="tr-lit" role="status"><span class="spin"></span><p data-z="tr-lit">' + esc(t) + '</p><div class="tr-barre" hidden><i></i></div></div>'); }
  /** Un ou plusieurs fichiers choisis, déposés ou collés. */
  function recevoir(liste) {
    var l = Array.prototype.slice.call(liste || []);
    if (!l.length) return Promise.resolve();
    quitterExemple();
    if (l.every(image)) { ui().closeModal(); BK.App.go('add'); return BK.Add.capture(l); }
    lecture(l.length > 1 ? 'Lecture de tes ' + l.length + ' fichiers…' : 'Lecture de ton fichier…');
    return Promise.all(l.map(function (f) {
      return Promise.resolve(f).then(function (x) { return T.lire(x); }).catch(function (e) { return { nom: f.name || 'fichier', erreur: e }; });
    })).then(function (src) {
      var bons = src.filter(function (s) { return s.feuilles; });
      // Une sauvegarde de ce site : reprise telle quelle, sans aperçu ni limite.
      var repris = src.filter(function (s) { return s.json; }).map(function (s) { return restaurer(s.json); }).length;
      var dit = src.filter(function (s) { return s.erreur; }).map(function (s) {
        return '<b>' + esc(s.nom) + '</b> : ' + esc(s.erreur.image ? 'c\'est une image. Pour des captures d\'écran, prends « Mon bookmaker ».' : s.erreur.name === 'TypeError' ? 'fichier illisible' : s.erreur.message || 'fichier illisible');
      }).join('<br>');
      if (bons.length) preparer(bons, dit); else if (dit) accueil(dit); else if (repris) ui().closeModal();
    }).catch(rate);
  }
  /** La lecture s'est arrêtée net (une forme de fichier jamais vue) : c'est dit, la fenêtre n'attend pas sans fin. */
  function rate(err) {
    console.warn('[bk] transfert', err);
    A = null;
    if (!document.getElementById('bk-modal').hidden) accueil('<b>Je n\'arrive pas à lire ce fichier.</b> Recharge la page et réessaie. Si ça recommence, exporte-le en CSV, ou écris à contact@matchup-tennis.fr en disant de quelle appli il vient.');
  }
  function restaurer(json) {
    try { ui().toast(pl(S.importData(json), 'pari importé', 'paris importés') + ' ✓', 'ok'); }
    catch (err) { ui().toast('Import impossible' + NB + ': ' + (err.message || 'fichier illisible'), 'err'); }
  }

  /* ── 2. L'aperçu ──────────────────────────────────────────────────────── */
  function preparer(src, dit) {
    try {
      var l = I.tableaux(src);
      if (!l.length) { accueil((dit ? dit + '<br>' : '') + '<b>' + esc(src[0].nom) + '</b> : je n\'y trouve aucun tableau de paris.'); return; }
      A = { l: l, dit: dit || '', bk: S.bkParDefaut(), faits: {}, tour: 0 };
      choisir(0);
      apercu();
    } catch (err) { rate(err); }
  }
  function choisir(i) {
    var t = A.l[i];
    Object.assign(A, { i: i, t: t, carte: Object.assign({}, t.carte), ordre: null, an: null, unite: null, sport: '', mots: {}, motsVus: {}, res: null });
  }
  function essai() { return S.mode === 'device' ? S.essai() : null; }
  /** Essai gratuit : paris encore permis, sinon Infinity. */
  function place() { var e = essai(); return e ? e.restants : Infinity; }
  /** Ce que vaut une unité ici ('u'), ou 1 % de la bankroll ('%'), si on le sait. */
  function valeur(u) {
    var v = S.vue(A.bk === '+' ? '' : A.bk);
    return u === '%' ? ST.currentBankroll(v) / 100 : ST.unite(v);
  }
  function options(plus) {
    return Object.assign({ entete: A.t.entete, ordre: A.ordre, an: A.an, unite: A.unite, vautDefaut: valeur, sport: A.sport, mots: A.mots, premiere: A.t.h + 2 }, plus);
  }
  /** Les paris du fichier. Les intitulés sont lus d'abord, par petites tranches : plusieurs années de paris ne figent pas l'écran. */
  function calculer(avance) {
    var a = A, tour = ++a.tour, liste = [];
    if (I.manque(a.carte).length) { a.res = null; return Promise.resolve(true); }
    I.convertir(a.t.donnees, a.carte, options({ releve: liste }));
    return BK.Titres.precharger(liste, avance, function () { return A !== a || a.tour !== tour; }).then(function (fini) {
      if (!fini) return false;
      a.res = I.convertir(a.t.donnees, a.carte, options({ existants: new Map(S.state.bets.map(function (b) { return [b.id, b]; })) }));
      a.doute = !a.unite && petites(a.res);
      return true;
    });
  }
  /** calculer, dont la moindre erreur se rattrape (.catch(rate)). */
  function relu(avance) { return new Promise(function (ok) { ok(calculer(avance)); }); }
  function cellules(k) { var c = A.carte[k]; return c == null ? [] : A.t.donnees.map(function (l) { return l[c]; }); }
  /** Des mises de 0,5 à 5, et rien qui dise si ce sont des euros : peut-être des unités. */
  function petites(r) {
    var m = r.lus.map(function (b) { return b.stake; }).sort(function (a, b) { return a - b; });
    return m.length > 4 && r.unites.u === '€' && m[m.length >> 1] <= 5 && m[Math.floor(m.length * 0.9)] <= 20 && C.uniteDe(A.t.entete[A.carte.stake], cellules('stake').slice(0, 300)) === '';
  }

  /** « A », « B »… « AA » : le nom d'une colonne dans un tableur. */
  function nomCol(j) {
    var l = '', n = j + 1;
    while (n > 0) { var m = (n - 1) % 26; l = String.fromCharCode(65 + m) + l; n = Math.floor((n - 1) / 26); }
    return l;
  }
  var REQUIS = { date: 1, stake: 1, odds: 1 };
  var PREMIERES = ['date', 'event', 'pick', 'odds', 'stake', 'status', 'profit', 'payout', 'sport', 'comp', 'book'];
  function selectHTML(k) {
    var opts = '<option value="">— aucune —</option>' + A.t.entete.map(function (h, j) {
      var t = String(h == null ? '' : h).trim(), ex = A.t.donnees.slice(0, 20).map(function (l) { return String(l[j] == null ? '' : l[j]).trim(); }).filter(Boolean)[0] || '';
      return '<option value="' + j + '"' + (A.carte[k] === j ? ' selected' : '') + '>' + esc(nomCol(j) + ' · ' + (t ? t.slice(0, 34) : '« ' + ex.slice(0, 26) + ' »')) + '</option>';
    }).join('');
    return '<label class="f"><span>' + esc(C.LIB[k]) + (REQUIS[k] ? ' *' : '') + '</span><select data-c="' + k + '">' + opts + '</select></label>';
  }
  function grille(l) { return '<div class="imp-grid">' + l.map(selectHTML).join('') + '</div>'; }
  function colonnesHTML() {
    var autres = C.CHAMPS.map(function (c) { return c[0]; }).filter(function (k) { return PREMIERES.indexOf(k) === -1; });
    return '<details class="imp-cols"><summary>Colonnes reconnues' + NB + ': <b data-z="imp-reconnues"></b> · vérifier ou corriger</summary>' + grille(PREMIERES) +
      '<details class="imp-plus"><summary>Autres colonnes (équipes séparées, cote de clôture, live, notes…)</summary>' + grille(autres) + '</details></details>';
  }
  /** Les premières lignes telles quelles : pour retrouver une colonne qu'on n'a pas reconnue. */
  function brutHTML() {
    var cols = A.t.entete.slice(0, 14).map(function (h, j) { return nomCol(j) + (C.plein(h) ? ' · ' + esc(String(h).slice(0, 24)) : ''); });
    return '<div class="tr-brut"><table><thead><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr></thead><tbody>' + A.t.donnees.slice(0, 4).map(function (l) {
      return '<tr>' + cols.map(function (_, j) { return '<td>' + esc(String(l[j] == null ? '' : l[j]).slice(0, 40)) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
  }

  /** Les chiffres de tout le fichier (paris déjà là compris) : ceux de l'ancienne appli, à comparer. */
  function bilanHTML(r) {
    var l = r.lus.map(S.normalizeBet), g = chiffres(l), f = r.fichier, tot = f.n >= g.nSettled, ecart = Math.abs(f.profit - f.site), dit;
    if (f.n && ecart < 0.02 + f.n * 0.005) dit = '<p class="tr-ok">' + ico('check') + (tot ? 'Même profit que dans ton fichier' : 'Même profit que dans ton fichier, sur les ' + f.n + ' paris où il est écrit') + '</p>';
    else if (f.n) dit = '<p class="tr-ko">' + ico('alert') + 'Ton fichier dit ' + esc(U.signMoney(f.profit, dev())) + (tot ? '' : ' sur ' + pl(f.n, 'pari')) + ' : ' + esc(U.money(ecart, dev())) + ' d\'écart. Vérifie la mise, la cote et l\'unité.</p>';
    else dit = '<p class="tr-cp">Les mêmes chiffres que dans ton ancienne appli ? Alors tout est bien lu.</p>';
    return '<div class="tr-bilan"><p class="tr-n"><b>' + l.length + '</b> ' + (l.length > 1 ? 'paris' : 'pari') + '<span>' + esc(periode(l)) + '</span></p>' +
      (g.nSettled && !A.doute ? '<div class="tr-k"><div><span>Misé</span><b>' + esc(U.money(g.staked, dev())) + '</b></div><div><span>Profit</span><b class="' + ton(g.profit) + '">' + esc(U.signMoney(g.profit, dev())) + '</b></div><div><span>Yield</span><b class="' + ton(g.yield) + '">' + esc(U.pct(g.yield)) + '</b></div></div>' +
        dit + forcesHTML(l) : '') + '</div>';
  }
  /** Ce que ces paris disent déjà : le groupe qui rapporte le plus, celui qui coûte le plus (js/profil.js, dès 10 paris). */
  function forcesHTML(l) {
    var gr = BK.Profil.groupes({ bets: l, mvts: [], settings: S.state.settings }, false);
    function un(sens, t) {
      var g = BK.Profil.choisir(gr, sens, 1)[0];
      return g ? '<li><span>' + t + '</span><b>' + esc(g.nom) + '</b><small>' + pl(g.n, 'pari') + ' · <em class="' + ton(g.profit) + '">' + esc(U.signMoney(g.profit, dev(), 0)) + '</em></small></li>' : '';
    }
    var h = un(1, 'Ce qui te rapporte') + un(-1, 'Ce qui te coûte');
    return h && '<ul class="tr-f">' + h + '</ul>';
  }

  /* Les questions : seulement quand le fichier ne répond pas tout seul. */
  function choixHTML(k, liste, v) { return '<select data-c="' + k + '">' + liste.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>'; }
  function question(lib, controle, aide) { return '<div class="tr-q"><div class="tr-qt"><b>' + lib + '</b>' + (aide ? '<small>' + aide + '</small>' : '') + '</div><div class="tr-qc">' + controle + '</div></div>'; }
  var ISSUES = [['', '— choisir —'], ['won', 'Gagné'], ['lost', 'Perdu'], ['void', 'Remboursé, annulé'], ['pending', 'En cours'], ['halfwon', '½ gagné'], ['halflost', '½ perdu']];
  function questionsHTML(r) {
    var out = [], vu = C.ordreVu(cellules('date')), u = r.unites, m = r.lus.map(function (b) { return b.stake; });
    // Un mot de résultat que personne ne connaît : une fois traduit, il reste affiché.
    Object.keys(r.inconnus).forEach(function (x) { A.motsVus[x] = A.motsVus[x] || r.inconnus[x]; });
    Object.keys(A.motsVus).slice(0, 8).forEach(function (x) { out.push(question('« ' + esc(x) + ' » veut dire', choixHTML('mot:' + C.cle(x), ISSUES, A.mots[C.cle(x)] || ''), pl(A.motsVus[x], 'pari') + (A.mots[C.cle(x)] ? '' : ', « en cours » sans réponse'))); });
    if (!out.length && r.lus.length > 4 && r.lus.every(function (b) { return b.status === 'pending'; })) {
      out.push('<div class="gate warn"><div class="gate-txt"><b>Aucun résultat trouvé</b> : tous ces paris arriveraient « en cours ». Quelle colonne dit s\'ils sont gagnés ?</div></div>' + grille(['status', 'profit']));
    }
    if (A.doute) {
      out.push(question('Tes mises vont de ' + num(Math.min.apply(0, m)) + ' à ' + num(Math.max.apply(0, m)) + '. C\'est en…', '<span class="tr-2"><button type="button" data-t="unite" data-v="€">' + (sigle() === '€' ? 'Euros' : sigle()) + '</button><button type="button" data-t="unite" data-v="u">Unités</button></span>'));
    } else if (u.lue || u.u !== '€' || A.unite) {
      out.push(question('Tes mises sont en', choixHTML('unite', [['€', sigle() === '€' ? 'euros' : sigle()], ['u', 'unités'], ['%', '% de la bankroll']], u.u) +
        (u.u === '€' ? '' : '<label class="tr-v"><span>1' + NB + (u.u === 'u' ? 'unité' : '%') + ' =</span><input data-c="vaut" inputmode="decimal" value="' + esc(String(u.vaut).replace('.', ',')) + '"><span>' + sigle() + '</span></label>'),
        u.calculee && !A.unite ? 'calculé d\'après tes gains' : ''));
    }
    if (vu.dm && !vu.jm && !vu.mj) out.push(question('Tes dates sont écrites', choixHTML('ordre', [['jm', 'jour / mois (21/12)'], ['mj', 'mois / jour (12/21)']], r.ordre)));
    if (r.sansAn) {
      var ans = [], y = +U.today().slice(0, 4);
      for (var i = y; i > y - 8; i--) ans.push([i, String(i)]);
      out.push(question('Année du pari le plus récent', choixHTML('an', ans, r.an), 'tes dates n\'en ont pas'));
    }
    if (r.sansSport || A.sport) out.push(question('Quel sport, quand il n\'est pas écrit ?', choixHTML('sport', [['', '— je laisse vide —']].concat(BK.Sports.LIST.map(function (x) { return [x, x]; })), A.sport), r.sansSport ? pl(r.sansSport, 'pari') : ''));
    return out.join('');
  }
  /** Prêts, mis à jour, déjà là, écartés : dit seulement quand tout n'entre pas. */
  function sommaireHTML(r) {
    return !r.maj.length && !r.deja && !r.erreurs.length ? '' : '<div class="imp-bilan"><span class="chip c-val">✓ ' + pl(r.paris.length, 'pari prêt', 'paris prêts') + '</span>' +
      (r.maj.length ? '<span class="chip c-pos">' + pl(r.maj.length, 'pari en cours reçoit son résultat', 'paris en cours reçoivent leur résultat') + '</span>' : '') +
      (r.deja ? '<span class="chip">↺ ' + r.deja + ' déjà là (ignoré' + (r.deja > 1 ? 's' : '') + ')</span>' : '') +
      (r.erreurs.length ? '<span class="chip c-warn">⚠ ' + pl(r.erreurs.length, 'ligne écartée', 'lignes écartées') + '</span>' : '') + '</div>';
  }
  /** Un pari en une ligne, comme il sera rangé : ce qui est joué, puis le match. */
  function enLigne(b) {
    var s = b.selections[0], p = b.selections.map(function (x) { return x.pick || x.event; });
    if (p.length > 1) return 'Combiné · ' + p.slice(0, 3).join(' + ') + (p.length > 3 ? ' + ' + pl(p.length - 3, 'autre') : '');
    p = /^(?:oui|non)$/i.test(s.pick) && s.market ? s.market + '\u00a0: ' + s.pick : s.pick;
    return (p && p !== s.event ? p + ' · ' : '') + (s.event || '');
  }
  function tableHTML(r) {
    var l = r.paris.length ? r.paris : r.lus, recents = l.slice().sort(function (a, b) { return String(b.settledAt || b.eventDate).localeCompare(String(a.settledAt || a.eventDate)); }).slice(0, 5).map(S.normalizeBet);
    return '<div class="imp-table"><table><thead><tr><th>Date</th><th>Sport</th><th>Pari</th><th class="num">Cote</th><th class="num">Mise</th><th>Statut</th></tr></thead><tbody>' + recents.map(function (b) {
      return '<tr><td class="i-d">' + esc(U.fdate(b.eventDate)) + '</td><td class="i-s">' + esc(b.sport) + '</td><td class="imp-quoi">' + esc(enLigne(b)) +
        '</td><td class="num i-c">' + (b.totalOdds ? U.odds(b.totalOdds) : '—') + '</td><td class="num i-m">' + esc(A.doute ? num(b.stake) : U.money(b.stake, dev())) + '</td><td class="i-st">' + esc((U.STATUS[b.status] || [b.status])[0]) + '</td></tr>';
    }).join('') + '</tbody></table></div>' + (l.length > 5 ? '<p class="hint">Les 5 plus récents, et ' + pl(l.length - 5, 'autre') + '.</p>' : '');
  }
  /** Ce qui a été compris, complété ou gardé tel quel : à savoir, sans rien à faire. */
  function notesHTML(r) {
    var n = [], sg = cellules('stake').concat(cellules('profit')).slice(0, 400).map(function (v) { return (/[$£]|\busd\b|\bgbp\b/i.exec(String(v == null ? '' : v)) || [])[0]; }).filter(Boolean)[0], s = r.sansNom > 1;
    if (r.deduits) n.push('Résultat déduit du profit ou du gain pour ' + pl(r.deduits, 'pari') + '.');
    if (r.ajustes) n.push(pl(r.ajustes, 'pari') + ' au gain un peu différent de mise × cote (cote boostée, commission, ligne remboursée) : c\'est le gain de ton fichier qui compte.');
    if (r.reprises) n.push(pl(r.reprises, 'ligne') + ' sans date : la date écrite au-dessus est reprise.');
    if (r.sansNom) n.push(pl(r.sansNom, 'pari') + ' sans nom de match : repris quand même, avec ' + (s ? 'leur' : 'sa') + ' cote, ' + (s ? 'leur' : 'sa') + ' mise et ' + (s ? 'leur' : 'son') + ' résultat.');
    if (sg && (dev() || 'EUR') === 'EUR') n.push('Montants en ' + (/£|gbp/i.test(sg) ? 'livres' : 'dollars') + ' repris tels quels, sans conversion.');
    return n.length ? '<ul class="tr-notes">' + n.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>' : '';
  }
  /** Des lignes rangées par raison : « Lignes 9, 14 et 31 : pas de cote ». */
  function lignesHTML(l, titre) {
    if (!l.length) return '';
    var par = {};
    l.forEach(function (e) { var k = e.raison.replace(/ \(« .*$/, ''); (par[k] = par[k] || []).push(e); });
    return '<details class="imp-err"><summary>' + titre + '</summary><ul>' + Object.keys(par).slice(0, 12).map(function (k) {
      var g = par[k], suite = g[0].raison.slice(k.length).replace(/^ \(|\)$/g, '');
      return '<li>Ligne' + (g.length > 1 ? 's ' : ' ') + g.slice(0, 15).map(function (e) { return e.ligne + (e.feuille ? ' (' + esc(e.feuille) + ')' : ''); }).join(', ') + (g.length > 15 ? '… (' + g.length + ' en tout)' : '') +
        NB + ': ' + esc(g.length > 1 && suite ? k + ', par exemple ' + suite : g[0].raison) + '</li>';
    }).join('') + '</ul></details>';
  }
  function ecarteesHTML(r) { return lignesHTML(r.erreurs, r.erreurs.length > 1 ? 'Pourquoi ces ' + r.erreurs.length + ' lignes sont écartées' : 'Pourquoi cette ligne est écartée'); }
  function abonnerHTML(txt) { return '<div class="gate info imp-essai"><div class="gate-txt">' + txt + '</div><div class="gate-cta"><button type="button" class="btn btn-primary btn-sm" data-act="subscribe">S\'abonner · ' + prix() + '</button></div></div>'; }
  function essaiHTML(n) {
    var e = essai(), reste = e ? n - e.restants : 0;
    if (!e || !n) return '';
    if (reste <= 0) return '<p class="hint">Ces paris comptent dans ton essai gratuit (' + e.limite + ' paris).</p>';
    return abonnerHTML(e.restants
      ? 'Essai gratuit' + NB + ': il te reste <b>' + pl(e.restants, 'pari') + '</b>. L\'import prend ' + (e.restants > 1 ? 'tes ' + e.restants + ' paris les plus récents' : 'ton pari le plus récent') +
        NB + '; abonne-toi pour importer ' + (reste > 1 ? 'les ' + reste + ' autres' : 'l\'autre') + ' et analyser tout ton historique.'
      : 'Ton essai gratuit est complet (' + e.limite + ' paris). Abonne-toi pour importer tes <b>' + pl(n, 'pari') + '</b> et analyser tout ton historique.');
  }
  /** Où vont les paris : seulement s'il y a déjà quelque chose ici. */
  function destinationHTML() {
    if (!S.state.bets.length && !S.multi()) return '';
    var l = S.bankrolls(), s = SOURCES.find(function (x) { return x.id === source && x.m; });
    return '<div class="tr-dest"><label class="f imp-bk"><span>Dans la bankroll</span><select data-c="bk">' + l.map(function (b) {
      return '<option value="' + esc(b.id) + '"' + (b.id === A.bk ? ' selected' : '') + '>' + esc(b.nom) + '</option>';
    }).join('') + (l.length <= S.MAX_BK ? '<option value="+">+ Nouvelle bankroll…</option>' : '') + '</select></label>' +
      '<div class="tr-neuve" data-z="tr-neuve" hidden><label class="f"><span>Son nom</span><input name="bkNom" maxlength="30" value="' + esc(s ? s.nom : '') + '" placeholder="Ex. : Tennis"></label>' +
      '<label class="f"><span>Avec combien au départ</span><input name="bkIni" inputmode="decimal" placeholder="500"></label></div></div>';
  }

  function corpsHTML() {
    var m = I.manque(A.carte), r = A.res, des = m.length > 1;
    if (m.length) {
      return '<div class="gate warn"><div class="gate-txt"><b>Il me manque ' + (des ? 'des colonnes' : 'une colonne') + '.</b> Voici le début de ton fichier : dis-moi où ' + (des ? 'elles sont' : 'elle est') + '.</div></div>' + brutHTML() + grille(m);
    }
    if (!r.lus.length) return '<div class="gate warn"><div class="gate-txt"><b>Aucun pari lu</b> dans ce tableau. Vérifie les colonnes plus bas' + (A.l.length > 1 ? ', ou choisis une autre feuille' : '') + '.</div></div>' + brutHTML() + ecarteesHTML(r);
    return questionsHTML(r) + bilanHTML(r) + sommaireHTML(r) + tableHTML(r) + notesHTML(r) + ecarteesHTML(r) +
      lignesHTML(r.ecarts, pl(r.ecarts.length, 'ligne') + ' à vérifier : le montant ne va pas avec le résultat') + essaiHTML(r.paris.length);
  }
  /** Le bouton dit ce qui va se passer. */
  function boutonMaj(form) {
    var r = A.res, n = r ? Math.min(r.paris.length, place()) : 0, m = r ? r.maj.length : 0, b = form.querySelector('button[type=submit]');
    b.textContent = !(n || m) ? (r && r.paris.length ? 'Essai gratuit complet' : 'Rien à importer') : A.doute ? (sigle() === '€' ? 'Euros' : sigle()) + ' ou unités ?' : n ? 'Importer ' + pl(n, 'pari') : 'Mettre à jour ' + pl(m, 'pari');
    b.disabled = !(n || m) || !!A.doute;
    form.querySelector('[data-z=imp-reconnues]').textContent = Object.keys(A.carte).length;
  }
  function peindre(form) {
    var z = form.querySelector('[data-z=imp-apercu]'), k = document.activeElement && z.contains(document.activeElement) ? document.activeElement.dataset.c : null;
    z.innerHTML = corpsHTML();
    form.querySelectorAll('.imp-cols select[data-c]').forEach(function (s) { var c = A.carte[s.dataset.c]; s.value = c == null ? '' : String(c); });
    boutonMaj(form);
    var x = k && Array.prototype.find.call(z.querySelectorAll('[data-c]'), function (y) { return y.dataset.c === k; });
    if (x) x.focus({ preventScroll: true });
  }
  function apercu() {
    var n = A.t.donnees.length, t0 = Date.now(), body = lecture('Je lis tes ' + pl(n, 'ligne') + '…'), a = A;
    relu(function (fait, sur) {
      if (sur < 200 || Date.now() - t0 < 250) return;
      var b = body.querySelector('.tr-barre');
      if (!b) return;
      b.hidden = false;
      b.firstChild.style.width = Math.round(fait / sur * 100) + '%';
      body.querySelector('[data-z=tr-lit]').textContent = 'Je lis tes paris… ' + fait + ' sur ' + sur;
    }).then(function (ok) {
      // La fenêtre fermée pendant la lecture : elle ne se rouvre pas.
      if (ok && A === a && document.contains(body) && body.querySelector('.tr-lit')) ui().modal('Vérifie, puis importe', monter);
    }).catch(rate);
  }
  function monter(body) {
    var plusieurs = A.l.length > 1;
    body.innerHTML = '<form class="impform tr" data-form="import-tableur">' + (A.dit ? '<div class="gate warn"><div class="gate-txt">' + A.dit + '</div></div>' : '') +
      '<div class="imp-src">' + ico('file') + (plusieurs ? '<select data-c="feuille" aria-label="Feuille ou fichier">' + A.l.map(function (x, i) { return '<option value="' + i + '"' + (i === A.i ? ' selected' : '') + '>' + esc(x.nom) + ' · ' + pl(x.donnees.length, 'ligne') + '</option>'; }).join('') + '</select>'
        : '<span><b>' + esc(A.t.nom) + '</b> · ' + pl(A.t.donnees.length, 'ligne') + '</span>') + '<button type="button" class="lnk muted" data-t="retour">Changer</button></div>' +
      '<div class="imp-apercu" data-z="imp-apercu"></div>' + colonnesHTML() + destinationHTML() +
      '<div class="form-end tr-pied"><button class="btn btn-ghost" type="button" data-act="mclose">Annuler</button><button class="btn btn-primary" type="submit">Importer</button></div></form>';
    var form = body.querySelector('form');
    form.addEventListener('change', function (e) { changer(form, e.target); });
    form.addEventListener('click', function (e) {
      var b = e.target.closest('[data-t],[data-act=subscribe]');
      if (!b) return;
      if (b.dataset.t === 'retour') accueil();
      else if (b.dataset.t === 'unite') { A.unite = { u: b.dataset.v, vaut: null }; relire(form); }
      // Il va s'abonner : ses paris l'attendent, il ne recommence pas.
      else if (b.dataset.act === 'subscribe' && A.res && !A.doute) garder(A.t.nom, A.res.paris, A.bk, A.bk === '+' ? { nom: form.elements.bkNom.value, initial: form.elements.bkIni.value } : null);
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); importer(form); });
    peindre(form);
  }
  function relire(form) {
    form.querySelector('button[type=submit]').disabled = true;
    relu().then(function (ok) { if (ok && document.contains(form)) peindre(form); }).catch(rate);
  }
  function changer(form, c) {
    var k = c.dataset.c, v = c.value;
    if (!k) return;
    if (k === 'feuille') { choisir(+v); apercu(); return; }
    if (k === 'bk') {
      A.bk = v;
      var z = form.querySelector('[data-z=tr-neuve]'), f = form.elements;
      z.hidden = v !== '+';
      if (v === '+') { if (A.res && A.res.depart > 0 && !f.bkIni.value) f.bkIni.value = num(A.res.depart); f.bkNom.focus(); }
      // Les mises en unités se convertissent avec l'unité de cette bankroll.
      if (!A.res || A.res.unites.u === '€') return;
    } else if (k === 'ordre') A.ordre = v;
    else if (k === 'an') A.an = +v || null;
    else if (k === 'sport') A.sport = v;
    else if (k === 'unite') A.unite = { u: v, vaut: null };
    else if (k === 'vaut') { var n = U.num(v); A.unite = { u: A.res.unites.u, vaut: n > 0 ? n : null }; }
    else if (k.indexOf('mot:') === 0) { if (v) A.mots[k.slice(4)] = v; else delete A.mots[k.slice(4)]; }
    else {
      // Une colonne ne sert qu'un champ : elle quitte l'ancien.
      var j = v === '' ? null : +v;
      if (j != null) Object.keys(A.carte).forEach(function (x) { if (A.carte[x] === j) delete A.carte[x]; });
      if (j == null) delete A.carte[k]; else A.carte[k] = j;
      if (k === 'status') { A.motsVus = {}; A.mots = {}; }
      if (k === 'stake') A.unite = null;
    }
    relire(form);
  }

  /* ── 3. L'import ──────────────────────────────────────────────────────── */
  function importer(form) {
    var r = A.res, bk = A.bk, neuve = null, x;
    if (!r || A.doute || !(r.paris.length || r.maj.length)) return;
    try {
      if (bk === '+') { neuve = S.addBankroll({ nom: form.elements.bkNom.value, initial: form.elements.bkIni.value }); bk = neuve.id; }
      // En unités, sans unité réglée ici : celle qu'il vient d'écrire.
      if (r.unites.u === 'u' && !(ST.unite(S.vue(bk)) > 0)) S.saveSettings({ unitValue: r.unites.vaut, unitMode: 'fixe' });
      x = enregistrer(r.paris, r.maj, bk, neuve, r.depart > 0 ? r.depart + chiffres(r.lus.map(S.normalizeBet)).profit : null);
    } catch (err) { ui().toast('Import impossible' + NB + ': ' + (err.message || 'fichier illisible'), 'err'); return; }
    A.t.dans.forEach(function (n) { A.faits[n] = 1; });
    x.garde = x.refus > 0 && garder(A.t.nom, r.paris, bk);
    fait(x);
  }
  var dernierLot = 0;
  /**
   * Des paris entrent d'un même geste : faire(lot) les enregistre. Ceux qui
   * datent d'avant ne changent pas l'argent d'aujourd'hui : la bankroll de
   * départ recule d'autant.
   * auj : la bankroll d'aujourd'hui lue dans le fichier, si elle y est.
   */
  function ensemble(bk, faire, neuve, auj) {
    var lot = (dernierLot = Math.max(Date.now(), dernierLot + 1)).toString(36), v = S.vue(bk), ini = U.num(v.settings.initialBankroll) || 0, dep = null;
    var dernier = v.bets.reduce(function (d, b) { return b.eventDate > d ? b.eventDate : d; }, '');
    faire(lot);
    var mis = S.state.bets.filter(function (b) { return b.lot === lot; }), ici = S.vue(bk).bets.filter(function (b) { return b.lot === lot; });
    if (ini > 0) { if (!neuve) dep = ini - chiffres(ici.filter(function (b) { return !dernier || b.eventDate <= dernier; })).profit; }
    else if (auj != null) dep = auj - ST.currentBankroll(S.vue(bk));
    if (ici.length && dep > 0 && Math.abs(dep - ini) > 0.004) S.departLot(lot, bk, dep);
    return { lot: lot, paris: mis, refus: 0, maj: 0, neuve: neuve || null, bk: bk };
  }
  function enregistrer(paris, maj, bk, neuve, auj) {
    var x = ensemble(bk, function (lot) {
      if (paris.length) S.importData({ bets: paris.map(function (b) { return Object.assign({}, b, { lot: lot }); }) }, { essai: true, bk: bk });
      if (maj.length) S.applyUserPatches(maj);
    }, neuve, auj);
    x.refus = paris.length - x.paris.length;
    x.maj = maj.length;
    return x;
  }
  /** « C'est fait » : le compte, la bankroll, la suite. x.reste : des tickets lus sur des captures, encore à compléter (js/add.js). */
  function fait(x) {
    var n = x.paris.length, g = n ? chiffres(x.paris) : null, a = x.reste == null ? A : null;
    // D'autres feuilles, avec d'autres colonnes : la suite à portée de doigt.
    var suite = !a ? [] : a.l.map(function (t, i) { return { t: t, i: i }; }).filter(function (y) { return y.t.pret && y.t.dans.length === 1 && !a.faits[y.t.dans[0]]; });
    if (BK.App && !x.reste) BK.App.go('hist');
    ui().modal('C\'est fait', function (body) {
      body.innerHTML = '<div class="tr-fait"><div class="tr-rond">' + ico('check') + '</div><h4>' + (n ? pl(n, 'pari importé', 'paris importés') : pl(x.maj, 'pari mis à jour', 'paris mis à jour')) + '</h4>' +
        (n ? '<p>' + esc(periode(x.paris).replace(/^./, function (c) { return c.toUpperCase(); })) + (g.nSettled ? ' · profit <b class="' + ton(g.profit) + '">' + esc(U.signMoney(g.profit, dev())) + '</b>' : '') + (x.neuve ? '<br>Dans ta nouvelle bankroll « ' + esc(x.neuve.nom) + ' »' : x.dans ? '<br>Dans tes bankrolls « ' + x.dans.map(esc).join(' », « ') + ' »' : '') + '</p>' : '') +
        (x.avec ? '<p>' + (x.avec > 1 ? 'Avec les ' + x.avec + ' paris' : 'Avec le pari') + ' de ton essai : <b>' + (n + x.avec) + ' paris</b> dans ton compte.</p>' : '') +
        (n && x.maj ? '<p>' + pl(x.maj, 'pari en cours a reçu son résultat', 'paris en cours ont reçu leur résultat') + '.</p>' : '') +
        (x.refus > 0 ? abonnerHTML('Ton essai gratuit prend ' + (n > 1 ? 'tes ' + n + ' paris les plus récents' : 'ton pari le plus récent') + '. ' + (x.refus > 1 ? '<b>Les ' + x.refus + ' autres t\'attendent</b>' : '<b>L\'autre t\'attend</b>') +
          (x.garde ? ' sur cet appareil : ' + (x.refus > 1 ? 'ils entrent' : 'il entre') + ' d\'un geste dès que tu t\'abonnes.' : ' : abonne-toi, puis redépose le même fichier. Rien ne sera doublé.')) : '') +
        (g && g.nSettled && !x.dans ? releveHTML(x.bk) : '') +
        (x.reste ? '<button type="button" class="tr-suite" data-t="reste"><span>' + (x.reste > 1 ? 'Compléter les ' + x.reste + ' tickets qui restent' : 'Compléter le ticket qui reste') + '<small>il y manque quelque chose</small></span>' + ico('arrow') + '</button>' : '') +
        suite.map(function (y) { return '<button type="button" class="tr-suite" data-t="suite" data-i="' + y.i + '"><span>Continuer avec « ' + esc(y.t.nom) + ' »<small>' + pl(y.t.donnees.length, 'ligne') + ', avec d\'autres colonnes</small></span>' + ico('arrow') + '</button>'; }).join('') +
        '<div class="tr-cta"><button type="button" class="btn btn-primary" data-t="voir" data-v="ana">' + ico('chart') + 'Voir mon analyse</button><button type="button" class="btn btn-ghost" data-t="voir" data-v="hist">Voir mes paris</button></div>' +
        (n ? '<p class="hint">Un doute ? <button type="button" class="lnk" data-t="annuler">Annuler ce transfert</button> : tes autres paris ne bougent pas. Plus tard aussi, dans Réglages → Tes données.</p>' : '') + '</div>';
      body.addEventListener('input', function (e) { if (e.target.dataset.rel) releveMaj(body, x, e.target, false); });
      body.addEventListener('change', function (e) { if (e.target.dataset.rel) releveMaj(body, x, e.target, true); });
      body.addEventListener('click', function (e) {
        var b = e.target.closest('[data-t]'), t = b && b.dataset.t;
        if (t === 'voir') { ui().closeModal(); BK.App.go(b.dataset.v); window.scrollTo(0, 0); }
        else if (t === 'suite') { choisir(+b.dataset.i); apercu(); }
        else if (t === 'reste') ui().closeModal();
        else if (t === 'annuler' && annuler(x.lot, n)) {
          // Les bankrolls créées pour lui, vides, s'en vont avec lui ; plus rien n'attend l'abonnement.
          (x.neuves || [x.neuve]).forEach(function (k) { if (k && !S.vue(k.id).bets.length) { try { S.deleteBankroll(k.id); } catch (_) { /* elle reste, vide */ } } });
          if (x.garde) oublier();
          ui().closeModal();
        }
      });
    });
  }

  /* Le relevé : au départ + tes paris = aujourd'hui. Personne ne se souvient
     de sa bankroll d'il y a deux ans ; tout le monde sait ce qu'il a là. */
  function releveHTML(bk) {
    var v = S.vue(bk), ini = U.num(v.settings.initialBankroll) || 0, f = ST.flux(v), cur = ST.currentBankroll(v), p = cur - ini - f;
    function champ(k, lib, m) { return '<label><span>' + lib + '</span><i><input data-rel="' + k + '" inputmode="decimal" autocomplete="off" value="' + (ini > 0 ? num(m) : '') + '" placeholder="?">' + sigle() + '</i></label>'; }
    function ligne(lib, m) { return '<p><span>' + lib + '</span><b class="' + ton(m) + '">' + esc(U.signMoney(m, dev())) + '</b></p>'; }
    return '<fieldset class="tr-rel" data-p="' + (p + f) + '"><legend>' + (S.multi() ? 'Bankroll « ' + esc((S.bankrolls().find(function (b) { return b.id === bk; }) || {}).nom || '') + ' »' : 'Ta bankroll') + '</legend>' +
      champ('ini', 'Au départ', ini) + ligne('Tes paris', p) + (Math.abs(f) > 0.004 ? ligne('Dépôts et retraits', f) : '') + champ('auj', 'Aujourd\'hui', cur) +
      '<small data-z="tr-rmsg" role="status">' + (ini > 0 ? 'Un chiffre n\'est pas bon ? Corrige-le, l\'autre suit.' : 'Remplis celui que tu connais, l\'autre se calcule.') + '</small></fieldset>';
  }
  function releveMaj(body, x, champ, garde) {
    var z = body.querySelector('.tr-rel'), n = U.num(champ.value), p = +z.dataset.p, auj = champ.dataset.rel === 'auj', msg = z.querySelector('[data-z=tr-rmsg]');
    if (n == null || !(n >= 0)) return;
    var ini = auj ? n - p : n, autre = z.querySelector('[data-rel=' + (auj ? 'ini' : 'auj') + ']');
    if (!(ini > 0)) {
      autre.value = '';
      msg.textContent = 'Tes paris t\'ont rapporté plus que ça : tu as dû retirer de l\'argent. Remplis plutôt « Au départ ».';
      return;
    }
    autre.value = num(auj ? ini : n + p);
    if (!garde) return;
    try { S.departLot(x.lot, x.bk, ini); msg.textContent = 'Enregistré ✓'; } catch (err) { msg.textContent = err.message || 'Impossible pour l\'instant'; }
  }

  /* ── Les paris qui attendent l'abonnement ─────────────────────────────── */
  var CLE = 'bk_transfert_v1', enAttente;      // [{nom, bk, neuve: {nom, initial} | null, bets}] : un groupe par bankroll
  /** Les groupes en attente, sans les paris déjà dans la liste (ni ceux de sauf). */
  function groupes(sauf) {
    if (enAttente === undefined) { try { enAttente = JSON.parse(localStorage.getItem(CLE)); } catch (_) { enAttente = null; } }
    if (!Array.isArray(enAttente) || S.mode === 'demo') return [];
    var ids = new Set(S.state.bets.concat(sauf || []).map(function (b) { return b.id; }));
    return enAttente.map(function (g) { return Object.assign({}, g, { bets: (g.bets || []).filter(function (b) { return b && !ids.has(b.id); }) }); }).filter(function (g) { return g.bets.length; });
  }
  /** Ce que l'essai gratuit n'a pas pris reste sur cet appareil, avec la bankroll choisie (neuve : à créer).
   *  Rend faux si la mémoire est pleine : il redéposera son fichier. */
  function garder(nom, l, bk, neuve) {
    var pris = new Set(S.state.bets.map(function (b) { return b.id; })), bets = l.filter(function (b) { return !pris.has(b.id); }), g = groupes(bets);
    var x = !neuve && g.find(function (y) { return !y.neuve && y.bk === bk; });
    if (x) { x.bets = bets.concat(x.bets); if (x.nom !== nom) x.nom = ''; }
    else if (bets.length) g.push({ nom: nom, bk: bk, neuve: neuve || null, bets: bets });
    enAttente = g;
    try { localStorage.setItem(CLE, JSON.stringify(g)); return true; } catch (_) { oublier(); return false; }
  }
  function oublier() { enAttente = null; try { localStorage.removeItem(CLE); } catch (_) { /* rien */ } }
  /** {nom, n} : les paris qui attendent, ou null. */
  function attente() {
    var g = groupes();
    return g.length ? { nom: g.length > 1 ? '' : g[0].nom, n: g.reduce(function (n, x) { return n + x.bets.length; }, 0) } : null;
  }
  /** Abonné : tout ce qui attendait entre d'un geste. avec : les paris de l'essai, déjà ajoutés au compte. Rend faux si rien n'est entré. */
  function reprendre(avec) {
    var g = groupes(), l, x;
    if (!g.length) return false;
    try {
      l = g.map(function (y) {
        var bk = y.bk, neuve = null;
        if (y.neuve) { try { neuve = S.addBankroll(y.neuve); bk = neuve.id; } catch (_) { bk = ''; } }
        if (!S.bankrolls().some(function (b) { return b.id === bk; })) bk = '';
        return enregistrer(y.bets, [], bk, neuve, null);
      });
    } catch (err) { ui().toast('Import impossible' + NB + ': ' + (err.message || 'réessaie'), 'err'); return false; }
    A = null;
    oublier();
    x = l[0];
    if (l.length > 1) {
      x = { lot: l.map(function (y) { return y.lot; }), paris: l.reduce(function (p, y) { return p.concat(y.paris); }, []), refus: 0, maj: 0, neuves: l.map(function (y) { return y.neuve; }),
        dans: S.bankrolls().filter(function (b) { return l.some(function (y) { return y.bk === b.id; }); }).map(function (b) { return b.nom; }) };
    }
    x.avec = avec || 0;
    fait(x);
    return true;
  }

  /* ── Annuler un transfert ─────────────────────────────────────────────── */
  /** lot : son nom, ou plusieurs (un par bankroll). */
  function annuler(lot, n) {
    if (!confirm('Enlever ' + (n > 1 ? 'les ' + n + ' paris' : 'le pari') + ' de ce transfert ? Tes autres paris ne bougent pas.')) return false;
    try { ui().toast('Transfert annulé' + NB + ': ' + pl([].concat(lot).reduce(function (s, x) { return s + S.annulerLot(x); }, 0), 'pari enlevé', 'paris enlevés'), 'info'); return true; }
    catch (err) { ui().toast(err.message || 'Impossible pour l\'instant', 'err'); return false; }
  }
  /** Réglages → Tes données : les transferts faits, à annuler si besoin. */
  function lotsHTML() {
    var l = S.lots().slice(0, 6);
    return l.length ? '<div class="tr-lots">' + l.map(function (x) {
      var p = U.paris(x.t);
      return '<div><span><b>Transfert du ' + esc(U.fdate(p.jour)) + '</b><small>' + pl(x.n, 'pari') + ' · fait à ' + esc(p.heure.replace(':', NB + 'h' + NB)) + '</small></span>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="lot-annuler" data-lot="' + esc(x.lot) + '" data-n="' + x.n + '">Annuler</button></div>';
    }).join('') + '</div>' : '';
  }
  /** Une porte vers le transfert, là où la page est encore vide. */
  function porteHTML() {
    return '<button type="button" class="tr-porte" data-act="transfert"><i>' + ico('upload') + '</i><span><b>Tu suis déjà tes paris ailleurs ?</b><small>Transfère tout ton historique d\'un coup : Bet-Analytix, MaBankroll, MyBankroll, Pikkit, Excel, Google Sheets…</small></span>' + ico('arrow') + '</button>';
  }

  BK.Transfert = {
    ouvrir: ouvrir, recevoir: recevoir, annuler: annuler, lotsHTML: lotsHTML, porteHTML: porteHTML, SOURCES: SOURCES,
    attente: attente, garder: garder, reprendre: reprendre, oublier: oublier, ensemble: ensemble, fait: fait
  };
})(window.BK = window.BK || {});
