// Affichage tete haute. Blanc glace : vol. Jaune lichen : arme, cible, et le bon moment pour agir. Rouge : danger. Bleu : les ailiers.
import { THREE, clamp, smooth, lerp, DEG, HALF, WORLD } from './core.js';
import { FENETRE, IDEAL } from './world.js';
import { COUPE } from './vol.js';
import { L2, virgule, milliers } from './langue.js';
const ICE = [0.902, 0.953, 0.945], LICH = [0.961, 0.769, 0.318], RED = [1, 0.353, 0.235], WHITE = [1, 1, 1], NOIR = [0.031, 0.055, 0.071], AMI = [0.49, 0.80, 1]; const v = new THREE.Vector3(), w = new THREE.Vector3(), vd = new THREE.Vector3();
const QU = [[-1, -1], [1, -1], [1, 1], [-1, 1]], AUSOL = { flak: ['Anti-air tank', 'Char antiaérien'], sam: ['Missile launcher', 'Lance-missiles'], citerne: ['Fuel truck', 'Citerne'] };
const dist = d => d < 1000 ? Math.round(d / 10) * 10 + ' m' : virgule((d / 1000).toFixed(1)) + ' km';

export class Hud {
  constructor(ink, game, ground) { this.k = ink; this.g = game; this.gr = ground; ink.map(this.map()); this.alpha = 0; this.missN = 1e9; this.eclat = 0; this.vu = 0; }
  size(W, H) { this.W = W; this.H = H; this.s = clamp(Math.min(W, H * 1.35) / 820, 0.66, 1.12); }
  map() { // vignette de l'ile pour le radar
    const n = 220, c = document.createElement('canvas'); c.width = c.height = n; const q = c.getContext('2d'), im = q.createImageData(n, n), d = im.data; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * WORLD - HALF, z = (j + 0.5) / n * WORLD - HALF, h = this.gr.at(x, z), k = (j * n + i) * 4; const s = clamp((this.gr.at(x - 60, z - 60) - h) / 70 + 0.5, 0, 1); if (h <= 0) { d[k] = 60; d[k + 1] = 92; d[k + 2] = 104; d[k + 3] = 40; } else { const l = 105 + s * 95 + h * 0.03; d[k] = l * 0.92; d[k + 1] = l; d[k + 2] = l * 0.95; d[k + 3] = 175; } } q.putImageData(im, 0, 0); return c;
  }
  pr(p, o) { const c = this.g.e.cam; w.copy(p).sub(c.position).applyQuaternion(this.qi); const z = -w.z; const t = Math.tan(c.fov * DEG / 2), a = c.aspect; o = o || {}; o.f = z > 0.1; const k = Math.max(Math.abs(z), 0.1); o.x = this.W / 2 + (w.x / k / (t * a)) * this.W / 2; o.y = this.H / 2 - (w.y / k / t) * this.H / 2; o.on = o.f && o.x > 0 && o.x < this.W && o.y > 0 && o.y < this.H; o.dx = w.x; o.dy = w.y; return o; }
  dir(d, o) { vd.copy(this.g.e.cam.position).addScaledVector(d, 1000); return this.pr(vd, o); }
  t(s, x, y, size, al = 'left', col = ICE, b = 0, a = 1) { this.k.text(s, x, y, size, al, col, a, b); }
  l(P, col = ICE, lw = 1.6, close = false, a = 1, dash = 0, gap = 0) { const n = P.length; for (let i = 0; i < n - (close ? 0 : 1); i++) { const p = P[i], q = P[(i + 1) % n]; this.k.seg(p[0], p[1], q[0], q[1], lw, col, a, dash, gap); } }
  chev(x, y, an, r, col, lw, a = 1) { const c = Math.cos(an), s = Math.sin(an), q = (u, w_) => [x + u * c - w_ * s, y + u * s + w_ * c]; this.l([q(-r, -r * 0.85), q(r * 0.5, 0), q(-r, r * 0.85)], col, lw, false, a); }
  jauge(x, y, wd, h, f, col) { this.k.rect(x - 1, y - 1, wd + 2, h + 2, NOIR, 0.45); this.k.rect(x, y, wd * clamp(f, 0, 1), h, col); }
  // texte centre sur plusieurs lignes ; qui : nom en bleu devant la premiere
  wrap(s, x, y, mw, sz, col = ICE, b = 0, a = 1, qui, gauche) {
    const L = [], W = s.split(' '), n0 = qui ? qui.length + 1 : 0; let l = ''; for (const q of W) { const m = L.length ? 0 : n0; if (l && this.k.width('x'.repeat(m) + l + ' ' + q, sz) > mw) { L.push(l); l = q; } else l = l ? l + ' ' + q : q; } L.push(l);
    L.forEach((t, i) => { const yy = y + i * sz * 1.35; if (qui && !i) { const tw = this.k.width(t, sz), nw = this.k.width('x', sz) * n0, x0 = gauche ? x : x - (tw + nw) / 2; this.t(qui, x0, yy, sz, 'left', AMI, 1, a); this.t(t, x0 + nw, yy, sz, 'left', col, b, a); } else this.t(t, x, yy, sz, gauche ? 'left' : 'center', col, b, a); }); return L.length;
  }

  draw(dt, st) {
    const G = this.g, p = G.player, k = this.k, W = this.W, H = this.H, s = this.s; k.begin(W, H, st.dpr); if (!p || !st.show) { this.alpha = 0; this.missN = 1e9; return; }
    this.alpha = Math.min(1, this.alpha + dt * 1.5); k.al = this.alpha * (p.alive ? 1 : 0.35); this.qi = (this.q || (this.q = new THREE.Quaternion())).copy(G.e.cam.quaternion).invert(); this.eclat = Math.max(0, this.eclat - dt * 2.4); if (G.stats.esq !== this.vu) { if (G.stats.esq > this.vu) this.eclat = 1; this.vu = G.stats.esq; }
    const b = p.body, por = W < H, cx = W / 2, f = Math.max(st.touch ? 12.5 : 11, 13 * s), big = Math.max(st.touch ? 19 : 17, 23 * s), now = G.e.time, T = G.tgt, L = { b, p, por, cx, f, big, now, T, st, dt, hd: p.vol.hd };
    this.vol(L); this.cibles(L); this.ailiers(L); this.tir(L); this.geste(L); this.missiles(L); this.radar(L); this.score(L); this.textes(L); k.flush();
  }

  // ---------- vol : reticule, horizon, vitesse, altitude ----------
  vol({ b, p, por, cx, f, big, st, T }) {
    const W = this.W, H = this.H, s = this.s, G = this.g, V = p.vol; if (!p.alive) return; const fig = !!V.fig, o = this.dir(fig ? v.copy(b.vel).normalize() : b.fwd, {}), r = Math.max(12, 15 * s);
    if (!por) for (let k = -60; k <= 60; k += 10) { const e = k * DEG; if (Math.abs(e - V.ga) > 0.33) continue; const q = h => { v.set(Math.sin(h) * Math.cos(e), Math.sin(e), -Math.cos(h) * Math.cos(e)); return this.dir(v, {}); }, i = k ? 0.075 : 0.10, u = k ? 0.12 : 0.21; for (const g of [-1, 1]) { const A = q(V.hd + g * i), B = q(V.hd + g * u); if (!A.f || !B.f) continue; this.k.seg(A.x, A.y, B.x, B.y, 1.2, ICE, 0.38, k < 0 ? 6 * s : 0, 5 * s); if (k && g > 0) this.t(String(Math.abs(k)), B.x + 5, B.y + 4, f * 0.8, 'left', ICE, 0, 0.42); } } // echelle de pente, discrete
    if (o.f) { const C = G.onPip && T ? RED : ICE, a = fig ? 0.4 : 1; this.k.ring(o.x, o.y, r, 2, C, a); this.k.disc(o.x, o.y, 1.9, C, a); for (const e of [-1, 1]) this.k.seg(o.x + e * r, o.y, o.x + e * (r + 7), o.y, 2, C, a); this.ax = o.x; this.ay = o.y; }
    if (st.aim) { const a = this.dir(G.aim, {}); if (a.f) { this.k.ring(a.x, a.y, 17 * s, 2, LICH); this.k.disc(a.x, a.y, 2, LICH); } }
    const y = H * (por ? 0.415 : st.touch ? 0.465 : 0.50), ox = por ? cx - 16 : Math.min(W * 0.215, 300 * s), x0 = por ? 16 + st.left : cx - ox, x1 = por ? W - 16 - st.right : cx + ox, A0 = por ? 'left' : 'right', A1 = por ? 'right' : 'left', n = Math.max(15, big * 0.9), low = p.agl < 60, pc = b.ab > 0.5, fr = b.brake > 0.5;
    this.t(milliers(b.v * 3.6), x0, y, n, A0, pc ? LICH : ICE, 1); this.t('km/h', x0, y + f * 1.2, f * 0.86, A0); if ((pc || fr) && (!st.touch || G.ecole)) this.t(pc ? L2('AFTERBURNER', 'POSTCOMBUSTION') : L2('AIRBRAKES', 'AÉROFREINS'), x0, y - n - 2, f * 0.82, A0, pc ? LICH : ICE, 1);
    const protege = G.w.antiCrash && !G.w.haut && p.alive && p.agl < 25 && !G.alerte;
    if (protege) this.t(L2('ASSIST', 'ANTI-CRASH'), x1, y - n - 2, f * 0.82, A1, LICH, 1);
    this.t(milliers(p.agl), x1, y, n, A1, protege ? LICH : p.agl < 25 ? RED : low ? LICH : ICE, 1); this.t(G.state === 'haut' ? 'm' : L2('m above ground', 'm du sol'), x1, y + f * 1.2, f * 0.86, A1, low ? LICH : ICE); if (G.alerte > 0) { const a = this.g.e.time * 7 % 2 < 1.4 ? 1 : 0.35, Y = H * (por ? 0.36 : 0.33); this.t(L2('PULL UP!', 'REMONTE !'), cx, Y, big * 1.15, 'center', RED, 1, a); for (const e of [-1, 1]) for (const i of [0, 1]) this.chev(cx + e * big * 4.2, Y - big * 0.1 - i * big * 0.5, -Math.PI / 2, big * 0.34, RED, 2.6, a); }
    if (!st.touch) { const h = 84 * s, X = por ? x0 + 92 * s : x0 - 128 * s, Y = y - h * 0.55, w0 = 7, g = this.g.in.gaz; this.k.rect(X - 1, Y - 1, w0 + 2, h + 2, NOIR, 0.45); this.k.rect(X, Y + h * (1 - g), w0, h * g, g > 0.88 ? LICH : ICE, 0.95); this.k.rect(X - 4, Y + h * 0.12, w0 + 8, 1.5, LICH); this.k.rect(X - 4, Y + h * 0.90, w0 + 8, 1.5, ICE, 0.7); this.t(L2('THROTTLE', 'GAZ'), X + w0 / 2, Y + h + f * 1.1, f * 0.8, 'center', ICE, 0, 0.8); this.munitions({ p, f, st }); }
  }
  munitions({ p, f, st }) { const G = this.g; if (G.mode !== 'combat') return; const s = this.s, x = this.W - 26, y0 = this.H - 30 - st.bot - f * 1.6, n = (k, on, lab, yy) => { this.t(lab, x, yy, f, 'right', on ? ICE : RED); for (let i = 0; i < k; i++) { const X = x - this.k.width(lab, f) - 14 - i * 10 * s; this.k.rect(X - 5 * s, yy - f * 0.82, 5 * s, f * 0.95, i < on ? (lab === 'MISSILES' && G.lock >= 1 ? RED : LICH) : ICE, i < on ? 1 : 0.22); } }; n(6, p.miss, 'MISSILES', y0); n(3, p.fl, L2('FLARES', 'LEURRES'), y0 + f * 1.6); }

  // ---------- ennemis : cadre a l'ecran, fleche hors champ ----------
  cibles({ p, cx, f, now, T, b }) {
    const G = this.g, W = this.W, H = this.H, s = this.s, o = {}, cy = H / 2, hors = []; let dos = 0;
    const air = G.w.hostiles.length > 0; for (const q of G.w.cibles) {
      const d = q.pos.distanceTo(p.pos), sel = q === T; if (d > (q.sol && air ? 6000 : 9000) && !sel) continue; if (d < 900 && q.ai && q.ai.tgt === p && (q.ai.st === 'attaque' || q.ai.st === 'six') && v.copy(q.pos).sub(p.pos).dot(b.vel) < -0.7 * d * b.v) dos = Math.max(dos, 1 - d / 900 + 0.2); this.pr(q.pos, o); const C = sel ? LICH : RED;
      if (o.on) {
        const r = Math.max(clamp(9000 / d, 8, 34) * s, sel ? 11 : 7), k = r * 0.42; if (q.sol) { const t = Math.max(5, r * 0.42), y = o.y - r - (sel ? 7 : -2); this.l([[o.x - t, y - t * 1.35], [o.x + t, y - t * 1.35], [o.x, y]], C, sel ? 2.2 : 1.8, true, sel ? 1 : 0.9); } /* au sol : un triangle qui pointe vers l'engin */ if (!q.sol || sel) for (const [a, e] of QU) this.l([[o.x + a * r, o.y + e * (r - k)], [o.x + a * r, o.y + e * r], [o.x + a * (r - k), o.y + e * r]], C, sel ? 2.2 : 1.5, false, sel ? 1 : 0.85); if (q.ace) this.l([[o.x - r * 0.5, o.y - r - 5], [o.x, o.y - r - 11], [o.x + r * 0.5, o.y - r - 5]], C, 2);
        if (sel) { const r2 = G.lock > 0 ? r * 1.75 : r; this.t(dist(d), o.x, o.y + r2 + f + 4, f, 'center', C); const feu = G.onPip && G.dT < 1500; if (q.hp < (q.hp0 || 100) || q.ace) this.jauge(o.x - 20, o.y + r2 + f + 9, 40, 4, q.hp / (q.hp0 || 100), C); if (q.ace && !(G.lock >= 1)) this.t(L2('Ace', 'As'), o.x, o.y - r2 - 14, f, 'center', C); if (q.sol) this.t(L2(...AUSOL[q.type]), o.x, o.y + r2 + f * 2.25 + 8, f, 'center', C);
          if (G.lock > 0) { const e = G.lock >= 1; this.k.ring(o.x, o.y, r * 1.75, e ? 2.8 : 2, e ? RED : LICH, 1, -Math.PI / 2, e ? 7 : 6.283 * G.lock); if (e && now * 6 % 2 < 1.5 && !feu && p.miss) this.t(L2('MISSILE READY', 'MISSILE PRÊT'), o.x, o.y - r * 1.75 - 9, f * 1.1, 'center', RED, 1); } }
      } else if (!q.sol || sel || !air) hors.push([sel ? -1 : d, Math.atan2(-o.dy * 0.6, Math.abs(o.dx) < 1 ? 1 : o.dx), d, sel]);
    }
    hors.sort((x, y) => x[0] - y[0]); hors.slice(0, 5).forEach(([, a, d, sel]) => { // sur un anneau autour du reticule : de quel cote tourner
      const R = Math.min(W * 0.36, H * 0.33), x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R; if (sel) { const r = Math.max(12, 16 * s), e = 3 * Math.sin(now * 7); for (const m of [0, 1]) this.chev(x + Math.cos(a) * (e - m * r * 0.95), y + Math.sin(a) * (e - m * r * 0.95), a, r, LICH, 3.6, m ? 0.45 : 1); const X = clamp(x, 44, W - 44), up = Math.sin(a) < -0.5; this.t(dist(d), X, y + (up ? -r - 8 : r + f + 8), f * 1.05, 'center', LICH, 1); } else this.chev(x + Math.cos(a) * 12, y + Math.sin(a) * 12, a, Math.max(6, 7 * s), RED, 2.2, 0.85); });
    this.dos = lerp(this.dos || 0, dos, 0.12);
  }
  // ---------- ailiers : nom et etat, sans gener la vue ----------
  ailiers({ p, f }) {
    const G = this.g, o = {}; for (const q of G.w.ailiers) { const d = q.pos.distanceTo(p.pos); if (d > 6000 || q.serre && (d < 60 || p.vol.fig)) continue; this.pr(q.pos, o); if (!o.on) continue; const a = 0.95, y = o.y - clamp(5200 / d, 10, 60) - 4; this.l([[o.x - 5, y - 4], [o.x, y + 1], [o.x + 5, y - 4]], AMI, 1.8, false, a); if (d < 3500) this.t(q.name, o.x, y - 8, f * 0.92, 'center', AMI, 0, a); }
  }
  tir({ b, p, T, f, s = this.s, big }) { // point de tir et confirmation d'impact
    const G = this.g, o = {}; if (G.pip && T && p.alive && !p.vol.fig) { this.pr(G.pip, o); if (o.f) { const C = G.onPip ? RED : LICH, r = Math.max(9, 11 * s); this.k.ring(o.x, o.y, r, 2.2, C); this.k.disc(o.x, o.y, 2, C); const q = this.pr(T.pos, {}); if (q.on) this.l([[o.x, o.y], [q.x, q.y]], C, 1.2, false, 0.45, 3, 5); if (G.onPip && G.dT < 1500 && !p.gun) this.t(L2('FIRE', 'FEU'), o.x, o.y - Math.max(r, 34 * s) - 12, big * 0.9, 'center', RED, 1); } }
    if (G.hitT > 0) { const r = 15 * s, q = 7 * s; this.dir(b.fwd, o); for (const [a, e] of QU) this.k.seg(o.x + a * q, o.y + e * q, o.x + a * r, o.y + e * r, 2.4, WHITE); } void f;
  }
  // ---------- combos : le geste possible maintenant, et le temps qui reste avant que le Cobra bascule en Kulbit ----------
  geste({ p, por, cx, f, now, st }) {
    const G = this.g, I = G.invite(); this.nl = 0; if (!I) return; const q = this.pr(p.pos, {}), R = st.touch ? 44 : 54 * this.s + 6; if (I.f !== undefined && q.f) { this.k.ring(q.x, q.y, R, 2, ICE, 0.4); this.k.ring(q.x, q.y, R, 4.5, LICH, 1, -Math.PI / 2, 6.283 * clamp(I.f, 0.02, 1)); }
    if (I.t && (G.menace.t > 3.4 || p.vol.fig)) { this.nl = I.t.length; I.t.forEach((t, i) => this.t(t, cx, this.H * (por ? 0.437 : st.touch ? 0.405 : 0.42) - (I.t.length - 1 - i) * f * 1.7, f * 1.18, 'center', LICH, 1, 0.8 + 0.2 * Math.sin(now * 9))); }
  }
  // ---------- missile : l'anneau se referme sur l'avion ; dans la bande, une figure ou des leurres le parent ----------
  missiles({ p, por, cx, f, big, now, st }) {
    const G = this.g, H = this.H, W = this.W, s = this.s, o = {}, M = G.menace; let near = 1e9;
    for (const m of G.w.missiles) { if (m.tgt !== p) continue; const d = m.pos.distanceTo(p.pos), C = RED; near = Math.min(near, d); this.pr(m.pos, o); if (o.on) { const r = 9 * s; this.l([[o.x, o.y - r], [o.x + r, o.y], [o.x, o.y + r], [o.x - r, o.y]], C, 2.2, true); this.t(String(Math.round(d / 10) * 10), o.x, o.y + r + f + 2, f, 'center', C); } else { const a = Math.atan2(-o.dy, o.dx), R = Math.min(H * 0.27, W * 0.30), x = cx + Math.cos(a) * R, y = H / 2 + Math.sin(a) * R; for (const e of [0, 9 * s]) this.chev(x + Math.cos(a) * e, y + Math.sin(a) * e, a, 11 * s, RED, 3); } }
    this.missN = near; this.moment = false; const q = this.pr(p.pos, o), X = G.cam.mode === 2 || !q.f ? cx : q.x, Y = G.cam.mode === 2 || !q.f ? H / 2 : q.y, R1 = st.touch ? 44 : 54 * s + 6, k = por ? 50 : 44 * Math.max(1, s), rayon = t => R1 + (t - IDEAL) * k;
    if (this.eclat > 0) { const e = 1 - this.eclat; this.k.ring(X, Y, R1 + 90 * e, 3.5 * (1 - e) + 0.5, LICH, 1 - e); }
    if (near < 1e8 && p.alive) {
      const y = H * (por ? G.ecole ? 0.385 : 0.285 : G.ecole && H < 470 ? 0.37 : 0.24), t = M.t, dans = t < FENETRE.figure; this.moment = dans && !p.vol.fig;
      if (t < 3.4) { const a = smooth(3.4, 2.9, t), r0 = rayon(0.08), r1 = rayon(FENETRE.figure), C = dans ? LICH : RED; this.k.ring(X, Y, (r0 + r1) / 2, r1 - r0, dans ? LICH : ICE, a * (dans ? 0.26 : 0.13)); this.k.ring(X, Y, R1, 1.6, dans ? LICH : ICE, a * 0.9); this.k.ring(X, Y, Math.max(6, rayon(t)), dans ? 4.5 : 3, C, a); }
      const bas = G.in.gaz < COUPE, novice = G.stats.esq < 4 && !G.ecole; if (p.vol.fig) { /* la figure est lancee */ } else if (dans) { this.t(G.cb.arme ? L2('FULL THROTTLE!', 'GAZ À FOND !') : G.guide === 'tranche' ? L2('TURN, THROTTLE DOWN', 'VIRE, GAZ EN BAS') : bas ? L2('PULL!', 'TIRE !') : L2('NOW', 'MAINTENANT'), cx, y, big * 1.2, 'center', LICH, 1); if (novice && !bas && !G.cb.arme) this.t(L2('Flares, or throttle down and pull', 'Leurres, ou gaz en bas et tire'), cx, y + f * 1.7, f, 'center', LICH, 1); }
      else { if (now * 5 % 2 < 1.4) this.t(M.n > 1 ? M.n + ' MISSILES' : 'MISSILE', cx, y, big, 'center', RED, 1); const L = novice ? G.cb.arme ? [L2('Keep turning, wait for “FULL THROTTLE!”', 'Garde le virage, attends « GAZ À FOND ! »')] : bas ? [L2('Wait for “PULL!”', 'Attends « TIRE ! »')] : [L2('Throttle down', 'Coupe les gaz')] : []; L.forEach((q, i) => this.t(q, cx, y + f * (1.6 + 1.4 * i), f, 'center', RED, 1, 0.95)); } // deux facons d'esquiver : au manche, ou en glissade
    } else if (this.dos > 0.12 && p.alive && G.state === 'jeu' && !p.vol.fig && !(G.alerte > 0)) { const a = clamp(this.dos * 2.4, 0, 1); this.t(L2('BEHIND YOU', 'DERRIÈRE TOI'), cx, H * (por ? 0.285 : 0.24), big * 0.85, 'center', RED, 1, a * (now * 4 % 2 < 1.5 ? 1 : 0.4)); if ((G.su.passe || 0) < 5) this.t(L2('Throttle down and pull: he’ll fly past', 'Gaz en bas et tire : il passera devant'), cx, H * (por ? 0.285 : 0.24) + f * 1.6, f, 'center', RED, 1, a); }
  }
  radar({ p, por, st, hd, T, f }) {
    const G = this.g, s = this.s, k0 = this.k, tch = st.touch, r = tch || por ? Math.max(37, 50 * s) : 74 * s, x = (tch || por ? r + 14 + st.left : r + 24), y = tch || por ? r + 14 + st.top : this.H - r - 24 - st.bot, R = 5200, k = r / R, c = Math.cos(hd), q = Math.sin(hd); this.rx = x + r; this.ry = y + r; if (G.state === 'haut') return; k0.radar(x, y, r, hd, (p.pos.x + HALF) / WORLD, (p.pos.z + HALF) / WORLD, 1 / (k * WORLD));
    const loc = (X, Z) => { const dx = (X - p.pos.x) * k, dy = (Z - p.pos.z) * k; return [dx * c + dy * q, -dx * q + dy * c]; }, pt = (P, col, z) => { let [dx, dy] = loc(P.x, P.z); const d = Math.hypot(dx, dy); if (d > r - 5) { dx *= (r - 5) / d; dy *= (r - 5) / d; } k0.disc(x + dx, y + dy, z, col); };
    if (G.mode === 'rase' && G.gates) { const C = G.course, end = G.gates[G.gates.length - 1].s; let a = null; for (let i = 0; i < C.n; i += 4) { if (i / C.n * C.len > end) break; const u = loc(C.p[i].x, C.p[i].z), ok = Math.hypot(u[0], u[1]) < r - 2; if (ok && a) k0.seg(x + a[0], y + a[1], x + u[0], y + u[1], 1.5, LICH, 0.55); a = ok ? u : null; } const g = G.gates[G.gate]; if (g) pt(g.p, LICH, 4); }
    for (const e of G.w.ailiers) pt(e.pos, AMI, 3); for (const e of G.w.hostiles) if (e !== T) pt(e.pos, RED, e.ace ? 4 : 3); const carre = (P, col) => { const [dx, dy] = loc(P.x, P.z); if (Math.hypot(dx, dy) < r - 4) k0.rect(x + dx - 2.4, y + dy - 2.4, 4.8, 4.8, col); }; for (const e of G.w.sol) if (e !== T) carre(e.pos, RED); if (T && T.alive) pt(T.pos, LICH, 4); for (const m of G.w.missiles) pt(m.pos, m.tgt === p ? RED : WHITE, 1.8); k0.ring(x, y, r, 1.3, ICE, 0.55); this.l([[x, y - 6 * s], [x + 4.2 * s, y + 5 * s], [x, y + 2.4 * s], [x - 4.2 * s, y + 5 * s]], ICE, 1.4, true); void f;
  }
  score({ p, por, st, f, big, cx }) {
    const G = this.g, haut = st.touch || por, x = haut ? this.rx + 12 : 26, y = (haut ? 22 : 40) + st.top; let yy = y + big * 0.3 + f * 1.5; if (G.state === 'haut') return;
    if (G.mode === 'libre' || G.ecole) yy = y - f;
    else if (G.mode === 'combat') {
      this.t(milliers(G.score), x, y + big * 0.3, big, 'left', ICE, 1); if (G.wave) { const vg = L2('Wave ', 'Vague ') + G.wave; this.t(vg, x, yy, f); const n = Math.min(22, G.w.hostiles.length + Math.max(0, G.reste)), x2 = x + this.k.width(vg, f) + 9; for (let i = 0; i < n; i++) this.k.rect(x2 + i * 5.4, yy - f * 0.72, 3, f * 0.78, RED, i < G.w.hostiles.length ? 1 : 0.4); const x3 = x2 + n * 5.4 + (n ? 5 : 0), s0 = f * 0.5; for (let i = 0; i < G.w.sol.length; i++) this.k.rect(x3 + i * (s0 + 3), yy - f * 0.58, s0, s0, RED); /* carres : ceux d'en bas */ } // ce qu'il reste a abattre
      if (G.style > 0.05) { yy += f * 1.5; const m = '×' + G.mult; this.t(m, x, yy, f * 1.15, 'left', LICH, 1); this.jauge(x + this.k.width(m, f * 1.15) + 7, yy - f * 0.48, 58, 4, G.style % 1 || (G.style >= 7.9 ? 1 : 0), LICH); }
      if (G.w.ailiers.length || G.perdus.length) { const X = haut ? 14 + st.left : 26, Y = haut ? this.ry + f * 1.5 : yy + f * 2, L = [...G.w.ailiers.map(q => [q.name, q.hp / 100]), ...G.perdus.map(n => [n, 0])].sort((a, b) => a[0] < b[0] ? 1 : -1); L.forEach(([n, h], i) => { const e = Y + i * f * 1.45; this.t(n, X, e, f * 0.9, 'left', h ? AMI : ICE, 0, h ? 1 : 0.4); this.jauge(X + this.k.width('Bravo', f * 0.9) + 7, e - f * 0.42, 24, 3, h, AMI); }); }
    } else { const t = G.time, m = Math.floor(t / 60), s = virgule((t % 60).toFixed(1).padStart(4, '0')); this.t(m + ':' + s, x, y + big * 0.3, big, 'left', ICE, 1); this.t(L2('Gate ', 'Porte ') + Math.min(G.gate + 1, G.gates.length) + L2(' of ', ' sur ') + G.gates.length, x, yy, f); if (G.det > 0.03) { const w0 = 96 * this.s; yy += f * 0.7; this.jauge(x, yy, w0, 5, G.det, RED); this.t('Radar', x + w0 + 8, yy + 7, f * 0.9, 'left', RED); yy += f * 0.6; } }
    if (p.hp < 100 && p.alive) { const C = p.hp < 35 ? RED : ICE, wd = haut ? Math.min(170, this.W * 0.40) : 150 * this.s, X = haut ? cx - wd / 2 : cx - wd / 2, Y = haut && por ? this.H * 0.80 : this.H - 18 - st.bot; if (haut && por) { this.jauge(x, yy += f * 0.85, 92, 5, p.hp / 100, C); this.t(L2('Hull', 'État'), x + 99, yy + 6, f * 0.86, 'left', C); } else { this.jauge(X, Y, wd, 5, p.hp / 100, C); this.t(L2('Hull', 'État'), X - 8, Y + 6, f * 0.86, 'right', C); } }
  }
  textes({ por, cx, f, big, st, dt }) {
    const G = this.g, H = this.H, W = this.W; G.pops.forEach((q, i) => { const a = clamp((2.2 - q.a) * 2.2, 0, 1) * smooth(0, 0.12, q.a), z = f * (1.15 + 0.35 * smooth(0.22, 0, q.a)); this.t(q.t + (q.pts ? '  +' + milliers(q.pts) : ''), cx, H * (por ? 0.386 : st.touch ? 0.845 : 0.76) - (G.pops.length - 1 - i + (por && this.nl > 1 ? 1.1 : 0)) * f * 1.55, z, 'center', q.pts ? LICH : ICE, 1, a); });
    const B = G.titre; if (B && !G.ecole) { B.a += dt; const a = smooth(0, 0.18, B.a) * smooth(2.7, 2.2, B.a); if (B.a > 2.7) G.titre = null; else { const y = H * (por ? 0.335 : 0.36), z = big * (por ? 1.5 : 1.75), n = this.k.width(B.t, z) / 2 * smooth(0, 0.4, B.a); this.t(B.t, cx, y, z, 'center', B.c ? LICH : ICE, 1, a); this.k.seg(cx - n, y + 9, cx + n, y + 9, 2, B.c ? LICH : RED, a); if (B.s) this.t(B.s, cx, y + 13 + f * 1.2, f * 1.1, 'center', ICE, 0, a); } }
    if (!G.ecole) { let n = 0; G.msg.forEach(m => { const a = clamp((m.d - m.a) * 2, 0, 1) * smooth(0, 0.2, m.a), haut = G.state === 'haut', z = f * 1.06, y0 = haut ? por ? H * 0.305 : H < 460 ? H * 0.235 : 122 : por ? this.ry + f * 1.35 : H * (H < 460 ? 0.085 : 0.10), x0 = haut ? cx : por ? 14 + st.left + f * 6.7 : W * 0.655; /* au-dessus des nuages, la consigne occupe le haut ; debout, le texte se range a cote des ailiers ; en paysage, a droite du nom des figures */ n += this.wrap(m.t, x0, y0 + n * z * 1.35, haut ? W * (por ? 0.88 : 0.46) : por ? W - x0 - 12 - st.right : Math.min(W * 0.38, 560), z, ICE, 0, a, m.qui, por && !haut) + 0.15; }); }
    if ((G.state === 'intro' || G.state === 'haut') && !st.touch && st.help && !G.ecole) { const a = smooth(0, 0.5, G.introT - (G.state === 'haut' ? 1.6 : 0)); let n = 0; for (const q of st.help) n += this.wrap(q, cx, H * 0.80 + n * f * 1.5, Math.min(W * 0.86, 900), f, ICE, 0, a) + 0.2; }
  }
}
