/* ══════════════════════════════════════════════════════════════════════════
   Bankroll Manager — mode potes (BK.Potes)

   Suivre la bankroll de ses potes dans un groupe privé : le fil des paris,
   les réactions, les commentaires, « Je l'ai aussi », un classement au yield,
   et le résultat qu'un pote a déjà donné pour un pari qu'on a en commun.

   - Tout passe par UNE porte de la base (sql/potes.sql, fonction
     public.potes(geste, p)), avec la session de la personne. Qui voit quoi se
     décide LÀ-BAS : ce fichier demande et affiche. Base pas encore prête : la
     porte répond PGRST202, l'onglet dit « ouvre bientôt ».
   - Les paris montrés sont ceux du compte (abonnés et Premium). Ceux de
     l'essai gratuit restent sur l'appareil : leur auteur peut lire, réagir et
     commenter, ses potes ne voient pas ses paris.
   - Sans compte, ou pendant l'exemple du site : le groupe inventé de
     js/potes-exemple.js, avec le même affichage.
   - Rien n'est lu pour qui n'a pas de groupe, sauf s'il ouvre l'onglet.
   - Pause choisie (Réglages) : le fil se tait aussi.

   Tout texte venu d'un pote (pseudo, pari, commentaire) passe par U.esc.
   ══════════════════════════════════════════════════════════════════════════ */
