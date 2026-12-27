// Vol arcade, le meme pour tous : le joueur, ses ailiers, les ennemis.
// Le manche commande la vitesse de virage et la pente, la manette de gaz la vitesse ; l'inclinaison, l'incidence et les G suivent.
// La route etant connue exactement, on sait d'avance si elle touche le sol : les autres avions remontent d'eux-memes, le joueur recoit une alerte et peut activer une aide distincte.
// Les figures se posent par-dessus : la route continue, l'avion se cabre.
// Le pilote les tient lui-meme : tant qu'il tire, l'avion reste cabre ; tant qu'il vire, il glisse. Les gestes sont reconnus dans combos.js.
import { THREE, clamp, smooth, lerp } from './core.js';
import { G0 } from './flight.js';
const V3 = THREE.Vector3, a = new V3(), eu = new THREE.Euler(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), XA = new V3(1, 0, 0), ZA = new V3(0, 0, 1);
export const HAUTEUR_ASSISTEE = 1.90; // au-dessus du seuil de contact (1,60 m)
export const wrap = x => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };

// Manette de gaz : 0 tout en bas (aerofreins), 1 tout en haut (postcombustion). Vitesse visee, en metres par seconde.
const GAZ = [[0, 98], [0.10, 130], [0.5, 228], [0.86, 312], [0.90, 345], [1, 430]];
export function vitesse(L) { for (let i = 1; i < GAZ.length; i++) if (L <= GAZ[i][0]) return lerp(GAZ[i - 1][1], GAZ[i][1], (L - GAZ[i - 1][0]) / (GAZ[i][0] - GAZ[i - 1][0])); return 430; }
export function manette(v) { for (let i = 1; i < GAZ.length; i++) if (v <= GAZ[i][1]) return clamp(lerp(GAZ[i - 1][0], GAZ[i][0], (v - GAZ[i - 1][1]) / (GAZ[i][1] - GAZ[i - 1][1])), 0, 1); return 1; }
// vitesse de virage a fond, en radians par seconde : lent, on tourne court
export const taux = v => v < 240 ? lerp(1.02, 0.66, clamp((v - 100) / 140, 0, 1)) : lerp(0.66, 0.36, clamp((v - 240) / 190, 0, 1));

export const FIGURES = { cobra: ['Cobra', 'Cobra'], chandelle: ['Zoom Climb', 'Chandelle'], kulbit: ['Kulbit', 'Kulbit'], tranche: ['Knife Edge', 'Glissade'], tonneau: ['Barrel Roll', 'Tonneau'] }; // anglais, francais
// Gaz coupes sous COUPE, a fond au-dessus de PLEIN. Pendant un Cobra : gaz a fond, l'avion part a la verticale (chandelle) ; gaz toujours coupes et manche tire au bout de BASCULE secondes, il part en Kulbit.
export const COUPE = 0.13, PLEIN = 0.88, BASCULE = 1.0; const RELANCE = 1.7; // secondes pendant lesquelles les gaz a fond relancent l'avion plus fort, au sortir d'une freinee
const pli = (t, a, b, c, d) => smooth(a, b, t) * (1 - smooth(c, d, t)), TAU = 2 * Math.PI, NE = 48;

