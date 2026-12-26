/* ══════════════════════════════════════════════════════════════════════════
   Les images de la page de vente (img/) : de vrais écrans de l'outil, avec les
   paris d'exemple (js/demo.js), et l'image qui s'affiche quand on partage le
   lien dans une messagerie.

     node tests/ecrans.js        réécrit img/ (à relancer quand l'outil change)
   ════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright'), sim = require('./simulation.js');
const RACINE = path.resolve(__dirname, '..'), IMG = path.join(RACINE, 'img');
const L = 640, H = 1240;      // taille gardée : nette sur un téléphone, une trentaine de Ko

const PARTAGE = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="css/accueil.css"><style>
  body{width:1200px;height:630px;overflow:hidden;background:#07070a}
  .p{display:grid;grid-template-columns:1fr 440px;gap:40px;height:630px;padding:0 0 0 64px;align-items:center}
  h1{font-size:84px;line-height:.95} .sous{margin-top:26px;font-size:32px;color:var(--gris)} .brand{font-size:30px;gap:14px;margin-bottom:30px} .brand-logo{width:46px;height:46px}
  .tk{width:400px;transform:rotate(4deg) translateY(-22px);padding:44px 28px 46px;--dent:11px}
  .tk-l b{font-size:31px} .tk dd{font-size:23px} .tk-t b{font-size:40px} .tk-h,.tk-l small,.tk dt,.tk-t span{font-size:15px!important} .tk-l span{font-size:18px} .tk-c{min-height:74px}
</style></head><body><div class="p"><div>LOGO<h1>Sais-tu vraiment <span class="ens">si tu es <b>rentable ?</b></span></h1><p class="sous">Ton suivi de paris, tous sports.</p></div>TICKET</div></body></html>`;

(async () => {
  fs.mkdirSync(IMG, { recursive: true });
  // Rien ne sort sur le réseau (voir tests/navigateur.js).
  const nav = await chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  const ctx = await nav.newContext({ viewport: { width: 390, height: Math.round(390 * H / L) }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris', reducedMotion: 'reduce', serviceWorkers: 'block' });
  await sim.brancher(ctx, sim.creerMonde());
  const p = await ctx.newPage(), atelier = await ctx.newPage();
  await atelier.goto('about:blank');
  /** L'écran affiché → img/NOM.webp */
  async function garder(nom) {
    await p.waitForTimeout(1500);                        // la courbe a fini de se dessiner (1 s)
    const png = (await p.screenshot()).toString('base64');
    const webp = await atelier.evaluate(async ([src, l, h]) => {
      const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode();
      const c = document.createElement('canvas'); c.width = l; c.height = h;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, l, h);
      return c.toDataURL('image/webp', .86).split(',')[1];
    }, [png, L, H]);
    const f = path.join(IMG, nom + '.webp');
    fs.writeFileSync(f, Buffer.from(webp, 'base64'));
    console.log('img/' + nom + '.webp : ' + Math.round(fs.statSync(f).size / 1024) + ' Ko');
  }
  await p.goto(sim.APP + '#exemple', { waitUntil: 'load' });
  await p.waitForFunction(() => window.BK && BK.Store && BK.Store.mode === 'demo' && BK.Auth.ready);
  await p.addStyleTag({ content: '#bk-gate,#bk-sync{display:none!important}' });      // le bandeau « exemple » : dit dans la page
  await garder('ecran-bankroll');
  for (const [vue, nom] of [['cal', 'ecran-calendrier'], ['profil', 'ecran-profil']]) {
    await p.evaluate(v => { BK.App.go('ana'); BK.UI.setAnaVue(v); window.scrollTo(0, 0); }, vue);
    await garder(nom);
  }

  // Le partage : le ticket et la phrase de la page elle-même.
  const page = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8');
  const logo = /<a class="brand".*?<\/a>/s.exec(page)[0], tk = /<div class="tk on"[\s\S]*?\n {10}<\/div>/.exec(page)[0].replace('<span>Exemple</span>', '<span>Ton pari</span>');
  const large = await nav.newContext({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' }), g = await large.newPage();
  await sim.brancher(large, sim.creerMonde());
  await large.route(sim.SITE + 'partage', r => r.fulfill({ contentType: 'text/html', body: PARTAGE.replace('LOGO', logo).replace('TICKET', tk) }));
  await g.goto(sim.SITE + 'partage', { waitUntil: 'load' });
  await g.evaluate(() => document.fonts.ready);
  await g.screenshot({ path: path.join(IMG, 'partage.png') });
  console.log('img/partage.png : ' + Math.round(fs.statSync(path.join(IMG, 'partage.png')).size / 1024) + ' Ko');
  await nav.close();
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
