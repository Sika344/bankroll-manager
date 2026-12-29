#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   Essais du mode potes côté base : sql/potes.sql, installé tel quel dans une
   vraie base Postgres (tests/base.js), appelé avec le rôle et le jeton de
   chaque personne, comme le fait l'API de Supabase.

     node tests/potes.js                 Postgres embarqué (PGlite)
     PG_ESSAIS=postgres://… node tests/potes.js   un serveur Postgres
     node tests/potes.js bloquer         les essais dont le nom contient « bloquer »
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { base, lancer } = require('./base');

const essais = [];
function essai(nom, fn) { essais.push({ nom, fn }); }
const H = 3600e3, J = 24 * H;
const iso = ms => new Date(ms).toISOString();
/** Jour de Paris. */
const jour = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
let B, BK;

/* ── Le monde des essais ─────────────────────────────────────────────────── */
/** Un compte, avec son pseudo (sauf pseudo null). */
async function pote(pseudo, o) {
  const id = crypto.randomUUID();
  await B.compte(id, id.slice(0, 8) + '@essai.fr');
  const moi = {
    id, pseudo,
    /** Un geste qui doit passer : rend la réponse. */
    async fait(geste, p) { const x = await B.appeler(id, geste, p); assert.ok(x.ok, geste + ' : ' + x.message); return x.r; },
    /** Un geste qui doit être refusé, avec ce code. */
    async refuse(code, geste, p) { const x = await B.appeler(id, geste, p); assert.ok(!x.ok, geste + ' aurait dû être refusé (' + code + ')'); assert.equal(x.message, code); assert.equal(x.code, 'P0001'); },
    async pari(o2, t) { const d = pari(o2); await B.ecrire(id, d.id, d, t); return d; },
    async modifie(d, o2) { const n = Object.assign({}, d, o2, { updatedAt: iso(Date.now()) }); await B.ecrire(id, n.id, n); return n; },
    async fil(g, o2) { return (await moi.fait('fil', Object.assign({ groupe: g }, o2))); },
    async cartes(g) { return (await moi.fil(g)).fil; }
  };
  if (pseudo) await moi.fait('profil', Object.assign({ pseudo, majeur: true, regles: '2026-12-22' }, o));
  return moi;
}
/** Un groupe : le premier le crée, les autres entrent par le lien. */
async function groupe(nom, ...gens) {
  const g = (await gens[0].fait('creer', { nom })).groupe;
  const code = (await gens[0].fil(g)).groupe.code;
  for (const x of gens.slice(1)) await x.fait('rejoindre', { code });
  return { id: g, code };
}
let n = 0;
/** Un pari comme le site l'enregistre (js/store.js). */
function pari(o) {
  const t = iso(Date.now());
  const s = Object.assign({ event: 'PSG - Marseille', market: 'Résultat', pick: 'PSG', odds: 1.8, result: 'pending', mk: { type: 'res', side: 'A' }, mu: null, ev: null, sport: 'Football', comp: 'Ligue 1', settle: null, review: null }, o && o.sel);
  return Object.assign({ v: 2, id: 'pari' + String(++n).padStart(6, '0'), createdAt: t, updatedAt: t, betDate: jour(Date.now()), eventDate: jour(Date.now()), sport: 'Football', competition: 'Ligue 1',
    bookmaker: 'Winamax', betType: 'simple', selections: (o && o.sels) || [s], totalOdds: s.odds, settledOdds: null, stake: 20, stakePercent: 2, bankrollBefore: 1000,
    isLive: false, isFreebet: false, isBoost: false, baseOdds: null, status: 'pending', cashoutAmount: null, closingOdds: null, tipster: 'Secret-Tipster', confidence: 4, estimatedProb: 61,
    notes: 'note-secrete', tags: ['Strategie-secrete'], journal: { pq: 'intuition', prep: 'moment', base: ['forme'] }, settledAt: null, autoSettled: false, manualLock: false, source: 'manual' }, Object.assign({}, o, { sel: undefined, sels: undefined }));
}
/** Match du programme tous sports, dans h heures. */
const ev = h => ({ id: 'oa:m' + h, sport: 'Football', comp: 'Ligue 1', key: 'soccer', start: Date.now() + h * H, day: jour(Date.now() + h * H), time: '21:00', a: 'PSG', b: 'Marseille', odds: { h2h: [1.5, 4.4, 6.2], pin: [1.53, 4.6, 6.9] }, at: iso(Date.now()), closing: null });
const regle = (st, o) => Object.assign({ status: st, settledAt: iso(Date.now()) }, o);
const ids = l => l.map(c => c.id);

/* ── Installation et portes fermées ──────────────────────────────────────── */
essai('installation : contrôles verts, et le relancer ne perd rien', async () => {
  assert.ok(B.controle.length >= 5 && B.controle.every(x => x.ok === true), JSON.stringify(B.controle));
  const a = await pote('Ana'), g = await groupe('Relance', a);
  const d = await a.pari({ sel: { ev: ev(3) } });
  await a.fait('commenter', { groupe: g.id, u: a.id, id: d.id, t: 'toujours là' });
  const c = await lancer(B.db);
  assert.ok(c.every(x => x.ok === true));
  const f = await a.fil(g.id);
  assert.deepEqual([f.groupe.nom, f.fil.length, f.fil[0].der.t, f.fil[0].quand], ['Relance', 1, 'toujours là', 'avant']);
});

essai('installation : chaque table est protégée, sur une ligne que l\'éditeur de Supabase sait lire', async () => {
  const sql = fs.readFileSync(path.join(__dirname, '../sql/potes.sql'), 'utf8').replace(/--.*$/gm, '');
  const noms = rx => Array.from(sql.matchAll(rx), m => m[1]).sort();
  const creees = noms(/^create table if not exists potes\.(\w+)/gm);
  assert.equal(creees.length, 11);
  assert.deepEqual(noms(/^alter table potes\.(\w+)\s+enable row level security;/gm), creees);
  const sans = await B.sql("select c.relname from pg_class c where c.relnamespace = 'potes'::regnamespace and c.relkind = 'r' and not c.relrowsecurity");
  assert.equal(sans.length, 0, JSON.stringify(sans));
});

essai('portes fermées : tables et fonctions internes hors d\'atteinte, sans compte rien d\'autre que l\'invitation', async () => {
  const a = await pote('Ana'), g = await groupe('Fermé', a);
  const direct = async (role, sql) => {
    await B.sql('begin'); await B.sql('set local role ' + role);
    await B.sql("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: a.id })]);
    try { await B.sql(sql); return 'permis'; } catch (e) { return e.code; } finally { await B.sql('rollback'); }
  };
  for (const role of ['anon', 'authenticated']) {
    for (const t of ['profils', 'groupes', 'membres', 'commentaires', 'reactions', 'signalements', 'blocages', 'choix', 'gestes', 'moderateurs', 'pages']) {
      assert.equal(await direct(role, 'select * from potes.' + t), '42501', role + ' / ' + t);
    }
    assert.equal(await direct(role, "select potes.g_etat('" + a.id + "')"), '42501');
    assert.equal(await direct(role, "select potes.nommer_moderateur('x@y.fr')"), '42501');
    assert.equal(await direct(role, "select potes.unite('" + a.id + "')"), '42501');
    assert.equal(await direct(role, 'select * from public.bankroll_bets'), '42501');
  }
  for (const geste of ['etat', 'profil', 'creer', 'rejoindre', 'fil', 'classement', 'membre', 'commenter', 'moderation', 'supprimer', 'pages', 'publier']) {
    const x = await B.appeler(null, geste, { groupe: g.id, code: g.code });
    assert.deepEqual([x.ok, x.message], [false, 'connexion'], geste);
  }
  assert.deepEqual(await B.appeler(null, 'ouvert'), { ok: true, r: {} }, 'la base est là : un visiteur peut le demander');
  const inv = await B.appeler(null, 'invitation', { code: g.code });
  assert.deepEqual(inv, { ok: true, r: { nom: 'Fermé', n: 1, de: 'Ana', membre: null } });
  assert.equal((await B.appeler(null, 'invitation', { code: 'aaaaaaaaaaaa' })).message, 'lien_invalide');
  for (const p of [null, 'x', 3, [], { code: null }, { code: { a: 1 } }]) assert.equal((await B.appeler(null, 'invitation', p)).message, 'lien_invalide');
});

essai('un étranger au groupe ne voit rien et ne touche à rien', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), z = await pote('Zed'), g = await groupe('Privé', a, b), autre = await groupe('Ailleurs', z);
  const d = await a.pari(), c = (await b.fait('commenter', { groupe: g.id, u: a.id, id: d.id, t: 'salut' })).com[0];
  for (const [geste, p] of [['fil', {}], ['classement', {}], ['membre', { u: a.id }], ['commentaires', { u: a.id, id: d.id }], ['commenter', { u: a.id, id: d.id, t: 'coucou' }],
    ['reagir', { u: a.id, id: d.id, s: 'feu', on: true }], ['quitter', {}], ['groupe', { op: 'supprimer' }], ['partage', { on: false }], ['signaler', { u: a.id, motif: 'x' }]]) {
    await z.refuse('groupe_introuvable', geste, Object.assign({ groupe: g.id }, p));
  }
  // Par la porte de SON groupe, le pari d'Ana n'existe pas.
  await z.refuse('pari_introuvable', 'commenter', { groupe: autre.id, u: a.id, id: d.id, t: 'coucou' });
  await z.refuse('pari_introuvable', 'reagir', { groupe: autre.id, u: a.id, id: d.id, s: 'feu', on: true });
  await z.refuse('pote_introuvable', 'membre', { groupe: autre.id, u: a.id });
  await z.refuse('commentaire_introuvable', 'effacer', { com: c.id });
  await z.refuse('commentaire_introuvable', 'signaler', { com: c.id });
  await z.refuse('pote_introuvable', 'bloquer', { u: a.id, on: true });
  for (const x of ['', 'zzz', null, 12, {}, "' or 1=1 --"]) await z.refuse('groupe_introuvable', 'fil', { groupe: x });
  await z.refuse('geste_inconnu', 'porte', {});
});

