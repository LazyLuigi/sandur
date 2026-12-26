// L'ouverture. Derriere le menu, le chasseur vole tout droit au ras de la mer de nuages, toujours a la meme altitude ; c'est la camera
// qui vit : un drone FPV qui le serre de pres, passe d'un cote a l'autre, fait parfois le tour, puis revient.
// Au depart d'une partie elle se range derriere lui et rend les commandes. Tant que le joueur ne pique pas, les nuages defilent ;
// quand il a traverse la couche, l'ile apparait. Le passage se fait dans le blanc : meme assiette, meme vitesse, autre endroit.
import { THREE, U, clamp, smooth, lerp, damp, DEG } from './core.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), p1 = new V3(), p2 = new V3(), p3 = new V3(), D = new V3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), XA = new V3(1, 0, 0), NS = 14;
const wrap = x => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };

// CX, CZ : ou se trouve la mer de nuages. ALT : altitude du vol. HAUT, BAS : le blanc s'installe entre ces deux altitudes, l'ile est dessous.
const CX = 19000, CZ = -17000, ALT = 1610, VIT = 232, Y0 = -5200, HAUT = 1490, BAS = 1345;

// Trajet du drone autour de l'avion : seconde, angle en degres (0 derriere, 90 a droite, 180 devant), distance relative, hauteur en metres.
// Les angles s'ajoutent : 442 est le meme cote que 82, un tour plus loin. La boucle revient a son point de depart.
const FPV = [[0, 82, 0.94, 0.8], [4, 52, 1.0, 2.6], [8, -14, 1.04, 3.6], [12, -72, 0.92, 0.6], [16, -46, 1.0, -2.2], [20, 24, 1.06, 2.4], [23.5, 88, 0.96, 1.6], [26.7, 172, 1.10, 4.0], [30, 262, 0.98, 0.6], [33.4, 346, 1.06, -1.8], [37, 404, 1.0, 2.6], [41, 436, 0.92, 0.9],
  [45, 398, 1.0, 3.2], [49, 338, 1.02, 2.8], [53, 290, 0.92, -0.6], [57, 304, 1.0, 1.8], [60.6, 262, 0.98, 2.4], [63.8, 184, 1.12, 3.4], [67, 98, 0.98, 0.2], [70.4, 14, 1.06, -2.0], [74, -48, 1.0, 1.4], [78, -74, 0.92, 1.0], [82, -10, 1.04, 3.8], [86, 60, 0.98, 1.8]], TOUR = 90;
// interpolation d'Hermite periodique : k = 1 angle, 2 distance, 3 hauteur
function trajet(t, k) {
  t = ((t % TOUR) + TOUR) % TOUR; const n = FPV.length; let i = n - 1; while (i > 0 && FPV[i][0] > t) i--; const at = j => FPV[((j % n) + n) % n], tt = j => at(j)[0] + Math.floor(j / n) * TOUR, a = i - 1, b = i, c = i + 1, d = i + 2, h = tt(c) - tt(b), x = (t - tt(b)) / h, m0 = (at(c)[k] - at(a)[k]) / (tt(c) - tt(a)) * h, m1 = (at(d)[k] - at(b)[k]) / (tt(d) - tt(b)) * h, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * at(b)[k] + (x3 - 2 * x2 + x) * m0 + (3 * x2 - 2 * x3) * at(c)[k] + (x3 - x2) * m1;
}

