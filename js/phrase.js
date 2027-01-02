/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — lire un pari écrit ou dicté (BK.Phrase)

     « Sinner bat Ruud, 20 € à 1,85 chez Winamax »
     « PSG - OM plus de 2,5 buts, 2 unités, cote 1,75 Betclic »
     « Combiné Alcaraz et Sinner gagnent, 10 € à 2,10 »
     « Wembanyama plus de 24,5 points, freebet 10 € à 1,90 »

   lire(texte, o) rend le ticket : les lignes, la mise, la cote, le site, la
   date… Tout ce qui est compris est ôté de la phrase à mesure ; ce qui reste
   dit les noms, que js/noms.js reconnaît (même mal écrits, même mal entendus)
   et relie au match du programme quand le compte y a droit.

   Règles : dans le doute, on ne choisit pas (deduit, manque : l'écran pose la
   question) ; un marché que le site ne sait pas régler reste en texte libre.
   Aucun service extérieur : la phrase ne quitte pas le navigateur.

   Ni DOM ni stockage : chargé tel quel par les bancs Node. L'écran est dans
   js/express.js.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, SP = BK.Sports, M = BK.Markets, N = BK.Noms;
  function dico(o) { return Object.assign(Object.create(null), o); }
  function liste(s) { var d = dico(); s.split(' ').forEach(function (m) { if (m) d[m] = true; }); return d; }

  /* ── 1. La phrase au propre ───────────────────────────────────────────── */
  var UNITE = dico({ zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9 });
  var DIX = dico({ dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16 });
  var DIZAINE = dico({ vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 });
  var NOMBRE = liste('et virgule cent cents ' + Object.keys(UNITE).concat(Object.keys(DIX), Object.keys(DIZAINE)).join(' '));
  /** Le nombre en lettres qui commence au mot i : [valeur, mot suivant], ou null. */
  function nombreEn(m, i) {
    var j = i, n = 0, vu = false;
    function petit() {                                                       // 0 à 19
      if (DIX[m[j]] != null) { var d = DIX[m[j++]]; return d === 10 && UNITE[m[j]] >= 7 ? d + UNITE[m[j++]] : d; }
      return UNITE[m[j]] != null ? UNITE[m[j++]] : null;
    }
    if (UNITE[m[j]] >= 2 && /^cents?$/.test(m[j + 1] || '')) { n = UNITE[m[j]] * 100; j += 2; vu = true; }
    else if (/^cents?$/.test(m[j] || '')) { n = 100; j++; vu = true; }
    if (m[j] === 'quatre' && /^vingts?$/.test(m[j + 1] || '')) {
      j += 2; vu = true;
      n += 80 + (UNITE[m[j]] > 0 || DIX[m[j]] ? petit() : 0);
    } else if (DIZAINE[m[j]]) {
      var d = DIZAINE[m[j++]];
      vu = true;
      if (m[j] === 'et' && (UNITE[m[j + 1]] === 1 || m[j + 1] === 'onze')) { j++; d += petit(); }
      else if (UNITE[m[j]] >= 2 || (d === 60 && DIX[m[j]])) d += petit();
      n += d;
    } else {
      var b = petit();
      if (b != null) { n += b; vu = true; }
    }
    return vu ? [n, j] : null;
  }
  /** Plusieurs nombres de suite : « un quatre-vingt-cinq » → « 1 85 », « deux virgule cinq » → « 2,5 ». */
  function nombresEn(m) {
    var i = 0, out = '', dec = 0, r;                                         // dec : 0 = avant la virgule, 1 = juste après, 2 = un chiffre lu
    while (i < m.length) {
      if (m[i] === 'virgule') {
        if (!out || dec || !nombreEn(m, i + 1)) break;
        out += ','; dec = 1; i++;
        continue;
      }
      r = nombreEn(m, i);
      if (!r) break;
      if (dec === 1) { out += r[0]; dec = r[0] < 10 ? 2 : 3; }
      else if (dec === 2 && r[0] < 10) { out += r[0]; dec = 3; }             // « un virgule zéro cinq »
      else { out += (out ? ' ' : '') + r[0]; dec = 0; }
      i = r[1];
    }
    return i ? { t: out, n: i } : null;
  }
  var COMPTE = '(?:€|euros?\\b|balles?\\b|unites?\\b|u\\b|jeux?\\b|sets?\\b|buts?\\b|points?\\b|rebonds?\\b|passes?\\b|corners?\\b|cartons?\\b|aces?\\b|doubles? fautes?\\b|breaks?\\b|essais?\\b|tirs?\\b|maps?\\b|kills?\\b|manches?\\b|pour ?cents?\\b|%|et demie?\\b)';
  var SUIVI = new RegExp('^ ?' + COMPTE), SUIVI_UN = /^ ?(?:€|euros?\b|balles?\b|unites?\b|u\b|et demie?\b|\d{2}\b)/, PRECEDE = /(?:^|[^a-z])(?:cotes?|mise|plus|moins|a|en|handicap|set|de) $/;
  /** Les nombres écrits en lettres deviennent des chiffres, là où ils comptent (« les deux équipes marquent » ne bouge pas). */
  function enChiffres(t) {
    var p = M.plat(t), re = /[a-z]+/g, W = [], m, out = '', fini = 0, a = 0;
    while ((m = re.exec(p))) W.push({ m: m[0], i: m.index, j: m.index + m[0].length });
    while (a < W.length) {
      var b = a, bloc = [];
      while (b < W.length && NOMBRE[W[b].m] && (b === a || /^[ -]$/.test(p.slice(W[b - 1].j, W[b].i)))) bloc.push(W[b++].m);
      var r = bloc.length ? nombresEn(bloc) : null;
      if (r) {
        var j = W[a + r.n - 1].j, suite = p.slice(j, j + 14);
        if (r.n > 1 || (UNITE[bloc[0]] === 1 ? SUIVI_UN.test(suite) : SUIVI.test(suite) || PRECEDE.test(p.slice(0, W[a].i)))) {
          out += t.slice(fini, W[a].i) + r.t; fini = j; a += r.n;
          continue;
        }
      }
      a++;
    }
    return out + t.slice(fini);
  }
  var EUROS_APRES = '(?! ?(?:€|euros?|balles?|%|jeux?|sets?|buts?|points?|unit|h(?![a-z])))';
  var COMPTES = 'jeux?|sets?|buts?|points?|pts|rebonds?|passes?(?: d[ée]cisives?)?|contres?|interceptions?|paniers?(?: (?:[àa] )?(?:3|trois) points?)?|corners?|cartons?|aces?|doubles? fautes?|breaks?|tirs?(?: cadr[ée]s?)?|fautes?|essais?|rounds?|maps?|manches?|minutes?';
  /** Ce qui suit un nombre et dit que ce n'est pas une mise : « 2 cartons rouges », « 3 penaltys », la fin de « 2.5 ». */
  var COMPTE_APRES = new RegExp('^(?:\\.\\d| ?(?:' + COMPTES + '|penalt(?:y|ys|ies)|expulsions?|tie[- ]?breaks?)(?![a-zà-ÿ]))', 'i');
  var AUTRE_COTE = new RegExp('c[oô]tes? ?(?:de |[àa] |: ?)?\\d|@ ?\\d|(?:^|[^\\d.,+-])\\d{1,3}[.,]\\d{1,2}(?![\\d.,])(?! ?(?:€|euros?|balles?|%|unit|' + COMPTES + '))', 'i');
  /**
   * Une cote comme les téléphones l'écrivent : « à 1h85 », « à 2h10 » (prise pour une heure), « à 1€85 », « à 1,85 € » (pour un prix),
   * « à 1, 85 », « à 185 » → « à 1,85 ». Une vraie heure (« ce soir à 2h30 », à côté d'une cote) reste une heure ; « à 185 » d'un combiné aussi.
   */
  function cotesDites(t) {
    var combi = /combin|combo|multiple/i.test(t);
    function sortie(s, i) { return /cash ?-?(?:out(?:e|er)?|back)(?: ?:| de)? *$|gains?(?: potentiels?)? *$/i.test(s.slice(0, i)); }
    t = t.replace(/(^|[^\d.,a-zà-ÿ])(\d{1,2}) ?h(?:eures?)? ?(\d{2})(?!\d| ?(?:€|euros?|balles?))/gi, function (m, a, u, d, i, s) {
      return +d >= 60 || (+u > 0 && +u < 10 && (/(?:€|euros?|balles?|unit[ée]e?s?|\bu|c[oô]tes?(?: de)?) ?[àa]? *$/i.test(s.slice(0, i) + a) || (+d % 15 && !AUTRE_COTE.test(s.slice(0, i) + s.slice(i + m.length))))) ? a + u + ',' + d : m;
    });
    var COTE = '(^|[^a-zà-ÿ])([àa]|@|c[oô]tes?(?: totale| globale| finale)?(?: de| [àa]| :|:)?) ?';
    return t.replace(new RegExp(COTE + '(\\d{1,2}) ?(?:€|euros?) ?(\\d{2})(?!\\d)(?! ?(?:€|euros?))', 'gi'), function (m, a, c, u, d, i, s) { return sortie(s, i) ? m : a + c + ' ' + u + ',' + d; })
      .replace(new RegExp(COTE + '(\\d{1,2}[.,])(\\d{1,2})(?!\\d) ?(?:€|euros?(?![a-z]))', 'gi'), function (m, a, c, u, d, i, s) { return sortie(s, i) ? m : a + c + ' ' + u + d; })
      .replace(new RegExp(COTE + '(\\d{1,2})[.,] (\\d{2})(?![\\d.,])' + EUROS_APRES, 'gi'), '$1$2 $3,$4')
      .replace(/(^|[^a-zà-ÿ])([àa]) ([1-9])(\d{2})(?=[ ,;.]*$|[,;]| (?:chez|sur|avec|en live|freebet)(?![a-z]))/gi, function (m, a, c, u, d) { return !combi && +(u + '.' + d) >= 1.01 ? a + c + ' ' + u + ',' + d : m; });
  }
  /** Ce que la dictée écrit de travers et qui n'est ni un nom ni un nombre : « Sinner bas Ruud », « virgule », « fribet », « bête clique ». */
  function malEntendu(t) {
    return t.replace(/([a-zà-ÿ]{2,}) (bas|bah|batte|battes|b[âa]ts?|bate|battre)(?= (?!et |de |du |à |a |en |ou )[a-zà-ÿ]{2,})/gi, function (m, a) { return /^(?:plus|en|la|là|trop|tr[èe]s|si|au|assez|moins|de|du|le|va|vont|peut|doit|pour)$/i.test(a) ? m : a + ' bat'; })
      .replace(/(^|[^a-zà-ÿ])fr(?:ee|i|y) ?-?b[eêè](?:t|te|tte)s?(?![a-zà-ÿ])/gi, '$1freebet')
      .replace(/(^|[^a-zà-ÿ])b(?:ê|e|è|ai)t(?:te|te|he|h|e)?s? ?-?(?:cl[ie](?:c|ck|k|que|ques|cs|ks|quent|qué)|klik|clique)(?![a-zà-ÿ])/gi, '$1Betclic')
      .replace(/(^|[^a-zà-ÿ])(?:(?:w|v|ou|vou)[iï]n{1,2} ?-?(?:[aàh]|n[aà])+ ?-?m(?:a|e)(?:x|xe|cs|ks|ques?|xx)|ou[iï]e? ?na ?ma(?:x|xe|ks))(?![a-zà-ÿ])/gi, '$1Winamax')
      .replace(/(^|[^a-zà-ÿ])(?:h?un[iy]e?|une) ?-?b[eêè](?:t|te|tte|th)s?(?![a-zà-ÿ])/gi, '$1Unibet')
      .replace(/(^|[^a-zà-ÿ])combiner(?=[ :,])/gi, '$1combiné')
      .replace(/(^|(?:bat|contre|reçoit|psg|sur|et|,) )l'hommes?(?= (?:bat|battent|gagne|gagnent|perd|marque|reçoit|contre|plus|moins|et|\+|-)(?![a-zà-ÿ])|[ ,]*(?:\d|$))/gi, "$1l'OM")
      .replace(/ ?(?:^|[ ,])virgule(?![a-zà-ÿ]) ?/gi, ', ').replace(/([^\d\s,]) point\.?$/i, function (m, c, i, s) { return /(?:^|[^a-zà-ÿ])une?$/i.test(s.slice(0, i + 1)) ? m : c; }).replace(/ ,/g, ',');
  }
  /* Un pari raconté plutôt que dicté : « il va marquer », « Embiid met 25 points », « perd pas », « dépasse les 25 points ». Les verbes dont on se
     sert pour ça : l'infinitif, puis il et ils au présent, et le début du futur, quand la règle ne les donne pas. */
  var VERBES = {}, DITS = {};
  ('gagner marquer remporter emporter imposer qualifier encaisser passer planter claquer signer scorer délivrer donner distribuer réaliser taper dépasser terminer éliminer dominer écraser incliner rester choper ' +
    'cadrer tirer tenter rentrer capter gober lâcher balancer aligner compiler cumuler boucler récolter décrocher arracher tourner valider coller empiler enchaîner ramasser plier expédier frapper atomiser corriger surprendre:surprend,surprennent ' +
    'mener:mène,mènent régler:règle,règlent concéder:concède,concèdent céder:cède,cèdent récupérer:récupère,récupèrent perdre:perd,perdent battre:bat,battent mettre:met,mettent faire:fait,font,fer prendre:prend,prennent ' +
    'inscrire:inscrit,inscrivent envoyer:envoie,envoient,enverr recevoir:reçoit,reçoivent,recevr réussir:réussit,réussissent sortir:sort,sortent servir:sert,servent finir:finit,finissent ouvrir:ouvre,ouvrent ' +
    'obtenir:obtient,obtiennent,obtiendr commettre:commet,commettent écoper provoquer subir:subit,subissent laisser ' +
    'offrir:offre,offrent tenir:tient,tiennent,tiendr avoir:a,ont,aur être:est,sont,ser aller:va,vont,ir').split(' ').forEach(function (x) {
    var m = x.split(':'), inf = m[0], p = (m[1] || inf.slice(0, -1) + ',' + inf.slice(0, -1) + 'nt').split(','), cle = M.plat(inf), fut = p[2] || cle.replace(/e$/, '');
    VERBES[cle] = p;
    DITS[cle] = [p[0], p[1], fut + 'a', fut + 'ont'].map(M.plat);
  });
  /** « perdent » → « perd », « mèneront » → « mènera » : le singulier de chaque pluriel. */
  var UN = {};
  Object.keys(DITS).forEach(function (v) { UN[DITS[v][1]] = DITS[v][0]; UN[DITS[v][3]] = DITS[v][2]; });
  'egalisent:egalise affrontent:affronte affronteront:affrontera rencontrent:rencontre jouent:joue joueront:jouera descendent:descend montent:monte atteignent:atteint'.split(' ').forEach(function (x) { x = x.split(':'); UN[x[0]] = x[1]; });
  var PLURIEL = '(^|[^a-z0-9-])(' + Object.keys(UN).sort(function (x, y) { return y.length - x.length; }).join('|') + ')(?![a-z0-9\'-])';
  /** Les formes de ces verbes (« marque », « marquent », « marquera », « marqueront »), à mettre dans une expression. */
  function formes(infs) { return '(?:' + [].concat.apply([], infs.split(' ').map(function (v) { return DITS[v]; })).sort(function (x, y) { return y.length - x.length; }).join('|') + ')'; }
  var PARLE = (function () {
    var A = '(^|[^a-z0-9\'-])', B = '(?![a-z0-9\'-])', N = '\\d+(?:\\.\\d+)?', INF = '(' + Object.keys(VERBES).sort(function (x, y) { return y.length - x.length; }).join('|') + ')';
    // Ce qu'il fait de ses points, de ses buts : « met », « fait », « plante », « prend »…
    var FAIT = formes('mettre faire planter claquer inscrire signer envoyer scorer marquer prendre delivrer donner distribuer recevoir reussir realiser taper sortir servir rentrer choper gober capter lacher balancer aligner compiler cumuler recolter decrocher arracher offrir avoir valider coller empiler enchainer ramasser recuperer obtenir commettre') + '(?: (?:encore|au total))?';
    var COMBIEN = '(?:(?:au (?:moins|plus|minimum|maximum)|minimum|maximum|plus de|moins de|over|under|\\+ ?(?:de)?|- ?de) ?)?' + N + '(?: ?\\+)?(?: (?:ou|et) (?:plus|moins))?';
    var CHOSE = '(?:points?|pts|rebonds?|rebs?|passes?|assists?|asts?|contres?|interceptions?|steals?|blocks?|(?:paniers?|tirs?|shoots?)(?: (?:a |de )?(?:3|trois)(?: ?(?:points?|pts))?| cadres?)?|(?:3|trois)[ -]?(?:points?|pts)|aces?|doubles? fautes?|fautes?|yards?|touchdowns?|tds?|receptions?|kills?|hits?|strike ?outs?|home ?runs?|plaquages?|breaks?|corners?|jeux|games|dunks?)' + B;
    var PALIERS = '(?:les |la barre (?:de |des )?|le cap (?:de |des )?)?(?=\\d)';
    function rx() { return new RegExp(A + '(?:' + [].slice.call(arguments).join('') + ')'); }
    return {
      quantite: new RegExp('^' + COMBIEN), chose: new RegExp('^' + CHOSE),
      ilya: rx('(?:il )?(?:(n\')?y ?\'?(?:a|aura|aurait)|(?:(ne )?(?:va|devrait|doit|peut|pourrait)( pas)? y avoir))( pas)? (?=(?:bien |encore )?(?:(?:plus|moins) (?:de |d\')|au (?:moins|plus)|une? |\\d|aucune? |de |d\'|pas de ))'),
      va: rx('(?:(ne |n\')?(va|vont|devrait|devraient|doit|doivent|peut|peuvent|pourrait|pourraient|saura|sauront)( pas| jamais)?|()(est|sont)() (?:capables? de|en passe de|(?:bien )?partie?s? pour))(?: (?:bien|encore|aussi|quand meme|donc|largement|pouvoir|reussir a|peut-etre))* ((?:s\'|se |l\'|en )?)', INF, B),
      qui: new RegExp('([a-z0-9.)]) ?,? (?:qui|lui,?|il|elle|ils|elles) (?=(?:ne |n\')?(?:s\'|se |l\'|en )?(?!(?:a|ont|va|vont|ira|iront|est|sont|sera|seront)(?![a-z]))' + formes(Object.keys(VERBES).join(' ')) + B + ')'),
      sansNe: rx('((?:s\'|se |l\')?)(', formes('gagner perdre marquer encaisser battre prendre remporter emporter imposer qualifier passer mettre faire conceder depasser mener'), ')( pas| jamais| aucune?)', B),
      prendPas: rx('ne (prend(?:ra)?|concede(?:ra)?|(prennent|prendront|concedent|concederont)) (?:pas|jamais|aucun)(?: (?:de |un |le moindre |un seul )?)? ?buts?', B),
      pasDeux: /(^|[^a-z0-9'-])les (?:deux|2)(?: joueu(?:rs|ses))? (?:ne |n')?(?:gagn|pren|remport)[a-z]* pas (?:chacune? )?(?:au moins )?(?:un|1|de|leur) set(?=$|[^a-z0-9'-])/g,
      ecope: rx(formes('ecoper'), ' (?:de |d\')'),
      cedeBut: rx(formes('conceder prendre lacher ceder laisser'), ' (?=(?:', COMBIEN, '|(?:(?:au moins|minimum) )?(?:un|1)(?: seul| petit)?) buts?', B, ')'),
      cedeSet: rx(formes('conceder lacher ceder laisser'), ' (?=(?:(?:pas|jamais) )?(?:', COMBIEN, '|(?:au moins )?une?|le moindre|aucun|de|le (?:1er|premier|2e|3e|dernier))(?: seul)? sets?', B, ')'),
      cedeJeux: rx(formes('perdre conceder lacher ceder'), ' (?=', COMBIEN, ' ?(?:jeux|games)', B, ')'),
      corners: rx(formes('obtenir tirer frapper provoquer gagner remporter'), ' (?=(?:', COMBIEN, '|(?:au moins )?un|le (?:plus|moins)(?: grand nombre)? de) ?corners?', B, ')'),
      unBut: rx(FAIT, ' (?:(?:au moins|minimum) )?(?:un|1|son)(?: (?:petit|beau|joli))? but', B, '(?! (?:contre (?:son|leur) camp|csc|d\'(?:ecart|avance)|de (?:plus|moins|retard)|ou|et plus|encaisse|refuse|annule))(?: minimum)?'),
      desButs: rx(FAIT, ' (?=', COMBIEN, ' (?:buts?|essais?)', B, ')'),
      butOuPasse: rx(FAIT, ' (?:un |1 )?but ou (?:', FAIT, ' )?(?:une |1 )?passe(?: de(?:cisive)?)?', B),
      premier: rx(FAIT, ' (?:le |son |un )?(?:1er|premier) (but|essai)', B),
      double: rx('(?:', FAIT, '|auteur)(?: d\'| de)? ?(?:un |le |son |1 )?(double|triple|quadruple|hat-?trick|coup du chapeau)(?![a-z0-9\'-]| (?:double|fautes?|chance))'),
      triple: rx(FAIT, ' (?:un |le |son |1 )?(?=(?:triple|double)[ -]double', B, ')'),
      carton: rx(FAIT, ' (?:(?:au moins )?(?:une? |1 |son |sa |le ))?(?:(?:carton |biscotte |avertissement )?(jaune|rouge)|carton|biscotte|avertissement)', B),
      averti: rx('(?:(?:est |sera |etre )|(?:se (?:fait|fera|prend|prendra) ))?averti(?:e|s|es)?', B),
      jaune: rx('(?:(?:un |1 |le )?jaune (?=(?:pour|de) )|(jaune)(?= *(?:$|[,;+.]|(?:et|ou|ce soir|a|chez|contre|dans) )))'),
      passe: rx('(?:', FAIT, ' )?(?:(?:au moins )?(?:une |1 |sa ))?(?:passe (de|d|dec|decisive)|assist|offrande|caviar)', B),
      passes: rx('passes (de|d|dec)', B),
      essai: rx('(?:', FAIT, ' (?:(?:au moins )?(?:un |1 |son ))essai|(?:va|ira|vont) a l\'essai|aplati(?:t|ssent|ra)(?: (?:un |son |1 )?essai)?)', B),
      compte: rx(FAIT, ' (?=', COMBIEN, ' ?', CHOSE, ')'),
      palier: rx(FAIT, ' (?=(?:plus de |moins de |au (?:moins|plus) |over |under )', N, '(?![\\d.]| ?(?:€|%|h\\b|euros?|min|balles?|sets?|ans?|buts?|essais?)))'),
      trois: rx('(', COMBIEN, ') ?(?:3|trois)[ -](?:points?|pts)', B),
      auSet: rx('(?:(?:ca|il|elle|ils|elles|on|le match) )?(ne |n\')?(va|vont|ira|iront|aille|aillent|(?:va|vont) aller)( pas| jamais)?(?: bien| encore)? (?:jusqu\')?au (?:(3|4|5)(?:e|eme)|(troisieme|quatrieme|cinquieme)) (?:set|manche)', B),
      setOui: rx('(?:un |le )?(3|4|5)(?:e|eme) (?:set|manche) ?:? ?(oui|non)', B),
      tirs: rx('(?:(?:(', formes('cadrer'), ')|(', formes('tirer tenter frapper'), ')|', FAIT, ') )?(?:(', COMBIEN, ')|((?:au moins |minimum )?)une?) (?:(fois)|(?:tir|frappe)s?)( cadree?s?)?(?! (?:au but|cadre))', B),
      tirCadre: rx('(?:', FAIT, ' )?(?:tir|frappe) cadree?', B),
      plante: rx('(?:plante|plantera|score|scorera)(?= *(?:$|[,;+.)]|(?:et|ou|ce soir|demain|contre|chez|face) ))'),
      finit: rx('(?:en )?', formes('finir terminer plier regler expedier boucler gagner emporter imposer passer'), '(?: (?:ca|le match|l\'affaire|la rencontre|son match|la partie|le truc))? en (2|3)(?: petite?s?)? (?:sets?|manches?)(?: secs?| seches?)?', B),
      batPas: rx('ne (bat|battra|battent|battront) (?:pas|jamais) (?!(?:de|en|sur|au|aux|a|a la|avec|par|sans|plus|moins)\\b|\\d)'),
      finitA: rx(formes('finir terminer tourner etre rester'), ' (?:a|avec) (?=(?:plus de |moins de |au (?:moins|plus) )?', N, '(?: ?\\+)?(?: (?:ou|et) plus)? ?', CHOSE, ')'),
      depassePas: rx('ne ', formes('depasser'), ' (?:pas|jamais) ', PALIERS), depasse: rx(formes('depasser'), ' ', PALIERS),
      dessus: rx('(?:', formes('rester etre finir terminer passer tourner'), ' )?(?:a )?au[- ]dessus (?:de |des )', PALIERS), dessous: rx('(?:', formes('rester etre finir terminer passer tourner'), ' )?(?:a )?(?:(?:en|au)[- ]dessous (?:de |des )', PALIERS, '|sous (?:les |la barre (?:de |des )?)(?=\\d)|sous (?=\\d))'),
      marquer: new RegExp('(^|[^a-z0-9\'.-])([a-z0-9\'.-]+) (?:a |pour )?marquer' + B), buteurEn: rx('buteur en (?:1er|premier)', B), etat: rx('(?:est|sera|sont|seront) (?=(?:buteurs?|passeurs?|qualifie|vainqueur))')
    };
  })();
  /** Remplace dans le texte écrit ce que rx trouve dans le texte à plat (de la même longueur). f(m, avant, écrit, après) rend ce qu'on met à la place ; null : rien. */
  function reecrit(t, rx, f) {
    var g = new RegExp(rx.source, 'g'), p = M.plat(t), out = '', i = 0, m, r;
    while ((m = g.exec(p))) {
      if (!m[0]) { g.lastIndex++; continue; }
      r = f(m, p.slice(0, m.index) + (m[1] && m[1].length === 1 ? m[1] : ''), t.substr(m.index, m[0].length), p.slice(m.index + m[0].length));
      if (r == null) { g.lastIndex = m.index + 1; continue; }
      out += t.slice(i, m.index) + r; i = m.index + m[0].length;
    }
    return i ? out + t.slice(i) : t;
  }
  /* « Les Parisiens », « les Marocaines », « les Canaris », « les Lions de l'Atlas » : leur ville, leur pays ou leur club. Au pluriel, avec son article : « le Français »,
     « un Parisien » est quelqu'un. Un nom que deux équipes se partagent n'y est pas : « les Madrilènes », « les Milanais », « les Canadiens » (Montréal), « les Reds » (js/noms.js). */
  var HABITANTS = 'Paris=parisien|Marseille=marseillais,phoceen|Lyon=lyonnais|Lille=lillois|Monaco=monegasque|Nice=nicois|Lens=lensois|Rennes=rennais|Nantes=nantais|Bordeaux=bordelais|Toulouse=toulousain|Montpellier=montpellierain|' +
      'Strasbourg=strasbourgeois|Brest=brestois|Reims=remois|Saint-Étienne=stephanois|Auxerre=auxerrois|Angers=angevin|Le Havre=havrais|Lorient=lorientais|Metz=messin|Clermont=clermontois|Troyes=troyen|Caen=caennais|Guingamp=guingampais|' +
      'Dijon=dijonnais|Nîmes=nimois|Amiens=amienois|Ajaccio=ajaccien|Bastia=bastiais|Nancy=nanceien|Sochaux=sochalien|Le Mans=manceau|Grenoble=grenoblois|Dunkerque=dunkerquois|Annecy=annecien|Laval=lavallois|Rodez=ruthenois|Toulon=toulonnais|' +
      'La Rochelle=rochelais|Bayonne=bayonnais|Pau=palois|Castres=castrais|Perpignan=perpignanais|Montauban=montalbanais|Vannes=vannetais|Brive=briviste|Cholet=choletais|Limoges=limougeaud|Villeurbanne=villeurbannais|Le Portel=portelois|Nanterre=nanterrien|' +
      'Chambéry=chamberien|Tours=tourangeau|Chaumont=chaumontais|Poitiers=poitevin|Bayern=bavarois,munichois|FC Barcelone=barcelonais,blaugrana|Naples=napolitain|Bologne=bolognais|Gênes=genois|Florence=florentin|Bergame=bergamasque|Rome=romain',
    PEUPLES = 'France=francais|Angleterre=anglais|Espagne=espagnol|Allemagne=allemand|Italie=italien|Portugal=portugais|Belgique=belge|Pays-Bas=neerlandais,hollandais|Brésil=bresilien|Argentine=argentin|Croatie=croate|Maroc=marocain|Algérie=algerien|Tunisie=tunisien|' +
      'Sénégal=senegalais|Côte d\'Ivoire=ivoirien|Cameroun=camerounais|Nigeria=nigerian|Égypte=egyptien|Mali=malien|Ghana=ghaneen|RD Congo=congolais|Burkina Faso=burkinabe|Afrique du Sud=sud-africain|Gabon=gabonais|Suisse=suisse|Autriche=autrichien|Danemark=danois|' +
      'Suède=suedois|Norvège=norvegien|Finlande=finlandais|Islande=islandais|Pologne=polonais|République tchèque=tcheque|Slovaquie=slovaque|Slovénie=slovene|Hongrie=hongrois|Roumanie=roumain|Bulgarie=bulgare|Serbie=serbe|Bosnie-Herzégovine=bosnien|Albanie=albanais|' +
      'Grèce=grec|Turquie=turc|Ukraine=ukrainien|Géorgie=georgien|Écosse=ecossais|Irlande=irlandais|Pays de Galles=gallois|États-Unis=americain|Mexique=mexicain|Uruguay=uruguayen|Colombie=colombien|Chili=chilien|Pérou=peruvien|' +
      'Équateur=equatorien|Paraguay=paraguayen|Japon=japonais|Corée du Sud=sud-coreen,coreen|Australie=australien|Nouvelle-Zélande=neo-zelandais|Fidji=fidjien|Samoa=samoan|Tonga=tongien|Arabie saoudite=saoudien|Qatar=qatari,qatarien|Iran=iranien|Chine=chinois|' +
      'Israël=israelien|Luxembourg=luxembourgeois|Kosovo=kosovar|Monténégro=montenegrin|Macédoine du Nord=macedonien|Lituanie=lituanien|Lettonie=letton|Estonie=estonien',
    SURNOMS = 'France=bleus;bleues|Canada=;canadiennes|Nantes=canaris|Lorient=merlus|Lille=dogues|Lens=sang et or|Nice=aiglons|Lyon=gones|Marseille=olympiens|Bordeaux=girondins|Montpellier=pailladins|Nîmes=crocos,crocodiles|Le Havre=ciel et marine|Metz=grenats|' +
      'Sochaux=lionceaux|Saint-Étienne=verts;vertes|OL Lyonnes=;lyonnes|Maroc=lions de l\'atlas;lionnes de l\'atlas|Algérie=fennecs|Tunisie=aigles de carthage|Sénégal=lions de la teranga;lionnes de la teranga|Côte d\'Ivoire=elephants|' +
      'Cameroun=lions indomptables;lionnes indomptables|Nigeria=super eagles;super falcons|Égypte=pharaons|Mali=aigles du mali|Burkina Faso=etalons|Ghana=black stars|RD Congo=leopards|Springboks=boks|Afrique du Sud=bafana bafana|Belgique=diables rouges|' +
      'Italie=azzurri;azzurre|Brésil=auriverde,auriverdes|Argentine=albiceleste,albicelestes|Pays-Bas=oranje,oranjes|Angleterre=three lions;lionesses|All Blacks=blacks|Nouvelle-Zélande=;black ferns|' +
      'Arsenal=gunners|Manchester United=red devils|Manchester City=citizens,cityzens,skyblues,sky blues|Newcastle=magpies|West Ham=hammers|Everton=toffees|Aston Villa=villans|Leicester=foxes|Brighton=seagulls|Fulham=cottagers|' +
      'Bournemouth=cherries|Brentford=bees|Real Madrid=merengues,madridistas|FC Barcelone=blaugranas,catalans,culers,cules|Atlético Madrid=colchoneros,rojiblancos|Séville=sevillans|Dortmund=borussen|Juventus=bianconeri|AC Milan=rossoneri|' +
      'Inter Milan=nerazzurri,interistes|AS Rome=giallorossi|Lazio Rome=laziales,biancocelesti|Fiorentina=violas|Ajax=ajacides|Toulouse=violets',
    D_ICI = {}, GENS = {}, DES_GENS, UN_GENS;
  [HABITANTS, PEUPLES].forEach(function (s, pays) {
    s.split('|').forEach(function (l) {
      var p = l.split('=');
      p[1].split(',').forEach(function (h) {
        D_ICI[h + (/eau$/.test(h) ? 'x' : /s$/.test(h) ? '' : 's')] = [p[0], '', pays];
        // « Belges », « Suisses » : les hommes, sauf si la phrase dit le contraire.
        var f = /e$/.test(h) ? '' : /en$/.test(h) ? h + 'ne' : /eau$/.test(h) ? h.slice(0, -3) + 'elle' : /grec$/.test(h) ? 'grecque' : /turc$/.test(h) ? 'turque' : h + 'e';
        if (f) D_ICI[f + 's'] = [p[0], 'f', pays];
        GENS[h] = 1; if (f) GENS[f] = 1;
      });
    });
  });
  SURNOMS.split('|').forEach(function (l) {
    var p = l.split('=');
    p[1].split(';').forEach(function (x, i) { x.split(',').forEach(function (h) { if (h) D_ICI[h] = i && !/lyonnes/.test(h) ? [p[0], 'f'] : [p[0], '']; }); });
  });
  function tousCeux(l) { return '(' + Object.keys(l).sort(function (x, y) { return y.length - x.length; }).join('|') + ')(?![a-z0-9\'-])'; }
  DES_GENS = new RegExp('(^|[^a-z0-9\'-])(?:(les|des|aux|ces|nos|vos|mes) )?' + tousCeux(D_ICI));
  UN_GENS = new RegExp('(^|[^a-z0-9\'-])(le |la |l\'|du |de la |de l\'|au |a la |a l\')' + tousCeux(GENS) + ' (?=[a-z])');
  var BASEBALL = '(?:les |des |aux )?(?:[a-z. ]+ )?(?:yankees|dodgers|sox|cubs|braves|astros|phillies|padres|blue jays|mariners|guardians|orioles|giants|diamondbacks|athletics|reds|rockies|tigers|royals|angels|marlins|brewers|twins|pirates|cardinals|rays|rangers|nationals)',
    BASEBALL_AVANT = new RegExp('(?:^|[^a-z0-9])' + BASEBALL + ' ?(?:-|\\/|contre|vs\\.?|bat(?:tent)?|perd(?:ent)? contre) ?$'), BASEBALL_APRES = new RegExp('^ ?(?:-|\\/|contre|vs\\.?|bat(?:tent)?|(?:perd|gagne)(?:nt)? contre) ?' + BASEBALL + '(?![a-z0-9])');
  function habitants(t, noms) {
    /** Le nom de quelqu'un, juste après : 2, un joueur d'un sport d'équipe ; 1, un autre ; 0 : personne. */
    function quelquun(suite) {
      var it = /^[a-zà-ÿ]/i.test(suite) && noms.reperer(M.plat(suite), arret, suite)[0];
      if (it && it.i === 0 && !it.flou) return estEquipe(it) ? 0 : it.l.every(function (e) { return e.x.genre === 'joueur'; }) ? 2 : 1;
      return /^[A-ZÀ-Þ][a-zà-ÿ]/.test(suite) && !arret(M.plat(suite.split(/[ ,;:.]/)[0])) ? 1 : 0;
    }
    // « Les Mets battent les Yankees », « Mets - Yankees » : l'équipe de New York, pas « je mets 10 € ».
    t = reecrit(t, /(^|[^a-z0-9'-])(les |des |aux )?((?:new york |ny )?)mets(?![a-z0-9'-])/, function (m, av) {
      var suite = M.plat(t).slice(av.length + m[0].length - m[1].length);
      if (!m[3] && (m[2] ? /(?:^|[^a-z])(?:je|tu|il|elle|on) $/.test(av) : !BASEBALL_AVANT.test(av) && !BASEBALL_APRES.test(suite))) return null;
      return m[1] + (m[2] || '') + 'NYMets';
    });
    // « Les handballeuses françaises » : les Françaises du hand.
    t = reecrit(t, /(^|[^a-z0-9'-])(handballeu|basketteu|volleyeu|footballeu|hockeyeu|rugby)(?:rs|ses|men|women) ([a-z-]+s)(?![a-z0-9'-])/, function (m, av, brut) {
      return m[1] + brut.slice(brut.lastIndexOf(' ') + 1) + ' du ' + { handballeu: 'hand', basketteu: 'basket', volleyeu: 'volley', footballeu: 'foot', hockeyeu: 'hockey', rugby: 'rugby' }[m[2]];
    });
    // « Le Français Humbert bat l'Italien Sinner » : Humbert, Sinner.
    t = reecrit(t, UN_GENS, function (m, av) { return quelquun(t.slice(av.length + m[0].length - m[1].length)) ? m[1] + (/^d/.test(m[2]) ? 'de ' : /^a/.test(m[2]) ? 'à ' : '') : null; });
    return reecrit(t, DES_GENS, function (m, av) {
      var suite = t.slice(av.length + m[0].length - m[1].length), d = D_ICI[m[3]], eux;
      // Sans article, « Bleus - Maroc », « victoire Bleus » ; pas « Français - Anglais », ni « cartons verts ».
      if (!m[2] && (/(?:ais|ois)$/.test(m[3]) || !/(?:^|[-:,;(\/+&] ?|(?:^|[^a-z])(?:sur|victoire|contre|vs|et|face aux?|chez|pour) )$/.test(av))) return null;
      // « Un des Français », « le meilleur des Français » : des joueurs, pas l'équipe.
      if (m[2] === 'des' && /(?:^|[^a-z])(?:une?|deux|trois|\d+|aucune?|meilleure?s?|premiere?s?|1er|1re|derniere?s?|plupart|chacune?|tous|toutes) $/.test(av)) return null;
      // « Les Français Humbert et Fils gagnent » : eux. « Les Bleus Mbappé et Dembélé marquent » : eux, et c'est un match des Bleus.
      eux = suite.charAt(0) === ' ' ? quelquun(suite.slice(1)) : 0;
      if (eux === 1 || (eux && d[2])) return m[1];
      return m[1] + (m[2] === 'aux' ? 'à ' : m[2] === 'des' && !/(?:^|[^a-z])(?:contre|face a|sur|devant|par|avec|pour|chez) $/.test(av) ? 'de ' : '') + d[0] + (d[1] ? ' féminines' : '');
    }).replace(/ {2,}/g, ' ').trim();
  }
  /** Le même pari, dit comme les bookmakers : « il va marquer » → « marque », « met 25 points » → « 25 points », « perd pas » → « ne perd pas ». */
  function parle(t) {
    var P = PARLE;
    if (!/[a-zà-ÿ]/i.test(t)) return t;
    /** « Je mets », « on fait » : celui qui parle, pas celui sur qui il parie. */
    function lui(av) { return !/(?:^|[^a-z])(?:je|j'|tu|on|nous|vous|ca|cela)[ ]?$/.test(av); }
    function ne(verbe) { return /^[aeiouyhéèê]/i.test(verbe) ? 'n\'' : 'ne '; }
    // « de 2 à 3 buts », « Embiid à plus de 24,5 points » : ce « à » n'est pas un verbe.
    function change(rx, par) {
      t = reecrit(t, rx, function (m, av, brut, ap) {
        var x = brut.slice(m[1].length);
        return !lui(av) || /^à /i.test(x) || (/^a /.test(x) && /\d ?$/.test(av)) ? null : typeof par === 'function' ? par(m, av, brut, ap) : m[1] + par;
      });
    }
    // « il y aura plus de 2,5 buts », « y'a pas de but ».
    change(P.ilya, function (m, av, brut, ap) { var non = m[2] || m[3] || m[4] || m[5]; return !non ? m[1] : /^plus de \d/.test(ap) ? null : m[1] + (/^(?:aucun|pas)/.test(ap) ? '' : 'pas '); });
    // « Sinner va au 3e set » : il y en aura trois ; il ne le gagne pas forcément.
    change(P.auSet, function (m) { return m[1] + (/^(?:vont|iront|aillent)/.test(m[3]) ? 'jouent ' : '') + (m[2] || m[4] ? 'moins' : 'plus') + ' de ' + ((+m[5] || { troisieme: 3, quatrieme: 4, cinquieme: 5 }[m[6]]) - 1) + ',5 sets'; });
    // « 3e set : oui » ; pas « tie-break dans le 4e set : oui », ni « gagne le 3e set : oui ».
    change(P.setOui, function (m, av) { return /(?:^|[^a-z])(?:dans|au|du|de|tie|break|gagn\w*|remport\w*|vainqueur|score|jeux|aces?|perd\w*|handicap)(?![a-z])[^,;]*$/.test(av) ? null : m[1] + (m[3] === 'oui' ? 'plus' : 'moins') + ' de ' + (m[2] - 1) + ',5 sets'; });
    change(P.va, function (m) {
      var v = VERBES[m[9]][/^(?:vont|sont|.*ent$|sauront)/.test(m[3] || m[6]) ? 1 : 0], non = m[2] || m[4];
      return m[1] + (non ? ne(m[8] || v) : '') + m[8] + v + (non ? ' pas' : '');
    });
    // « Dembélé qui marque », « Dembélé il marque » ; pas « l'équipe qui marque en premier », ni « quand il marque ».
    t = reecrit(t, P.qui, function (m, av, brut, ap) {
      var mot = (/([a-z0-9.']+)$/.exec(av) || [])[1] || '';
      return /^(?:equipes?|joueurs?|joueuses?|celui|celle|ceux|celles|ce|personne|club|camp|un|une|et|ou|mais|puis|quand|si|que|qu|comme|car|parce|donc|alors|lequel)$/.test(mot) && !/(?:^|[^a-z0-9])(?:deux|2) equipes$/.test(av) ? null : brut.charAt(0) + ' ';
    });
    change(P.sansNe, function (m, av, brut, ap) {
      if (/(?:^|[^a-z])ne ?$/.test(av) || (/^ de buts?\b/.test(ap) && !/^(?:marqu|encaiss|pren|met|conced)/.test(m[3]))) return null;
      return m[1] + ne(m[2] || m[3]) + brut.slice(m[1].length);
    });
    change(P.prendPas, function (m) { return m[1] + 'n\'encaisse' + (m[3] ? 'nt' : '') + ' pas'; });
    // « Écope de 3 cartons » : il les prend. « Concède un but », « prend un but » : il l'encaisse ; « lâche un set » : il le perd. « Perd moins de 8,5 jeux » : pas
    // une défaite, les jeux qu'il laisse à l'autre. « Obtient 5 corners » : il les a.
    function ils(m) { return /^\S*(?:nt|ront) /.test(m[0].slice(m[1].length)); }
    function combien(ap) { return parseFloat((/\d+(?:\.\d+)?/.exec(ap) || [0])[0]); }
    change(P.pasDeux, function (m) { return m[1] + 'les deux gagnent un set : non'; });
    change(P.ecope, function (m) { return m[1] + (ils(m) ? 'prennent ' : 'prend '); });
    change(P.cedeBut, function (m) { return m[1] + (ils(m) ? 'encaissent ' : 'encaisse '); });
    change(P.cedeSet, function (m) { return m[1] + (ils(m) ? 'perdent ' : 'perd '); });
    change(P.cedeJeux, function (m, av, brut, ap) { return combien(ap) < 16 ? m[1] + (ils(m) ? 'laissent ' : 'laisse ') : null; });
    change(P.corners, function (m, av, brut, ap) { return /^(?:gagn|remport)/.test(m[0].slice(m[1].length)) && combien(ap) > AU_MATCH.corners ? null : m[1] + (ils(m) ? 'ont ' : 'a '); });
    change(P.butOuPasse, 'buteur ou passeur'); change(P.premier, function (m) { return m[1] + 'marque le premier ' + m[2]; });
    change(P.unBut, function (m, av, brut) { return m[1] + (/^\S*(?:nt|ront) /.test(m[0].slice(m[1].length)) ? 'marquent' : 'marque'); });
    change(P.desButs, function (m) { return m[1] + (/^\S*(?:nt|ront) /.test(m[0].slice(m[1].length)) ? 'marquent ' : 'marque '); });
    change(P.double, function (m, av, brut) { return m[1] + ({ double: 'doublé', triple: 'triplé', quadruple: 'quadruplé' }[m[2]] || m[2]); });
    change(P.triple, '');
    change(P.passe, function (m, av, brut) { return m[2] === 'de' && !/é$/i.test(brut) ? null : m[1] + 'passe décisive'; });
    t = reecrit(t, P.passes, function (m, av, brut) { return m[2] === 'de' && !/é$/i.test(brut) ? null : m[1] + 'passes décisives'; });
    change(P.carton, function (m) { return m[1] + 'carton' + (m[2] ? ' ' + m[2] : /biscotte|avertissement/.test(m[0]) ? ' jaune' : ''); });
    change(P.averti, function (m, av) { return /(?:joueurs?|premier|1er|2e|dernier) $/.test(av) ? null : m[1] + 'carton jaune'; });
    change(P.jaune, function (m, av) { return /(?:^|[^a-z])(?:cartons?|maillots?|le|la|les|dossard|drapeau|une?) $/.test(av) || (m[2] && !/[a-z]{3} $/.test(av)) ? null : m[1] + 'carton jaune' + (m[2] ? '' : ' '); });
    change(P.essai, 'marque un essai');
    change(P.depassePas, 'moins de '); change(P.depasse, 'plus de '); change(P.dessus, 'plus de '); change(P.dessous, 'moins de '); change(P.finitA, '');
    // « Cadre 2 tirs », « tire 3 fois », « une frappe cadrée », « tir cadré » : 2 tirs cadrés, 3 tirs, 1 tir cadré. « Marque 3 fois » : des buts.
    change(P.tirs, function (m, av) {
      if ((m[6] && !m[2] && !m[3]) || (!m[2] && !m[3] && m[4] && !/frappe/.test(m[0])) || /(?:^|[^a-z])(?:pas|sans|jamais) $/.test(av)) return null;
      var n = m[4] ? m[4].replace('.', ',') : (m[5] || '') + '1', s = /(?:^|[^\d,])[01](?:,\d)?$/.test(n) ? '' : 's';
      return m[1] + n + ' tir' + s + (m[2] || m[7] ? ' cadré' + s : '');
    });
    change(P.tirCadre, function (m, av, brut, ap) {
      return /(?:[\d+]|(?:^|[^a-z])(?:une?|plus|moins|pas|sans|aucune?|de|du|des|d'|le|la|ce|par|sur|nombre|total)) ?$/.test(av) || /^[^,;]*?(?:\d ?\+|\d (?:ou|et) plus|plus de \d|moins de \d|au moins)/.test(ap.split(' et ')[0]) ? null : m[1] + '1 tir cadré';
    });
    // « Sinner prend un set », « PSG prend plus de 2 points » : sans ce verbe, ce serait tout le match.
    // « Toulouse inscrit plus de 25 points » : les siens, pas ceux du match. Le verbe reste, pour savoir à qui ils sont (deQui).
    function points(ap) { return /^ ?(?:points?|pts)\b/.test(ap.replace(P.quantite, '')); }
    change(P.compte, function (m, av, brut, ap) { var v = m[0].slice(m[1].length); return points(ap) && !/^(?:pren|recoi|recev)/.test(v) ? m[1] + (/^\S*(?:nt|ront) /.test(v) ? 'marquent ' : 'marque ') : /^(?:prend|prennent)/.test(m[0].slice(m[1].length)) && /^ ?(?:jeux|games)/.test(ap.replace(P.quantite, '')) ? null : m[1] + (/^f\S*(?:nt|ront) /.test(v) && /^ ?(?:jeux|games)/.test(ap.replace(P.quantite, '')) ? (combien(ap) < 16 ? 'gagnent ' : 'jouent ') : /^ ?corners?\b/.test(ap.replace(P.quantite, '')) && combien(ap) > AU_MATCH.corners ? (ils(m) ? 'ont ' : 'a ') : ''); });
    change(P.palier, function (m, av, brut, ap) {
      var v = m[0].slice(m[1].length), quoi = (/^ ?(corner|carton)s?\b/.exec(ap.replace(P.quantite, '')) || [])[1];
      if (points(ap) && /^marque/.test(v)) return null;
      // « Prend plus de 3,5 cartons » : tant que ça pour un camp, son verbe dit que ce sont les siens.
      return quoi && combien(ap) > AU_MATCH[quoi === 'corner' ? 'corners' : 'cards'] ? (/^(?:a|ont) /.test(v) ? null : m[1] + (ils(m) ? 'ont ' : 'a ')) : m[1];
    }); change(P.trois, function (m, av, brut) { return brut.replace(/ ?(?:3|trois)[ -](?:points?|pts)$/i, '') + ' paniers à 3 points'; });
    change(P.finit, function (m) { return m[1] + (/^(?:en )?\S*(?:nt|ront) /.test(m[0].slice(m[1].length)) ? 'gagnent' : 'gagne') + ' en ' + m[2] + ' sets'; });
    change(P.plante, function (m, av) { return /[a-z.] $/.test(av) && !/(?:^|[^a-z])(?:le|un|du|au|de|ce|quel|ouvre|mi-temps) $/.test(av) ? m[1] + 'marque' : null; });
    t = reecrit(t, P.marquer, function (m, av, brut) { return /^(?:equipes?|joueurs?|a|pour|de|sans|va|vont|et|ou|premier|buteur|faire|veut|qui)$/.test(m[2]) || /^[\d.-]/.test(m[2]) ? null : brut.slice(0, m[1].length + m[2].length) + ' marque'; });
    change(P.buteurEn, '1er buteur'); change(P.etat, '');
    change(P.batPas, function (m) { return m[1] + (/^bat(?:tent|tront)$/.test(m[2]) ? 'ne gagnent' : 'ne gagne') + ' pas contre '; });
    return t;
  }
  /**
   * « Les Bleus perdent », « les Lakers ne vont pas perdre » : un seul camp, dit au pluriel ; son verbe se lit au singulier, comme « la France perd ».
   * chacun : « Sinner et Alcaraz gagnent le 1er set », « PSG et Lyon ne perdent pas » : le même pari pour chaque camp, écrit en entier. À faire une fois la
   * mise et la cote retirées. « PSG et Lyon gagnent », sans rien d'autre, « les deux équipes marquent » : decouper() et marches() savent les lire.
   */
  var JOINT = /^ ?(?:\(?@? ?\d{1,2}\.\d{1,2}\)?)? ?(?:,|et|&|\+|\/|ou|puis|ainsi que)? ?(?:et |puis )?(?:(?:pour |de )?(?:les? |la |l')?|du |des |d')$/,
    EN_FACE = /^ ?(?:-|–|\/|contre|vs\.?|v|versus|face aux?)(?: a)? ?(?:les? |la |l')?$/,
    SUBI = /\b(?:contre|chez|a|au|aux|sur|face aux?|bat|battent|battra|battront|domine\w*|elimine\w*|affronte\w*|recoit|recoivent) (?:les? |la |l')?$/,
    // « 10 euros sur PSG et Lens » : ce qu'on joue, pas un adversaire.
    MISE_SUR = /(^ *|  |€|\b(?:euros?|unites?|u|balles|mise|mets|joue|parie|paris?)) ?sur (?=(?:les? |la |l')?$)/,
    PLUSIEURS = /\b(?:freres|soeurs|joueurs|joueuses|buteurs|attaquants|defenseurs|coequipiers|deux|2|equipes|tous|toutes) (?:de |du |des |d'|les |la |l')*$/,
    MARQUE_POINTS = /(^|[^a-z0-9'-])marque(?:nt|ra|ront)? (?=(?:(?:au (?:moins|plus|minimum|maximum)|minimum|maximum|plus de|moins de|over|under|[+-] ?(?:de)?) ?)?\d+(?:\.\d+)?(?: ?\+)?(?: (?:ou|et) (?:plus|moins))? ?(?:points?|pts)\b)/,
    PERSONNE = /^(?:favoris|outsiders|freres|soeurs|visiteurs|locaux|titulaires|supporters|hommes|femmes|filles|jeunes|et|ou|deux|2|equipes)$/,
    // Ce qu'ils gagnent, quand ce n'est pas le match ; et ce qui compte pour eux tous à la fois.
    QUOI = /\b(?:1er|1re|1ere|premier\w*|2e|2eme|deuxieme|seconde?|dernier\w*|mi[- ]?temps|sets?|quarts?|tiers|periode|manche|ecart|encaisser|prolongations?|tirs? au but|au moins|plus de|moins de|les (?:deux|2)|btts|sans|en [2-5]|par|de \d|buts?|points?|jeux)\b|\d ?- ?\d|[+-] ?\d/,
    COMBIEN_DE = /^ (?:en )?(?:(?:au (?:moins|total|plus)|minimum|maximum|plus de|moins de|over|under) )?(\d+(?:\.\d+)?)(?: ?\+)?(?: (?:ou|et) (?:plus|moins))? ?(buts?|points?|pts|essais?|jeux|games|sets?|corners?|cartons?|aces?)\b/,
    TOTAL_DIT = '(?:(?:(?:(?:plus|moins) de|over|under|au moins) |\\+ ?(?=\\d+\\.5 ?(?:buts?|jeux|games|sets?|corners?|cartons?)\\b))\\d+(?:\\.\\d+)?(?: ?(?:buts?|points?|pts|jeux|games|sets?|corners?|cartons?|aces?|essais?)\\b)?|\\d+ ?(?:\\+|ou plus|et plus) ?(?:buts?|points?|pts|jeux|games|sets?|corners?|cartons?|aces?|essais?)\\b|btts\\b)',
    TOTAL_APRES = new RegExp('^ ' + TOTAL_DIT),
    TOTAL_AVANT = new RegExp('(' + TOTAL_DIT + '|les (?:deux|2)(?: equipes)? marquent)( pour)?(?: (?:dans|avec|sur))?(?: (?:(?:le|les|ces|leurs?) (?:matchs?|rencontres?) (?:de |du |des |d\\\'))?)? ?(?:les? |la |l\\\')?$'),
    FIN_DITE = /^ *(?:$|[,;.]|@|(?:a |cotes? (?:a |de |: ?)?)?\d+(?:\.\d+)?(?: ?(?:€|euros?|u\b|unites?))?(?! ?[a-z])|\d+(?:\.\d+)? ?(?:€|euros?|balles|unites?|u\b))/,
    ENSEMBLE = /\b(?:chacun\w*|tous|toutes|ensemble|a (?:eux|elles)|au total|cumule\w*|l'une?)\b/,
    SUITE_MARCHE = /^ ?(?:et|puis|\+|&) (?:(?:le |la )?(?:match|rencontre|partie|1er|1re|1ere|premiere?|2e|2eme|deuxieme|seconde?)\b|plus|moins|au moins|over|under|[+-]|\d|les (?:deux|2)|btts|ne |n'|sans |marque|encaisse|gagne|mene)/;
  /** « Toulouse marque plus de 25 points » : ceux de Toulouse. « LeBron marque 25 points », « Lakers - Celtics marquent plus de 220 points » : sans ce verbe, c'est déjà dit. */
  function deQui(t, noms) {
    var items = null;
    return reecrit(t, MARQUE_POINTS, function (m, av) {
      items = items || noms.reperer(M.plat(t), arret, t);
      var l = items.filter(function (x) { return x.j <= av.length; }), it = l.pop(), y = l.pop();
      if (/\b(?:deux|2)(?: equipes)? $/.test(av)) return null;
      // « Toulouse bat Toulon et marque plus de 25 points » : Toulouse encore.
      return it && estEquipe(it) && (/\b(?:et|puis|mais) *$|,(?: et| puis)? *$/.test(av.slice(it.j)) || (!/\S/.test(av.slice(it.j)) && !(y && EN_FACE.test(av.slice(y.j, it.i))))) ? null : m[1];
    });
  }
  /** « Ruud gagne plus de 8,5 jeux » : les siens, même s'il perd le match. « Sinner gagne plus de 20,5 jeux », sans « et » : il gagne, et le match est long. « Sinner joue 3 sets » : le match. */
  function jeuxDe(t) {
    t = reecrit(t, /(^|[^a-z0-9'-])(?:gagne(?:nt|ra|ront)?|remporte(?:nt|ra|ront)?) (?=(?:(?:(?:au (?:moins|plus)|minimum|maximum|plus de|moins de|over|under) )(?:\d|1[0-5])(?:\.5)?|(?:\d|1[0-5])(?: ?\+| (?:ou|et) (?:plus|moins))) ?(?:jeux|games)\b|(?:\d|1[0-5]) ?(?:jeux|games)(?: ?\+| (?:ou|et) (?:plus|moins)\b))/, function (m) { return m[1]; });
    return reecrit(t, /(^|[^a-z0-9'-])(?:(?:se )?(?:joue|dure|fait)(?:nt|ra|ront)?(?: en)?(?: exactement)? ([2-5]) (?:sets|manches)|([2-5]) (?:sets|manches) (?:joue|dispute)e?s)(?![a-z0-9'-]| (?:(?:ou|et) (?:plus|moins)|gagnante?s|a)\b)/, function (m, av) { return /(?:plus|moins) de $|(?:au (?:moins|plus)|minimum|maximum) $/.test(av) ? null : m[1] + 'match en ' + (m[2] || m[3]) + ' sets'; });
  }
  /** Le programme les fait jouer l'un contre l'autre. l : deux noms ; matchs : ceux du programme. */
  function adversaires(l, matchs) {
    function est(it, m, c) {
      return it.l.some(function (e) { return e.x.match ? e.x.match === m && e.x.camp === c : e.poids > 1 && e.x.genre === 'camp' && e.x.sport === m.sport && !N.individuel(m.sport) && !!BK.Prog && BK.Prog.memeCamp(e.x.nom, c === 'A' ? m.a : m.b); });
    }
    return l.length === 2 && (matchs || []).some(function (m) { return (est(l[0], m, 'A') && est(l[1], m, 'B')) || (est(l[0], m, 'B') && est(l[1], m, 'A')); });
  }
  /** Chacun joue ce soir, mais contre quelqu'un d'autre. */
  function ailleurs(l, matchs) {
    function sien(it) { return (matchs || []).filter(function (m) { return it.l.some(function (e) { return e.x.match ? e.x.match === m : e.poids > 1 && e.x.genre === 'camp' && e.x.sport === m.sport && !N.individuel(m.sport) && !!BK.Prog && (BK.Prog.memeCamp(e.x.nom, m.a) || BK.Prog.memeCamp(e.x.nom, m.b)); }); }); }
    return !adversaires(l, matchs) && l.every(function (it) { return sien(it).length > 0; });
  }
  function accorde(t, noms, chacun, matchs) {
    var p = M.plat(t), rx = new RegExp(PLURIEL, 'g'), faits = [], fin = 0, seul = null, items = null, m, i, j, k, l;
    while ((m = rx.exec(p))) {
      items = items || noms.reperer(p, arret, t).filter(function (it) { return it.l.length && !it.flou; });
      i = m.index + m[1].length; j = i + m[2].length;
      k = i - /(?:\b(?:ne|se|y|en|aussi|encore|toujours|bien|ensuite) |\b[nsl]')*$/.exec(p.slice(0, i))[0].length;
      if ((l = qui())) seul = l.length < 2;
      if (seul && !chacun) faits.push([i, j, un(t.slice(i, j))]);
      else if (l && chacun && !seul && !l.ou) pourChacun(m[2]);
      fin = j;
    }
    if (chacun) sansVerbe();
    return faits.sort(function (x, y) { return y[0] - x[0]; }).reduce(function (s, f) { return s.slice(0, f[0]) + f[2] + s.slice(f[1]); }, t);

    /** « PSG et Lens plus de 2,5 buts », « btts PSG et Lens » : sans verbe, ce nombre vaut pour chacun. L'un contre l'autre ce soir : pour leur match. */
    function sansVerbe() {
      items = items || noms.reperer(p, arret, t).filter(function (it) { return it.l.length && !it.flou; });
      items.forEach(function (it) {
        var s = p.slice(it.j), apres = TOTAL_APRES.test(s), sc = /^ \d{1,3} ?- ?\d{1,3}(?!\d|[.,]\d|[ -]*\d)/.exec(s), m, d, dit;
        if ((!apres && !sc && !FIN_DITE.test(s)) || faits.some(function (f) { return f[0] <= it.j && f[1] >= it.i; })) return;
        k = j = it.j; fin = 0; l = qui();
        if (!l || l.length < 2 || l.ou || !/^ ?(?:et|&)(?: (?:(?:pour |de )?(?:les? |la |l')?|du |des |d'))?$/.test(p.slice(l[l.length - 2].j, it.i)) || !l.every(function (x) { return estEquipe(x) || sportsDe(x).some(N.individuel); })) return;
        // « Victoire du PSG et Alcaraz 2-0 » : le premier a déjà son pari.
        if ((apres || sc) && /\b(?:victoires?|vainqueurs?|gagnants?|succes|defaites?|nuls?|qualifi\w*|buteurs?|btts|handicap|double chance)\b[^,;:]*$/.test(p.slice(0, l[0].i))) return;
        // « PSG et Sinner plus de 20,5 jeux » : pas le même sport, pas le même pari.
        if (!sportsDe(l[0]).some(function (s) { return l.every(function (x) { return sportsDe(x).indexOf(s) !== -1; }); })) return;
        if (apres) { pourChacun(''); return; }
        // « PSG et OM 2-1 » : le score de leur match. « Sinner et Alcaraz 2-0 » : chacun le sien, sauf s'ils s'affrontent.
        if (sc) {
          if (l.length === 2 && (adversaires(l, matchs) || (l.every(estEquipe) && !ailleurs(l, matchs)))) faits.push([l[0].j, l[1].i, ' - ']);
          else l.slice(0, -1).forEach(function (x, n) { faits.push([x.j, x.j, sc[0] + (/^ *$/.test(p.slice(x.j, l[n + 1].i)) ? ',' : '')]); });
          return;
        }
        m = TOTAL_AVANT.exec(p.slice(0, l[0].i));
        if (!m || /[a-z]{3}/.test(p.slice(0, m.index).replace(/^.*[,;:]/, '').replace(/\b(?:euros?|unites?|balles|mise|cote|sur|combine|ticket)\b/g, ' '))) return;
        if (l.length === 2 && adversaires(l, matchs)) { faits.push([l[0].j, l[1].i, ' - ']); return; }
        d = /\d+(?:\.\d+)?/.exec(m[1]);
        dit = (m[2] && /\bbuts?$/.test(m[1]) && d && +d[0] < 2 ? ' marque ' : ' ') + t.slice(m.index, m.index + m[1].length);
        faits.push([m.index, l[0].i, '']);
        l.forEach(function (x, n) { faits.push([x.j, x.j, dit + (n < l.length - 1 && /^ *$/.test(p.slice(x.j, l[n + 1].i)) ? ',' : '')]); });
      });
    }
    /** Le même mot au singulier : sa fin change, le reste garde ses accents et ses majuscules. */
    function un(mot) {
      var a = M.plat(mot), b = UN[a], n = 0;
      while (n < b.length && a.charAt(n) === b.charAt(n)) n++;
      return mot.slice(0, n) + (mot === mot.toUpperCase() ? b.slice(n).toUpperCase() : b.slice(n));
    }
    /** Ceux qui sont le sujet de ce verbe ; [] : un seul, que le site ne connaît pas ; null : on ne sait pas, ou le même que le verbe d'avant (« gagnent et marquent »). */
    function qui() {
      var it = items.filter(function (x) { return x.j <= k && /^ *(?:\(?@? ?\d{1,2}\.\d{1,2}\)? *)?$/.test(p.slice(x.j, k)); }).pop(), x;
      if (!it) {
        var nom = /(?:^|[^a-z0-9'-])les ((?:[a-z0-9.'-]+ ){1,3})$/.exec(p.slice(fin, k)), dits = nom ? nom[1].trim().split(' ') : [];
        if (!nom || dits.some(function (x) { return PERSONNE.test(x); }) || dits.every(arret)) {
          if (!/(?:,|\bet|\bpuis|\bmais|\bou|&|\+) ?$/.test(p.slice(fin, k))) seul = null;
          return null;
        }
        return avec(k - nom[1].length - 4) ? (seul = null) : [];
      }
      if (enFaceDe(it) || PLUSIEURS.test(p.slice(0, it.i))) return (seul = null);
      for (var tous = [it]; (x = avec(tous[0].i)); tous.unshift(x)) if (/\bou\b/.test(p.slice(x.j, tous[0].i))) tous.ou = true;
      // « Trifouilly et PSG gagnent » : deux peut-être, l'un des deux n'est pas connu.
      x = /([a-z0-9'.-]+) ?(?:,|\bet|&|\+|\/|\bou)(?: et)? ?(?:les? |la |l')?$/.exec(p.slice(fin, tous[0].i));
      if (x && !/\d/.test(x[1]) && !arret(x[1]) && !items.some(function (y) { return y.j === fin + x.index + x[1].length; })) return (seul = null);
      // « Krejcikova/Siniakova » : une paire, donc un seul camp.
      return tous.length === 2 && p.slice(tous[0].j, tous[1].i) === '/' && !tous.some(estEquipe) ? [it] : tous;
    }
    /** « Espagne - France les Bleus gagnent » : la France est l'affiche, pas un camp de plus. */
    function enFaceDe(it) { return items.some(function (x) { return x.j <= it.i && EN_FACE.test(p.slice(x.j, it.i)) && (estEquipe(x) || p.slice(x.j, it.i) !== '/'); }); }
    function avec(a) { return items.filter(function (x) { return x.j <= a && x.i >= fin && JOINT.test(p.slice(x.j, a)) && !enFaceDe(x) && !SUBI.test(p.slice(0, x.i).replace(MISE_SUR, '$1 ')); }).pop() || null; }
    /** Ce que dit le verbe, répété après chaque nom. Il va jusqu'à une virgule, une cote, ou le pari d'un autre. */
    function pourChacun(verbe) {
      var gagne = /^(?:gagn|impos|emport|remport)/.test(verbe), f = j, s = p.slice(j), c, q = COMBIEN_DE.exec(s), deux = l.length === 2;
      // « Lakers et Celtics marquent plus de 220,5 points » : aucun des deux n'en marque autant, c'est leur match. L'un contre l'autre ce soir, plus vite encore :
      // « PSG et OM marquent plus de 2,5 buts », « Sinner et Ruud jouent plus de 22,5 jeux » ; « marquent plus de 110,5 points », c'est toujours chacun.
      if (q && deux && !gagne && !/^(?:encaiss|prend|prennent)/.test(verbe) && +q[1] >= pourUnSeul(q[2], adversaires(l, matchs))) { faits.push([l[0].j, l[1].i, ' - '], [k, j, '']); return; }
      function pourUnSeul(u, face) {
        function tous(sport) { return l.every(function (it) { return sportsDe(it, true).indexOf(sport) !== -1; }); }
        return /^p/.test(u) ? (tous('Basketball') ? 160 : face ? 35 : 45) : /^b/.test(u) ? (+q[1] >= 10 ? 45 : tous('Football') ? (face ? 1.5 : 3.5) : 4.5) : /^e/.test(u) ? (face ? 4.5 : 6.5) :
          /^c/.test(u) && !face && !verbe ? Infinity : /^co/.test(u) ? (face ? 6 : 8) : /^ca/.test(u) ? (face ? 2 : 4) : !face ? Infinity : /^s/.test(u) || (!verbe && /^a/.test(u)) ? 0 : verbe ? 16 : 12;
      }
      // Les buteurs, les points d'un joueur : decouper() les partage déjà.
      if (/^(?:inscri|plant|score|ont$|aur|vont$|iront$|affront|rencontr)/.test(verbe) || (/^jou/.test(verbe) && !(q && /^(?:jeux|games|sets?)$/.test(q[2]))) || (/^marqu/.test(verbe) && (!/^ (?:au moins|plus de|moins de|minimum|\d)/.test(s) || (!(q && +q[1] > 1) && adversaires(l, matchs))) && !(deux ? ailleurs(l, matchs) : l.length > 2)) || !l.every(function (it) { return estEquipe(it) || sportsDe(it).some(N.individuel); })) return;
      s = s.slice(0, s.search(/[,;]| (?:@|(?:a|cotes?(?: a| de| :)?) )? ?\d{1,2}\.\d{2}(?![\d.]| ?(?:buts?|sets?|jeux|points?|corners?|cartons?)\b)| (?:@|a |cotes?(?: a| de| :)? ?)\d{1,3}(?:\.\d)?(?![\d.]| ?(?:buts?|sets?|jeux|points?|pts|corners?|cartons?)\b)|$/));
      for (c = / (?:et|puis|\+|&) /g; (m = c.exec(s));) if (!SUITE_MARCHE.test(s.slice(m.index)) || items.some(function (x) { return x.i >= j + m.index && x.i < j + s.length && !/ (?:et|puis|\+|&) /.test(s.slice(m.index + 1, x.i - j)); })) { s = s.slice(0, m.index); break; }
      // « PSG et Lyon perdent contre Nice » : le nom d'en face n'est pas à partager.
      c = items.filter(function (x) { return x.i >= j && x.i < j + s.length; })[0];
      if (c) s = /^(?:perd|inclin)/.test(verbe) ? (/^ (?:pas|jamais)\b/.exec(s) || [''])[0] : null;
      if (s == null || ENSEMBLE.test(s)) return;
      if (gagne && !QUOI.test(s)) {
        // « S'imposent », « remportent leur match » : ils gagnent.
        c = /^ (?:le|la|leurs?|ce) (?:match|rencontre|partie)s?\b/.exec(s);
        if (!/^gagn/.test(verbe) && (c || !/^remport/.test(verbe))) faits.push([k, j + (c ? c[0].length : 0), 'gagnent']);
        return;
      }
      f = j + s.replace(/\s+$/, '').length;
      var dit = reecrit(t.slice(k, f), new RegExp(PLURIEL), function (x, av, brut) { return /(?:deux|2)(?: equipes)? (?:ne )?$/.test(av) ? null : x[1] + un(brut.slice(x[1].length)); });
      l.slice(0, -1).forEach(function (it, n) { faits.push([it.j, it.j, ' ' + dit.replace(/\s+/g, ' ') + (/^ *$/.test(p.slice(it.j, l[n + 1].i)) ? ',' : '')]); });
      faits.push([k, f, dit]);
    }
  }
  /** Ce que les parieurs abrègent à l'anglaise : « PSG win », « Lakers ML », « o2.5 », « CS 2-1 », « AH -1 ». */
  function abrege(t) {
    return t.replace(/(^|[^a-zà-ÿ'-])(?:to )?wins? to nil(?![a-zà-ÿ'-])/gi, '$1gagne sans encaisser').replace(/(^|[^a-zà-ÿ'-])(?:to )?wins? or draw(?![a-zà-ÿ'-])/gi, '$1ou nul').replace(/( ou) (?:qu'il |elle |il )?(?:fait|fasse|fera|font|feront|faire|obtient|arrache|prend)(?: un| le)?(?: match)? nul(?![a-zà-ÿ'-])/gi, '$1 nul').replace(/(^|[^a-zà-ÿ'-])(?:(?:to )?wins?|ml|money ?-?line)(?![a-zà-ÿ'-])/gi, '$1gagne')
      // « PSG DC » ; ni « DC United », ni « Washington DC ».
      .replace(/(^|[^A-Za-zÀ-ÿ'-])DC(?![A-Za-zÀ-ÿ'-]| ?(?:United|Power|Defenders))/g, function (m, a, i, t) { return /washington ?$/i.test(t.slice(0, i)) ? m : a + 'double chance'; })
      .replace(/(^|[\s(,;:+])([ou])(\d{1,3}[.,](?:5|25|75))(?![\d.,])/gi, function (m, a, s, n) { return a + (/o/i.test(s) ? 'over ' : 'under ') + n; })
      // « PSG - OM 1 + BTTS », « 1 + +2,5 » : « 1 et … », pas « 1+ ».
      .replace(/([^\d\s][ :(]+[12NX]) ?\+ ?(?=(?:btts|les deux|over|under|plus de|moins de)(?![a-zà-ÿ])|[+-]\d)/gi, '$1 et ')
      // « Sinner gagne et +20,5 jeux » : deux paris, comme « et plus de 20,5 jeux ».
      .replace(/((?:^|[^a-zà-ÿ])et |& ?)([+-]) ?(?=[1-6]\d[.,]5 ?(?:jeux|games)(?![a-zà-ÿ]))/gi, function (m, a, s) { return a + (s === '+' ? 'plus de ' : 'moins de '); })
      // « PSG - OM O 2,5 » ; « 10 U 2,5 » : des unités.
      .replace(/([^\d\s] )([OU])(?= \d{1,3}[.,](?:5|25|75)(?![\d.,]))/g, function (m, a, s) { return a + (s === 'O' ? 'over' : 'under'); })
      .replace(/(^|[^a-zà-ÿ])cs ?:? ?(?=\d{1,2} ?- ?\d{1,2}(?!\d))/gi, '$1score exact ').replace(/(^|[^a-zà-ÿ])ah ?:? ?(?=[+-] ?\d)/gi, '$1handicap asiatique ');
  }
  /**
   * Ce qu'on dit autour de son pari : « bon allez je tente … », « euh », « pari du jour : », « je pense que », « c'est sûr ». Ni un nom, ni un marché,
   * ni une négation, ni une quantité : sans ces mots, le pari est le même. Partout, puis au début et à la fin seulement.
   */
  var BAVARD = (function () {
    var A = '(^|[^a-zà-ÿ0-9\'#-])(?:', B = ')(?![a-zà-ÿ0-9\'-])', moi = '(?:moi,? |perso,? |personnellement,? )?', bien = '(?: (?:vraiment|trop|tr[eè]s|super))?(?: bien)?';
    return {
      partout: new RegExp(A + [
        'euh+', 'heu+', 'hum+', 'hmm+', 'hein', 'bref', 'voil[àa]', 'allez', 'ouais', 'wesh', 'lol', 'mdr', 'ptdr', 'stp', 'svp', 's\'il (?:te|vous) pla[iî]t', 'merci', 'aussi', '[eé]galement', 'ensuite', 'en plus(?! (?:de|d))', 'du coup', 'en fait', 'en gros',
        'franchement', 'honn[eê]tement', 'clairement', 'carr[eé]ment', '[eé]videmment', 'forc[eé]ment', 'logiquement', 'normalement', 's[uû]rement', 'tranquille(?:ment)?', 'facile(?:ment)?', 'easy', 'oblig[eé]', 'les yeux ferm[eé]s', 'pour (?:rigoler|rire|le fun|le plaisir|le kiff|voir|tenter)', '(?:petite|grosse|belle|jolie|bonne)(?= (?:mise|cote)(?![a-zà-ÿ]))',
        '[àa] coup s[uû]r', '(?:c\'est |pour moi,? c\'est )s[uû]re?(?: et certain)?', 's[uû]r et certain', '(?:(?:grosse|belle|bonne|petite|gros|petit) )?value(?: ?bets?)?', 'au feeling',
        moi + 'je (?:pense|crois|dis|dirais|parie|sens|suppose|imagine|suis s[uû]re?|suis certaine?)' + bien + '(?: que?)?', moi + 'j\'(?:esp[eè]re|imagine)(?: que?)?',
        moi + 'je (?:le |la |les )?(?:vois|sens|verrais)' + bien,
        moi + '(?:je|on) (?:vais |va |viens de |voudrais |veux |aimerais )?(?:tente|tenter|prends?|prendre|valide|valider|note|noter|ajoute|ajouter|enregistre|enregistrer)',
        moi + '(?:je|on) (?:vais|va|viens de|voudrais|veux|aimerais)(?= (?:jouer|parier|miser|mettre|placer)(?![a-zà-ÿ]))', moi + '(?:je|on) (?:pars|part|vais|va|suis|est|reste) sur', moi + 'je (?:me )?(?:fais|prends)', moi + 'j\'(?:ai|avais) fait', moi + 'j\'(?:ai|avais) (?:pris|tent[eé]|valid[eé]|not[eé])',
        '(?:note|notes|ajoute|rajoute|enregistre|inscris|mets)[- ]moi', '(?:il )?faut que?',
        '(?:(?:mon|le|un|mes|les|petit|gros) )*(?:pari|pronos?|pronostics?)(?: s[uû]r)? (?:du jour|de la journ[eé]e|du soir|de ce soir|du week-?end|de la nuit|de la semaine)(?: c\'est)?', 'du jour', 'de la journ[eé]e',
        '(?:(?:mon|le|un|mes|les|petit|gros) )*(?:pronos?|pronostics?)(?: c\'est)?', '(?:mon|le) pari,? c\'est', '(?:(?:mon|ton|le|un|petit|gros|nouveau|autre|prochain|dernier|premier|deuxi[eè]me|troisi[eè]me|1er|2e|3e) )+pari'
      ].join('|') + B, 'gi'),
      debut: new RegExp('^[ ,;:.!]*(?:' + ['bon', 'alors', 'donc', 'ok(?:ay)?(?=[ ,.!]+(?:je|on|alors|donc|bon|note|ajoute|c\'est)' + B.slice(1) + '|[,.!])', 'hop', 'salut', 'bonjour', 'bonsoir', 'coucou', 'hello', 'dis', 'notes?', 'noter', 'ajoute[rz]?', 'rajoute[rz]?', 'enregistre[rz]?', 'inscris', 'moi', 'perso', 'personnellement', 'et', 'puis', '(?:pari|prono|match|ligne)(?: (?:n ?[°o] ?)?\\d{1,2})?(?= ?:)', 'c\'est(?! ?(?:gagn|perdu|rembours|annul|un |le ))'].join('|') + B + '[ ,;:.!]*', 'i'),
      fin: new RegExp('[ ,;:.!]*' + A.slice(0, -3) + '(?:quoi|go|let\'s go|c\'est parti|on y va|on y croit|j\'y crois|inch\'?allah|inshallah|[çc]a sent bon|bonne chance|fois(?: la mise)?)[ .!]*$', 'i')
    };
  })();
  function sansBavardage(t) {
    var av;
    t = t.replace(/((?:^|[^a-zà-ÿ])(?:marque|inscri|met|score|plante)[a-zà-ÿ]*(?: au moins)?) (deux|trois|2|3) fois(?![a-zà-ÿ])/gi, '$1 $2 buts')
      .replace(/((?:^|[^a-zà-ÿ])(?:tir|tent|frapp|cadr)(?:e|ent|era|eront)(?: au moins| plus de| moins de)? (?:deux|trois|quatre|\d{1,2}(?:[.,]5)?)) fois(?![a-zà-ÿ]| au but)/gi, '$1 tirs');
    // « Mon combi du soir : » : le soir du combiné n'est pas au premier pari. « PSG gagne plus Dembélé buteur » : ce « plus » les ajoute.
    t = t.replace(/((?:^|[^a-zà-ÿ])(?:combin[eé]s?|combi|combo|ticket)) (?:du (?:jour|soir|week-?end)|de ce soir|de la (?:journ[eé]e|soir[eé]e|nuit|semaine))(?![a-zà-ÿ])/gi, '$1')
      .replace(/ plus (?!(?:de|du|des|que|ou|et|sur|haut|long|grand|petit|vite|fort|jeune|tard|t[oô]t|rien|jamais|aucune?)(?![a-zà-ÿ])|d'|qu')(?=[a-zà-ÿ])/gi, function (m, i, s) { return /(?:^|[^a-zà-ÿ])(?:ou|au|en|de|pas|ne|non|encore|peu|beaucoup|bien|le|la|les|over)$/i.test(s.slice(0, i)) ? m : ' + '; });
    t = t.replace(BAVARD.partout, '$1');
    do { av = t; t = t.replace(BAVARD.debut, '').replace(BAVARD.fin, ''); } while (t !== av);
    return t === av && !/ {2}|^[ ,;:.!]|[,;:] ?[,;:]/.test(t) ? t : t.replace(/ {2,}/g, ' ').replace(/([,;:]) ?(?:[,;:] ?)+/g, '$1 ').replace(/^[ ,;:.!]+(?=\S)/, '').trim();
  }
  // Les pays en trois lettres, comme les sites les écrivent après un nom.
  var PAYS = ' afg alb alg and ang ant arg arm aru asa aus aut aze bah ban bar bdi bel ben ber bhu bih biz blr bol bot bra brn bru bul bur caf cam can cay cgo cha che chi chn civ cmr cod cok col com cpv crc cro cub cyp cze den deu dji dma dnk dom ecu egy eng eri esa esp est eth fij fin fra fro fsm ' +
    'gab gam gbr gbs geo geq ger gha gre grn gua gui gum guy hai hkg hon hrv hun ina ind iri irl irq isl isr isv ita ivb jam jor jpn kaz ken kgz kir kor kos ksa kuw lao lat lba lbn lbr lca les lie ltu lux mad mar mas maw mda mdv mex mgl mkd mli mlt mne mon moz mri mtn mya nam nca ned nep ngr nig nir nld nor nru nzl ' +
    'oma pak pan par per phi ple png pol por prk pur qat rou rsa rus rwa sam sco sen sey sgp skn sle slo smr sol som srb sri ssd stp sud sui sur svk svn swe swz syr tan tga tha tjk tkm tls tog tpe tto tun tur tuv uae uga ukr uru usa uzb van ven vie vin wal yem zam zim ';
  /**
   * Ce que les sites mettent entre parenthèses après un nom. Le pays, l'invitation au tableau : rien qui change le pari. L'équipe, si : « Lyon (F) » ne
   * joue pas le match de Lyon.
   */
  function entreParentheses(t) {
    function pays(x) { return PAYS.indexOf(' ' + x.toLowerCase() + ' ') !== -1; }
    var l = (t.match(/[([][a-z]{3}[)\]]/gi) || []).map(function (x) { return x.slice(1, 4); }).filter(pays);
    // « Metz bat Nancy (sam) », « Sénégal bat Maroc (CAN) » : un jour, une compétition. À deux, ce sont des pays.
    if (l.length > 1 || (l.length && l[0] !== l[0].toLowerCase() && !/^(?:can|dom|fin|mar|sam|ven)$/i.test(l[0]))) t = t.replace(/ ?[([]([a-z]{3})[)\]]/gi, function (m, x) { return pays(x) ? '' : m; });
    return t.replace(/ ?[([](?:wc|ll|pr|alt|se)[)\]]/gi, '')
      .replace(/([^\s([]+) ?[([](?:f|w|f[ée]m\.?|f[ée]minine?s?|femmes?|women|ladies|dames|filles)[)\]]/gi, function (m, nom) { return /^(?:garros|wimbledon|open|masters|euro|mondial|monde|cup|coupe|ligue|liga|league|champions|championnat|tournoi|foot|football|basket|rugby|hand|handball|volley|tennis)$/i.test(nom) ? nom : nom + ' féminines'; })
      .replace(/([^\s([]) ?[([]u? ?-?((?:1[5-9]|2[0-3]))[)\]]/gi, '$1 U$2').replace(/([^\s([]) ?[([](espoirs?|ii|b|r[ée]serves?)[)\]]/gi, '$1 $2');
  }
  // « PSG gagne, nul remboursé », « remboursé en cas de match nul », « si nul je suis remboursé » : la même règle, et pas un pari déjà remboursé.
  var NUL_RENDU = (function () {
    var R = 'rembours(?:[ée]e?s?|ement)', N = '(?:(?:le |un )?(?:match |score |r[ée]sultat )?(?:nul|[ée]galit[ée]))';
    return new RegExp('[ ,;:(+-]*(?:(?:(?:(?:la |ma )?mise |pari )?' + R + ' (?:si|en cas (?:de |d\')|quand|lorsqu|sur|pour) ?(?:il y a |\'il y a |ça fait |c\'est |on fait |on a )?' + N + ')|(?:(?:avec |si |en cas de |en cas d\'|ou |et |sur |il y a |c\'est )*' + N +
      '(?: ?(?:[=:>,-]|est|sera|je suis|on est|c\'est|(?:la |ma )?mise))* ?' + R + '))(?![a-zà-ÿ])\\)?', 'gi');
  })();
  /** « 1. PSG gagne 2. Lyon gagne », « 1) … 2) … », « 1/ … 2/ … » : une liste numérotée. Ni une mise, ni une cote. */
  function numeros(t) {
    var P = ' ?[.)\\/°:-]+ ?(?=[A-Za-zÀ-ÿ])', k = 2, u, v;
    if (!new RegExp('^[^A-Za-zÀ-ÿ\\d]*1' + P).test(t) || !new RegExp('[\\s,;:•]2' + P).test(t)) return t;
    for (u = t.replace(new RegExp('^[^A-Za-zÀ-ÿ\\d]*1' + P), ''); (v = u.replace(new RegExp('[\\s,;•]+(?:- )?' + k + P), ', ')) !== u; k++) u = v;
    return u;
  }
  /** Espaces, tirets et apostrophes simples ; nombres en chiffres ; « cote 1 85 » et « cote 185 » → 1,85. */
  function propre(texte) {
    var t = String(texte || '').normalize('NFC').replace(/[\s\u00a0\u202f]+/g, ' ').replace(/[’‘`´]/g, '\'').replace(/[–—−]/g, '-').replace(/(\d)'(?=\d)/g, '$1,');
    t = entreParentheses(t).replace(NUL_RENDU, ' remboursé si nul')
      // « Mi-temps / fin de match : 1/1 » n'est pas le 1er janvier.
      .replace(/((?:mi[- ]?temps|MT|HT) ?[\/-]? ?(?:(?:la |en )?fin(?: (?:de|du) match)?|FT|FM|FDM)[ :]*)([12NX]) ?\/ ?([12NX])(?![\d\/.,])/gi, '$1$2-$3')
      // « Sinner gagne 2/1 », « PSG - OM 2/0 » : un score. « Le 2/1 » est une date, et aucun mois n'est le zéro.
      .replace(/(^|[^\d\/.,-])(?:([0-5])\/0|0\/([0-5]))(?![\d\/.,])/g, function (m, a, x, y) { return a + (y == null ? x + '-0' : '0-' + y); })
      .replace(/((?:^|[^a-zà-ÿ])(?:gagne(?:nt|ra|ront)?|vainqueur|victoire|s'impose(?:nt)?|l'emporte(?:nt)?|score(?: exact| final)?(?: de)?) ?:? ?)([0-5])\/([0-5])(?![\d\/.,]| ?(?:de )?finale)/gi, '$1$2-$3');
    t = numeros(t);
    // « PSG gagne — 10 € — 1,85 », « PSG -1,5. 10 €. » : des séparations, ni un moins ni une virgule. « [foot] PSG gagne ».
    // « 1. FC Nürnberg » : ce point n'est pas la fin d'une phrase.
    t = t.replace(/(^|[ (])1\. ?(?=(?:FC|FFC|FSV|SC) ?[A-Za-zÀ-ÿ])/gi, '$1').replace(/ - (?=\d+(?:[.,]\d+)? ?(?:€|euros?|balles?|u)(?![a-zà-ÿ]))/gi, ', ').replace(/(\d ?(?:€|euros?|balles?|u)) - (?=\d)/gi, '$1, ').replace(/[\[{]/g, ' ').replace(/[\]}]/g, ', ').replace(/ {2,}/g, ' ').trim();
    t = enChiffres(sansBavardage(t).replace(/^ ?(?:\d{1,2}[.)]|[-•*·>]) (?=\S)/, '').replace(/(\d|[a-zà-ÿ]{4}|(?:^|[^a-zà-ÿ])(?:but|set|pts|nul|jeu|ace|sec))\.(?= |$)/gi, '$1,'))
      .replace(/(\d) ?virgule ?(\d)/gi, '$1,$2').replace(/(^|[^\d.,])(\d{1,2}) point (\d{2})(?![\d,.])(?! ?(?:€|euros?|balles?|%|unit))/gi, '$1$2,$3').replace(/(\d) ?pour ?cents?(?![a-z])/gi, '$1 %')
      // « vainqueur du 1 set », « 9,5 jeux au 1 set » : le premier. « Ruud gagne 1 set » : un set.
      .replace(/(^|[^a-zà-ÿ\d])((?:le|du|au|vainqueur|gagnant|jeux) 1) set(?![a-zà-ÿ])/gi, '$1$2er set')
      // « 3 buts minimum », « 25 points au moins » : au moins 3 buts. « 3 buts, au moins 10 corners » : un autre pari ; « gagne de 2 buts minimum » : un écart.
      .replace(new RegExp('(^|[^\\wà-ÿ.,+-])((?:de|par|avec|d\'|plus|moins|over|under|au moins|au plus) )?((?:\\d{1,3}|une?) (?:' + COMPTES + '))(?![a-zà-ÿ])((?: (?:cadr[ée]e?s?|jaunes?))?) (?:au moins|(?:au )?minimum|mini)(?![a-zà-ÿ-]| (?:\\d+(?:[.,]5)?|une?) ?(?:' + COMPTES + ')| d[e\'])', 'gi'), function (m, av, de, n, q) { return de ? m : av + 'au moins ' + n + q; })
      // « au moins un but » : un nombre comme un autre ; « plus d'un but » : deux au moins
      .replace(/(^|[^a-zà-ÿ])(au moins|minimum) un (?=(?:but|goal|point|corner|round)(?![a-zà-ÿ]))/gi, '$1$2 1 ')
      .replace(/(^|[^a-zà-ÿ])(plus|moins) d'une? (?=(?:but|goal|point|corner|carton|set|jeu|map|round|manche)s?(?![a-zà-ÿ]))/gi, function (x, av, s) { return av + s + ' de ' + (/plus/i.test(s) ? '1,5' : '0,5') + ' '; })
      // « plus de 2 buts et demi », « 1 unité et demie », « plus de 2 cinq buts »
      .replace(new RegExp('(\\d+)((?: (?:' + COMPTES + '|unit[ée]e?s?))?) et demie?(?![a-zà-ÿ])', 'gi'), '$1,5$2')
      .replace(new RegExp('((?:plus|moins|over|under)(?: de| d\')?|[+-](?: de)?) ?(\\d{1,3})[ -]5(?= ?(?:' + COMPTES + ')(?![a-zà-ÿ]))', 'gi'), '$1 $2,5')
      .replace(new RegExp('(c[oô]tes?(?: totale| globale| finale)?(?: de| [àa]| :|:)?|@) ?(\\d{1,2}) (\\d{2})(?![\\d,.])' + EUROS_APRES, 'gi'), '$1 $2,$3')
      .replace(new RegExp('(c[oô]tes?(?: de| [àa]| :|:)?|@) ?([1-9])(\\d{2})(?![\\d,.])' + EUROS_APRES, 'gi'), function (m, c, u, d) { return +(u + '.' + d) >= 1.01 ? c + ' ' + u + ',' + d : m; })
      .replace(new RegExp('(^|[^a-zà-ÿ])([àa]) (\\d{1,2}) (\\d{2})(?![\\d,.])' + EUROS_APRES, 'gi'), '$1$2 $3,$4')
      // « le match entre X et Y »
      .replace(/(^|[^a-zà-ÿ])entre (?!\d)(.{2,40}?) et /i, '$1$2 contre ');
    return abrege(parle(malEntendu(cotesDites(t)))).trim();
  }

  /** L'atelier : le texte et sa version à plat, de même longueur. Ce qu'on y prend devient du vide, à la même place. */
  function atelier(texte) {
    // « carton jaune » : la couleur n'est le nom de personne (jaune : des points, rouge : des tildes).
    var L = { t: texte, p: M.plat(texte).replace(/\b(cartons? )(jaunes?|rouges?)\b/g, function (x, a, b) { return a + b.replace(/./g, b[0] === 'r' ? '~' : '.'); }) };
    L.vide = function (i, j) {
      var b = new Array(j - i + 1).join(' ');
      L.t = L.t.slice(0, i) + b + L.t.slice(j);
      L.p = L.p.slice(0, i) + b + L.p.slice(j);
    };
    /** La première fois que rx se trouve (et que ok l'accepte) : prise et effacée. m.brut(k) : le groupe k tel qu'il est écrit. */
    L.prend = function (rx, ok) {
      var g = new RegExp(rx.source, 'g'), m;
      while ((m = g.exec(L.p))) {
        if (!m[0]) { g.lastIndex++; continue; }
        var brut = L.t.slice(m.index, m.index + m[0].length);
        if (ok && !ok(m, brut)) { g.lastIndex = m.index + 1; continue; }
        m.i = m.index; m.j = m.index + m[0].length;
        m.brut = (function (m, brut) { return function (k) { return m[k] == null ? '' : brut.substr(m[0].indexOf(m[k]), m[k].length); }; })(m, brut);
        L.vide(m.i, m.j);
        return m;
      }
      return null;
    };
    return L;
  }
  function rxDe(s) { return s.replace(/[.*+?^${}()|[\]\\\/-]/g, '\\$&'); }

  /* ── 2. Ce qui vaut pour tout le ticket ───────────────────────────────── */
  var NB = '(\\d{1,3}(?: \\d{3})+(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)', EUR = ' ?(?:€|euros?\\b|eur\\b|balles?\\b(?! (?:de (?:break|match|set|jeu)|perdues?|touchees?|arretees?)\\b)|e\\b(?! ?(?:set|mi|quart|tiers|tour|periode|manche|but|jeu|place|round|journee)))';
  function nb(s) { return parseFloat(String(s).replace(/ /g, '')); }
  // Les sites, comme on les écrit et comme la dictée les entend.
  var LIVRES = [
    ['Winamax', 'win ?a ?ma(?:x|xe|ks|cs?)|wina'], ['Betclic', 'bet ?cli(?:c|k|ck|que|ques|ks|cs)'], ['Unibet', '(?:un[iy]|une) ?bets?'],
    ['ParionsSport', 'parions? ?-?sports?(?: en ligne| (?:en )?points? de vente| pdv)?|fdj'], ['PMU', 'pmu'], ['ZEbet', 'z(?:e|ed)? ?bets?'], ['Bwin', 'b ?-?win'], ['Netbet', 'net ?bets?'],
    ['Vbet', 'v ?bets?'], ['Olybet', 'h?ol[iy] ?bets?'], ['Genybet', 'gen[iy] ?bets?'], ['France Pari', 'france ?paris?'], ['Pinnacle', 'pinnacles?'],
    ['Bet365', 'bet ?365'], ['1xBet', '1 ?x ?bet'], ['Betsson', 'bets?son'], ['Feelingbet', 'feeling ?bet'], ['Daznbet', 'dazn ?bet']
  ];
  var CHEZ = '(?:\\b(?:chez|sur|avec|via|dans|en|site|book|bookmaker)(?: ?:)? (?:le |mon |ma )?)?';
  function site(L, o) {
    var i, m, connus = o.livres || [];
    function officiel(n) { return connus.filter(function (l) { return U.normName(l) === U.normName(n); })[0] || n; }
    for (i = 0; i < LIVRES.length; i++) if (L.prend(new RegExp(CHEZ + '\\b(?:' + LIVRES[i][1] + ')\\b'))) return officiel(LIVRES[i][0]);
    for (i = 0; i < connus.length; i++) {
      // Un site ajouté dans les réglages. « Stake » est aussi un mot (la mise) : seulement après « chez ».
      var p = M.plat(connus[i]).trim();
      if (p.length < 3 || p === 'autre') continue;
      m = L.prend(new RegExp((p === 'stake' ? '\\b(?:chez|sur) ' : CHEZ) + '\\b' + rxDe(p) + '(?![a-z0-9])'));
      if (m) return connus[i];
    }
    // « au tabac », « ticket de tabac » : les paris sportifs du bureau de tabac sont ceux de la FDJ.
    if (L.prend(/\b(?:(?:mon |un |le |ce )?(?:tickets?|recus?) )?(?:(?:du|de|au|chez (?:le|mon)|dans (?:le|un|mon)) )?(?:bureau (?:de |du )?)?(?:tabac|buraliste)\b/)) return officiel('ParionsSport');
    return '';
  }

  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'], SEM = '(?: (?:soir|matin|midi|apres-?midi))?';
  var MOIS = dico({ janv: 1, fevr: 2, fev: 2, mars: 3, avr: 4, mai: 5, juin: 6, juil: 7, aout: 8, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12 });
  /** Le jour du match : « demain », « samedi », « le 24/12 », « hier »… */
  function jour(L, auj) {
    var m;
    if (L.prend(new RegExp('\\bapres[ -]demain' + SEM + '\\b'))) return U.addDays(auj, 2);
    if (L.prend(new RegExp('\\bavant[ -]hier' + SEM + '\\b'))) return U.addDays(auj, -2);
    if (L.prend(/\b(?:aujourd ?'?hui|auj\b|ce (?:soir|matin|midi)|cet(?:te)? (?:apres-?midi|nuit)|tout a l'heure)/)) return auj;
    if (L.prend(new RegExp('\\b(?:pour )?demain' + SEM + '\\b'))) return U.addDays(auj, 1);
    if (L.prend(new RegExp('\\bhier' + SEM + '\\b'))) return U.addDays(auj, -1);
    if ((m = L.prend(new RegExp('\\b(?:ce |pour )?(' + JOURS.join('|') + ')(?: (prochain|dernier))?' + SEM + '\\b')))) {
      var d = new Date(auj + 'T12:00:00Z').getUTCDay(), n = (JOURS.indexOf(m[1]) - d + 7) % 7;
      L.semaine = !m[2];
      return U.addDays(auj, m[2] === 'dernier' ? n - 7 : n);
    }
    function date(j, mo, an) {
      if (j < 1 || j > 31 || mo < 1 || mo > 12) return null;
      var a = +auj.slice(0, 4), deux = function (x) { return (x < 10 ? '0' : '') + x; };
      if (an) return (an < 100 ? 2000 + an : an) + '-' + deux(mo) + '-' + deux(j);
      // Sans l'année : la date la plus proche (« 02/01 » écrit fin décembre est dans quelques jours).
      return [a - 1, a, a + 1].map(function (x) { return x + '-' + deux(mo) + '-' + deux(j); })
        .sort(function (x, y) { return Math.abs(U.dayDiff(auj, x)) - Math.abs(U.dayDiff(auj, y)); })[0];
    }
    var lu = null;
    if (L.prend(/\b(?:le |du )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d\/])/, function (x) { return !!(lu = date(+x[1], +x[2], +x[3] || 0)); })) return lu;
    // Le mois en entier ou abrégé, rien d'autre : « +1,5 Marseille » n'est pas le 5 mars, « 2-1 Novak » n'est pas le 1er novembre.
    if (L.prend(/(?:^|[^\d.-])(?:le |du )?(\d{1,2})(?:er)? (janv|fevr?|mars|avr|mai|juin|juil|aout|sept?|oct|nov|dec)(?:ier|il|let|embre|obre)?(?![a-z])\.?(?: (\d{4}))?\b/, function (x) { return !!(lu = date(+x[1], MOIS[x[2]], +x[3] || 0)); })) return lu;
    // « le 24 » : celui du mois, ou le plus proche.
    var j = L.prend(/\ble ([12]?\d|3[01])(?:er)?(?=[ ,;.]*$|[,;]| {2,})/, function (x) { return +x[1] > 0; }), mo = +auj.slice(5, 7), an = +auj.slice(0, 4);
    if (j) return [-1, 0, 1].map(function (k) { return new Date(Date.UTC(an, mo - 1 + k, +j[1], 12)); }).filter(function (x) { return x.getUTCDate() === +j[1]; })
      .map(function (x) { return x.toISOString().slice(0, 10); }).sort(function (x, y) { return Math.abs(U.dayDiff(auj, x)) - Math.abs(U.dayDiff(auj, y)); })[0];
    return null;
  }

  /**
   * Un pari déjà réglé : « …, gagné », « pari perdu », « plus de 2,5 buts gagné 10 € à 1,85 ». « Sinner gagné » (dicté pour « gagne ») et « Sinner a
   * perdu » disent le choix, pas le résultat ; « 2,5 jeux perdus » compte des jeux. Le premier groupe est au pari, et y reste ; le second dit le résultat.
   */
  var REGLE = '(gagne|passe|perdu|rembourse|annule)', AU_BOUT = '(?=[ ,;.!)]*(?:(?:a|@|cotes?(?: de| a| :)?) ?\\d{1,3}(?:\\.\\d{1,3})?[ ,;.!)]*)?$)';
  var REGLES = [
    '^()(?: *(?:pari |ticket |combine )?)' + REGLE + 'e?s? ?[:,;-]',
    '((?:[.~]{5,6}|\\b(?:buts?|btts|points?|pts|jeux|sets?|corners?|cartons?|aces?|nul|1[xn]|marque(?:nt)?|buteurs?|passeurs?|rebonds?|passes?|decisives?|essais?|tirs?|tie-? ?break|mi-? ?temps|doubles?|qualifient?|yards?)) )' + REGLE + AU_BOUT,
    '()(?:\\b(?:pari|ticket|c\'est|c\'etait|deja|resultat|j\'ai) ?:? ?|[,;.!:(-] ?| {2,}|^)' + REGLE + 'e?s?' + AU_BOUT,
    '(\\d\\+? ?)' + REGLE + 'e?s?' + AU_BOUT,
    '((?:^|[^a-z\'-])(?!(?:ont|ai|les?|des|du|en) )[a-z\'-]{2,} )(perdu|rembourse|annule)' + AU_BOUT
  ].map(function (s) { return new RegExp(s); });
  /** Rend {statut, i, j} : le résultat déjà connu et la place de ses mots, ou null. */
  function reglee(L) {
    for (var n = 0; n < REGLES.length; n++) {
      var m = REGLES[n].exec(L.p), i = m ? m.index + m[1].length : 0, j = m ? m.index + m[0].length : 0;
      // « Sinner gagne, 10 € » : sans son accent, c'est le choix ; au début de la phrase, c'est le résultat.
      if (m && (!n || /perdu|é/i.test(L.t.slice(i, j)))) return { statut: { gagne: 'won', passe: 'won', perdu: 'lost', rembourse: 'void', annule: 'void' }[m[2]], i: i, j: j };
    }
    return null;
  }
  /** Mise, site, freebet, date… : ce que toute la phrase partage. L est vidé de ce qui est compris. */
  function commun(L, o) {
    var d = { tags: [], livre: '', mise: null, unites: null, part: null, cote: null, freebet: false, live: false, boost: false, base: null,
      statut: null, cashout: null, cashback: null, jour: null, proba: null, confiance: null, source: '', combine: false }, m;
    while ((m = L.prend(/#([a-z0-9][\w-]{0,38})/))) d.tags.push(m.brut(1));
    (o.tags || []).forEach(function (t) {
      if (L.prend(new RegExp('\\b(?:strategie|strat|tag) :? ?' + rxDe(M.plat(t).trim()) + '(?![a-z0-9])'))) d.tags.push(t);
    });
    // « mes paris du soir », « paris combinés » : des paris, pas la ville.
    L.prend(/\b(?:mes|mon|tes|ses|nos|vos|les|ces|des|deux|trois|quatre|cinq|\d+|autres|derniers|prochains) paris?\b(?: (?:du|de la|de|d')? ?(?:soir|jour|matin|journee|semaine|week-?end|hier|foot(?:ball)?|tennis|basket|rugby))?|\bparis (?:du (?:soir|jour|matin|week-?end)|de la (?:journee|semaine|soiree)|d'hier|sportifs?|simples?|combines?|en cours)\b/);
    // Une heure n'est pas une cote. « Plus de 2h30 » : la durée du match, un pari.
    L.prend(/\b(?:a |vers |des |de )?(?:[01]?\d|2[0-3]) ?h(?: ?[0-5]\d(?! ?(?:€|%|euros?\b|eur\b|balles?\b|u\b|unites?\b)))?\b/, function (m) { return !/\b(?:plus|moins|maximum|minimum) (?:de |d')?$/.test(L.p.slice(0, m.index)); });
    L.prend(/\b(?:a |vers )?(?:[01]?\d|2[0-3]):[0-5]\d\b/);
    d.livre = site(L, o);
    L.prend(/\b(?:sur|avec|depuis) (?:mon|ton|son|le) comptes?\b/);
    if (L.prend(/\b(?:en |avec |un |mon |d'un |de |mise )*free ?-?bets?\b|\bparis? (?:gratuits?|offerts?)\b/)) d.freebet = true;
    if ((m = L.prend(/\bau lieu de (\d{1,3}\.\d{1,2})\b/))) d.base = +m[1];
    if (L.prend(/\b(?:super )?boost(?:ee?s?|er)?\b/)) d.boost = true;
    if (L.prend(/\b(?:en |pari )?(?:live|direct)\b/)) d.live = true;
    // Argent : le gain annoncé n'est pas la mise.
    L.prend(new RegExp('\\b(?:gains?(?: potentiels?| possibles?| nets?)?|(?:pour )?gagner|rapporte(?:rait|ra)?|retour)(?: de| d\'| :)* ?' + NB + EUR));
    if ((m = L.prend(new RegExp('\\bcash ?-?back(?: de| :)* ?' + NB + EUR)))) d.cashback = nb(m[1]);
    if ((m = L.prend(new RegExp('\\bcash ?-?out(?:e|er)?(?: a| de| :)* ?' + NB + EUR)))) { d.statut = 'cashout'; d.cashout = nb(m[1]); }
    else if (L.prend(/\bcash ?-?out(?:e|er)?\b/)) d.statut = 'cashout';
    if ((m = L.prend(/(?:^|[^\d.])(\d{1,2}(?:\.\d{1,2})?) ?%(?: de)?(?: ma| la| mon| du)? ?(?:bankroll|bk|capital|roll|cagnotte)\b/) || L.prend(/\b(?:mise|mets|mis)(?: de)? (\d{1,2}(?:\.\d{1,2})?) ?%/))) d.part = +m[1];
    if ((m = L.prend(/\b(?:ma |mon )?(?:proba(?:bilite)?s?|estimation|estimee? a)(?: de| a| :)? ?(\d{1,2}(?:\.\d{1,2})?) ?%/) || L.prend(/\b(?:a|de) (\d{1,2}(?:\.\d{1,2})?) ?% (?:de chances?|selon moi|pour moi)\b/))) d.proba = +m[1];
    if ((m = L.prend(/\bconfiance ?:? ?([1-5])(?: ?\/ ?5| sur 5)?\b/))) d.confiance = +m[1];
    else if ((m = L.prend(/\bconfiance ?:? ?(tres faible|faible|moyenne|tres forte|forte|max(?:imale?|i)?)\b/))) d.confiance = { 'tres faible': 1, faible: 2, moyenne: 3, forte: 4 }[m[1]] || 5;
    if ((m = L.prend(/\b(?:tipster|source|conseil de|conseille par|tip de) :? ?([a-z0-9@_][\w.'-]*)/))) d.source = m.brut(1);
    // « cote 1,90 € » (dicté) : la cote, pas la mise. L'euro s'en va, la cote reste à lire.
    if ((m = new RegExp('\\bcotes?(?: de| a| :)* ?\\d{1,2}\\.\\d{1,2}(' + EUR + ')').exec(L.p))) L.vide(m.index + m[0].length - m[1].length, m.index + m[0].length);
    // « 10e » : 10 €. « Avant la 30e » : la minute.
    if ((m = L.prend(new RegExp('(?:^|[^\\d.])' + NB + EUR), function (x) { return !/\de$/.test(x[0]) || !/\b(?:la|le|au|du) $/.test(L.p.slice(0, x.index + 1)); }))) d.mise = nb(m[1]);
    else if ((m = L.prend(/(?:^|[^\d.a-z])(?:(?:une? )?(?:demi|1\/2|½)[ -]?|(\d+(?:\.\d{1,2})?) ?)(?:unite(?:e?s|e)?|u)\b/))) d.unites = m[1] ? +m[1] : 0.5;
    else if ((m = L.prend(/\b(?:mise|mets|met|mis|miser|mettre|joue|jouer|parie|parier)(?: de| a| :)? (\d{1,5}(?:\.\d{1,2})?)(?![\d.])(?! ?(?:%|u\b|unites?|sets?|jeux?|buts?|points?))/) || L.prend(/(?:^|[,;] ?)(\d{1,5})(?= sur\b)/))) d.mise = +m[1];
    if ((m = L.prend(/\bcote (?:totale?|globale?|finale?|du combine|combinee?)(?: de| a| :)* ?(\d{1,4}(?:\.\d{1,3})?)(?![\d.])/) || L.prend(/\b(?:combine|le tout|combi|combo)(?: a| cote| @|@)+ ?(\d{1,4}(?:\.\d{1,3})?)(?![\d.])/))) { d.cote = +m[1]; d.combine = /combi/.test(m[0]); }
    d.deux = deuxEnsemble(L, o);
    if (L.prend(/\b(?:un |mon |en |pari )*(?:combine[es]?|combi|combo|multiple)\b(?: de \d+(?: (?:lignes?|matchs?|selections?))?)?/, function (x) { return !d.deux || x.index + x[0].length <= d.deux.i || x.index >= d.deux.j; })) d.combine = true;
    d.jour = jour(L, o.auj);
    var fini = d.statut ? null : reglee(L);
    if (fini) { d.statut = fini.statut; L.vide(fini.i, fini.j); }
    // « Je mets 10 € sur Dembélé buteur », « mise 10 € cote 1,85 … » : l'argent est lu, les mots qui l'annonçaient ne sont pas le pari.
    while (L.prend(/\b(?:(?:je|on) (?:re)?(?:mets?|mise|parie|joue|place)|j'ai (?:mis|mise|parie|joue|place)|mets|mettre|miser?|parier?|jouer|placer|pari|(?:mis|met)(?= {2,}|$)|cotes?(?! ?(?:est |de |a |: ?)*\d))\b(?! (?:en |au )?(?:jeu|echec)\b)/, function (m, brut) { return !/^cote/.test(m[0]) || !(/é/i.test(brut) || /\b(?:une?|chaque|autre|meme|bon|mauvais|quel|a|de|du|des) ?$/.test(L.p.slice(0, m.index))); })) { /* suivant */ }
    L.prend(/^[ ,;:.]*(?:(?:que|pour|avec|de)(?= )(?! (?:plus|moins)\b)[ ,;:]*)+/);
    while (L.prend(/\b(?:pour|de|avec|sur|chez|le tout)(?= {4,}|[ ,;:.]*$)/, function (m, brut) { return !/û/i.test(brut); })) { /* suivant */ }
    // « samedi, Sinner a battu Ruud » : samedi dernier.
    if (L.semaine && d.jour > o.auj && ((d.statut && d.statut !== 'cashout') || A_BATTU.test(L.p) || /\ba (?:gagne|perdu)\b/.test(L.p))) d.jour = U.addDays(d.jour, -7);
    return d;
  }

  /* ── 3. Le pari d'une ligne ───────────────────────────────────────────── */
  var MESURE = '(?:€|%|euros?\\b|eur\\b|balles?\\b|jeux?\\b|games?\\b|sets?\\b|buts?\\b|points?\\b|pts\\b|unites?\\b|u\\b|rebonds?\\b|passes?\\b|corners?\\b|cartons?\\b|aces?\\b|essais?\\b|tirs?\\b|maps?\\b|kills?\\b|yards?\\b|fautes?\\b|doubles?\\b|breaks?\\b|manches?\\b|frames?\\b|rounds?\\b|ou (?:plus|moins)\\b)';
  var MESURE_APRES = new RegExp('^ ?' + MESURE), APRES_PARI = /(?:\b(?:gagne(?:nt|ra|ront)?|vainqueurs?|gagnants?|victoire|perd(?:ent|ra)?|nul|btts|marque(?:nt|ra)?|buteurs?|passeurs?|qualifie[es]*|oui|non|buts?|jeux|sets?|points?|pts|rebonds?|passes?|corners?|cartons?|aces|essais?|tirs?|cadres?)|\d\+?|[1nx2]) ?$/;
  /** La cote : « cote 1,85 », « @1,85 », « à 1,85 », ou un nombre à virgule qui n'est ni une ligne ni un handicap. */
  function coteDe(L) {
    var pas = '(?![\\d])(?!\\.\\d)(?! ?' + MESURE + ')';
    function ok(m) { return +m[1] >= 1.01 && +m[1] <= 1000; }
    function libre(m) {
      var av = L.p.slice(0, m.index + m[0].length - m[1].length);
      // « LeBron 25+ 1,83 » : ce « + » est celui des 25 points.
      return ok(m) && (/\b(?:ou|et) (?:plus|moins) ?$|\d\+ $/.test(av) || !/(?:\bplus|\bmoins|\bover|\bunder|\bhandicap|\bligne|[+-]) ?(?:de )?$/.test(av));
    }
    var m = L.prend(/(?:\bcotes?(?: est)?(?: de| a| :|:)? *|@ *)(\d{1,3}(?:\.\d{1,3})?)(?!\d)(?!\.\d)/, ok) ||
      L.prend(new RegExp('(?:^|[^a-z0-9])a (\\d{1,3}\\.\\d{1,3})' + pas), libre) ||
      L.prend(new RegExp('(?:^|[^\\d.])(\\d{1,3}\\.\\d{2})' + pas), libre) ||
      L.prend(/(?:^|[^\d.])(\d{1,3}\.(?!25|50|75|00)\d{2})(?!\d|\.\d| ?(?:€|%|euros?\b|eur\b|balles?\b|u\b|unites?\b))/, libre) ||
      L.prend(new RegExp('(?:^|[^\\d.])(\\d{1,3}\\.\\d)' + pas), libre) ||
      // « à 11 » ; pas « 3 sets à 2 ».
      L.prend(new RegExp('(?:^|[^a-z0-9])a (\\d{1,3})(?=[ ,;]*$|[,;]| {2,}| (?:chez|sur|mise|pour)\\b)' + pas), function (m) { var av = L.p.slice(0, m.index + 1); return ok(m) && (/\d-\d ?$/.test(av) || !/(?:\d|sets?|jeux) ?$/.test(av)); }) ||
      // « 10 € à 2 contre Lyon » : juste après l'argent, déjà pris ; pas « à 2 contre 1 ».
      L.prend(new RegExp(' {4,}a (\\d{1,3})(?= [a-z])(?! contre \\d)' + pas), ok);
    if (m) return +m[1];
    // « 2 10 » : dicté sans le mot « cote ».
    m = L.prend(/(?:^|[^\d.a-z+-])([1-9]) (\d{2})(?=[ ,;.]*$|[,;]| {2,})/, function (x) { return +(x[1] + '.' + x[2]) >= 1.01; });
    return m ? +(m[1] + '.' + m[2]) : null;
  }

  // Mots qui ne sont jamais un nom à eux seuls.
  var ARRET = liste('a ai ait as au aux avec avait avais avant apres bon bonne ca car ce ces cet cette c comme d dans de des du donc en est et etait fait faire fais fois face il elle ils elles j je jai l la le les leur lors m ma mais me mes moi mon n ne nous on ou oui non par pas pendant pour pris prends prend prendre puis qu que qui quoi rien s sa sans se sera seront ses si soit son sont sur t ta te tes ton tout tous toute toutes tres tu un une va vais vers via vont vous y ' +
    'joue joues jouer jouent jouee jeu jeux mise miser mises mis mettre mets met parie parier pari contre vs versus v bat bats battre battra battent battu battue gagne gagner gagnent gagnera gagneront gagnant gagnants gagnante vainqueur vainqueurs victoire victoires emporte remporte remportent remportera impose perd perdre perdu perdra passe domine sort elimine ecrase affronte affrontent recoit rencontre rencontrent qualifie qualifies qualifiee qualifiees qualification qualifications qualif averti avertie ' +
    'plus moins over under minimum maximum max min game games set sets but buts goal goals point points pts match matchs rencontre nul nuls egalite draw equipe equipes team marque marquent marquer marquera marqueront marques marqueur marqueurs encaisse encaisser encaissera buteur buteurs passeur passeurs decisif decisive decisives essai essais rebond rebonds corner corners carton cartons ace aces tir tirs cadre cadres faute fautes double doubles triple chance chances score scores exact exacte ' +
    'methode final finale finales handicap total totale nombre break breaks tie jeu decisif premier premiere deuxieme second seconde troisieme dernier derniere mi temps periode manche manches map maps frame frames round rounds ko quart demi tour huitieme huitiemes seche sec secs pair impair resultat simple direct live combine combi combo multiple ticket cote cotes odds euro euros eur balle balles unite unites u freebet bet bets bankroll ' +
    'chez bookmaker book site compte comptes confiance proba probabilite gain gains potentiel cash out cashout aujourd hui demain hier soir matin midi nuit lundi mardi mercredi jeudi vendredi samedi dimanche prochain prochaine heure heures h surface dur terre battue gazon rapide lent lente indoor salle interieur exterieur domicile ' +
    'tennis foot football basket basketball rugby hand handball hockey volley volleyball baseball mma ufc boxe sport padel golf snooker badminton esport tournoi open masters atp wta itf challenger ligue league coupe cup championnat er ere eme nde rien value kelly deux trois quatre cinq six sept huit neuf dix voila merci alors bah ben euh hein stp ok ' +
    'bonjour salut coucou suis es sommes etes etre avoir ont avez avons aller allez faut peut peux veux voudrais aime crois pense sens trouve vois dit dire ici la-bas quand comment pourquoi combien toujours jamais encore aussi bien mal bas haut grand grande petit petite nouveau nouvelle autre autres meme memes chaque plusieurs quelque quelques beaucoup peu assez trop vraiment surement peut-etre super ' +
    'mene menera mener fin debut fatigue content truc chose choses gars mec pote potes reste incline termine finit egalise invaincu invaincue invaincus invaincues ' + Object.keys(UN).join(' ').replace(/\bfont\b/, '') + ' ' +                                      // Font : aussi un nom de famille
    'combat combats distance limite soumission unanime partagee majoritaire minute minutes tiers ouvre ouvrira devant premiere premieres premiers derniere dernieres derniers restant tete poteau poteaux barre dunk dunks ' +
    'perdu perdus perdue perdues blanc blancs blanche blanches affilee consecutif consecutifs gagnants gagnantes ecart heure heures coup coups balle balles service services retour retours revers amortie amorties ' +
    'directe directes neuve neuves avertissement avertissements raquette raquettes cassee cassees echange echanges ' +
    'reussi reussis reussie reussies refuse refuses annule annules encaisses remplacant remplacants defenseurs attaquants banc superiorite inferiorite numerique cage vide pied subies contres rentrants differents ' +
    'penalty penaltys penalties prolongation prolongations additionnel expulsion expulsions expulse ' +
    'degagements changements spectateurs penalites drops bonus offensif offensifs arrets exclusions morts blocs bloque bloques bulles lets tentatives ' +
    'siffle sifflent comptabilise totalise cumule effectue ' + 'obtenir commettre ecoper provoquer subir conceder lacher ceder laisser tirer frapper recolter ramasser'.split(' ').map(function (v) { return v + ' ' + DITS[v].join(' '); }).join(' ') + ' ' +
    'touchdown touchdowns td tds home run runs homerun homeruns anytime scorer scorers btts champion championne champions championnes sacre sacree sacres sacrees finaliste finalistes relegue releguee relegues promu promue podium descend descendra meilleur meilleure meilleurs ah passes panier paniers rebs asts assists');
  function arret(m) { return ARRET[m] === true || /^\d+(?:er|ere|re|e|eme|nde?)?$/.test(m); }

  /* Ce qu'une ligne parie, du plus précis au plus général. Chacun rend de quoi écrire le marché (js/markets.js). */
  var AUTRE = /\b(?:[2-9]e(?:me)?|2nde?|deuxieme|seconde?|troisieme|quatrieme|cinquieme) (?:sets?|manches?|quarts?|tiers|periodes?|maps?|jeux?|buts?)\b|\b(?:1er|premier) (?:tiers|quart)\b|\bset [2-5]\b|\b(?:1er|premier|prochain|dernier) (?:but|jeu|point|essai|panier|service)\b|\bessais?\b|\bsans (?:encaisser|prendre|conceder)\b(?: (?:de |d'|un |aucun |le moindre )?buts?\b)?|\bclean ?-?sheets?\b|\b(?:tirs?|frappes?)(?: cadres?)?\b|\bfautes?\b|\bmarge\b|\bnombre exact\b|\bexactement\b|\b(?:deux|2) (?:joueurs?|joueuses?) (?:gagnent|remportent|prennent)\b|\b[2-9] tie ?-?breaks?\b|\bmi[- ]?temps\b|\bperiode\b|\bquart-?temps\b|\bcorners?\b|\bcartons?\b|\baces?\b|\bdoubles? fautes?\b|\bbreaks?\b|\bqualifi\w*|\bqualif\b|\bhors[- ]jeu\b|\btouches\b|\bpenalt\w+|\bko\b|\bsoumission\b|\bdecision\b|\brounds?\b|\bpoints? (?:au|dans le) (?:1er|premier)\b|\bpremiere? (?:equipe|periode)\b|\bdernier\b|\bprochaine?\b(?! (?:tour|match|rencontre|journee|semaine|fois|week))|\breste (?:du|de la) (?:match|rencontre|partie)\b|\btemps restant\b|\b(?:(?:a|avant|apres|des|jusqu'a|entre|dans|en|pendant|sur) )?(?:l[ae]s? )?(?:(?!(?:40|48|60|80|90)\b)\d{1,3}(?:re|ere|er|e|eme)?|(?:\d{1,2} )?(?:premiere|derniere)s?) (?:minutes?|min)\b|\bavant la \d{1,3}(?:e|eme)\b|\bjeu \d{1,2}\b|\bpremiere?s? a \d{1,3}\b|\bcourse a \d/;
  // La première moitié du match (au hockey, le premier tiers) : « PSG gagne à la mi-temps », « plus de 0,5 but en 1re période ».
  var MI = /\b(?:a|en|de|sur|apres|pendant|dans) la mi[- ]?temps\b|\b(?:a|avant) la pause\b|\bla mi[- ]?temps\b(?= *(?:$|[,;.+&]|(?:et|puis|mais)\b))|\bmi[- ]?temps\b(?= ?(?:et|puis|\+|&) (?:le )?match\b(?! nul))|\b(?:(?:a|en|de|sur|apres|pendant|dans) )?(?:la )?(?:1ere|1re|premiere) (?:mi[- ]?temps|periode)\b|\b(?:(?:au|le|du|dans le|apres le) )?(?:1er|premier) tiers(?:[- ]temps)?\b|^\W*mi[- ]?temps\W*$/;
  var MI_FIN = /\bmi[- ]?temps ?(?:\/|-|&|et|puis)? ?(?:a la |la |en )?fin(?: (?:de|du) match)?\b|\bdouble resultat\b/;
  // Comment un combat finit. Un round, une décision « unanime » : plus précis, en toutes lettres.
  var FINS = [['lim', /\b(?:par )?(?:t?ko|soumission) ou (?:par )?(?:soumission|t?ko)\b|\b(?:gagne(?:ra)? )?avant la (?:limite|distance|decision)\b/], ['ko', /\b(?:par )?(?:ko|tko|k\.o\.?|knock-?out)(?: ?(?:\/|ou) ?tko)?(?![\w])/],
    ['sub', /\b(?:par )?soumission\b/], ['dec', /\baux points\b|\b(?:par |a la |sur )?decision\b(?! (?:unanime|partagee|majoritaire))/]];
  var VA = '(?:va|ira|aille|aller|arrive(?:ra)?)', LOIN = ' (?:a |au |jusqu\'a |jusqu\'au )(?:la )?(?:decision|distance|bout|limite|terme)';
  // « Le 1er set et le match » : un seul pari. « 2 à 3 buts », « de 1 à 12 points » : une fourchette, pas un score.
  var SET_MATCH = /\b(?:1er|premier|1) set *(?:et|puis|mais|,|\/|-|&|\+) *(?:(?:et|puis|mais) )?(?:(?:(?:gagne|perd|remporte)(?:ra)? )?(?:aussi )?(?:le |du )?match\b(?! nul)|(?:gagne|perd|l'emporte|s'impose)(?:ra)?\b)/, FOURCHETTE = /\b\d{1,2} ?(?:-|a|ou) ?\d{1,2} (?:buts?|goals?|points?|pts)\b/;
  // Ce qui peut suivre un nombre dit sans son unité (« plus de 2,5 contre Lille »).
  var APRES_NOMBRE = /^(?:contre|vs?|versus|face|sur|chez|dans|pour|entre|en|au|aux|avec|et|ou|mais|puis|cote|mise|total|le|la|les|un|une|ce|cet|cette|match|rencontre|du|des?|sans|tout|temps regle\w+|regle\w+|prolongations?|incluses?|comprises?|oui|non|live|direct|gagn\w+|vainqueur|asiatique|europeen\w*|handicap|donc|parce|car|je|j'\w*|on|qui|que|qu'\w*|si|soit|bien|safe|perdu|passe|rembourse|combine|simple|confiance|unites?|euros?)(?![a-z])/;
  // Au-delà, sans rien dire de plus, ce sont les corners, les cartons, les tirs du match : pas d'une seule équipe.
  var AU_MATCH = { corners: 7, cards: 3, sot: 7, shots: 19, fouls: 17, offs: 3 };
  function marches(Q) {
    var L0 = Q.p, out = [], m, q = '(\\d{1,3}(?:\\.\\d{1,2})?)';
    /** « Plus de 2,5 poteaux » : une chose que le site ne compte pas, pas des buts. Un nom de club porte sa majuscule. */
    function autreChose(x) {
      if (!x.u && !x.quoi && /^ ?(?:%|(?:km|cm|kg|min|mn|h)\b)/.test(Q.p.slice(x.j))) return true;
      var w = !x.u && !x.quoi && /^ ?([a-z][a-z'-]{2,}.*)/.exec(Q.p.slice(x.j));
      return !!w && /[a-zà-ÿ]/.test(Q.t.charAt(x.j + w[0].length - w[1].length)) && !APRES_NOMBRE.test(w[1]);
    }
    function a(k, m, x) { out.push(Object.assign({ k: k, i: m.i, j: m.j }, x)); }
    /** « Plus de 2,5 buts », « au moins 3 buts », « 3 buts ou plus » : un total. u : l'unité ; x : ce qu'il compte de particulier.
     *  « 3 buts et plus de 9,5 corners » : là, « et plus de » ouvre un autre pari. */
    function auMoins(u, x) {
      if (!(m = Q.prend(new RegExp('\\b(?:au moins|minimum) ' + q + u + '\\b')) || Q.prend(new RegExp('(?:^|[^\\d.+-])' + q + ' ?(?:\\+|(?:ou|et) plus)' + u + '(?![\\w])(?! d[e\'])')) || Q.prend(new RegExp('(?:^|[^\\d.+-])' + q + u + ' (?:ou|et) plus\\b(?! d[e\'])')))) return false;
      a('total', m, Object.assign({ ou: 'over', line: m[1] % 1 ? +m[1] : m[1] - 0.5, u: m[2] || '' }, x));
      return true;
    }
    /** « Au plus 2 buts », « 2 buts maximum », « 2 buts ou moins » : moins de 2,5. */
    function auPlus(u, x) {
      if (!(m = Q.prend(new RegExp('\\b(?:au plus|(?:au )?maximum|maxi?) ' + q + u + '(?![\\w.])')) || Q.prend(new RegExp('(?:^|[^\\d.+-])' + q + u + ' (?:(?:ou|et) moins|au plus|(?:au )?maximum|maxi?)\\b(?! d[e\'])')))) return false;
      a('total', m, Object.assign({ ou: 'under', line: m[1] % 1 ? +m[1] : +m[1] + 0.5, u: m[2] || '' }, x));
      return true;
    }
    function plusDe(u, x) {
      if (!(m = Q.prend(new RegExp('\\b(?:(plus|moins)(?: de| d\') ?|(over|under)(?: de)? ?)' + q + u + '(?![\\w.])')))) return false;
      a('total', m, Object.assign(sensDe(/plus|over/.test(m[1] || m[2]), m[3], m[4]), x));
      return true;
    }
    // Corners, cartons, rounds : un total comme un autre. Sans nombre (« le plus de corners »), c'est un autre pari.
    [['corners', 'corners?'], ['cards', 'cartons?(?: \\.+)?(?! ~)'], ['rounds', 'rounds?']].forEach(function (x) {
      var u = ' ?(' + x[1] + ')';
      if (!new RegExp('\\b' + x[1] + '\\b').test(Q.p)) return;
      var o = { quoi: x[0] }, lu = auMoins(u, o) || auPlus(u, o) || plusDe(u, o);
      if (!lu && (m = Q.prend(new RegExp('(?:^|[ ,:(])([+-]) ?(?:de )?' + q + u + '(?![\\w.])')))) { a('total', m, Object.assign(sensDe(m[1] === '+', m[2], m[3]), o)); lu = true; }
      // « Nombre de corners : moins de 9,5 » : ce qui est compté est dit avant.
      if (!lu && new RegExp('\\b(?:nombre|total) (?:de |des )?' + x[1] + '\\b').test(Q.p)) lu = auMoins('()?(?!\\w)', o) || auPlus('()?', o) || plusDe('()?', o);
      if (lu) while (Q.prend(new RegExp('\\b(?:(?:nombre|total) (?:de |des )?)?' + x[1] + '\\b'))) { /* redit */ }
    });
    // « Balles de set », « jeux de service », « buts refusés », « points au pied » : ni des sets, ni des jeux, ni les buts du match (js/markets.js).
    if (M.aPart(Q.p)) out.push({ k: 'autre', i: 0, j: 0 });
    // « Sinner perd le 1er set mais gagne le match » : un seul pari, chacun son gagnant.
    if (SET_MATCH.test(Q.p)) out.push({ k: 'autre', i: 0, j: 0 });
    // « Les deux gagnent un set », « un set partout » : chacun le sien.
    if ((m = Q.prend(/\b(?:les (?:deux|2)(?: joueu(?:rs|ses))?|chacune?(?: des (?:deux|2)(?: joueu(?:rs|ses))?)?|chaque joueu(?:r|se))(?: (?:gagne|remporte|prend|prenn)[a-z]*)? (?:au moins )?(?:un|1|son|leur) set\b(?: ?:? ?(?:non|oui)\b)?|\b(?:un|1) set (?:partout|chacune?|each)\b(?: ?:? ?(?:non|oui)\b)?/))) a('deuxsets', m, { yes: !/non$/.test(m[0]) });
    // « Ruud ne gagne pas un set », « aucun set pour Ruud » : l'autre gagne sans en perdre.
    else if ((m = Q.prend(/\b(?:ne |n')?(?:gagne|remporte|prend)(?:ra|r)? (?:pas (?:un (?:seul )?|1 |de |le moindre )|aucun |0 |zero )sets?\b|\b(?:pas (?:un(?: seul)?|1|de)|aucun|0|zero) sets? (?=pour\b)/))) a('zeroset', m, { autre: true });
    // « Sinner ne gagne pas » : l'autre, ou le nul quand il existe. Suivi d'un détail (« … pas en 2 sets »), le pari reste en toutes lettres.
    if ((m = Q.prend(/\b(?:ne |n')?(?:gagne(?:ra|nt|ront)?|bat(?:tra|tent|tront)?|s'impose(?:ra)?|l'emporte(?:ra)?) pas\b(?! (?:en|de|du|par|avec|sans|le|la|au|aux|a|plus|moins|d')\b)/, function (m) {
      return !/\b(?:en [2-5]|[1-5] sets?|(?:1er|2e|3e|premier|deuxieme|dernier) set|mi[- ]?temps|(?:de|par) \d|\d ?- ?\d|prolongations?)\b/.test(Q.p.slice(m.index + m[0].length).split(/[,;]| et | mais | puis | \+ /)[0]);
    }))) a('dc', m, { pas: true });
    else if (/\b(?:gagne(?:ra|nt|ront)?|bat(?:tra|tent|tront)?|s'impose(?:ra)?|l'emporte(?:ra)?) pas\b|\bsans (?:perdre|ceder|lacher|concede[rz]?)\b|\b(?:pas de|sans|aucune) prolongations?\b/.test(Q.p)) out.push({ k: 'autre', i: 0, j: 0 });
    // « Lyon - Monaco, pas de but » : moins de 0,5 dans le match.
    if (!/\bpremi?ere? equipe\b|\b1(?:er|re|ere) (?:equipe|but)/.test(Q.p) && (m = Q.prend(/\b(?:pas de|aucun|sans|zero|0) buts?\b(?= *(?:$|[,.])| {2,}| (?:a la|en|dans|au|avant|pendant) )(?: dans le match\b)?/))) a('total', m, { ou: 'under', line: 0.5, u: 'buts', zero: true });
    // Un combat : va-t-il à la décision, et comment finit-il ?
    if ((m = Q.prend(new RegExp('\\b(?:le combat )?(?:ne |n\')' + VA + ' pas' + LOIN + '\\b|\\b(?:le combat )?' + VA + LOIN + ' ?[:,]? ?non\\b(?:,? (?:fini|termine) avant)?')))) a('loin', m, { yes: false });
    else if ((m = Q.prend(new RegExp('\\b(?:le combat )?' + VA + LOIN + '\\b(?: ?[:,]? ?oui\\b)?(?:,? a la decision\\b)?')))) a('loin', m, { yes: true });
    else FINS.some(function (x) { m = Q.prend(x[1]); if (m) a('fin', m, { fin: x[0] }); return !!m; });
    // Qui marque en premier ?
    var nomme = Q.prend(/\b(?:premiere|1ere|1re) equipe (?:a marquer|qui marque(?:ra)?)\b(?: en (?:1er|premier))?/);
    if ((m = Q.prend(/\b(?:marque(?:ra)?|inscri(?:t|ra)) (?:en (?:1er|premier)|le (?:1er|premier) but)\b|\bouvre(?:ra)? (?:le score|la marque)\b|\b(?:1er|premier) but(?: du match)?(?: (?:pour|de|du|par)(?= ))?\b/))) a('premier', m);
    else if (nomme) a('premier', nomme, Q.prend(/\b(?:aucun but|pas de but|personne)\b/) ? { side: 'X' } : null);
    if (out.some(function (x) { return x.k === 'premier'; }) && /\b(?:minutes?|min|avant|apres)\b/.test(Q.p)) out.push({ k: 'autre', i: 0, j: 0 });
    // Mi-temps / fin de match, ou un pari ordinaire sur la première moitié.
    // « Mi-temps / fin de match : 1/N » : les deux signes.
    if ((m = Q.prend(MI_FIN))) { a('mf', m); if ((m = Q.prend(/(?:^|[ :(])([12nx]) ?[\/-] ?([12nx])(?= *(?:$|[,.;)]))/))) out[out.length - 1].dit = [m[1], m[2]].map(function (x) { return { 1: 'A', 2: 'B' }[x] || 'X'; }).join(''); }
    while (Q.prend(MI)) out.mi = true;
    // « PSG gagne mi-temps », « mi-temps : 1 », « mi-temps plus de 0,5 but » : la première. « 2e mi-temps », « chaque mi-temps » : non.
    if (!out.mi && Q.prend(/\bmi[- ]?temps\b(?= *(?:$|[:,;.+&(]|(?:[12nx]|(?:match )?nul|plus de|moins de|over|under)\b))/, function (m) { return !/\b(?:2e|2nde?|2eme|deuxieme|secondes?|deux|2|chaque|une|par|quelle?|meilleure|autre|les|des|toutes|entre|apres|fin de) $/.test(L0.slice(0, m.index)); })) out.mi = true;
    // « PSG mène », sans dire quand : ce n'est pas « PSG gagne ».
    if (!out.mi && /\bmene(?:nt|ra|ront)?\b/.test(Q.p)) out.push({ k: 'autre', i: 0, j: 0 });
    // « PSG gagne et plus de 2,5 buts » : le nom du marché le dit aussi.
    if (Q.prend(/\bresultat(?: du match)? ?(?:et|\+|&) (?:(?:le )?(?:nombre|total) de buts|(?:les )?(?:deux|2) equipes marquent)\b/)) out.deux = true;
    // Le tie-break d'abord : « break » tout seul est un autre pari, « 2 tie-breaks ou plus » aussi.
    if ((m = Q.prend(/\b(?:[2-9]|super|plus d'un|(?:plus|moins) de [\d.]+)[ -]?(?:tie ?-?breaks?|jeux? decisifs?)\b/))) a('autre', m);
    else {
      if ((m = Q.prend(/\b(?:pas de|aucun|sans|0) tie ?-?break\b|\btie ?-?break(?: dans le match)? ?:? ?non\b/))) a('tb', m, { yes: false });
      else if ((m = Q.prend(/\b(?:un |au moins un |il y a(?:ura)? un )?(?:tie ?-?break|jeu decisif)(?: ?:? ?oui| dans le match)?\b/))) a('tb', m, { yes: true });
    }
    while ((m = Q.prend(SET_MATCH) || Q.prend(FOURCHETTE) || Q.prend(AUTRE))) out.push({ k: 'autre', i: m.i, j: m.j });
    if ((m = Q.prend(/\b(?:les )?(?:deux|2) equipes (?:ne marquent pas|ne marqueront pas)\b|\b(?:btts|(?:deux|2)(?: equipes)? marquent) ?:? ?non\b|\bpas de buts? d'un cote\b/))) a('btts', m, { yes: false });
    else if ((m = Q.prend(/\bles (?:deux|2)(?: equipes)? (?:marquent|marqueront|vont marquer|a marquer)\b|\bbtts(?: ?:? ?oui)?\b|\b(?:les )?(?:deux|2) equipes marqu(?:ent?|es?|er)\b|\b(?:(?:ca|cela|on) )?(?:va )?marquer? des (?:deux|2) cotes\b|\bbuts? des (?:deux|2) (?:cotes|equipes)\b/))) a('btts', m, { yes: true });
    if ((m = Q.prend(/\brembourse(?:e?s?)? si (?:le |match |un )*nul\b|\bdraw no bet\b|\bdnb\b|\bnul ?[=:]? ?rembourse\b/))) a('dnb', m);
    if ((m = Q.prend(/\bdouble chance ?:? ?(1 ?[xn]|[xn] ?2|1 ?2)?(?![\w])|\b(1[xn]|[xn]2)\b/))) while (Q.prend(/\bou (?:le |un |match )*(?:nul|egalite)\b|\b(?:match )?nul ou\b/)) { /* « Lens ou nul » : redit */ }
    if (m) a('dc', m, { dc: /1.*[xn]/.test(m[1] || m[2] || '') ? '1X' : /[xn].*2/.test(m[1] || m[2] || '') ? 'X2' : /1.*2/.test(m[1] || '') ? '12' : null });
    else if ((m = Q.prend(/\bou (?:le |un |match )*(?:nul|egalite)\b/))) a('dc', m, { nul: 'apres' });
    else if ((m = Q.prend(/\b(?:match )?nul ou\b/))) a('dc', m, { nul: 'avant' });
    // « Sinner ne perd pas un set » : il gagne sans en perdre, et pas « Sinner ou nul ».
    else if ((m = Q.prend(/\bne perd(?:ra)? (?:pas (?:un |le moindre |de |d'un |1 )?|aucun )sets?\b/))) a('zeroset', m);
    else if ((m = Q.prend(/\bne perd(?:ra|ent|ront)? pas\b|\b(?:reste(?:ra)? |est |sera )?invaincue?s?\b/))) a('dc', m, { nul: 'apres', perdPas: true });
    if ((m = Q.prend(/\b(?:gagne(?:ra|r)? |remporte(?:ra|r)? |prend(?:ra)? |vainqueur (?:du )?|gagnant (?:du )?)?(?:le |au |du |dans le )?(?:1er|premier) set\b|\bset 1\b/))) a('set1', m, { ici: !/gagn|remport|prend|vainq/.test(m[0]) });
    if ((m = Q.prend(/\b(?:gagne(?:ra|r)?|remporte(?:ra|r)?|prend(?:ra)?|au moins|gagne au moins) (?:au moins )?(?:un|1) (?:petit )?set\b(?! a (?:\d|une?|zero|rien|deux|trois)\b| ?[-:\/] ?\d)/))) a('unset', m);
    // « Sinner gagne plus d'un set », « au moins 2 sets » : les siens, pas ceux du match.
    else if ((m = Q.prend(/\b(?:gagne|remporte|prend|perd)(?:ra|r)? (?:(?:plus|moins) de|au (?:moins|plus)|maximum|minimum) [\d.]+ sets?\b/))) a('autre', m);
    // « Sinner perd un set » : l'autre en gagne un ; ce n'est pas « Sinner perd ».
    else if ((m = Q.prend(/\bperd(?:ra)? (?:au moins )?(?:un|1) set\b/))) a('unset', m, { perd: true });
    // « Ruud 1 set », « un set pour Ruud » : un set, pas le premier (propre() écrit « 1er » quand c'est lui). Ni « +1 set », ni « plus d'un set ».
    else if ((m = Q.prend(/\b(?:un|1) set\b(?! a\b| ?[-:\/] ?\d)/, function (x) { return !/(?:\b(?:plus|moins|et|ou|en|a|de|que|pas)|\bd'|[\d.,+-]) ?$/.test(Q.p.slice(0, x.index)); }))) a('unset', m);
    // Score : « 2-0 », « 2 sets à 1 », « en 2 sets », « score exact 2-1 ».
    if ((m = Q.prend(/\b(?:score (?:exact|final) ?:? ?(?:de )?)?(\d{1,3}) ?(?:-|sets? a|a) ?(\d{1,3})(?: sets?)?(?![\d.%])\b/, function (x) { return !/^[\d ]+a[\d ]+$/.test(x[0]) || +x[1] < 6; }))) a('score', m, { score: +m[1] + '-' + +m[2] });
    else if ((m = Q.prend(/\ben (?:exactement )?[2-5] (?:petits )?(?:sets?|manches?)(?: secs?| exactement)?\b(?! (?:(?:au )?(?:maxi|mini)|(?:ou|et|au) (?:plus|moins)\b(?! d)))/))) a('ensets', m, { n: +/\d/.exec(m[0])[0] });
    Q.prend(/\bpair ?(?:\/|ou) ?impair\b/);
    if ((m = Q.prend(/\b(im)?pair\b/))) a('parite', m, { par: m[1] ? 'odd' : 'even' });
    // Plus / moins. « bat Untel de plus de 7 points » : un écart, donc un handicap. « Gagne avec plus de 2,5 buts » : le total du match.
    if ((m = Q.prend(/\b(?:d'|de |par |avec )un(?: seul| petit)? (?:but|point) d'(?:ecart|avance)\b/))) a('autre', m);
    var u = '(?: ?(jeux?|games?|sets?|buts?|goals?|points?|pts|maps?|manches?|frames?|runs?))?', ec = '(?: d\'(?:ecart|avance))';
    // « Gagne par 2 buts ou moins », « de moins de 3 buts », « avec 2 buts d'écart maximum » : 1 ou 2 buts d'écart, pas un total ni un handicap (js/precis.js).
    var haut = '(?:d\'|de |par )(?:au (?:plus|maximum) |maximum |moins de )' + q + u + ec + '?\\b', bas = q + u, fins = ' (?:(?:ou|et) moins|(?:au )?maximum|au plus|maxi?)\\b';
    if ((m = Q.prend(new RegExp('\\b(?:' + haut + '|(?:de |par )' + bas + ec + '?' + fins + '|avec (?:(?:au (?:plus|maximum)|maximum|moins de) ' + bas + ec + '\\b|' + bas + '(?:' + ec + fins + '|' + fins + ec + '\\b)))')))) a('autre', m);
    if ((m = Q.prend(new RegExp('\\b(?:de|par|avec(?= plus de [\\d.]+ ?[a-z]* d\'(?:ecart|avance))) plus de ' + q + u + ec + '?\\b')))) a('ligne', m, { line: -(m[1] % 1 ? +m[1] : +m[1] + 0.5), u: m[2] || '', dit: true });
    else if ((m = Q.prend(new RegExp('\\b(?:de|par|avec) (?:au moins )?' + q + u + '(?:' + ec + '| ou plus)(?: ou plus| minimum)?\\b'), function (x) { return !/\b(?:plus|moins) $/.test(Q.p.slice(0, x.index)); }))) a('ligne', m, { line: -(m[1] % 1 ? +m[1] : m[1] - 0.5), u: m[2] || '', dit: true });
    else if (auMoins(u) || auPlus(u) || plusDe(u)) {
      // « Sinner laisse moins de 8,5 jeux à Ruud » : ceux que gagne l'autre.
      if (/^(?:jeux?|games?)$/.test(out[out.length - 1].u) && /\blaisse(?:nt|ra|ront)? *$/.test(Q.p.slice(0, out[out.length - 1].i))) { out[out.length - 1].cede = true; Q.prend(/\blaisse(?:nt|ra|ront)?\b/); }
    }
    // « Humbert moins 4,5 jeux » (le signe, dicté) : un handicap, ou un total selon la taille de la ligne.
    else if ((m = Q.prend(new RegExp('\\b(plus|moins) ' + q + u + '(?![\\w.])')))) a('ligne', m, { line: m[1] === 'plus' ? +m[2] : -m[2], u: m[3] || '' });
    else if ((m = Q.prend(new RegExp('([+-]) ?de ' + q + u + '(?![\\w.])')))) a('total', m, sensDe(m[1] === '+', m[2], m[3]));
    else if ((m = Q.prend(new RegExp('(?:\\bhandicap(?: asiat\\w+)? ?:? ?)?\\(?([+-]) ?' + q + '\\)?' + u + '(?![\\w.])'), function (x) {
      // « 6-4,5 » n'en est pas un ; « Cloud9 -1,5 », « Schalke 04 -1,5 » : le chiffre est dans le nom.
      var av = Q.p.slice(0, x.index);
      return /handicap/.test(x[0]) || !/[\d.] ?$/.test(av) || (/\d $/.test(av) && /^[+-]\d+[.,]\d/.test(x[0]));
    }))) {
      // « +2,5 buts », « -2,5 buts » : le total du match, comme on l'écrit partout. « -1,5 but » reste un handicap.
      if (/^(?:but|goal)/.test(m[3] || '') && m[2] % 1 && !/handicap/.test(m[0]) && +m[2] >= (m[1] === '+' ? 1.5 : 2.5)) a('total', m, sensDe(m[1] === '+', m[2], m[3]));
      else a('ligne', m, { line: +(m[1] + m[2]), u: m[3] || '', dit: /handicap/.test(m[0]), asie: /asiat/.test(m[0]), et: /(?:\bet|&|\+|,|\bavec) *$/.test(Q.p.slice(0, m.i)) });
    }
    // Le nombre d'une chose inconnue, ou des buts d'une sorte à part (« de la tête », « contre son camp », « par équipe ») : en toutes lettres.
    m = out[out.length - 1];
    if (m && (m.k === 'total' || m.k === 'ligne') && (autreChose(m) || /^ (?:d'(?:ecart|avance)\b|(?:de|dans|pour|par|sur) (?:la tete|chaque|chacun\w*|equipe|mi-?temps|coups? francs?|penalt\w+|corners?|contre|l'exterieur|loin)|contre (?:son|leur) camp|csc|(?:hors|en dehors) de la surface)\b/.test(Q.p.slice(m.j)))) out.push({ k: 'autre', i: m.i, j: m.j });
    if ((m = Q.prend(/\b(?:match )?nul\b|\begalite\b/))) a('nul', m);
    // Temps réglementaire ou prolongations comprises : deux marchés différents au hockey.
    out.prol = !!Q.prend(/\bprolongations?\b/); out.regl = !!Q.prend(/\b1n2\b|\btemps reglementaire\b/);
    // « Plus de 9,5 jeux dans le 1er set » : un pari sur ce set, pas deux paris.
    var ici = out.filter(function (x) { return x.ici; })[0], la = out.filter(function (x) { return x !== ici; });
    if (ici && la.length === 1 && !/\bet\b|\+|&/.test(Q.p.slice(Math.min(ici.j, la[0].j), Math.max(ici.i, la[0].i)))) out.splice(0, 2, { k: 'autre', i: Math.min(ici.i, la[0].i), j: Math.max(ici.j, la[0].j) });
    // « Lyon - PSG prolongations » : y en aura-t-il ? Avec un autre pari, elles sont comprises dedans.
    if (out.prol && !out.length && !out.mi && ![GAGNE, BAT, A_BATTU, PERD].some(function (r) { return r.test(Q.p); })) out.push({ k: 'autre', i: 0, j: 0 });
    // « Lyon - PSG, but en première mi-temps » : ce n'est pas le résultat à la mi-temps.
    // « PSG concède plus de 4,5 corners », « subit 12 tirs » : ceux de l'autre, à la main.
    if (/\b(?:concede|subi(?:t|ss|r))\w*/.test(Q.p)) out.push({ k: 'autre', i: 0, j: 0 });
    if (out.mi && !out.length && /\b(?:buts?|points?|essais?|scores?|marque\w*|encaisse\w*|\d+)\b/.test(Q.p)) out.push({ k: 'autre', i: 0, j: 0 });
    // Un « plus de… », un « maximum » que rien n'a lu : ce n'est pas « Lyon gagne ».
    if (!out.length && /\b(?:plus|moins) (?:de |d'|que )|\b(?:maximum|minimum|au (?:plus|moins)|(?:ou|et) (?:plus|moins))\b/.test(Q.p)) out.push({ k: 'autre', i: 0, j: 0 });
    return out;
  }
  /** « plus de 2 buts » veut dire 3 ou plus : la ligne des bookmakers est 2,5. */
  function sensDe(plus, n, u) { n = +n; return { ou: plus ? 'over' : 'under', line: n % 1 ? n : plus ? n + 0.5 : n - 0.5, u: u || '', entier: !(n % 1) }; }

  var CONTRE = '(?:contre|face a(?:ux?)?|devant|vs|versus)';
  // « … aces de », « … corners pour » : le nom qui suit est celui dont on compte les aces, les corners.
  var COMPTE_DE = /\b(?:aces?|fautes?|breaks?|corners?|cartons?(?: (?:jaunes?|rouges?))?|expulsions?|penalt(?:y|ys|ies)|prolongations?|tirs?(?: cadres?)?|hors[- ]jeux?|jeux|buts?|points?|pts)(?: (?:ou|et) (?:plus|moins)| (?:au )?(?:minimum|maximum|moins|plus))? (?:pour |de |du |des |par |d')(?:le |la |les |l')?$/;
  var BAT = new RegExp('\\b(?:va battre|bat(?:s|tra|tent|tront)?|(?:gagne(?:ra|r|nt)?|vainqueurs?|victoires?|gagnante?|s\'impose(?:ra)?|l\'emporte(?:ra)?)(?: son match| le match)? ' + CONTRE + '|domine(?:ra)?|sort(?:ira)?(?! (?:en|au|aux|des|du|de) )|elimine(?:ra)?|ecrase(?:ra)?)\\b');
  var A_BATTU = /\ba (?:battu|domine|elimine|sorti)\b/, PERD = new RegExp('\\b(?:perd(?:ra|ent|ront)?|s\'incline(?:ra|nt|ront)?|(?:est |sera )?battue?s? par|a perdu)(?: ' + CONTRE + ')?\\b');
  /** Ce qui se joue sur une saison ou un tableau entier : « PSG éliminé en quart », « Lens champion », « Metz relégué », « Lens top 4 ». */
  var TOURS = '(?:quarts?|demie?s?|finales?|huitiemes?|seiziemes?|8es?|16es?)', DANS_LE_TABLEAU = new RegExp('\\b(?:en|aux?) ' + TOURS + '\\b');
  var PARCOURS = new RegExp('\\b(?:eliminee?s?|sort(?:ira|ent)?|sortie?s?|quitte(?:ra)?) (?:en|au|aux|des|du) (?:phases? de |1er |premier |2e |3e |deuxieme |troisieme )?(?:' + TOURS + '|poules?|groupes?|tour)\\b|' +
    '\\b(?:finalistes?|champion(?:ne)?s?|releguee?s?|promue?s?|descend(?:ra|ent)?|sur le podium|(?:re)?monte(?:ra|nt)?(?= en\\b| *$| {2,})|top ?(?:[2-9]|1[0-35-9]|20))\\b');
  /** « Ligue des champions », « Champions Cup » : des compétitions, où l'on joue un match. */
  function parcours(p) { return PARCOURS.test(p.replace(/\b(?:ligue|coupe|trophee|tournoi)s? des champions\b|\bchampions? (?:league|cup)\b/g, ' ')); }
  // L'équipe à part du club ou du pays (js/prog.js : aPart).
  var A_PART = /\b(?:feminin(?:e|s|es)?|femmes|dames|espoirs|u ?-?(1[5-9]|2[0-3]))\b/;
  // Des championnats où ne jouent que des femmes : « D1 Arkema : Lyon bat PSG ».
  var ENTRE_ELLES = /\b(?:arkema|liga f|wsl|nwsl|frauen)\b/;
  function partDe(nom) { var n = U.normName(nom || ''), m = A_PART.exec(n); return ENTRE_ELLES.test(n) ? 'féminines' : !m ? '' : m[1] ? 'U' + m[1] : /^esp/.test(m[0]) ? 'U21' : 'féminines'; }
  var NEUTRE = new RegExp('\\b(?:' + CONTRE + '|affront(?:e|ent|era)|recoit|recevra|rencontre(?:nt|ra)?)\\b');
  var GAGNE = /\b(?:a gagne|gagne(?:ra|r|nt|ront)?|gagnante?s?|vainqueurs?|victoires?|s'impose(?:ra)?|l'emporte(?:ra)?|remporte(?:ra|nt)?(?: le match)?|sec(?:he)?|passe(?:ra)?)\b(?: ?:)?(?: (?:de |du |des |d'))?/;

  /** Les sports que disent les mots du marché, le plus probable d'abord. */
  var MOTS_SPORT = [
    [/\b(?:hors|arrets? de|temps de)[- ]jeux?\b/, ['Football']],
    [/\b(?:1[5-9]|[2-9]\d)(?:\.\d)? ?buts?\b/, ['Handball']],                         // « plus de 58,5 buts »
    [/\bjeux?\b|\btie ?-?break\b|\baces?\b|\bdoubles? fautes?\b|\bbreaks?\b(?! de (?:plus|moins|\d))/, ['Tennis', 'Padel']], [/\bsets?\b/, ['Tennis', 'Volleyball', 'Tennis de table', 'Badminton', 'Padel', 'Fléchettes']],
    [/\b(?:[1-9]|1\d)(?:\.\d)? ?\+? ?passes?\b(?! (?:de |a la )?touchdowns?)/, ['Basketball', 'Football', 'Hockey', 'Handball', 'Volleyball']],
    [/\btouchdowns?\b|\byards?\b/, ['Football US']], [/\bhome ?runs?\b|\bstrike ?outs?\b/, ['Baseball']], [/\bessais?\b/, ['Rugby']], [/\bframes?\b/, ['Snooker']], [/\bkills?\b|\bmaps?\b/, ['eSport']],
    [/\brebonds?\b|\bpaniers?\b|\b3 (?:points|pts)\b|\bdouble[- ]double\b|\btriple[- ]double\b/, ['Basketball']], [/\baux points\b|\bdecision\b/, ['MMA', 'Boxe']], [/\bpoints?\b|\bpts\b/, ['Basketball', 'Rugby', 'Football US', 'Baseball', 'Volleyball']],
    [/\btirs? cadres?\b/, ['Football', 'Hockey']], [/\bcorners?\b|\bcartons?\b/, ['Football']], [/\bbuts?\b|\bbuteurs?\b|\bpasseurs?\b|\bpasse decisive\b|\bmi[- ]?temps\b|\bdeux equipes\b|\bbtts\b/, ['Football', 'Hockey', 'Handball']], [/\brounds?\b|\bko\b|\bsoumission\b/, ['MMA', 'Boxe']]
  ];
  var SPORTS_DITS = /\b(?:au |en |du |de |match de |pari )?(tennis de table|ping ?-?pong|tennis|foot(?:ball)? (?:us|americain)|foot(?:ball)?|basket(?:ball)?|rugby|hand(?:ball)?|hockey(?: sur glace)?|volley(?:-?ball)?|baseball|mma|boxe|flechettes|snooker|badminton|padel|e-?sports?|golf|formule 1|f1|cyclisme)\b/;

  /** « Riyad Mahrez buteur », « Roland Sallai marque » : un prénom, pas un tournoi. i, j : le mot. */
  function prenomDe(L, i, j) {
    var x = /^ ([a-z][a-z'-]+)/.exec(L.p.slice(j));
    return !/[ -]/.test(L.p.slice(i, j).trim()) && !!x && !arret(x[1]) && /\b(?:buteurs?|marqueurs?|passeurs?|marque(?:nt|ra|ront)?)\b/.test(L.p.slice(j).split(/[,;:]| [-\/] /)[0]);
  }
  /** La compétition citée : une de la liste (« Ligue 1 »), ou un tournoi de tennis (« à Rome », « Masters de Madrid », « Challenger de Lyon »). */
  function competition(L, o) {
    var i, m, C = o.comps || [];
    /** « Juan Martin Del Potro », « Ares Teixido Garcia » : un mot du nom ; « Mannheim gagne en DEL » : la compétition, en capitales. */
    function deSonNom(x, brut) {
      var w = /(del|ares)$/i.exec(brut), y = /^ ([a-z][a-z'-]+)/.exec(L.p.slice(x.index + x[0].length));
      return !!w && !!y && !arret(y[1]) && (w[1] !== w[1].toUpperCase() || L.t === L.t.toUpperCase());
    }
    if ((m = L.prend(/\b(?:(au|en) |le |du |ce )?(?:grand prix|gp) (?:de |du |d'|des )?([a-z]{3,}(?: [a-z]{3,})?)/))) return { nom: 'Grand Prix ' + capitales(m.brut(0).replace(/^.*?(?:prix|gp) /i, '')), sport: 'F1', i: m.i, en: !!m[1] };
    /** « Mboko (CAN) bat Swiatek » : le Canada, pas la Coupe d'Afrique. */
    function unPays(n) { return n === 'can' && o.noms.reperer(L.p, arret, L.t).some(function (it) { return sportsDe(it).every(N.individuel); }) && !!L.prend(/\(?\bcan\b\)?/); }
    for (i = 0; i < C.length; i++) if (C[i].rx.test(L.p) && !unPays(C[i].n) && (m = L.prend(C[i].rx, function (x, brut) { return !prenomDe(L, x.index, x.index + x[0].length) && !deSonNom(x, brut); }))) return { nom: C[i].nom, sport: C[i].sport, i: m.i, en: /^(?:a|au|aux|en) /.test(m[0]) };
    return null;
  }
  var LIEU = /\b(?:(?:au|a|en|du|de|le|l'|aux) ?)?((masters(?: 1000)?|atp(?: ?(?:1000|500|250))?|wta(?: ?(?:1000|500|250|125))?|challenger|itf|tournoi|open|[mw](?:15|25|35|50|75|100))(?: (?:de |d'|du |des |a )?([a-z][a-z']+(?:[ -][a-z][a-z']+){0,2}))?)/;
  function tournoi(L, o, gens) {
    var noms = BK.Tournois.noms(), m, x, place;
    /** « Santiago Luna », « FC Tokyo » : un mot du nom (gens : les noms entiers, js/noms.js), pas un lieu. */
    function dansUnNom(i, j) { return (gens || []).some(function (e) { return i >= e.i && j <= e.j; }); }
    function capital(s) { return s === s.toLowerCase() ? s.replace(/(^|[\s'-])([a-zà-ÿ])/g, function (a, b, c, i) { return i && /^(?:de|du|des|d|la|le|les)(?![a-zà-ÿ])/.test(s.slice(i + b.length)) ? a : b + c.toUpperCase(); }).replace(/\b(Atp|Wta|Itf)\b/g, function (a) { return a.toUpperCase(); }) : s; }
    /** Le plus long nom de tournoi par lequel ce texte commence. */
    function connu(s) { return noms.filter(function (n) { return (s + ' ').indexOf(n + ' ') === 0; })[0] || null; }
    if ((m = LIEU.exec(L.p))) {
      x = m[3] ? U.normName(m[3]) : ''; place = connu(x);
      // Ville inconnue (« Challenger de Lyon ») : un seul mot, et pas un nom de joueur.
      if (!place && m[3] && !/^(?:tournoi|open)$/.test(m[2]) && !arret(x.split(' ')[0]) && !o.noms.reperer(m[3].split(/[ -]/)[0], arret).some(function (y) { return !y.flou && N.individuel(y.l[0].x.sport); })) place = x.split(' ')[0];
      if (place || !/^(?:tournoi|open)$/.test(m[2])) {
        var d = m.index + m[0].indexOf(m[1]), f = place ? d + m[1].length - m[3].length + place.length : d + m[2].length, nom = L.t.slice(d, f);
        L.vide(m.index, f);
        return { nom: capital(nom.replace(/^tournoi (?:de |d'|du )?/i, '')), sport: 'Tennis', i: m.index, en: /^(?:a|au|aux|en) /.test(m[0]) };
      }
    }
    // « à Doha » ; sans « à », seulement un nom qui n'est pas aussi un club (« Wimbledon », « Indian Wells »).
    for (var i = 0; i < noms.length; i++) {
      var rx = new RegExp('(?:\\b(a|au|a l\') ?)?\\b(' + noms[i].replace(/ /g, '[ \'-]+') + ')\\b'), g = rx.exec(L.p);
      if (!g || !(g[1] || noms[i].indexOf(' ') > 0 || !o.noms.reperer(noms[i], arret).length) || (!g[1] && (prenomDe(L, g.index, g.index + g[0].length) || dansUnNom(g.index, g.index + g[0].length)))) continue;
      var de = g.index + g[0].length - g[2].length, brut = L.t.slice(de, de + g[2].length), off = SP.info('Tennis').comps.filter(function (c) { return U.normName(c) === noms[i]; })[0];
      L.vide(g.index, g.index + g[0].length);
      return { nom: off || capital(brut), sport: 'Tennis', i: g.index, en: !!g[1] };
    }
    return null;
  }

  /* ── Les noms ── */
  function capitales(s) { return s === s.toLowerCase() ? s.replace(/(^|[\s'’.-])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }) : s; }
  /** Les mots que rien n'a expliqués : des noms qu'on ne connaît pas, avec leur place. */
  function inconnus(Q) {
    var re = /[a-z0-9]+/g, m, out = [], c = null;
    while ((m = re.exec(Q.p))) {
      var j = m.index + m[0].length;
      if (arret(m[0]) || (m[0].length < 2 && !/^[A-Z]$/.test(Q.t.slice(m.index, j)))) { c = null; continue; }
      if (c && /^(?:[ .'-]|\. |, ?(?=[A-Z]\b))$/.test(Q.t.slice(c.j, m.index))) c.j = j;
      else out.push(c = { i: m.index, j: j, l: [], inconnu: true });
    }
    // « Max Kilman », « Micky van de Ven » : le nom entier, tel qu'il est écrit, même s'il contient des mots courants (noms()).
    (Q.noms || []).forEach(function (x) {
      if (Q.t.slice(x.i, x.j) === x.t) out = out.filter(function (y) { return y.j <= x.i || y.i >= x.j; }).concat({ i: x.i, j: x.j, l: [], inconnu: true, entier: true });
    });
    out.forEach(function (x) { x.t = Q.t.slice(x.i, x.j); });
    return out.filter(function (x) { return x.t.replace(/[^a-zA-ZÀ-ÿ]/g, '').length > 1; }).sort(function (x, y) { return x.i - y.i; });
  }
  /** Le meilleur poids d'un nom repéré, et ses fiches à ce poids. */
  function fiches(it, sport) {
    var l = it.l.filter(function (e) { return !sport || e.x.sport === sport; }), p = l.reduce(function (a, e) { return Math.max(a, e.poids); }, 0);
    return l.filter(function (e) { return e.poids === p; }).map(function (e) { return e.x; });
  }
  // Des équipes de rugby qui portent le surnom d'une équipe américaine.
  var SURNOM_OVALE = /^(?:bulls|sharks|lions|chiefs|blues|hurricanes|reds|rebels|warriors|falcons|saints|tigers|bears)$/;
  /** Ses sports, au meilleur poids ; tous : même là où ce n'est qu'un mot du nom. */
  function sportsDe(it, tous) { var s = []; (tous ? it.l.map(function (e) { return e.x; }) : fiches(it)).forEach(function (x) { if (s.indexOf(x.sport) === -1) s.push(x.sport); }); return s; }
  /** Les sports que ces deux camps ont en commun ; « Rangers - Bruins » : pas ceux de Glasgow, le seul sport où les deux noms existent, même en partie.
   *  Un pays ne joue pas contre un club : « Canadiens - Rangers », c'est Montréal. */
  function sportsDeux(x, y) {
    var l = sportsDe(x).filter(function (s) { return sportsDe(y).indexOf(s) !== -1; });
    if (l.length) return l;
    l = sportsDe(x, true).filter(function (s) { return x.l.some(function (e) { return e.x.sport === s && y.l.some(function (f) { return f.x.sport === s && !e.x.pays === !f.x.pays; }); }); });
    return l.length === 1 ? l : [];
  }
  /** Ce nom est-il celui d'une équipe de ce sport, ou un mot de son nom ? « Paris », trop courant pour être cherché seul, est aussi le Paris Basketball. */
  function joue(it, sport) {
    var n = U.normName(it.t);
    return sportsDe(it, true).indexOf(sport) !== -1 || N.publics().some(function (p) { return p.sport === sport && p.genre === 'camp' && U.normName(p.nom).split(' ').indexOf(n) !== -1; });
  }
  /** Une équipe, et pas un joueur de tennis ou un combattant. */
  function estEquipe(it) { return it.l.some(function (e) { return e.x.genre === 'camp' && !N.individuel(e.x.sport); }); }
  /** « Ravens - Browns : Denzel Boston marque un touchdown » : un nom de famille, pas la ville. L'affiche est déjà dite, et un prénom le précède. */
  function patronyme(it, items, L) {
    var m = /(?:^|[^A-Za-zÀ-ÿ])([A-ZÀ-Þ][A-Za-zÀ-ÿ'.-]*) $/.exec(L.t.slice(0, it.i)), l = items.filter(estEquipe);
    return !!m && l.indexOf(it) > 1 && MOT_JOUEUR.test(L.p) && /^[A-ZÀ-Þ]/.test(L.t.slice(it.i)) && !arret(U.normName(m[1])) && !VIDE.test(m[1]) &&
      !items.some(function (x) { return x.j === it.i - 1; });
  }
  /* Ce qui se compte pour un joueur de club, et le pari que c'est (js/sports.js). */
  var SE_COMPTE = [
    [/\brebonds?\b|\b(?:double|triple)[- ]double\b/, ['p_reb']], [/\btouchdowns?\b/, ['p_td']], [/\byards?\b/, ['p_recyd']], [/\bhome ?runs?\b/, ['p_hr']], [/\bstrike ?outs?\b/, ['p_ks']], [/\bkills?\b/, ['p_kills']],
    [/\bessais?\b(?! (?:libres?|qualif))/, ['p_try']], [/\bbuteurs?\b/, ['p_goal', 'p_goals']], [/\b(?:recoit|prend) (?:un|le|son|deux) (?:\w+ )?cartons?\b/, ['p_card']], [/\bpasses? decisives?\b|\bassists?\b|\bpasseurs?\b|\d ?\+? ?passes?\b/, ['p_assist', 'p_ast']],
    [/\b(?:paniers?|tirs?|shoots?) (?:a |de )?(?:3|trois) ?(?:points?|pts)\b/, ['p_3pt']], [/\btirs? cadres?\b/, ['p_sot']]
  ];
  /* « Zirkzee but » : le sien. « 1er but », « but en 2e mi-temps », « aucun but » : du match, ou d'une équipe. */
  var PAS_LE_SIEN = /\b(?:1er|premier|dernier|prochain|aucun|sans|pas de|\d ?(?:e|eme)) but\b|\bbut (?:en|dans|avant|apres|encaisse|contre|sur|a la|des|de la|pour|par)\b/;
  /* Ce qui se compte pour lui, d'après la phrase. « plus de 14,5 points » : trop peu pour une équipe de basket ; un quart-temps ou une mi-temps, non. */
  function compte(p) {
    var c = SE_COMPTE.filter(function (x) { return x[0].test(p); })[0];
    return c ? c[1] : pointsJoueur(p) ? ['p_pts'] : /\bbut\b/.test(p) && !PAS_LE_SIEN.test(p) ? ['p_goal'] : null;
  }
  function pointsJoueur(p) { var m = /(\d+(?:\.\d+)?) ?\+? ?(?:points?|pts)\b/.exec(p); return !!m && +m[1] < 46 && !/\bquart|\bmi[- ]?temps\b|\bperiodes?\b|\bsets?\b/.test(p); }
  /**
   * « Jalen Williams plus de 14,5 points » : pas Mark Williams (snooker), ni un footballeur du même nom. Un nom connu, seul dans la phrase, mais dans
   * des sports où ce pari n'existe pas : c'est quelqu'un d'autre, gardé comme il est écrit. dit : le sport ou la compétition de la phrase.
   */
  function homonyme(it, items, p, dit) {
    var t = compte(p) || (/\bmarque(?:nt|ra|ront)?\b/.test(p) ? ['p_goal', 'p_try', 'p_td', 'p_hr'] : null), autre = items.some(function (x) { return x !== it && !estEquipe(x); });
    // « Porro buteur » n'est pas Porto, « Antonio buteur » n'est pas San Antonio : une équipe à moitié reconnue, collée à un mot qui ne se dit que d'un joueur.
    if (!autre && estEquipe(it) && it.l.every(function (e) { return it.flou || e.poids === 1; }) && (/^ ?(?:1er |premier )?(?:buteur|passeur|marqueur|touchdown|home ?run)\b/.test(p.slice(it.j)) || /\b(?:buteur|passeur|marqueur|touchdown|home ?run) ?:? ?$/.test(p.slice(0, it.i)))) return true;
    // « Wolf plus de 14,5 points » n'est pas Wolfsburg, « Palis essai » n'est pas Paris : rien de cela ne se compte dans leur sport.
    if (items.length === 1 && estEquipe(it) && t && it.l.every(function (e) { return (it.flou || e.poids === 1) && !compteChezElle(e.x.sport); })) return true;
    /** Au hockey, un joueur marque des points, mais pas quinze ; au volley, « points » se dit surtout d'un joueur. */
    function compteChezElle(s) {
      return t[0] !== 'p_pts' ? existe(s) : ['Basketball', 'Rugby', 'Football US'].indexOf(s) !== -1 || (s === 'Hockey' && /(?:^|[^\d.])[0-5](?:\.\d)? ?\+? ?(?:points?|pts)\b/.test(p));
    }
    function existe(s) { var J = SP.info(s).joueurs; return !!J && t.some(function (y) { return J.markets.indexOf(y) !== -1; }); }
    /** Dans un de ses sports, ce pari-là existe. */
    function possible(x) { return x.l.some(function (e) { return e.poids > 1 && (dit ? e.x.sport === dit : existe(e.x.sport)); }); }
    if (!t || estEquipe(it) || (dit && !existe(dit))) return false;
    // « Nadir ou Barcola buteur », « PSG - OM : Nadir ou Traoré marque » : le Nadir et le Traoré du basket sont quelqu'un d'autre.
    return !possible(it) && (!autre || /\bbuteurs?\b/.test(p) || items.some(function (x) { return x !== it && (estEquipe(x) ? x.l.some(function (e) { return existe(e.x.sport); }) : possible(x)); }));
  }
  /** « PSG - OM : Nadir passeur » : au foot, celui du basket est quelqu'un d'autre. « Lyon - Monaco : Okobo plus de 4,5 passes » n'en dit pas tant. l : les sports de l'affiche. */
  function sportAffiche(p, l) { return l.length === 1 && (l[0] === 'Basketball' ? /\bmarque(?:nt|ra|ront)?\b/ : /\b(?:buteurs?|passeurs?|marque(?:nt|ra|ront)?)\b/).test(p) ? l[0] : null; }
  /* Des mots courants qui sont aussi un prénom ou un nom (« Max Kilman », « José Sá »), et les petits mots d'un nom (« Micky van de Ven »). */
  var AUSSI_NOM = /^(?:max|ben|kelly|ace|dix|sa|bah|[a-z]|[a-z] [a-z])$/, PETIT = N.PETIT, VAN = /^(?:van|von|ter|ten)$/, SUITE = N.SUITE;
  /* Ce qui se compte ou se dit autour d'un pari, et n'est jamais quelqu'un (« joueur 25+ points », « course à 20 points », « Passes de Wembanyama »). */
  var CHOSE = /^(?:joueurs?|joueuses?|paniers?|course|contres?|interceptions?|plaquages?|lancers?|franc|francs|ecarts?|marge|series?|avance|record|moyenne|performances?|stats?|statistiques?|rec|nombre|pack|boosts?|boostee?s?|super ?cotes?|promo|offre|differences?|avantage|ensemble|cumules?|additionnes?|reunis|capitaine|rookie|pivot|ailier|arriere|leader|duo|trio|quintette|starters?|fourchettes?)$/;
  function chose(n) { return CHOSE.test(n) || MOT_JOUEUR.test(n); }
  var memePersonne = N.memePersonne;
  /**
   * Un prénom et un nom écrits côte à côte sont ceux d'une seule personne : celle qu'on connaît si tout concorde (« Alex Sarr », « Kilian Mbappé »),
   * sinon quelqu'un d'autre, gardé comme il est écrit (« Zach Collins », « Carsen Edwards », « Max Kilman »). Seulement là où un joueur de club compte
   * quelque chose (points, buts, essais…). Rend les noms à prendre en entier ; items : les noms repérés, corrigés sur place.
   */
  function noms(L, items) {
    var out = [], fort = compte(L.p), W = [], m, re = /[^\s\d,;:()\/+@€$%&"«»!?=*#|]+/g, run = [], runs = [];
    if (!fort && !/\bmarque(?:nt|ra|ront)?\b/.test(L.p)) return out;
    while ((m = re.exec(L.t))) W.push({ t: m[0], i: m.index, j: m.index + m[0].length, n: U.normName(m[0]) });
    var plat = !W.some(function (w, k) { return k && /^[A-ZÀ-ÞŠŽČĆĐŁŚ]/.test(w.t); });            // tout en minuscules : les majuscules ne disent rien
    /** Assez pour nommer quelqu'un : deux mots, « van Dijk », ou un nom composé (« Murray-Boyles » n'est pas Jamal Murray). */
    function entier(r) {
      return r.reduce(function (n, w) { return n + (PETIT.test(w.n) || SUITE.test(w.n) ? 0 : /^[A-ZÀ-Þ][^-]+-[A-ZÀ-Þ][^-]/.test(w.t) ? 2 : 1); }, 0) > (r.length && VAN.test(r[0].n) ? 0 : 1);
    }
    function finit() {
      while (run.length && PETIT.test(run[run.length - 1].n)) run.pop();
      if (entier(run)) runs.push(run);
      run = [];
    }
    W.forEach(function (w, k) {
      var maj = w.t.charAt(0) !== w.t.charAt(0).toLowerCase(), av = W[k - 1], colle = run.length && w.i - av.j === 1;
      var courant = !w.n || w.n.split(' ').every(arret) || chose(w.n), nom = !!w.n && (courant ? maj && AUSSI_NOM.test(w.n) && !(av && /^(?:mise|cote|gain|pari)$/.test(av.n)) : maj || plat);
      if (run.length && !colle) finit();
      if (nom || ((run.length || (VAN.test(w.n) && !plat)) && PETIT.test(w.n))) run.push(w); else finit();
    });
    finit();
    runs.forEach(function (r) {
      function dans(it) { return it.i >= r[0].i && it.j <= r[r.length - 1].j; }
      /** Une équipe nommée sans ambiguïté : « Lakers James », « Sixers Embiid ». */
      function equipe(it) { return deClub(it) && !it.flou; }
      /** « Coby White » : White est Derrick White avant d'être un mot de « Chicago White Sox ». */
      function deClub(it) { return estEquipe(it) && !fiches(it).every(function (x) { return x.genre === 'joueur'; }); }
      var siens = items.filter(dans), i, j;
      siens.filter(equipe).forEach(function (it) {
        var a = r.filter(function (w) { return w.j <= it.i; }), b = r.filter(function (w) { return w.i >= it.j; });
        r = a.length > b.length ? a : b;
      });
      siens = r.length ? items.filter(dans) : [];
      if (!entier(r) || siens.some(equipe)) return;
      i = r[0].i; j = r[r.length - 1].j;
      var mots = r.map(function (w) { return w.n; }).join(' ').split(' '), gens = siens.filter(function (it) { return !deClub(it); });
      if (siens.length === 1 && !siens[0].flou && siens[0].i <= i && siens[0].j >= j) return;                // un nom connu, en entier
      if (!gens.length && !r.some(function (w) { return AUSSI_NOM.test(w.n) || / /.test(w.n); }) && (!fort || plat || fort[0] === 'p_pts' || !(siens.length || r.some(function (w) { return PETIT.test(w.n); })))) return;
      // « but de Haaland Medvedev en 2 sets » : deux noms de famille connus.
      if (gens.length > 1 && gens.every(function (it) { var n = U.normName(L.t.slice(it.i, it.j)); return !it.flou && it.l.some(function (e) { var nom = U.normName(e.x.nom); return e.poids > 1 && (nom === n || nom.split(' ').pop() === n || (e.x.alias || []).some(function (a) { return U.normName(a) === n; })); }); })) return;
      // « Embiid Maxey » : deux joueurs du même sport, chacun par son nom.
      if (gens.length > 1 && gens.every(function (it) { return !it.flou && fiches(it).some(function (x) { return x.genre === 'joueur' && fiches(gens[0]).some(function (y) { return y.genre === 'joueur' && y.sport === x.sport; }); }) && it.l.some(function (e) { return e.poids === 3; }); })) return;
      var bon = gens.map(function (it) { return { it: it, l: it.l.filter(function (e) { return memePersonne(e.x.nom, mots); }) }; }).filter(function (x) { return x.l.length; })[0];
      for (var k = items.length - 1; k >= 0; k--) if (dans(items[k]) && (!bon || items[k] !== bon.it)) items.splice(k, 1);
      if (bon) { bon.it.i = i; bon.it.j = j; bon.it.l = bon.l.map(function (e) { return { x: e.x, poids: 3 }; }); } else out.push({ i: i, j: j, t: L.t.slice(i, j) });
    });
    return out;
  }
  var VIDE = /^(?:[FCASRUKVBGODLTMH]{2,4}|Club|Stade|Olympique|Racing|Sporting|Union|Real|Saint|St|New|Los|San|Royal)$/;
  /** Comment l'écrire : l'orthographe connue si une seule personne ou équipe porte ce nom, sinon ce qui est écrit. */
  function nomDe(it, sport) { return sonNom(it, sport) + (it.part ? ' ' + it.part : ''); }
  function sonNom(it, sport) {
    if (it.nom) return it.nom;
    // « Cerundolo », « Andreeva » : ils sont deux, on garde ce qui est écrit.
    var l = sport && N.individuel(sport) ? it.l.filter(function (e) { return e.poids > 1 && e.x.sport === sport; }).map(function (e) { return e.x; }) : [];
    if (!l.length) l = fiches(it, sport);
    var r = l.reduce(function (a, x) { return Math.min(a, x.rang); }, 9), noms = {};
    // Les paris déjà notés d'abord : l'abonné garde son orthographe.
    l.filter(function (x) { return x.rang === r; }).forEach(function (x) { noms[U.normName(x.nom)] = x.nom; });
    var k = Object.keys(noms);
    return k.length === 1 ? noms[k[0]] : capitales(it.t);
  }

  /** Le jour dit est-il celui du match ? Déjà joué (m.passe) : à un jour près, l'heure du tournoi n'est pas la nôtre et un match finit après minuit. */
  function bonJour(m, date) { return m.day === date || (!!m.passe && Math.abs(U.dayDiff(m.day, date)) === 1); }
  function midi(j) { return Date.parse(j + 'T12:00:00Z'); }
  /** 'joue' : le pari est gagné ou perdu, son match a commencé ; true : remboursé, cash-out ; '' : rien n'est dit. */
  function finiDe(g) { return g.vu || g.statut === 'won' || g.statut === 'lost' ? 'joue' : g.statut ? true : ''; }
  /** Le match du programme où ces noms jouent : {m, A, B} (rangs des noms), ou null. fini : finiDe. */
  function matchDe(items, o, sport, date, fini) {
    var best = null, seuls = [];
    function force(it, m, c) {
      var nom = c === 'A' ? m.a : m.b, p = 0, part = it.part ? ' ' + it.part : '';
      // « Euro féminin : France gagne » : jamais le match des hommes.
      if (it.part && BK.Prog && BK.Prog.aPart(nom) !== BK.Prog.aPart(it.part)) return 0;
      it.l.forEach(function (e) { if (e.x.match === m && e.x.camp === c) p = Math.max(p, e.poids); });
      if (p === 3 || N.individuel(m.sport) || !BK.Prog) return p;
      // Le même club sous un autre nom (« OM » et « Marseille »).
      if (fiches(it).some(function (x) { return x.genre === 'camp' && !x.match && x.sport === m.sport && BK.Prog.memeCamp(x.nom + part, nom); })) return 3;
      return p || (BK.Prog.memeCamp(it.t + part, nom) ? 1 : 0);
    }
    (o.matchs || []).forEach(function (m) {
      if (sport && m.sport !== sport) return;
      if (date && !bonJour(m, date)) return;
      if (!date && !fini && m.done) return;
      if (fini === 'joue' && m.start > o.now) return;
      var a = items.map(function (it) { return force(it, m, 'A'); }), b = items.map(function (it) { return force(it, m, 'B'); });
      var note = -1, A = null, B = null, i, j;
      for (i = 0; i < items.length; i++) for (j = 0; j < items.length; j++) if (i !== j && a[i] && b[j] && a[i] + b[j] > note) { note = a[i] + b[j]; A = i; B = j; }
      // Déjà joué : le plus près du jour dit, sinon le plus récent.
      var avenir = m.start > o.now, x = { m: m, A: A, B: B, note: note + (avenir ? 0.5 : 0) + (m.mu ? 0.2 : 0), d: Math.abs(m.passe ? midi(m.day) - (date ? midi(date) : o.now) : (m.start || o.now) - o.now) };
      if (note > 0) { if (!best || x.note > best.note || (x.note === best.note && x.d < best.d)) best = x; }
      else if (items.length === 1 && (a[0] || b[0]) && (avenir || date || fini)) seuls.push({ m: m, A: a[0] ? 0 : null, B: a[0] ? null : 0, note: Math.max(a[0], b[0]), nom: U.normName(a[0] ? m.a : m.b), d: x.d, mu: m.mu ? 0 : 1 });
    });
    if (best || !seuls.length) return best;
    // Un seul nom : son prochain match, si c'est bien le même joueur ou la même équipe partout.
    var top = seuls.reduce(function (a, x) { return Math.max(a, x.note); }, 0);
    seuls = seuls.filter(function (x) { return x.note === top; }).sort(function (x, y) { return x.mu - y.mu || x.d - y.d; });
    // « Berrettini gagne », alors qu'un autre Berrettini joue aussi, ou joue seul : celui que tout le monde connaît d'abord ; à vérifier d'un coup d'œil.
    if (N.individuel(seuls[0].m.sport)) {
      var stars = fiches(items[0]).filter(function (x) { return x.rang === 2 && !x.match && x.sport === seuls[0].m.sport; });
      var siens = stars.length === 1 ? seuls.filter(function (x) { return [stars[0].nom].concat(stars[0].alias || []).some(function (n) { return N.memePersonne(n, x.nom.split(' ')); }); }) : seuls;
      if (siens.length < seuls.length) { seuls = siens.length ? siens : seuls; seuls[0].doute = true; }
    }
    var une = seuls.every(function (x) { return x.nom === seuls[0].nom || (BK.Prog && BK.Prog.memeCamp(x.nom, seuls[0].nom)); });
    return une ? seuls[0] : null;
  }

  /**
   * Une ligne du ticket, à partir de son bout de phrase. x : ce que l'écran a
   * demandé en plus {sport, choix: 'A' | 'B' | 'X'}. proche : le sport du pari d'à côté ; sur : le même, s'il ne fait pas de doute.
   */
  function ligne(texte, o, g, x, proche, sur) {
    var L = atelier(texte), net = L.p, s = { odds: coteDe(L), cotes: [] }, m, c0 = s.odds;
    // « Alcaraz et Sinner 1,40 1,30 » : toutes les cotes du bout ; lire() les rend aux bonnes lignes.
    while (c0 && s.cotes.length < 12) { s.cotes.push(c0); c0 = coteDe(L); }
    var comp = competition(L, o);
    var items = o.noms.reperer(L.p, arret, L.t), n0;
    // Un joueur que le site ne connaît pas, à côté d'un autre : decouper() l'a reconnu.
    if (x && x.lui && (m = L.p.indexOf(M.plat(x.lui.dit))) !== -1 && items.every(function (it) { return it.j <= m || it.i >= m + x.lui.dit.length; })) {
      items.push({ i: m, j: m + x.lui.dit.length, l: [{ x: x.lui, poids: 3 }] });
      items.sort(function (a, b) { return a.i - b.i; });
    }
    n0 = items.length;
    var entiers = noms(L, items).concat(items.entiers || []);
    items = items.filter(function (it) { return !patronyme(it, items, L); });
    var cites = items, gens = items.filter(function (it) { return !it.flou && !estCamp(it); });
    var sien = (x && x.sport) || (comp && comp.sport) || SP.canon(((SPORTS_DITS.exec(L.p) || [])[1] || '').replace(/^foot(?:ball)? (?:us|americain)$/, 'football americain'));
    var deux = items.filter(estEquipe);
    // « Le XV de France » : du rugby, sauf si la phrase dit un autre sport.
    var ovale = !sien && /\b(?:xv|quinze) (?:de (?:la )?|du |d')[a-z]/.test(L.p) ? 'Rugby' : null;
    sien = sien || ovale || sportAffiche(L.p, deux.length === 2 ? sportsDeux(deux[0], deux[1]) : []);
    items = items.filter(function (it) { return !homonyme(it, items, L.p, sien); });
    items.forEach(function (it) { it.t = L.t.slice(it.i, it.j); });
    // « à Rome », « Masters de Madrid » : un lieu, si aucune équipe n'est citée par ailleurs.
    var equipes = items.filter(function (it) { return sportsDe(it).every(function (x) { return !N.individuel(x); }); });
    if (!comp && (!equipes.length || LIEU.test(L.p) || (equipes.length === 1 && items.length > 1))) {
      if ((comp = tournoi(L, o, entiers))) items = items.filter(function (it) { return /\S/.test(L.p.slice(it.i, it.j)); });
    }
    // « Osaka gagne en Australie » : le pays où l'on joue, pas une adversaire.
    if (items.some(function (it) { return !it.flou && it.l.length && sportsDe(it).every(N.individuel); })) items = items.filter(function (it) {
      var la = it.l.some(function (y) { return y.x.pays; }) && !sportsDe(it).some(N.individuel) && /\b(?:en|aux?) $/.exec(L.p.slice(0, it.i));
      if (la) L.vide(la.index, it.j);
      return !la;
    });
    var Q = atelier(L.t);
    Q.noms = entiers;
    items.forEach(function (it) { Q.vide(it.i, it.j); });
    var dit = null;
    x = x || {};
    if ((m = Q.prend(SPORTS_DITS))) dit = SP.canon(m[1].replace(/^foot(?:ball)? (?:us|americain)$/, 'football americain'));
    dit = x.sport || dit || ovale;
    // « Ace Bailey » : un prénom, pas un ace.
    var nu = entiers.reduce(function (p, x) { return p.slice(0, x.i) + p.slice(x.i, x.j).replace(/./g, ' ') + p.slice(x.j); }, Q.p);
    var avantMarche = Q.t, motifs = (MOTS_SPORT.filter(function (x) { return x[0].test(nu); })[0] || [])[1] || [], motif = motifs.indexOf(o.sport) !== -1 ? o.sport : motifs[0] || null;
    // « Dupont bat Durand » : deux adversaires, pas un pari sur le rugbyman du même nom. « Alexandrova - Garland : plus de 19,5 aces » : du tennis, pas la NBA.
    var duel = N.individuel(dit || (comp && comp.sport) || (motifs[0] === 'Tennis' && motif) || '') ||
      ([BAT, A_BATTU, PERD].some(function (r) { return r.test(Q.p); }) || items.some(enFace)) && !MOT_JOUEUR.test(Q.p);
    /** « Alexandrova - Garland » : un joueur de club en face d'une joueuse de tennis ou d'un nom inconnu, donc quelqu'un d'autre. */
    function enFace(it, k) {
      if (estCamp(it)) return false;
      var T = ' ?(?:-|\\/|' + CONTRE + ') ?', y = [items[k - 1], items[k + 1]].filter(function (x) { return x && new RegExp('^' + T + '$').test(x.j <= it.i ? L.p.slice(x.j, it.i) : L.p.slice(it.j, x.i)); })[0], m;
      if (y) return estCamp(y) && !estEquipe(y);
      m = new RegExp('(?:^|[ ,;:(])([a-z][a-z\'.]+)' + T + '$').exec(L.p.slice(0, it.i)) || new RegExp('^' + T + '([a-z][a-z\'.]+)').exec(L.p.slice(it.j));
      return !!m && !arret(m[1]);
    }
    var joueur = duel ? null : joueurDe(Q, L, items, dit || (comp && comp.sport), motif || proche || (/\bmarque(?:ra)?\b/.test(Q.p) ? SP.info(o.sport || '').joueurs && o.sport || 'Football' : null), items.length < n0), duo = null;
    if (joueur && joueur.duo) { duo = joueur; joueur = null; items = items.filter(function (it) { return duo.duo.indexOf(it) === -1; }); }
    if (joueur) { items = items.filter(function (it) { return it !== joueur.it; }); if (joueur.doute) s.doute = true; }
    // Un joueur, mais pas le pari (« Mbappé, 10 € à 2 ») : on demandera lequel.
    else if (!duo) s.seul = items.filter(function (it) { return !it.flou && it.l.every(function (e) { return e.x.genre === 'joueur'; }); }).map(function (it) { return it.l[0].x; })[0] || null;
    // Un joueur de club n'est jamais un camp (« Mbappé gagne » ne dit pas quel match).
    items = items.filter(function (it) {
      if (estCamp(it)) return true;
      it.l = []; it.inconnu = true;                                          // « Cannes » n'est pas « Kane » : un nom qu'on ne connaît pas
      return it.flou || duel;
    });
    var mk = joueur || duo ? [] : marches(Q);

    // Qui contre qui : d'abord les mots qui séparent deux camps.
    var sep = null, sens = null;
    if ((m = Q.prend(A_BATTU))) { sep = m; sens = 'A'; g.vu = 'won'; }
    else if ((m = Q.prend(PERD))) { sep = m; sens = 'B'; if (/a perdu/.test(m[0])) { g.vu = 'lost'; sens = 'A'; } }
    else if ((m = Q.prend(BAT))) { sep = m; sens = 'A'; }
    else if ((m = Q.prend(NEUTRE))) sep = m;
    var verbe = null, verbes = [];
    // « bat Victoire Lansaman » : un prénom.
    while ((m = Q.prend(GAGNE, function (m) { return !/^victoire/.test(m[0]) || !entiers.some(function (e) { return e.i === m.index; }); }))) { if (!verbe) verbe = m; verbes.push(m); if (/^a gagne/.test(m[0])) g.vu = 'won'; }
    // « PSG mène à la mi-temps » : le résultat à la mi-temps.
    var mene = mk.mi && Q.prend(/\b(?:mene(?:ra|nt)?|(?:est |sera )?devant)\b/);
    if (!verbe) verbe = mene || null;
    // « Euro féminin : France bat Espagne », « France - Espagne (Espoirs) » : dit une fois, pour les deux équipes.
    var part = partDe(comp && comp.sport === 'Football' ? comp.nom : '');
    while ((m = Q.prend(A_PART, function (m) { return !entiers.some(function (e) { return m.index < e.j && m.index + m[0].length > e.i; }); }))) part = partDe(m[0]);
    // « Espagne championne du monde », « Maroc champion d'Afrique » : ni « monde » ni « Europe » n'est un nom.
    Q.prend(/\bchampion(?:ne)?s? (?:du monde|d'(?:europe|afrique|asie|amerique(?: du sud)?|hiver|automne)|olympiques?|en titre)\b/);
    var nouveaux = inconnus(Q);
    items = items.concat(nouveaux).sort(function (x, y) { return x.i - y.i; });
    var sport = dit || (comp && comp.sport) || (joueur && joueur.sport) || (duo && duo.sport) || null, A = null, B = null;
    function avant(p) { var r = null; items.forEach(function (it) { if (it.j <= p) r = it; }); return r; }
    function apres(p) { return items.filter(function (it) { return it.i >= p; })[0] || null; }
    function entre(x, y) { return L.p.slice(x.j, y.i); }
    if (sep) {
      A = avant(sep.i); B = apres(sep.j);
      // « contre Lyon, Paris gagne » : l'adversaire d'abord, le camp ensuite.
      if (!A && B) A = items.filter(function (it) { return it !== B && !it.inconnu && !memes(it, B); })[0] || null;
      // « PSG - Lyon : PSG perd » : son adversaire est dans l'affiche.
      if (A && !B) items.forEach(function (it, i) { var y = items[i + 1]; if (!B && y && y.j <= A.i && !memes(it, y) && /^ ?(?:[-\/]|contre|vs\.?) ?(?:les? |la |l')?$/.test(entre(it, y))) B = memes(it, A) ? y : memes(y, A) ? it : null; });
    }
    if (!A || !B) {
      // « PSG - OM », « Sinner/Ruud » ; sinon deux noms connus dans la même phrase.
      // « Kouame M. - Mensik J. », « M. Kouame - J. Mensik » : leurs initiales sont autour.
      for (var i = 0; i + 1 < items.length && !sep; i++) if (/^(?:[ .]?[a-z])?\.? ?[-\/] ?(?:[a-z]\. ?){0,2}$/.test(entre(items[i], items[i + 1])) && !memes(items[i], items[i + 1])) { A = items[i]; B = items[i + 1]; s.tiret = true; break; }
      if (!sep && !A) {
        var su = items.filter(function (it) { return !it.inconnu; });
        A = su[0] || items[0] || null;
        B = su.slice(1).filter(function (it) { return !memes(it, A); })[0] || (A && items.filter(function (it) { return it.inconnu && it !== A && /^[ ,]{1,2}$/.test(it.i > A.j ? entre(A, it) : entre(it, A)); })[0]) || null;
        if (B && B.i < A.i) { var tmp = A; A = B; B = tmp; }
      }
    }
    function memes(x, y) { return x === y || (!!x && !!y && (x.l.some(function (e) { return y.l.some(function (f) { return f.x === e.x && f.poids === e.poids; }); }) || U.normName(x.t) === U.normName(y.t))); }
    if (A && B && memes(A, B)) B = null;
    // « Les Canadiens battent la Finlande au hockey » : le pays, pas le club de Montréal.
    [[A, B], [B, A]].forEach(function (p) {
      var l = p[0] && p[1] && p[1].l.some(function (e) { return e.x.pays && e.poids > 2; }) ? p[0].l.filter(function (e) { return e.x.pays; }) : [];
      if (l.length && l.every(function (e) { return e.poids < 3; }) && U.normName(p[0].t) === 'canadiens') { p[0].l = l; p[0].nom = l[0].x.nom; }
    });

    // Le sport : dit, sinon celui que les deux camps ont en commun, sinon celui des mots du pari.
    var cits = [A, B].filter(function (x) { return x && x.l.length; }).map(sportsDe);
    var communs = cits.length === 2 ? sportsDeux(A, B) : cits[0] || [], pasFoot = null;
    // « Australie - Japon : plus de 2,5 buts » : du foot, même si on les joue d'abord au rugby ; « Wolves - Spurs nul » : pas la NBA.
    var voulus = motifs.length ? motifs : mk.some(function (y) { return y.k === 'nul'; }) && !communs.some(function (z) { return SP.info(z).draw; }) ? ['Football'] : [];
    if (communs.length && voulus.length && cits.length && !voulus.some(function (z) { return communs.indexOf(z) !== -1; })) {
      var autres = voulus.filter(function (z) { return [A, B].every(function (it) { return !it || !it.l.length || it.l.some(function (e) { return e.poids > 1 && e.x.genre === 'camp' && e.x.sport === z; }); }); });
      if (autres.length) communs = autres.slice(0, 1);
    }
    // « Leinster - Sharks », « Bulls bat Lions » : du rugby, pas San José ni Detroit.
    if (cits.length === 2 && !communs.length && (sep || s.tiret) && [A, B].every(function (it, i) { return cits[i].indexOf('Rugby') !== -1 || SURNOM_OVALE.test(U.normName(it.t)); })) {
      [A, B].forEach(function (it, i) { if (cits[i].indexOf('Rugby') === -1) { it.l = []; it.inconnu = it.ovale = true; it.flou = false; } });
      communs = ['Rugby'];
    }
    // « Scheffler remporte le Masters » : du golf, même si « Masters » fait penser au tennis.
    if (!dit && comp && cits.length && !joueur && cits.every(function (l) { return l.indexOf(comp.sport) === -1; }) && ![A, B].some(function (x) { return x && x.flou; })) sport = null;
    // « Venise - Tenerife : plus de 155,5 points », « Monaco - Paris : Paris -4,5 » : pas du foot, même si le site connaît d'abord ces villes au foot.
    if (!sport && !joueur && !duo && (!communs.length || communs.indexOf('Football') !== -1) && !/\bkm\b/.test(Q.p)) {
      var points = function (y) { return !y.quoi && (!y.u || /^(?:point|pts)/.test(y.u)); }, la = [];
      if (mk.some(function (y) { return y.k === 'total' && (y.line >= 100 || (y.line >= 60 && /\bmarque(?:nt|ra|ront)?\b/.test(L.p))) && points(y); })) la = ['Basketball', 'Volleyball'].some(function (z) { return communs.indexOf(z) !== -1; }) ? [] : ['Basketball'];
      else if (A && B && communs.length && mk.some(function (y) { return y.k === 'ligne' && Math.abs(y.line) >= 4.5 && points(y); })) la = ['Basketball', 'Rugby', 'Handball'].filter(function (z) { return joue(A, z) && joue(B, z); });
      if (la.length) {
        sport = la.indexOf(o.sport) !== -1 ? o.sport : la.length === 1 ? la[0] : null;
        communs = la.concat(communs.filter(function (z) { return la.indexOf(z) === -1; }));
        pasFoot = la;
      }
    }
    // « Monaco - Paris : Mike James plus de 15,5 points et Monaco gagne » : le même match, donc du basket.
    if (!sport && !motif && sur && A && B && joue(A, sur) && joue(B, sur) && (SP.info(sur).draw || !mk.some(function (y) { return y.k === 'nul' || (y.k === 'dc' && y.dc !== '12'); }))) sport = sur;
    if (!sport) sport = communs.length === 1 ? communs[0] : communs.length ? (communs.indexOf(motif) !== -1 ? motif : motifs.filter(function (x) { return communs.indexOf(x) !== -1; })[0] || (communs.indexOf(sur) !== -1 ? sur : null)) : motif;

    // « Martin bat Rosier », alors que Martin joue Rossi ce soir : l'adversaire du programme d'abord.
    [[A, B], [B, A]].forEach(function (p) {
      var it = p[0], net = p[1];
      if (!it || !net || (!it.inconnu && !it.flou) || net.inconnu || net.flou) return;
      (o.matchs || []).some(function (m) {
        var c = (sport && m.sport !== sport) || (g.jour ? !bonJour(m, g.jour) : m.done && !g.statut && !g.vu) ? null : net.l.filter(function (e) { return e.x.match === m && e.poids > 1; })[0];
        var face = c && (c.x.camp === 'A' ? m.b : m.a), l = face && N.plausible(it.t, face) ? o.noms.proche(face, m.sport) : null;
        if (l) { it.l = l; it.inconnu = false; it.flou = true; }
        return !!l;
      });
    });
    // Un nom inconnu en face d'un nom connu : cherché dans ce sport-là (« Sinner bat Rud », « Marseille - Lion »).
    [[A, B], [B, A]].forEach(function (p) { var it = p[0], l = it && it.inconnu && !it.ovale && !(p[1] && p[1].inconnu) && sport ? o.noms.proche(it.t, sport) : null, dit = l ? U.normName(it.t).split(' ') : []; if (l && (dit.length < 2 || l.some(function (e) { return N.individuel(sport) ? memePersonne(e.x.nom, dit) : N.memeClub(e.x, dit); }))) { it.l = l; it.inconnu = false; it.flou = true; } });

    // Une équipe féminine ou de jeunes ne joue que ses pareilles : « France - Espagne (F) ». Une réserve, si.
    if (BK.Prog && !N.individuel(sport)) {
      var dits = !!part;
      [A, B].forEach(function (it) { var p = it ? /^(?:f|u\d\d)$/.exec(BK.Prog.aPart(it.t)) : null; if (p && !part) part = p[0] === 'f' ? 'féminines' : p[0].toUpperCase(); });
      // « Newport - Crystal Palace U21 » : une équipe première peut jouer des jeunes. « France - Espagne U21 », non.
      if (part) [A, B].forEach(function (it) { if (it && !BK.Prog.aPart(it.t) && (it.inconnu || estEquipe(it)) && (dits || part === 'féminines' || it.l.some(function (e) { return e.x.pays && e.poids > 2; }))) it.part = part; });
    }
    // « Les Bleues » : le nom connu est « France », ce qui est écrit dit les féminines. Elles le restent.
    if (BK.Prog && !N.individuel(sport)) [A, B].forEach(function (it) {
      var p = it && !it.part && !it.inconnu && estEquipe(it) ? /^(?:f|u\d\d)$/.exec(BK.Prog.aPart(it.t)) : null;
      if (p && !BK.Prog.aPart(sonNom(it, sport))) it.part = p[0] === 'f' ? 'féminines' : p[0].toUpperCase();
    });
    // Le match du programme.
    var camps = [A, B].filter(Boolean), lien = camps.length ? matchDe(camps, o, sport, g.jour, finiDe(g)) : null;
    // « Rangers » : Glasgow pour la liste, mais seul New York joue ce soir. À vérifier d'un coup d'œil.
    if (!lien && camps.length && !dit && !comp && !joueur && !motif && camps.every(function (it) { return fiches(it).every(function (x) { return x.rang === 2; }); })) {
      if ((lien = matchDe(camps, o, null, g.jour, finiDe(g)))) s.doute = true;
    }
    if (!lien && !sport && communs.length > 1) sport = !pasFoot && communs.indexOf(o.sport) !== -1 ? o.sport : communs[0];
    s.joueur = !!joueur || !!duo; s.connu = !!joueur && !joueur.it.inconnu;
    if (lien) { sport = lien.m.sport; if (lien.doute) s.doute = true; }
    if (!sport && s.seul && !A && !B) sport = s.seul.sport;
    s.sport = sport || o.sport || null; s.sur = !!sport; s.seul = s.seul && s.seul.nom;

    // Qui est choisi ? Le verbe, « sur X », le mot collé au handicap… ; sinon le premier nommé, à confirmer.
    /** Un bout du nom suffit, s'il n'est que dans un des deux : « Angela Hill - Shanelle Dyer : Dyer gagne ». */
    function bout(it, x) { var m = x ? U.normName(x.t).split(' ') : []; return U.normName(it.t).split(' ').every(function (w) { return m.indexOf(w) !== -1; }); }
    function cote(it) {
      if (!it) return null;
      if (memes(it, A) || memes(it, B)) return memes(it, A) ? 'A' : 'B';
      var a = bout(it, A), b = bout(it, B);
      return a === b ? null : a ? 'A' : 'B';
    }
    var choix = sens;
    if (verbe) {
      // « vainqueur Sinner », « victoire de Sinner », « Paris - Marseille, gagne Paris » ; sinon le sujet est devant le verbe.
      var v = apres(verbe.j), w = avant(verbe.i), suivi = v && /^ *(?:l'|le |la |les )?$/.test(L.p.slice(verbe.j, v.i));
      var redit = suivi && items.some(function (it) { return it !== v && it.j <= v.i && memes(it, v); });
      // « Sinner - Ruud vainqueur » : lequel ? On demandera.
      if (w && w === B && A && (sep || s.tiret)) w = null;
      choix = cote(suivi && (redit || !w || /vainqueur|victoire|gagnant/.test(verbe[0])) ? v : w) || choix;
    }
    // « Sinner - Ruud : Sinner » : le nom redit est le choix.
    items.forEach(function (it) { if (!choix && A && B && it !== A && it !== B && it.i > B.i) choix = cote(it); });
    items.forEach(function (it) { if (!choix && !s.tiret && cote(it) && /\bsur (?:le |la |les |l')?$/.test(L.p.slice(0, it.i))) choix = cote(it); });
    function colle(q) { var x = avant(q.i); return !!x && L.p.slice(x.j, q.i).trim().length < 4; }
    function pres(q) {
      var x = avant(q.i), y = apres(q.j);
      // « PSG contre Lens -1,5 » : le premier nommé joue, l'autre est son adversaire. « PSG - Lens remboursé si nul » : lequel ? On demandera.
      // Sans rien entre les deux noms (« victoire de Monaco Benfica moins de 4,5 corners »), un nombre est à celui d'à côté.
      if (x && x === B && A && A.i < B.i && colle(q) && (sep || s.tiret || /^(?:ligne|set1|unset|zeroset|dnb|premier)$/.test(q.k))) return sep && !/^v/.test(sep[0]) ? 'A' : null;
      return cote(colle(q) ? x : y && L.p.slice(q.j, y.i).trim().length < 4 ? y : x || y);
    }
    /** « … corners pour Lyon » : ceux de l'équipe nommée juste après. */
    function pour(q) { var y = apres(q.j), m = y && /^ ?(pour|de|du|des|d'|par) ?(?:le |la |les |l')?$/.exec(L.p.slice(q.j, y.i)); return m ? m[1] : false; }
    /** « … buts de Lyon contre Lille » : ceux de Lyon (son camp). « … buts pour Lyon - Lille » : ceux du match (null). */
    function deLui(q) { var y = apres(q.j), z = y && apres(y.j); return pour(q) && !(z && /^ *[-\/]? *$/.test(L.p.slice(y.j, z.i))) ? cote(y) : null; }
    /** « Lyon plus de 4,5 corners » : ceux de l'équipe nommée juste avant. */
    function juste(q) { var x = avant(q.i); return !!x && /^[ :]*$/.test(L.p.slice(x.j, q.i)); }
    /** « PSG - Lyon plus de 9,5 corners », « plus de 9,5 corners PSG Lyon » : ceux du match, pas de l'équipe d'à côté. */
    function match(q) {
      var x = avant(q.i), y = apres(q.j);
      return !!A && !!B && (x ? x === B && A.i < B.i : y === A && !pour(q));
    }
    /**
     * « PSG - OM 1 et plus de 2,5 buts », « PSG - OM : 2 (+1,5) », « Sinner - Ruud 1er set : 1 » : le signe, juste après l'affiche ou tout au bout, vaut
     * le nom du camp. Rend la phrase avec ce nom, ou null.
     */
    function signe() {
      var m = /^ ?[:,(]? ?([12nx])(?=$|[ ,:()+&])/.exec(L.p.slice(B.j)), i = m ? B.j + m[0].length - 1 : -1;
      if (!m || Q.p.charAt(i) !== m[1] || COMPTE_APRES.test(L.p.slice(i + 1)) || /^ ?(?:€|euros?\b|u\b|unites?\b|h\b)/.test(L.p.slice(i + 1))) {
        // « 1er quart-temps : 1 », oui ; « buts en 1re mi-temps : 2 », non.
        m = mk.some(function (y) { return /^(?:dnb|ligne|set1|unset|premier)$/.test(y.k); }) || ((mk.mi || /\b(?:mi[- ]?temps|quart(?:[- ]?temps)?|tiers(?:[- ]?temps)?|set|periode|manche) ?: ?[12nx][ .)]*$/.test(L.p)) &&
          !/\b(?:buts?|points?|pts|corners?|cartons?|jeux|aces?|nombre|total|scores?|sets|essais?|plus|moins)\b/.test(L.p)) ? /(?:^|[ ,:(])([12nx])(?=[ ,.)]*$)/.exec(Q.p) : null;
        i = m ? m.index + m[0].length - 1 : -1;
        // « PSG - OM -1,5 2 » : une cote, sans doute. « PSG - OM -1,5 : 2 », non.
        if (!m || i < B.j || (m[1] === '2' && s.odds == null && g.cote == null && !/: ?$/.test(L.p.slice(0, i)))) return null;
      }
      return texte.slice(0, i).replace(/[ :,(]+$/, '') + ' : ' + (/[nx]/.test(m[1]) ? 'nul' : L0.slice((m[1] === '1' ? A : B).i, (m[1] === '1' ? A : B).j) + ' gagne') + ' ' + texte.slice(i + 1).replace(/^\)/, '');
    }
    var L0 = texte, dit1 = !x.signe && !x.choix && !choix && !verbe && !joueur && !duo && A && B && A.i < B.i && (sep || s.tiret) && (mk.length || mk.mi) ? signe() : null;
    if (dit1) return ligne(dit1, o, g, Object.assign({}, x, { signe: true }), proche, sur);
    // « PSG N », « PSG : 1 » : une seule équipe dite, puis le signe. « Lyon 2 » : Lyon, en déplacement.
    if (!x.signe && !x.choix && !verbe && !joueur && !duo && A && !B && !mk.length && !mk.mi && (m = /^ ?:? ?([12nx])(?=$|[ ,;:()+&@])/.exec(L.p.slice(A.j))) && Q.p.charAt(A.j + m[0].length - 1) === m[1] &&
      !COMPTE_APRES.test(L.p.slice(A.j + m[0].length)) && !/^ ?(?:€|euros?\b|u\b|unites?\b|h\b)/.test(L.p.slice(A.j + m[0].length)) && (/\d/.test(m[1]) || sportsDe(A).some(function (y) { return SP.info(y).draw; }))) {
      return ligne(texte.slice(0, A.j) + (/\d/.test(m[1]) ? ' gagne' : ' : nul') + texte.slice(A.j + m[0].length), o, g, Object.assign({}, x, { signe: true }), proche, sur);
    }
    if (x.choix) choix = x.choix;
    // « Lyon ou Lille » : double chance sans le nul. « Argentine ou Brésil gagne la Coupe du monde », « Lens ou Lille champion » : pas leur match.
    var lun = items.some(function (it, i) { var y = items[i + 1]; return y && cote(it) && cote(y) && cote(it) !== cote(y) && /^ ou (?:le |la |les |l')?$/.test(entre(it, y)); }),
      tableau = lun && (parcours(L.p) || /\b(?:fini(?:t|ra|ssent|ront)|termine(?:ra|nt|ront)?) (?:a la )?(?:1er|1ere|premier|premiere|2e|2eme|deuxieme|second|3e|3eme|troisieme|dernier|en tete|champion)\b/.test(L.p) ||
        (!lien && ailleurs([A, B], o.matchs)) || (!!verbe && !!comp && !comp.en && comp.i >= verbe.j && /^ *(?:de )?(?:le |la |l'|les )?$/.test(L.p.slice(verbe.j, comp.i))));
    if (tableau) { mk = Object.assign([], { mi: null }); choix = null; if (lien) { lien = null; s.doute = false; } }
    else if (lun) {
      mk = Object.assign(mk.filter(function (y) { return y.k !== 'dc'; }).concat([{ k: 'dc', i: 0, j: 0, dc: '12' }]), { mi: mk.mi }); choix = null;
    }
    /** Le camp dont on compte les buts : « Lyon - Lille : Lyon plus de 1,5 but », « Lyon marque 2 buts ou plus ». */
    function deQui(q) {
      var x = avant(q.i), lien = x ? L.p.slice(x.j, q.i) : '';
      if (!x || !cote(x)) return null;
      return /^ ?(?:va )?(?:marque(?:ra|r)?|inscri(?:t|ra)|met(?:tra)?) ?(?:un |au )?$/.test(lien) || (/^[ :,]*$/.test(lien) && x !== A && x !== B) ? cote(x) : null;
    }
    /** « PSG et plus de 2,5 buts » : le camp devant, sauf si c'est la fin de l'affiche (« PSG - Lyon et plus de 2,5 buts »). */
    function avec(q) {
      var x = avant(q.i);
      return x && !(x === B && A && A.i < B.i) && /^ ?(?:et|\+|&|avec) ?(?:qu'il y ait |il y a )?$/.test(L.p.slice(x.j, q.i)) ? cote(x) : null;
    }
    /** « Mi-temps / fin de match : Nul / PSG » : les deux issues, dites après l'affiche ; sinon le même camp aux deux (« PSG mi-temps et fin de match »). */
    function deuxTemps(q) {
      if (q.dit) return q.dit;
      var l = items.filter(function (it) { return it.i >= q.j && it !== A && it !== B && cote(it); }).map(function (it) { return { i: it.i, c: cote(it) }; }), re = /\b(?:nul|egalite)\b/g, n, c;
      while ((n = re.exec(L.p))) if (n.index >= q.j) l.push({ i: n.index, c: 'X' });
      l.sort(function (x, y) { return x.i - y.i; });
      if (l.length === 2) return l[0].c + l[1].c;
      c = choix || (un ? 'A' : match(q) ? null : pres(q));
      return c && c !== 'X' && l.every(function (y) { return y.c === c; }) ? c + c : null;
    }
    /** « PSG mène à la mi-temps et gagne », « nul à la pause puis OM » : les deux issues (js/markets.js). null : un seul moment est dit. */
    function moments() {
      return M.deuxMoments(items.reduceRight(function (t, it) { return t.slice(0, it.i) + ' ' + (cote(it) || '?') + ' ' + t.slice(it.j); }, L.p).replace(SPORTS_DITS, ' '));
    }
    var un = !choix && A && !B && !tableau, sigle = null, sansMarche = !mk.length && !mk.mi;
    if (!mk.length && !choix && A && B && (sigle = Q.prend(/(?:^|[ :,])([12nx])(?=[ ,.]*$|[ ,]{2,})/))) choix = { 1: 'A', 2: 'B' }[sigle[1]] || 'X';

    // « Alcaraz remporte Wimbledon », « Paris vainqueur de la Ligue des champions » : le tournoi, pas un match.
    s.titre = !!(verbe && comp && !comp.en && A && !B && sansMarche && comp.i >= verbe.j && /^ *(?:le |la |l'|les )?$/.test(L.p.slice(verbe.j, comp.i)));
    // « Lyon marque contre Lille » : au moins un but de Lyon.
    if (!joueur && !duo && sansMarche && !verbe && !sens && (m = Q.prend(/\bne marque(?:ra)? (?:pas(?: (?:de |un |le moindre )?buts?)?|aucun but)\b(?= *(?:$|[,.]))/)) && cote(avant(m.i))) mk = [{ k: 'but', side: cote(avant(m.i)), non: true, i: m.i, j: m.j }];
    else if (!joueur && !duo && sansMarche && !verbe && !sens && (m = Q.prend(/\bmarque(?:ra)?\b(?: (?:au moins )?(?:un|1) but)?(?= *(?:$|[,.]))/)) && cote(avant(m.i))) mk = [{ k: 'but', side: cote(avant(m.i)), i: m.i, j: m.j }];
    var r = joueur ? { mk: joueur.mk } : duo ? { mk: duo.mk || null } : s.titre || tableau ? {} : marcheDe(mk, s.sport, { choix: choix, pres: pres, devant: function (q) { return cote(avant(q.i)); }, colle: colle, juste: juste, pour: pour, deLui: deLui, match: match, deQui: deQui, avec: avec, deuxTemps: deuxTemps, moments: moments, un: un, verbe: !!verbe || !!sens, comp: comp && comp.nom });
    // « PSG éliminé en quart », « Lens champion », « Sinner en demi » : un parcours, pas le prochain match. À la main.
    if (A && !joueur && !duo && !s.titre && !tableau && (parcours(L.p) || (un && sansMarche && !verbe && !sens && DANS_LE_TABLEAU.test(L.p)))) {
      r = { side: 'A' };
      // « PSG champion de France », « Paris FC monte en Ligue 1 » : pas un adversaire.
      if (B && !/^ *(?:-|\/|contre|vs?)/.test(L.p.slice(A.j))) B = null;
    }
    // « PSG - OM : buteur », sans dire qui : ce n'est pas « PSG gagne ».
    if (!joueur && !duo && !s.titre && sansMarche && !verbe && !sens && /\b(?:buteurs?|marqueurs?|passeurs?)\b/.test(Q.p)) r = { side: null };
    // « Paris bat Lyon et marque 2 buts » : un morceau du pari n'a pas trouvé son marché. Tout est gardé en toutes lettres, rien n'est oublié.
    if (r.mk && !joueur && !duo && (NOMBRE_SEUL.test(Q.p) || (r.mk.type !== 'team_total' && /\b(?:marque|encaisse|inscri)(?:ra|nt|ront|t)?\b/.test(Q.p)))) r = { side: !r.deduit && /^[AB]$/.test(r.mk.side) ? r.mk.side : null };
    if (r.mks && /\b(?:marque|encaisse|inscri)(?:ra|nt|ront|t)?\b/.test(Q.p)) r = { side: r.side };
    // « Plus de 2,5 buts : non », « PSG gagne : non » : le contraire de ce qui est lu. En toutes lettres, jamais le mauvais côté.
    if ((r.mks || (r.mk && r.mk.yes === undefined)) && /[a-z0-9:] *\bnon\b[^a-z0-9]*$/.test(L.p) && /\bnon\b[^a-z0-9]*$/.test(Q.p)) r = { side: r.mk && !r.deduit && /^[AB]$/.test(r.mk.side) ? r.mk.side : null };
    // « PSG n'encaisse pas contre Lyon » : ce que fait un camp, sans marché connu, garde son nom.
    if (!r.mk && !r.side && !joueur && !duo && (m = CAMP_FAIT.exec(L.p)) && colle({ i: m.index })) r = { side: cote(avant(m.index)) };
    // « Sinner - Ruud vainqueur -3,5 jeux » : lequel des deux ? On demande.
    if (verbe && !choix && !joueur && A && B && r.mk && /^[AB]$/.test(r.mk.side)) r.deduit = true;
    s.deduit = !!r.deduit; s.incertain = !!r.incertain || !!s.doute;
    s.nomA = A ? nomDe(A, s.sport) : ''; s.nomB = B ? nomDe(B, s.sport) : '';
    // « victoire contre Ruud » : le second camp est connu, pas le premier.
    if (!A && B) { s.nomA = s.nomB; s.nomB = ''; if (r.mk && r.mk.side) r.mk = M.flip(r.mk); }
    s.mk = r.mk || null; s.mks = null;
    // Les camps dans l'ordre du programme ; ceux de la phrase peuvent être à l'envers.
    var envers = lien && (lien.A === 1 || lien.B === 0);
    if (lien) {
      s.match = lien.m; s.sport = lien.m.sport; s.sur = true;
      if (envers && s.mk) s.mk = M.flip(s.mk);
      if (envers && r.mks) r.mks = r.mks.map(M.flip);
      s.envers = !!envers;                                                  // la phrase et le programme n'ont pas le même ordre
      s.nomA = envers ? lien.m.b : lien.m.a; s.nomB = envers ? lien.m.a : lien.m.b;
    }
    // La phrase telle que le site l'écrit (« Vainqueur du 2e set Jannik Sinner ») : mot pour mot, c'est ce marché-là.
    var aLui = null, aussi = false, nA = A ? nomDe(A, s.sport) : s.nomA, nB = B ? nomDe(B, s.sport) : '', dite = A && !joueur && !duo && !s.titre && s.sport ? entier() : '', tel = lu(dite);
    if (tel && B && (m = M.describe(tel, nA, nB, s.sport)) && norme(enClair(m.market + ' ' + m.pick)) === norme(dite)) {
      s.mk = envers ? M.flip(tel) : tel; r = { mk: s.mk }; s.deduit = false; s.incertain = !!s.doute;
    }
    if (!s.mk) {
      // « Carton rouge pour Lyon contre Lille » : celui de Lyon, son nom reste dans le pari.
      var qui = r.side || aLui, c = qui && (qui === 'A' ? s.nomA : s.nomB), reste = enClair(duo ? duo.dit : avantMarche);
      // « Alcaraz ou Djokovic gagne » : les deux noms, pas « Ou gagne ».
      if (!c && /^ou\b/i.test(reste) && dite) reste = enClair(dite);
      // « Paris gagne et plus de 2,5 buts », « Gane : KO au 1er round ».
      s.mks = r.mks || null;
      s.texte = s.titre ? s.nomA : !c || !reste || /^(?:victoire|vainqueur)/i.test(reste) ? reste : /^(?:gagne|bat|ne perd|marque|remporte|prend|s'impose|passe|n'?encaisse|encaisse|conc[eè]de|obtient|provoque|subit|commet|se qualifie|est )/i.test(reste) ? c + ' ' + reste.charAt(0).toLowerCase() + reste.slice(1) : c + ' : ' + reste;
      // Le 2e set, les corners d'une équipe, une qualification… : le lecteur des tickets (js/precis.js) connaît ces paris-là.
      if (!s.mks && !s.titre && !duo && s.sport && s.nomA && s.texte) {
        // D'abord avec les noms à leur place (« Sinner gagne le 1er set et Ruud gagne le match »), puis le camp devant.
        if (precis(tel, nB)) { s.mk = envers ? M.flip(tel) : tel; s.texte = ''; aussi = true; }
        else if ((r.side || !aLui) && precis(m = M.parseAny('', s.texte, s.nomA, s.nomB, s.sport), s.nomB)) { s.mk = m; s.texte = ''; }
        if (s.mk && duMatch(s.mk)) s.mk = /^(?:corners|cards)$/.test(s.mk.quoi) ? { type: s.mk.quoi, ou: s.mk.ou, line: s.mk.line } : { type: s.mk.type === 'stat_team' ? 'stat_ou' : 'serv_ou', quoi: s.mk.quoi, ou: s.mk.ou, line: s.mk.line };
      }
    }
    /** « Plus de 4,5 cartons dans le match du PSG » : ceux du match. « PSG plus de 9,5 corners » aussi, une équipe seule n'en a presque jamais autant ; dits
     *  avec un verbe, « pour » ou son affiche (« PSG obtient … », « PSG - OM : PSG … »), ce sont bien les siens. */
    function duMatch(mk) {
      var av = A ? L.p.slice(0, A.i) : '';
      if (!A || !/^(?:stat_team|serv_player)$/.test(mk.type)) return false;
      if (/\b(?:matchs?|rencontres?|parties?) (?:de |du |des |d')(?:la |les? |l')?$/.test(av)) return true;
      return mk.type === 'stat_team' && !B && mk.line > (AU_MATCH[mk.quoi] || Infinity) && !/\b(?:pour|par) (?:la |les? |l')?$/.test(av) && !/^ (?:a|ont|aura|auront|fait|font|fera|feront|prend|prennent|prendra|prendront|recoit|recoivent|recevra)\b/.test(L.p.slice(A.j));
    }
    function lu(t) { return t ? M.parseAny('', t, nA, nB, s.sport) : null; }
    /** Un marché que seul js/precis.js sait lire (le but d'une 1re mi-temps en fait partie), et de quoi le régler. */
    function precis(mk, face) { return !!mk && (BK.Precis.est(mk.type) || ['ht_total', 'set1', 'sets_ou'].indexOf(mk.type) !== -1) && !!(face || M.seul(mk, s.sport)); }
    /** La phrase sans l'affiche ni l'adversaire, les noms à leur place et écrits en entier. */
    function entier() {
      var l = items.filter(function (it) { return !!cote(it); }), t = '', d = 0, vue = false;
      for (var k = 0; k < l.length; k++) {
        var it = l[k], y = l[k + 1], av = avantMarche.slice(d, it.i), op = new RegExp('\\b' + CONTRE + ' (?:le |la |les |l\')?$').exec(L.p.slice(d, it.i));
        // « Plus de 8,5 aces de Sinner contre Ruud » : les siens, son nom reste.
        var sien = COMPTE_DE.test(M.plat(avantMarche.slice(0, it.i))) && !(y && /^ *[-\/] *$/.test(L.p.slice(it.j, y.i)));
        if (sien) aLui = cote(it);
        if (!vue && !sien && y && cote(y) !== cote(it) && new RegExp('^ *(?:-|\\/|' + CONTRE + ') *(?:le |la |les |l\')?$').test(L.p.slice(it.j, y.i))) { t += av + ' '; d = y.j; vue = true; k++; }
        else if (op) { t += av.slice(0, op.index) + ' '; d = it.j; }
        // « Gane bat Aspinall au 2e round » : Gane gagne au 2e round.
        else if (y && cote(y) !== cote(it) && new RegExp('^ *(?:' + BAT.source + '|' + A_BATTU.source + ') *(?:le |la |les |l\')?$').test(L.p.slice(it.j, y.i))) { t += av + (cote(it) === 'A' ? nA : nB) + ' gagne '; d = y.j; k++; }
        else { t += av + (cote(it) === 'A' ? nA : nB); d = it.j; }
      }
      return enClair(t + avantMarche.slice(d));
    }
    s.comp = lien && lien.m.comp || (comp ? comp.nom : '');
    if (lien) { s.nomA = lien.m.a; s.nomB = lien.m.b; }
    if (tableau) { s.nomB = ''; s.deduit = false; }
    // Un nom corrigé d'une ou deux lettres : on dit lequel. Sans le programme pour le confirmer, il est à vérifier.
    s.corrige = [A, B, joueur && joueur.it].concat(duo && duo.mk ? duo.duo : []).filter(function (it) { return it && it.flou && it.l.length; }).map(function (it) {
      var nom = joueur && it === joueur.it ? joueur.mk.player : duo && duo.duo.indexOf(it) !== -1 ? nomEntier(it) : cote(it) === 'B' !== !!envers && s.nomB ? s.nomB : s.nomA;
      return { dit: it.t, nom: nom };
    }).filter(function (c) { return c.nom && !N.pareil(c.dit, c.nom); });
    if (s.corrige.length && !lien) s.incertain = true;
    // « Toulouse » : foot ou rugby ? L'écran propose de changer.
    s.sports = lien || dit || comp ? [] : communs.length > 1 ? communs.slice(0, 4) : [];
    // Un nombre seul, encore sans rôle : la mise (« Sinner bat Ruud 1,85 20 »).
    // « Schalke 04 » : pas 4 € ; « 2,5 minutes » : pas 2 €.
    if ((m = Q.prend(/(?:^|[ ,;:])([1-9]\d{0,3})(?=[ ,;.]*$|[ ,;]{2,})/, function (x) { return !COMPTE_APRES.test(net.slice(x.index + x[0].length)); }))) s.entier = +m[1];
    s.reste = nouveaux.filter(function (x) { return x !== A && x !== B && !(cote(x) && cote(x) === choix); }).map(function (x) { return x.t; });
    if (joueur && joueur.reste) s.reste.push(joueur.reste);
    // Un nom ou un verbe que ce pari n'explique pas, deux sports, deux gagnants : la phrase en dit sans doute un autre (separer()).
    s.oublie = (!!joueur && VERBE.test(net)) || (!joueur && !duo && !duel && gens.length > 0) || (cits.length === 2 && !communs.length) || [A, B].some(function (it) { return it && it.l.length && s.sport && !joue(it, s.sport); }) ||
      cites.some(function (it) { return !(joueur && (it === joueur.it || memeNom(it, joueur.it))) && !(duo && duo.duo.indexOf(it) !== -1) && !cote(it) && /\S/.test(L.p.slice(it.i, it.j)); }) ||
      // « PSG gagne Lyon ou nul », « Sinner gagne Alcaraz gagne » : deux noms, rien qui les oppose, et chacun ce qu'il fait juste après.
      (!joueur && !duo && !sep && !s.tiret && !(s.mk && aussi) && !!A && !!B && [A, B].every(function (it) { return verbes.concat(mk).some(function (q) { return q.i >= it.j && avant(q.i) === it && L.p.slice(it.j, q.i).trim().length < 4; }); })) ||
      mk.some(function (y, k) { return mk.some(function (z, n) { return n < k && z.k === y.k && /^(?:btts|nul|qualif)$/.test(y.k); }); }) ||
      // « PSG plus de 4,5 corners OM plus de 3,5 corners », « PSG marque, OM marque » : deux fois le même genre de pari, un seul dans la ligne.
      (!!s.mk && !joueur && !duo && !DOUBLE.test(s.mk.type) && (mk.some(function (y, k) { return mk.some(function (z, n) { return n < k && z.k === y.k && z.line != null && (z.line !== y.line || z.ou !== y.ou || z.u !== y.u); }); }) ||
        (mk.length === 1 && mk[0].k === 'but' && /\b(?:marque|encaisse|inscri)(?:ra|nt|ront|t)?\b/.test(Q.p)))) ||
      // « Zverev -3,5 jeux Medvedev en 2 sets » : deux marchés, un seul dans le pari. « -1,5, Lakers gagnent » : de même.
      (!!s.mk && !joueur && !duo && !DOUBLE.test(s.mk.type) && (mk.some(function (y) { return y.k !== 'autre' && mk.some(function (z) { return z.k !== 'autre' && z.k !== y.k; }); }) ||
        mk.some(function (y) { return !!DIT_PAR[y.k] && !DIT_PAR[y.k].test(s.mk.type) && !(y.k === 'dc' && y.pas) && !(y.k === 'ligne' && mk.length === 1 && s.mk.type === 'total'); }) ||
        // « Juventus qualifiée Madrid gagne sans encaisser », « moins de 4,5 corners … gagne ».
        (/^(?:qualif$|stat_)/.test(s.mk.type) && verbes.length > 0) ||
        (!SEC.test(s.mk.type) && mk.some(function (y) { return /^(?:ligne|dc|dnb)$/.test(y.k) && items.some(function (it) { return it.i >= y.j; }) && verbes.some(function (v) { return v.i >= y.j; }); })))) ||
      // « Marseille gagne victoire de Monaco » : deux gagnants.
      (!joueur && !duo && !sep && !s.tiret && verbes.length > 1 && !!A && !!B) ||
      // « … un set + plus de 3,5 buts dans Leipzig - Leverkusen », « doublé de Mbappé Tiafoe gagne un set » : un mot de pari que rien n'explique.
      (!!s.mk && !joueur && !duo && !aussi && !DOUBLE.test(s.mk.type) && /\b(?:sets?|jeux|corners?|cartons?|buts?|essais?|tirs?|doubles?|triples?|encaisser|qualifi\w+)\b/.test(Q.p)) || (!joueur && !duo && /\b(?:double|triple)s? (?:de |d')/.test(net)) ||
      // « Doublé de Mbappé Vinicius marque » : deux noms pris pour un seul.
      (!!duo && !!s.mk && !M.duo(s.mk) && s.mk.type !== 'p_other') ||
      // « Liverpool -1 Griezmann passe décisive », « Rennes ou nul, doublé de Mbappé » : ce qui suit l'équipe est à elle.
      (!!joueur && cites.some(function (it) { return estEquipe(it) && /^ *(?:[-+] ?\d|\d+ ?- ?\d+\b|ou (?:le |match )*nul\b|(?:1[xn]|[xn]2)\b|(?:se )?qualifi)/.test(net.slice(it.j)); }));
    s.rien = !A && !B && !joueur && !duo && !mk.length && !mk.mi;
    if (s.rien) { s.mk = null; s.deduit = false; }
    s.vague = !joueur && !duo && !mk.length && !mk.mi && !sep && !verbe && !camps.some(function (it) { return it.l.length && !it.flou; });
    return s;
  }

  /** Pari sur un joueur d'un sport d'équipe : « Mbappé buteur », « Wembanyama plus de 24,5 points ». */
  var FORT = /\b(?:[1-9]|1\d)(?:\.\d)? ?\+? ?passes?\b|\b(?:paniers?|tirs?|shoots?) (?:a |de )?(?:3|trois) ?(?:points?|pts)\b|\bbuteurs?\b|\bmarqueurs?\b|\bpasseurs?\b|\bmarque(?:ra)?\b(?!.*\bbuts?\b)|\brebonds?\b|\bpasses? decisives?\b|\btirs? cadres?\b|\b(?:double|triple)[- ]double\b|\btouchdowns?\b|\bhome ?runs?\b|\bstrike ?outs?\b|\bkills?\b/;
  var MOT_JOUEUR = /\bbuts?\b|\bessais?\b|\bfautes?\b|\bbuteurs?\b|\bmarque(?:ra|r)?\b|\bpasseurs?\b|\bmarqueurs?\b|\bdouble[- ]double\b|\btriple[- ]double\b|\btirs?\b|\brebonds?\b|\bassists?\b|\bpasses?\b|\bpaniers?\b|\bpoints?\b|\bpts\b|\bkills?\b|\byards?\b|\btouchdowns?\b|\breceptions?\b|\bcartons?\b|\bhome ?runs?\b|\bstrike ?outs?\b|\bhits?\b/;
  /** « Un doublé de Mbappé », « Mbappé doublé » : son nom est déjà retiré. Pas « double chance ». */
  var UN_DOUBLE = /\b(?:doubles?|triples?) ?(?:de |d'|pour )|\b(?:doubles?|triples?)[^a-z\d]*$/;
  /** « 25+ », « plus de 30,5 », « +25,5 » : ce qu'on écrit d'un basketteur ; puis, ou pas, ce qui est compté. */
  var PALIER = '(?:(?:(?:plus|moins) (?:de |d\'|que )?|over |under |au (?:plus|moins) |[+-] ?(?:de )?)\\d{1,2}(?:\\.\\d)?|\\d{1,2} ?(?:\\+|ou (?:plus|moins)))(?![\\d.])';
  var COMPTEE = '(?:points?|pts|rebonds?|rebs?|passes?(?: decisives?)?|assists?|asts?|contres?|blocks?|interceptions?|steals?|(?:(?:paniers?|tirs?) )?(?:a |de )?(?:3|trois) ?(?:points?|pts))';
  var PALIER_SEUL = new RegExp('^[\\s:,-]*' + PALIER + '(?: ?' + COMPTEE + ')?[\\s:,.]*$'), STAT = new RegExp('^[\\s:,-]*(?:(?:' + PALIER + '|\\d{1,2}) ?' + COMPTEE + '|(?:double|triple)[- ]double)[\\s:,.]*$');
  /** Ce qui suit un nom et en fait un pari à lui seul : « 25+ », « plus de 30,5 points », « buteur ». */
  var SON_PARI = new RegExp('^ *(?:' + PALIER + '|(?:buteurs?|passeurs?|marqueurs?|marque(?:ra)?|double[- ]double|triple[- ]double)\\b)');
  function basketteur(it) { return sportsJoueur(it).indexOf('Basketball') !== -1; }
  // « plus de 1,5 buts », « 2 hits », « plus de 250,5 yards » : ce qu'un joueur fait, compté.
  var SON_COMPTE = /^[\s:,-]*(?:(?:marque|inscrit|met|fait|a)(?:ra)? )?(?:(?:plus|moins) (?:de |d'|que )?|over |under |au (?:plus|moins) |[+-] ?(?:de )?)?\d{1,3}(?:\.\d)? ?(?:\+|ou (?:plus|moins))? ?(but|tir|point|pts|hit|yard|run|essai|plaquage|passe|arret)s?\b[a-z ]*[\s:,.]*$/;
  /** « Trossard but », « but de Trossard », « un essai de Woki », « Gouiri carton jaune » : un nom (x) et un seul but, essai ou carton, rien d'autre dans la phrase (p). Rend lequel. */
  function unBut(p, x) {
    var m = /^[^a-z\d]*(?:(?:un|1) )?(but|essai|carton)(?: jaune| \.{5,6})?(?: de| d'| pour)?[^a-z\d]*$/.exec(p.slice(0, x.i) + ' ' + p.slice(x.j));
    return m && /^[A-ZÀ-Þ]/.test(x.t) && M.parsePlayer('', 'Jean ' + x.t + ' : ' + m[1], '', '', m[1] === 'essai' ? 'Rugby' : 'Football') ? m[1] : '';
  }
  /** Ce nom est-il celui d'un joueur de club (« Mbappé »), et pas d'un camp (« Sinner », « Paris ») ? p : la phrase autour, à plat. */
  function estJoueur(it, p, sport) {
    return (!it.flou || MOT_JOUEUR.test(p)) && it.l.some(function (e) { return e.x.genre === 'joueur' && e.poids > 1 && (!sport || e.x.sport === sport); }) &&
      !it.l.some(function (e) { return e.x.genre === 'camp' && e.poids === 3 && !N.individuel(e.x.sport); });
  }
  function memeNom(x, y) { return x.l.some(function (e) { return y.l.some(function (h) { return h.x === e.x; }); }); }
  /** « reçoit un carton » : un pari, pas une affiche (« Lyon reçoit Lille »). */
  function sansCarton(p) { return p.replace(/\brecoit (?:un|le|son|deux) (?:\w+ )?carton/g, function (x) { return x.replace(/./g, '.'); }); }
  /**
   * « Combiné buteur : Yamal et Doué », « Dembélé, Barcola : double chance buteur » : le nom d'un pari sur deux joueurs, et les deux juste à côté, connus
   * ou pas. Rend { i, j (sa place), l (les deux), mk }. null : « combiné buteur Dembélé et PSG gagne » fait deux paris, et trois noms, trois.
   */
  function aDeux(L, items) {
    var m = M.A_DEUX.exec(L.p), W = m && atelier(L.t), fin = m && m.index + m[0].length, l, ap, av, n, mk;
    if (!m) return null;
    items.forEach(function (it) { W.vide(it.i, it.j); });
    W.vide(m.index, fin);
    l = items.filter(function (it) { return estJoueur(it, L.p); }).concat(inconnus(W)).sort(function (x, y) { return x.i - y.i; });
    l.forEach(initiale(L));
    function relies(x, y) { return !!x && !!y && /^ *(?:et\b|ou\b|[&+,\/-])? *$/.test(L.p.slice(x.j, y.i)); }
    ap = l.filter(function (it) { return it.i >= fin; }); av = l.filter(function (it) { return it.j <= m.index; }); n = av.length;
    if (relies(ap[0], ap[1]) && !relies(ap[1], ap[2]) && /^[ :,]*(?:(?:de|entre|avec|pour) )?$/.test(L.p.slice(fin, ap[0].i))) l = ap.slice(0, 2);
    else if (relies(av[n - 2], av[n - 1]) && !relies(av[n - 3], av[n - 2]) && /^[ :,-]*$/.test(L.p.slice(av[n - 1].j, m.index))) l = av.slice(-2);
    else return null;
    // « Combiné buteur Dembélé et Barcola passeur » : chacun le sien.
    if (MOT_JOUEUR.test(L.p.slice(l[1].j).split(/[,;]| et | puis /)[0].replace(/\bbuteurs?\b|\bmarque(?:nt|ra|ront)?\b/g, ' '))) return null;
    mk = M.parsePlayer('', m[0] + ' : ' + nomEntier(l[0]) + ' & ' + nomEntier(l[1]), '', '', 'Football');
    return mk && M.duo(mk) ? { i: Math.min(m.index, l[0].i), j: Math.max(fin, l[1].j), l: l, mk: mk } : null;
  }
  /** « L. Yamal » : l'initiale est à lui. */
  function initiale(L) { return function (it) { var x = /(?:^|[ ,:&+\/])([a-z]\. ?)$/.exec(L.p.slice(0, it.i)); if (x) { it.i -= x[1].length; if (it.inconnu) it.t = L.t.slice(it.i, it.j); } }; }
  /** Le nom d'un joueur de foot, en entier s'il est connu et seul à le porter. */
  function nomEntier(it) {
    var f = fiches(it, 'Football').filter(function (x) { return x.genre === 'joueur'; });
    return f.length && f.every(function (x) { return x.nom === f[0].nom; }) ? f[0].nom : capitales(it.t);
  }
  /** La place d'un pari sur deux joueurs, à ne pas couper. Sans son match, « combiné buteur Yamal et Doué » fait deux lignes : le match de chacun se trouve tout seul. */
  function deuxEnsemble(L, o) {
    function lu(entiers) {
      var items = o.noms.reperer(L.p, arret, L.t), a;
      if (entiers) noms(L, items);                                                                       // « Khephren Thuram » n'est pas Marcus
      items.forEach(function (it) { it.t = L.t.slice(it.i, it.j); });
      a = aDeux(L, items);
      // « combiné buteur Dembélé et Gouiri » : coupé, le nom inconnu, seul, ne dirait plus ce qu'il fait ; lire() fait les deux lignes.
      return a && (M.duo(a.mk) === 'ou' || items.some(estEquipe) || a.l.some(function (x) { return x.inconnu; })) ? a : null;
    }
    return M.A_DEUX.test(L.p) ? lu(true) || lu(false) : null;
  }
  /** Deux joueurs qui doivent marquer tous les deux, sans leur match : une ligne chacun. */
  function chacun(s) {
    if (M.duo(s.mk) !== 'et' || s.match || s.nomA || s.nomB) return [s];
    return M.joueurs(s.mk).map(function (n) { return Object.assign({}, s, { mk: { type: 'p_goal', player: n }, texte: '', odds: null, cotes: [] }); });
  }
  function joueurDe(Q, L, items, sport, motif, nomme) {
    var purs = items.filter(function (it) { return estJoueur(it, Q.p, sport); });
    var dits = items.filter(function (it) { return it.l.some(function (e) { return e.x.genre === 'camp' && e.poids === 3 && !N.individuel(e.x.sport); }); });
    var it = purs[0], R = atelier(Q.t), sp;
    R.noms = Q.noms;
    // « Mbappé buteur contre Trifouilly » : un adversaire que le site ne connaît pas reste un adversaire.
    var garde = NEUTRE.exec(sansCarton(L.p)), face = garde && inconnus(R).filter(function (x) { var n = x.i - garde.index - garde[0].length; return n >= 0 && n < 4; })[0];
    if (face) R.vide(face.i, face.j);
    var camps = equipes();
    camps.forEach(function (x) { R.vide(x.i, x.j); });
    // « Haaland marque et gagne » : lui et son équipe, qu'on ne connaît pas. Tout est gardé, en toutes lettres.
    var etGagne = /(?:\bet|\bavec|[+&,]) ?(?:il |elle |son equipe |l'equipe |sa selection )?gagne\b/.test(L.p);
    // Mots de liaison ; pas ceux d'un marché (« yards à la course », « coup net »).
    while (R.prend(/\b(?:contre|vs|versus|face a(?:ux?)?|sur|dans|match|gagne|chez|le|la|les|l'|du|des|de la)(?=[ ,]|$)|[,;-]/, function (m) { return !(etGagne && m[0] === 'gagne') && !/\b(?:a|coups?|homme|joueur|homme du|joueur du) $/.test(R.p.slice(0, m.index)) && !(R.noms || []).some(function (x) { return m.index >= x.i && m.index < x.j; }); })) { /* suivant */ }
    // Deux joueurs, un seul pari : dit en toutes lettres, ou par ce qui les relie (« Dembélé ou Gouiri buteur »).
    var duo = purs.filter(function (x) { return !memeNom(x, purs[0]); }), a = !sport || sport === 'Football' ? aDeux(L, items) || deuxRelies() : null;
    if (a) { vider(); return { duo: a.l, mk: a.mk, dit: '', sport: 'Football' }; }
    // « Curry ou Durant plus de 30,5 points » : gardé en toutes lettres.
    if (duo.length) {
      var D = atelier(L.t);
      items.forEach(function (x) { if (purs.indexOf(x) === -1) D.vide(x.i, x.j); });
      var file = purs.slice(), V = atelier(L.t), reste;
      V.noms = Q.noms;
      items.concat(face || [], camps).forEach(function (x) { V.vide(x.i, x.j); });
      reste = inconnus(V);
      for (var n = -1; n !== file.length;) {
        n = file.length;
        reste = reste.filter(function (x) {
          if (!file.some(function (y) { return /^ *(?:,|,? ?(?:ou|et)\b|[&+]) *(?:le |la |l')?$/.test(x.i >= y.j ? L.p.slice(y.j, x.i) : L.p.slice(x.j, y.i)); })) return true;
          file.push(x); Q.vide(x.i, x.j);
          return false;
        });
      }
      var ici = items.filter(estEquipe)[0], leurs = [].concat.apply([], purs.map(function (x) { return fiches(x, sport).filter(function (y) { return y.genre === 'joueur'; }).map(function (y) { return y.sport; }); }));
      return { duo: purs, dit: D.t, sport: ici && leurs.filter(function (x) { return sportsDe(ici).indexOf(x) !== -1; })[0] || leurs[0] };
    }
    /**
     * Les équipes de l'affiche que le site ne connaît pas : « Derby County - Lens : Morris buteur », « Derby : Morris buteur ». Un nom doit rester pour
     * le joueur : « Morris contre Lens : buteur », « Morris - Dupuis buteurs ».
     */
    function equipes() {
      var l = inconnus(R), tous = items.concat(l, face || []).sort(function (x, y) { return x.i - y.i; }), deux = new RegExp('^ *(?:[-\\/]|' + CONTRE + ') *(?:le |la |les |l\')?$'), out = [], k = L.p.indexOf(':');
      for (var i = 0; i + 1 < tous.length; i++) {
        var x = tous[i], y = tous[i + 1];
        if (estJoueur(x, Q.p) || estJoueur(y, Q.p) || !deux.test(L.p.slice(x.j, y.i))) continue;
        out = [x, y].filter(function (z) { return l.indexOf(z) !== -1; });
        break;
      }
      if (i + 1 >= tous.length && !purs.length && k > 0) out = l.filter(function (z) { return z.j <= k; });
      return purs.length || out.length < l.length ? out : [];
    }
    /** « Dembélé ou Gouiri buteur », « Karimi et Dupuis marquent » : deux joueurs de foot que la phrase relie, connus du site ou pas. */
    function deuxRelies() {
      var W = atelier(L.t), eq = items.filter(estEquipe), l, k = -1, n = 0, lien, x, y, connus, mk;
      if (eq.length && (eq.length > 1 ? sportsDeux(eq[0], eq[1]) : sportsDe(eq[0])).indexOf('Football') === -1) return null;
      W.noms = Q.noms;
      items.concat(face || [], camps).forEach(function (z) { W.vide(z.i, z.j); });
      l = purs.concat(inconnus(W).filter(function (z) { return !chose(U.normName(z.t)); })).sort(function (x, y) { return x.i - y.i; });
      l.forEach(initiale(L));
      l.forEach(function (z, i) {
        var m = l[i + 1] && /^ *(?:(?:buteurs?|marque(?:ra)?) )?(et|ou|&|\+) *$/.exec(L.p.slice(z.j, l[i + 1].i));
        if (m) { k = i; lien = m[1]; n++; }
      });
      if (n !== 1) return null;                                                                            // « Dembélé ou Barcola ou Gouiri »
      x = l[k]; y = l[k + 1];
      // « Dembélé, Barcola ou Gouiri », « Martinet, Morris ou Cannon » : trois noms.
      if (l.some(function (z) { return z !== x && z !== y && !memeNom(z, x) && !memeNom(z, y) && (purs.indexOf(z) !== -1 || /^ *, *$/.test(z.j <= x.i ? L.p.slice(z.j, x.i) : L.p.slice(y.j, z.i))); })) return null;
      connus = [x, y].filter(function (z) { return !z.inconnu; });
      if (connus.length && !connus.some(function (z) { return fiches(z, 'Football').length; })) return null;
      // « Derby ou Sheffield marque » : deux joueurs, ou deux équipes ? « buteur », un nom connu ou l'affiche le disent.
      var net = connus.length > 0 || eq.length > 0 || camps.length > 0 || !!face || /\bbuteurs?\b/.test(Q.p);
      mk = M.parsePlayer('', (enClair(R.t.slice(0, x.i)) + ' ' + nomEntier(x) + ' ' + lien + ' ' + nomEntier(y) + ' ' + enClair(R.t.slice(y.j))).trim(), '', '', 'Football', net ? [nomEntier(x), nomEntier(y)] : []);
      return mk && M.duo(mk) ? { l: [x, y], mk: mk } : null;
    }
    if (!it) {
      // Un joueur qu'on ne connaît pas : les mots inexpliqués à côté du marché, si le sport est net.
      var eq = items.filter(estEquipe), leurs = eq.length > 1 ? sportsDeux(eq[0], eq[1]) : dits[0] ? sportsDe(dits[0]) : [], inc;
      sp = sport || (leurs.length === 1 ? leurs[0] : motif);
      var clair = nomme || FORT.test(Q.p) || sujet(), eux = inconnus(R).filter(function (x) { return !chose(U.normName(x.t)); });
      // « Woki essai », « Arsenal - Chelsea : Trossard but » : c'est le sien. « Arsenal - Trifouilly but » : un adversaire.
      var sien = eux.length === 1 && !(eq.length === 1 && /(?:[-\/]|\b(?:contre|vs?|versus|face a(?:ux?)?)) *(?:le |la |les |l')?$/.test(L.p.slice(0, eux[0].i))) &&
        { Rugby: { essai: 'p_try' }, Football: { but: 'p_goal', carton: 'p_card' }, Hockey: { but: 'p_goal' } }[sp];
      sien = sien && sien[unBut(R.p, eux[0])];
      if (sien) clair = true;
      inc = clair || (sp === 'Basketball' && eq.length < 2 && pointsJoueur(Q.p) && eux.length === 1) ? eux : [];
      inc = inc.filter(function (x) { return x.entier; })[0] || inc[0] || null;
      if (!inc || !sp || !SP.info(sp).joueurs) return null;
      it = inc; initiale(L)(it); it.nom = capitales(L.t.slice(inc.i, inc.j)); R.vide(inc.i, inc.j);                             // « Williams-Goss » : avec son trait d'union
    } else {
      // « Ramos … contre Toulon » : des deux Ramos, celui qui joue au rugby.
      var S = sport || !dits.length ? [] : sportsDe(it, true).filter(function (x) { return joueurs(x).length && dits.every(function (d) { return sportsDe(d).indexOf(x) !== -1; }); });
      prendre(S.length === 1 ? S[0] : sport);
    }
    /** « Mavericks - Grizzlies : Naji Marshall plus de 12,5 points » : l'affiche est dite, ces points-là sont ceux d'un joueur. */
    function sujet() {
      var l = inconnus(R), x = l[0], n = /(\d+(?:\.\d+)?) ?\+? ?(?:points?|pts)\b/.exec(Q.p);
      return eq.length > 1 && l.length === 1 && !!n && +n[1] < ({ Rugby: 26, Hockey: 5 }[sp] || 46) && /^ *(?:[-\/]|contre|vs?|versus) *$/.test(L.p.slice(eq[0].j, eq[1].i)) &&
        (x.i > eq[1].j || x.j < eq[0].i) && !/\d/.test(x.t) && (/\S \S/.test(x.t) || /^[A-ZÀ-Þ]\S{3}/.test(x.t) || enPetit());
      /** « sixers - knicks : grimes 20+ points » : sans sa majuscule, seulement si rien d'autre n'est dit. */
      function enPetit() {
        var Z = atelier(R.t);
        if (x.t.length < 4 || chose(U.normName(x.t))) return false;
        Z.vide(x.i, x.j);
        return SON_COMPTE.test(Z.p);
      }
    }
    function joueurs(s) { return fiches(it, s).filter(function (x) { return x.genre === 'joueur'; }); }
    function prendre(s) { var f = joueurs(s); sp = f[0].sport; it.nom = f.every(function (x) { return x.nom === f[0].nom; }) ? f[0].nom : capitales(it.t); }
    function marche(t) {
      var dit = t.replace(/\s+/g, ' ').trim().replace(/^(?:et|\+(?! ?(?:de |\d))|avec) +| +(?:et|\+|avec)$/gi, '').replace(/\b(buteur|passeur|marqueur)s\b/gi, '$1').replace(/\bmarquent\b/gi, 'marque').replace(/^(?:un )?carton(?: jaune)?(?=[ ,à]*$)/i, 'reçoit un carton')
        .replace(/(^|[^a-zà-ÿ])(?:(?:marque(?:ra)?|inscrit) (?:en (?:1er|premier)|(?:le )?(?:1er|premier) but)|ouvre(?:ra)? (?:le |la )?(?:score|marque))(?![a-zà-ÿ])/i, '$11er buteur').replace(/(^|[^a-zà-ÿ])marque(?:ra)? (?:1er|premier) essai(?![a-zà-ÿ])/i, '$1premier marqueur d\'essai')
        .replace(/(\d ?\+|\d ou plus|(?:plus|moins) de \d+(?:[.,]\d)?) ?(?:de )?(?:3|trois) ?(?:points?|pts)\b/i, '$1 paniers à 3 points')
        .replace(/(points?|pts),? ?(?:et |\+ ?)?(rebonds?),? ?(?:et |\+ ?)?(passes?)(?: d[ée]cisives?)?/i, 'points + rebonds + passes').replace(/(points?|pts|rebonds?) (rebonds?|passes?)/i, '$1 + $2');
      // Au hockey, « les tirs » d'un joueur sont ses tirs cadrés : personne ne fait parier sur les autres.
      if (sp === 'Hockey') dit = dit.replace(/(^|[^a-zà-ÿ])(?:tirs?|shots?)(?! ?(?:cadr|bloqu|tent|contr|au but|on ))(?![a-zà-ÿ])/i, '$1tirs cadrés').replace(/^passeu(?:r|se)(?: d[ée]cisi(?:f|ve))?$/i, '1+ passe');
      var sur = it.l.some(function (e) { return e.x.dit; }) ? [it.nom] : [], lu = M.parsePlayer('', it.nom + ' : ' + dit, '', '', sp, sur), net = enClair(dit), mieux = (!lu || lu.type === 'p_other') && net && net !== dit ? M.parsePlayer('', it.nom + ' : ' + net, '', '', sp, sur) : null;
      if (mieux && mieux.type !== 'p_other') lu = mieux;                                                   // « 25+ pour … chez … » : des mots de liaison restés au bout
      return lu && !M.duo(lu) ? lu : { type: 'p_other', player: it.nom, texte: enClair(dit).toLowerCase() };
    }
    var mk = sien ? { type: sien, player: it.nom } : marche(R.t), avant = sp;
    // « Ramos plus de 9,5 points » : le seul des deux pour qui ce pari existe.
    if (mk.type === 'p_other' && purs.length && !sport && !dits.length) {
      var ici = sportsDe(it, true).filter(function (x) { if (x === avant || !joueurs(x).length) return false; prendre(x); return marche(R.t).type !== 'p_other'; });
      prendre(ici.length === 1 ? ici[0] : avant);
      mk = marche(R.t);
    }
    var bout = mk.type === 'p_other' && /^(.*\S)\s{5,}(\S.*?)\s*$/.exec(R.t), reste = '';
    // « Dembélé buteur, 10 € à 5,50 zut » : un mot inconnu après l'argent n'est pas dans le pari ; l'écran le dit « pas compris ».
    if (bout && !/\b(?:penalt\w*|tete|coups?|francs?|surface|pied|csc|camp)\b/.test(M.plat(bout[2])) && M.plat(bout[2]).split(/[^a-z0-9]+/).every(function (w) { return !arret(w) || /^(?:bets?|site|book(?:maker)?)$/.test(w); })) {
      var net = marche(bout[1]);
      if (net.type !== 'p_other') { mk = net; reste = bout[2]; }
    }
    // « Embiid plus de 24,5 », « Embiid 25+ », sans dire quoi : des points. Sous 16, ce pourrait être ses rebonds ou ses passes ; au-delà de 45, les trois ensemble.
    if (mk.type === 'p_other' && purs.length && sp === 'Basketball') [R.t, enClair(R.t)].some(function (t) {
      var nu = /^[\s:,-]*(?:(?:plus|moins) (?:de |d'|que )?|over |under |au (?:plus|moins) |\+ ?(?:de )?|- ?de )?(\d+(?:\.\d+)?) ?(\+|ou (?:plus|moins))?[\s:,.]*$/.exec(M.plat(t));
      if (nu && nu[1] >= 16 && nu[1] <= 45 && (nu[2] || /[a-z+-]/.test(nu[0]))) mk = marche(t.replace(/[\s:,.]+$/, '') + ' points');
      return !!nu;
    });
    // « LeBron 25 points », « Jokic 10 rebonds » : au moins ; personne ne fait parier sur le compte exact. À vérifier d'un coup d'œil.
    var rond = mk.type === 'p_other' && { Basketball: /^[\s:,-]*(\d{1,2}) ?(points?|pts|rebonds?|rebs?|passes?(?: decisives?)?|assists?|paniers? (?:a |de )?3 (?:points?|pts))[\s:,.]*$/, Football: /^[\s:,-]*(\d|une?) ?(tirs?(?: cadres?)?)[\s:,.]*$/,
      Hockey: /^[\s:,-]*(?:(?:marque(?:ra)?|inscrit) )?(\d{1,2}|une?) ?(tirs?(?: cadres?)?|points?|pts|passes?(?: decisives?)?|assists?)[\s:,.]*$/ }[sp];
    rond = rond && rond.exec(R.p);
    // Un joueur que le site ne connaît pas : ses tirs cadrés, oui ; « Trifouilly 8 points » est peut-être une équipe.
    if (rond && !purs.length && !/cadre/.test(rond[2])) rond = null;
    if (rond && /^une?$/.test(rond[1])) rond[1] = '1';
    var plus = rond && (+rond[1] > 1 || sp !== 'Basketball') ? marche(rond[1] + '+ ' + rond[2]) : null;
    if (plus && plus.type !== 'p_other') mk = plus; else plus = null;
    mk.player = it.nom;
    if (!M.valid(mk) || (clair === false && mk.type === 'p_other')) return null;
    vider();
    return { it: it, mk: mk, sport: sp, reste: reste, doute: !!plus };
    /** Le pari est lu. Ce qui n'a rien à voir avec le joueur (« contre l'OM ») reste à lire. */
    function vider() {
      Q.vide(0, Q.t.length);
      if (garde) remet(garde.index, garde.index + garde[0].length);
      if (face) remet(face.i, face.j);
      camps.forEach(function (x) { remet(x.i, x.j); });
    }
    function remet(i, j) { Q.p = Q.p.slice(0, i) + L.p.slice(i, j) + Q.p.slice(j); Q.t = Q.t.slice(0, i) + L.t.slice(i, j) + Q.t.slice(j); }
  }

  var CAMP_FAIT = /(?:^|[ ,:])(?:n'? ?)?(?:marque|encaisse|mene|domine|remporte|prend|passe|se qualifie)(?:ra|t)?\b/;
  var NOMBRE_SEUL = /\b\d{1,3}(?:\.\d)? ?(?:buts?|points?|pts|jeux?|sets?|essais?|corners?|cartons?|tirs?)\b/;
  /** Le marché du site pour ce qui a été lu. {mk} ; sans mk : texte libre (side : camp à nommer devant). */
  function marcheDe(l, sport, x) {
    var I = SP.info(sport || 'Tennis'), k = I.kind, T = I.markets, choix = x.choix;
    // « PSG gagne et +2,5 », « 1 et -3,5 » : le résultat et le nombre de buts, pas un handicap. « Gagne et -1,5 » en reste un. Sous zéro, à vérifier.
    l.forEach(function (y, i) {
      var n = Math.abs(y.line);
      if (y.k === 'ligne' && y.et && !y.dit && !y.asie && y.line % 1 && T.indexOf('res_total') !== -1 && k !== 'tennis' && (k === 'buts' ? y.line > 0 || n >= 2.5 : n >= (I.name === 'Basketball' ? 125 : 28)))
        l[i] = Object.assign({}, y, { k: 'total', ou: y.line > 0 ? 'over' : 'under', line: n, moins: y.line < 0 });
    });
    var q = l[0];
    var doute = !choix && !x.un, side = choix || 'A';
    function ok(mk, plus) { return T.indexOf(mk.type) !== -1 && M.valid(mk) ? Object.assign({ mk: mk }, plus) : { side: plus && plus.side || choix }; }
    /** En toutes lettres, avec le camp dont on parle. */
    function libre() { return { side: choix || (x.un ? 'A' : !q || x.match(q) ? null : x.pres(q)) }; }
    /** L'équipe dont on compte les corners, les cartons. À côté d'un autre pari (« PSG gagne et plus de 9,5 corners »), il faut qu'elle soit dite avec. */
    function sien() { return !x.apart ? libre().side : x.juste(q) || x.pour(q) ? x.pres(q) : null; }
    if (l.some(function (y) { return y.k === 'autre'; })) return libre();
    // Le résultat ET les buts (les points au rugby, au basket) : un seul marché. À 110 points, c'est le total des Lakers, pas celui du match.
    var but = l.mi || T.indexOf('res_total') === -1 || k === 'tennis' ? null : l.filter(function (y) {
      return y.k === 'btts' || (y.k === 'total' && !y.quoi && uniteDuSport(y.u, I) && !(I.name === 'Basketball' && y.line < 125));
    })[0];
    if (but && (l.length === 1 || (l.length === 2 && l.some(function (y) { return y.k === 'nul'; })))) {
      var gagne = l.length === 2 ? (choix && choix !== 'X' ? null : 'X') : x.avec(but) || (x.verbe || l.deux ? choix : null);
      if (gagne) return ok(but.k === 'btts' ? { type: 'res_btts', side: gagne, yes: but.yes } : { type: 'res_total', side: gagne, ou: but.ou, line: but.line }, { incertain: !!but.entier || !!but.moins });
    }
    // Mi-temps / fin de match : « nul / PSG » compte aussi un nul.
    var mf = l.filter(function (y) { return y.k === 'mf'; })[0], deux = mf && l.every(function (y) { return y === mf || y.k === 'nul'; }) ? x.deuxTemps(mf) : null;
    if (mf) return deux ? ok({ type: 'ht_ft', mf: deux }) : libre();
    // La première moitié du match : son résultat, ou ce qui s'y marque. Le reste (double chance, handicap…) à la main.
    if (l.mi) {
      // « Nul à la mi-temps et PSG gagne », « PSG mène à la mi-temps et gagne » : aux deux moments.
      var issues = x.moments();
      if (issues != null) return issues ? ok({ type: 'ht_ft', mf: issues }) : libre();
      if (l.length > 1) return libre();
      if (!q || q.k === 'nul') return ok({ type: 'ht_res', side: q ? 'X' : side }, { deduit: !q && doute });
      var tm = q.k === 'total' && !q.quoi && !choix && !x.un && !x.deQui(q) && !x.deLui(q) ? total(q, k, I, ok, 'ht_total') : libre();
      if (tm.mk && x.juste(q) && !x.match(q)) tm.incertain = true;
      return tm;
    }
    // Deux paris du même match (« les deux marquent et plus de 2,5 buts ») : chacun le sien, une seule cote pour tous (lire).
    if (l.length > 1 || (q && x.verbe && ['total', 'btts', 'tb', 'loin', 'premier'].indexOf(q.k) !== -1)) {
      var chacun = l.map(function (y) { return marcheDe([y], sport, Object.assign({}, x, { verbe: false, apart: true })); }), vus = {};
      if (x.verbe && l.every(function (y) { return ['total', 'btts', 'tb', 'loin', 'premier'].indexOf(y.k) !== -1; })) chacun.unshift(marcheDe(Object.assign([], { prol: l.prol, regl: l.regl }), sport, x));
      var nets = chacun.every(function (r) {
        var f = r.mk && (/^(?:res|dc|dnb|winner)$/.test(r.mk.type) ? 'camp' : r.mk.type), neuf = !!f && !r.deduit && !r.incertain && !vus[f];
        vus[f] = true;
        return neuf;
      });
      return { side: choix, mks: nets && chacun.length > 1 ? chacun.map(function (r) { return r.mk; }) : null };
    }
    if (!q) {
      // Le vainqueur ; au foot, le résultat (1N2). Aucun verbe et deux camps : on demande.
      if (choix === 'X') return ok({ type: 'res', side: 'X' });
      return ok({ type: T.indexOf('res') !== -1 && !(l.prol && T.indexOf('winner') !== -1) && (k === 'buts' || l.regl) ? 'res' : 'winner', side: side }, { deduit: doute });
    }
    var cote = ['ligne', 'set1', 'unset', 'zeroset', 'dnb'].indexOf(q.k) !== -1 ? choix && choix !== 'X' ? choix : x.un ? 'A' : x.pres(q) : null;
    switch (q.k) {
      case 'btts': return ok({ type: 'btts', yes: q.yes });
      case 'tb': return ok({ type: 'tiebreak', yes: q.yes });
      case 'parite': return ok({ type: 'odd_even', par: q.par });
      case 'nul': return ok({ type: 'res', side: 'X' });
      case 'but': return ok({ type: 'team_total', side: q.side, ou: q.non ? 'under' : 'over', line: 0.5 });
      case 'loin': return ok({ type: 'fight_dec', yes: q.yes });
      // « Gane - Aspinall : finit par KO » : peu importe pour qui.
      case 'fin': var qf = choix || (T.indexOf('fight_how') !== -1 && !x.un && x.match(q) ? null : libre().side);
        if (!qf && T.indexOf('fight_how') !== -1) return ok({ type: 'fight_how', fin: q.fin });
        return ok({ type: 'fight_end', side: qf || 'A', fin: q.fin }, { deduit: !qf });
      case 'premier': var qp = q.side || choix || (x.un ? 'A' : x.pres(q)); return ok({ type: 'first_team', side: qp || 'A' }, { deduit: !qp });
      // En MMA et en boxe, le vainqueur se joue toujours « nul = remboursé ».
      case 'dnb': return ok({ type: T.indexOf('dnb') === -1 ? 'winner' : 'dnb', side: cote || 'A' }, { deduit: !cote });
      case 'set1': return ok(k === 'sets' ? { type: 'per_res', per: 's1', side: cote || 'A' } : { type: 'set1', side: cote || 'A' }, { deduit: !cote });
      case 'unset': return ok({ type: 'win_a_set', side: q.perd ? (cote === 'B' ? 'A' : 'B') : cote || 'A' }, { deduit: !cote });
      case 'zeroset': return ok({ type: 'win_nil', side: q.autre ? (cote === 'B' ? 'A' : 'B') : cote || 'A', yes: true }, { deduit: !cote });
      case 'deuxsets': return ok({ type: 'both_set', yes: q.yes });
      case 'dc':
        if (q.dc) return ok({ type: 'dc', dc: q.dc });
        var s = choix && choix !== 'X' ? choix : x.un ? 'A' : x.pres(q);
        if (q.pas) return T.indexOf('res') !== -1 ? ok({ type: 'dc', dc: s === 'B' ? '1X' : 'X2' }, { deduit: !s }) : ok({ type: 'winner', side: s === 'B' ? 'A' : 'B' }, { deduit: !s });
        // « Sinner ne perd pas » : il gagne, aucun nul n'est possible dans ces sports.
        if (q.perdPas && s && T.indexOf('dc') === -1 && /^(?:Tennis|Basketball|Volleyball|Baseball|Badminton|Tennis de table|Padel)$/.test(I.name)) return ok({ type: 'winner', side: s });
        return ok({ type: 'dc', dc: s === 'B' ? 'X2' : '1X' }, { deduit: !s });
      case 'score':
        // « 2-0 » se lit du premier nommé ; avec un vainqueur, le plus grand nombre est le sien.
        var n = q.score.split('-').map(Number), haut = Math.max(n[0], n[1]), bas = Math.min(n[0], n[1]);
        if (k === 'tennis') return ok({ type: 'set_score', side: choix && choix !== 'X' ? choix : n[0] < n[1] ? 'B' : 'A', score: haut + '-' + bas });
        return ok({ type: 'score', score: choix === 'A' ? haut + '-' + bas : choix === 'B' ? bas + '-' + haut : q.score });
      case 'ensets':
        // « en 2 sets » : 2-0. « en 3 sets » : 2-1, ou 3-0 en Grand Chelem messieurs : il gagne, et le match compte trois sets (win_sets, js/precis.js).
        var qui = choix || (x.colle(q) && !x.match(q) ? x.pres(q) : null);
        // « Sinner - Ruud en 3 sets » : peu importe pour qui.
        if (!qui && !x.un && !x.verbe && k === 'tennis') return ok({ type: 'sets_exact', n: q.n });
        if (k !== 'tennis') return { side: qui };
        return ok(q.n === 2 ? { type: 'set_score', side: qui || 'A', score: '2-0' } : { type: 'win_sets', side: qui || 'A', n: q.n }, { deduit: !qui && !x.un });
      case 'total':
        // Corners, cartons, rounds du match ; ceux d'une équipe (« Lyon plus de 4,5 corners ») à la main.
        if (q.quoi) { var eqq = sien(); return eqq ? { side: eqq } : ok({ type: q.quoi, ou: q.ou, line: q.line }, { incertain: !!q.entier }); }
        if (q.zero && !x.match(q)) return libre();
        if (q.cede) return k === 'tennis' ? ok({ type: 'games_player', side: (x.un ? 'A' : x.devant(q) || choix) === 'B' ? 'A' : 'B', ou: q.ou, line: q.line }, { incertain: !!q.entier }) : libre();
        // « Sinner plus de 12,5 jeux contre Ruud » : les siens. À partir de 16, ce peut être le total du match.
        var lui = x.apart ? null : x.deLui(q), dePour = !!lui && x.pour(q) === 'pour';
        if (k === 'tennis' && /^(?:jeux?|games?)$/.test(q.u) && q.line < 16 && (lui || (x.juste(q) && !x.match(q)))) return ok({ type: 'games_player', side: lui || x.pres(q), ou: q.ou, line: q.line }, { incertain: !!q.entier });
        // Le total d'une équipe : elle est nommée juste avant, ou la ligne est trop basse pour un match de basket.
        // « Plus de 2,5 buts pour Lyon contre Lille » : les siens, ou ceux du match ? À vérifier d'un coup d'œil.
        var eq = T.indexOf('team_total') !== -1 ? x.deQui(q) || lui : null, bas2 = I.name === 'Basketball' && q.line > 40 && q.line < 125;
        if (eq || bas2) return ok({ type: 'team_total', side: eq || (x.un ? 'A' : x.colle(q) ? x.pres(q) : 'A'), ou: q.ou, line: q.line }, { deduit: !eq && !x.un && !x.colle(q), incertain: !!q.entier || (dePour && !bas2) });
        // « Plus de 18,5 jeux de Djokovic contre Ruud » : les siens en trois sets gagnants, ceux du match sinon.
        var tt = total(q, k, I, ok);
        // « Lyon plus de 2,5 buts contre Lille » : ceux du match, le plus souvent. À vérifier aussi.
        if (tt.mk && (lui || (!x.un && x.juste(q) && !x.match(q)))) tt.incertain = true;
        return tt;
      case 'ligne':
        // « +22,5 jeux » : personne n'a 22 jeux d'avance, c'est le total. « +2,5 buts » aussi, sauf collé à une équipe.
        if (!q.dit && (k === 'buts' ? q.u && !x.colle(q) : Math.abs(q.line) >= (k === 'tennis' ? 12 : k === 'sets' ? 3 : I.name === 'Basketball' ? 60 : 28))) return total({ ou: q.line > 0 ? 'over' : 'under', line: Math.abs(q.line), u: q.u }, k, I, ok);
        // « PSG - OM +2,5 » : les buts du match. « PSG - OM -1,5 » : un handicap, mais pour qui ?
        var nu = I.name === 'Football' && !q.dit && !choix && !x.un && x.match(q) && q.line % 1;
        if (nu && (q.line > 1 || q.line < -2)) return total({ ou: q.line > 0 ? 'over' : 'under', line: Math.abs(q.line), u: q.u }, k, I, ok);
        var c = cote || 'A', d = { deduit: !cote || !!nu };
        if (k === 'tennis') {
          var sets = /^sets?$/.test(q.u) || (!q.u && Math.abs(q.line) === 1.5);
          return ok({ type: sets ? 'sets_hcp' : 'games_hcp', side: c, line: q.line }, { deduit: !cote, incertain: !q.u && Math.abs(q.line) <= 2.5 });
        }
        // Handicap entier au foot : 3 issues, la ligne est portée par le premier camp.
        if (T.indexOf('hcp3') !== -1 && !(q.line % 1) && !q.asie) return ok({ type: 'hcp3', side: c, line: c === 'B' ? -q.line : q.line }, d);
        return ok({ type: 'hcp', side: c, line: q.line }, d);
    }
    return { side: choix };
  }
  /** « buts » au foot, « points » au rugby, « maps » en eSport… ; rien de dit : celle du sport. */
  function uniteDuSport(u, I) {
    return !u || U.normName(u) === U.normName(I.unit[0]) || U.normName(u) === U.normName(I.unit[1]) || (/^goals?$/.test(u) && I.unit[1] === 'buts') || (u === 'pts' && I.unit[1] === 'points') || (/^(?:manches?|sets?|maps?|frames?)$/.test(u) && I.kind === 'sets');
  }
  /** Le total du match dans l'unité du sport. type : celui de la mi-temps, si c'est elle. */
  function total(q, k, I, ok, type) {
    var u = q.u || '', n = { ou: q.ou, line: q.line }, plus = { incertain: !!q.entier };
    if (k === 'tennis') {
      if (/^(?:sets?|manches?)$/.test(u) || (!u && q.line <= 4.5)) return ok(Object.assign({ type: 'sets_ou' }, n), plus);
      return /^(?:jeux?|games?|)$/.test(u) ? ok(Object.assign({ type: 'games_ou' }, n), plus) : {};
    }
    // Au basket, personne ne joue 2,5 points dans un match : autre chose est compté.
    if (I.name === 'Basketball' && q.line < 40) return {};
    return uniteDuSport(u, I) ? ok(Object.assign({ type: type || 'total' }, n), plus) : {};
  }

  /** Pour comparer deux textes : à plat, sans la ponctuation. */
  function norme(t) { return M.plat(t).replace(/[^a-z0-9.+-]+/g, ' ').trim(); }
  /** Le texte d'un pari libre : sans les mots de liaison des bords, une majuscule devant. */
  function enClair(t) {
    var s = t.replace(/[(\[][\s,;:.]*[)\]]/g, ' ').replace(/\s+([,;.:!])/g, '$1').replace(/\s+/g, ' ').trim();
    if (s.indexOf('(') === -1) s = s.replace(/ ?\)/g, ' ').trim();
    for (var y = null; y !== s;) {
      y = s;
      s = s.replace(/^(?:[\s,;.:!\/]+|[+-]+(?!\d)|(?:je|j'ai|joue|mets|mis|mise|parie|pari|sur|le|la|les|l'|un|une|que|qu'|match|contre|vs|et|dans|pour|de|du|des|à|a|au(?! (?:moins|plus|m[ai][xn]i(?:mum)?)(?![a-zà-ÿ])))(?=[\s,;.:!]|$))/i, '');   // « au moins 2 buts » : sans son « au », il dirait le contraire
      if (!/\b(?:homme|joueur) du match$|\b(?:set|quart(?:[ -]?temps)?|mi[ -]?temps|p[ée]riode|tiers(?:[ -]?temps)?) (?:et|puis|\/|-|&|\+) (?:gagne(?:ra)? )?(?:aussi )?(?:le |du )?match$/i.test(s)) s = s.replace(/(?:[\s,;.:!+\/-]+|(?:^|\s)(?:sur|le|la|les|l'|un|une|contre|vs|et|avec|dans|pour|de|du|des|à|a|au|chez|cote|mise|match))$/i, function (x, i, tout) { return x.charAt(0) === '+' && /\d$/.test(tout.slice(0, i)) ? '+' : ''; });
    }
    if (/^deux (?:[ée]quipes|joueurs|camps)\b/i.test(s)) s = 'les ' + s;
    s = s.replace(/([^\s:]): ?(oui|non)$/i, '$1 : $2');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  /* ── 4. Couper un combiné en lignes ───────────────────────────────────── */
  /** « Paris contre Marseille » : rien d'autre que le match. */
  function matchNu(W) { return !W.p.replace(new RegExp(NEUTRE.source, 'g'), ' ').replace(/\b(?:match|le|la|les|dans|de|du|pour)\b|[-\/:.,]/g, ' ').trim(); }
  var SIGNE = new RegExp(BAT.source + '|' + NEUTRE.source + '|' + PERD.source + '| - ');
  function estCamp(it) { return it.l.some(function (e) { return e.x.genre === 'camp'; }); }
  var VERBE = /\b(?:gagne(?:nt|ra|ront)?|vainqueurs?|victoires?|bat|s'impose(?:nt|ra)?|l'emporte(?:nt|ra)?|remporte(?:nt|ra)?)\b/;
  // Un pari ne finit pas par « contre » ; il ne commence pas par « ou ».
  var PENDU = /(?:^|[^a-z0-9])(?:et|ou|de|du|des|d'|a|au|aux|que|qu'|contre|vs|versus|avant|apres|par|sur|entre|avec|sans|pour|le|la|les|l'|plus|moins|ne|pas|bat|battra|domine|elimine|en|dans|chez|1er|1ere|1re|premiere?|-|\/|\+|&) *$/;
  var PAS_DEBUT = /^[ ,;]*(?:(?:et|ou|pas|jamais|de|du|des|a|au|aux|que|contre|vs|versus|avant|apres|par|pour|sur|dans|en|entre|chez|avec|sans|bat|battra|domine|elimine|gagne|gagnent)\b|[dq]u?'|[\/&]|[-+](?! ?\d)|(?:le |la |un )?(?:buteurs?|passeurs?|(?:1er|1re|premiere?|2e|deuxieme) (?:set|mi[- ]?temps)|carton(?: jaune| rouge)?|match) *(?:[,;+]|(?:et|puis|avec)\b))/;
  var OPPOSES = new RegExp('(?:^ *(?:[-\\/]|ou)|(?:^|[^a-z])(?:' + CONTRE + '|bat|va battre|battra|a battu|domine|elimine)) *(?:le |la |les |l\')?$');
  /** « Plus de 22,5 | jeux », « le 1er | set » : on ne coupe pas entre un nombre et ce qu'il compte. */
  var FIN_NOMBRE = /(?:[\d+]|\b(?:1er|1ere|1re|premiere?|deuxieme|derniere?|\d(?:e|eme))) ?$/,
    COMPTEUR = /^(?:jeux|games|sets|buts|goals|points|cartons|rebonds|passes|tirs|essais|(?:jeu|game|set|but|goal|point|carton|rebond|passe|tir|essai)(?! (?:de |du |d'|pour |par ))|pts|corners?|aces?|rebs?|assists?|asts?|maps?|manches?|rounds?|runs?|breaks?|fautes?|tie|contres?|paniers?|trois|mi|quart|periodes?|equipe|minutes?|min|ou|et) ?/;
  /** Deux conditions en un seul pari (« PSG gagne et btts ») ; le vainqueur, sans rien d'autre. */
  var DOUBLE = /^(?:res_|dc_|btts_|ht_|per_|set1_|fight_|range)/, SEC = /^(?:res|winner|win_match)$/;
  /** Dans quels marchés se retrouve ce que marches() a lu. */
  var DIT_PAR = { dc: /dc/, dnb: /dnb/, ligne: /hcp|margin|^(?:games_|sets_|serv_|stat_)/, btts: /btts|both/, score: /score|exact|^(?:win|games|sets|set)_|^range/, ensets: /score|set/, set1: /set/, unset: /set/, zeroset: /set|win_nil/, tb: /tie|tb|set/, total: /^(?!(?:res|winner|win_match|dc|dnb|qualif|btts)$)/ };
  var LIEN = /(?:[,;&]|(?:^| )\+|\b(?:et|puis|ainsi que|avec)\b)[ ,]*$/;
  /** Un marché sans nom devant : « …, btts Lens - Lille », « et plus de 2,5 buts ». */
  var SANS_NOM = /^[ ,;+]*(?:et |puis )?(?:btts\b|les (?:deux|2)\b|(?:plus|moins) d|over\b|under\b|(?:match )?nul\b|[-+]? ?\d|1[xn]\b|[xn]2\b)/;
  /** Ce marché, dit sans un nom, est-il celui du match ? « Plus de 2,5 buts », « les deux équipes marquent » ; au basket et au rugby, un total que personne ne fait seul. */
  function deMatch(k, tete) { return k.k === 'btts' || (k.k === 'total' && (/^(?:buts?|goals?|sets?)$/.test(k.u) || (/^(?:jeux|games)$/.test(k.u) && k.line > 15) || (/^corners?$/.test(k.u) && k.line > 7 && / : $/.test(tete)) || k.line > (/ : $/.test(tete) ? 35 : 99))); }
  /** Ce qui a été lu est un pari entier : un marché connu, son camp, et rien d'oublié. sauf : des mots inconnus à côté ne comptent pas. */
  function entiere(s, sauf) { return !!(s.mk ? s.mk.type !== 'p_other' && !s.deduit : s.mks || s.titre) && !s.oublie && (!s.reste.length || sauf === true); }
  /** « Mahomes plus de 250,5 yards » : un joueur connu et sa ligne, mais pas un marché du site : un pari, réglé à la main. Compte pour quatre : en dernier recours. */
  function lettres(s) { return !!s.connu && !!s.mk && s.mk.type === 'p_other' && !s.oublie && !s.reste.length && /^(?:(?:plus|moins) de|au moins) \d+(?:[.,]\d)? [a-z]+(?: [a-z]+)?$|^\d+ ?(?:\+|ou plus) ?[a-z]+$/.test(s.mk.texte || ''); }
  /** « PSG encaisse plus de 1,5 but », « Lens gagne une mi-temps », « Sinner champion » : un seul camp et ce qu'il fait, sans marché du site. Un pari aussi, réglé à la main. */
  function enLettres(s) {
    return !s.mk && !s.mks && !!s.texte && !!s.nomA && !s.nomB && !s.joueur && !s.oublie && !s.reste.length && s.texte.indexOf(s.nomA) === 0 &&
      /^(?: ?:)? ?(?:n'|ne |se |s')?(?:gagne|perd|marque|inscrit|encaisse|mene|domine|remporte|prend|passe|qualifie|impose|incline|termine|finit|champion|vainqueur|finaliste|en (?:finale|demi|quart|huitieme))/.test(M.plat(s.texte.slice(s.nomA.length)));
  }
  /**
   * « Lyon bat Nice LeBron 25+ PSG -1,5 », dicté d'une traite : où finit chaque pari ? Rend les coupes [{i, j, sep: 'net'}] si toute la phrase se
   * partage en paris entiers, [] sinon. Le moins de paris possible ; à égalité, le moins de marchés sans nom devant, puis le premier le plus court.
   * g : commun() ; mieux : {n, nus}, ce qu'il faut battre.
   */
  function separer(L, o, g, mieux) {
    var W = atelier(L.t), l = o.noms.reperer(L.p, arret, L.t), places = [], vus = {}, faits = {}, tete = '', re = /(^|[^a-z0-9.+'-])(?=[a-z0-9+-])/g, m;
    l.forEach(function (it) { W.vide(it.i, it.j); });
    l = l.concat(inconnus(W)).sort(function (x, y) { return x.i - y.i; });
    if (!l.length || l.length > 14) return [];
    // « PSG - OM PSG gagne Dembélé buteur plus de 2,5 buts » : sans nom, c'est celui de l'affiche, ou de la seule équipe dite.
    var eq = l.filter(estCamp);
    if (eq.length > 1 && estAffiche(L.p.slice(0, eq[1].j), eq.slice(0, 2))) tete = L.t.slice(0, eq[1].j) + ' : ';
    else if ((eq.length === 1 && (sportsDe(eq[0])[0] === 'Tennis' || (estEquipe(eq[0]) && sportsDe(eq[0]).indexOf('Football') !== -1))) || (eq.length === 2 && adversaires(eq, o.matchs))) tete = L.t.slice(eq[0].i, eq[0].j) + ' ';
    /** La fin du mot d'avant. */
    function x0(c) { while (c > 0 && L.p.charAt(c - 1) === ' ') c--; return c; }
    /** Combien de paris entiers dans ce bout, lu seul ? 0 : il n'en est pas un. Un nom sans rien d'autre (« Sinner », « Derby de Madrid ») n'en est pas un. */
    function combien(i, j) {
      var k = i + ' ' + j, t = L.t.slice(i, j), p = L.p.slice(i, j), ici = l.filter(function (it) { return it.i >= i && it.j <= j; }), V, s, long;
      if (vus[k] != null) return vus[k];
      vus[k] = 0;
      // Cinq noms : plus d'un pari, à coup sûr.
      if (ici.length > 4 || PENDU.test(p) || PAS_DEBUT.test(i ? p : p.replace(/^[ ,;:.]*(?:(?:sur|pour|avec|que|de)\b[ ,;:]*)+/, '')) || l.some(function (it) { return it.i < i ? it.j > i : it.i < j && it.j > j; })) return 0;
      V = atelier(t); ici.forEach(function (it) { V.vide(it.i - i, it.j - i); });
      while (coteDe(V)) { /* le prix n'est pas le pari */ }
      var mk = marches(V), fait = MOT_JOUEUR.test(V.p) || /\bmarque(?:nt|ra|ront)?\b/.test(V.p) || UN_DOUBLE.test(V.p);
      if (!mk.length && !mk.mi && !fait && !PALIER_SEUL.test(V.p) && ![GAGNE, BAT, A_BATTU, PERD].some(function (r) { return r.test(V.p); })) return 0;
      // Un mot que le site ne connaît pas est un nom si la phrase lui fait faire quelque chose (« Gouiri buteur »).
      if (ici.length && !fait && ici.every(function (it) { return it.inconnu; })) return 0;
      if (!ici.length) { if (!tete || mk.length !== 1 || !deMatch(mk[0], tete)) return 0; t = tete + t; }
      s = ligne(t, o, Object.assign({}, g), {}); long = enToutesLettres(t, s.sport);
      if (long !== t) s = ligne(long, o, Object.assign({}, g), {});
      return (vus[k] = entiere(s) ? (s.mk || !s.mks ? 1 : s.mks.length) : lettres(s) ? 4 : 0);
    }
    while ((m = re.exec(L.p))) {
      re.lastIndex = m.index + 1;
      var c = m.index + m[1].length, lien = LIEN.exec(L.p.slice(0, c));
      // « Sinner gagne plus d'un set contre Ruud » : ces deux-là sont du même pari.
      var ap = l.filter(function (it) { return it.i >= c; })[0], av = ap && l.filter(function (it) { return it.j <= c; }).pop();
      if ((av && OPPOSES.test(L.p.slice(av.j, ap.i))) || (!(ap && ap.i === c) && !(lien && /[,;]/.test(lien[0])) && FIN_NOMBRE.test(L.p.slice(0, lien ? lien.index : c)) && COMPTEUR.test(L.p.slice(c)))) continue;
      if (c <= l[0].i || (g.deux && c > g.deux.i && c < g.deux.j)) continue;
      // Deux mots qui n'en font qu'un : « premier set + match | nul entre … ».
      if (/(?:^|[^a-z])(?:match\|nul|(?:^| )(?:double|triple)\|double|cartons?\|(?:jaunes?|rouges?)|score\|exact|passes?\|decisives?|mi\|temps|double\|(?:chance|faute)|(?:1er|premier)\|(?:set|but|buteur))\b/.test(L.p.slice(Math.max(0, x0(c) - 12), x0(c)) + '|' + L.p.slice(c, c + 12).replace(/^ +/, ''))) continue;
      // « Kane marque PSG | -1,5 » : rien entre ce nom et la suite, qui n'en est pas un autre ; bout: là où commence ce nom, ou son match.
      var colle = av && !lien && (!ap || ap.i > c) && !/\S/.test(L.p.slice(av.j, c)), pre = colle && l[l.indexOf(av) - 1];
      places.push({ i: lien ? lien.index : c, j: c, sep: 'net', k: l.filter(function (it) { return it.i < c; }).length, nu: !(ap && ap.i === c) && SANS_NOM.test(L.p.slice(c)) ? 1 : 0,
        bouts: !colle ? [] : [av.i].concat(pre && /^ *(?:-|\/|contre|vs?)? *$/.test(L.p.slice(pre.j, av.i)) ? pre.i : []).map(function (i) { var x = LIEN.exec(L.p.slice(0, i)); return x ? x.index : i; }) });
    }
    // Entre deux noms, le plus près du second d'abord (« … gagne la 1re mi-temps | Lyon … »).
    places.sort(function (x, y) { return x.k - y.k || y.j - x.j; });
    var tout = (function suite(d) {
      if (faits[d] !== undefined) return faits[d];
      var n = combien(d, L.p.length), mieux = n ? { n: n, nus: 0, l: [] } : null;
      faits[d] = null;
      if (n !== 1) places.forEach(function (x) {
        var a = x.i > d && combien(d, x.i), r = a && !x.bouts.some(function (i) { return i > d && combien(d, i); }) && suite(x.j);
        if (r && (!mieux || a + r.n < mieux.n || (a + r.n === mieux.n && x.nu + r.nus < mieux.nus))) mieux = { n: a + r.n, nus: x.nu + r.nus, l: [x].concat(r.l) };
      });
      return (faits[d] = mieux);
    })(0);
    return tout && (!mieux || tout.n < mieux.n || (tout.n === mieux.n && tout.nus < mieux.nus)) ? tout.l : [];
  }
  /**
   * « PSG gagne / Lyon gagne », « PSG - OM 1 | Lens - Lille 2 », « Sinner bat Ruud - Alcaraz bat Zverev » : une barre, un « & » ou un tiret entre deux
   * paris entiers les sépare, comme une virgule. Ailleurs (« PSG / OM », « 1 / plus de 2,5 buts », « Krejcikova/Siniakova »), il reste ce qu'il est.
   * Rend le texte, de la même longueur. g : commun().
   */
  var PRIS = /\b(?:bat(?:tent|tra|tront)?|contre|face aux?|domine\w*|elimine\w*|ecrase\w*|battu) (?:les? |la |l')?$/;                        // « bat Ruud / Alcaraz … »
  var BARRES = [/ ?(?:\/\/|\|) ?/, / [\/&] /, /\//, / [-–] /], A_COTE_DU_PARI = /\b(?:les?|la|des?|du|contre|vs?|versus)\b|\b[ld]'/g;
  function barres(L, o, g) {
    var t = L.t, vus = {}, l;
    if (!/[\/|&]| [-–] /.test(L.p)) return t;
    l = lesNoms();
    // « PSG - OM - 1 - 1,85 », « PSG - OM / 1 » : le signe, pas un handicap.
    t = reecrit(t, /( ?[\/|] ?| [-–] )(?:1n2|1n|n1|x2|n2|2n|12|1|n|x|2)(?= *(?:$|[,;\/|@]| [-–] | {2,}))(?! ?[-–\/] ?\d(?![\d.,]))/, function (m, av, brut) {
      var i = av.length - (m[1].length === 1 ? 1 : 0), a = l.filter(function (it) { return it.j <= i; }).slice(-2);
      return a.length === 2 && a[1].j === i && estLie(a) ? m[1].replace(/\S/, ':') + brut.slice(m[1].length) : null;
    });
    if (t !== L.t) { L = atelier(t); l = lesNoms(); }
    // « Lyon / Lens gagnent » : tous les deux. Pas « Lakers / Celtics gagnent » : ces noms-là sont déjà au pluriel.
    l.forEach(function (it, n) {
      var x = l[n + 1], k = n, a = [it];
      if (n && liees(l[n - 1], it)) return;
      while (x && liees(l[k], x)) { a.push(x); x = l[++k + 1]; }
      if (a.length < 2 || !/^ (?:gagnent|gagneront|vainqueurs)\b/.test(L.p.slice(a[a.length - 1].j)) || !a.every(function (y) { return estEquipe(y) && !/^(?:Basketball|Hockey|Football US|Baseball)$/.test(sportsDe(y)[0]); }) || adversaires(a, o.matchs)) return;
      a.slice(1).forEach(function (y, i) { t = t.slice(0, a[i].j) + t.slice(a[i].j, y.i).replace('/', ',') + t.slice(y.i); });
    });
    function liees(a, b) { return /^ ?\/ ?$/.test(L.p.slice(a.j, b.i)); }
    if (t !== L.t) { L = atelier(t); l = lesNoms(); }
    if (l.length > 1) couper(0, t.length, 0);
    return t;

    function lesNoms() {
      var W = atelier(L.t), x = o.noms.reperer(L.p, arret, L.t);
      x.forEach(function (it) { W.vide(it.i, it.j); });
      x = x.concat(inconnus(W)); x.forEach(initiale(W));
      return x.sort(function (a, b) { return a.i - b.i; });
    }
    function entre(i, j) { return l.filter(function (it) { return it.i >= i && it.j <= j; }); }
    function estLie(a) { return /^ *(?:[a-z]\.)? *(?:-|\/|contre|vs?|versus)? *$/.test(L.p.slice(a[0].j, a[1].i)); }    // « Sinner J. - Ruud C. »
    /** Ce qui reste d'un bout sans ses noms ni sa cote. */
    function sansNom(i, j) {
      var V = atelier(L.t.slice(i, j));
      entre(i, j).forEach(function (it) { V.vide(it.i - i, it.j - i); });
      while (coteDe(V)) { /* le prix n'est pas le pari */ }
      return V.p.replace(A_COTE_DU_PARI, ' ').replace(/\s+/g, '');
    }
    /** Ce bout, lu seul : {v: 2, un pari entier ; 1, une affiche sans pari (« Lens - Lille ») ; 0, ni l'un ni l'autre, r : mots oubliés}. */
    function bout(i, j) {
      var k = i + ' ' + j, q = L.t.slice(i, j), ici = entre(i, j), s, long;
      if (vus[k]) return vus[k];
      vus[k] = { v: 0, r: 0 };
      // « Lyon, Lens gagnent » : une liste, à elle seule plusieurs paris.
      if (ici.length > 1 && ici.every(estEquipe) && /^,+(?:gagnent|gagneront|vainqueurs)$/.test(sansNom(i, j))) { vus[k].v = 2; return vus[k]; }
      // « PSG - OM : PSG gagne » : trois noms, deux équipes.
      if (!ici.length || ici.filter(estCamp).filter(function (x, n, a) { return !a.slice(0, n).some(function (y) { return memeNom(y, x); }); }).length > 2 || l.some(function (it) { return it.i < i ? it.j > i : it.i < j && it.j > j; })) return vus[k];
      if (!/[a-z0-9]/.test(sansNom(i, j))) { if (ici.length === 2 && estLie(ici)) vus[k].v = 1; return vus[k]; }
      s = ligne(q, o, Object.assign({}, g), {}); long = enToutesLettres(q, s.sport);
      if (long !== q) s = ligne(long, o, Object.assign({}, g), {});
      return (vus[k] = { v: entiere(s, true) || lettres(s) || enLettres(s) ? 2 : 0, r: s.reste.length });
    }
    /** Le plus de paris possible entre d et f, à ce niveau de séparateur ; puis chacun au niveau suivant. */
    function couper(d, f, niveau) {
      if (niveau === BARRES.length) return;
      var re = new RegExp(BARRES[niveau].source, 'g'), s = [], p = L.p.slice(0, f), m, un, mieux;
      re.lastIndex = d;
      // « 1er set / match », « mi-temps / fin de match » : le nom d'un pari.
      while ((m = re.exec(p))) if (!devantDeuxPoints() && !/\b(?:(?:1er|premier) set|set 1|mi[- ]?temps|[mh]t) ?$/.test(p.slice(0, m.index)) || !/^ ?(?:la |le |du )?(?:match|rencontre|fin|ft|fm|fdm)\b(?! nul)/.test(p.slice(m.index + m[0].length))) s.push({ i: m.index, j: m.index + m[0].length });
      var A = [d].concat(s.map(function (x) { return x.j; })), B = s.map(function (x) { return x.i; }).concat(f), n = A.length;
      if (n < 2 || n > 14) { couper(d, f, niveau + 1); return; }
      /** « Li Tu - James McCabe : Li Tu gagne » : le tiret d'une affiche, même aux noms inconnus. Pas « PSG gagne - Lyon : gagne ». */
      function devantDeuxPoints() {
        var av = L.t.slice(s.length ? s[s.length - 1].j : d, m.index), q = M.plat(av);
        return niveau > 0 && /^(?:(?! [-–\/&] )[^,;:@|]){2,40} ?:(?! ?\d)/.test(p.slice(m.index + m[0].length)) && !/\d\.\d/.test(q) && ![GAGNE, BAT, A_BATTU, PERD].some(function (r) { return r.test(q); }) && !marches(atelier(av)).length;
      }
      /** Un nom finit là, avec son bout que rien n'explique : « Versailles 78 », « Connie Ma », « St. John's ». */
      function finit(i, j) {
        return /^ *(?:[a-z]\.|'s|0\d|\d{2,4}|(?![nx]\b|ml\b)[a-z]{1,2})? *$/.test(L.p.slice(i, j)) || /^ *(?!Nul|Win|Oui|Non|Over|Btts)[A-ZÀ-Ý][a-zà-ÿ]{1,3} *$/.test(L.t.slice(i, j));
      }
      /** « Plus de 220,5 points Lakers - Celtics … » : couper là séparerait les deux noms d'une affiche. i à j : un bout ; k : où commence le suivant. */
      function affiche(i, j, k) {
        var a = entre(i, j), b = l.filter(function (it) { return it.i >= k; }), y = b[0], x = a[a.length - 1], z = a[a.length - 2];
        // « PSG - OM / Lens … » : la première est complète ; « victoire du PSG Real - Barça » : pas « PSG Real ».
        var close = !!z && ((estLie([z, x]) && (niveau < 3 || /[-\/]|[a-z]{2}/.test(L.p.slice(z.j, x.i)) || (!!b[1] && estLie([y, b[1]])))) || PRIS.test(L.p.slice(z.j, x.i)));
        return !!x && !!y && !close && memeSport(sportsDe(x), sportsDe(y)) && finit(x.j, j) && /^ *(?:les? |la |l')?$/.test(L.p.slice(k, y.i));
        function memeSport(u, v) { return !u.length || !v.length || u.some(function (s) { return v.indexOf(s) !== -1; }); }
      }
      /** affiches : tous les bouts ont leurs deux noms, et certains peuvent n'avoir rien d'autre. */
      function partage(affiches) {
        var memo = {};
        return (function suite(a) {
          if (a === n) return { n: 0, r: 0, g: [] };
          if (memo[a] !== undefined) return memo[a];
          memo[a] = null;
          // « 1 / plus de 2,5 buts », « PSG gagne / 1,85 » : sans nom, c'est la suite du pari d'avant.
          if (a && !entre(A[a], B[a]).length) return null;
          for (var b = a + 1, x, r, mieux = null; b <= n && b <= a + 6; b++) {
            if (!a && b === n) break;
            if (b < n && affiche(A[a], B[b - 1], A[b])) continue;
            x = bout(A[a], B[b - 1]);
            if (x.v < (affiches ? 1 : 2) || (affiches && entre(A[a], B[b - 1]).filter(function (it) { return estCamp(it) || it.inconnu; }).length < 2)) continue;
            r = suite(b);
            if (r && (!mieux || r.n >= mieux.n || (r.n + 1 === mieux.n && r.r + x.r < mieux.r))) mieux = { n: r.n + 1, r: r.r + x.r, g: [[A[a], B[b - 1]]].concat(r.g) };
          }
          return (memo[a] = mieux);
        })(0);
      }
      un = partage(false); mieux = niveau < 3 ? partage(true) : null;
      if (!mieux || (un && un.n >= mieux.n)) mieux = un;
      if (!mieux) { couper(d, f, niveau + 1); return; }
      mieux.g.forEach(function (x, k) {
        var y = mieux.g[k + 1];
        if (y && !contraires(x, y)) t = t.slice(0, x[1]) + t.slice(x[1], y[0]).replace(/\S+/, function (z) { return ',' + z.slice(1).replace(/./g, ' '); }) + t.slice(y[0]);
        couper(x[0], x[1], niveau + 1);
      });
    }
    /** « Lakers -5,5 / Celtics +5,5 », « PSG gagne / OM gagne » le soir de leur match : les deux côtés du même pari. */
    function contraires(x, y) {
      var a = entre(x[0], x[1]), b = entre(y[0], y[1]), u, v;
      if (a.length !== 1 || b.length !== 1 || !estCamp(a[0]) || !estCamp(b[0])) return false;
      u = sansNom(x[0], x[1]); v = sansNom(y[0], y[1]);
      return (/^\(?[-+]\d/.test(u) && u.replace(/^(\(?)([-+])/, function (m, c, s) { return c + (s === '-' ? '+' : '-'); }) === v) || (u === v && adversaires([a[0], b[0]], o.matchs));
    }
  }
  /** « PSG - Lyon » et rien d'autre : l'affiche des paris qui suivent. l : les camps du bout, dans l'ordre. */
  function estAffiche(p, l) {
    return l.length === 2 && !memeNom(l[0], l[1]) && p.slice(0, l[0].i).split(/[^a-z0-9]+/).every(function (x) { return !x || arret(x); }) &&
      /^ *(?:-|\/|contre|vs?|versus|face a(?:ux?)?)? *(?:le |la |les |l')?$/.test(p.slice(l[0].j, l[1].i)) && !/\S/.test(p.slice(l[1].j));
  }
  /**
   * Le texte à lire pour chaque ligne du ticket : [{t, proche (sport d'à côté)}].
   * Un bout qui ajoute un camp, ou un pari sur un joueur après un pari déjà
   * complet, ouvre une ligne ; le reste précise la ligne en cours. « Lyon - Lille :
   * … » vaut pour les paris qui suivent ; « Mbappé et Haaland buteurs », pour chacun.
   */
  function decouper(L, o, combine, deux, nets) {
    var re = /[,;]| \+ (?!\d|de )|\bet\b|\bpuis\b|\bainsi que\b|\bavec\b/g, m, coupes = [], d = 0, out = [], cites = o.noms.reperer(L.p, arret, L.t);
    /**
     * « Embiid + Maxey plus de 50,5 points » : leur total à tous les deux, un seul pari, réglé à la main. « Curry et Durant plus de 20,5 points » : chacun
     * le sien ; « et » avec 30 points ou plus : personne n'en promet autant à chacun. i, j : autour du « + » ou du « et ».
     */
    function ensemble(i, j) {
      var LIE = /^ *(?:(?:points?|pts|rebonds?|passes?) (?:de |d')?)?$/, a = cites.filter(function (it) { return it.j <= i && !/\S/.test(L.p.slice(it.j, i)) && estJoueur(it, L.p); })[0], et = false, b, x;
      if (!a || !/(?:^|[,;:]| \+|\bet) *(?:(?:points?|pts|rebonds?|passes?) (?:de |d')?)?$/.test(L.p.slice(0, a.i))) return false;
      for (; ; j = b.j + x[0].length) {
        et = et || !/\+ *$/.test(L.p.slice(0, j));
        b = cites.filter(function (it) { return it.i >= j && LIE.test(L.p.slice(j, it.i)) && estJoueur(it, L.p); })[0];
        if (!b) return false;
        x = /^ *(?:\+|et) /.exec(L.p.slice(b.j));
        if (!x) break;
      }
      x = /^[ :-]*(?:(?:plus|moins) (?:de|d'|que) |over |under |au (?:plus|moins) |[+-] ?)?(\d+(?:\.\d+)?) ?(\+|(?:points? )?(?:ou|et) (?:plus|moins))?/.exec(L.p.slice(b.j));
      return !!x && (/[a-z+-]/.test(x[0])) && (!et || (+x[1] >= 30 && /\bpoints?\b|\bpts\b/.test(L.p.slice(b.j))));
    }
    /** « Dembélé, Barcola ou Gouiri buteur » : l'un des trois, un seul pari, réglé à la main. Pas « PSG - OM, Dembélé ou Barcola buteur ». i, j : autour de la virgule. */
    function auChoix(i, j) {
      function nom(s) { var w = s.trim().split(/[\s.'’-]+/); return /^[a-z]/.test(s.trim()) && w.length < 5 && !/\d/.test(s) && !w.some(function (x) { return x.length > 1 && !PETIT.test(x) && arret(x); }); }
      var suite = /^([^;:]*?) ou (?:le |la |l')?([a-z][a-z'’-]*)/.exec(L.p.slice(j)), av = L.p.slice(0, i), la = cites.filter(function (it) { return it.j <= i && !/\S/.test(L.p.slice(it.j, i)); })[0];
      if (!suite || arret(suite[2]) || !suite[1].split(',').every(nom)) return false;
      // « Sinner bat Ruud, Alcaraz ou Djokovic gagne », « Lens, Thauvin ou Saïd buteur » : deux morceaux.
      if (!MOT_JOUEUR.test(L.p.slice(j)) && !/\bmarque(?:nt|ra|ront)?\b/.test(L.p.slice(j))) return false;
      if (cites.some(function (it) { return it.i >= j && it.i < j + suite[0].length && !estJoueur(it, L.p); })) return false;
      if (la) return estJoueur(la, L.p);
      cites.forEach(function (it) { if (it.j <= i) av = av.slice(0, it.i) + av.slice(it.i, it.j).replace(/./g, ';') + av.slice(it.j); });
      return !/(?:[-\/]|\b(?:contre|vs|versus|face a(?:ux?)?)) *[^,;:]*$/.test(av) && nom(av.split(/[,;:]/).pop());
    }
    while ((m = re.exec(L.p))) {
      var g = L.p.slice(0, m.index).trim(), f = L.p.slice(m.index + m[0].length), fin = m.index + m[0].length;
      // « PSG gagne avec Dembélé buteur » : un pari de plus. « Avec 20 € », « avec un handicap de -1,5 » : le même.
      if (m[0] === 'avec' && !cites.some(function (it) { return it.i >= fin && !/\S/.test(L.p.slice(fin, it.i)) && estJoueur(it, L.p); })) continue;
      if ((deux && m.index >= deux.i && m.index < deux.j) || (/^(?: \+ |et)$/.test(m[0]) && ensemble(m.index, fin)) || (m[0] === ',' && auChoix(m.index, fin))) continue;
      // « points et rebonds » : un seul marché.
      if (/(?:points?|pts|rebonds?|passes?)$/.test(g) && /^ ?(?:points?|pts|rebonds?|passes?)\b/.test(f)) continue;
      // « mi-temps et fin de match », « le 1er set et le match » : aussi.
      if (/\bmi[- ]?temps$/.test(g) && /^ ?(?:a la |la |en )?fin\b/.test(f)) continue;
      if (/\b(?:1er|premier|1) set$/.test(g) && /^ ?(?:gagne(?:ra)? )?(?:aussi )?(?:le |du )?match\b/.test(f)) continue;
      coupes.push({ i: m.index, j: m.index + m[0].length, sep: m[0].trim() });
    }
    // « Sinner 1,20 Alcaraz 1,30 Zverev 1,40 », dicté d'une traite : une ligne finit après sa cote.
    var rc = new RegExp('(?:^|[^\\d.+-])(\\d{1,2}\\.\\d{2})(?![\\d.])(?! ?' + MESURE + ')', 'g'), cc = [], nom = o.noms.reperer(L.p, arret, L.t).filter(function (it) { return estCamp(it) || estJoueur(it, L.p); });
    while ((m = rc.exec(L.p))) if (!/(?:\bplus|\bmoins|\bover|\bunder|\bhandicap) ?(?:de )?$/.test(L.p.slice(0, m.index + 1))) cc.push(m.index + m[0].length);
    cc.forEach(function (c, i) {
      var suivante = cc[i + 1], avant = i ? cc[i - 1] : 0;
      if (suivante && nom.some(function (it) { return it.i >= avant && it.j <= c; }) && nom.some(function (it) { return it.i >= c && it.j <= suivante; }) &&
        !coupes.some(function (x) { return x.i >= c && x.i <= suivante && nom.every(function (it) { return it.j <= c || it.i >= x.i; }); })) coupes.push({ i: c, j: c, sep: 'cote' });
    });
    // « Combiné Sinner gagne Alcaraz gagne PSG gagne » : un pari finit après « gagne » quand un autre nom, qui a le sien, le suit.
    var rg = /\b(?:gagne(?:nt|ra|ront)?|vainqueurs?)\b/g, cg = [];
    while ((m = rg.exec(L.p))) cg.push(m.index + m[0].length);
    cg.forEach(function (c, i) {
      var f = i + 1 < cg.length ? cg[i + 1] : L.p.length, apres = nom.filter(function (it) { return it.i >= c && it.i < f && /^ *(?:le |la |les |l')?$/.test(L.p.slice(c, it.i)); })[0];
      if (apres && (i + 1 < cg.length || FORT.test(L.p.slice(apres.j)) || (!estCamp(apres) && SON_PARI.test(L.p.slice(apres.j)))) && nom.some(function (it) { return it.j <= c && it.i >= (i ? cg[i - 1] : 0); }) &&
        !coupes.some(function (x) { return x.i >= c && x.i <= apres.i; })) coupes.push({ i: c, j: c, sep: 'gagne' });
    });
    // « PSG OM 1 Lens Lille 2 » : le signe d'une affiche, puis un autre match et le sien.
    nom.forEach(function (it, n) {
      var av = nom[n - 1], s = /^ ?:? ?(?:1n2?|1x|x2|n2|12|[12nx]) +(?=[a-z])(?:le |la |les |l')?/.exec(L.p.slice(it.j)), c = s ? it.j + s[0].length : 0, a = nom[n + 1], b = nom[n + 2];
      if (!s || !av || !a || !b || a.i !== c || ![av, it, a, b].every(estCamp) || !/^ ?[-\/]? ?$/.test(L.p.slice(av.j, it.i)) || !/^ ?[-\/]? ?$/.test(L.p.slice(a.j, b.i)) || !/^ ?:? ?(?:1n2?|1x|x2|n2|12|[12nx])(?=$|[ ,;:()+&@])/.test(L.p.slice(b.j))) return;
      if (!coupes.some(function (x) { return x.i >= it.j && x.i <= a.i; })) coupes.push({ i: it.j + /^ ?:? ?[12nx]+/.exec(s[0])[0].length, j: a.i, sep: 'gagne' });
    });
    // « Dembélé buteur PSG gagne », « LeBron 25+ Lakers gagnent », « LeBron 25+ Curry 30+ » : un autre nom et son pari, juste après le pari d'un joueur.
    var rj = /\b(?:(buteurs?|passeurs?|marqueurs?|marque(?:nt|ra|ront)?)|points?|pts|rebonds?|passes?|decisives?|essais?|buts?)\b|\d\+(?= )/g;
    while ((m = rj.exec(L.p))) {
      var bout = m.index + m[0].length, voisin = nom.filter(function (it) { return it.i >= bout && /^ +(?:le |la |les |l')?$/.test(L.p.slice(bout, it.i)); })[0], lui = nom.some(function (it) { return it.j <= m.index && !estCamp(it); }) || (/\b(?:plus|moins) de \d+(?:\.\d+)? ?buts?$/.test(L.p.slice(0, bout)) && nom.some(function (it) { return it.j <= m.index; }));
      if (voisin && (estEquipe(voisin) ? /^ *(?:gagne(?:nt|ra|ront)?|vainqueurs?|s'impose(?:nt|ra)?|l'emporte(?:nt|ra)?)\b/.test(L.p.slice(voisin.j)) && (m[1] || lui) : lui && !estCamp(voisin) && SON_PARI.test(L.p.slice(voisin.j)) &&
        // « Points Embiid + points Maxey » : ce mot est à celui qui le suit.
        (m[1] || /^\d/.test(m[0]) || /\d ?\+? ?(?:ou (?:plus|moins) )?(?:passes? |(?:paniers?|tirs?) a )?$/.test(L.p.slice(0, m.index)))) &&
        !coupes.some(function (x) { return x.i >= bout && x.i <= voisin.i; })) coupes.push({ i: bout, j: bout, sep: 'gagne' });
    }
    // « Jokic 25+ points 10+ rebonds » : deux paris du même joueur. Chacun sa cote ailleurs dans la phrase : celui-là reste entier (une seule est la sienne).
    var rs = new RegExp(COMPTEE + '(?= +(?:[+\\/&] +)?(?:' + PALIER + '|\\d{1,2}) ?' + COMPTEE + '\\b)', 'g');
    while (cc.length < 2 && nom.some(basketteur) && (m = rs.exec(L.p))) {
      var la = m.index + m[0].length;
      if (new RegExp('(?:' + PALIER + '|\\b\\d{1,2}) ?' + COMPTEE + '$').test(L.p.slice(0, la)) && !coupes.some(function (x) { return x.i === la; })) coupes.push({ i: la, j: la + /^(?: +[+\/&])?/.exec(L.p.slice(la))[0].length, sep: 'et' });
    }
    // « PSG OM Lens gagnent », « Combiné PSG/OM/Lens » : chacun le sien. Un nombre pair de noms, sans ce verbe : des affiches, peut-être.
    (function () {
      var l = nom.filter(function (it) { return estCamp(it) && !it.flou; }), tous = /\b(?:gagnent|gagneront|vainqueurs|gagnants|victoires)\b/.test(L.p), W = atelier(L.t), k, n, i;
      if (!tous && !combine) return;
      nom.forEach(function (it) { W.vide(it.i, it.j); }); while (coteDe(W)) { /* l'argent n'est pas un pari */ }
      if (marches(W).length) return;
      for (k = 0; k < l.length; k += n) {
        for (n = 1; l[k + n] && /^ *[-\/]? *$/.test(L.p.slice(l[k + n - 1].j, l[k + n].i)) && sportsDe(l[k + n]).some(function (s) { return sportsDe(l[k]).indexOf(s) !== -1; }); n++) { /* le nom suivant */ }
        if (n > 2 && (tous || n % 2)) for (i = 1; i < n; i++) coupes.push({ i: l[k + i - 1].j, j: l[k + i].i, sep: ',' });
      }
    })();
    coupes = nets || coupes.sort(function (x, y) { return x.i - y.i; });
    /** Ce bout, lu seul : un camp, sans adversaire (sauf celui du programme), et un pari entier. « PSG », « Lens 1,50 » : rien n'est dit de lui. */
    function duCamp(b) {
      var q = L.t.slice(b.i, b.j), W = atelier(q), s, long;
      o.noms.reperer(W.p, arret, q).forEach(function (it) { W.vide(it.i, it.j); });
      while (coteDe(W)) { /* le prix n'est pas le pari */ }
      if (!/[a-z0-9]/.test(W.p.replace(A_COTE_DU_PARI, ' '))) return false;
      s = ligne(q, o, {}, {}); long = enToutesLettres(q, s.sport);
      if (long !== q) s = ligne(long, o, {}, {});
      return !!s.nomA && (!s.nomB || !!s.match) && (entiere(s, true) || enLettres(s));
    }
    /** « PSG - OM Dembélé buteur et PSG gagne » : l'affiche, sans les deux points, puis plusieurs paris. i, j : ce bout ; f : la suite. Rend sa longueur, ou 0. */
    function sansPoints(i, j, f) {
      var q = L.p.slice(i, j), l = o.noms.reperer(q, arret, L.t.slice(i, j)).filter(estCamp), r, W;
      function parle(k) { return /[a-z]{3}/.test(L.p.slice(k).replace(/\b(?:cote|mise|avec|pour|sur|euros?|unites?|balles)\b/g, ' ')); }
      if (l.length < 2 || !estAffiche(q.slice(0, l[1].j), l.slice(0, 2)) || !parle(f)) return 0;
      r = q.slice(l[1].j); W = atelier(r);
      // « PSG - OM Dembélé et Barcola buteurs et PSG gagne » : un nom, puis deux morceaux.
      if (/^ *[a-z][a-z .'’-]*$/.test(r) && !MOT_JOUEUR.test(r) && !GAGNE.test(r) && coupes.some(function (x) { return x.i >= f && parle(x.j); })) return l[1].j;
      if (/^ *(?:gagnent|gagneront|marquent|marqueront|vainqueurs|gagnants)\b/.test(r)) return 0;
      return MOT_JOUEUR.test(r) || /\bmarque(?:nt|ront)\b/.test(r) || GAGNE.test(r) || marches(W).length ? l[1].j : 0;
    }
    coupes.concat([{ i: L.p.length, j: L.p.length }]).forEach(function (c) {
      var sep = d ? coupes[out.length - 1 - (out.deux || 0)].sep : '', k = L.p.slice(d, c.i).indexOf(':'), nue = k < 0 ? sansPoints(d, c.i, c.j) : 0;
      if (nue) { out.push({ i: d, j: d + nue, sep: sep }); d += nue; sep = ':'; out.deux = (out.deux || 0) + 1; }
      // « Lyon - Lille : Lacazette et David buteurs » : l'affiche d'un côté, les paris de l'autre.
      if (k > 0 && estAffiche(L.p.slice(d, d + k), o.noms.reperer(L.p.slice(d, d + k), arret, L.t.slice(d, d + k)).filter(estCamp))) {
        out.push({ i: d, j: d + k, sep: sep }); d += k + 1; sep = ':'; out.deux = (out.deux || 0) + 1;
      }
      out.push({ i: d, j: c.i, sep: sep }); d = c.j;
    });
    var lignes = [], tete = null;
    /** Ce qui est dit d'un joueur, en mots : « Haaland carton, Doku carton » est deux fois le même pari. */
    function mots(p) { return p.replace(/[^a-z0-9.+]+/g, ' ').replace(/^ ?(?:le|la|les|un|une|et|a) | $/g, ' ').trim(); }
    /**
     * « PSG, Lens et Lille gagnent », « Sinner, Alcaraz, Zverev » : un combiné, même sans le mot. Trois noms du même sport, ou un verbe au pluriel
     * (pas celui des « Lakers »).
     */
    function liste() {
      var l = out.map(function (b) {
        var q = atelier(L.t.slice(b.i, b.j)), c;
        competition(q, o);                                                                                 // « NBA : Lakers, Celtics et Bulls »
        c = o.noms.reperer(q.p, arret, q.t).filter(estCamp);
        if (c.length !== 1) return null;
        q.vide(c[0].i, c[0].j); coteDe(q);
        return /[a-z0-9]/.test(q.p.replace(/\b(?:les?|la|du|des?|au|a|victoires?|gagne(?:nt|ra|ront)?|vainqueurs?|gagnants?)\b|\b[ld]'/g, ' ')) ? null : c[0];
      }), n = [];
      function neuf(it) { return n.every(function (x) { return !memeNom(x, it); }); }
      if (/\b(?:gagnent|gagneront|vainqueurs|gagnants|victoires)\b/.test(L.p)) {
        l.forEach(function (it) { if (it && neuf(it) && !sportsDe(it).some(function (s) { return /^(?:Basketball|Hockey|Football US|Baseball)$/.test(s); })) n.push(it); });
        if (n.length > 1) return true;
      }
      n = [];
      return l.some(function (it) {
        if (!it || !neuf(it) || (n.length && !sportsDe(it).some(function (s) { return sportsDe(n[0]).indexOf(s) !== -1; }))) n = [];
        if (it) n.push(it);
        return n.length > 2;
      });
    }
    combine = combine || liste();
    /** « Gouiri, Greenwood et Lacazette buteurs » : des joueurs, connus du site ou pas, et un pari au pluriel pour chacun. Marque leurs bouts. */
    (function () {
      var l = out.map(function (b) {
        var q = atelier(L.t.slice(b.i, b.j)), tous = o.noms.reperer(q.p, arret, q.t), it = tous[0], autres;
        if (tous.length > 1 || (it && !estJoueur(it, 'buteurs'))) return null;
        if (it) { initiale(q)(it); q.vide(it.i, it.j); }
        autres = inconnus(q); autres.forEach(initiale(q));
        // « Mason Greenwood » : le prénom est à lui.
        if (autres.length > 1 || (!it && !autres.length) || (it && autres.length && Math.min(Math.abs(autres[0].j - it.i), Math.abs(it.j - autres[0].i)) !== 1)) return null;
        autres.forEach(function (x) { q.vide(x.i, x.j); });
        coteDe(q);
        return { connu: !!it, nu: !/[a-z0-9]/.test(q.p), tous: (/^[^a-z]*(buteurs|passeurs|marquent|marqueront)[^a-z]*$/.exec(q.p) || [])[1] };
      });
      l.forEach(function (x, k) {
        if (!x || !x.tous) return;
        for (var i = k; i > 0 && l[i - 1] && l[i - 1].nu && /^(?:,|et|\+|puis|ainsi que)$/.test(out[i].sep); i--) { /* le nom d'avant */ }
        // « Gouiri et Nadir buteurs » : un seul bout, ligne() les relie. « … marquent », sans un nom connu : des équipes, peut-être.
        if (k - i < 1 || (k - i === 1 && out[k].sep !== ',') || (/^marq/.test(x.tous) && !l.slice(i, k + 1).some(function (y) { return y.connu; }))) return;
        for (; i <= k; i++) out[i].chacun = i < k ? 'nom' : 'pari';
      });
    })();
    out.forEach(function (b) {
      var p = L.p.slice(b.i, b.j), tous = o.noms.reperer(p, arret, L.t.slice(b.i, b.j)), noms = tous.filter(estCamp), js = tous.filter(function (it) { return estJoueur(it, p) && !homonyme(it, tous, p, tete ? sportAffiche(p, tete.sports) : null); });
      var W = atelier(L.t.slice(b.i, b.j)), V;
      noms.forEach(function (it) { W.vide(it.i, it.j); });
      var sig = sansCarton(p).search(SIGNE) > 1, inc = inconnus(W), entier = noms.length > 1 || sig, affiche = estAffiche(p, noms);
      var lui2 = compagnon();
      if (lui2) { js = [lui2]; tous = tous.concat(lui2); inc = []; }
      V = atelier(W.t.replace(AUSSI, ' ')); js.forEach(function (it) { if (noms.indexOf(it) === -1) V.vide(it.i, it.j); });
      // Ce que ce bout parie à lui seul : un joueur et ce qu'il fait, un vainqueur ou un marché ; ou seulement un nom de joueur.
      var Z = atelier(W.t), prix = coteDe(Z), but = inc.length === 1 && !!unBut(Z.p, inc[0]);
      // « LeBron 25+ », sans dire quoi : des points.
      var Y = atelier(V.t), mot; coteDe(Y);
      mot = MOT_JOUEUR.test(p) || /\bmarque(?:nt|ront)\b/.test(p) || UN_DOUBLE.test(Y.p) || (js.length === 1 && basketteur(js[0]) && PALIER_SEUL.test(Y.p));
      var fait = (mot && js.length > 0) || (FORT.test(p) && inc.length > 0) || but || b.chacun === 'pari';
      var gagne = [GAGNE, BAT, A_BATTU, PERD].some(function (r) { return r.test(V.p); }), lui = gagne && ![BAT, A_BATTU, PERD].some(function (r) { return r.test(V.p); });
      var mk = marches(V), choisi = gagne || mk.length > 0 || !!mk.mi;
      // « …, PSG gagne », « …, Lens ou nul », « …, Alcaraz 1,30 » : un camp et son pari, complet à lui seul.
      var plein = !js.length && !sig && noms.length + inc.length === 1 && (lui || (noms.length === 1 && /^[ :]*[12nx][ ,;.]*$/.test(Z.p.slice(noms[0].j)) && !/[a-z0-9]/.test(Z.p.slice(0, noms[0].i).replace(/\b(?:les?|la)\b|\bl'/g, ' '))) || mk.some(function (k) { return /^(?:dc|dnb|ligne|set1|unset|zeroset|ensets|score)$/.test(k.k); }) || (!!prix && noms.length === 1 && !/[a-z0-9]/.test(Z.p.replace(/\b(?:les?|la)\b|\bl'/g, ' '))));
      var seul = b.chacun === 'nom' || (!fait && !choisi && !mot && js.length === 1 && tous.length === 1 && !noms.length && !inconnus(V).length);
      /** « Embiid 25+ points, Grimes 20+ points », « Haaland plus de 1,5 buts et Doku plus de 1,5 buts » : le site ne connaît pas le deuxième. C'est un
       *  joueur aussi, du même sport : il a son pari à lui, du même genre que celui d'avant. */
      function compagnon() {
        var av = lignes[lignes.length - 1], eux = inc.filter(function (x) { return !/^(?:hits?|yards?|runs?|arrets?|plaquages?)$/.test(M.plat(x.t)); }), it = eux[0], X = atelier(W.t), sport, dit, m;
        if (!av || tous.length || eux.length !== 1 || av.js.length > 1 || (av.noms.length && !(tete && av.entete === tete && av.js.length)) || !(av.fini || av.seul || av.compte) || FORT.test(p)) return null;
        sport = av.js.length ? sportsJoueur(av.js[0])[0] : av.stat ? 'Basketball' : null;
        initiale(X)(it); X.vide(it.i, it.j); coteDe(X);
        dit = X.p.replace(/\b(?:pour|de|par) *$/, '');                                                     // « plus de 20,5 points pour Grimes »
        if (!sport || !((av.nu && av.nu === mots(dit)) || (sport === 'Basketball' ? STAT.test(dit) || (av.js.length && PALIER_SEUL.test(dit)) :
          (m = SON_COMPTE.exec(dit)) && (av.seul || new RegExp('\\b' + (/^po?i?n?ts?$/.test(m[1]) ? '(?:point|pt)' : m[1]) + 's?\\b').test(L.p.slice(av.i, av.j)))))) return null;
        it = { i: it.i, j: it.j, t: L.t.slice(b.i + it.i, b.i + it.j) };
        it.l = [{ x: { nom: capitales(it.t), sport: sport, genre: 'joueur', rang: 3, dit: it.t }, poids: 3 }];
        return it;
      }
      var der = lignes[lignes.length - 1], deja = der && noms.length && noms.every(function (it) { return der.noms.some(function (x) { return memeNom(x, it); }); });
      // « Dembélé buteur, Paris contre Marseille » : le match du même pari.
      if (der && (der.joueur || der.inconnu) && !der.noms.length && noms.length && matchNu(der.prix ? W : Z)) deja = true;
      // « PSG gagne, 10 € à 1,85 contre Lyon » : l'adversaire du même pari, dit après l'argent.
      var face = der && der.noms.length < 2 && !js.length && noms.length < 2 && !choisi && !mot && OPPOSE.test(p);
      // « PSG gagne et plus de 2,5 buts contre l'OM » : un seul match, l'adversaire dit au bout.
      if (der && b.sep !== 'cote' && der.noms.length === 1 && noms.length === 1 && !deja && !js.length && !inc.length && !gagne && mk.length && der.fini && new RegExp('^\\D*[\\d.]*[^,]*\\b' + CONTRE + ' (?:le |la |les |l\')?$').test(p.slice(0, noms[0].i)) &&
        sportsDe(noms[0]).some(function (x) { return sportsDe(der.noms[0]).indexOf(x) !== -1; })) face = true;
      var redit = der && js.length && js.every(function (it) { return der.js.some(function (x) { return memeNom(x, it); }); });
      // « Paris et Lyon marquent » : les deux équipes d'un même match.
      if (der && b.sep === 'et' && !der.fini && !js.length && noms.length === 1 && der.noms.length === 1 && !deja && /\bmarque(?:nt|ront)\b/.test(p) &&
        sportsDe(noms[0]).some(function (x) { return !N.individuel(x) && sportsDe(der.noms[0]).indexOf(x) !== -1; })) {
        der.deux = ' contre ' + L.t.slice(b.i, b.j).replace(/marque(?:nt|ront)/i, ', les deux équipes marquent'); der.a = der.j; der.b = der.j = b.j; der.noms = der.noms.concat(noms); der.fini = true;
        return;
      }
      // Un pari entier après un pari entier. Sous une affiche, le match lui-même aussi : « …, Lyon gagne », « …, plus de 2,5 buts ».
      var suite = !der || !der.qui ? false : fait ? der.fini || b.sep === 'cote' || (der.seul && !redit) : seul ? (der.fini || der.seul) && !redit :
        !!tete && !!der.fait && !js.length && !inc.length && (noms.length ? choisi && noms.every(function (it) { return tete.noms.some(function (x) { return memeNom(x, it); }); }) :
          mk.some(function (k) { return k.k === 'btts' || (k.k === 'total' && (k.line > 99 || /^(?:buts?|goals?)$/.test(k.u))); }));
      if (lui2) suite = true;
      // « Dembélé buteur, PSG gagne », « PSG gagne 1,50, Lens gagne 1,80 » : le pari d'avant est complet, celui-ci aussi.
      // « Sinner gagne le 1er set, Ruud gagne le match » : un seul pari, chacun son gagnant.
      var chacunLeSien = !!der && /\b(?:1er|premier|1) set\b/.test(L.p.slice(der.i, der.j)) && /\ble match\b/.test(p);
      // « PSG - OM : PSG marque et OM marque », « Sinner - Ruud : Sinner gagne, Ruud gagne un set » : sous la même affiche, chaque camp a le sien. « Sinner gagne le
      // 1er set et Ruud gagne », « PSG mène à la mi-temps et OM gagne » : un seul pari, sur les deux.
      var sien = tete && noms.length === 1 && !js.length && !inc.length && (!sig || (PERD.test(p) && !NEUTRE.test(p) && !BAT.test(p) && !/ - /.test(p))) && (choisi || plein || /[a-z]{3}/.test(Z.p)) && tete.noms.some(function (x) { return memeNom(x, noms[0]); }) ? { it: noms[0], i: b.i, j: b.j, plein: plein } : null;
      if (sien && der && der.sien && !suite && !face && !chacunLeSien && /^(?:[,;]|et|puis)$/.test(b.sep) && !memeNom(der.sien.it, sien.it) && !(/\b(?:(?:1er|premier|1) set|mi[- ]?temps|pause)\b/.test(L.p.slice(der.sien.i, der.sien.j)) && lui && !mk.length) && (plein || duCamp(b)) && (der.sien.plein || duCamp(der.sien))) suite = true;
      var complet = !!der && plein && (der.fini || der.plein) && (!deja || (der.joueur && der.fini && lui)) && !chacunLeSien;
      // « PSG marque, Lens marque », « Sinner plus de 8,5 aces, Alcaraz plus de 8,5 aces » : deux camps et ce que fait chacun, deux paris entiers.
      if (der && !complet && !suite && !face && !chacunLeSien && /^[,;]$/.test(b.sep) && noms.length === 1 && der.noms.length === 1 && !js.length && !der.js.length && !inc.length && !der.inconnu && !sig && !deja && duCamp(b) && duCamp(der)) {
        complet = true;
      }
      // « PSG - OM : PSG gagne, OM marque » : toujours cette affiche.
      if (sien && (b.sep === 'net' || (complet && der.entete === tete))) suite = true;
      // « Jokic 25+ points et 10+ rebonds » : deux paris, sur le même joueur.
      var encore = !!der && !!der.stat && !tous.length && !inc.length && !sig && STAT.test(Y.p) && (cc.length < 2 || (!!prix && !!der.prix));
      if (encore) suite = true;
      // « PSG gagne, Dembélé buteur, plus de 2,5 buts » : ceux du match du PSG, la seule équipe dite.
      var leur = !!der && !tete && (!!der.fait || b.sep === 'net') && !tous.length && !inc.length && !sig && !gagne && mk.length === 1 && mk.some(function (k) { return b.sep === 'net' ? deMatch(k, '') : k.k === 'btts' || (k.k === 'total' && /^(?:buts?|goals?)$/.test(k.u)); }) ? lignes.filter(function (x) { return x.noms.length > 0; }) : [];
      leur = (leur.length === 1 || (b.sep === 'net' && leur.length === 2 && leur[1].noms.length === 1 && adversaires([leur[0].noms[0], leur[1].noms[0]], o.matchs))) && leur[0].noms.length === 1 && leur[0].dit &&
        ((b.sep === 'net' && sportsDe(leur[0].noms[0])[0] === 'Tennis') || (estEquipe(leur[0].noms[0]) && sportsDe(leur[0].noms[0]).indexOf('Football') !== -1)) ? leur[0] : null;
      if (leur || (b.sep === 'net' && tete && !tous.length && !inc.length)) suite = true;
      var lui1 = js.length === 1 && basketteur(js[0]) ? js[0] : !tous.length && inc.length === 1 ? inc[0] : null, sonNom = '';
      var compte = js.length === 1 && !noms.length && SON_COMPTE.test(Y.p), nuDe = js.length === 1 && !noms.length ? mots(Y.p) : '';
      if (lui1) { Y.vide(lui1.i, lui1.j); if (STAT.test(Y.p) || (js.length && PALIER_SEUL.test(Y.p))) sonNom = L.t.slice(b.i + lui1.i, b.i + lui1.j); }
      var neuf = !der || b.sep === 'net' ? true : !der.qui || face ? false : suite || complet ? true : deja || b.sep === ':' ? false : b.sep === ',' ? entier || (combine && noms.length > 0) : entier || noms.length > 0 || (combine && inc.length > 0);
      var rien = !tous.length && !choisi && !mot && !inc.length, qui = noms.length > 0 || sig || inc.length > 0 || !!lui2;
      if (neuf) {
        if (!suite) tete = null;
        if (encore) js = der.js;
        if (encore || leur) qui = true;
        lignes.push(der = { dit: noms.length === 1 ? L.t.slice(b.i + noms[0].i, b.i + noms[0].j) : '', du: leur ? lignes.indexOf(leur) : null, reprend: encore ? der.stat : leur ? leur.dit : '', stat: encore ? der.stat : sonNom, entete: suite ? tete : null, chacun: !!b.chacun, i: b.i, j: b.j, avec: b.sep === 'avec' || (b.sep === 'et' && !!der && der.avec && !noms.length), tete: suite && tete && (!js.length || sportsJoueur(js[0]).some(tete.va)) ? tete.t + ' : ' : '',
          noms: noms, js: js, joueur: tous.length > noms.length || FORT.test(p), inconnu: but || (inc.length > 0 && mk.length > 0), qui: qui, fini: fait || encore || choisi, plein: plein, prix: prix, fait: fait || encore ? b : null, seul: seul, nue: affiche, sien: sien, compte: compte || !!nuDe, nu: nuDe, lui: lui2 && lui2.l[0].x });
      } else {
        // « Mbappé, buteur » : le joueur d'abord, son pari ensuite.
        var acte = fait || (mot && der.js.length > 0);
        if (!rien) der.seul = seul && (der.nue || !der.qui);
        der.nue = der.nue && rien || (!der.qui && affiche);
        der.plein = der.plein || plein; der.prix = der.prix || prix;
        der.sien = sien || (rien ? der.sien : null);
        der.j = b.j; der.noms = der.noms.concat(noms); der.js = der.js.concat(js); der.qui = der.qui || qui; der.fini = der.fini || acte || choisi;
        if (acte) { der.fait = b; der.seul = false; }
        der.stat = sonNom && der.js.length < 2 ? sonNom : '';
      }
      if (affiche) {
        var sa = sportsDe(noms[0]), sb = sportsDe(noms[1]);
        tete = { t: L.t.slice(b.i + noms[0].i, b.i + noms[1].j), noms: noms, sports: sa.filter(function (x) { return sb.indexOf(x) !== -1; }) };
        /** Ce sport peut-il être celui de l'affiche ? « Monaco - Paris » : au basket aussi. */
        tete.va = function (s) { return noms.every(function (it) { return joue({ l: it.l, t: L.t.slice(b.i + it.i, b.i + it.j) }, s); }); };
        der.entete = tete;
      }
    });
    /** Le pari du joueur d'à côté (le premier dans ce sens qui en a un), sans son nom ni sa cote. */
    function modele(k, pas) {
      var n = k + pas, x, W;
      while (lignes[n] && lignes[n].seul) n += pas;
      x = lignes[n];
      if (!x || !x.fait || (x.js.length && lignes[k].js.length && !x.js.some(function (it) { return sportsJoueur(it).some(function (s) { return sportsJoueur(lignes[k].js[0]).indexOf(s) !== -1; }); }))) return '';
      W = atelier(L.t.slice(x.fait.i, x.fait.j));
      o.noms.reperer(W.p, arret, W.t).forEach(function (it) { if (estJoueur(it, W.p)) { initiale(W)(it); W.vide(it.i, it.j); } });
      if (!x.js.length || x.chacun || x.lui) inconnus(W).forEach(function (it) { initiale(W)(it); W.vide(it.i, it.j); });
      while (coteDe(W)) { /* sa cote reste la sienne */ }
      return W.t.trim();
    }
    /** Le sport que cette ligne dit sans hésiter : celui de son joueur, ou le seul de ses camps. */
    function net(l) {
      var s = (l.js.length ? sportsJoueur(l.js[0]) : l.noms.length ? sportsDe(l.noms[0]) : []).filter(function (x, i, a) { return !N.individuel(x) && a.indexOf(x) === i; });
      return s.length === 1 ? s[0] : null;
    }
    /** « Toulouse - Lyon : Dupont essai et Toulouse gagne » : du rugby pour les deux paris. */
    function sur(l, k) {
      var freres = l.entete ? lignes.filter(function (x) { return x !== l && x.entete === l.entete; }) : lignes.slice(0, k).reverse().concat(lignes.slice(k + 1));
      return freres.map(net).filter(function (s) { return !!s && (!l.entete || l.entete.va(s)); })[0] || null;
    }
    var proche = null;
    return lignes.map(function (l, k) {
      var t = l.tete + (l.deux ? L.t.slice(l.i, l.a) + l.deux + L.t.slice(l.b, l.j) : L.t.slice(l.i, l.j)), n;
      // « Mbappé et Haaland buteurs », « Mbappé buteur et Haaland » : le même pari pour chacun.
      if (l.seul) t = t.replace(AUSSI, ' ') + ' ' + (modele(k, 1) || modele(k, -1));
      if (l.reprend) t = l.tete + l.reprend + ' ' + L.t.slice(l.i, l.j);
      if (l.chacun) t = t.replace(/\bmarquent\b/i, 'marque').replace(/\bmarqueront\b/i, 'marquera').replace(/\b(buteur|passeur)s\b/i, '$1');
      n = { t: t, lui: l.lui, sur: sur(l, k), proche: l.tete ? tete && tete.sports[0] : proche, avec: l.avec, du: l.du, nu: l.du == null && l.noms.concat(l.js).length > 0 && ((!l.tete && SANS_NOM.test(L.p.slice(l.i, l.j))) || /^ *(?:[-\/]|contre\b|vs?\b) *[a-z]/.test(L.p.slice(l.i, l.j))) };
      l.noms.concat(l.js).forEach(function (it) { var x = sportsDe(it).filter(function (s) { return !N.individuel(s); })[0]; if (x) proche = x; });
      return n;
    });
  }
  /** « Q1 », « 2e QT », « H1 », « P3 » : un morceau du match, dans les sports qui en ont un. Au tennis, « Q1 » est un tour. */
  function enToutesLettres(t, sport) {
    var I = SP.info(sport || ''), n = ['', '1re', '2e', '3e', '4e'];
    if (!sport || N.individuel(sport) || I.kind === 'sets' || I.kind === 'duel') return t;
    function mot(rx, nom) { t = t.replace(new RegExp('(^|[ ,;:(/-])(?:' + rx + ')(?=$|[ ,;:)/-])', 'g'), function (m, a, x, y) { var k = +(x || y); return a + (k === 1 && nom === 'quart-temps' ? '1er' : n[k]) + ' ' + nom; }); }
    if (I.kind === 'points') mot('(?:QT|Q) ?([1-4])|([1-4])(?:er|e|eme|ème)? ?QT', 'quart-temps');
    if (I.ot) mot('P([1-3])|([1-3])P', 'période');
    mot('(?:MT|H) ?([12])|([12])(?:re|ere|ère|e|eme|ème)? ?(?:MT|H)', 'mi-temps');
    // « MT », « HT » sans numéro : à la mi-temps ; « MT/FT » : mi-temps et fin de match. Melsungen (handball) s'écrit aussi « MT Melsungen ».
    return t.replace(/(^|[ ,;:(/-])(?:MT|HT) ?(?:\/|-|et|puis) ?(?:FT|FM|FDM|[Ff]in(?: (?:de|du) match)?)(?=$|[ ,;:)])/g, '$1mi-temps / fin de match')
      .replace(/(^|[ ,;:(/-])(?:(?:à|a|en) (?:la )?)?(?:MT|HT)(?=$|[ ,;:)])(?! ?Melsungen)/g, '$1à la mi-temps');
  }
  /** « 1H », « 2H », collé et en majuscule : une mi-temps. « Demain 1H », « à 2H », « 1H30 » : une heure. */
  function moities(t) {
    return t.replace(/(^|[^\dA-Za-zÀ-ÿ.,+-])([12])H(?=$|[\s,;:)/-])(?!\s?\d{2}(?!\d|[.,]\d))/g, function (m, a, n, i, s) {
      return /(?:^|[^a-zà-ÿ])(?:à|a|vers|d[eè]s|de|demain|hier|soir|matin|midi|nuit|auj|aujourd.hui|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|\d\/\d+)[\s,]*$/i.test(s.slice(0, i) + a) ? m : a + (n === '1' ? '1re' : '2e') + ' mi-temps';
    });
  }
  /** Les sports où ce nom est celui d'un joueur de club. */
  function sportsJoueur(it) { return it.l.filter(function (e) { return e.x.genre === 'joueur' && e.poids > 1; }).map(function (e) { return e.x.sport; }); }
  var OPPOSE = /^(?:[^a-z]|\ba\b)*(?:contre|vs|versus|face a(?:ux?)?)\b/;
  var AUSSI = /(?:^|\s)(?:aussi|[ée]galement)(?=[\s,;.]|$)/gi;

  /**
   * Lit un pari. o : {noms (BK.Noms.index), matchs: [{sport, a, b, start, day,
   * done, passe? (déjà joué, js/passes.js), comp, mu?, ev?}], comps: [{nom, sport, rx}], livres, tags, unite,
   * bankroll, auj, now, sport (celui de la dernière saisie), impose (réponses
   * de l'écran, par bout de phrase : [{avant, ajout, sport, choix}])}.
   * Rend null si la phrase ne dit rien, sinon {lignes: [{sport, nomA, nomB, mk
   * | texte, odds, comp, match?, deduit, incertain}], mise, unites, livre,
   * cote (totale), freebet, live, boost, jour, statut, tags…, manque: [...]}.
   */
  function lire(texte, o) {
    try { return sansCrier(texte, lireEn(texte, o), o.noms); } finally { if (o.noms.cadre) o.noms.cadre(); }
  }
  /** « EMBIID 25+ POINTS, GRIMES 20+ POINTS » : un nom que le site ne connaît pas s'écrit « Grimes », comme les autres fois. Pas un sigle (« BDS », « ASPTT »),
   *  ni un nom que l'abonné a déjà écrit en capitales. */
  function sansCrier(texte, r, noms) {
    function net(n) {
      if (!n || n !== n.toUpperCase() || !/[A-ZÀ-Þ]{4}/.test(n) || N.connus(n).length || (noms.ecrit && noms.ecrit(n))) return n;
      return n.split(' ').map(function (m) { var p = M.plat(m); return !/[aeiouy]/.test(p) || (p.length < 6 && /[^aeiouy.'-]{4}/.test(p)) ? m : capitales(m.toLowerCase()); }).join(' ');
    }
    if (r && r.lignes && String(texte) === String(texte).toUpperCase()) r.lignes.forEach(function (s) {
      if (!s.match) { s.nomA = net(s.nomA); s.nomB = net(s.nomB); }
      if (s.mk && s.mk.player && !M.duo(s.mk)) s.mk.player = net(s.mk.player);
    });
    return r;
  }
  /**
   * « PSG gagne - 1,85 - 10 € », « PSG - OM / 1 / 1,85 » : un tiret ou une barre, puis la cote. Un handicap se colle à son signe (« PSG -1,5 ») et n'a pas de
   * centièmes, sauf « 1,25 » et « 1,75 » : « PSG - 1,25 - 1,85 » en est un, la cote vient après ; « PSG - 1,75 - 10 € » est une cote.
   */
  function tiretCote(t) {
    var ligne = -1;                                                        // là où finit un handicap : ce qui suit peut être sa cote
    return t.replace(/ ?[-–\/|] (?=(\d{1,3}[.,]\d{1,2})(?!\d|[.,]\d)(.*))/g, function (m, n, suite, i, s) {
      var av = M.plat(s.slice(0, i)), c = n.split(/[.,]/)[1], apres = M.plat(suite);
      if (!/^ /.test(m) || !av || i !== ligne && /(?:^|[ @])\d{1,3}[.,]\d\d ?$/.test(av.replace(/(\b(?:plus|moins) de |\b(?:over|under|ligne|handicap) )\d+[.,]\d+ ?$/, '$1')) || /\b(?:plus|moins) de ?$|\b(?:over|under|handicap|ligne|cotes?)(?: de| :)? ?$|[:@(,;+-] ?$/.test(av) || MESURE_APRES.test(apres)) return m;
      if (+n.replace(',', '.') < 1.01) { ligne = i + m.length + n.length; return m; }
      if (i !== ligne && (/^[05]$/.test(c) || (/^[27]5$/.test(c) && !APRES_PARI.test(av) && (/\b(?:handicap|hcp|asiat)/.test(av) || /^[ ,;:\/|@()–-]*(?:cotes? ?)?\d{1,3}[.,]\d{1,2}(?!\d|[.,]\d)(?! ?(?:€|euro|balle|u\b))/.test(apres))))) {
        ligne = i + m.length + n.length;
        return m;
      }
      return ' @ ';
    });
  }
  /**
   * « Sinner gagne en 2 sets et Alcaraz aussi », « PSG perd, pareil pour Lens », « PSG - OM btts et Lens - Lille aussi », « PSG ne perd pas ainsi que Lens » :
   * ce qui est dit du premier est redit après le nom du second. L'adversaire, la cote et la mise du premier restent les siens.
   */
  var PAREIL = '\\b(?:(?:aussi|egalement|non plus|pareil(?:lement)?|idem|de meme|(?:la )?meme chose|(?:le )?meme pari)(?! (?:que|de|du|des)\\b)|ainsi que|tout comme)\\b';
  // « Embiid 25+ points et Grimes aussi » : un nom que le site ne connaît pas, pas un mot de tous les jours.
  var NEUF = /(?:[,;]|\b(?:et|mais|puis)\b) *((?:[a-z][a-z.'-]* ){0,2}[a-z][a-z.'-]{2,}) *$/, PRONOM = /^(?:lui|elles?|eux|moi|toi|nous|vous|autres?|l'autre|celui|celle|ceux|celles|ici|la-bas|partout|toujours|jamais|encore|surement|ca|cela|c'est|demain|hier|ensuite|apres|derriere)$/;
  function redit(t, noms) {
    var d = 0, tour = 0, p = M.plat(t), rx = new RegExp(PAREIL, 'g'), m;
    for (; tour < 9 && (rx.lastIndex = d, m = rx.exec(p)); tour++) { d = m.index + m[0].length; une(m.index, d, /^(?:ainsi|tout)/.test(m[0])); p = M.plat(t); }
    return t;
    function face(a, b) { return !!a && !!b && /^ ?(?:[-–\/]|contre|vs?\.?|versus|face a(?:ux?)?) ?(?:les? |la |l')?$/.test(p.slice(a.j, b.i)); }
    function une(i, j, lie) {
      var l = noms.reperer(p, arret, t).filter(function (it) { return it.l.length > 0; }), eux = [], a, b, y, z, k, n, dit, x = null, fin, suite, lien = /(?:[,;.\/+&]|\b(?:et|mais|puis)\b| [-–])[ ,;]*(?:et |mais |puis )?(?:les? |la |l')?$/;
      // « Alcaraz aussi », « Lens - Lille aussi ».
      for (k = l.length - 1; k >= 0 && !(l[k].j <= i && !/\S/.test(p.slice(l[k].j, i))); k--) { /* celui d'avant */ }
      if (k < 0 && !lie && (n = NEUF.exec(p.slice(0, i))) && !n[1].split(' ').some(function (m) { return arret(m) || PRONOM.test(m); })) {
        a = n.index + n[0].indexOf(n[1], 1); b = { i: a, j: a + n[1].length, l: [], neuf: true };
        for (k = 0; k < l.length && l[k].i < a; k++) { /* à sa place */ }
        if (k && l[k - 1].j <= a && (!estCamp(l[k - 1]) || /^(?:Tennis|MMA)$/.test(l[k - 1].l[0].x.sport))) l.splice(k, 0, b); else k = -1;
      }
      if (k >= 0 && !lie) { b = l[k]; if (face(l[k - 1], b)) k--; a = l[k]; x = lien.exec(p.slice(0, a.i)); fin = j; }
      else {
        // « Pareil pour Alcaraz », « ainsi que Lens » : rien d'autre n'est dit de lui.
        for (k = 0; k < l.length && !(l[k].i >= j && /^ *(?:pour |avec |sur |chez |dans |a |aux? )?(?:les? |la |l')?$/.test(p.slice(j, l[k].i))); k++) { /* le suivant */ }
        if (!(a = l[k])) return;
        b = face(a, l[k + 1]) ? l[k + 1] : a; fin = b.j;
        suite = atelier(t.slice(fin, fin + (p.slice(fin) + ',').search(/[,;]|\b(?:et|puis|mais)\b/)));
        if (GAGNE.test(suite.p) || PERD.test(suite.p) || MOT_JOUEUR.test(suite.p) || /\bnul\b/.test(suite.p) || marches(suite).length) return;
        x = lie ? { index: i } : lien.exec(p.slice(0, i));
      }
      if (!x) return;
      eux.push([a, b]); k = l.indexOf(a) - 1;
      // « Sinner gagne en 2 sets, Alcaraz et Zverev aussi » : Alcaraz n'a rien à lui non plus.
      while ((z = l[k]) && !/\S/.test(p.slice(z.j, x.index)) && (n = lien.exec(p.slice(0, z.i)))) { eux.unshift([z, z]); x = n; k--; }
      if (!(z = l[k])) return;
      y = l[k - 1]; dit = t.slice(z.j, x.index);
      if (face(y, z) && !/^ ?(?:contre|vs|face)/.test(p.slice(y.j, z.i))) { if (a === b) return; }
      else if (a !== b && !face(y, z)) return;
      else if (a === b && y && (n = /^(.*?) *\b(?:contre|face a(?:ux?)?|devant) ?(?:les? |la |l')?$/.exec(p.slice(y.j, z.i)))) { dit = t.slice(y.j, y.j + n[1].length) + dit; z = y; }
      else if (a === b && y && /^ *(?:va battre|bat(?:s|tra|tent|tront)?|domine(?:ra)?|elimine(?:ra)?|ecrase(?:ra)?|a battu) (?:les? |la |l')?$/.test(p.slice(y.j, z.i))) { dit = ' gagne' + dit; z = y; }
      // Sa cote et sa mise ne sont qu'à lui.
      n = M.plat(dit).search(/ ?(?:[-–\/|@(]|\ba|\bcotes?(?: a| de)?)? *\d{1,3}[.,]\d{2}(?![\d.,])(?! ?(?:buts?|sets?|jeux|points?|corners?|cartons?))| ?(?:\bpour |\bavec |[-–\/|] )?\d+(?:[.,]\d+)? ?(?:€|euros?|balles?|unites?|u\b)/);
      if (n >= 0) dit = dit.slice(0, n);
      dit = dit.replace(/[\s,;]+$/, '');
      if (!/[a-z0-9]/.test(M.plat(dit)) || (!a.neuf && estCamp(z) !== estCamp(a))) return;
      if (!/^\s/.test(dit)) dit = ' ' + dit;
      n = t.slice(0, x.index) + eux.map(function (e) { return (lie || !/^ ?,/.test(p.slice(x.index)) ? ' et ' : ', ') + t.slice(e[0].i, e[1].j) + dit; }).join('');
      d = n.length; t = n + t.slice(fin);
    }
  }
  function lireEn(texte, o) {
    // « PSG gagne - 1,5 - 10 € » : entre deux tirets, après un pari, c'est la cote.
    var t = tiretCote(propre(redit(moities(String(texte || '')), o.noms).replace(/ [-–—] (?=\d{1,2}[.,]5 [-–—] \d)(?!\d{1,2}[.,]5 [-–—] \d{1,3}[.,]\d{1,2}(?!\d|[.,]\d)(?! ?(?:€|euro|balle|u\b)))/g, function (m, i, s) { return APRES_PARI.test(M.plat(s.slice(0, i))) ? ' @ ' : m; })));
    if (!t) return null;
    t = habitants(t, o.noms);
    // « Sinner gagne le 1er set et Ruud le 2e » : le 2e set.
    t = t.replace(/((?:^|[^a-zà-ÿ0-9])(?:1er|1re|1[eè]re|premi[eè]re?) (set|mi[- ]?temps|quart[- ]?temps|p[eé]riode|manche)(?![a-zà-ÿ])[^;.]{0,45}? (?:le|la) (?:2e|2[eè]me|2nde?|deuxi[eè]me|seconde?))(?= *(?:$|[,;.)+]|et |@|[àa] ?\d|\d))/i, '$1 $2');
    // « PSG gagne ou OM gagne » : l'un ou l'autre.
    t = t.replace(/ gagne(?:ra)?( ou ([^,;:.]{2,30}?) gagne(?:ra)?)(?![a-zà-ÿ'-])/gi, function (m, suite, nom) { return /(?:^|\s)(?:et|ou|nul|match|avec|plus|moins|le match|[ée]galit[ée])(?:\s|$)/i.test(nom) ? m : suite; });
    t = accorde(deQui(t, o.noms), o.noms);
    var L = atelier(t), d = commun(L, o), dite = d.mise != null || d.unites != null || d.part != null;
    // « Sinner bat Ruud 10 € 4 » : la mise est dite, le nombre entier qui reste est la cote. Seul, « 2 » peut être le signe du 1N2.
    if (dite && !d.cote && !/\d\.\d/.test(L.p)) {
      var fin = L.prend(/(?:^|[ ,;:])([1-9]\d?)(?=[ ,;.]*$|[,;]| {2,})/, function (m) {
        // « cote 3 », « à 3 » : coteDe() la lit, avec le mot qui la précède.
        if (/(?:\bcotes?(?: est)?(?: de| a| :|:)?|@|(?:^|[^a-z0-9])a) *$/.test(L.p.slice(0, m.index + 1))) return false;
        return +m[1] > 1 && +m[1] <= 50 && !/(?:\b(?:le|du|plus|moins|de|en|sets?|jeux?|rounds?|top|maps?|quart|total|over|under|handicap|ligne|numero|journee|j)|[+#-]|\d) ?$/.test(L.p.slice(0, m.index + 1)) &&
          (+m[1] > 2 || GAGNE.test(L.p) || BAT.test(L.p) || FORT.test(L.p) || /\b(?:plus|moins|over|under|les deux|btts|score|nul)\b/.test(L.p));
      });
      if (fin) d.cote = +fin[1];
    }
    // « Sinner et Alcaraz gagnent le 1er set » : le 1er set pour chacun ; « Ruud gagne plus de 8,5 jeux » : les jeux de Ruud.
    var pour = jeuxDe(accorde(L.t, o.noms, true, o.matchs));
    if (pour !== L.t) L = atelier(pour);
    if (o.noms.cadre) o.noms.cadre(L.p, arret, L.t);
    // « Plus de 2,5 buts dans chaque match : PSG - OM, Lens - Lille » : pourTous() s'en charge.
    if (o.noms.reperer(L.p, arret, L.t).filter(estCamp).length > 3) L.prend(/ ?\b(?:(?:dans|pour|sur|a) (?:chaque|chacun de ces|(?:tous )?(?:les|ces)(?: (?:deux|trois|quatre|cinq|[2-9]))?) (?:matchs?|rencontres?|affiches?)|(?:dans|pour|sur) (?:chacun(?:e)?|les (?:deux|trois|quatre|cinq|[2-9]))(?= *(?:$|[,;:.])))/);
    // « PSG gagne / Lyon gagne », « PSG - OM 1 | Lens - Lille 2 » : une barre ou un tiret entre deux paris, comme une virgule.
    var barre = barres(L, o, d);
    if (barre !== L.t) { L = atelier(barre); if (o.noms.cadre) o.noms.cadre(L.p, arret, L.t); }
    // « PSG gagne, OM perd » l'un contre l'autre : un seul pari, dit deux fois (le tri juste au-dessus).
    /** « Plus de 2,5 buts PSG - OM et Lens - Lille », « PSG - OM, Lens - Lille : les deux marquent » : dit une fois, avant ou après tous les matchs, il vaut pour chacun. */
    function pourTous(l) {
      var dit = l.filter(function (s) { return !s.deduit; }), s = dit[0], k = l.indexOf(s), t, noms, W;
      function duMatch(mk) { return !!mk && JSON.stringify(M.flip(mk)) === JSON.stringify(mk); }
      if (l.length < 2 || dit.length !== 1 || s.joueur || !(s.mks ? s.mks.every(duMatch) : duMatch(s.mk)) || (k && k !== l.length - 1)) return;
      t = bouts[s.bout]; noms = o.noms.reperer(M.plat(t.t), arret, t.t).filter(estCamp);
      if (noms.length !== 2) return;
      // « Btts PSG - OM 1,70 et Lens - Lille » : sa cote, dite après les noms, ferme le premier pari, sauf si chacun a la sienne.
      var ferme = !!s.odds && /\d/.test(t.t.slice(noms[1].j));
      if (!l.every(function (x) { return !!x.nomA && !!x.nomB && x.sport === s.sport && (x === s || (!x.reste.length && (k ? !x.odds : !ferme || !!x.odds))); })) return;
      W = atelier(k ? t.t.slice(noms[1].j) : t.t.slice(0, noms[0].i));
      if (marches(W).length) l.forEach(function (x) { if (x !== s) { x.mk = s.mk; x.mks = s.mks; x.deduit = false; x.incertain = s.incertain; } });
    }
    /** Les lignes de ce découpage. reponses : ce que l'écran a demandé (les mots qui manquaient, le sport, le camp), par bout. */
    function lues(bouts, reponses) {
      var lignes = [];
      bouts.forEach(function (b, i) {
        var x = (reponses || [])[i] || {};
        if (b.lui) x = Object.assign({}, x, { lui: b.lui });
        if (o.noms.cadre) [x.avant, x.ajout].forEach(function (r) { if (r) { r = propre(r); o.noms.cadre(M.plat(r), arret, r, true); } });
        var dit = (x.avant ? propre(x.avant) + ' ' : '') + b.t + (x.ajout ? ' ' + propre(x.ajout) : ''), s = ligne(dit, o, d, x, b.proche, b.sur), long = enToutesLettres(dit, s.sport);
        if (long !== dit) s = ligne(long, o, d, x, b.proche, b.sur);
        s.bout = i; lignes.push(s);
        // « PSG gagne, Dembélé buteur, plus de 2,5 buts » : le match du PSG, le même jusqu'à son adversaire.
        var du = b.du != null && lignes[b.du];
        if (du && !x.k) ['nomA', 'nomB', 'match', 'comp', 'envers', 'sport'].forEach(function (k) { s[k] = du[k]; });
        // « PSG gagne contre l'OM avec Dembélé buteur » : le même match, sauf réponse contraire.
        var av = b.avec && lignes[lignes.length - 2];
        if (av && s.joueur && !s.match && !s.nomA && !s.nomB && av.nomA && av.nomB && av.sport === s.sport && !x.k) ['nomA', 'nomB', 'match', 'comp', 'envers'].forEach(function (k) { s[k] = av[k]; });
      });
      return lignes;
    }
    // Un bout n'est pas un pari entier : la phrase se partage peut-être autrement. Jugé sans les réponses de l'écran, qui suivent ce découpage.
    var bouts = decouper(L, o, d.combine, d.deux), lignes = lues(bouts), entier = lignes.every(function (s) { return entiere(s, !s.joueur); });
    // « PSG gagne et btts Lyon bat Nice » : rien ne manque, mais « btts » est allé avec le mauvais match.
    var nus = bouts.filter(function (b, i) { return i && b.nu; }).length;
    var nets = !entier ? separer(L, o, d) : nus ? separer(L, o, d, { n: lignes.reduce(function (n, s) { return n + (s.mks ? s.mks.length : 1); }, 0), nus: nus }) : [];
    if (nets.length) lignes = lues(bouts = decouper(L, o, d.combine, d.deux, nets));
    if (Object.keys(o.impose || {}).length) lignes = lues(bouts, o.impose);
    pourTous(lignes);
    lignes = lignes.filter(function (s, i) {
      var x = s.mk && !s.deduit && lignes.slice(0, i).filter(function (y) { return y.mk && !y.deduit && !!y.nomB && y.nomA === s.nomA && y.nomB === s.nomB && y.sport === s.sport && JSON.stringify(y.mk) === JSON.stringify(s.mk) && !(y.odds && s.odds && y.odds !== s.odds); })[0];
      if (x && s.odds) x.odds = s.odds;
      return !x;
    });
    // « Lyon - Monaco, les deux équipes marquent et plus de 2,5 buts » : deux paris du même match pour une seule cote. Une ligne
    // chacun, comme sur un ticket « MyMatch » : ils se règlent tout seuls. À côté d'autres lignes qui ont leur cote, le texte reste entier.
    if (lignes.length === 1 || !lignes.some(function (s) { return s.odds; })) {
      lignes = lignes.reduce(function (l, s) {
        if (!s.mks) return l.concat(s);
        if (s.odds && !d.cote) d.cote = s.odds;
        return l.concat(s.mks.map(function (mk) { return Object.assign({}, s, { mk: mk, mks: null, texte: '', odds: null, cotes: [] }); }));
      }, []);
    }
    // Un bout sans nom ni marché (« …, à 2,10 ») ne fait pas une ligne : sa cote est celle du ticket.
    lignes.forEach(function (s) { if (s.rien && s.odds && !d.cote) { d.cote = s.odds; s.odds = null; } if (s.entier != null && d.mise == null && d.unites == null && d.part == null) { d.mise = s.entier; } });
    var vraies = lignes.filter(function (s) { return !s.rien || (s.seul && lignes.length > 1); });
    if (vraies.length) lignes = vraies; else lignes = lignes.slice(0, 1);
    var cotes = lignes.filter(function (s) { return s.odds; }), der = lignes[lignes.length - 1];
    if (lignes.length > 1 && cotes.length === 1 && !d.cote) {
      if (der.cotes.length === lignes.length) lignes.forEach(function (s, i) { s.odds = der.cotes[i]; });
      // Une seule cote pour plusieurs lignes : celle du combiné.
      else { d.cote = cotes[0].odds; cotes[0].odds = null; }
    }
    // Chaque ligne a sa cote : celle du combiné buteur vaut pour les deux joueurs, il reste entier.
    if (lignes.length === 1 || !lignes.some(function (s) { return s.odds; })) {
      lignes = lignes.reduce(function (l, s) {
        var deux = chacun(s);
        if (deux.length > 1 && s.odds && !d.cote) d.cote = s.odds;
        return l.concat(deux);
      }, []);
    }
    if (lignes.length === 1 && d.cote) { lignes[0].odds = lignes[0].odds || d.cote; d.cote = null; }
    d.lignes = lignes;
    if (!d.statut && d.vu && lignes.length === 1) d.statut = d.vu;
    if (d.mise == null && d.unites != null && o.unite > 0) d.mise = +(d.unites * o.unite).toFixed(2);
    if (d.mise == null && d.part != null && o.bankroll > 0) d.mise = +(d.part / 100 * o.bankroll).toFixed(2);
    if (!(d.mise > 0)) d.mise = null;
    var rien = lignes.every(function (s) { return s.rien; });
    // Ni argent, ni cote, ni site, ni marché, ni nom reconnu à coup net : ce n'est pas (encore) un pari.
    if (d.mise == null && d.unites == null && d.part == null && !d.livre && !d.cote && lignes.every(function (s) { return !s.odds && (s.rien || s.vague); })) return null;
    d.manque = manque(d, rien);
    return d;
  }
  /** Ce qu'il reste à dire : 'match', 'adversaire', 'choix', 'cote', 'mise', 'livre'. */
  function manque(d, rien) {
    var out = [];
    if (rien) out.push(d.lignes[0].seul ? 'pari' : 'match');
    else {
      var seul = function (s) { return s.rien && s.seul; };
      if (d.lignes.some(seul)) out.push('pari');
      if (d.lignes.some(function (s) { return !s.match && !s.nomA && !seul(s); })) out.push('match');
      if (d.lignes.some(function (s) { return !s.match && !s.titre && s.nomA && !s.nomB; })) out.push('adversaire');
      if (d.lignes.some(function (s) { return s.deduit || (!s.mk && !s.texte && !seul(s)); })) out.push('choix');
    }
    if (!d.cote && d.lignes.some(function (s) { return !s.odds; })) out.push('cote');
    if (d.mise == null) out.push('mise');
    if (!d.livre) out.push('livre');
    return out;
  }

  /* ── Les compétitions, prêtes à chercher ── */
  // Des mots trop courants pour dire une compétition tout seuls.
  var VAGUES = liste('masters major p1 p2 sprint gala national euro qualifications classiques championnat__du__monde grand__prix');
  /** Compétitions des sports du site et celles déjà notées, les plus longues d'abord. notees : [{nom, sport}]. */
  var DITES = { 'Football': 'Arkema Première Ligue=arkema premiere ligue,premiere ligue arkema,division 1 arkema,d1 arkema,arkema|Liga F=liga f|WSL=wsl|NWSL=nwsl|Frauen-Bundesliga=frauen bundesliga|Ligue des champions=ldc,champions league,c1|Ligue Europa=europa league,c3|Ligue Conférence=conference league|Ligue 1=l1|Ligue 2=l2|Premier League=pl|Euro=euro 2028|CAN=can,coupe d afrique des nations,coupe d afrique|Copa América=copa america', 'Basketball': 'Euroligue=euroleague|Betclic Élite=betclic elite,pro a',
    'Rugby': 'Tournoi des Six Nations=six nations,6 nations,tournoi des 6 nations|Champions Cup=coupe d europe', 'Tennis': 'Roland-Garros=roland|Open d\'Australie=australian open|Coupe Davis=davis cup|ATP Finals=masters de turin' };
  function competitions(notees) {
    var vus = dico(), out = [];
    function pose(nom, sport, dite) {
      var n = U.normName(dite || nom);
      if (n.length < 2 || VAGUES[n.replace(/ /g, '__')] || vus[n] || /^\d+$/.test(n)) return;
      // Une ville seule est un tournoi, ou un club : js/tournois.js s'en charge.
      if (sport === 'Tennis' && n.indexOf(' ') === -1 && !/^(?:wimbledon|roland)$/.test(n)) return;
      if (/^(?:atp \d+|wta \d+|masters 1000)$/.test(n)) return;
      vus[n] = true;
      out.push({ nom: nom, sport: sport, n: n, rx: new RegExp('(?:\\b(?:en|au|aux|a|de|du|des|la|le|l\') ?)*\\b' + n.replace(/ /g, '[ \'’.-]+') + '\\b') });
    }
    (notees || []).forEach(function (c) { pose(c.nom, c.sport); });
    Object.keys(DITES).forEach(function (sport) { DITES[sport].split('|').forEach(function (l) { var p = l.split('='); p[1].split(',').forEach(function (d) { pose(p[0], sport, d); }); }); });
    SP.LIST.forEach(function (s) { SP.info(s).comps.forEach(function (c) { pose(c, s); }); });
    return out.sort(function (a, b) { return b.n.length - a.n.length; });
  }

  BK.Phrase = { lire: lire, propre: propre, competitions: competitions, manque: manque };
})(window.BK = window.BK || {});
