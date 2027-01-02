/* ══════════════════════════════════════════════════════════════════════════
   Reçus en papier du bureau de tabac, pour essayer js/recu.js et js/papier.js.

   Aucun n'est celui de quelqu'un : matchs, numéros, cotes et sommes sont
   inventés. Deux familles :
   - TABLE et tableau() : la mise en page des reçus que la FDJ imprime, un
     tableau « N° Pari / Pronostic / Cote » où chaque pari est une phrase coupée
     en fin de ligne, son logo couché dans les deux marges ;
   - TEXTES, PARIS et FACONS : d'autres mises en page, plausibles, avec les mots
     du règlement (« Montant total », « 1/N/2 », « Combi Boosté »…). Le lecteur
     y cherche ce que les lignes disent, pas leur place.

   TEXTES : [nom, texte lu sur la photo, ce qu'il faut en comprendre], fautes de
   lecture comprises (« UN/2 », « Lique 1 », « 148 » pour 1,48…). dire(BK, pari)
   met une lecture sous la même forme :
     match|pari|cote + … // mise @cote totale  type  compétition  dernier match  « joué » jour de l'achat
   PARIS × FACONS : les mêmes paris, écrits de toutes les façons imaginables :
   elles doivent toutes se lire pareil.
   tableau(paris, o) : les lignes d'un reçu de la FDJ, pour ticket() ; lu() : ce
   qu'une bonne lecture en rend.
   scene(tickets, o) : la page à photographier, un ou plusieurs tickets posés sur
   une table, de travers, avec une ombre et le grain d'un appareil photo.
   ecran(corps) : la page à capturer, pour les écrans de l'appli de la FDJ.
   BARRES, BANDEAUX, carte(), qr(), ecranQR() : son onglet « Mes QR codes » tel
   qu'un téléphone le montre, avec sa barre et le bandeau de prévention au-dessus.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

const TEXTES = [
 ['1. simple, date du match', `PARIONS SPORT\nPOINT DE VENTE\n31/12/2026 18:02 064512\nN° 0045 1N2\nSIMPLE\nN°315 FOOTBALL 02/01 20h45\nReal Madrid-Getafe\n1/N/2 : 1 1,35\nMise 10,00 €\nGain potentiel maximum 13,50 €\nMontant total 10,00 €\n1234 5678 9012 3456 78`, 'Real Madrid - Getafe|res A|1.35 // 10 @1.35 simple 2027-01-02 joué 2026-12-31'],
 ['2. combiné de 3', `PARIONS SPORT\npoint de vente\nEnregistré le 31/12/2026 à 18:02\nPoint 064512 - 0046\nCOMBINÉ 3 PARIS\nN°128 Football 1,72\nParis SG-Marseille\n1/N/2 : 1\nN°131 Football 1,65\nLyon-Lens\nPlus/Moins 2,5 buts : Plus\nN°204 Basketball 1,48\nBoston-Miami\nFace à Face : 1\nCote totale 4,20\nMise 5,00 €\nGain potentiel maximum 21,00 €\nDu 02/01/2027 au 03/01/2027\nMontant total 5,00 €\n9876 5432 1098 7654 32`, 'Paris Saint-Germain - Marseille|res A|1.72 + Lyon - Lens|total over 2.5|1.65 + Boston Celtics - Miami|winner A|1.48 // 5 @4.2 combine 2027-01-03 joué 2026-12-31'],
 ['3. double chance et buts', `PARIONS SPORT\n31/12/2026 18:02\nCOMBINE 2/2\nN° 045 FOOTBALL Ligue 1\nLille - Rennes\nDouble chance 1N 1,22\nN° 052 FOOTBALL Ligue 1\nNice - Monaco\nLes 2 équipes marquent Oui 1,60\nCote 1,95\nMise jouée 20,00 EUR\nGain potentiel 39,00 EUR\nMontant total 20,00 EUR`, 'Lille - Rennes|dc 1X|1.22 + Nice - Monaco|btts Oui|1.6 // 20 @1.95 combine Ligue 1 joué 2026-12-31'],
 ['4. mal lu : simple', `* PARIONS SPORT\nPOINT DE VENTE\n31/12/2026 18:02 064512 |\nN° 60045 1N2\nSIMPLE\nN*315 FOOTBALL 02/01 20h45\nReal Madrid-Getafe .\n| UN2:1 1,35 .\nMise : 10,00 €\nGain potentiel maximum 13,50€\nMontant total 10,600 €\n12345678901234568.`, 'Real Madrid - Getafe|res A|1.35 // 10 @1.35 simple 2027-01-02 joué 2026-12-31'],
 ['5. mal lu : combiné', `PARIONS SPORT\npoint de vente\nEnregistré le 31/12/2026 à 18:02\nPoint 064512 - 60046\nCOMBINÉ 3 PARIS\n| N°128 Football 172\nParis SG-Marseille\n| UIN/2:1 \\\nà N°131 Football 1,65\nLyon-Lens\n* Plus/Moins 2.5 buts : Plus\n| N°204 Basketball 148 *\nBoston-Miami\n{ Face à Face : 1\nCote totale 4,20\nMise 5,00 €\nGain potentiel maximum 21,60 €\nDu 02/01/2027 au 03/01/2027\nMontant total 5,600 €\n9876 57/7 7654 32`, 'Paris Saint-Germain - Marseille|res A|1.72 + Lyon - Lens|total over 2.5|1.65 + Boston Celtics - Miami|winner A|1.48 // 5 @4.2 combine 2027-01-03 joué 2026-12-31'],
 ['6. mal lu : tille - Rennes', `PARIONS SPORT\n| 31/12/2026 18:02\nCOMBINE 2/2\nN° 045 FOOTBALL Lique 1 |\ntille - Rennes\nDouble chance IN 122\nN° 052 FOOTBALL Lique 1\nNice - Monaco\nLes 2 équipes marquent 0ui 1,60\n| co 1,95 |\n| Mise jouée 20,00 EUR,\nGain potentiel 39,060 EUR\nMontant total 20,600 EUR`, 'Lille - Rennes|dc 1X|1.22 + Nice - Monaco|btts Oui|1.6 // 20 @1.95 combine Ligue 1 joué 2026-12-31'],
 ['7. tout sur une ligne, capitales', `PARIONS SPORT POINT DE VENTE\nJEU COMBINE\n31/12/26 12:14\n045 LILLE - RENNES 1 1,85\n052 NICE - MONACO N 3,40\n061 SAINT-ETIENNE-NANTES 2 2,30\nCOTE TOTALE 14,47\nMISE 2,00 EUR\nGAIN POTENTIEL 28,94 EUR\nMONTANT TOTAL 2,00 EUR`, 'Lille - Rennes|res A|1.85 + Nice - Monaco|res X|3.4 + Saint-Étienne - Nantes|res B|2.3 // 2 @14.47 combine joué 2026-12-31'],
 ['8. le nom choisi en toutes lettres', `Parions Sport\nPoint de vente\nJeu Simple\nN° 118 1/N/2\nMan.City-Arsenal\nMan.City 1,95\nMontant total 5,00 €\nGain potentiel 9,75 €`, 'Manchester City - Arsenal|res A|1.95 // 5 @1.95 simple'],
 ['9. deux équipes l\'une sous l\'autre', `PARIONS SPORT\npoint de vente\nSIMPLE\nN° 210 BASKET NBA\nLakers\nWarriors\nFace à Face : 2 2,10\nMontant total 10,00 €\nGain potentiel 21,00 €`, 'Los Angeles Lakers - Golden State Warriors|winner B|2.1 // 10 @2.1 simple NBA'],
 ['10. mi-temps', `PARIONS SPORT point de vente\nN° 316 FOOTBALL\nReal Madrid-Getafe\n1/N/2 - MT : N 2,20\nMontant total 3,00 €`, 'Real Madrid - Getafe|ht_res X|2.2 // 3 @2.2 simple'],
 ['11. handicap 0:1', `PARIONS SPORT point de vente\nN° 317 FOOTBALL\nReal Madrid-Getafe\n1/N/2 Handicap (0:1) : 1 1,90\nMontant total 3,00 €`, 'Real Madrid - Getafe|hcp3 A -1|1.9 // 3 @1.9 simple'],
 ['12. handicap 1:0, le 2', `PARIONS SPORT point de vente\nN° 317 FOOTBALL\nLorient-Marseille\nHandicap [1:0] : 2 2,90\nMontant total 3,00 €`, 'Lorient - Marseille|hcp3 B 1|2.9 // 3 @2.9 simple'],
 ['13. score exact', `PARIONS SPORT point de vente\nN° 318 FOOTBALL\nLyon-Lens\nScore Exact : 2-1 8,50\nMontant total 2,00 €`, 'Lyon - Lens|score 2-1|8.5 // 2 @8.5 simple'],
 ['14. buteur', `PARIONS SPORT point de vente\nN° 319 FOOTBALL\nReal Madrid-Getafe\nButeur : Kylian Mbappé 1,75\nMontant total 2,00 €`, 'Real Madrid - Getafe|p_goal Kylian Mbappé|1.75 // 2 @1.75 simple'],
 ['15. basket 1/N/2 : les mots du reçu', `PARIONS SPORT point de vente\nN° 401 BASKET\nBoston-Miami\n1/N/2 : 1 1,50\nMontant total 2,00 €`, 'Boston Celtics - Miami|texte « 1/N/2 / 1 »|1.5 // 2 @1.5 simple'],
 ['16. tennis', `PARIONS SPORT point de vente\nN° 501 TENNIS\nSinner J.-Alcaraz C.\nFace à Face : 1 1,72\nMontant total 10,00 €`, 'Sinner J. - Alcaraz C|winner A|1.72 // 10 @1.72 simple'],
 ['17. mi-temps / fin de match', `PARIONS SPORT point de vente\nN° 320 FOOTBALL\nLyon-Lens\nMi-temps / Fin de match : N/1 5,00\nMontant total 2,00 €`, 'Lyon - Lens|ht_ft XA|5 // 2 @5 simple'],
 ['18. résultat et buts', `PARIONS SPORT point de vente\nN° 321 FOOTBALL\nLyon-Lens\nRésultat & Plus/Moins 2,5 : 1 et Plus 2,75\nMontant total 2,00 €`, 'Lyon - Lens|res_total A over 2.5|2.75 // 2 @2.75 simple'],
 ['19. combi boosté', `PARIONS SPORT point de vente\nCOMBINE\nN° 101 FOOTBALL\nMarseille-Nantes\n1/N/2 : 1 1,82\nN° 102 FOOTBALL\nSunderland-Leeds\n1/N/2 : 1 1,60\nCote totale 2,91\nMontant total 5,00 €\nCombi Boosté 0,35 €\nGain potentiel maximum 14,90 €`, 'Marseille - Nantes|res A|1.82 + Sunderland - Leeds|res A|1.6 // 5 @2.98 boost 2.91 combine'],
 ['20. multiple', `PARIONS SPORT point de vente\nJeu Multiple : 2 sur 3 paris\nN° 101 FOOTBALL\nMarseille-Nantes\n1/N/2 : 1 1,82\nN° 102 FOOTBALL\nSunderland-Leeds\n1/N/2 : 1 1,60\nN° 103 FOOTBALL\nLyon-Lens\nDouble chance : N2 1,55\nMise de base 2,00 €\nMontant total 6,00 €\nGain potentiel maximum 16,42 €`, 'Marseille - Nantes|res A|1.82 + Sunderland - Leeds|res A|1.6 + Lyon - Lens|dc X2|1.55 // 6 @2.74 systeme'],
 ['21. équipes inconnues, tiret serré', `PARIONS SPORT point de vente\nN° 640 FOOTBALL\nVillefranche-Quevilly\n1/N/2 : 2 3,10\nMontant total 2,00 €`, 'Villefranche - Quevilly|res B|3.1 // 2 @3.1 simple'],
 ['22. tirets dans les noms', `PARIONS SPORT point de vente\nN° 641 BASKET Betclic Elite\nBourg-en-Bresse-Boulogne-Levallois\nFace à Face : 1 1,40\nMontant total 2,00 €`, 'Bourg-en-Bresse - Boulogne-Levallois|winner A|1.4 // 2 @1.4 simple Betclic Élite'],
 ['23. libellés et valeurs sur deux lignes (appli)', `Parions Sport Point de vente\nN°315\nFootball - Ligue 1\nParis SG - Marseille\n1/N/2\n1\n1,72\nMise\n5,00 €\nGains potentiels\n8,60 €`, 'Paris Saint-Germain - Marseille|res A|1.72 // 5 @1.72 simple Ligue 1'],
 ['24. rugby double chance', `PARIONS SPORT point de vente\nN° 700 RUGBY TOP 14\nToulouse-Clermont\nPlus/Moins 45,5 pts : Moins 1,80\nMontant total 2,00 €`, 'Toulouse - Clermont|total under 45.5|1.8 // 2 @1.8 simple Top 14'],
 ['25. deux équipes marquent : non', `PARIONS SPORT point de vente\nN° 322 FOOTBALL\nLyon-Lens\nLes 2 équipes marquent : Non 1,95\nMontant total 2,00 €`, 'Lyon - Lens|btts Non|1.95 // 2 @1.95 simple'],
 ['26. un pari sur trois pas lu', `PARIONS SPORT point de vente\nCOMBINÉ 3 PARIS\nN° 101 FOOTBALL\nMarseille-Nantes\n1/N/2 : 1 1,82\nN° 102 FOOTBALL\nSunderland-Leeds\n1/N/2 : 1 1,60\nCote totale 4,51\nMontant total 5,00 €\nGain potentiel 22,55 €`, 'Marseille - Nantes|res A|1.82 + Sunderland - Leeds|res A|1.6 // 5 @4.51 combine manque 1'],
 ['27. plus/moins en signes', `PARIONS SPORT point de vente\nN° 323 FOOTBALL\nLyon-Lens\n+/- 2,5 buts : + 1,85\nMontant total 2,00 €`, 'Lyon - Lens|total over 2.5|1.85 // 2 @1.85 simple'],
 ['28. une ligne, double chance', `PARIONS SPORT point de vente\nSIMPLE\n045 LILLE - RENNES 1N 1,22\nMONTANT TOTAL 20,00 EUR\nGAIN POTENTIEL 24,40 EUR`, 'Lille - Rennes|dc 1X|1.22 // 20 @1.22 simple'],
 ['29. marché que l\'outil n\'a pas', `PARIONS SPORT point de vente\nN° 324 FOOTBALL\nLyon-Lens\nEcart : 1 par 1 but 4,10\nMontant total 2,00 €`, 'Lyon - Lens|texte|4.1 // 2 @4.1 simple'],
 ['30. sans décimales, étiquettes à deux points', `PARIONS SPORT point de vente\nN°330 Football Ligue des Champions\nAtl.Madrid-B.Munich\n1/N/2 : 2\nCote : 2,45\nMise : 2 €\nMontant total : 2€\nGains : 4,90€`, 'Atlético Madrid - Bayern Munich|res B|2.45 // 2 @2.45 simple Ligue des champions'],
 ['31. seulement le nom choisi', `PARIONS SPORT point de vente\nCOMBINE\nN° 101 FOOTBALL\nMarseille 1,82\nN° 102 FOOTBALL\nSunderland 1,60\nCote totale 2,91\nMontant total 2,00 €\nGain potentiel maximum 5,82 €`, 'Marseille|res A|1.82 + Sunderland|res A|1.6 // 2 @2.91 combine'],
 ['32. la date de chaque pari', `PARIONS SPORT point de vente\nEnregistré le 28/12/2026 11:04\nN° 101 FOOTBALL Sam 02/01 20H45\nMarseille-Nantes\n1/N/2 : 1 1,82\nN° 102 FOOTBALL Dim 03/01 15H00\nSunderland-Leeds\n1/N/2 : 1 1,60\nCote totale 2,91\nMontant total 2,00 €`, 'Marseille - Nantes|res A|1.82 + Sunderland - Leeds|res A|1.6 // 2 @2.91 combine 2027-01-03 joué 2026-12-28'],
 ['33. plus de 224,5 points', `PARIONS SPORT point de vente\nN° 402 BASKET NBA\nBoston-Miami\nPlus/Moins 224,5 pts : Plus 1,75\nMontant total 2,00 €`, 'Boston Celtics - Miami|total over 224.5|1.75 // 2 @1.75 simple NBA'],
 ['34. sport inconnu', `PARIONS SPORT point de vente\nN° 402\nToulouse-Montpellier\n1/N/2 : 1 1,75\nMontant total 2,00 €`, 'Toulouse - Montpellier|texte|1.75 // 2 @1.75 simple']
];

/** Huit paris : [numéro, sport, compétition, A, B, pari, choix par sa place, choix par son nom, cote, ce qu'il faut en comprendre]. */
const PARIS = [
  [315, 'FOOTBALL', 'Ligue 1', 'Real Madrid', 'Getafe', '1/N/2', '1', 'Real Madrid', '1,35', 'Real Madrid - Getafe|res A|1.35'],
  [128, 'FOOTBALL', 'Ligue 1', 'Lyon', 'Lens', '1/N/2', 'N', 'Nul', '3,30', 'Lyon - Lens|res X|3.3'],
  [402, 'FOOTBALL', 'Ligue 1', 'Paris SG', 'Marseille', 'Double Chance', '1N', '1N', '1,22', 'Paris Saint-Germain - Marseille|dc 1X|1.22'],
  [77, 'FOOTBALL', 'Ligue 1', 'Nice', 'Monaco', 'Les 2 équipes marquent', 'Oui', 'Oui', '1,60', 'Nice - Monaco|btts Oui|1.6'],
  [1204, 'FOOTBALL', 'Ligue 1', 'Lille', 'Rennes', 'Plus/Moins 2,5 buts', 'Plus', 'Plus', '1,85', 'Lille - Rennes|total over 2.5|1.85'],
  [233, 'TENNIS', 'ATP', 'Sinner J.', 'Alcaraz C.', 'Face à Face', '2', 'Alcaraz C.', '2,10', 'Sinner J - Alcaraz C|winner B|2.1'],
  [561, 'BASKET', 'NBA', 'Boston', 'Miami', 'Face à Face', '1', 'Boston', '1,48', 'Boston Celtics - Miami|winner A|1.48'],
  [640, 'FOOTBALL', 'Ligue 1', 'Saint-Etienne', 'Nantes', 'Score exact', '2-1', '2-1', '8,50', 'Saint-Étienne - Nantes|score 2-1|8.5']
];
/** Les façons d'écrire un pari sur un reçu : (pari, choix, rang) → ses lignes. */
const FACONS = {
  'numéro et sport, match, pari : choix cote': (p, c) => [`N° ${p[0]} ${p[1]}`, `${p[3]}-${p[4]}`, `${p[5]} : ${c} ${p[8]}`],
  'numéro et match, pari choix cote': (p, c) => [`N°${p[0]} ${p[3]} - ${p[4]}`, `${p[5]} ${c} ${p[8]}`],
  'la cote derrière le match': (p, c) => [`${p[0]} ${p[3]}-${p[4]} ${p[8]}`, `${p[5]} : ${c}`],
  'tout sur une ligne': (p, c) => [`${p[0]} ${p[3]}-${p[4]} ${p[5]} ${c} ${p[8]}`],
  'le pari avant le match': (p, c) => [`N°${p[0]} ${p[5]}`, `${p[3]}-${p[4]}`, `${c} ${p[8]}`],
  'une ligne chacun': (p, c) => [`N°${p[0]} ${p[5]}`, `${p[3]}-${p[4]}`, `Pronostic : ${c}`, `Cote : ${p[8]}`],
  'choix et cote devant': (p, c) => [`${c} ${p[8]} ${p[3]}-${p[4]}`, `${p[5]}`],
  'numéro, choix et cote devant': (p, c) => [`${p[0]} ${c} ${p[8]} ${p[3]}/${p[4]}`, `${p[5]}`],
  'compétition dessus, date dessous': (p, c) => [`${p[1]} - ${p[2]}`, `${p[0]} - ${p[3]} - ${p[4]}`, `${p[5]} : ${c}  ${p[8]}`, 'le 02/01 à 20h45'],
  'date et sport au-dessus': (p, c) => [`02/01 20:45 ${p[1]}`, `${p[3]} - ${p[4]}`, `${p[5]}`, `${c} ${p[8]}`],
  'équipes sur deux lignes': (p, c) => [`N° ${p[0]} ${p[1]}`, p[3], p[4], `${p[5]} : ${c} ${p[8]}`],
  'tiret en bout de ligne': (p, c) => [`N° ${p[0]} ${p[1]}`, `${p[3]} -`, p[4], `${p[5]} : ${c} ${p[8]}`],
  'paris comptés 1. 2. 3.': (p, c, i) => [`${i + 1}. ${p[3]} - ${p[4]}`, `${p[5]} : ${c}`, `Cote ${p[8]}`],
  'PARI 1, PARI 2': (p, c, i) => [`PARI ${i + 1}`, `${p[1]} ${p[2]}`, `${p[3]} - ${p[4]}`, p[5], c, p[8]],
  'en capitales': (p, c) => [`N°${p[0]} ${p[1]}`, `${p[3]} VS ${p[4]}`.toUpperCase(), `${p[5]} : ${c} ${p[8]}`.toUpperCase()],
  'cote entre parenthèses': (p, c) => [`N°${p[0]} ${p[3]}-${p[4]}`, `${p[5]} : ${c} (${p[8]})`],
  'choix à cote': (p, c) => [`${p[3]} - ${p[4]}`, `${p[5]} > ${c} à ${p[8]}`],
  'ligne coupée après le pari': (p, c) => [`N° ${p[0]} ${p[1]}`, `${p[3]}-${p[4]}`, `${p[5]} :`, `${c}      ${p[8]}`],
  'cote seule dessous': (p, c) => [`N° ${p[0]} ${p[1]}`, `${p[3]}-${p[4]}`, `${p[5]} : ${c}`, p[8]],
  'cote à côté du numéro': (p, c) => [`N° ${p[0]}  ${p[8]}`, `${p[1]} ${p[2]}`, `${p[3]}-${p[4]}`, `${p[5]} : ${c}`],
  'date à côté du numéro': (p, c) => [`N°${p[0]} ${p[1]} 02/01 20H45`, `${p[3]}-${p[4]}`, `${p[5]} : ${c} ${p[8]}`],
  'fin de validité sous le match': (p, c) => [`N°${p[0]} ${p[1]}`, `${p[3]}-${p[4]}`, 'Fin de valid. 02/01 20h40', `${p[5]} : ${c} ${p[8]}`],
  'compétition entre parenthèses': (p, c) => [`${p[0]} ${p[3]}-${p[4]} (${p[2]})`, `${p[5]} : ${c} ${p[8]}`],
  'compétition sous le match': (p, c) => [`N°${p[0]} ${p[3]} - ${p[4]}`, `${p[1]} ${p[2]}`, `${p[5]} : ${c} ${p[8]}`],
  'numéro collé au sport': (p, c) => [`N°${p[0]}${p[1]}`, `${p[3]}-${p[4]}`, `${p[5]}:${c} ${p[8]}`],
  'une flèche devant le choix': (p, c) => [`N° ${p[0]}`, `${p[3]} - ${p[4]}`, p[5], `-> ${c} ${p[8]}`],
  'une croix devant le choix': (p, c) => [`N° ${p[0]} ${p[1]}`, `${p[3]}-${p[4]}`, p[5], `X ${c} ${p[8]}`],
  'entre guillemets, « Votre prono »': (p, c) => [`N° ${p[0]}`, `"${p[3]}-${p[4]}"`, p[5], `Votre prono : ${c}`, `Cote : ${p[8]}`],
  'des points jusqu\'à la cote': (p, c) => [`N° ${p[0]} ${p[1]}`, `${p[3]}-${p[4]}`, `${p[5]} : ${c} ........ ${p[8].replace(',', '.')}`],
  'numéro derrière le match': (p, c) => [`${p[3]}-${p[4]}  N°${p[0]}`, `${p[5]} : ${c} ${p[8]}`],
  'x ou @ devant la cote': (p, c, i) => [`N° ${p[0]} ${p[1]}`, `${p[3]}-${p[4]}`, `${p[5]} : ${c} ${i % 2 ? '@ ' : 'x'}${p[8]}`]
};