/* ── Profil et groupes ───────────────────────────────────────────────────── */
essai('profil : 18 ans, règles, pseudos refusés, réglages connus seulement', async () => {
  const a = await pote(null);
  assert.deepEqual([(await a.fait('etat')).profil, (await a.fait('etat')).groupes], [null, []]);
  await a.refuse('profil_requis', 'creer', { nom: 'Les potes' });
  await a.refuse('age_requis', 'profil', { pseudo: 'Léo', regles: '2026-12-22' });
  await a.refuse('age_requis', 'profil', { pseudo: 'Léo', regles: '2026-12-22', majeur: 'true' });
  await a.refuse('regles_requises', 'profil', { pseudo: 'Léo', majeur: true });
  for (const p of ['L', '  ', 'x'.repeat(21), '<b>Léo</b>', 'pronos.fr', 't.me/leo', 'Toi', 'MatchUp', 'Modérateur', 'a\u200bb', '..', 'Léo\u202e']) {
    await a.refuse('pseudo_invalide', 'profil', { pseudo: p, majeur: true, regles: '2026-12-22' });
  }
  const e = await a.fait('profil', { pseudo: '  Léo   le\nGrand ', majeur: true, regles: '2026-12-22', couleur: 3, montre: { euros: true, stats: 'oui', admin: true } });
  assert.deepEqual(e.profil, { pseudo: 'Léo le Grand', couleur: 3, regles: '2026-12-22', exclu: false, montre: { unites: true, stats: true, book: false, euros: true } });
  const e2 = await a.fait('profil', { pseudo: 'Léo', montre: { euros: false } });
  assert.deepEqual([e2.profil.pseudo, e2.profil.couleur, e2.profil.montre.euros], ['Léo', 3, false]);
  for (const c of [-1, 8, 1e30, '2', 'bleu']) { const x = (await a.fait('profil', { couleur: c })).profil.couleur; assert.ok(x >= 0 && x <= 7, String(c)); }
});

essai('groupe : créer, inviter, entrer ; lien coupé ou changé ; pseudo déjà pris ; groupe plein', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), c = await pote('bob'), d = await pote('Dédé');
  for (const x of ['', 'x', 'y'.repeat(31), 'Viens sur pronos.com', '<i>x</i>']) await a.refuse('nom_invalide', 'creer', { nom: x });
  const g = await groupe('Les Frérots ⚽', a, b);
  assert.match(g.code, /^[0-9a-f]{12}$/);
  assert.deepEqual((await b.fait('invitation', { code: g.code.toUpperCase() })), { nom: 'Les Frérots ⚽', n: 2, de: 'Ana', membre: g.id });
  await b.fait('rejoindre', { code: g.code });                      // déjà dedans : rien ne change
  await c.refuse('pseudo_pris', 'rejoindre', { code: g.code });     // « bob » = « Bob »
  await b.refuse('reserve_createur', 'groupe', { groupe: g.id, op: 'nom', nom: 'À moi' });
  await a.fait('groupe', { groupe: g.id, op: 'ouvert', on: false });
  await d.refuse('lien_invalide', 'rejoindre', { code: g.code });
  assert.equal((await b.fil(g.id)).groupe.code, null);
  const f = (await a.fait('groupe', { groupe: g.id, op: 'lien' })).fiche;
  assert.ok(f.code !== g.code && f.ouvert);
  await d.refuse('lien_invalide', 'rejoindre', { code: g.code });
  await d.fait('rejoindre', { code: f.code });
  await d.refuse('pseudo_pris', 'profil', { pseudo: 'B.O.B' });
  // Une personne retirée : l'ancien lien ne la fait pas revenir.
  const f2 = (await a.fait('groupe', { groupe: g.id, op: 'retirer', u: d.id })).fiche;
  assert.equal(f2.membres.length, 2);
  await d.refuse('lien_invalide', 'rejoindre', { code: f.code });
  await d.refuse('groupe_introuvable', 'fil', { groupe: g.id });
  await a.refuse('pote_introuvable', 'groupe', { groupe: g.id, op: 'retirer', u: a.id });
  // 30 personnes au plus.
  await B.sql("insert into potes.profils (user_id, pseudo, regles) select u.id, 'p' || left(replace(u.id::text, '-', ''), 12), '2026-12-22' from (select gen_random_uuid() id from generate_series(1, 28)) u, lateral (select 1) z where false");
  const bots = []; for (let i = 0; i < 28; i++) { const id = crypto.randomUUID(); bots.push(id); await B.compte(id, id + '@bots.fr'); }
  await B.sql("insert into potes.profils (user_id, pseudo, regles) select x, 'n' || left(x::text, 8), '2026-12-22' from unnest($1::uuid[]) x", [bots]);
  await B.sql('insert into potes.membres (groupe, user_id) select $1, x from unnest($2::uuid[]) x', [g.id, bots]);
  await d.refuse('groupe_plein', 'rejoindre', { code: f2.code });
});

essai('partir : tout ce qu\'on a écrit s\'en va, le plus ancien reprend le groupe, le dernier l\'éteint', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), c = await pote('Cam'), g = await groupe('Départs', a, b, c);
  const da = await a.pari(), dc = await c.pari();
  await b.fait('commenter', { groupe: g.id, u: a.id, id: da.id, t: 'de Bob chez Ana' });
  await a.fait('commenter', { groupe: g.id, u: c.id, id: dc.id, t: 'd\'Ana chez Cam' });
  await a.fait('reagir', { groupe: g.id, u: c.id, id: dc.id, s: 'feu', on: true });
  await a.fait('quitter', { groupe: g.id });
  const f = await b.fil(g.id);
  assert.deepEqual([ids(f.fil), f.fil[0].nc, f.fil[0].re, f.groupe.chef], [[dc.id], 0, undefined, true]);
  assert.equal((await B.sql('select count(*)::int n from potes.commentaires where groupe = $1', [g.id]))[0].n, 0);
  // Compte supprimé (RGPD) : tout part avec lui.
  await B.sql('delete from auth.users where id = $1', [b.id]);
  assert.equal((await c.fil(g.id)).groupe.chef, true);
  await c.fait('supprimer');
  assert.equal((await c.fait('etat')).profil, null);
  assert.equal((await B.sql('select count(*)::int n from potes.groupes where id = $1', [g.id]))[0].n, 0);
  assert.equal((await B.sql('select count(*)::int n from public.bankroll_bets where user_id = $1', [c.id]))[0].n, 1, 'les paris ne bougent pas');
});

/* ── Le fil ──────────────────────────────────────────────────────────────── */
essai('fil : ce qui sort d\'un pari, et rien d\'autre (notes, journal, stratégies, black list, tipster, analyse MatchUp, euros)', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), g = await groupe('Discret', a, b);
  await B.reglages(a.id, { unitValue: 10, currency: 'EUR', initialBankroll: 98765 });
  const mu = { id: 'A1', src: 'atp', full: true, circuit: 'ATP', tournament: 'Paris Indoor', start: Date.now() + 5 * H, day: jour(Date.now() + 5 * H), pa: 'Lucas Martin', pb: 'Paolo Rossi', odds: [1.85, 1.95], mkt: [1.9, 1.92],
    pModel: [0.5612, 0.4388], pMkt: [0.51, 0.49], pElo: [0.55, 0.45], signal: 'MODERATE_VALUE', valueSide: 'A', valueEdge: 0.0512, arch: ['Serveur', 'Contreur'], styleEdge: [0.034, -0.034], rank: [31, 44], closing: null,
    speed: 72.5, alt: 1234, elo: [1871, 1802], form: [0.6543, 0.5432], srv: [83, 47], h2h: [7, 13] };
  await a.pari({ sel: { mu, mk: { type: 'winner', side: 'A' }, event: 'Lucas Martin - Paolo Rossi', market: 'Vainqueur', pick: 'Lucas Martin', odds: 1.85, sport: 'Tennis', comp: 'Paris Indoor' }, stake: 25, sport: 'Tennis' });
  await a.pari({ sel: { ev: ev(4) }, stake: 15 });
  await B.ecrire(a.id, 'noir000001', { kind: 'mvt', id: 'noir000001', type: 'noir', nom: 'Nom-en-liste-noire', sport: 'Football', note: 'note-de-liste', date: jour(Date.now()) });
  await B.ecrire(a.id, 'strat00001', { kind: 'mvt', id: 'strat00001', type: 'strat', nom: 'Strategie-secrete', date: jour(Date.now()) });
  const f = await b.cartes(g.id), texte = JSON.stringify(await b.fil(g.id));
  assert.equal(f.length, 2);
  for (const mot of ['Strategie-secrete', 'Nom-en-liste-noire', 'note-de-liste', 'journal', 'intuition', 'tags', 'cashback', 'sansCashout']) assert.ok(!texte.includes(mot), mot);
  for (const mot of ['note-secrete', 'Secret-Tipster', '98765', 'MODERATE', 'Serveur', 'valueSide', 'Winamax', 'bankroll', 'estimated', 'confidence']) assert.ok(!JSON.stringify(f).includes(mot), mot);
  // Les nombres un par un : dans le texte entier, l'heure « 16.9 s » d'un pari passerait pour une cote.
  const nombres = [];
  JSON.stringify(f, (k, v) => { if (typeof v === 'number') nombres.push(v); return v; });
  assert.ok(nombres.includes(1.85));
  for (const n of [0.5612, 0.0512, 0.034, 4.4, 6.9, 98765, 72.5, 1234, 1871, 1802, 0.6543, 0.5432, 83, 47, 7, 13]) assert.ok(!nombres.includes(n), 'nombre caché : ' + n);
  const [foot, tennis] = f;
  assert.deepEqual([tennis.cote, tennis.mise, tennis.eur, tennis.book], [1.85, 2.5, undefined, undefined]);
  assert.deepEqual(tennis.sel[0], { event: 'Lucas Martin - Paolo Rossi', market: 'Vainqueur', pick: 'Lucas Martin', sport: 'Tennis', comp: 'Paris Indoor', result: 'pending', odds: 1.85, mk: { type: 'winner', side: 'A' }, debut: mu.start, ref: 'mu:atp:A1' });
  assert.deepEqual([foot.mise, foot.sel[0].ref, foot.quand, foot.st], [1.5, 'ev:oa:m4', 'avant', 'pending']);
  // Ana ouvre euros et bookmaker, ferme cotes et mises.
  await a.fait('profil', { montre: { euros: true, book: true, unites: false } });
  const t2 = (await b.cartes(g.id))[1];
  assert.deepEqual([t2.eur, t2.book, t2.cote, t2.mise, t2.sel[0].odds], [{ mise: 25, cur: 'EUR' }, 'Winamax', undefined, undefined, undefined]);
  // Partage coupé avec ce groupe : plus rien, elle reste membre et lit.
  await a.fait('partage', { groupe: g.id, on: false });
  const f3 = await b.fil(g.id);
  assert.deepEqual([f3.fil, f3.groupe.membres[0].lecteur], [[], true]);
  assert.deepEqual((await b.fait('classement', { groupe: g.id })).lignes.map(x => x.u), [b.id]);
});

