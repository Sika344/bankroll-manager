/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — avant l'affichage

   Seul script lu dans <head>, avant le style : la page s'affiche avant que les
   autres scripts ne soient lus, donc avec l'accroche du visiteur. Celui qui a
   déjà des paris, un compte, ou qui arrive sur un autre onglet que l'accueil
   la verrait clignoter : ici, on la masque d'avance (classe « bk-connu »).
   js/app.js l'enlève au premier dessin, quand il sait pour de bon.
   Mêmes clés que js/store.js et js/config.js (vérifié par les tests).
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  try {
    var L = window.localStorage, onglet = location.hash.slice(1);
    if ((onglet && onglet !== 'dash') || /"bets":\[\{/.test(L.getItem('bk_device_v2') || '') ||
      (L.getItem('bk_last_cloud_v2') && L.getItem('bk-matchup-session'))) document.documentElement.className += ' bk-connu';
  } catch (_) { /* stockage fermé : l'accroche s'affiche, rien de plus */ }
})();
