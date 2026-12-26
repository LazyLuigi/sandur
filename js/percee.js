// Percee : un avion qui traverse la couche y laisse un trou. Il s'ouvre, laisse passer la lumiere, puis se referme.
// Idee du trou et de ses rayons : jet-threejs-video, M7mdt7 (licence MIT). Le dessin est dans glsl.js (trou) et clouds.js (faisceaux).
import { U, clamp, smooth } from './core.js';

const VIE = 32, OUVRE = 1.5, FERME = 17; // secondes
export class Percee {
  constructor() { this.T = []; this.h = new Map(); this.rayon = 230; this.vide(); }
  vide() { this.T.length = 0; this.h.clear(); for (const v of U.uTrou.value) v.set(0, 0, 0, 0); U.uTrouD.value.w = 0; }
  // milieu de la nappe basse, la ou elle est la plus dense
  milieu() { return U.uCloud.value.x + 0.42 * U.uNu.value.x; }
  // appelee a chaque pas pour chaque avion : a-t-il franchi le milieu de la couche ?
  suivre(p, t) {
    if (U.uNu.value.z < 0.5) { this.h.delete(p); return; } const y = p.pos.y - this.milieu(), a = this.h.get(p); this.h.set(p, y); if (a === undefined || a * y > 0 || y === a || Math.abs(a) > 60 || Math.abs(p.body.vel.y) < 16) return; const v = p.body.vel, k = -y / v.y; this.percer(p.pos.x + v.x * k, this.milieu(), p.pos.z + v.z * k, t, p.type === 'kria' ? 1 : 0.8);
  }
  lache(p) { this.h.delete(p); }
  percer(x, y, z, t, k = 1) {
    const W = U.uWind.value, q = { x: x + W.x, y: y + W.y, z: z + W.z, t, k, n: 0 }; for (const o of this.T) if (Math.hypot(o.x - q.x, o.z - q.z) < 170 && t - o.t < FERME) { o.t = Math.max(o.t, t - OUVRE); return; } // deja ouvert ici
    if (this.T.length > 1) { let pire = 0, m = -1; const c = U.uCam.value; this.T.forEach((o, i) => { const d = Math.hypot(o.x - W.x - c.x, o.z - W.z - c.z) + (t - o.t) * 260; if (d > m) { m = d; pire = i; } }); this.T.splice(pire, 1); } this.T.push(q);
  }
  update(t) {
    if (U.uNu.value.z < 0.5) { if (this.T.length || this.h.size) this.vide(); return; }
    const S = U.uSunDir.value, D = U.uTrouD.value, e = Math.max(S.y, 0.5), h = Math.hypot(S.x, S.z) || 1, g = Math.sqrt(1 - e * e) / h; D.set(S.x * g, e, S.z * g, smooth(0.2, 0.38, S.y) * smooth(0.78, 0.98, U.uCloud.value.z)); // des rayons seulement sous un ciel couvert : dans le bleu, ils ne viendraient de nulle part
    this.T = this.T.filter(o => t - o.t < VIE && t >= o.t - 0.1);
    for (let i = 0; i < 2; i++) { const o = this.T[i], v = U.uTrou.value[i]; if (!o) { v.set(0, 0, 0, 0); continue; } const a = Math.max(t - o.t, 0); v.set(o.x, o.y, o.z, this.rayon * o.k * (1 - Math.exp(-a / OUVRE * 1.6)) * clamp(1 - (a - FERME) / (VIE - FERME), 0, 1) + (a < 0.02 ? 2 : 0)); }
  }
}
