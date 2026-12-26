// Ceux que l'on ne pilote pas : les ennemis se repartissent les cibles, les ailiers volent en patrouille serree et partent aider le joueur.
import { THREE, clamp, smooth, lerp, rand } from './core.js';
import { wrap, manette, taux } from './vol.js';
import { G0 } from './flight.js';
const V3 = THREE.Vector3, v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), F = new V3(), R = new V3(), H = new V3(), T0 = new V3(), O = { t: 0, c: 0 };
const FIG = [['cobra', 0.7], ['kulbit', 9], ['tranche', 1.1], ['tonneau', 0]]; // figure, et secondes pendant lesquelles un pilote automatique la tient

// Une poursuite se joue en trois temps, comme au cinema : il se colle dans ton sillage (six), tu freines d'un coup et il te double (depasse), il est a toi (proie).
const SCENE = { six: 1, depasse: 1, proie: 1 };
export const cerveau = skill => ({ st: 'patrouille', t: rand(1), e: 0, n: Math.floor(rand(3)), skill, aim: new V3(0, 0, -1), jx: 0, jy: 0, bT: 0, mT: rand(12, 5), tgt: null, way: new V3(), g: rand(0.2), colle: 0 });

// commandes qui amenent la route (ou le nez, si fin) vers une direction du monde
export function vise(V, b, dir, fin, o = O) {
  fin = fin && !V.fig; const cap = fin ? Math.atan2(b.fwd.x, -b.fwd.z) : V.hd, np = fin ? Math.asin(clamp(b.fwd.y, -1, 1)) : V.ga; let he = wrap(Math.atan2(dir.x, -dir.z) - cap); if (Math.abs(he) > 2.3) he = Math.abs(he) * (V.cote || 1); else V.cote = he < 0 ? -1 : 1;
  o.t = clamp(he * 2.6 / (taux(b.v) * V.perf), -1, 1); o.c = clamp(V.ga + (Math.asin(clamp(dir.y, -1, 1)) - np) * (fin ? 1.7 : 1), -1.0, 1.05); o.he = he; return o;
}
const va = (p, dir, fin) => { vise(p.vol, p.body, dir, fin); p.vol.turn = O.t; p.vol.climb = O.c; };

// qui s'occupe de qui : seuls quelques ennemis visent le joueur en meme temps, les autres tournent autour ou prennent les ailiers
export function repartir(w) {
  const P = w.player, E = w.hostiles, A = w.ailiers.filter(p => p.alive && p.ai.st !== 'forme'); if (!P || !P.alive) { for (const e of E) e.ai.tgt = null; return; } for (const e of E) e.dP = e.pos.distanceTo(P.pos); E.sort((x, y) => (x.dP - (x.ai.tgt === P ? 700 : 0)) - (y.dP - (y.ai.tgt === P ? 700 : 0)));
  let n = 0; w.talon = null; let joue = false; for (const e of E) if (SCENE[e.ai.st]) { e.ai.tgt = P; n++; joue = true; if (e.ai.st === 'six') w.talon = e; }
  // de temps en temps, l'un d'eux vient se coller derriere le joueur : de preference celui qui y est deja presque
  if (w.hunt && !w.cours && !w.haut && (w.sixT = (w.sixT ?? 10) - 0.5) <= 0 && !joue && w.enVol < 1) { let q = null, bs = 3600; for (const e of E) { const a = e.ai; if (a.drone || a.st === 'fuite') continue; v1.copy(e.pos).sub(P.pos); let k = e.dP + (v1.dot(P.body.vel) > 0 ? 900 : 0) + (e.ace ? 500 : 0) + (e === w.cible ? 2000 : 0) + (e.hp < 70 ? 900 : 0); for (const q of A) if (q.ai.tgt === e) k += 700; /* pas celui que l'on est deja en train d'abattre */ if (k < bs) { bs = k; q = e; } } if (q) { colle(q, 17); n++; w.talon = q; w.sixT = rand(21, 13); } }
  const pris = A.map(() => 0); for (const e of E) { const a = e.ai; if (a.drone || SCENE[a.st]) continue; if (n < w.meute) { a.tgt = P; n++; continue; } let b = -1, bd = 4200; for (let i = 0; i < A.length; i++) if (pris[i] < 2) { const d = e.pos.distanceTo(A[i].pos); if (d < bd) { bd = d; b = i; } } if (b >= 0) { pris[b]++; a.tgt = A[b]; } else a.tgt = null; }
}

