#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   Essais du site dans un vrai navigateur (Chromium via Playwright), avec les
   services simulés de tests/simulation.js (rien ne sort sur le réseau).

     node tests/navigateur.js              tous les scénarios
     node tests/navigateur.js essai        ceux dont le nom contient « essai »
     MOBILE=1 node tests/navigateur.js     sur un téléphone (iPhone 13)
     ADRESSE=https://exemple.fr/ node tests/navigateur.js
                                           le site sous une autre adresse
     CAPTURES=/un/dossier node tests/navigateur.js
                                           + captures d'écran des écrans clés

   Demande Playwright (npm install, puis npx playwright install chromium).
   Une capture de chaque échec part dans le dossier temporaire
   (bankroll-essais).
   ══════════════════════════════════════════════════════════════════════════ */
'use strict';
const { chromium, devices } = require('playwright');
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sim = require('./simulation');
const { SITE, APP } = sim;
const CGV = /CGV: '([\d-]+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'js', 'config.js'), 'utf8'))[1];

const T = 10000;
const MOBILE = !!process.env.MOBILE;
const APPUI = 70;   // durée d'un appui, en ms
/** Une fenêtre qui s'ouvre glisse un quart de seconde : comme quelqu'un, on attend qu'elle soit posée pour y appuyer. */
function posee(page) {
  return page.evaluate(() => Promise.all([...document.querySelectorAll('.bk-mbox')].flatMap(b => b.getAnimations()).map(a => a.finished.catch(() => {}))).then(() => 0)).catch(() => 0);
}
const CAPTURES = process.env.CAPTURES || '';
const ECHECS = path.join(os.tmpdir(), 'bankroll-essais');
const scenarios = [];
/** o.sw : le travailleur hors ligne (sw.js) peut s'installer ; bloqué
 *  ailleurs, pour que chaque scénario parte d'un navigateur neuf. */
/** o : sw = avec le mode hors ligne ; base = avec la base du mode potes, démarrée avant ; potes = true ou false, le mode
 *  potes ouvert ou mis de côté (sinon, comme dans js/config.js). */
function scenario(nom, fn, o) { scenarios.push({ nom, fn, o: o || {} }); }

/* ── Outils ──────────────────────────────────────────────────────────────── */
async function ouvrir(page, suite) {
  await page.goto(APP + (suite || ''), { waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'démarrage du site');
}
async function attendre(page, fn, arg, quoi) {
  try { await page.waitForFunction(fn, arg, { timeout: T }); }
  catch (e) { throw new Error('Attendu en vain : ' + quoi); }
}
/** Attend qu'un texte soit affiché (dans un élément, si donné). */
async function voir(page, texte, dans) {
  const loc = (dans ? page.locator(dans) : page).getByText(texte).first();
  try { await loc.waitFor({ state: 'visible', timeout: T }); }
  catch (e) { throw new Error('Jamais affiché' + (dans ? ' dans ' + dans : '') + ' : « ' + texte + ' »'); }
  return loc;
}
async function texte(page, sel) { return (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim(); }
/** Un onglet. Mode potes ouvert, au téléphone : la barre du bas en montre cinq, Réglages est le bouton du haut. */
async function onglet(page, vue) {
  const b = page.locator('.bk-tabs [data-view=' + vue + ']');
  await (vue !== 'set' || await b.isVisible() ? b : page.locator('#bk-reglages')).click();
}
/** Un sous-onglet de l'Analyse : resume, cal, cuts, mu. */
async function sousOnglet(page, v) {
  await page.click('#v-ana [data-act=anav][data-v=' + v + ']');
  await page.locator('#v-ana [data-act=anav][data-v=' + v + '][aria-selected=true]').waitFor({ timeout: T });
}
/** Un sous-onglet de l'Historique : cours (en cours), fini (terminés). */
async function sousHist(page, v) {
  await page.click('#v-hist [role=tab][data-v=' + v + ']');
  await page.locator('#v-hist [role=tab][data-v=' + v + '][aria-selected=true]').waitFor({ timeout: T });
}
/** Les sous-onglets de l'Historique, avec leur nombre de paris (✓ : celui affiché). */
async function histOnglets(page) {
  return page.$$eval('#v-hist [role=tab]', b => b.map(x => x.innerText.replace(/\s+/g, ' ').trim() + (x.getAttribute('aria-selected') === 'true' ? ' ✓' : '')));
}
/** n paris ajoutés par le magasin (comme le formulaire, en plus rapide). */
async function ajouterParis(page, n) {
  await page.evaluate(n => {
    for (let i = 0; i < n; i++) BK.Store.addBet({ selections: [{ event: 'Match ' + i, pick: 'Équipe ' + i, odds: 1.9 }], stake: 10, bookmaker: 'Winamax' });
  }, n);
}
async function bankrollDeDepart(page, v) {
  await page.fill('form[data-form=onboard] input[name=initialBankroll]', String(v));
  await page.click('form[data-form=onboard] button[type=submit]');
}
async function seConnecter(page, email, mdp) {
  await page.click('#bk-acct');
  await page.fill('#bk-modal form[data-form=login] input[name=email]', email);
  await page.fill('#bk-modal form[data-form=login] input[name=password]', mdp);
  await page.click('#bk-modal form[data-form=login] button[type=submit]');
}
/** Capture d'écran (avec CAPTURES=dossier) : cible = sélecteur amené en haut
 *  de l'écran, ou capturé seul si seul=true (fenêtre de l'offre). Les
 *  messages éphémères sont masqués. */
async function capture(page, nom, cible, seul) {
  if (!CAPTURES) return;
  const fichier = path.join(CAPTURES, nom + '.png');
  const style = await page.addStyleTag({ content: '#bk-toasts{visibility:hidden!important}' });
  if (cible && !seul) {
    await page.locator(cible).first().evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 96));
  } else if (!cible) {
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.waitForTimeout(400);
  if (seul) {
    // Fenêtre plus haute que l'écran : on agrandit l'écran le temps de la
    // capture, sinon le fond (fixe) s'arrête au bas de l'écran.
    const loc = page.locator(cible).first(), vp = page.viewportSize();
    const h = await loc.evaluate(el => el.getBoundingClientRect().height);
    const grand = h + 60 > vp.height;
    if (grand) { await page.setViewportSize({ width: vp.width, height: Math.ceil(h / 0.96) + 60 }); await page.waitForTimeout(200); }
    await loc.screenshot({ path: fichier });
    if (grand) await page.setViewportSize(vp);
  } else await page.screenshot({ path: fichier });
  await style.evaluate(el => el.remove());
}
/** Ce qui déborde, exécuté dans la page : la page plus large que l'écran, ou
 *  un bouton, champ, lien, texte… qui sort du cadre intérieur (marges
 *  comprises) d'un de ses parents. Les zones tronquées exprès (…), celles
 *  qui défilent (on y fait glisser le doigt) et les éléments positionnés en
 *  absolu sont laissés de côté. */
function debordements() {
  const out = [], de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) out.push('la page fait ' + de.scrollWidth + ' px de large pour ' + de.clientWidth);
  const nom = el => {
    const t = (el.innerText || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '') + (t ? ' « ' + t + ' »' : '');
  };
  for (const el of document.querySelectorAll('button, a, input, select, textarea, img, canvas, label, p, h1, h2, h3, h4, li, b, strong, span')) {
    if (el.classList.contains('spin')) continue;              // il tourne : son cadre dépasse, pas le rond
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const pos = getComputedStyle(el).position;
    if (pos === 'absolute' || pos === 'fixed') continue;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.display === 'inline' || cs.display === 'contents') continue;
      const coupe = cs.overflowX !== 'visible';
      const defile = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
      if (!(coupe && (cs.textOverflow === 'ellipsis' || defile))) {
        const ar = a.getBoundingClientRect();
        const g = ar.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
        const d = ar.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
        const ecart = Math.max(r.right - d, g - r.left);
        if (ecart > 1) { out.push(nom(el) + ' sort de ' + nom(a).slice(0, 60) + ' de ' + Math.round(ecart) + ' px'); break; }
      }
      if (coupe || cs.position === 'fixed') break;
    }
  }
  return [...new Set(out)];
}
/** Ce qui déborde encore une fois la page posée, à cette largeur (celle de l'écran sans w). Un graphique
 *  se recale un instant après : on remesure, et ce qui déborde toujours au bout de 2,5 s est un vrai défaut. */
async function deborde(page, w, h) {
  if (w) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForFunction(x => document.documentElement.clientWidth === x, w, { timeout: 3000 }).catch(() => {});
  }
  for (const fin = Date.now() + 2500; ;) {
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const l = await page.evaluate(debordements);
    if (!l.length || Date.now() > fin) return l;
    await page.waitForTimeout(80);
  }
}
const PAYWALL = '#bk-modal form[data-form=paywall]';
const paiements = m => m.requetes.filter(r => r.svc === 'bankroll' && r.corps && r.corps.op === 'checkout');

/** CSV comme Excel l'enregistre en France (« CSV séparateur point-virgule ») :
 *  titre au-dessus, ligne vide, virgule décimale, euros, encodage
 *  Windows-1252. 25 paris tous sports, une date impossible (ligne 11) et
 *  une ligne sans cote (ligne 30). */
function csvExcel() {
  const matchs = [['Foot', 'Ligue 1', 'Paris Saint-Germain - Olympique Lyonnais', 'Paris Saint-Germain'], ['Basket', 'NBA', 'Boston Celtics - Miami Heat', 'Plus de 220,5 points'],
    ['Rugby', 'Top 14', 'Stade Toulousain - Castres Olympique', 'Stade Toulousain -7,5'], ['Hockey sur glace', 'NHL', 'New York Rangers - Boston Bruins', 'New York Rangers'],
    ['Tennis', 'ATP Finals', 'Jannik Sinner - Carlos Alcaraz', 'Jannik Sinner']];
  const res = ['G', 'P', 'G', 'R', 'P'];
  const l = ['Suivi de mes paris — saison 2026;;;;;;;;', ';;;;;;;;', 'Date;Sport;Compétition;Match;Pari;Cote;Mise (€);Résultat;Bookmaker'];
  for (let i = 0; i < 25; i++) {
    const [sp, comp, ev, pick] = matchs[i % 5];
    l.push([String(i + 1).padStart(2, '0') + '/11/2026', sp, comp, ev, pick, (1.5 + (i % 7) / 10).toFixed(2).replace('.', ','), '10,00 €', i === 24 ? '' : res[i % 5], i % 2 ? 'betclic' : 'Winamax'].join(';'));
  }
  l.splice(10, 0, '31/02/2026;Foot;Liga;Real Madrid - FC Barcelone;Real Madrid;2,1;10;P;PMU');
  l.push('26/11/2026;Foot;Ligue 1;RC Lens - LOSC Lille;RC Lens;;10;;Winamax');
  return Buffer.from(l.join('\r\n').replace(/€/g, '\x80').replace(/—/g, '\x97'), 'latin1');
}

/** Classeur Excel (.xlsx) : un zip de XML écrit comme Excel le fait —
 *  textes partagés (dont un texte enrichi), texte en ligne, dates en numéro
 *  de série avec un format date, cases à cocher (booléens), lignes absentes.
 *  feuilles : [{nom, lignes: [[n° de ligne, [cellule…]]]}] ; cellule :
 *  valeur (texte ou nombre), ou {d: numéro de série} / {b: booléen} / {is: texte en ligne} / {rich: [morceaux]}. */
function classeurXLSX(feuilles) {
  const zlib = require('zlib');
  const x = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const partages = [], idx = new Map();
  const part = (cleP, xml) => { if (!idx.has(cleP)) { idx.set(cleP, partages.length); partages.push(xml); } return idx.get(cleP); };
  const col = i => String.fromCharCode(65 + i);
  const xmlFeuille = f => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    f.lignes.map(([r, cel]) => '<row r="' + r + '">' + cel.map((v, i) => {
      const ref = col(i) + r;
      if (v === null || v === undefined) return '';
      if (typeof v === 'string') return '<c r="' + ref + '" t="s"><v>' + part('s:' + v, '<si><t>' + x(v) + '</t></si>') + '</v></c>';
      if (typeof v === 'number') return '<c r="' + ref + '"><v>' + v + '</v></c>';
      if (v.d) return '<c r="' + ref + '" s="1"><v>' + v.d + '</v></c>';
      if ('b' in v) return '<c r="' + ref + '" t="b"><v>' + (v.b ? 1 : 0) + '</v></c>';
      if (v.is) return '<c r="' + ref + '" t="inlineStr"><is><t>' + x(v.is) + '</t></is></c>';
      if (v.rich) return '<c r="' + ref + '" t="s"><v>' + part('rich:' + v.rich.join(''), '<si>' + v.rich.map(m => '<r><rPr><b/></rPr><t xml:space="preserve">' + x(m) + '</t></r>').join('') + '</si>') + '</v></c>';
      throw new Error('cellule inconnue : ' + JSON.stringify(v));
    }).join('') + '</row>').join('') + '</sheetData></worksheet>';
  const fichiers = feuilles.map((f, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', xmlFeuille(f)]);
  fichiers.push(
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      feuilles.map((f, i) => '<sheet name="' + x(f.nom) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      feuilles.map((f, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '</Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
      '<cellXfs count="2"><xf numFmtId="0" fontId="0"/><xf numFmtId="164" fontId="0" applyNumberFormat="1"/></cellXfs></styleSheet>'],
    ['xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + partages.length + '" uniqueCount="' + partages.length + '">' + partages.join('') + '</sst>']);
  const locaux = [], centraux = [];
  let pos = 0;
  for (const [nom, contenu] of fichiers) {
    const data = Buffer.from(contenu, 'utf8'), comp = zlib.deflateRawSync(data), n = Buffer.from(nom, 'utf8'), crc = zlib.crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(pos, 42);
    locaux.push(lh, n, comp); centraux.push(ch, n);
    pos += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(centraux), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(fichiers.length, 8); fin.writeUInt16LE(fichiers.length, 10); fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(pos, 16);
  return Buffer.concat([...locaux, cd, fin]);
}
/** Fichier donné au bouton d'import caché (comme un choix dans le sélecteur). */
async function importerFichier(page, name, buffer, mimeType) {
  await page.setInputFiles('[data-z=import]', { name, mimeType: mimeType || 'text/csv', buffer });
}
const APERCU = '#bk-modal form[data-form=import-tableur]';

/* ── Scénarios ───────────────────────────────────────────────────────────── */
scenario('visiteur : essai de 20 paris, programme réservé à Premium, rien lu de MatchUp', async ({ page, monde }) => {
  await ouvrir(page);
  await voir(page, 'Essai gratuit : 0/20 paris', '#bk-sync');
  await capture(page, '01-accueil-visiteur');
  await bankrollDeDepart(page, 500);
  await onglet(page, 'add');
  // La vue s'ouvre sur la saisie à la main ; le programme est verrouillé.
  assert.equal(await page.getAttribute('#v-add [data-act=mode][data-mode=manual]', 'aria-selected'), 'true');
  assert.match(await texte(page, '#v-add [data-act=mode][data-mode=prog]'), /réservé aux abonnés/);
  await page.click('#v-add .modes [data-mode=prog]');
  await voir(page, 'Le programme tennis du jour, avec MatchUp Premium', '#v-add');
  await capture(page, '02-programme-verrouille', '#v-add .modes');
  await page.click('#v-add .lockcard [data-mode=manual]');
  await voir(page, 'Saisie à la main', '#v-add');
  // Le programme tous sports : l'offre, avec l'abonnement.
  assert.match(await texte(page, '#v-add [data-act=mode][data-mode=tous]'), /réservé aux abonnés/);
  await page.click('#v-add .modes [data-mode=tous]');
  await voir(page, 'Le programme tous sports, avec l\'abonnement', '#v-add');
  assert.equal(await page.locator('#v-add .lockcard [data-act=subscribe][data-raison=programme]').count(), 1);
  await capture(page, '02b-tous-sports-verrouille', '#v-add .modes');
  await page.click('#v-add .lockcard [data-mode=manual]');
  await voir(page, 'Saisie à la main', '#v-add');
  assert.equal(await page.locator('#v-add [data-act=leg-prog]').count(), 0, 'pas de « Relier au programme » sans abonnement');
  assert.equal(await page.locator('#v-add [data-act=add-linked]').count(), 0, 'pas de « ＋ Match MatchUp » sans Premium');
  assert.equal(await page.locator('#v-add [data-act=leg-link]').count(), 0, 'pas de « Relier » sans Premium');
  await page.click('#v-add .modes [data-mode=ocr]');
  assert.equal(await page.isVisible('#v-add [data-z=ocrmu]'), false, 'pas de liaison des captures au programme');
  await page.click('#v-add .modes [data-mode=manual]');

  await ajouterParis(page, 19);
  await voir(page, 'Essai gratuit : 19/20 paris', '#bk-sync');
  await voir(page, 'Plus que 1 pari', '#bk-gate');
  // Le 20e, par le formulaire.
  const f = '#v-add [data-pane=manual] form';
  await page.selectOption(f + ' [data-f=sport]', 'Football');
  await page.fill(f + ' [data-f=comp]', 'Ligue 1');
  await page.fill(f + ' [data-f=event]', 'Lyon - Lens');
  await page.selectOption(f + ' [data-f=type]', 'res');
  await page.selectOption(f + ' [data-f=side]', 'A');
  await page.fill(f + ' [data-f=odds]', '1,75');
  await page.fill(f + ' input[name=stake]', '20');
  await page.selectOption(f + ' select[name=bookmaker]', 'Winamax');
  await page.click(f + ' button[type=submit]');
  await voir(page, 'Ton essai gratuit est terminé', '#v-add');
  await voir(page, 'Essai gratuit terminé · 20 paris enregistrés', '#bk-sync');
  await voir(page, 'Essai gratuit terminé : tes 20 paris sont enregistrés.', '#bk-gate');
  // Le pari saisi est structuré : sport, compétition, marché lisible, réglable par le score.
  const vingtieme = await page.evaluate(() => BK.Store.state.bets.find(b => b.selections[0].event === 'Lyon - Lens'));
  assert.equal(vingtieme.sport, 'Football');
  assert.equal(vingtieme.competition, 'Ligue 1');
  assert.deepEqual(vingtieme.selections[0].mk, { type: 'res', side: 'A' });
  assert.equal(vingtieme.selections[0].pick, 'Lyon');
  await capture(page, '03-essai-termine');
  // Le 21e est refusé par le magasin lui-même, pas seulement par l'écran.
  const refus = await page.evaluate(() => {
    try { BK.Store.addBet({ selections: [{ event: 'X', pick: 'Y', odds: 2 }], stake: 5, bookmaker: 'Winamax' }); return null; } catch (e) { return e.code; }
  });
  assert.equal(refus, 'essai');
  assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 20);
  // Les paris de l'essai restent réglables.
  await onglet(page, 'hist');
  await page.locator('#v-hist [data-act=settle][data-st=won]').first().click();
  await attendre(page, () => BK.Store.state.bets.some(b => b.status === 'won'), null, 'pari réglé');
  // Un rechargement ne remet pas le compteur à zéro.
  await page.reload({ waitUntil: 'load' });
  await voir(page, 'Essai gratuit terminé · 20 paris enregistrés', '#bk-sync');
  assert.deepEqual(monde.data, [], 'aucune lecture de données MatchUp');
  assert.equal(monde.requetes.filter(r => r.svc === 'bankroll').length, 0, 'aucun appel au compte');
});

scenario('abonnement : inscription, paiement Stripe, retour, activation, paris de l\'essai versés au compte', async ({ page, monde }) => {
  await ouvrir(page);
  await bankrollDeDepart(page, 800);
  await ajouterParis(page, 20);
  await onglet(page, 'add');
  await page.click('#v-add .paycard [data-act=subscribe]');
  await voir(page, 'Ton essai gratuit est terminé', '#bk-modal [data-z=mtitle]');
  await voir(page, 'Tes 20 paris enregistrés restent là', '#bk-modal');
  await capture(page, '04-offre', '#bk-modal .bk-mbox', true);
  assert.equal(await page.getAttribute(PAYWALL, 'data-step'), 'signup');
  await page.fill(PAYWALL + ' input[name=email]', 'nouveau@exemple.fr');
  await page.fill(PAYWALL + ' input[name=password]', 'motdepasse1');
  await page.click(PAYWALL + ' button[type=submit]');
  await voir(page, 'Coche la case', PAYWALL);
  assert.equal(monde.comptes.length, 0, 'rien de créé sans la case');
  await page.check(PAYWALL + ' input[name=cgv]');
  await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: T }), page.click(PAYWALL + ' button[type=submit]')]);

  const c = monde.trouver('nouveau@exemple.fr');
  assert.ok(c, 'compte créé');
  assert.equal(c.meta.origine, 'bankroll');
  assert.equal(monde.profilsEcrits.length, 1);
  assert.equal(monde.profilsEcrits[0].is_premium, false);
  assert.equal(monde.profilsEcrits[0].subscription_status, 'free');
  assert.equal(monde.checkouts.length, 1);
  assert.equal(monde.checkouts[0].cgv, CGV);
  assert.equal(monde.checkouts[0].formule, 'annuel', 'formule annuelle cochée par défaut');
  assert.equal(monde.checkouts[0].formuleVendue, 'annuel');
  assert.equal(monde.checkouts[0].acces_immediat, true);
  assert.equal(monde.checkouts[0].retour, SITE);

  // Stripe ne confirme qu'à la deuxième relecture (webhook en retard).
  monde.surVerifier = (compte, n) => { if (n >= 2) compte.abonnement = { statut: 'active', fin: sim.dans(30), resilie: false, client: true }; };
  await page.click('#payer');
  await page.waitForURL(u => u.href.startsWith(APP), { timeout: T });
  await voir(page, 'Paiement reçu : activation de ton abonnement', '#bk-gate');
  assert.equal(await page.locator('#bk-gate [data-act=subscribe]').count(), 0, 'pas de « S\'abonner » pendant l\'activation');
  assert.doesNotMatch(await texte(page, '#bk-sync'), /Essai gratuit/, 'pas d\'« essai terminé » pendant l\'activation');
  await capture(page, '05-activation');
  await voir(page, 'Abonnement actif ✓');
  assert.ok(!page.url().includes('abonnement='), 'adresse nettoyée');
  await attendre(page, () => BK.Store.mode === 'cloud', null, 'synchro active');
  await voir(page, 'Synchronisé avec ton compte', '#bk-sync');
  await voir(page, '20 paris enregistrés sur cet appareil', '#bk-gate');
  await page.click('#bk-gate [data-act=merge]');
  await voir(page, '20 paris ajoutés à ton compte');
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoi des paris');
  assert.equal(c.paris.size, 20, 'les 20 paris de l\'essai sont sur le compte');
  assert.equal(c.reglages && c.reglages.initialBankroll, 800, 'réglages repris de l\'appareil');

  // Plus de limite.
  assert.equal(await page.evaluate(() => BK.Store.essai()), null);
  await onglet(page, 'add');
  assert.equal(await page.locator('#v-add .paycard').count(), 0);
  await ajouterParis(page, 1);
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoi du 21e pari');
  assert.equal(c.paris.size, 21);

  await onglet(page, 'set');
  await voir(page, 'Abonnement Bankroll Manager ✓', '#bk-abo');
  await voir(page, 'Prochain prélèvement le', '#bk-abo');
  assert.match(await texte(page, '#bk-abo'), /Prochain prélèvement le \d{1,2} [a-zéû]+ \d{4}\. /, 'date en toutes lettres');
  assert.match(await texte(page, '#bk-acct'), /abonné/i);
  await capture(page, '06-compte-abonne', '#bk-abo');
  await Promise.all([page.waitForURL(/billing\.stripe\.com/, { timeout: T }), page.click('#bk-abo [data-act=portail]')]);
  assert.equal(monde.portails.length, 1);
  assert.equal(monde.portails[0].retour, SITE);
  assert.deepEqual(monde.data, [], 'abonné Bankroll : aucune donnée MatchUp');
});

scenario('Premium : programme MatchUp chargé après connexion, Bankroll inclus, offre inutile', async ({ page, monde }) => {
  const c = monde.compte({ email: 'premium@exemple.fr', premium: true, reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true } });
  await ouvrir(page);
  assert.deepEqual(monde.data, [], 'rien lu avant la connexion');
  await seConnecter(page, 'premium@exemple.fr', 'secret12');
  await voir(page, 'Connecté · MatchUp Premium ✓ (Bankroll inclus)');
  await attendre(page, () => BK.Caps.mu && BK.Store.mode === 'cloud', null, 'compte Premium branché');
  // Sans aucun pari encore, un compte Premium n'a pas les cartes de découverte du visiteur.
  await attendre(page, () => !document.querySelector('#v-dash .apr, #v-dash .pont'), null, 'cartes du visiteur parties');
  await onglet(page, 'add');
  assert.equal(await page.getAttribute('#v-add [data-act=mode][data-mode=prog]', 'aria-selected'), 'true');
  assert.doesNotMatch(await texte(page, '#v-add [data-act=mode][data-mode=prog]'), /réservé/);
  await page.click('#v-add [data-act=day][data-day=all]');
  await voir(page, 'Lucas Martin', '#v-add');
  await voir(page, 'Anna Keller', '#v-add');
  // Commencé tout à l'heure : replié en bas. Commencé il y a deux jours : on n'y parie plus.
  await voir(page, 'Déjà commencés · 1 match', '#v-add');
  assert.equal(await page.locator('#v-add [data-act=pick][data-key="atp:A3"]').count() > 0, true);
  assert.equal(await page.locator('#v-add [data-act=pick][data-key="atp:A4"]').count(), 0, 'match d\'il y a deux jours, joué');
  await capture(page, '07-premium-programme', '#v-add .modes');
  const lus = monde.data.map(d => d.fichier);
  assert.ok(lus.includes('matches') && lus.includes('matches_wta'), 'programme ATP et WTA lus');
  assert.ok(monde.data.every(d => d.jeton !== /^currentEditionSpeed/.test(d.fichier)), 'lus avec le jeton du compte (sauf la vitesse des courts, publique)');
  // Un pari depuis le programme, relié au match.
  await page.click('#v-add [data-act=pick][data-key="atp:A1"][data-side=A]');
  await page.fill('#bk-slip input[name=stake]', '25');
  await page.selectOption('#bk-slip select[name=bookmaker]', 'Winamax');
  await page.click('#bk-slip button[type=submit]');
  await voir(page, 'il se règlera tout seul après le match');
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoi du pari');
  const p = Array.from(c.paris.values())[0];
  assert.ok(p && p.selections[0].mu && p.selections[0].mu.id === 'A1', 'pari relié au match A1');
  assert.equal(p.source, 'matchup');
  // Le programme tous sports est compris ; son tennis reste dans l'onglet MatchUp (avec l'analyse).
  await page.click('#v-add .modes [data-mode=tous]');
  await page.click('#v-add [data-act=tday][data-day=all]');
  await voir(page, 'Paris SG', '#v-add');
  await voir(page, 'Le tennis est dans l\'onglet', '#v-add');
  assert.equal(await page.locator('#v-add [data-act=tpick][data-id="oa:atp-sin-alc"]').count(), 0, 'pas le tennis en double');
  assert.equal(await page.locator('#v-add [data-act=tsport][data-s=Tennis]').count(), 0);
  await onglet(page, 'set');
  await voir(page, 'MatchUp Premium ✓', '#bk-abo');
  assert.equal(await page.locator('#bk-abo [data-act=subscribe], #bk-abo a[href^=resilier]').count(), 0, 'Premium sans l\'abonnement : rien à acheter, rien à résilier ici');
  assert.match(await texte(page, '#bk-acct'), /premium/i);
  await page.evaluate(() => BK.UI.paywall());
  await voir(page, 'Ton compte a déjà l\'accès illimité ✓');
});

scenario('compte et abonnement : Premium qui paie aussi, résilié, prélèvement en échec, déconnexion', async ({ page, monde }) => {
  monde.compte({ email: 'double@exemple.fr', premium: true, abonnement: { statut: 'active', fin: sim.dans(20), resilie: false, client: true } });
  monde.compte({ email: 'resilie@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(12), resilie: true, client: true } });
  monde.compte({ email: 'impaye@exemple.fr', abonnement: { statut: 'past_due', fin: sim.dans(-1), resilie: false, client: true } });
  await ouvrir(page);
  await onglet(page, 'set');
  const cas = [
    ['double@exemple.fr', ['MatchUp Premium ✓', 'Tu paies aussi l\'abonnement Bankroll'], 'Le résilier', 'Premium'],
    ['resilie@exemple.fr', ['Résilié : ton accès continue jusqu\'au'], 'Reprendre mon abonnement', 'Abonné'],
    ['impaye@exemple.fr', ['Le dernier prélèvement n\'est pas passé'], 'Mettre ma carte à jour', 'Abonné']
  ];
  for (const [email, attendus, bouton, etiquette] of cas) {
    await seConnecter(page, email, 'secret12');
    await attendre(page, () => BK.Store.mode === 'cloud', null, 'synchro de ' + email);
    for (const t of attendus) await voir(page, t, '#bk-abo');
    await voir(page, bouton, '#bk-abo');
    assert.equal(await page.locator('#bk-abo a[href="resilier.html#retractation"]').count(), 1, 'se rétracter : ' + email);
    assert.match(await texte(page, '#bk-acct'), new RegExp(etiquette, 'i'));
    if (email === 'resilie@exemple.fr') await capture(page, '08-compte-resilie', '#bk-abo');
    await page.click('#bk-abo [data-act=logout]');
    await voir(page, 'Déconnecté.');
    await attendre(page, () => !BK.Auth.user && BK.Store.mode === 'device', null, 'déconnexion de ' + email);
  }
});

scenario('ancien abonné : accès fini, paris du compte copiés sur l\'appareil, réabonnement', async ({ page, monde }) => {
  const paris = Array.from({ length: 25 }, (_, i) => sim.pari(i));
  monde.compte({ email: 'ancien@exemple.fr', abonnement: { statut: 'canceled', fin: sim.dans(-10), resilie: false, client: true },
    paris, reglages: { initialBankroll: 600, currency: 'EUR', initialized: true } });
  await ouvrir(page);
  await seConnecter(page, 'ancien@exemple.fr', 'secret12');
  await voir(page, 'Ton compte contient 25 paris', '#bk-gate');
  assert.equal(await page.evaluate(() => BK.Store.mode + '/' + BK.Store.reason), 'device/free');
  await page.click('#bk-gate [data-act=copy]');
  await voir(page, '25 paris copiés sur cet appareil');
  assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 25);
  await voir(page, 'Essai gratuit terminé · 25 paris enregistrés', '#bk-sync');
  await onglet(page, 'set');
  await voir(page, 'Ton abonnement est terminé.', '#bk-abo');
  await voir(page, 'J\'ai payé : actualiser', '#bk-abo');
  await page.click('#bk-abo [data-act=subscribe]');
  assert.equal(await page.getAttribute(PAYWALL, 'data-step'), 'checkout', 'compte connu : paiement direct');
  await page.check(PAYWALL + ' input[name=cgv]');
  await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: T }), page.click(PAYWALL + ' button[type=submit]')]);
  assert.equal(monde.checkouts.length, 1);
});

