// Les figures se font au manche et a la manette de gaz, comme un enchainement de pilotage. Chaque position des gaz a la sienne :
//   gaz au minimum, puis tirer : Cobra. De la, deux suites (la bascule est dans vol.js) : tirer encore une seconde, gaz toujours bas : Kulbit ; gaz a fond : chandelle
//   en virage serre, gaz coupes puis remis a fond : glissade sur la tranche, tenue tant que l'on vire
//   gaz a fond, deux coups de manche secs du meme cote : tonneau
import { COUPE, PLEIN } from './vol.js';
const DELAI = 1.2; // secondes pour remettre les gaz a fond apres les avoir coupes

export class Combos {
  constructor() { this.zero(); }
  zero() { this.pret = true; this.cote = 0; this.reste = 0; this.t = 0; this.repos = 0; this.coup = 0; this.debut = 0; this.un = null; }
  // x, y : manche (y positif : tirer, le nez monte). gaz : 0 a 1. inclinaison : celle de l'avion. Rend la figure demandee ou null ; l'appelant confirme avec fait().
  lire(dt, x, y, gaz, inclinaison) {
    this.t += dt; const ax = Math.abs(x), s = x < 0 ? -1 : 1, coupe = gaz < COUPE, plein = gaz > PLEIN; let q = null;
    if (y < 0.3 || gaz > 0.3) this.pret = true; // entre deux Cobra, il faut relacher le manche ou remettre les gaz
    if (coupe && this.pret && y > 0.62 && y >= ax) q = { k: 'cobra', s: 1 };
    // glissade : on vire, l'avion est sur le cote, on coupe ; il reste DELAI secondes pour mettre a fond, toujours en virage
    if (gaz < COUPE + 0.07 && ax > 0.5 && ax > y && Math.abs(inclinaison) > 0.55) { this.cote = s; this.reste = DELAI; } else if (this.reste > 0) { this.reste -= dt; if (ax < 0.35 || s !== this.cote) this.reste = 0; }
    if (this.reste > 0 && plein) q = { k: 'tranche', s: this.cote };
    // tonneau : deux coups brefs, bien francs, l'un apres l'autre
    if (ax < 0.35) { if (this.coup) { if (this.t - this.debut > 0.22) this.un = null; this.coup = 0; } this.repos = this.t; }
    else if (ax > 0.85 && !this.coup) { this.coup = s; this.debut = this.t; const sec = this.t - this.repos < 0.14; if (sec && plein && this.un && this.un.s === s && this.t - this.un.t < 0.42) { q = { k: 'tonneau', s }; this.un = null; } else this.un = sec ? { s, t: this.t } : null; }
    return q;
  }
  fait(k) { if (k === 'cobra') this.pret = false; if (k === 'tranche') this.reste = 0; }
  get arme() { return this.reste > 0; } // glissade prete : il ne manque que les gaz
}
