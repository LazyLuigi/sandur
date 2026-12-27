// Monde du jeu : avions, canon, missiles, leurres, esquives, effets lies au vol.
import { THREE, U, clamp, smooth, lerp, damp, rand, randn, DEG } from './core.js';
import { Body, G0 } from './flight.js';
import { Vol, manette, HAUTEUR_ASSISTEE } from './vol.js';
import { cerveau, pense, repartir, serre, sillage } from './ia.js';
import { force } from './gerbe.js';
const V3 = THREE.Vector3; const v1 = new V3(), v2 = new V3(), v3 = new V3(), FW = new V3(0, 0, -1), UP = new V3(0, 1, 0);

export const ARCHES = [{ x: 1200, z: 9250, r: -0.30, s: 1 }, { x: -7100, z: 520, r: Math.PI / 2, s: 1.05 }];
export const STACKS = [['aiguille', 620, 9050, 40, 1], ['aiguille', 330, 9320, 120, 0.82], ['aiguille', 500, 9620, 200, 0.6], ['recif', 1750, 9450, 0, 1.1], ['recif', 900, 9750, 70, 0.9], ['recif', 2300, 9100, 30, 0.8], ['tour', -3300, 9000, 20, 1.15], ['tour', -2900, 9250, 100, 0.8], ['aiguille', -8350, 9450, 0, 1.1], ['aiguille', -8700, 9150, 80, 0.8], ['tour', 10100, 6600, 0, 1.2], ['tour', -9400, 750, 0, 1], ['recif', -5700, 100, 0, 1], ['recif', -10900, 3200, 0, 1.2], ['aiguille', -10400, -7400, 0, 1.3], ['aiguille', -9800, -8500, 0, 0.9]];
const CONE = { aiguille: [66, 17, 4], tour: [47, 33, 14], recif: [20, 22, 5] };
// Esquive : une figure ou des leurres parent les missiles qui sont a moins de tant de secondes. L'ideal est a IDEAL seconde de l'impact.
// Une glissade, un Cobra ou un Kulbit tenus jusqu'a l'arrivee du missile le parent aussi (vol.esquive). La chandelle n'echappe qu'aux missiles qui n'arrivent pas d'en haut.
export const FENETRE = { figure: 1.35, chandelle: 1.35, leurres: 1.70 }, IDEAL = 0.55, PARFAIT = 0.20;

// Collision avec les rochers marins : cones, et arche percee.
export function hitRock(p, m = 3) {
  if (p.y > 95) return false;
  for (const [k, x, z, , s] of STACKS) { const [h, r0, r1] = CONE[k]; if (p.y > h * s + m) continue; const d = Math.hypot(p.x - x, p.z - z), r = lerp(r0, r1, clamp(p.y / (h * s), 0, 1)) * s + m; if (d < r) return true; }
  for (const a of ARCHES) { const c = Math.cos(a.r), n = Math.sin(a.r), dx = (p.x - a.x) / a.s, dz = (p.z - a.z) / a.s, X = dx * c - dz * n, Z = dx * n + dz * c, y = p.y / a.s; if (Math.abs(Z) > 17 + m || X < -80 - m || X > 68 + m) continue; const top = 58 - 0.0042 * (X + 8) ** 2 - 6 * Math.sin(X / 19) - Math.max(X - 52, 0) * 1.5 - Math.max(-X - 66, 0) * 1.2; if (y > top + m) continue; const ox = Math.abs(X - 4) / (25 - m * 0.8), oy = Math.max(y + 2, 0) / (43 - m * 0.8); if (Math.pow(ox, 2.3) + Math.pow(oy, 2.3) > 1) return true; }
  return false;
}

