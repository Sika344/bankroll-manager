/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — publique.html : lire la page d'une bankroll

   Le code est dans l'adresse (publique.html#CODE) : il ne part dans aucun
   journal de serveur web. Un seul appel, sans compte, à la porte de la base
   (sql/potes.sql, geste « publique »). Une page privée, fermée ou inconnue
   rend la même réponse : on ne dit pas laquelle.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, C = BK.Cartes, P = BK.Publique, CF = BK.CONF, ico = C.ico, ATTENTE = 15000;
  var page = document.getElementById('page'), code = '', tour = 0, visibles = 0;      // visibles : les paris terminés que la page peut montrer
  var MOTIFS = [['pub', 'Pub, pronos vendus, arnaque'], ['insultes', 'Insultes, propos haineux'], ['usurpation', 'Se fait passer pour quelqu\'un'], ['mineur', 'La personne a moins de 18 ans'], ['autre', 'Autre chose']];

  function erreur(quoi) { var e = new Error(quoi); e.code = quoi; return e; }
  /** Un geste sans compte : la réponse, ou une erreur dont « code » dit pourquoi. */
  function demander(geste, p) {
    var minuteur, trop = new Promise(function (_, non) { minuteur = setTimeout(function () { non(erreur('reseau')); }, ATTENTE); });
    var lu = fetch(CF.SB_URL + '/rest/v1/rpc/potes', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CF.SB_ANON, Authorization: 'Bearer ' + CF.SB_ANON }, body: JSON.stringify({ geste: geste, p: p }) })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          if (r.ok && j) return j;
          // Fonction absente (PGRST202) : la base n'est pas encore ouverte.
          throw erreur(j && j.code === 'P0001' ? String(j.message) : j && j.code === 'PGRST202' ? 'bientot' : 'panne');
        });
      }, function () { throw erreur('reseau'); });
    var fini = function () { clearTimeout(minuteur); };
    lu.then(fini, fini);
    return Promise.race([lu, trop]);
  }

  /* ── Écrans ───────────────────────────────────────────────────────────── */
  var SUITE = '<div class="empty-cta"><a class="btn btn-primary" href="app.html">Suivre ma bankroll</a><a class="btn btn-ghost" href="./">Voir comment ça marche</a></div>';
  function message(icone, titre, texte, suite) {
    page.innerHTML = '<div class="empty"><div class="empty-ico">' + ico(icone) + '</div><h1>' + titre + '</h1><p>' + texte + '</p>' + suite + '</div>';
  }
  function rate(e) {
    if (e.code === 'page_introuvable') message('lock', 'Cette page n\'est pas visible', 'Elle n\'est plus publique, ou le lien n\'est pas le bon. On vient de te l\'envoyer\u00a0? Vérifie qu\'il est entier.', SUITE);
    else if (e.code === 'bientot') message('clock', 'Les pages publiques ouvrent bientôt', 'Reviens avec le même lien dans quelques jours.', SUITE);
    else message('alert', 'La page n\'a pas pu s\'ouvrir', e.code === 'reseau' ? 'Vérifie ta connexion, puis réessaie.' : 'Le serveur ne répond pas\u00a0: réessaie dans un instant.', '<div class="empty-cta"><button type="button" class="btn btn-primary" data-act="relire">Réessayer</button></div>');
  }
  function signalement() {
    return '<details class="card pub-d pub-r"><summary>Signaler cette page' + ico('chev') + '</summary><form class="bk-form" novalidate><fieldset class="radios"><legend class="vh">Pourquoi</legend>' +
      MOTIFS.map(function (m, i) { return '<label><input type="radio" name="motif" value="' + m[0] + '"' + (i ? '' : ' checked') + '> ' + m[1] + '</label>'; }).join('') + '</fieldset>' +
      '<div class="form-end"><button type="submit" class="btn btn-danger">Envoyer le signalement</button></div><p class="hint" data-z="sig" role="status">On regarde chaque signalement, et on ferme la page s\'il le faut. Tu peux aussi écrire à <a href="mailto:contact@matchup-tennis.fr">contact@matchup-tennis.fr</a>.</p></form></details>';
  }
  function dessiner(d) {
    document.title = d.pseudo + ' · Bankroll Manager';
    visibles = d.n - d.caches;
    page.innerHTML = P.rendu(d) +
      '<section class="card pub-cta"><h2>Et toi, tu gagnes vraiment\u00a0?</h2><p>Écris ton pari en une phrase\u00a0: l\'outil fait les comptes, sport par sport.</p>' +
      '<div class="empty-cta"><a class="btn btn-primary" href="app.html">Commencer gratuitement</a><a class="btn btn-ghost" href="./">Voir comment ça marche</a></div><p class="hint">' + CF.ESSAI + ' paris offerts, sans inscription.</p></section>' + signalement();
    page.querySelector('.hero').insertAdjacentHTML('beforeend', '<button type="button" class="hero-share" data-act="partager" aria-label="Partager cette page">' + ico('share') + '<span>Partager</span></button>');
  }

  /* ── Gestes ───────────────────────────────────────────────────────────── */
  function lire() {
    var m = /^#([0-9a-f]{12})$/i.exec(location.hash), la = ++tour;
    code = m ? m[1].toLowerCase() : '';
    page.setAttribute('aria-busy', 'true');
    (code ? demander('publique', { code: code }) : Promise.reject(erreur('page_introuvable'))).then(dessiner2, rate2);
    function finir(f, x) { if (la !== tour) return; page.removeAttribute('aria-busy'); f(x); }
    function dessiner2(d) { finir(dessiner, d); }
    function rate2(e) { finir(rate, e); }
  }
  /** Les paris d'avant : à la suite de la liste. */
  function suite(b) {
    var l = page.querySelector('[data-z=paris]'), der = l.lastElementChild, la = tour;
    b.disabled = true;
    demander('publique', { code: code, avant: { k: der.dataset.k, id: der.dataset.id } }).then(function (r) {
      if (la !== tour) return;
      l.insertAdjacentHTML('beforeend', P.liste(r.paris));
      b.disabled = false;
      if (r.paris.length < P.PAR_PAGE || l.children.length >= visibles) b.remove();
      var premier = der.nextElementSibling;
      if (premier) { premier.tabIndex = -1; premier.focus({ preventScroll: true }); }     // au clavier, on reprend là où la liste continue
    }, function (e) {
      if (la !== tour) return;
      if (e.code === 'page_introuvable') { rate(e); return; }
      b.disabled = false; b.textContent = 'Réessayer';
    });
  }
  function partager(b) {
    var dit = function (t) { var s = b.querySelector('span'); s.textContent = t; setTimeout(function () { s.textContent = 'Partager'; }, 2500); };
    if (navigator.share) { navigator.share({ title: document.title, url: location.href }).catch(function () { /* fermé */ }); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(location.href).then(function () { dit('Lien copié ✓'); }, function () { dit('Copie l\'adresse en haut'); });
    else dit('Copie l\'adresse en haut');
  }
  page.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]'), a = b && b.dataset.act;
    if (a === 'suite') suite(b);
    else if (a === 'partager') partager(b);
    else if (a === 'relire') lire();
  });
  page.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, b = f.querySelector('[type=submit]'), z = f.querySelector('[data-z=sig]'), choisi = f.querySelector('input:checked');
    b.disabled = true;
    demander('signaler_page', { code: code, motif: choisi ? choisi.value : 'autre' }).then(function () {
      f.innerHTML = '<p class="hint" role="status" tabindex="-1">C\'est envoyé, merci. On regarde cette page.</p>';
      f.firstChild.focus();
    }, function (err) {
      b.disabled = false;
      z.textContent = err.code === 'page_introuvable' ? 'Cette page vient d\'être fermée.' : 'Rien n\'est parti\u00a0: réessaie, ou écris à contact@matchup-tennis.fr.';
    });
  });
  window.addEventListener('hashchange', lire);
  lire();
})(window.BK = window.BK || {});
