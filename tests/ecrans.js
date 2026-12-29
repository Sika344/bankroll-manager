/* ══════════════════════════════════════════════════════════════════════════
   L'image qui s'affiche quand on partage le lien du site dans une messagerie
   (img/partage.png) : le titre et le bilan de la page de vente elle-même.

     node tests/ecrans.js     la réécrit (à relancer quand le titre ou le bilan changent)
   ════════════════════════════════════════════════════════════════════════ */
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright'), sim = require('./simulation.js');
const RACINE = path.resolve(__dirname, '..'), IMG = path.join(RACINE, 'img');

const PARTAGE = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><link rel="stylesheet" href="css/accueil.css"><style>
  body{width:1200px;height:630px;overflow:hidden;background:#07070a}
  .p{display:grid;grid-template-columns:1fr 412px;gap:40px;height:630px;padding:0 58px 0 64px;align-items:center}
  h1{font-size:76px;line-height:.97} .sous{margin-top:26px;font-size:32px;color:var(--gris)} .brand{font-size:30px;gap:14px;margin-bottom:30px} .brand-logo{width:46px;height:46px}
  .bilan{display:block;margin:0} .bilan-p{--dent:10px;padding:32px 28px 38px;transform:rotate(3deg);clip-path:inset(1px 0)} .bilan-h{font-size:16px;padding-bottom:12px} .bilan-h .i{display:none}
  .bilan-v{padding-top:20px} .bilan-v b{font-size:51px} .bilan-v i{font-size:24px;border-width:4px;border-radius:8px} .bilan-c{height:128px!important;margin-top:20px!important} .bilan-c path{stroke-width:3px}
  .bilan ul{margin-top:20px;padding-top:14px} .bilan li{font-size:25px} .bilan li b{font-size:29px} .bilan .ko path{stroke-width:2.8px} .bilan .ko svg{left:-19px;width:calc(100% + 38px)}
</style></head><body><div class="p"><div>LOGO<h1>Sais-tu vraiment <span class="ens">si tu es <b>rentable ?</b></span></h1><p class="sous">Ton suivi de paris, tous sports.</p></div>BILAN</div></body></html>`;

(async () => {
  fs.mkdirSync(IMG, { recursive: true });
  // Rien ne sort sur le réseau (voir tests/navigateur.js).
  const nav = await chromium.launch({ args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND'] });
  // Le partage : le bilan et la phrase de la page elle-même.
  const page = fs.readFileSync(path.join(RACINE, 'index.html'), 'utf8');
  const logo = /<a class="brand".*?<\/a>/s.exec(page)[0], bilan = /<a class="bilan"[\s\S]*?<\/a>/.exec(page)[0];
  const large = await nav.newContext({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' }), g = await large.newPage();
  await sim.brancher(large, sim.creerMonde());
  await large.route(sim.SITE + 'partage', r => r.fulfill({ contentType: 'text/html', body: PARTAGE.replace('LOGO', logo).replace('BILAN', bilan) }));
  await g.goto(sim.SITE + 'partage', { waitUntil: 'load' });
  await g.evaluate(() => document.fonts.ready);
  await g.screenshot({ path: path.join(IMG, 'partage.png') });
  console.log('img/partage.png : ' + Math.round(fs.statSync(path.join(IMG, 'partage.png')).size / 1024) + ' Ko');
  await nav.close();
})().then(() => process.exit(0), e => { console.error(e); process.exit(1); });
