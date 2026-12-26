// Regles du jeu : pilotage du joueur, figures et esquives, vagues, ailiers, cameras. Modes : combat, rase (entrainement), libre.
import { THREE, U, clamp, smooth, lerp, damp, rand, DEG } from './core.js';
import { World, ARCHES, hitRock, PARFAIT } from './world.js';
import { COUPE, PLEIN, BASCULE, wrap } from './vol.js';
import { Radio } from './radio.js';
import { Combos } from './combos.js';
import { vise } from './ia.js';
import { Arrivee } from './arrivee.js';
import { L2 } from './langue.js';
import { ENGINS, Terre } from './sol.js';
const V3 = THREE.Vector3, a1 = new V3(), a2 = new V3(), a3 = new V3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), UP = new V3(0, 1, 0), O = { t: 0, c: 0 };

// Trace du parcours d'entrainement (km)
const LOOP = [[-0.02, -6.4], [0.24, -5.65], [0.02, -4.9], [-0.27, -4.15], [-0.03, -3.4], [0.25, -2.65], [0, -1.9], [-0.26, -1.15], [-0.04, -0.4], [0.22, 0.35], [0.06, 1.1], [0.22, 1.85], [0.66, 2.6], [1.05, 3.5], [1.45, 4.4], [1.85, 5.4], [1.95, 6.5], [1.6, 7.8], [1.204, 9.25], [0.75, 10.4], [-0.4, 11.0], [-2.2, 10.9], [-4.2, 10.4], [-6.4, 10.4], [-8.9, 10.2], [-10.9, 8.6], [-11.7, 6.1], [-11.7, 3.4], [-10.7, 1.5], [-9.0, 0.40], [-7.1, 0.52], [-5.9, 0.55], [-4.85, -0.35], [-3.75, -1.6], [-2.95, -2.6], [-2.45, -3.6], [-2.2, -5.0], [-2.05, -6.6], [-1.4, -7.8], [-0.4, -8.1], [0.1, -7.4]];
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

export class Track { // courbe fermee a vitesse constante, altitude calee sur le sol
  constructor(g, h = 36) {
    const P = [], n = LOOP.length; for (let i = 0; i < n; i++) for (let k = 0; k < 24; k++) { const f = j => LOOP[(i + j + n) % n], t = k / 24; P.push([1000 * cr(f(-1)[0], f(0)[0], f(1)[0], f(2)[0], t), 1000 * cr(f(-1)[1], f(0)[1], f(1)[1], f(2)[1], t)]); }
    const S = [0]; for (let i = 1; i <= P.length; i++) { const a = P[i - 1], b = P[i % P.length]; S.push(S[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); } this.len = S[P.length]; const N = this.n = Math.round(this.len / 40); this.p = []; let j = 0; for (let i = 0; i < N; i++) { const s = i / N * this.len; while (S[j + 1] < s) j++; const f = (s - S[j]) / (S[j + 1] - S[j]), a = P[j], b = P[(j + 1) % P.length]; this.p.push(new V3(lerp(a[0], b[0], f), 0, lerp(a[1], b[1], f))); }
    const H = this.p.map(q => g.surf(q.x, q.z)); let Y = H.map((_, i) => { let m = 0; for (let k = -4; k <= 6; k++) m = Math.max(m, H[(i + k + N) % N]); return m; }); for (let it = 0; it < 14; it++) Y = Y.map((y, i) => Math.max(H[i] + 6, (Y[(i + N - 1) % N] + y * 2 + Y[(i + 1) % N]) / 4)); for (let i = 0; i < N; i++) this.p[i].y = Y[i] + h; for (const q of this.p) for (const a of ARCHES) { const d = Math.hypot(q.x - a.x, q.z - a.z); q.y = Math.max(g.surf(q.x, q.z) + 16, lerp(q.y, 21, smooth(1100, 170, d))); }
  }
  at(s, o) { const f = ((s / this.len) % 1 + 1) % 1 * this.n, i = Math.floor(f), t = f - i, N = this.n, p = this.p; const a = p[(i + N - 1) % N], b = p[i], c = p[(i + 1) % N], d = p[(i + 2) % N]; return o.set(cr(a.x, b.x, c.x, d.x, t), cr(a.y, b.y, c.y, d.y, t), cr(a.z, b.z, c.z, d.z, t)); }
}

const AILIERS = [['Bravo', -1], ['Tango', 1]]; // nom, cote de la patrouille
// une vague, de plus en plus dure, sans fin : nombre d'appareils, combien a la fois, habilete, as
// deux vagues sur trois envoient aussi une colonne au sol : des chars antiaeriens, puis des lance-missiles, et une citerne a faire sauter au milieu
const auSol = n => n < 2 || n % 3 === 0 ? [] : n === 2 ? ['flak', 'citerne', 'flak'] : ['flak', 'sam', 'citerne', 'flak', 'sam', 'flak', 'citerne'].slice(0, Math.min(7, 3 + Math.floor(n / 3)));
export const vague = n => ({ sol: auSol(n), n: Math.min(22, 3 + n + Math.floor(n / 3)) - Math.ceil(auSol(n).length / 2), max: Math.min(10, 3 + Math.ceil(n * 0.75)), sk: Math.min(1, 0.12 + n * 0.075), as: n % 5 === 0 ? Math.min(4, n / 5) : n > 6 && n % 2 ? 1 : 0, meute: Math.min(5, 2 + Math.floor((n - 1) / 2)), salve: Math.max(3, 11 - n * 0.75), tirs: Math.min(4, 1 + Math.floor((n + 1) / 3)), v: Math.min(690, 535 + n * 14), degats: Math.min(1.7, 0.52 + n * 0.08) });
const REPARE = 40, PAUSE = 7, POINTS = { cobra: 25, chandelle: 40, kulbit: 50, tranche: 50, tonneau: 15 };

export class Game {
  constructor(engine, fx, hangar, scatter, audio, input) {
    this.e = engine; this.fx = fx; this.a = audio; this.in = input; this.sc = scatter; this.w = new World(engine, fx, hangar, audio); this.g = engine.terrain.ground; this.view = hangar.plane('kria', 0.5, true); engine.solid.add(this.view.group); engine.hero = this.view.group; engine.shadowScene = this.view.shadow; this.course = new Track(this.g, 30);
    this.state = 'menu'; this.mode = null; this.cam = { p: new V3(0, 200, 0), d: new V3(0, 0, -1), u: new V3(0, 1, 0), fov: 60, mode: 0, sh: 0, dist: 17 }; this.aim = new V3(0, 0, -1); this.msg = []; this.set = { sens: 1 }; this.sx = this.sy = 0; this.cs = 0; this.sauve = 0; this.tgt = null; this.lock = 0; this.style = 0; this.score = 0; this.stats = {}; this.pops = []; this.redT = 0; this.shake = 0; this.lent = 0; this.tempo = 1; this.on = {}; this.menace = { t: 99, m: null, n: 0 }; this.cb = new Combos(); this.su = {}; // su : figures deja reussies, pour ne plus montrer le geste une fois appris
    new Terre(this.w, engine, fx); this.w.ombreSol = scatter.ombreSol;
    const w = this.w; w.on = {
      touche: (d, by) => { this.redT = Math.min(1, this.redT + 0.25 + d / 60); this.shake = Math.min(1.6, this.shake + 0.3 + d / 40); this.style = Math.max(0, this.style - d / 45); audio.hit(); }, impact: () => { this.hitT = 0.14; this.stats.hits++; audio.ping(); }, abattu: (q, by, how) => this.killed(q, by, how),
      esquive: (m, k) => this.pare({ n: 1, ecart: 9, m }, k), seme: () => { if (this.state === 'jeu') this.gagne(L2('Missile shaken off', 'Missile semé'), 100, 0.3); },
      frole: () => { audio.frole && audio.frole(); this.shake = Math.max(this.shake, 0.7); }, depasse: q => { this.ra.devant(); this.gagne('', 200, 0.6); this.shake = Math.max(this.shake, 0.6); this.stats.over++; this.su.passe = (this.su.passe || 0) + 1; this.tgt = q; this.lock = 0; this.fixe = 4; this.chT = 4.2; /* il est devant : c'est lui, la cible */ },
      flak: e => this.ra.flak(e), appui: p => this.ra.appui(p), secoue: k => { this.shake = Math.max(this.shake, k); },
      talon: () => { audio.talon && audio.talon(); this.ra.talon(); }, launch: (p, t) => { if (t === w.player) this.ra.missile(p); },
      racle: () => { this.pop(L2('You scraped the ground', 'La coque a touché le sol')); this.shake = 1.4; },
    };
    this.ra = new Radio(this); this.arr = new Arrivee(this, engine, fx, audio); this.setupRiver();
  }
  setupRiver() { // copie basse resolution de la carte des rivieres pour les embruns
    this.w.riverAt = (x, z) => { const h = this.g.at(x, z); if (h > 130) return false; const n = this.nTmp || (this.nTmp = new V3()); this.g.normal(x, z, n); return n.y > 0.9985; };
  }
  get player() { return this.w.player; }
  get vide() { return !this.w.hostiles.length && this.reste <= 0 && !this.w.sol.length && !this.attendu.length; } // plus personne, ni en l'air ni au sol
  get mult() { return 1 + Math.floor(this.style); } // le style multiplie les points : il monte avec les victoires, les esquives, les figures et le rase-mottes
  // un message en haut de l'ecran : seulement ce que le joueur ne peut pas voir autrement. qui : l'ailier qui parle
  say(t, d = 5.5, qui) { this.msg.push({ t, d, a: 0, qui }); if (this.msg.length > 3) this.msg.shift(); if (!this.tait) this.a.radio(); }
  parole(t, d, qui) { this.msg = this.msg.filter(m => !m.voix); this.msg.push({ t, d, a: 0, qui, voix: true }); } // ce qui se dit a la radio, en toutes lettres : une seule phrase a la fois
  pop(t, pts = 0) { if (!t) return; this.pops.push({ t, pts, a: 0 }); if (this.pops.length > 4) this.pops.shift(); }
  gagne(t, pts, st = 0) { if (this.state === 'fin') return; if (this.mode === 'libre') { this.pop(t); return; } const q = Math.round(pts * this.mult); if (!this.ecole) this.score += q; this.pop(t, this.ecole ? 0 : q); if (st) { this.style = Math.min(7.99, this.style + st); this.styT = 4; } }