essai('fil : cachés, dépôts, imports, vieux paris et paris réglés avant l\'arrivée n\'y sont pas', async () => {
  const a = await pote('Ana'), b = await pote('Bob');
  const vieux = await b.pari(regle('won', { settledAt: iso(Date.now() - 2 * H), createdAt: iso(Date.now() - 5 * H) }), { cree: iso(Date.now() - 5 * H) });
  const enCours = await b.pari({ createdAt: iso(Date.now() - 5 * H) }, { cree: iso(Date.now() - 5 * H) });
  const antique = await b.pari({ createdAt: iso(Date.now() - 40 * J) }, { cree: iso(Date.now() - 40 * J), maj: iso(Date.now() - 40 * J) });
  const g = await groupe('Tri', a, b);
  const neuf = await b.pari();
  await b.pari({ prive: true });
  await b.pari({ source: 'import' });
  await B.ecrire(b.id, 'mvt000001', { kind: 'mvt', id: 'mvt000001', type: 'depot', montant: 500, book: 'Winamax', date: jour(Date.now()) });
  const f = await a.cartes(g.id);
  assert.deepEqual(ids(f), [neuf.id, enCours.id]);
  assert.ok(![vieux.id, antique.id].some(i => ids(f).includes(i)));
  // Réglé après l'arrivée : le pari en cours remonte en tête, avec son résultat.
  await b.modifie(enCours, regle('lost'));
  const f2 = await a.cartes(g.id);
  assert.deepEqual([ids(f2), f2[0].st, f2[0].gain], [[enCours.id, neuf.id], 'lost', -1]);
  // Caché après coup : il disparaît, et on ne peut plus le commenter.
  await b.modifie(neuf, { prive: true });
  assert.deepEqual(ids(await a.cartes(g.id)), [enCours.id]);
  await a.refuse('pari_introuvable', 'commenter', { groupe: g.id, u: b.id, id: neuf.id, t: 'et ?' });
  // Son auteur ne le voit pas non plus dans le fil : c'est ce que voient les autres.
  assert.deepEqual(ids(await b.cartes(g.id)), [enCours.id]);
});

essai('« avant match » : heure du serveur, contenu inchangé ; sinon on ne dit rien', async () => {
  const a = await pote('Ana'), g = await groupe('Horloge', a);
  const quand = async d => { const x = (await a.cartes(g.id)).find(c => c.id === d.id); return x && x.quand; };
  const futur = await a.pari({ sel: { ev: ev(3) } });
  assert.equal(await quand(futur), 'avant');
  // Posé il y a 5 h pour un match commencé il y a 2 h, réglé depuis : toujours « avant ».
  const passe = await a.pari({ sel: { ev: ev(-2) } }, { cree: iso(Date.now() - 5 * H) });
  assert.equal(await quand(passe), 'avant');
  const gagne = await a.modifie(passe, regle('won', { notes: 'bien vu', settledOdds: 1.8 }));
  assert.equal(await quand(passe), 'avant', 'réglé et annoté : le pari est le même');
  // Match reporté (l'heure change, pas le pari).
  const reporte = JSON.parse(JSON.stringify(gagne)); reporte.selections[0].ev.start -= 1000; reporte.selections[0].ev.closing = { h2h: [1.4, 5, 7] };
  await a.modifie(reporte, {});
  assert.equal(await quand(passe), 'avant');
  // Le choix change après le début : plus de mention « avant », c'est écrit.
  const triche = JSON.parse(JSON.stringify(reporte)); triche.selections[0].mk.side = 'B'; triche.selections[0].pick = 'Marseille';
  await a.modifie(triche, {});
  assert.equal(await quand(passe), 'modifie');
  await a.modifie(reporte, {});
  assert.equal(await quand(passe), 'modifie', 'revenir en arrière ne rend pas la mention');
  // La mise aussi fait partie du pari.
  const mise = await a.pari({ sel: { ev: ev(-1) } }, { cree: iso(Date.now() - 4 * H) });
  await a.modifie(mise, { stake: 200 });
  assert.equal(await quand(mise), 'modifie');
  // Noté après le début, de l'aveu de son propre appareil.
  assert.equal(await quand(await a.pari({ sel: { ev: ev(-1) } })), 'apres');
  // Arrivé tard au serveur mais noté avant sur l'appareil : on ne sait pas, on ne dit rien.
  assert.equal(await quand(await a.pari({ sel: { ev: ev(-1) }, createdAt: iso(Date.now() - 6 * H) })), undefined);
  // Sans heure de match : la veille, c'est sûr ; le jour même, on ne sait pas.
  assert.equal(await quand(await a.pari({ eventDate: jour(Date.now() + 2 * J) })), 'avant');
  assert.equal(await quand(await a.pari()), undefined);
  assert.equal(await quand(await a.pari({ eventDate: jour(Date.now() - 3 * J) })), 'apres');
  // Combiné : avant le PREMIER match ; une heure inconnue, et on se tait.
  const l = h => Object.assign({}, pari({ sel: { ev: ev(h) } }).selections[0]);
  assert.equal(await quand(await a.pari({ sels: [l(2), l(5)] })), 'avant');
  assert.equal(await quand(await a.pari({ sels: [l(-1), l(5)] })), 'apres');
  assert.equal(await quand(await a.pari({ sels: [l(2), pari().selections[0]], eventDate: jour(Date.now() + 2 * J) })), undefined);
});

essai('match retrouvé par le site : le même pari, jamais « modifié » ; après le début, c\'est dit', async () => {
  const a = await pote('Ana'), g = await groupe('Retrouvé', a), M = BK.Markets;
  const quand = async d => { const x = (await a.cartes(g.id)).find(c => c.id === d.id); return x && x.quand; };
  /** Le pari relié comme par js/liens.js : son match en plus, à l'endroit (1) ou à l'envers (-1). */
  const relie = (d, h, sens, o) => { const n = JSON.parse(JSON.stringify(d)), s = n.selections[0], e = ev(h); n.selections[0] = Object.assign(s, { ev: e, event: e.a + ' - ' + e.b, mk: s.mk && sens < 0 ? M.flip(s.mk) : s.mk }, o); n.eventDate = e.day; return a.modifie(n, {}); };
  const hier = { cree: iso(Date.now() - 30 * H) }, ecrit = (o, t) => a.pari(Object.assign({ createdAt: t ? t.cree : iso(Date.now()), eventDate: jour(Date.now()) }, o), t);
  // Avant le début : « avant match », comme un pari pris au programme.
  const tot = await relie(await ecrit({ sel: { event: 'PSG - OM' } }), 3, 1);
  assert.equal(await quand(tot), 'avant');
  // Après le début (le site n'avait pas été rouvert) : ni « modifié », ni « avant match ».
  const tard = await relie(await ecrit({ sel: { event: 'OM - PSG', mk: { type: 'dc', dc: '1X' }, pick: 'OM ou nul' } }, hier), -1, -1, { pick: 'Nul ou Marseille' });
  assert.equal(await quand(tard), 'relie');
  await a.modifie(tard, regle('lost'));
  assert.equal(await quand(tard), 'relie', 'puis réglé : pareil');
  await a.modifie(tard, { stake: 50 });
  assert.equal(await quand(tard), 'modifie', 'un vrai changement, après : dit');
  // Changé après le début, puis relié : ça reste dit.
  const triche = await ecrit({ sel: { event: 'PSG - OM' } }, hier);
  await relie(await a.modifie(triche, { stake: 200 }), -1, 1);
  assert.equal(await quand(triche), 'modifie');
  // Le match arrive avec autre chose : la cote, le camp joué sans que l'affiche soit retournée…
  const autre = async (o, sens) => quand(await relie(await ecrit({ sel: { event: 'PSG - OM', mk: { type: 'hcp3', side: 'A', line: -1 } } }, hier), -1, sens || 1, o));
  assert.deepEqual([await autre(), await autre({}, -1), await autre({ odds: 2.4 }), await autre({ mk: { type: 'hcp3', side: 'A', line: -2 } }), await autre({ mk: { type: 'hcp3', side: 'B', line: -1 } }), await autre({ mk: { type: 'res', side: 'A' } })],
    ['relie', 'relie', 'modifie', 'modifie', 'modifie', 'modifie']);
  // D'un match à un autre : changé. Un match déjà fini, sans heure (résultats MatchUp) : le jour décide.
  assert.equal(await quand(await relie(await a.pari({ sel: { ev: ev(5) }, createdAt: hier.cree }, hier), -1, 1)), 'modifie');
  const mu = o => ({ selections: [Object.assign({}, pari().selections[0], { sport: 'Tennis', event: 'Lucas Martin - Victor Durand', mk: { type: 'winner', side: 'A' }, pick: 'Lucas Martin', mu: { id: 'x1', src: 'atp', start: null, day: jour(Date.now()), pa: 'Lucas Martin', pb: 'Victor Durand' } }, o)] });
  const tennis = () => ecrit({ sel: { sport: 'Tennis', event: 'Martin - Durand', mk: { type: 'winner', side: 'A' }, pick: 'Martin' } }, hier);
  assert.deepEqual([await quand(await a.modifie(await tennis(), mu())), await quand(await a.modifie(await tennis(), mu({ odds: 3 })))], ['relie', 'modifie']);
  // Combiné : une ligne trouve son match, l'autre avait le sien ; une ligne de plus, c'est un autre pari.
  const l = o => Object.assign({}, pari({ sel: o }).selections[0]), deux = () => ecrit({ sels: [l({ ev: ev(-1) }), l({ event: 'Lyon - Lens' })] }, hier), lie = l({ ev: ev(-2) });
  assert.deepEqual([await quand(await a.modifie(await deux(), { selections: [l({ ev: ev(-1) }), lie] })), await quand(await a.modifie(await deux(), { selections: [l({ ev: ev(-1) }), lie, lie] }))], ['relie', 'modifie']);
  // Le marché retourné en base est celui du site, pour chaque marché.
  const mks = [{ type: 'winner', side: 'A' }, { type: 'res', side: 'X' }, { type: 'dc', dc: '1X' }, { type: 'dc', dc: '12' }, { type: 'hcp', side: 'B', line: -1.5 }, { type: 'hcp3', side: 'X', line: 1 }, { type: 'score', score: '3-1' }, { type: 'total', ou: 'over', line: 2.5 },
    { type: 'btts', yes: true }, { type: 'sets_score', side: 'A', score: '2-1' }, { type: 'p_goal', player: 'Ousmane Dembélé' }];
  for (const k of mks) assert.deepEqual((await B.db.query('select potes.envers($1::jsonb) as r', [JSON.stringify(k)]))[0].r, JSON.parse(JSON.stringify(M.flip(k))), JSON.stringify(k));
});

