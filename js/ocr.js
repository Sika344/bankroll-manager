/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — lecture d'une capture de ticket (BK.Ocr)

   OCR 100 % dans le navigateur (Tesseract.js 5.1.1) : la capture ne quitte
   jamais le téléphone, aucune clé, aucun coût.

   ⚠️ La page n'autorise que ses propres scripts (CSP de index.html) :
   Tesseract est EMBARQUÉ dans vendor/tesseract-5.1.1/ (bibliothèque, worker,
   cœur wasm, modèle français), en chemins RELATIFS à la page (le site vit
   sous /bankroll-manager/ sur GitHub Pages). La CSP autorise
   'wasm-unsafe-eval' (compilation WebAssembly, rien d'autre). Le worker est
   chargé depuis son URL et non en « blob: » (workerBlobURL:false). Le modèle
   est servi décompressé (fra.traineddata, gzip:false).

   Le parseur (parseText) vient du Bankroll Manager validé en juillet (formats
   Winamax combiné/compact, Betclic, Unibet freebet, boost, dates relatives,
   scores rejetés…). Chaque match donne une ligne : marché, choix, cote, sur une
   ou plusieurs lignes du ticket et dans n'importe quel ordre, paris sur un
   joueur compris. Plusieurs choix sur le même match (MyMatch…) : un combiné,
   une ligne par choix. Une capture de « Mes paris » qui
   empile plusieurs tickets est découpée (parseAll) : un pari par ticket.
   Le lien avec les programmes (MatchUp, tous sports) se fait APRÈS, dans
   js/add.js (BK.MU.matchText, BK.Prog.matchText).
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';

  // Résolu au premier usage (pas au chargement : le banc Node lit ce fichier
  // sans document).
  const base = () => new URL('vendor/tesseract-5.1.1/', document.baseURI).href;
  let libPromise = null, worker = null, statusCb = null, statusPrefix = '';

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
          if (m.status === 'recognizing text' && statusCb) statusCb(`${statusPrefix}Lecture du ticket… ${Math.round(m.progress * 100)} %`);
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
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Image illisible')); };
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

    /* canvas OCR : upscale si petit, cap si géant, inversion si ticket sombre */
    const scale = img.width < 900 ? 2 : (img.width > 2200 ? 2200 / img.width : 1);
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const x = c.getContext('2d');
    x.filter = (lum < 128 ? 'invert(1) ' : '') + 'grayscale(1) contrast(1.25)';
    x.drawImage(img, 0, 0, c.width, c.height);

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
    [/\bsets?\b|jeux? décisif|tie.?break|double faute|\baces?\b/i, 'Tennis'],
    [/rebonds?|passes? décisives?|paniers|double[- ]double|triple[- ]double/i, 'Basketball'],
    [/\bessais?\b/i, 'Rugby'], [/touchdowns?|\byards?\b/i, 'Football US'], [/home ?runs?|strike ?outs?/i, 'Baseball'], [/\bkills?\b/i, 'eSport'],
    [/\brounds?\b|\bko\b/i, 'MMA'],
    [/\bbuts?\b|passeurs? décisi|tirs? cadrés?/i, 'Football']
  ];
  const MARKET_HINT = /vainqueur|résultat|1n2|plus de|moins de|\bover\b|\bunder\b|handicap|score exact|nombre de|buteur|double chance|les deux|mi-temps|\btotal\b|marge|écart|\bsets?\b|\bjeux?\b|\bbuts?\b|points?|corners?|cartons?|qualifi|passeurs?|\bpasses?\b|marqueurs?|\bessais?\b|rebonds?|\btirs?\b|touchdowns?|\byards?\b|réceptions?|paniers?|\bcontres?\b|(?:double|triple)[- ]double|home ?runs?|strike ?outs?|\bkills?\b|performance|\bjoueurs?\b|rembours[ée]+ si|tie.?break/i;
  // Une ligne qui dit le choix (« Plus de 24,5 », « 2 ou plus »), pas le nom d'un marché (« Nombre de buts », « Plus/Moins de 2,5 »).
  const CHOIX = /(?:^|[\s:(–-])(?:(?:plus|moins|\+|-)\s?de|over|under|au moins|\+)\s*\d|\d\s*(?:\+|ou plus|ou moins)(?:\s|\)|$)/i;
  const PLUS_MOINS = /plus\s*(?:\/|ou)\s*moins|over\s*\/\s*under/i;
  // « Total de points » est un marché ; « Total 10,00 € », la fin du ticket.
  const TOTAL_JOUE = /^[^A-Za-zÀ-ÿ0-9]*total\s+(?:de\s+|des\s+|d['’])?(?:buts?|points?|jeux|sets?|essais?|corners?|cartons?|tirs?|rebonds?|passes?|touchdowns?|yards?|manches?|rounds?|kills?|maps?|du match|pair|impair)\b/i;
  // Le nom d'un marché commence par là ; un choix, par une équipe, un joueur ou un nombre (« Sinner −3,5 jeux »).
  const MARCHE = /^(?:le |la |les )?(?:résultat|vainqueur|gagnant|nombre|total|handicap|score|buteur|marqueur|passeur|premier|1er|double chance|deux équipes|rembours|points?|rebonds?|passes?|paniers?|tirs?|yards?|touchdowns?|réceptions?|contres?|essais?|cartons?|corners?|buts?|jeux|sets?|kills?|coups sûrs|home ?run|strike ?out|(?:double|triple)[- ]double|performance|joueur|mi-temps|qualifi|écart|marge|tie.?break|gagne au moins)(?![a-zà-ÿ])/i;
  // Lignes du ticket qui ne disent rien du pari : statut, navigation, date seule, précisions de règlement.
  const BRUIT = /^(?:mes paris|en cours|termin[ée]s?|historique|gagnés?|perdus?|validés?|annulés?|remboursés?(?! si)|ticket|pari n|réf|n°|hors prolongations?|prolongations? (?:incluses?|comprises?)|temps réglementaire|multiplex|(?:(?:lun|mar|mer|jeu|ven|sam|dim)[a-zé]*\.?\s+)?\d{1,2}(?:\/\d{1,2}|\s+(?:janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec)))(?![a-zà-ÿ])/i;
  // Plusieurs choix sur un même match, vendus sous une seule cote.
  const SUR_MESURE = /my ?match|bet ?builder|(?:créa|crea|mon|même) ?(?:pari|combi|match)|sur[- ]mesure/i;

  /* ── Parseur texte → pari ───────────────────── */
  const num = s => parseFloat(String(s).replace(/[\s\u202f\u00a0]/g, '').replace(',', '.'));
  const localISO = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  function oddsInLine(l) {
    // Pas de lookbehind : un iPhone d'avant iOS 16.4 refuserait tout le fichier.
    return [...l.matchAll(/(^|\D)(\d{1,3}[.,]\d{2})(?!\d)(?!\s*[€%])/g)]
      .map(m => num(m[2])).filter(v => v >= 1.01 && v <= 150);
  }

  /* nettoyage des fragments : bruit d'icônes OCR, jetons parasites, dates/heure en fin */
  const cleanFrag = s => {
    let t = String(s)
      .replace(/^[^0-9A-Za-zÀ-ÿ(]+/, '')                       /* symboles/icônes en tête (©, ®, ✕…) */
      .replace(/^([a-zà-ÿ]{1,3})\s+(?=[A-ZÀ-Ý])/, '')          /* jeton minuscule court parasite ("sie", "ee"…) */
      .replace(/\b(?:auj\.?|aujourd'?hui|demain)\b.*$/i, '')    /* date relative en fin de ligne */
      .replace(/\s\d{1,2}[:h]\d{2}\b.*$/, '')                  /* heure en fin de ligne */
      .replace(/[^\wÀ-ÿ).%€!?]+$/, '')                          /* ponctuation orpheline en fin */
      .trim();
    return t;
  };

  /* lignes "affiche" (Équipe A - Équipe B) */
  const stripOdds = s => s.replace(/(^|\D)\d{1,3}[.,]\d{2}\s*$/, '$1').trim();
  const matchLine = l => {
    if (/€/.test(l) || MARKET_HINT.test(l) || /[·•]/.test(l)) return null;
    const m = l.match(/^(.{2,40}?)\s+(?:-|–|—|vs\.?)\s+(.{2,40})$/i);
    if (!m) return null;
    if (/^[\d\s.,]+$/.test(m[1]) && /^[\d\s.,]+$/.test(m[2])) return null; /* score */
    const a = cleanFrag(m[1]), b = cleanFrag(m[2]);
    if (!a || !b) return null;
    return (a + ' - ' + b).replace(/\s+/g, ' ').trim();
  };

  function parseText(raw, opts = {}) {
    const today = opts.today ? new Date(opts.today + 'T12:00:00') : new Date();
    const text = raw.replace(/[\u202f\u00a0]/g, ' ');
    const low = text.toLowerCase();
    const lines = text.split(/\n/).map(l => l.replace(/\s{2,}/g, ' ').trim()).filter(Boolean);

    /* bookmaker : présélection utilisateur > mots-clés > couleur */
    let bookmaker = null;
    if (opts.forcedBook) bookmaker = opts.forcedBook;
    else {
      for (const [w, name] of BOOK_WORDS) if (low.includes(w)) { bookmaker = name; break; }
      if (!bookmaker && opts.colorCandidates?.length === 1) bookmaker = opts.colorCandidates[0];
    }

    /* montants */
    // Système : « mise par combinaison » puis « mise totale » → la totale.
    const mStake = low.match(/mise\s+totale[^0-9€]{0,15}(\d[\d\s]*[.,]?\d*)\s*€/i) || low.match(/mise[^0-9€]{0,15}(\d[\d\s]*[.,]?\d*)\s*€/i);
    const stake = mStake ? num(mStake[1]) : null;
    const mGain = low.match(/gains?(?:\s+(?:potentiels?|éventuels?|possibles?|nets?))?[^0-9€]{0,12}(\d[\d\s]*[.,]?\d*)\s*€/i);
    const gains = mGain ? num(mGain[1]) : null;

    /* cote totale explicite */
    let totalOdds = null;
    const mTot = low.match(/cote\s+(?:totale|finale|globale|du combiné)[^0-9]{0,10}(\d{1,3}[.,]\d{1,2})/i);
    if (mTot) totalOdds = num(mTot[1]);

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
      const mc = low.match(/(?:encaissé|récupéré)[^0-9€]{0,12}(\d[\d\s]*[.,]?\d*)\s*€/i);
      if (mc) cashoutAmount = num(mc[1]);
    }
    else if (/(?:^|[^a-zà-ÿ])gagné(?![a-zà-ÿ])/i.test(low)) status = 'won';
    else if (/\bperdu\b/i.test(low)) status = 'lost';
    else if (/remboursé(?!e?s? si)|annulé/i.test(low)) status = 'void';   // « Remboursé si match nul » : un marché

    /* date de l'événement */
    let eventDate = null;
    if (/aujourd'?hui|\bauj\.?(?=\s|$)/im.test(low)) eventDate = localISO(today);
    else if (/demain/i.test(low)) eventDate = localISO(new Date(+today + 864e5));
    else {
      const MONTHS = { janv: 0, févr: 1, fevr: 1, mars: 2, avr: 3, mai: 4, juin: 5, juil: 6, août: 7, aout: 7, sept: 8, oct: 9, nov: 10, déc: 11, dec: 11 };
      const dm = low.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
      const dn = low.match(/(\d{1,2})\s+(janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec)/i);
      if (dm) {
        let y = dm[3] ? +dm[3] : today.getFullYear();
        if (y < 100) y += 2000;
        const d = new Date(y, +dm[2] - 1, +dm[1]);
        if (!isNaN(d)) eventDate = localISO(d);
      } else if (dn) {
        const d = new Date(today.getFullYear(), MONTHS[dn[2].toLowerCase()], +dn[1]);
        if (!isNaN(d)) eventDate = localISO(d);
      }
    }

    /* compétition : motif "Compétition · date/heure" puis liste connue */
    let competition = null;
    for (const l of lines) {
      const parts = l.split(/\s*[·•]\s*/);
      if (parts.length >= 2 && parts[0].length <= 40 && /[a-zà-ÿ]/i.test(parts[0])
        && /aujourd|demain|\d{1,2}[h:]\d{2}|\d{1,2}\//i.test(parts.slice(1).join(' '))) {
        competition = parts[0].trim(); break;
      }
    }
    if (!competition) for (const [re] of COMP_SPORT) {
      const m = text.match(re);
      if (m) { competition = m[0].trim().replace(/\b\p{L}/gu, c => c.toUpperCase()); break; }
    }

    const isBreak = l => /^[^A-Za-zÀ-ÿ0-9]*(mise|gains?|cote totale|total|cash ?out|compl[ée]ter|parier|valider|encaiss)/i.test(l) && !TOTAL_JOUE.test(l);
    const NAME_MARKET = /^((?:le\s+)?(?:vainqueur|victoire|gagnant)(?:\s+d[ue]\s+match)?|résultat(?:\s+d[ue]\s+match)?(?:\s+1n2)?)\s*:?\s+(.+)$/i;
    const TYPE_WORD = /^(?:paris?\s+)?(simple|combinés?|systèmes?|live|en direct|freebets?|boost(?:ée?)?)(?![a-zà-ÿ])/i;   // « Pari simple » : en-tête, pas un choix (« Liverpool » en est un)
    const trouve = (liste, t) => (liste.find(([re]) => re.test(t)) || [])[1] || null;
    let sport = trouve(SPORT_WORDS, text) || trouve(COMP_SPORT, text);

    const matchIdx = [];
    lines.forEach((l, i) => { if (matchLine(l)) matchIdx.push(i); });
    const affiche = i => matchLine(lines[i]);
    /** Le moteur du site reconnaît-il ce marché ? (juge de paix : « Dembélé buteur » se suffit, « Nombre de buts » attend son choix) */
    const connu = (m, p, ev) => {
      const c = String(ev || '').split(/\s+-\s+/);
      return !!(BK.Markets && c.length === 2 && BK.Markets.parseAny(m || '', p || '', c[0], c[1], sport || trouve(MARKET_SPORT, m + ' ' + p) || 'Football'));
    };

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
          if (!l || TYPE_WORD.test(l) || BRUIT.test(l) || (SUR_MESURE.test(l) && !l.includes(':'))) return;
          const o = oddsInLine(l), nu = stripOdds(l);
          const cote = () => { if (o.length && c.odds == null) c.odds = /au lieu de/i.test(l) ? o[0] : o[o.length - 1]; };
          if ((o.length === 1 && /^[\d\s.,x]+$/i.test(l)) || /^cotes?(?![a-zà-ÿ])/i.test(l)) return cote(); /* ligne = juste la cote */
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
          } else if (court(nu) || (/^\d{1,3}\s?-\s?\d{1,3}$/.test(nu) && (o.length || /score/i.test(c.market || '')))) {   /* score exact, pas le score du match */
            if (!c.pick) c.pick = nu;                                       /* choix seul sur sa ligne (Betclic) */
            else if (estChoix(c.pick) && !/[:–]| - /.test(c.pick) && (!c.market || /point|rebond|passe|tir|yard|panier|réception|kill|joueur|performance/i.test(c.market)) && !connu(c.market, c.pick, ev)) joindre(nu, c.pick);
          }
          cote();
        }
      };
    }
    /** Les choix d'un match → lignes du pari. Un choix de trop (texte promotionnel, bas de page) n'est gardé que s'il est reconnu. */
    let coteGroupe = null;
    function lignes(ev, lu) {
      let L = lu.choix.filter(x => x.market || x.pick);
      const cotes = lu.choix.map(x => x.odds).filter(x => x != null);
      if (L.length > 1 && !SUR_MESURE.test(text)) L = L.filter((x, i) => !i || connu(x.market, x.pick, ev));
      if (!L.length) L = [{ market: null, pick: null }];
      const chacun = L.every(x => x.odds != null);
      // Une seule cote pour plusieurs choix : c'est celle de l'ensemble, pas du premier.
      if (L.length > 1 && !chacun && cotes.length) coteGroupe = (coteGroupe || 1) * cotes[cotes.length - 1];
      return L.map(x => ({
        event: ev,
        market: x.market ? cleanFrag(x.market) || null : null,
        pick: x.pick ? cleanFrag(x.pick) || null : null,
        odds: L.length > 1 ? (chacun ? x.odds : null) : cotes.length ? cotes[0] : null
      }));
    }

    /* extraction des sélections : les lignes sous chaque affiche, ou au-dessus (format compact) */
    const selections = [];
    const sous = matchIdx.map((idx, k) => {
      const lu = lecteur(affiche(idx)), end = k + 1 < matchIdx.length ? matchIdx[k + 1] : lines.length;
      for (let j = idx + 1; j < end && !isBreak(lines[j]); j++) lu.lire(lines[j]);
      return lu;
    });
    /** En remontant depuis la première affiche, jusqu'à avoir le marché, le choix et la cote. */
    const dessus = () => {
      const lu = lecteur(affiche(matchIdx[0]));
      for (let j = matchIdx[0] - 1; j >= 0 && !lu.plein(); j--) {
        const l = cleanFrag(lines[j]), a = lu.choix[0], entete = TYPE_WORD.test(l) || BRUIT.test(l) || BOOK_WORDS.some(([w]) => l.toLowerCase().includes(w));
        if (isBreak(lines[j]) || (a.odds != null && (a.pick || a.market) && (entete || /[€·•]/.test(lines[j])))) break;
        if (!entete) lu.lire(lines[j]);
      }
      return lu;
    };
    const haut = matchIdx.length ? dessus() : null;
    const compact = matchIdx.length > 1 && haut.choix[0].odds != null && sous[sous.length - 1].vide();
    matchIdx.forEach((idx, k) => {
      let lu = sous[k];
      if (compact) {
        // Chaque choix est au-dessus de son match : celui du premier vient d'en haut, les autres d'entre deux matchs.
        lu = k ? sous[k - 1] : haut;
      } else if (k === 0 && (!lu.choix.some(x => x.odds != null) || !lu.choix.some(x => x.pick || x.market))) {
        const a = lu.choix[0], h = haut.choix[0];
        if (lu.vide()) lu = haut;
        else { a.odds = a.odds ?? h.odds; a.market = a.market || h.market; a.pick = a.pick || h.pick; }
      }
      selections.push(...lignes(affiche(idx), lu));
    });

    /* repli : aucune affiche détectée mais un marché coté */
    if (!selections.length) {
      for (const l of lines) {
        if (/€|mise|gains?|cote/i.test(l.toLowerCase()) || /[·•]/.test(l)) continue;
        const o = oddsInLine(l);
        if (!MARKET_HINT.test(l) && !o.length) continue;
        let market = null, pick = null;
        if (l.includes(':')) {
          const ci = l.indexOf(':');
          market = stripOdds(l.slice(0, ci).trim());
          pick = stripOdds(l.slice(ci + 1).trim()) || null;
        } else {
          market = stripOdds(l);
        }
        selections.push({ event: null, market, pick, odds: o.length ? o[o.length - 1] : null });
        break;
      }
    }

    /* cote totale : repli sélections puis gains/mise */
    if (!totalOdds) {
      const withOdds = selections.filter(s => s.odds);
      if (coteGroupe) totalOdds = +withOdds.reduce((a, s) => a * s.odds, coteGroupe).toFixed(2);
      else if (withOdds.length === selections.length && selections.length === 1) totalOdds = selections[0].odds;
      else if (withOdds.length === selections.length && selections.length > 1)
        totalOdds = +withOdds.reduce((a, s) => a * s.odds, 1).toFixed(2);
      else if (stake && gains && gains > 0) {
        const r = gains / stake + (isFreebet ? 1 : 0);
        if (r >= 1.01 && r <= 1000) totalOdds = +r.toFixed(2);
      }
    }

    /* type de pari */
    let betType = 'simple';
    if (/systèmes?|system/i.test(low)) betType = 'systeme';
    else if (/combinés?/i.test(low) || selections.length > 1) betType = 'combine';

    /* sport : dit par le ticket, sinon par le marché */
    if (!sport) sport = trouve(MARKET_SPORT, selections.map(s => (s.market || '') + ' ' + (s.pick || '')).join(' '));
    /* heuristique : "Prénom Nom - Prénom Nom" sur un marché Vainqueur → tennis (défaut FR pour duels de personnes) */
    if (!sport) {
      const TEAM_WORD = /\b(fc|cf|sc|ac|as|rc|us|st|utd|united|city|real|club|racing|olympique|saint|athletic|sporting|inter|dynamo)\b/i;
      for (const s of selections) {
        if (!s.event || !/vainqueur|victoire|gagnant/i.test(s.market || '')) continue;
        const sides = s.event.split(/\s+-\s+/);
        if (sides.length === 2 && sides.every(sd => {
          const toks = sd.trim().split(/\s+/);
          return toks.length >= 2 && toks.length <= 3
            && toks.every(t => /^[A-ZÀ-Ý]/.test(t))
            && !TEAM_WORD.test(sd) && !/\d/.test(sd);
        })) { sport = 'Tennis'; break; }
      }
    }

    const empty = !stake && !totalOdds && !selections.length;
    return {
      bookmaker, sport, competition, betType, selections, totalOdds, stake,
      isLive, isFreebet, isBoost, baseOdds, status, cashoutAmount,
      eventDate, betDate: null,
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
  /** Les paris d'une capture : un, ou plusieurs empilés (même bookmaker). .coupes : voir decouper. */
  function parseAll(raw, opts = {}) {
    const blocs = decouper(raw);
    const tout = parseText(raw, opts);
    if (blocs.length < 2 && !blocs.coupes) return Object.assign([tout], { coupes: 0 });
    const book = opts.forcedBook || tout.bookmaker || undefined;
    const bets = blocs.map(b => {
      const d = parseText(b.texte, Object.assign({}, opts, { forcedBook: book }));
      if (b.partiel) d._partiel = true;
      return d;
    }).filter(d => !d._empty && d.selections.some(s => s.event));
    return Object.assign(bets.length ? bets : [tout], { coupes: bets.length ? blocs.coupes : 0 });
  }

  /* ── API principale ───────────────────────────────────────────────────── */
  async function analyze(files, onStatus, opts = {}) {
    statusCb = onStatus || null;
    try {
      const preps = [];
      for (const f of files) preps.push(prep(await loadImage(f)));
      const previews = preps.map(p => p.preview);
      const w = await getWorker();
      const bets = [];
      let coupes = 0;
      for (let i = 0; i < preps.length; i++) {
        statusPrefix = files.length > 1 ? `Ticket ${i + 1}/${files.length} — ` : '';
        onStatus && onStatus(`${statusPrefix}Lecture du ticket… 0 %`);
        const g = garde(90000, 'lecture');
        let data;
        try { ({ data } = await Promise.race([w.recognize(preps[i].canvas), g.p])); }
        catch (e) { throw messageEchec(e); }
        finally { g.off(); }
        const lus = parseAll(data.text || '', { colorCandidates: preps[i].colorCandidates, forcedBook: opts.forcedBook, today: opts.today });
        lus.forEach(b => { b._img = i; bets.push(b); });
        coupes += lus.coupes || 0;
      }
      return { bets, previews, coupes };
    } finally {
      statusCb = null; statusPrefix = '';
    }
  }

  BK.Ocr = { analyze, parseText, parseAll, decouper };
})(window.BK = window.BK || {});