  // point de depart de chaque mode : position, cap, vitesse
  depart(mode) {
    if (mode === 'combat') return { x: 3150, y: 420, z: -400, h: Math.atan2(1500 - 3150, -(1100 + 400)), v: 245 }; if (mode !== 'rase') return { x: 2950, y: 330, z: -700, h: Math.atan2(1700 - 2950, -(900 + 700)), v: 235 };
    const c = this.course, q = new V3(), r = new V3(); c.at(-250, q); c.at(0, r); return { x: q.x, y: Math.max(q.y, this.g.surf(q.x, q.z)) + 60, z: q.z, h: Math.atan2(r.x - q.x, -(r.z - q.z)), v: 240 };
  }
  // ---------- modes ----------
  // haut : la partie commence au-dessus des nuages, dans la continuite du menu
  begin(mode, haut) {
    this.tait = !!haut; const w = this.w; this.mode = mode; this.ra.raz(); w.clear(); if (this.player) { this.player.untrail(); w.planes.splice(w.planes.indexOf(this.player), 1); } const p = w.spawnPlayer(this.view); this.view.group.visible = true;
    Object.assign(this, { score: 0, style: 0, styT: 0, lock: 0, tgt: null, wave: 0, reste: 0, waveT: 4, renfT: 0, redT: 0, shake: 0, lent: 0, lentM: null, tempo: 1, over: 0, time: 0, msg: [], pops: [], radR: null, det: 0, samT: 0, maskT: 0, gate: 0, missG: 0, oob: 0, alerte: 0, alT: 0, alN: 0, alB: 0, lim: 1575, calme: 0, titre: null, c0: null, cs: 0, ench: 0, enchT: 0, tot: false, sous: '', lentF: 0, perdus: [], ecole: false, fz: 0, ex: 0, ev: 0, lentE: null, lentC: 0, lentK: 0.28, chT: 0, choc: null, attendu: [], solT: 0, orbT: 0 }); this.stats = { kills: 0, gun: 0, shots: 0, hits: 0, low: 0, topG: 0, topV: 0, minA: 999, esq: 0, parf: 0, over: 0, fig: 0, amis: 0, sol: 0 }; w.peace = false; w.god = false; w.hunt = mode === 'combat'; w.haut = !!haut; w.salve = 9; w.diff = 1; w.vMis = 560; w.enVolMax = 1; w.meute = 2; w.sixT = 12; w.talon = null; w.cote = 1; this.in.gaz = 0.55; this.in.edge = {}; this.cb.zero();
    const b = p.body, D0 = this.depart(mode); b.s = { ...b.s }; b.place(D0.x, D0.y, D0.z, D0.h, D0.v); p.vol.reset(b); p.vol.lev = 0.55; if (mode === 'combat') { if (!haut) this.equipe(false); }
    else if (mode === 'rase') { const c = this.course; this.gates = []; const L = c.len; let end = 0, bd = 1e9; for (let i = 0; i < c.n; i++) { const d = Math.hypot(c.p[i].x - 1200, c.p[i].z - 9250); if (d < bd) { bd = d; end = i / c.n * L; } } const G = []; for (let s = 1000; s < end - 420; s += 880) G.push(s); G.push(end); for (const s of G) { const q = new V3(), r = new V3(); c.at(s, q); c.at(s + 30, r); const arc = ARCHES.some(a => Math.hypot(q.x - a.x, q.z - a.z) < 60); this.gates.push({ p: q, d: r.sub(q).normalize(), r: arc ? 23 : 42, s }); } this.say(L2('Fly through the gates and stay below 140 m, or you get shot at.', 'Passe les portes sans dépasser 140 m, sinon on te tire dessus.')); }
    else w.peace = true;
    this.aim.copy(b.fwd); b.thr = 0.75; this.state = 'intro'; this.introT = 0; this.direct = false; this.tait = false; this.cam.mode = this.cam.mode > 2 ? 0 : this.cam.mode; if (!haut) { this.arr.stop(); this.e.etage(false); this.e.jump(); } this.on.start && this.on.start(mode);
  }
  menu() { this.ra.raz(); this.state = 'menu'; this.mode = null; const w = this.w; w.haut = true; w.clear(); if (this.player) { this.player.untrail(); w.planes.splice(w.planes.indexOf(this.player), 1); w.player = null; } this.view.group.visible = true; this.view.dmg.value = 0; this.redT = 0; this.tempo = 1; this.lent = 0; this.cam.mode = 0; this.arr.menu(); for (const g of this.sc.gt) g.visible = false; }
  finish(win, why) { if (this.state === 'fin') return; this.state = 'fin'; this.over = 0; const r = { mode: this.mode, win, why, score: this.score, stats: this.stats, time: this.time, miss: this.missG, vague: this.wave }; this.on.end && setTimeout(() => this.on.end(r), win ? 1600 : 2600); }
  // les deux ailiers. loin : ils arrivent de l'arriere et viennent se ranger
  equipe(loin, qui) {
    const b = this.player.body, V = this.player.vol, s = Math.sin(V.hd), c = Math.cos(V.hd); AILIERS.forEach(([nom, k], i) => { if (qui && !qui.includes(nom)) return; const l = loin ? 60 + i * 26 : 17.5, f = loin ? -130 - i * 95 - (qui ? 1400 : 0) : 15, x = b.pos.x + c * l * k + s * f, z = b.pos.z + s * l * k - c * f; const p = this.w.spawnWing(k, nom, x, Math.max(b.pos.y + (loin ? 12 - i * 26 : -1), this.w.haut ? -1e9 : this.g.surf(x, z) + 60), z, V.hd, b.v + (loin ? 62 : 0)); p.serre = !qui; });
  }
  killed(q, by, how) {
    const w = this.w; this.ra.tue(q, by); if (q === this.player) { this.a.boom(q.pos, 1.6); this.shake = 2; this.lent = 0; this.finish(false, how === 'sol' && !by ? 'sol' : 'abattu'); return; }
    if (q.team === 0) { this.perdus.push(q.name); return; }
    if (q.sol) this.engin(q, by, how); else { const as = q.ace ? 1000 : 0; if (by === this.player) { this.stats.kills++; if (how === 'canon') this.stats.gun++; const pris = how === 'canon' && q.ai && q.ai.vu; if (pris) this.su.pris = (this.su.pris || 0) + 1; this.gagne(q.ace ? L2('Ace down', 'As abattu') : how === 'canon' ? L2('Gun kill', 'Abattu au canon') : how === 'sol' ? L2('Crashed', 'Écrasé au sol') : L2('Enemy down', 'Abattu'), (pris ? 900 : how === 'canon' ? 650 : 500) + as, pris ? 1 : how === 'canon' ? 0.75 : 0.55); this.a.kill(); { const d = q.pos.distanceTo(this.player.pos); if (how === 'canon' && d < 420) { this.lent = Math.max(this.lent, 0.15); this.shake = Math.max(this.shake, 0.9 * (1 - d / 520)); } } /* touche de pres : le temps accuse le coup */ } else if (by && by.team === 0) { this.stats.amis++; this.gagne(L2('Shot down by ' + by.name, 'Abattu par ' + by.name), 150 + as / 4); } else if (how === 'sol') this.gagne(L2('Crashed', 'Écrasé au sol'), 200); } if (this.tgt === q) { this.tgt = null; this.lock = 0; }
    if (this.mode === 'combat' && this.vide && !this.ecole && this.wave > 0) this.repoussee();
  }
  repoussee() { // on souffle, les ailiers reviennent
    const w = this.w; this.waveT = PAUSE; const n = this.wave; this.titre = { t: L2('Wave ' + n + ' cleared', 'Vague ' + n + ' repoussée'), s: '+' + 500 * n, a: -1.2, c: 1 }; /* on laisse d'abord voir l'explosion */ if (this.state === 'jeu') this.score += 500 * n; const P = this.player; if (P && P.alive) { this.ra.repoussee(P.hp < 40); P.hp = Math.min(100, P.hp + REPARE); P.miss = 6; P.missT.length = 0; P.fl = 3; P.flT.length = 0; } for (const p of w.ailiers) { p.hp = 100; p.miss = 4; } if (this.perdus.length && P && P.alive) { this.equipe(true, this.perdus); const r = w.ailiers.find(p => this.perdus.includes(p.name)); this.perdus = []; this.radR = r; }
  }
  // un engin au sol est detruit
  engin(q, by, how) {
    const pts = ENGINS[q.type].pts; if (by === this.player) { this.stats.sol++; this.gagne(how === 'souffle' ? L2('Chain reaction', 'Réaction en chaîne') : q.type === 'flak' ? L2('Anti-air tank destroyed', 'Char antiaérien détruit') : q.type === 'sam' ? L2('Missile launcher destroyed', 'Lance-missiles détruit') : L2('Fuel truck destroyed', 'Citerne détruite'), pts + (how === 'souffle' ? 200 : how === 'canon' ? 100 : 0), how === 'canon' ? 0.7 : 0.5); this.a.kill(); const d = q.pos.distanceTo(this.player.pos); if (d < 520) { this.lent = Math.max(this.lent, 0.15); this.shake = Math.max(this.shake, (q.type === 'citerne' ? 1.3 : 0.9) * (1 - d / 640)); } }
    else if (by && by.team === 0) { this.stats.amis++; this.gagne(L2('Destroyed by ', 'Détruit par ') + by.name, 120); }
  }
  spawnWave() {
    const W = this.W = vague(++this.wave), w = this.w; this.reste = W.n; this.asR = W.as; this.calme = 0; w.meute = W.meute; w.salveT = W.salve; w.salve = Math.max(w.salve, W.salve * 0.8); w.sixT = clamp(w.sixT ?? 12, 6, 11); w.enVolMax = W.tirs; w.vMis = W.v; w.diff = W.degats; w.dureSol = W.sk; this.attendu = w.terre.absent ? [] : W.sol.slice(); this.solT = rand(13, 7); this.renfT = 7; { const k = Math.min(W.max, W.n); this.groupe(k); this.ra.entrent(k, W); } this.a.vague && this.a.vague();
    this.titre = { t: L2('Wave ', 'Vague ') + this.wave, s: W.as > 1 ? W.as + L2(' enemy aces', ' as ennemis') : W.as ? L2('Enemy ace', 'Un as ennemi') : '', a: 0 };
  }
  // fait entrer k ennemis a environ cinq kilometres, plutot devant le joueur et plutot par les terres basses
  groupe(k) {
    const P = this.player.pos, F = this.player.body.vel, h0 = Math.atan2(F.x, -F.z); let best = null, bd = -1e9; this.reste -= k;
    for (let i = 0; i < 24; i++) { const an = h0 + (i / 24) * 6.2832, r = rand(5600, 4300), x = P.x + Math.sin(an) * r, z = P.z - Math.cos(an) * r; if (Math.max(Math.abs(x), Math.abs(z)) > 11600) continue; let m = 0; for (let j = 0; j < 10; j++) m = Math.max(m, this.g.surf(lerp(x, P.x, j * 0.06), lerp(z, P.z, j * 0.06))); const s = Math.cos(an - h0) * 380 - m + rand(160); if (s > bd) { bd = s; best = [x, z]; } }
    if (!best) best = [clamp(P.x * 0.4, -9000, 9000), clamp(P.z * 0.4, -9000, 9000)]; const hd = Math.atan2(P.x - best[0], -(P.z - best[1])), W = this.W;
    for (let i = 0; i < k; i++) { const o = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 75, back = Math.ceil(i / 2) * 70, x = best[0] + Math.cos(hd) * o - Math.sin(hd) * back, z = best[1] + Math.sin(hd) * o + Math.cos(hd) * back; let h = 0; for (let j = 0; j < 16; j++) h = Math.max(h, this.g.surf(x + Math.sin(hd) * j * 130, z - Math.cos(hd) * j * 130)); const e = this.w.spawnEnemy(x, h + 90 + i * 22, z, hd, 245, clamp(W.sk + rand(0.12, -0.06), 0.08, 1)); this.nE = (this.nE || 0) % 40 + 1; e.name = 'Hrafn ' + this.nE; e.miss = this.wave < 2 ? 1 : 2; e.hp = e.hp0 = 100; if (this.asR > 0) { this.asR--; e.name = 'As'; e.hp = e.hp0 = 180; e.ai.skill = 1; e.vol.perf = 0.95; e.miss = 3; e.ace = true; } }
  }
  combat(dt) {
    const w = this.w, p = this.player, n = w.hostiles.length, ciel = n === 0 && this.reste <= 0; if (this.attendu.length && ((this.solT -= dt) <= 0 || ciel)) { const E = w.terre.colonne(this.attendu, p); this.attendu = []; if (E.length) this.ra.colonne(E); else if (this.vide) this.repoussee(); }
    if (this.vide) { this.waveT -= dt; this.calme = (this.calme || 0) + dt; if (this.radR && this.waveT < PAUSE - 2.5) { if (this.radR.alive) this.ra.retour(this.radR); this.radR = null; } if (this.waveT <= 0 && (this.calme > 16 || w.ailiers.every(a => a.serre && a.ai.near))) this.spawnWave(); /* la vague suivante attend que la patrouille soit reformee */ }
    else if (this.reste > 0 && ((this.renfT -= dt) <= 0 && n <= this.W.max - 2 || n < 2)) { const k = Math.min(this.reste, Math.max(1, this.W.max - n), 4); this.groupe(k); this.ra.entrent(k); this.renfT = 9; }
    if (p.hitT > 9 && p.hp < 60) p.hp = Math.min(60, p.hp + dt * 4);
  }