essai('fil : page par page, sans trou ni doublon, même réglés à la même seconde', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), g = await groupe('Pages', a, b);
  const t = Date.now() + 1000, tous = [];
  for (let i = 0; i < 40; i++) tous.push((await (i % 3 ? a : b).pari(regle('won', { settledAt: iso(t - Math.floor(i / 10) * 100) }), { maj: iso(t) })).id);
  let vus = [], avant = null, tours = 0;
  do {
    const l = (await a.fait('fil', { groupe: g.id, avant })).fil;
    vus = vus.concat(ids(l));
    const d = l[l.length - 1];
    avant = l.length === 15 ? { le: d.le, cle: d.u + '/' + d.id } : null;
  } while (avant && ++tours < 9);
  assert.equal(vus.length, 40);
  assert.deepEqual([...new Set(vus)].sort(), tous.slice().sort());
});

essai('« Je l\'ai aussi » : la copie se lit sur le pari d\'origine, sauf s\'il n\'est plus visible', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), c = await pote('Cam'), g = await groupe('Copies', a, b, c);
  const o = await a.pari({ sel: { ev: ev(3) } }), copie = await b.pari({ copie: a.id + '/' + o.id, sel: { ev: ev(3), odds: 1.9 } });
  let f = await c.cartes(g.id);
  assert.deepEqual([ids(f), f[0].avec], [[o.id], [b.id]]);
  assert.deepEqual(ids((await c.fait('membre', { groupe: g.id, u: b.id })).fil), [copie.id], 'elle reste dans le profil de Bob');
  await a.modifie(o, { prive: true });
  f = await c.cartes(g.id);
  assert.deepEqual(ids(f), [copie.id]);
  await b.modifie(copie, { prive: true }); await a.modifie(o, { prive: undefined });
  assert.equal((await c.cartes(g.id))[0].avec, undefined, 'une copie cachée ne se devine pas');
});

essai('un pari mal formé ne coupe le fil de personne', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), g = await groupe('Bizarre', a, b);
  const ok = await a.pari();
  const bizarres = [{}, { selections: 'x' }, { selections: [1, null, 'a', []] }, { selections: {} }, { selections: [{ odds: 'abc', mk: 'x', mu: 3, ev: [] }], stake: 'NaN', totalOdds: {} },
    { selections: [{ event: 'x'.repeat(5000), pick: '<script>alert(1)</script>', mk: { type: 'p_other', texte: 'y'.repeat(900) } }], stake: 1e300, status: 'won', settledAt: 'hier', createdAt: '2026-99-99T99:99:99Z', eventDate: 12 },
    { selections: [{ ev: { start: 1e99, id: 5 }, mu: { start: 'x' } }], status: 'won', settledAt: '9999-12-31T23:59:59Z', stake: '10', totalOdds: '2.5' }, { selections: [{ ev: { start: -5, id: 'z' } }], prive: 'non', isFreebet: 'oui', copie: { a: 1 }, eventDate: 'demain' },
    [], 'texte', 12, null, { selections: Array.from({ length: 60 }, () => ({ pick: 'p' })), status: 'gagné', competition: null }];
  let i = 0;
  for (const d of bizarres) await B.ecrire(b.id, 'bizarre' + (++i), d);
  await B.reglages(b.id, { unitValue: 'dix', currency: { x: 1 } });
  const f = await a.fait('fil', { groupe: g.id, attente: true });
  assert.ok(ids(f.fil).includes(ok.id) && f.fil.length >= 5);
  assert.ok(f.fil.every(c => c.sel.length <= 20 && JSON.stringify(c).length < 6000));
  await a.fait('classement', { groupe: g.id }); await a.fait('membre', { groupe: g.id, u: b.id }); await b.fait('etat'); await a.fait('etat');
  // Et l'enregistrement d'un pari n'est jamais empêché, quoi qu'il contienne.
  for (let k = 1; k <= i; k++) await B.ecrire(b.id, 'bizarre' + k, bizarres[i - k]);
});

/* ── Commentaires, réactions, signalements ───────────────────────────────── */
essai('commentaires et réactions : qui écrit, qui efface, ce qui est refusé', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), c = await pote('Cam'), g = await groupe('Parlote', a, b, c), d = await b.pari();
  const la = { groupe: g.id, u: b.id, id: d.id };
  const r = await c.fait('commenter', Object.assign({ t: '  Trop  court\npour moi  ' }, la));
  assert.deepEqual([r.com.length, r.com[0].t, r.com[0].u, r.carte.nc], [1, 'Trop court pour moi', c.id, 1]);
  await c.fait('commenter', Object.assign({ t: 'Trop court pour moi' }, la));       // renvoyé deux fois
  assert.equal((await a.fait('commentaires', la)).com.length, 1);
  for (const t of ['', '   ', null, 'x'.repeat(281)]) await c.refuse('texte_invalide', 'commenter', Object.assign({ t }, la));
  for (const t of ['viens sur https://x', 'www.pronos', 'pronos-vip.com', 't.me/vip', 'discord.gg/abc', 'mon canal T.ME/x']) await c.refuse('lien_interdit', 'commenter', Object.assign({ t }, la));
  for (const t of ['1,85 c\'est court', '@1.85 chez moi', 'St. Étienne. Encore.', 'Man.City 2.5 buts', '😂😂', 'ok...net pour moi']) await c.fait('commenter', Object.assign({ t }, la));
  const l = (await a.fait('commentaires', la)).com;
  assert.equal(l.length, 7);
  await b.fait('commenter', Object.assign({ t: 'merci' }, la));
  // Effacer : l'auteur, la personne du pari, le créateur du groupe ; personne d'autre.
  const deBob = (await a.fait('commentaires', la)).com.pop();
  await c.refuse('commentaire_introuvable', 'effacer', { com: deBob.id });
  await c.fait('effacer', { com: l[0].id }); await b.fait('effacer', { com: l[1].id });
  assert.equal((await a.fait('effacer', { com: l[2].id })).com.length, 5);
  for (const x of [null, 'abc', 1e13, -1, {}]) await a.refuse('commentaire_introuvable', 'effacer', { com: x });
  // Réactions : une fois chacune, comptées, retirables.
  await a.fait('reagir', Object.assign({ s: 'feu', on: true }, la)); await a.fait('reagir', Object.assign({ s: 'feu', on: true }, la));
  await c.fait('reagir', Object.assign({ s: 'feu', on: true }, la));
  assert.deepEqual((await c.fait('reagir', Object.assign({ s: 'rire', on: true }, la))).carte.re, [{ s: 'feu', n: 2, moi: true }, { s: 'rire', n: 1, moi: true }]);
  assert.deepEqual((await a.fait('reagir', Object.assign({ s: 'feu', on: false }, la))).carte.re, [{ s: 'feu', n: 1, moi: false }, { s: 'rire', n: 1, moi: false }]);
  await a.refuse('geste_inconnu', 'reagir', Object.assign({ s: '🔥', on: true }, la));
  // Le pari supprimé emporte sa discussion.
  await B.retirer(b.id, [d.id]);
  assert.equal((await B.sql('select count(*)::int n from potes.commentaires where groupe = $1', [g.id]))[0].n, 0);
});

essai('freins : pas plus de 12 commentaires par minute, 5 groupes par jour', async () => {
  const a = await pote('Ana'), g = await groupe('Vite', a), d = await a.pari();
  for (let i = 0; i < 12; i++) await a.fait('commenter', { groupe: g.id, u: a.id, id: d.id, t: 'mot ' + i });
  await a.refuse('trop_vite', 'commenter', { groupe: g.id, u: a.id, id: d.id, t: 'mot 13' });
  await B.sql("update potes.gestes set le = le - interval '2 minutes' where user_id = $1", [a.id]);
  await a.fait('commenter', { groupe: g.id, u: a.id, id: d.id, t: 'mot 13' });
  for (let i = 0; i < 4; i++) await a.fait('creer', { nom: 'Groupe ' + i });
  await a.refuse('trop_vite', 'creer', { nom: 'Un de trop' });
  await B.sql("update potes.gestes set le = le - interval '3 days' where user_id = $1", [a.id]);
  for (let i = 0; i < 5; i++) await a.fait('creer', { nom: 'Encore ' + i });
  await B.sql("update potes.gestes set le = le - interval '3 days' where user_id = $1", [a.id]);
  await a.refuse('trop_de_groupes', 'creer', { nom: 'Onzième' });
  // Ce relevé ne garde que deux jours, même pour qui ne revient pas.
  await B.sql("update potes.gestes set le = le - interval '3 days' where user_id = $1", [a.id]);
  const b = await pote('Bob');
  await b.fait('creer', { nom: 'Celui de Bob' });
  assert.equal((await B.sql('select count(*)::int n from potes.gestes where user_id = $1', [a.id]))[0].n, 0);
});

