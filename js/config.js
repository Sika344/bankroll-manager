/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — réglages du site (BK.CONF)

   Le site est À PART de MatchUp Tennis (dépôt Sika344/bankroll-manager,
   son projet Vercel). Depuis le 20/12/2026 il est vendu 5 € par mois, et inclus
   dans MatchUp Premium (comptes communs : même projet Supabase) :
     - sans abonnement : ESSAI paris gratuits sur l'appareil, sans compte ;
     - compte gratuit : l'essai, plus les paris réglés tout seuls : le tennis
       (api/bankroll?tennis=jours), et les sports que le serveur suit
       (?scores=sport:jour ; avant la connexion, REGLES_SEULS les dit) ;
     - abonné Bankroll (5 €/mois) : paris illimités, synchronisés entre
       appareils, programme tous sports (api/bankroll) ;
     - MatchUp Premium : tout ça, plus le programme tennis du jour, les cotes
       et l'analyse (api/data : matches, matches_wta, recentHistory_*).
   Pour un compte qui n'est pas Premium, le site ne lit de MatchUp que le score
   final des matchs de tennis : ni programme, ni cote, ni analyse.
   Côté MatchUp, ce site est autorisé (CORS) dans api/data/[file].js et
   api/bankroll.js, et ses pages de retour de paiement dans api/bankroll.js.
   ⚠️ Un domaine personnalisé = l'ajouter LÀ-BAS aussi (les deux fichiers),
   sinon le navigateur bloque toutes les lectures et Stripe ne revient pas.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var MU = 'https://matchup-tennis.fr';
  BK.CONF = {
    MU: MU,
    DATA: MU + '/api/data/',
    PAIRE: MU + '/api/h2h-paire',   // deux joueurs : styles, Elo, face-à-face (Premium)
    SYNC: MU + '/api/bankroll',
    // Compte MatchUp : même projet Supabase que matchup-tennis.fr. La clé
    // « anon » est publique par nature (chaque page du site MatchUp la porte) ;
    // ce qu'elle permet est borné par les règles de la base, pas par le secret.
    SB_URL: 'https://jnthxdjcykkmgjjjivad.supabase.co',
    SB_ANON: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpudGh4ZGpjeWtrbWdqamppdmFkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5MTExNDUsImV4cCI6MjA4OTQ4NzE0NX0.oXuDzZ7fA6c4J_wBiJpzkkRMpaj_EwMJalVlk2B1k0g',
    // Session gardée sous SA clé : jamais partagée avec matchup-tennis.fr (deux
    // sites qui rafraîchiraient le même jeton feraient révoquer la session).
    SESSION_KEY: 'bk-matchup-session',
    // Essai gratuit : paris enregistrables sur l'appareil sans abonnement.
    ESSAI: 20,
    PRIX: '5\u00a0€/mois', // espace insécable : « 5 » et « € » jamais séparés
    // Formule annuelle (39 €/an) : proposée seulement si le serveur l'annonce
    // (formules du compte) ; avant connexion, sur la foi de ANNUEL.
    ANNUEL: true,
    PRIX_AN: '39\u00a0€/an',
    PRIX_AN_MOIS: '3,25\u00a0€/mois',
    ECO_AN: '35\u00a0%',
    // Ce qu'un compte gratuit règle tout seul, en plus du tennis, pour les phrases lues AVANT la connexion (rien n'est alors
    // demandé au serveur). Connecté, c'est lui qui le dit (scores et scoresSans, dans l'état du compte) : garder les deux
    // d'accord. sans : les compétitions que ses sources n'ont pas. Une source coupée = la retirer ici aussi, et relire les
    // trois phrases de la page de vente (index.html).
    REGLES_SEULS: {
      sports: ['Football', 'Basketball', 'Rugby', 'Hockey', 'Football US', 'Baseball', 'MMA'],
      sans: {
        'Football': ['National'], 'Basketball': ['Betclic Élite', 'Pro B', 'Liga ACB', 'Coupe du monde FIBA', 'EuroBasket'], 'Rugby': ['Pro D2'],
        'Hockey': ['Ligue Magnus', 'KHL', 'SHL', 'Liiga', 'DEL', 'Championnat du monde'], 'Baseball': ['NPB', 'KBO'], 'MMA': ['ARES', 'Hexagone MMA']
      }
    },
    // Version des CGV (cgv.html) : envoyée au paiement quand la case est
    // cochée, gardée par le serveur. À changer avec le texte des CGV.
    CGV: '2026-12-29',
    // Mode potes (js/potes.js) : les groupes privés, leur fil, leur classement. false : mis de côté. Pas d'onglet, pas de
    // carte dans Réglages, rien demandé à la base pour les groupes ; un lien d'invitation mène à l'accueil et le dit. Rien
    // n'est effacé, ni ici ni dans la base. true : tout revient, l'onglet se pose au démarrage. Remettre en même temps ses
    // règles dans les conditions (cgv.html, article 10) : elles sont dans l'historique du dépôt, version 20261229a.
    MODE_POTES: false,
    // Version des règles des pages publiques et, quand il est ouvert, du mode potes (cgv.html#potes), gardée dans le
    // profil de chacun quand la case est cochée. À changer avec ce texte.
    POTES: '2026-12-29',
    LINKS: {
      cgv: 'cgv.html',
      home: MU + '/',
      premium: MU + '/#pricing',
      signup: MU + '/compte?signup=1',
      account: MU + '/compte',
      app: MU + '/app',
      reset: MU + '/compte?reset=1'
    }
  };
})(window.BK = window.BK || {});