export class Vol {
  constructor(perf = 1) { this.perf = perf; this.lev = 0.55; this.turn = 0; this.climb = 0; this.hd = 0; this.ga = 0; this.hr = 0; this.gr = 0; this.bk = 0; this.al = 0.03; this.br = 0; this.tu = 0; this.cl = 0; this.fig = null; this.cd = 0; this.sv = 0; this.sd = null; this.turbo = 0; this.dur = 0; /* freinage en plus */ this.tire = 0; this.vire = 0; this.rel = 0; this.chasse = false; /* un ennemi vient de passer devant : manche relache, les gaz a fond lancent l'avion sur lui et non vers le ciel */ this.amorce = false; this.am = 0; this.bascule = null; this.po = { p: 0, r: 0 }; this.ep = new Float32Array(NE); this.er = new Float32Array(NE); this.ie = 0; this.ox = this.oy = 0; }
  // reprend la route, la pente et l'inclinaison de l'avion
  reset(b) { const v = b.vel, l = Math.max(v.length(), 1); this.hd = Math.atan2(v.x, -v.z); this.ga = Math.asin(clamp(v.y / l, -1, 1)); this.hr = this.gr = 0; this.bk = clamp(b.bank(), -1.4, 1.4); this.al = clamp(b.aoa, 0, 0.15); this.turn = this.climb = this.tu = this.cl = 0; this.fig = null; this.cd = 0; this.sv = 0; this.rel = 0; this.ox = this.oy = 0; this.amorce = false; this.bascule = null; this.am = 0; this.ep.fill(0); this.er.fill(0); }
  // un pas de la route seule : sert au vol et a la prevision du garde-sol
  static path(s, turn, climb, v, dt, vif = 1) {
    const h = turn * taux(v), m = lerp(1.12, 0.62, clamp((v - 170) / 260, 0, 1)) * vif; s.hr += (h - s.hr) * (1 - Math.exp(-dt / (Math.abs(h) < Math.abs(s.hr) ? 0.11 : 0.15))); const g = clamp((climb - s.ga) * 3.8, -m, m); s.gr += (g - s.gr) * (1 - Math.exp(-dt / 0.095)); s.hd += s.hr * dt; s.ga += s.gr * dt;
  }
  // k : figure, s : cote (-1 gauche, 1 droite), tenir : secondes pendant lesquelles un pilote automatique la tient (le joueur, lui, la tient au manche). Rend faux si l'avion n'est pas pret.
  figure(k, s, b, tenir) { if (this.fig || this.cd > 0 || !FIGURES[k]) return false; const monte = k === 'chandelle'; if (monte || k === 'kulbit') { k = 'cobra'; tenir = 9; } this.fig = { k, monte, s: s || 1, t: 0, ph: 0, t1: 0, p: 0.36 * this.am, p0: 0.36 * this.am, p1: 0, r: 0, v0: b.v, c0: clamp(this.ga, -0.5, 0.5), tenir }; return true; }
  get esquive() { const F = this.fig; return !!F && F.t > 0.08 && (F.k === 'tonneau' ? F.t < 0.75 : F.k === 'chandelle' ? F.t - F.t1 < 0.85 : F.ph !== 1 || F.t - F.t1 < 0.22); } // au coeur de la figure, plus rien ne l'accroche
  // avance la figure d'un pas : attitude de l'avion (cabrage F.p, roulis F.r), puis ce qu'elle fait a la route et a la vitesse
  joue(F, dt, o) {
    F.t += dt; const t = F.t, L = this.lev, va = ph => { F.ph = ph; F.t1 = t; F.p1 = F.p; }, tenu = F.tenir !== undefined ? t < F.tenir : F.k === 'tranche' ? this.vire * F.s > 0.3 : this.tire > 0.3; o.v = 0; o.kv = 3.2; o.acc = 0; o.vif = 1; o.fini = false; let u = t - F.t1;
    if (F.k === 'cobra') {
      if (F.monte ? t > 0.5 : F.tenir === undefined && L > PLEIN && F.p > 0.9 && !(this.chasse && (F.ph ? this.tire < 0.8 : !tenu))) { F.k = 'chandelle'; va(3); this.bascule = 'chandelle'; o.c = 1.42; o.vif = 2.3; }
      else if (!F.ph) { F.p = lerp(F.p0, 1.86, smooth(0, 0.42, t)) + 0.26 * smooth(0.42, BASCULE, t); o.v = lerp(70, 96, clamp((F.v0 - 240) / 200, 0, 1)) + 34 * L; o.kv = 6.2; o.c = F.c0 * 0.5 + 0.18 * pli(t, 0, 0.2, 0.7, 1.2) + 0.22 * L; o.t *= 0.3; if (t > 0.42 && !tenu) { va(1); this.rel = RELANCE; } else if (t >= BASCULE) { F.k = 'kulbit'; va(2); this.bascule = 'kulbit'; } }
      else { F.p = F.p1 * (1 - smooth(0, 0.78, u)); o.acc = 26 * L; o.c *= 0.4; o.t *= 0.8; o.fini = u >= 0.80; }
    } else if (F.k === 'chandelle') { F.p = F.p1 * (1 - smooth(0, 0.62, u)); o.c = 1.42; o.vif = 2.3; o.t *= 0.5; o.acc = 150 * (1 - smooth(0.85, 1.25, u)); o.fini = u >= 1.25; } // la route se redresse jusqu'a la verticale, toute la poussee derriere
    else if (F.k === 'kulbit') { u = Math.min(1, (t - F.t1) / 1.05); F.p = F.p1 + (TAU - F.p1) * u * u * (3 - 2 * u); if (u < 0.6) { o.v = 60 + 26 * L; o.kv = 5; } else { o.acc = 32 * L; this.rel = RELANCE; } o.c = u < 0.5 ? 0.42 : 0.04; o.t *= u < 0.5 ? 0.3 : 0.9; o.fini = u >= 1; }
    else if (F.k === 'tranche') {
      if (!F.ph) { F.r = F.s * 1.57 * smooth(0, 0.30, t); F.p = lerp(F.p0, 1.25, smooth(0, 0.40, t)); o.v = Math.max(88, F.v0 * 0.56); o.kv = 4.6; o.t = F.s * (0.25 + 0.65 * smooth(0, 0.45, t)) / this.perf; if (t > 0.70 && !tenu || t > 2.2) { va(1); this.rel = RELANCE; F.m = F.tenir !== undefined || tenu ? 1 : 0; } }
      else { const m = F.tenir !== undefined ? 1 : clamp(this.vire * F.s, 0, 1); F.m += (m - F.m) * (1 - Math.exp(-dt / 0.14)); F.r = F.s * 1.57 * (1 - smooth(0.08, 0.56, u)); F.p = F.p1 * (1 - smooth(0, 0.66, u)); o.acc = 26 * L; o.t = lerp(o.t, F.s * 1.85 / this.perf, F.m); o.fini = u >= 0.68; } o.c *= 0.5; // manche relache : le nez revient sur la route ; garde : l'avion mord et part dans la nouvelle direction
    } else { F.r = F.s * TAU * smooth(0, 1.06, t); F.p = 0.17 * pli(t, 0, 0.2, 0.8, 1.08); o.fini = t >= 1.10; } return o;
  }
  // Garde-sol joueur. Envisager une ressource en arc de cercle de rayon v / omega.
  // Pour chaque point devant nous, la corde vers le point donne le cap vertical
  // minimal, moins le demi-angle de l'arc. On ne prend jamais le controle du lacet.
  antiCrash(b, g, v, dt) {
    const p = b.pos, y = p.y - HAUTEUR_ASSISTEE, omega = 1.55;
    let limite = this.ga;
    for (let i = 0; i <= 16; i++) {
      const t = i ? i * 0.05 : dt, d = v * t, cap = this.hd + this.hr * t * 0.5;
      const dy = g.surf(p.x + Math.sin(cap) * d, p.z - Math.cos(cap) * d) - y;
      const angle = Math.atan2(dy, d) - (i ? Math.asin(Math.min(1, Math.hypot(d, dy) * omega / (2 * v))) : 0);
      limite = Math.max(limite, Math.min(1.35, angle));
    }
    if (limite > this.ga) {
      this.ga = limite;
      // Eviter d'accumuler du pique contre le plancher. Le pilote peut remonter aussitot.
      this.gr = Math.max(0, this.gr);
    }
  }
  step(b, dt, sol = 1e4, assistance = null) {
    const F = this.fig, P = this.po; let v = b.v, turn = this.turn, climb = this.climb, cible = vitesse(this.lev) * (1 + this.turbo), acc = this.turbo * 60, bT = null, vif = 1; P.p = P.r = 0; this.cd = Math.max(0, this.cd - dt);
    this.am += ((this.amorce && !F ? 1 : 0) - this.am) * (1 - Math.exp(-7 * dt)); P.p = 0.36 * this.am; // gaz coupes en plein virage : le nez rentre, la glissade est prete
    if (F) { const o = this.jo || (this.jo = {}); o.t = turn; o.c = climb; this.joue(F, dt, o); turn = o.t; climb = o.c; vif = o.vif; if (F.k !== 'tonneau') bT = 0; if (o.v) { v += (o.v - v) * (1 - Math.exp(-o.kv * dt)); cible = v; } acc += o.acc; P.p = F.p; P.r = F.r; if (o.fini) { this.fig = null; this.cd = F.k === 'tonneau' ? 0.3 : 0.45; P.p = P.r = 0; } }
    { const i = this.ie = (this.ie + 1) % NE; this.ep[i] = P.p; this.er[i] = P.r; } // garde un instant : les ailiers en patrouille rejouent ces mouvements avec un leger retard
    if (this.rel > 0) { this.rel -= dt; if (this.lev > PLEIN && !(this.fig && this.fig.k !== 'tranche' && !this.fig.ph)) acc += 56; } // apres une freinee, gaz a fond : un grand coup de pied au derriere
    if (this.sv > 0) { this.sv -= dt; turn = this.sd.turn / this.perf; climb = this.sd.climb; } this.tu = turn; this.cl = climb;
    b.thr += (clamp(this.lev / 0.86, 0, 1) - b.thr) * (1 - Math.exp(-5 * dt)); b.ab += ((this.lev > PLEIN || this.turbo ? 1 : 0) - b.ab) * (1 - Math.exp(-6 * dt)); b.brake += (smooth(0.13, 0.05, this.lev) - b.brake) * (1 - Math.exp(-8 * dt));
    v += clamp((cible - v) * (1 + this.dur / 70), -34 - 40 * b.brake - this.dur, this.sv > 0 ? 0 : 27 + 24 * b.ab + acc) * dt; if (!F) v -= (G0 * 1.5 * (this.sv > 0 ? Math.max(0, Math.sin(this.ga)) : Math.sin(this.ga)) + Math.abs(this.hr) * v * 0.035) * dt; v = clamp(v, 58, 460 * (1 + this.turbo));
    Vol.path(this, turn * this.perf, climb, v, dt, vif); if (this.hd > Math.PI) this.hd -= 2 * Math.PI; else if (this.hd < -Math.PI) this.hd += 2 * Math.PI;
    if (assistance) this.antiCrash(b, assistance, v, dt);
    const cg = Math.cos(this.ga), sg = Math.sin(this.ga), sh = Math.sin(this.hd), ch = Math.cos(this.hd); b.vel.set(sh * cg, sg, -ch * cg).multiplyScalar(v); b.pos.addScaledVector(b.vel, dt); b.v = v; b.mach = v / (340 - b.pos.y * 0.0040);
    if (this.fig && this.fig.k === 'tranche' && !this.fig.ph) { const e = this.fig.s * 48 * pli(this.fig.t, 0.04, 0.16, 0.30, 0.62) * dt; b.pos.x += ch * e; b.pos.z += sh * e; } // glissade : il se jette de cote
    // tonneau : l'avion s'enroule autour de sa route
    { let ox = 0, oy = 0; if (this.fig && this.fig.k === 'tonneau') { const R = Math.min(10, Math.max(0, sol - 6) * 0.35), f = 2 * Math.PI * smooth(0, 1.06, this.fig.t); ox = this.fig.s * R * Math.sin(f); oy = R * (1 - Math.cos(f)); } const dx = ox - this.ox, dy = oy - this.oy; this.ox = ox; this.oy = oy; if (dx || dy) { b.pos.x += ch * dx - sh * sg * dy; b.pos.y += cg * dy; b.pos.z += sh * dx + ch * sg * dy; } }
    const aL = this.hr * v * cg, aV = this.gr * v + G0 * cg, n = Math.hypot(aL, aV) / G0 * (aV < 0 && Math.abs(aL) < 6 ? -1 : 1); b.g = clamp(1 + (n - 1) * 0.5, -3, 9.6); // facteur de charge montre : ces virages sont bien plus serres que nature
    if (bT === null) bT = clamp(Math.sign(this.hr) * 1.42 * (1 - Math.exp(-Math.abs(this.hr) / 0.20)), -1.4, 1.4); const k = 1 - Math.exp(-dt / 0.12); this.br = clamp((bT - this.bk) * k, -5.6 * dt, 5.6 * dt); this.bk += this.br; this.al += (clamp(0.018 + 0.0145 * (b.g - 1), -0.06, 0.15) - this.al) * (1 - Math.exp(-dt / 0.11));
    this.oriente(b, this.hd, this.ga); if (this.fig && P.p > 0.5) b.g = Math.max(b.g, 7.6);
  }
  oriente(b, hd, ga) { const P = this.po; b.q.setFromEuler(eu.set(ga, -hd, -this.bk, 'YXZ')); if (P.r) b.q.multiply(q2.setFromAxisAngle(ZA, -P.r)); b.q.multiply(q1.setFromAxisAngle(XA, this.al + P.p)); b.w.set(0, 0, 0); b.aoa = this.al + P.p; b.beta = 0; b.axes(); }
  // attitude seule, pour un ailier en patrouille serree : sa place est tenue par un ressort (ia.js) ; s'il suit le chef de pres, il refait ses figures, ret secondes plus tard
  pas(b, hd, ga, chef, ret) { const P = this.po; if (chef) { const i = (chef.ie - Math.round(ret * 90) + 2 * NE) % NE; P.p = chef.ep[i]; P.r = chef.er[i]; } else P.p = P.r = 0; this.oriente(b, hd, ga); }
  // Garde-sol : tant qu'une ressource est encore possible, on laisse faire ; sinon la meilleure des trois (tout droit, gauche, droite) prend la main un instant.
  // ce que la route va faire si l'on ne touche a rien : ordres du pilote, corriges par la figure en cours
  suite(o) { const F = this.fig; o.t = this.turn * this.perf; o.c = this.climb; if (F) { if (F.k === 'tranche') { o.t = F.s * (F.tenir !== undefined || this.vire * F.s > 0.3 ? 1.35 : 0.5); o.c *= 0.5; } else if (F.k === 'chandelle') { o.t *= 0.5; o.c = 1.42; } else if (F.k !== 'tonneau') { o.t *= 0.5; o.c = F.ph === 1 ? o.c * 0.4 : F.c0 * 0.5 + 0.15; } } return o; }
  // Alerte au sol : si l'on garde les ordres du moment pendant R secondes (le temps de reagir), puis que l'on tire a fond, passe-t-on encore ? Rend 0, ou l'urgence, jusqu'a 1.
  // deja : l'alerte sonne ; elle ne se tait que lorsque l'on peut remettre l'avion a plat sans toucher la pente devant soi.
  danger(b, ground, rock, deja, R = 1.0, assiste = false) {
    // Le plancher assure le relief, mais les aiguilles et les arches restent dangereuses.
    if (assiste) {
      const S = this.suite(So);
      return marge(this, b, ground, rock, S.t, S.c, R + 0.5, 0, 0, 0, 0, true) < 0 ? clamp(1.3 - Tc / 1.5, 0.25, 1) : 0;
    }
    const S = this.suite(So), t0 = S.t, c0 = S.c, pres = (p, r) => rock(p, r - 6), sur = marge(this, b, ground, pres, t0, c0, 3.6, 2) >= 2, tc = Tc, m = 6 + Math.max(0, -b.vel.y) * 0.10; if (sur) return deja && marge(this, b, ground, pres, t0, Math.min(c0, 0), 3.0, 4) < 4 ? 0.3 : 0;
    for (const k of [0, -1, 1]) if (marge(this, b, ground, rock, k, k ? 1 : 1.12, R + 3.2, m - 1, R, t0, c0) >= m) return 0; return clamp(1.3 - tc / 2.6, 0.25, 1);
  }
  veille(b, ground, rock, T = 5) { const g = garde(this, b, ground, rock, this.sv > 0 ? this.sd : null, T); if (g) { this.sd = g; this.sv = 0.30; } return !!g; }
}

