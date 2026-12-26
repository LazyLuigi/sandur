// Etat d'un avion, et modele de vol physique : portance, trainee induite, onde de choc. Il sert aux chutes ; le pilotage est dans vol.js.
import { THREE, clamp, smooth } from './core.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
export const G0 = 9.81;

export const SPEC = {
  kria: { m: 17000, S: 56, cla: 4.3, aMax: 0.42, cd0: 0.0212, k: 0.125, wave: 0.030, dry: 150e3, ab: 292e3, gMax: 11, gMin: -3.5, pr: 1.05, rr: 4.4, tp: 0.13, tr: 0.10 },
  hrafn: { m: 14500, S: 72, cla: 3.7, aMax: 0.38, cd0: 0.0195, k: 0.150, wave: 0.075, dry: 138e3, ab: 170e3, gMax: 8.2, gMin: -2.5, pr: 0.85, rr: 2.9, tp: 0.17, tr: 0.15 },
};
const a = new V3(), b = new V3(), F = new V3(), q1 = new Q4(), q2 = new Q4();

export class Body {
  constructor(type) { this.s = SPEC[type]; this.type = type; this.pos = new V3(); this.vel = new V3(0, 0, -240); this.q = new Q4(); this.w = new V3(); this.thr = 0.7; this.ab = 0; this.brake = 0; this.g = 1; this.aoa = 0; this.beta = 0; this.mach = 0.7; this.v = 240; this.fwd = new V3(0, 0, -1); this.up = new V3(0, 1, 0); this.right = new V3(1, 0, 0); this.pf = 1; }
  place(x, y, z, heading, v, pitch = 0) { this.pos.set(x, y, z); this.q.setFromEuler(new THREE.Euler(pitch, -heading, 0, 'YXZ')); this.axes(); this.vel.copy(this.fwd).multiplyScalar(v); this.v = v; this.w.set(0, 0, 0); this.g = 1; this.aoa = 0; }
  axes() { this.fwd.set(0, 0, -1).applyQuaternion(this.q); this.up.set(0, 1, 0).applyQuaternion(this.q); this.right.set(1, 0, 0).applyQuaternion(this.q); }
  // c : { pitch, roll, yaw } dans [-1, 1]
  step(dt, c) {
    const s = this.s, v = Math.max(this.vel.length(), 1), rho = 1.225 * Math.exp(-Math.max(this.pos.y, 0) / 9200); this.v = v; this.mach = v / (340 - this.pos.y * 0.0040);
    q1.copy(this.q).invert(); a.copy(this.vel).applyQuaternion(q1); const al = Math.atan2(-a.y, Math.max(-a.z, 1)), be = Math.asin(clamp(a.x / v, -1, 1)); this.aoa = al; this.beta = be;
    const qS = 0.5 * rho * v * v * s.S, A = Math.abs(al), sg = Math.sign(al), st = smooth(s.aMax, s.aMax + 0.30, A); let cl = s.cla * al * (1 - st) + st * sg * 0.75; const cd = s.cd0 + s.k * cl * cl + s.wave * smooth(0.90, 1.07, this.mach) + st * 0.55 + this.brake * 0.075 + 0.5 * be * be;
    const Lm = qS * cl, lim = s.gMax * 1.12 * s.m * G0, L = clamp(Lm, -lim * 0.45, lim); this.g = L / (s.m * G0);
    b.copy(this.vel).multiplyScalar(1 / v); a.crossVectors(this.right, b).normalize(); // direction de portance
    F.copy(a).multiplyScalar(L).addScaledVector(b, -qS * cd).addScaledVector(this.right, -qS * 1.25 * be);
    const T = (s.dry * this.thr + (s.ab - s.dry) * this.ab) * Math.pow(rho / 1.225, 0.75) * this.pf; F.addScaledVector(this.fwd, T); F.y -= s.m * G0; this.vel.addScaledVector(F, dt / s.m);
    // commandes de vol electriques
    const gr = s.gMax * G0 / v, auth = smooth(45, 130, v); let p = c.pitch >= 0 ? c.pitch * Math.min(s.pr, gr) : c.pitch * Math.min(s.pr * 0.6, -s.gMin * G0 / v); if (p > 0) p *= smooth(s.aMax * 1.06, s.aMax * 0.80, al); else p *= smooth(-0.24, -0.14, al); p *= auth; p -= al * (1 - auth) * 0.9; if (al > s.aMax) p -= (al - s.aMax) * 2.2;
    const r = -c.roll * s.rr * clamp(v / 190, 0.30, 1) * auth, y = -c.yaw * 0.32 * auth - be * 2.6;
    const kp = 1 - Math.exp(-dt / s.tp), kr = 1 - Math.exp(-dt / s.tr); this.w.x += (p - this.w.x) * kp; this.w.z += (r - this.w.z) * kr; this.w.y += (y - this.w.y) * kp;
    const w = this.w, m = w.length(); if (m > 1e-5) { a.copy(w).multiplyScalar(1 / m); this.q.multiply(q2.setFromAxisAngle(a, m * dt)).normalize(); }
    this.pos.addScaledVector(this.vel, dt); this.axes();
  }
  bank() { return Math.atan2(-this.right.y, this.up.y); } // positif a droite
}