scenario('onglets : on arrive toujours en haut, même en venant du bas d\'une longue page ; retouché, l\'onglet remonte', async ({ page }) => {
  await ouvrir(page, '#exemple');
  await attendre(page, () => BK.Store.mode === 'demo', null, 'exemple ouvert');
  const hauteur = () => page.evaluate(() => Math.round(window.scrollY)), enBas = () => page.evaluate(() => window.scrollTo(0, 1e5));
  await onglet(page, 'hist');
  for (const vue of ['ana', 'set', 'dash', 'hist']) {
    await enBas();
    assert.ok(await hauteur() > 60, 'assez long pour défiler, avant ' + vue);
    await onglet(page, vue);
    assert.equal(await hauteur(), 0, vue + ' s\'ouvre en haut, tout de suite');
  }
  await enBas();
  await onglet(page, 'hist');
  await attendre(page, () => window.scrollY === 0, null, 'l\'onglet retouché remonte');
});

scenario('déconnexion : un pari noté pendant un envoi part aussi, sans question', async ({ page, monde }) => {
  const c = monde.compte({ email: 'abonne@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(5), resilie: false, client: true },
    paris: [], reglages: { initialBankroll: 300, currency: 'EUR', initialized: true } });
  await ouvrir(page);
  await seConnecter(page, 'abonne@exemple.fr', 'secret12');
  await attendre(page, () => BK.Store.mode === 'cloud', null, 'synchro');
  const questions = [];
  let lacher = null;
  page.on('dialog', d => questions.push(d.message()));
  // Le premier envoi traîne ; un deuxième pari est noté pendant ce temps, puis « Se déconnecter ».
  await page.route('**/api/bankroll', async r => { if (r.request().method() === 'POST' && !lacher) await new Promise(f => { lacher = f; }); await r.fallback(); });
  await ajouterParis(page, 1);
  await attendre(page, () => BK.Store.sync.status === 'saving', null, 'premier envoi parti');
  await ajouterParis(page, 1);
  await onglet(page, 'set');
  await page.click('#bk-abo [data-act=logout]');
  assert.equal(await page.evaluate(() => !!BK.Auth.user), true, 'elle attend que tout soit parti');
  lacher();
  await attendre(page, () => !BK.Auth.user && BK.Store.mode === 'device', null, 'déconnexion');
  assert.deepEqual(questions, []);
  assert.equal(c.paris.size, 2, 'les deux paris sont sur le compte');
});

scenario('accès coupé pendant la session : rien de perdu, essai rétabli, réabonnement proposé', async ({ page, monde }) => {
  const c = monde.compte({ email: 'abonne@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(5), resilie: false, client: true },
    paris: [sim.pari(1), sim.pari(2)], reglages: { initialBankroll: 300, currency: 'EUR', initialized: true } });
  await ouvrir(page);
  await seConnecter(page, 'abonne@exemple.fr', 'secret12');
  await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 2, null, 'synchro');
  // Fin de l'abonnement côté serveur (webhook) pendant que la page est ouverte.
  c.abonnement = { statut: 'canceled', fin: sim.dans(-5), resilie: false, client: true };
  await ajouterParis(page, 1);
  await voir(page, 'Ton abonnement n\'est plus actif', '#bk-gate');
  await voir(page, 'Me réabonner', '#bk-gate');
  assert.equal(await page.evaluate(() => BK.Store.mode + '/' + BK.Store.reason), 'device/lapsed');
  assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 3, 'même le pari pas encore envoyé est gardé');
  await voir(page, 'Essai gratuit : 3/20 paris', '#bk-sync');
  assert.equal(await page.evaluate(() => BK.Caps.acces), false);
});

scenario('retour de Stripe sans payer : message, adresse nettoyée', async ({ page }) => {
  await ouvrir(page, '?abonnement=annule');
  await voir(page, 'Paiement annulé : rien n\'a été prélevé.');
  assert.equal(page.url(), APP);
});

scenario('retour de paiement sans session : connexion demandée, puis activation', async ({ page, monde }) => {
  monde.compte({ email: 'paye@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true } });
  await ouvrir(page, '?abonnement=ok');
  await voir(page, 'Connecte-toi avec le compte qui a payé');
  await page.fill('#bk-modal form[data-form=login] input[name=email]', 'paye@exemple.fr');
  await page.fill('#bk-modal form[data-form=login] input[name=password]', 'secret12');
  await page.click('#bk-modal form[data-form=login] button[type=submit]');
  await voir(page, 'Connecté · abonnement actif ✓');
  await attendre(page, () => BK.Store.mode === 'cloud', null, 'synchro');
});

scenario('compte existant sans accès : connexion depuis l\'offre, retour à l\'offre, paiement', async ({ page, monde }) => {
  monde.compte({ email: 'gratuit@exemple.fr' });
  await ouvrir(page);
  await page.click('#bk-acct');
  await page.click('#bk-modal form[data-form=login] [data-act=subscribe]');
  await voir(page, 'Bankroll Manager · 5 €/mois', '#bk-modal [data-z=mtitle]');
  await page.click(PAYWALL + ' [data-act=paywall-login]');
  await page.fill('#bk-modal form[data-form=login] input[name=email]', 'gratuit@exemple.fr');
  await page.fill('#bk-modal form[data-form=login] input[name=password]', 'secret12');
  await page.click('#bk-modal form[data-form=login] button[type=submit]');
  await attendre(page, () => !!document.querySelector('#bk-modal form[data-form=paywall][data-step=checkout]'), null, 'offre rouverte après connexion');
  await voir(page, 'gratuit@exemple.fr', '#bk-modal');
  await page.check(PAYWALL + ' input[name=cgv]');
  await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: T }), page.click(PAYWALL + ' button[type=submit]')]);
  assert.equal(monde.checkouts.length, 1);
  assert.equal(monde.comptes.length, 1, 'aucun compte en double');
});

scenario('inscription : e-mail déjà inscrit avec un autre mot de passe', async ({ page, monde }) => {
  monde.compte({ email: 'pris@exemple.fr', password: 'autrechose' });
  await ouvrir(page);
  await page.evaluate(() => BK.UI.paywall());
  await page.fill(PAYWALL + ' input[name=email]', 'pris@exemple.fr');
  await page.fill(PAYWALL + ' input[name=password]', 'mauvais12');
  await page.check(PAYWALL + ' input[name=cgv]');
  await page.click(PAYWALL + ' button[type=submit]');
  await voir(page, 'Un compte existe déjà avec cet e-mail', PAYWALL);
  assert.equal(paiements(monde).length, 0);
  assert.equal(await page.evaluate(() => !!BK.Auth.user), false);
  assert.ok(await page.isEnabled(PAYWALL + ' button[type=submit]'), 'bouton réutilisable');
});

scenario('paiement pas encore ouvert : message clair, le compte créé reste connecté', async ({ page, monde }) => {
  monde.paiementOuvert = false;
  await ouvrir(page);
  await page.evaluate(() => BK.UI.paywall());
  await page.fill(PAYWALL + ' input[name=email]', 'tot@exemple.fr');
  await page.fill(PAYWALL + ' input[name=password]', 'motdepasse1');
  await page.check(PAYWALL + ' input[name=cgv]');
  await page.click(PAYWALL + ' button[type=submit]');
  await voir(page, 'L\'abonnement n\'est pas encore ouvert. Réessaie bientôt.', PAYWALL);
  assert.equal(await page.getAttribute(PAYWALL, 'data-step'), 'checkout', 'le formulaire suit le compte créé');
  assert.ok(page.url().startsWith(APP));
  assert.equal(await page.evaluate(() => BK.Store.mode + '/' + !!BK.Auth.user), 'device/true');
});

scenario('essai fini puis « J\'ai déjà un compte » : connexion, l\'offre revient si le compte n\'a pas d\'abonnement', async ({ page, monde }) => {
  monde.compte({ email: 'sansabo@exemple.fr' });
  await ouvrir(page);
  await bankrollDeDepart(page, 100);
  await ajouterParis(page, 20);
  await onglet(page, 'add');
  await page.click('#v-add .paycard [data-act=paywall-login]');
  assert.equal(await page.getAttribute('#bk-modal form[data-form=login]', 'data-suite'), 'abonnement');
  await page.fill('#bk-modal form[data-form=login] input[name=email]', 'sansabo@exemple.fr');
  await page.fill('#bk-modal form[data-form=login] input[name=password]', 'secret12');
  await page.click('#bk-modal form[data-form=login] button[type=submit]');
  await attendre(page, () => !!document.querySelector('#bk-modal form[data-form=paywall][data-step=checkout]'), null, 'offre rouverte après connexion');
  await voir(page, 'sansabo@exemple.fr', '#bk-modal');
});

scenario('abonnement pris entre-temps sur un autre appareil : pas de second paiement', async ({ page, monde }) => {
  const c = monde.compte({ email: 'ailleurs@exemple.fr' });
  await ouvrir(page);
  await seConnecter(page, 'ailleurs@exemple.fr', 'secret12');
  await attendre(page, () => BK.Store.access.connu, null, 'réponse du serveur');
  c.abonnement = { statut: 'active', fin: sim.dans(30), resilie: false, client: true };
  await page.evaluate(() => BK.UI.paywall());
  await page.check(PAYWALL + ' input[name=cgv]');
  await page.click(PAYWALL + ' button[type=submit]');
  await voir(page, 'Ton abonnement est déjà actif.', PAYWALL);
  await attendre(page, () => BK.Store.mode === 'cloud', null, 'synchro après relecture');
  assert.equal(monde.checkouts.length, 0);
});

