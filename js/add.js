/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — vue « Ajouter » (BK.Add)
   En haut, la saisie express : une phrase écrite ou dictée (js/express.js).
   Puis quatre entrées : le programme tous sports, le programme tennis MatchUp,
   une capture d'écran ou la photo d'un ticket papier (js/ocr.js), la saisie à
   la main. Toutes aboutissent au même formulaire (BK.Form) ; les deux
   programmes partagent le même ticket (un combiné peut mêler un match de tennis
   MatchUp et un match de football).
   Tennis MatchUp : les matchs à venir, et ceux des 14 derniers jours (js/passes.js)
   pour noter un pari après coup ; il est alors réglé dès l'enregistrement.
   Programme tous sports (js/prog.js : les matchs d'aujourd'hui et de demain,
   avec leurs cotes quand elles sont ouvertes) : tout compte qui a l'accès
   (abonné Bankroll ou Premium, BK.Prog.ok()). Programme tennis, liaison des
   captures et « ＋ Match MatchUp » : MatchUp Premium seulement (BK.Caps.mu).
   Sans accès, l'onglet présente l'offre et la vue s'ouvre sur la saisie à
   la main.
   Essai gratuit terminé (BK.Store.essai().plein) : l'offre remplace les
   formulaires.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, esc = U.esc;
  // jday : le jour choisi parmi les matchs déjà joués ('' : tous, pendant une recherche).
  var A = { mode: null, modeAuto: true, day: 'today', jday: '', circ: { ATP: true, CH: true, WTA: true, ITF: true }, q: '', slip: null, manual: null, ocrBusy: false,
    tday: 'today', tsport: '', tq: '' };
  function mu() { return !!(BK.Caps && BK.Caps.mu); }
  /** Icône décorative du jeu de symboles d'index.html. */
  function ico(n) { return '<svg class="i" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; }
  /** Pause choisie (garde-fous) : ni programme ni cotes. */
  function enPause() { return !!(BK.Store.pause && BK.Store.pause()); }
  function lien() { return mu() && !enPause() ? BK.Add.linkPicker : null; }
  /** Programme tous sports : tout compte qui a l'accès (abonné ou Premium). */
  function progOk() { return !!(BK.Prog && BK.Prog.ok()); }
  function choix() { return progOk() && !enPause() ? BK.Prog.picker : null; }
  /** Droits avec lesquels un formulaire a été monté : un formulaire encore
   *  vide est remonté quand ils changent (connexion, abonnement pris, pause). */
  function droits() { return (mu() ? 'm' : '') + (progOk() ? 'p' : '') + (enPause() ? 'z' : ''); }

  function $(id) { return document.getElementById(id); }
  function z() { return $('v-add'); }

  /** La photo d'un ticket papier : comment la réussir. */
  var POSE = ' à plat sur une table unie, bien éclairé, et prends-le de près, en entier.';
  function skeleton() {
    var el = z();
    el.innerHTML =
      '<div data-z="express" hidden></div>' +
      // Quatre façons d'ajouter un pari ; celles qui demandent un abonnement passent après, avec un cadenas.
      '<div class="modes" role="tablist" aria-label="Comment ajouter ton pari">' +
      '<button type="button" data-act="mode" data-mode="tous" role="tab">' + ico('calendar') + '<span class="ml">Tous sports</span><span data-z="tlock"></span></button>' +
      '<button type="button" data-act="mode" data-mode="prog" role="tab">' + ico('tennis') + '<span class="ml">Tennis MatchUp</span><span data-z="lock"></span></button>' +
      '<button type="button" data-act="mode" data-mode="ocr" role="tab">' + ico('camera') + '<span class="ml">Photo ou capture</span></button>' +
      '<button type="button" data-act="mode" data-mode="manual" role="tab">' + ico('edit') + '<span class="ml">À la main</span></button></div>' +
      '<div data-pane="prog"><div data-z="proglock" hidden></div><div class="addgrid" data-z="addgrid">' +
      '<div class="prog"><div class="pfilters" data-z="pf-mu">' +
      '<div class="chips" data-z="days">' +
      '<button class="chip-b" data-act="day" data-day="today">Aujourd\'hui</button>' +
      '<button class="chip-b" data-act="day" data-day="tomorrow">Demain</button>' +
      '<button class="chip-b" data-act="day" data-day="all">Tout</button>' +
      '<button class="chip-b" data-act="day" data-day="past">' + ico('history') + 'Déjà joués</button></div>' +
      '<div class="chips" data-z="circs">' + ['ATP', 'CH', 'WTA', 'ITF'].map(function (c) {
        return '<button class="chip-b" data-act="circ" data-c="' + c + '">' + BK.MU.CIRCUIT[c] + '</button>';
      }).join('') + '</div>' +
      '<input class="fin" data-z="q" placeholder="Joueur ou tournoi…" autocomplete="off">' +
      '<button class="btn btn-ghost btn-sm" data-act="reload" title="Recharger le programme" aria-label="Recharger le programme">' + ico('refresh') + '</button>' +
      '<div class="jours" data-z="jours" hidden></div>' +
      '</div><div class="pfilters" data-z="pf-tous" hidden>' +
      '<div class="chips" data-z="tdays">' +
      '<button class="chip-b" data-act="tday" data-day="today">Aujourd\'hui</button>' +
      '<button class="chip-b" data-act="tday" data-day="tomorrow">Demain</button>' +
      '<button class="chip-b" data-act="tday" data-day="all">Tout</button></div>' +
      '<div class="chips" data-z="tsports"></div>' +
      '<input class="fin" data-z="tq" placeholder="Équipe, joueur ou compétition…" autocomplete="off">' +
      '<button class="btn btn-ghost btn-sm" data-act="treload" title="Recharger le programme" aria-label="Recharger le programme">' + ico('refresh') + '</button>' +
      '</div><div data-z="plist" class="plist"></div><div data-z="tlist" class="plist" hidden></div></div>' +
      '<aside class="slip" id="bk-slip"><div class="card"><div class="card-h"><h3>' + ico('ticket') + 'Ton ticket</h3>' +
      '<button class="lnk muted" data-act="slip-clear">Vider</button></div>' +
      '<p class="hint" data-z="sliphint"></p>' +
      '<div data-z="slip"></div></div></aside>' +
      '</div><div class="slipbar" data-z="slipbar" hidden></div></div>' +
      '<div data-pane="ocr" hidden><div class="card">' +
      '<div class="ocr-top"><label class="f"><span>Bookmaker du ticket</span><select data-z="ocrbook"><option value="">Détecter automatiquement</option>' +
      U.books(BK.Store.state.settings).map(function (b) { return '<option>' + esc(b) + '</option>'; }).join('') + '</select></label>' +
      '<p class="hint">La lecture se fait dans ton navigateur : l\'image ne quitte pas ton téléphone.<span data-z="ocrmu"> Les matchs MatchUp, à venir ou déjà joués, sont reconnus et reliés tout seuls.</span></p></div>' +
      '<div class="dropzone" data-z="drop" tabindex="0" role="button" aria-label="Choisir une capture ou une photo de ticket">' +
      '<div class="dz-ico">' + ico('camera') + '</div><div class="dz-main">Ta capture, ou la photo de ton ticket</div>' +
      '<div class="dz-sub">Touche ici pour la choisir ou la prendre<span class="tr-ordi"> · glisse-la · ou colle-la avec Ctrl+V</span> · plusieurs tickets acceptés</div>' +
      '<input type="file" accept="image/*" multiple hidden data-z="file"></div>' +
      '<p class="hint dz-papier">' + ico('ticket') + '<span><b>Ticket du bureau de tabac\u00a0?</b> Pose-le' + POSE + '</span></p>' +
      '<div data-z="ocrstatus" class="ocrstatus"></div></div><div class="card ocr-tous" data-z="ocrtous" hidden><div class="ot-t"></div><div class="ot-b"></div>' +
      '<label class="f ot-d" hidden><span></span><input type="date" data-z="ocrdate"></label></div><div data-z="ocrres"></div></div>' +
      '<div data-pane="manual" hidden><div class="card"><div class="card-h"><h3>' + ico('edit') + 'Saisie à la main</h3>' +
      '<span class="hint" data-z="manhint"></span></div><div data-z="manual"></div></div></div>' +
      '<div data-z="essai" hidden></div><div data-z="pause" hidden></div>' +
      '<p class="empty-imp" data-z="transfert" hidden>Tout un historique à reprendre\u00a0? <button type="button" class="lnk" data-act="transfert">Transfère-le d\'un coup</button> depuis une autre appli ou un tableur.</p>';
    el.dataset.ready = '1';
    el.querySelector('[data-z=ocrtous]').addEventListener('change', function (e) { if (e.target.dataset.z === 'ocrdate') tousDater(e.target.value); });
    bindDrop();
  }

  function render() {
    if (!z()) return;
    if (!z().dataset.ready) skeleton();
    var el = z();
    // Mode par défaut (tant que l'utilisateur n'a pas choisi lui-même) : le
    // programme tennis pour un Premium, le programme tous sports pour un
    // abonné, la main sinon.
    // Une saisie à la main commencée n'est pas emportée par l'arrivée du compte.
    if (A.modeAuto && A.mode === 'manual' && A.manual && A.manual.count() > 0) A.modeAuto = false;
    if (!A.mode || A.modeAuto) A.mode = mu() ? 'prog' : progOk() ? 'tous' : 'manual';
    var pane = A.mode === 'tous' ? 'prog' : A.mode;
    // Cadenas sur les modes réservés, rangés après les autres.
    [['lock', 'prog', mu()], ['tlock', 'tous', progOk()]].forEach(function (x) {
      el.querySelector('[data-z=' + x[0] + ']').innerHTML = x[2] ? '' : '<span class="vh">(réservé aux abonnés)</span>' + ico('lock');
      el.querySelector('[data-act=mode][data-mode=' + x[1] + ']').classList.toggle('locked', !x[2]);
    });
    el.querySelector('[data-z=ocrmu]').hidden = !mu();
    el.querySelector('[data-z=sliphint]').textContent = 'Touche ' + (A.mode === 'prog' ? 'une cote, ou un match déjà joué,' : 'ton choix dans le programme') + ' pour l\'ajouter. Plusieurs lignes = combiné.';
    el.querySelector('[data-z=manhint]').textContent = mu() ? 'pour un pari hors programme (autre sport, match de plus de ' + BK.Passes.JOURS + ' jours…)' : progOk() ? 'pour un pari hors programme (autre sport, match passé…)' : 'tous sports';
    el.querySelectorAll('[data-act=mode]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.mode === A.mode)); });
    // Plusieurs bankrolls : un pari pas encore rangé à la main suit la bankroll affichée.
    el.querySelectorAll('select[name=bk]:not([data-touche])').forEach(function (s) { s.value = BK.Store.bkParDefaut(); });
    el.querySelectorAll('[data-pane]').forEach(function (p) { p.hidden = p.dataset.pane !== pane; });
    var ess = BK.Store.mode === 'device' ? BK.Store.essai() : null, ze = el.querySelector('[data-z=essai]');
    // La phrase : pour qui peut écrire ; pendant une pause, seulement pour noter un pari déjà placé.
    BK.Express.afficher(el.querySelector('[data-z=express]'), BK.Store.canWrite() && !(ess && ess.plein) && !(enPause() && !A.pauseNote));
    if (ess && ess.plein && BK.Store.canWrite()) {
      el.querySelectorAll('[data-pane]').forEach(function (p) { p.hidden = true; });
      ze.hidden = false;
      ze.innerHTML = essaiFini(ess);
      return;
    }
    ze.hidden = true; ze.innerHTML = '';
    el.querySelector('[data-z=transfert]').hidden = !BK.Store.canWrite() || enPause();
    if (!BK.Store.canWrite()) {
      el.querySelectorAll('[data-pane]').forEach(function (p) { p.hidden = true; });
      var ro = el.querySelector('[data-z=ro]');
      if (!ro) el.insertAdjacentHTML('beforeend', '<div class="emptyline" data-z="ro">Tu regardes un exemple : rien n\'y est enregistré. ' +
        '<button class="lnk" data-act="demo-stop">Commencer avec mes paris →</button></div>');
      return;
    }
    var ro2 = el.querySelector('[data-z=ro]'); if (ro2) ro2.remove();
    // Pause choisie : un écran calme ; noter un pari déjà placé reste possible
    // (capture ou à la main), sans programme ni cotes.
    var pz = BK.Store.pause(), zp = el.querySelector('[data-z=pause]');
    el.querySelector('.modes').hidden = !!pz && !A.pauseNote;
    el.querySelectorAll('[data-act=mode][data-mode=tous], [data-act=mode][data-mode=prog]').forEach(function (b) { b.hidden = !!pz; });
    zp.hidden = !pz;
    if (pz) {
      zp.innerHTML = A.pauseNote ? '<p class="hint pausenote">' + ico('pause') + ' En pause jusqu\'au ' + esc(BK.UI.quand(pz.fin)) + ' : tu notes un pari déjà placé.</p>' :
        '<div class="card pausecard"><div class="empty-ico">' + ico('pause') + '</div><h3>Tu es en pause jusqu\'au ' + esc(BK.UI.quand(pz.fin)) + '</h3>' +
        '<p>Tu l\'as choisie' + (pz.debut ? ' le ' + esc(BK.UI.quand(pz.debut).replace(/ à .*/, '')) : '') + '. Le programme et les cotes reviennent à la fin de la pause ; ' +
        'tes paris en cours se règlent tout seuls.</p>' +
        '<p class="hint">Besoin d\'en parler ? <a href="https://www.joueurs-info-service.fr/" target="_blank" rel="noopener">Joueurs Info Service</a> — 09 74 75 13 13 (appel non surtaxé).</p>' +
        '<button type="button" class="lnk muted" data-act="pause-note">Noter un pari que j\'avais déjà placé</button></div>';
      if (!A.pauseNote) { el.querySelectorAll('[data-pane]').forEach(function (p) { p.hidden = true; }); return; }
      if (A.mode === 'prog' || A.mode === 'tous') { A.mode = 'manual'; A.modeAuto = false; render(); return; }
    } else zp.innerHTML = '';
    if (A.mode === 'prog') { prog(); slip(); }
    if (A.mode === 'tous') { tous(); slip(); }
    if (A.mode === 'manual' && A.manual && A.manDroits !== droits() && !A.manual.count()) A.manual = null;
    if (A.mode === 'manual' && !A.manual) manual();
  }

  /** Essai gratuit terminé : l'offre à la place des formulaires. */
  function essaiFini(e) {
    var P = esc(BK.CONF.PRIX || '5\u00a0€/mois'), user = BK.Auth && BK.Auth.user, att = BK.Transfert.attente();
    return '<div class="card paycard"><h3>Ton essai gratuit est terminé</h3>' +
      '<p>Tes ' + e.utilises + ' paris restent là : consulte-les, règle-les, exporte-les. Pour ajouter les suivants, abonne-toi : ' +
      'paris illimités, synchronisés sur tous tes appareils, ' + P + ' sans engagement.</p>' +
      (att ? '<p><b>' + pl(att.n, 'pari de ton historique t\'attend', 'paris de ton historique t\'attendent') + '</b> sur cet appareil : ' + (att.n > 1 ? 'ils entrent' : 'il entre') + ' d\'un geste dès que tu t\'abonnes.</p>' : '') +
      '<div class="row-btns"><button class="btn btn-primary" data-act="subscribe" data-raison="essai">S\'abonner · ' + P + '</button>' +
      (user ? '' : '<button class="btn btn-ghost" data-act="paywall-login">J\'ai déjà un compte</button>') + '</div>' +
      '<p class="hint">Abonné à MatchUp Premium ? Le Bankroll Manager est inclus : connecte-toi avec ton compte MatchUp.</p></div>';
  }

  /* ── Programme ────────────────────────────────────────────────────────── */
  /** Sans Premium : l'onglet présente le programme et l'offre, sans rien
   *  charger de MatchUp. */
  function progLock() {
    var C = BK.Caps || {}, L = BK.CONF.LINKS, user = BK.Auth && BK.Auth.user;
    return '<div class="card lockcard"><h3>' + ico('tennis') + 'Le programme tennis du jour, avec MatchUp Premium</h3>' +
      '<p>ATP, Challenger, WTA et ITF : touche un joueur et ton pari est pré-rempli (joueurs, tournoi, horaire, cote), avec l\'analyse MatchUp ' +
      'au moment du pari, puis réglé tout seul après le match. Un pari oublié ? Les matchs des ' + BK.Passes.JOURS + ' derniers jours sont là aussi.</p>' +
      (C.abonne ? '<p class="hint">Ton abonnement Bankroll Manager ne comprend pas les données MatchUp. MatchUp Premium les donne, et inclut le Bankroll Manager.</p>'
        : '<p class="hint">Le Bankroll Manager est inclus dans MatchUp Premium.</p>') +
      '<div class="row-btns"><a class="btn btn-primary" href="' + esc(L.premium) + '" target="_blank" rel="noopener">Découvrir MatchUp Premium ↗</a>' +
      (user ? '' : '<button class="btn btn-ghost" data-act="login">J\'ai Premium : me connecter</button>') +
      '<button class="btn btn-ghost" data-act="mode" data-mode="manual">Ajouter à la main</button></div></div>';
  }

  /** Le panneau des programmes sert aux deux : filtres et liste du mode. */
  function panneau(mode) {
    var el = z(), t = mode === 'tous';
    el.querySelector('[data-z=pf-mu]').hidden = t;
    el.querySelector('[data-z=plist]').hidden = t;
    el.querySelector('[data-z=pf-tous]').hidden = !t;
    el.querySelector('[data-z=tlist]').hidden = !t;
  }

  /** Commencé depuis plus d'un jour : joué, même si son résultat manque au programme. On n'y parie plus
   *  (un jour entier : un match arrêté par la pluie peut finir le lendemain). */
  function perime(start, now) { return !!start && start < now - 24 * 3600e3; }

  /** Hommes ou femmes sans réponse : on le dit, sinon on croirait qu'ils ne jouent pas. (Aucun match du tout : message de la liste.) */
  function progMuet(st) {
    var m = st.muets || [];
    if (!m.length || !st.cards.length) return '';
    var connu = st.cards.some(function (c) { return m.indexOf(c.src) !== -1; });
    return '<p class="hors" role="status">' + ico('refresh') + '<span>' + (m.length > 1 ? 'Le programme' : m[0] === 'atp' ? 'Le programme des hommes' : 'Le programme des femmes') +
      ' n\'a pas répondu' + (connu ? ' : voici le dernier connu.' : '.') + '</span><button class="lnk" data-act="reload">Réessayer</button></p>';
  }

  /** L'appli revient à l'écran : le programme affiché est relu s'il date. */
  function reprendre() {
    if (!z() || !z().querySelector('[data-z=plist]')) return;      // pause, ou écran d'un autre état
    if (A.mode === 'prog' && mu()) prog();
    else if (A.mode === 'tous') tous();
  }

  /** Un programme vient d'arriver : la liste affichée se redessine. */
  function progArrive() { if (A.mode === 'prog') prog(); else if (A.mode === 'tous') tous(); }

  function prog() {
    var el = z(), st = BK.MU.state;
    var lock = el.querySelector('[data-z=proglock]'), grid = el.querySelector('[data-z=addgrid]');
    panneau('prog');
    if (!mu()) {
      lock.hidden = false; grid.hidden = true; lock.innerHTML = progLock();
      var bar = el.querySelector('[data-z=slipbar]'); if (bar) bar.hidden = true;
      return;
    }
    lock.hidden = true; lock.innerHTML = ''; grid.hidden = false;
    el.querySelectorAll('[data-act=day]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.day === A.day)); });
    el.querySelectorAll('[data-act=circ]').forEach(function (b) { b.setAttribute('aria-pressed', String(!!A.circ[b.dataset.c])); });
    var list = el.querySelector('[data-z=plist]'), vu = st.at;
    // Programme périmé (appli laissée ouverte) ou incomplet : relu en douce, la liste se redessine à l'arrivée.
    BK.MU.load().then(function (s2) { if (s2 && s2.at !== vu) U.apresAppui(progArrive); }, function () {});
    el.querySelector('[data-z=jours]').hidden = A.day !== 'past';
    if (A.day === 'past') { joues(el, list); return; }
    if (!vu) {
      list.innerHTML = '<div class="emptyline"><span class="spin"></span> Chargement du programme…</div>';
      return;
    }
    var muet = progMuet(st);
    var today = U.today(), tom = U.addDays(today, 1), q = U.normName(A.q), now = Date.now();
    var cards = st.cards.filter(function (c) {
      if (!A.circ[c.circuit] || perime(c.start, now)) return false;
      if (A.day === 'today' && !U.duJour(c, today)) return false;
      if (A.day === 'tomorrow' && c.day !== tom) return false;
      if (q && U.normName(c.pa + ' ' + c.pb + ' ' + c.tournament).indexOf(q) === -1) return false;
      return true;
    });
    // À venir d'abord ; les matchs commencés (paris en live) sont repliés en
    // bas. À midi, un « Aujourd'hui » qui commence par 20 matchs déjà joués
    // cache ceux sur lesquels on peut encore parier.
    var avenir = cards.filter(function (c) { return !BK.MU.started(c, now); });
    var commences = cards.filter(function (c) { return BK.MU.started(c, now); });
    if (!cards.length) {
      list.innerHTML = muet + '<div class="emptyline">' + (st.errors.length && !st.cards.length ? 'Programme MatchUp indisponible pour le moment (' + esc(st.errors.join(' · ')) + '). <button class="lnk" data-act="reload">Réessayer</button> · <button class="lnk" data-act="mode" data-mode="manual">Ajouter à la main</button>' :
        A.day === 'today' && st.cards.some(function (c) { return c.day === tom; }) ? 'Aucun match aujourd\'hui avec ces filtres. <button class="lnk" data-act="day" data-day="tomorrow">Voir demain →</button>' :
          'Aucun match avec ces filtres.') + (q ? ' <button class="lnk" data-act="day" data-day="past">Chercher dans les matchs déjà joués →</button>' : '') + '</div>';
      return;
    }
    var html = avenir.length ? groupes(avenir, now)
      : '<div class="emptyline">Plus de match à venir ' + (A.day === 'tomorrow' ? 'demain' : 'aujourd\'hui') + ' avec ces filtres.' +
        (A.day === 'today' && st.cards.some(function (c) { return c.day === tom; }) ? ' <button class="lnk" data-act="day" data-day="tomorrow">Voir demain →</button>' : '') + '</div>';
    if (commences.length) {
      html += '<details class="started-box"' + (A.startedOpen ? ' open' : '') + '><summary>Déjà commencés · ' + commences.length +
        ' match' + (commences.length > 1 ? 's' : '') + ' <span class="hint">(paris en live)</span></summary>' + groupes(commences, now) + '</details>';
    }
    list.innerHTML = muet + html;
    var det = list.querySelector('details.started-box');
    if (det) det.addEventListener('toggle', function () { A.startedOpen = det.open; });
  }

  /* ── Matchs déjà joués (js/passes.js) ─────────────────────────────────── */
  var LISTE_MAX = 120;
  function cherche(c, mots) { var t = U.normName(c.pa + ' ' + c.pb + ' ' + c.tournament); return mots.every(function (m) { return t.indexOf(m) !== -1; }); }
  function jourNom(j) { var t = BK.Form.when({ day: j }); return t.charAt(0).toUpperCase() + t.slice(1); }
  /** Les matchs déjà joués qui répondent à cette recherche ; circ : seulement ces circuits. */
  function trouver(texte, circ) {
    var mots = U.normName(texte).split(' ').filter(Boolean);
    return BK.Passes.liste().filter(function (c) { return (!circ || circ[c.circuit]) && cherche(c, mots); });
  }
  function joues(el, list) {
    var P = BK.Passes, vu = P.gen(), z = el.querySelector('[data-z=jours]'), q = U.normName(A.q);
    P.load().then(function () { if (P.gen() !== vu) U.apresAppui(progArrive); });
    var l = trouver(A.q, A.circ), muet = P.muet();
    var jours = l.map(function (c) { return c.day; }).filter(function (j, i, a) { return a.indexOf(j) === i; });
    // Une recherche porte sur les 14 jours ; sinon, un jour à la fois.
    if (jours.indexOf(A.jday) === -1) A.jday = q ? '' : jours[0] || '';
    var html = jours.length ? '<div class="tabs2" role="group" aria-label="Jour du match">' + (q ? [''] : []).concat(jours).map(function (j) {
      return '<button type="button" data-act="jour" data-day="' + j + '" aria-pressed="' + (j === A.jday) + '">' + esc(j ? jourNom(j) : 'Tous les jours') + '</button>';
    }).join('') + '</div>' : '';
    if (z._h !== html) { z._h = html; z.innerHTML = html; }
    var tete = muet ? '<p class="hors" role="status">' + ico('refresh') + '<span>Les résultats du tennis n\'ont pas répondu.</span><button class="lnk" data-act="reload">Réessayer</button></p>' : '';
    var pied = P.enCours() ? '<div class="emptyline"><span class="spin"></span> Lecture des résultats…</div>' : '';
    if (!l.length) {
      list.innerHTML = tete + (pied || (muet ? '' : '<div class="emptyline">' + (q ? 'Aucun match de ce nom sur les ' + P.JOURS + ' derniers jours. <button class="lnk" data-act="mode" data-mode="manual">Ajouter à la main</button>' : 'Aucun match joué avec ces filtres.') + '</div>'));
      return;
    }
    var v = l.filter(function (c) { return !A.jday || c.day === A.jday; }), trop = v.length - LISTE_MAX;
    list.innerHTML = tete + '<p class="hint joue-h">Touche le joueur que tu avais joué : ton pari est daté du jour du match et réglé tout de suite.</p>' + groupes(v.slice(0, LISTE_MAX), Date.now(), !A.jday) +
      (trop > 0 ? '<div class="emptyline">Et ' + trop + ' autre' + (trop > 1 ? 's' : '') + ' match' + (trop > 1 ? 's' : '') + ' : écris le nom d\'un joueur ou d\'un tournoi pour ' + (trop > 1 ? 'les' : 'le') + ' trouver.</div>' : '') + pied;
  }
  /** Un match fini, comme au tableau d'affichage : les jeux de chacun, set par set, et le vainqueur coché. */
  function joueRow(m) {
    var r = m.res, sc = r.sc, net = sc.complete && r.sur, brut = sc.sets.map(function (x) { return x.join('-'); }).join(' ');
    function camp(c) {
      var i = c === 'A' ? 0 : 1, g = r.sur && r.winner === c;
      return '<button class="ob' + (g ? ' gagne' : '') + '" data-act="pick" data-key="' + esc(m.key) + '" data-side="' + c + '"><span class="ob-n">' + esc(i ? m.pb : m.pa) + (g ? '<span class="vh">, vainqueur</span>' : '') + '</span>' +
        '<span class="ob-o mono">' + (g ? ico('check') : '') + (net ? '<span>' + sc.sets.map(function (x) { return x[i]; }).join('\u00a0') + '</span>' : '') + '</span></button>';
    }
    // Abandon : le score est connu, pas qui menait. Il se lit à part, sans être partagé entre les deux.
    var note = net ? '' : !r.sur ? 'Résultat pas sûr' : sc.wo ? 'Forfait' : sc.ret || sc.def ? (sc.ret ? 'Abandon' : 'Disqualification') + (brut ? ', ' + brut : '') : 'Score incomplet' + (brut ? ', ' + brut : '');
    return '<div class="mrow joue"><div class="mtime"><small>' + esc(m.round || '') + '</small></div><div class="mbtns">' + camp('A') + camp('B') + (note ? '<p class="mnote">' + esc(note) + '</p>' : '') + '</div></div>';
  }

  /* ── Programme tous sports ────────────────────────────────────────────── */
  /** Sans accès (essai gratuit) : l'offre, sans une requête. */
  function tousLock() {
    var user = BK.Auth && BK.Auth.user, P = esc(BK.CONF.PRIX || '5\u00a0€/mois');
    var an = BK.Store.annuel && BK.Store.annuel() ? ' ou ' + esc(BK.CONF.PRIX_AN || '39\u00a0€/an') : '';
    return '<div class="card lockcard"><h3>' + ico('calendar') + 'Le programme tous sports, avec l\'abonnement</h3>' +
      '<p>Football, basket, hockey, rugby, NFL, MMA… : touche ton choix et ton pari est prêt (équipes, compétition, horaire). Il reste ta cote et ta mise. ' +
      'Il se règle tout seul après le match.</p>' +
      '<p class="hint">Inclus dans l\'abonnement Bankroll Manager (' + P + an + ') et dans MatchUp Premium.</p>' +
      '<div class="row-btns"><button class="btn btn-primary" data-act="subscribe" data-raison="programme">S\'abonner · ' + P + '</button>' +
      (user ? '' : '<button class="btn btn-ghost" data-act="paywall-login">J\'ai déjà un compte</button>') +
      '<button class="btn btn-ghost" data-act="mode" data-mode="manual">Ajouter à la main</button></div></div>';
  }

  function tous() {
    var el = z(), lock = el.querySelector('[data-z=proglock]'), grid = el.querySelector('[data-z=addgrid]');
    panneau('tous');
    var bar = el.querySelector('[data-z=slipbar]');
    if (!progOk()) {
      // Compte connecté dont l'abonnement est en cours de vérification : on
      // attend la réponse plutôt que de proposer l'offre à un abonné.
      var S = BK.Store, attente = BK.Auth && BK.Auth.user && !(S.access && S.access.connu) && S.reason !== 'unavailable';
      lock.hidden = false; grid.hidden = true;
      lock.innerHTML = attente ? '<div class="emptyline"><span class="spin"></span> Vérification de ton abonnement…</div>' : tousLock();
      if (bar) bar.hidden = true;
      return;
    }
    var Pr = BK.Prog, st = Pr.state, list = el.querySelector('[data-z=tlist]'), vu = Pr.gen(), ou = Pr.etat();
    el.querySelectorAll('[data-act=tday]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.day === A.tday)); });
    // Programme périmé : relu en douce, la liste se redessine à l'arrivée.
    Pr.agenda().then(function () { if (Pr.gen() !== vu) U.apresAppui(progArrive); });
    if (st.at && st.locked) {
      lock.hidden = false; grid.hidden = true; lock.innerHTML = tousLock();
      if (bar) bar.hidden = true;
      return;
    }
    lock.hidden = true; lock.innerHTML = ''; grid.hidden = false;
    var sp = el.querySelector('[data-z=tsports]');
    if (ou !== 'pret') {
      sp.innerHTML = '';
      list.innerHTML = '<div class="emptyline">' + (ou === 'lecture' ? '<span class="spin"></span> Chargement du programme…'
        : ou === 'muet' ? 'Le programme n\'a pas répondu. <button class="lnk" data-act="treload">Réessayer</button> · <button class="lnk" data-act="mode" data-mode="manual">Ajouter à la main</button>'
          : 'Le programme tous sports arrive très bientôt sur ton compte. En attendant, <button class="lnk" data-act="mode" data-mode="manual">ajoute ton pari à la main</button> : il se règle d\'un geste avec le score.') + '</div>';
      return;
    }
    var now = Date.now(), today = U.today(), tom = U.addDays(today, 1), q = U.normName(A.tq);
    var jour = function (e) { return A.tday === 'all' || (A.tday === 'today' ? U.duJour(e, today) : e.day === tom); };
    var evs = Pr.aMontrer(q, function (e) { return !perime(e.start, now); }).l;
    var sports = [];
    evs.forEach(function (e) { if (sports.indexOf(e.sport) === -1) sports.push(e.sport); });
    sports.sort(function (a, b) { return BK.Sports.LIST.indexOf(a) - BK.Sports.LIST.indexOf(b); });
    if (A.tsport && sports.indexOf(A.tsport) === -1) A.tsport = '';
    sp.innerHTML = sports.length > 1 ? [''].concat(sports).map(function (x) {
      return '<button class="chip-b" data-act="tsport" data-s="' + esc(x) + '" aria-pressed="' + (A.tsport === x) + '">' + (x ? BK.Sports.icon(x) + ' ' + esc(x) : 'Tous') + '</button>';
    }).join('') : '';
    var ici = function (e) { return !perime(e.start, now) && (!A.tsport || e.sport === A.tsport) && jour(e); }, vue = Pr.aMontrer(q, ici), choisis = vue.l;
    var avenir = choisis.filter(function (e) { return e.start > now; }), trop = avenir.length - LISTE_MAX;
    var commences = choisis.filter(function (e) { return e.start <= now; });
    // Les autres matchs du monde : là, mais seulement si on les cherche.
    var autres = vue.reste ? '<p class="hint">' + ico('search') + ' Et ' + U.fr(vue.reste, 0) + ' autre' + (vue.reste > 1 ? 's' : '') + ' match' + (vue.reste > 1 ? 's' : '') + ' dans le monde' +
      (A.tday === 'today' ? ' aujourd\'hui' : A.tday === 'tomorrow' ? ' demain' : '') + ' : écris le nom d\'une équipe ou d\'une compétition.</p>' : '';
    var demain = evs.some(function (e) { return e.day === tom && (!A.tsport || e.sport === A.tsport); });
    var src = !choisis.some(function (e) { return e.odds; }) ? '<p class="hint prog-src">Touche ton choix, puis mets la cote de ton bookmaker dans le ticket.</p>'
      : '<p class="hint prog-src" title="Relevées toutes les 3 h, toutes les 20 min avant le match">Cotes moyennes des bookmakers (français quand ils proposent le match) : mets celle de ton bookmaker dans le ticket.</p>';
    var tennis = mu() && st.events.some(function (e) { return e.sport === 'Tennis'; })
      ? '<p class="hint">🎾 Le tennis est dans l\'onglet <button class="lnk" data-act="mode" data-mode="prog">Tennis MatchUp</button>, avec l\'analyse.</p>' : '';
    var err = (st.error && st.events.length) || (BK.Resultats.suivis().length && BK.Resultats.muet())
      ? '<div class="warnline">Programme pas à jour' + (st.error && st.events.length ? ' (' + esc(st.error) + ')' : '') + '. <button class="lnk" data-act="treload">Réessayer</button></div>' : '';
    if (!choisis.length) {
      list.innerHTML = err + '<div class="emptyline">' + (!evs.length && !vue.reste ? q ? 'Aucun match de ce nom ' + (BK.Resultats.suivis().length ? 'd\'ici à demain soir' : 'au programme') + '.' : 'Aucun match au programme pour le moment.'
        : A.tday === 'today' && demain ? 'Aucun match aujourd\'hui avec ces filtres. <button class="lnk" data-act="tday" data-day="tomorrow">Voir demain →</button>'
          : 'Aucun match avec ces filtres.') + ' <button class="lnk" data-act="mode" data-mode="manual">Ajouter à la main</button></div>' + autres + tennis;
      return;
    }
    var html = err + src + (avenir.length ? BK.Prog.groupsHTML(avenir.slice(0, LISTE_MAX), now, A.tday) +
      (trop > 0 ? '<div class="emptyline">Et ' + trop + ' autre' + (trop > 1 ? 's' : '') + ' : précise le nom de l\'équipe ou de la compétition.</div>' : '')
      : '<div class="emptyline">Plus de match à venir ' + (A.tday === 'tomorrow' ? 'demain' : 'aujourd\'hui') + ' avec ces filtres.' +
        (A.tday === 'today' && demain ? ' <button class="lnk" data-act="tday" data-day="tomorrow">Voir demain →</button>' : '') + '</div>');
    if (commences.length) {
      html += '<details class="started-box"' + (A.tStartedOpen ? ' open' : '') + '><summary>Déjà commencés · ' + commences.length +
        ' match' + (commences.length > 1 ? 's' : '') + ' <span class="hint">(paris en live : tape ta cote)</span></summary>' + BK.Prog.groupsHTML(commences.slice(0, LISTE_MAX), now, A.tday) + '</details>';
    }
    list.innerHTML = html + autres + tennis;
    var det = list.querySelector('details.started-box');
    if (det) det.addEventListener('toggle', function () { A.tStartedOpen = det.open; });
  }

  function tpick(ds) {
    var e = BK.Prog.byId(ds.id);
    if (!e || !A.slip) return;
    var mk = BK.Prog.fromBtn(e, ds.m, ds.side, ds.ou);
    if (!mk) return;
    A.slip.addEvent(e, mk);
    slipBar();
    BK.UI.toast('Ajouté au ticket : ' + BK.Prog.libelle(e, mk), 'ok');
  }

  /** dates : le jour écrit à côté du tournoi (liste de plusieurs jours). */
  function groupes(cards, now, dates) {
    var groups = [], byKey = {};
    cards.forEach(function (c) {
      var k = c.src + '|' + c.tournament + '|' + c.day;
      if (!byKey[k]) { byKey[k] = { card: c, list: [] }; groups.push(byKey[k]); }
      byKey[k].list.push(c);
    });
    return groups.map(function (g) {
      var c = g.card, flag = window.tFlag ? window.tFlag(c.tournament, c.country) : '🎾';
      return '<div class="tgroup"><div class="thead"><span>' + flag + ' ' + esc(c.tournament) + '</span>' +
        '<span class="tmeta">' + esc([c.tierLabel || BK.MU.CIRCUIT[c.circuit], BK.MU.surfaceLabel(c.surface, c.indoor)].concat(BK.Form.lieuMu(c), dates || A.day === 'all' ? U.fdate(c.day) : A.day === 'today' && c.day !== U.today() ? 'cette nuit' : '').filter(Boolean).join(' · ')) + '</span></div>' +
        g.list.map(function (m) { return m.res ? joueRow(m) : matchRow(m, now); }).join('') + '</div>';
    }).join('');
  }

  function oddsBtn(m, side) {
    var o = side === 'A' ? m.odds && m.odds[0] : m.odds && m.odds[1];
    var name = side === 'A' ? m.pa : m.pb;
    var val = m.signal && m.valueSide === side;
    // Carte réduite : pas de cote à montrer, on ne met pas « — » (qui se lit
    // « pas de cote chez les bookmakers ») mais une invitation à choisir.
    var droite = o ? '<span class="ob-o mono">' + U.odds(o) + '</span>' : (m.full ? '<span class="ob-o mono">—</span>' : '<span class="ob-o ob-pick">＋</span>');
    return '<button class="ob' + (val ? ' val' : '') + '" data-act="pick" data-key="' + esc(m.key) + '" data-side="' + side + '"' + (o ? '' : ' title="Ajouter ' + esc(name) + ' au ticket"') + '>' +
      '<span class="ob-n">' + (val ? '💎 ' : '') + esc(name) + '</span>' + droite + '</button>';
  }

  function matchRow(m, now) {
    var started = BK.MU.started(m, now);
    return '<div class="mrow' + (started ? ' started' : '') + '">' +
      '<div class="mtime mono">' + (m.time || '—') + '<small>' + esc(started ? 'commencé' : (m.round || '')) + '</small></div>' +
      '<div class="mbtns">' + oddsBtn(m, 'A') + oddsBtn(m, 'B') + '</div></div>';
  }

  /** Enregistre un pari et le dit. Sur un match déjà joué, il est réglé tout de suite (js/passes.js) ; sinon(bet) : la suite du message. */
  function noter(raw, sinon) {
    var r = BK.Passes.ajouter(raw);
    BK.UI.toast('Pari enregistré ✓' + (r.dit || (sinon ? sinon(r.bet) : '')), r.ton);
    return r.bet;
  }

  /* ── Ticket ───────────────────────────────────────────────────────────── */
  function slip() {
    var mount = z().querySelector('[data-z=slip]');
    if (A.slip && A.slipDroits !== droits() && !A.slip.count()) A.slip = null;
    if (!A.slip) {
      A.slipDroits = droits();
      A.slip = BK.Form.mount(mount, { selections: [], source: 'matchup' }, {
        allowEmpty: true,
        saveLabel: 'Enregistrer le pari',
        linkPicker: lien(),
        progPicker: choix(),
        toast: BK.UI.toast,
        onSave: function (raw) {
          raw.source = raw.selections.some(function (s) { return s.mu; }) ? 'matchup' : raw.selections.some(function (s) { return s.ev; }) ? 'prog' : 'manual';
          noter(raw, function (bet) {
            var auto = bet.selections.every(function (s) {
              return (s.mu && BK.Caps && BK.Caps.autoSettle && BK.Markets.valid(s.mk)) || (s.ev && BK.Prog && BK.Prog.regleSeul(s));
            });
            return auto ? ' — il se règlera tout seul après le match' : '';
          });
          A.slip = null; slip();
        }
      });
    }
    slipBar();
  }
  // La barre « Ticket » (mobile) se cache quand le ticket lui-même est à
  // l'écran : elle masquait les champs qu'elle invite à remplir.
  var slipVisible = false, obs = null;
  function watchSlip() {
    if (obs || typeof IntersectionObserver === 'undefined') return;
    var el = document.getElementById('bk-slip');
    if (!el) return;
    obs = new IntersectionObserver(function (es) { slipVisible = es.some(function (e) { return e.isIntersecting; }); slipBar(); }, { threshold: 0.15 });
    obs.observe(el);
  }
  function slipBar() {
    watchSlip();
    var bar = z().querySelector('[data-z=slipbar]'), hint = z().querySelector('[data-z=sliphint]');
    var n = A.slip ? A.slip.count() : 0;
    if (hint) hint.hidden = n > 0;
    if (!bar) return;
    bar.hidden = n === 0 || slipVisible;
    bar.innerHTML = n ? '<span>' + ico('ticket') + ' Ticket · ' + n + ' sélection' + (n > 1 ? 's' : '') + '</span><button class="btn btn-primary btn-sm" data-act="slip-scroll">Valider' + ico('arrow') + '</button>' : '';
  }
  function pick(key, side) {
    var c = BK.MU.state.cards.find(function (x) { return x.key === key; }) || BK.Passes.parCle(key);
    if (!c || !A.slip) return;
    A.slip.addLeg(c, side);
    slipBar();
    BK.UI.toast('Ajouté au ticket : ' + (side === 'A' ? c.pa : c.pb), 'ok');
  }

  /* ── Capture ──────────────────────────────────────────────────────────── */
  function bindDrop() {
    var el = z(), dz = el.querySelector('[data-z=drop]'), inp = el.querySelector('[data-z=file]');
    if (!dz) return;
    dz.addEventListener('click', function () { if (!A.ocrBusy) inp.click(); });
    dz.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
    inp.addEventListener('change', function () { files(inp.files); inp.value = ''; });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('drag'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('drag'); });
    dz.addEventListener('drop', function (e) { e.preventDefault(); dz.classList.remove('drag'); files(e.dataTransfer.files); });
    document.addEventListener('paste', function (e) {
      if (A.mode !== 'ocr' || !BK.Store.canWrite()) return;
      var f = Array.from((e.clipboardData && e.clipboardData.files) || []);
      if (f.length) files(f);
    });
  }

  async function files(list) {
    // Une photo d'iPhone (.HEIC) arrive sans type sur certains ordinateurs : son nom suffit.
    var imgs = Array.from(list || []).filter(function (f) { return /^image\//.test(f.type) || (!f.type && /\.(?:hei[cf]|jpe?g|png|webp|avif|gif|bmp)$/i.test(f.name || '')); });
    if (!imgs.length) { BK.UI.toast('Aucune image reconnue', 'err'); return; }
    if (!BK.Ocr) { BK.UI.toast('La lecture de capture n\'est pas disponible sur ce navigateur', 'err'); return; }
    var el = z(), status = el.querySelector('[data-z=ocrstatus]'), res = el.querySelector('[data-z=ocrres]');
    var book = el.querySelector('[data-z=ocrbook]').value || null;
    A.ocrBusy = true;
    status.innerHTML = '<span class="spin"></span> <span data-z="ocrmsg">Lecture…</span>' + (imgs.length > 1 ? '<div class="tr-barre"><i></i></div>' : '');
    if (imgs.length > 1) status.scrollIntoView({ behavior: 'smooth', block: 'center' });
    try {
      var r = await BK.Ocr.analyze(imgs, function (m, f) {
        var x = status.querySelector('[data-z=ocrmsg]'), i = status.querySelector('.tr-barre i');
        if (x) x.textContent = m;
        if (i && f != null) i.style.width = Math.round(f * 100) + '%';
      }, { forcedBook: book });
      if (mu()) {
        await BK.MU.load();
        // Un ticket déjà réglé, ou d'un jour passé : son match est peut-être parmi ceux des derniers jours.
        if (r.bets.some(function (d) { return passe(d) && (d.selections || []).some(function (s) { return !BK.MU.matchText(s.event, s.pick); }); })) await BK.Passes.load();
      }
      if (progOk()) await BK.Prog.agenda();
      status.innerHTML = !r.coupes ? '' : '<div class="hint">' + (r.coupes > 1
        ? r.coupes + ' tickets coupés en haut des captures : leurs matchs ne sont pas visibles, ils n\'ont pas été lus. Fais des captures où ils sont en entier.'
        : 'Un ticket coupé en haut de la capture : son match n\'est pas visible, il n\'a pas été lu. Fais une capture où il est en entier.') + '</div>';
      if (r.rates.length) {
        status.innerHTML += '<div class="warnline">' + (r.rates.length > 1 ? r.rates.length + ' captures n\'ont pas pu être lues (n<sup>os</sup> ' + r.rates.slice(0, 12).map(function (i) { return i + 1; }).join(', ') + ')' : 'La capture n<sup>o</sup> ' + (r.rates[0] + 1) + ' n\'a pas pu être lue') +
          '. Reprends-' + (r.rates.length > 1 ? 'les' : 'la') + ', les autres sont là.</div>';
      }
      var flous = r.bets.filter(function (d) { return d._flou; }).length;
      if (flous) {
        status.innerHTML += '<div class="warnline">' + (flous > 1 ? flous + ' photos sont trop difficiles à lire. Pose chaque ticket' : 'Cette photo est trop difficile à lire. Pose le ticket') + POSE +
          ' Ou remplis la fiche ci-dessous à la main.</div>';
      }
      doubles(r.bets);
      res.innerHTML = '';
      A.tickets = r.bets.map(function (d, i) { return detected(res, d, d._vue || r.previews[d._img != null ? d._img : i], i, r.bets.length); });
      A.lus = r.bets.length;
      A.mis = 0;
      el.querySelector('[data-z=ocrdate]').value = '';
      el.querySelector('[data-z=ocrdate]').max = U.today();
      tousMaj();
      (el.querySelector('[data-z=ocrtous]').hidden ? res : el.querySelector('[data-z=ocrtous]')).scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      status.innerHTML = '<div class="warnline">' + esc(e.message || 'Lecture impossible') + '</div>';
    } finally { A.ocrBusy = false; }
  }

  /* ── Plusieurs tickets lus : tout un historique en captures ───────────────
     Une ligne par pari, à déplier pour corriger ; un seul bouton enregistre
     tous ceux qui sont complets, d'un même geste (annulable en bloc). */
  function restants() { return (A.tickets || []).filter(function (t) { return t.box.isConnected && !t.fait; }); }
  function complets() { return restants().filter(function (t) { return t.bon; }); }
  function pl(n, un, des) { return n + '\u00a0' + (n > 1 ? des : un); }
  function manquent(n) { return 'Il manque ' + pl(n, 'match', 'matchs') + ' du combiné'; }
  /** D'où vient ce pari : un ticket en papier dit le jour de son achat, un écran non (js/liens.js). */
  function origine(d) { return d._papier || d._engine === 'recu' ? 'papier' : 'ocr'; }
  /** Relit un ticket : sa ligne, et ce qui l'empêche d'entrer avec les autres. */
  function relu(t) {
    var raw = t.form.brut(), b = BK.Store.normalizeBet(raw), C = BK.Cartes, dit = t.form.manque();
    // Déjà joué, sans date lisible : il compterait aujourd'hui.
    t.sansDate = regle(raw) && !raw.eventDate;
    if (!dit && t.sansDate) dit = 'Il manque sa date';
    if (t.d._partiel && !(raw.stake > 0)) dit = 'Ticket coupé : il manque sa mise';
    else if (t.d._manque && !t.touche) dit = manquent(t.d._manque);
    else if (t.d._empty && !t.touche) dit = 'Lecture partielle : à compléter';
    else if (t.doute && !t.touche) dit = 'Sport à vérifier';
    if (t.d._double) dit = 'Vu sur deux captures : gardé une seule fois';
    else if (t.deja) dit = 'Déjà enregistré ?';
    t.bon = !dit;
    t.ligne.innerHTML = '<span class="flag" aria-hidden="true">' + BK.Sports.icon(BK.Sports.canon(b.sport) || 'Autre') + '</span>' +
      '<span class="det-q"><b>' + esc(C.title(b)) + '</b><small>' + esc([C.sub(b), raw.eventDate ? U.fdate(raw.eventDate).replace(' ', '\u00a0') : ''].filter(Boolean).join(' · ')) + '</small>' + (dit ? '<em>' + esc(dit) + '</em>' : '') + '</span>' +
      '<span class="det-v">' + (b.totalOdds > 1 ? '<b>@' + U.odds(b.totalOdds) + '</b>' : '') + (b.stake > 0 ? '<small>' + esc(U.money(b.stake, BK.Store.state.settings.currency)) + '</small>' : '') + C.badge(b.status) + '</span>' + ico('arrow');
  }
  function plier(t, ouvert) {
    t.corps.hidden = !ouvert;
    t.ligne.setAttribute('aria-expanded', String(ouvert));
    if (!ouvert) { relu(t); tousMaj(); }
  }
  /** Le bandeau : ce qui est prêt, ce qui manque, et le bouton. */
  function tousMaj() {
    var c = z().querySelector('[data-z=ocrtous]'), l = restants();
    if (!c) return;
    c.hidden = !(A.lus > 1) || (!l.length && !A.mis);
    if (c.hidden) return;
    var ok = l.filter(function (t) { return t.bon; }).length, dbl = l.filter(function (t) { return t.d._double || t.deja; }).length, sd = l.filter(sansDate).length, d = c.querySelector('.ot-d');
    var a = l.length - ok - dbl, dit = [a && ok ? pl(ok, 'complet', 'complets') : '', a ? a + ' à compléter plus bas' : '', dbl ? pl(dbl, 'doublon laissé de côté', 'doublons laissés de côté') : ''].filter(Boolean).join(', ');
    c.querySelector('.ot-t').innerHTML = '<b>' + (A.mis ? '✓ ' + pl(A.mis, 'pari enregistré', 'paris enregistrés') : pl(A.lus, 'pari lu', 'paris lus')) + '</b><span class="hint">' + (dit ? dit + '.' : ok ? 'Tous complets : jette un œil, puis enregistre.' : '') + '</span>';
    c.querySelector('.ot-b').innerHTML = ok ? '<button type="button" class="btn btn-primary" data-act="ocr-tous">' + (ok > 1 ? 'Enregistrer les ' + ok + ' paris' : 'Enregistrer le pari complet') + '</button>'
        : A.mis ? '<button type="button" class="btn btn-ghost" data-act="ocr-voir">Voir mes paris</button>' : '';
    // Le champ reste en place : la roulette de date d'un iPhone donne un jour à chaque cran.
    d.hidden = !sd;
    d.firstChild.textContent = sd > 1 ? sd + ' paris terminés sans date lisible : quel jour ?' : 'Un pari terminé sans date lisible : quel jour ?';
  }
  function sansDate(t) { return (t.sansDate || t.commune) && !t.d._double && !t.deja; }
  /** Le même jour pour tous les paris terminés dont la date n'était pas lisible. */
  function tousDater(jour) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || jour > U.today()) return;
    restants().filter(sansDate).forEach(function (t) {
      var x = t.box.querySelector('[name=eventDate]');
      if (x) { x.value = jour; t.commune = true; relu(t); }
    });
    tousMaj();
  }
  function tousEnregistrer(b) {
    var S = BK.Store, e = S.mode === 'device' ? S.essai() : null, mis = 0;
    // Les plus récents d'abord si l'essai gratuit ne les prend pas tous ; enregistrés du plus ancien au plus récent.
    var l = complets().map(function (t) { return { t: t, raw: t.form.brut() }; }).sort(function (x, y) { return String(y.raw.eventDate || '9').localeCompare(String(x.raw.eventDate || '9')); });
    var pris = l.slice(0, e ? e.restants : l.length);
    b.disabled = true;
    l.forEach(function (x) {
      var w = x.raw;
      Object.assign(w, { id: x.t.id, source: origine(x.t.d) });
      if (w.status === 'pending') return;
      w.manualLock = true;
      // Déjà joué : il compte au jour du match, pas au jour où il est recopié.
      if (w.eventDate && w.eventDate < U.today()) { w.settledAt = w.eventDate + 'T21:00:00.000Z'; if (!w.betDate || w.betDate > w.eventDate) w.betDate = w.eventDate; }
    });
    var bk = S.bkParDefaut();
    try {
      var r = BK.Transfert.ensemble(bk, function (lot) {
        pris.slice().reverse().forEach(function (x) { x.raw.lot = lot; BK.Passes.ajouter(x.raw); x.t.fait = true; mis++; });
      });
    } catch (err) { BK.UI.toast(err.message || 'Enregistrement impossible', 'err'); }
    // Les autres attendent l'abonnement sur cet appareil.
    var refus = l.slice(pris.length);
    refus.forEach(function (x) { x.t.fait = true; });
    A.mis += mis;
    // Les doublons ont servi : il ne reste que ce qui est à compléter.
    A.tickets.forEach(function (t) { if (t.fait || t.d._double || t.deja) t.box.remove(); });
    tousMaj();
    if (!r) return;
    r.refus = refus.length;
    r.garde = refus.length > 0 && BK.Transfert.garder('', refus.map(function (x) { return S.normalizeBet(x.raw); }), bk);
    r.reste = restants().length;
    // Des paris déjà joués : leur bilan, et la bankroll remise d'aplomb. Des paris en cours : un mot suffit.
    if (r.refus || r.paris.some(function (p) { return p.status !== 'pending'; })) BK.Transfert.fait(r);
    else BK.UI.toast(pl(mis, 'pari enregistré', 'paris enregistrés') + ' ✓', 'ok');
    if (BK.App) BK.App.autoSettle(true);
  }

  /**
   * Le même pari ? Même mise, même cote, même nombre de lignes, même match
   * (dans un sens ou dans l'autre), même jour s'il est lu.
   * Sans l'affiche (« Sinner gagne », « Mbappé buteur ») : le même nom.
   * coupe : la mise de l'un n'est pas visible ; alors, le même choix en toutes lettres.
   */
  function pareil(d, b, coupe) {
    function noms(s) { var j = BK.Markets.joueurs(s.mk); return BK.Sports.sides(s.event) || (j.length ? j : [s.event].filter(Boolean)); }
    var s0 = d.selections && d.selections[0], x0 = b.selections && b.selections[0], c = s0 ? noms(s0) : [];
    if (!c.length || !x0 || !BK.Prog || !BK.Prog.memeCamp) return false;
    var m = BK.Prog.memeCamp, cote = d.totalOdds || s0.odds, autre = b.totalOdds || x0.odds;
    if (coupe ? U.normName(s0.pick) !== U.normName(x0.pick) || !s0.pick : !(d.stake > 0) || !(Math.abs(b.stake - d.stake) <= 0.005) || b.selections.length !== d.selections.length) return false;
    if (cote && autre && Math.abs(autre - cote) > Math.max(0.011, cote * 0.005)) return false;
    if (d.eventDate && b.eventDate && d.eventDate !== b.eventDate) return false;
    var x = noms(x0);
    if (x.length < 2 || c.length < 2) return c.some(function (p) { return x.some(function (q) { return m(p, q); }); });
    return (m(c[0], x[0]) && m(c[1], x[1])) || (m(c[0], x[1]) && m(c[1], x[0]));
  }
  /** Ticket lu déjà dans la liste ? Les captures de « Mes paris » se chevauchent d'une fois sur l'autre. */
  function dejaLa(d) { return BK.Store.state.bets.find(function (b) { return pareil(d, b); }) || null; }
  /** Deux captures d'une même série se chevauchent aussi : le ticket vu deux fois ne compte qu'une ; coupé sur l'une, c'est l'entier qui reste. */
  function doubles(l) {
    l.forEach(function (d) { if (d._partiel) d._double = l.some(function (x) { return x._img !== d._img && !x._partiel && pareil(d, x, true); }); });
    l.forEach(function (d, i) { if (!d._double) d._double = l.slice(0, i).some(function (x) { return x._img !== d._img && !x._double && !x._partiel === !d._partiel && pareil(d, x); }); });
  }

  function regle(d) { return ['won', 'lost', 'void', 'cashout'].indexOf(d.status) !== -1; }
  /** Ticket d'un match déjà joué : il est réglé, ou sa date est passée. Seulement du tennis, ou un sport pas reconnu. */
  function passe(d) { var sp = BK.Sports.canon(d.sport); return (regle(d) || (d.eventDate && d.eventDate < U.today())) && (!sp || sp === 'Tennis' || sp === BK.Sports.MULTI); }
  /** Aucune ligne reliée : on peut en relier une à la main, ou ce sport n'a pas encore de matchs ici. */
  function sansLien(sels) {
    sels = sels.filter(function (s) { return !BK.Precis.multi(s.mk); });                 // « 6 matchs de Ligue 2 » : rien à relier (js/multi.js)
    if (!sels.length) return '';
    var l = sels.map(function (s) { return s.sport; }).filter(function (x, i, t) { return x && t.indexOf(x) === i; });
    if (l.length ? l.some(function (x) { return (x === 'Tennis' && mu()) || BK.Prog.couvre(x); }) : BK.Prog.etat() === 'pret') return 'Aucun match du programme reconnu : tu peux en relier un à la main. ';
    return l.length ? esc(l.join(', ')) + ' : le site n\'a pas encore ces matchs, il n\'y a rien à relier. Tu règles ce pari d\'un geste quand il est fini. ' : '';
  }
  /** Ticket lu → brouillon : chaque ligne est cherchée dans le programme, puis, si le ticket est passé, parmi les matchs déjà joués. */
  function detected(root, d, preview, i, n) {
    var linked = 0, linkedP = 0, doute = false;
    var fini = regle(d);
    var sels = (d.selections && d.selections.length ? d.selections : [{}]).map(function (s) {
      var hit = mu() ? BK.MU.matchText(s.event, s.pick) || (passe(d) ? BK.Passes.chercher(s.event, s.pick, d.eventDate) : null) : null;
      if (!hit) {
        var camps = BK.Sports.sides(s.event), mk = null, dit = s.sport || d.sport;
        // Programme tous sports : le match reconnu, la ligne se règle toute seule. Un match d'un autre jour est retrouvé après l'enregistrement (js/liens.js).
        var p = progOk() && camps ? BK.Prog.matchText(s.event, { sport: dit, day: d.eventDate, fini: fini }) : null;
        if (p) {
          linkedP++;
          s = Object.assign({}, s, s._sports && s._sports[p.e.sport]);
          mk = BK.Markets.parseAny(s.market, s.pick, camps[0], camps[1], p.e.sport);
          if (mk && p.swapped) mk = BK.Markets.flip(mk);
          var leg = BK.Prog.legFromEvent(p.e, mk || { type: 'other' });
          leg.odds = s.odds != null ? s.odds : null;            // la cote du ticket, pas la moyenne
          if (!mk) leg.market = [s.market, s.pick].filter(Boolean).join(' : ');
          return leg;
        }
        // Hors programme : sport lu sur le ticket, marché structuré si le
        // libellé est reconnu sans ambiguïté (sinon texte, réglé à la main).
        // « Lyon-Toulouse » sur un ticket qui ne dit pas le sport : celui de ces sports-là que l'abonné joue, sinon le premier. À vérifier.
        var der = BK.Form.lastSport(), entre = !BK.Sports.canon(dit) && s._sports, sport = BK.Sports.canon(dit) || (entre && !entre[der] ? Object.keys(entre)[0] : der) || null;
        if (entre) { doute = true; s = Object.assign({}, s, entre[sport]); }
        if (sport) mk = BK.Markets.parseAny(s.market, s.pick, camps ? camps[0] : s.event || '', camps ? camps[1] : '', sport);
        // Sans l'affiche, « LeBron James + de 24,5 points » ou « Les Lakers gagnent » se comprennent ; « Nul », non.
        if (mk && !camps && !BK.Markets.seul(mk, sport)) mk = null;
        return { sport: sport, comp: d.competition || '', event: s.event || '', market: s.market || '', pick: s.pick || '', odds: s.odds, mk: mk || (s.market || s.pick ? { type: 'other' } : null) };
      }
      linked++;
      var c = hit.card, mk = BK.Markets.parse(s.market, s.pick, c.pa, c.pb) || { type: 'other' };
      return { mu: BK.MU.snapshot(c), mk: mk, odds: s.odds, market: mk.type === 'other' ? [s.market, s.pick].filter(Boolean).join(' : ') : '' };
    });
    var deja = dejaLa(d), serie = n > 1;
    var box = document.createElement('div');
    box.className = 'card detected' + (serie ? ' serie' : '');
    // En série : une ligne, qui se déplie sur la capture et le formulaire.
    box.innerHTML = (serie ? '<button type="button" class="det-r" data-act="ocr-plier" aria-expanded="false"></button>' : '') + '<div class="det-c"' + (serie ? ' hidden' : '') + '><div class="det-h">' + (preview ? '<img src="' + preview + '" alt="' + (d._vue ? 'Ton ticket, redressé' : 'Capture ' + (i + 1)) + '">' : '') +
      '<div class="det-t"><b>Ticket ' + (n > 1 ? (i + 1) + '/' + n : 'lu') + '</b>' +
      (d._empty || d._manque || d._ecart ? ' <span class="badge b-amber">Lecture partielle</span>' : '') +
      (d._partiel ? ' <span class="badge b-amber">Ticket coupé</span>' : '') +
      (deja ? ' <span class="badge b-amber">Déjà enregistré ?</span>' : '') +
      '<div class="hint">' +
      (d._partiel ? 'Le bas du ticket n\'est pas sur la capture : complète la mise, ou ignore ce ticket. ' : '') +
      (d._loto ? 'Une grille Loto Foot n\'a pas de cote : elle ne se lit pas toute seule. Une fois le résultat connu, note-la ici ; sa cote est le gain divisé par la mise. ' : '') +
      (d._offre ? 'C\'est la liste des matchs, pas un pari joué : donne plutôt la photo de ton reçu, ou la capture de ton panier. Tu peux aussi le noter ici. ' : '') +
      (d._muet ? 'Cet écran ne dit pas quels matchs tu as joués : ajoute-les, ou donne la photo de ton reçu. ' : '') +
      (d._manque ? manquent(d._manque) + ' : ajoute-' + (d._manque > 1 ? 'les' : 'le') + ', ou reprends la photo. ' : '') +
      (d._ecart ? 'Les cotes lues ne donnent pas la cote totale de ton ticket : vérifie-les, et qu\'il ne manque pas un match. ' : '') +
      (doute ? 'Le sport n\'est pas écrit sur ton ticket : est-ce le bon\u00a0? ' : '') +
      (deja ? 'Un pari identique (même match, même mise, même cote) est déjà dans ta liste. ' : '') + (linked ? '🎾 ' + linked + ' ligne' + (linked > 1 ? 's' : '') + ' reliée' + (linked > 1 ? 's' : '') + (sels.some(function (s) { return s.mu && s.mu.passe; }) ? ' à un match MatchUp. ' : ' au programme MatchUp. ') : '') +
      (linkedP ? '📅 ' + linkedP + ' ligne' + (linkedP > 1 ? 's' : '') + ' reliée' + (linkedP > 1 ? 's' : '') + ' au programme tous sports. ' : '') +
      (!linked && !linkedP && (mu() || progOk()) ? sansLien(sels) : '') +
      (d._offre ? '' : 'Vérifie, complète, puis enregistre.') + '</div></div></div><div data-z="f"></div></div>';
    root.appendChild(box);
    // Le jour du pari : celui de l'achat, écrit sur le ticket ; jamais après son match.
    var joue = BK.Passes.jourMax(sels), achat = d.betDate && !(joue && joue < d.betDate) ? d.betDate : '';
    var t = { box: box, d: d, id: U.uid(), touche: false, deja: !!deja, doute: doute, ligne: box.querySelector('.det-r'), corps: box.querySelector('.det-c') };
    t.form = BK.Form.mount(box.querySelector('[data-z=f]'), {
      selections: sels, bookmaker: d.bookmaker || '', stake: d.stake, totalOdds: d.totalOdds,
      isLive: d.isLive, isFreebet: d.isFreebet, isBoost: d.isBoost, baseOdds: d.baseOdds,
      status: ['won', 'lost', 'void', 'cashout'].indexOf(d.status) !== -1 ? d.status : 'pending',
      cashoutAmount: d.cashoutAmount, eventDate: d.eventDate || (sels[0].mu && sels[0].mu.day) || (sels[0].ev && sels[0].ev.day) || '',
      betDate: achat || joue || (fini && d.eventDate && d.eventDate < U.today() ? d.eventDate : ''), competition: d.competition || '', source: origine(d)
    }, {
      full: true, saveLabel: 'Enregistrer ce pari', linkPicker: lien(), progPicker: choix(), toast: BK.UI.toast,
      cancelLabel: 'Ignorer ce ticket', onCancel: function () { box.remove(); tousMaj(); },
      onSave: function (raw) {
        raw.source = origine(d);
        if (raw.status && raw.status !== 'pending') raw.manualLock = true;
        var bet = noter(raw, function (b) {
          return b.status !== 'pending' ? '' : b.selections.every(function (s) { return s.ev && BK.Prog.regleSeul(s); }) ? ' — il se règlera tout seul après le match'
            : b.selections.length === 1 && BK.Multi.promet(b.selections[0], b) ? ' — il se règlera tout seul après le dernier match' : '';
        });
        t.fait = true;
        box.innerHTML = '<div class="saved">✓ Pari enregistré</div>';
        tousMaj();
        // Match déjà joué : réglé tout de suite si le score est connu.
        if (bet.selections.some(function (s) { return s.ev; }) && BK.App) BK.App.autoSettle(true);
      }
    });
    if (serie) {
      relu(t);
      // Corrigé : la ligne et le bandeau suivent.
      var attend = null, suit = function (e) { t.touche = true; if (e.target.name === 'eventDate') t.commune = false; clearTimeout(attend); attend = setTimeout(function () { if (!t.fait && box.isConnected) { relu(t); tousMaj(); } }, 250); };
      box.addEventListener('input', suit);
      box.addEventListener('change', suit);
    }
    return t;
  }

  /* ── Saisie à la main ─────────────────────────────────────────────────── */
  function manual() {
    var mount = z().querySelector('[data-z=manual]');
    A.manDroits = droits();
    A.manual = BK.Form.mount(mount, { selections: [{}], source: 'manual' }, {
      full: true, saveLabel: 'Enregistrer le pari', linkPicker: lien(), progPicker: choix(), toast: BK.UI.toast,
      onSave: function (raw) {
        raw.source = raw.selections.some(function (s) { return s.ev; }) ? 'prog' : 'manual';
        if (raw.status && raw.status !== 'pending') raw.manualLock = true;
        noter(raw);
        A.manual = null; manual();
      }
    });
  }

  /* ── Choix d'un match (relier une ligne) ──────────────────────────────── */
  /** Les matchs à venir, ou ceux déjà joués : ces derniers d'eux-mêmes si le pari est d'un jour passé
   *  (o.jour), ou si le joueur cherché n'est pas au programme mais a joué ces derniers jours. */
  function linkPicker(cb, sel, o) {
    // En feuille, par-dessus : « Modifier un pari » est lui-même une fenêtre, sa saisie doit rester.
    var body = BK.UI.feuille('Relier à un match MatchUp', '<input class="fin" data-z="lq" placeholder="Nom d\'un joueur ou tournoi…" autocomplete="off">' +
      '<div class="tabs2 lm" role="group" aria-label="Quels matchs">' + [['prog', 'Au programme'], ['past', 'Déjà joués']].map(function (x) { return '<button type="button" data-lm="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div data-z="ll" class="plist"></div>');
    var inp = body.querySelector('[data-z=lq]'), ll = body.querySelector('[data-z=ll]'), P = BK.Passes, choisi = o && o.jour && o.jour < U.today() ? 'past' : null;
    inp.value = sel && (sel.event || sel.pick) ? String(sel.pick || sel.event).split(/\s+-\s+/)[0] : '';
    function lirePasses() { var g = P.gen(); P.load().then(function () { if (P.gen() !== g) U.apresAppui(draw); }); }
    function draw() {
      if (!document.contains(ll)) return;
      var st = BK.MU.state, q = U.normName(inp.value), mots = q.split(' ').filter(Boolean), vue = choisi || 'prog';
      var cards = st.cards.filter(function (c) { return cherche(c, mots); }), l = [];
      // Personne de ce nom au programme : il a peut-être joué ces derniers jours.
      if (vue === 'past' || (st.at && !cards.length && q.length > 2)) { lirePasses(); l = trouver(inp.value); if (l.length && !choisi) vue = 'past'; }
      body.querySelectorAll('[data-lm]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.lm === vue)); });
      if (vue === 'past') {
        var lit = P.enCours();
        ll.innerHTML = (P.muet() ? '<p class="hors" role="status">' + ico('refresh') + '<span>Les résultats du tennis n\'ont pas répondu : réessaie dans un instant.</span></p>' : '') +
          (l.length ? groupes(l.slice(0, 40), Date.now(), true) + (l.length > 40 ? '<div class="emptyline">Écris un nom pour affiner : ' + l.length + ' matchs.</div>' : '') : lit ? '' : '<div class="emptyline">Aucun match de ce nom sur les ' + P.JOURS + ' derniers jours.</div>') +
          (lit ? '<div class="emptyline"><span class="spin"></span> Lecture des résultats…</div>' : '');
        return;
      }
      if (!st.at) { ll.innerHTML = '<div class="emptyline"><span class="spin"></span> Chargement du programme…</div>'; return; }
      ll.innerHTML = cards.length ? cards.slice(0, 40).map(function (c) {
        return '<div class="mrow"><div class="mtime mono">' + esc(c.time || '—') + '<small>' + esc(U.fdate(c.day)) + '</small></div><div class="mbtns">' +
          '<button class="ob" data-key="' + esc(c.key) + '" data-side="A"><span class="ob-n">' + esc(c.pa) + '</span><span class="ob-o mono">' + U.odds(c.odds && c.odds[0]) + '</span></button>' +
          '<button class="ob" data-key="' + esc(c.key) + '" data-side="B"><span class="ob-n">' + esc(c.pb) + '</span><span class="ob-o mono">' + U.odds(c.odds && c.odds[1]) + '</span></button>' +
          '</div><div class="tmeta">' + esc(c.tournament) + '</div></div>';
      }).join('') : '<div class="emptyline">Aucun match du programme ne correspond : il couvre aujourd\'hui et demain. <button type="button" class="lnk" data-lm="past">Voir les matchs déjà joués →</button></div>';
    }
    inp.addEventListener('input', draw);
    body.addEventListener('click', function (e) {
      var t = e.target.closest('[data-lm]'), b = e.target.closest('[data-key]');
      if (t) { choisi = t.dataset.lm; draw(); return; }
      if (!b || !ll.contains(b)) return;
      var c = BK.MU.state.cards.find(function (x) { return x.key === b.dataset.key; }) || P.parCle(b.dataset.key);
      if (c) { BK.UI.fermerFeuille(); cb(c, b.dataset.side); }
    });
    BK.MU.load().then(draw);
    draw();
    setTimeout(function () { inp.focus(); }, 30);
  }

  /* ── Événements de la vue ─────────────────────────────────────────────── */
  function onClick(e) {
    var b = e.target.closest('[data-act]');
    if (!b || !z() || !z().contains(b)) return false;
    var act = b.dataset.act;
    if (act === 'mode') { A.mode = b.dataset.mode; A.modeAuto = false; render(); return true; }
    if (act === 'day') { A.day = b.dataset.day; prog(); return true; }
    if (act === 'jour') { A.jday = b.dataset.day; prog(); return true; }
    if (act === 'circ') {
      A.circ[b.dataset.c] = !A.circ[b.dataset.c];
      if (!Object.keys(A.circ).some(function (k) { return A.circ[k]; })) A.circ[b.dataset.c] = true;
      prog(); return true;
    }
    if (act === 'reload') {
      if (A.day === 'past') { BK.Passes.load(true); prog(); } else BK.MU.load(true).then(prog);
      return true;
    }
    if (act === 'pick') { pick(b.dataset.key, b.dataset.side); return true; }
    if (act === 'tday') { A.tday = b.dataset.day; tous(); return true; }
    if (act === 'tsport') { A.tsport = b.dataset.s || ''; tous(); return true; }
    if (act === 'treload') {
      var apres = function () { if (A.mode === 'tous') tous(); };
      BK.Prog.agenda(true).then(apres);
      return true;
    }
    if (act === 'tpick') { tpick(b.dataset); return true; }
    if (act === 'slip-clear') { A.slip = null; slip(); return true; }
    if (act === 'pause-note') { A.pauseNote = true; render(); return true; }
    if (act === 'ocr-tous') { tousEnregistrer(b); return true; }
    if (act === 'ocr-voir') { BK.App.go('hist'); window.scrollTo(0, 0); return true; }
    if (act === 'ocr-plier') { var tk = restants().find(function (t) { return t.ligne === b; }); if (tk) plier(tk, tk.corps.hidden); return true; }
    if (act === 'slip-scroll') { $('bk-slip').scrollIntoView({ behavior: 'smooth', block: 'start' }); return true; }
    return false;
  }
  function onInput(e) {
    if (e.target && e.target.dataset && e.target.dataset.z === 'q' && z().contains(e.target)) {
      // L'événement « change » part au BLUR, c'est-à-dire au moment où l'on
      // touche un résultat : re-dessiner la liste à ce moment-là remplace le
      // bouton sous le doigt et le clic est perdu. On ne redessine que si la
      // recherche a vraiment changé.
      if (A.q !== e.target.value) { A.q = e.target.value; A.jday = ''; prog(); }
      return true;
    }
    if (e.target && e.target.dataset && e.target.dataset.z === 'tq' && z().contains(e.target)) {
      if (A.tq !== e.target.value) { A.tq = e.target.value; tous(); }
      return true;
    }
    return false;
  }

  /** Une image collée dans la saisie express : l'onglet Capture la lit. */
  /** Des captures choisies dans « Transférer mon historique » : des paris déjà joués, même pendant une pause. */
  function capture(list) {
    var e = BK.Store.mode === 'device' ? BK.Store.essai() : null;
    if (e && e.plein) { BK.UI.paywall('essai'); return Promise.resolve(); }
    A.mode = 'ocr'; A.modeAuto = false;
    if (enPause()) A.pauseNote = true;
    render();
    return files(list);
  }

  BK.Add = { A: A, render: render, reprendre: reprendre, prog: prog, tous: tous, onClick: onClick, onInput: onInput, linkPicker: linkPicker, noter: noter, lien: lien, choix: choix, dejaLa: dejaLa, capture: capture, _detected: detected };
})(window.BK = window.BK || {});