  // ---------- figures et esquives ----------
  figure(k, s) { const p = this.player, V = p.vol; if (!V.figure(k, s, p.body)) return false; this.fs = k === 'tranche' ? -s : this.fs === 1 ? -1 : 1; this.w.cote = -this.fs; /* cote ou se place la camera : 1, a droite de l'avion */ this.entame(V.fig.k, s); return true; }
  // une figure commence, ou un Cobra devient chandelle ou Kulbit : points, missiles tout proches, poursuivants emportes par leur elan
  entame(k) {
    const p = this.player, w = this.w; this.stats.fig++; this.su[k] = (this.su[k] || 0) + 1; this.on.figure && this.on.figure(k); this.a.figure && this.a.figure(k); this.ench = this.enchT > 0 ? this.ench + 1 : 1; this.enchT = 2.6; if (k === 'chandelle' || k === 'kulbit') for (const m of w.missiles) if (m.rase === p) w.devie(m, p, 'figure'); /* le Cobra a change de figure : le missile deja esquive change de passage */ const r = w.pare(p, k === 'chandelle' ? k : 'figure'); this.tot = !r.n && r.tot; if (r.n) this.pare(r, k);
    this.on.nom && this.on.nom(k); this.choc = { v0: p.body.v, d: 0 }; this.sous = ''; if (k === 'cobra') this.shake = Math.max(this.shake, 0.6); if (k === 'kulbit') this.ra.bien(); if (!r.n && this.state === 'jeu') this.gagne(this.ench > 2 ? L2('Combo', 'Enchaînement') : '', POINTS[k] + 25 * Math.min(this.ench - 1, 4), 0.12); // les figures enchainees rapportent de plus en plus
    // ceux qui te suivaient sont emportes par leur elan : ils passent devant, tout pres, et la camera va les regarder passer
    if (k !== 'tonneau') { const L = []; for (const e of w.hostiles) { a1.copy(e.pos).sub(p.pos); const d = a1.length(); if (d < 660 && a1.dot(p.body.vel) < -0.45 * d * p.body.v && e.body.vel.dot(p.body.vel) > 0.55 * e.body.v * p.body.v && !e.ai.drone && e.ai.st !== 'proie') { e.dS = d; L.push(e); } } L.sort((x, y) => x.dS - y.dS); L.forEach((e, i) => { const a = e.ai; if (k === 'tranche') { if (a.st === 'six') a.six += 5; return; } if (a.st !== 'depasse') { a.p0 = a.p0 ?? e.vol.perf; a.vd = p.body.v + 40; a.vu = false; a.jx = (i % 2 ? -1 : 1) * w.cote; a.rang = i; } a.st = 'depasse'; a.e = 2.2 + e.dS / 120; }); }
  }
  suiviFigure(dt) { const V = this.player.vol; if (V.bascule) { const k = V.bascule; V.bascule = null; this.entame(k); } if (V.fig) this.lentF = 0; else { this.lentF += dt; if (this.enchT > 0) this.enchT -= dt; if (this.tot) { this.tot = false; if (this.menace.m) this.pop(L2('Too early', 'Trop tôt')); } } }
  // les gestes possibles maintenant, selon le manche et les gaz, une ligne par geste ; f : ou en est le Cobra avant de basculer
  invite() {
    const p = this.player, V = p.vol, F = V.fig, L = this.in.gaz, vu = k => !this.ecole && (this.su[k] || 0) >= 3; if (this.orbT > 3.2 && p.alive && !F && !this.menace.m) return { t: [L2('Too close: fly away, then turn back', 'Trop près : éloigne-toi, puis fais demi-tour')] }; if (p.alive && this.chT > 1 && this.tgt && (this.ecole || (this.su.pris || 0) < 3) && !(this.onPip && !F)) return { t: L > PLEIN ? [] : [L2('Full throttle, guns!', 'Gaz à fond, canon !')] };
    const C = F && F.k === 'cobra' && !F.ph, ch = F && F.k === 'cobra' && F.p > 0.9 && !vu('chandelle') && !V.chasse ? [L2('Full throttle: Zoom Climb', 'Gaz à fond : chandelle')] : []; if (!p.alive || this.ecole && !this.guide) return C ? { f: F.t / BASCULE } : null;
    if (F) return C ? { f: F.t / BASCULE, t: vu('kulbit') ? ch : [...ch, L2('Keep pulling: Kulbit', 'Tire encore : Kulbit')] } : ch.length ? { t: ch } : (F.k === 'kulbit' || F.k === 'cobra') && L < 0.3 && !this.lentE ? { t: [L2('Throttle up', 'Remets les gaz')] } : null;
    if (this.cb.arme) return { t: vu('tranche') ? [] : [L2('Full throttle: Knife Edge', 'Gaz à fond : glissade')] }; if (L < COUPE) return p.body.v < 128 && this.lentF > 0.4 && !this.ecole ? { t: [L2('Throttle up', 'Remets les gaz')] } : !vu('cobra') ? { t: [L2('Pull: Cobra', 'Tire : Cobra')] } : null; return null;
  }
  pare(r, k) {
    this.esqK = k; const pf = r.ecart < PARFAIT; this.stats.esq += r.n; if (pf) { this.stats.parf++; this.lent = 0.2; this.ra.frole(); } if (r.m && (pf || k)) { this.lentM = r.m; this.lentT = 1.7; this.lentK = pf ? 0.17 : 0.28; } this.gagne(pf ? L2('Perfect dodge', 'Esquive parfaite') : r.n > 1 ? r.n + L2(' missiles dodged', ' missiles esquivés') : L2('Missile dodged', 'Missile esquivé'), (pf ? 300 : k === 'tranche' ? 200 : 150) * r.n, pf ? 0.9 : 0.5); this.a.esquive && this.a.esquive(pf);
  }
  leurres() { const p = this.player; if (p.fl <= 0) { this.pop(L2('Out of flares', 'Plus de leurres')); return; } p.fl--; p.flT.push(9); const r = this.w.flare(p); if (r.n) this.pare(r); else if (r.tot) this.pop(L2('Too early', 'Trop tôt')); }
  // missile le plus pressant : t secondes avant l'impact
  guette() { const M = this.menace, p = this.player; M.t = 99; M.m = null; M.n = 0; if (p.alive) for (const m of this.w.missiles) if (m.tgt === p && !m.dead) { M.n++; const t = this.w.tti(m, p); if (t < M.t) { M.t = t; M.m = m; } } }
  // Ecoulement du temps. Il se fige presque quand un missile esquive frole l'avion, et quand un poursuivant, emporte par son elan, passe devant.
  temps(dt) {
    this.dtR = dt; const m = this.lentM, E = this.lentE, P = this.player; let but = 1; if (m) { const d = P ? m.pos.distanceTo(P.pos) : 1e9, parti = m.rase !== P; if (!P || !P.alive || m.dead || (this.lentT -= dt) <= 0 || parti && d > 44) { this.lentM = null; this.lent = Math.max(this.lent, m.dead && m.court ? 0.45 : 0.08); /* la boule de feu, juste sous l'avion */ but = this.tempo; } else but = d < 60 || parti ? this.lentK : 0.7; }
    else if (E) { const d = P && P.alive && E.alive ? a1.copy(E.pos).sub(P.pos).dot(P.body.vel) / P.body.v : 1e9; if ((this.lentT -= dt) <= 0 || d > 34 || d < -90 || P.vol.fig && P.vol.fig.k === 'chandelle') { /* en chandelle, il passe hors champ : on garde l'elan */ this.lentE = null; but = this.tempo; } else but = 0.32; }
    else if (this.lent > 0) { this.lent -= dt; but = 0.26; }
    this.tempo = damp(this.tempo, but, but < this.tempo ? 24 : 7, dt); if (this.tempo > 0.985) this.tempo = 1; return dt * this.tempo; }
  // les poursuivants doubles : le ralenti quand il passe, puis la chasse, ou le nez est attire vers lui
  poursuite(dt) {
    const p = this.player, b = p.body, V = p.vol; let pris = null, pd = 460; this.lentC = Math.max(0, this.lentC - (this.dtR || dt)); this.chT = Math.max(0, this.chT - dt); if (p.alive) for (const e of this.w.hostiles) { const s = e.ai.st; if (s !== 'depasse' && s !== 'proie') continue; a1.copy(e.pos).sub(p.pos); const d = a1.length(), av = a1.dot(b.vel) / b.v, lat = Math.sqrt(Math.max(0, d * d - av * av));
      if (s === 'depasse' && av > -52 && av < 10 && lat < 34 && !this.lentE && !this.lentM && this.lentC <= 0 && !(V.fig && V.fig.k === 'chandelle')) { this.lentE = e; this.lentT = 1.35; this.lentC = 5; this.a.double && this.a.double(); } if (av > -60 && d < pd) { pd = d; pris = e; } } V.chasse = !!pris; if (this.chT > 0 && !(this.tgt && this.tgt.alive && this.tgt.ai.st === 'proie')) this.chT = 0;
    const c = this.choc, F = V.fig; if (c && (!F || F.ph === 1)) this.choc = null; else if (c && F.k === 'cobra') { const d = Math.round((c.v0 - b.v) * 0.36) * 10; if (d > c.d) { c.d = d; this.sous = `−${d} km/h`; } } // sous le mot Cobra : la vitesse perdue dans la freinee
  }

