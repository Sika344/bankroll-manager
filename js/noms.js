/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — reconnaître un nom (BK.Noms)

   « sinner », « Djoko », « l'OM », « roud » (dicté) : quel joueur, quelle
   équipe, dans quel sport ? Sert à la saisie express (js/phrase.js).

   Trois sources, la plus sûre d'abord :
     0. le programme du compte (cartes MatchUp, matchs tous sports) : le nom
        mène droit au match ;
     1. les paris déjà notés : l'orthographe de l'abonné, pour que ses
        statistiques restent groupées ;
     2. une liste publique de clubs et de joueurs connus, ci-dessous.

   Règle : dans le doute, rien. Un nom que deux équipes portent (« Real »)
   n'en désigne aucune tant que l'adversaire ou le sport ne tranche pas.

   Aucun accès au DOM ni au stockage : chargé tel quel par les bancs Node.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U;

  /* Des noms publics, par sport. « Nom=autre,autre » : les façons de le dire, et d'autres écritures (résultats, programme, tickets). */
  var CAMPS = {
    'Football': 'Paris Saint-Germain=psg,paris sg,paris,paris st germain|Marseille=om,olympique de marseille,l om|Lyon=ol,olympique lyonnais|Monaco=asm,as monaco|Lille=losc,lille osc|Lens=rcl,rc lens|Nice=ogcn,ogc nice|' +
      'Rennes=srfc,stade rennais|Strasbourg=rcsa,rc strasbourg,racing club de strasbourg|Toulouse=tfc|Brest=stade brestois|Nantes=fcn,fc nantes|Auxerre=aja,aj auxerre|Angers=sco|Le Havre=hac,le havre ac,havre ac|Lorient=fcl|Metz|Paris FC=pfc|' +
      'Reims=stade de reims|Montpellier=mhsc|Saint-Étienne=asse,sainte,st etienne,les verts|Bordeaux=girondins|Caen|Guingamp=eag|Troyes=estac|Clermont=clermont ferrand|Grenoble=gf38|Dunkerque|Amiens|Annecy|Laval=stade lavallois,stade laval|Pau|Red Star|Rodez=rodez aveyron|Bastia|Nancy=asnl,nancy lorraine,as nancy lorraine|Le Mans|Sochaux|Ajaccio|' +
      'Arsenal|Manchester City=man city,city|Manchester United=man united,man utd,man u,united|Liverpool|Chelsea|Tottenham=tottenham hotspur|Newcastle=newcastle united|Aston Villa=villa|Brighton=brighton hove albion,brighton and hove albion,brighton hove|West Ham=west ham united|Everton|Fulham|Crystal Palace|Brentford|Bournemouth|' +
      'Wolverhampton=wolves|Nottingham Forest=nottingham,forest,nottm forest|Leicester=leicester city|Leeds=leeds united|Burnley|Sunderland|Southampton|Ipswich=ipswich town|' +
      'Sheffield United|Sheffield Wednesday|Birmingham=birmingham city|Blackburn=blackburn rovers|Bristol City|Charlton=charlton athletic|Coventry=coventry city|Derby County|Hull City|Middlesbrough|Millwall|Norwich=norwich city|Oxford United|Portsmouth|Preston=preston north end|' +
      'Queens Park Rangers=qpr|Stoke City|Swansea=swansea city|Watford|West Bromwich=west brom,west bromwich albion|Wrexham|Luton=luton town|Plymouth=plymouth argyle|'  +
      'Real Madrid=real,rma|FC Barcelone=barcelone,barca,barcelona,fcb|Atlético Madrid=atletico,atletico de madrid,atleti|Athletic Bilbao=bilbao,athletic club,ath bilbao,atletico bilbao|Real Sociedad=sociedad,la real|Villarreal|Betis Séville=betis,real betis|FC Séville=seville,sevilla|' +
      'Valence=valencia|Gérone=girona|Osasuna|Celta Vigo=celta|Rayo Vallecano=rayo|Majorque=mallorca,real majorque|Getafe|Espanyol=espanyol barcelone|Alavés=deportivo alaves|Deportivo La Corogne=la corogne,deportivo,deportivo la coruna,la coruna|Málaga=malaga cf|Grenade=granada,granada cf|Levante|Elche|Oviedo=real oviedo|Valladolid=real valladolid|Saragosse=real saragosse,real zaragoza|Racing Santander=racing de santander|Sporting Gijón=sporting de gijon|' +
      'Inter Milan=inter,internazionale|AC Milan=milan,milan ac|Juventus=juve,juventus turin|Naples=napoli|AS Rome=rome,roma,as roma|Lazio Rome=lazio,ss lazio|Atalanta=bergame,atalanta bergame|Fiorentina=florence|Bologne=bologna|Torino=torino fc,fc torino|Côme=como|Udinese|Genoa=genes|Cagliari|Sassuolo|Parme=parma|Lecce|Vérone=verona,hellas verone,hellas verona|Pise=pisa|Venise=venezia|' +
      'Bayern Munich=bayern,fc bayern,bayern munchen,fc bayern munchen|Borussia Dortmund=dortmund,bvb|Bayer Leverkusen=leverkusen,bayer 04 leverkusen|RB Leipzig=leipzig,rbl|Eintracht Francfort=francfort,frankfurt,eintracht frankfurt|Stuttgart|Wolfsburg|Fribourg=freiburg|Hoffenheim=tsg hoffenheim,hoffenheim 1899,1899 hoffenheim,tsg 1899 hoffenheim|Mönchengladbach=gladbach,m gladbach,borussia monchengladbach,borussia m gladbach|Werder Brême=breme,bremen,werder bremen|Union Berlin=fc union berlin,1 fc union berlin|Mayence=mainz,mainz 05,mayence 05,fsv mainz 05,1 fsv mainz 05|Augsbourg=augsburg,fc augsburg|Cologne=koln,fc koln,1 fc koln,fc cologne,1 fc cologne|Hambourg=hsv,hamburger sv,hamburg sv,hamburg|Schalke=schalke 04,fc schalke 04|Hertha Berlin=hertha,hertha bsc|Sankt Pauli=st pauli|' +
      'Ajax=ajax amsterdam|PSV Eindhoven=psv|Feyenoord=feyenoord rotterdam|Benfica=benfica lisbonne|FC Porto=porto|Sporting Portugal=sporting,sporting cp,sporting club de portugal,sporting club portugal,sporting lisbonne,sporting lisbon|Braga=sporting braga,sc braga|Club Bruges=bruges,club brugge|Anderlecht=rsc anderlecht|Genk=krc genk,racing genk|La Gantoise=gent,gand,kaa gent|Anvers=antwerp,royal antwerp|Union Saint-Gilloise=usg,union sg,union st gilloise,royale union sg|Standard de Liège=standard,standard liege|Celtic=celtic glasgow|Rangers=glasgow rangers|Dundee=dundee fc|Dundee United=dundee utd|Galatasaray=galata|Fenerbahçe=fener|Besiktas=besiktas istanbul|Olympiakos=olympiacos,olympiakos piree|AEK Athènes=aek athens|PAOK=paok salonique|Shakhtar Donetsk=shakhtar,chakhtar donetsk|' +
      'Slavia Prague|Sparta Prague|Copenhague=fc copenhague,fc copenhagen,fc kobenhavn,f c kobenhavn,copenhagen|Bodo/Glimt=bodo|Salzbourg=red bull salzburg,red bull salzbourg,rb salzburg,rb salzbourg|Étoile Rouge Belgrade=etoile rouge,etoile rouge de belgrade,crvena zvezda|Dinamo Zagreb|Young Boys=young boys berne|Bâle=fc bale,fc basel|Inter Miami=inter miami cf|Al-Nassr|Al-Hilal|Al-Ittihad|' +
      'France=les bleus|Espagne|Angleterre|Allemagne|Italie|Portugal|Brésil|Argentine|Pays-Bas|Belgique|Croatie|Maroc|Algérie|Sénégal|Tunisie|Côte d\'Ivoire|Cameroun|Suisse|Danemark|Suède|Norvège|Pologne|Autriche|Ukraine|Serbie|Écosse|Irlande|Pays de Galles|États-Unis=usa|Mexique|Uruguay|Colombie|Japon|Corée du Sud|Turquie|Grèce|Égypte|Nigeria|Ghana|Mali|Roumanie=romania|Hongrie|Slovaquie|Slovénie|République tchèque=tchequie|Bosnie-Herzégovine=bosnie|Albanie|Géorgie|Islande|Finlande|RD Congo=rdc|Congo=congo brazzaville|Guinée=guinea|Guinée équatoriale=equatorial guinea|Guinée-Bissau=guinea bissau|Niger|Soudan=sudan|Soudan du Sud=south sudan|Burkina Faso=burkina|Cap-Vert|Afrique du Sud|Gabon|Équateur|Paraguay|Arabie saoudite',
    'Tennis': 'Jannik Sinner|Carlos Alcaraz=carlitos|Alexander Zverev|Taylor Fritz|Novak Djokovic=djoko,nole|Jack Draper|Casper Ruud|Lorenzo Musetti|Alex de Minaur|Holger Rune|Daniil Medvedev|Ben Shelton|Tommy Paul|Andrey Rublev|Frances Tiafoe|' +
      'Grigor Dimitrov|Arthur Fils|Stefanos Tsitsipas|Ugo Humbert|Felix Auger-Aliassime=faa,aliassime|Tomas Machac|Karen Khachanov|Francisco Cerundolo|Juan Manuel Cerundolo|Jakub Mensik|Sebastian Korda|Flavio Cobolli|Alexei Popyrin|Hubert Hurkacz|Matteo Berrettini|' +
      'Jiri Lehecka|Denis Shapovalov=shapo|Brandon Nakashima|Giovanni Mpetshi Perricard=mpetshi,perricard|Alejandro Davidovich Fokina=davidovich|Alexandre Muller|Gael Monfils|Matteo Arnaldi|Nuno Borges|Tallon Griekspoor|Alex Michelsen|Learner Tien|Joao Fonseca|' +
      'Corentin Moutet|Quentin Halys|Benjamin Bonzi|Arthur Rinderknech|Valentin Royer|Terence Atmane|Arthur Cazaux|Richard Gasquet|Luca Van Assche|Harold Mayot|Hugo Gaston|Adrian Mannarino|Lucas Pouille|Titouan Droguet|Pierre-Hugues Herbert|Kyrian Jacquet|Ugo Blanchet|' +
      'Marcos Giron|Mackenzie McDonald|Reilly Opelka|Cameron Norrie|Jacob Fearnley|Daniel Evans|Kei Nishikori|Yoshihito Nishioka|Juncheng Shang|Zizou Bergs|Raphael Collignon|David Goffin|Alexander Blockx|Botic Van de Zandschulp|Jesper De Jong|Jan-Lennard Struff=struff|' +
      'Daniel Altmaier|Yannick Hanfmann|Miomir Kecmanovic|Laslo Djere|Hamad Medjedovic|Marin Cilic|Borna Coric|Pablo Carreno Busta|Roberto Bautista Agut|Jaume Munar|Pedro Martinez|Roberto Carballes Baena|Martin Landaluce|Sebastian Baez|Tomas Martin Etcheverry=etcheverry|' +
      'Mariano Navone|Camilo Ugo Carabelli|Francisco Comesana|Alejandro Tabilo|Nicolas Jarry|Cristian Garin|Luciano Darderi|Luca Nardi|Lorenzo Sonego|Mattia Bellucci|Stan Wawrinka|Jerome Kym|Alexander Bublik|Alexander Shevchenko|Roman Safiullin|Nick Kyrgios|' +
      'Jordan Thompson|Aleksandar Vukic|Thanasi Kokkinakis|Christopher O\'Connell|James Duckworth|Rinky Hijikata|Marton Fucsovics|Fabian Marozsan|Gabriel Diallo|Damir Dzumhur|Vit Kopriva|Kamil Majchrzak|Ethan Quinn|Jenson Brooksby|Aleksandar Kovacevic|Eliot Spizzirri|' +
      'Nishesh Basavareddy|Emilio Nava|Filip Misolic|Sebastian Ofner|Elmer Moller|Jaime Faria|Thiago Seyboth Wild|Valentin Vacherot|Ignacio Buse|' +
      'Aryna Sabalenka|Iga Swiatek|Coco Gauff=cori gauff|Jessica Pegula|Amanda Anisimova|Mirra Andreeva|Erika Andreeva|Madison Keys|Elena Rybakina|Jasmine Paolini|Qinwen Zheng|Emma Navarro|Daria Kasatkina|Paula Badosa|Karolina Muchova|Elina Svitolina|Diana Shnaider|Clara Tauson|' +
      'Ekaterina Alexandrova|Belinda Bencic|Liudmila Samsonova|Linda Noskova|Barbora Krejcikova|Marta Kostyuk|Beatriz Haddad Maia=haddad|Naomi Osaka|Emma Raducanu|Katie Boulter|Sonay Kartal|Ons Jabeur|Victoria Mboko|Leylah Fernandez|Lois Boisson|Varvara Gracheva|' +
      'Elsa Jacquemot|Diane Parry|Clara Burel|Leolia Jeanjean|Chloe Paquet|Jessika Ponchet|Kristina Mladenovic|Fiona Ferro|Tiantsoa Rakotomanga Rajaonah|Jelena Ostapenko|Maria Sakkari|Donna Vekic|Marketa Vondrousova|Katerina Siniakova|Marie Bouzkova|Tereza Valentova|' +
      'Anna Kalinskaya|Veronika Kudermetova|Polina Kudermetova|Anastasia Potapova|Kamilla Rakhimova|Anastasia Pavlyuchenkova|Anna Blinkova|Victoria Azarenka|Magdalena Frech|Magda Linette|Yulia Putintseva|Moyuka Uchijima|Sofia Kenin|Danielle Collins|McCartney Kessler|' +
      'Peyton Stearns|Ashlyn Krueger|Ann Li|Hailey Baptiste|Iva Jovic|Alycia Parks|Caroline Dolehide|Taylor Townsend|Sloane Stephens|Eva Lys|Tatjana Maria|Laura Siegemund|Ella Seidel|Viktorija Golubic|Elise Mertens|Dayana Yastremska|Anhelina Kalinina|Olga Danilovic|' +
      'Jaqueline Cristian|Sorana Cirstea|Elena-Gabriela Ruse|Emiliana Arango|Camila Osorio|Maya Joint|Kimberly Birrell|Daria Saville|Ajla Tomljanovic|Talia Gibson|Xinyu Wang|Yue Yuan|Shuai Zhang|Janice Tjen|Alexandra Eala|Antonia Ruzic|Suzan Lamens|Jessica Bouzas Maneiro|' +
      'Sara Sorribes Tormo|Cristina Bucsa|Lucia Bronzetti|Elisabetta Cocciaretto|Sara Errani|Anna Bondar|Rebecca Sramkova|Solana Sierra',
    'Basketball': 'Los Angeles Lakers=lakers|Boston Celtics=celtics,boston|Golden State Warriors=warriors,golden state|Denver Nuggets=nuggets,denver|Milwaukee Bucks=bucks,milwaukee|New York Knicks=knicks|Brooklyn Nets=nets,brooklyn|Philadelphia 76ers=sixers,76ers,philadelphie|' +
      'Miami Heat=heat|Chicago Bulls=bulls,chicago|Cleveland Cavaliers=cavaliers,cavs,cleveland|Detroit Pistons=pistons,detroit|Indiana Pacers=pacers,indiana|Toronto Raptors=raptors,toronto|Atlanta Hawks=hawks,atlanta|Charlotte Hornets=hornets,charlotte|' +
      'Orlando Magic=orlando|Washington Wizards=wizards|Dallas Mavericks=mavericks,mavs,dallas|Houston Rockets=rockets,houston|Memphis Grizzlies=grizzlies,memphis|New Orleans Pelicans=pelicans,new orleans|San Antonio Spurs=spurs,san antonio|Oklahoma City Thunder=thunder,okc,oklahoma,oklahoma city|' +
      'Minnesota Timberwolves=timberwolves,minnesota|Portland Trail Blazers=blazers,portland|Utah Jazz=utah|Sacramento Kings=sacramento|Phoenix Suns=suns,phoenix|Los Angeles Clippers=clippers|' +
      'ASVEL=villeurbanne,lyon villeurbanne,ldlc asvel|Paris Basketball|Monaco|Real Madrid|FC Barcelone=barcelone,barca|Olympiakos=olympiacos|Panathinaïkos=pana|Fenerbahçe|Maccabi Tel-Aviv=maccabi|Zalgiris Kaunas=zalgiris,kaunas|Virtus Bologne=virtus|Olimpia Milan=olimpia milano,ea7 milan,ea7 milano,armani milan,emporio armani milan,ea7 emporio armani milan|Partizan Belgrade=partizan|Étoile Rouge Belgrade=etoile rouge,etoile rouge de belgrade,crvena zvezda|' +
      'Bayern Munich|Valence=valencia|Baskonia=baskonia vitoria|Anadolu Efes=efes,efes istanbul|Hapoel Tel-Aviv=hapoel|Besiktas=besiktas istanbul|Dubaï Basketball|Cholet|Dijon=jda|Bourg-en-Bresse=bourg,jl bourg,jl bourg en bresse,cosea jl bourg en bresse|Nanterre|Strasbourg=sig|Limoges=csp|Chalon|Gravelines|Le Portel|Saint-Quentin|Nancy|Le Mans=msb,le mans sb,le mans sarthe basket|Boulazac|' +
      // La WNBA, sous leur nom entier seulement : « Aces » est aussi un pari du tennis.
      'Las Vegas Aces|New York Liberty|Minnesota Lynx|Phoenix Mercury|Seattle Storm|Indiana Fever|Atlanta Dream|Chicago Sky|Connecticut Sun|Dallas Wings|Los Angeles Sparks|Washington Mystics|Golden State Valkyries|Toronto Tempo|Portland Fire|Houston Comets',
    'Rugby': 'Toulouse=stade toulousain|La Rochelle=stade rochelais|Bordeaux-Bègles=ubb,bordeaux begles,bordeaux,union bordeaux begles|Toulon=rct,rc toulonnais|Clermont=asm clermont,asm clermont auvergne,clermont ferrand|Racing 92=racing,racingmen|Stade Français=stade francais paris,sf paris|Lyon=lou,lou rugby|Montpellier=mhr,montpellier herault|Castres=castres olympique|Bayonne=aviron bayonnais|Pau=section paloise|Perpignan=usap|Montauban|Vannes|Grenoble|Brive|' +
      'Biarritz|Agen|Oyonnax|Provence Rugby|Leinster|Munster|Ulster|Connacht|Saracens|Northampton=northampton saints|Harlequins=quins|Bath=bath rugby|Sale=sale sharks|Exeter=exeter chiefs|Bristol=bristol bears,bristol rugby|Glasgow=glasgow warriors|Leicester Tigers|Gloucester=gloucester rugby|Newcastle Falcons|Edinburgh Rugby=edimbourg rugby|Cardiff Blues=cardiff rugby|Scarlets|Ospreys|Benetton Trévise=benetton treviso,benetton|Zebre Parme=zebre,zebre parma|Stormers|France|Angleterre|Irlande|Écosse|Pays de Galles|Italie|Afrique du Sud=springboks|Nouvelle-Zélande=all blacks|Australie=wallabies|Argentine=pumas|Fidji|Japon|Géorgie|Samoa|Tonga',
    'Hockey': 'New York Rangers|Boston Bruins=bruins|Montréal Canadiens=canadiens,habs|Toronto Maple Leafs=maple leafs,leafs|Edmonton Oilers=oilers,edmonton|Colorado Avalanche=avalanche,colorado|Florida Panthers|Tampa Bay Lightning=lightning,tampa|Vegas Golden Knights=golden knights,vegas|Dallas Stars|Los Angeles Kings=la kings|Utah Mammoth|' +
      'Carolina Hurricanes=hurricanes,carolina|New Jersey Devils=devils|New York Islanders=islanders|Pittsburgh Penguins=penguins,pittsburgh|Washington Capitals=capitals|Philadelphia Flyers=flyers|Detroit Red Wings=red wings|Chicago Blackhawks=blackhawks|Minnesota Wild|Winnipeg Jets=winnipeg|Nashville Predators=predators,nashville|' +
      'St. Louis Blues|Calgary Flames=flames,calgary|Vancouver Canucks=canucks,vancouver|Seattle Kraken=kraken,seattle|Anaheim Ducks=ducks,anaheim|San Jose Sharks=sharks,san jose|Ottawa Senators=senators,ottawa|Buffalo Sabres=sabres|Columbus Blue Jackets=blue jackets,columbus',
    'Handball': 'Paris Saint-Germain=psg,paris|Montpellier=mhb|Nantes=hbc nantes|Dunkerque|Cesson-Rennes=cesson|Tremblay|Créteil|Sélestat|Istres|Metz|Brest|Nîmes|Aix=pauc|Saint-Raphaël|Chambéry|Toulouse=fenix|Limoges|FC Barcelone=barcelone,barca|Kiel=thw kiel|Flensbourg=flensburg,flensburg handewitt|Magdebourg=magdeburg|Veszprém|Kielce=vive kielce,industria kielce|Szeged=pick szeged|Füchse Berlin=fuchse|Aalborg|France|Danemark|Suède|Allemagne|Norvège|Espagne',
    'Football US': 'Kansas City Chiefs=chiefs,kansas city|Philadelphia Eagles=eagles|Buffalo Bills=bills,buffalo|Baltimore Ravens=ravens,baltimore|Detroit Lions=lions|San Francisco 49ers=49ers,niners|Dallas Cowboys=cowboys|Green Bay Packers=packers,green bay|Cincinnati Bengals=bengals|Los Angeles Rams=rams|Los Angeles Chargers=chargers|' +
      'Minnesota Vikings=vikings|Tampa Bay Buccaneers=buccaneers,bucs|Houston Texans=texans|Pittsburgh Steelers=steelers|Seattle Seahawks=seahawks|Miami Dolphins=dolphins|New York Jets|New York Giants|Chicago Bears=bears|Denver Broncos=broncos|Washington Commanders=commanders|Atlanta Falcons|New England Patriots=patriots|Las Vegas Raiders=raiders|Cleveland Browns=browns|Indianapolis Colts=colts|Jacksonville Jaguars=jaguars|Tennessee Titans=titans|Arizona Cardinals|New Orleans Saints=saints|Carolina Panthers',
    'Baseball': 'New York Yankees=yankees|Los Angeles Dodgers=dodgers|New York Mets=mets,nymets|Boston Red Sox=red sox|Chicago Cubs=cubs|Atlanta Braves=braves|Houston Astros=astros|Philadelphia Phillies=phillies|San Diego Padres=padres|Toronto Blue Jays=blue jays|Seattle Mariners=mariners|Cleveland Guardians=guardians|Baltimore Orioles=orioles|San Francisco Giants|' +
      'Arizona Diamondbacks=d backs|Athletics=oakland athletics|Chicago White Sox=white sox|Cincinnati Reds|Colorado Rockies|Detroit Tigers|Kansas City Royals|Los Angeles Angels|Miami Marlins|Milwaukee Brewers|' +
      'Minnesota Twins|Pittsburgh Pirates|St. Louis Cardinals|Tampa Bay Rays|Texas Rangers|Washington Nationals',
    'MMA': 'Ciryl Gane|Tom Aspinall|Jon Jones|Islam Makhachev|Ilia Topuria|Alex Pereira|Magomed Ankalaev|Benoît Saint Denis|Nassourdine Imavov|Manon Fiorot|Khamzat Chimaev|Dricus du Plessis|Max Holloway|Paddy Pimblett|Justin Gaethje|Charles Oliveira|Dustin Poirier|Sean O\'Malley|Merab Dvalishvili|Alexander Volkanovski|Israel Adesanya|Robert Whittaker|Conor McGregor',
    'Boxe': 'Oleksandr Usyk|Anthony Joshua|Tyson Fury|Daniel Dubois|Terence Crawford|Canelo Alvarez=canelo|Naoya Inoue|Artur Beterbiev|Dmitry Bivol|Gervonta Davis|Tony Yoka|Joseph Parker|Moses Itauma|Agit Kabayel',
    'Volleyball': 'Tours|Chaumont|Montpellier|Paris Volley|Poitiers|Cannes|Narbonne|Toulouse|Sète|Nice|Nantes|Trentino=trente|Pérouse=perugia|France|Pologne|Italie|Brésil|Japon|Slovénie',
    'Tennis de table': 'Félix Lebrun|Alexis Lebrun|Fan Zhendong|Wang Chuqin|Ma Long|Tomokazu Harimoto|Truls Moregardh|Lin Shidong|Hugo Calderano|Simon Gauzy|Prithika Pavade|Sun Yingsha|Jia Nan Yuan',
    'Snooker': 'Ronnie O\'Sullivan|Judd Trump|Mark Selby|Kyren Wilson|John Higgins|Mark Williams|Shaun Murphy|Neil Robertson|Zhao Xintong|Ding Junhui',
    'Fléchettes': 'Luke Littler|Luke Humphries|Michael van Gerwen|Gerwyn Price|Michael Smith|Stephen Bunting|Jonny Clayton|Nathan Aspinall|Gary Anderson',
    'Badminton': 'Christo Popov|Toma Junior Popov|Viktor Axelsen|Shi Yuqi|An Se-young',
    'F1': 'Max Verstappen|Lando Norris|Oscar Piastri|Charles Leclerc|Lewis Hamilton|George Russell|Kimi Antonelli|Carlos Sainz|Alexander Albon|Fernando Alonso|Pierre Gasly|Esteban Ocon|Isack Hadjar|Franco Colapinto|Nico Hulkenberg|Gabriel Bortoleto|Oliver Bearman|Yuki Tsunoda|Liam Lawson|Sergio Perez|Valtteri Bottas',
    'Cyclisme': 'Tadej Pogacar|Jonas Vingegaard|Remco Evenepoel|Primoz Roglic|Mathieu van der Poel|Wout van Aert|Julian Alaphilippe|Paul Seixas|Juan Ayuso|Isaac del Toro|Jasper Philipsen|Jonathan Milan|Tim Merlier|Romain Grégoire|Lenny Martinez|Kévin Vauquelin|Mads Pedersen|Tom Pidcock',
    'Golf': 'Scottie Scheffler|Rory McIlroy|Xander Schauffele|Jon Rahm|Bryson DeChambeau|Collin Morikawa|Ludvig Aberg|Tommy Fleetwood|Viktor Hovland|Matthieu Pavon|Victor Perez|Brooks Koepka|Justin Thomas|Shane Lowry|Céline Boutier',
    'eSport': 'Vitality=team vitality|G2|Karmine Corp=kcorp,karmine|Fnatic|T1|FaZe|NAVI=natus vincere|Team Spirit=spirit|MOUZ|Falcons|Gen.G|Team Liquid=liquid|Gentle Mates=m8|Heroic|Astralis|FURIA'
  };
  /* Des clubs et des pays de plus, pour le foot. Reconnus sous leur nom entier seulement, jamais à peu près ni par un de leurs mots (« Santa Clara » n'est pas
     Clara Burel, « Barcelona SC » n'est pas le FC Barcelone) : ils disent le sport, et gardent leur nom. */
  var LOIN = 'Leganés=cd leganes|Almería=ud almeria|Las Palmas=ud las palmas|Eibar=sd eibar|Huesca=sd huesca|Cadix=cadiz,cadiz cf|Albacete|FC Andorra|Castellón=cd castellon|Burgos=burgos cf|Mirandés=cd mirandes|Córdoba CF=cordoue|Cultural Leonesa|Ceuta=ad ceuta|CD Tenerife|Eldense|Racing Ferrol|Real Murcie=real murcia|' +
    'Barnsley|Blackpool|Bolton=bolton wanderers|Bradford City=bradford|Cardiff=cardiff city|Huddersfield=huddersfield town|Lincoln City|Peterborough=peterborough united|Reading|Rotherham=rotherham united|Stockport County=stockport|Wigan=wigan athletic|Wycombe=wycombe wanderers|Leyton Orient|Exeter City|Port Vale|Doncaster=doncaster rovers|Mansfield=mansfield town|Northampton Town|Burton Albion|Stevenage|AFC Wimbledon|Gillingham|Salford City|Notts County|Chesterfield|Walsall|Grimsby=grimsby town|Swindon=swindon town|Bristol Rovers|Crewe=crewe alexandra|Cambridge United|Cheltenham Town|Colchester=colchester united|Crawley Town|Fleetwood Town|Shrewsbury=shrewsbury town|Tranmere=tranmere rovers|Harrogate Town|Accrington=accrington stanley|MK Dons=milton keynes dons|Newport County|Oldham=oldham athletic|York City|' +
    'Cremonese|Frosinone|Monza=ac monza|Palerme=palermo|Bari=ssc bari|Empoli|Spezia=la spezia|Sampdoria=samp|Catanzaro|Modène=modena|Cesena|Reggiana|Salernitana|Brescia|Avellino|Pescara|Padoue=padova,calcio padova|Mantoue=mantova|Carrarese|Juve Stabia|Südtirol=fc sudtirol|Virtus Entella=entella|' +
    'Paderborn=sc paderborn,sc paderborn 07|Elversberg=sv elversberg|Heidenheim=fc heidenheim,heidenheim 1846,fc heidenheim 1846,1 fc heidenheim,1 fc heidenheim 1846|Nuremberg=nurnberg,fc nurnberg,1 fc nurnberg,fc nuremberg|FC Magdebourg=fc magdeburg,1 fc magdeburg|Arminia Bielefeld=bielefeld|Dynamo Dresde=dynamo dresden,dresde|Energie Cottbus=cottbus|1860 Munich=munich 1860,tsv 1860,tsv 1860 munich,tsv munich 1860,1860 munchen,tsv 1860 munchen|Hanovre=hannover,hannover 96,hanovre 96|Holstein Kiel|Kaiserslautern=fc kaiserslautern,1 fc kaiserslautern|Karlsruhe=karlsruher sc|Darmstadt=darmstadt 98,sv darmstadt 98|Greuther Fürth=furth,greuther fuerth,spvgg greuther furth|Eintracht Brunswick=eintracht braunschweig,brunswick,braunschweig|Bochum=vfl bochum,bochum 1848,vfl bochum 1848|Osnabrück=vfl osnabruck|Fortuna Düsseldorf=dusseldorf|Preussen Münster=preussen munster|Hansa Rostock|' +
    'Boulogne=us boulogne|Dijon FCO|Valenciennes=vafc|Châteauroux=la berrichonne,berrichonne de chateauroux|Niort=chamois niortais|Orléans=us orleans|FC Rouen|Quevilly-Rouen=quevilly rouen|Concarneau=us concarneau|Villefranche=villefranche beaujolais|Aubagne|Fleury=fleury 91|Nîmes Olympique|Sedan|Le Puy=le puy foot|Avranches|Versailles=fc versailles,versailles 78,fc versailles 78|OL Lyonnes=lyonnes|' +
    'Vitória Guimarães=guimaraes,vitoria de guimaraes,vitoria sc|Famalicão=fc famalicao|Boavista=boavista porto|Rio Ave|Gil Vicente|Moreirense|Arouca|Estoril Praia|Casa Pia|CD Nacional=nacional madeira,c d nacional|Santa Clara=cd santa clara|Tondela|Alverca|Estrela Amadora=estrela da amadora,estrela|Marítimo=cs maritimo|Académico Viseu=academico de viseu|Farense|Chaves=gd chaves|Torreense|' +
    'AZ Alkmaar=alkmaar|Twente=fc twente,twente enschede|Utrecht=fc utrecht|Heerenveen=sc heerenveen|Groningue=groningen,fc groningen|NEC Nimègue=nec nijmegen,nimegue|Sparta Rotterdam|Go Ahead Eagles|Heracles=heracles almelo|Fortuna Sittard|PEC Zwolle=zwolle|Excelsior Rotterdam=excelsior|NAC Breda=breda|FC Volendam=volendam|Telstar|Almere City|Cambuur=sc cambuur|De Graafschap|FC Den Bosch=den bosch|FC Dordrecht=dordrecht|FC Emmen=emmen|FC Eindhoven|Helmond Sport|MVV Maastricht=mvv|RKC Waalwijk=waalwijk|Roda JC=roda jc kerkrade|TOP Oss|VVV-Venlo=venlo|Vitesse Arnhem=vitesse arnhem|Willem II|ADO Den Haag=den haag|' +
    'Charleroi=sporting charleroi|Malines=mechelen,kv mechelen,fc malines|Westerlo=kvc westerlo|Saint-Trond=sint truiden,sint truidense,st trond|OH Louvain=oh leuven,oud heverlee louvain,oud heverlee leuven|Cercle Bruges=cercle brugge|Zulte Waregem|La Louvière=raal la louviere|Dender=fcv dender|Beerschot|Courtrai=kortrijk,kv kortrijk|Ostende=oostende,kv oostende|Eupen=as eupen|RWDM=rwdm brussels|' +
    'Trabzonspor|Istanbul Basaksehir=basaksehir|Samsunspor|Göztepe|Konyaspor|Antalyaspor|Kasimpasa|Rizespor=caykur rizespor|Alanyaspor|Gaziantep FK=gaziantep|Kayserispor|Eyüpspor|Gençlerbirligi|Kocaelispor|Sivasspor|Hatayspor|Adana Demirspor|Karagümrük=fatih karagumruk|' +
    'Heart of Midlothian=hearts|Hibernian=hibs|Aberdeen|Motherwell|Kilmarnock|St Mirren=saint mirren|Falkirk|Livingston|St Johnstone=saint johnstone|Ross County|Partick Thistle|Queen\'s Park|Raith Rovers|Ayr United|Dunfermline=dunfermline athletic|Greenock Morton|Inverness=inverness caledonian thistle|Arbroath|' +
    'Panathinaïkos|Aris Salonique=aris|OFI Crète=ofi crete|Volos|Atromitos|Asteras Tripolis|Levadiakos|Panetolikos|Servette=servette geneve|Lausanne-Sport=lausanne|FC Lugano|Lucerne=luzern,fc luzern|Saint-Gall=st gallen,fc st gallen,fc saint gall|FC Zurich|Grasshopper=grasshoppers,grasshopper zurich|Sion=fc sion|Winterthour=winterthur,fc winterthur|Thoune=thun,fc thun|Yverdon=yverdon sport|Sturm Graz=sk sturm graz|Rapid Vienne=rapid wien,rapid vienna|Austria Vienne=austria wien,austria vienna|LASK=lask linz|Wolfsberg=wolfsberger ac|' +
    'Midtjylland=fc midtjylland|Brøndby=brondby if|AGF Aarhus=agf,aarhus|Nordsjælland=fc nordsjaelland,nordsjaelland|Silkeborg|Viborg|Randers=randers fc|Odense=ob odense|AaB Aalborg=aalborg|Rosenborg|Molde|Viking=viking fk,viking stavanger|Brann=sk brann,brann bergen|Tromsø|Vålerenga|Lillestrøm|Fredrikstad|Sarpsborg=sarpsborg 08,sarpsborg fk|KFUM Oslo|HamKam=hamarkameratene|Kristiansund|Sandefjord|Aalesund|Haugesund|Strømsgodset|Malmö=malmo ff|AIK=aik solna,aik stockholm|Djurgården=djurgardens if|Hammarby=hammarby if|Häcken=bk hacken|IFK Göteborg=goteborg|Elfsborg=if elfsborg|Norrköping=ifk norrkoping|Mjällby=mjallby aif|IK Sirius|Kalmar FF=kalmar|Halmstad=halmstads bk|HJK Helsinki=hjk|KuPS|' +
    'Legia Varsovie=legia,legia warszawa,legia warsaw|Lech Poznan|Raków Czestochowa=rakow|Jagiellonia=jagiellonia bialystok|Pogon Szczecin|Górnik Zabrze|Widzew Lodz|Wisla Cracovie=wisla krakow|Viktoria Plzen=plzen|Banik Ostrava|Slovan Liberec|Jablonec|Sigma Olomouc|Slovan Bratislava|Spartak Trnava|Ferencváros|FCSB=steaua bucarest|CFR Cluj|Universitatea Craiova=craiova|Rapid Bucarest|Dinamo Bucarest|Ludogorets=ludogorets razgrad|Levski Sofia|CSKA Sofia|Dynamo Kiev=dynamo kyiv|Hajduk Split|HNK Rijeka=rijeka|Osijek|Vojvodina|Olimpija Ljubljana|NK Maribor=maribor|NK Celje=celje|Zrinjski Mostar|Borac Banja Luka|Sheriff Tiraspol|Qarabag=qarabag fk,karabakh|Kairat Almaty=kairat|Dinamo Minsk|BATE Borisov|Riga FC|Zalgiris Vilnius|Shamrock Rovers|Shelbourne|Linfield|Larne|The New Saints|Lincoln Red Imps|Maccabi Haïfa=maccabi haifa|Hapoel Beer-Sheva=beer sheva|Pafos=paphos,pafos fc|Omonia Nicosie=omonia,omonia nicosia|APOEL=apoel nicosie|AEK Larnaca|' +
    'LA Galaxy=los angeles galaxy,galaxy|LAFC=los angeles fc|Seattle Sounders=sounders,seattle sounders fc|Atlanta United=atlanta united fc|New York City FC=nycfc,new york city|New York Red Bulls=ny red bulls|Columbus Crew|FC Cincinnati|Philadelphia Union|Orlando City=orlando city sc|Portland Timbers=timbers|Austin FC|Houston Dynamo=houston dynamo fc|FC Dallas|Toronto FC|CF Montréal=impact montreal|Vancouver Whitecaps=whitecaps|Minnesota United=minnesota united fc|Nashville SC|Charlotte FC|Chicago Fire=chicago fire fc|D.C. United=dc united,washington dc united|New England Revolution|Real Salt Lake|San Jose Earthquakes|Sporting Kansas City=sporting kc|St. Louis City=st louis city sc|Colorado Rapids|San Diego FC|' +
    'Club América=cf america|Chivas Guadalajara=chivas,cd guadalajara,chivas de guadalajara|Cruz Azul|Tigres UANL=tigres|CF Monterrey=rayados|Pumas UNAM|Toluca|Club León=leon|Pachuca|Atlas Guadalajara|Necaxa|Puebla FC|Querétaro|Club Tijuana=xolos|FC Juárez|Mazatlán|Atlético San Luis|' +
    'Flamengo|Palmeiras|Botafogo|Fluminense|São Paulo FC|Corinthians|Santos=santos fc|Grêmio|Internacional Porto Alegre=internacional,inter porto alegre|Atlético Mineiro=atletico mg|Cruzeiro|Vasco da Gama=vasco|Bahia=ec bahia|Fortaleza|Athletico Paranaense=athletico pr,atletico paranaense|Red Bull Bragantino=bragantino|Vitória Bahia=ec vitoria|Ceará|Sport Recife|Juventude|Mirassol|Chapecoense|Coritiba|' +
    'River Plate|Boca Juniors=boca|Racing Club Avellaneda=racing avellaneda,racing club|Independiente Avellaneda=independiente|San Lorenzo|Estudiantes de La Plata=estudiantes la plata,estudiantes|Vélez Sarsfield=velez|Rosario Central|Newell\'s Old Boys=newell s,newells,newells old boys|Talleres de Córdoba=talleres cordoba,talleres|Lanús|Huracán|Argentinos Juniors|Defensa y Justicia|Belgrano|Banfield|Platense|Tigre|Gimnasia La Plata|Central Córdoba|Barracas Central|Godoy Cruz|Deportivo Riestra|Atlético Tucumán|' +
    'Peñarol|Nacional Montevideo|Colo-Colo=colo colo|Universidad de Chile|Universidad Católica|Olimpia Asuncion=club olimpia|Cerro Porteño|Atlético Nacional|Millonarios|Independiente Santa Fe|América de Cali|Junior Barranquilla=atletico junior|LDU Quito=liga de quito|Barcelona SC=barcelona guayaquil,barcelona sporting club|Emelec|Independiente del Valle|Alianza Lima|Universitario|Sporting Cristal|The Strongest|Caracas FC|' +
    'Al-Ahli Djeddah=al ahli,al ahli saudi|Al-Ettifaq|Al-Qadsiah=al qadisiyah,al qadsiyah|Al-Shabab|Al-Taawoun|Al-Fateh|Al-Fayha|Al-Khaleej|Al-Riyadh|Al-Hazem|Neom SC=neom|Al-Kholood|Al-Ain|Al-Sadd|Al-Duhail|Al-Wahda|Shabab Al-Ahli|Al-Gharafa|Al-Rayyan|Al-Wasl|Al-Jazira|' +
    'Al Ahly=al ahly le caire,al ahly cairo|Zamalek|Pyramids FC|Wydad Casablanca=wydad|Raja Casablanca=raja|RS Berkane=renaissance berkane|FAR Rabat=as far|Mamelodi Sundowns=sundowns|Orlando Pirates|Kaizer Chiefs|Espérance de Tunis=esperance tunis,esperance sportive de tunis,est tunis|Étoile du Sahel=etoile sportive du sahel|Club Africain|MC Alger|USM Alger|JS Kabylie=jsk|CR Belouizdad|ES Sétif|TP Mazembe=mazembe|Simba SC|Young Africans|ASEC Mimosas=asec|' +
    'Melbourne City=melbourne city fc|Melbourne Victory|Sydney FC|Western Sydney Wanderers|Adelaide United|Brisbane Roar|Perth Glory|Central Coast Mariners|Newcastle Jets|Wellington Phoenix|Auckland FC|Macarthur FC|Urawa Reds=urawa red diamonds|Kawasaki Frontale|Yokohama F. Marinos=yokohama marinos|Vissel Kobe|Gamba Osaka|Cerezo Osaka|Kashima Antlers|Sanfrecce Hiroshima|FC Tokyo|Tokyo Verdy=tokyo verdy 1969|Nagoya Grampus|Shimizu S-Pulse|Machida Zelvia|Kashiwa Reysol|Kyoto Sanga|Avispa Fukuoka|Ulsan HD=ulsan hyundai|Jeonbuk Hyundai Motors=jeonbuk|Pohang Steelers|FC Séoul|Shanghai Port=shanghai port fc|Shanghai Shenhua|Beijing Guoan|' +
    'Bulgarie|Irlande du Nord|Monténégro|Macédoine du Nord|Kosovo|Luxembourg|Chypre|Malte|Estonie|Biélorussie|Moldavie|Arménie|Azerbaïdjan|Kazakhstan|Israël|Îles Féroé|Andorre|Saint-Marin|Gibraltar|Liechtenstein|Chili|Pérou|Bolivie|Venezuela|Costa Rica|Panama|Jamaïque|Honduras|Haïti|Curaçao|Salvador|Guatemala|Iran|Irak|Jordanie|Émirats arabes unis|Ouzbékistan|Oman|Bahreïn|Koweït|Liban|Syrie|Palestine|Chine|Inde|Indonésie|Thaïlande|Vietnam|Malaisie|Angola|Bénin|Togo|Zambie|Zimbabwe|Mozambique|Madagascar|Comores|Mauritanie|Ouganda|Tanzanie|Kenya|Éthiopie|Rwanda|Libye|Botswana|Centrafrique|Tchad|Liberia|Sierra Leone|Gambie|' +
    'Canada|Qatar|Australie|Nouvelle-Zélande|Cuba|Russie|Lituanie|Lettonie|Philippines|Singapour|Hong Kong|Corée du Nord|Trinité-et-Tobago|République dominicaine|Nicaragua|Suriname|Porto Rico|Namibie|Malawi|Burundi|Lesotho|Eswatini|Érythrée|Djibouti|Somalie|' +
    'Kirghizistan|Tadjikistan|Turkménistan|Pakistan|Bangladesh|Népal|Cambodge|Tahiti|Nouvelle-Calédonie';
  // Ceux-là, on les joue d'abord au rugby : au foot seulement si l'adversaire le dit (« Australie - France », rugby ; « Australie - Égypte », foot).
  var PLUTOT_RUGBY = { 'australie': 1, 'nouvelle zelande': 1 };
  /* Joueurs de sports d'équipe : ils ne sont jamais un camp, mais « Mbappé buteur » dit le sport. */
  var JOUEURS = {
    'Football': 'Kylian Mbappé|Ousmane Dembélé|Erling Haaland|Harry Kane|Mohamed Salah=mo salah|Robert Lewandowski|Lamine Yamal|Raphinha|Vinícius Júnior=vinicius,vini,vini jr,vini junior|Jude Bellingham|Lautaro Martínez=lautaro|Viktor Gyökeres|Michael Olise|Bradley Barcola|Désiré Doué|Khvicha Kvaratskhelia=kvara|Gonçalo Ramos|' +
      'Mason Greenwood|Pierre-Emerick Aubameyang|Alexandre Lacazette|Jonathan David|Antoine Griezmann|Cristiano Ronaldo=cr7,ronaldo|Lionel Messi|Julián Álvarez|Cole Palmer|Bukayo Saka|Alexander Isak|Marcus Thuram|Randal Kolo Muani=kolo muani|Hugo Ekitike|Rayan Cherki|Folarin Balogun|Serhou Guirassy|Bruno Fernandes|Kevin De Bruyne|Florian Wirtz|Jamal Musiala|Phil Foden|Achraf Hakimi|Vitinha|Rodri|Pedri|' +
      'Moise Kean|Koné|Keane|Sadio Mané|Pedro Porro|Jhon Durán|Memphis Depay',
    'Basketball': 'Victor Wembanyama=wemby,wemba|LeBron James=lebron|Stephen Curry|Nikola Jokic|Luka Doncic|Giannis Antetokounmpo=giannis|Shai Gilgeous-Alexander=sga,shai|Jayson Tatum|Jaylen Brown|Kevin Durant|Anthony Edwards|Jalen Brunson|Rudy Gobert|Bilal Coulibaly|Zaccharie Risacher|Alexandre Sarr|Joel Embiid|Donovan Mitchell|Devin Booker|Damian Lillard|Tyrese Haliburton|Cade Cunningham|Karl-Anthony Towns|Anthony Davis|Ja Morant|Trae Young|James Harden|Jimmy Butler|Domantas Sabonis|Cooper Flagg|Paolo Banchero|Chet Holmgren|' +
      'Alperen Sengun|Evan Mobley|Darius Garland|Pascal Siakam|Bam Adebayo|Tyler Herro|Zion Williamson=zion|Brandon Ingram|Franz Wagner|Scottie Barnes|Jamal Murray|Kawhi Leonard=kawhi|Kyrie Irving=kyrie|Austin Reaves|Rui Hachimura|Desmond Bane|De\'Aaron Fox=fox|Stephon Castle|Amen Thompson|' +
      'Kristaps Porzingis|Derrick White|Payton Pritchard|Mikal Bridges|OG Anunoby|Julius Randle|Naz Reid|Nikola Vucevic|Josh Giddey|Zach LaVine|DeMar DeRozan=derozan|Deandre Ayton|Deni Avdija|Jalen Duren|Tobias Harris|Myles Turner|Trey Murphy|Michael Porter Jr=porter jr|Jaren Jackson Jr|' +
      'Lauri Markkanen|Dyson Daniels|Norman Powell|Jordan Poole|Guerschon Yabusele|Nolan Traoré|Nicolas Batum|Moussa Diabaté|Maxime Raynaud|Klay Thompson|Draymond Green|Mike James|Nadir Hifi|Sasha Vezenkov|Kendrick Nunn|' +
      'Tyrese Maxey|LaMelo Ball=lamelo|Jalen Green|Paul George|Reed|Boozer',
    'Rugby': 'Antoine Dupont|Louis Bielle-Biarrey|Damian Penaud|Thomas Ramos|Romain Ntamack|Grégory Alldritt|Matthieu Jalibert|Gaël Fickou|Peato Mauvaka|Ange Capuozzo|Juan Cruz Mallia',
    'Hockey': 'Connor McDavid|David Pastrnak|Auston Matthews|Nathan MacKinnon|Leon Draisaitl|Nikita Kucherov|Alexander Ovechkin|Sidney Crosby|Cale Makar|Artemi Panarin',
    'Football US': 'Patrick Mahomes|Josh Allen|Lamar Jackson|Travis Kelce|Saquon Barkley|Jalen Hurts|Joe Burrow|Justin Jefferson|Derrick Henry|Christian McCaffrey',
    'Baseball': 'Shohei Ohtani|Aaron Judge|Juan Soto|Mookie Betts',
    'eSport': 'ZywOo|donk|NiKo|m0NESY|apEX'
  };
  /* Ce que la dictée d'un téléphone écrit à la place d'un nom : « rude » pour Ruud, « Chviontek » pour Swiatek. Le nom, puis ce qu'on lit.
     Une étoile : aussi un mot courant (« signer un doublé »), pris pour ce nom seulement là où un nom est attendu (« signer bat Ruud »).
     À la fin, des surnoms que plusieurs équipes portent : « les Blues », c'est Chelsea face à Arsenal, Saint-Louis face à Boston. Ceux-là ne valent
     qu'au foot, et seulement si l'adversaire y joue ; un plus : même sans adversaire (« les Reds gagnent », Liverpool). */
  var ENTENDU = 'Jannik Sinner=si nerf,sineur,*signer,siner,sinneur,cinner,cineur,*sin heure,sine heure|Carlos Alcaraz=alcaras,al caraz,al karaz,al caras,alcazar,alcatraz,el caraz|Casper Ruud=*rude,roude,rud,*rut,roud|Novak Djokovic=djokovitch,jokovic,jokovitch,djocovitch,djocovic|' +
    'Alexander Zverev=zvereff,sverev,zverif,sverev|Daniil Medvedev=medvedeff,mede vedev|Stefanos Tsitsipas=sitsipas,citsipas,tsi tsi pas,titi pas,zitsipas,tsitsipasse|Holger Rune=roune,rounet,rouner,*runes|Arthur Fils=fisse,fiss,arthur fisse|Ugo Humbert=un bert,umbert,humber|Gael Monfils=*mon fils,montfils|' +
    'Alex de Minaur=*de mineur,demineur,de minor,deminor|Taylor Fritz=*frites,fritch|Ben Shelton=chelton|Hubert Hurkacz=hurkatch,urkatch,ourkatch|Jakub Mensik=menchik,menshik|Andrey Rublev=roublev,roubleff|Karen Khachanov=katchanov,kachanov|Denis Shapovalov=chapovalov|Alexander Bublik=boublik,bublique|' +
    'Frances Tiafoe=tiafo,tia faux,tiafeu|Felix Auger-Aliassime=oger aliassime,auger aliassim|Giovanni Mpetshi Perricard=petchi perricard,mpechi perricard,pechi perricard|Jack Draper=*drapeur,dreper|Lorenzo Musetti=muzetti,mousetti|' +
    'Iga Swiatek=chviontek,sviatek,sviontek,swiontek,chiontek,schwiontek,chwiatek,chviatek|Aryna Sabalenka=sabalanka,sabalinka,sa balenka,sa balanka|Coco Gauff=goff,gof,coco goff,coco gof,gauf|Elena Rybakina=ribakina|Qinwen Zheng=zeng|Jasmine Paolini=paulini|' +
    'LeBron James=le bron,le bron james,le brun james,lebronne|Nikola Jokic=jokitch,yokitch,yokic,djokitch|Luka Doncic=donchitch,dontchitch,donchic,dontchic,doncitch,don chic,donsic|Giannis Antetokounmpo=yannis,antetokoumpo,antetokounpo,antetokumpo|Victor Wembanyama=wembi,wemba nyama,wembanyana,wembayama,wembaniama|' +
    'Jayson Tatum=tatoum,tateum|Joel Embiid=embid,embide|Jalen Brunson=bronson|Stephen Curry=*curie,currie|Shai Gilgeous-Alexander=*chai,gilgeous|Ja Morant=jamorant|Alperen Sengun=shengun,chengun|Domantas Sabonis=sabonisse|Tyrese Haliburton=aliburton|' +
    'New York Knicks=nicks,*nix,niks,knix,*niques|Los Angeles Lakers=laker,lakeurs,lakeur|Boston Celtics=celtiques,celtique,seltics,seltic|Golden State Warriors=warrior,worriors,wariors,*guerriers|Milwaukee Bucks=bux,*bugs,*buck|Oklahoma City Thunder=sunder,thunders|San Antonio Spurs=spur,speurs|' +
    'Philadelphia 76ers=sixeurs,sixer|Denver Nuggets=nugget,nuguets|Los Angeles Clippers=clipper,clippeurs|Memphis Grizzlies=grizzly,grizzli|Miami Heat=miami hit|Orlando Magic=le magic,du magic,*magique|Utah Jazz=le jazz,du jazz|Sacramento Kings=les kings,des kings|Los Angeles Kings=les kings,des kings|' +
    'Kylian Mbappé=embappe,em bappe,m bappe,bappe,un bappe,mbappe|Erling Haaland=*holland,*aland,*allande|Ousmane Dembélé=dembouz|Lens=*lance,lans|Lille=lil,*l ile|Liverpool=+reds|Chelsea=blues|Tottenham=spurs|Southampton=saints|Crystal Palace=eagles|Strasbourg=racingmen|FC Barcelone=barsa,barka|Paris Saint-Germain=p s g|Marseille=o m|Bayern Munich=baillerne,bayer munich,bayer de munich|Juventus=la juve';
  // Des mots à la fois noms de club et mots courants, ou portés par trop d'équipes : jamais tout seuls.
  var FAIBLES = Object.create(null);
  ('real union racing sporting stade francais club olympique saint sainte san los new york city united state angeles jose louis red blue green golden great team town county derby athletic atletico inter milan ' +
    'manchester madrid milano belgrade prague tel aviv bay west east south north nord sud est ouest grand petit de la le les du des van von den der el al bin ben and the of rugby basket basketball football tennis ' +
    'sport sports star stars martin manuel gabriela hugues lennard junior wild magic heat jazz kings blues young boys real dame blanc rouge verts bleus bleu rose main tete pied but buts set sets jeu jeux point points match cote mise euro euros nul plus moins ' +
    'simple double combine live pari paris victoire vainqueur gagne gagner perd bat contre sur chez pour avec dans').split(' ').forEach(function (m) { FAIBLES[m] = 1; });

  // Ceux d'ici qui sont le surnom d'une équipe américaine (« wolves » : aussi Wolverhampton) : lus à côté d'un nom de leur ligue, « Sixers - Kings ».
  var A_COTE = { kings: ['Sacramento Kings', 'Los Angeles Kings'], magic: ['Orlando Magic'], jazz: ['Utah Jazz'], wolves: ['Minnesota Timberwolves'], wild: ['Minnesota Wild'], stars: ['Dallas Stars'], blues: ['St. Louis Blues'] };

  // Des noms de famille d'ici qui sont surtout des prénoms : « Paul Pogba » n'est pas Tommy Paul.
  var PRENOMS = Object.create(null);
  'paul martin thomas arthur james jordan michael daniel george simon victor alexis lucas hugo gabriel david mathieu nicolas oliver henry evan evans allen young kane jones smith john'.split(' ').forEach(function (m) { PRENOMS[m] = 1; });

  // D'autres qui ressemblent à une équipe : « amine gouiri » n'est pas Amiens, « marcel sabitzer » n'est pas Marseille. Seuls, rien ne change.
  var PRENOMS_CLUBS = Object.create(null);
  ('amine bastian bastien brent brett duke etienne florent florentin florin franck frank frantz georgi georgios georgy gerson giorgi hans jadon jason leny loic loum lyle malik marcel marcelo maxence ' +
    'raphael reiss rene romeo troy vernon').split(' ').forEach(function (m) { PRENOMS_CLUBS[m] = 1; });

  // Des surnoms que bien d'autres clubs portent, après leur ville (1 : « Sheffield United », « Orlando City ») ou devant (2 : « Real Murcie », « Inter Turku »).
  var COMMUNS = Object.create(null);
  'united city forest villa rangers'.split(' ').forEach(function (m) { COMMUNS[m] = 1; });
  'real racing sporting inter atletico deportivo standard maccabi hapoel virtus olimpia partizan'.split(' ').forEach(function (m) { COMMUNS[m] = 2; });

  function individuel(sport) { return BK.Sports.individuel(sport); }

  // ── Une personne, un nom entier ──
  /* Les petits mots d'un nom (« Micky van de Ven »), ce qui le suit parfois, et les mots de la phrase qui sont aussi un nom écrit avec sa majuscule (« Lan Mi », « Connie Ma », « Max Houkes »). */
  var PETIT = /^(?:de|da|do|dos|das|di|du|des|del|della|la|le|van|von|der|den|ter|ten|el|al)$/, SUITE = /^(?:jr|sr|junior|ii|iii|iv)$/, COURT = /^(?:max|min|ma|mi|tu|ce|on|en|son|hui|ait|sera|demi|marques|se|si|ne|sa|dix|bon|ton|va|ben|bin|kelly|[b-z])$/;
  // Un prénom familier : « Sascha Zverev » est bien Alexander Zverev ; « Jacopo Berrettini » n'est pas Matteo.
  var FAMILIERS = Object.create(null);
  ('sascha sasha sacha=alexander alexandre aleksandr aliaksandr alexandra aliaksandra|carlitos=carlos|charly charlie=carlos charles|nole=novak|rafa=rafael raphael|kiki=kristina christina|dasha=daria|nastya nastia=anastasia|masha=maria|vika vicky=victoria viktoria|sveta=svetlana|' +
    'katya katia=ekaterina|sonya sonia=sofia sofya|misha mischa=mikhail|dima=dmitry dmitri|stan=stanislas|tom tommy=thomas tomas|matt matty=matthew matteo mattia|lolo=lorenzo|richie rich=richard|benny=ben benjamin|jim jimmy=james|joe joey=joseph|bill billy will willy=william|bob bobby=robert|' +
    'mike mikey=michael mikael|danny dani=daniel daniil|dave=david|nick=nicholas nicolas nikola|nico niko=nicolas nicola nikola|tony toni=antonio anthony|andy=andrew andreas andre|drew=andrew|eddy eddie=edward edouard|liz lizzie=elizabeth|kate katie kathy=katherine katerina catherine|' +
    'pepe=jose|paco=francisco|nacho=ignacio|quique=enrique|beto=roberto|' +
    // Ce que la dictée écrit à la française.
    'once=ons|tyler=taylor|gaspard=casper|alexis=alexei alexey aleksei|barbara=varvara barbora|cori=coco|catherine=katerina ekaterina katarina|caroline=karolina carolina|veronique=veronika|andre=andrey andrei andreas|jean=joao jan juan|daniel=daniil|stephane=stefanos|' +
    'etienne=stefanos|olga=holger|magali=magdalena|helene=elena jelena|irene=irina|elise=elina|dominique=dominik').split('|').forEach(function (l) { var p = l.split('='); p[0].split(' ').forEach(function (d) { FAMILIERS[d] = p[1].split(' '); }); });
  /** Medvedeva n'est pas Medvedev, ni Danilova Danilovic : la fin d'un nom slave dit de qui on parle. */
  function autreFin(a, b) {
    function fin(m) { return /[oe]v[ai]?(?:ya|ia)$/.test(m) ? 4 : /[oe]va$/.test(m) ? 2 : /[oe]v(?:ic|ich|itch|its|icz)$/.test(m) ? 3 : /[oe](?:v|ff?)$/.test(m) ? 1 : 0; }
    var x = fin(a), y = fin(b);
    return x > 0 && y > 0 && x !== y;
  }
  /** Deux écritures d'un même mot d'un nom : égal, abrégé, mal tapé, mal entendu, ou le prénom familier. */
  function memeMot(r, k) {
    var n = Math.min(r.length, k.length), max = n >= 8 ? 2 : n >= 5 ? 1 : 0;
    return r === k || autreFin(r, k) ? r === k : (n >= 3 && (r.indexOf(k) === 0 || k.indexOf(r) === 0)) || ((r.length === 1 || k.length === 1) && k[0] === r[0]) || (max > 0 && ecart(r, k, max) <= max) || (n >= 4 && son(r).length > 2 && son(r) === son(k)) ||
      (FAMILIERS[r] || []).indexOf(k) !== -1 || (FAMILIERS[k] || []).indexOf(r) !== -1;
  }
  /** Un prénom dit ou écrit à peu près : « Yanick » pour Jannik, « Irina » pour Aryna, « Hugo » pour Ugo. */
  function memePrenom(r, k) {
    var a = son(r), b = son(k);
    return memeMot(r, k) || (Math.min(r.length, k.length) > 2 && (ecart(r, k, 1) <= 1 || (Math.min(a.length, b.length) > 2 && ecart(a, b, 1) <= 1)));
  }
  /** Le prénom à lire largement, ou '' : bien des gens s'appellent Wang, Xiyu n'est pas Xinyu. m : les mots du nom. */
  function prenomLarge(m) { return m.length > 1 && !m.slice(1).some(function (w) { return DABORD[w] || PRENOMS[w]; }) ? m[0] : ''; }
  /** Ce mot est-il le prénom de cette personne ? */
  function sonPrenom(r, nom) { var m = U.normName(nom).split(' '); return m.length > 1 && (memeMot(r, m[0]) || (!!prenomLarge(m) && memePrenom(r, m[0]))); }
  /** Chacun de ces mots est-il un de ceux qui restent, K, chacun une fois ? p : celui qui se lit largement, le prénom. */
  function concorde(mots, K, p) {
    K = K.slice();
    return mots.every(function (r) {
      if (PETIT.test(r) || SUITE.test(r)) return true;
      for (var i = 0; i < K.length; i++) if (memeMot(r, K[i]) || (p && K[i] === p && memePrenom(r, p))) { K.splice(i, 1); return true; }
      return false;
    });
  }
  /** Les mots de ce nom écrit sont-ils tous ceux de cette personne ? « Alex Sarr » : Alexandre Sarr ; « Zach Collins » n'est pas Zach LaVine. */
  function memePersonne(nom, mots) { var m = U.normName(nom).split(' '); return concorde(mots, m, prenomLarge(m)); }

  /** Les mots écrits sont-ils tous ceux de ce club ? « Atletico Balboa » n'est pas l'Athletic Bilbao, même à deux lettres près. */
  function memeClub(x, mots) { return [x.nom].concat(x.alias || []).some(function (n) { return concorde(mots, U.normName(n).split(' ')); }); }

  // Ce qui précède parfois un nom en tête de phrase, et n'en est pas un : « tips Sinner », « surprise Lyon ».
  var PAS_UN_NOM = Object.create(null);
  ('tips tip tipster prono pronos pronostic pronostics safe safety sur sure surete solide solides banker bankers bank fun fiable valeur valeurs surebet single singles simples favori favorite favoris favorites outsider outsiders underdog surprise surprises cotee offert offerte boost boosts booste boostee ' +
    'bonus promo gros grosse enorme folie folies dinguerie banger bombe pepite coup coups janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre weekend week soiree journee semaine direct replay facile easy allez vamos forza go let lets yes yep ouais nan non okay hello hey cc slt bjr svp stp ' +
    'note noter notes ajoute ajouter rajoute enregistre enregistrer inscrire inscris inscrit pariez tente tenter essaie essayer essaye teste tester test valide valider confirme choisis choix selection selections numero num affiche duel finale seizieme seiziemes poule groupe phase playoff playoffs barrage barrages amical amicaux ' +
    'ensuite enfin sinon pareil idem code bref alors donc voila banco all tout pourvu esperons hate vas normalement logiquement clairement franchement forcement evidemment').split(' ').forEach(function (m) { PAS_UN_NOM[m] = 1; });
  // Un nom connu d'ici qui est surtout un prénom, ou un nom de famille qui se dit d'abord : suivi d'un inconnu, c'est quelqu'un d'autre (« Maria Sholokhova », « Charlotte Pikkaart », « Wang Yafan »).
  var DABORD = Object.create(null);
  ('maria charlotte carolina chelsea preston dallas austin orlando milan santiago florence paris phoenix brooklyn houston denver memphis savannah sydney adelaide victoria sofia madison marcos cruz xavier leon noel marin everton jordan jackson tyler lincoln kelly scarlett kim lee wang zhang zheng li lin chen liu sun wu zhu yuan ' +
    'park choi jung yang zhao huang xu guo gao han bai hu ma').split(' ').forEach(function (m) { DABORD[m] = 1; });
  // Un tournoi qui est aussi un prénom ou un nom de famille (« Santiago Luna », « Rio Noguchi », « Lauren Davis »).
  var LIEU_ET_NOM = /^(?:santiago|austin|adelaide|dallas|houston|davis|washington|rio)$/;
  // Ce qui finit le nom d'un club, après sa ville : « Melbourne Victory », « Queen's Park ».
  var FIN_DE_CLUB = /^(?:city|united|town|rovers|wanderers|athletic|albion|county|victory|park|verdy|roar|glory|phoenix|jets|hotspur|palace|villa|forest|rangers|dynamo|galaxy|orient|argyle|thistle|lionesses|spirit|thorns|reign|dash|pride|stars|pirates|chiefs|sharks|bulls|lions|reds|rebels|tigers|saints|warriors|eagles|falcons|bears|knights|grampus|universidad|university)$/;
  // Une ville dont le club de rugby ou de hockey porte aussi le surnom d'une équipe américaine : « Glasgow Warriors », « Newcastle Falcons ».
  var VILLE_ET_SURNOM = /^(?:northampton|newcastle|glasgow|exeter|sale|bristol|leicester|cardiff|gloucester|worcester|bath|nottingham|sheffield|belfast|manchester|coventry|leeds|hull|wigan|huddersfield|warrington|bradford|london|londres|edinburgh|edimbourg|doncaster|salford|ulster|munster|leinster|brisbane|melbourne|sydney|canberra|perth|auckland|wellington|hamburg|berlin)$/;
  /** « lyon féminines », « jong ajax », « france u21 » : tapés sans majuscules, affichés avec. */
  function enCapitales(s) {
    return s !== s.toLowerCase() ? s : s.replace(/(^|[\s.'’-])([a-zà-ÿ])/g, function (m, a, b, k) { return k && /^(?:f[ée]minin|femmes?\b|dames\b|espoirs?\b|(?:de|du|des|la|le|les|d)(?![a-zà-ÿ]))/.test(s.slice(k + a.length)) ? m : a + b.toUpperCase(); })
      .replace(/(^|\s)(?:a?fc|cfc|cf|fk|sc|ac|as|rc|us|cd|ud|sd|bk|sk|sv|ssc|ogc|psv)(?=\s|$)/gi, function (m) { return m.toUpperCase(); });
  }
  // Ni un nom ni un pari : la cote et la mise, qui restent autour.
  var RIEN_DIT = /^(?:[\s.,;:!?€@()]|(?:a|cotes?|cotee|odds|mise|pour|de)\b|\d+\.\d+(?![\d+]))*$/;
  // Un nom que plusieurs clubs se partagent : le mot d'après dit lequel.
  var PARTAGE = /^(?:independiente|talleres|nacional|racing|estudiantes|universidad|universitario|guarani|america|olimpia|al (?:ahli|ahly|ittihad|nassr|hilal|shabab|wahda))$/;
  // Ce qui suit le nom de celui qui joue.
  var VERBE = /^(?:bat|battent|battra|battront|gagne|gagnent|gagnera|contre|affronte|affrontent|affrontera|perd|recoit|domine|elimine|remporte|vainqueur)$/;
  // Ce qui commence le nom d'un club, avant sa ville : « FC Tokyo », « Inter Miami ».
  var TETE_DE_CLUB = /^(?:fc|afc|cf|sc|ac|as|rc|us|sv|fk|sk|bk|bc|cd|ud|sd|ssc|aj|ogc|losc|vfl|vfb|rb|club|stade|olympique|deportivo|atletico|athletic|real|racing|sporting|inter|union|dynamo|dinamo|hapoel|maccabi|partizan|spartak|lokomotiv|cska|independiente|nacional|universidad|estudiantes|girondins)$/;
  // Les mots qui opposent deux camps, et ce qui se compte pour un joueur de club.
  var DUEL = /\b(?:contre|face aux?|face a|devant|vs|versus|bat(?:s|tent|tra|tront|tre|tu|tue)?|affront(?:e|ent|era)|recoit|recevra|rencontre(?:nt|ra)?|(?:domine|elimine|ecrase)(?:nt|ra|r)?|sort(?:ira)?(?! (?:en|au|aux|des|du|de)\b)|s'incline(?:ra)?)\b/;
  var COMPTE = /\b(?:buteurs?|marqueurs?|passeurs?|marque(?:nt|ra|ront)?|inscri[a-z]*|tirs?|cartons?|rebonds?|passes?|assists?|essais?|touchdowns?|yards?|paniers?|plaquages?|home ?runs?|strike ?outs?|kills?|double[- ]double|triple[- ]double)\b|\b0\.5 buts?\b|(?:^|[^\d.])(?:\d|[1-3]\d|4[0-5])(?:\.5)? ?\+? ?(?:points?|pts)\b/;
  // Un seul camp : « gagne », pas « gagnent ».
  var PLURIEL = /\b(?:gagnent|gagneront|gagnants|gagnantes|vainqueurs|victoires|perdent|passent)\b/;

  /**
   * Comment un nom se prononce, à peu près : « Ruud » et « roud », « Zverev »
   * et « zvereff », « Van Assche » et « vanache » donnent la même clé.
   */
  function son(s) {
    return U.normName(s).replace(/ /g, '')
      .replace(/ph/g, 'f').replace(/tsch|tch|sch|ch|sh|cz/g, 'S').replace(/gu(?=[ei])/g, 'g')
      .replace(/qu|ck|k|q|c(?![eiy])/g, 'k').replace(/[cz]|ss/g, 's').replace(/x/g, 'ks')
      .replace(/eau|au|ow$/g, 'o').replace(/ou|oo|w/g, 'u').replace(/ai|ei|ay|ey/g, 'e').replace(/ie|ee|y/g, 'i')
      .replace(/dj|j/g, 'j').replace(/h/g, '').replace(/v(?![a-z])/g, 'f').replace(/(.)\1+/g, '$1').replace(/[estdxp]+$/, '');
  }
  /** Nombre de lettres à changer d'un mot à l'autre ; au-delà de max, max + 1. */
  function ecart(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var av = null, p = [], i, j;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      var c = [i], mini = i;
      for (j = 1; j <= b.length; j++) {
        c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        // Deux lettres échangées (« Sinenr ») : une seule faute.
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], av[j - 2] + 1);
        if (c[j] < mini) mini = c[j];
      }
      if (mini > max) return max + 1;
      av = p; p = c;
    }
    return p[b.length];
  }

  /** Les façons de dire un nom : en entier, sans le prénom, un de ses mots. */
  function parties(nom) {
    var m = U.normName(nom).split(' ');
    return [m.join('')].concat(m.length > 1 ? [m.slice(1).join('')] : [], m.filter(function (w) { return w.length >= 4 && !FAIBLES[w]; }));
  }
  /**
   * Sans doute possible : ça s'entend pareil (« roud » pour Ruud), ce n'est pas
   * fini d'écrire (« djok »), ou c'est une faute de frappe (« sinenr »). « Muller »
   * pour Miller n'en est pas une : ce peut être quelqu'un d'autre.
   */
  function pareil(dit, nom) {
    var d = U.normName(dit).replace(/ /g, ''), k = son(d), echange = d.split('').sort().join('');
    return !!d && parties(nom).some(function (p) {
      var q = son(p);
      return p.indexOf(d) === 0 || (k.length > 1 && q === k) || (ecart(d, p, 1) <= 1 && (d.length > 6 || p.split('').sort().join('') === echange)) || (Math.min(k.length, q.length) > 5 && ecart(k, q, 1) <= 1);
    });
  }
  /** Mal entendu ou mal écrit, mais plausible quand on sait déjà qui on attend : « rosier » pour Rossi. */
  function plausible(dit, nom) {
    var d = U.normName(dit).replace(/ /g, ''), k = son(d);
    return pareil(dit, nom) || parties(nom).some(function (p) {
      var q = son(p), n = Math.min(k.length, q.length);
      return n >= 3 && k[0] === q[0] && (ecart(k, q, 2) <= (n >= 5 ? 2 : 1) || ecart(d, p, 2) <= (Math.min(d.length, p.length) >= 6 ? 2 : 1));
    });
  }

  // Les ligues américaines : leurs équipes ne jouent qu'entre elles, deux noms suffisent à dire la compétition (la NBA : les trente premiers de la liste).
  var LIGUES = { 'Basketball': ['NBA', 30], 'Hockey': ['NHL', 32], 'Football US': ['NFL', 32], 'Baseball': ['MLB', 30] };
  var PUBLICS = null;
  function publics() {
    if (PUBLICS) return PUBLICS;
    var pays = false;
    PUBLICS = [];
    [[CAMPS, 'camp'], [JOUEURS, 'joueur']].forEach(function (x) {
      Object.keys(x[0]).forEach(function (sport) {
        var g = x[1] === 'camp' && LIGUES[sport];
        x[0][sport].split('|').forEach(function (l, i) {
          var p = l.split('='), q = { nom: p[0], sport: sport, genre: x[1], rang: 2, alias: p[1] ? p[1].split(',') : [] };
          if (g && i < g[1]) q.ligue = g[0];
          // Les pays ferment la liste du foot.
          if (sport === 'Football' && x[1] === 'camp' && (pays = pays || p[0] === 'France')) q.pays = true;
          if (/^(?:Samoa|Tonga)$/.test(p[0])) q.loin = true;                                      // jamais à peu près : Zamora, Tonya
          PUBLICS.push(q);
        });
      });
    });
    pays = false;
    LOIN.split('|').forEach(function (l) { var p = l.split('='); pays = pays || p[0] === 'Bulgarie'; PUBLICS.push({ nom: p[0], sport: 'Football', genre: 'camp', rang: 2, alias: p[1] ? p[1].split(',') : [], loin: true, pays: pays }); });
    return PUBLICS;
  }

  // L'Eurocoupe, comme l'écrivent les tickets et les résultats : ces noms servent à retrouver un match, pas à lire une phrase (« Rome », « Cluj », « Trento » sont d'abord d'un autre sport).
  var ECRITURES = { 'Basketball': 'BOSNA BH Telecom Sarajevo=bosna sarajevo,kk bosna,bc bosna|Baglietto Derthona Tortona=derthona basket,derthona tortona,bertram derthona tortona,bertram derthona,bertram tortona|Bahcesehir College Istanbul=bahcesehir koleji,bahcesehir college|' +
    'Dolomiti Energia Trento=aquila trento,aquila basket trento,aquila basket,dolomiti energia trentino|Kids&Us Manresa=baxi manresa,basquet manresa|La Laguna Tenerife=canarias tenerife,lenovo tenerife,iberostar tenerife,cb canarias|Lietkabelis Panevezys=bc lietkabelis|Maxima Roma=maxima rome|' +
    'Roma Basketball=roma basket,rome basket,rome basketball|Recoletas Salud San Pablo Burgos=cb san pablo burgos|Skyliners Frankfurt=fraport skyliners,fraport skyliners frankfurt|U-BT Cluj-Napoca=universitatea cluj,u banca transilvania cluj' };

  var CONNUS = null;
  /** « TOR Raptors », « PHX Suns », « GS Warriors » : la ville en deux à quatre lettres devant le surnom, comme sur un tableau de score
   *  américain. Les lettres se suivent dans le nom du club, la première commence les deux : « NY Giants » et « SF Giants » restent deux équipes. */
  var EN_LIGUE = null, VILLES = { jax: 'jac', nola: 'no', philly: 'phi' };
  function parSigle(t) {
    var m = /^([A-Z]{2,4}) +([^ ].*)$/.exec(String(t || '').trim());
    if (!m) return [];
    if (!EN_LIGUE) EN_LIGUE = publics().filter(function (q) { return q.ligue; }).map(function (q) { return { q: q, n: U.normName(q.nom) }; });
    var s = m[1].toLowerCase(), fin = ' ' + U.normName(m[2]);
    s = VILLES[s] || s;
    return EN_LIGUE.filter(function (x) {
      if (x.n.charAt(0) !== s.charAt(0) || x.n.slice(-fin.length) !== fin) return false;
      for (var i = 0, j = 0; i < x.n.length && j < s.length; i++) if (x.n.charAt(i) === s.charAt(j)) j++;
      return j === s.length;
    }).map(function (x) { return x.q; });
  }
  /** Le joueur que tout le monde comprend (« Embiid », « J. Embiid », « SGA »), s'il n'y en a qu'un dans ce sport ; sinon null. */
  function joueurConnu(nom, sport) {
    function ceux(t) { return connus(t).filter(function (x) { return x.genre === 'joueur' && x.sport === sport; }); }
    var mots = BK.Markets.motsNom, l = ceux(nom), m = mots(nom);
    if (!l.length && m.length > 1 && m[0].length === 1) l = ceux(m.slice(1).join(' ')).filter(function (x) { return mots(x.nom)[0].charAt(0) === m[0]; });
    return l.length === 1 ? l[0] : null;
  }
  /** Les noms publics qui s'écrivent exactement ainsi : nom, surnom, ou nom de famille d'un joueur ; ou la ville en sigle et le surnom. */
  function connus(t) {
    if (!CONNUS) {
      CONNUS = Object.create(null);
      publics().forEach(function (q) {
        var n = U.normName(q.nom), l = [n].concat(q.alias.map(U.normName));
        if (q.genre === 'joueur' || individuel(q.sport)) l.push(n.split(' ').slice(1).join(' '));
        l.forEach(function (k) { if (k) (CONNUS[k] || (CONNUS[k] = [])).push(q); });
      });
      Object.keys(ECRITURES).forEach(function (sport) {
        ECRITURES[sport].split('|').forEach(function (l) {
          var p = l.split('='), q = { nom: p[0], sport: sport, genre: 'camp', rang: 3, alias: p[1].split(',') };
          [p[0]].concat(q.alias).map(U.normName).forEach(function (k) { (CONNUS[k] || (CONNUS[k] = [])).push(q); });
        });
      });
    }
    return CONNUS[U.normName(t)] || parSigle(t);
  }
  /** « Los Angeles Lakers - Boston Celtics » → 'NBA' : la ligue américaine où les deux jouent, ou null. */
  function ligue(ev) {
    var c = BK.Sports.sides(ev), l = c && c.map(function (n) { return connus(n).map(function (q) { return q.ligue; }).filter(Boolean); });
    return l ? l[0].filter(function (x) { return l[1].indexOf(x) !== -1; })[0] || null : null;
  }
  /** Un trait d'union dans un nom (« Saint-Étienne », « Auger-Aliassime », « Paris-SG »), et pas entre deux camps (« PSG-OM », « Inter-Milan ») ? */
  function compose(t) {
    var p = String(t).split('-');
    if (p.length === 2 && /(?:^| )(?:saint|sainte|st|ste|al|el)$/.test(U.normName(p[0]))) return true;
    if (!connus(t).length) return false;
    // « Inter-Milan », « Lazio-Rome » : chaque moitié est aussi un club, c'est le derby.
    return p.length > 2 || !connus(p[0]).some(function (a) { return connus(p[1]).some(function (b) { return a !== b && a.sport === b.sport; }); });
  }

  /**
   * Range des noms pour les retrouver. sources : [{nom, sport, genre: 'camp' |
   * 'joueur', rang, match?, camp?: 'A' | 'B'}]. Les noms publics s'ajoutent
   * toujours. Renvoie {reperer(textePlat)}.
   */
  function index(sources) {
    var cles = Object.create(null), flous = [], vus = Object.create(null);
    /** poids : 3 = le nom, un surnom connu ou le nom de famille ; 1 = un mot du nom (« Madrid »). */
    function pose(cle, x, poids, prenom) {
      if (!cle || cle.length < 2) return;
      var l = cles[cle] || (cles[cle] = []);
      var deja = l.filter(function (y) { return y.x === x; })[0];
      if (!deja) l.push({ x: x, poids: poids }); else if (poids > deja.poids) deja.poids = poids;
      if (cle.length >= 4 && poids === 3 && !x.loin && !vus[cle]) { vus[cle] = 1; flous.push({ cle: cle, son: son(cle), prenom: !!prenom }); }
    }
    var dit = Object.create(null), courant = Object.create(null);
    ENTENDU.split('|').forEach(function (l) { var p = l.split('='); dit[U.normName(p[0])] = p[1].split(','); });
    (sources || []).concat(publics()).forEach(function (x) {
      var n = U.normName(x.nom), m = n.split(' ');
      if (!n) return;
      pose(n, x, x.loin && PLUTOT_RUGBY[n] ? 2 : 3, m.length > 1 && (x.genre === 'joueur' || individuel(x.sport)));
      (x.alias || []).forEach(function (a) { pose(U.normName(a), x, 3); });
      if (n === 'canada') pose('canadiens', x, 2);                                            // « les Canadiens battent les Américains » ; seuls, ceux de Montréal
      if (x.loin) return;
      (dit[n] || []).forEach(function (a) { if (a.charAt(0) === '*') courant[a.slice(1)] = 1; if (x.sport === 'Football' || !/^\+?(?:reds|blues|spurs|saints|eagles|racingmen)$/.test(a)) pose(a.replace(/^[*+]/, ''), x, a.charAt(0) === '+' ? 3 : 2); });
      if (x.genre === 'joueur' || individuel(x.sport)) {
        var fam = m.length > 1 ? m.slice(1) : m;
        if (m.length > 1 && m[0].length > 1) pose(m.slice(1).concat(m[0]).join(' '), x, 3, true);     // « Sinner Jannik »
        // « Pablo Carreno », « Alejandro Fokina », « Botic Zandschulp » : un seul de ses noms, après son prénom.
        if (m.length > 2 && m[0].length > 2) fam.forEach(function (w) { if (w.length >= 4 && !FAIBLES[w] && !DABORD[w] && !PRENOMS[w]) pose(m[0] + ' ' + w, x, 3, true); });
        if ((fam.join('').length > 2 || m.length === 1) && fam[0] !== 'junior') pose(fam.join(' '), x, 3);
        if (fam.length > 1) {
          pose(fam.join(''), x, 3);
          fam.forEach(function (w) { if (w.length >= 4 && !FAIBLES[w]) pose(w, x, 2); });
        }
      } else {
        var long = BK.Prog && BK.Prog.surnom ? BK.Prog.surnom(n) : n;
        if (long !== n) pose(long, x, 3);
        m.forEach(function (w) { if (w.length >= 3 && !FAIBLES[w]) pose(w, x, 1); });
      }
    });

    function exact(mots) {
      var s = mots.join(' '), c = cles[s];
      if (!c && BK.Prog && BK.Prog.surnom && BK.Prog.surnom(s) !== s) c = cles[BK.Prog.surnom(s)];
      if (!c && mots.length > 1 && s.length > 5) c = cles[mots.join('')];                    // « mon fils » → Monfils
      return c || null;
    }
    /**
     * Un mot tapé de travers, abrégé ou mal entendu : le seul nom qui lui
     * ressemble, ou null. sport : celui de l'adversaire, quand il est connu ;
     * on cherche alors seulement un camp de ce sport, et on peut être plus large
     * (« Sinner bat Rud », « Marseille - Lion »).
     */
    function approchant(mots, sport) {
      var s = mots.join(''), k = son(s), best = null, note = 99, egal = false;
      function bon(l) { return !sport ? l : l.filter(function (y) { return y.x.sport === sport && y.x.genre === 'camp'; }); }
      if (s.length < (sport ? 3 : 4) || mots.some(function (m) { return /\d/.test(m); })) return null;
      flous.forEach(function (f) {
        if (sport && !bon(cles[f.cle]).length) return;
        var cle = f.cle.replace(/ /g, ''), v = 99;
        if (mots.length === 1 && s.length >= 4 && cle.indexOf(s) === 0) v = 0.5;                     // « djok… » : pas fini de taper
        // « Ivanovic » n'est pas Iva Jovic : un mot seul ne dit pas un prénom et un nom.
        else if (f.prenom && mots.length === 1) v = s === cle ? 0 : 99;
        else if (s[0] === cle[0] || k[0] === f.son[0]) {
          // Deux lettres de travers, dans un nom assez long : « Leganés » n'est pas Le Mans, ni « Almería » l'Algérie.
          var court = Math.min(s.length, cle.length), loin = Math.abs(s.length - cle.length), max = s.length >= (sport ? 6 : 8) && court > 5 && court + loin > 7 ? 2 : 1, d = ecart(s, cle, max);
          if (d <= max) v = d;
          if (v >= 1 && k.length > (sport ? 1 : 2) && f.son.length > (sport ? 1 : 2)) {
            var e = ecart(k, f.son, k.length >= 6 ? 1 : 0);
            if (e === 0 && loin < (court > 6 ? 5 : 3)) v = Math.min(v, 0.8); else if (e === 1 && k.length >= 6) v = Math.min(v, 1.6);
          }
          if (v > 0 && v < 99 && autreFin(s, cle)) v = 99;
        }
        if (v < note) { note = v; best = f.cle; egal = false; }
        else if (v === note && v < 99) egal = egal || !memes(bon(cles[f.cle]), bon(cles[best]));
      });
      return best && note < 99 && !egal ? { l: bon(cles[best]), note: note, cle: best } : null;
    }
    /** Deux clés qui mènent aux mêmes noms (« fritz » et « taylor fritz »). */
    function memes(a, b) { return a.some(function (x) { return b.some(function (y) { return y.x === x.x || U.normName(y.x.nom) === U.normName(x.x.nom); }); }); }

    /**
     * Les noms d'un texte à plat (minuscules, sans accents), avec leur place :
     * [{i, j, l: [{x, poids}], flou}]. arret(mot) : mots qui ne sont pas des noms.
     * ecrit : le même texte, avec ses majuscules.
     */
    /**
     * La phrase entière d'abord : un nom inconnu qu'on y voit d'un bloc (« Jacopo Berrettini ») l'est aussi dans chacun de ses morceaux, et aucun autre
     * (« PSG - OM Gouiri », coupé de « … , Nadir et Greenwood buteurs »). plus : ce que l'écran a demandé, à côté de la phrase. Sans texte : on oublie.
     */
    var permis = null, vus = null;
    function cadre(texte, arret, ecrit, plus) {
      var deja = plus && permis || {};
      permis = null;
      if (!ecrit) return;
      vus = Object.create(null);
      Object.keys(deja).forEach(function (c) { vus[c] = true; });
      try { reperer(texte, arret, ecrit); permis = vus; } finally { vus = null; }
    }
    function reperer(texte, arret, ecrit) {
      var W = [], re = /[a-z0-9]+/g, m, out = [], pris = [];
      // « Nordsjælland », « Preußen » : une lettre qui en vaut deux, comme dans les noms de la liste.
      while ((m = re.exec(texte))) W.push({ m: ecrit && /[ßæœþ]/i.test(ecrit.slice(m.index, m.index + m[0].length)) ? U.normName(ecrit.slice(m.index, m.index + m[0].length)) : m[0], i: m.index, j: m.index + m[0].length });
      /** Les n mots à partir de a se suivent-ils (pas de virgule, de tiret entouré d'espaces, de trou) ? */
      function suite(a, n) {
        if (a + n > W.length) return false;
        for (var k = a; k < a + n - 1; k++) if (!/^(?: ?['’.&\/-]? ?| |\.-)$/.test(texte.slice(W[k].j, W[k + 1].i)) || / [-\/] /.test(texte.slice(W[k].j, W[k + 1].i))) return false;
        return true;
      }
      function mots(a, n) { return W.slice(a, a + n).map(function (w) { return w.m; }); }
      function garde(a, n, l, flou) {
        for (var k = a; k < a + n; k++) pris[k] = true;
        out.push({ i: W[a].i, j: W[a + n - 1].j, l: l, flou: !!flou });
      }
      /** Les mots d'un club à part, que la liste ne connaît pas : « Sheffield United » n'est pas Manchester United, « Atlanta United » pas les Hawks. */
      var aPart = [];
      function club(a) {
        var c = COMMUNS[W[a].m], k = c === 1 ? a - 1 : a + 1, d = Math.min(a, k), y = W[k], i, n;
        if (!c || !y || !suite(d, 2) || !capitale(a) || !capitale(k) || arret(y.m) || /\d/.test(y.m)) return;
        // « Man City », « Aston Villa », « Oklahoma City Thunder » : un nom de la liste.
        for (n = 2; n <= 5; n++) for (i = Math.max(0, d + 2 - n); i <= d && i + n <= W.length; i++) if (suite(i, n) && exact(mots(i, n))) return;
        // « Arsenal City », « Real Barça » : deux clubs, un match. « Real Valverde buteur », « Inter Barella marque » : l'équipe et son joueur.
        if (cles[y.m] && cles[y.m].some(function (u) { return cles[W[a].m].some(function (v) { return v.x.sport === u.x.sport; }); })) return;
        if ((c === 1 ? /\b(?:buteurs?|marqueurs?|passeurs?)\b/ : /\b(?:buteurs?|marqueurs?|passeurs?|marque(?:nt|ra|ront)?|tirs?|cartons?)\b/).test(texte.slice(W[d + 1].j).split(/[,;:]| [-\/] | (?:contre|vs|et|ou) /)[0])) return;
        aPart[a] = aPart[k] = true;
      }
      /** Un passage : chaque suite de n mots encore libres, la plus longue d'abord. */
      function passe(max, min, trouve, flou) {
        for (var a = 0; a < W.length; a++) {
          for (var n = Math.min(max, W.length - a); n >= min; n--) {
            var libre = suite(a, n);
            for (var k = a; k < a + n; k++) if (pris[k] || aPart[k] || (flou && arret(W[k].m))) libre = false;
            var l = libre && attendu(a, n) ? trouve(mots(a, n), a) : null;
            if (l) { garde(a, n, l, flou); a += n - 1; break; }
          }
        }
      }
      // « U21 », « féminines » : d'une équipe du programme, mais pas son nom.
      function seul(g) { return g.length === 1 && (arret(g[0]) || g[0].length < 2 || /^(?:u\d\d|espoirs?|femmes?|feminines?|feminins?|women|ladies|dames|filles|jeunes|reserves?)$/.test(g[0])); }
      function sur(l) { return l && l.some(function (y) { return y.poids > 1; }) ? l : null; }
      /** Un mot courant n'est un nom que devant un verbe de match, après « bat » ou « contre », en face d'un autre nom, ou seul avec la mise. */
      function attendu(a, n) {
        if (n === 1 && W[a].m === 'derby') return !leDerby(a);
        if (!courant[mots(a, n).join(' ')] || leSien(a - 1, cles[mots(a, n).join(' ')] || [])) return true;
        var av = a ? W[a - 1].m : '', ap = a + n < W.length ? W[a + n].m : '';
        return /^(?:bat|battent|battra|contre|face|devant)$/.test(av) || /^(?:bat|battent|battra|contre|gagne|gagnent|gagnera|perd|vainqueur|vainqueurs|buteur|marque)$/.test(ap) ||
          (/^(?:plus|moins|et|\d+)$/.test(ap) || !ap ? /^(?:|combine|et|sur|le|la|les|\d+|euros)$/.test(av) || !!cles[av] : !!cles[ap] && (!av || /^(?:combine|\d+|euros|sur|le|les)$/.test(av)));
      }
      /** « le derby PSG - Paris FC », « derby de Milan », « derby : Inter gagne » : un derby, pas Derby County. */
      function leDerby(a) {
        var ap = texte.slice(W[a].j), y = W[a + 1];
        function equipe(w) { return (cles[w.m] || []).some(function (u) { return u.x.genre === 'camp' && !individuel(u.x.sport); }); }
        return /\b(?:le|ce|un|au|du|les|des|dernier|prochain|grand|petit|super) ?$/.test(texte.slice(0, W[a].i)) || /^ ?(?:de |du |des |d'|entre )/.test(ap) ||
          (/^ [a-z]/.test(ap) && !arret(y.m)) || (/^ ?[:,]/.test(ap) && W.slice(a + 1).some(equipe));
      }
      // « Wellmaker - John Yannis : Yannis gagne » : le même inconnu, redit sans son prénom.
      var refus = Object.create(null);
      /** « Yanick Siner », « Gaël Mon Fils » : le mot k est le prénom d'un de ceux-là. */
      function leSien(k, l) { return !!W[k] && l.some(function (y) { return (y.x.genre === 'joueur' || individuel(y.x.sport)) && sonPrenom(W[k].m, y.x.nom); }); }
      /** Le mot k, collé à ce nom, est-il un nom lui aussi, que rien n'explique ? */
      function voisin(k, a) { return !!W[k] && !pris[k] && (!cles[W[k].m] || refus[W[k].m]) && !arret(W[k].m) && !/\d/.test(W[k].m) && suite(Math.min(k, a), 2); }
      function capitale(k) { var c = ecrit ? ecrit.charAt(W[k].i) : ''; return c !== c.toLowerCase(); }
      /** « Maxime Lamothe » n'est pas Maxime Raynaud, « KV Mechelen » n'est pas Alex Michelsen : un nom inconnu, prénom compris. */
      function autre(p, g, a) {
        if (g.length > 1) return false;
        if (prenom(g[0], a)) return true;
        if (/ /.test(p.cle) && p.cle.split(' ')[0].indexOf(g[0]) === 0 && voisin(a + 1, a)) return true;
        // « Kuwata - Jani » n'est pas Janice Tjen : un prénom commencé ne compte qu'au bout, pendant qu'on écrit. « Djok », « Haal » : un nom de famille, si.
        var m = U.normName(p.l[0].x.nom).split(' ');
        if (m.length > 1 && m[0] !== g[0] && m[0].indexOf(g[0]) === 0 && (p.l[0].x.genre === 'joueur' || individuel(p.l[0].x.sport)) &&
          (g[0].length < 5 || a + 1 < W.length) && !m.slice(1).some(function (w) { return w.indexOf(g[0]) === 0; })) return true;
        return capitale(a) && [a - 1, a + 1].some(function (k) { return voisin(k, a) && capitale(k) && !leSien(k, p.l); });
      }
      function refuse(oui, g) { if (oui) refus[g[0]] = 1; return oui; }
      /** « amine gouiri », « franck kane » : un prénom, suivi d'un nom qui n'est pas celui d'une équipe. */
      function prenom(m, a) {
        var w = W[a + 1];
        return !!PRENOMS_CLUBS[m] && !!w && suite(a, 2) && !arret(w.m) && !/\d/.test(w.m) && !(cles[w.m] || []).some(function (y) { return y.x.genre === 'camp' && !individuel(y.x.sport); });
      }
      function flou(g, a) { var p = seul(g) ? null : approchant(g); return p && !(g.length === 1 && refus[g[0]]) && !refuse(autre(p, g, a), g) && (g.length < 2 || !ecrit || accord(p, g)) ? p.l : null; }
      /** Plusieurs mots à peu près : collés, ils redonnent le nom (« al caraz »), ou chacun est un des siens (« bayer munich »). « Yuhan Liu » n'est pas Yue Yuan, « Young Choi » pas Young Boys. */
      function accord(p, g) { var c = p.cle.split(' '); return (p.note <= 1 && !(p.l[0].x.genre === 'joueur' || individuel(p.l[0].x.sport) ? c.some(function (w) { return DABORD[w] || PRENOMS[w]; }) : false)) || concorde(g, c) || g.every(function (w) { return c.some(function (q) { return w === q || (w.length > 2 && son(w).length > 2 && son(w) === son(q)); }); }); }
      /** Écrit exactement, mais collé à un autre nom : « Paul Pogba » (un prénom), « John Yannis » (« yannis », ce que la dictée entend pour Giannis),
       *  « Dinamo Bucarest » (un mot de Dinamo Zagreb). */
      function homonyme(l, g, a) {
        if (!l || g.length > 1) return false;
        if (refus[g[0]]) return true;
        if (prenom(g[0], a)) return refuse(true, g);
        if (!capitale(a)) return false;
        var p = l.reduce(function (m, y) { return Math.max(m, y.poids); }, 0), apres = voisin(a + 1, a) && capitale(a + 1), avant = voisin(a - 1, a) && capitale(a - 1);
        return refuse((!!PRENOMS[g[0]] && apres) || (p === 2 && avant && !leSien(a - 1, l)) || (p === 1 && (apres || avant)), g);
      }
      /**
       * « Jacopo Berrettini bat… », « … contre Charlotte Pikkaart », « SC Amiens - … » : d'un côté de « bat », de « contre » ou d'un tiret, les mots qui se
       * suivent sont un seul nom. Celui qu'on connaît si tout concorde (« Sascha Zverev », « AFC Bournemouth »), sinon quelqu'un d'autre, gardé comme il est
       * écrit : ni Matteo Berrettini, ni Charlotte (NBA). « Lyon féminines », « France U21 » : ni Lyon ni la France, mais le même sport.
       */
      var entiers = [];
      function unSeulNom() {
        var LIEUX = BK.Tournois ? BK.Tournois.noms() : [], ici = [], lieu = [], suites = [], jetes = Object.create(null), mixte = false, titre = false, k, a, b, bornes = [0], m, re = /[,;:]| (?:et|puis|\+) /g;
        while ((m = re.exec(texte))) bornes.push(m.index, m.index + m[0].length);
        bornes.push(texte.length);
        W.forEach(function (w, a) {
          ici[a] = out.filter(function (x) { return x.i <= w.i && x.j >= w.j; })[0] || null;
          if (a && capitale(a)) { if (!arret(w.m)) mixte = true; else if (w.m.length > 2 && w.m !== 'victoire' && !COURT.test(w.m) && !PETIT.test(w.m)) titre = true; }
        });
        for (a = 0; a < W.length; a++) for (b = Math.min(4, W.length - a); b > 0; b--) if (suite(a, b) && LIEUX.indexOf(mots(a, b).join(' ')) !== -1) { for (k = a; k < a + b; k++) lieu[k] = a + b; a += b - 1; break; }
        function equipe(it) { return it.l.some(function (y) { return y.x.genre === 'camp' && !individuel(y.x.sport); }); }
        function personne(y) { return y.x.genre === 'joueur' || individuel(y.x.sport); }
        // « Jong Ajax » : la réserve, pas Jesper de Jong.
        W.forEach(function (w, k) { if (w.m === 'jong' && ici[k] && suite(k, 2) && ici[k + 1] && ici[k + 1] !== ici[k] && equipe(ici[k + 1])) { out = out.filter(function (o) { return o !== ici[k]; }); ici[k] = null; } });
        /** « Leon buteur » : un prénom, pas le Club León. */
        function prenomSeul(it) { return !!DABORD[texte.slice(it.i, it.j)] && it.l.every(function (y) { return y.x.loin; }); }
        function vide(k) { return !!(BK.Prog && BK.Prog.vide && BK.Prog.vide(W[k].m)) || TETE_DE_CLUB.test(W[k].m) || /^\d+$/.test(W[k].m); }
        /** « Lyon féminines », « France U21 », « Lyon F », « Barcelone B » : une autre équipe du club. */
        function part(k) { return /^(?:u ?\d\d|espoirs?|femmes?|feminines?|feminins?|women|ladies|dames|filles|jeunes|reserves?|ii|jong|castilla)$/.test(W[k].m) || (/^[bf]$/.test(W[k].m) && capitale(k) && apresClub(k) && !(k + 1 < W.length && /^\. ?$/.test(texte.slice(W[k].j, W[k + 1].i)))); }
        function apresClub(k) { return k > 0 && suite(k - 1, 2) && !!ici[k - 1] && equipe(ici[k - 1]); }
        /** « PSG DNB contre Lens », « PSG - OM N » : un mot du pari, pas du nom. */
        function sigle(k) { var m = W[k].m; return (/^(?:dnb|dc|btts|bts|ml|hc|ah|cs|ht|ft)$/.test(m) && !(m === 'dc' && k + 1 < W.length && /^(?:united|power|defenders)$/.test(W[k + 1].m))) || (/^[nx]$/.test(m) && apresClub(k)); }
        /** Le mot k peut-il être un mot d'un nom ? En tête de phrase, la majuscule ne dit rien ; ailleurs, un nom en a une dès qu'un autre en a. */
        function vrai(k) {
          var m = W[k].m, tete = !k || arret(W[k - 1].m) || /\d/.test(W[k - 1].m) || !suite(k - 1, 2);
          if (ici[k]) return true;
          if (sigle(k)) return false;
          // « Newell's Old Boys », « King's Lynn » : ce « s » est au mot d'avant.
          if (m === 's' && k > 1 && !tete && /^['’]$/.test(texte.slice(W[k - 1].j, W[k].i)) && !arret(W[k - 1].m)) return true;
          if (arret(m) || (/\d/.test(m) && !part(k)) || (m.length < 2 && !capitale(k))) return false;
          if (mixte && k && !capitale(k) && !part(k)) return false;
          return !(PAS_UN_NOM[m] && tete && (!k || !capitale(k)));
        }
        /** « Lan Mi », « Connie Ma » ; en tête de phrase, seulement devant un nom (« Max Houkes bat »). « Ben Jones », oui ; « Ben Sinner gagne », non. */
        function court(k) {
          var n = k + 1 < W.length && suite(k, 2) && capitale(k + 1) && (!arret(W[k + 1].m) || W[k + 1].m.length < 2) ? W[k + 1].m : '';
          if (!mixte || titre || !capitale(k) || sigle(k)) return false;
          // « bat Victoire Dupont » : elle. « Kouame - Mensik - Victoire Kouame » : le pari.
          if (W[k].m === 'victoire') return oppose(k) && !!n && texte.slice(0, W[k].i).indexOf(n) === -1 && (!ici[k + 1] || (/[a-z] $/.test(texte.slice(0, W[k].i)) && ici[k + 1].l.every(function (y) { return y.x.genre === 'joueur'; })));
          return COURT.test(W[k].m) && (k > 0 || (!!n && (!ici[k + 1] || !!PRENOMS[n] || !!DABORD[n])));
        }
        /** Juste après « contre », « bat », « face à » ou un tiret ? */
        function oppose(k) { return /(?:\b(?:contre|face aux?|face a|devant|vs|versus|bat|battent|battra|battront|battre|affronte|affrontent|affrontera|recoit|domine|elimine|ecrase) | [-\/] )$/.test(texte.slice(0, W[k].i)); }
        /** « inter de milan », « racing club de lens », « ajax d'amsterdam » : le mot k est entre un club et la ville n. */
        function deVille(k, n) { return k > 0 && suite(k - 1, 2) && !!W[n] && ((TETE_DE_CLUB.test(W[k - 1].m) && !!ici[n] && equipe(ici[n])) || (!!exact([W[k - 1].m, W[n].m]) && exact([W[k - 1].m, W[n].m]).some(function (y) { return y.poids > 2 && y.x.genre === 'camp' && !individuel(y.x.sport); }))); }
        /** « van de Ven », « De La Fuente » : entre deux mots du nom. */
        function petit(k) {
          // « Ajax d'Amsterdam » : entre un club et sa ville.
          if (W[k].m === 'd' && k && ici[k - 1] && equipe(ici[k - 1]) && k + 1 < W.length && /^['’]$/.test(texte.slice(W[k].j, W[k + 1].i)) && (ici[k + 1] ? equipe(ici[k + 1]) : (mixte && capitale(k + 1) && !arret(W[k + 1].m)) || deVille(k, k + 1))) return true;
          for (var n = k; n < W.length && (PETIT.test(W[n].m) || /^(?:los|las)$/.test(W[n].m)) && suite(n, 2); n++);
          return n > k && n < W.length && (!!ici[n] || (!arret(W[n].m) && !/\d/.test(W[n].m))) && (mixte ? capitale(n) : n - k > 1 || /^(?:van|von|der|den|ter|ten|del|della|dos|das|di|el|al)$/.test(W[k].m) ||
              // « inter de milan », tout en minuscules.
              deVille(k, n));
        }
        function colle(k) {
          var t = texte.slice(W[k].j, W[k + 1].i);
          return suite(k, 2) && ((ici[k] && ici[k] === ici[k + 1]) || (t.indexOf('/') === -1 && !(t === '-' && ici[k] && ici[k + 1])));
        }
        /** Un tournoi cité après le nom (« bat Ruud Doha »), ou seul devant (« Doha Sinner bat ») : pas un mot du nom. « FC Tokyo », « Toronto FC », « Santiago Luna » : si. */
        function tournoi(a, k) {
          if (!lieu[k] || (ici[k] && ici[k].j > W[lieu[k] - 1].j)) return false;
          // « real de madrid » : le club.
          if (a < k - 1 && (PETIT.test(W[k - 1].m) || W[k - 1].m === 'd') && deVille(k - 1, k)) return false;
          // « Naomie Osaka » : elle, pas le tournoi.
          if (ici[k] && a < k && leSien(k - 1, ici[k].l)) return false;
          for (var n = a; n < k && vide(n); n++);
          if (a < k && n === k) return false;
          var s = lieu[k] < W.length && suite(lieu[k] - 1, 2) ? lieu[k] : -1, nu = W[k].m, suit;
          for (n = s; n > 0 && n < Math.min(W.length, s + 3) && suite(n - 1, 2) && !arret(W[n].m); n++) if (/^(?:fc|afc|cf|sc|fk)$/.test(W[n].m)) return false;
          // « Melbourne Victory », « Queen's Park ».
          if (s > 0 && FIN_DE_CLUB.test(W[s].m)) return false;
          suit = s > 0 && !ici[s] && !lieu[s] && vrai(s) && !PAS_UN_NOM[W[s].m] && (!mixte || capitale(s));
          if (LIEU_ET_NOM.test(nu)) {
            // « Lauren Davis » ; « bat Shelton Houston » : le tournoi.
            if (a < k) return nu === 'rio' ? !(suit && mixte) : nu !== 'davis' && !!ici[k - 1] && ici[k - 1].l.some(personne);
            // « Santiago Luna », « Santiago De La Fuente », « Austin Reaves » ; « Dallas Fritz bat Paul » : le tournoi.
            return !(s > 0 && (suit || (PETIT.test(W[s].m) && petit(s)) || (ici[s] && !ici[s].l.some(function (y) { return y.x.sport === 'Tennis'; }))));
          }
          // « Maria Sofia Madrid Rocca », « contre Tokyo Antlers » : au milieu d'un nom, ou devant un inconnu juste après « contre ».
          if (suit && mixte && (a < k || oppose(k))) return false;
          // « Valentin Basel bat » : un seul mot devant, qui n'est à personne.
          if (a === k - 1 && !ici[a] && mixte && capitale(a) && capitale(k) && s > 0 && VERBE.test(W[s].m)) return false;
          return a < k || !ici[k];
        }
        for (k = 0; k < W.length; k++) {
          if (!vrai(k) && !court(k)) continue;
          if (tournoi(k, k)) { k = lieu[k] - 1; continue; }
          for (b = k + 1; b < W.length && colle(b - 1) && (vrai(b) || court(b) || petit(b)) && !tournoi(k, b); b++);
          // « Derby de Madrid » : un nom ne finit pas par « de ».
          while (b - k > 1 && PETIT.test(W[b - 1].m) && !ici[b - 1]) b--;
          if (b - k > 1) suites.push([k, b]);
          k = b - 1;
        }
        suites.forEach(function (r) {
          var a = r[0], b = r[1], l = [], seuls = [], k, n, d = 0, x, sien, i = W[a].i, j = W[b - 1].j;
          if (/^(?:jr|sr)$/.test(W[b - 1].m) && texte.charAt(j) === '.') j++;
          for (k = a; k < b; k++) if (ici[k]) { if (l.indexOf(ici[k]) === -1) l.push(ici[k]); } else if (!PETIT.test(W[k].m) && !SUITE.test(W[k].m)) seuls.push(k);
          for (n = 0; n + 1 < bornes.length; n += 2) if (bornes[n] <= i && bornes[n + 1] >= j) d = n;
          var cle = mots(a, b - a).join(' '), bout = texte.slice(bornes[d], bornes[d + 1]), clubs = l.filter(equipe), foot = seuls.some(function (k) { return /^(?:fc|afc|cf|cfc|fk)$/.test(W[k].m); });
          function etend(it, l) { it.i = i; it.j = j; it.l = l; out = out.filter(function (o) { return o === it || o.j <= i || o.i >= j; }); }
          function nouveau(l) { var it = { i: i, j: j, l: l, flou: false }; out.push(it); etend(it, l); }
          function autre(sports, nom) { nom = enCapitales(nom || ecrit.slice(i, j)); return sports.map(function (s) { return { x: { nom: nom, genre: 'camp', sport: s, rang: 3, alias: [] }, poids: 3 }; }); }
          function entier() { if (vus) vus[cle] = true; entiers.push({ i: i, j: j, t: ecrit.slice(i, j) }); }
          function jette() {
            if (permis && !permis[cle]) return;
            if (vus) vus[cle] = true;
            for (var q = a; q < b; q++) jetes[W[q].m] = 1;
            out = out.filter(function (o) { return o.j <= i || o.i >= j; });
            if (foot) nouveau(autre(['Football'])); else entier();
          }
          /** Deux camps, de part et d'autre de « bat », « contre » ou d'un tiret. */
          function face() {
            if (DUEL.test(bout)) return true;
            return [[a - 1, a, 1], [b - 1, b, -1]].some(function (p) { var u = W[p[0]], v = W[p[1]], w = p[2] > 0 ? p[0] : p[1]; return !!u && !!v && /[ .][-\/] /.test(texte.slice(u.j, v.i)) && (vrai(w) || court(w)) && !tournoi(w, w); });
          }
          /**
           * Chacun a-t-il quelque chose à lui ? « Kennedy bat Mitchell Krueger » : rien ne se dit du second, c'est une seule personne. Un joueur de club n'est
           * jamais un camp : « victoire de Mitchell Krueger contre Maxted ».
           */
          function deuxParis() {
            var u = texte.slice(0, i), v = texte.slice(j), camp = function (it) { return it.l.some(function (y) { return y.poids > 1 && y.x.genre === 'camp'; }); };
            return !RIEN_DIT.test(u) && !RIEN_DIT.test(v) && !(!camp(l[0]) && (oppose(a) || /\b(?:victoire|vainqueur|gagnant) (?:de |du |des |d')?$/.test(u))) &&
              !(!camp(l[l.length - 1]) && /^ (?:[-\/]|(?:bat|battent|gagne|gagnent|contre|face|devant|vs|versus|affronte|perd|recoit|domine|elimine)\b)/.test(v));
          }
          if (!l.length) {
            // « contre milos karol, 1,85 » : deux inconnus, aussi quand la cote est ôtée (au bout de la phrase, « karol » se lirait Karolina).
            if (vus && seuls.length > 1) vus[cle] = true;
            if (foot && seuls.length > 1) jette();
            // « Tanzania U17 - … » : l'âge est à elle.
            else if (b - a > seuls.length || seuls.some(function (k) { return arret(W[k].m) || lieu[k] || W[k].m.length < 2; }) || (seuls.some(part) && face())) entier();
            return;
          }
          if (l.length === 1 && !seuls.length) return;
          if (permis && permis[cle]) { jette(); return; }
          // « Inter de Milan », « Real de Madrid » : le nom connu, sans son petit mot. « Girondins de Bordeaux » : le même club, dit deux fois. « Racing Club de France » : ni l'un ni l'autre.
          if (b - a > 2 && clubs.length) {
            var nets = mots(a, b - a).filter(function (w) { return !PETIT.test(w) && w !== 'd'; });
            sien = nets.length > 1 && nets.length < b - a ? (exact(nets) || []).filter(function (y) { return y.poids > 2 && y.x.genre === 'camp'; }) : [];
            if (sien.length) { nouveau(sien); return; }
            // « Racing Club de Lens », « Sporting Club de Bastia » : le club de cette ville.
            x = l[l.length - 1];
            sien = x.j === W[b - 1].j && / (?:de |du |d['’])$/.test(texte.slice(0, x.i)) && W.slice(a, b).every(function (w, q) { return ici[a + q] === x || PETIT.test(w.m) || w.m === 'd' || TETE_DE_CLUB.test(w.m); })
              && !x.l.some(function (y) { return y.x.pays; }) ? x.l.filter(function (y) { return y.poids > 1 && y.x.genre === 'camp' && !individuel(y.x.sport); }) : [];
            if (sien.length) { nouveau(sien); return; }
          }
          if (l.length > 1 && !seuls.length && clubs.length === l.length) {
            sien = l[0].l.filter(function (y) { return y.poids > 1 && y.x.genre === 'camp' && l.every(function (it) { return it.l.some(function (z) { return z.x === y.x && z.poids > 1; }); }); });
            if (sien.length) { etend(l[0], sien); return; }
            if (l.some(function (it, q) { return q > 0 && / (?:de |du |des |d['’])$/.test(texte.slice(l[q - 1].j, it.i)); })) { nouveau(autre(['Football'].filter(function (s) { return l[0].l.some(function (y) { return y.x.sport === s; }); }).concat(l[0].l.map(function (y) { return y.x.sport; })).slice(0, 1))); return; }
          }
          // « AFC Bournemouth », « SC Amiens » : le club connu. « Charlotte FC » : pas les Hornets. « Lyon féminines », « France U17 » : une autre équipe, du même sport.
          if (l.length === 1 && clubs.length) {
            sien = l[0].l.filter(function (y) { return y.poids > 1 && y.x.genre === 'camp' && (!foot || y.x.sport === 'Football'); });
            n = seuls.filter(part).length;
            if (sien.length && seuls.every(function (k) { return vide(k) || part(k); })) {
              if (!n) etend(l[0], sien); else nouveau(autre(sien.map(function (y) { return y.x.sport; }).filter(function (s, q, t) { return t.indexOf(s) === q; }), /^(?:u\d\d|espoirs?|femmes?|feminines?|feminins?)$/.test(W[a].m) ? ecrit.slice(W[a + 1].i, j) + ' ' + ecrit.slice(i, W[a].j) : ''));   // « U20 France »
              return;
            }
          }
          // La même personne : tout ce qui est écrit est à elle (« Yannick Sinner » : l'un dit Hanfmann, l'autre Sinner, et Yannick vaut Jannik).
          var complet = false, gens = [];
          l.forEach(function (it) { it.l.forEach(function (y) { if (personne(y) && !gens.some(function (z) { return z.x === y.x; })) gens.push(y); }); });
          sien = gens.filter(function (y) {
            var nom = U.normName(y.x.nom), t = nom.split(' '), K = t.slice(), autres = seuls.map(function (k) { return W[k].m; });
            l.forEach(function (it) {
              var mots = texte.slice(it.i, it.j).match(/[a-z0-9]+/g) || [], n = K.length;
              if (!it.l.some(function (z) { return z.x === y.x || U.normName(z.x.nom) === nom; })) { autres = autres.concat(mots); return; }
              mots.forEach(function (w) { for (var q = 0; q < K.length; q++) if (K[q] === w || (it.flou && memeMot(w, K[q]))) { K.splice(q, 1); return; } });
              if (K.length === n) K = K[0] === t[0] ? [t[0]] : [];                         // un surnom, ou mal entendu : il reste le prénom
            });
            if (t.length > 1 && !K.length && autres.length) complet = true;
            return concorde(autres, K, prenomLarge(t));
          });
          // Son nom entier, puis un mot de plus : rien ne change, sauf face à un autre (« Pedro Martinez Portero bat »).
          if (complet) {
            if (l.length === 1 && mixte && l[0].l.every(function (y) { return individuel(y.x.sport); }) && seuls.every(function (k) { return W[k].i > l[0].i && capitale(k) && !PAS_UN_NOM[W[k].m]; }) && face()) etend(l[0], l[0].l);
            return;
          }
          if (sien.length) { if (seuls.length || l.length > 1) etend(l[0], sien.map(function (y) { return { x: y.x, poids: 3 }; })); return; }
          // « Jaime Alcaraz » : « Jaime », c'était à peu près Jaime Faria. À côté d'un nom sûr, ce n'est qu'un mot inconnu.
          if (l.length > 1 && l.some(function (it) { return !it.flou; })) {
            l = l.filter(function (it) {
              var q = []; for (k = a; k < b; k++) if (ici[k] === it) q.push(k);
              if (!it.flou || q.length > 1) return true;
              seuls = seuls.concat(q); return false;
            });
            seuls.sort(function (x, y) { return x - y; });
            clubs = l.filter(equipe);
          }
          /** « PSG - OM Gouiri, Nadir et Greenwood buteurs » : ce qui se compte est dit ici, ou au bout de la liste de noms. */
          function compte() {
            var t = texte.slice(j), m = COMPTE.exec(t), u = m ? t.slice(0, m.index) : '';
            return COMPTE.test(bout) || (!!m && seuls.length > 0 && seuls.every(function (k) { return W[k].i > l[l.length - 1].i; }) && /^(?: ?,| ?[&+]| et | ou )/.test(t) && !DUEL.test(u) && !/:| [-\/] |\d|\b(?:gagnent?|perd|nul)\b/.test(u));
          }
          if (COMPTE.test(bout) && l.length === 1 && l[0].i === i && prenomSeul(l[0]) && !face()) { jette(); return; }
          // Ce qui se compte pour un joueur : lui et son équipe, côte à côte.
          if (compte() && (clubs.length || l.some(function (it) { return it.l.some(function (y) { return y.x.genre === 'joueur'; }); }))) return;
          function memeSport(s) { return l.every(function (it) { return it.l.some(function (y) { return y.poids > 1 && y.x.sport === s; }); }); }
          // Deux camps collés, ou un joueur et son équipe : rien d'inconnu entre eux.
          if (l.length > 1 && !seuls.length && l[0].l.some(function (y) { return y.poids > 1 && memeSport(y.x.sport); }) && !DABORD[W[a].m] && !PRENOMS[W[a].m]) return;
          // « Lyon bat Nice Embiid 25+ », « Sinner bat Ruud LeBron 25+ » : des noms sûrs côte à côte, deux paris collés. « Northampton Saints » : un seul club.
          if (l.length > 1 && !seuls.length && deuxParis() && l.every(function (it) { return !it.flou && it.l.some(function (y) { return y.poids > 2; }); }) && !DABORD[W[a].m] && !PRENOMS[W[a].m] &&
            !(clubs.length === l.length && VILLE_ET_SURNOM.test(W[a].m)) && !W.slice(a, b).some(function (w, k) { return part(a + k); })) return;
          var avant = seuls.some(function (k) { return W[k].i < l[0].i; }), apres = seuls.some(function (k) { return W[k].i > l[l.length - 1].i; }), droite = DUEL.test(texte.slice(bornes[d], i)), prenom = !!(DABORD[W[a].m] || PRENOMS[W[a].m]);
          if (face()) {
            // Tout en minuscules, ce qui suit le nom n'est pas forcément à lui (« bat ruud crevé ») ; « independiente medellin » : si.
            if (apres && !avant && droite && !prenom && !mixte && !(l.length === 1 && PARTAGE.test(texte.slice(l[0].i, l[0].j)))) return;
            // « tips lyon bat metz » : un mot de trop devant une équipe, en face d'une autre.
            if (avant && !apres && clubs.length && !(mixte && a && capitale(a)) && out.some(function (o) { return l.indexOf(o) === -1 && equipe(o) && !o.flou && !memes(o.l, l[0].l); })) return;
            jette();
          } else if (!PLURIEL.test(bout) && !(clubs.length && /\b(?:buts?|nuls?|corners?|points?|pts|equipes|mi)\b/.test(bout)) && ((prenom && apres) || (mixte && avant && apres && !clubs.length && l.length === 1) || (avant && !apres && !clubs.length && l.length === 1 && !/\b(?:jeux?|sets?|tie)\b/.test(bout)))) jette();
        });
        // « Charlotte Pikkaart - Maria Sholokhova : Maria gagne » : la même inconnue, redite en un mot.
        out = out.filter(function (o) { return !jetes[texte.slice(o.i, o.j)]; });
        if (COMPTE.test(texte) && !DUEL.test(texte) && !/ [-\/] /.test(texte)) out = out.filter(function (o) {
          if (!prenomSeul(o)) return true;
          entiers.push({ i: o.i, j: o.j, t: ecrit.slice(o.i, o.j) });
          return false;
        });
        // « Guadalajara gagne contre Cruz Azul », « Cruz Azul - Guadalajara » : un lieu seul de son côté est une équipe. « Doha - Sinner gagne » : un tournoi.
        for (k = 0; k < W.length; k++) {
          if (!lieu[k] || ici[k]) continue;
          b = lieu[k];
          if (out.concat(entiers).some(function (o) { return o.i <= W[k].i && o.j > W[k].i; })) { k = b - 1; continue; }
          var fini = b >= W.length || !suite(b - 1, 2) || arret(W[b].m) || /\d/.test(W[b].m), camp = function (q) { return !!W[q] && !!ici[q] && !ici[q].flou && equipe(ici[q]); };
          if (fini && ((oppose(k) && (/[a-z] $/.test(texte.slice(0, W[k].i)) || camp(k - 1))) || (b < W.length && ((suite(b - 1, 2) && VERBE.test(W[b].m) && (!k || !suite(k - 1, 2))) || (/^ [-\/] $/.test(texte.slice(W[b - 1].j, W[b].i)) && camp(b)))))) entiers.push({ i: W[k].i, j: W[b - 1].j, t: ecrit.slice(W[k].i, W[b - 1].j) });
          k = b - 1;
        }
      }
      W.forEach(function (w, a) { club(a); });
      // Le nom entier ou un surnom ; puis deux ou trois mots de travers (« bayer munich ») ; un mot du nom ; un mot de travers.
      passe(5, 1, function (g, a) { var l = seul(g) ? null : sur(exact(g)); return homonyme(l, g, a) ? null : l; });
      passe(3, 2, flou, true);
      passe(5, 1, function (g, a) { var l = seul(g) ? null : exact(g); return homonyme(l, g, a) ? null : l; });
      passe(1, 1, flou, true);
      if (ecrit) unSeulNom();
      // « Sixers - Kings » : Sacramento ; « Oilers - Kings » : Los Angeles ; « Thunder - Wolves » : Minnesota ; « Magic - Jazz ». Seul, ou à côté d'un club de foot : rien de plus.
      function ligue(w) { return Object.prototype.hasOwnProperty.call(A_COTE, w.m) ? [].concat.apply([], A_COTE[w.m].map(function (n) { return cles[U.normName(n)] || []; })) : []; }
      W.map(function (w, a) {
        var ici = out.filter(function (x) { return x.i <= w.i && x.j >= w.j; })[0], l = ligue(w), autres;
        if (!l.length || (ici && ici.j - ici.i > w.m.length)) return null;
        autres = out.filter(function (x) { return x !== ici && !x.flou; }).map(function (x) { return x.l.concat(ligue({ m: texte.slice(x.i, x.j) })); });
        if (!autres.length) autres = [W[a - 1], W[a + 1]].filter(function (v) { return v && ligue(v).length && / [-\/] /.test(texte.slice(Math.min(v.j, w.j), Math.max(v.i, w.i))); }).map(ligue);
        /** Ce nom joue au même sport que tous les autres ; sur : sans aller chercher leurs surnoms partagés (« Spurs », Tottenham). */
        function partage(y, sur) { return autres.length > 0 && autres.every(function (x) { return x.some(function (z) { return z.x.sport === y.x.sport && (!sur || z.poids > 2); }); }); }
        l = l.filter(function (y) { return partage(y); });
        // Le programme du jour redit les mêmes noms : une seule équipe, même citée deux fois.
        return !l.length || l.some(function (y) { return U.normName(y.x.nom) !== U.normName(l[0].x.nom); }) || (ici && ici.l.some(function (y) { return y.poids > 2 && partage(y, true); })) ? null : function () {
          // « Wolves - Spurs » : la NBA d'abord, et l'Angleterre si le pari parle de buts.
          if (ici) { ici.l = l.concat(ici.l.filter(function (y) { return y.poids > 2 && partage(y); })); ici.flou = false; } else garde(a, 1, l);
        };
      }).forEach(function (f) { if (f) f(); });
      out.sort(function (x, y) { return x.i - y.i; });
      out.entiers = entiers;
      return out;
    }
    return {
      reperer: reperer,
      /** Ce nom existe, écrit exactement ainsi (un pari déjà noté, le programme). */
      ecrit: function (nom) { return (cles[U.normName(nom)] || []).some(function (y) { return y.x.nom === nom; }); },
      cadre: cadre,
      /** Le seul camp de ce sport qui ressemble à ce nom : [{x, poids}], ou null. */
      proche: function (nom, sport) { var n = U.normName(nom), p = n ? approchant(n.split(' '), sport) : null; return p && p.l; }
    };
  }

  BK.Noms = { index: index, son: son, ecart: ecart, pareil: pareil, plausible: plausible, memePersonne: memePersonne, memeClub: memeClub, PETIT: PETIT, SUITE: SUITE, individuel: individuel, publics: publics, connus: connus, joueurConnu: joueurConnu, compose: compose, ligue: ligue };
})(window.BK = window.BK || {});
