// Ceux d'en bas : chars antiaeriens, lance-missiles et camions-citernes. Ils arrivent en colonne sur les terrains plats, puis se postent.
// Le char remplit le ciel d'obus qui eclatent autour de toi ; le lance-missiles tire quand il te voit ; la citerne, touchee, emporte ses voisins.
// Ce fichier contient leurs modeles, leur conduite, leurs tirs et leur fin. Les vagues, le score et la visee restent dans game.js.
import { THREE, U, pick, mat, clamp, smooth, lerp, damp, rand, randn } from './core.js';
import { models, image, tex } from './assets.js';
import { FS_SKIN, LITU } from './aircraft.js';
import { HEAD } from './glsl.js';
import { SOL } from './terrain.js';
import { wrap } from './vol.js';
const V3 = THREE.Vector3, v1 = new V3(), v2 = new V3(), v3 = new V3(), n1 = new V3(), UP = new V3(0, 1, 0), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), EU = new THREE.Euler();

// Pistes : segments droits, plats et secs (x, z, x, z), choisis sur la carte du relief, loin des rivieres et des fermes
const PISTES = [[4553, 5553, 5047, 6047], [-4527, 5762, -4273, 7038], [4946, 295, 5454, 505], [473, 2962, 727, 4238], [1200, 5350, 1200, 6650], [-1543, -1668, -857, -1532], [6551, 5799, 7049, 7001], [-989, 3611, -211, 4389], [7127, 2762, 6873, 4038], [-5400, 6550, -5400, 7450], [3060, 4639, 4140, 5361], [-1918, -118, -1282, 518], [-2806, 6509, -3194, 7091], [-8601, 6551, -7399, 7049], [-6390, 6292, -6810, 7308], [-2292, 1390, -3308, 1810], [3346, 1095, 3854, 1305], [2361, 460, 1639, 1540], [5849, 4199, 5351, 5401], [1250, 6826, 750, 7574], [-5294, 4343, -5906, 5257], [-3143, -3068, -2457, -2932], [6854, 4730, 6746, 5270], [5041, 6912, 4159, 7088], [468, 2057, 332, 2743], [7649, 1599, 7151, 2801], [1390, 2492, 1810, 3508], [1774, -1050, 1026, -550], [-1075, -6200, -525, -6200], [2309, 4006, 2891, 4394], [8327, -638, 8073, 638], [3172, -816, 2828, 16], [-305, -7854, -95, -7346], [4850, 2026, 4350, 2774], [654, -6870, 546, -6330], [1106, 743, 494, 1657], [-606, 6206, -994, 6594], [-9705, 4346, -9495, 4854], [-4266, 3677, -4534, 4323], [254, -5470, 146, -4930], [-4277, 1266, -4923, 1534]]
  .map(([a, b, c, d]) => { const l = Math.hypot(c - a, d - b); return { x: a, z: b, dx: (c - a) / l, dz: (d - b) / l, l, mx: (a + c) / 2, mz: (b + d) / 2 }; });

// solidite, points, rayon ou un obus touche, centre vise au-dessus du sol, volume de l'ombre (demi-largeur, hauteur, demi-longueur, faitage), force de l'explosion
export const ENGINS = {
  flak: { hp: 105, pts: 400, rad: 6.4, haut: 1.5, ombre: [1.72, 1.75, 3.6, 0.75], boum: 1.55, nb: 5 },
  sam: { hp: 72, pts: 500, rad: 7.4, haut: 2.0, ombre: [1.40, 2.35, 5.1, 0.5], boum: 1.9, nb: 3 },
  citerne: { hp: 36, pts: 250, rad: 7.2, haut: 2.0, ombre: [1.38, 2.75, 5.1, 0.5], boum: 2.5, nb: 3 },
};
const TAILLE = 1.32, ROULE = 11, OBUS = 960; // un peu plus grands que nature, pour se voir du ciel ; metres par seconde ; vitesse d'un obus

