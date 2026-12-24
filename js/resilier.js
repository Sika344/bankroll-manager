/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — résilier ou se rétracter (resilier.html)

   La demande est écrite ici, relue par le client, puis part de SON appli
   e-mail : il en garde la preuve, datée. La page n'envoie et ne garde rien.
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var doc = document, CONTACT = 'contact@matchup-tennis.fr';
  function un(s, d) { return (d || doc).querySelector(s); }
  function z(n) { return (n < 10 ? '0' : '') + n; }
  function jour(d) { return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear(); }
  var MODELES = {
    resiliation: { objet: 'Résiliation de mon abonnement au Bankroll Manager',
      texte: 'Je vous notifie la résiliation de mon abonnement au Bankroll Manager, à la fin de la période déjà payée.' },
    retractation: { objet: 'Rétractation : abonnement au Bankroll Manager',
      texte: 'Je vous notifie ma rétractation du contrat portant sur l\'abonnement au Bankroll Manager, et je demande le remboursement des sommes payées.' }
  };
  [].forEach.call(doc.querySelectorAll('[data-demande]'), function (f) {
    var quoi = f.getAttribute('data-demande'), m = MODELES[quoi], r = un('[data-recap=' + quoi + ']'), message = '';
    function refuse(champ, mot) {
      var e = un('.err-f', f);
      e.textContent = mot; e.hidden = false;
      champ.setAttribute('aria-invalid', 'true'); champ.focus();
    }
    f.addEventListener('input', function (e) { e.target.removeAttribute('aria-invalid'); un('.err-f', f).hidden = true; });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var nom = f.elements.nom.value.trim(), email = f.elements.email.value.trim(), d = f.elements.date && f.elements.date.value, a = new Date();
      if (!nom) { refuse(f.elements.nom, 'Il manque ton nom.'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { refuse(f.elements.email, 'Il manque l\'adresse e-mail de ton compte.'); return; }
      message = 'Bonjour,\n\n' + m.texte + '\n\nNom : ' + nom + '\nE-mail du compte : ' + email +
        (d ? '\nAbonné depuis le : ' + d.split('-').reverse().join('/') : '') +
        '\nDemande faite le : ' + jour(a) + ' à ' + z(a.getHours()) + 'h' + z(a.getMinutes()) +
        '\n\nMerci de m\'en accuser réception à cette adresse.';
      un('[data-z=texte]', r).textContent = message;
      un('[data-z=envoyer]', r).href = 'mailto:' + CONTACT + '?subject=' + encodeURIComponent(m.objet) + '&body=' + encodeURIComponent(message.replace(/\n/g, '\r\n'));
      f.hidden = true; r.hidden = false; r.focus();
    });
    un('[data-z=corriger]', r).addEventListener('click', function () { r.hidden = true; f.hidden = false; f.elements.nom.focus(); });
    un('[data-z=copier]', r).addEventListener('click', function () {
      var b = this;
      function fait() { b.textContent = 'Message copié'; setTimeout(function () { b.textContent = 'Copier le message'; }, 2500); }
      function choisir() {      // pas d'accès au presse-papiers : le texte est sélectionné, prêt à copier
        var s = window.getSelection(), p = doc.createRange();
        p.selectNodeContents(un('[data-z=texte]', r)); s.removeAllRanges(); s.addRange(p);
        b.textContent = 'Message sélectionné';
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(message).then(fait, choisir); else choisir();
    });
  });
})();