const Sv = { hd: 0, ga: 0, hr: 0, gr: 0 }, So = { t: 0, c: 0 }; let Tc = 99; // Tc : dans combien de secondes la derniere route calculee passe sous la marge demandee
function marge(e, b, ground, rock, turn, climb, T, stop, R = 0, t0 = 0, c0 = 0, assiste = false) { // marge la plus faible le long d'une route ; les R premieres secondes suivent les ordres t0, c0
  Tc = 99;
  Sv.hd = e.hd; Sv.ga = e.ga; Sv.hr = e.hr; Sv.gr = e.gr; let x = b.pos.x - Math.cos(e.hd) * e.ox, y = b.pos.y - e.oy, z = b.pos.z - Math.sin(e.hd) * e.ox, c = 1e9, dt = 0.03; const v = b.v; /* la route, pas l'enroulement du tonneau */ const d1 = Math.min(0.075, 15 / v); dt = Math.min(dt, d1); for (let s = 0; s < T; s += dt) { if (s > 0.55) dt = d1; const g0 = Sv.ga, h0 = Sv.hd, d = s < R; Vol.path(Sv, d ? t0 : turn, d ? c0 : climb, v, dt); const ga = (g0 + Sv.ga) / 2, hd = (h0 + Sv.hd) / 2, cg = Math.cos(ga); x += Math.sin(hd) * cg * v * dt; y += Math.sin(ga) * v * dt; z -= Math.cos(hd) * cg * v * dt; const h = ground.surf(x, z); if (assiste) y = Math.max(y, h + HAUTEUR_ASSISTEE); const q = y - h; if (q < c) c = q; if (y < 100 && rock && rock(a.set(x, y, z), 9)) c = Math.min(c, -40); if (c < stop) { Tc = s; break; } } return c;
}
function garde(e, b, ground, rock, prev, T) { // rend null si tout va bien, sinon { turn, climb }
  const near = rock && ((p, r) => rock(p, r - 5)), S = e.suite(So); const bas = e.fig && e.fig.k === 'tonneau' ? 15 : 6; if (marge(e, b, ground, near, S.t, S.c, T, bas) >= bas) return null;
  // au ras d'un terrain plat, on laisse descendre plus bas
  const h0 = ground.surf(b.pos.x, b.pos.z); let ru = 0; for (const k of [-0.35, 0, 0.35]) for (const t of [0.6, 1.3, 2.1, 3]) ru = Math.max(ru, ground.surf(b.pos.x + (b.vel.x - b.vel.z * k) * t, b.pos.z + (b.vel.z + b.vel.x * k) * t) - h0); const m = 9 + b.v * 0.045 * smooth(1.5, 14, ru) + Math.max(0, -b.vel.y) * 0.085 + (bas - 6);
  const t0 = prev ? prev.turn : 0; let c = marge(e, b, ground, rock, t0, t0 ? 1.0 : 1.12, 4.6, -90); if (c > m + (prev ? 4 : 0)) return null; let best = c + 14, r = { turn: t0, climb: t0 ? 1.0 : 1.12, clear: c };
  if (c < m) for (const k of [0, -1, 1]) if (k !== t0) { c = marge(e, b, ground, rock, k, k ? 1.0 : 1.12, 4.6, -90); if (c > best) { best = c; r = { turn: k, climb: k ? 1.0 : 1.12, clear: c }; } } return r;
}