/* ── Le modèle de la FDJ ──────────────────────────────────────────────────── */
/** Celui que la borne du buraliste imprime : un tableau, chaque pari en une phrase coupée là où la ligne est pleine, puis son numéro, le nom joué et sa cote.
 *  [sport, compétition, A, B, pari, choix, cote, numéro, ce qu'il faut en comprendre]. Matchs, numéros et cotes : inventés. */
const TABLE = [
  ['Football', 'ChampionsLeague', 'Atl. Madrid', 'Galatasaray', '1/N/2 (Temps Réglementaire)', 'Atl. Madrid', '1,42', 15204, 'Atlético Madrid - Galatasaray|res A|1.42'],
  ['Football', 'L1 McDonald\'s', 'Saint-Etienne', 'Paris SG', 'Equipe mène de 2 buts ou gagne', 'Paris SG', '1,28', 14817, 'Saint-Étienne - Paris Saint-Germain|win_lead2 B|1.28'],
  ['Football', 'Europa League', 'Lille', 'Bodo/Glimt', 'Plus/Moins (Temps Réglementaire)', 'Plus 2,5', '1,70', 9326, 'Lille - Bodo/Glimt|total over 2.5|1.7'],
  ['Football', 'Europa Conf.', 'Strasbourg', 'Rapid Vienne', 'Double chance', 'Nul ou Rapid Vienne', '2,15', 1742, 'Strasbourg - Rapid Vienne|dc X2|2.15'],
  ['Football', 'LaLiga', 'Real Madrid', 'Betis Séville', 'Buteur ou son remplaçant marque (Temps Réglementaire)', 'Kylian Mbappe', '1,55', 16033, 'Real Madrid - Betis Séville|p_goalsub Kylian Mbappe|1.55'],
  ['Tennis', 'ATP Brisbane', 'Humbert U.', 'Rune H.', 'Face à Face', 'Rune H.', '1,83', 7041, 'Humbert U. - Rune H.|winner B|1.83'],
  ['Basketball', 'NBA', 'Boston', 'Miami', 'Face à Face (Prolongations incluses)', 'Boston', '1,36', 20418, 'Boston Celtics - Miami|winner A|1.36'],
  ['Rugby', 'Top 14', 'Stade Français', 'Racing 92', '1/N/2', 'Nul', '17,50', 3308, 'Stade Français - Racing 92|res X|17.5'],
  ['Football', 'Premier League', 'Man. City', 'Brighton', 'Les 2 équipes marquent', 'Oui', '1,67', 12590, 'Manchester City - Brighton|btts Oui|1.67'],
  ['Football', 'Ligue 2 BKT', 'Saint-Etienne', 'Red Star', 'Score Exact', '2-1', '8,50', 11276, 'Saint-Étienne - Red Star|score 2-1|8.5'],
  ['Football', 'Serie A', 'Inter Milan', 'Lazio Rome', 'Buteur', 'Lautaro Martinez', '1,95', 15871, 'Inter Milan - Lazio Rome|p_goal Lautaro Martinez|1.95'],
  ['Football', 'ChampionsLeague', 'Liverpool', 'Ath.Bilbao', '1N2 Handicap [0-1]', 'Liverpool', '2,05', 15302, 'Liverpool - Athletic Bilbao|hcp3 A -1|2.05']
];
/** Une phrase coupée aux espaces, à n lettres par ligne. */
function couper(t, n) {
  return t.split(' ').reduce((l, m) => { const d = l[l.length - 1]; if (d && (d + ' ' + m).length > n) l.push(m); else l[l.length - 1] = d ? d + ' ' + m : m; return l; }, ['']);
}
/** Ce reçu, pour ticket(). o : { mise, boost (en %), large : lettres par ligne }. Le gain est arrondi en dessous, comme sur les vrais. */
function tableau(paris, o) {
  o = Object.assign({ mise: 5, boost: 0, large: 35 }, o);
  const n = o.large + 2, eur = v => v.toFixed(2).replace('.', ',') + ' €', cote = paris.reduce((a, p) => a * parseFloat(p[6].replace(',', '.')), 1), gain = Math.floor(cote * o.mise * (1 + o.boost / 100) * 10 + 1e-6) / 10;
  const bord = (g, d) => g + ' '.repeat(Math.max(1, n - g.length - d.length)) + d;
  return ['# PARIONS SPORT', ': Jeu ' + (paris.length > 1 ? 'Combiné à ' + paris.length + ' paris' : 'Simple'), '> Pari', '> ' + bord('N° Pari       Pronostic', 'Cote'), '-'].concat(
    ...paris.map(p => couper(p.slice(0, 2).concat(p[2] + '-' + p[3], p[4]).join(' - '), o.large).map((l, i) => (i ? '>   ' : '@ ') + l).concat('> ' + bord((' ' + p[7]).padEnd(12) + ' ' + p[5], p[6]))),
    '-', '> ' + bord('Cote Totale', cote.toFixed(2).replace('.', ',')), '-', '> ' + bord('Mise jouée', o.mise + ' €'), '> ' + bord('Gain potentiel Max', eur(gain)), o.boost ? '> ' + bord('  Dont gains Combi Boosté +' + o.boost + '%', eur(gain - Math.floor(cote * o.mise * 10) / 10)) : [], '-',
    '> Date premier événement : 02/01/2027', '> Date dernier événement : 03/01/2027');
}
/** Le même, comme la lecture le rend : les dessins devant les paris deviennent « @ », les blancs des colonnes se perdent. */
const lu = lignes => lignes.filter(l => l !== '-' && l !== '=').map(l => l.replace(/^[#:>] ?/, '').replace(/\s{2,}/g, ' ').trim()).join('\n');

/** Un pari lu, en une ligne. « texte » : un pari gardé avec les mots du reçu, à régler à la main. */
function dire(BK, d) {
  const mk = s => {
    const c = BK.Sports.sides(s.event) || [s.event || '', ''], k = BK.Markets.parseAny(s.market, s.pick, c[0], c[1], s.sport || 'Autre');
    return k ? [k.type, k.dc || k.score || k.mf || k.player || k.side || k.n || (k.yes === true ? 'Oui' : k.yes === false ? 'Non' : ''), k.ou, k.line].filter(x => x != null && x !== '').join(' ') : 'texte « ' + s.market + ' / ' + s.pick + ' »';
  };
  return !d ? 'null' : d.selections.map(s => s.event + '|' + mk(s) + '|' + s.odds).join(' + ') + ' // ' + d.stake + ' @' + d.totalOdds + (d.isBoost ? ' boost ' + d.baseOdds : '') + ' ' + d.betType +
    (d.competition ? ' ' + d.competition : '') + (d.eventDate ? ' ' + d.eventDate : '') + (d.betDate ? ' joué ' + d.betDate : '') + (d._manque ? ' manque ' + d._manque : '');
}

/* ── La photo ─────────────────────────────────────────────────────────────── */
/** Un ticket : ses lignes, « gauche | droite », « # » pour un titre, « - » pour un trait de points, « = » pour le code-barres ;
 *  « > » une ligne de machine à écrire, « @ » la même derrière le dessin d'un ballon, « : » au milieu. marges : le logo imprimé des deux côtés. */
function ticket(lignes, marges) {
  const barres = Array.from({ length: 54 }, (_, i) => '<i style="width:' + (1 + i * 7 % 4) + 'px;margin-right:' + (1 + i * 5 % 3) + 'px"></i>').join('');
  const logos = !marges ? '' : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => '<b class="m" style="' + (i % 2 ? 'right' : 'left') + ':7px;top:' + (40 + i * 128) + 'px">FDJ</b>').join('');
  // La machine du buraliste tient la même largeur, que la ligne ait 37 lettres ou 40.
  const n = Math.max(...lignes.map(l => /^[>@] /.test(l) ? l.length - 2 : 0)), taille = n > 37 ? ' style="font-size:' + (1012 / n).toFixed(1) + 'px"' : '';
  return '<div class="t' + (marges ? ' fdj' : '') + '">' + logos + lignes.map(l => /^[>@] /.test(l) ? '<div class="p"' + taille + '>' + (l[0] === '@' ? '<i class="k"></i>' : '') + l.slice(2) + '</div>' : /^: /.test(l) ? '<div class="c">' + l.slice(2) + '</div>' : l === '-' ? '<div class="s"></div>' : l === '=' ? '<div class="b">' + barres + '</div>' : /^# /.test(l) ? '<div class="g">' + l.slice(2) + '</div>' :
    '<div class="l">' + l.split(' | ').map(x => '<span>' + x + '</span>').join('') + '</div>').join('') + '</div>';
}
/** tickets : [{ lignes, x, y, angle, marges }] ; o : { w, h, fond: 'bois' | 'noir', ombre }. */
function scene(tickets, o) {
  o = Object.assign({ w: 1100, h: 1500, fond: 'bois', ombre: .45 }, o);
  const fond = o.fond === 'noir' ? '#23262b' : 'repeating-linear-gradient(93deg,#7a5330 0 9px,#865c36 9px 21px,#71492a 21px 26px,#8a6039 26px 44px)';
  return '<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}html,body{width:' + o.w + 'px;height:' + o.h + 'px;overflow:hidden;background:' + fond + '}' +
    '.t{position:absolute;width:640px;padding:30px 28px;background:#efece4;color:#26262a;font:27px/1.45 "Liberation Mono","DejaVu Sans Mono",monospace;box-shadow:0 14px 30px rgba(0,0,0,.5)}' +
    '.l{display:flex;justify-content:space-between;gap:14px}.g{text-align:center;font-weight:700;font-size:34px}.s{height:20px;border-bottom:3px dashed #666;margin-bottom:18px}.b{display:flex;justify-content:center;height:70px;margin:22px 0 8px}.b i{background:#26262a}' +
    '.p{white-space:pre;line-height:1.24}.c{text-align:center;font:33px/1.6 "Liberation Sans",Arial,sans-serif}.k{display:inline-block;width:26px;height:26px;margin-right:7px;border-radius:50%;vertical-align:-4px;background:radial-gradient(circle,#26262a 0 27%,#efece4 31% 56%,#26262a 62%)}' +
    '.fdj{width:744px;padding:30px 68px;overflow:hidden}.fdj .s{height:12px;border-bottom:2px solid #444;margin-bottom:10px}.m{position:absolute;width:42px;height:104px;border-radius:7px;background:#1b327c;color:#fff;font:900 30px/42px "Liberation Sans",Arial,sans-serif;text-align:center;writing-mode:vertical-rl;transform:rotate(180deg)}' +
    '.o,.n{position:absolute;inset:0}.o{background:linear-gradient(118deg,rgba(0,0,0,' + o.ombre + ') 0 34%,rgba(0,0,0,0) 62%)}.n{opacity:.22;mix-blend-mode:overlay}</style><body>' +
    tickets.map(t => ticket(t.lignes, t.marges).replace('">', '" style="left:' + t.x + 'px;top:' + t.y + 'px;transform:rotate(' + (t.angle || 0) + 'deg)">')).join('') +
    '<div class="o"></div><svg class="n" width="' + o.w + '" height="' + o.h + '"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="7"/></filter><rect width="100%" height="100%" filter="url(#g)"/></svg></body>';
}
/** Cette scène, comme la donne un téléphone : une photo JPEG. */
async function photo(ctx, tickets, o) {
  const p = await ctx.newPage(), w = (o && o.w) || 1100, h = (o && o.h) || 1500;
  await p.setViewportSize({ width: w, height: h });
  await p.setContent(scene(tickets, o));
  const image = await p.screenshot({ type: 'jpeg', quality: 84 });
  await p.close();
  return image;
}

/* ── Les écrans de l'appli ────────────────────────────────────────────────── */
/** Ses trois écrans où un joueur peut croire montrer son pari : le panier, la liste des matchs, les QR codes à montrer au buraliste. Matchs inventés. */
const ECRANS = {
  panier: '<h1>Mon Panier (2)</h1><div class="o"><span>Simple</span><b>Combiné</b><span>Multiple</span></div><div class="f"><h2>Metz-Red Star</h2><p><i>N°524</i> 1/N/2 <b>Metz</b> <u>1,75</u></p></div><div class="f"><h2>Lyon-Lens</h2><p><i>N°530</i> Plus/Moins 2,5 <b>Plus</b> <u>1,66</u></p></div>' +
    '<p>À valider avant le : 02/01 à 18h40</p><div class="o"><span>Mise :</span><span>Cote totale : <b>2,90</b></span></div><div class="f">2 €</div><p>Gain potentiel maximum : <b>5,80 €</b></p>',
  liste: '<h1>Tous les paris du jour</h1><p>AUJOURD\'HUI</p>' + [['Metz-Red Star', 'Ligue 2 BKT', 'N°524', '20h00', '1,75', '3,40', '4,20'], ['Lyon-Lens', 'L1 McDonald\'s', 'N°528', '21h00', '2,05', '3,30', '3,50'], ['Getafe-Celta Vigo', 'LaLiga', 'N°561', '21h00', '2,40', '2,95', '3,10']]
    .map(m => '<div class="f"><div class="o"><b>' + m[0] + '</b><span>Afficher</span></div><p>' + m[1] + '</p><p>' + m[2] + ' 1/N/2 | Fin de valid. 02/01 ' + m[3] + '</p><div class="o"><span>1 <b>' + m[4] + '</b></span><span>N <b>' + m[5] + '</b></span><span>2 <b>' + m[6] + '</b></span></div></div>').join(''),
  qr: '<h1>Mes QR codes</h1><div class="f"><p><b>PARIS COMBINÉS</b></p><p>Mise totale : <b>2,00 €</b></p><p>Cote totale : <b>2,90</b></p><p>À valider avant le : 02/01 à 18h40</p></div>'
};
const ecran = nom => '<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}body{width:390px;min-height:640px;padding:18px 16px;background:#f3f5f9;color:#10204a;font:16px/1.5 "Liberation Sans",Arial,sans-serif}h1{font-size:22px;margin-bottom:14px}h2{font-size:17px}.f{background:#fff;border-radius:10px;padding:12px 14px;margin:12px 0}.o{display:flex;justify-content:space-between;gap:12px;margin:8px 0}i,u{font-style:normal;text-decoration:none}u{float:right;font-weight:700}</style>' + ECRANS[nom];

/* ── « Mes QR codes », le pari à montrer au buraliste ─────────────────────── */
/** Ce qui s'écrit en haut d'une capture : l'heure, l'opérateur, le réseau, la batterie, et ce que la lecture en fait. */
const BARRES = [[], ['Orange F 11:55 ©&) ÿ'], ['SFR 4G 21:07 54 %'], ['11:55 5G 87'], ['Free 11:55'], ['Bouygues Telecom', '9:41'], ['Orange F - R.'], ['Kalixo 20:03 4G 62']];
/** La loi impose ces phrases aux opérateurs ; d'un téléphone à l'autre, elles se coupent n'importe où. */
const BANDEAUX = [
  'PARCE QU\'UN PARIEUR DOIT SAVOIR QUAND QUITTER LE JEU. RENDEZ-VOUS SUR JOUEURS-INFO-SERVICE.FR (09-74-75-13-13 - APPEL NON SURTAXÉ)',
  'LES JEUX D\'ARGENT ET DE HASARD PEUVENT ÊTRE DANGEREUX : PERTES D\'ARGENT, CONFLITS FAMILIAUX, ADDICTION… RETROUVEZ NOS CONSEILS SUR JOUEURS-INFO-SERVICE.FR (09-74-75-13-13, APPEL NON SURTAXÉ)',
  'JOUER COMPORTE DES RISQUES : ENDETTEMENT, ISOLEMENT, DÉPENDANCE. POUR ÊTRE AIDÉ, APPELEZ LE 09-74-75-13-13 (APPEL NON SURTAXÉ)'
];
/** Cette phrase, en lignes de tant de lettres au plus. */
const enLignes = (phrase, large) => phrase.split(' ').reduce((l, m) => { if (l.length && (l[l.length - 1] + ' ' + m).length <= large) l[l.length - 1] += ' ' + m; else l.push(m); return l; }, []);
const LOGO = ['GOUVERNEMENT', 'Liberté', 'Égalité', 'Fraternité'];
/** Un pari de l'onglet. paris : [[titre, ce qui suit le numéro, coupé en lignes, cote]]. */
const carte = (type, paris, mise, gain, o) => ({ type, paris, mise, gain, avant: (o && o.avant) || '18h55', cote: o && o.cote });
/** L'onglet entier, comme la lecture le rend. o : { barre, bandeau: [lignes], logo } */
function qr(cartes, o) {
  o = o || {};
  return [].concat(o.barre || [], o.bandeau || [], o.logo ? LOGO : [], ['Mon panier Mes QR codes Mes paris', 'Notifications', 'Être alerté(e) 1 h avant la fin de validité de mes paris'],
    ...cartes.map(c => [c.type, 'À scanner avant ' + c.avant].concat(...c.paris.map(([titre, lignes, cote], i) => [titre].concat(lignes.slice(0, -1).map((l, j) => (j ? '' : 'N° ' + (19329 + 7 * i) + ' ') + l), (lignes.length > 1 ? '' : 'N° ' + (19329 + 7 * i) + ' ') + lignes[lignes.length - 1] + (cote ? ' ' + cote : ''))),
      c.cote ? ['Cote totale ' + c.cote] : [], ['Mise totale ' + c.mise + ' €', 'Gains potentiels ' + c.gain + ' €', 'Repartir de ce pari', 'QR code']))).join('\n');
}
/** Le même, dessiné comme sur un téléphone, à capturer en 390 de large. */
const ecranQR = (cartes, o) => '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{margin:0;box-sizing:border-box}body{width:390px;background:#eef1f7;color:#12204a;font:15px/1.4 "Liberation Sans",Arial,sans-serif}.b{display:flex;justify-content:space-between;padding:12px 18px 8px;background:#fff;font-weight:700}' +
  '.p{display:flex;gap:10px;align-items:center;background:#ffe500;color:#111;font:700 9.5px/1.35 "Liberation Sans",Arial,sans-serif;padding:8px 12px}.g{font:700 8px/1.2 "Liberation Serif",serif;border-left:3px solid #123a9c;padding-left:5px}.n{display:flex;background:#fff;border-bottom:1px solid #d5dbe8}.n span{flex:1;text-align:center;padding:13px 0;color:#6a7693}.n b{flex:1;text-align:center;padding:13px 0;border-bottom:3px solid #1a49d6}' +
  '.c{background:#fff;border-radius:12px;margin:12px;padding:14px}.c h2{font-size:15px;margin:10px 0 2px}.h{display:flex;justify-content:space-between;align-items:center}.h i{width:22px;height:22px;border-radius:50%;background:#dbe3f7}.l{display:flex;justify-content:space-between;gap:16px;align-items:flex-end}.l b{font-size:17px}.s{border-top:1px solid #e3e8f2;margin-top:12px;padding-top:10px}.k{display:flex;gap:10px;margin-top:12px}.k span{flex:1;text-align:center;border:1px solid #1a49d6;border-radius:20px;padding:9px 0;color:#1a49d6;font-weight:700}.k span+span{background:#1a49d6;color:#fff}</style>' +
  '<div class="b"><span>' + ((o && o.barre) || 'Orange F') + '</span><span>11:55</span><span>88</span></div><div class="p"><div>' + BANDEAUX[(o && o.bandeau) || 0] + '</div><div class="g">' + LOGO.join('<br>') + '</div></div><div class="n"><span>Mon panier</span><b>Mes QR codes</b><span>Mes paris</span></div>' +
  '<div class="c h"><div><b>Notifications</b><br>Être alerté(e) 1 h avant la fin de validité de mes paris</div><i></i></div>' + cartes.map(c => '<div class="c"><div class="h"><b>' + c.type + '</b><i></i></div><div>À scanner avant ' + c.avant + '</div>' +
    c.paris.map(([titre, lignes, cote], i) => '<h2>' + titre + '</h2><div class="l"><span>N° ' + (19329 + 7 * i) + ' ' + lignes.join('<br>') + '</span><b>' + cote + '</b></div>').join('') +
    (c.cote ? '<div class="l s"><span>Cote totale</span><b>' + c.cote + '</b></div>' : '') + '<div class="l' + (c.cote ? '' : ' s') + '"><span>Mise totale</span><b>' + c.mise + ' €</b></div><div class="l"><span>Gains potentiels</span><b>' + c.gain + ' €</b></div><div class="k"><span>Repartir de ce pari</span><span>QR code</span></div></div>').join('');

module.exports = { ecran, TEXTES, PARIS, FACONS, TABLE, tableau, lu, dire, ticket, scene, photo, BARRES, BANDEAUX, enLignes, carte, qr, ecranQR };