// un ailier choisit sa cible : d'abord celui qui harcele le joueur, puis le plus proche, et pas celui que le joueur a deja pris
function choisir(w, p) {
  const P = w.player; let best = null, bs = 1e9; for (const e of w.hostiles) { const dp = e.pos.distanceTo(P.pos), six = v1.copy(e.pos).sub(P.pos).normalize().dot(P.body.vel) < 0; let s = e.pos.distanceTo(p.pos) * 0.6 + dp * 0.7 + (SCENE[e.ai.st] && !(e.ai.six > 6) ? 2400 : 0) /* celui-la, on le laisse au joueur */ - (e.ai.tgt === P ? (six && dp < 1600 ? 2600 : 600) : 0) + (e === w.cible ? 1300 : 0) - (e === p.ai.tgt ? 500 : 0); for (const q of w.ailiers) if (q !== p && q.alive && q.ai.tgt === e) s += 1500; if (s < bs) { bs = s; best = e; } } return best;
}

// poursuite et tir
function attaque(w, p, T, dt) {
  const a = p.ai, b = p.body, V = p.vol, sk = a.skill, d = p.pos.distanceTo(T.pos), aim = a.aim; w.lead(p, T, v4); aim.copy(d < 1500 ? v4 : v3.copy(T.pos).addScaledVector(T.body.vel, clamp(d / 900, 0, 2.2))).sub(p.pos).normalize(); const f = (1 - sk) * 0.03; aim.x += Math.sin(w.t * 1.7 + p.spin * 9) * f; aim.y += Math.cos(w.t * 1.3 + p.spin * 5) * f * 0.7; aim.normalize(); va(p, aim, d < 1900);
  const front = v1.copy(T.pos).sub(p.pos).dot(b.vel) / (d * b.v); V.lev = manette(front > 0.4 ? clamp(d > 900 ? T.body.v + 70 : T.body.v + (d - 300) * 0.16, 165, 330) : 205);
  const off = Math.acos(clamp(aim.dot(b.fwd), -1, 1)); a.bT -= dt; if (d < 1050 && off < 0.05 + 0.02 * sk && a.bT <= -rand(1.5, 0.7)) a.bT = rand(0.9, 0.35) * (0.6 + sk); p.gun = a.bT > 0 && off < 0.10 && !V.fig;
  if (p.miss > 0 && d < 3400 && d > 650 && off < 0.38 && !V.fig) { // un missile : contre le joueur, chacun son tour (w.salve)
    if (T === w.player ? w.salve <= 0 && w.enVol < w.enVolMax && !(w.talon && w.talon.ai.six > 0) : a.mT <= 0) { a.mT = rand(20, 12) / (0.5 + sk); p.miss--; if (T === w.player) w.salve = w.salveT * rand(1.25, 0.8); w.launch(p, T); } }
  a.colle = off < 0.5 && d < 1200 ? 0 : a.colle + dt; if (a.colle > 7 || d < 210 && front > 0.5) { a.colle = 0; degage(a, 1.7); } // trop longtemps sans solution, ou trop pres : on casse et l'on revient
}
// ---------- la poursuite ----------
export function colle(p, t, ecole) { const a = p.ai; a.p0 = a.p0 ?? p.vol.perf; a.st = 'six'; a.e = t; a.six = 0; a.jx = rand(1) < 0.5 ? -1 : 1; a.vu = false; a.ecole = !!ecole; }
const lache = (p, st, t) => { const a = p.ai, V = p.vol; V.perf = a.p0 ?? V.perf; V.turbo = V.dur = 0; p.gunDir = null; a.st = st; a.e = t; a.jx = (rand(1) < 0.5 ? -1 : 1) * rand(1, 0.7); a.jy = rand(0.5, 0.1); a.colle = 0; };
// la route que le joueur vient de suivre : pour rester derriere lui, il suffit de repasser par la
const NR = 64;
export function sillage(w) { const R = w.route || (w.route = { p: Array.from({ length: NR }, () => new V3()), t: new Float64Array(NR), n: 0 }), i = (R.n - 1) & (NR - 1); if (R.n && w.t - R.t[i] < 0.05) return; const j = R.n++ & (NR - 1); R.p[j].copy(w.player.pos); R.t[j] = w.t; }
function ilYA(w, age, o) { const R = w.route, P = w.player; if (!R || !R.n || age <= 0) return o.copy(P.pos).addScaledVector(P.body.vel, -age); const T = w.t - age; let q = P.pos, tq = w.t; for (let k = 1; k <= Math.min(R.n, NR - 1); k++) { const i = (R.n - k) & (NR - 1); if (R.t[i] <= T) return o.lerpVectors(R.p[i], q, (T - R.t[i]) / Math.max(tq - R.t[i], 1e-4)); q = R.p[i]; tq = R.t[i]; } return o.copy(q); }
// il suit la route du joueur a une centaine de metres et l'arrose. Assez pour faire peur, pas assez pour tuer celui qui reagit.
function talonne(w, p, dt) {
  const a = p.ai, b = p.body, V = p.vol, P = w.player, B = P.body; F.copy(B.vel).normalize(); R.crossVectors(F, H.set(0, 1, 0)).normalize(); v1.copy(P.pos).sub(p.pos); const av = v1.dot(F), d = v1.length(), face = b.vel.dot(F) / b.v, pres = av > 40 && d < 420 && face > 0.8;
  if (av < 0) v2.copy(P.pos).addScaledVector(F, -340).addScaledVector(R, a.jx * 190); else if (pres) ilYA(w, clamp(d / B.v - 0.42, -0.4, 2.8), v2).addScaledVector(R, a.jx * 9 * smooth(300, 160, d)); else v2.copy(P.pos).addScaledVector(F, clamp(d * 0.35, 0, 480)); v2.y += 3; v2.sub(p.pos).normalize(); va(p, v2, false);
  const q = av - 130, vd = B.v + Math.sign(q) * Math.sqrt(64 * Math.abs(q)); /* il revient vite, et freine a temps pour se caler a 130 m */ V.perf = pres ? 1.25 : 1.6; V.lev = av < 0 ? 0.24 : manette(clamp(b.v + 3 * (vd - b.v), 98, 430)); V.turbo = av > 0 ? clamp((vd - 400) / 430, 0, 0.45) : 0;
  a.bT -= dt; if (av > 50 && d < 560 && a.bT < -0.4) a.bT = rand(1.0, 0.5); p.gun = a.bT > 0 && av > 50 && d < 560 && v1.dot(b.vel) > 0.90 * d * b.v;
  if (p.gun) { w.lead(p, P, v4); const t = w.t * 4.1 + p.spin * 5, m = a.ecole ? 9 : 0; v4.addScaledVector(R, (16 + m) * Math.sin(t)); v4.y += (9 + m) * Math.cos(t * 0.77); (p.gunDir || (p.gunDir = new V3())).copy(v4).sub(p.pos).normalize(); } else p.gunDir = null;
  if (pres && av < 270) { if (!a.six) w.emit('talon', p); a.six += dt; } if (a.six > (a.ecole ? 1e9 : 8.5) || a.e <= 0 || d > 4200) { lache(p, 'degage', 2.2); w.sixT = a.six ? Math.max(w.sixT || 0, 7) : Math.min(w.sixT || 0, 3); }
}
// le joueur a freine d'un coup : emporte par son elan, l'ennemi passe a dix metres, du cote de la camera
function double(w, p) {
  const a = p.ai, V = p.vol, P = w.player; V.turbo = 0; p.gunDir = null; F.copy(P.body.vel).normalize(); R.crossVectors(F, H.set(0, 1, 0)).normalize(); const av = v2.copy(p.pos).sub(P.pos).dot(F); v1.copy(P.pos).addScaledVector(F, av < -30 ? 25 : 150 + av).addScaledVector(R, a.jx * ((w.e.cam.aspect < 1.15 ? 9 : 12.5) + 9 * a.rang)); v1.y += (w.e.cam.aspect < 1.15 ? 3 : 1.5) + 4 * a.rang; v1.sub(p.pos).normalize(); va(p, v1, false); V.perf = 1.1; V.lev = manette(Math.max(a.vd || 0, 262));
  if (av > 26 && !a.vu) { a.vu = true; a.st = 'proie'; a.e = a.ecole ? 1e3 : 4.2; a.pt = 0; w.emit('depasse', p); } else if (a.e <= 0) lache(p, 'fuite', 1.4);
}
// il est devant, il le sait : il freine a son tour et balance, sans savoir ou tu es
function proie(w, p, dt) {
  const a = p.ai, b = p.body, V = p.vol, P = w.player, B = P.body; a.pt += dt; F.copy(B.vel).normalize(); R.crossVectors(F, H.set(0, 1, 0)).normalize(); v1.copy(p.pos).sub(P.pos); const av = v1.dot(F), lat = v1.dot(R), k = smooth(0.2, 1.4, a.pt);
  V.perf = 0.85; V.turn = clamp(wrap(P.vol.hd - V.hd) * 1.6 - (lat / 90) * k + 0.42 * k * Math.sin(a.pt * 2.0 + p.spin * 3), -1, 1); V.climb = clamp(P.vol.ga * 0.9 - (v1.y - av * Math.sin(P.vol.ga)) / 260 + 0.09 * k * Math.sin(a.pt * 1.5), -0.8, 0.9); { const e = B.v + (74 - av) * 1.3 - b.v; V.dur = 190; V.lev = manette(clamp(b.v + 4 * e, 98, 430)); V.turbo = e > 8 ? 0.6 : 0; } // il freine sec, lui aussi, et reste a portee de canon
  if (a.e <= 0 || av < -30 || av > 900) lache(p, 'fuite', 1.8);
}
// Le ciel est vide mais il reste des engins au sol : l'ailier prend du champ, revient en pique, tire un missile puis le canon, et degage.
function assaut(w, p) {
  const a = p.ai, b = p.body, V = p.vol; if (!a.cib || !a.cib.alive) { a.cib = null; a.ph = 0; let bs = 1e9; for (const e of w.sol) { let s = e.pos.distanceTo(p.pos) + (e === w.cible ? 1500 : 0); for (const q of w.ailiers) if (q !== p && q.ai.st === 'sol' && q.ai.cib === e) s += 2500; if (s < bs) { bs = s; a.cib = e; } } if (!a.cib) return; }
  const T = a.cib.pos; v1.copy(T).sub(p.pos); const h = Math.hypot(v1.x, v1.z) || 1, d = v1.length(); V.perf = 0.95; V.turbo = 0;
  if (!a.ph) { const face = (v1.x * b.vel.x + v1.z * b.vel.z) / (h * b.v); if (h > 1700 || h > 1250 && face > 0.9) { a.ph = 1; a.tire = false; } v2.set(-v1.x / h, clamp((T.y + 430 - p.pos.y) / 700, -0.3, 0.45), -v1.z / h).normalize(); va(p, v2, false); V.lev = 0.7; return; }
  v2.copy(v1); v2.y += 4; v2.normalize(); va(p, v2, d < 1700); V.lev = manette(235); const off = Math.acos(clamp(v2.dot(b.fwd), -1, 1)); if (!a.tire && a.mT <= 0 && off < 0.16 && d < 2300 && d > 750 && w.terre.voit(a.cib, p.pos)) { a.tire = true; a.mT = rand(27, 19); w.launch(p, a.cib); w.emit('appui', p); }
  p.gun = off < 0.05 && d < 1150; if (d < 640 || h < 500 || p.agl < 90) a.ph = 0;
}
const degage = (a, t) => { a.st = 'degage'; a.e = t; a.jx = (rand(1) < 0.5 ? -1 : 1) * rand(1, 0.5); a.jy = rand(0.6, 0.05); };