export class Plane {
  constructor(world, type, team, view) {
    this.w = world; this.type = type; this.team = team; this.view = view; this.body = new Body(type); this.vol = new Vol(); this.ctl = { pitch: 0, roll: 0, yaw: 0 }; this.hp = 100; this.alive = true; this.rad = 7.5; this.fireT = 0; this.gun = false; this.miss = 6; this.missT = []; this.fl = 3; this.flT = []; this.dead = 0; this.smokeT = 0; this.name = ''; this.agl = 500; this.vapG = 0; this.vapM = 0; this.hitT = 9; this.tr = null; this.sm = null; this.ai = null; this.spin = randn() * 2; this.lastBy = null; this.tk = Math.floor(rand(3));
  }
  get pos() { return this.body.pos; }
  trails() {
    const R = this.w.fx.rib, me = this.team === 0; this.tr = [0, 1].map(() => R.open({ w0: me ? 0.085 : 0.12, w1: me ? 0.13 : 0.22, life: me ? 3.4 : 2.4, alpha: me ? 0.72 : 0.9, kind: 0, step: 7, wob: 0.22, fin: 0.03 }));
    if (!me) this.sm = [R.open({ w0: 0.42, w1: 1.15, life: 4.2, alpha: 0.62, kind: 1, step: 11, wob: 0.45, color: [0.84, 0.84, 0.84], fin: 0.012 })];
  }
  untrail() { const F = this.w.fx; for (const r of [...(this.tr || []), ...(this.sm || [])]) F.rib.close(r); this.tr = this.sm = null; if (F.gerbe) F.gerbe.lache(this); if (F.percee) F.percee.lache(this); }
  local(x, y, z, o) { return o.set(x, y, z).applyQuaternion(this.body.q).add(this.body.pos); }
  visual(dt, t) {
    const b = this.body, P = this.view, g = P.group, V = this.vol, c = this.ctl; g.position.copy(b.pos); g.quaternion.copy(b.q);
    if (this.alive && dt > 0) { const E = V.po, dp = clamp((E.p - (this.ep || 0)) / dt, -6, 6), dr = clamp((E.r - (this.er || 0)) / dt, -7, 7); this.ep = E.p; this.er = E.r; c.pitch = clamp(V.gr * 0.8 + Math.abs(V.hr) * 1.1 + dp * 0.3, -1, 1); c.roll = clamp(V.br * 22 + dr * 0.2, -1, 1); }
    P.surfaces(c.pitch, c.roll, c.yaw, dt, this.alive ? smooth(230, 150, b.v) : 0); P.heat.value = damp(P.heat.value, 0.25 + b.thr * 0.45 + b.ab * 0.5, 4, dt); P.dmg.value = 1 - this.hp / (this.hp0 || 100);
    if (this !== this.w.player) { const d = b.pos.distanceTo(this.w.e.cam.position); this.dc = d; g.scale.setScalar(1 + (this.team ? 0.95 : 0.7) * smooth(260, 1700, d)); P.loin && P.loin(d); }
    const hum = smooth(3000, 300, b.pos.y), gg = Math.abs(b.g); const tv = clamp(smooth(2.6, 6.2, gg) * (0.35 + 0.65 * hum) + (b.v > 300 ? 0.25 * hum : 0), 0, 1); this.vapG = damp(this.vapG, smooth(5.2, 9.0, gg) * hum, 7, dt); this.vapM = damp(this.vapM, smooth(0.945, 0.985, b.mach) * smooth(1.10, 1.015, b.mach) * smooth(1600, 100, b.pos.y), 5, dt);
    const P0 = this.w.player, pres = this.team && P0 && P0.alive ? smooth(28, 90, b.pos.distanceTo(P0.pos)) : 1; // tout pres du joueur, les trainees d'un ennemi s'effacent : elles barreraient l'avion
    if (this.tr) { const k = this.type === 'kria' ? [6.62, 0.03, 3.3] : [8.3, 0.21, 3.2]; for (const s of [0, 1]) { this.local(s ? k[0] : -k[0], k[1], k[2], v1); this.w.fx.rib.push(this.tr[s], v1.x, v1.y, v1.z, this.alive ? tv * (0.3 + 0.7 * pres) : 0, t); } }
    if (this.sm) { this.local(0, 0.36, 3.1, v1); this.w.fx.rib.push(this.sm[0], v1.x, v1.y, v1.z, (this.alive ? 0.55 + 0.45 * b.ab : 0.2) * pres, t); }
  }
}

export class World {
  constructor(engine, fx, hangar, audio) {
    this.e = engine; this.fx = fx; this.h = hangar; this.a = audio; this.g = engine.terrain.ground; this.roc = hitRock; this.planes = []; this.hostiles = []; this.ailiers = []; this.bullets = []; this.missiles = []; this.flares = []; this.pool = { hrafn: [], kria: [], miss: [] }; this.t = 0; this.on = {}; this.player = null; this.diff = 1; this.haut = false; this.antiCrash = false;
    this.cote = 1; this.talon = null; this.sixT = 12; this.meute = 2; this.salve = 9; this.salveT = 9; this.enVol = 0; this.enVolMax = 1; this.vMis = 560; this.cible = null; this.sol = []; this.terre = null; this.tirsSol = 0; this.dureSol = 0.3; // combien d'ennemis visent le joueur en meme temps, rythme et nombre de leurs missiles
  }
  emit(n, ...a) { if (this.on[n]) this.on[n](...a); }
  recense() { this.hostiles = this.planes.filter(p => p.alive && p.team === 1); this.ailiers = this.planes.filter(p => p.alive && p.team === 0 && p !== this.player); }
  // avions prets d'avance, derriere l'ecran de chargement
  prepare(k, h) { while (this.pool.kria.length < k) this.pool.kria.push(this.h.plane('kria', 0.25, false)); while (this.pool.hrafn.length < h) this.pool.hrafn.push(this.h.plane('hrafn', 0.25, false)); }
  spawnPlayer(view) { const p = new Plane(this, 'kria', 0, view); this.player = p; this.planes.push(p); this.recense(); p.trails(); return p; }
  avion(type, team, x, y, z, hd, v, skill) { const view = this.pool[type].pop() || this.h.plane(type, 0.25, false); this.e.solid.add(view.group); view.group.visible = true; const p = new Plane(this, type, team, view), b = p.body; b.place(x, y, z, hd, v); p.vol.reset(b); p.vol.lev = manette(v); b.thr = 0.8; p.ai = cerveau(skill); p.trails(); this.planes.push(p); this.recense(); return p; }
  spawnEnemy(x, y, z, hd, v, skill = 0.5) { const p = this.avion('hrafn', 1, x, y, z, hd, v, skill); p.vol.perf = 0.50 + 0.32 * skill; p.ai.way.set(x + Math.sin(hd) * 6000, y, z - Math.cos(hd) * 6000); p.miss = 2; return p; }
  // un ailier, a gauche (-1) ou a droite (1)
  spawnWing(cote, nom, x, y, z, hd, v) { const p = this.avion('kria', 0, x, y, z, hd, v, 0.62); p.vol.perf = 0.92; p.cote = cote; p.name = nom; p.ai.st = 'forme'; return p; }
  remove(p) { p.untrail(); this.e.solid.remove(p.view.group); this.pool[p.type].push(p.view); const i = this.planes.indexOf(p); if (i >= 0) this.planes.splice(i, 1); this.recense(); }
  clear() { for (const p of [...this.planes]) if (p !== this.player) this.remove(p); if (this.fx.gerbe) this.fx.gerbe.vide(); for (const m of this.missiles) this.killMissile(m); this.missiles.length = 0; this.bullets.length = 0; this.flares.length = 0; this.cible = null; this.enVol = 0; if (this.route) this.route.n = 0; if (this.terre) this.terre.clear(); }
  enemies() { return this.hostiles; }
  get cibles() { return this.sol.length ? this.hostiles.concat(this.sol) : this.hostiles; } // tout ce que l'on peut viser : les avions, puis ceux d'en bas (sol.js)