scenario('deux appareils ouverts : un pari ajouté, réglé ou supprimé sur l\'un arrive sur l\'autre au retour, sans recharger ni perdre ce qui est tapé', async ({ page, monde, appareil }) => {
  const un = sim.pari(1, { selections: [{ event: 'Lens - Lille', pick: 'Lens', sport: 'Football', odds: 2, result: 'pending' }] });
  monde.compte({ email: 'deux@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true }, paris: [un], reglages: { initialBankroll: 400, currency: 'EUR', initialized: true } });
  const tel = page, pc = await appareil();
  for (const p of [tel, pc]) {
    await ouvrir(p); await seConnecter(p, 'deux@exemple.fr', 'secret12');
    await attendre(p, () => BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 1 && BK.Store.sync.status === 'synced', null, 'compte ouvert');
  }
  const lectures = () => monde.requetes.filter(x => x.svc === 'bankroll' && x.methode === 'GET' && !x.programme).length;
  const revenir = (p, tard) => p.evaluate(t => { if (t) BK.Store.luA = 0; document.dispatchEvent(new Event('visibilitychange')); }, tard);
  const parti = p => attendre(p, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoyé');
  // Sur l'ordinateur, un pari est en train d'être écrit.
  await onglet(pc, 'add');
  await pc.click('#v-add .modes [data-mode=manual]');
  const F = '#v-add [data-pane=manual] form';
  await pc.fill(F + ' [data-f=event]', 'Nantes - Brest');
  await pc.fill(F + ' input[name=stake]', '12');
  await tel.evaluate(() => { BK.Store.addBet({ stake: 25, bookmaker: 'Betclic', selections: [{ sport: 'Football', event: 'Metz - Reims', pick: 'Metz', odds: 3 }] }); });
  await parti(tel);
  await revenir(pc, true);
  await attendre(pc, () => BK.Store.state.bets.length === 2, null, 'le pari du téléphone est arrivé');
  await pc.waitForTimeout(150);
  assert.deepEqual([await pc.inputValue(F + ' [data-f=event]'), await pc.inputValue(F + ' input[name=stake]')], ['Nantes - Brest', '12'], 'la saisie en cours reste');
  await onglet(pc, 'hist');
  await voir(pc, 'Metz - Reims', '#v-hist');
  // Lu à l'instant : pas relu à chaque aller-retour. Rien de neuf : l'écran n'est pas redessiné.
  let n = lectures();
  await revenir(pc, false); await pc.waitForTimeout(250);
  assert.equal(lectures(), n);
  await pc.evaluate(() => { document.querySelector('#v-hist [data-act=edit]').dataset.marque = 'oui'; });
  await revenir(pc, true);
  await attendre(pc, () => BK.Store.luA > 0, null, 'relu');
  await pc.waitForTimeout(150);
  assert.equal(lectures(), n + 1);
  assert.equal(await pc.locator('#v-hist [data-marque=oui]').count(), 1, 'rien n\'a été redessiné');
  // Réglé et supprimé sur le téléphone, page de l'ordinateur restée visible : elle reprend la main.
  await tel.evaluate(id => { const S = BK.Store; S.updateBet(id, { status: 'won' }, { manual: true }); S.deleteBet(S.state.bets.find(b => b.id !== id).id); }, un.id);
  await parti(tel);
  await pc.evaluate(() => { BK.Store.luA = 0; window.dispatchEvent(new Event('focus')); });
  await attendre(pc, () => BK.Store.state.bets.length === 1 && BK.Store.state.bets[0].status === 'won', null, 'réglé et supprimé ici aussi');
  // Le réseau manque au retour : l'écran garde ce qu'il montre, sans alarme.
  monde.pannes = 1; n = lectures();
  await revenir(pc, true); await pc.waitForTimeout(300);
  assert.deepEqual(await pc.evaluate(() => [BK.Store.mode, BK.Store.sync.status, BK.Store.state.bets.length]), ['cloud', 'synced', 1]);
  assert.equal(await texte(pc, '#bk-sync'), 'Synchronisé avec ton compte');
});

scenario('« J\'ai payé : actualiser » et paiement pas abouti', async ({ page, monde }) => {
  const c = monde.compte({ email: 'attente@exemple.fr', abonnement: { statut: 'incomplete', fin: null, resilie: false, client: true } });
  await ouvrir(page);
  await seConnecter(page, 'attente@exemple.fr', 'secret12');
  await onglet(page, 'set');
  await voir(page, 'Ton paiement n\'a pas abouti : tu peux réessayer.', '#bk-abo');
  await voir(page, 'S\'abonner · 5 €/mois', '#bk-abo');
  c.abonnement = { statut: 'active', fin: sim.dans(30), resilie: false, client: true };
  await page.click('#bk-abo [data-act=abo-refresh]');
  await voir(page, 'Abonnement actif ✓');
  await attendre(page, () => BK.Store.mode === 'cloud', null, 'synchro');
  await voir(page, 'Abonnement Bankroll Manager ✓', '#bk-abo');
});

scenario('abonné Bankroll : programme tous sports ouvert par défaut, tennis MatchUp réservé à Premium, copie locale au rechargement', async ({ page, monde }) => {
  monde.compte({ email: 'abo@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true },
    paris: [sim.pari(1), sim.pari(2), sim.pari(3)], reglages: { initialBankroll: 400, currency: 'EUR', initialized: true } });
  await ouvrir(page);
  await seConnecter(page, 'abo@exemple.fr', 'secret12');
  await voir(page, 'Connecté · abonnement actif ✓');
  await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 3, null, 'synchro');
  await onglet(page, 'add');
  assert.equal(await page.getAttribute('#v-add [data-act=mode][data-mode=tous]', 'aria-selected'), 'true');
  assert.doesNotMatch(await texte(page, '#v-add [data-act=mode][data-mode=tous]'), /🔒/);
  await page.click('#v-add [data-act=tday][data-day=all]');
  await voir(page, 'Paris SG', '#v-add');
  await page.click('#v-add .modes [data-mode=prog]');
  await voir(page, 'Ton abonnement Bankroll Manager ne comprend pas les données MatchUp.', '#v-add');
  assert.deepEqual(monde.data, [], 'aucune donnée MatchUp');
  assert.ok(monde.requetes.some(r => r.programme), 'programme tous sports lu');
  // Rechargement : les paris s'affichent avant la réponse du serveur.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await attendre(page, () => window.BK && BK.Store && BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 3, null, 'copie locale affichée');
  await attendre(page, () => BK.Store.sync.status === 'synced', null, 'synchro après rechargement');
});

/** Abonné Bankroll connecté, vue « Ajouter » ouverte sur le programme, tous les jours. */
async function abonneProgramme(page, monde, email, o) {
  const c = monde.compte(Object.assign({ email, abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true },
    reglages: { initialBankroll: 1000, currency: 'EUR', initialized: true } }, o));
  await ouvrir(page);
  await seConnecter(page, email, 'secret12');
  await voir(page, 'Connecté · abonnement actif ✓');
  await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte branché');
  await onglet(page, 'add');
  return c;
}
/** Le programme du serveur, un match modifié. */
function programmeAvec(id, modif) {
  return () => sim.matchsTousSports().map(e => (e.id === id ? Object.assign(e, typeof modif === 'function' ? modif(e) : modif) : e));
}

scenario('programme tous sports : une cote touchée, le ticket prêt, la cote suit le marché ; réglé tout seul au score final, CLV relevée', async ({ page, monde }) => {
  const c = await abonneProgramme(page, monde, 'multi@exemple.fr');
  await page.click('#v-add [data-act=tday][data-day=all]');
  await voir(page, 'Paris SG', '#v-add');
  for (const sp of ['Football', 'Basketball', 'Hockey', 'Rugby', 'Tennis', 'MMA']) {
    assert.equal(await page.locator(`#v-add [data-act=tsport][data-s="${sp}"]`).count(), 1, 'puce ' + sp);
  }
  await voir(page, 'Cotes moyennes des bookmakers', '#v-add');
  // Tennis et MMA : les noms sur les boutons ; football : 1 N 2, plus/moins, handicap.
  assert.match(await texte(page, '#v-add [data-act=tpick][data-id="oa:atp-sin-alc"][data-side=A]'), /Jannik Sinner\s*1,85/);
  assert.match(await texte(page, '#v-add [data-act=tpick][data-id="oa:l1-psg-om"][data-side=X]'), /N\s*4,40/);
  assert.match(await texte(page, '#v-add [data-act=tpick][data-id="oa:l1-psg-om"][data-ou=over]'), /Plus 2,5\s*1,80/);
  // Fini : absent ; commencé : rangé à part, replié.
  assert.equal(await page.locator('#v-add [data-id="oa:l1-rcl-fcn"]').count(), 0, 'match fini absent');
  await voir(page, 'Déjà commencés · 1 match', '#v-add');
  assert.equal(await page.isVisible('#v-add [data-act=tpick][data-id="oa:l1-om-ol"][data-side=A]'), false, 'commencé : replié');
  await capture(page, '30-programme-tous-sports', '#v-add .modes');
  // Filtres : sport, puis recherche (mots dans le désordre).
  await page.click('#v-add [data-act=tsport][data-s=Basketball]');
  await voir(page, 'Los Angeles Lakers', '#v-add');
  assert.equal(await page.locator('#v-add [data-act=tpick][data-id="oa:l1-psg-om"]').count(), 0, 'filtré par sport');
  await page.click('#v-add [data-act=tsport][data-s=""]');
  await page.fill('#v-add [data-z=tq]', 'marseille paris');
  await attendre(page, () => document.querySelectorAll('#v-add [data-z=tlist] .mrow.ev').length === 1, null, 'recherche « marseille paris »');
  // Une cote touchée : la ligne du ticket est prête.
  await page.click('#v-add [data-act=tpick][data-id="oa:l1-psg-om"][data-m=h2h][data-side=A]');
  await voir(page, 'Ajouté au ticket');
  const leg = '#bk-slip .leg.ev';
  assert.equal(await page.inputValue(leg + ' [data-f=odds]'), '1,5');
  assert.match(await texte(page, leg + ' .leg-title'), /Paris SG – Marseille/);
  assert.match(await texte(page, leg + ' .leg-ctx'), /Juste prix/);
  // Le marché change : la cote du programme suit, à la ligne du programme.
  await page.selectOption(leg + ' [data-f=type]', 'total');
  await attendre(page, () => document.querySelector('#bk-slip .leg.ev [data-f=odds]').value === '1,8', null, 'cote du « plus de 2,5 »');
  assert.equal(await page.inputValue(leg + ' [data-f=line]'), '2,5');
  await page.selectOption(leg + ' [data-f=ou]', 'under');
  await attendre(page, () => document.querySelector('#bk-slip .leg.ev [data-f=odds]').value === '2', null, 'cote du « moins de 2,5 »');
  await page.selectOption(leg + ' [data-f=ou]', 'over');
  // Sa propre cote : gardée, l'écart au juste prix affiché.
  await page.fill(leg + ' [data-f=odds]', '1,85');
  await page.locator(leg + ' [data-f=odds]').blur();
  await voir(page, 'Ta cote', leg);
  assert.match(await texte(page, leg), /réglé automatiquement/i);
  await page.fill('#bk-slip input[name=stake]', '20');
  await page.selectOption('#bk-slip select[name=bookmaker]', 'Winamax');
  await capture(page, '31-ticket-programme', '#bk-slip');
  await page.click('#bk-slip button[type=submit]');
  await voir(page, 'il se règlera tout seul après le match');
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoi du pari');
  const p = Array.from(c.paris.values())[0];
  assert.equal(p.source, 'prog');
  assert.deepEqual(p.selections[0].mk, { type: 'total', ou: 'over', line: 2.5 });
  assert.equal(p.selections[0].odds, 1.85);
  assert.equal(p.selections[0].ev.id, 'oa:l1-psg-om');
  assert.deepEqual([p.sport, p.competition, p.selections[0].pick], ['Football', 'Ligue 1', 'Plus de 2,5 buts']);
  // Tableau de bord : le pari attend, il se réglera seul.
  await onglet(page, 'dash');
  await voir(page, 'réglé automatiquement au score final', '#v-dash');
  // Le match est joué : 3-1, clôture relevée par le serveur.
  const debut = new Date(Date.now() - 3 * 3600e3).toISOString();
  monde.programme = programmeAvec('oa:l1-psg-om', { start: debut, done: true, score: [3, 1],
    close: { h2h: [1.45, 4.6, 7], tot: { line: 2.5, over: 1.7, under: 2.15 }, pin: [1.5, 4.8, 7.4], n: 6, src: 'fr', at: debut } });
  await page.evaluate(() => { BK.Prog.invalidate(); return BK.App.autoSettle(true); });
  await voir(page, '1 pari réglé automatiquement ✓');
  const b = await page.evaluate(() => { const b = BK.Store.state.bets[0]; return { st: b.status, auto: b.autoSettled, score: b.selections[0].settle.score, clv: BK.Stats.clvOf(b) }; });
  assert.deepEqual([b.st, b.auto, b.score], ['won', true, 'Paris SG 3-1 Marseille']);
  const juste = 1 / ((1 / 1.7) / (1 / 1.7 + 1 / 2.15));
  assert.ok(Math.abs(b.clv - (1.85 / juste - 1)) < 1e-3, 'CLV au juste prix de clôture : ' + b.clv);
  await attendre(page, () => BK.Store.sync.pending === 0 && BK.Store.sync.status === 'synced', null, 'règlement envoyé');
  assert.equal(Array.from(c.paris.values())[0].status, 'won', 'réglé sur le compte aussi');
  await onglet(page, 'hist');
  await sousHist(page, 'fini');
  await page.locator('#v-hist .badge.b-auto').first().waitFor({ state: 'visible', timeout: T });
  await capture(page, '32-regle-au-score-final', '#v-hist');
  // Analyse : le pari compte dans la CLV, sans cote de clôture tapée.
  await onglet(page, 'ana');
  await voir(page, '1 pari avec clôture', '#v-ana');
  // Tes préférés : seulement les sports où il y a des paris (ici un seul, le football).
  const pastilles = () => page.$$eval('#v-ana [data-act=favsport]', b => b.map(x => x.dataset.sport + (x.getAttribute('aria-pressed') === 'true' ? ' ✓' : '')));
  assert.deepEqual(await pastilles(), ['Football ✓']);
  await voir(page, 'il faut au moins 2 paris simples réglés sur le même nom', '#v-ana .favc');
  // Un seul pari, gagnant : le « pire pari » est un gain, donc vert.
  assert.deepEqual(await page.$$eval('#v-ana .kpi', k => k.filter(x => /^(Meilleur|Pire) pari$/i.test(x.querySelector('.kpi-l').innerText.trim()))
    .map(x => x.querySelector('.kpi-v').innerText.trim().replace(/\s+/g, ' ') + ' ' + (x.querySelector('.kpi-v').classList.contains('pos') ? 'vert' : x.querySelector('.kpi-v').classList.contains('neg') ? 'rouge' : 'neutre'))), ['+17 € vert', '+17 € vert']);
  // Un sport joué mais pas encore réglé a sa pastille aussi, avec ce qui viendra.
  await page.evaluate(() => {
    BK.Store.addBet({ eventDate: BK.U.today(), bookmaker: 'Betclic', stake: 10, totalOdds: 1.8, status: 'pending', selections: [{ sport: 'Basketball', comp: 'NBA', event: 'Lakers - Celtics', mk: { type: 'winner', side: 'A' }, odds: 1.8 }] });
    BK.UI.ana();
  });
  assert.deepEqual(await pastilles(), ['Football ✓', 'Basketball']);
  await page.click('#v-ana [data-act=favsport][data-sport=Basketball]');
  assert.deepEqual(await pastilles(), ['Football', 'Basketball ✓']);
  await voir(page, '1 pari en cours', '#v-ana .favc');
  await voir(page, 'tu verras ici ton équipe préférée, ton joueur préféré, ta compétition préférée, ton pari et ton bookmaker préférés', '#v-ana .favc');
});

scenario('programme tous sports : match commencé (live, cote tapée), report suivi, prolongation possible → à vérifier', async ({ page, monde }) => {
  await abonneProgramme(page, monde, 'live@exemple.fr');
  await page.click('#v-add [data-act=tday][data-day=all]');
  await voir(page, 'Déjà commencés · 1 match', '#v-add');
  await page.click('#v-add .started-box summary');
  await page.click('#v-add [data-act=tpick][data-id="oa:l1-om-ol"][data-m=h2h][data-side=A]');
  const leg = '#bk-slip .leg.ev';
  assert.equal(await page.inputValue(leg + ' [data-f=odds]'), '', 'en live : la cote se tape');
  assert.equal(await page.isChecked('#bk-slip input[name=isLive]'), true, 'pari en live coché');
  await page.fill(leg + ' [data-f=odds]', '2,6');
  // Deuxième ligne : un match de NHL (vainqueur, prolongation comprise).
  await page.click('#v-add [data-act=tpick][data-id="oa:nhl-nyr-bos"][data-m=h2h][data-side=B]');
  assert.equal(await page.locator('#bk-slip .leg.ev').count(), 2);
  assert.equal(await page.locator('#bk-slip .leg.ev').nth(1).locator('[data-f=odds]').inputValue(), '1,8');
  await page.fill('#bk-slip input[name=stake]', '10');
  await page.selectOption('#bk-slip select[name=bookmaker]', 'Betclic');
  await page.click('#bk-slip button[type=submit]');
  await voir(page, 'Pari enregistré ✓');
  // Le match de NHL est reporté de 2 jours ; Monaco-Nice finit 1-1… en coupe ? Non : en Ligue 1, réglé.
  monde.programme = () => sim.matchsTousSports().map(e => {
    if (e.id === 'oa:nhl-nyr-bos') return Object.assign(e, { start: new Date(Date.now() + 53 * 3600e3).toISOString() });
    if (e.id === 'oa:l1-om-ol') return Object.assign(e, { done: true, score: [1, 1] });
    return e;
  });
  await page.evaluate(() => { BK.Prog.invalidate(); return BK.App.autoSettle(true); });
  await attendre(page, () => {
    const b = BK.Store.state.bets[0];
    return b && b.selections[0].result === 'lost' && b.selections[1].ev.start > Date.now() + 50 * 3600e3;
  }, null, 'ligne live perdue (1-1), match de NHL reporté');
  const b = await page.evaluate(() => BK.Store.state.bets[0]);
  assert.equal(b.status, 'lost', 'combiné perdu dès la première ligne');
  assert.equal(b.isLive, true);
  assert.equal(await page.evaluate(() => BK.Stats.clvOf(BK.Store.state.bets[0])), null, 'pris en live : pas de CLV');

  // Match de coupe d'Europe en mars (prolongation possible) : à vérifier.
  const mars = '2027-03-10T20:00:00Z';
  await page.evaluate(m => {
    const e = { id: 'oa:cl-mars', sport: 'Football', comp: 'Ligue des champions', key: 'soccer_uefa_champs_league', start: Date.parse(m), day: '2027-03-10', time: '21:00',
      a: 'Real Madrid', b: 'Bayern Munich', odds: { h2h: [2.3, 3.6, 2.9], n: 5, src: 'fr' }, at: '2027-03-09T12:00:00.000Z', closing: null };
    BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', source: 'prog', selections: [{ ev: e, mk: { type: 'res', side: 'A' }, odds: 2.3, result: 'pending' }] });
  }, mars);
  monde.programme = () => sim.matchsTousSports().concat([{ id: 'oa:cl-mars', sport: 'Football', comp: 'Ligue des champions', key: 'soccer_uefa_champs_league',
    start: mars, a: 'Real Madrid', b: 'Bayern Munich', odds: { h2h: [2.3, 3.6, 2.9], n: 5, src: 'fr' }, close: null, done: true, score: [2, 1] }]);
  await page.evaluate(() => { BK.Prog.invalidate(); return BK.App.autoSettle(true); });
  await voir(page, '1 pari à vérifier');
  await onglet(page, 'hist');
  await voir(page, 'prolongation', '#v-hist');
  await capture(page, '33-a-verifier-prolongation', '#v-hist');
});

scenario('programme tous sports : ligne libre reliée au programme ; ancien serveur et panne sans rien casser', async ({ page, monde }) => {
  monde.programme = null;   // serveur d'avant le programme
  await abonneProgramme(page, monde, 'lien@exemple.fr');
  await voir(page, 'Le programme tous sports arrive très bientôt sur ton compte.', '#v-add');
  await page.click('#v-add [data-z=tlist] [data-mode=manual]');
  await voir(page, 'Saisie à la main', '#v-add');
  // Le serveur est mis à jour : la saisie à la main propose de relier la ligne.
  monde.programme = undefined;
  await page.evaluate(() => { BK.Prog.invalidate(); BK.Prog.state.absent = false; return BK.Prog.load(true); });
  await page.click('#v-add .modes [data-mode=tous]');
  await page.click('#v-add .modes [data-mode=manual]');
  const f = '#v-add [data-pane=manual] form';
  await page.selectOption(f + ' [data-f=sport]', 'Football');
  await page.fill(f + ' [data-f=event]', 'Lyon - Lille');
  await page.selectOption(f + ' [data-f=type]', 'res');
  await page.selectOption(f + ' [data-f=side]', 'A');
  await page.fill(f + ' [data-f=odds]', '2,35');
  await page.click(f + ' [data-act=leg-prog]');
  await voir(page, 'Choisir un match du programme', '#bk-feuille');
  assert.equal(await page.inputValue('#bk-feuille [data-z=pq]'), 'Lyon');
  await capture(page, '34-relier-au-programme', '#bk-feuille .bk-mbox', true);
  await page.click('#bk-feuille [data-act=tpick][data-id="oa:l1-ol-losc"][data-side=A]');
  await attendre(page, () => !document.getElementById('bk-feuille'), null, 'fenêtre fermée');
  const leg = f + ' .leg.ev';
  assert.match(await texte(page, leg + ' .leg-title'), /Lyon – Lille/);
  assert.equal(await page.inputValue(leg + ' [data-f=odds]'), '2,35', 'la cote tapée reste');
  await page.fill(f + ' input[name=stake]', '15');
  await page.selectOption(f + ' select[name=bookmaker]', 'Unibet');
  await page.click(f + ' button[type=submit]');
  await attendre(page, () => BK.Store.state.bets.length === 1, null, 'pari enregistré');
  const b = await page.evaluate(() => BK.Store.state.bets[0]);
  assert.deepEqual([b.source, b.selections[0].ev.id, b.selections[0].mk, b.selections[0].odds], ['prog', 'oa:l1-ol-losc', { type: 'res', side: 'A' }, 2.35]);
  // Depuis « Modifier » : le choix du match s'ouvre par-dessus, la saisie en cours reste ; renoncer ne perd rien. (Mauvais jour : le site ne le relie pas tout seul.)
  await page.evaluate(() => { const y = BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', eventDate: BK.U.addDays(BK.U.today(), 9), selections: [{ sport: 'Football', event: 'Arsenal - Chelsea', market: 'Résultat (1N2)', pick: 'Arsenal', odds: 1.9, mk: { type: 'res', side: 'A' } }] }); window.__id = y.id; });
  await onglet(page, 'hist');
  await page.locator('#v-hist .bet-c, #v-hist .hrow, #v-hist [data-act=edit]').first().waitFor({ timeout: T });
  await page.evaluate(() => document.querySelector('#v-hist [data-act=edit][data-id="' + window.__id + '"]').click());
  const g = '#bk-modal form';
  await page.fill(g + ' input[name=stake]', '12,50');
  await page.click(g + ' [data-act=leg-prog]');
  await voir(page, 'Choisir un match du programme', '#bk-feuille');
  await page.click('#bk-feuille [data-act=fclose]');
  assert.equal(await page.inputValue(g + ' input[name=stake]'), '12,50');
  await page.click(g + ' [data-act=leg-prog]');
  await page.click('#bk-feuille [data-act=tpick][data-id="oa:pl-ars-che"][data-side=A]');
  await voir(page, 'Premier League', g + ' .leg.ev');
  assert.deepEqual([await page.inputValue(g + ' input[name=stake]'), await page.inputValue(g + ' .leg.ev [data-f=odds]')], ['12,50', '1,9'], 'mise et cote tapées');
  await page.locator(g + ' button[type=submit]').click();
  await attendre(page, () => { const y = BK.Store.state.bets.find(x => x.id === window.__id); return y.stake === 12.5 && !!y.selections[0].ev; }, null, 'relié depuis « Modifier »');
  // Serveur en panne : la liste reste, un message propose de réessayer.
  monde.programme = () => { throw new Error('panne'); };
  await page.evaluate(() => BK.Prog.load(true));
  await onglet(page, 'add');
  await page.click('#v-add .modes [data-mode=tous]');
  await page.click('#v-add [data-act=tday][data-day=all]');
  await voir(page, 'Programme pas à jour', '#v-add');
  await voir(page, 'Paris SG', '#v-add');
});

scenario('visiteur : photo de ticket lue sur l\'appareil, sans programme MatchUp', async ({ page, ctx, monde }) => {
  // Ticket fabriqué : une page HTML photographiée.
  const t = await ctx.newPage();
  await t.setViewportSize({ width: 520, height: 420 });
  await t.setContent('<body style="margin:0;background:#fff;font:26px Arial;color:#111;padding:26px;line-height:1.6">' +
    '<b style="font-size:32px">Betclic</b><br>Pari simple<br>Lyon - Lens<br>Résultat du match<br>Lyon 1,85<br>Mise 10,00 €<br>Gains potentiels 18,50 €</body>');
  const image = await t.screenshot();
  await t.close();
  await ouvrir(page);
  await bankrollDeDepart(page, 200);
  await onglet(page, 'add');
  await page.click('#v-add .modes [data-mode=ocr]');
  await page.setInputFiles('#v-add [data-z=file]', { name: 'ticket.png', mimeType: 'image/png', buffer: image });
  const carte = page.locator('#v-add .card.detected');
  await carte.waitFor({ state: 'visible', timeout: 60000 });
  const f = '#v-add .card.detected form';
  assert.equal(await page.inputValue(f + ' input[name=stake]'), '10');
  assert.equal(await page.inputValue(f + ' select[name=bookmaker]'), 'Betclic');
  assert.equal(await page.inputValue(f + ' [data-f=odds]'), '1,85');
  assert.equal(await page.locator(f + ' [data-act=leg-link]').count(), 0, 'pas de liaison au programme');
  assert.doesNotMatch(await texte(page, '#v-add .card.detected .hint'), /programme/);
  await page.click(f + ' button[type=submit]');
  await voir(page, 'Pari enregistré', '#v-add');
  await voir(page, 'Essai gratuit : 1/20 paris', '#bk-sync');
  assert.deepEqual(monde.data, [], 'aucune donnée MatchUp');
});

scenario('visiteur : capture d\'un ticket NBA façon appli de bookmaker, sombre, comme la lit un iPhone (canevas sans filtre)', async ({ page, ctx }) => {
  const { ligne, carte, dessin, M } = require('./tickets');
  const t = await ctx.newPage();
  await t.setViewportSize({ width: 390, height: 500 });
  await t.setContent(dessin(
    carte('Simple', ligne('LeBron James + de 24,5', 'Nombre de points du joueur', M, '1,85'), '10,00', '18,50', { cash: '9,20' }) +
    carte('Combiné 2', ligne('Boston Celtics', 'Vainqueur du match', 'Boston Celtics - Miami Heat', '1,45', true) + ligne('+ de 226,5', 'Nombre total de points', 'Denver Nuggets - Phoenix Suns', '1,90', true), '5,00', '13,78', { cote: '2,76', cash: '4,10' }) +
    carte('MyCombi', '<div class="mk">' + M + '</div>' + ligne('Stephen Curry + de 4,5', 'Paniers à 3 points du joueur', '', '', true) + ligne('Los Angeles Lakers', 'Vainqueur du match', '', '', true), '10,00', '45,00', { cote: '4,50' }), true));
  const image = await t.screenshot({ fullPage: true, scale: 'device' });
  await t.close();
  await page.addInitScript(() => { delete CanvasRenderingContext2D.prototype.filter; });
  await ouvrir(page);
  await bankrollDeDepart(page, 200);
  await onglet(page, 'add');
  await page.click('#v-add .modes [data-mode=ocr]');
  await page.setInputFiles('#v-add [data-z=file]', { name: 'nba.png', mimeType: 'image/png', buffer: image });
  await page.locator('#v-add .card.detected').first().waitFor({ state: 'visible', timeout: 60000 });
  const lu = await page.evaluate(() => Array.from(document.querySelectorAll('#v-add .card.detected')).map(c => ({
    mise: c.querySelector('input[name=stake]').value, partiel: c.querySelectorAll('.det-t .badge').length,
    lignes: Array.from(c.querySelectorAll('form .leg')).map(l => ['sport', 'type', 'player', 'side', 'ou', 'line', 'odds'].map(k => { const e = l.querySelector('[data-f=' + k + ']'); return e ? e.value : null; }))
  })));
  assert.deepEqual(lu.map(x => [x.mise, x.partiel, x.lignes.length]), [['10', 0, 1], ['5', 0, 2], ['10', 0, 2]]);
  assert.deepEqual(lu[0].lignes[0].slice(0, 3).concat(lu[0].lignes[0].slice(4)), ['Basketball', 'p_pts', 'LeBron James', 'over', '24,5', '1,85']);
  await capture(page, '36b-ticket-nba-lu', '#v-add .card.detected');
  // Enregistrés tels quels, sans rien retoucher : les trois, d'un geste.
  assert.match(await texte(page, '#v-add [data-z=ocrtous]'), /3 paris lus Tous complets/);
  await page.click('#v-add [data-act=ocr-tous]');
  await voir(page, '3 paris enregistrés ✓', '#bk-toasts');
  await voir(page, '✓ 3 paris enregistrés', '#v-add [data-z=ocrtous]');
  assert.equal(await page.locator('#v-add .card.detected').count(), 0);
  const paris = await page.evaluate(() => BK.Store.state.bets.map(b => [b.betType, b.stake, b.totalOdds, b.selections.map(s => [s.sport, s.event, BK.Markets.describe(s.mk, (BK.Sports.sides(s.event) || [])[0], (BK.Sports.sides(s.event) || [])[1], s.sport).pick].join(' | '))]).sort((a, b) => a[2] - b[2]));
  assert.deepEqual(paris, [
    ['simple', 10, 1.85, ['Basketball | Los Angeles Lakers - Golden State Warriors | LeBron James : plus de 24,5 points']],
    ['combine', 5, 2.76, ['Basketball | Boston Celtics - Miami Heat | Boston Celtics', 'Basketball | Denver Nuggets - Phoenix Suns | Plus de 226,5 points']],
    ['combine', 10, 4.5, ['Basketball | Los Angeles Lakers - Golden State Warriors | Stephen Curry : plus de 4,5 paniers à 3 points', 'Basketball | Los Angeles Lakers - Golden State Warriors | Los Angeles Lakers']]
  ]);
});

scenario('abonné : ticket d\'un match NBA en cours — un seul pari, son match, sa mise ; pas encore de basket sur le site : il le dit, sans bouton « Relier » ; quand il en a, le pari se règle seul', async ({ page, ctx, monde }) => {
  const t = await ctx.newPage(), D = '#v-add .card.detected', f = D + ' form ';
  await t.setViewportSize({ width: 1000, height: 160 });
  await t.setContent(require('./tickets').direct([{ titre: '8.00€ Simple', choix: [['Jalen Green - Plus de 24.5', 'Points']], score: [['TOR Raptors', 8], ['PHX Suns', 12]], ecarte: true, retour: '15.20€', cash: 'Cash Out 7.50€' }], 1000));
  const image = await t.screenshot({ fullPage: true, scale: 'device' });
  await t.close();
  monde.programme = 'jamais';
  const c = await abonneProgramme(page, monde, 'nba@exemple.fr');
  await page.click('#v-add .modes [data-mode=ocr]');
  await page.setInputFiles('#v-add [data-z=file]', { name: 'direct.png', mimeType: 'image/png', buffer: image });
  await page.locator(D).first().waitFor({ state: 'visible', timeout: 60000 });
  assert.deepEqual([await page.locator(D).count(), await page.locator(f + '.leg').count()], [1, 1], 'un seul pari');
  assert.deepEqual(await page.evaluate(q => ['[data-f=sport]', '[data-f=comp]', '[data-f=event]', '[data-f=type]', '[data-f=player]', '[data-f=ou]', '[data-f=line]', '[data-f=odds]', '[name=stake]'].map(k => document.querySelector(q + k).value), f),
    ['Basketball', 'NBA', 'Toronto Raptors - Phoenix Suns', 'p_pts', 'Jalen Green', 'over', '24,5', '', '8']);
  await voir(page, 'Basketball : le site n\'a pas encore ces matchs, il n\'y a rien à relier.', D);
  assert.equal(await page.locator(f + '[data-act=leg-prog], ' + f + '[data-act=add-prog]').count(), 0, 'pas de bouton sans issue');
  await capture(page, '36c-ticket-en-direct', D);
  // La cote n'est pas sur le ticket : elle est demandée, pas inventée.
  await page.selectOption(f + 'select[name=bookmaker]', 'Bet365');
  await page.click(f + 'button[type=submit]');
  await voir(page, 'Indique la cote de ton pari', '#bk-toasts');
  assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 0, 'rien d\'enregistré sans cote');
  await page.fill(f + '[data-f=odds]', '1,90');
  await page.click(f + 'button[type=submit]');
  await attendre(page, () => BK.Store.state.bets.length === 1 && BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'pari noté');
  // Le serveur se met à suivre le basket : le pari déjà noté retrouve son match, puis se règle.
  let fini = false;
  monde.monde = () => [sim.rencontre('basketball', 1, 'NBA', 'Toronto Raptors', 'Phoenix Suns', -1.5, fini ? { st: 'f', score: [101, 110], fiche: { joueurs: [{ n: 'Jalen Green', e: 'B', min: 35, pts: 27, reb: 4, pd: 3, p3: 4 }] } } : { st: 'j' })];
  await page.reload();
  await attendre(page, () => BK.Store.state.bets.length === 1 && !!BK.Store.state.bets[0].selections[0].ev, null, 'match retrouvé');
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'match envoyé au compte');
  fini = true;
  await page.reload();
  await attendre(page, () => BK.Store.state.bets.length === 1 && BK.Store.state.bets[0].status === 'won', null, 'réglé tout seul');
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'résultat envoyé au compte');
  const p = Array.from(c.paris.values())[0];
  assert.deepEqual([p.source, p.stake, p.totalOdds, p.status, p.selections[0].ev.id, p.selections[0].settle.score], ['ocr', 8, 1.9, 'won', 'as:basketball:1', 'Jalen Green : 27 points']);
});

scenario('abonné : photo de ticket reliée toute seule au programme tous sports, réglée au score final', async ({ page, ctx, monde }) => {
  // Ticket Winamax « à l'envers » du programme (Marseille reçoit sur le ticket) ; Paris SG gagne.
  const t = await ctx.newPage();
  await t.setViewportSize({ width: 520, height: 460 });
  await t.setContent('<body style="margin:0;background:#fff;font:26px Arial;color:#111;padding:26px;line-height:1.6">' +
    '<b style="font-size:32px">Winamax</b><br>Pari simple<br>Olympique de Marseille - Paris SG<br>Résultat du match<br>Paris SG 1,52<br>Mise 30,00 €<br>Gains potentiels 45,60 €</body>');
  const image = await t.screenshot();
  await t.close();
  const c = await abonneProgramme(page, monde, 'photo@exemple.fr');
  await attendre(page, () => BK.Prog.state.at > 0 && BK.Prog.state.events.length > 0, null, 'programme lu');
  await page.click('#v-add .modes [data-mode=ocr]');
  await page.setInputFiles('#v-add [data-z=file]', { name: 'ticket.png', mimeType: 'image/png', buffer: image });
  const carte = page.locator('#v-add .card.detected');
  await carte.waitFor({ state: 'visible', timeout: 60000 });
  await voir(page, '1 ligne reliée au programme tous sports', '#v-add .card.detected');
  const f = '#v-add .card.detected form';
  assert.equal(await page.locator(f + ' .leg.ev').count(), 1, 'ligne du programme');
  assert.match(await texte(page, f + ' .leg.ev .leg-title'), /Paris SG – Marseille/);
  assert.equal(await page.inputValue(f + ' .leg.ev [data-f=odds]'), '1,52', 'la cote du ticket, pas la moyenne');
  assert.equal(await page.inputValue(f + ' .leg.ev [data-f=type]'), 'res');
  assert.equal(await page.inputValue(f + ' .leg.ev [data-f=side]'), 'A', 'Paris SG : camp A du programme');
  assert.equal(await page.inputValue(f + ' select[name=bookmaker]'), 'Winamax');
  await capture(page, '35-capture-reliee-au-programme', '#v-add .card.detected');
  await page.click(f + ' button[type=submit]');
  await voir(page, 'il se règlera tout seul après le match');
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoi du pari');
  const p = Array.from(c.paris.values())[0];
  assert.deepEqual([p.source, p.selections[0].ev.id, p.selections[0].mk, p.selections[0].odds, p.stake], ['ocr', 'oa:l1-psg-om', { type: 'res', side: 'A' }, 1.52, 30]);
  // Le match se joue : 2-0.
  monde.programme = programmeAvec('oa:l1-psg-om', { start: new Date(Date.now() - 3 * 3600e3).toISOString(), done: true, score: [2, 0] });
  await page.evaluate(() => { BK.Prog.invalidate(); return BK.App.autoSettle(true); });
  await attendre(page, () => BK.Store.state.bets[0].status === 'won', null, 'ticket réglé au score final');
});

scenario('abonné : capture de « Mes paris » — un pari par ticket, ticket coupé en bas, déjà enregistré, ignorer', async ({ page, ctx, monde }) => {
  // Page d'historique fabriquée : trois tickets entiers (simple, simple, combiné) et un coupé en bas.
  const carte = l => '<div style="background:#f1f1f1;border-radius:12px;padding:10px 18px;margin:0 0 18px">' + l.join('<br>') + '</div>';
  const t = await ctx.newPage();
  await t.setViewportSize({ width: 560, height: 400 });
  await t.setContent('<body style="margin:0;background:#fff;font:26px Arial;color:#111;padding:20px 26px;line-height:1.6">' +
    '<b style="font-size:32px">Winamax</b><br>Mes paris<br>' +
    carte(['Pari simple', 'Olympique de Marseille - Paris SG', 'Résultat du match', 'Paris SG 1,52', 'Mise 30,00 €', 'Gains potentiels 45,60 €']) +
    carte(['Pari simple', 'Lakers - Celtics', 'Vainqueur', 'Celtics 1,75', 'Mise 10,00 €', 'Gains potentiels 17,50 €']) +
    carte(['Combiné', 'Arsenal - Chelsea', 'Résultat du match', 'Arsenal 1,90', 'Real Madrid - Bayern Munich', 'Résultat du match', 'Real Madrid 2,05',
      'Mise 5,00 €', 'Gains potentiels 19,48 €']) +
    carte(['Pari simple', 'Lyon - Lille']) + '</body>');
  const image = await t.screenshot({ fullPage: true });
  await t.close();
  await abonneProgramme(page, monde, 'mesparis@exemple.fr');
  await attendre(page, () => BK.Prog.state.at > 0 && BK.Prog.state.events.length > 0, null, 'programme lu');
  await page.click('#v-add .modes [data-mode=ocr]');
  const lire = async () => {
    await page.evaluate(() => { document.querySelector('#v-add [data-z=ocrres]').innerHTML = ''; });
    await page.setInputFiles('#v-add [data-z=file]', { name: 'mes-paris.png', mimeType: 'image/png', buffer: image });
    await page.locator('#v-add .card.detected').first().waitFor({ state: 'visible', timeout: 90000 });
    return page.evaluate(() => Array.from(document.querySelectorAll('#v-add .card.detected')).map(c => ({
      titre: c.querySelector('.det-t b').textContent,
      badges: Array.from(c.querySelectorAll('.det-t .badge')).map(b => b.textContent),
      mise: c.querySelector('input[name=stake]').value,
      lignes: c.querySelectorAll('form .leg').length, relies: c.querySelectorAll('form .leg.ev').length,
      book: c.querySelector('select[name=bookmaker]').value
    })));
  };
  let lu = await lire();
  assert.deepEqual(lu.map(x => [x.titre, x.mise, x.lignes, x.relies, x.book]), [
    ['Ticket 1/4', '30', 1, 1, 'Winamax'], ['Ticket 2/4', '10', 1, 1, 'Winamax'], ['Ticket 3/4', '5', 2, 2, 'Winamax'], ['Ticket 4/4', '', 1, 1, 'Winamax']
  ], 'un pari par ticket, chaque ligne reliée au programme');
  assert.deepEqual(lu.map(x => x.badges), [[], [], [], ['Ticket coupé']]);
  // Une ligne par ticket : elle dit ce qui manque, et s'ouvre d'un doigt.
  assert.match(await texte(page, '#v-add [data-z=ocrtous]'), /4 paris lus 3 complets, 1 à compléter plus bas/);
  await voir(page, 'Ticket coupé : il manque sa mise', '#v-add .card.detected:nth-child(4) .det-r');
  await page.click('#v-add .card.detected:nth-child(4) .det-r');
  await voir(page, 'complète la mise, ou ignore ce ticket', '#v-add .card.detected:nth-child(4)');
  await capture(page, '36-mes-paris-ticket-coupe', '#v-add .card.detected:nth-child(4)');
  // Le premier est enregistré, le coupé ignoré.
  await page.click('#v-add .card.detected:nth-child(1) .det-r');
  await page.click('#v-add .card.detected:nth-child(1) form button[type=submit]');
  await voir(page, 'Pari enregistré', '#v-add .card.detected:nth-child(1)');
  await page.click('#v-add .card.detected:nth-child(4) form [data-act=cancel]');
  assert.equal(await page.locator('#v-add .card.detected').count(), 3, 'ticket ignoré');
  assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 1);
  // Même capture relue le lendemain : le ticket déjà enregistré est signalé, pas les autres.
  lu = await lire();
  assert.deepEqual(lu.map(x => x.badges), [['Déjà enregistré ?'], [], [], ['Ticket coupé']]);
  assert.match(await texte(page, '#v-add [data-z=ocrtous]'), /2 complets, 1 à compléter plus bas, 1 doublon laissé de côté/);
  await page.click('#v-add .card.detected:nth-child(1) .det-r');
  await voir(page, 'Un pari identique (même match, même mise, même cote) est déjà dans ta liste', '#v-add .card.detected:nth-child(1)');
  await capture(page, '37-mes-paris-deja-enregistre', '#v-add .card.detected:nth-child(1) .det-h');
});

scenario('jeu responsable : « se refaire » signalé à la saisie, carte Discipline, pause choisie (programme et cotes masqués)', async ({ page, monde }) => {
  // Paris : jour de Paris, comme le site.
  const jour = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + d * 864e5));
  const paris = [];
  for (let i = 0; i < 13; i++) paris.push(sim.pari(i, { eventDate: jour(-30 + i), stake: 10, status: i % 2 ? 'won' : 'lost' }));
  paris.push(sim.pari(13, { eventDate: jour(-16), stake: 30, status: 'lost' }));              // juste après une perte, trois fois la mise
  paris.push(sim.pari(14, { eventDate: jour(0), stake: 10, status: 'lost' }), sim.pari(15, { eventDate: jour(0), stake: 10, status: 'lost' }));
  const c = await abonneProgramme(page, monde, 'pause@exemple.fr', { paris });
  await attendre(page, () => BK.Store.state.bets.length === 16, null, 'paris du compte');
  // Saisie à la main : 25 € juste après 20 € perdus aujourd'hui.
  await page.click('#v-add .modes [data-mode=manual]');
  const f = '#v-add [data-pane=manual] form';
  await page.fill(f + ' input[name=stake]', '25');
  await voir(page, 'Tu as perdu 20,00 € depuis hier, et cette mise fait 2,5 fois ta mise habituelle (10,00 €)', f);
  await capture(page, '38-se-refaire', f + ' [data-z=aid]');
  await page.fill(f + ' input[name=stake]', '15');
  assert.equal(await page.locator(f + ' .warnline.chase').count(), 0, 'mise ordinaire : rien');
  // Analyse : la carte Discipline.
  await onglet(page, 'ana');
  await sousOnglet(page, 'disc');
  const disc = await texte(page, '#v-ana .disc');
  assert.match(disc, /Mises en hausse après une perte 1 au moins 2 fois ta mise habituelle \(10,00 €\) · −30,00 €, yield −100,0 %/i);
  assert.match(disc, /Mise après une perte 12,22 € après un gain : 10,00 € \(× 1,22\)/i);
  await capture(page, '39-discipline', '#v-ana .disc');
  // Réglages : pause de 7 jours, confirmée.
  await onglet(page, 'set');
  await page.click('#v-set .pauserow [data-act=pause][data-j="7"]');
  await voir(page, 'Elle ne s\'arrête pas avant la fin', '#bk-modal');
  await page.click('#bk-modal [data-act=pause-ok]');
  await voir(page, 'Bravo de t\'écouter');
  await attendre(page, () => !!BK.Store.pause(), null, 'pause commencée');
  const fin = await page.evaluate(() => BK.Store.pause().fin);
  assert.ok(Math.abs(Date.parse(fin) - Date.now() - 7 * 864e5) < 60e3, 'sept jours');
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'pause envoyée au compte');
  assert.equal(c.reglages.pauseUntil, fin, 'la pause suit le compte (autres appareils)');
  await onglet(page, 'dash');
  await voir(page, 'En pause jusqu\'au', '#v-dash .alert.pause');
  // Ajout : écran de pause, ni programme ni cotes.
  await onglet(page, 'add');
  await voir(page, 'Tu es en pause jusqu\'au', '#v-add');
  assert.equal(await page.isVisible('#v-add .modes'), false, 'pas de choix de mode');
  assert.equal(await page.locator('#v-add .plist .ob:visible, #v-add .mrow:visible').count(), 0, 'aucune cote');
  await capture(page, '40-pause', '#v-add');
  await page.click('#v-add [data-act=pause-note]');
  await voir(page, 'tu notes un pari déjà placé', '#v-add');
  assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('#v-add .modes [data-act=mode]')).filter(b => !b.hidden).map(b => b.dataset.mode)), ['ocr', 'manual']);
  assert.equal(await page.isVisible('#v-add [data-pane=manual] form'), true);
  assert.equal(await page.locator('#v-add [data-pane=manual] [data-act=add-prog], #v-add [data-pane=manual] [data-act=leg-prog]').count(), 0, 'pas de programme à relier');
  // Rechargée : toujours en pause.
  await page.reload();
  await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte rebranché');
  await onglet(page, 'add');
  await voir(page, 'Tu es en pause jusqu\'au', '#v-add');
  // Prolonger : depuis la fin prévue ; pas de bouton pour l'arrêter.
  await onglet(page, 'set');
  await voir(page, 'En pause jusqu\'au', '#v-set .pauserow');
  assert.equal(await page.locator('#v-set .pauserow button').count(), 3);
  await page.click('#v-set .pauserow [data-act=pause][data-j="1"]');
  await voir(page, 'Prolonger ta pause', '#bk-modal');
  await page.click('#bk-modal [data-act=pause-ok]');
  await attendre(page, f => Date.parse(BK.Store.pause().fin) === Date.parse(f) + 864e5, fin, 'prolongée de 24 h');
  // La fin passée : tout revient.
  await page.evaluate(() => BK.Store.saveSettings({ pauseUntil: new Date(Date.now() - 1000).toISOString() }));
  await onglet(page, 'add');
  await attendre(page, () => !document.querySelector('#v-add .modes').hidden, null, 'modes de retour');
  assert.equal(await page.isVisible('#v-add .modes [data-mode=tous]'), true);
});