essai('signaler : caché pour soi tout de suite, pour tous à 2 signalements ou un seul du créateur', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), c = await pote('Cam'), d = await pote('Dan'), g = await groupe('Modé', a, b, c, d), p = await b.pari();
  const la = { groupe: g.id, u: b.id, id: p.id }, lit = async x => (await x.fait('commentaires', la)).com.map(k => k.t);
  await d.fait('commenter', Object.assign({ t: 'une insulte' }, la)); await d.fait('commenter', Object.assign({ t: 'encore' }, la));
  const [k1, k2] = (await b.fait('commentaires', la)).com;
  await d.refuse('commentaire_introuvable', 'signaler', { com: k1.id });      // le sien
  await b.fait('signaler', { com: k1.id, motif: 'insulte' });
  assert.deepEqual([await lit(b), await lit(c)], [['encore'], ['une insulte', 'encore']]);
  assert.equal((await b.cartes(g.id))[0].nc, 1);
  await b.fait('signaler', { com: k1.id, motif: 'insulte' });                 // une seule voix par personne
  assert.deepEqual(await lit(c), ['une insulte', 'encore']);
  await c.fait('signaler', { com: k1.id });
  assert.deepEqual([await lit(a), await lit(d)], [['encore'], ['une insulte', 'encore']]);
  assert.equal((await d.fait('commentaires', la)).com[0].masque, true, 'son auteur voit qu\'il est masqué');
  await a.fait('signaler', { com: k2.id });                                    // la créatrice du groupe
  assert.deepEqual([await lit(b), await lit(c)], [[], []]);
  // Le modérateur du site tranche ; le texte est gardé même effacé.
  const m = await pote(null);
  await m.refuse('reserve_moderateur', 'moderation');
  await a.refuse('reserve_moderateur', 'moderation');
  assert.match((await B.sql('select potes.nommer_moderateur($1) r', ['PERSONNE@nulle.part']))[0].r, /Aucun compte/);
  const mail = (await B.sql('select email from auth.users where id = $1', [m.id]))[0].email;
  assert.match((await B.sql('select potes.nommer_moderateur($1) r', [' ' + mail.toUpperCase()]))[0].r, /C'est fait/);
  assert.equal((await a.fait('etat')).signalements, null);
  const s = (await m.fait('moderation')).signalements;
  assert.equal((await m.fait('etat')).signalements, s.length);
  const s1 = s.find(x => x.t === 'une insulte' && x.motif === 'insulte'), s2 = s.find(x => x.t === 'encore');
  assert.deepEqual([s1.pseudo, s1.groupe, s1.type, s1.encore], ['Dan', 'Modé', 'commentaire', true]);
  await m.fait('moderation', { id: s2.id, decision: 'laisser' });
  assert.deepEqual([await lit(c), await lit(a)], [['encore'], []], 'rendu au groupe, toujours caché pour qui l\'a signalé');
  const reste = (await m.fait('moderation', { id: s1.id, decision: 'exclure' })).signalements;
  assert.ok(!reste.some(x => x.t === 'une insulte'), 'les deux signalements du même commentaire sont réglés');
  await d.refuse('exclu', 'fil', { groupe: g.id });
  await d.refuse('exclu', 'supprimer');
  assert.deepEqual([(await d.fait('etat')).profil.exclu, (await d.fait('etat')).groupes], [true, []]);
  assert.equal((await a.fil(g.id)).groupe.membres.length, 3);
  // Signaler une personne.
  await b.fait('signaler', { groupe: g.id, u: c.id, motif: 'pub', t: 'vend des pronos' });
  const sp = (await m.fait('moderation')).signalements.find(x => x.type === 'personne' && x.pseudo === 'Cam');
  assert.equal(sp.t, 'vend des pronos');
  // Gardés un an, pas plus : le ménage se fait à chaque geste qui écrit, de n'importe qui.
  await B.sql("update potes.signalements set cree_le = now() - interval '367 days' where id = $1", [sp.id]);
  await a.fait('reagir', { groupe: g.id, u: b.id, id: p.id, s: 'feu', on: true });
  assert.equal((await B.sql('select count(*)::int n from potes.signalements where id = $1', [sp.id]))[0].n, 0);
});

essai('bloquer : aucun des deux ne voit plus rien de l\'autre, et on peut revenir en arrière', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), c = await pote('Cam'), g = await groupe('Froid', a, b, c);
  const da = await a.pari(regle('won')), db = await b.pari(regle('won')), dc = await c.pari();
  const la = { groupe: g.id, u: c.id, id: dc.id };
  await b.fait('commenter', Object.assign({ t: 'de Bob' }, la)); await a.fait('commenter', Object.assign({ t: 'd\'Ana' }, la));
  await b.fait('reagir', Object.assign({ s: 'feu', on: true }, la));
  const e = await a.fait('bloquer', { u: b.id, on: true });
  assert.deepEqual(e.bloques.map(x => x.pseudo), ['Bob']);
  for (const [x, y, dy] of [[a, b, db], [b, a, da]]) {
    const f = await x.fil(g.id, { attente: true });
    assert.ok(!f.fil.some(k => k.u === y.id) && !JSON.stringify(f.fil).includes(y === b ? 'de Bob' : 'd\'Ana'), 'fil');
    assert.equal(f.fil.find(k => k.id === dc.id).nc, 1);
    assert.ok(!f.reponses.some(r => r.u === y.id));
    assert.equal(f.groupe.membres.find(k => k.u === y.id).invisible, true);
    await x.refuse('pote_introuvable', 'membre', { groupe: g.id, u: y.id });
    await x.refuse('pari_introuvable', 'commenter', { groupe: g.id, u: y.id, id: dy.id, t: 'hé' });
    const k = await x.fait('classement', { groupe: g.id });
    assert.ok(!k.lignes.some(l => l.u === y.id) && !(k.semaine || []).some(l => l.u === y.id));
  }
  assert.equal((await a.fil(g.id)).fil.find(k => k.id === dc.id).re, undefined);
  assert.deepEqual([(await b.fait('etat')).bloques, (await b.fil(g.id)).groupe.membres.find(k => k.u === a.id).bloque], [[], undefined], 'Bob n\'est pas prévenu');
  assert.equal((await c.cartes(g.id)).length, 3, 'pour Cam, rien ne change');
  await a.fait('bloquer', { u: b.id, on: false });
  assert.equal((await a.cartes(g.id)).length, 3);
});

/* ── Nouveautés, réponses, classement ────────────────────────────────────── */
essai('nouveautés : comptées depuis la dernière visite, et ce qu\'on me répond', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), c = await pote('Cam'), g = await groupe('Neuf', a, b, c);
  const neufs = async x => (await x.fait('etat')).groupes[0].neufs;
  const da = await a.pari();
  assert.deepEqual([await neufs(a), await neufs(b)], [{ com: 0, moi: 0, paris: 0 }, { com: 0, moi: 0, paris: 1 }]);
  await b.fait('commenter', { groupe: g.id, u: a.id, id: da.id, t: 'solide' });
  await c.fait('commenter', { groupe: g.id, u: a.id, id: da.id, t: 'bof' });
  assert.deepEqual([await neufs(a), await neufs(b), await neufs(c)], [{ com: 2, moi: 2, paris: 0 }, { com: 1, moi: 1, paris: 1 }, { com: 1, moi: 1, paris: 1 }]);
  const f = await a.fil(g.id, { lu: true });
  assert.deepEqual(f.pour_moi.map(x => [x.u, x.t, x.id, x.titre]), [[c.id, 'bof', da.id, 'PSG']]);
  assert.deepEqual(await neufs(a), { com: 0, moi: 0, paris: 0 });
  assert.equal((await b.fil(g.id)).pour_moi.length, 1, 'on m\'a répondu là où j\'ai écrit');
  assert.equal((await neufs(b)).com, 1, 'sans « lu », rien n\'est marqué vu');
});

essai('réponses des potes : le résultat de leurs paris réglés, ligne par ligne', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), g = await groupe('Réponses', a, b);
  const but = { event: 'PSG - Lille', market: 'Buteur', pick: 'Dembélé buteur', odds: 1.85, result: 'pending', mk: { type: 'p_scorer', player: 'Dembélé', yes: true }, sport: 'Football', comp: 'Ligue 1' };
  await b.pari(regle('won', { sel: but }));                                                       // simple réglé à la main : la ligne dit encore « pending »
  await b.pari(regle('lost', { sels: [Object.assign({}, but, { pick: 'Barcola buteur', result: 'won' }), Object.assign({}, but, { pick: 'Kane buteur', result: 'lost' }), but] }));
  await b.pari({ sel: Object.assign({}, but, { pick: 'Pas encore réglé' }) });
  await b.pari(regle('won', { sel: Object.assign({}, but, { pick: 'Caché' }), prive: true }));
  await b.pari(regle('cashout', { sel: Object.assign({}, but, { pick: 'Cash' }), cashoutAmount: 12 }));
  const f = await a.fait('fil', { groupe: g.id, attente: true });
  assert.deepEqual(f.reponses.map(r => r.pick + ' ' + r.result).sort(), ['Barcola buteur won', 'Dembélé buteur won', 'Kane buteur lost']);
  assert.ok(f.reponses.every(r => r.u === b.id && r.odds === undefined && r.mk && r.jour));
  assert.equal((await a.fil(g.id)).reponses, undefined, 'seulement quand on les demande');
});