export class Arrivee {
  constructor(game, engine, fx, audio) {
    this.g = game; this.e = engine; this.fx = fx; this.a = audio; this.F = new V3(0, 0, -1); this.R = new V3(1, 0, 0); this.pos = new V3(); this.o = new V3(); this.hist = []; this.t = 0; this.role = null; this.menuK = 0; this.fm = 0.5; this.C = { p: new V3(), d: new V3(0, 0, -1), u: new V3(0, 1, 0), fov: 60 }; this.pc = [0, 1, 2].map(() => new THREE.PerspectiveCamera(70, 1.6, 1, 160000)); this.sage = false; // sage : l'appareil demande moins de mouvement, la camera reste a sa place
  }
  // Longue focale : l'avion garde ses proportions, la camera se tient plus loin. Angle vertical en degres, selon la forme de l'ecran.
  focale(as) { return as < 1.15 ? clamp(2 * Math.atan(0.186 / Math.max(as, 0.42)) / DEG, 28, 48) : 27; }
  repere() { this.cap = this.e.capArrivee || 0; this.F.set(Math.sin(this.cap), 0, -Math.cos(this.cap)); this.R.set(Math.cos(this.cap), 0, Math.sin(this.cap)); }
  // l'avion est-il dans la couche ? sert a l'immersion, au soleil recu et a la lumiere ambiante
  couche() { const c = U.uCloud.value, y = this.g.view.group.position.y; U.uImm.value = this.g.view.group.visible && y > c.x - 60 && y < c.y ? 1 : 0; }
  // trouee que l'avion creuse dans les nuages, pour qu'on le voie quand il en traverse un
  sillage(on, r0 = 17, r1 = 46) {
    const S = U.uSil.value, W = U.uWind.value, H = this.hist, C = U.uSilC.value; if (!on) { H.length = 0; C.w = 0; return; } const t = this.e.time, P = this.g.view.group.position, x = P.x + W.x, y = P.y + W.y, z = P.z + W.z; if (!H.length || Math.hypot(x - H[0].x, y - H[0].y, z - H[0].z) > 44) { H.unshift({ x, y, z, t }); if (H.length > NS - 1) H.pop(); }
    let mx = 0; C.set(0, 0, 0, 0); const n = H.length + 1; for (let i = 0; i < NS; i++) { const q = i ? H[i - 1] : { x, y, z, t }; if (!q) { S[i].set(0, 0, 0, 0); continue; } const a = t - q.t, r = (r0 + (r1 - r0) * (1 - Math.exp(-a * 1.5))) * smooth(NS - 0.5, NS - 5, i); S[i].set(q.x, q.y, q.z, Math.max(r, 0.6)); C.x += q.x / n; C.y += q.y / n; C.z += q.z / n; }
    for (let i = 0; i < n && i < NS; i++) mx = Math.max(mx, Math.hypot(S[i].x - C.x, S[i].y - C.y, S[i].z - C.z)); C.w = mx + r1 * 1.8 + 6;
  }
  // Le vol n'a pas de fin : loin de son point d'attache, on ramene tout le monde en arriere et l'on decale les nuages d'autant. Rien ne bouge a l'image.
  recaler(P) {
    if (Math.abs(P.x - this.o.x) + Math.abs(P.z - this.o.z) < 7000) return; D.set(Math.round((P.x - this.o.x) / 250) * 250, 0, Math.round((P.z - this.o.z) / 250) * 250); const e = this.e, b = this.g.player && this.g.player.body, C = U.uCloudShC.value;
    for (const q of this.g.w.planes) if (q !== this.g.player) { q.body.pos.sub(D); if (q.slot) q.slot.sub(D); q.view.group.position.sub(D); q.view.group.updateMatrixWorld(); if (q.view.group.userData.av) { const f = q.view.group.userData.av.elements; f[12] -= D.x; f[14] -= D.z; } } e.vent.add(D); U.uWind.value.add(D); this.pos.sub(D); this.g.view.group.position.sub(D); this.g.view.group.updateMatrixWorld(); if (b) b.pos.sub(D); this.g.cam.p.sub(D); this.C.p.sub(D); e.prevCam.sub(D); e.heroPrev.elements[12] -= D.x; e.heroPrev.elements[14] -= D.z; C.x -= D.x; C.y -= D.z; this.fx.decaler(D);
    const w = this.g.w; for (const m of w.missiles) { m.pos.sub(D); m.mesh.position.sub(D); m.mesh.updateMatrixWorld(); if (m.mesh.userData.av) { const f = m.mesh.userData.av.elements; f[12] -= D.x; f[14] -= D.z; } } for (const k of w.bullets) { k.x -= D.x; k.z -= D.z; } for (const f of w.flares) f.p.sub(D); for (const q of w.planes) if (q.ai) q.ai.way.sub(D);
  }

