/* ══════════════════════════════════════════════════════════════════════════
   Tickets d'essai pour la lecture de capture (BK.Ocr), inventés de toutes pièces.

   TEXTES : ce que rend la lecture d'image, pour les mises en page qu'on croise (choix au-dessus ou au-dessous du match,
   affiche sur une ou deux lignes, cote à droite, « Mise Gains potentiels » puis les montants…).
   [nom, texte, ce que le site doit comprendre, sport, mise, cote] ; « libre » : gardé en toutes lettres, réglé à la main.
   dessin(corps, sombre) : le même ticket dessiné comme sur un téléphone, à photographier dans un vrai navigateur.
   direct(tickets, largeur) : ceux d'un match en cours, en grand (la mise dans le titre, un tableau de score, le cash out à droite).
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const L = 'Los Angeles Lakers', W = 'Golden State Warriors', M = L + ' - ' + W;
const P = (m, g) => `Mise\n${m} €\nGains potentiels\n${g} €`;
const TEXTES = [
  // Le pari simple, l'affiche sur une ligne
  ['vainqueur, affiche + date sur la même ligne', `Betclic\nSimple\n${L} 1,85\nVainqueur du match\n${M} • 26/12 01:30\nMise\n10,00 €\nGains potentiels\n18,50 €`, 'winner A', 'Basketball', 10, 1.85],
  ['vainqueur, NBA • affiche', `Betclic\nSimple 1,85\n${L}\nVainqueur du match\nNBA • ${M}\nMise 10,00 €\nGains potentiels 18,50 €`, 'winner A', 'Basketball', 10, 1.85],
  ['affiche sur deux lignes', `Simple\n1,85\nNBA\n26 déc. à 01:30\n${L}\n${W}\nVainqueur du match\n${L}\nMise 10,00€\nGains potentiels 18,50€`, 'winner A', 'Basketball', 10, 1.85],
  ['affiche avec @', `NBA\nLakers @ Warriors\nVainqueur du match\nLakers 1,85\nMise 10,00€\nGain potentiel 18,50€`, 'winner A', 'Basketball', 10, 1.85],
  ['affiche avec le score', `NBA\n${L} 112\n${W} 108\nTerminé\nVainqueur du match\n${L} 1,85\nMise 10,00€\nGain 18,50€\nGagné`, 'winner A', 'Basketball', 10, 1.85],
  // Points d'un joueur
  ['joueur + de 24,5', `Simple\nLeBron James + de 24,5\nNombre de points du joueur\n1,85\n${M}\nAuj. 01:30\nMise 10,00€\nGains potentiels 18,50€`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.85],
  ['joueur 25+ points', `Simple\nLeBron James 25+ points 1,85\n${M}\nMise 10,00€\nGains potentiels 18,50€`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.85],
  ['joueur 25 points ou plus', `Simple\nLeBron James\n25 points ou plus\n1,85\n${M}\nNBA\nMise 10,00€`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.85],
  ['joueur - points, puis 25+', `Simple\n25+\nLeBron James - Points\n1,85\n${M}\nNBA\nMise 10,00€`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.85],
  ['joueur - Total de points', `Betclic\n+ de 24,5\nLeBron James - Total de points\n${M}\n1,85\nMise 10,00€`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.85],
  ['Points + Rebonds + Passes', `Simple\nLeBron James + de 40,5\nPoints + Rebonds + Passes du joueur\n1,85\n${M}\nMise 10,00€`, 'p_pra LeBron James over 40.5', 'Basketball', 10, 1.85],
  ['Perf. (Points + Passes + Rebonds)', `Betclic\n${M}\nPerformance du joueur (Points + Passes + Rebonds)\nLeBron James + de 40,5\n1,85\nMise 10,00€`, 'p_pra LeBron James over 40.5', 'Basketball', 10, 1.85],
  ['paniers à 3 points', `Betclic\n${M}\nPaniers à 3 points marqués\nStephen Curry + de 4,5\n1,85\nMise 10,00€`, 'p_3pt Stephen Curry over 4.5', 'Basketball', 10, 1.85],
  ['tirs à 3 pts réussis', `Betclic\nStephen Curry 5+\nTirs à 3 pts réussis\n${M}\n1,85\nMise 10,00€`, 'p_3pt Stephen Curry over 4.5', 'Basketball', 10, 1.85],
  ['passes décisives', `Betclic\nLeBron James\n8+ passes décisives\n${M}\n1,85\nMise 10,00€`, 'p_ast LeBron James over 7.5', 'Basketball', 10, 1.85],
  ['double-double', `Betclic\nNikola Jokic\nDouble-double\nDenver Nuggets - Phoenix Suns\n1,85\nMise 10,00€`, 'p_dd Nikola Jokic', 'Basketball', 10, 1.85],
  ['double-double : Oui', `Betclic\nDenver Nuggets - Phoenix Suns\nNikola Jokic - Double-double\nOui\n1,85\nMise 10,00€`, 'p_dd Nikola Jokic', 'Basketball', 10, 1.85],
  // Totaux et écarts
  ['total de points', `Betclic\n+ de 225,5\nNombre total de points\n${M}\n1,85\nMise 10,00€`, 'total over 225.5', 'Basketball', 10, 1.85],
  ['total de points, marché dessus', `Betclic\n${M}\nTotal de points (prol. incluses)\nMoins de 225,5\n1,85\nMise 10,00€`, 'total under 225.5', 'Basketball', 10, 1.85],
  ['écart de points', `Betclic\n${L} -5,5\nÉcart de points\n${M}\n1,85\nMise 10,00€`, 'hcp A -5.5', 'Basketball', 10, 1.85],
  ['écart de points (+)', `Betclic\n${M}\nÉcart de points\n${W} (+5,5)\n1,85\nMise 10,00€`, 'hcp B 5.5', 'Basketball', 10, 1.85],
  // Combinés
  ['combiné, choix au-dessus', `Combiné 2\n3,42\n${L}\nVainqueur du match\n${M}\n1,85\nBoston Celtics\nVainqueur du match\nBoston Celtics - Miami Heat\n1,85\nMise 10,00€\nGains potentiels 34,20€`, 'winner A | winner A', 'Basketball', 10, 3.42],
  ['combiné, une ligne par choix, cote à droite', `Combiné (2)\n${L} 1,85\nVainqueur du match\n${M}\nBoston Celtics 1,85\nVainqueur du match\nBoston Celtics - Miami Heat\nCote totale 3,42\nMise 10,00€\nGains potentiels 34,20€`, 'winner A | winner A', 'Basketball', 10, 3.42],
  ['MyCombi', `MyCombi\n4,50\n${M}\nLeBron James 25+ points\nStephen Curry 5+ tirs à 3 pts\n${L} gagne\nMise 10,00€\nGains potentiels 45,00€`, 'p_pts LeBron James over 24.5 | p_3pt Stephen Curry over 4.5 | winner A', 'Basketball', 10, 4.5],
  ['MyCombi par paires', `MyCombi 4,50\nLeBron James + de 24,5\nPoints du joueur\nStephen Curry + de 4,5\nPaniers à 3 points du joueur\n${M}\nMise 10,00€\nGains potentiels 45,00€`, 'p_pts LeBron James over 24.5 | p_3pt Stephen Curry over 4.5', 'Basketball', 10, 4.5],
  // Sans mise lisible, sans affiche
  ['sans affiche', `Betclic\nSimple\nLeBron James + de 24,5\nPoints du joueur\n1,85\nMise 10,00€`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.85],
  ['une équipe, sans affiche', `Betclic\nSimple\n${L}\nVainqueur du match\n1,85\nMise 10,00€`, 'winner A', 'Basketball', 10, 1.85],
  ['mise sans le mot', `Betclic\nSimple\n${L}\nVainqueur du match\n${M}\n1,85\n10,00 € 18,50 €`, 'winner A', 'Basketball', 10, 1.85],
  // Match en cours : la mise dans le titre, « Modifier le pari », les deux équipes et leur score, le cash out. Ni affiche, ni « Mise », souvent pas de cote.
  ['en direct, mise dans le titre', `8.00€ Simple\nModifier le pari\nJalen Green - Plus de 24.5\nPoints\nTOR Raptors 8 PHX Suns 12\n15.20€ Cash Out 7.50€`, 'p_pts Jalen Green over 24.5', 'Basketball', 8, null],
  ['en direct, cote au bout du choix', `8.00€ Simple\nModifier/Ajouter au pari\nJalen Green 25+ 2.10\nPoints\nTOR Raptors\n8\nPHX Suns\n12\nQT1 07:42\nRetour 16.80€ Cash Out 7.50€`, 'p_pts Jalen Green over 24.5', 'Basketball', 8, 2.1],
  ['en direct, cote rendue par le retour écrit', `8,00 € Simple\nModifier le pari\nJalen Green + de 24,5\nPoints\nTOR Raptors PHX Suns\nRetour 15,20 €\nCash Out 7,50 €`, 'p_pts Jalen Green over 24.5', 'Basketball', 8, 1.9],
  ['en direct, une seule équipe lue, le signe € perdu', `8.00 Simple\nModifierlAjouter au pari\nJalen Green Plus de 24.5\nPoints\nTOR Raptors`, 'p_pts Jalen Green over 24.5', 'Basketball', 8, null],
  ['en direct, en anglais', `€8.00 Single\nEdit Bet\nJalen Green - Over 24.5 1.90\nPoints\nTOR Raptors PHX Suns\nTo Return €15.20 Cash Out €7.50`, 'p_pts Jalen Green over 24.5', 'Basketball', 8, 1.9],
  ['en direct, combiné', `5.00€ Double\nBoston Celtics 1.45\nVainqueur du match\nDenver Nuggets -4.5 1.90\nHandicap\n13.78€ Cash Out 4.10€`, 'winner A | hcp A -4.5', 'Basketball', 5, 2.75],
  ['en direct, une équipe jouée', `10.00€ Simple\nModifier le pari\nTOR Raptors 1.85\nVainqueur du match\nTOR Raptors 56 PHX Suns 60\n18.50€ Cash Out 7.50€`, 'winner A', 'Basketball', 10, 1.85],
  // Bruits de l'écran
  ['barre du téléphone et onglets', `21:47 5G 87\nMes paris\nEn cours Terminés\nSimple\n${L}\nVainqueur du match\n1,85\n${M}\nNBA • Auj. à 01:30\nMise Gains potentiels\n10,00 € 18,50 €\nCash out 9,20 €\nAccueil Live Mes paris Compte`, 'winner A', 'Basketball', 10, 1.85],
  ['LA Lakers', `Betclic\nSimple\nLeBron James (LAL) + de 24,5\nPerformance du joueur - Points\nLA Lakers - Golden State Warriors\n1,85\n${P('10,00', '18,50')}`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.85],
  ['prol.', `Simple\nLeBron James - 25+ points (prol. incluses)\n${M}\n1,85\n${P('10,00', '18,50')}`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.85],
  ['points ou plus', `Simple 2,05\nLeBron James 30 points ou plus\n${M}\nNBA - 27/12 à 01:30\n${P('10,00', '20,50')}`, 'p_pts LeBron James over 29.5', 'Basketball', 10, 2.05],
  ['double-double', `Simple\nNikola Jokic\nDouble-double du joueur\nDenver Nuggets - Phoenix Suns\n1,20\n${P('10,00', '12,00')}`, 'p_dd Nikola Jokic', 'Basketball', 10, 1.2],
  ['triple-double oui', `Simple\nOui\nNikola Jokic réalise un triple-double\nDenver Nuggets - Phoenix Suns\n2,40\n${P('10,00', '24,00')}`, 'p_tdbl Nikola Jokic', 'Basketball', 10, 2.4],
  ['passes', `Simple\nTrae Young + de 10,5\nNombre de passes décisives du joueur\nAtlanta Hawks - Miami Heat\n1,80\n${P('10,00', '18,00')}`, 'p_ast Trae Young over 10.5', 'Basketball', 10, 1.8],
  ['rebonds, moins', `Simple\nRudy Gobert - de 12,5\nNombre de rebonds du joueur\nMinnesota Timberwolves - Dallas Mavericks\n1,75\n${P('10,00', '17,50')}`, 'p_reb Rudy Gobert under 12.5', 'Basketball', 10, 1.75],
  ['écart positif', `Simple\nGolden State Warriors +5,5\nÉcart de points\n${M}\n1,91\n${P('10,00', '19,10')}`, 'hcp B 5.5', 'Basketball', 10, 1.91],
  ['total équipe', `Simple\n+ de 112,5\nNombre de points de Los Angeles Lakers\n${M}\n1,88\n${P('10,00', '18,80')}`, 'team_total A over 112.5', 'Basketball', 10, 1.88],
  ['mi-temps', `Simple\nLos Angeles Lakers\nVainqueur de la 1ère mi-temps\n${M}\n1,80\n${P('10,00', '18,00')}`, 'ht_res A', 'Basketball', 10, 1.8],
  ['quart-temps', `Simple\nLos Angeles Lakers\nVainqueur du 1er quart-temps\n${M}\n1,85\n${P('10,00', '18,50')}`, 'per_res A', 'Basketball', 10, 1.85],
  ['marge', `Simple\nLos Angeles Lakers 1-5\nMarge de victoire\n${M}\n4,20\n${P('5,00', '21,00')}`, 'margin A', 'Basketball', 5, 4.2],
  ['terminé, score au milieu', `Simple\nPerdu\nLos Angeles Lakers\nVainqueur du match\nLos Angeles Lakers 101 - 115 Golden State Warriors\n1,85\nMise\n10,00 €\nGains\n0,00 €`, 'winner A', 'Basketball', 10, 1.85],
  ['live', `Simple\nLive\nQT3 04:12\nLos Angeles Lakers 78\nGolden State Warriors 81\nLos Angeles Lakers\nVainqueur du match\n2,15\n${P('10,00', '21,50')}`, 'winner A', 'Basketball', 10, 2.15],
  ['combiné sans marché', `Combiné 3\nLos Angeles Lakers\nBoston Celtics\nDenver Nuggets\nCote totale 3,40\n${P('10,00', '34,00')}`, 'winner A | winner A | winner A', 'Basketball', 10, 3.4],
  ['combiné avec total dans le type', `Combiné (2 sélections) 3,05\nLeBron James + de 24,5\nNombre de points du joueur\n${M}\n1,85\nJayson Tatum + de 27,5\nNombre de points du joueur\nBoston Celtics - Miami Heat\n1,65\n${P('10,00', '30,50')}`, 'p_pts LeBron James over 24.5 | p_pts Jayson Tatum over 27.5', 'Basketball', 10, 3.05],
  ['freebet', `Freebet\nSimple\nLos Angeles Lakers\nVainqueur du match\n${M}\n2,10\nMise 10,00 €\nGains potentiels 11,00 €`, 'winner A', 'Basketball', 10, 2.1],
  ['boost', `Cote boostée\nSimple\nLeBron James + de 24,5\nNombre de points du joueur\n${M}\n2,10 au lieu de 1,85\n${P('10,00', '21,00')}`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 2.1],
  ['pari validé', `Pari validé !\nTon pari simple a bien été enregistré\nLos Angeles Lakers\nVainqueur du match\n${M}\nCote 1,85\nMise 10,00 €\nGains potentiels 18,50 €\nVoir mes paris\nPlacer un nouveau pari`, 'winner A', 'Basketball', 10, 1.85],
  ['betslip', `Panier\nSimple Combiné Système\n${M}\nVainqueur du match\nLos Angeles Lakers\n1,85\nMise totale\n10,00 €\nGains potentiels\n18,50 €\nParier 10,00 €`, 'winner A', 'Basketball', 10, 1.85],
  ['Winamax NBA', `WINAMAX\nPari simple\nBasketball - NBA\nLA Lakers - Golden State\n27 décembre à 01:30\nPoints + rebonds + passes de LeBron James\nPlus de 40,5\n1,83\nMise 10,00 €\nGain potentiel 18,30 €`, 'p_pra LeBron James over 40.5', 'Basketball', 10, 1.83],
  ['Unibet NBA', `Unibet\nSimple @ 1.90\nLeBron James - Points (prolongations incluses)\nPlus de 24.5\nLos Angeles Lakers - Golden State Warriors\nMise : 10,00 €\nGains : 19,00 €`, 'p_pts LeBron James over 24.5', 'Basketball', 10, 1.9],
  ['Parions Sport', `Parions Sport\nPari simple\nLos Angeles Lakers / Golden State Warriors\nVainqueur du match\nLos Angeles Lakers\nCote 1,85\nMise 10 €\nGains potentiels 18,50 €`, 'winner A', 'Basketball', 10, 1.85],
  ['Euroligue', `Simple\nASVEL\nVainqueur du match\nASVEL - Real Madrid\nEuroligue - Auj. 20:45\n2,90\n${P('5,00', '14,50')}`, 'winner A', 'Basketball', 5, 2.9],
  ['foot total', `Betclic\nSimple\n+ de 2,5\nNombre total de buts\nParis SG - Marseille\nLigue 1 - Dim. 20:45\n1,65\n${P('10,00', '16,50')}`, 'total over 2.5', 'Football', 10, 1.65],
  ['foot buteur', `Betclic\nSimple\nKylian Mbappé\nButeur (temps réglementaire)\nReal Madrid - Barcelone\n1,90\n${P('10,00', '19,00')}`, 'p_goal Kylian Mbappé', 'Football', 10, 1.9],
  ['foot MyCombi', `Betclic\nMyCombi 5,20\nParis SG - Marseille\nParis SG gagne le match\nLes 2 équipes marquent\nOusmane Dembélé buteur\n${P('5,00', '26,00')}`, 'res A | btts | p_goal Ousmane Dembélé', 'Football', 5, 5.2],
  ['foot corners', `Betclic\nSimple\n+ de 9,5\nNombre total de corners\nLyon - Lens\n1,85\n${P('10,00', '18,50')}`, 'corners over 9.5', 'Football', 10, 1.85],
  ['foot nul', `Betclic\nSimple\nMatch nul\nRésultat du match\nLyon - Lens\n3,35\n${P('10,00', '33,50')}`, 'res X', 'Football', 10, 3.35],
  ['tennis initiales', `Betclic\nSimple\nJ. Sinner\nVainqueur du match\nJ. Sinner - C. Alcaraz\nATP Finals - Auj. 20:30\n1,72\n${P('10,00', '17,20')}`, 'winner A', 'Tennis', 10, 1.72],
  ['tennis jeux', `Betclic\nSimple\n+ de 22,5\nNombre total de jeux\nArthur Fils - Ugo Humbert\n1,80\n${P('10,00', '18,00')}`, 'games_ou over 22.5', 'Tennis', 10, 1.8],
  ['tennis set', `Betclic\nSimple\nArthur Fils\nVainqueur du 1er set\nArthur Fils - Ugo Humbert\n1,80\n${P('10,00', '18,00')}`, 'set1 A', 'Tennis', 10, 1.8],
  ['tennis handicap', `Betclic\nSimple\nJannik Sinner -4,5\nHandicap jeux\nJannik Sinner - Alexander Bublik\n1,85\n${P('10,00', '18,50')}`, 'games_hcp A -4.5', 'Tennis', 10, 1.85],
  ['tennis score sets', `Betclic\nSimple\nJannik Sinner 2-0\nScore exact en sets\nJannik Sinner - Alexander Bublik\n1,55\n${P('10,00', '15,50')}`, 'set_score A 2-0', 'Tennis', 10, 1.55]
];

/* ── Le dessin ──────────────────────────────── */
const COULEURS = {
  clair: '--fond:#f1f2f4;--carte:#fff;--txt:#1b1b1f;--gris:#6d7078;--trait:#e4e5e9;--haut:#e30613;--tag:#f1f2f4;--cote:#ffe14d;--cotet:#1b1b1f',
  sombre: '--fond:#121317;--carte:#1f2127;--txt:#fff;--gris:#a3a7b3;--trait:#33363f;--haut:#17181c;--tag:#33363f;--cote:#33363f;--cotet:#ffe14d'
};
const STYLE = `*{box-sizing:border-box;margin:0;padding:0}body{width:390px;font-family:Inter,Arial,sans-serif;background:var(--fond);color:var(--txt)}
.st,.hd{background:var(--haut);color:#fff}.st{display:flex;justify-content:space-between;padding:14px 26px 8px;font-weight:600;font-size:15px}
.hd{padding:8px 16px 0;font-weight:800;font-size:24px}.hd div{display:flex;gap:22px;font-size:14px;font-weight:600;padding:12px 0 10px}
.cd{background:var(--carte);border-radius:12px;margin:12px;padding:14px}.tp{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.tag{font-size:12px;font-weight:700;padding:3px 8px;border-radius:6px;background:var(--tag)}.co{font-weight:800;font-size:16px;background:var(--cote);color:var(--cotet);border-radius:8px;padding:5px 10px}
.rw{display:flex;gap:10px;align-items:center;padding:8px 0}.rw>div{flex:1}.rw i{width:12px;height:12px;border-radius:50%;border:2.5px solid #e30613;flex:none}
.pk{font-weight:700;font-size:16px;line-height:1.3}.mk{color:var(--gris);font-size:13px;margin-top:3px}
.ft{display:flex;justify-content:space-between;border-top:1px solid var(--trait);margin-top:12px;padding-top:12px}.ft span{display:block;font-size:12px;color:var(--gris)}.ft b{font-size:16px}
.cash{margin-top:12px;border:2px solid #e30613;color:#e30613;border-radius:24px;text-align:center;font-weight:700;padding:10px;font-size:15px}
.nav{display:flex;justify-content:space-around;font-size:11px;color:var(--gris);padding:12px 0 22px;background:var(--carte);margin-top:18px}`;
const ligne = (choix, marche, match, cote, puce) => `<div class="rw">${puce ? '<i></i>' : ''}<div><div class="pk">${choix}</div><div class="mk">${marche}</div><div class="mk">${match}</div></div>${cote ? `<span class="co">${cote}</span>` : ''}</div>`;
const carte = (type, corps, mise, gains, o = {}) => `<div class="cd"><div class="tp"><span class="tag">${type}</span>${o.cote ? `<span class="co">${o.cote}</span>` : ''}</div>${corps}` +
  `<div class="ft"><div><span>Mise</span><b>${mise} €</b></div><div style="text-align:right"><span>Gains potentiels</span><b>${gains} €</b></div></div>${o.cash ? `<div class="cash">Cash out ${o.cash} €</div>` : ''}</div>`;
