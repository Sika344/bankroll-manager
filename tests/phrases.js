/* ══════════════════════════════════════════════════════════════════════════
   Plusieurs paris, ou plusieurs joueurs, dans une même phrase : aucun ne se
   perd, aucun ne s'invente. Et des noms qu'un plus connu ne doit pas prendre.
   [phrase, ce que js/phrase.js doit lire] : « sport | camp A - camp B | pari
   @cote » par pari, puis « || site ». « … » : gardé en toutes lettres, réglé à
   la main. « ? » à la place du sport : le site ne connaît pas ce club.
   Lues par tests/unitaires.js, avec et sans programme.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
module.exports = [
  // Deux paris ou plus dans une phrase : aucun ne se perd
  ['Dembélé buteur, PSG gagne', 'Football |  | p_goal Ousmane Dembélé + Football | Paris Saint-Germain | res A'],
  ['Dembélé buteur, PSG gagne, 10 € à 3,50', 'Football |  | p_goal Ousmane Dembélé + Football | Paris Saint-Germain | res A'],
  ['Dembélé buteur PSG gagne', 'Football |  | p_goal Ousmane Dembélé + Football | Paris Saint-Germain | res A'],
  ['PSG gagne Dembélé buteur', 'Football | Paris Saint-Germain | res A + Football |  | p_goal Ousmane Dembélé'],
  ['Dembélé buteur 2,10, PSG gagne 1,50, 10 €', 'Football |  | p_goal Ousmane Dembélé @2.1 + Football | Paris Saint-Germain | res A @1.5'],
  ['PSG gagne, Lens gagne', 'Football | Paris Saint-Germain | res A + Football | Lens | res A'],
  ['PSG gagne 1,50, Lens gagne 1,80, 10 €', 'Football | Paris Saint-Germain | res A @1.5 + Football | Lens | res A @1.8'],
  ['PSG 1,50 Lens 1,80, 10 €', 'Football | Paris Saint-Germain | res A @1.5 + Football | Lens | res A @1.8'],
  ['Sinner 1,20, Alcaraz 1,30', 'Tennis | Jannik Sinner | winner A @1.2 + Tennis | Carlos Alcaraz | winner A @1.3'],
  ['Sinner 1,20, Alcaraz 1,30, Zverev 1,40, 10 €', 'Tennis | Jannik Sinner | winner A @1.2 + Tennis | Carlos Alcaraz | winner A @1.3 + Tennis | Alexander Zverev | winner A @1.4'],
  ['Sinner bat Ruud, Alcaraz ou Djokovic gagne', 'Tennis | Jannik Sinner - Casper Ruud | winner A + Tennis | Carlos Alcaraz - Novak Djokovic | « Carlos Alcaraz ou Novak Djokovic gagne »'],
  ['Roland-Garros, Sinner gagne, Alcaraz gagne', 'Tennis | Jannik Sinner | winner A + Tennis | Carlos Alcaraz | winner A'],
  ['PSG, Lens et Lille gagnent', 'Football | Paris Saint-Germain | res A + Football | Lens | res A + Football | Lille | res A'],
  ['Sinner, Alcaraz gagnent', 'Tennis | Jannik Sinner | winner A + Tennis | Carlos Alcaraz | winner A'],
  ['Combi PSG + Lens + Lille 10€ à 5', 'Football | Paris Saint-Germain | res A + Football | Lens | res A + Football | Lille | res A'],
  ['Ligue 1 : PSG, Lens et Lyon', 'Football | Paris Saint-Germain | res A + Football | Lens | res A + Football | Lyon | res A'],
  ['NBA : Lakers, Celtics et Bulls gagnent', 'Basketball | Los Angeles Lakers | winner A + Basketball | Boston Celtics | winner A + Basketball | Chicago Bulls | winner A'],
  ['PSG ou nul, OM ou nul, Lyon ou nul 10 € à 3', 'Football | Paris Saint-Germain | dc 1X + Football | Marseille | dc 1X + Football | Lyon | dc 1X'],
  ['PSG -1,5, OM +1,5 et Lyon gagne 10 € à 7', 'Football | Paris Saint-Germain | hcp A -1.5 + Football | Marseille | hcp A 1.5 + Football | Lyon | res A'],
  ['PSG gagne 1,50, Sinner gagne 1,20 et Lakers gagne 1,60 10 €', 'Football | Paris Saint-Germain | res A @1.5 + Tennis | Jannik Sinner | winner A @1.2 + Basketball | Los Angeles Lakers | winner A @1.6'],
  ['LeBron plus de 25,5 points Lakers gagnent', 'Basketball |  | p_pts LeBron James over 25.5 + Basketball | Los Angeles Lakers | winner A'],
  // Le match dit une fois, sans deux-points : il vaut pour chaque pari
  ['PSG - OM Dembélé buteur et PSG gagne', 'Football | Paris Saint-Germain - Marseille | p_goal Ousmane Dembélé + Football | Paris Saint-Germain - Marseille | res A'],
  ['PSG - OM Dembélé et Barcola buteurs et PSG gagne', 'Football | Paris Saint-Germain - Marseille | p_goal Ousmane Dembélé + Football | Paris Saint-Germain - Marseille | p_goal Bradley Barcola + Football | Paris Saint-Germain - Marseille | res A'],
  ['Betclic OM - PSG Gouiri buteur et OM gagne 10 € à 5', 'Football | Marseille - Paris Saint-Germain | p_goal Gouiri + Football | Marseille - Paris Saint-Germain | res A || Betclic'],
  ['Lakers - Celtics Lakers -4,5 et LeBron plus de 25,5 points', 'Basketball | Los Angeles Lakers - Boston Celtics | hcp A -4.5 + Basketball | Los Angeles Lakers - Boston Celtics | p_pts LeBron James over 25.5'],
  ['PSG - OM plus de 2,5 buts, Dembélé ou Barcola buteur', 'Football | Paris Saint-Germain - Marseille | total over 2.5 + Football | Paris Saint-Germain - Marseille | p_goalany Ousmane Dembélé & Bradley Barcola'],
  // Une ville a plusieurs clubs : le pari d'à côté dit le sport
  ['Toulouse - Lyon : Dupont essai et Toulouse gagne', 'Rugby | Toulouse - Lyon | p_try Antoine Dupont + Rugby | Toulouse - Lyon | res A'],
  ['Dupont essai, Toulouse gagne', 'Rugby |  | p_try Antoine Dupont + Rugby | Toulouse | res A'],
  ['Toulouse gagne et Dupont essai', 'Rugby | Toulouse | res A + Rugby |  | p_try Antoine Dupont'],
  ['Monaco - Paris : Mike James plus de 15,5 points et Monaco gagne', 'Basketball | Monaco - Paris | p_pts Mike James over 15.5 + Basketball | Monaco - Paris | winner A'],
  // Un seul pari, malgré la virgule
  ['10 € Dembélé buteur, PSG - OM 2,10', 'Football | Paris Saint-Germain - Marseille | p_goal Ousmane Dembélé @2.1'],
  ['Dembélé buteur, match contre Lens', 'Football | Lens | p_goal Ousmane Dembélé'],
  ['PSG gagne, plus de 2,5 buts', 'Football | Paris Saint-Germain | res_total A over 2.5'],
  ['Alcaraz, Sinner gagne', 'Tennis | Carlos Alcaraz - Jannik Sinner | winner B'],
  ['Sinner - Ruud, Sinner gagne, 10 € à 1,20', 'Tennis | Jannik Sinner - Casper Ruud | winner A @1.2'],
  ['Sinner gagne, contre Ruud, 10 € à 1,20', 'Tennis | Jannik Sinner - Casper Ruud | winner A @1.2'],
  ['Sinner gagne le premier set, Ruud gagne le match', 'Tennis | Jannik Sinner - Casper Ruud | set1_match'],
  ['OM - PSG, match nul, 10 € à 3,40', 'Football | Marseille - Paris Saint-Germain | res X @3.4'],
  ['PSG, OM et match nul', 'Football | Paris Saint-Germain - Marseille | res X'],
  ['PSG, OM et plus de 2,5 buts', 'Football | Paris Saint-Germain - Marseille | total over 2.5'],
  ['Toulouse, Lyon, Top 14, Toulouse gagne', 'Rugby | Toulouse - Lyon | res A'],
  // Deux joueurs, connus du site ou pas
  ['PSG - OM : Amine Gouiri ou Mason Greenwood buteur', 'Football | Paris Saint-Germain - Marseille | p_goalany Amine Gouiri & Mason Greenwood'],
  ['Amine Gouiri ou Mason Greenwood buteur', 'Football |  | p_goalany Amine Gouiri & Mason Greenwood'],
  ['Gouiri ou Nadir buteur', 'Football |  | p_goalany Gouiri & Nadir'],
  ['PSG - OM Gouiri ou Nadir marque', 'Football | Paris Saint-Germain - Marseille | p_goalany Gouiri & Nadir'],
  ['PSG - OM : Nadir ou Traoré buteur', 'Football | Paris Saint-Germain - Marseille | p_goalany Nadir & Traoré'],
  ['PSG - OM : A. Gouiri et B. Nadir buteurs', 'Football | Paris Saint-Germain - Marseille | p_goalduo A. Gouiri & B. Nadir'],
  ['Gouiri et Nadir buteurs', 'Football |  | p_goal Gouiri + Football |  | p_goal Nadir'],
  ['combiné buteur Dembélé et Gouiri', 'Football |  | p_goal Ousmane Dembélé + Football |  | p_goal Gouiri'],
  ['PSG - OM : combiné buteur Gouiri et Nadir', 'Football | Paris Saint-Germain - Marseille | p_goalduo Gouiri & Nadir'],
  ['PSG - OM : double chance buteur Gouiri ou Nadir', 'Football | Paris Saint-Germain - Marseille | p_goalany Gouiri & Nadir'],
  ['PSG - OM : Gouiri ou son remplaçant marque', 'Football | Paris Saint-Germain - Marseille | p_goalsub Gouiri'],
  ['PSG - OM : Dembélé buteur et Nadir passeur', 'Football | Paris Saint-Germain - Marseille | p_goal Ousmane Dembélé + Football | Paris Saint-Germain - Marseille | p_assist Nadir'],
  ['Dembélé buteur, Gouiri ou Nadir buteur', 'Football |  | p_goal Ousmane Dembélé + Football |  | p_goalany Gouiri & Nadir'],
  ['Lens, Thauvin ou Saïd buteur', 'Football | Lens | p_goalany Thauvin & Saïd'],
  ['a. gouiri buteur', 'Football |  | p_goal A. Gouiri'],
  // Trois joueurs ou plus
  ['Gouiri, Greenwood et Lacazette buteurs', 'Football |  | p_goal Gouiri + Football |  | p_goal Mason Greenwood + Football |  | p_goal Alexandre Lacazette'],
  ['Mbappé, Gouiri et Kane buteurs', 'Football |  | p_goal Kylian Mbappé + Football |  | p_goal Gouiri + Football |  | p_goal Harry Kane'],
  ['PSG - OM : Gouiri, Nadir et Greenwood buteurs', 'Football | Paris Saint-Germain - Marseille | p_goal Gouiri + Football | Paris Saint-Germain - Marseille | p_goal Nadir + Football | Paris Saint-Germain - Marseille | p_goal Mason Greenwood'],
  ['Gouiri, Greenwood et Nadir marquent', 'Football |  | p_goal Gouiri + Football |  | p_goal Mason Greenwood + Football |  | p_goal Nadir'],
  ['Dembélé, Barcola ou Gouiri buteur', 'Football |  | « Dembélé, Barcola ou Gouiri buteur »'],
  // Un prénom n'est ni une ville, ni un tournoi, ni un club
  ['Riyad Mahrez buteur', 'Football |  | p_goal Riyad Mahrez'],
  ['Santiago Gimenez buteur', 'Football |  | p_goal Santiago Gimenez'],
  ['raphael varane buteur', 'Football |  | p_goal Raphael Varane'],
  ['Memphis Depay buteur', 'Football |  | p_goal Memphis Depay'],
  ['amine gouiri buteur', 'Football |  | p_goal Amine Gouiri'],
  // Le nom entier d'un club, pas celui d'un plus connu
  ['Sheffield United gagne', 'Football | Sheffield United | res A'],
  ['Hull City gagne', 'Football | Hull City | res A'],
  ['Real Murcie gagne', '? | Real Murcie | winner A'],
  ['Inter Turku gagne', '? | Inter Turku | winner A'],
  ['Oklahoma City gagne', 'Basketball | Oklahoma City Thunder | winner A'],
  ['Orlando City gagne', '? | Orlando City | winner A'],
  ['Atlanta United gagne', '? | Atlanta United | winner A'],
  ['Newcastle United - Manchester United : Newcastle gagne', 'Football | Newcastle - Manchester United | res A'],
  ['United gagne', 'Football | Manchester United | res A'],
  ['City gagne', 'Football | Manchester City | res A'],
  ['Real - Barça : Real gagne', 'Football | Real Madrid - FC Barcelone | res A'],
  ['Inter - Milan : Inter gagne', 'Football | Inter Milan - AC Milan | res A'],
  // Un derby, et le club de Derby
  ['derby de Milan : Inter gagne', 'Football | AC Milan - Inter Milan | res B'],
  ['le derby PSG - Paris FC : PSG gagne', 'Football | Paris Saint-Germain - Paris FC | res A'],
  ['Derby gagne', 'Football | Derby County | res A'],
  ['Derby contre Sheffield, Morris ou Cannon buteur', 'Football | Derby County - Sheffield | p_goalany Morris & Cannon'],
  // Le tabac : Parions Sport
  ['Dembélé ou Barcola buteur au tabac 10€ à 2', 'Football |  | p_goalany Ousmane Dembélé & Bradley Barcola @2 || ParionsSport'],
  ['PSG gagne ticket de tabac 10 € à 1,50', 'Football | Paris Saint-Germain | res A @1.5 || ParionsSport']
];