  // ---------- menu ----------
  menu() { this.stop(); this.e.etage(true); this.role = 'menu'; this.t = 0; this.menuK = 1; this.titre = 0; this.entree(); }
  entree() { this.repere(); this.e.vent.set(0, 0, 0); this.y = Y0; this.hist.length = 0; this.poserAvion(); this.o.copy(this.pos); this.e.jump(); }
  poserAvion() { const w = U.uWind.value, G = this.g.view.group; this.pos.set(CX + this.F.x * this.y - w.x, ALT, CZ + this.F.z * this.y - w.z); G.position.copy(this.pos); G.quaternion.setFromAxisAngle(UP, -this.cap).multiply(q1.setFromAxisAngle(XA, 0.018)); G.updateMatrixWorld(); }
  demo(dt) {
    if (this.role !== 'menu') this.menu(); this.t += dt; this.y += VIT * dt; this.poserAvion(); this.recaler(this.pos); const V = this.g.view; V.surfaces(0, 0, 0, dt); V.heat.value = 0.55; this.sillage(true); this.fx.hero(V.group, 0, 0, 0.22, true); this.g.sc.update(this.pos, 1e4, VIT);
    this.titre = damp(this.titre, this.g.menuVu ? 1 : 0, 1.6, dt); const K = this.g.cam; K.p.copy(this.pos); K.d.copy(this.F); K.u.copy(UP); this.drone(dt, 0); this.couche(); this.prevoir();
  }
  // Camera FPV. w = 0 : elle tourne librement ; w = 1 : exactement la camera de jeu, deja calculee dans g.cam.
  drone(dt, w) {
    const K = this.g.cam, C = this.C, P = this.g.view.group.position, as = this.e.cam.aspect, deb = as < 1.15, tf = Math.tan(this.focale(as) * DEG / 2), por = (deb ? 0.80 : 0.577) / tf * (deb ? 1.72 : 0.90),  t = this.sage ? 4 : this.t, e = this.e.time, n = (s, f) => Math.sin(e * f + s) * 0.6 + Math.sin(e * f * 1.71 + s * 2.3) * 0.4, m = this.sage ? 0 : 1 - w;
    const an = trajet(t, 1) * DEG, va = this.sage ? 0 : (trajet(t + 0.15, 1) - trajet(t - 0.15, 1)) * DEG / 0.3, c0 = Math.cos(an), a = wrap(an) * (1 - w); p1.crossVectors(K.d, K.u).normalize(); /* droite */ p3.copy(K.p).sub(P); const dist = -p3.dot(K.d), haut = p3.dot(K.u);
    const r = lerp(trajet(t, 2) * (deb ? 15.6 - 1.2 * c0 * c0 : 10.6 + (c0 > 0 ? 3.6 : 1.2) * c0 * c0) * por * (1 + (deb ? 0 : 0.34) * this.titre) + n(2, 0.83) * 0.5 * por * m, dist, w), h = lerp(trajet(t, 3) * por * 0.9 + n(5, 0.71) * 0.45 * por * m, haut, w);
    C.p.copy(P).addScaledVector(K.d, -Math.cos(a) * r).addScaledVector(p1, Math.sin(a) * r).addScaledVector(K.u, h); p2.copy(P).addScaledVector(p1, n(9, 0.9) * 0.45 * m).addScaledVector(K.u, n(11, 1.05) * 0.4 * m).sub(C.p).normalize(); C.d.copy(p2).lerp(K.d, smooth(0.6, 1, w)).normalize(); // l'avion reste dans l'image pendant tout le passage derriere
    // l'engin s'incline dans ses virages, comme un vrai drone
    p3.crossVectors(C.d, K.u).normalize(); const bk = clamp(va * 0.52, -0.42, 0.42) * m + n(7, 0.6) * 0.03 * m; p2.crossVectors(p3, C.d); C.u.copy(p2).multiplyScalar(Math.cos(bk)).addScaledVector(p3, Math.sin(bk)); C.fov = K.fov; this.menuK = 1 - w;
    // le titre prend sa place : l'avion se decale a droite, ou vers le haut quand le telephone est debout
    const k = this.titre * (1 - w), q = tf * (1 - w) + 0.6 * w; if (k > 0.001) { p3.crossVectors(C.d, K.u).normalize(); if (deb) { p2.copy(C.d); C.d.addScaledVector(C.u, -0.60 * q * k).normalize(); C.u.addScaledVector(p2, 0.60 * q * k).normalize(); } else { p2.copy(C.d); C.d.addScaledVector(p3, -(0.54 - 0.22 * Math.max(0, -Math.sin(an))) * q * k).addScaledVector(C.u, -0.19 * q * k).normalize(); C.u.addScaledVector(p2, 0.19 * q * k).normalize(); } }
    const s = [K.p.clone(), K.d.clone(), K.u.clone(), K.fov]; K.p.copy(C.p); K.d.copy(C.d); K.u.copy(C.u); K.fov = C.fov; this.g.apply(dt, lerp(0.10, 0.14, w)); K.p.copy(s[0]); K.d.copy(s[1]); K.u.copy(s[2]); K.fov = s[3];
  }
  // les tuiles du sol autour des points de sortie se preparent pendant que l'on vole au-dessus des nuages
  prevoir() { const n = this.e.frameN, T = this.e.terrain; if (n % 9 || this.vifN > 60 && n % 90) return; this.vifN = (this.vifN || 0) + 1; const m = ['combat', 'libre', 'rase'][this.vifN % 3], S = this.sortie(this.g.depart(m), 0.6), c = this.pc[this.vifN % 3], s = Math.sin(S.h), k = Math.cos(S.h), a = this.vifN & 4 ? 0.45 : 0; c.aspect = this.e.cam.aspect; c.updateProjectionMatrix(); c.position.set(lerp(S.x, S.S.x, a), lerp(S.y, S.S.y, a), lerp(S.z, S.S.z, a)); c.lookAt(c.position.x + s * 900, c.position.y - 480 * (1 - a), c.position.z - k * 900); c.updateMatrixWorld(); T.visite(c); }