// menaces : missile qui arrive, ou quelqu'un derriere. Rend vrai si l'avion se defend.
function defense(w, p) {
  const a = p.ai, b = p.body, sk = a.skill, ami = p.team === 0; for (const m of w.missiles) if (m.tgt === p && !m.dead) { const t = w.tti(m, p); if (t < 1.05 && !m.vu) { m.vu = true; const r = Math.random(); if (ami ? r < 0.72 : p.ace ? r < 0.62 : r < 0.06 + 0.30 * sk) { if ((ami || p.ace) && rand(1) < 0.7 && (f => p.vol.figure(f[0], rand(1) < 0.5 ? -1 : 1, b, f[1]))(FIG[Math.floor(rand(4))])) w.pare(p, 'figure'); else w.flare(p, true); } } if (t < 3) return true; }
  for (const q of w.planes) if (q.alive && q.team !== p.team && !(q.ai && q.ai.tgt !== p)) { v1.copy(p.pos).sub(q.pos); const d = v1.length(); if (d < (q === w.player ? 1300 : 800) && v1.dot(q.body.fwd) > 0.90 * d && v1.dot(b.vel) > 0.25 * d * b.v) return true; } return false;
}

// une reflexion, trente fois par seconde
export function pense(w, p, dt) {
  const a = p.ai, b = p.body, V = p.vol, P = w.player, ami = p.team === 0; p.gun = false; a.t -= dt; a.e -= dt; a.mT -= dt; if (a.tgt && !a.tgt.alive) a.tgt = null; const guerre = P && P.alive && !w.peace && !a.drone;
  if (ami) { const terre = w.sol.length > 0 && !w.hostiles.length && !w.cours && P && P.alive; if (terre && a.st !== 'sol') { if ((a.solT = (a.solT ?? rand(9, 4)) - dt) <= 0) { a.st = 'sol'; a.cib = null; a.near = false; a.casse = 0.9; a.mT = Math.min(a.mT, rand(5, 1)); V.fig = null; V.turbo = 0; } } else if (!terre) { a.solT = undefined; if (a.st === 'sol' && w.hostiles.length) { a.st = 'attaque'; a.t = a.e = 0; } }
    if (a.st === 'sol' && terre) { /* au travail, en bas */ } else if (!w.hostiles.length || w.cours || !P || !P.alive) { if (a.st !== 'forme' && P && P.alive) { a.st = 'forme'; a.near = false; p.vol.fig = null; } } else if (a.st === 'forme') { let d = 1e9; for (const e of w.hostiles) d = Math.min(d, e.pos.distanceTo(P.pos)); if (d < 4300 && (a.att = (a.att === undefined ? rand(1.6, 0.4) : a.att) - dt) <= 0) { a.st = 'attaque'; a.t = 0; a.e = 0; a.att = undefined; a.tgt = choisir(w, p); a.casse = 0.9; V.turbo = 0; V.perf = 0.92; } } if (a.st === 'forme' && P && P.alive) { rejoindre(w, p, dt); return; } }
  if (!guerre) { if (SCENE[a.st]) lache(p, 'patrouille', 0); a.st = 'patrouille'; } else if (a.t <= 0 && a.st !== 'sol') {
    a.t = rand(1.0, 0.45) / (0.6 + a.skill); if (ami) a.tgt = choisir(w, p);
    if (SCENE[a.st] && a.e > 0) { /* la poursuite se joue jusqu'au bout */ } else if ((a.st !== 'fuite' || a.e <= 0) && defense(w, p)) { a.st = 'fuite'; a.jx = (rand(1) < 0.5 ? -1 : 1) * rand(1, 0.75); a.jy = rand(0.5, -0.3); a.e = rand(2.0, 0.9); } else if (a.e <= 0 || a.st === 'patrouille') a.st = a.tgt && a.tgt.pos.distanceTo(p.pos) < 8000 ? 'attaque' : 'patrouille';
  }
  if (a.casse > 0) { a.casse -= dt; V.turn = p.cote; V.climb = 0.35; V.lev = 0.95; } // l'ailier quitte la formation en virant vers l'exterieur
  else if (a.st === 'sol') assaut(w, p);
  else if (a.st === 'attaque' && a.tgt) attaque(w, p, a.tgt, dt);
  else if (a.st === 'fuite') { V.turn = a.jx; V.climb = a.jy; V.lev = 0.62 + 0.25 * a.skill; }
  else if (a.st === 'degage') { V.turn = a.jx * 0.8; V.climb = a.jy; V.lev = 0.8; if (a.e <= 0) a.st = 'attaque'; }
  else if (a.st === 'six') talonne(w, p, dt); else if (a.st === 'depasse') double(w, p); else if (a.st === 'proie') proie(w, p, dt);
  else { V.turn = V.climb = 0; v3.copy(a.way).sub(p.pos); const loin = Math.hypot(v3.x, v3.z); if (guerre && w.hunt && (a.rT = (a.rT || 0) - dt) <= 0) { a.rT = rand(6, 3); const an = rand(6.28), r = rand(2300, 900); a.way.set(P.pos.x + P.body.vel.x * 3 + Math.cos(an) * r, 0, P.pos.z + P.body.vel.z * 3 + Math.sin(an) * r); a.way.y = Math.max(w.g.surf(a.way.x, a.way.z) + 130, P.pos.y + rand(260, -90)); } else if (!a.drone && !(guerre && w.hunt) && (loin < 900 || Math.hypot(p.pos.x, p.pos.z) > 12500)) { const an = rand(6.28), r = rand(7000, 1500); a.way.set(Math.cos(an) * r, 0, Math.sin(an) * r); a.way.y = w.g.surf(a.way.x, a.way.z) + rand(420, 120); }
    va(p, v3.normalize(), false); V.lev = a.drone ? 0.22 : guerre && w.hunt && loin > 2500 ? 0.86 : 0.52; }
  // on s'ecarte des voisins, on reste sous le plafond, et l'on evite le relief
  for (const q of w.planes) if (q !== p && q.alive) { v1.copy(p.pos).sub(q.pos); const d = v1.lengthSq(); if (d < 3600 && d > 1) { V.climb += (v1.y >= 0 ? 0.5 : -0.35) * (1 - d / 3600); V.turn = clamp(V.turn + Math.sign(v1.dot(b.right)) * 0.6 * (1 - d / 3600), -1, 1); } }
  if (p.pos.y > 3300) V.climb = Math.min(V.climb, -0.15); if ((a.g -= dt) <= 0) { a.g = p.agl < 260 ? 0.09 : 0.2; if (p.agl < 1500 && V.veille(b, w.g, w.roc, 3.6)) V.sv = 0.36; }
}

