/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — travailleur hors ligne (service worker)

   Le site s'ouvre et s'utilise même sans réseau : la page, ses scripts, son
   style et ses icônes sont gardés sur l'appareil. Les paris d'un compte
   attendent le retour du réseau dans la file d'envoi du magasin ; ceux de
   l'appareil sont déjà dans le navigateur.

   Ne touche QU'AUX fichiers de ce site (même origine, sous son dossier, GET).
   Jamais au compte (Supabase), à MatchUp (matchup-tennis.fr : horaire.js,
   drapeaux.js, API), à Stripe ni aux polices : le navigateur les traite
   comme s'il n'y avait pas de travailleur.

   - La page : le réseau d'abord, donc toujours la dernière version en
     ligne ; la copie gardée sert hors connexion, ou si le réseau traîne.
     Une nouvelle page n'est gardée qu'une fois TOUS les fichiers qu'elle
     cite gardés : la copie hors ligne est toujours complète et cohérente.
   - Les fichiers : la copie gardée tout de suite, rafraîchie en arrière-plan.
     Les anciennes versions (?v=…) partent quand la page n'en parle plus.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
var CACHE = 'bankroll-manager-1';
var DELAI_PAGE = 5000;                                 // réseau qui traîne : copie gardée
var BASE = new URL('./', self.location.href).href;     // https://…/bankroll-manager/
var CHEMIN = new URL(BASE).pathname;                   // /bankroll-manager/

function bonne(r) { return !!r && r.ok && r.type === 'basic'; }

/** Une réponse qui a suivi une redirection ne peut pas servir une
 *  navigation : on en garde une copie sans cette marque. */
function propre(r) {
  if (!r.redirected) return Promise.resolve(r);
  return r.blob().then(function (b) { return new Response(b, { status: r.status, statusText: r.statusText, headers: r.headers }); });
}

/** Clé d'une page : l'accueil (« / », « index.html », avec ou sans ?…) → BASE. */
function clePage(url) {
  var u = new URL(url);
  u.hash = ''; u.search = '';
  if (u.pathname === CHEMIN || u.pathname === CHEMIN + 'index.html') return BASE;
  return u.href;
}
function pageGardable(cle) { return cle === BASE || /\.html$/.test(cle); }

/** Fichiers de ce site cités par la page : scripts, style, icônes, manifeste. */
function fichiersDe(html) {
  var vus = {}, liste = [];
  html.replace(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"/gi, function (_, brut) {
    var u;
    try { u = new URL(brut.replace(/&amp;/g, '&'), BASE); } catch (e) { return ''; }
    u.hash = '';
    if (u.origin !== self.location.origin || u.pathname.indexOf(CHEMIN) !== 0 || u.pathname === CHEMIN) return '';
    if (!vus[u.href]) { vus[u.href] = 1; liste.push(u.href); }
    return '';
  });
  return liste;
}

/** Nouvelle page d'accueil : ses fichiers d'abord, la page ensuite, puis le
 *  ménage des versions qu'elle ne cite plus. Un fichier manquant → on
 *  garde l'ancienne copie, complète. */
function majCoque(reponse) {
  return reponse.clone().text().then(function (html) {
    var liste = fichiersDe(html), cites = {};
    liste.forEach(function (u) { cites[u] = 1; });
    return caches.open(CACHE).then(function (c) {
      return Promise.all(liste.map(function (u) {
        return c.match(u).then(function (deja) {
          if (deja) return null;
          return fetch(u, { cache: 'no-cache' }).then(function (r) {
            if (!bonne(r)) throw new Error(u + ' : ' + r.status);
            return c.put(u, r);
          });
        });
      }))
        .then(function () { return propre(reponse); })
        .then(function (p) { return c.put(BASE, p); })
        .then(function () { return c.keys(); })
        .then(function (cles) {
          return Promise.all(cles.map(function (q) {
            return new URL(q.url).searchParams.has('v') && !cites[q.url] ? c.delete(q) : null;
          }));
        });
    });
  });
}

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(fetch(new Request(BASE, { cache: 'reload' }))
    .then(function (r) { return bonne(r) ? majCoque(r) : null; })
    .catch(function () { /* hors connexion : la prochaine visite s'en charge */ }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('bankroll-manager-') === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/** Page : réseau d'abord ; copie gardée hors connexion, sur erreur du
 *  serveur, ou au bout de DELAI_PAGE si le réseau traîne. */
function page(e) {
  var q = e.request, cle = clePage(q.url), copie = null;
  var reseau = fetch(q).then(function (r) {
    if (bonne(r) && pageGardable(cle)) copie = r.clone();
    return r;
  });
  e.waitUntil(reseau.then(function () {
    if (!copie) return null;
    if (cle === BASE) return majCoque(copie);
    return Promise.all([caches.open(CACHE), propre(copie)]).then(function (x) { return x[0].put(cle, x[1]); });
  }).catch(function () { /* rien : la copie gardée reste */ }));

  return caches.open(CACHE).then(function (c) { return c.match(cle); }).then(function (garde) {
    if (!garde) return reseau;
    return new Promise(function (rendre) {
      var fini = false;
      function finir(r) { if (!fini) { fini = true; clearTimeout(minuterie); rendre(r); } }
      var minuterie = setTimeout(function () { finir(garde); }, DELAI_PAGE);
      reseau.then(function (r) { finir(r.status >= 500 ? garde : r); }, function () { finir(garde); });
    });
  });
}

/** Fichier : copie gardée tout de suite (sinon le réseau), et mise à jour
 *  de la copie en arrière-plan. */
function fichier(e) {
  var q = e.request, ecrit = null;
  var reseau = fetch(q).then(function (r) {
    if (bonne(r)) {
      var x = r.clone();
      ecrit = caches.open(CACHE).then(function (c) { return c.put(q, x); });
    }
    return r;
  });
  e.waitUntil(reseau.then(function () { return ecrit; }).catch(function () { /* hors connexion */ }));
  return caches.open(CACHE).then(function (c) { return c.match(q); }).then(function (garde) { return garde || reseau; });
}

self.addEventListener('fetch', function (e) {
  var q = e.request;
  if (q.method !== 'GET') return;
  var u = new URL(q.url);
  if (u.origin !== self.location.origin || u.pathname.indexOf(CHEMIN) !== 0) return;
  if (q.mode === 'navigate') { e.respondWith(page(e)); return; }
  if (q.cache === 'no-store' || q.cache === 'only-if-cached' || q.headers.has('range')) return;
  if (u.pathname === CHEMIN + 'sw.js') return;
  e.respondWith(fichier(e));
});
