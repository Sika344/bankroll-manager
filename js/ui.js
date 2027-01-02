/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — rendu des vues (BK.UI)
   Tout texte venant d'un pari passe par U.esc avant innerHTML.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, ST = BK.Stats, M = BK.Markets, esc = U.esc, NB = '\u00a0';
  var charts = {};

  function $(id) { return document.getElementById(id); }
  function cur() { return BK.Store.state.settings.currency; }
  function money(v, dec) { return U.money(v, cur(), dec); }
  function smoney(v, dec) { return U.signMoney(v, cur(), dec); }
  function writable() { return BK.Store.canWrite(); }

  /* ── Petits éléments ──────────────────────────────────────────────────── */
  // Icône, pastille de résultat, titre et sous-titre d'un pari : les mêmes que chez les potes et sur une page publique.
  var ico = BK.Cartes.ico, badge = BK.Cartes.badge, title = BK.Cartes.title, sub = BK.Cartes.sub;

  function toast(msg, type) {
    var z = $('bk-toasts'); if (!z) return;
    var t = document.createElement('div');
    t.className = 'toast ' + (type || 'ok');
    t.setAttribute('role', 'status');
    t.textContent = msg;
    z.appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 300); }, 3600);
  }

  function flagOf(b) {
    var mu = (b.selections || [])[0] && b.selections[0].mu;
    if (mu && window.tFlag && b.sport === 'Tennis') return window.tFlag(mu.tournament, mu.country);
    return BK.Sports.icon(BK.Sports.canon(b.sport) || 'Autre');
  }

  function chart(id, cfg) {
    if (charts[id]) { charts[id].destroy(); delete charts[id]; }
    var c = $(id);
    if (!c || !cfg || typeof Chart === 'undefined') return;
    Chart.defaults.font.family = "'Inter Tight', ui-sans-serif, system-ui, sans-serif";
    Chart.defaults.font.size = 11;
    Chart.defaults.font.weight = 600;
    Chart.defaults.color = '#7d7d89';
    Chart.defaults.borderColor = 'rgba(255,255,255,.06)';
    Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(22,22,28,.96)';
    Chart.defaults.plugins.tooltip.borderColor = 'rgba(255,255,255,.13)';
    Chart.defaults.plugins.tooltip.borderWidth = 1;
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 12;
    Chart.defaults.plugins.tooltip.titleColor = '#f2f2f4';
    Chart.defaults.plugins.tooltip.bodyColor = '#cacad2';
    Chart.defaults.plugins.tooltip.displayColors = false;
    charts[id] = new Chart(c, cfg);
  }
  /* L'écran change de largeur (téléphone tourné) pile à la fin d'une animation : Chart.js garde alors
     l'ancienne taille. Une fois l'écran stable, le graphique qui ne remplit plus son cadre est remis à sa place. */
  var recale = null;
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', function () {
    clearTimeout(recale);
    recale = setTimeout(function () {
      Object.keys(charts).forEach(function (id) {
        var ch = charts[id], c = ch.canvas;
        if (c && c.offsetParent && c.parentNode && Math.abs(c.offsetWidth - c.parentNode.clientWidth) > 1) { ch.stop(); ch.resize(); }
      });
    }, 300);
  });
  var GRID = { color: 'rgba(255,255,255,.05)', drawTicks: false };

  /* ── Bandeaux ─────────────────────────────────────────────────────────── */
  function caps() { return BK.Caps || {}; }
  var LINKS = function () { return BK.CONF.LINKS; };

  /** Compte connecté pas encore lu sur cet appareil, et rien à montrer en
   *  attendant : 'charge' (première lecture), 'muet' (lecture ratée), sinon ''. */
  function attendCompte() {
    var S = BK.Store;
    if (S.mode !== 'device' || S.state.bets.length || !(BK.Auth && BK.Auth.user) || S.access.connu || S.reason === 'unavailable') return '';
    return S.reason === 'pending' ? 'muet' : 'charge';
  }
  /** Dit ce qui se passe, plutôt que « Aucun pari » à quelqu'un qui en a sur son compte. */
  function attente() {
    if (attendCompte() !== 'muet') return '<div class="empty attente" role="status"><div class="empty-ico"><span class="spin"></span></div><h3>Chargement de ton compte…</h3><p>Tes paris arrivent.</p></div>';
    var essai = BK.Store.lecture;
    return '<div class="empty attente" role="status"><div class="empty-ico">' + ico('refresh') + '</div><h3>Ton compte ne répond pas</h3>' +
      '<p>Rien n\'est perdu : les paris enregistrés sur ton compte y sont toujours. Un nouvel essai part tout seul dans quelques secondes.</p>' +
      '<div class="empty-cta"><button type="button" class="btn btn-primary" data-act="relire"' + (essai ? ' disabled' : '') + '>' +
      (essai ? '<span class="spin"></span>Nouvel essai…' : ico('refresh') + 'Réessayer maintenant') + '</button></div></div>';
  }

  function syncBar() {
    var z = $('bk-sync'); if (!z) return;
    var S = BK.Store, s = S.sync, txt, cls = 'sync';
    if (S.mode === 'demo') { z.innerHTML = '<span class="sync demo">Exemple — données fictives</span>'; return; }
    if (S.mode === 'device') {
      var e = S.notice && S.notice.busy ? null : S.essai(); // rien sur l'essai pendant l'activation
      txt = {
        anon: 'Enregistré sur cet appareil',
        free: 'Enregistré sur cet appareil',
        unavailable: 'Enregistré sur cet appareil (synchro du compte bientôt disponible)',
        lapsed: 'Enregistré sur cet appareil (synchro arrêtée)',
        pending: 'Enregistré sur cet appareil — compte injoignable, nouvel essai…'
      }[S.reason] || 'Enregistré sur cet appareil';
      var lit = BK.Auth && BK.Auth.user && !S.access.connu && S.reason !== 'pending' && S.reason !== 'unavailable';
      if (lit) txt = 'Connexion à ton compte…';
      else if (e && S.reason !== 'pending') {
        txt = e.plein ? 'Essai gratuit terminé · ' + e.utilises + ' paris enregistrés sur cet appareil, toujours consultables'
          : 'Essai gratuit : ' + e.utilises + '/' + e.limite + ' paris · enregistrés sur cet appareil';
      }
      z.innerHTML = '<span class="sync' + (S.reason === 'pending' || !lit && e && e.plein ? ' warn' : '') + '">' + esc(txt) + '</span>';
      return;
    }
    switch (s.status) {
      case 'synced': txt = 'Synchronisé avec ton compte'; cls += ' ok'; break;
      case 'saving': txt = 'Enregistrement…'; break;
      case 'loading': txt = 'Chargement de tes paris…'; break;
      case 'offline':
        txt = (navigator.onLine === false ? 'Hors connexion' : 'Compte injoignable') + (s.pending ? ' — ' + s.pending + ' modif. en attente' : ' — derniers paris connus, nouvel essai…');
        cls += ' warn'; break;
      case 'error': txt = s.error || 'Erreur de synchronisation'; cls += ' err'; break;
      default: txt = '';
    }
    z.innerHTML = txt ? '<span class="' + cls + '">' + esc(txt) + '</span>' : '';
  }

  /** Bouton du compte, en haut à droite. */
  function acct() {
    var z = $('bk-acct'); if (!z) return;
    var A = BK.Auth || {}, C = caps();
    if (!A.ready || !A.user) {
      z.innerHTML = '<span class="acct-dot"></span>' + (A.ready ? 'Connexion' : 'Compte');
      z.classList.remove('on', 'tagged'); z.removeAttribute('aria-label'); return;
    }
    var mail = String(A.user.email || 'Mon compte');
    var tag = C.premium ? 'Premium' : C.abonne ? 'Abonné' : '';
    z.classList.add('on');
    // Sur téléphone, le badge remplace le mot « Compte » : le nom accessible garde tout.
    z.classList.toggle('tagged', !!tag);
    z.setAttribute('aria-label', 'Compte ' + mail + (tag ? ' · ' + tag : ''));
    z.innerHTML = '<span class="acct-dot' + (tag ? ' prem' : '') + '"></span><span class="acct-mail">' + esc(mail) + '</span><span class="acct-short">Compte</span>' +
      (tag ? '<span class="acct-tag">' + tag + '</span>' : '');
  }

  function gate() {
    var z = $('bk-gate'); if (!z) return;
    var S = BK.Store, html = '';
    if (S.notice) {
      var nt = S.notice.type === 'err' ? 'err' : S.notice.type === 'info' ? 'info' : 'warn';
      html += '<div class="gate ' + nt + '"><div class="gate-txt">' + (S.notice.busy ? '<span class="spin"></span> ' : '') + esc(S.notice.text) + '</div>' +
        '<div class="gate-cta">' + (S.notice.type !== 'err' && S.reason === 'lapsed' ? '<button class="btn btn-primary btn-sm" data-act="subscribe">Me réabonner</button>' : '') +
        (S.notice.busy ? '' : '<button class="btn btn-ghost btn-sm" data-act="notice-ok">OK</button>') + '</div></div>';
    }
    var e = S.mode === 'device' && !(S.notice && S.notice.busy) ? S.essai() : null, att = BK.Transfert.attente();
    if (e && e.plein) {
      html += '<div class="gate warn"><div class="gate-txt"><b>Essai gratuit terminé : tes ' + e.utilises + ' paris sont enregistrés.</b> Ils restent consultables, réglables et exportables. ' +
        (att ? (att.n > 1 ? 'Les <b>' + att.n + ' autres</b> de ton historique t\'attendent' : '<b>L\'autre</b> pari de ton historique t\'attend') + ' sur cet appareil. ' : '') +
        'Pour ajouter les suivants (illimités, synchronisés sur tous tes appareils) : ' + esc(prix()) + ', sans engagement.</div>' +
        '<div class="gate-cta"><button class="btn btn-primary btn-sm" data-act="subscribe">S\'abonner</button>' +
        (BK.Auth && BK.Auth.user ? '' : '<button class="btn btn-ghost btn-sm" data-act="paywall-login">J\'ai un compte</button>') + '</div></div>';
    } else if (e && e.restants <= 5) {
      html += '<div class="gate info"><div class="gate-txt">Plus que <b>' + e.restants + ' pari' + (e.restants > 1 ? 's' : '') + '</b> dans l\'essai gratuit. ' +
        'Ensuite : ' + esc(prix()) + ', paris illimités et synchronisés sur tous tes appareils.</div>' +
        '<div class="gate-cta"><button class="btn btn-ghost btn-sm" data-act="subscribe">Voir l\'abonnement</button></div></div>';
    }
    if (S.mode === 'demo') {
      html += '<div class="gate info"><div class="gate-txt"><b>Exemple, données fictives.</b> Rien de tout ça n\'est enregistré : c\'est pour voir à quoi ressemble ton suivi une fois quelques paris ajoutés.' +
        (caps().mu ? '' : ' Les paris 🎾 reliés au programme et leur lecture MatchUp montrent ce qu\'ajoute MatchUp Premium.') + '</div>' +
        '<div class="gate-cta"><button class="btn btn-primary btn-sm" data-act="demo-stop">Commencer avec mes paris</button></div></div>';
    }
    if (S.mode === 'cloud' && (S.offers.merge > 0 || att)) {
      var n = S.offers.merge + (att ? att.n : 0);
      html += '<div class="gate"><div class="gate-txt"><b>' + n + ' pari' + (n > 1 ? 's' : '') + ' ' + (att ? (n > 1 ? 't\'attendent' : 't\'attend') : 'enregistré' + (n > 1 ? 's' : '')) + ' sur cet appareil</b>' +
        (att ? ' : ' + (S.offers.merge ? 'ceux de ton essai et ' : '') + 'le reste de ton historique. ' : ' en dehors de ton compte. ') +
        (S.mergeDismissed() ? '' : 'Les ajouter à ton compte pour les retrouver partout ?') + '</div>' +
        '<div class="gate-cta"><button class="btn btn-primary btn-sm" data-act="merge">Les ajouter à mon compte</button>' +
        (S.mergeDismissed() ? '' : '<button class="btn btn-ghost btn-sm" data-act="merge-later">Plus tard</button>') + '</div></div>';
    }
    if (S.mode === 'device' && S.offers.copy && !S.copyDismissed()) {
      var c = S.offers.copy.n;
      html += '<div class="gate info"><div class="gate-txt"><b>Ton compte contient ' + c + ' pari' + (c > 1 ? 's' : '') + '</b> synchronisé' + (c > 1 ? 's' : '') + ' quand tu étais abonné. ' +
        'Tu peux les copier sur cet appareil pour les garder sous la main (sans synchro).</div>' +
        '<div class="gate-cta"><button class="btn btn-primary btn-sm" data-act="copy">Les copier ici</button>' +
        '<button class="btn btn-ghost btn-sm" data-act="copy-later">Non merci</button></div></div>';
    }
    z.innerHTML = html;
    onboard();
  }

  /** Avec combien il a commencé, personne ne l'a dit : ni bankroll de départ, ni dépôt noté. */
  function sansDepart() {
    var S = BK.Store;
    return !(S.state.settings.initialBankroll > 0) && !S.multi() && !S.state.mvts.some(function (m) { return m.type === 'depot'; });
  }
  var PLUS_TARD = 'bk_depart_plus_tard';
  function plusTard() { try { return !!localStorage.getItem(PLUS_TARD); } catch (_) { return false; } }
  function departPlusTard() { try { localStorage.setItem(PLUS_TARD, '1'); } catch (_) { /* redemandée la prochaine fois */ } $('bk-onboard').innerHTML = ''; dash(); }
  /** La bankroll de départ, demandée sur l'accueil : avant le premier pari, et encore après s'il a été noté sans elle. */
  function onboard() {
    var z = $('bk-onboard'); if (!z) return;
    var n = BK.Store.state.bets.length, un = BK.Store.state.settings.unitValue, cas = n ? 'apres' : 'avant', f = z.querySelector('form[data-form=onboard]');
    if (!writable() || !sansDepart() || attendCompte() || (n && plusTard())) { z.innerHTML = ''; return; }
    // Ne pas effacer une saisie en cours.
    if (f && (f.dataset.cas === cas || f.elements.initialBankroll.value || f.elements.unitValue.value)) return;
    var ph = esc(un > 0 ? String(un).replace('.', ',') : '10');
    z.innerHTML = '<form class="onboard" data-form="onboard" data-cas="' + cas + '" data-ph="' + ph + '">' +
      '<div class="onb-h"><span class="onb-n" aria-hidden="true">' + (n ? ico('wallet') : '1') + '</span><div><b>' + (n ? 'Combien avais-tu sur tes comptes avant ton premier pari ?' : 'Pour commencer : combien as-tu sur tes comptes de paris ?') + '</b>' +
      '<span class="hint">' + (n ? 'Ta bankroll de départ : sans elle, ni progression, ni % misé. <button type="button" class="lnk muted" data-act="depart-non">Plus tard</button>' : 'Ta bankroll de départ mesure ta progression et le % misé. Modifiable dans Réglages.') + '</span></div></div>' +
      '<div class="onb-row"><label class="f"><span>Bankroll de départ</span><input name="initialBankroll" inputmode="decimal" placeholder="500"></label>' +
      '<label class="f"><span>1 unité =<em data-auto data-z="onbu"></em></span><span class="onb-u"><input name="unitValue" inputmode="decimal" placeholder="' + ph + '">' +
      '<select name="unitSorte" aria-label="Unité en argent ou en % de la bankroll"><option value="fixe">' + esc(U.money(0, BK.Store.state.settings.currency, 0).replace(/[\d\s,.\u00a0]/g, '')) + '</option><option value="depart">%</option></select></span></label>' +
      '<button class="btn btn-primary" type="submit">Valider</button></div></form>';
  }

  /* ── Garde-fous (jeu responsable) ─────────────────────────────────────── */
  var JIS = '<a href="https://www.joueurs-info-service.fr/" target="_blank" rel="noopener">Joueurs Info Service</a>';
  /** « lundi 28 décembre à 21 h 47 » (heure de Paris). */
  function quand(iso) {
    var t = Date.parse(iso || '');
    if (!isFinite(t)) return '';
    try {
      var d = new Date(t);
      return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) + ' à ' +
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ');
    } catch (_) { return U.fdate(U.today(t)); }
  }
  var DUREES = [[1, '24 h'], [7, '7 jours'], [30, '30 jours']];
  /** Pause choisie : bloc des Réglages (garde-fous). */
  function pauseHTML(w) {
    var p = BK.Store.pause();
    return '<div class="pauserow">' + (p
      ? '<p><b>' + ico('pause') + ' En pause jusqu\'au ' + esc(quand(p.fin)) + '.</b> Programme et cotes masqués jusque-là. Tu peux la prolonger :</p>'
      : '<p><b>' + ico('pause') + ' Faire une pause</b> — programme et cotes masqués, ajout d\'un pari seulement s\'il est déjà placé. Elle ne s\'arrête pas avant la fin.</p>') +
      (w ? '<div class="row-btns">' + DUREES.map(function (d) {
        return '<button type="button" class="btn btn-ghost btn-sm" data-act="pause" data-j="' + d[0] + '">' + (p ? '+ ' : '') + d[1] + '</button>';
      }).join('') + '</div>' : '') + '</div>';
  }
  /** Confirmation avant de commencer (ou prolonger) une pause de j jours. */
  function pauseModal(j) {
    var cur = BK.Store.pause(), n = Math.max(1, Math.round(+j || 7));
    var fin = new Date((cur ? Date.parse(cur.fin) : Date.now()) + n * 864e5).toISOString();
    return modal(cur ? 'Prolonger ta pause' : 'Faire une pause', '<div class="pausebox">' +
      '<p><b>' + (cur ? 'Ta pause durera jusqu\'au ' : 'Pause jusqu\'au ') + esc(quand(fin)) + '.</b></p>' +
      '<ul class="perks"><li>Le programme et les cotes sont masqués.</li>' +
      '<li>Tu ne notes un pari que s\'il était déjà placé.</li>' +
      '<li>Tes paris en cours continuent de se régler tout seuls.</li>' +
      '<li>Elle ne s\'arrête pas avant la fin : c\'est ce qui la rend utile.</li></ul>' +
      '<p class="hint">Pour t\'éloigner aussi des paris eux-mêmes : la limite ou l\'auto-exclusion dans les réglages de ton bookmaker, ou l\'interdiction volontaire de jeux (3 ans, à demander à l\'<a href="https://anj.fr/" target="_blank" rel="noopener">ANJ</a>). ' +
      'Besoin d\'en parler ? ' + JIS + ' — 09 74 75 13 13 (appel non surtaxé).</p>' +
      '<div class="row-btns"><button type="button" class="btn btn-primary" data-act="pause-ok" data-j="' + n + '">' + (cur ? 'Prolonger' : 'Commencer la pause') + '</button>' +
      '<button type="button" class="btn btn-ghost" data-act="mclose">Annuler</button></div></div>');
  }

  function alerts(g) {
    if (BK.Store.mode === 'demo') return '';
    var s = BK.Store.state.settings, out = [], p = BK.Store.pause();
    var lim = U.num(s.monthlyLossLimit);
    if (lim > 0 && -g.monthLoss >= lim) {
      out.push('Tu as atteint ta limite de perte du mois (' + money(lim, 0) + '). C\'est peut-être le bon moment pour faire une pause.');
    }
    var n = U.num(s.lossStreakAlert);
    if (n > 0 && g.streaks.type === 'L' && g.streaks.current >= n) {
      out.push(g.streaks.current + ' pertes d\'affilée. Une série comme ça arrive à tout le monde ; évite d\'augmenter tes mises pour « te refaire ».');
    }
    // Trop d'argent en jeu en même temps, trop de paris dans la journée (Réglages, garde-fous).
    var mx = U.num(s.maxExposurePct), bk = g.bankroll > 0 ? g.bankroll : 0;
    if (mx > 0 && bk && g.exposure / bk * 100 > mx + 1e-9) {
      out.push(U.fr(g.exposure / bk * 100, 0) + ' % de ta bankroll est en jeu en ce moment (' + money(g.exposure, 0) + '), au-dessus de ta limite de ' + U.fr(mx, 0) + ' %.');
    }
    var mj = U.num(s.maxBetsDay), nj = mj ? BK.Store.state.bets.filter(function (b) { return b.betDate === U.today(); }).length : 0;
    if (mj && nj >= mj) out.push('Tu as pris ' + nj + ' pari' + (nj > 1 ? 's' : '') + ' aujourd\'hui : ta limite est de ' + mj + ' par jour. Le reste peut attendre demain.');
    var ecrit = BK.Store.canWrite();
    var fb = BK.Soldes ? BK.Soldes.alertes(BK.Store.vue('*')) : [];
    return (p ? '<div class="alert pause"><b>' + ico('pause') + ' En pause jusqu\'au ' + esc(quand(p.fin)) + '.</b> Tu l\'as choisie : tiens bon. ' +
      'Tes paris en cours se règlent normalement. ' + JIS + '</div>' : '') +
      out.map(function (t) {
        return '<div class="alert">' + esc(t) + (!p && ecrit ? ' <button type="button" class="lnk" data-act="pause" data-j="7">Faire une pause de 7 jours</button> ·' : '') + ' ' + JIS + '</div>';
      }).join('') +
      fb.map(function (t) { return '<div class="alert fb">' + esc(t) + ' <button type="button" class="lnk" data-act="soldes">Mes bookmakers</button></div>'; }).join('');
  }

  /** Des paris attendent, et personne n'est connecté : rien ne se règlera. Le dire là où on les regarde (tableau de bord, historique). */
  function sansCompte(l) {
    if (!writable() || caps().account || !l.some(BK.Liens.avecCompte)) return '';
    return '<p class="hint avec-cpt">Tu n\'es pas connecté\u00a0: rien ne se règle tout seul. <button type="button" class="lnk" data-act="login">Connecte-toi</button> ou <button type="button" class="lnk" data-act="compte">crée un compte gratuit</button></p>';
  }

  /* ── Tableau de bord ──────────────────────────────────────────────────── */
  function affiche(e) { return e.a + ' – ' + e.b; }
  /** « Quel match ? » : les matchs possibles, en boutons (js/joueurs.js). plusieurs : des joueurs différents, chacun est nommé. */
  function quelMatch(b, x) {
    var id = esc(b.id), plusieurs = x.faute || x.choix.some(function (c) { return c.nom && c.nom !== x.choix[0].nom; });
    return '<span class="quel">' + x.choix.map(function (c) {
      return '<button type="button" class="chip-b" data-act="lier" data-id="' + id + '" data-i="' + x.i + '" data-m="' + esc(c.e.id) + '" data-n="' + esc(c.nom || '') + '">' + esc((plusieurs ? c.nom + ' : ' : '') + affiche(c.e) + ' · ' + BK.Form.when(c.e)) + '</button>';
    }).join('') + (x.juste === true ? '' : '<button type="button" class="chip-b" data-act="edit" data-id="' + id + '">Un autre</button>') + '</span>';
  }
  /** Le match d'un joueur, ou d'une équipe écrite seule : ce qu'on demande, ou ce qu'on attend. { msg, ic, question, completer } */
  function matchCherche(x) {
    if (x.choix) {
      return { question: true, ic: 'search', msg: x.faute ? 'On ne trouve pas ' + x.nom + '. C\'est lui ?' : x.sans ? x.nom + ' n\'est pas dans la feuille de match de ' + affiche(x.sans) + '. Quel match as-tu joué ?'
        : x.juste === true ? x.nom + ' venait de jouer quand tu as noté ce pari. C\'est ce match ? Sinon, rien à faire : on attend le suivant.'
        : x.juste ? x.nom + ' venait de jouer quand tu as noté ce pari. Quel match as-tu joué ?' : 'Quel match pour ' + x.nom + ' ?' };
    }
    if (x.absent) {
      return { ic: 'search', completer: true, msg: x.nom + ' n\'était dans aucun match du ' + U.fdate(x.absent) + (x.saisi ? ' : on regarde aussi les jours suivants.' : ' : vérifie la date, ou ajoute le match.') };
    }
    return x.jour > U.today() ? { ic: 'calendar', msg: U.fdate(x.jour) + ' · on trouvera le match de ' + x.nom + ' tout seul' }
      : { ic: 'search', msg: 'On cherche le match de ' + x.nom + ' : tu n\'as rien à faire' };
  }
  function pendingLine(b) {
    var sels = b.selections || [], now = Date.now(), msg = '', cls = '', ic = '';
    var review = sels.map(function (s) { return s.review; }).filter(Boolean)[0];
    var linked = sels.filter(function (s) { return s.mu; });
    var auto = !!caps().autoSettle;
    // Lignes à marché structuré : un score tapé (ou une réponse sur un joueur) règle tous les paris du match.
    var parScore = !BK.Score || BK.Score.attendScore(b);
    var btn = writable() && BK.Score && BK.Score.aRegler(b) ? ' <button class="lnk" data-act="score" data-id="' + esc(b.id) + '">Saisir le ' + (parScore ? 'score' : 'résultat') + '</button>' : '';
    var seul = !btn && BK.Liens.sansAdversaire(b);
    var quel = writable() && BK.Joueurs.etat(b, now), dit = quel && matchCherche(quel);
    var completer = writable() ? ' <button class="lnk" data-act="edit" data-id="' + esc(b.id) + '">Compléter</button>' : '';
    // Ce qui manque encore : le score, ou les aces qui arrivent un peu après lui.
    var serv = sels.filter(function (s) { return (!s.result || s.result === 'pending') && BK.Precis.service(s.mk); })[0];
    var attendu = serv ? BK.Precis.attenteService(serv.mk) : 'En attente du score final (mis à jour toutes les 3 h environ)';
    // Combiné dont tous les matchs sont réglés, mais avec une ligne remboursée : sans la cote des autres, le gain ne se calcule pas.
    var sansCote = b.betType !== 'systeme' && sels.length > 1 && sels.every(function (s) { return s.result && s.result !== 'pending'; });
    if (sansCote) {
      return '<div class="pline warn">' + ico('alert') + 'Tous les matchs sont joués, avec une ligne remboursée : mets la cote de chaque ligne et ton gain se calcule tout seul.' +
        (writable() ? ' <button class="lnk" data-act="edit" data-id="' + esc(b.id) + '">Mettre les cotes</button>' : '') + '</div>';
    }
    // Un combiné dont les matchs trouvés sont déjà réglés : on parle de la ligne qui reste.
    var reste = (btn || seul) && sels.some(function (s) { return !s.mu && (!s.result || s.result === 'pending'); });
    if (review) {
      var sx = sels.find(function (s) { return s.review; });
      var camps = BK.Settle.campsOf(sx), who = camps ? camps[review.winner === 'A' ? 0 : 1] : '';
      // « Score final : PSG 2-1 OM. », « Résultat : Jones gagne. », ou rien quand il n'est pas connu.
      var fin = review.score ? (/\d/.test(review.score) ? 'Score final : ' : 'Résultat : ') + review.score + '. ' : '', geste = 'règle-le d\'un geste (Gagné / Perdu).';
      var R = {
        ret: BK.Abandon.attente(review),
        data: 'Résultat incertain dans nos données (' + review.score + '). Vérifie avant de régler.',
        market: 'Résultat : ' + who + ' gagne ' + (review.winner === 'A' ? review.score : BK.Settle.scoreText(BK.Settle.swap(BK.Settle.parseScore(review.score)))) + '. Marché libre : règle-le toi-même.',
        manual: 'Score saisi : ' + review.score + '. Marché libre : règle-le d\'un geste (Gagné / Perdu).',
        joueur: fin + (review.dit ? review.dit + ' ' : '') + (sx ? M.question(sx.mk) : ''),
        libre: fin + 'Marché libre : ' + geste,
        prol: fin + (fin ? 'Il ne suffit pas à régler ton marché (prolongation, tirs au but possibles)' : 'Le score publié n\'est pas sûr') + ' : vérifie, puis règle-le d\'un geste.',
        // Ce que les résultats ne savent pas trancher (js/resultats.js).
        stats: fin + (sx && BK.Sports.ofSel(sx, b) === 'MMA' ? 'La fin du combat n\'a pas été publiée' : 'Le détail du match (mi-temps, corners, cartons…) n\'a pas été publié') + ' : ' + geste,
        qualif: fin + 'Le score du match ne dit pas qui s\'est qualifié : ' + geste,
        egal: fin + 'Match nul : selon ton bookmaker, « vainqueur du match » est perdu ou remboursé. Regarde ton ticket, puis ' + geste,
        // Aces, doubles fautes, breaks (js/settle.js).
        serv: sx && BK.Precis.service(sx.mk) ? fin + BK.Precis.sansService(sx.mk) + ' : ' + geste : '',
        autant: fin + 'Autant des deux côtés' + (review.serv ? ' (' + review.serv.join('-') + ')' : '') + ' : selon ton bookmaker, c\'est perdu ou remboursé. Regarde ton ticket, puis ' + geste,
        // Le match n'est plus dans les résultats, ou son résultat n'y est jamais arrivé.
        perdu: 'Ce match n\'est plus dans les résultats, sans doute parce qu\'il a été reporté. Quand tu connais la suite, ' + geste,
        muet: 'Le résultat de ce match n\'a pas été publié : ' + geste,
        // Un pari sur un joueur, noté sans son match : il n'était dans aucune feuille (js/joueurs.js).
        introuvable: 'On n\'a pas trouvé le match de ' + (sx && sx.mk && sx.mk.player || 'ce joueur') + '. Vérifie son nom, ou ajoute le match : le pari se règlera tout seul.',
        report: 'Match reporté : selon ton bookmaker, le pari est remboursé ou reste ouvert. Règle-le d\'un geste quand tu le sais.',
        // Plusieurs matchs à la fois (js/multi.js) : il en manque un, ou il y en a un de trop.
        multi: (review.dit || '') + ' Regarde ton ticket, puis ' + geste,
        arrete: 'Match arrêté avant la fin' + (review.score ? ' (' + review.score + ')' : '') + ' : chaque bookmaker a sa règle. Regarde la tienne, puis ' + geste,
        nul: 'Combat sans vainqueur : c\'est souvent remboursé. Vérifie chez ton bookmaker, puis règle-le d\'un geste.'
      };
      msg = R[review.reason] || 'À vérifier.'; cls = 'warn'; ic = 'alert';
      if (review.reason === 'introuvable') btn = completer;
    } else if (dit && dit.question) {
      msg = dit.msg; ic = dit.ic; btn = quelMatch(b, quel);
    } else if (BK.Multi.attente(b, now)) {
      msg = BK.Multi.attente(b, now);
      ic = /^En attente/.test(msg) ? 'refresh' : 'calendar';
    } else if (BK.Prog && sels.some(function (s) { return s.ev; }) && !linked.length && BK.Prog.attente(b, now)) {
      msg = BK.Prog.attente(b, now);
      ic = /^En attente/.test(msg) ? 'refresh' : 'calendar';
    } else if (linked.length && !(reste && linked.every(function (s) { return s.result && s.result !== 'pending'; }))) {
      var started = linked.filter(function (s) { return s.mu.start && s.mu.start <= now; });
      var tous = started.length === linked.length || linked.some(function (s) { return s.result && s.result !== 'pending'; });
      var structure = linked.every(function (s) { return M.valid(s.mk) && (!BK.Precis.service(s.mk) || BK.Finaux.detaille()); });
      if (auto && structure && (linked.length === sels.length || BK.Liens.possible(b))) { msg = tous ? attendu : BK.Form.when(linked[0].mu) + ' — réglé automatiquement après le match'; ic = tous ? 'refresh' : 'clock'; }
      else if (tous) { msg = 'Match commencé : règle-le dès qu\'il est fini'; ic = 'edit'; }
      else { msg = BK.Form.when(linked[0].mu); ic = 'clock'; }
    } else if (btn || seul || (serv && BK.Liens.possible(b))) {
      var jour = b.eventDate, plusTard = jour && jour > U.today(), bientot = !plusTard && !seul && BK.Liens.bientot(b);
      msg = bientot ? attendu : plusTard ? U.fdate(jour) + (BK.Liens.possible(b) ? ' · se règlera tout seul si son match est trouvé' : parScore ? ' · se règle avec le score' : ' · se règle d\'un geste après le match') : seul ? 'Il manque l\'adversaire pour retrouver le match' : 'Match joué ?';
      ic = bientot ? 'refresh' : plusTard ? 'calendar' : seul ? 'edit' : 'clock';
      if (seul && !plusTard) btn = completer;
    } else if (dit) {
      msg = dit.msg; ic = dit.ic;
      if (dit.completer) btn = completer;
    } else if (writable() && caps().account) {
      // Rien ne le règlera tout seul : le dire, plutôt que de laisser attendre.
      msg = sansMatch(b) ? 'Il manque le match : avec lui, le pari se règle tout seul' : 'Celui-ci ne se règle pas tout seul : touche Gagné ou Perdu à la fin'; ic = 'edit';
      if (sansMatch(b)) btn = completer;
    }
    msg = msg.charAt(0).toUpperCase() + msg.slice(1);   // « aujourd'hui 21:00 — … » en début de ligne
    return msg || btn ? '<div class="pline ' + cls + '">' + (msg && ic ? ico(ic) : '') + esc(msg) + btn + '</div>' : '';
  }

  /** Un marché que le site sait régler, noté ou importé sans dire quel match : avec lui, tout le pari se règlerait seul. */
  function sansMatch(b) {
    var avec = Object.assign({}, b, { selections: b.selections.map(function (s) { return s.event ? s : Object.assign({}, s, { event: 'A - B' }); }) });
    return b.selections.some(function (s) { return !s.event; }) && BK.Liens.possible(avec);
  }

  /** Régler d'un geste : Gagné, Perdu (en toutes lettres), Remboursé, Modifier. */
  function quick(b, noEdit) {
    if (!writable()) return '';
    var id = esc(b.id);
    return '<div class="quick">' +
      '<button type="button" class="q q-won" data-act="settle" data-id="' + id + '" data-st="won" title="Gagné">' + ico('check') + 'Gagné</button>' +
      '<button type="button" class="q q-lost" data-act="settle" data-id="' + id + '" data-st="lost" title="Perdu">' + ico('x') + 'Perdu</button>' +
      '<button type="button" class="q" data-act="settle" data-id="' + id + '" data-st="void" title="Remboursé" aria-label="Remboursé">' + ico('undo') + '</button>' +
      (noEdit ? '' : '<button type="button" class="q" data-act="edit" data-id="' + id + '" title="Modifier" aria-label="Modifier">' + ico('edit') + '</button>') + '</div>';
  }

  /** Nom de la bankroll d'un pari, dans la vue d'ensemble seulement. */
  function bkTag(b) {
    var St = BK.Store;
    if (!St.multi() || St.scope() !== '*') return '';
    var id = St.bkDe(b), x = St.bankrolls().find(function (k) { return k.id === id; });
    return x ? ' <span class="bkt">' + esc(x.nom) + '</span>' : '';
  }
  function nomBk(id) {
    var x = BK.Store.bankrolls().find(function (k) { return k.id === id; });
    return x ? x.nom : '';
  }

  /* ── Bankroll affichée (plusieurs bankrolls) ──────────────────────────── */
  function scopeBar(cache) {
    var z = $('bk-scope'); if (!z) return;
    var St = BK.Store;
    if (!St.multi() || cache) { z.hidden = true; z.innerHTML = ''; return; }
    var sc = St.scope();
    z.hidden = false;
    z.innerHTML = '<div class="scope" role="group" aria-label="Bankroll affichée">' +
      St.bankrolls().concat([{ id: '*', nom: 'Vue d\'ensemble' }]).map(function (b) {
        return '<button type="button" data-act="scope" data-bk="' + esc(b.id) + '" aria-pressed="' + (b.id === sc) + '">' + esc(b.nom) + '</button>';
      }).join('') + '</div>';
  }
  /** Vue d'ensemble : chaque bankroll et ses chiffres ; la toucher l'affiche. */
  function ensembleHTML() {
    var St = BK.Store;
    var rows = St.bankrolls().map(function (b) {
      var g = ST.global(St.vue(b.id));
      return '<button type="button" class="ens-l" data-act="scope" data-bk="' + esc(b.id) + '">' +
        '<span class="ens-n">' + esc(b.nom) + '<em>' + g.nSettled + ' réglé' + (g.nSettled > 1 ? 's' : '') + (g.nPending ? ' · ' + g.nPending + ' en cours' : '') + '</em></span>' +
        '<b class="mono">' + money(g.bankroll) + '</b>' +
        '<span class="mono ' + U.cls(g.profit) + '">' + smoney(g.profit) + '</span>' +
        '<span class="mono ' + (g.yield == null ? 'dim' : U.pcls(g.yield)) + '">' + (g.yield == null ? '—' : U.pct(g.yield)) + '</span></button>';
    }).join('');
    return '<div class="card ens"><div class="card-h"><h3>' + ico('layers') + 'Mes bankrolls</h3><span class="hint">touche une bankroll pour l\'afficher</span></div>' +
      '<div class="ens-t"><div class="ens-l ens-th"><span>Bankroll</span><span>Actuelle</span><span>Profit</span><span>Yield</span></div>' + rows + '</div></div>';
  }

  /** Un pari : drapeau ou sport, ce qui a été joué, cote et mise, résultat.
   *  En attente avec opts.quick : les boutons pour le régler, en dessous.
   *  opts.date : le jour du match devant l'affiche (hors de l'historique). */
  function betRow(b, opts) {
    var p = ST.betProfit(b), settled = ST.isSettled(b), q = !settled && !!(opts && opts.quick) && writable();
    // Toute la ligne ouvre la fiche du pari (js/fiche.js) ; au clavier, c'est son titre.
    return '<div class="brow' + (q ? ' pend' : '') + '" data-act="fiche" data-id="' + esc(b.id) + '">' +
      '<span class="flag" aria-hidden="true">' + flagOf(b) + '</span>' +
      '<div class="brow-main"><div class="brow-t"><button type="button" class="brow-o" data-act="fiche" data-id="' + esc(b.id) + '" aria-haspopup="dialog">' + esc(title(b)) + '</button>' + bkTag(b) +
      (b.tags || []).slice(0, 2).map(function (t) { return ' <span class="tagc">' + esc(t) + '</span>'; }).join('') +
      (b.autoSettled ? ' <span class="badge b-auto" title="Réglé automatiquement à partir du score final">Auto</span>' : '') +
      (b.prive ? ' <span class="cache" role="img" aria-label="Caché aux autres" title="Caché aux autres">' + ico('lock') + '</span>' : '') +
      '</div><div class="brow-s">' + esc((opts && opts.date ? U.fdate(ST.jourDe(b)) + ' · ' : '') + sub(b)) + '</div>' + (!settled ? pendingLine(b) : '') + '</div>' +
      '<div class="brow-n"><span class="mono">@' + U.odds(ST.oddsOf(b)) + '</span><span class="mono dim">' + money(U.num(b.stake), 2) + (b.isFreebet ? ' FB' : '') + '</span></div>' +
      '<div class="brow-r">' + (settled ? '<span class="mono ' + U.cls(p) + '">' + smoney(p) + '</span>' + badge(b.status) : (q ? quick(b, opts.noEdit) : badge('pending'))) + '</div>' +
      '</div>';
  }

  function nRegles(n) { return n + (n > 1 ? ' paris réglés' : ' pari réglé'); }
  function kpi(label, val, subtxt, cls) {
    return '<div class="kpi"><div class="kpi-l">' + esc(label) + '</div><div class="kpi-v ' + (cls || '') + '">' + val + '</div><div class="kpi-s">' + (subtxt || '') + '</div></div>';
  }
  function pctOrRaw(v, n, won) {
    if (n < ST.MIN_PCT) return n ? won + '/' + n : '—';
    return U.pct(v).replace('+', '');
  }

  /* Période de la courbe : 7 jours, 30 jours, 3 mois, 1 an, tout. Gardée d'une visite à l'autre. */
  var COURBE = [['7', '7 j', '7 derniers jours'], ['30', '30 j', '30 derniers jours'], ['90', '3 mois', '3 derniers mois'], ['365', '1 an', '12 derniers mois'], ['', 'Tout', 'Depuis le début']];
  var courbeP = (function () { try { return localStorage.getItem('bk_courbe') || ''; } catch (_) { return ''; } })();
  function setCourbe(v) {
    courbeP = COURBE.some(function (c) { return c[0] === v; }) ? v : '';
    try { if (courbeP) localStorage.setItem('bk_courbe', courbeP); else localStorage.removeItem('bk_courbe'); } catch (_) { /* pas gardée */ }
    dash();
    var b = document.querySelector('#v-dash [data-act=courbe][data-v="' + courbeP + '"]');
    if (b) b.focus({ preventScroll: true });
  }
  /** Les outils, à un geste de l'Accueil. */
  var RACCOURCIS = [['calcul', 'calc', 'Calculer', 'Calculateur de mise'], ['strats', 'flag', 'Stratégies', 'Mes stratégies'], ['noir', 'ban', 'Black list', 'Ma black list'],
    ['rapport', 'file', 'Rapport', 'Rapport du mois'], ['go', 'user', 'Profil', 'Mon profil de parieur']];
  function raccourcis() {
    return '<div class="raccs" role="group" aria-label="Outils">' + RACCOURCIS.filter(function (r) { return r[0] !== 'rapport' || BK.Rapport; }).map(function (r) {
      return '<button type="button" data-act="' + r[0] + '"' + (r[0] === 'go' ? ' data-view="ana" data-ana="profil"' : '') + ' aria-label="' + r[3] + '"><span>' + ico(r[1]) + '</span>' + r[2] + '</button>';
    }).join('') + '</div>';
  }

  function dash() {
    var z = $('v-dash'); if (!z) return;
    // Chiffres de la bankroll affichée ; garde-fous et soldes des sites sur tout.
    var St = BK.Store, S = St.vue(), g = ST.global(S), s = S.settings, multi = St.multi(), sc = St.scope();
    var gTous = multi ? ST.global(St.vue('*')) : g;
    var pending = S.bets.filter(function (b) { return b.status === 'pending'; })
      .sort(function (a, b) { return String(a.eventDate || '').localeCompare(String(b.eventDate || '')); });
    var recent = S.bets.filter(ST.isSettled).sort(function (a, b) { return ST.sortKey(b).localeCompare(ST.sortKey(a)); }).slice(0, 6);
    var mv = ST.split(S, 'muValue').find(function (x) { return x.key === 'Dans le sens de la value'; });
    var aSaisir = writable() && BK.Score ? BK.Score.joues(S.bets) : [];

    if (attendCompte()) { z.innerHTML = attente(); return; }
    if (!St.state.bets.length && writable()) {
      z.innerHTML = alerts(gTous) + '<div class="empty"><div class="empty-ico">' + ico(caps().mu ? 'tennis' : 'wallet') + '</div><h3>Aucun pari pour l\'instant</h3>' +
        '<p>' + (caps().mu ? 'Ajoute ton premier pari en deux touches depuis le programme tennis du jour (joueurs, tournoi et horaire pré-remplis), en une phrase, en photo de ton ticket, ou à la main, tous sports : football, basket, rugby, hockey, MMA…'
          : 'Ajoute ton premier pari en une phrase (« Sinner bat Ruud, 20\u00a0€ à 1,85 »), en photo de ton ticket ou à la main, tous sports.') + '</p>' +
        '<div class="empty-cta"><button class="btn btn-primary" data-act="go" data-view="add">' + ico('plus') + 'Ajouter un pari</button>' +
        '<button class="btn btn-ghost" data-act="demo">Voir un exemple</button></div>' +
        BK.Transfert.porteHTML() + '</div>' +
        // Un visiteur : ce que l'outil lui apprendra. (Un abonné le sait déjà.)
        (caps().acces ? '' : BK.Vitrine.apprend() + BK.Vitrine.matchup()) + raccourcis();
      // Soldes notés avant le premier pari : la carte reste là (pas l'invitation).
      if (BK.Soldes && St.vraisMvts(St.state.mvts).length) z.insertAdjacentHTML('beforeend', BK.Soldes.carte(St.vue('*')));
      return;
    }

    var bkCls = g.profit > 0.004 ? 'pos' : g.profit < -0.004 ? 'neg' : '';
    var showMu = !!(mv || g.nAuto || caps().premium);
    var st = g.streaks, sGagne = function (n) { return n + ' gagné' + (n > 1 ? 's' : ''); }, sPerdu = function (n) { return n + ' perdu' + (n > 1 ? 's' : ''); };
    // L'essentiel d'abord ; le reste replié sous « Plus de chiffres ».
    var k = [
      kpi('Yield', g.yield == null ? '—' : U.pct(g.yield), 'sur ' + money(g.staked, 0) + ' misés', U.pcls(g.yield)),
      kpi('Réussite', g.nDecided < ST.MIN_PCT ? (g.nDecided ? g.nWon + '/' + g.nDecided : '—') : U.fr(g.winrate, 1) + ' %', g.nWon + ' gagné' + (g.nWon > 1 ? 's' : '') + ' sur ' + g.nDecided, ''),
      kpi('Cote moyenne', g.avgOdds ? U.odds(g.avgOdds) : '—', nRegles(g.nSettled), ''),
      kpi('Série en cours', st.type ? (st.type === 'W' ? sGagne : sPerdu)(st.current) : '—', st.type === 'L' ? 'pire série : ' + st.bestLoss : 'meilleure série : ' + st.bestWin, st.type === 'W' ? 'pos' : st.type === 'L' ? 'neg' : '')
    ];
    var plus = [
      kpi('Drawdown max', g.maxDD.value > 0 ? '−' + money(g.maxDD.value, 0) : '—', g.maxDD.value > 0 ? '−' + U.fr(g.maxDD.pct, 1) + ' % depuis le plus haut' : 'aucune baisse', g.maxDD.value > 0 ? 'neg' : ''),
      kpi('CLV', g.clvN >= ST.MIN_PCT ? U.pct(g.clvAvg) : '—', g.clvN ? 'clôture battue ' + (g.clvN >= ST.MIN_PCT ? U.fr(g.clvBeat, 0) + ' %' : g.clvN + ' pari(s)') : 'cote obtenue vs clôture', g.clvN >= ST.MIN_PCT ? U.pcls(g.clvAvg) : '')
    ];
    if (showMu) {
      plus.push(kpi('Value MatchUp suivie', mv ? (mv.brut ? mv.won + '/' + mv.decided : U.pct(mv.yield)) : '—', mv ? mv.n + ' pari' + (mv.n > 1 ? 's' : '') + (mv.brut ? '' : ' · yield') : 'paris dans le sens d\'un signal', mv && !mv.brut ? U.pcls(mv.yield) : ''));
      plus.push(kpi('Réglés tout seuls', String(g.nAuto), 'après le match', ''));
    } else {
      plus.push(kpi('Profit factor', g.profitFactor == null ? '—' : g.profitFactor === Infinity ? '∞' : U.fr(g.profitFactor, 2), 'gains ÷ pertes', ''));
      plus.push(kpi('Mise moyenne', g.nSettled ? money(g.avgStake) : '—', g.avgStakePct != null ? U.fr(g.avgStakePct, 2) + ' % de ta bankroll' : '', ''));
    }
    plus.push(kpi('Plus forte montée', g.maxUp.value > 0 ? '+' + money(g.maxUp.value, 0) : '—', g.maxUp.value > 0 ? (g.maxUp.pct > 0 ? '+' + U.fr(g.maxUp.pct, 1) + ' % depuis le plus bas' : 'depuis le plus bas') : 'aucune hausse', g.maxUp.value > 0 ? 'pos' : ''));
    if (g.units != null) plus.push(kpi('En unités', (g.units > 0 ? '+' : g.units < 0 ? '−' : '') + U.fr(Math.abs(g.units), 1) + ' u', '1 u = ' + money(ST.unite(S)) + (s.unitMode !== 'fixe' ? ' (' + U.fr(s.unitPct, s.unitPct % 1 ? 1 : 0) + NB + '% de ta bankroll' + (s.unitMode === 'depart' ? ' de départ' : '') + ')' : ''), U.pcls(g.units, 1)));
    var tout = g.curve, courbe = tout.length >= 2, partage = !!BK.Bilan && g.nSettled >= ST.MIN_PCT;
    var cp = COURBE.filter(function (c) { return c[0] === courbeP; })[0], per = ST.courbeDepuis(tout, courbeP ? +courbeP : null), pts = per.pts;
    z.innerHTML = alerts(gTous) + (BK.PWA && writable() ? BK.PWA.rappel(St.state.bets.length) : '') + (BK.Rapport ? BK.Rapport.rappel(S) : '') +
      // Ordre du texte : nom, montant, « Départ … » (lu tel quel par les lecteurs d'écran) ; le bouton Partager, placé en haut à droite, vient en dernier.
      '<section class="hero' + (partage ? ' sh' : '') + '" aria-label="Ta bankroll">' +
      '<div class="hero-main"><div class="hero-t"><div class="hero-l">' + (!multi ? 'Bankroll actuelle' : sc === '*' ? 'Toutes tes bankrolls' : 'Bankroll · ' + esc(nomBk(sc))) + '</div>' + (BK.Partage ? BK.Partage.etiquette(sc) : '') + '</div>' +
      '<div class="hero-v ' + bkCls + '">' + money(g.bankroll) + '</div>' +
      '<div class="hero-s"><span>' + (sansDepart() && plusTard() && writable() ? '<button type="button" class="lnk" data-act="go" data-view="set">Indique ta bankroll de départ</button>' : 'Départ ' + money(g.initial, 0)) + (Math.abs(g.flux) >= 0.005 ? ' · ' + (g.flux > 0 ? 'apports' : 'retraits') + ' ' + smoney(g.flux, 0) : '') + '</span>' +
      '<span class="hero-d ' + U.cls(g.profit) + '">' + ico(g.profit < -0.004 ? 'trend-down' : 'trend') + smoney(g.profit) + (g.growth != null ? ' · ' + U.pct(g.growth) : '') + '</span></div></div>' +
      (courbe ? '<div class="hero-p"><div class="hero-pc" role="group" aria-label="Période de la courbe">' + COURBE.map(function (c) {
        return '<button type="button" data-act="courbe" data-v="' + c[0] + '" aria-pressed="' + (c === cp) + '" aria-label="' + c[2] + '">' + c[1] + '</button>';
      }).join('') + '</div>' + (courbeP ? '<span><b class="mono ' + U.cls(per.gain) + '">' + smoney(per.gain) + '</b> · ' + per.n + ' pari' + (per.n > 1 ? 's' : '') + '</span>' : '') + '</div>' +
        '<div class="hero-chart">' + (pts.length >= 2 ? '<canvas id="ch-bk" role="img" aria-label="Évolution de la bankroll, ' + esc(cp[2].toLowerCase()) + ', ' + esc(nRegles(per.n)) + '"></canvas>'
          : '<p class="hero-vide">Aucun pari réglé sur les ' + esc(cp[2].toLowerCase()) + '.</p>') + '</div>' : '') +
      '<div class="hero-side"><div><span>Ce mois-ci</span><b class="' + U.cls(g.monthProfit) + '">' + smoney(g.monthProfit) + '</b></div>' +
      '<div><span>En jeu</span><b>' + money(g.exposure) + '</b><em>' + g.nPending + ' pari' + (g.nPending > 1 ? 's' : '') + '</em></div>' +
      '<div><span>Gain potentiel</span><b class="pos">+' + money(g.potential) + '</b></div></div>' +
      (partage ? '<button type="button" class="hero-share" data-act="bilan" aria-label="Partager mon bilan">' + ico('share') + '<span>Partager</span></button>' : '') +
      '</section>' +
      raccourcis() + (multi && sc === '*' ? ensembleHTML() : '') +
      '<div class="kpis">' + k.join('') + '</div>' +
      '<details class="kpis-more"' + (kpisOuverts ? ' open' : '') + '><summary>Plus de chiffres' + ico('chev') + '</summary><div class="kpis">' + plus.join('') + '</div></details>' +
      '<div class="cols2">' +
      '<div class="card"><div class="card-h"><h3>' + ico('clock') + 'En attente' + (pending.length ? ' <span class="cnt">' + pending.length + '</span>' : '') + '</h3>' +
      '<span class="hint">' + (pending.length ? money(g.exposure) + ' engagés' : '') + '</span></div>' +
      sansCompte(pending) +
      (aSaisir.length >= 2 ? '<button class="btn btn-sm btn-ghost sc-all" data-act="score">' + ico('zap') + BK.Score.titre(aSaisir) + ' · ' + aSaisir.length + ' matchs joués</button>' : '') +
      (pending.length ? pending.slice(0, 12).map(function (b) { return betRow(b, { quick: true }); }).join('') +
        (pending.length > 12 ? '<button class="lnk" data-act="go" data-view="hist" data-htab="cours">Voir les ' + pending.length + ' paris en attente →</button>' : '')
        : '<div class="emptyline">Aucun pari en cours. <button type="button" class="lnk" data-act="go" data-view="add">Ajouter un pari →</button></div>') + '</div>' +
      '<div class="card"><div class="card-h"><h3>' + ico('history') + 'Derniers résultats</h3><button class="lnk" data-act="go" data-view="hist" data-htab="fini">Historique →</button></div>' +
      (recent.length ? recent.map(function (b) { return betRow(b); }).join('') : '<div class="emptyline">Pas encore de pari réglé.</div>') + '</div>' +
      '</div>' +
      // Les sites gardent l'argent de toutes les bankrolls : leur carte va avec le total.
      (BK.Soldes && (!multi || sc === '*') ? BK.Soldes.carte(St.vue('*')) : '');
    var det = z.querySelector('.kpis-more');
    if (det) det.addEventListener('toggle', function () { kpisOuverts = det.open; });

    if (!courbe || pts.length < 2) { chart('ch-bk', null); return; }
    var monte = pts[pts.length - 1].value >= pts[0].value, couleur = monte ? '#4ade80' : '#f87171';
    chart('ch-bk', {
      type: 'line',
      data: { labels: pts.map(function (p) { return p.date ? U.fdate(p.date) : 'Départ'; }),
        datasets: [{ data: pts.map(function (p) { return p.value; }), borderColor: couleur, borderWidth: 2,
          pointRadius: pts.map(function (p) { return p.mvt ? 4.5 : 0; }),
          pointHoverRadius: pts.map(function (p) { return p.mvt ? 6 : 5; }),
          pointHitRadius: 12,
          pointStyle: pts.map(function (p) { return p.mvt ? 'rectRot' : 'circle'; }),
          pointBackgroundColor: pts.map(function (p) { return p.mvt ? '#fbbf24' : couleur; }),
          pointBorderColor: pts.map(function (p) { return p.mvt ? '#fbbf24' : '#07070a'; }), pointHoverBorderWidth: 2, fill: true, tension: .3,
          backgroundColor: function (c) {
            var gr = c.chart.ctx.createLinearGradient(0, 0, 0, c.chart.height || 200);
            gr.addColorStop(0, monte ? 'rgba(74,222,128,.22)' : 'rgba(248,113,113,.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); return gr;
          } }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' },
        layout: { padding: { top: 6, right: 2 } },
        plugins: { legend: { display: false }, tooltip: { callbacks: {
          title: function (it) { var p = pts[it[0].dataIndex]; return p.bet ? title(p.bet) + ' — ' + U.fdate(p.date) : p.mvt ? BK.Soldes.libelle(p.mvt) + ' — ' + U.fdate(p.date) : 'Bankroll de départ'; },
          label: function (it) { var p = pts[it.dataIndex]; return money(it.parsed.y) + (p.bet ? ' (' + smoney(ST.betProfit(p.bet)) + ')' : p.mvt ? ' (' + smoney(p.flux) + ')' : ''); } } } },
        // Abscisse : le début et la fin seulement (le détail est au survol).
        scales: { x: { grid: { display: false }, border: { display: false }, ticks: { autoSkip: false, maxRotation: 0, align: 'inner',
            callback: function (v, i, t) { return i === 0 || i === t.length - 1 ? this.getLabelForValue(v) : ''; } } },
          y: { position: 'right', grid: GRID, border: { display: false }, ticks: { maxTicksLimit: 4, padding: 8, callback: function (v) { return money(v, 0); } } } } }
    });
  }
  var kpisOuverts = false;

  /* ── Historique ───────────────────────────────────────────────────────── */
  // fav : les paris simples d'un nom, venus du détail de « Tes préférés » ({sport, axe, k, nom}).
  // period : une période de BK.Stats.bornes ('j30', 'm:2026-12'…), ou 'du' : de H.de à H.a. tri : '' = par date.
  var H = { q: '', status: '', sport: '', comp: '', tag: '', book: '', circuit: '', period: '', de: '', a: '', auto: '', tri: '', fav: null, limit: 30, tab: null };
  var FILTRES = ['q', 'sport', 'comp', 'tag', 'book', 'circuit'], FILTRES_FINI = ['status', 'period', 'auto'];
  var dernier = [];   // les paris affichés, dans l'ordre : ce que « Exporter » enregistre
  /** Les choix d'une période, les mêmes partout (Historique, Analyse). */
  function optPeriodes(val, dates) {
    var auj = U.today(), y = +auj.slice(0, 4), m = +auj.slice(5, 7), av = m === 1 ? [y - 1, 12] : [y, m - 1];
    function ym(a, b) { return a + '-' + (b < 10 ? '0' : '') + b; }
    var l = [['', 'Toute la période'], ['j7', '7 derniers jours'], ['j30', '30 derniers jours'], ['j90', '3 derniers mois'], ['j365', '12 derniers mois'],
      ['m:' + ym(y, m), 'Ce mois-ci (' + MOIS_L[m - 1] + ')'], ['m:' + ym(av[0], av[1]), 'Le mois dernier (' + MOIS_L[av[1] - 1] + ')'], ['an:' + y, 'Cette année (' + y + ')'], ['an:' + (y - 1), 'L\'année dernière (' + (y - 1) + ')']];
    if (dates) l.push(['du', 'Choisir les dates…']);
    if (val && !l.some(function (x) { return x[0] === val; })) l.push([val, 'Autre période']);
    return l.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === val ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('');
  }
  /** La période choisie dans l'historique, dates à la main comprises. */
  function hPeriode() { return H.period === 'du' ? (H.de || H.a ? 'du:' + H.de + ':' + H.a : '') : H.period; }
  var TRIS = [['', 'Plus récents'], ['ancien', 'Plus anciens'], ['gain', 'Plus gros gains'], ['perte', 'Plus grosses pertes'], ['mise', 'Plus grosses mises'], ['cote', 'Plus grosses cotes']];

  // Sous-onglets de l'Historique : les paris en cours (le prochain match
  // d'abord, avec de quoi les régler) et les terminés (le plus récent d'abord).
  var HNAV = [['cours', 'En cours'], ['fini', 'Terminés']];
  var HLIM = 30;
  /** Un filtre de l'historique est-il posé (en cours : recherche, sport, bookmaker, circuit, nom) ? */
  function hFiltre(tab) {
    return !!(H.fav || FILTRES.concat(tab === 'fini' ? FILTRES_FINI : []).some(function (k) { return k === 'period' ? hPeriode() : H[k]; }));
  }
  function hVide() {
    FILTRES.concat(FILTRES_FINI).forEach(function (k) { H[k] = ''; });
    H.de = ''; H.a = ''; H.fav = null; H.limit = HLIM;
  }
  function histReset() { hVide(); hist(); }
  /** Depuis le détail d'un préféré : ses paris terminés, exactement ceux qui y sont comptés. */
  function histFav(k) {
    var g = ST.favDetail(vueAna(), FD.sport, FD.axe, k);
    if (!g) return;
    hVide();
    H.sport = FD.sport; H.tab = 'fini'; H.period = AF.periode; H.tag = AF.tag;
    H.fav = { sport: FD.sport, axe: FD.axe, k: k, nom: g.key };
  }
  /** Depuis une stratégie ou une étiquette : tous ses paris (terminés s'il y en a). */
  function histTag(t) {
    var k = BK.Store.cleTag(t);
    hVide();
    H.tag = t;
    H.tab = BK.Store.vue().bets.some(function (b) { return ST.isSettled(b) && (b.tags || []).some(function (x) { return BK.Store.cleTag(x) === k; }); }) ? 'fini' : 'cours';
  }
  /** Les paris affichés, dans un fichier. */
  function histExport() { BK.App.exportCSV(dernier, hFiltre(H.tab || 'fini')); }
  /** Le nom retiré, le reste du filtre (son sport) reste. */
  function histSansFav() { H.fav = null; H.limit = HLIM; hist(); }
  function setHistTab(v) {
    if (!HNAV.some(function (t) { return t[0] === v; })) return;
    H.tab = v; H.limit = HLIM;
    hist();
  }
  function hist() {
    var z = $('v-hist'); if (!z) return;
    var S = BK.Store.vue();
    if (attendCompte()) { z.innerHTML = attente(); return; }
    if (!S.bets.length) {
      z.innerHTML = '<div class="empty"><div class="empty-ico">' + ico('history') + '</div><h3>Ton historique est vide</h3>' +
        '<p>Chaque pari ajouté arrive ici : dans « En cours » jusqu\'au résultat, puis dans « Terminés ».</p>' +
        (writable() ? '<div class="empty-cta"><button type="button" class="btn btn-primary" data-act="go" data-view="add">' + ico('plus') + 'Ajouter un pari</button></div>' + BK.Transfert.porteHTML() : '') + '</div>';
      return;
    }
    var books = Array.from(new Set(S.bets.map(function (b) { return b.bookmaker; }).filter(Boolean))).sort();
    if (!$('hist-pane')) {
      z.innerHTML = '<div class="anav" role="tablist" aria-label="Historique">' + HNAV.map(function (t) {
        return '<button type="button" role="tab" id="hnav-' + t[0] + '" data-act="hnav" data-v="' + t[0] + '" aria-controls="hist-pane">' +
          '<span>' + t[1] + '</span><span class="cnt" data-n="' + t[0] + '"></span></button>';
      }).join('') + '</div>' +
        '<div id="hist-pane" role="tabpanel"><div class="filters" role="search">' +
        '<input class="fin" type="search" data-h="q" placeholder="Équipe, joueur, compétition…" aria-label="Rechercher dans tes paris" enterkeyhint="search" autocomplete="off" value="' + esc(H.q) + '">' +
        '<div class="fsels">' +
        '<select class="fsel" data-h="status" aria-label="Résultat"><option value="">Tous les résultats</option>' + Object.keys(U.STATUS).filter(function (k) { return k !== 'pending'; }).map(function (k) { return '<option value="' + k + '">' + esc(U.STATUS[k][0]) + '</option>'; }).join('') + '</select>' +
        '<select class="fsel" data-h="period" aria-label="Période">' + optPeriodes(H.period, true) + '</select>' +
        '<select class="fsel" data-h="sport" aria-label="Sport"><option value="">Tous les sports</option></select>' +
        '<select class="fsel" data-h="comp" aria-label="Compétition"></select>' +
        '<select class="fsel" data-h="tag" aria-label="Stratégie"></select>' +
        '<select class="fsel" data-h="book" aria-label="Bookmaker"><option value="">Tous les bookmakers</option></select>' +
        '<select class="fsel" data-h="circuit" aria-label="Circuit"><option value="">Tous les circuits</option><option value="ATP">ATP</option><option value="CH">Challenger</option><option value="WTA">WTA</option><option value="ITF">ITF</option><option value="none">Hors MatchUp</option></select>' +
        '<select class="fsel" data-h="auto" aria-label="Règlement"><option value="">Tous les règlements</option><option value="1">Réglés tout seuls</option><option value="0">Réglés à la main</option></select>' +
        '</div><div class="hdates hide" data-z="hdates"><label>Du <input type="date" data-h="de" value="' + esc(H.de) + '"></label><label>au <input type="date" data-h="a" value="' + esc(H.a) + '"></label></div></div>' +
        '<div class="hfav" data-z="hfav"></div><div class="hist-l"><div class="hist-count" data-z="count"></div>' +
        '<div class="hist-r"><button type="button" class="lnk hide" data-act="transfert" title="Reprendre des paris d\'une autre appli ou d\'un tableur">Importer</button><button type="button" class="lnk hide" data-act="hexport" title="Enregistrer ces paris dans un fichier (Excel, CSV)">Exporter</button>' +
        '<label class="htri"><span>Trier</span><select data-h="tri" aria-label="Trier les paris"></select></label></div></div><div data-z="list"></div></div>';
    }
    // Un statut « en attente » d'avant les sous-onglets : c'est l'onglet En cours.
    if (H.status === 'pending') { H.status = ''; H.tab = 'cours'; }
    // Un autre sport choisi dans la liste : le nom (d'une équipe, d'un tournoi…) n'a plus de sens.
    if (H.fav && H.sport && H.sport !== H.fav.sport) H.fav = null;
    var nCours = S.bets.filter(function (b) { return b.status === 'pending'; }).length;
    // Sans choix de ta part : En cours s'il y a des paris à suivre, sinon Terminés.
    var tab = H.tab || (nCours ? 'cours' : 'fini');
    z.querySelectorAll('[data-act=hnav]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.v === tab)); });
    $('hist-pane').setAttribute('aria-labelledby', 'hnav-' + tab);

    var fin = z.querySelector('[data-h=q]');
    if (fin.value !== H.q) fin.value = H.q;
    var bs = z.querySelector('[data-h=book]');
    if (H.book && books.indexOf(H.book) === -1) books.push(H.book);
    bs.innerHTML = '<option value="">Tous les bookmakers</option>' + books.map(function (b) { return '<option' + (H.book === b ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('');
    // Sports présents (un combiné compte pour chacun de ses sports).
    var SPx = BK.Sports, sports = [];
    S.bets.forEach(function (b) { (b.selections || []).forEach(function (x) { var sp = SPx.ofSel(x, b); if (sports.indexOf(sp) === -1) sports.push(sp); }); });
    sports.sort(function (a, b) { return SPx.LIST.indexOf(a) - SPx.LIST.indexOf(b); });
    if (H.sport && sports.indexOf(H.sport) === -1) sports.push(H.sport);
    z.querySelector('[data-h=sport]').innerHTML = '<option value="">Tous les sports</option>' + sports.map(function (sp) {
      return '<option value="' + esc(sp) + '"' + (H.sport === sp ? ' selected' : '') + '>' + SPx.icon(sp) + ' ' + esc(sp) + '</option>';
    }).join('');
    // Compétitions du sport choisi (toutes, sinon), la plus jouée d'abord ; et tes stratégies.
    var nComp = {};
    S.bets.forEach(function (b) { var c = ST.compDe(b); if (c && (!H.sport || ST.sportsDe(b).indexOf(H.sport) !== -1)) nComp[c] = (nComp[c] || 0) + 1; });
    var comps = Object.keys(nComp).sort(function (a, b) { return nComp[b] - nComp[a] || a.localeCompare(b); }).slice(0, 150);
    if (H.comp && comps.indexOf(H.comp) === -1) comps.push(H.comp);
    var cs = z.querySelector('[data-h=comp]');
    cs.innerHTML = '<option value="">Toutes les compétitions</option>' + comps.map(function (c) { return '<option' + (H.comp === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    cs.classList.toggle('hide', comps.length < 2 && !H.comp);
    z.querySelector('[data-h=tag]').innerHTML = optTags(S, H.tag);
    z.querySelector('[data-h=tag]').classList.toggle('hide', !H.tag && !S.bets.some(function (b) { return (b.tags || []).length; }));
    // Circuits du tennis MatchUp : seulement s'il y a des paris reliés au programme.
    var avecMu = S.bets.some(function (b) { return (b.selections || []).some(function (x) { return x.mu; }); });
    z.querySelector('[data-h=circuit]').classList.toggle('hide', !avecMu && !H.circuit);
    // Résultat, période et règlement n'ont de sens que pour les paris terminés.
    ['status', 'period', 'auto'].forEach(function (k) { z.querySelector('[data-h=' + k + ']').classList.toggle('hide', tab !== 'fini'); });
    // Une période venue d'ailleurs (Analyse) peut ne pas être dans la liste : elle y entre.
    z.querySelector('[data-h=period]').innerHTML = optPeriodes(H.period, true);
    ['status', 'circuit', 'period', 'auto', 'tri', 'de', 'a'].forEach(function (k) { var x = z.querySelector('[data-h=' + k + ']'); if (x && x.value !== H[k]) x.value = H[k]; });
    z.querySelector('[data-z=hdates]').classList.toggle('hide', tab !== 'fini' || H.period !== 'du');
    // Un filtre posé se voit, même quand la rangée défile de côté.
    z.querySelectorAll('.fsel').forEach(function (x) { x.classList.toggle('on', !!x.value); });

    z.querySelector('[data-z=hfav]').innerHTML = H.fav ? '<button type="button" class="chip-b" aria-pressed="true" data-act="hfavx" title="Retirer ce filtre">' +
      '<span>' + BK.Sports.icon(H.fav.sport) + ' ' + esc(H.fav.nom) + '</span>' + ico('x') + '</button>' +
      '<button type="button" class="lnk" data-act="fdet" data-sport="' + esc(H.fav.sport) + '" data-axe="' + H.fav.axe + '" data-k="' + esc(H.fav.k) + '">Voir l\'analyse</button>' : '';

    var q = U.normName(H.q), per = ST.bornes(hPeriode()), sien = H.fav && ST.favFiltre(S, H.fav.sport, H.fav.axe, H.fav.k);
    function commun(b) {
      if (sien && !sien(b)) return false;
      if (H.book && b.bookmaker !== H.book) return false;
      if ((H.comp || H.tag) && !ST.passe(b, { comp: H.comp, tag: H.tag })) return false;
      if (H.sport && !(b.selections || []).some(function (x) { return SPx.ofSel(x, b) === H.sport; })) return false;
      if (H.circuit) {
        var mu = (b.selections || [])[0] && b.selections[0].mu;
        if (H.circuit === 'none' ? mu : (!mu || mu.circuit !== H.circuit)) return false;
      }
      if (q) {
        var hay = U.normName([b.bookmaker, b.competition, b.sport, b.notes, b.tipster].concat(b.tags || [], (b.selections || []).map(function (s) { return [s.event, s.pick, s.market, s.comp, s.sport, s.mu && s.mu.tournament].join(' '); })).join(' '));
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }
    function termine(b) {
      if (H.status && b.status !== H.status) return false;
      if (H.auto === '1' && !b.autoSettled) return false;
      if (H.auto === '0' && b.autoSettled) return false;
      var d = jourDe(b);
      return !((per.de && !(d >= per.de)) || (per.a && !(d <= per.a)));
    }
    var jourDe = function (b) { return String(b.eventDate || b.betDate || '').slice(0, 10); };
    // Heure du premier match d'un pari (programme MatchUp ou tous sports), pour l'ordre du jour.
    var heure = function (b) {
      var t = (b.selections || []).map(function (s) { return +(s.mu && s.mu.start || s.ev && s.ev.start) || 0; }).filter(Boolean);
      return t.length ? Math.min.apply(null, t) : Infinity;
    };
    var cours = S.bets.filter(function (b) { return b.status === 'pending' && commun(b); }).sort(function (a, b) {
      return (jourDe(a) || '9999').localeCompare(jourDe(b) || '9999') || heure(a) - heure(b) || String(a.createdAt).localeCompare(String(b.createdAt));
    });
    var finis = S.bets.filter(function (b) { return ST.isSettled(b) && commun(b) && termine(b); }).sort(ST.recents);
    z.querySelector('[data-n=cours]').textContent = cours.length;
    z.querySelector('[data-n=fini]').textContent = finis.length;
    var list = tab === 'cours' ? cours : finis, filtre = hFiltre(tab);
    // En cours : « plus récents » veut dire le prochain match d'abord (ordre d'au-dessus).
    var possible = function (b) { return (U.num(b.stake) || 0) * ((U.num(b.totalOdds) || 1) - 1); }, gain = tab === 'cours' ? possible : ST.betProfit;
    if (H.tri === 'perte' && tab === 'cours') H.tri = '';
    if (H.tri === 'ancien') list = list.slice().reverse();
    else if (H.tri) {
      var clef = { gain: gain, perte: function (b) { return -gain(b); }, mise: ST.realStake, cote: ST.oddsOf }[H.tri] || gain;
      list = list.slice().sort(function (a, b) { return clef(b) - clef(a); });
    }
    dernier = list;
    z.querySelector('.htri').classList.toggle('hide', list.length < 2 && !H.tri);
    z.querySelector('[data-act=hexport]').classList.toggle('hide', tab === 'cours' || !list.length);
    z.querySelector('[data-act=transfert]').classList.toggle('hide', tab === 'cours' || !writable());
    // Refait à chaque changement d'onglet : l'iPhone ignore « hidden » sur une option.
    var tri = z.querySelector('.htri select');
    if (tri.dataset.tab !== tab) {
      tri.dataset.tab = tab;
      tri.innerHTML = TRIS.filter(function (t) { return tab !== 'cours' || t[0] !== 'perte'; }).map(function (t) {
        return '<option value="' + t[0] + '">' + (tab === 'cours' && { '': 'Prochains matchs', ancien: 'Matchs les plus loin', gain: 'Gain possible' }[t[0]] || t[1]) + '</option>';
      }).join('');
    }
    if (tri.value !== H.tri) tri.value = H.tri;
    var effacer = filtre ? ' <button type="button" class="lnk" data-act="hreset">Effacer les filtres</button>' : '';
    var nPari = list.length + ' pari' + (list.length > 1 ? 's' : '') + (H.fav ? ' simple' + (list.length > 1 ? 's' : '') : '');
    if (tab === 'cours') {
      var engage = list.reduce(function (a, b) { return a + ST.realStake(b); }, 0);
      var pot = list.reduce(function (a, b) { return a + (U.num(b.stake) || 0) * ((U.num(b.totalOdds) || 1) - 1); }, 0);
      z.querySelector('[data-z=count]').innerHTML = nPari + ' en cours' +
        (list.length ? ' · ' + money(engage) + ' engagé' + (engage >= 2 ? 's' : '') + ' · gain potentiel <span class="pos">+' + money(pot) + '</span>' : '') + effacer;
    } else {
      var prof = list.reduce(function (a, b) { return a + ST.betProfit(b); }, 0);
      var mises = list.reduce(function (a, b) { return a + ST.realStake(b); }, 0);
      z.querySelector('[data-z=count]').innerHTML = nPari + (list.length ? ' · <span class="' + U.cls(prof) + '">' + smoney(prof) + '</span>' +
        (filtre && list.length >= ST.MIN_PCT && mises > 0 ? ' · yield <span class="' + U.pcls(prof / mises * 100) + '">' + U.pct(prof / mises * 100) + '</span>' : '') : '') + effacer;
    }
    // Groupés par jour (du match) ; pour les terminés, le résultat du jour en face, comme un relevé de compte.
    // Trié par gain, mise ou cote : une seule liste, la date passe sur la ligne du pari.
    var w = writable(), jours = [], parJour = !H.tri || H.tri === 'ancien';
    list.slice(0, H.limit).forEach(function (b) {
      var d = parJour ? jourDe(b) : '', j = jours[jours.length - 1];
      if (!j || j.d !== d) jours.push(j = { d: d, paris: [] });
      j.paris.push(b);
    });
    var vide = tab === 'cours'
      ? (filtre ? 'Aucun pari en cours ne correspond à ces filtres.' + effacer
        : 'Aucun pari en cours : tout est réglé. ' + (finis.length ? '<button type="button" class="lnk" data-act="hnav" data-v="fini">Voir les terminés →</button>' : w ? '<button type="button" class="lnk" data-act="go" data-view="add">Ajouter un pari →</button>' : ''))
      : (filtre ? 'Aucun pari terminé ne correspond à ces filtres.' + effacer : 'Pas encore de pari terminé : un pari arrive ici dès qu\'il est réglé.');
    z.querySelector('[data-z=list]').innerHTML = list.length
      ? (tab === 'cours' ? sansCompte(list) : '') + jours.map(function (j) {
        var regles = j.paris.filter(ST.isSettled), p = regles.reduce(function (a, b) { return a + ST.betProfit(b); }, 0);
        return (parJour ? '<div class="hday"><span>' + esc(jourTitre(j.d)) + '</span>' + (regles.length ? '<b class="' + U.cls(p) + '">' + smoney(p) + '</b>' : '') + '</div>' : '') +
          '<div class="hgrp">' + j.paris.map(function (b) {
            return '<div class="hrow">' + betRow(b, { quick: b.status === 'pending', noEdit: true, date: !parJour }) +
              '<div class="hrow-f"><span>' + esc(b.bookmaker || 'Bookmaker non précisé') + (b.isLive ? ' · live' : '') + '</span>' +
              (w ? '<span class="hrow-a"><button type="button" class="q" data-act="edit" data-id="' + esc(b.id) + '" title="Modifier" aria-label="Modifier">' + ico('edit') + '</button>' +
                '<button type="button" class="q" data-act="del" data-id="' + esc(b.id) + '" title="Supprimer" aria-label="Supprimer">' + ico('trash') + '</button></span>' : '') + '</div></div>';
          }).join('') + '</div>';
      }).join('') + (list.length > H.limit ? '<button class="btn btn-ghost btn-sm more-btn" data-act="more">Afficher plus (' + (list.length - H.limit) + ')</button>' : '')
      : '<div class="emptyline">' + vide + '</div>';
  }
  var JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  /** « Aujourd'hui », « Hier », « Demain », sinon « sam. 12 déc. » (et l'année si ce n'est pas la même). */
  function jourTitre(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return 'Sans date';
    var t = U.today(), n = U.dayDiff(t, d);
    if (n === 0) return 'Aujourd\'hui';
    if (n === -1) return 'Hier';
    if (n === 1) return 'Demain';
    var x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)));
    return JOURS[x.getUTCDay()] + ' ' + U.fdate(d) + (d.slice(0, 4) !== t.slice(0, 4) ? ' ' + d.slice(0, 4) : '');
  }

  /* ── Analyse ──────────────────────────────────────────────────────────── */
  // Trois familles : qui joue, où, et à quel prix. Une seule rangée de pastilles à la fois.
  var MU_FAM = [['duel', 'Les joueurs'], ['lieu', 'Le court'], ['pari', 'Le pari']];
  // [dimension, titre, aide, demande l'analyse d'abonné, pastille, famille]
  var MU_DIMS = [
    ['muOpp', 'Style de l\'adversaire', 'Contre quels joueurs tes paris passent, et contre lesquels ils coincent.', true, 'Style adverse', 'duel'],
    ['muElo', 'Écart d\'Elo', 'L\'Elo de ton joueur moins celui de l\'autre, sur la surface du match.', true, 'Elo', 'duel'],
    ['muForm', 'Forme du moment', 'La forme MatchUp de ton joueur face à celle de l\'autre. Moins de 7 points d\'écart : elles sont proches.', true, 'Forme', 'duel'],
    ['muServe', 'Service', 'L\'indice de service de ton joueur, sur 100, face à celui de l\'autre. Moins de 10 points d\'écart : ils se valent.', true, 'Service', 'duel'],
    ['muH2H', 'Face-à-face', 'Leurs matchs déjà joués l\'un contre l\'autre.', true, 'Face-à-face', 'duel'],
    ['muArch', 'Style du joueur joué', '', true, 'Style joué', 'duel'],
    ['muDuel', 'Le matchup : ton joueur contre l\'autre', 'Le style de ton joueur face à celui de son adversaire.', true, 'Matchup', 'duel'],
    ['muStyle', 'Avantage de style', 'Matrice style × style × surface de MatchUp, vue du joueur que tu as joué.', true, 'Avantage de style', 'duel'],
    ['muSurface', 'Surface', '', false, 'Surface', 'lieu'],
    ['muSpeed', 'Vitesse du court', 'L\'indice de vitesse MatchUp, mesuré sur les matchs déjà joués cette année-là dans le tournoi.', true, 'Vitesse', 'lieu'],
    ['muAlt', 'Altitude', 'Plus c\'est haut, plus la balle va vite et rebondit haut.', true, 'Altitude', 'lieu'],
    ['muCircuit', 'Circuit', '', false, 'Circuit', 'lieu'],
    ['muRound', 'Tour du tableau', '', false, 'Tour', 'lieu'],
    ['muValue', 'Avec ou contre la value MatchUp', 'Ton pari allait-il dans le sens d\'un signal value (ATP) au moment où tu l\'as pris ?', true, 'Value MatchUp', 'pari'],
    ['muFav', 'Favori ou outsider', 'D\'après la proba du marché (Pinnacle) au moment du pari.', true, 'Favori ou outsider', 'pari'],
    ['muPrice', 'Ta cote face au marché', 'Cote obtenue comparée à la cote du marché au moment du pari (vainqueur du match).', true, 'Cote vs marché', 'pari'],
    ['muMarket', 'Type de marché', '', false, 'Type de marché', 'pari']
  ];
  var HORS = ['Hors programme MatchUp', 'Combinés'];
  // [dimension, libellé, 'tennis' : seulement s'il y a des paris de tennis, 'rempli' : seulement si l'info a été donnée, aide]
  var CLASSIC = [['bookmaker', 'Bookmaker'], ['sport', 'Sport'], ['competition', 'Compétition'], ['favori', 'Favori ou outsider', '', 'D\'après ta cote : favori sous 2,00, outsider à 2,00 et plus. Paris simples sur un vainqueur.'], ['oddsRange', 'Tranche de cotes'],
    ['tag', 'Stratégie', 'rempli', 'Un pari qui a deux étiquettes compte dans les deux.'], ['surface', 'Surface', 'tennis', 'Tennis, paris simples. La surface vient du match relié, de ton choix, ou du nom du tournoi.'],
    ['styleAdv', 'Style adverse', 'tennis', 'Tennis, paris simples sur un joueur : le style de celui qu\'il affronte.'], ['styleJoue', 'Style joué', 'tennis', 'Tennis, paris simples : le style du joueur sur qui tu as misé.'],
    ['cat', 'Niveau du tournoi', 'tennis', 'Tennis, paris simples : Grand Chelem, Masters, 500, 250, Challenger, ITF.'], ['circuit', 'ATP, WTA', 'tennis', 'Tennis, paris simples.'], ['betType', 'Simple ou combiné'],
    ['market', 'Marché'], ['live', 'Live'], ['edge', 'Value annoncée', 'rempli', 'Ta proba × la cote, sur les paris où tu as noté ta probabilité.'], ['confidence', 'Confiance'], ['tipster', 'Source'], ['source', 'Ajout'], ['month', 'Mois'], ['weekday', 'Jour']];
  /** Les découpages qui ont quelque chose à dire pour ces paris. */
  function classiques(S) {
    var regles = S.bets.filter(ST.isSettled);
    return CLASSIC.filter(function (c) {
      if (c[2] === 'tennis') return regles.some(function (b) { return ST.tennis(b); });
      if (c[0] === 'tag') return regles.some(function (b) { return (b.tags || []).length; });
      if (c[2] === 'rempli') return regles.some(function (b) { return ST.cles(b, c[0]).length; });
      return true;
    });
  }
  function classiqueHTML(S, t) {
    var c = CLASSIC.filter(function (x) { return x[0] === t; })[0] || [], rows = ST.split(S, t);
    // Styles de jeu : tant qu'aucun n'est connu, dire lesquels il faut remplir plutôt qu'un tableau d'« inconnus ».
    var styles = t === 'styleAdv' || t === 'styleJoue', dire = styles ? BK.Styles.invite() : '', vide = dire && !rows.some(function (r) { return BK.Styles.est(r.key); });
    return (vide ? '' : SPLIT_HEAD + splitRows(rows)) + (c[3] ? '<p class="hint cut-a">' + esc(c[3]) + (styles && BK.Caps && BK.Caps.mu ? ' Ceux de MatchUp y sont regroupés avec ceux que tu notes.' : '') + '</p>' : '') + dire;
  }
  var anaTab = 'bookmaker';
  // Sous-onglets de l'Analyse : [clé, libellé, icône]. Un seul affiché à la fois.
  var ANAV = [['resume', 'Résumé', 'chart'], ['profil', 'Profil', 'user'], ['disc', 'Discipline', 'shield'], ['cal', 'Calendrier', 'calendar'], ['cuts', 'Découpages', 'sliders'], ['mu', 'MatchUp', 'tennis']];
  var anaVue = 'resume', muTab = null;
  /* Ce que l'Analyse regarde : une période, un sport, une stratégie. Les six sous-onglets suivent. */
  var AF = { periode: '', sport: '', tag: '' };
  function vueAna() { return ST.filtrer(BK.Store.vue(), AF); }
  function optTags(S, val) {
    var vus = {}, l = [];
    S.bets.forEach(function (b) { (b.tags || []).forEach(function (t) { var k = BK.Store.cleTag(t); if (!vus[k]) { vus[k] = 1; l.push(t); } }); });
    l.sort(function (a, b) { return a.localeCompare(b); });
    if (val && val !== ST.SANS_TAG && !vus[BK.Store.cleTag(val)]) l.push(val);
    return '<option value="">Toutes les stratégies</option>' + l.map(function (t) { return '<option value="' + esc(t) + '"' + (BK.Store.cleTag(t) === BK.Store.cleTag(val) ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') +
      '<option value="' + ST.SANS_TAG + '"' + (val === ST.SANS_TAG ? ' selected' : '') + '>' + ST.SANS_TAG + '</option>';
  }
  function anaFiltres(S) {
    var sports = [], tags = S.bets.some(function (b) { return (b.tags || []).length; });
    S.bets.forEach(function (b) { ST.sportsDe(b).forEach(function (x) { if (x !== BK.Sports.MULTI && sports.indexOf(x) === -1) sports.push(x); }); });
    sports.sort(function (a, b) { return BK.Sports.LIST.indexOf(a) - BK.Sports.LIST.indexOf(b); });
    var on = AF.periode || AF.sport || AF.tag;
    return '<div class="afil"><select class="fsel' + (AF.periode ? ' on' : '') + '" data-a="periode" aria-label="Période">' + optPeriodes(AF.periode) + '</select>' +
      (sports.length > 1 || AF.sport ? '<select class="fsel' + (AF.sport ? ' on' : '') + '" data-a="sport" aria-label="Sport"><option value="">Tous les sports</option>' + sports.map(function (x) { return '<option value="' + esc(x) + '"' + (AF.sport === x ? ' selected' : '') + '>' + BK.Sports.icon(x) + ' ' + esc(x) + '</option>'; }).join('') + '</select>' : '') +
      (tags || AF.tag ? '<select class="fsel' + (AF.tag ? ' on' : '') + '" data-a="tag" aria-label="Stratégie">' + optTags(S, AF.tag) + '</select>' : '') +
      (on ? '<button type="button" class="lnk" data-act="anareset">Tout voir</button>' : '') + '</div>';
  }
  function setAnaFiltre(k, v) {
    if (!(k in AF) || AF[k] === v) return;
    AF[k] = v;
    if (k === 'sport') favSport = v || favSport;
    ana();
    var x = $('v-ana').querySelector('[data-a="' + k + '"]');
    if (x) x.focus({ preventScroll: true });
  }
  function anaReset() { AF.periode = ''; AF.sport = ''; AF.tag = ''; ana(); }
  /** Le sous-onglet à montrer à la prochaine ouverture de l'Analyse. */
  function choixAna(v) { if (ANAV.some(function (t) { return t[0] === v; })) anaVue = v; }

  /* Calendrier des gains : un mois, jour par jour (jour du match). */
  var cal = { ym: null };
  var MOIS_L = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function calHTML(S) {
    var mois = ST.calMonths(S);
    if (!mois.length) return '';
    if (!cal.ym || (mois.indexOf(cal.ym) === -1 && cal.ym > mois[mois.length - 1])) cal.ym = mois[mois.length - 1];
    var c = ST.calendar(S, cal.ym), y = +cal.ym.slice(0, 4), m = +cal.ym.slice(5, 7);
    var premier = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(), nb = new Date(Date.UTC(y, m, 0)).getUTCDate();
    var decal = (premier + 6) % 7; // semaine qui commence le lundi
    var max = Math.max.apply(null, Object.keys(c.jours).map(function (d) { return Math.abs(c.jours[d].profit); }).concat([1]));
    var today = U.today(), cells = '';
    for (var i = 0; i < decal; i++) cells += '<div class="cal-d vide"></div>';
    for (var j = 1; j <= nb; j++) {
      var d = cal.ym + '-' + (j < 10 ? '0' : '') + j, x = c.jours[d];
      var p = x ? +x.profit.toFixed(2) : 0, a = x ? (0.16 + 0.6 * Math.min(1, Math.abs(p) / max)).toFixed(2) : 0;
      var fond = x && p !== 0 ? ' style="background:rgba(' + (p > 0 ? '74,222,128,' : '239,68,68,') + a + ')"' : '';
      cells += '<div class="cal-d' + (x ? ' on' : '') + (d === today ? ' auj' : '') + (x && p > 0 ? ' gain' : x && p < 0 ? ' perte' : '') + '"' + fond +
        (x ? ' title="' + esc(U.fdate(d) + ' : ' + x.n + ' pari' + (x.n > 1 ? 's' : '') + ', ' + smoney(p)) + '"' : '') + '>' +
        '<span class="cal-n">' + j + '</span>' + (x ? '<span class="cal-p mono">' + compact(p) + '</span>' : '') + '</div>';
    }
    var k = mois.indexOf(cal.ym), avant = k > 0 ? mois[k - 1] : (k === -1 ? mois.filter(function (x) { return x < cal.ym; }).pop() : null);
    var apres = k !== -1 && k < mois.length - 1 ? mois[k + 1] : (k === -1 ? mois.filter(function (x) { return x > cal.ym; })[0] : null);
    return '<div class="card cal"><div class="card-h"><h3>' + ico('calendar') + 'Calendrier des gains</h3>' +
      '<div class="cal-nav"><button class="q" data-act="cal" data-ym="' + esc(avant || '') + '"' + (avant ? '' : ' disabled') + ' aria-label="Mois précédent"><svg class="i" aria-hidden="true" style="transform:rotate(90deg)"><use href="#i-chev"/></svg></button>' +
      '<b>' + MOIS_L[m - 1] + ' ' + y + '</b>' +
      '<button class="q" data-act="cal" data-ym="' + esc(apres || '') + '"' + (apres ? '' : ' disabled') + ' aria-label="Mois suivant"><svg class="i" aria-hidden="true" style="transform:rotate(-90deg)"><use href="#i-chev"/></svg></button></div></div>' +
      '<div class="cal-sum"><span>Mois <b class="mono ' + U.cls(c.profit) + '">' + smoney(c.profit) + '</b></span>' +
      '<span>' + c.n + ' pari' + (c.n > 1 ? 's' : '') + '</span>' +
      '<span><b class="pos">' + c.gagnants + '</b> jour' + (c.gagnants > 1 ? 's' : '') + ' gagnant' + (c.gagnants > 1 ? 's' : '') + ' · <b class="neg">' + c.perdants + '</b> perdant' + (c.perdants > 1 ? 's' : '') + '</span></div>' +
      '<div class="cal-g">' + ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(function (x) { return '<div class="cal-h">' + x + '</div>'; }).join('') + cells + '</div>' +
      '<p class="hint">Par jour de match. Plus la case est vive, plus le gain (ou la perte) du jour est grand.</p></div>';
  }
  /** « +125 », « −1,2k » : tient dans une case de téléphone (le détail est au survol). */
  function compact(v) {
    var r = Math.round(v), a = Math.abs(r);
    var t = a >= 10000 ? Math.round(a / 1000) + 'k' : a >= 1000 ? U.fr(a / 1000, 1) + 'k' : String(a);
    return (r > 0 ? '+' : r < 0 ? '−' : '') + t;
  }
  function calGo(ym) {
    if (!/^\d{4}-\d{2}$/.test(String(ym || ''))) return;
    cal.ym = ym;
    var box = document.querySelector('#v-ana .card.cal');
    if (box) box.outerHTML = calHTML(vueAna());
  }

  /** Le plus grand gain ou la plus grande perte d'un tableau : la longueur de ses barres en dépend. */
  function srowMax(rows) { return Math.max.apply(null, rows.map(function (r) { return Math.abs(r.profit); }).concat([1])); }
  /** Les cases d'une ligne de découpage : nom, paris, yield (gagnés/décidés sous 5 paris), profit, barre. */
  function srowIn(r, max, bout) {
    var y = r.brut ? '<span class="dim" title="Moins de ' + ST.MIN_PCT + ' paris : pas de pourcentage">' + r.won + '/' + r.decided + '</span>'
      : '<span class="' + U.pcls(r.yield) + (r.fragile ? ' fragile' : '') + '" title="' + (r.fragile ? 'Moins de ' + ST.FRAGILE + ' paris : à prendre avec prudence' : '') + '">' + U.pct(r.yield) + '</span>';
    return '<span class="srow-k">' + esc(r.key) + '</span><span class="srow-n mono">' + r.n + '</span><span class="srow-y mono">' + y + '</span>' +
      '<span class="srow-p mono ' + U.pcls(r.profit, 0) + '">' + smoney(r.profit, 0) + '</span>' + (bout || '') +
      '<span class="srow-bar"><i class="' + (r.profit >= 0 ? 'pos' : 'neg') + '" style="width:' + Math.round(Math.abs(r.profit) / max * 100) + '%"></i></span>';
  }
  function splitRows(rows) {
    if (!rows.length) return '<div class="emptyline">Pas encore de pari réglé ici.</div>';
    var max = srowMax(rows);
    return rows.map(function (r) { return '<div class="srow' + (r.brut ? ' brut' : '') + '">' + srowIn(r, max) + '</div>'; }).join('');
  }
  var SPLIT_HEAD = '<div class="srow head"><div class="srow-k"></div><div class="srow-n">Paris</div><div class="srow-y">Yield</div><div class="srow-p">Profit</div><div class="srow-bar"></div></div>';

  /** Carte « Lecture MatchUp » : tes paris reliés au programme, découpés avec
   *  ses données. Les découpages qui demandent l'analyse d'abonné (value,
   *  style, cote du marché) n'apparaissent que si au moins un pari a été pris
   *  avec cette analyse visible. */
  function muCard(S) {
    var settled = S.bets.filter(ST.isSettled);
    var lies = settled.filter(function (b) { return b.selections && b.selections.length === 1 && b.selections[0].mu; });
    if (!lies.length) {
      if (!caps().mu) {
        return '<div class="card"><div class="card-h"><h3>' + ico('tennis') + 'Lecture MatchUp</h3><span class="hint">avec MatchUp Premium</span></div><p class="hint">Avec MatchUp Premium, tu choisis un match et tout suit : style de l\'adversaire, vitesse du court, altitude, surface, écart d\'Elo, forme, service, face-à-face, value MatchUp. Tes paris sont découpés ici selon chacun. ' +
          '<a href="' + esc(LINKS().premium) + '" target="_blank" rel="noopener">Découvrir MatchUp Premium ↗</a></p></div>';
      }
      return '<div class="card"><div class="card-h"><h3>' + ico('tennis') + 'Lecture MatchUp</h3></div><p class="hint">Choisis tes matchs de tennis dans le programme MatchUp et tout suit : style de l\'adversaire, vitesse du court, altitude, surface, écart d\'Elo, forme, service, face-à-face, value MatchUp. Tes paris seront découpés ici selon chacun.</p></div>';
    }
    var full = lies.some(function (b) { return b.selections[0].mu.full !== false; });
    var dims = muDims(full), fam = (dims.filter(function (d) { return d[0] === muTab; })[0] || dims[0])[5];
    if (!dims.some(function (d) { return d[0] === muTab; })) muTab = dims[0][0];
    return '<div class="card"><div class="card-h"><h3>' + ico('tennis') + 'Lecture MatchUp</h3><span class="hint">tes paris reliés au programme, découpés avec les données MatchUp</span></div>' +
      (full ? '' : '<p class="hint mu-lock">' + ico('lock') + ' Value MatchUp, styles, vitesse du court, altitude, Elo, forme, service et face-à-face : visibles pour les paris ajoutés avec un compte <a href="' + esc(LINKS().premium) + '" target="_blank" rel="noopener">MatchUp Premium</a> connecté.</p>') +
      (BK.Profil && full ? BK.Profil.conditions(lies) : '') +
      '<div class="anav mu-f" role="group" aria-label="Ce que tu regardes">' + MU_FAM.filter(function (f) { return dims.some(function (d) { return d[5] === f[0]; }); }).map(function (f) {
        return '<button type="button" data-act="mufam" data-f="' + f[0] + '" aria-pressed="' + (fam === f[0]) + '">' + f[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="tabs2" role="group" aria-label="Découpage MatchUp" data-full="' + (full ? 1 : '') + '">' + muPastilles(dims, fam) + '</div>' +
      '<div data-z="mu">' + muTable(S, muTab) + '</div>' +
      '<p class="disclaimer mu-d">Ces chiffres décrivent tes paris passés ; ils ne prédisent pas les prochains. « Confirmé » : au-delà de ce que la chance seule explique, 19 fois sur 20. Sous ' + ST.MIN_PCT + ' paris on n\'affiche pas de pourcentage, et sous ' + ST.FRAGILE + ' le chiffre est grisé.</p></div>';
  }
  function muDims(full) { return MU_DIMS.filter(function (d) { return full || !d[3]; }); }
  function muPastilles(dims, fam) {
    return dims.filter(function (d) { return d[5] === fam; }).map(function (d) {
      return '<button type="button" data-act="mutab" data-tab="' + d[0] + '" aria-pressed="' + (muTab === d[0]) + '">' + esc(d[4]) + '</button>';
    }).join('');
  }
  var muVu = {};   // le dernier découpage regardé dans chaque famille
  /** Une autre famille : ses pastilles, et le tableau de celle qu'on y regardait. */
  function setMuFam(f) {
    var z = $('v-ana'), t = z && z.querySelector('.mu-f + .tabs2');
    if (!t) return;
    var dims = muDims(!!t.dataset.full).filter(function (d) { return d[5] === f; });
    if (!dims.length) return;
    muTab = (dims.filter(function (d) { return d[0] === muVu[f]; })[0] || dims[0])[0];
    t.innerHTML = muPastilles(dims, f);
    z.querySelectorAll('[data-act=mufam]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.f === f)); });
    setMuTab(muTab);
  }
  /** Un découpage MatchUp : titre, aide, tableau. */
  function muTable(S, dim) {
    var d = MU_DIMS.filter(function (x) { return x[0] === dim; })[0];
    if (!d) return '';
    var tous = ST.split(S, d[0]).filter(function (r) { return HORS.indexOf(r.key) === -1 && r.key !== ST.NON_VISIBLE; });
    var rows = tous.filter(function (r) { return r.key !== ST.NON_RELEVE; }), avant = (tous.filter(function (r) { return r.key === ST.NON_RELEVE; })[0] || {}).n;
    return '<h4 class="mu-t">' + esc(d[1]) + '</h4>' + (d[2] ? '<p class="hint">' + esc(d[2]) + '</p>' : '') + (rows.length || !avant ? SPLIT_HEAD + splitRows(rows) : '') +
      (!avant ? '' : '<p class="hint cut-a">' + (S.bets.some(function (b) { return ST.isSettled(b) && b.selections.length === 1 && b.selections[0].mu && b.selections[0].mu.passe; })
        ? avant + ' pari' + (avant > 1 ? 's n\'ont' : ' n\'a') + ' pas ce relevé : pris avant le 23 décembre 2026, ou noté' + (avant > 1 ? 's' : '') + ' une fois le match joué.'
        : avant + ' pari' + (avant > 1 ? 's plus anciens n\'ont' : ' plus ancien n\'a') + ' pas ce relevé : il est gardé avec chaque pari depuis le 23 décembre 2026.') + '</p>');
  }
  function setMuTab(t) {
    var d = MU_DIMS.filter(function (x) { return x[0] === t; })[0];
    if (!d) return;
    muTab = t; muVu[d[5]] = t;
    var z = $('v-ana'); if (!z) return;
    z.querySelectorAll('[data-act=mutab]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === t)); });
    centrer(z, true);
    var box = z.querySelector('[data-z=mu]');
    if (box) box.innerHTML = muTable(vueAna(), t);
  }

  function ana() {
    var z = $('v-ana'); if (!z) return;
    var tous = BK.Store.vue(), S = vueAna(), g = ST.global(S);
    // Sans aucun pari réglé, le profil et le reste n'ont rien à dire ; un tri trop étroit, si : on peut l'élargir.
    if (!g.nSettled && !tous.bets.some(ST.isSettled)) {
      chart('ch-month', null); chart('ch-odds', null);
      if (attendCompte()) { z.innerHTML = attente(); return; }
      z.innerHTML = '<div class="empty"><div class="empty-ico">' + ico('chart') + '</div><h3>L\'analyse arrive avec tes premiers résultats</h3><p>Dès que des paris sont réglés, tu verras ici où tu gagnes vraiment : bookmakers, cotes, marchés, surfaces, circuits.</p></div>';
      return;
    }
    z.innerHTML = '<div class="anav" role="tablist" aria-label="Analyse">' + ANAV.map(function (t) {
      return '<button type="button" role="tab" id="anav-' + t[0] + '" data-act="anav" data-v="' + t[0] + '" aria-controls="ana-pane" aria-selected="' + (anaVue === t[0]) + '">' +
        ico(t[2]) + '<span>' + t[1] + '</span></button>';
    }).join('') + '</div>' + anaFiltres(tous) + '<div id="ana-pane" role="tabpanel"></div>';
    anaPane(S, g);
    centrer(z);
  }
  var RIVE = 28;   // de quoi voir dépasser la pastille voisine
  /** Sur téléphone, une rangée de pastilles défile de côté : la choisie se place en entier à l'écran.
   *  Au doigt (« doux »), une pastille déjà entière ne fait rien bouger : l'appui suivant tombe où on vise. */
  function centrer(z, doux) {
    z.querySelectorAll('.tabs2, .anav').forEach(function (r) {
      var b = r.querySelector('[aria-pressed="true"], [aria-selected="true"]');
      if (!b || r.scrollWidth <= r.clientWidth) return;
      var x = r.getBoundingClientRect(), y = b.getBoundingClientRect();
      if (doux && y.left >= x.left + RIVE && y.right <= x.right - RIVE) return;
      r.scrollTo({ left: r.scrollLeft + y.left - x.left - (x.width - y.width) / 2, behavior: doux ? 'auto' : 'instant' });
    });
  }
  /** Le contenu du sous-onglet choisi (les graphiques ne sont dessinés que là où ils se voient). */
  function anaPane(S, g) {
    var p = $('ana-pane'); if (!p) return;
    chart('ch-month', null); chart('ch-odds', null);
    p.setAttribute('aria-labelledby', 'anav-' + anaVue);
    if (!g.nSettled) {
      p.innerHTML = '<div class="emptyline">Aucun pari réglé avec ce tri. <button type="button" class="lnk" data-act="anareset">Tout voir</button></div>';
      return;
    }
    if (anaVue === 'profil') {
      p.innerHTML = BK.Profil.html(S);
    } else if (anaVue === 'disc') {
      p.innerHTML = BK.Regles.onglet(S);
    } else if (anaVue === 'cal') {
      p.innerHTML = calHTML(S) +
        '<div class="card"><div class="card-h"><h3>' + ico('chart') + 'Profit par mois</h3></div><div class="chart-box sm"><canvas id="ch-month"></canvas></div></div>';
      monthChart(S);
    } else if (anaVue === 'cuts') {
      var dims = classiques(S);
      if (!dims.some(function (c) { return c[0] === anaTab; })) anaTab = dims[0][0];
      p.innerHTML = '<div class="card"><div class="card-h"><h3>' + ico('sliders') + 'Où tu gagnes, où tu perds</h3></div>' +
        '<div class="tabs2" role="group" aria-label="Découpage">' + dims.map(function (c) { return '<button type="button" data-act="anatab" data-tab="' + c[0] + '" aria-pressed="' + (anaTab === c[0]) + '">' + esc(c[1]) + '</button>'; }).join('') + '</div>' +
        '<div data-z="classic">' + classiqueHTML(S, anaTab) + '</div></div>' +
        '<div class="card"><div class="card-h"><h3>' + ico('target') + 'Yield par tranche de cotes</h3></div><div class="chart-box sm"><canvas id="ch-odds"></canvas></div></div>';
      oddsChart(S);
    } else if (anaVue === 'mu') {
      p.innerHTML = muCard(S);
    } else {
      p.innerHTML = '<div class="kpis">' +
        kpi('Profit', smoney(g.profit), money(g.staked, 0) + ' misés', U.cls(g.profit)) +
        kpi('Yield', g.yield == null ? '—' : U.pct(g.yield), g.nSettled + ' pari' + (g.nSettled > 1 ? 's' : ''), U.pcls(g.yield)) +
        kpi('Profit factor', g.profitFactor == null ? '—' : g.profitFactor === Infinity ? '∞' : U.fr(g.profitFactor, 2), 'gains ÷ pertes', '') +
        kpi('Espérance / pari', smoney(g.evPerBet), 'écart-type ' + money(g.stdDev), U.cls(g.evPerBet)) +
        kpi('Mise moyenne', money(g.avgStake), g.avgStakePct != null ? U.fr(g.avgStakePct, 2) + ' % de ta bankroll' : '', '') +
        kpi('Plus belle série', g.streaks.bestWin ? g.streaks.bestWin + ' gagnés' : '—', g.streaks.bestLoss ? 'pire : ' + g.streaks.bestLoss + ' perdus' : '', '') +
        // La couleur suit le montant : un « pire pari » encore gagnant reste vert.
        kpi('Meilleur pari', g.best ? smoney(ST.betProfit(g.best), 0) : '—', g.best ? esc(title(g.best)) : '', g.best ? U.cls(ST.betProfit(g.best)) : '') +
        kpi('Pire pari', g.worst ? smoney(ST.betProfit(g.worst), 0) : '—', g.worst ? esc(title(g.worst)) : '', g.worst ? U.cls(ST.betProfit(g.worst)) : '') +
        kpi('CLV moyen', g.clvN >= ST.MIN_PCT ? U.pct(g.clvAvg) : '—', (g.clvN >= ST.MIN_PCT ? 'clôture battue ' + U.fr(g.clvBeat, 0) + ' % · ' : '') + g.clvN + ' pari' + (g.clvN > 1 ? 's' : '') + (g.clvN >= ST.MIN_PCT ? '' : ' avec clôture'), g.clvN >= ST.MIN_PCT ? U.pcls(g.clvAvg) : '') +
        '</div>' + favCard(S) + BK.Fiche.carteCash(S);
    }
    centrer(p);
  }
  function setAnaVue(v) {
    if (!ANAV.some(function (t) { return t[0] === v; })) return;
    anaVue = v;
    var z = $('v-ana'); if (!z || !$('ana-pane')) return;
    z.querySelectorAll('[data-act=anav]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.v === v)); });
    var S = vueAna();
    anaPane(S, ST.global(S));
    centrer(z, true);
  }
  function monthChart(S) {
    var months = ST.split(S, 'month');
    chart('ch-month', { type: 'bar', data: { labels: months.map(function (m) { return m.key; }),
      datasets: [{ data: months.map(function (m) { return +m.profit.toFixed(2); }), backgroundColor: months.map(function (m) { return m.profit >= 0 ? 'rgba(74,222,128,.7)' : 'rgba(239,68,68,.7)'; }), borderRadius: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
        scales: { x: { grid: { display: false } }, y: { grid: GRID, ticks: { callback: function (v) { return money(v, 0); } } } } } });
  }
  function oddsChart(S) {
    // Une tranche sous 5 paris n'a pas de yield (garde-fou) : on ne la dessine
    // pas à 0 %, ce qui ferait croire à un résultat nul.
    var odds = ST.split(S, 'oddsRange').filter(function (r) { return r.key !== 'Cote inconnue' && !r.brut; });
    if (!odds.length) {
      var box = $('ch-odds') && $('ch-odds').parentNode;
      if (box) box.innerHTML = '<div class="emptyline">Pas encore 5 paris dans une même tranche de cotes.</div>';
    } else chart('ch-odds', { type: 'bar', data: { labels: odds.map(function (r) { return r.key + ' (' + r.n + ')'; }),
      datasets: [{ data: odds.map(function (r) { return +(r.yield || 0).toFixed(1); }), backgroundColor: odds.map(function (r) { return (r.yield || 0) >= 0 ? 'rgba(74,222,128,.7)' : 'rgba(239,68,68,.7)'; }), borderRadius: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (it) { var r = odds[it.dataIndex]; return ' yield ' + U.pct(r.yield) + ' sur ' + r.n + ' paris'; } } } },
        scales: { x: { grid: { display: false } }, y: { grid: GRID, ticks: { callback: function (v) { return v + ' %'; } } } } } });
  }
  /* Tes préférés, sport par sport : le camp (équipe, combattant, pilote…), le
     joueur (buteur, points d'un basketteur…), la compétition, le pari et le
     bookmaker que tu joues le plus, et l'équipe ou le joueur qui te rapporte (ou
     te coûte) le plus. Paris simples réglés (js/stats.js). */
  var favSport = null;
  var FEM = ['Équipe', 'Paire', 'Compétition', 'Course', 'Organisation'];
  function prefere(nom) { return nom + (FEM.indexOf(nom) !== -1 ? ' préférée' : ' préféré'); }
  /** « ton équipe préférée », « ta compétition préférée », « ton tournoi préféré ». */
  function tonPrefere(nom) {
    var f = FEM.indexOf(nom) !== -1;
    return (f && !/^[aeiouéèêh]/i.test(nom) ? 'ta ' : 'ton ') + nom.toLowerCase() + (f ? ' préférée' : ' préféré');
  }
  /** Les sports où tu as parié, du plus joué au moins joué ; en dernier, ceux où tout est encore en cours. */
  function favSports(S) {
    var joues = ST.split(S, 'sport').filter(function (r) { return r.key !== BK.Sports.MULTI; });
    var vus = joues.map(function (r) { return r.key; }), attente = {};
    S.bets.forEach(function (b) {
      var k = b.sport || 'Autre';
      if (b.status === 'pending' && k !== BK.Sports.MULTI && vus.indexOf(k) === -1) attente[k] = (attente[k] || 0) + 1;
    });
    return joues.concat(Object.keys(attente).sort(function (a, b) { return attente[b] - attente[a]; }).map(function (k) { return { key: k, n: 0, enCours: attente[k] }; }));
  }
  function favCard(S) {
    var sports = favSports(S);
    if (!sports.length) return '';
    if (!sports.some(function (r) { return r.key === favSport; })) favSport = sports[0].key;
    return '<div class="card favc"><div class="card-h"><h3>' + ico('star') + 'Tes préférés</h3><span class="hint">sport par sport</span></div>' +
      '<div class="tabs2" role="group" aria-label="Sport">' + sports.map(function (r) {
        return '<button type="button" data-act="favsport" data-sport="' + esc(r.key) + '" aria-pressed="' + (r.key === favSport) + '">' + BK.Sports.icon(r.key) + ' ' + esc(r.key) + '</button>';
      }).join('') + '</div>' +
      '<div data-z="fav">' + favBody(S, sports.filter(function (r) { return r.key === favSport; })[0]) + '</div>' +
      '<p class="hint">Sur tes paris simples réglés (un combiné mélange plusieurs matchs). Touche une case pour ouvrir l\'analyse complète.</p></div>';
  }
  function favBody(S, r) {
    var sp = r.key, I = BK.Sports.info(sp);
    if (r.enCours) {
      return '<div class="fav-h"><span class="fav-sp">' + BK.Sports.icon(sp) + ' ' + esc(sp) + '</span><span>' + r.enCours + ' pari' + (r.enCours > 1 ? 's' : '') + ' en cours</span></div>' +
        '<p class="emptyline">Dès 2 paris simples réglés sur le même nom, tu verras ici ' + tonPrefere(I.side) + ', ' + (I.joueurs ? 'ton joueur préféré, ' : '') + tonPrefere(I.compName) +
        ', ton pari et ton bookmaker préférés.</p>';
    }
    var f = ST.favorites(S, sp);
    var tete = '<div class="fav-h"><span class="fav-sp">' + BK.Sports.icon(sp) + ' ' + esc(sp) + '</span>' +
      '<span>' + r.n + ' pari' + (r.n > 1 ? 's' : '') + '</span>' +
      '<span class="mono ' + U.cls(r.profit) + '">' + smoney(r.profit) + '</span>' +
      (r.brut ? '' : '<span>yield <b class="mono ' + U.pcls(r.yield) + (r.fragile ? ' fragile' : '') + '">' + U.pct(r.yield) + '</b></span>') + '</div>';
    // De l'équipe et du joueur, celui qui rapporte (ou qui coûte) le plus.
    function extreme(tri, signe) {
      return ['who', 'player'].map(function (a) { return { axe: a, g: f[a][tri] }; }).filter(function (x) { return x.g; })
        .sort(function (a, b) { return signe * (b.g.profit - a.g.profit); })[0] || {};
    }
    function est(x, axe) { return x.axe === axe && f[axe].top && x.g.k === f[axe].top.k; }
    // Un préféré qui est aussi celui-là : dit sur sa case, pas en double.
    function marque(axe) { return est(plus, axe) ? ['te rapporte le plus', 'pos'] : est(moins, axe) ? ['te coûte le plus', 'neg'] : null; }
    function ailleurs(x) { return est(x, 'who') || est(x, 'player') ? null : x.g; }
    var plus = extreme('best', 1), moins = extreme('worst', -1);
    // [libellé, groupe, axe et ordre de l'analyse qu'elle ouvre (js/stats.js, favAxe), marque]
    var cases = [
      [prefere(I.side), f.who.top, 'who', 'n', marque('who')],
      ['Joueur préféré', f.player.top, 'player', 'n', marque('player')],
      [prefere(I.compName), f.comp.top, 'comp', 'n'],
      ['Pari préféré', f.market.top, 'market', 'n'],
      ['Bookmaker préféré', f.book.top, 'book', 'n'],
      ['Te rapporte le plus', ailleurs(plus), plus.axe, 'best'],
      ['Te coûte le plus', ailleurs(moins), moins.axe, 'worst']
    ].filter(function (c) { return c[1]; });
    if (!cases.length) {
      return tete + '<p class="emptyline">' + (f.n
        ? 'Pas encore de préféré en ' + esc(sp) + ' : il faut au moins 2 paris simples réglés sur le même nom.'
        : 'Pas encore de pari simple réglé en ' + esc(sp) + ' : les combinés ne comptent pas ici.') + '</p>';
    }
    return tete + '<div class="fav-g">' + cases.map(function (c) {
      var g = c[1];
      return '<button type="button" class="fav" data-act="fdet" data-sport="' + esc(sp) + '" data-axe="' + c[2] + '" data-tri="' + c[3] + '" data-k="' + esc(g.k) + '" aria-haspopup="dialog">' +
        '<span class="fav-l">' + esc(c[0]) + (c[4] ? '<span class="fav-tag ' + c[4][1] + '"><span class="fav-dot"> · </span>' + c[4][0] + '</span>' : '') + '</span><b class="fav-v">' + esc(g.key) + '</b>' +
        '<span class="fav-s"><span class="fav-n">' + g.n + ' paris</span><span class="fav-sep"> · </span><span class="fav-p mono ' + U.pcls(g.profit, 0) + '">' + smoney(g.profit, 0) + '</span></span>' + ico('chev') + '</button>';
    }).join('') + '</div>';
  }
  function setFavSport(sp) {
    favSport = sp;
    var z = $('v-ana'), S = vueAna(); if (!z) return;
    var r = favSports(S).filter(function (x) { return x.key === sp; })[0], box = z.querySelector('[data-z=fav]');
    if (!r || !box) return;
    z.querySelectorAll('[data-act=favsport]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.sport === sp)); });
    centrer(z, true);
    box.innerHTML = favBody(S, r);
  }

  /* Le détail d'un préféré : l'analyse de toutes tes équipes (combattants,
     pilotes…), joueurs, compétitions, types de paris ou bookmakers dans ce sport. Le nom
     touché est en tête, ouvert : gagnés, cote et mise moyennes, derniers
     résultats, ce que tu y joues, puis le bouton vers ses paris. */
  var FAXES = ['who', 'player', 'comp', 'market', 'book'], FD_LIM = 10;
  var FD = { sport: null, axe: 'who', tri: 'n', ouverts: {}, limite: FD_LIM };
  /** Un axe dans les mots du sport : [nom au pluriel, féminin ?]. */
  function axeNom(axe, sp) {
    var I = BK.Sports.info(sp), n = axe === 'who' ? I.side : axe === 'comp' ? I.compName : null;
    return n ? [n + 's', FEM.indexOf(n) !== -1]
      : [{ player: 'Joueurs', market: 'Types de paris', book: 'Bookmakers', option: 'Ce que tu joues', surface: 'Surfaces' }[axe], axe === 'surface'];
  }
  function favDetail(d) {
    var S = vueAna(), depuis = document.activeElement;
    FD.sport = d.sport; FD.axe = FAXES.indexOf(d.axe) !== -1 ? d.axe : 'who'; FD.tri = d.tri || 'n';
    var axes = FAXES.filter(function (a) { return a === FD.axe || ST.favAxe(S, FD.sport, a).n; });
    // « Combattants, Organisations… » ou cinq onglets : en plus court sur téléphone, pour tenir sur la ligne.
    var long = axes.reduce(function (t, a) { return t + axeNom(a, FD.sport)[0].length; }, 0) > 44;
    modal('', '<div class="fd"><div class="anav' + (long ? ' long' : '') + '" role="tablist" aria-label="Analyse par">' + axes.map(function (a) {
      return '<button type="button" role="tab" id="fdt-' + a + '" data-act="fdaxe" data-v="' + a + '" aria-controls="fd-pane">' + (a === 'market' ? '<span>Types<span class="anav-x"> de paris</span></span>' : esc(axeNom(a, FD.sport)[0])) + '</button>';
    }).join('') + '</div><div id="fd-pane" role="tabpanel"></div>' +
      '<p class="hint">Sur tes paris simples réglés : un combiné mélange plusieurs matchs. Sous ' + ST.MIN_PCT + ' paris, pas de pourcentage ; sous ' + ST.FRAGILE + ', il est grisé.</p></div>');
    fdPane(d.k);
    // Clavier et lecteur d'écran : dans la fenêtre, puis de retour sur la case à la fermeture.
    $('bk-modal').querySelector('.bk-mbox').focus({ preventScroll: true });
    retour = depuis;
  }
  /** L'axe affiché, classé, avec un nom ouvert : k, sinon le premier. */
  function fdPane(k) {
    var p = $('fd-pane'); if (!p) return;
    var x = ST.favAxe(vueAna(), FD.sport, FD.axe, FD.tri), rows = fdRows(x), i = 0;
    var nom = axeNom(FD.axe, FD.sport), plur = FD.axe === 'market' ? 'types' : nom[0].toLowerCase();
    rows.forEach(function (r, j) { if (r.k === k) i = j; });
    FD.ouverts = {}; FD.limite = Math.max(FD_LIM, i + 1);
    if (rows.length) FD.ouverts[rows[i].k] = true;
    $('bk-mtitle').innerHTML = 'Tes ' + esc(nom[0].toLowerCase()) + '<small>' + BK.Sports.icon(FD.sport) + ' ' + esc(FD.sport) + ' · ' + x.n + ' pari' + (x.n > 1 ? 's simples' : ' simple') + ' · ' + x.rows.length + ' ' + esc(x.rows.length > 1 ? plur : plur.slice(0, -1)) + '</small>';
    p.setAttribute('aria-labelledby', 'fdt-' + FD.axe);
    document.querySelectorAll('.fd [data-act=fdaxe]').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.v === FD.axe)); });
    p.innerHTML = '<div class="tabs2" role="group" aria-label="Classer">' + [['n', nom[1] ? 'Les plus jouées' : 'Les plus joués'], ['best', 'Te rapportent'], ['worst', 'Te coûtent']].map(function (t) {
      return '<button type="button" data-act="fdtri" data-v="' + t[0] + '" aria-pressed="' + (FD.tri === t[0]) + '">' + t[1] + '</button>';
    }).join('') + '</div><div data-z="fdl">' + fdListe(rows) + '</div>';
    centrer(p.parentNode);
    if (i > 2) p.querySelector('.fd-i.on').scrollIntoView({ block: 'center' });
  }
  /** Les noms à montrer : tous, ou seulement ceux qui rapportent (ou qui coûtent). */
  function fdRows(x) {
    return x.rows.filter(function (r) { return FD.tri === 'best' ? r.profit >= 0.005 : FD.tri === 'worst' ? r.profit <= -0.005 : true; });
  }
  function fdListe(rows) {
    if (!rows.length) {
      return '<div class="emptyline">' + (FD.tri === 'best' ? 'Rien ne te rapporte encore ici.' : FD.tri === 'worst' ? 'Rien ne te coûte d\'argent ici.' : 'Pas encore de pari simple réglé ici.') + '</div>';
    }
    var max = srowMax(rows), f = axeNom(FD.axe, FD.sport)[1], reste = rows.length - FD.limite;
    return SPLIT_HEAD + rows.slice(0, FD.limite).map(function (r, i) {
      var on = !!FD.ouverts[r.k];
      return (r.n < 2 && i && rows[i - 1].n >= 2 ? '<div class="fd-sep">' + (FD.axe === 'book' ? 'Utilisés' : f ? 'Jouées' : 'Joués') + ' une seule fois</div>' : '') +
        '<div class="fd-i' + (on ? ' on' : '') + '"><button type="button" class="srow' + (r.brut ? ' brut' : '') + '" data-act="fdl" data-k="' + esc(r.k) + '" aria-expanded="' + on + '">' +
        srowIn(r, max, ico('chev')) + '</button>' + (on ? fdPanneau(r.k) : '') + '</div>';
    }).join('') + (reste > 0 ? '<button type="button" class="btn btn-ghost btn-sm more-btn" data-act="fdplus">Afficher plus (' + reste + ')</button>' : '');
  }
  // Un résultat en une lettre (le détail au survol, en toutes lettres pour un lecteur d'écran).
  var LETTRE = { won: 'G', lost: 'P', halfwon: '½', halflost: '½', void: 'R', cashout: 'C' };
  function fdPanneau(k) {
    var g = ST.favDetail(vueAna(), FD.sport, FD.axe, k); if (!g) return '';
    var cases = [
      ['Gagnés', g.won + '/' + g.decided],
      ['Réussite', g.brut || !g.decided ? '—' : U.fr(g.winrate, 0) + '\u00a0%'],
      ['Cote moy.', U.odds(g.cote)],
      ['Mise moy.', g.staked > 0 ? money(g.mise, g.mise < 100 ? 2 : 0) : 'freebet']
    ];
    return '<div class="fd-p"><div class="fd-m">' + cases.map(function (c) { return '<div><span>' + c[0] + '</span><b class="mono">' + c[1] + '</b></div>'; }).join('') + '</div>' +
      // Un ou deux paris : les voilà ; au-delà, les derniers résultats et ce qui se cache derrière le total.
      (g.n < 3 ? '<div class="fd-l">' + g.paris.map(function (b) { return betRow(b, { date: true }); }).join('') + '</div>' : fdForme(g.paris.slice(0, 10)) + fdCoupes(g)) +
      '<button type="button" class="btn btn-ghost btn-sm fd-b" data-act="fdh" data-k="' + esc(k) + '">' + ico('history') + (g.n > 1 ? 'Voir ces ' + g.n + ' paris' : 'Voir ce pari') + ' dans l\'historique</button></div>';
  }
  function fdForme(paris) {
    return '<div class="fd-d"><h4>Derniers paris</h4><div class="fd-f" role="img" aria-label="Du plus récent au plus ancien : ' +
      paris.map(function (b) { return U.STATUS[b.status][0].toLowerCase(); }).join(', ') + '">' + paris.map(function (b) {
        return '<i class="' + U.STATUS[b.status][1] + '" title="' + esc(U.fdate(ST.jourDe(b)) + ' · ' + title(b) + ' · ' + U.STATUS[b.status][0].toLowerCase() + ' · ' + smoney(ST.betProfit(b))) + '">' + LETTRE[b.status] + '</i>';
      }).join('') + '</div></div>';
  }
  /** Les découpages d'un nom ; un découpage d'une seule ligne redirait le total. */
  function fdCoupes(g) {
    return '<div class="fd-c">' + g.coupes.filter(function (c) { return c.rows.length > 1; }).map(function (c) {
      return '<div><h4>' + esc(axeNom(c.axe, FD.sport)[0]) + (c.rows.length > 3 ? '<span>3 sur ' + c.rows.length + '</span>' : '') + '</h4>' + c.rows.slice(0, 3).map(function (r) {
        return '<p><span>' + esc(r.key) + '</span><em class="mono">' + r.n + ' pari' + (r.n > 1 ? 's' : '') + '</em><b class="mono ' + U.pcls(r.profit, 0) + '">' + smoney(r.profit, 0) + '</b></p>';
      }).join('') + '</div>';
    }).join('') + '</div>';
  }
  function fdAxe(a) { if (FAXES.indexOf(a) !== -1 && a !== FD.axe) { FD.axe = a; fdPane(); } }
  function fdTri(t) { FD.tri = t; fdPane(); }
  function fdPlus() {
    var z = document.querySelector('.fd [data-z=fdl]'), deja = FD.limite; if (!z) return;
    FD.limite += 30;
    z.innerHTML = fdListe(fdRows(ST.favAxe(vueAna(), FD.sport, FD.axe, FD.tri)));
    var suite = z.querySelectorAll('[data-act=fdl]')[deja];
    if (suite) suite.focus({ preventScroll: true });
  }
  /** Ouvre ou referme un nom, sur place. */
  function fdLigne(b) {
    var i = b.closest('.fd-i'), k = b.dataset.k, on = !FD.ouverts[k], p = i.querySelector('.fd-p');
    if (on) FD.ouverts[k] = true; else delete FD.ouverts[k];
    if (p) p.remove();
    if (on) i.insertAdjacentHTML('beforeend', fdPanneau(k));
    i.classList.toggle('on', on);
    b.setAttribute('aria-expanded', String(on));
    if (on && i.scrollIntoView) i.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** Discipline : mise après une perte / après un gain, mises en hausse pour « se refaire », limite par pari. */
  function discCard(S) {
    var d = ST.discipline(S);
    if (d.n < 15) return '';
    var x = d.apresPerte != null && d.apresGain > 0 ? d.apresPerte / d.apresGain : null, haut = x != null && x >= 1.3 && d.nApresPerte >= 5;
    var items = [
      ['Mise après une perte', d.apresPerte != null ? money(d.apresPerte) : '—',
        d.apresGain != null ? 'après un gain : ' + money(d.apresGain) + (x ? ' (× ' + U.fr(x, 2) + ')' : '') : '', haut ? 'neg' : ''],
      ['Mises en hausse après une perte', String(d.hausses),
        'au moins 2 fois ta mise habituelle (' + money(d.habituelle) + ')' +
        (d.haussesReglees ? ' · ' + smoney(d.haussesProfit) + (d.haussesYield != null ? ', yield ' + U.pct(d.haussesYield) : '') : ''), d.hausses ? 'neg' : 'pos']
    ];
    if (d.limite && d.nAvecPct) items.push(['Au-dessus de ta limite par pari', d.horsLimite + ' / ' + d.nAvecPct, 'limite ' + U.fr(d.limite, 1) + ' % de ta bankroll (Réglages)', d.horsLimite ? 'neg' : 'pos']);
    var verdict = haut ? '⚠️ Tu mises plus après une perte qu\'après un gain : c\'est le réflexe « se refaire ». Une mise fixe, en unités, le coupe net.'
      : !d.hausses ? '✓ Pas de mise en hausse après une perte : tu tiens ta ligne.'
      : 'Une perte, puis une mise plus forte : ' + (d.hausses > 1 ? 'ces ' + d.hausses + ' paris-là méritent' : 'ce pari-là mérite') + ' un coup d\'œil dans l\'historique.';
    return '<div class="card disc"><div class="card-h"><h3>' + ico('shield') + 'Discipline</h3><span class="hint">des repères, pas un jugement</span></div>' +
      '<div class="disc-g">' + items.map(function (i) {
        return '<div class="kpi"><div class="kpi-l">' + esc(i[0]) + '</div><div class="kpi-v ' + i[3] + '">' + esc(i[1]) + '</div><div class="disc-s">' + esc(i[2]) + '</div></div>';
      }).join('') + '</div><p class="disc-v">' + esc(verdict) + '</p></div>';
  }
  function setAnaTab(t) {
    anaTab = t;
    var z = $('v-ana'); if (!z) return;
    z.querySelectorAll('[data-act=anatab]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === t)); });
    centrer(z, true);
    var c = z.querySelector('[data-z=classic]');
    if (c) c.innerHTML = classiqueHTML(vueAna(), t);
  }

  /* ── Compte et abonnement ─────────────────────────────────────────────── */
  function prix() { return (BK.CONF && BK.CONF.PRIX) || '5\u00a0€/mois'; }
  function prixAn() { return (BK.CONF && BK.CONF.PRIX_AN) || '39\u00a0€/an'; }
  function prixDe(formule) { return formule === 'annuel' ? prixAn() : prix(); }
  /** « 5 €/mois ou 39 €/an » quand la formule annuelle est en vente. */
  function prixOffre() { return BK.Store.annuel() ? prix() + ' ou ' + prixAn() : prix(); }
  /** Ce que comprend l'abonnement. deja : compte gratuit, où les paris se règlent déjà tout seuls : ce n'est pas ce qu'il ajoute. */
  function offreHTML(deja) { return '<ul class="perks"><li>Paris illimités, synchronisés sur tous tes appareils (téléphone, ordinateur)</li>' +
    '<li>Le programme tous sports : football, basket, hockey, rugby, NFL… un pari en deux touches</li>' +
    (deja ? '' : '<li>Réglés tout seuls après le match</li>') +
    '<li>Tu résilies en deux clics, depuis Réglages</li></ul>'; }
  /** Les sports réglés tout seuls, en clair (js/resultats.js). */
  function sportsAuto() { return BK.Resultats.enClair(); }
  /** Choix de la formule (offre) : annuelle cochée, mensuelle à côté. */
  function formulesHTML() {
    if (!BK.Store.annuel()) return '';
    var C = BK.CONF || {};
    return '<div class="formules" role="radiogroup" aria-label="Formule">' +
      '<label class="formule"><input type="radio" name="formule" value="annuel" checked>' +
      '<span class="fm-t">Annuelle <em class="fm-eco">−' + esc(C.ECO_AN || '35\u00a0%') + '</em></span>' +
      '<span class="fm-p">' + esc(prixAn()) + '</span>' +
      '<span class="fm-s">soit ' + esc(C.PRIX_AN_MOIS || '3,25\u00a0€/mois') + ', payée en une fois. Rappel par e-mail avant chaque renouvellement.</span></label>' +
      '<label class="formule"><input type="radio" name="formule" value="mensuel">' +
      '<span class="fm-t">Mensuelle</span><span class="fm-p">' + esc(prix()) + '</span>' +
      '<span class="fm-s">sans engagement, résiliable à tout moment</span></label></div>';
  }
  var PREMIUM_PLUS = '<ul class="perks"><li>Le programme tennis du jour : un pari en deux touches</li><li>L\'analyse MatchUp du match gardée avec ton pari : value, proba, styles, vitesse du court, altitude, Elo, forme, service, face-à-face</li><li>Ce qui te réussit et ce qui te coûte, selon chacune de ces données</li>' +
    '<li>Un pari noté après coup retrouve son match, avec son analyse</li></ul>';
  /** « 19 janvier 2027 » (heure de Paris). */
  function jour(iso) {
    var t = Date.parse(iso || '');
    if (!isFinite(t)) return '';
    try { return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }); }
    catch (_) { return U.fdate(U.today(t)); }
  }

  function accountHTML() {
    var A = BK.Auth || {}, S = BK.Store, C = caps(), L = LINKS(), ac = S.access || {}, ab = ac.abonnement || {};
    var e = S.essai();
    var essaiTxt = !e ? '' : e.plein
      ? '<p class="hint">Essai gratuit terminé : <b>' + e.utilises + '</b> paris enregistrés sur cet appareil.</p>'
      : '<p class="hint">Essai gratuit : <b>' + e.utilises + '/' + e.limite + '</b> paris enregistrés sur cet appareil.</p>';
    if (!A.user) {
      return essaiTxt + '<p class="acct-p"><b>Abonnement · ' + esc(prixOffre()) + '</b></p>' + offreHTML() +
        '<div class="row-btns"><button class="btn btn-primary btn-sm" data-act="subscribe">S\'abonner · ' + esc(prixOffre()) + '</button>' +
        '<button class="btn btn-ghost btn-sm" data-act="login">J\'ai déjà un compte</button></div>' +
        '<p class="hint">Sans abonnement, un compte gratuit règle déjà tes paris après le match : ' + sportsAuto() + '. <button type="button" class="lnk" data-act="compte">Créer un compte gratuit</button></p>' +
        '<p class="hint">Abonné à MatchUp Premium ? Le Bankroll Manager est inclus : connecte-toi avec ton compte MatchUp.</p>';
    }
    var who = '<p class="acct-p">Connecté : <b>' + esc(A.user.email || '') + '</b></p>', etat = '', btns = [];
    // Un abonné : se rétracter, à côté de « Gérer ou résilier » (Code de la consommation, article D221-5). Les bas de page n'y mènent pas.
    var retract = '<p class="hint">Abonné depuis moins de 14 jours ? Tu peux <a href="resilier.html#retractation">renoncer au contrat ici</a> et être remboursé.</p>';
    if (C.premium) {
      etat = '<p class="acct-p"><span class="pos">MatchUp Premium ✓</span> · Bankroll Manager inclus</p>' +
        '<p class="hint">Paris illimités ' + (S.mode === 'cloud' ? 'et synchronisés sur tous tes appareils' : '(synchro entre appareils pas encore activée : tes paris restent sur cet appareil, exporte-les pour en changer)') +
        ', programme tennis MatchUp avec cotes et analyse, programme tous sports, paris réglés tout seuls (' + sportsAuto() + ').</p>';
      if (ab.actif) {
        etat += '<div class="alert">Tu paies aussi l\'abonnement Bankroll à ' + esc(prix()) + ' : il ne te sert à rien avec Premium. ' +
          '<button class="lnk" data-act="portail">Le résilier</button></div>' + retract;
      }
    } else if (ab.actif) {
      var fin = jour(ab.fin);
      var an = ab.formule === 'annuel';
      etat = '<p class="acct-p"><span class="pos">Abonnement Bankroll Manager ✓</span> · ' + (an ? 'formule annuelle, ' : '') + esc(prixDe(ab.formule)) + '</p>' +
        '<p class="hint">' + (ab.resilie ? 'Résilié : ton accès continue jusqu\'au ' + esc(fin) + '.'
          : ab.statut === 'past_due' ? 'Le dernier prélèvement n\'est pas passé : mets ta carte à jour pour garder l\'accès.'
            : fin ? (an ? 'Renouvellement le ' + esc(fin) + ' (' + esc(prixAn()) + ') : un e-mail te le rappelle avant.' : 'Prochain prélèvement le ' + esc(fin) + '.') : '') +
        ' Paris illimités, synchronisés sur tous tes appareils, programme tous sports et paris réglés tout seuls (' + sportsAuto() + ').</p>';
      btns.push('<button class="btn btn-ghost btn-sm" data-act="portail">' + (ab.resilie ? 'Reprendre mon abonnement' : ab.statut === 'past_due' ? 'Mettre ma carte à jour' : 'Gérer ou résilier') + '</button>');
      etat += '<p class="hint">Le programme tennis MatchUp et son analyse (value, styles, vitesse du court, Elo, forme…) ne sont pas compris : ils sont dans <a href="' + esc(L.premium) + '" target="_blank" rel="noopener">MatchUp Premium ↗</a>, qui inclut aussi le Bankroll Manager.</p>' + retract;
    } else if (!ac.connu) {
      etat = '<p class="hint">' + (S.reason === 'unavailable' ? 'Compte connecté : l\'abonnement n\'est pas encore disponible sur ce site.' : '<span class="spin"></span> Vérification de ton abonnement…') + '</p>' + essaiTxt;
    } else {
      // incomplete : premier paiement pas abouti (3D Secure, carte refusée) ;
      // tout autre statut sans accès : abonnement fini.
      var fini = !!ab.statut && ab.statut !== 'incomplete';
      etat = '<p class="acct-p">' + (ab.statut === 'incomplete' ? 'Ton paiement n\'a pas abouti : tu peux réessayer.' : fini ? 'Ton abonnement est terminé.' : 'Compte sans abonnement.') + '</p>' + essaiTxt +
        '<p class="hint">' + (BK.Resultats.suivis().length ? 'Tes paris se règlent tout seuls après le match : ' + sportsAuto() + '.' : 'Tes paris de tennis se règlent tout seuls, au score final.') + ' Avec l\'abonnement :</p>' + offreHTML(true);
      btns.push('<button class="btn btn-primary btn-sm" data-act="subscribe">' + (fini ? 'Me réabonner' : 'S\'abonner') + ' · ' + esc(prixOffre()) + '</button>');
      if (ab.client) btns.push('<button class="btn btn-ghost btn-sm" data-act="abo-refresh">J\'ai payé : actualiser</button>');
    }
    var offre = '';
    if (S.mode === 'device' && S.offers.copy) offre = '<p class="hint">Ton compte contient ' + S.offers.copy.n + ' pari(s) d\'une période d\'abonnement. <button class="lnk" data-act="copy">Les copier sur cet appareil</button></p>';
    if (S.mode === 'cloud' && S.offers.merge) offre = '<p class="hint">' + S.offers.merge + ' pari(s) de cet appareil ne sont pas sur ton compte. <button class="lnk" data-act="merge">Les ajouter</button></p>';
    btns.push('<button class="btn btn-ghost btn-sm" data-act="logout">Se déconnecter</button>');
    return who + etat + offre + '<div class="row-btns">' + btns.join('') + '</div>';
  }

  var CHAMPS = function (nouveau) {
    return '<label class="f"><span>E-mail</span><input name="email" type="email" autocomplete="username" inputmode="email" required></label>' +
      '<label class="f"><span>Mot de passe' + (nouveau ? ' (6 caractères minimum)' : '') + '</span><input name="password" type="password" autocomplete="' + (nouveau ? 'new-password' : 'current-password') + '" required' + (nouveau ? ' minlength="6"' : '') + '></label>';
  };

  /** suite = 'abonnement' : connexion demandée depuis l'offre (on y revient). */
  function loginModal(msg, suite) {
    modal('Connexion', '<form class="bk-form" data-form="login"' + (suite ? ' data-suite="' + esc(suite) + '"' : '') + ' autocomplete="on">' +
      '<p class="hint">Ton compte MatchUp Tennis ou Bankroll Manager : le même pour les deux sites. Ta session ici est indépendante : te déconnecter d\'un site ne déconnecte pas l\'autre.</p>' +
      CHAMPS(false) +
      '<div data-z="loginmsg" class="loginmsg">' + (msg ? esc(msg) : '') + '</div>' +
      '<div class="form-end"><button class="btn btn-primary" type="submit">Se connecter</button>' +
      '<button type="button" class="lnk" data-act="forgot">Mot de passe oublié ?</button></div>' +
      '<p class="hint">Pas encore de compte ? ' + (suite === 'abonnement' ? '<button type="button" class="lnk" data-act="subscribe">Abonne-toi (' + esc(prixOffre()) + ')</button> : ton compte se crée en même temps.'
        : '<button type="button" class="lnk" data-act="' + (suite === 'potes' ? 'pt-compte' : 'compte') + '">Crée-le</button>, c\'est gratuit.' +
          (suite === 'potes' ? '' : ' Pour des paris illimités : <button type="button" class="lnk" data-act="subscribe">abonne-toi (' + esc(prixOffre()) + ')</button>.')) + '</p>' +
      '</form>');
    // Curseur dans l'e-mail, sauf si un champ de la fenêtre l'a déjà (saisie ou
    // gestionnaire de mots de passe plus rapide) : sinon la suite de la saisie
    // partirait dans l'e-mail.
    setTimeout(function () {
      var m = $('bk-modal'), i = m && m.querySelector('input[name=email]');
      if (i && !m.contains(document.activeElement)) i.focus();
    }, 30);
  }
  /** Compte gratuit, sans abonnement ni carte. suite = 'potes' : demandé depuis le mode potes. */
  function compteModal(suite) {
    if (BK.Auth && BK.Auth.user) return accountModal();
    modal('Ton compte gratuit', '<form class="bk-form" data-form="compte"' + (suite ? ' data-suite="' + esc(suite) + '"' : '') + ' autocomplete="on">' +
      (suite === 'potes' ? '' : '<p class="acct-p">Tes paris se règlent tout seuls après le match : ' + sportsAuto() + '. Ils restent sur cet appareil.</p>') +
      '<p class="hint">Sans carte bancaire. Tu as déjà un compte MatchUp Tennis ou Bankroll Manager\u00a0? <button type="button" class="lnk" data-act="' + (suite === 'potes' ? 'pt-login' : 'login') + '">Connecte-toi</button>, c\'est le même.</p>' +
      CHAMPS(true) + '<div data-z="loginmsg" class="loginmsg" role="alert"></div>' +
      '<div class="form-end"><button type="submit" class="btn btn-primary">Créer mon compte</button></div>' +
      '<p class="hint">18 ans et plus. <a href="' + esc(LINKS().cgv) + '" target="_blank" rel="noopener">Conditions et données personnelles</a></p></form>');
  }
  function accountModal() {
    if (!(BK.Auth && BK.Auth.user)) return loginModal();
    modal('Compte et abonnement', '<div class="acct-box">' + accountHTML() + '</div>');
  }

  /** L'offre : 5 €/mois, ou 39 €/an si le serveur la vend. raison 'essai' = essai terminé. Crée le compte si
   *  besoin, puis la page de paiement Stripe (app.js, formulaire « paywall »). */
  function paywall(raison) {
    var A = BK.Auth || {}, S = BK.Store, L = LINKS(), e = S.essai();
    if (caps().acces) { toast('Ton compte a déjà l\'accès illimité ✓', 'ok'); return; }
    var intro = raison === 'essai' && e
      ? '<p class="acct-p">Tes ' + e.utilises + ' paris enregistrés restent là : tu peux les consulter, les régler, les exporter. Pour ajouter les suivants :</p>'
      : '<p class="acct-p">Garde un suivi complet de tes paris, ' + (S.annuel() ? 'dès ' + esc((BK.CONF && BK.CONF.PRIX_AN_MOIS) || '3,25\u00a0€/mois') : 'pour ' + esc(prix())) + ' :</p>';
    // Un transfert que l'essai gratuit n'a pas pris en entier : rien n'est à refaire.
    var att = BK.Transfert.attente();
    if (att) intro += '<p class="acct-p"><b>' + att.n + ' pari' + (att.n > 1 ? 's' : '') + ' de ton historique</b> ' + (att.n > 1 ? 't\'attendent' : 't\'attend') + ' sur cet appareil : ' + (att.n > 1 ? 'ils entrent' : 'il entre') + ' d\'un geste une fois abonné.</p>';
    var cgv = '<label class="cgv"><input type="checkbox" name="cgv"> <span>J\'accepte les <a href="' + esc(L.cgv) + '" target="_blank" rel="noopener">conditions générales de vente</a> ' +
      'et je demande que l\'abonnement commence tout de suite. Je garde 14 jours pour changer d\'avis et être remboursé.</span></label>';
    var an = S.annuel();
    var form = A.user
      ? '<form class="bk-form" data-form="paywall" data-step="checkout">' + formulesHTML() + '<p class="hint">Compte : <b>' + esc(A.user.email || '') + '</b></p>' + cgv
      : '<form class="bk-form" data-form="paywall" data-step="signup" autocomplete="on">' + formulesHTML() + '<p class="hint">Crée ton compte pour t\'abonner, ou <button type="button" class="lnk" data-act="paywall-login">connecte-toi</button> si tu en as déjà un (MatchUp Tennis compris).</p>' +
        CHAMPS(true) + cgv;
    form += '<div data-z="pwmsg" class="loginmsg"></div>' +
      '<div class="form-end"><button class="btn btn-primary btn-cta" type="submit"><span>' + (A.user ? 'S\'abonner' : 'Créer mon compte et m\'abonner') + '</span>' +
      '<span class="cta-sep">·</span><span class="cta-prix">' + esc(an ? prixAn() : prix()) + '</span></button></div>' +
      '<p class="hint">Paiement sécurisé par Stripe : tu vois le montant exact avant de payer.' + (an ? '' : ' Sans engagement.') + '</p></form>';
    var premium = '<div class="pw-prem"><p class="acct-p"><b>Abonné à MatchUp Premium ?</b> Le Bankroll Manager y est inclus, avec en plus :</p>' + PREMIUM_PLUS +
      '<div class="row-btns">' + (A.user ? '' : '<button class="btn btn-ghost btn-sm" data-act="paywall-login">Me connecter avec mon compte Premium</button>') +
      '<a class="btn btn-ghost btn-sm" href="' + esc(L.premium) + '" target="_blank" rel="noopener">Découvrir MatchUp Premium ↗</a></div></div>';
    modal(raison === 'essai' ? 'Ton essai gratuit est terminé' : 'Bankroll Manager · ' + prixOffre(), '<div class="paywall">' + intro + offreHTML() + form + premium + '</div>');
  }

  /* ── Réglages ─────────────────────────────────────────────────────────── */
  /** Plusieurs bankrolls : l'idée tant qu'il n'y en a qu'une, puis la liste. */
  function bankrollsCard(w) {
    var St = BK.Store, l = St.bankrolls();
    if (!St.multi()) {
      if (!w) return '';
      return '<div class="card" id="bk-bkr"><div class="card-h"><h3>' + ico('layers') + 'Plusieurs bankrolls</h3></div>' +
        '<p class="hint">Sépare tes paris : une bankroll par sport, par stratégie ou par tipster, chacune avec ses chiffres, et une vue d\'ensemble de tout.</p>' +
        '<div class="row-btns"><button type="button" class="btn btn-ghost btn-sm" data-act="bkr-new">' + ico('plus') + 'Créer une autre bankroll</button></div></div>';
    }
    var rows = l.map(function (b, i) {
      var v = St.vue(b.id), g = ST.global(v), n = v.bets.length;
      return '<div class="bkr-l"><span class="bkr-n">' + esc(b.nom) + '<em>' + (i || b.nom.toLowerCase() === 'principale' ? '' : 'principale · ') + 'départ ' + esc(money(b.initial, 0)) + ' · ' + n + ' pari' + (n > 1 ? 's' : '') + '</em></span>' +
        '<b class="mono">' + money(g.bankroll) + '</b>' +
        (w ? '<span class="bkr-a"><button type="button" class="lnk" data-act="bkr-edit" data-bk="' + esc(b.id) + '">Modifier</button>' +
          (b.id ? '<button type="button" class="lnk" data-act="bkr-del" data-bk="' + esc(b.id) + '">Supprimer</button>' : '') + '</span>' : '') + '</div>';
    }).join('');
    return '<div class="card" id="bk-bkr"><div class="card-h"><h3>' + ico('layers') + 'Mes bankrolls</h3></div>' +
      '<div class="bkr-t">' + rows + '</div>' +
      (w && l.length <= St.MAX_BK ? '<div class="row-btns"><button type="button" class="btn btn-ghost btn-sm" data-act="bkr-new">' + ico('plus') + 'Nouvelle bankroll</button></div>' : '') +
      '<p class="hint">Un nouveau pari va dans la bankroll affichée (en haut, sous les onglets) ; son formulaire permet d\'en choisir une autre. Les garde-fous et les soldes des sites portent sur toutes.</p></div>';
  }
  /** Créer (id null) ou modifier une bankroll ('' : la principale). */
  function bankrollModal(id) {
    var b = id == null ? null : BK.Store.bankrolls().find(function (x) { return x.id === id; });
    if (id != null && !b) return;
    var ini = b ? String(b.initial).replace('.', ',') : '';
    modal(b ? 'Modifier « ' + b.nom + ' »' : 'Nouvelle bankroll',
      '<form class="bk-form" data-form="bkr" novalidate autocomplete="off"><input type="hidden" name="id" value="' + (b ? esc(b.id) : '') + '"><input type="hidden" name="neuf" value="' + (b ? '' : '1') + '">' +
      '<div class="grid3"><label class="f"><span>Nom</span><input name="nom" maxlength="30" value="' + (b ? esc(b.nom) : '') + '" placeholder="Ex. : Foot, Tennis value"></label>' +
      '<label class="f"><span>Bankroll de départ</span><input name="initial" inputmode="decimal" value="' + esc(ini) + '" placeholder="200"></label></div>' +
      (b ? '' : '<p class="hint">Elle s\'affiche tout de suite : tes prochains paris y vont tant qu\'elle est affichée. Tes autres bankrolls ne bougent pas.</p>') +
      '<div class="form-end"><button type="submit" class="btn btn-primary">' + (b ? 'Enregistrer' : 'Créer') + '</button><button type="button" class="btn btn-ghost" data-act="mclose">Annuler</button></div></form>');
    var f = document.querySelector('#bk-modal form[data-form=bkr] input[name=nom]');
    if (f && !matchMedia('(pointer:coarse)').matches) f.focus();
  }

  var UNITES = [['fixe', 'Somme fixe'], ['depart', '% fixe de bankroll'], ['pct', '% évolutif de bankroll']];
  /** Ce que vaut l'unité choisie, en clair. ini : la bankroll de départ écrite dans le formulaire. */
  function uniteDite(mode, pct, ini) {
    pct = U.num(pct); ini = U.num(ini) || 0;
    if (mode === 'fixe' || !(pct > 0)) return '';
    var S = BK.Store, vue = S.vue(''), p = U.fr(pct, pct % 1 ? (pct * 10 % 1 ? 2 : 1) : 0) + NB + '%', suite = S.multi() ? ' Chaque bankroll a la sienne.' : '';
    if (!(ini > 0)) return 'Indique ta bankroll de départ' + NB + ': l\'unité se calcule dessus.';
    if (mode === 'depart') return '<b>1' + NB + 'u = ' + money(ini * pct / 100) + '</b>, soit ' + p + ' de ta bankroll de départ (' + money(ini) + '). Elle ne bouge plus, que tu gagnes, que tu perdes ou que tu déposes.' + suite;
    var bk = ST.currentBankroll(Object.assign({}, vue, { settings: Object.assign({}, vue.settings, { initialBankroll: ini }) }));
    return '<b>1' + NB + 'u = ' + money(Math.max(0, bk) * pct / 100) + ' aujourd\'hui</b>, soit ' + p + ' de ta bankroll du moment (' + money(bk) + '). Elle monte quand tu gagnes, elle baisse quand tu perds.' + suite;
  }
  /** Réglages : les champs de l'unité suivent le choix, et sa valeur suit ce qu'on tape. */
  function uniteMaj(f) {
    var mode = f.elements.unitMode.value;
    f.querySelector('[data-z=ufixe]').classList.toggle('hide', mode !== 'fixe');
    f.querySelector('[data-z=upct]').classList.toggle('hide', mode === 'fixe');
    f.querySelector('[data-z=uaide]').innerHTML = uniteDite(mode, f.elements.unitPct.value, f.elements.initialBankroll.value);
  }
  /** Premier réglage : « 1 % » dit tout de suite combien ça fait. */
  function departMaj(f) {
    var pct = f.elements.unitSorte.value === 'depart', n = U.num(f.elements.unitValue.value), ini = U.num(f.elements.initialBankroll.value);
    f.elements.unitValue.placeholder = pct ? '1' : f.dataset.ph;
    f.querySelector('[data-z=onbu]').textContent = pct && ini > 0 ? ' ' + money(ini * (n > 0 ? n : 1) / 100) : '';
  }

  function settingsView() {
    var z = $('v-set'); if (!z) return;
    var S = BK.Store, s = S.state.settings, w = writable(), dis = w ? '' : ' disabled';
    var v = function (x) { return x == null || x === 0 && !s.initialized ? '' : esc(String(x).replace('.', ',')); };
    var donnees = S.mode === 'cloud'
      ? 'Tes paris sont enregistrés sur ton compte : tu les retrouves sur tous tes appareils. Toi seul les vois, sauf ce que tu choisis de montrer.'
      : S.mode === 'demo' ? 'Exemple : rien n\'est enregistré.'
        : 'Tes paris sont enregistrés dans ce navigateur, sur cet appareil. Exporte-les de temps en temps : vider les données du navigateur les efface.';
    z.innerHTML =
      '<form class="card" data-form="bankroll"><div class="card-h"><h3>' + ico('wallet') + 'Bankroll</h3></div><div class="grid3">' +
      '<label class="f"><span>' + (S.multi() ? 'Départ de « ' + esc(S.bankrolls()[0].nom) + ' »' : 'Bankroll de départ') + '</span><input name="initialBankroll" inputmode="decimal" value="' + v(s.initialBankroll) + '"' + dis + '></label>' +
      '<label class="f"><span>Une unité (1 u), c\'est</span><select name="unitMode"' + dis + '>' + UNITES.map(function (x) { return '<option value="' + x[0] + '"' + (s.unitMode === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="f' + (s.unitMode === 'fixe' ? '' : ' hide') + '" data-z="ufixe"><span>Valeur d\'une unité</span><input name="unitValue" inputmode="decimal" value="' + v(s.unitValue) + '"' + dis + '></label>' +
      '<label class="f' + (s.unitMode === 'fixe' ? ' hide' : '') + '" data-z="upct"><span>Une unité, en %</span><input name="unitPct" inputmode="decimal" value="' + v(s.unitPct) + '" placeholder="1"' + dis + '></label>' +
      '<p class="hint u-aide" data-z="uaide">' + uniteDite(s.unitMode, s.unitPct, s.initialBankroll) + '</p>' +
      '<label class="f"><span>Devise</span><select name="currency"' + dis + '>' + [['EUR', '€ Euro'], ['USD', '$ Dollar'], ['GBP', '£ Livre']].map(function (c) { return '<option value="' + c[0] + '"' + (s.currency === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></label>' +
      '<label class="f"><span>Bookmaker par défaut</span><select name="defaultBook"' + dis + '><option value="">Aucun</option>' + U.books(s).map(function (b) { return '<option' + (s.defaultBook === b ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('') + '</select></label>' +
      '<label class="f wide2"><span>Tes bookmakers en plus (séparés par des virgules)</span><input name="customBooks" value="' + esc((s.customBooks || []).join(', ')) + '" placeholder="Ex. : Bet777, Feelingbet"' + dis + '></label>' +
      '</div>' + (BK.Soldes && (w || S.vraisMvts(S.state.mvts).length) ? '<p class="hint">' + ico('bank') + ' Ton argent site par site (soldes, dépôts, retraits) et tes freebets\u00a0: <button type="button" class="lnk" data-act="soldes">Mes bookmakers →</button></p>' : '') + (w ? '<div class="form-end"><button class="btn btn-primary btn-sm" type="submit">Enregistrer</button></div>' : '') + '</form>' +
      bankrollsCard(w) +
      (BK.Partage ? BK.Partage.carteReglages() : '') +
      '<form class="card" data-form="guard"><div class="card-h"><h3>' + ico('shield') + 'Garde-fous</h3><span class="hint">des alertes ; une pause si tu la choisis</span></div><div class="grid3">' +
      '<label class="f"><span>Mise max par pari (% de la bankroll)</span><input name="maxStakePct" inputmode="decimal" value="' + v(s.maxStakePct) + '"' + dis + '></label>' +
      '<label class="f"><span>Limite de perte par mois</span><input name="monthlyLossLimit" inputmode="decimal" value="' + v(s.monthlyLossLimit) + '" placeholder="aucune"' + dis + '></label>' +
      '<label class="f"><span>Alerte après X pertes d\'affilée</span><input name="lossStreakAlert" inputmode="numeric" value="' + v(s.lossStreakAlert) + '"' + dis + '></label>' +
      '<label class="f"><span>En jeu en même temps, au plus (% de la bankroll)</span><input name="maxExposurePct" inputmode="decimal" value="' + v(s.maxExposurePct) + '" placeholder="aucune limite"' + dis + '></label>' +
      '<label class="f"><span>Paris par jour, au plus</span><input name="maxBetsDay" inputmode="numeric" value="' + v(s.maxBetsDay) + '" placeholder="aucune limite"' + dis + '></label>' +
      '</div>' + (w ? '<div class="form-end"><button class="btn btn-primary btn-sm" type="submit">Enregistrer</button></div>' : '') + pauseHTML(w) + '</form>' +
      '<div class="card" id="bk-abo"><div class="card-h"><h3>' + ico('user') + 'Compte et abonnement</h3></div><div class="acct-box">' + accountHTML() + '</div></div>' +
      (BK.Potes ? BK.Potes.carteReglages() : '') +
      (BK.PWA ? BK.PWA.carte() : '') +
      '<div class="card" id="bk-donnees"><div class="card-h"><h3>' + ico('data') + 'Tes données</h3></div>' +
      '<p class="hint">' + esc(donnees) + '</p>' +
      (w ? BK.Transfert.porteHTML() + BK.Transfert.lotsHTML() : '') +
      '<div class="row-btns">' +
      '<button class="btn btn-ghost btn-sm" data-act="export-json">' + ico('download') + 'Sauvegarde (JSON)</button>' +
      '<button class="btn btn-ghost btn-sm" data-act="export-csv">' + ico('file') + 'Export CSV (Excel)</button>' +
      (w ? '<button class="btn btn-ghost btn-sm" data-act="import">' + ico('undo') + 'Reprendre une sauvegarde</button>' : '') +
      (w ? '<button class="btn btn-danger btn-sm" data-act="reset">Tout effacer</button>' : '') +
      '</div><p class="hint">Ta sauvegarde (JSON) reprend tout, ancienne version du site comprise. Un transfert lit les exports des autres applis et les tableurs (CSV, Excel, OpenDocument)\u00a0: ' +
      'tu vérifies avant d\'importer. Les fichiers sont lus sur ton appareil\u00a0: seuls les paris sont enregistrés, comme ceux que tu saisis.</p></div>' +
      '<div class="card rg"><div class="card-h"><h3>' + ico('info') + 'Jouer reste un jeu</h3></div>' +
      '<p>Ce site t\'aide à suivre tes paris ; il ne prédit rien. Aucune analyse ne garantit un gain, et une bonne période peut être suivie d\'une mauvaise. ' +
      'Ne mise que ce que tu peux te permettre de perdre. Besoin d\'en parler ? <a href="https://www.joueurs-info-service.fr/" target="_blank" rel="noopener">Joueurs Info Service</a> — 09 74 75 13 13 (appel non surtaxé).</p></div>';
  }

  /* ── Fenêtre modale ───────────────────────────────────────────────────── */
  var retour = null; // l'élément qui reprend le focus à la fermeture
  function modal(titleTxt, build) {
    var m = $('bk-modal'); if (!m) return null;
    retour = null;
    m.querySelector('[data-z=mtitle]').textContent = titleTxt;
    // Un corps neuf à chaque ouverture : les écouteurs de la fenêtre d'avant partent avec l'ancien
    // (sinon un pari modifié en touchait un autre, un dépôt pouvait être noté deux fois).
    var avant = m.querySelector('[data-z=mbody]'), body = avant.cloneNode(false);
    avant.replaceWith(body);
    m.hidden = false;
    document.body.classList.add('bk-noscroll');
    if (typeof build === 'string') body.innerHTML = build; else if (build) build(body);
    m.scrollTop = 0; // une fenêtre s'ouvre toujours par le haut
    return body;
  }
  function closeModal() {
    var m = $('bk-modal'); if (!m) return;
    m.hidden = true;
    document.body.classList.remove('bk-noscroll');
    m.querySelector('[data-z=mbody]').innerHTML = '';
    if (retour && document.contains(retour)) retour.focus({ preventScroll: true });
    retour = null;
  }

  /* ── Feuille : une fenêtre par-dessus la fenêtre ──────────────────────
     Le calculateur ou la fiche d'un pari s'ouvrent sans faire perdre ce qui
     était en cours (une saisie, le détail d'un préféré). */
  var retourF = null;
  function feuille(titleTxt, build) {
    fermerFeuille();
    var depuis = document.activeElement, m = document.createElement('div');
    m.className = 'bk-modal'; m.id = 'bk-feuille';
    m.innerHTML = '<div class="bk-mbox" role="dialog" aria-modal="true" aria-label="' + esc(titleTxt) + '" tabindex="-1"><div class="bk-mhead"><h3>' + esc(titleTxt) +
      '</h3><button class="leg-x" type="button" data-act="fclose" aria-label="Fermer">' + ico('x') + '</button></div><div data-z="fbody"></div></div>';
    m.addEventListener('click', function (e) { if (e.target === m) fermerFeuille(); });
    document.body.appendChild(m);
    document.body.classList.add('bk-noscroll');
    var body = m.querySelector('[data-z=fbody]');
    if (typeof build === 'string') body.innerHTML = build; else if (build) build(body);
    m.querySelector('.bk-mbox').focus({ preventScroll: true });
    retourF = depuis;
    return body;
  }
  /** Rend true si une feuille était ouverte. */
  function fermerFeuille() {
    var m = $('bk-feuille'); if (!m) return false;
    m.remove();
    if ($('bk-modal').hidden) document.body.classList.remove('bk-noscroll');
    if (retourF && document.contains(retourF)) retourF.focus({ preventScroll: true });
    retourF = null;
    return true;
  }
  /** Une ligne qui ouvre autre chose, un interrupteur (classe .op) : fenêtres du mode potes et de la page publique. */
  function ligneOp(act, t, s, plus) { return '<button type="button" class="op" data-act="' + act + '"' + (plus || '') + '><span>' + t + '<small>' + s + '</small></span>' + ico('arrow') + '</button>'; }
  function interrupteur(act, v, on, t, s) {
    return '<button type="button" class="op" role="switch" aria-checked="' + !!on + '" data-act="' + act + '" data-v="' + v + '" data-on="' + (on ? 0 : 1) + '"><span>' + t + (s ? '<small>' + s + '</small>' : '') + '</span><i></i></button>';
  }
  /** Copie un lien. zone : là où il est écrit, pour les vieux navigateurs et pour le doigt. */
  function copier(t, zone, dit) {
    var ok = function () { toast(dit, 'ok'); };
    var main = function () {
      var s = window.getSelection(), r = document.createRange();
      try { r.selectNodeContents(zone); s.removeAllRanges(); s.addRange(r); if (document.execCommand('copy')) { ok(); return; } } catch (_) { /* rien */ }
      toast('Copie impossible ici\u00a0: garde le doigt sur le lien pour le copier.', 'info');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, main); else main();
  }
  /** Un tableau de découpage complet, titres compris. */
  function splitTable(rows) { return SPLIT_HEAD + splitRows(rows); }
  /** Courbe du gain cumulé, pari après pari. */
  function courbeGain(id, vals) {
    var haut = vals[vals.length - 1] >= 0, c = haut ? '#4ade80' : '#f87171';
    chart(id, { type: 'line', data: { labels: vals.map(function (_, i) { return i ? 'Pari ' + i : 'Départ'; }),
      datasets: [{ data: vals, borderColor: c, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, pointHitRadius: 12, pointBackgroundColor: c, tension: .25,
        fill: { target: 'origin', above: 'rgba(74,222,128,.12)', below: 'rgba(248,113,113,.12)' } }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: 'index' }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (it) { return smoney(it.parsed.y) + ' au total'; } } } },
        scales: { x: { grid: { display: false }, border: { display: false }, ticks: { autoSkip: false, maxRotation: 0, align: 'inner', callback: function (v, i, t) { return i === 0 || i === t.length - 1 ? this.getLabelForValue(v) : ''; } } },
          y: { position: 'right', grid: GRID, border: { display: false }, ticks: { maxTicksLimit: 4, padding: 8, callback: function (v) { return money(v, 0); } } } } } });
  }

  BK.UI = {
    feuille: feuille, fermerFeuille: fermerFeuille, ligneOp: ligneOp, interrupteur: interrupteur, copier: copier, splitTable: splitTable, courbeGain: courbeGain, kpi: kpi, discCard: discCard, setCourbe: setCourbe,
    choixAna: choixAna, setAnaFiltre: setAnaFiltre, anaReset: anaReset, vueAna: vueAna, histTag: histTag, listeFiltree: function () { return dernier; }, histExport: histExport,
    uniteMaj: uniteMaj, departMaj: departMaj, toast: toast, ico: ico, badge: badge, title: title, sub: sub, flagOf: flagOf, betRow: betRow, pendingLine: pendingLine,
    syncBar: syncBar, attendCompte: attendCompte, gate: gate, departPlusTard: departPlusTard, acct: acct, dash: dash, hist: hist, H: H, setHistTab: setHistTab, histReset: histReset, histFav: histFav, histSansFav: histSansFav, ana: ana, setFavSport: setFavSport,
    favDetail: favDetail, fdAxe: fdAxe, fdTri: fdTri, fdPlus: fdPlus, fdLigne: fdLigne, setAnaTab: setAnaTab, setAnaVue: setAnaVue, setMuTab: setMuTab, setMuFam: setMuFam,
    settings: settingsView, accountHTML: accountHTML, loginModal: loginModal, compteModal: compteModal, accountModal: accountModal, paywall: paywall,
    modal: modal, closeModal: closeModal, chart: chart, calGo: calGo, prixDe: prixDe, quand: quand, pauseModal: pauseModal,
    scopeBar: scopeBar, bankrollModal: bankrollModal, sansDepart: sansDepart
  };
})(window.BK = window.BK || {});