// ---------- patrouille serree ----------
// place de l'ailier : de part et d'autre, un peu en avant pour rester dans l'image ; il s'ecarte pendant une figure ; pres du sol, il se range derriere
function place(w, p, o) {
  const P = w.player, b = P.body, V = P.vol, s = p.cote, por = w.e.cam.aspect < 1.15, k = p.lk = lerp(p.lk ?? 1, (p.devant = P.agl > (p.devant === false ? 150 : 80)) ? 1 : 0, 0.02), /* devant ou derriere, jamais entre les deux : il serait contre la camera */ e = p.ec = lerp(p.ec ?? 1, !V.fig || V.fig.k === 'tonneau' ? 1 : V.fig.k === 'tranche' ? 1.7 : 1.55, 0.05), be = V.bk * 0.5, cb = Math.cos(be), sb = Math.sin(be), x0 = s * lerp(12, por ? 15 : 17.5, k) * e, z0 = lerp(-46, por ? 18 : 15, k), oy = lerp(8, -1.2, k), fz = 0.85 * k * (p.fz = lerp(p.fz || 0, w.fz || 0, 0.07)), cf = Math.cos(fz), sf = Math.sin(fz), ox = x0 * cf + z0 * sf, oz = z0 * cf - x0 * sf; // pendant une figure, la patrouille tourne avec la camera : personne ne passe derriere le chef
  F.set(Math.sin(V.hd) * Math.cos(V.ga), Math.sin(V.ga), -Math.cos(V.hd) * Math.cos(V.ga)); R.set(Math.cos(V.hd), 0, Math.sin(V.hd)); H.crossVectors(R, F); o.copy(b.pos).addScaledVector(F, oz).addScaledVector(R, ox * cb + oy * sb).addScaledVector(H, oy * cb - ox * sb * 0.8); if (P.vol.ox || P.vol.oy) o.y -= P.vol.oy; if (!w.haut) o.y = Math.max(o.y, w.g.surf(o.x, o.z) + 16); return o;
}
// loin : il rattrape au plus vite. Pres : un ressort le cale sur sa place (voir serre), et il copie l'inclinaison du chef.
function rejoindre(w, p, dt) {
  const V = p.vol, b = p.body, P = w.player; place(w, p, T0); const d = T0.distanceTo(b.pos); if (d < 420 && v1.copy(P.body.vel).dot(b.vel) > 0.35 * b.v * P.body.v) { if (!p.serre) { p.serre = true; p.slot = p.sa = p.sv = null; p.vol.fig = null; } p.vol.turbo = 0; } else if (d > 700) p.serre = false;
  if (p.serre) { if (d < 26) p.ai.near = true; return; } v1.copy(T0).addScaledVector(P.body.vel, clamp(d / 480, 0.2, 6)).sub(b.pos).normalize(); V.perf = 1.35; va(p, v1, false); { const face = Math.abs(O.he) < 0.45; V.lev = face ? 1 : 0.5; V.turbo = !face ? 0 : d > 1400 ? 0.55 : d > 800 ? 0.3 : 0.1; } // d'abord faire face, ensuite foncer
    if ((p.ai.g -= dt) <= 0 && !w.haut) { p.ai.g = 0.1; if (V.veille(b, w.g, w.roc, 3.6)) V.sv = 0.3; }
}
// un pas en patrouille serree
export function serre(w, p, dt) {
  const b = p.body, V = p.vol, P = w.player; place(w, p, T0); const s = p.slot || (p.slot = T0.clone()); v2.copy(T0).sub(s).multiplyScalar(1 / dt); if (v2.length() > 700) v2.copy(P.body.vel); s.copy(T0); const A = p.sa || (p.sa = new V3()), W = p.sv || (p.sv = v2.clone()), r = p.rd = lerp(p.rd || 0, P.vol.fig ? 1 : 0, P.vol.fig ? 0.14 : 0.02); /* pendant une figure, il colle au chef */ v4.copy(v2).sub(W).multiplyScalar(1 / dt); W.copy(v2); if (v4.length() > 900 + 900 * r) v4.set(0, 0, 0); A.lerp(v4, 1 - Math.exp(-dt / lerp(0.10, 0.05, r))); /* il anticipe les virages du chef */ T0.x += Math.sin(w.t * 0.9 + p.spin * 7) * 0.45; T0.y += Math.sin(w.t * 1.17 + p.spin * 3) * 0.40; T0.z += Math.cos(w.t * 0.77 + p.spin * 5) * 0.45;
  v1.copy(T0).sub(b.pos); const d = v1.length(); v1.multiplyScalar(lerp(1.7, 10, r)).addScaledVector(v3.copy(v2).sub(b.vel), lerp(2.5, 6, r)).addScaledVector(A, 0.92); { v3.copy(b.pos).sub(P.pos); const e = v3.length(); if (e < 19) v1.addScaledVector(v3, (19 - e) * 14 / Math.max(e, 1)); const c = w.e.cam.position; v4.copy(P.pos).sub(c); const L = v4.lengthSq(); if (L < 4900) { v3.copy(b.pos).sub(c); const u = clamp(v3.dot(v4) / Math.max(L, 1), -0.25, 1); v3.addScaledVector(v4, -u); const q = v3.length(); if (q < 17) v1.addScaledVector(v3, (17 - q) * 24 / Math.max(q, 0.5)); } } /* ni sur le chef, ni entre lui et la camera */ const am = lerp(430, 1300, r), l = v1.length(); if (l > am) v1.multiplyScalar(am / l); b.vel.addScaledVector(v1, dt); let v = b.vel.length(); if (v < 60 || v > 520) { b.vel.setLength(clamp(v, 60, 520)); v = b.vel.length(); } b.pos.addScaledVector(b.vel, dt); if (!w.haut) { const h = w.g.surf(b.pos.x, b.pos.z) + 7; if (b.pos.y < h) { b.pos.y = h; if (b.vel.y < 0) b.vel.y = 0; } }
  // le nez suit la route ; tout pres du chef, il prend la meme assiette que lui
  const k = smooth(150, 30, d), PV = P.vol, hd = Math.atan2(b.vel.x, -b.vel.z), ga = Math.asin(clamp(b.vel.y / v, -1, 1)), lat = v1.x * Math.cos(hd) + v1.z * Math.sin(hd), bT = lerp(clamp(Math.atan2(lat, G0 * 2.2), -1.2, 1.2), PV.bk, k); const e = 1 - Math.exp(-dt / 0.16); V.hr = PV.hr; V.gr = PV.gr; V.hd = hd; V.ga = ga; V.br = clamp((bT - V.bk) * e, -4.6 * dt, 4.6 * dt); V.bk += V.br; V.al += (lerp(0.03, PV.al, k) - V.al) * e; V.lev = PV.lev;
  if (PV.fig && p.cf !== PV.fig) { p.cf = PV.fig; p.co = d < 70; } V.pas(b, wrap(hd + wrap(PV.hd - hd) * k * 0.85), lerp(ga, PV.ga, k * 0.85), p.co ? PV : null, p.cote < 0 ? 0.10 : 0.19); // il refait la figure du chef, juste apres lui
  b.v = v; b.mach = v / (340 - b.pos.y * 0.004); b.g = P.body.g; b.thr = P.body.thr; b.ab += ((d > 120 || P.body.ab > 0.5 ? 1 : 0) - b.ab) * e; b.brake = P.body.brake;
}
