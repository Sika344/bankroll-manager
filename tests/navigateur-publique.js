/* ══════════════════════════════════════════════════════════════════════════
   Essais de la bankroll privée ou publique, dans un vrai navigateur : le
   réglage dans l'outil (js/partage.js), la page que lit celui qui a le lien
   (publique.html), et la vraie base derrière (sql/potes.sql, tests/base.js).

     node tests/navigateur.js publique     (lancés par tests/navigateur.js)
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, seConnecter, ajouterParis, capture, deborde }) => {
  const F = '#bk-modal', VIS = '#v-dash .hero .vis', H = 3600e3, REGLES = '2026-12-26', BASE = { base: true };
  const ABO = () => ({ statut: 'active', fin: sim.dans(20), resilie: false, client: true });
  const iso = ms => new Date(ms).toISOString();
  const jour = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const AFFICHES = [['Football', 'Ligue 1', 'Nice - Lens', 'Nice', 2.4], ['Basketball', 'NBA', 'Boston Celtics - Miami Heat', 'Boston Celtics', 1.6], ['Tennis', 'United Cup', 'Ugo Humbert - Alex de Minaur', 'Ugo Humbert', 2.1]];

  let n = 0;
  /** Un pari comme le site l'enregistre. o : { i (son affiche), j (joué il y a j jours, négatif : à venir), st, mise, plus }. Noté la veille du match. */
  function pari(o) {
    const [sport, comp, event, pick, odds] = AFFICHES[(o.i || 0) % AFFICHES.length], joue = Date.now() - (o.j == null ? -1 : o.j) * 24 * H, cree = Math.min(joue - 24 * H, Date.now() - H), st = o.st || 'pending';
    return Object.assign({ v: 2, id: 'publi' + String(++n).padStart(5, '0'), createdAt: iso(cree), updatedAt: iso(cree), betDate: jour(cree), eventDate: jour(joue), sport, competition: comp, bookmaker: 'Winamax', betType: 'simple',
      selections: [{ sport, comp, event, market: 'Vainqueur', pick, odds, mk: { type: 'winner', side: 'A' }, result: st, mu: null, ev: null, settle: null, review: null }],
      totalOdds: odds, settledOdds: null, stake: o.mise || 20, stakePercent: 2, bankrollBefore: 1000, isLive: false, isFreebet: false, isBoost: false, baseOdds: null, status: st, cashoutAmount: null, closingOdds: null,
      tipster: 'Tuyau secret', confidence: 3, estimatedProb: 61, notes: 'note secrète', journal: { pq: 'analyse', autre: 'raison secrète' }, settledAt: st === 'pending' ? null : iso(joue + 3 * H), autoSettled: false, manualLock: false, source: 'manual' }, o.plus);
  }
  /** Une saison : nb paris réglés, un gagné sur deux, et deux en cours. */
  const saison = nb => Array.from({ length: nb }, (_, k) => pari({ i: k, j: k + 2, st: k % 2 ? 'lost' : 'won' })).concat([pari({ i: 0, j: -1 }), pari({ i: 1, j: -2 })]);
  const compte = (monde, prenom, paris, o) => monde.compte(Object.assign({ email: prenom + '@exemple.fr', abonnement: ABO(), reglages: { currency: 'EUR', unitValue: 20, initialBankroll: 1000 }, paris: paris || [] }, o));
  async function entrer(page, c) {
    await ouvrir(page);
    await seConnecter(page, c.email, c.password);
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte de ' + c.email + ' chargé');
    await onglet(page, 'dash');
  }
  const etiquette = (page, t) => attendre(page, ([s, t]) => { const b = document.querySelector(s); return b && b.innerText.trim() === t; }, [VIS, t], 'étiquette « ' + t + ' »');
  const gestes = monde => monde.requetes.filter(r => /\/rpc\/potes/.test(r.chemin || '')).map(r => r.corps.geste);
  const fermer = async page => { await page.click(F + ' [data-act=mclose]'); await page.locator(F).waitFor({ state: 'hidden', timeout: T }); };
  /** La fenêtre, une fois que la base a répondu. */
  async function reglage(page) { await page.click(VIS); await page.locator(F + ' .vis-2 [data-v="1"]:not([disabled])').waitFor({ timeout: T }); }
  const presse = page => page.$$eval(F + ' .vis-2 button', l => l.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.querySelector('b').textContent));
  /** Un interrupteur : cliqué, et son nouvel état confirmé par la base. */
  async function bascule(page, v, on) {
    await page.click(F + ' [data-act=pg-montre][data-v=' + v + ']');
    await page.locator(F + ' [data-act=pg-montre][data-v=' + v + '][aria-checked=' + on + ']').waitFor({ timeout: T });
  }
  /** La page, chez quelqu'un qui n'a que le lien. */
  async function lire(page, lien) {
    if (page.url() === lien) await page.reload(); else { await page.goto('about:blank'); await page.goto(lien); }
    await page.locator('#page:not([aria-busy])').waitFor({ timeout: T });
    return texte(page, '#page');
  }
  const PRIVEE = 'Cette page n\'est pas visible';

  scenario('publique : privée d\'office ; rendue publique, lue sans compte avec les mêmes chiffres, réglée, repassée en privé, effacée', async ({ page, ctx, monde, appareil }) => {
    const c = compte(monde, 'karim', saison(24));
    await entrer(page, c);
    await etiquette(page, 'Privée');
    assert.deepEqual(gestes(monde), ['pages'], 'demandé une fois à la base');
    await reglage(page);
    assert.deepEqual(await presse(page), ['Privée']);
    await capture(page, '90-publique-privee', F);
    // La première fois : un pseudo, 18 ans, les règles.
    await page.click(F + ' .vis-2 [data-v="1"]');
    const f = F + ' form[data-form=pg-profil]';
    await page.fill(f + ' [name=pseudo]', 'Karim');
    await page.click(f + ' [type=submit]');
    await voir(page, 'Réservé aux 18 ans et plus', f);
    await page.check(f + ' [name=majeur]');
    assert.equal(await page.textContent(f + ' [data-z=msg]'), '', 'le refus s\'efface dès qu\'on corrige');
    await page.click(f + ' [type=submit]');
    await voir(page, 'Accepte les règles', f);
    await page.check(f + ' [name=regles]');
    await page.fill(f + ' [name=pseudo]', 'www.pronos.fr');
    await page.click(f + ' [type=submit]');
    await voir(page, 'Pseudo refusé', f);
    await page.fill(f + ' [name=pseudo]', 'Karim');
    await capture(page, '91-publique-pseudo', F);
    // Un pari tout juste noté est envoyé avant : la page se fait avec ceux du compte.
    await page.evaluate(() => { BK.Store.addBet({ sport: 'Football', eventDate: BK.U.addDays(BK.U.today(), 3), selections: [{ sport: 'Football', event: 'Lyon - Metz', market: 'Vainqueur', pick: 'Lyon', odds: 1.5 }], stake: 10, bookmaker: 'Unibet' }); });
    await page.click(f + ' [type=submit]');
    const lien = await texte(page, F + ' .lienbox span');
    assert.match(lien, /^https:\/\/sika344\.github\.io\/bankroll-manager\/publique\.html#[0-9a-f]{12}$/);
    assert.deepEqual(await presse(page), ['Publique']);
    assert.equal(await page.getAttribute(F + ' a[target=_blank]', 'href'), lien, '« Voir ma page »');
    await capture(page, '92-publique-ouverte', F);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://sika344.github.io' });
    await page.click(F + ' [data-act=pg-copier]');
    await voir(page, 'Lien copié ✓', '#bk-toasts');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), lien);
    await etiquette(page, 'Publique');

    // Quelqu'un qui n'a que le lien : pas de compte, pas d'outil.
    const v = await appareil();
    let vu = await lire(v, lien);
    const g = await page.evaluate(() => { const g = BK.Stats.global(BK.Store.vue('')); return { u: BK.Cartes.un(g.units, true), y: BK.U.pct(g.yield), w: g.nWon, d: g.nDecided, p: BK.U.pct(g.growth), n: g.nPending }; });
    assert.equal(await v.title(), 'Karim · Bankroll Manager');
    for (const t of [g.u, 'sur 24 paris réglés', g.y, g.w + ' gagnés sur ' + g.d, g.p, 'En cours ' + g.n, 'Lyon', 'Nice - Lens']) assert.ok(vu.includes(t.replace(/\s+/g, ' ')), 'manque « ' + t + ' » dans : ' + vu.slice(0, 900));
    assert.ok(!/secr|Winamax|Unibet|€|exemple\.fr/.test(vu), 'rien de privé : ' + vu);
    assert.equal(await v.locator('#page [data-act=suite]').count(), 1);
    await capture(v, '93-publique-page');

    // Ce qu'elle montre : en cours, bookmakers, euros.
    await bascule(page, 'encours', false);
    vu = await lire(v, lien);
    assert.ok(/En cours 3 Karim garde ses paris en cours pour soi/.test(vu) && !vu.includes('Lyon'), 'seulement leur nombre : ' + vu.slice(0, 700));
    await bascule(page, 'book', true);
    await bascule(page, 'euros', true);
    vu = await lire(v, lien);
    assert.ok(/Winamax/.test(vu) && /€/.test(vu) && !/secr/.test(vu), 'bookmakers et euros : ' + vu.slice(0, 700));
    await fermer(page);

    // Un pari caché : compté, pas montré. La case n'existe que quand quelque chose est ouvert.
    await onglet(page, 'hist');
    await page.click('#v-hist [role=tab][data-v=fini]');
    await page.locator('#v-hist [data-act=edit]').first().click();
    await page.locator(F + ' [name=prive]').evaluate(el => { const d = el.closest('details'); if (d) d.open = true; });
    assert.equal(await texte(page, F + ' label:has([name=prive])'), 'Caché aux autres');
    await page.check(F + ' [name=prive]');
    await page.click(F + ' form button[type=submit]');
    await page.locator(F).waitFor({ state: 'hidden', timeout: T });
    await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'pari envoyé');
    vu = await lire(v, lien);
    assert.ok(vu.includes('sur 24 paris réglés'), 'toujours compté');
    assert.ok((await v.textContent('#page')).includes('1 pari caché'), 'et c\'est dit');

    // Changer le lien, puis repasser en privé, puis rouvrir.
    await onglet(page, 'dash');
    await reglage(page);
    await page.click(F + ' [data-act=pg-lien]');
    await attendre(page, l => { const z = document.querySelector('#bk-modal .lienbox span'); return z && z.textContent !== l; }, lien, 'un autre lien');
    const lien2 = await texte(page, F + ' .lienbox span');
    assert.ok((await lire(v, lien)).includes(PRIVEE), 'l\'ancien lien ne montre plus rien');
    assert.ok((await lire(v, lien2)).includes('sur 24 paris réglés'));
    await page.click(F + ' .vis-2 [data-v="0"]');
    await voir(page, 'Ta bankroll est privée ✓', '#bk-toasts');
    await etiquette(page, 'Privée');
    vu = await lire(v, lien2);
    assert.ok(vu.includes(PRIVEE) && !/Karim|pari réglé|paris réglés/.test(vu), 'plus rien de lui : ' + vu);
    await capture(v, '94-publique-fermee');
    await page.click(F + ' .vis-2 [data-v="1"]');
    await page.locator(F + ' .lienbox').waitFor({ timeout: T });
    assert.equal(await texte(page, F + ' .lienbox span'), lien2, 'rouverte : le même lien, sans redemander le pseudo');
    assert.equal(await page.getAttribute(F + ' [data-v=encours]', 'aria-checked'), 'false', 'et les mêmes réglages');

    // Changer de pseudo, puis tout effacer.
    await page.click(F + ' [data-act=pg-pseudo]');
    await page.fill(f + ' [name=pseudo]', 'Karim B');
    assert.equal(await page.locator(f + ' [name=majeur]').count(), 0);
    await page.click(f + ' [type=submit]');
    await voir(page, 'Ton pseudo : Karim B', F);
    assert.ok((await lire(v, lien2)).startsWith('K Karim B') || (await v.title()).startsWith('Karim B'), 'nouveau pseudo sur la page');
    await page.click(F + ' [data-act=pg-effacer]');
    await voir(page, 'Page effacée ✓', '#bk-toasts');
    await etiquette(page, 'Privée');
    assert.ok((await lire(v, lien2)).includes(PRIVEE));
    assert.deepEqual(await sim.geste(c, 'pages', {}), { profil: null, pages: [] }, 'rien ne reste dans la base');
  }, BASE);

  scenario('publique : les gestes rapides comptent tous, dans l\'ordre ; un appui pendant qu\'elle se redessine compte ; un refus remet l\'interrupteur', async ({ page, monde }) => {
    const c = compte(monde, 'karim', saison(8)), sw = v => F + ' [data-act=pg-montre][data-v=' + v + ']', gros = v => F + ' .vis-2 [data-v="' + v + '"]';
    await sim.geste(c, 'publier', { on: true, pseudo: 'Karim', couleur: 1, majeur: true, regles: REGLES });
    await entrer(page, c);
    await etiquette(page, 'Publique');
    await reglage(page);
    await page.locator(F + ' .lienbox').waitFor({ timeout: T });
    const mis = () => page.$$eval(F + ' [data-act=pg-montre]', l => l.filter(b => b.getAttribute('aria-checked') === 'true').map(b => b.dataset.v));
    const envois = () => gestes(monde).filter(g => g === 'publier').length, calme = () => page.locator(F + ' [data-z=pg][aria-busy=false]').waitFor({ timeout: T });
    const base = async () => { const x = (await sim.geste(c, 'pages', {})).pages[0]; return x && [x.ouverte, x.montre.encours, x.montre.book, x.montre.euros]; };
    let lacher;
    const retenir = () => { const p = new Promise(r => { lacher = () => { monde.avantGeste = null; r(); }; }); monde.avantGeste = () => p; };
    // Rien ne répond encore : deux interrupteurs, un avis changé, puis « Privée ». Rien n'est perdu, rien ne se double.
    retenir();
    await page.click(sw('book'));
    await page.click(sw('euros'));
    assert.deepEqual(await mis(), ['encours', 'book', 'euros'], 'ils bougent sous le doigt');
    await page.click(sw('euros'));
    assert.deepEqual(await mis(), ['encours', 'book']);
    await page.click(gros(0));
    await page.click(gros(0));
    assert.deepEqual(await presse(page), ['Publique'], 'jamais « Privée » avant que la base l\'ait dit');
    assert.equal(await page.getAttribute(gros(0), 'aria-busy'), 'true');
    assert.equal(envois(), 1, 'l\'un après l\'autre');
    lacher();
    await voir(page, 'Ta bankroll est privée ✓', '#bk-toasts');
    assert.deepEqual(await presse(page), ['Privée']);
    assert.equal(envois(), 4);
    assert.deepEqual(await base(), [false, true, true, false]);
    await etiquette(page, 'Privée');
    // Rouverte et effacée dans la foulée (la page existe déjà, le bouton aussi) : il ne reste rien.
    retenir();
    await page.click(gros(1));
    await page.click(F + ' [data-act=pg-effacer]');
    lacher();
    await voir(page, 'Page effacée ✓', '#bk-toasts');
    await calme();
    assert.equal(await base(), undefined);
    await etiquette(page, 'Privée');
    // La réponse arrive pendant que le doigt est posé : la fenêtre attend qu'il se lève, l'appui compte.
    await sim.geste(c, 'publier', { on: true, pseudo: 'Karim', couleur: 1, majeur: true, regles: REGLES });
    await page.evaluate(() => BK.Partage.relire());
    await page.locator(F + ' .lienbox').waitFor({ timeout: T });
    retenir();
    await page.click(sw('book'));
    await page.locator(sw('euros')).scrollIntoViewIfNeeded();
    const r = await page.locator(sw('euros')).boundingBox();
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    lacher();
    await attendre(page, () => BK.Partage._etat().pages[0].montre.book === true, null, 'réponse arrivée, doigt posé');
    await page.mouse.up();
    await calme();
    assert.deepEqual([await mis(), await base()], [['encours', 'book', 'euros'], [true, true, true, true]]);
    // Sans réseau : l'interrupteur revient, et c'est dit.
    monde.potesCoupe = true;
    await page.click(sw('euros'));
    await voir(page, 'Pas de connexion', F);
    assert.deepEqual(await mis(), ['encours', 'book', 'euros']);
    monde.potesCoupe = false;
    await page.click(sw('euros'));
    await calme();
    assert.deepEqual([await mis(), await base()], [['encours', 'book'], [true, true, true, false]]);
    assert.ok(!(await texte(page, F)).includes('Pas de connexion'), 'le message part avec le geste suivant');
  }, BASE);

  scenario('publique : « Voir la suite » sans doublon, signaler sans compte, la modération ferme la page et son auteur le voit', async ({ page, monde, appareil }) => {
    const c = compte(monde, 'karim', saison(27)), mod = compte(monde, 'mod', [], { email: 'mod-' + Date.now() + '@exemple.fr' });
    const code = (await sim.geste(c, 'publier', { on: true, pseudo: 'Karim', couleur: 1, majeur: true, regles: REGLES })).pages[0].code, lien = sim.SITE + 'publique.html#' + code;
    await lire(page, lien);
    const liste = () => page.$$eval('#page ul[data-z=paris] > li', l => l.map(x => x.dataset.id));
    assert.equal((await liste()).length, 10);
    await page.click('#page [data-act=suite]');
    await attendre(page, () => document.querySelectorAll('#page ul[data-z=paris] > li').length === 20, null, 'dix de plus');
    await page.click('#page [data-act=suite]');
    await attendre(page, () => document.querySelectorAll('#page ul[data-z=paris] > li').length === 27, null, 'les derniers');
    const l = await liste();
    assert.equal(new Set(l).size, 27, 'aucun doublon');
    assert.deepEqual(l, c.paris && [...c.paris.values()].filter(b => b.status !== 'pending').sort((a, b) => b.settledAt.localeCompare(a.settledAt)).map(b => b.id), 'du plus récent au plus ancien');
    assert.equal(await page.locator('#page [data-act=suite]').count(), 0, 'plus rien après');
    // Signaler.
    await page.click('#page .pub-r summary >> text=Signaler cette page');
    await page.check('#page [name=motif][value=insultes]');
    await page.click('#page .pub-r form [type=submit]');
    await voir(page, 'C\'est envoyé, merci', '#page');
    // La modération la lit, ouvre la page, la ferme.
    const B = await sim.laBase();
    await sim.geste(mod, 'etat', {});
    await B.sql("select potes.nommer_moderateur('" + mod.email + "')");
    const m = await appareil();
    await entrer(m, mod);
    await onglet(m, 'potes');
    await m.click('#v-potes [data-act=pt-mod]');
    const fiche = F + ' .sig:has-text("Karim")';
    await voir(m, 'sa page publique', fiche);
    assert.equal(await m.getAttribute(fiche + ' a', 'href'), 'publique.html#' + code);
    await m.click(fiche + ' [data-v=fermer]');
    await attendre(m, () => !/Karim/.test(document.querySelector('#bk-modal').innerText), null, 'signalement traité');
    assert.ok((await lire(page, lien)).includes(PRIVEE));
    // Son auteur : c'est dit, et ça ne rouvre pas.
    const a = await appareil();
    await entrer(a, c);
    await etiquette(a, 'Privée');
    await a.click(VIS);
    await voir(a, 'a été fermée après un signalement', F);
    assert.equal(await a.locator(F + ' .vis-2 button:not([disabled])').count(), 0);
    await fermer(a);
    await onglet(a, 'set');
    await voir(a, 'Fermée après un signalement', '#bk-pub');
  }, BASE);

  scenario('publique : base pas encore prête, réseau coupé — jamais « Publique » ni « Privée » sans le savoir, l\'aperçu marche quand même', async ({ page, ctx, monde, appareil }) => {
    monde.potes = false;
    const c = compte(monde, 'karim', saison(8));
    await entrer(page, c);
    await etiquette(page, 'Privée');
    await page.click(VIS);
    await voir(page, 'Les pages publiques ouvrent bientôt.', F);
    assert.ok(await page.isDisabled(F + ' .vis-2 [data-v="1"]'), 'rien à toucher tant que ce n\'est pas ouvert');
    await page.click(F + ' [data-act=pg-apercu]');
    await voir(page, 'sur 8 paris réglés', '#bk-feuille');
    assert.equal(await page.locator('#bk-feuille [data-act=suite], #bk-feuille h1').count(), 0);
    // Quand chaque pari est arrivé au serveur, lui seul le sait : l'aperçu le dit au lieu d'annoncer un nombre.
    await voir(page, 'Ici, ta page dira combien de paris étaient sur ton compte avant leur match.', '#bk-feuille');
    assert.equal(await page.locator('#bk-feuille .avant').count(), 0);
    await capture(page, '95-publique-apercu');
    await page.click('#bk-feuille [data-act=fclose]');
    await fermer(page);
    const v = await appareil();
    assert.ok((await lire(v, sim.SITE + 'publique.html#0123456789ab')).includes('Les pages publiques ouvrent bientôt'));
    // Le fichier SQL lancé : la fenêtre le voit en s'ouvrant, sans recharger.
    monde.potes = true;
    await reglage(page);
    await fermer(page);
    // Un autre appareil la rend publique ; celui-ci, sans réseau, ne dit rien de faux.
    await sim.geste(c, 'publier', { on: true, pseudo: 'Karim', couleur: 1, majeur: true, regles: REGLES });
    await page.evaluate(() => localStorage.removeItem('bk_pages_v1'));
    monde.potesCoupe = true;
    await page.reload();
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Partage._etat().essai > 0 && !BK.Partage._etat().lit, null, 'demandé, sans réponse');
    assert.equal(await page.locator(VIS).count(), 0, 'on ne sait pas : rien n\'est affiché');
    monde.potesCoupe = false;
    await page.evaluate(() => { BK.Partage._etat().essai = 0; BK.App.dessiner(); });
    await etiquette(page, 'Publique');
    // La page, chez quelqu'un dont le réseau tombe : un message, un bouton, et elle revient.
    const lien = sim.SITE + 'publique.html#' + (await sim.geste(c, 'pages', {})).pages[0].code;
    monde.potesCoupe = true;
    assert.ok((await lire(v, lien)).includes('Vérifie ta connexion'));
    monde.potesCoupe = false;
    await v.click('#page [data-act=relire]');
    await voir(v, 'sur 8 paris réglés', '#page');
    // Un lien abîmé ne demande rien à la base.
    monde.requetes.length = 0;
    assert.ok((await lire(v, sim.SITE + 'publique.html#karim')).includes(PRIVEE));
    assert.deepEqual(gestes(monde), []);
    // Session finie : ce qu'on savait de ce compte ne reste pas sur l'appareil.
    await page.evaluate(() => BK.Auth.signOut());
    await attendre(page, () => !localStorage.getItem('bk_pages_v1'), null, 'plus rien de gardé');
  }, BASE);

  scenario('publique : exemple et essai gratuit — privée, l\'aperçu sur place, l\'abonnement expliqué, rien demandé à la base', async ({ page, monde }) => {
    await ouvrir(page, '#exemple');
    await etiquette(page, 'Privée');
    await page.click(VIS);
    await voir(page, 'C\'est l\'exemple', F);
    await page.click(F + ' [data-act=pg-apercu]');
    await voir(page, 'sur 54 paris réglés', '#bk-feuille');
    await voir(page, 'enregistrés avant le match', '#bk-feuille');
    await page.click('#bk-feuille [data-act=fclose]');
    await page.click(F + ' .vis-2 [data-v="1"]');
    await voir(page, 'ferme-le pour publier', '#bk-toasts');
    await fermer(page);
    // Mes vrais paris, sur l'appareil.
    await page.evaluate(() => { BK.Store.stopDemo(); BK.Store.saveSettings({ initialBankroll: 200, unitValue: 5, initialized: true }); });
    await ajouterParis(page, 3);
    await onglet(page, 'dash');
    await etiquette(page, 'Privée');
    await page.click(VIS);
    await voir(page, 'Tes paris restent sur cet appareil', F);
    await page.click(F + ' [data-act=subscribe]');
    await page.locator('#bk-modal form[data-form=paywall]').waitFor({ timeout: T });
    assert.deepEqual(gestes(monde), []);
  });

  scenario('publique : plusieurs bankrolls, chacune la sienne ; la vue d\'ensemble et les Réglages disent lesquelles', async ({ page, monde, appareil }) => {
    const paris = saison(6).concat([pari({ i: 2, j: 3, st: 'won', plus: { bk: 'btennis1' } }), pari({ i: 2, j: 4, st: 'lost', plus: { bk: 'btennis1' } })]);
    const c = compte(monde, 'karim', paris, { reglages: { currency: 'EUR', unitValue: 20, initialBankroll: 1000, nomPrincipale: 'Foot', bankrolls: [{ id: 'btennis1', nom: 'Tennis', initial: 200 }] } });
    await sim.geste(c, 'publier', { bk: 'btennis1', on: true, pseudo: 'Karim', couleur: 1, majeur: true, regles: REGLES });
    await entrer(page, c);
    await page.click('#bk-scope [data-bk="*"]');
    await etiquette(page, '1 publique');
    await page.click(VIS);
    await voir(page, 'Qui voit tes bankrolls', F);
    assert.deepEqual((await page.locator(F + ' .ops .op').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()), ['Foot Privée', 'Tennis Publique : visible avec le lien']);
    await page.click(F + ' .op[data-bk=btennis1]');
    await voir(page, 'Qui voit « Tennis »', F);
    const lien = await texte(page, F + ' .lienbox span'), v = await appareil(), vu = await lire(v, lien);
    assert.ok(/Karim Tennis · depuis/.test(vu) && vu.includes('sur 2 paris réglés') && !/Nice|Celtics/.test(vu), 'seulement cette bankroll-là : ' + vu.slice(0, 500));
    assert.ok(!/50 %|Yield [+−]/.test(vu), 'pas de pourcentage sous 5 paris : ' + vu.slice(0, 300));
    await fermer(page);
    await page.click('#bk-scope [data-bk=""]');
    await etiquette(page, 'Privée');
    await page.click('#bk-scope [data-bk=btennis1]');
    await etiquette(page, 'Publique');
    await onglet(page, 'set');
    assert.deepEqual((await page.locator('#bk-pub .op').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()), ['Foot Privée', 'Tennis Publique : visible avec le lien']);
    await capture(page, '96-publique-reglages', '#bk-pub');
  }, BASE);

  scenario('publique : rien ne déborde de 320 px, noms longs et textes piégés compris', async ({ page, monde, appareil }) => {
    const piege = '<img src=x onerror="window.PIEGE=1">Équipe-au-nom-vraiment-interminable-et-sans-espace', long = 'Un tournoi au nom beaucoup trop long pour tenir sur une seule ligne de téléphone';
    const paris = saison(22);
    paris.forEach((b, i) => { if (i % 3) return; Object.assign(b, { competition: long, bookmaker: piege.slice(0, 40), stake: 123456.78, sport: i % 2 ? piege.slice(0, 40) : b.sport }); Object.assign(b.selections[0], { event: piege + ' - ' + long, pick: piege, comp: long }); });
    const c = compte(monde, 'karim', paris, { reglages: { currency: 'EUR', unitValue: 0.5, initialBankroll: 1000 } });
    const code = (await sim.geste(c, 'publier', { on: true, pseudo: 'Karim-au-nom-long-xx', couleur: 1, majeur: true, regles: REGLES, montre: { book: true, euros: true } })).pages[0].code;
    const v = await appareil(), fautes = [];
    await lire(v, sim.SITE + 'publique.html#' + code);
    await v.evaluate(() => document.querySelectorAll('#page details').forEach(d => { d.open = true; }));
    for (const w of MOBILE ? [320, 360, 430] : [700, 900, 1500]) (await deborde(v, w, 800)).forEach(x => fautes.push('page à ' + w + ' : ' + x));
    await entrer(page, c);
    for (const w of MOBILE ? [320, 390] : [700, 1280]) {
      await page.setViewportSize({ width: w, height: 760 });
      await etiquette(page, 'Publique');
      (await deborde(page, w, 760)).forEach(x => fautes.push('accueil à ' + w + ' : ' + x));
      await reglage(page);
      (await deborde(page, w, 760)).forEach(x => fautes.push('fenêtre à ' + w + ' : ' + x));
      await page.evaluate(() => document.querySelector('#bk-modal [data-act=pg-lien]').scrollIntoView());
      await fermer(page);
      await page.evaluate(() => { BK.Partage.onClick({ target: document.querySelector('#v-dash .hero .vis') }); BK.UI.feuille('Aperçu', '<div class="pub-ap">' + BK.Publique.rendu(BK.Publique.resumer(BK.Store.vue(''), { euros: true, book: true }), { apercu: true }) + '</div>'); });
      (await deborde(page, w, 760)).forEach(x => fautes.push('aperçu à ' + w + ' : ' + x));
      await page.click('#bk-feuille [data-act=fclose]');
      await fermer(page);
    }
    assert.deepEqual(fautes, []);
    assert.equal(await v.evaluate(() => window.PIEGE), undefined);
    assert.equal(await page.evaluate(() => window.PIEGE), undefined);
  }, BASE);
};