  // ---------- le joueur prend la main, au-dessus des nuages ----------
  prendre(suite) {
    const g = this.g, b = g.player.body; if (this.role !== 'menu') { this.menu(); this.t = 7; } this.S = { x: b.pos.x, y: b.pos.y, z: b.pos.z, h: Math.atan2(b.fwd.x, -b.fwd.z), v: b.v }; this.role = 'haut'; this.suite = suite || {}; this.w = 0; this.msg = g.msg; g.msg = []; g.state = 'haut'; g.introT = 0;
    b.place(this.pos.x, this.pos.y, this.pos.z, this.cap, VIT); b.q.copy(g.view.group.quaternion); b.axes(); b.aoa = 0.018; b.thr = 0.75; g.aim.copy(b.fwd); g.player.vol.reset(b); g.player.vol.hd = this.cap; g.player.vol.ga = 0; g.player.vol.al = 0.018; const K = g.cam; K.p.copy(b.pos); K.d.copy(this.F); K.u.copy(UP); K.dist = this.e.cam.aspect < 1.15 ? 33 : 19; K.fov = 62; this.a.passby && this.a.passby(0.3); g.v0 = b.v; g.acx = 0; if (g.mode === 'combat') g.equipe(true);
  }
  // apres la camera de jeu, a chaque image
  haut(dt) {
    const g = this.g, b = g.player.body; this.t += dt; this.w = Math.min(1, this.w + dt / 1.9); if (g.ecole) this.clair = Math.min(1, (this.clair || 0) + dt / 7); if (this.clair) { const s = this.clair; U.uClair.value.set(b.pos.x, b.pos.z, s * s * (3 - 2 * s), 9500); } /* la lecon fait tourner le joueur en tous sens : les tours s'ecartent, il reste une mer de nuages degagee */ this.recaler(b.pos); this.drone(dt, smooth(0, 1, this.w)); this.sillage(true); this.couche(); this.prevoir(); const y = b.pos.y, k = smooth(HAUT, BAS, y); this.voile(k); this.suite.consigne && this.suite.consigne(y > HAUT - 20, b.vel.y < -28); if (k >= 1 && !g.ecole) this.traverser();
  }
  voile(k) { const y = Math.max(U.uSunDir.value.y, 0.05); U.uVoile.value.set(k <= 0 ? 0 : 0.10 * k * k, k * k, 0.115 + 0.05 * y, 1.15); } // le blanc devient neutre : le passage d'une lumiere a l'autre ne se voit pas
  // ou sortir des nuages pour que le pique en cours mene au depart prevu, sans relief en travers
  sortie(S, pente) {
    const G = this.e.terrain.ground, y = Math.max(clamp((this.e.baseSol || 1000) + 30, 960, 1100), S.y + 420), s = Math.sin(S.h), c = Math.cos(S.h); let best = null, bm = -1e9;
    for (const a of [clamp(pente, 0.42, 0.95), 0.6, 0.8, 1.0]) { const d = (y - S.y) / Math.tan(a) + 380, x = S.x - s * d, z = S.z + c * d; let m = 1e9; for (let i = 0; i <= 24; i++) { const f = i / 24, X = lerp(x, S.x, f), Z = lerp(z, S.z, f); m = Math.min(m, Math.max(lerp(y, S.y - 40, Math.min(1, f * d / Math.max(d - 380, 1))), S.y - 40) - G.surf(X, Z)); } if (m > bm + 25) { bm = m; best = { x, y, z, h: S.h, S, d }; } if (m > 45) break; } return best;
  }
  // tout est blanc : on quitte la mer de nuages pour le ciel de l'ile, avec la meme assiette et la meme vitesse
  traverser() {
    const g = this.g, e = this.e, b = g.player.body, S = this.S, X = this.sortie(S, Math.asin(clamp(-b.vel.y / Math.max(b.v, 1), -1, 1))), h0 = Math.atan2(b.vel.x, -b.vel.z), dh = wrap(S.h - h0), K = g.cam, tourne = v => v.applyAxisAngle(UP, -dh);
    p1.copy(K.p).sub(b.pos); tourne(p1); q0.setFromAxisAngle(UP, -dh); p2.copy(b.pos); b.pos.set(X.x, X.y, X.z); g.w.haut = false;
    for (const q of g.w.planes) if (q !== g.player) { const c = q.body; tourne(c.pos.sub(p2)).add(b.pos); tourne(c.vel); c.q.premultiply(q0); c.axes(); q.vol.hd = wrap(q.vol.hd + dh); q.slot = q.sa = q.sv = null; q.untrail(); q.trails(); q.view.group.position.copy(c.pos); q.view.group.quaternion.copy(c.q); q.agl = 900; } // la patrouille suit
    K.p.copy(b.pos).add(p1); tourne(K.d); tourne(K.u); tourne(b.vel); b.q.premultiply(q0.setFromAxisAngle(UP, -dh)); b.axes(); tourne(g.aim); g.player.vol.hd = wrap(g.player.vol.hd + dh); g.player.untrail(); g.player.trails(); g.view.group.position.copy(b.pos); g.view.group.quaternion.copy(b.q);
    this.clair = 0; U.uClair.value.z = 0; this.sillage(false); e.vent.set(0, 0, 0); e.etage(false, true); e.jump(true); this.perce = this.fx.percee ? 2 : 0; e.terrain.hate = 40; e.oeil = 3.4; this.role = 'sortie'; this.t = 0; g.state = 'intro'; g.introT = 0; g.direct = true; g.cs = -250; g.acc = 0; g.msg = this.msg || []; if (g.msg.length) this.a.radio(); this.a.shot && this.a.shot({ type: 'bandpass', f0: 420, f1: 1500, len: 1.2, g: 0.5, att: 0.30, wet: 1 }); const f = this.suite.monde; this.suite = {}; g.apply(0, 0.14); f && f();
  }
  // les premieres secondes sous les nuages : le blanc se dechire
  apres(dt) {
    if (this.perce && !--this.perce) { const b = this.g.player && this.g.player.body, Q = this.fx.percee; if (b) { const m = Q.milieu(), k = (m - b.pos.y) / Math.max(-b.vel.y, 40); Q.percer(b.pos.x - b.vel.x * k, m, b.pos.z - b.vel.z * k, U.uTime.value); } } // le trou par ou l'on vient d'arriver reste ouvert derriere nous
    if (this.role !== 'sortie') return; this.t += dt; this.voile(1 - smooth(0.22, 1.25, this.t)); if (this.t > 2.4) this.stop();
  }
  stop() { this.role = null; this.suite = {}; this.clair = 0; U.uClair.value.z = 0; this.sillage(false); U.uVoile.value.set(0, 0, 0, 0); this.e.terrain.hate = 0; this.e.oeil = 1; }
}