scenario('bilan partageable : image du mois en PNG, montants masqués d\'abord, période au choix ; « exemple fictif » sur l\'exemple', async ({ page, monde }) => {
  const jour = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + d * 864e5));
  const paris = [];
  for (let i = 0; i < 9; i++) paris.push(sim.pari(i, { eventDate: jour(0), stake: 10, totalOdds: i % 3 ? 1.9 : 2.6, status: i % 3 === 2 ? 'lost' : 'won',
    sport: i < 6 ? 'Football' : 'Basketball' }));
  await abonneProgramme(page, monde, 'bilan@exemple.fr', { paris, reglages: { initialBankroll: 500, unitValue: 10, currency: 'EUR', initialized: true } });
  await attendre(page, () => BK.Store.state.bets.length === 9, null, 'paris du compte');
  await onglet(page, 'dash');
  await capture(page, '41a-bilan-bouton', '#v-dash [data-act=bilan]');
  await page.click('#v-dash [data-act=bilan]');
  await voir(page, 'Partager mon bilan', '#bk-modal');
  const etat = () => page.evaluate(() => Object.assign({}, BK.Bilan._etat.dernier));
  let e = await etat();
  assert.equal(e.n, 9);
  assert.equal(e.euros, false, 'montants masqués par défaut');
  assert.equal(e.demo, false);
  assert.equal(await page.getAttribute('#bk-modal [data-b=p][data-k=mois]', 'aria-pressed'), 'true');
  // L'image : 1080 × 1350, la marque en vert en haut à gauche.
  const px = await page.evaluate(() => { const c = document.querySelector('#bk-modal canvas'); return [c.width, c.height].concat(Array.from(c.getContext('2d').getImageData(92, 92, 1, 1).data.slice(0, 3))); });
  assert.deepEqual(px, [1080, 1350, 74, 222, 128]);
  assert.match(await page.getAttribute('#bk-modal canvas', 'aria-label'), /yield \+\d+,\d %. sur 9 paris|yield [+−]\d+,\d\s%\ssur 9 paris/);
  // Téléchargement : un vrai PNG, nommé d'après la période.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#bk-modal [data-b=dl]')]);
  const nom = dl.suggestedFilename();
  assert.match(nom, /^bilan-[a-z]+-\d{4}\.png$/);
  const fichier = await dl.path();
  assert.deepEqual([...fs.readFileSync(fichier).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'signature PNG');
  if (CAPTURES) fs.copyFileSync(fichier, path.join(CAPTURES, '41-bilan-' + (process.env.MOBILE ? 'tel' : 'bureau') + '.png'));
  await capture(page, '41b-bilan-fenetre', '#bk-modal .bk-mbox', true);
  // Montants en euros : l'image change.
  const avant = await page.evaluate(() => document.querySelector('#bk-modal canvas').toDataURL());
  await page.check('#bk-modal [data-z=beur]');
  e = await etat();
  assert.equal(e.euros, true);
  assert.notEqual(await page.evaluate(() => document.querySelector('#bk-modal canvas').toDataURL()), avant);
  // Période trop courte : pas d'image, la raison est dite.
  await page.click('#bk-modal [data-b=p][data-k=mois-1]');
  await voir(page, 'Pas encore 5 paris réglés sur cette période (0)', '#bk-modal');
  assert.equal(await page.isVisible('#bk-modal [data-b=dl]'), false);
  await page.click('#bk-modal [data-b=p][data-k=tout]');
  assert.equal(await page.isVisible('#bk-modal [data-b=dl]'), true);
  await page.click('#bk-modal [data-act=mclose]');
});

scenario('bilan partageable de l\'exemple du visiteur : marqué « Exemple fictif »', async ({ page }) => {
  await ouvrir(page);
  await page.click('#v-dash [data-act=demo]');
  await voir(page, 'Exemple — données fictives', '#bk-sync');
  await page.click('#v-dash [data-act=bilan]');
  await voir(page, 'Partager mon bilan', '#bk-modal');
  const e = await page.evaluate(() => Object.assign({}, BK.Bilan._etat.dernier));
  assert.equal(e.demo, true);
  assert.ok(e.n >= 5, 'assez de paris dans la période choisie');
  // Le badge ambré est dessiné à droite du titre « Yield ».
  const px = await page.evaluate(() => Array.from(document.querySelector('#bk-modal canvas').getContext('2d').getImageData(770, 197, 1, 1).data.slice(0, 3)));
  assert.ok(px[0] > px[2] + 8, 'teinte ambrée : ' + px.join(','));
  if (CAPTURES) await page.evaluate(() => document.querySelector('#bk-modal canvas').toDataURL('image/png'))
    .then(u => fs.writeFileSync(path.join(CAPTURES, '42-bilan-exemple.png'), Buffer.from(u.split(',')[1], 'base64')));
});

scenario('mes bookmakers : soldes réels, dépôt et retrait avec leur effet sur la bankroll, freebet rappelé puis pris par un pari ; suivis par le compte, ancien serveur compris', async ({ page, monde }) => {
  const jour = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(Date.now() + d * 864e5));
  const paris = [
    sim.pari(0, { bookmaker: 'Winamax', stake: 10, status: 'won' }),                      // +9,00
    sim.pari(1, { bookmaker: 'Betclic', stake: 10, status: 'lost' }),                     // −10,00
    sim.pari(2, { bookmaker: 'Winamax', stake: 20, status: 'pending', settledAt: null })  // 20,00 en jeu
  ];
  const c = await abonneProgramme(page, monde, 'soldes@exemple.fr', { paris });
  await attendre(page, () => BK.Store.state.bets.length === 3, null, 'paris du compte');
  const bk = () => page.evaluate(() => BK.Stats.currentBankroll(BK.Store.state));
  assert.equal(await bk(), 999);
  await onglet(page, 'dash');
  // Rien de noté : une invitation, qu'on peut masquer ; « Mes bookmakers » reste dans Réglages.
  await voir(page, 'Suis ton argent site par site', '#v-dash .sold-inv');
  await capture(page, '43-soldes-invitation', '#v-dash .sold-inv');
  await page.click('#v-dash .sold-inv [data-act=soldes-masquer]');
  await voir(page, 'Masqué : « Mes bookmakers » reste dans Réglages.');
  assert.equal(await page.locator('#v-dash .sold-inv').count(), 0);
  await onglet(page, 'set');
  await page.click('#v-set [data-act=soldes]');
  const m = '#bk-modal';
  await voir(page, 'Aucun site suivi pour l\'instant', m);
  // Soldes réels recopiés des sites : l'écart est noté, la bankroll ne bouge pas.
  await page.click(m + ' [data-s=reel]');
  await voir(page, 'Recopie le solde affiché par chaque bookmaker', m);
  await page.fill(m + ' input[name=r][data-book=Winamax]', '300');
  await page.fill(m + ' input[name=r][data-book=Betclic]', '150');
  await page.click(m + ' form[data-sf=reel] button[type=submit]');
  await voir(page, '2 soldes enregistrés ✓');
  assert.equal(await bk(), 999, 'les soldes réels ne changent pas la bankroll');
  const tab = await texte(page, m + ' .sold-tab');
  assert.match(tab, /Winamax 300,00 € 20,00 €/);
  assert.match(tab, /Betclic 150,00 € —/);
  assert.match(tab, /Betclic 150,00 € — Non réparti réserve, autres sites 529,00 € — Bankroll soldes \+ en jeu 999,00 € 20,00 €$/, 'soldes + en jeu = bankroll');
  assert.equal(await page.locator(m + ' .sold-hors').count(), 0);
  // Le même solde redonné : rien à noter.
  await page.click(m + ' [data-s=reel]');
  await page.fill(m + ' input[name=r][data-book=Winamax]', '300');
  await page.click(m + ' form[data-sf=reel] button[type=submit]');
  await voir(page, 'Soldes déjà à jour ✓');
  assert.equal(await page.evaluate(() => BK.Store.state.mvts.length), 2);
  // Dépôt : par défaut, de l'argent de la bankroll posé sur le site ; ou de l'argent en plus.
  await page.click(m + ' [data-s=depot]');
  const fd = m + ' form[data-sf=depot]';
  assert.equal(await page.inputValue(fd + ' select[name=book]'), 'Winamax');
  assert.equal(await page.isChecked(fd + ' input[name=orig][value=placement]'), true);
  await page.fill(fd + ' input[name=montant]', '50');
  assert.equal(await texte(page, fd + ' [data-z=effet]'), 'Ta bankroll ne change pas (999,00 €) : cet argent en faisait déjà partie.');
  await page.fill(fd + ' input[name=montant]', '600');
  assert.match(await texte(page, fd + ' [data-z=effet]'), /C'est plus que ton argent non réparti \(529,00 €\) : si c'est de l'argent en plus, choisis « Argent en plus »/);
  await page.fill(fd + ' input[name=montant]', '50');
  await page.check(fd + ' input[name=orig][value=depot]');
  assert.equal(await texte(page, fd + ' [data-z=effet]'), 'Ta bankroll passe de 999,00 € à 1 049,00 €.');
  // Hors bookmaker : pas de question, c'est de l'argent en plus.
  await page.selectOption(fd + ' select[name=book]', '');
  assert.equal(await page.isVisible(fd + ' [data-z=orig]'), false);
  await page.selectOption(fd + ' select[name=book]', 'Winamax');
  assert.equal(await page.isVisible(fd + ' [data-z=orig]'), true);
  await capture(page, '44-soldes-depot', m + ' .bk-mbox', true);
  await page.click(fd + ' button[type=submit]');
  await voir(page, 'Dépôt noté ✓');
  assert.equal(await bk(), 1049);
  // Retrait : sorti de la bankroll par défaut ; plus que le solde du site, signalé.
  await page.click(m + ' [data-s=retrait]');
  const fr = m + ' form[data-sf=retrait]';
  await page.selectOption(fr + ' select[name=book]', 'Betclic');
  await page.fill(fr + ' input[name=montant]', '200');
  assert.match(await texte(page, fr + ' [data-z=effet]'), /C'est plus que ton solde estimé chez Betclic \(150,00 €\)/);
  await page.fill(fr + ' input[name=montant]', '100');
  assert.equal(await texte(page, fr + ' [data-z=effet]'), 'Ta bankroll passe de 1 049,00 € à 949,00 €.');
  await page.click(fr + ' button[type=submit]');
  await voir(page, 'Retrait noté ✓');
  assert.equal(await bk(), 949);
  // Freebet reçu, valable deux jours.
  await page.click(m + ' [data-s=freebet]');
  const ff = m + ' form[data-sf=freebet]';
  await page.selectOption(ff + ' select[name=book]', 'Winamax');
  await page.fill(ff + ' input[name=montant]', '10');
  await page.fill(ff + ' input[name=expire]', jour(2));
  await page.click(ff + ' button[type=submit]');
  await voir(page, 'Freebet ajouté ✓');
  assert.match(await texte(page, m + ' .mvt:has-text("Freebet Winamax")'), /expire dans 2 jours 10,00 € FB/);
  assert.equal(await bk(), 949, 'un freebet n\'est pas de l\'argent');
  assert.match(await texte(page, m + ' .soldes'), /Argent en plus déposé : 50,00 € · sorti de la bankroll : 100,00 € · net récupéré : 50,00 €/);
  await capture(page, '45-soldes-fenetre', m + ' .bk-mbox', true);
  await page.click(m + ' [data-act=mclose]');
  // Tableau de bord : la carte (revenue : des soldes sont notés) et le rappel du freebet.
  await onglet(page, 'dash');
  await voir(page, 'Freebet Winamax de 10,00 € : expire dans 2 jours.', '#v-dash .alert.fb');
  const carte = await texte(page, '#v-dash .sold-c');
  assert.match(carte, /Winamax 350,00 € 20 € en jeu · 🎁 10 € Betclic 50,00 € Non réparti 529,00 €/);
  assert.match(carte, /🎁 1 freebet à utiliser · 10,00 € — Winamax 10,00 € expire dans 2 jours/);
  await capture(page, '46-soldes-carte', '#v-dash .sold-c');
  // Un pari : le solde du site en aide, une mise qui le dépasse signalée.
  await onglet(page, 'add');
  await page.click('#v-add .modes [data-mode=manual]');
  const f = '#v-add [data-pane=manual] form';
  await page.selectOption(f + ' select[name=bookmaker]', 'Winamax');
  await page.fill(f + ' [data-f=event]', 'PSG - OM');
  await page.selectOption(f + ' [data-f=type]', 'res');
  await page.selectOption(f + ' [data-f=side]', 'A');
  await page.fill(f + ' [data-f=odds]', '2,00');
  await page.fill(f + ' input[name=stake]', '400');
  await voir(page, 'Ta mise dépasse ton solde Winamax (350,00 €)', f);
  assert.match(await texte(page, f + ' [data-z=aid]'), /solde Winamax 350,00 €/);
  await capture(page, '47-soldes-mise', f + ' [data-z=aid]');
  // Freebet coché : celui du portefeuille est proposé ; choisi, il donne la mise.
  await page.fill(f + ' input[name=stake]', '');
  await page.check(f + ' input[name=isFreebet]');
  const fbId = await page.evaluate(() => BK.Soldes.freebets(BK.Store.state).dispo[0].id);
  assert.equal(await page.inputValue(f + ' select[name=fbId]'), fbId, 'le freebet du site, proposé');
  await page.selectOption(f + ' select[name=fbId]', '');
  await page.selectOption(f + ' select[name=fbId]', fbId);
  assert.equal(await page.inputValue(f + ' input[name=stake]'), '10');
  assert.match(await texte(page, f + ' [data-z=aid]'), /^Freebet : rien de ta bankroll en jeu · gain potentiel 10,00 € · solde Winamax 350,00 €$/);
  assert.equal(await page.locator(f + ' .warnline').count(), 0, 'ni solde dépassé ni garde-fou : un freebet ne coûte rien');
  await capture(page, '48-soldes-pari-freebet', f + ' .fbpick');
  await page.click(f + ' button[type=submit]');
  await attendre(page, () => BK.Store.state.bets.length === 4, null, 'pari freebet enregistré');
  const pris = await page.evaluate(() => {
    const o = BK.Soldes.freebets(BK.Store.state), b = BK.Store.state.bets.find(x => x.isFreebet);
    return { dispo: o.dispo.length, utilise: o.utilises.length && o.utilises[0].betId === b.id, solde: BK.Soldes.site(BK.Store.state, 'Winamax').solde };
  });
  assert.deepEqual(pris, { dispo: 0, utilise: true, solde: 350 }, 'freebet utilisé, solde du site intact');
  await onglet(page, 'dash');
  assert.equal(await page.locator('#v-dash .alert.fb').count(), 0, 'plus de rappel');
  // Le compte garde les mouvements à part des paris (serveur du 21/12)…
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'mouvements envoyés');
  assert.equal(Array.from(c.paris.values()).filter(d => d.kind === 'mvt').length, 5);
  const relu = async () => {
    await page.reload();
    await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte rebranché');
    await onglet(page, 'dash');
    return page.evaluate(() => ({ paris: BK.Store.state.bets.length, mvts: BK.Store.state.mvts.length, bk: BK.Stats.currentBankroll(BK.Store.state),
      lignes: document.querySelectorAll('#v-dash .brow').length }));
  };
  assert.deepEqual(await relu(), { paris: 4, mvts: 5, bk: 949, lignes: 4 });
  // … et un serveur d'avant, qui les mêle aux paris, ne trompe pas le site.
  monde.mouvements = false;
  assert.deepEqual(await relu(), { paris: 4, mvts: 5, bk: 949, lignes: 4 });
  // Supprimer un mouvement (confirmé : l'essai accepte les confirmations) : la bankroll suit.
  await page.click('#v-dash .sold-c .card-h [data-act=soldes]');
  await page.click(m + ' .mvt:has-text("Retrait Betclic") [data-s=del]');
  await voir(page, 'Supprimé');
  assert.equal(await bk(), 1049);
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'suppression envoyée');
  assert.equal(Array.from(c.paris.values()).filter(d => d.kind === 'mvt').length, 4);
});

scenario('mes bookmakers dans l\'exemple du visiteur : soldes et freebets fictifs, rien à modifier', async ({ page }) => {
  await ouvrir(page);
  await page.click('#v-dash [data-act=demo]');
  await voir(page, 'Exemple — données fictives', '#bk-sync');
  const v = await page.evaluate(() => { const x = BK.Soldes.vue(BK.Store.state); return { sites: x.sites.map(s => s.nom), somme: +(x.sites.reduce((a, s) => a + s.solde + s.enJeu, 0) + x.horsSites).toFixed(2), total: x.total, fb: x.fb.dispo.length }; });
  assert.deepEqual(v.sites.slice().sort(), ['Betclic', 'PMU', 'Unibet', 'Winamax']);
  assert.ok(Math.abs(v.somme - v.total) < 0.01, 'sites + non réparti = bankroll (au centime) : ' + v.somme + ' / ' + v.total);
  assert.equal(v.fb, 2);
  // Pas de rappel dans l'exemple (aucune alerte n'y est donnée) : la carte dit l'échéance.
  assert.equal(await page.locator('#v-dash .alert').count(), 0);
  assert.match(await texte(page, '#v-dash .sold-c'), /🎁 2 freebets à utiliser · 15,00 € — Unibet 5,00 € expire dans 2 jours/);
  assert.equal(await page.locator('#v-dash .sold-c .row-btns').count(), 0, 'rien à modifier dans l\'exemple');
  await page.click('#v-dash .sold-c .card-h [data-act=soldes]');
  await voir(page, 'Freebets à utiliser', '#bk-modal');
  assert.equal(await page.locator('#bk-modal [data-s]').count(), 0, 'ni formulaire ni suppression');
  await capture(page, '49-soldes-exemple', '#bk-modal .bk-mbox', true);
});

scenario('plusieurs bankrolls : créer, afficher, ranger un pari, vue d\'ensemble, suivies par le compte, supprimer sans rien perdre', async ({ page, monde }) => {
  const paris = [
    sim.pari(0, { bookmaker: 'Winamax', stake: 10, status: 'won' }),   // +9,00
    sim.pari(1, { bookmaker: 'Betclic', stake: 10, status: 'lost' })   // −10,00
  ];
  const c = await abonneProgramme(page, monde, 'bankrolls@exemple.fr', { paris });
  await attendre(page, () => BK.Store.state.bets.length === 2, null, 'paris du compte');
  const m = '#bk-modal';
  // Une seule bankroll : pas de barre ; l'idée attend dans Réglages.
  assert.equal(await page.locator('#bk-scope').isHidden(), true);
  await onglet(page, 'set');
  await voir(page, 'Sépare tes paris : une bankroll par sport, par stratégie ou par tipster', '#bk-bkr');
  await capture(page, '50-bankrolls-idee', '#bk-bkr');
  await page.click('#bk-bkr [data-act=bkr-new]');
  await voir(page, 'Nouvelle bankroll', m);
  await page.fill(m + ' input[name=nom]', 'principale');
  await page.fill(m + ' input[name=initial]', '200');
  await page.click(m + ' form[data-form=bkr] button[type=submit]');
  await voir(page, 'Tu as déjà une bankroll « principale »');
  await page.fill(m + ' input[name=nom]', 'Foot');
  await page.click(m + ' form[data-form=bkr] button[type=submit]');
  await voir(page, '« Foot » créée et affichée ✓');
  const foot = await page.evaluate(() => BK.Store.state.settings.bankrolls[0].id);
  assert.match(await texte(page, '#bk-bkr .bkr-t'), /^Principale départ 1 000 € · 2 paris 999,00 € Modifier Foot départ 200 € · 0 pari 200,00 € Modifier Supprimer$/);
  assert.equal(await page.locator('#bk-scope').isHidden(), true, 'pas de barre dans Réglages');
  // Tableau de bord : la barre, Foot affichée.
  await onglet(page, 'dash');
  assert.equal(await texte(page, '#bk-scope'), 'Principale Foot Vue d\'ensemble');
  assert.equal(await page.getAttribute('#bk-scope [data-bk="' + foot + '"]', 'aria-pressed'), 'true');
  assert.match(await texte(page, '#v-dash .hero'), /^Bankroll · Foot (Privée )?200,00 € Départ 200 €/i);
  // Un pari saisi pendant que Foot est affichée y va ; le % porte sur Foot.
  await onglet(page, 'add');
  await page.click('#v-add .modes [data-mode=manual]');
  const f = '#v-add [data-pane=manual] form';
  assert.equal(await page.inputValue(f + ' select[name=bk]'), foot);
  await page.selectOption(f + ' [data-f=sport]', 'Football');
  await page.fill(f + ' [data-f=event]', 'Lyon - Lille');
  await page.selectOption(f + ' [data-f=type]', 'res');
  await page.selectOption(f + ' [data-f=side]', 'A');
  await page.fill(f + ' [data-f=odds]', '2');
  await page.fill(f + ' input[name=stake]', '20');
  await page.selectOption(f + ' select[name=bookmaker]', 'Unibet');
  await voir(page, '10,00 % de « Foot » (200,00 €)', f + ' [data-z=aid]');
  await page.selectOption(f + ' select[name=bk]', '');
  await voir(page, '2,00 % de « Principale » (999,00 €)', f + ' [data-z=aid]');
  await page.selectOption(f + ' select[name=bk]', foot);
  await capture(page, '51-bankrolls-pari', f + ' .grid3');
  await page.click(f + ' button[type=submit]');
  await attendre(page, () => BK.Store.state.bets.length === 3, null, 'pari enregistré');
  const b = await page.evaluate(() => BK.Store.state.bets.find(x => x.bookmaker === 'Unibet'));
  assert.deepEqual([b.bk, b.bankrollBefore], [foot, 200]);
  await onglet(page, 'dash');
  await page.click('#v-dash [data-act=settle][data-id="' + b.id + '"][data-st=won]');
  await voir(page, '220,00 €', '#v-dash .hero');
  assert.match(await texte(page, '#v-dash .hero'), /^Bankroll · Foot (Privée )?220,00 €/i);
  await capture(page, '52-bankrolls-foot', '#bk-scope');
  // Historique : celui de la bankroll affichée.
  await onglet(page, 'hist');
  await attendre(page, () => document.querySelectorAll('#v-hist .brow').length === 1, null, 'historique de Foot');
  // Vue d'ensemble : la somme, et chaque bankroll ; toucher une ligne l'affiche.
  await onglet(page, 'dash');
  await page.click('#bk-scope [data-bk="*"]');
  await voir(page, 'Toutes tes bankrolls', '#v-dash .hero');
  assert.match(await texte(page, '#v-dash .hero'), /^Toutes tes bankrolls (Privées )?1 219,00 € Départ 1 200 €/i);
  assert.match(await texte(page, '#v-dash .ens-t'), /^(Bankroll )?Actuelle Profit Yield Principale 2 réglés 999,00 € −1,00 € −5,0 % Foot 1 réglé 220,00 € \+20,00 € \+100,0 %$/i);
  assert.deepEqual(await page.$$eval('#v-dash .brow .bkt', l => l.map(x => x.textContent).sort()), ['Foot', 'Principale', 'Principale']);
  await capture(page, '53-bankrolls-ensemble', '#bk-scope');
  await page.click('#v-dash .ens-l[data-bk=""]');
  await voir(page, 'Bankroll · Principale', '#v-dash .hero');
  assert.match(await texte(page, '#v-dash .hero'), /^Bankroll · Principale (Privée )?999,00 €/i);
  assert.equal(await page.locator('#v-dash .bkt').count(), 0, 'nom de bankroll seulement dans la vue d\'ensemble');
  // Dépôt rangé dans une bankroll (Mes bookmakers, depuis Réglages).
  await onglet(page, 'set');
  await page.click('#v-set [data-act=soldes]');
  await page.click(m + ' [data-s=depot]');
  assert.equal(await page.inputValue(m + ' select[name=bk]'), '', 'la bankroll affichée');
  await page.selectOption(m + ' select[name=book]', '');
  await page.fill(m + ' input[name=montant]', '30');
  await page.selectOption(m + ' select[name=bk]', foot);
  await voir(page, '« Foot » passe de 220,00 € à 250,00 €.', m);
  await page.click(m + ' form[data-sf=depot] button[type=submit]');
  await voir(page, 'Dépôt', m + ' .mvt');
  assert.match(await texte(page, m + ' .mvt'), /Foot/);
  await page.click(m + ' [data-act=mclose]');
  // Le compte garde tout : bankrolls dans les réglages, pari et dépôt rangés.
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'envoyé');
  assert.deepEqual(c.reglages.bankrolls.map(x => [x.id, x.nom, x.initial]), [[foot, 'Foot', 200]]);
  assert.equal(c.paris.get(b.id).bk, foot);
  assert.equal(Array.from(c.paris.values()).find(d => d.kind === 'mvt').bk, foot);
  await page.reload();
  await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced', null, 'compte rebranché');
  await onglet(page, 'dash');
  assert.equal(await page.getAttribute('#bk-scope [data-bk=""]', 'aria-pressed'), 'true', 'bankroll affichée gardée sur l\'appareil');
  assert.deepEqual(await page.evaluate(id => [BK.Stats.currentBankroll(BK.Store.vue(id)), BK.Stats.currentBankroll(BK.Store.vue('*'))], foot), [250, 1249]);
  // Réglages : la liste ; supprimer Foot la fond dans la principale.
  await onglet(page, 'set');
  await capture(page, '54-bankrolls-reglages', '#bk-bkr');
  await page.click('#bk-bkr [data-act=bkr-edit][data-bk=""]');
  await page.fill(m + ' input[name=nom]', 'Tennis');
  await page.click(m + ' form[data-form=bkr] button[type=submit]');
  await voir(page, 'Bankroll enregistrée ✓');
  await page.click('#bk-bkr [data-act=bkr-del][data-bk="' + foot + '"]');
  await voir(page, '« Foot » a rejoint « Tennis » ✓');
  assert.deepEqual(await page.evaluate(() => [BK.Store.multi(), BK.Stats.currentBankroll(BK.Store.state), BK.Store.state.settings.initialBankroll]), [false, 1249, 1200]);
  await onglet(page, 'dash');
  await voir(page, 'Bankroll actuelle', '#v-dash .hero');
  assert.equal(await page.locator('#bk-scope').isHidden(), true);
  assert.match(await texte(page, '#v-dash .hero'), /^Bankroll actuelle (Privée )?1 249,00 €/i);
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.sync.pending === 0, null, 'fusion envoyée');
  assert.equal(c.paris.get(b.id).bk, undefined);
  assert.deepEqual([c.reglages.bankrolls, c.reglages.initialBankroll, c.reglages.nomPrincipale], [[], 1200, 'Tennis']);
});

