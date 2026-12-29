/* ══════════════════════════════════════════════════════════════════════════
   Essais du mode potes dans un vrai navigateur : plusieurs personnes, chacune
   son appareil, et la vraie base derrière (sql/potes.sql, tests/base.js).
   Il est ouvert ici, quoi que dise js/config.js : mis de côté, il doit pouvoir
   revenir tel quel. Les deux derniers scénarios le ferment.

     node tests/navigateur.js potes        (lancés par tests/navigateur.js)
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';

module.exports = ({ scenario: poser, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, sousHist, seConnecter, capture, deborde }) => {
  const V = '#v-potes', F = '#bk-modal', H = 3600e3;
  const REGLES = '2026-12-26';
  const ABO = () => ({ statut: 'active', fin: sim.dans(20), resilie: false, client: true });
  const iso = ms => new Date(ms).toISOString();
  const jour = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

  /** Un scénario, une fois la base démarrée : la première fois, sur une machine chargée, elle prend plusieurs secondes. */
  const scenario = (nom, fn) => poser(nom, fn, { base: true, potes: true });

  /* ── Les paris ─────────────────────────────────────────────────────────── */
  const LIGNES = {
    haaland: { sport: 'Football', comp: 'Premier League', event: 'Newcastle - Man. City', market: 'Buteur', pick: 'Erling Haaland buteur', odds: 1.55, mk: { type: 'p_goal', player: 'Erling Haaland' } },
    dembele: { sport: 'Football', comp: 'Ligue 1', event: 'Paris SG - Lille', market: 'Buteur', pick: 'Ousmane Dembélé buteur', odds: 1.85, mk: { type: 'p_goal', player: 'Ousmane Dembélé' } },
    humbert: { sport: 'Tennis', comp: 'United Cup', event: 'Ugo Humbert - Alex de Minaur', market: 'Total de jeux', pick: 'Plus de 22,5 jeux', odds: 1.8, mk: { type: 'games_ou', ou: 'over', line: 22.5 } },
    nice: { sport: 'Football', comp: 'Ligue 1', event: 'Nice - Lens', market: 'Résultat (90 min)', pick: 'Nice', odds: 2.4, mk: { type: 'res', side: 'A' } },
    celtics: { sport: 'Basketball', comp: 'NBA', event: 'Boston Celtics - Miami Heat', market: 'Vainqueur', pick: 'Boston Celtics', odds: 1.6, mk: { type: 'winner', side: 'A' } }
  };
  let n = 0;
  /** Un pari complet, comme le site l'enregistre. sel : une ligne ou plusieurs ; h : noté il y a h heures ;
   *  dans : joué dans tant d'heures ; st : son résultat, donné il y a regle heures. */
  function pari(sel, o) {
    o = Object.assign({ h: 1, dans: 26, mise: 20, regle: 0.2 }, o);
    const st = o.st || 'pending', fini = st !== 'pending', cree = iso(Date.now() - o.h * H), quand = fini ? iso(Date.now() - o.regle * H) : null;
    const sels = [].concat(sel).map(l => Object.assign({ result: st, mu: null, ev: null, settle: null, review: null }, typeof l === 'string' ? LIGNES[l] : l));
    const cote = +sels.reduce((a, s) => a * s.odds, 1).toFixed(2), sports = [...new Set(sels.map(s => s.sport))];
    return Object.assign({ v: 2, id: 'pote' + String(++n).padStart(5, '0'), createdAt: cree, updatedAt: quand || cree, betDate: jour(Date.parse(cree)), eventDate: jour(Date.now() + o.dans * H),
      sport: sports.length > 1 ? 'Multisport' : sports[0], competition: [...new Set(sels.map(s => s.comp))].join(' + '), bookmaker: 'Winamax', betType: sels.length > 1 ? 'combine' : 'simple',
      selections: sels, totalOdds: cote, settledOdds: null, stake: o.mise, stakePercent: 2, bankrollBefore: 1000, isLive: false, isFreebet: false, isBoost: false, baseOdds: null, status: st,
      cashoutAmount: null, closingOdds: null, tipster: 'Tuyau secret', confidence: 3, estimatedProb: null, notes: 'note secrète', settledAt: quand, autoSettled: false, manualLock: fini, source: 'manual' }, o.plus);
  }
  /** Douze paris réglés ce mois-ci (g gagnés sur nb), même au tout début du mois. */
  function mois(nb, g, mise) {
    const debut = Date.parse(jour(Date.now()).slice(0, 7) + '-01T12:00:00Z');
    return Array.from({ length: nb }, (_, i) => {
      const t = Math.max(debut + i * 60e3, Date.now() - (i + 1) * 5 * H), d = pari('nice', { st: i < g ? 'won' : 'lost', mise });
      return Object.assign(d, { createdAt: iso(t - H), updatedAt: iso(t), settledAt: iso(t), betDate: jour(t), eventDate: jour(t), id: 'mois' + mise + String(i).padStart(4, '0') });
    });
  }

  /* ── Les gens ──────────────────────────────────────────────────────────── */
  const reglages = unite => ({ currency: 'EUR', unitValue: unite, initialBankroll: 1000 });
  function abonne(monde, prenom, paris, o) { return monde.compte(Object.assign({ email: prenom + '@exemple.fr', abonnement: ABO(), reglages: reglages(20), paris: paris || [] }, o)); }
  /** Un groupe prêt : chacun a son pseudo, le premier l'a créé. gens : [[compte, pseudo], …] */
  async function groupe(nom, gens) {
    let id = null, code = null;
    for (const [i, [c, pseudo]] of gens.entries()) {
      if (!c.profilPotes) await sim.geste(c, 'profil', { pseudo, couleur: i, majeur: true, regles: REGLES });
      c.profilPotes = true;
      if (i) { await sim.geste(c, 'rejoindre', { code }); continue; }
      id = (await sim.geste(c, 'creer', { nom })).groupe;
      code = (await sim.geste(c, 'fil', { groupe: id })).groupe.code;
    }
    return { id, code };
  }
  /** Connecté, sur l'onglet Potes. */
  async function entrer(page, c, suite) {
    await ouvrir(page, suite);
    await seConnecter(page, c.email, c.password);
    await attendre(page, cloud => BK.Auth.user && (!cloud || (BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced')), !!(c.abonnement || c.premium), 'compte de ' + c.email + ' chargé');
    await onglet(page, 'potes');
  }
  /** Comme si le temps avait passé : ce qui est à l'écran est relu. */
  async function plusTard(page) {
    await page.evaluate(() => { BK.Potes._etat().at = {}; document.dispatchEvent(new Event('visibilitychange')); });
    await attendre(page, () => { const P = BK.Potes._etat(); return !Object.keys(P.en).length && P.at.etat > 0; }, null, 'relecture du mode potes');
  }
  const carte = (c, id) => V + ' article[data-k="' + c.id + '/' + id + '"]';
  const synchro = page => attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'paris envoyés au compte');
  /** Ce que le mode potes demande à la base. « pages » : l'étiquette « Privée / Publique » de l'accueil (tests/navigateur-publique.js). */
  const gestes = (monde, c) => monde.requetes.filter(r => /\/rpc\/potes/.test(r.chemin || '') && (!c || r.uid === c.id)).map(r => r.corps.geste).filter(g => g !== 'pages');
  const absent = async (page, quoi, dans) => assert.equal(await page.locator(dans || V).getByText(quoi).filter({ visible: true }).count(), 0, 'n\'aurait pas dû s\'afficher : « ' + quoi + ' »');
  const fermer = async page => { await page.click(F + ' [data-act=mclose]'); await page.locator(F).waitFor({ state: 'hidden', timeout: T }); };

  /* ── Scénarios ─────────────────────────────────────────────────────────── */
  scenario('potes : créer un groupe, envoyer le lien, entrer avec un compte gratuit ; réagir, commenter, répondre', async ({ page, ctx, monde, appareil }) => {
    const haaland = pari('haaland', { h: 0.3 }), combi = pari(['nice', 'celtics'], { h: 2, mise: 10 });
    const karim = abonne(monde, 'karim', [haaland, combi, pari('dembele', { st: 'won', h: 90, dans: -80, regle: 78 })]);
    await entrer(page, karim);
    // Son nom : 18 ans et règles demandés, l'un puis l'autre.
    await voir(page, 'Ton nom dans le groupe', V);
    const f = V + ' form[data-form=pt-profil]';
    await page.fill(f + ' [name=pseudo]', 'Karim');
    await page.click(f + ' button[type=submit]');
    await voir(page, 'réservé aux 18 ans', f);
    await page.check(f + ' [name=majeur]');
    await page.click(f + ' button[type=submit]');
    await voir(page, 'Accepte les règles', f);
    assert.equal(await page.inputValue(f + ' [name=pseudo]'), 'Karim', 'la saisie reste');
    await page.check(f + ' [name=regles]');
    assert.equal(await page.textContent(f + ' [data-z=msg]'), '', 'le refus s\'efface dès qu\'on corrige');
    await page.locator(f + ' .couls label').nth(2).click();
    await capture(page, '60-potes-pseudo', f);
    await page.click(f + ' button[type=submit]');
    // Le groupe.
    await page.fill(V + ' form[data-form=pt-creer] [name=nom]', 'L');
    await page.click(V + ' form[data-form=pt-creer] button[type=submit]');
    await voir(page, 'Nom refusé', V);
    await page.fill(V + ' form[data-form=pt-creer] [name=nom]', 'Les Essais');
    await page.click(V + ' form[data-form=pt-creer] button[type=submit]');
    await voir(page, 'Il manque tes potes', V);
    await voir(page, 'Erling Haaland buteur', carte(karim, haaland.id));
    assert.equal(await page.locator(V + ' article').count(), 2, 'les paris en cours, pas ceux réglés avant le groupe');
    await capture(page, '61-potes-groupe-neuf');
    // Le lien.
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: sim.ORIGINE });
    await page.click(V + ' .appel [data-act=pt-inviter]');
    const lien = await texte(page, F + ' .lienbox span');
    assert.match(lien.replace(sim.APP, 'APP'), /^APP#rejoindre-[0-9a-f]{12}$/);
    await page.click(F + ' [data-act=pt-copier]');
    await voir(page, 'Lien copié ✓', '#bk-toasts');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), lien);
    await capture(page, '62-potes-inviter');
    await fermer(page);

    // Lina n'a pas de compte : elle ouvre le lien sur son téléphone.
    const b = await appareil();
    await ouvrir(b, lien.slice(lien.indexOf('#')));
    await voir(b, 'Karim t\'invite dans « Les Essais »', V);
    await capture(b, '63-potes-invitation');
    await b.click(V + ' .invit [data-act=pt-compte]');
    await b.fill(F + ' form[data-form=compte] [name=email]', 'lina@exemple.fr');
    await b.fill(F + ' form[data-form=compte] [name=password]', 'secret12');
    await b.click(F + ' form[data-form=compte] button[type=submit]');
    await voir(b, 'Ton nom dans le groupe', V);
    await voir(b, 'Karim t\'invite dans « Les Essais »', V);
    assert.equal(await texte(b, f + ' button[type=submit]'), 'Rejoindre le groupe');
    // Même pseudo que Karim : dit sur l'invitation, et on le change là.
    await b.fill(f + ' [name=pseudo]', 'karim');
    await b.check(f + ' [name=majeur]');
    await b.check(f + ' [name=regles]');
    await b.click(f + ' button[type=submit]');
    await voir(b, 'Quelqu\'un a déjà ce pseudo dans le groupe', V);
    await b.click(V + ' .invit [data-act=pt-profil]');
    await b.fill(F + ' form[data-form=pt-profil] [name=pseudo]', 'Lina');
    await b.click(F + ' form[data-form=pt-profil] button[type=submit]');
    await voir(b, 'Bienvenue dans « Les Essais » ✓', '#bk-toasts');
    const lina = monde.trouver('lina@exemple.fr');
    await voir(b, 'Tes potes ne voient pas encore tes paris.', V);
    await voir(b, 'Erling Haaland buteur', carte(karim, haaland.id));
    assert.equal(await b.evaluate(() => location.hash), '#potes', 'l\'invitation ne reste pas dans l\'adresse');
    assert.match(await texte(b, carte(karim, combi.id)), /Combiné · 2 lignes/);
    // Rien de ce qui est à Karim seul ne sort.
    const recu = await sim.geste(lina, 'fil', { groupe: await b.evaluate(() => BK.Potes._etat().g), attente: true });
    assert.doesNotMatch(JSON.stringify(recu), /secret|Winamax|"stake"|"eur"/i);
    await capture(b, '64-potes-fil-gratuit');

    // Une réaction (un geste), une autre par la palette, un commentaire.
    const K = carte(karim, haaland.id);
    await b.click(K + ' .pt-a [data-s=feu]');
    await b.locator(K + ' .pt-a [data-s=feu][aria-pressed=true]').waitFor({ timeout: T });
    await b.click(K + ' [data-act=pt-plus]');
    await b.click(K + ' .pal [data-s=oeil]');
    await b.locator(K + ' .pt-a [data-s=oeil][aria-pressed=true]').waitFor({ timeout: T });
    await b.click(K + ' .pt-a [data-s=oeil]');
    await b.locator(K + ' .pt-a [data-s=oeil]').waitFor({ state: 'detached', timeout: T });
    await b.click(K + ' .pt-a [data-act=pt-com]');
    await voir(b, 'Pas encore de commentaire', F);
    await b.fill(F + ' form[data-form=pt-com] input', 'va voir https://pronos.example.com');
    await b.press(F + ' form[data-form=pt-com] input', 'Enter');
    await voir(b, 'Pas de lien ni d\'adresse de site', '#bk-toasts');
    assert.equal(await b.inputValue(F + ' form[data-form=pt-com] input'), 'va voir https://pronos.example.com', 'le texte refusé reste, pour le corriger');
    await b.fill(F + ' form[data-form=pt-com] input', 'Il marque toujours à Newcastle');
    await b.press(F + ' form[data-form=pt-com] input', 'Enter');
    await voir(b, 'Il marque toujours à Newcastle', F + ' .co.toi');
    assert.equal(await b.inputValue(F + ' form[data-form=pt-com] input'), '');
    await fermer(b);
    await voir(b, 'Il marque toujours à Newcastle', K + ' .der');

    // Karim rouvre le site : « 1 » sur l'onglet, puis la réponse en tête du fil.
    await page.goto('about:blank');
    await ouvrir(page);
    await attendre(page, () => { const z = document.getElementById('bk-potes-n'); return !z.hidden && /1\sréponse pour toi/.test(z.textContent); }, null, 'une réponse signalée sur l\'onglet');
    await capture(page, '65-potes-pastille');
    await onglet(page, 'potes');
    await voir(page, 'On te répond', V);
    await voir(page, 'Lina sur « Erling Haaland buteur »', V + ' .pm');
    await attendre(page, () => document.getElementById('bk-potes-n').hidden, null, 'lu : plus rien sur l\'onglet');
    await absent(page, 'Il manque tes potes');
    assert.equal(await page.locator(K + ' .pt-a [data-s=feu]').getAttribute('aria-pressed'), 'false');
    await page.click(V + ' .pm [data-act=pt-com]');
    await voir(page, 'Il marque toujours à Newcastle', F + ' .co');
    await page.fill(F + ' form[data-form=pt-com] input', 'On y croit');
    await page.click(F + ' form[data-form=pt-com] button[type=submit]');
    await voir(page, 'On y croit', F + ' .co.toi');
    // Lina a la fenêtre ouverte : la réponse arrive toute seule, sans toucher à ce qu'elle écrit.
    await b.click(K + ' .pt-a [data-act=pt-com]');
    await voir(b, 'On y croit', F + ' .co');
    await b.fill(F + ' form[data-form=pt-com] input', 'je commence à écr');
    await page.fill(F + ' form[data-form=pt-com] input', 'Deux buts même');
    await page.press(F + ' form[data-form=pt-com] input', 'Enter');
    await voir(page, 'Deux buts même', F + ' .co.toi');
    await plusTard(b);
    await voir(b, 'Deux buts même', F + ' .co');
    assert.equal(await b.inputValue(F + ' form[data-form=pt-com] input'), 'je commence à écr');
    await capture(b, '66-potes-commentaires');
    // Elle retire le sien ; il reste ceux de Karim.
    await b.click(F + ' .co.toi [data-act=pt-com-menu]');
    await b.click(F + ' .co.toi [data-act=pt-com-del]');
    await b.locator(F + ' .co.toi').waitFor({ state: 'detached', timeout: T });
    assert.equal(await b.locator(F + ' .co').count(), 2);
    assert.equal((await (await sim.laBase()).sql('select count(*)::int as n from potes.commentaires where user_id = $1', [lina.id]))[0].n, 0, 'effacé pour de bon dans la base');
  });

  scenario('potes : « Je l\'ai aussi » pose le pari dans ma bankroll ; le résultat donné par un pote règle le mien d\'un geste', async ({ page, monde, appareil }) => {
    const haaland = pari('haaland', { h: 0.5 }), dembele = pari('dembele', { h: 3, dans: 1 }), combi = pari(['nice', 'celtics'], { h: 4, mise: 10 });
    const mien = pari('dembele', { h: 5, dans: 1, mise: 40, plus: { id: 'lina-dembele' } });
    const karim = abonne(monde, 'karim', [haaland, dembele, combi]), lina = abonne(monde, 'lina', [mien]);
    const g = await groupe('Les Essais', [[karim, 'Karim'], [lina, 'Lina']]);
    await entrer(page, lina);
    const K = id => carte(karim, id);
    // Le même pari noté chacun de son côté est reconnu, même sans programme.
    await voir(page, 'Dans tes paris', K(dembele.id));
    assert.match(await texte(page, K(dembele.id)), /tu l'as aussi/);
    // Haaland : repris, avec sa mise à elle et une meilleure cote.
    await page.click(K(haaland.id) + ' [data-act=pt-aussi]');
    await voir(page, 'Même pari que Karim', F);
    assert.equal(await page.inputValue(F + ' [name=stake]'), '20', 'une unité proposée');
    await capture(page, '67-potes-je-lai-aussi', F + ' .bk-mbox', true);
    await page.fill(F + ' [name=stake]', '30');
    await page.locator(F + ' [data-f=odds]').first().fill('1,60');
    await page.click(F + ' form button[type=submit]');
    await voir(page, 'Ajouté à tes paris ✓ Tes potes le voient.', '#bk-toasts');
    await synchro(page);
    const repris = await page.evaluate(() => { const b = BK.Store.state.bets.find(x => x.copie); return { id: b.id, copie: b.copie, mise: b.stake, cote: b.totalOdds, titre: BK.UI.title(b), notes: b.notes, tipster: b.tipster, st: b.status }; });
    assert.deepEqual({ copie: repris.copie, mise: repris.mise, cote: repris.cote, titre: repris.titre, notes: repris.notes, st: repris.st },
      { copie: karim.id + '/' + haaland.id, mise: 30, cote: 1.6, titre: 'Erling Haaland buteur', notes: '', st: 'pending' });
    assert.equal(lina.paris.get(repris.id).copie, repris.copie, 'gardé dans son compte');
    await voir(page, 'Dans tes paris', K(haaland.id));
    await plusTard(page);
    assert.equal(await page.locator(V + ' article').getByText('Erling Haaland buteur').count(), 1, 'un seul pari dans le fil, pas deux');
    // Combiné : les deux lignes, la cote du ticket.
    await page.click(K(combi.id) + ' [data-act=pt-aussi]');
    await voir(page, 'Même pari que Karim', F);
    assert.equal(await page.locator(F + ' .leg').count(), 2);
    await page.fill(F + ' [name=stake]', '5');
    await page.click(F + ' form button[type=submit]');
    await voir(page, 'Dans tes paris', K(combi.id));
    assert.equal(await page.evaluate(() => BK.Store.state.bets.filter(b => b.copie && b.selections.length === 2 && Math.abs(b.totalOdds - 3.84) < 0.001).length), 1);
    await synchro(page);

    // Chez Karim : Lina l'a aussi. Il règle ses deux paris.
    const a = await appareil();
    await entrer(a, karim);
    await voir(a, 'Lina l\'a aussi', K(haaland.id));
    await onglet(a, 'hist');
    await a.evaluate(ids => ids.forEach((id, i) => {
      const b = BK.Store.state.bets.find(x => x.id === id), res = i ? 'lost' : 'won';
      BK.Store.updateBet(id, { selections: b.selections.map(s => Object.assign({}, s, { result: res })), status: res, settledAt: new Date().toISOString() }, { manual: true });
    }), [haaland.id, dembele.id]);
    await synchro(a);
    // Chez Lina : deux réponses toutes prêtes.
    await plusTard(page);
    await voir(page, 'Karim a déjà répondu pour toi', V);
    assert.equal(await page.locator(V + ' .regle').count(), 2);
    const R = V + ' .regle:has-text("Haaland")';
    assert.match(await texte(page, R), /Erling Haaland buteur : gagné \(Newcastle - Man\. City\).*Valider, \+18,00 €/);
    await capture(page, '68-potes-reponse');
    await page.click(R + ' [data-act=pt-regler]');
    await voir(page, '1 pari réglé ✓', '#bk-toasts');
    await page.locator(R).waitFor({ state: 'detached', timeout: T });
    await synchro(page);
    const fini = lina.paris.get(repris.id);
    assert.deepEqual([fini.status, fini.selections[0].result, fini.selections[0].settle.by], ['won', 'won', 'pote']);
    assert.equal(await page.evaluate(() => +BK.Stats.global(BK.Store.state).profit.toFixed(2)), 18);
    // L'autre : elle ne veut pas, on ne lui repropose plus.
    await page.click(V + ' .regle [data-act=pt-ecarter]');
    await page.locator(V + ' .regle').waitFor({ state: 'detached', timeout: T });
    await page.reload();
    await attendre(page, () => BK.Auth && BK.Auth.user && BK.Store.sync.status === 'synced', null, 'page rechargée');
    await voir(page, 'Toi aussi', K(haaland.id));
    await plusTard(page);
    assert.equal(await page.locator(V + ' .regle').count(), 0);
    assert.equal(await page.evaluate(() => BK.Store.state.bets.find(b => b.id === 'lina-dembele').status), 'pending', 'son pari attend toujours');
    assert.match(await texte(page, K(haaland.id)), /réglé .*\+0,55 u.*Gagné/);
    assert.ok(g.id);
  });

  scenario('potes : un pari écrit à la main, relié et réglé tout seul après le match — « Match ajouté après le début », jamais « Modifié »', async ({ page, monde, appareil }) => {
    const match = (o, x) => pari(Object.assign({ sport: 'Football', comp: 'Ligue 1', market: 'Résultat (90 min)', pick: 'Lens', odds: 1.7, event: 'Lens - Nantes', mk: { type: 'res', side: 'A' } }, o), Object.assign({ h: 30, dans: -20 }, x));
    const seul = match(), change = match({ event: 'RC Lens - FC Nantes' }, { mise: 10 });
    const karim = abonne(monde, 'karim', [seul, change]), lina = abonne(monde, 'lina');
    const g = await groupe('Les Lève-tard', [[lina, 'Lina'], [karim, 'Karim']]);
    await (await sim.laBase()).sql("update potes.membres set rejoint_le = now() - interval '3 days' where groupe = '" + g.id + "'");     // un groupe d'avant ces paris
    // Karim ouvre le site le lendemain : le match est trouvé, les deux paris se règlent.
    await entrer(page, karim);
    await voir(page, '2 paris réglés automatiquement ✓', '#bk-toasts');
    await synchro(page);
    assert.deepEqual([seul, change].map(b => { const x = karim.paris.get(b.id); return [x.status, x.autoSettled, x.selections[0].ev.id]; }), [['won', true, 'oa:l1-rcl-fcn'], ['won', true, 'oa:l1-rcl-fcn']]);
    // Puis il change la mise de l'un, le match joué.
    await page.evaluate(id => BK.Store.updateBet(id, { stake: 100 }), change.id);
    await synchro(page);
    const chez = await appareil();
    await entrer(chez, lina);
    for (const p of [page, chez]) {
      await plusTard(p);
      await voir(p, 'Match ajouté après le début', carte(karim, seul.id));
      await absent(p, 'Modifié après le début', carte(karim, seul.id));
      await absent(p, 'Avant match', carte(karim, seul.id));
      await voir(p, 'Modifié après le début', carte(karim, change.id));
    }
    for (const w of [320, 390, 1280]) assert.deepEqual(await deborde(page, w, 800), [], 'fil à ' + w);
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(page, '79-potes-match-ajoute', carte(karim, seul.id));
  });

  scenario('potes : classement et profils, les mêmes chiffres que chez soi ; ce qu\'on montre, ce qu\'on cache', async ({ page, monde, appareil }) => {
    const visible = pari('haaland', { h: 0.5 }), autre = pari('humbert', { h: 1 });
    const karim = abonne(monde, 'karim', mois(12, 7, 20).concat(visible, autre)), lina = abonne(monde, 'lina', mois(4, 3, 10), { reglages: reglages(10) });
    await groupe('Les Essais', [[karim, 'Karim'], [lina, 'Lina']]);
    await entrer(page, lina);
    const a = await appareil();
    await entrer(a, karim);
    const chez = await a.evaluate(() => { const g = BK.Stats.global(BK.Store.state); return { y: BK.U.pct(g.yield), n: g.settled }; });
    // Classement : Karim (12 paris), Lina pas encore (4).
    await page.click(V + ' [data-act=pt-vue][data-v=rang]');
    const rang = u => V + ' .rg-l[data-u="' + u.id + '"]';
    await page.locator(rang(karim)).waitFor({ timeout: T });
    assert.equal(await texte(page, rang(karim)), '1 K Karim 7 gagnés sur 12 ' + chez.y.replace(/\s/g, ' '), 'le yield de son propre tableau de bord');
    assert.equal(await texte(page, rang(lina)), '– L Toi 3 gagnés sur 4 —');
    await capture(page, '69-potes-classement');
    await page.click(V + ' [data-act=pt-mois][data-v=avant]');
    await voir(page, 'aucun pari réglé', V);
    await page.click(V + ' [data-act=pt-mois][data-v=""]');
    // Son profil : mêmes chiffres, ses sports, ses derniers paris.
    await page.click(rang(karim));
    await voir(page, 'Derniers paris', V);
    const kpis = (await texte(page, V + ' .kpis')).toLowerCase();
    assert.ok(kpis.includes(chez.y.replace(/\s/g, ' ').toLowerCase()) && kpis.includes('12 paris réglés') && kpis.includes('58 %'), kpis);
    assert.equal(await page.locator(V + ' .courbe').count(), 1);
    await voir(page, 'Karim garde pour soi ses montants en euros.', V);
    await capture(page, '70-potes-profil');
    await page.click(V + ' [data-act=pt-retour]');
    await voir(page, 'au yield', V);

    // Karim règle ce que ses potes voient.
    const bascule = async (sel, on) => {
      await a.click(F + ' ' + sel);
      await a.locator(F + ' ' + sel + '[aria-checked=' + on + ']').waitFor({ timeout: T });
    };
    await onglet(a, 'set');
    await voir(a, 'Tu y es Karim', '#v-set');
    await a.click('#v-set [data-act=pt-part]');
    await voir(a, '1 u = 20 €, ta valeur d\'une unité', F);
    await capture(a, '71-potes-partage', F + ' .bk-mbox', true);
    await bascule('[data-act=pt-montre][data-v=stats]', false);
    await bascule('[data-act=pt-montre][data-v=euros]', true);
    await bascule('[data-act=pt-montre][data-v=book]', true);
    await bascule('[data-act=pt-montre][data-v=unites]', false);
    await fermer(a);
    await plusTard(page);
    await voir(page, 'Karim ne partage pas ses résultats.', V);
    assert.equal(await page.locator(rang(karim)).count(), 0);
    await page.click(V + ' [data-act=pt-vue][data-v=fil]');
    await voir(page, '20 €', carte(karim, visible.id));
    const vu = await texte(page, carte(karim, visible.id));
    assert.ok(/Winamax/.test(vu) && !/@1,55|1 u/.test(vu), 'bookmaker et euros montrés, cote et unités cachées : ' + vu);
    // Un pari caché depuis le fil, un autre par le formulaire ; ils comptent toujours chez lui.
    await onglet(a, 'potes');
    await a.click(carte(karim, visible.id) + ' [data-act=pt-cacher]');
    await a.locator(carte(karim, visible.id)).waitFor({ state: 'detached', timeout: T });
    await synchro(a);
    await onglet(a, 'hist');
    await sousHist(a, 'cours');
    await a.locator('#v-hist .cache').first().waitFor({ timeout: T });
    await a.click('#v-hist [data-act=edit][data-id="' + autre.id + '"]');
    await a.locator(F + ' [name=prive]').evaluate(el => { const d = el.closest('details'); if (d) d.open = true; });
    await a.check(F + ' [name=prive]');
    await a.click(F + ' form button[type=submit]');
    await a.locator(F).waitFor({ state: 'hidden', timeout: T });
    await synchro(a);
    assert.equal(await a.locator('#v-hist .cache').count(), 2);
    await plusTard(page);
    await voir(page, 'Rien dans le fil pour l\'instant', V);
    // Partage coupé avec ce groupe : plus rien de lui, et c'est dit sur son profil.
    await onglet(a, 'potes');
    await a.click(V + ' [data-act=pt-groupe]');
    await a.click(F + ' [data-act=pt-part]');
    await bascule('[data-act=pt-avec]', false);
    await fermer(a);
    await plusTard(page);
    await page.click(V + ' .gens [data-u="' + karim.id + '"]');
    await voir(page, 'Karim ne partage pas ses paris avec ce groupe.', V);
    // Pas de case « Caché aux autres » pour qui ne partage rien.
    await onglet(a, 'add');
    await a.click('#v-add .modes [data-mode=manual]');
    assert.equal(await a.locator('#v-add [name=prive]').count(), 0);
  });

  scenario('potes : signaler, bloquer, retirer, modérer, quitter, tout effacer', async ({ page, monde, appareil }) => {
    const haaland = pari('haaland', { h: 0.5 }), humbert = pari('humbert', { h: 1 });
    const karim = abonne(monde, 'karim', [haaland]), lina = abonne(monde, 'lina', [humbert]), sami = monde.compte({ email: 'sami@exemple.fr' });
    const g = await groupe('Les Essais', [[karim, 'Karim'], [lina, 'Lina'], [sami, 'Sami']]);
    const K = carte(karim, haaland.id);
    await sim.geste(sami, 'commenter', { groupe: g.id, u: karim.id, id: haaland.id, t: 'gros nul va' });
    await sim.geste(sami, 'commenter', { groupe: g.id, u: lina.id, id: humbert.id, t: 'encore perdu' });
    // Lina signale : plus rien pour elle, toujours là pour les autres.
    const b = await appareil();
    await entrer(b, lina);
    await b.click(K + ' .der');
    await b.click(F + ' .co [data-act=pt-com-menu]');
    await b.click(F + ' .co [data-act=pt-com-sig]');
    await voir(b, 'Insultes, menaces', F);
    await b.click(F + ' form[data-form=pt-sig] button[type=submit]');
    await voir(b, 'Merci, c\'est envoyé.', '#bk-toasts');
    await voir(b, 'Pas encore de commentaire', F);
    await fermer(b);
    await b.locator(K + ' .der').waitFor({ state: 'detached', timeout: T });
    // Karim est aussi à la modération : le signalement l'attend dans l'onglet.
    await (await sim.laBase()).sql("select potes.nommer_moderateur('karim@exemple.fr')");
    await entrer(page, karim);
    await voir(page, 'gros nul va', K);
    await voir(page, '1 signalement à traiter.', V);
    await page.click(V + ' [data-act=pt-mod]');
    await voir(page, 'Sami dans « Les Essais »', F);
    await voir(page, 'gros nul va', F + ' blockquote');
    await capture(page, '72-potes-moderation', F + ' .bk-mbox', true);
    await page.click(F + ' [data-act=pt-dec][data-v=supprimer]');
    await voir(page, 'Tout est traité ✓', '#bk-toasts');
    await absent(page, 'à traiter');
    await plusTard(page);
    await page.locator(K + ' .der').waitFor({ state: 'detached', timeout: T });
    // Bloquer Sami : ses commentaires s'en vont, et lui ne voit plus rien d'elle. Puis débloquer.
    await voir(b, 'encore perdu', carte(lina, humbert.id));
    await b.click(V + ' .gens [data-u="' + sami.id + '"]');
    await b.click(V + ' [data-act=pt-souci]');
    await b.click(F + ' [data-act=pt-bloquer]');
    await voir(b, 'Bloqué : vous ne vous voyez plus.', '#bk-toasts');
    await b.locator(carte(lina, humbert.id) + ' .der').waitFor({ state: 'detached', timeout: T });
    assert.equal(await b.locator(V + ' .gens [data-u="' + sami.id + '"]').count(), 0);
    assert.equal((await sim.geste(sami, 'fil', { groupe: g.id })).fil.some(c => c.u === lina.id), false);
    await b.click(V + ' [data-act=pt-groupe]');
    await b.click(F + ' [data-act=pt-bloquer][data-u="' + sami.id + '"]');
    await b.locator(V + ' .gens [data-u="' + sami.id + '"]').waitFor({ timeout: T });
    // Karim retire Sami, qui l'apprend en revenant ; l'ancien lien ne marche plus.
    const s = await appareil();
    await entrer(s, sami);
    await voir(s, 'Erling Haaland buteur', K);
    await page.click(V + ' [data-act=pt-groupe]');
    await page.click(F + ' [data-act=pt-retirer][data-u="' + sami.id + '"]');
    await page.locator(F + ' [data-act=pt-retirer][data-u="' + sami.id + '"]').waitFor({ state: 'detached', timeout: T });
    await fermer(page);
    assert.match(await texte(page, V + ' .ph'), /2 potes/);
    await s.evaluate(() => { BK.Potes._etat().at = {}; document.dispatchEvent(new Event('visibilitychange')); });
    await voir(s, 'tu n\'en fais plus partie', '#bk-toasts');
    await voir(s, 'Crée ton groupe', V);
    await s.fill(V + ' form[data-form=pt-rejoindre] [name=lien]', sim.SITE + '#rejoindre-' + g.code);
    await s.click(V + ' form[data-form=pt-rejoindre] button[type=submit]');
    await voir(s, 'Ce lien ne marche plus', V + ' form[data-form=pt-rejoindre]');
    // Lina quitte le groupe ; Karim le supprime, puis efface tout.
    await b.click(V + ' [data-act=pt-groupe]');
    await b.click(F + ' [data-act=pt-quitter]');
    await voir(b, 'Tu as quitté le groupe.', '#bk-toasts');
    await voir(b, 'Crée ton groupe', V);
    await onglet(page, 'set');
    await page.click('#v-set [data-act=pt-part]');
    await page.click(F + ' [data-act=pt-profil]');
    await page.click(F + ' [data-act=pt-suppr]');
    await voir(page, 'C\'est effacé.', '#bk-toasts');
    await onglet(page, 'potes');
    await voir(page, 'Ton nom dans le groupe', V);
    const B = await sim.laBase();
    assert.deepEqual((await B.sql('select (select count(*)::int from potes.profils where user_id = $1) as p, (select count(*)::int from potes.groupes where id = $2) as g', [karim.id, g.id]))[0], { p: 0, g: 0 });
    assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 1, 'ses paris ne bougent pas');
    // Rien du groupe ne reste sur l'appareil (Karim est à la modération : seul le nombre de signalements est gardé).
    const garde = await page.evaluate(() => JSON.parse(localStorage.getItem('bk_potes_v1') || '{}')), e = garde.etat || { groupes: [], profil: null };
    assert.deepEqual([e.profil, e.groupes, garde.fil || null], [null, [], null]);
  });

  scenario('potes : un geste fait pendant une relecture n\'est jamais effacé par elle', async ({ page, monde }) => {
    const karim = abonne(monde, 'karim', [pari('haaland', { h: 0.5 })]), nice = pari('nice', { h: 1 }), lina = abonne(monde, 'lina', [nice]);
    const g = await groupe('Les Essais', [[karim, 'Karim'], [lina, 'Lina']]), C = carte(lina, nice.id);
    await entrer(page, karim);
    await page.locator(C).waitFor({ timeout: T });
    /** La prochaine réponse à « geste » est prête (elle date de maintenant) mais n'arrive qu'à lacher(). */
    const retenir = geste => {
      let lacher, prete;
      const attente = new Promise(r => { lacher = r; }), la = new Promise(r => { prete = r; });
      monde.apresGeste = async nom => { if (nom !== geste) return; monde.apresGeste = null; prete(); await attente; };
      return { la, lacher };
    };
    const relire = () => page.evaluate(() => { BK.Potes._etat().at = {}; document.dispatchEvent(new Event('visibilitychange')); });
    const calme = () => attendre(page, () => { const P = BK.Potes._etat(); return !Object.keys(P.en).length && !(P.fen && P.fen.lit); }, null, 'lectures finies');
    // Une réaction pendant que le fil se relit.
    let r = retenir('fil');
    await relire();
    await r.la;
    await page.click(C + ' .pt-a [data-s=feu]');
    await attendre(page, () => BK.Potes._etat().tour >= 2, null, 'réaction enregistrée');
    const avant = gestes(monde, karim).filter(x => x === 'fil').length;
    r.lacher();
    await calme();
    assert.equal(await page.locator(C + ' .pt-a [data-s=feu][aria-pressed=true]').count(), 1, 'la réaction reste');
    assert.equal(gestes(monde, karim).filter(x => x === 'fil').length, avant + 1, 'la réponse en retard est ignorée, le fil relu une fois');
    // Un commentaire pendant que la discussion se relit.
    await page.click(C + ' .pt-a [data-act=pt-com]');
    await voir(page, 'Pas encore de commentaire', F);
    await calme();
    r = retenir('commentaires');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await r.la;
    await page.fill(F + ' form[data-form=pt-com] input', 'je te suis');
    await page.press(F + ' form[data-form=pt-com] input', 'Enter');
    await voir(page, 'je te suis', F + ' .co.toi');
    r.lacher();
    await calme();
    assert.equal(await page.locator(F + ' .co.toi').count(), 1, 'le commentaire reste');
    await fermer(page);
    // Quitter le groupe pendant que l'état se relit : on n'y est plus, même si l'ancienne réponse arrive après.
    r = retenir('etat');
    await page.evaluate(() => { BK.Potes._etat().at.etat = 1; document.dispatchEvent(new Event('visibilitychange')); });
    await r.la;
    await page.click(V + ' [data-act=pt-groupe]');
    await page.click(F + ' [data-act=pt-quitter]');
    await voir(page, 'Tu as quitté le groupe.', '#bk-toasts');
    r.lacher();
    await calme();
    await voir(page, 'Crée ton groupe', V);
    assert.equal(await page.evaluate(() => BK.Potes._etat().etat.groupes.length), 0);
    assert.ok(g.id);
  });

  scenario('potes : accès coupé par la modération, puis rétabli', async ({ page, monde }) => {
    const sami = abonne(monde, 'sami', [pari('nice')]);
    const g = await groupe('Les Essais', [[sami, 'Sami']]);
    const B = await sim.laBase();
    await entrer(page, sami);
    await voir(page, 'Nice', V);
    await B.sql('update potes.profils set exclu_le = now() where user_id = $1', [sami.id]);
    await page.evaluate(() => { BK.Potes._etat().at = {}; document.dispatchEvent(new Event('visibilitychange')); });
    await voir(page, 'Ton accès au mode potes est coupé', V);
    await onglet(page, 'dash');
    await voir(page, 'Nice', '#v-dash');
    await B.sql('update potes.profils set exclu_le = null where user_id = $1', [sami.id]);
    await page.reload();
    await attendre(page, () => BK.Auth && BK.Auth.user, null, 'page rechargée');
    await onglet(page, 'potes');
    await voir(page, 'Les Essais', V + ' .ph');
    assert.ok(g.id);
  });

  scenario('potes : deux groupes, renommer, changer le lien, fermer les entrées, revenir par le lien', async ({ page, monde, appareil }) => {
    const karim = abonne(monde, 'karim', [pari('haaland', { h: 0.5 })]), lina = abonne(monde, 'lina', [pari('humbert', { h: 1 })]), ines = abonne(monde, 'ines', [pari('celtics', { h: 1 })]);
    const g = await groupe('Les Essais', [[karim, 'Karim'], [lina, 'Lina']]), autre = await groupe('Bureau', [[ines, 'Inès'], [karim, 'Karim']]);
    const celtics = [...ines.paris.keys()][0];
    await sim.geste(ines, 'commenter', { groupe: autre.id, u: ines.id, id: celtics, t: 'qui me suit ?' });
    await entrer(page, karim);
    await voir(page, 'Plus de 22,5 jeux', V);
    await absent(page, 'Boston Celtics');
    // L'autre groupe : du nouveau est signalé, un geste et on y est.
    assert.equal(await page.locator(V + ' .scope.gr [data-g="' + autre.id + '"] .neuf').count(), 1);
    await page.click(V + ' .scope.gr [data-g="' + autre.id + '"]');
    await voir(page, 'Boston Celtics', V + ' article');
    await absent(page, 'Plus de 22,5 jeux');
    await capture(page, '73-potes-deux-groupes');
    // Pas à lui : ni renommer, ni retirer, ni changer le lien.
    await page.click(V + ' [data-act=pt-groupe]');
    await voir(page, 'a créé le groupe', F);
    assert.equal(await page.locator(F + ' form[data-form=pt-nom], ' + F + ' [data-act=pt-retirer], ' + F + ' [data-act=pt-lien], ' + F + ' [data-act=pt-dissoudre]').count(), 0);
    await fermer(page);
    // Le sien : renommé, lien changé.
    await page.click(V + ' .scope.gr [data-g="' + g.id + '"]');
    await page.click(V + ' [data-act=pt-groupe]');
    await page.fill(F + ' form[data-form=pt-nom] [name=nom]', 'Les Frérots');
    await capture(page, '74-potes-reglages-groupe', F + ' .bk-mbox', true);
    await page.click(F + ' form[data-form=pt-nom] button[type=submit]');
    await voir(page, 'Les Frérots', V + ' .ph');
    await page.click(V + ' [data-act=pt-groupe]');
    await page.click(F + ' [data-act=pt-lien]');
    await page.locator(F + ' .lienbox').waitFor({ timeout: T });
    const neuf = (await texte(page, F + ' .lienbox span')).split('#rejoindre-')[1];
    assert.notEqual(neuf, g.code);
    await fermer(page);
    // L'ancien lien : dit clairement. Le nouveau : Inès entre d'un geste (elle a déjà un pseudo).
    const i = await appareil();
    await entrer(i, ines, '#rejoindre-' + g.code);
    await voir(i, 'Ce lien ne marche plus', V + ' .invit');
    await i.click(V + ' .invit [data-act=pt-invit-non]');
    await i.locator(V + ' .invit').waitFor({ state: 'detached', timeout: T });
    await i.evaluate(c => { location.hash = '#rejoindre-' + c; }, neuf);
    await voir(i, 'Karim t\'invite dans « Les Frérots »', V + ' .invit');
    await i.click(V + ' .invit [data-act=pt-entrer]');
    await voir(i, 'Bienvenue dans « Les Frérots » ✓', '#bk-toasts');
    await voir(i, 'Erling Haaland buteur', V);
    // Déjà dedans : le lien ouvre le groupe, sans rien demander.
    await i.click(V + ' .scope.gr [data-g="' + autre.id + '"]');
    await voir(i, 'Bureau', V + ' .ph');
    await i.evaluate(c => { location.hash = '#rejoindre-' + c; }, neuf);
    await voir(i, 'Les Frérots', V + ' .ph');
    assert.equal(await i.locator(V + ' .invit').count(), 0);
    // Entrées fermées : Karim peut les rouvrir depuis « Inviter ».
    await page.click(V + ' [data-act=pt-groupe]');
    await page.click(F + ' [data-act=pt-ouvert]');
    await page.locator(F + ' [data-act=pt-ouvert][aria-checked=false]').waitFor({ timeout: T });
    await fermer(page);
    await page.click(V + ' .gens [data-act=pt-inviter]');
    await voir(page, 'Les entrées sont fermées', F);
    await page.click(F + ' [data-act=pt-ouvert]');
    await page.locator(F + ' .lienbox').waitFor({ timeout: T });
    assert.equal((await texte(page, F + ' .lienbox span')).split('#rejoindre-')[1], neuf, 'rouvrir garde le lien');
  });

  scenario('potes : réseau coupé, pause choisie, compte changé sur le même appareil', async ({ page, monde }) => {
    const haaland = pari('haaland', { h: 0.5 }), K0 = [haaland];
    const karim = abonne(monde, 'karim', K0), lina = abonne(monde, 'lina', [pari('humbert', { h: 1 })]), z = abonne(monde, 'zoe', [pari('celtics')]);
    const g = await groupe('Les Essais', [[karim, 'Karim'], [lina, 'Lina']]);
    await entrer(page, karim);
    await voir(page, 'Plus de 22,5 jeux', V);
    // Réseau coupé : le fil reste à l'écran, et c'est dit ; un commentaire non envoyé n'est pas perdu.
    monde.horsLigne = true;
    await page.evaluate(() => { BK.Potes._etat().at = {}; document.dispatchEvent(new Event('visibilitychange')); });
    await voir(page, 'Pas de connexion', V + ' .hors');
    await voir(page, 'Plus de 22,5 jeux', V);
    await page.click(carte(karim, haaland.id) + ' [data-act=pt-com]');
    await voir(page, 'Pas de connexion', F);
    await page.fill(F + ' form[data-form=pt-com] input', 'écrit sans réseau');
    await page.press(F + ' form[data-form=pt-com] input', 'Enter');
    await voir(page, 'Pas de connexion', '#bk-toasts');
    assert.equal(await page.inputValue(F + ' form[data-form=pt-com] input'), 'écrit sans réseau');
    monde.horsLigne = false;
    await page.press(F + ' form[data-form=pt-com] input', 'Enter');
    await voir(page, 'écrit sans réseau', F + ' .co.toi');
    await fermer(page);
    await page.click(V + ' [data-act=pt-relire]');
    await page.locator(V + ' .hors').waitFor({ state: 'detached', timeout: T });
    // Rouvert sans que la base réponde : le dernier fil connu.
    monde.avantGeste = async () => { await new Promise(r => setTimeout(r, 1500)); };
    await page.reload();
    await voir(page, 'écrit sans réseau', carte(karim, haaland.id));
    monde.avantGeste = null;
    await attendre(page, () => !Object.keys(BK.Potes._etat().en).length && BK.Potes._etat().at['fil:' + BK.Potes._etat().g], null, 'fil relu');
    // Pause : le fil se tait aussi, rien n'est lu.
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte chargé');
    await onglet(page, 'set');
    await page.click('#v-set .pauserow [data-act=pause][data-j="1"]');
    await page.click(F + ' [data-act=pause-ok]');
    await attendre(page, () => !!BK.Store.pause(), null, 'pause commencée');
    const avant = gestes(monde).length;
    await onglet(page, 'potes');
    await voir(page, 'Tu es en pause', V);
    await absent(page, 'Haaland');
    await page.evaluate(() => { BK.Potes._etat().at = {}; document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal(gestes(monde).length, avant, 'aucune lecture pendant la pause');
    await capture(page, '75-potes-pause');
    // Déconnexion : plus rien de Karim ni de ses potes sur l'appareil ; Lina y voit SON groupe à elle.
    await onglet(page, 'set');
    await page.click('#bk-abo [data-act=logout]');
    await attendre(page, () => !BK.Auth.user && BK.Store.mode === 'device', null, 'déconnexion');
    assert.equal(await page.evaluate(() => Object.keys(localStorage).map(k => localStorage.getItem(k)).join(' ').includes('écrit sans réseau')), false);
    await onglet(page, 'potes');
    await voir(page, 'Un exemple', V);
    await entrer(page, z);
    await voir(page, 'Ton nom dans le groupe', V);
    await absent(page, 'Les Essais');
    assert.ok(g.id);
  });

  scenario('potes : visiteur — l\'exemple répond sur place, rien d\'autre que « c\'est ouvert ? » n\'est demandé à la base', async ({ page, monde }) => {
    await ouvrir(page, '#potes');
    await voir(page, 'Suis la bankroll de tes potes', V);
    await voir(page, 'Les Frérots', V + ' .ph');
    const C = id => V + ' article[data-k="' + id + '"]';
    const cles = await page.$$eval(V + ' article', l => l.map(x => x.dataset.k));
    assert.equal(cles.length, 4);
    // Réaction, commentaire, « Je l'ai aussi », réponse d'un pote : tout bouge à l'écran.
    const dHaaland = cles.find(k => k.startsWith('lucas/'));
    const avant = await texte(page, C(dHaaland) + ' [data-s=feu]');
    await page.click(C(dHaaland) + ' [data-s=feu]');
    await page.locator(C(dHaaland) + ' .pt-a [data-s=feu][aria-pressed=true]').waitFor({ timeout: T });
    assert.equal(await texte(page, C(dHaaland) + ' [data-s=feu]'), avant.replace('2', '3'));
    await page.click(C(dHaaland) + ' [data-act=pt-aussi]');
    await voir(page, 'Dans tes paris', C(dHaaland));
    await page.click(V + ' .regle [data-act=pt-regler]');
    await page.locator(V + ' .regle').waitFor({ state: 'detached', timeout: T });
    await page.click(C(dHaaland) + ' .pt-a [data-act=pt-com]');
    await page.fill(F + ' form[data-form=pt-com] input', 'bien vu');
    await page.press(F + ' form[data-form=pt-com] input', 'Enter');
    await voir(page, 'bien vu', F + ' .co.toi');
    await page.click(F + ' .co.toi [data-act=pt-com-menu]');
    await page.click(F + ' .co.toi [data-act=pt-com-del]');
    await page.locator(F + ' .co.toi').waitFor({ state: 'detached', timeout: T });
    await fermer(page);
    // Classement, mois d'avant, profil de chacun, retour.
    await page.click(V + ' [data-act=pt-vue][data-v=rang]');
    assert.equal(await page.locator(V + ' .rg-l').count(), 5);
    await page.click(V + ' [data-act=pt-mois][data-v=avant]');
    await page.click(V + ' [data-act=pt-mois][data-v=""]');
    for (const u of ['toi', 'lucas', 'ines', 'karim', 'sami']) {
      await page.click(V + ' .rg-l[data-u=' + u + ']');
      await voir(page, 'Retour', V);
      assert.equal(await page.locator(V + ' .pf').count(), 1, u);
      await page.click(V + ' [data-act=pt-retour]');
    }
    // Ce qui demande un compte le dit, en clair.
    await page.click(V + ' .gens [data-act=pt-inviter]');
    await voir(page, 'Ton compte gratuit', F);
    await page.click(F + ' [data-act=pt-login]');
    await voir(page, 'Crée-le', F);
    await fermer(page);
    // Rien n'est enregistré, rien n'est parti.
    assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 0);
    assert.deepEqual(gestes(monde), ['ouvert'], 'une seule question, et rien de ce qu\'il touche dans l\'exemple');
    await page.reload();
    await voir(page, 'Les Frérots', V + ' .ph');
    assert.equal(await texte(page, C(dHaaland) + ' [data-s=feu]'), avant);
    // Dans l'exemple du site aussi, l'onglet montre ce groupe-là.
    await onglet(page, 'dash');
    await page.click('#v-dash [data-act=demo]');
    await onglet(page, 'potes');
    await voir(page, 'Les Frérots', V + ' .ph');
  });

  scenario('potes : base pas encore prête — « ouvre bientôt » et l\'exemple, jamais une erreur ; sans groupe, rien n\'est lu', async ({ page, monde }) => {
    monde.potes = false;
    const karim = abonne(monde, 'karim', [pari('haaland')]);
    // Un visiteur : pas de compte à créer pour quelque chose qui n'est pas ouvert.
    await ouvrir(page);
    assert.deepEqual(gestes(monde), []);
    await onglet(page, 'potes');
    await voir(page, 'Ça ouvre bientôt.', V);
    await voir(page, 'Les Frérots', V + ' .ph');
    assert.equal(await page.locator(V + ' [data-act=pt-compte], ' + V + ' [data-act=pt-login]').count(), 0);
    assert.deepEqual(gestes(monde), ['ouvert']);
    await onglet(page, 'dash');
    await onglet(page, 'potes');
    assert.deepEqual(gestes(monde), ['ouvert'], 'pas redemandé à chaque clic');
    // Le fichier SQL lancé : ça s'ouvre en revenant, sans recharger la page.
    const revenir = () => page.evaluate(() => { BK.Potes._porte().at = 0; document.dispatchEvent(new Event('visibilitychange')); });
    monde.potes = true;
    await revenir();
    await voir(page, 'Créer mon groupe', V);
    await absent(page, 'Ça ouvre bientôt.');
    await onglet(page, 'dash');
    await onglet(page, 'potes');
    assert.deepEqual(gestes(monde), ['ouvert', 'ouvert'], 'ouvert : plus rien à demander');
    // Un compte, la base pas prête.
    monde.potes = false;
    monde.requetes.length = 0;
    await onglet(page, 'dash');
    await page.reload();
    await attendre(page, () => BK.Auth && BK.Auth.ready, null, 'page rechargée');
    await seConnecter(page, karim.email, karim.password);
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte chargé');
    for (const v of ['hist', 'ana', 'set', 'add', 'dash']) await onglet(page, v);
    assert.deepEqual(gestes(monde), [], 'le mode potes ne lit rien tant qu\'on ne l\'ouvre pas');
    assert.equal(await page.locator('#v-set [data-act=pt-part]').count(), 0);
    await attendre(page, () => BK.Partage._etat().bientot, null, 'la réponse de la base à l\'étiquette « Privée »');
    await onglet(page, 'potes');
    await voir(page, 'Ça ouvre bientôt.', V);
    await voir(page, 'Les Frérots', V + ' .ph');
    assert.equal(await page.locator('#bk-toasts .err, #bk-toasts [class*=err]').count(), 0);
    assert.equal(await page.locator(V + ' [data-act=pt-compte]').count(), 0, 'pas de bouton qui ne mène à rien');
    await page.click(V + ' .gens [data-act=pt-inviter]');
    await voir(page, 'Le mode potes ouvre bientôt', '#bk-toasts');
    await capture(page, '76-potes-bientot');
    assert.deepEqual(gestes(monde), [], 'l\'accueil l\'a déjà appris : pas redemandé');
    // Le fichier SQL lancé : le compte entre, là aussi sans recharger.
    monde.potes = true;
    await revenir();
    await voir(page, 'Ton nom dans le groupe', V);
    assert.deepEqual(gestes(monde), ['ouvert', 'etat']);
  });

  scenario('potes : rien ne déborde de 320 px, noms longs et textes piégés compris', async ({ page, monde }) => {
    const piege = '<img src=x onerror="window.__piege=1"><b>gras</b>';
    const long = 'Union Sportive Montagnarde de Saint-Julien-en-Genevois - Association Sportive Internationale de Villefranche-sur-Saône';
    const lignes = ['haaland', 'dembele', 'humbert', 'nice', 'celtics', { sport: 'Football', comp: 'Ligue des champions féminine, phase de groupes', event: long, market: 'Handicap asiatique 1re mi-temps', pick: 'Association Sportive Internationale de Villefranche-sur-Saône +1,25', odds: 1.87, mk: { type: 'other' } }];
    const p1 = pari(lignes, { h: 0.2, mise: 12.5 }), p2 = pari({ sport: 'Football', comp: piege, event: piege + ' - ' + long, market: piege, pick: piege, odds: 1234.56, mk: { type: 'other' } }, { h: 0.4, mise: 98765.43, plus: { bookmaker: 'Parions Sport En Ligne (FDJ)' } });
    const p3 = pari('haaland', { h: 30, dans: -3, st: 'lost', mise: 3333.33 });
    const lucas = abonne(monde, 'lucas', [p1, p2].concat(mois(14, 3, 33))), moi = abonne(monde, 'moi', [p3, pari('nice', { h: 2 })].concat(mois(11, 9, 20)));
    const g = await groupe('Les Grands Frérots du Dimanche', [[moi, 'Jean-Baptiste Emmanu'], [lucas, 'Maximilien-Alexandre']]);
    await groupe('Collègues de la compta (étage)', [[lucas, ''], [moi, '']]);
    await sim.geste(lucas, 'profil', { montre: { euros: true, book: true } });
    await (await sim.laBase()).ecrire(lucas.id, p3.id + 'l', Object.assign({}, p3, { id: p3.id + 'l', settledAt: iso(Date.now()), createdAt: iso(Date.now() - H), updatedAt: iso(Date.now()) }));
    for (const s of ['feu', 'bravo', 'rire', 'dur', 'oeil']) await sim.geste(moi, 'reagir', { groupe: g.id, u: lucas.id, id: p1.id, s, on: true });
    await sim.geste(lucas, 'commenter', { groupe: g.id, u: lucas.id, id: p1.id, t: 'Anticonstitutionnellement'.repeat(9) });
    await sim.geste(moi, 'commenter', { groupe: g.id, u: lucas.id, id: p1.id, t: piege });
    await sim.geste(lucas, 'signaler', { groupe: g.id, u: moi.id, motif: 'autre', t: 'x'.repeat(200) });
    await (await sim.laBase()).sql("select potes.nommer_moderateur('moi@exemple.fr')");
    const base = page.viewportSize(), releves = new Map();
    const verifier = async quoi => {
      for (const w of [...new Set([base.width, 760, 360, 320])]) {
        for (const d of await deborde(page, w, base.height)) {
          const k = w + ' px : ' + d;
          releves.set(k, (releves.get(k) || []).concat(quoi));
        }
      }
      await page.setViewportSize(base);
    };
    await ouvrir(page, '#potes');
    await verifier('visiteur');
    await page.click(V + ' [data-act=pt-vue][data-v=rang]');
    await verifier('visiteur, classement');
    await page.click(V + ' .rg-l[data-u=ines]');
    await verifier('visiteur, profil');
    await page.click(V + ' [data-act=pt-retour]');
    await page.click(V + ' .invit [data-act=pt-compte]');
    await verifier('compte gratuit');
    await fermer(page);
    await entrer(page, moi);
    await page.locator(carte(lucas, p1.id)).waitFor({ timeout: T });
    await page.click(carte(lucas, p1.id) + ' [data-act=pt-plus]');
    await verifier('fil');
    await capture(page, '77-potes-noms-longs');
    await page.click(carte(lucas, p1.id) + ' .pt-a [data-act=pt-com]');
    await page.click(F + ' .co [data-act=pt-com-menu]');
    await verifier('commentaires');
    await page.click(F + ' .co [data-act=pt-com-sig]');
    await verifier('signaler');
    await fermer(page);
    await page.click(carte(lucas, p1.id) + ' [data-act=pt-aussi]');
    await verifier('je l\'ai aussi');
    await fermer(page);
    for (const [act, quoi] of [['pt-groupe', 'réglages du groupe'], ['pt-inviter', 'inviter'], ['pt-mod', 'modération']]) {
      await page.click(V + ' [data-act=' + act + ']');
      await page.locator(F + ' [data-z=mbody] > *').first().waitFor({ timeout: T });
      await verifier(quoi);
      await fermer(page);
    }
    await page.click(V + ' [data-act=pt-vue][data-v=rang]');
    await page.locator(V + ' .rg-l').first().waitFor({ timeout: T });
    await verifier('classement');
    for (const u of [moi, lucas]) {
      await page.click(V + ' .rg-l[data-u="' + u.id + '"]');
      await voir(page, 'Derniers paris', V);
      await verifier('profil');
      if (u === moi) { await page.click(V + ' [data-act=pt-part]'); await verifier('mon partage'); await page.click(F + ' [data-act=pt-profil]'); await verifier('mon profil'); await fermer(page); }
      else { await page.click(V + ' [data-act=pt-souci]'); await verifier('un souci'); await fermer(page); }
      await page.click(V + ' [data-act=pt-retour]');
    }
    await onglet(page, 'set');
    await verifier('réglages');
    await page.evaluate(() => { BK.Potes._etat().etat.groupes = []; BK.Potes._etat().g = null; });
    await onglet(page, 'potes');
    await verifier('créer ou rejoindre');
    // Rien de ce qu'écrit un pote ne devient du code.
    assert.equal(await page.evaluate(() => window.__piege), undefined);
    assert.equal(await page.locator(V + ' img, ' + F + ' img').count(), 0);
    if (releves.size) throw new Error(releves.size + ' débordement(s) :\n' + [...releves].map(([k, ou]) => '  · ' + k + '\n      (' + [...new Set(ou)].join(' ; ') + ')').join('\n'));
  });

  /* ── Mis de côté (BK.CONF.MODE_POTES à false) ──────────────────────────── */
  const FERME = { base: true, potes: false };
  const onglets = page => page.$$eval('.bk-tabs [role=tab]', l => l.filter(b => b.offsetWidth).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map(b => b.dataset.view));
  const point = page => page.locator('.bk-tabs [data-view=set] .tab-n').count();

  poser('mode potes mis de côté : plus d\'onglet, un ancien lien mène à l\'accueil et le dit, rien n\'est demandé pour les groupes ni effacé', async ({ page, monde }) => {
    const lucas = abonne(monde, 'lucas', [pari('haaland')]), moi = abonne(monde, 'karim', [pari('dembele', { h: 3 }), pari('nice', { st: 'won' })]);
    const g = await groupe('Les Frérots', [[lucas, 'Lucas'], [moi, 'Karim']]);
    // Une invitation, un ancien lien vers l'onglet : l'accueil, et on le dit.
    for (const lien of ['#rejoindre-' + g.code, '#potes']) {
      await page.goto('about:blank');
      await ouvrir(page, lien);
      await voir(page, 'Les groupes de potes sont fermés pour l\'instant.', '#bk-toasts');
      assert.equal(await page.evaluate(() => location.hash), '#dash');
      assert.ok(await page.locator('#v-dash').isVisible());
      assert.equal(await page.evaluate(() => localStorage.getItem('bk_invit_v1')), null, 'l\'invitation n\'est pas gardée pour rien');
    }
    await page.evaluate(() => { location.hash = 'potes'; });
    await attendre(page, () => location.hash === '#dash', null, 'l\'ancien lien, page déjà ouverte');
    // Les cinq onglets d'avant, « + » au milieu au téléphone ; pas de Réglages en haut.
    assert.deepEqual(await onglets(page), MOBILE ? ['dash', 'hist', 'add', 'ana', 'set'] : ['dash', 'hist', 'ana', 'set', 'add']);
    assert.equal(await page.locator('#v-potes, #bk-reglages').count(), 0);
    // Membre d'un groupe : la copie du fil gardée sur l'appareil s'en va, rien ne parle plus de potes.
    await page.evaluate(id => localStorage.setItem('bk_potes_v1', JSON.stringify({ uid: id, etat: { profil: { pseudo: 'Karim' }, groupes: [{ id: 'x', nom: 'Les Frérots' }] }, g: 'x', fil: null })), moi.id);
    monde.requetes.length = 0;
    await seConnecter(page, moi.email, moi.password);
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte chargé');
    assert.equal(await page.evaluate(() => localStorage.getItem('bk_potes_v1')), null);
    for (const v of ['dash', 'hist', 'add', 'ana', 'set']) {
      await onglet(page, v);
      await page.locator('#v-' + v + ' > *').first().waitFor({ timeout: T });
      assert.ok(!/potes?\b/i.test(await page.evaluate(() => [...document.body.children].filter(x => x.id !== 'bk-toasts').map(x => x.innerText).join(' '))), v + ' : plus un mot sur les potes');
      assert.deepEqual(await deborde(page), [], v);
      if (v === 'dash') await capture(page, '78-sans-potes-accueil');
    }
    await capture(page, '79-sans-potes-reglages');
    assert.equal(await page.locator('#bk-mod').count(), 0, 'les signalements : seulement pour la modération');
    assert.equal(await point(page), 0);
    // Privée veut dire privée ; rendre publique marche toujours.
    await onglet(page, 'dash');
    await page.click('#v-dash .hero .vis');
    await page.locator(F + ' .vis-2 [data-v="1"]:not([disabled])').waitFor({ timeout: T });
    assert.match(await texte(page, F + ' .vis-2'), /^Privée Toi seul Publique Avec le lien$/);
    await fermer(page);
    const demandes = () => monde.requetes.filter(r => /\/rpc\/potes/.test(r.chemin || '')).map(r => r.corps.geste).sort();
    assert.deepEqual([...new Set(demandes())], ['etat', 'pages'], 'la page publique ; et, dans Réglages, « es-tu de la modération ? »');
    // La réponse est gardée : la question ne se repose pas à la visite suivante.
    monde.requetes.length = 0;
    await page.reload();
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte relu');
    await onglet(page, 'set');
    await page.locator('#bk-pub').waitFor({ timeout: T });
    await page.waitForTimeout(300);
    assert.deepEqual([...new Set(demandes())], ['pages'], 'une fois par compte et par appareil');
    // Rouvert, tout serait là : le groupe, ses membres, leurs paris.
    const e = await sim.geste(moi, 'etat', {});
    assert.deepEqual([e.profil.pseudo, e.groupes.map(x => [x.nom, x.n, x.partage])], ['Karim', [['Les Frérots', 2, true]]]);
    assert.ok((await sim.geste(moi, 'fil', { groupe: g.id })).fil.some(x => x.u === lucas.id));
  }, FERME);

  poser('mode potes mis de côté : la modération trouve ses signalements dans Réglages, avec un point dès l\'arrivée', async ({ page, monde }) => {
    const c = abonne(monde, 'karim', [pari('nice', { st: 'won' })]), mod = monde.compte({ email: 'mod-' + Date.now() + '@exemple.fr' });
    const code = (await sim.geste(c, 'publier', { on: true, pseudo: 'Karim', couleur: 1, majeur: true, regles: REGLES })).pages[0].code;
    await sim.geste(mod, 'etat', {});
    const B = await sim.laBase();
    await B.sql("select potes.nommer_moderateur('" + mod.email + "')");
    await B.sql('update potes.signalements set traite_le = now() where traite_le is null');       // ceux des essais d'avant
    await ouvrir(page);
    await seConnecter(page, mod.email, mod.password);
    await attendre(page, () => !!BK.Auth.user, null, 'connexion');
    await onglet(page, 'set');
    await voir(page, 'Aucun signalement à traiter.', '#bk-mod');
    assert.equal(await point(page), 0);
    // Une page signalée entre deux visites : le point le dit, sans ouvrir Réglages.
    const vu = await B.appeler(null, 'signaler_page', { code, motif: 'insultes' });
    assert.ok(vu.ok, JSON.stringify(vu));
    await page.goto('about:blank');
    await ouvrir(page, '#dash');
    await page.locator('.bk-tabs [data-view=set] .tab-n').waitFor({ timeout: T });
    await onglet(page, 'set');
    await voir(page, '1 signalement à traiter.', '#bk-mod');
    assert.deepEqual(await deborde(page), []);
    await capture(page, '80-moderation', '#bk-mod');
    await page.click('#bk-mod [data-act=pt-mod]');
    await voir(page, 'sa page publique', F + ' .sig');
    await page.click(F + ' .sig [data-v=laisser]');
    await page.locator(F).waitFor({ state: 'hidden', timeout: T });
    await voir(page, 'Aucun signalement à traiter.', '#bk-mod');
    assert.equal(await point(page), 0);
    // Déconnexion : rien de la modération ne reste sur l'appareil.
    await page.evaluate(() => BK.Auth.signOut());
    await attendre(page, () => !BK.Auth.user && !document.getElementById('bk-mod') && !localStorage.getItem('bk_potes_v1'), null, 'carte partie avec la session');
  }, FERME);
};
