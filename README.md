# 💰 Bankroll Manager

Suivi de bankroll paris sportifs — site statique sur GitHub Pages, charte MatchUp Tennis, **à part de MatchUp**.
**20 paris offerts sans inscription, puis 5 €/mois sans engagement. Inclus dans MatchUp Premium**, qui y ajoute le programme tennis du jour.

**En ligne : https://sika344.github.io/bankroll-manager/**

## Ce que ça fait

- **Ajout par capture d'écran**, lue dans le navigateur (Tesseract.js embarqué) : la capture ne quitte pas le téléphone.
- **Saisie à la main**, tous sports.
- **Tableau de bord, historique, analyse** : bankroll, courbe, yield, réussite, drawdown, séries, CLV, découpages par bookmaker, cote, marché, mois… Garde-fous d'échantillon : pas de pourcentage sous 5 paris, chiffre grisé sous 20.
- **Garde-fous de jeu responsable** : mise max en % de la bankroll, limite de perte du mois, alerte de série de pertes — des alertes, jamais des blocages.
- **Export** JSON (sauvegarde) et CSV (Excel), **import** des sauvegardes (ancienne version comprise).
- **Application installable** (icône sur l'écran d'accueil, plein écran) qui **marche sans réseau** : `sw.js` garde la page et ses fichiers sur l'appareil (réseau d'abord pour la page, copie gardée hors connexion ; une nouvelle version n'est gardée qu'une fois tous ses fichiers gardés). Il ne touche qu'aux fichiers du site : jamais au compte, à MatchUp, à Stripe. Installation depuis Réglages (bouton, ou marche à suivre sur iPhone).
- **Avec MatchUp Premium** : ajout depuis le programme tennis du jour (ATP, Challenger, WTA, ITF), photo du match au moment du pari (cotes, value, styles), captures reliées toutes seules au programme, paris tennis réglés automatiquement, découpages surface / circuit / tour.

## Trois niveaux

| | Sans compte (essai) | Abonné Bankroll · 5 €/mois | MatchUp Premium |
|---|---|---|---|
| Paris | 20, sur l'appareil | illimités | illimités |
| Où vivent les paris | dans le navigateur | sur le compte, tous les appareils | sur le compte, tous les appareils |
| Capture, saisie, stats, export | ✓ | ✓ | ✓ |
| Programme, cotes, analyse MatchUp | — | — | ✓ |
| Règlement automatique, CLV relevée | — | — | ✓ |

- **Essai** : `BK.CONF.ESSAI` paris (20) enregistrés sur l'appareil. Au-delà, l'ajout ouvre l'offre ; les paris déjà là restent lisibles, réglables, modifiables, exportables. L'import et la recopie d'un ancien compte ne sont jamais bornés.
- **Le site ne lit RIEN de MatchUp sans Premium** : aucune requête à `api/data` (programme, résultats). Seuls `horaire.js` et `drapeaux.js` (heure d'un match, drapeau d'un tournoi : du code, pas des données) sont chargés pour tout le monde.
- **Compte** = compte MatchUp Tennis (même projet Supabase, mêmes identifiants). Il se crée ici au moment de s'abonner (compte gratuit MatchUp, origine « bankroll », sans inscription à la liste d'e-mails), ou sur matchup-tennis.fr. Session propre à ce site. Mot de passe oublié : le lien de l'e-mail ouvre matchup-tennis.fr.
- **Abonnement** : page de paiement Stripe (compte Stripe dédié au Bankroll), case « CGV + début immédiat » obligatoire (version `BK.CONF.CGV`, gardée par le serveur), retour sur `?abonnement=ok|annule`, activation dès que Stripe confirme. Gestion, factures et résiliation : portail Stripe, depuis Réglages → Compte et abonnement.
- Conditions : [`cgv.html`](cgv.html) (rétractation 14 jours avec remboursement intégral ; identité de l'éditeur = celle de MatchUp Tennis, renvoi à ses mentions légales).

## Côté MatchUp (dépôt `Sika344/-aceedge-data`)

- `api/bankroll.js` : accès (`premium`, `acces`, `abonnement`), synchro des paris, et les opérations `checkout`, `portail`, `verifier`. `api/bankroll-stripe.js` : webhook Stripe du compte Bankroll. `api/_bankroll-abonnement.js` : règles communes. `sql/bankroll.sql` : les trois tables (paris, réglages, abonnements).
- Variables Vercel : `STRIPE_BANKROLL_SECRET_KEY`, `STRIPE_BANKROLL_WEBHOOK_SECRET`. Sans elles, l'abonnement répond « pas encore ouvert » ; le reste marche.
- `api/data/[file].js` et `api/bankroll.js` autorisent l'origine `https://sika344.github.io` (CORS) ; `api/bankroll.js` n'accepte que les pages de retour de paiement de ce site. **Un domaine personnalisé un jour = l'ajouter dans ces deux fichiers** (origines ET pages de retour), sinon le navigateur bloque tout et Stripe ne revient pas.
- Mode d'emploi complet (Stripe, webhook, SQL, ordre de mise en ligne) : CLAUDE.md de MatchUp, §19undecies.

## Données

Sans compte, tout reste dans le navigateur (`localStorage`, clé `bk_device_v2`). Avec l'accès, les paris vivent sur le compte (copie locale `bk_cloud_v2:<compte>` et file d'écritures `bk_queue_v2:<compte>` : rien ne se perd hors connexion). Les paris de la première version (clé `bkm_state_v1`) sont repris automatiquement au premier passage ; la clé API et le jeton GitHub qu'elle pouvait contenir sont retirés de l'appareil.

## Essais

```bash
npm install && npx playwright install chromium   # une fois
npm test                                         # tout

node tests/unitaires.js          # magasin : essai, accès, coupure d'accès, paiement (sans dépendance)
node tests/navigateur.js         # parcours complets dans Chromium (Playwright)
node tests/navigateur.js essai   # seulement les scénarios dont le nom contient « essai »
MOBILE=1 node tests/navigateur.js            # sur téléphone (iPhone 13)
CAPTURES=/un/dossier node tests/navigateur.js # + captures des écrans clés
```

Tout y est simulé par `tests/simulation.js` (api/bankroll, api/data, Supabase, pages Stripe, horaire.js et drapeaux.js réécrits au minimum) : rien ne sort sur le réseau, et chaque lecture de données MatchUp est comptée. Le scénario « mise en page » vérifie aussi, de 320 px à l'écran du test, qu'aucun bouton, champ ou texte ne sort de son cadre (essai, offre, connexion, chaque état du compte).

## Code

HTML/CSS/JS sans étape de build. `js/` : `config` (adresses, prix, essai, version des CGV), `core`, `markets` (marchés structurés), `settle` (règlement automatique), `stats`, `mu` (programme MatchUp, Premium seulement), `auth` (compte MatchUp, inscription), `store` (appareil / compte, essai, abonnement), `form` (ticket), `ui`, `score` (saisie des scores, règlement de tous les paris du match), `add`, `demo` (exemple fictif), `ocr` (lecture de capture), `pwa` (installation, inscription de `sw.js`), `app`. `sports` : les 21 sports (marchés, exemples, compétitions). À la racine : `sw.js` (hors ligne), `manifest.webmanifest` et `icons/`. Bibliothèques embarquées dans `vendor/` (Supabase JS, Chart.js, Tesseract.js 5.1.1), police Inter Tight dans `fonts/` (OFL).
