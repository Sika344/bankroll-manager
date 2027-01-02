/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — le reçu en papier du bureau de tabac (BK.Recu)

   Un pari joué chez un buraliste (FDJ, « Parions Sport point de vente ») donne
   un reçu, pas un écran, et ce reçu a ses mots à lui. js/ocr.js, fait pour les
   écrans des applis, n'y trouvait ni match ni mise.

   Le reçu de la FDJ est un tableau « N° Pari / Pronostic / Cote ». Chaque pari y
   est une phrase, coupée n'importe où en fin de ligne, puis son numéro, ce qui
   est joué et sa cote :
       Football - Ligue 2 BKT - Metz-Red
       Star - Equipe mène de 2 buts ou
       gagne
       14206       Metz            1,75
   « - » entouré d'espaces sépare le sport, la compétition, le match et le pari ;
   sans espaces, il sépare les deux équipes.

   est()  : ce texte est-il celui d'un reçu ? Il faut ses mots à lui ; l'écran
            d'une appli garde son lecteur.
   lire() : le reçu → le pari, sous la même forme que BK.Ocr, ou null.
     1. chaque ligne remise au propre (bords du papier, « UN/2 », « Lique 1 ») ;
     2. l'en-tête (date du jeu), les paris, puis les sommes ;
     3. le tableau de la FDJ : tableau(). Une autre mise en page, ou le panier de
        son appli : vrac(), un pari par affiche, avec les lignes de son numéro
        (« N° 315 », « 1/N/2 : 1 ») ; on cherche ce qu'elles disent, pas où ;
     4. le choix, traduit dans les mots du site : « 1/N/2 : 1 » → « Real
        Madrid ». Le moteur (BK.Markets) doit y lire exactement ce pari-là,
        sinon les mots du reçu restent tels quels et se règlent à la main ;
     5. cotes, mise et gain se vérifient l'un par l'autre : une virgule pas lue
        (« 148 ») ou un chiffre de trop (« 5,600 € ») se retrouvent ainsi.
   Un pari sur plusieurs matchs à la fois (« Multibuts Ligue 2 », « +/- But(s) 6
   matchs de Ligue 2 (2/01) ») n'a pas d'affiche : lot() en lit la compétition,
   le jour et le nombre de matchs, que js/multi.js additionnera.
   L'écran « Mes QR codes » de l'appli de la FDJ se lit comme un reçu, sans ce qui
   l'entoure (BK.Ocr.sansDecor) ; plusieurs tickets dessus : cartes().
   Dates : eventDate, le dernier match imprimé ; betDate, le jour de l'achat, ou
   celui du premier match si le ticket est pris en photo après lui.
   Le gain d'un « Combi Boosté » est majoré : la cote gardée est gain ÷ mise,
   celle qui est imprimée reste dans baseOdds. « GAGNÉ », « PERDU », écrits par
   l'appli de la FDJ quand elle relit un reçu, donnent le résultat.
   _manque : combien de matchs annoncés (« COMBINÉ 3 PARIS ») n'ont pas été lus.
   _ecart : les cotes lues, multipliées, ne font pas la cote totale imprimée.
   _sports, sur une sélection : le sport n'est pas écrit, et ces équipes
   existent dans plusieurs, ou ne sont pas connues ; le pari, dans les mots de
   chacun. L'outil en propose un, à vérifier.
   _loto : une grille Loto Foot, que le site ne suit pas (elle n'a pas de cote).
   _offre : la liste des matchs de l'appli, où rien n'est joué. _muet : la mise,
   sans les matchs (l'écran du QR code à montrer au buraliste).
   _simples : plusieurs paris simples sur le même reçu ; tous() en fait autant de paris.
   _sur : les mots d'un reçu y sont ; sinon, un papier quelconque ?
   Reçus d'essai : tests/recus.js. La photo elle-même : js/papier.js.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';

  const num = s => parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
  const plat = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const rond = v => Math.round(v * 100) / 100, fr = v => String(v).replace('.', ',');
  const pareil = (a, b, t) => Math.abs(a - b) <= t;
  // « Misc j0uée » : une lettre mal lue dans un des mots qui portent les sommes. Autant de lettres après qu'avant.
  const sommier = t => t.replace(/\bm[il1!]s[ec]\b/g, 'mise').replace(/\bj[o0][uv][ec]{2}\b/g, 'jouee').replace(/\bc[o0][tr][ec](?=s?\b)/g, 'cote').replace(/\bt[o0][tr][ao][il1](?=e?\b)/g, 'total').replace(/\bg[ao][il1][nm](?=s?\b)/g, 'gain');

  /* ── Est-ce un reçu ? ───────────────────────── */
  const SURS = [/point de vente/, /(?:^|\n)\W*n\s?[°º*o"'’]{1,2}\s?\d{2,5}(?!\d)/, /(?:^|[^\w/])[1ilu]{1,2}\s?\/\s?n\s?\/?\s?2|(?:^|\n)\W*[1ilu]{1,2}n\/2/, /montant\s+total/, /mise\s+(?:jouee|de base)/, /\bloto\s?-?(?:foot|sports?)\b/, /\bprono\w*\W.{0,9}?\bcotes?\b/, /\bvalider avant le\b/, /\bscanner avant\b/, /\brepartir de ce pari\b/];
  const AUSSI = [/parions\s*sport/, /gains?\s+(?:potentiels?|possibles?)\s+max/, /enregistre\w*\s+(?:le|a)\b/, /\bjeu\s+(?:simple|combine|multiple)/, /(?:^|\n)[\d ]{16,}(?:\n|$)/, /\d\s?eur\b/, /date (?:premier|dernier) evenement/, /\bmes qr codes?\b/, /(?:^|\n)\W*paris combines\b/];
  /** papier : la photo montre un papier, un seul de ses mots suffit. */
  function est(raw, papier) {
    const t = plat(raw), n = l => l.filter(r => r.test(t)).length, s = n(SURS);
    return papier ? s + n(AUSSI) > 0 : s > 0 && s + n(AUSSI) > 1;
  }

  // Un écran de l'appli, pas un papier : la barre du téléphone, le bandeau de prévention et les onglets sont autour.
  const ECRAN = /\bmes qr codes?\b|\b(?:scanner|valider) avant\b|\brepartir de ce pari\b/;

  /* ── Remise au propre ───────────────────────── */
  function propre(raw) {
    return String(raw || '').replace(/[\u202f\u00a0]/g, ' ').split('\n').map(l => l
      .replace(/[[{]/g, '(').replace(/[\]}]/g, ')')
      // « [0-1] », le handicap : son zéro barré se lit « e » ou « o ».
      .replace(/\([eoOQCGD](\s?[-:]\s?\d\))/g, '(0$1').replace(/(\(\d\s?[-:]\s?)[eoOQCGD]\)/g, '$10)')
      // « N° 315 », et ce que la lecture en fait.
      .replace(/^(?:\W+|\W*[a-zà-ÿ]\s)?N\s?[°º*o"'’“”]{1,2}\s?(?=\d{2,5}(?!\d))/i, 'N° ')
      .replace(/[|¦\\_~«»<>“”"=*•{}]+/g, ' ')
      // « 1/N/2 », et ce que la lecture en fait : « UN/2 », « 1N/2 », « UIN/2 », « I/N/2 ».
      .replace(/(^|[\s(])(?:[1IlU]{1,3}\s?\/?|\/)\s?N\s?\/?\s?2(?=\s*(?:$|[^\d\sA-Za-z,.]|[A-Za-z(]|[1N2](?:\s|$)))/g, '$11/N/2')
      .replace(/\b(L)iqu?(?=e\b)/gi, '$1igu')
      // « +/- But(s) » : « BuUt(s) », « 8ut(s) », « But(5) ».
      .replace(/(^|[^A-Za-zÀ-ÿ\d])[bB8]\s?[uUoO0vV]{1,3}\s?[tTfIl]?\s?\(\s?[sS5$]\s?\)/g, '$1But(s)')
      // « l,72 » et « 1,6O » : un chiffre pris pour une lettre.
      .replace(/(^|\s)[lIL]\s?([.,]\s?\d{2})(?!\d)/g, '$11$2').replace(/(\d[.,]\d|\s\d{1,4})[OoQ](?=\s?(?:€|eur\b)|\s|$)/gi, '$10')
      .replace(/\s{2,}/g, ' ').replace(/^[^A-Za-zÀ-ÿ\d(+−–-]+|[\s.,;:'’`]+$/g, '').trim()).filter(l => /[A-Za-zÀ-ÿ\d]/.test(l));
  }

  /* ── Dates ──────────────────────────────────── */
  const MOIS = { jan: 0, fev: 1, mar: 2, avr: 3, mai: 4, juin: 5, juil: 6, aou: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const HEURE = '(?:\\s*(?:a|à|-|,)?\\s*(\\d{1,2})\\s?[hH:]\\s?(\\d{2})(?::\\d{2})?(?!\\d))';
  const JOUR = '(?:(?:lun|mar|mer|jeu|ven|sam|dim)[a-z]*\\.?\\s+)?(?:le\\s+)?';
  const DATES = [
    new RegExp(JOUR + '(\\d{1,2})\\s?/\\s?(\\d{1,2})(?:\\s?/\\s?(\\d{4}|\\d{2}))?(?!/|\\d(?!\\d?\\s?[hH:]\\s?\\d{2}))' + HEURE + '?', 'i'),
    new RegExp(JOUR + '(\\d{1,2})[.-](\\d{1,2})(?:[.-](\\d{4}|\\d{2})(?!\\d)' + HEURE + '?|' + HEURE.replace('(?:\\s*(?:a|à|-|,)?', '(?:\\s+(?:a|à)?') + ')', 'i'),
    new RegExp(JOUR + '(\\d{1,2})(?:er)?\\s?(janv?|f[eé]vr?|mars?|avr|mai|juin|juil|ao[uû]t|sept?|oct|nov|d[eé]c)(?:ier|il|let|embre|obre)?\\.?(?![a-zà-ÿ])(?:\\s?(20\\d\\d))?' + HEURE + '?', 'i')
  ];
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  /** Les dates d'une ligne : { l: [{ jour, heure }], reste }. L'année pas écrite est celle qui met la date le plus près d'aujourd'hui. */
  function dates(ligne, auj) {
    let reste = ligne, m;
    const l = [];
    for (const rx of DATES) while ((m = rx.exec(reste))) {
      const j = +m[1], mo = /\D/.test(m[2]) ? MOIS[plat(m[2]).slice(0, /^jui/i.test(m[2]) ? 4 : 3)] : m[2].replace(/^[689](?=\d)/, '0') - 1, an = m[3] ? (m[3].length < 4 ? 2000 + +m[3] : +m[3]) : null;
      const a = auj.getFullYear(), c = (an ? [an] : [a, a - 1, a + 1]).map(y => new Date(y, mo, j, 12)).filter(d => d.getMonth() === mo && mo != null)
        .sort((x, y) => Math.abs(x - auj) - Math.abs(y - auj))[0];
      if (c) l.push({ jour: iso(c), heure: (m[4] || m[6]) != null });
      reste = reste.slice(0, m.index) + ' ' + reste.slice(m.index + m[0].length);
    }
    return { l, reste: reste.replace(/\s{2,}/g, ' ').trim() };
  }

  /* ── Les mots du reçu ───────────────────────── */
  const SPORTS = [[/f[o0]{2}t\w*[\s.-]*(?:us\b|am[e.])/, 'Football US'], [/f[o0]{2}t/, 'Football'], [/bask(?!on)/, 'Basketball'], [/\btenn\w*\s+de\s+table/, 'Tennis de table'], [/\btenn(?!ess|ys)/, 'Tennis'], [/rugb/, 'Rugby'], [/\bhand(?!i)/, 'Handball'], [/\bhock/, 'Hockey'],
    [/\bvolley/, 'Volleyball'], [/base-?\s?ball/, 'Baseball'], [/\bmma\b/, 'MMA'], [/\bboxe\b/, 'Boxe'], [/formule 1|\bf1\b/, 'F1'], [/cyclisme/, 'Cyclisme'], [/\bgolf\b/, 'Golf'],
    [/\bsnooker/, 'Snooker'], [/\bflechett/, 'Fléchettes'], [/\bbadminton/, 'Badminton'], [/\be-?\s?sports?\b/, 'eSport']];
  // Le numéro du code-barres (« 9876 5432 1098 ») n'est jamais une somme.
  const SOMME = '(\\d{1,3}(?: \\d{1,3}){0,2}[.,]\\s?\\d{1,3}(?!\\d)|\\d{4,6}[.,]\\s?\\d{1,3}(?!\\d)|(?:\\d{1,3}(?: \\d{3})+|\\d{1,6})(?!\\d|[.,]\\d|\\s\\d{3}))\\s*(?:€|eur|e\\b|c\\b)?';
  const TOTAL = new RegExp('(?:montant\\s+(?:total|de la mise|mise|joue)|total\\s+(?:mise|joue|a payer)|mise\\s+totale)\\D{0,14}?' + SOMME);
  const MISE = new RegExp('\\bmise(?!s? totale)(?:\\s+(?:jouee|de base|unitaire|par (?:combinaison|combine|pari)|initiale|simple))?s?\\D{0,14}?' + SOMME);
  const GAIN = new RegExp('\\b(?:gains?|retour)(?:\\s+(?:potentiels?|possibles?|eventuels?|estimes?|nets?|maxi(?:mums?|mal|maux)?|max\\.?))*\\D{0,14}?' + SOMME);
  const COTE = /\bcotes?(?!\s*d\W)(?:\s*\(s\))?(?:\s+(?:totales?|combinee?s?|finales?|globales?|du (?:pari|combine|ticket)))?\D{0,10}?(\d{1,5}(?:[.,]\s?\d{1,3})?)(?!\d|\s*(?:€|eur))/;
  // Où commencent les sommes, et ce qui n'est jamais un pari.
  const PIED = /^(?:montants?|mises?|total|gains?|retour|cotes?\s+(?:totale|combine|finale|globale)|combi\s*boost|nombre de (?:paris|combinaisons))(?![a-z])/;
  const TITRE = /parions|point de vente|(?:scanner|valider) avant|\bfdj\b|francaise des jeux|enregistre|^point\b|\brecu\b|ticket|date du|^(?:jeu\s+)?(?:simple|combine|multiple|systeme)|^\d+\s*(?:\/|sur)\s*\d+$|valid|risque|endettement|isolement|joueurs? info|www|\.fr\b|service|conserv|present|paiement|payable|forclusion|identif|controle|dernier|premier ev|evenements?/;
  const FORMULE = /combine|combi\b|multiple|systeme/;
  // « PARI 2 », en titre.
  const RANG = /^pari\s*(?:n\s?°?\s*)?\d{1,2}$/;

  const NOM_MARCHE = [
    ['mtfm', /(?:mi-?\s?temps|\bmt)\s*(?:\/|et|-|&)\s*(?:fin(?:\s+d[eu]\s+match)?|fm\b|resultat final)/],
    ['resbuts', /(?:resultat|1\/n\/2|vainqueur)\s*(?:&|et|\+)\s*(?:plus\s*\/\s*moins|\+\s*\/\s*-|nombre de buts|total de buts)/],
    ['resbtts', /(?:resultat|1\/n\/2|vainqueur)\s*(?:&|et|\+)\s*(?:les )?(?:2|deux) equipes(?: marquent)?/],
    ['dcbuts', /double\s*chance\s*(?:&|et|\+)\s*(?:plus\s*\/\s*moins|\+\s*\/\s*-|nombre de buts)/],
    ['hcp', /(?:1\/n\/2\s*)?(?:avec\s+)?(?:handicap|\bhcp\b)/],
    ['dc', /double\s*ch\w*/],
    ['btts', /(?:les\s+)?(?:2|deux)\s+equipes?\s+(?:qui\s+)?marqu\w*|but pour les (?:2|deux)(?: equipes)?/],
    ['score', /score\s*exact/],
    ['ou', /plus\s*(?:\/|ou)\s*moins(?:\s+de)?|\+\s*\/\s*-/],
    ['face', /face\s*(?:a|-|à)\s*face/],
    ['un', /(?:1er|premier)\s*but(?!e)|premiere equipe a marquer/],
    ['1n2', /1\/n\/2|\b1n2\b/]
  ];
  // Un choix écrit seul. Le « 0 » de « Oui » et le « I » de « 1N » se lisent mal.
  const OUI = /^[o0][uv][i1l]$/, NON = /^n[o0][nm]$/, DC = { '1n': '1N', 'in': '1N', 'ln': '1N', 'n1': '1N', '1x': '1N', 'n2': 'N2', '2n': 'N2', 'x2': 'N2', '12': '12', 'i2': '12', 'l2': '12', '21': '12' };

  /** Le nom d'une équipe, écrit comme le site l'écrit ; une lettre prise pour une autre qui lui ressemble (« tille ») se rattrape si une seule équipe de ce sport convient. */
  const SOSIES = ['1ilt|!fj', 'o0qgce9a', 'nhurm', 'vyu', '5s8b3', '2z', 'dcl', 'kx', 'pf', 'ec'];
  const sosie = (a, b) => a === b || SOSIES.some(g => g.indexOf(a) !== -1 && g.indexOf(b) !== -1);
  let NOMS = {};
  function flou(t, sport) {
    const n = BK.U.normName(t);
    if (n.length < 5 || !sport || !BK.Noms) return null;
    const l = NOMS[sport] || (NOMS[sport] = BK.Noms.publics().filter(x => x.genre === 'camp' && x.sport === sport)
      .reduce((r, x) => r.concat([x.nom].concat(x.alias || []).map(y => [BK.U.normName(y), x.nom])), []));
    const max = n.length > 9 ? 2 : 1, r = {};
    l.forEach(x => {
      if (x[0].length !== n.length || x[0] === n) return;
      let e = 0;
      for (let i = 0; i < n.length && e <= max; i++) if (n[i] !== x[0][i]) e += sosie(n[i], x[0][i]) ? 1 : 9;
      if (e <= max) r[x[1]] = 1;
    });
    const k = Object.keys(r);
    return k.length === 1 ? k[0] : null;
  }
  /** « Ati. » est bien le début de « Atlético » : la même chose, à une lettre qui lui ressemble près. */
  const debute = (mot, n) => mot.indexOf(n) === 0 || (n.length > 2 && mot.length >= n.length && [...n].filter((c, i) => c !== mot[i]).length === 1 && [...n].every((c, i) => sosie(c, mot[i])));
  /** « B.Munich », « Shakht.Donetsk », « Atl. Madrid » : un mot fini par un point est le début du vrai. Une seule équipe de ce sport doit convenir. */
  function abrege(t, sport) {
    if (!sport || !BK.Noms || BK.Sports.individuel(sport)) return null;
    const pts = /[a-zà-ÿ]\./i.test(t), m = t.replace(/\.(?=\S)/g, '. ').split(/\s+/).map(w => ({ n: BK.U.normName(w).replace(/1l|l1/, 'l'), debut: /\.$/.test(w) })), r = {};
    // « Atl. », au bout d'une ligne, y perd son point.
    if (!pts) { if (m.length !== 2 || m[0].n.length < 2 || m[0].n.length > 5) return null; m[0].debut = true; }
    if (!m.some(w => !w.debut && w.n.length > 3) || m.some(w => !w.n)) return null;
    BK.Noms.publics().filter(x => x.genre === 'camp' && x.sport === sport).forEach(x => [x.nom].concat(x.alias || []).forEach(y => {
      const q = BK.U.normName(y).split(' ').filter(w => !/^(?:de|du|des|la|le)$/.test(w));
      if (q.length === m.length && m.every((w, i) => w.debut ? debute(q[i], w.n) : q[i] === w.n)) r[x.nom] = 1;
    }));
    const k = Object.keys(r);
    return k.length === 1 ? k[0] : null;
  }
  /** « Li lle », « Red4 Star », « At .P Madrid » : un papier froissé coupe un nom, ou y glisse un chiffre, une tache. */
  function recolle(t, sport) {
    if (!sport || BK.Sports.individuel(sport)) return null;
    return [t.replace(/\s+/g, ''), t.replace(/([a-zà-ÿ])\d(?=\s|$)/g, '$1'), t.replace(/\s[^\sA-Za-zÀ-ÿ]*[A-Za-z\d][^\sA-Za-zÀ-ÿ]*(?=\s|$)/g, '')].filter(x => x !== t && x.length > 4)
      .reduce((r, x) => r || ((BK.Ocr.camp(x) || { l: [] }).l.find(y => y.sport === sport) || {}).nom || abrege(x, sport), null);
  }
  const casse = t => /[a-zà-ÿ]/.test(t) || t.length < 4 ? t : t.replace(/[A-ZÀ-Ý]{4,}|[A-ZÀ-Ý]{2,3}(?=['’])/g, w => w[0] + w.slice(1).toLowerCase());
  /** « J.Sinner », « P.-H.Herbert » → « J. Sinner », « P.-H. Herbert ». */
  const initiales = t => t.replace(/(^|\s)((?:[A-ZÀ-Ý]\.-?){1,3})(?=[A-ZÀ-Ý]['’]?[A-Za-zÀ-ÿ]{2})/g, '$1$2 ');
  /** « LYamal et D.Doue » : le point trop petit n'a pas été lu. Rendu à un joueur connu, et à lui seul : « McTominay », « NDiaye » restent comme ils sont. */
  const pointPerdu = (t, sport) => t.split(/(\s*[\/&+,]\s*|\s+(?:et|ou)\s+)/i).map(u => {
    const m = /^([A-ZÀ-Ý])([A-ZÀ-Ý][a-zà-ÿ].*)$/.exec(u), n = m && m[1] + '. ' + m[2];
    return n && !BK.Noms.joueurConnu(u, sport) && BK.Noms.joueurConnu(n, sport) ? n : u;
  }).join('');
  function equipe(t, sport) {
    t = t.replace(/^[^A-Za-zÀ-ÿ\d]+|[^A-Za-zÀ-ÿ\d).]+$/g, '').trim();
    // Un joueur, dans un sport qui se joue seul. « M.Gladbach », « St.Etienne » restent comme ils sont.
    const j = initiales(t);
    if (j !== t && !BK.Ocr.camp(t) && (sport ? BK.Sports.individuel(sport) : (BK.Ocr.camp(j) || { l: [] }).l.some(x => BK.Sports.individuel(x.sport)))) t = j;
    // « Humbert y. » : l'initiale est une capitale. Celle du seul joueur de ce nom, si elle lui ressemble.
    const y = BK.Sports.individuel(sport) && /^(\D{3,}\s)([a-z])\.?$/.exec(t), q = y && ((BK.Ocr.camp(y[1].trim()) || { l: [] }).l.filter(x => x.sport === sport));
    if (q && q.length === 1 && sosie(y[2], plat(q[0].nom)[0])) t = y[1] + q[0].nom[0] + '.';
    // « Sinner J. » : un nom suivi d'une initiale est un joueur, dans un sport qui se joue seul.
    // « SINNER Jannik » : pareil, et le nom se remet dans le bon sens.
    const c = BK.Ocr.camp(t), i = !c && /^(\D{3,})\s[A-ZÀ-Ý]\.?$/.exec(t), p = !c && !i && /^([A-ZÀ-Ý][A-ZÀ-Ý' -]+)\s([A-ZÀ-Ý][a-zà-ÿ]\S*)$/.exec(t), s = i ? BK.Ocr.camp(i[1]) : p && BK.Ocr.camp(p[2] + ' ' + p[1]);
    const l = c ? c.l.filter(x => !sport || x.sport === sport) : s ? s.l.filter(x => BK.Sports.individuel(x.sport) && (!sport || x.sport === sport)) : [];
    if (l.length) return { nom: BK.Sports.individuel(l[0].sport) ? (p ? p[2] + ' ' + casse(p[1]) : casse(t)) : l[0].nom, brut: t, sports: l.map(x => x.sport), sur: true, qui: l.map(x => x.nom) };
    if (p && BK.Sports.individuel(sport)) return { nom: p[2] + ' ' + casse(p[1]), brut: t, sports: [], sur: false };
    const f = abrege(t, sport) || flou(t, sport) || recolle(t, sport);
    return f ? { nom: f, brut: t, sports: [sport], sur: true } : { nom: casse(t), brut: t, sports: [], sur: false };
  }

  /* ── L'affiche ──────────────────────────────── */
  const PARI = /1\/n\/2|\b1n2\b|plus\s*\/?\s*moins|double\s*chance|equipes?\s+marqu|face\s*a\s*face|score|handicap|\bmi-?\s?temps|\bmt\b|buteur|ecart|vainqueur|resultat|multi-?\s?buts|nombre|\b(?:buts?|points?|pts|jeux|sets?)\b|cote(?!\s*d\W)|mise|gain|total|€|\beur\b/;
  const COMPET = /^(?:.*?(?:ligue|liga|serie|bundesliga|premier league|coupe|championnat|championship|euroligue|eurocoupe|nba|nhl|nfl|mlb|top 14|pro d2|atp|wta|division|d1|d2|league|cup|euro|mondial|national)(?:\s+(?:[12a-f]\b|des (?:champions|nations)|europa|conf[eé]rence|du monde|de france))*)\s*(?::|-(?=\s)|\s)\s*(?=\S{2})/i;
  // Le nom d'un pari, sur la même ligne que l'affiche : devant, ou derrière.
  const MARCHE = '1\\/N\\/2|1N2|double\\s*chance|face\\s*[aà-]\\s*face|score\\s*exact|(?:plus\\s*\\/\\s*moins|\\+\\s*\\/\\s*-)(?:\\s*(?:de\\s*)?\\d{1,3}[.,]\\s?5(?!\\d))?(?:\\s*(?:buts?|points?|pts|jeux|sets?))?|(?:les\\s+)?(?:2|deux)\\s+[eé]quipes?\\s+marqu\\w*|handicap(?:\\s*\\(\\d{1,2}\\s?[:-]\\s?\\d{1,2}\\))?|vainqueur|r[eé]sultat|mi-?\\s?temps';
  const DEVANT = new RegExp('^((?:' + MARCHE + ')(?:\\s+(?:du match|(?:1[eè]?re\\s+)?mi-?\\s?temps))?)\\s*[:-]?\\s+(?=[A-Za-zÀ-ÿ]{2}|[A-Za-zÀ-ÿ][.\'’])', 'i');
  // Ce qui suit l'affiche sur sa ligne : un pari, un choix, une cote, une date. Jamais le numéro d'un club (« Schalke 04 », « Racing 92 »).
  const FIN = new RegExp('\\s+(?:' + MARCHE + ')(?![a-zà-ÿ]).*$|\\s+(?:[1N2]|1N|N2|12|oui|non|plus|moins|nul)(?=\\s|$|:)(?!\\s*[-–—/]).*$|\\s+(?![09]\\d(?:\\s|$))\\d{1,3}(?:[.,]\\d{1,2})?(?:\\s.*)?$|\\s+[x@à]\\s?\\d{1,3}[.,]\\d{2}.*$|\\s*:\\s.*$', 'i');
  // Le numéro du pari, devant l'affiche : « N° 315 », « N° 19329 », « 1204 », « 315 - », « 1. ». Jamais l'année d'un club (« 1860 Munich »).
  const NUMERO = /^(?:N° \d{1,5}|\d{1,4})\s?[.):-]\s*(?=(?:1[89]\d\d\s|1\.\s?)?(?:[A-Za-zÀ-ÿ]{2}|[A-ZÀ-Ý][.'’]))|^(?:N° \d{2,5}|(?!1[89]\d\d)\d{1,4})\s+(?=(?:1[89]\d\d\s|1\.\s?)?(?:[A-Za-zÀ-ÿ]{2}|[A-ZÀ-Ý][.'’]))/;
  // « 1 1,35 Real Madrid-Getafe » : le choix et la cote devant.
  const AVANT = /^(?:(?:N° \d{2,5}|\d{2,4})\s+(?=(?:[1N2]|1N|N2|12|\d{1,2}-\d{1,2})\s))?((?:(?:1[89]\d\d\s)?[^\s\d](?:\D|\d{1,3}[.,]5(?!\d)|\d{2}(?![\d.,])){0,28}|[12]|1N|N2|12|\d{1,2}-\d{1,2})\s+)?(?:à\s+)?(\d{1,3}[.,]\d{2})\s+(?=(?:1[89]\d\d\s|1\.\s?)?(?:[A-Za-zÀ-ÿ]{2}|[A-ZÀ-Ý][.'’]))/;
  // « Saint-Etienne », « Bourg-Péronnas », « Aix-en-Provence » : ce tiret-là est au milieu d'un nom.
  const COUPE = /^(?:saint|sainte|st|ste|bourg|stade|racing|al|el)$|[-\s](?:en|sur|sous|l[eè]s|le|la|les|de|du|des|aux?|saint|sainte|st|ste|al|el)$/i, SUITE = /^(?:en|sur|sous|l[eè]s|aux?|p[eé]ronnas|beaujolais)\b|^d['’]/i;
  // Deux joueurs dans un même bout : « Aliassime F.-Borges N. », « A. de Minaur-F. Auger ».
  const ENTRE = /(?:^|\s)[A-ZÀ-Ý]\.?\s?[-–—]|[-–—]\s?[A-ZÀ-Ý]\.\s?\S/;
  const INITIALE = /(?:^|[\s/–—-])[A-ZÀ-Ý](?:\.|(?=\s*(?:[-–—]|$)))/g;
  const nommable = t => /[A-Za-zÀ-ÿ]{2}/.test(t) && t.length < 34 && !PARI.test(plat(t)) && !TITRE.test(plat(t));
  /** « Paris SG-Marseille », « LILLE - RENNES 1 1,85 » → { a, b, reste }, ou null. Le bon tiret est celui qui sépare deux équipes : « Saint-Etienne-Nantes ». */
  function affiche(ligne, sport) {
    // « Lyon-Lens (Ligue 1) », « Lyon-Lens N° 128 » : ce qui suit l'affiche. Pas un handicap, « (0:1) », ni des équipes de femmes, « (F) ».
    const apres = [], t = ligne.replace(/\s*\(([^()]{3,})\)(?=\s|$)/, (m, x) => /^\d{1,2}\s?[:-]\s?\d{1,2}$/.test(x) ? m : (apres.push(x), '')).replace(/\s+N\s?[°º*o"'’]{1,2}\s?\d{2,5}$/i, '');
    const x = t && lue(t, sport);
    // « (Ligue 1) », « (ATP Doha) » : la compétition, qui ne dit rien du pari.
    const ligue = apres.find(y => !PARI.test(plat(y)) && !/\d\s?[/:h]\s?\d|nul|remb|prol/i.test(y));
    return x ? Object.assign(x, { ligue, reste: x.reste.concat(apres.filter(y => y !== ligue)) }) : null;
  }
  function lue(ligne, sport) {
    // « Votre prono : Pays-Bas » : un choix, jamais une affiche.
    if (/^(?:votre\s+)?(?:prono\w*|choix|s[eé]lection)\s*:/i.test(ligne)) return null;
    const l = ligne.replace(NUMERO, ''), a = AVANT.exec(ligne) || AVANT.exec(l), x = a && rencontre((a.input).slice(a[0].length), sport);
    if (x) return Object.assign(x, { reste: [(a[1] || '').trim(), a[2]].filter(Boolean).concat(x.reste) });
    const d = DEVANT.exec(l), y = d && rencontre(l.slice(d[0].length), sport);
    return y ? Object.assign(y, { reste: [d[1]].concat(y.reste) }) : rencontre(l, sport);
  }
  function rencontre(l, sport) {
    let fin = '', m;
    if (!/[-–—/]|\s(?:vs?|contre)\.?\s/i.test(l)) return null;
    l = l.replace(/^(?:football|foot|basket(?:-?ball)?|tennis(?:\s+de\s+table)?|rugby|hand(?:ball)?|hockey|volley(?:-?ball)?)\s*[:-]?\s*/i, '')
      // « DIMITROV G-DJOKOVIC N » : l'initiale du deuxième, pas le match nul.
      .replace(/^(\D*\s(?:[A-ZÀ-Ý]\.[\s-]?){0,2}[A-ZÀ-Ý]\.?\s*(?:[-–—/]|\s(?:[vV][sS]?\.?|contre|CONTRE)\s)\D*?[A-Za-zÀ-ÿ]{2})\s([NX])(?=\s|$)/, '$1 $2.');
    const s = l.search(/[-–—/]|\s(?:vs?|contre)\.?\s/i);
    if ((m = FIN.exec(l.slice(s)))) { fin = m[0].trim(); l = l.slice(0, s + m.index); }
    if (PARI.test(plat(l)) || /\d{3}/.test(l.replace(/\b1[89]\d\d\b/g, ''))) return null;
    const c = [];
    const rx = /\s*[-–—]\s*|\s+(?:vs?\.?|contre)\s+(?![-–—/])|\s*\/\s*/gi;
    while ((m = rx.exec(l))) {
      let a = l.slice(0, m.index), b = l.slice(m.index + m[0].length), avant = '';
      const k = COMPET.exec(a);
      if (k && !BK.Ocr.camp(a)) { avant = k[0]; a = a.slice(k[0].length); }
      if (!nommable(a) || !nommable(b)) continue;
      const A = equipe(a, sport), B = equipe(b, sport);
      // « Mpetshi-Perricard G. », « Bodo/Glimt » : les deux moitiés d'un même nom.
      const entier = ' ' + net(a + ' ' + b).replace(/(?:^| )[a-z](?= |$)/g, '').trim() + ' ';
      if (A.nom === B.nom || (A.qui || []).some(y => (' ' + net(y) + ' ').indexOf(entier) !== -1)) continue;
      // « Saint-Etienne » n'est pas une affiche ; un tiret entouré d'espaces en est plus sûrement un. « Auger-Aliassime F.-Borges N. » : le bon tiret touche une initiale.
      c.push({ a: A, b: B, avant, note: (A.sur ? 2 : 0) + (B.sur ? 2 : 0) + (/^\s.*\s$/.test(m[0]) ? 1.5 : 0) + ((A.sur && /-/.test(a)) || (B.sur && /-/.test(b)) ? 0.5 : 0) + (COUPE.test(a) || SUITE.test(b) || ENTRE.test(a) || ENTRE.test(b) ? -3 : 0) });
    }
    if (!c.length) return null;
    c.sort((x, y) => y.note - x.note);
    // « Pays-Bas », « Cesson-Rennes », « Aix-en-Provence » : un nom entier n'est pas une affiche. (Collé, « PAU VS NICE » ne passe pas pour « Nice » et son logo.)
    // « Tabilo-Carreno Busta » ressemble à Pablo Carreno Busta, mais ses deux moitiés sont connues : là, il faut le nom exact.
    if (c[0].note < 0 || (c[0].note < 3.5 ? BK.Ocr.camp(l) || BK.Ocr.camp(l.replace(/\s+/g, '-')) : BK.Noms.connus(BK.U.normName(l)).some(x => x.genre === 'camp'))) return null;
    // « Auger-Aliassime F. », « F. Mpetshi-Perricard » : un tiret collé, une seule initiale, un seul joueur.
    const s1 = sport ? [sport] : c[0].a.sports.concat(c[0].b.sports);
    if (c[0].note < 3.5 && s1.every(BK.Sports.individuel) && ((l.match(INITIALE) || []).length < 2 || !/\//.test(l)) && (equipe(l, sport).sur || ((l.match(INITIALE) || []).length === 1 && (s1.length || !/\sB\s*(?:-|$)/.test(l))))) return null;
    return { a: c[0].a, b: c[0].b, reste: [c[0].avant.replace(/[\s:-]+$/, ''), fin].filter(Boolean) };
  }

  /* ── Le sport, quand il n'est pas écrit ─────── */
  // Ce que le pari en dit : on ne marque pas de buts au rugby, et 2,5 buts ne sont pas du handball.
  const PAR_PARI = [
    [/\bjeux?\b|tie-?\s?break/, ['Tennis']], [/\bsets?\b/, ['Tennis', 'Volleyball']], [/\bessais?\b/, ['Rugby']],
    [/\b\d{2,3}[.,]5\s*buts?\b/, ['Handball']], [/\b\d[.,]5\s*buts?\b|equipes?\s+marqu/, ['Football', 'Hockey']], [/\bbuts?\b/, ['Football', 'Hockey', 'Handball']],
    [/\bpoints?\b|\bpts\b/, ['Basketball', 'Rugby', 'Football US', 'Volleyball']],
    [/1\/n\/2|\b1n2\b|\bnul\b|double\s*ch/, ['Football', 'Basketball', 'Rugby', 'Hockey', 'Handball']],
    [/face\s*a\s*face/, ['Tennis', 'Basketball', 'Volleyball', 'Football', 'Rugby', 'Handball', 'Hockey', 'Football US', 'Baseball', 'MMA']]
  ];
  /** Les sports possibles, le plus joué d'abord : ceux où ces équipes existent (communs), s'ils vont avec le pari. */
  function sportsDuPari(txt, communs) {
    const t = plat(txt), p = (PAR_PARI.find(x => x[0].test(t)) || [])[1], l = p && communs.length ? p.filter(y => communs.indexOf(y) !== -1) : p || [];
    return l.length ? l : BK.Sports.LIST.filter(y => communs.indexOf(y) !== -1);
  }

  /* ── Le choix, dans les mots du site ────────── */
  const UNITE = { Football: 'buts', Handball: 'buts', Hockey: 'buts', Basketball: 'points', Rugby: 'points', 'Football US': 'points', Tennis: 'jeux', Volleyball: 'sets', Baseball: 'points' };
  const net = s => plat(s).replace(/[^a-z0-9]+/g, ' ').trim();
  // Ce qu'un nom de pari peut dire de plus sans en devenir un autre.
  const NEUTRES = /\b(?:atp|wta|itf|tennis|foot(?:ball)?|bask\w*|rugby|hockey|hand(?:ball)?|volley\w*|(?:match )?nuls?|plus|moins|over|under|buts?|points?|pts|jeux|sets?|essais?|oui|non|rembours\w*|total|nombre|score|exact|handicap|hcp|avec|les|deux|equipes?|marqu\w*|dans|rencontre|temps|regl\w*|fin|match|prol\w*|inclus\w*|comprises?|tab|apres|hors|pour|par|des|qui)\b/g;
  /** txt : ce que le reçu dit du pari, sans l'affiche ni la cote. Rend { market, pick }. */
  function traduire(txt, A, B, sport) {
    // « 1/N/2 : 4 » : le choix est 1, N ou 2, et un chiffre froissé se lit de travers.
    const t = plat(txt).replace(/(1\/n\/2|\b1n2)(\s*[:;]?\s*)([4il!hmwz])(?=\s*(?:$|;))/, (m, x, y, z) => x + y + (z === 'z' ? 2 : /[hmw]/.test(z) ? 'n' : 1)).replace(/\s*[;]\s*/g, ' ').replace(/\b(\d+)\s?[.,]\s?(\d)\b/g, '$1,$2').replace(/\bn[uv][l1i]\b/g, 'nul').replace(/\bmatc\w nul\b/g, 'match nul').replace(/\b[o0][uv][i1l]\b/g, 'oui').replace(/\bn[o0][nm]\b/g, 'non'), trouve = NOM_MARCHE.find(x => x[1].test(t)), cle = trouve && trouve[0];
    const deux = /(?:2|deuxi|second)\s?(?:nde|nd|e|eme|de)?\.?\s*(?:mi-?\s?temps|mt)\b/.test(t), mt = cle !== 'mtfm' && (deux || /mi-?\s?temps|\bmt\b|a la pause/.test(t));
    let r = ' ' + (trouve ? t.replace(trouve[1], ' : ') : t).replace(/(?:1\s?(?:ere|re|er)?|2\s?(?:nde|nd|e|eme|de)?|premiere|deuxieme|seconde)?\.?\s*(?:mi-?\s?temps|\bmt)\b|a la pause/g, ' ').replace(/\b(?:prono(?:stic)?|choix|selection|resultat|vainqueur|pari|votre|du match|temps reglementaire)\b/g, ' ') + ' ';
    const nA = plat(A), nB = plat(B), dit = (m, p) => ({ market: m, pick: p });
    /** Le camp choisi, « X » pour le nul : par sa place (1, N, 2) ou par son nom. Deux réponses : aucune. */
    const place = (q, nul) => {
      const v = {};
      (q.match(/(?:^|[\s:(])[1n2](?=$|[\s:).])/g) || []).forEach(x => { v[x.trim().slice(-1)] = 1; });
      if (nA && q.indexOf(nA) !== -1) v['1'] = 1;
      if (nB && q.indexOf(nB) !== -1) v['2'] = 1;
      if (/\b(?:match )?nul\b/.test(q)) v.n = 1;
      const k = Object.keys(v);
      return k.length !== 1 || (k[0] === 'n' && !nul) ? null : k[0] === '1' ? A : k[0] === '2' ? B : 'Match nul';
    };
    const ligne = () => { const m = /(\d{1,3}),5\b/.exec(r) || /(?:plus|moins|over|under|[+-])\s*(?:de\s*)?(\d{1,3})5\b/.exec(r); return m ? m[1] + ',5' : null; };
    const sens = () => { const p = /\bplus\b|\bover\b|\+/.test(r), m = /\bmoins\b|\bunder\b|(?:^|[\s:])-(?=[\s\d]|$)/.test(r); return p === m ? null : p ? 'Plus' : 'Moins'; };
    const ouinon = () => { const v = r.split(/[\s:]+/).map(w => OUI.test(w) ? 'Oui' : NON.test(w) ? 'Non' : '').filter(Boolean); return v.length === 1 ? v[0] : null; };
    const dbl = () => { const v = r.replace(/\b(?:match )?nul\b/g, 'n').replace(/\s*(?:\/|\bou\b)\s*/g, '').split(/[\s:]+/).map(w => DC[w]).filter(Boolean); return v.length === 1 ? v[0] : null; };
    const unite = /\bjeux?\b/.test(t) ? 'jeux' : /\bsets?\b/.test(t) ? 'sets' : /\bpts?\b|points?/.test(t) ? 'points' : /essais?/.test(t) ? 'essais' : UNITE[sport] || 'buts';
    let p, x, o, m;
    // « Buteur et Score Exact », « 1/N/2 corners » : un mot de plus que ce pari n'en demande, c'en est un autre.
    if (cle && /[a-z]{3}/.test([nA, nB].reduce((u, n) => n ? u.split(n).join(' ') : u, r).replace(NEUTRES, ' '))) return null;
    switch (cle) {
      case 'mtfm':
        m = /(?:^|[\s:])([1n2])\s?[/-]\s?([1n2])(?=\s|$)/.exec(r.replace(/\b(?:match )?nul\b/g, 'n'));
        return m && dit('Mi-temps / fin de match', (m[1] + '/' + m[2]).toUpperCase());
      case 'hcp':
        // « (0:1) » : un but d'avance à la deuxième équipe. Le nul s'y joue aussi.
        m = /\(?\b(\d{1,2})\s?[:-]\s?(\d{1,2})\b\)?/.exec(r);
        if (m && (m[1] === '0') !== (m[2] === '0')) {
          x = m[1] - m[2]; p = place(r.replace(m[0], ' '), true);
          return p && dit('Handicap 1N2' + (mt ? ' à la mi-temps' : ''), p === 'Match nul' ? 'Nul (' + A + ' ' + (x > 0 ? '+' : '-') + Math.abs(x) + ')' : p + ' (' + ((p === A ? x : -x) > 0 ? '+' : '-') + Math.abs(x) + ')');
        }
        // « -5,5 » vaut pour la première équipe, ou pour celle qui est jouée : c'est pareil pour « 1 » seulement.
        m = /([+-])\s?(\d{1,2},5)\b/.exec(r); p = m && place(r.replace(m[0], ' '));
        return p === A && !mt ? dit('Handicap', A + ' ' + m[1] + m[2]) : null;
      case 'dc': p = dbl(); return p && !deux ? dit('Double chance' + (mt ? ' à la mi-temps' : ''), p) : null;
      case 'btts': p = ouinon(); return p && !deux ? dit('Les deux équipes marquent' + (mt ? ' à la mi-temps' : ''), p) : null;
      case 'score':
        m = /(?:^|[\s:])(\d{1,2})\s?[-:/]\s?(\d{1,2})(?=\s|$)/.exec(r);
        if (!m || mt) return null;
        // « Alcaraz C. 2-0 » : le vainqueur est nommé, son score s'écrit en premier.
        if (BK.Sports.kind(sport || 'Autre') === 'tennis' && (p = place(r.replace(m[0], ' ')))) return m[1] === m[2] ? null : dit('Score exact', p + ' ' + Math.max(m[1], m[2]) + '-' + Math.min(m[1], m[2]));
        return BK.Sports.kind(sport || 'Autre') === 'tennis' ? (m[1] === m[2] ? null : dit('Score exact', (+m[1] > +m[2] ? A + ' ' + m[1] + '-' + m[2] : B + ' ' + m[2] + '-' + m[1]))) : dit('Score exact', m[1] + '-' + m[2]);
      case 'ou':
        x = ligne(); p = sens();
        if (!x || !p || deux) return null;
        o = place(r.replace(/\d{1,3},5|(?:^|\s)[+-](?=\s|$)/g, ' '));
        return dit('Nombre de ' + unite + (o ? ' de ' + o : '') + (mt ? ' à la mi-temps' : ''), p + ' de ' + x);
      case 'resbuts': case 'dcbuts':
        x = ligne(); p = sens(); o = cle === 'resbuts' ? place(r.replace(/\d{1,3},5/, ' '), true) : dbl();
        return x && p && o && !mt ? dit(cle === 'resbuts' ? 'Résultat et nombre de buts' : 'Double chance et nombre de buts', o + ' et ' + p.toLowerCase() + ' de ' + x + ' buts') : null;
      case 'resbtts': p = ouinon(); o = place(r, true); return p && o && !mt ? dit('Résultat et les deux équipes marquent', o + ' et ' + p.toLowerCase()) : null;
      case 'face': p = place(r); return p && !mt ? dit(/rembours/.test(t) ? 'Remboursé si match nul' : 'Vainqueur du match', p) : null;
      case 'un': p = place(r, true); return p && !mt ? dit('Première équipe à marquer', p === 'Match nul' ? 'Aucun but' : p) : null;
      case '1n2':
        // Au basket, le « N » n'a pas toujours voulu dire « égalité » : ses mots restent ceux du reçu.
        p = sport === 'Basketball' ? null : place(r, true);
        return p && (p === 'Match nul' || sport) ? dit(deux ? 'Résultat de la 2e mi-temps' : mt ? 'Résultat à la mi-temps' : 'Résultat du match', p) : null;
    }
    // Pas de nom de pari, ou un que cette liste n'a pas : un choix seul dit le vainqueur, une double chance ou un nombre de buts.
    if (/[a-z]{3}/.test(r.replace(nA, '').replace(nB, '').replace(/\b(?:nul|match|plus|moins|buts?|points?|pts|oui|non)\b/g, ''))) return null;
    if (mt) return (p = place(r, true)) && !deux ? dit('Résultat à la mi-temps', p) : null;
    if ((x = ligne()) && (p = sens())) return dit('Nombre de ' + unite, p + ' de ' + x);
    if ((p = dbl())) return dit('Double chance', p);
    p = sport === 'Basketball' ? null : place(r, true);
    return p ? dit('Résultat du match', p) : null;
  }
  /** Le même, vérifié par le moteur du site ; sinon les mots du reçu, à régler à la main. */
  function choix(txt, a, b, sport) {
    // « J.Sinner » ici, « J. Sinner » là : le même joueur.
    const I = BK.Sports.individuel(sport) ? initiales : x => x;
    txt = I(txt);
    const A = a.nom, B = b.nom, brut = txt.replace(/\s*;\s*/g, ' ').replace(/\s{2,}/g, ' ').trim(), M = BK.Markets;
    // Le nom choisi en toutes lettres (« Man.City ») : sa place.
    const place = [[a, '1'], [b, '2']].reduce((t, x) => [x[0].brut, x[0].brut.replace(/\.$/, ''), x[0].brut.replace(/\s[A-ZÀ-Ý]\.?$/, ''), x[0].nom].map(I).reduce((u, n) => n && net(n).length > 2 ? u.split(' ; ').map(v => { const i = plat(v).indexOf(plat(n)); return i < 0 ? v : v.slice(0, i) + ' ' + x[1] + ' ' + v.slice(i + n.length); }).join(' ; ') : u, t), txt);
    const x = sport && traduire(place, A, B, sport), mk = x && M.parseAny(x.market, x.pick, A, B, sport);
    if (mk && !mk.deduced && mk.type !== 'other') return x;
    const d = /^(.*[A-Za-zÀ-ÿ].*?)\s*:\s*(\S.*)$/.exec(brut), n = d && !/^\d+$/.test(d[2]) && sport && M.parseAny(d[1], d[2], A, B, sport);
    // « Buteur ou son remplaçant marque Bradley Barcola » : un pari que la FDJ nomme ainsi, puis le nom joué.
    const u = !d && LIBELLES.slice().sort((x, y) => y.length - x.length).find(y => plat(brut).indexOf(plat(y) + ' ') === 0), w = u && libelle(brut.slice(u.length + 1)).trim();
    return n && !n.deduced && n.type !== 'other' ? { market: d[1], pick: d[2] } : d ? { market: d[1], pick: d[2] } : w ? { market: u, pick: w } : { market: brut, pick: '' };
  }

  /* ── Cotes et sommes ────────────────────────── */
  // La ligne d'un pari s'écrit « 2,5 » chez la FDJ : un nombre à deux décimales est une cote, même derrière « Plus » (sauf « Plus de 2,50 buts »).
  const UNE_COTE = /(^|[^\d.,])(\d{1,3}\s?[.,]\s?\d{2})(?!\d|\s*(?:€|eur|buts?|points?|pts|jeux|sets?))/gi;
  /** Les nombres d'une ligne qui peuvent être une cote ; sansVirgule : « 148 » ou « L48 » pour « 1,48 ». */
  const cotes = l => [...l.matchAll(UNE_COTE)].map(m => num(m[2])).filter(v => v >= 1.01 && v < 1000);
  const sansVirgule = l => { const m = /(?:^|\s)([1-9]\d{2,3}|[lIL]\d{2})$/.exec(l.replace(/^N° \d+/, '')); return m ? m[1].replace(/^\D/, '1') / 100 : null; };
  /** « 5,600 » : un chiffre de trop derrière la virgule. Les sommes possibles, la plus simple d'abord. */
  function sommes(s) {
    if (s == null) return [];
    const m = /^(.*?)[.,]\s?(\d{3})$/.exec(s.trim());
    if (!m) return [num(s)];
    return [m[2][0] + m[2][2], m[2].slice(1), m[2].slice(0, 2)].map(d => num(m[1] + ',' + d));
  }

  /* ── Le modèle de la FDJ ────────────────────── */
  // Un tableau, « N° Pari / Pronostic / Cote ». Chaque pari y est une phrase, coupée là où la ligne est pleine, puis une ligne de chiffres :
  //   Football - ChampionsLeague - Betis         sport - compétition - match - pari : entre deux espaces, un tiret sépare ;
  //   Séville-FC Porto - Equipe mène de 2        collé, il est entre les deux équipes, ou au milieu d'un nom ;
  //   buts ou gagne
  //   14206    Betis Séville    1,90             le numéro du pari, le nom joué, sa cote.
  const ENTETE = /\bprono\w*\W.{0,9}?\bcotes?\b|\bn\W{0,3}\s?pari\W+prono/;
  const DISCIPLINE = /^(?:[^a-z\d]{1,3}\s?|[a-z\d]{1,2}\W?\s){0,2}((?:f[o0]{2}t[a-z]*|tenn(?!ess|ys)[a-z]*|bask(?!on)[a-z]*(?:-ball)?|rugb[a-z]*|hand(?!i)[a-z]*(?:-ball)?|hock[a-z]*|(?:beach[ -]?)?volley[a-z]*(?:-ball)?|base-?ball|mma|boxe|formule 1|f1|moto ?gp|nascar|cyclisme|golf|snooker|flechettes?|badminton|e-?sports?|futsal|biathlon|ski|natation|athletisme|water-?polo|cricket|rallye)(?: (?:us|am[e.][a-z]*|de table|de plage|a? ?xv|a? ?xiii|a 7|sur glace|sur gazon|australien|anglaise|alpin|de fond))?)(?=\W|$)/;
  /** Où commence la phrase d'un pari dans cette ligne : au nom d'un sport suivi d'un tiret. -1 : ce n'en est pas le début (« Basketball-Monaco » est la fin d'un nom). */
  function depart(t) {
    const m = DISCIPLINE.exec(t) || tordu(t);
    return m && /^(?:\s+[-:.]|[-:.]\s|\s*$)/.test(t.slice(m[0].length)) ? m[0].length - m[1].length : -1;
  }
  /** « Fooiball - », « Tcnnis - » : un nom de sport où une ou deux lettres sont mal lues. */
  function tordu(t) {
    const m = /^((?:[^a-z\d]{1,3}\s?|[a-z\d]{1,2}\W?\s){0,2})([a-z\d]{5,11})(?=\s*-(?:\s|$)|\s-)/.exec(t);
    const s = m && BK.Noms && ['football', 'tennis', 'basketball', 'rugby', 'handball', 'hockey', 'volleyball', 'baseball'].find(x => BK.Noms.ecart(m[2], x, x.length > 7 ? 2 : 1) <= (x.length > 7 ? 2 : 1));
    return s ? [m[0], m[2], s] : null;
  }
  const CHIFFRES = /^(?:\D{1,2}\s|\D{3,6}\s(?=\d{3})|\d\s(?=\d{3}))?(?:N° ?)?(\d{1,5})\s+(\S.*?)\s+(\d{1,3}\s?[.,]\s?\d{2})(?:\s+(?:\D{1,3}|\d{1,2}))?$/, SANS_COTE = /^(?:\D{1,2}\s|\d\s(?=\d{3}))?(?:N° ?)?(\d{3,5})\s+(\S.*)$/, SANS_NUMERO = /^(\S.*?)\s+(\d{1,3}[.,]\d{2})(?:\s+\D{1,3})?$/;
  const COMPS = [[/champions ?league|ligue des champions|^ldc\b/, 'Ligue des champions'], [/europa ?conf|conference|^lec\b/, 'Ligue Conférence'], [/europa|^lde\b/, 'Ligue Europa'], [/^ldn\b|ligue des nations|nations league/, 'Ligue des nations'], [/^l(?:igue)? ?1\b/, 'Ligue 1'], [/^l(?:igue)? ?2\b/, 'Ligue 2'], [/^(?:la ?)?liga(?! ?(?:2|hyper|portugal|bet))\b/, 'Liga'],
    [/^premier ?league$/, 'Premier League'], [/^serie ?a$/, 'Serie A'], [/^bundesliga(?: ?1)?$/, 'Bundesliga'], [/ar\.? ?saoudite|saudi pro/, 'Saudi Pro League'], [/^(?:coupe de france|cdf)\b/, 'Coupe de France']];
  /** « ChampionsLeague », « L1 McDonald's » : la compétition, comme le site l'appelle ; sinon les mots du reçu. */
  function competition(t, sport) {
    const p = plat(t).replace(/\s{2,}/g, ' ').trim(), femmes = /\bfem|\bf\b|\(f\)|women/.test(p);
    const c = !femmes && sport === 'Football' && COMPS.find(x => x[0].test(p));
    return c ? c[1] : (!femmes && sport && BK.Sports.info(sport).comps.find(x => plat(x) === p)) || t.trim();
  }
  // Les paris que la FDJ nomme à sa façon : une lettre mal lue ne doit pas en faire un autre pari.
  const LIBELLES = ['Equipe mène de 2 buts ou gagne', 'Buteur ou son remplaçant marque', 'Combiné Buteur', 'Double chance buteur', 'Buteur', '1er Buteur', 'Buteur et Score Exact', 'Double chance', 'Les 2 équipes marquent', 'Score Exact', 'Mi-temps / Fin de match', 'Face à Face', 'Face à Face Remboursé si Nul', 'Plus/Moins', 'Plus/Moins Buts', 'Résultat', 'Handicap'];
  const proche = (a, b) => a === b || (Math.min(a.length, b.length) > 4 && BK.Noms && BK.Noms.ecart(a, b, a.length > 15 ? 3 : a.length > 8 ? 2 : 1) <= (a.length > 15 ? 3 : a.length > 8 ? 2 : 1));
  function libelle(t) {
    t = t.replace(/\(([^()]{12,26})\)?\s*$/, (x, y) => proche(net(y), 'temps reglementaire') ? '' : x).replace(/\s*\(?\s*\btemps\b.{0,5}?\br[eèé]g\w*[^\s)]*\s*\)?/gi, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s:.,-]+|[\s:.,-]+$/g, '');
    const n = net(t);
    // « Buteur ou remplaçant marque » : un petit mot pas lu.
    const w = n.split(' '), dans = x => { let i = 0; net(x).split(' ').forEach(y => { if (y === w[i]) i++; }); return i === w.length && n.length > net(x).length * .75; };
    // « Score », « Equipe mène de 2 buts » : la fin du nom pas lue, si un seul pari commence ainsi.
    const debut = n.length > 4 ? LIBELLES.filter(x => net(x).indexOf(n + ' ') === 0) : [];
    return LIBELLES.find(x => net(x) === n) || LIBELLES.find(x => proche(n, net(x))) || (w.length > 2 && LIBELLES.find(dans)) || (debut.length === 1 ? debut[0] : t);
  }
  /** La phrase d'un pari, sans le sport → { comp, a, b, pari }. ¦ : une fin de ligne, où un tiret a pu se perdre.
   *  Chaque tiret est essayé entre les deux équipes : le bon découpage a les espaces au bon endroit, et des noms qui existent. */
  function phrase(t, sport) {
    const T = [], rx = /(\s*)(-\s*¦|¦\s*-|-|¦)(\s*)/g, mot = s => s.replace(/¦/g, ' ').replace(/±/g, '-').replace(/\s{2,}/g, ' ').trim();
    let m, best = null;
    t = t.replace(/\+\s?\/\s?-/g, '+/±');
    while ((m = rx.exec(t))) T.push({ i: m.index, f: m.index + m[0].length, n: m[2] === '¦' ? 0 : m[2] === '-' ? 1 + !!m[1] + !!m[3] : (m[2][0] === '-' ? m[1] : m[3]) ? 3 : 1.5 });
    const separe = n => n === 3 ? 2 : n === 2 ? .8 : n === 1.5 ? .5 : n ? -1.5 : -1, colle = n => n === 1 ? 2 : n === 1.5 ? 1.5 : n === 2 ? .5 : -.5;
    const su = {}, camp = x => su[x] || (su[x] = equipe(x, sport));
    // « J.Sinner-F.Auger-Aliassime », « Auger-Aliassime F.-Sinner J. » : le tiret qui touche une initiale sépare deux noms. Pas celui de « J.-L.Struff », qui en touche deux.
    const touche = z => T[z].n && /(?:^|[\s.-])[A-ZÀ-Ý]\.$/.test(t.slice(0, T[z].i)) !== /^[A-ZÀ-Ý]\.[\s-]?[A-ZÀ-Ý]/.test(t.slice(T[z].f));
    const dedans = (a, b, e) => { let s = 0; for (let z = a + 1; z < b; z++) s += T[z].n < 2 && touche(z) ? 2 : T[z].n === 3 ? (e.sur ? 1.5 : 3) : T[z].n === 2 ? (e.sur ? .5 : 1.5) : T[z].n === 1.5 ? .5 : T[z].n && !e.sur ? .4 : 0; return s; };
    for (let i = 0; i < T.length; i++) for (let j = i - 1; T[i].n && j >= -1; j--) {
      const A = mot(t.slice(j < 0 ? 0 : T[j].f, T[i].i));
      if (A.length > 40) break;
      if (!/[A-Za-zÀ-ÿ]{2}/.test(A)) continue;
      for (let k = i + 1; k <= T.length; k++) {
        const B = mot(t.slice(T[i].f, k < T.length ? T[k].i : t.length));
        if (B.length > 40) break;
        if (!/[A-Za-zÀ-ÿ]{2}/.test(B)) continue;
        const a = camp(A), b = camp(B), comp = mot(t.slice(0, j < 0 ? 0 : T[j].i)), pari = mot(t.slice(k < T.length ? T[k].f : t.length));
        // « Maccabi Tel » et « Aviv » : les deux moitiés d'un même nom.
        const entier = ' ' + net(A + ' ' + B) + ' ', tout = camp(A + '-' + B);
        if ((a.qui || []).concat(b.qui || []).some(y => (' ' + net(y) + ' ').indexOf(entier) !== -1) || (tout.qui || []).some(y => ' ' + net(y) + ' ' === entier) || (tout.sur && !a.sur && BK.Sports.individuel(sport))) continue;
        const s = (j < 0 ? -1.5 : separe(T[j].n)) + colle(T[i].n) + (touche(i) ? 1.5 : 0) + (k < T.length ? separe(T[k].n) : -1) + (a.sur ? 2.5 : 0) + (b.sur ? 2.5 : 0) - dedans(j, i, a) - dedans(i, k, b)
          - (!a.sur && COUPE.test(A) ? 2 : 0) - (!b.sur && (SUITE.test(B) || COUPE.test(B)) ? 2 : 0) - (!a.sur && / - (?:al|el|saint|st|as|fc)$/i.test(' - ' + comp) ? 1.5 : 0) - (PARI.test(plat(A)) ? 3 : 0) - (PARI.test(plat(B)) ? 3 : 0) + (PARI.test(plat(pari).split(' - ')[0]) ? 1.5 : 0) + (comp && competition(comp, sport) !== comp ? 1 : 0) - (a.nom === b.nom ? 9 : 0);
        if (!best || s > best.s) best = { s, comp, a, b, pari, n: T[i].n };
      }
    }
    if (best && best.s > 1 && (best.n < 3 || best.a.sur || best.b.sur)) return best;
    // « Cyclisme - Tour de France - Vainqueur final » : pas d'affiche, le pari porte sur l'épreuve.
    const F = mot(t).split(/\s+-\s+/);
    return F.length > 1 ? { comp: F.length > 2 ? F[0] : '', a: { nom: F.slice(F.length > 2 ? 1 : 0, -1).join(' - '), brut: '', sports: [], sur: false }, b: null, pari: F[F.length - 1] } : null;
  }
  /** Le choix d'une ligne de chiffres, dans les mots du site. Il redit le nom de l'équipe tel que l'affiche l'écrit. */
  function joue(pari, dit, a, b, sport) {
    // « Handicap [6-1] » : une des deux équipes part toujours de zéro.
    if (/handicap/i.test(pari)) pari = pari.replace(/\(([1-9])(\s?[-:]\s?)([1-9])\)/, (m, x, s, y) => /[689]/.test(x) === /[689]/.test(y) ? m : /[689]/.test(x) ? '(0' + s + y + ')' : '(' + x + s + '0)');
    const lib = libelle(pari);
    dit = dit.replace(/^[^A-Za-zÀ-ÿ\d]+(?=[A-Za-zÀ-ÿ])/, '').replace(/\bnul(?=ou\s)/i, '$& ').replace(/\b(plus|moins)(?=\d)/i, '$1 ');
    if (/^score exact$/i.test(lib)) dit = dit.replace(/^(\d)\s?(\d)$/, '$1-$2');
    const M = BK.Markets, A = a.nom, B = b ? b.nom : '', cotes2 = [[a, '1'], [b, '2']].filter(x => x[0] && x[0].brut);
    let q = ' ' + dit + ' ', clair = dit.trim();
    const qui = u => {
      const l = cotes2.filter(x => proche(net(u), net(x[0].brut)) || net(u) === net(x[0].nom));
      if (l.length || !/[A-Za-zÀ-ÿ]{3}/.test(u) || !sport || /\/|(?:^|\s)(?:ou|et|nul)(?:\s|$)/i.test(u)) return l;
      // « Ati. Madrid 2 » : le nom joué, lu autrement que dans la phrase. « Bordeaux ou Nul » n'est pas ce nom-là.
      const e = equipe(u.replace(/\s\d$/, ''), sport);
      return e.sur ? cotes2.filter(x => x[0].sur && x[0].nom === e.nom) : [];
    }, seul = qui(dit);
    // « Betis Séville/Nul », « Nul ou FC Porto » : chaque moitié est une équipe ou le nul.
    const moities = dit.split(/\s*\/\s*|\s+ou\s+/i).map(u => /^(?:match )?n(?:[uv][l1i])?$/.test(net(u)) ? 'N' : (qui(u).length === 1 && qui(u)[0][1]));
    if (seul.length === 1) { q = seul[0][1]; clair = seul[0][0].nom; }
    else if (moities.length === 2 && moities.every(Boolean)) q = moities.join('/');
    else cotes2.forEach(x => [x[0].brut, x[0].nom].forEach(n => {
      for (let i; net(n).length > 2 && (i = plat(q).indexOf(plat(n))) >= 0;) q = q.slice(0, i) + x[1] + q.slice(i + n.length);
    }));
    if (seul.length !== 1) clair = pointPerdu(initiales(clair.replace(/^[a-zà-ÿ](?=[a-zà-ÿ]{2})/, c => c.toUpperCase())), sport);      // « kylian Mbappe », « K.Mbappe et D.Doue »
    const x = b && sport && traduire(lib + ' : ' + q.trim(), A, B, sport), mk = x && M.parseAny(x.market, x.pick, A, B, sport);
    return mk && !mk.deduced && mk.type !== 'other' ? x : { market: lib, pick: clair };
  }
  /** Ce texte est-il celui de ce tableau : son en-tête, ou un pari entier ? */
  function fdj(raw) {
    const P = plat(raw).replace(/[–—−]/g, '-').split('\n').map(t => t.trim());
    return P.some(t => ENTETE.test(t)) || (P.some(t => depart(t) >= 0) && P.some(t => CHIFFRES.test(t)));
  }
  /** Où est ce tableau dans ces lignes : [son en-tête, ses sommes], ou null. Il n'y a pas de code-barres entre les deux. */
  function zone(l) {
    const P = l.map(x => sommier(plat(x)).trim()), a = P.findIndex(t => ENTETE.test(t) || depart(t) >= 0), b = P.findIndex((t, i) => i > a && PIED.test(t.replace(/^(?:\W{1,3}|\S{1,2}\s)/, '')));
    return a < 0 ? null : [a, b < 0 ? P.length : b];
  }
  /** Le tableau de la FDJ → { sels, debut, fin }, ou null si ce reçu n'est pas fait ainsi. */
  function tableau(L, auj) {
    const t0 = L.map(l => l.replace(/[–—−]/g, '-')), P = t0.map(x => sommier(plat(x))), h = P.findIndex(t => ENTETE.test(t)), R = [];
    const pied = i => PIED.test(P[i].replace(/^(?:\W{1,3}|\S{1,2}\s)/, '')) || PIED.test(P[i]), complet = b => (b.l.join(' ¦ ').match(/\s-\s|\s-$|^-\s/g) || []).length > 2;
    let b = null, fin = L.length, i = h + 1;
    const ferme = (num, dit, cote, brut) => { R.push(Object.assign(b, { num, dit, cote, brut })); b = null; };
    for (; i < L.length; i++) {
      const l = t0[i], d = depart(P[i]);
      let m;
      if (!b) {
        if (d < 0 && R.length && pied(i)) { fin = i; break; }
        // « Ousmane Dembele », sous « 16518  Kylian Mbappe et  5,10 » : la suite du nom joué.
        if (d < 0 && R.length && !/-|\d/.test(l) && /(?:^|[\s.])[A-ZÀ-Ý][a-zà-ÿ'’]{2}/.test(l) && !/([a-z])\1\1/i.test(l) && i === R[R.length - 1].f + 1) { R[R.length - 1].dit += ' ' + l; continue; }
        if (d < 0 && (h < 0 || !/\s-(?:\s|$)|-\s/.test(l))) continue;
        b = { d: i, l: [d < 0 ? l : l.slice(d)] };
        continue;
      }
      if ((m = CHIFFRES.exec(l)) && !/\s-\s/.test(m[2]) && !DISCIPLINE.test(plat(m[2]))) { b.f = i; ferme(m[1], m[2], num(m[3])); continue; }
      // Une phrase tient en cinq lignes ; au-delà, ce n'en est pas une.
      if (b.l.length > 6) { b = null; continue; }
      const suite = i + 1 >= L.length || depart(P[i + 1]) >= 0 || pied(i + 1);
      if ((m = SANS_COTE.exec(l)) && !/\s-\s|-$/.test(l) && (suite || complet(b))) {
        const n = !suite && SANS_NUMERO.exec(t0[i + 1]);
        b.f = i;
        if (n && !/\s-\s/.test(n[1])) { b.f = ++i; ferme(m[1], m[2] + ' ' + n[1], num(n[2])); } else ferme(m[1], m[2].replace(/\s+(?:[a-z]{1,3}|\W+|[^\s\d]?\W{1,2})$/, ''), null, m[2]);
        continue;
      }
      if ((m = SANS_NUMERO.exec(l)) && !/\s-\s/.test(m[1]) && complet(b)) { b.f = i; ferme(null, m[1], num(m[2])); continue; }
      if (pied(i) && /\d/.test(l)) { if (complet(b)) { b.f = i - 1; ferme(null, '', null); } fin = i; break; }
      // Un autre pari commence, alors que les chiffres de celui-ci n'ont pas été lus.
      if (d >= 0 && (complet(b) || (l.match(/\s-(?:\s|$)|-\s/g) || []).length > 1)) { if (complet(b)) { b.f = i - 1; ferme(null, '', null); } b = { d: i, l: [l.slice(d)] }; continue; }
      b.l.push(l);
    }
    if (b && complet(b)) { b.f = L.length - 1; ferme(null, '', null); }
    if (!R.length || (h < 0 && !R.some(x => x.num && x.cote && complet(x)))) return null;
    const sels = R.map(x => {
      let t = x.l.join(' ¦ ');
      const m = DISCIPLINE.exec(plat(t)) || tordu(plat(t)), nu = m && (m[2] || m[1]), s = m ? (SPORTS.find(y => y[0].test(nu)) || [0, 'Autre'])[1] : null;
      if (m) t = t.slice(m[0].length).replace(/^[\s:.-]*(?:¦\s*-?\s*)?/, '');
      const g = LOT.test(t.replace(/\s*¦\s*/g, ' ')) && lot(t.replace(/\s*¦\s*/g, ' ') + ' : ' + x.dit, auj);
      if (g) return Object.assign(g, { cote: x.cote >= 1.01 ? [x.cote] : g.cote });
      const p = phrase(t, s);
      if (!p || (!x.num && !x.cote && !p.a.sur && !(p.b && p.b.sur))) return null;
      const jour = dates(p.pari, auj), v = x.brut && /(?:^|\s)([1-9lIL]\d{2,3})\D{0,3}$/.exec(x.brut), A = p.a, B = p.b;
      let sport = s;
      if (!sport) { const c = B && A.sur && B.sur ? A.sports.filter(y => B.sports.indexOf(y) !== -1) : []; sport = c.length === 1 ? c[0] : null; }
      const c = x.dit || x.num ? joue(p.pari, v ? x.dit.replace(/\s*[1-9lIL]\d{2,3}\D{0,3}$/, '') : x.dit, A, B, sport) : { market: libelle(p.pari), pick: '' };
      return { sel: { event: A.nom + (B ? ' - ' + B.nom : ''), market: c.market, pick: c.pick, odds: null, sport }, comp: p.comp ? competition(p.comp, sport) : '', cote: x.cote >= 1.01 ? [x.cote] : [], sans: v ? [v[1].replace(/^\D/, '1') / 100] : [], jours: jour.l.map(y => y.jour) };
    }).filter(Boolean);
    return sels.length ? { sels, debut: R[0].d, fin } : null;
  }

  /* ── Plusieurs matchs à la fois ─────────────── */
  const LOT = /(^|[^\d.,/-])(\d{1,2})\s?(?:matchs|matches|rencontres)\s+((?:de\s+la\s+|de\s+l\s?['’]\s?|de\s+|du\s+|des\s+|d\s?['’]\s?|en\s+)?)([A-Za-zÀ-ÿ][^(:;]*)/i;
  const SENS = /(?:^|[\s:(])(?:plus|moins|over|under|[+−–-])\s*(?:de\s*)?\d{1,3}(?:\s?[.,]\s?5)?(?!\d)/i, COTE_SEULE = /^\D{0,3}(?:\d{1,3}\s?[.,]\s?\d{2}|[1-9]\d{2})\D{0,3}$/;
  /** Cette phrase sans son numéro, ses fautes de lecture corrigées : elle a toujours la même forme. Un nombre ne change que s'il ne peut pas être vrai. */
  function redresse(t, auj) {
    const n = +(LOT.exec(t) || [])[2] || 0, pres = (j, m) => [-1, 0, 1].map(k => new Date(auj.getFullYear() + k, m - 1, j, 12)).filter(d => d.getMonth() === m - 1).map(d => Math.abs(d - auj) / 864e5).sort((a, b) => a - b)[0];
    return t.replace(/^.*?\bN\s?(?:[°º*o"'’]{1,2}\s?)?(?:\d{1,2}\s\d{3}|[lI]?\d{2,5})(?!\d)\s*[:.-]?\s*/i, '')
      .replace(/\bBut\(s(?!\))/, 'But(s)').replace(/^[^\sA-Za-zÀ-ÿ]{0,2}[a-z1l]?[^\sA-Za-zÀ-ÿ]{0,3}\s?(?=But\(s\))/, '+/- ')
      .replace(/(\d)\s?(matchs\s+d(?:e|u|es))(?=[A-ZÀ-Ý])/, '$1 $2 ').replace(/(\d)(?=matchs\s)/, '$1 ').replace(/\(\s?J[o0][a-zà-ÿ]{3,6}\s?\)/, '(Journée)')
      // « 2/01) », et « (2101) » : la barre lue comme un 1.
      .replace(/(^|\s)((?:du\s)?\d{1,2}\s?\/\s?\d{2}[^()]*\))/, (x, a, b, i, tout) => tout.slice(0, i).split('(').length > tout.slice(0, i).split(')').length ? x : a + '(' + b).replace(/\((\d{1,2})[17]?(\d{2})\)/, x => {
        const c = [/\((\d{1,2})[17](\d\d)\)/, /\((\d{1,2})(\d\d)\)/].map(r => r.exec(x)).filter(y => y && pres(+y[1], +y[2]) <= 8).sort((a, b) => pres(+a[1], +a[2]) - pres(+b[1], +b[2]))[0];
        return c ? '(' + c[1] + '/' + c[2] + ')' : x;
      })
      .replace(/\bP[lI1]us\b/, 'Plus').replace(/\bMo[il1I]n[s5]\b/, 'Moins').replace(/\b(Plus|Moins)\s(\d{1,2})\s5(?=\s|$)/, '$1 $2,5').replace(/([.,]5)\s(\d{1,2})\s(\d{2})(?=\s?\S?$)/, '$1 $2,$3')
      // « 17,5 » lu « 175 » : personne ne parie sur 175 buts en 6 matchs.
      .replace(/\b(Plus|Moins)\s(\d{1,2})5(?![\d.,])/, (x, a, b) => n && +(b + 5) > n * 8 ? a + ' ' + b + ',5' : x);
  }
  /** « N° 19329 +/- But(s) 6 matchs de Ligue 2 (2/01) (Journée) : Plus 17,5 2,40 » → une ligne de pari, sans affiche ; null : ce texte ne parle pas de plusieurs matchs. .entier : rien n'y manque. */
  function lot(txt, auj) {
    const t = redresse(txt, auj), m = LOT.exec(t);
    if (!m || +m[2] < 2) return null;
    // La cote est au bout ; « 17,5 », la ligne, n'en est pas une.
    const c = /^(.*\S)\s+(\d{1,3}\s?[.,]\s?\d{2})(?:\s+\S{1,3})?$/.exec(t), s = c ? null : /^(.*[.,]\s?5)\s+([1-9]\d{2})(?:\s+\S{1,3})?$/.exec(t), net_ = (c || s || [0, t])[1];
    const nom = m[4].replace(/\s+(?:plus|moins|over|under)(?![a-zà-ÿ]).*$|\s+[+−–-]\s?\d.*$|\s+\d{1,3}[.,]\d.*$/i, '').replace(/[\s,.–-]+$/, '');
    const sport = BK.Sports.LIST.find(y => BK.Sports.info(y).comps.some(z => plat(z) === plat(nom))) || (/\bbuts?\b|\bbut\(s\)/i.test(t) ? 'Football' : null), comp = competition(nom, sport);
    const event = m[2] + ' matchs ' + m[3].toLowerCase().replace(/\s+/g, ' ') + comp, k = m.index + m[1].length, apres = net_.slice(k), d = apres.indexOf(':');
    // Le nom du pari est devant (« +/- But(s) »), ce qui est joué derrière ; entre les deux, le jour et « (Journée) ».
    const devant = t.slice(0, k).replace(/^.*[^/+\s]\s+-\s+(?!.*[^/+\s]\s+-\s)/, '').trim(), j = d < 0 ? (SENS.exec(apres) || { index: apres.length }).index : d, entre = apres.slice(0, j), pick = apres.slice(j).replace(/^[\s:]+/, '').trim();
    const jours = BK.Multi.jours(entre, iso(auj)), dit = (/\(([^()]*\d\s?\/\s?\d{1,2}[^()]*)\)/.exec(entre) || [])[1], mk = sport && BK.Markets.parseAny(devant + ' ' + entre, pick, event, '', sport), sur = BK.Precis.multi(mk);
    const x = sur ? BK.Markets.describe(mk, '', '', sport) : { market: (devant + ' ' + entre.slice(m[0].length - m[1].length)).replace(/\(([^()]*)\)/g, (y, z) => z === dit || /^journ[ée]e$/i.test(z.trim()) ? ' ' : y).replace(/\s{2,}/g, ' ').trim() || 'Plusieurs matchs', pick };
    return { sel: { event, market: x.market, pick: x.pick, odds: null, sport }, comp, cote: c ? [num(c[2].replace(/\s/g, ''))] : [], sans: s ? [s[2] / 100] : [], jours: jours || [], dit, entier: sur || (!!pick && SENS.test(' ' + pick)) };
  }
  /** Ces paris-là, avec leurs lignes [d, f[ : le titre (« Multibuts Ligue 2 »), le numéro, puis la suite jusqu'à la cote. */
  function lots(L, P, auj) {
    const connue = c => BK.Sports.info('Football').comps.some(z => plat(z) === plat(c));
    // « 6 malchs », « G matchs » : derrière « But(s) », il n'y a que ça.
    L = L.map(l => l.replace(/(But\(s\)?\s*)([GbSB]|\d{1,2})\s?m[a-zà-ÿ]{3,5}\s?(?=d)/i, (x, a, b) => a + ({ G: 6, b: 6, S: 5, B: 8 }[b] || b) + ' matchs '));
    const out = [], autre = j => !L[j] || PIED.test(P[j]) || /^N° /.test(L[j]) || (TITRE.test(P[j]) && !LOT.test(L[j])) || /multi-?\s?buts/.test(P[j]);
    for (let i = 0; i < L.length; i++) {
      const deux = L[i] + ' ' + (L[i + 1] || ''), m = LOT.exec(deux);
      if (!m || m.index + m[1].length >= L[i].length || (PIED.test(P[i]) && !LOT.test(L[i]))) continue;
      let d = i, f = LOT.test(L[i]) ? i + 1 : i + 2;
      // « N° 19329 +/- But(s) », seul sur la ligne du dessus.
      if (!/^N° /.test(L[i]) && i && /^N° /.test(L[i - 1]) && !affiche(L[i - 1])) d = i - 1;
      const a = d, lire1 = () => lot(L.slice(a, f).join(' '), auj);
      let x = lire1();
      if (!x) continue;
      while (f < L.length && f - i < 5 && !autre(f) && !LOT.test(L[f]) && !(x.entier && (x.cote.length || !COTE_SEULE.test(L[f]))) && !affiche(L[f])) { f++; x = lire1() || x; }
      // La compétition mal lue : le titre la redit.
      const titre = d && /multi-?\s?buts?\s+(.+)$/.test(P[d - 1]) ? competition(L[d - 1].replace(/^.*?multi-?\s?buts?\s+/i, ''), 'Football') : '';
      if (titre && connue(titre) && !connue(x.comp)) { x.sel.event = x.sel.event.replace(x.comp, () => titre); x.comp = titre; }
      if (d && L[d - 1] && !PIED.test(P[d - 1]) && (/multi/.test(P[d - 1]) || (plat(L[d - 1]).indexOf(plat(x.comp)) !== -1 && !/^N° /.test(L[d - 1]) && !affiche(L[d - 1]) && !cotes(L[d - 1]).length))) d--;
      out.push(Object.assign(x, { d, f, i }));
      i = f - 1;
    }
    return out;
  }

  /** Un reçu qui n'est pas fait comme le tableau de la FDJ : les lignes dans n'importe quel ordre → { sels, jours, tete, bas }, ou null. */
  function vrac(L, P, auj, loto) {
    // Les paris sur plusieurs matchs n'ont pas d'affiche : lus d'abord, leurs lignes ne sont plus à personne.
    const multi = loto ? [] : lots(L, P, auj);
    if (multi.length) { L = L.slice(); P = P.slice(); multi.forEach(x => { for (let i = x.d; i < x.f; i++) L[i] = P[i] = ''; }); }
    // Le premier numéro de pari ou la première affiche finit l'en-tête ; les sommes commencent après la dernière affiche.
    const sportDe = i => (SPORTS.find(x => x[0].test(P[i].replace(/point de vente|parions sport/g, ''))) || [])[1] || null;
    const aff = L.map((l, i) => PIED.test(P[i]) || (TITRE.test(P[i]) && !/^N° /.test(l)) ? null : affiche(l, sportDe(i) || (i && !/^N° /.test(l) ? sportDe(i - 1) : null)));
    // « 1/N/2 : Villefranche-Beaujolais » : le nom joué, déjà écrit dans l'affiche du dessus, n'est pas un autre match.
    aff.forEach((x, i) => {
      let j = i - 1;
      while (j >= 0 && !aff[j]) j--;
      if (!x || j < 0 || i - j > 4) return;
      const n = net(x.a.brut + ' ' + x.b.brut), d = [aff[j].a, aff[j].b].map(y => net(y.brut));
      if (d.some(y => y === n || (y.length > n.length && (' ' + y + ' ').indexOf(' ' + n + ' ') !== -1))) aff[i] = null;
    });
    // Sous les sommes, il n'y a plus de paris : un code-barres mal lu (« BUCEU-OUUELE ») n'ajoute pas de match.
    const somme = L.findIndex((l, i) => PIED.test(P[i]) && aff.slice(0, i).some(Boolean));
    if (somme > 0) aff.forEach((x, i) => { if (x && i > somme && !x.a.sur && !x.b.sur && !/^N° /.test(L[i - 1])) aff[i] = null; });
    const noms = i => L[i] && !aff[i] && nommable(L[i]) && (!!BK.Ocr.camp(L[i].replace(/\s*[-–—]\s*$|^[-–—]\s*|\s\d{1,3}[.,]\d{2}$/g, '')) || (!/\d{2}/.test(L[i].replace(/\s\d{1,3}[.,]\d{2}$|\b(?:1[89]\d\d|[09]\d)\b/g, '')) && !SPORTS.some(x => x[0].test(P[i]))));
    // Deux équipes l'une sous l'autre, dans un pari numéroté qui n'a pas d'affiche.
    for (let i = 0; i + 1 < L.length; i++) {
      if (!noms(i) || !noms(i + 1) || aff[i - 1]) continue;
      const s = sportDe(i - 1 < 0 ? 0 : i - 1), a = equipe(L[i].replace(/\s*[-–—]\s*$|\s\d{1,3}[.,]\d{2}$/g, ''), s), b = equipe(L[i + 1].replace(/^[-–—]\s*|\s\d{1,3}[.,]\d{2}$/g, ''), s);
      if ((a.sur && b.sur) || /[-–—]$/.test(L[i]) || /^[-–—]/.test(L[i + 1]) || (/^N° /.test(L[i - 1] || '') && (a.sur || b.sur || PARI.test(P[i + 2] || '')))) { aff[i] = { a, b, reste: (L[i].match(/\s(\d{1,3}[.,]\d{2})$/) || []).slice(1).concat((L[i + 1].match(/\s(\d{1,3}[.,]\d{2})$/) || []).slice(1)) }; L[i + 1] = P[i + 1] = ''; }
    }
    const numero = i => /^N° \d/.test(L[i]) || /^\d{3}\s+[A-Za-zÀ-ÿ]/.test(L[i]) || RANG.test(P[i]) || !!(aff[i] && NUMERO.test(L[i]));
    // Un pari numéroté sans affiche, qui ne dit que l'équipe jouée : « N° 128 FOOTBALL », « Marseille 1,82 ».
    for (let i = 0; i < L.length; i++) {
      if (!numero(i)) continue;
      let f = i + 1;
      while (f < L.length && !numero(f) && !PIED.test(P[f])) f++;
      if (aff.slice(i, f).some(Boolean)) continue;
      for (let j = i + 1; j < f; j++) {
        const s = sportDe(i), a = noms(j) && equipe(L[j].replace(/\s\d{1,3}[.,]\d{2}$/, ''), s);
        if (a && a.sur) { aff[j] = { a, b: null, reste: (L[j].match(/\s(\d{1,3}[.,]\d{2})$/) || []).slice(1) }; break; }
      }
    }
    const ou = loto ? [] : aff.map((x, i) => x ? i : -1).filter(i => i >= 0);
    if (!ou.length && !multi.length && !loto && !P.some(t => TOTAL.test(t) || MISE.test(t))) return null;
    // Le début de chaque pari : son numéro, juste au-dessus ; sinon la ligne du sport ; sinon l'affiche. « FOOTBALL - Ligue 1 » au-dessus de « 315 - Lyon - Lens » en est aussi.
    // Dans le panier de l'appli, il est dessous : « Sturm Graz-Marseille », puis « N°524 1/N/2 Marseille 1,82 ». Les dessins autour du match ne sont pas au nom des équipes.
    const dessous = ou.length > 0 && !L.slice(0, ou[0] + 1).some((l, i) => numero(i)) && ou.every((i, k) => [1, 2, 3].some(n => i + n < (k + 1 < ou.length ? ou[k + 1] : L.length) && /^N° \d/.test(L[i + n])));
    if (dessous) ou.forEach(i => [aff[i].a, aff[i].b].forEach((e, z) => { if (e && !e.sur) e.nom = e.brut = z ? e.nom.replace(/(?:\s+(?!(?:FC|SC|AC|SV|FK|BK|IF|IK|CF|CD|UD|SG|II|B|\d\d)$)\S{1,2})+$/, '') : e.nom.replace(/^(?:[^A-ZÀ-Ý\d\s]{1,3}\s+)+/, ''); }));
    const debut = ou.map((i, k) => {
      if (dessous) return i;
      const plancher = k ? ou[k - 1] + 1 : 0;
      for (let j = i - 1; j >= plancher && i - j < 4; j--) if (numero(j)) return j;
      return i > plancher && !PIED.test(P[i - 1]) && sportDe(i - 1) && !cotes(L[i - 1]).length ? i - 1 : i;
    });
    const der = Math.max(-1, ...ou.slice(-1), ...multi.map(x => x.f - 1));
    let pied = L.findIndex((l, i) => i > der && PIED.test(P[i]));
    if (pied < 0) pied = L.length;

    const tete = L.slice(0, Math.min(debut.length ? debut[0] : pied, ...multi.map(x => x.d))), bas = L.slice(pied), blocs = debut.map((d, k) => ({ d, f: k + 1 < debut.length ? debut[k + 1] : pied, aff: aff[ou[k]], i: ou[k] }));
    const jours = [], connue = t => BK.Sports.LIST.reduce((r, y) => r || BK.Sports.info(y).comps.find(z => plat(t).indexOf(plat(z)) === 0), '') || '';
    const sels = blocs.map(b => {
      let reste = [], sport = null, comp = connue(b.aff.ligue || ''), bribe = null;
      const cote = [], sans = [];
      for (let i = b.d; i < b.f; i++) {
        let l = i === b.i ? b.aff.reste.join(' ; ') : L[i];
        const s = sportDe(i);
        if (s && !sport) sport = s;
        l = l.replace(/^N° \d{2,5}\s*[:.-]?\s*/, '').replace(/^\d{3}\s+(?=[A-Za-zÀ-ÿ])/, '');
        const d = dates(l, auj);
        if (d.l.length) { jours.push(...d.l.map(x => x.jour)); l = d.reste.replace(/\b(?:fin de valid\w*\.?|debut|match du|le)\s*:?\s*$/i, ''); }
        const c = /\bcote/i.test(l) && COTE.exec(plat(l));
        if (c && /[.,]/.test(c[1])) { cote.push(num(c[1])); l = l.replace(/\s*[-:]?\s*\bcotes?\b(?!\s*d\W).*$/i, ''); }
        else if (/^\W*cotes?\W*\d?\W*$/i.test(l)) l = '';
        else {
          cotes(l).forEach(v => cote.push(v));
          const v = sansVirgule(l);
          if (v && v >= 1.01) sans.push(v);
          l = l.replace(UNE_COTE, '$1 ').replace(v ? /(?:^|\s)(?:[1-9]\d{2,3}|[lIL]\d{2})$/ : /$^/, '');
        }
        if (s && i !== b.i) {
          // « FOOTBALL Ligue 1 » : le sport, puis la compétition si le site la connaît.
          const x = l.replace(/^[^A-Za-zÀ-ÿ]*[A-Za-zÀ-ÿ0-9]+\s*[:-]?\s*/, '');
          comp = comp || (BK.Sports.info(s).comps.find(y => plat(x).indexOf(plat(y)) === 0) || '');
          // « Face à Face : Paris Basketball » : ce mot est au nom d'une équipe.
          if (![b.aff.a, b.aff.b].some(y => y && SPORTS.some(z => z[0].test(plat(y.brut))) && plat(l).indexOf(plat(y.brut)) !== -1)) l = comp || !PARI.test(plat(x)) ? '' : x;
        } else if (!PARI.test(plat(l)) && COMPET.test(l + ' xx')) { comp = comp || connue(l); if (comp) l = ''; }
        l = l.replace(/^[\s;:.,-]+|[\s;.,]+$/g, '');
        if (l && !TITRE.test(plat(l)) && !RANG.test(plat(l))) { reste.push(l); if (i === b.d && i !== b.i) bribe = l; }
      }
      const A = b.aff.a, B = b.aff.b || { nom: '', brut: '', sports: A.sports, sur: false };
      let doute = null;
      if (!sport) {
        // Le seul sport où ces deux équipes existent ; sinon celui de la compétition, ou du pari. « Lyon-Toulouse », sans rien d'autre : foot ou rugby, à vérifier.
        const communs = (A.sur && B.sur ? A.sports.filter(y => B.sports.indexOf(y) !== -1) : A.sports.concat(B.sports)).filter((y, i, l) => l.indexOf(y) === i);
        sport = communs.length === 1 ? communs[0] : (comp && BK.Sports.LIST.find(y => BK.Sports.info(y).comps.indexOf(comp) !== -1)) || null;
        if (!sport) doute = sportsDuPari(reste.join(' '), communs);
        if (doute && doute.length === 1) { sport = doute[0]; doute = null; }
      }
      if (BK.Sports.individuel(sport)) [A, B].forEach(x => { x.nom = initiales(x.nom); });
      // Une équipe seule, jouée gagnante. « 1/N/2 : N » sans l'affiche ne dirait pas de quel match.
      const seule = !B.nom && !/[2n]/.test(net(reste.join(' ').replace(/1\/N\/2/gi, ''))), mots = y => seule && y !== 'Basketball' ? { market: 'Résultat du match', pick: A.nom } : choix(reste.join(' ; '), A, B, y);
      let x = mots(sport);
      // « N° 131 Foothall » lu « FAT NAT A 68 » : si le pari se comprend sans ce qui suit son numéro, ce n'en était pas un mot.
      const reconnu = y => { const mk = sport && BK.Markets.parseAny(y.market, y.pick, A.nom, B.nom, sport); return !!mk && !mk.deduced && mk.type !== 'other'; };
      if (bribe && !reconnu(x)) { const y = choix(reste.filter(t => t !== bribe).join(' ; '), A, B, sport); if (reconnu(y)) x = y; }
      return { sel: Object.assign({ event: A.nom + (B.nom ? ' - ' + B.nom : ''), market: x.market, pick: x.pick, odds: null, sport }, doute && doute.length ? { _sports: doute.reduce((r, y) => { r[y] = mots(y); return r; }, {}) } : null), comp: comp || (b.aff.ligue ? competition(b.aff.ligue, sport) : ''), cote, sans, i: b.i };
    });
    multi.forEach(x => { jours.push(...x.jours); });
    return { sels: sels.concat(multi).sort((x, y) => x.i - y.i), jours, tete, bas };
  }

  /* ── Le reçu ────────────────────────────────── */
  function lire(raw, opts = {}) {
    const auj = opts.today ? new Date(opts.today + 'T12:00:00') : new Date();
    if (ECRAN.test(plat(raw))) raw = BK.Ocr.sansDecor(String(raw).split('\n').map(l => l.trim()).filter(Boolean)).join('\n');
    const L = propre(raw), P = L.map(x => sommier(plat(x)));
    if (!L.length) return null;
    // Loto Foot : une grille sans cote, où l'on partage les gains. Ses « 1 N 2 » ne sont pas des paris du site.
    const mots = P.join('\n'), loto = /\bloto\s?-?(?:foot|sports?)\b/.test(mots) && !/\bgains?\s+potentiel|\bcotes?\s+total|1\/n\/2/.test(mots);

    // La liste des matchs de l'appli, avec toutes leurs cotes : rien n'y est joué.
    if (!/\bmise\b|\bgains?\b|\bcotes? totale/.test(mots) && (P.filter(t => /\bafficher\b/.test(t)).length > 1 || P.filter(t => /^1 \d{1,2}[.,]\d{2} .*\b2\b/.test(t)).length > 1))
      return { bookmaker: opts.forcedBook || 'ParionsSport', sport: null, competition: null, betType: 'simple', selections: [], totalOdds: null, stake: null, isLive: false, isFreebet: false, isBoost: false, baseOdds: null, status: 'pending', cashoutAmount: null, eventDate: null, betDate: null, _engine: 'recu', _sur: true, _empty: true, _offre: true };
    const tab = loto ? null : tableau(L, auj), r = tab ? { sels: tab.sels, jours: [].concat(...tab.sels.map(s => s.jours)), tete: L.slice(0, tab.debut), bas: L.slice(tab.fin) } : vrac(L, P, auj, loto);
    if (!r) return null;
    const { sels, jours, tete, bas } = r;
    // « 6 matchs de Ligue 2 » : seul, la date du pari dit le jour ; à côté d'autres matchs, ou sur plusieurs jours, il reste écrit.
    sels.forEach(s => { if (s.dit && s.jours.length && (sels.length > 1 || s.jours[0] !== s.jours[1])) s.sel.event += ' (' + s.dit.trim() + ')'; });

    /* les sommes */
    const T = bas.map(x => sommier(plat(x))).join('\n').replace(/(mise|montant total|total|gain[a-z ]*|cote[a-z ]*|jouee|base)\s*:?\n(?=\d)/g, '$1 '), tout = P.filter(Boolean).join('\n');
    const lu = (rx, sans) => { const m = [T, tout].reduce((r, t) => r || (sans ? t.split('\n').filter(x => !sans.test(x)).join('\n') : t).match(rx), null); return m ? m[1] : null; };
    // Le panier de l'appli : « Simple Combiné Multiple » sont ses onglets, et la mise est dans sa case, sous son nom (« Mise : Cote totale : 2,91 », puis « 2 € »).
    const nature = P.filter(t => t && (t.match(/simple|combine|mult/g) || []).length < 2).join('\n'), case_ = /\bmise\s*:?\s*(?:cote[^\n]*)?\n\W*(\d{1,5}(?:[.,]\d{1,2})?)\s*€/.exec(tout);
    const total = sommes(lu(TOTAL)), mise = sommes(lu(MISE) || (case_ && case_[1])), gains = sommes(lu(GAIN, /^(?!.*(?:potentiel|possible|maxi?\b)).*\bboost/)), multiple = /multiple|systeme|\bsur\s+\d+\s+paris/.test(nature), boost = /boost/.test(tout);
    let cT = null;
    // « Cote 1,95 » tout en bas : celle du pari entier. Dans le dernier pari quand le pied commence après elle.
    const mc = T.match(COTE), dernier = sels[sels.length - 1];
    if (mc) cT = /[.,]/.test(mc[1]) ? num(mc[1]) : mc[1] / 100;
    else if (dernier && sels.length > 1 && dernier.cote.length > 1) cT = dernier.cote.pop();
    if (!(cT >= 1.01)) cT = null;

    // Mise et montant total disent la même somme, sauf pari multiple : la bonne est celle qui, avec la cote, donne le gain.
    // Le gain est imprimé arrondi en dessous : 5,80 € pour 2 € à 2,91.
    // « Mise jouée 1 a 20 € » : une tache lue devant la somme. Toutes celles de la ligne sont possibles, si la cote et le gain en confirment une.
    const aussi = tout.split('\n').filter(t => /\bmise\b/.test(t) && !/gain|cote/.test(t)).reduce((r, t) => r.concat((t.match(/\d{1,5}(?:[.,]\d{1,2})?(?!\d)/g) || []).map(num)), []);
    const possibles = multiple ? total : total.concat(mise, aussi), va = (m, c, g) => m > 0 && c > 0 && g > 0 && pareil(m * c, g, Math.max(m * c > g ? 0.105 : 0.06, g * 0.004));
    const produit = () => sels.length && sels.every(s => s.cote.length) ? sels.reduce((a, s) => a * s.cote[s.cote.length - 1], 1) : null;
    const c0 = cT || produit(), attendu = +(/(?:combine|combi|multiple|simple)s?[^\d\n]{0,3}(\d{1,2})\s*(?:paris|matchs?|selections?)/.exec(tout) || /(?:^|\n)(?:jeu )?combine[^\d\n]{0,3}(\d{1,2})\s*\/\s*\1(?!\d)/.exec(tout) || [])[1] || 0;
    let stake = null, gain = null;
    if (!multiple) for (const m of possibles) for (const g of gains) if (stake == null && va(m, c0, g)) { stake = m; gain = g; }
    if (stake == null) stake = total.length && mise.length && !multiple ? total.find(x => mise.indexOf(x) !== -1) || (total.length <= mise.length ? total[0] : mise[0]) : (total.length ? total : mise)[0];
    if (gain == null) gain = gains.length ? gains[0] : null;
    // La mise pas lue : le gain divisé par la cote, si cela tombe sur une somme ronde.
    if (stake == null && /\bmise\b/.test(tout) && gain > 0 && c0) { const m = Math.round(gain / c0); if (va(m, c0, gain)) stake = m; }
    if (stake == null || !(stake > 0)) stake = null;
    // « 5 » pour « 50 » : un zéro pas lu se voit à la cote et au gain, écrits tous les deux.
    // Un autre chiffre pas juste aussi, quand le gain est au centime près un nombre rond de fois la cote.
    if (stake && !multiple && !boost && c0 && gain > 0 && !va(stake, c0, gain)) {
      const m = Math.round(gain / c0);
      stake = [10, 0.1, 100].map(x => rond(stake * x)).find(x => va(x, c0, gain)) || (c0 >= 3 && m > 0 && produit() && pareil(produit() / c0, 1, 0.005) && pareil(Math.floor(m * c0 * 10 + 1e-6) / 10, gain, 0.011) ? m : stake);
    }
    const rapport = stake && gain > 0 ? gain / stake : 0;

    /* chaque cote : lue ; sans sa virgule si le reste le confirme ; sinon celle qui manque se déduit des autres */
    sels.forEach(s => { s.sel.odds = s.cote.length ? s.cote[s.cote.length - 1] : null; });
    // Plusieurs paris simples sur le même reçu : leurs cotes ne se multiplient pas.
    const separes = sels.length > 1 && !multiple && !cT && /\bsimples?\b/.test(nature) && !/combine/.test(nature);
    const but = separes ? null : cT || (!multiple && !boost && rapport >= 1.01 ? rapport : null);
    let vides = sels.filter(s => s.sel.odds == null);
    // Un match annoncé n'a pas été lu : sa cote n'est pas celle d'un autre.
    if (vides.length && attendu > sels.length) vides.forEach(s => { if (s.sans.length === 1) s.sel.odds = s.sans[0]; });
    else if (vides.length && but && !multiple) {
      const connu = sels.reduce((a, s) => a * (s.sel.odds || 1), 1), devine = vides.reduce((a, s) => a * (s.sans[0] || NaN), 1);
      if (pareil(connu * devine / but, 1, 0.012)) vides.forEach(s => { s.sel.odds = s.sans[0]; });
      else if (vides.length === 1 && but / connu >= 1.01) vides[0].sel.odds = rond(but / connu);
      vides = [];
    } else if (vides.length && !multiple) vides.forEach(s => { if (s.sans.length === 1) s.sel.odds = s.sans[0]; });
    const p = sels.length && sels.every(s => s.sel.odds) ? sels.reduce((a, s) => a * s.sel.odds, 1) : null;
    let totalOdds = multiple ? (rapport >= 1.01 ? rond(rapport) : null) : cT || (p && rond(p)) || (rapport >= 1.01 ? rond(rapport) : null), baseOdds = null;
    if (!multiple && p && cT && !pareil(p / cT, 1, 0.012) && rapport && pareil(p / rapport, 1, 0.012)) totalOdds = rond(p);     // « Cote 8,20 » lue pour 4,20
    // « Combi Boosté » : le gain compte un bonus. La cote qui paie est le gain sur la mise.
    if (boost && !multiple && totalOdds && rapport > totalOdds * 1.001 && rapport < totalOdds * 2) { baseOdds = totalOdds; totalOdds = rond(rapport); }

    /* le jour du jeu, celui des matchs */
    const avant = L.reduce((r, l) => r || (/\b(?:scanner|valider) avant/.test(plat(l)) && dates(l, auj).l[0]), null);      // l'appli : jusqu'au premier match
    const dT = tete.filter(l => !/\b(?:scanner|valider) avant/.test(plat(l))).reduce((r, l) => r.concat(dates(l, auj).l), []).filter(x => x.jour <= iso(new Date(+auj + 864e5)));
    const joue = (L.reduce((r, l) => r || (/enregistr|joue le|date du/.test(plat(l)) && dates(l, auj).l[0]), null) || dT.find(x => x.heure) || dT[0] || {}).jour || null;
    const autres = jours.length ? jours : bas.concat(tete.filter(l => /\bdu\b.*\bau\b|even|match/i.test(l))).reduce((r, l) => /enregistr|forclusion|pai|valable|limite/.test(plat(l)) ? r : r.concat(dates(l, auj).l.map(x => x.jour)), []).filter(j => !joue || j >= joue);
    const J = autres.slice().sort(), fin = J[J.length - 1] || (avant && avant.jour) || null;
    // Le reçu de la FDJ ne dit pas quand il a été acheté, mais le jour de son premier match : pris en photo plus tard, il a été joué ce jour-là au plus tard.
    const achat = joue ? (joue <= iso(auj) ? joue : null) : J[0] < fin && J[0] < iso(auj) ? J[0] : null;

    const sports = sels.map(s => s.sel.sport).filter((x, i, l) => x && l.indexOf(x) === i), comps = sels.map(s => s.comp).filter((x, i, l) => l.indexOf(x) === i);
    if (!sels.length && !stake && !loto) return null;
    // Chaque pari simple a sa mise. Le gain dit si celle qui est écrite vaut pour un pari ou pour tous.
    let chacun = null;
    if (separes) {
      const S = p ? sels.reduce((a, s) => a + s.sel.odds, 0) : 0, l = total.concat(mise).filter(x => x > 0), n = sels.length;
      chacun = l.concat(l.map(x => x / n)).find(x => va(x, S, gain)) || (mise[0] && total[0] && pareil(mise[0] * n, total[0], 0.01) ? mise[0] : l.length ? l[0] / n : null);
      chacun = chacun ? rond(chacun) : 0;
    }
    // L'appli a lu le reçu dans son dernier onglet (« Scan ») : elle dit s'il est gagnant.
    const verdict = tab && tete.map(plat).reduce((r, t) => r || (/^\W*(?:\w\W+)?(?:gagne|bien joue)\W*$/.test(t) ? 'won' : /^\W*(?:\w\W+)?perdu\W*$/.test(t) ? 'lost' : null), null);
    return {
      bookmaker: opts.forcedBook || 'ParionsSport', sport: sports.length === 1 ? sports[0] : null, competition: comps.length === 1 ? comps[0] || null : null,
      betType: multiple ? 'systeme' : sels.length > 1 || FORMULE.test(nature.replace(/combi\s*boost\w*/g, '')) ? 'combine' : 'simple',
      selections: sels.map(s => s.sel), totalOdds, stake, isLive: /\blive\b|en direct/.test(tout), isFreebet: false, isBoost: !!baseOdds, baseOdds, status: verdict || 'pending', cashoutAmount: null,
      eventDate: fin, betDate: achat, _engine: 'recu', _sur: est(raw, true), _empty: !sels.length, _loto: loto, _muet: !sels.length && !loto && /qr code|valider avant|mise totale/.test(tout), _manque: attendu > sels.length && sels.length ? attendu - sels.length : 0,
      _ecart: !multiple && chacun == null && !!p && !!cT && attendu <= sels.length && !pareil(p / (baseOdds || totalOdds), 1, 0.02),
      _simples: chacun == null ? null : { mise: chacun || null, comps: sels.map(s => s.comp) }
    };
  }
  /** L'écran « Mes QR codes » de l'appli : un ticket par carte, de son type (« SIMPLE », au-dessus de « À scanner avant 18h55 ») à la carte suivante. */
  function cartes(raw) {
    const L = String(raw || '').split('\n'), P = L.map(plat), d = P.reduce((r, t, i) => /\bscanner avant\b/.test(t) ? r.concat(i && /^\W*(?:paris?\s+)?(?:simple|combine|multiple|systeme)/.test(P[i - 1]) ? i - 1 : i) : r, []);
    return d.length < 2 ? [raw] : d.map((x, k) => L.slice(k ? x : 0, d[k + 1]).join('\n'));
  }
  /** Les paris d'un reçu : un seul, sauf plusieurs paris simples joués ensemble, ou plusieurs tickets sur l'écran de l'appli. */
  function tous(raw, opts) {
    const l = cartes(raw).map(x => un(x, opts));
    return l.length < 2 ? l[0] : ((r, pleins) => pleins.length ? pleins : r.slice(0, 1))([].concat(...l), [].concat(...l).filter(b => !b._empty));
  }
  function un(raw, opts) {
    const d = lire(raw, opts), x = d && d._simples;
    return !d ? [] : !x ? [d] : d.selections.map((s, i) => Object.assign({}, d, { selections: [s], sport: s.sport || null, competition: x.comps[i] || null, betType: 'simple', stake: x.mise, totalOdds: s.odds, isBoost: false, baseOdds: null, status: 'pending', _simples: null, _manque: 0 }));
  }

  BK.Recu = { est, fdj, zone, lire, tous, propre, traduire };
})(window.BK = window.BK || {});
