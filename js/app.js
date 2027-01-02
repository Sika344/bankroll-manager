/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — orchestration (BK.App)

   Ordre de démarrage : l'appareil d'abord (affichage immédiat, avec reprise
   du Bankroll Manager de juillet), puis le compte s'il y en a un.
   BK.Caps dit ce que le compte permet ; tout le reste du site le lit là :
     premium    — MatchUp Premium (profil, ou réponse du serveur)
     mu         — données MatchUp : programme, cotes, analyse. Premium
                  SEULEMENT.
     autoSettle — paris réglés tout seuls : tout compte connecté, abonné ou
                  non (tennis : js/finaux.js ; neuf autres sports :
                  js/resultats.js)
     acces      — paris illimités et synchro : abonné Bankroll ou Premium
     abonne     — abonnement Bankroll (5 €/mois) actif
   La liste des matchs à venir (js/prog.js) suit « acces » : abonné ou Premium.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, S = BK.Store, UI = BK.UI, esc = U.esc;
  var VIEWS = ['dash', 'hist', 'add', 'ana', 'set'], AVEC_POTES = BK.CONF.MODE_POTES;
  if (AVEC_POTES) VIEWS.push('potes');
  var app = { view: 'dash', key: null, lastSettle: 0, raf: 0, retry: null, rates: 0, connexion: Promise.resolve(), retour: null, porte: null };
  // Lecture du compte ratée : secondes avant chaque nouvel essai (le dernier délai se répète).
  var ESSAIS = [2, 4, 8, 15, 30, 60];
  BK.Caps = { account: false, premium: false, mu: false, autoSettle: false, acces: false, abonne: false };

  /** BK.Caps d'après le compte (profil) et la réponse du serveur (S.access). */
  function majCaps() {
    var A = BK.Auth || {}, ac = S.access || {};
    var premium = !!(A.user && (A.premium || (ac.connu && ac.premium)));
    BK.Caps = {
      account: !!A.user, premium: premium, mu: premium, autoSettle: !!A.user,
      acces: premium || !!ac.acces || S.mode === 'cloud',
      abonne: !!(ac.abonnement && ac.abonnement.actif)
    };
    return BK.Caps;
  }

  function $(id) { return document.getElementById(id); }

  /* ── Navigation ───────────────────────────────────────────────────────── */
  function go(v, push) {
    if (VIEWS.indexOf(v) === -1) v = 'dash';
    var change = v !== app.view;
    // Changer d'onglet (bouton « retour » du téléphone compris) referme la fiche ouverte.
    if (change) UI.fermerFeuille();
    // Et on n'attend plus la porte demandée : elle ne s'ouvrira pas par-dessus ce qu'on fait maintenant.
    if (S.mode !== 'demo') app.porte = null;
    app.view = v;
    document.querySelectorAll('.bk-tabs [data-view]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.view === v)); });
    document.querySelectorAll('.bk-view').forEach(function (s) { s.hidden = s.id !== 'v-' + v; });
    // Mode potes, au téléphone : la barre du bas tient cinq onglets, Réglages est le bouton du haut.
    if (AVEC_POTES) $('bk-reglages').setAttribute('aria-pressed', String(v === 'set'));
    // La bankroll de départ ne se demande que sur l'accueil : ailleurs, l'écran va droit au but.
    document.body.classList.toggle('bk-hors-accueil', v !== 'dash');
    document.body.classList.toggle('bk-chez-potes', v === 'potes');
    if (push !== false && location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
    if (v === 'potes') BK.Potes.ouvrir();
    renderView();
    // On arrive en haut de l'onglet, tout de suite : jamais au milieu, à la hauteur où on avait laissé l'autre,
    // ni sur une page qui défile encore quand on touche un bouton.
    if (change) window.scrollTo(0, 0);
  }
  /** L'onglet où l'on est déjà : retouché, il remonte en douceur. */
  function remonter(v) { if (v === app.view) window.scrollTo({ top: 0, behavior: 'smooth' }); }
  /* Les portes de la page de vente (index.html) et de resilier.html : app.html#connexion ouvre la connexion par-dessus
     l'accueil de l'outil. Elles attendent de savoir si quelqu'un est connecté (brancher). */
  var PORTES = {
    connexion: function () { UI.accountModal(); },
    compte: function () { UI.compteModal(); },
    abonnement: function () { UI.paywall(''); },
    exemple: exemple,
    transfert: function () { BK.Transfert.ouvrir(); },
    // Résilier : le portail de paiement s'il y a un abonnement ; sinon la connexion, ou l'état du compte.
    resilier: function () {
      if (BK.Caps.abonne) ouvrirPortail();
      else if (BK.Auth.user) UI.accountModal();
      else UI.loginModal('Connecte-toi : la page pour résilier s\'ouvre juste après.', 'resilier');
    },
    // Connecté à l'ancienne adresse du site (js/adresse.js) : la session n'a pas suivi.
    retrouver: function () { if (!BK.Auth.user) UI.loginModal('Le site a changé d\'adresse : reconnecte-toi ici pour retrouver ton compte.'); }
  };
  /** L'exemple, sur l'onglet où l'on est : montré, ou remis quand le compte, une fois lu, vient de passer devant. */
  function exemple() { if (S.mode !== 'demo') S.startDemo(BK.Demo.build()); }
  /** L'adresse : un onglet (#hist), une porte (#connexion), ou une invitation du mode potes (#rejoindre-CODE). */
  function allerA(h) {
    // Mode potes mis de côté : son onglet et ses invitations mènent à l'accueil, et le disent.
    if (!AVEC_POTES && /^(?:potes$|rejoindre-)/.test(h)) { go('dash'); window.scrollTo(0, 0); UI.toast('Les groupes de potes sont fermés pour l\'instant.', 'info'); return; }
    if (AVEC_POTES && BK.Potes.invitation(h)) { go('potes'); window.scrollTo(0, 0); return; }
    if (PORTES.hasOwnProperty(h)) {
      go('dash');
      window.scrollTo(0, 0);
      // L'exemple : tout de suite. Sauf si les paris d'un compte sont déjà à l'écran : une fois le compte relu, sinon ils passeraient devant.
      if (h === 'exemple' && !indiceCompte()) exemple();
      app.porte = h;
      app.connexion.then(ouvrirPorte);
      return;
    }
    go(h || 'dash', false);
  }
  /** Une fois, dès que le compte est connu. */
  function ouvrirPorte() {
    var p = app.porte;
    if (!p || !BK.Auth.ready) return;
    app.porte = null;
    PORTES[p]();
  }
  function renderView() {
    // Bankroll affichée : la barre sert partout sauf dans Réglages et chez les potes.
    UI.scopeBar(app.view === 'set' || app.view === 'potes');
    if (app.view === 'dash') UI.dash();
    else if (app.view === 'potes') BK.Potes.render();
    else if (app.view === 'add') BK.Add.render();
    else if (app.view === 'hist') UI.hist();
    else if (app.view === 'ana') UI.ana();
    else if (app.view === 'set') UI.settings();
  }
  function dessiner() {
    UI.acct(); UI.syncBar(); UI.gate(); renderView();
  }
  /** Redessine à la prochaine image, jamais sous un appui en cours. */
  function renderAll() {
    cancelAnimationFrame(app.raf);
    app.raf = requestAnimationFrame(function () { U.apresAppui(dessiner); });
  }

  /* ── Compte ───────────────────────────────────────────────────────────── */
  function onAuth(A) {
    var user = A && A.user, premium = !!(A && A.premium);
    var key = (user ? user.id : 'anon') + '|' + premium;
    UI.acct();
    if (key === app.key) return;            // rappelé à chaque rafraîchissement de jeton
    app.key = key;
    majCaps();
    BK.MU.invalidate();                     // Premium ↔ rien de MatchUp
    BK.Potes.auth();                        // le groupe d'un compte, ou l'exemple
    BK.Partage.auth();                      // sa page publique, oubliée avec la session
    app.rates = 0;
    brancher();
  }
  /** Lit le compte connecté. Lecture ratée (réseau, serveur muet) : retentée
   *  toute seule, vite d'abord, puis de moins en moins souvent. */
  function brancher() {
    var A = BK.Auth, user = A && A.user;
    clearTimeout(app.retry);
    app.connexion = S.connect(user ? user.id : null).then(function () {
      majCaps();
      renderAll();
      var rate = S.aRelire();
      if (rate) app.retry = setTimeout(function () { if (S.aRelire()) brancher(); }, ESSAIS[Math.min(app.rates++, ESSAIS.length - 1)] * 1e3);
      else app.rates = 0;
      if (app.rates > 1) return;            // encore raté : la suite a déjà été faite au premier essai
      if (BK.Caps.mu) BK.MU.load().catch(function () { /* affiché dans la vue */ });
      autoSettle(true);
      if (A && A.ready) { apresRetour(); ouvrirPorte(); }
    }, function (e) { console.warn('[bk] connexion du compte', e); });
    renderAll();
  }
  /** Horaires et drapeaux viennent de matchup-tennis.fr : l'outil s'ouvre sans les attendre, les drapeaux se posent à leur arrivée. */
  function fichiersMU() {
    BK.MU.fichier('horaire.js');
    if (!window.tFlag) BK.MU.fichier('drapeaux.js').then(function (la) { if (la && app.view !== 'set' && app.view !== 'potes') renderAll(); });
  }
  /** Réseau revenu, onglet repris ou bouton « Réessayer » : tout de suite, sans attendre le prochain essai.
   *  Ce qui attendait part, puis le compte est relu : un pari ajouté sur un autre appareil arrive ici. */
  function reprendre() {
    fichiersMU();
    if (S.aRelire()) { app.rates = 0; brancher(); return app.connexion; }
    return S.mode === 'cloud' ? S.flush().then(function () { return S.rafraichir(2 * 60e3); }) : Promise.resolve();
  }
  /** Les résultats après le compte : un pari déjà réglé à la main sur un autre appareil ne l'est pas une seconde fois ici. */
  function toutReprendre() { reprendre().then(function () { autoSettle(false); }); }

  /* ── Abonnement ───────────────────────────────────────────────────────── */
  /** Message lisible pour une erreur de paiement / portail. */
  function messageAbo(err) {
    var b = (err && err.body) || {};
    if (err && err.status === 409 && b.error === 'deja_premium') return 'Le Bankroll Manager est déjà inclus dans ton abonnement MatchUp Premium.';
    if (err && err.status === 409) return 'Ton abonnement est déjà actif.';
    if (err && err.status === 403) return 'L\'abonnement ouvre très bientôt : réessaie dans quelques jours.';
    if (err && err.status === 401) return 'Session expirée : reconnecte-toi.';
    if (err && err.status === 0) return 'Pas de connexion : réessaie quand le réseau revient.';
    if (err && err.status >= 500 && b.message) return b.message;
    if (err && err.status >= 500) return 'Paiement indisponible pour le moment : réessaie dans un instant.';
    return (err && err.message) || 'Action impossible.';
  }

  /** Après un paiement réussi : l'accès s'ouvre dès que Stripe a confirmé
   *  (webhook ou relecture « verifier »), quelques secondes en général. */
  async function activer() {
    S.notice = { type: 'info', text: 'Paiement reçu : activation de ton abonnement…', busy: true };
    renderAll();
    for (var i = 0; i < 15; i++) {
      try {
        await S.verifier();
        if (S.access.acces) {
          S.notice = null; majCaps(); renderAll();
          UI.toast('Abonnement actif ✓ Paris illimités, synchronisés sur tous tes appareils.', 'ok');
          return true;
        }
      } catch (e) {
        if (e && (e.status === 401 || e.status === 403)) break;
      }
      await new Promise(function (r) { setTimeout(r, 2000); });
    }
    S.notice = { type: 'warn', text: 'Ton paiement est enregistré par Stripe, mais l\'activation tarde. Recharge la page dans une minute ; si rien ne change, écris à contact@matchup-tennis.fr.' };
    renderAll();
    return false;
  }

  /** Retour de la page Stripe (?abonnement=ok|annule), une fois le compte branché. */
  function apresRetour() {
    var r = app.retour;
    if (!r) return;
    app.retour = null;
    if (r === 'annule') { UI.toast('Paiement annulé : rien n\'a été prélevé.', 'info'); return; }
    if (!BK.Auth.user) { UI.toast('Connecte-toi avec le compte qui a payé pour activer ton abonnement.', 'warn'); UI.loginModal(); return; }
    if (BK.Caps.acces) { UI.toast('Abonnement actif ✓', 'ok'); return; }
    activer();
  }

  async function allerAuPaiement(msg, formule) {
    if (msg) msg.textContent = 'Ouverture de la page de paiement…';
    var url = await S.checkout(formule);
    location.assign(url);
  }
  /** Formule annuelle pas (encore) en vente : l'offre passe à la mensuelle. */
  function sansAnnuel(f) {
    var box = f.querySelector('.formules');
    if (box) box.remove();
    var p = f.querySelector('.cta-prix');
    if (p) p.textContent = BK.CONF.PRIX;
  }

  function ouvrirPortail() {
    S.portail().then(function (url) {
      // Stripe ramène à l'adresse du site, où se trouve la page de vente : js/avant.js y lit ce mot et rouvre l'outil.
      try { sessionStorage.setItem('bk_retour', 'set'); } catch (_) { /* il restera un bouton à toucher */ }
      location.assign(url);
    }, function (err) { UI.toast(messageAbo(err), 'err'); });
  }

  /* ── Règlement automatique + horaires / clôtures depuis le programme ──── */
  /** Les autres sports, tout compte connecté : reports, clôtures, règlement. n compte ce qui a été réglé, et ce qui reste à trancher. */
  async function passeSports(n) {
    var R = BK.Resultats, muet = null;
    if (!S.state.bets.some(BK.Prog.attend)) return;
    await BK.Prog.load();
    // Les journées des matchs finis, puis la fiche de ceux qui en ont besoin (buteurs, corners…).
    try { await R.lire(R.besoins(S.state.bets)); await R.lireFiches(R.fiches(S.state.bets)); } catch (e) { muet = e; }
    noterRegles(BK.Prog.refresh(S.state.bets), n);
    if (muet) throw muet;
  }
  /** « Plus de 17,5 buts sur les 6 matchs de Ligue 2 » : leurs scores, additionnés (js/multi.js). Tout compte connecté. */
  async function passeMulti(n) {
    var muet = null;
    if (!S.state.bets.some(BK.Multi.attend)) return;
    try { await BK.Resultats.lire(BK.Multi.besoins(S.state.bets)); } catch (e) { muet = e; }
    noterRegles(BK.Multi.refresh(S.state.bets), n);
    if (muet) throw muet;
  }
  /** Écrit ce qu'une source a réglé, ou laissé à trancher, et le compte. */
  function noterRegles(r, n) {
    S.applyPatches(r.map(function (x) { return { id: x.id, patch: x.patch }; }));
    r.forEach(function (x) { if (x.regle) n.regles++; else if (x.revue) n.revues++; });
  }
  /** MatchUp Premium : horaires et clôtures, vitesse des courts, joueurs pas encore lus. */
  async function passeMatchUp() {
    if (!BK.Caps.mu) return;
    if (S.state.bets.some(function (b) { return b.status === 'pending' && (b.selections || []).some(function (s) { return s.mu; }); })) {
      await BK.MU.load();
      S.applyPatches(BK.MU.refreshFromSlate(S.state.bets));
    }
    if (BK.MU.sansVitesse(S.state.bets)) {
      await BK.MU.vitesses();
      S.applyPatches(BK.MU.completerVitesses(S.state.bets), true);
    }
    // Pari noté après le match, enregistré avant que ses joueurs soient lus.
    if (BK.Passes.aLire(S.state.bets).length) {
      await BK.Passes.lireManquants(S.state.bets);
      S.applyPatches(BK.Passes.completer(S.state.bets), true);
    }
  }
  /** Tennis : les résultats, pour tout compte connecté. */
  async function passeTennis(n) {
    var r = await BK.Settle.run(function () { return S.state.bets; });
    S.applyPatches(r.patches);
    r.patches.forEach(function (x) { if (x.patch.status) n.regles++; else if ((x.patch.selections || []).some(function (s) { return s.review; })) n.revues++; });
    if (r.errors.length) console.warn('[bk] scores du tennis :', r.errors.join(' · '));
  }

  /** Combiné dont toutes les lignes ont leur résultat : il se règle dès qu'on peut calculer sa cote. */
  function finirCombines() {
    var n = S.applyPatches(BK.Settle.finir(S.state.bets));
    if (n) UI.toast(n > 1 ? n + ' combinés réglés ✓' : 'Combiné réglé ✓', 'ok');
  }

  /** Un pari vient d'être noté sans son match : cherché tout de suite, pas au prochain passage. */
  function retrouver(raison) {
    var r = BK.Liens.reste(S.state.bets);
    if (!r.mu && !r.fin && !r.prog && !S.state.bets.some(BK.Multi.attend)) return;
    clearTimeout(app.lien);
    app.lien = setTimeout(function () { autoSettle(true, raison === 'add'); }, 500);
  }
  /** Un pari noté à l'instant vient de trouver son match à venir : il n'y a plus rien à faire. (Match déjà joué : c'est le règlement qui le dit.) */
  function annoncerLiens(ids) {
    var t = Date.now(), n = S.state.bets.filter(function (b) {
      return ids.indexOf(b.id) !== -1 && b.selections.every(function (s) {
        return s.mu ? BK.Caps.autoSettle && BK.Markets.valid(s.mk) && s.mu.start > t : !!s.ev && s.ev.start > t && BK.Prog.regleSeul(s);
      });
    }).length;
    if (n) UI.toast('Match trouvé : ' + (n > 1 ? n + ' paris se règleront tout seuls ✓' : 'ce pari se règlera tout seul ✓'), 'ok');
  }

  /** Tout ce qui peut se régler se règle : tout compte connecté, chaque source pour ceux qui y ont droit.
   *  dire : un pari vient d'être noté, on annonce si son match est trouvé. */
  async function autoSettle(force, dire) {
    if (!BK.Caps.account || !S.canWrite()) return;
    if (!force && Date.now() - app.lastSettle < 4 * 60e3) return;
    app.lastSettle = Date.now();
    var n = { regles: 0, revues: 0 };
    // Une source qui ne répond pas n'empêche pas les autres de régler les leurs.
    async function etape(nom, fn) { try { await fn(n); } catch (e) { console.warn('[bk] ' + nom, e); } }
    // Paris notés sans leur match : retrouvé d'abord, la suite les règle (js/liens.js).
    await etape('match retrouvé', async function () { var l = await BK.Liens.passer(); if (dire) annoncerLiens(l); });
    await etape('autres sports', passeSports);
    await etape('plusieurs matchs', passeMulti);
    await etape('programme MatchUp', passeMatchUp);
    await etape('scores du tennis', passeTennis);
    annoncerReglement(n);
    // Un pari sur un joueur, noté sans son match : son équipe d'abord, son match ensuite (js/joueurs.js). Plus long que le reste, donc après.
    if (!BK.Joueurs.reste(S.state.bets)) return;
    n = { regles: 0, revues: 0 };
    await etape('match du joueur', async function () {
      var x = await BK.Joueurs.passer();
      n.revues += x.perdus;
      if (!x.lies.length) return;
      if (dire) annoncerLiens(x.lies);
      await passeSports(n);
    });
    annoncerReglement(n);
    // Rien n'a changé dans les paris, mais on en sait plus : la ligne sous chacun le dit.
    if (app.view === 'dash' || app.view === 'hist') renderAll();
    U.apresAppui(BK.Fiche.maj);
  }
  function annoncerReglement(n) {
    if (n.regles) UI.toast(n.regles + ' pari' + (n.regles > 1 ? 's réglés' : ' réglé') + ' automatiquement ✓', 'ok');
    if (n.revues) UI.toast(n.revues + ' pari' + (n.revues > 1 ? 's' : '') + ' à vérifier (abandon, report, marché libre…)', 'warn');
  }

  /* ── Export ───────────────────────────────────────────────────────────── */
  function download(name, content, type) {
    var blob = new Blob([content], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  /** liste : seulement ces paris (ceux affichés dans l'historique) ; sinon tous, du plus ancien au plus récent. */
  function exportCSV(liste, partiel) {
    var cols = ['Date', 'Bookmaker', 'Type', 'Sport', 'Compétition', 'Événement', 'Marché', 'Sélection', 'Circuit', 'Surface', 'Cote', 'Cote de clôture', 'Mise', 'Statut', 'Profit',
      'Réglé automatiquement', 'Value MatchUp', 'Freebet', 'Boost', 'Live', 'Source', 'Notes',
      'Niveau', 'Tipster', 'Confiance', 'Ma proba (%)', 'Stratégies', 'Cashback', 'Pourquoi', 'Préparation', 'Appui', 'Avec le recul', 'Style joué', 'Style adverse'];
    // Une cellule de TEXTE qui commence par = + - @ serait lue comme une formule
    // par Excel (injection CSV, via un fichier importé par exemple) : on la
    // préfixe d'une apostrophe. Les nombres (« -15,00 ») restent des nombres.
    var q = function (v) {
      var t = String(v == null ? '' : v);
      if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+(,\d+)?$/.test(t)) t = "'" + t;
      return '"' + t.replace(/"/g, '""') + '"';
    };
    var num = function (v) { return v == null ? '' : String(+(+v).toFixed(2)).replace('.', ','); };
    // Tennis, pari simple sur un joueur dont le style est connu ; sinon, une case vide.
    var style = function (b, d) { var k = BK.Stats.cles(b, d)[0]; return BK.Styles.est(k) ? k : ''; };
    // Combiné : une ligne, sélections séparées par « + » (sport et compétition
    // aussi quand ils diffèrent) ; l'import de ce site relit ce format.
    var parLigne = function (s, k) {
      var v = s.map(function (x) { return x[k] || ''; });
      return v.every(function (x) { return x === v[0]; }) ? v[0] : v.join(' + ');
    };
    // « Points + rebonds » dans un combiné : sans espaces, pour ne pas passer pour deux sélections.
    var textes = function (s, k) { return s.map(function (x) { return s.length > 1 ? String(x[k] || '').replace(/ \+ /g, '+') : x[k]; }).join(' + '); };
    var rows = (Array.isArray(liste) ? liste : S.state.bets.slice().sort(function (a, b) { return String(a.eventDate).localeCompare(String(b.eventDate)); })).map(function (b) {
      var J = U.JOURNAL, j = b.journal || {}, tn = BK.Stats.tennis(b) || {};
      var s = b.selections || [], mu = s[0] && s[0].mu, f = s.length === 1 ? BK.Stats.follows(s[0]) : null;
      return [b.eventDate, b.bookmaker, b.betType, parLigne(s, 'sport') || b.sport, parLigne(s, 'comp') || b.competition,
        textes(s, 'event'), textes(s, 'market'), textes(s, 'pick'), mu ? BK.MU.CIRCUIT[mu.circuit] : BK.Tournois.CIRCUIT[tn.circuit] || '',
        mu ? BK.MU.surfaceLabel(mu.surface, mu.indoor) : U.SURFACES[tn.surface] || '', num(BK.Stats.oddsOf(b)), num(BK.Stats.closeOf(b)), num(b.stake), (U.STATUS[b.status] || [b.status])[0],
        num(BK.Stats.betProfit(b)), b.autoSettled ? 'oui' : 'non', f === true ? 'dans le sens' : f === false ? 'contre' : '',
        b.isFreebet ? 'oui' : '', b.isBoost ? 'oui' : '', b.isLive ? 'oui' : '', b.source, b.notes,
        BK.Tournois.CAT[tn.cat] || '', b.tipster === 'Perso' ? '' : b.tipster, b.confidence, num(b.estimatedProb), (b.tags || []).join(', '), num(b.cashback),
        J.pq[j.pq], J.prep[j.prep], (j.base || []).map(function (x) { return x === 'autre' && j.autre || J.base[x]; }).join(', '), J.recul[j.recul], style(b, 'styleJoue'), style(b, 'styleAdv')].map(q).join(';');
    });
    download('bankroll-' + (partiel ? 'selection-' : '') + U.today() + '.csv', '﻿' + cols.map(q).join(';') + '\n' + rows.join('\n'), 'text/csv;charset=utf-8');
  }

  /* ── Actions ──────────────────────────────────────────────────────────── */
  function edit(id) {
    var b = S.state.bets.find(function (x) { return x.id === id; });
    if (!b) return;
    UI.modal('Modifier le pari', function (body) {
      BK.Form.mount(body, b, {
        // En pause : ni programme ni cotes, même pour relier une ligne.
        full: true, saveLabel: 'Enregistrer les modifications', linkPicker: BK.Caps.mu && !S.pause() ? BK.Add.linkPicker : null,
        progPicker: BK.Prog && BK.Prog.ok() && !S.pause() ? BK.Prog.picker : null, toast: UI.toast,
        onCancel: UI.closeModal,
        onSave: function (raw) {
          raw.selections.forEach(function (s) { if (s.mu) s.mu = BK.Passes.complete(s.mu); });
          var apres = S.updateBet(id, raw, { manual: true });
          UI.closeModal();
          // La correction a changé son résultat (js/settle.js, corriger).
          UI.toast('Pari modifié ✓' + (!apres || apres.status === raw.status ? '' : apres.status === 'pending' ? ', remis en attente de son résultat' : ' : ' + BK.Passes.bilan(apres)), 'ok');
          // Relié à un match déjà joué : réglé sans attendre le prochain passage.
          if (apres && apres.status === 'pending' && BK.Passes.jourMax(apres.selections)) autoSettle(true);
        }
      });
    });
  }

  async function logout() {
    var reste = 0;
    if (S.mode === 'cloud') {
      // Un envoi déjà en route n'emporte pas ce qui vient d'être écrit : un second passage le prend.
      try { await S.flush(); if (S.pendingWrites() && S.sync.status === 'saving') await S.flush(); } catch (_) { /* gardé */ }
      reste = S.pendingWrites();
    }
    if (reste && !confirm(reste + ' modification' + (reste > 1 ? 's ne sont' : ' n\'est') + ' pas encore envoyée' + (reste > 1 ? 's' : '') +
      ' à ton compte (pas de connexion ?). Elles partiront à ta prochaine connexion sur cet appareil. Se déconnecter quand même ?')) return;
    UI.closeModal();
    var avait = S.mode === 'cloud';
    await BK.Auth.signOut();
    UI.toast(avait ? 'Déconnecté. Tes paris synchronisés t\'attendent sur ton compte.' : 'Déconnecté.', 'info');
  }

  function onClick(e) {
    if (BK.Potes.onClick(e) || BK.Partage.onClick(e) || BK.Add.onClick(e)) return;
    var b = e.target.closest('[data-act], [data-view]');
    if (!b) return;
    if (b.matches('.bk-tabs [data-view]')) { remonter(b.dataset.view); go(b.dataset.view); return; }
    var act = b.dataset.act;
    if (!act) return;
    try {
      if (BK.Fiche.onClick(b) || BK.Regles.onClick(b) || BK.Styles.onClick(b) || (BK.Rapport && BK.Rapport.onClick(b))) return;
      switch (act) {
        case 'go':
          UI.fermerFeuille();
          if (b.closest('.bk-modal')) UI.closeModal();
          // Vers un sous-onglet précis de l'Analyse (« Mon profil »).
          if (b.dataset.ana) UI.choixAna(b.dataset.ana);
          // Vers un sous-onglet précis de l'historique (« Voir les paris en attente », « Historique »).
          if (b.dataset.htab) { UI.H.tab = b.dataset.htab; UI.H.limit = 30; }
          remonter(b.dataset.view);
          go(b.dataset.view);
          var ancre = b.dataset.ancre && document.getElementById(b.dataset.ancre);
          if (ancre) ancre.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        case 'installer':
          BK.PWA.installer().then(function () { renderAll(); });
          break;
        case 'installer-non':
          BK.PWA.plusJamais(); renderAll();
          UI.toast('C\'est noté. L\'appli reste à un geste dans Réglages.', 'info');
          break;
        case 'account': UI.accountModal(); break;
        case 'login': UI.loginModal(); break;
        case 'compte': UI.compteModal(); break;
        case 'logout': logout(); break;
        case 'forgot': {
          var mail = document.querySelector('#bk-modal input[name=email]');
          var msg = document.querySelector('#bk-modal [data-z=loginmsg]');
          var v = mail ? mail.value.trim() : '';
          if (!/.+@.+\..+/.test(v)) { if (msg) msg.textContent = 'Indique ton e-mail ci-dessus, puis touche « Mot de passe oublié ? ».'; break; }
          BK.Auth.resetPassword(v).then(function () {
            if (msg) msg.textContent = 'Si un compte existe pour cette adresse, un e-mail vient de partir. Son lien ouvre matchup-tennis.fr pour choisir un nouveau mot de passe ; reviens ensuite te connecter ici.';
          }, function (err) { if (msg) msg.textContent = err.message; });
          break;
        }
        case 'subscribe': UI.paywall(b.dataset.raison || ''); break;
        case 'paywall-login': UI.loginModal(null, 'abonnement'); break;
        case 'portail': ouvrirPortail(); break;
        case 'abo-refresh':
          S.verifier().then(function () {
            majCaps(); renderAll();
            UI.toast(BK.Caps.acces ? 'Abonnement actif ✓' : 'Pas encore d\'abonnement actif sur ce compte. Il peut falloir une minute après le paiement.', BK.Caps.acces ? 'ok' : 'info');
          }, function (err) { UI.toast(messageAbo(err), 'err'); });
          break;
        case 'merge': {
          // Les paris de l'essai, et la suite d'un transfert qui attendait l'abonnement.
          var n = S.offers.merge ? S.mergeDevice() : 0;
          if (!BK.Transfert.reprendre(n) && n) UI.toast(n + ' pari' + (n > 1 ? 's ajoutés' : ' ajouté') + ' à ton compte ✓', 'ok');
          break;
        }
        case 'merge-later': S.mergeLater(); renderAll(); break;
        case 'copy': { var c = S.copyAccount(); UI.toast(c + ' pari' + (c > 1 ? 's copiés' : ' copié') + ' sur cet appareil ✓', 'ok'); break; }
        case 'copy-later': S.copyLater(); renderAll(); break;
        case 'notice-ok': S.notice = null; renderAll(); break;
        case 'relire': reprendre(); break;
        case 'demo': exemple(); go('dash'); window.scrollTo(0, 0); break;
        case 'demo-stop': S.stopDemo(); go('dash'); break;
        case 'depart-non': UI.departPlusTard(); break;
        // « Quel match ? » : celui qu'on vient de toucher (js/joueurs.js). Déjà joué, le pari se règle dans la foulée.
        case 'lier':
          if (BK.Joueurs.choisir(b.dataset.id, +b.dataset.i, b.dataset.m, b.dataset.n)) {
            var relie = S.state.bets.find(function (x) { return x.id === b.dataset.id; });
            UI.toast(BK.Prog.regleSeul(relie.selections[+b.dataset.i]) ? 'Match choisi : ton pari se règle tout seul ✓' : 'Match choisi ✓', 'ok');
            autoSettle(true);
          } else renderAll();
          break;
        case 'settle': {
          var st = b.dataset.st;
          S.updateBet(b.dataset.id, { status: st }, { manual: true });
          UI.toast(st === 'won' ? 'Pari gagné ✓' : st === 'lost' ? 'Pari perdu' : 'Pari remboursé', st === 'won' ? 'ok' : 'info');
          break;
        }
        case 'edit': UI.fermerFeuille(); edit(b.dataset.id); break;
        case 'score': BK.Score.open(b.dataset.id || null); break;
        case 'del':
          if (confirm('Supprimer définitivement ce pari ?')) { S.deleteBet(b.dataset.id); UI.toast('Pari supprimé', 'info'); }
          break;
        case 'more': UI.H.limit += 60; UI.hist(); break;
        case 'hexport': UI.histExport(); break;
        case 'courbe': UI.setCourbe(b.dataset.v); break;
        case 'calcul': BK.Outils.ouvrir({ onglet: 'mise' }); break;
        case 'anareset': UI.anaReset(); break;
        case 'profil-carte': BK.Profil.carte(); break;
        case 'fclose': UI.fermerFeuille(); break;
        case 'hnav': UI.setHistTab(b.dataset.v); break;
        case 'hreset': UI.histReset(); break;
        case 'hfavx': UI.histSansFav(); break;
        case 'favsport': UI.setFavSport(b.dataset.sport); break;
        // « Tes préférés » : une case ouvre l'analyse de l'axe (équipes, compétitions, types de paris…)…
        case 'fdet': UI.favDetail(b.dataset); break;
        case 'fdaxe': UI.fdAxe(b.dataset.v); break;
        case 'fdtri': UI.fdTri(b.dataset.v); break;
        case 'fdl': UI.fdLigne(b); break;
        case 'fdplus': UI.fdPlus(); break;
        // … et de là, les paris de ce nom dans l'historique.
        case 'fdh': UI.histFav(b.dataset.k); UI.closeModal(); go('hist'); window.scrollTo({ top: 0 }); break;
        case 'anatab': UI.setAnaTab(b.dataset.tab); break;
        case 'anav': UI.setAnaVue(b.dataset.v); break;
        case 'mutab': UI.setMuTab(b.dataset.tab); break;
        case 'mufam': UI.setMuFam(b.dataset.f); break;
        case 'cal': UI.calGo(b.dataset.ym); break;
        case 'export-json': download('bankroll-' + U.today() + '.json', JSON.stringify(S.exportData(), null, 2), 'application/json'); break;
        case 'export-csv': exportCSV(); break;
        case 'import': { var f = document.querySelector('[data-z=import]'); if (f) f.click(); break; }
        // Reprendre l'historique d'une autre appli, et revenir en arrière (js/transfert.js).
        case 'transfert': BK.Transfert.ouvrir(); break;
        case 'lot-annuler': BK.Transfert.annuler(b.dataset.lot, +b.dataset.n); break;
        case 'reset': {
          var partout = S.mode === 'cloud';
          if (!confirm('Effacer TOUS tes paris et réglages ? C\'est définitif.')) break;
          if (!confirm(partout ? 'Dernière confirmation : tout effacer, sur ton compte et tous tes appareils ?' : 'Dernière confirmation : tout effacer de cet appareil ? (pense à exporter avant)')) break;
          S.resetAll().then(function () { BK.Transfert.oublier(); UI.toast('Tout a été effacé', 'info'); }, function (err) { UI.toast(err.message || 'Effacement impossible', 'err'); });
          break;
        }
        case 'mclose': UI.closeModal(); break;
        case 'pause': UI.pauseModal(b.dataset.j); break;
        case 'bilan': BK.Bilan.ouvrir(); break;
        case 'soldes': BK.Soldes.ouvrir(b.dataset.f, b.dataset.book); break;
        case 'soldes-masquer': BK.Soldes.masquer(); BK.UI.toast('Masqué : « Mes bookmakers » reste dans Réglages.', 'info'); renderView(); break;
        // Plusieurs bankrolls : celle qu'on affiche, créer, modifier, supprimer.
        case 'scope': S.setScope(b.dataset.bk); if (app.view === 'set') go('dash'); window.scrollTo(0, 0); break;
        case 'bkr-new': UI.bankrollModal(null); break;
        case 'bkr-edit': UI.bankrollModal(b.dataset.bk || ''); break;
        case 'bkr-del': {
          var bd = S.bankrolls().find(function (x) { return x.id === b.dataset.bk; });
          if (!bd) break;
          var nd = S.state.bets.filter(function (x) { return x.bk === bd.id; }).length, pr = S.bankrolls()[0].nom;
          var cur = S.state.settings.currency;
          if (confirm(nd ? 'Supprimer « ' + bd.nom + ' » ? Ses ' + nd + ' pari' + (nd > 1 ? 's' : '') + ', ses dépôts et retraits et sa bankroll de départ (' + U.money(bd.initial, cur, 0) + ') passent dans « ' + pr + ' » : rien n\'est perdu.'
            : 'Supprimer « ' + bd.nom + ' » ? Elle n\'a aucun pari.')) {
            S.deleteBankroll(bd.id);
            UI.toast(nd ? '« ' + bd.nom + ' » a rejoint « ' + pr + ' » ✓' : '« ' + bd.nom + ' » supprimée', 'ok');
          }
          break;
        }
        case 'pause-ok': {
          var pz = S.startPause(+b.dataset.j || 7);
          UI.closeModal();
          UI.toast('En pause jusqu\'au ' + UI.quand(pz.fin) + '. Bravo de t\'écouter.', 'ok');
          break;
        }
      }
    } catch (err) {
      UI.toast(err && err.message || 'Action impossible', 'err');
    }
  }

  function onSubmit(e) {
    var f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    if (BK.Potes.onSubmit(f) || BK.Partage.onSubmit(f)) return;
    var val = function (n) { var x = f.querySelector('[name="' + n + '"]'); return x ? x.value : null; };
    try {
      if (BK.Regles.onSubmit(f)) return;
      if (f.dataset.form === 'login') {
        var btn = f.querySelector('button[type=submit]'), msg = f.querySelector('[data-z=loginmsg]');
        if (btn) btn.disabled = true;
        if (msg) msg.textContent = 'Connexion…';
        var suite = f.dataset.suite;
        BK.Auth.signIn(val('email'), val('password')).then(function () {
          UI.closeModal();
          if (suite === 'potes') go('potes');
          return app.connexion.then(function () {
            var C = majCaps();
            UI.toast(C.premium ? 'Connecté · MatchUp Premium ✓ (Bankroll inclus)' : C.acces ? 'Connecté · abonnement actif ✓' : 'Connecté', 'ok');
            if (suite === 'resilier') { if (C.abonne) ouvrirPortail(); else UI.accountModal(); }
            if (suite === 'abonnement' && !C.acces) UI.paywall();
          });
        }, function (err) {
          if (msg) msg.textContent = err.message;
          if (btn) btn.disabled = false;
        });
        return;
      }
      if (f.dataset.form === 'compte') {
        var cbtn = f.querySelector('button[type=submit]'), cmsg = f.querySelector('[data-z=loginmsg]'), potes = f.dataset.suite === 'potes';
        cbtn.disabled = true;
        cmsg.textContent = 'Création de ton compte…';
        BK.Auth.signUp(val('email'), val('password')).then(function () {
          UI.closeModal();
          return app.connexion.then(function () {
            // E-mail et mot de passe d'un compte qui existait : connecté, avec ce qu'il a déjà.
            var C = majCaps();
            UI.toast(C.premium ? 'Connecté · MatchUp Premium ✓ (Bankroll inclus)' : C.acces ? 'Connecté · abonnement actif ✓' : 'Ton compte est prêt ✓' + (potes ? '' : BK.Resultats.suivis().length ? ' Tes paris se règlent tout seuls après le match.' : ' Tes paris de tennis se règlent tout seuls.'), 'ok');
          });
        }, function (err) { cbtn.disabled = false; cmsg.textContent = err.message; });
        return;
      }
      if (f.dataset.form === 'paywall') {
        var pmsg = f.querySelector('[data-z=pwmsg]'), pbtn = f.querySelector('button[type=submit]');
        var cg = f.querySelector('[name=cgv]');
        if (!cg || !cg.checked) { if (pmsg) pmsg.textContent = 'Coche la case pour accepter les conditions et commencer tout de suite.'; return; }
        if (pbtn) pbtn.disabled = true;
        var choix = f.querySelector('input[name=formule]:checked');
        var formule = choix ? choix.value : 'mensuel';
        var etape = f.dataset.step === 'signup'
          ? (pmsg.textContent = 'Création de ton compte…', BK.Auth.signUp(val('email'), val('password')).then(function () { return app.connexion; }))
          : Promise.resolve();
        etape.then(function () {
          var C = majCaps();
          if (C.acces) {
            UI.closeModal();
            UI.toast(C.premium ? 'Ton compte est MatchUp Premium : le Bankroll Manager est inclus ✓' : 'Ton abonnement est déjà actif ✓', 'ok');
            return;
          }
          // Compte connu : si le serveur ne vend pas l'annuel, on le dit avant d'aller payer.
          if (formule === 'annuel' && !S.annuel() && S.access.paiement !== false) {
            var x = new Error('La formule annuelle n\'est pas encore ouverte : choisis la formule mensuelle.');
            x.code = 'formule_indisponible';
            throw x;
          }
          return allerAuPaiement(pmsg, formule);
        }).catch(function (err) {
          if (err && err.code === 'formule_indisponible') sansAnnuel(f);
          if (pmsg) pmsg.textContent = messageAbo(err);
          if (pbtn) pbtn.disabled = false;
          if (err && err.status === 409) S.verifier().then(function () { majCaps(); renderAll(); }, function () {});
          // Compte créé ou connecté, paiement pas ouvert : l'offre suit le compte.
          if (BK.Auth.user && f.dataset.step === 'signup') f.dataset.step = 'checkout';
        });
        return;
      }
      if (f.dataset.form === 'onboard') {
        var ini = U.num(val('initialBankroll'));
        if (!(ini > 0)) { UI.toast('Indique ta bankroll de départ', 'err'); return; }
        var un = U.num(val('unitValue'));   // laissée vide, l'unité déjà réglée reste
        // En %, la case vide vaut le 1 qu'elle affiche.
        S.saveSettings(Object.assign({ initialBankroll: ini }, val('unitSorte') === 'depart' ? { unitMode: 'depart', unitPct: un > 0 ? un : 1 } : un > 0 ? { unitMode: 'fixe', unitValue: un } : {}));
        UI.toast('Bankroll enregistrée ✓', 'ok');
      } else if (f.dataset.form === 'bankroll') {
        // Unité qui suit la bankroll : sa valeur du jour est gardée aussi (mode potes, et retour à une somme fixe).
        var reg = { initialBankroll: U.num(val('initialBankroll')) || 0, unitMode: val('unitMode') || 'fixe', unitPct: U.num(val('unitPct')) };
        var auj = reg.unitMode === 'pct' ? BK.Stats.unite(Object.assign({}, S.vue(''), { settings: Object.assign({}, S.vue('').settings, reg) })) : 0;
        S.saveSettings({ initialBankroll: reg.initialBankroll, unitValue: auj || U.num(val('unitValue')) || 0,
          unitMode: reg.unitMode, unitPct: reg.unitPct,
          currency: val('currency') || 'EUR', defaultBook: val('defaultBook') || '',
          customBooks: String(val('customBooks') || '').split(/[,;\n]/) });
        UI.toast('Réglages enregistrés ✓', 'ok');
      } else if (f.dataset.form === 'bkr') {
        if (val('neuf') === '1') {
          var nb = S.addBankroll({ nom: val('nom'), initial: val('initial') });
          UI.closeModal();
          S.setScope(nb.id);
          UI.toast('« ' + nb.nom + ' » créée et affichée ✓', 'ok');
        } else {
          S.updateBankroll(val('id') || '', { nom: val('nom'), initial: U.num(val('initial')) == null ? null : val('initial') });
          UI.closeModal();
          UI.toast('Bankroll enregistrée ✓', 'ok');
        }
      } else if (f.dataset.form === 'guard') {
        S.saveSettings({ maxStakePct: U.num(val('maxStakePct')), monthlyLossLimit: U.num(val('monthlyLossLimit')),
          lossStreakAlert: U.num(val('lossStreakAlert')), maxExposurePct: U.num(val('maxExposurePct')), maxBetsDay: U.num(val('maxBetsDay')) });
        UI.toast('Garde-fous enregistrés ✓', 'ok');
      }
    } catch (err) { UI.toast(err.message || 'Enregistrement impossible', 'err'); }
  }

  function onInput(e) {
    if (BK.Add.onInput(e)) return;
    var h = e.target && e.target.dataset && e.target.dataset.h;
    if (h && UI.H[h] !== e.target.value) { UI.H[h] = e.target.value; UI.H.limit = 30; UI.hist(); }
    var a = e.target && e.target.dataset && e.target.dataset.a;
    if (a) UI.setAnaFiltre(a, e.target.value);
    // Ce que vaut l'unité, pendant qu'on tape le % ou la bankroll de départ.
    var f = e.target && e.target.form && e.target.form.dataset.form;
    if (f === 'bankroll' && /^(unitPct|initialBankroll)$/.test(e.target.name)) UI.uniteMaj(e.target.form);
    else if (f === 'onboard') UI.departMaj(e.target.form);
  }

  function onChange(e) {
    if (BK.Regles.onChange(e) || BK.Styles.onChange(e)) return;
    if (e.target && e.target.name === 'unitMode') { UI.uniteMaj(e.target.form); return; }
    if (e.target && e.target.name === 'unitSorte') { UI.departMaj(e.target.form); return; }
    // Offre : le prix du bouton suit la formule choisie.
    if (e.target && e.target.name === 'formule') {
      var fp = e.target.closest('form'), cp = fp && fp.querySelector('.cta-prix');
      if (cp) cp.textContent = e.target.value === 'annuel' ? BK.CONF.PRIX_AN : BK.CONF.PRIX;
      return;
    }
    if (e.target && e.target.matches && e.target.matches('[data-z=import]')) {
      // Copiés avant d'être oubliés du champ (sinon, rechoisir le même fichier ne ferait rien).
      var choisis = Array.prototype.slice.call(e.target.files || []);
      e.target.value = '';
      BK.Transfert.recevoir(choisis);
      return;
    }
    onInput(e);
  }

  /* ── Démarrage ────────────────────────────────────────────────────────── */
  /** Compte synchronisé la dernière fois ET session encore présente : la
   *  copie du compte s'affiche sans attendre le serveur. */
  function indiceCompte() {
    try {
      var last = JSON.parse(localStorage.getItem('bk_last_cloud_v2') || 'null');
      var sess = JSON.parse(localStorage.getItem(BK.CONF.SESSION_KEY) || 'null');
      var u = sess && (sess.user || (sess.currentSession && sess.currentSession.user));
      var uid = u && u.id;
      return last && uid && last.uid === uid ? { uid: uid } : null;
    } catch (_) { return null; }
  }

  function init() {
    if (AVEC_POTES) BK.Potes.poser();
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('input', function (e) { if (e.target.tagName !== 'SELECT') onInput(e); });
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !UI.fermerFeuille() && !$('bk-modal').hidden) UI.closeModal();
      // Sous-onglets de l'Analyse : les flèches passent de l'un à l'autre.
      var t = e.target;
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && t && t.matches && t.matches('.anav [role=tab]')) {
        var l = Array.prototype.slice.call(t.parentNode.querySelectorAll('[role=tab]'));
        var n = l[(l.indexOf(t) + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length];
        e.preventDefault(); n.click(); n.focus();
      }
    });
    $('bk-modal').addEventListener('click', function (e) { if (e.target.id === 'bk-modal') UI.closeModal(); });
    window.addEventListener('hashchange', function () { allerA(location.hash.slice(1)); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      toutReprendre();
      // Retour sur l'onglet après un abonnement pris sur matchup-tennis.fr.
      if (BK.Auth.user) BK.Auth.refresh(false);
      if (app.view === 'add') BK.Add.reprendre();
    });
    setInterval(function () { if (document.visibilityState === 'visible') toutReprendre(); }, 10 * 60e3);
    // Retour du réseau : ce qui attendait part tout de suite (sans attendre le prochain essai).
    window.addEventListener('online', reprendre);
    // Ordinateur : la page restée visible à côté d'une autre fenêtre ne « revient » pas, elle reprend la main.
    window.addEventListener('focus', reprendre);

    S.on(function (reason) {
      if (reason === 'sync') { UI.syncBar(); return; }
      BK.Potes.paris(reason);
      U.apresAppui(BK.Fiche.maj);
      majCaps();
      renderAll();
      if (/^(?:add|update|import|merge|copy)$/.test(reason)) { finirCombines(); retrouver(reason); }
    });
    // Retour de la page de paiement Stripe : lu tout de suite, traité une
    // fois le compte branché (apresRetour).
    var m = /[?&]abonnement=(ok|annule)\b/.exec(location.search);
    if (m) {
      app.retour = m[1];
      try { history.replaceState(null, '', location.pathname + location.hash); } catch (_) { /* rien */ }
    }

    var venue = BK.Adresse.arrivee(), suite = location.hash.slice(1);
    var repris = S.boot(indiceCompte()), venus = venue ? S.emmenager(venue) : 0;
    allerA(suite);
    if (venue && venue.compte && !app.porte && !(AVEC_POTES && /^rejoindre-/.test(suite))) app.porte = 'retrouver';
    renderAll();
    if (repris) UI.toast(repris + ' pari' + (repris > 1 ? 's' : '') + ' de l\'ancienne version repris ✓', 'ok');
    if (venus) UI.toast('Le site a changé d\'adresse : ' + (venus > 1 ? 'tes ' + venus + ' paris t\'ont suivi' : 'ton pari t\'a suivi') + ' ✓', 'ok');
    // Programme MatchUp : chargé à la connexion d'un compte Premium (onAuth),
    // jamais avant (rien de MatchUp pour les autres).
    BK.Auth.on(onAuth);
    BK.Auth.init();
    fichiersMU();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  BK.App = { go: go, autoSettle: autoSettle, app: app, exportCSV: exportCSV, majCaps: majCaps, messageAbo: messageAbo, dessiner: renderAll };
})(window.BK = window.BK || {});