scenario('conditions générales : page servie, même version que celle envoyée au paiement, lisible sur téléphone', async ({ page }) => {
  await ouvrir(page);
  const version = await page.evaluate(() => BK.CONF.CGV);
  assert.equal(await page.getAttribute('.bk-foot a[href="cgv.html"]', 'href'), 'cgv.html');
  await page.evaluate(() => BK.UI.paywall());
  const lien = await page.getAttribute(PAYWALL + ' .cgv a', 'href');
  assert.equal(lien, 'cgv.html');
  await page.goto(SITE + lien, { waitUntil: 'load' });
  await voir(page, 'Conditions générales de vente et mentions légales', 'h1');
  const [a, m, j] = version.split('-');
  const mois = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][+m - 1];
  await voir(page, 'version du ' + (+j) + ' ' + mois + ' ' + a, '.maj');
  await voir(page, 'Tu as 14 jours', '#retractation + p');
  assert.ok(await page.locator('a[href="https://matchup-tennis.fr/mentions-legales"]').count() > 0, 'lien vers l\'éditeur');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'débordement horizontal');
  await capture(page, '09-cgv');
});

scenario('formule annuelle : 39 €/an ou 5 €/mois au choix ; ancien serveur → jamais d\'annuel facturé au mois', async ({ page, monde }) => {
  await ouvrir(page);
  await page.evaluate(() => BK.UI.paywall());
  await voir(page, 'Bankroll Manager · 5 €/mois ou 39 €/an', '#bk-modal [data-z=mtitle]');
  assert.equal(await page.isChecked(PAYWALL + ' input[name=formule][value=annuel]'), true);
  assert.equal(await texte(page, PAYWALL + ' .cta-prix'), '39 €/an');
  await capture(page, '24-offre-annuelle', '#bk-modal .bk-mbox', true);
  await page.check(PAYWALL + ' input[name=formule][value=mensuel]');
  assert.equal(await texte(page, PAYWALL + ' .cta-prix'), '5 €/mois');
  await page.check(PAYWALL + ' input[name=formule][value=annuel]');
  assert.equal(await texte(page, PAYWALL + ' .cta-prix'), '39 €/an');
  // Le serveur ne vend pas encore l'annuel : on le découvre à la création du compte.
  monde.annuel = false;
  await page.fill(PAYWALL + ' input[name=email]', 'annuel@exemple.fr');
  await page.fill(PAYWALL + ' input[name=password]', 'motdepasse1');
  await page.check(PAYWALL + ' input[name=cgv]');
  await page.click(PAYWALL + ' button[type=submit]');
  await voir(page, 'La formule annuelle n\'est pas encore ouverte', PAYWALL);
  assert.equal(monde.checkouts.length, 0, 'aucun paiement ouvert');
  assert.equal(await page.locator(PAYWALL + ' .formules').count(), 0, 'offre repliée sur le mensuel');
  assert.equal(await texte(page, PAYWALL + ' .cta-prix'), '5 €/mois');
  await Promise.all([page.waitForURL(/checkout\.stripe\.com/, { timeout: T }), page.click(PAYWALL + ' button[type=submit]')]);
  assert.equal(monde.checkouts.length, 1);
  assert.equal(monde.checkouts[0].formule, 'mensuel');
  assert.equal(monde.checkouts[0].formuleVendue, 'mensuel');
});

scenario('formule annuelle : abonné annuel, renouvellement annoncé dans le compte', async ({ page, monde }) => {
  monde.compte({ email: 'an@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(200), resilie: false, client: true, formule: 'annuel' },
    reglages: { initialBankroll: 500, currency: 'EUR', initialized: true } });
  await ouvrir(page);
  await seConnecter(page, 'an@exemple.fr', 'secret12');
  await attendre(page, () => BK.Store.mode === 'cloud', null, 'abonné branché');
  await onglet(page, 'set');
  await voir(page, 'Abonnement Bankroll Manager ✓ · formule annuelle, 39 €/an', '#bk-abo');
  await voir(page, 'un e-mail te le rappelle avant', '#bk-abo');
});

scenario('tous sports : saisie guidée par sport, score tapé, tous les paris du match réglés d\'un coup', async ({ page }) => {
  await ouvrir(page);
  await bankrollDeDepart(page, 1000);
  await onglet(page, 'add');
  const f = '#v-add [data-pane=manual] form';
  // Le formulaire suit le sport : marchés du hockey, noms des équipes dans les menus.
  await page.selectOption(f + ' [data-f=sport]', 'Hockey');
  await page.fill(f + ' [data-f=comp]', 'NHL');
  await page.fill(f + ' [data-f=event]', 'Rangers - Bruins');
  await page.selectOption(f + ' [data-f=type]', 'winner');
  assert.match(await texte(page, f + ' [data-f=type]'), /Vainqueur \(prolongation et TAB inclus\)/);
  await page.selectOption(f + ' [data-f=side]', 'A');
  assert.equal(await page.locator(f + ' [data-f=side] option[value=A]').innerText(), 'Rangers');
  await page.fill(f + ' [data-f=odds]', '2,10');
  await page.fill(f + ' input[name=stake]', '10');
  await voir(page, 'Se règle d\'un geste', f);
  await page.click(f + ' button[type=submit]');
  await attendre(page, () => BK.Store.state.bets.length === 1, null, 'pari hockey enregistré');
  const hockey = await page.evaluate(() => BK.Store.state.bets[0]);
  assert.equal(hockey.sport, 'Hockey');
  assert.deepEqual(hockey.selections[0].mk, { type: 'winner', side: 'A' });
  // D'autres paris, dont un combiné foot + NBA saisi « à l'envers » et un marché libre.
  await page.evaluate(() => {
    const t = BK.U.today();
    const add = (sels) => BK.Store.addBet({ stake: 10, bookmaker: 'Betclic', eventDate: t, betDate: t, selections: sels });
    add([{ sport: 'Hockey', comp: 'NHL', event: 'Rangers - Bruins', mk: { type: 'res', side: 'X' }, odds: 4.2 }]);
    add([{ sport: 'Football', comp: 'Ligue 1', event: 'PSG - OM', mk: { type: 'res', side: 'A' }, odds: 1.8 }]);
    add([{ sport: 'Football', comp: 'Ligue 1', event: 'OM - PSG', mk: { type: 'total', ou: 'over', line: 2.5 }, odds: 1.9 },
      { sport: 'Basketball', comp: 'NBA', event: 'Lakers - Celtics', mk: { type: 'hcp', side: 'A', line: -5.5 }, odds: 1.9 }]);
    add([{ sport: 'Football', comp: 'Ligue 1', event: 'PSG - OM', mk: { type: 'other' }, market: 'Premier carton', pick: 'OM', odds: 2.6 }]);
    add([{ sport: 'MMA', comp: 'UFC', event: 'Jones - Aspinall', mk: { type: 'winner', side: 'B' }, odds: 2.5 }]);
  });
  await onglet(page, 'dash');
  await voir(page, 'Saisir les scores · 4 matchs joués', '#v-dash');
  assert.match(await texte(page, '#v-dash .brow:has-text("Combiné") .flag'), /🧩/);
  // Score d'un seul pari : tous les paris de ce match sont concernés.
  const psg = await page.evaluate(() => BK.Store.state.bets.find(b => b.sport === 'Football' && b.selections[0].mk.type === 'res').id);
  await page.click('#v-dash [data-act=score][data-id="' + psg + '"]');
  await voir(page, 'Saisir le score', '#bk-modal [data-z=mtitle]');
  const M = '#bk-modal .scoreform';
  await page.fill(M + ' [data-f=a]', '2');
  await page.fill(M + ' [data-f=b]', '1');
  await voir(page, '3 paris concernés', M);
  assert.match(await texte(page, M + ' [data-z=sum]'), /PSG ✓ Gagné \+8,00 €/);
  assert.match(await texte(page, M + ' [data-z=sum]'), /1 ligne réglée, le reste en attente/);
  assert.match(await texte(page, M + ' [data-z=sum]'), /OM à régler toi-même/);
  await capture(page, '20-score-un-match', '#bk-modal .bk-mbox', true);
  await page.click(M + ' button[type=submit]');
  await voir(page, '1 pari réglé par le score', '#bk-toasts');
  await voir(page, 'Score saisi : 2-1. Marché libre', '#v-dash');
  // Tous les matchs joués d'un coup : égalité au hockey → vainqueur après prolongation.
  await page.click('#v-dash .sc-all');
  await voir(page, 'Saisir les scores', '#bk-modal [data-z=mtitle]');
  const ligne = nom => page.locator(M + ' .sc-m', { hasText: nom });
  await ligne('Lakers').locator('[data-f=a]').fill('110');
  await ligne('Lakers').locator('[data-f=b]').fill('100');
  assert.equal(await ligne('Rangers').locator('.sc-ot').isVisible(), false, 'pas de prolongation sans égalité');
  await ligne('Rangers').locator('[data-f=a]').fill('2');
  await ligne('Rangers').locator('[data-f=b]').fill('2');
  await ligne('Rangers').locator('[data-f=ot]').selectOption('A');
  await ligne('Aspinall').locator('[data-w=B]').click();
  await voir(page, '4 paris concernés', M);
  await voir(page, '2-2 (Rangers après prol./TAB)', M);
  await capture(page, '21-score-plusieurs-matchs', '#bk-modal .bk-mbox', true);
  await page.click(M + ' button[type=submit]');
  await voir(page, '4 paris réglés par le score', '#bk-toasts');
  const fin = await page.evaluate(() => BK.Store.state.bets.map(b => [b.sport, b.status]));
  assert.deepEqual(fin, [['Hockey', 'won'], ['Hockey', 'won'], ['Football', 'won'], ['Multi-sports', 'won'], ['Football', 'pending'], ['MMA', 'won']]);
  const g = await page.evaluate(() => BK.Stats.global(BK.Store.state).profit);
  assert.equal(Math.round(g * 100) / 100, 11 + 32 + 8 + 26.1 + 15);
  // Historique : filtre par sport (un combiné compte pour chacun de ses sports).
  await onglet(page, 'hist');
  assert.deepEqual(await histOnglets(page), ['En cours 1 ✓', 'Terminés 5'], 'un pari à suivre : En cours d\'abord');
  assert.equal(await page.isVisible('#v-hist [data-h=circuit]'), false, 'pas de circuits tennis sans pari MatchUp');
  await sousHist(page, 'fini');
  await page.selectOption('#v-hist [data-h=sport]', 'Hockey');
  assert.deepEqual(await histOnglets(page), ['En cours 0', 'Terminés 2 ✓'], 'les nombres suivent le filtre');
  assert.match(await texte(page, '#v-hist [data-z=count]'), /^2 paris · \+43,00 € Effacer les filtres$/);
  await page.selectOption('#v-hist [data-h=sport]', 'Basketball');
  assert.match(await texte(page, '#v-hist [data-z=count]'), /^1 pari · \+26,10 € Effacer les filtres$/);
  await capture(page, '22-historique-sport');
  // Analyse : calendrier des gains du mois, découpage par compétition.
  await onglet(page, 'ana');
  await sousOnglet(page, 'cal');
  await voir(page, 'Calendrier des gains', '#v-ana');
  assert.match(await texte(page, '#v-ana .cal-sum'), /^Mois \+92,10 € 5 paris 1 jour gagnant · 0 perdant$/);
  assert.equal(await page.locator('#v-ana .cal-d.gain').count(), 1);
  await capture(page, '23-calendrier', '#v-ana .card.cal');
  await sousOnglet(page, 'cuts');
  await page.click('#v-ana [data-act=anatab][data-tab=competition]');
  assert.match(await texte(page, '#v-ana [data-z=classic]'), /NHL 2/);
});

scenario('plusieurs paris à la suite : chacun avec son match, sa mise et son bookmaker (à la main, depuis le programme)', async ({ page, monde }) => {
  await abonneProgramme(page, monde, 'suite@exemple.fr');
  const paris = () => page.evaluate(() => BK.Store.state.bets.map(b => [b.selections.map(s => s.event).join(' + '), b.selections[0].pick, b.stake, b.bookmaker]));
  // Trois tickets pris dans le programme, sans recharger la page.
  await page.click('#v-add [data-act=tday][data-day=all]');
  await voir(page, 'Paris SG', '#v-add');
  const ticket = async (id, side, mise, book, n) => {
    await page.click('#v-add [data-act=tpick][data-id="' + id + '"][data-m=h2h][data-side=' + side + ']');
    await page.locator('#bk-slip .leg.ev').waitFor({ timeout: T });
    assert.equal(await page.locator('#bk-slip .leg.ev').count(), 1, 'un ticket neuf à chaque fois');
    await page.fill('#bk-slip input[name=stake]', mise);
    await page.selectOption('#bk-slip select[name=bookmaker]', book);
    await page.click('#bk-slip button[type=submit]');
    await attendre(page, n => BK.Store.state.bets.length === n && !document.querySelector('#bk-slip .leg'), n, 'ticket ' + n + ' enregistré, puis vidé');
  };
  await ticket('oa:l1-psg-om', 'A', '20', 'Winamax', 1);
  await ticket('oa:atp-sin-alc', 'A', '35', 'Betclic', 2);
  await ticket('oa:l1-psg-om', 'B', '5', 'Unibet', 3);
  assert.deepEqual(await paris(), [
    ['Paris SG - Marseille', 'Paris SG', 20, 'Winamax'], ['Jannik Sinner - Carlos Alcaraz', 'Jannik Sinner', 35, 'Betclic'], ['Paris SG - Marseille', 'Marseille', 5, 'Unibet']]);
  // Puis trois paris tapés à la main.
  await page.click('#v-add .modes [data-mode=manual]');
  const f = '#v-add [data-pane=manual] form';
  const main = async (sport, ev, mise, book, n) => {
    if (sport) await page.selectOption(f + ' [data-f=sport]', sport);
    await page.fill(f + ' [data-f=event]', ev);
    await page.fill(f + ' [data-f=odds]', '1,9');
    await page.fill(f + ' input[name=stake]', mise);
    await page.selectOption(f + ' select[name=bookmaker]', book);
    await page.click(f + ' button[type=submit]');
    await attendre(page, n => BK.Store.state.bets.length === n && !document.querySelector('#v-add [data-pane=manual] [data-f=event]').value, n, 'pari ' + n + ' enregistré, puis formulaire vidé');
  };
  await main('Football', 'Lens - Lille', '10', 'Betclic', 4);
  await main(null, 'Nice - Lyon', '25', 'Winamax', 5);
  await main('Hockey', 'Oilers - Flames', '40', 'PMU', 6);     // aucun des trois n'est au programme : ils restent comme ils sont écrits
  assert.deepEqual((await paris()).slice(3), [['Lens - Lille', 'Lens', 10, 'Betclic'], ['Nice - Lyon', 'Nice', 25, 'Winamax'], ['Oilers - Flames', 'Oilers', 40, 'PMU']]);
  assert.doesNotMatch(await texte(page, '#bk-toasts'), /Ajoute au moins une ligne|Indique ta mise/, 'aucun message d\'erreur');
  // Deux paris modifiés à la suite : chacun garde le sien.
  await onglet(page, 'dash');
  const modifier = async (id, mise) => {
    await page.click('#v-dash [data-act=edit][data-id="' + id + '"]');
    await voir(page, 'Modifier le pari', '#bk-modal [data-z=mtitle]');
    await page.fill('#bk-modal input[name=stake]', mise);
    await page.click('#bk-modal button[type=submit]');
    await page.locator('#bk-modal').waitFor({ state: 'hidden', timeout: T });
  };
  const ids = await page.evaluate(() => BK.Store.state.bets.map(b => b.id));
  await modifier(ids[4], '26');
  await modifier(ids[5], '41');
  await modifier(ids[4], '27');
  assert.deepEqual(await paris(), [
    ['Paris SG - Marseille', 'Paris SG', 20, 'Winamax'], ['Jannik Sinner - Carlos Alcaraz', 'Jannik Sinner', 35, 'Betclic'], ['Paris SG - Marseille', 'Marseille', 5, 'Unibet'],
    ['Lens - Lille', 'Lens', 10, 'Betclic'], ['Nice - Lyon', 'Nice', 27, 'Winamax'], ['Oilers - Flames', 'Oilers', 41, 'PMU']]);
  // Un dépôt commencé, abandonné, puis refait : noté une seule fois.
  for (const fin of ['abandon', 'noté']) {
    await page.evaluate(() => BK.Soldes.ouvrir());
    await page.click('#bk-modal [data-s=depot]');
    await page.fill('#bk-modal [name=montant]', '50');
    if (fin === 'abandon') await page.click('#bk-modal [data-act=mclose]');
    else await page.click('#bk-modal button[type=submit]');
  }
  await voir(page, 'Dépôt noté', '#bk-toasts');
  assert.equal(await page.evaluate(() => BK.Store.state.mvts.filter(m => m.type === 'depot' && m.montant === 50).length), 1, 'un seul dépôt');
});

