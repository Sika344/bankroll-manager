/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — un fichier de la page n'est pas arrivé

   L'outil tient en une cinquantaine de fichiers. Que le réseau coupe une
   seconde et l'un d'eux se perd : la page s'ouvre, mais un bouton ne fait
   rien, ou une fenêtre attend sans fin. Alors la page se recharge d'elle-même,
   une fois. Si ça ne suffit pas (ou sans réseau), elle le dit.

   Premier script de la page : un script en « defer » dit son échec quand
   vient son tour, il faut déjà écouter. Ne garde rien sur l'appareil.
   horaire.js, drapeaux.js et la lecture de capture ne sont pas concernés :
   demandés plus tard, ils ont leur propre message.
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  /** Cette page vient-elle déjà d'être rechargée ? Dans le doute, oui : jamais de rechargement en boucle. */
  function rechargee() {
    var n = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
    if (n) return n.type === 'reload';
    return !performance.navigation || performance.navigation.type === 1;
  }
  function dire() {
    var z = document.createElement('div');
    z.className = 'bk-panne';
    z.setAttribute('role', 'alert');
    z.innerHTML = '<p><b>La page n\'est pas arrivée en entier.</b> Vérifie ta connexion, puis recharge.</p>' +
      '<div><button type="button" class="btn btn-ghost btn-sm">Fermer</button><button type="button" class="btn btn-primary btn-sm">Recharger</button></div>';
    var b = z.querySelectorAll('button');
    b[0].addEventListener('click', function () { z.remove(); });
    b[1].addEventListener('click', function () { location.reload(); });
    document.body.appendChild(z);
  }
  var vu = false;
  window.addEventListener('error', function (e) {
    var s = e.target;
    if (vu || !s || s.tagName !== 'SCRIPT' || !s.defer) return;
    vu = true;
    if (navigator.onLine !== false && !rechargee()) location.reload(); else dire();
  }, true);
})();
