// Petit serveur local, sans dépendance.
//   node serveur.mjs              ordinateur seulement, http://localhost:8000
//   node serveur.mjs --reseau     visible aussi du téléphone, sur le même Wi-Fi
//   node serveur.mjs --port 9000  autre port
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = path.dirname(fileURLToPath(import.meta.url));
const TYPES = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2', mp3: 'audio/mpeg',
};

export function creer(racine = RACINE) {
  return http.createServer((demande, reponse) => {
    const fin = (code, texte = '') => { reponse.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' }); reponse.end(texte); };
    if (demande.method !== 'GET' && demande.method !== 'HEAD') return fin(405, 'Lecture seule');
    let chemin;
    try { chemin = decodeURIComponent(new URL(demande.url, 'http://local').pathname); } catch { return fin(400, 'Adresse invalide'); }
    if (chemin.endsWith('/')) chemin += 'index.html';
    const fichier = path.join(racine, chemin);
    if (!fichier.startsWith(racine + path.sep) || chemin.includes('\0')) return fin(403, 'Hors du projet');
    fs.stat(fichier, (erreur, info) => {
      if (erreur || !info.isFile()) return fin(404, 'Introuvable : ' + chemin);
      reponse.writeHead(200, { 'content-type': TYPES[path.extname(fichier).slice(1).toLowerCase()] || 'application/octet-stream', 'content-length': info.size, 'cache-control': 'no-cache' });
      if (demande.method === 'HEAD') return reponse.end();
      fs.createReadStream(fichier).on('error', () => reponse.destroy()).pipe(reponse);
    });
  });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const reseau = process.argv.includes('--reseau'), k = process.argv.indexOf('--port');
  let port = +(k > 0 ? process.argv[k + 1] : process.env.PORT) || 8000, essais = 0;
  const serveur = creer();
  serveur.on('error', e => {
    if (e.code === 'EADDRINUSE' && essais++ < 20) return serveur.listen(++port, reseau ? undefined : 'localhost');
    console.error(e.message); process.exit(1);
  });
  serveur.on('listening', () => {
    console.log(`\nSandur tourne sur  http://localhost:${port}`);
    if (reseau) for (const liste of Object.values(os.networkInterfaces())) for (const a of liste || []) if (a.family === 'IPv4' && !a.internal) console.log(`Depuis le téléphone  http://${a.address}:${port}`);
    console.log('Ctrl+C pour arrêter.\n');
  });
  serveur.listen(port, reseau ? undefined : 'localhost');
}
