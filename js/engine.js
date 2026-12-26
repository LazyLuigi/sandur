// Chef d'orchestre du rendu : ordre des passes, camera, resolution interne.
import { THREE, U, rt, clamp } from './core.js';
import { Sky, MOODS, soleil } from './sky.js';
import { Clouds } from './clouds.js';
import { Terrain } from './terrain.js';
import { Post } from './post.js';
import { QUALITY } from './quality.js';

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Engine {
  constructor(canvas, level, gpu) { // gpu : moteur WebGPU deja pret, sinon WebGL 2
    this.level = level; this.q = { ...QUALITY[level] };
    const r = this.r = gpu || new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false; r.shadowMap.enabled = false; r.sortObjects = false;
    if (gpu) { this.ok = true; this.q.hdr = gpu.hdr; } else { const gl = r.getContext(); this.ok = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); gl.getExtension('OES_texture_float_linear'); } this.q.aniso = Math.min(this.q.aniso, r.capabilities.getMaxAnisotropy());
    this.cam = new THREE.PerspectiveCamera(62, 1, U.uNear.value, U.uFar.value); this.solid = new THREE.Scene(); this.fx = new THREE.Scene(); this.solid.matrixWorldAutoUpdate = true;
    this.frameN = 0; this.time = 0; this.scale = 1; this.prevRot = new THREE.Matrix4(); this.prevCam = new THREE.Vector3(); this.prevVP = new THREE.Matrix4(); this.hero = null; this.heroPrev = new THREE.Matrix4(); this.mob = []; this.m4 = [0, 1, 2, 3].map(() => new THREE.Matrix4()); this.cut = true;
    this.shRT = null; this.occl = { v: 0 }; this.vent = new THREE.Vector3(); // decalage des nuages : voir recaler() dans arrivee.js
  }
  async load(base) {
    this.sky = new Sky(this.r, this.q); this.clouds = new Clouds(this.r, this.q); this.terrain = new Terrain(this.r, this.q); await this.terrain.load(base); this.post = new Post(this.r, this.q);
    const S = this.q.sh; this.shRT = rt(S, S, { format: THREE.RedFormat, type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); U.uPlaneSh.value = this.shRT.texture; this.shCam = new THREE.OrthographicCamera(-17, 17, 17, -17, 1, 80);
  }
  mood(k) { this.choix = k; this.eclairer(true); }
  // Deux etages : certaines ambiances ont une autre lumiere au-dessus des nuages (menu, debut de l'arrivee) que dessous.
  // On passe de l'une a l'autre dans le blanc de la couche (doux) ou sur une coupe.
  altitude(m) { return m.haut || (m.haut = { ...m, cover: Math.max(m.cover, 1.02), base: 1250, top: 5000, nappe: 760, tours: 1, mouille: 0 }); }
  etage(haut, doux) { haut = !!haut; if (haut === !!this.enHaut) return; this.enHaut = haut; this.eclairer(false, doux); }
  eclairer(neuf, doux) {
    const sol = MOODS[this.choix], h = this.altitude(sol), m = this.moodDef = this.enHaut ? h : sol; this.moodKey = this.choix; if (neuf) { soleil(sol, U.uSunSol.value); this.terrain.sunShadow(); }
    this.sky.set(m); this.clouds.etage(this.enHaut, this.w, this.h); U.uNu.value.z = m === h ? 0 : 1; this.baseSol = sol.base; this.clouds.meteo(this.capArrivee = Math.round((h.az + 114) / 45) * Math.PI / 4); /* presque face au soleil */ this.but = [m.exp, m.sat, ...m.grade]; this.glisse = doux ? 1.2 : 0; if (!doux) { this.etalonner(1); this.post.resetExposure(); } U.uFond.value = m.fond || 1; U.uMou.value = m.mouille || 0; this.clouds.fresh = 3; this.post.fresh = 2; this.force = 3;
  }
  etalonner(k) { const f = this.post.pF.u, b = this.but, g = f.uGrade.value; f.uExp.value += (b[0] - f.uExp.value) * k; f.uSat.value += (b[1] - f.uSat.value) * k; g.x += (b[2] - g.x) * k; g.y += (b[3] - g.y) * k; g.z += (b[4] - g.z) * k; }
  resize(w, h, dpr) {
    // le canevas garde la definition de l'ecran (affichage net) ; seule la resolution interne varie avec la charge
    const cs = w * h, od = Math.min(dpr, 2, Math.sqrt(4.4e6 / cs)), O = [Math.round(w * od / 2) * 2, Math.round(h * od / 2) * 2], full = cs * od * od, s = Math.min(1, Math.sqrt(this.q.px * this.scale / full)), one = s > 0.985; const a = one ? O[0] : Math.max(300, Math.round(w * od * s / 2) * 2), b = one ? O[1] : Math.max(200, Math.round(h * od * s / 2) * 2);
    const out = O[0] !== this.ow || O[1] !== this.oh; this.cssW = w; this.cssH = h; this.dpr = od; if (out) { this.ow = O[0]; this.oh = O[1]; this.r.setPixelRatio(1); this.r.setSize(O[0], O[1], false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); } if (!out && a === this.w && b === this.h) return; const keep = !out && !!this.w; this.w = a; this.h = b; U.uRes.value.set(a, b);
    // l'image reconstruite va jusqu'a la definition de l'ecran, dans la limite du niveau de qualite ; par paliers, pour garder son passe quand la charge varie
    const kt = Math.min(1, Math.ceil(Math.max(Math.sqrt(this.q.sortie / (O[0] * O[1])), a / O[0]) * 10 - 0.05) / 10); this.post.size(a, b, Math.round(O[0] * kt / 2) * 2, Math.round(O[1] * kt / 2) * 2); this.clouds.size(a, b, keep); if (!keep) this.cut = true;
  }
  // compile tous les shaders sans bloquer la page quand le navigateur le permet
  async warm() {
    const r = this.r, c = this.cam, k = this.clouds, p = this.post; if (r.isGpu) { r.initRenderTarget(p.A); r.initRenderTarget(k.h0); if (this.onFX) this.onFX(); /* les effets lisent la profondeur : sans elle, ils ne se preparaient qu'a leur premiere apparition, en plein vol */ r.prechauffe(this.terrain.scene, p.A); r.prechauffe(this.solid, p.A); r.prechauffe(this.fx, p.B); for (const [s, t] of this.autres || []) r.prechauffe(s, t); await r.pret(); return; } const L = [k.pSh, k.pMarch, k.pLow, k.pAcc, this.sky.pEnv, p.pComp, p.pTAA, p.pD, p.pU, p.pR, p.pE, p.pF, k.pCopy].map(x => x.scene); L.push(this.terrain.scene, this.solid, this.fx, ...(this.autres || []).map(x => x[0]));
    try { await Promise.race([Promise.all(L.map(s => r.compileAsync(s, c))), new Promise(f => setTimeout(f, 40000))]); } catch (e) { console.warn(e); }
  }
  // lit de temps en temps un pixel des nuages : sommes-nous dedans, le soleil est-il cache ?
  probe() {
    if (this.cloudT === undefined) { this.cloudT = 1; this.cloudD = 1e4; this.sunT = 1; } const t = this.clouds.out; if (this.frameN % 14 || this.pend || !t || this.noProbe) return; this.pend = true; const H = THREE.DataUtils.fromHalfFloat, s = this.post.pF.u.uSunS.value, w = t.width, h = t.height, a = new Uint16Array(4), b = new Uint16Array(4), c = new Uint16Array(4), sun = s.x > 0.01 && s.x < 0.99 && s.y > 0.01 && s.y < 0.99;
    const rd = (x, y, u, i) => this.r.readRenderTargetPixelsAsync(t, Math.floor(x), Math.floor(y), 1, 1, u, undefined, i); Promise.all([rd(w / 2, h * 0.55, a, 0), rd(w / 2, h * 0.55, b, 1), sun ? rd(s.x * w, s.y * h, c, 0) : 0]).then(() => { this.cloudT = H(a[3]); this.cloudD = H(b[0]); if (sun) this.sunT = clamp(H(c[3]) * 1.2 - 0.12, 0, 1); this.pend = false; }).catch(() => { this.pend = false; this.noProbe = true; });
  }
  // coupe de camera : on jette l'historique temporel
  jump(doux) { this.cut = true; this.doux = !!doux; } // doux : le sol se charge en quelques images, derriere un voile
  frame(dt) {
    const r = this.r, cam = this.cam, q = this.q; r.info.reset(); this.time += dt; this.frameN++; U.uTime.value = this.time; U.uDt.value = dt; U.uFrame.value = this.frameN;
    U.uWind.value.set(this.time * 7.5, this.time * 0.4, this.time * 3.2).add(this.vent);
    if (this.glisse > 0) { this.glisse -= dt; this.etalonner(this.glisse > 0 ? 1 - Math.exp(-dt * 6) : 1); }
    cam.updateMatrixWorld(); const P = cam.projectionMatrix; cam.updateProjectionMatrix(); U.uCam.value.copy(cam.position);
    const e = cam.matrixWorld.elements, pe = P.elements, w = this.w, h = this.h; const [mP, mR, mV, mT] = this.m4; mP.copy(P);
    // matrices non tremblees, sans translation (precision au loin)
    mR.extractRotation(cam.matrixWorld).transpose(); mV.multiplyMatrices(mP, mR); this.post.uVPn.value.copy(mV);
    const coupe = this.cut; if (this.cut) { this.neuf = true; this.prevVP.copy(mV); this.prevCam.copy(cam.position); this.post.fresh = 2; this.clouds.fresh = 2; if (this.hero) this.heroPrev.copy(this.hero.matrixWorld); this.cut = false; if (!this.doux) this.terrain.saut = true; this.doux = false; }
    U.uPrevVP.value.copy(this.prevVP); U.uCamD.value.copy(cam.position).sub(this.prevCam);
    if (this.hero) { this.hero.updateMatrixWorld(); const H = this.post.uHeroM.value; H.copy(this.prevVP).multiply(mT.makeTranslation(-this.prevCam.x, -this.prevCam.y, -this.prevCam.z)).multiply(this.heroPrev).multiply(mT.copy(this.hero.matrixWorld).invert()).multiply(mT.makeTranslation(cam.position.x, cam.position.y, cam.position.z)); this.heroPrev.copy(this.hero.matrixWorld); }
    this.objets(mT, coupe);
    // tremblement sous-pixel
    const k = this.frameN % 16 + 1, ju = halton(k, 2) - 0.5, jv = halton(k, 3) - 0.5, jx = ju * 2 / w, jy = jv * 2 / h; this.post.uJit.value.set(ju, jv); pe[8] += jx; pe[9] += jy; cam.projectionMatrixInverse.copy(P).invert();
    const tx = 1 / pe[0], ty = 1 / pe[5], fx = -e[8] + e[0] * pe[8] * tx + e[4] * pe[9] * ty, fy = -e[9] + e[1] * pe[8] * tx + e[5] * pe[9] * ty, fz = -e[10] + e[2] * pe[8] * tx + e[6] * pe[9] * ty;
    U.uFwd.value.set(-e[8], -e[9], -e[10]); U.uRay.value.set(e[0] * tx, e[4] * ty, fx, e[1] * tx, e[5] * ty, fy, e[2] * tx, e[6] * ty, fz);
    this.terrain.tick(this.time); const f = this.force > 0; if (f) this.force--;
    if (f || this.frameN % q.shEvery === 0) this.clouds.shadow(); if (f || this.neuf) { this.sky.updateEnv(true); this.neuf = false; } else if (q.envEvery < 2 || this.frameN % q.envEvery === 0) this.sky.updateEnv(); if (f) this.terrain.eclairer();
    this.planeShadow(); { const c = U.uCloud.value, y = cam.position.y; if (U.uImm.value > 0.5 || y > c.x && y < c.y) this.clouds.soleil(); } this.terrain.select(cam, dt);
    const A = this.post.A; r.setRenderTarget(A); r.setClearColor(0, 1); r.clear(true, true, false); if (!this.enHaut || this.frameN < 4) r.render(this.terrain.scene, cam); /* au-dessus des nuages, le monde n'existe pas encore ; il est dessine une premiere fois sous l'ecran de chargement, pour etre pret */ this.clouds.render(A.depthTexture, this.post.uVPn.value, cam.fov);
    r.setRenderTarget(A); r.render(this.solid, cam);
    this.post.composite(this.clouds); if (this.onFX) this.onFX(); if (this.eau) this.eau.rendre(); r.setRenderTarget(this.post.B); r.render(this.fx, cam);
    this.sunScreen(mV, dt); this.post.pE.u.uDt.value = dt * (this.oeil || 1); this.post.finish();
    if (coupe) this.post.pF.u.uSunS.value.w = this.sunVu; this.prevVP.copy(mV); this.prevCam.copy(cam.position); P.copy(mP); cam.projectionMatrixInverse.copy(P).invert();
  }
  // matrice de deplacement de chaque objet mobile : ou etait ce point a l'image precedente (trois lignes suffisent)
  objets(T, coupe) {
    const V = this.post.uObj.value, M = this.mo || (this.mo = new THREE.Matrix4()), c = this.cam.position, p = this.prevCam; let k = 0; for (const [o, u] of this.mob) { o.updateMatrixWorld(); const w = o.matrixWorld, d = o.userData, a = d.av || (d.av = w.clone()), e = w.elements, f = a.elements; if (coupe || Math.hypot(e[12] - f[12], e[13] - f[13], e[14] - f[14]) > 60) a.copy(w); if (k > 7) { u.value = 0.345; a.copy(w); continue; } u.value = 0.04 * (k + 1);
      M.copy(this.prevVP).multiply(T.makeTranslation(-p.x, -p.y, -p.z)).multiply(a).multiply(T.copy(w).invert()).multiply(T.makeTranslation(c.x, c.y, c.z)); const m = M.elements; V[3 * k].set(m[0], m[4], m[8], m[12]); V[3 * k + 1].set(m[1], m[5], m[9], m[13]); V[3 * k + 2].set(m[3], m[7], m[11], m[15]); a.copy(w); k++; }
  }
  planeShadow() {
    if (!this.hero || !this.shadowScene) { U.uPlaneShOn.value = 0; return; }
    U.uPlaneShOn.value = 1; const c = this.shCam, p = this.hero.position, s = U.uSunDir.value; c.position.copy(p).addScaledVector(s, 40); c.up.set(0, 1, 0); c.lookAt(p); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); U.uPlaneShM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uPlanePos.value.copy(p);
    this.r.setRenderTarget(this.shRT); this.r.setClearColor(0xffffff, 1); this.r.clear(true, true, false); this.shadowScene(this.r, c); this.r.setClearColor(0, 1);
  }
  sunScreen(vp, dt) { // position du soleil a l'ecran, avec occultation lissee
    const s = U.uSunDir.value, v = new THREE.Vector4(s.x, s.y, s.z, 0).applyMatrix4(vp), o = this.post.pF.u.uSunS.value; let t = 0;
    if (v.w > 0) { const x = v.x / v.w * 0.5 + 0.5, y = v.y / v.w * 0.5 + 0.5; o.x = x; o.y = y; if (x > -0.2 && x < 1.2 && y > -0.2 && y < 1.2) { t = 1; const g = this.terrain.ground, c = this.cam.position; for (let i = 1; i < 26 && t; i++) { const d = 60 * Math.pow(1.24, i); if (g.at(c.x + s.x * d, c.z + s.z * d) > c.y + s.y * d) t = 0; } if (this.sunCloud) t *= this.sunCloud(); if (U.uNight.value) t *= 0; } }
    this.sunVu = t; o.w += (t - o.w) * Math.min(1, dt * 7);
  }
}
export { MOODS, QUALITY };