// ---------- modeles ----------
// Le sol affiche porte des bosses que le calcul ne connait pas : l'engin se cale sur la hauteur reellement dessinee.
const VS = HEAD + SOL + `
in vec4 position; in vec4 normal; in vec2 uv; in vec4 color; uniform mat4 modelMatrix; uniform mat4 viewMatrix; uniform mat4 projectionMatrix; uniform vec3 uLo; uniform vec3 uSc; uniform vec3 uAnc;
out vec3 vP; out vec3 vN; out vec2 vT; out vec4 vC; out vec3 vL;
void main(){ vec3 p=uLo+position.xyz*uSc; vL=p; vP=(modelMatrix*vec4(p,1.)).xyz; vec2 u; vec4 pg=page(uAnc.xz,u); if(pg.x>.5) vP.y+=clamp(hSol(u,pg.x)-uAnc.y,-3.,3.); vN=mat3(modelMatrix)*normal.xyz; vT=uv; vC=color; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const MONTAGE = { flak: ['flak'], sam: ['camion', 'sam'], citerne: ['camion', 'citerne'] };

class Vue {
  constructor(P, type) {
    this.type = type; this.g = new THREE.Group(); this.g.visible = false; this.dmg = { value: 0 }; this.anc = { value: new V3() }; this.paires = []; this.n = {};
    const noeud = (nom, pere, o) => { const m = P.m[nom], n = new THREE.Group(); n.position.copy(m.pivot).sub(o); this.maille(P, nom, n, m.pivot); pere.add(n); this.n[nom] = n; n.o = m.pivot; return n; }, O = new V3();
    for (const k of MONTAGE[type]) this.maille(P, k, this.g, O);
    if (type === 'flak') { const t = noeud('flak_tour', this.g, O); noeud('flak_canon', t, t.o); noeud('flak_radar', t, t.o); }
    if (type === 'sam') { const t = noeud('sam_tour', this.g, O); noeud('sam_rampe', t, t.o); noeud('sam_verin', t, t.o); }
    P.e.solid.add(this.g); this.loin(1e9);
  }
  // une piece et sa version legere, dans le repere de son pivot
  maille(P, nom, pere, o) {
    const u = { ...LITU(), ...pick('uPage', 'uPageO', 'uHT', 'uT0', 'uT1', 'uT2'), uTag: { value: 1 }, uSelf: { value: 0 }, uAlb: { value: P.tx[0] }, uOrh: { value: P.tx[1] }, uWetS: { value: 0 }, uDmg: this.dmg, uAnc: this.anc }, q = P.e.q, L = [nom, nom + '_loin'].map(k => { const e = P.m[k], x = new THREE.Mesh(e.geo, mat({ vertexShader: VS, fragmentShader: FS_SKIN, uniforms: { ...u, uLo: { value: e.lo }, uSc: { value: e.sc } }, defines: { GR: q.grid.toFixed(1), TR: q.tuile.toFixed(1) }, depthTest: true, depthWrite: true, side: THREE.DoubleSide })); x.frustumCulled = false; x.position.copy(o).negate(); pere.add(x); return x; });
    this.paires.push([nom, ...L]);
  }
  loin(d) { const v = d > (this.lo ? 235 : 265); if (v === this.lo) return; this.lo = v; for (const [nom, a, b] of this.paires) { const c = this.cache === nom; a.visible = !v && !c; b.visible = v && !c; } }
  sans(nom) { this.cache = nom; const v = this.lo; this.lo = undefined; this.loin(v ? 1e9 : 0); } // la cuve disparait dans l'explosion
}

// ---------- un engin ----------
class Engin {
  constructor(w, type) {
    const K = ENGINS[type]; this.w = w; this.type = type; this.sol = true; this.team = 1; this.name = type; this.hp = this.hp0 = K.hp; this.alive = true; this.rad = K.rad * 0.92; this.K = K; this.hitT = 9; this.miss = this.fl = 0; this.ai = { st: 'sol' }; this.vol = { fig: null, esquive: false };
    this.ici = new V3(); this.pos = new V3(); this.nor = new V3(0, 1, 0); this.q = new THREE.Quaternion(); this.body = { pos: this.pos, vel: new V3(), v: 0, q: this.q, fwd: new V3(0, 0, -1), up: UP, right: new V3(1, 0, 0) };
    this.hd = 0; this.s = 0; this.but = 0; this.lat = 0; this.v = 0; this.az = 0; this.el = 0.12; this.cd = rand(3.5, 1.5); this.raf = 0; this.obT = 0; this.vuT = rand(0.4); this.vu = false; this.d = 1e9; this.tube = 0; this.ph = rand(6.28); this.mort = 0; this.mine = null; this.poT = 0; this.fuT = 0; this.vue = null;
  }
}

export class Terre {
  constructor(w, engine, fx) { this.w = w; this.e = engine; this.fx = fx; this.g = w.g; this.m = null; this.pool = null; this.epaves = []; this.avant = []; this.tour = 0; w.terre = this; w.sol = []; }
  // les fichiers se chargent avec les autres ; monte() range ensuite tous les engins, prets d'avance
  static lire(base, niveau) { const petit = { basse: 1, moyenne: 1 }[niveau] ? { size: 1024 } : {}; return Promise.all([models(base + 'engins.png'), image(base + 'engins_a.webp', petit), image(base + 'engins_b.webp', petit)]); }
  monte([m, a, b]) {
    const o = { anisotropy: Math.min(4, this.e.q.aniso) };
    this.m = m; this.tx = [tex(a, o), tex(b, o)]; this.pool = {}; const faible = this.e.level === 'basse'; for (const k in ENGINS) this.pool[k] = Array.from({ length: ENGINS[k].nb - (faible ? 1 : 0) }, () => new Vue(this, k)); if (this.e.r.initTexture) for (const t of this.tx) this.e.r.initTexture(t);
  }
  clear() { for (const e of [...this.w.sol, ...this.epaves]) this.range(e); this.w.sol.length = 0; this.epaves.length = 0; }
  range(e) { if (e.vue) { e.vue.g.visible = false; this.pool[e.type].push(e.vue); e.vue = null; } }
  // un modele libre ; sinon celui de la plus vieille epave
  modele(e) {
    if (!this.pool) return; let v = this.pool[e.type].pop(); if (!v) { const i = this.epaves.findIndex(x => x.type === e.type && x.vue); if (i < 0) return; this.range(this.epaves[i]); this.epaves.splice(i, 1); v = this.pool[e.type].pop(); }
    v.sans(null); v.dmg.value = 0; for (const k in v.n) { const n = v.n[k]; n.quaternion.identity(); n.scale.setScalar(1); n.position.copy(v.type === 'flak' && k !== 'flak_tour' ? n.o.clone().sub(v.n.flak_tour.o) : v.type === 'sam' && k !== 'sam_tour' ? n.o.clone().sub(v.n.sam_tour.o) : n.o); } v.g.visible = true; e.vue = v;
  }
  place(type) { return !this.pool || this.pool[type].length > 0 || this.epaves.some(x => x.type === type && x.vue); }

  // Une colonne entre en scene : la piste la mieux placee, a deux ou quatre kilometres, plutot devant le joueur
  colonne(types, P) {
    const F = P.body.vel, h0 = Math.atan2(F.x, -F.z); let best = null, bs = -1e9; for (const p of PISTES) { const dx = p.mx - P.pos.x, dz = p.mz - P.pos.z, d = Math.hypot(dx, dz), an = Math.abs(wrap(Math.atan2(dx, -dz) - h0)), s = -Math.abs(d - 2900) / 900 - an * 0.55 - (this.avant.includes(p) ? 3 : 0) + rand(0.8); if (s > bs) { bs = s; best = p; } }
    this.avant.push(best); if (this.avant.length > 3) this.avant.shift();
    const L = types.filter(t => this.place(t)), pas = 34, long = pas * (L.length - 1), a = Math.hypot(best.x - P.pos.x, best.z - P.pos.z) > Math.hypot(best.x + best.dx * best.l - P.pos.x, best.z + best.dz * best.l - P.pos.z); /* elle vient du bout le plus lointain */ const T = a ? best : { ...best, x: best.x + best.dx * best.l, z: best.z + best.dz * best.l, dx: -best.dx, dz: -best.dz }, E = [];
    L.forEach((t, i) => { if (!this.place(t)) return; const e = new Engin(this.w, t); e.p = T; e.s = Math.max(6, long + 12 - i * pas); e.but = Math.min(T.l - 8 - i * pas, e.s + 420); e.but = Math.max(e.but, e.s); e.lat = (i % 2 ? 1 : -1) * 6.5; e.v = ROULE; e.az = 0; this.modele(e); this.pose(e, 0, true); this.w.sol.push(e); E.push(e); }); return E;
  }
  // position sur la piste, hauteur et assiette du terrain
  pose(e, dt, net) {
    const p = e.p, g = this.g, l = e.lat + 2.6 * Math.sin(e.s / 47 + e.ph), dl = 2.6 / 47 * Math.cos(e.s / 47 + e.ph), x = p.x + p.dx * e.s - p.dz * l, z = p.z + p.dz * e.s + p.dx * l; e.hd = Math.atan2(p.dx - p.dz * dl, -(p.dz + p.dx * dl));
    const r = 4.2, sx = Math.sin(e.hd) * r, sz = -Math.cos(e.hd) * r, a = g.surf(x + sx, z + sz), b = g.surf(x - sx, z - sz), c = g.surf(x - sz * 0.6, z + sx * 0.6), d = g.surf(x + sz * 0.6, z - sx * 0.6); v1.set(2 * sx, a - b, 2 * sz); v2.set(-1.2 * sz, c - d, 1.2 * sx); n1.crossVectors(v2, v1).normalize(); if (n1.y < 0) n1.negate(); if (net) e.nor.copy(n1); else e.nor.lerp(n1, 1 - Math.exp(-3 * dt)).normalize();
    const y = g.surf(x, z); e.ici.set(x, y, z); e.q.setFromUnitVectors(UP, e.nor).multiply(q1.setFromAxisAngle(UP, -e.hd)); e.body.fwd.set(0, 0, -1).applyQuaternion(e.q); e.body.right.set(1, 0, 0).applyQuaternion(e.q); e.pos.copy(e.ici).addScaledVector(e.nor, e.K.haut * TAILLE); e.body.vel.copy(e.body.fwd).multiplyScalar(e.v); e.body.v = e.v;
  }

  // ---------- pas de simulation ----------
  pas(dt) {
    const w = this.w, P = w.player, vif = P && P.alive;
    for (const e of [...w.sol]) {
      e.hitT += dt; if (e.mine && (e.mine.t -= dt) <= 0) { const m = e.mine; e.mine = null; this.touche(e, m.d, m.by, 'souffle'); if (!e.alive) continue; }
      const c = e.s < e.but ? ROULE : 0; e.v += clamp(c - e.v, -5 * dt, 3 * dt); if (e.but - e.s < e.v * e.v / 9) e.v = Math.max(0.6, e.v - 5 * dt); if (e.s >= e.but) e.v = 0; if (e.v > 0) { e.s = Math.min(e.but, e.s + e.v * dt); this.pose(e, dt); } else { e.body.vel.set(0, 0, 0); e.body.v = 0; }
      e.d = P ? e.pos.distanceTo(P.pos) : 1e9; if (vif && e.d < 9) { this.touche(e, 1e3, P, 'choc'); w.damage(P, 45, null, 'sol'); continue; } // percute de plein fouet
      if (e.type === 'citerne') continue; if ((e.vuT -= dt) <= 0) { e.vuT = 0.3; e.vu = vif && e.d < 6000 && this.voit(e, P.pos); }
      const jeu = vif && !w.peace && !w.haut, sk = w.dureSol ?? 0.3; if (e.type === 'flak') this.arrose(e, P, dt, jeu, sk); else this.guette(e, P, dt, jeu, sk);
    }
  }
  // rien entre l'engin et sa cible ?
  voit(e, p) { const g = this.g, x = e.pos.x, y = e.pos.y + 1.5, z = e.pos.z; for (let i = 1; i < 14; i++) { const t = i / 14; if (g.surf(x + (p.x - x) * t, z + (p.z - z) * t) > y + (p.y - y) * t + 1) return false; } return true; }
  tourne(e, dx, dy, dz, dt, va, ve) { const a = wrap(Math.atan2(dx, -dz) - e.hd - e.az), el = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.06, 1.35); e.az = wrap(e.az + clamp(a, -va * dt, va * dt)); e.el += clamp(el - e.el, -ve * dt, ve * dt); return Math.abs(a) + Math.abs(el - e.el); }
  // le char vise la ou tu seras, avec une erreur qui flotte : voler droit coute cher, tourner sauve
  arrose(e, P, dt, jeu, sk) {
    const w = this.w; if (!jeu || e.d > 2350 || !e.vu) { e.raf = 0; e.az = wrap(e.az + clamp(-e.az, -0.5 * dt, 0.5 * dt)); e.el += clamp(0.22 - e.el, -0.4 * dt, 0.4 * dt); e.cd = Math.max(e.cd, 0.5); return; }
    const t = e.d / OBUS, f = (1 - 0.55 * sk) * (7 + e.d * 0.0085); v3.copy(P.pos).addScaledVector(P.body.vel, t); v3.x += f * Math.sin(w.t * 1.9 + e.ph); v3.y += f * 0.7 * Math.cos(w.t * 1.55 + e.ph * 2); v3.z += f * Math.cos(w.t * 1.7 + e.ph * 3); v3.sub(e.pos); const er = this.tourne(e, v3.x, v3.y, v3.z, dt, 2.3, 1.7); v3.normalize(); e.cd -= dt;
    if (e.raf > 0) { e.raf -= dt; e.obT -= dt; while (e.obT <= 0) { e.obT += 1 / 15; this.obus(e, v3, t); } } else if (e.cd <= 0 && er < 0.12 && w.tirsSol < 3) { e.raf = rand(1.25, 0.7); e.obT = 0; e.cd = e.raf + rand(2.9, 1.6) / (0.65 + 0.55 * sk); w.emit('flak', e); }
    if (e.raf > 0) w.tirsSol++;
  }
  obus(e, dir, t) {
    const w = this.w, s = (e.cote = !e.cote) ? 1 : -1, h = e.hd + e.az; v1.copy(e.ici); v1.y += 2.62 * TAILLE + Math.sin(e.el) * 3.1 * TAILLE; v1.x += (Math.cos(h) * 1.18 * s + Math.sin(h) * Math.cos(e.el) * 3.1) * TAILLE; v1.z += (Math.sin(h) * 1.18 * s - Math.cos(h) * Math.cos(e.el) * 3.1) * TAILLE;
    // un obus sur deux vise juste ; l'autre dresse un barrage devant l'avion, pour le forcer a tourner
    let fin = t * rand(1.10, 0.90); if (Math.random() < 0.5) { const P = w.player, a = t + rand(1.35, 0.35); v2.copy(P.pos).addScaledVector(P.body.vel, a).sub(v1); v2.x += randn() * 34; v2.y += randn() * 24; v2.z += randn() * 34; fin = v2.length() / OBUS; v2.normalize(); } else { v2.copy(dir); const di = 0.0095; v2.x += randn() * di; v2.y += randn() * di; v2.z += randn() * di; v2.normalize(); }
    w.bullets.push({ x: v1.x, y: v1.y, z: v1.z, vx: v2.x * OBUS, vy: v2.y * OBUS, vz: v2.z * OBUS, t: 0, o: e, tr: true, gros: true, fin: Math.min(2.6, fin) });
    this.fx.sparks.draw(v1.x + v2.x * 1.4, v1.y + v2.y * 1.4, v1.z + v2.z * 1.4, rand(2.9, 1.5), 0, 0, 0, 1, 0.72, 0.36, rand(24, 10)); if (this.w.a && this.w.a.flak) this.w.a.flak(e.pos);
  }
  // l'obus arrive a la hauteur du joueur et eclate : un flocon noir, quelques eclats
  eclate(k) {
    const w = this.w, P = w.player, d = P && P.alive ? Math.hypot(k.x - P.pos.x, k.y - P.pos.y, k.z - P.pos.z) : 1e9; if (d < 1500 && Math.random() < (this.e.q && this.e.q.puffs > 600 ? 0.9 : 0.6)) { const n = rand(0.075, 0.035); this.fx.puffs.add(k.x, k.y, k.z, { vx: randn() * 3 + k.vx * 0.015, vy: randn() * 3 + 1, vz: randn() * 3 + k.vz * 0.015, s0: 2.2, s1: rand(11, 7), life: rand(3.1, 1.9), heat: 1.2, hk: 13, r: n * 1.02, g: n, b: n * 1.03, den: 2.4, al: 0.9, drag: 1.2, f0: 0.12, pres: 62 }); }
    if (d > 420) return; this.fx.sparks.spawn(k.x, k.y, k.z, 0, 0, 0, 0.07, 2.4, 1, 0.66, 0.32, 30); if (w.a && w.a.eclat && d < 160) w.a.eclat(d); if (d < 20) { w.damage(P, 2.3 * w.diff * (1.25 - d / 20), k.o, 'canon'); w.emit('secoue', 0.4 * (1 - d / 20)); }
  }
  // le lance-missiles : la rampe se dresse, tourne, et tire des qu'il te voit assez haut
  guette(e, P, dt, jeu, sk) {
    const w = this.w; let dx = e.body.fwd.x, dz = e.body.fwd.z; if (P) { dx = P.pos.x - e.pos.x; dz = P.pos.z - e.pos.z; } this.tourne(e, dx, Math.hypot(dx, dz) * 1.25, dz, dt, 0.75, 0.35); e.cd -= dt; if (!jeu || e.cd > 0 || !e.vu || e.d < 750 || e.d > 5400 || P.agl < 45 || e.el < 0.7 || w.enVol >= w.enVolMax || w.talon && w.talon.ai.six > 0) return;
    e.cd = rand(21, 14) / (0.6 + 0.5 * sk); if (++e.tube % 4 === 0) e.cd += 9; w.salve = Math.max(w.salve, 3); const h = e.hd + e.az, c = Math.cos(e.el), d = new V3(Math.sin(h) * c, Math.sin(e.el), -Math.cos(h) * c), o = e.ici.clone(); o.y += 3.1 * TAILLE; o.addScaledVector(d, 4.4 * TAILLE); o.x += Math.cos(h) * 0.36 * TAILLE * (e.tube % 2 ? 1 : -1); o.z += Math.sin(h) * 0.36 * TAILLE * (e.tube % 2 ? 1 : -1);
    const m = w.launch({ team: 1, type: 'sol', sol: true, pos: e.pos, side: false, body: { q: e.q, vel: d.clone().multiplyScalar(62), up: v2.set(0, 0, 0), fwd: d, v: 62 }, local: (x, y, z, r) => r.copy(o) }, P); m.t = 0.22; e.recul = 1;
    for (let i = 0; i < 13; i++) { const a = rand(6.28), r = rand(15, 5); this.fx.puffs.add(e.ici.x - d.x * 4 + randn() * 2, e.ici.y + 1.6 + rand(1.5), e.ici.z - d.z * 4 + randn() * 2, { vx: Math.cos(a) * r - d.x * 9, vy: rand(6, 1), vz: Math.sin(a) * r - d.z * 9, s0: 1.6, s1: rand(13, 7), life: rand(3.4, 1.9), heat: i < 4 ? 0.9 : 0, hk: 6, r: 0.62, g: 0.60, b: 0.57, al: 0.75, drag: 1.7, f0: 0.15 }); } this.fx.flash(o.x, o.y, o.z, 34);
  }

  // ---------- coups recus ----------
  touche(e, d, by, how) { if (!e.alive) return; const w = this.w; e.hp -= d; e.hitT = 0; e.lastBy = by; if (by && by === w.player) w.emit('impact', e); if (e.hp <= 0) this.detruit(e, by, how); }
  // le souffle d'une explosion touche les voisins, un instant plus tard : les citernes se repondent
  souffle(p, R, D, by) { for (const e of this.w.sol) { const d = e.pos.distanceTo(p); if (d < R && (!e.mine || e.mine.d < D)) e.mine = { t: 0.10 + d / R * 0.28 + rand(0.08), d: D * (1 - 0.6 * d / R), by }; } }
  detruit(e, by, how) {
    const w = this.w, K = e.K, p = e.pos, F = this.fx; e.hp = 0; e.alive = false; e.how = how; e.mort = 0; w.sol = w.sol.filter(x => x !== e); this.epaves.push(e); F.explosion(p.x, p.y + 1, p.z, K.boum, 0, 9, 0); w.a && w.a.boom(p, K.boum * 0.85);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + rand(0.3), r = rand(34, 20) * K.boum * 0.6; F.puffs.add(p.x + Math.cos(a) * 3, e.ici.y + 0.8, p.z + Math.sin(a) * 3, { vx: Math.cos(a) * r, vy: rand(4, 1), vz: Math.sin(a) * r, s0: 1.6, s1: rand(12, 7), life: rand(2.6, 1.5), r: 0.24, g: 0.225, b: 0.205, al: 0.6, drag: 2.1, f0: 0.25 }); } // la terre soulevee tout autour
    for (let i = 0; i < 22; i++) F.sparks.spawn(p.x, p.y + 1, p.z, randn() * 46, rand(62, 14), randn() * 46, rand(2.2, 0.9), 0.14, 1, 0.55, 0.2, 26);
    if (e.type === 'citerne') { for (let i = 0; i < 12; i++) F.puffs.add(p.x + randn() * 5, p.y + 2 + rand(4), p.z + randn() * 5, { vx: randn() * 12, vy: rand(24, 9), vz: randn() * 12, s0: 5, s1: rand(26, 17), life: rand(5.2, 3.4), heat: rand(1.5, 1.1), hk: rand(1.1, 0.6), r: 0.055, g: 0.05, b: 0.046, drag: 1.1, rise: 6, den: 3 }); F.flash(p.x, p.y + 6, p.z, 210); this.souffle(p, 74, 175, by); }
    else this.souffle(p, 26, 45, by);
    if (e.vue) { const V = e.vue; V.dmg.value = 1.75; if (e.type === 'citerne') V.sans('citerne'); if (e.type === 'flak' && (how !== 'canon' || Math.random() < 0.6)) e.jet = { v: new V3(randn() * 4, rand(13, 8.5), randn() * 4), w: new V3(randn(), randn() * 0.6, randn()).normalize(), a: rand(5.5, 2.5) }; if (e.type === 'sam') e.chute = rand(0.4, 0.1); }
    w.emit('abattu', e, by, how);
  }

  // ---------- image par image ----------
  rendu(dt) {
    if (!this.pool) { this.epaves.length = 0; return; } const w = this.w, c = this.e.cam.position, F = this.fx, S = w.ombreSol; let k = 0; const riche = this.e.q.puffs, feux = this.epaves.reduce((n, e) => n + (e.mort < 55), 0);
    const nuit = U.uNight.value; for (const e of w.sol) { this.montre(e, c, dt); if (S && e.vue && k < 14) this.ombre(S, k++, e);
      if (nuit > 0.4 && e.dc < 5000) { const s = e.ech, L = e.K.ombre[2] * 0.99 * s, b = e.body; for (const d of [-1, 1]) { v1.copy(e.ici).addScaledVector(e.nor, 1.2 * s).addScaledVector(b.right, d * 0.98 * s); v2.copy(v1).addScaledVector(b.fwd, L); F.sparks.draw(v2.x, v2.y, v2.z, 0.42 * s, 0, 0, 0, 1, 0.86, 0.62, 5); v1.addScaledVector(b.fwd, -L); F.sparks.draw(v1.x, v1.y, v1.z, 0.24 * s, 0, 0, 0, 1, 0.08, 0.04, 3); } } // la nuit, ils roulent tous feux allumes
      if (e.v > 2 && e.dc < 1900 && (e.poT -= dt * (riche > 600 ? 9 : 5)) <= 0) { e.poT += 1; const s = (e.pc = !e.pc) ? 1.3 : -1.3; v1.copy(e.ici).addScaledVector(e.body.fwd, -4.2 * TAILLE).addScaledVector(e.body.right, s * TAILLE); F.puffs.add(v1.x, v1.y + 0.7, v1.z, { vx: randn() * 2 - e.body.vel.x * 0.1, vy: rand(3.2, 1.2), vz: randn() * 2 - e.body.vel.z * 0.1, s0: 1.4, s1: rand(9, 5.5), life: rand(3.6, 2.2), r: 0.36, g: 0.34, b: 0.31, al: 0.42, drag: 1.0, f0: 0.35 }); }
      if (e.hp < e.hp0 * 0.6 && e.dc < 2600 && (e.fuT -= dt * 7) <= 0) { e.fuT += 1; F.puffs.add(e.pos.x + randn(), e.pos.y + 1.2, e.pos.z + randn(), { vy: rand(7, 4), vx: 2, s0: 0.9, s1: 5.5, life: 1.9, heat: 0.5, hk: 5, r: 0.13, g: 0.125, b: 0.12, al: 0.8, rise: 1.5 }); } }
    for (let i = this.epaves.length - 1; i >= 0; i--) {
      const e = this.epaves[i]; e.mort += dt; if (e.mort > 95 && (!e.vue || e.dc > 2600)) { this.range(e); this.epaves.splice(i, 1); continue; } this.montre(e, c, dt); this.debris(e, dt); if (S && e.vue && k < 14) this.ombre(S, k++, e, 0.75);
      // elle brule : des flammes courtes, puis une longue colonne noire que l'on voit de loin
      const f = smooth(62, 30, e.mort) * (0.35 + 0.65 * smooth(24, 3, e.mort)); if (f > 0.02 && e.dc < 7000) {
        const pres = e.dc < 1400, m = feux > 3 ? 3 / feux : 1, l = smooth(700, 2200, e.dc); F.sparks.draw(e.pos.x, e.pos.y + 1.4, e.pos.z, 3.2 + Math.sin(w.t * 23 + e.ph) * 0.5, 0, 0, 0, 1, 0.42, 0.12, 5.5 * f * (0.8 + 0.2 * Math.sin(w.t * 31 + e.ph * 3)));
        if ((e.fuT -= dt * m * (0.35 + 0.65 * f) * (riche > 600 ? 6.5 : riche > 400 ? 3.8 : 2.3) * (1 - 0.3 * l)) <= 0) { e.fuT += 1; const n = rand(0.125, 0.07), g = riche > 600 ? 1 : 1.25; F.puffs.add(e.pos.x + randn() * 1.1, e.pos.y + 1.2 + rand(0.8), e.pos.z + randn() * 1.1, { vx: 4.4 + randn() * 0.7, vy: rand(11, 8.6) * (1 + 0.25 * l), vz: 1.9 + randn() * 0.7, s0: (1.5 + 1.2 * l) * g, s1: rand(15.5, 10) * (1 + 0.8 * l) * g, life: rand(10, 7.4) * (1 + 0.6 * l), heat: rand(1.15, 0.75) * (0.4 + 0.6 * f), hk: rand(3, 1.8), r: n * 1.06, g: n, b: n * 0.96, al: 0.5 + 0.42 * f, den: 1.5, drag: 0.055, f0: 0.10, f1: 0.95, rv: 0.16 }); }
        if (pres && riche > 400 && (e.flT = (e.flT || 0) - dt * f * 9) <= 0) { e.flT += 1; F.puffs.add(e.pos.x + randn() * 1.5, e.pos.y + 0.7 + rand(0.7), e.pos.z + randn() * 1.5, { vx: 1.6, vy: rand(10, 6), vz: 0.7, s0: 1.3, s1: rand(3.6, 2.5), life: rand(0.85, 0.5), heat: rand(1.7, 1.25), hk: 1.3, r: 0.05, g: 0.045, b: 0.04, al: 0.85, den: 1.6, drag: 0.4, f0: 0.05, f1: 0.45 }); } }
    }
    if (S) S.fin(k);
  }
  ombre(S, i, e, h = 1) { const [W, H, L, r] = e.K.ombre, s = e.ech; S.pose(i, e.ici.x, e.ici.y, e.ici.z, -e.hd, W * s, H * s * h, L * s, r * s * h); }
  montre(e, c, dt) {
    e.dc = e.pos.distanceTo(c); e.ech = TAILLE * (1 + 0.55 * smooth(450, 2300, e.dc)); const V = e.vue; if (!V) return; V.g.position.copy(e.ici); V.g.quaternion.copy(e.q); V.g.scale.setScalar(e.ech); V.anc.value.copy(e.ici); V.loin(e.dc); V.g.visible = e.dc < 9000; if (e.alive) V.dmg.value = 0.75 * (1 - e.hp / e.hp0); const N = V.n;
    if (e.type === 'flak') { if (!e.jet) N.flak_tour.quaternion.setFromAxisAngle(UP, -e.az); N.flak_canon.quaternion.setFromAxisAngle(XA, e.alive ? e.el : Math.max(-0.05, e.el - e.mort * 0.9)); if (e.alive) { e.ra = (e.ra || 0) + dt * 3.4; N.flak_radar.quaternion.setFromAxisAngle(UP, e.ra); } N.flak_canon.position.z = N.flak_canon.o.z - N.flak_tour.o.z + (e.raf > 0 ? rand(0.16) : 0); }
    if (e.type === 'sam') { N.sam_tour.quaternion.setFromAxisAngle(UP, -e.az); const el = e.alive ? e.el : lerp(e.el, e.chute || 0.1, smooth(0, 1.5, e.mort)); N.sam_rampe.quaternion.setFromAxisAngle(XA, el); /* le verin suit la rampe */ const R = N.sam_rampe.o, B = N.sam_verin.o, a = Math.cos(el), b = Math.sin(el), y = 1.80 - R.y, z = 0.9 - R.z, Y = R.y + y * a - z * b, Z = R.z + y * b + z * a; N.sam_verin.quaternion.setFromAxisAngle(XA, Math.atan2(Y - B.y, -(Z - B.z))); }
  }
  // la tourelle arrachee vole, retombe a cote et fume
  debris(e, dt) {
    const J = e.jet, V = e.vue; if (!J || !V || J.fini) return; const n = V.n.flak_tour; J.v.y -= 9.8 / TAILLE * dt; n.position.addScaledVector(J.v, dt); n.quaternion.premultiply(q2.setFromAxisAngle(J.w, J.a * dt)); const dehors = Math.abs(n.position.x) > 2.4 || Math.abs(n.position.z - 0.1) > 4.2, bas = dehors ? 0.75 : 2.05; if (J.v.y < 0 && n.position.y < bas) { n.position.y = bas; if (J.v.y < -4) { J.v.y *= -0.28; J.v.x *= 0.5; J.v.z *= 0.5; J.a *= 0.4; } else J.fini = true; }
    if (e.dc < 1600 && J.v.y > -9) this.fx.puffs.add(e.ici.x + n.position.x * TAILLE, e.ici.y + n.position.y * TAILLE, e.ici.z + n.position.z * TAILLE, { s0: 0.8, s1: 3.6, life: 1.4, heat: 1.1, hk: 5, r: 0.09, g: 0.085, b: 0.08, al: 0.8 });
  }
}
const XA = new V3(1, 0, 0);
