#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   Essais unitaires du magasin (js/store.js) : essai gratuit, accès, coupure
   d'accès, demandes de paiement ; et, tous sports, la lecture des tickets
   (js/markets.js), le règlement par le score (js/settle.js), l'import
   d'un tableur (js/import.js) et le programme tous sports (js/prog.js :
   cotes, juste prix, règlement au score final, cote de clôture). Sans
   navigateur ni dépendance :
     node tests/unitaires.js
   Les scripts du site sont exécutés tels quels dans un contexte isolé (vm),
   avec un faux localStorage et un faux fetch qui répond comme api/bankroll.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const sim = require('./simulation');

const JS = path.resolve(__dirname, '..', 'js');
const essais = [];
function essai(nom, fn) { essais.push({ nom, fn }); }
/** Objet du contexte isolé → objet ordinaire (comparaisons). */
const brut = x => JSON.parse(JSON.stringify(x));
/** Tous les paris que le site sait écrire dans un sport. */
const PARIS = require('./paris');
const attendre = ms => new Promise(r => setTimeout(r, ms));

/**
 * Charge les scripts qui se passent d'écran (du calcul et du magasin). reponses(methode, corps) →
 * {status, data} : le faux serveur. Renvoie {BK, envois, ls}.
 */
function site(reponses, reglages, o) {
  const ls = new Map();
  // o.quota : place du stockage (caractères, clés comprises), comme un navigateur plein.
  const quota = (o && o.quota) || Infinity;
  const place = (sauf) => [...ls].reduce((n, [k, v]) => n + (k === sauf ? 0 : k.length + v.length), 0);
  const envois = [];
  const fenetre = {
    console, setTimeout, clearTimeout, TextDecoder,
    localStorage: {
      getItem: k => (ls.has(k) ? ls.get(k) : null), removeItem: k => ls.delete(k),
      setItem: (k, v) => {
        if (place(k) + k.length + String(v).length > quota) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; }
        ls.set(k, String(v));
      }
    },
    location: { origin: 'https://sika344.github.io', pathname: '/bankroll-manager/' },
    fetch: async (url, init) => {
      const corps = init && init.body ? JSON.parse(init.body) : null;
      const methode = (init && init.method) || 'GET';
      envois.push({ url, methode, corps, jeton: init.headers && init.headers.Authorization });
      const r = reponses ? reponses(methode, corps, url) : { status: 404, data: { error: 'absent' } };
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.data };
    }
  };
  fenetre.window = fenetre;
  const ctx = vm.createContext(fenetre);
  for (const f of ['config', 'core', 'sports', 'precis', 'markets', 'tournois', 'abandon', 'settle', 'stats', 'mu', 'finaux', 'passes', 'resultats', 'prog', 'multi', 'cartes', 'publique', 'liens', 'joueurs', 'store', 'styles', 'bilan', 'soldes', 'regles', 'outils', 'profil', 'pdf', 'rapport', 'noms', 'phrase', 'dictee', 'recu', 'ocr', 'tableau', 'colonnes', 'titres', 'import', 'transfert']) {
    vm.runInContext(fs.readFileSync(path.join(JS, f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  const BK = fenetre.BK;
  Object.assign(BK.CONF, reglages || {});
  BK.Auth = { user: { id: 'u1' }, token: async () => 'jeton-u1' };
  BK.Caps = { premium: false };
  return { BK, envois, ls, ctx };
}
/** js/potes.js sans écran : ses règles seules (le même pari, les unités, « il y a »). */
function potes() {
  const s = site(), rien = () => {};
  s.BK.UI = { ico: () => '' };
  s.ctx.document = { addEventListener: rien, getElementById: () => null, querySelector: () => null, visibilityState: 'visible' };
  s.ctx.setInterval = () => 0;
  vm.runInContext(fs.readFileSync(path.join(JS, 'potes.js'), 'utf8'), s.ctx, { filename: 'potes.js' });
  return Object.assign(s, { P: s.BK.Potes });
}
const pari = i => ({ selections: [{ event: 'Match ' + i, pick: 'Équipe ' + i, odds: 1.9 }], stake: 10, bookmaker: 'Winamax' });
function remplir(BK, n) { for (let i = 0; i < n; i++) BK.Store.addBet(pari(i)); }
/** Réponse GET de api/bankroll. */
const etat = (o) => Object.assign({ premium: false, acces: false, abonnement: { actif: false, statut: null, fin: null, resilie: false, client: false },
  paiement: true, bets: [], settings: null, total: 0 }, o);

/* ── Mode potes : le même pari ───────────────────────────────────────────── */
essai('potes : le même pari qu\'un pote, et seulement lui (il peut régler le mien)', () => {
  const { BK, P } = potes(), J = '2026-12-20';
  const ligne = o => Object.assign({ sport: 'Football', comp: 'Ligue 1', event: 'Paris SG - Marseille', market: '', pick: '', mk: null, mu: null, ev: null }, o);
  /** Ma ligne m, celle du pote l ; mon jour, le sien. */
  const meme = (m, l, j1, j2) => { const s = ligne(m); return P._memePari(s, { eventDate: j1 || J, sport: s.sport }, ligne(l), j2 || J); };
  const res = { type: 'res', side: 'A' }, but = { type: 'p_goal', player: 'Ousmane Dembélé' };
  // Le même : nom complet ou abrégé, accents, un jour d'écart (match de nuit).
  assert.ok(meme({ mk: res }, { mk: res }));
  assert.ok(meme({ mk: res }, { mk: res, event: 'Paris Saint-Germain - Olympique de Marseille' }));
  assert.ok(meme({ mk: but }, { mk: { type: 'p_goal', player: 'ousmane dembele' } }));
  assert.ok(meme({ mk: res }, { mk: res }, J, '2026-12-21'));
  // Pas le même : jour, sport, match, marché, camp, sens, ligne, joueur.
  assert.ok(!meme({ mk: res }, { mk: res }, J, '2026-12-22'));
  assert.ok(!meme({ mk: res }, { mk: res, sport: 'Handball' }));
  assert.ok(!meme({ mk: res }, { mk: res, event: 'Paris FC - Marseille' }), 'Paris FC n\'est pas le Paris SG');
  assert.ok(!meme({ mk: res }, { mk: res, event: 'Paris SG - Monaco' }));
  assert.ok(!meme({ mk: res }, { mk: { type: 'dnb', side: 'A' } }));
  assert.ok(!meme({ mk: res }, { mk: { type: 'res', side: 'B' } }));
  assert.ok(!meme({ mk: res }, { mk: { type: 'res', side: 'X' } }));
  assert.ok(!meme({ mk: but }, { mk: { type: 'p_goal1', player: 'Ousmane Dembélé' } }), 'buteur n\'est pas premier buteur');
  assert.ok(!meme({ mk: but }, { mk: { type: 'p_goal', player: 'Bradley Barcola' } }));
  const plus = { type: 'total', ou: 'over', line: 2.5 };
  assert.ok(meme({ mk: plus }, { mk: { type: 'total', ou: 'over', line: 2.5 } }));
  assert.ok(!meme({ mk: plus }, { mk: { type: 'total', ou: 'under', line: 2.5 } }));
  assert.ok(!meme({ mk: plus }, { mk: { type: 'total', ou: 'over', line: 3.5 } }));
  assert.ok(!meme({ mk: { type: 'btts', yes: true } }, { mk: { type: 'btts', yes: false } }));
  // Affiche notée à l'envers : le camp suit, handicap et score compris.
  const inv = { event: 'Marseille - Paris SG' };
  assert.ok(meme({ mk: res }, Object.assign({ mk: { type: 'res', side: 'B' } }, inv)));
  assert.ok(!meme({ mk: res }, Object.assign({ mk: res }, inv)));
  assert.ok(meme({ mk: { type: 'hcp', side: 'A', line: -1.5 } }, Object.assign({ mk: { type: 'hcp', side: 'B', line: -1.5 } }, inv)));
  assert.ok(meme({ mk: { type: 'score', score: '2-1' } }, Object.assign({ mk: { type: 'score', score: '1-2' } }, inv)));
  assert.ok(!meme({ mk: { type: 'score', score: '2-1' } }, Object.assign({ mk: { type: 'score', score: '2-1' } }, inv)));
  assert.ok(meme({ mk: plus }, Object.assign({ mk: plus }, inv)));
  // Match du programme ou de MatchUp : la référence tranche (deux matchs du même jour entre les mêmes).
  const ev = id => ({ id, a: 'Paris SG', b: 'Marseille', day: J });
  assert.ok(meme({ mk: res, ev: ev('oa:1') }, { mk: res, ref: 'ev:oa:1', event: 'PSG - OM' }));
  assert.ok(!meme({ mk: res, ev: ev('oa:1') }, { mk: res, ref: 'ev:oa:2' }));
  assert.ok(meme({ mk: res, ev: ev('oa:1') }, { mk: res }), 'le pote l\'a tapé à la main');
  const mu = { sport: 'Tennis', event: 'Ugo Humbert - Alex de Minaur', mk: { type: 'winner', side: 'A' }, mu: { id: '7', src: 'm', pa: 'Ugo Humbert', pb: 'Alex de Minaur', day: J } };
  assert.ok(meme(mu, { sport: 'Tennis', event: 'Humbert - De Minaur', mk: { type: 'winner', side: 'A' }, ref: 'mu:m:7' }));
  assert.ok(meme(mu, { sport: 'Tennis', event: 'Ugo Humbert - Alex de Minaur', mk: { type: 'winner', side: 'A' }, ref: 'ev:oa:9' }), 'deux programmes, le même match');
  assert.ok(!meme(mu, { sport: 'Tennis', event: 'Ugo Humbert - Alex de Minaur', mk: { type: 'winner', side: 'A' }, ref: 'mu:m:8' }));
  // Marché libre : le texte, mot pour mot ; sans rien de lisible, jamais.
  const libre = { mk: { type: 'other' }, market: 'Mi-temps / fin', pick: 'PSG / PSG' };
  assert.ok(meme(libre, { mk: { type: 'other' }, market: 'mi-temps / fin', pick: 'psg / psg' }));
  assert.ok(!meme(libre, { mk: { type: 'other' }, market: 'Mi-temps / fin', pick: 'Nul / PSG' }));
  assert.ok(!meme(libre, { mk: res, market: 'Mi-temps / fin', pick: 'PSG / PSG' }));
  assert.ok(!meme({}, {}));
  assert.ok(!meme({ event: '', mk: res }, { event: '', mk: res }), 'sans match, on ne dit rien');
  // Chaque marché à l'envers reste le même pari, dit avec les mêmes mots (« Nul ou PSG », « 1-2 » : l'ordre suit l'affiche).
  const M = BK.Markets, vus = new Set(), envers = (mk, sport, a, b, plus) => {
    const n = sport + ' ' + JSON.stringify(mk), z = M.flip(mk);
    vus.add(mk.type);
    assert.ok(M.valid(mk) && M.valid(z), n);
    assert.ok(meme({ sport, event: a + ' - ' + b, mk }, { sport, event: b + ' - ' + a, mk: z }), n + ' à l\'envers');
    assert.deepEqual(brut(M.flip(z)), brut(mk), n + ' : deux fois à l\'envers');
    if (plus || !/^(per_)?dc$|^(dc_total|dc_btts|hcp3|(per_)?score)$/.test(mk.type)) assert.equal(M.describe(z, b, a, sport).pick, M.describe(mk, a, b, sport).pick, n);
  };
  ['Tennis', 'Football', 'Basketball', 'Hockey', 'Volleyball', 'MMA'].forEach(sport => {
    const [a, b] = PARIS.CAMPS[sport];
    PARIS(BK, sport).forEach((mk, i, l) => {
      envers(mk, sport, a, b);
      // Le pari d'à côté n'en change qu'une chose (le set, la mi-temps, la ligne, la statistique, le camp) : ce n'est plus le même.
      if (i) assert.ok(!meme({ sport, event: a + ' - ' + b, mk }, { sport, event: a + ' - ' + b, mk: l[i - 1] }), sport + ' ' + JSON.stringify([l[i - 1], mk]));
    });
  });
  const qui = type => (M.duo(type) ? 'Ousmane Dembélé & Bradley Barcola' : 'Ousmane Dembélé');
  Object.keys(M.JOUEUR).forEach(type => envers(M.JOUEUR[type].unite ? { type, player: 'Ousmane Dembélé', ou: 'over', line: 1.5 } : Object.assign({ type, player: qui(type) }, type === 'p_other' ? { texte: 'plus de 1,5 tacle' } : {}), 'Football', 'Paris SG', 'Marseille'));
  assert.deepEqual(Object.keys(M.NEEDS).filter(x => x !== 'other' && !vus.has(x)), [], 'aucun marché oublié');
});

essai('potes : unités et dates dites comme on les dit', () => {
  const { P } = potes(), lisse = t => t.replace(/\u00a0/g, ' ');
  assert.deepEqual([1, 0.5, 1.25, 1000, 0].map(x => lisse(P._un(x))), ['1 u', '0,5 u', '1,25 u', '1000 u', '0 u']);
  assert.deepEqual([0.85, -0.5, 0, 0.001, -2].map(x => lisse(P._un(x, true))), ['+0,85 u', '−0,5 u', '0 u', '0 u', '−2 u']);
  const il = ms => lisse(P._ilya(new Date(Date.now() - ms).toISOString()));
  assert.equal(il(5e3), 'à l\'instant');
  assert.equal(il(125e3), 'il y a 2 min');
  assert.equal(il(3 * 3600e3), 'il y a 3 h');
  assert.match(il(28 * 3600e3), /^hier$|^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/);
  assert.match(il(40 * 24 * 3600e3), /^\d{1,2} \S+/);
  assert.equal(P._ilya('n\'importe quoi'), '');
  assert.equal(P._ilya(null), '');
});

/* ── Essai gratuit ───────────────────────────────────────────────────────── */
essai('essai : 20 paris sur l\'appareil, le 21e refusé (code « essai »)', () => {
  const { BK } = site();
  BK.Store.boot(null);
  assert.deepEqual(brut(BK.Store.essai()), { limite: 20, utilises: 0, restants: 20, plein: false });
  remplir(BK, 19);
  assert.deepEqual(brut(BK.Store.essai()), { limite: 20, utilises: 19, restants: 1, plein: false });
  remplir(BK, 1);
  assert.equal(BK.Store.essai().plein, true);
  assert.throws(() => BK.Store.addBet(pari(99)), e => e.code === 'essai' && /essai gratuit est terminé/.test(e.message));
  assert.equal(BK.Store.state.bets.length, 20);
});

essai('essai : les paris restent modifiables, réglables, supprimables ; supprimer libère une place', () => {
  const { BK } = site();
  BK.Store.boot(null);
  remplir(BK, 20);
  const id = BK.Store.state.bets[0].id;
  assert.equal(BK.Store.updateBet(id, { status: 'won' }, { manual: true }).status, 'won');
  BK.Store.saveSettings({ initialBankroll: 500 });
  BK.Store.deleteBet(id);
  assert.equal(BK.Store.essai().restants, 1);
  BK.Store.addBet(pari(50));
  assert.equal(BK.Store.essai().plein, true);
});

essai('essai : import et sauvegardes jamais bornés (pas de données en otage)', () => {
  const { BK } = site();
  BK.Store.boot(null);
  remplir(BK, 20);
  const n = BK.Store.importData({ bets: Array.from({ length: 35 }, (_, i) => Object.assign(pari(i), { id: 'import' + String(i).padStart(4, '0') })) });
  assert.equal(n, 35);
  assert.equal(BK.Store.state.bets.length, 55);
  assert.deepEqual(brut(BK.Store.essai()), { limite: 20, utilises: 55, restants: 0, plein: true });
});

essai('essai : la limite vient de BK.CONF.ESSAI et survit au rechargement', () => {
  const a = site(null, { ESSAI: 3 });
  a.BK.Store.boot(null);
  remplir(a.BK, 3);
  assert.throws(() => a.BK.Store.addBet(pari(9)), e => e.code === 'essai');
  // Même stockage, nouveau chargement.
  const b = site(null, { ESSAI: 3 });
  for (const [k, v] of a.ls) b.ls.set(k, v);
  b.BK.Store.boot(null);
  assert.equal(b.BK.Store.essai().plein, true);
});

essai('essai : aucun en mode exemple, ni pour un compte qui a l\'accès ou Premium', () => {
  const { BK } = site();
  BK.Store.boot(null);
  remplir(BK, 20);
  BK.Store.access.acces = true;
  assert.equal(BK.Store.essai(), null);
  BK.Store.addBet(pari(21));
  BK.Store.access.acces = false;
  BK.Caps.premium = true;
  assert.equal(BK.Store.essai(), null);
  BK.Caps.premium = false;
  assert.equal(BK.Store.essai().plein, true);
  BK.Store.startDemo({ settings: {}, bets: [] });
  assert.throws(() => BK.Store.addBet(pari(1)), e => e.readonly && e.code !== 'essai');
});

/* ── Accès décidé par le serveur ─────────────────────────────────────────── */
essai('accès : abonné → synchro (cloud), plus d\'essai', async () => {
  const { BK, envois } = site(m => (m === 'GET' ? { status: 200, data: etat({ acces: true, abonnement: { actif: true, statut: 'active', fin: '2027-01-20T00:00:00Z', resilie: false, client: true } }) } : { status: 200, data: { ok: true } }));
  BK.Store.boot(null);
  assert.equal(await BK.Store.connect('u1'), 'cloud');
  assert.equal(BK.Store.essai(), null);
  assert.equal(BK.Store.access.abonnement.statut, 'active');
  assert.equal(envois[0].jeton, 'Bearer jeton-u1');
});

essai('accès : compte sans accès → appareil (raison « free »), proposition de copie des anciens paris', async () => {
  const anciens = [1, 2].map(i => ({ id: 'ancien' + i, data: { id: 'ancien' + i, status: 'won', selections: [{ event: 'A' }], stake: 5, updatedAt: '2026-11-01T00:00:00Z' } }));
  const { BK } = site(m => ({ status: 200, data: etat({ bets: anciens, abonnement: { actif: false, statut: 'canceled', fin: '2026-11-01T00:00:00Z', resilie: false, client: true } }) }));
  BK.Store.boot(null);
  assert.equal(await BK.Store.connect('u1'), 'device');
  assert.equal(BK.Store.reason, 'free');
  assert.equal(BK.Store.offers.copy.n, 2);
  assert.equal(BK.Store.copyAccount(), 2);
  assert.equal(BK.Store.state.bets.length, 2);
  assert.equal(BK.Store.essai().utilises, 2);
});

essai('accès : serveur d\'avant l\'abonnement (sans « acces ») → Premium fait foi', async () => {
  const a = site(() => ({ status: 200, data: { premium: true, bets: [], settings: null } }));
  a.BK.Store.boot(null);
  assert.equal(await a.BK.Store.connect('u1'), 'cloud');
  const b = site(() => ({ status: 200, data: { premium: false, bets: [], settings: null } }));
  b.BK.Store.boot(null);
  assert.equal(await b.BK.Store.connect('u1'), 'device');
});

essai('accès coupé en cours de session (403) : paris recopiés sur l\'appareil, accès noté fermé, essai rétabli', async () => {
  let ouvert = true;
  const { BK } = site((m, c) => {
    if (m === 'GET') return { status: 200, data: etat({ acces: ouvert, bets: [{ id: 'srv000001', data: { id: 'srv000001', status: 'lost', selections: [{ event: 'A' }], stake: 5 } }] }) };
    return ouvert ? { status: 200, data: { ok: true } } : { status: 403, data: { error: 'acces_requis' } };
  });
  BK.Store.boot(null);
  await BK.Store.connect('u1');
  assert.equal(BK.Store.mode, 'cloud');
  ouvert = false;
  BK.Store.addBet(pari(1));
  await BK.Store.flush();
  assert.equal(BK.Store.mode + '/' + BK.Store.reason, 'device/lapsed');
  assert.equal(BK.Store.access.acces, false);
  assert.equal(BK.Store.state.bets.length, 2, 'le pari pas envoyé est gardé');
  assert.ok(BK.Store.notice && /n'est plus actif/.test(BK.Store.notice.text));
  assert.deepEqual(brut(BK.Store.essai()), { limite: 20, utilises: 2, restants: 18, plein: false });
});

essai('déconnexion : l\'accès connu est oublié', async () => {
  const { BK } = site(m => (m === 'GET' ? { status: 200, data: etat({ acces: true }) } : { status: 200, data: { ok: true } }));
  BK.Store.boot(null);
  await BK.Store.connect('u1');
  await BK.Store.disconnect();
  assert.deepEqual(brut(BK.Store.access), { connu: false, premium: false, acces: false, abonnement: null, paiement: false, formules: null, scores: [], detail: false, serv: false });
  assert.notEqual(BK.Store.essai(), null);
});

/* ── Paiement, portail, relecture ────────────────────────────────────────── */
essai('paiement : demande conforme (version des CGV, accès immédiat, page de retour)', async () => {
  const { BK, envois } = site((m, c) => (c && c.op === 'checkout' ? { status: 200, data: { url: 'https://checkout.stripe.com/c/pay/cs_test_1' } } : { status: 200, data: etat() }));
  BK.Store.boot(null);
  assert.equal(await BK.Store.checkout(), 'https://checkout.stripe.com/c/pay/cs_test_1');
  const d = envois.find(e => e.corps && e.corps.op === 'checkout');
  assert.deepEqual(d.corps, { op: 'checkout', formule: 'mensuel', cgv: BK.CONF.CGV, acces_immediat: true, retour: 'https://sika344.github.io/bankroll-manager/' });
  assert.equal(d.methode, 'POST');
});

essai('formule annuelle : proposée si le serveur la vend ; jamais un paiement mensuel à la place de l\'annuel', async () => {
  let echo = true, formules = ['mensuel', 'annuel'];
  const { BK, envois } = site((m, c) => {
    if (c && c.op === 'checkout') return { status: 200, data: Object.assign({ url: 'https://checkout.stripe.com/c/pay/cs_test_9' }, echo ? { formule: c.formule } : {}) };
    return { status: 200, data: Object.assign(etat(), formules ? { formules } : {}) };
  });
  BK.Store.boot(null);
  assert.equal(BK.Store.annuel(), true, 'visiteur : selon BK.CONF.ANNUEL');
  await BK.Store.connect('u1');
  assert.equal(BK.Store.annuel(), true, 'compte : le serveur la vend');
  assert.equal(await BK.Store.checkout('annuel'), 'https://checkout.stripe.com/c/pay/cs_test_9');
  assert.equal(envois.filter(e => e.corps && e.corps.op === 'checkout').pop().corps.formule, 'annuel');
  // Serveur qui ne renvoie pas la formule (ancienne version) : pas de redirection.
  echo = false;
  await assert.rejects(BK.Store.checkout('annuel'), e => e.code === 'formule_indisponible');
  assert.equal(BK.Store.annuel(), false, 'offre repliée sur la formule mensuelle');
  assert.equal(await BK.Store.checkout('mensuel'), 'https://checkout.stripe.com/c/pay/cs_test_9');
  // Serveur sans « formules » : mensuel seulement.
  formules = null;
  await BK.Store.connect('u1');
  assert.equal(BK.Store.annuel(), false);
});

essai('paiement : erreurs du serveur remontées avec leur code (409, 503) ; réponse sans adresse refusée', async () => {
  let rep = { status: 409, data: { error: 'deja_premium', premium: true } };
  const { BK } = site(() => rep);
  BK.Store.boot(null);
  await assert.rejects(BK.Store.checkout(), e => e.status === 409 && e.body.error === 'deja_premium');
  rep = { status: 503, data: { error: 'paiement_indisponible', message: 'L\'abonnement n\'est pas encore ouvert. Réessaie bientôt.' } };
  await assert.rejects(BK.Store.checkout(), e => e.status === 503 && /pas encore ouvert/.test(e.message));
  rep = { status: 200, data: {} };
  await assert.rejects(BK.Store.checkout(), /Page de paiement indisponible/);
  await assert.rejects(BK.Store.portail(), /Gestion de l'abonnement indisponible/);
});

essai('paiement : sans session, rien n\'est envoyé', async () => {
  const { BK, envois } = site(() => ({ status: 200, data: {} }));
  BK.Auth.token = async () => null;
  BK.Store.boot(null);
  await assert.rejects(BK.Store.checkout(), e => e.status === 401);
  assert.equal(envois.length, 0);
});

essai('relecture après paiement : l\'accès s\'ouvre et la synchro démarre', async () => {
  let paye = false;
  const { BK } = site((m, c) => {
    if (c && c.op === 'verifier') return { status: 200, data: { premium: false, acces: paye, abonnement: { actif: paye, statut: paye ? 'active' : null, fin: null, resilie: false, client: true }, paiement: true } };
    if (m === 'GET') return { status: 200, data: etat({ acces: paye }) };
    return { status: 200, data: { ok: true } };
  });
  BK.Store.boot(null);
  await BK.Store.connect('u1');
  assert.equal(BK.Store.mode, 'device');
  assert.equal((await BK.Store.verifier()).acces, false);
  assert.equal(BK.Store.mode, 'device');
  paye = true;
  assert.equal((await BK.Store.verifier()).acces, true);
  assert.equal(BK.Store.mode, 'cloud');
  assert.equal(BK.Store.essai(), null);
});

/* ── Tous sports : tickets, marchés, règlement par le score ─────────────── */
essai('tickets tous sports : marché et camp lus sans deviner (« Vainqueur » au rugby : à part du 1N2)', () => {
  const { BK } = site();
  const p = (m, sel, a, b, sp) => brut(BK.Markets.parseAny(m, sel, a, b, sp));
  assert.deepEqual(p('1N2', 'PSG', 'PSG', 'OM', 'Football'), { type: 'res', side: 'A' });
  assert.deepEqual(p('Résultat du match', 'Match nul', 'PSG', 'OM', 'Football'), { type: 'res', side: 'X' });
  assert.deepEqual(p('Double chance', 'PSG ou match nul', 'PSG', 'OM', 'Football'), { type: 'dc', dc: '1X' });
  assert.deepEqual(p('Remboursé si match nul', 'OM', 'PSG', 'OM', 'Football'), { type: 'dnb', side: 'B' });
  assert.deepEqual(p('Les deux équipes marquent', 'Oui', 'PSG', 'OM', 'Football'), { type: 'btts', yes: true });
  // Handicap européen (3 issues) : la ligne est portée par le premier camp.
  assert.deepEqual(p('Handicap', 'OM (+1)', 'PSG', 'OM', 'Football'), { type: 'hcp3', side: 'B', line: -1 });
  assert.deepEqual(p('Handicap asiatique', 'PSG -0,75', 'PSG', 'OM', 'Football'), { type: 'hcp', side: 'A', line: -0.75 });
  assert.deepEqual(p('Nombre total de buts', 'Plus de 2,5', 'PSG', 'OM', 'Football'), { type: 'total', ou: 'over', line: 2.5 });
  assert.deepEqual(p('Nombre de buts PSG', 'Moins de 1,5', 'PSG', 'OM', 'Football'), { type: 'team_total', side: 'A', ou: 'under', line: 1.5 });
  assert.deepEqual(p('Score exact', '2-1', 'PSG', 'OM', 'Football'), { type: 'score', score: '2-1' });
  assert.deepEqual(p('Total de points', 'Moins de 220,5', 'Lakers', 'Celtics', 'Basketball'), { type: 'total', ou: 'under', line: 220.5 });
  assert.deepEqual(p('Vainqueur', 'Rangers', 'Rangers', 'Bruins', 'Hockey'), { type: 'winner', side: 'A' });
  assert.deepEqual(p('Handicap maps', 'G2 +1,5', 'Vitality', 'G2', 'eSport'), { type: 'hcp', side: 'B', line: 1.5 });
  assert.deepEqual(p('Vainqueur du combat', 'Aspinall', 'Jones', 'Aspinall', 'MMA'), { type: 'winner', side: 'B' });
  assert.deepEqual(p('Vainqueur', 'Sinner', 'Sinner', 'Alcaraz', 'Tennis'), { type: 'winner', side: 'A' });
  assert.deepEqual(p('Nombre de buts - 2e mi-temps', 'Plus de 0,5', 'PSG', 'OM', 'Football'), { type: 'per_total', per: 'h2', ou: 'over', line: 0.5 });
  // « Vainqueur » quand le nul existe : ni le 1N2, ni « remboursé si nul ». Marché inconnu : jamais deviné.
  assert.deepEqual(p('Vainqueur', 'Toulouse', 'Toulouse', 'La Rochelle', 'Rugby'), { type: 'win_match', side: 'A' });
  assert.equal(p('Buteur de la tête', 'Dembélé', 'PSG', 'OM', 'Football'), null);
});

/* ── Paris sur un joueur (sports collectifs) ─────────────────────────────── */
essai('joueurs : libellés des bookmakers lus (marché, nom, ligne) ; ce qui n\'est pas sûr n\'est jamais deviné', () => {
  const { BK } = site();
  const camps = { Football: ['PSG', 'Real Madrid'], Basketball: ['Spurs', 'Lakers'], Rugby: ['Toulouse', 'La Rochelle'], Hockey: ['Rangers', 'Bruins'], 'Football US': ['Chiefs', 'Eagles'], eSport: ['Vitality', 'G2'] };
  const lu = (sp, m, p) => brut(BK.Markets.parseAny(m, p, camps[sp][0], camps[sp][1], sp));
  const plus = (type, player, line) => ({ type, player, ou: 'over', line });
  const M = 'Kylian Mbappé', W = 'Victor Wembanyama', K = 'Travis Kelce';
  for (const [sp, marche, choix, attendu] of [
    ['Football', 'Buteur', M, { type: 'p_goal', player: M }],
    ['Football', '', 'Kylian Mbappé buteur', { type: 'p_goal', player: M }],
    ['Football', 'Buteur : Mbappé', '', { type: 'p_goal', player: 'Mbappé' }],
    ['Football', 'Buteur', 'MBAPPE K.', { type: 'p_goal', player: 'Mbappe K.' }],
    ['Football', 'Buteur', 'Mbappé, Kylian', { type: 'p_goal', player: M }],
    ['Football', 'Buteur à tout moment', 'Kylian Mbappé (Real Madrid)', { type: 'p_goal', player: M }],
    ['Football', 'Kylian Mbappé marque', 'Oui', { type: 'p_goal', player: M }],
    ['Football', '1er buteur', M, { type: 'p_first', player: M }],
    ['Football', 'Buteur', 'Kylian Mbappé 2 buts ou plus', { type: 'p_goals2', player: M }],
    ['Football', 'Passeur décisif', 'Vitinha', { type: 'p_assist', player: 'Vitinha' }],
    ['Football', 'Buteur ou passeur', M, { type: 'p_goalassist', player: M }],
    ['Football', 'Tirs cadrés - Kylian Mbappé', '2 ou plus', plus('p_sot', M, 1.5)],
    ['Basketball', 'Points de Victor Wembanyama', 'Plus de 24,5', plus('p_pts', W, 24.5)],
    ['Basketball', 'Points', 'V. Wembanyama - Plus de 24,5', plus('p_pts', 'V. Wembanyama', 24.5)],
    ['Basketball', '', 'Victor Wembanyama 25+ points', plus('p_pts', W, 24.5)],
    ['Basketball', 'Points + Rebonds + Passes de Victor Wembanyama', 'Plus de 38,5', plus('p_pra', W, 38.5)],
    ['Basketball', 'Rebonds de Victor Wembanyama', 'Moins de 10,5', { type: 'p_reb', player: W, ou: 'under', line: 10.5 }],
    ['Basketball', 'Double-double', W, { type: 'p_dd', player: W }],
    ['Rugby', 'Marqueur d\'essai', 'Antoine Dupont (Toulouse)', { type: 'p_try', player: 'Antoine Dupont' }],
    ['Hockey', 'Points de David Pastrnak', '1 ou plus', plus('p_pts', 'David Pastrnak', 0.5)],
    ['Football US', 'Anytime touchdown scorer', K, { type: 'p_td', player: K }],
    ['Football US', 'Yards à la passe de Patrick Mahomes', 'Plus de 265,5', plus('p_passyd', 'Patrick Mahomes', 265.5)],
    ['eSport', 'Kills de s1mple', 'Plus de 17,5', plus('p_kills', 's1mple', 17.5)],
    // Ambigu, autre règle ou autre période : laissé en marché libre.
    ['Football', 'Dernier buteur', M, null], ['Football', 'Buteur en 2ème mi-temps', M, null], ['Football', 'Buteur en 1ère mi-temps', M, { type: 'p_goalh1', player: 'Kylian Mbappé' }], ['Football', 'Buteur', 'Kylian Mbappé (de la tête)', null],
    ['Football', 'Buteur sur penalty', M, null], ['Football', 'Buteur et victoire', 'Kylian Mbappé et Real Madrid', null], ['Football', 'Buteur', 'Aucun buteur', null],
    ['Football', 'Kylian Mbappé marque', 'Non', null], ['Basketball', 'Points de Victor Wembanyama - 1er quart-temps', 'Plus de 6,5', null],
    ['Basketball', 'Rebonds + passes de Victor Wembanyama', 'Plus de 16,5', null]
  ]) eq(lu(sp, marche, choix), attendu, sp + ' : ' + marche + ' / ' + choix);
  // L'équipe dont le joueur porte presque le nom : « Milan Škriniar » n'est pas l'AC Milan.
  eq(brut(BK.Markets.parseAny('Buteur', 'Milan Škriniar', 'Inter', 'AC Milan', 'Football')), { type: 'p_goal', player: 'Milan Škriniar' });
});

essai('corners, cartons, tirs, essais, rebonds : jamais réglés comme les buts ou les points du match', () => {
  const { BK } = site();
  const lu = (m, p, a, b, sp) => brut(BK.Markets.parseAny(m, p, a, b, sp));
  for (const [m, p, sp] of [['Nombre d\'essais', 'Plus de 5,5', 'Rugby'], ['Nombre de rebonds', 'Plus de 90,5', 'Basketball'], ['Contres de Victor Wembanyama', 'Plus de 3,5', 'Basketball'],
    // D'une mi-temps, deux rouges, le handicap, le premier, les points de cartons : aucun résultat ne le dit.
    ['Nombre de corners - 1re mi-temps', 'Plus de 4,5', 'Football'], ['Nombre de corners de Lyon - 1re mi-temps', 'Plus de 1,5', 'Football'], ['Nombre de cartons rouges', 'Plus de 1,5', 'Football'], ['Handicap corners', 'Lyon -1,5', 'Football'],
    ['Corners pair / impair', 'Pair', 'Football'], ['1er corner', 'Lyon', 'Football'], ['Nombre de points de cartons', 'Plus de 45,5', 'Football'], ['Nombre de passes', 'Plus de 800,5', 'Football'], ['Possession de balle', 'Lyon plus de 55', 'Football']]) {
    assert.equal(lu(m, p, 'Lyon', 'Lens', sp), null, sp + ' : ' + m + ' / ' + p);
  }
  // Ceux d'une équipe, les tirs, les fautes, l'équipe qui en a le plus : leur propre marché aussi.
  for (const [m, p, voulu] of [['Nombre de tirs cadrés', 'Plus de 8,5', { type: 'stat_ou', quoi: 'sot', ou: 'over', line: 8.5 }], ['Nombre de tirs', 'Plus de 24,5', { type: 'stat_ou', quoi: 'shots', ou: 'over', line: 24.5 }],
    ['Nombre de fautes', 'Moins de 22,5', { type: 'stat_ou', quoi: 'fouls', ou: 'under', line: 22.5 }], ['Nombre de hors-jeu', 'Plus de 3,5', { type: 'stat_ou', quoi: 'offs', ou: 'over', line: 3.5 }],
    ['Nombre de corners de Lyon', 'Plus de 4,5', { type: 'stat_team', quoi: 'corners', side: 'A', ou: 'over', line: 4.5 }], ['Nombre de corners', 'Lyon plus de 4,5', { type: 'stat_team', quoi: 'corners', side: 'A', ou: 'over', line: 4.5 }],
    ['Nombre de corners - Lens', 'Moins de 3,5', { type: 'stat_team', quoi: 'corners', side: 'B', ou: 'under', line: 3.5 }], ['Équipe avec le plus de corners', 'Lyon', { type: 'stat_most', quoi: 'corners', side: 'A' }],
    ['Équipe avec le plus de cartons', 'Lens', { type: 'stat_most', quoi: 'cards', side: 'B' }], ['Équipe avec le plus de corners', 'Égalité', { type: 'stat_most', quoi: 'corners', side: 'X' }], ['Carton rouge dans le match', 'Oui', { type: 'red', yes: true }]]) {
    eq(lu(m, p, 'Lyon', 'Lens', 'Football'), voulu, m + ' / ' + p);
  }
  // Corners et cartons du match : leur propre marché, jugé sur les statistiques du match.
  for (const [m, p, voulu] of [['Nombre de corners', 'Plus de 9,5', ['corners', 'over', 9.5]], ['Total corners', 'Moins de 9,5', ['corners', 'under', 9.5]], ['', 'Plus de 9,5 corners', ['corners', 'over', 9.5]],
    ['Nombre de cartons', 'Plus de 4,5', ['cards', 'over', 4.5]], ['Total de cartons jaunes', 'Moins de 3,5', ['cards', 'under', 3.5]]]) {
    eq(lu(m, p, 'Lyon', 'Lens', 'Football'), { type: voulu[0], ou: voulu[1], line: voulu[2] }, m + ' / ' + p);
  }
  // Les vrais totaux restent lus.
  eq(lu('Nombre de buts', 'Plus de 2,5', 'Lyon', 'Lens', 'Football'), { type: 'total', ou: 'over', line: 2.5 });
  eq(lu('Nombre de points (prolongations incluses)', 'Plus de 220,5', 'Spurs', 'Lakers', 'Basketball'), { type: 'total', ou: 'over', line: 220.5 });
  eq(lu('Points des Lakers', 'Plus de 110,5', 'Spurs', 'Lakers', 'Basketball'), { type: 'team_total', side: 'B', ou: 'over', line: 110.5 });
});

essai('joueurs : chaque marché de chaque sport, écrit par le site puis relu à l\'identique', () => {
  const { BK } = site();
  const { Markets: M, Sports: S } = BK;
  let n = 0;
  for (const sp of S.LIST) {
    const I = S.info(sp);
    if (!I.joueurs) continue;
    const noms = M.typesFor(sp).map(t => t[1]);
    assert.equal(new Set(noms).size, noms.length, sp + ' : deux marchés du même nom');
    for (const type of I.joueurs.markets) for (const nom of [I.joueurs.ex, 'N\'Golo Kanté', 'P.J. Washington', 'Marc-André ter Stegen', 'Son']) for (const ou of ['over', 'under']) {
      const player = M.duo(type) ? nom + ' & Bradley Barcola' : nom, mk = M.JOUEUR[type].unite ? { type, player, ou, line: 1.5 } : type === 'p_other' ? { type, player, texte: 'plus de 3,5 contres' } : { type, player };
      assert.equal(M.valid(mk), true, type);
      const d = M.describe(mk, I.exA, I.exB, sp), r = brut(M.parseAny(d.market, d.pick, I.exA, I.exB, sp));
      eq(Object.entries(r || {}).sort(), Object.entries(mk).sort(), sp + ' : ' + d.market + ' / ' + d.pick);
      n++;
    }
  }
  assert.ok(n > 400, n + ' allers-retours');
});

essai('joueurs : « a marqué ? », « combien de points ? » règlent tous les paris sur ce joueur dans ce match, et eux seuls', () => {
  const { BK } = site();
  const { evaluatePlayer: ev, byScore, byPlayer } = BK.Settle;
  // Oui ou non ; un nombre et sa ligne (tout rond : remboursé) ; n'a pas joué : remboursé.
  const but = { type: 'p_goal', player: 'Ousmane Dembélé' }, pts = (ou, line) => ({ type: 'p_pts', player: 'Victor Wembanyama', ou, line });
  eq([ev(but, { oui: true }), ev(but, { oui: false }), ev(but, { absent: true }), ev(but, { n: 2 })], ['won', 'lost', 'void', null]);
  eq([ev(pts('over', 24.5), { n: 25 }), ev(pts('over', 24.5), { n: 24 }), ev(pts('under', 24.5), { n: 0 }), ev(pts('over', 25), { n: 25 }), ev(pts('over', 24.5), { absent: true }), ev(pts('over', 24.5), { oui: true })],
    ['won', 'lost', 'won', 'void', 'void', null]);
  eq([ev({ type: 'p_goal', player: '' }, { oui: true }), ev({ type: 'total', ou: 'over', line: 2.5 }, { n: 3 })], [null, null], 'sans nom, ou un marché du match : rien');
  assert.equal(BK.Settle.evaluateTeam(but, { a: 5, b: 0 }, 'Football'), null, 'le score ne dit pas qui a marqué');

  BK.Store.boot(null);
  const t = '2026-12-20', apres = id => BK.Store.state.bets.find(x => x.id === id);
  const add = (sels, o) => BK.Store.addBet(Object.assign({ stake: 10, bookmaker: 'Winamax', eventDate: t, betDate: t, selections: sels }, o)).id;
  const foot = (mk, odds, event) => ({ sport: 'Football', event: event || 'PSG - OM', mk, odds });
  const simple = add([foot(but, 2)]);
  const inverse = add([foot({ type: 'p_goal', player: 'dembele ousmane' }, 2.2, 'OM - PSG'), foot({ type: 'res', side: 'A' }, 1.5, 'Lens - Lille')]);
  const double = add([foot({ type: 'p_goals2', player: 'Ousmane Dembélé' }, 5)]);
  const autre = add([foot({ type: 'p_goal', player: 'Moussa Dembélé' }, 4)]);
  const ailleurs = add([foot(but, 2.1, 'PSG - Lyon')], { eventDate: '2027-01-10', betDate: '2027-01-10' });
  const cible = { sport: 'Football', a: 'PSG', b: 'OM', day: t }, T = Date.parse('2026-12-21T09:00:00Z');
  // Le score seul : rappelé, avec la question à poser.
  BK.Store.applyUserPatches(byScore(BK.Store.state.bets, cible, { a: 3, b: 1 }, T).map(x => ({ id: x.id, patch: x.patch })));
  eq([apres(simple).status, apres(simple).selections[0].review], ['pending', { reason: 'joueur', score: '3-1' }]);
  // La réponse : même joueur écrit à l'envers et sans accent compris.
  const res = byPlayer(BK.Store.state.bets, cible, but, { oui: true }, T);
  eq(res.map(x => x.id).sort(), [simple, inverse].sort(), 'ni « au moins 2 buts », ni l\'autre Dembélé, ni l\'autre match');
  BK.Store.applyUserPatches(res.map(x => ({ id: x.id, patch: x.patch })));
  eq([apres(simple).status, BK.Stats.betProfit(apres(simple)), apres(simple).selections[0].settle.by, apres(simple).selections[0].settle.score, apres(simple).selections[0].review],
    ['won', 10, 'joueur', 'Ousmane Dembélé a marqué', null]);
  eq([apres(inverse).status, apres(inverse).selections.map(s => s.result)], ['pending', ['won', 'pending']]);
  eq([double, autre, ailleurs].map(id => apres(id).status), ['pending', 'pending', 'pending']);
});

essai('joueurs : un même joueur écrit autrement est regroupé, deux joueurs ne sont jamais confondus', () => {
  const { BK } = site();
  const noms = l => { const o = BK.Markets.nomsJoueurs(l); return brut(l.map(x => o[BK.Markets.cleJoueur(x)].nom)); };
  eq(noms(['Dembélé', 'Ousmane Dembélé', 'O. Dembélé', 'dembele ousmane', 'Ousmane Dembélé']), Array(5).fill('Ousmane Dembélé'));
  eq(noms(['V. Wembanyama', 'Wembanyama', 'Victor Wembanyama']), Array(3).fill('Victor Wembanyama'));
  eq(noms(['P.J. Tucker', 'PJ Tucker', 'P.J. Tucker']), Array(3).fill('P.J. Tucker'));
  // Deux joueurs du même nom : « Dembélé » tout court ne se range avec aucun des deux.
  const x = noms(['Dembélé', 'Ousmane Dembélé', 'Moussa Dembélé', 'O. Dembélé']);
  eq(x, ['Dembélé', 'Ousmane Dembélé', 'Moussa Dembélé', 'Ousmane Dembélé']);
});

essai('règlement par le score : chaque marché, lignes en quart, prolongation au hockey, nul en MMA', () => {
  const { BK } = site();
  const ev = (mk, r, sp) => BK.Settle.evaluateTeam(mk, r, sp);
  assert.equal(ev({ type: 'res', side: 'A' }, { a: 2, b: 1 }, 'Football'), 'won');
  assert.equal(ev({ type: 'dc', dc: '12' }, { a: 1, b: 1 }, 'Football'), 'lost');
  assert.equal(ev({ type: 'dnb', side: 'A' }, { a: 1, b: 1 }, 'Football'), 'void');
  assert.equal(ev({ type: 'total', ou: 'over', line: 2.25 }, { a: 1, b: 1 }, 'Football'), 'halflost');
  assert.equal(ev({ type: 'hcp', side: 'A', line: -0.75 }, { a: 1, b: 0 }, 'Football'), 'halfwon');
  assert.equal(ev({ type: 'hcp3', side: 'X', line: -1 }, { a: 1, b: 0 }, 'Football'), 'won');
  assert.equal(ev({ type: 'hcp3', side: 'B', line: -1 }, { a: 1, b: 0 }, 'Football'), 'lost');
  assert.equal(ev({ type: 'team_total', side: 'B', ou: 'under', line: 1.5 }, { a: 3, b: 1 }, 'Football'), 'won');
  assert.equal(ev({ type: 'btts', yes: false }, { a: 2, b: 0 }, 'Football'), 'won');
  assert.equal(ev({ type: 'score', score: '2-1' }, { a: 2, b: 1 }, 'Football'), 'won');
  assert.equal(ev({ type: 'odd_even', par: 'odd' }, { a: 2, b: 1 }, 'Football'), 'won');
  assert.equal(ev({ type: 'total', ou: 'over', line: 3.5 }, { a: 3, b: 1 }, 'Volleyball'), 'won');
  // Hockey : le 1N2 se joue sur 60 min, « Vainqueur » compte la prolongation.
  assert.equal(ev({ type: 'res', side: 'X' }, { a: 3, b: 3, ot: 'B' }, 'Hockey'), 'won');
  assert.equal(ev({ type: 'winner', side: 'B' }, { a: 3, b: 3, ot: 'B' }, 'Hockey'), 'won');
  // Égalité sans vainqueur connu : pas de réglage deviné.
  assert.equal(ev({ type: 'winner', side: 'A' }, { a: 2, b: 2 }, 'Football'), null);
  assert.equal(ev({ type: 'winner', side: 'A' }, { winner: 'X' }, 'MMA'), 'void');
});

essai('règlement par le score : tous les paris du match d\'un coup, à l\'envers compris ; ni autre sport ni saison suivante', () => {
  const { BK } = site();
  BK.Store.boot(null);
  const t = '2026-12-20';
  const add = (sels, o) => BK.Store.addBet(Object.assign({ stake: 10, bookmaker: 'Winamax', eventDate: t, betDate: t, selections: sels }, o));
  const a = add([{ sport: 'Football', event: 'PSG - OM', mk: { type: 'res', side: 'A' }, odds: 1.8 }]);
  const b = add([{ sport: 'Football', event: 'OM - PSG', mk: { type: 'total', ou: 'over', line: 2.5 }, odds: 1.9 },
    { sport: 'Basketball', event: 'Lakers - Celtics', mk: { type: 'winner', side: 'A' }, odds: 1.5 }]);
  const c = add([{ sport: 'Football', event: 'PSG - OM', mk: { type: 'other' }, market: 'But avant la 30e minute', pick: 'Oui', odds: 1.9 }]);
  add([{ sport: 'Football', event: 'PSG - OM', mk: { type: 'res', side: 'A' }, odds: 1.7 }], { eventDate: '2027-08-15', betDate: '2027-08-15' });
  add([{ sport: 'Handball', event: 'PSG - OM', mk: { type: 'res', side: 'A' }, odds: 1.7 }]);
  const res = BK.Settle.byScore(BK.Store.state.bets, { sport: 'Football', a: 'PSG', b: 'OM', day: t }, { a: 2, b: 1 }, Date.parse('2026-12-21T09:00:00Z'));
  const par = Object.fromEntries(res.map(x => [x.id, x]));
  assert.deepEqual(Object.keys(par).sort(), [a.id, b.id, c.id].sort());
  assert.equal(par[a.id].patch.status, 'won');
  assert.equal(par[a.id].patch.settledAt, '2026-12-20T21:00:00.000Z');
  // Combiné : la ligne du match est réglée (vue de « OM - PSG » : 1-2), l'autre attend.
  assert.equal(par[b.id].patch.status, undefined);
  assert.equal(par[b.id].patch.selections[0].result, 'won');
  assert.equal(par[b.id].patch.selections[0].settle.score, '1-2');
  assert.equal(par[b.id].patch.selections[1].result, 'pending');
  // Marché libre : rien de deviné, le score est rappelé.
  assert.deepEqual(brut(par[c.id].patch.selections[0].review), { reason: 'manual', score: '2-1' });
  // Un pari réglé à la main puis rouvert : la saisie du score passe outre le verrou.
  BK.Store.updateBet(a.id, { status: 'lost' }, { manual: true });
  BK.Store.updateBet(a.id, { status: 'pending' }, { manual: true });
  assert.equal(BK.Store.applyUserPatches(res.map(x => ({ id: x.id, patch: x.patch }))), 3);
  const apres = id => BK.Store.state.bets.find(x => x.id === id);
  assert.equal(apres(a.id).status, 'won');
  assert.equal(BK.Stats.betProfit(apres(a.id)), 8);
  assert.equal(apres(b.id).status, 'pending');
  assert.equal(apres(c.id).selections[0].review.reason, 'manual');
});

essai('magasin, tous sports : textes du marché recalculés, sport et compétition du pari déduits de ses lignes', () => {
  const { BK } = site();
  BK.Store.boot(null);
  const x = BK.Store.addBet({ stake: 5, bookmaker: 'Betclic', selections: [{ sport: 'foot', comp: 'Ligue 1', event: 'PSG - OM',
    mk: { type: 'hcp3', side: 'B', line: -1 }, market: 'texte du ticket', pick: '?', odds: 3.1 }] });
  assert.equal(x.sport, 'Football');
  assert.equal(x.competition, 'Ligue 1');
  assert.equal(x.selections[0].market, 'Handicap 3 issues (1N2)');
  assert.equal(x.selections[0].pick, 'OM (+1)');
  const y = BK.Store.addBet({ stake: 5, bookmaker: 'Betclic', selections: [
    { sport: 'Football', comp: 'Ligue 1', event: 'PSG - OM', mk: { type: 'btts', yes: true }, odds: 1.7 },
    { sport: 'Basketball', comp: 'NBA', event: 'Lakers - Celtics', mk: { type: 'total', ou: 'under', line: 220.5 }, odds: 1.9 }] });
  assert.equal(y.sport, 'Multi-sports');
  assert.equal(y.selections[1].pick, 'Moins de 220,5 points');
  // Marché incomplet : le texte saisi est gardé tel quel, rien n'est inventé.
  const z = BK.Store.addBet({ stake: 5, bookmaker: 'Betclic', selections: [{ sport: 'Football', event: 'PSG - OM', mk: { type: 'res', side: 'Z' }, market: '1N2', pick: 'PSG', odds: 1.7 }] });
  assert.equal(z.selections[0].pick, 'PSG');
  // Paris d'avant (sans sport) : intacts.
  const v = BK.Store.addBet(pari(1));
  assert.equal(v.sport, 'Autre');
  assert.equal(v.selections[0].pick, 'Équipe 1');
});

essai('statistiques : calendrier par jour de match, découpages par compétition et par marché du sport', () => {
  const { BK } = site();
  BK.Store.boot(null);
  const foot = [{ sport: 'Football', comp: 'Ligue 1', event: 'PSG - OM', mk: { type: 'res', side: 'A' }, odds: 2 }];
  const add = (day, status, sels) => BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', eventDate: day, betDate: day, status,
    settledAt: day + 'T21:00:00.000Z', selections: sels || foot });
  add('2026-11-30', 'won');
  add('2026-12-01', 'lost');
  add('2026-12-01', 'won');
  add('2026-12-03', 'lost', [{ sport: 'Basketball', comp: 'NBA', event: 'Lakers - Celtics', mk: { type: 'total', ou: 'over', line: 220.5 }, odds: 1.9 }]);
  add('2026-12-04', 'pending');
  const c = BK.Stats.calendar(BK.Store.state, '2026-12');
  assert.equal(c.n, 3);
  assert.equal(c.profit, -10);
  assert.equal(c.jours['2026-12-01'].n, 2);
  assert.equal(c.jours['2026-12-01'].profit, 0);
  assert.equal(c.jours['2026-12-03'].profit, -10);
  assert.equal(c.jours['2026-12-04'], undefined, 'un pari en attente ne compte pas');
  assert.equal(c.gagnants, 0);
  assert.equal(c.perdants, 1);
  assert.deepEqual(brut(BK.Stats.calMonths(BK.Store.state)), ['2026-11', '2026-12']);
  assert.deepEqual(brut(BK.Stats.split(BK.Store.state, 'competition').map(r => [r.key, r.n])), [['Ligue 1', 3], ['NBA', 1]]);
  assert.deepEqual(brut(BK.Stats.split(BK.Store.state, 'market').map(r => r.key)).sort(), ['Résultat (1N2)', 'Total de points']);
});

essai('tes préférés : par sport, sur les paris simples réglés ; camp joué, compétition, pari, bookmaker ; 2 paris au moins', () => {
  const { BK } = site();
  BK.Store.boot(null);
  const add = (status, stake, odds, sels, book) => BK.Store.addBet({ stake, bookmaker: book || 'Winamax', eventDate: '2026-12-01', betDate: '2026-12-01', status,
    settledAt: status === 'pending' ? null : '2026-12-01T21:00:00.000Z', selections: sels.map(x => Object.assign({ odds }, x)) });
  const foot = (event, mk, comp) => ({ sport: 'Football', comp: comp || 'Ligue 1', event, mk });
  add('won', 10, 2, [foot('Paris Saint-Germain - Lyon', { type: 'res', side: 'A' })]);                                      // PSG +10
  add('lost', 20, 1.8, [foot('Bayern Munich - paris saint germain', { type: 'dnb', side: 'B' }, 'Ligue des champions')]); // PSG −20 (même nom)
  add('won', 10, 1.5, [foot('Marseille - Lens', { type: 'dc', dc: '1X' })], 'Betclic');                                    // Marseille +5 (1X : camp A)
  add('won', 10, 1.5, [foot('Marseille - Nice', { type: 'res', side: 'A' })], 'Betclic');                                   // Marseille +5
  add('lost', 10, 3.3, [foot('Rennes - Nice', { type: 'res', side: 'X' })]);                                              // le nul : pas de camp
  add('won', 10, 1.9, [foot('Monaco - Lille', { type: 'total', ou: 'over', line: 2.5 })]);                                 // un total : pas de camp
  add('lost', 10, 1.9, [foot('Paris Saint-Germain - Monaco', { type: 'res', side: 'A' }), foot('Lens - Brest', { type: 'res', side: 'A' })]); // combiné
  add('pending', 10, 2, [foot('Paris Saint-Germain - Nantes', { type: 'res', side: 'A' })]);                                // en attente
  add('won', 10, 1.6, [{ sport: 'Basketball', comp: 'NBA', event: 'Lakers - Celtics', mk: { type: 'winner', side: 'A' } }]);
  const f = BK.Stats.favorites(BK.Store.state, 'Football');
  const g = x => x && [x.key, x.n, Math.round(x.profit * 100) / 100];
  assert.equal(f.n, 6, 'ni le combiné, ni le pari en attente, ni le basket');
  // PSG et Marseille : 2 paris chacun ; à égalité, celui où tu as misé le plus.
  assert.deepEqual(brut(g(f.who.top)), ['Paris Saint-Germain', 2, -10]);
  assert.deepEqual(brut(g(f.who.best)), ['Marseille', 2, 10]);
  assert.deepEqual(brut(g(f.who.worst)), ['Paris Saint-Germain', 2, -10]);
  assert.deepEqual(brut(g(f.comp.top)), ['Ligue 1', 5, 19]);
  assert.equal(f.comp.worst, null, 'une compétition jouée une fois ne compte pas');
  assert.deepEqual(brut(g(f.market.top)), ['Résultat (1N2)', 3, 5]);
  assert.deepEqual(brut(g(f.book.top)), ['Winamax', 4, -11]);
  const b = BK.Stats.favorites(BK.Store.state, 'Basketball');
  assert.deepEqual([b.n, b.who.top, b.comp.top], [1, null, null], 'un seul pari : pas encore de préféré');
  // Camp joué : joueur du programme MatchUp, équipe d'un événement tapé ; rien pour un total ou un texte sans camps.
  const C = BK.Stats.campJoue;
  assert.equal(C({ mu: { pa: 'Jannik Sinner', pb: 'Carlos Alcaraz' }, mk: { type: 'winner', side: 'B' } }), 'Carlos Alcaraz');
  assert.equal(C({ event: 'Lakers vs Celtics', mk: { type: 'hcp', side: 'A', line: -4.5 } }), 'Lakers');
  assert.equal(C({ event: 'Lakers - Celtics', mk: { type: 'total', ou: 'over', line: 220.5 } }), null);
  assert.equal(C({ event: 'Grand Prix de Monaco', mk: { type: 'winner', side: 'A' } }), null);
  // Couleur d'un pourcentage : celle de ce qui s'affiche (« 0,0 % » ni vert ni rouge).
  assert.deepEqual([-0.04, -0.06, 0.04, 0.06, null].map(v => BK.U.pcls(v)), ['flat', 'neg', 'flat', 'pos', 'flat']);
  // Le mot de chaque sport pour sa compétition.
  assert.deepEqual(['Tennis', 'Football', 'MMA', 'F1'].map(x => BK.Sports.info(x).compName), ['Tournoi', 'Compétition', 'Organisation', 'Course']);
});

essai('détail d\'un préféré : tout l\'axe classé, un nom et ses découpages, exactement ses paris simples réglés', () => {
  const { BK } = site();
  const { favAxe, favFiltre, favDetail } = BK.Stats;
  BK.Store.boot(null);
  let jour = 0;
  const add = (status, stake, odds, sels, book) => {
    const d = '2026-11-' + String(++jour).padStart(2, '0');
    return BK.Store.addBet({ stake, bookmaker: book || 'Winamax', eventDate: d, betDate: d, status,
      settledAt: status === 'pending' ? null : d + 'T21:00:00.000Z', selections: sels.map(x => Object.assign({ odds }, x)) });
  };
  const foot = (event, mk, comp) => ({ sport: 'Football', comp: comp || 'Ligue 1', event, mk });
  const S = () => BK.Store.state, arrondi = x => Math.round(x * 100) / 100;
  const lignes = r => brut(r.map(g => [g.key, g.n, arrondi(g.profit)]));
  add('won', 10, 2, [foot('PSG - Lyon', { type: 'res', side: 'A' })]);                                   // PSG +10
  add('lost', 20, 1.5, [foot('Lens - psg', { type: 'dnb', side: 'B' })], 'Betclic');                      // PSG −20
  add('void', 10, 1.8, [foot('PSG - Nice', { type: 'res', side: 'A' }, 'Coupe de France')]);              // PSG 0 (remboursé)
  add('lost', 10, 1.9, [foot('Marseille - Nice', { type: 'res', side: 'A' })]);                           // Marseille −10
  add('lost', 10, 1.9, [foot('Marseille - Metz', { type: 'res', side: 'A' })]);                           // Marseille −10
  add('won', 50, 3, [foot('Brest - Metz', { type: 'res', side: 'A' })]);                                  // Brest +100, une seule fois
  add('lost', 90, 3, [foot('Lille - Metz', { type: 'res', side: 'A' })]);                                 // Lille −90, une seule fois
  add('lost', 10, 1.9, [foot('PSG - Monaco', { type: 'res', side: 'A' }), foot('Lens - Brest', { type: 'res', side: 'A' })]); // combiné
  const attente = add('pending', 10, 2, [foot('PSG - Nantes', { type: 'res', side: 'A' })]);
  add('won', 10, 1.6, [{ sport: 'Basketball', comp: 'NBA', event: 'Lakers - Celtics', mk: { type: 'winner', side: 'A' } }]);

  // Tout l'axe, dans les trois ordres : un nom joué une seule fois passe après les autres.
  const eq3 = favAxe(S(), 'Football', 'who', 'n');
  assert.equal(eq3.n, 7, 'ni combiné, ni pari en attente, ni autre sport');
  assert.deepEqual(lignes(eq3.rows), [['PSG', 3, -10], ['Marseille', 2, -20], ['Lille', 1, -90], ['Brest', 1, 100]]);
  assert.deepEqual(lignes(favAxe(S(), 'Football', 'who', 'best').rows).map(r => r[0]), ['PSG', 'Marseille', 'Brest', 'Lille']);
  assert.deepEqual(lignes(favAxe(S(), 'Football', 'who', 'worst').rows).map(r => r[0]), ['Marseille', 'PSG', 'Lille', 'Brest']);
  // Les cases de « Tes préférés » sont les premiers de ces classements.
  const f = BK.Stats.favorites(S(), 'Football');
  for (const axe of ['who', 'comp', 'market', 'book']) {
    for (const [tri, g] of [['n', f[axe].top], ['worst', f[axe].worst]]) if (g) assert.equal(g.k, favAxe(S(), 'Football', axe, tri).rows[0].k, axe + ' ' + tri);
  }
  assert.equal(f.who.best, null, 'aucune équipe jouée deux fois ne rapporte');

  // Le détail d'une équipe : ses chiffres, ses paris (le plus récent d'abord), et par type de pari et par compétition.
  const k = eq3.rows[0].k, pari = id => S().bets.find(b => b.id === id);
  assert.equal(k, BK.U.normName('psg'));
  assert.equal(favFiltre(S(), 'Football', 'who', k)(pari(attente.id)), true, 'un pari en cours a aussi son équipe');
  const g = favDetail(S(), 'Football', 'who', k);
  assert.deepEqual([g.key, g.n, g.won, g.decided, arrondi(g.profit), arrondi(g.cote), arrondi(g.mise)], ['PSG', 3, 1, 2, -10, 1.77, 13.33]);
  assert.deepEqual(brut(g.paris.map(b => b.status)), ['void', 'lost', 'won']);
  assert.deepEqual(brut(g.coupes.map(c => c.axe)), ['market', 'comp']);
  assert.deepEqual(lignes(g.coupes[0].rows), [['Résultat (1N2)', 2, 10], ['Remboursé si match nul', 1, -20]]);
  assert.deepEqual(lignes(g.coupes[1].rows), [['Ligue 1', 2, -10], ['Coupe de France', 1, 0]]);
  // Sur chaque axe, chaque nom : les mêmes paris que le filtre de l'historique, et des découpages qui retombent sur le total.
  for (const sport of ['Football', 'Basketball']) for (const axe of ['who', 'comp', 'market', 'book']) {
    for (const r of favAxe(S(), sport, axe, 'n').rows) {
      const d = favDetail(S(), sport, axe, r.k), sien = favFiltre(S(), sport, axe, r.k), filtre = S().bets.filter(b => BK.Stats.isSettled(b) && sien(b));
      assert.deepEqual([d.n, arrondi(d.profit)], [filtre.length, arrondi(filtre.reduce((a, b) => a + BK.Stats.betProfit(b), 0))], axe + ' ' + r.key);
      assert.deepEqual([r.n, arrondi(r.profit)], [d.n, arrondi(d.profit)]);
      if (axe === 'comp') assert.equal(d.coupes[0].rows.reduce((a, x) => a + x.n, 0), d.n);
    }
  }
  assert.equal(favDetail(S(), 'Football', 'who', 'inconnu'), null);
  assert.equal(favFiltre(S(), 'Football', 'who', k)(S().bets.find(b => b.selections.length > 1)), false, 'jamais un combiné');
  assert.equal(favFiltre(S(), 'Tennis', 'who', k)(pari(attente.id)), false, 'ni un autre sport');
});

essai('tes préférés : les joueurs des sports collectifs, à part des équipes ; un seul nom par joueur', () => {
  const { BK } = site();
  const { favorites, favAxe, favDetail, favFiltre } = BK.Stats;
  BK.Store.boot(null);
  let jour = 0;
  const add = (status, odds, sel) => { const d = '2026-11-' + String(++jour).padStart(2, '0'); return BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', eventDate: d, betDate: d, status, selections: [Object.assign({ odds }, sel)] }); };
  const foot = (event, mk, comp) => ({ sport: 'Football', comp: comp || 'Ligue 1', event, mk }), D = player => ({ type: 'p_goal', player });
  add('won', 2.5, foot('PSG - Lyon', D('Ousmane Dembélé')));                                                            // +15
  add('lost', 2.4, foot('PSG - Nice', D('Dembélé')));                                                                   // −10
  add('won', 1.9, foot('PSG - Bayern', { type: 'p_sot', player: 'O. Dembélé', ou: 'over', line: 1.5 }, 'Ligue des champions')); // +9
  add('lost', 2, foot('Real Madrid - Betis', D('Kylian Mbappé'), 'Liga'));                                              // −10
  add('lost', 2, foot('Real Madrid - Getafe', D('K. Mbappé'), 'Liga'));                                                 // −10
  add('won', 1.5, foot('PSG - Metz', { type: 'res', side: 'A' }));                                                      // +5
  add('won', 1.4, foot('PSG - Reims', { type: 'res', side: 'A' }));                                                     // +4
  add('won', 1.8, { sport: 'Basketball', comp: 'NBA', event: 'Spurs - Suns', mk: { type: 'p_pts', player: 'Victor Wembanyama', ou: 'over', line: 24.5 } });
  const S = BK.Store.state, r2 = x => Math.round(x * 100) / 100, vue = L => brut(L.map(r => [r.key, r.n, r2(r.profit)]));
  // Les joueurs d'un côté, les équipes de l'autre : « Dembélé buteur » n'est pas un pari sur le PSG.
  const f = favorites(S, 'Football');
  eq([f.n, f.player.n, f.player.top.key, f.player.top.n, r2(f.player.best.profit), f.player.worst.key, f.who.top.key, f.who.top.n], [7, 2, 'Ousmane Dembélé', 3, 14, 'Kylian Mbappé', 'PSG', 2]);
  const x = favAxe(S, 'Football', 'player', 'n');
  eq([x.n, vue(x.rows)], [5, [['Ousmane Dembélé', 3, 14], ['Kylian Mbappé', 2, -20]]]);
  // Le détail : ce que tu joues sur ce joueur, et où ; le filtre de l'historique prend les trois écritures.
  const k = x.rows[0].k, g = favDetail(S, 'Football', 'player', k);
  eq([g.key, g.n, g.won, r2(g.profit)], ['Ousmane Dembélé', 3, 2, 14]);
  eq(g.coupes.map(c => [c.axe, vue(c.rows)]), [['market', [['Buteur', 2, 5], ['Tirs cadrés d\'un joueur', 1, 9]]], ['comp', [['Ligue 1', 2, 5], ['Ligue des champions', 1, 9]]]]);
  eq(S.bets.filter(favFiltre(S, 'Football', 'player', k)).map(b => b.selections[0].mk.player), ['Ousmane Dembélé', 'Dembélé', 'O. Dembélé']);
  // Vu depuis « Buteur », ce que tu joues, ce sont les joueurs (pas « Ousmane Dembélé buteur »).
  const b = favAxe(S, 'Football', 'market', 'n').rows.find(r => r.key === 'Buteur');
  eq(vue(favDetail(S, 'Football', 'market', b.k).coupes[0].rows), [['Ousmane Dembélé', 2, 5], ['Kylian Mbappé', 2, -20]].sort((p, q) => q[2] - p[2]));
  // Un sport individuel n'a pas cet axe : ses joueurs sont déjà les camps.
  assert.equal(favorites(S, 'Tennis').player.top, null);
  eq(vue(favAxe(S, 'Basketball', 'player', 'n').rows), [['Victor Wembanyama', 1, 8]]);
});

essai('détail d\'un type de pari : ce que tu y joues (camp, option, sens d\'un total), surface en tennis', () => {
  const { BK } = site();
  const { favDetail } = BK.Stats;
  BK.Store.boot(null);
  const add = (sel, status) => BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', eventDate: '2026-11-01', status: status || 'won', selections: [Object.assign({ odds: 2 }, sel)] });
  const cle = nom => BK.U.normName(nom);
  const coupe = (sport, axe, nom, i) => { const c = favDetail(BK.Store.state, sport, axe, cle(nom)).coupes[i]; return [c.axe].concat(brut(c.rows.map(r => r.key + ' ' + r.n))); };
  const foot = (event, mk) => ({ sport: 'Football', comp: 'Ligue 1', event, mk });
  add(foot('PSG - Lyon', { type: 'res', side: 'A' })); add(foot('Lens - Lyon', { type: 'res', side: 'X' })); add(foot('Nice - PSG', { type: 'res', side: 'B' }));
  assert.deepEqual(coupe('Football', 'market', 'Résultat (1N2)', 0), ['option', 'PSG 2', 'Match nul 1']);
  // Peu de lignes différentes : chacune ; plus de quatre : seulement le sens.
  for (const l of [2.5, 2.5, 3.5]) add(foot('PSG - Lyon', { type: 'total', ou: 'over', line: l }));
  add(foot('PSG - Lyon', { type: 'total', ou: 'under', line: 2.5 }));
  assert.deepEqual(coupe('Football', 'market', 'Nombre de buts', 0), ['option', 'Plus de 2,5 buts 2', 'Moins de 2,5 buts 1', 'Plus de 3,5 buts 1']);
  for (const l of [210.5, 215.5, 220.5, 225.5, 230.5]) add({ sport: 'Basketball', comp: 'NBA', event: 'Lakers - Celtics', mk: { type: 'total', ou: l > 220 ? 'over' : 'under', line: l } });
  assert.deepEqual(coupe('Basketball', 'market', 'Total de points', 0), ['option', 'Plus de… 3', 'Moins de… 2']);
  // Tennis : la surface à la place du tournoi dès qu'un pari relié à MatchUp la connaît, sinon le tournoi.
  const tennis = (surface, comp) => ({ sport: 'Tennis', comp, mu: Object.assign({ pa: 'Jannik Sinner', pb: 'Carlos Alcaraz', tournament: comp }, surface ? { surface } : {}), mk: { type: 'winner', side: 'A' } });
  add(tennis('', 'Rome')); add(tennis('', 'Madrid'));
  assert.deepEqual(coupe('Tennis', 'who', 'Jannik Sinner', 1), ['comp', 'Madrid 1', 'Rome 1']);
  add(tennis('Clay', 'Rome'));
  assert.deepEqual(coupe('Tennis', 'who', 'Jannik Sinner', 1), ['surface', 'Terre battue 1']);
});

/* ── Import d'un tableur (js/import.js) ──────────────────────────────────── */
/** Texte CSV → {carte, res} comme l'aperçu : en-tête trouvée, colonnes reconnues, lignes converties. */
function lireTableur(BK, texte, o) {
  const I = BK.Import, c = I.lireCSV(texte), h = I.entete(c.lignes);
  const donnees = c.lignes.slice(h + 1), carte = I.ajuster(I.carteDe(c.lignes[h]), donnees);
  return { sep: c.sep, carte: brut(carte), res: I.convertir(donnees, carte, o || {}) };
}
const resume = b => [b.eventDate, b.status, b.totalOdds, b.stake].join(' ');
/** Comparaison d'objets du contexte isolé (autre Array.prototype) avec des valeurs d'ici. */
const eq = (a, b, m) => assert.deepEqual(brut(a), brut(b), m);

essai('import : tableur français sous un titre (G/P/R, virgules, euros) ; lignes écartées avec le numéro vu dans Excel', () => {
  const { BK } = site();
  BK.Store.boot(null);
  const t = lireTableur(BK, [
    'Ma bankroll 2026;;;;;;;;', ';;;;;;;;',
    'Date;Sport;Compétition;Match;Pari;Cote;Mise (€);Résultat;Bookmaker',
    '03/11/2026;Foot;Ligue 1;PSG - Lyon;PSG;1,55;20,00 €;G;Winamax',
    '05/11/2026;Basket;NBA;Boston Celtics - Miami Heat;Plus de 220,5 points;1,90;10;P;Betclic',
    '07/11/2026;Rugby;Top 14;Toulouse - Castres;Toulouse -7,5;1,85;"10,00";R;unibet',
    '13/11/2026;Tennis;ATP Paris;Sinner - Zverev;Sinner;1,62;15;;Winamax',
    '32/13/2026;Foot;Liga;Real - Barça;Real;2,1;10;P;PMU',
    '14/11/2026;Foot;Ligue 1;Lens - Lille;Lens;;10;;Winamax'].join('\r\n'));
  assert.equal(t.sep, ';');
  eq(t.carte, { date: 0, event: 3, pick: 4, odds: 5, stake: 6, status: 7, sport: 1, comp: 2, book: 8 });
  const p = t.res.paris.map(b => BK.Store.normalizeBet(b));
  eq(p.map(resume), ['2026-11-03 won 1.55 20', '2026-11-05 lost 1.9 10', '2026-11-07 void 1.85 10', '2026-11-13 pending 1.62 15']);
  eq(p.map(b => b.sport), ['Football', 'Basketball', 'Rugby', 'Tennis']);
  eq(p.map(b => b.bookmaker), ['Winamax', 'Betclic', 'Unibet', 'Winamax'], 'bookmaker ramené à sa graphie');
  eq(brut(p.map(b => b.selections[0].mk)), [
    { type: 'res', side: 'A', deduced: true }, { type: 'total', ou: 'over', line: 220.5 },
    { type: 'hcp', side: 'A', line: -7.5, deduced: true }, { type: 'winner', side: 'A', deduced: true }]);
  eq(brut(t.res.erreurs), [{ ligne: 8, raison: 'date illisible (« 32/13/2026 »)' }, { ligne: 9, raison: 'pas de cote' }]);
  assert.ok(p.every(b => b.source === 'import' && /^imp-/.test(b.id)));
  assert.ok(p.filter(b => b.status !== 'pending').every(b => b.manualLock), 'réglé dans le fichier : le règlement auto n\'y touche plus');
});

essai('import : export anglais (W/L/P, cotes américaines, Moneyline, live) ; dates américaines reconnues', () => {
  const { BK } = site();
  BK.Store.boot(null);
  const t = lireTableur(BK, [
    'Date,Sport,League,Event,Market,Selection,Odds,Stake,Result,Profit,Bookmaker,Live',
    '11/03/2026,Soccer,Premier League,Arsenal vs Chelsea,Total Goals,Over 2.5,1.85,10,W,8.50,bet365,yes',
    '11/14/2026,Basketball,NBA,Lakers vs Celtics,Moneyline,Lakers,+150,10,L,-10,bet365,no',
    '11/15/2026,Ice Hockey,NHL,Rangers vs Bruins,Moneyline,Rangers,-120,12,P,0,bet365,no'].join('\n'));
  assert.equal(t.sep, ',');
  assert.equal(t.res.ordre, 'mj', '14 et 15 en deuxième position : mois d\'abord');
  const p = t.res.paris.map(b => BK.Store.normalizeBet(b));
  eq(p.map(resume), ['2026-11-03 won 1.85 10', '2026-11-14 lost 2.5 10', '2026-11-15 void 1.833 12']);
  eq(p.map(b => b.sport), ['Football', 'Basketball', 'Hockey']);
  eq(p.map(b => b.isLive), [true, false, false]);
  eq(p.map(b => b.selections[0].mk.type), ['total', 'winner', 'winner']);
});

essai('import : statut déduit d\'une colonne « gain » (retour, gain net ou profit), cash-out et demi-gain compris', () => {
  const { BK } = site();
  BK.Store.boot(null);
  const lignes = (gains) => ['date;evenement;selection;cote;mise;gain'].concat(gains.map((g, i) => '0' + (i + 1) + '/12/2026;Match ' + i + ';Équipe ' + i + ';2,00;10;' + g)).join('\n');
  const st = t => t.res.paris.map(b => b.status + (b.cashoutAmount != null ? ' ' + b.cashoutAmount : ''));
  // Retour (mise comprise) : 20 = gagné à 2,00 ; 0 = perdu ; 10 = remboursé.
  eq(st(lireTableur(BK, lignes(['20', '0', '10', '15']))), ['won', 'lost', 'void', 'halfwon']);
  // Gain net (les gagnants valent mise × (cote − 1)) : 0 = perdu.
  eq(st(lireTableur(BK, lignes(['10', '0', '10', '0']))), ['won', 'lost', 'won', 'lost']);
  // Profit (des pertes négatives) : 0 = remboursé ; 6,5 = cash-out de 16,50 ; 5 = demi-gain.
  const t = lireTableur(BK, lignes(['10', '-10', '0', '6,5', '5', '-5']));
  eq(st(t), ['won', 'lost', 'void', 'cashout 16.5', 'halfwon', 'halflost']);
  assert.equal(t.res.deduits, 6);
});

essai('import : combinés — n° de ticket (cotes par ligne ou cote totale), statut par sélection, « A + B » de l\'export du site', () => {
  const { BK } = site();
  BK.Store.boot(null);
  const t = lireTableur(BK, [
    'Ticket;Date;Sport;Match;Sélection;Cote;Mise;Statut',
    'T1;06/12/2026;Football;PSG - Lyon;PSG;1,40;10;Gagné',
    'T1;06/12/2026;Football;Lens - Lille;Lens;1,90;;Gagné',
    'T2;07/12/2026;Football;Nice - Rennes;Nice;3,00;5;Perdu',
    'T2;07/12/2026;Football;Brest - Reims;Brest;;;Perdu',
    'T3;08/12/2026;Football;Lyon - Nantes;Lyon;1,50;10;Gagné',
    'T3;08/12/2026;Football;Lorient - Metz;Lorient;2,00;;Remboursé',
    'T3;08/12/2026;Football;Monaco - Lens;Monaco;1,80;;Gagné'].join('\n'));
  const p = t.res.paris.map(b => BK.Store.normalizeBet(b));
  assert.equal(p.length, 3);
  eq(p.map(b => [b.betType, b.selections.length, b.totalOdds, b.status]), [['combine', 2, 2.66, 'won'], ['combine', 2, 3, 'lost'], ['combine', 3, 5.4, 'won']]);
  eq(p[1].selections.map(s => s.odds), [null, null], 'cote sur la 1re ligne seule : c\'est la cote totale');
  eq(p[2].selections.map(s => s.result), ['won', 'void', 'won']);
  assert.equal(p[2].settledOdds, 2.7, 'ligne remboursée : cote recalculée sur les lignes gagnées');
  assert.equal(BK.Stats.betProfit(p[2]), 17);
  // Une ligne de l'export de ce site : sélections, sports et compétitions séparés par « + ».
  const e = lireTableur(BK, [
    'Date;Bookmaker;Type;Sport;Compétition;Événement;Marché;Sélection;Cote;Mise;Statut;Profit',
    '2026-11-04;Winamax;combine;Football + Tennis;Ligue 1 + ATP Paris;Lens - Lorient + Sinner - Zverev;Résultat (1N2) + Vainqueur du match;Lens + Sinner;2,85;10;Perdu;-10'].join('\n'));
  const b = BK.Store.normalizeBet(e.res.paris[0]);
  eq(b.selections.map(s => [s.event, s.sport, s.comp, s.mk && s.mk.type]), [['Lens - Lorient', 'Football', 'Ligue 1', 'res'], ['Sinner - Zverev', 'Tennis', 'ATP Paris', 'winner']]);
  assert.equal(b.sport, 'Multi-sports');
  assert.equal(b.status, 'lost');
});

essai('import : réimporter ne double rien — même fichier, ou export CSV de ce site réimporté', () => {
  const { BK } = site();
  BK.Store.boot(null);
  BK.Caps.premium = true;   // pas d'essai : on teste les doublons seuls
  const fichier = ['Date;Match;Pari;Cote;Mise;Résultat', '03/11/2026;PSG - Lyon;PSG;1,55;20;G', '03/11/2026;PSG - Lyon;PSG;1,55;20;G', '04/11/2026;Lens - Lille;Lens;2,10;10;P'].join('\n');
  const contenus = () => { const m = new Map(); BK.Store.state.bets.forEach(b => { const k = BK.Import.cleContenu(b); m.set(k, (m.get(k) || 0) + 1); }); return m; };
  const opts = () => ({ existants: new Set(BK.Store.state.bets.map(b => b.id)), contenus: contenus() });
  const a = lireTableur(BK, fichier, opts());
  assert.equal(a.res.paris.length, 3, 'deux paris identiques le même jour : deux paris');
  assert.equal(BK.Store.importData({ bets: a.res.paris }), 3);
  const b = lireTableur(BK, fichier, opts());
  eq([b.res.paris.length, b.res.deja], [0, 3]);
  // Un des deux supprimé : le réimport le remet, et lui seul.
  BK.Store.deleteBet(BK.Store.state.bets[1].id);
  const c = lireTableur(BK, fichier, opts());
  eq([c.res.paris.length, c.res.deja], [1, 2]);
  // Paris saisis sur le site (identifiants au hasard), exportés en CSV puis réimportés : déjà là.
  const d = site();
  d.BK.Store.boot(null);
  d.BK.Caps.premium = true;
  d.BK.Store.addBet({ eventDate: '2026-12-01', bookmaker: 'Betclic', stake: 10, totalOdds: 1.833, status: 'won', selections: [{ sport: 'Basketball', event: 'Lakers - Celtics', mk: { type: 'winner', side: 'A' }, odds: 1.833 }] });
  d.BK.Store.addBet({ eventDate: '2026-12-02', bookmaker: 'Winamax', stake: 5, status: 'lost', selections: [{ sport: 'Football', event: 'PSG - Lyon', mk: { type: 'res', side: 'A' }, odds: 1.5 }, { sport: 'Football', event: 'Lens - Lille', mk: { type: 'dc', dc: '1X' }, odds: 1.3 }] });
  const x = d.BK.Store.state.bets, n2 = v => String(+(+v).toFixed(2)).replace('.', ',');
  const exp = ['Date;Bookmaker;Type;Sport;Compétition;Événement;Marché;Sélection;Cote;Mise;Statut'].concat(x.map(b => [b.eventDate, b.bookmaker, b.betType, b.sport, b.competition,
    b.selections.map(s => s.event).join(' + '), b.selections.map(s => s.market).join(' + '), b.selections.map(s => s.pick).join(' + '), n2(BK.Stats.oddsOf(b)), n2(b.stake), BK.U.STATUS[b.status][0]].join(';'))).join('\n');
  const m = new Map(); x.forEach(b => { const k = d.BK.Import.cleContenu(b); m.set(k, (m.get(k) || 0) + 1); });
  const r = lireTableur(d.BK, exp, { existants: new Set(x.map(b => b.id)), contenus: m });
  eq([r.res.paris.length, r.res.deja, r.res.erreurs.length], [0, 2, 0]);
});

essai('import : un tableur respecte l\'essai gratuit (les plus récents d\'abord) ; une sauvegarde JSON entre toujours en entier', () => {
  const { BK } = site();
  BK.Store.boot(null);
  remplir(BK, 15);
  const neufs = Array.from({ length: 10 }, (_, i) => Object.assign(pari(100 + i), { id: 'imp-essai' + i, eventDate: '2026-11-' + String(10 + i) }));
  assert.equal(BK.Store.importData({ bets: neufs }, { essai: true }), 5);
  eq(brut(BK.Store.lastImport), { importes: 5, refuses: 5 });
  eq(BK.Store.state.bets.filter(b => /^imp-essai/.test(b.id)).map(b => b.eventDate).sort(), ['2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19']);
  assert.equal(BK.Store.essai().plein, true);
  // Sauvegarde : jamais bornée (pas de données en otage).
  const sauvegarde = Array.from({ length: 30 }, (_, i) => Object.assign(pari(200 + i), { id: 'sauve' + String(i).padStart(4, '0') }));
  assert.equal(BK.Store.importData({ bets: sauvegarde }), 30);
  eq(brut(BK.Store.lastImport), { importes: 30, refuses: 0 });
  // Abonné : pas de limite, même pour un tableur.
  BK.Store.access.acces = true;
  assert.equal(BK.Store.importData({ bets: neufs.map(b => Object.assign({}, b, { id: b.id + 'x' })) }, { essai: true }), 10);
});

essai('import d\'un gros historique, stockage du navigateur plein : rien de perdu, tout part vers le compte', async () => {
  const recus = new Set();
  const { BK, ls } = site((m, corps) => {
    if (m === 'GET') return { status: 200, data: etat({ acces: true, abonnement: { actif: true, statut: 'active', fin: '2027-01-20T00:00:00Z', resilie: false, client: true } }) };
    if (corps && corps.op === 'upsert') corps.bets.forEach(b => recus.add(b.id));
    return { status: 200, data: { ok: true } };
  }, null, { quota: 60000 });
  BK.Store.boot(null);
  assert.equal(await BK.Store.connect('u1'), 'cloud');
  // 150 paris ≈ 130 000 caractères : ni la copie locale ni la file ne tiennent.
  const lot = Array.from({ length: 150 }, (_, i) => Object.assign(pari(i), { id: 'imp-gros' + String(i).padStart(4, '0'), eventDate: '2026-10-01', status: 'won', notes: 'x'.repeat(200) }));
  assert.equal(BK.Store.importData({ bets: lot }, { essai: true }), 150);
  assert.equal(BK.Store.notice.memoire, true, 'prévenu : garder la page ouverte');
  assert.equal(BK.Store.pendingWrites(), 150, 'la file, gardée en mémoire, compte tous les paris');
  assert.ok(![...ls.keys()].some(k => /queue/i.test(k) && JSON.parse(ls.get(k)).length), 'aucune file périmée laissée dans le stockage');
  await BK.Store.flush();
  assert.equal(recus.size, 150, 'tous envoyés au compte');
  assert.equal(BK.Store.pendingWrites(), 0);
  assert.equal(BK.Store.notice, null, 'message retiré une fois tout envoyé');
  assert.equal(BK.Store.state.bets.length, 150);
});

essai('import : nombres, cotes, dates et statuts dans tous leurs formats ; CSV d\'Excel en Windows-1252 et UTF-16', () => {
  const { BK } = site();
  const I = BK.Import;
  eq(['1 234,50 €', '1.234,56', '1,234.56', '-15,00', '(12.5)', '−3', '2u', 'abc', ''].map(I.nombre), [1234.5, 1234.56, 1234.56, -15, -12.5, -3, 2, null, null]);
  eq(['5/2', 'evens', '+150', '-110', '1,85', '1.85', '0.9', 1.7].map(I.cote), [3.5, 2, 2.5, 1.909, 1.85, 1.85, null, 1.7]);
  eq(['21/12/2026', '2026-12-21', '21.12.26', 46377, '46377', '21 déc. 2026', 'lundi 1er décembre 2026', 'Dec 21, 2026', '31/02/2026'].map(v => I.date(v)),
    ['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-21', '2026-12-01', '2026-12-21', null]);
  assert.equal(I.date('12/21/2026', 'mj'), '2026-12-21');
  const fr = I.lettres(['G', 'P', 'R']), en = I.lettres(['W', 'L', 'P']);
  eq(['G', 'P', 'R'].map(x => I.statut(x, fr)), ['won', 'lost', 'void']);
  eq(['W', 'L', 'P'].map(x => I.statut(x, en)), ['won', 'lost', 'void'], '« P » = push en anglais, perdu en français');
  eq(['Gagné', 'PERDU', 'Remboursé', '½ gagné', 'Demi perdu', 'Cash out', 'En cours', 'Half Won', 'Annulé'].map(x => I.statut(x, fr)),
    ['won', 'lost', 'void', 'halfwon', 'halflost', 'cashout', 'pending', 'halfwon', 'void']);
  // « Événement;Cote\nGagné;1,5 » enregistré par Excel en Windows-1252, puis en UTF-16 avec BOM.
  const ansi = Uint8Array.from([0xC9, 0x76, 0xE9, 0x6E, 0x65, 0x6D, 0x65, 0x6E, 0x74, 0x3B, 0x43, 0x6F, 0x74, 0x65, 0x0A, 0x47, 0x61, 0x67, 0x6E, 0xE9, 0x3B, 0x31, 0x2C, 0x35]);
  assert.equal(I.decoder(ansi.buffer), 'Événement;Cote\nGagné;1,5');
  const u16 = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from('Événement\tCote', 'utf16le')]);
  assert.equal(I.decoder(u16.buffer.slice(u16.byteOffset, u16.byteOffset + u16.length)), 'Événement\tCote');
  assert.equal(I.decoder(Buffer.from('\uFEFFDate;Cote', 'utf8')), 'Date;Cote');
  assert.equal(I.lireCSV('Événement\tCote\tMise\nPSG - Lyon\t1,5\t10').sep, '\t');
});

/* ── Programme tous sports (js/prog.js) ──────────────────────────────────── */
/** Match tel que api/bankroll?programme=1 le rend. */
function evProg(o) {
  return Object.assign({ id: 'oa:psg-om', sport: 'Football', comp: 'Ligue 1', key: 'soccer_france_ligue_one', start: '2026-12-20T20:00:00Z',
    a: 'Paris SG', b: 'Marseille',
    odds: { h2h: [1.5, 4.4, 6.2], tot: { line: 2.5, over: 1.8, under: 2 }, hcp: { line: -1.5, a: 2.3, b: 1.62 }, pin: [1.53, 4.6, 6.9], n: 6, src: 'fr', at: '2026-12-20T18:00:00Z' },
    close: null, done: false, score: null }, o);
}
/** Site d'un abonné dont le serveur rend ces matchs (fonction : relue à chaque lecture). */
function siteProgramme(evenements, o) {
  const lectures = [];
  const r = site((methode, corps, url) => {
    if (/[?&]programme=1/.test(url)) {
      lectures.push(url);
      if (o && o.statut) return { status: o.statut, data: { error: 'acces_requis' } };
      const evs = typeof evenements === 'function' ? evenements() : evenements;
      if (evs === 'panne') return { status: 500, data: { error: 'erreur' } };
      return { status: 200, data: evs === null ? etat({ acces: true }) : { v: 1, at: '2026-12-20T18:00:00Z', events: evs } };
    }
    return { status: 404, data: {} };
  });
  r.BK.Caps = { acces: true, premium: false, mu: false };
  r.BK.Store.boot(null);
  r.lectures = lectures;
  return r;
}
const juste = (t, i) => { const inv = t.map(x => (x ? 1 / x : 0)), s = inv.reduce((a, x) => a + x, 0); return 1 / (inv[i] / s); };

essai('programme : « aujourd\'hui » va jusqu\'au bout de la nuit — la NBA d\'une heure du matin, pas le match de demain midi', () => {
  const { BK } = site(), du = (day, time) => BK.U.duJour({ day, time }, '2026-12-31');
  assert.deepEqual([du('2026-12-31', '21:00'), du('2026-12-31', ''), du('2027-01-01', '01:00'), du('2027-01-01', '07:59')], [true, true, true, true]);
  assert.deepEqual([du('2027-01-01', '08:00'), du('2027-01-01', ''), du('2027-01-02', '01:00'), du('2026-12-30', '23:00')], [false, false, false, false]);
});

essai('programme : lecture (heure de Paris), accès requis, ancien serveur, panne', async () => {
  let evs = [evProg(), evProg({ id: 'oa:ete', start: '2026-07-01T18:30:00Z' }), evProg({ id: 'oa:nuit', start: '2026-12-20T23:30:00Z' }),
    evProg({ id: '', a: 'X' }), evProg({ id: 'oa:mauvais', start: 'demain' }), evProg({ id: 'oa:curling', sport: 'Curling' }),
    evProg({ id: 'oa:nba', sport: 'Basketball', comp: 'NBA', odds: { h2h: [1.7, 'x', 2.2], tot: { line: 'a' }, n: 4, src: 'eu' }, score: [101, '99'] })];
  const { BK, lectures, envois } = siteProgramme(() => evs);
  const P = BK.Prog;
  BK.Caps = { acces: false };
  await P.load();
  assert.equal(lectures.length, 0, 'sans accès : pas une requête');
  assert.equal(P.state.locked, true);
  BK.Caps = { acces: true };
  await P.load();
  assert.equal(lectures.length, 1);
  assert.equal(envois[0].jeton, 'Bearer jeton-u1');
  eq(P.state.events.map(e => [e.id, e.day, e.time]), [['oa:ete', '2026-07-01', '20:30'], ['oa:psg-om', '2026-12-20', '21:00'],
    ['oa:nba', '2026-12-20', '21:00'], ['oa:nuit', '2026-12-21', '00:30']]);
  const nba = P.byId('oa:nba');
  eq([nba.odds.h2h, nba.odds.tot, nba.odds.src, nba.score], [[1.7, null, 2.2], null, 'eu', null], 'cotes et score nettoyés');
  await P.load();
  assert.equal(lectures.length, 1, 'gardé quelques minutes');
  evs = 'panne';
  await P.load(true);
  assert.equal(lectures.length, 2);
  assert.equal(P.state.events.length, 4, 'serveur en panne : rien de perdu');
  assert.ok(P.state.error, 'panne signalée');
  evs = [evProg()];
  await P.load(true);
  eq([P.state.events.length, P.state.error], [1, null], 'relu après la panne');
  const r403 = siteProgramme([evProg()], { statut: 403 });
  await r403.BK.Prog.load();
  assert.equal(r403.BK.Prog.state.locked, true);
  eq(r403.BK.Prog.state.events, []);
  const vieux = siteProgramme(null);
  await vieux.BK.Prog.load();
  assert.equal(vieux.BK.Prog.state.absent, true, 'serveur d\'avant le programme : rien à montrer');
  await vieux.BK.Prog.load();
  assert.equal(vieux.lectures.length, 1, 'ancien serveur : redemandé dans une heure, pas à chaque écran');
});

essai('programme : cote du marché joué et juste prix sans marge (Pinnacle d\'abord, même ligne seulement)', () => {
  const { BK } = siteProgramme([]);
  const P = BK.Prog, c = P.norm(evProg()).odds;
  eq([{ type: 'res', side: 'A' }, { type: 'res', side: 'X' }, { type: 'winner', side: 'A' }, { type: 'total', ou: 'over', line: 2.5 },
    { type: 'total', ou: 'over', line: 3.5 }, { type: 'hcp', side: 'A', line: -1.5 }, { type: 'hcp', side: 'B', line: 1.5 },
    { type: 'hcp', side: 'B', line: -1.5 }, { type: 'btts', yes: true }].map(mk => P.oddsFor(c, mk)), [1.5, 4.4, null, 1.8, null, 2.3, 1.62, null, null]);
  const pin = [1.53, 4.6, 6.9], inv = pin.map(x => 1 / x), s = inv[0] + inv[1] + inv[2], p = inv.map(x => x / s);
  const f = mk => { const r = P.fairFor(c, mk); return r && [Math.round(r.odds * 1000) / 1000, r.src]; };
  eq(f({ type: 'res', side: 'A' }), [+(1 / p[0]).toFixed(3), 'pin']);
  eq(f({ type: 'dc', dc: '1X' }), [+(1 / (p[0] + p[1])).toFixed(3), 'pin']);
  eq(f({ type: 'dnb', side: 'B' }), [+((p[0] + p[2]) / p[2]).toFixed(3), 'pin']);
  eq(f({ type: 'total', ou: 'under', line: 2.5 }), [+juste([1.8, null, 2], 2).toFixed(3), 'fr']);
  eq(f({ type: 'hcp', side: 'B', line: 1.5 }), [+juste([2.3, null, 1.62], 2).toFixed(3), 'fr']);
  assert.equal(f({ type: 'winner', side: 'A' }), null, 'vainqueur (prolongation comprise) : pas tiré d\'un 1N2');
  assert.equal(f({ type: 'total', ou: 'over', line: 3 }), null, 'autre ligne : pas de juste prix');
  // Pinnacle à 2 issues quand la moyenne en a 3 : la moyenne.
  const c2 = P.norm(evProg({ odds: { h2h: [2, 3.4, 3.9], pin: [1.4, null, 3.1], n: 3, src: 'eu' } })).odds;
  eq(f.call(null, { type: 'res', side: 'B' }) && P.fairFor(c2, { type: 'res', side: 'B' }).src, 'eu');
  // Bouton touché → marché ; ligne de l'autre camp au handicap.
  const e = P.norm(evProg());
  eq([P.fromBtn(e, 'h2h', 'X'), P.fromBtn(e, 'tot', '', 'under'), P.fromBtn(e, 'hcp', 'B')],
    [{ type: 'res', side: 'X' }, { type: 'total', ou: 'under', line: 2.5 }, { type: 'hcp', side: 'B', line: 1.5 }]);
  const nba = P.norm(evProg({ sport: 'Basketball', odds: { h2h: [1.6, null, 2.4], n: 5, src: 'fr' } }));
  eq(P.fromBtn(nba, 'h2h', 'B'), { type: 'winner', side: 'B' });
  const leg = P.legFromEvent(e, { type: 'total', ou: 'over', line: 2.5 }, Date.parse('2026-12-20T12:00:00Z'));
  eq([leg.odds, leg.ev.id, leg.ev.comp, leg.ev.day, leg.ev.closing], [1.8, 'oa:psg-om', 'Ligue 1', '2026-12-20', null]);
  assert.equal(P.legFromEvent(e, null, Date.parse('2026-12-20T20:30:00Z')).odds, null, 'match commencé : la cote se tape');
});

essai('programme : règlement au score final, prudent quand la prolongation est possible ; clôture et report', () => {
  const T = Date.parse('2026-12-21T10:00:00Z');
  const evs = {
    l1: evProg({ id: 'oa:l1', start: '2026-12-20T20:00:00Z', done: true, score: [2, 1],
      close: { h2h: [1.45, 4.6, 7], tot: { line: 2.5, over: 1.75, under: 2.05 }, pin: [1.5, 4.8, 7.4], n: 6, src: 'fr', at: '2026-12-20T19:40:00Z' } }),
    cdc: evProg({ id: 'oa:cdc', comp: 'Ligue des champions', key: 'soccer_uefa_champs_league', start: '2027-03-10T20:00:00Z', done: true, score: [1, 0] }),
    mai: evProg({ id: 'oa:mai', start: '2027-05-20T19:00:00Z', done: true, score: [0, 0] }),
    nhl: evProg({ id: 'oa:nhl', sport: 'Hockey', comp: 'NHL', key: 'icehockey_nhl', a: 'Rangers', b: 'Bruins', start: '2026-12-20T00:00:00Z', done: true, score: [3, 2],
      odds: { h2h: [1.9, null, 1.95], tot: { line: 5.5, over: 1.9, under: 1.9 }, n: 4, src: 'eu' } }),
    nhl2: evProg({ id: 'oa:nhl2', sport: 'Hockey', comp: 'NHL', key: 'icehockey_nhl', a: 'Kings', b: 'Ducks', start: '2026-12-20T03:00:00Z', done: true, score: [5, 2] }),
    nba: evProg({ id: 'oa:nba', sport: 'Basketball', comp: 'NBA', key: 'basketball_nba', a: 'Lakers', b: 'Celtics', start: '2026-12-20T01:00:00Z', done: true, score: [110, 105] }),
    atp: evProg({ id: 'oa:atp', sport: 'Tennis', comp: 'ATP Brisbane', key: 'tennis_atp_brisbane', a: 'Sinner', b: 'Alcaraz', done: true, score: [2, 1], odds: { h2h: [1.8, null, 2], n: 3, src: 'fr' } }),
    report: evProg({ id: 'oa:report', start: '2026-12-22T19:00:00Z' }),
    t14: evProg({ id: 'oa:t14', sport: 'Rugby', comp: 'Top 14', key: 'rugbyunion_top_14', a: 'Toulouse', b: 'La Rochelle', start: '2026-12-20T15:00:00Z', done: true, score: [27, 20],
      odds: { h2h: [1.4, 21, 3.1], tot: { line: 45.5, over: 1.9, under: 1.9 }, n: 4, src: 'fr' } }),
    t14f: evProg({ id: 'oa:t14f', sport: 'Rugby', comp: 'Top 14', key: 'rugbyunion_top_14', a: 'Toulouse', b: 'Bordeaux', start: '2027-06-26T19:00:00Z', done: true, score: [31, 24],
      odds: { h2h: [1.6, 20, 2.4], n: 4, src: 'fr' } }),
    t14g: evProg({ id: 'oa:t14g', sport: 'Rugby', comp: 'Top 14', key: 'rugbyunion_top_14', a: 'Toulouse', b: 'Castres', start: '2027-06-12T19:00:00Z', done: true, score: [40, 12],
      odds: { h2h: [1.2, 25, 4.5], n: 4, src: 'fr' } })
  };
  const { BK } = siteProgramme(Object.values(evs));
  const P = BK.Prog, S = BK.Store;
  return P.load().then(() => {
    const e = id => P.byId('oa:' + id);
    const avant = Date.parse('2026-12-19T12:00:00Z');
    const mise = (legs, o) => S.addBet(Object.assign({ stake: 10, bookmaker: 'Winamax', source: 'prog',
      selections: legs.map(([id, mk, odds]) => Object.assign(P.legFromEvent(e(id), mk, avant), odds ? { odds } : {})) }, o));
    const b = {
      res: mise([['l1', { type: 'res', side: 'A' }, 1.55]]),
      over: mise([['l1', { type: 'total', ou: 'over', line: 2.5 }]]),
      hcp: mise([['l1', { type: 'hcp', side: 'A', line: -1.5 }]]),
      btts: mise([['l1', { type: 'btts', yes: true }, 1.7]]),
      libre: mise([['l1', { type: 'other' }, 2.1], ['l1', { type: 'p_goal', player: 'Ousmane Dembélé' }, 2.1]]),
      cdc: mise([['cdc', { type: 'res', side: 'A' }, 1.8]]),
      mai: mise([['mai', { type: 'res', side: 'X' }, 3.4]]),
      nhlW: mise([['nhl', { type: 'winner', side: 'A' }]]),
      nhlT: mise([['nhl', { type: 'total', ou: 'under', line: 5.5 }]]),
      nhl2: mise([['nhl2', { type: 'total', ou: 'over', line: 5.5 }, 1.9]]),
      nba: mise([['nba', { type: 'winner', side: 'A' }, 1.6], ['nba', { type: 'total', ou: 'over', line: 210.5 }, 1.9]]),
      nbaRes: mise([['nba', { type: 'res', side: 'A' }, 1.8]]),
      atp: mise([['atp', { type: 'winner', side: 'A' }]]),
      combo: mise([['l1', { type: 'res', side: 'A' }, 1.55], ['report', { type: 'res', side: 'A' }, 1.5]]),
      verrou: mise([['l1', { type: 'res', side: 'B' }, 6.2]], { manualLock: true }),
      report: mise([['report', { type: 'res', side: 'A' }, 1.5]]),
      reportDate: mise([['report', { type: 'res', side: 'A' }, 1.5]], { eventDate: '2026-12-20' }),
      t14: mise([['t14', { type: 'res', side: 'A' }], ['t14', { type: 'total', ou: 'over', line: 45.5 }]]),
      t14f: mise([['t14f', { type: 'res', side: 'A' }]]),
      t14g: mise([['t14g', { type: 'res', side: 'A' }]])
    };
    assert.equal(S.state.bets.find(x => x.id === b.res.id).eventDate, '2026-12-20', 'jour du pari = jour du match');
    // Le match reporté de 2 jours, avant son coup d'envoi.
    const relu = x => { P.state.events = P.state.events.map(y => (y.id === x.id ? P.norm(x) : y)); };
    relu(evProg({ id: 'oa:report', start: '2026-12-24T19:00:00Z' }));
    const r = P.refresh(S.state.bets, T);
    S.applyPatches(r.map(x => ({ id: x.id, patch: x.patch })));
    const get = k => S.state.bets.find(x => x.id === b[k].id);
    const st = k => [get(k).status, get(k).autoSettled];
    eq([st('res'), st('over'), st('hcp'), st('btts')], [['won', true], ['won', true], ['lost', true], ['won', true]], 'Ligue 1, 2-1');
    eq(get('res').selections[0].settle.score, 'Paris SG 2-1 Marseille');
    eq(get('res').settledAt, '2026-12-20T21:00:00.000Z');
    eq([get('libre').status, get('libre').selections.map(x => x.review)], ['pending', [{ reason: 'libre', score: 'Paris SG 2-1 Marseille' }, { reason: 'joueur', score: 'Paris SG 2-1 Marseille' }]],
      'marché libre, buteur : le programme ne dit pas qui a marqué, le score est rappelé');
    eq([get('cdc').status, get('cdc').selections[0].review.reason], ['pending', 'prol'], 'coupe d\'Europe en mars : prolongation possible');
    eq([get('mai').status, get('mai').selections[0].review.reason], ['pending', 'prol'], 'ligue fin mai : barrages possibles');
    eq([st('nhlW'), get('nhlT').status, get('nhlT').selections[0].review.reason, st('nhl2')], [['won', true], 'pending', 'prol', ['won', true]],
      'hockey : le vainqueur toujours, le reste avec 2 buts d\'écart');
    eq([st('nba'), get('nbaRes').status], [['won', true], 'pending'], 'basket : prolongations comprises ; 1N2 jamais seul');
    eq([get('atp').status, get('atp').selections[0].review], ['pending', null], 'tennis : jamais réglé seul');
    eq([st('t14'), get('t14f').status, get('t14f').selections[0].review.reason, st('t14g')], [['won', true], 'pending', 'prol', ['won', true]],
      'rugby : en phase finale, 15 points d\'écart ou on vérifie');
    eq([get('combo').status, get('combo').selections.map(x => x.result)], ['pending', ['won', 'pending']], 'combiné : une ligne réglée, l\'autre attend');
    eq([get('verrou').status, get('verrou').selections[0].ev.closing], ['pending', null], 'pari verrouillé à la main : pas touché');
    const rep = get('report');
    eq([rep.selections[0].ev.day, rep.selections[0].ev.time, rep.eventDate], ['2026-12-24', '20:00', '2026-12-24'], 'report suivi');
    eq([get('reportDate').selections[0].ev.day, get('reportDate').eventDate], ['2026-12-24', '2026-12-20'], 'date tapée par l\'abonné : gardée');
    const clo = get('res').selections[0].ev.closing;
    eq([clo.pin, clo.src], [[1.5, 4.8, 7.4], 'fr'], 'clôture recopiée');
    // Deuxième passage : rien de neuf (ni clôture réécrite, ni revue redite).
    relu(Object.assign(evs.l1, { close: { h2h: [1.2, 6, 11], n: 2, src: 'eu' } }));
    eq(P.refresh(S.state.bets, T + 3600e3).map(x => x.id), [], 'idempotent');
    // CLV au juste prix de clôture (Pinnacle), cote prise 1,55.
    const clv = BK.Stats.clvOf(get('res'));
    assert.ok(Math.abs(clv - (1.55 / juste([1.5, 4.8, 7.4], 0) - 1)) < 1e-3, 'CLV ' + clv);
  });
});

essai('programme : cote de clôture (CLV) — tapée d\'abord, combiné = produit, live et boost exclus', () => {
  const { BK } = siteProgramme([]);
  const P = BK.Prog, S = BK.Store;
  const avant = Date.parse('2026-12-20T12:00:00Z');
  const close = { h2h: [1.8, 3.6, 4.4], tot: { line: 2.5, over: 1.9, under: 1.9 }, pin: null, n: 5, src: 'fr', at: '2026-12-20T19:50:00Z' };
  const leg = (mk, odds, o) => {
    const l = P.legFromEvent(P.norm(evProg({ odds: close })), mk, (o && o.pris) || avant);
    l.ev.closing = close; l.odds = odds;
    return l;
  };
  const add = (legs, o) => S.addBet(Object.assign({ stake: 10, bookmaker: 'Betclic', selections: legs }, o));
  const fA = juste([1.8, 3.6, 4.4], 0), fO = juste([1.9, null, 1.9], 0);
  const simple = add([leg({ type: 'res', side: 'A' }, 1.9)]);
  assert.ok(Math.abs(BK.Stats.clvOf(simple) - (1.9 / fA - 1)) < 1e-3);
  const tapee = add([leg({ type: 'res', side: 'A' }, 1.9)], { closingOdds: 1.7 });
  assert.ok(Math.abs(BK.Stats.clvOf(tapee) - (1.9 / 1.7 - 1)) < 1e-9, 'la cote tapée par l\'abonné reste la sienne');
  const combi = add([leg({ type: 'res', side: 'A' }, 1.9), leg({ type: 'total', ou: 'over', line: 2.5 }, 2)]);
  assert.ok(Math.abs(BK.Stats.closeOf(combi) - fA * fO) < 2e-3, 'combiné : produit');
  assert.ok(Math.abs(BK.Stats.clvOf(combi) - (3.8 / (fA * fO) - 1)) < 2e-3);
  const live = add([leg({ type: 'res', side: 'A' }, 2.6, { pris: Date.parse('2026-12-20T20:30:00Z') })]);
  assert.equal(BK.Stats.clvOf(live), null, 'pris en live : pas de CLV');
  assert.equal(BK.Stats.clvOf(add([leg({ type: 'res', side: 'A' }, 2.2)], { isBoost: true, baseOdds: 1.9 })), null, 'cote boostée : pas de CLV');
  assert.equal(BK.Stats.clvOf(add([leg({ type: 'total', ou: 'over', line: 3.5 }, 2.4)])), null, 'autre ligne : pas de CLV');
});

essai('programme : un ticket lu retrouve son match (noms des bookmakers, sens, date) ; sinon rien de deviné', () => {
  const { BK } = siteProgramme([]);
  const P = BK.Prog;
  const memes = [['PSG', 'Paris Saint Germain'], ['Paris SG', 'Paris Saint Germain'], ['Olympique de Marseille', 'Marseille'], ['OM', 'Marseille'],
    ['Olympique Lyonnais', 'Lyon'], ['Man Utd', 'Manchester United'], ['Man City', 'Manchester City'], ['LA Lakers', 'Los Angeles Lakers'],
    ['NY Rangers', 'New York Rangers'], ['Séville', 'Sevilla'], ['FC Barcelone', 'Barcelona'], ['Naples', 'Napoli'], ['AS Monaco', 'Monaco'],
    ['RC Lens', 'Lens'], ['J. Sinner', 'Jannik Sinner'], ["M'gladbach", 'Borussia Monchengladbach'], ['St-Étienne', 'Saint Etienne'],
    ['Inter', 'Inter Milan'], ['Milan', 'AC Milan'], ['Bayern', 'Bayern Munich'], ['Wolves', 'Wolverhampton Wanderers'], ['Le Havre AC', 'Le Havre'],
    ['Stade Rennais', 'Rennes'], ['Eintracht Francfort', 'Eintracht Frankfurt'], ['Philadelphie 76ers', 'Philadelphia 76ers'],
    ['Nouvelle-Orléans Pelicans', 'New Orleans Pelicans'], ['Stade Toulousain', 'Toulouse'], ['Allemagne', 'Germany'], ['Pays-Bas', 'Netherlands'],
    ['Club Bruges', 'Club Brugge'], ['Paris FC', 'Paris FC']];
  memes.forEach(([a, b]) => assert.equal(P.memeCamp(a, b), true, a + ' = ' + b));
  const autres = [['Manchester United', 'Manchester City'], ['AC Milan', 'Inter Milan'], ['Real Madrid', 'Real Sociedad'], ['Paris FC', 'Paris Saint Germain'],
    ['Lyon', 'Lille'], ['Olympique de Marseille', 'Olympiakos'], ['Atlético Madrid', 'Real Madrid']];
  autres.forEach(([a, b]) => assert.equal(P.memeCamp(a, b), false, a + ' ≠ ' + b));

  const T = Date.parse('2026-12-20T12:00:00Z');
  const evs = [
    evProg(),                                                                                                   // Paris SG - Marseille, 20/12
    evProg({ id: 'oa:pfc', a: 'Paris FC', b: 'Lens', start: '2026-12-21T18:00:00Z' }),
    evProg({ id: 'oa:g1', sport: 'Basketball', comp: 'NBA', key: 'basketball_nba', a: 'Boston Celtics', b: 'Miami Heat', start: '2026-12-21T00:30:00Z', odds: { h2h: [1.5, null, 2.6], n: 4, src: 'fr' } }),
    evProg({ id: 'oa:g2', sport: 'Basketball', comp: 'NBA', key: 'basketball_nba', a: 'Boston Celtics', b: 'Miami Heat', start: '2026-12-23T00:30:00Z', odds: { h2h: [1.5, null, 2.6], n: 4, src: 'fr' } }),
    evProg({ id: 'oa:ufc', sport: 'MMA', comp: 'MMA', key: 'mma_mixed_martial_arts', a: 'Ciryl Gane', b: 'Tom Aspinall', start: '2026-12-21T03:00:00Z', odds: { h2h: [3.4, null, 1.33], n: 3, src: 'fr' } })
  ];
  P.state.events = evs.map(P.norm); P.state.at = T;
  const m = (txt, o) => { const r = P.matchText(txt, Object.assign({ now: T }, o)); return r && [r.e.id, r.swapped]; };
  eq(m('PSG - OM'), ['oa:psg-om', false]);
  eq(m('Marseille - Paris SG'), ['oa:psg-om', true], 'affiche à l\'envers');
  eq(m('Paris FC - RC Lens'), ['oa:pfc', false]);
  eq(m('PSG - Lens'), null, 'pas ce match-là');
  eq(m('PSG - OM', { sport: 'Basketball' }), null, 'sport lu différent');
  eq(m('Celtics - Heat'), null, 'deux matchs possibles, rien pour trancher');
  eq(m('Celtics - Heat', { day: '2026-12-23' }), ['oa:g2', false], 'la date du ticket tranche');
  eq(m('C. Gane - T. Aspinall', { sport: 'Tennis' }), ['oa:ufc', false], '« Tennis » deviné sur deux noms : un combat aussi');
  eq(m('Lyon'), null);
  // Le marché lu suit le sens du programme.
  const M = BK.Markets;
  eq(M.flip({ type: 'res', side: 'A' }), { type: 'res', side: 'B' });
  eq(M.flip({ type: 'dc', dc: '1X' }), { type: 'dc', dc: 'X2' });
  eq(M.flip({ type: 'hcp3', side: 'X', line: -1 }), { type: 'hcp3', side: 'X', line: 1 });
  eq(M.flip({ type: 'score', score: '2-1' }), { type: 'score', score: '1-2' });
  eq(M.flip({ type: 'total', ou: 'over', line: 2.5 }), { type: 'total', ou: 'over', line: 2.5 });
  eq(M.flip({ type: 'hcp', side: 'B', line: 1.5 }), { type: 'hcp', side: 'A', line: 1.5 });
});

essai('marchés : un libellé qui ne dit pas « elle gagne » n\'est pas une victoire ; deux paris en un sont lus en entier', () => {
  const { BK } = site(), foot = (m, p) => BK.Markets.parseAny(m, p, 'Paris SG', 'Marseille', 'Football'), nba = (m, p) => BK.Markets.parseAny(m, p, 'Los Angeles Lakers', 'Golden State Warriors', 'Basketball');
  for (const p of ['Paris SG ne perd pas', 'Paris SG perd', 'Paris SG ne gagne pas', 'Paris SG champion', 'Total pair / impair', 'Résultat et les deux équipes marquent']) assert.equal(foot('', p), null, p);
  eq([foot('', 'Paris SG encaisse un but'), foot('', 'Paris SG se qualifie'), foot('', 'Paris SG gagne sans encaisser')], [{ type: 'clean', side: 'A', yes: false }, { type: 'qualif', side: 'A' }, { type: 'win_nil', side: 'A', yes: true }]);
  eq(foot('', 'Paris SG gagne le match'), { type: 'res', side: 'A', deduced: true });
  eq(foot('', 'Paris SG et les deux équipes marquent'), { type: 'res_btts', side: 'A', yes: true });
  eq(foot('', 'Match nul et les deux équipes marquent'), { type: 'res_btts', side: 'X', yes: true });
  eq(foot('', 'Paris SG et plus de 2,5 buts'), { type: 'res_total', side: 'A', ou: 'over', line: 2.5 });
  eq(foot('', 'Paris SG plus de 2,5 buts'), { type: 'team_total', side: 'A', ou: 'over', line: 2.5 });
  eq(foot('Les 2 équipes marquent', 'Oui'), { type: 'btts', yes: true });
  // Écart et marge : jamais les points d'un joueur nommé « Écart » ; une fourchette n'est pas un handicap.
  eq(nba('Écart de points', 'Golden State Warriors (+5,5)'), { type: 'hcp', side: 'B', line: 5.5 });
  for (const [m, p, min, max] of [['Marge de victoire', 'Los Angeles Lakers 1-5', 1, 5], ['Marge de victoire', 'Los Angeles Lakers de 1 à 5 points', 1, 5], ['Écart de points', 'Los Angeles Lakers 6 à 10', 6, 10]]) eq(nba(m, p), { type: 'margin', side: 'A', min, max }, m + ' | ' + p);
  for (const [m, p] of [['Vainqueur de la conférence Ouest', 'Los Angeles Lakers'], ['', 'Victor Wembanyama + de 3,5']]) assert.equal(nba(m, p), null, m + ' | ' + p);
  eq(nba('Points du joueur (prol. incluses)', 'L. James 25+'), { type: 'p_pts', ou: 'over', line: 24.5, player: 'L. James' });
  // Tennis : l'initiale derrière le nom ; le vainqueur du tournoi n'est pas celui du match.
  const t = (m, p) => BK.Markets.parse(m, p, 'Paolini J.', 'Golubic V.');
  eq(t('Vainqueur du match', 'Golubic V.'), { type: 'winner', side: 'B' });
  eq(t('Vainqueur du match', 'Jasmine Paolini'), { type: 'winner', side: 'A' });
  assert.equal(t('Vainqueur du tournoi', 'Paolini J.'), null);
});

/* ── Capture de « Mes paris » : plusieurs tickets ───────────────────────── */
// Textes tels que Tesseract les rend (une ligne par ligne de l'écran).
const MES_PARIS = [
  'WINAMAX', 'Mes paris', 'En cours Terminés',
  'Pari simple · Gagné', 'Ligue 1 · 20/12 21:00', 'Paris SG - Olympique de Marseille', 'Résultat du match : Paris SG 1,52',
  'Mise 30,00 €', 'Gains 45,60 €',
  'Combiné · Perdu', 'Premier League · 20/12 16:00', 'Arsenal - Chelsea', 'Résultat du match : Arsenal 1,90',
  'NBA · 21/12 02:00', 'Lakers - Celtics', 'Vainqueur : Celtics 1,75', 'Cote totale 3,33', 'Mise 10,00 €', 'Gains 0,00 €',
  'Pari simple · Perdu', 'Top 14 · 20/12 21:05', 'Stade Toulousain - La Rochelle', 'Résultat du match : La Rochelle 3,10',
  'Mise 5,00 €', 'Gains 0,00 €',
  'Pari simple', 'Ligue 1 · 21/12 17:00', 'Lyon - Lille'
].join('\n');

essai('capture : une page « Mes paris » donne un pari par ticket ; le ticket coupé en bas est marqué', () => {
  const { BK } = site();
  const blocs = BK.Ocr.decouper(MES_PARIS);
  assert.deepEqual(brut(blocs.map(b => b.partiel)), [false, false, false, true]);
  assert.equal(blocs.coupes, 0);
  assert.match(blocs[1].texte, /^Combiné · Perdu\n/, 'l\'en-tête du ticket suivant n\'est pas pris par le pied du précédent');
  const p = BK.Ocr.parseAll(MES_PARIS, { today: '2026-12-21' });
  const vue = p.map(d => [d.bookmaker, d.betType, d.stake, d.totalOdds, d.status, d.eventDate, d.selections.map(s => [s.event, s.pick, s.odds]), !!d._partiel]);
  assert.deepEqual(brut(vue), [
    ['Winamax', 'simple', 30, 1.52, 'won', '2026-12-20', [['Paris SG - Olympique de Marseille', 'Paris SG', 1.52]], false],
    ['Winamax', 'combine', 10, 3.33, 'lost', '2026-12-20', [['Arsenal - Chelsea', 'Arsenal', 1.9], ['Lakers - Celtics', 'Celtics', 1.75]], false],
    ['Winamax', 'simple', 5, 3.1, 'lost', '2026-12-20', [['Stade Toulousain - La Rochelle', 'La Rochelle', 3.1]], false],
    ['Winamax', 'simple', null, null, 'pending', '2026-12-21', [['Lyon - Lille', null, null]], true]
  ]);
  assert.equal(p[2].sport, 'Rugby', 'le sport de chaque ticket est lu sur le sien');
  assert.equal(p.coupes, 0);
});

essai('capture : un combiné, un système, un ticket seul restent UN pari', () => {
  const { BK } = site();
  const un = t => { const b = BK.Ocr.decouper(t); assert.equal(b.length, 1); assert.equal(b[0].texte, t); return BK.Ocr.parseAll(t, { today: '2026-12-21' }); };
  // Combiné de trois lignes, une seule mise.
  let p = un(['Betclic', 'Combiné (3)', 'Lyon - Lens', 'Résultat du match : Lyon 1,85', 'Real Madrid - Barcelone', 'Les deux équipes marquent : Oui 1,60',
    'Nadal - Djokovic', 'Vainqueur : Djokovic 1,40', 'Cote totale 4,14', 'Mise 10,00 €', 'Gains potentiels 41,44 €'].join('\n'));
  assert.deepEqual(brut(p.map(d => [d.betType, d.stake, d.totalOdds, d.selections.length])), [['combine', 10, 4.14, 3]]);
  // Système : mise par combinaison puis mise totale, sans affiche entre elles ; la mise est la totale.
  p = un(['Unibet', 'Système 2/3', 'Lyon - Lens', 'Résultat du match : Lyon 1,85', 'Nantes - Rennes', 'Résultat du match : Rennes 2,10',
    'Lille - Monaco', 'Résultat du match : Monaco 2,40', 'Mise/comb. 2,00 €', 'Mise totale 6,00 €', 'Gains potentiels 25,56 €'].join('\n'));
  assert.deepEqual(brut(p.map(d => [d.betType, d.stake, d.selections.length])), [['systeme', 6, 3]]);
  // Ticket seul (pied sur deux lignes).
  p = un(['Winamax', 'Pari simple', 'Paris SG - Olympique de Marseille', 'Résultat du match : Paris SG 1,52', 'Mise', '30,00 €'].join('\n'));
  assert.deepEqual(brut(p.map(d => [d.stake, d.selections.length])), [[30, 1]]);
  // Mise en tête de chaque ticket : on ne sait pas où couper, on ne coupe pas.
  p = un(['Pari simple', 'Mise 30,00 €', 'Paris SG - Olympique de Marseille', 'Résultat du match : Paris SG 1,52',
    'Pari simple', 'Mise 10,00 €', 'Lakers - Celtics', 'Vainqueur : Celtics 1,75'].join('\n'));
  assert.equal(p.length, 1);
});

essai('capture : pied sur deux lignes, ticket coupé en haut écarté, montant après un libellé', () => {
  const { BK } = site();
  // « Mise Gains » puis les montants à la ligne (deux colonnes lues ligne par ligne).
  let p = BK.Ocr.parseAll(['Winamax', 'Paris SG - Olympique de Marseille', 'Résultat du match : Paris SG 1,52', 'Mise Gains', '30,00 € 45,60 €',
    'Lakers - Celtics', 'Vainqueur : Celtics 1,75', 'Mise Gains', '10,00 € 17,50 €'].join('\n'), { today: '2026-12-21' });
  assert.deepEqual(brut(p.map(d => [d.bookmaker, d.stake, d.selections[0].event, d.selections[0].odds])),
    [['Winamax', 30, 'Paris SG - Olympique de Marseille', 1.52], ['Winamax', 10, 'Lakers - Celtics', 1.75]]);
  // Haut de capture : la fin d'un ticket dont le match n'est pas visible (une cote, puis sa mise).
  const t = ['Résultat du match : Lens 2,30', 'Mise 20,00 €', 'Gains potentiels', '46,00 €',
    'Pari simple · En cours', 'Ligue 1 · 21/12 21:00', 'Paris SG - Olympique de Marseille', 'Résultat du match : Paris SG 1,52', 'Mise 30,00 €', 'Gains potentiels 45,60 €',
    'Pari simple · En cours', 'NBA · 22/12 02:00', 'Lakers - Celtics', 'Vainqueur : Celtics 1,75', 'Mise 10,00 €', 'Gains potentiels 17,50 €'].join('\n');
  const blocs = BK.Ocr.decouper(t);
  assert.equal(blocs.coupes, 1);
  assert.match(blocs[0].texte, /^Pari simple · En cours\n/, 'le libellé et son montant restent au ticket coupé');
  p = BK.Ocr.parseAll(t, { today: '2026-12-21' });
  assert.deepEqual(brut(p.map(d => [d.stake, d.selections[0].event, d.eventDate])),
    [[30, 'Paris SG - Olympique de Marseille', '2026-12-21'], [10, 'Lakers - Celtics', '2026-12-22']]);
  assert.equal(p.coupes, 1);
  // Un seul ticket entier sous la fin coupée : rendu seul, sans la mise de l'autre.
  p = BK.Ocr.parseAll(['1,85', 'Mise 20,00 €', 'Lyon - Lens', 'Résultat du match : Lyon 1,85', 'Mise 10,00 €'].join('\n'), { today: '2026-12-21' });
  assert.deepEqual(brut(p.map(d => [d.stake, d.selections.length])), [[10, 1]]);
  assert.equal(p.coupes, 1);
});

essai('capture : buteur, points d\'un joueur ; choix et marché dans n\'importe quel ordre, sur une ou plusieurs lignes', () => {
  const { BK } = site();
  /** Chaque ligne du ticket telle que le site la comprend : « p_goal Ousmane Dembélé 1.85 ». */
  const lire = t => BK.Ocr.parseAll(t, { today: '2026-12-21' }).map(d => [d.betType, d.stake, d.totalOdds, d.selections.map(s => {
    const c = BK.Sports.sides(s.event), mk = BK.Markets.parseAny(s.market, s.pick, c[0], c[1], BK.Sports.canon(d.sport) || 'Football');
    return mk ? [mk.type, mk.player || mk.side, mk.ou, mk.line, s.odds].filter(x => x != null).join(' ') : 'libre';
  })]);
  const psg = 'Paris SG - Marseille\nLigue 1 · 20/12 20:45\n', nba = 'San Antonio Spurs - Los Angeles Lakers\nNBA · 21/12 02:00\n', fin = '\nMise 10,00 €';
  for (const [t, attendu] of [
    ['Winamax\n' + psg + 'Buteur : Ousmane Dembélé 1,85' + fin, 'p_goal Ousmane Dembélé 1.85'],
    ['Betclic\n' + psg + 'Ousmane Dembélé\nButeur\n1,85' + fin, 'p_goal Ousmane Dembélé 1.85'],
    ['Betclic\n' + psg + 'Buteur\nOusmane Dembélé 1,85' + fin, 'p_goal Ousmane Dembélé 1.85'],
    ['Pari simple\nOusmane Dembélé 1,85\nButeur\n' + psg.trim() + fin, 'p_goal Ousmane Dembélé 1.85'],
    [nba + 'Nombre de points de Victor Wembanyama\nPlus de 24,5 1,85' + fin, 'p_pts Victor Wembanyama over 24.5 1.85'],
    [nba + 'Victor Wembanyama\nTotal de points\nPlus de 24,5 1,85' + fin, 'p_pts Victor Wembanyama over 24.5 1.85'],
    [nba + 'Victor Wembanyama - Plus de 24,5\nPoints du joueur (prolongations incluses)\n1,85' + fin, 'p_pts Victor Wembanyama over 24.5 1.85'],
    ['Stade Toulousain - La Rochelle\nTop 14 · 20/12 21:05\nMarqueur d\'essai\nAntoine Dupont 2,60' + fin, 'p_try Antoine Dupont 2.6'],
    // Marché du match sur deux lignes ; corners : jamais le nombre de buts ; choix « Liverpool » (pas l'en-tête « Live »).
    [psg + 'Nombre de buts\nPlus de 2,5 1,72' + fin, 'total over 2.5 1.72'],
    [psg + 'Nombre de corners : Plus de 9,5 1,72' + fin, 'corners over 9.5 1.72'],
    [psg + 'Nombre de corners - Marseille : Plus de 4,5 1,72' + fin, 'stat_team B over 4.5 1.72'],
    [psg + 'Équipe avec le plus de corners : Paris SG 1,45' + fin, 'stat_most A 1.45'],
    [psg + 'Nombre de buts - 2e mi-temps : Plus de 1,5 1,90' + fin, 'per_total over 1.5 1.9'],
    [psg + 'Résultat à la mi-temps\nParis SG 1,90' + fin, 'ht_res A 1.9'],
    [psg + 'Résultat et nombre de buts\nParis SG et plus de 2,5 1,95' + fin, 'res_total A over 2.5 1.95'],
    ['Liverpool - Chelsea\nPremier League · 20/12 17:30\nRésultat\nLiverpool 1,95' + fin, 'res A 1.95'],
    // Le bas de page n'est pas un choix de plus.
    ['Betclic\n' + psg + 'Résultat\nParis SG\n1,52\nEn cours\nPoints Winamax : 12' + fin, 'res A 1.52']
  ]) { const r = brut(lire(t)); eq([r.length, r[0][0], r[0][1], r[0][3]], [1, 'simple', 10, [attendu]], t); }
});

essai('capture : « MyMatch » et combinés — chaque choix sur sa ligne, une seule cote pour l\'ensemble', () => {
  const { BK } = site();
  const lire = t => { const d = BK.Ocr.parseAll(t, { today: '2026-12-21' })[0]; return brut([d.betType, d.totalOdds, d.selections.map(s => [s.event.split(' - ')[0], s.market, s.pick, s.odds])]); };
  const P = 'Paris SG', psg = 'Paris SG - Marseille\n', real = 'Real Madrid - FC Barcelone\n', mise = '\nMise 10,00 €';
  const trois = ['combine', 3.4, [[P, 'Résultat', P, null], [P, 'Buteur', 'Ousmane Dembélé', null], [P, 'Nombre de buts', 'Plus de 2,5', null]]];
  eq(lire('Winamax\n' + psg + 'Ligue 1 · 20/12 20:45\nMyMatch\nRésultat : Paris SG\nButeur : Ousmane Dembélé\nNombre de buts : Plus de 2,5\n3,40' + mise), trois);
  eq(lire('Winamax\nMyMatch\n' + psg + 'Ligue 1 · 20/12 20:45\nRésultat\nParis SG\nButeur\nOusmane Dembélé\nNombre de buts\nPlus de 2,5\n3,40' + mise + '\nGains potentiels 34,00 €'), trois);
  // Un MyMatch et un autre match : la cote du groupe compte dans le total.
  eq(lire('Winamax\nCombiné\n' + psg + 'MyMatch\nRésultat : Paris SG\nButeur : Ousmane Dembélé\n2,60\n' + real + 'Résultat : Real Madrid 2,00' + mise),
    ['combine', 5.2, [[P, 'Résultat', P, null], [P, 'Buteur', 'Ousmane Dembélé', null], ['Real Madrid', 'Résultat', 'Real Madrid', 2]]]);
  // Combiné dont chaque choix est écrit AU-DESSUS de son match.
  eq(lire('Betclic\nCombiné\nOusmane Dembélé 1,85\nButeur\n' + psg + 'Kylian Mbappé 1,70\nButeur\n' + real + 'Cote totale 3,14' + mise),
    ['combine', 3.14, [[P, 'Buteur', 'Ousmane Dembélé', 1.85], ['Real Madrid', 'Buteur', 'Kylian Mbappé', 1.7]]]);
  // « Remboursé si match nul » est un marché, pas un pari remboursé.
  const d = BK.Ocr.parseAll('Winamax\n' + psg + 'Remboursé si match nul\nParis SG 1,30' + mise, { today: '2026-12-21' })[0];
  eq([d.status, d.selections[0].market, d.selections[0].pick], ['pending', 'Remboursé si match nul', P]);
});

essai('capture : tickets NBA, foot, tennis — toutes les mises en page donnent le bon pari, la bonne mise, la bonne cote', () => {
  const { BK } = site(), { TEXTES } = require('./tickets');
  for (const [nom, t, attendu, sport, mise, cote] of TEXTES) {
    const l = BK.Ocr.parseAll(t, { today: '2026-12-26' }), d = l[0];
    const vu = d.selections.map(s => {
      const c = BK.Sports.sides(s.event) || [s.event || '', ''], mk = BK.Markets.parseAny(s.market, s.pick, c[0], c[1], BK.Sports.canon(s.sport || d.sport) || 'Football');
      return mk ? [mk.type, mk.player || mk.side || mk.dc, mk.ou, mk.line, mk.score].filter(x => x != null).join(' ') : s.market && s.pick ? 'libre' : 'rien';
    }).join(' | ');
    eq([l.length, vu, d.sport, d.stake, d.totalOdds], [1, attendu, sport, mise, cote], nom);
  }
});

essai('capture : un pari sur un joueur, une équipe seule à côté : un seul pari, et son match ; la mise écrite dans le titre n\'est pas la cote', () => {
  const { BK } = site(), T = 'Toronto Raptors', M = T + ' - Phoenix Suns', J = 'Jalen Green - Plus de 24.5';
  const lire = t => BK.Ocr.parseAll(t, { today: '2026-12-28' }).map(d => [d.stake, d.totalOdds, d.selections.map(s => [s.event || '', s.pick, s.odds])]);
  const un = (m, mise, cote, c) => [[mise, cote, [[m, J, c]]]];
  eq(lire(`8.00€ Simple\nModifier le pari\n${J}\nPoints\nTOR Raptors 8 PHX Suns 12\n15.20€ Cash Out 7.50€`), un(M, 8, null, null));
  // La deuxième équipe pas lue, ou lue ailleurs sur l'image, ou collée.
  eq(lire(`8.00€ Simple\n${J}\nPoints\nTOR Raptors`), un(T, 8, null, null));
  eq(lire(`8.00€ Simple\nTOR Raptors\n${J}\nPoints\nPHX Suns\n15.20€ Cash Out 7.50€`), un(M, 8, null, null));
  eq(lire(`8.00€ Simple\n${J}\nPoints\nTOR Raptors PHXSuns`), un(M, 8, null, null));
  // Une vraie cote reste une cote, même égale à la mise ; un montant sans intitulé près du cash out n'en est pas une.
  eq(lire(`8.00€ Simple\n${J} 8.00\nPoints\nTOR Raptors\nRetour 64.00€ Cash Out 7.50€`), un(T, 8, 8, 8));
  // Le choix rappelé en bas du ticket : toujours un seul pari.
  eq(lire(`8.00€ Simple\n${J} 1.90\nPoints\nTOR Raptors PHX Suns\nJalen Green - Points Plus de 24.5`).map(x => [x[0], x[1], x[2].length]), [[8, 1.9, 1]]);
  // Une équipe vraiment jouée à côté d'un joueur : le combiné garde ses deux choix.
  eq(lire(`Combiné 2\nJalen Green + de 24,5\nPoints du joueur\n1,85\nToronto Raptors\nVainqueur du match\n1,50\nMise 5,00 €`)[0][2].length, 2);
  // Trois tickets à la suite : trois paris, chacun sa mise.
  eq(lire(`8.00€ Simple\nModifier le pari\n${J}\nPoints\nTOR Raptors 8 PHX Suns 12\n15.20€ Cash Out 7.50€\n5.00€ Double\nBoston Celtics 1.45\nVainqueur du match\nDenver Nuggets -4.5 1.90\nHandicap\n13.78€ Cash Out 4.10€\n10.00€ Simple\nPlus de 2.5 1.80\nNombre total de buts\nParis SG 1 Marseille 0\n18.00€ Cash Out 9.00€`)
    .map(x => [x[0], x[2].length, x[2][0][0]]), [[8, 1, M], [5, 2, 'Boston Celtics'], [10, 1, 'Paris SG - Marseille']]);
  // La ville en trois lettres : le club, et lui seul.
  const club = t => BK.Noms.connus(t).filter(x => x.genre === 'camp').map(x => x.nom).join();
  eq(['TOR Raptors', 'PHX Suns', 'GS Warriors', 'OKC Thunder', 'PHI 76ers', 'KC Chiefs', 'JAX Jaguars', 'TOR Suns', 'ABC Raptors', 'OM Marseille'].map(club),
    [T, 'Phoenix Suns', 'Golden State Warriors', 'Oklahoma City Thunder', 'Philadelphia 76ers', 'Kansas City Chiefs', 'Jacksonville Jaguars', '', '', '']);
  eq([['PHX Suns', 'Phoenix Suns'], ['TOR Raptors', T], ['PHX Suns', T]].map(x => BK.Prog.memeCamp(x[0], x[1])), [true, true, false]);
  // Le nom d'un joueur dans le choix : ce n'est pas le total du match, quel que soit l'intitulé.
  const mk = (m, p) => { const x = BK.Markets.parseAny(m, p, T, 'Phoenix Suns', 'Basketball'); return x && [x.type, x.player || null, x.line]; };
  eq([mk('Points Scored', 'Jalen Green + de 24.5'), mk('Points', 'Jalen Green Jalen Green 25+'), mk('Total de points', '+ de 225,5'), mk('Total de points', '+ de 24,5')], [['p_pts', 'Jalen Green', 24.5], ['p_pts', 'Jalen Green', 24.5], ['total', null, 225.5], null]);
});

essai('capture : le tableau de score d\'un match en cours lu de travers (trait, « O » pour zéro, lettres collées, noms coupés sur deux lignes) donne toujours le match', () => {
  const { BK } = site(), M = 'Toronto Raptors - Phoenix Suns';
  const lire = (score, choix, bas) => BK.Ocr.parseAll(`10.00€ Simple\nModifier le pari\n${choix || 'Jalen Green + de 24.5'}\nPoints\n${score}\n${bas || '13.00€ Cash Out 9.00€'}`, { today: '2026-12-28' });
  // Chaque ligne est ce que la vraie lecture d'image a rendu d'un ticket dessiné.
  ['TORRaptors 102 | PHXSuns 98', 'TOR Raptors | PHX Suns', 'TOR Raptors O PHX Suns O', 'TOR Raptors 0 PHX Suns O0', 'TORRaptors O _PHXSuns O', 'ToRRaptors 8 PHX Suns 12', 'TOR RaptorsPHX Suns',
    'TOR PHX\nRaptors 8 Suns 12', 'TOR PHX\nRaptors Suns 12', 'TOR PHX\nRaptors OSuns 0', 'TOR . PHX ;\nRaptors 102Suns 98', 'TOR PHX Suns 12\nRaptors 8', 'TOR . PHXSuns 98\nRaptors 102']
    .forEach(x => eq(lire(x).map(d => [d.stake, d.totalOdds, d.selections.map(s => [s.event, s.pick])]), [[10, null, [[M, 'Jalen Green + de 24.5']]]], x));
  // Deux équipes qui ne vont pas ensemble, ou un seul nom : rien d'inventé.
  eq(['Raptors | Marseille', 'TOR PHX\nRaptors 1Œamns 98'].map(x => lire(x)[0].selections.map(s => s.event)), [[null], [null]]);
  // La virgule de la cote pas lue : le ticket la prouve (mise × cote), sinon elle reste à écrire ; jamais dans le pari.
  const cote = (choix, bas) => lire('TOR Raptors PHX Suns', choix, bas).map(d => [d.totalOdds, d.selections.map(s => s.pick)]);
  eq(cote('Jalen Green + de 24.5 190', '19.00€ Cash Out 9.00€'), [[1.9, ['Jalen Green + de 24.5']]]);
  eq(cote('Jalen Green 25+ 235', 'Retour 23.50€ Cash Out 9.00€'), [[2.35, ['Jalen Green 25+']]]);
  eq(cote('Jalen Green 25+ 150', 'A7,50€ Cash Out 9.00€'), [[null, ['Jalen Green 25+']]]);
  // Celle de la ligne : personne ne marque 245 points ; un quart-arrière lance bien à 245 yards.
  eq(cote('Jalen Green + de 245 8.00'), [[8, ['Jalen Green + de 24,5']]]);
  eq(BK.Ocr.parseAll('10.00€ Simple\nPatrick Mahomes + de 245 1.80\nYards à la passe\nKansas City Chiefs - Buffalo Bills', { today: '2026-12-28' })[0].selections.map(s => s.pick), ['Patrick Mahomes + de 245']);
  // Un bouton lu comme deux noms n'est pas un deuxième pari.
  [': Toeum 475 - ennouezs', 's paume e530 - measoerazs'].forEach(x => eq(lire('TOR Raptors | PHX Suns', '', x).map(d => d.selections.length), [1], x));
});

essai('capture : l\'écran remis au propre (onglets, logos, affiche coupée, deux équipes l\'une sous l\'autre, montants sous leurs intitulés)', () => {
  const { BK } = site(), P = t => BK.Ocr.propre(t).split('\n');
  const L = 'Los Angeles Lakers', W = 'Golden State Warriors', M = L + ' - ' + W;
  assert.equal(BK.Ocr.propre('21:47 5G 87\nMes paris\nEn cours Terminés\nAccueil Live Mes paris Compte'), '');
  eq(P('@ ' + M + ' (es)'), [M]);
  eq(P('Los Angeles Lakers - Golden State\nWarriors'), [M]);
  eq(P('Oklahoma City Thunder - Minnesota\nTimberwolves'), ['Oklahoma City Thunder - Minnesota Timberwolves'], '« Minnesota » est déjà un nom : le plus long gagne');
  eq(P('Los Angeles 01:30 Golden State\nLakers Warriors'), [M], 'deux colonnes coupées');
  eq(P('@ ' + L + ' 112\n(es) ' + W + ' 108'), [M]);
  eq(P('Lakers 112 - 108 Warriors'), ['Lakers - Warriors']);
  eq(P('NBA • ' + M + ' • Auj. 01:30'), ['NBA · Auj. 01:30', M]);
  eq(P(M + ' 1,85'), [M, '1,85']);
  eq(P('Mise Gains potentiels\n10,00 € 18,50 €'), ['Mise 10,00 €', 'Gains potentiels 18,50 €']);
  eq(P('Mise Cote Gains potentiels\n10,00 € 1,85 18,50 €'), ['Mise 10,00 €', 'Cote 1,85', 'Gains potentiels 18,50 €']);
  // Trois équipes sans score : trois paris, pas un match et demi. Et ce qui appartient au nom reste.
  eq(P('Combiné 3\n' + L + '\nBoston Celtics\nDenver Nuggets'), ['Combiné 3', L, 'Boston Celtics', 'Denver Nuggets']);
  eq(P('PMU\nLens - Lille'), ['PMU', 'Lens - Lille']);
  eq(P('LA Lakers - ' + W), ['LA Lakers - ' + W]);
  // Un ticket déjà écrit proprement ressort tel quel (seuls les onglets de l'écran s'en vont).
  assert.equal(BK.Ocr.propre(MES_PARIS), MES_PARIS.replace('Mes paris\nEn cours Terminés\n', ''));
  for (const t of ['Betclic\nPari simple\nLyon - Lens\nRésultat du match\nLyon 1,85\nMise 10,00 €\nGains potentiels 18,50 €']) assert.equal(BK.Ocr.propre(t), t);
});

essai('capture : la date du match — l\'année la plus proche, « 18/25 » est l\'avancement d\'un pari, « 2/3 » un système', () => {
  const { BK } = site(), jour = (l, auj) => BK.Ocr.parseAll('Betclic\nLyon - Lens\n' + l + '\nRésultat du match\nLyon 1,85\nMise 10,00 €', { today: auj || '2026-12-28' })[0].eventDate;
  eq(jour('Ligue 1 · 03/01 21:00'), '2027-01-03', 'début janvier, lu fin décembre');
  eq(jour('Ligue 1 · 28/12 21:00', '2027-01-02'), '2026-12-28');
  eq(jour('Dim. 27 déc. à 20:45'), '2026-12-27');
  eq(jour('Ligue 1 · 03/01/2026 21:00'), '2026-01-03', 'année écrite');
  eq(jour('Pari placé le 24/12 à 10:12'), null, 'le jour où le pari a été pris');
  eq(jour('Système 2/3'), null);
  const barre = 'Simple\nLeBron James 25+ points\n18/25\nLos Angeles Lakers - Golden State Warriors\n1,85\nMise 10,00 €';
  eq(BK.Ocr.parseAll(barre, { today: '2026-12-26' })[0].eventDate, null);
});

/* ── Jeu responsable : se refaire, discipline, pause ───────────────────── */
/** Pari réglé minimal pour BK.Stats (jour du match, mise, résultat). */
const joue = (jour, mise, statut, o) => Object.assign({ id: 'd' + jour + '-' + mise + '-' + statut, eventDate: jour, createdAt: jour + 'T12:00:00.000Z',
  stake: mise, totalOdds: 2, status: statut, isFreebet: false, selections: [{}] }, o || {});

essai('discipline : « se refaire » repéré à la saisie (mise ≥ 2 × l\'habituelle juste après des pertes), pas sur un vieux pari', () => {
  const { BK } = site();
  const now = Date.parse('2026-12-21T19:00:00');
  const histo = Array.from({ length: 12 }, (_, i) => joue('2026-12-' + String(i + 1).padStart(2, '0'), 10, i % 2 ? 'won' : 'lost'));
  const etatAvec = (...b) => ({ settings: {}, bets: histo.concat(b) });
  const perdu = joue('2026-12-20', 30, 'lost');
  assert.deepEqual(brut(BK.Stats.chasing(etatAvec(perdu), 25, null, now)), { perte: 30, ratio: 2.5, habituelle: 10 });
  assert.equal(BK.Stats.chasing(etatAvec(perdu), 15, null, now), null, 'mise ordinaire');
  assert.equal(BK.Stats.chasing(etatAvec(joue('2026-11-30', 30, 'lost')), 25, null, now), null, 'vieux pari saisi aujourd\'hui');
  assert.equal(BK.Stats.chasing(etatAvec(perdu, joue('2026-12-21', 40, 'won')), 25, null, now), null, 'en gain depuis hier');
  assert.equal(BK.Stats.chasing(etatAvec(perdu, joue('2026-12-21', 20, 'pending')), 25, null, now).perte, 30, 'un pari en cours ne compte pas');
  assert.equal(BK.Stats.chasing({ settings: {}, bets: histo.slice(0, 8).concat(perdu) }, 25, null, now), null, 'moins de 10 paris : pas de mise habituelle');
  // Le pari qu'on modifie ne se compte pas lui-même.
  assert.equal(BK.Stats.chasing(etatAvec(perdu), 25, perdu.id, now), null);
});

essai('discipline : mise après une perte / après un gain, mises en hausse et leur résultat, limite par pari', () => {
  const { BK } = site();
  const j = n => '2026-11-' + String(n).padStart(2, '0');
  const bets = [];
  for (let n = 1; n <= 13; n++) bets.push(joue(j(n), 10, n % 2 ? 'lost' : 'won', { stakePercent: 2 }));
  bets.push(joue(j(14), 30, 'lost', { stakePercent: 6 }), joue(j(15), 30, 'lost', { stakePercent: 6 }), joue(j(16), 10, 'won', { stakePercent: 2 }),
    joue(j(17), 10, 'pending', { stakePercent: 2 }), joue(j(17), 50, 'won', { isFreebet: true, id: 'freebet' }));
  const d = BK.Stats.discipline({ settings: { maxStakePct: 5 }, bets });
  assert.deepEqual(brut([d.n, d.habituelle, +d.apresPerte.toFixed(2), d.apresGain, d.nApresPerte, d.nApresGain]), [17, 10, 14.44, 10, 9, 7], 'freebet hors compte');
  assert.deepEqual(brut([d.hausses, d.haussesReglees, d.haussesProfit, d.haussesYield]), [2, 2, -60, -100]);
  assert.deepEqual(brut([d.limite, d.horsLimite, d.nAvecPct]), [5, 2, 17]);
  // Sans limite réglée : pas de compte.
  assert.equal(BK.Stats.discipline({ settings: { maxStakePct: 0 }, bets }).horsLimite, null);
});

essai('pause choisie : commence, se prolonge depuis sa fin, ne touche pas au reste des réglages, survit à « Tout effacer »', async () => {
  const { BK } = site();
  BK.Store.boot(null);
  assert.equal(BK.Store.pause(), null);
  const p = BK.Store.startPause(7);
  assert.ok(Math.abs(Date.parse(p.fin) - (Date.now() + 7 * 864e5)) < 5000);
  const p2 = BK.Store.startPause(1);
  assert.equal(Date.parse(p2.fin), Date.parse(p.fin) + 864e5, 'prolongée de 24 h après la fin prévue');
  assert.equal(p2.debut, p.debut, 'même début');
  assert.equal(BK.Store.state.settings.initialized, false, 'la bankroll de départ reste à renseigner');
  await BK.Store.resetAll();
  assert.equal(BK.Store.pause().fin, p2.fin, 'tout effacer n\'arrête pas la pause');
  assert.equal(BK.Store.state.bets.length, 0);
  // Fin passée : plus de pause.
  BK.Store.saveSettings({ pauseUntil: new Date(Date.now() - 1000).toISOString() });
  assert.equal(BK.Store.pause(), null);
  // Valeur illisible : écartée.
  BK.Store.saveSettings({ pauseUntil: 'demain' });
  assert.equal(BK.Store.state.settings.pauseUntil, null);
});

/* ── Bilan partageable ───────────────────────────────────────────────── */
essai('bilan : périodes (mois, mois dernier en janvier, année), chiffres de la période seulement, garde-fou des 5 paris', () => {
  const { BK } = site();
  assert.deepEqual(brut(BK.Bilan.bornes('mois', '2026-12-21')), { de: '2026-12-01', a: '2026-12-21', nom: 'Décembre 2026' });
  assert.deepEqual(brut(BK.Bilan.bornes('mois-1', '2027-01-15')), { de: '2026-12-01', a: '2026-12-31', nom: 'Décembre 2026' });
  assert.equal(BK.Bilan.bornes('annee', '2026-12-21').de, '2026-01-01');
  const p = (jour, statut, o) => Object.assign({ id: jour + statut + Math.random(), eventDate: jour, stake: 10, totalOdds: 2, status: statut, isFreebet: false,
    sport: 'Football', selections: [{}] }, o || {});
  const state = { settings: { unitValue: 5 }, bets: [
    p('2026-12-02', 'won'), p('2026-12-05', 'won', { totalOdds: 3.5 }), p('2026-12-08', 'lost'), p('2026-12-10', 'won', { sport: 'Basketball' }),
    p('2026-12-12', 'lost', { sport: 'Basketball' }), p('2026-12-15', 'void'),
    p('2026-12-18', 'won', { isFreebet: true }),          // freebet : compté, mise non débitée
    p('2026-12-20', 'pending'),                             // pas réglé
    p('2026-11-28', 'won')                                  // mois dernier
  ] };
  const d = BK.Bilan.donnees(state, 'mois', '2026-12-21');
  // Profits : +10, +25, −10, +10, −10, 0, +10 (freebet) = +35 ; misé 60 (le freebet ne coûte rien).
  assert.deepEqual(brut([d.nom, d.n, d.profit, d.mise, +d.yield.toFixed(2), d.reussite, d.unites]), ['Décembre 2026', 7, 35, 60, 58.33, 66.66666666666666, 7]);
  assert.deepEqual(brut(d.pts), [0, 10, 35, 25, 35, 25, 25, 35]);
  assert.equal(BK.Stats.oddsOf(d.top), 3.5, 'plus belle cote gagnée');
  assert.deepEqual(brut(d.sports.map(s => [s.nom, s.n, s.yield])), [['Football', 5, 87.5], ['Basketball', 2, null]], 'pas de % sous 5 paris');
  assert.equal(BK.Bilan.donnees(state, 'mois-1', '2026-12-21').n, 1);
  const tout = BK.Bilan.donnees(state, 'tout', '2026-12-21');
  assert.deepEqual([tout.n, tout.nom], [8, 'Depuis le 28 novembre 2026']);
  // Sous 5 paris : pas de yield.
  assert.equal(BK.Bilan.donnees(state, 'mois-1', '2026-12-21').yield, null);
});

/* ── Mes bookmakers : mouvements, soldes, freebets (js/soldes.js) ────────── */
const mvt = o => Object.assign({ type: 'depot', book: 'Winamax', montant: 50, date: '2026-12-01' }, o);
const regle = (id, book, stake, odds, status, quand) => ({ id, selections: [{ event: 'A - B', pick: 'A', odds }], stake, totalOdds: odds, bookmaker: book,
  status, settledAt: quand ? quand + 'T10:00:00.000Z' : null, eventDate: quand || '2026-12-20' });

essai('mouvements : propres (type, signe, date), jamais des paris ni dans l\'essai ; bankroll, courbe et baisse max sans les dépôts ni retraits', () => {
  const { BK } = site();
  const S = BK.Store;
  S.boot(null);
  S.saveSettings({ initialBankroll: 500 });
  const n = S.normalizeMvt({ type: 'retrait', montant: '-30,5', date: 'hier', book: 'Betclic', betId: 'x', expire: '2026-12-31' });
  assert.deepEqual(brut([n.kind, n.type, n.montant, n.date, n.book, n.expire, n.betId]), ['mvt', 'retrait', 30.5, BK.U.today(), 'Betclic', null, null], 'pas de date de fin ni de pari hors freebet');
  assert.deepEqual(brut(S.normalizeMvt({ type: 'placement', montant: -20, src: 'solde' })).montant, -20);
  assert.equal(S.normalizeMvt({ type: 'placement', montant: -20, src: 'solde' }).src, 'solde');
  const fb = S.normalizeMvt({ type: 'freebet', montant: 10, expire: '2026-12-31', betId: 'pari0001' });
  assert.deepEqual(brut([fb.expire, fb.betId]), ['2026-12-31', 'pari0001']);
  assert.equal(S.normalizeMvt({ type: '???' }).type, 'depot');
  assert.throws(() => S.addMvt({ type: 'depot', montant: 0 }), e => e.code === 'montant');
  S.addMvt(mvt({ type: 'placement', montant: 300, date: '2026-11-01' }));
  S.addMvt(mvt({ type: 'freebet', montant: 10, expire: '2027-01-15' }));
  assert.equal(S.essai().utilises, 0, 'un mouvement ne prend pas de place dans l\'essai');
  assert.equal(S.state.bets.length, 0);
  assert.equal(BK.Stats.currentBankroll(S.state), 500, 'poser l\'argent de la bankroll sur un site, ou un freebet : rien ne bouge');
  // +100 gagné, 100 € retirés (sortis), −50 perdu : la baisse max vaut 50 (10 %), pas 150.
  S.addBet(regle('pari00001', 'Winamax', 100, 2, 'won', '2026-11-05'));
  S.addMvt(mvt({ type: 'retrait', montant: 100, date: '2026-11-06' }));
  S.addBet(regle('pari00002', 'Winamax', 50, 2, 'lost', '2026-11-07'));
  const g = BK.Stats.global(S.state);
  assert.deepEqual(brut([g.bankroll, g.flux, g.depots, g.retraits, g.profit, +g.growth.toFixed(1)]), [450, -100, 0, 100, 50, 10]);
  assert.deepEqual(brut(g.curve.map(p => p.value)), [500, 600, 500, 450]);
  assert.equal(g.curve[2].mvt.type, 'retrait');
  assert.deepEqual(brut([g.maxDD.value, +g.maxDD.pct.toFixed(1)]), [50, 10]);
  // Un dépôt d'argent en plus grossit la bankroll, pas le profit ni le yield.
  S.addMvt(mvt({ type: 'depot', montant: 200, date: '2026-11-08' }));
  const g2 = BK.Stats.global(S.state);
  assert.deepEqual(brut([g2.bankroll, g2.profit, g2.yield, +g2.growth.toFixed(2)]), [650, 50, g.yield, +(50 / 700 * 100).toFixed(2)]);
});

essai('soldes : site = posé + résultat de ses paris − mises en cours ; sites + non réparti = bankroll ; solde réel recalé sans toucher la bankroll', () => {
  const { BK } = site();
  const S = BK.Store, So = BK.Soldes;
  S.boot(null);
  S.saveSettings({ initialBankroll: 1000 });
  S.addBet(regle('pariW0001', 'Winamax', 50, 2, 'won', '2026-12-02'));
  S.addBet(regle('pariW0002', 'Winamax', 20, 1.8, 'pending'));
  S.addBet(Object.assign(regle('pariW0003', 'Winamax', 15, 3, 'pending'), { isFreebet: true }));
  S.addBet(regle('pariB0001', 'Betclic', 30, 1.9, 'lost', '2026-12-03'));
  S.addBet(regle('pariU0001', 'Unibet', 10, 2, 'won', '2026-12-04'));
  assert.equal(So.soldeDe(S.state, 'Winamax'), null, 'site jamais suivi');
  S.addMvts([mvt({ type: 'placement', book: 'Winamax', montant: 400 }), mvt({ type: 'placement', book: 'Betclic', montant: 300 }),
    mvt({ type: 'depot', book: 'Betclic', montant: 100 }), mvt({ type: 'retrait', book: 'Winamax', montant: 60 })]);
  assert.deepEqual(brut(So.soldeDe(S.state, 'Winamax')), { nom: 'Winamax', solde: 370, enJeu: 20 }, 'le freebet en cours ne coûte rien');
  assert.deepEqual(brut(So.site(S.state, 'Betclic')), { nom: 'Betclic', solde: 370, enJeu: 0 });
  let v = So.vue(S.state);
  assert.deepEqual(brut([v.total, v.horsSites, v.sites.map(x => x.nom).join()]), [1070, 310, 'Winamax,Betclic']);
  assert.deepEqual(brut([v.depots, v.sortis]), [100, 60]);
  // Soldes réels : Winamax 380 (écart +10), Unibet 200 (jamais suivi : son estimé vaut le résultat de ses paris, +10).
  const ecart = (book, reel) => ({ type: 'placement', src: 'solde', book, montant: +(reel - So.site(S.state, book).solde).toFixed(2) });
  S.addMvts([ecart('Winamax', 380), ecart('Unibet', 200), ecart('PMU', 0)]);
  v = So.vue(S.state);
  assert.deepEqual(brut(v.sites.map(x => [x.nom, x.solde])), [['Winamax', 380], ['Betclic', 370], ['Unibet', 200], ['PMU', 0]]);
  assert.deepEqual(brut([v.total, v.horsSites]), [1070, 100], 'la bankroll ne bouge pas ; le non réparti paie l\'écart');
  assert.equal(So.libelle(S.state.mvts.find(m => m.book === 'Unibet')), 'Solde Unibet recalé');
  // Plus sur les sites que dans la bankroll : non réparti négatif (le site propose d'ajouter l'écart en dépôt).
  S.addMvts([ecart('Betclic', 600)]);
  assert.equal(So.vue(S.state).horsSites, -130);
  S.addMvt({ type: 'depot', book: '', montant: 130 });
  assert.deepEqual(brut([So.vue(S.state).horsSites, So.vue(S.state).total]), [0, 1200]);
});

essai('freebets : à utiliser, bientôt expirés, utilisés par un pari (lien), libérés si le pari est supprimé ou n\'est plus un freebet', () => {
  const { BK } = site();
  const S = BK.Store, So = BK.Soldes, J = BK.U.today(), plus = n => BK.U.addDays(J, n);
  S.boot(null);
  S.saveSettings({ initialBankroll: 100 });
  const A = S.addMvt({ type: 'freebet', book: 'Winamax', montant: 10, expire: plus(2) });
  S.addMvt({ type: 'freebet', book: 'Betclic', montant: 5, expire: plus(-1) });
  const C = S.addMvt({ type: 'freebet', book: 'Unibet', montant: 20 });
  let f = So.freebets(S.state);
  assert.deepEqual(brut([f.dispo.map(m => m.book), f.expires.map(m => m.book), f.utilises.length, f.total]), [['Winamax', 'Unibet'], ['Betclic'], 0, 30]);
  assert.deepEqual(brut(So.bientot(S.state).map(m => m.id)), [A.id]);
  assert.match(So.alertes(S.state)[0], /^🎁 Freebet Winamax de 10,00\s€ : expire dans 2 jours\.$/);
  assert.equal(BK.Stats.currentBankroll(S.state), 100, 'un freebet n\'est pas de l\'argent');
  const bet = S.addBet(Object.assign(pari(1), { isFreebet: true, _fbId: A.id }));
  assert.equal(S.state.mvts.find(m => m.id === A.id).betId, bet.id);
  assert.deepEqual(brut(So.freebets(S.state).dispo.map(m => m.id)), [C.id]);
  assert.deepEqual(brut(So.choix(S.state, bet.id).map(m => m.id)), [A.id, C.id], 'le sien en tête, puis les disponibles');
  assert.equal(So.freebetDe(S.state, bet.id).id, A.id);
  S.updateBet(bet.id, { isFreebet: false });
  assert.equal(S.state.mvts.find(m => m.id === A.id).betId, null, 'plus un freebet : libéré');
  S.updateBet(bet.id, { isFreebet: true, _fbId: C.id });
  assert.deepEqual(brut([S.state.mvts.find(m => m.id === C.id).betId, S.state.mvts.find(m => m.id === A.id).betId]), [bet.id, null]);
  S.updateBet(bet.id, { _fbId: A.id });
  assert.deepEqual(brut([S.state.mvts.find(m => m.id === A.id).betId, S.state.mvts.find(m => m.id === C.id).betId]), [bet.id, null], 'un seul freebet par pari');
  S.deleteBet(bet.id);
  assert.equal(S.state.mvts.find(m => m.id === A.id).betId, null, 'pari supprimé : freebet de nouveau disponible');
  assert.deepEqual(brut(So.freebets(S.state).dispo.map(m => m.id)), [A.id, C.id]);
});

essai('mouvements et compte : même file que les paris (kind « mvt »), rendus à part par le serveur, triés si un ancien serveur les mêle aux paris ; copie locale, coupure, sauvegarde', async () => {
  const rows = [
    { id: 'pari00001', data: { id: 'pari00001', status: 'won', selections: [{ event: 'A - B' }], stake: 10, totalOdds: 2, bookmaker: 'Winamax' } },
    { id: 'mvt000001', data: { kind: 'mvt', id: 'mvt000001', type: 'depot', book: 'Winamax', montant: 50, date: '2026-12-01' } }
  ];
  const a = site(m => (m === 'GET' ? { status: 200, data: etat({ acces: true, bets: [rows[0]], mouvements: [rows[1]] }) } : { status: 200, data: { ok: true } }));
  a.BK.Store.boot(null);
  await a.BK.Store.connect('u1');
  assert.deepEqual(brut([a.BK.Store.state.bets.map(x => x.id), a.BK.Store.state.mvts.map(x => x.id)]), [['pari00001'], ['mvt000001']]);
  const b = site(m => (m === 'GET' ? { status: 200, data: etat({ acces: true, bets: rows }) } : { status: 200, data: { ok: true } }));
  b.BK.Store.boot(null);
  await b.BK.Store.connect('u1');
  assert.deepEqual(brut([b.BK.Store.state.bets.map(x => x.id), b.BK.Store.state.mvts.map(x => x.id)]), [['pari00001'], ['mvt000001']], 'ancien serveur : trié ici');
  // Envoi : op « upsert » des paris, marqué kind « mvt ».
  const m = a.BK.Store.addMvt({ type: 'retrait', book: 'Winamax', montant: 20 });
  await a.BK.Store.flush();
  const up = a.envois.find(e => e.corps && e.corps.op === 'upsert' && e.corps.bets.some(x => x.id === m.id));
  assert.equal(up.corps.bets.find(x => x.id === m.id).data.kind, 'mvt');
  const d = a.BK.Store.addMvt({ type: 'depot', book: 'Winamax', montant: 5 });
  a.BK.Store.deleteMvt(d.id);
  await a.BK.Store.flush();
  assert.ok(a.envois.some(e => e.corps && e.corps.op === 'delete' && e.corps.ids.indexOf(d.id) !== -1), 'suppression envoyée');
  // Copie locale relue (rechargement) : mouvements à part.
  a.BK.Store.boot({ uid: 'u1' });
  assert.deepEqual(brut([a.BK.Store.state.bets.length, a.BK.Store.state.mvts.map(x => x.id).sort()]), [1, ['mvt000001', m.id].sort()]);
  // Hors connexion : le mouvement attend dans la file, relu à part au rechargement.
  let enLigne = true;
  const c = site(mt => (mt === 'GET' ? { status: 200, data: etat({ acces: true, bets: [rows[0]], mouvements: [rows[1]] }) } : enLigne ? { status: 200, data: { ok: true } } : { status: 503, data: { error: 'panne' } }));
  c.BK.Store.boot(null);
  await c.BK.Store.connect('u1');
  enLigne = false;
  const f = c.BK.Store.addMvt({ type: 'freebet', book: 'Unibet', montant: 5 });
  await c.BK.Store.flush();
  assert.equal(c.BK.Store.pendingWrites(), 1);
  c.BK.Store.boot({ uid: 'u1' });
  assert.ok(c.BK.Store.state.mvts.some(x => x.id === f.id) && !c.BK.Store.state.bets.some(x => x.id === f.id));
  // Accès coupé (403) : les mouvements passent sur l'appareil avec les paris.
  const e = site((mt) => (mt === 'GET' ? { status: 200, data: etat({ acces: true, bets: [rows[0]], mouvements: [rows[1]] }) } : { status: 403, data: { error: 'acces_requis' } }));
  e.BK.Store.boot(null);
  await e.BK.Store.connect('u1');
  e.BK.Store.addMvt({ type: 'depot', book: 'Betclic', montant: 10 });
  await e.BK.Store.flush();
  assert.equal(e.BK.Store.mode, 'device');
  assert.deepEqual(brut([e.BK.Store.state.bets.length, e.BK.Store.state.mvts.length, e.BK.Store.essai().utilises]), [1, 2, 1]);
  // Sauvegarde JSON : les mouvements partent et reviennent.
  const sauv = brut(e.BK.Store.exportData());
  assert.equal(sauv.mouvements.length, 2);
  const g = site();
  g.BK.Store.boot(null);
  g.BK.Store.importData(sauv);
  assert.deepEqual(brut([g.BK.Store.state.bets.length, g.BK.Store.state.mvts.length]), [1, 2]);
  // Tout effacer : mouvements compris.
  await g.BK.Store.resetAll();
  assert.equal(g.BK.Store.state.mvts.length, 0);
});

/* ── Lancement ───────────────────────────────────────────────────────────── */
essai('plusieurs bankrolls : chiffres de chacune, vue d\'ensemble = somme, nouveau pari dans l\'affichée, suppression = fusion dans la principale sans rien perdre, sauvegarde et tableur', () => {
  const { BK, ls } = site();
  const S = BK.Store, ST = BK.Stats;
  S.boot(null);
  S.saveSettings({ initialBankroll: 1000 });
  assert.equal(S.multi(), false);
  assert.equal(S.vue(), S.state, 'une seule bankroll : l\'état tel quel');
  S.addBet(regle('pariP0001', 'Winamax', 50, 2, 'won', '2026-12-02'));
  assert.throws(() => S.addBankroll({ nom: 'principale', initial: 100 }), /déjà/, 'nom de la principale pris');
  assert.throws(() => S.addBankroll({ nom: 'Foot', initial: 0 }), /départ/);
  const foot = S.addBankroll({ nom: 'Foot', initial: 200 });
  assert.match(foot.id, /^b[a-z0-9]{5,15}$/);
  assert.equal(S.multi(), true);
  assert.deepEqual(brut(S.bankrolls().map(b => [b.id, b.nom, b.initial])), [['', 'Principale', 1000], [foot.id, 'Foot', 200]]);
  assert.equal(S.scope(), '', 'la principale reste affichée');
  // Pari ajouté depuis la bankroll affichée, ou rangé à la main.
  S.setScope(foot.id);
  assert.equal(ls.get('bk_scope_v1'), JSON.stringify(foot.id), 'gardée sur l\'appareil');
  const f1 = S.addBet(regle('pariF0001', 'Betclic', 20, 1.5, 'lost', '2026-12-03'));
  assert.equal(f1.bk, foot.id);
  assert.equal(f1.bankrollBefore, 200, 'bankroll avant le pari : celle de Foot');
  const p2 = S.addBet(Object.assign(regle('pariP0002', 'Winamax', 10, 3, 'won', '2026-12-04'), { bk: '' }));
  assert.equal(p2.bk, undefined, 'principale : pas de clé');
  S.addMvt({ type: 'depot', book: '', montant: 30 });
  S.addMvt({ type: 'placement', book: 'Winamax', montant: 300 });
  assert.equal(S.state.mvts.find(m => m.type === 'depot').bk, foot.id, 'dépôt dans l\'affichée');
  assert.equal(S.state.mvts.find(m => m.type === 'placement').bk, undefined, 'un placement ne change aucune bankroll');
  const cur = id => ST.currentBankroll(S.vue(id));
  assert.deepEqual([cur(''), cur(foot.id), cur('*')], [1070, 210, 1280], 'principale 1000 + 50 + 20 ; Foot 200 − 20 + 30 ; somme');
  assert.deepEqual(brut([S.vue('').bets.map(b => b.id), S.vue(foot.id).bets.map(b => b.id), S.vue('*').bets.length]), [['pariP0001', 'pariP0002'], ['pariF0001'], 3]);
  assert.equal(S.vue('*').mvts.length, 2, 'vue d\'ensemble : tous les mouvements (soldes des sites)');
  assert.equal(S.vue('bzzzzzz').scope, '', 'bankroll inconnue : la principale');
  // Vue d'ensemble : un nouveau pari va dans la principale.
  S.setScope('*');
  assert.equal(S.scope(), '*');
  assert.equal(S.addBet(regle('pariP0003', 'Winamax', 5, 2, 'pending')).bk, undefined);
  // Renommer, changer un départ.
  S.updateBankroll(foot.id, { nom: 'Football', initial: 250 });
  S.updateBankroll('', { nom: 'Tennis' });
  assert.deepEqual(brut(S.bankrolls().map(b => b.nom + ':' + b.initial)), ['Tennis:1000', 'Football:250']);
  assert.throws(() => S.updateBankroll(foot.id, { nom: 'tennis' }), /déjà/);
  // Sauvegarde relue ailleurs : bankrolls reprises avec leurs paris.
  const sauv = brut(S.exportData());
  const b2 = site().BK;
  b2.Store.boot(null);
  b2.Store.importData(sauv);
  assert.deepEqual(brut([b2.Store.bankrolls().map(b => b.nom), ST.currentBankroll(b2.Store.vue(foot.id))]), [['Principale', 'Football'], 260], 'Football reprise (son départ, ses paris, son dépôt)');
  // Tableur : dans la bankroll choisie.
  S.importData({ bets: [regle('pariT0001', 'Unibet', 10, 2, 'won', '2026-12-05')] }, { essai: true, bk: foot.id });
  assert.equal(S.state.bets.find(b => b.id === 'pariT0001').bk, foot.id);
  // Suppression : paris, dépôt et départ rejoignent la principale ; total inchangé.
  const avant = cur('*');
  assert.equal(S.deleteBankroll(foot.id), 2);
  assert.equal(S.multi(), false);
  assert.equal(S.state.settings.initialBankroll, 1250);
  assert.ok(S.state.bets.every(b => b.bk === undefined) && S.state.mvts.every(m => m.bk === undefined));
  assert.equal(ST.currentBankroll(S.state), avant, 'rien ne se perd');
  // Bankroll vide : simplement retirée.
  const vide = S.addBankroll({ nom: 'Essai', initial: 50 });
  S.deleteBankroll(vide.id);
  assert.deepEqual([S.multi(), S.state.settings.initialBankroll], [false, 1250]);
});

/* ── Unités, étiquettes, journal, cash-out, cashback ─────────────────────── */
/** Un pari de tennis ou de foot, réglé ou non, pour les essais ci-dessous. */
const tennis = (id, qui, contre, cote, statut, jour, o) => Object.assign({ id, betDate: jour, eventDate: jour, bookmaker: 'Winamax', stake: 10, status: statut, settledAt: statut === 'pending' ? null : jour + 'T20:00:00.000Z',
  selections: [{ sport: 'Tennis', comp: 'Rome', event: qui + ' - ' + contre, pick: qui, market: 'Vainqueur du match', mk: { type: 'winner', side: 'A' }, odds: cote }] }, o);
const rond = (x, n) => +(+x).toFixed(n == null ? 2 : n);

essai('unité en % de la bankroll : elle suit la bankroll, et chaque pari garde celle de son époque', () => {
  const { BK } = site(), S = BK.Store, ST = BK.Stats;
  S.boot(null);
  S.saveSettings({ initialBankroll: 1000, unitValue: 25 });
  assert.equal(ST.unite(S.state), 25, 'par défaut : une somme fixe');
  assert.equal(ST.profitUnites({ settings: {}, bets: [], mvts: [] }), null, 'pas d\'unité réglée : pas de chiffre');
  S.saveSettings({ unitMode: 'pct', unitPct: '1' });
  assert.equal(ST.unite(S.state), 10, '1 % de 1 000 €');
  S.addBet(tennis('unite0001', 'Alcaraz', 'Ruud', 2, 'won', '2026-12-01', { stake: 100 }));
  assert.equal(ST.unite(S.state), 11, '1 % de 1 100 €');
  assert.equal(S.state.bets[0].bankrollBefore, 1000, 'photo de la bankroll à la prise du pari');
  assert.equal(rond(ST.profitUnites(S.state)), 10, '+100 € quand l\'unité valait 10 €');
  // Réglages propres : bornes, valeurs absurdes.
  S.saveSettings({ unitMode: 'n\'importe', unitPct: -3, maxExposurePct: 250, maxBetsDay: 2.4 });
  const r = S.state.settings;
  assert.deepEqual(brut([r.unitMode, r.unitPct, r.maxExposurePct, r.maxBetsDay]), ['fixe', 1, 100, 2]);
  S.saveSettings({ maxExposurePct: 0, maxBetsDay: '' });
  assert.deepEqual(brut([S.state.settings.maxExposurePct, S.state.settings.maxBetsDay]), [null, null], 'vide : pas de limite');
});

essai('unité en % fixe : calculée sur la bankroll de départ, elle ne bouge ni avec les gains ni avec un dépôt ; une par bankroll', () => {
  const { BK } = site(), S = BK.Store, ST = BK.Stats;
  S.boot(null);
  S.saveSettings({ initialBankroll: 500, unitMode: 'depart', unitPct: '2' });
  assert.deepEqual([ST.unite(S.state), S.state.settings.unitValue], [10, 10], '2 % de 500 €, écrits aussi en euros');
  S.addBet(tennis('unite0011', 'Alcaraz', 'Ruud', 2, 'won', '2026-12-01', { stake: 100 }));
  S.addMvt({ type: 'depot', book: 'Winamax', montant: 300, date: '2026-12-02' });
  assert.equal(ST.unite(S.state), 10, '+100 € gagnés, +300 € déposés : toujours 10 €');
  assert.equal(rond(ST.profitUnites(S.state)), 10);
  // La bankroll de départ corrigée : l'unité suit, sans repasser par les réglages.
  S.updateBankroll('', { initial: 600 });
  assert.deepEqual([ST.unite(S.state), S.state.settings.unitValue], [12, 12]);
  // Une deuxième bankroll a la sienne ; la vue d'ensemble convertit chaque pari avec celle de sa bankroll.
  const b = S.addBankroll({ nom: 'Foot', initial: 100 });
  S.addBet(tennis('unite0012', 'Sinner', 'Ruud', 2, 'won', '2026-12-03', { stake: 20, bk: b.id }));
  assert.deepEqual(brut([ST.unite(S.vue('')), ST.unite(S.vue(b.id)), rond(ST.profitUnites(S.vue(b.id))), rond(ST.profitUnites(S.vue('*')), 1)]), [12, 2, 10, 18.3], '100 € à 12 € l\'unité, 20 € à 2 €');
  // Retour à une somme fixe : on repart de sa dernière valeur. Sans bankroll de départ, pas d\'unité inventée.
  S.saveSettings({ unitMode: 'fixe' });
  assert.equal(ST.unite(S.vue('')), 12);
  const v = site().BK; v.Store.boot(null); v.Store.saveSettings({ unitMode: 'depart', unitPct: 1 });
  assert.equal(v.Stats.unite(v.Store.state), 0);
});

essai('pari : étiquettes, journal, cashback et « sans cash-out » sont gardés propres ; un vieux pari ne gagne aucun champ', () => {
  const { BK } = site(), S = BK.Store;
  S.boot(null);
  const n = S.normalizeBet(tennis('champs001', 'Zverev', 'Musetti', 1.8, 'lost', '2026-12-01', {
    tags: ['  Terre   battue ', 'terre battue', 'Value', '', null, 'a', 'b', 'c', 'd'], cashback: '5,5', sansCashout: 'won',
    journal: { pq: 'analyse', prep: 'demain', base: ['forme', 'forme', 'lune', 'h2h'], recul: 'oui', autre: 1 } }));
  assert.deepEqual(brut(n.tags), ['Terre battue', 'Value', 'a', 'b', 'c', 'd'], 'sans doublon, six au plus');
  assert.equal(n.cashback, 5.5);
  assert.equal(n.sansCashout, undefined, 'seulement pour un pari encaissé avant la fin');
  assert.deepEqual(brut(n.journal), { pq: 'analyse', base: ['forme', 'h2h'], recul: 'oui' }, 'réponses connues seulement');
  assert.equal(S.normalizeBet(tennis('champs002', 'A', 'B', 2, 'cashout', '2026-12-01', { cashoutAmount: 12, sansCashout: 'lost' })).sansCashout, 'lost');
  const nu = S.normalizeBet(tennis('champs003', 'A', 'B', 2, 'lost', '2026-12-01', { cashback: 0, journal: {}, tags: [] }));
  assert.deepEqual(['tags', 'journal', 'cashback', 'sansCashout'].filter(k => k in nu), []);
  // Une ligne à la main garde sa surface et son niveau ; ailleurs qu'au tennis, ces mots n'ont pas de sens.
  const sel = o => S.normalizeBet({ selections: [Object.assign({ sport: 'Tennis', event: 'A - B', odds: 2 }, o)] }).selections[0];
  assert.deepEqual([sel({ surface: 'Clay', cat: 'C' }).surface, sel({ surface: 'Clay', cat: 'C' }).cat], ['Clay', 'C']);
  assert.ok(!sel({ surface: 'Lune' }).surface && !sel({ sport: 'Football', surface: 'Clay' }).surface);
});

essai('cashback et cash-out : le profit les compte, et le site sait dire ce qu\'il aurait été sans', () => {
  const { BK } = site(), S = BK.Store, ST = BK.Stats;
  S.boot(null);
  S.saveSettings({ initialBankroll: 100 });
  S.addBet(tennis('cash00001', 'A', 'B', 2, 'lost', '2026-12-01', { cashback: 4 }));
  S.addBet(tennis('cash00002', 'A', 'B', 2, 'won', '2026-12-02'));
  S.addBet(tennis('cash00003', 'A', 'B', 3, 'pending', '2026-12-03', { cashback: 9 }));
  assert.equal(ST.betProfit(S.state.bets.find(b => b.id === 'cash00001')), -6, 'perdu 10 €, 4 € rendus');
  assert.equal(ST.betProfit(S.state.bets.find(b => b.id === 'cash00003')), 0, 'rien tant qu\'il n\'est pas réglé');
  assert.equal(ST.currentBankroll(S.state), 104);
  assert.deepEqual(brut(ST.cashbacks(S.state)), { n: 1, total: 4, profit: 4, sans: 0 });
  // Deux cash-out : un qui sauve la mise, un qui coûte ; un troisième sans réponse n'entre pas dans l'écart.
  S.addBet(tennis('cash00004', 'A', 'B', 2, 'cashout', '2026-12-04', { cashoutAmount: 12, sansCashout: 'lost' }));
  S.addBet(tennis('cash00005', 'A', 'B', 3, 'cashout', '2026-12-05', { cashoutAmount: 15, sansCashout: 'won' }));
  S.addBet(tennis('cash00006', 'A', 'B', 3, 'cashout', '2026-12-06', { cashoutAmount: 11 }));
  const c = ST.cashouts(S.state);
  assert.deepEqual(brut([c.n, c.encaisse, c.connus, c.sans, c.ecart, c.gagnants, c.attente.map(b => b.id)]), [3, 8, 2, 10, -3, 1, ['cash00006']]);
});

essai('fiches (black list, stratégies) : gardées avec le compte, jamais comptées comme de l\'argent ; renommer une stratégie renomme ses paris', () => {
  const { BK } = site(), S = BK.Store, ST = BK.Stats;
  S.boot(null);
  S.saveSettings({ initialBankroll: 200 });
  const z = S.saveFiche({ type: 'noir', nom: '  Alexander   Zverev ', sport: 'tennis', min: '1,60', note: 'Je le surcote' });
  assert.deepEqual(brut([z.kind, z.type, z.nom, z.sport, z.min, z.note]), ['mvt', 'noir', 'Alexander Zverev', 'Tennis', 1.6, 'Je le surcote']);
  const t = S.saveFiche({ type: 'strat', nom: 'Terre battue', sport: 'Tennis', surface: 'Clay', min: 2.5, max: 1.5, mise: '1', but: 50, simple: true });
  assert.deepEqual(brut([t.surface, t.min, t.max, t.mise, t.but, t.simple, t.avant]), ['Clay', 1.5, 2.5, 1, 50, true, false], 'cotes à l\'envers : remises dans l\'ordre');
  assert.equal(S.saveFiche({ type: 'strat', nom: 'Foot', sport: 'Football', surface: 'Clay' }).surface, null);
  assert.throws(() => S.saveFiche({ type: 'noir', nom: '  ' }), e => e.code === 'nom');
  assert.throws(() => S.saveFiche({ type: 'depot', nom: 'x' }));
  assert.deepEqual([S.fiches('noir').length, S.fiches('strat').length, S.vraisMvts(S.state.mvts).length], [1, 2, 0]);
  assert.equal(ST.currentBankroll(S.state), 200);
  assert.equal(S.essai().utilises, 0);
  // Modifiée : même fiche, même date d'ajout.
  const z2 = S.saveFiche({ id: z.id, min: null, note: 'Jamais en finale' });
  assert.deepEqual(brut([z2.id, z2.createdAt, z2.nom, z2.min, S.fiches('noir').length]), [z.id, z.createdAt, 'Alexander Zverev', null, 1]);
  S.addBet(tennis('tags00001', 'A', 'B', 2, 'won', '2026-12-01', { tags: ['terre BATTUE', 'Value'] }));
  S.addBet(tennis('tags00002', 'A', 'B', 2, 'won', '2026-12-01', { tags: ['Value'] }));
  assert.equal(S.renommerTag('Terre battue', 'Ocre'), 1);
  assert.deepEqual(brut(S.state.bets.find(b => b.id === 'tags00001').tags), ['Ocre', 'Value']);
  assert.equal(S.renommerTag('value', ''), 2, 'vers rien : l\'étiquette disparaît');
  assert.deepEqual(brut(S.state.bets.map(b => b.tags || [])), [['Ocre'], []]);
  // Sauvegarde et reprise : les fiches suivent, sans doublon.
  const sauv = JSON.parse(JSON.stringify(S.exportData()));
  const b2 = site().BK;
  b2.Store.boot(null);
  b2.Store.importData(sauv); b2.Store.importData(sauv);
  assert.deepEqual(brut([b2.Store.fiches('noir').map(f => f.nom), b2.Store.fiches('strat').map(f => f.nom).sort()]), [['Alexander Zverev'], ['Foot', 'Terre battue']]);
});

essai('fiches et compte : envoyées dans la même file que les mouvements, relues à l\'identique', async () => {
  const compte = {};
  const { BK } = site((methode, corps) => {
    if (methode === 'GET') return { status: 200, data: etat({ acces: true, bets: [], mouvements: Object.keys(compte).map(id => ({ id, data: compte[id] })) }) };
    if (corps.op === 'upsert') corps.bets.forEach(x => { compte[x.id] = x.data; });
    if (corps.op === 'delete') corps.ids.forEach(id => { delete compte[id]; });
    return { status: 200, data: { ok: true } };
  }), S = BK.Store;
  S.boot(null);
  await S.connect('u1');
  const f = S.saveFiche({ type: 'noir', nom: 'Real Madrid', sport: 'Football' }), t = S.saveFiche({ type: 'strat', nom: 'Ocre', sport: 'Tennis', max: 2 });
  await S.flush();
  assert.deepEqual(brut(Object.keys(compte).map(id => [compte[id].kind, compte[id].type, compte[id].nom]).sort()), [['mvt', 'noir', 'Real Madrid'], ['mvt', 'strat', 'Ocre']]);
  // Un autre appareil les retrouve, sans qu'elles comptent comme des mouvements d'argent.
  const b = site(m => (m === 'GET' ? { status: 200, data: etat({ acces: true, bets: [], mouvements: Object.keys(compte).map(id => ({ id, data: compte[id] })) }) } : { status: 200, data: { ok: true } })).BK.Store;
  b.boot(null);
  await b.connect('u1');
  assert.deepEqual(brut([b.fiches('noir').map(x => x.nom), b.fiches('strat').map(x => [x.nom, x.max]), b.vraisMvts(b.state.mvts).length]), [['Real Madrid'], [['Ocre', 2]], 0]);
  S.deleteMvt(f.id);
  await S.flush();
  assert.deepEqual(Object.keys(compte), [t.id]);
});

/** Un compte partagé par plusieurs appareils. Comme la base, il range les champs à sa façon. */
function compteCommun(reglages) {
  const range = x => (Array.isArray(x) ? x.map(range) : x && typeof x === 'object' ? Object.keys(x).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).reduce((o, k) => { o[k] = range(x[k]); return o; }, {}) : x);
  const c = { lignes: {}, reglages: reglages || { initialBankroll: 500, initialized: true }, lectures: 0, acces: true, refus: 0 };
  c.repondre = (methode, corps) => {
    if (c.refus) return { status: c.refus, data: { error: 'refus' } };
    if (methode === 'GET') {
      c.lectures++;
      const l = Object.keys(c.lignes).map(id => ({ id, data: range(c.lignes[id]) }));
      return { status: 200, data: etat({ acces: c.acces, settings: range(brut(c.reglages)), bets: l.filter(x => x.data.kind !== 'mvt'), mouvements: l.filter(x => x.data.kind === 'mvt') }) };
    }
    if (corps.op === 'upsert') corps.bets.forEach(x => { c.lignes[x.id] = x.data; });
    if (corps.op === 'delete') corps.ids.forEach(id => { delete c.lignes[id]; });
    if (corps.op === 'settings') c.reglages = corps.settings;
    return { status: 200, data: { ok: true } };
  };
  c.appareil = async () => {
    const x = site(c.repondre), S = x.BK.Store;
    S.boot(null); await S.connect('u1');
    x.dits = []; S.on(r => x.dits.push(r));
    return Object.assign(x, { S });
  };
  return c;
}
essai('le jour est celui de Paris, avec ou sans le fichier horaire.js de MatchUp, été comme hiver', () => {
  const { BK, ctx } = site(), U = BK.U, H = vm.runInNewContext('var window = {}; ' + sim.HORAIRE + ' window.MU_HORAIRE'), J = s => U.today(Date.parse(s));
  assert.equal(ctx.MU_HORAIRE, undefined, 'fichier absent');
  assert.deepEqual([J('2026-12-24T22:59:00Z'), J('2026-12-24T23:00:00Z'), J('2026-07-14T21:59:00Z'), J('2026-07-14T22:00:00Z')], ['2026-12-24', '2026-12-25', '2026-07-14', '2026-07-15']);
  // Tous les 37 minutes pendant un an, changements d'heure compris : le même jour des deux façons.
  for (let t = Date.parse('2026-01-01T00:00:00Z'); t < Date.parse('2027-01-01T00:00:00Z'); t += 37 * 60e3) if (U.today(t) !== H.jourParis(t)) assert.fail(new Date(t).toISOString());
});

essai('deux appareils : au retour sur la page, ce que l\'autre a ajouté, réglé, réglé autrement ou supprimé arrive sans recharger', async () => {
  const c = compteCommun(), a = await c.appareil(), b = await c.appareil(), noms = x => brut(x.S.state.bets.map(y => [y.selections[0].event, y.status])).sort();
  const un = a.S.addBet(Object.assign(pari(1), { tags: ['Ocre'], journal: { pq: 'value' } }));
  a.S.addBet(pari(2)); a.S.saveFiche({ type: 'noir', nom: 'Real Madrid', sport: 'Football' });
  await a.S.flush();
  assert.equal(await b.S.rafraichir(0), true);
  eq([noms(b), brut(b.S.state.bets.find(x => x.id === un.id).tags), b.S.fiches('noir').length, b.S.sync.status], [[['Match 1', 'pending'], ['Match 2', 'pending']], ['Ocre'], 1, 'synced']);
  // Rien de neuf (la base rend les champs dans un autre ordre) : rien n'est redessiné, chez l'un comme chez l'autre.
  const avant = [a.S.state, b.S.state]; a.dits.length = b.dits.length = 0;
  eq([await a.S.rafraichir(0), await b.S.rafraichir(0)], [false, false]);
  assert.ok(a.S.state === avant[0] && b.S.state === avant[1]);
  eq([brut(a.dits), brut(b.dits)], [[], []]);
  // Réglé, supprimé, réglages changés.
  a.S.updateBet(un.id, { status: 'void' }, { manual: true }); a.S.deleteBet(a.S.state.bets.find(x => x.id !== un.id).id); a.S.saveSettings({ unitValue: 12 });
  await a.S.flush(); await b.S.rafraichir(0);
  eq([noms(b), b.S.state.bets[0].manualLock, b.S.state.settings.unitValue], [[['Match 1', 'void']], true, 12]);
  // Lu à l'instant : pas relu. Des écritures attendent : elles partent d'abord.
  const n = c.lectures;
  eq([await b.S.rafraichir(120e3), c.lectures - n], [false, 0]);
  c.refus = 500; b.S.addBet(pari(3)); await b.S.flush();
  eq([await b.S.rafraichir(0), c.lectures - n, b.S.state.bets.length, b.S.pendingWrites()], [false, 0, 2, 1]);
  c.refus = 0; await b.S.flush();
  eq([await b.S.rafraichir(0), noms(b).length], [false, 2]);
});
essai('deux appareils : un pari réglé pendant la relecture n\'est pas effacé de l\'écran par une réponse partie avant lui', async () => {
  const c = compteCommun(), a = await c.appareil(), un = a.S.addBet(pari(1)), deux = a.S.addBet(pari(2));
  await a.S.flush();
  // La lecture part, sa réponse tarde ; entre-temps un pari est réglé, un autre supprimé, un troisième ajouté, et tout est déjà envoyé.
  const vrai = a.ctx.fetch; let lacher;
  a.ctx.fetch = async (u, i) => { const x = await vrai(u, i); if (!i || i.method === 'GET') await new Promise(ok => { lacher = ok; }); return x; };
  const p = a.S.rafraichir(0);
  while (!lacher) await attendre(1);
  a.S.updateBet(un.id, { status: 'won' }); a.S.deleteBet(deux.id); a.S.addBet(pari(3)); a.S.saveSettings({ unitValue: 7 });
  await a.S.flush();
  eq([a.S.sync.pending, Object.keys(c.lignes).length], [0, 2], 'tout est parti');
  lacher(); await p;
  eq([brut(a.S.state.bets.map(x => [x.selections[0].event, x.status])).sort(), a.S.state.settings.unitValue], [[['Match 1', 'won'], ['Match 3', 'pending']], 7]);
  // La même chose à l'ouverture du site : la première lecture tarde, le pari est ajouté sur la copie locale.
  lacher = null; const q = a.S.connect('u1');
  while (!lacher) await attendre(1);
  a.S.addBet(pari(4)); await a.S.flush(); lacher(); await q;
  eq([a.S.state.bets.length, a.S.sync.status], [3, 'synced']);
  // Les écritures d'un compte ne passent jamais dans un autre.
  a.ctx.fetch = vrai; await a.S.disconnect(); Object.keys(c.lignes).forEach(k => { delete c.lignes[k]; });
  await a.S.connect('u2');
  eq([a.S.uid, a.S.state.bets.length], ['u2', 0]);
});
essai('deux appareils : relecture ratée, l\'écran ne bouge pas ; accès fini, c\'est dit', async () => {
  const c = compteCommun(), a = await c.appareil(); a.S.addBet(pari(1)); await a.S.flush(); a.dits.length = 0;
  for (const refus of [500, 401]) { c.refus = refus; assert.equal(await a.S.rafraichir(0), false); }
  const vrai = a.ctx.fetch; a.ctx.fetch = async () => { throw new TypeError('Failed to fetch'); };
  assert.equal(await a.S.rafraichir(0), false);
  eq([a.S.mode, a.S.sync.status, a.S.aRelire(), a.S.state.bets.length, brut(a.dits)], ['cloud', 'synced', false, 1, []]);
  // Exemple ouvert, ou sans compte : rien n'est lu.
  a.ctx.fetch = vrai; c.refus = 0; const n = c.lectures;
  a.S.startDemo({ settings: {}, bets: [] }); await a.S.rafraichir(0); a.S.stopDemo();
  assert.equal(c.lectures, n);
  c.acces = false; await a.S.rafraichir(0);
  eq([a.S.mode, a.S.reason, a.S.state.bets.length, (a.S.notice || {}).type], ['device', 'free', 1, 'warn']);
});

/* ── Tournois de tennis ──────────────────────────────────────────────────── */
essai('tournois : surface, niveau et circuit lus dans le nom ; ce qui n\'est pas sûr reste vide', () => {
  const { BK } = site(), T = BK.Tournois, l = n => { const x = T.lire(n); return [x.surface, x.cat, x.circuit]; };
  assert.deepEqual(brut(l('Roland-Garros')), ['Clay', 'G', null]);
  assert.deepEqual(brut(l('Wimbledon 2026')), ['Grass', 'G', null]);
  assert.deepEqual(brut(l('ATP Rome')), ['Clay', 'M', 'ATP']);
  assert.deepEqual(brut(l('Rolex Paris Masters')), ['HardIn', 'M', 'ATP']);
  assert.deepEqual(brut(l('China Open - Beijing')), ['Hard', null, null], '500 chez les hommes, 1000 chez les femmes : pas deviné');
  assert.deepEqual(brut(l('WTA China Open')), ['Hard', 'M', 'WTA']);
  assert.deepEqual(brut(l('Mercedes Cup - Stuttgart')), [null, null, null], 'gazon chez les hommes, terre chez les femmes');
  assert.deepEqual(brut(l('ATP Stuttgart')), ['Grass', '250', 'ATP']);
  assert.deepEqual(brut(l('W35 Pune')), [null, 'I', 'ITF']);
  assert.deepEqual(brut(l('Brest Challenger')), [null, 'C', 'CH']);
  assert.deepEqual(brut(l('ATP 250 de Lyon')), [null, '250', 'ATP']);
  assert.deepEqual(brut(l('Rome')), ['Clay', 'M', null]);
  assert.deepEqual(brut(l('')), [null, null, null]);
  assert.deepEqual(brut(l('Ligue 1')), [null, null, null]);
  // Une ligne : la photo MatchUp, puis le choix de l'abonné, puis le nom du tournoi.
  const f = s => T.fiche(s);
  assert.equal(f({ mu: { surface: 'Hard', indoor: true, tournament: 'Swiss Indoors Basel', circuit: 'ATP' } }).surface, 'HardIn');
  assert.equal(f({ comp: 'Rome', surface: 'Hard' }).surface, 'Hard');
  assert.equal(f({ comp: 'Rome' }).surface, 'Clay');
});

essai('tournois : les noms officiels (sponsors) des calendriers 2026 et 2027 ; un niveau qui a changé d\'année en année reste vide', () => {
  const { BK } = site(), l = n => { const x = BK.Tournois.lire(n); return brut([x.surface, x.cat, x.circuit]); };
  const attendu = {
    'Copa Colsanitas': ['Clay', '250', 'WTA'], 'WTA ATX Open': ['Hard', '250', 'WTA'], 'Transylvania Open': ['HardIn', '250', 'WTA'], 'Korea Open': ['Hard', '250', 'WTA'], 'WTA Seoul': ['Hard', '250', 'WTA'],
    'Abierto GNP Seguros': ['Hard', '500', 'WTA'], 'Grand Prix De SAR La Princesse Lalla Meryem': ['Clay', '250', 'WTA'], 'The Memphis Classic': ['Hard', '250', 'WTA'], 'Ostrava Open': ['HardIn', '250', 'WTA'],
    'WTA Athens Open': ['Hard', '250', 'WTA'], 'SP Open': ['Hard', '250', 'WTA'], 'Porsche Tennis Grand Prix': ['Clay', '500', 'WTA'], 'Omnium Banque Nationale': ['Hard', 'M', null], 'U.S. Open': ['Hard', 'G', null],
    'Grand Prix Hassan II': ['Clay', '250', 'ATP'], "US Men's Clay Court Championship": ['Clay', '250', 'ATP'], 'EFG Swiss Open': ['Clay', '250', 'ATP'], 'Swiss Indoors': ['HardIn', '500', 'ATP'], 'Boss Open': ['Grass', '250', 'ATP'],
    'HSBC Championships': ['Grass', '500', null], 'Rothesay International': ['Grass', '250', null], 'Hellenic Championship - Athens': ['HardIn', '250', 'ATP'], 'Grand Prix Auvergne-Rhône-Alpes': ['HardIn', '250', 'ATP'],
    // Tokyo chez les hommes, Osaka chez les femmes.
    'ATP Japan Open': ['Hard', '500', 'ATP'], 'WTA Japan Open': ['Hard', '250', 'WTA'], 'Japan Open': ['Hard', null, null], 'Rakuten Japan Open': ['Hard', '500', null],
    // 250 puis 125 ; et un tournoi féminin dans une ville qui n'a ici que des hommes.
    'Jiangxi Open': ['Hard', null, 'WTA'], "Mallorca Women's Championships": [null, null, 'WTA'],
    // Une ville américaine n'est pas un tournoi : Memphis joue aussi au basket.
    'Memphis Grizzlies': [null, null, null], 'Ostrava': [null, null, null]
  };
  Object.keys(attendu).forEach(n => assert.deepEqual(l(n), attendu[n], n));
  // Pari relié : la carte dit « WTA », le nom dit le niveau.
  assert.equal(BK.Tournois.fiche({ mu: { circuit: 'WTA', tier: 'WTA', surface: 'Clay' }, comp: 'Copa Colsanitas' }).cat, '250');
});

/* ── Statistiques nouvelles ──────────────────────────────────────────────── */
essai('découpages : surface, niveau, favori ou outsider, étiquettes, journal, value annoncée', () => {
  const { BK } = site(), S = BK.Store, ST = BK.Stats;
  S.boot(null);
  S.addBet(tennis('coupe0001', 'A', 'B', 1.6, 'won', '2026-12-01', { tags: ['Ocre', 'Value'], journal: { pq: 'analyse', prep: 'prepare', base: ['forme', 'h2h'] }, estimatedProb: 70 }));
  S.addBet(tennis('coupe0002', 'A', 'B', 2.4, 'lost', '2026-12-02', { tags: ['Ocre'], journal: { pq: 'intuition', prep: 'moment' }, estimatedProb: 40 }));
  S.addBet({ id: 'coupe0003', betDate: '2026-12-03', stake: 10, status: 'won', selections: [{ sport: 'Football', comp: 'Ligue 1', event: 'Paris SG - Lyon', mk: { type: 'total', ou: 'over', line: 2.5 }, odds: 1.9 }] });
  const d = k => ST.split(S.state, k).map(r => [r.key, r.n]);
  assert.deepEqual(brut(d('surface')), [['Terre battue', 2]], 'le foot n\'a pas de surface');
  assert.deepEqual(brut(d('cat')), [['Masters / WTA 1000', 2]]);
  assert.deepEqual(brut(d('favori')), [['Favoris (cote sous 2,00)', 1], ['Outsiders (2,00 et plus)', 1]], 'un total de buts n\'est ni l\'un ni l\'autre');
  assert.deepEqual(brut(d('tag')).sort(), [['Ocre', 2], [ST.SANS_TAG, 1], ['Value', 1]].sort());
  assert.deepEqual(brut(d('pq')), [['Analyse', 1], ['Intuition', 1]]);
  assert.deepEqual(brut(d('base')).sort(), [['Face-à-face', 1], ['Forme', 1]]);
  assert.deepEqual(brut(d('edge')), [['Value nette (5 % et plus)', 1], ['Sans value', 1]]);
  assert.equal(rond(ST.edgeDe({ estimatedProb: 0.5, totalOdds: 2.2 })), 0.1, 'une proba notée 0,5 ou 50 : la même chose');
});

essai('tri par période, sport, stratégie et compétition ; courbe sur 7 jours, 30 jours…', () => {
  const { BK } = site(), S = BK.Store, ST = BK.Stats, J = BK.U.today(), avant = n => BK.U.addDays(J, -n);
  S.boot(null);
  S.saveSettings({ initialBankroll: 100 });
  S.addBet(tennis('per000001', 'A', 'B', 2, 'won', avant(40), { tags: ['Ocre'] }));
  S.addBet(tennis('per000002', 'A', 'B', 2, 'lost', avant(10)));
  S.addBet(tennis('per000003', 'A', 'B', 3, 'won', avant(2), { tags: ['Ocre'] }));
  const n = f => ST.filtrer(S.state, f).bets.map(b => b.id.slice(-1)).sort().join('');
  assert.equal(n({}), '123');
  assert.equal(n({ periode: 'j7' }), '3');
  assert.equal(n({ periode: 'j30' }), '23');
  assert.equal(n({ periode: 'du:' + avant(41) + ':' + avant(10) }), '12');
  assert.equal(n({ periode: 'du::' + avant(39) }), '1', 'une seule borne suffit');
  assert.equal(n({ tag: 'ocre' }), '13');
  assert.equal(n({ tag: ST.SANS_TAG }), '2');
  assert.equal(n({ sport: 'Football' }), '');
  assert.equal(n({ comp: 'Rome', periode: 'j7' }), '3');
  assert.deepEqual(brut(ST.bornes('m:2026-02')), { de: '2026-02-01', a: '2026-02-31' });
  assert.deepEqual(brut(ST.bornes('j7', '2026-12-22')), { de: '2026-12-16', a: null }, 'sept jours, aujourd\'hui compris');
  const c = ST.curve(S.state), k = x => { const r = ST.courbeDepuis(c, x); return [r.n, r.gain, r.pts.map(p => p.value)]; };
  assert.deepEqual(brut(k(0)), [3, 20, [100, 110, 100, 120]]);
  assert.deepEqual(brut(k(7)), [1, 20, [100, 120]], 'la bankroll juste avant, puis les sept jours');
  assert.deepEqual(brut(k(1)), [0, 0, [120]]);
  assert.deepEqual(brut(ST.maxRise(c)), { value: 20, pct: 20 });
});

essai('ta proba face à la réalité : par tranche annoncée, paris gagnés ou perdus seulement', () => {
  const { BK } = site(), S = BK.Store;
  S.boot(null);
  [[55, 'won'], [52, 'lost'], [0.58, 'won'], [75, 'lost'], [60, 'void'], [null, 'won'], [30, 'pending']].forEach((x, i) =>
    S.addBet(tennis('calib000' + i, 'A', 'B', 2, x[1], '2026-12-0' + (i + 1), { estimatedProb: x[0] })));
  const c = BK.Stats.calibration(S.state);
  assert.deepEqual(brut([c.n, c.annonce, c.reel]), [4, 60, 50]);
  assert.deepEqual(brut(c.rows.map(r => [r.k, r.n, rond(r.annonce), rond(r.reel)])), [['50 à 60 %', 3, 55, 66.67], ['70 % et plus', 1, 75, 0]]);
});

/* ── Black list, stratégies, discipline ──────────────────────────────────── */
essai('black list : le bon nom et lui seul, une cote minimale, et les paris pris malgré la liste', () => {
  const { BK } = site(), S = BK.Store, R = BK.Regles;
  S.boot(null);
  S.saveFiche({ type: 'noir', nom: 'Zverev', sport: 'Tennis', min: 1.8, date: '2026-12-10' });
  S.saveFiche({ type: 'noir', nom: 'PSG', sport: 'Football', date: '2026-12-10' });
  const de = (sel, o) => { const x = R.noirDe(sel, o || {}); return x && [x.f.nom, x.ok]; };
  const joue = (qui, cote, contre) => ({ sport: 'Tennis', event: qui + ' - ' + (contre || 'Musetti'), mk: { type: 'winner', side: 'A' }, odds: cote });
  assert.deepEqual(brut(de(joue('Alexander Zverev', 1.5))), ['Zverev', false]);
  assert.deepEqual(brut(de(joue('Zverev A.', 1.9))), ['Zverev', true], 'la cote atteint le minimum');
  assert.equal(de(joue('Musetti', 1.5, 'Alexander Zverev')), null, 'jouer CONTRE lui est permis');
  assert.equal(de({ sport: 'Football', event: 'Zverev FC - Lyon', mk: { type: 'res', side: 'A' }, odds: 2 }), null, 'autre sport');
  assert.deepEqual(brut(de({ sport: 'Football', event: 'Paris Saint-Germain - Lyon', mk: { type: 'res', side: 'A' }, odds: 1.4 })), ['PSG', false], 'surnom d\'une équipe');
  assert.equal(de({ sport: 'Football', event: 'Paris FC - Lyon', mk: { type: 'res', side: 'A' }, odds: 1.4 }), null);
  assert.equal(de({ sport: 'Football', event: 'Paris Saint-Germain - Lyon', mk: { type: 'total', ou: 'over', line: 2.5 }, odds: 1.7 }), null, 'un total ne joue aucun camp');
  // Tapé en minuscules : écrit proprement, ou comme dans les paris déjà pris.
  assert.deepEqual(['zverev', 'real madrid', 'om', 'jean-luc d\'arc', 'de Minaur'].map(R.nomPropre), ['Zverev', 'Real Madrid', 'OM', 'Jean-Luc D\'Arc', 'de Minaur']);
  // Prénoms : l'initiale doit être la bonne.
  assert.equal(R.memeNom('Mischa Zverev', 'Alexander Zverev', 'Tennis'), false);
  assert.equal(R.memeNom('A. Zverev', 'Alexander Zverev', 'Tennis'), true);
  // Pris après l'ajout à la liste (jour du pari), sous la cote mini ; les paris d'avant ne comptent pas, même rentrés plus tard.
  S.addBet(tennis('noir00001', 'Alexander Zverev', 'Ruud', 1.5, 'lost', '2026-12-05'));
  S.addBet(tennis('noir00002', 'Alexander Zverev', 'Ruud', 1.5, 'lost', '2026-12-12'));
  S.addBet(tennis('noir00003', 'Alexander Zverev', 'Ruud', 1.9, 'won', '2026-12-13'));
  const b = R.bilanNoir(S.fiches('noir').find(f => f.nom === 'Zverev'), S.state);
  assert.deepEqual(brut([b.g.n, rond(b.g.profit), b.malgre.n, rond(b.malgre.profit)]), [3, -11, 1, -10]);
});

essai('alertes à la saisie : black list, règles d\'une stratégie, part de bankroll en jeu, paris du jour', () => {
  const { BK } = site(), S = BK.Store, R = BK.Regles, J = BK.U.today();
  BK.UI = { ico: () => '' };
  S.boot(null);
  S.saveSettings({ initialBankroll: 1000, unitValue: 10, maxExposurePct: 10, maxBetsDay: 2 });
  S.saveFiche({ type: 'noir', nom: 'Zverev', sport: 'Tennis', min: 1.8, note: 'Je le <b>surcote</b>' });
  S.saveFiche({ type: 'strat', nom: 'Terre battue', sport: 'Tennis', surface: 'Clay', min: 1.5, max: 2.5, mise: 1, simple: true, avant: true });
  const txt = d => R.alertes(Object.assign({ bankroll: 1000, attente: 0, tags: [], stake: 10, betDate: J }, d)).replace(/<[^>]*>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  const sel = o => [Object.assign({ sport: 'Tennis', comp: 'Rome', event: 'Zverev - Musetti', mk: { type: 'winner', side: 'A' }, odds: 1.6 }, o)];
  assert.match(txt({ selections: sel() }), /^Zverev est sur ta black list sous 1,80 \(ici 1,60\)\./);
  assert.ok(R.alertes({ selections: sel(), tags: [] }).includes('&lt;b&gt;surcote'), 'une note n\'est jamais du code');
  assert.match(txt({ selections: sel({ odds: 1.85 }) }), /mais la cote atteint ton minimum de 1,80/);
  assert.equal(txt({ selections: sel({ mk: { type: 'winner', side: 'B' } }) }), '');
  const bon = sel({ mk: { type: 'winner', side: 'B' }, odds: 2 });
  assert.equal(txt({ selections: bon, tags: ['terre battue'], totalOdds: 2 }), '', 'dans les règles : silence');
  assert.match(txt({ selections: sel({ mk: { type: 'winner', side: 'B' }, comp: 'Wimbledon' }), tags: ['Terre battue'], totalOdds: 3, stake: 25, isLive: true }),
    /^⚠️ Hors de « Terre battue » : gazon au lieu de terre battue, cote 3,00 au-dessus de ton maximum de 2,50, mise de 2,5 u au lieu de 1 u au plus, pari en live\.$/);
  assert.match(txt({ selections: bon, stake: 30, attente: 80 }), /11 % de ta bankroll serait en jeu en même temps \(ta limite : 10 %\)/);
  // Deux paris pris aujourd'hui : le troisième est signalé ; rentrer un vieux pari, non.
  S.addBet(tennis('jour00001', 'A', 'B', 2, 'pending', J)); S.addBet(tennis('jour00002', 'A', 'B', 2, 'pending', J));
  S.addBet(tennis('jour00003', 'A', 'B', 2, 'won', '2026-01-05'));
  assert.match(txt({ selections: bon }), /Ce serait ton 3ᵉ pari du jour\. Ta limite : 2 paris\./);
  assert.equal(txt({ selections: bon, betDate: '2026-01-06' }), '');
  assert.equal(txt({ selections: bon, id: 'jour00001' }), '', 'corriger un pari ne déclenche rien');
});

essai('stratégie : résultats dans et hors des règles ; indice de discipline expliqué ligne par ligne, rien sous 15 paris', () => {
  const { BK } = site(), S = BK.Store, R = BK.Regles;
  S.boot(null);
  S.saveSettings({ initialBankroll: 1000, unitValue: 10, maxStakePct: 5 });
  S.saveFiche({ type: 'strat', nom: 'Ocre', sport: 'Tennis', max: 2.2, mise: 1, simple: true });
  const J = n => BK.U.addDays('2026-10-01', n);
  for (let i = 0; i < 14; i++) S.addBet(tennis('indice' + (1000 + i), 'A', 'B', i === 3 ? 3 : 2, i % 2 ? 'won' : 'lost', J(i), { tags: ['Ocre'], journal: { prep: i < 10 ? 'prepare' : 'moment', recul: i === 5 ? 'emotion' : 'oui' } }));
  assert.equal(R.indice(S.state), null, '14 paris : pas encore');
  S.addBet(tennis('indice2000', 'A', 'B', 2, 'lost', J(20), { stake: 40, tags: ['Ocre'] }));
  const b = R.bilanTag('ocre', S.state);
  assert.deepEqual(brut([b.n, b.dedans.n, b.dehors.n, rond(b.dehors.profit)]), [15, 13, 2, -20], 'une cote trop haute (+20), une mise trop forte (−40)');
  const x = R.indice(S.state), l = k => x.lignes.find(y => y.k === k);
  assert.equal(x.n, 15);
  assert.deepEqual(brut([l('mises').note, l('prep').note, l('strat').note, l('recul').note, l('limite').note]), [73, 71, 87, 82, 100]);
  assert.equal(l('noir'), undefined, 'pas de liste : pas de ligne');
  assert.match(l('mises').dit.replace(/\u00a0/g, ' '), /^1 mise à plus de 3 fois ta mise habituelle/);
  const p = x.lignes.reduce((a, y) => a + y.poids, 0);
  assert.equal(x.note, Math.round(x.lignes.reduce((a, y) => a + y.note * y.poids, 0) / p), 'la note est la moyenne pondérée des lignes montrées');
  assert.deepEqual([R.verdict(90), R.verdict(72), R.verdict(50), R.verdict(20)], ['Carré', 'Solide', 'À surveiller', 'Ça dérape']);
});

essai('journal : une réponse touchée s\'ajoute, touchée une deuxième fois s\'enlève', () => {
  const { BK } = site(), R = BK.Regles;
  let j = R.repondre(null, 'pq', 'analyse');
  j = R.repondre(j, 'base', 'forme'); j = R.repondre(j, 'base', 'h2h');
  assert.deepEqual(brut(j), { pq: 'analyse', base: ['forme', 'h2h'] });
  j = R.repondre(j, 'base', 'forme'); j = R.repondre(j, 'pq', 'intuition');
  assert.deepEqual(brut(j), { pq: 'intuition', base: ['h2h'] });
  assert.equal(R.repondre(R.repondre(j, 'base', 'h2h'), 'pq', 'intuition'), null, 'vide : plus de journal');
});

/* ── « Sur quoi tu t'appuies » : autre, en deux mots ─────────────────────── */
essai('journal : « Autre » se précise en deux mots, fait son propre groupe, et part avec sa case', () => {
  const { BK } = site(), S = BK.Store, R = BK.Regles;
  S.boot(null);
  const lu = j => brut(S.normalizeBet(tennis('autre0001', 'A', 'B', 2, 'won', '2026-12-01', { journal: j })).journal);
  assert.deepEqual(lu({ base: ['style', 'autre'], autre: '  météo   du jour ' }), { base: ['style', 'autre'], autre: 'météo du jour' });
  assert.deepEqual(lu({ base: ['forme'], autre: 'météo' }), { base: ['forme'] }, 'le mot sans sa case : oublié');
  assert.equal(lu({ base: ['autre'], autre: 'x'.repeat(60) }).autre.length, 40);
  assert.deepEqual(brut(R.repondre({ base: ['forme', 'autre'], autre: 'météo' }, 'base', 'autre')), { base: ['forme'] }, 'décoché : le mot part avec');
  S.addBet(tennis('autre0002', 'A', 'B', 2, 'won', '2026-12-01', { journal: { base: ['autre'], autre: 'météo' } }));
  S.addBet(tennis('autre0003', 'A', 'B', 2, 'lost', '2026-12-02', { journal: { base: ['autre', 'style'] } }));
  assert.deepEqual(brut(BK.Stats.split(S.state, 'base').map(r => r.key + ' ' + r.n)).sort(), ['Autre 1', 'Météo 1', 'Style de jeu 1']);
  // Le champ n'apparaît qu'une fois « Autre » choisi, avec les mots déjà écrits en suggestion ; un mot n'est jamais du code.
  BK.UI = { ico: () => '' };
  assert.ok(!R.champJournal({ base: ['forme'] }).includes('jautre'));
  const h = R.champJournal({ base: ['autre'], autre: '"><b>' });
  assert.ok(h.includes('data-z="jautre"') && h.includes('<option value="météo">') && !h.includes('<b>'));
});

/* ── Le style de jeu des joueurs (js/styles.js) ──────────────────────────── */
essai('styles : ceux de MatchUp ramenés aux onze d\'ici, un mot inconnu reste inconnu', () => {
  const { BK } = site(), W = BK.Styles;
  const vus = {
    service: ['Big Server', 'Big Server + Baseliner', 'Serveuse-Puncheuse', 'Solide Offensif Serveur'], volee: ['Serve and volleyeur'],
    puissance: ['Attaquant de Fond (Power)', 'Attaquante de Fond (Plat)'], lift: ['Attaquant de Fond (Lift)', 'Attaquante de Fond (Lift)'],
    contre: ['Counter Puncher Offensif', 'Contre-Attaquante'], retour: ['Solide Offensif Retourneur', 'Retourneuse-Pressing'],
    defense: ['Solide Défensif', 'Murailleuse Défensive'], solide: ['Solide Offensif', 'Solide Offensif Core', 'Solide Polyvalente'],
    complet: ['All-Court Élite', 'Polyvalente Élite'], terrien: ['Pur Terrien', 'Terrien Offensif', 'Terrienne (Pur Terrien)'],
    irregulier: ['Attaquant Irrégulier', 'Attaquante Irrégulière']
  };
  assert.deepEqual(Object.keys(vus).sort(), brut(Object.keys(BK.U.STYLES)).sort(), 'chaque style a son équivalent');
  for (const k in vus) for (const m of vus[k]) assert.equal(W.famille(m), k, m);
  assert.deepEqual([W.famille('Gaucher'), W.famille(''), W.famille(null), W.famille('constructor')], [null, null, null, null]);
  assert.deepEqual([W.nom('contre'), W.nom('constructor'), W.est('Contre-attaque'), W.est('Style inconnu')], ['Contre-attaque', '', true, false]);
});

essai('styles : dit une fois par joueur, il vaut pour tous ses paris, d\'avant et d\'après, quelle que soit l\'écriture du nom', () => {
  const { BK } = site(), S = BK.Store, W = BK.Styles;
  S.boot(null);
  const mise = (id, a, b, o) => S.addBet(tennis(id, a, b, 2, 'won', '2026-12-01', o));
  mise('style0001', 'Jannik Sinner', 'Carlos Alcaraz'); mise('style0002', 'J. Sinner', 'Casper Ruud'); mise('style0003', 'Alexander Zverev', 'Sinner Jannik');
  const lus = i => brut(W.ligne(S.state.bets.find(b => b.id === i).selections[0]));
  assert.deepEqual(lus('style0001'), [null, null], 'rien de dit : rien de deviné');
  W.noter([{ nom: 'Sinner', style: 'puissance' }, { nom: 'Ruud', style: 'terrien' }]);
  assert.deepEqual([lus('style0001'), lus('style0002'), lus('style0003')], [['puissance', null], ['puissance', 'terrien'], [null, 'puissance']]);
  mise('style0004', 'Sinner', 'Mensik');
  assert.deepEqual(lus('style0004'), ['puissance', null], 'un pari pris après aussi');
  // Une fiche par joueur : corrigée, pas doublée ; effacée, le joueur redevient sans style ; la même réponse n\'écrit rien.
  W.noter([{ nom: 'Jannik Sinner', style: 'complet' }]); W.noter([{ nom: 'J. Sinner', style: 'complet' }]);
  assert.deepEqual(brut(S.fiches('joueur').map(f => f.nom + ' ' + f.style)).sort(), ['Ruud terrien', 'Sinner complet']);
  W.noter([{ nom: 'Sinner', style: null }]);
  assert.deepEqual([lus('style0001')[0], S.fiches('joueur').length], [null, 2]);
  W.noter([{ nom: 'Inconnu', style: null }, { nom: 'A. Dupont / B. Durand', style: 'volee' }, { nom: 'Mensik', style: 'magie' }]);
  assert.equal(S.fiches('joueur').length, 2, 'ni fiche vide, ni double, ni style inventé');
  // Deux joueurs du même nom de famille : un nom seul ne va à aucun des deux.
  mise('style0005', 'Mischa Zverev', 'Casper Ruud');
  W.noter([{ nom: 'Alexander Zverev', style: 'solide' }]);
  assert.deepEqual([W.du('Mischa Zverev'), W.du('Zverev'), brut(W.du('A. Zverev'))], [null, null, { k: 'solide', toi: true }]);
  // Ce n\'est pas de l\'argent : ni dépôt ni retrait.
  assert.equal(BK.Stats.currentBankroll(S.state), BK.Stats.currentBankroll(Object.assign({}, S.state, { mvts: [] })));
});

essai('styles : les lignes du ticket. Un nom part sur la fiche du joueur, un adversaire sans nom reste sur la ligne', () => {
  const { BK } = site(), S = BK.Store, W = BK.Styles;
  S.boot(null);
  const sels = [
    { sport: 'Tennis', event: 'Sinner - Mensik', mk: { type: 'winner', side: 'A' }, styles: ['puissance', 'service'] },
    { sport: 'Tennis', event: 'Rublev', mk: { type: 'winner', side: 'A' }, styles: ['irregulier', 'contre'] },
    { sport: 'Football', event: 'Lyon - Lens', styles: ['service', null] }
  ];
  const l = W.prendre(sels);
  assert.deepEqual(brut(l), [{ nom: 'Sinner', style: 'puissance' }, { nom: 'Mensik', style: 'service' }, { nom: 'Rublev', style: 'irregulier' }]);
  assert.deepEqual(brut(sels.map(s => s.styles || null)), [null, [null, 'contre'], null]);
  S.addBet({ selections: [Object.assign({ odds: 1.8 }, sels[1])], stake: 10, bookmaker: 'Winamax', status: 'won' });
  W.noter(l);
  const s = S.state.bets[0].selections[0];
  assert.deepEqual([brut(s.styles), brut(W.ligne(s))], [[null, 'contre'], ['irregulier', 'contre']]);
  const lu = o => S.normalizeBet({ selections: [Object.assign({ sport: 'Tennis', event: 'A - B', odds: 2 }, o)] }).selections[0].styles;
  assert.deepEqual([brut(lu({ styles: ['volee', 'magie'] })), lu({ styles: ['x', null] }), lu({ styles: 'volee' }), lu({ sport: 'Football', styles: ['volee', null] })], [['volee', null], undefined, undefined, undefined]);
});

essai('découpages : style adverse et style joué ; rien de MatchUp dans ceux qui sortent du site', () => {
  const { BK } = site(), S = BK.Store, ST = BK.Stats, W = BK.Styles;
  S.boot(null);
  const cle = (o, d) => brut(ST.cles(S.normalizeBet(tennis('coupe' + Math.random().toString(36).slice(2, 8), 'Sinner', 'Mensik', 2, 'won', '2026-12-01', o)), d));
  W.noter([{ nom: 'Mensik', style: 'service' }]);
  const sel = o => ({ selections: [Object.assign({ sport: 'Tennis', event: 'Sinner - Mensik', odds: 2, mk: { type: 'winner', side: 'A' } }, o)] });
  assert.deepEqual([cle(sel(), 'styleAdv'), cle(sel(), 'styleJoue')], [['Gros service'], ['Style inconnu']]);
  assert.deepEqual([cle(sel({ mk: { type: 'winner', side: 'B' } }), 'styleAdv'), cle(sel({ mk: { type: 'winner', side: 'B' } }), 'styleJoue')], [['Style inconnu'], ['Gros service']]);
  assert.deepEqual(cle(sel({ mk: { type: 'totalGames', side: 'O', line: 22.5 } }), 'styleAdv'), ['Marché sans côté (totaux…)'], 'un total de jeux n\'a pas d\'adversaire');
  const foot = { selections: [{ sport: 'Football', event: 'Lyon - Lens', odds: 2, mk: { type: 'res', side: 'A' } }] }, combi = { selections: [sel().selections[0], sel().selections[0]] };
  assert.ok(![cle(foot, 'styleAdv')[0], cle(combi, 'styleAdv')[0]].some(k => k && k !== '—'), 'tennis, en simple');
  // Un pari relié à MatchUp : son style sert à l\'écran, pas au PDF ni à la carte ; ce que tu as noté passe devant.
  const mu = sel({ mu: { id: 'x', src: 'atp', full: true, pa: 'Jannik Sinner', pb: 'Jakub Mensik', arch: ['Attaquant de Fond (Power)', 'Solide Défensif'] } });
  assert.deepEqual([cle(mu, 'styleJoue'), cle(mu, 'ditJoue'), cle(mu, 'styleAdv'), cle(mu, 'ditAdv')], [['Grosse frappe'], ['Style inconnu'], ['Gros service'], ['Gros service']]);
  // Un style vu par MatchUp sur un pari sert aux autres paris du joueur avec MatchUp Premium, et là seulement.
  S.addBet(Object.assign(tennis('coupe90001', 'x', 'y', 2, 'won', '2026-12-01'), mu));
  assert.equal(W.du('Jannik Sinner'), null);
  BK.Caps = { premium: true, mu: true };
  assert.deepEqual(brut(W.du('J. Sinner')), { k: 'puissance', toi: false });
});

/* ── Calculateur ─────────────────────────────────────────────────────────── */
essai('calculateur : value, Kelly, cotes sans marge, mise répartie au centime, conversions de cotes', () => {
  const { BK } = site(), O = BK.Outils;
  assert.equal(rond(O.edge(0.53, 2.1), 3), 0.113);
  assert.equal(rond(O.kelly(0.55, 2), 4), 0.1);
  assert.equal(rond(O.kelly(0.55, 2, 0.25), 4), 0.025);
  assert.deepEqual([O.kelly(0.4, 2), O.kelly(0, 2), O.kelly(1, 2), O.kelly(0.5, 1)], [0, 0, 0, 0], 'pas de value, ou des chiffres impossibles : pas de mise');
  const m = O.sansMarge([1.9, 1.9]);
  assert.deepEqual(brut([rond(m.marge, 4), m.probas]), [0.0526, [0.5, 0.5]]);
  assert.equal(O.sansMarge([1.9]), null);
  const r = O.repartir(10, [3, 4, 6]);
  assert.equal(rond(r.mises.reduce((a, x) => a + x, 0)), 10, 'pas un centime de perdu');
  assert.deepEqual(brut([r.mises, rond(r.retour), rond(r.gain)]), [[4.45, 3.33, 2.22], 13.33, 3.33]);
  assert.equal(O.repartir(10, [3, 1]), null);
  assert.deepEqual([O.fraction(2.5), O.fraction(1.8), O.fraction(1.01), O.americaine(2.5), O.americaine(1.5)], ['3/2', '4/5', '1/100', '+150', '−200']);
  assert.deepEqual([O.lireCote('3/2', 'frac'), O.lireCote('+150', 'us'), O.lireCote('-200', 'us'), O.lireCote('40', 'pct'), O.lireCote('2,5')], [2.5, 2.5, 1.5, 2.5, 2.5]);
  assert.deepEqual([O.lireCote('abc'), O.lireCote('3/0', 'frac'), O.lireCote('+50', 'us'), O.lireCote('100', 'pct'), O.lireCote('1')], [null, null, null, null, null]);
});

/* ── Mon profil de parieur ───────────────────────────────────────────────── */
essai('profil : rien sous 15 paris réglés ; le type suit la façon de jouer ; un point fort dit s\'il est confirmé', () => {
  const profil = f => {
    const { BK } = site(), S = BK.Store;
    S.boot(null);
    S.saveSettings({ initialBankroll: 1000 });
    S.importData({ bets: f(n => BK.U.addDays('2026-06-01', n)) });
    return { BK, x: BK.Profil.lire(S.state, false), S };
  };
  const serie = (n, o) => jour => Array.from({ length: n }, (_, i) => { const x = o(i); return tennis('profil' + (1000 + i), x.qui || 'Alcaraz', 'Ruud', x.cote || 1.9, x.st || (i % 2 ? 'won' : 'lost'), jour(i), Object.assign({ stake: 10, stakePercent: 1 }, x.b)); });
  assert.equal(profil(serie(14, () => ({}))).x.assez, false);
  const type = f => profil(serie(20, f)).x.type.k;
  assert.equal(type(() => ({})), 'specialiste', 'toujours le même sport');
  assert.equal(type(() => ({ b: { stakePercent: 6 } })), 'fonceur');
  assert.equal(type(() => ({ b: { isLive: true } })), 'reactif');
  assert.equal(type(() => ({ cote: 3.2 })), 'chasseur');
  assert.equal(type(() => ({ cote: 1.35 })), 'prudent');
  // Alcaraz gagne presque toujours, Sinner presque jamais : les deux ressortent, dans le bon sens.
  const { BK, x, S } = profil(serie(60, i => ({ qui: i % 2 ? 'Alcaraz' : 'Sinner', st: (i % 2 ? i % 10 !== 1 : i % 10 === 0) ? 'won' : 'lost' })));
  assert.deepEqual(brut([x.forts[0].nom, x.forts[0].sur, x.forts[0].yield > 0, x.faibles[0].nom, x.faibles[0].sur, x.faibles[0].yield < 0]), ['Alcaraz', true, true, 'Sinner', true, true]);
  // La force d'un point fort a toujours le signe de son yield, même quand les mises diffèrent.
  BK.Profil.groupes(S.state, false).forEach(g => assert.ok(Math.abs(g.yield) < 1e-9 || Math.sign(g.t) === Math.sign(g.yield), g.nom));
  const mixte = profil(serie(30, i => ({ st: i % 3 ? 'lost' : 'won', cote: i % 2 ? 1.6 : 2.4, b: { stake: i % 3 ? 5 : 40 } })));
  mixte.BK.Profil.groupes(mixte.S.state, false).forEach(g => assert.ok(Math.sign(g.t) === Math.sign(g.yield), g.nom + ' ' + g.t + ' ' + g.yield));
  // Cinq sur cinq et zéro sur cinq (toujours le même résultat) : les deux ressortent, mais « à confirmer ».
  const net = profil(serie(20, i => ({ qui: ['Alcaraz', 'Sinner', 'Fils', 'Humbert'][i % 4], st: i % 4 === 0 || i % 4 === 2 && i % 8 < 4 ? 'won' : i % 4 === 3 && i % 8 < 4 ? 'won' : 'lost', cote: 2 })));
  const g5 = net.BK.Profil.groupes(net.S.state, false, { point: 5, nom: 5 }).filter(g => g.dim === 'camp');
  assert.deepEqual(brut(['Alcaraz', 'Sinner'].map(n => { const g = g5.find(x => x.nom === n); return [g.n, g.yield, g.t > 1, g.t < -1, g.sur]; })), [[5, 100, true, false, false], [5, -100, false, true, false]]);
  // Un groupe qui réunit tous les paris n'apprend rien.
  assert.ok(!BK.Profil.groupes(S.state, false).some(g => g.dim === 'sport' || g.dim === 'surface'));
});

/* ── Rapport du mois et bilan en PDF ─────────────────────────────────────── */
/** Un état de compte : 20 paris en mai, 30 en juin (Sinner perd presque toujours, Alcaraz gagne presque toujours), un dépôt et un retrait. */
function deuxMois() {
  const { BK } = site(), S = BK.Store;
  S.boot(null);
  S.saveSettings({ initialBankroll: 1000, unitValue: 10, defaultBankroll: 'perso' });
  const mai = Array.from({ length: 20 }, (_, i) => tennis('mai' + (1000 + i), 'Ruud', 'Fils', 2, i % 2 ? 'won' : 'lost', '2026-05-' + ('0' + (i + 1)).slice(-2), { stake: 10 }));
  const juin = Array.from({ length: 30 }, (_, i) => tennis('juin' + (1000 + i), i % 2 ? 'Alcaraz' : 'Sinner', 'Ruud', 2, (i % 2 ? i % 10 !== 1 : i % 10 === 0) ? 'won' : 'lost', '2026-06-' + ('0' + (i + 1)).slice(-2), { stake: i === 7 ? 20 : 10 }));
  S.importData({ bets: mai.concat(juin) });
  S.addMvt({ type: 'depot', montant: 200, date: '2026-05-10', book: 'Betclic' });
  S.addMvt({ type: 'retrait', montant: 50, date: '2026-06-15', book: 'Betclic' });
  BK.UI = { title: b => b.selections[0].pick };
  return { BK, S, R: BK.Rapport };
}
essai('rapport : chaque mois ses chiffres, face au mois d\'avant ; bankroll du début à la fin, apports à part', () => {
  const { S, R } = deuxMois(), e = S.vue();
  assert.deepEqual(brut(R.periodes(e).map(x => [x.p, x.n])), [['m:2026-06', 30], ['m:2026-05', 20], ['an:2026', 50], ['', 50]]);
  assert.equal(R.defaut(e), 'm:2026-06');
  assert.deepEqual([R.nomDe('m:2026-08'), R.nomDe('an:2025'), R.nomDe('')], ['août 2026', 'année 2025', 'depuis le début']);
  assert.deepEqual([R.avant('m:2026-01'), R.avant('m:2026-10'), R.avant('an:2026'), R.avant('')], ['m:2025-12', 'm:2026-09', 'an:2025', null]);
  // Mai : 10 gagnés, 10 perdus à 2,00. Juin : Alcaraz 12 sur 15, Sinner 3 sur 15 ; le pari n° 7 (Alcaraz, gagné) à 20 €.
  const m = R.lire(e, 'm:2026-05', false), j = R.lire(e, 'm:2026-06', false), t = R.lire(e, '', false);
  assert.deepEqual([m.n, rond(m.g.profit), m.avant, m.ecart, j.n, rond(j.g.profit), rond(j.g.staked)], [20, 0, null, null, 30, 10, 310]);
  assert.deepEqual([j.avant.n, rond(j.avant.yield), rond(j.ecart, 2)], [20, 0, rond(10 / 310 * 100, 2)]);
  assert.deepEqual(brut([m.bk.debut, m.bk.apports, rond(m.bk.fin)]), [1000, 200, 1200]);
  assert.deepEqual(brut([j.bk.debut, j.bk.apports, rond(j.bk.fin)]), [1200, -50, 1160]);
  assert.deepEqual(brut([t.bk.debut, t.bk.apports, rond(t.bk.fin)]), [1000, 150, 1160], 'le tout retombe sur la bankroll affichée');
  assert.equal(rond(t.bk.fin), rond(S.vue() && 1160));
  assert.equal(j.courbe.length, 31, 'le départ, puis un point par jour joué');
  assert.equal(rond(j.courbe[30].v), rond(j.g.profit));
  assert.deepEqual([m.de, m.a, j.de, j.a], ['2026-05-01', '2026-05-31', '2026-06-01', '2026-06-30'], 'le dernier jour du mois, pas le 31 partout');
  // Les noms : le plus joué, celui qui rapporte, celui qui coûte ; un nom joué une fois n'y entre pas.
  assert.deepEqual([j.gagne.nom, j.perd.nom, j.marche[0].nom, j.coute[0].nom], ['Alcaraz', 'Sinner', 'Alcaraz', 'Sinner']);
  // Les conseils : ce nom à laisser de côté (de quoi le mettre en black list), et le poids du hasard en dernier.
  const c = j.conseils.find(x => x.nom);
  assert.deepEqual([c.nom, c.sport, /malchance/.test(c.d)], ['Sinner', 'Tennis', true]);
  assert.match(j.conseils[j.conseils.length - 1].d, /^Avec 30 paris à ces cotes, le hasard seul explique jusqu'à ± \d+ points de yield\./);
  assert.ok(j.conseils.length <= 6);
});
essai('rapport : rien d\'inventé sous 5 paris, sur des freebets seuls ou sans pari ; un combiné ne compte pour aucun nom', () => {
  const { BK } = site(), S = BK.Store, R = BK.Rapport;
  S.boot(null);
  assert.deepEqual([R.periodes(S.vue()).length, R.defaut(S.vue()), R.lire(S.vue(), 'm:2026-06', false).n], [0, '', 0]);
  S.importData({ bets: Array.from({ length: 4 }, (_, i) => tennis('peu' + (1000 + i), 'Ruud', 'Fils', 2, 'won', '2026-06-0' + (i + 1), { stake: 10 })) });
  const x = R.lire(S.vue(), 'm:2026-06', false);
  assert.deepEqual([x.assez, x.ecart, x.marche.length, x.coute.length, x.marge, x.indice], [false, null, 0, 0, null, null]);
  S.importData({ bets: Array.from({ length: 6 }, (_, i) => tennis('free' + (1000 + i), 'Fils', 'Ruud', 2, i % 2 ? 'won' : 'lost', '2026-07-0' + (i + 1), { stake: 10, isFreebet: true })) });
  const f = R.lire(S.vue(), 'm:2026-07', false);
  assert.deepEqual([f.assez, f.g.yield, f.ecart, f.top, rond(f.g.profit)], [true, null, null, null, 30]);
  // Le PDF sort quand même (pas de yield à montrer).
  BK.UI = { title: b => b.selections[0].pick };
  assert.ok(R.pdf(S.vue(), 'm:2026-07', {}).octets().length > 2000);
  assert.ok(R.pdf(S.vue(), 'm:2026-07', { euros: false }).octets().length > 2000);
});
essai('rapport : annoncé les dix premiers jours du mois, une fois lu il ne revient pas', () => {
  const { S, R } = deuxMois(), e = S.vue();
  assert.deepEqual(brut(R.pret(e, '2026-07-02')), { p: 'm:2026-06', nom: 'juin' });
  assert.equal(R.pret(e, '2026-07-11'), null, 'passé le 10, on n\'insiste pas');
  assert.equal(R.pret(e, '2026-08-02'), null, 'rien en juillet : rien à annoncer');
  assert.match(R.rappel(e).replace(/\s/g, ' ') || '-', /^-$|Ton rapport/);
});
essai('PDF : un vrai fichier (positions exactes, pages, titre), accents et € lisibles, noms étrangers sans rien perdre', () => {
  const { BK, S, R } = deuxMois(), lire = d => Buffer.from(d.octets()).toString('latin1');
  const s = lire(R.pdf(S.vue(), '', { euros: true, bk: 'Perso' }));
  assert.ok(s.startsWith('%PDF-1.4') && s.trimEnd().endsWith('%%EOF'));
  // La table des positions : chaque objet commence exactement où elle le dit.
  const x = +/startxref\n(\d+)\n/.exec(s)[1];
  assert.equal(s.slice(x, x + 4), 'xref');
  const pos = s.slice(x).split('\n').slice(3).filter(l => / 00000 n $/.test(l)).map(l => +l.slice(0, 10));
  pos.forEach((p, i) => assert.ok(s.slice(p).startsWith((i + 1) + ' 0 obj\n'), 'objet ' + (i + 1)));
  assert.equal(+/\/Size (\d+)/.exec(s)[1], pos.length + 1);
  // Chaque flux a la longueur annoncée.
  for (const m of s.matchAll(/<<\/Length (\d+)>>\nstream\n/g)) assert.equal(s.slice(m.index + m[0].length + +m[1], m.index + m[0].length + +m[1] + 10), '\nendstream');
  const pages = +/\/Count (\d+)/.exec(s)[1];
  assert.ok(pages >= 2);
  assert.equal((s.match(/\/Type\/Page\//g) || []).length, pages);
  assert.equal((s.match(/09 74 75 13 13/g) || []).length, pages, 'l\'aide aux joueurs, au pied de chaque page');
  assert.ok(s.includes('(' + pages + ' / ' + pages + ')'));
  // 50 paris : tous dans le tableau.
  assert.equal((s.match(/\((?:Gagn\\351|Perdu)\) Tj/g) || []).length, 50);
  // Les textes : « é » et « € » dans l'encodage du PDF, le tiret long, les parenthèses protégées, « Świątek » écrit « Swiatek », les émojis ôtés.
  const d = BK.PDF.nouveau({ titre: 'Été' }).page();
  d.texte('Été (12\u00a0€) − Świątek 🎾 ok', 40, 40, { taille: 10 });
  assert.ok(lire(d).includes('(\\311t\\351 \\(12\\240\\200\\) \\226 Swiatek  ok) Tj'));
  assert.ok(lire(d).includes('/Title <FEFF00C9007400E9>'));
  // Couper et mesurer : jamais plus large que demandé, et les nombres ne se séparent pas de leur unité.
  const l = BK.PDF.lignes('Avec 30 paris à ces cotes, le hasard seul explique jusqu\'à ± 36\u00a0% de yield, pas plus.', 120, 10);
  l.forEach(t => assert.ok(BK.PDF.largeur(t, 10) <= 120, t));
  assert.ok(l.length > 2 && l.join(' ').includes('36\u00a0%') && !l.some(t => /36$/.test(t)));
  // Sans les euros : des unités partout, aucun montant.
  const u = lire(R.pdf(S.vue(), '', { euros: false }));
  assert.ok(!/\\200/.test(u), 'aucun « € »');
  assert.ok(/\\240u\)/.test(u));
});

/* ── Saisie express : lire un pari écrit ou dicté (js/noms.js, js/phrase.js) ── */
const EXP = '2026-12-22';
/** De quoi lire des phrases : lire(texte, plus) et dire(texte), sa version courte. */
function lecteur(matchs, notes) {
  const { BK } = site(), now = Date.parse(EXP + 'T15:00:00Z'), H = 36e5, noms = [];
  const prog = (matchs || []).map(([sport, comp, a, b, h, o]) => Object.assign({ sport, comp, a, b, start: now + h * H, day: new Date(now + h * H).toISOString().slice(0, 10), done: false }, o));
  prog.forEach(m => ['A', 'B'].forEach(camp => noms.push({ nom: camp === 'A' ? m.a : m.b, sport: m.sport, genre: 'camp', rang: 0, match: m, camp })));
  (notes || []).forEach(([nom, sport]) => noms.push({ nom, sport, genre: 'camp', rang: 1 }));
  const o = { noms: BK.Noms.index(noms), matchs: prog, comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: ['Underdog terre'], unite: 10, bankroll: 1000, auj: EXP, now, sport: null };
  const lire = (t, plus) => BK.Phrase.lire(t, Object.assign({}, o, plus));
  /** « sport | camp A – camp B | choix | cote || mise site… » */
  const dire = (t, plus) => {
    const d = lire(t, plus);
    if (!d) return null;
    const l = d.lignes.map(s => [s.sport, (s.nomA || '?') + ' – ' + (s.nomB || '?') + (s.match ? ' ✓' : ''), s.mk ? BK.Markets.describe(s.mk, s.nomA, s.nomB, s.sport).pick : s.titre ? 'vainqueur : ' + s.texte : '« ' + s.texte + ' »', s.odds || '-'].join(' | ') + (s.deduit ? ' ?' : ''));
    return l.join(' + ').replace(/\u00a0/g, ' ') + ' || ' + [d.mise, d.livre, d.cote && 'cote ' + d.cote, d.freebet && 'freebet', d.live && 'live', d.boost && 'boost', d.jour, d.statut, d.cashout, d.confiance && 'confiance ' + d.confiance, d.proba && d.proba + ' %', d.source, d.tags.map(x => '#' + x).join(' ')].filter(Boolean).join(' ');
  };
  return { BK, lire, dire, prog };
}
/** Compare une liste [phrase, ce qui doit être lu]. */
function lues(dire, l) {
  const rates = l.map(([t, voulu, plus]) => [t, voulu, dire(t, plus)]).filter(([, v, eu]) => v !== eu);
  assert.equal(rates.length, 0, rates.map(([t, v, eu]) => '\n« ' + t + ' »\n   attendu : ' + v + '\n   lu      : ' + eu).join(''));
}

/** Lit une phrase sans programme, et dit un marché en court : « p_pts Naji Marshall over 12.5 ». */
function lecteurDePhrases() {
  const { BK } = site({}), o = { noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: 10, bankroll: 1000, auj: '2026-12-29', now: Date.UTC(2026, 11, 29, 18), sport: null };
  const ordre = ['type', 'per', 'player', 'side', 'fin', 'ou', 'line', 'yes'];
  return { BK, lire: t => BK.Phrase.lire(t, o), ecrire: mk => mk && ordre.filter(k => mk[k] !== undefined).map(k => (mk[k] === true ? 'oui' : mk[k] === false ? 'non' : mk[k])).join(' ') };
}

essai('phrase : chaque marché du site, écrit comme il s\'affiche, est relu à l\'identique (13 sports, le match et ses joueurs)', () => {
  const { BK, lire } = lecteur(), M = BK.Markets, SP = BK.Sports;
  let n = 0;
  for (const sport of Object.keys(PARIS.CAMPS)) {
    const I = SP.info(sport), [a, b, joueur] = PARIS.CAMPS[sport], cas = PARIS.quelques(BK, sport, 4);
    if (joueur) I.joueurs.markets.filter(t => t !== 'p_other').forEach(type => (M.NEEDS[type].includes('ou') ? ['over', 'under'] : [null]).forEach(ou => cas.push(Object.assign({ type, player: M.duo(type) ? joueur + ' & Bradley Barcola' : joueur }, ou ? { ou, line: 1.5 } : {}))));
    cas.forEach(mk => {
      assert.ok(M.valid(mk), sport + ' ' + JSON.stringify(mk));
      const d = M.describe(mk, a, b, sport), dit = mk.player && !M.duo(mk) ? d.pick : d.market + ' ' + d.pick;
      [`${a} - ${b} ${dit} 10 € à 1,85 winamax`, `${a} contre ${b}, ${dit}, cote 1,85, 10€`].forEach(t => {
        const r = lire(t, { sport }), s = r && r.lignes[0];
        assert.ok(r && r.lignes.length === 1 && s.sport === sport && s.nomA === a && s.nomB === b && s.odds === 1.85 && r.mise === 10 && s.mk && Object.keys(mk).every(k => s.mk[k] === mk[k]),
          '« ' + t + ' »\n    attendu ' + JSON.stringify(mk) + '\n    lu ' + JSON.stringify(r && r.lignes.map(y => [y.sport, y.nomA, y.nomB, y.mk, y.texte, y.odds])));
        n++;
      });
    });
  }
  assert.ok(n > 1200, n + ' phrases');
});

essai('phrase : écrite comme on parle, tous sports (surnoms, fautes, unités, nombres dictés, combinés, résultats)', () => {
  const { dire } = lecteur();
  lues(dire, [
    ['Sinner bat Ruud, 20 € à 1,85 chez Winamax', 'Tennis | Jannik Sinner – Casper Ruud | Jannik Sinner | 1.85 || 20 Winamax'],
    ['sinner vs ruud vainqueur ruud 1.85 20€ winamax', 'Tennis | Jannik Sinner – Casper Ruud | Casper Ruud | 1.85 || 20 Winamax'],
    ['victoire de Djokovic contre Zverev cote 2,10 mise 15 euros unibet', 'Tennis | Novak Djokovic – Alexander Zverev | Novak Djokovic | 2.1 || 15 Unibet'],
    ['PSG - OM plus de 2,5 buts, 2 unités, cote 1,75 Betclic', 'Football | Paris Saint-Germain – Marseille | Plus de 2,5 buts | 1.75 || 20 Betclic'],
    ['Combiné Alcaraz et Sinner gagnent, 10 € à 2,10', 'Tennis | Carlos Alcaraz – ? | Carlos Alcaraz | - + Tennis | Jannik Sinner – ? | Jannik Sinner | - || 10 cote 2.1'],
    ['mbappé buteur 10€ à 2,10 betclic', 'Football | ? – ? | Kylian Mbappé buteur | 2.1 || 10 Betclic'],
    ['Wembanyama plus de 24,5 points, freebet 10 € à 1,90', 'Basketball | ? – ? | Victor Wembanyama : plus de 24,5 points | 1.9 || 10 freebet'],
    ['Lakers -5,5 contre Celtics 1,91 20€ unibet', 'Basketball | Los Angeles Lakers – Boston Celtics | Los Angeles Lakers −5,5 | 1.91 || 20 Unibet'],
    ['nul entre Lille et Lens 3,20 10€ winamax', 'Football | Lille – Lens | Match nul | 3.2 || 10 Winamax'],
    ['Marseille ou nul contre PSG 2,05 10€', 'Football | Marseille – Paris Saint-Germain | Marseille ou nul | 2.05 || 10'],
    ['Djoko gagne 3-1 contre Zverev, 10€ à 4,5', 'Tennis | Novak Djokovic – Alexander Zverev | Novak Djokovic 3-1 | 4.5 || 10'],
    ['Gane bat Aspinall 3,10 10€', 'MMA | Ciryl Gane – Tom Aspinall | Ciryl Gane | 3.1 || 10'],
    // Un nombre entier : la cote, quand la mise est dite. Pas le numéro d'un club, ni un nombre de points.
    ['ruud bat sinner 10€ 4', 'Tennis | Casper Ruud – Jannik Sinner | Casper Ruud | 4 || 10'],
    ['wembanyama plus de 25 points 10€ 2', 'Basketball | ? – ? | Victor Wembanyama : plus de 25 points | 2 || 10'],
    ['om psg 2 10€', 'Football | Marseille – Paris Saint-Germain | Paris Saint-Germain | - || 10'],
    // Dicté : pas de virgule, des nombres en toutes lettres ou en deux morceaux.
    ['sinner bat ruud vingt euros à un quatre vingt cinq chez win à max', 'Tennis | Jannik Sinner – Casper Ruud | Jannik Sinner | 1.85 || 20 Winamax'],
    ['zverev bat tsitsipas 2 10 dix euros', 'Tennis | Alexander Zverev – Stefanos Tsitsipas | Alexander Zverev | 2.1 || 10'],
    // Le reste du pari : date, résultat, confiance, stratégie, source.
    ['hier sinner bat ruud 20€ 1,5 gagné', 'Tennis | Jannik Sinner – Casper Ruud | Jannik Sinner | 1.5 || 20 2026-12-21 won'],
    ['psg gagne samedi 10€ 1,3 confiance 4 #favori', 'Football | Paris Saint-Germain – ? | Paris Saint-Germain | 1.3 || 10 2026-12-26 confiance 4 #favori'],
    ['sinner bat ruud le 24, 10€ 1,5 live', 'Tennis | Jannik Sinner – Casper Ruud | Jannik Sinner | 1.5 || 10 live 2026-12-24'],
    ['om bat psg 10 € à 4,5 cash out 22 €', 'Football | Marseille – Paris Saint-Germain | Marseille | 4.5 || 10 cashout 22'],
    // « X bat Y » : deux adversaires, même si un rugbyman s'appelle Dupont.
    ['dupont bat durand 10€ 1,5', ' | Dupont – Durand | Dupont | 1.5 || 10'],
    ['alcaraz remporte wimbledon 10€ 3,5', 'Tennis | Carlos Alcaraz – ? | vainqueur : Carlos Alcaraz | 3.5 || 10'],
    // Deux paris du même match sous une seule cote : chacun sa ligne, comme sur un ticket « MyMatch ».
    ['Lyon - Monaco les deux équipes marquent et plus de 2,5 buts 2,05 10€', 'Football | Lyon – Monaco | Oui | - + Football | Lyon – Monaco | Plus de 2,5 buts | - || 10 cote 2.05'],
    ['PSG gagne, les deux équipes marquent et plus de 3,5 buts contre l\'OM 10 € à 4', ['Paris Saint-Germain', 'Oui', 'Plus de 3,5 buts'].map(x => 'Football | Paris Saint-Germain – Marseille | ' + x + ' | -').join(' + ') + ' || 10 cote 4'],
    // Ce n'est pas un pari.
    ['bonjour comment ça va', null], ['mes paris du soir', null], ['', null], ['paris combinés de la semaine', null],
    ['paris bat lyon 1,5 10€', 'Football | Paris Saint-Germain – Lyon | Paris Saint-Germain | 1.5 || 10']
  ]);
});

essai('dictée : les phrases telles que les téléphones les écrivent sont lues, et le texte remis au propre dit le même pari', () => {
  const { BK, dire } = lecteur(), l = require('./dictees');
  assert.ok(l.length > 150);
  lues(dire, l);
  l.forEach(([t]) => {
    const p = BK.Phrase.propre(t);
    assert.equal(dire(p), dire(t), '« ' + t + ' » → « ' + p + ' »');
    assert.equal(BK.Phrase.propre(p), p, 'remis au propre deux fois : « ' + p + ' »');
  });
  // Ce qui s'affiche dans le champ.
  [['Sinner bas Ruud vingt euros à 1h85 sur bête clique', 'Sinner bat Ruud 20 euros à 1,85 sur Betclic'], ['LeBron James plus de 24 points et demi 10 € à 185', 'LeBron James plus de 24,5 points 10 € à 1,85'],
    ['PSG Marseille plus de 2 virgule 5 buts, 10 €, à 1€75', 'PSG Marseille plus de 2,5 buts, 10 €, à 1,75'], ['Sinner Ruud ce soir à 21h30', 'Sinner Ruud ce soir à 21h30'], ['PSG gagne à 2h30', 'PSG gagne à 2h30'],
    ['Sinner bat Ruud 20 € à 1,85 ce soir à 2h30', 'Sinner bat Ruud 20 € à 1,85 ce soir à 2h30'], ['combiné de 8 matchs, 2 € à 185', 'combiné de 8 matchs, 2 € à 185'], ['Djokovic plus de 185 km/h au service', 'Djokovic plus de 185 km/h au service']
  ].forEach(([t, v]) => assert.equal(BK.Phrase.propre(t), v));
});

/** Un faux moteur de dictée et une fausse horloge : passe(ms), rend(bouts), pause() (le téléphone cesse d'écouter). */
function oreille(continu, o) {
  const { BK } = lecteur(), { lire } = lecteur(), D = BK.Dictee, T = { t: 0, l: [], n: 0 };
  o = o || {};
  D.H.now = () => T.t; D.H.set = (f, ms) => { const x = { f, a: T.t + ms, n: ++T.n }; T.l.push(x); return x; }; D.H.clear = x => { T.l = T.l.filter(y => y !== x); };
  const B = { D, m: [], dits: [], fins: [], ouvert: 0, get dit() { return B.dits[B.dits.length - 1]; }, get v() { return B.m[B.m.length - 1]; } };
  function Moteur() { B.m.push(this); }
  Moteur.prototype = {
    start() { if (o.refuse) throw new Error('non'); this.marche = true; if (o.permission) D.H.set(() => this.onstart(), o.permission); else this.onstart(); },
    stop() { if (this.marche) { this.marche = false; D.H.set(() => this.onend(), 20); } }, abort() { this.stop(); }
  };
  B.passe = ms => { const fin = T.t + ms; for (;;) { const x = T.l.filter(y => y.a <= fin).sort((p, q) => p.a - q.a || p.n - q.n)[0]; if (!x) break; T.l = T.l.filter(y => y !== x); T.t = Math.max(T.t, x.a); x.f(); } T.t = fin; };
  /** Chaque bout : [texte, définitif, confiance]. */
  B.rend = (...l) => B.v.onresult({ results: l.map(([t, f, c]) => { const a = [{ transcript: t, confidence: c == null ? (f ? 0.9 : 0) : c }]; a.isFinal = !!f; return a; }) });
  B.pause = () => { B.v.marche = false; B.v.onend(); };
  const complet = t => { const d = t ? lire(t) : null; return !!d && !d.manque.filter(m => m !== 'livre' && m !== 'adversaire').length; };
  B.e = D.ecouter({ moteur: Moteur, continu, dit: t => B.dits.push(t), choisir: null, pret: () => B.ouvert++, complet: () => complet(B.dit), fini: (s, t) => B.fins.push([s, t]) });
  return B;
}
essai('dictée : rien de ce qui est écrit ne se perd ni ne se double (ordinateur, Android, iPhone qui repart de zéro après un silence)', () => {
  // Chrome sur ordinateur : des bouts qui se suivent, l'écoute ne s'arrête qu'au silence.
  let B = oreille(true);
  B.rend(['Sinner bat']); B.passe(300); B.rend(['Sinner bat Ruud', 1], [' vingt']); B.passe(300); B.rend(['Sinner bat Ruud', 1], [' 20 €'], [' à 1']); B.passe(300); B.rend(['Sinner bat Ruud', 1], [' 20 € à 1,85', 1]);
  assert.equal(B.dit, 'Sinner bat Ruud 20 € à 1,85');
  assert.deepEqual([B.v.lang, B.v.interimResults, B.v.maxAlternatives, B.v.continuous], ['fr-FR', true, 4, true]);
  B.passe(1700); assert.equal(B.fins.length, 0); B.passe(200);
  eq(B.fins, [['', 'Sinner bat Ruud 20 € à 1,85']], 'complet : fini après 1,8 s de silence');
  // Android : toute la phrase à chaque fois, « définitive » avec une confiance nulle, et corrigée au bout suivant.
  B = oreille(false);
  B.rend(['Rune', 1, 0], ['Rune bat', 1, 0], ['Rune bat Fils 10 € à 1,90', 1, 0]);
  assert.equal(B.dit, 'Rune bat Fils 10 € à 1,90');
  B.rend(['Rune', 1, 0], ['Rune bat file', 1, 0], ['Rune bat Fils 10', 1, 0]);
  assert.equal(B.dit, 'Rune bat Fils 10');
  // iPhone : après un silence, le texte repart de zéro. Le début reste.
  B = oreille(false);
  B.rend(['Sinner bat']); B.passe(200); B.rend(['Sinner bat Ruud']); B.passe(1900); B.rend(['20']); B.passe(200); B.rend(['20 €']); B.passe(200); B.rend(['20 € à 1,85']);
  assert.equal(B.dit, 'Sinner bat Ruud 20 € à 1,85');
  B.passe(300); B.rend(['Sinner bat Ruud 20 € à 1,85', 1]); B.pause();
  eq([B.fins, B.m.length], [[['', 'Sinner bat Ruud 20 € à 1,85']], 1], 'la phrase entière revenue à la fin n\'est pas doublée');
  // Une correction tardive n'est pas une suite ; un résultat vide ou la fin de la phrase n'efface rien.
  B = oreille(false);
  B.rend(['Sinner bat route vingt euros']); B.passe(1500); B.rend(['Sinner bat Ruud 20 €', 1]);
  assert.equal(B.dit, 'Sinner bat Ruud 20 €');
  B.passe(900); B.rend(['', 1]); B.passe(900); B.rend(['Ruud 20 €', 1]);
  assert.equal(B.dit, 'Sinner bat Ruud 20 €');
  // Aux jointures : pas de point ni de majuscule au milieu, pas deux fois le même mot, mais deux nombres restent deux nombres.
  eq([['Sinner bat Ruud.', '20 €.'], ['20 €', 'À 1,85'], ['le', 'PSG gagne'], ['Sinner bat', 'bat Ruud'], ['Lakers moins 5', '5 €']].map(x => B.D.joindre(...x)), ['Sinner bat Ruud 20 €.', '20 € à 1,85', 'le PSG gagne', 'Sinner bat Ruud', 'Lakers moins 5 5 €']);
});
essai('dictée : un téléphone cesse d\'écouter à la première pause, l\'écoute reprend tant que le pari n\'est pas complet ; le silence, le refus et une panne l\'arrêtent', () => {
  let B = oreille(false);
  assert.equal(B.v.continuous, false);
  B.rend(['Sinner bat Ruud', 1]); B.pause();
  assert.equal(B.fins.length, 0, 'pas fini : il manque la mise et la cote');
  B.passe(130); assert.equal(B.m.length, 2, 'l\'écoute a repris');
  B.passe(500); B.rend(['Vingt euros à 1h85', 1]);
  assert.equal(B.dit, 'Sinner bat Ruud Vingt euros à 1h85');
  B.pause(); assert.deepEqual([B.fins.length, B.m.length], [1, 2], 'complet : fini');
  // Redite en entier après la pause : elle remplace.
  B = oreille(false); B.rend(['Sinner bat Ruud', 1]); B.pause(); B.passe(130); B.rend(['Sinner bat Ruud 20 € à 1,85', 1]);
  assert.equal(B.dit, 'Sinner bat Ruud 20 € à 1,85');
  // Le silence : six secondes quand il manque quelque chose, neuf avant le premier mot, comptées une fois le micro autorisé.
  B = oreille(false); B.rend(['Sinner bat Ruud', 1]); B.pause(); B.passe(5900); assert.equal(B.fins.length, 0); B.passe(400); eq(B.fins, [['', 'Sinner bat Ruud']]);
  B = oreille(false); B.passe(8900); assert.equal(B.fins.length, 0); B.passe(200); eq(B.fins, [['no-speech', '']]);
  B = oreille(false, { permission: 20000 }); B.passe(19900); assert.deepEqual([B.fins.length, B.ouvert], [0, 0]); B.passe(8900); assert.deepEqual([B.fins.length, B.ouvert], [0, 1], 'le temps de répondre à « Autoriser le micro ? » ne compte pas');
  // Refusé, coupé, jamais démarré : pas de relance sans fin, et ce qui est écrit reste.
  B = oreille(false); B.v.onerror({ error: 'not-allowed' }); B.pause(); assert.deepEqual([B.fins[0][0], B.m.length], ['not-allowed', 1]);
  B = oreille(false); B.rend(['Sinner bat Ruud']); B.v.onerror({ error: 'network' }); B.pause(); eq(B.fins, [['', 'Sinner bat Ruud']]);
  B = oreille(false); B.pause(); B.passe(130); assert.equal(B.m.length, 2, 'un démarrage manqué est réessayé'); B.pause(); assert.deepEqual([B.fins[0][0], B.m.length], ['no-speech', 2], 'une seule fois');
  B = oreille(false); B.rend(['Sinner bat Ruud', 1]); for (let i = 0; i < 12 && !B.fins.length; i++) { B.pause(); B.passe(130); if (!B.fins.length) B.rend(['mot' + i, 1]); }
  assert.deepEqual([B.m.length, B.fins.length], [9, 1], 'huit relances au plus');
  assert.equal(oreille(false, { refuse: true }).e, null);
  // Un second appui garde le dernier mot ; coupée (on tape au clavier), plus rien ne s'écrit.
  B = oreille(true); B.rend(['Sinner bat Ruud 20']); B.e.cesser(); B.rend(['Sinner bat Ruud 20 € à 1,85', 1]); B.passe(30); eq(B.fins, [['', 'Sinner bat Ruud 20 € à 1,85']]);
  B = oreille(true); B.rend(['Sinner bat']); B.e.couper(); B.rend(['Sinner bat Ruud']); B.passe(5000); eq([B.dit, B.fins], ['Sinner bat', [['', 'Sinner bat']]]);
});
essai('phrase : un joueur dans un combiné ouvre sa ligne, avant ou après ; une affiche vaut pour ce qui suit ; aucun morceau du pari ne se perd', () => {
  const { lire, dire } = lecteur(), psg = 'Football | Paris Saint-Germain – Lyon | ', buteur = n => 'Football | ? – ? | ' + n + ' buteur | -';
  lues(dire, [
    ['PSG bat Lyon et Wembanyama plus de 25,5 points, 5 € à 3,40', psg + 'Paris Saint-Germain | - + Basketball | ? – ? | Victor Wembanyama : plus de 25,5 points | - || 5 cote 3.4'],
    ['Sinner bat Ruud 1,40 et Mbappé buteur 2,10, 10 €', 'Tennis | Jannik Sinner – Casper Ruud | Jannik Sinner | 1.4 + Football | ? – ? | Kylian Mbappé buteur | 2.1 || 10'],
    ['Mbappé buteur, Haaland buteur et Kane buteur, 10 € à 6', [buteur('Kylian Mbappé'), buteur('Erling Haaland'), buteur('Harry Kane')].join(' + ') + ' || 10 cote 6'],
    ['PSG bat Lyon et Tartempion buteur, 10 € à 5', psg + 'Paris Saint-Germain | - + ' + buteur('Tartempion') + ' || 10 cote 5'],
    // Le même pari pour plusieurs joueurs.
    ['Mbappé et Haaland buteurs, 10 € à 3,2', buteur('Kylian Mbappé') + ' + ' + buteur('Erling Haaland') + ' || 10 cote 3.2'],
    ['Mbappé buteur et Haaland aussi, 10 € à 3,2', buteur('Kylian Mbappé') + ' + ' + buteur('Erling Haaland') + ' || 10 cote 3.2'],
    ['Mbappé ou Haaland buteur, 10 € à 1,5', 'Football | ? – ? | Kylian Mbappé ou Erling Haaland buteur | 1.5 || 10'],
    // « PSG - Lyon : … » : chaque pari qui suit est sur ce match. Un joueur sans autre pari précise l'affiche.
    ['PSG Lyon : PSG gagne, Dembélé buteur et plus de 2,5 buts, 10 € à 4,50', psg + 'Paris Saint-Germain | - + ' + psg + 'Ousmane Dembélé buteur | - + ' + psg + 'Plus de 2,5 buts | - || 10 cote 4.5'],
    ['PSG - Lyon : Dembélé et Barcola buteurs, 10 € à 6', psg + 'Ousmane Dembélé buteur | - + ' + psg + 'Bradley Barcola buteur | - || 10 cote 6'],
    ['PSG Lyon et Dembélé buteur, 10 € à 2,1', psg + 'Ousmane Dembélé buteur | 2.1 || 10'],
    ['Dembélé buteur, PSG Lyon, 10 € à 2,1', psg + 'Ousmane Dembélé buteur | 2.1 || 10'],
    // Un joueur, deux exploits : un seul pari.
    ['Mbappé buteur et passeur, 10 € à 6', 'Football | ? – ? | Kylian Mbappé : buteur et passeur | 6 || 10'],
    // Ce que le site ne sait pas ranger reste écrit, avec le nom du camp.
    ['PSG bat Lyon et marque 2 buts, 10 € à 3', psg + '« Paris Saint-Germain bat et marque 2 buts » | 3 || 10'],
    ['PSG - Lyon 3 buts, 10 € à 4', psg + '« 3 buts » | 4 || 10'],
    ['PSG n\'encaisse pas contre Lyon, 10 € à 1,9', psg + 'Paris Saint-Germain n\'encaisse pas | 1.9 || 10'],
    ['Lyon marque contre Lille, 10 € à 1,2', 'Football | Lyon – Lille | Lyon : plus de 0,5 but | 1.2 || 10'],
    ['PSG et Lyon marquent, 10 € à 1,6', psg + 'Oui | 1.6 || 10'],
    ['dupont bat durand et mbappé buteur 10€ 3', ' | Dupont – Durand | Dupont | - + ' + buteur('Kylian Mbappé') + ' || 10 cote 3']
  ]);
  // Un joueur sans son pari se demande ; les autres lignes restent.
  const d = lire('PSG bat Lyon et Dembélé, 10 € à 3 winamax');
  assert.deepEqual(brut([d.manque, d.lignes.map(s => s.seul), d.lignes[1].sport]), [['pari'], [null, 'Ousmane Dembélé'], 'Football']);
  // « A - B vainqueur » avec un handicap : on demande lequel des deux (cette phrase bloquait la lecture).
  ['Sinner - Ruud vainqueur -3,5 jeux, 10 € à 1,8 winamax', 'Lakers - Boston gagne +4,5, 10 € à 1,9 winamax'].forEach(t => assert.deepEqual(brut(lire(t).manque), ['choix'], t));
});

essai('phrase : les paris propres à la FDJ — deux joueurs dans un seul pari, « ou son remplaçant », « mène de 2 buts ou gagne »', () => {
  const { dire } = lecteur(), psg = 'Football | Paris Saint-Germain – Marseille | ', seul = 'Football | ? – ? | ', D = 'Ousmane Dembélé', B = 'Bradley Barcola', buteur = n => seul + n + ' buteur | -';
  const tous = psg + D + ' et ' + B + ' buteurs | 5.1 || 10', un = psg + D + ' ou ' + B + ' buteur | 1.6 || 10';
  lues(dire, [].concat(
    // Avec leur match : un seul pari, où que « combiné buteur » soit écrit.
    ['PSG - OM combiné buteur Dembélé et Barcola 10€ à 5,10', 'PSG - OM : combiné buteur Dembélé et Barcola 10€ à 5,10', 'combiné buteurs Dembélé Barcola PSG - OM 10€ à 5,10', 'PSG - OM, combiné buteur : Dembélé, Barcola, 10€ cote 5,10', 'PSG - OM Dembélé et Barcola combiné buteur 10€ à 5,10',
      'PSG - OM Dembélé et Barcola marquent 10€ à 5,10', 'PSG - OM Dembélé & Barcola buteurs 10€ à 5,10'].map(t => [t, tous]),
    ['PSG - OM double chance buteur Dembélé et Barcola 10€ à 1,60', 'PSG - OM : double chance buteur : Dembélé, Barcola 10€ à 1,60', 'PSG - OM Dembélé ou Barcola buteur 10€ à 1,60', 'PSG - OM Dembélé et Barcola double chance buteur 10€ à 1,60'].map(t => [t, un]),
    [
      ['Dembélé ou Barcola buteur 10€ à 1,60', seul + D + ' ou ' + B + ' buteur | 1.6 || 10'],
      ['PSG - Barça combiné buteur L. Yamal et D. Doué 10€ à 5,10', 'Football | Paris Saint-Germain – FC Barcelone | Lamine Yamal et Désiré Doué buteurs | 5.1 || 10'],
      ['PSG - OM combiné buteur Dembélé et Karimi 10€ à 5,10', psg + D + ' et Karimi buteurs | 5.1 || 10'],
      // Sans match, « et » : une ligne chacun, chacun retrouve le sien.
      ['combiné buteur Dembélé et Barcola 10€ à 5,10', buteur(D) + ' + ' + buteur(B) + ' || 10 cote 5.1'],
      ['combiné buteurs Dembélé, Barcola et Doué 10€ à 12', [D, B, 'Désiré Doué'].map(buteur).join(' + ') + ' || 10 cote 12'],
      // Dans un vrai combiné, le pari à deux reste une seule ligne.
      ['PSG - OM : combiné buteur Dembélé et Barcola, PSG gagne 10€ à 8', psg + D + ' et ' + B + ' buteurs | - + ' + psg + 'Paris Saint-Germain | - || 10 cote 8'],
      ['PSG - OM Dembélé ou son remplaçant marque 10€ à 2,5', psg + D + ' ou son remplaçant marque | 2.5 || 10'],
      ['PSG - OM PSG mène de 2 buts ou gagne 10€ à 1,28', psg + 'Paris Saint-Germain mène de 2 buts ou gagne | 1.28 || 10'],
      ['PSG - OM : OM mène de deux buts ou gagne 10€ à 3', psg + 'Marseille mène de 2 buts ou gagne | 3 || 10'],
      ['PSG - OM Dembélé marque en première mi-temps 10€ à 3', psg + D + ' marque en 1re mi-temps | 3 || 10'],
      ['PSG ou OM gagne 10€ à 1,2', psg + 'Paris Saint-Germain ou Marseille | 1.2 || 10']
    ]));
});

essai('phrase : deux paris sur un même match, une seule cote — une ligne chacun, dans tous les ordres ; « avec Dembélé buteur » est sur le même match', () => {
  const { dire, lire, BK } = lecteur([['Football', 'Ligue 1', 'Paris Saint-Germain', 'Marseille', 5], ['Football', 'Ligue 1', 'Lyon', 'Lille', 6], ['Basketball', 'NBA', 'San Antonio Spurs', 'Los Angeles Lakers', 8]]);
  const P = 'Football | Paris Saint-Germain – Marseille ✓ | ', psg = P + 'Paris Saint-Germain | -', coins = P + 'Plus de 9,5 corners | -', B = 'Basketball | San Antonio Spurs – Los Angeles Lakers ✓ | ';
  lues(dire, [
    ['psg gagne et plus de 9,5 corners contre l\'om 20€ à 2,40 winamax', psg + ' + ' + coins + ' || 20 Winamax cote 2.4'],
    ['psg om, psg gagne et plus de 9,5 corners, 20€ à 2,40', psg + ' + ' + coins + ' || 20 cote 2.4'],
    ['psg - om : psg gagne, plus de 9,5 corners, 20€ à 2,40', psg + ' + ' + coins + ' || 20 cote 2.4'],
    ['psg bat om et plus de 9,5 corners 20€ à 2,40', psg + ' + ' + coins + ' || 20 cote 2.4'],
    ['psg gagne contre l\'om et plus de 9,5 corners 20€ à 2,40', psg + ' + ' + coins + ' || 20 cote 2.4'],
    ['plus de 9,5 corners et psg gagne contre l\'om 10€ à 2,10', psg + ' + ' + coins + ' || 10 cote 2.1'],
    ['psg gagne et plus de 9,5 corners et moins de 4,5 cartons contre l\'om 10€ à 4', psg + ' + ' + coins + ' + ' + P + 'Moins de 4,5 cartons | - || 10 cote 4'],
    ['lyon ou nul et plus de 8,5 corners contre lille 10€ à 1,90', 'Football | Lyon – Lille ✓ | Plus de 8,5 corners | - + Football | Lyon – Lille ✓ | Lyon ou nul | - || 10 cote 1.9'],
    // Un marché qui réunit les deux reste une seule ligne ; l'écart de buts n'est pas le total du match.
    ['psg gagne et plus de 2,5 buts contre l\'om 20€ à 2,40', P + 'Paris Saint-Germain et plus de 2,5 buts | 2.4 || 20'],
    ['psg gagne avec plus de 2,5 buts contre om 10€ à 2,10', P + 'Paris Saint-Germain et plus de 2,5 buts | 2.1 || 10'],
    ['psg gagne avec plus de 2 buts d\'écart contre om 10€ à 2,10', P + 'Paris Saint-Germain −2,5 | 2.1 || 10'],
    // Rien ne se perd quand un buteur suit « avec ».
    ['psg gagne contre om avec dembélé buteur 10€ à 2,10', psg + ' + ' + P + 'Ousmane Dembélé buteur | - || 10 cote 2.1'],
    ['psg gagne contre om avec dembélé et barcola buteurs 10€ à 9', psg + ' + ' + P + 'Ousmane Dembélé buteur | - + ' + P + 'Bradley Barcola buteur | - || 10 cote 9'],
    ['lakers gagnent contre les spurs avec wembanyama plus de 24,5 points 10€ à 3', B + 'Los Angeles Lakers | - + ' + B + 'Victor Wembanyama : plus de 24,5 points | - || 10 cote 3'],
    ['psg gagne contre om avec 20€ à 1,80 winamax', P + 'Paris Saint-Germain | 1.8 || 20 Winamax']
  ]);
  // « et Dembélé buteur » peut être un autre match : on le demande, d'un geste.
  eq(lire('dembélé buteur et psg gagne contre om 10€ à 2,10 winamax').manque, ['match']);
  // Les corners d'une seule équipe ne sont pas ceux du match : gardés en toutes lettres.
  eq(lire('psg - om : psg gagne et plus de 4,5 corners pour om 10€ à 3').lignes.some(s => s.mk && s.mk.type === 'corners'), false);
  assert.ok(BK.Phrase);
});

essai('phrase : un mot inconnu après l\'argent n\'entre pas dans le pari ; le total du match n\'est pas celui d\'une équipe ; l\'adversaire se dit où l\'on veut', () => {
  const { lire, dire } = lecteur(), psg = 'Football | Paris Saint-Germain – Lyon | ', seul = 'Football | ? – ? | ';
  lues(dire, [
    // Un site mal écrit, ou pas encore fini : le pari reste entier.
    ['Dembélé buteur, 10 € à 5,50 betcli', seul + 'Ousmane Dembélé buteur | 5.5 || 10'],
    ['PSG Lyon : Dembélé et Barcola buteurs, 10 € à 5,50 bet', psg + 'Ousmane Dembélé buteur | - + ' + psg + 'Bradley Barcola buteur | - || 10 cote 5.5'],
    ['Mbappé buteur 10 € à 2 sur mon compte', seul + 'Kylian Mbappé buteur | 2 || 10'],
    ['Mbappé buteur 10 € à 2 en deuxième mi-temps', seul + 'Kylian Mbappé : buteur en deuxième mi temps | 2 || 10'],
    // « jaune » n'est pas une équipe.
    ['Mbappé carton jaune, 10 € à 5', seul + 'Kylian Mbappé reçoit un carton | 5 || 10'],
    ['Mbappé reçoit un carton jaune contre Lyon, 10 € à 5', 'Football | Lyon – ? | Kylian Mbappé reçoit un carton | 5 || 10'],
    ['Mbappé carton rouge, 10 € à 25', seul + 'Kylian Mbappé : carton rouge | 25 || 10'],
    // Ceux du match, ou ceux d'une équipe.
    ['PSG - Lyon plus de 9,5 corners, 10 € à 1,9', psg + 'Plus de 9,5 corners | 1.9 || 10'],
    ['plus de 9,5 corners PSG Lyon, 10 € à 1,9', psg + 'Plus de 9,5 corners | 1.9 || 10'],
    ['PSG - Lyon : Lyon plus de 4,5 corners, 10 € à 1,9', psg + 'Lyon : plus de 4,5 corners | 1.9 || 10'],
    ['plus de 4,5 corners pour Lyon contre PSG, 10 € à 1,9', 'Football | Lyon – Paris Saint-Germain | Lyon : plus de 4,5 corners | 1.9 || 10'],
    // L'adversaire : après l'argent, ou d'abord.
    ['PSG gagne, 10 € à 1,85 contre Lyon', psg + 'Paris Saint-Germain | 1.85 || 10'],
    ['Sinner gagne, 10 € à 2 contre Ruud', 'Tennis | Jannik Sinner – Casper Ruud | Jannik Sinner | 2 || 10'],
    ['Contre Lyon, PSG gagne, 10 € à 1,8', psg + 'Paris Saint-Germain | 1.8 || 10'],
    ['Mbappé buteur contre Tartempion, 10 € à 2', 'Football | Tartempion – ? | Kylian Mbappé buteur | 2 || 10']
  ]);
  // Le mot qui reste est montré, pas oublié.
  assert.deepEqual(brut(lire('Dembélé buteur, 10 € à 5,50 betcli').lignes[0].reste), ['betcli']);
});

essai('phrase : un nom inconnu n\'est jamais remplacé par une vedette, même s\'il partage son prénom ; il garde son pari', () => {
  const { lire, ecrire } = lecteurDePhrases();
  const dit = t => lire(t).lignes.map(s => [s.sport, s.nomA + (s.nomB ? ' - ' + s.nomB : ''), s.mk ? ecrire(s.mk) : null].join(' | ')).join(' + ');
  const cas = {
    'Castres - Bordeaux : Maxime Lamothe marque un essai': 'Rugby | Castres - Bordeaux-Bègles | p_try Maxime Lamothe',
    'Maxime Lamothe marqueur d\'essai, Castres - Bordeaux': 'Rugby | Castres - Bordeaux-Bègles | p_try Maxime Lamothe',
    'Montréal - Dallas : Cole Caufield plus de 3,5 tirs cadrés': 'Hockey | Montréal Canadiens - Dallas Stars | p_sot Cole Caufield over 3.5',
    'Montréal - Dallas : Lane Hutson plus de 0,5 point': 'Hockey | Montréal Canadiens - Dallas Stars | p_pts Lane Hutson over 0.5',
    'Ravens - Browns : Denzel Boston premier marqueur de touchdown': 'Football US | Baltimore Ravens - Cleveland Browns | p_td1 Denzel Boston',
    'Dallas - Memphis : PJ Washington plus de 15,5 points': 'Basketball | Dallas Mavericks - Memphis Grizzlies | p_pts PJ Washington over 15.5',
    'Naji Marshall plus de 12,5 points, Mavericks - Grizzlies': 'Basketball | Dallas Mavericks - Memphis Grizzlies | p_pts Naji Marshall over 12.5',
    'Paul Pogba buteur': 'Football |  | p_goal Paul Pogba',
    'Quentin Pasley - Junior Tafa : Tafa gagne par KO': 'MMA | Quentin Pasley - Junior Tafa | fight_end B ko',
    'Malcolm Wellmaker - John Yannis : Yannis gagne par KO': 'MMA | Malcolm Wellmaker - John Yannis | fight_end B ko',
    'Angela Hill - Shanelle Dyer : Dyer gagne aux points': 'MMA | Angela Hill - Shanelle Dyer | fight_end B dec',
    // Le nom seul, une faute, un prénom célèbre : toujours reconnus.
    'Paul bat Ruud': 'Tennis | Tommy Paul - Casper Ruud | winner A', 'siner bat ruud': 'Tennis | Jannik Sinner - Casper Ruud | winner A', 'Novak gagne': 'Tennis | Novak Djokovic | winner A',
    'Giannis plus de 30,5 points': 'Basketball |  | p_pts Giannis Antetokounmpo over 30.5', 'Vini buteur': 'Football |  | p_goal Vinícius Júnior',
    // Garland et Brown jouent aussi au tennis ; « Jani » n'est pas Janice Tjen, ni « Lin » Magda Linette.
    'Alexandrova - Garland : plus de 19,5 aces': 'Tennis | Ekaterina Alexandrova - Garland | serv_ou over 19.5', 'Alexandrova - Garland : Garland gagne le 2e set': 'Tennis | Ekaterina Alexandrova - Garland | setn B',
    'Alexandrova contre Garland : Garland gagne': 'Tennis | Ekaterina Alexandrova - Garland | winner B', 'Martin - Brown : plus de 9,5 aces': 'Tennis | Martin - Brown | serv_ou over 9.5',
    'Cavaliers - Knicks : Garland plus de 20,5 points': 'Basketball | Cleveland Cavaliers - New York Knicks | p_pts Darius Garland over 20.5', 'Garland plus de 2,5 passes': 'Basketball |  | p_ast Darius Garland over 2.5',
    'Kuwata - Jani : Kuwata gagne': ' | Kuwata - Jani | winner A', 'Lin - Apisah : plus de 2,5 sets': 'Tennis | Lin - Apisah | sets_ou over 2.5', 'Djok bat Alca': 'Tennis | Novak Djokovic - Carlos Alcaraz | winner A',
    // Un total trop haut pour un joueur, et un mot qui n'est pas un nom : c'est celui du match.
    'Toulouse - Toulon : Gros match plus de 45,5 points': 'Rugby | Toulouse - Toulon | total over 45.5'
  };
  Object.keys(cas).forEach(t => assert.equal(dit(t), cas[t], t));
});

/** Ce qu'une phrase donne, pari par pari : « sport | camp A - camp B | pari @cote », puis « || site ». */
function parisDits(r) {
  const ordre = ['type', 'quoi', 'per', 'player', 'side', 'n', 'fin', 'ou', 'line', 'dc', 'mf', 'set', 'score', 'yes'];
  const ecrire = mk => ordre.filter(k => mk[k] !== undefined).map(k => (mk[k] === true ? 'oui' : mk[k] === false ? 'non' : mk[k])).join(' ');
  return r && r.lignes.map(s => [s.sport || '?', [s.nomA, s.nomB].filter(Boolean).join(' - '), (s.mk ? ecrire(s.mk) : s.texte ? '« ' + s.texte + ' »' : '-') + (s.deduit ? ' ?' : '') + (s.odds ? ' @' + s.odds : '')].join(' | ')).join(' + ') + (r.livre ? ' || ' + r.livre : '');
}

essai('phrase : plusieurs paris ou plusieurs joueurs dans une phrase, aucun ne se perd ; un nom entier n\'est pas celui d\'un plus connu', () => {
  const { BK, lire } = lecteurDePhrases(), l = require('./phrases'), dire = t => parisDits(lire(t));
  assert.ok(l.length > 170);
  lues(dire, l);
  // Avec les matchs du jour : autant de paris, du même genre, et chaque équipe trouve son match.
  const avec = lecteur([['Football', 'Ligue 1', 'Paris Saint-Germain', 'Marseille', 6], ['Football', 'Ligue 1', 'Lens', 'Lille', 6], ['Tennis', 'ATP 250', 'Jannik Sinner', 'Casper Ruud', 3],
    ['Basketball', 'NBA', 'Los Angeles Lakers', 'Boston Celtics', 9], ['Rugby', 'Top 14', 'Toulouse', 'Lyon', 5]]).lire, genre = r => r.lignes.map(s => (s.mk ? s.mk.type : null));
  l.forEach(([t]) => eq(genre(avec(t)), genre(lire(t)), t));
  eq(avec('PSG, Lens et Lille gagnent').lignes.map(s => s.nomA + ' - ' + s.nomB + ' ' + s.mk.side), ['Paris Saint-Germain - Marseille A', 'Lens - Lille A', 'Lens - Lille B']);
  eq(avec('Toulouse gagne et Dupont essai').lignes.map(s => s.sport + ' ' + !!s.match), ['Rugby true', 'Rugby false']);
  // Ce que le site sait régler : chaque pari sur un joueur garde un nom que la feuille du match retrouve.
  assert.equal(BK.Resultats.memeNom('Amine Gouiri', lire('a. gouiri buteur').lignes[0].mk.player), true);
});

essai('phrase : un nom que le site ne connaît pas reste entier, une équipe féminine n\'est pas celle des hommes, « 1 remboursé si nul » et « -3,5 » vont au bon camp', () => {
  const { BK, lire } = lecteurDePhrases(), l = require('./phrases-noms');
  assert.ok(l.length > 130);
  lues(t => parisDits(lire(t)), l);
  // Dit tout court, puis avec la mise et la cote : les mêmes camps.
  const camps = r => r.lignes.map(s => [s.nomA, s.nomB, s.mk && s.mk.type]);
  l.filter(([t]) => !/€|\d$|\)$/.test(t)).forEach(([t]) => eq(camps(lire(t + ', 10 € à 1,85')), camps(lire(t)), t));
  // Une phrase qui s'arrête au milieu d'un nom, pendant qu'on l'écrit : jamais d'erreur.
  l.forEach(([t]) => t.split(' ').forEach((_, n, m) => lire(m.slice(0, n + 1).join(' '))));
  ['Hector de', 'Hector de la', 'Lyon bat de', 'victoire de', 'Odilon Sinner bat Van der'].forEach(t => lire(t));
  // La réponse à « Contre qui joue … ? », dans la forme où l'écran la donne (js/express.js).
  const o = { noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: BK.U.BOOKS, tags: [], unite: 10, bankroll: 1000, auj: '2026-12-29', now: Date.UTC(2026, 11, 29, 18), sport: null };
  const rep = (t, r) => parisDits(BK.Phrase.lire(t, Object.assign({}, o, { impose: { 0: r } })));
  eq([rep('Sinner gagne 10 € à 1,50', { ajout: 'contre Tiziano Berrettini' }), rep('Tiziano Berrettini gagne', { ajout: 'contre Yannick Sinner' }), rep('PSG gagne', { ajout: 'contre Lyon féminines' })],
    ['Tennis | Jannik Sinner - Tiziano Berrettini | winner A @1.5', 'Tennis | Tiziano Berrettini - Jannik Sinner | winner A', 'Football | Paris Saint-Germain féminines - Lyon féminines | res A']);
});

essai('phrase : « les Bleues », « au hand », « les Lions de l\'Atlas » sont la bonne équipe ; au pluriel comme au singulier ; un pari dit de plusieurs noms va à chacun', () => {
  const { lire } = lecteurDePhrases(), l = require('./phrases-equipes'), dire = t => parisDits(lire(t));
  assert.ok(l.length > 100);
  lues(dire, l);
  // Dit tout court, puis avec la mise et la cote ; en capitales ; coupé au milieu d'un mot, pendant qu'on l'écrit.
  const court = r => r.lignes.map(s => [s.sport, s.nomA, s.nomB, s.mk && s.mk.type, s.mk && s.mk.side]);
  l.filter(([t]) => !/€|\d$|1,40/.test(t)).forEach(([t]) => eq(court(lire(t + ', 10 € à 1,85')), court(lire(t)), t));
  l.forEach(([t]) => t.split(' ').forEach((_, n, m) => lire(m.slice(0, n + 1).join(' '))));
  // « Les Lakers perdent », « Lakers perd » : le même pari, pour chaque verbe et chaque sport.
  const V = [['gagnent', 'gagne'], ['perdent', 'perd'], ['ne perdent pas', 'ne perd pas'], ['ne gagnent pas', 'ne gagne pas'], ['s\'imposent', 's\'impose'], ['vont perdre', 'va perdre'], ['perdront', 'perdra'], ['font nul', 'fait nul'], ['mènent à la mi-temps', 'mène à la mi-temps'], ['gagnent de 2', 'gagne de 2']];
  [['les Bleus', 'France'], ['les Lakers', 'Lakers'], ['les Bruins', 'Bruins'], ['les Toulousains', 'Toulouse']].forEach(([n, u]) => V.forEach(([x, y]) => eq(dire(n + ' ' + x + ' 10 € à 2').replace(/^[^|]*/, ''), dire(u + ' ' + y + ' 10 € à 2').replace(/^[^|]*/, ''), n + ' ' + x)));
  // L'un contre l'autre ce soir : « plus de 2,5 buts » est leur match, « plus de 110,5 points » reste pour chacun.
  const soir = lecteur([['Football', 'Ligue 1', 'Paris Saint-Germain', 'Marseille', 6], ['Football', 'Ligue 1', 'Lens', 'Lille', 6], ['Tennis', 'ATP 250', 'Jannik Sinner', 'Casper Ruud', 3], ['Tennis', 'ATP 250', 'Carlos Alcaraz', 'Alexander Zverev', 3], ['Basketball', 'NBA', 'Los Angeles Lakers', 'Boston Celtics', 9], ['Rugby', 'Top 14', 'Toulouse', 'Toulon', 5]]).lire;
  lues(t => parisDits(soir(t)), [
    ['PSG et OM marquent plus de 2,5 buts', 'Football | Paris Saint-Germain - Marseille | total over 2.5'], ['PSG et Lens marquent plus de 2,5 buts', 'Football | Paris Saint-Germain - Marseille | team_total A over 2.5 + Football | Lens - Lille | team_total A over 2.5'],
    ['PSG et OM marquent', 'Football | Paris Saint-Germain - Marseille | btts oui'], ['PSG et OM marquent au moins 1 but', 'Football | Paris Saint-Germain - Marseille | btts oui'],
    ['Sinner et Ruud jouent plus de 22,5 jeux', 'Tennis | Jannik Sinner - Casper Ruud | games_ou over 22.5'], ['Sinner et Ruud vont au 3e set', 'Tennis | Jannik Sinner - Casper Ruud | sets_ou over 2.5'],
    ['Sinner et Alcaraz vont au 3e set', 'Tennis | Jannik Sinner - Casper Ruud | sets_ou over 2.5 + Tennis | Carlos Alcaraz - Alexander Zverev | sets_ou over 2.5'], ['Sinner et Ruud font plus de 8,5 jeux', 'Tennis | Jannik Sinner - Casper Ruud | games_player A over 8.5 + Tennis | Jannik Sinner - Casper Ruud | games_player B over 8.5'],
    ['Lakers et Celtics marquent plus de 110,5 points', 'Basketball | Los Angeles Lakers - Boston Celtics | team_total A over 110.5 + Basketball | Los Angeles Lakers - Boston Celtics | team_total B over 110.5'], ['Toulouse et Toulon marquent plus de 40,5 points', 'Rugby | Toulouse - Toulon | total over 40.5']
  ]);
});

essai('phrase : deux paris côte à côte, sur le même match, séparés par « / » ou « - » ; un pari dit une fois pour plusieurs ; les corners d\'une équipe ou du match', () => {
  const { lire } = lecteurDePhrases(), l = require('./phrases-plusieurs'), dire = t => parisDits(lire(t));
  assert.ok(l.length > 110);
  lues(dire, l);
  // En capitales (sauf un nom qu'elles confondent avec « tu », « ma »), en minuscules, avec la mise et la cote devant ou derrière : les mêmes paris.
  const court = r => r.lignes.map(s => [s.sport, s.nomA, s.nomB, s.mk ? Object.assign({}, s.mk, s.mk.player && { player: s.mk.player.toLowerCase() }) : s.texte.toLowerCase()]);
  l.filter(([t]) => !/ (?:Tu|Ma) /.test(t)).forEach(([t]) => [t.toUpperCase(), t.toLowerCase()].concat(/€|\d$/.test(t) ? [] : [t + ', 10 € à 1,85', '10€ ' + t + ' @1,85']).forEach(x => eq(court(lire(x)), court(lire(t)), x)));
  l.forEach(([t]) => t.split(' ').forEach((_, n, m) => lire(m.slice(0, n + 1).join(' '))));
  // Tout en capitales : un nom inconnu s'écrit comme un nom, un sigle et l'orthographe de l'abonné restent.
  const miens = lecteur([], [['ASPTT', 'Handball'], ['KCORP', 'eSport'], ['GRIVOT', 'Tennis']]).lire, camps = t => miens(t).lignes.map(s => [s.nomA, s.nomB].filter(Boolean).join(' - ')).join(' + ');
  lues(camps, [['TRUCMUCHE - ASPTT 1', 'Trucmuche - ASPTT'], ['BDS - KCORP 1', 'BDS - KCORP'], ['KCORP GAGNE', 'KCORP'], ['GRIVOT GAGNE', 'GRIVOT'], ['grivot gagne', 'GRIVOT'], ['PSG GAGNE', 'Paris Saint-Germain'], ['MOISE KOUAMÉ - LUCA VAN ASSCHE 1', 'Moise Kouamé - Luca Van Assche']]);
  // Les matchs du soir sont connus : chacun le sien, ou leur match à tous les deux.
  const soir = lecteur([['Football', 'Ligue 1', 'Paris Saint-Germain', 'Marseille', 6], ['Football', 'Ligue 1', 'Lens', 'Lille', 6], ['Tennis', 'ATP 250', 'Jannik Sinner', 'Casper Ruud', 3], ['Tennis', 'ATP 250', 'Carlos Alcaraz', 'Alexander Zverev', 3], ['Basketball', 'NBA', 'Los Angeles Lakers', 'Boston Celtics', 9]]).lire;
  const P = 'Football | Paris Saint-Germain - Marseille | ', N = 'Football | Lens - Lille | ', S = 'Tennis | Jannik Sinner - Casper Ruud | ', Z = 'Tennis | Carlos Alcaraz - Alexander Zverev | ';
  lues(t => parisDits(soir(t)), [
    ['PSG et OM plus de 2,5 buts', P + 'total over 2.5'], ['PSG et Lens plus de 2,5 buts', P + 'total over 2.5 + ' + N + 'total over 2.5'],
    ['PSG et OM plus de 9,5 corners', P + 'corners over 9.5'], ['PSG et Lens plus de 9,5 corners', P + 'corners over 9.5 + ' + N + 'corners over 9.5'],
    ['PSG et OM plus de 4,5 corners', P + 'stat_team corners A over 4.5 + ' + P + 'stat_team corners B over 4.5'], ['plus de 4,5 cartons dans le match de Lille', N + 'cards over 4.5'],
    ['PSG et OM 2-1', P + 'score 2-1'], ['PSG et Lens 2-1', P + 'score 2-1 + ' + N + 'score 2-1'], ['PSG ou Lens gagne', 'Football | Paris Saint-Germain | « Paris Saint-Germain ou Lens gagne »'],
    ['PSG marque, OM marque', P + 'team_total A over 0.5 + ' + P + 'team_total B over 0.5'], ['PSG marque, Lens marque', P + 'team_total A over 0.5 + ' + N + 'team_total A over 0.5'],
    ['PSG gagne / Lens gagne', P + 'res A + ' + N + 'res A'], ['PSG gagne - Lens gagne - 2,45 - 10€', P + 'res A + ' + N + 'res A'], ['PSG N', P + 'res X'], ['OM - 1,5 - 1,85 - 10€', P + 'hcp B -1.5 @1.85'],
    ['Sinner et Ruud plus de 22,5 jeux', S + 'games_ou over 22.5'], ['Sinner et Alcaraz plus de 22,5 jeux', S + 'games_ou over 22.5 + ' + Z + 'games_ou over 22.5'],
    ['Ruud gagne 1 set', S + 'win_a_set B'], ['Ruud gagne en 3 sets', S + 'win_sets B 3'], ['Ruud perd moins de 8,5 jeux', S + 'games_player A under 8.5'], ['Sinner gagne le 1er set et Ruud le 2e', S + 'set1 A + ' + S + 'setn B 2'],
    ['Lakers et Celtics plus de 220,5 points', 'Basketball | Los Angeles Lakers - Boston Celtics | total over 220.5']
  ]);
});

essai('phrase : le programme du jour tient les deux équipes, ou deux joueurs du même nom : le bon match, ou « à vérifier »', () => {
  const { lire } = lecteur([['Football', 'Ligue 1', 'Lyon', 'Paris Saint-Germain', 9], ['Football', 'Arkema Première Ligue', 'Lyon (F)', 'Paris Saint-Germain (F)', 3], ['Football', 'Ligue des nations', 'France', 'Espagne', 8],
    ['Football', 'Euro U21', 'France U21', 'Espagne U21', 4], ['Football', 'Euro féminin', 'France (F)', 'Espagne (F)', 5], ['Football', 'Liga F', 'Barcelone (F)', 'Real Madrid (F)', 5], ['Football', 'LaLiga', 'Barcelone', 'Gérone', 6],
    ['Football', 'EFL Trophy', 'Chelsea U21', 'Exeter City', 2], ['Football', 'Premier League', 'Chelsea', 'Arsenal', 7],
    ['Tennis', 'ATP 250', 'Matteo Berrettini', 'Casper Ruud', 6], ['Tennis', 'Challenger', 'Tiziano Berrettini', 'Basile Alcaraz', 2], ['Tennis', 'WTA 500', 'Coco Gauff', 'Iga Swiatek', 3]]);
  const dire = t => lire(t).lignes.map(s => (s.match ? s.match.a + ' - ' + s.match.b : 'pas de match') + ' : ' + (s.mk.side === 'A' ? s.nomA : s.mk.side === 'B' ? s.nomB : s.mk.type) + (s.incertain ? ', à vérifier' : '')).join(' + ');
  lues(dire, [
    ['Lyon bat PSG', 'Lyon - Paris Saint-Germain : Lyon'], ['Ligue 1 : Lyon bat PSG', 'Lyon - Paris Saint-Germain : Lyon'], ['France bat Espagne', 'France - Espagne : France'], ['Barcelone gagne', 'Barcelone - Gérone : Barcelone'],
    ['Lyon féminines bat PSG', 'Lyon (F) - Paris Saint-Germain (F) : Lyon (F)'], ['Foot féminin : Lyon bat PSG', 'Lyon (F) - Paris Saint-Germain (F) : Lyon (F)'], ['PSG - Lyon féminin : Lyon gagne', 'Lyon (F) - Paris Saint-Germain (F) : Lyon (F)'],
    ['D1 Arkema : Lyon bat PSG', 'Lyon (F) - Paris Saint-Germain (F) : Lyon (F)'], ['Lyon bat PSG en Arkema Première Ligue', 'Lyon (F) - Paris Saint-Germain (F) : Lyon (F)'], ['Liga F : Barcelone gagne', 'Barcelone (F) - Real Madrid (F) : Barcelone (F)'],
    ['Ligue des champions féminine : Barcelone bat Real Madrid', 'Barcelone (F) - Real Madrid (F) : Barcelone (F)'], ['Euro féminin : France bat Espagne', 'France (F) - Espagne (F) : France (F)'],
    ['Euro U21 : France bat Espagne', 'France U21 - Espagne U21 : France U21'], ['Euro Espoirs : Espagne bat France', 'France U21 - Espagne U21 : Espagne U21'], ['France U21 gagne', 'France U21 - Espagne U21 : France U21'],
    ['U20 France gagne', 'pas de match : France U20'], ['Chelsea gagne', 'Chelsea - Arsenal : Chelsea'], ['Exeter City gagne', 'Chelsea U21 - Exeter City : Exeter City'], ['Chelsea U21 gagne', 'Chelsea U21 - Exeter City : Chelsea U21'],
    // Un nom de famille seul : la star, à vérifier, quand un autre joueur le porte aussi ce jour-là, ou le porte seul.
    ['Berrettini bat Ruud', 'Matteo Berrettini - Casper Ruud : Matteo Berrettini'], ['Berrettini gagne', 'Matteo Berrettini - Casper Ruud : Matteo Berrettini, à vérifier'], ['Alcaraz gagne', 'Tiziano Berrettini - Basile Alcaraz : Basile Alcaraz, à vérifier'],
    ['Matteo Berrettini gagne', 'Matteo Berrettini - Casper Ruud : Matteo Berrettini'], ['Tiziano Berrettini gagne', 'Tiziano Berrettini - Basile Alcaraz : Tiziano Berrettini'], ['Berrettini bat Alcaraz', 'Tiziano Berrettini - Basile Alcaraz : Tiziano Berrettini'],
    ['Carlos Alcaraz gagne', 'pas de match : Carlos Alcaraz'], ['Gauff gagne', 'Coco Gauff - Iga Swiatek : Coco Gauff'], ['Coco Gauff bat Swiatek', 'Coco Gauff - Iga Swiatek : Coco Gauff'], ['Ludivine Gauff gagne', 'pas de match : Ludivine Gauff']
  ]);
});

essai('pari raconté au tennis, réglé avec les résultats : un joueur peu connu sous son nom entier, jamais le match de la star ; Coco Gauff, « Cori » dans les résultats', async () => {
  const R = sim.resultats(), H = R.recentHistory_v2, W = R.recentHistory_wta, j = sim.jourParis(1).replace(/-/g, '');
  const joue = (L, g, p) => { (L[g] = L[g] || []).push([j, p, 'Nouméa', 'H', '6-4 6-4', 'R16', 1]); (L[p] = L[p] || []).push([j, g, 'Nouméa', 'H', '4-6 4-6', 'R16', 0]); };
  joue(H, 'Basile Alcaraz', 'Tiziano Berrettini'); joue(H, 'Matteo Berrettini', 'Casper Ruud'); joue(W, 'Cori Gauff', 'Oriane Vostrel');
  const { BK, S, U } = await joues({ fichiers: { recentHistory_v2: H, recentHistory_wta: W }, caps: { premium: false, mu: false, acces: false } });
  await BK.Finaux.lire([sim.jourParis(1)]);
  const o = { noms: BK.Noms.index([]), matchs: [], comps: BK.Phrase.competitions([]), livres: U.BOOKS, tags: [], unite: 10, bankroll: 1000, auj: sim.jourParis(1), now: Date.now(), sport: 'Tennis' };
  const regle = async t => {
    const s = BK.Phrase.lire(t, o).lignes[0], b = S.normalizeBet({ id: 'parle001', betDate: sim.jourParis(1), eventDate: sim.jourParis(1), stake: 10, odds: 1.85, status: 'pending', createdAt: Date.now() - 2 * 864e5,
      selections: [{ sport: 'Tennis', event: s.nomB ? s.nomA + ' - ' + s.nomB : s.nomA, pick: BK.Markets.describe(s.mk, s.nomA, s.nomB, 'Tennis').pick, mk: s.mk, date: sim.jourParis(1) }] });
    const p = BK.Liens.relier([b])[0], lie = p ? S.normalizeBet(Object.assign({}, b, p.patch)) : b, q = (await BK.Settle.run([lie])).patches[0];
    return (p ? lie.selections[0].event : 'pas relié') + ' : ' + (q ? q.patch.status : 'en attente');
  };
  eq(await regle('Tiziano Berrettini gagne'), 'Tiziano Berrettini - Basile Alcaraz : lost');
  eq(await regle('Matteo Berrettini gagne'), 'Matteo Berrettini - Casper Ruud : won');
  eq(await regle('Coco Gauff bat Oriane Vostrel'), 'Cori Gauff - Oriane Vostrel : won');
  eq(await regle('Odilon Berrettini gagne'), 'pas relié : en attente');
});

essai('« gagne à la mi-temps et gagne le match » : un pari sur les deux moments, jamais le résultat à la mi-temps seul ; lu pareil sur un ticket importé', () => {
  const { BK } = site(), dit = (t, a, b, sport) => { const m = BK.Markets.parseAny('', t, a || 'Paris SG', b || 'Marseille', sport || 'Football'); return m ? m.type + ' ' + (m.mf || m.side || '') : null; };
  const cas = {
    'Paris SG gagne à la mi-temps et gagne le match': 'ht_ft AA', 'Paris SG gagne la 1re mi-temps et le match': 'ht_ft AA', 'Paris SG mène à la mi-temps et Marseille gagne': 'ht_ft AB',
    'Match nul à la mi-temps et victoire du Paris SG': 'ht_ft XA', 'Match nul à la mi-temps, Paris SG gagne': 'ht_ft XA', 'Paris SG mène à la mi-temps mais perd le match': 'ht_ft AB',
    // Un seul moment, ou un autre pari.
    'Paris SG gagne à la mi-temps': 'ht_res A', 'Match nul à la mi-temps': 'ht_res X', 'Paris SG gagne la 2e mi-temps': 'per_res A', 'Paris SG gagne les deux mi-temps': 'win_both A',
    // Deux conditions que le site ne sait pas régler ensemble : en toutes lettres, jamais une seule des deux.
    'Paris SG gagne la 2e mi-temps et le match': null, 'Paris SG gagne à la mi-temps et ne perd pas': null, 'Paris SG gagne à la mi-temps et plus de 2,5 buts': null
  };
  Object.keys(cas).forEach(t => assert.equal(dit(t), cas[t], t));
  eq(['Lakers mène à la mi-temps et gagne', 'Lakers gagne le 1er quart-temps', 'Lakers gagne le 1er quart-temps et le match'].map(t => dit(t, 'Lakers', 'Celtics', 'Basketball')), ['ht_ft AA', 'per_res A', null]);
});

essai('phrase : « gagné », « perdu » disent le résultat, pas un pari de plus ; la mise reste la mise', () => {
  const { lire } = lecteurDePhrases(), dit = t => { const r = lire(t); return [r.lignes.length, r.statut || null, r.mise, r.lignes[0].odds || r.cote]; };
  eq(['LeBron 25+ gagné 10 € à 1,85', 'Sinner perdu 10 € à 1,85', 'PSG gagne 10 € à 1,85', 'je mets 10 € sur Dembélé qui marque cote 2,10', 'Hakimi carton jaune gagné 5 € à 4'].map(dit),
    [[1, 'won', 10, 1.85], [1, 'lost', 10, 1.85], [1, null, 10, 1.85], [1, null, 10, 2.1], [1, 'won', 5, 4]]);
});

essai('phrase : le jour du match ; « +1,5 Marseille » n\'est pas le 5 mars', () => {
  const { lire } = lecteurDePhrases(), cas = { 'Lens gagne le 5 mars': '2027-03-05', 'Lens gagne 5 mars 2027': '2027-03-05', 'Lens gagne 12 janvier': '2027-01-12', 'Lens gagne le 3 janv. 10 € à 1,50': '2027-01-03', 'Lens gagne le 1er décembre': '2026-12-01',
    'Lens gagne 15 déc': '2026-12-15', 'Lens gagne le 8 février 10 €': '2027-02-08', 'Lens gagne 30 sept 1,50': '2026-09-30', 'Lens gagne 02/01': '2027-01-02',
    'Arsenal +1,5 Marseille gagne': null, 'Arsenal +1,5, Marseille gagne 10 € à 3': null, 'Arsenal 2-1 Marseille gagne': null, 'Sinner 2-1 Novak gagne': null, 'Lens +1,5 Martinez buteur': null, 'Nantes -1 Auxerre gagne': null, 'Liverpool -1 Mbappé buteur': null };
  Object.keys(cas).forEach(t => assert.equal(lire(t).jour || null, cas[t], t));
});

essai('phrase : le sport où les deux noms existent, même quand le premier est plus connu ailleurs', () => {
  const { lire, ecrire } = lecteurDePhrases();
  const cas = { 'Rangers battent Bruins': 'Hockey | New York Rangers - Boston Bruins | res A', 'Panthers gagnent contre Saints': 'Football US | Carolina Panthers - New Orleans Saints | winner A', 'Rangers - Bruins prolongation': 'Hockey | New York Rangers - Boston Bruins | overtime oui',
    'Ramos plus de 9,5 points contre Toulon': 'Rugby | Toulon | p_pts Thomas Ramos over 9.5', 'Lens - Nice : Lens gagne': 'Football | Lens - Nice | res A' };
  Object.keys(cas).forEach(t => { const s = lire(t).lignes[0], n = s.nomA + (s.nomB ? ' - ' + s.nomB : ''); assert.equal([s.sport, n, ecrire(s.mk)].join(' | '), cas[t], t); });
});

essai('phrase : un total de 155 points, un handicap de 4,5 : pas du foot, même entre deux villes que le foot connaît mieux', () => {
  const { lire, ecrire } = lecteurDePhrases();
  const cas = { 'Venise - Tenerife : plus de 155,5 points': 'Basketball | Venise - Tenerife | total over 155.5', 'Milan - Paris : plus de 160,5': 'Basketball | Milan - Paris | total over 160.5', 'Monaco - Paris : Paris -4,5': 'Basketball | Monaco - Paris | hcp B -4.5',
    'PSG - Nantes : PSG -4,5': 'Handball | Paris Saint-Germain - Nantes | hcp A -4.5', 'Toulouse - Montpellier : Toulouse -7,5': 'Rugby | Toulouse - Montpellier | hcp A -7.5', 'Tours - Chaumont plus de 180,5 points': 'Volleyball | Tours - Chaumont | pts_ou over 180.5',
    'PSG - Dieppe : PSG -4,5': 'Football | Paris Saint-Germain - Dieppe | hcp A -4.5', 'PSG - Nantes : PSG -1,5': 'Football | Paris Saint-Germain - Nantes | hcp A -1.5', 'Monaco - Paris : Paris gagne': 'Football | Monaco - Paris Saint-Germain | res B',
    'Besiktas - Efes : Efes gagne': 'Basketball | Besiktas - Anadolu Efes | winner B', 'Besiktas - Galatasaray : Besiktas gagne': 'Football | Besiktas - Galatasaray | res A', 'Djokovic plus de 185 km/h au service': 'Tennis | Novak Djokovic | ' };
  Object.keys(cas).forEach(t => { const s = lire(t).lignes[0], n = s.nomA + (s.nomB ? ' - ' + s.nomB : ''); assert.equal([s.sport, n, s.mk ? ecrire(s.mk) : null].join(' | '), cas[t], t); });
});

essai('phrase : « 1H », « 2H », « MT », « HT/FT » en majuscules sont une mi-temps ; « à 1h », « demain 1H » restent une heure', () => {
  const { lire, ecrire } = lecteurDePhrases(), dit = t => { const s = lire(t).lignes[0]; return s.mk && ecrire(s.mk) + (s.mk.mf ? ' ' + s.mk.mf : ''); };
  const cas = { 'Chiefs - Broncos 1H Chiefs': 'ht_res A', 'Chiefs - Broncos, 1H plus de 23,5 points': 'ht_total over 23.5', 'Lakers - Celtics 1H Lakers -4,5': 'per_hcp h1 A -4.5', 'Lakers - Celtics 2H plus de 110,5': 'per_total h2 over 110.5',
    'PSG - Lyon : MT Lyon': 'ht_res B', 'PSG - Lyon MT nul': 'ht_res X', 'PSG - Lyon, Lyon à la MT': 'ht_res B', 'PSG - Lyon MT plus de 0,5 but': 'ht_total over 0.5', 'PSG - Lyon demain 21h MT PSG': 'ht_res A',
    'PSG - Lyon HT/FT Paris/Nul': 'ht_ft AX', 'PSG - Lyon MT/FT Paris/Paris': 'ht_ft AA',
    'PSG - Lyon à 1h Lyon': 'res B', 'PSG - Lyon demain 1H Lyon': 'res B', 'Sinner - Ruud demain 1h Sinner': 'winner A', 'Kiel - MT Melsungen : MT Melsungen gagne': 'res B',
    // « 2e mi-temps plus de 1,5 but » : un total, pas « la mi-temps avec le plus de buts ».
    'PSG - Lyon 2e mi-temps plus de 1,5 but': 'per_total h2 over 1.5', 'Lakers - Celtics 2e mi-temps plus de 110,5 points': 'per_total h2 over 110.5', 'Toulouse - Toulon 2e mi-temps plus de 22,5': 'per_total h2 over 22.5' };
  Object.keys(cas).forEach(t => assert.equal(dit(t), cas[t], t));
});

essai('noms : les clubs d\'Euroligue et d\'Eurocoupe se retrouvent comme les écrivent les tickets, sans se confondre', () => {
  const { BK } = site(), P = BK.Prog;
  const memes = { 'Umana Reyer Venice': ['Venise', 'Reyer Venise', 'Reyer Venezia', 'Umana Reyer Venezia'], 'U-BT Cluj-Napoca': ['Cluj', 'U Cluj', 'Cluj-Napoca', 'Universitatea Cluj'], 'Aris Thessaloniki': ['Aris', 'Aris Salonique'],
    'PAOK Thessaloniki': ['PAOK', 'PAOK Salonique'], 'London Lions': ['Londres', 'London'], 'Kids&Us Manresa': ['Manresa', 'BAXI Manresa'], 'La Laguna Tenerife': ['Tenerife', 'Lenovo Tenerife', 'CB Canarias'], 'Le Mans Sarthe Basket': ['Le Mans', 'MSB'],
    'Cosea JL Bourg-en-Bresse': ['Bourg', 'JL Bourg', 'Bourg-en-Bresse'], 'Dolomiti Energia Trento': ['Trente', 'Trento', 'Aquila Trento'], 'BOSNA BH Telecom Sarajevo': ['Bosna', 'KK Bosna'], 'Skyliners Frankfurt': ['Francfort', 'Fraport Skyliners'],
    'Maxima Roma': ['Maxima Rome', 'Rome'], 'Roma Basketball': ['Roma Basket', 'Rome'], 'Olimpia Milan': ['EA7 Emporio Armani Milan', 'Olimpia Milano'], 'Dubaï': ['Dubai Basketball'], 'Besiktas': ['Besiktas Istanbul'] };
  const tous = Object.keys(memes);
  tous.forEach(club => memes[club].forEach(dit => {
    assert.ok(P.memeCamp(dit, club), dit + ' = ' + club);
    if (dit !== 'Rome') eq(tous.filter(x => P.memeCamp(dit, x)), [club], dit + ' : lui seul');      // « Rome » : les deux clubs de la ville, l'adversaire tranche
  }));
});

essai('phrase : « Q1 », « 2e QT », « MT1 », « P3 » sont un morceau du match ; au tennis, « Q1 » est un tour', () => {
  const { lire, ecrire } = lecteurDePhrases(), dit = t => ecrire(lire(t).lignes[0].mk);
  eq([dit('Lakers - Celtics : Q1 plus de 55,5 points'), dit('Lakers - Celtics : Q1 Lakers'), dit('Lakers - Celtics 1er QT plus de 55,5 points'), dit('Lakers - Celtics Q3 Celtics -2,5'), dit('Lakers - Celtics : H1 plus de 110,5 points'), dit('Rangers - Bruins P1 plus de 1,5 buts'), dit('PSG - Lyon MT1 plus de 1,5 buts'), dit('Sinner - Ruud Q1 : Sinner gagne')],
    ['per_total q1 over 55.5', 'per_res q1 A', 'per_total q1 over 55.5', 'per_hcp q3 B -2.5', 'ht_total over 110.5', 'ht_total over 1.5', 'ht_total over 1.5', 'winner A']);
});

essai('phrase : ce qui n\'est pas dit se demande, rien ne s\'invente ; les réponses de l\'écran complètent la phrase', () => {
  const { lire, dire } = lecteur(), manque = t => brut(lire(t).manque);
  assert.deepEqual(manque('sinner bat ruud'), ['cote', 'mise', 'livre']);
  assert.deepEqual(manque('sinner - ruud 1,85 20€ winamax'), ['choix'], 'deux camps, aucun choix : on demande');
  assert.deepEqual(manque('psg gagne 20€ 1,5 winamax'), ['adversaire']);
  assert.deepEqual(manque('mbappé 20€ 1,5 winamax'), ['pari']);
  assert.deepEqual(manque('20€ à 1,85 chez winamax'), ['match']);
  assert.equal(lire('sinner - ruud 1,85 20€').lignes[0].deduit, true);
  // Le site répond à la place de la phrase : le camp, l'adversaire, le joueur, le sport.
  const avec = (t, x) => dire(t, { impose: { 0: x } });                       // la forme que l'écran envoie : { numéro du bout : sa réponse }
  assert.equal(avec('sinner - ruud 1,85 20€', { choix: 'B' }), 'Tennis | Jannik Sinner – Casper Ruud | Casper Ruud | 1.85 || 20');
  assert.equal(avec('om - psg 3,2 20€', { choix: 'X' }), 'Football | Marseille – Paris Saint-Germain | Match nul | 3.2 || 20');
  assert.equal(avec('psg gagne 20€ 1,5', { ajout: 'contre lyon' }), 'Football | Paris Saint-Germain – Lyon | Paris Saint-Germain | 1.5 || 20');
  assert.equal(avec('victoire contre ruud 20€ 1,5', { avant: 'sinner' }), 'Tennis | Jannik Sinner – Casper Ruud | Jannik Sinner | 1.5 || 20');
  assert.equal(avec('mbappé 20€ 2,5', { ajout: 'buteur' }), 'Football | ? – ? | Kylian Mbappé buteur | 2.5 || 20');
  assert.deepEqual(brut(lire('toulouse gagne 20€ 1,5').lignes[0].sports.slice(0, 2)), ['Football', 'Rugby'], 'foot ou rugby : on propose');
  assert.equal(avec('toulouse gagne 20€ 1,5', { sport: 'Rugby' }), 'Rugby | Toulouse – ? | Toulouse | 1.5 || 20');
  // Sans unité réglée, « 2 u » n'est pas converti.
  assert.deepEqual([lire('sinner bat ruud 2u 1,5', { unite: 0 }).mise, lire('sinner bat ruud 2u 1,5', { unite: 0 }).unites], [null, 2]);
});

essai('phrase : le match du programme est retrouvé, même mal entendu ou à l\'envers ; pas un autre jour, pas un match fini', () => {
  const { dire, lire } = lecteur([['Tennis', 'Paris Indoor', 'Lucas Martin', 'Paolo Rossi', 2, { mu: 1 }], ['Football', 'Ligue 1', 'Paris Saint Germain', 'Marseille', 26], ['Football', 'Ligue 1', 'Lens', 'Nantes', -30, { done: true }], ['Rugby', 'Top 14', 'Toulouse', 'La Rochelle', 3]]);
  lues(dire, [
    ['martin bat rossi 20€ 1,85', 'Tennis | Lucas Martin – Paolo Rossi ✓ | Lucas Martin | 1.85 || 20'],
    ['rossi bat martin 20€ 1,85', 'Tennis | Lucas Martin – Paolo Rossi ✓ | Paolo Rossi | 1.85 || 20'],
    ['rossi - martin plus de 22,5 jeux 20€ 1,85', 'Tennis | Lucas Martin – Paolo Rossi ✓ | Plus de 22,5 jeux | 1.85 || 20'],
    ['martin bat rosier 20€ 1,85', 'Tennis | Lucas Martin – Paolo Rossi ✓ | Lucas Martin | 1.85 || 20'],
    ['psg gagne 20€ 1,5', 'Football | Paris Saint Germain – Marseille ✓ | Paris Saint Germain | 1.5 || 20'],
    ['toulouse gagne 20€ 1,5', 'Rugby | Toulouse – La Rochelle ✓ | Toulouse | 1.5 || 20'],
    ['hier psg bat om 20€ 1,5', 'Football | Paris Saint-Germain – Marseille | Paris Saint-Germain | 1.5 || 20 2026-12-21'],
    ['lens bat nantes 20€ 1,5', 'Football | Lens – Nantes | Lens | 1.5 || 20'],
    ['lens bat nantes 20€ 1,5 gagné', 'Football | Lens – Nantes ✓ | Lens | 1.5 || 20 won']
  ]);
  // Le nom corrigé se dit ; l'ordre de la phrase n'est pas celui du programme.
  assert.deepEqual(brut(lire('martin bat rosier 20€ 1,85').lignes[0].corrige), [{ dit: 'rosier', nom: 'Paolo Rossi' }]);
  const s = lire('rossi - martin 20€ 1,85').lignes[0];
  assert.deepEqual([s.envers, s.deduit, s.nomA], [true, true, 'Lucas Martin']);
});

essai('noms : une faute de frappe se corrige, un autre nom ne se remplace pas sans le dire ; l\'orthographe de l\'abonné d\'abord', () => {
  const { BK, lire, dire } = lecteur([], [['PSG', 'Football']]);
  const N = BK.Noms;
  assert.ok(['roud', 'rud', 'ruud', 'casper'].every(x => N.pareil(x, 'Casper Ruud')));
  assert.ok(N.pareil('sinenr', 'Jannik Sinner') && N.pareil('djok', 'Novak Djokovic') && N.pareil('bayer munich', 'Bayern Munich'));
  assert.ok(!N.pareil('muller', 'Alex Miller') && !N.pareil('rosier', 'Paolo Rossi') && N.plausible('rosier', 'Paolo Rossi') && !N.plausible('ruud', 'Paolo Rossi'));
  assert.equal(N.ecart('sinenr', 'sinner', 2), 1, 'deux lettres échangées : une faute');
  const s = lire('tsitsipas bat alcarez 20€ 1,85').lignes[0];
  assert.deepEqual([s.nomB, s.incertain], ['Carlos Alcaraz', false]);
  const t = lire('titipas bat alcaraz 20€ 1,85').lignes[0];
  assert.deepEqual([t.nomA, t.incertain, brut(t.corrige)], ['Stefanos Tsitsipas', true, [{ dit: 'titipas', nom: 'Stefanos Tsitsipas' }]]);
  assert.match(dire('om bat psg 20€ 1,85'), /Marseille – PSG/, 'écrit comme l\'abonné l\'a déjà noté');
});

essai('un seul nom suffit pour noter un pari (« Sinner gagne », « Mbappé buteur ») : libellé, statistiques et règlement d\'un geste', async () => {
  const { BK } = site(), S = BK.Store, ajoute = (sel, o) => S.addBet(Object.assign({ stake: 10, bookmaker: 'Winamax', selections: [Object.assign({ odds: 2 }, sel)] }, o));
  await S.boot(null);
  const a = ajoute({ sport: 'Tennis', event: 'Jannik Sinner', mk: { type: 'winner', side: 'A' } }), b = ajoute({ sport: 'Football', event: '', mk: { type: 'p_goal', player: 'Kylian Mbappé' } }), c = ajoute({ sport: 'Football', event: 'Lyon', mk: { type: 'dc', dc: '1X' } });
  assert.deepEqual([a, b, c].map(x => [x.selections[0].market, x.selections[0].pick.replace(/\u00a0/g, ' ')]), [['Vainqueur du match', 'Jannik Sinner'], ['Buteur', 'Kylian Mbappé buteur'], ['Double chance', 'Lyon ou nul']]);
  // Un pari qui parle de l'adversaire a besoin de son nom.
  assert.deepEqual(['winner', 'res', 'p_goal'].map(type => BK.Markets.seul({ type, side: 'A', player: 'Kylian Mbappé' }, 'Football')), [true, true, true]);
  assert.equal(BK.Markets.seul({ type: 'winner', side: 'B' }, 'Tennis'), false);
  assert.equal(BK.Markets.seul({ type: 'winner', side: 'A' }, 'F1'), false, '« Grand Prix de Monaco » n\'est pas un camp');
  S.updateBet(a.id, { status: 'won' });
  assert.equal(S.state.bets.find(x => x.id === a.id).status, 'won');
  assert.equal(BK.Stats.campJoue(S.state.bets.find(x => x.id === a.id).selections[0]), 'Jannik Sinner');
});

essai('analyse : les écritures d\'un même nom ne font qu\'une ligne (« PSG », « Paris SG » ; « Sinner », « J. Sinner »), jamais deux équipes confondues', async () => {
  const { BK } = site(), S = BK.Store, ST = BK.Stats;
  await S.boot(null);
  const pose = (sport, noms, mk) => noms.forEach(n => S.addBet({ stake: 10, status: 'won', betDate: '2026-12-01', selections: [{ sport, event: n + ' - Autre', mk: mk || { type: 'winner', side: 'A' }, odds: 2 }] }));
  pose('Football', ['PSG', 'PSG', 'Paris SG', 'Paris Saint-Germain', 'Manchester United', 'Manchester City', 'Manchester', 'France', 'France Espoirs'], { type: 'res', side: 'A' });
  pose('Tennis', ['Jannik Sinner', 'Jannik Sinner', 'Sinner', 'J. Sinner', 'Cerundolo', 'F. Cerundolo', 'J. Cerundolo', 'Herbert / Mahut', 'Herbert']);
  const lignes = sport => brut(ST.favAxe(S.state, sport, 'who', 'n').rows.map(r => r.key + ' ' + r.n)).sort();
  assert.deepEqual(lignes('Football'), ['France 1', 'France Espoirs 1', 'Manchester 1', 'Manchester City 1', 'Manchester United 1', 'PSG 4']);
  assert.deepEqual(lignes('Tennis'), ['Cerundolo 1', 'F. Cerundolo 1', 'Herbert / Mahut 1', 'Herbert 1', 'J. Cerundolo 1', 'Jannik Sinner 4']);
  // « Voir dans l'historique » : exactement les paris de la ligne.
  const psg = ST.favAxe(S.state, 'Football', 'who', 'n').rows.find(r => r.key === 'PSG');
  assert.equal(S.state.bets.filter(ST.favFiltre(S.state, 'Football', 'who', psg.k)).length, 4);
  assert.deepEqual(brut(ST.parNom(S.state.bets).filter(g => g.l.length > 1).map(g => [g.nom, g.sport, g.l.length])).sort(), [['Jannik Sinner', 'Tennis', 4], ['PSG', 'Football', 4]]);
});

/* ── MatchUp : relevés du match gardés avec le pari ───────────────────────── */
/** Une carte du programme, telle que MatchUp l'envoie à un compte Premium. */
const carteMu = o => Object.assign({ id: 'M1', pa: 'Lucas Martin', pb: 'Paolo Rossi', tournament: 'La Paz 2 (Bolivia) - Qualification', country: 'Bolivia', surface: 'Clay', indoor: false,
  level: 'CH', tierCode: 'C', round: 'Q1', commence: '2026-12-23T15:00:00.000Z', oa: 1.85, ob: 1.95, altitude: 3232, prediction: { probA: 0.55, probB: 0.45, eloA: 1500, eloB: 1520, eloProbA: 0.47 },
  detailA: { elo: 1512.8, eloSurf: 1534.8, form: 0.69 }, detailB: { elo: 1601.2, form: 0.73 }, idxA: { srv: 29 }, idxB: { srv: 25 }, h2hDetail: { matches: 5, winsA: 0, winsB: 5 } }, o);
const RELEVES = ['alt', 'speed', 'elo', 'form', 'srv', 'h2h'];

essai('MatchUp : ce que la carte mesure part avec le pari (altitude, Elo de la surface, forme, service, face-à-face), rien d\'inventé', () => {
  const { BK } = site(), photo = o => brut(BK.MU.snapshot(BK.MU.normalize(carteMu(o), 'atp'))), six = o => { const m = photo(o); return RELEVES.map(k => m[k]); };
  assert.deepEqual(six(), [3232, null, [1535, 1601], [0.69, 0.73], [29, 25], [0, 5]]);
  assert.deepEqual(photo({ h2hDetail: null }).h2h, [0, 0], 'aucun match entre eux : première rencontre');
  // Un joueur que MatchUp connaît mal : son côté reste vide.
  assert.deepEqual(six({ detailB: {}, idxB: null, prediction: {}, altitude: null, h2hDetail: null }), [null, null, [1535, null], [0.69, null], [29, null], [0, 0]]);
  // Carte réduite (compte sans Premium) : aucun de ces champs n'arrive, rien n'est écrit.
  const nu = { premium_locked: true, altitude: undefined, prediction: undefined, detailA: undefined, detailB: undefined, idxA: undefined, idxB: undefined, h2hDetail: undefined };
  assert.deepEqual(six(nu), [null, null, null, null, null, null]);
  assert.equal(photo(nu).full, false);
});

essai('MatchUp : vitesse du court — le bon tournoi et lui seul, jamais une mesure trop faible, les paliers de MatchUp ; fichier public lu une fois', async () => {
  const atp = { 'La Paz': { speedIndex: 59, speedIndexUnified: 59 }, 'La Paz 2': { speedIndex: 45, speedIndexUnified: 45 }, 'Trnava 2': { speedIndexUnified: 77 }, 'Rolex Paris Masters': { speedIndex: 70, speedIndexUnified: 62.4 },
    Vienne: { speedIndex: 3 }, 'Next Gen ATP Finals - Reggio Calabria': { speedIndex: 78 }, Hersonissos: { speedIndex: 0, speedIndexUnified: 5 } };
  const { BK, envois } = site((m, c, url) => ({ status: 200, data: /_wta/.test(url) ? { Linz: { speedIndex: 55 } } : atp })), v = (nom, src) => BK.MU.vitesse(nom, src || 'atp');
  assert.equal(v('La Paz 2'), null, 'rien de lu, rien de dit');
  await Promise.all([BK.MU.vitesses(), BK.MU.vitesses()]);
  await BK.MU.vitesses();
  assert.equal(envois.length, 2);
  assert.ok(envois.every(e => !e.jeton), 'fichiers publics : aucun jeton n\'est envoyé');
  assert.deepEqual(['La Paz 2 (Bolivia) - Qualification', 'La Paz (Bolivia)', 'La Paz 3', 'Trnava', 'ATP Rolex Paris Masters 1000', 'Vienne', 'Reggio Calabria', 'Hersonissos', 'Hersonissos 2', 'Linz', ''].map(x => v(x)),
    [45, 59, null, null, 62, null, 78, 5, null, null, null]);
  assert.deepEqual([v('WTA Linz', 'wta'), v('La Paz', 'wta')], [55, null]);
  assert.deepEqual([100, 75, 74, 60, 59, 40, 39, 20, 19, 0, null].map(BK.MU.vitesseNom), ['très rapide', 'très rapide', 'rapide', 'rapide', 'moyen', 'moyen', 'lent', 'lent', 'très lent', 'très lent', '']);
  // MatchUp injoignable : la vitesse reste inconnue, sans erreur.
  const k = site(() => ({ status: 503, data: {} }));
  await k.BK.MU.vitesses();
  assert.equal(k.BK.MU.vitesse('La Paz', 'atp'), null);
});

essai('MatchUp : un refus passager est relu une fois ; un circuit muet garde ses matchs et se dit ; relu plus tôt que d\'habitude, jamais en boucle', async () => {
  let refus = {}, code = 0, vide = false;
  const nouveau = () => {
    const s = site((m, c, url) => {
      const f = /data\/(\w+)/.exec(url)[1];
      if (refus[f] > 0) { refus[f]--; if (code) return { status: code, data: {} }; throw new TypeError('Failed to fetch'); }
      return { status: 200, data: vide ? [] : f === 'matches' ? [carteMu()] : f === 'matches_wta' ? [carteMu({ id: 'W1', pa: 'Anna Keller', pb: 'Mia Dubois', tournament: 'WTA Linz', catTier: 'WTA' })] : {} };
    });
    s.BK.Auth.premium = true;
    s.ctx.setTimeout = (f, ms) => setTimeout(f, Math.min(ms, 5));
    s.n = f => s.envois.filter(e => e.url.includes('/' + f + '?')).length;
    s.st = s.BK.MU.state;
    s.vu = () => [s.st.cards.map(c => c.src).sort().join(' '), s.st.muets.join(' '), s.st.errors.length];
    return s;
  };
  const a = nouveau();
  refus = { matches: 1 };
  await a.BK.MU.load();
  assert.deepEqual(a.vu(), ['atp wta', '', 0], 'relu dans la foulée');
  assert.deepEqual([a.n('matches'), a.n('matches_wta')], [2, 1]);
  // Refusé deux fois : ses derniers matchs restent, et on sait qui manque.
  refus = { matches: 2 }; code = 503;
  await a.BK.MU.load(true);
  assert.deepEqual(a.vu(), ['atp wta', 'atp', 1]);
  await a.BK.MU.load();
  assert.equal(a.n('matches'), 4, 'pas relu tout de suite');
  a.st.at -= 31e3;
  await a.BK.MU.load();
  assert.deepEqual(a.vu(), ['atp wta', '', 0]);
  assert.equal(a.n('matches'), 5, 'relu au bout de 30 secondes');
  a.st.at -= 31e3;
  await a.BK.MU.load();
  assert.equal(a.n('matches'), 5, 'complet : bon pour cinq minutes');
  // Rien de connu : l'autre circuit s'affiche seul, et c'est dit.
  const b = nouveau();
  refus = { matches_wta: 9 };
  await b.BK.MU.load();
  assert.deepEqual(b.vu(), ['atp', 'wta', 1]);
  // Un vrai refus (droits, adresse) ne se retente pas.
  const c = nouveau();
  refus = { matches: 9 }; code = 403;
  await c.BK.MU.load();
  assert.deepEqual([c.n('matches'), c.vu()], [1, ['wta', 'atp', 1]]);
  // Aucun match nulle part : une lecture, pas une à chaque affichage.
  const d = nouveau();
  refus = {}; vide = true;
  await d.BK.MU.load(); await d.BK.MU.load();
  assert.deepEqual([d.n('matches'), d.vu()], [1, ['', '', 0]]);
});

essai('MatchUp : le tour se lit en français, celui du circuit ITF compris ; un pari noté avant qu\'on le reconnaisse se range quand même', () => {
  const { BK } = site(), { roundLabel: L, roundGroup: G } = BK.MU;
  const VOULU = { 'First': ['1er tour', 'Premiers tours'], 'Second': ['2e tour', 'Premiers tours'], 'Third round': ['3e tour', 'Premiers tours'], 'RR': ['Poule', 'Poules'], 'Rubber 2': ['Match 2', 'Poules'],
    'Q3': ['Qualif. T3', 'Qualifications'], 'ATP Almaty - Semi-finals': ['Demi-finale', 'Demies'], '1/4': ['Quart de finale', 'Quarts'], 'La Paz 2 - Final': ['Finale', 'Finale'], 'R16': ['8e de finale', 'Premiers tours'], '': ['', 'Tour inconnu'] };
  Object.keys(VOULU).forEach(r => eq([L(r), G(r)], VOULU[r], r));
  ['1er tour', 'Demi-finale', 'Quart de finale', 'Finale', 'Poule'].forEach(r => eq(L(r), r, 'déjà en français : ' + r));
  const pari = (round, roundGroup) => ({ selections: [{ mu: { full: true, round, roundGroup }, mk: { type: 'winner', side: 'A' } }] });
  eq(['First', 'Demi-finale'].map((r, i) => BK.Stats.key(pari(r, ['Tour inconnu', 'Demies'][i]), 'muRound')), ['Premiers tours', 'Demies']);
});

essai('MatchUp : ce qui manquait au pari se complète (le court pendant trois semaines, les joueurs avant le match), ce qui est relevé ne bouge plus', async () => {
  const { BK } = site((m, c, url) => ({ status: 200, data: /_wta/.test(url) ? {} : { 'La Paz 2': { speedIndexUnified: 45 } } })), S = BK.Store, MU = BK.MU, U = BK.U, auj = U.today();
  await S.boot(null);
  const photo = o => Object.assign(brut(MU.snapshot(MU.normalize(carteMu(), 'atp'))), { day: auj }, o);
  const ajoute = (mu, o) => S.addBet(Object.assign({ stake: 10, bookmaker: 'Winamax', selections: [{ odds: 1.85, mk: { type: 'winner', side: 'A' }, mu }] }, o)).id;
  const lu = id => S.state.bets.find(b => b.id === id), vit = id => lu(id).selections[0].mu.speed;
  const l = [ajoute(photo()), ajoute(photo({ day: U.addDays(auj, -21) }), { status: 'won', manualLock: true }), ajoute(photo({ day: U.addDays(auj, -22) })), ajoute(photo({ speed: 51 })), ajoute(photo({ full: false })), ajoute(photo({ tournament: 'Lyon' }))];
  assert.ok(MU.sansVitesse(S.state.bets));
  assert.equal(MU.completerVitesses(S.state.bets).length, 0, 'rien de lu encore');
  await MU.vitesses();
  assert.equal(S.applyPatches(MU.completerVitesses(S.state.bets), true), 2);
  assert.deepEqual(l.map(vit), [45, 45, null, 51, null, null]);
  assert.deepEqual([lu(l[1]).status, lu(l[1]).manualLock, brut(lu(l[1]).selections[0].mu.elo)], ['won', true, [1535, 1601]]);
  assert.equal(MU.completerVitesses(S.state.bets).length, 0, 'une fois posée, elle ne change plus');
  assert.equal(S.applyPatches([{ id: l[1], patch: { status: 'lost' } }]), 0, 'un pari réglé à la main reste réglé à la main');
  // Pari d'avant ces relevés, match au programme : tout se complète avant le coup d'envoi, seulement le lieu après.
  const vieux = o => { const m = photo(o); RELEVES.forEach(k => { if (!(o && k in o)) delete m[k]; }); return m; }, H = 3600e3;
  const refait = (mu, start) => { MU.state.cards = [Object.assign(MU.normalize(carteMu(), 'atp'), { start, speed: 45 })];
    const p = MU.refreshFromSlate([{ id: 'x', status: 'pending', selections: [{ result: 'pending', mu }] }])[0]; return p ? RELEVES.map(k => brut({ v: p.patch.selections[0].mu[k] }).v) : null; };
  assert.deepEqual(refait(vieux(), Date.now() + H), [3232, 45, [1535, 1601], [0.69, 0.73], [29, 25], [0, 5]]);
  assert.deepEqual(refait(vieux({ elo: [1, 2] }), Date.now() + H)[2], [1, 2], 'déjà relevé au moment du pari : il reste');
  assert.deepEqual(refait(vieux(), Date.now() - H), [3232, 45, undefined, undefined, undefined, undefined]);
});

essai('MatchUp : tes paris par vitesse, altitude, écart d\'Elo, forme, service et face-à-face, vus de ton joueur', () => {
  const { BK } = site(), ST = BK.Stats, A = { type: 'winner', side: 'A' }, B = { type: 'winner', side: 'B' }, T = { type: 'games_ou', ou: 'over', line: 22.5 };
  const pari = (mu, mk, i) => ({ id: 'b' + (i || 0), status: 'won', stake: 10, totalOdds: 2, betType: 'simple', eventDate: '2026-12-01', selections: [{ odds: 2, result: 'won', sport: 'Tennis', mk: mk || A, mu: Object.assign({ pa: 'A', pb: 'B', full: true }, mu) }] });
  const g = (dim, mu, mk) => ST.cles(pari(mu, mk), dim).join();
  assert.deepEqual([75, 60, 40, 20, 0, null].map(speed => g('muSpeed', { speed })), ['Court très rapide', 'Court rapide', 'Court moyen', 'Court lent', 'Court très lent', 'Vitesse inconnue']);
  assert.deepEqual([0, 499, 500, 1000, 2000, null].map(alt => g('muAlt', { alt }).replace(/ \(.*/, '')), ['En plaine', 'En plaine', 'Altitude modérée', 'Haute altitude', 'Très haute altitude', 'Altitude inconnue']);
  const elo = (a, b, mk) => g('muElo', { elo: [a, b] }, mk).replace(/ \(.*/, '');
  assert.deepEqual([elo(1700, 1550), elo(1700, 1551), elo(1600, 1550), elo(1600, 1551), elo(1550, 1600), elo(1550, 1700), elo(1700, 1550, B), elo(1600, null)],
    ['Elo très supérieur', 'Elo supérieur', 'Elo supérieur', 'Elo proches', 'Elo inférieur', 'Elo très inférieur', 'Elo très inférieur', 'Elo inconnu']);
  assert.deepEqual([[0.74, 0.67], [0.73, 0.67], [0.67, 0.74]].map(form => g('muForm', { form })), ['Ton joueur plus en forme', 'Formes proches', 'L\'adversaire plus en forme']);
  assert.deepEqual([[60, 50], [59, 50], [50, 60]].map(srv => g('muServe', { srv }, B)), ['L\'adversaire sert mieux', 'Services proches', 'Ton joueur sert mieux']);
  assert.deepEqual([[2, 1], [1, 1], [0, 0], null].map(h2h => g('muH2H', { h2h }, B)), ['L\'adversaire mène les face-à-face', 'Face-à-face à égalité', 'Première rencontre', 'Face-à-face inconnu']);
  // Un total n'a pas de « ton joueur » ; le court, lui, compte.
  const plein = { speed: 45, alt: 35, elo: [1700, 1500], form: [0.7, 0.5], srv: [60, 40], h2h: [2, 1] };
  assert.deepEqual(['muElo', 'muForm', 'muServe', 'muH2H'].map(d => g(d, plein, T)), Array(4).fill('Marché sans côté (totaux…)'));
  assert.equal(g('muSpeed', plein, T), 'Court moyen');
  // Pari d'avant ces relevés, carte réduite, combiné : dit à part, jamais mêlé aux autres.
  const six = ['muSpeed', 'muAlt', 'muElo', 'muForm', 'muServe', 'muH2H'];
  assert.deepEqual(six.map(d => g(d, {})), Array(6).fill(ST.NON_RELEVE));
  assert.deepEqual(six.map(d => g(d, Object.assign({}, plein, { full: false }))), Array(6).fill(ST.NON_VISIBLE));
  const combi = pari(plein); combi.selections.push(combi.selections[0]);
  assert.deepEqual(six.map(d => ST.cles(combi, d).join()), Array(6).fill('Combinés'));
  // Dans l'ordre naturel, l'inconnu en dernier.
  const l = [null, 80, 10, 65, 45].map((speed, i) => pari({ speed }, A, i));
  assert.deepEqual(brut(ST.split({ bets: l }, 'muSpeed').map(r => r.key)), ['Court très lent', 'Court moyen', 'Court rapide', 'Court très rapide', 'Vitesse inconnue']);
});

essai('MatchUp : points forts et faibles tirés de ces relevés ; ni la carte à partager ni le PDF n\'en disent un mot', async () => {
  const { BK } = site(), S = BK.Store, P = BK.Profil;
  await S.boot(null);
  BK.UI = { title: b => b.selections[0].pick };
  // 40 paris : 14 sur court rapide qui passent, 14 sur court lent qui coincent, 12 d'avant ces relevés.
  const paris = Array.from({ length: 40 }, (_, i) => {
    const f = i < 14 ? 'vite' : i < 28 ? 'lent' : 'vieux', won = f === 'vite' ? i % 4 !== 0 : f === 'lent' ? i % 4 === 0 : i % 2 === 0;
    const mu = Object.assign({ id: 'm' + i, src: 'atp', pa: 'Joueur ' + i, pb: 'Autre ' + i, full: true, tournament: 'Lyon', surface: 'Hard' }, f === 'vieux' ? {} : { speed: f === 'vite' ? 80 : 25, alt: 170, elo: [1700, 1690], form: [0.6, 0.6], srv: [50, 50], h2h: [0, 0] });
    return { id: 'p' + i, status: won ? 'won' : 'lost', stake: 10, totalOdds: 2, betType: 'simple', betDate: '2026-11-0' + (1 + i % 9), eventDate: '2026-11-0' + (1 + i % 9), bookmaker: 'Winamax', bankrollBefore: 1000,
      selections: [{ odds: 2, result: won ? 'won' : 'lost', sport: 'Tennis', comp: 'Lyon', event: 'Joueur ' + i + ' - Autre ' + i, pick: 'Joueur ' + i, market: 'Vainqueur du match', mk: { type: 'winner', side: 'A' }, mu }] };
  });
  const etat = Object.assign({}, S.state, { bets: paris }), avec = P.groupes(etat, true), sans = P.groupes(etat, false);
  const vit = avec.filter(g => g.dim === 'muSpeed');
  assert.deepEqual(brut(vit.map(g => [g.nom, g.n, g.yield > 0])).sort(), [['Court lent', 14, false], ['Court très rapide', 14, true]]);
  assert.ok(!avec.some(g => /inconnu|relevé|Analyse non visible/i.test(g.nom)), 'un relevé qui manque n\'est pas un point fort');
  assert.ok(!avec.some(g => g.dim === 'muAlt' || g.dim === 'muElo'), 'tous dans le même groupe : rien à en dire');
  assert.ok(!sans.some(g => /^mu/.test(g.dim)));
  // Le bilan en PDF de ces mêmes paris : pas un mot des relevés.
  const pdf = Buffer.from(BK.Rapport.pdf(etat, '', { euros: true }).octets()).toString('latin1');
  assert.ok(pdf.includes('Joueur '), 'les paris y sont');
  for (const mot of ['Court', 'Elo', 'Altitude', 'Forme', 'Service', 'Face-', 'contre']) assert.ok(!new RegExp('\\(' + mot).test(pdf), mot);
});

/* ── Matchs déjà joués (js/passes.js) ────────────────────────────────────── */
/** Un compte Premium (o.caps : un autre) dont MatchUp rend les résultats de tests/simulation.js.
 *  o : {fichiers (remplacés), refus(quoi) → true, tennis(réponse) → réponse, paire(a, b, femmes) → réponse ou {status}}. */
async function joues(o) {
  o = o || {};
  const R = Object.assign(sim.resultats(), o.fichiers), lus = [];
  const s = site((m, c, url) => {
    const p = /h2h-paire\?a=([^&]+)&b=([^&]+)(&circuit=wta)?$/.exec(url);
    if (p) {
      const x = [decodeURIComponent(p[1]), decodeURIComponent(p[2]), !!p[3]], v = (o.paire || sim.paire)(...x);
      lus.push('paire ' + x[0] + ' / ' + x[1] + (x[2] ? ' (femmes)' : ''));
      return v.status ? v : { status: 200, data: v };
    }
    const t = /\?tennis=([\d,-]+)$/.exec(url), f = t ? 'tennis' : /data\/(\w+)/.exec(url)[1];
    lus.push(t ? 'tennis ' + t[1].split(',').length : f);
    if (o.refus && o.refus(f)) return { status: 503, data: {} };
    if (t) { const v = sim.vueTennis(R, t[1]); return v ? { status: 200, data: o.tennis ? o.tennis(v) : v } : { status: 400, data: { error: 'jours_invalides' } }; }
    return { status: 200, data: R[f] !== undefined ? R[f] : sim.programme(f) };
  });
  s.ctx.setTimeout = (f, ms) => setTimeout(f, Math.min(ms, 5));
  s.BK.Auth = { user: { id: 'u1' }, premium: true, token: async () => 'jeton' };
  s.BK.Caps = Object.assign({ account: true, premium: true, mu: true, autoSettle: true, acces: true }, o.caps);
  await s.BK.Store.boot(null);
  return Object.assign(s, { P: s.BK.Passes, S: s.BK.Store, U: s.BK.U, lus, R });
}
/** Un match de la liste, par son vainqueur (ou le premier nommé) et l'autre. */
const match = (P, a, b) => { const c = P.liste().find(x => x.pa === a && x.pb === b); assert.ok(c, a + ' - ' + b + ' est dans la liste'); return c; };

essai('MatchUp : le tour se lit dans le tour, pas dans le nom du tournoi (« … - Qualification » suit le tableau final) ; les paris déjà notés se rangent bien', () => {
  const { BK } = site(), G = BK.MU.roundGroup;
  eq(['8e de finale', '16e de finale', '1er tour', 'Demi-finale', 'Quart de finale', 'Finale', 'Poule', 'Match 2', 'Qualif. T2', 'Qualif.', ''].map(t => G(t)),
    ['Premiers tours', 'Premiers tours', 'Premiers tours', 'Demies', 'Quarts', 'Finale', 'Poules', 'Poules', 'Qualifications', 'Qualifications', 'Tour inconnu']);
  const lu = o => { const m = BK.MU.normalize(carteMu(o), 'atp'); return [m.round, m.roundGroup, m.qualif]; };
  eq(lu({ round: 'R16' }), ['8e de finale', 'Premiers tours', false]);
  eq(lu({ round: 'Q1' }), ['Qualif. T1', 'Qualifications', true]);
  eq(lu({ round: '' }), ['', 'Qualifications', true], 'aucun tour dit : le nom du tournoi est tout ce qu\'on a');
  // Rangé à tort en qualifications avant cette correction : relu.
  eq(BK.Stats.key({ selections: [{ mu: { full: true, round: 'Demi-finale', roundGroup: 'Qualifications' }, mk: { type: 'winner', side: 'A' } }] }, 'muRound'), 'Demies');
});

essai('score : sets courts des Next Gen Finals ; forfait et « pas joué » ; de quel joueur un abandon est écrit', () => {
  const { BK } = site(), SE = BK.Settle, p = SE.parseScore, e = (mk, t) => SE.evaluate(mk, p(t)), A = { type: 'winner', side: 'A' };
  eq(['4-3(5) 4-2 3-4(3) 4-1', '4-1 4-2 4-3(8)', '3-4(3) 4-1 2-4 4-3(4) 4-2'].map(t => p(t).complete), [true, true, true]);
  // Quatre jeux ailleurs que dans ce tournoi : un match arrêté, jamais un score fini.
  eq(['4-1 4-2', '6-4 4-1', '4-3 4-4 4-2', '6-4 4-1 ret.', '4-1 4-2 4-3 2-1'].map(t => p(t).complete), [false, false, false, false, false]);
  eq([e(A, '4-3(5) 4-2 3-4(3) 4-1'), e({ type: 'games_ou', ou: 'over', line: 24.5 }, '4-3(5) 4-2 3-4(3) 4-1'), e({ type: 'tiebreak', yes: true }, '4-1 4-2 4-0'), e({ type: 'tiebreak', yes: true }, '4-3(5) 4-2 4-0')], ['won', 'won', 'lost', 'won']);
  // Personne n'a joué : « 0-0 W/O », « n/p », « def. » seul.
  eq(['0-0 W/O', 'n/p', 'def.', 'W/O'].map(t => [p(t).wo, p(t).def, p(t).sets.length, SE.scoreText(p(t))]), Array(4).fill([true, false, 0, 'forfait']));
  eq(['6-1 6-7(3) def.', '6-3 4-1 ret.'].map(t => SE.scoreText(p(t))), ['6-1 6-7 disq.', '6-3 4-1 ab.']);
  // Le même texte chez les deux joueurs. « ret. » : écrit du côté de celui qui passe, qu'il soit lu chez l'un ou chez l'autre.
  const l = (a, b, H) => { const x = SE.lookup(SE.index(H), a, b, '2026-12-20'); return [x.winner, x.score, x.sens]; }, r = (n, g, t) => ['20261220', n, 'Lyon', 'C', t || '6-3 1-4 ret.', 'QF', g];
  eq([l('Un', 'Deux', { Un: [r('Deux', 1)] }), l('Un', 'Deux', { Deux: [r('Un', 0)] }), l('Deux', 'Un', { Un: [r('Deux', 1)] })], [['A', '6-3 1-4 ab.', true], ['A', '6-3 1-4 ab.', true], ['B', '3-6 4-1 ab.', true]]);
  // « RET » : du côté du premier joueur de l'affiche, que rien ne dit. Tel quel, et on le sait.
  const R = '6-3 1-4 RET';
  eq([l('Un', 'Deux', { Un: [r('Deux', 1, R)], Deux: [r('Un', 0, R)] }), l('Deux', 'Un', { Un: [r('Deux', 1, R)] })], [['A', '6-3 1-4 ab.', false], ['B', '6-3 1-4 ab.', false]]);
  // Chacun son côté : les deux lignes se répondent, il n'y a plus de doute.
  eq([l('Un', 'Deux', { Un: [r('Deux', 1, R)], Deux: [r('Un', 0, '3-6 4-1 RET')] }), l('Deux', 'Un', { Un: [r('Deux', 1, R)], Deux: [r('Un', 0, '3-6 4-1 RET')] })], [['A', '6-3 1-4 ab.', true], ['B', '3-6 4-1 ab.', true]]);
  // Un score fini, lui, est toujours écrit du côté du joueur de la ligne.
  eq(l('Deux', 'Un', { Un: [r('Deux', 1, '6-3 6-4')] }), ['B', '3-6 4-6', true]);
});

essai('abandon : la règle de chaque bookmaker, marché par marché ; ce qui est joué ou certain compte, le reste est remboursé', () => {
  const { BK } = site(), SE = BK.Settle, AB = BK.Abandon;
  /** Le pari après « score » (vu de A), A passe sauf dit autrement. */
  const j = (book, mk, score, o) => {
    o = o || {};
    const x = AB.juger(mk, { sc: SE.parseScore(score), winner: o.passe || 'A', sens: o.sens }, Object.assign({ book, niveau: 'haut' }, o));
    return x && (x.res || x.manque);
  };
  const A = { type: 'winner', side: 'A' }, B = { type: 'winner', side: 'B' }, un = '6-3 4-1 ret.', zero = '3-1 ret.';
  // Le vainqueur : remboursé presque partout, quel que soit le moment, et quel que soit celui qui s'arrête.
  for (const b of ['Betclic', 'Unibet', 'ParionsSport', 'PMU', 'Netbet', 'Vbet', 'Olybet', 'France Pari', 'Stake', 'Bwin', 'ZEbet', 'Autre', '', undefined]) {
    eq([j(b, A, un), j(b, B, un), j(b, A, zero)], ['void', 'void', 'void'], String(b));
  }
  // Winamax : gagnant si ton joueur passe après le 1er set. Avant le match, circuits ATP et WTA.
  eq([j('Winamax', A, un), j('Winamax', B, un), j('Winamax', A, zero), j('Winamax', A, '3-6 0-2 ret.'), j('Winamax', A, '6-3 4-1 disq.')], ['won', 'void', 'void', 'won', 'won']);
  eq([j('Winamax', A, un, { live: true }), j('Winamax', A, un, { niveau: 'bas' }), j('Winamax', A, un, { niveau: null }), j('Winamax', B, un, { niveau: null }), j('Winamax', A, 'ret.')], ['void', 'void', 'garantie', 'void', 'score']);
  // bet365 : dès que ton joueur passe, avant le match. Pinnacle : un set terminé, et le pari compte dans les deux sens.
  eq([j('Bet365', A, zero), j('Bet365', B, zero), j('Bet365', A, zero, { live: true }), j('Bet365', A, un, { niveau: 'bas' })], ['won', 'void', 'void', 'void']);
  eq([j('Pinnacle', A, un), j('Pinnacle', B, un), j('Pinnacle', A, zero), j('Pinnacle', { type: 'games_ou', ou: 'over', line: 8.5 }, un), j('Pinnacle', { type: 'set1', side: 'A' }, un)], ['won', 'lost', 'void', 'void', 'won']);
  // « Vainqueur (assurance abandon) » : celui qui passe gagne, tout de suite.
  eq([j('Vbet', { type: 'winner', side: 'A', assur: true }, zero), j('Vbet', { type: 'winner', side: 'B', assur: true }, zero)], ['won', 'lost']);
  // 1er set terminé : le pari dessus compte partout. « 6-4 ret. » : arrêté entre deux sets.
  for (const b of ['Winamax', 'Betclic', 'Unibet', 'Pinnacle', 'Bwin']) eq([j(b, { type: 'set1', side: 'A' }, un), j(b, { type: 'set1', side: 'B' }, un), j(b, { type: 'set1', side: 'A' }, zero), j(b, { type: 'set1', side: 'B' }, '6-4 ret.')], ['won', 'lost', 'void', 'lost'], b);
  // Total de jeux : 14 joués à 6-3 4-1.
  const jeux = (ou, line) => ({ type: 'games_ou', ou, line });
  eq([13.5, 14, 14.5, 13.25, 13.75].map(l => j('Unibet', jeux('over', l), un)), ['won', 'void', 'void', 'won', 'void']);
  eq([j('Unibet', jeux('under', 13.5), un), j('Unibet', jeux('under', 22.5), un)], ['lost', 'void']);
  // Betclic, bet365 : aussi ce qui allait forcément arriver. À 6-4 4-4, le match finit au plus tôt à 6-4 6-4 : 20 jeux.
  eq([j('Betclic', jeux('over', 19.5), '6-4 4-4 ret.'), j('Bet365', jeux('under', 19.5), '6-4 4-4 ret.'), j('Unibet', jeux('over', 19.5), '6-4 4-4 ret.'), j('Betclic', jeux('over', 20.5), '6-4 4-4 ret.')], ['won', 'lost', 'void', 'void']);
  const min = (t, n) => AB._jeuxMin(AB._lire(SE.parseScore(t)), n);
  // 6-3 4-1 : 2 jeux de plus et c'est fini. 3-6 4-1 : au plus court, l'autre gagne ce set 6-4. 5-6 : 5-7, puis 6-0.
  eq([min('6-3 4-1 ret.', 2), min('3-6 4-1 ret.', 2), min('6-3 5-6 ret.', 2), min('5-6 ret.', 2), min('6-6 ret.', 2), min('0-0 ret.', 2), min('0-0 ret.', 3), min('6-4 4-4 ret.', 3), min('6-4 3-6 ret.', 2)], [16, 19, 22, 18, 19, 12, 18, 26, 25]);
  // Nombre de sets : certain à un set partout (« plus de 2,5 »), sauf NetBet (sets terminés) et Vbet (remboursé).
  const sets = (ou, line) => ({ type: 'sets_ou', ou, line }), egal = '6-3 4-6 1-0 ret.';
  eq(['Winamax', 'Betclic', 'Unibet', 'Bwin', 'Netbet', 'Vbet'].map(b => j(b, sets('over', 2.5), egal)), ['won', 'won', 'won', 'won', 'void', 'void']);
  eq([j('Unibet', sets('under', 2.5), egal), j('Unibet', sets('over', 2.5), un), j('Unibet', sets('under', 2.5), un)], ['lost', 'void', 'void']);
  // En trois sets gagnants : trois sets sont toujours certains, quatre à un set partout, cinq à deux sets partout.
  eq([j('Unibet', sets('over', 2.5), un, { cinq: true }), j('Unibet', sets('over', 3.5), un), j('Unibet', sets('over', 3.5), egal), j('Unibet', sets('over', 4.5), egal), j('Unibet', sets('over', 4.5), '6-3 4-6 6-4 2-6 1-0 ret.')], ['won', 'void', 'won', 'void', 'won']);
  // Handicap de sets, « gagne au moins un set », tie-break.
  const hs = (side, line) => ({ type: 'sets_hcp', side, line }), s1 = side => ({ type: 'win_a_set', side });
  eq([j('Unibet', hs('A', 1.5), un), j('Unibet', hs('B', -1.5), un), j('Unibet', hs('A', -1.5), un), j('Unibet', hs('B', 1.5), un), j('Unibet', hs('B', 1.5), egal), j('Unibet', hs('A', -1.5), egal)], ['won', 'lost', 'void', 'void', 'won', 'lost']);
  eq([j('Unibet', s1('A'), un), j('Unibet', s1('B'), un), j('Unibet', s1('B'), egal), j('Unibet', s1('A'), zero)], ['won', 'void', 'won', 'void']);
  eq([j('Unibet', { type: 'tiebreak', yes: true }, '7-6 2-1 ret.'), j('Unibet', { type: 'tiebreak', yes: false }, '7-6 2-1 ret.'), j('Unibet', { type: 'tiebreak', yes: true }, un), j('Unibet', { type: 'tiebreak', yes: false }, '6-3 6-6 ret.')], ['won', 'lost', 'void', 'void']);
  // Score exact et handicap de jeux : jamais acquis avant la fin.
  eq([j('Unibet', { type: 'set_score', side: 'A', score: '2-0' }, un), j('Unibet', { type: 'games_hcp', side: 'A', line: 4.5 }, un), j('Unibet', { type: 'games_hcp', side: 'B', line: -9.5 }, un)], ['void', 'void', 'void']);
  // Forfait : personne n'a joué, tout est remboursé, marché libre compris. Match fini : rien à juger ici.
  eq([j('Winamax', A, 'W/O'), j('Pinnacle', B, 'W/O'), j('Unibet', { type: 'other' }, 'W/O'), j('Unibet', jeux('over', 20.5), 'W/O'), j('Vbet', { type: 'winner', side: 'A', assur: true }, 'W/O'), j('Unibet', A, '6-3 6-4')], ['void', 'void', 'void', 'void', 'void', null]);
  // Marché libre ou incomplet, score absent : on ne devine pas.
  eq([j('Unibet', { type: 'other' }, un), j('Unibet', { type: 'games_ou', ou: 'over' }, un), j('Unibet', jeux('over', 5.5), 'ret.'), j('Unibet', { type: 'set1', side: 'A' }, 'ret.'), j('Unibet', A, 'ret.')], ['libre', 'libre', 'score', 'score', 'void']);
  // De quel joueur le score est-il écrit ? Inconnu : on ne règle que ce qui n'en dépend pas.
  const flou = { sens: false };
  eq([j('Unibet', A, un, flou), j('Winamax', A, un, flou), j('Unibet', jeux('over', 13.5), un, flou), j('Unibet', sets('over', 2.5), egal, flou), j('Unibet', s1('A'), egal, flou), j('Unibet', { type: 'set1', side: 'A' }, zero, flou)], ['void', 'won', 'won', 'won', 'won', 'void']);
  eq([j('Unibet', { type: 'set1', side: 'A' }, un, flou), j('Unibet', s1('A'), un, flou), j('Unibet', hs('A', 1.5), un, flou), j('Unibet', hs('A', 1.5), zero, flou)], ['camp', 'camp', 'camp', 'void']);
  // Next Gen : sets de quatre jeux, trois à gagner. Au moins trois sets y sont certains ; le nombre de jeux, jamais.
  eq([j('Betclic', jeux('over', 13.5), '4-2 2-1 ret.'), j('Unibet', sets('over', 3.5), '4-2 2-4 1-0 ret.'), j('Unibet', sets('over', 2.5), '4-2 2-1 ret.')], ['void', 'won', 'won']);
  // Le bookmaker, comme chacun l'écrit.
  eq(['Winamax 2', 'winamax', 'Parions Sport en ligne', 'PSEL', 'PARIONSSPORT', 'NetBet', 'Pmu', 'bet365', 'Mon buraliste', null].map(b => AB.regleDe(b).nom || ''), ['Winamax', 'Winamax', 'Parions Sport', 'Parions Sport', 'Parions Sport', 'NetBet', 'PMU', 'bet365', '', '']);
});

essai('abandon : le niveau du tournoi et le format du match, d\'après la photo du match', () => {
  const { BK } = site(), c = (mu, b, comp) => { const x = BK.Abandon.contexte({ mu: mu, comp: comp || (mu || {}).tournament || '' }, b || {}); return [x.niveau, x.cinq]; };
  eq([c({ circuit: 'ATP', tier: '250', tournament: 'Brisbane' }), c({ circuit: 'ATP', tier: 'G', tournament: 'Australian Open' }), c({ circuit: 'WTA', tier: 'G', tournament: 'Australian Open' }), c({ circuit: 'ATP', tier: 'G', qualif: true, tournament: 'Australian Open' })], [['haut', false], ['haut', true], ['haut', false], ['haut', false]]);
  // Challenger, ITF : pas couverts. WTA 125, coupes par équipes : les règles n'en parlent pas.
  eq([c({ circuit: 'CH', tier: 'C', tournament: 'Lyon' }), c({ circuit: 'ITF', tier: 'ITF', tournament: 'W35 Pune' }), c({ circuit: 'WTA', tier: '125', tournament: 'Limoges' }), c({ circuit: 'WTA', tier: 'BJK', tournament: 'BJK Cup' })], [['bas', false], ['bas', false], [null, false], [null, false]]);
  const x = BK.Abandon.contexte({ mu: { circuit: 'ATP', tier: '250' } }, { bookmaker: 'Betclic', isLive: true });
  eq([x.book, x.live], ['Betclic', true]);
});

essai('abandon : ce que le site en dit — la règle appliquée, ou ce qui manque ; jamais de règle inventée', () => {
  const { BK } = site(), AB = BK.Abandon;
  eq(AB.phrase('6-3 4-1 ab.', 'rendu', 'Betclic', 'Faure'), 'Abandon de Faure à 6-3 4-1 : chez Betclic, ce qui n\'était pas encore joué est remboursé.');
  eq(AB.phrase('6-3 4-1 ab.', 'garantie', 'Winamax'), 'Abandon à 6-3 4-1 : ton joueur passe après le 1er set, la Garantie Abandon de Winamax le paie gagnant.');
  eq(AB.phrase('6-3 4-1 disq.', 'rendu', 'Bwin', 'Ivanov'), 'Disqualification d\'Ivanov à 6-3 4-1 : ce qui n\'était pas encore joué est remboursé. C\'est la règle la plus courante : celle de Bwin n\'est pas dans nos fiches.');
  eq([AB.phrase('ab.', 'rendu', 'Autre'), AB.phrase('forfait', 'forfait', 'Bwin')], ['Abandon : ce qui n\'était pas encore joué est remboursé. C\'est la règle la plus courante.', 'Forfait avant le match : le pari est remboursé.']);
  eq(AB.attente({ score: '6-3 4-1 ab.', manque: 'camp' }), 'Abandon à 6-3 4-1. Le score ne dit pas qui avait gagné le 1er set : règle-le d\'un geste.');
  eq([AB.attente({ score: '6-3 4-1 ab.', manque: 'garantie' }, true), AB.attente({ score: 'forfait' })], ['Abandon à 6-3 4-1. La garantie de ton bookmaker ne dit pas si elle couvre ce tournoi : regarde ton ticket, tu le régleras d\'un geste.', 'Forfait avant le match. Regarde ton ticket, puis règle-le d\'un geste.']);
});

essai('abandon : le pari se règle tout seul, seul ou en combiné ; la cote du combiné est recalculée, une cote manquante se déduit ou se demande', async () => {
  const { BK } = site(), S = BK.Store; await S.boot(null);
  const SE = BK.Settle, jour = '2026-12-20', now = Date.parse('2026-12-21T10:00:00Z');
  const H = { atp: SE.index({ Un: [['20261220', 'Deux', 'Brisbane', 'H', '6-3 4-1 ret.', 'QF', 1]], Trois: [['20261220', 'Quatre', 'Brisbane', 'H', '6-4 6-4', 'QF', 1]], Cinq: [['20261220', 'Six', 'Brisbane', 'H', 'W/O', 'QF', 1]] }), wta: null };
  const mu = (pa, pb) => ({ id: pa, src: 'atp', full: true, circuit: 'ATP', tier: '250', tournament: 'Brisbane', pa, pb, day: jour });
  const L = (pa, pb, mk, odds) => ({ mu: mu(pa, pb), mk: mk || { type: 'winner', side: 'A' }, odds });
  const pari = (sels, o) => S.addBet(Object.assign({ stake: 10, bookmaker: 'Betclic', selections: sels }, o));
  const p = SE.settleBet(pari([L('Un', 'Deux', null, 1.8)]), H, now), s = p.selections[0];
  eq([p.status, p.autoSettled, p.settledAt, s.result, s.settle.ab, s.settle.book, s.settle.score, s.settle.winner, s.review], ['void', true, '2026-12-20T21:00:00.000Z', 'void', 'rendu', 'Betclic', '6-3 4-1 ab.', 'A', undefined]);
  eq([SE.settleBet(pari([L('Un', 'Deux', null, 1.8)], { bookmaker: 'Winamax' }), H, now).status, SE.settleBet(pari([L('Un', 'Deux', null, 1.8)], { bookmaker: 'Winamax', isLive: true }), H, now).status], ['won', 'void']);
  // Une ligne remboursée : le reste du combiné continue, à sa cote.
  const c = SE.settleBet(pari([L('Un', 'Deux', null, 1.8), L('Trois', 'Quatre', null, 1.5)]), H, now);
  eq([c.status, c.settledOdds], ['won', 1.5]);
  // Une seule cote manque : la cote totale la donne (2,7 / 1,8).
  const d = SE.settleBet(pari([L('Un', 'Deux', null, 1.8), L('Trois', 'Quatre', null, null)], { totalOdds: 2.7 }), H, now);
  eq([d.status, d.settledOdds], ['won', 1.5]);
  // Aucune cote de ligne : on ne devine pas. Le pari attend, ses matchs sont faits ; les cotes mises, il se règle.
  const e = pari([L('Un', 'Deux'), L('Trois', 'Quatre')], { totalOdds: 2.7 }), pe = SE.settleBet(e, H, now);
  eq([pe.status, pe.selections.map(x => x.result)], [undefined, ['void', 'won']]);
  S.applyPatches([{ id: e.id, patch: pe }]);
  eq(SE.finir(S.state.bets, now), []);
  S.updateBet(e.id, { selections: S.state.bets.find(b => b.id === e.id).selections.map((x, i) => Object.assign({}, x, { odds: [1.8, 1.5][i] })) });
  eq(SE.finir(S.state.bets, now), [{ id: e.id, patch: { status: 'won', settledOdds: 1.5, settledAt: '2026-12-20T21:00:00.000Z', autoSettled: true } }]);
  // Cote boostée : elle ne dit rien des lignes. Toutes remboursées : le pari aussi.
  eq([SE.settleBet(pari([L('Un', 'Deux', null, 1.8), L('Trois', 'Quatre')], { totalOdds: 4, isBoost: true }), H, now).status, SE.settleBet(pari([L('Un', 'Deux'), L('Cinq', 'Six')], { totalOdds: 3 }), H, now).status], [undefined, 'void']);
  // Ligne asiatique dans un combiné : la moitié de la mise de cette ligne.
  const ag = (res, tot) => SE.aggregate({ betType: 'combine', totalOdds: tot }, res.map(([result, odds]) => ({ result, odds })));
  eq([ag([['halfwon', 2], ['won', 1.5]]), ag([['halflost', 2], ['won', 3]]), ag([['halflost', 2], ['won', 1.5]]), ag([['halfwon', null], ['won', 1.5]], 3), ag([['halflost', 2], ['lost', 3]])], [{ status: 'won', odds: 2.25 }, { status: 'won', odds: 1.5 }, null, { status: 'won', odds: 2.25 }, { status: 'lost' }]);
});

essai('pari corrigé : son résultat suit — autre marché, autre bookmaker, cote ajoutée ; ce qui n\'a pas changé reste, un autre match repart en attente', async () => {
  const { BK } = site(), S = BK.Store, SE = BK.Settle; await S.boot(null);
  const t = BK.U.today(), pari = id => S.state.bets.find(b => b.id === id);
  const ajoute = (sels, o) => S.addBet(Object.assign({ stake: 10, bookmaker: 'Betclic', eventDate: t, betDate: t, selections: sels }, o)).id;
  const score = (sport, a, b, r) => S.applyUserPatches(SE.byScore(S.state.bets, { sport, a, b, day: t }, r).map(x => ({ id: x.id, patch: x.patch })));
  /** Ce que fait « Modifier » : tout le pari renvoyé, avec sa correction ; le statut n'est pas touché. */
  const corrige = (id, lignes, o) => {
    const b = pari(id);
    S.updateBet(id, Object.assign({}, b, { selections: b.selections.map((x, i) => Object.assign({}, x, (lignes || [])[i])) }, o), { manual: true });
    return dit(id);
  };
  const dit = id => { const b = pari(id); return [b.status, b.selections.map(x => x.result).join('+'), b.manualLock]; };
  const T = (mk, o) => Object.assign({ sport: 'Tennis', event: 'Sinner - Ruud', mk, odds: 1.8 }, o), F = (mk, o) => Object.assign({ sport: 'Football', event: 'PSG - OM', mk, odds: 2 }, o);
  // Le mauvais joueur, puis un tout autre marché, lus dans le même score.
  const a = ajoute([T({ type: 'winner', side: 'B' })]);
  score('Tennis', 'Sinner', 'Ruud', SE.lireScore('6-4 7-6', 'Tennis'));
  eq(dit(a), ['lost', 'lost', false]);
  eq([corrige(a, [{ mk: { type: 'winner', side: 'A' } }]), corrige(a, [{ mk: { type: 'games_ou', ou: 'over', line: 23.5 } }]), corrige(a, [{ mk: { type: 'games_ou', ou: 'under', line: 23.5 } }])], [['won', 'won', false], ['lost', 'lost', false], ['won', 'won', false]]);
  // Rien qui compte pour le résultat : note, mise, nom du match mieux écrit au même endroit.
  const avant = JSON.stringify(pari(a).selections);
  corrige(a, null, { notes: 'vu en direct', stake: 12 });
  eq([JSON.stringify(pari(a).selections) === avant, pari(a).status, pari(a).stake, !!pari(a).settledAt], [true, 'won', 12, true]);
  // Un autre match : ce score n'en dit rien. Un marché libre non plus.
  eq(corrige(a, [{ event: 'Alcaraz - Ruud' }]), ['pending', 'pending', false]);
  eq([pari(a).settledAt, pari(a).selections[0].settle, pari(a).autoSettled], [null, null, false]);
  const b = ajoute([F({ type: 'res', side: 'A' })]);
  score('Football', 'PSG', 'OM', { a: 2, b: 1 });
  eq([dit(b)[0], corrige(b, [{ mk: { type: 'btts', yes: false } }])[0], corrige(b, [{ mk: { type: 'hcp', side: 'A', line: -1 } }])[0], corrige(b, [{ mk: { type: 'total', ou: 'over', line: 2.5 } }])[0]], ['won', 'lost', 'void', 'won']);
  eq(corrige(b, [{ mk: { type: 'other' }, market: 'Corners', pick: 'Plus de 9,5' }]), ['pending', 'pending', false]);
  // Hockey, nul au bout du temps réglementaire : le vainqueur après prolongation est gardé aussi. Boxe, MMA : le vainqueur.
  const h = ajoute([{ sport: 'Hockey', event: 'Rangers - Bruins', mk: { type: 'res', side: 'X' }, odds: 4 }]);
  score('Hockey', 'Rangers', 'Bruins', { a: 2, b: 2, ot: 'B' });
  const m = ajoute([{ sport: 'MMA', event: 'Jones - Aspinall', mk: { type: 'winner', side: 'A' }, odds: 1.5 }]);
  score('MMA', 'Jones', 'Aspinall', { winner: 'A' });
  eq([dit(h)[0], corrige(h, [{ mk: { type: 'winner', side: 'A' } }])[0], corrige(h, [{ mk: { type: 'winner', side: 'B' } }])[0], dit(m)[0], corrige(m, [{ mk: { type: 'winner', side: 'B' } }])[0]], ['won', 'lost', 'won', 'won', 'lost']);
  // Réglé par le programme : même score, sauf si la prolongation a pu compter dedans.
  const ev = (key, day) => ({ id: 'oa:1', key, sport: 'Football', comp: 'Ligue 1', a: 'Lyon', b: 'Lens', start: Date.parse(day + 'T20:00:00Z'), day }), regle = (e, score) => ({ result: 'won', settle: { by: 'prog', at: '2026-11-08T22:00:00.000Z', score, date: e.day } });
  const pr = (e) => S.addBet({ stake: 10, bookmaker: 'Betclic', status: 'won', autoSettled: true, selections: [Object.assign({ ev: e, mk: { type: 'total', ou: 'over', line: 1.5 }, odds: 2 }, regle(e, 'Lyon 2-1 Lens'))] }).id;
  const l1 = pr(ev('soccer_france_ligue_one', '2026-11-08')), coupe = pr(ev('soccer_fifa_world_cup', '2026-07-04'));
  eq([corrige(l1, [{ mk: { type: 'res', side: 'B' } }]), corrige(coupe, [{ mk: { type: 'res', side: 'A' } }])[0], pari(l1).autoSettled], [['lost', 'lost', false], 'pending', true]);
  // Match arrêté : la règle du bon bookmaker, et du bon moment.
  const r = SE.parseScore('6-3 4-1 ret.'); r.passe = 'A';
  const w = ajoute([T({ type: 'winner', side: 'A' }, { event: 'Vidal - Antonov', comp: 'ATP Brisbane' })]);
  score('Tennis', 'Vidal', 'Antonov', r);
  eq([dit(w)[0], corrige(w, null, { bookmaker: 'Winamax' })[0], pari(w).selections[0].settle.book, corrige(w, null, { isLive: true })[0], corrige(w, null, { isLive: false })[0], corrige(w, [{ mk: { type: 'set1', side: 'B' } }])[0]], ['void', 'won', 'Winamax', 'void', 'won', 'lost']);
  // Le bookmaker a fait autrement, et l'abonné l'a dit : on n'y revient pas.
  corrige(w, [{ mk: { type: 'winner', side: 'A' } }]);
  S.updateBet(w, { selections: pari(w).selections.map(x => Object.assign({}, x, { result: 'lost', settle: Object.assign({}, x.settle, { ab: 'toi' }) })), status: 'lost', manualLock: true });
  eq(corrige(w, null, { bookmaker: 'Unibet' }), ['lost', 'lost', true]);
  // Tournoi dont la Garantie Abandon ne dit rien : la ligne attend, avec son score. Pris ailleurs en fait : la règle suffit.
  const g = ajoute([T({ type: 'winner', side: 'A' }, { event: 'Vidal - Antonov', comp: 'Coupe Davis' })], { bookmaker: 'Winamax' }), gl = ajoute([T({ type: 'other' }, { event: 'Vidal - Antonov', market: 'Premier break', pick: 'Vidal' })]);
  score('Tennis', 'Vidal', 'Antonov', r);
  eq([g, gl].map(id => { const v = pari(id).selections[0].review; return [dit(id)[0], v.reason, v.manque, v.score, v.winner]; }), [['pending', 'ret', 'garantie', '6-3 4-1 ab.', 'A'], ['pending', 'ret', 'libre', '6-3 4-1 ab.', 'A']]);
  eq([corrige(g, null, { stake: 20 })[0], !!pari(g).selections[0].review, corrige(g, null, { bookmaker: 'Betclic' })[0], corrige(gl, [{ mk: { type: 'set1', side: 'A' } }])[0]], ['pending', true, 'void', 'won']);
  // Combiné encore en attente, une ligne corrigée d'un geste : changer de bookmaker n'y revient pas.
  const k = ajoute([T({ type: 'winner', side: 'A' }, { event: 'Vidal - Antonov' }), F({ type: 'res', side: 'B' }, { event: 'Rennes - Nantes' })]);
  score('Tennis', 'Vidal', 'Antonov', r);
  S.updateBet(k, { selections: pari(k).selections.map((x, i) => i ? x : Object.assign({}, x, { result: 'won', settle: Object.assign({}, x.settle, { ab: 'toi' }) })) });
  eq(corrige(k, null, { bookmaker: 'Unibet' }), ['pending', 'won+pending', false]);
  // Combiné en attente : une ligne déjà réglée le reste quand on corrige la mise. (Avant, son résultat était perdu.)
  const c = ajoute([T({ type: 'winner', side: 'A' }, { event: 'Vidal - Antonov', odds: null }), F({ type: 'res', side: 'A' }, { odds: null }), F({ type: 'res', side: 'B' }, { event: 'Lille - Nice', odds: null })], { totalOdds: 6 });
  score('Tennis', 'Vidal', 'Antonov', r); score('Football', 'PSG', 'OM', { a: 2, b: 1 });
  eq(corrige(c, null, { stake: 15 }), ['pending', 'void+won+pending', false]);
  score('Football', 'Lille', 'Nice', { a: 0, b: 1 });
  // Tout est joué, une ligne est remboursée : il manque les cotes. Ajoutées, le pari se règle.
  eq(dit(c), ['pending', 'void+won+won', false]);
  eq(corrige(c, [{ odds: 1.5 }, { odds: 2 }, { odds: 2 }]), ['won', 'void+won+won', false]);
  eq([pari(c).settledOdds, pari(c).settledAt, pari(c).autoSettled], [4, t + 'T21:00:00.000Z', false]);
  // Une cote corrigée après coup : celle du combiné aussi.
  corrige(c, [{}, { odds: 2.5 }, {}]);
  eq([pari(c).settledOdds, pari(c).status], [5, 'won']);
  // « À vérifier » (marché libre) : le vrai marché choisi, le score déjà tapé suffit.
  const l = ajoute([F({ type: 'other' }, { event: 'Lille - Nice', market: 'Premier carton', pick: 'Nice' })]);
  score('Football', 'Lille', 'Nice', { a: 0, b: 1 });
  eq([dit(l), corrige(l, [{ mk: { type: 'total', ou: 'under', line: 2.5 } }]), pari(l).selections[0].review], [['pending', 'pending', false], ['won', 'won', false], null]);
  // Réglé à la main, statut changé dans la même correction : l'abonné tranche.
  S.updateBet(l, { status: 'lost' }, { manual: true });
  eq(corrige(l, [{ mk: { type: 'total', ou: 'under', line: 3.5 } }]), ['lost', 'won', true]);
  eq(corrige(b, [{ mk: { type: 'res', side: 'A' } }], { status: 'lost' })[0], 'lost');
  // Remis en attente : tout repart.
  S.updateBet(c, { status: 'pending' }, { manual: true });
  eq(dit(c), ['pending', 'pending+pending+pending', false]);
  // En attente mais verrouillé (vieille copie, import) : repris à la main, il peut de nouveau se régler tout seul.
  const v = S.addBet({ stake: 10, manualLock: true, selections: [{ sport: 'Football', event: 'Metz - Brest', mk: { type: 'res', side: 'A' }, odds: 2 }] }).id;
  const verrou = pari(v).manualLock;
  S.updateBet(v, { stake: 12 }, { manual: true });
  eq([verrou, pari(v).manualLock, pari(v).status], [true, false, 'pending']);
});

essai('déjà joués : quatorze jours de matchs, chacun une fois, le vainqueur d\'abord ; niveau, tour, surface, vitesse et altitude ; un résultat qui se contredit n\'est pas sûr', async () => {
  const { BK, P, U, lus, S } = await joues(), auj = U.today();
  eq(P.liste(), [], 'rien de lu, rien de montré');
  await Promise.all([P.load(), P.load()]);
  await P.load();
  eq(lus.slice().sort(), ['currentEditionSpeed', 'currentEditionSpeed_wta', 'tennis 16'], 'chaque lecture une fois ; un jour de plus que ceux montrés, pour régler le premier');
  const l = P.liste();
  eq([l.length, new Set(l.map(c => c.key)).size, l.every(c => c.passe && c.full && c.start === null && U.dayDiff(c.day, auj) <= 14)], [10, 10, true]);
  assert.ok(!l.some(c => c.pa === 'Lucas Martin' && c.pb === 'Paolo Rossi'), 'le match d\'il y a vingt jours n\'y est plus');
  eq(l.map(c => c.day), l.map(c => c.day).slice().sort().reverse(), 'du plus récent au plus ancien');
  const dit = (a, b) => { const c = match(P, a, b); return [U.dayDiff(c.day, auj), c.circuit, c.tierLabel, c.tournament, c.round, c.roundGroup, c.surface, c.speed, c.res.score, c.res.sur]; };
  eq(dit('Lucas Martin', 'Victor Durand'), [1, 'ATP', 'ATP 250', 'Paris Indoor', '8e de finale', 'Premiers tours', 'Hard', 72, '6-4 7-6', true]);
  eq(dit('Tomas Novak', 'Bartholomew Featherstonehaugh'), [1, 'CH', 'Challenger 75', 'Challenger Lyon', 'Quart de finale', 'Quarts', 'Clay', null, '7-5 6-7 7-6', true]);
  // Le nom dit « Qualification », le tour dit quart de finale.
  eq(dit('Lucas Martin', 'Emil Larsson'), [3, 'CH', 'Challenger 75', 'Challenger Bogota (Colombia)', 'Quart de finale', 'Quarts', 'Clay', null, '6-1 6-2', true]);
  eq(dit('Anna Keller', 'Sofia Bruno').slice(0, 9), [1, 'WTA', 'WTA 250', 'WTA Linz', '1er tour', 'Premiers tours', 'Hard', null, '6-2 6-3'], 'femmes : R128 est le premier tour');
  eq(dit('Riya Shah', 'Lena Vogt').slice(0, 9), [4, 'ITF', 'W35', 'W35 Pune', 'Demi-finale', 'Demies', 'Hard', null, '6-7 6-4 6-1']);
  eq(dit('Jonas Berg', 'Nicolas Faure').slice(8), ['6-3 4-1 ab.', true]);
  eq(dit('Hugo Blanc', 'Ivan Petrov').slice(8), ['forfait', true]);
  assert.equal(l.find(c => /Volkov/.test(c.pa + c.pb)).res.sur, false, 'chacun se dit vainqueur');
  // Altitude et salle : celles du lieu, lues sur un autre match du même tournoi (au programme, ou déjà noté).
  const lieu = (a, b) => { const c = match(P, a, b); return [c.alt, c.indoor]; };
  eq([lieu('Lucas Martin', 'Victor Durand'), lieu('Lucas Martin', 'Emil Larsson')], [[null, null], [null, null]]);
  await BK.MU.load();
  S.addBet({ stake: 10, bookmaker: 'Winamax', selections: [{ odds: 1.8, mk: { type: 'winner', side: 'A' }, mu: { id: 'z', src: 'atp', full: true, tournament: 'Challenger Bogota (Colombia)', pa: 'X', pb: 'Y', alt: 2600, indoor: false, day: auj } }] });
  await P.load(true);
  eq([lieu('Lucas Martin', 'Victor Durand'), lieu('Lucas Martin', 'Emil Larsson')], [[35, true], [2600, false]]);
  // Encore au programme : la vraie carte, avec ses cotes et ses relevés, et son résultat vu dans son ordre à elle.
  const v = match(P, 'Pablo Ruiz', 'Marco Bianchi');
  eq([v.key, v.odds, v.passe, v.res.winner, v.res.score], ['atp:A4', [2.06, 1.82], undefined, 'A', '6-4 6-3'], 'JSON');
  BK.MU.state.cards = BK.MU.state.cards.map(c => (c.id === 'A4' ? Object.assign({}, c, { pa: c.pb, pb: c.pa }) : c)); BK.MU.state.at++;
  eq([match(P, 'Marco Bianchi', 'Pablo Ruiz').res.winner, match(P, 'Marco Bianchi', 'Pablo Ruiz').res.score], ['B', '4-6 3-6']);
});

essai('déjà joués : réservé à Premium, rien pendant une pause ; un serveur qui ne répond pas se dit, ce qui est lu reste, et il se relit', async () => {
  const a = await joues();
  a.BK.Caps.mu = false;
  await a.P.load();
  eq([a.lus, a.P.liste(), a.P.verdict({ src: 'atp', pa: 'Lucas Martin', pb: 'Victor Durand', day: a.U.today() }, { type: 'winner', side: 'A' })], [[], [], null]);
  a.BK.Caps.mu = true; a.S.pause = () => ({ fin: Date.now() + 1e6 });
  await a.P.load();
  eq([a.lus, a.P.ouvert()], [[], false]);
  let muet = true;
  const b = await joues({ refus: f => f === 'tennis' && muet }), g = b.P.gen(), lectures = () => b.lus.filter(x => /^tennis/.test(x)).length;
  await b.P.load();
  eq([b.P.muet(), b.P.enCours(), b.P.liste(), b.P.gen() > g], [true, false, [], true]);
  const n = lectures();
  await b.P.load();
  assert.equal(lectures(), n, 'pas redemandé à chaque affichage');
  muet = false;
  await b.P.load(true);
  eq([b.P.muet(), b.P.liste().length], [false, 10]);
  muet = true;
  await b.P.load(true);
  eq([b.P.muet(), b.P.liste().length], [true, 10], 'il se tait de nouveau : ce qui a été lu reste');
});

essai('déjà joués : le match d\'une phrase ou d\'une capture — ce jour-là à un jour près, sinon le plus récent ; jamais un autre jour', async () => {
  const { P, U, BK } = await joues(), j = n => U.addDays(U.today(), -n);
  await P.load();
  const c = (e, p, n) => { const h = P.chercher(e, p, n == null ? '' : j(n)); return h && [h.card.tournament, h.side, U.dayDiff(h.card.day, U.today())]; };
  eq(c('Martin - Durand', 'Durand', 1), ['Paris Indoor', 'B', 1]);
  eq(c('Durand Victor vs Martin Lucas', 'Martin', 2), ['Paris Indoor', 'A', 1], 'un jour d\'écart : l\'heure du tournoi n\'est pas la nôtre');
  eq([c('Martin - Durand', 'Durand', 4), c('Martin - Rossi', 'Martin'), c('Martin', 'Martin', 1)], [null, null, null]);
  eq(c('Martin - Larsson', 'Larsson'), ['Challenger Bogota (Colombia)', 'B', 3]);
});

/** Ce que MatchUp fait d'un match gagné : l'Elo de surface des deux joueurs après lui. */
const apresMatch = (w, l, k) => { const d = k * (1 - 1 / (1 + Math.pow(10, (l - w) / 400))); return [w + d, l - d]; };

essai('déjà joués : styles, service, face-à-face et Elo remis à la veille du match, sans ce match ni ceux d\'après ; un relevé introuvable reste vide', async () => {
  const { BK, P } = await joues(), calc = (d, mu) => brut(P._calculer(d, Object.assign({ src: 'atp', id: 'x', pa: 'Ana', pb: 'Bob', surface: 'Hard', day: '2026-12-18' }, mu)));
  const TN = { Lyon: { level: '250', surface: 'Hard', indoor: 'I' }, 'Lyon CH': { level: 'C', indoor: 'O' } }, fiche = (e, o) => Object.assign({ arch: 'Big Server', elo: 1800, eloH: e, eloC: 1500, idx: { srv: 61 } }, o);
  // Seul match : l'Elo d'avant est retrouvé au point près, que ton joueur ait gagné ou perdu.
  let e = apresMatch(1700, 1650, 28);
  const RH = g => ({ Ana: [['20261218', 'Bob', 'Lyon', 'H', '6-4 6-4', 'QF', g]], Bob: [['20261218', 'Ana', 'Lyon', 'H', '6-4 6-4', 'QF', 1 - g]] });
  eq(calc({ P: { Ana: fiche(e[0]), Bob: fiche(e[1], { arch: null, idx: {} }) }, RH: RH(1), TN, H2H: { 'Ana|Bob': [3, 2] }, ELO: {} }), { lu: true, arch: ['Big Server', null], srv: [61, null], elo: [1700, 1650], h2h: [2, 2], indoor: true });
  e = apresMatch(1650, 1700, 28).reverse();
  eq(calc({ P: { Ana: fiche(e[0]), Bob: fiche(e[1]) }, RH: RH(0), TN, H2H: { 'Bob|Ana': [3, 2] }, ELO: {} }).elo, [1700, 1650]);
  // Depuis, Ana a rejoué deux fois (une fois Bob, une fois en Challenger) : à quelques points près ; la terre ne compte pas.
  e = apresMatch(1700, 1650, 28); let a = e[0], b = e[1];
  [a] = apresMatch(a, 1750, 10); [b, a] = apresMatch(b, a, 28);
  const plus = RH(1);
  plus.Ana.unshift(['20261220', 'Bob', 'Lyon', 'H', '3-6 3-6', 'F', 0], ['20261219', 'Cid', 'Lyon CH', 'H', '6-1 6-1', 'SF', 1], ['20261219', 'Dov', 'Lyon', 'C', '6-1 6-1', 'SF', 1]); plus.Bob.unshift(['20261220', 'Ana', 'Lyon', 'H', '6-3 6-3', 'F', 1]);
  const x = calc({ P: { Ana: fiche(a, { elo: a }), Bob: fiche(b, { elo: b }) }, RH: plus, TN, H2H: { 'Ana|Bob': [3, 3] }, ELO: { Cid: 1750, Dov: 1600, Bob: b, Ana: a } });
  assert.ok(Math.abs(x.elo[0] - 1700) <= 3 && Math.abs(x.elo[1] - 1650) <= 3, 'Elo retrouvé : ' + x.elo);
  eq(x.h2h, [2, 2], 'les face-à-face d\'avant : ni ce match, ni la finale d\'après');
  // Rien d'inventé : match absent de ses dix derniers, Elo ou surface inconnus.
  eq(calc({ P: { Ana: fiche(1700), Bob: fiche(1650) }, RH: { Ana: [], Bob: [] }, TN, H2H: { 'Ana|Bob': [1, 0] } }), { lu: true, arch: ['Big Server', 'Big Server'], srv: [61, 61] });
  eq(calc({ P: { Ana: fiche(null), Bob: {} }, RH: RH(1), TN, H2H: {} }), { lu: true, arch: ['Big Server', null], srv: [61, null], indoor: true });
  eq(calc({}), { lu: true });
  // Femmes : leurs face-à-face sont datés, le barème aussi est le leur.
  await P.load();
  e = apresMatch(1900, 1950, 28);
  const F = { P: { Ana: { arch: 'Serveuse-Puncheuse', elo: 1900, eloH: e[0] }, Bob: { elo: 1950, eloH: e[1] } }, RH: { Ana: [['20261218', 'Bob', 'WTA Linz', 'H', '6-4 6-4', 'QF', 1]], Bob: [['20261218', 'Ana', 'WTA Linz', 'H', '4-6 4-6', 'QF', 0]] }, ELO: {},
    L: [['20261222', 'Pune', 'F', '6-1 6-1', 1, 'H', 0, 'WTA 250', ''], ['20261218', 'WTA Linz', 'QF', '6-4 6-4', 1, 'H', 1, 'WTA 250', ''], ['20250101', 'Rome', 'F', '2-6 3-6', 0, 'C', null, 'WTA 1000', '']] };
  eq(calc(F, { src: 'wta' }), { lu: true, arch: ['Serveuse-Puncheuse', null], elo: [1900, 1950], h2h: [0, 1], indoor: true });
});

essai('déjà joués : à l\'enregistrement, le pari est daté du jour du match et réglé par son score, abandon et forfait compris ; marché libre et résultat pas sûr restent à la main', async () => {
  const { BK, P, S, U } = await joues(), auj = U.today(), A = { type: 'winner', side: 'A' };
  await P.load();
  const note = (l, o) => P.ajouter(Object.assign({ stake: 10, bookmaker: 'Winamax', selections: l.map(x => ({ odds: x[3] || 1.85, mk: x[2] || A, market: x[4], mu: BK.MU.snapshot(match(P, x[0], x[1])) })) }, o));
  const vu = r => [r.bet.status, U.dayDiff(r.bet.betDate, auj), U.dayDiff(r.bet.eventDate, auj), String(r.bet.settledAt).slice(0, 10) === r.bet.eventDate, r.bet.autoSettled, r.dit, r.ton];
  const M = ['Lucas Martin', 'Victor Durand'], sg = v => U.signMoney(v, 'EUR');
  eq(vu(note([M])), ['won', 1, 1, true, true, ' : gagné (6-4 7-6), ' + sg(8.5), 'ok']);
  eq(vu(note([[...M, { type: 'winner', side: 'B' }]])), ['lost', 1, 1, true, true, ' : perdu (6-4 7-6), ' + sg(-10), 'ok']);
  eq(vu(note([[...M, { type: 'games_ou', ou: 'over', line: 23 }]])).slice(0, 1), ['void'], '23 jeux juste : remboursé');
  // Un combiné : pris au plus tard le jour du premier match, réglé si toutes ses lignes le sont.
  const c = note([M, ['Lucas Martin', 'Emil Larsson', A, 1.5]]);
  eq([c.bet.status, U.dayDiff(c.bet.betDate, auj), c.bet.betType, c.dit], ['won', 3, 'combine', ' : gagné, ' + sg(17.75)]);
  // Une date déjà dite, plus ancienne : elle reste.
  eq(U.dayDiff(note([M], { betDate: U.addDays(auj, -6) }).bet.betDate, auj), 6);
  const reste = r => [r.bet.status, r.bet.selections[0].review && r.bet.selections[0].review.reason, r.dit, r.ton];
  eq(vu(note([['Jonas Berg', 'Nicolas Faure']], { bookmaker: 'Unibet' })).slice(0, 1).concat(note([['Jonas Berg', 'Nicolas Faure']], { bookmaker: 'Unibet' }).dit), ['void', ' : remboursé (6-3 4-1 ab.), ' + sg(0)]);
  eq(note([['Hugo Blanc', 'Ivan Petrov']]).dit, ' : remboursé (forfait), ' + sg(0));
  eq(reste(note([['Jonas Berg', 'Nicolas Faure', { type: 'other' }, 2, 'Aces de Berg']])), ['pending', 'ret', '. À régler à la main : match arrêté avant la fin (6-3 4-1 ab.)', 'warn']);
  eq(reste(note([[...M, { type: 'other' }, 2, 'Aces de Martin']])), ['pending', 'market', '. À régler à la main : marché libre (6-4 7-6)', 'warn']);
  const V = P.liste().find(x => /Volkov/.test(x.pa + x.pb));
  eq(reste(note([[V.pa, V.pb]])).slice(0, 2), ['pending', 'data']);
  // Le résultat dit par l'abonné l'emporte ; il compte quand même au jour du match.
  const d = note([M], { status: 'lost', manualLock: true });
  eq([d.bet.status, d.bet.autoSettled, d.bet.settledAt.slice(0, 10), d.dit], ['lost', false, U.addDays(auj, -1), '']);
  // Un match à venir : rien ne change.
  await BK.MU.load();
  const x = P.ajouter({ stake: 10, bookmaker: 'Winamax', selections: [{ odds: 1.85, mk: A, mu: BK.MU.snapshot(BK.MU.state.cards.find(y => y.id === 'A1')) }] });
  eq([x.bet.status, x.bet.betDate, x.dit], ['pending', auj, '']);
  // Autre sport, noté déjà réglé : son résultat compte au jour du match aussi ; pas de date passée, pas de changement.
  eq(S.addBet({ stake: 10, status: 'won', betDate: '2026-11-28', eventDate: '2026-11-28', selections: [{ sport: 'Football', event: 'Lyon - Lille', pick: 'Lyon', odds: 2 }] }).settledAt, '2026-11-28T21:00:00.000Z');
  eq(S.addBet({ stake: 10, status: 'won', selections: [{ sport: 'Football', event: 'Lyon - Lille', pick: 'Lyon', odds: 2 }] }).settledAt.slice(0, 10), new Date().toISOString().slice(0, 10));
});

essai('déjà joués : ce que le ticket en dit avant d\'enregistrer', async () => {
  const { BK, P } = await joues(), A = { type: 'winner', side: 'A' };
  await P.load();
  const v = (a, b, mk, o) => { const x = P.verdict(BK.MU.snapshot(match(P, a, b)), mk || A, o); return x && [x.etat, x.pourquoi || x.dit, x.score]; };
  eq(v('Lucas Martin', 'Victor Durand'), ['won', 'gagné', '6-4 7-6']);
  eq(v('Lucas Martin', 'Victor Durand', { type: 'games_ou', ou: 'over' }), [null, 'marche', '6-4 7-6']);
  eq(v('Lucas Martin', 'Victor Durand', { type: 'other' }), [null, 'libre', '6-4 7-6']);
  eq([v('Jonas Berg', 'Nicolas Faure'), v('Hugo Blanc', 'Ivan Petrov'), v('Jonas Berg', 'Nicolas Faure', { type: 'set1', side: 'B' }), v('Jonas Berg', 'Nicolas Faure', A, { bookmaker: 'Pinnacle' })],
    [['void', 'remboursé', '6-3 4-1 ab.'], ['void', 'remboursé', 'forfait'], ['lost', 'perdu', '6-3 4-1 ab.'], ['won', 'gagné', '6-3 4-1 ab.']]);
  eq([v('Jonas Berg', 'Nicolas Faure', { type: 'other' }), v('Jonas Berg', 'Nicolas Faure', { type: 'games_ou', ou: 'over' })], [[null, 'libre', '6-3 4-1 ab.'], [null, 'marche', '6-3 4-1 ab.']]);
  const s = (a, b) => ({ mu: BK.MU.snapshot(match(P, a, b)) }), venir = { mu: { src: 'atp', id: 'k', pa: 'Lucas Martin', pb: 'Paolo Rossi', day: BK.U.today(), start: Date.now() + 36e5 } };
  eq([P.finis([s('Lucas Martin', 'Victor Durand')]), P.finis([s('Lucas Martin', 'Victor Durand'), venir]), P.finis([]), P.jourMax([venir]), P.jourMax([venir, s('Lucas Martin', 'Emil Larsson')])],
    [true, false, false, null, BK.U.addDays(BK.U.today(), -3)]);
});

essai('déjà joués : les joueurs lus après l\'enregistrement s\'ajoutent au pari, même réglé ; une fois par affiche, sans rien remplacer', async () => {
  let muet = false;
  const { BK, P, S, lus } = await joues({ paire: (a, b, f) => (muet ? { status: 503, data: {} } : a === 'Tomas Novak' ? { status: 404, data: {} } : sim.paire(a, b, f)) }), A = { type: 'winner', side: 'A' };
  await P.load();
  const photo = (a, b) => BK.MU.snapshot(match(P, a, b)), note = mu => P.ajouter({ stake: 10, bookmaker: 'Winamax', selections: [{ odds: 1.85, mk: A, mu }] }).bet.id, mu = id => brut(S.state.bets.find(b => b.id === id).selections[0].mu);
  const paires = () => lus.filter(x => /^paire/.test(x)), calme = () => attendre(40);
  // Lus avant : ils partent avec le pari.
  const m = photo('Lucas Martin', 'Victor Durand');
  eq([m.passe, m.lu, P.attendus(m)], [true, undefined, true]);
  await Promise.all([P.relever(m), P.relever(m)]);
  const un = mu(note(m));
  eq([un.lu, un.arch, un.srv, un.h2h, un.speed, un.indoor], [true, ['Big Server', 'Pur Terrien'], [82, 44], [1, 0], 72, true]);
  assert.ok(un.elo[0] < 1902 && un.elo[1] > 1768, 'sans les points de ce match : ' + un.elo);
  // Pas encore lus : le pari part tout de suite, il se complète juste après.
  const deux = note(photo('Lucas Martin', 'Victor Durand')), trois = note(photo('Anna Keller', 'Sofia Bruno'));
  assert.equal(mu(trois).lu, undefined);
  await calme();
  eq([mu(deux).lu, mu(trois).lu, mu(trois).arch, mu(trois).h2h, S.state.bets.find(b => b.id === trois).status], [true, true, ['Serveuse-Puncheuse', 'Contre-Attaquante'], [0, 0], 'won']);
  eq(paires(), ['paire Lucas Martin / Victor Durand', 'paire Anna Keller / Sofia Bruno (femmes)'], 'une lecture par affiche');
  // MatchUp n'a pas de fiche pour l'un d'eux : on n'insiste pas.
  const quatre = note(photo('Tomas Novak', 'Bartholomew Featherstonehaugh'));
  await calme();
  eq([mu(quatre).lu, mu(quatre).arch, P.aLire(S.state.bets)], [true, null, []]);
  // Injoignable : rien n'est posé, et ce sera relu plus tard.
  muet = true;
  const cinq = note(photo('Lucas Martin', 'Emil Larsson'));
  await calme();
  eq([mu(cinq).lu, P.aLire(S.state.bets).length], [undefined, 1]);
  // Rien de déjà relevé n'est remplacé.
  eq(brut(P.complete(Object.assign({}, m, { arch: ['Déjà', 'là'] })).arch), ['Déjà', 'là']);
  // Un match plus vieux : ses styles se lisent aussi, mais l'Elo de ce jour-là ne se retrouve plus (trop de matchs depuis).
  muet = false;
  const vieux = n => ({ passe: true, id: 'v' + n, src: 'atp', pa: 'Lucas Martin', pb: 'Victor Durand', surface: 'Hard', day: BK.U.addDays(BK.U.today(), -n) });
  assert.equal(P.aLire([{ selections: [{ mu: vieux(22) }] }]).length, 1);
  const lu = async n => { const x = await P.relever(vieux(n)); return [!!x.arch, !!x.elo]; };
  eq([await lu(1), await lu(22)], [[true, true], [true, false]]);
});

essai('déjà joués : dans l\'analyse, ce qu\'un match fini ne dit plus est « non relevé », pas « inconnu » ni « sans value »', () => {
  const { BK } = site(), ST = BK.Stats, A = { type: 'winner', side: 'A' };
  const cle = (mu, d) => ST.cles({ status: 'won', stake: 10, totalOdds: 2, betType: 'simple', selections: [{ odds: 2, result: 'won', sport: 'Tennis', mk: A, mu: Object.assign({ pa: 'A', pb: 'B', full: true, passe: true, surface: 'Hard' }, mu) }] }, d).join();
  const nul = { elo: null, form: null, srv: null, h2h: null, speed: null, alt: null, arch: null, valueSide: null, pMkt: null, styleEdge: null }, perdus = ['muValue', 'muFav', 'muStyle', 'muPrice', 'muForm', 'muElo', 'muH2H', 'muAlt', 'muServe'];
  perdus.forEach(d => assert.equal(cle(nul, d), ST.NON_RELEVE, d));
  assert.equal(cle(nul, 'muSpeed'), 'Vitesse inconnue', 'la vitesse du court, elle, se lit encore après le match');
  // Le style se relit : tant que les joueurs ne sont pas lus il n'est pas relevé, ensuite il est connu, ou inconnu de MatchUp.
  eq([cle(nul, 'muOpp'), cle(Object.assign({ lu: true }, nul), 'muOpp'), cle(Object.assign({}, nul, { lu: true, arch: ['X', 'Big Server'] }), 'muOpp')], [ST.NON_RELEVE, 'Style inconnu', 'Big Server']);
  eq([cle(Object.assign({}, nul, { elo: [1800, 1700] }), 'muElo').replace(/ \(.*/, ''), cle(Object.assign({}, nul, { speed: 72 }), 'muSpeed')], ['Elo supérieur', 'Court rapide']);
});

essai('déjà joués : dans le mode potes, un match noté après coup se compare par ses joueurs et son jour, pas par son numéro', () => {
  const { P } = potes(), A = { type: 'winner', side: 'A' }, mu = o => Object.assign({ src: 'atp', id: 'p20261220-abc', pa: 'Lucas Martin', pb: 'Victor Durand', day: '2026-12-20' }, o);
  const meme = (m, l, mk) => P._memePari({ sport: 'Tennis', event: 'Lucas Martin - Victor Durand', mk: mk || A, mu: m }, { eventDate: '2026-12-20', sport: 'Tennis' }, Object.assign({ sport: 'Tennis', event: 'Lucas Martin - Victor Durand', mk: A }, l), '2026-12-20');
  // Lui l'avait pris au programme, moi après coup (ou l'inverse, ou les deux) : le même pari quand même.
  eq([meme(mu(), { ref: 'mu:atp:M12' }), meme(mu({ id: 'M12' }), { ref: 'mu:atp:p20261220-abc' }), meme(mu(), { ref: 'mu:atp:p20261220-zzz' }), meme(mu(), {})], [true, true, true, true]);
  eq([meme(mu(), { ref: 'mu:atp:M12', event: 'Victor Durand - Lucas Martin' }), meme(mu(), { ref: 'mu:atp:M12', event: 'Victor Durand - Lucas Martin' }, { type: 'winner', side: 'B' })], [false, true], 'à l\'envers : le bon joueur');
  // Un autre match reste un autre match ; deux numéros du programme se comparent toujours entre eux.
  eq([meme(mu(), { ref: 'mu:atp:M12', event: 'Lucas Martin - Paolo Rossi' }), meme(mu({ day: '2026-12-17' }), { ref: 'mu:atp:M12' }), meme(mu({ id: 'M11' }), { ref: 'mu:atp:M12' }), meme(mu({ id: 'M12' }), { ref: 'mu:atp:M12' })], [false, false, false, true]);
});

essai('phrase : un match déjà joué se retrouve à un jour près, « samedi » suivi d\'un résultat est samedi dernier, un pari gagné n\'est jamais sur un match à venir', () => {
  const { BK } = site(), U = BK.U, auj = '2026-12-23', now = Date.parse(auj + 'T18:00:00Z'), j = n => U.addDays(auj, n);
  const m = (a, b, day, o) => Object.assign({ sport: 'Tennis', comp: 'Lyon', a, b, start: null, day, done: true, passe: true, mu: {} }, o);
  const l = [m('Lucas Martin', 'Victor Durand', j(-1)), m('Lucas Martin', 'Victor Durand', j(-6)), m('Jonas Berg', 'Nicolas Faure', j(-4)), m('Lucas Martin', 'Paolo Rossi', auj, { start: now + 36e5, done: false, passe: undefined })];
  const noms = [].concat(...l.map(x => ['A', 'B'].map(c => ({ nom: c === 'A' ? x.a : x.b, sport: 'Tennis', genre: 'camp', rang: 0, match: x, camp: c }))));
  const lire = t => BK.Phrase.lire(t, { noms: BK.Noms.index(noms), matchs: l, comps: BK.Phrase.competitions([]), livres: U.BOOKS, tags: [], unite: 10, bankroll: 1000, auj, now, sport: null });
  const vu = t => { const d = lire(t), s = d.lignes[0]; return [s.match ? s.match.b : null, s.match ? s.match.day : null, d.jour, d.statut]; };
  eq(vu('hier Martin bat Durand 20 € à 1,85'), ['Victor Durand', j(-1), j(-1), null]);
  eq(vu('Martin bat Durand avant-hier, 20 € à 1,85'), ['Victor Durand', j(-1), j(-2), null], 'un match fini après minuit');
  eq(vu('Martin a battu Durand, 20 € à 1,85'), ['Victor Durand', j(-1), null, 'won'], 'sans jour : le plus récent');
  eq(vu('le 17/12 Martin bat Durand 20 € à 1,85').slice(0, 2), ['Victor Durand', j(-6)]);
  eq(vu('le 20/12 Martin bat Durand 20 € à 1,85')[0], null, 'aucun match ces jours-là');
  // Le 23/12/2026 est un mercredi : « samedi » est à venir, sauf si le résultat est dit.
  eq([vu('samedi Berg a battu Faure 20 € à 1,85'), vu('samedi Berg bat Faure 20 € à 1,85').slice(1)], [['Nicolas Faure', j(-4), j(-4), 'won'], [null, j(3), null]]);
  eq(vu('samedi dernier Berg bat Faure 20 € à 1,85').slice(0, 3), ['Nicolas Faure', j(-4), j(-4)]);
  // Martin joue ce soir : « gagné » parle forcément de son dernier match ; sans résultat, c'est celui de ce soir.
  eq([vu('Martin, 20 € à 1,85, gagné').slice(0, 2), vu('Martin gagne, 20 € à 1,85').slice(0, 2)], [['Victor Durand', j(-1)], ['Paolo Rossi', auj]]);
});

/* ── Match retrouvé plus tard (js/liens.js) ──────────────────────────────── */
essai('camps : un trait d\'union dans un nom ne le coupe pas (« PSG gagne » reste Paris Saint-Germain) ; entre deux camps, si', () => {
  const { BK } = site(), coupe = e => { const c = BK.Sports.sides(e); return c ? c.join(' | ') : null; };
  const uns = ['Paris Saint-Germain', 'Saint-Étienne', 'St-Etienne', 'Real-Madrid', 'Paris-SG', 'Paris-FC', 'Auger-Aliassime', 'Felix Auger-Aliassime', 'Carreno-Busta', 'Jan-Lennard Struff', 'Bourg-en-Bresse',
    'Al-Nassr', 'Cesson-Rennes', 'Bordeaux-Bègles', 'Nouvelle-Zélande', 'Boston-Celtics', 'Maccabi Tel-Aviv', 'Karl-Anthony Towns', '-PSG', 'PSG-', '-'];
  uns.forEach(e => assert.equal(coupe(e), null, e));
  const deux = { 'PSG-OM': 'PSG | OM', 'PSG - OM': 'PSG | OM', 'Inter-Milan': 'Inter | Milan', 'Lazio-Rome': 'Lazio | Rome', 'Real-Sociedad': 'Real | Sociedad', 'Sinner-Alcaraz': 'Sinner | Alcaraz',
    'Saint-Étienne-Lyon': 'Saint-Étienne | Lyon', 'Lyon-Saint-Étienne': 'Lyon | Saint-Étienne', 'Auger-Aliassime-Sinner': 'Auger-Aliassime | Sinner', 'Paris-SG-OM': 'Paris-SG | OM',
    'France-Nouvelle-Zélande': 'France | Nouvelle-Zélande', 'Al-Nassr-Al-Hilal': 'Al-Nassr | Al-Hilal', 'Bordeaux-Toulouse': 'Bordeaux | Toulouse', 'Lakers vs Celtics': 'Lakers | Celtics' };
  Object.keys(deux).forEach(e => assert.equal(coupe(e), deux[e], e));
  // Ce que l'abonné voit : le nom entier.
  BK.Store.boot(null);
  const { dire } = lecteur();
  const b = (event, mk, sport) => BK.Store.normalizeBet({ selections: [{ sport, event, mk, odds: 1.4 }], stake: 20 }).selections[0].pick;
  assert.match(dire('PSG gagne 1,40 20€'), /^Football \| Paris Saint-Germain – \?/);
  eq([b('Paris Saint-Germain', { type: 'res', side: 'A' }, 'Football'), b('Felix Auger-Aliassime', { type: 'winner', side: 'A' }, 'Tennis'), b('Saint-Étienne', { type: 'hcp', side: 'A', line: 1.5 }, 'Football')],
    ['Paris Saint-Germain', 'Felix Auger-Aliassime', 'Saint-Étienne +1,5']);
});

essai('équipes : deux clubs connus d\'un même sport ne se confondent jamais ; les surnoms, si', () => {
  const { BK } = site(), P = BK.Prog, N = BK.Noms.publics().filter(x => x.genre === 'camp' && !BK.Sports.individuel(x.sport)), faux = [];
  N.forEach((a, i) => {
    N.slice(i + 1).forEach(b => { if (a.sport === b.sport && P.memeCamp(a.nom, b.nom)) faux.push(a.nom + ' = ' + b.nom); });
    a.alias.forEach(x => { if (!P.memeCamp(x, a.nom)) faux.push(x + ' ≠ ' + a.nom); });
  });
  eq(faux, []);
  // Un nom du programme qui n'est pas dans la liste : la forme des mots décide.
  const oui = [['Villa', 'Aston Villa FC'], ['Lyon', 'Olympique Lyonnais'], ['Brest', 'Stade Brestois 29'], ['Gladbach', 'Borussia Monchengladbach'], ['Séville', 'Sevilla FC'], ['Allemagne', 'Germany'], ['Stras', 'Strasbourg']],
    non = [['PSG', 'Germany'], ['Villarreal CF', 'Aston Villa FC'], ['Hambourg SV', 'West Ham Utd'], ['Glasgow Rangers FC', 'Angers SCO'], ['Southampton FC', 'South Korea'], ['Paris FC', 'Paris Saint Germain FC']];
  eq([oui.filter(x => !P.memeCamp(...x)), non.filter(x => P.memeCamp(...x))], [[], []]);
  eq(Object.values(P.nomsEquipes(['Allemagne', 'PSG', 'Paris SG', 'PSG'])).map(x => x.nom), ['Allemagne', 'PSG', 'PSG'], 'l\'Allemagne n\'est pas une écriture du PSG');
});

/** Un pari de tennis noté à la main : noté il y a n jours (à midi), pour le match du jour d (jours aussi). */
function note(U, event, n, d, o) {
  o = o || {};
  const auj = U.today(), le = x => U.addDays(auj, x);
  const l = Object.assign({ sport: 'Tennis', event, mk: { type: 'winner', side: 'A' }, odds: 1.8 }, o.ligne);
  return Object.assign({ createdAt: o.pris || (n ? le(n) + 'T11:00:00.000Z' : new Date().toISOString()), betDate: le(n), eventDate: le(d == null ? n : d), stake: 10, bookmaker: 'Winamax', selections: [l].concat(o.plus || []) }, o.pari);
}
const affiche = b => b.selections.map(s => (s.mu ? s.mu.pa + ' - ' + s.mu.pb : s.ev ? s.ev.a + ' - ' + s.ev.b : 'libre') + ' : ' + s.pick).join(' + ');

essai('match retrouvé : un pari de tennis noté à la main trouve son match, puis se règle tout seul ; à l\'envers, sans prénom, avec une initiale', async () => {
  const { BK, S, P, U } = await joues();
  await BK.MU.load(); await P.load();
  const n = (...a) => note(U, ...a);
  [n('Martin - Durand', -2, -1), n('durand vs martin', -2, -1), n('V. Durand - L. Martin', -2, -1, { ligne: { mk: { type: 'games_hcp', side: 'A', line: 4.5 } } }), n('Rossi - Larsson', -1, 0, { ligne: { mk: { type: 'sets_ou', ou: 'over', line: 2.5 } } }),
    n('Keller', -3, -1), n('Rossi (ITA) – Martin (FRA)', 0)].forEach(b => S.addBet(b));
  const p = BK.Liens.relier(S.state.bets);
  assert.equal(p.length, 6, 'tous reliés');
  S.applyPatches(p);
  const vus = S.state.bets.map(b => [affiche(b), b.eventDate === U.today() ? 'auj' : U.dayDiff(U.today(), b.eventDate)]).sort((a, b) => a[0].localeCompare(b[0]));
  eq(vus, [['Anna Keller - Sofia Bruno : Anna Keller', -1], ['Lucas Martin - Paolo Rossi : Paolo Rossi', 'auj'], ['Lucas Martin - Victor Durand : Lucas Martin', -1], ['Lucas Martin - Victor Durand : Victor Durand', -1],
    ['Lucas Martin - Victor Durand : Victor Durand +4,5 jeux', -1], ['Paolo Rossi - Emil Larsson : Plus de 2,5 sets', -1]]);
  const r = await BK.Settle.run(() => S.state.bets);
  S.applyPatches(r.patches);
  eq(S.state.bets.map(b => [b.selections[0].pick, b.status, b.autoSettled]).sort((a, b) => a[0].localeCompare(b[0])), [['Anna Keller', 'won', true], ['Lucas Martin', 'won', true], ['Paolo Rossi', 'pending', false],
    ['Plus de 2,5 sets', 'won', true], ['Victor Durand', 'lost', true], ['Victor Durand +4,5 jeux', 'won', true]]);
  assert.equal(S.state.bets.find(b => b.selections[0].pick === 'Lucas Martin').competition, 'Paris Indoor', 'le tournoi du match');
  assert.equal(BK.Liens.relier(S.state.bets).length, 0, 'rien à refaire');
});

essai('match retrouvé : au moindre doute, rien — un double, un prénom, deux joueurs du même nom, deux affiches possibles, un autre jour', async () => {
  const R = sim.resultats(), j = n => +sim.jourParis(n).replace(/-/g, ''), H = R.recentHistory_v2;
  const joue = (n, g, p) => { (H[g] = H[g] || []).unshift([String(j(n)), p, 'Paris Indoor', 'H', '6-4 6-4', 'R16', 1]); (H[p] = H[p] || []).unshift([String(j(n)), g, 'Paris Indoor', 'H', '4-6 4-6', 'R16', 0]); };
  joue(2, 'Francisco Cerundolo', 'Tomas Martin Etcheverry'); joue(1, 'Juan Manuel Cerundolo', 'Tomas Martin Etcheverry');         // deux frères, le même adversaire
  joue(6, 'Marcos Rey', 'Leo Costa'); joue(4, 'Leo Costa', 'Marcos Rey');                                                          // la même affiche deux fois
  joue(1, 'Alexandre Dupont', 'Igor Sand');
  const { BK, S, P, U } = await joues({ fichiers: { recentHistory_v2: H } });
  await BK.MU.load(); await P.load();
  const lie = (...a) => { const b = S.normalizeBet(Object.assign({ id: 'x' }, note(U, ...a))), p = BK.Liens.relier([b])[0]; return p ? affiche(S.normalizeBet(Object.assign({}, b, p.patch))) : null; };
  const non = { 'un double': ['Martin/Rossi - Berg/Novak', -2, -1], 'un double, avec &': ['Martin & Durand - Rossi & Larsson', -2, -1], 'des prénoms': ['Lucas - Victor', -2, -1], 'un autre joueur': ['Martin - Dupond', -2, -1],
    'un mot de trop': ['Lucas Martinez - Victor Durand', -2, -1], 'noté après coup, trois jours trop tard': ['Martin - Durand', 0, -4], 'deux frères, une affiche': ['Cerundolo - Etcheverry', -3, -1],
    'un nom, deux frères': ['Cerundolo', -3, -1], 'un nom, daté du jour où il a été noté, match d\'heure inconnue': ['Dupont', -1, -1], 'un nom, un autre jour': ['Dupont', -4, -2], 'un nom, le jour d\'après': ['Dupont', -3, 0],
    'la même affiche deux fois, un jour entre les deux': ['Rey - Costa', -8, -5], 'une particule': ['Van - De', -2, -1] };
  Object.keys(non).forEach(k => assert.equal(lie(...non[k]), null, k));
  eq([lie('F. Cerundolo - Etcheverry', -3, -2), lie('J. Cerundolo - Martin Etcheverry', -3, -1), lie('Juan Manuel Cerundolo', -3, -1), lie('Dupont', -3, -1), lie('Costa - Rey', -8, -4), lie('Rey - Costa', -8, -6)],
    ['Francisco Cerundolo - Tomas Martin Etcheverry : Francisco Cerundolo', 'Juan Manuel Cerundolo - Tomas Martin Etcheverry : Juan Manuel Cerundolo', 'Juan Manuel Cerundolo - Tomas Martin Etcheverry : Juan Manuel Cerundolo',
      'Alexandre Dupont - Igor Sand : Alexandre Dupont', 'Leo Costa - Marcos Rey : Leo Costa', 'Marcos Rey - Leo Costa : Marcos Rey'], 'assez précis : un seul match possible');
  // Une date laissée à celle de la saisie : les jours suivants comptent aussi, mais seulement une fois les résultats lus.
  const x = await joues(), b = x.S.normalizeBet(Object.assign({ id: 'x' }, note(x.U, 'Martin - Rossi', -3))), n = () => x.BK.Liens.relier([b]).length;
  await x.BK.MU.load();
  const avant = n();
  await x.P.load();
  eq([avant, n()], [0, 1], 'au programme ce soir, mais ils ont pu se croiser depuis trois jours : on regarde d\'abord');
});

essai('match retrouvé : un nom seul, noté sans dire le jour ni l\'heure — cinq jours après, son seul match de ces jours-là', async () => {
  const R = sim.resultats(), H = R.recentHistory_v2, j = n => sim.jourParis(n).replace(/-/g, '');
  const joue = (n, g, p) => { (H[g] = H[g] || []).push([j(n), p, 'Paris Indoor', 'H', '6-4 6-4', 'R16', 1]); (H[p] = H[p] || []).push([j(n), g, 'Paris Indoor', 'H', '4-6 4-6', 'R16', 0]); };
  joue(6, 'Alexandre Dupont', 'Igor Sand'); joue(5, 'Hugo Seul', 'Ugo Tiers'); joue(6, 'Nils Deux', 'Aldo Quart'); joue(4, 'Nils Deux', 'Bruno Cinq'); joue(4, 'Paul Tardif', 'Carl Six'); joue(3, 'Eric Frais', 'Denis Sept');
  for (const caps of [{}, { premium: false, mu: false, acces: false }]) {
    const { BK, S, P, U } = await joues({ fichiers: { recentHistory_v2: H }, caps });
    if (BK.Caps.mu) await BK.MU.load();
    const lie = async (event, n) => {
      const b = S.normalizeBet(Object.assign({ id: 'x' }, note(U, event, -n)));
      await BK.Finaux.lire(BK.Liens.reste([b]).jours);
      const p = BK.Liens.relier([b])[0];
      return p ? affiche(S.normalizeBet(Object.assign({}, b, p.patch))) : null;
    };
    eq([await lie('Dupont', 6), await lie('Dupont', 7), await lie('Sand', 6), await lie('Seul', 5)], ['Alexandre Dupont - Igor Sand : Alexandre Dupont', 'Alexandre Dupont - Igor Sand : Alexandre Dupont',
      BK.Caps.mu ? 'Alexandre Dupont - Igor Sand : Igor Sand' : 'Igor Sand - Alexandre Dupont : Igor Sand', 'Hugo Seul - Ugo Tiers : Hugo Seul']);
    eq([await lie('Deux', 6), await lie('Tardif', 6), await lie('Frais', 3)], [null, null, null], 'deux matchs ; le surlendemain seulement ; pas encore cinq jours');
  }
  // Le serveur n'a pas servi le premier de ces jours : son match a pu tomber là, on ne relie pas à celui du lendemain.
  for (const [sans, n] of [[0, 1], [1, 0]]) {
    const { BK, S, U } = await joues({ fichiers: { recentHistory_v2: H }, caps: { premium: false, mu: false, acces: false }, tennis: v => Object.assign({}, v, { jours: v.jours.filter(x => !sans || x !== sim.jourParis(6)) }) });
    const b = S.normalizeBet(Object.assign({ id: 'x' }, note(U, 'Seul', -6))), c = S.normalizeBet(Object.assign({ id: 'y' }, note(U, 'Seul - Tiers', -6)));
    await BK.Finaux.lire(BK.Liens.reste([b]).jours);
    eq([BK.Liens.relier([b]).length, BK.Liens.relier([c]).length], [n, n], sans + ' jour non servi');
  }
  // Noté la veille du dernier jour que garde le serveur : ce premier jour-là ne se lit plus. Même jour, on relie ; le lendemain, non.
  joue(180, 'Odon Vieux', 'Yann Ancien');
  const { BK, S, U, ctx } = await joues({ fichiers: { recentHistory_v2: H }, caps: { premium: false, mu: false, acces: false } });
  const lie = (event, d) => BK.Liens.relier([S.normalizeBet(Object.assign({ id: 'x' }, note(U, event, d, d)))]).length;
  await BK.Finaux.lire(BK.Finaux.jours(U.addDays(U.today(), -181), U.today()));
  eq([lie('Vieux - Ancien', -180), lie('Vieux - Ancien', -181), lie('Seul - Tiers', -6)], [1, 0, 1]);
  // Résultats lus il y a plus de dix minutes : un match d'un autre jour que celui du pari attend qu'on les relise.
  if (U.today(Date.now() + 12 * 60e3) === U.today()) {
    vm.runInContext('(function () { var v = Date.now; Date.now = function () { return v() + 11 * 60e3; }; })()', ctx);
    eq([lie('Seul - Tiers', -6), lie('Seul - Tiers', -5)], [0, 1]);
  }
});

essai('tennis pour tous : un compte sans abonnement — son pari trouve son match et se règle, abandon compris ; rien de l\'analyse MatchUp n\'est lu ni gardé', async () => {
  const x = await joues({ caps: { premium: false, mu: false, acces: false } }), { BK, S, U, lus } = x, A = { type: 'winner', side: 'A' };
  const n = (event, d, o) => S.addBet(note(U, event, d - 1, d, o)).id, pari = id => S.state.bets.find(b => b.id === id);
  const passe = async () => { await BK.Liens.passer(); S.applyPatches((await BK.Settle.run(() => S.state.bets)).patches); };
  const droit = n('Martin - Durand', -1), envers = n('Durand - L. Martin', -1, { ligne: { mk: { type: 'games_hcp', side: 'A', line: 4.5 } } }), femme = n('Riya Shah', -4),
    abandon = n('Berg - Faure', -1), garantie = n('Berg - Faure', -1, { pari: { bookmaker: 'Pinnacle' } }), libre = n('Martin - Larsson', -3, { ligne: { mk: { type: 'other' }, market: 'Premier break', pick: 'Martin' } }),
    pasSur = n('Rossi - Volkov', -5), vieux = n('Martin - Rossi', -20), inconnu = n('Inconnu - Personne', -1);
  await passe();
  const dit = id => { const b = pari(id), s = b.selections[0]; return [affiche(b), b.status, s.review ? s.review.reason : s.settle ? s.settle.score : '', b.autoSettled]; };
  eq([droit, envers, femme, abandon, garantie, libre, pasSur, vieux, inconnu].map(dit), [
    ['Lucas Martin - Victor Durand : Lucas Martin', 'won', '6-4 7-6', true],
    ['Victor Durand - Lucas Martin : Victor Durand +4,5 jeux', 'won', '4-6 6-7', true],
    ['Riya Shah - Lena Vogt : Riya Shah', 'won', '6-7 6-4 6-1', true],
    ['Jonas Berg - Nicolas Faure : Jonas Berg', 'void', '6-3 4-1 ab.', true],
    ['Jonas Berg - Nicolas Faure : Jonas Berg', 'won', '6-3 4-1 ab.', true],
    ['Lucas Martin - Emil Larsson : Martin', 'pending', 'market', false],
    ['Paolo Rossi - Dmitri Volkov : Paolo Rossi', 'pending', 'data', false],
    ['Lucas Martin - Paolo Rossi : Lucas Martin', 'won', '6-4 6-4', true],
    ['libre : Inconnu', 'pending', '', false]]);
  // La photo : l'affiche, le tournoi, le tour. Pas un relevé, pas une cote, pas une analyse.
  const s = pari(droit).selections[0], ev = Object.assign({}, s.ev), day = U.addDays(U.today(), -1);
  assert.ok(/^mt:atp:p\d{8}-\w+$/.test(ev.id) && s.mu === null, ev.id);
  delete ev.id; delete ev.at;
  eq(ev, { sport: 'Tennis', comp: 'Paris Indoor', key: 'atp', start: null, day, time: '', a: 'Lucas Martin', b: 'Victor Durand', odds: null, closing: null, circuit: 'ATP', tier: '250', surface: 'Hard', round: '8e de finale', qualif: false });
  eq([pari(droit).eventDate, pari(droit).competition, s.sport, s.settle.by, s.settle.winner], [day, 'Paris Indoor', 'Tennis', 'matchup', 'A']);
  assert.ok(lus.length && lus.every(f => /^tennis/.test(f)), 'aucun autre fichier de MatchUp : ' + lus.join(', '));
  // Rangé, relu, renvoyé par le serveur : la même ligne.
  eq(S.normalizeBet(brut(pari(droit))).selections[0].ev, s.ev);
  // La fiche : surface et niveau officiels, comme pour un Premium.
  const f = id => { const t = BK.Tournois.fiche(pari(id).selections[0]); return [t.surface, t.cat, t.circuit]; };
  eq([f(droit), f(femme), f(abandon)], [['Hard', '250', 'ATP'], ['Hard', 'I', 'ITF'], ['Clay', 'C', 'CH']]);
  // Une pause volontaire n'arrête pas le règlement : le pari est déjà pris.
  S.pause = () => ({ fin: Date.now() + 1e6 });
  const apres = n('Rossi - Larsson', -1);
  await passe();
  eq(dit(apres).slice(0, 3), ['Paolo Rossi - Emil Larsson : Paolo Rossi', 'won', '3-6 6-3 6-4']);
  // Sans compte : pas une requête, rien de promis.
  BK.Auth.user = null; lus.length = 0;
  const seul = n('Keller - Bruno', -1);
  await passe();
  eq([dit(seul).slice(0, 2), lus, BK.Liens.possible(pari(seul))], [['libre : Keller', 'pending'], [], false]);
});

essai('tennis pour tous : réglé seulement quand tous les jours possibles ont été lus ; le serveur muet n\'est pas harcelé, ce qui a été lu sert quand même', async () => {
  let muet = false, sans = 0;
  const { BK, S, U, lus, ctx } = await joues({ caps: { premium: false, mu: false, acces: false }, refus: f => f === 'tennis' && muet, tennis: v => (sans ? Object.assign({}, v, { jours: v.jours.slice(sans) }) : v) });
  const F = BK.Finaux, l = n => F.jours(U.addDays(U.today(), -n), U.today()), lectures = () => lus.splice(0);
  // Un jour que le serveur n'a pas servi (trop vieux pour lui) n'est pas un jour sans match.
  const s = { mu: null, ev: { id: 'mt:x', sport: 'Tennis', a: 'Lucas Martin', b: 'Victor Durand', day: U.addDays(U.today(), -1), key: 'atp' }, mk: { type: 'winner', side: 'A' } };
  const regle = () => { const r = BK.Settle.resultat(s, F.idx(), Date.now()); return r && r.score; };
  eq([regle(), F.lus(l(2))], [null, false], 'rien de lu');
  sans = 1; await F.lire(l(2));
  eq([regle(), F.lus(l(2)), F.lus(l(1)), F.frais(l(2))], [null, false, true, true], 'la veille du match manque : le résultat attend');
  sans = 0; await F.lire(l(2), true);
  eq([regle(), F.lus(l(2)), lectures()], ['6-4 7-6', true, ['tennis 3', 'tennis 3']]);
  // Déjà lus : rien de redemandé. Plus de 31 jours : plusieurs lectures, l'une après l'autre ; seulement ceux qui manquent.
  await F.lire(l(2)); await Promise.all([F.lire(l(39)), F.lire(l(39)), F.lire(l(10))]);
  eq([lectures(), F.lus(l(39)), F.enCours()], [['tennis 31', 'tennis 6'], true, false]);
  eq([F.jours(U.addDays(U.today(), -400), U.addDays(U.today(), -179)).length, F.jours(U.today(), U.addDays(U.today(), 9)), F.jours('', U.today()), F.jours('n\'importe quoi', '')], [2, [U.today()], [], []]);
  // Onze minutes plus tard, les trois derniers jours ont pu recevoir des résultats ; les autres attendent six heures.
  const avance = m => vm.runInContext('(function () { var v = Date.now; Date.now = function () { return v() + ' + m + ' * 60e3; }; })()', ctx);
  if (U.today(Date.now() + 12 * 60e3) === U.today()) {
    avance(11); await F.lire(l(39));
    eq(lectures(), ['tennis 3']);
    // Muet : une erreur dite, pas redemandé pendant trente secondes, et ce qui est connu reste.
    avance(11); muet = true;
    const rate = async force => { try { await F.lire(l(2), force); return ''; } catch (e) { return e.message.replace(/ \(.*/, ''); } };
    const g = F.gen();
    eq([await rate(), await rate(), lectures().length, F.muet(), F.gen() > g, regle()], ['Les résultats du tennis n\'ont pas répondu', 'Les résultats du tennis n\'ont pas répondu', 2, true, true, '6-4 7-6'], 'relu une fois tout de suite, puis plus rien');
    // Un pari dont les jours sont connus se règle quand même.
    const b = S.addBet({ stake: 10, bookmaker: 'Betclic', selections: [{ sport: 'Tennis', ev: s.ev, mk: s.mk, odds: 1.8 }] }), r = await BK.Settle.run(() => S.state.bets);
    eq([r.patches.map(x => [x.id === b.id, x.patch.status]), r.errors.length], [[[true, 'won']], 1]);
    muet = false;
    eq([await rate(true), F.muet()], ['', false], 'demandé par l\'abonné : tout de suite');
  }
  // Une réponse qui n'est pas la bonne (vieux serveur : les paris du compte) n'est jamais prise pour « aucun match ».
  const y = await joues({ tennis: () => ({ bets: [] }) });
  await assert.rejects(() => y.BK.Finaux.lire([y.U.today()]));
  eq([y.BK.Finaux.lus([y.U.today()]), y.BK.Finaux.muet()], [false, true]);
});

essai('tennis pour tous : un match du programme se règle aux résultats, même si ses joueurs s\'y écrivent autrement ; dans le doute, non', async () => {
  const R = sim.resultats(), H = R.recentHistory_v2, W = R.recentHistory_wta, j = n => sim.jourParis(n).replace(/-/g, '');
  const joue = (T, n, g, p, s) => { (T[g] = T[g] || []).push([j(n), p, 'Paris Indoor', 'H', s || '6-4 6-3', 'QF', 1]); (T[p] = T[p] || []).push([j(n), g, 'Paris Indoor', 'H', s ? '4-6 6-3 2-6' : '4-6 3-6', 'QF', 0]); };
  joue(H, 1, 'Daniel Evans', 'Alex De Minaur'); joue(W, 1, 'Xinyu Wang', 'Mia Dubois', '6-4 3-6 6-2'); joue(H, 1, 'Juan Manuel Cerundolo', 'Alexandre Dupont');
  joue(H, 1, 'Francisco Cerundolo', 'Arthur Dupont');
  const { BK, U } = await joues({ caps: { premium: false, mu: false }, fichiers: { recentHistory_v2: H, recentHistory_wta: W } }), F = BK.Finaux, SE = BK.Settle, hier = U.addDays(U.today(), -1);
  await F.lire(F.jours(U.addDays(hier, -1), U.today()));
  const lit = (a, b, o) => { const r = SE.resultat({ ev: Object.assign({ id: 'oa:1', sport: 'Tennis', a, b, day: hier, start: Date.now() - 20 * 36e5, key: 'tennis_atp_paris' }, o) }, F.idx(), Date.now()); return r && [r.winner, r.score]; };
  const wta = { key: 'tennis_wta_linz' }, rien = { key: 'tennis' };
  eq([lit('Dan Evans', 'Alex de Minaur'), lit('Alex de Minaur', 'Dan Evans'), lit('Wang Xinyu', 'Mia Dubois', wta), lit('Wang Xinyu', 'M. Dubois', rien), lit('Lucas Martin', 'Victor Durand', rien)],
    [['A', '6-4 6-3'], ['B', '4-6 3-6'], ['A', '6-4 3-6 6-2'], ['A', '6-4 3-6 6-2'], ['A', '6-4 7-6']]);
  eq([lit('Cerundolo', 'Dupont'), lit('Dan Evans', 'Alex de Minaur', wta), lit('Dan Evans', 'Alex de Minaur', { day: U.addDays(hier, -9) }), lit('A. Martin / B. Rossi', 'C. Durand / D. Larsson'), lit('Dan Evans', 'Alex de Minaur', { start: Date.now() - 60e3 }),
    lit('Dan Evans', 'Alex de Minaur', { sport: 'MMA' })], [null, null, null, null, null, null], 'deux frères ; l\'autre circuit ; un autre jour ; un double ; à peine commencé ; un combat');
  // Un nom écrit désigne-t-il ce joueur ? Une particule ou une lettre seule ne suffit pas ; deux prénoms différents, ce sont deux joueurs.
  eq([['De', 'Alex De Minaur'], ['O', 'Christopher O Connell'], ['OConnell', 'Christopher O Connell'], ['A. de Minaur', 'Alex De Minaur'], ['Minaur', 'Alex De Minaur']].map(x => F.joueur(...x)), [false, false, true, true, true]);
  eq([['Dan Evans', 'Daniel Evans'], ['Emerson Jones', 'Francesca Jones'], ['Francisco Cerundolo', 'Juan Manuel Cerundolo']].map(x => F.memeJoueur(...x)), [true, false, false]);
  // Ce que le site en dit : réglé tout seul avec un compte ; un double, un marché libre ou incomplet, sans compte : non.
  const ligne = (o, mk) => ({ ev: Object.assign({ id: 'oa:1', sport: 'Tennis', a: 'Dan Evans', b: 'Alex de Minaur', day: hier, start: Date.now() + 36e5, key: 'tennis_atp_paris' }, o), mk: mk || { type: 'winner', side: 'A' } }), P = BK.Prog;
  eq([P.regleSeul(ligne()), P.regleSeul(ligne({ a: 'A. Martin / B. Rossi', b: 'C. Durand / D. Larsson' })), P.regleSeul(ligne({}, { type: 'other' })), P.regleSeul(ligne({}, { type: 'games_ou', ou: 'over' })), P.regleSeul(ligne({ sport: 'MMA' }))], [true, false, false, false, false]);
  assert.ok(/Réglé automatiquement au score final/.test(P.autoLine(ligne())));
  const att = l => P.attente({ selections: [l] });
  eq(att(ligne({ start: Date.now() - 36e5 })), 'En attente du score final (mis à jour toutes les 3 h environ)');
  BK.Caps.autoSettle = false;
  eq([P.regleSeul(ligne()), /tu tapes le score/.test(P.autoLine(ligne())), att(ligne({ start: Date.now() - 36e5 }))], [false, true, null]);
  // Le programme ne règle toujours pas le tennis avec son score à lui : il ne dit rien d'un abandon.
  assert.equal(P.auto('Tennis'), false);
});

essai('tennis : surface et niveau d\'un match retrouvé dans les résultats ; ce que l\'abonné a précisé reste quand les résultats ne le disent pas', () => {
  const { BK } = site(), T = BK.Tournois, f = (ev, o) => { const x = T.fiche(Object.assign({ sport: 'Tennis', comp: ev.comp, ev: Object.assign({ circuit: 'ATP' }, ev) }, o)); return [x.surface, x.cat, x.circuit]; };
  eq([f({ comp: 'Rio De Janeiro', circuit: 'CH', tier: 'C', surface: 'Clay' }), f({ comp: 'Rio De Janeiro', tier: '500', surface: 'Clay' })], [['Clay', 'C', 'CH'], ['Clay', '500', 'ATP']], 'un Challenger en décembre, un ATP 500 en février');
  eq(f({ comp: 'Vienna', tier: '500', surface: 'Hard' }), ['HardIn', '500', 'ATP'], 'les résultats disent « dur » ; le nom dit que c\'est en salle');
  eq([f({ comp: 'Quelque Part', tier: null, surface: 'Hard' }, { surface: 'HardIn', cat: 'C' }), f({ comp: 'Quelque Part', surface: 'Clay' }, { surface: 'HardIn' }), f({ comp: 'Quelque Part', surface: null }, { surface: 'Grass' }), f({ comp: 'Quelque Part', surface: null })],
    [['HardIn', null, 'ATP'], ['Clay', null, 'ATP'], ['Grass', null, 'ATP'], [null, null, 'ATP']]);
  eq([f({ comp: 'W35 Pune', circuit: 'ITF', tier: 'ITF', surface: 'Hard' }), f({ comp: 'Linz', circuit: 'WTA', tier: '500', surface: 'Hard' })[1]], [['Hard', 'I', 'ITF'], '500']);
  // La règle d'abandon du bookmaker suit le même niveau ; un match de qualification du Grand Chelem se joue en deux sets gagnants.
  const c = (ev, o) => { const x = BK.Abandon.contexte(Object.assign({ sport: 'Tennis', comp: ev.comp, ev: Object.assign({ circuit: 'ATP', surface: 'Hard' }, ev) }, o), { bookmaker: 'Winamax' }); return [x.niveau, x.cinq]; };
  eq([c({ comp: 'Rio De Janeiro', circuit: 'CH', tier: 'C' }), c({ comp: 'Australian Open', tier: 'G' }), c({ comp: 'Australian Open', tier: 'G', qualif: true }), c({ comp: 'Australian Open', tier: 'G', circuit: 'WTA' })], [['bas', false], ['haut', true], ['haut', false], ['haut', false]]);
});

essai('match retrouvé : un nom seul attend le match du jour, pas celui déjà fini quand le pari a été noté', async () => {
  const { BK, S, U, ctx } = await joues();
  vm.runInContext(sim.HORAIRE, ctx);
  await BK.MU.load();
  const lie = (event, pris) => { const b = S.normalizeBet(Object.assign({ id: 'x' }, note(U, event, 0, 0, { pris }))), p = BK.Liens.relier([b])[0]; return p ? affiche(S.normalizeBet(Object.assign({}, b, p.patch))) : null; };
  const h = n => new Date(Date.now() + n * 36e5).toISOString();
  const a1 = BK.MU.state.cards.find(c => c.id === 'A1'), a3 = BK.MU.state.cards.find(c => c.id === 'A3'), auj = U.today();
  // Près de minuit, ces matchs simulés tombent un autre jour : rien à dire alors.
  if (a1.day === auj) eq([lie('L. Martin'), lie('Rossi'), lie('Martin')], ['Lucas Martin - Paolo Rossi : Lucas Martin', 'Lucas Martin - Paolo Rossi : Paolo Rossi', null], '« Martin » : Lucas, ou Tomas Martin Etcheverry');
  if (a3.day === auj && U.today(Date.now() - 36e5) === auj) eq([lie('Petrov', h(-1)), lie('Petrov', h(0.4))], ['Hugo Blanc - Ivan Petrov : Ivan Petrov', null], 'commencé il y a 3 h');
});

essai('match retrouvé : réservé aux paris en attente sans match ; verrouillé, à vérifier, réglé, autre sport ou sans compte : on n\'y touche pas', async () => {
  const { BK, S, P, U } = await joues();
  await BK.MU.load(); await P.load();
  const n = o => S.normalizeBet(Object.assign({ id: 'x' }, note(U, 'Martin - Durand', -2, -1, o))), relie = o => BK.Liens.relier([n(o)]).length;
  const RIEN = { mu: false, fin: false, prog: false, jours: [], journees: [] };
  eq(BK.Liens.reste([S.normalizeBet(note(U, 'Martin/Rossi - Berg/Novak', -2, -1))]), RIEN, 'un double : pas même cherché, les résultats n\'ont que les simples');
  eq([relie(), relie({ pari: { manualLock: true } }), relie({ pari: { status: 'won' } }), relie({ ligne: { result: 'won' } }), relie({ ligne: { review: { reason: 'manual', score: '6-4 6-4' } } }), relie({ ligne: { sport: 'MMA' } }), relie({ ligne: { sport: 'Football' } })],
    [1, 0, 0, 0, 0, 0, 0]);
  // Un combiné : chaque ligne trouve le sien ; celle qui n'en a pas attend.
  const c = S.addBet(note(U, 'Martin - Durand', -2, -1, { plus: [{ sport: 'Tennis', event: 'Rossi - Larsson', mk: { type: 'winner', side: 'B' }, odds: 2 }, { sport: 'Tennis', event: 'Inconnu - Personne', mk: { type: 'winner', side: 'A' }, odds: 1.5 }] }));
  S.applyPatches(BK.Liens.relier(S.state.bets));
  S.applyPatches((await BK.Settle.run(() => S.state.bets)).patches);
  const b = S.state.bets.find(x => x.id === c.id);
  eq([affiche(b), b.selections.map(s => s.result), b.status], ['Lucas Martin - Victor Durand : Lucas Martin + Paolo Rossi - Emil Larsson : Emil Larsson + libre : Inconnu', ['won', 'lost', 'pending'], 'lost'], 'une ligne perdue suffit');
  // Marché écrit à sa façon : le match est retrouvé, le score rappelé, le réglage reste à la main.
  const l = S.addBet(note(U, 'Martin - Durand', -2, -1, { ligne: { mk: { type: 'other' }, market: 'Premier break', pick: 'Martin' } }));
  S.applyPatches(BK.Liens.relier(S.state.bets));
  S.applyPatches((await BK.Settle.run(() => S.state.bets)).patches);
  const y = S.state.bets.find(x => x.id === l.id);
  eq([y.status, y.selections[0].market, y.selections[0].pick, y.selections[0].review.reason, y.selections[0].review.score], ['pending', 'Premier break', 'Martin', 'market', '6-4 7-6']);
  // L'abonné à 5 € retrouve son match aussi, sans rien de l'analyse MatchUp ; sans compte, on ne cherche rien.
  BK.Caps = { account: true, acces: true, premium: false, mu: false, autoSettle: true };
  const lien = BK.Liens.relier([n()])[0].patch.selections[0], hier = U.addDays(U.today(), -1);
  eq([lien.mu, lien.ev.a, lien.ev.odds, BK.Liens.reste([n()])], [null, 'Lucas Martin', null, { mu: false, fin: true, prog: false, jours: [U.addDays(hier, -1), hier, U.today()], journees: [] }]);
  BK.Auth.user = null;
  eq([relie(), BK.Liens.reste([n()])], [0, RIEN]);
});

essai('match retrouvé : relié longtemps après, la value et la cote du marché de ce moment-là sont « non relevées » ; tout de suite après, elles comptent', async () => {
  const { BK, S, U } = await joues(), ST = BK.Stats;
  await BK.MU.load();
  const photo = pris => { const b = S.normalizeBet(Object.assign({ id: 'x' }, note(U, 'Martin - Rossi', 0, 0, { pris }))); return S.normalizeBet(Object.assign({}, b, BK.Liens.relier([b])[0].patch)); };
  const dit = b => ['muValue', 'muPrice', 'muFav', 'muElo', 'muArch'].map(k => ST.key(b, k)), frais = photo(), tard = photo(new Date(Date.now() - 2 * 36e5).toISOString());
  eq([dit(frais).slice(0, 3), frais.selections[0].mu.tard], [['Dans le sens de la value', 'Moins bien payé que le marché', 'Favori du marché'], undefined]);
  eq([dit(tard).slice(0, 2), tard.selections[0].mu.tard, tard.selections[0].mu.odds], [['Non relevé', 'Non relevé'], true, null]);
  eq(dit(tard).slice(2), dit(frais).slice(2), 'ce qui ne bouge pas en quelques heures reste');
});

essai('match retrouvé : les résultats ne sont lus que s\'il le faut, pour les seuls jours utiles, et pas à chaque passage pour un pari introuvable', async () => {
  let muet = false;
  const x = await joues({ refus: f => f === 'tennis' && muet });
  /** Un passage : les paris reliés (leur premier joueur), et ce qui a été lu des résultats. */
  const passe = async () => { x.lus.length = 0; const l = await x.BK.Liens.passer(); return [l.map(id => x.S.state.bets.find(b => b.id === id).selections[0].mu.pa), x.lus.filter(f => /^tennis/.test(f))]; };
  const pari = (...a) => x.S.addBet(note(x.U, ...a));
  eq([await passe(), x.lus.length], [[[], []], 0], 'aucun pari : aucune lecture');
  pari('Martin - Rossi', 0);
  eq(await passe(), [['Lucas Martin'], []], 'au programme : il suffit');
  pari('Inconnu - Personne', 0, 3);
  eq(await passe(), [[], []], 'match à venir : pas encore de résultat à chercher');
  pari('Durand - Martin', -2, -1); pari('Autre - Inconnu', -2, -1);
  eq(await passe(), [['Lucas Martin'], ['tennis 3']], 'la veille, le jour dit et le lendemain');
  eq(await passe(), [[], []], 'déjà lus : l\'autre pari reste introuvable, sans rien relire');
  pari('Shah - Vogt', -5, -4);
  muet = true;
  eq((await passe())[0], [], 'les résultats ne répondent pas');
  eq(await passe(), [[], []], 'pas redemandé tout de suite');
  muet = false;
  vm.runInContext('(function () { var v = Date.now; Date.now = function () { return v() + 31e3; }; })()', x.ctx);
  eq((await passe())[0], ['Riya Shah'], 'trente secondes après, si');
  const reste = (...a) => { const r = x.BK.Liens.reste([x.S.normalizeBet(note(x.U, ...a))]); return [r.mu, r.jours.length]; };
  eq([reste('Durand - Martin', -31, -30), reste('Durand', -31, -30), reste('Durand - Martin', -200, -199)], [[true, 3], [true, 17], [false, 0]], 'un nom seul : deux semaines de plus, pour voir qui d\'autre le porte ; trop vieux : plus cherché');
});

essai('match retrouvé : sports d\'équipe, par tous les abonnés — surnoms, à l\'envers, un seul nom ; puis réglé au score final', async () => {
  const h = n => new Date(Date.now() + n * 36e5).toISOString(), jour = n => sim.jourParis(-n);
  let evs = [evProg({ id: 'oa:1', start: jour(2) + 'T20:00:00Z' }), evProg({ id: 'oa:2', start: jour(1) + 'T18:00:00Z', a: 'Manchester City', b: 'Liverpool', comp: 'Premier League' }),
    evProg({ id: 'oa:3', start: jour(3) + 'T18:00:00Z', a: 'Lyon', b: 'Monaco' }), evProg({ id: 'oa:4', start: jour(3) + 'T18:00:00Z', a: 'Boston Celtics', b: 'Miami Heat', sport: 'Basketball', comp: 'NBA' })];
  const { BK } = siteProgramme(() => evs), S = BK.Store, U = BK.U;
  await BK.Prog.load();
  const pari = (event, n, d, o) => note(U, event, n, d, Object.assign({}, o, { ligne: Object.assign({ sport: 'Football', mk: { type: 'res', side: 'A' } }, o && o.ligne) }));
  const lie = (...a) => { const b = S.normalizeBet(Object.assign({ id: 'x' }, pari(...a))), p = BK.Liens.relier([b])[0]; return p ? affiche(S.normalizeBet(Object.assign({}, b, p.patch))) : null; };
  eq([lie('PSG - OM', -1, 2), lie('Marseille - Paris Saint-Germain', -1, 2), lie('PSG', -1, 2), lie('PSG - OM', -1), lie('PSG - OM', -1, null, { ligne: { comp: 'Ligue 1' } })],
    ['Paris SG - Marseille : Paris SG', 'Paris SG - Marseille : Marseille', 'Paris SG - Marseille : Paris SG', 'Paris SG - Marseille : Paris SG', 'Paris SG - Marseille : Paris SG']);
  const non = { 'un autre jour': ['PSG - OM', -1, 1], 'un nom, daté du jour où il a été noté': ['PSG', -1], 'une autre compétition, jour pas dit': ['PSG - OM', -1, null, { ligne: { comp: 'Coupe de France' } }],
    'deux clubs à Manchester': ['Manchester', -1, 1], 'les féminines': ['PSG Féminines - OM', -1, 2], 'les jeunes': ['PSG U19 - OM U19', -1, 2], 'un autre sport': ['PSG - OM', -1, 2, { ligne: { sport: 'Handball' } }],
    'une équipe inconnue': ['PSG - Lens', -1, 2], 'un joueur, sans son match': ['', -1, 2, { ligne: { mk: { type: 'p_goal', player: 'Ousmane Dembélé' } } }] };
  Object.keys(non).forEach(k => assert.equal(lie(...non[k]), null, k));
  assert.equal(lie('Manchester - Liverpool', -1, 1), 'Manchester City - Liverpool : Manchester City', 'l\'adversaire et le jour tranchent');
  eq(lie('Paris Saint-Germain - Marseille', -1, 2, { ligne: { mk: { type: 'p_goal', player: 'Ousmane Dembélé' } } }), 'Paris SG - Marseille : Ousmane Dembélé buteur', 'un pari sur un joueur garde sa question');
  // Réglé au score final ; la cote de clôture compte, le pari a été noté avant le match.
  const [a, b] = ['Marseille - PSG', 'PSG'].map((e, i) => S.addBet(pari(e, -1, 2, { ligne: { mk: i ? { type: 'res', side: 'A' } : { type: 'dc', dc: '1X' }, odds: 1.6 } })));
  S.applyPatches(BK.Liens.relier(S.state.bets));
  evs = [Object.assign({}, evs[0], { start: h(-3), done: true, score: [2, 1], close: { h2h: [1.45, 4.6, 6.8], pin: [1.48, 4.8, 7.2], n: 6, src: 'fr', at: h(-3.1) } })];
  await BK.Prog.load(true);
  S.applyPatches(BK.Prog.refresh(S.state.bets));
  const r = id => S.state.bets.find(x => x.id === id);
  eq([[r(a.id).status, r(a.id).selections[0].pick, r(a.id).selections[0].settle.score], [r(b.id).status, r(b.id).autoSettled]], [['lost', 'Nul ou Marseille', 'Paris SG 2-1 Marseille'], ['won', true]]);
  assert.ok(BK.Stats.clvOf(r(b.id)) > 0, 'la clôture compte');
  // Sans accès : rien.
  BK.Caps = { acces: false, mu: false };
  eq([lie('PSG - OM', -1, 2), BK.Liens.reste([S.normalizeBet(pari('PSG - OM', -1, 2))]).prog], [null, false]);
});

essai('match retrouvé : la nuit américaine et les affiches qui se répètent', async () => {
  const auj = sim.jourParis(), j = n => sim.jourParis(-n), nuit = (id, n, a, b) => evProg({ id, sport: 'Basketball', comp: 'NBA', start: j(n) + 'T01:30:00Z', a, b });
  const { BK } = siteProgramme([nuit('oa:h', 0, 'Los Angeles Lakers', 'Boston Celtics'), nuit('oa:s', 1, 'Los Angeles Lakers', 'Boston Celtics'), nuit('oa:d', 2, 'Los Angeles Lakers', 'Boston Celtics'), nuit('oa:m', 1, 'Miami Heat', 'Chicago Bulls')]);
  await BK.Prog.load();
  const S = BK.Store, U = BK.U, lie = (event, pris, dit) => {
    const b = S.normalizeBet({ id: 'x', createdAt: pris, betDate: U.today(Date.parse(pris)), eventDate: dit, stake: 10, selections: [{ sport: 'Basketball', event, mk: { type: 'winner', side: 'A' }, odds: 1.9 }] });
    const p = BK.Liens.relier([b])[0]; return p ? p.patch.selections[0].ev.id : null;
  };
  const midi = auj + 'T11:00:00Z';
  eq([lie('Heat - Bulls', midi, auj), lie('Bulls', midi, auj), lie('Lakers - Celtics', midi, auj), lie('Lakers', midi, auj)], ['oa:m', 'oa:m', 'oa:s', 'oa:s'], '« ce soir », c\'est cette nuit ; la nuit d\'avant est finie');
  eq([lie('Lakers - Celtics', j(-1) + 'T11:00:00Z', j(-1)), lie('Lakers', j(-3) + 'T11:00:00Z', auj)], ['oa:h', null], 'hier soir : la nuit suivante ; « le 23 » : la nuit d\'avant ou celle d\'après, on ne sait pas');
  assert.equal(lie('Los Angeles', midi, auj), null, 'Lakers ou Clippers');
});

essai('match retrouvé : ce que le site promet pour un pari en attente', async () => {
  const { BK, lectures } = siteProgramme([evProg({ start: sim.jourParis(-2) + 'T20:00:00Z' })]), S = BK.Store, U = BK.U;
  const f = o => S.normalizeBet(note(U, 'PSG - OM', -1, 2, { ligne: Object.assign({ sport: 'Football', mk: { type: 'res', side: 'A' } }, o) }));
  eq([BK.Liens.possible(f()), BK.Liens.sansAdversaire(f({ event: 'PSG' })), lectures.length], [false, false, 0], 'programme pas encore lu : aucune promesse');
  await BK.Prog.load();
  eq([f(), f({ mk: { type: 'other' }, market: 'Corners', pick: 'Plus de 9' }), f({ mk: { type: 'p_goal', player: 'Ousmane Dembélé' } }), f({ sport: 'MMA' }), f({ sport: 'Tennis', event: 'Sinner - Ruud', mk: { type: 'winner', side: 'A' } })].map(BK.Liens.possible), [true, false, false, false, true]);
  BK.Caps = { acces: true, mu: true, premium: true, autoSettle: true };
  eq(BK.Liens.possible(f({ sport: 'Tennis', event: 'Sinner - Ruud', mk: { type: 'winner', side: 'A' } })), true);
  // Un seul nom : ce qui manque est dit, seulement si le site cherche vraiment ce match.
  const t = o => f(Object.assign({ sport: 'Tennis', event: 'Alves', mk: { type: 'winner', side: 'A' } }, o)), manque = BK.Liens.sansAdversaire;
  eq([t(), t({ event: 'Alves - Ruud' }), t({ mk: { type: 'other' }, market: 'Premier break', pick: 'Alves' }), t({ event: 'Alves / Ruud' }), t({ mk: { type: 'games_ou', ou: 'over', line: 20.5 } }), f({ event: 'PSG' }), t({ result: 'won' })].map(manque), [true, false, false, false, true, true, false]);
  BK.Caps = { account: true, acces: true, mu: false, premium: false, autoSettle: true };
  eq([t(), f({ event: 'PSG' })].map(manque), [true, true], 'sans Premium, pareil');
  // Tennis d'aujourd'hui ou d'avant-hier : son résultat arrive tout seul, il n'y a rien à faire. Plus vieux : le site ne l'a pas trouvé.
  const le = (d, o) => S.normalizeBet(note(U, 'Sinner - Ruud', d, d, o)), foot = { ligne: { sport: 'Football', event: 'PSG - OM', mk: { type: 'res', side: 'A' } } };
  eq([le(0), le(-2), le(-3), le(0, foot), le(0, { ligne: { mk: { type: 'other' }, market: 'Premier break', pick: 'Alves' } }), le(0, { plus: [foot.ligne] })].map(BK.Liens.bientot), [true, true, false, false, false, false]);
  // Son score n'est pas venu après deux jours : le site n'attend plus, il peut être tapé.
  eq([-1, -2, -3].map(n => BK.Settle.tarde({ ev: { id: 'mt:x', sport: 'Tennis', a: 'Sinner', b: 'Ruud', day: U.addDays(U.today(), n), key: 'atp' } })), [false, false, true]);
  // Sans compte : rien ne se cherche, mais le site dit quels paris un compte gratuit règlerait.
  const cpt = [t({ event: 'Alves - Ruud' }), t(), t({ event: 'Alves / Ruud' }), t({ mk: { type: 'other' }, market: 'Premier break', pick: 'Alves' }), f(), le(0, { plus: [foot.ligne] })], avec = () => cpt.map(BK.Liens.avecCompte);
  eq(avec(), Array(6).fill(false), 'connecté : rien à proposer');
  BK.Auth.user = null; BK.Caps = { acces: false, mu: false, premium: false, autoSettle: false };
  eq([[t(), f({ event: 'PSG' })].map(manque), [t({ event: 'Alves - Ruud' })].map(BK.Liens.possible)], [[false, false], [false]], 'sans compte, rien ne se cherche');
  eq(avec(), [true, true, false, false, true, true], 'le tennis et le foot, oui ; un double ou un marché libre, non');
  // Ce qu'un compte gratuit règlerait, sport par sport, tel que le dit le réglage lu avant la connexion.
  const R = BK.Resultats, p = (type, o) => Object.assign({ type }, o), un = l => l.map(([s, mk, c]) => R.avecCompte(s, mk, c)), res = p('res', { side: 'A' }), gagne = p('winner', { side: 'A' });
  eq(un([['Football', res, 'Ligue 1'], ['Football', p('p_goal', { player: 'Ousmane Dembélé' })], ['Basketball', p('p_pts', { player: 'Luka Doncic', ou: 'over', line: 28.5 }), 'NBA'], ['Rugby', p('p_try', { player: 'Antoine Dupont' }), 'Top 14'],
    ['Hockey', p('p_sot', { player: 'Cole Caufield', ou: 'over', line: 2.5 }), 'NHL'], ['MMA', p('fight_end', { side: 'A', fin: 'ko' }), 'UFC']]), Array(6).fill(true));
  eq(un([['Hockey', res, 'Ligue Magnus'], ['Basketball', gagne, 'Betclic Élite'], ['Rugby', res, 'Pro D2'], ['Handball', res], ['Volleyball', gagne], ['Boxe', gagne], ['Football', p('other')], ['Football', p('qualif', { side: 'A' })]]), Array(8).fill(false));
  assert.equal(R.enClair(), 'tennis, football, basket, rugby, NHL, football US, baseball et MMA');
  BK.Auth.user = { id: 'u' };
  eq([R.avecCompte('Football', res), R.enClair()], [false, 'tennis'], 'connecté : le serveur seul le dit');
  // Les compétitions que ses sources n'ont pas portent bien le nom que le site leur donne.
  const A = BK.CONF.REGLES_SEULS;
  Object.keys(A.sans).forEach(s => A.sans[s].forEach(c => assert.ok(A.sports.includes(s) && R.connu({ sport: s, comp: c }), s + ' : ' + c)));
});

essai('règlement : un pari modifié pendant que les résultats arrivent garde sa modification', async () => {
  const { BK, S, U } = await joues();
  const b = S.addBet({ stake: 10, betDate: U.addDays(U.today(), -2), bookmaker: 'Winamax', selections: [{ mu: { id: 'z', src: 'atp', full: true, pa: 'Lucas Martin', pb: 'Victor Durand', day: U.addDays(U.today(), -1), tournament: 'Paris Indoor' }, mk: { type: 'winner', side: 'A' }, odds: 1.8 }] });
  const autre = S.addBet(note(U, 'Inconnu - Personne', 0)), p = BK.Settle.run(() => S.state.bets);
  S.deleteBet(autre.id);
  S.updateBet(b.id, { stake: 25, selections: [Object.assign({}, b.selections[0], { mk: { type: 'winner', side: 'B' } })] });
  S.applyPatches((await p).patches);
  const x = S.state.bets[0];
  eq([x.stake, x.selections[0].pick, x.status], [25, 'Victor Durand', 'lost']);
});

/* ── La page de vente (index.html) et resilier.html ─────────────────────── */
const RACINE = path.resolve(__dirname, '..'), page = f => fs.readFileSync(path.join(RACINE, f), 'utf8');
/** Le texte d'une page tel qu'il se lit, espaces insécables comprises comme des espaces. */
const lisible = h => h.replace(/<!--[\s\S]*?-->|<svg[\s\S]*?<\/svg>|<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/[\s\u00a0\u202f]+/g, ' ');

essai('page de vente : les tickets montrés sont ce que le site lit, les gains montrés sont ceux que le site compte', () => {
  const V = require('./vitrine.js'), { BK, ctx } = site();
  vm.runInContext(page('js/demo.js'), ctx, { filename: 'demo.js' });
  V.EXEMPLES.forEach(t => {
    const e = V.etapes(BK, t);
    eq(e.manque, [], t + ' : rien ne manque');
    const morceaux = [...Array(e.lignes).keys()].map(i => 'l' + i).concat('cote', 'mise', 'livre', 'gain');
    morceaux.forEach(k => assert.ok(e.fin[k] && e.des[k] > 0 && e.des[k] <= t.length, t + ' : ' + k));
  });
  Object.keys(V.BLOCS).forEach(nom => assert.equal(V.dansLaPage(nom).bloc, V.BLOCS[nom](BK), 'index.html, bloc « ' + nom + ' » : plus à jour, lancer node tests/vitrine.js'));
  // Le bilan du haut de page : le gain de l'exemple, sa courbe pari après pari, et les deux bouts du premier découpage.
  const r = V.resultat(BK), axe = V.decoupe(BK, V.exemple(BK), V.AXES[0]);
  eq([r.suite.length - 1, +r.suite[r.suite.length - 1].toFixed(2)], [r.n, r.profit], 'la courbe finit sur le gain écrit');
  eq([r.haut, r.bas], [axe[0], axe[axe.length - 1]]);
  assert.ok(axe.every(x => x[2] <= r.haut[2] && x[2] >= r.bas[2]), 'le plus gros gain, la plus grosse perte');
  // Les trois gestes : la capture, la phrase et la dictée montrées donnent bien le ticket montré ; chaque mot souligné est dans la phrase.
  eq(V.GESTES.map(x => V.compris(BK, x).join(' | ').replace(/\u00a0/g, ' ')), ['Basketball | Lakers | 1,90 | 10 €', 'Football | Arsenal | 1,95 | 20 €', 'Rugby | Toulouse | 1,90 | 10 €']);
  V.GESTES.forEach(x => (x.mots || []).forEach(m => assert.ok(x.phrase.includes(m), x.titre + ' : ' + m)));
  // Les applis citées sur la page sont celles que l'outil propose.
  const noms = BK.Transfert.SOURCES.map(x => x.nom), citees = /appli de suivi \(([^)…]*)/.exec(lisible(page('index.html')))[1].split(', ');
  assert.ok(citees.length > 2 && citees.every(x => noms.includes(x)), citees.join(' / '));
});

essai('page de vente : prix, essai et pauses sont ceux de l\'outil', () => {
  const { BK } = site(), C = BK.CONF, t = lisible(page('index.html')), sp = x => x.replace(/\u00a0/g, ' ');
  assert.ok(t.includes(C.ESSAI + ' paris offerts, sans inscription ni carte bancaire'));
  assert.ok(t.includes(sp(C.PRIX).replace('/mois', '') + ' par mois, sans engagement'));
  assert.ok(t.includes('ou ' + sp(C.PRIX_AN).replace('/an', '') + ' par an, soit ' + sp(C.PRIX_AN_MOIS).replace('/mois', '') + ' par mois'));
  assert.ok(page('index.html').includes('content="Écris ton pari en une phrase') && page('index.html').includes('Puis 5 €/mois ou 39 €/an.'));
  assert.ok(/DUREES = \[\[1, '24 h'\], \[7, '7 jours'\], \[30, '30 jours'\]\]/.test(page('js/ui.js')) && t.includes('de 24 heures à 30 jours'));
  // « Il te prévient après 5 pertes d'affilée » : le réglage de départ.
  assert.ok(t.includes('Il te prévient après ' + BK.Store.cleanSettings({}).lossStreakAlert + ' pertes d\'affilée'));
  assert.ok(t.includes('Dans ' + BK.Sports.LIST.filter(x => x !== 'Autre').length + ' sports'));
  // « Mes paris se règlent tout seuls ? » : les sports cités sont ceux du réglage, et ceux qui restent à la main n'y sont pas.
  const reponse = /Mes paris se règlent tout seuls \?(.*?)Je peux reprendre/.exec(t)[1], A = C.REGLES_SEULS, cites = { foot: 'Football', NBA: 'Basketball', Euroligue: 'Basketball', rugby: 'Rugby', NHL: 'Hockey', NFL: 'Football US', MMA: 'MMA' };
  Object.keys(cites).forEach(x => assert.ok(reponse.includes(x) && A.sports.includes(cites[x]), x));
  /\(([^)]*boxe[^)]*)…\)/.exec(reponse)[1].split(', ').forEach(x => assert.ok(!A.sports.some(s => s.toLowerCase().startsWith(x)), x));
  // Pas de promesse que l'outil ne tient pas.
  assert.ok(!/n°\s*1|numéro un|garanti|sans risque|gains? assurés?/i.test(t));
});

essai('pages du site : liens, ancres, fichiers, icônes et versions, rien ne manque et rien ne vient d\'ailleurs', () => {
  const C = site().BK.CONF, app = page('js/app.js'), portes = /var PORTES = \{([\s\S]*?)\n {2}\};/.exec(app)[1].match(/^ {4}(\w+):/gm).map(x => x.trim().slice(0, -1));
  const vues = eval(/var VIEWS = (\[[^\]]*\])/.exec(app)[1]), versions = new Set();
  eq(portes.sort(), ['abonnement', 'compte', 'connexion', 'exemple', 'resilier', 'retrouver', 'transfert']);
  ['index.html', 'app.html', 'resilier.html', 'cgv.html', 'publique.html'].forEach(f => {
    const h = page(f), ids = new Set([...h.matchAll(/\sid="([^"]+)"/g)].map(x => x[1]));
    assert.equal(ids.size, [...h.matchAll(/\sid="([^"]+)"/g)].length, f + ' : un identifiant en double');
    assert.ok(/<meta http-equiv="Content-Security-Policy"/.test(h) && !/<script(?![^>]*\ssrc=)/.test(h) && !/\son\w+="/.test(h), f + ' : aucun script dans la page');
    // Aucun bas de page ne mène à « Résilier ou te rétracter » (choix de l'éditeur, 29/12/2026).
    assert.ok(!/resilier/.test(/<footer[\s\S]*<\/footer>/.exec(h)[0]), f + ' : pas en bas de page');
    [...h.matchAll(/\s(?:href|src)="([^"]*)"/g)].forEach(([, u]) => {
      if (/^(mailto|tel):/.test(u)) return;
      if (f === 'publique.html' && u === C.SB_URL) return;          // la base, prévenue d'avance : la seule adresse que cette page demande
      if (f === 'cgv.html' && u === sim.SITE) return;               // l'adresse du site
      if (/^https?:/.test(u)) { assert.ok(/^https:\/\/(matchup-tennis\.fr|www\.joueurs-info-service\.fr|anj\.fr|www\.cnil\.fr|policies\.google\.com|stripe\.com|vercel\.com|supabase\.com)/.test(u), f + ' : ' + u); return; }
      const [, chemin, v, ancre] = /^([^?#]*)(?:\?v=([^#]*))?(?:#(.*))?$/.exec(u);
      if (v) versions.add(v);
      const cible = !chemin ? f : chemin === './' ? 'index.html' : chemin;
      assert.ok(fs.existsSync(path.join(RACINE, cible)), f + ' : ' + u);
      if (!ancre) return;
      if (!chemin) assert.ok(ids.has(ancre) || (f === 'app.html' && vues.includes(ancre)), f + ' : ancre ' + u);
      else if (cible === 'app.html') assert.ok(portes.includes(ancre) || vues.includes(ancre), f + ' : porte inconnue ' + u);
      else assert.ok(page(cible).includes(' id="' + ancre + '"'), f + ' : ancre ' + u);
    });
  });
  // L'accès reste direct, avec les mots du Code de la consommation (articles D215-1 et D221-5) : la question de la page de vente, les CGV, et le compte d'un abonné.
  const question = /<summary>Comment je résilie[\s\S]*?<\/details>/.exec(page('index.html'))[0];
  assert.ok(question.includes('<a href="resilier.html">Résilier ton contrat</a>') && question.includes('<a href="resilier.html#retractation">Renoncer au contrat ici</a>'));
  ['resilier.html', 'resilier.html#retractation'].forEach(u => assert.ok(page('cgv.html').includes('<a href="' + u + '">Résilier ou te rétracter</a>'), u));
  assert.equal(page('js/ui.js').split('</div>\' + retract;').length + page('js/ui.js').split('</p>\' + retract;').length, 4, 'abonné, et Premium qui paie aussi l\'abonnement');
  assert.equal(versions.size, 1, 'une seule version pour toutes les pages : ' + [...versions]);
  // Aucun script ne fait attendre la page (« defer »), sauf la porte d'entrée, qui doit renvoyer vers l'outil avant d'afficher quoi que ce soit.
  const bloquants = f => [...page(f).matchAll(/<script(?![^>]*\sdefer\b)[^>]*\ssrc="([^"?]+)/g)].map(x => x[1]);
  eq(['index.html', 'app.html', 'resilier.html', 'cgv.html', 'publique.html'].map(bloquants), [['js/avant.js'], [], [], [], []]);
  // La page de vente ne charge rien d'autre que ce site.
  const h = page('index.html');
  assert.ok(![...h.matchAll(/<(?:script|img|link|source)[^>]*(?:src|href)="(https?:[^"]*)"/g)].length, 'aucune ressource extérieure');
  assert.ok(/<meta name="robots" content="noindex">/.test(h) && /"start_url": "\.\/app\.html"/.test(page('manifest.webmanifest')));
});

essai('hébergement : Vercel sert tout ce que le site lit, et rien de ses coulisses', () => {
  const h = JSON.parse(page('vercel.json')), vus = fs.readdirSync(RACINE, { withFileTypes: true }).filter(x => !/^\.|^node_modules$/.test(x.name));
  const retires = page('.vercelignore').split('\n').filter(l => l && l[0] !== '#');
  // Ni installation ni construction : les fichiers du dépôt, tels quels.
  eq([h.framework, h.installCommand, h.buildCommand, h.outputDirectory], [null, '', '', '.']);
  // Ce qui reste servi à la racine ; tests/simulation.js refuse aux pages ce qui est retiré.
  eq(vus.map(x => x.name).filter(x => !retires.includes('/' + x) && !/^(package-lock|vercel)\.json$/.test(x)).sort(),
    ['app.html', 'cgv.html', 'css', 'fonts', 'icons', 'img', 'index.html', 'js', 'manifest.webmanifest', 'publique.html', 'resilier.html', 'sw.js', 'vendor']);
  // Une page s'ouvre aussi sans « .html », comme sur GitHub Pages : un lien déjà donné reste bon.
  eq(h.rewrites, [{ source: '/:page(' + vus.map(x => x.name).filter(x => /\.html$/.test(x) && x !== 'index.html').map(x => x.slice(0, -5)).join('|') + ')', destination: '/:page.html' }]);
  // Dix minutes de mémoire pour les fichiers ; jamais pour une page ni pour sw.js : une nouvelle version se voit tout de suite.
  eq(h.headers.map(x => x.source), ['/(.*)', '/(' + vus.filter(x => x.isDirectory() && !retires.includes('/' + x.name)).map(x => x.name).join('|') + ')/(.*)']);
  eq(h.headers.map(x => x.headers.map(y => y.key + ' : ' + y.value)), [['X-Content-Type-Options : nosniff', 'X-Frame-Options : DENY'], ['Cache-Control : public, max-age=600']]);
});

essai('scripts : aucun nom utilisé sans être défini', () => {
  // Une fonction déplacée d'un fichier à l'autre et oubliée quelque part ne se voit qu'au moment où on touche le bouton.
  const acorn = require('acorn'), portees = require('eslint-scope'), o = { ecmaVersion: 2022, sourceType: 'script' }, manque = [];
  const CONNUS = new Set(('window document navigator location history localStorage sessionStorage console self caches clients crypto performance setTimeout clearTimeout setInterval clearInterval requestAnimationFrame cancelAnimationFrame ' +
    'fetch matchMedia getComputedStyle addEventListener removeEventListener scrollTo innerWidth innerHeight atob btoa alert confirm prompt Promise Object Array String Number Boolean Math Date JSON RegExp Error TypeError Map Set WeakMap Symbol Intl ' +
    'isFinite isNaN parseInt parseFloat encodeURIComponent decodeURIComponent escape unescape undefined NaN Infinity Uint8Array Uint16Array Uint32Array Int32Array Float32Array Float64Array Uint8ClampedArray ArrayBuffer DataView TextEncoder TextDecoder Blob File FileReader ' +
    'URL URLSearchParams Image Option Event CustomEvent MutationObserver IntersectionObserver ResizeObserver AbortController Response Request Headers DecompressionStream ClipboardItem DOMParser WebAssembly CSS Chart supabase Tesseract').split(' '));
  fs.readdirSync(JS).map(f => 'js/' + f).concat('sw.js').forEach(f => {
    portees.analyze(acorn.parse(page(f), Object.assign({ locations: true, ranges: true }, o)), o).globalScope.through
      .forEach(r => { if (!CONNUS.has(r.identifier.name)) manque.push(f + ':' + r.identifier.loc.start.line + ' ' + r.identifier.name); });
  });
  eq(manque, []);
});

/** Les scripts qu'une page charge, dans l'ordre. */
const scriptsDe = f => [...page(f).matchAll(/<script[^>]*\ssrc="(js\/[^"?]+)/g)].map(x => x[1]);

essai('icônes : chaque page porte celles que ses scripts dessinent', () => {
  ['app.html', 'publique.html'].forEach(f => {
    const la = new Set([...page(f).matchAll(/<symbol[^>]*\sid="i-([a-z-]+)"/g)].map(x => x[1])), dites = new Set();
    // ico('check'), ico(d.avant ? 'check' : 'clock'), et les <use href="#i-…"> écrits en toutes lettres.
    scriptsDe(f).forEach(js => { [...page(js).matchAll(/\bico\(([^()]*)\)|#i-([a-z][a-z-]*)/g)].forEach(x => (x[2] ? [x[2]] : [...x[1].matchAll(/[?:]\s*'([a-z-]+)'|^'([a-z-]+)'/g)].map(y => y[1] || y[2])).forEach(y => dites.add(y))); });
    if (f === 'publique.html') ['clock', 'lock', 'alert'].forEach(x => dites.add(x));          // données à message()
    assert.ok(la.size > 8 && dites.size > 6, f);
    eq([...dites].filter(x => !la.has(x) && x !== 'x'), [], f + ' : icône absente de la page');
  });
});

essai('page publique : une page légère, qui ne parle qu\'à la base et ne touche pas à l\'appareil', () => {
  const h = page('publique.html'), csp = /Content-Security-Policy" content="([^"]+)"/.exec(h)[1], { BK } = site();
  eq(scriptsDe('publique.html'), ['panne', 'config', 'core', 'sports', 'cartes', 'publique', 'page-publique'].map(x => 'js/' + x + '.js'));
  assert.ok(csp.startsWith("default-src 'none'; script-src 'self'; ") && csp.includes('connect-src ' + BK.CONF.SB_URL + ';') && !/unsafe-eval|script-src[^;]*unsafe-inline|\*/.test(csp), csp);
  assert.ok(/<meta name="robots" content="noindex">/.test(h), 'jamais dans un moteur de recherche');
  const js = page('js/page-publique.js') + page('js/publique.js') + page('js/cartes.js');
  assert.ok(!/localStorage|sessionStorage|document\.cookie|indexedDB|BK\.Auth/.test(js), 'rien de lu ni de gardé sur l\'appareil de qui lit');
  // Le code est après le « # » : il ne part ni dans une adresse demandée, ni dans un journal.
  assert.ok(/location\.hash/.test(js) && !/location\.search|\?code=/.test(js));
});

essai('page publique : l\'aperçu ne montre ni note, ni source, ni journal, ni analyse, ni pari caché ; euros et bookmaker sur demande', () => {
  const { BK } = site(), P = BK.Publique;
  let n = 0;
  const b = (st, o) => Object.assign({ v: 2, id: 'pub' + String(++n).padStart(5, '0'), createdAt: '2026-05-' + String(n).padStart(2, '0') + 'T08:00:00.000Z', betDate: '2026-05-' + String(n).padStart(2, '0'), eventDate: '2026-05-' + String(n + 1).padStart(2, '0'),
    sport: 'Tennis', competition: 'Rome', bookmaker: 'Winamax', betType: 'simple', totalOdds: 2, stake: 10, status: st, settledAt: st === 'pending' ? null : '2026-05-' + String(n + 1).padStart(2, '0') + 'T20:00:00.000Z', source: 'manual',
    notes: 'NOTE-SECRETE', tipster: 'SOURCE-SECRETE', tags: ['TAG-SECRET'], confidence: 5, estimatedProb: 77.7, journal: { pq: 'JOURNAL-SECRET', autre: 'JOURNAL-SECRET', base: ['stats'] },
    selections: [{ event: 'Match ' + n, market: 'Vainqueur', pick: 'Joueur ' + n, sport: 'Tennis', comp: 'Rome', odds: 2, result: st, mk: { type: 'winner', side: 'A' }, styles: { A: 'STYLE-SECRET' }, mu: { start: Date.parse('2026-05-' + String(n + 1).padStart(2, '0') + 'T12:00:00Z'), confiance: 'MU-SECRET', facteurs: ['MU-SECRET'] } }] }, o);
  const etat = l => ({ settings: { currency: 'EUR', unitValue: 10, initialBankroll: 100 }, bets: l, mvts: [], fiches: [] });
  const cache = b('won', { prive: true }); cache.selections[0].pick = 'PARI-CACHE';
  const paris = [b('won'), b('lost'), b('won'), b('won'), b('lost'), cache, b('pending'), b('pending', { prive: true, competition: 'PARI-CACHE' })];
  const d = P.resumer(etat(paris)), h = P.rendu(d), a = P.rendu(d, { apercu: true });
  [JSON.stringify(d), h, a].forEach(t => { assert.ok(!/SECRE|PARI-CACHE|77[.,]7|Winamax/.test(t), (/.{40}(SECRE|PARI-CACHE|77[.,]7|Winamax).{20}/.exec(t) || [t])[0]); });
  assert.ok(!/€|EUR/.test(h + a), 'pas d\'euros sans le vouloir');
  // Comptés quand même, et c'est dit.
  eq([d.n, d.g, d.d, d.u, d.y, d.cours, d.caches, d.paris.length, d.encours.length, d.avant], [6, 4, 6, 2, 33.33, 2, 1, 5, 1, 6]);
  assert.ok(h.includes('1 pari caché') && h.includes('1 autre'));
  const e = P.rendu(P.resumer(etat(paris), { euros: true, book: true, encours: false }));
  assert.ok(e.includes('Winamax') && e.includes('+20,00') && e.includes('garde ses paris en cours pour soi') && !/SECRE|PARI-CACHE/.test(e));
  // L'heure qui compte est celle du serveur : l'appareil ne la connaît pas, l'aperçu d'un compte ne l'invente pas. Celui de l'exemple, si.
  // (« Comment c'est compté », en bas, garde sa ligne sur « Avant match » : elle dit la règle, pas un nombre.)
  const chiffres = heure => P.rendu(d, { apercu: true, heure }).replace(/<details class="card pub-d pub-r">[\s\S]*$/, ''), ex = chiffres(true), ap = chiffres(false);
  assert.ok(/<b>6\u00a0sur\u00a06<\/b> enregistrés avant le match/.test(ex) && ex.includes('Avant match</span>') && /noté le/.test(ex));
  assert.ok(ap.includes('Ici, ta page dira combien de paris étaient sur ton compte avant leur match.') && !/enregistré|Avant match|noté (le|hier|auj)/.test(ap), (/.{60}(enregistré|Avant match|noté ).{20}/.exec(ap) || [''])[0]);
  eq([d.avant, d.paris[0].quand], [6, 'avant'], 'les chiffres comparés à ceux de la base ne changent pas');
  // Sous cinq paris : aucun pourcentage. Aucun pari : une phrase, pas des zéros.
  const peu = P.rendu(P.resumer(etat(paris.slice(0, 4))));
  assert.ok(peu.includes('à partir de 5 paris') && peu.includes('3/4') && !/yield [+−]/.test(peu));
  assert.ok(P.rendu(P.resumer(etat([]))).includes('Aucun pari pour l\'instant.'));
  // « Voir la suite » : seulement s'il y a une suite, paris cachés déduits ; jamais dans l'aperçu.
  const serie = (nb, c) => P.resumer(etat(Array.from({ length: nb }, (_, i) => b(i % 2 ? 'won' : 'lost', { id: 'ser' + String(i).padStart(5, '0'), prive: i < c, createdAt: '2026-05-01T08:00:00.000Z', betDate: '2026-05-01', eventDate: '2026-05-02', settledAt: '2026-05-02T20:00:00.000Z' }))));
  const bouton = (nb, c, o) => P.rendu(serie(nb, c), o).includes('data-act="suite"');
  eq([bouton(10, 0), bouton(11, 0), bouton(11, 1), bouton(12, 1), bouton(12, 1, { apercu: true })], [false, true, false, true, false]);
  // Tout texte vient d'un parieur : jamais une balise.
  const X = '<img src=x onerror=alert(1)>', mal = b('won', { competition: X, bookmaker: X, sport: X });
  Object.assign(mal.selections[0], { event: X, pick: X, comp: X, market: X, mk: null });
  const p = P.rendu(Object.assign(P.resumer(etat([mal]), { book: true, euros: true }), { pseudo: X, nom: X }));
  assert.ok(!/<img/i.test(p) && p.includes('&lt;img'));
});

essai('page publique : ses seuls scripts écrivent chaque pari, et comme l\'outil (elle n\'a ni js/precis.js, ni js/markets.js)', () => {
  const { BK } = site(), P = BK.Publique, f = { console };
  f.window = f; vm.createContext(f);
  scriptsDe('publique.html').filter(x => !/panne|page-publique/.test(x)).forEach(x => vm.runInContext(page(x), f, { filename: x }));
  let n = 0;
  const ecrit = sel => {
    const b = { v: 2, id: 'seul' + String(++n).padStart(5, '0'), createdAt: '2026-05-01T08:00:00.000Z', betDate: '2026-05-01', eventDate: '2026-05-02', sport: sel.sport, competition: sel.comp, betType: 'simple', totalOdds: 2,
      stake: 10, status: 'pending', settledAt: null, source: 'manual', notes: '', tags: [], selections: [Object.assign({ odds: 2, result: 'pending' }, sel)] };
    const d = brut(P.resumer({ settings: { currency: 'EUR', unitValue: 10, initialBankroll: 100 }, bets: [b], mvts: [], fiches: [] }));
    assert.equal(f.BK.Publique.rendu(d), P.rendu(d), sel.market + ' : ' + sel.pick);
    return lisible(f.BK.Publique.liste(d.encours));
  };
  Object.keys(PARIS.CAMPS).forEach(sport => PARIS.quelques(BK, sport, 1).forEach(mk => {
    const [a, b] = PARIS.CAMPS[sport], t = BK.Markets.describe(mk, a, b, sport);
    assert.ok(ecrit({ sport, comp: 'Une compétition', event: a + ' - ' + b, market: t.market, pick: t.pick, mk }).includes(lisible(t.pick).trim()), sport + ' : ' + t.pick);
  }));
  assert.ok(n > 200, n + ' paris');
  // Sur plusieurs matchs : le match et le pari, rien en double.
  const t = ecrit({ sport: 'Football', comp: 'Ligue 2', event: '6 matchs de Ligue 2 (2/01)', market: 'Total de buts sur 6 matchs', pick: 'Plus de 17,5 buts', mk: { type: 'multi_total', n: 6, ou: 'over', line: 17.5 } });
  assert.ok(t.includes('Plus de 17,5 buts') && t.includes('6 matchs de Ligue 2 (2/01)') && !t.includes('Total de buts') && t.split('Ligue 2').length === 2, t);
});

essai('porte d\'entrée : les anciens liens mènent à l\'outil, le visiteur lit la page, celui qui a déjà des paris est reconnu', () => {
  const code = page('js/avant.js');
  /** { vers: l'adresse où js/avant.js envoie (null : la page de vente), connu, reste: ce qui reste de bk_retour }. */
  const entrer = (hash, o) => {
    o = o || {};
    const de = { className: '', style: {} }, r = { vers: null }, session = new Map(o.retour ? [['bk_retour', o.retour]] : []);
    const boite = m => ({ getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => m.delete(k) });
    const f = { location: { hash: hash || '', search: o.search || '', replace: u => { r.vers = u; } }, document: { documentElement: de }, navigator: { standalone: !!o.ios },
      matchMedia: q => ({ matches: !!o.appli && q === '(display-mode: standalone)' }), sessionStorage: boite(session) };
    f.window = f;
    Object.defineProperty(f, 'localStorage', { get() { if (o.ferme) throw new Error('stockage fermé'); return boite(o.ls || new Map()); } });
    if (o.ferme) f.sessionStorage = { getItem() { throw new Error('stockage fermé'); } };
    vm.runInNewContext(code, f);
    assert.equal(de.style.visibility === 'hidden', !!r.vers, 'la page de vente ne se montre pas en passant : ' + hash);
    return { vers: r.vers, connu: /(^| )connu( |$)/.test(de.className), reste: session.get('bk_retour') || null };
  };
  const vers = (h, o) => entrer(h, o).vers;
  ['#dash', '#potes', '#add', '#hist', '#ana', '#set', '#rejoindre-ABC123'].forEach(h => assert.equal(vers(h), 'app.html' + h));
  assert.equal(vers('', { search: '?abonnement=ok' }), 'app.html?abonnement=ok', 'retour de paiement');
  assert.equal(vers('', { search: '?abonnement=annule' }), 'app.html?abonnement=annule');
  eq(entrer('', { retour: 'set' }), { vers: 'app.html#set', connu: false, reste: null }, 'retour du portail : une fois');
  assert.equal(vers('', { appli: true }), 'app.html', 'application installée');
  assert.equal(vers('', { ios: true }), 'app.html', 'écran d\'accueil d\'un iPhone');
  ['', '#noter', '#tennis', '#tarifs', '#questions', '#score', '#fonctions', '#contenu'].forEach(h => assert.equal(vers(h), null, 'la page de vente reste : ' + h));
  assert.equal(vers('', { search: '?utm_source=x' }), null);
  eq(entrer('', { ferme: true }), { vers: null, connu: false, reste: null }, 'stockage fermé : la page s\'affiche');
  // Ancres de la page et onglets de l'outil : jamais le même nom, sinon un lien de la page partirait dans l'outil.
  const ids = [...page('index.html').matchAll(/\sid="([^"]+)"/g)].map(x => x[1]);
  eq(ids.filter(i => vers('#' + i)), []);

  // Reconnu : les vraies clés, écrites par le vrai magasin.
  const { BK, ls } = site();
  BK.Store.boot(null);
  assert.equal(entrer('', { ls }).connu, false);
  BK.Store.saveSettings({ initialBankroll: 500 });
  assert.equal(entrer('', { ls }).connu, false, 'une bankroll de départ, aucun pari : toujours un visiteur');
  remplir(BK, 1);
  eq(entrer('', { ls }), { vers: null, connu: true, reste: null }, 'un pari enregistré : reconnu, jamais renvoyé d\'office');
  BK.Store.deleteBet(BK.Store.state.bets[0].id);
  assert.equal(entrer('', { ls }).connu, false, 'plus aucun pari');
  assert.equal(entrer('', { ls: new Map([[BK.CONF.SESSION_KEY, '{}']]) }).connu, true, 'connecté');
});

essai('CGV : la version affichée, celle du paiement et celle gardée sont la même', () => {
  const { BK } = site(), g = page('cgv.html'), [, a, m, j] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(BK.CONF.CGV);
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  assert.ok(g.includes('Version du texte : ' + BK.CONF.CGV + ' ='));
  assert.ok(g.includes('version du ' + (j === '01' ? '1er' : +j) + ' ' + MOIS[m - 1] + ' ' + a));
  assert.ok(g.includes('href="resilier.html"') && g.includes('href="resilier.html#retractation"'));
});

// Les résultats de tous les sports : leurs essais, dans leur fichier.
require('./unitaires-resultats')({ essai, site, eq, brut, affiche });
// Les marchés précis (js/precis.js) : lus, réglés, gardés, dans le leur.
require('./unitaires-precis')({ essai, site, eq, brut, affiche });
// Le changement d'adresse du site, dans le sien.
require('./unitaires-adresse')({ essai, site, eq, page, brut });
// Les aces, les doubles fautes, les breaks, et tout ce qui se compte à part.
require('./unitaires-service')({ essai, site, eq, brut, joues, note, affiche });
// Le transfert d'un historique venu d'ailleurs, dans le sien.
require('./unitaires-transfert')({ essai, site, eq, brut });

(async () => {
  let ok = 0;
  const ko = [], filtre = process.argv[2];                    // node tests/unitaires.js aces : seulement ceux-là
  for (const e of essais.filter(x => !filtre || x.nom.includes(filtre))) {
    try { await e.fn(); ok++; console.log('✓ ' + e.nom); }
    catch (err) { ko.push(e.nom); console.log("✗ " + e.nom + "\n    " + String(err && err.stack || err).split("\n").slice(0, 14).join("\n    ")); }
    await attendre(5);
  }
  console.log('\n' + ok + ' réussi(s), ' + ko.length + ' échec(s)');
  process.exit(ko.length ? 1 : 0);
})();