  // ---------- pilotage ----------
  control(dt, I) {
    const p = this.player, b = p.body, V = p.vol, T = this.tgt, src = I.src, pad = I.pad, In = this.in; if (!p.alive) return; let sx = 0, sy = 0, turn = 0, climb = 0;
    // la manette de gaz reste ou on la laisse ; au clavier et a la manette de jeu, on la pousse ou on la tire
    if (I.gaz !== undefined) In.gaz = I.gaz; In.gaz = clamp(In.gaz + ((I.up ? 1 : 0) - (I.dn ? 1 : 0) + (pad ? pad.rt - pad.lt : 0)) * 2.4 * dt + (I.wheel || 0) * 0.07, 0, 1); V.lev = In.gaz;
    if (src === 'tactile') { sx = I.sx; sy = I.sy; } else if (pad) { sx = pad.x; sy = -pad.y * (In.inv ? -1 : 1); } else { sx = I.kRoll; sy = -I.kPitch; }
    let rx = clamp(sx, -1, 1), ry = clamp(sy, -1, 1); const capt = src === 'souris' && I.locked && !sx && !sy; /* manche brut, pour les combos */ { const m = Math.hypot(sx, sy), k = m < 0.07 ? 0 : Math.pow(Math.min(1, (m - 0.07) / 0.93 * (src === 'tactile' ? this.set.sens : 1)), 1.25) / m; sx *= k; sy *= k; }
    if (src === 'souris' && !sx && !sy) { // la souris deplace le cercle, l'avion y va
      if (I.locked) { const k = 0.00155 * this.set.sens * (this.cam.fov / 62); a1.crossVectors(this.cam.d, this.cam.u).normalize(); this.aim.applyAxisAngle(this.cam.u, -I.mx * k).applyAxisAngle(a1, -I.my * k).normalize(); this.aim.y = clamp(this.aim.y, -0.9, 0.9); this.aim.normalize(); a2.copy(b.vel).normalize(); const an = Math.acos(clamp(this.aim.dot(a2), -1, 1)); if (an > 1.7) this.aim.lerp(a2, 1 - 1.7 / an).normalize(); vise(V, b, this.aim, true, O); turn = O.t; climb = O.c; rx = turn; ry = clamp((climb - V.ga) / 0.5, -1, 1); }
      else { sx = clamp(I.cx * 1.5, -1, 1); sy = -clamp(I.cy * 1.5, -1, 1); if (Math.hypot(sx, sy) < 0.08) sx = sy = 0; turn = sx; climb = sy; rx = sx; ry = sy; }
    } else { turn = sx; climb = sy * (sy > 0 ? 1.05 : 0.95); this.aim.copy(b.vel).normalize(); }
    this.sx = sx; this.sy = sy;
    // aide a la visee : pres du point de tir, le nez est doucement attire
    const ch = this.chT > 0; /* celui qui vient de doubler */ if (T && T.alive && this.pip && (!V.fig || ch && V.fig.ph === 1) && !(src === 'souris' && I.locked)) { a2.copy(this.pip).sub(p.pos); const d = a2.length(); if (d < 1700) { vise(V, b, a2.normalize(), true, O); const off = Math.acos(clamp(a2.dot(V.fig ? a3.copy(b.vel).normalize() : b.fwd), -1, 1)), k = (ch ? 0.92 : 0.62) * smooth(ch ? 0.95 : 0.24, ch ? 0.25 : 0.05, off) * (1 - (ch ? 0.3 : 0.5) * Math.min(1, Math.hypot(sx, sy))) * (T.sol ? (this.alerte > 0 ? 0 : smooth(40, 150, p.agl)) * (1 - Math.max(0, sy)) : 1); /* vers le sol, l'aide lache des qu'il faut remonter */ turn = lerp(turn, O.t, k); climb = lerp(climb, O.c, k); } }
    if (this.state !== 'haut' && Math.max(Math.abs(b.pos.x), Math.abs(b.pos.z)) > 17500) { turn = clamp(wrap(Math.atan2(-b.pos.x, b.pos.z) - V.hd) * 2, -1, 1); climb = Math.max(0, climb); }
    if (p.pos.y > 4200) climb = Math.min(climb, 0); if (this.state === 'haut' && this.ecole) climb = this.plancher(b, climb, !V.fig && Math.abs(ry) < 0.07, dt); V.turn = turn; V.climb = climb;
    // le sol tue : rien ne redresse l'avion a la place du joueur, mais une alerte le previent tant qu'il a encore le temps de tirer
    { const u = this.state === 'haut' || this.w.god ? 0 : V.danger(b, this.g, hitRock, this.alT > 0); this.alN = u ? this.alN + 1 : 0; this.alT = this.alN > 1 ? 0.25 : Math.max(0, this.alT - dt); this.alerte = this.alT > 0 ? Math.max(u, 0.3) : 0; this.alB -= dt; if (this.alerte && this.alB <= 0) { this.alB = 0.34; this.a.sol && this.a.sol(); } }
    // figures : au manche et aux gaz. A la souris, on tire en montant le cercle, et garder la touche des gaz coupes prolonge le Cobra.
    { const q = this.cb.lire(dt, rx, ry, In.gaz, V.bk); V.tire = capt ? (I.dn && ry > 0.2 ? 1 : 0) : Math.max(0, ry); V.vire = rx; if (q && this.figure(q.k, q.s)) this.cb.fait(q.k); const am = this.cb.arme && !V.fig; if (am && !V.amorce) this.a.amorce && this.a.amorce(); V.amorce = am; }
    this.armes(dt, I, src !== 'souris', ch ? 0.17 : 0.11);
  }
  // pendant la lecon, au-dessus des nuages : on ne peut pas y plonger (la limite monte doucement au debut) ; manche lache, l'avion revient a 1900 m, la ou le ciel est degage
  plancher(b, climb, lache, dt) { this.lim = Math.min(1700, this.lim + 14 * dt); const h = b.pos.y - this.lim, R = b.v / 0.7; climb = Math.max(climb, h > 0 ? -0.9 * Math.acos(clamp(1 - h / R, -1, 1)) : 0.5); return lache ? climb + clamp((1900 - b.pos.y) / 1800, -0.14, 0.10) : climb; }
  // cibles, verrouillage, tir
  armes(dt, I, big, mag) {
    const p = this.player, b = p.body, E = this.w.cibles, air = this.w.hostiles.length > 0; if (this.tgt && !this.tgt.alive) this.tgt = null; const nez = p.vol.fig ? a3.copy(b.vel).normalize() : a3.copy(b.fwd), sc = q => { a1.copy(q.pos).sub(p.pos); const d = a1.length(), an = Math.acos(clamp(a1.dot(nez) / d, -1, 1)); return an + d / 4200 + (q.sol && air && an > 0.10 ? 0.34 : 0); }; /* un avion passe avant un char, sauf si l'on pique droit sur lui */
    if (this.in.take('target') && E.length) { const L = E.slice().sort((x, y) => sc(x) - sc(y)); this.tgt = L[(L.indexOf(this.tgt) + 1) % L.length]; this.lock = 0; this.fixe = 4; this.a.ui && this.a.ui(); } this.fixe = Math.max(0, (this.fixe || 0) - dt); if (E.length && !(this.fixe > 0) && this.lock < 0.35) { let q = this.tgt, s = q ? sc(q) - 0.45 : 1e9; for (const e of E) { const k = sc(e); if (k < s) { s = k; q = e; } } if (q !== this.tgt) { this.tgt = q; this.lock = 0; } }
    const T = this.w.cible = this.tgt; this.pip = null; p.gunDir = null; if (T) { const d = T.pos.distanceTo(p.pos); a1.copy(T.pos).sub(p.pos).normalize(); const off = Math.acos(clamp(a1.dot(b.fwd), -1, 1)), cone = (big ? 26 : 20) * DEG; this.offT = off; this.dT = d; if (off < cone && d < (T.sol ? 3400 : 5200) && d > 240) this.lock = Math.min(1, this.lock + dt / 0.75); else if (!p.vol.fig) this.lock = Math.max(0, this.lock - dt * 1.6); if (d < 1900) { this.pip = this.w.lead(p, T, this.pipV || (this.pipV = new V3())); a2.copy(this.pip).sub(p.pos).normalize(); const o2 = Math.acos(clamp(a2.dot(b.fwd), -1, 1)); if (o2 < (big ? mag : this.chT > 0 ? 0.075 : 0.036)) p.gunDir = a2.clone(); this.onPip = o2 < Math.max(0.05, big ? mag * 0.8 : 0); } else this.onPip = false; } else { this.lock = 0; this.onPip = false; }
    { const colle = T && T.sol && this.dT < 850 && this.offT > 0.9; this.orbT = colle && Math.abs(p.vol.hr) > 0.3 ? this.orbT + dt : colle ? this.orbT : 0; } // il tourne autour d'un engin au sol, trop pres pour l'aligner
    this.w.fat = this.chT > 0 ? 1.7 : big ? 1.35 : 1.1; this.tirT = I.fire ? 0.30 : Math.max(0, (this.tirT || 0) - dt); p.gun = this.tirT > 0 && (this.state === 'jeu' || this.ecole); /* un simple appui lache une rafale */ if (p.gun) { this.stats.shots += dt * 55; this.shake = Math.max(this.shake, 0.16); }
    if (this.in.take('missile') && p.miss > 0) { if (big && T && this.lock < 1) this.pop(L2('Wait for “MISSILE READY”', 'Attends « MISSILE PRÊT »')); else { p.miss--; p.missT.push(5.5); this.w.launch(p, this.lock >= 1 ? T : null); if (this.lock < 1 && T) this.pop(L2('Fired without a lock', 'Tir sans verrouillage')); } } if (this.in.take('flare')) this.leurres();
    if (this.in.take('view')) { this.cam.mode = (this.cam.mode + 1) % 3; this.e.jump(); }
    this.look = I.look && T;
  }