const dessin = (corps, sombre) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{${COULEURS[sombre ? 'sombre' : 'clair']}}${STYLE}</style>` +
  `<div class="st"><span>21:47</span><span>5G 87</span></div><div class="hd">Mes paris<div><span>En cours</span><span>Terminés</span></div></div>${corps}` +
  `<div class="nav"><span>Accueil</span><span>Live</span><span>Mes paris</span><span>Compte</span></div>`;

/* ── Le ticket d'un match en cours, tel qu'on le photographie sur un ordinateur ou en travers ─── */
const STYLE_DIRECT = `*{box-sizing:border-box;margin:0;padding:0}body{background:#282828;font-family:Roboto,Arial,"Liberation Sans",sans-serif;color:#fff}
.c{background:#383838;padding:10px 12px 12px}.c+.c{margin-top:10px}.t{color:#26ffbe;font-weight:700;font-size:13px;margin-bottom:8px}
.m{background:#464646;color:#26ffbe;text-align:center;font-size:12px;font-weight:700;padding:7px;border-radius:2px;margin-bottom:10px}
.s{display:flex;justify-content:space-between;font-size:13px;font-weight:700}.k{color:#ccc;font-size:12px;margin:3px 0 9px}
.b{background:#464646;display:inline-flex;gap:26px;padding:6px 10px;font-size:12px;font-weight:700;border-radius:2px}.b i{font-style:normal;color:#ffdf1b;margin-left:10px}.b.l{display:flex;width:47%;gap:0}.b.l span{width:50%}
.f{display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:12px}.o{background:#126e51;color:#fff;border-radius:3px;padding:9px 34px;font-weight:700}`;
/** o : { titre, modif, choix: [[choix, marché, cote]], score: [[équipe, points]], ecarte (équipes loin l'une de l'autre), retour, cash }. */
const enCours = o => `<div class="c"><div class="t">${o.titre}</div><div class="m">${o.modif || 'Modifier le pari'}</div>` +
  o.choix.map(([c, m, cote]) => `<div class="s"><span>${c}</span>${cote ? `<span>${cote}</span>` : ''}</div><div class="k">${m}</div>`).join('') +
  (o.score ? `<div class="b${o.ecarte ? ' l' : ''}">${o.score.map(([n, p]) => `<span>${n}${p != null ? `<i>${p}</i>` : ''}</span>`).join('')}</div>` : '') +
  `<div class="f"><span>&#9783;</span><span>${o.retour || ''}</span><span class="o">${o.cash}</span></div></div>`;
const direct = (tickets, largeur) => `<!doctype html><meta charset="utf-8"><style>${STYLE_DIRECT}body{width:${largeur}px}</style>` + tickets.map(enCours).join('');

module.exports = { TEXTES, ligne, carte, dessin, direct, M };