  // ---------- armes ----------
  lead(p, q, o) { // point ou pointer le nez pour toucher q
    v1.copy(q.pos).sub(p.pos); v2.copy(q.body.vel).sub(p.body.vel); let t = v1.length() / 1080; for (let i = 0; i < 2; i++) t = v3.copy(v1).addScaledVector(v2, t).length() / 1080; return o.copy(p.pos).add(v3.copy(v1).addScaledVector(v2, t));
  }
  shoot(p, dt) {
    const moi = p === this.player; p.fireT -= dt; while (p.fireT <= 0) { p.fireT += moi ? 1 / 55 : 1 / 28; const b = p.body; const k = p.type === 'kria' ? [-1.02, 0.225, -4.9] : [(p.alt = !p.alt) ? 1.9 : -1.9, 0.1, -2.6]; p.local(k[0], k[1], k[2], v1); const d = v2.copy(b.fwd); if (p.gunDir) d.copy(p.gunDir); const sp = moi ? 0.0022 : 0.008; d.x += randn() * sp; d.y += randn() * sp; d.z += randn() * sp; d.normalize(); this.bullets.push({ x: v1.x, y: v1.y, z: v1.z, vx: b.vel.x + d.x * 1080, vy: b.vel.y + d.y * 1080, vz: b.vel.z + d.z * 1080, t: 0, o: p, tr: moi || (p.nb = (p.nb || 0) + 1) % 2 === 0 }); }
    p.local(p.type === 'kria' ? -1.02 : 0, 0.22, -5.3, v1); this.fx.sparks.draw(v1.x, v1.y, v1.z, rand(1.5, 0.7), 0, 0, 0, 1, 0.7, 0.35, rand(16, 5));
  }
  launch(p, target) {
    const m = { mesh: this.pool.miss.pop() || this.h.missile(), pos: new V3(), vel: new V3(), t: 0, o: p, tgt: target, dead: false, d0: 1e9, vx: p === this.player ? 800 : p.team === 0 ? 720 : this.vMis, rib: this.fx.rib.open({ w0: 0.38, w1: 1.25, life: 6.5, alpha: 0.85, kind: 1, step: 12, wob: 0.55, color: [0.95, 0.95, 0.95], fin: 0.05 }) }; const s = (p.side = !p.side) ? 1 : -1; p.local(s * (p.type === 'kria' ? 2.95 : 3.2), -0.6, 0.6, m.pos); m.vel.copy(p.body.vel).addScaledVector(p.body.up, -7); m.dir = p.body.fwd.clone(); m.v = p.body.v; this.e.solid.add(m.mesh); this.missiles.push(m); this.a && this.a.missile(m.pos, p === this.player); this.emit('launch', p, target); return m;
  }
  killMissile(m) { this.e.solid.remove(m.mesh); this.pool.miss.push(m.mesh); this.fx.rib.close(m.rib); m.dead = true; }
  // secondes avant l'impact
  tti(m, p) { v1.copy(p.pos).sub(m.pos); const d = Math.max(v1.length(), 1); v2.copy(m.vel).sub(p.body.vel); return d / Math.max(v1.dot(v2) / d, 60); }
  // parade : les missiles assez proches passent a cote. Rend leur nombre, l'ecart au moment ideal, et s'il y en avait d'autres, encore trop loin.
  pare(p, how) { let n = 0, ecart = 9, tot = false, pres = null; for (const m of this.missiles) if (m.tgt === p && !m.dead) { const t = this.tti(m, p); if (how === 'chandelle' && this.dessus(m, p)) continue; if (t < FENETRE[how]) { n++; const e = Math.abs(t - IDEAL); if (e < ecart) { ecart = e; pres = m; } this.devie(m, p, how); } else if (t < 4) tot = true; } return { n, ecart, tot, m: pres }; }
  dessus(m, p) { return m.pos.y - p.pos.y > 0.42 * m.pos.distanceTo(p.pos); } // il arrive d'en haut : monter ne sert a rien
  devie(m, p, how) {
    m.tgt = null; if (how === 'leurres' && this.flares.length > 2) { m.decoy = this.flares[this.flares.length - 3]; return; } // il part sur un leurre, ou frole l'avion et continue
    v1.crossVectors(m.dir, UP).normalize(); const F = p.vol.fig, s = F && (F.k === 'tranche' || F.k === 'tonneau') ? -F.s : (v2.copy(m.pos).sub(p.pos).dot(v1) >= 0 ? 1 : -1); m.rase = p; m.off = v1.clone().multiplyScalar(s * rand(12, 8)); m.off.y -= rand(5, 1); if (p === this.player) { // il frole la verriere du joueur, entre elle et la camera, sans jamais traverser l'avion : chaque figure a son passage libre
      const V = p.vol, k = F ? F.k : '', sh = Math.sin(V.hd), ch = Math.cos(V.hd), c = 0.72 * this.cote; v2.set(ch * c - sh * 0.7, 0, sh * c + ch * 0.7); const e = v1.dot(v2) >= 0 ? 1 : -1, L = k === 'cobra' ? [4.7, 1.6] : k === 'tranche' ? [4.9, 2.9] : k === 'chandelle' ? [5, -8] : k === 'kulbit' ? [7.6, 1.2] : [8, 1.5]; m.off.copy(v1).multiplyScalar(e * L[0]); m.off.y += L[1]; m.court = k === 'chandelle'; m.feu = true; }
  }
  flare(p) {
    for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1; p.local(s * 1.2, -0.7, 3.5, v1); v2.copy(p.body.vel).multiplyScalar(0.72).addScaledVector(p.body.right, s * rand(38, 14)).addScaledVector(p.body.up, -rand(26, 8)); this.flares.push({ p: v1.clone(), v: v2.clone(), t: -i * 0.045, life: rand(3.8, 2.8), s: 0 }); }
    this.a && this.a.flare(p === this.player ? null : p.pos); const r = this.pare(p, 'leurres'); if (r.tot) for (const m of this.missiles) if (m.tgt === p && !m.dead && Math.random() < 0.30) { m.tgt = null; m.decoy = this.flares[this.flares.length - 3]; r.n++; } return r; // laches trop tot, ils n'en trompent qu'un sur trois
  }
  damage(q, d, by, how) {
    if (!q.alive) return; if (q.sol) return this.terre.touche(q, d, by, how); const moi = q === this.player; if (moi && this.god) return; if (how === 'canon' && q.vol.esquive) d *= 0.35; if (q.team === 0 && !moi && how !== 'sol') d *= 0.5; q.hp -= d; q.hitT = 0; q.lastBy = by; if (moi) this.emit('touche', d, by); else if (by === this.player) this.emit('impact', q);
    if (q.hp <= 0) { q.hp = 0; q.alive = false; q.dead = 0; q.gun = false; q.body.pf = 0; q.body.g = 1; q.vol.fig = null; const pris = by === this.player && how === 'canon' && q.ai && q.ai.vu; q.fall = how === 'missile' ? 0.05 : pris ? rand(0.75, 0.5) : rand(2.6, 1.1); this.recense(); this.fx.explosion(q.pos.x, q.pos.y, q.pos.z, pris ? 1.35 : 1.1, q.body.vel.x, q.body.vel.y, q.body.vel.z); this.a && this.a.boom(q.pos, 1); this.emit('abattu', q, by, how); }
  }

  // Le joueur touche le sol. En rasant, il racle et rebondit, la coque y laisse des plaques ; sinon il explose. vn : vitesse perpendiculaire au sol.
  racle(p, s) {
    const b = p.body, V = p.vol, g = this.g, eau = s <= 0.01; if (hitRock(p.pos, 1.5)) return false; if (eau) v1.set(0, 1, 0); else g.normal(p.pos.x, p.pos.z, v1); const vn = -b.vel.dot(v1); if (vn > 21 || V.po.p > 0.7) return false;
    const x = p.pos.x + Math.sin(V.hd) * 14, z = p.pos.z - Math.cos(V.hd) * 14, pente = Math.atan2(g.surf(x, z) - s, 14); p.pos.y = s + 2.2; V.ga = Math.max(V.ga, pente + 0.07); V.gr = Math.max(V.gr, 0.30); if (this.t - (p.rac || -9) < 0.35) return true; p.rac = this.t; b.v *= 0.93;
    for (let i = 0; i < 46; i++) this.fx.sparks.spawn(p.pos.x + randn() * 2.4, s + 0.3, p.pos.z + randn() * 2.4, b.vel.x * rand(0.95, 0.5) + randn() * 16, rand(26, 4), b.vel.z * rand(0.95, 0.5) + randn() * 16, rand(0.7, 0.25), 0.09, eau ? 0.8 : 1, eau ? 0.9 : 0.72, eau ? 1 : 0.36, eau ? 2 : 15);
    for (let i = 0; i < 12; i++) this.fx.puffs.add(p.pos.x + randn() * 3, s + 0.8, p.pos.z + randn() * 3, { vx: b.vel.x * rand(0.5, 0.2) + randn() * 9, vy: rand(eau ? 24 : 12, 4), vz: b.vel.z * rand(0.5, 0.2) + randn() * 9, s0: 1.6, s1: rand(11, 6), life: rand(1.8, 1), ...(eau ? { r: 0.93, g: 0.96, b: 0.98, rise: -9 } : { r: 0.34, g: 0.32, b: 0.29 }), al: 0.8, drag: 1.5, f0: 0.35 });
    this.a && this.a.racle && this.a.racle(); this.damage(p, 11 + Math.max(0, vn) * 1.25, null, 'sol'); this.emit('racle', p); return true;
  }

  // ---------- pas de simulation ----------
  step(dt) {
    this.t += dt; const g = this.g, P = this.player; if (P && P.alive) sillage(this); this.salve -= dt; this.enVol = 0; for (const m of this.missiles) if (m.tgt === P && !m.dead) this.enVol++; if ((this.rp = (this.rp || 0) - dt) <= 0) { this.rp = 0.5; repartir(this); } this.tirsSol = 0; if (this.sol.length) this.terre.pas(dt);
    for (const p of [...this.planes]) {
      const b = p.body; p.hitT += dt;
      if (!p.alive) { // chute en flammes
        p.dead += dt; p.ctl.pitch = -0.15; p.ctl.roll = clamp(p.spin * 1.3, -1, 1); b.vel.y -= 6 * dt; b.step(dt, p.ctl); p.smokeT -= dt; if (p.smokeT <= 0) { p.smokeT = 0.03; this.fx.puffs.add(p.pos.x, p.pos.y, p.pos.z, { vx: b.vel.x * 0.25, vy: b.vel.y * 0.25 + 3, vz: b.vel.z * 0.25, s0: 2.2, s1: 9, life: 2.6, heat: 0.95, hk: 3.5, r: 0.13, g: 0.125, b: 0.12, den: 2.4, drag: 2 }); } const s = g.surf(p.pos.x, p.pos.z); if (p.pos.y < s + 2 || (p.fall && p.dead > p.fall)) { const wtr = s <= 0.01 && p.pos.y < 8; this.fx.explosion(p.pos.x, Math.max(p.pos.y, s + 2), p.pos.z, 1.7, b.vel.x * 0.2, 5, b.vel.z * 0.2); if (wtr) this.fx.explosion(p.pos.x, 0, p.pos.z, 1.8, 0, 0, 0, true); this.a && this.a.boom(p.pos, 1.5); if (p !== P) this.remove(p); else { p.gone = true; p.view.group.visible = false; p.untrail(); p.alive = false; p.dead = -1e9; b.vel.set(0, 0, 0); b.s = { ...b.s, m: 1e9 }; } } if (p.gone) { b.vel.set(0, 0, 0); } continue; }
      if (p.ai && (p.tk = (p.tk + 1) % 3) === 0) pense(this, p, dt * 3); const aide = p === P && this.antiCrash && !this.haut && !this.god;
      if (p.serre && p.ai && p.ai.st === 'forme') serre(this, p, dt); else { p.serre = false; p.vol.step(b, dt, p.agl, aide ? g : null); }
      const s = g.surf(p.pos.x, p.pos.z);
      // Derniere securite a la position reelle, apres les decalages lateraux des figures.
      if (aide) p.pos.y = Math.max(p.pos.y, s + HAUTEUR_ASSISTEE);
      p.agl = p.pos.y - s;
      if (p.agl < 1.6 || hitRock(p.pos, 2.2)) { if (p === P && !this.god && this.racle(p, s)) { /* il rebondit */ } else if (p === P && this.god || p.team === 0 && p !== P) { p.pos.y = Math.max(p.pos.y, s + 3); p.vol.ga = Math.max(p.vol.ga, 0.05); } else { const by = p.hitT < 5 ? p.lastBy : null; this.damage(p, 1000, by, 'sol'); p.fall = 0; } continue; }
      if (p.gun) this.shoot(p, dt); else p.fireT = Math.max(0, p.fireT - dt);
      for (const L of [p.missT, p.flT]) for (let i = L.length - 1; i >= 0; i--) { L[i] -= dt; if (L[i] <= 0) { L.splice(i, 1); if (L === p.missT) p.miss++; else p.fl++; } }
    }
    // obus
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const k = this.bullets[i]; k.t += dt; const nx = k.x + k.vx * dt, ny = k.y + k.vy * dt, nz = k.z + k.vz * dt; let end = k.t > (k.fin || 1.55); if (end && k.gros) this.terre.eclate(k);
      for (const q of this.planes) { if (!q.alive || q.team === k.o.team) continue; const rx = k.x - q.pos.x, ry = k.y - q.pos.y, rz = k.z - q.pos.z; if (Math.abs(rx) > 60 || Math.abs(rz) > 60 || Math.abs(ry) > 60) continue; const wx = (k.vx - q.body.vel.x) * dt, wy = (k.vy - q.body.vel.y) * dt, wz = (k.vz - q.body.vel.z) * dt, L = wx * wx + wy * wy + wz * wz + 1e-6, u = clamp(-(rx * wx + ry * wy + rz * wz) / L, 0, 1), dx = rx + wx * u, dy = ry + wy * u, dz = rz + wz * u; const R = q.team === 0 ? 5 : q.rad * (k.o === P ? this.fat || 1 : 1); if (dx * dx + dy * dy + dz * dz < R * R) { this.damage(q, q.team === 0 ? 2.6 * this.diff : k.o === P ? 5.2 : 2.0, k.o, 'canon'); for (let j = 0; j < 5; j++) this.fx.sparks.spawn(q.pos.x + dx * 0.4, q.pos.y + dy * 0.4, q.pos.z + dz * 0.4, q.body.vel.x + randn() * 60, q.body.vel.y + randn() * 60, q.body.vel.z + randn() * 60, rand(0.5, 0.2), 0.09, 1, 0.7, 0.35, 14); if (Math.random() < 0.3) this.fx.puffs.add(q.pos.x, q.pos.y, q.pos.z, { vx: q.body.vel.x * 0.8, vy: q.body.vel.y * 0.8, vz: q.body.vel.z * 0.8, s0: 1.2, s1: 5, life: 0.9, heat: 0.6, hk: 6, r: 0.3, g: 0.29, b: 0.28 }); end = true; break; } }
      if (!end && k.o.team === 0) for (const q of this.sol) { const rx = k.x - q.pos.x, ry = k.y - q.pos.y, rz = k.z - q.pos.z; if (Math.abs(rx) > 40 || Math.abs(rz) > 40 || Math.abs(ry) > 40) continue; const wx = k.vx * dt, wy = k.vy * dt, wz = k.vz * dt, L = wx * wx + wy * wy + wz * wz + 1e-6, u = clamp(-(rx * wx + ry * wy + rz * wz) / L, 0, 1), dx = rx + wx * u, dy = ry + wy * u, dz = rz + wz * u, R = q.rad * (k.o === P ? Math.max(1, this.fat || 1) : 1); if (dx * dx + dy * dy + dz * dz > R * R) continue;
        this.damage(q, k.o === P ? 5.2 : 2.0, k.o, 'canon'); for (let j = 0; j < 4; j++) this.fx.sparks.spawn(q.pos.x + dx * 0.35, q.pos.y + dy * 0.35, q.pos.z + dz * 0.35, randn() * 34, rand(40, 6), randn() * 34, rand(0.6, 0.25), 0.09, 1, 0.7, 0.35, 16); if (Math.random() < 0.3) this.fx.puffs.add(q.pos.x, q.pos.y, q.pos.z, { vx: randn() * 6, vy: rand(9, 3), vz: randn() * 6, s0: 1, s1: 5, life: 1, heat: 0.6, hk: 6, r: 0.27, g: 0.255, b: 0.24 }); end = true; break; } // sur un engin au sol
      if (!end && ny < g.surf(nx, nz)) { end = true; const s = g.surf(nx, nz), wtr = s <= 0.02; if (Math.random() < 0.6) this.fx.puffs.add(nx, s + 0.6, nz, wtr ? { vy: rand(20, 9), s0: 0.6, s1: 3.6, life: 0.8, r: 0.95, g: 0.97, b: 1, rise: -18, f0: 0.35 } : { vy: rand(10, 4), vx: randn() * 4, vz: randn() * 4, s0: 0.8, s1: 5, life: 1.2, r: 0.42, g: 0.39, b: 0.35, f0: 0.2 }); }
      if (end) { this.bullets[i] = this.bullets[this.bullets.length - 1]; this.bullets.pop(); } else { k.x = nx; k.y = ny; k.z = nz; }
    }
    // missiles : navigation proportionnelle
    for (const m of this.missiles) {
      if (m.dead) continue; m.t += dt; const boost = m.t > 0.22 && m.t < 3.0; m.v = boost ? Math.min(m.v + 380 * dt, Math.max(m.vx, m.v)) : m.v * Math.exp((m.o === P ? -0.10 : -0.045) * dt); const T = m.tgt && m.tgt.alive ? m.tgt : null, A = m.rase && m.rase.alive ? m.rase : null; const tp = T ? T.pos : A ? v3.copy(A.pos).add(m.off) : m.decoy ? m.decoy.p : null;
      if (tp && m.t > 0.35) { v1.copy(tp).sub(m.pos); const d = v1.length(), Q = T || A; if (Q) v1.addScaledVector(v2.copy(Q.body.vel), clamp(d / m.v, 0, 1.6) * 0.92); v1.normalize(); const c = clamp(v1.dot(m.dir), -1, 1), an = Math.acos(c); if (an > 1.35 && m.t > 1) { if (T === P) this.emit('seme', m); m.tgt = m.decoy = m.rase = null; m.fin = m.t + (m.court ? 0.22 : 1.2); } else { const mx = (m.o === P ? 40 : m.o.team === 0 ? 34 : 34 + 8 * this.diff) * G0 / m.v * dt, k = an > 1e-4 ? Math.min(1, mx / an) : 1; m.dir.lerp(v1, k).normalize(); }
        if (A) { if (d < 9 || d > m.d0) { m.rase = null; m.fin = m.t + (m.court ? 0.03 : rand(1.3, 0.8)); if (A === P) this.emit('frole', m); } } else if (T && T.vol.esquive && d < 70 && !(T.vol.fig.k === 'chandelle' && this.dessus(m, T))) { this.devie(m, T, 'figure'); m.d0 = 1e9; if (T === P) this.emit('esquive', m, T.vol.fig.k); continue; } else if (d < 11 || (d > m.d0 && m.d0 < 26)) { this.boomMissile(m, T); continue; } m.d0 = d; }
      if (m.t > 0.22) m.vel.copy(m.dir).multiplyScalar(m.v); else m.vel.y -= 9.8 * dt; m.pos.addScaledVector(m.vel, dt); const s = g.surf(m.pos.x, m.pos.z); if (m.pos.y < s + 0.5 || m.t > (m.fin || 10.5) || hitRock(m.pos, 0)) { if (m.tgt === P && !m.fin) this.emit('seme', m); this.boomMissile(m, null, s <= 0.01 && m.pos.y < 3); continue; }
      m.mesh.position.copy(m.pos); m.mesh.quaternion.setFromUnitVectors(FW, m.dir); if (boost) { m.pf = (m.pf || 0) - dt; if (m.pf <= 0 && m.t < 0.9 && !m.o.sol) { m.pf = 0.02; this.fx.puffs.add(m.pos.x - m.dir.x * 2, m.pos.y - m.dir.y * 2, m.pos.z - m.dir.z * 2, { vx: m.vel.x * 0.3, vy: m.vel.y * 0.3, vz: m.vel.z * 0.3, s0: 0.6, s1: 3.4, life: 1.1, heat: 0.7, hk: 9, r: 0.9, g: 0.9, b: 0.9, f0: 0.1 }); } }
    }
    this.missiles = this.missiles.filter(m => !m.dead);
    for (let i = this.flares.length - 1; i >= 0; i--) { const f = this.flares[i]; f.t += dt; if (f.t < 0) { f.p.addScaledVector(f.v, dt); continue; } f.v.multiplyScalar(Math.exp(-0.9 * dt)); f.v.y -= 8 * dt; f.p.addScaledVector(f.v, dt); f.s -= dt; if (f.s <= 0) { f.s = 0.05; this.fx.puffs.add(f.p.x, f.p.y, f.p.z, { vx: f.v.x * 0.2, vy: f.v.y * 0.2, vz: f.v.z * 0.2, s0: 0.5, s1: 3.2, life: 1.5, heat: 0.5, hk: 8, r: 0.88, g: 0.88, b: 0.88, al: 0.75, f0: 0.2 }); } if (f.t > f.life || f.p.y < g.surf(f.p.x, f.p.z)) { this.flares[i] = this.flares[this.flares.length - 1]; this.flares.pop(); } }
  }
  boomMissile(m, T, water) { this.fx.explosion(m.pos.x, m.pos.y, m.pos.z, m.court ? 1.25 : 0.75, m.vel.x * 0.1, m.vel.y * 0.1, m.vel.z * 0.1); if (water) this.fx.explosion(m.pos.x, 0, m.pos.z, 1, 0, 0, 0, true); this.a && this.a.boom(m.pos, 0.8); if (T) this.damage(T, T.team === 0 ? 34 * this.diff : 105, m.o, 'missile'); else { if (m.o === this.player) this.emit('rate'); if (m.o.team === 0 && this.sol.length) this.terre.souffle(m.pos, 26, 105, m.o); /* tombe tout pres : le souffle suffit parfois */ } this.killMissile(m); }

  // ---------- image par image ----------
  render(dt) {
    const S = this.fx.sparks, t = U.uTime.value, mob = this.e.mob, L = this.mb || (this.mb = []), cp = this.e.cam.position; mob.length = 0; L.length = 0; for (const p of this.planes) if (!p.gone) { p.visual(dt, t); if (p !== this.player) L.push([p.dc, p.view.group, p.view.tag]); } for (const m of this.missiles) L.push([m.pos.distanceTo(cp), m.mesh, m.mesh.material.uniforms.uTag]); L.sort((a, b) => a[0] - b[0]); for (const l of L) mob.push([l[1], l[2]]); // les plus proches d'abord : leur vitesse a l'ecran sert a l'antialiasing et au flou
    if (this.terre) this.terre.rendu(dt);
    for (const k of this.bullets) if (k.gros) { const l = Math.min(0.017, k.t * 0.9); S.draw(k.x, k.y, k.z, 0.34, k.vx * l, k.vy * l, k.vz * l, 0.62, 1, 0.42, 26); } else if (k.tr) { const e = k.o.team === 0, l = Math.min(k.o === this.player ? 0.0165 : 0.0125, k.t * 1.9); /* le trait ne depasse jamais derriere le canon */ S.draw(k.x, k.y, k.z, k.o === this.player ? 0.19 : 0.16, k.vx * l, k.vy * l, k.vz * l, e ? 1 : 0.45, e ? 0.62 : 1, e ? 0.28 : 0.5, 20); }
    { const f = this.fx.lueur; if (f) { f.w = 0; const P = this.player; if (P && P.alive) for (const m of this.missiles) { const d = m.pos.distanceTo(P.pos); if (d < 48 && m.t > 0.3) { const k = 1.15 * Math.exp(-(d * d) / 190); if (k > f.w) f.set(m.pos.x - m.dir.x * 1.9, m.pos.y - m.dir.y * 1.9, m.pos.z - m.dir.z * 1.9, k); } } } }
    for (const m of this.missiles) { const x = m.pos.x - m.dir.x * 1.7, y = m.pos.y - m.dir.y * 1.7, z = m.pos.z - m.dir.z * 1.7, on = m.t > 0.22 && (m.t < 3 || m.feu); this.fx.rib.push(m.rib, x, y, z, on ? 1 : m.t < 0.22 ? 0 : 0.35, t); if (on) S.draw(x, y, z, rand(2.6, 1.9), 0, 0, 0, 1, 0.66, 0.34, 16); }
    for (const f of this.flares) if (f.t > 0) S.draw(f.p.x, f.p.y, f.p.z, rand(3.4, 2.4) * (1 - f.t / f.life * 0.6), 0, 0, 0, 1, 0.78, 0.55, 34 * (1 - f.t / f.life));
    let ja = 0; for (const p of this.planes) if (p.alive && !p.gone) { const bl = Math.sin(t * 7 + p.spin * 9) > 0.86; if (p.type === 'kria') { p.local(6.6, 0.03, 2.4, v1); S.draw(v1.x, v1.y, v1.z, 0.28, 0, 0, 0, 0.2, 1, 0.45, 3); p.local(-6.6, 0.03, 2.4, v1); S.draw(v1.x, v1.y, v1.z, 0.28, 0, 0, 0, 1, 0.12, 0.08, 3.5); if (bl) { p.local(2.56, 2.66, 7.6, v1); S.draw(v1.x, v1.y, v1.z, 0.34, 0, 0, 0, 1, 1, 1, 3); } if (p !== this.player && this.fx.jetAilier) this.fx.jetAilier(ja++, p.view.group, p.dc < 900 ? p.body.ab : 0); } else { p.local(1.02, 0.36, 2.55, v1); S.draw(v1.x, v1.y, v1.z, 0.62, 0, 0, 0, 1, 0.55, 0.25, 3 + 7 * p.body.ab); p.local(-1.02, 0.36, 2.55, v1); S.draw(v1.x, v1.y, v1.z, 0.62, 0, 0, 0, 1, 0.55, 0.25, 3 + 7 * p.body.ab); } if (p.hp < 45) { p.smokeT -= dt; if (p.smokeT <= 0) { p.smokeT = 0.05; p.local(randn(), 0.3, 4, v1); this.fx.puffs.add(v1.x, v1.y, v1.z, { vx: p.body.vel.x * 0.35, vy: p.body.vel.y * 0.35, vz: p.body.vel.z * 0.35, s0: 0.9, s1: 5, life: 1.5, heat: p.hp < 25 ? 0.6 : 0, hk: 6, r: 0.17, g: 0.165, b: 0.16, al: 0.8, den: 1.6 }); } } }
    if (this.fx.jetAilier) for (; ja < 3; ja++) this.fx.jetAilier(ja, null, 0); this.wash(dt);
  }
  // mur d'eau et poussiere souleves en rase-mottes
  wash(dt) {
    const G = this.fx.gerbe, Q = this.fx.percee, t = U.uTime.value;
    for (const p of this.planes) {
      if (Q && p.alive) Q.suivre(p, t);
      const b = p.body, bas = p.alive && p.agl < 36 && b.v > 105; if (!bas && !p.voie_) continue; const h = this.g.at(p.pos.x, p.pos.z), eau = h < 0.3 || this.wet(p.pos.x, p.pos.z), y = Math.max(h, 0);
      if (G) { p.eau = damp(p.eau || 0, bas && eau ? force(p.agl, b.v) : 0, eau ? 14 : 22, dt); G.suivre(p, bas || p.eau > 0.02 ? p.eau : 0, eau ? y : p.voie_ ? p.voie_.y : y, t + dt, p === this.player); } // t + dt : l'heure de l'image que l'on prepare ; sinon le mur serait coupe net a sa pointe
      if (!bas || eau) continue; const k = (1 - p.agl / 36) * smooth(110, 230, b.v); p.wt = (p.wt || 0) + dt * (14 + 46 * k);
      while (p.wt > 1) { p.wt -= 1; const s = Math.random() < 0.5 ? 1 : -1; v1.copy(b.pos).addScaledVector(b.fwd, -rand(26, 8)).addScaledVector(b.right, s * rand(6.5, 1.5)); if (Math.random() < 0.55) this.fx.puffs.add(v1.x, Math.max(this.g.at(v1.x, v1.z), 0) + 0.6, v1.z, { vx: b.vel.x * 0.12 + b.right.x * s * 6, vy: rand(6, 2), vz: b.vel.z * 0.12 + b.right.z * s * 6, s0: 1.5, s1: rand(9, 5), life: rand(1.9, 1.1), r: 0.36, g: 0.35, b: 0.335, al: 0.10 + 0.34 * k, drag: 1.5, f0: 0.35 }); }
    }
  }
  wet(x, z) { return this.riverAt ? this.riverAt(x, z) : false; }
}
export { DEG };
