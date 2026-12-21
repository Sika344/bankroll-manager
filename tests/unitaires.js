#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   Essais unitaires du magasin (js/store.js) : essai gratuit, accès, coupure
   d'accès, demandes de paiement ; et, tous sports, la lecture des tickets
   (js/markets.js) et le règlement par le score (js/settle.js). Sans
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

const JS = path.resolve(__dirname, '..', 'js');
const essais = [];
function essai(nom, fn) { essais.push({ nom, fn }); }
/** Objet du contexte isolé → objet ordinaire (comparaisons). */
const brut = x => JSON.parse(JSON.stringify(x));
const attendre = ms => new Promise(r => setTimeout(r, ms));

/**
 * Charge config, core, sports, markets, settle, stats et store. reponses(methode, corps) →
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
  for (const f of ['config', 'core', 'sports', 'markets', 'settle', 'stats', 'store']) {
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
  assert.deepEqual(brut(BK.Store.access), { connu: false, premium: false, acces: false, abonnement: null, paiement: false, formules: null });
  assert.notEqual(BK.Store.essai(), null);
});

/* ── Paiement, portail, relecture ────────────────────────────────────────── */
essai('paiement : demande conforme (version des CGV, accès immédiat, page de retour)', async () => {
  const { BK, envois } = site((m, c) => (c && c.op === 'checkout' ? { status: 200, data: { url: 'https://checkout.stripe.com/c/pay/cs_test_1' } } : { status: 200, data: etat() }));
  BK.Store.boot(null);
  assert.equal(await BK.Store.checkout(), 'https://checkout.stripe.com/c/pay/cs_test_1');
  const d = envois.find(e => e.corps && e.corps.op === 'checkout');
  assert.deepEqual(d.corps, { op: 'checkout', formule: 'mensuel', cgv: '2026-12-21', acces_immediat: true, retour: 'https://sika344.github.io/bankroll-manager/' });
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
essai('tickets tous sports : marché et camp lus sans deviner (mi-temps, « Vainqueur » au rugby : refusés)', () => {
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
  // Jamais deviné : période partielle, « Vainqueur » quand le nul existe, marché inconnu.
  assert.equal(p('Nombre de buts - 1ère mi-temps', 'Plus de 0,5', 'PSG', 'OM', 'Football'), null);
  assert.equal(p('Vainqueur', 'Toulouse', 'Toulouse', 'La Rochelle', 'Rugby'), null);
  assert.equal(p('Buteur', 'Dembélé', 'PSG', 'OM', 'Football'), null);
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
  const c = add([{ sport: 'Football', event: 'PSG - OM', mk: { type: 'other' }, market: 'Buteur', pick: 'Dembélé', odds: 2.6 }]);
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
