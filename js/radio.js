// La radio : tu es Alpha, Bravo et Tango volent a tes cotes, Echo est au controle. Ce fichier decide qui parle et quand, et fabrique le gresillement.
// Une seule voix a la fois. Une alerte coupe la parole ; une information attend son tour ; une remarque se perd si la radio est occupee.
// La radio observe la partie sans jamais la modifier : elle a son propre hasard, et le combat se deroule de la meme facon avec ou sans elle.
import { clamp, smooth } from './core.js';
import { wrap } from './vol.js';
import { ARCHES } from './world.js';
import { VOIX } from './voix.js';

const N = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'], NOM = { E: 'Echo', B: 'Bravo', T: 'Tango' };
const HEURE = ['Twelve o’clock', 'One o’clock', 'Two o’clock', 'Three o’clock', 'Four o’clock', 'Five o’clock', 'Behind you', 'Seven o’clock', 'Eight o’clock', 'Nine o’clock', 'Ten o’clock', 'Eleven o’clock'];
const TEXTE = {
  depart: 'The island is right below you, Alpha.', as: 'There’s an ace with them. Watch your back.', as2: 'There are aces with them. Watch your back.', clair: 'Sector clear!', juste: 'We barely made it.', groupe: 'Let’s regroup.', tarde: 'They won’t be long.',
  sol: 'Pull up! Pull up!', mort: 'Alpha? Come in, Alpha…', dos: 'On your back!', freine: 'Brake! Let him pass!', mis_g: 'Missile! On your left!', mis_d: 'Missile! On your right!', mis_ar: 'Missile! Behind you!', mis_av: 'Missile! Dead ahead!', fume: 'You’re trailing smoke, Alpha!',
  gauche: 'I’ve got the left one!', droite: 'I’ve got the right one!', couvre1: 'I’ve got your back!', couvre2: 'He’s mine!', couvre3: 'I’m on him!', abat: 'Splash one!', aide: 'Can’t shake him! Need help!', merci: 'Thanks, Alpha! I owe you one!', perdu: 'I’m hit! Ejecting!', retour: 'I’m back! Got a new jet!',
  devant: 'He’s in front! Take the shot!', bien: 'Nice move!', frole: 'That was close!', trois: 'Hey, save some for us!', bas1: 'Wow, baby!', bas2: 'Look at him go!', bas3: 'That’s insane!',
  chars: 'Tanks on the ground!', lance: 'Missile launchers!', flak: 'Flak! Keep moving!', fuel: 'Hit the fuel truck!', boum: 'What a blast!', char1: 'One tank down!', lance1: 'Launcher down!', solclair: 'The ground is clear!',
  radar: 'Get back down! They see you!', porte: 'You missed a gate!', arche: 'Arch dead ahead. Going under?', lfin: 'You’re ready. Dive!',
};
// pour chaque phrase : sa priorite (4 : le sol, 3 : une menace, 2 : une information, 1 : une remarque), les secondes qu'elle peut attendre, et son repos avant d'etre redite
const REGLE = {
  mort: [5, 4, 0], sol: [4, 0.3, 5], mis: [3, 0.7, 9], dos: [3, 0.9, 9], freine: [3, 0.7, 14], devant: [3, 0.8, 8], radar: [3, 1.2, 8],
  vague: [2, 6, 0], plus: [2, 2.5, 16], as: [2, 9, 0], perdu: [2, 4, 0], retour: [2, 5, 0], aide: [2, 1.2, 26], merci: [2, 4, 8], fume: [2, 3, 25], clair: [2, 5, 0], depart: [2, 8, 0], lfin: [2, 8, 0], porte: [2, 1.2, 4], arche: [2, 2, 50],
  colonne: [2, 5, 0], flak: [2, 1.4, 45], fuel: [2, 2, 50], boum: [2, 2, 12], engin: [1, 1.1, 12], solclair: [2, 3, 0],
  bien: [2, 2.6, 12], frole: [2, 1.6, 10], trois: [2, 2.5, 30], cible: [1, 1.2, 15], abat: [1, 0.9, 12], bas: [1, 3, 40], groupe: [1, 3, 0], tarde: [1, 2.5, 0],
};
const SILENCE = 3.6; // une remarque ne vient jamais juste apres une autre phrase
const FORCE = 1.05; // volume de la voix, devant le souffle et les crepitements
const calme = g => g.vide;

