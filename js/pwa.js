/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — application installable (BK.PWA)

   - Hors ligne : sw.js garde la page et ses fichiers sur l'appareil ; le
     site s'ouvre et s'utilise sans réseau.
   - Installation : un bouton quand le navigateur sait installer (Chrome,
     Edge, Android), sinon la marche à suivre (iPhone, iPad : Safari →
     Partager → « Sur l'écran d'accueil »).
   Pas de bandeau surprise du navigateur : l'offre est dans Réglages, plus un
   rappel discret sur le tableau de bord du téléphone une fois le site
   adopté (5 paris), qu'on ferme d'un geste pour de bon.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var CLE_NON = 'bk_install_non';
  var MIN_PARIS = 5;
  var P = { invite: null, faite: false };

  function autonome() {
    try { if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true; } catch (_) { /* rien */ }
    return window.navigator.standalone === true;
  }
  function ios() {
    var ua = navigator.userAgent || '';
    return /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  }
  function tactile() {
    try { return window.matchMedia('(pointer: coarse)').matches; } catch (_) { return false; }
  }
  function refuse() { try { return localStorage.getItem(CLE_NON) === '1'; } catch (_) { return false; } }

  /** 'app' : ouvert en application ; 'faite' : installée depuis cet onglet ;
   *  'bouton' : le navigateur sait installer ; 'ios' : marche à suivre
   *  Safari ; 'menu' : menu du navigateur. */
  function mode() {
    if (autonome()) return 'app';
    if (P.faite) return 'faite';
    if (P.invite) return 'bouton';
    if (ios()) return 'ios';
    return 'menu';
  }

  /** Ouvre la fenêtre d'installation du navigateur (une seule fois par invite). */
  function installer() {
    var e = P.invite;
    if (!e) return Promise.resolve(false);
    P.invite = null;
    try {
      e.prompt();
      return Promise.resolve(e.userChoice).then(function (r) { return !!r && r.outcome === 'accepted'; }, function () { return false; });
    } catch (_) { return Promise.resolve(false); }
  }
  function plusJamais() { try { localStorage.setItem(CLE_NON, '1'); } catch (_) { /* rien */ } }

  /** Carte « Application » de Réglages. */
  function carte() {
    var m = mode(), cloud = BK.Store && BK.Store.mode === 'cloud', corps;
    if (m === 'app') {
      corps = '<p class="hint">✓ Tu es dans l\'application. Elle s\'ouvre même sans réseau\u00a0: ' +
        (cloud ? 'tes paris s\'ajoutent hors connexion et partent au retour du réseau.' : 'tes paris restent sur cet appareil.') + '</p>';
    } else if (m === 'faite') {
      corps = '<p class="hint">✓ Application installée\u00a0: ouvre-la depuis ton écran d\'accueil.</p>';
    } else {
      corps = '<p class="hint">Une icône sur ton écran d\'accueil, l\'ouverture en plein écran, et le site marche même sans réseau.</p>';
      if (m === 'bouton') {
        corps += '<div class="row-btns"><button class="btn btn-primary btn-sm" data-act="installer" type="button">📲 Installer l\'application</button></div>';
      } else if (m === 'ios') {
        corps += '<ol class="inst-pas"><li>Dans Safari, touche <b>Partager</b> (le carré avec une flèche vers le haut).</li>' +
          '<li>Choisis <b>Sur l\'écran d\'accueil</b>, puis <b>Ajouter</b>.</li></ol>' +
          '<p class="hint">Sur iPhone, l\'appli garde ses données à part de Safari\u00a0: ' +
          (cloud ? 'connecte-toi dedans, tes paris y sont synchronisés.'
            : 'pour y retrouver tes paris, exporte ta sauvegarde (JSON) ci-dessous, puis importe-la dans l\'appli. Abonné\u00a0? Connecte-toi, tout est synchronisé.') + '</p>';
      } else {
        corps += '<p class="hint">Sur téléphone\u00a0: menu du navigateur, puis « Ajouter à l\'écran d\'accueil » ou « Installer l\'application ». ' +
          'Sur ordinateur, Chrome et Edge proposent « Installer » dans la barre d\'adresse.</p>';
      }
    }
    return '<div class="card" id="bk-app"><div class="card-h"><h3><svg class="i" aria-hidden="true"><use href="#i-phone"/></svg>Application</h3></div>' + corps + '</div>';
  }

  /** Rappel discret du tableau de bord : téléphone, site adopté, pas refusé. */
  function rappel(nParis) {
    var m = mode();
    if ((m !== 'bouton' && m !== 'ios') || nParis < MIN_PARIS || !tactile() || refuse()) return '';
    return '<div class="inst" role="note"><span class="inst-t">📲 <b>Installe l\'appli</b>\u00a0: une icône sur ton écran d\'accueil, et ça marche même sans réseau.</span>' +
      (m === 'bouton' ? '<button class="btn btn-primary btn-sm" data-act="installer" type="button">Installer</button>'
        : '<button class="btn btn-ghost btn-sm" data-act="go" data-view="set" data-ancre="bk-app" type="button">Comment\u00a0?</button>') +
      '<button class="inst-x" data-act="installer-non" type="button" aria-label="Ne plus proposer" title="Ne plus proposer">×</button></div>';
  }

  function rafraichir() {
    var A = BK.App;
    if (A && A.app && (A.app.view === 'set' || A.app.view === 'dash')) A.go(A.app.view, false);
  }

  /* Le site marche sans travailleur : s'il ne s'installe pas (navigation
     privée, ancien navigateur), rien ne change. */
  if ('serviceWorker' in navigator && window.isSecureContext && !(BK.CONF && BK.CONF.HORS_LIGNE === false)) {
    var inscrit = false, inscrire = function () {
      if (inscrit) return;
      inscrit = true;
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () { /* rien */ });
    };
    // Page chargée. Ou quelques secondes plus tard, si un fichier d'un autre site n'en finit pas d'arriver.
    if (document.readyState === 'complete') inscrire(); else { window.addEventListener('load', inscrire); setTimeout(inscrire, 4000); }
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    P.invite = e;
    rafraichir();
  });
  window.addEventListener('appinstalled', function () {
    P.invite = null; P.faite = true;
    rafraichir();
    if (BK.UI) BK.UI.toast('Application installée ✓ Retrouve-la sur ton écran d\'accueil.', 'ok');
  });

  BK.PWA = { mode: mode, installer: installer, plusJamais: plusJamais, carte: carte, rappel: rappel, MIN_PARIS: MIN_PARIS };
})(window.BK = window.BK || {});
