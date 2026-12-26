// Refait les traductions WGSL du jeu : à lancer après toute modification d'un shader ou d'un réglage de js/quality.js.
//   node fabrication/webgpu/refaire.mjs            les quatre niveaux
//   node fabrication/webgpu/refaire.mjs moyenne    un seul niveau
// 1. ouvre le jeu dans Chromium et note tous ses shaders  2. GLSL -> SPIR-V -> WGSL  3. range le tout dans assets/wgsl_<niveau>.png
// Il faut : npm install, npx playwright install chromium, cargo install naga-cli --version 31.0.1 (ou NAGA=/chemin/vers/naga)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { creer } from '../../serveur.mjs';
import { traduireTout } from './traduire.mjs';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const niveaux = process.argv.length > 2 ? process.argv.slice(2) : ['basse', 'moyenne', 'haute', 'ultra'];
const naga = process.env.NAGA || 'naga';
if (spawnSync(naga, ['--version']).error) { console.error('naga est introuvable. Installe-le avec  cargo install naga-cli --version 31.0.1  ou indique son chemin dans NAGA.'); process.exit(1); }
const { chromium } = await import('playwright').catch(() => { console.error('Lance d\'abord  npm install  puis  npx playwright install chromium'); process.exit(1); });

// PNG gris, une ligne de 2048 octets par rangée : compression sans perte, relue par grayPNG dans js/assets.js
function png(donnees, largeur = 2048) {
  const h = Math.ceil(donnees.length / largeur), brut = Buffer.alloc(h * (largeur + 1));
  for (let y = 0; y < h; y++) donnees.copy(brut, y * (largeur + 1) + 1, y * largeur, Math.min(donnees.length, (y + 1) * largeur));
  const bloc = (type, d) => { const t = Buffer.concat([Buffer.from(type), d]), o = Buffer.alloc(t.length + 8); o.writeUInt32BE(d.length, 0); t.copy(o, 4); o.writeUInt32BE(zlib.crc32 ? zlib.crc32(t) : crc(t), t.length + 4); return o; };
  const tete = Buffer.alloc(13); tete.writeUInt32BE(largeur, 0); tete.writeUInt32BE(h, 4); tete[8] = 8;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc('IHDR', tete), bloc('IDAT', zlib.deflateSync(brut, { level: 9 })), bloc('IEND', Buffer.alloc(0))]);
}
function crc(b) { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; }

const serveur = creer(RACINE); await new Promise(ok => serveur.listen(0, '127.0.0.1', ok));
const adresse = `http://127.0.0.1:${serveur.address().port}/`, navigateur = await chromium.launch({ args: ['--ignore-gpu-blocklist'] });
let ratees = 0;
for (const q of niveaux) {
  const contexte = await navigateur.newContext({ viewport: { width: 320, height: 200 } }), page = await contexte.newPage();
  await page.addInitScript(q => { window.__prog = []; localStorage.setItem('sandur.q', JSON.stringify(q)); localStorage.setItem('sandur.moteur', '"webgl"'); }, q);
  await page.goto(adresse); await page.waitForFunction(() => window.__sandur, null, { timeout: 600000 });
  const programmes = await page.evaluate(() => [...new Map(window.__prog.map(p => [JSON.stringify(p), p])).values()]); await contexte.close();
  const { textes, echecs } = traduireTout(programmes, { naga, dossier: fs.mkdtempSync(path.join(os.tmpdir(), 'sandur-')) }); ratees += echecs;
  const json = Buffer.from(JSON.stringify(textes)), longueur = Buffer.alloc(4); longueur.writeUInt32LE(json.length);
  if (!echecs) fs.writeFileSync(path.join(RACINE, `assets/wgsl_${q}.png`), png(Buffer.concat([longueur, json])));
  console.log(`${q} : ${Object.keys(textes).length} programmes traduits${echecs ? `, ${echecs} en échec, fichier laissé tel quel` : ''}`);
}
await navigateur.close(); serveur.close(); process.exit(ratees ? 1 : 0);
