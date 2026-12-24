/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — la porte d'entrée du site

   Seul script lu dans <head> de la page de vente (index.html), avant le style.

   1. L'adresse du site était celle de l'outil jusqu'au 24/12/2026 : ses liens
      restent bons. Un onglet (#add), une invitation (#rejoindre-CODE), un
      retour de paiement (?abonnement=ok) ou du portail, l'application
      installée : tout ça va à l'outil (app.html), sans que la page de vente ne
      s'affiche.
   2. Celui qui a déjà des paris ou un compte ici voit « Ouvrir mon suivi » à
      la place de « Commencer gratuitement » (classe « connu »). Il n'est jamais
      renvoyé d'office : la page reste lisible par tous.
   Mêmes clés que js/store.js et js/config.js (vérifié par les tests).
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  var h = location.hash, q = location.search, retour = null, appli = false;
  try { retour = sessionStorage.getItem('bk_retour'); if (retour) sessionStorage.removeItem('bk_retour'); } catch (_) { /* stockage fermé */ }
  try { appli = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; } catch (_) { /* vieux navigateur */ }
  if (/^#(?:dash|potes|add|hist|ana|set|rejoindre-.+)$/.test(h) || /[?&]abonnement=/.test(q) || retour || appli) {
    document.documentElement.style.visibility = 'hidden';      // le temps d'y aller, même lentement
    location.replace('app.html' + q + (h || (retour ? '#' + retour : '')));
    return;
  }
  try {
    var L = window.localStorage;
    if (/"bets":\[\{/.test(L.getItem('bk_device_v2') || '') || L.getItem('bk-matchup-session')) document.documentElement.className += ' connu';
  } catch (_) { /* stockage fermé : la page du visiteur, rien de plus */ }
})();