scenario('paris sur un joueur : saisie guidée, nom suggéré, « Dembélé a marqué ? » règle tout d\'un geste, combinés compris', async ({ page }) => {
  await ouvrir(page);
  await bankrollDeDepart(page, 1000);
  await onglet(page, 'add');
  const f = '#v-add [data-pane=manual] form', sur = v => f + ' [data-act=leg-sur][data-v=' + v + ']';
  const enregistrer = async (cote, n) => {
    await page.fill(f + ' [data-f=odds]', cote);
    await page.fill(f + ' input[name=stake]', '10');
    await page.click(f + ' button[type=submit]');
    await attendre(page, n => BK.Store.state.bets.length === n && !document.querySelector('#v-add [data-pane=manual] [data-f=event]').value, n, 'pari ' + n + ' enregistré, formulaire vidé');
  };
  const dernier = () => page.evaluate(() => { const b = BK.Store.state.bets.slice(-1)[0], s = b.selections[0]; return [b.sport, s.mk, s.market, s.pick]; });
  // Football : le match d'abord ; « Un joueur » donne ses marchés et demande son nom.
  await page.selectOption(f + ' [data-f=sport]', 'Football');
  assert.equal(await page.getAttribute(sur('match'), 'aria-pressed'), 'true');
  assert.equal(await page.locator(f + ' [data-f=type] option[value^=p_]').count(), 0, 'les marchés « joueur » sont de l\'autre côté');
  await page.fill(f + ' [data-f=event]', 'PSG - OM');
  await page.click(sur('joueur'));
  assert.equal(await page.getAttribute(sur('joueur'), 'aria-pressed'), 'true');
  assert.equal(await page.inputValue(f + ' [data-f=type]'), 'p_goal');
  assert.match(await texte(page, f + ' [data-f=type]'), /^Buteur Buteur ou son remplaçant Combiné buteurs Premier buteur Au moins 2 buts d'un joueur Passeur décisif .* Autre pari sur un joueur$/);
  await voir(page, 'Écris le nom du joueur', f);
  await page.fill(f + ' [data-f=odds]', '2,60');
  await page.fill(f + ' input[name=stake]', '10');
  await page.click(f + ' button[type=submit]');
  await voir(page, 'Complète le marché « Buteur » : écris le nom du joueur', '#bk-toasts');
  await page.fill(f + ' [data-f=player]', 'Ousmane Dembélé');
  await voir(page, 'Se règle d\'un geste après le match : tu dis si Ousmane Dembélé a marqué', f);
  await capture(page, '24-joueur-buteur', f);
  // Le nom reste d'un marché à l'autre, et quand on repasse par « Le match ».
  await page.selectOption(f + ' [data-f=type]', 'p_shots');
  assert.equal(await page.inputValue(f + ' [data-f=player]'), 'Ousmane Dembélé');
  await voir(page, 'Ajoute la ligne de ton ticket', f);
  await page.click(sur('match'));
  assert.equal(await page.inputValue(f + ' [data-f=type]'), 'res');
  await page.click(sur('joueur'));
  assert.equal(await page.inputValue(f + ' [data-f=player]'), 'Ousmane Dembélé');
  await page.selectOption(f + ' [data-f=type]', 'p_goal');
  await enregistrer('2,60', 1);
  assert.deepEqual(await dernier(), ['Football', { type: 'p_goal', player: 'Ousmane Dembélé' }, 'Buteur', 'Ousmane Dembélé buteur']);
  // Le joueur déjà joué est proposé dans le même sport.
  await page.selectOption(f + ' [data-f=sport]', 'Football');
  await page.click(sur('joueur'));
  assert.deepEqual(await page.$$eval(f + ' [data-f=player] + datalist option', o => o.map(x => x.value)), ['Ousmane Dembélé']);
  // Basket : un nombre et une ligne ; « 25 ou plus » s'écrit 24,5.
  await page.selectOption(f + ' [data-f=sport]', 'Basketball');
  assert.equal(await page.inputValue(f + ' [data-f=type]'), 'p_pts', 'on reste sur un joueur');
  await page.fill(f + ' [data-f=event]', 'Spurs - Rockets');
  await page.fill(f + ' [data-f=player]', 'Victor Wembanyama');
  await page.fill(f + ' [data-f=line]', '25');
  await voir(page, '25 tout rond : remboursé. Si ton ticket dit « 25 ou plus », écris 24,5.', f);
  await page.fill(f + ' [data-f=line]', '24,5');
  await voir(page, 'tu tapes son nombre de points', f);
  await capture(page, '25-joueur-points', f);
  await enregistrer('1,85', 2);
  assert.deepEqual(await dernier(), ['Basketball', { type: 'p_pts', ou: 'over', line: 24.5, player: 'Victor Wembanyama' }, 'Points d\'un joueur', 'Victor Wembanyama : plus de 24,5 points']);
  // Tennis, MMA… : pas de choix « match ou joueur ».
  await page.selectOption(f + ' [data-f=sport]', 'Tennis');
  assert.equal(await page.locator(f + ' [data-act=leg-sur]').count(), 0);
  // D'autres paris sur les mêmes matchs : le vainqueur, une autre ligne, un combiné, un pari libre sur un joueur.
  await page.evaluate(() => {
    const t = BK.U.today();
    const add = sels => BK.Store.addBet({ stake: 10, bookmaker: 'Betclic', eventDate: t, betDate: t, selections: sels });
    const foot = (mk, odds, ev) => ({ sport: 'Football', comp: 'Ligue 1', event: ev || 'PSG - OM', mk, odds });
    const spurs = (mk, odds) => ({ sport: 'Basketball', comp: 'NBA', event: 'Spurs - Rockets', mk, odds });
    add([foot({ type: 'res', side: 'A' }, 1.8)]);
    add([foot({ type: 'p_goal', player: 'Désiré Doué' }, 3)]);
    add([foot({ type: 'p_goal', player: 'dembele ousmane' }, 2.5, 'OM - PSG'), spurs({ type: 'p_pts', player: 'Victor Wembanyama', ou: 'over', line: 29.5 }, 2.4)]);
    add([spurs({ type: 'p_other', player: 'Victor Wembanyama', texte: 'plus de 3,5 contres' }, 1.9)]);
  });
  await onglet(page, 'dash');
  await voir(page, 'Saisir les scores · 2 matchs joués', '#v-dash');
  const bouton = nom => page.locator('#v-dash .brow', { hasText: nom }).locator('[data-act=score]');
  assert.equal(await bouton('Ousmane Dembélé buteur').innerText(), 'Saisir le résultat');
  assert.equal(await bouton('contres').innerText(), 'Saisir le résultat');
  // Le score seul : il ne dit pas qui a marqué.
  const M = '#bk-modal .scoreform';
  await bouton('Ousmane Dembélé buteur').click();
  await voir(page, 'Saisir le score', '#bk-modal [data-z=mtitle]');
  assert.equal(await page.locator(M + ' .sc-q').count(), 2, 'une question par joueur (« dembele ousmane » est le même)');
  assert.equal((await page.locator(M + ' .sc-qt').first().innerText()), 'Ousmane Dembélé a marqué ?');
  await page.fill(M + ' [data-f=a]', '2');
  await page.fill(M + ' [data-f=b]', '1');
  await voir(page, '4 paris concernés', M);
  await voir(page, 'réponds pour le joueur', M);
  await capture(page, '26-joueur-score', '#bk-modal .bk-mbox', true);
  await page.click(M + ' button[type=submit]');
  await voir(page, '1 pari réglé par le score', '#bk-toasts');
  await voir(page, 'Score final : 2-1. Ousmane Dembélé a marqué ?', '#v-dash');
  // La réponse : le simple et la ligne du combiné (match saisi à l'envers) sont réglés.
  await bouton('Ousmane Dembélé buteur').click();
  await voir(page, 'Saisir le résultat', '#bk-modal [data-z=mtitle]');
  assert.equal(await page.locator(M + ' [data-f=a]').count(), 0, 'le score n\'est plus demandé');
  const q = nom => page.locator(M + ' .sc-q', { hasText: nom });
  await q('Ousmane Dembélé').locator('[data-v=oui]').click();
  await voir(page, '✓ Ousmane Dembélé a marqué', M);
  await voir(page, '2 paris concernés', M);
  assert.match(await texte(page, M + ' [data-z=sum]'), /Ousmane Dembélé buteur ✓ Gagné \+16,00 €/);
  assert.match(await texte(page, M + ' [data-z=sum]'), /1 ligne réglée, le reste en attente/);
  await q('Désiré Doué').locator('[data-v=absent]').click();
  await voir(page, '✓ Désiré Doué n\'a pas joué', M);
  await page.click(M + ' button[type=submit]');
  await voir(page, '2 paris réglés ✓', '#bk-toasts');
  // Un nombre règle toutes les lignes (24,5 et 29,5) ; le pari libre se règle par oui ou non.
  await bouton('Victor Wembanyama : plus de 24,5 points').click();
  await voir(page, 'Victor Wembanyama : combien de points ?', M);
  await q('combien de points').locator('[data-f=n]').fill('douze');
  await voir(page, 'écris juste un nombre', M);
  await q('combien de points').locator('[data-f=n]').fill('27');
  await q('contres').locator('[data-v=non]').click();
  await voir(page, '✓ Victor Wembanyama : 27 points', M);
  await voir(page, '3 paris concernés', M);
  await capture(page, '27-joueur-resultat', '#bk-modal .bk-mbox', true);
  await page.click(M + ' button[type=submit]');
  await voir(page, '3 paris réglés ✓', '#bk-toasts');
  const fin = await page.evaluate(() => BK.Store.state.bets.map(b => [b.selections[0].pick, b.status, b.selections.map(s => s.settle.by + ' ' + s.settle.score).join(' | ')]));
  assert.deepEqual(fin, [
    ['Ousmane Dembélé buteur', 'won', 'joueur Ousmane Dembélé a marqué'],
    ['Victor Wembanyama : plus de 24,5 points', 'won', 'joueur Victor Wembanyama : 27 points'],
    ['PSG', 'won', 'score 2-1'],
    ['Désiré Doué buteur', 'void', 'joueur Désiré Doué n\'a pas joué'],
    ['dembele ousmane buteur', 'lost', 'joueur dembele ousmane a marqué | joueur Victor Wembanyama : 27 points'],
    ['Victor Wembanyama : plus de 3,5 contres', 'lost', 'joueur Victor Wembanyama, « plus de 3,5 contres » : non']]);
  assert.equal(await page.locator('#v-dash .sc-all').count(), 0);
  // Pari modifié : on retrouve le joueur et son marché ; le résultat saisi ne bouge pas.
  await onglet(page, 'hist');
  await sousHist(page, 'fini');
  await page.locator('#v-hist .hrow', { hasText: 'Ousmane Dembélé buteur' }).locator('[data-act=edit]').click();
  await voir(page, 'Modifier le pari', '#bk-modal [data-z=mtitle]');
  const E = '#bk-modal form';
  assert.deepEqual([await page.getAttribute(E + ' [data-act=leg-sur][data-v=joueur]', 'aria-pressed'), await page.inputValue(E + ' [data-f=type]'), await page.inputValue(E + ' [data-f=player]')],
    ['true', 'p_goal', 'Ousmane Dembélé']);
  await page.fill(E + ' input[name=stake]', '12');
  await page.click(E + ' button[type=submit]');
  await page.locator('#bk-modal').waitFor({ state: 'hidden', timeout: T });
  assert.deepEqual(await page.evaluate(() => { const b = BK.Store.state.bets[0]; return [b.stake, b.status, b.selections[0].mk, b.selections[0].settle.score]; }),
    [12, 'won', { type: 'p_goal', player: 'Ousmane Dembélé' }, 'Ousmane Dembélé a marqué']);
  // Un seul Dembélé dans l'analyse, quelle que soit l'écriture.
  await onglet(page, 'ana');
  await page.click('#v-ana [data-act=favsport][data-sport=Basketball]');
  assert.match(await texte(page, '#v-ana [data-z=fav]'), /Joueur préféré .*Victor Wembanyama 2 paris/i);
});

scenario('programme tous sports : pari sur un joueur d\'un match du programme — nom demandé, score rappelé, réglé d\'un geste', async ({ page, monde }) => {
  await abonneProgramme(page, monde, 'buteur@exemple.fr');
  await page.click('#v-add [data-act=tday][data-day=all]');
  await voir(page, 'Paris SG', '#v-add');
  await page.click('#v-add [data-act=tpick][data-id="oa:l1-psg-om"][data-m=h2h][data-side=A]');
  const leg = '#bk-slip .leg.ev';
  await page.locator(leg).waitFor({ timeout: T });
  assert.equal(await page.inputValue(leg + ' [data-f=odds]'), '1,5');
  // « Un joueur » : son nom est demandé, et sa cote (celle du résultat ne vaut rien pour un buteur).
  await page.click(leg + ' [data-act=leg-sur][data-v=joueur]');
  assert.equal(await page.inputValue(leg + ' [data-f=type]'), 'p_goal');
  assert.equal(await page.inputValue(leg + ' [data-f=odds]'), '');
  await voir(page, 'Écris le nom du joueur', leg);
  await page.fill(leg + ' [data-f=player]', 'Ousmane Dembélé');
  await page.fill(leg + ' [data-f=odds]', '2,60');
  await voir(page, 'Se règle d\'un geste après le match : tu dis si Ousmane Dembélé a marqué', leg);
  await page.fill('#bk-slip input[name=stake]', '10');
  await page.selectOption('#bk-slip select[name=bookmaker]', 'Winamax');
  await capture(page, '60-programme-buteur', '#bk-slip');
  await page.click('#bk-slip button[type=submit]');
  await attendre(page, () => BK.Store.state.bets.length === 1, null, 'pari enregistré');
  assert.deepEqual(await page.evaluate(() => { const s = BK.Store.state.bets[0].selections[0]; return [s.ev.id, s.mk, s.pick, s.odds, BK.Prog.regleSeul(s)]; }),
    ['oa:l1-psg-om', { type: 'p_goal', player: 'Ousmane Dembélé' }, 'Ousmane Dembélé buteur', 2.6, false]);
  // Le match se joue, 2-1 : le score est relevé tout seul ; il reste à dire si Dembélé a marqué.
  monde.programme = programmeAvec('oa:l1-psg-om', { start: new Date(Date.now() - 3 * 3600e3).toISOString(), done: true, score: [2, 1] });
  await page.evaluate(() => { BK.Prog.invalidate(); return BK.App.autoSettle(true); });
  await onglet(page, 'dash');
  await voir(page, 'Score final : Paris SG 2-1 Marseille. Ousmane Dembélé a marqué ?', '#v-dash');
  await page.locator('#v-dash .brow', { hasText: 'Ousmane Dembélé buteur' }).locator('[data-act=score]').click();
  const M = '#bk-modal .scoreform';
  assert.equal(await page.locator(M + ' [data-f=a]').count(), 0, 'le score n\'est pas redemandé');
  await page.click(M + ' [data-v=oui]');
  await page.click(M + ' button[type=submit]');
  await voir(page, '1 pari réglé ✓', '#bk-toasts');
  assert.deepEqual(await page.evaluate(() => { const b = BK.Store.state.bets[0]; return [b.status, BK.Stats.betProfit(b)]; }), ['won', 16]);
});

scenario('photo d\'un ticket « MyMatch » : chaque choix sur sa ligne, le buteur reconnu, une seule cote ; réglé par le score et une question', async ({ page, ctx }) => {
  const t = await ctx.newPage();
  await t.setViewportSize({ width: 560, height: 560 });
  await t.setContent('<body style="margin:0;background:#fff;font:26px Arial;color:#111;padding:26px;line-height:1.6">' +
    '<b style="font-size:32px">Winamax</b><br>MyMatch<br>Paris SG - Marseille<br>Résultat : Paris SG<br>Buteur : Ousmane Dembélé<br>Nombre de buts : Plus de 2,5<br>Cote totale 3,40<br>Mise 10,00 €<br>Gains potentiels 34,00 €</body>');
  const image = await t.screenshot();
  await t.close();
  await ouvrir(page);
  await bankrollDeDepart(page, 200);
  await onglet(page, 'add');
  await page.click('#v-add .modes [data-mode=ocr]');
  await page.setInputFiles('#v-add [data-z=file]', { name: 'ticket.png', mimeType: 'image/png', buffer: image });
  await page.locator('#v-add .card.detected').waitFor({ state: 'visible', timeout: 60000 });
  const f = '#v-add .card.detected form';
  assert.deepEqual(await page.$$eval(f + ' .leg', L => L.map(l => ['sport', 'event', 'type', 'player', 'line', 'odds'].map(k => (l.querySelector('[data-f=' + k + ']') || {}).value || ''))), [
    ['Football', 'Paris SG - Marseille', 'res', '', '', ''], ['Football', 'Paris SG - Marseille', 'p_goal', 'Ousmane Dembélé', '', ''], ['Football', 'Paris SG - Marseille', 'total', '', '2,5', '']]);
  assert.deepEqual([await page.inputValue(f + ' input[name=stake]'), await page.inputValue(f + ' select[name=bookmaker]'), await page.inputValue(f + ' input[name=totalOdds]')], ['10', 'Winamax', '3,4']);
  await capture(page, '61-photo-mymatch', '#v-add .card.detected');
  await page.click(f + ' button[type=submit]');
  await voir(page, 'Pari enregistré', '#v-add');
  await onglet(page, 'dash');
  await page.locator('#v-dash [data-act=score]').first().click();
  const M = '#bk-modal .scoreform';
  await page.fill(M + ' [data-f=a]', '3');
  await page.fill(M + ' [data-f=b]', '1');
  await page.click(M + ' [data-v=oui]');
  await page.click(M + ' button[type=submit]');
  await voir(page, '1 pari réglé par le score ✓', '#bk-toasts');
  assert.deepEqual(await page.evaluate(() => { const b = BK.Store.state.bets[0]; return [b.betType, b.status, b.totalOdds, BK.Stats.betProfit(b)]; }), ['combine', 'won', 3.4, 24]);
});

scenario('exemple du visiteur : deux mois tous sports, fictifs, jamais enregistrés', async ({ page }) => {
  await ouvrir(page);
  await page.click('#v-dash [data-act=demo]');
  await voir(page, 'Exemple — données fictives', '#bk-sync');
  const ex = await page.evaluate(() => {
    const S = BK.Store.state, g = BK.Stats.global(S);
    const coherent = S.bets.filter(b => b.selections.some(s => s.settle && s.settle.by === 'score')).every(b => b.selections.every(s => {
      if (!s.settle) return true;
      const sp = s.sport || b.sport, camps = BK.Sports.sides(s.event);
      const txt = s.settle.score, duel = BK.Sports.kind(sp) === 'duel';
      const r = duel ? { winner: txt === 'Nul' ? 'X' : txt.startsWith(camps[0]) ? 'A' : 'B' }
        : (m => ({ a: +m[1], b: +m[2], ot: /après prol/.test(txt) ? (txt.includes('(' + camps[0]) ? 'A' : 'B') : null }))(/^(\d+)-(\d+)/.exec(txt));
      return BK.Settle.evaluateAny(s.mk, r, sp) === s.result;
    }));
    // Un joueur : l'issue colle à ce qu'il a fait (« 31 points », « n'a pas marqué »).
    const joueurs = S.bets.map(b => b.selections[0]).filter(s => s.settle && s.settle.by === 'joueur').map(s => {
      const n = / : (\d+) /.exec(s.settle.score), v = n ? { n: +n[1] } : { oui: !/ n'a pas /.test(s.settle.score) };
      return BK.Settle.evaluatePlayer(s.mk, v) === s.result && BK.Markets.constat(s.mk, v) === s.settle.score;
    });
    return { n: S.bets.length, sports: [...new Set(S.bets.map(b => b.sport))].sort(), yield: g.yield, dd: g.maxDD.pct, clv: g.clvAvg,
      statuts: [...new Set(S.bets.map(b => b.status))].sort(), combines: S.bets.filter(b => b.betType === 'combine').length,
      value: BK.Stats.split(S, 'muValue').find(x => x.key === 'Dans le sens de la value'), coherent, joueurs,
      enregistre: localStorage.getItem('bk_device_v2') };
  });
  assert.equal(ex.n, 60);
  assert.deepEqual(ex.sports, ['Basketball', 'Football', 'Hockey', 'MMA', 'Multi-sports', 'Rugby', 'Tennis']);
  assert.ok(ex.yield > 0 && ex.yield < 6, 'profil modeste : yield ' + ex.yield);
  assert.ok(ex.dd > 8, 'un vrai creux : ' + ex.dd + ' %');
  assert.ok(ex.clv > 0 && ex.clv < 2, 'CLV réaliste : ' + ex.clv);
  assert.deepEqual(ex.statuts, ['cashout', 'lost', 'pending', 'void', 'won']);
  assert.equal(ex.combines, 3);
  assert.ok(ex.value && ex.value.n < 5, 'aucun track record MatchUp fabriqué (moins de 5 paris)');
  assert.ok(ex.coherent, 'chaque issue colle au score affiché');
  assert.deepEqual(ex.joueurs, Array(6).fill(true), 'chaque pari sur un joueur colle à ce qu\'il a fait');
  assert.ok(!ex.enregistre || !JSON.parse(ex.enregistre).bets.length, 'rien d\'enregistré');
  assert.match(await texte(page, '#v-dash'), /Yield \+5,2 % sur 640 € misés/i);
  await capture(page, '26-exemple-tableau-de-bord');
  await onglet(page, 'hist');
  // Historique en deux sous-onglets : en cours d'abord (le prochain match en tête), puis terminés.
  assert.deepEqual(await histOnglets(page), ['En cours 6 ✓', 'Terminés 54']);
  assert.equal(await texte(page, '#v-hist [data-z=count]'), '6 paris en cours · 65,00 € engagés · gain potentiel +58,70 €');
  assert.equal(await page.locator('#v-hist .hrow').count(), 6);
  assert.deepEqual(await page.$$eval('#v-hist .hday', d => d.map(x => x.innerText.trim().toLowerCase())), ['aujourd\'hui', 'demain']);
  assert.equal(await page.isVisible('#v-hist [data-h=status]'), false, 'pas de filtre de résultat pour les paris en cours');
  await capture(page, '55-historique-en-cours');
  await sousHist(page, 'fini');
  assert.equal(await texte(page, '#v-hist [data-z=count]'), '54 paris · +33,48 €');
  assert.equal(await page.locator('#v-hist .hrow').count(), 30, 'par pages de 30');
  await page.click('#v-hist [data-act=more]');
  assert.equal(await page.locator('#v-hist .hrow').count(), 54);
  const sports = await page.$$eval('#v-hist [data-h=sport] option', o => o.map(x => x.textContent));
  assert.ok(sports.length >= 7, 'filtre par sport : ' + sports.join(', '));
  await page.selectOption('#v-hist [data-h=sport]', 'Rugby');
  assert.match(await texte(page, '#v-hist [data-z=count]'), /^6 paris · \+\d+,\d\d € · yield \+\d+,\d % Effacer les filtres$/);
  assert.deepEqual(await histOnglets(page), ['En cours 1', 'Terminés 6 ✓']);
  await page.click('#v-hist [data-act=hreset]');
  assert.equal(await texte(page, '#v-hist [data-z=count]'), '54 paris · +33,48 €');
  assert.equal(await page.inputValue('#v-hist [data-h=sport]'), '');
  // Depuis l'accueil, « Historique → » ouvre les terminés.
  await onglet(page, 'dash');
  await page.click('#v-dash [data-act=go][data-view=hist][data-htab=fini]');
  assert.deepEqual(await histOnglets(page), ['En cours 6', 'Terminés 54 ✓']);
  await onglet(page, 'ana');
  // Analyse en sous-onglets : le résumé d'abord, un seul sous-onglet affiché à la fois.
  assert.deepEqual(await page.$$eval('#v-ana [data-act=anav]', b => b.map(x => x.textContent + (x.getAttribute('aria-selected') === 'true' ? ' ✓' : ''))),
    ['Résumé ✓', 'Profil', 'Discipline', 'Calendrier', 'Découpages', 'MatchUp']);
  await voir(page, 'Profit factor', '#v-ana');
  assert.equal(await page.locator('#v-ana .card.cal, #v-ana [data-z=classic], #v-ana canvas').count(), 0, 'rien des autres sous-onglets');
  // Aucun texte coupé dans les tuiles (nom du pire pari, clôture battue…).
  assert.deepEqual(await page.$$eval('#v-ana .kpi-s', x => x.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.innerText)), []);
  assert.match(await texte(page, '#v-ana .kpis'), /CLV moyen .*?clôture battue \d+ % · \d+ paris/i);
  // Tes préférés, sport par sport (paris simples réglés), avec le mot de chaque sport.
  assert.deepEqual(await page.$$eval('#v-ana [data-act=favsport]', b => b.map(x => x.dataset.sport)), ['Football', 'Tennis', 'Basketball', 'Rugby', 'Hockey', 'MMA']);
  // Sur téléphone, une ligne par préféré : le « · » entre nombre et montant n'y est pas.
  const fav = async () => texte(page, '#v-ana [data-z=fav]');
  // Les chiffres du sport choisi tiennent sur une ligne, même avec un nom long.
  for (const sp of ['Basketball', 'Football']) {
    await page.click('#v-ana [data-act=favsport][data-sport=' + sp + ']');
    assert.ok(await page.$eval('#v-ana .fav-h', e => e.offsetHeight) < 34, sp + ' : ses chiffres sur une ligne');
  }
  // Téléphone : une pastille touchée alors qu'elle est à moitié cachée se place en entier à l'écran, et y est encore en revenant.
  const entiere = sel => page.waitForFunction(s => {
    const r = document.querySelector('#v-ana .tabs2'), b = r.querySelector(s + '[aria-pressed="true"]');
    if (!b) return false;
    const x = r.getBoundingClientRect(), y = b.getBoundingClientRect();
    return y.left >= Math.max(x.left, 0) && y.right <= Math.min(x.right, innerWidth);
  }, sel, { timeout: T }).catch(() => { throw new Error('pastille coupée ou pas choisie : ' + sel); });
  const toucher = sel => page.$eval('#v-ana ' + sel, b => b.click()); // sans le défilement automatique de Playwright
  await toucher('[data-act=favsport][data-sport=MMA]');
  await entiere('[data-sport=MMA]');
  await onglet(page, 'dash');
  await onglet(page, 'ana');
  await entiere('[data-sport=MMA]');
  await sousOnglet(page, 'cuts');
  await toucher('[data-act=anatab][data-tab=weekday]');
  await entiere('[data-tab=weekday]');
  await toucher('[data-act=anatab][data-tab=bookmaker]');
  await entiere('[data-tab=bookmaker]');
  await sousOnglet(page, 'resume');
  await toucher('[data-act=favsport][data-sport=Football]');
  await entiere('[data-sport=Football]');
  // Une pastille déjà entière à l'écran : on la choisit, la rangée ne bouge pas sous le doigt.
  const rangee = await page.$eval('#v-ana .favc .tabs2', r => {
    const x = r.getBoundingClientRect(), avant = r.scrollLeft;
    const b = [...r.children].find(e => { const y = e.getBoundingClientRect(); return e.getAttribute('aria-pressed') === 'false' && y.left >= x.left + 28 && y.right <= x.right - 28; });
    if (b) b.click();
    return { vue: !!b, avant, apres: r.scrollLeft, choisie: b && b.getAttribute('aria-pressed') };
  });
  assert.ok(rangee.vue, 'une autre pastille entière à l\'écran');
  assert.deepEqual([rangee.apres, rangee.choisie], [rangee.avant, 'true']);
  await toucher('[data-act=favsport][data-sport=Football]');
  // PSG est le préféré et celui qui rapporte le plus : dit sur sa case, pas en double.
  assert.match(await fav(), /Équipe préférée (?:· )?te rapporte le plus Paris Saint-Germain 3 paris (?:· )?\+13 €/i);
  // Un sport collectif a aussi ses joueurs, à part des équipes.
  assert.match(await fav(), /Joueur préféré Ousmane Dembélé 3 paris (?:· )?\+1 €/i);
  assert.match(await fav(), /Compétition préférée Ligue 1 10 paris/i);
  assert.match(await fav(), /Te coûte le plus Real Madrid 2 paris (?:· )?−25 €/i);
  assert.equal(await page.$$eval('#v-ana .fav-l', x => x.filter(e => /^Te rapporte le plus$/i.test(e.innerText.trim())).length), 0, 'pas deux fois le même nom (PSG est déjà le préféré)');
  await capture(page, '56-exemple-preferes', '#v-ana .favc');
  await page.click('#v-ana [data-act=favsport][data-sport=Basketball]');
  assert.match(await fav(), /Joueur préféré (?:· )?te coûte le plus Victor Wembanyama 2 paris (?:· )?−6 €/i, 'des équipes et des joueurs, celui qui coûte le plus');
  await page.click('#v-ana [data-act=favsport][data-sport=Tennis]');
  assert.match(await fav(), /Joueur préféré Jannik Sinner 2 paris/i);
  assert.match(await fav(), /Tournoi préféré Swiss Indoors Basel 3 paris/i);
  assert.match(await fav(), /Te coûte le plus Ugo Humbert 2 paris (?:· )?−20 €/i);
  await page.click('#v-ana [data-act=favsport][data-sport=MMA]');
  assert.match(await fav(), /Organisation préférée UFC 2 paris/i);
  await page.click('#v-ana [data-act=favsport][data-sport=Hockey]');
  assert.doesNotMatch(await fav(), /préférée? (Toronto|Edmonton)/i, 'aucune équipe jouée deux fois');
  await sousOnglet(page, 'cuts');
  assert.equal(await page.locator('#v-ana .kpis').count(), 0, 'le résumé laisse la place');
  await page.click('#v-ana [data-act=anatab][data-tab=sport]');
  for (const sp of ['Football', 'Tennis', 'Basketball', 'Rugby']) await voir(page, sp, '#v-ana [data-z=classic]');
  await capture(page, '27-exemple-analyse-sport', '#v-ana [data-z=classic]');
  // Au clavier : les flèches passent d'un sous-onglet à l'autre.
  await page.focus('#v-ana [data-act=anav][data-v=cuts]');
  await page.keyboard.press('ArrowRight');
  await page.locator('#v-ana [data-act=anav][data-v=mu][aria-selected=true]').waitFor({ timeout: T });
  await voir(page, 'Lecture MatchUp', '#v-ana');
  // Lecture MatchUp : un découpage à la fois, choisi par pastille.
  assert.equal(await page.locator('#v-ana .mu-t').count(), 1);
  await page.click('#v-ana [data-act=mufam][data-f=lieu]');
  await page.click('#v-ana [data-act=mutab][data-tab=muSurface]');
  assert.equal(await texte(page, '#v-ana .mu-t'), 'Surface');
  assert.match(await texte(page, '#v-ana [data-z=mu]'), /Dur/);
  // Le sous-onglet choisi reste choisi quand on revient à l'Analyse.
  await onglet(page, 'dash');
  await onglet(page, 'ana');
  assert.equal(await texte(page, '#v-ana .mu-t'), 'Surface');
  await sousOnglet(page, 'resume');
  // Fin de l'exemple : retour à un site vide, rien n'a été gardé.
  await page.click('#bk-gate [data-act=demo-stop]');
  await attendre(page, () => BK.Store.mode === 'device' && BK.Store.state.bets.length === 0, null, 'retour au site vide');
});

scenario('tes préférés : une case ouvre l\'analyse de tout l\'axe ; de là, un bouton mène à ses paris dans l\'historique', async ({ page }) => {
  const D = '#bk-modal .fd', titre = () => texte(page, '#bk-modal [data-z=mtitle]');
  /** Les noms de la liste ; seulement ceux qui sont ouverts avec « .on ». */
  const noms = s => page.$$eval(D + ' .fd-i' + (s || '') + ' .srow-k', x => x.map(e => e.innerText.trim()));
  const ligne = nom => page.locator(D + ' .fd-i', { has: page.locator('.srow-k', { hasText: nom }) });
  /** Une rangée d'onglets ou de pastilles (✓ : le choix en cours). */
  const rangee = act => page.$$eval(D + ' [data-act=' + act + ']', b => b.map(x => x.innerText.trim() + ((x.getAttribute('aria-selected') || x.getAttribute('aria-pressed')) === 'true' ? ' ✓' : '')));
  const panneau = async nom => (await ligne(nom).locator('.fd-p').innerText()).replace(/\s+/g, ' ').trim();
  const fermee = () => attendre(page, () => document.getElementById('bk-modal').hidden, null, 'fenêtre fermée');
  await ouvrir(page);
  await page.click('#v-dash [data-act=demo]');
  await onglet(page, 'ana');

  // « Pari préféré » : l'analyse par type de pari, par-dessus l'onglet ; le type touché en tête, ouvert.
  await page.click('#v-ana [data-act=favsport][data-sport=Football]');
  assert.equal(await page.locator('#v-ana .fav').count(), await page.locator('#v-ana button.fav').count(), 'chaque case s\'ouvre');
  await page.click('#v-ana .fav[data-axe=market]');
  assert.equal(await titre(), 'Tes types de paris ⚽ Football · 22 paris simples · 9 types');
  assert.ok(await page.isVisible('#v-ana') && !(await page.isVisible('#v-hist')), 'l\'historique ne s\'ouvre pas');
  // Cinq onglets sur la même ligne : « Types de paris » s'écrit « Types » sur téléphone.
  const types = MOBILE ? 'Types' : 'Types de paris';
  assert.deepEqual(await rangee('fdaxe'), ['Équipes', 'Joueurs', 'Compétitions', types + ' ✓', 'Bookmakers']);
  assert.ok(await page.$eval(D + ' .anav', n => n.scrollWidth <= n.clientWidth + 1), 'les cinq onglets tiennent sans faire glisser');
  assert.deepEqual(await rangee('fdtri'), ['Les plus joués ✓', 'Te rapportent', 'Te coûtent']);
  assert.deepEqual(await noms(), ['Résultat (1N2)', 'Nombre de buts', 'Handicap asiatique', 'Les deux équipes marquent', 'Buteur', 'Double chance', 'Buts d\'une équipe', 'Remboursé si match nul', 'Tirs cadrés d\'un joueur']);
  assert.deepEqual(await noms('.on'), ['Résultat (1N2)']);
  assert.match(await panneau('Résultat (1N2)'), new RegExp('^Gagnés 3/5 Réussite 60 % Cote moy\\. 2,1[78] Mise moy\\. 13,33 € Derniers paris P P C G G G ' +
    'Ce que tu joues 3 sur 6 Paris Saint-Germain 1 pari \\+11 € Marseille 1 pari \\+6 € Lyon 1 pari −10 € ' +
    'Compétitions Ligue 1 4 paris \\+19 € Ligue des champions 1 pari −15 € Premier League 1 pari \\+13 € Voir ces 6 paris dans l\'historique$', 'i'));
  await capture(page, '57-exemple-types-de-paris', D);

  // Un autre nom s'ouvre sur place, le premier se referme ; un pari seul se montre lui-même.
  await ligne('Double chance').locator('[data-act=fdl]').click();
  assert.deepEqual(await noms('.on'), ['Résultat (1N2)', 'Double chance']);
  assert.match(await panneau('Double chance'), /^Gagnés 0\/1 Réussite — Cote moy\. 1,30 Mise moy\. 20,00 € .*Ligue 1.* −20,00 € .*Perdu Voir ce pari dans l'historique$/);
  await ligne('Résultat (1N2)').locator('[data-act=fdl]').click();
  assert.deepEqual(await noms('.on'), ['Double chance']);
  assert.equal(await ligne('Résultat (1N2)').locator('[data-act=fdl]').getAttribute('aria-expanded'), 'false');

  // Classer : ce qui rapporte, ce qui coûte ; un type joué une seule fois après les autres, même s'il coûte plus.
  await page.click(D + ' [data-act=fdtri][data-v=best]');
  assert.deepEqual(await noms(), ['Les deux équipes marquent', 'Résultat (1N2)', 'Handicap asiatique', 'Buteur']);
  await page.click(D + ' [data-act=fdtri][data-v=worst]');
  assert.deepEqual(await noms(), ['Nombre de buts', 'Double chance', 'Buts d\'une équipe', 'Remboursé si match nul', 'Tirs cadrés d\'un joueur']);
  assert.match(await texte(page, D + ' .fd-sep'), /^Joués une seule fois$/i);
  // Longue liste : le titre et la croix restent à l'écran.
  await page.$eval('#bk-modal', m => m.scrollTo({ top: m.scrollHeight, behavior: 'instant' }));
  const croix = await page.locator('#bk-modal [data-act=mclose]').boundingBox();
  assert.ok(croix.y >= 0 && croix.y < 100, 'croix à l\'écran : ' + JSON.stringify(croix));

  // Les autres axes du sport, sans refermer (à la souris, puis au clavier) : le classement choisi reste.
  await page.click(D + ' [data-act=fdaxe][data-v=who]');
  assert.equal(await titre(), 'Tes équipes ⚽ Football · 11 paris simples · 7 équipes');
  assert.deepEqual([await rangee('fdtri'), await noms()], [['Les plus jouées', 'Te rapportent', 'Te coûtent ✓'], ['Real Madrid', 'Marseille', 'Atlético Madrid', 'Lyon']]);
  await page.focus(D + ' [data-act=fdaxe][data-v=who]');
  await page.keyboard.press('ArrowRight');
  assert.equal(await titre(), 'Tes joueurs ⚽ Football · 3 paris simples · 1 joueur');
  await page.keyboard.press('ArrowRight');
  assert.equal(await titre(), 'Tes compétitions ⚽ Football · 22 paris simples · 6 compétitions');
  await page.click(D + ' [data-act=fdtri][data-v=n]');
  assert.deepEqual((await noms()).slice(0, 2), ['Ligue 1', 'Ligue des champions']);
  assert.match(await panneau('Ligue 1'), /^Gagnés 4\/9 Réussite 44 % Cote moy\. 1,9[89] Mise moy\. 12,50 € Derniers paris G [GP] [GP] P C G P P [GP] [GP] Types de paris 3 sur 6 .* Équipes 3 sur 4 Marseille 2 paris −14 € Paris Saint-Germain 2 paris \+23 € Lille 1 pari \+14 € Voir ces 10 paris/i);
  // Fermée au clavier : de retour sur la case d'où l'on vient.
  await page.keyboard.press('Escape');
  await fermee();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.axe), 'market');

  // « Te coûte le plus » : la même analyse, classée par ce qui coûte. Tennis : les mots du sport, la surface.
  await page.click('#v-ana .fav[data-tri=worst]');
  assert.deepEqual([await rangee('fdtri'), await noms('.on')], [['Les plus jouées', 'Te rapportent', 'Te coûtent ✓'], ['Real Madrid']]);
  await page.click('#bk-modal [data-act=mclose]');
  await page.click('#v-ana [data-act=favsport][data-sport=Tennis]');
  await page.click('#v-ana .fav[data-axe=market]');
  assert.deepEqual(await rangee('fdaxe'), ['Joueurs', 'Tournois', 'Types de paris ✓', 'Bookmakers']);
  assert.match(await panneau('Vainqueur du match'), /Surfaces Dur \(salle\) 5 paris \+26 € Terre battue 1 pari \+11 € Dur 1 pari −10 €/i);
  await page.click('#bk-modal [data-act=mclose]');

  // Le bouton : les paris de ce nom dans l'historique, exactement ceux qui sont comptés.
  await page.click('#v-ana [data-act=favsport][data-sport=Football]');
  await page.click('#v-ana .fav[data-axe=who][data-tri=n]');
  assert.match(await panneau('Paris Saint-Germain'), /^Gagnés 2\/3 Réussite — Cote moy\. 2,05 Mise moy\. 13,33 € Derniers paris G P G .* Voir ces 3 paris dans l'historique$/i);
  await ligne('Paris Saint-Germain').locator('[data-act=fdh]').click();
  await attendre(page, () => !document.getElementById('v-hist').hidden, null, 'historique affiché');
  await fermee();
  assert.deepEqual(await histOnglets(page), ['En cours 0', 'Terminés 3 ✓']);
  assert.equal(await texte(page, '#v-hist [data-z=count]'), '3 paris simples · +13,00 € Effacer les filtres');
  assert.equal(await texte(page, '#v-hist [data-act=hfavx]'), '⚽ Paris Saint-Germain');
  assert.deepEqual([await page.inputValue('#v-hist [data-h=q]'), await page.inputValue('#v-hist [data-h=sport]')], ['', 'Football']);
  await capture(page, '58-historique-d-un-nom');
  // De l'historique à l'analyse et retour, sur un autre nom.
  await page.click('#v-hist [data-act=fdet]');
  assert.deepEqual([await titre(), await noms('.on')], ['Tes équipes ⚽ Football · 11 paris simples · 7 équipes', ['Paris Saint-Germain']]);
  await ligne('Marseille').locator('[data-act=fdl]').click();
  await ligne('Marseille').locator('[data-act=fdh]').click();
  await fermee();
  assert.equal(await texte(page, '#v-hist [data-z=count]'), '2 paris simples · −14,00 € Effacer les filtres');
  // Un joueur : ses types de paris, puis ses paris dans l'historique.
  await onglet(page, 'ana');
  await page.click('#v-ana .fav[data-axe=player]');
  assert.deepEqual([await titre(), await noms('.on')], ['Tes joueurs ⚽ Football · 3 paris simples · 1 joueur', ['Ousmane Dembélé']]);
  assert.match(await panneau('Ousmane Dembélé'), /^Gagnés 1\/3 Réussite — Cote moy\. 2,15 Mise moy\. 8,33 € Derniers paris P G P Types de paris Buteur 2 paris \+6 € Tirs cadrés d'un joueur 1 pari −5 € Compétitions Ligue 1 2 paris −15 € Ligue des champions 1 pari \+16 € Voir ces 3 paris dans l'historique$/i);
  await capture(page, '59-exemple-joueurs', D);
  await ligne('Ousmane Dembélé').locator('[data-act=fdh]').click();
  await fermee();
  assert.deepEqual([await texte(page, '#v-hist [data-z=count]'), await texte(page, '#v-hist [data-act=hfavx]')], ['3 paris simples · +1,00 € Effacer les filtres', '⚽ Ousmane Dembélé']);
  // Le nom retiré, le sport reste (combinés compris) ; un autre sport retire le nom ; « Effacer » remet tout.
  await page.click('#v-hist [data-act=hfavx]');
  const foot = await page.evaluate(() => BK.Store.state.bets.filter(b => BK.Stats.isSettled(b) && b.selections.some(s => BK.Sports.ofSel(s, b) === 'Football')).length);
  assert.ok(foot > 22, 'les 22 simples et des combinés : ' + foot);
  assert.match(await texte(page, '#v-hist [data-z=count]'), new RegExp('^' + foot + ' paris · '));
  assert.equal(await page.isVisible('#v-hist [data-z=hfav]'), false);
  await onglet(page, 'ana');
  await page.click('#v-ana .fav[data-axe=book]');
  assert.match(await panneau('Winamax'), /Voir ces 9 paris dans l'historique$/);
  await ligne('Winamax').locator('[data-act=fdh]').click();
  assert.equal(await texte(page, '#v-hist [data-z=count]'), '9 paris simples · +61,00 € · yield +50,8 % Effacer les filtres');
  await page.selectOption('#v-hist [data-h=sport]', 'Rugby');
  assert.equal(await page.isVisible('#v-hist [data-z=hfav]'), false);
  assert.deepEqual(await histOnglets(page), ['En cours 1', 'Terminés 6 ✓']);
  await page.click('#v-hist [data-act=hreset]');
  assert.equal(await texte(page, '#v-hist [data-z=count]'), '54 paris · +33,48 €');

  // Tes propres paris : au-delà de dix noms, « Afficher plus ».
  await page.click('#bk-gate [data-act=demo-stop]');
  await attendre(page, () => BK.Store.mode === 'device' && BK.Store.state.bets.length === 0, null, 'retour au site vide');
  await page.evaluate(() => {
    for (let i = 0; i < 13; i++) BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', eventDate: BK.U.today(), status: i % 3 ? 'lost' : 'won',
      selections: [{ sport: 'Football', comp: 'Ligue 1', event: 'Équipe ' + Math.max(1, i) + ' - Adversaire', mk: { type: 'res', side: 'A' }, odds: 2 }] });
  });
  await onglet(page, 'ana');
  await page.click('#v-ana .fav[data-axe=who]');
  assert.deepEqual([(await noms()).length, (await noms())[0], await texte(page, D + ' [data-act=fdplus]')], [10, 'Équipe 1', 'Afficher plus (2)']);
  assert.match(await texte(page, D + ' .fd-sep'), /^Jouées une seule fois$/i);
  await page.click(D + ' [data-act=fdplus]');
  assert.equal((await noms()).length, 12);
  assert.equal(await page.locator(D + ' [data-act=fdplus]').count(), 0);
  await page.click(D + ' [data-act=fdtri][data-v=best]');
  assert.equal((await noms()).includes('Équipe 2'), false, 'un pari perdu ne rapporte rien');
});

