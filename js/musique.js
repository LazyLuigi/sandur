// Bande son : deux morceaux cales sur le meme tempo, temps fort sur temps fort, et joues en parallele. L'un est a 0, l'autre a 100 % ;
// quand le combat commence ou s'arrete, on passe de l'un a l'autre en fondu, a partir d'un temps.
// Chaque fichier est une suite de blocs de 4 mesures encodes separement, de TAILLE octets chacun. On ne decode que celui que l'on entend
// et le suivant : une musique entiere, decodee d'un coup, prendrait trop de memoire a un telephone.
import { clamp } from './core.js';
export const BPM = 86.4; const TEMPS = 60 / BPM, BLOC = 16 * TEMPS, TAILLE = 228310, AVANCE = 0.12, X = 0.012, FONDU = 4 * TEMPS; // chaque bloc deborde de AVANCE seconde de part et d'autre, pour des raccords sans trou
const PISTES = [
  { f: 'calme.mp3', vol: 1, boucle: 2 },
  { f: 'combat.mp3', vol: 0.86, boucle: 0 },
]; // boucle : le bloc auquel on revient une fois arrive au bout (avant lui, une introduction jouee une seule fois)

export class Musique {
  constructor() { this.P = PISTES.map(p => ({ ...p, data: null, g: null, pose: new Map() })); this.k = 0; this.k0 = 0; this.but = 0; this.de = 0; this.t0 = null; this.c = null; }
  // les fichiers arrivent en fond, sans retarder le jeu
  charger(base) { for (const p of this.P) fetch(base + p.f, { priority: 'low' }).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => { p.data = b; this.tic(); }).catch(e => console.warn('musique indisponible :', p.f, e)); }
  brancher(c, sortie) { this.c = c; for (const p of this.P) { p.g = c.createGain(); p.g.gain.value = p === this.P[0] ? p.vol : 0; p.g.connect(sortie); } setInterval(() => this.tic(), 120); } // le minuteur prend le relais si les images s'arretent
  // position dans la musique, en temps depuis le depart
  get temps() { return this.t0 === null ? 0 : Math.max(0, (this.c.currentTime - this.t0) / TEMPS); }
  // 0 : calme, 1 : combat. Le fondu part au prochain temps et dure une mesure.
  vers(k) { if (k === this.but) return; this.k0 = this.k; this.but = k; this.de = !this.c || this.t0 === null ? 0 : this.t0 + Math.ceil(this.temps + 0.05) * TEMPS; }
  tic() {
    const c = this.c; if (!c || c.state !== 'running') return; const t = c.currentTime; if (this.t0 === null) { if (!this.P[0].data) return; this.t0 = t + 0.2; }
    if (this.k !== this.but) { const u = clamp((t - this.de) / FONDU, 0, 1); this.k = u >= 1 ? this.but : this.k0 + (this.but - this.k0) * u; const a = this.k * Math.PI / 2; this.P[0].g.gain.setTargetAtTime(Math.cos(a) * this.P[0].vol, t, 0.03); this.P[1].g.gain.setTargetAtTime(Math.sin(a) * this.P[1].vol, t, 0.03); } // fondu a puissance constante
    const n = Math.max(0, Math.floor((t - this.t0) / BLOC)), reste = this.t0 + (n + 1) * BLOC - t; for (const p of this.P) { if (!p.data) continue; if (!p.pose.has(n)) this.poser(p, n); if (reste < 7 && !p.pose.has(n + 1)) this.poser(p, n + 1); for (const i of p.pose.keys()) if (i < n - 1) p.pose.delete(i); }
  }
  // decode le bloc i et le programme a l'instant exact ou il doit s'entendre
  async poser(p, i) {
    const c = this.c, nb = Math.ceil(p.data.byteLength / TAILLE), j = i < nb ? i : p.boucle + (i - nb) % (nb - p.boucle); p.pose.set(i, true);
    try {
      const b = await c.decodeAudioData(p.data.slice(j * TAILLE, (j + 1) * TAILLE)), T = this.t0 + i * BLOC, fin = T + BLOC, de = Math.max(T - X, c.currentTime + 0.02); if (de > fin - 0.1) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.connect(g); g.connect(p.g);
      g.gain.setValueAtTime(0, de); g.gain.linearRampToValueAtTime(1, de + 2 * X); g.gain.setValueAtTime(1, fin - X); g.gain.linearRampToValueAtTime(0, fin + X); s.start(de, AVANCE + de - T); s.stop(fin + X + 0.02); s.onended = () => { s.disconnect(); g.disconnect(); };
    } catch (e) { console.warn('musique : bloc illisible', p.f, j, e); }
  }
}