essai('classement et profil : les mêmes chiffres que le site (js/stats.js), cachés compris', async () => {
  const a = await pote('Ana'), b = await pote('Bob'), g = await groupe('Calculs', a, b);
  await B.reglages(b.id, { unitValue: 8 });
  const mois = jour(Date.now()).slice(0, 7), paris = [], st = ['won', 'lost', 'won', 'lost', 'halfwon', 'halflost', 'void', 'cashout', 'pending'];
  const alea = (() => { let x = 42; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 90; i++) {
    const s = st[Math.floor(alea() * st.length)], cote = +(1.2 + alea() * 4).toFixed(2), jourMatch = i % 9 === 8 ? jour(Date.now() - 45 * J) : mois + '-' + String(1 + Math.floor(alea() * 28)).padStart(2, '0');
    paris.push(await b.pari({ status: s, settledAt: s === 'pending' ? null : iso(Date.now() - Math.floor(alea() * 1e6)), eventDate: jourMatch, stake: +(2 + alea() * 40).toFixed(2), totalOdds: cote, sel: { odds: cote },
      settledOdds: alea() < 0.1 ? +(cote * 0.7).toFixed(2) : null, isFreebet: alea() < 0.15, cashoutAmount: s === 'cashout' ? +(alea() * 60).toFixed(2) : null, cashback: alea() < 0.2 ? +(alea() * 8).toFixed(2) : null, prive: alea() < 0.2, source: alea() < 0.2 ? 'import' : 'manual',
      sport: ['Football', 'Tennis', 'Basketball'][Math.floor(alea() * 3)] }));
  }
  const du = paris.filter(x => BK.Stats.jourDe(x).slice(0, 7) === mois), G = BK.Stats.global({ settings: {}, bets: du, mvts: [] });
  const l = (await a.fait('classement', { groupe: g.id })).lignes.find(x => x.u === b.id);
  assert.deepEqual([l.n, l.g, l.d], [G.nSettled, G.nWon, G.nDecided]);
  assert.ok(Math.abs(l.y - G.yield) < 0.006, l.y + ' / ' + G.yield);
  assert.equal(l.r, du.filter(x => x.status === 'pending' && x.eventDate < jour(Date.now())).length);
  const p = await a.fait('membre', { groupe: g.id, u: b.id });
  assert.deepEqual([p.n, p.g, p.d, p.y, p.courbe.length], [l.n, l.g, l.d, l.y, G.nSettled]);
  assert.ok(Math.abs(p.courbe[p.courbe.length - 1] - G.profit / 8) < 0.006, 'la courbe finit sur le gain du mois, en unités');
  assert.equal(p.sports.reduce((x, y) => x + y.n, 0), du.length);
  // Le mois d'avant.
  const avant = new Date(Date.UTC(+mois.slice(0, 4), +mois.slice(5) - 2, 1)).toISOString().slice(0, 7);
  const k = await a.fait('classement', { groupe: g.id, mois: 'avant' });
  assert.deepEqual([k.mois, k.lignes.find(x => x.u === b.id).n], [avant, paris.filter(x => BK.Stats.isSettled(x) && x.eventDate.slice(0, 7) === avant).length]);
  // La semaine : 7 jours, en unités.
  const auj = jour(Date.now()), sem = paris.filter(x => BK.Stats.isSettled(x) && x.eventDate >= jour(Date.now() - 6 * J) && x.eventDate <= auj), s = ((await a.fait('classement', { groupe: g.id })).semaine || []).find(x => x.u === b.id);
  assert.equal(s ? s.n : 0, sem.length);
  if (s) assert.ok(Math.abs(s.gain - sem.reduce((x, y) => x + BK.Stats.betProfit(y), 0) / 8) < 0.006);
  // Résultats fermés : plus dans le classement, ni sur le profil.
  await b.fait('profil', { montre: { stats: false } });
  assert.deepEqual((await a.fait('classement', { groupe: g.id })).lignes.map(x => x.u), [a.id]);
  const p2 = await a.fait('membre', { groupe: g.id, u: b.id });
  assert.deepEqual([p2.stats, p2.n, p2.y, p2.courbe, p2.sports], [false, undefined, undefined, undefined, undefined]);
});

essai('1 unité : celle des réglages, sinon la mise habituelle', async () => {
  const a = await pote('Ana'), g = await groupe('Unités', a);
  assert.equal((await a.fait('etat')).unite, null);
  for (const s of [10, 10, 10, 20, 50]) await a.pari({ stake: s });
  await a.pari({ stake: 500, isFreebet: true });
  assert.equal((await a.fait('etat')).unite, 10);
  assert.deepEqual((await a.cartes(g.id)).map(c => [c.mise, c.fb]), [[50, true], [5, undefined], [2, undefined], [1, undefined], [1, undefined], [1, undefined]]);
  await B.reglages(a.id, { unitValue: 25 });
  assert.equal((await a.fait('etat')).unite, 25);
});

/* ── Bankroll publique ───────────────────────────────────────────────────── */
const REGLES = { majeur: true, regles: '2026-12-22' };
/** Lire une page comme n'importe qui, sans compte. */
const lirePage = async (code, p) => { const x = await B.appeler(null, 'publique', Object.assign({ code }, p)); assert.ok(x.ok, 'page publique : ' + x.message); return x.r; };
const introuvable = async (code, dit) => { const x = await B.appeler(null, 'publique', { code }); assert.deepEqual([x.ok, x.message], [false, 'page_introuvable'], dit); };
const codeDe = (r, bk) => (r.pages.find(x => x.bk === (bk || '')) || {}).code;

essai('bankroll publique : privée tant qu\'on ne l\'ouvre pas, un seul lien, et refermée d\'un geste', async () => {
  const a = await pote(null);
  assert.deepEqual(await a.fait('pages'), { profil: null, pages: [] }, 'rien n\'est public sans l\'avoir voulu');
  assert.deepEqual(await a.fait('publier', { bk: '', on: false, montre: { euros: true } }), { profil: null, pages: [] }, 'fermer ce qui n\'existe pas ne crée rien');
  await a.pari(regle('won', { eventDate: '2026-11-02' }));
  // La première fois : 18 ans, les règles, un pseudo.
  await a.refuse('age_requis', 'publier', { on: true, pseudo: 'Ana', regles: '2026-12-22' });
  await a.refuse('regles_requises', 'publier', { on: true, pseudo: 'Ana', majeur: true });
  await a.refuse('pseudo_invalide', 'publier', Object.assign({ on: true }, REGLES));
  await a.refuse('pseudo_invalide', 'publier', Object.assign({ on: true, pseudo: 'MatchUp' }, REGLES));
  assert.deepEqual((await a.fait('pages')).pages, [], 'un refus n\'ouvre rien');
  const r = await a.fait('publier', Object.assign({ on: true, pseudo: 'Ana', couleur: 3 }, REGLES)), code = codeDe(r);
  assert.match(code, /^[0-9a-f]{12}$/);
  assert.deepEqual(r, { profil: { pseudo: 'Ana', couleur: 3 }, pages: [{ bk: '', code, ouverte: true, fermee: false, montre: { encours: true, book: false, euros: false } }] });
  const d = await lirePage(code);
  assert.deepEqual([d.pseudo, d.couleur, d.n, d.depuis, d.paris.length], ['Ana', 3, 1, '2026-11-02', 1]);
  assert.equal((await lirePage(code.toUpperCase())).pseudo, 'Ana', 'un lien recopié en majuscules');
  assert.equal((await (await pote('Lecteur')).fait('publique', { code })).pseudo, 'Ana', 'avec un compte aussi');
  // Privée : la même réponse qu'un lien inventé.
  await a.fait('publier', { on: false });
  await introuvable(code, 'repassée privée');
  for (const x of ['', 'zzz', 'aaaaaaaaaaaa', null, 12, {}, "' or 1=1 --", '%']) await introuvable(x);
  assert.deepEqual((await B.appeler(null, 'publique', { code, avant: { k: '9', id: '9' } })).message, 'page_introuvable', 'la suite non plus');
  assert.equal(codeDe(await a.fait('publier', { on: true })), code, 'rouverte : le même lien, sans rien redemander');
  await lirePage(code);
  // Un nouveau lien coupe l'ancien.
  const neuf = codeDe(await a.fait('publier', { lien: true }));
  assert.notEqual(neuf, code);
  await introuvable(code, 'ancien lien');
  await lirePage(neuf);
  // Effacée : ni lien, ni réglages, ni pseudo ne restent (il n'est dans aucun groupe).
  const b = await pote('Bob'), g = await groupe('À deux', b);
  await b.fait('publier', { on: true, montre: { book: true } });
  assert.deepEqual(await b.fait('publier', { effacer: true }), { profil: { pseudo: 'Bob', couleur: (await b.fait('etat')).profil.couleur }, pages: [] }, 'dans un groupe : le pseudo sert encore');
  assert.equal((await b.fil(g.id)).groupe.nom, 'À deux');
  const c = await pote('Cam'), cc = codeDe(await c.fait('publier', { on: true }));
  assert.deepEqual(await c.fait('publier', { effacer: true }), { profil: null, pages: [] });
  await introuvable(cc, 'effacée');
  // Changer un réglage n'ouvre pas une page fermée.
  await a.fait('publier', { on: false });
  assert.equal((await a.fait('publier', { montre: { book: true } })).pages[0].ouverte, false);
  await introuvable(neuf);
});

essai('bankroll publique : une page par bankroll, celle d\'une bankroll supprimée n\'existe plus', async () => {
  const a = await pote('Ana');
  await a.refuse('bankroll_introuvable', 'publier', { bk: 'live', on: true });
  const regl = { initialBankroll: 500, unitValue: 10, nomPrincipale: 'Tennis', bankrolls: [{ id: 'live', nom: 'Live', initial: 100 }, { id: 'pub', nom: 'www.gagne-vite.com', initial: 100 }] };
  await B.reglages(a.id, regl);
  await a.pari(regle('won', { stake: 10, sel: { pick: 'Principale' } }));
  await a.pari(regle('lost', { stake: 10, bk: 'live', sel: { pick: 'En direct' } }));
  await a.pari(regle('lost', { stake: 10, bk: 'effacee', sel: { pick: 'Rangée ailleurs' } }));
  const un = codeDe(await a.fait('publier', { on: true })), live = codeDe(await a.fait('publier', { bk: 'live', on: true, montre: { euros: true } }), 'live'), lien = codeDe(await a.fait('publier', { bk: 'pub', on: true }), 'pub');
  const p = await lirePage(un), l = await lirePage(live);
  assert.deepEqual([p.nom, p.n, p.eur, p.paris.map(x => x.sel[0].pick).sort()], ['Tennis', 2, null, ['Principale', 'Rangée ailleurs']], 'une bankroll effacée : ses paris reviennent dans la principale, comme dans l\'outil');
  assert.deepEqual([l.nom, l.n, l.u, l.prog, l.eur.depart, l.paris[0].sel[0].pick], ['Live', 1, -1, -10, 100, 'En direct']);
  assert.equal((await lirePage(lien)).nom, undefined, 'un nom qui fait de la pub n\'est pas repris');
  assert.deepEqual((await a.fait('pages')).pages.map(x => [x.bk, x.montre.euros]), [['', false], ['live', true], ['pub', false]], 'chacune ses réglages');
  await B.reglages(a.id, Object.assign({}, regl, { bankrolls: [] }));
  await introuvable(live, 'sa bankroll n\'existe plus');
  assert.deepEqual((await a.fait('pages')).pages.map(x => x.bk), ['']);
  assert.equal((await lirePage(un)).n, 3);
});

essai('bankroll publique : rien d\'interdit ne sort, un pari caché ne se voit pas mais compte', async () => {
  const a = await pote('Ana');
  await B.reglages(a.id, { initialBankroll: 1234, unitValue: 20, currency: 'EUR', defaultBook: 'Betclic' });
  const mu = { gid: 987654, pa: 'Sinner J.', pb: 'Alcaraz C.', start: Date.now() + 5 * H, elo: 2222, style: 'secret-style' };
  await a.pari({ sel: { ev: ev(3), pick: 'Visible en cours' } });
  await a.pari({ sel: { mu, pick: 'Sinner', sport: 'Tennis' }, sport: 'Tennis' });
  await a.pari({ sel: { pick: 'Cache en cours' }, prive: true });
  await a.pari(regle('won', { stake: 20, sel: { pick: 'Visible terminé', market: 'Va voir www.pronos-vip.com', event: 'PSG - Lille' }, competition: 'https://pub.example' }));
  await a.pari(regle('lost', { stake: 40, sel: { pick: 'Cache terminé' }, prive: true, sport: 'sport-vip.com' }));
  await a.pari({ sel: { pick: 'Sport inventé' }, sport: 'viens sur t.me/vip' });
  const code = codeDe(await a.fait('publier', { on: true }));
  // Sans les heures : « 6.9 », la cote de clôture, se lirait dans « 10:46:06.9 ».
  let d = await lirePage(code), t = JSON.stringify(d).replace(/"\d{4}-\d\d-\d\d[T ][^"]*"/g, '"une heure"');
  assert.ok(t.includes('une heure') && !/\d:\d\d/.test(t), 'toutes les heures sont retirées');
  for (const x of ['Secret-Tipster', 'note-secrete', 'Strategie-secrete', 'intuition', 'forme', '987654', '2222', 'secret-style', 'oa:m', '6.9', a.id, a.id.slice(0, 8), '1234', 'Winamax', 'Betclic', 'EUR', 'Cache', 'pronos-vip', 'pub.example', 'sport-vip', 't.me', '"stake"', '"confidence"']) assert.ok(!t.includes(x), 'la page montre : ' + x);
  assert.deepEqual([d.n, d.caches, d.cours, d.u, d.eur], [2, 1, 4, -1.2, null], 'caché, mais compté');
  assert.deepEqual([d.encours.map(x => x.sel[0].pick).sort(), d.paris.map(x => x.sel[0].pick)], [['Sinner', 'Sport inventé', 'Visible en cours'], ['Visible terminé']]);
  assert.deepEqual([d.paris[0].comp, d.paris[0].sel[0].market, d.paris[0].sel[0].event], [undefined, undefined, 'PSG - Lille']);
  // Les paris en cours gardés pour soi : seulement leur nombre.
  await a.fait('publier', { montre: { encours: false } });
  d = await lirePage(code);
  assert.deepEqual([d.encours, d.cours, d.montre], [[], 4, { encours: false, book: false, euros: false }]);
  assert.ok(!JSON.stringify(d).includes('Visible en cours'));
  // Ce qu'on ouvre, et rien de plus.
  await a.fait('publier', { montre: { book: true, euros: true, notes: true, tipster: true } });
  d = await lirePage(code); t = JSON.stringify(d);
  assert.deepEqual([d.paris[0].book, d.paris[0].eur, d.eur], ['Winamax', { mise: 20, gain: 16, cur: 'EUR' }, { gain: -24, depart: 1234, unite: 20, cur: 'EUR' }]);
  for (const x of ['Secret-Tipster', 'note-secrete', 'Strategie-secrete', 'intuition', a.id, 'Cache']) assert.ok(!t.includes(x), 'la page montre : ' + x);
});

essai('bankroll publique : les mêmes chiffres que l\'outil, dans les trois façons de compter une unité', async () => {
  const MODES = [['mise fixe', { unitValue: 8 }], ['départ', { unitMode: 'depart', unitPct: 1.5, unitValue: 8 }], ['suit la bankroll', { unitMode: 'pct', unitPct: 2 }], ['pas réglée', {}]];
  const st = ['won', 'lost', 'won', 'lost', 'halfwon', 'halflost', 'void', 'cashout', 'pending', 'pending'], sports = ['Football', 'Tennis', 'Basketball', 'MMA'];
  const alea = (() => { let x = 77; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();
  const bk = { id: 'deux', nom: 'Deux', initial: 250 };
  for (const [dit, mode] of MODES) {
    const a = await pote('Ana'), regl = Object.assign({ initialBankroll: 1000, currency: 'EUR', bankrolls: [bk] }, mode), bets = [], mvts = [];
    await B.reglages(a.id, regl);
    for (let i = 0; i < 160; i++) {
      const s = st[Math.floor(alea() * st.length)], cote = +(1.2 + alea() * 4).toFixed(2), fini = Date.now() - Math.floor(alea() * 400 * J), pose = fini - Math.floor(alea() * 3 * J), sport = sports[Math.floor(alea() * 4)];
      const debut = alea() < 0.6 ? fini - 2 * H : 0, sel = { odds: cote, sport, pick: 'Pari ' + i, market: 'Résultat', result: s === 'won' ? 'won' : 'pending' };
      if (debut) sel.ev = { id: 'oa:' + i, start: debut, a: 'A', b: 'B', odds: {} };
      bets.push(await a.pari({ createdAt: iso(pose), betDate: jour(pose), status: s, settledAt: s === 'pending' ? null : iso(fini), eventDate: jour(debut || fini), stake: +(2 + alea() * 40).toFixed(2), totalOdds: cote, sel, sport,
        bankrollBefore: alea() < 0.8 ? +(300 + alea() * 900).toFixed(2) : null, settledOdds: alea() < 0.1 ? +(cote * 0.7).toFixed(2) : null, isFreebet: alea() < 0.12, isLive: alea() < 0.1, bk: alea() < 0.25 ? 'deux' : undefined,
        cashoutAmount: s === 'cashout' ? +(alea() * 60).toFixed(2) : null, cashback: alea() < 0.2 ? +(alea() * 8).toFixed(2) : null, prive: alea() < 0.15, source: alea() < 0.2 ? 'import' : 'manual' }, { cree: iso(pose), maj: iso(Math.max(pose, fini)) }));
    }
    for (const [i, m] of [['depot', 200, ''], ['retrait', 90, ''], ['depot', 60, 'deux'], ['placement', 500, '']].entries()) {
      const x = { v: 2, id: 'mouvement' + i, kind: 'mvt', type: m[0], montant: m[1], date: jour(Date.now()), bk: m[2] || undefined, createdAt: iso(Date.now()) };
      mvts.push(x); await B.ecrire(a.id, x.id, x);
    }
    for (const la of ['', 'deux']) {
      const de = x => (x.bk || '') === la, vue = { settings: Object.assign({}, regl, { initialBankroll: la ? 250 : 1000, departPrincipale: 1000 }), bets: bets.filter(de), mvts: mvts.filter(m => m.type !== 'placement' && de(m)) };
      const montre = { encours: true, book: true, euros: true }, r = await lirePage(codeDe(await a.fait('publier', { bk: la, on: true, montre }), la)), o = JSON.parse(JSON.stringify(BK.Publique.resumer(vue, montre)));
      const ou = dit + (la ? ', deuxième bankroll' : '');
      assert.ok(r.n > 20 && r.paris.length === BK.Publique.PAR_PAGE && r.encours.length > 3 && r.avant > 0 && r.avant < r.n && r.importes > 0 && r.caches > 0, ou + ' : l\'essai a de quoi comparer');
      ['pseudo', 'couleur', 'nom'].forEach(k => delete r[k]);
      const ecarts = [], voir = (x, y, chemin) => {
        if (x == null && y == null) return;
        if (typeof x === 'number' && typeof y === 'number') { if (Math.abs(x - y) > 0.0101) ecarts.push(chemin + ' : ' + x + ' / ' + y); return; }
        if (/\.(le|regle)$/.test(chemin)) { if (Date.parse(x) !== Date.parse(y)) ecarts.push(chemin + ' : ' + x + ' / ' + y); return; }
        if (x && y && typeof x === 'object' && typeof y === 'object') { new Set(Object.keys(x).concat(Object.keys(y))).forEach(k => voir(x[k], y[k], chemin + '.' + k)); return; }
        if (x !== y && !(!x && !y)) ecarts.push(chemin + ' : ' + JSON.stringify(x) + ' / ' + JSON.stringify(y));
      };
      voir(r, o, '');
      assert.deepEqual(ecarts.slice(0, 8), [], ou + ' (base / outil), ' + ecarts.length + ' écarts');
      const G = BK.Stats.global(vue);
      assert.ok(Math.abs(r.courbe[r.courbe.length - 1] - r.u) < 0.011 && r.courbe.length <= 121, ou + ' : la courbe finit sur le total');
      assert.ok(Math.abs(r.eur.gain - G.profit) < 0.011 && Math.abs(r.y - G.yield) < 0.011 && Math.abs(r.prog - G.growth) < 0.011, ou);
      if (G.units != null) assert.ok(Math.abs(r.u - G.units) < 0.011, ou + ' : unités ' + r.u + ' / ' + G.units);
    }
  }
});

essai('bankroll publique : « enregistré avant le match » se lit à l\'heure du serveur', async () => {
  const a = await pote('Ana'), t = Date.now();
  const depart = h => ({ ev: Object.assign(ev(1), { id: 'oa:' + h, start: t + h * H }) });
  // Noté avant : compte. L'appareil dit « hier », le serveur l'a reçu après le début : ne compte pas.
  await a.pari(regle('won', { sel: Object.assign({ pick: 'Avant' }, depart(-2)) }), { cree: iso(t - 5 * H) });
  await a.pari(regle('won', { sel: Object.assign({ pick: 'Antidaté' }, depart(-2)), createdAt: iso(t - 30 * H) }), { cree: iso(t - H) });
  await a.pari(regle('won', { sel: Object.assign({ pick: 'Importé' }, depart(-2)), source: 'import' }), { cree: iso(t - 5 * H) });
  const change = await a.pari({ sel: Object.assign({ pick: 'Changé après' }, depart(-2)) }, { cree: iso(t - 5 * H) });
  await a.modifie(change, regle('won', { totalOdds: 9, selections: [Object.assign({}, change.selections[0], { odds: 9 })] }));
  const d = await lirePage(codeDe(await a.fait('publier', { on: true })));
  assert.deepEqual([d.n, d.avant, d.importes], [4, 1, 1]);
  assert.deepEqual(Object.fromEntries(d.paris.map(x => [x.sel[0].pick, x.quand])), { 'Avant': 'avant', 'Antidaté': undefined, 'Importé': 'avant', 'Changé après': 'modifie' }, 'reçu après le début : ni mention, ni reproche (il a pu être noté sans réseau)');
});

essai('bankroll publique : la suite des paris, sans trou ni doublon', async () => {
  const a = await pote('Ana'), t = Date.now(), attendus = [];
  for (let i = 0; i < 40; i++) {
    const d = await a.pari(regle(i % 2 ? 'won' : 'lost', { settledAt: iso(t - Math.floor(i / 4) * H), prive: i % 10 === 9 }));
    if (i % 10 !== 9) attendus.push(d.id);
  }
  const code = codeDe(await a.fait('publier', { on: true })), vus = (await lirePage(code)).paris;
  for (let tour = 0; tour < 6; tour++) {
    const der = vus[vus.length - 1], l = (await lirePage(code, { avant: { k: der.k, id: der.id } }));
    assert.deepEqual(Object.keys(l), ['paris']);
    vus.push(...l.paris);
    if (l.paris.length < BK.Publique.PAR_PAGE) break;
  }
  assert.equal(new Set(ids(vus)).size, vus.length, 'aucun doublon');
  assert.deepEqual(ids(vus).sort(), attendus.sort());
  assert.ok(vus.every((x, i) => !i || vus[i - 1].k >= x.k), 'du plus récent au plus ancien');
});

essai('bankroll publique : à jour dès qu\'un pari ou un réglage bouge, et rien à refaire sinon', async () => {
  const a = await pote('Ana'), d = await a.pari({ stake: 10 });
  await B.reglages(a.id, { unitValue: 10, initialBankroll: 100 });
  const code = codeDe(await a.fait('publier', { on: true }));
  assert.deepEqual([(await lirePage(code)).n, (await lirePage(code)).cours], [0, 1]);
  await a.modifie(d, regle('won'));
  assert.deepEqual([(await lirePage(code)).n, (await lirePage(code)).u], [1, 0.8]);
  await B.reglages(a.id, { unitValue: 5, initialBankroll: 100 });
  assert.equal((await lirePage(code)).u, 1.6, 'la valeur de l\'unité change');
  // Rien n'a bougé : la page gardée est resservie telle quelle.
  await B.sql("update potes.pages set copie = copie || '{\"n\": 77}' where code = $1", [code]);
  assert.equal((await lirePage(code)).n, 77);
  await a.pari(regle('lost', { stake: 5 }));
  assert.equal((await lirePage(code)).n, 2, 'un pari de plus : recomptée');
  await B.retirer(a.id, [d.id]);
  assert.deepEqual([(await lirePage(code)).n, (await lirePage(code)).u], [1, -1], 'un pari effacé : recomptée');
  await a.fait('profil', { pseudo: 'Anna' });
  assert.equal((await lirePage(code)).pseudo, 'Anna');
});

essai('bankroll publique : signalée sans compte, relue, fermée pour de bon ; exclu ou parti, plus de page', async () => {
  const a = await pote('Signalée'), m = await pote('Modo'), code = codeDe(await a.fait('publier', { on: true })), piles = async () => (await m.fait('moderation')).signalements.filter(x => x.type === 'page' && x.pseudo === 'Signalée');
  await B.sql("select potes.nommer_moderateur($1)", [m.id.slice(0, 8) + '@essai.fr']);
  assert.equal((await B.appeler(null, 'signaler_page', { code: 'aaaaaaaaaaaa', motif: 'x' })).message, 'page_introuvable');
  for (let i = 0; i < 14; i++) assert.deepEqual(await B.appeler(null, 'signaler_page', { code, motif: 'Publicité ou arnaque' }), { ok: true, r: { ok: true } });
  assert.equal((await lirePage(code)).pseudo, 'Signalée', 'en ligne jusqu\'à la décision');
  let l = await piles();
  assert.equal(l.length, 10, 'dix suffisent');
  assert.deepEqual([l[0].motif, l[0].code], ['Publicité ou arnaque', code]);
  await m.fait('moderation', { id: l[0].id, decision: 'laisser' });
  assert.equal((await piles()).length, 0, 'une décision vaut pour toute la pile');
  await B.appeler(null, 'signaler_page', { code, motif: 'Autre' });
  l = await piles();
  await m.fait('moderation', { id: l[0].id, decision: 'fermer' });
  await introuvable(code, 'fermée par la modération');
  assert.deepEqual((await a.fait('pages')).pages.map(x => [x.ouverte, x.fermee]), [[false, true]]);
  await a.refuse('page_fermee', 'publier', { on: true });
  await a.fait('publier', { montre: { book: true }, lien: true });
  await introuvable(codeDe(await a.fait('pages')), 'un nouveau lien ne la rouvre pas');
  await a.fait('publier', { effacer: true });
  await a.refuse('page_fermee', 'publier', { on: true });
  // Exclu : plus de page. Parti : tout s'efface.
  const b = await pote('Bob'), cb = codeDe(await b.fait('publier', { on: true }));
  await B.sql('update potes.profils set exclu_le = now() where user_id = $1', [b.id]);
  await introuvable(cb, 'exclu');
  await b.refuse('exclu', 'publier', { on: true });
  const c = await pote('Cam'), cc = codeDe(await c.fait('publier', { on: true }));
  await c.fait('supprimer');
  await introuvable(cc, 'parti');
  assert.deepEqual(await c.fait('pages'), { profil: null, pages: [] });
});

essai('bankroll publique : relancer le fichier garde les pages ouvertes', async () => {
  const a = await pote('Ana'), code = codeDe(await a.fait('publier', { on: true }));
  assert.ok((await lancer(B.db)).every(x => x.ok === true));
  assert.equal((await lirePage(code)).pseudo, 'Ana');
  assert.equal(codeDe(await a.fait('pages')), code);
});

/* ── Vitesse ─────────────────────────────────────────────────────────────── */
essai('vitesse : la page publique d\'un compte de 5 000 paris', async () => {
  const a = await pote('Ana'), d = pari({ sel: { ev: ev(3), mu: null } });
  await B.reglages(a.id, { unitMode: 'pct', unitPct: 2, initialBankroll: 1000 });
  await B.sql(`insert into public.bankroll_bets (user_id, id, data, created_at, updated_at)
    select $1, 'seul' || lpad(i::text, 6, '0'), $2::jsonb || jsonb_build_object('status', case when i % 90 = 0 then 'pending' when i % 2 = 0 then 'won' else 'lost' end,
      'settledAt', to_char(now() - i * interval '2 hours', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'createdAt', to_char(now() - i * interval '2 hours 5 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'eventDate', to_char(now() - i * interval '2 hours', 'YYYY-MM-DD')), now() - i * interval '2 hours 5 minutes', now() - i * interval '2 hours' from generate_series(1, 5000) i`, [a.id, JSON.stringify(d)]);
  await B.sql('analyze');
  const code = codeDe(await a.fait('publier', { on: true })), temps = [];
  for (const p of [{}, {}, { avant: { k: iso(Date.now() - 900 * H), id: 'seul000450' } }]) { const t = Date.now(); await lirePage(code, p); temps.push(Date.now() - t); }
  console.log('    5 000 paris : première lecture ' + temps[0] + ' ms, les suivantes ' + temps[1] + ' ms, la suite des paris ' + temps[2] + ' ms');
  // Sans compte, l'API de Supabase coupe à 3 s : on veut rester très loin.
  if (process.env.PG_ESSAIS) assert.ok(temps[0] < 1200 && temps[1] < 150 && temps[2] < 400, JSON.stringify(temps));
});
essai('vitesse : un groupe de 30 personnes et 27 000 paris', async () => {
  const a = await pote('Ana'), g = await groupe('Gros', a), gens = [a.id];
  for (let i = 0; i < 29; i++) { const id = crypto.randomUUID(); gens.push(id); await B.compte(id, id + '@gros.fr'); }
  await B.sql("insert into potes.profils (user_id, pseudo, regles) select x, 'g' || left(x::text, 8), '2026-12-22' from unnest($1::uuid[]) x on conflict do nothing", [gens]);
  await B.sql("insert into potes.membres (groupe, user_id, rejoint_le) select $1, x, now() - interval '90 days' from unnest($2::uuid[]) x on conflict do nothing", [g.id, gens]);
  const d = pari({ sel: { ev: ev(3), mu: null } }), nb = process.env.PG_ESSAIS ? 900 : 120;
  await B.sql(`insert into public.bankroll_bets (user_id, id, data, created_at, updated_at)
    select u, 'gros' || lpad(i::text, 6, '0'), $2::jsonb || jsonb_build_object('status', case when i % 9 = 0 then 'pending' when i % 2 = 0 then 'won' else 'lost' end,
      'settledAt', to_char(now() - i * interval '9 hours', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'createdAt', to_char(now() - i * interval '9 hours 5 minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'eventDate', to_char(now() - i * interval '9 hours', 'YYYY-MM-DD')), now() - i * interval '9 hours 5 minutes', now() - i * interval '9 hours'
    from unnest($1::uuid[]) u, generate_series(1, $3::int) i`, [gens, JSON.stringify(d), nb]);
  await B.sql('analyze');
  const temps = {};
  for (const [geste, p] of [['fil', { attente: true }], ['classement', {}], ['membre', { u: gens[3] }], ['etat', {}]]) {
    const t = Date.now(); await a.fait(geste, Object.assign({ groupe: g.id }, p)); temps[geste] = Date.now() - t;
  }
  console.log('    ' + gens.length * nb + ' paris : ' + Object.entries(temps).map(x => x.join(' ') + ' ms').join(', '));
  // L'API de Supabase coupe à 8 s : on veut rester très loin.
  if (process.env.PG_ESSAIS) assert.ok(Object.values(temps).every(x => x < 1500), JSON.stringify(temps));
});

/* ── Lancement ───────────────────────────────────────────────────────────── */
/** Les calculs du site (js/), dans un contexte isolé. */
function site() {
  const f = { console, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { origin: 'https://sika344.github.io', pathname: '/' } };
  f.window = f;
  const ctx = vm.createContext(f);
  for (const x of ['config', 'core', 'sports', 'precis', 'markets', 'settle', 'stats', 'cartes', 'publique']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', x + '.js'), 'utf8'), ctx, { filename: x + '.js' });
  return f.BK;
}
(async () => {
  BK = site();
  B = await base();
  console.log('Base : ' + B.db.nom);
  const filtre = (process.argv[2] || '').toLowerCase();
  let ok = 0; const ko = [];
  for (const e of essais.filter(x => x.nom.toLowerCase().includes(filtre))) {
    const t = Date.now();
    try { await e.fn(); ok++; console.log('✓ ' + e.nom + ' (' + ((Date.now() - t) / 1000).toFixed(1) + ' s)'); }
    catch (err) { ko.push(e.nom); console.log('✗ ' + e.nom + '\n    ' + String(err && err.stack || err).split('\n').slice(0, 14).join('\n    ')); }
  }
  console.log('\n' + ok + ' réussi(s), ' + ko.length + ' échec(s)');
  await B.fermer();
  process.exit(ko.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
