/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le site change d'adresse (BK.Adresse)

   Le site est né sur GitHub Pages (ANCIENNE) ; il passe sous son nom de
   domaine (NOUVELLE ; vide : pas encore). Les deux adresses servent les mêmes
   fichiers : la page de vente et l'outil, ouverts à l'ancienne, passent à la
   nouvelle, au même endroit (onglet, invitation, retour de paiement).

   Un navigateur ne montre pas à un site ce qu'un autre a gardé : les paris
   notés sans compte partent donc avec la personne, dans l'adresse, après le
   « # » (cette partie-là n'est envoyée à aucun serveur). À l'arrivée,
   js/app.js les prend ici et js/store.js les range sur l'appareil. Ceux d'un
   compte sont sur le serveur : il suffit de se reconnecter.

   Rien n'est effacé à l'ancienne adresse, et on y reste cette fois-là :
     - hors connexion ;
     - avec des paris pas encore partis vers le compte, ou ceux de la version
       de juillet jamais repris : l'outil s'en occupe en s'ouvrant ;
     - avec trop de paris pour tenir dans une adresse (environ 80 ; l'essai
       gratuit en compte 20).
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var NOUVELLE = '';                            // https://…/, avec le « / » de la fin
  var ANCIENNE = 'https://sika344.github.io';
  var MOT = '#demenage=', MAX = 80000;          // longueur d'adresse que tous les navigateurs acceptent

  /** Ce que cet appareil garde, prêt à voyager. '' : rien. null : pas cette fois. */
  function emballer(suite) {
    var L, i, k;
    try { L = window.localStorage; L.getItem('bk_device_v2'); } catch (_) { return ''; }      // stockage fermé
    try {
      var brut = L.getItem('bk_device_v2');
      for (i = 0; i < L.length; i++) {
        k = L.key(i);
        if (/^bk_queue_v2:/.test(k) && L.getItem(k) !== '[]') return null;
      }
      if (!brut && L.getItem('bkm_state_v1')) return null;
      var d = JSON.parse(brut || '{}'), compte = !!L.getItem('bk-matchup-session');
      var garde = (d.bets || []).length || (d.mvts || []).length || (d.settings || {}).initialized;
      if (!garde && !compte) return '';
      var p = garde ? { bets: d.bets, mvts: d.mvts, settings: d.settings } : {};
      p.suite = suite; p.compte = compte;
      var t = btoa(unescape(encodeURIComponent(JSON.stringify(p))));
      return t.length > MAX ? null : t;
    } catch (_) { return null; }                // illisible d'ici : l'outil, lui, sait quoi en faire
  }

  function partir() {
    if (!NOUVELLE || location.origin !== ANCIENNE || navigator.onLine === false) return;
    var paquet = emballer(location.hash.slice(1));
    if (paquet === null) return;
    document.documentElement.style.visibility = 'hidden';
    window.stop();                              // l'outil d'ici ne démarre pas pendant qu'on part
    location.replace(NOUVELLE + (paquet ? 'app.html' : location.pathname.replace(/^.*\//, '').replace('index.html', '')) +
      location.search + (paquet ? MOT + paquet : location.hash));
  }

  /** Ce qui arrive de l'ancienne adresse : {compte, bets, mvts, settings} ; null : rien. La barre d'adresse redevient celle qu'on avait demandée. */
  function arrivee() {
    if (location.hash.indexOf(MOT) !== 0) return null;
    var a = null;
    try { a = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(MOT.length))))); } catch (_) { /* adresse coupée ou inventée */ }
    if (!a || typeof a !== 'object') a = null;
    try { history.replaceState(null, '', location.pathname + location.search + (a && a.suite ? '#' + a.suite : '')); } catch (_) { /* rien */ }
    if (!a) return null;
    // Le lien d'un inconnu ne range rien ici sans l'accord de la personne.
    var sur = document.referrer.indexOf(ANCIENNE + '/') === 0 || !(a.bets || a.mvts || a.settings) || confirm('Reprendre ici les paris gardés à l\'ancienne adresse du site ?');
    return sur ? a : { compte: a.compte };
  }

  BK.Adresse = { arrivee: arrivee };
  partir();
})(window.BK = window.BK || {});