/* ── Application installable, hors ligne ─────────────────────────────────── */
/** Comme attendre(), pour une condition asynchrone (waitForFunction
 *  n'attend pas les promesses). */
async function attendreAsync(page, fn, quoi, arg) {
  const fin = Date.now() + T;
  while (Date.now() < fin) {
    if (await page.evaluate(fn, arg).catch(() => false)) return;
    await page.waitForTimeout(150);
  }
  throw new Error('Attendu en vain : ' + quoi);
}
/** Le travailleur hors ligne contrôle la page et garde la page ET tous ses fichiers. */
async function horsLignePret(page) {
  await attendre(page, () => navigator.serviceWorker && navigator.serviceWorker.controller, null, 'travailleur hors ligne actif');
  await attendreAsync(page, async () => {
    const k = (await (await caches.open('bankroll-manager-1')).keys()).map(r => r.url);
    const fichiers = [...document.querySelectorAll('script[src], link[rel=stylesheet], link[rel=manifest]')]
      .map(e => e.src || e.href).filter(u => u.startsWith(location.origin));
    return k.includes(new URL('app.html', location.href).href) && fichiers.length > 15 && fichiers.every(u => k.includes(u));
  }, 'site gardé sur l\'appareil');
}
async function couper(ctx, monde, coupe) {
  monde.horsLigne = coupe;
  await ctx.setOffline(coupe);
}
/** Le navigateur annonce qu'il sait installer (Chrome, Edge, Android). */
async function inviteInstallation(page) {
  return page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__invites = (window.__invites || 0) + 1; };
    e.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
}

scenario('application : manifeste et icônes, installation depuis Réglages, rappel discret sur téléphone', async ({ page }) => {
  await ouvrir(page);
  const m = await page.evaluate(async () => {
    const lien = document.querySelector('link[rel=manifest]');
    const j = await (await fetch(lien.href)).json();
    const image = async src => {
      const r = await fetch(new URL(src, lien.href));
      const b = await r.blob();
      const im = new Image();
      im.src = URL.createObjectURL(b);
      await im.decode();
      return { ok: r.ok, type: b.type, dim: im.naturalWidth + 'x' + im.naturalHeight };
    };
    const icones = [];
    for (const i of j.icons) icones.push(Object.assign({ sizes: i.sizes, purpose: i.purpose }, await image(i.src)));
    return { j, icones, pomme: await image(document.querySelector('link[rel=apple-touch-icon]').getAttribute('href')),
      favicon: await image(document.querySelector('link[rel=icon][type="image/svg+xml"]').getAttribute('href')),
      depart: new URL(j.start_url, lien.href).href, portee: new URL(j.scope, lien.href).href };
  });
  assert.equal(m.j.name, 'Bankroll Manager');
  assert.equal(m.j.short_name, 'Bankroll');
  assert.equal(m.j.display, 'standalone');
  assert.equal(m.j.lang, 'fr');
  assert.equal(m.depart, APP);
  assert.equal(m.portee, sim.SITE);
  for (const i of m.icones) {
    assert.ok(i.ok, 'icône ' + i.sizes);
    assert.equal(i.type, 'image/png');
    assert.equal(i.dim, i.sizes, 'taille réelle de l\'icône ' + i.sizes);
  }
  assert.ok(m.icones.some(i => i.sizes === '192x192' && i.purpose === 'any'), 'icône 192');
  assert.ok(m.icones.some(i => i.sizes === '512x512' && i.purpose === 'any'), 'icône 512');
  assert.ok(m.icones.some(i => i.purpose === 'maskable'), 'icône masquable (Android)');
  assert.equal(m.pomme.dim, '180x180', 'icône iPhone');
  assert.equal(m.favicon.type, 'image/svg+xml');
  assert.deepEqual(m.j.shortcuts.map(r => r.url), ['./app.html#add', './app.html#hist', './app.html#ana']);

  // Rappel du tableau de bord : téléphone seulement, une fois le site adopté (5 paris).
  await bankrollDeDepart(page, 500);
  await ajouterParis(page, 4);
  await onglet(page, 'dash');
  assert.equal(await page.locator('#v-dash .inst').count(), 0, 'pas de rappel avant 5 paris');
  await ajouterParis(page, 1);
  await page.waitForTimeout(200);
  if (!MOBILE) {
    assert.equal(await page.locator('#v-dash .inst').count(), 0, 'pas de rappel sur ordinateur');
  } else {
    // iPhone : pas d'invite du navigateur → la marche à suivre, dans Réglages.
    await voir(page, 'Installe l\'appli', '#v-dash .inst');
    await capture(page, '25-rappel-installation', '#v-dash .inst');
    await page.click('#v-dash .inst [data-act=go]');
    await attendre(page, () => !document.getElementById('v-set').hidden, null, 'Réglages');
    await voir(page, 'Sur l\'écran d\'accueil', '#bk-app');
    assert.match(await texte(page, '#bk-app'), /exporte ta sauvegarde \(JSON\)/, 'données à part de Safari : dit comment les retrouver');
    await onglet(page, 'dash');
    assert.equal(await inviteInstallation(page), true, 'pas de bandeau surprise du navigateur');
    await page.click('#v-dash .inst [data-act=installer]');
    await attendre(page, () => window.__invites === 1, null, 'fenêtre d\'installation du navigateur');
    // Une invite ne sert qu'une fois ; refus définitif d'un geste.
    await page.click('#v-dash .inst [data-act=installer-non]');
    await attendre(page, () => !document.querySelector('#v-dash .inst'), null, 'rappel fermé');
    await page.reload({ waitUntil: 'load' });
    await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'rechargement');
    await inviteInstallation(page);
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#v-dash .inst').count(), 0, 'rappel refusé : plus jamais');
  }

  // Réglages : la marche à suivre, ou le bouton quand le navigateur sait installer.
  await page.reload({ waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready, null, 'rechargement');
  await onglet(page, 'set');
  const carte = await texte(page, '#bk-app');
  if (MOBILE) assert.match(carte, /Partager.*Sur l'écran d'accueil/);
  else assert.match(carte, /Ajouter à l'écran d'accueil/);
  assert.equal(await page.locator('#bk-app [data-act=installer]').count(), 0, 'pas de bouton sans invite du navigateur');
  await capture(page, '24-reglages-application', '#bk-app');
  assert.equal(await inviteInstallation(page), true);
  await page.click('#bk-app [data-act=installer]');
  await attendre(page, () => window.__invites === 1, null, 'fenêtre d\'installation du navigateur');
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await voir(page, 'Application installée\u00a0: ouvre-la depuis ton écran d\'accueil.', '#bk-app');
  await voir(page, 'Application installée ✓', '#bk-toasts');
});

