/* ══════════════════════════════════════════════════════════════════════════
   Essais du changement d'adresse du site : partir de l'ancienne avec ce que
   l'appareil garde, arriver à la nouvelle (js/adresse.js), ranger les paris
   (emmenager, js/store.js). Chargé par tests/unitaires.js, qui prête ses outils.
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const assert = require('assert/strict');
const vm = require('vm');

module.exports = function ({ essai, site, eq, page, brut }) {
  const A = 'https://sika344.github.io/bankroll-manager/', N = 'https://exemple.fr/', MOT = '#demenage=';
  const code = page('js/adresse.js'), CONST = /NOUVELLE = '([^']*)'/;

  /** js/adresse.js, la page ouverte à cette adresse. o : ls (ce que l'appareil garde), nouvelle, coupe (hors connexion), de (la page d'avant), oui (réponse à la question), ferme. */
  function ouvrir(adresse, o) {
    o = Object.assign({ nouvelle: N, ls: new Map(), de: '', oui: false }, o);
    const u = new URL(adresse), r = { vers: null, questions: [], barre: null }, style = {};
    const f = {
      location: { hash: u.hash, search: u.search, pathname: u.pathname, origin: u.origin, replace: x => { r.vers = x; r.discret = style.visibility === 'hidden' && !!r.arret; } },
      stop: () => { r.arret = true; },
      history: { replaceState: (a, b, x) => { r.barre = x; } },
      document: { documentElement: { style }, referrer: o.de }, navigator: { onLine: !o.coupe },
      confirm: q => { r.questions.push(q); return o.oui; }, btoa, atob
    };
    f.window = f;
    const l = { get length() { return o.ls.size; }, key: i => [...o.ls.keys()][i], getItem: k => (o.ls.has(k) ? o.ls.get(k) : null) };
    Object.defineProperty(f, 'localStorage', { get() { if (o.ferme) throw new Error('stockage fermé'); return l; } });
    vm.runInNewContext(code.replace(CONST, "NOUVELLE = '" + o.nouvelle + "'"), f);
    return Object.assign(r, { arrivee: () => { const a = f.BK.Adresse.arrivee(); return a && brut(a); } });
  }
  const vers = (adresse, o) => ouvrir(adresse, o).vers;
  /** Un appareil avec des paris, des dépôts, une seconde bankroll et ses réglages à lui. */
  function appareil(n) {
    const s = site(), S = s.BK.Store;
    S.boot(null);
    S.saveSettings({ initialBankroll: 750, unitValue: 15, currency: 'GBP', maxStakePct: null, monthlyLossLimit: 120, nomPrincipale: 'Été', defaultBook: 'Betclic' });
    const bk = S.addBankroll({ nom: 'Tennis 🎾', initial: 200 }).id;
    for (let i = 0; i < n; i++) S.addBet({ sport: 'Football', selections: [{ event: 'Équipe ' + i + ' – Çà et là', pick: 'Équipe ' + i + ' ✓', odds: 1.9 }], stake: 10 + i, bookmaker: 'Winamax', notes: '« é » 😀 ' + i, bk: i % 2 ? bk : '', status: i % 3 ? 'won' : 'pending' });
    S.addMvt({ type: 'depot', book: 'Winamax', montant: 50 });
    return Object.assign(s, { S, bk });
  }
  const neuf = () => { const s = site(); s.BK.Store.boot(null); return Object.assign(s, { S: s.BK.Store }); };
  /** De l'ancienne adresse à la nouvelle, comme le navigateur : ce que js/app.js reçoit. */
  const voyage = ls => { const v = vers(A + 'app.html', { ls }); assert.ok(v.startsWith(N + 'app.html' + MOT), v.slice(0, 80)); return ouvrir(v, { de: new URL(A).origin + '/' }).arrivee(); };

  essai('changement d\'adresse : rien ne bouge avant d\'avoir la nouvelle, ni ailleurs qu\'à l\'ancienne', () => {
    const { ls } = appareil(2);
    ['', 'app.html', 'app.html#hist'].forEach(x => assert.equal(vers(A + x, { ls, nouvelle: '' }), null));
    [N, N + 'app.html', 'http://localhost:3000/app.html', 'https://bankroll-essai.vercel.app/app.html'].forEach(x => assert.equal(vers(x, { ls }), null, x));
    assert.match(CONST.exec(code)[1], /^(?:https:\/\/[a-z0-9.-]+\/)?$/, 'une adresse entière, avec son « / » final');
    // Les deux pages qu'on ouvre chargent ce script, l'outil juste après l'écoute des pannes.
    assert.ok(/js\/panne\.js[^\n]*\n[^\n]*js\/adresse\.js/.test(page('app.html')) && page('index.html').includes('src="js/adresse.js'));
  });

  essai('changement d\'adresse : l\'aperçu des liens et les conditions disent l\'adresse du site', () => {
    const S = CONST.exec(code)[1] || A, g = page('cgv.html'), og = (f, p) => new RegExp('property="og:' + p + '" content="([^"]*)"').exec(page(f))[1];
    eq([og('index.html', 'url'), og('index.html', 'image'), og('publique.html', 'image')], [S, S + 'img/partage.png', S + 'img/partage.png']);
    assert.ok(g.includes('(<a href="' + S + '">' + S.slice(8, -1) + '</a>)'), 'cgv.html, article 1');
    // GitHub Pages n'autorise pas la vente : à la nouvelle adresse, les pages sont chez Vercel, et GitHub n'est plus un prestataire.
    eq([/Hébergement des pages du site : (\w+)/.exec(g)[1], g.includes('GitHub (pages du site)')], S === A ? ['GitHub', true] : ['Vercel', false]);
  });

  essai('changement d\'adresse : un visiteur arrive au même endroit', () => {
    [['', ''], ['index.html', ''], ['?utm_source=x#tarifs', '?utm_source=x#tarifs'], ['app.html', 'app.html'], ['app', 'app'], ['app.html#hist', 'app.html#hist'],
      ['app.html#rejoindre-0123456789ab', 'app.html#rejoindre-0123456789ab'], ['app.html?abonnement=ok', 'app.html?abonnement=ok']].forEach(([de, a]) => {
      const r = ouvrir(A + de);
      eq([r.vers, r.discret], [N + a, true], de);
    });
    // Un navigateur qui ferme son stockage n'a rien gardé : il y va aussi.
    assert.equal(vers(A + 'app.html#ana', { ferme: true }), N + 'app.html#ana');
    // Déjà venu, jamais rien noté : rien à emporter non plus.
    assert.equal(vers(A + 'app.html', { ls: neuf().ls }), N + 'app.html');
  });

  essai('changement d\'adresse : les paris notés sans compte suivent, avec leurs réglages, au signe près', () => {
    const la = appareil(6), ici = neuf(), a = voyage(la.ls);
    assert.equal(ici.S.emmenager(a), 6);
    // Le même appareil, relu comme à la prochaine ouverture.
    const relu = JSON.parse(ici.ls.get('bk_device_v2')), avant = JSON.parse(la.ls.get('bk_device_v2'));
    eq(relu.bets, avant.bets);
    eq(relu.mvts, avant.mvts);
    eq(relu.settings, avant.settings);
    eq([relu.settings.maxStakePct, relu.settings.monthlyLossLimit, relu.settings.nomPrincipale], [null, 120, 'Été']);
    eq([ici.S.mode, ici.S.state.bets.length, ici.S.essai().restants], ['device', 6, 14], 'l\'essai gratuit ne repart pas de zéro');
    eq(ici.S.bankrolls().map(b => b.nom), la.S.bankrolls().map(b => b.nom));
    // Ce qu'on a demandé est gardé, l'adresse redevient propre, personne n'est interrogé.
    const v = vers(A + '?utm_source=x#hist', { ls: la.ls }), r = ouvrir(v, { de: new URL(A).origin + '/' }), b = r.arrivee();
    eq([b.compte, r.barre, r.questions], [false, '/app.html?utm_source=x#hist', []]);
  });

  essai('changement d\'adresse : jamais deux fois, jamais à la place d\'un pari d\'ici', () => {
    const la = appareil(4), ici = neuf();
    ici.S.emmenager(voyage(la.ls));
    const [x, y] = ici.S.state.bets.map(b => b.id);
    ici.S.deleteBet(x);
    ici.S.updateBet(y, { notes: 'changé ici' });
    assert.equal(ici.S.emmenager(voyage(la.ls)), 0);
    eq([ici.S.state.bets.length, ici.S.state.bets.some(b => b.id === x), ici.S.state.bets.find(b => b.id === y).notes, ici.S.state.mvts.length], [3, false, 'changé ici', 1]);
    // Noté depuis à l'ancienne adresse, hors connexion : lui seul arrive.
    la.S.addBet({ selections: [{ event: 'Le dernier', pick: 'A', odds: 2 }], stake: 5 });
    assert.equal(ici.S.emmenager(voyage(la.ls)), 1);
    assert.equal(ici.S.state.bets.length, 4);
  });

  essai('changement d\'adresse : un appareil déjà réglé ici garde ses réglages ; les bankrolls des paris suivent', () => {
    const la = appareil(4), ici = neuf();
    ici.S.saveSettings({ initialBankroll: 300 });
    const mienne = ici.S.addBankroll({ nom: 'La mienne', initial: 10 }).id;
    assert.equal(ici.S.emmenager(voyage(la.ls)), 4);
    eq([ici.S.state.settings.initialBankroll, ici.S.state.settings.currency], [300, 'EUR']);
    eq(ici.S.state.settings.bankrolls.map(b => b.id), [mienne, la.bk]);
    eq(ici.S.state.bets.map(b => b.bk || ''), ['', la.bk, '', la.bk]);
    // Un compte est ouvert ici : ses paris ne changent pas, ceux qui arrivent lui sont proposés.
    const c = site((m, corps) => ({ status: 200, data: { premium: false, acces: true, abonnement: { actif: true }, paiement: true, bets: [], settings: { initialized: true, initialBankroll: 100 }, total: 0 } }));
    c.BK.Store.boot(null);
    return c.BK.Store.connect('u1').then(() => {
      assert.equal(c.BK.Store.mode, 'cloud');
      assert.equal(c.BK.Store.emmenager(voyage(la.ls)), 4);
      eq([c.BK.Store.state.bets.length, c.BK.Store.offers.merge], [0, 4]);
    });
  });

  essai('changement d\'adresse : cette fois-là on reste à l\'ancienne, sans rien perdre', () => {
    const { ls, S } = appareil(3), avec = (k, v) => new Map([...ls, [k, v]]), file = S.K.queue('u1'), juillet = S.K.v1;
    assert.equal(vers(A + 'app.html', { ls, coupe: true }), null, 'hors connexion');
    assert.equal(vers(A + 'app.html', { ls: avec(file, '[{"op":"up","id":"x"}]') }), null, 'un pari pas encore parti vers le compte');
    assert.ok(vers(A + 'app.html', { ls: avec(file, '[]') }), 'tout est parti');
    assert.equal(vers(A + 'app.html', { ls: new Map([[juillet, '{"bets":[{"id":"a"}]}']]) }), null, 'les paris de juillet, pas encore repris');
    assert.ok(vers(A + 'app.html', { ls: avec(juillet, '{"bets":[{"id":"a"}]}') }), 'déjà repris');
    assert.equal(vers(A + 'app.html', { ls: new Map([['bk_device_v2', '{"bets":[{']]) }), null, 'illisible : l\'outil s\'en occupe');
    // L'essai gratuit tient largement dans une adresse, même avec des paris bavards ; trop long : on n'essaie pas.
    const vingt = appareil(20), v = JSON.parse(vingt.ls.get('bk_device_v2'));
    v.bets.forEach(b => { b.notes = 'é'.repeat(400); });
    assert.ok(vers(A, { ls: new Map([['bk_device_v2', JSON.stringify(v)]]) }).length < 80000);
    v.bets.forEach(b => { b.notes = 'é'.repeat(4000); });
    assert.equal(vers(A, { ls: new Map([['bk_device_v2', JSON.stringify(v)]]) }), null);
  });

  essai('changement d\'adresse : connecté à l\'ancienne, on le sait à la nouvelle, sans que la session voyage', () => {
    const cle = site().BK.CONF.SESSION_KEY, ls = new Map([[cle, '{"access_token":"secret-abc"}']]);
    const v = vers(A + 'app.html#set', { ls }), brute = Buffer.from(v.split(MOT)[1], 'base64').toString('utf8');
    eq(JSON.parse(brute), { suite: 'set', compte: true });
    assert.ok(!brute.includes('secret-abc'));
    // Rien à ranger : aucune question, d'où qu'on vienne.
    const r = ouvrir(v);
    eq([r.arrivee().compte, r.barre, r.questions], [true, '/app.html#set', []]);
  });

  essai('changement d\'adresse : le lien d\'un inconnu ne range rien sans accord, ni rien de tordu', () => {
    const v = vers(A + 'app.html#ana', { ls: appareil(2).ls });
    ['', 'https://ailleurs.fr/', 'https://sika344.github.io.ailleurs.fr/'].forEach(de => {
      const non = ouvrir(v, { de }), oui = ouvrir(v, { de, oui: true });
      eq(non.arrivee(), { compte: false }, de);
      eq([non.questions.length, non.barre], [1, '/app.html#ana']);
      assert.equal(oui.arrivee().bets.length, 2);
    });
    // Adresse coupée en route, ou inventée : rien, et une barre d'adresse propre.
    ['', '%', 'pas-du-base64', Buffer.from('"texte"').toString('base64'), Buffer.from('null').toString('base64'), v.split(MOT)[1].slice(0, 41)].forEach(x => {
      const r = ouvrir(N + 'app.html' + MOT + x, { oui: true });
      eq([r.arrivee(), r.barre, r.questions], [null, '/app.html', []], x);
    });
    // Des valeurs inventées : nettoyées comme toute saisie, et le magasin tient bon.
    const { S, ls } = neuf(), X = '"><img src=x>';
    S.emmenager({ bets: [null, 'x', 7, { id: 'un pari/faux', stake: X, selections: 'x' }, { id: 'double01', stake: 1 }, { id: 'double01', stake: 2 }], mvts: { a: 1 }, settings: { initialized: true, initialBankroll: X, unitValue: X, maxStakePct: X, monthlyLossLimit: X, lossStreakAlert: X, currency: X, bankrolls: X } });
    const s = S.state.settings;
    eq([s.initialBankroll, s.unitValue, s.maxStakePct, s.monthlyLossLimit, s.lossStreakAlert, s.currency, s.bankrolls], [0, 0, null, null, null, 'EUR', []]);
    eq(S.state.bets.map(b => b.stake), [0, 1]);
    assert.ok(!ls.get('bk_device_v2').includes('<img'));
  });
};