(function (BK) {
  'use strict';
  var U = BK.U, S = BK.Store, UI = BK.UI, ST = BK.Stats, M = BK.Markets, esc = U.esc, ico = UI.ico;
  var NB = '\u00a0';
  var MIN = 10;                       // paris réglés dans le mois pour être classé
  var CLE = 'bk_potes_v1', CLE_INVIT = 'bk_invit_v1', CLE_ECARTS = 'bk_potes_ecarts_v1', CLE_ESSAI = 'bk_potes_essai_v1';
  var FRAIS = 60e3;                   // au-delà, ce qui est affiché est relu
  // Une couleur par personne (rouge, vert, bleu), jamais le vert ni le rouge des gains et des pertes. Le numéro est gardé dans la base.
  var COUL = [['124,176,255', 'Bleu'], ['240,166,251', 'Rose'], ['251,191,36', 'Jaune'], ['103,232,249', 'Turquoise'], ['196,181,253', 'Violet'], ['253,186,116', 'Orange'], ['226,207,174', 'Sable'], ['185,196,214', 'Gris']];
  var SIGNES = { feu: ['🔥', 'Chaud'], bravo: ['👏', 'Bravo'], rire: ['😂', 'Drôle'], dur: ['😭', 'Dur'], oeil: ['👀', 'Je regarde'] };
  var DIT = {
    reseau: 'Pas de connexion\u00a0: réessaie quand le réseau revient.',
    panne: 'Le mode potes ne répond pas\u00a0: réessaie dans un instant.',
    bientot: 'Le mode potes ouvre bientôt\u00a0: reviens dans quelques jours.',
    connexion: 'Session expirée\u00a0: reconnecte-toi.',
    exclu: 'Ton accès au mode potes est coupé.',
    profil_requis: 'Choisis d\'abord ton pseudo.',
    age_requis: 'Le mode potes est réservé aux 18 ans et plus\u00a0: coche la case.',
    regles_requises: 'Accepte les règles pour continuer.',
    pseudo_invalide: 'Pseudo refusé\u00a0: 2 à 20 caractères, sans lien ni symbole.',
    pseudo_pris: 'Quelqu\'un a déjà ce pseudo dans le groupe\u00a0: choisis-en un autre.',
    nom_invalide: 'Nom refusé\u00a0: 2 à 30 caractères, sans lien ni symbole.',
    lien_invalide: 'Ce lien ne marche plus\u00a0: demande le nouveau à ton pote.',
    groupe_introuvable: 'Ce groupe n\'existe plus, ou tu n\'en fais plus partie.',
    groupe_plein: 'Ce groupe est complet (30 personnes).',
    trop_de_groupes: 'Tu es déjà dans 10 groupes\u00a0: c\'est le maximum.',
    trop_vite: 'Doucement\u00a0: réessaie dans un petit moment.',
    reserve_createur: 'Seule la personne qui a créé le groupe peut faire ça.',
    reserve_moderateur: 'Réservé à la modération.',
    pote_introuvable: 'Cette personne n\'est plus dans le groupe.',
    pari_introuvable: 'Ce pari n\'est plus visible.',
    commentaire_introuvable: 'Ce commentaire n\'est plus là.',
    texte_invalide: 'Écris entre 1 et 280 caractères.',
    lien_interdit: 'Pas de lien ni d\'adresse de site dans les commentaires.'
  };

  /* ── État ─────────────────────────────────────────────────────────────── */
  /** Ce qu'on sait pour un compte (uid), ou pour l'exemple (ex). */
  function neuf(uid, ex) {
    return { uid: uid, ex: !!ex, etat: null, g: null, vue: 'fil', mois: '', qui: null, retour: 0,
      fils: {}, rangs: {}, gens: {}, at: {}, en: {}, rate: {}, palette: '', fen: null, tour: 0 };
  }
  var P = neuf('');
  var PORTE = { bientot: false, at: 0 };   // base pas encore prête (réponse PGRST202) ; at : dernière réponse là-dessus
  var INVIT = null;                        // invitation reçue : { code, nom, n, de, erreur }

  function EX() { return BK.PotesExemple; }
  function moi() { return P.ex ? EX().MOI : P.uid; }
  function visible() { return document.visibilityState !== 'hidden'; }
  function affiche() { var z = document.getElementById('v-potes'); return !!z && !z.hidden; }
  function lireLS(cle) { try { return JSON.parse(localStorage.getItem(cle) || 'null'); } catch (_) { return null; } }
  function ecrireLS(cle, v) { try { if (v == null) localStorage.removeItem(cle); else localStorage.setItem(cle, JSON.stringify(v)); } catch (_) { /* plein ou fermé : tant pis */ } }

  /** Compte changé, exemple ouvert ou fermé : on repart de ce qu'on sait de lui. */
  function caler() {
    var A = BK.Auth || {}, ex = S.mode === 'demo' || (A.ready && !A.user) || PORTE.bientot;
    var uid = ex ? 'exemple' : A.user ? A.user.id : '';
    if (P.uid === uid) return;
    P = neuf(uid, ex);
    if (ex) {
      P.etat = EX().repondre('etat');
      P.g = P.etat.groupes[0].id;
      return;
    }
    var c = uid && lireLS(CLE);
    if (c && c.uid === uid && c.etat) {
      P.etat = c.etat; P.g = c.g;
      if (c.g && c.fil) P.fils[c.g] = c.fil;
    }
  }
  function garder() {
    if (P.ex || !P.uid) return;
    // Pas (ou plus) de profil : rien ne reste sur l'appareil, sauf pour la modération, qui n'en a pas besoin.
    if (P.etat && !P.etat.profil && P.etat.signalements == null) { ecrireLS(CLE, null); return; }
    var f = P.fils[P.g];
    ecrireLS(CLE, { uid: P.uid, etat: P.etat, g: P.g, fil: f ? { fiche: f.fiche, cartes: f.cartes.slice(0, 15), pour: [], vu: f.vu } : null });
  }

  /* ── La porte ─────────────────────────────────────────────────────────── */
  function erreur(code, e) {
    var x = new Error(DIT[code] || DIT.panne);
    x.code = DIT[code] ? code : 'panne';
    if (x.code === 'panne') console.warn('[bk] potes', e);
    return x;
  }
  /** Les gestes qui lisent ; tous les autres changent quelque chose : une lecture partie avant date d'avant eux. */
  var LIT = /^(ouvert|invitation|etat|fil|classement|membre|commentaires)$/;
  async function appeler(geste, p) {
    var sb = BK.Auth && BK.Auth.client, r;
    if (!sb) throw erreur('panne', 'client absent');
    if (!LIT.test(geste)) P.tour++;
    try { r = await sb.rpc('potes', { geste: geste, p: p || {} }); } catch (e) { throw erreur('reseau', e); }
    if (!LIT.test(geste)) P.tour++;
    var e = r.error;
    if (!e) return r.data;
    // Fonction absente (404 PGRST202) : sql/potes.sql pas encore lancé.
    if (e.code === 'PGRST202') { PORTE = { bientot: true, at: Date.now() }; throw erreur('bientot'); }
    if (e.code === 'P0001') throw erreur(String(e.message), e);
    if (r.status === 401 || /^PGRST30/.test(String(e.code))) throw erreur('connexion', e);
    throw erreur(!r.status ? 'reseau' : 'panne', e);
  }
  /** La base est-elle prête ? Un visiteur le demande en ouvrant l'onglet : pas de compte à créer pour rien.
      Tant que c'est « bientôt », on redemande en revenant : ça s'ouvre sans recharger la page. */
  function sonder() {
    var A = BK.Auth || {}, la = PORTE;
    if (!A.ready || !affiche() || la.lit || Date.now() - la.at < 15e3 || (!la.bientot && (A.user || la.at))) return;
    la.lit = true;
    appeler('ouvert').then(function () { PORTE = { bientot: false, at: Date.now() }; U.apresAppui(dessiner); }, function () { la.lit = false; U.apresAppui(dessiner); });
  }
  /** Un geste dans le groupe affiché ; l'exemple répond sur place. */
  function geste(nom, p) {
    p = Object.assign({ groupe: P.g }, p);
    if (P.ex) { try { return Promise.resolve(EX().repondre(nom, p)); } catch (e) { return Promise.reject(erreur(e.message, e)); } }
    return appeler(nom, p);
  }

  /** Mes derniers paris d'abord : le fil les contient dès sa lecture (4 s au plus, le réseau peut manquer). */
  function envoyer() {
    if (S.mode !== 'cloud' || !S.pendingWrites()) return Promise.resolve();
    return Promise.race([Promise.resolve(S.flush()).catch(function () { /* gardé dans la file */ }), new Promise(function (r) { setTimeout(r, 4000); })]);
  }

  /** Lit une partie de l'écran, une seule lecture à la fois par partie. */
  function lire(quoi, nom, p, poser) {
    var la = P;
    if (la.ex) { poser(EX().repondre(nom, p)); la.at[quoi] = Date.now(); return Promise.resolve(true); }
    if (la.en[quoi]) return la.en[quoi];
    var tour;
    la.en[quoi] = (nom === 'fil' ? envoyer() : Promise.resolve()).then(function () { tour = la.tour; return appeler(nom, p); }).then(function (r) {
      if (la !== P) return false;                       // compte changé pendant la lecture
      la.rate[quoi] = null;
      // Réaction, commentaire, départ… faits pendant la lecture : elle les effacerait de l'écran. On relit.
      if (la.tour !== tour && quoi !== 'suite') { la.at[quoi] = 0; return false; }
      la.at[quoi] = Date.now();
      poser(r); garder();
      return true;
    }, function (e) {
      if (la !== P) return false;
      la.rate[quoi] = { code: e.code, texte: e.message, at: Date.now() };
      if (e.code === 'groupe_introuvable' || e.code === 'pote_introuvable') {
        UI.toast(e.message, 'info');
        P.qui = null;
        if (e.code === 'groupe_introuvable') { delete P.fils[P.g]; P.g = null; }
        setTimeout(lireEtat, 0);
      } else if (e.code === 'exclu' || e.code === 'profil_requis') setTimeout(lireEtat, 0);
      return false;
    }).then(function (ok) { delete la.en[quoi]; U.apresAppui(dessiner); return ok; });
    return la.en[quoi];
  }
  function poserEtat(e) {
    P.etat = e;
    var l = e.groupes || [];
    if (!l.some(function (x) { return x.id === P.g; })) { P.g = l.length ? l[0].id : null; P.qui = null; }
    pastille();
  }
  function lireEtat() { return lire('etat', 'etat', {}, poserEtat); }
  /** Le fil du groupe affiché. Marqué lu seulement si on le regarde vraiment. */
  function lireFil() {
    var g = P.g, regarde = affiche() && visible() && P.vue === 'fil' && !P.qui;
    if (!g) return Promise.resolve(false);
    return lire('fil:' + g, 'fil', { groupe: g, lu: regarde, attente: true }, function (r) {
      var avant = P.fils[g] || {};
      // « Nouveau » : par rapport à la visite d'avant, gardée tant que l'onglet reste ouvert.
      P.fils[g] = { fiche: r.groupe, cartes: r.fil, fin: r.fil.length < 15, pour: r.pour_moi || [], reponses: r.reponses || [], vu: avant.vu0 || r.vu, vu0: avant.vu0 || r.vu, exemple: r.exemple };
      var x = groupe(g);
      if (x) { x.nom = r.groupe.nom; x.n = r.groupe.membres.length; if (regarde) x.neufs = { com: 0, moi: 0, paris: 0 }; }
      pastille();
    });
  }
  function lireRang() {
    var g = P.g, m = P.mois, k = g + m;
    return lire('rang:' + k, 'classement', { groupe: g, mois: m }, function (r) { P.rangs[k] = r; });
  }
  function lireMembre() {
    var g = P.g, u = P.qui, m = P.mois, k = g + u + m;
    return lire('membre:' + k, 'membre', { groupe: g, u: u, mois: m }, function (r) { P.gens[k] = r; });
  }

  /** Ce qui manque à l'écran, ou qui date : lu. force : tout relire. */
  function completer(force) {
    if (!P.uid) return;
    var vieux = function (quoi) {
      var r = P.rate[quoi];
      if (r && !force && Date.now() - r.at < 20e3) return false;     // raté à l'instant : pas en boucle
      return force || Date.now() - (P.at[quoi] || 0) > (P.ex ? Infinity : FRAIS);
    };
    if (INVIT && !INVIT.nom && !INVIT.erreur) lireInvit();
    if (!P.etat || (vieux('etat') && !P.g)) { lireEtat(); return; }
    if (!P.g || !P.etat.profil || P.etat.profil.exclu) return;
    if (!P.fils[P.g] || vieux('fil:' + P.g)) lireFil();
    if (P.qui) { if (!P.gens[P.g + P.qui + P.mois] || vieux('membre:' + P.g + P.qui + P.mois)) lireMembre(); }
    else if (P.vue === 'rang' && (!P.rangs[P.g + P.mois] || vieux('rang:' + P.g + P.mois))) lireRang();
  }

  /* ── Petits outils d'affichage ────────────────────────────────────────── */
  function groupe(id) { return ((P.etat || {}).groupes || []).find(function (x) { return x.id === id; }) || null; }
  function fiche() { var f = P.fils[P.g]; return f ? f.fiche : null; }
  function pote(u) {
    if (u === moi()) { var pr = (P.etat || {}).profil || {}; return { u: u, pseudo: 'Toi', ini: pr.pseudo || 'Toi', couleur: pr.couleur || 0, moi: true }; }
    var x = ((fiche() || {}).membres || []).find(function (m) { return m.u === u; });
    return x || { u: u, pseudo: 'Ancien membre', couleur: 7 };
  }
  function av(x, taille) {
    var c = COUL[x.couleur] || COUL[7];
    return '<span class="av' + (taille ? ' ' + taille : '') + '" style="--c:' + c[0] + '" aria-hidden="true">' + esc((Array.from(x.ini || x.pseudo || '?')[0] || '?').toUpperCase()) + '</span>';
  }
  function liste(noms) { return noms.length < 2 ? noms.join('') : noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1]; }
  function pl(n, un, des) { return n + NB + (n > 1 ? des || un + 's' : un); }
  /** 1,5 → « 1,5 u » ; signe : « +0,85 u ». Deux décimales seulement s'il le faut. */
  function un(v, signe) {
    var r = Math.round((+v || 0) * 100) / 100, a = Math.abs(r);
    var t = a.toFixed(a % 1 === 0 ? 0 : Math.round(a * 100) % 10 ? 2 : 1).replace('.', ',') + NB + 'u';
    return (signe ? (r > 0 ? '+' : r < 0 ? '−' : '') : '') + t;
  }
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  function nomMois(ym) { return MOIS[+String(ym || '').slice(5, 7) - 1] || ''; }
  function moisAvant(ym) { return +ym.slice(5) === 1 ? (+ym.slice(0, 4) - 1) + '-12' : ym.slice(0, 5) + String(+ym.slice(5) - 1).padStart(2, '0'); }
  function semaine(jour) { return JOURS[new Date(jour + 'T12:00:00Z').getUTCDay()]; }
  function ilya(iso) {
    var t = Date.parse(iso || ''), s = (Date.now() - t) / 1000;
    if (!isFinite(t)) return '';
    if (s < 60) return 'à l\'instant';
    if (s < 3600) return 'il y a ' + Math.floor(s / 60) + NB + 'min';
    var j = U.dayDiff(U.today(t), U.today());
    if (j < 1 || s < 6 * 3600) return 'il y a ' + Math.floor(s / 3600) + NB + 'h';
    return j === 1 ? 'hier' : j < 7 ? semaine(U.today(t)) : U.fdate(U.today(t));
  }
  /** Quand se joue ce pari : « demain 21:00 », « samedi », « 12 déc. ». */
  function coup(c) {
    var d = c.sel.map(function (s) { return s.debut; }).filter(function (x) { return x > 0; }), jour = c.jour, h = '';
    if (d.length) { var q = BK.Prog.paris(Math.min.apply(null, d)); jour = q.jour; h = ' ' + q.heure; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(jour || ''))) return '';
    var n = U.dayDiff(U.today(), jour);
    return (n === 0 ? 'aujourd\'hui' : n === 1 ? 'demain' : n === -1 ? 'hier' : n > 1 && n < 7 ? semaine(jour) : U.fdate(jour)) + h;
  }
  function cleDe(c) { return c.u + '/' + c.id; }
  function bouton(act, txt, cls, plus) { return '<button type="button" class="' + (cls || 'btn btn-ghost') + '" data-act="' + act + '"' + (plus || '') + '>' + txt + '</button>'; }

  /* ── Mes paris et les leurs ───────────────────────────────────────────── */
  function cleMk(mk) {
    if (!mk || mk.type === 'other' || !M.valid(mk)) return '';
    var n = M.NEEDS[mk.type] || [];
    return [mk.type, mk.side || '', mk.ou || '', mk.line == null ? '' : +mk.line, mk.score || '', n.indexOf('yes') !== -1 ? mk.yes !== false : '', mk.dc || '', mk.par || '',
      mk.player ? M.cleJoueur(mk.player) : '', U.normName(mk.texte)].join('|');
  }
  function refDe(s) { return s.ev && s.ev.id ? 'ev:' + s.ev.id : s.mu && s.mu.id ? 'mu:' + s.mu.src + ':' + s.mu.id : ''; }
  /** Un match noté après coup (js/passes.js) n'a pas le numéro qu'il avait au programme : il se compare par ses joueurs et son jour. */
  function refSure(r) { return /^mu:\w+:p\d{8}-/.test(r || '') ? '' : r || ''; }
  /** Le même pari ? s : une de mes lignes (dans mon pari b) ; l : celle d'un pote, jour : le sien.
   *  Même match (même référence, sinon mêmes camps à un jour près, à l'endroit ou à l'envers), même marché. */
  function memePari(s, b, l, jour) {
    var ref = refSure(refDe(s)), lref = refSure(l.ref), meme = ref && lref ? ref === lref : null;
    if (meme === false && ref.slice(0, 3) === lref.slice(0, 3)) return false;
    var a = s.mu ? [s.mu.pa, s.mu.pb] : s.ev ? [s.ev.a, s.ev.b] : BK.Sports.sides(s.event), k = BK.Sports.sides(l.event), envers = false;
    if (!meme) {
      var j = s.mu && s.mu.day || s.ev && s.ev.day || b.eventDate;
      if (j && jour && Math.abs(U.dayDiff(j, jour)) > 1) return false;
      if ((BK.Sports.canon(s.sport) || b.sport) !== (BK.Sports.canon(l.sport) || l.sport)) return false;
      if (a && k) {
        var mc = BK.Prog.memeCamp, droit = mc(a[0], k[0]) && mc(a[1], k[1]);
        envers = !droit && mc(a[0], k[1]) && mc(a[1], k[0]);
        if (!droit && !envers) return false;
      } else if (!U.normName(s.event) || U.normName(s.event) !== U.normName(l.event)) return false;
    } else if (a && k && U.normName(a[0]) === U.normName(k[1]) && U.normName(a[1]) === U.normName(k[0])) envers = true;
    var x = cleMk(s.mk), y = cleMk(envers ? M.flip(l.mk) : l.mk);
    if (x || y) return x === y;
    return !!U.normName(s.pick) && U.normName(s.pick) === U.normName(l.pick) && U.normName(s.market) === U.normName(l.market);
  }
  /** Ce pari est-il déjà dans ma bankroll ? (repris d'ici, ou noté de mon côté) */
  function jeLai(c) {
    if (P.ex) return (c.avec || []).indexOf(moi()) !== -1;
    var cle = c.copie || cleDe(c);
    return S.state.bets.some(function (b) {
      if (b.copie === cle || b.copie === cleDe(c)) return true;
      if (b.selections.length !== c.sel.length || (c.jour && b.eventDate && Math.abs(U.dayDiff(b.eventDate, c.jour)) > 1)) return false;
      return c.sel.every(function (l) { return b.selections.some(function (s) { return memePari(s, b, l, c.jour); }); });
    });
  }

  /** Mes lignes en attente dont un pote a déjà donné le résultat. Deux potes qui ne disent
   *  pas la même chose, ou un match de tennis qui se règle tout seul : on ne propose rien. */
  function reponses() {
    var f = P.fils[P.g], out = [], ecarts = lireLS(CLE_ECARTS) || [];
    if (P.ex) return f && f.exemple ? [f.exemple] : [];
    if (!f || !f.reponses || !f.reponses.length || !S.canWrite()) return out;
    S.state.bets.forEach(function (b) {
      if (b.status !== 'pending' || b.betType === 'systeme') return;
      b.selections.forEach(function (s, i) {
        if (s.result !== 'pending' || (BK.Caps.autoSettle && BK.Settle.matchDe(s) && !BK.Settle.tarde(s))) return;
        var l = f.reponses.filter(function (r) { return memePari(s, b, r, r.jour) && (b.selections.length === 1 || /^(won|lost|void)$/.test(r.result)); });
        if (!l.length || l.some(function (r) { return r.result !== l[0].result; })) return;
        var k = (refDe(s) || U.normName(s.event)) + '|' + (cleMk(s.mk) || U.normName(s.pick)) + '|' + l[0].result;
        if (ecarts.indexOf(k) !== -1) return;
        var o = out.find(function (x) { return x.k === k; });
        if (!o) out.push(o = { k: k, sel: s, bet: b, res: l[0].result, qui: [], cibles: [] });
        l.forEach(function (r) { if (o.qui.indexOf(r.u) === -1) o.qui.push(r.u); });
        o.cibles.push({ id: b.id, i: i });
      });
    });
    return out.slice(0, 3);
  }
  /** Les paris réglés par cette réponse : [{id, patch}], rien n'est écrit. */
  function patchs(o) {
    var t = new Date().toISOString(), par = {};
    o.cibles.forEach(function (c) { (par[c.id] = par[c.id] || []).push(c.i); });
    return Object.keys(par).map(function (id) {
      var b = S.state.bets.find(function (x) { return x.id === id; });
      if (!b) return null;
      var sels = b.selections.map(function (s, i) {
        if (par[id].indexOf(i) === -1) return s;
        var x = Object.assign({}, s, { result: o.res, settle: { by: 'pote', at: t, score: '', date: b.eventDate } });
        delete x.review;
        return x;
      });
      var agg = BK.Settle.aggregate(b, sels), patch = { selections: sels };
      if (agg) Object.assign(patch, { status: agg.status, settledOdds: agg.odds || null, settledAt: t, manualLock: false });
      return { id: id, patch: patch, bet: b };
    }).filter(Boolean);
  }

  /* ── Une carte du fil ─────────────────────────────────────────────────── */
  function moment(c) {
    if (c.live) return '<span class="avant ap" title="Pari pris pendant le match">En direct</span>';
    if (c.quand === 'avant') return '<span class="avant" title="Enregistré avant le début, et pas modifié depuis">' + ico('check') + 'Avant match</span>';
    if (c.quand === 'relie') return '<span class="avant ap" title="Enregistré avant le début, écrit à la main ; son match a été ajouté au pari ensuite">Match ajouté après le début</span>';
    if (c.quand === 'modifie') return '<span class="avant ap" title="Le pari a changé après le début du match">Modifié après le début</span>';
    if (c.quand === 'apres') return '<span class="avant ap" title="Enregistré une fois le match commencé">Noté après le début</span>';
    return '';
  }
  function cote(v) { return v > 1 ? '@' + U.odds(v) : ''; }
  function euros(v, c, signe) { return signe ? U.signMoney(v, c.eur.cur) : U.money(v, c.eur.cur, v % 1 ? 2 : 0); }
  /** À droite du pari : cote et mise en attente ; ensuite, ce qu'il a rapporté. */
  function droite(c) {
    var e = c.eur || {};
    if (c.st === 'pending') {
      return (c.cote > 1 ? '<span>' + cote(c.cote) + '</span>' : '') + (c.mise > 0 ? '<small>' + un(c.mise) + (c.fb ? ' offerte' : '') + '</small>' : '') + (e.mise > 0 ? '<small>' + euros(e.mise, c) + '</small>' : '');
    }
    return (c.gain != null ? '<span class="' + U.cls(c.gain) + '">' + un(c.gain, true) + '</span>' : '') +
      (e.gain != null ? (c.gain != null ? '<small>' + euros(e.gain, c, true) + '</small>' : '<span class="' + U.cls(e.gain) + '">' + euros(e.gain, c, true) + '</span>') : '') + UI.badge(c.st);
  }
  function lignes(c) {
    if (c.sel.length < 2) return '';
    var n = c.sel.length > 5 ? 4 : c.sel.length;
    return '<ul class="pt-l">' + c.sel.slice(0, n).map(function (s) {
      var r = { won: ['✓', 'pos', 'gagné'], lost: ['✗', 'neg', 'perdu'], void: ['↩', 'flat', 'remboursé'] }[s.result];
      return '<li><span aria-hidden="true">' + BK.Sports.icon(BK.Sports.canon(s.sport) || 'Autre') + '</span><span><b>' + esc(s.pick || s.event || 'Pari') + '</b>' + (s.event && s.event !== s.pick ? ' <small>' + esc(s.event) + '</small>' : '') + '</span>' +
        (r ? '<i class="' + r[1] + '" role="img" aria-label="' + r[2] + '">' + r[0] + '</i>' : s.odds > 1 ? '<em>' + U.odds(s.odds) + '</em>' : '') + '</li>';
    }).join('') + (n < c.sel.length ? '<li class="dim">et ' + (c.sel.length - n) + ' autres lignes</li>' : '') + '</ul>';
  }
  function titreDe(c) { return UI.title({ selections: c.sel }); }
  function corpsPari(c) {
    var combi = c.sel.length > 1, regle = c.st !== 'pending';
    var bas = [combi ? c.comp : UI.sub({ selections: c.sel, competition: c.comp }), coup(c), regle ? [cote(c.cote), c.mise > 0 ? un(c.mise) : ''].filter(Boolean).join(', ') : '', c.book || ''].filter(Boolean);
    return '<div class="pt-b"><span class="flag" aria-hidden="true">' + (combi && c.sport === BK.Sports.MULTI ? '🧩' : BK.Sports.icon(BK.Sports.canon(c.sport) || 'Autre')) + '</span>' +
      '<div><b>' + esc(titreDe(c)) + '</b><small>' + esc(bas.join(' · ')) + '</small></div><div class="pt-r">' + droite(c) + '</div>' + lignes(c) + '</div>';
  }
  /** « Inès l'a aussi », « Inès et toi l'avez aussi ». */
  function avecQui(c, mien) {
    var l = (c.avec || []).filter(function (u) { return u !== moi(); }).map(function (u) { return pote(u).pseudo; });
    if (mien && c.u !== moi()) return l.length ? liste(l.slice(0, 2).concat('toi')) + ' l\'avez aussi' : 'tu l\'as aussi';
    return !l.length ? '' : l.length > 3 ? l.length + ' l\'ont aussi' : liste(l) + (l.length > 1 ? ' l\'ont aussi' : ' l\'a aussi');
  }
  function reactions(c, at) {
    var re = c.re || [], mienne = c.u === moi(), ouverte = P.palette === cleDe(c);
    // Un geste suffit : l'encouragement qui va avec le résultat, les autres derrière le « + ».
    var vite = c.st === 'won' || c.st === 'halfwon' ? 'bravo' : c.st === 'lost' || c.st === 'halflost' ? 'dur' : 'feu';
    var signe = function (s, n, on) {
      return '<button type="button" class="re" data-act="pt-signe" data-s="' + s + '"' + at + ' aria-pressed="' + on + '" aria-label="' + SIGNES[s][1] + (n ? ', ' + n : '') + '">' + SIGNES[s][0] + (n ? '<span>' + n + '</span>' : '') + '</button>';
    };
    var h = re.filter(function (r) { return SIGNES[r.s]; }).map(function (r) { return signe(r.s, r.n, !!r.moi); }).join('');
    if (!mienne && !re.some(function (r) { return r.s === vite || r.moi; })) h = signe(vite, 0, false) + h;
    h += '<button type="button" class="re" data-act="pt-plus"' + at + ' aria-expanded="' + ouverte + '" aria-label="Choisir une réaction">' + ico(ouverte ? 'x' : 'smile') + '</button>';
    return { boutons: h, palette: !ouverte ? '' : '<div class="pal" role="group" aria-label="Réactions">' + Object.keys(SIGNES).map(function (s) {
      var r = re.find(function (x) { return x.s === s; });
      return signe(s, 0, !!(r && r.moi));
    }).join('') + '</div>' };
  }
  function carte(c) {
    var x = pote(c.u), at = ' data-u="' + esc(c.u) + '" data-id="' + esc(c.id) + '"', f = P.fils[P.g] || {}, mien = !x.moi && jeLai(c), regle = c.st !== 'pending';
    var r = reactions(c, at), avec = avecQui(c, mien), d = c.der;
    var neuf = f.vu0 && Date.parse(c.le) > Date.parse(f.vu0) && !x.moi;
    var droit = x.moi ? bouton('pt-cacher', ico('lock') + 'Cacher', 'moi discret', at)
      : regle ? (mien ? '<span class="moi fait">' + ico('check') + 'Toi aussi</span>' : '')
      : mien ? '<span class="moi fait">' + ico('check') + 'Dans tes paris</span>' : bouton('pt-aussi', ico('plus') + 'Je l\'ai aussi', 'moi', at);
    return '<article class="card pt" data-k="' + esc(cleDe(c)) + '"><div class="pt-h">' +
      '<button type="button" class="lien" data-act="pt-qui" data-u="' + esc(c.u) + '">' + av(x) + '<span class="qui"><b>' + esc(x.pseudo) + (neuf ? '<i class="neuf" role="img" aria-label="Nouveau"></i>' : '') + '</b>' +
      '<span>' + (regle && c.regle ? 'réglé ' : '') + ilya(c.le) + (avec ? ' · ' + esc(avec) : '') + '</span></span></button>' + moment(c) + '</div>' + corpsPari(c) +
      '<div class="pt-a">' + r.boutons + '<button type="button" class="re" data-act="pt-com"' + at + ' aria-label="' + (c.nc ? pl(c.nc, 'commentaire') : 'Commenter') + '">' + ico('chat') + (c.nc ? '<span>' + c.nc + '</span>' : '') + '</button>' + droit + '</div>' + r.palette +
      (d ? '<button type="button" class="der" data-act="pt-com"' + at + '>' + av(pote(d.u), 'p') + '<span><b>' + esc(pote(d.u).pseudo) + '</b> ' + esc(d.t) + '</span></button>' : '') + '</article>';
  }

  /* ── Le fil ───────────────────────────────────────────────────────────── */
  function reponseHTML(o) {
    var l = P.ex ? [] : patchs(o), noms = liste(o.qui.map(function (u) { return pote(u).pseudo; })), b = o.bet, s = o.sel;
    var regles = l.filter(function (x) { return x.patch.status; });
    var gain = P.ex ? o.gain : regles.reduce(function (t, x) { return t + ST.betProfit(Object.assign({}, x.bet, x.patch)); }, 0);
    var dit = { won: 'gagné', lost: 'perdu', void: 'remboursé', halfwon: 'à moitié gagné', halflost: 'à moitié perdu' }[o.res];
    var combi = !P.ex && b.selections.length > 1, k = ' data-k="' + esc(o.k) + '"';
    return '<section class="card regle" aria-label="Résultat donné par un pote"><h3>' + ico('zap') + '<span>' + esc(noms) + (o.qui.length > 1 ? ' ont' : ' a') + ' déjà répondu pour toi</span>' +
      '<button type="button" class="leg-x" data-act="pt-ecarter"' + k + ' aria-label="Ne plus proposer">' + ico('x') + '</button></h3>' +
      '<p><b>' + esc(s.pick || s.event) + '</b>\u00a0: ' + dit + (s.event && s.event !== s.pick ? ' (' + esc(s.event) + ')' : '') + '. ' +
      (combi ? 'C\'est une ligne de ton combiné.' : 'Tu as le même pari en attente\u00a0: un geste, et il est réglé.') + '</p>' +
      '<div class="row-btns">' + bouton('pt-regler', ico('check') + 'Valider' + (P.ex || regles.length ? ', ' + esc(P.ex ? un(gain, true) : U.signMoney(gain, S.state.settings.currency)) : ''), 'btn btn-primary btn-sm', k) +
      (P.ex || BK.Score.aRegler(b) ? bouton('pt-verif', 'Vérifier le score', 'btn btn-ghost btn-sm', ' data-id="' + esc(b ? b.id : '') + '"') : '') + '</div></section>';
  }
  function pourMoi(f) {
    var l = (f.pour || []).filter(function (x) { return !f.vu0 || Date.parse(x.le) > Date.parse(f.vu0); });
    if (!l.length) return '';
    return '<section class="card pm"><div class="card-h"><h3>' + ico('chat') + 'On te répond</h3></div>' + l.map(function (x) {
      return '<button type="button" class="der" data-act="pt-com" data-u="' + esc(x.pu) + '" data-id="' + esc(x.id) + '">' + av(pote(x.u), 'p') +
        '<span><b>' + esc(pote(x.u).pseudo) + '</b> sur «\u00a0' + esc(x.titre) + '\u00a0»<small>' + esc(x.t) + '</small></span></button>';
    }).join('') + '</section>';
  }
  function filHTML(f) {
    var seul = f.fiche.membres.length < 2, h = '';
    if (!P.ex && seul) {
      h += '<section class="card appel"><h3>Il manque tes potes</h3><p>Envoie-leur le lien\u00a0: ils entrent en une minute, et c\'est gratuit pour lire, réagir et commenter.</p>' +
        '<div class="row-btns">' + bouton('pt-inviter', ico('send') + 'Envoyer le lien', 'btn btn-primary') + '</div></section>';
    }
    // Essai gratuit : ses paris restent sur l'appareil, autant le dire tout de suite.
    if (!P.ex && S.mode !== 'cloud' && !lireLS(CLE_ESSAI)) {
      h += '<section class="card note"><p>' + ico('info') + '<span><b>Tes potes ne voient pas encore tes paris.</b> Ceux de l\'essai gratuit restent sur cet appareil. Avec l\'abonnement (' + esc(BK.CONF.PRIX) + ') ou MatchUp Premium, ils arrivent dans le fil.</span></p>' +
        '<div class="row-btns">' + bouton('subscribe', 'Voir l\'abonnement', 'btn btn-ghost btn-sm') + bouton('pt-essai-ok', 'Plus tard', 'lnk muted') + '</div></section>';
    }
    h += reponses().map(reponseHTML).join('') + pourMoi(f);
    if (!f.cartes.length) {
      h += '<div class="empty"><div class="empty-ico">' + ico('users') + '</div><h3>Rien dans le fil pour l\'instant</h3><p>' +
        (S.mode === 'cloud' ? 'Le prochain pari noté par toi ou par un pote s\'affichera ici.' : 'Le prochain pari noté par un pote s\'affichera ici.') + '</p>' +
        '<div class="empty-cta"><button type="button" class="btn btn-ghost" data-act="go" data-view="add">' + ico('plus') + 'Ajouter un pari</button></div></div>';
    } else {
      h += f.cartes.map(carte).join('') + (f.fin ? '' : '<div class="suite">' + bouton('pt-suite', P.en.suite ? '<span class="spin"></span>Chargement…' : 'Voir les paris d\'avant', 'btn btn-ghost') + '</div>');
    }
    return h;
  }

  /* ── Le classement ────────────────────────────────────────────────────── */
  function moisHTML() {
    var ce = U.today().slice(0, 7);
    return '<div class="scope mois" role="group" aria-label="Mois">' + [['', ce], ['avant', moisAvant(ce)]].map(function (m) {
      return '<button type="button" data-act="pt-mois" data-v="' + m[0] + '" aria-pressed="' + (P.mois === m[0]) + '">' + nomMois(m[1]) + '</button>';
    }).join('') + '</div>';
  }
  function reussite(x) {
    return (x.d ? pl(x.g, 'gagné') + ' sur ' + x.d : x.n ? pl(x.n, 'remboursé') : 'aucun pari réglé') + (x.r ? ' · ' + pl(x.r, 'pas réglé', 'pas réglés') : '');
  }
  function rangHTML() {
    var r = P.rangs[P.g + P.mois];
    if (!r) return moisHTML() + attente('rang:' + P.g + P.mois);
    var classe = function (x) { return x.n >= MIN && x.y != null; };
    var l = r.lignes.slice().sort(function (a, b) { return classe(b) - classe(a) || (classe(a) ? b.y - a.y : b.n - a.n) || (pote(a.u).pseudo < pote(b.u).pseudo ? -1 : 1); });
    var max = Math.max.apply(null, l.filter(classe).map(function (x) { return Math.abs(x.y); }).concat(1));
    var muets = ((fiche() || {}).membres || []).filter(function (m) { return !m.invisible && !r.lignes.some(function (x) { return x.u === m.u; }); });
    return moisHTML() + '<section class="card rang"><div class="card-h"><h3>' + ico('trophy') + nomMois(r.mois) + '</h3><span class="hint">au yield</span></div>' + l.map(function (x, i) {
      var ok = classe(x), g = pote(x.u), c = U.pcls(x.y);
      return '<button type="button" class="rg-l' + (ok ? i === 0 ? ' un' : '' : ' peu') + '" data-act="pt-qui" data-u="' + esc(x.u) + '"><span class="n">' + (ok ? i + 1 : '–') + '</span>' + av(g) +
        '<span class="qui"><b>' + esc(g.pseudo) + '</b><span>' + reussite(x) + '</span></span><span class="y ' + (ok ? c : 'flat') + '">' + (ok ? U.pct(x.y) : '—') + '</span>' +
        (ok ? '<span class="barre"><i class="' + c + '" style="width:' + Math.max(4, Math.abs(x.y) / max * 100).toFixed(0) + '%"></i></span>' : '') + '</button>';
    }).join('') + '<p class="hint">Classé à partir de ' + MIN + ' paris réglés dans le mois, jamais sur l\'argent gagné. Tous les paris comptent, même cachés\u00a0: on ne trie pas ses résultats.' +
      (muets.length ? ' ' + esc(liste(muets.map(function (m) { return pote(m.u).pseudo; }))) + (muets.length > 1 || pote(muets[0].u).moi ? ' ne ' + (muets.length > 1 ? 'partagent' : 'partages') : ' ne partage') + ' pas ' + (muets.length > 1 ? 'leurs' : pote(muets[0].u).moi ? 'tes' : 'ses') + ' résultats.' : '') + '</p></section>' + (P.mois ? '' : semaineHTML(r.semaine));
  }
  function semaineHTML(l) {
    if (!l || !l.length) return '';
    var t = l.reduce(function (a, x) { return { n: a.n + x.n, g: a.g + x.g, d: a.d + x.d, mise: a.mise + x.mise, gain: a.gain + x.gain }; }, { n: 0, g: 0, d: 0, mise: 0, gain: 0 });
    var best = l.slice().sort(function (a, b) { return b.gain - a.gain; })[0], y = t.mise > 0 && t.n >= ST.MIN_PCT ? t.gain / t.mise * 100 : null;
    return '<section class="card semaine"><div class="card-h"><h3>' + ico('calendar') + 'Les 7 derniers jours</h3></div><div class="tiers"><div><span>Paris réglés</span><b>' + t.n + '</b></div><div><span>Gagnés</span><b>' + t.g + (t.d ? '<small> / ' + t.d + '</small>' : '') + '</b></div>' +
      '<div><span>Yield</span><b class="' + U.pcls(y) + '">' + U.pct(y) + '</b></div></div>' +
      (l.length > 1 && best.gain > 0.004 ? '<p>Meilleure semaine\u00a0: <b>' + esc(best.u === moi() ? 'toi' : pote(best.u).pseudo) + '</b>, ' + pl(best.g, 'gagné') + ' sur ' + best.d + ' (' + un(best.gain, true) + ').</p>' : '') + '</section>';
  }

  /* ── Le profil d'une personne ─────────────────────────────────────────── */
  function courbe(pts) {
    pts = [0].concat(pts);
    var W = 320, H = 120, g = 4, d = 58, h = 10, b = 12, mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts);
    var X = function (i) { return g + i / (pts.length - 1) * (W - g - d); }, Y = function (v) { return h + (mx - v) / (mx - mn || 1) * (H - h - b); };
    var l = pts.map(function (v, i) { return X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }).join(' L'), f = pts[pts.length - 1], c = f < 0 ? '#f87171' : '#4ade80', y0 = Y(0).toFixed(1), xf = X(pts.length - 1);
    return '<svg class="courbe" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gains du mois en unités, pari après pari\u00a0: ' + un(f, true) + '"><defs><linearGradient id="ptc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c + '" stop-opacity=".26"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="M' + X(0) + ' ' + y0 + 'H' + (W - d) + '" stroke="rgba(255,255,255,.16)" stroke-width="1"/><path d="M' + l + ' L' + xf.toFixed(1) + ' ' + y0 + ' L' + X(0) + ' ' + y0 + 'Z" fill="url(#ptc)"/>' +
      '<path d="M' + l + '" fill="none" stroke="' + c + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="' + xf.toFixed(1) + '" cy="' + Y(f).toFixed(1) + '" r="4.5" fill="' + c + '" stroke="#121217" stroke-width="2"/>' +
      '<text x="' + (W - d + 9) + '" y="' + (Y(f) + 4).toFixed(1) + '" fill="#f2f2f4" font-size="12.5" font-weight="800">' + un(f, true) + '</text></svg>';
  }
  function depuis(m) {
    if (m.chef) return m.moi ? 'tu as créé le groupe' : 'a créé le groupe';
    var d = U.today(Date.parse(m.depuis)), j = U.dayDiff(d, U.today());
    return 'dans le groupe depuis ' + (j < 1 ? 'aujourd\'hui' : j < 7 ? semaine(d) : nomMois(d).toLowerCase() + (j > 300 ? ' ' + d.slice(0, 4) : ''));
  }
  function profilHTML() {
    var u = P.qui, x = pote(u), r = P.gens[P.g + u + P.mois], f = fiche() || { nom: '' }, self = !!x.moi;
    var tete = bouton('pt-retour', ico('chev') + 'Retour', 'retour') +
      '<div class="pf">' + av(x, 'g') + '<div><h2>' + esc(self ? x.ini : x.pseudo) + '</h2><p>' + esc(f.nom + (r ? ' · ' + depuis({ chef: r.chef, depuis: r.depuis, moi: self }) : '')) + '</p></div></div>' +
      '<div class="deux">' + (self ? bouton('pt-part', ico('lock') + 'Mon partage') + bouton('pt-profil', ico('user') + 'Modifier mon profil') : bouton('pt-souci', 'Bloquer ou signaler', 'btn btn-ghost btn-sm', ' data-u="' + esc(u) + '"')) + '</div>';
    if (!r) return tete + attente('membre:' + P.g + u + P.mois);
    var h = '', peu = r.n < MIN || r.y == null;
    if (!r.partage) h = '<section class="card"><p class="prive">' + ico('lock') + '<span>' + (self ? 'Tu ne partages pas tes paris avec ce groupe.' : esc(x.pseudo) + ' ne partage pas ses paris avec ce groupe.') + '</span></p></section>';
    else {
      if (r.stats) {
        h += moisHTML() + '<div class="kpis"><div class="kpi"><div class="kpi-l">Yield</div><div class="kpi-v ' + (peu ? 'flat' : U.pcls(r.y)) + '">' + (peu ? '—' : U.pct(r.y)) + '</div><div class="kpi-s">' + (peu ? 'à partir de ' + MIN + ' paris réglés' : pl(r.n, 'pari réglé', 'paris réglés')) + '</div></div>' +
          '<div class="kpi"><div class="kpi-l">Réussite</div><div class="kpi-v">' + (!r.d ? '—' : peu ? r.g + '/' + r.d : U.fr(r.g / r.d * 100, 0) + NB + '%') + '</div><div class="kpi-s">' + reussite(r) + '</div></div></div>';
        if (r.courbe && r.courbe.length > 1) h += '<section class="card"><div class="card-h"><h3>' + ico('trend') + nomMois(r.mois) + ' en unités</h3></div>' + courbe(r.courbe) + '</section>';
        if (r.sports && r.sports.length) {
          h += '<section class="card"><div class="card-h"><h3>' + ico('target') + (self ? 'Tes' : 'Ses') + ' sports</h3></div><div class="tiers sp">' + r.sports.slice(0, 3).map(function (s) {
            return '<div><span>' + BK.Sports.icon(BK.Sports.canon(s.s) || 'Autre') + ' ' + esc(s.s) + '</span><b>' + s.n + '<small> ' + (s.n > 1 ? 'paris' : 'pari') + '</small></b></div>';
          }).join('') + '</div></section>';
        }
      }
      if (r.fil.length) h += '<h3 class="st">Derniers paris</h3>' + r.fil.map(carte).join('');
      else h += '<p class="emptyline">Aucun pari montré ces 30 derniers jours.</p>';
      var cache = [r.unites ? '' : 'ses cotes et ses mises', r.stats ? '' : 'ses résultats du mois', r.euros ? '' : 'ses montants en euros'].filter(Boolean);
      h += '<section class="card"><p class="prive">' + ico('lock') + '<span>' + (self ? 'C\'est ce que tes potes voient de toi. Tu changes tout dans «\u00a0Mon partage\u00a0».'
        : cache.length ? esc(x.pseudo) + ' garde pour ' + 'soi ' + liste(cache) + '.' : esc(x.pseudo) + ' partage tout, même ses montants.') + '</span></p></section>';
    }
    return tete + h;
  }

  /* ── Écrans sans groupe ───────────────────────────────────────────────── */
  function attente(quoi) {
    var r = P.rate[quoi];
    if (!r || P.en[quoi]) return '<div class="empty attente" role="status"><div class="empty-ico"><span class="spin"></span></div><h3>Chargement…</h3></div>';
    return '<div class="empty attente" role="status"><div class="empty-ico">' + ico('refresh') + '</div><h3>Pas de réponse</h3><p>' + esc(r.texte) + '</p>' +
      '<div class="empty-cta">' + bouton('pt-relire', ico('refresh') + 'Réessayer', 'btn btn-primary') + '</div></div>';
  }
  /** L'invitation reçue, tant qu'on n'est pas entré. etape : 'compte' | 'pseudo' | 'pret'. */
  function invitHTML(etape) {
    if (!INVIT) return '';
    if (INVIT.erreur) {
      return '<section class="card invit"><h2>Invitation</h2><p>' + esc(DIT[INVIT.erreur] || DIT.lien_invalide) + '</p><div class="row-btns">' +
        (INVIT.erreur === 'pseudo_pris' ? bouton('pt-profil', 'Changer de pseudo', 'btn btn-primary') : '') + bouton('pt-invit-non', 'OK', 'btn btn-ghost') + '</div></section>';
    }
    if (!INVIT.nom) return '<section class="card invit"><h2>Invitation</h2><p><span class="spin"></span> On ouvre ton invitation…</p></section>';
    return '<section class="card invit"><div class="empty-ico">' + ico('users') + '</div><h2>' + (INVIT.de ? esc(INVIT.de) + ' t\'invite dans' : 'Tu es invité dans') + ' «\u00a0' + esc(INVIT.nom) + '\u00a0»</h2>' +
      '<p>' + (INVIT.n > 1 ? INVIT.n + ' potes y suivent leurs paris' : 'Pour suivre vos paris') + ' ensemble\u00a0: le fil, les commentaires, le classement. Groupe privé, on n\'entre qu\'avec le lien.</p>' +
      (etape === 'compte' ? '<div class="row-btns">' + bouton('pt-compte', 'Créer mon compte gratuit', 'btn btn-primary') + bouton('pt-login', 'J\'ai déjà un compte') + '</div><p class="hint">Un e-mail, un mot de passe, et tu y es. 18 ans et plus.</p>'
        : etape === 'pseudo' ? '' : '<div class="row-btns">' + bouton('pt-entrer', 'Rejoindre le groupe', 'btn btn-primary') + bouton('pt-invit-non', 'Non merci', 'btn btn-ghost') + '</div>') + '</section>';
  }
  var ENTETE = '<div class="ex-h"><b>Un exemple</b><span>personnes et paris inventés, rien n\'est enregistré</span></div>';
  function presentationHTML() {
    var bientot = PORTE.bientot, tete;
    var connu = !!(BK.Auth && BK.Auth.user);              // compte connecté, exemple du site ouvert
    if (INVIT && !bientot && !connu) tete = invitHTML('compte');
    else {
      var pts = [['chat', 'Le fil du groupe', 'Qui joue quoi, à quelle cote, et comment ça finit. Tu réagis, tu commentes.'], ['plus', '«\u00a0Je l\'ai aussi\u00a0»', 'Le pari d\'un pote passe dans ta bankroll, sans rien retaper.'],
        ['trophy', 'Un classement au yield', 'Jamais à l\'argent gagné\u00a0: les euros restent cachés, on compare en unités.']];
      tete = '<section class="card invit"><h2>Suis la bankroll de tes potes</h2><p>Un groupe privé, entre vous. On n\'y entre qu\'avec ton lien.</p><ul class="pts">' + pts.map(function (x) {
        return '<li>' + ico(x[0]) + '<span><b>' + x[1] + '</b>' + x[2] + '</span></li>';
      }).join('') + '</ul>' + (bientot ? '<p class="soon">' + ico('clock') + '<span><b>Ça ouvre bientôt.</b> En attendant, touche à tout dans l\'exemple juste en dessous.</span></p>'
        : connu ? '' : '<div class="row-btns">' + bouton('pt-compte', 'Créer mon groupe', 'btn btn-primary') + bouton('pt-login', 'J\'ai déjà un compte') + '</div><p class="hint">Lire, réagir et commenter, c\'est gratuit\u00a0: il faut juste un compte, et 18 ans ou plus.</p>') + '</section>';
    }
    return tete;
  }
  function champsProfil(p, neufProfil) {
    return '<label class="f"><span>Pseudo</span><input name="pseudo" maxlength="20" autocomplete="nickname" autocapitalize="words" spellcheck="false" value="' + esc(p.pseudo || '') + '" placeholder="Ex.\u00a0: Lucas"></label>' +
      '<fieldset class="couls"><legend>Ta couleur</legend>' + COUL.map(function (c, i) {
        return '<label style="--c:' + c[0] + '"><input type="radio" name="couleur" value="' + i + '"' + (i === p.couleur ? ' checked' : '') + ' aria-label="' + c[1] + '"><i></i></label>';
      }).join('') + '</fieldset>' +
      (neufProfil ? '<label class="cgv"><input type="checkbox" name="majeur"> <span>J\'ai 18 ans ou plus.</span></label>' +
        '<label class="cgv"><input type="checkbox" name="regles"> <span>J\'accepte les <a href="cgv.html#potes" target="_blank" rel="noopener">règles du mode potes</a>\u00a0: du respect, pas de pub, pas de pronos vendus.</span></label>' : '') +
      '<div data-z="msg" class="loginmsg" role="alert"></div>';
  }
  function sansProfilHTML() {
    return invitHTML('pseudo') + '<form class="card bk-form" data-form="pt-profil" novalidate autocomplete="off"><h2 class="ti">Ton nom dans le groupe</h2>' +
      champsProfil({ pseudo: '', couleur: Math.abs(U.normName(P.uid).length * 7 + P.uid.charCodeAt(0)) % 8 }, true) +
      '<div class="form-end"><button type="submit" class="btn btn-primary">' + (INVIT && INVIT.nom ? 'Rejoindre le groupe' : 'Continuer') + '</button></div>' +
      '<p class="hint">Tes potes verront tes paris, tes cotes, tes mises en unités et ton yield. Tes notes restent à toi, tes montants en euros aussi. Tu règles tout ça ensuite.</p></form>';
  }
  function formsGroupe() {
    return '<form class="card bk-form" data-form="pt-creer" novalidate autocomplete="off"><h2 class="ti">Crée ton groupe</h2><label class="f"><span>Nom du groupe</span><input name="nom" maxlength="30" placeholder="Ex.\u00a0: Les Frérots"></label>' +
      '<div data-z="msg" class="loginmsg" role="alert"></div><div class="form-end"><button type="submit" class="btn btn-primary">' + ico('users') + 'Créer le groupe</button></div><p class="hint">Tu reçois un lien à envoyer à tes potes\u00a0: sans lui, personne n\'entre.</p></form>' +
      '<form class="card bk-form" data-form="pt-rejoindre" novalidate autocomplete="off"><h2 class="ti">On t\'a envoyé un lien\u00a0?</h2><label class="f"><span>Colle-le ici</span><input name="lien" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://…#rejoindre-…"></label>' +
      '<div data-z="msg" class="loginmsg" role="alert"></div><div class="form-end"><button type="submit" class="btn btn-ghost">Rejoindre</button></div></form>';
  }
  function excluHTML() {
    return '<div class="empty"><div class="empty-ico">' + ico('lock') + '</div><h3>Ton accès au mode potes est coupé</h3><p>Un signalement a été retenu contre ton compte. Le reste du site marche normalement. Tu penses que c\'est une erreur\u00a0? Écris à <a href="mailto:contact@matchup-tennis.fr">contact@matchup-tennis.fr</a>.</p></div>';
  }
  function pauseHTML(p) {
    return '<div class="empty"><div class="empty-ico">' + ico('pause') + '</div><h3>Tu es en pause</h3><p>Le fil de tes potes aussi, jusqu\'au ' + esc(UI.quand(p.fin)) + '. Rien n\'est perdu\u00a0: tu le retrouveras à la fin.</p>' +
      '<p class="hint">Besoin d\'en parler\u00a0? <a href="https://www.joueurs-info-service.fr/" target="_blank" rel="noopener">Joueurs Info Service</a>, 09 74 75 13 13 (appel non surtaxé).</p></div>';
  }

  /* ── L'écran du groupe ────────────────────────────────────────────────── */
  function groupeHTML() {
    var l = P.etat.groupes, x = groupe(P.g), f = P.fils[P.g], h = '';
    if (l.length > 1 || (!P.ex && INVIT)) {
      h += '<div class="scope gr" role="group" aria-label="Groupe affiché">' + l.map(function (g) {
        var n = g.neufs || {}, neuf = g.id !== P.g && (n.com || n.paris);
        return '<button type="button" data-act="pt-g" data-g="' + esc(g.id) + '" aria-pressed="' + (g.id === P.g) + '">' + esc(g.nom) + (neuf ? '<i class="neuf" role="img" aria-label="Du nouveau"></i>' : '') + '</button>';
      }).join('') + '</div>';
    }
    if (P.qui && f) return h + profilHTML();
    var gens = f ? f.fiche.membres.filter(function (m) { return !m.invisible; }) : [], moiD = gens.filter(function (m) { return m.u === moi(); }).concat(gens.filter(function (m) { return m.u !== moi(); }));
    h += '<div class="ph"><div><h2>' + esc(x.nom) + '</h2><p>' + (x.n > 1 ? x.n + ' potes' : 'Toi, pour l\'instant') + ' · groupe privé</p></div>' +
      '<button type="button" class="rond" data-act="pt-groupe" aria-label="Réglages du groupe">' + ico('dots') + '</button></div>';
    if (!f) return h + attente('fil:' + P.g);
    h += '<div class="gens">' + moiD.map(function (m) {
      return '<button type="button" data-act="pt-qui" data-u="' + esc(m.u) + '">' + av(pote(m.u), 'm') + '<span>' + esc(pote(m.u).pseudo) + '</span></button>';
    }).join('') + '<button type="button" data-act="pt-inviter"><span class="av m plus" aria-hidden="true">' + ico('plus') + '</span><span>Inviter</span></button></div>';
    h += '<div class="anav pnav" role="tablist" aria-label="Potes">' + [['fil', 'Le fil', 'chat'], ['rang', 'Classement', 'trophy']].map(function (t) {
      return '<button type="button" role="tab" data-act="pt-vue" data-v="' + t[0] + '" aria-selected="' + (P.vue === t[0]) + '">' + ico(t[2]) + '<span>' + t[1] + '</span></button>';
    }).join('') + '</div>';
    // Lecture ratée alors qu'on a déjà quelque chose : on le garde à l'écran, et on le dit.
    var r = P.rate['fil:' + P.g];
    if (r && P.vue === 'fil') h += '<p class="hors" role="status">' + ico('refresh') + '<span>' + esc(r.texte) + '</span>' + bouton('pt-relire', 'Réessayer', 'lnk') + '</p>';
    return h + (P.vue === 'rang' ? rangHTML() : filHTML(f));
  }
  function corps() {
    var p = S.pause && S.pause();
    if (p && !P.ex) return pauseHTML(p);
    // Sur le profil de quelqu'un, l'exemple laisse la présentation de côté : le nom touché arrive en haut.
    if (P.ex) return (P.qui ? '' : presentationHTML()) + ENTETE + groupeHTML();
    if (!P.etat) return invitHTML('pseudo') + attente('etat');
    if (P.etat.profil && P.etat.profil.exclu) return excluHTML();
    var mod = P.etat.signalements ? '<section class="card note"><p>' + ico('alert') + '<span><b>' + pl(P.etat.signalements, 'signalement') + ' à traiter.</b></span></p><div class="row-btns">' + bouton('pt-mod', 'Regarder', 'btn btn-ghost btn-sm') + '</div></section>' : '';
    if (!P.etat.profil) return mod + sansProfilHTML();
    if (!P.g) return mod + invitHTML('pret') + formsGroupe();
    return mod + invitHTML('pret') + groupeHTML();
  }

  /* ── Dessin ───────────────────────────────────────────────────────────── */
  function signature(el) { return !el || !el.dataset ? '' : el.dataset.act ? JSON.stringify(el.dataset) : el.form && el.name ? champ(el) : ''; }
  function champ(i) { return i.form.dataset.form + '/' + i.name + '/' + (i.type === 'radio' ? i.value : ''); }
  function champs(z) { return Array.prototype.slice.call(z.querySelectorAll('form[data-form] input')); }
  /** Rien de changé : on ne touche à rien. Sinon, la saisie en cours et le focus sont remis en place. */
  function render() {
    var z = document.getElementById('v-potes');
    if (!z) return;
    caler();
    sousLesYeux();
    // L'exemple répond sur place : tout est là dès le premier dessin.
    if (P.ex) completer();
    var html = corps();
    if (z._html !== html) {
      var a = document.activeElement, cle = a && z.contains(a) ? signature(a) : '', saisi = {};
      champs(z).forEach(function (i) { saisi[champ(i)] = /checkbox|radio/.test(i.type) ? i.checked : i.value; });
      z.innerHTML = html; z._html = html;
      champs(z).forEach(function (i) { var v = saisi[champ(i)]; if (v === undefined) return; if (/checkbox|radio/.test(i.type)) i.checked = v; else i.value = v; });
      if (cle) {
        var b = Array.prototype.find.call(z.querySelectorAll('[data-act], input'), function (x) { return signature(x) === cle; });
        if (b) b.focus({ preventScroll: true });
      }
    }
    pastille();
    if (!P.ex && !(S.pause && S.pause())) completer();
  }
  function dessiner() { pastille(); if (affiche()) render(); fenetreCom(); }
  /** Sur l'onglet : combien de réponses pour moi ; un point s'il y a seulement du nouveau. */
  function pastille() {
    var z = document.getElementById('bk-potes-n');
    if (!z) return;
    var l = !P.ex && P.etat && P.etat.groupes || [], n = 0, neuf = false;
    if (S.pause && S.pause()) l = [];
    l.forEach(function (g) { var x = g.neufs || {}; n += x.moi || 0; if (x.com || x.paris) neuf = true; });
    if ((INVIT && !INVIT.erreur && P.uid && !P.ex) || (!P.ex && P.etat && P.etat.signalements)) neuf = true;
    z.hidden = !n && !neuf;
    z.className = 'tab-n' + (n ? '' : ' rien');
    z.innerHTML = '<span aria-hidden="true">' + (n ? (n > 9 ? '9+' : n) : '') + '</span><span class="vh">' + (n ? pl(n, 'réponse') + ' pour toi' : 'du nouveau') + '</span>';
  }

  /* ── Cartes : trouver, remplacer ──────────────────────────────────────── */
  function partout(fn) {
    Object.keys(P.fils).forEach(function (g) { if (g === P.g) P.fils[g].cartes = fn(P.fils[g].cartes); });
    Object.keys(P.gens).forEach(function (k) { if (k.indexOf(P.g) === 0) P.gens[k].fil = fn(P.gens[k].fil || []); });
  }
  function trouver(u, id) {
    var out = null;
    partout(function (l) { out = out || l.find(function (c) { return c.u === u && c.id === id; }) || null; return l; });
    return out || (P.fen && P.fen.u === u && P.fen.id === id ? P.fen.carte : null);
  }
  function poserCarte(c) {
    if (!c) return;
    partout(function (l) { return l.map(function (x) { return x.u === c.u && x.id === c.id ? c : x; }); });
    if (P.fen && P.fen.u === c.u && P.fen.id === c.id) P.fen.carte = c;
    dessiner();
  }
  function dire(e) { UI.toast(e && e.message || DIT.panne, 'err'); if (e && (e.code === 'pari_introuvable' || e.code === 'bientot')) { P.at['fil:' + P.g] = 0; dessiner(); } }

  function reagir(u, id, s) {
    var c = trouver(u, id), la = P;
    if (!c || !SIGNES[s]) return;
    var x = (c.re || []).find(function (r) { return r.s === s; }), on = !(x && x.moi);
    // Tout de suite à l'écran ; la base confirme (ou on revient en arrière).
    var re = (c.re || []).map(function (r) { return r.s === s ? { s: s, n: r.n + (on ? 1 : -1), moi: on } : r; }).filter(function (r) { return r.n > 0; });
    if (!x) re.push({ s: s, n: 1, moi: true });
    P.palette = '';
    poserCarte(Object.assign({}, c, { re: re }));
    geste('reagir', { u: u, id: id, s: s, on: on }).then(function (r) { if (la === P) poserCarte(r.carte); }, function (e) { if (la !== P) return; poserCarte(c); dire(e); });
  }
  function suite() {
    var g = P.g, f = P.fils[g], d = f && f.cartes[f.cartes.length - 1];
    if (!d || P.en.suite) return;
    lire('suite', 'fil', { groupe: g, avant: { le: d.le, cle: cleDe(d) } }, function (r) {
      f.cartes = f.cartes.concat(r.fil.filter(function (c) { return !f.cartes.some(function (x) { return x.u === c.u && x.id === c.id; }); }));
      f.fin = r.fil.length < 15;
    }).then(function (ok) { if (!ok && P.rate.suite) dire({ message: P.rate.suite.texte }); });
    dessiner();
  }

  /* ── Commentaires ─────────────────────────────────────────────────────── */
  function fenOuverte() { return document.querySelector('#bk-modal:not([hidden]) form[data-form=pt-com]'); }
  function ouvrirCom(u, id) {
    var c = trouver(u, id), tactile = navigator.maxTouchPoints > 0;
    P.fen = { u: u, id: id, carte: c, com: null, menu: null };
    UI.modal('Commentaires', '<div data-z="ptq"></div><div class="fil" data-z="ptl" aria-live="polite"></div>' +
      '<form class="ecrire" data-form="pt-com" novalidate autocomplete="off"><input name="t" maxlength="280" placeholder="Ton commentaire…" aria-label="Ton commentaire" enterkeyhint="send"><button type="submit" aria-label="Envoyer">' + ico('send') + '</button></form>');
    fenetreCom();
    // Au doigt, pas de clavier qui s'ouvre tout seul par-dessus les commentaires.
    if (!tactile) fenOuverte().querySelector('input').focus({ preventScroll: true });
    lireCom();
  }
  function lireCom() {
    var w = P.fen, la = P;
    if (!w || w.lit) return;
    w.lit = true;
    var tour = la.tour;
    geste('commentaires', { u: w.u, id: w.id }).then(function (r) {
      w.lit = false;
      if (la !== P) return;
      if (la.tour !== tour) { if (w === P.fen) lireCom(); return; }   // écrit ou effacé entre-temps : on relit
      w.com = r.com; w.rate = '';
      poserCarte(r.carte);
    }, function (e) { w.lit = false; w.rate = e.message; if (la === P) fenetreCom(); });
  }
  /** Redessine la liste, jamais le champ : ce qu'on tape reste là. */
  function fenetreCom() {
    var f = fenOuverte(), w = P.fen;
    if (!f || !w) return;
    var b = f.parentNode, q = b.querySelector('[data-z=ptq]'), l = b.querySelector('[data-z=ptl]'), chef = !!(fiche() || {}).chef;
    var tete = w.carte ? '<div class="ptq">' + av(pote(w.u), 'p') + '<span><b>' + esc(pote(w.u).pseudo) + '</b> ' + esc(titreDe(w.carte)) + '</span></div>' : '';
    if (q._h !== tete) { q.innerHTML = tete; q._h = tete; }
    var h = w.com === null ? (w.rate ? '<p class="emptyline">' + esc(w.rate) + '</p>' : '<p class="emptyline"><span class="spin"></span> Chargement…</p>')
      : !w.com.length ? '<p class="emptyline">Pas encore de commentaire. Lance la discussion.</p>'
      : w.com.map(function (c) {
        var x = pote(c.u), a = [];
        if (x.moi || chef || w.u === moi()) a.push(bouton('pt-com-del', 'Supprimer', 'lnk', ' data-c="' + esc(c.id) + '"'));
        if (!x.moi && !P.ex) a.push(bouton('pt-com-sig', 'Signaler', 'lnk', ' data-c="' + esc(c.id) + '"'));
        var ouvert = w.menu === String(c.id);
        return '<div class="co' + (x.moi ? ' toi' : '') + '">' + av(x, 'p') + '<div><b>' + esc(x.pseudo) + '<span>' + ilya(c.le) + (c.masque ? ' · masqué après un signalement' : '') + '</span></b>' + esc(c.t) +
          (ouvert ? '<div class="co-a">' + a.join('') + '</div>' : '') + '</div>' +
          (a.length ? '<button type="button" class="co-m" data-act="pt-com-menu" data-c="' + esc(c.id) + '" aria-expanded="' + ouvert + '" aria-label="Options du commentaire">' + ico('dots') + '</button>' : '') + '</div>';
      }).join('');
    if (l._h !== h) { l.innerHTML = h; l._h = h; }
  }
  function commenter(f) {
    var i = f.querySelector('input'), b = f.querySelector('button'), t = i.value.trim(), w = P.fen, la = P;
    if (!t || !w || b.disabled) return;
    b.disabled = true;
    geste('commenter', { u: w.u, id: w.id, t: t }).then(function (r) {
      b.disabled = false;
      if (la !== P) return;
      if (i.value.trim() === t) i.value = '';
      w.com = r.com; w.menu = null;
      poserCarte(r.carte);
      var m = document.getElementById('bk-modal'); m.scrollTop = m.scrollHeight;
    }, function (e) { b.disabled = false; dire(e); });
  }
  function effacer(id) {
    var w = P.fen;
    if (!w || !confirm('Supprimer ce commentaire\u00a0?')) return;
    geste('effacer', { com: +id }).then(function (r) { w.com = r.com; w.menu = null; lireCom(); fenetreCom(); }, dire);
  }

  /* ── « Je l'ai aussi » ────────────────────────────────────────────────── */
  /** La ligne d'un pote, rattachée si possible au même match du programme (les
   *  données de MatchUp viennent toujours de MON accès, jamais de son pari). */
  function reprendre(l) {
    var mk = l.mk && M.NEEDS[l.mk.type] ? l.mk : null, m = /^(ev|mu):(.*)$/.exec(l.ref || '');
    if (m && m[1] === 'ev' && BK.Prog.ok() && mk && mk.type !== 'other') {
      var e = BK.Prog.byId(m[2]);
      if (e) return Object.assign(BK.Prog.legFromEvent(e, mk), { odds: l.odds || null, oddsAuto: null });
    }
    if (m && m[1] === 'mu' && BK.Caps.mu && mk) {
      var k = m[2].indexOf(':'), c = BK.MU.byId(m[2].slice(k + 1), m[2].slice(0, k));
      if (c) return { mu: BK.MU.snapshot(c), mk: mk, odds: l.odds || null, market: mk.type === 'other' ? l.market || '' : '' };
    }
    return { sport: l.sport, comp: l.comp, event: l.event, market: l.market, pick: l.pick, mk: mk, odds: l.odds || null };
  }
  function memeTicket(raw, c) {
    return raw.selections.length === c.sel.length && c.sel.every(function (l, i) {
      return memePari(Object.assign({ event: '', pick: '', market: '' }, S.normalizeBet({ selections: [raw.selections[i]] }).selections[0]), { eventDate: c.jour, sport: l.sport }, l, c.jour);
    });
  }
  function aussi(u, id) {
    var c = trouver(u, id);
    if (!c) return;
    var x = pote(u);
    if (P.ex) { geste('aussi', { u: u, id: id }).then(function (r) { poserCarte(r.carte); }); UI.toast('En vrai, le pari de ' + x.pseudo + ' arrive dans ta bankroll\u00a0: tu n\'as plus qu\'à mettre ta mise.', 'ok'); return; }
    // Passé par le magasin : un pari venu d'ailleurs n'apporte que des champs connus.
    var sels = S.normalizeBet({ selections: c.sel.map(reprendre) }).selections, s = S.state.settings;
    var prod = c.sel.reduce(function (a, l) { return a * (l.odds || NaN); }, 1);
    var d = { selections: sels, bookmaker: s.defaultBook || '', stake: BK.Stats.unite(S.vue()) || '', eventDate: c.jour || '',
      totalOdds: c.sel.length > 1 && c.cote > 1 && !(Math.abs(prod - c.cote) < 0.02 * c.cote) ? c.cote : null };
    UI.modal('Ajouter à ma bankroll', function (body) {
      body.innerHTML = '<p class="hint pt-copie">Même pari que <b>' + esc(x.pseudo) + '</b>\u00a0: mets ta cote et ta mise. C\'est ton suivi, aucun pari n\'est placé chez un bookmaker.</p><div data-z="f"></div>';
      BK.Form.mount(body.querySelector('[data-z=f]'), d, {
        saveLabel: 'Enregistrer dans mes paris', toast: UI.toast, onCancel: UI.closeModal,
        linkPicker: BK.Caps.mu ? BK.Add.linkPicker : null, progPicker: BK.Prog.ok() ? BK.Prog.picker : null,
        onSave: function (raw) {
          raw.source = raw.selections.some(function (l) { return l.mu; }) ? 'matchup' : raw.selections.some(function (l) { return l.ev; }) ? 'prog' : 'manual';
          // Toujours le même pari : il se lira sur celui du pote, pas en double dans le fil.
          if (memeTicket(raw, c)) raw.copie = c.copie || cleDe(c);
          var note = BK.Passes.ajouter(raw);
          UI.closeModal();
          UI.toast('Ajouté à tes paris ✓' + (note.dit ? note.dit + '.' : '') + (S.mode === 'cloud' && (groupe(P.g) || {}).partage && !raw.prive ? ' Tes potes le voient.' : ''), 'ok');
          apresEcriture();
        }
      });
    });
  }
  /** Mes paris ont changé : une fois envoyés au compte, le fil est relu. */
  function apresEcriture() {
    dessiner();
    if (S.mode !== 'cloud') return;
    var la = P;
    Promise.resolve(S.flush()).then(function () { if (la !== P) return; P.at['fil:' + P.g] = 0; P.rangs = {}; if (affiche()) completer(); });
  }
  function regler(k) {
    if (P.ex) { geste('regler').then(function () { P.fils[P.g].exemple = null; P.rangs = {}; P.gens = {}; dessiner(); }); UI.toast('En vrai, ton pari est réglé, et ta bankroll à jour.', 'ok'); return; }
    var o = reponses().find(function (x) { return x.k === k; });
    if (!o) return;
    var l = patchs(o), n = l.filter(function (x) { return x.patch.status; }).length;
    S.applyUserPatches(l.map(function (x) { return { id: x.id, patch: x.patch }; }));
    UI.toast(n ? pl(n, 'pari réglé', 'paris réglés') + ' ✓' : 'Ligne réglée ✓', 'ok');
    apresEcriture();
  }

  /* ── Groupe : inviter, régler, partir ─────────────────────────────────── */
  function lienDe(code) { return location.origin + location.pathname + '#rejoindre-' + code; }
  function inviter() {
    if (P.ex) { compte(); return; }
    var f = fiche(), chef = f && f.chef;
    if (!f) return;
    if (!f.code) {
      UI.modal('Inviter un pote', '<p class="acct-p">Les entrées sont fermées\u00a0: l\'ancien lien ne marche plus.' + (chef ? '' : ' La personne qui a créé le groupe peut les rouvrir.') + '</p>' + (chef ? '<div class="row-btns">' + bouton('pt-ouvert', 'Rouvrir les entrées', 'btn btn-primary', ' data-on="1"') + '</div>' : ''));
      return;
    }
    UI.modal('Inviter un pote', '<p class="acct-p">Envoie ce lien à tes potes. Lire, réagir et commenter, c\'est gratuit. Pour que leurs paris arrivent dans le fil, il leur faut l\'abonnement (' + esc(BK.CONF.PRIX) + ') ou MatchUp Premium.</p>' +
      '<div class="lienbox"><span>' + esc(lienDe(f.code)) + '</span>' + bouton('pt-copier', ico('copy') + 'Copier', 'btn btn-primary btn-sm') + '</div>' +
      (navigator.share ? '<div class="row-btns">' + bouton('pt-partager', ico('send') + 'Partager…', 'btn btn-ghost') + '</div>' : '') +
      '<p class="hint">Qui a le lien peut entrer\u00a0: garde-le entre vous. ' + (chef ? 'Tu peux le changer ou fermer les entrées dans les réglages du groupe. ' : '') + '30 personnes au plus, 18 ans et plus.</p>');
  }
  function copier() {
    var f = fiche(), t = f && f.code && lienDe(f.code);
    if (!t) return;
    var ok = function () { UI.toast('Lien copié ✓ Colle-le dans votre conversation.', 'ok'); };
    var main = function () {
      var z = document.querySelector('#bk-modal .lienbox span'), s = window.getSelection(), r = document.createRange();
      try { r.selectNodeContents(z); s.removeAllRanges(); s.addRange(r); if (document.execCommand('copy')) { ok(); return; } } catch (_) { /* rien */ }
      UI.toast('Copie impossible ici\u00a0: garde le doigt sur le lien pour le copier.', 'info');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, main); else main();
  }
  function partager() {
    var f = fiche();
    if (f && f.code) navigator.share({ title: 'Bankroll Manager', text: 'Rejoins «\u00a0' + f.nom + '\u00a0» pour suivre nos paris ensemble\u00a0:', url: lienDe(f.code) }).catch(function () { /* fermé */ });
  }
  function reglages() {
    if (P.ex) { compte(); return; }
    var f = fiche(), chef = f && f.chef;
    if (!f) return;
    var gens = f.membres.filter(function (m) { return m.u !== moi(); });
    UI.modal('«\u00a0' + f.nom + '\u00a0»', (chef ? '<form class="bk-form enligne" data-form="pt-nom" novalidate autocomplete="off"><label class="f"><span>Nom du groupe</span><input name="nom" maxlength="30" value="' + esc(f.nom) + '"></label><button type="submit" class="btn btn-ghost">Renommer</button><div data-z="msg" class="loginmsg" role="alert"></div></form>' : '') +
      '<div class="ops">' + ligneOp('pt-part', 'Ce que mes potes voient', 'Ton partage, avec ce groupe et en général.') +
      (chef ? interrupteur('pt-ouvert', '', f.ouvert, 'Entrées ouvertes', f.ouvert ? 'Qui a le lien peut entrer.' : 'Personne ne peut plus entrer.') + (f.ouvert ? ligneOp('pt-lien', 'Changer le lien', 'L\'ancien ne marche plus.') : '') : '') +
      ligneOp('pt-nouveau', 'Un autre groupe', 'En créer un, ou en rejoindre un.') + '</div>' +
      (gens.length ? '<h4 class="st">Dans le groupe</h4><div class="mbr">' + gens.map(function (m) {
        return '<div>' + av(m, 'p') + '<span>' + esc(m.pseudo) + (m.chef ? ' <small>a créé le groupe</small>' : m.bloque ? ' <small>bloqué</small>' : m.lecteur ? ' <small>ne partage pas ses paris</small>' : '') + '</span>' +
          (m.bloque ? bouton('pt-bloquer', 'Débloquer', 'lnk', ' data-u="' + esc(m.u) + '" data-on="0"') : '') + (chef ? bouton('pt-retirer', 'Retirer', 'lnk muted', ' data-u="' + esc(m.u) + '"') : '') + '</div>';
      }).join('') + '</div>' : '') +
      '<div class="row-btns">' + bouton('pt-quitter', 'Quitter le groupe', 'btn btn-danger btn-sm') + (chef && gens.length ? bouton('pt-dissoudre', 'Supprimer le groupe', 'btn btn-danger btn-sm') : '') + '</div>');
  }
  function ligneOp(act, t, s) { return '<button type="button" class="op" data-act="' + act + '"><span>' + t + '<small>' + s + '</small></span>' + ico('arrow') + '</button>'; }
  function interrupteur(act, v, on, t, s) {
    return '<button type="button" class="op" role="switch" aria-checked="' + !!on + '" data-act="' + act + '" data-v="' + v + '" data-on="' + (on ? 0 : 1) + '"><span>' + t + (s ? '<small>' + s + '</small>' : '') + '</span><i></i></button>';
  }
  /** Un geste qui rend l'état ; apres : ce qu'on montre ensuite. */
  function changer(nom, p, apres) {
    var la = P;
    return geste(nom, p).then(function (r) {
      if (la !== P) return;
      if (r.fiche && P.fils[r.fiche.id]) P.fils[r.fiche.id].fiche = r.fiche;
      poserEtat(r); garder();
      dessiner();
      if (apres) apres(r);
    }, function (e) { if (la === P) { dire(e); dessiner(); } });
  }

  /* ── Mon partage, mon profil ──────────────────────────────────────────── */
  function partage() {
    if (P.ex) { compte(); return; }
    var pr = P.etat && P.etat.profil, x = groupe(P.g);
    if (!pr) return;
    var m = pr.montre, u = P.etat.unite;
    UI.modal('Ce que mes potes voient', '<div class="ops">' + P.etat.groupes.map(function (g) {
      return interrupteur('pt-avec', esc(g.id), g.partage, 'Mes paris avec «\u00a0' + esc(g.nom) + '\u00a0»', g === x || P.etat.groupes.length === 1 ? 'Si tu coupes\u00a0: tu lis et tu commentes, mais plus personne n\'y voit tes paris ni tes résultats.' : '');
    }).join('') + interrupteur('pt-montre', 'unites', m.unites, 'Mes cotes et mes mises en unités', u ? '1' + NB + 'u = ' + esc(U.money(u, S.state.settings.currency, u % 1 ? 2 : 0)) + ', ' + (S.state.settings.unitValue > 0 ? 'ta valeur d\'une unité (Réglages)' : 'ta mise habituelle') + '. Ce montant, toi seul le vois.' : '1' + NB + 'u = ta mise habituelle.') +
      interrupteur('pt-montre', 'stats', m.stats, 'Mon yield et ma réussite', 'Si tu coupes\u00a0: tu sors du classement.') + interrupteur('pt-montre', 'book', m.book, 'Mes bookmakers', '') +
      interrupteur('pt-montre', 'euros', m.euros, 'Mes montants en euros', 'Caché par défaut\u00a0: on compare des paris, pas des portefeuilles.') + '</div>' +
      '<p class="hint">Un seul pari à garder pour toi\u00a0? «\u00a0Cacher\u00a0» sous le pari dans le fil, ou la case «\u00a0Caché à mes potes\u00a0» quand tu l\'enregistres. Il compte quand même dans ton yield. Tes notes, tes sources et tes soldes ne sont jamais montrés.</p>' +
      (P.etat.bloques.length ? '<h4 class="st">Bloqués</h4><div class="mbr">' + P.etat.bloques.map(function (b) { return '<div>' + av(b, 'p') + '<span>' + esc(b.pseudo) + '</span>' + bouton('pt-bloquer', 'Débloquer', 'lnk', ' data-u="' + esc(b.u) + '" data-on="0"') + '</div>'; }).join('') + '</div>' : '') +
      '<div class="row-btns">' + bouton('pt-profil', 'Modifier mon profil', 'btn btn-ghost btn-sm') + '</div>');
  }
  function profil() {
    if (P.ex) { compte(); return; }
    var pr = P.etat && P.etat.profil;
    if (!pr) return;
    UI.modal('Mon profil', '<form class="bk-form" data-form="pt-profil" novalidate autocomplete="off">' + champsProfil(pr, false) +
      '<div class="form-end"><button type="submit" class="btn btn-primary">Enregistrer</button></div></form>' +
      '<div class="ops">' + ligneOp('pt-suppr', 'Quitter le mode potes', 'Ton profil, tes commentaires et tes réactions sont effacés. Tes paris ne bougent pas.') + '</div>');
  }
  function nouveau() { UI.modal('Un autre groupe', formsGroupe().replace(/class="card bk-form"/g, 'class="bk-form bloc"')); }

  /* ── Bloquer, signaler, modérer ───────────────────────────────────────── */
  function souci(u) {
    if (P.ex) { UI.toast('En vrai, tu peux bloquer quelqu\'un ou le signaler ici.', 'info'); return; }
    var x = pote(u);
    UI.modal('Un souci avec ' + x.pseudo + '\u00a0?', '<p class="acct-p"><b>Bloquer</b>\u00a0: vous ne voyez plus rien l\'un de l\'autre. Personne n\'est prévenu, et tu peux revenir en arrière.</p><p class="acct-p"><b>Signaler</b>\u00a0: on regarde, et on coupe l\'accès s\'il le faut.</p>' +
      '<div class="deux">' + bouton('pt-bloquer', 'Bloquer', 'btn btn-ghost', ' data-u="' + esc(u) + '" data-on="1"') + bouton('pt-sig', 'Signaler', 'btn btn-danger', ' data-u="' + esc(u) + '"') + '</div>');
  }
  /** o : {com} (un commentaire) ou {u} (une personne). */
  function signaler(o) {
    P.sig = o;
    UI.modal(o.com ? 'Signaler ce commentaire' : 'Signaler ' + pote(o.u).pseudo, '<form class="bk-form" data-form="pt-sig" novalidate autocomplete="off"><fieldset class="radios"><legend class="vh">Pourquoi</legend>' +
      [['insultes', 'Insultes, menaces, harcèlement'], ['pub', 'Pub, pronos vendus, arnaque'], ['mineur', 'La personne a moins de 18 ans'], ['autre', 'Autre chose']].map(function (m, i) { return '<label><input type="radio" name="motif" value="' + m[0] + '"' + (i ? '' : ' checked') + '> ' + m[1] + '</label>'; }).join('') + '</fieldset>' +
      (o.com ? '' : '<label class="f"><span>Ce qui s\'est passé (facultatif)</span><textarea name="t" rows="3" maxlength="280"></textarea></label>') +
      '<div data-z="msg" class="loginmsg" role="alert"></div><div class="form-end"><button type="submit" class="btn btn-danger">Envoyer le signalement</button><button type="button" class="btn btn-ghost" data-act="mclose">Annuler</button></div>' +
      '<p class="hint">' + (o.com ? 'Le commentaire disparaît tout de suite pour toi. ' : '') + 'La personne ne sait pas que ça vient de toi.</p></form>');
  }
  function moderation(p) {
    return appeler('moderation', p || {}).then(function (r) {
      P.etat.signalements = r.signalements.length;
      dessiner();
      if (!r.signalements.length) { if (p) UI.toast('Tout est traité ✓', 'ok'); UI.closeModal(); return; }
      UI.modal('Signalements', r.signalements.map(function (s) {
        var d = function (v, t, c) { return bouton('pt-dec', t, 'btn btn-sm ' + c, ' data-c="' + s.id + '" data-v="' + v + '"'); };
        return '<div class="sig"><p><b>' + esc(s.pseudo || 'Compte supprimé') + '</b> dans «\u00a0' + esc(s.groupe || 'groupe supprimé') + '\u00a0» · ' + ilya(s.le) + ' · ' + esc(s.motif) + '</p>' + (s.t ? '<blockquote>' + esc(s.t) + '</blockquote>' : '') +
          '<div class="row-btns">' + d('laisser', s.type === 'commentaire' ? 'Laisser' : 'Classer', 'btn-ghost') + (s.type === 'commentaire' && s.encore ? d('supprimer', 'Supprimer', 'btn-ghost') : '') + d('exclure', 'Couper l\'accès', 'btn-danger') + '</div></div>';
      }).join(''));
    }).catch(dire);
  }

  /* ── Compte gratuit et invitation ─────────────────────────────────────── */
  function compte() {
    if (PORTE.bientot) { UI.toast(DIT.bientot, 'info'); return; }
    if (BK.Auth && BK.Auth.user) { UI.toast('C\'est l\'exemple\u00a0: ferme-le pour créer ton groupe.', 'info'); return; }
    UI.modal('Ton compte gratuit', '<form class="bk-form" data-form="pt-compte" autocomplete="on"><p class="hint">Sans carte bancaire. Tu as déjà un compte MatchUp Tennis ou Bankroll Manager\u00a0? <button type="button" class="lnk" data-act="pt-login">Connecte-toi</button>, c\'est le même.</p>' +
      '<label class="f"><span>E-mail</span><input name="email" type="email" autocomplete="username" inputmode="email" required></label>' +
      '<label class="f"><span>Mot de passe (6 caractères minimum)</span><input name="password" type="password" autocomplete="new-password" required minlength="6"></label>' +
      '<div data-z="msg" class="loginmsg" role="alert"></div><div class="form-end"><button type="submit" class="btn btn-primary">Créer mon compte</button></div></form>');
  }
  /** Lien reçu (#rejoindre-CODE) : gardé le temps de créer un compte. Vrai si c'en était un. */
  function invitation(h) {
    var m = /^rejoindre-([0-9a-f]{12})$/i.exec(String(h || ''));
    if (!m) return false;
    INVIT = { code: m[1].toLowerCase() };
    ecrireLS(CLE_INVIT, INVIT.code);
    return true;
  }
  function oublierInvit() { INVIT = null; ecrireLS(CLE_INVIT, null); }
  function lireInvit() {
    var i = INVIT;
    if (!i || i.lit || !BK.Auth || !BK.Auth.ready) return;
    i.lit = true;
    appeler('invitation', { code: i.code }).then(function (r) {
      i.lit = false;
      if (i !== INVIT) return;
      if (r.membre) { oublierInvit(); if (groupe(r.membre)) ouvrirGroupe(r.membre); else lireEtat().then(function () { ouvrirGroupe(r.membre); }); return; }
      i.nom = r.nom; i.n = r.n; i.de = r.de;
      dessiner();
    }, function (e) {
      i.lit = false;
      if (i !== INVIT) return;
      if (e.code === 'lien_invalide') { i.erreur = e.code; ecrireLS(CLE_INVIT, null); }
      else if (e.code !== 'bientot') setTimeout(function () { if (i === INVIT && affiche()) lireInvit(); }, 8000);
      dessiner();
    });
  }
  function ouvrirGroupe(g) { if (!groupe(g)) return; P.g = g; P.qui = null; P.vue = 'fil'; P.palette = ''; garder(); dessiner(); }
  /** Entre dans le groupe de l'invitation. */
  function entrer() {
    var i = INVIT;
    if (!i) return Promise.resolve();
    return appeler('rejoindre', { code: i.code }).then(function (r) {
      oublierInvit();
      poserEtat(r); ouvrirGroupe(r.groupe);
      UI.toast('Bienvenue dans «\u00a0' + (groupe(r.groupe) || {}).nom + '\u00a0» ✓', 'ok');
    }, function (e) {
      // Pseudo déjà pris, groupe plein… : dit sur la carte de l'invitation.
      if (e.code === 'reseau' || e.code === 'panne' || e.code === 'trop_vite') { dire(e); return; }
      i.erreur = e.code;
      dessiner();
    });
  }

  /* ── Gestes ───────────────────────────────────────────────────────────── */
  function onClick(e) {
    var b = e.target.closest('[data-act]'), d = b && b.dataset, a = d && d.act;
    if (!a || a.slice(0, 3) !== 'pt-') return false;
    switch (a.slice(3)) {
      case 'relire': P.rate = {}; completer(true); dessiner(); break;
      case 'compte': compte(); break;
      case 'login': UI.loginModal(null, 'potes'); break;
      case 'g': ouvrirGroupe(d.g); window.scrollTo(0, 0); break;
      case 'vue': P.vue = d.v === 'rang' ? 'rang' : 'fil'; dessiner(); break;
      case 'mois': P.mois = d.v === 'avant' ? 'avant' : ''; dessiner(); break;
      case 'qui': UI.closeModal(); if (!P.qui) P.retour = window.scrollY; P.qui = d.u; P.mois = P.vue === 'rang' ? P.mois : ''; dessiner(); window.scrollTo(0, 0); break;
      case 'retour': P.qui = null; if (P.vue === 'fil') P.mois = ''; dessiner(); window.scrollTo(0, P.retour || 0); break;
      case 'signe': reagir(d.u, d.id, d.s); break;
      case 'plus': P.palette = P.palette === d.u + '/' + d.id ? '' : d.u + '/' + d.id; dessiner(); break;
      case 'com': ouvrirCom(d.u, d.id); break;
      case 'com-menu': P.fen.menu = P.fen.menu === d.c ? null : d.c; fenetreCom(); break;
      case 'com-del': effacer(d.c); break;
      case 'com-sig': signaler({ com: +d.c }); break;
      case 'aussi': aussi(d.u, d.id); break;
      case 'suite': suite(); break;
      case 'cacher':
        if (P.ex) { UI.toast('En vrai, tes potes ne voient plus ce pari. Il compte toujours dans ton yield.', 'info'); break; }
        if (!S.updateBet(d.id, { prive: true })) { UI.toast('Ce pari vient d\'un autre appareil\u00a0: recharge la page, puis réessaie.', 'info'); break; }
        partout(function (l) { return l.filter(function (c) { return !(c.u === moi() && c.id === d.id); }); });
        UI.toast('Caché à tes potes. Il compte toujours dans ton yield.', 'ok');
        apresEcriture();
        break;
      case 'regler': regler(d.k); break;
      case 'verif': if (P.ex) UI.toast('En vrai, la fenêtre «\u00a0Saisir le score\u00a0» s\'ouvre ici.', 'info'); else BK.Score.open(d.id); break;
      case 'ecarter':
        if (P.ex) P.fils[P.g].exemple = null; else ecrireLS(CLE_ECARTS, (lireLS(CLE_ECARTS) || []).concat(d.k).slice(-60));
        dessiner(); break;
      case 'essai-ok': ecrireLS(CLE_ESSAI, 1); dessiner(); break;
      case 'inviter': inviter(); break;
      case 'copier': copier(); break;
      case 'partager': partager(); break;
      case 'groupe': reglages(); break;
      case 'nouveau': nouveau(); break;
      case 'part': partage(); break;
      case 'profil': profil(); break;
      case 'lien': changer('groupe', { op: 'lien' }, function () { UI.toast('Nouveau lien prêt\u00a0: l\'ancien ne marche plus.', 'ok'); inviter(); }); break;
      case 'ouvert': changer('groupe', { op: 'ouvert', on: d.on === '1' }, function () { if (b.matches('.op')) reglages(); else inviter(); }); break;
      case 'retirer':
        if (confirm('Retirer ' + pote(d.u).pseudo + ' du groupe\u00a0? Le lien d\'invitation change en même temps.')) changer('groupe', { op: 'retirer', u: d.u }, function () { P.rangs = {}; P.at['fil:' + P.g] = 0; reglages(); completer(); });
        break;
      case 'quitter':
        if (confirm('Quitter «\u00a0' + (groupe(P.g) || {}).nom + '\u00a0»\u00a0? Tes commentaires et tes réactions dans ce groupe sont effacés.')) changer('quitter', {}, function () { UI.closeModal(); UI.toast('Tu as quitté le groupe.', 'info'); });
        break;
      case 'dissoudre':
        if (confirm('Supprimer «\u00a0' + (groupe(P.g) || {}).nom + '\u00a0» pour tout le monde\u00a0? Le fil et les commentaires disparaissent. Les paris de chacun ne bougent pas.')) changer('groupe', { op: 'supprimer' }, function () { UI.closeModal(); UI.toast('Groupe supprimé.', 'info'); });
        break;
      case 'suppr':
        if (confirm('Quitter le mode potes\u00a0? Ton profil, tes commentaires et tes réactions sont effacés pour de bon.')) changer('supprimer', {}, function () { P.fils = {}; ecrireLS(CLE, null); UI.closeModal(); UI.toast('C\'est effacé.', 'info'); });
        break;
      case 'avec': changer('partage', { groupe: d.v, on: d.on === '1' }, function () { P.at = {}; partage(); completer(); }); break;
      case 'montre': { var m = {}; m[d.v] = d.on === '1'; changer('profil', { montre: m }, function () { P.at = {}; P.gens = {}; partage(); completer(); }); break; }
      case 'souci': souci(d.u); break;
      case 'bloquer':
        changer('bloquer', { u: d.u, on: d.on === '1' }, function () { P.qui = null; P.at = {}; P.rangs = {}; P.gens = {}; UI.closeModal(); UI.toast(d.on === '1' ? 'Bloqué\u00a0: vous ne vous voyez plus.' : 'Débloqué.', 'ok'); completer(); });
        break;
      case 'sig': signaler({ u: d.u }); break;
      case 'entrer': b.disabled = true; entrer().then(function () { b.disabled = false; }); break;
      case 'invit-non': oublierInvit(); dessiner(); break;
      case 'mod': moderation(); break;
      case 'dec': if (d.v !== 'exclure' || confirm('Couper l\'accès de cette personne à tout le mode potes\u00a0?')) moderation({ id: +d.c, decision: d.v }); break;
    }
    return true;
  }

  function onSubmit(f) {
    var nom = f.dataset.form;
    if (String(nom).slice(0, 3) !== 'pt-') return false;
    var val = function (n) { var x = f.elements[n]; return x ? x.value : ''; };
    var msg = f.querySelector('[data-z=msg]'), btn = f.querySelector('button[type=submit]');
    var dit = function (t) { if (msg) msg.textContent = t || ''; };
    /** Bouton bloqué le temps du geste ; un refus est dit dans le formulaire. */
    var faire = function (p) { dit(''); btn.disabled = true; return p.then(function (r) { btn.disabled = false; return r; }, function (e) { btn.disabled = false; if (msg) dit(e.message); else dire(e); return null; }); };
    if (nom === 'pt-com') { commenter(f); return true; }
    if (nom === 'pt-compte') {
      dit('Création de ton compte…'); btn.disabled = true;
      BK.Auth.signUp(val('email'), val('password')).then(function () { UI.closeModal(); UI.toast('Compte créé ✓', 'ok'); }, function (e) { btn.disabled = false; dit(e.message); });
      return true;
    }
    if (nom === 'pt-profil') {
      var neufProfil = !P.etat.profil, la = P, coul = f.querySelector('[name=couleur]:checked');
      var p = { pseudo: val('pseudo'), couleur: coul ? +coul.value : null };
      if (neufProfil) {
        if (!f.elements.majeur.checked) { dit(DIT.age_requis); return true; }
        if (!f.elements.regles.checked) { dit(DIT.regles_requises); return true; }
        p.majeur = true; p.regles = BK.CONF.POTES;
      }
      faire(appeler('profil', p)).then(function (r) {
        if (!r || la !== P) return;
        poserEtat(r); garder();
        if (INVIT && INVIT.erreur === 'pseudo_pris') INVIT.erreur = '';
        if (!neufProfil) { UI.closeModal(); UI.toast('Profil enregistré ✓', 'ok'); }
        dessiner();
        // Le bouton disait « Rejoindre le groupe » : on y entre. Sinon, l'invitation s'affiche d'abord.
        if (INVIT && INVIT.nom && !INVIT.erreur) entrer();
      });
      return true;
    }
    if (nom === 'pt-creer') {
      faire(appeler('creer', { nom: val('nom') })).then(function (r) { if (!r) return; UI.closeModal(); poserEtat(r); ouvrirGroupe(r.groupe); UI.toast('Groupe créé ✓ Envoie le lien à tes potes.', 'ok'); });
      return true;
    }
    if (nom === 'pt-rejoindre') {
      var c = /(?:rejoindre-|^\s*)([0-9a-f]{12})\b/i.exec(val('lien'));
      if (!c) { dit('Colle le lien reçu en entier\u00a0: il finit par «\u00a0#rejoindre-…\u00a0».'); return true; }
      faire(appeler('rejoindre', { code: c[1].toLowerCase() })).then(function (r) { if (!r) return; UI.closeModal(); if (INVIT) oublierInvit(); poserEtat(r); ouvrirGroupe(r.groupe); UI.toast('Bienvenue dans «\u00a0' + (groupe(r.groupe) || {}).nom + '\u00a0» ✓', 'ok'); });
      return true;
    }
    if (nom === 'pt-nom') {
      faire(geste('groupe', { op: 'nom', nom: val('nom') })).then(function (r) { if (!r) return; if (P.fils[r.fiche.id]) P.fils[r.fiche.id].fiche = r.fiche; poserEtat(r); garder(); dessiner(); UI.closeModal(); UI.toast('Groupe renommé ✓', 'ok'); });
      return true;
    }
    if (nom === 'pt-sig') {
      var o = P.sig || {}, mo = f.querySelector('[name=motif]:checked');
      faire(geste('signaler', Object.assign({ motif: mo ? mo.value : 'autre', t: val('t') }, o))).then(function (r) {
        if (!r) return;
        UI.toast('Merci, c\'est envoyé.', 'ok');
        P.at['fil:' + P.g] = 0;
        if (o.com && P.fen) ouvrirCom(P.fen.u, P.fen.id); else UI.closeModal();
        completer();
      });
      return true;
    }
    return true;
  }

  /* ── Appelé par le reste du site ──────────────────────────────────────── */
  /** Compte branché, changé ou quitté (js/app.js). Rien n'est lu pour qui n'a ni groupe ni invitation. */
  function auth() {
    var A = BK.Auth || {};
    if (A.ready && !A.user) ecrireLS(CLE, null);       // appareil partagé : le fil des potes part avec la session
    if (INVIT) { INVIT.nom = ''; INVIT.erreur = ''; }
    caler();
    if (!P.ex && P.uid && !(S.pause && S.pause()) && (INVIT || (P.etat && ((P.etat.groupes || []).length || P.etat.signalements != null)))) lireEtat();
    if (INVIT) lireInvit();
    sonder();
    pastille();
  }
  /** Mes paris ont changé (ajout, règlement, modification) : le fil et le classement seront relus. */
  function paris(raison) {
    if (P.ex || !P.g || !/^(add|update|patches|delete|import|merge|settings)$/.test(raison)) return;
    P.at['fil:' + P.g] = 0;
    P.rangs = {}; P.gens = {};
  }
  /** L'onglet s'ouvre : on repart du groupe, et ce qui a plus de 10 secondes est relu. */
  function ouvrir() {
    P.qui = null;
    Object.keys(P.at).forEach(function (k) { if (!P.ex && Date.now() - P.at[k] > 10e3) P.at[k] = 0; });
    sonder();
  }
  /** « Nouveau » se compte depuis ma visite d'avant : passé dix minutes sans regarder, une autre visite commence. */
  var vuA = 0;
  function sousLesYeux() {
    if (!affiche() || !visible()) return;
    if (Date.now() - vuA > 10 * 60e3) Object.keys(P.fils).forEach(function (g) { P.fils[g].vu0 = null; });
    vuA = Date.now();
  }
  /** Tant que la page est sous les yeux : le fil affiché chaque minute, la pastille de l'onglet toutes les trois. */
  function battement() {
    if (!visible() || P.ex || !P.uid || !P.etat || (S.pause && S.pause())) return;
    if (affiche()) { sousLesYeux(); completer(); if (fenOuverte()) lireCom(); }
    if (P.etat.groupes.length && Date.now() - (P.at.etat || 0) > 3 * FRAIS) lireEtat();
  }
  /** Je partage mes paris avec au moins un groupe (case « Caché à mes potes » du formulaire). */
  function partageOuvert() { return !P.ex && S.mode === 'cloud' && ((P.etat || {}).groupes || []).some(function (g) { return g.partage; }); }
  /** Carte de Réglages, pour qui a un profil. */
  function carteReglages() {
    caler();
    if (P.ex || !P.etat || !P.etat.profil || P.etat.profil.exclu) return '';
    return '<div class="card"><div class="card-h"><h3>' + ico('users') + 'Mode potes</h3></div><p class="hint">Tu y es <b>' + esc(P.etat.profil.pseudo) + '</b>. Choisis ce que tes potes voient de tes paris.</p>' +
      '<div class="row-btns">' + bouton('pt-part', ico('lock') + 'Ce que mes potes voient', 'btn btn-ghost btn-sm') + '</div></div>';
  }
  (function () { var c = lireLS(CLE_INVIT); if (typeof c === 'string' && /^[0-9a-f]{12}$/.test(c)) INVIT = { code: c }; })();
  setInterval(battement, 30e3);
  document.addEventListener('visibilitychange', function () { if (visible()) sonder(); battement(); });
  /** Un refus dit dans un formulaire s'efface dès qu'on corrige. */
  ['input', 'change'].forEach(function (quand) {
    document.addEventListener(quand, function (e) {
      var f = e.target && e.target.closest && e.target.closest('form[data-form^="pt-"]'), z = f && f.querySelector('[data-z=msg]'), b = f && f.querySelector('button[type=submit]');
      if (z && z.textContent && !(b && b.disabled)) z.textContent = '';
    });
  });

  BK.Potes = { render: render, ouvrir: ouvrir, onClick: onClick, onSubmit: onSubmit, auth: auth, paris: paris, invitation: invitation, partageOuvert: partageOuvert, carteReglages: carteReglages,
    SIGNES: SIGNES, MIN: MIN, _memePari: memePari, _un: un, _ilya: ilya, _etat: function () { return P; }, _porte: function () { return PORTE; } };
})(window.BK = window.BK || {});