export class Radio {
  constructor(game) { this.g = game; this.t = 0; this.data = null; this.pris = {}; this.graine = (Date.now() % 2147483646) + 1; this.raz(); }
  hasard(n) { this.graine = (this.graine * 16807) % 2147483647; return n ? Math.floor(this.graine / 2147483647 * n) : this.graine / 2147483647; }
  // le fichier des voix arrive en fond, sans retarder le jeu
  charger(base) { fetch(base + 'radio.mp3', { priority: 'low' }).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => { this.data = b; }).catch(e => console.warn('radio indisponible :', e)); }
  raz() { this.file = []; this.repos = {}; this.vus = new Map(); this.absents = new Set(); this.fini = -9; this.tues = []; this.dosT = this.tb = 0; this.al = this.fum = this.tard = this.muette = false; this.coupe(); }
  // demande la parole. qui : 'E' pour Echo, un ailier, ou personne en particulier ; d : dans combien de secondes ; si : encore vrai au moment de parler ? ; fais : phrase composee au dernier moment
  dit(cle, o = {}) {
    const r = o.r || cle, [p, attente] = REGLE[r]; if (this.muette || this.t < (this.repos[r] || 0) || this.file.some(m => m.r === r)) return false;
    const de = this.t + (o.d || 0); this.file.push({ ...o, cle, r, p, de, a: de + attente }); return true;
  }
  // a chaque image, au rythme de la vraie horloge : le ralenti du jeu ne ralentit pas les voix
  maj(dt) {
    this.t += dt; const g = this.g; if (g.state === 'menu') { if (!this.m && this.data && this.pret()) this.monte(); return; } /* prepare pendant le menu, pour ne rien faire attendre en vol */ if (g.state === 'jeu') this.observe(dt); { const m = this.cours; if (m && (m.finA && this.pret() ? g.a.c.currentTime >= m.finA : this.t >= m.fin)) this.libere(); } // une fois la voix lancee, c'est l'horloge du son qui compte
    this.file = this.file.filter(m => m.a > this.t); let b = null; for (const m of this.file) if (m.de <= this.t && (!b || m.p > b.p || m.p === b.p && m.de < b.de)) b = m; if (!b) return;
    if (this.cours) { if (b.p < 3 || b.p <= this.cours.p) return; } else if (b.p === 1 && this.t < this.fini + SILENCE) return;
    this.file.splice(this.file.indexOf(b), 1); if (b.si && !b.si()) return; if (b.fais) { const q = b.fais(); if (!q) return; Object.assign(b, q); } if (this.cours) this.tais(); this.parle(b);
  }
  parle(m) {
    const suite = m.suite || [m.cle], P = VOIX[suite[0]]; let q = typeof m.qui === 'string' ? null : m.qui || this.voisin(P); const L = q ? q.name[0] : 'E'; if (!P || !P[L]) return;
    const prises = suite.map(k => { const T = VOIX[k][L], i = this.pris[k + L] = ((this.pris[k + L] ?? this.hasard(T.length)) + 1) % T.length; return T[i]; }), avant = m.p >= 3 ? 0.06 : 0.13, apres = 0.18 + (m.friture || 0), d = avant + prises.reduce((s, x) => s + x[2] + 0.02, 0);
    m.fin = this.t + d + apres; this.cours = m; if (!m.sans) this.repos[m.r] = m.fin + REGLE[m.r][2]; if (!m.sans) this.g.parole(m.texte || TEXTE[m.cle], d + 1.1, NOM[L]); this.dernier = q; this.emet(m, prises, m.g ?? Math.min(m.cle === 'aide' ? 0.45 : 1, this.gresil(q)), avant, apres); // un appel a l'aide doit toujours se comprendre
  }
  // qui prend la parole quand cela pourrait etre l'un ou l'autre : de preference celui qui n'a pas parle en dernier
  voisin(P) { const A = this.g.w.ailiers.filter(p => p.alive && !this.absents.has(p.name) && P && P[p.name[0]]); if (A.length > 1 && A.includes(this.dernier) && this.hasard() < 0.65) return A.find(p => p !== this.dernier); return A.length ? A[this.hasard(A.length)] : null; }
  libere() { if (!this.cours) return; this.cours = null; this.fini = this.t; this.baisser(false); }
  tais() { this.eteint(); this.libere(); } // coupe la phrase en cours
  coupe() { this.tais(); this.file.length = 0; } // coupe tout, et oublie ce qui attendait
  // de 0, liaison propre, a 1, signal perdu : la distance, le relief qui cache l'avion, la coque abimee
  gresil(q) {
    const P = this.g.w.player; if (!P || this.g.ecole) return 0.2; let g = q ? 0.29 + 0.30 * smooth(300, 3600, q.pos.distanceTo(P.pos)) + (q.alive ? 0 : 0.16) : 0.24; if (P.hp < 60) g += 0.22 * (1 - P.hp / 60); if (this.g.state !== 'haut') { let n = 0; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (this.g.g.surf(P.pos.x + Math.sin(a) * 420, P.pos.z + Math.cos(a) * 420) > P.pos.y + 30) n++; } g += 0.30 * smooth(1, 6, n); } return clamp(g, 0.1, 0.68);
  }
  relevement(p) { const P = this.g.w.player; return wrap(Math.atan2(p.x - P.pos.x, -(p.z - P.pos.z)) - P.vol.hd); } // 0 : devant, positif : a droite

  // ---------- ce qui arrive dans la partie ----------
  get close() { return this.g.ecole || this.g.state !== 'jeu' && this.g.state !== 'intro'; }
  entrent(k, vague) { // k ennemis viennent d'entrer : combien, et de quel cote
    const E = this.g.w.hostiles.slice(-k), n = Math.min(k, vague ? 10 : 4), fais = () => { const V = E.filter(e => e.alive); if (!V.length) return null; const c = { x: 0, z: 0 }; for (const e of V) { c.x += e.pos.x / V.length; c.z += e.pos.z / V.length; } const h = (Math.round(this.relevement(c) * 6 / Math.PI) + 12) % 12; return { suite: [(vague ? 'b' : 'p') + n, 'h' + h], texte: `${N[n]} ${vague ? 'bandits' : 'more'}! ${HEURE[h]}!` }; };
    this.dit(vague ? 'vague' : 'plus', { qui: 'E', d: vague ? 0.5 : 0.3, fais }); if (vague && vague.as) this.dit(vague.as > 1 ? 'as2' : 'as', { r: 'as', qui: 'E', d: 1.4 });
  }
  colonne(E) { // des engins arrivent au sol : lesquels, et de quel cote
    this.solDe = this.t;
    const fais = () => { const V = E.filter(e => e.alive); if (!V.length) return null; const h = (Math.round(this.relevement(V[V.length >> 1].pos) * 6 / Math.PI) + 12) % 12, k = V.some(e => e.type === 'sam') ? 'lance' : 'chars'; return { suite: [k, 'h' + h], texte: `${TEXTE[k]} ${HEURE[h]}!` }; }; this.dit('colonne', { qui: 'E', d: 0.3, fais });
  }
  flak(e) { if (!this.close) this.dit('flak', { d: 0.5, si: () => e.alive }); }
  appui(p) { if (!this.close) this.dit('couvre3', { r: 'cible', qui: p, si: () => p.alive }); }
  repoussee(juste) { this.tard = false; this.dit(juste ? 'juste' : 'clair', { r: 'clair', qui: 'E', d: 1.5 }); if (this.hasard() < 0.7) this.dit('groupe', { d: 4.6, si: () => calme(this.g) }); }
  retour(p) { this.absents.clear(); this.dit('retour', { qui: p }); } // d'ici la, il ne dit rien : il n'est pas encore revenu
  missile(p) { if (this.close || !p.pos) return; const a = this.relevement(p.pos), b = Math.abs(a); this.dit(b < 0.6 ? 'mis_av' : b > 2.4 ? 'mis_ar' : a > 0 ? 'mis_d' : 'mis_g', { r: 'mis', d: 0.25, si: () => !!this.g.menace.m }); }
  talon() { if (this.close) return; if (this.dit('dos', { d: 0.3, si: () => !!this.g.w.talon })) this.dosT = 2.9; }
  devant() { if (!this.close) this.dit('devant', { d: 0.1 }); }
  frole() { if (!this.close) this.dit('frole', { d: 0.7 }); }
  bien() { if (!this.close) this.dit('bien', { d: 1.0, si: () => this.g.w.player.alive }); }
  tue(q, by) { // q tombe, abattu par by
    const P = this.g.w.player; if (q === P) { this.coupe(); this.dit('mort', { qui: 'E', d: 1.1, g: 0.68, friture: 2.8 }); this.muette = true; return; } if (this.close) return;
    if (q.sol) { const w = this.g.w, moi = by === P; if (!moi && !(by && by.team === 0 && by.alive)) return; if (!w.sol.length && w.hostiles.length) this.dit('solclair', { qui: 'E', d: 1.5 }); if (q.type === 'citerne') this.dit('boum', { d: 0.8 }); else this.dit(q.type === 'flak' ? 'char1' : 'lance1', { r: 'engin', qui: moi ? undefined : by, d: 0.6 }); return; }
    if (q.team === 0) { this.absents.add(q.name); this.dit('perdu', { qui: q, d: 0.1 }); return; } if (by && by.team === 0 && by !== P) { this.dit('abat', { qui: by, d: 0.25, si: () => by.alive }); return; } if (by !== P) return;
    for (const [p, m] of this.vus) if (m.sos === q && p.alive) { m.sos = null; this.dit('merci', { qui: p, d: 0.9, si: () => p.alive }); return; }
    this.tues = this.tues.filter(t => this.t - t < 15); this.tues.push(this.t); if (this.tues.length > 2) { this.tues = []; this.dit('trois', { d: 1.0 }); }
  }
  radar() { this.dit('radar', { qui: 'E' }); }
  porte() { this.dit('porte', { qui: 'E', d: 0.2 }); }
  // la lecon : Echo dit la consigne, la carte la montre. Pas de texte en plus.
  lecon(cle) { this.file.length = 0; this.tais(); this.parle({ cle, r: 'lecon', p: 2, qui: 'E', sans: true }); }

  // ---------- ce que l'on voit sans qu'on nous le dise ----------
  observe(dt) {
    const g = this.g, w = g.w, P = w.player; if (!P || !P.alive || g.ecole) return;
    if (g.alerte > 0) { if (!this.al) this.dit('sol', { qui: 'E' }); this.al = true; } else this.al = false;
    if (P.hp < 35 && !this.fum) { this.fum = true; this.dit('fume', { d: 0.6 }); } else if (P.hp > 55) this.fum = false;
    if (this.dosT > 0 && (this.dosT -= dt) <= 0 && w.talon && w.talon.ai.six > 0 && !P.vol.fig) this.dit('freine'); // il est toujours la
    this.tb = g.bas && !w.talon && !g.menace.m ? this.tb + dt : Math.max(0, this.tb - 2 * dt); if (this.tb > 5) { this.tb = 0; this.dit('bas' + (1 + this.hasard(3)), { r: 'bas' }); }
    if (w.sol.length > 2 && this.t > (this.solDe || 0) + 7 && g.tgt && g.tgt.sol && g.tgt.type !== 'citerne') { const c = w.sol.find(e => e.type === 'citerne'); if (c && c.pos.distanceTo(P.pos) < 3400 && Math.abs(this.relevement(c.pos)) < 0.7 && w.sol.some(e => e !== c && e.pos.distanceTo(c.pos) < 70)) this.dit('fuel', { si: () => c.alive }); } // la citerne emporte ses voisins : un ailier le fait remarquer
    if (g.mode === 'libre') for (const a of ARCHES) { const d = Math.hypot(a.x - P.pos.x, a.z - P.pos.z); if (d > 900 && d < 2600 && P.agl < 520 && Math.abs(this.relevement(a)) < 0.16) this.dit('arche', { qui: 'E' }); }
    if (g.mode === 'combat') { if (!calme(g)) this.tard = false; else if (!this.tard && (g.wave ? g.calme > 8.5 : g.waveT < 3.2)) { this.tard = true; if (!g.wave || this.hasard() < 0.7) this.dit('tarde', { qui: g.wave && this.hasard() < 0.5 ? undefined : 'E', si: () => calme(g) }); } this.ailiers(dt, w, P); }
  }
  ailiers(dt, w, P) {
    for (const p of w.ailiers) {
      if (!p.alive) continue; const a = p.ai, T = a.st === 'attaque' && a.tgt && a.tgt.alive ? a.tgt : null; let m = this.vus.get(p); if (!m) this.vus.set(p, m = { T: null, peur: 0, sos: null, sosT: 0 });
      if (T && T !== m.T) { // nouvelle cible : il l'annonce, et si elle te poursuivait, il te couvre
        const dP = T.pos.distanceTo(P.pos), r = Math.abs(this.relevement(T.pos)), couvre = T.ai.tgt === P && dP < 1700 && r > 1.7; if (couvre || w.hostiles.length > 1) this.dit('cible', { qui: p, d: 0.2, fais: () => { if (!p.alive || !T.alive) return null; const b = this.relevement(T.pos), k = couvre ? 'couvre' + (1 + this.hasard(3)) : Math.abs(b) < 0.14 || Math.abs(b) > 2.6 ? 'couvre3' : b > 0 ? 'droite' : 'gauche'; return { cle: k, suite: [k] }; } });
      } m.T = T;
      let q = null; for (const e of w.hostiles) if (e.ai.tgt === p) { const dx = p.pos.x - e.pos.x, dy = p.pos.y - e.pos.y, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dy, dz); if (d < 950 && dx * e.body.fwd.x + dy * e.body.fwd.y + dz * e.body.fwd.z > 0.86 * d && dx * p.body.vel.x + dy * p.body.vel.y + dz * p.body.vel.z > 0.3 * d * p.body.v) { q = e; break; } }
      m.peur = q ? m.peur + dt : Math.max(0, m.peur - 0.4 * dt); if (m.sosT > 0 && (m.sosT -= dt) <= 0) m.sos = null; if (q && m.peur > 1.8) { m.peur = 0; if (this.dit('aide', { qui: p, si: () => p.alive && q.alive })) { m.sos = q; m.sosT = 20; } }
    }
  }

  // ---------- le son ----------
  baisser(on) { const a = this.g.a; if (a && a.parle) a.parle(on); }
  pret() { const a = this.g.a; return !!a && !!a.c && a.c.state === 'running' && !!a.rad && typeof a.rad === 'object'; }
  // la matiere du gresillement, fabriquee une fois : souffle, crepitements, signal qui respire, micro-coupures, clic du micro
  monte() {
    const c = this.g.a.c, sortie = this.g.a.rad, S = c.sampleRate, tampon = (s, f) => { const b = c.createBuffer(1, Math.ceil(s * S), S); f(b.getChannelData(0)); return b; }, h = () => this.hasard(), filtre = (type, f) => { const q = c.createBiquadFilter(); q.type = type; q.frequency.value = f; q.Q.value = 0.707; return q; };
    const crepe = taux => tampon(3.2, d => { for (let i = 0; i < taux * 3.2; i++) { const p = Math.floor(h() * (d.length - S * 0.03)), a = Math.min(4, Math.pow(1 - h() * 0.999, -1 / 1.6) - 0.75) * (h() < 0.5 ? -1 : 1), f = 6.2832 * (900 + 2500 * h()) / S, u = (0.0006 + 0.0029 * h()) * S; for (let k = 0; k < u * 7; k++) d[p + k] += a * Math.exp(-k / u) * Math.cos(f * k); } });
    this.m = {
      bruit: tampon(2.7, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }), peu: crepe(12), bcp: crepe(30),
      flot: tampon(3.7, d => { const L = Math.floor(S / 9); let a = 0, b = 0; for (let i = 0; i < d.length; i++) { const u = i % L; if (!u) { a = b; b = Math.tanh((h() + h() + h() - 1.5) * 2.2); } const k = u / L; d[i] = -1 - (a + (b - a) * k * k * (3 - 2 * k)); } }),
      trou: tampon(4.3, d => { for (let n = 0; n < 6; n++) { const p = Math.floor(h() * (d.length - S * 0.1)), L = Math.floor((0.012 + 0.03 * h()) * S), r = Math.floor(0.002 * S); for (let i = 0; i < L; i++) d[p + i] = -Math.min(1, i / r, (L - i) / r); } }),
      clic: tampon(0.014, d => { for (let i = 0; i < d.length; i++) d[i] = Math.exp(-i / (0.0016 * S)) * Math.sin(6.2832 * 1450 * i / S); }),
    };
    this.kB = 1 / (0.577 * Math.sqrt(3550 / (S / 2))); this.ent = filtre('highpass', 210); const b = filtre('lowpass', 6400), n = c.createWaveShaper(), C = new Float32Array(1025); for (let i = 0; i < 1025; i++) C[i] = 0.8 * Math.tanh(1.25 * (i / 512 - 1)); n.curve = C; this.ent.connect(b); b.connect(n); n.connect(sortie); // un petit haut-parleur : les craquements ne depassent jamais
  }
  // une phrase : la voix, deja comprimee et etroite dans le fichier, puis tout ce qui depend de la situation. g : force du gresillement
  async emet(m, prises, g, avant, apres) {
    if (!this.data || !this.pret()) return; const c = this.g.a.c; if (!this.m) this.monte();
    let B; try { B = await Promise.all(prises.map(k => c.decodeAudioData(this.data.slice(k[0], k[0] + k[1])))); } catch (e) { console.warn('radio : phrase illisible', m.cle, e); return; } if (this.cours !== m) return;
    const t0 = c.currentTime + 0.01, M = this.m, mg = c.createGain(), vifs = []; mg.connect(this.ent); const src = (b, boucle) => { const s = c.createBufferSource(); s.buffer = b; s.loop = !!boucle; vifs.push(s); return s; }, gain = (v, vers) => { const q = c.createGain(); q.gain.value = v; q.connect(vers); return q; };
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5600 - 900 * g; lp.connect(mg); const vg = gain(FORCE, lp); let t = t0 + avant; B.forEach((b, i) => { const s = src(b); s.connect(vg); s.start(t, 0.022); t += prises[i][2] + 0.02; }); // l'encodage ajoute un court silence au debut de chaque prise
    const fin = m.finA = t + apres, seul = apres > 0.5, boucle = (b, dest) => { const s = src(b, true); s.connect(dest); s.start(t0, this.hasard() * b.duration); s.stop(fin + 0.02); return s; };
    boucle(M.flot, gain(FORCE * 0.20 * g, vg.gain)); boucle(M.trou, gain(FORCE * 0.85 * Math.min(1, g / 0.4), vg.gain)); // agissent sur le volume de la voix
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 650; const hl = c.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = 4200; hp.connect(hl); const v = (0.030 + 0.075 * g) * this.kB, sg = gain(0, mg), G = sg.gain; hl.connect(sg); boucle(M.bruit, hp);
    G.setValueAtTime(0, t0); G.linearRampToValueAtTime(v * 4.2, t0 + 0.004); G.linearRampToValueAtTime(v, t0 + 0.075); const kc = 0.11 + 0.09 * g, cg = gain(kc, mg); boucle(g > 0.45 ? M.bcp : M.peu, cg);
    if (seul) { G.setValueAtTime(v, t); G.linearRampToValueAtTime(v * 1.7, t + 0.25); G.linearRampToValueAtTime(v * 1.4, fin - 1.4); G.linearRampToValueAtTime(0, fin); cg.gain.setValueAtTime(kc, fin - 1.4); cg.gain.linearRampToValueAtTime(0, fin); } // plus personne : le souffle reste, puis s'eteint
    else { G.setValueAtTime(v, fin - 0.13); G.linearRampToValueAtTime(v * 5, fin - 0.012); G.linearRampToValueAtTime(0, fin); }
    for (const [p, k] of seul ? [[t0, 0.5]] : [[t0, 0.5], [fin - 0.13, 0.42], [fin - 0.012, 0.32]]) { const s = src(M.clic); s.connect(gain(k, mg)); s.start(p); }
    this.vif = { mg, vifs }; setTimeout(() => mg.disconnect(), (fin - t0) * 1000 + 400); this.baisser(true);
  }
  eteint() { const V = this.vif; this.vif = null; if (!V) return; const c = this.g.a.c, t = c.currentTime; V.mg.gain.setTargetAtTime(0, t, 0.008); for (const s of V.vifs) try { s.stop(t + 0.05); } catch (e) { /* deja finie */ } }
}
