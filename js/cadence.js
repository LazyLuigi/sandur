// Cadence : mesure le vrai temps de travail d'une image et regle la resolution interne pour rester fluide.
// L'intervalle entre deux images ne suffit pas : iOS le bride a 30 par economie d'energie, par chaleur ou dans une page integree, et baisser la nettete n'y change alors rien.
import { clamp } from './core.js';
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const moy = a => { const s = [...a].sort((x, y) => x - y), n = Math.max(1, Math.floor(s.length * 0.94)); let t = 0; for (let i = 0; i < n; i++) t += s[i]; return t / n; }; // sans les accrocs isoles

export class Cadence {
  constructor(gl, o, gpu) { // o : { get, set, max(), floor, slow() } ; gpu : moteur WebGPU
    this.gl = gl; this.gpu = gpu; this.o = o; this.work = []; this.gap = []; this.t = 0; this.k = 0; this.busy = false; this.dead = 0; this.good = 0; this.bad = 0; this.wait = 0; this.ceil = 9; this.fps = 0; this.ms = 0; this.brid = false; this.baisse = null; this.hausse = 0; this.base = 0; this.ch = new MessageChannel(); this.ch.port1.onmessage = () => this.poll();
  }
  reset() { this.work.length = this.gap.length = 0; this.t = 0; }
  // debut d'un vol : la bride a peut-etre ete levee (premier toucher), on repart de la nettete qui tenait 60
  depart() { this.reset(); this.wait = 1; this.baisse = null; this.hausse = 0; if (this.brid) { this.brid = false; if (this.base && this.o.get() > this.base) this.o.set(this.base); } }
  start(raw) { if (raw < 2.5) { this.gap.push(raw * 1000); this.t += raw; } this.t0 = performance.now(); }
  end() { // apres l'envoi des commandes : une image sur huit est suivie jusqu'a la fin du travail graphique
    if (this.busy || this.dead > 5 || ++this.k % 8) return; if (this.gpu) { const t = this.t0; this.busy = true; this.gpu.q.onSubmittedWorkDone().then(() => { this.busy = false; this.work.push(performance.now() - t); }, () => { this.busy = false; this.dead++; }); return; } const gl = this.gl; try { this.s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); } catch (e) { this.dead = 9; return; } if (!this.s) { this.dead = 9; return; } gl.flush(); this.busy = true; this.t1 = this.t0; this.ch.port2.postMessage(0);
  }
  poll() {
    const gl = this.gl, now = performance.now(), dt = now - this.t1; let r; try { r = gl.clientWaitSync(this.s, 0, 0); } catch (e) { r = gl.WAIT_FAILED; }
    if (r === gl.TIMEOUT_EXPIRED && dt < 400) { if (dt > 60) setTimeout(() => this.poll(), 8); else this.ch.port2.postMessage(0); return; }
    gl.deleteSync(this.s); this.busy = false; if (r === gl.WAIT_FAILED) this.dead++; else this.work.push(dt);
  }
  // appele a chaque image ; calme : menu ou depart, ou un changement de nettete ne gene pas
  tune(calme) {
    if (this.t < 1.3 || this.gap.length < (this.t > 4 ? 4 : 8)) return; const gap = moy(this.gap), W = this.work.length >= 3 ? med(this.work) : 0; this.reset(); this.fps = 1000 / gap; this.ms = W; if (this.wait > 0) { this.wait--; return; } this.regle(gap, W, calme);
  }
  regle(gap, W, calme) {
    const o = this.o, s = o.get(), set = v => { v = clamp(v, o.floor, Math.max(o.floor, Math.min(o.max(), this.ceil, this.brid ? this.base * 1.6 : 99))); if (Math.abs(v / s - 1) < 0.03) return false; o.set(v); this.wait = 1; return true; };
    if (this.baisse) { const e = this.baisse; this.baisse = null; if (gap > 27 && gap > e.gap * 0.9) { this.brid = true; this.base = s; set(e.s); return; } } // baisser n'a rien rapporte : c'est l'appareil qui limite a 30
    if (this.brid && gap < 24) { this.brid = false; this.ceil = 9; } if (!this.brid && gap > 27 && W && W < 15) { this.brid = true; this.base = s; }
    const B = this.brid ? 33.4 : 16.7, C = W ? Math.min(W, Math.max(gap, B)) : gap;
    if (this.hausse) { const p = this.hausse; this.hausse = 0; if (gap > B * 1.07) { this.ceil = p * 1.02; this.good = -6; set(p); return; } } // la hausse coutait des images : on revient et on s'en souvient
    if (gap > B * 1.12 || W > B * 1.45) {
      this.good = 0; if (!this.brid && gap > 27) { this.baisse = { s, gap }; if (set(s * clamp(12 / C, 0.42, 0.62))) return; this.baisse = null; } else if (set(s * clamp(B * 0.76 / C, 0.5, 0.92))) return;
      if (++this.bad === 4) o.slow(); return;
    }
    this.bad = 0; if (this.brid && calme) return; if (gap < B * 1.05 && (W ? W < B * (calme ? 0.72 : 0.62) : true) && ++this.good >= (calme ? 2 : W ? 6 : 14)) { this.good = 0; if (set(s * (W ? clamp(B * 0.72 / W, 1.08, 1.35) : 1.15))) this.hausse = s; }
  }
}
