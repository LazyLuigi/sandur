// Parties jouées par des pilotes automatiques, sans affichage : à relancer après un changement du vol, de l'IA ou des règles.
//   npm run essais              tout
//   npm run essais race combat   seulement ceux-là
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const ESSAIS = {
  vol: 'virages, gaz, pouces au hasard et figures près du sol, avec un pilote qui obéit à l\'alerte',
  hasard: 'gaz et manche jetés au hasard près du sol : combien de vols perdus',
  sol: 'l\'alerte laisse-t-elle le temps de remonter ? rebond ou explosion selon l\'angle',
  assistance: 'aide anti-crash au ras de l’eau et sur le relief, avec témoin sans aide',
  combos: 'chaque figure est reconnue, et rien d\'autre ne la déclenche',
  pouces: 'les mêmes gestes avec des pouces imprécis',
  figures: 'le poursuivant passe devant',
  poursuite: 'un ennemi se colle, le Cobra le fait passer devant, le canon l\'abat',
  camera: 'pendant le dépassement au ralenti : l\'ennemi reste à l\'image et ne traverse pas la caméra',
  missiles: 'chaque esquive, déclenchée à différents moments avant l\'impact',
  patrouille: 'les ailiers tiennent leur place, puis reviennent après chaque vague',
  combat: 'des vagues jouées par un pilote moyen (BOT=passif, moyen ou bon)',
  engins: 'les engins au sol : arrivée, obus, missiles, réaction en chaîne, ailiers à l\'assaut',
  race: 'parcours d\'entraînement de bout en bout',
  radio: 'ce qui se dit à la radio, et à quel rythme',
  relais: 'départ : vol droit tant qu\'on ne pique pas, passage sans saut, loin du relief',
  commandes: 'souris, clavier et manette de jeu',
  cadence: 'réglage automatique de la résolution',
};
if (!fs.existsSync(path.join(ICI, 'relief.u16'))) { console.error('Il manque le relief : lance d\'abord  python3 essais/relief.py'); process.exit(1); }
const demandes = process.argv.slice(2), inconnus = demandes.filter(n => !ESSAIS[n]);
if (inconnus.length) { console.error('Essai inconnu : ' + inconnus.join(', ') + '. Au choix : ' + Object.keys(ESSAIS).join(', ')); process.exit(1); }
let rates = 0;
for (const nom of demandes.length ? demandes : Object.keys(ESSAIS)) {
  const t = Date.now(); console.log(`\n${nom} : ${ESSAIS[nom]}`);
  const r = spawnSync(process.execPath, [path.join(ICI, nom + '.mjs')], { stdio: 'inherit' });
  if (r.status) rates++; console.log(`(${((Date.now() - t) / 1000).toFixed(0)} s)`);
}
process.exit(rates ? 1 : 0);
