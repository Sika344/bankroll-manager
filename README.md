# 💰 Bankroll Manager

Suivi de bankroll paris sportifs — site statique sur GitHub Pages, charte MatchUp Tennis, **à part de MatchUp**.
**20 paris offerts sans inscription, puis 5 €/mois ou 39 €/an sans engagement**, programme tous sports compris (un pari en deux touches, réglé tout seul au score final, cote de clôture relevée). **Inclus dans MatchUp Premium**, qui y ajoute le programme tennis MatchUp et son analyse.

**En ligne : https://sika344.github.io/bankroll-manager/**

## Ce que ça fait

- **Programme tous sports** (abonnés et Premium, `js/prog.js`) : football (Ligue 1, Ligue 2, Premier League, Liga, Serie A, Bundesliga, coupes d'Europe…), NBA, Euroligue, NHL, NFL, MLB, rugby, MMA, boxe, tennis, sur 4 jours, avec les cotes moyennes des bookmakers (1N2 ou vainqueur, plus/moins, handicap). Une cote touchée = une ligne de ticket prête (sport, compétition, équipes, horaire, marché, cote) ; le marché changé, la cote suit ; « Ta cote ±x % vs juste prix » (sans la marge, Pinnacle d'abord). Le pari se **règle tout seul au score final** quand le score suffit (prolongation possible → « à vérifier », d'un geste) et la **cote de clôture** est relevée : CLV sans rien taper, combinés compris (produit), live et cotes boostées exclus. Un match reporté est suivi. Une ligne tapée à la main se relie au programme (« 📅 Relier »).
- **Ajout par capture d'écran**, lue dans le navigateur (Tesseract.js embarqué) : la capture ne quitte pas le téléphone. Une page « Mes paris » qui empile plusieurs tickets donne un pari par ticket (un combiné ou un système reste un seul pari) ; un ticket coupé en bas de la capture est signalé, un ticket déjà enregistré aussi (« Déjà enregistré ? »), et chacun peut être ignoré. Pour un abonné, chaque ligne lue est reliée toute seule au programme tous sports (noms des bookmakers, sens de l'affiche, date) : le pari se règle alors au score final.
- **Saisie à la main**, tous sports.
- **Tableau de bord, historique, analyse** : bankroll, courbe, yield, réussite, drawdown, séries, CLV, découpages par bookmaker, cote, marché, mois… Garde-fous d'échantillon : pas de pourcentage sous 5 paris, chiffre grisé sous 20.
- **Garde-fous de jeu responsable** : mise max en % de la bankroll, limite de perte du mois, alerte de série de pertes. À la saisie, « se refaire » signalé (mise d'au moins 2 fois la mise habituelle juste après des pertes). Carte **Discipline** dans l'analyse : mise après une perte / après un gain, mises en hausse après une perte et leur résultat, paris au-dessus de la limite. **Pause choisie** (24 h, 7 ou 30 jours, prolongeable, pas d'arrêt avant la fin) : programme et cotes masqués, seul un pari déjà placé peut être noté ; elle suit le compte et survit à « Tout effacer ».
- **Bilan partageable** : une image PNG 1080 × 1350 (format portrait des réseaux) faite sur l'appareil, rien n'est envoyé. Période au choix (ce mois-ci, mois dernier, cette année, depuis le début) ; yield en vedette, paris, réussite, cote moyenne, clôture battue (ou plus belle cote gagnée), courbe du profit, trois sports. Montants en unités par défaut, en euros seulement si on coche. Pas d'image sous 5 paris réglés ; l'exemple du visiteur est marqué « Exemple fictif » ; le message légal de jeu responsable est en pied d'image. Partager (menu du téléphone), télécharger ou copier.
- **Mes bookmakers** (`js/soldes.js`) : l'argent site par site, sans rien relier aux comptes des bookmakers. « Soldes réels » : on recopie ce qu'affiche chaque site, l'écart avec l'estimé est noté ; ensuite chaque solde suit tout seul (paris réglés chez lui, mises en cours). Dépôt et retrait posent la question qui compte (argent de la bankroll posé sur un site ou argent en plus ; sorti de la bankroll ou gardé pour parier), avec leur effet sur la bankroll sous les yeux. « Non réparti » = ce qui n'est sur aucun site suivi : soldes + non réparti + en jeu = bankroll. Dépôts et retraits ne comptent ni dans le yield ni dans le drawdown (losanges ambrés sur la courbe). Portefeuille de **freebets** : site, montant, date de fin, rappel 3 jours avant ; un pari freebet le prend dans son formulaire (« Freebet : rien de ta bankroll en jeu »). À la saisie, le solde du site est rappelé et une mise qui le dépasse signalée. Carte du tableau de bord (invitation masquable), toujours dans Réglages → Bankroll.
- **Import d'un tableur** (`js/import.js`) : classeurs Excel `.xlsx` lus directement et CSV (Excel, Google Sheets, LibreOffice, autres outils de suivi), dans le navigateur — le fichier ne quitte pas l'appareil. Colonnes reconnues toutes seules (français / anglais), ligne d'en-tête trouvée sous un titre, bonne feuille choisie ; aperçu où l'on corrige la correspondance avant d'importer. Dates françaises, ISO, américaines ou numéros de série Excel ; « 1 234,50 € » ; cotes décimales, fractionnaires ou américaines ; statut lu (« Gagné », « G », « W », « ½ gagné »…) ou déduit du profit / du gain ; combinés par n° de ticket ou « A + B » ; marché reconnu quand c'est sans ambiguïté (le règlement par le score marche ensuite). CSV d'Excel en Windows-1252 et UTF-16 lus sans accents cassés. Réimporter le même fichier, ou un export CSV de ce site, ne double rien (identifiant tiré du contenu). Chaque ligne écartée est dite, avec son numéro dans le tableur.
- **Export** JSON (sauvegarde) et CSV (Excel, relu par l'import : sport, compétition, cote de clôture compris), **import** des sauvegardes (ancienne version comprise).
- **Application installable** (icône sur l'écran d'accueil, plein écran) qui **marche sans réseau** : `sw.js` garde la page et ses fichiers sur l'appareil (réseau d'abord pour la page, copie gardée hors connexion ; une nouvelle version n'est gardée qu'une fois tous ses fichiers gardés). Il ne touche qu'aux fichiers du site : jamais au compte, à MatchUp, à Stripe. Installation depuis Réglages (bouton, ou marche à suivre sur iPhone).
- **Avec MatchUp Premium** : en plus, ajout depuis le programme tennis MatchUp (ATP, Challenger, WTA, ITF), photo du match au moment du pari (cotes, value, styles), captures reliées toutes seules au programme, paris tennis réglés automatiquement à partir des résultats MatchUp, découpages surface / circuit / tour. Le tennis n'est alors pas répété dans « Tous sports ».

## Trois niveaux

| | Sans compte (essai) | Abonné Bankroll · 5 €/mois ou 39 €/an | MatchUp Premium |
|---|---|---|---|
| Paris | 20, sur l'appareil | illimités | illimités |
| Où vivent les paris | dans le navigateur | sur le compte, tous les appareils | sur le compte, tous les appareils |
| Capture, saisie, import, stats, export | ✓ | ✓ | ✓ |
| Programme tous sports (cotes moyennes, juste prix) | — | ✓ | ✓ (tennis : onglet MatchUp) |
| Règlement automatique au score final, CLV relevée | — | ✓ | ✓ (tennis compris) |
| Programme tennis et analyse MatchUp | — | — | ✓ |

- **Essai** : `BK.CONF.ESSAI` paris (20) enregistrés sur l'appareil. Au-delà, l'ajout ouvre l'offre ; les paris déjà là restent lisibles, réglables, modifiables, exportables. Une sauvegarde JSON de ce site et la recopie d'un ancien compte ne sont jamais bornées (pas de données en otage) ; un tableur venu d'ailleurs entre dans l'essai comme une saisie (ses paris les plus récents d'abord, l'aperçu dit combien restent pour l'abonnement).
- **Le site ne lit RIEN de MatchUp sans Premium** : aucune requête à `api/data` (programme, résultats). Seuls `horaire.js` et `drapeaux.js` (heure d'un match, drapeau d'un tournoi : du code, pas des données) sont chargés pour tout le monde. Le programme tous sports (`api/bankroll?programme=1`) n'est pas une donnée MatchUp : cotes et scores de The Odds API, relus par le serveur, servis aux comptes qui ont l'accès ; sans accès (essai, visiteur), pas une requête.
- **Règlement au score final, prudent** : le score de The Odds API ne dit pas s'il y a eu prolongation. Football : rien de réglé seul quand elle est possible (coupes de février à août, barrages de fin de saison) ; rugby en phase finale : 15 points d'écart ou on vérifie ; hockey : le vainqueur toujours, le reste avec 2 buts d'écart ; basket, NFL, MLB : prolongations comprises, 1N2 jamais seul ; tennis, MMA, boxe, marché libre : jamais. Un pari réglé à la main ou verrouillé n'est jamais retouché.
- **Compte** = compte MatchUp Tennis (même projet Supabase, mêmes identifiants). Il se crée ici au moment de s'abonner (compte gratuit MatchUp, origine « bankroll », sans inscription à la liste d'e-mails), ou sur matchup-tennis.fr. Session propre à ce site. Mot de passe oublié : le lien de l'e-mail ouvre matchup-tennis.fr.
- **Abonnement** : page de paiement Stripe (compte Stripe dédié au Bankroll), case « CGV + début immédiat » obligatoire (version `BK.CONF.CGV`, gardée par le serveur), retour sur `?abonnement=ok|annule`, activation dès que Stripe confirme. Gestion, factures et résiliation : portail Stripe, depuis Réglages → Compte et abonnement.
- Conditions : [`cgv.html`](cgv.html) (rétractation 14 jours avec remboursement intégral ; identité de l'éditeur = celle de MatchUp Tennis, renvoi à ses mentions légales).

## Côté MatchUp (dépôt `Sika344/-aceedge-data`)

- `api/bankroll.js` : accès (`premium`, `acces`, `abonnement`), synchro des paris et des mouvements des bookmakers (lignes `data.kind = 'mvt'` de la même table, rendues à part dans `mouvements` ; un serveur d'avant les mêle aux paris, le site les trie), et les opérations `checkout`, `portail`, `verifier`. `api/bankroll-stripe.js` : webhook Stripe du compte Bankroll. `api/_bankroll-abonnement.js` : règles communes. `sql/bankroll.sql` : les trois tables (paris, réglages, abonnements).
- Programme tous sports : `api/bankroll-programme.js` (Vercel Cron, toutes les 30 min) relit The Odds API et tient la table `bankroll_programme` ; `api/_bankroll-programme.js` (règles d'appel, consolidation des cotes, clôture, scores) ; `api/bankroll.js` le sert sur `GET ?programme=1` (accès requis). Variable `ODDS_API_KEY` (offre 100 000 crédits, ≈ 59 $/mois), `BANKROLL_ODDS_PLANCHER` facultative. Sans clé, le site dit « le programme arrive très bientôt » ; un serveur d'avant le programme aussi.
- Variables Vercel : `STRIPE_BANKROLL_SECRET_KEY`, `STRIPE_BANKROLL_WEBHOOK_SECRET`. Sans elles, l'abonnement répond « pas encore ouvert » ; le reste marche.
- `api/data/[file].js` et `api/bankroll.js` autorisent l'origine `https://sika344.github.io` (CORS) ; `api/bankroll.js` n'accepte que les pages de retour de paiement de ce site. **Un domaine personnalisé un jour = l'ajouter dans ces deux fichiers** (origines ET pages de retour), sinon le navigateur bloque tout et Stripe ne revient pas.
- Mode d'emploi complet (Stripe, webhook, SQL, ordre de mise en ligne) : CLAUDE.md de MatchUp, §19undecies.

## Données

Sans compte, tout reste dans le navigateur (`localStorage`, clé `bk_device_v2`). Avec l'accès, les paris vivent sur le compte (copie locale `bk_cloud_v2:<compte>` et file d'écritures `bk_queue_v2:<compte>` : rien ne se perd hors connexion). Stockage du navigateur plein (≈ 5 Mo, un gros import) : la copie locale cède sa place à la file ; plein malgré tout, la file reste en mémoire le temps de l'envoi et un message demande de garder la page ouverte. Les mouvements des bookmakers (dépôts, retraits, soldes réels, freebets) suivent le même chemin que les paris (même file, même sauvegarde JSON, clé `mouvements`). Les paris de la première version (clé `bkm_state_v1`) sont repris automatiquement au premier passage ; la clé API et le jeton GitHub qu'elle pouvait contenir sont retirés de l'appareil.

## Essais

```bash
npm install && npx playwright install chromium   # une fois
npm test                                         # tout

node tests/unitaires.js          # magasin, marchés, règlement, import de tableurs (sans dépendance)
node tests/navigateur.js         # parcours complets dans Chromium (Playwright)
node tests/navigateur.js essai   # seulement les scénarios dont le nom contient « essai »
MOBILE=1 node tests/navigateur.js            # sur téléphone (iPhone 13)
CAPTURES=/un/dossier node tests/navigateur.js # + captures des écrans clés
```

Tout y est simulé par `tests/simulation.js` (api/bankroll avec son programme tous sports, api/data, Supabase, pages Stripe, horaire.js et drapeaux.js réécrits au minimum) : rien ne sort sur le réseau, et chaque lecture de données MatchUp est comptée. Le scénario « mise en page » vérifie aussi, de 320 px à l'écran du test, qu'aucun bouton, champ ou texte ne sort de son cadre (essai, offre, connexion, chaque état du compte).

## Code

HTML/CSS/JS sans étape de build. `js/` : `config` (adresses, prix, essai, version des CGV), `core`, `markets` (marchés structurés), `settle` (règlement automatique), `stats`, `mu` (programme MatchUp, Premium seulement), `prog` (programme tous sports : liste, ticket, règlement au score final, clôture), `auth` (compte MatchUp, inscription), `store` (appareil / compte, essai, abonnement), `form` (ticket), `ui`, `score` (saisie des scores, règlement de tous les paris du match), `bilan` (image du bilan), `soldes` (soldes par site, freebets), `add`, `demo` (exemple fictif), `ocr` (lecture de capture), `import` (tableurs CSV et .xlsx, aperçu), `pwa` (installation, inscription de `sw.js`), `app`. `sports` : les 21 sports (marchés, exemples, compétitions). À la racine : `sw.js` (hors ligne), `manifest.webmanifest` et `icons/`. Bibliothèques embarquées dans `vendor/` (Supabase JS, Chart.js, Tesseract.js 5.1.1), police Inter Tight dans `fonts/` (OFL).
