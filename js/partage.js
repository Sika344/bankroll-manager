/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — privée ou publique (BK.Partage)

   Une bankroll est privée tant que son auteur n'a rien touché. Rendue
   publique, elle a sa page (publique.html#CODE) : qui a le lien la lit, sans
   compte. L'étiquette « Privée / Publique » est à côté du solde, le réglage
   dans la fenêtre « Qui voit ta bankroll ? ».

   - La base dit si une page est ouverte (sql/potes.sql, gestes « pages » et
     « publier »), jamais l'appareil : on n'affiche « Privée » ou « Publique »
     que si on le sait. Lu une fois par visite, et à chaque ouverture de la
     fenêtre ; ce qu'on savait la dernière fois est gardé (bk_pages_v1).
   - Les gestes partent l'un après l'autre : deux touches rapides comptent
     toutes les deux. Un interrupteur bouge sous le doigt, et revient si la
     base refuse ; « Privée » et « Publique », eux, attendent sa réponse.
   - Essai gratuit et exemple : les paris ne quittent pas l'appareil, donc
     privée. L'aperçu, lui, marche partout : la même page, faite ici.
   - Base pas encore prête : tout est privé, et la fenêtre dit « bientôt ».
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, S = BK.Store, UI = BK.UI, P = BK.Publique, esc = U.esc, ico = UI.ico;
  var CLE = 'bk_pages_v1', FRAIS = 10e3, HEURE = 3600e3;
  var DIT = {
    reseau: 'Pas de connexion\u00a0: réessaie quand le réseau revient.',
    panne: 'Le serveur ne répond pas\u00a0: réessaie dans un instant.',
    bientot: 'Les pages publiques ouvrent bientôt\u00a0: reviens dans quelques jours.',
    connexion: 'Session expirée\u00a0: reconnecte-toi.',
    exclu: 'Ton accès aux pages publiques est coupé.',
    age_requis: 'Réservé aux 18 ans et plus\u00a0: coche la case.',
    regles_requises: 'Accepte les règles pour continuer.',
    pseudo_invalide: 'Pseudo refusé\u00a0: 2 à 20 caractères, sans lien ni symbole.',
    pseudo_pris: 'Un de tes potes a déjà ce pseudo\u00a0: choisis-en un autre.',
    trop_vite: 'Doucement\u00a0: réessaie dans un petit moment.',
    page_fermee: 'Cette page a été fermée après un signalement.',
    bankroll_introuvable: 'Cette bankroll n\'est pas encore sur ton compte\u00a0: attends la fin de la synchronisation, puis réessaie.'
  };

  /* ── Ce qu'on sait ────────────────────────────────────────────────────── */
  /** su : la base a répondu (ou l'avait fait la dernière fois). bientot : l'heure où elle a dit « pas encore ». */
  function neuf(uid) { return { uid: uid, su: false, profil: null, pages: [], bientot: 0, exclu: false, at: 0, lit: null, essai: 0, file: Promise.resolve(), tour: 0 }; }
  var E = neuf(''), F = null;       // F : la fenêtre ouverte { bk, vue: '' | 'profil' | 'pseudo', en : gestes en route, voulu : ce qu'ils montrent ou cachent, vers : privée ou publique, erreur }

  function lireLS() { try { return JSON.parse(localStorage.getItem(CLE) || 'null'); } catch (_) { return null; } }
  function garder() {
    try {
      if (!E.uid || !(E.pages.length || E.profil || E.bientot)) localStorage.removeItem(CLE);
      else localStorage.setItem(CLE, JSON.stringify({ uid: E.uid, profil: E.profil, pages: E.pages, bientot: E.bientot }));
    } catch (_) { /* plein ou fermé : tant pis */ }
  }
  /** Compte changé : on repart de ce qu'on sait de lui. Sans compte synchronisé, il n'y a rien à savoir. */
  function caler() {
    var A = BK.Auth || {}, uid = S.mode === 'cloud' && A.user ? A.user.id : '';
    if (A.ready && !A.user && E.uid) { E = neuf(''); garder(); }          // appareil partagé : ça part avec la session
    if (E.uid === uid) return;
    E = neuf(uid);
    var c = uid && lireLS();
    if (c && c.uid === uid) { E.su = true; E.profil = c.profil || null; E.pages = Array.isArray(c.pages) ? c.pages : []; E.bientot = +c.bientot || 0; }
  }
  function connu() { return !E.uid || E.su; }
  function page(bk) { return E.pages.filter(function (x) { return x.bk === bk; })[0] || null; }
  function publique(bk) { var x = page(bk); return !!x && x.ouverte; }
  /** Une page est-elle ouverte ? bk absent : au moins une. */
  function ouverte(bk) { caler(); return bk == null ? E.pages.some(function (x) { return x.ouverte; }) : publique(bk); }
  function signature() { return JSON.stringify([E.su, E.exclu, E.pages, E.profil, !!E.bientot]); }

  function poser(r) {
    var avant = E.profil;
    E.su = true; E.bientot = 0; E.exclu = false; E.at = Date.now();
    E.profil = r.profil || null; E.pages = r.pages || [];
    garder();
    if (JSON.stringify(avant) !== JSON.stringify(E.profil)) BK.Potes.perime();       // même pseudo dans les groupes
  }
  function rater(e) {
    if (e.code === 'bientot') { E.su = true; E.bientot = Date.now(); E.pages = []; garder(); }
    else if (e.code === 'exclu') { E.su = true; E.exclu = true; E.pages = []; }
  }
  /** Relit l'état à la base ; redessine si ça change quelque chose. */
  function lire() {
    var la = E;
    if (!la.uid) return Promise.resolve();
    if (la.lit) return la.lit;
    var tour = la.tour;
    la.essai = Date.now();
    return (la.lit = BK.Potes.porte('pages').then(function (r) { return r; }, function (e) { return e; }).then(function (r) {
      la.lit = null;
      if (la !== E || la.tour !== tour) return;                  // un geste est parti entre-temps : c'est sa réponse qui compte
      var avant = signature();
      if (r instanceof Error) rater(r); else poser(r);
      if (signature() !== avant) redessiner();
    }));
  }
  /** Au passage, une fois par visite ; après un échec, pas plus d'une fois par demi-minute ; « bientôt », une fois par heure. */
  function savoir() {
    caler();
    if (!E.uid || E.at || Date.now() - E.essai < 30e3 || Date.now() - E.bientot < HEURE) return;
    lire();
  }
  /** L'étiquette, la carte de Réglages et la fenêtre ouverte. */
  function redessiner() {
    if (BK.App && /^(dash|set)$/.test(BK.App.app.view)) BK.App.dessiner();
    if (F && zone()) U.apresAppui(fenetre);
  }

  /* ── L'étiquette, à côté du solde ─────────────────────────────────────── */
  function etiquette(sc) {
    savoir();
    if (!connu()) return '';
    var n = sc === '*' ? S.bankrolls().filter(function (b) { return publique(b.id); }).length : publique(sc) ? 1 : 0;
    var t = sc !== '*' ? (n ? 'Publique' : 'Privée') : n ? n + ' publique' + (n > 1 ? 's' : '') : 'Privées';
    return '<button type="button" class="vis' + (n ? ' on' : '') + '" data-act="pg-voir" data-bk="' + esc(sc) + '" aria-label="' + t + '\u00a0: choisir qui voit ' + (sc === '*' ? 'tes bankrolls' : 'ta bankroll') + '">' + ico(n ? 'globe' : 'lock') + '<span>' + t + '</span></button>';
  }
  function lignes() {
    return S.bankrolls().map(function (b) {
      var on = publique(b.id), x = page(b.id);
      return UI.ligneOp('pg-voir', S.multi() ? esc(b.nom) : 'Ta bankroll', !connu() ? 'On vérifie…' : on ? '<b class="pos">Publique</b>\u00a0: visible avec le lien' : x && x.fermee ? 'Fermée après un signalement' : 'Privée', ' data-bk="' + esc(b.id) + '"');
    }).join('');
  }
  function carteReglages() {
    savoir();
    return '<div class="card" id="bk-pub"><div class="card-h"><h3>' + ico('globe') + 'Privée ou publique</h3></div>' +
      '<p class="hint">Publique, ta bankroll a sa page\u00a0: tu envoies le lien à qui tu veux.</p><div class="ops">' + lignes() + '</div></div>';
  }

  /* ── La fenêtre ───────────────────────────────────────────────────────── */
  function zone() { return document.querySelector('#bk-modal [data-z=pg]'); }
  function bouton(act, txt, cls, plus) { return '<button type="button" class="' + (cls || 'btn btn-ghost') + '" data-act="' + act + '"' + (plus || '') + '>' + txt + '</button>'; }
  function nomDe(bk) { var b = S.bankrolls().filter(function (x) { return x.id === bk; })[0]; return b ? b.nom : ''; }
  function lienDe(code) { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'publique.html#' + code; }
  function voir(bk) {
    caler();
    if (bk === '*') { F = null; UI.modal('Qui voit tes bankrolls\u00a0?', '<div class="ops">' + lignes() + '</div>'); return; }
    F = { bk: bk, vue: '', en: 0, voulu: {}, vers: null, erreur: '' };
    UI.modal(S.multi() ? 'Qui voit «\u00a0' + nomDe(bk) + '\u00a0»\u00a0?' : 'Qui voit ta bankroll\u00a0?', '<div data-z="pg"></div>');
    fenetre();
    if (E.uid && Date.now() - E.at > FRAIS) lire();
  }
  /** Redessine la fenêtre sans perdre le bouton où l'on était. */
  function fenetre() {
    var z = zone(), a = document.activeElement, ici = z && a && z.contains(a) && a.dataset.act ? '[data-act="' + a.dataset.act + '"]' + (a.dataset.v ? '[data-v="' + a.dataset.v + '"]' : '') : '';
    if (!z || !F) return;
    z.setAttribute('aria-busy', F.en > 0);
    if (F.vue && z.querySelector('form') && !F.neuf) return;       // on y écrit : rien ne bouge
    F.neuf = false;
    z.innerHTML = !E.uid ? localHTML() : F.vue ? profilHTML() : compteHTML();
    var b = ici && z.querySelector(ici);
    if (b) b.focus({ preventScroll: true });
  }
  function choix(on, clos) {
    var un = function (v, ic, t, s) {
      return '<button type="button" data-act="pg-etat" data-v="' + v + '" aria-pressed="' + (on === !!v) + '"' + (F.vers === !!v ? ' aria-busy="true"' : '') + (clos || (v && E.bientot) ? ' disabled' : '') + '>' + ico(ic) + '<b>' + t + '</b><small>' + s + '</small></button>';
    };
    var potes = BK.Potes.partageOuvert();
    return '<div class="vis-2" role="group" aria-label="Qui voit cette bankroll">' + un(0, 'lock', 'Privée', potes ? 'Toi, et tes potes dans tes groupes' : 'Toi seul') + un(1, 'globe', 'Publique', E.bientot ? 'Ouvre bientôt' : 'Avec le lien') + '</div>';
  }
  var MONTREE = 'Ta page montre tes résultats en unités, tes mois, tes sports et tes paris, gagnés comme perdus. Jamais tes notes, tes sources, ton journal, ni les analyses MatchUp.';
  /** Exemple, essai gratuit : les paris sont ici et nulle part ailleurs. */
  function localHTML() {
    var ex = S.mode === 'demo';
    return choix(false) + '<p class="acct-p">' + (ex ? 'C\'est l\'exemple\u00a0: rien n\'est montré à personne.' : 'Tes paris restent sur cet appareil\u00a0: personne d\'autre ne les voit.') + '</p>' +
      '<p class="acct-p">Publique, ta bankroll a sa page, que tu envoies par un lien. ' + MONTREE.replace(/^Ta page/, 'Elle') + '</p>' +
      '<div class="row-btns">' + bouton('pg-apercu', 'Voir un aperçu', 'btn btn-primary') + (ex ? '' : bouton('subscribe', 'Voir l\'abonnement')) + '</div>' +
      (ex ? '' : '<p class="hint">Pour la rendre publique, il faut qu\'elle soit sur ton compte\u00a0: c\'est dans l\'abonnement (' + esc(S.annuel && S.annuel() ? 'dès ' + BK.CONF.PRIX_AN_MOIS : BK.CONF.PRIX) + ').</p>');
  }
  function compteHTML() {
    var x = page(F.bk), on = publique(F.bk), err = F.erreur ? '<div class="loginmsg" role="alert">' + esc(F.erreur) + '</div>' : '';
    if (!E.su) return '<p class="acct-p" role="status">' + (F.erreur ? '' : 'On regarde où tu en es…') + '</p>' + err + (E.lit ? '' : '<div class="row-btns">' + bouton('pg-relire', 'Réessayer') + '</div>');
    if (E.exclu) return choix(false, true) + '<p class="acct-p">Ton accès aux pages publiques est coupé après un signalement. Tu penses que c\'est une erreur\u00a0? Écris à <a href="mailto:contact@matchup-tennis.fr">contact@matchup-tennis.fr</a>.</p>';
    if (x && x.fermee) return choix(false, true) + '<p class="acct-p">La page de cette bankroll a été fermée après un signalement. Tu penses que c\'est une erreur\u00a0? Écris à <a href="mailto:contact@matchup-tennis.fr">contact@matchup-tennis.fr</a>.</p>';
    if (!on) {
      return choix(false) + err + (E.bientot ? '<p class="soon">' + ico('clock') + '<span><b>Les pages publiques ouvrent bientôt.</b> En attendant, regarde à quoi ressemblera la tienne.</span></p>' : '') +
        '<p class="acct-p">' + MONTREE + '</p><div class="row-btns">' + bouton('pg-apercu', 'Voir un aperçu', 'btn btn-ghost') + '</div>' +
        (x ? '<p class="hint">Si tu la rouvres, elle garde le même lien. ' + bouton('pg-effacer', 'Effacer la page', 'lnk') + '</p>' : '');
    }
    var m = Object.assign({}, x.montre, F.voulu), u = lienDe(x.code);
    return choix(true) + err +
      '<div class="lienbox"><span>' + esc(u) + '</span>' + bouton('pg-copier', ico('copy') + 'Copier', 'btn btn-primary btn-sm') + '</div>' +
      '<div class="deux">' + (navigator.share ? bouton('pg-partager', ico('send') + 'Envoyer') : '') + '<a class="btn btn-ghost" href="' + esc(u) + '" target="_blank" rel="noopener">Voir ma page</a></div>' +
      '<h4 class="st">Ce qu\'elle montre</h4><div class="ops">' +
      UI.interrupteur('pg-montre', 'encours', m.encours, 'Mes paris en cours', m.encours ? '' : 'Ta page dit seulement combien tu en as.') +
      UI.interrupteur('pg-montre', 'book', m.book, 'Mes bookmakers', '') +
      UI.interrupteur('pg-montre', 'euros', m.euros, 'Mes montants en euros', m.euros ? 'Tes mises, tes gains, ton départ et ta valeur d\'une unité.' : 'Cachés\u00a0: tout est compté en unités.') + '</div>' +
      '<p class="hint">Jamais montrés\u00a0: tes notes, tes sources, ton journal, ni les analyses MatchUp. Un pari à garder pour toi\u00a0? Coche «\u00a0Caché aux autres\u00a0» en le notant\u00a0: il compte dans tes résultats, sans être détaillé.</p>' +
      '<div class="ops">' + UI.ligneOp('pg-pseudo', 'Ton pseudo\u00a0: ' + esc((E.profil || {}).pseudo || ''), 'Le changer, ou changer ta couleur.') +
      UI.ligneOp('pg-lien', 'Changer le lien', 'L\'ancien ne marche plus.') + UI.ligneOp('pg-effacer', 'Effacer la page', 'Le lien et ses réglages disparaissent.') + '</div>';
  }
  /** Première page : un pseudo, 18 ans, les règles. Ensuite : changer le pseudo. */
  function profilHTML() {
    var nouveau = F.vue === 'profil', p = E.profil || { pseudo: '', couleur: E.uid.charCodeAt(0) % 8 };
    return '<form class="bk-form" data-form="pg-profil" novalidate autocomplete="off">' + (nouveau ? '<p class="acct-p">Choisis le nom que verront les gens. Pas ton vrai nom, si tu veux rester discret.</p>' : '') +
      BK.Potes.champsProfil(p, nouveau) + '<div class="form-end"><button type="submit" class="btn btn-primary">' + (nouveau ? 'Rendre publique' : 'Enregistrer') + '</button>' + bouton('pg-retour', 'Annuler') + '</div></form>';
  }
  function vue(v) { F.vue = v; F.neuf = true; F.erreur = ''; fenetre(); if (v) { var i = zone().querySelector('[name=pseudo]'); if (i && !(navigator.maxTouchPoints > 0)) i.focus(); } }

  /** L'aperçu : la page telle qu'elle sera, faite avec les paris de l'appareil. */
  function apercu() {
    var bk = F ? F.bk : '', x = page(bk), d = P.resumer(S.vue(bk), x && x.montre), p = E.profil || {}, exemple = S.mode === 'demo';
    d.pseudo = p.pseudo || 'Ton pseudo'; d.couleur = p.couleur || 0;
    if (S.multi()) d.nom = nomDe(bk);
    UI.feuille('Aperçu de ta page', '<div class="pub-ap">' + P.rendu(d, { apercu: true, heure: exemple }) + '</div>');
  }

  /* ── Gestes ───────────────────────────────────────────────────────────── */
  /** Les paris pas encore partis d'abord : la page se fait avec ceux du compte. Huit secondes au plus. */
  function envoyer() {
    if (!S.pendingWrites()) return Promise.resolve();
    return Promise.race([Promise.resolve(S.flush()).catch(function () { /* dit ailleurs */ }), new Promise(function (r) { setTimeout(r, 8000); })]);
  }
  /** Un geste sur la page, après ceux déjà en route : vrai si la base l'a fait. Un formulaire donne « rate », qui reçoit l'erreur ; il se ferme quand c'est fait. */
  function publier(p, rate) {
    var la = E, f = F, fini = function () { f.en--; if (!f.en) { f.voulu = {}; f.vers = null; } };
    f.en++; la.tour++; f.erreur = '';
    if (!f.vue) fenetre();
    return (la.file = la.file.then(envoyer, envoyer).then(function () { return la === E ? BK.Potes.porte('publier', Object.assign({ bk: f.bk }, p)) : null; }).then(function (r) {
      fini();
      if (la !== E) return false;
      poser(r);
      if (F === f && rate) { f.vue = ''; f.neuf = true; }
      redessiner();
      return true;
    }, function (e) {
      fini();
      if (la !== E) return false;
      rater(e);
      var t = DIT[e.code] || DIT.panne;
      if (!DIT[e.code]) console.warn('[bk] page publique', e);
      if (rate) rate(t); else f.erreur = t;
      redessiner();
      if (F !== f) UI.toast(t, 'err');
      return false;
    }));
  }
  function etat(on) {
    if (!E.uid) { if (on) UI.toast(S.mode === 'demo' ? 'C\'est l\'exemple\u00a0: ferme-le pour publier ta bankroll.' : 'Il faut l\'abonnement\u00a0: tes paris doivent être sur ton compte.', 'info'); return; }
    if (on === (F.vers == null ? publique(F.bk) : F.vers)) return;       // elle l'est, ou c'est déjà demandé
    if (on && !E.profil) { vue('profil'); return; }
    F.vers = on;
    publier({ on: on }).then(function (ok) { if (ok) UI.toast(on ? 'Ta bankroll est publique ✓ Envoie le lien à qui tu veux.' : 'Ta bankroll est privée ✓ Le lien ne montre plus rien.', 'ok'); });
  }
  function onClick(e) {
    var b = e.target.closest('[data-act]'), d = b && b.dataset, a = d && d.act;
    if (!a || a.slice(0, 3) !== 'pg-') return false;
    var x = F && page(F.bk);
    switch (a.slice(3)) {
      case 'voir': voir(d.bk); break;
      case 'etat': etat(d.v === '1'); break;
      case 'apercu': apercu(); break;
      case 'relire': F.erreur = ''; lire().then(function () { if (!E.su && F) { F.erreur = DIT.reseau; U.apresAppui(fenetre); } }); fenetre(); break;
      case 'retour': vue(''); break;
      case 'pseudo': vue('pseudo'); break;
      case 'montre':
        F.voulu[d.v] = d.on === '1';
        publier({ montre: (function (o) { o[d.v] = d.on === '1'; return o; })({}) });
        break;
      case 'copier': if (x) UI.copier(lienDe(x.code), b.parentNode.querySelector('span'), 'Lien copié ✓ Envoie-le à qui tu veux.'); break;
      case 'partager': if (x) navigator.share({ title: 'Ma bankroll', text: 'Mes paris, gagnés et perdus\u00a0:', url: lienDe(x.code) }).catch(function () { /* fermé */ }); break;
      case 'lien':
        if (confirm('Changer le lien\u00a0? Ceux qui ont l\'ancien ne verront plus ta page.')) publier({ lien: true }).then(function (ok) { if (ok) UI.toast('Nouveau lien ✓ L\'ancien ne marche plus.', 'ok'); });
        break;
      case 'effacer':
        if (confirm('Effacer cette page\u00a0? Le lien et ses réglages disparaissent pour de bon. Tes paris ne bougent pas.')) publier({ effacer: true }).then(function (ok) { if (ok) UI.toast('Page effacée ✓ Ta bankroll est privée.', 'ok'); });
        break;
    }
    return true;
  }
  function onSubmit(f) {
    if (f.dataset.form !== 'pg-profil') return false;
    var el = f.elements, msg = f.querySelector('[data-z=msg]'), btn = f.querySelector('button[type=submit]'), coul = f.querySelector('[name=couleur]:checked');
    var nouveau = F.vue === 'profil', p = { pseudo: el.pseudo.value, couleur: coul ? +coul.value : null };
    if (nouveau) {
      if (!el.majeur.checked) { msg.textContent = DIT.age_requis; return true; }
      if (!el.regles.checked) { msg.textContent = DIT.regles_requises; return true; }
      p.on = true; p.majeur = true; p.regles = BK.CONF.POTES;
    }
    msg.textContent = ''; btn.disabled = true;
    publier(p, function (t) { btn.disabled = false; msg.textContent = t; }).then(function (ok) {
      if (ok) UI.toast(nouveau ? 'Ta bankroll est publique ✓ Envoie le lien à qui tu veux.' : 'C\'est enregistré ✓', 'ok');
    });
    return true;
  }
  /** Un refus dit dans le formulaire s'efface dès qu'on corrige. */
  ['input', 'change'].forEach(function (quand) {
    document.addEventListener(quand, function (e) {
      var f = e.target && e.target.closest && e.target.closest('form[data-form="pg-profil"]'), m = f && f.querySelector('[data-z=msg]');
      if (m && m.textContent && !f.querySelector('button[type=submit]').disabled) m.textContent = '';
    });
  });

  BK.Partage = { etiquette: etiquette, carteReglages: carteReglages, ouverte: ouverte, onClick: onClick, onSubmit: onSubmit, auth: caler, relire: function () { E.at = 0; lire(); }, _etat: function () { return E; } };
})(window.BK = window.BK || {});