scenario('hors ligne : le site s\'ouvre sans réseau, avec ses paris, et en ajoute', async ({ page, ctx, monde }) => {
  await ouvrir(page);
  await bankrollDeDepart(page, 500);
  await ajouterParis(page, 2);
  await horsLignePret(page);
  await couper(ctx, monde, true);
  await page.reload({ waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready && BK.Store.state.bets.length === 2, null, 'site ouvert hors ligne avec ses paris');
  // Hors ligne : tout le site répond (graphiques compris), et un pari s'ajoute à la main.
  for (const v of ['hist', 'ana', 'set', 'add']) await onglet(page, v);
  const f = '#v-add [data-pane=manual] form';
  await page.selectOption(f + ' [data-f=sport]', 'Football');
  await page.fill(f + ' [data-f=event]', 'Lens - Lille');
  await page.selectOption(f + ' [data-f=type]', 'res');
  await page.selectOption(f + ' [data-f=side]', 'A');
  await page.fill(f + ' [data-f=odds]', '2,10');
  await page.fill(f + ' input[name=stake]', '10');
  await page.click(f + ' button[type=submit]');
  await attendre(page, () => BK.Store.state.bets.length === 3, null, 'pari ajouté hors ligne');
  // Toujours hors ligne : rouvert, il a bien gardé les 3 paris.
  await page.reload({ waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready && BK.Store.state.bets.length === 3, null, 'paris gardés hors ligne');
  // Retour du réseau : la page vient du réseau, rien n'a bougé.
  await couper(ctx, monde, false);
  await page.reload({ waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready && BK.Store.state.bets.length === 3, null, 'retour du réseau');
  // Nouvelle version mise en ligne : servie tout de suite, gardée pour le
  // hors-ligne, l'ancienne effacée.
  const html = fs.readFileSync(path.join(__dirname, '..', 'app.html'), 'utf8');
  const v = /\?v=(\w+)/.exec(html)[1];
  await ctx.route(u => u.href.split(/[?#]/)[0] === APP, route => monde.horsLigne ? route.abort('internetdisconnected')
    : route.fulfill({ status: 200, body: html.split('?v=' + v).join('?v=29990101a'), headers: { 'content-type': 'text/html; charset=utf-8' } }));
  await page.reload({ waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready && [...document.scripts].some(e => /v=29990101a/.test(e.src)), null, 'nouvelle version servie');
  await attendreAsync(page, async a => {
    const k = (await (await caches.open('bankroll-manager-1')).keys()).map(r => r.url);
    return k.some(u => u.includes('v=29990101a')) && !k.some(u => u.includes('v=' + a));
  }, 'nouvelle version gardée, ancienne effacée', v);
  await couper(ctx, monde, true);
  await page.reload({ waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Auth && BK.Auth.ready && BK.Store.state.bets.length === 3 &&
    [...document.scripts].some(e => /v=29990101a/.test(e.src)), null, 'nouvelle version ouverte hors ligne');
  await couper(ctx, monde, false);
}, { sw: true });

scenario('un fichier de la page perdu en route : elle se recharge seule, une fois ; s\'il manque encore, elle le dit ; une lecture qui plante se dit aussi', async ({ page, ctx }) => {
  let perdu = 'une fois', ouvertures = 0;
  page.on('request', q => { if (q.isNavigationRequest() && q.frame() === page.mainFrame()) ouvertures++; });
  await ctx.route(u => u.pathname.endsWith('/js/titres.js'), r => {
    if (!perdu) return r.fallback();
    if (perdu === 'une fois') perdu = '';
    return r.abort('connectionreset');
  });
  // Une seconde de coupure : rien à faire, la fenêtre demandée s'ouvre quand même.
  await page.goto(APP + '#transfert', { waitUntil: 'commit' });
  await voir(page, 'D\'où viennent tes paris ?', '#bk-modal');
  await attendre(page, () => !!BK.Titres, null, 'l\'outil en entier');
  assert.deepEqual([ouvertures, await page.locator('.bk-panne').count()], [2, 0]);
  // Le fichier manque pour de bon : dit une fois, jamais de rechargement en boucle.
  perdu = 'toujours'; ouvertures = 0;
  await page.goto('about:blank');
  await page.goto(APP, { waitUntil: 'commit' });
  await voir(page, 'La page n\'est pas arrivée en entier.', '.bk-panne');
  await attendre(page, () => BK.Auth && BK.Auth.ready, null, 'le reste de l\'outil');
  assert.deepEqual([ouvertures, await deborde(page)], [2, []]);
  await capture(page, 'panne');
  await page.click('.bk-panne .btn-ghost');
  assert.equal(await page.locator('.bk-panne').count(), 0);
  // Une vraie lecture, dans cet état : dite, la fenêtre n'attend pas sans fin.
  await importerFichier(page, 'paris.csv', csvExcel());
  await voir(page, 'Je n\'arrive pas à lire ce fichier.', '#bk-modal');
  // Rechargée à la main, le fichier revenu : tout marche.
  perdu = '';
  await page.reload({ waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Titres && BK.Auth && BK.Auth.ready, null, 'outil rechargé');
  await importerFichier(page, 'paris.csv', csvExcel());
  await voir(page, 'Importer', APERCU + ' button[type=submit]');
});

scenario('hors ligne avec un compte : paris affichés et ajoutés sans réseau, envoyés au retour', async ({ page, ctx, monde }) => {
  const c = monde.compte({ email: 'abo@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true },
    paris: [sim.pari(1), sim.pari(2)], reglages: { initialBankroll: 400, currency: 'EUR', initialized: true } });
  await ouvrir(page);
  await seConnecter(page, 'abo@exemple.fr', 'secret12');
  await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced' && BK.Store.state.bets.length === 2, null, 'synchro');
  await horsLignePret(page);
  await couper(ctx, monde, true);
  await page.reload({ waitUntil: 'load' });
  await attendre(page, () => window.BK && BK.Store && BK.Store.mode === 'cloud' && BK.Store.state.bets.length === 2, null, 'paris du compte affichés hors ligne');
  await ajouterParis(page, 1);
  await attendre(page, () => BK.Store.sync.status === 'offline' && BK.Store.sync.pending === 1, null, 'pari en attente d\'envoi');
  await voir(page, 'Hors connexion', '#bk-sync');
  assert.equal(c.paris.size, 2, 'rien d\'envoyé sans réseau');
  await couper(ctx, monde, false);
  await attendre(page, () => BK.Store.sync.status === 'synced', null, 'envoi au retour du réseau');
  assert.equal(c.paris.size, 3, 'pari ajouté hors ligne reçu par le compte');
}, { sw: true });

scenario('compte qui ne répond pas : dit clairement (jamais « Aucun pari »), relu tout seul, puis à jour', async ({ page, monde }) => {
  const c = monde.compte({ email: 'abo@exemple.fr', abonnement: { statut: 'active', fin: sim.dans(30), resilie: false, client: true },
    paris: [sim.pari(1), sim.pari(2)], reglages: { initialBankroll: 400, currency: 'EUR', initialized: true } });
  const lectures = () => monde.requetes.filter(r => r.svc === 'bankroll' && r.methode === 'GET' && !r.programme).length;
  // Première connexion sur cet appareil : le pare-feu de l'hébergeur arrête les deux premières lectures.
  monde.pannes = 2;
  await ouvrir(page);
  await seConnecter(page, 'abo@exemple.fr', 'secret12');
  await voir(page, 'Ton compte ne répond pas', '#v-dash');
  await voir(page, 'compte injoignable, nouvel essai…', '#bk-sync');
  assert.match(await texte(page, '#v-dash'), /Rien n'est perdu\s?: les paris enregistrés sur ton compte y sont toujours/);
  assert.doesNotMatch(await texte(page, '#v-dash'), /Aucun pari|sans inscription/, 'pas d\'écran vide pour quelqu\'un qui a des paris');
  assert.equal(await page.locator('#bk-onboard form').count(), 0, 'pas de bankroll de départ demandée en attendant');
  await capture(page, '62-compte-muet', '#v-dash .attente');
  for (const v of ['hist', 'ana']) { await onglet(page, v); await voir(page, 'Ton compte ne répond pas', '#v-' + v); }
  assert.deepEqual(await deborde(page), [], 'rien ne déborde');
  // Nouvel essai tout seul (2 s), raté lui aussi ; puis le bouton, sans attendre.
  await attendre(page, () => BK.Store.lecture === false && document.querySelector('#v-ana [data-act=relire]:not([disabled])'), null, 'bouton prêt');
  for (let i = 0; i < 40 && lectures() < 2; i++) await page.waitForTimeout(100);
  assert.equal(lectures(), 2, 'relu tout seul au bout de 2 secondes');
  await attendre(page, () => !BK.Store.lecture && BK.Store.reason === 'pending', null, 'deuxième lecture ratée');
  await page.click('#v-ana [data-act=relire]');
  await attendre(page, () => BK.Store.mode === 'cloud' && BK.Store.sync.status === 'synced' && BK.Store.state.bets.length === 2, null, 'paris du compte');
  await voir(page, 'Synchronisé', '#bk-sync');
  assert.equal(lectures(), 3);

  // Appareil déjà connu : ses derniers paris s'affichent, et un pari ajouté ailleurs arrive dès que le compte répond.
  c.paris.set('srv00003', sim.pari(3));
  monde.pannes = 1;
  await page.reload({ waitUntil: 'load' });
  await voir(page, 'Compte injoignable — derniers paris connus, nouvel essai…', '#bk-sync');
  assert.equal(await page.evaluate(() => BK.Store.state.bets.length), 2, 'derniers paris connus affichés');
  await attendre(page, () => BK.Store.sync.status === 'synced' && BK.Store.state.bets.length === 3, null, 'relu tout seul');

  // Retour sur l'onglet : jamais « Synchronisé » sans avoir relu le compte.
  c.paris.set('srv00004', sim.pari(4));
  monde.pannes = 1;
  await page.evaluate(() => BK.Store.pull());
  assert.equal(await page.evaluate(() => BK.Store.sync.status), 'offline');
  await page.evaluate(() => BK.Store.flush());
  assert.deepEqual(await page.evaluate(() => [BK.Store.sync.status, BK.Store.state.bets.length]), ['synced', 4], 'relu, pas seulement annoncé');
});

scenario('import d\'un tableur : CSV d\'Excel (Windows-1252, titre, lignes fautives), aperçu corrigeable, essai gratuit respecté, réimport sans doublon', async ({ page }) => {
  await ouvrir(page);
  // Depuis l'accueil vide : le vrai bouton ouvre le sélecteur de fichier.
  await page.click('#v-dash [data-act=transfert]');
  const [choix] = await Promise.all([page.waitForEvent('filechooser'), page.click('#bk-modal [data-t=fichier]')]);
  await choix.setFiles({ name: 'Mes paris 2026.csv', mimeType: 'text/csv', buffer: csvExcel() });
  await voir(page, 'Vérifie, puis importe', '#bk-modal [data-z=mtitle]');
  assert.match(await texte(page, APERCU + ' .imp-src'), /Mes paris 2026\.csv · 27 lignes/);
  assert.equal(await texte(page, APERCU + ' [data-z=imp-reconnues]'), '9', 'les 9 colonnes reconnues, accents compris (Windows-1252)');
  assert.equal(await texte(page, APERCU + ' .imp-bilan'), '✓ 25 paris prêts ⚠ 2 lignes écartées');
  await page.click(APERCU + ' .imp-err summary');
  assert.match(await texte(page, APERCU + ' .imp-err'), /Ligne 11\s?: date illisible \(« 31\/02\/2026 »\) Ligne 30\s?: pas de cote/);
  const apercu = await texte(page, APERCU + ' .imp-table');
  assert.match(apercu, /21 nov\. Football Paris Saint-Germain · Paris Saint-Germain - Olympique Lyonnais 2,10 10,00 € Gagné/);
  assert.equal(await page.locator(APERCU + ' select[data-c=ordre]').count(), 0, 'jours > 12 : l\'ordre jour / mois n\'est pas demandé');
  assert.match(apercu, /Hockey New York Rangers/);
  assert.match(await texte(page, APERCU + ' .imp-essai'), /il te reste 20 paris\. L'import prend tes 20 paris les plus récents\s?; abonne-toi pour importer les 5 autres/);
  assert.equal(await texte(page, APERCU + ' button[type=submit]'), 'Importer 20 paris');
  // Correspondance corrigée à la main : la colonne quitte son ancien champ.
  await page.click(APERCU + ' .imp-cols > summary');
  await page.click(APERCU + ' .imp-plus > summary');
  await page.selectOption(APERCU + ' select[data-c=notes]', '8');
  assert.equal(await page.inputValue(APERCU + ' select[data-c=book]'), '', 'colonne I retirée du bookmaker');
  await page.selectOption(APERCU + ' select[data-c=notes]', '');
  await page.selectOption(APERCU + ' select[data-c=book]', '8');
  await page.click(APERCU + ' .imp-cols > summary');
  await capture(page, '28-import-apercu', '#bk-modal .bk-mbox', true);
  await page.click(APERCU + ' button[type=submit]');
  await voir(page, '20 paris importés', '#bk-modal .tr-fait');
  assert.match(await texte(page, '#bk-modal .tr-fait'), /Ton essai gratuit prend tes 20 paris les plus récents\. Les 5 autres t'attendent sur cet appareil/);
  await page.click('#bk-modal .tr-fait [data-t=voir][data-v=hist]');
  await attendre(page, () => document.getElementById('bk-modal').hidden && !document.getElementById('v-hist').hidden, null, 'historique affiché');
  const p = await page.evaluate(() => BK.Store.state.bets.map(b => [b.eventDate, b.sport, b.bookmaker, b.status, b.totalOdds, b.selections[0].mk ? b.selections[0].mk.type : '']).sort());
  assert.equal(p.length, 20);
  assert.equal(p[0][0], '2026-11-06', 'les 20 plus récents');
  assert.deepEqual([...new Set(p.map(x => x[1]))].sort(), ['Basketball', 'Football', 'Hockey', 'Rugby', 'Tennis']);
  assert.deepEqual([...new Set(p.map(x => x[2]))].sort(), ['Betclic', 'Winamax']);
  assert.deepEqual(p.find(x => x[1] === 'Rugby'), ['2026-11-08', 'Rugby', 'Betclic', 'won', 1.5, 'hcp'], 'Stade Toulousain -7,5 : handicap');
  assert.equal(p.filter(x => x[3] === 'pending').length, 1);
  assert.equal(await page.evaluate(() => BK.Store.essai().plein), true);
  // Le même fichier une seconde fois : rien de doublé, l'essai est complet.
  await importerFichier(page, 'Mes paris 2026.csv', csvExcel());
  await voir(page, 'déjà là', APERCU);
  assert.equal(await texte(page, APERCU + ' .imp-bilan'), '✓ 5 paris prêts ↺ 20 déjà là (ignorés) ⚠ 2 lignes écartées');
  assert.match(await texte(page, APERCU + ' .imp-essai'), /Ton essai gratuit est complet \(20 paris\)\. Abonne-toi pour importer tes 5 paris/);
  assert.equal(await texte(page, APERCU + ' button[type=submit]'), 'Essai gratuit complet');
  assert.equal(await page.isDisabled(APERCU + ' button[type=submit]'), true);
  // « S'abonner » mène à l'offre.
  await page.click(APERCU + ' .imp-essai [data-act=subscribe]');
  await voir(page, 'Crée ton compte pour t\'abonner', '#bk-modal');
});

scenario('import d\'un classeur Excel (.xlsx) : bonne feuille, dates et cases à cocher lues ; export CSV puis réimport à l\'identique ; sauvegarde JSON', async ({ page }) => {
  await ouvrir(page);
  await bankrollDeDepart(page, 500);
  const xlsx = classeurXLSX([
    { nom: 'Bilan', lignes: [[1, ['Bilan 2026']], [2, ['Profit', 42.5]]] },
    { nom: 'Paris 2026', lignes: [
      [1, ['Suivi de mes paris']],
      [3, ['Date', 'Sport', 'Compétition', 'Match', 'Pari', 'Cote', 'Mise', 'Résultat', 'Live']],
      [4, [{ d: 46327 }, 'Football', 'Ligue 1', 'PSG - Lyon', { is: 'PSG ou nul' }, 1.32, 20, 'Gagné', { b: true }]],
      [5, [{ d: 46328 }, 'Basketball', 'NBA', 'Celtics - Heat', { rich: ['Plus de ', '220,5 points'] }, 1.9, 10, 'Perdu', { b: false }]],
      [7, [{ d: 46330 }, 'Tennis', 'ATP Finals', 'Sinner - Alcaraz', 'Sinner', 1.8, 15, null, { b: false }]],
      [8, ['pas une date', 'Football', 'Ligue 1', 'Lens - Lille', 'Lens', 2.1, 10, 'Perdu', { b: false }]]
    ] }
  ]);
  await importerFichier(page, 'Paris.xlsx', xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  await voir(page, 'Vérifie, puis importe', '#bk-modal [data-z=mtitle]');
  assert.match(await texte(page, APERCU + ' .imp-src'), /^Paris 2026 · 4 lignes/, 'la feuille des paris, pas le bilan');
  assert.equal(await texte(page, APERCU + ' .imp-bilan'), '✓ 3 paris prêts ⚠ 1 ligne écartée');
  await page.click(APERCU + ' .imp-err summary');
  assert.match(await texte(page, APERCU + ' .imp-err'), /Ligne 8\s?: date illisible \(« pas une date »\)/);
  await page.click(APERCU + ' button[type=submit]');
  await voir(page, '3 paris importés', '#bk-modal .tr-fait');
  await page.click('#bk-modal [data-act=mclose]');
  const lu = await page.evaluate(() => BK.Store.state.bets.map(b => [b.eventDate, b.status, b.isLive, b.selections[0].pick, JSON.stringify(b.selections[0].mk)]).sort());
  assert.deepEqual(lu, [
    ['2026-11-01', 'won', true, 'PSG ou nul', '{"type":"dc","dc":"1X","deduced":true}'],
    ['2026-11-02', 'lost', false, 'Plus de 220,5 points', '{"type":"total","ou":"over","line":220.5}'],
    ['2026-11-04', 'pending', false, 'Sinner', '{"type":"winner","side":"A","deduced":true}']]);
  // Plus quelques paris saisis : combiné tous sports, cash-out, freebet, ligne remboursée.
  await page.evaluate(() => {
    const S = BK.Store;
    S.addBet({ eventDate: '2026-11-05', bookmaker: 'Unibet', stake: 10, status: 'won', settledOdds: 1.6, closingOdds: 2.7, selections: [
      { sport: 'Football', comp: 'Liga', event: 'Real Madrid - Séville', mk: { type: 'hcp', side: 'A', line: -1.5 }, odds: 1.6, result: 'won' },
      { sport: 'Tennis', comp: 'ATP Finals', event: 'Zverev - Fritz', mk: { type: 'winner', side: 'A' }, odds: 1.7, result: 'void' }] });
    S.addBet({ eventDate: '2026-11-06', bookmaker: 'Winamax', stake: 10, totalOdds: 3, status: 'cashout', cashoutAmount: 16.5, selections: [{ sport: 'Rugby', comp: 'Top 14', event: 'Toulon - Racing 92', mk: { type: 'winner', side: 'A' }, odds: 3 }] });
    S.addBet({ eventDate: '2026-11-07', bookmaker: 'Betclic', stake: 5, totalOdds: 2.2, status: 'lost', isFreebet: true, selections: [{ sport: 'Hockey', comp: 'NHL', event: 'Rangers - Bruins', mk: { type: 'winner', side: 'B' }, odds: 2.2 }] });
    // Paris sur des joueurs : « points + rebonds + passes » contient le « + » qui sépare les lignes d'un combiné.
    const pra = { type: 'p_pra', player: 'Victor Wembanyama', ou: 'over', line: 38.5 };
    S.addBet({ eventDate: '2026-11-08', bookmaker: 'Winamax', stake: 10, status: 'won', selections: [{ sport: 'Basketball', comp: 'NBA', event: 'Spurs - Rockets', mk: pra, odds: 1.85 }] });
    S.addBet({ eventDate: '2026-11-09', bookmaker: 'Winamax', stake: 5, status: 'won', selections: [{ sport: 'Basketball', comp: 'NBA', event: 'Lakers - Spurs', mk: pra, odds: 1.9 },
      { sport: 'Football', comp: 'Ligue 1', event: 'PSG - Lens', mk: { type: 'p_goal', player: 'Ousmane Dembélé' }, odds: 2.1 }] });
  });
  const bilan = () => page.evaluate(() => {
    const S = BK.Store.state, g = BK.Stats.global(S);
    return { n: S.bets.length, profit: +g.profit.toFixed(2), mise: +g.staked.toFixed(2), statuts: S.bets.map(b => b.status).sort().join(','),
      sports: S.bets.map(b => b.sport).sort().join(','), clot: S.bets.filter(b => b.closingOdds).length,
      joueurs: S.bets.flatMap(b => b.selections).filter(s => BK.Markets.surJoueur(s.mk)).map(s => [s.event, s.mk.type, s.mk.player, s.mk.line || ''].join(' | ')).sort() };
  });
  const avant = await bilan();
  assert.equal(avant.n, 8);
  assert.deepEqual(avant.joueurs, ['Lakers - Spurs | p_pra | Victor Wembanyama | 38.5', 'PSG - Lens | p_goal | Ousmane Dembélé | ', 'Spurs - Rockets | p_pra | Victor Wembanyama | 38.5']);
  // Export CSV, tout effacer, réimport : les mêmes paris, les mêmes chiffres.
  await onglet(page, 'set');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#v-set [data-act=export-csv]')]);
  const csv = fs.readFileSync(await dl.path());
  assert.match(csv.toString('utf8').split('\n')[0], /"Date";"Bookmaker";"Type";"Sport";"Compétition";"Événement";"Marché";"Sélection";"Circuit";"Surface";"Cote";"Cote de clôture";"Mise"/);
  assert.match(csv.toString('utf8'), /"Football \+ Tennis";"Liga \+ ATP Finals";"Real Madrid - Séville \+ Zverev - Fritz"/);
  const [dj] = await Promise.all([page.waitForEvent('download'), page.click('#v-set [data-act=export-json]')]);
  const json = fs.readFileSync(await dj.path());
  await page.click('#v-set [data-act=reset]');
  await attendre(page, () => !BK.Store.state.bets.length, null, 'tout effacé');
  await importerFichier(page, dl.suggestedFilename(), csv);
  await voir(page, 'Importer 8 paris', APERCU);
  assert.equal(await page.locator(APERCU + ' .imp-err').count(), 0, 'aucune ligne écartée');
  await voir(page, 'Même profit que dans ton fichier', APERCU);
  await page.click(APERCU + ' button[type=submit]');
  await voir(page, '8 paris importés', '#bk-modal .tr-fait');
  await page.click('#bk-modal [data-act=mclose]');
  assert.deepEqual(await bilan(), avant);
  // Réimporté une fois de plus : rien de neuf.
  await importerFichier(page, dl.suggestedFilename(), csv);
  await voir(page, '↺ 8 déjà là', APERCU);
  assert.equal(await texte(page, APERCU + ' button[type=submit]'), 'Rien à importer');
  await page.click('#bk-modal [data-act=mclose]');
  // La sauvegarde JSON passe par le même bouton, importée tout de suite.
  await page.evaluate(() => BK.Store.resetAll());
  await attendre(page, () => !BK.Store.state.bets.length, null, 'tout effacé');
  await page.evaluate(() => { document.getElementById('bk-toasts').innerHTML = ''; });
  await importerFichier(page, 'sauvegarde.json', json, 'application/json');
  await attendre(page, () => BK.Store.state.bets.length === 8, null, 'sauvegarde importée');
  await voir(page, '8 paris importés ✓', '#bk-toasts');
  assert.deepEqual(await bilan(), avant);
});

scenario('mise en page : rien ne déborde de 320 px à l\'écran du test (essai, offre, connexion, chaque état du compte)', async ({ page, monde }) => {
  const base = page.viewportSize();
  const largeurs = [...new Set([base.width, 360, 320])];
  const releves = new Map(); // défaut → écrans où il apparaît
  /** Vérifie l'écran tel qu'il est, à chaque largeur ; tout est relevé avant d'échouer. */
  const verifier = async quoi => {
    for (const w of largeurs) {
      for (const d of await deborde(page, w, base.height)) {
        const k = w + ' px : ' + d;
        if (!releves.has(k)) releves.set(k, []);
        releves.get(k).push(quoi);
      }
    }
    await page.setViewportSize(base);
  };
  const vues = async quoi => {
    for (const v of ['dash', 'add', 'hist', 'ana', 'set']) {
      await onglet(page, v);
      if (v === 'ana' && await page.locator('#v-ana [data-act=anav]').count()) {
        for (const t of ['resume', 'profil', 'disc', 'cal', 'cuts', 'mu']) { await sousOnglet(page, t); await verifier(quoi + ', analyse ' + t); }
        await sousOnglet(page, 'resume');
      } else if (v === 'hist' && await page.locator('#v-hist [role=tab]').count()) {
        for (const t of ['cours', 'fini']) { await sousHist(page, t); await verifier(quoi + ', historique ' + t); }
      } else await verifier(quoi + ', onglet ' + v);
    }
  };
  const fermer = async () => { await page.click('#bk-modal [data-act=mclose]'); await attendre(page, () => document.getElementById('bk-modal').hidden, null, 'fermeture'); };
  const abo = (statut, jours, o) => Object.assign({ statut, fin: sim.dans(jours), resilie: false, client: true }, o);
  const comptes = [
    ['jean-baptiste.dupont-delacroix@exemple-de-domaine.fr', {}],
    ['abonne@exemple.fr', { abonnement: abo('active', 20) }],
    ['resilie@exemple.fr', { abonnement: abo('active', 12, { resilie: true }) }],
    ['impaye@exemple.fr', { abonnement: abo('past_due', -1) }],
    ['ancien@exemple.fr', { abonnement: abo('canceled', -10) }],
    ['incomplet@exemple.fr', { abonnement: abo('incomplete', -1, { client: false }) }],
    ['double@exemple.fr', { premium: true, abonnement: abo('active', 20) }],
    ['premium@exemple.fr', { premium: true }]
  ];
  for (const [email, o] of comptes) monde.compte(Object.assign({ email, paris: [sim.pari(1), sim.pari(2, { status: 'won' })] }, o));

  /** Le détail de « Tes préférés » d'un sport, axe par axe, tous les noms ouverts ; puis l'historique du premier. */
  const preferes = async (quoi, sport) => {
    await onglet(page, 'ana');
    await page.click('#v-ana [data-act=favsport][data-sport="' + sport + '"]');
    await page.locator('#v-ana .fav').first().click();
    for (const axe of await page.$$eval('#bk-modal [data-act=fdaxe]', b => b.map(x => x.dataset.v))) {
      await page.click('#bk-modal [data-act=fdaxe][data-v=' + axe + ']');
      await page.$$eval('#bk-modal .fd-i:not(.on) [data-act=fdl]', b => b.forEach(x => x.click()));
      await verifier(quoi + ', préférés ' + sport + ' par ' + axe);
    }
    await page.locator('#bk-modal [data-act=fdh]').first().click();
    await verifier(quoi + ', historique d\'un nom');
    await page.click('#v-hist [data-act=hreset]');
  };

  await ouvrir(page);
  await verifier('visiteur, accueil');
  await page.click('#v-dash [data-act=demo]');
  await vues('exemple tous sports');
  await preferes('exemple', 'Football');
  await preferes('exemple', 'Tennis');
  await page.click('#bk-gate [data-act=demo-stop]');
  await attendre(page, () => BK.Store.mode === 'device' && !BK.Store.state.bets.length, null, 'fin de l\'exemple');
  await bankrollDeDepart(page, 500);
  await vues('visiteur');
  // Mes bookmakers : carte, fenêtre et chaque formulaire, avec un long nom de site.
  await page.evaluate(() => {
    const t = BK.U.today();
    BK.Store.addMvts([{ type: 'placement', src: 'solde', book: 'Winamax', montant: 300, date: t, note: 'Solde réel : 300,00 €' },
      { type: 'placement', src: 'solde', book: 'Parions Sport En Ligne (FDJ)', montant: 1234.56, date: t, note: 'Solde réel : 1 234,56 €' },
      { type: 'freebet', book: 'Parions Sport En Ligne (FDJ)', montant: 15, date: t, expire: t, note: 'Offre de bienvenue du week-end de Ligue des champions' }]);
  });
  await onglet(page, 'dash');
  await verifier('mes bookmakers, carte et rappel');
  await page.click('#v-dash .sold-c .card-h [data-act=soldes]');
  await verifier('mes bookmakers, fenêtre');
  for (const f of ['depot', 'retrait', 'freebet', 'reel']) {
    await page.click('#bk-modal [data-s=' + f + ']');
    await verifier('mes bookmakers, formulaire ' + f);
    await page.click('#bk-modal [data-s=vue]');
  }
  await fermer();
  await page.evaluate(() => BK.Store.state.mvts.slice().forEach(m => BK.Store.deleteMvt(m.id)));
  // Plusieurs bankrolls aux noms longs : barre, vue d'ensemble, Réglages, fenêtre, formulaire (retirées ensuite).
  await page.evaluate(() => {
    const v = BK.Store.addBankroll({ nom: 'Value bets football européen', initial: 1234.56 });
    BK.Store.addBankroll({ nom: 'Tennis ATP Challenger', initial: 300 });
    BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', status: 'won', bk: v.id, selections: [{ event: 'Borussia Mönchengladbach - Wolverhampton Wanderers', pick: 'Wolverhampton Wanderers', odds: 2 }] });
    BK.Store.setScope('*');
  });
  await onglet(page, 'dash');
  await verifier('plusieurs bankrolls, vue d\'ensemble');
  await onglet(page, 'set');
  await verifier('plusieurs bankrolls, réglages');
  await page.click('#bk-bkr [data-act=bkr-new]');
  await verifier('plusieurs bankrolls, fenêtre');
  await fermer();
  await onglet(page, 'add');
  await verifier('plusieurs bankrolls, formulaire');
  await page.evaluate(() => {
    BK.Store.state.bets.slice().forEach(b => BK.Store.deleteBet(b.id));
    BK.Store.state.settings.bankrolls.slice().forEach(b => BK.Store.deleteBankroll(b.id));
  });
  await onglet(page, 'dash');
  await page.click('#v-dash [data-act=transfert]');
  await verifier('transfert, accueil');
  for (const s of await page.$$eval('#bk-modal [data-t=src]', l => l.map(x => x.dataset.s))) {
    await page.click('#bk-modal [data-t=src][data-s=' + s + ']');
    if (s === 'captures') await page.click('#bk-modal .tr-rgpd summary');
    await verifier('transfert, ' + s);
  }
  await fermer();
  await importerFichier(page, 'Suivi des paris de la saison 2026-2027 (version finale corrigée).csv', csvExcel());
  await voir(page, 'Vérifie, puis importe', '#bk-modal [data-z=mtitle]');
  await page.click(APERCU + ' .imp-cols > summary');
  await page.click(APERCU + ' .imp-plus > summary');
  await page.click(APERCU + ' .imp-err summary');
  await verifier('aperçu d\'un import');
  await page.click(APERCU + ' button[type=submit]');
  await voir(page, '20 paris importés', '#bk-modal .tr-fait');
  await verifier('import fait');
  await fermer();
  await onglet(page, 'set');
  await page.locator('#bk-donnees [data-act=lot-annuler]').waitFor({ state: 'visible', timeout: T });
  await verifier('réglages, un transfert à annuler');
  await page.evaluate(() => { BK.Store.lots().forEach(l => BK.Store.annulerLot(l.lot)); BK.Transfert.oublier(); });
  // Paris tous sports aux noms longs, puis la saisie des scores (retirés ensuite : l'essai compte 20 paris plus bas).
  await page.evaluate(() => {
    const t = BK.U.today();
    const add = (sport, comp, event, mk, odds) => BK.Store.addBet({ stake: 10, bookmaker: 'Winamax', eventDate: t, selections: [{ sport, comp, event, mk, odds }] });
    add('Football', 'Ligue des champions', 'Borussia Mönchengladbach - Wolverhampton Wanderers', { type: 'hcp3', side: 'B', line: -1 }, 3.4);
    add('Hockey', 'NHL', 'Columbus Blue Jackets - Vegas Golden Knights', { type: 'winner', side: 'A' }, 2.4);
    add('MMA', 'UFC', 'Khamzat Chimaev - Dricus Du Plessis', { type: 'winner', side: 'A' }, 1.5);
    add('Tennis', 'Roland-Garros', 'Alejandro Davidovich Fokina - Félix Auger-Aliassime', { type: 'games_ou', ou: 'over', line: 38.5 }, 1.9);
    add('Football', 'Ligue des champions', 'Borussia Mönchengladbach - Wolverhampton Wanderers', { type: 'p_goal', player: 'Khvicha Kvaratskhelia' }, 2.9);
    add('Basketball', 'NBA', 'Oklahoma City Thunder - Minnesota Timberwolves', { type: 'p_pra', player: 'Shai Gilgeous-Alexander', ou: 'over', line: 42.5 }, 1.9);
  });
  await vues('paris tous sports');
  await onglet(page, 'dash');
  await page.click('#v-dash .sc-all');
  await voir(page, 'Saisir les scores', '#bk-modal [data-z=mtitle]');
  const hockey = page.locator('#bk-modal .sc-m', { hasText: 'Columbus' });
  await hockey.locator('[data-f=a]').fill('3');
  await hockey.locator('[data-f=b]').fill('3');
  await page.locator('#bk-modal .sc-m', { hasText: 'Chimaev' }).locator('[data-w=X]').click();
  await page.locator('#bk-modal .sc-m', { hasText: 'Davidovich' }).locator('[data-f=sets]').fill('7-6(5) 4-6 6-7(11) 7-5 7-6(8)');
  assert.equal(await page.locator('#bk-modal .sc-q').count(), 2, 'une question par joueur');
  await verifier('saisie des scores');
  await page.locator('#bk-modal .sc-q', { hasText: 'Kvaratskhelia' }).locator('[data-v=absent]').click();
  await page.locator('#bk-modal .sc-q', { hasText: 'Gilgeous-Alexander' }).locator('input').fill('41');
  await verifier('saisie des scores, joueurs');
  await fermer();
  // Un pari sur un joueur, saisi à la main : marché et nom longs.
  await onglet(page, 'add');
  await page.click('#v-add .modes [data-mode=manual]');
  const F = '#v-add [data-pane=manual] form';
  await page.selectOption(F + ' [data-f=sport]', 'Basketball');
  await page.fill(F + ' [data-f=event]', 'Oklahoma City Thunder - Minnesota Timberwolves');
  await page.click(F + ' [data-act=leg-sur][data-v=joueur]');
  await verifier('saisie d\'un joueur');
  await page.selectOption(F + ' [data-f=type]', 'p_pra');
  await page.fill(F + ' [data-f=player]', 'Shai Gilgeous-Alexander');
  await verifier('saisie d\'un joueur, points + rebonds + passes');
  await page.fill(F + ' [data-f=event]', '');
  await page.fill(F + ' [data-f=player]', '');
  // Réglés : calendrier et découpages à 320 px.
  await page.evaluate(() => BK.Store.state.bets.forEach((b, i) => BK.Store.updateBet(b.id, { status: i % 2 ? 'won' : 'lost' }, { manual: true })));
  await vues('paris tous sports réglés');
  // Des noms très longs parmi les préférés.
  await page.evaluate(() => {
    const t = BK.U.today();
    const add = (event, comp, mk, status, stake) => BK.Store.addBet({ stake, bookmaker: 'Parions Sport En Ligne (FDJ)', eventDate: t, status, selections: [{ sport: 'Football', comp, event, mk, odds: 12.5 }] });
    for (const [mk, st] of [[{ type: 'res', side: 'B' }, 'won'], [{ type: 'hcp3', side: 'B', line: -1 }, 'lost'], [{ type: 'dnb', side: 'B' }, 'halfwon'], [{ type: 'res', side: 'B' }, 'void']]) {
      add('Borussia Mönchengladbach - Wolverhampton Wanderers', 'Ligue des champions féminine de l\'UEFA', mk, st, 1250.5);
    }
    add('Borussia Mönchengladbach - Wolverhampton Wanderers', 'Ligue Europa Conférence', { type: 'team_total', side: 'A', ou: 'over', line: 1.5 }, 'lost', 1000);
    for (const type of ['p_goal', 'p_assist']) add('Borussia Mönchengladbach - Wolverhampton Wanderers', 'Ligue Europa Conférence', { type, player: 'Trent Alexander-Arnold' }, 'won', 100);
  });
  await preferes('noms longs', 'Football');
  await page.evaluate(() => BK.Store.state.bets.slice().forEach(b => BK.Store.deleteBet(b.id)));
  await onglet(page, 'add');
  await page.click('#v-add [data-act=mode][data-mode=prog]');
  await voir(page, 'Le programme tennis du jour, avec MatchUp Premium', '#v-add');
  await verifier('programme verrouillé');
  await page.click('#bk-acct');
  await verifier('connexion');
  await fermer();
  await page.evaluate(() => BK.UI.paywall());
  await verifier('offre');
  await fermer();
  await ajouterParis(page, 20);
  await vues('essai terminé');
  await page.evaluate(() => BK.UI.paywall('essai'));
  await verifier('offre, essai terminé');
  await fermer();
  for (const [email] of comptes) {
    await seConnecter(page, email, 'secret12');
    await attendre(page, () => BK.Auth.user && BK.Caps && BK.Store.access && BK.Store.access.connu, null, 'connexion de ' + email);
    await page.waitForTimeout(300);
    await onglet(page, 'set');
    await voir(page, email, '#bk-abo');
    await verifier(email + ', réglages');
    await onglet(page, 'add');
    await verifier(email + ', ajout');
    if (await page.evaluate(() => BK.Caps.acces)) {
      // Programme tous sports (noms longs, ligne asiatique), un match commencé ouvert, une ligne au ticket.
      await page.click('#v-add [data-act=mode][data-mode=tous]');
      await page.click('#v-add [data-act=tday][data-day=all]');
      await page.locator('#v-add [data-z=tlist] .mrow.ev').first().waitFor({ state: 'visible', timeout: T });
      await page.click('#v-add .started-box summary');
      await page.click('#v-add [data-act=tpick][data-id="oa:uel-bmg-wol"][data-m=hcp][data-side=B]');
      await verifier(email + ', programme tous sports et ticket');
      await page.click('#bk-slip [data-act=slip-clear]');
    }
    await page.click('#bk-acct');
    await verifier(email + ', fenêtre du compte');
    await fermer();
    if (!(await page.evaluate(() => BK.Caps.acces))) {
      await page.evaluate(() => BK.UI.paywall());
      await verifier(email + ', offre');
      await fermer();
    }
    await onglet(page, 'set');
    await page.click('#bk-abo [data-act=logout]');
    await attendre(page, () => !BK.Auth.user && BK.Store.mode === 'device', null, 'déconnexion de ' + email);
  }
  if (releves.size) {
    throw new Error(releves.size + ' débordement(s) :\n' + [...releves].map(([k, ou]) =>
      '  · ' + k + '\n      (' + ou.length + ' écran(s), dont : ' + ou.slice(0, 3).join(' ; ') + ')').join('\n'));
  }
});

/* ── La page de vente, la porte d'entrée, l'outil sans pari ─────────────── */
require('./navigateur-accueil')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, seConnecter, horsLignePret, couper, deborde });

/* ── Le site change d'adresse : l'ancienne et la nouvelle, côte à côte ───── */
require('./navigateur-adresse')({ scenario, sim, assert, T, attendre, voir, seConnecter, bankrollDeDepart, capture, deborde });

/* ── Transférer son historique depuis une autre appli ───────────────────── */
require('./navigateur-transfert')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, seConnecter, bankrollDeDepart, importerFichier, APERCU, deborde });

/* ── Calculateur, black list, stratégies, journal, profil ───────────────── */
require('./navigateur-outils')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, sousOnglet, sousHist, histOnglets, seConnecter, capture, importerFichier, APERCU, deborde });

/* ── Le style de jeu des joueurs de tennis, le mot « Autre » du journal ─── */
require('./navigateur-styles')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, sousOnglet, sousHist, seConnecter, deborde });

/* ── Saisie express : une phrase écrite ou dictée ───────────────────────── */
require('./navigateur-express')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, deborde, capture });

/* ── Option MatchUp : ce qu'un match du programme remplit tout seul ──────── */
require('./navigateur-matchup')({ scenario, sim, assert, T, ouvrir, attendre, voir, texte, onglet, sousOnglet, seConnecter, abonneProgramme, deborde });

/* ── Matchs déjà joués : un pari oublié, relié et réglé tout de suite ────── */
require('./navigateur-passes')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, capture, deborde });

/* ── Match retrouvé plus tard : un pari écrit à la main, relié puis réglé ── */
require('./navigateur-liens')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, capture, deborde });

/* Abandons et forfaits au tennis, selon le bookmaker (js/abandon.js) : tests/navigateur-abandon.js. */
require('./navigateur-abandon')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, capture, deborde });

/* ── Tous les sports : le score, les buteurs, les corners, sans rien faire ── */
require('./navigateur-resultats')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, abonneProgramme, capture, deborde });

/* ── Un pari sur un joueur, noté sans son match : trouvé, puis réglé ─────── */
require('./navigateur-joueurs')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, seConnecter, capture, deborde });

/* ── La photo d'un ticket en papier du bureau de tabac ───────────────────── */
require('./navigateur-recus')({ scenario, sim, assert, MOBILE, ouvrir, attendre, voir, texte, onglet, bankrollDeDepart, abonneProgramme, capture, deborde });
require('./navigateur-fdj')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, onglet, sousHist, bankrollDeDepart, seConnecter, capture, deborde });

/* ── Mode potes : plusieurs personnes, chacune son appareil ──────────────── */
require('./navigateur-potes')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, sousHist, seConnecter, capture, deborde });

/* ── Bankroll privée ou publique : le réglage, et la page de qui a le lien ── */
require('./navigateur-publique')({ scenario, sim, assert, T, MOBILE, ouvrir, attendre, voir, texte, onglet, seConnecter, ajouterParis, capture, deborde });

/* ── Lancement ───────────────────────────────────────────────────────────── */
(async () => {
  const filtre = process.argv[2] || '';
  const liste = scenarios.filter(s => s.nom.includes(filtre));
  if (CAPTURES) fs.mkdirSync(CAPTURES, { recursive: true });
  fs.mkdirSync(ECHECS, { recursive: true });
  // Rien ne sort sur le réseau : ce que les routes simulées n'attrapent pas échoue. Sans ça, le navigateur va relire sw.js
  // sur le vrai site et installe celui qui est en ligne à la place de celui qu'on essaie.
  const browser = await chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  const Loc = Object.getPrototypeOf((await (await browser.newContext()).newPage()).locator('body')), clicLoc = Loc.click;
  Loc.click = async function (x) { await posee(this.page()); return clicLoc.call(this, Object.assign({ delay: APPUI }, x)); };
  const reglage = MOBILE ? Object.assign({}, devices['iPhone 13']) : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: CAPTURES ? 2 : 1 };
  let ok = 0;
  const ko = [];
  for (const s of liste) {
    const monde = sim.creerMonde(), erreurs = [], ouverts = [], enCours = new Map();
    if (s.o.potes != null) monde.modePotes = s.o.potes;
    /** Un navigateur neuf dans le même monde : l'appareil d'une autre personne. */
    const appareil = async () => {
      const c = await browser.newContext(Object.assign({}, reglage, { locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: s.o.sw ? 'allow' : 'block' }));
      ouverts.push(c);
      await sim.brancher(c, monde);
      // Les défilements doux, d'un coup : un essai clique plus vite qu'eux, une personne non.
      // Le lanceur amène lui-même une pastille à l'écran avant d'appuyer : sans glissade, sinon il vise une pastille qui bouge encore.
      await c.addInitScript(() => addEventListener('DOMContentLoaded', () => {
        const f = new CSSStyleSheet(); f.replaceSync('*{scroll-behavior:auto!important}');
        document.adoptedStyleSheets = document.adoptedStyleSheets.concat(f);
      }));
      await c.addInitScript(() => { const v = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (o) { return v.call(this, o && o.behavior ? Object.assign({}, o, { behavior: 'instant' }) : o); }; });
      const p = await c.newPage();
      p.on('request', r => enCours.set(r, Date.now()));
      ['requestfinished', 'requestfailed'].forEach(e => p.on(e, r => enCours.delete(r)));
      p.on('pageerror', e => erreurs.push('erreur JS : ' + e.message));
      p.on('console', m => {
        // Les réponses 4xx/5xx simulées (401, 403, 422, 503) sont voulues.
        if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) erreurs.push('console : ' + m.text());
      });
      p.on('dialog', d => d.accept());
      // Un appui dure, comme un vrai doigt : si la page se redessine dessous, le clic se perd, et l'essai le voit.
      const clic = p.click;
      p.click = async (sel, x) => { await posee(p); return clic.call(p, sel, Object.assign({ delay: APPUI }, x)); };
      return p;
    };
    if (s.o.base) await sim.laBase();
    const page = await appareil(), ctx = page.context();
    const t0 = Date.now();
    try {
      await s.fn({ page, ctx, monde, appareil });
      assert.deepEqual(erreurs, [], 'erreurs dans la page');
      assert.deepEqual(monde.bloquees, [], 'adresses non simulées');
      ok++;
      console.log('✓ ' + s.nom + ' (' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
    } catch (e) {
      const img = path.join(ECHECS, 'echec-' + (ko.length + 1) + '.png');
      const muettes = [...enCours].map(([r, t]) => [(Date.now() - t) / 1000, r.url()]).filter(x => x[0] > 2).map(x => 'sans réponse depuis ' + x[0].toFixed(1) + ' s : ' + x[1]);
      await page.screenshot({ path: img, fullPage: true }).catch(() => {});
      ko.push(s.nom);
      console.log('✗ ' + s.nom + '\n    ' + String(e.message).split('\n').join('\n    ') +
        erreurs.concat(muettes).map(x => '\n    ' + x).join('') + '\n    capture : ' + img);
    }
    for (const c of ouverts) await c.close();
  }
  await browser.close();
  await sim.fermer();
  console.log('\n' + ok + ' réussi(s), ' + ko.length + ' échec(s)' + (MOBILE ? ' — téléphone' : ''));
  process.exit(ko.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
