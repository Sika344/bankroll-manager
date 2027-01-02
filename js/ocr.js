/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — lecture d'une capture de ticket (BK.Ocr)

   OCR 100 % dans le navigateur (Tesseract.js 5.1.1) : la capture ne quitte
   jamais le téléphone, aucune clé, aucun coût.

   ⚠️ La page n'autorise que ses propres scripts (CSP de index.html) :
   Tesseract est EMBARQUÉ dans vendor/tesseract-5.1.1/ (bibliothèque, worker,
   cœur wasm, modèle français), en chemins RELATIFS à la page (à l'ancienne
   adresse, le site vit sous /bankroll-manager/). La CSP autorise
   'wasm-unsafe-eval' (compilation WebAssembly, rien d'autre). Le worker est
   chargé depuis son URL et non en « blob: » (workerBlobURL:false). Le modèle
   est servi décompressé (fra.traineddata, gzip:false).

   En trois temps :
   1. propre() remet l'écran lu comme un ticket écrit : onglets, logos et heure du téléphone ôtés, affiche coupée
      recollée, deux équipes l'une sous l'autre réunies (BK.Noms), « Mise Gains potentiels » rangé avec ses montants,
      « 8.00€ Simple » (match en cours : la mise devant le type, sans le mot « Mise ») remis en deux lignes, mots anglais traduits ;
   2. decouper() sépare les tickets d'une page « Mes paris » : un pari par ticket ;
   3. lire() cherche les matchs, puis essaie plusieurs façons de ranger les lignes en marchés et en choix (sous le
      match, au-dessus, de part et d'autre) et garde celle que le moteur du site (BK.Markets) comprend le mieux.
   Plusieurs choix sur le même match (MyMatch, MyCombi…) : un combiné, une ligne par choix. Un marché qu'on ne sait pas
   lire reste en toutes lettres, réglé à la main : dans le doute, jamais « elle gagne ».
   Match en direct : le tableau de score dit le match. Une équipe seule à côté d'un pari sur un joueur n'est jamais un
   deuxième pari, et un montant à côté de « Cash Out » n'est ni une cote ni un gain.
   Un ticket en PAPIER, pris en photo (bureau de tabac) : js/papier.js le trouve et le redresse, js/recu.js le comprend.
   Un écran bien lu ne passe jamais par là ; une photo revient ici si rien n'y ressemble à du papier écrit. Dans le doute, les
   deux lectures, et la mieux comprise reste.
   Tickets d'essai : tests/tickets.js.
   Le lien avec les programmes (MatchUp, tous sports) se fait APRÈS, dans
   js/add.js (BK.MU.matchText, BK.Prog.matchText).
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';

  // Résolu au premier usage (pas au chargement : le banc Node lit ce fichier
  // sans document).
  const base = () => new URL('vendor/tesseract-5.1.1/', document.baseURI).href;
  let libPromise = null, worker = null, statusCb = null, statusPrefix = '', rang = 0, total = 1;

  function loadLib() {
    if (window.Tesseract) return Promise.resolve();
    if (libPromise) return libPromise;
    libPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = base() + 'tesseract.min.js';
      s.onload = res;
      s.onerror = () => { libPromise = null; rej(new Error('Moteur de lecture introuvable — recharge la page')); };
      document.head.appendChild(s);
    });
    return libPromise;
  }

  /** Échec FRANC du worker. Sans 'wasm-unsafe-eval' dans la CSP, le cœur
   *  WebAssembly est refusé DANS le worker (« Aborted(CompileError…) ») et
   *  createWorker ne rend jamais la main : l'écran restait sur « Préparation »
   *  indéfiniment (vu au banc du 24/10). On écoute cette erreur et on borne
   *  l'attente : un échec bruyant vaut mieux qu'un chargement sans fin. */
  function garde(ms, quoi) {
    let off = () => {};
    const p = new Promise((_, rej) => {
      const t = setTimeout(() => rej(new Error('timeout ' + quoi)), ms);
      const onErr = ev => {
        const m = String((ev && (ev.message || (ev.reason && ev.reason.message) || ev.reason)) || '');
        if (/webassembly|wasm|aborted\(|content security|unsafe-eval/i.test(m)) rej(new Error(m));
      };
      window.addEventListener('error', onErr);
      window.addEventListener('unhandledrejection', onErr);
      off = () => { clearTimeout(t); window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onErr); };
    });
    return { p, off: () => off() };
  }

  function messageEchec(e) {
    const msg = String(e && e.message || e);
    if (/wasm|webassembly|unsafe-eval|content security|aborted\(/i.test(msg)) {
      return new Error('La lecture de capture n\'est pas disponible sur ce navigateur. Ajoute ton pari depuis le programme ou à la main.');
    }
    if (/^timeout/.test(msg)) return new Error('La lecture de capture ne répond pas (connexion lente ?). Réessaie, ou ajoute ton pari depuis le programme.');
    return new Error('La lecture de capture a échoué (' + msg.slice(0, 80) + ')');
  }

  /** WebAssembly autorisé ici ? Un module VIDE (8 octets) suffit à le savoir,
   *  sans attendre le worker : sous une CSP sans 'wasm-unsafe-eval', la
   *  compilation est refusée aussi dans la page. */
  async function wasmAutorise() {
    if (typeof WebAssembly !== 'object' || !WebAssembly.compile) return false;
    try { await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); return true; }
    catch (_) { return false; }
  }

  async function getWorker() {
    if (worker) return worker;
    if (!(await wasmAutorise())) throw messageEchec(new Error('wasm refusé (CSP ou navigateur)'));
    await loadLib();
    statusCb && statusCb('Préparation de la lecture (première fois : ~2 Mo, ensuite en cache)…');
    const g = garde(60000, 'worker');
    try {
      worker = await Promise.race([Tesseract.createWorker('fra', 1, {
        workerPath: base() + 'worker.min.js',
        corePath: base(),
        langPath: base() + 'lang',
        gzip: false,
        workerBlobURL: false,
        logger: m => {
          if (m.status === 'recognizing text' && statusCb) statusCb(statusPrefix || `Lecture du ticket… ${Math.round(m.progress * 100)} %`, (rang + m.progress) / total);
        },
        errorHandler: e => console.warn('[bk/ocr]', e)
      }), g.p]);
    } catch (e) {
      worker = null;
      throw messageEchec(e);
    } finally {
      g.off();
    }
    return worker;
  }

  /* ── Préparation image ──────────────────────── */
  function loadImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error(/hei[cf]/i.test(file.type + ' ' + file.name) ? 'Cette photo est au format HEIC, que ce navigateur n\'ouvre pas. Affiche-la en grand, fais-en une capture d\'écran, et donne la capture.' : 'Cette image ne s\'ouvre pas : le fichier est abîmé, ou d\'un format que ce navigateur ne connaît pas.')); };
      img.src = url;
    });
  }

  function prep(img) {
    /* échantillon 48×48 : luminance moyenne + teinte dominante */
    const s = document.createElement('canvas'); s.width = s.height = 48;
    const sx = s.getContext('2d', { willReadFrequently: true });
    sx.drawImage(img, 0, 0, 48, 48);
    const px = sx.getImageData(0, 0, 48, 48).data;
    let lum = 0;
    const hue = { red: 0, orange: 0, yellow: 0, green: 0, blue: 0 };
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i], g = px[i + 1], b = px[i + 2];
      lum += 0.299 * r + 0.587 * g + 0.114 * b;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx > 70 && mx && (mx - mn) / mx > 0.45) {
        let h;
        if (mx === r) h = ((g - b) / (mx - mn) + 6) % 6;
        else if (mx === g) h = (b - r) / (mx - mn) + 2;
        else h = (r - g) / (mx - mn) + 4;
        h *= 60;
        if (h < 20 || h >= 340) hue.red++;
        else if (h < 45) hue.orange++;
        else if (h < 70) hue.yellow++;
        else if (h < 170) hue.green++;
        else if (h < 260) hue.blue++;
      }
    }
    lum /= px.length / 4;
    const dom = Object.entries(hue).sort((a, b) => b[1] - a[1])[0];
    const colorCandidates = dom[1] > 30
      // ⚠️ Toujours AU MOINS deux candidats : la couleur seule ne nomme jamais
      // un bookmaker (24/10 : le badge de cote BLEU d'un ticket Winamax donnait
      // « ParionsSport »). Un champ vide oblige à choisir ; un nom faux passe
      // inaperçu. Le menu « Bookmaker du ticket » est fait pour ça.
      ? ({ red: ['Winamax', 'Betclic'], orange: ['ZEbet', 'Betclic'], yellow: ['Bwin', 'Winamax'], green: ['Unibet', 'PMU'], blue: ['ParionsSport', 'Winamax'] })[dom[0]]
      : null;

    /* canvas OCR : agrandi si petit (capture passée par une messagerie), cap si géant, inversion si ticket sombre */
    // 16 millions de points : au-delà, le canevas d'un iPhone reste vide (longue capture défilante).
    const scale = Math.min(img.width < 1100 ? Math.min(1200 / img.width, 3.2) : (img.width > 2200 ? 2200 / img.width : 1), Math.sqrt(15e6 / (img.width * img.height)));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const x = c.getContext('2d', { willReadFrequently: true }), sombre = lum < 128;
    x.drawImage(img, 0, 0, c.width, c.height);
    // Point par point, pas avec « ctx.filter » : Safari l'ignore en silence, et sur iPhone la capture partait telle quelle (vu le 26/12).
    // Ticket sombre : la plus vive des trois couleurs, en négatif ; un « Perdu » rouge sur gris foncé reste lisible.
    const pts = x.getImageData(0, 0, c.width, c.height), d = pts.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = sombre ? 255 - Math.max(d[i], d[i + 1], d[i + 2]) : 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      d[i] = d[i + 1] = d[i + 2] = (v - 128) * 1.25 + 128;      // borné à 0–255 par le tableau
    }
    x.putImageData(pts, 0, 0);

    /* miniature preview (couleurs d'origine) */
    const p = document.createElement('canvas');
    const ps = Math.min(1, 480 / img.width);
    p.width = Math.round(img.width * ps);
    p.height = Math.round(img.height * ps);
    p.getContext('2d').drawImage(img, 0, 0, p.width, p.height);

    return { canvas: c, preview: p.toDataURL('image/jpeg', 0.8), colorCandidates };
  }

  /* ── Dictionnaires ──────────────────────────── */
  const BOOK_WORDS = [
    ['winamax', 'Winamax'], ['betclic', 'Betclic'], ['unibet', 'Unibet'],
    ['parionssport', 'ParionsSport'], ['parions sport', 'ParionsSport'], ['fdj', 'ParionsSport'],
    ['pmu', 'PMU'], ['zebet', 'ZEbet'], ['bwin', 'Bwin'], ['netbet', 'Netbet'],
    ['vbet', 'Vbet'], ['olybet', 'Olybet'], ['stake', 'Stake'], ['1xbet', '1xBet'],
    ['pinnacle', 'Pinnacle'], ['bet365', 'Bet365'], ['genybet', 'Genybet'], ['france pari', 'France Pari']
  ];
  const SPORT_WORDS = [
    [/\bfoot(ball)?\b/i, 'Football'], [/\btennis\b/i, 'Tennis'],
    [/\bbasket(ball)?\b/i, 'Basketball'], [/\brugby\b/i, 'Rugby'],
    [/\bhandball\b/i, 'Handball'], [/\bhockey\b/i, 'Hockey'],
    [/\bbaseball\b/i, 'Baseball'], [/\bmma\b|\bufc\b/i, 'MMA'], [/\bboxe\b/i, 'Boxe'],
    [/volley/i, 'Volleyball'], [/e-?sport|counter.strike|\bcs2\b|valorant|league of legends/i, 'eSport'],
    [/\bgolf\b/i, 'Golf'], [/formule 1|\bf1\b/i, 'F1'], [/fléchettes|\bdarts?\b/i, 'Fléchettes'], [/\bpadel\b/i, 'Padel']
  ];
  const COMP_SPORT = [
    [/liga (?:acb|endesa)/i, 'Basketball'],
    [/ligue [12]\b|premier league|\b(?:la ?)?liga\b|serie a|bundesliga|ligue des champions|champions league|europa league|ligue europa|coupe de france|\bcan\b/i, 'Football'],
    [/\batp\b|\bwta\b|wimbledon|roland[- ]garros|us open|open d'australie|australian open|challenger/i, 'Tennis'],
    [/\bnba\b|betclic [ée]lite|euroligue/i, 'Basketball'],
    [/top 14|pro d2|champions cup|six nations/i, 'Rugby'],
    [/\bnhl\b/i, 'Hockey'], [/\bnfl\b|super bowl/i, 'Football US'], [/\bmlb\b/i, 'Baseball'], [/\bufc\b/i, 'MMA'], [/starligue/i, 'Handball']
  ];
  const MARKET_SPORT = [
    [/1n2|mi-temps|buteur|corner|carton|clean sheet|les deux équipes/i, 'Football'],
    [/\bsets?\b|jeux? décisif|tie.?break|doubles? fautes?|(?:^|[^s ] ?|(?:d|l)es |plus |moins |\d )aces?\b|(?:^|(?:nombre|total) (?:total )?(?:de )?|\d )breaks?\b(?! (?:de \d|le plus))/im, 'Tennis'],
    [/rebonds?|passes? décisives?|paniers|double[- ]double|triple[- ]double/i, 'Basketball'],
    [/\bessais?\b/i, 'Rugby'], [/touchdowns?|\byards?\b/i, 'Football US'], [/home ?runs?|strike ?outs?/i, 'Baseball'], [/\bkills?\b/i, 'eSport'],
    [/\brounds?\b|\bko\b/i, 'MMA'],
    [/\bbuts?\b|passeurs? décisi|tirs? cadrés?/i, 'Football']
  ];
  const MARKET_HINT = /vainqueur|r[ée]sultat|1n2|plus de|moins de|\bover\b|\bunder\b|handicap|score exact|nombre de|buteur|double chance|les deux|mi-temps|\btotal\b|marge|[ée]cart|\bsets?\b|\bjeux?\b|\bbuts?\b|points?|corners?|cartons?|qualifi|passeurs?|\bpasses?\b|marqueurs?|\bessais?\b|rebonds?|\btirs?\b|touchdowns?|\byards?\b|r[ée]ceptions?|paniers?|\bcontres?\b|(?:double|triple)[- ]double|home ?runs?|strike ?outs?|\bkills?\b|(?:^|d['’]|\d\+? |[:–-] ?)aces?\b|doubles? fautes?|\bbreaks?\b|performance|\bjoueurs?\b|rembours[ée]+ si|tie.?break|\bprochaine?\b|m[ée]thode de|clean ?sheet|p[ée]nalt(?:y|ies)|[ée]quipe (?:avec|qui)|sans encaisser/i;
  // Une ligne qui dit le choix (« Plus de 24,5 », « 2 ou plus »), pas le nom d'un marché (« Nombre de buts », « Plus/Moins de 2,5 »).
  const CHOIX = /(?:^|[\s:(–-])(?:(?:plus|moins|\+|-)\s?de|over|under|au moins|\+)\s*\d|\d\s*(?:\+|ou plus|ou moins)(?:\s|\)|$)/i;
  const PLUS_MOINS = /plus\s*(?:\/|ou)\s*moins|over\s*\/\s*under/i;
  // « Total de points » est un marché ; « Total 10,00 € », la fin du ticket.
  const TOTAL_JOUE = /^[^A-Za-zÀ-ÿ0-9]*total\s+(?:de\s+|des\s+|d['’])?(?:buts?|points?|jeux|sets?|essais?|corners?|cartons?|tirs?|rebonds?|passes?|touchdowns?|yards?|manches?|rounds?|kills?|maps?|aces?|doubles? fautes?|breaks?|du match|pair|impair)\b/i;
  // Le nom d'un marché commence par là ; un choix, par une équipe, un joueur ou un nombre (« Sinner −3,5 jeux »).
  const MARCHE = /^(?:le |la |les )?(?:r[ée]sultat|vainqueur|gagnant|nombre|total|handicap|score|buteur|marqueur|passeur|premier|1er|double chance|(?:2|deux) équipes|rembours|points?|rebonds?|passes?|paniers?|tirs?|yards?|touchdowns?|r[ée]ceptions?|contres?|essais?|cartons?|corners?|buts?|jeux|sets?|kills?|coups sûrs|home ?run|strike ?out|(?:double|triple)[- ]double|aces?(?! de las)|doubles? fautes?|breaks?|performance|joueur|mi-temps|qualifi|[ée]cart|marge|tie.?break|gagne au moins|prochaine?|derniers?|(?:derni[èe]re|(?:1|premi)[èe]?re) [ée]quipe|[ée]quipe (?:avec|qui)|m[ée]thode|clean ?sheet|p[ée]nalt(?:y|ys|ies)|prolongation|fin du combat|course à|reste d[eu]|temps restant)(?![a-zà-ÿ])/i;
  // Lignes du ticket qui ne disent rien du pari : statut, navigation, date seule, précisions de règlement.
  const BRUIT = /^(?:modifier(?:[li/]?ajouter)?|edit|statut|jouer comporte|18 ?\+$|(?:votre |mon |ton )?paris? (?:pris|plac[ée]|valid[ée]|enregistr[ée]|accept[ée]|gratuit|du jour|en cours|n[°o])|bonne chance|(?:super|grosse|maxi|m[ée]ga) ?(?:cote|boost)|(?:à|a) venir$|(?:à|a) (?:scanner|valider) avant|journée \d|saison r[ée]guli[èe]re|cash ?-?out|d[ée]tails? d[ue]|offre (?:de |sp[ée]ciale)|ajouter|add to|partager|share|suivre|voir (?:le |mon )?(?:pari|ticket|d[ée]tails?|match)|my bets|settled|open bets|live now|mes paris|en cours|termin[ée]s?|historique|gagnés?|perdus?|validés?|annulés?|remboursés?(?! si)|ticket|pari n|réf|n°|hors prolongations?|prolongations? (?:incluses?|comprises?)|(?:incl(?:uding|\.)?|excl(?:uding|\.)?) (?:overtime|ot)|temps réglementaire|multiplex|(?:(?:lun|mar|mer|jeu|ven|sam|dim)[a-zé]*\.?\s+)?\d{1,2}(?:\/\d{1,2}|\s+(?:janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec)))(?![a-zà-ÿ])/i;
  // Plusieurs choix sur un même match, vendus sous une seule cote.
  const SUR_MESURE = /\bmy ?(?:match|combi|bet)|bet ?builder|(?:créa|crea|mon|même) ?(?:pari|combi|match)|sur[- ]mesure/i;

  /* ── Parseur texte → pari ───────────────────── */
  const num = s => parseFloat(String(s).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.'));
  const localISO = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  // « Plus de 2,25 », « -0,75 » : une ligne de pari, pas une cote.
  const LIGNE_AVANT = /(?:(?:plus|moins|[+\-−–])\s?de\s*|(?:over|under)\s*|(?:^|[(\s])[+\-−–])$/i;
  function oddsInLine(l) {
    // Pas de lookbehind : un iPhone d'avant iOS 16.4 refuserait tout le fichier.
    return [...l.matchAll(/(^|\D)(\d{1,3}[.,]\d{2})(?!\d)(?!\s*[€%])/g)]
      .filter(m => !LIGNE_AVANT.test(l.slice(0, m.index) + m[1]))
      .map(m => num(m[2])).filter(v => v >= 1.01 && v <= 150);
  }
  /** L'intitulé d'une cote, pas « Cote d'Ivoire ». */
  const COTE = /^\W*cotes?(?![a-zà-ÿ]|\s*d['’]\s*i)/i;
  const uneCote = (l, o) => o.length ? (/au lieu de/i.test(l) ? o[0] : o[o.length - 1]) : null;

  const PARTICULE = /^(?:de|van|von|del|di|da|dos)$/;      // « de Minaur », « van Assche »
  /* nettoyage des fragments : bruit d'icônes OCR, jetons parasites, dates/heure en fin */
  const cleanFrag = s => {
    let t = String(s)
      // Symboles/icônes en tête (©, ®, ✕…), mais pas le signe de « + de 24,5 » ou de « -5,5 ».
      .replace(/^[^0-9A-Za-zÀ-ÿ(]+/, (m, i, tout) => /[+\-−–]\s?$/.test(m) && /^(?:de\s+)?\d+(?:[.,]\d|(?=\s*(?:pts?|points?|buts?|jeux|sets?)))/i.test(tout.slice(m.length)) ? m.slice(-1).trim() || m.trim().slice(-1) + ' ' : '')
      .replace(/^([a-zà-ÿ]{1,3})\s+(?=[A-ZÀ-Ý])/, (m, mot, i, tout) => PARTICULE.test(mot) && !campsDe(tout.slice(m.length)).some(x => !BK.Sports.individuel(x.sport)) ? m : '')   /* jeton minuscule court parasite ("sie", "ee"…), pas « de Minaur » */
      .replace(/\b(?:auj\.?|aujourd'?hui|demain)\b.*$/i, '')    /* date relative en fin de ligne */
      .replace(/\s\d{1,2}[:h]\d{2}\b.*$/, '')                  /* heure en fin de ligne */
      // Ponctuation orpheline en fin, mais pas le « + » de « 25+ ».
      .replace(/[^\wÀ-ÿ).%€!?]+$/, (m, i, tout) => /^\s?\+/.test(m) && /\d$/.test(tout.slice(0, i)) ? '+' : '')
      .trim();
    return t;
  };
  const sansDate = s => s.replace(/\s+(?:(?:lun|mar|mer|jeu|ven|sam|dim)[a-zé]*\.?\s+)?(?:le\s+)?\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?|\s+(?:janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec)[a-zé]*\.?)(?![\da-zà-ÿ]).*$/i, '');
  const stripOdds = s => {
    let t = s, m;
    while ((m = t.match(/(^|\D)\d{1,3}[.,]\d{2}\s*$/)) && !LIGNE_AVANT.test(t.slice(0, m.index) + m[1])) t = t.slice(0, m.index) + m[1];
    return t.trim();
  };

  const TYPE_WORD = /^(?:paris?\s+)?(simple|singles?|combinés?|systèmes?|live|en direct|freebets?|boost(?:ée?)?)(?![a-zà-ÿ])/i;   // « Pari simple » : en-tête, pas un choix (« Liverpool » en est un)
  // La moitié d'une ligne « X - Y » qui n'est pas un camp : un sport, une compétition, une phase (« Football - Ligue 1 », « ATP Doha - 1/8 de finale »).
  const PAS_CAMP = new RegExp('^(?:(?:foot(?:ball)?|tennis|basket(?:-?ball)?|rugby(?: à xv)?|hand(?:ball)?|hockey(?: sur glace)?|volley(?:-?ball)?|baseball|mma|boxe|e-?sports?|golf|padel|cyclisme|formule 1|f1|mes paris|en cours|terminés?|gagné|perdu|remboursé|annulé|autres?|matchs?|(?:(?:simples?|doubles?) )?(?:hommes|femmes|messieurs|dames)|doubles? mixtes?)' +
    '|(?:ligue [12]|premier league|la liga|liga|serie a|bundesliga|ligue des champions|champions league|ligue europa|europa league|ligue conf[ée]rence|coupe|championnat|wnba|nba|nfl|nhl|mlb|ufc|atp|wta|itf|challenger|top 14|pro d2|euroligue|eurocoupe|betclic [ée]lite|saison|journ[ée]e|phase|poule|groupe|play-?offs?|finale|demi-?finales?|quarts?(?: de finale)?(?![- ]?temps)|huiti[èe]mes?|1\\/\\d+|match \\d|[1-9](?:er|e)? tour|tour \\d)(?![a-zà-ÿ]).*)$', 'i');

  /* lignes "affiche" (Équipe A - Équipe B) */
  const matchLine = l => {
    if (/€/.test(l) || MARKET_HINT.test(l) || /[·•]|[-–—]\s?de\s*\d/.test(l) || TYPE_WORD.test(l)) return null;   // « Rudy Gobert - de 12,5 » : un choix
    const m = l.match(/^(.{2,40}?)\s+(?:-|–|—|vs\.?)\s+(.{2,40})$/i);
    if (!m) return null;
    if (/^[\d\s.,]+$/.test(m[1]) && /^[\d\s.,]+$/.test(m[2])) return null; /* score */
    const a = cleanFrag(sansDate(m[1])), b = cleanFrag(sansDate(m[2]));
    if (!a || !b || PAS_CAMP.test(a) || PAS_CAMP.test(b) || [a, b].some(x => CHOIX.test(x) || /^[+\-−–]/.test(x))) return null;
    // « s paume e530 - measoerazs » : un bouton lu de travers, pas deux noms.
    if (!/[A-ZÀ-Ý]/.test(a + b) && !camp(a) && !camp(b)) return null;
    return (a + ' - ' + b).replace(/\s+/g, ' ').trim();
  };

  /* ── Remise au propre ───────────────────────── */
  // Ce qu'un écran ajoute au ticket : l'heure et la batterie, les onglets, les puces et les logos lus comme des lettres
  // (« O », « (es) »), une affiche coupée au bord, deux équipes l'une sous l'autre, les intitulés sur une ligne et les
  // montants dessous. On remet ces lignes comme sur un ticket écrit ; ce qu'elles disent du pari n'est pas touché.
  const norme = s => BK.U.normName(s);
  let LONGS = null;
  const VUS = new Map();
  /** Les camps (équipes, joueurs) connus qui s'écrivent ainsi ; un nom long passe avec une ou deux lettres mal lues. */
  function campsDe(t) {
    const n = norme(t), cle = /^[A-Z]{2,4}(?: |[A-Z][a-z])|[a-zà-ÿ][A-ZÀ-Ý]/.test(t) ? t : n;      // « TOR Raptors » : la ville en majuscules
    if (!BK.Noms || !n) return [];
    if (VUS.has(cle)) return VUS.get(cle);
    const max = n.length > 15 ? 2 : 1;
    let l = BK.Noms.connus(cle).filter(x => x.genre === 'camp');
    // « ParisSG », « PHXSuns » : l'espace pas lue.
    const colle = String(t).replace(/^(?:[A-Z][o0][A-Z]|[o0][A-Z]{2})(?= ?[A-Z][a-z])/, s => s.replace(/[o0]/, 'O'))
      .replace(/([a-zà-ÿ])([A-ZÀ-Ý])/g, '$1 $2').replace(/^([A-Z]{2,4})([A-Z][a-z])/, '$1 $2');
    if (!l.length && colle !== t) l = BK.Noms.connus(colle).filter(x => x.genre === 'camp');
    if (!l.length && n.length > 9) {
      if (!LONGS) LONGS = BK.Noms.publics().filter(x => x.genre === 'camp').map(x => [norme(x.nom), x]).filter(x => x[0].length > 9);
      // « New York Rangers 2 » : un score, pas une lettre de trop.
      const fin = (n.match(/ \d{1,3}$/) || [''])[0];
      l = LONGS.filter(x => Math.abs(x[0].length - n.length) <= max && (!fin || x[0].slice(-fin.length) === fin) && BK.Noms.ecart(n, x[0], max) <= max).map(x => x[1]);
    }
    if (VUS.size > 4000) VUS.clear();
    VUS.set(cle, l);
    return l;
  }
  /** « TOR Raptors » → « Toronto Raptors » : le nom entier. « LA Lakers », « NY Knicks » : tout le monde l'écrit ainsi, il reste. */
  const ecrit = (t, l) => l.length && ((/^(?!LA |NY )[A-Z]{2,4}(?: |[A-Z][a-z])/.test(t) && l.length === 1 && l[0].ligue) || (/[a-zà-ÿ][A-ZÀ-Ý]/.test(t) && !(' ' + norme(l[0].nom) + ' ').includes(' ' + norme(t).replace(/(?:^| )[a-z](?= |$)/g, '').trim() + ' '))) ? l[0].nom : t;
  /** Les joueurs de sport collectif connus dont la ligne dit le nom. */
  function joueursDe(l) {
    if (!BK.Noms) return [];
    const m = norme(l).split(' ');
    for (let n = 3; n; n--) for (let i = 0; i + n <= m.length; i++) {
      const r = n > 1 || m[i].length > 4 ? BK.Noms.connus(m.slice(i, i + n).join(' ')).filter(x => x.genre === 'joueur') : [];
      if (r.length) return r;
    }
    return [];
  }
  const LOGO = /^(?:[^A-Za-zÀ-ÿ\d]+|\(?[A-Za-zÀ-ÿ&€£$]{1,3}\)?)$/;
  const INITIALES = /^(?:[A-ZÀ-Ý]\.-?){1,3}$/;      // « J. Sinner », « Struff J.-L. »
  /** Le camp que dit ce bout de ligne, sans le logo lu à côté (« (es) Golden State Warriors GS ») : {nom, l}, ou null. */
  function camp(t) {
    // « Pau - Troyes » : deux équipes, pas un nom et son logo.
    const deux = /^(.{2,}?)\s+(?:[-–—\/@]|vs?\.?|contre)\s+(.{2,})$/i.exec(t);
    if (deux && campsDe(deux[1]).length && campsDe(deux[2]).length) return null;
    const m = cleanFrag(t).split(' ').filter(Boolean);
    for (let n = 0; n < 4; n++) for (let a = 0; a <= n; a++) {
      const z = n - a, mots = m.slice(a, m.length - z);
      const cote = m.slice(0, a).concat(m.slice(m.length - z)), pts = cote.some(w => INITIALES.test(w));
      if (a > 2 || z > 2 || !mots.length || !cote.every(w => LOGO.test(w) || INITIALES.test(w))) continue;
      const l = campsDe(mots.join(' ')).filter(x => !pts || BK.Sports.individuel(x.sport));      // « J. Lens » n'est pas Lens
      if (!l.length) continue;
      const init = l[0].nom.split(' ').map(w => w[0]).join(''), seul = BK.Sports.individuel(l[0].sport);
      // « FC Metz », « LA Lakers », « F Cerundolo », « Lyon (F) » : ces lettres sont au nom, pas au logo.
      const sien = w => INITIALES.test(w) || /^[A-Z]{1,3}$/.test(w) && (seul || (w.length > 1 && (init.indexOf(w) !== 0 || norme(mots.join(' ')) !== norme(l[0].nom))));
      // « SINNER J » : l'initiale derrière le nom seul d'un joueur (« Jannik Sinner O » : un logo).
      const fin = m.slice(m.length - z), complet = l.some(x => norme(x.nom) === norme(mots.join(' ')));
      const derriere = fin.filter(w => INITIALES.test(w) || (seul && !complet && /^[A-ZÀ-Ý]$/.test(w) && (!/[OQ]/.test(w) || l.some(x => norme(x.nom)[0] === w.toLowerCase()))));
      if (fin.some(w => derriere.indexOf(w) === -1 && /^\(?(?:[FHW]|II|B|U\d\d)\)?$/.test(w))) return null;
      return { nom: ecrit(m.slice(0, a).filter(sien).concat(mots, derriere).join(' '), l), l };
    }
    return null;
  }
  const memeSport = (a, b) => a.l.some(x => b.l.some(y => x.sport === y.sport && x.nom !== y.nom)) && !a.l.some(x => b.l.indexOf(x) !== -1);

  const NAV = /^(?:accueil|live|direct|en|cours|encours|mes|mon|qr|codes?|paris?|compte|profil|termin[ée]e?s?|historique|sports?|casino|poker|turf|promos?|promotions?|offres?|menu|rechercher?|panier|favoris|tous|toutes|gagn[ée]s|perdus|calendrier|missions?|virtuels?|hippique|grilles?|solde|aide|actus?|statistiques?|parier)$/i;
  const NAV_SUR = /accueil|compte|profil|\bmenu\b|encours|en cours|termin[ée]e?s\b|mes paris|mon panier|qr codes?|historique|casino|poker|promo|recherche/i;
  function navigation(l) {
    const m = l.replace(/[^A-Za-zÀ-ÿ]+/g, ' ').trim().split(' ').filter(w => w.length > 1);
    return m.length > 1 && !/\d/.test(l) && NAV_SUR.test(l) && m.every(w => NAV.test(w));
  }
  /* Le décor de l'écran. Rien de cela n'est un pari : « Orange F » n'est pas une équipe, « PARCE QU'UN PARIEUR DOIT SAVOIR… » n'est pas un marché. */
  const OPERATEUR = /^\W{0,3}(?:orange(?:\s(?:[fb]|france))?|(?:f[\s-])?sfr|free(?:\smobile)?|bouygues(?:\st[ée]l[ée]com|\stel)?|bytel|b\s?&\s?you|sosh|red by sfr|(?:la\s)?poste mobile|nrj mobile|lebara|lyca\s?mobile|prixtel|coriolis|syma|proximus|telenet|voo|swisscom|sunrise|vodafone|movistar|t-mobile|telekom|(?:aucun|pas de) (?:service|r[ée]seau)|sos(?: uniquement)?)(?![A-Za-zÀ-ÿ])/i;
  const AVANT_L_HEURE = /\b(?:auj|aujourd|demain|hier|ce soir|lun|mar|mer|jeu|ven|sam|dim|live|direct|d[ée]but|avant|valider|scanner|match)(?![a-zà-ÿ]{5})/i;
  /** La barre du téléphone, tout en haut : « 21:47 5G 87 », « Orange F 11:55 (( 88 », ou ce qu'il en reste (« Orange F - R. »). */
  function barre(l, i) {
    if (i > 1 || /[€·•]/.test(l)) return false;
    if (/^\W{0,3}\d{1,2}[:h]\d{2}(?!\d)/.test(l)) return !/[A-Za-zÀ-ÿ]{5}/.test(l);
    const o = OPERATEUR.exec(l), reste = o && l.slice(o[0].length), h = /^\W{0,3}([A-Za-zÀ-ÿ][^\d:]{1,18}?)\s+\d{1,2}[:h]\d{2}(?!\d)\s*(\S.*)$/.exec(l);
    if (o) return !(/\d{1,2}[:h.]\d{2}(?!\d)/.test(reste) ? /[A-Za-zÀ-ÿ]{5}/ : /[A-Za-zÀ-ÿ]{3}/).test(reste);
    // Un opérateur d'ailleurs : son nom, l'heure, puis des dessins, « 5G », la batterie. Jamais une équipe, une compétition ou un jour.
    return !!h && !/[-–—/]/.test(h[1]) && !/[A-Za-zÀ-ÿ]{3}/.test(h[2].replace(/\b(?:lte|vpn|wi-?fi)\b/gi, '')) && !AVANT_L_HEURE.test(h[1]) && !camp(h[1]) && !PAS_CAMP.test(h[1]) && !COMP_SPORT.concat(SPORT_WORDS).some(([re]) => re.test(h[1]));
  }
  // Le bandeau que la loi impose à toutes les applis françaises : plusieurs phrases existent, le site et le numéro de téléphone y sont toujours.
  const PREVENTION = /joueurs?\s?[-–. ]\s?info|\b09\W{0,3}74\W{0,3}75\b|non\s?surtax|^\W*surtax\S*$|\bun parieur\b|quitter le jeu|jouer comporte|jeux? d\s?['’]?\s?argent|pertes? d\s?['’]?\s?argent|conflits? famili|endettement|isolement|d[ée]pendance|nos conseils|parieur doit|^\W*parce qu\W{0,2}un\W*$|savoir quand|rendez\W{0,2}vous sur\W*$|pour [êeé]tre aid[ée]|appelez le\W*(?:\d|$)|^\W*(?:gouvernement|libert[ée]|fraternit[ée])\W*$|libert[ée]\W+[ée]galit[ée]|[ée]galit[ée]\W+fraternit[ée]/i;
  // L'appli Parions Sport autour d'un pari préparé (« Mes QR codes »).
  const AUTOUR = /^\W*notifications?(?:\s\S{1,3}){0,2}\W*$|[êeé]tre alert[ée]|^\W*(?:(?:fin )?de )?(?:validit[ée] )?de mes paris\W*$|^\W*repartir de ce pari(?![a-zà-ÿ])|^\W*(?:\S{1,3}\s+)?qr\s?codes?\W*$/i;
  /** Des mots tout en capitales, comme ceux du bandeau. Pas une affiche, un marché, une compétition. */
  const criee = l => { const t = l.replace(/[^A-Za-zÀ-ÿ]/g, ''); return t.length > 1 && t.replace(/[^A-ZÀ-Ý]/g, '').length > t.length * .8 && !/[€]|\d[.,]\d/.test(l) && !matchLine(l) && !MARKET_HINT.test(l) && !TYPE_WORD.test(l) && !COMP_SPORT.some(([re]) => re.test(l)); };
  /** Les lignes d'un écran, sans ce décor. */
  function sansDecor(L) {
    const hors = L.map((l, i) => barre(l, i) || PREVENTION.test(l) || AUTOUR.test(l) || navigation(l));
    // « Égalité », sous « Liberté » : la devise du bandeau. Seul, c'est un choix.
    L.forEach((l, i) => { if (/^\W*[ée]galit[ée]\W*$/i.test(l) && [L[i - 1], L[i + 1]].some(x => /^\W*(?:libert|fraternit|gouvernement)/i.test(x || ''))) hors[i] = true; });
    // Ses autres lignes : entre la première et la dernière reconnues, et la phrase juste au-dessus.
    const P = L.slice(0, 14).reduce((r, l, i) => PREVENTION.test(l) ? r.concat(i) : r, []);
    for (let i = P[0]; i < P[P.length - 1]; i++) if (criee(L[i])) hors[i] = true;
    for (let i = P[0] - 1; i >= 0 && P[0] - i < 4 && (hors[i] || (criee(L[i]) && L[i].split(/\s+/).length > 2)); i--) hors[i] = true;
    return L.filter((l, i) => !hors[i]);
  }

  function sansIcone(l) {
    let t = l.replace(/\s[|¦]\s(?=\d)/g, ' ').replace(/\s*[|¦]\s*$/, '').replace(/\s+\([a-zà-ÿ&€£$]{1,3}\)$/, '')
      .replace(/([^\d\s])\s+\(?[A-Za-z]{0,2}[&€£$#@©®][&€£$#@©®A-Za-z]{0,3}\)?$/, '$1').trim(), avant;
    do {
      avant = t;
      t = t.replace(/^[^0-9A-Za-zÀ-ÿ(+\-−–]+/, '')
        .replace(/^(?:[OoQ]|\([^()\s]{0,3}\)|[A-Za-z]?[&€£$#@©®][A-Za-z&€£$#@©®]?)\s+(?=[A-ZÀ-Ý+−–-]|\d+\s?\+)|^0\s+(?=[A-ZÀ-Ý])/, '');
    } while (t !== avant);
    return t;
  }
  const PUCE = /\s*[·•●∙]\s*|\s+[°|¦]\s+/;
  /** « NBA • Lakers - Warriors • Auj. 01:30 » : l'affiche sur sa ligne, le reste (compétition, date) sur une autre. */
  function puces(l) {
    if (!PUCE.test(l)) return [l];
    const p = l.split(PUCE).map(x => x.trim()).filter(Boolean), k = p.findIndex(x => enAffiche(x));
    // « TOR Raptors 102 | PHX Suns 98 » : une équipe de chaque côté du trait.
    const deux = k < 0 && p.length === 2 && deuxNoms(p.join(' '));
    if (deux) return [deux];
    if (k < 0) return p.length ? [p.join(' · ')] : [];
    const reste = p.filter((x, i) => i !== k);
    return (reste.length ? [reste.join(' · ')] : []).concat(p[k]);
  }
  const AFFICHE = /^(.{2,60}?)\s+(?:-|–|—|@|vs\.?|contre)(?:\s+(.{2,60}))?$/i;
  const nommable = t => !!t && /^(?:(?:de|van|von|de[nrl]|la|di|da|dos)\s+){0,3}(?:[A-ZÀ-Ý]|\d+(?:ers|\. ?[A-Z]))/.test(t) && !CHOIX.test(t) && !MARKET_HINT.test(t) && !TYPE_WORD.test(t) && !BRUIT.test(t) && !PAS_CAMP.test(t);
  /** « Lakers @ Warriors », « Lakers 112 - 108 Warriors », « Los Angeles Lakers - Golden State Warriors (es) » → « A - B », ou null. */
  const PAS_NOM = /^\W*(?:mises?|gains?|retours?|cotes?|total|solde|bonus|cash|paris?|scores?|combin[ée]s?|simples?|syst[èe]mes?|tickets?|s[ée]lections?)(?![a-zà-ÿ])/i;
  /** « Paris SG », « Cote d'Ivoire » : des équipes, avant d'être des mots du ticket. « Paris » tout seul est un onglet. */
  const motDuTicket = (t, rx) => rx.test(t) && (/^\W*paris?\W*$/i.test(t) || !camp(t.replace(/(?:\s+\d{1,3}){1,6}$/, '')));
  function enAffiche(l) {
    if (/[€·•:](?!\d)/.test(l) || TYPE_WORD.test(l) || MARKET_HINT.test(l.replace(/\scontre\s/i, ' '))) return null;
    // Le score au milieu (« 112 - 108 », « 6-4 6-3 »), ou derrière chaque nom.
    // « Grenoble 1 Red Star 0 » : un score derrière chaque nom, sur une ligne.
    for (const rx of [/^(.{2,40}?)(?:\s+\d{1,3}\s?[-–:\/]\s?\d{1,3}(?!\d))+\s+(.{2,40})$/, AFFICHE, /^([^\d€]{3,40}?)\s+\d{1,3}\s+([^\d€]{3,40}?)\s+\d{1,3}$/]) {
      const m = l.match(rx);
      if (!m || !m[2] || (rx !== AFFICHE && [m[1], m[2]].some(x => motDuTicket(x, PAS_NOM)))) continue;
      let a = cleanFrag(sansDate(m[1])), b = cleanFrag(sansDate(m[2])), A = camp(a), B = camp(b);
      if (/\s\d{1,3}$/.test(a) && /\s\d{1,3}$/.test(b) && !(A && B)) { a = a.replace(/\s+\d{1,3}$/, ''); b = b.replace(/\s+\d{1,3}$/, ''); A = camp(a); B = camp(b); }
      a = A ? A.nom : a; b = B ? B.nom : b;
      if (nommable(a) && nommable(b) && norme(a) !== norme(b)) return a + ' - ' + b;
    }
    return deuxNoms(l);
  }
  /** « NBA - Lakers - Warriors - Auj. 01:30 » : l'affiche d'un côté, le reste de l'autre. */
  function tirets(l) {
    const p = l.split(/\s+[-–—]\s+/);
    if (p.length < 3 || p.length > 5 || /[€·•]/.test(l)) return [l];
    for (let i = 0; i + 1 < p.length; i++) {
      const x = enAffiche(p[i] + ' - ' + p[i + 1]), reste = p.filter((y, j) => j !== i && j !== i + 1);
      if (x && reste.every(y => PAS_CAMP.test(y) || !cleanFrag(y) || /\d{1,2}[:h\/]\d{2}/.test(y))) return [reste.join(' · '), x];
    }
    return [l];
  }
  // Ce qu'un tableau de score ajoute aux deux noms : les scores, la période, l'horloge, un trait.
  const TABLEAU = /^(?:[\dO]{1,3}|\d{1,2}[:h.'’]\d{0,2}|(?:Q|QT|MT|P)[1-5]|[1-5](?:er|[èe]re|e|[èe]me|st|nd|rd|th)|QT|QTR|HT|MT|OT|AP|LIVE|DIRECT|(?:vs?|contre)\.?|[^A-Za-zÀ-ÿ\d]+)$/i;
  /** Les mots d'un tableau de score, sans les scores ; « 102Suns », « OSuns » et « RaptorsPHX Suns » décollés. */
  const motsTableau = l => l.replace(/_/g, ' ').replace(/(\d|(?:^|\s)O)(?=[A-ZÀ-Ý][a-zà-ÿ])/g, '$1 ').replace(/([a-zà-ÿ])(?=[A-Z]{2,4}(?:\s|[A-Z][a-z]))/g, '$1 ').split(' ').filter(w => w && !TABLEAU.test(w));
  /** « Los Angeles Lakers Golden State Warriors », « Lakers 112 108 Warriors », « TOR Raptors 56 PHX Suns 60 Q3 05:12 » : deux équipes connues du même sport, rien d'autre. */
  function deuxNoms(l) {
    const m = motsTableau(l);
    // « Lyon / Lille » est un choix (« mi-temps / fin de match »), pas une affiche.
    if (m.length < 2 || m.length > 9 || /[^\d\s]\s\/\s[^\d\s]/.test(l) || camp(l) || camp(m.join(' '))) return null;      // « Inter Milan 2 » : une seule équipe
    for (let i = 1; i < m.length; i++) {
      const A = m.slice(0, i).join(' '), B = m.slice(i).join(' '), a = campsDe(A), b = campsDe(B);
      if (a.length && b.length && memeSport({ l: a }, { l: b })) return ecrit(A, a) + ' - ' + ecrit(B, b);
    }
    return null;
  }

  const suiteOk = l => !!l && !/[€·•:]/.test(l) && !TYPE_WORD.test(l) && !BRUIT.test(l) && !MARKET_HINT.test(l) && /^[^\d+\-−–]/.test(l);
  /** Une affiche coupée par le bord de la carte (« Lakers - Golden State » / « Warriors ») revient sur une ligne. */
  function recoller(L) {
    const out = [];
    for (let i = 0; i < L.length; i++) {
      const deux = L[i + 1] && croise(L[i], L[i + 1]);
      if (deux) { out.push(deux); i++; continue; }
      const l = L[i], m = /[€·•]/.test(l) || TYPE_WORD.test(l) || MARKET_HINT.test(l.replace(/\scontre\s/i, ' ')) ? null : l.match(AFFICHE), prec = out[out.length - 1];
      // « Los Angeles Lakers » puis « - Golden State Warriors ».
      const d = l.match(/^(?:-|–|—|@|vs\.?|contre)\s+(\D.*)$/i);
      if (d && suiteOk(prec) && !oddsInLine(prec).length && !CHOIX.test(l) && (camp(prec) || camp(d[1]))) { out[out.length - 1] = prec + ' - ' + d[1]; continue; }
      if (!m) { out.push(l); continue; }
      let a = m[1], b = m[2] || '', reste = '';
      const cb = cleanFrag(b);
      if (suiteOk(L[i + 1])) {
        const mots = L[i + 1].split(' ');
        let n = Math.min(5, mots.length);
        // Même si « Minnesota » est déjà un nom : « Minnesota » + « Timberwolves » en est un plus long.
        while (n > 0 && !(cb ? campsDe(cb + ' ' + mots.slice(0, n).join(' ')).length : camp(mots.slice(0, n).join(' ')))) n--;
        // Pas un nom connu, mais la ligne s'arrête au milieu d'un nom (« Pau-Lacq- », « Sporting de »).
        if (!n && !camp(b) && (!b.trim() || /[-'’]$/.test(b.trim()) || /(?:^|\s)(?:de|du|des|la|le|les|saint|sainte|st)$/i.test(cb)) && nommable(cleanFrag(L[i + 1])) && !enAffiche(L[i + 1])) n = mots.filter(w => !/^\d+[.,]\d{2}$/.test(w)).length;
        if (n) { b = ((cb || '') + (/-$/.test(b.trim()) ? '-' : ' ') + mots.slice(0, n).join(' ')).trim(); reste = mots.slice(n).join(' '); i++; }
      }
      // « Los Angeles » puis « Lakers - Golden State Warriors ».
      if (suiteOk(prec) && !oddsInLine(prec).length && campsDe(prec + ' ' + cleanFrag(a)).length) a = out.pop() + ' ' + cleanFrag(a);
      out.push(b ? a + ' - ' + b : l);
      if (reste) out.push(reste);
    }
    return out;
  }
  /** Une ligne qui n'est qu'une équipe (et son score) : {nom, l, score}, ou null. */
  function equipe(l) {
    if (/[€·•:]/.test(l) || motDuTicket(l, /^\W*(?:mise|gain|cote|total|solde|bonus|cash|pari|score)/i) || oddsInLine(l).length || TYPE_WORD.test(l) || BRUIT.test(l) || MARKET_HINT.test(l) || PAS_CAMP.test(l)) return null;
    const c = camp(l), sans = l.replace(/(?:\s+\d{1,3}){1,6}$/, '');
    if (c || sans === l) return c && { nom: c.nom, l: c.l, score: false };
    // « Racing 92 17 » : un nombre à la fois, celui du nom reste.
    let d = null;
    for (let t = l; !d && t !== sans;) d = camp(t = t.replace(/\s+\d{1,3}$/, ''));
    const nom = cleanFrag(sans);
    return d ? { nom: d.nom, l: d.l, score: true } : nommable(nom) && !/\d|\s(?:[-–—\/@]|vs?\.?|contre)\s/i.test(nom) && nom.length > 2 ? { nom, l: null, score: true } : null;
  }
  /** Deux colonnes coupées : « Los Angeles 01:30 Golden State » puis « Lakers Warriors » → « Los Angeles Lakers - Golden State Warriors ». */
  function croise(l1, l2) {
    if (!suiteOk(l1.replace(/\d{1,2}[:h]\d{2}/, '')) || !suiteOk(l2) || oddsInLine(l1 + ' ' + l2).length) return null;
    // La deuxième ligne est déjà une affiche.
    const f = l2.match(AFFICHE);
    if (f && f[2] && camp(f[1]) && camp(f[2])) return null;
    const p = motsTableau(l1), q = motsTableau(l2);
    if (p.length < 2 || !q.length || p.length + q.length > 10) return null;
    // « TOR PHX Suns 98 » puis « Raptors 102 » : la deuxième ligne peut n'être qu'à l'une des deux.
    for (let i = 1; i < p.length; i++) for (let j = q.length; j >= 0; j--) {
      const a = p.slice(0, i).concat(q.slice(0, j)).join(' '), b = p.slice(i).concat(q.slice(j)).join(' '), A = campsDe(a), B = campsDe(b);
      if (memeSport({ l: A }, { l: B })) return ecrit(a, A) + ' - ' + ecrit(b, B);
    }
    return null;
  }
  // « J.-L. Struff », « de Minaur A. 6 4 » : un joueur, écrit avec son initiale.
  const NOM_J = "(?:(?:de|van|von|de[nrl]|la|di|da|dos)\\s)*[A-ZÀ-Ý][A-Za-zÀ-ÿ'’-]+(?:\\s[A-Za-zÀ-ÿ'’-]{2,}){0,2}", INIT_J = '(?:[A-ZÀ-Ý]\\.[\\s-]?){1,3}';
  const JOUEUR = new RegExp('^((?:' + INIT_J + NOM_J + '|' + NOM_J + '\\s' + INIT_J + '))(?:\\s*\\d{1,2}){0,6}$'), AU_TENNIS = /\btennis\b|\batp\b|\bwta\b|\bitf\b|challenger|wimbledon|roland[- ]garros|\bopen\b|\bsets?\b|\bjeux\b/i;
  const PERSONNE = /^(?:(?:de|van|von|de[nrl]|la|di|da|dos)\s){0,3}[A-ZÀ-Ý][A-Za-zÀ-ÿ'’-]+(?:\s[A-ZÀ-Ý][A-Za-zÀ-ÿ'’-]*){0,3}$/;
  const seulement = x => x.seul || !!(x.l && x.l.length && x.l.every(y => BK.Sports.individuel(y.sport)));
  /** Le ticket parle-t-il de tennis : un mot, ou un joueur connu sur sa ligne. */
  const auTennis = L => AU_TENNIS.test(L.join('\n')) || L.some(l => { const e = equipe(l); return e && seulement(e); });
  /** « Lyon / Lille » : l'affiche aussi, sauf dans un pari où c'est le choix (« mi-temps / fin de match », double chance), ou une paire de double. */
  function barres(L) {
    const texte = L.join('\n');
    if (!/\//.test(texte) || /double\s+chance|fin d[ue] match|mi-?\s?temps\s*\/|\bht\s*\/\s*ft\b|\bdoubles?\s+(?:messieurs|dames|mixtes?|hommes|femmes)/i.test(texte)) return L;
    const M = L.map(l => l.split(/(\s*[·•●∙]\s*)/)), P = [], tennis = auTennis(L);
    const camps = (x, y) => {
      const a = camp(x), b = camp(y), un = (c, t, v) => c || (JOUEUR.test(t) && !/\d$/.test(t) && (tennis || (v && seulement(v))) ? { nom: t.trim(), seul: true } : v && seulement(v) && PERSONNE.test(t) && nommable(t) ? { nom: t, seul: true } : null);
      const A = un(a, x, b), B = un(b, y, a);
      return A && B && (A.l && B.l ? memeSport(A, B) : seulement(A) && seulement(B) && norme(A.nom) !== norme(B.nom)) ? [A, B] : null;
    };
    M.forEach((p, i) => p.forEach((x, k) => {
      const s = sansDate(x).trim(), m = /^([^€]{2,40}?)\s+\/\s+([^€]{2,40})$/.exec(s) || /^([^\/€]{2,40})\/([^\/€]{2,40})$/.exec(s), c = m && !campsDe(s).length && camps(m[1], m[2]);
      if (c) P.push({ i, k, t: x.replace(s, c[0].nom + ' - ' + c[1].nom), noms: seulement(c[0]) && c.map(y => norme(y.nom)) });
    }));
    // Deux joueurs : un simple si l'un des deux est aussi le choix, ou si on ne joue pas le vainqueur ; sinon peut-être une paire de double.
    const paires = L.filter(l => /[A-Za-zÀ-ÿ.]\s*\/\s*[A-Za-zÀ-ÿ]/.test(l)).length > 1, gagne = /vainqueur|gagnant|victoire/i.test(texte);
    P.forEach(x => { if (!x.noms || (!paires && (!gagne || L.some((l, j) => j !== x.i && x.noms.some(n => (' ' + norme(l) + ' ').includes(' ' + n + ' ')))))) M[x.i][x.k] = x.t; });
    return M.map(p => p.join(''));
  }
  /** Au tennis, un joueur que l'outil ne connaît pas, à côté de son adversaire : c'est lui si l'un des deux est aussi le choix, ou si le marché
   *  juste dessous se passe d'un nom (« Nombre de jeux »).
   *  « Nouméa », « Jules Marie », « Holger Rune », puis « Jules Marie » : le match touche le marché, le tournoi est au-dessus. */
  const SANS_NOM = /^\W*(?:nombre|total|plus|moins|score|handicap|[ée]cart|tie-?break|les deux)(?![a-zà-ÿ])/i;
  function inconnus(l, E) {
    if (l.some(x => enAffiche(x))) return;
    const N = l.map(x => norme(x.replace(/\s+\d{1,3}[.,]\d{2}$/, ''))), tournoi = x => { const t = BK.Tournois && BK.Tournois.lire(x); return !!(t && (t.surface || t.cat || t.circuit)); };
    const personne = i => E[i] ? seulement(E[i]) : PERSONNE.test(l[i]) && nommable(l[i]) && !tournoi(l[i]) && !BOOK_WORDS.some(([w]) => norme(l[i]) === w);
    for (let i = 0, n; i < l.length; i = n + 1) {
      n = i;
      while (n < l.length && personne(n)) n++;
      for (let k = n - 2; k >= i; k--) {
        if (E[k] && E[k + 1]) break;
        if (N[k] === N[k + 1] || (!E[k] && !E[k + 1] && ![k, k + 1].every(j => / /.test(l[j]))) || (!N.some((x, j) => j !== k && j !== k + 1 && (x === N[k] || x === N[k + 1])) && !SANS_NOM.test(l[k + 2] || ''))) continue;
        [k, k + 1].forEach(j => { E[j] = E[j] || { nom: l[j], l: null, score: false, seul: true }; });
        break;
      }
    }
  }
  /** Deux équipes l'une sous l'autre : l'affiche. Trois noms différents sans score sont trois paris, pas un match. */
  function empiler(L) {
    // « Villefranche », « vs », « Quevilly » sur trois lignes : le match est dit, même entre deux inconnus.
    const l = [], dits = new Set(), nom = y => nommable(cleanFrag(y)) && !/[\d€:·•]/.test(y), tennis = auTennis(L), out = [];
    L.forEach((x, i) => {
      if (/^(?:vs\.?|v|x|@|contre)$/i.test(x) && i && L[i + 1] && [L[i - 1], L[i + 1]].every(y => equipe(y) || (/^(?:vs\.?|contre)$/i.test(x) && nom(y)))) dits.add(l.length - 1); else l.push(x);
    });
    // Un joueur que l'outil ne connaît pas, au tennis : son initiale le dit.
    const E = l.map(x => { const e = equipe(x), j = !(e && e.l) && tennis && JOUEUR.exec(x); return j ? { nom: j[1].trim(), l: null, score: /\d$/.test(x), seul: true } : e; });
    if (tennis) inconnus(l, E);
    dits.forEach(i => { [i, i + 1].forEach(j => { E[j] = E[j] || { nom: cleanFrag(l[j]), l: null, score: false }; }); });
    const annonce = (L.join('\n').match(/combin[ée]s?\D{0,3}(\d{1,2})(?!\s*[.,]\d)/i) || [])[1];
    const paire = i => {
      const a = E[i], b = E[i + 1];
      return !!(a && b && (dits.has(i) || (a.l && b.l ? memeSport(a, b) : ((a.score && b.score) || (seulement(a) && seulement(b))) && norme(a.nom) !== norme(b.nom))));
    };
    for (let i = 0; i < l.length; i++) {
      let n = i;
      while (E[n]) n++;
      const serie = E.slice(i, n), noms = new Set(serie.map(x => norme(x.l ? x.l[0].nom : x.nom)));
      const liste = !serie.some((x, j) => dits.has(i + j)) && noms.size === serie.length && !serie.some(x => x.score) && (serie.length > 2 ? serie.length % 2 || +annonce === serie.length : +annonce === 2 && !l.some(x => MARKET_HINT.test(x) || matchLine(x)));
      if (serie.length < 2 || liste) { do out.push(l[i]); while (++i < n); i--; continue; }
      for (; i < n; i++) {
        if (paire(i)) { out.push(E[i].nom + ' - ' + E[i + 1].nom); i++; }
        else out.push(l[i]);
      }
      i--;
    }
    return out;
  }
  // « Mise Gains potentiels » / « 10,00 € 18,50 € » : à chaque intitulé son montant.
  const INTITULE = /mises?(?:\s+totales?)?|mont(?:ant)? mis[ée]|cotes?(?:\s+totales?|\s+finales?)?|gains?(?:\s+(?:potentiels?|éventuels?|possibles?|nets?|totaux|total|bruts?|max(?:imum)?))*|retours?(?:\s+potentiels?)?|cash ?out|b[ée]n[ée]fices?(?:\s+nets?)?/gi;
  const intitules = l => l && !/\d/.test(l) && !l.replace(INTITULE, '').replace(/[^A-Za-zÀ-ÿ]+/g, '') && l.match(INTITULE) || null;
  /** Une ligne qui n'est que des nombres : [{v: '10,00', e: en euros}], ou null. */
  function nombres(l) {
    if (!l || /[A-Za-zÀ-ÿ]{3}/.test(l)) return null;
    const r = [], reste = l.replace(/(\d{1,3}(?:[ .]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s?(€|£|EUR|[EC](?![A-Za-z]))?/g, (m, v, e) => { r.push({ v, e: !!e }); return ''; });
    return r.length && !/[A-Za-zÀ-ÿ\d]{2}/.test(reste) ? r : null;
  }
  function montants(L) {
    const out = [], enEuros = L.some(l => /€/.test(l));
    for (let i = 0; i < L.length; i++) {
      const T = intitules(L[i]);
      let N = T && nombres(L[i + 1]), dessus = false;
      // Montants écrits au-dessus de leurs intitulés.
      if (T && !N && out.length && (N = nombres(out[out.length - 1])) && N.some(x => x.e) && N.length === T.length) dessus = true;
      // « Mise » suivi d'un nombre sans « € » quand les autres montants en ont un : une cote, pas la mise.
      if (!N || (enEuros && !N.some(x => x.e) && T.some(t => !/^cote/i.test(t)))) { out.push(L[i]); continue; }
      const euros = N.some(x => x.e), estCote = t => /^cote/i.test(t);
      const argent = T.filter(t => !estCote(t)), eu = N.filter(x => euros ? x.e : !/[.,]\d{2}$/.test(x.v) || T.length === N.length);
      const lignes = N.length === T.length && T.every((t, k) => !euros || estCote(t) !== N[k].e) ? T.map((t, k) => t + ' ' + N[k].v + (estCote(t) ? '' : ' €'))
        : argent.length && argent.length === eu.length ? argent.map((t, k) => t + ' ' + eu[k].v + ' €').concat(N.filter(x => eu.indexOf(x) === -1 && /^\d{1,3}[.,]\d{2}$/.test(x.v)).slice(0, 1).map(x => 'Cote totale ' + x.v)) : null;
      if (!lignes) { out.push(L[i]); continue; }
      if (dessus) out.pop(); else i++;
      out.push(...lignes);
    }
    return out;
  }
  // Certains bookmakers écrivent la monnaie devant (« €8.00 »), et des mots anglais. « Stake » suivi d'un montant est la mise, pas le bookmaker.
  const ANGLAIS = [
    [/\b(?:potential|possible|est(?:imated|\.)?|total)\s+(?:returns?|winnings?|pay ?outs?)\b/gi, 'Gains potentiels'],
    [/\bto return\b|^\W*(?:returns?|pay ?outs?)(?=\W*(?:\d|€|cash ?out|$))/gi, 'Gains potentiels'],
    [/\b(?:total )?stakes?(?=\W*(?:\d|€|gains|cote|odds|to return))/gi, 'Mise'],
    [/\btotal odds\b/gi, 'Cote totale'], [/\bodds(?=\W*(?:\d|$|gains|to return))/gi, 'Cote']
  ];
  const enFrancais = l => ANGLAIS.reduce((t, x) => t.replace(x[0], x[1]),
    // Monnaie devant : seulement si la ligne commence ainsi. « 10,00 € 1,85 18,50 € » l'a derrière.
    /^[^\d€]*€\s?\d/.test(l) ? l.replace(/€\s?(\d{1,3}(?: \d{3})+[.,]\d{2}|\d{1,6}[.,]\d{2})(?!\d|\s?€(?!\s?\d))/g, '$1 €') : l);

  /* La mise dans le titre du ticket : « 8.00€ Simple », « 5.00€ Double », « 2,00 € Créateur de paris » : la mise, puis le type, sans le mot « Mise ».
     Remise en deux lignes, sous une marque qui dit où commence chaque ticket d'une page « Mes paris ». */
  const MARQUE = '— Ticket —', SOU = '(?:€|£|EUR(?![a-z])|[EC](?![A-Za-zÀ-ÿ\\d]))';
  const TETE = new RegExp('^\\W{0,3}?(' + SOU + '\\s?)?(\\d{1,3}(?: \\d{3})+(?:[.,]\\d{2})?|\\d{1,6}(?:[.,]\\d{1,2})?)\\s?(' + SOU + '|6(?=\\s))?\\s+(?:paris?\\s+)?' +
    '(simples?|singles?|doubles?|triples?|trebles?|quadruples?|quintuples?|(\\d{1,2})\\s?[-– ]?\\s?(?:folds?|s[ée]lections?)|combin[ée]s?|accumulat(?:or|eur)s?|cr[ée]ateur(?: de)? paris?|bet ?builders?)(?![A-Za-zÀ-ÿ])(.*)$', 'i');
  const COMBIEN = { d: 2, t: 3, quad: 4, quin: 5 };
  function tetes(L) {
    const dite = L.some(l => /(?:^|[^a-zà-ÿ])(?:mise|stake)(?![a-zà-ÿ])/i.test(l)), type = l => !!l && TYPE_WORD.test(l) && l.length < 30, out = [];
    for (let i = 0; i < L.length; i++) {
      // Un nombre seul juste au-dessus de « Modifier le pari » : la mise, même si la monnaie ou le type n'ont pas été lus.
      const m0 = /^\W*(?:modifier|edit)(?![a-zà-ÿ])/i.test(L[i + 1] || '') && !dite && /^\W{0,3}(simples?\s+|singles?\s+)?\W{0,2}(\d{1,6}[.,]\d{2})\s?[€£EC6]?\W*$/i.exec(L[i]);
      if (m0) { out.push(MARQUE, ...(m0[1] ? ['Simple'] : []), 'Mise ' + m0[2] + ' €'); continue; }
      // Le montant et le type lus sur deux lignes.
      const deux = /^\W{0,3}(?:[€£]\s?\d{1,6}[.,]\d{2}|\d{1,6}[.,]\d{2}\s?[€£])\W*$/.test(L[i]) && type(L[i + 1]) && !(out.length && intitules(out[out.length - 1])) && !dite;
      const m = TETE.exec(deux ? L[i] + ' ' + L[i + 1] : L[i]), sou = m && (m[1] || m[3]);
      // « 1,85 Simple » : sans monnaie, une cote, sauf si rien d'autre ne dit la mise. « 1,85 Double chance » : un marché.
      if (!m || (!sou && (dite || !/[.,]\d{2}$/.test(m[2]))) || /^\s*[a-zà-ÿ]/i.test(m[6])) { out.push(L[i]); continue; }
      if (deux) i++;
      const t = m[4].toLowerCase(), n = m[5] || COMBIEN[t[0] === 'q' ? t.slice(0, 4) : t[0]] || (/\(?(\d{1,2})\)?\s*$/.exec(/[.,]\d/.test(m[6]) ? '' : m[6]) || [])[1];
      out.push(MARQUE, (/^s/.test(t) ? 'Simple' : /^cr|^bet/.test(t) ? 'Bet Builder' : 'Combiné' + (n ? ' ' + n : '')) + (/\d[.,]\d{2}\W*$/.test(m[6]) && !/€/.test(m[6]) ? ' ' + m[6].trim() : ''), 'Mise ' + m[2] + ' €');
    }
    return out;
  }

  /* Match en direct : « QT3 04:12 », « 2e mi-temps 67' », « Set 2 » disent où en est le match, pas sur quoi on parie.
     « Vainqueur du match » sous « QT3 » se lisait « vainqueur du 3e quart-temps ». */
  const RANG = "(?:[1-5]\\s?(?:er|[èe]re|re|[èe]me|e|nde?|st|rd|th)?|premi[èe]re?|deuxi[èe]me|seconde?|troisi[èe]me|quatri[èe]me)";
  const MORCEAU = '(?:quart(?:-?\\s?temps)?|qt|mi-?\\s?temps|mt|p[ée]riode|tiers(?:-?\\s?temps)?|tt|set|manche|map|round|quarter|half|period)';
  const PHASE = '(?:' + RANG + '\\s?' + MORCEAU + '|(?:quart(?:-?\\s?temps)?|qt|q|mi-?\\s?temps|mt|h|p[ée]riode|p|tiers|set|s|manche|map|round|quarter|period)\\s?[1-5]' +
    '|mi-?\\s?temps|mt|ht|half-?\\s?time|pause|prolongations?|ot|overtime|(?:s[ée]ance de )?tirs au but|tab)';
  const CHRONO = "(?:\\d{1,3}(?:\\s?\\+\\s?\\d{1,2})?\\s?(?:['’′`´]|min(?:utes?)?(?![a-zà-ÿ]))|\\d{1,3}:\\d{2}|0\\d[.h]\\d{2})";
  const ETAT = new RegExp("^\\W*(?:" + PHASE + "\\W*" + CHRONO + "|" + CHRONO + "\\W*" + PHASE + "|\\d{1,3}(?:\\s?\\+\\s?\\d{1,2})?\\s?['’′`´])\\W*$", 'i');
  const PHASE_SEULE = new RegExp('^\\W*' + PHASE + '(?:\\W+\\d{1,2}\\s?[-–]\\s?\\d{1,2}(?:\\W+\\d{1,2}\\s?[-–]\\s?\\d{1,2})?)?\\W*$', 'i');
  const AU_BOUT = new RegExp('(?:\\s+\\W*' + PHASE + '\\W*' + CHRONO + '|(\\s\\d{1,3})\\s+' + PHASE + ')\\W*$', 'i');
  const COUPE = new RegExp('[^\\d\\s]\\W+' + RANG.replace(')?|', ')|') + '$', 'i'), SUITE = new RegExp('^' + MORCEAU + '(?![a-zà-ÿ\\d])', 'i');
  const FINI = /^\W*(?:gagn[ée]e?|perdue?|termin[ée]e?|rembours[ée]e?|annul[ée]e?|valid[ée]e?|ft|won|lost)\W*$/i;
  /** « Lyon 1 », « Jannik Sinner 6 3 » : un camp et son score (deux de suite, ou « Lyon 1 - 0 Lille » : le match a commencé). */
  function auScore(l) {
    if (/[€:]/.test(l) || oddsInLine(l).length || MARKET_HINT.test(l) || CHOIX.test(l) || TYPE_WORD.test(l)) return 0;
    if (/^\D{2,40}?\s+\d{1,3}\s?[-–]\s?\d{1,3}\s+\D{2,40}$/.test(l) || (/\d/.test(l) && deuxNoms(l))) return 2;
    const m = l.match(/^(\D{2,40}?)(?:\s+\d{1,3}){1,6}$/);
    return m && (camp(m[1]) || nommable(m[1])) ? 1 : 0;
  }
  function sansEtat(L) {
    // Un intitulé coupé par le bord de la carte (« Nombre de buts - 2ème » puis « mi-temps ») revient d'abord sur une ligne.
    L = L.reduce((r, l) => { if (r.length && COUPE.test(r[r.length - 1]) && SUITE.test(l)) r[r.length - 1] += ' ' + l; else r.push(l); return r; }, []);
    const joue = i => {
      let a = i, b = i;
      while (a > 0 && i - a < 5 && L[a - 1] !== MARQUE) a--;
      while (b < L.length - 1 && b - i < 5 && L[b + 1] !== MARQUE) b++;
      const v = L.slice(a, b + 1);
      return !v.some(l => FINI.test(l)) && (v.some(l => /^\W*(?:live|en direct)(?![a-zà-ÿ])/i.test(l)) || v.reduce((n, l) => n + auScore(l), 0) > 1);
    };
    // Sans l'horloge, « 2e mi-temps » peut être un bout du marché : ce n'est l'état du match que s'il se joue (« Live », ou un score à côté).
    return L.map((l, i) => (l.split(/\s*[·•●∙]\s*/).every(x => ETAT.test(x) || (PHASE_SEULE.test(x) && (/[·•●∙]/.test(l) || joue(i)))) ? '' : l.replace(AU_BOUT, '$1'))).filter(Boolean);
  }

  /** Le texte d'une capture, remis comme celui d'un ticket écrit. Un texte déjà propre en ressort inchangé. */
  function propre(raw) {
    let L = String(raw || '').replace(/[\u202f\u00a0]/g, ' ').split(/\n/).map(l => l.replace(/\s{2,}/g, ' ').trim()).filter(Boolean);
    L = tetes(sansDecor(L)).map(l => l === MARQUE ? l : sansIcone(enFrancais(l))).filter(l => /[A-Za-zÀ-ÿ\d]/.test(l));
    L = barres(sansEtat(L));
    // « PSG - Lyon * 05/12 21:00 » : la puce mal lue, ou absente ; la date garde sa ligne au lieu de se perdre.
    L = L.reduce((r, l) => { const s = sansDate(l); return r.concat(s !== l && enAffiche(s) ? [l.slice(s.length).trim(), s] : [l]); }, []);
    L = recoller(L.reduce((r, l) => r.concat(puces(l)), [])).reduce((r, l) => r.concat(tirets(l)), []);
    L = L.reduce((r, l) => {
      // L'heure devant l'affiche, la cote derrière : chacune sur sa ligne.
      const h = l.match(/^((?:(?:auj\.?|aujourd'?hui|demain|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s+)?(?:à\s+)?\d{1,2}[:h]\d{2})\s+(\D.*)$/i), t = h && enAffiche(h[2]) ? h[2] : l;
      const c = t.match(/^(.*[^\s\d.,])\s+(\d{1,3}[.,]\d{2})$/), x = enAffiche(c ? c[1] : t);
      if (t !== l) r.push(h[1]);
      return r.concat(x ? [x].concat(c ? [c[2]] : []) : [t]);
    }, []);
    return montants(empiler(L)).join('\n');
  }

  /** Le texte d'un ticket → le pari. */
  function parseText(raw, opts = {}) { return lire(propre(raw), opts); }

  const MOIS = { janv: 0, févr: 1, fevr: 1, mars: 2, avr: 3, mai: 4, juin: 5, juil: 6, août: 7, aout: 7, sept: 8, oct: 9, nov: 10, déc: 11, dec: 11 };
  /** Le jour du match écrit sur le ticket. L'année manque presque toujours : c'est celle qui le met le plus près d'aujourd'hui (« 03/01 » lu fin décembre) ;
   *  gagné ou perdu, il a déjà été joué (« 28/06 » lu fin décembre : juin dernier, pas juin prochain). */
  function jourDuMatch(lines, today, joue) {
    // « Pari placé le 24/12 » : le jour du pari ; « 18/25 » seul sur sa ligne : l'avancement d'un pari.
    // « Système 2/3 », « 1/8 de finale » n'en sont pas non plus.
    const l = lines.filter(x => !/plac[ée]|pris le|enregistr|valid[ée] le|date du pari/i.test(x)).map(x => x.replace(/(syst[èe]mes?\W*)\d+\s*\/\s*\d+/i, '$1').replace(/\b1\/(?:2|4|8|16|32|64)(?=\s*(?:de\s+)?finales?|\s*$)/i, '')), t = l.join('\n').toLowerCase();
    if (/aujourd'?hui|\bauj\.?(?=\s|$)/im.test(t)) return localISO(today);
    if (/demain/i.test(t)) return localISO(new Date(+today + 864e5));
    const pose = (j, m, a) => {
      if (m < 0 || m > 11 || j < 1 || j > 31) return null;
      const y0 = today.getFullYear(), y = a != null ? [a < 100 ? a + 2000 : a] : [y0, y0 - 1, y0 + 1];
      const d = y.map(x => new Date(x, m, j, 12)).filter(x => x.getMonth() === m && (a != null || !joue || x - today < 864e5)).sort((p, q) => Math.abs(p - today) - Math.abs(q - today))[0];
      return d ? localISO(d) : null;
    };
    const seuils = (t.match(/\d+(?=\s*(?:\+|ou plus|points|pts|rebonds|passes))/g) || []);
    for (const x of l) {
      const m = x.match(/(^|[^\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d/])/);
      if (!m || (/^\W*\d{1,3}\s*\/\s*\d{1,3}\W*$/.test(x) && seuils.indexOf(m[3]) !== -1)) continue;
      const d = pose(+m[2], m[3] - 1, m[4] ? +m[4] : null);
      if (d) return d;
    }
    const n = t.match(/(\d{1,2})(?:er)?\s+(janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec)[a-zé]*\.?(?:\s+(20\d\d))?/i);
    return n ? pose(+n[1], MOIS[n[2]], n[3] ? +n[3] : null) : null;
  }

  const SIMPLE = /(?:^|\n)\W*(?:pari\s+)?simple(?![a-zà-ÿ])/i, COMBINE = /combin[ée]|syst[èe]me/i;
  const MISE_TOTALE = /mise\s+totale[^0-9€]{0,15}(\d[\d ]*[.,]?\d*)\s*€/i, MISE = /mise[^0-9€]{0,15}(\d[\d ]*[.,]?\d*)\s*€/i;
  const GAINS = /(?:gains?|retours?)(?:\s+(?:potentiels?|éventuels?|possibles?|nets?))?[^0-9€]{0,12}(\d[\d ]*[.,]?\d*)\s*€/i;
  /** « Points du joueur 185 » : la virgule de la cote n'a pas été lue. Les gains (mise × cote) écrits sur le ticket le prouvent, avec ou sans leur intitulé ;
   *  sinon, un intitulé de marché suivi du seul nombre qui puisse être la cote de ce ticket.
   *  « Plus de 24,5 190 », « 25+ 235 » : derrière la ligne du pari, ce nombre ne peut être que la cote ; pas prouvée, elle reste à écrire. */
  function virgule(text) {
    const L = text.split('\n'), m = text.match(MISE_TOTALE) || text.match(MISE), g = text.match(GAINS), r = m && g ? num(g[1]) / num(m[1]) : 0;
    const l = L.map((x, i) => { const y = /^(.*[^\s\d.,+−–-]) ([1-9]\d{2})$/.exec(x); return y && !/€|mise|gains?/i.test(x) ? { i, t: y[1], n: y[2] } : null; }).filter(Boolean);
    const sous = m ? (text.match(/\d[\d ]*[.,]\d{2}(?=\s?€)/g) || []).map(num) : [], mise = m ? num(m[1]) : 0;
    const prouvee = c => (r >= 1.01 && Math.abs(c - r) < 0.006) || (mise > 0 && c > 1 && sous.some(s => Math.abs(s - mise * c) < 0.006));
    const x = l.find(y => prouvee(y.n / 100)) ||
      (l.length === 1 && MARKET_HINT.test(l[0].t) && !/\b(?:de|plus|moins)$/i.test(l[0].t) && !/\d[.,]\d{2}(?![\d ]*€)/.test(text) ? l[0] : null);
    if (x) L[x.i] = x.t + ' ' + x.n[0] + ',' + x.n.slice(1);
    return L.map(y => {
      // « Jalen Green + de 245 » : aucun joueur de basket ne marque autant, c'est 24,5.
      y = y.replace(/((?:plus|moins)\s+de\s*|(?:over|under)\s*|(?:^|[^\d\s]\s*)[+−–-]\s*(?:de\s*)?)(\d{2})5(?![\d.,+])/i, (t, a, n) => joueursDe(y).some(j => j.sport === 'Basketball') ? a + n + ',5' : t);
      const z = /^(.*[A-Za-zÀ-ÿ].*?\d(?:[.,]5|\+)) ([1-9]\d{2,3})$/.exec(y);
      return z ? z[1] + (prouvee(z[2] / 100) ? ' ' + z[2].slice(0, -2) + ',' + z[2].slice(-2) : '') : y;
    }).join('\n');
  }

  function lire(text, opts) {
    text = virgule(text);
    const today = opts.today ? new Date(opts.today + 'T12:00:00') : new Date();
    const low = text.toLowerCase();
    const lines = text.split(/\n/).map(l => l.trim()).filter(Boolean);

    /* bookmaker : présélection utilisateur > mots-clés > couleur */
    let bookmaker = null;
    if (opts.forcedBook) bookmaker = opts.forcedBook;
    else {
      const sans = low.replace(/betclic [ée]lite/g, ' ');      // le championnat de basket
      for (const [w, name] of BOOK_WORDS) if (sans.includes(w)) { bookmaker = name; break; }
      if (!bookmaker && opts.indice) bookmaker = opts.indice;
      if (!bookmaker && opts.colorCandidates?.length === 1) bookmaker = opts.colorCandidates[0];
    }

    /* montants */
    // Système : « mise par combinaison » puis « mise totale » → la totale.
    const mStake = low.match(MISE_TOTALE) || low.match(MISE);
    let stake = mStake ? num(mStake[1]) : null;
    const mGain = low.match(GAINS);
    let gains = mGain ? num(mGain[1]) : null;

    /* flags */
    const isLive = /\b(live|en direct)\b/i.test(low);
    const isFreebet = /free ?bets?|paris? gratuits?/i.test(low);
    const isBoost = /boost/i.test(low);
    const mBase = low.match(/au lieu de\s*(\d{1,3}[.,]\d{1,2})/i);
    const baseOdds = mBase ? num(mBase[1]) : null;

    /* statut */
    let status = 'pending', cashoutAmount = null;
    if (/cash ?out/i.test(low) && /encaissé|récupéré/i.test(low)) {
      status = 'cashout';
      const mc = low.match(/(?:encaissé|récupéré)[^0-9€]{0,12}(\d[\d ]*[.,]?\d*)\s*€/i);
      if (mc) cashoutAmount = num(mc[1]);
    }
    else if (/(?:^|[^a-zà-ÿ])gagné(?![a-zà-ÿ])/i.test(low)) status = 'won';
    else if (/\bperdu\b/i.test(low) || (gains === 0 && stake > 0)) status = 'lost';
    else if (/remboursé(?!e?s? si)|annulé/i.test(low)) status = 'void';   // « Remboursé si match nul » : un marché

    /* compétition : motif "Compétition · date/heure" puis liste connue */
    let competition = null;
    for (const l of lines) {
      const parts = l.split(/\s*[·•]\s*/);
      if (parts.length >= 2 && parts[0].length <= 40 && /[a-zà-ÿ]/i.test(parts[0]) && !TYPE_WORD.test(parts[0])
        && /aujourd|\bauj\b|demain|\d{1,2}[h:]\d{2}|\d{1,2}\//i.test(parts.slice(1).join(' '))) {
        competition = parts[0].trim(); break;
      }
    }
    if (!competition) for (const [re] of COMP_SPORT) {
      const m = text.match(re);
      if (m) { competition = m[0].trim().replace(/\b\p{L}/gu, c => c.toUpperCase()); break; }
    }

    const isBreak = l => (/^[^A-Za-zÀ-ÿ0-9]*(mise|gains?|retours?|cote totale|total|cash ?out|compl[ée]ter|parier|valider|encaiss)/i.test(l) && !TOTAL_JOUE.test(l)) || /cash ?-?out/i.test(l) || (/\bencaisser\b/i.test(l) && !/sans encaisser/i.test(l));
    const NAME_MARKET = /^((?:le\s+)?(?:vainqueur|victoire|gagnant)(?:\s+d[ue]\s+match)?|r[ée]sultat(?:\s+d[ue]\s+match)?(?:\s+1n2)?)\s*:?\s+(.+)$/i;
    const trouve = (liste, t) => (liste.find(([re]) => re.test(t)) || [])[1] || null;

    // « Paris » tout seul au-dessus de « Lyon - Lille » : l'onglet de l'appli.
    const onglet = (l => l.length && !l.some(x => /\b(?:paris|psg)\b/i.test(x)))(lines.filter(matchLine));
    /** « Football - CAN », « Tennis - double messieurs » : le titre de la carte. */
    const titre = l => { const p = l.split(/\s+[-–—·•|:]\s+/); return p.length > 1 && PAS_CAMP.test(p[0]) && p.every(x => PAS_CAMP.test(x) || COMP_SPORT.some(([re]) => re.test(x))); };
    /** Rien sur le pari : en-tête, onglet, date, compétition seule, bookmaker seul, horloge du match. */
    const muet = l => !l || TYPE_WORD.test(l) || BRUIT.test(l) || (SUR_MESURE.test(l) && !l.includes(':')) || PAS_CAMP.test(l) || titre(l) || (onglet && /^\W*paris?\W*$/i.test(l)) ||
      BOOK_WORDS.some(([w]) => l.toLowerCase().replace(/[^a-zà-ÿ0-9 ]/g, '').trim() === w) || /^(?:q[1-4]|qt[1-4]|[1-4](?:er|ère|e|ème)? ?(?:qt|quart-temps|période|mi-temps)|mt)\s+\d{1,2}[:'’]\d{0,2}/i.test(l) || /^\W*\d{1,3}\s*\/\s*\d{1,3}\W*$/.test(l);

    const matchIdx = [];
    lines.forEach((l, i) => { if (matchLine(l)) matchIdx.push(i); });
    const affiche = i => matchLine(lines[i]), ligue = ev => BK.Noms && BK.Noms.ligue ? BK.Noms.ligue(ev) : null;

    /* sport : dit par le ticket, ou par les noms. Deux équipes d'un seul et même sport pèsent plus qu'un mot égaré (l'onglet « Tennis »). */
    const sports = l => [...new Set(l.map(x => x.sport))];
    const sportsDe = ev => {
      const [a, b] = ev.split(/\s+-\s+/).map(x => sports((camp(x) || { l: [] }).l));
      const deux = a.filter(s => (b || []).includes(s));
      return deux.length ? deux : a.concat(b || []).filter((s, i, t) => t.length === 1 && (BK.Sports.individuel(s) || ligue(ev)));
    };
    const parNoms = matchIdx.map(i => sportsDe(affiche(i))), seulNom = parNoms.map(s => s.length === 1 ? s[0] : null);
    const dits = [...new Set(SPORT_WORDS.concat(COMP_SPORT).filter(([re]) => re.test(text)).map(x => x[1]))];
    let sport = trouve(SPORT_WORDS, text) || trouve(COMP_SPORT, text);
    const net = [...new Set(seulNom.filter(Boolean))];
    if (net.length === 1 && parNoms.every(s => !s.length || s.includes(net[0]))) {
      if (!sport || dits.includes(net[0]) || matchIdx.some(i => ligue(affiche(i))) || BK.Sports.individuel(sport) !== BK.Sports.individuel(net[0])) sport = net[0];
    } else if (!sport || !parNoms.some(s => s.includes(sport))) {
      // « Paris - Monaco » : foot ou basket ? Le marché tranche (« Nombre de points »).
      const m = trouve(MARKET_SPORT, text), c = parNoms.filter(s => s.length)[0] || [];
      if (c.includes(m)) sport = m; else if (!sport && net.length) sport = net[0];
    }
    if (!sport) {
      // Un joueur connu suffit : « LeBron James + de 24,5 ».
      const j = BK.Noms ? sports(lines.reduce((r, l) => r.concat(joueursDe(l)), [])) : [];
      if (j.length === 1) sport = j[0];
      // Sans affiche, une équipe qui ne joue qu'à un sport.
      else if (!matchIdx.length) {
        const c = sports(lines.reduce((r, l) => r.concat(muet(cleanFrag(l)) || MARKET_HINT.test(l) ? [] : (camp(cleanFrag(stripOdds(l)).replace(/\s[+\-−–(]\s?\d.*$/, '')) || { l: [] }).l), []));
        if (c.length === 1) sport = c[0];
      }
    }
    const sportDe = ev => { const i = matchIdx.findIndex(k => affiche(k) === ev); return (net.length > 1 && i >= 0 && seulNom[i]) || sport; };

    /** Deux personnes (« J. Paolini - V. Golubic »), pas deux équipes. */
    const TEAM_WORD = /\b(fc|cf|sc|ac|as|rc|us|st|bc|bk|fk|sk|utd|united|city|real|club|racing|olympique|saint|athletic|sporting|inter|dynamo|stade|élan|elan|basket|basketball|volley|hand|handball|rugby|hockey|union)\b/i;
    const personnes = ev => {
      const c = String(ev || '').split(/\s+-\s+/);
      return c.length === 2 && c.every(sd => {
        const toks = sd.trim().split(/\s+/);
        return toks.length >= 2 && toks.length <= 4 && toks.every(t => /^[A-ZÀ-Ý]|^(?:de|van|von|de[nrl]|la|di|da|dos)$/.test(t)) && (toks.length < 4 || /\s[a-z]|\./.test(sd))
          && !TEAM_WORD.test(sd) && !/\d/.test(sd) && !campsDe(sd).some(x => !BK.Sports.individuel(x.sport));
      });
    };
    const GAGNE = /vainqueur|victoire|gagnant/i;
    const defaut = matchIdx.length && GAGNE.test(text) && matchIdx.every(i => personnes(affiche(i))) ? 'Tennis' : 'Football';

    /** Le moteur du site reconnaît-il ce marché ? (juge de paix : « Dembélé buteur » se suffit, « Nombre de buts » attend son choix) */
    const moteur = (m, p, ev) => {
      const c = String(ev || '').split(/\s+-\s+/);
      return BK.Markets ? BK.Markets.parseAny(m || '', p || '', c[0], c[1] || '', sportDe(ev) || trouve(MARKET_SPORT, m + ' ' + p) || (/\bpoints?\b/i.test(m + ' ' + p) ? 'Autre' : defaut)) : null;
    };
    const connu = (m, p, ev) => /\s-\s/.test(ev || '') && !!moteur(m, p, ev);

    /* la cote de l'ensemble, écrite à côté de « Combiné 3 » ou parmi les autres : celle-là vaut le produit du reste */
    let totalOdds = null, enTete = null;
    const mTot = low.match(/cote\s+(?:totale|finale|globale|du combiné)[^0-9]{0,10}(\d{1,3}(?:[ .]\d{3})?[.,]\d{1,2})/i);
    if (mTot) totalOdds = num(mTot[1].replace(/[ .](?=\d{3})/, ''));
    const groupe = l => /^(?:paris?\s+)?(?:combin|syst)/i.test(cleanFrag(l)) || SUR_MESURE.test(l);
    lines.forEach(l => {
      const o = TYPE_WORD.test(cleanFrag(l)) || (SUR_MESURE.test(l) && !l.includes(':')) ? uneCote(l, oddsInLine(l)) : null;
      if (o == null) return;
      if (groupe(l)) totalOdds = totalOdds || o; else enTete = enTete || o;
    });
    if (!totalOdds && matchIdx.length > 1) {
      const vues = [];
      lines.forEach((l, i) => { if (!/€/.test(l) && !COTE.test(l) && !muet(cleanFrag(l))) oddsInLine(l).slice(-1).forEach(o => vues.push([i, o])); });
      if (vues.length === matchIdx.length + 1) {
        const k = vues.findIndex((x, i) => Math.abs(vues.reduce((p, y, j) => j === i ? p : p * y[1], 1) / x[1] - 1) < 0.012);
        if (k >= 0 && matchIdx.indexOf(vues[k][0]) === -1) { totalOdds = vues[k][1]; lines[vues[k][0]] = stripOdds(lines[vues[k][0]]); }
      }
    }

    /** Lit les lignes d'un match, une par une, dans un ou plusieurs choix {market, pick, odds}. */
    function lecteur(ev) {
      const choix = [];
      let c = null;
      const neuf = o => { c = Object.assign({ market: null, pick: null, odds: null }, o); choix.push(c); };
      neuf();
      const court = t => t.length <= 40 && /[a-zà-ÿ]/i.test(t);
      /** Un nom et son « Plus de 24,5 » sur deux lignes : un seul choix. */
      const joindre = (nom, sens) => { c.pick = nom + ' : ' + sens; };
      const estChoix = t => CHOIX.test(t) && !PLUS_MOINS.test(t);
      return {
        choix,
        vide: () => !choix.some(x => x.market || x.pick || x.odds != null),
        plein: () => c.odds != null && !!c.market && !!c.pick,
        lire(rawLine) {
          if (/[·•]/.test(rawLine)) return; /* ligne compétition·date */
          const l = cleanFrag(rawLine);
          if (muet(l)) return;
          const o = oddsInLine(l), nu = stripOdds(l);
          const cote = () => { if (o.length && c.odds == null) c.odds = uneCote(l, o); };
          if ((o.length === 1 && /^[\d\s.,x]+$/i.test(l)) || COTE.test(l)) return cote(); /* ligne = juste la cote */
          const ci = nu.indexOf(':'), gauche = ci > 0 ? nu.slice(0, ci).trim() : '', droite = ci > 0 ? nu.slice(ci + 1).trim() : '';
          if (/[a-zà-ÿ]{2}/i.test(gauche) && droite) {
            if (c.market && c.pick) { if (!MARKET_HINT.test(gauche)) return; neuf(); }
            if (c.market) c.pick = nu;                                      /* « Points » puis « Wembanyama : Plus de 24,5 » */
            else if (c.pick && estChoix(droite)) { c.market = gauche; joindre(c.pick, droite); }
            else { c.market = gauche; c.pick = droite; }
          } else if (MARKET_HINT.test(l)) {
            const base = ci > 0 && !droite ? gauche : nu, nm = base.match(NAME_MARKET);
            // « Vainqueur (prolongations incluses) » : la parenthèse est au marché, pas un choix.
            const par = nm && nm[2].match(/^(\([^)]*\))\s*(.*)$/), mNom = nm && (par ? nm[1] + ' ' + par[1] : nm[1]).trim(), mPick = nm && (par ? par[2] : nm[2]).trim();
            if (nm && /^[A-ZÀ-Ý0-9]/.test(mPick)) {
              if (c.market && c.pick) neuf();
              if (!c.market) c.market = mNom;
              if (!c.pick) c.pick = mPick;
            } else if (estChoix(base)) {
              if (!c.pick) c.pick = base;
              else if (!estChoix(c.pick)) joindre(c.pick, base);
              else if (c.market) neuf({ pick: base });
            } else if (!c.market) c.market = base;
            else if (!MARKET_HINT.test(c.market) && c.pick) { joindre(c.market, c.pick); c.market = base; }   /* « Wembanyama : Plus de 24,5 » puis « Points » */
            else if (c.pick || connu(c.market, '', ev)) neuf({ market: base });
            else if (MARCHE.test(base) && !MARCHE.test(c.market)) { c.pick = c.market; c.market = base; }      /* « Sinner −3,5 jeux » puis « Handicap jeux » */
            else c.pick = base;                                                                               /* « Buteur » puis « Dembélé buteur » */
          } else if (court(nu) || estChoix(nu) || (/^\d{1,3}\s?-\s?\d{1,3}$/.test(nu) && (o.length || /score/i.test(c.market || '')))) {   /* score exact, pas le score du match */
            if (!c.pick) c.pick = nu;                                       /* choix seul sur sa ligne (Betclic) */
            else if (estChoix(c.pick) && !/[:–]| - /.test(c.pick) && (!c.market || /point|rebond|passe|tir|yard|panier|réception|kill|joueur|performance/i.test(c.market)) && !connu(c.market, c.pick, ev)) joindre(nu, c.pick);
          }
          cote();
        }
      };
    }
    /** Les choix d'un match → lignes du pari. Un choix de trop (texte promotionnel, bas de page) n'est gardé que s'il est reconnu. */
    function lignes(ev, lu, cumul) {
      let L = lu.choix.filter(x => x.market || x.pick);
      const cotes = lu.choix.map(x => x.odds).concat(lu.libres || []).filter(x => x != null);
      if (L.length > 1 && !SUR_MESURE.test(text)) L = L.filter((x, i) => !i || connu(x.market, x.pick, ev));
      if (!L.length) L = [{ market: null, pick: null }];
      const chacun = L.every(x => x.odds != null);
      // Une seule cote pour plusieurs choix : c'est celle de l'ensemble, pas du premier.
      if (L.length > 1 && !chacun && cotes.length) cumul.groupe = (cumul.groupe || 1) * cotes[cotes.length - 1];
      return L.map(x => ({
        event: ev,
        market: x.market ? cleanFrag(x.market) || null : null,
        pick: x.pick ? cleanFrag(x.pick) || null : null,
        odds: L.length > 1 ? (chacun ? x.odds : null) : cotes.length ? cotes[0] : null
      }));
    }

    /* 1. ligne après ligne : les lignes sous chaque affiche, ou au-dessus (format compact) */
    function parLignes() {
      const r = { sel: [], groupe: null };
      const sous = matchIdx.map((idx, k) => {
        const lu = lecteur(affiche(idx)), end = k + 1 < matchIdx.length ? matchIdx[k + 1] : lines.length;
        for (let j = idx + 1; j < end && !isBreak(lines[j]); j++) lu.lire(lines[j]);
        return lu;
      });
      /** En remontant depuis la première affiche, jusqu'à avoir le marché, le choix et la cote. */
      const haut = lecteur(affiche(matchIdx[0]));
      for (let j = matchIdx[0] - 1; j >= 0 && !haut.plein(); j--) {
        const l = cleanFrag(lines[j]), a = haut.choix[0], entete = TYPE_WORD.test(l) || BRUIT.test(l) || BOOK_WORDS.some(([w]) => l.toLowerCase().includes(w));
        if (isBreak(lines[j]) || (a.odds != null && (a.pick || a.market) && (entete || /[€·•]/.test(lines[j])))) break;
        if (!entete) haut.lire(lines[j]);
      }
      const compact = matchIdx.length > 1 && haut.choix[0].odds != null && sous[sous.length - 1].vide(), h = haut.choix[0];
      matchIdx.forEach((idx, k) => {
        let lu = sous[k];
        if (!k) haut.choix.reverse();                                        // lus de bas en haut
        if (compact) {
          // Chaque choix est au-dessus de son match : celui du premier vient d'en haut, les autres d'entre deux matchs.
          lu = k ? sous[k - 1] : haut;
        } else if (k === 0 && (!lu.choix.some(x => x.odds != null) || !lu.choix.some(x => x.pick || x.market))) {
          const a = lu.choix[0];
          if (lu.vide()) lu = haut;
          else { a.odds = a.odds ?? h.odds; a.market = a.market || h.market; a.pick = a.pick || h.pick; }
        }
        r.sel.push(...lignes(affiche(idx), lu, r));
      });
      return r;
    }

    /* 2. par le sens : quel rangement des lignes en marchés et en choix le moteur du site comprend-il le mieux ? */
    /** Ce qu'une ligne dit du pari : [{t: texte, o: cote, faible: peut-être rien}] ; t vide = juste une cote. */
    function apports(brut, faible) {
      if (/€/.test(brut)) return [];
      if (/[·•]/.test(brut)) {
        const p = brut.split(/\s*[·•]\s*/);
        return p.some(x => muet(cleanFrag(x)) || /\d{1,2}[:h]\d{2}|\d{1,2}\/\d{1,2}/.test(x)) ? [] : p.reduce((r, x) => r.concat(apports(x, true)), []);
      }
      const l = cleanFrag(brut);
      if (muet(l)) return [];
      const o = uneCote(l, oddsInLine(l));
      if (COTE.test(l) || (o != null && /^[\d\s.,x]+$/i.test(l))) return o == null ? [] : [{ t: '', o }];
      const t = cleanFrag(stripOdds(l));
      return t ? [{ t, o, faible: !!faible || /^\d{1,3}\s?-\s?\d{1,3}$/.test(t) || !/[A-Za-zÀ-ÿ]{2}|\d\s?\+|[+\-−–]\s?\d/.test(t) }] : [];
    }
    // Un nom de joueur sûr : connu, ou prénom et nom ; un seul mot inconnu peut être n'importe quoi (« Bonus »).
    const nomSur = n => /[\s.]\S/.test(n.trim()) || (BK.Noms && BK.Noms.connus(n).some(x => x.genre === 'joueur'));
    const valeur = mk => 10 - (mk.deduced ? 1 : 0) - (BK.Markets.joueurs(mk).every(nomSur) ? 0 : 6);
    const estMarche = t => MARCHE.test(t) && (!CHOIX.test(t) || PLUS_MOINS.test(t));
    /** Une à trois lignes rangées en marché et choix, la façon la plus naturelle d'abord. */
    function facons(t) {
      const j = (...i) => i.map(k => t[k]).join(' '), r = [];
      if (t.length === 1) {
        const c = t[0].indexOf(':'), m = t[0].match(NAME_MARKET);
        if (c > 0 && t[0].slice(c + 1).trim()) r.push([t[0].slice(0, c).trim(), t[0].slice(c + 1).trim()]);
        if (m) r.push([m[1], m[2]]);
        r.push([null, t[0]]);
      } else if (t.length === 2) r.push([t[0], t[1]], [t[1], t[0]], [null, j(0, 1)]);
      else r.push([t[0], j(1, 2)], [t[2], j(0, 1)], [j(0, 1), t[2]], [j(1, 2), t[0]], [t[1], j(0, 2)]);
      const m = x => (x[0] && MARCHE.test(x[0]) ? 2 : 0) + (x[0] && MARCHE.test(x[1]) ? -1 : 0);
      return r.map((x, i) => [x, i]).sort((a, b) => m(b[0]) - m(a[0]) || a[1] - b[1]).map(x => x[0]);
    }
    /** Ce que disent ces lignes ensemble : {market, pick, v: ce que vaut la lecture, ev}, ou null. ev null : le ticket ne dit pas le match. */
    function ensemble(t, ev) {
      let best = null;
      const e = ev || t.reduce((r, x) => r || (camp(x.replace(/\s[+\-−–(]?\s?\d.*$/, '')) || {}).nom, null) || '';
      facons(t).forEach(([m, p]) => {
        const mk = moteur(m, p, e);
        // « Prochain but : Rennes » sans marché à part : le nom seul ne dit pas le pari.
        if (mk && mk.deduced && MARKET_HINT.test(p)) return;
        if (mk && (ev || mk.player || e) && (!best || valeur(mk) > best.v)) best = { market: m, pick: p, v: valeur(mk), ev: ev || (mk.player ? null : e), su: true, joueur: !!mk.player };
      });
      if (best) return best;
      // Un nom seul à côté d'une ligne inconnue (« Podium » / « Lyon ») : on garde les deux, ce n'est pas « Lyon gagne ».
      if (t.length === 2 && ev) {
        const n = t.map(x => /^[AB]$/.test(BK.Markets.teamSide(x, ...ev.split(/\s+-\s+/)) || '') && !/\d/.test(x)), i = n[0] && !n[1] ? 1 : n[1] && !n[0] ? 0 : -1;
        if (i >= 0 && /[a-zà-ÿ]{3}/i.test(t[i])) return { market: t[i], pick: t[1 - i], v: 6.5, ev };
      }
      const h = t.map(x => MARKET_HINT.test(x)), c = t.map(x => CHOIX.test(x) && !PLUS_MOINS.test(x));
      if (t.length === 2 && (h[0] || h[1])) {
        const i = h[0] && h[1] ? (c[0] && !c[1] ? 1 : 0) : h[0] ? 0 : 1;
        return { market: t[i], pick: t[1 - i], v: 3, ev };
      }
      if (t.length === 1) {
        const k = t[0].indexOf(':');
        if (k > 0 && t[0].slice(k + 1).trim() && h[0]) return { market: t[0].slice(0, k).trim(), pick: t[0].slice(k + 1).trim(), v: 3, ev };
        // Un nom de marché tout seul attend son choix : à peine mieux que l'oublier.
        return h[0] && !c[0] ? { market: t[0], pick: null, v: estMarche(t[0]) ? -10 : 0, ev } : { market: null, pick: t[0], v: h[0] ? 1 : -2, ev };
      }
      return null;
    }
    // Deux paris sur le même match ne se combinent pas, hors pari sur mesure (« MyMatch », « Combiné » d'un seul match).
    const mesure = SUR_MESURE.test(text) || (matchIdx.length === 1 && /combin[ée]/i.test(text));
    const DEUX = ev => ev && !mesure ? 8 : 0;
    /** Le meilleur découpage d'une suite de lignes en choix. */
    function decoupage(items, ev) {
      const I = [], libres = [];
      items.forEach(x => {
        const d = I[I.length - 1];
        if (x.t) I.push({ t: x.t, o: x.o, faible: x.faible });
        else if (d && d.o == null) d.o = x.o;
        else libres.push(x.o);
      });
      // rien[i] : aucun choix à partir de la ligne i ; best[i] : au moins un.
      const rien = [], best = [];
      rien[I.length] = 0;
      for (let i = I.length - 1; i >= 0; i--) {
        // Laisser de côté un nom de marché change le pari : « Lakers » seul gagne le match, pas le « 1er quart-temps ».
        const saut = I[i].faible ? 0 : estMarche(I[i].t) ? -12 : -4;
        rien[i] = rien[i + 1] + saut;
        let b = best[i + 1] ? { s: best[i + 1].s + saut, choix: best[i + 1].choix } : null;
        for (let k = 1; k <= 3 && i + k <= I.length; k++) {
          const g = I.slice(i, i + k), cotes = g.filter(x => x.o != null);
          if (cotes.length > 1) break;
          const e = ensemble(g.map(x => x.t), ev), suite = best[i + k];
          if (!e) continue;
          const c = { market: e.market, pick: e.pick, odds: cotes.length ? cotes[0].o : null, ev: e.ev, su: !!e.su, joueur: !!e.joueur };
          if (!b || rien[i + k] + e.v - 1 > b.s) b = { s: rien[i + k] + e.v - 1, choix: [c] };
          if (suite && suite.s + e.v - 1 - DEUX(ev) > b.s) b = { s: suite.s + e.v - 1 - DEUX(ev), choix: [c].concat(suite.choix) };
        }
        best[i] = b;
      }
      const r = best[0] && best[0].s > rien[0] ? best[0] : { s: rien[0], choix: [] };
      // Un choix compris : les lignes qu'on ne comprend pas à côté sont du décor (offre, bas de page), sauf dans un pari sur mesure.
      if (r.choix.some(x => x.su)) r.choix = r.choix.filter(x => x.su || (SUR_MESURE.test(text) && x.market && x.pick));
      r.libres = libres;
      return r;
    }
    const avant = k => { const r = []; for (let j = matchIdx[k] - 1, b = k ? matchIdx[k - 1] : -1; j > b && !isBreak(lines[j]); j--) r.unshift(...apports(lines[j])); return r; };
    const apres = k => { const r = []; for (let j = matchIdx[k] + 1, b = k + 1 < matchIdx.length ? matchIdx[k + 1] : lines.length; j < b && !isBreak(lines[j]); j++) r.push(...apports(lines[j])); return r; };
    function parSens(sens) {
      const r = { sel: [], groupe: null }, n = matchIdx.length;
      const blocs = matchIdx.map((x, k) => sens === 'dessus' ? avant(k) : sens === 'dessous' ? apres(k) : avant(k).concat(apres(k)));
      // Une cote seule juste sous l'affiche, choix au-dessus : elle est à ce match si le sien n'en a pas ; et l'inverse.
      blocs.forEach((b, k) => {
        const voisin = sens === 'dessus' ? apres(k)[0] : sens === 'dessous' && n === 1 ? avant(0).slice(-1)[0] : null;
        if (voisin && !voisin.t && !b.some(x => x.o != null)) {
          b.push(voisin);
          if (sens === 'dessus' && blocs[k + 1]) blocs[k + 1].shift();
        }
      });
      blocs.forEach((b, k) => r.sel.push(...lignes(affiche(matchIdx[k]), decoupage(b, affiche(matchIdx[k])), r)));
      return r;
    }
    /** Ce que vaut une lecture : des marchés compris, une cote, et le moins de lignes oubliées. */
    function note(r, utiles) {
      const dit = ' ' + norme(r.sel.map(s => [s.market, s.pick].filter(Boolean).join(' ')).join(' ')) + ' ';
      let n = 0, nom = false;
      r.sel.forEach(s => {
        const mk = moteur(s.market, s.pick, s.event);
        // Un nom sans un mot de plus : la ligne oubliée à côté dit peut-être un autre pari (« Podium »).
        if (mk && mk.deduced && !/gagn|vainq|victoire|\bwin/i.test(s.pick)) nom = true;
        n += (mk ? valeur(mk) : s.market && s.pick ? 3 : s.market || s.pick ? 1 : -6) + (s.odds != null || r.groupe ? 1 : 0);
      });
      utiles.forEach(x => { if (dit.indexOf(' ' + norme(x.t) + ' ') === -1) n -= estMarche(x.t) || (nom && !camp(x.t)) ? 8 : 2; });
      r.sel.forEach((s, i) => { if (i && r.sel[i - 1].event === s.event) n -= DEUX(s.event); });
      // Un pari « Simple » n'a qu'un choix.
      if (SIMPLE.test(text) && !SUR_MESURE.test(text) && !/combin[ée]/i.test(text)) n -= 8 * (r.sel.length - 1);
      return n;
    }

    let lu = { sel: [], groupe: null };
    if (matchIdx.length) {
      const utiles = matchIdx.reduce((r, x, k) => r.concat(k ? [] : avant(0), apres(k)), []).filter(x => x.t && !x.faible);
      const essais = [parLignes(), parSens('dessous'), parSens('dessus')].concat(matchIdx.length === 1 ? [parSens('autour')] : []).map(r => [note(r, utiles), r]);
      lu = essais.reduce((b, x) => x[0] > b[0] ? x : b)[1];
    } else {
      /* pas d'affiche sur le ticket : « LeBron James + de 24,5 » se suffit, une équipe seule aussi */
      const l = [];
      for (const x of lines) { if (isBreak(x)) { if (l.length) break; continue; } l.push(...apports(x)); }
      let d = decoupage(l, null), match = null;
      // Un pari sur un joueur, et une équipe seule, sans marché ni cote (l'autre n'a pas été lue, ou l'a été ailleurs) : c'est son match, pas un deuxième pari.
      const nue = x => { const e = !oddsInLine(x).length && equipe(x); return e && e.l ? e : null; };
      if (!COMBINE.test(text) && l.some(x => x.t && x.o == null && nue(x.t))) {
        const sans = decoupage(l.filter(x => !(x.t && x.o == null && nue(x.t))), null);
        const camps = lines.map(nue).filter(Boolean).filter((x, i, t) => t.findIndex(y => y.nom === x.nom) === i);
        if (sans.choix.some(x => x.joueur)) {
          d = sans;
          match = camps.length === 1 ? camps[0].nom : camps.length === 2 && memeSport(camps[0], camps[1]) ? camps[0].nom + ' - ' + camps[1].nom : null;
        }
      }
      let su = d.choix.filter(x => x.su || (x.market && x.pick));
      // Un ticket « Simple » n'a qu'un choix : celui dont le marché est écrit.
      if (su.length > 1 && SIMPLE.test(text) && !COMBINE.test(text) && !SUR_MESURE.test(text)) su = [su.find(x => x.su && x.market) || su.find(x => x.su) || su[0]];
      if (su.length) su.forEach(x => lu.sel.push(...lignes(x.ev || match, { choix: [x], libres: su.length === 1 ? d.libres : [] }, lu)));
      else for (const x of lines) {
        /* repli : un marché coté */
        if (/€|mise|gains?|cote(?!\s*d['’])/i.test(x.toLowerCase()) || /[·•]/.test(x) || muet(cleanFrag(x))) continue;
        const o = oddsInLine(x);
        if (!MARKET_HINT.test(x) && !o.length) continue;
        const ci = x.indexOf(':');
        const market = stripOdds(ci >= 0 ? x.slice(0, ci).trim() : x), pick = ci >= 0 ? stripOdds(x.slice(ci + 1).trim()) || null : null;
        lu.sel.push({ event: null, market, pick, odds: o.length ? o[o.length - 1] : null });
        break;
      }
    }
    // Le même choix lu deux fois (rappelé en bas du ticket) n'en fait qu'un : celui qui porte la cote.
    const vus = {};
    lu.sel = lu.sel.filter((s, i) => {
      const mk = moteur(s.market, s.pick, s.event), k = mk && mk.player && JSON.stringify([s.event, mk.type, norme(mk.player), mk.ou, mk.line]);
      if (!k || vus[k] == null) { if (k) vus[k] = i; return true; }
      const a = lu.sel[vus[k]];
      if (a.odds == null) a.odds = s.odds;
      return false;
    });
    // « Toeum 475 - ennouezs » : un bouton lu de travers. À côté d'un pari compris, un ticket « Simple » n'a pas de deuxième match sans choix ni cote.
    if (lu.sel.length > 1 && SIMPLE.test(text) && !COMBINE.test(text) && lu.sel.some(s => moteur(s.market, s.pick, s.event))) lu.sel = lu.sel.filter(s => s.market || s.pick || s.odds != null);
    const selections = lu.sel;
    // « Nouméa », « Lyon - Lille », « Lyon » : un titre au-dessus du match s'est collé au choix. On l'enlève quand le pari reste exactement le même.
    selections.forEach(s => {
      const p = s.pick || '', dit = x => JSON.stringify(moteur(s.market, x, s.event) || null);
      if (!s.market || !s.event || camp(p) || s.event.split(/\s+-\s+/).some(x => norme(x) === norme(p))) return;
      const titre = lines.map(l => cleanFrag(l)).find(l => /^[A-ZÀ-Ý][^\d]*$/.test(l) && p.startsWith(l + ' ') && dit(p) !== 'null' && dit(p) === dit(p.slice(l.length + 1)));
      if (titre) s.pick = p.slice(titre.length + 1);
    });
    selections.forEach(s => { const x = s.event && sportDe(s.event); if (net.length > 1 && x) s.sport = x; });

    /* cote : celle de l'en-tête pour un pari simple ; sinon le produit, ou gains / mise */
    if (selections.length === 1 && selections[0].odds == null) selections[0].odds = enTete;
    const rapport = stake > 0 && gains > 0 ? gains / stake + (isFreebet ? 1 : 0) : 0;
    if (!totalOdds) {
      const withOdds = selections.filter(s => s.odds);
      if (lu.groupe) totalOdds = +withOdds.reduce((a, s) => a * s.odds, lu.groupe).toFixed(2);
      else if (withOdds.length === selections.length && selections.length === 1) totalOdds = selections[0].odds;
      else if (withOdds.length === selections.length && selections.length > 1) totalOdds = +withOdds.reduce((a, s) => a * s.odds, 1).toFixed(2);
      else if (rapport >= 1.01 && rapport <= 1000) totalOdds = +rapport.toFixed(2);
      // Le bookmaker multiplie des cotes plus précises que celles qu'il affiche : ses gains le disent.
      if (totalOdds && selections.length > 1 && stake >= 1 && Math.abs(rapport / totalOdds - 1) < 0.01) totalOdds = +rapport.toFixed(2);
    }
    /* montants sans leur intitulé : la mise est celle qui, multipliée par la cote, donne l'autre */
    if (stake == null && totalOdds > 1) {
      const M = [...text.matchAll(/(\d[\d ]*(?:[.,]\d{1,2})?)\s*€/g)].map(m => num(m[1])).filter(v => v > 0);
      const a = M.find(x => M.some(y => Math.abs(y / x / totalOdds - 1) < 0.006));
      if (a) { stake = a; gains = M.find(y => Math.abs(y / a / totalOdds - 1) < 0.006); }
    }

    /* type de pari */
    let betType = 'simple';
    if (/systèmes?|system/i.test(low)) betType = 'systeme';
    else if (/combinés?/i.test(low) || selections.length > 1) betType = 'combine';

    /* sport : dit par le ticket ou les noms, sinon par le marché */
    if (!sport) sport = trouve(MARKET_SPORT, selections.map(s => (s.market || '') + ' ' + (s.pick || '')).join(' '));
    /* « Prénom Nom - Prénom Nom » sur un marché Vainqueur → tennis (défaut FR pour des duels de personnes) */
    if (!sport && selections.some(s => GAGNE.test(s.market || '') && personnes(s.event))) sport = 'Tennis';
    // « Los Angeles Lakers - Boston Celtics » : la NBA, même si le ticket ne le dit pas.
    if (!competition && selections.length && selections.every(s => ligue(s.event) && ligue(s.event) === ligue(selections[0].event))) competition = ligue(selections[0].event);

    const empty = !stake && !totalOdds && !selections.length;
    return {
      bookmaker, sport, competition, betType, selections, totalOdds, stake,
      isLive, isFreebet, isBoost, baseOdds, status, cashoutAmount,
      eventDate: jourDuMatch(lines, today, status === 'won' || status === 'lost'), betDate: null,
      _engine: 'ocr', _empty: empty
    };
  }

  /* ── Plusieurs paris sur une capture (page « Mes paris ») ─────────────── */
  // Une capture d'historique empile les tickets ; chez les bookmakers
  // français chacun finit par son pied : la mise, puis l'argent (gains, cote
  // totale…). On coupe juste après chaque pied, et seulement entre deux mises
  // SÉPARÉES PAR UNE AFFICHE : un combiné (une mise) ou un système (« mise par
  // combinaison » puis « mise totale ») reste un seul pari.
  //  · Une mise AVANT la première affiche : soit un ticket coupé en haut de
  //    la capture (une cote au-dessus de sa mise : on l'écarte, son match
  //    n'est pas visible), soit une mise en tête de ticket : on ne coupe pas.
  //  · Une affiche APRÈS la dernière mise : ticket coupé en bas, rendu à
  //    part et marqué partiel (sa mise n'est pas sur la capture).
  const MISE_L = /mise(?:\s+totale)?[^0-9€]{0,15}\d[\d\s]*[.,]?\d*\s*€/i;
  const MISE_SEULE = /^[^A-Za-zÀ-ÿ0-9]*mise(?:\s+totale)?(?![a-zà-ÿ])[^0-9€]*$/i;   // « Mise », « Mise Gains » : montant à la ligne
  const MONTANT = /^[^A-Za-zÀ-ÿ0-9]*\d[\d\s]*[.,]?\d*\s*€/;
  const ARGENT = /^[^A-Za-zÀ-ÿ0-9]*(gains?|cote totale|cash ?out|encaiss|rembours|gagné|perdu|annulé)/i;
  /** Fin de la mise qui commence à la ligne i (elle-même, ou la ligne du montant), sinon -1. */
  function finMise(lines, i) {
    if (MISE_L.test(lines[i])) return i;
    if (MISE_SEULE.test(lines[i]) && i + 1 < lines.length && MONTANT.test(lines[i + 1])) return i + 1;
    return -1;
  }
  /** Fin du pied : l'argent qui suit la mise, jusqu'à une affiche ou la mise suivante. */
  function finPied(lines, aff, f, stop) {
    while (f + 1 < stop && !aff[f + 1]) {
      const l = lines[f + 1];
      // Une ligne « Perdu » sans montant peut être l'en-tête du ticket suivant : elle n'est pas prise.
      if (!l || MONTANT.test(l) || (ARGENT.test(l) && /\d/.test(l))) f++;
      else if (ARGENT.test(l) && f + 2 < stop && MONTANT.test(lines[f + 2])) f += 2;   // libellé, montant à la ligne
      else break;
    }
    return f;
  }
  /**
   * Texte d'une capture → tickets : [{texte, partiel}] ; .coupes = tickets
   * écartés (coupés en haut). Un seul ticket : [{texte: raw, partiel: false}].
   */
  function decouper(raw) {
    const seul = Object.assign([{ texte: raw, partiel: false }], { coupes: 0 });
    const lines = String(raw || '').replace(/[\u202f\u00a0]/g, ' ').split(/\n/).map(l => l.replace(/\s{2,}/g, ' ').trim());
    const n = lines.length;
    const aff = lines.map(l => !!(l && matchLine(l)));
    // La mise dans le titre : chaque marque commence un ticket. Ce qui précède la première est la fin d'un ticket coupé, s'il y a un match ou un cash out.
    const debuts = lines.reduce((r, l, i) => l === MARQUE ? r.concat(i) : r, []);
    if (debuts.length) {
      const tete = lines.slice(0, debuts[0]), coupe = tete.some((l, i) => aff[i] || /cash ?-?out|encaiss/i.test(l)) ? 1 : 0;
      if (debuts.length === 1 && !coupe) return seul;
      return Object.assign(debuts.map((d, k) => ({ texte: (k || coupe ? [] : tete).concat(lines.slice(d, debuts[k + 1])).join('\n'), partiel: false, tete: true })), { coupes: coupe });
    }
    const entre = (a, b) => aff.slice(a, b).some(Boolean);
    const mises = [];
    for (let i = 0; i < n; i++) { const f = finMise(lines, i); if (f >= 0) { mises.push([i, f]); i = f; } }
    if (!mises.length) return seul;
    // Pieds [début, fin] ; deux mises sans affiche entre elles n'en font qu'un.
    const pieds = [];
    mises.forEach(([d, f], k) => {
      const fin = finPied(lines, aff, f, k + 1 < mises.length ? mises[k + 1][0] : n);
      const prec = pieds[pieds.length - 1];
      if (prec && !entre(prec[1] + 1, d)) prec[1] = fin;
      else pieds.push([d, fin]);
    });
    let debut = 0, coupes = 0;
    if (!entre(0, pieds[0][0])) {
      if (pieds.length < 2 || !lines.slice(0, pieds[0][0]).some(l => oddsInLine(l).length)) return seul;
      debut = pieds[0][1] + 1; coupes = 1; pieds.shift();
    }
    const blocs = pieds.map(([, fin]) => { const b = { texte: lines.slice(debut, fin + 1).join('\n'), partiel: false }; debut = fin + 1; return b; });
    const reste = lines.slice(debut).join('\n');
    if (entre(debut, n)) blocs.push({ texte: reste, partiel: true });
    else if (reste.trim()) blocs[blocs.length - 1].texte += '\n' + reste;
    if (blocs.length < 2 && !coupes) return seul;
    return Object.assign(blocs, { coupes });
  }
  /** Les paris d'une capture : un, ou plusieurs empilés (même bookmaker). .coupes : voir decouper. papier : la photo d'un papier. */
  function parseAll(raw, opts = {}) {
    // Le reçu d'un buraliste a ses mots à lui : js/recu.js. L'écran d'une appli, jamais. Sur une photo où ils manquent (le haut est coupé), le mieux compris des deux.
    const sur = !!BK.Recu && BK.Recu.est(raw, opts.papier), recus = sur || (BK.Recu && opts.papier) ? BK.Recu.tous(raw, opts) : [], recu = recus[0];
    if (recu && sur && (!recu._empty || recu._loto || recu._offre)) return Object.assign(recus, { coupes: 0 });
    const l = ecrans(raw, opts), n = recu ? compris(recus) - compris(l) : -1;
    return n > 0 || (n === 0 && sur) ? Object.assign(recus, { coupes: 0 }) : l;
  }
  function ecrans(raw, opts) {
    // L'appli Parions Sport n'écrit pas son nom sur ses tickets, mais ses mots ne sont qu'à elle.
    if (/scanner avant|repartir de ce pari|mes qr codes?/i.test(raw)) opts = Object.assign({ indice: 'ParionsSport' }, opts);
    const net = propre(raw), blocs = decouper(net), tout = lire(net, opts);
    if (blocs.length < 2 && !blocs.coupes) return Object.assign([tout], { coupes: 0 });
    const book = opts.forcedBook || tout.bookmaker || undefined;
    const bets = blocs.map(b => {
      const d = lire(b.texte, Object.assign({}, opts, { forcedBook: book }));
      if (b.partiel) d._partiel = true;
      return [d, b.tete];
    }).filter(([d, tete]) => !d._empty && d.selections.some(s => s.event || (tete && s.pick))).map(x => x[0]);
    return Object.assign(bets.length ? bets : [tout], { coupes: bets.length ? blocs.coupes : 0 });
  }

  const camps = s => BK.Sports.sides(s.event), connu = x => !!(camp(x) || BK.Noms.connus(x).length);
  /** Le moteur comprend-il ce pari (js/markets.js) ? */
  const clair = (s, b) => { const c = camps(s) || [s.event || '', ''], sp = BK.Sports.canon(s.sport || b.sport); return !!(sp && BK.Markets.parseAny(s.market, s.pick, c[0], c[1], sp)); };
  /** Ce qu'une lecture a compris du mieux lu de ses paris, sur 5 : le match (2), le pari, la cote, la mise. Une grille Loto Foot : tout ce qu'il y a à y lire. */
  function compris(l) {
    return l.reduce((max, b) => {
      const S = b.selections || [], tous = f => S.length > 0 && S.every(f);
      return b._loto || b._offre ? 5 : Math.max(max, (tous(camps) ? 2 : 0) + (tous(s => clair(s, b)) ? 1 : 0) + (b.totalOdds > 1 || tous(s => s.odds) ? 1 : 0) + (b.stake > 0 ? 1 : 0));
    }, 0);
  }

  /** Bien un pari, sur cette photo ? Une note d'épicerie, un journal ont aussi des lignes et des sommes. papier : un papier y a été lu ; sinon, c'est peut-être l'écran d'une appli au fond travaillé. */
  function pari(b, papier) {
    const n = compris([b]), S = b.selections || [];
    if (b._sur || (b._engine !== 'recu' && b.bookmaker)) return n > 2;
    return (n > 2 && S.some(s => (camps(s) || []).some(connu))) || (!papier && (n > 3 || S.some(s => clair(s, b) || (camps(s) || [0]).every(x => x && connu(x)))));
  }

  /* ── API principale ───────────────────────────────────────────────────── */
  const bout = (c, w) => { const p = document.createElement('canvas'), k = Math.min(1, w / c.width); p.width = Math.round(c.width * k); p.height = Math.round(c.height * k); p.getContext('2d').drawImage(c, 0, 0, p.width, p.height); return p.toDataURL('image/jpeg', 0.8); };
  /** Une image prête → { text, confidence }. Un moteur muet ou refusé arrête tout (e.moteur) ; une image abîmée, non. */
  async function lecture(canvas) {
    let w;
    try { w = await getWorker(); } catch (e) { e.moteur = true; throw e; }
    const g = garde(90000, 'lecture');
    try { return (await Promise.race([w.recognize(canvas), g.p])).data || {}; }
    catch (e) { const x = messageEchec(e); x.moteur = /^timeout|wasm|webassembly|aborted\(/i.test(String(e && e.message || e)); throw x; }
    finally { g.off(); }
  }
  /** Les lignes d'un papier dont le moteur est à peu près sûr. Un code-barres donne des mots sans suite, qu'il ne croit pas lui-même (0 à 17 sur 100) ; une vraie ligne, même abîmée, a 20 et plus. */
  function sures(d) {
    if (!d.lines) return { text: d.text || '', confidence: d.confidence || 0 };
    // Dans le tableau de la FDJ, une ligne courte collée à un dessin de la marge (« Exact », « [0-1] ») n'est pas crue non plus : elle y reste.
    const z = BK.Recu && BK.Recu.fdj(d.text || '') ? BK.Recu.zone(d.lines.map(x => x.text)) : null, sur = x => x.confidence >= 19, poids = x => x.words ? x.words.length : 1;
    const L = d.lines.filter((x, i) => sur(x) || (z && i > z[0] && i < z[1] && /[A-Za-zÀ-ÿ]{3}|[a-z\d]\s?-\s?\d/i.test(x.text))), S = L.filter(sur), n = S.reduce((t, x) => t + poids(x), 0);
    return { text: sansMarges({ lines: L, text: L.map(x => x.text.trim()).join('\n') }), confidence: n ? S.reduce((t, x) => t + x.confidence * poids(x), 0) / n : 0 };
  }
  /** Le texte d'une image. Le reçu de la FDJ a son logo imprimé dans les deux marges : lu, il colle des lettres au bout des lignes (« 3 Stuttgart-Atl. Madrid - Buteur ou son Z »).
   *  Ce qui est court et tombe hors de la colonne du texte s'en va ; une lettre isolée peut compter (« Equipe mène de 2 »), sa place seule le dit. */
  function sansMarges(d) {
    const L = d.lines, lettres = m => m.text.replace(/[^A-Za-zÀ-ÿ\d]/g, '').length;
    if (!L || !L.length || !L[0].words || !BK.Recu || !BK.Recu.fdj(d.text)) return d.text || '';
    const surs = L.map(x => x.words.filter(m => m.confidence > 60 && lettres(m) > 2)), hauts = [].concat(...surs).map(m => m.bbox.y1 - m.bbox.y0).sort((a, b) => a - b), H = hauts[hauts.length >> 1] || 20;
    // Le bord où s'alignent le plus de lignes : à gauche leur premier mot, à droite les cotes et les sommes.
    const bord = l => l.map(x => [x, l.filter(y => Math.abs(y - x) < H * .8).length]).sort((a, b) => b[1] - a[1])[0] || [0, 0];
    const sommes = [].concat(...L.map(x => x.words.filter(m => m.confidence > 60 && /\d[.,]?\d+\s?€?$|\d\s?€$|^€$|^cote$/i.test(m.text)).slice(-1))).map(m => m.bbox.x1), a = bord(surs.filter(l => l.length).map(l => l[0].bbox.x0)), b = bord(sommes);
    const g = a[1] > 3 ? a[0] - H * .4 : -1, fin = (b[1] > 2 ? b[0] : sommes.length ? Math.max(...sommes) : 1e9) + H * .4, court = m => m.bbox.x1 - m.bbox.x0 < H * 2.6 && !/\d{3}/.test(m.text);
    return L.map(x => {
      const w = x.words.slice();
      // Du texte vers le bord : un dessin est plus loin du dernier mot qu'un blanc entre deux mots (« … - Atl. » dépasse, mais le suit).
      for (let i = 0, f = null; i < w.length; i++) if (court(w[i]) && w[i].bbox.x0 > fin && (f == null || w[i].bbox.x0 - f > H * 1.4)) w[i] = null; else f = w[i].bbox.x1;
      for (let i = w.length - 1, f = null; i >= 0; i--) if (w[i]) { if (court(w[i]) && w[i].bbox.x1 < g && (f == null || f - w[i].bbox.x1 > H * 1.4)) w[i] = null; else f = w[i].bbox.x0; }
      return w.filter(Boolean).map(m => m.text).join(' ').trim();
    }).filter(Boolean).join('\n');
  }
  /** Les tickets en papier d'une photo, redressés et lus un par un. Lu de travers, un ticket est peut-être tête en bas : la meilleure des deux lectures reste. .net : un vrai texte y a été lu, et bien. */
  async function papiers(img, o) {
    const l = [];
    let net = false;
    for (const f of BK.Papier.feuilles(img)) {
      let c = f.canvas, d = sures(await lecture(c));
      if (d.confidence < 70) {
        const r = BK.Papier.retourne(c), e = sures(await lecture(r)), mieux = e.confidence > d.confidence;
        (mieux ? c : r).width = 0;
        if (mieux) { c = r; d = e; }
      }
      if (d.confidence >= 60 && d.text.length > 80) net = true;
      parseAll(d.text, Object.assign({}, o, { papier: true })).forEach(b => { b._papier = true; b._vue = bout(c, 480); l.push(b); });
      c.width = c.height = 0;
    }
    // Un bout de table pris pour un ticket, à côté du vrai : seuls restent ceux où l'on comprend quelque chose.
    const bons = l.filter(b => compris([b]) > 1);
    return Object.assign(bons.length ? bons : l.slice(0, 1), { net });
  }
  /**
   * Rend {bets, previews, coupes, rates, photos} ; rates : le rang des captures pas lues ; photos : celui des photos.
   * Sur un pari, _papier et _vue : un ticket en papier, et le voici redressé, à montrer à la place de la photo ; _flou : photo illisible.
   * Une capture à la fois : des dizaines d'images agrandies tenues ensemble
   * font tomber l'onglet d'un téléphone. Une image abîmée n'arrête pas les
   * autres ; un moteur absent ou muet, si (ce qui est déjà lu est gardé).
   */
  async function analyze(files, onStatus, opts = {}) {
    const bets = [], previews = [], rates = [], photos = [];
    let coupes = 0, echec = null;
    statusCb = onStatus || null;
    total = files.length;
    try {
      for (rang = 0; rang < total; rang++) {
        statusPrefix = total > 1 ? `Je lis ta capture ${rang + 1} sur ${total}…` : '';
        statusCb && statusCb(statusPrefix || 'Lecture du ticket… 0 %', rang / total);
        let p = null;
        try {
          const img = await loadImage(files[rang]), o = { forcedBook: opts.forcedBook, today: opts.today }, photo = !!BK.Papier && BK.Papier.photo(img);
          let lus = [], n = 0, net = false;
          const recu = l => l.some(b => b._sur), papier = async () => { try { return await papiers(img, o); } catch (e) { if (e.moteur) throw e; return []; } };
          if (photo) {
            photos.push(rang);
            lus = await papier(); n = compris(lus); net = !!lus.net;
          }
          // Une capture d'écran, ou une photo dont le papier n'a pas tout dit (l'écran d'un ordinateur photographié).
          if (n < 4 || !recu(lus)) {
            p = prep(img);
            const d = await lecture(p.canvas), t = sansMarges(d), l = parseAll(t, Object.assign({ colorCandidates: p.colorCandidates }, o)), m = compris(l);
            if (!lus.length || m > n || (m === n && !recu(lus))) { lus = l; n = m; }
            // Pas vue comme une photo, mais mal lue, ou avec les mots d'un reçu : un papier quand même ?
            if (!photo && BK.Papier && (m < 4 || (!(d.confidence >= 85) && BK.Recu.est(t)))) { const r = await papier(), q = compris(r); if (q > m || (q === m && recu(r) && !recu(l))) { lus = r; n = q; } }
          }
          // Une photo où rien ne se comprend, ou qui n'a pas l'air d'un pari : une fiche vide à remplir, plutôt que des bouts de phrases.
          if (photo && !lus.some(b => pari(b, net))) lus = [Object.assign(lus.find(b => b._sur) || parseAll('', o)[0], { _empty: true, _flou: true })];
          previews[rang] = p ? p.preview : bout(img, 480);
          lus.forEach(b => { b._img = rang; bets.push(b); });
          coupes += lus.coupes || 0;
        } catch (e) {
          echec = e;
          rates.push(rang);
          if (e.moteur) { while (++rang < total) rates.push(rang); }
        } finally { if (p) p.canvas.width = p.canvas.height = 0; }
      }
      if (!bets.length && echec) throw echec;
      return { bets, previews, coupes, rates, photos };
    } finally {
      statusCb = null; statusPrefix = '';
    }
  }

  BK.Ocr = { analyze, parseText, parseAll, decouper, propre, sansDecor, camp };
})(window.BK = window.BK || {});