  // ---------- pas de jeu ----------
  avance(dt) { if (!(dt > 0)) return; const n = Math.max(1, Math.round(Math.min(dt, 0.1) * 90)), h = Math.min(dt, 0.1) / n; for (let i = 0; i < n; i++) this.w.step(h); } // le monde avance exactement d'une image, sans reste : pas d'a-coups, meme au ralenti
  update(dt, I) {
    if (this.state !== 'pause') this.ra.maj(this.dtR ?? dt); const w = this.w; this.pops = this.pops.filter(p => (p.a += dt) < 2.2); this.msg = this.msg.filter(m => (m.a += dt) < m.d); this.hitT = Math.max(0, (this.hitT || 0) - dt); this.redT = Math.max(0, this.redT - dt * 0.8); this.shake = Math.max(0, this.shake - dt * 1.5);
    if (this.state === 'pause') return;
    if (this.state === 'menu') { this.demo(dt); return; } if (this.state === 'haut') { this.enHaut(dt, I); return; }
    if (this.c0) { this.neutre(I); if ((this.c0.k -= dt / 2.5) <= 0) this.c0 = null; }
    this.e.etage(false); this.arr.apres(dt); const p = this.player, b = p.body; this.control(dt, I); if (this.state === 'intro') { this.introT += dt; if (this.introT > 2.6 && (!(this.direct && this.mode === 'rase') || this.introT > 12 || this.passeDepart())) this.state = 'jeu'; }
    this.avance(dt); this.guette(); this.suiviFigure(dt); this.poursuite(dt);
    if (p.alive) {
      this.time += this.state === 'jeu' && !this.ecole ? dt : 0; const s = this.stats; s.topG = Math.max(s.topG, b.g); s.topV = Math.max(s.topV, b.v); s.minA = Math.min(s.minA, p.agl);
      const bas = p.agl < 60 && b.v > 140; if (bas) s.low += dt; const m0 = this.mult; if (bas && this.state === 'jeu') { if (this.style < 2) this.style += dt * (p.agl < 30 ? 0.42 : 0.24); /* raser le sol monte a x3 et entretient le reste */ this.styT = Math.max(this.styT, 2); this.score += this.ecole || this.mode === 'libre' ? 0 : 12 * this.mult * dt; } this.bas = bas; if (this.styT > 0) this.styT -= dt; else this.style = Math.max(0, this.style - dt * 0.26); if (this.mult > m0) this.a.gate();
      if (this.mode === 'combat' && this.state === 'jeu' && !this.ecole) this.combat(dt);
      if (this.mode === 'rase' && p.hitT > 6) p.hp = Math.min(100, p.hp + dt * 5);
      if (this.mode === 'rase') this.race(dt);
      const R = Math.max(Math.abs(b.pos.x), Math.abs(b.pos.z)); if (R > 15500) { this.oob += dt; if (!this.oobS) { this.oobS = true; this.say(L2('You are leaving the area. Turn back to the island.', 'Tu quittes la zone, fais demi-tour vers l’île.')); } } else this.oobS = false;
      this.close(dt);
    } else this.over += dt;
    this.camera(dt); w.render(dt); const k = p.alive ? 1 : 0; this.fx.hero(this.view.group, p.vapG * k, p.vapM * k, b.ab * k, this.view.group.visible && this.cam.mode !== 2);
    this.sc.update(b.pos, p.agl, b.v); this.arr.couche();
  }
  // aux commandes, au-dessus des nuages : la lecon s'il y en a une, puis on attend que le joueur pique
  enHaut(dt, I) {
    if (!this.c0) this.c0 = { x: I.cx || 0, y: I.cy || 0, k: 1 }; this.neutre(I); const w = this.w, p = this.player; this.introT += dt; if (!this.ecole) for (const k of ['missile', 'flare', 'target', 'view']) this.in.take(k); this.control(dt, I); this.avance(dt); this.guette(); this.suiviFigure(dt); this.poursuite(dt); const b = p.body;
    this.camera(dt); w.render(dt); this.fx.hero(this.view.group, p.vapG, p.vapM, Math.max(b.ab, 0.22 * (1 - Math.min(1, this.introT))), true); this.sc.update(b.pos, 1e4, b.v); this.arr.haut(dt);
  }
  neutre(I) { const c = this.c0; I.cx = clamp((I.cx || 0) - c.x * c.k, -1, 1); I.cy = clamp((I.cy || 0) - c.y * c.k, -1, 1); } // souris libre : le neutre est la ou se trouvait le pointeur en choisissant la partie, pas au centre
  passeDepart() { const D = this.depart(this.mode), b = this.player.body; return (b.pos.x - D.x) * Math.sin(D.h) - (b.pos.z - D.z) * Math.cos(D.h) > 380; } // le chrono part a l'entree de la gorge
  close(dt) { // sifflement quand un avion passe tout pres
    for (const q of this.w.planes) { if (q === this.player || q.serre) continue; const d = q.pos.distanceTo(this.player.pos); if (d < 130 && !(q.pass > 0)) { q.pass = 4; this.a.passby(1 - d / 160); this.shake = Math.max(this.shake, 0.5); } if (q.pass > 0) q.pass -= dt; }
  }
  race(dt) {
    const p = this.player, G = this.gates; if (this.state !== 'jeu' && this.state !== 'intro') return; const g = G[this.gate]; if (!g) return; a1.copy(p.pos).sub(g.p); const f = a1.dot(g.d), lat = Math.sqrt(Math.max(0, a1.lengthSq() - f * f)); if (f > 0 && f < 200) { if (lat < g.r * 1.12) this.a.gate(); else { this.missG++; this.time += 4; this.pop(L2('Gate missed, 4 s penalty', 'Porte manquée, 4 s de pénalité')); this.ra.porte(); this.a.hit(); } this.gate++; if (this.gate >= G.length) this.finish(true); } else if (f > 200) this.gate++;
    const sam = this.w.missiles.filter(m => !m.dead && m.tgt === p); this.samT = Math.max(0, this.samT - dt); if (sam.length && p.agl < 95) { this.maskT += dt; if (this.maskT > 0.6) { for (const m of sam) m.tgt = null; this.maskT = 0; this.pop(L2('Missile shaken off', 'Missile semé')); } } else this.maskT = 0;
    if (p.agl > 140 && this.state === 'jeu') this.det = Math.min(1, this.det + dt * (0.14 + (p.agl - 140) / 2200)); else this.det = Math.max(0, this.det - dt * 0.6); if (this.det >= 1 && !sam.length && this.samT <= 0) { this.samT = 11; const q = { team: 1, type: 'sol', body: { q: new THREE.Quaternion(), vel: new V3(0, 60, 0), up: UP, fwd: new V3(0, 1, 0), v: 80 }, local: (x, y, z, o) => { const an = rand(6.28), r = 2100; const X = p.pos.x + Math.cos(an) * r, Z = p.pos.z + Math.sin(an) * r; return o.set(X, this.g.surf(X, Z) + 4, Z); } }; this.w.launch(q, p); this.ra.radar(); }
    const S = this.sc.gt; for (let i = 0; i < 3; i++) { const o = S[i], q = G[this.gate + i]; o.visible = !!q; if (!q) continue; o.position.copy(q.p); a2.copy(q.p).add(q.d); m1.lookAt(q.p, a2, UP); o.quaternion.setFromRotationMatrix(m1); o.scale.setScalar(q.r); const k = (i === 0 ? 2.3 + 0.7 * Math.sin(U.uTime.value * 5) : 0.8 / i) * (U.uNight.value ? 0.12 : 1); o.u.uC.value.set(1 * k, 0.55 * k, 0.07 * k); o.u.uDepth.value = this.e.post.A.depthTexture; }
  }
  demo(dt) { this.arr.demo(dt); } // vol automatique du menu
  // ---------- camera ----------
  camera(dt) {
    const C = this.cam, p = this.player, b = p.body, V = p.vol, F = V.fig, free = this.in.src === 'souris' && this.in.locked;
    if (!p.alive) { const t = this.over; a1.set(Math.cos(t * 0.35 + 1) * 46, 15 + t * 3, Math.sin(t * 0.35 + 1) * 46).add(p.pos); C.p.lerp(a1, 1 - Math.exp(-dt * 1.6)); C.p.y = Math.max(C.p.y, this.g.surf(C.p.x, C.p.z) + 5); a2.copy(p.pos).sub(C.p).normalize(); C.d.lerp(a2, 1 - Math.exp(-dt * 4)).normalize(); C.u.lerp(UP, 0.1).normalize(); C.fov = damp(C.fov, 55, 2, dt); this.apply(dt, 0.2); return; }
    if (this.state === 'intro' && this.introT < 2.6 && !this.direct) { const t = smooth(0, 2.6, this.introT), an = lerp(2.5, 0, t); { const k = this.e.cam.aspect < 1.15 ? 1.72 : 1; a1.set(Math.sin(an) * 20 * k, lerp(1.5, 4.3, t) * k, Math.cos(an) * 19 * k).applyQuaternion(b.q); } C.p.copy(b.pos).add(a1); C.p.y = Math.max(C.p.y, this.g.surf(C.p.x, C.p.z) + 3); a2.copy(b.fwd).multiplyScalar(lerp(0, 60, t * t)).addScaledVector(b.up, lerp(0, 5, t)).add(b.pos).sub(C.p).normalize(); C.d.copy(a2); C.u.set(0, 1, 0); C.fov = lerp(48, 62, t); this.v0 = b.v; this.apply(dt, 0.2); return; }
    if (C.mode === 2) { this.view.group.visible = true; p.local(0, 0.62, -7.35, C.p); C.d.copy(b.fwd); C.u.copy(b.up); C.fov = damp(C.fov, 74 + b.ab * 6, 4, dt); this.apply(dt, 0.6); return; }
    // Pendant une figure, la camera s'ecarte sur le cote pour montrer l'avion. Elle a sa propre inertie : il freine, elle est emportee vers lui ; il bondit, elle est distancee. Au ralenti, elle continue de tourner a vitesse normale.
    const dr = dt > 0 ? Math.max(dt, Math.min(this.dtR || 0, 0.05)) : 0, gr = F && F.k !== 'tonneau', far = C.mode === 1, por = this.e.cam.aspect < 1.15, spd = smooth(140, 400, b.v), E = this.lentE, sc = E ? 1 - smooth(-10, 24, a1.copy(E.pos).sub(b.pos).dot(b.vel) / b.v) : this.lentM && gr ? 0.6 : 0; let fz = gr && F.ph !== 1 && !(F.k === 'kulbit' && F.t - F.t1 > 0.6) ? { cobra: 0.66, chandelle: 0.42, kulbit: 0.80, tranche: 0.34 }[F.k] : 0; fz = E ? sc * 0.95 : this.chT > 0 && !(F && F.k === 'chandelle') ? fz * 0.5 : Math.max(fz, sc * 0.95); this.fz = damp(this.fz || 0, fz * (this.fs || 1), E || this.chT > 0 ? 6 : gr ? 4.8 : 2.6, dr); this.w.fz = this.fz;
    if (dt > 0) { const ac = clamp((b.v - (this.v0 ?? b.v)) / dt, -420, 170); this.ev = (this.ev || 0) + ((ac * (ac < 0 ? 0.50 : 0.32)) - 24 * (this.ex || 0) - 8.4 * (this.ev || 0)) * Math.min(dt, 0.05); this.ex = clamp((this.ex || 0) + this.ev * Math.min(dt, 0.05), -9.5, 6); } this.v0 = b.v;
    C.dist = damp(C.dist, (gr ? por ? 3 : { cobra: 6, chandelle: 9, kulbit: 9, tranche: 4 }[F.k] : 0) + (por ? (far ? 46 : 33) + b.ab * 3 : (far ? 30 : 18.6) + b.ab * 1.6) + spd * 1.5 + sc * (por ? 2 : 5), sc ? 8 : gr ? 6 : 2.6, dr); const want = a1;
    if (this.look && this.tgt) want.copy(this.tgt.pos).sub(p.pos).normalize(); else if (free && !gr) want.copy(this.aim); else { this.gk = damp(this.gk || 0.94, gr && F.k === 'chandelle' ? this.lentM || this.lent > 0 ? 0.40 : 0.60 : 0.94, this.lentM ? 5 : 3, dr); /* en chandelle, la camera reste en dessous et le regarde monter */ const h = V.hd + V.hr * 0.22 + this.fz, g = clamp(V.ga * this.gk + V.gr * 0.10 * (gr ? 0.4 : 1) - (gr ? 0.05 : 0), -1.3, 1.3); want.set(Math.sin(h) * Math.cos(g), Math.sin(g), -Math.cos(h) * Math.cos(g)); }
    C.d.lerp(want, 1 - Math.exp(-dr * (free ? 11 : 7.5))).normalize(); if (C.d.lengthSq() < 0.5) C.d.copy(want);
    // la camera s'incline un peu avec la route, jamais avec la figure
    { const rk = this.look ? 0 : free ? 0.12 : 0.24, bk = V.bk; a3.set(Math.cos(V.hd), 0, Math.sin(V.hd)); a2.copy(UP).multiplyScalar(1 - rk + rk * Math.cos(bk)).addScaledVector(a3, rk * Math.sin(bk)); a2.addScaledVector(C.d, -a2.dot(C.d)); if (a2.lengthSq() < 1e-3) a2.copy(C.u); a2.normalize(); C.u.lerp(a2, 1 - Math.exp(-dr * 4.8)); C.u.addScaledVector(C.d, -C.u.dot(C.d)).normalize(); }
    const h = (por ? (far ? 10.5 : 7.4) : far ? 6.6 : 4.5) - (this.hc = damp(this.hc || 0, gr && !far ? 2.2 * smooth(0.5, 1.5, F.p) : 0, 6, dr)); /* cabre, l'avion est deux fois plus haut : on descend pour le garder entier */ a2.copy(b.pos); if (V.ox || V.oy) { a2.x -= Math.cos(V.hd) * V.ox * 0.75; a2.z -= Math.sin(V.hd) * V.ox * 0.75; a2.y -= V.oy * 0.6; } C.p.copy(a2).addScaledVector(C.d, -Math.max(por ? 20 : 12.5, C.dist + this.ex * (por ? 1.5 : 1))).addScaledVector(C.u, h); const gy = this.g.surf(C.p.x, C.p.z) + 2.2; if (C.p.y < gy) C.p.y = gy; if (hitRock(C.p, 1)) C.p.addScaledVector(C.d, 9); this.ecarte();
    C.fov = damp(C.fov, 60 + spd * 9 + b.ab * 6 - (this.look ? 6 : 0) - 11 * smooth(0.95, 0.4, this.tempo), this.tempo < 0.95 ? 7 : 3, dr); const low = smooth(90, 8, p.agl) * smooth(150, 320, b.v); this.apply(dt, 0.10 + 0.85 * low + 0.35 * b.ab + 0.6 * smooth(6, 10, Math.abs(b.g)) + spd * 0.15 + (gr ? 0.7 : 0));
  }
  // un ennemi double tout contre la camera : elle fait juste le pas de cote qu'il faut (ou se hausse, s'il lui vient droit dessus), sans jamais entrer dans l'avion
  ecarte() {
    const C = this.cam; for (const e of this.w.hostiles) { const s = e.ai.st; if (s !== 'depasse' && s !== 'proie') { e.pas = null; continue; } a2.copy(C.p).sub(e.pos).applyQuaternion(q1.copy(e.body.q).invert()); const k = smooth(14, 6.5, Math.abs(a2.z)), x = Math.abs(a2.x), y = Math.abs(a2.y); if (k <= 0) { e.pas = null; continue; } const P = e.pas || (e.pas = { cote: x > 6, x: a2.x < 0 ? -1 : 1, y: a2.y < -0.8 ? -1 : 1 });
      if (P.cote) { const m = (10 - a2.x * P.x) * smooth(3.4, 2, y); if (m > 0) C.p.addScaledVector(e.body.right, m * k * P.x); } else { const m = (2.1 - a2.y * P.y) * smooth(12, 9.2, x); if (m > 0) C.p.addScaledVector(e.body.up, m * k * P.y); } }
  }
  apply(dt, amp) {
    const C = this.cam, k = this.e.cam, t = this.e.time * 1.0, A = (amp * 0.0042 + this.shake * 0.011); const n = (s, f) => Math.sin(t * f + s) * 0.6 + Math.sin(t * f * 1.73 + s * 2.3) * 0.4; k.position.copy(C.p); m1.lookAt(new V3(), C.d, C.u); k.quaternion.setFromRotationMatrix(m1).multiply(q1.setFromEuler(new THREE.Euler(n(1, 31) * A, n(4, 27) * A, n(7, 23) * A * 0.8))); let f = C.fov; const as = k.aspect; if (as < 1.15) f = clamp(2 * Math.atan(0.455 * (f / 62) / Math.max(as, 0.42)) / DEG, f, 94);
    if ((this.state === 'menu' || this.state === 'haut') && this.arr.menuK > 0) f = lerp(f, this.arr.focale(as), this.arr.menuK); if (Math.abs(k.fov - f) > 0.02) { k.fov = f; k.updateProjectionMatrix(); }
  }
}
