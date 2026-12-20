#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   Essais unitaires du magasin (js/store.js) : essai gratuit, accès, coupure
   d'accès, demandes de paiement. Sans navigateur ni dépendance :
     node tests/unitaires.js
   Les scripts du site sont exécutés tels quels dans un contexte isolé (vm),
   avec un faux localStorage et un faux fetch qui répond comme api/bankroll.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

const JS = path.resolve(__dirname, '..', 'js');
const essais = [];
function essai(nom, fn) { essais.push({ nom, fn }); }
/** Objet du contexte isolé → objet ordinaire (comparaisons). */
const brut = x => JSON.parse(JSON.stringify(x));
const attendre = ms => new Promise(r => setTimeout(r, ms));

/**
 * Charge config, core, markets, stats et store. reponses(methode, corps) →
 * {status, data} : le faux serveur. Renvoie {BK, envois, ls}.
 */
function site(reponses, reglages) {
  const ls = new Map();
  const envois = [];
  const fenetre = {
    console, setTimeout, clearTimeout,
    localStorage: { getItem: k => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) },
    location: { origin: 'https://sika344.github.io', pathname: '/bankroll-manager/' },
    fetch: async (url, init) => {
      const corps = init && init.body ? JSON.parse(init.body) : null;
      envois.push({ url, methode: init.method, corps, jeton: init.headers && init.headers.Authorization });
      const r = reponses ? reponses(init.method, corps) : { status: 404, data: { error: 'absent' } };
      return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.data };
    }
  };
  fenetre.window = fenetre;
  const ctx = vm.createContext(fenetre);
  for (const f of ['config', 'core', 'markets', 'stats', 'store']) {
    vm.runInContext(fs.readFileSync(path.join(JS, f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  }
  const BK = fenetre.BK;
  Object.assign(BK.CONF, reglages || {});
  BK.Auth = { user: { id: 'u1' }, token: async () => 'jeton-u1' };
  BK.Caps = { premium: false };
  return { BK, envois, ls };
}
const pari = i => ({ selections: [{ event: 'Match ' + i, pick: 'Équipe ' + i, odds: 1.9 }], stake: 10, bookmaker: 'Winamax' });
function remplir(BK, n) { for (let i = 0; i < n; i++) BK.Store.addBet(pari(i)); }
/** Réponse GET de api/bankroll. */
const etat = (o) => Object.assign({ premium: false, acces: false, abonnement: { actif: false, statut: null, fin: null, resilie: false, client: false },
  paiement: true, bets: [], settings: null, total: 0 }, o);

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
  assert.deepEqual(brut(BK.Store.access), { connu: false, premium: false, acces: false, abonnement: null, paiement: false });
  assert.notEqual(BK.Store.essai(), null);
});

/* ── Paiement, portail, relecture ────────────────────────────────────────── */
essai('paiement : demande conforme (version des CGV, accès immédiat, page de retour)', async () => {
  const { BK, envois } = site((m, c) => (c && c.op === 'checkout' ? { status: 200, data: { url: 'https://checkout.stripe.com/c/pay/cs_test_1' } } : { status: 200, data: etat() }));
  BK.Store.boot(null);
  assert.equal(await BK.Store.checkout(), 'https://checkout.stripe.com/c/pay/cs_test_1');
  const d = envois.find(e => e.corps && e.corps.op === 'checkout');
  assert.deepEqual(d.corps, { op: 'checkout', cgv: '2026-12-20', acces_immediat: true, retour: 'https://sika344.github.io/bankroll-manager/' });
  assert.equal(d.methode, 'POST');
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

/* ── Lancement ───────────────────────────────────────────────────────────── */
(async () => {
  let ok = 0;
  const ko = [];
  for (const e of essais) {
    try { await e.fn(); ok++; console.log('✓ ' + e.nom); }
    catch (err) { ko.push(e.nom); console.log('✗ ' + e.nom + '\n    ' + String(err && err.stack || err).split('\n').slice(0, 4).join('\n    ')); }
    await attendre(5);
  }
  console.log('\n' + ok + ' réussi(s), ' + ko.length + ' échec(s)');
  process.exit(ko.length ? 1 : 0);
})();
