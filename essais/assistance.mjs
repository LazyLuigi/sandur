// Même piqué au-dessus de la mer, avec et sans aide, puis une montée de terrain.
import assert from 'node:assert/strict';
import { mk, ctl } from './sim.mjs';

const { g } = mk();
assert.equal(g.w.antiCrash, false, 'Aide désactivée par défaut');
function depart(x, z, aide) {
  g.begin('libre');
  g.state = 'jeu';
  g.w.antiCrash = aide;
  const p = g.player;
  p.body.place(x, g.g.surf(x, z) + 70, z, 0, 240);
  p.vol.reset(p.body);
  p.vol.ga = -0.35;
  p.agl = 70;
  return p;
}

function voler(secondes, sy, sx = 0) {
  const p = g.player;
  for (let i = 0; i < secondes * 60 && p.alive; i++) {
    g.update(1 / 60, ctl({ gaz: 0.55, sy, sx }));
    if (!g.w.antiCrash) continue;
    const hauteur = p.pos.y - g.g.surf(p.pos.x, p.pos.z);
    assert.ok(hauteur >= 1.90 - 1e-6, 'Passage sous le plancher');
    assert.ok(Math.abs(hauteur - p.agl) < 1e-6, 'Hauteur affichée incohérente');
    assert.equal(p.hp, 100, 'Contact avec le sol malgré l’aide');
  }
}

const temoin = depart(-3000, 13500, false);
voler(3, -1);
assert.ok(!temoin.alive, 'Sans aide, le piqué doit finir en crash');

const mer = depart(-3000, 13500, true);
voler(3, -1);
assert.ok(mer.agl <= 2, 'Le joueur doit pouvoir raser la mer');
voler(1, -1, 0.8);
assert.ok(mer.agl <= 2 && mer.vol.hd > 0.1, 'Virage au ras de la mer');
voler(1, 1);
assert.ok(mer.agl > 15, 'Le joueur doit pouvoir remonter');
g.w.damage(mer, 25, null, 'missile');
assert.equal(mer.hp, 75, 'Les dégâts de combat restent actifs');

const pente = depart(1800, 3000, true);
const sol = pente.pos.y - pente.agl;
voler(3, -1);
assert.ok(pente.pos.y - pente.agl > sol + 80, 'Le trajet doit franchir une pente marquée');
// Une aiguille en mer reste un obstacle, même avec le plancher actif.
const roc = depart(620, 9250, true);
roc.body.place(620, 1.90, 9250, 0, 210);
roc.vol.reset(roc.body);
roc.agl = 1.90;
let alerte = false;
for (let i = 0; i < 90 && roc.alive; i++) {
  g.update(1 / 60, ctl({ gaz: 0.55, sy: -1 }));
  if (g.alerte && roc.alive) alerte = true;
}
assert.ok(alerte && !roc.alive, 'Les rochers doivent encore déclencher une alerte et une collision');
console.log('Piqué, virage, reprise de montée, dégâts, relief et rochers vérifiés.');
