// Entrees : tactile, souris (direction visee), clavier, manette de jeu. Tout converge vers le meme etat.
// La manette de gaz garde sa position (gaz, de 0 a 1) : en bas les aerofreins, en haut la postcombustion. Avec le manche, elle fait les figures (combos.js).
import { clamp } from './core.js';

export class Input {
  constructor(root) {
    this.root = root; this.k = new Set(); this.edge = {}; this.src = 'souris'; this.mx = 0; this.my = 0; this.cx = 0; this.cy = 0; this.locked = false; this.enabled = false; this.stick = { x: 0, y: 0, on: false, id: -1 }; this.hold = {}; this.pad = null; this.padPrev = []; this.sens = 1; this.inv = false; this.gaz = 0.55; this.touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
    // touches reperees par leur place : Z Q S D sur un clavier francais, W A S D ailleurs
    const M = { Space: 'missile', KeyF: 'flare', KeyV: 'view', KeyC: 'view', KeyR: 'target', Tab: 'target', Escape: 'pause', KeyP: 'pause', KeyH: 'help' };
    addEventListener('keydown', e => { if (!this.enabled && e.code !== 'Escape') return; if (e.repeat) { if (/Arrow|Space|Tab/.test(e.code)) e.preventDefault(); return; } this.k.add(e.code); this.src = this.src === 'tactile' ? 'souris' : this.src; const m = M[e.code]; if (m) this.edge[m] = true; if (/Arrow|Space|Tab/.test(e.code)) e.preventDefault(); });
    addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => { this.k.clear(); this.hold = {}; });
    const c = root; c.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; if (this.locked) { this.mx += e.movementX; this.my += e.movementY; } else { this.cx = (e.clientX / innerWidth) * 2 - 1; this.cy = (e.clientY / innerHeight) * 2 - 1; } });
    c.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' || !this.enabled) return; this.src = 'souris'; if (!this.locked) this.lock(); if (e.button === 0) this.hold.fire = true; if (e.button === 2) this.edge.missile = true; if (e.button === 1) { this.hold.look = true; e.preventDefault(); } });
    addEventListener('pointerup', e => { if (e.pointerType === 'touch') return; if (e.button === 0) this.hold.fire = false; if (e.button === 1) this.hold.look = false; }); c.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { const w = this.locked; this.locked = !!document.pointerLockElement; if (w && !this.locked && this.enabled) this.edge.pause = true; }); document.addEventListener('pointerlockerror', () => { this.nolock = true; });
    addEventListener('wheel', e => { if (this.enabled) this.wheel = (this.wheel || 0) - Math.sign(e.deltaY); }, { passive: true });
  }
  lock() { if (this.nolock || this.touchUI) return; try { const p = this.root.requestPointerLock && this.root.requestPointerLock(); if (p && p.catch) p.catch(() => { this.nolock = true; }); } catch (e) { this.nolock = true; } }
  unlock() { try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { /* rien */ } }
  tact() { this.src = 'tactile'; this.touchUI = true; }
  // commandes tactiles : manche flottant a gauche, armes et manette de gaz a droite
  bindTouch(zone, knob, base, buttons, gaz) {
    const s = this.stick, R = () => Math.min(58, innerHeight * 0.15);
    const mv = e => { const r = R(); let x = (e.clientX - s.ox) / r, y = (e.clientY - s.oy) / r; const l = Math.hypot(x, y); if (l > 1) { s.ox += (x - x / l) * r * 0.6; s.oy += (y - y / l) * r * 0.6; x /= l; y /= l; } s.x = x; s.y = y; base.style.transform = `translate(${s.ox}px,${s.oy}px)`; knob.style.transform = `translate(${s.ox + x * r}px,${s.oy + y * r}px)`; };
    zone.addEventListener('pointerdown', e => { if (s.on) return; e.preventDefault(); this.tact(); s.on = true; s.id = e.pointerId; s.ox = e.clientX; s.oy = e.clientY; try { zone.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } base.classList.add('on'); knob.classList.add('on'); mv(e); });
    zone.addEventListener('pointermove', e => { if (s.on && e.pointerId === s.id) mv(e); }); const up = e => { if (e.pointerId !== s.id) return; s.on = false; s.x = s.y = 0; s.id = -1; base.classList.remove('on'); knob.classList.remove('on'); }; zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up);
    for (const b of buttons) { const n = b.dataset.act, h = b.dataset.hold !== undefined; const dn = e => { e.preventDefault(); e.stopPropagation(); this.tact(); b.classList.add('on'); try { b.setPointerCapture(e.pointerId); } catch (x) { /* rien */ } if (n === 'target') { clearTimeout(this.tl); this.tl = setTimeout(() => { this.hold.look = true; }, 260); } if (h) this.hold[n] = true; else this.edge[n] = true; }, u = () => { b.classList.remove('on'); if (n === 'target') { clearTimeout(this.tl); this.hold.look = false; } if (h) this.hold[n] = false; }; b.addEventListener('pointerdown', dn); b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); b.addEventListener('contextmenu', e => e.preventDefault()); }
    // manette de gaz : elle vient sous le pouce, puis va plus vite que lui (GAIN). Aux deux bouts elle s'arrete, et repart des que le pouce change de sens : un coup sec suffit pour couper, un autre pour mettre a fond.
    { const GAIN = 1.7, M = 17; let id = -1, y0 = 0, g0 = 0; const pose = e => { const r = gaz.getBoundingClientRect(), y = 1 - (e.clientY - r.top - M) / Math.max(r.height - 2 * M, 1); this.gaz = y > 0.86 ? 1 : y < 0.14 ? 0 : clamp(y, 0, 1); y0 = e.clientY; g0 = this.gaz; }, mene = e => { const r = gaz.getBoundingClientRect(); let v = g0 + (y0 - e.clientY) / Math.max(r.height - 2 * M, 1) * GAIN; if (v > 1 || v < 0) { v = clamp(v, 0, 1); y0 = e.clientY; g0 = v; } this.gaz = v; };
      gaz.addEventListener('pointerdown', e => { if (id >= 0) return; e.preventDefault(); e.stopPropagation(); this.tact(); id = e.pointerId; try { gaz.setPointerCapture(id); } catch (x) { /* rien */ } gaz.classList.add('on'); pose(e); }); gaz.addEventListener('pointermove', e => { if (e.pointerId === id) for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) mene(q); }); const f = e => { if (e.pointerId !== id) return; id = -1; gaz.classList.remove('on'); }; gaz.addEventListener('pointerup', f); gaz.addEventListener('pointercancel', f); gaz.addEventListener('contextmenu', e => e.preventDefault()); }
    document.addEventListener('touchmove', e => { if (this.enabled) e.preventDefault(); }, { passive: false });
  }
  readPad() {
    let p = null; try { const l = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of l) if (g && g.connected && g.axes.length >= 2) { p = g; break; } } catch (e) { p = null; } if (!p) return null;
    const dz = v => Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88, B = i => p.buttons[i] ? p.buttons[i].value : 0, pr = this.padPrev, ed = (i, n) => { const d = B(i) > 0.5; if (d && !pr[i]) { this.edge[n] = true; this.src = 'manette'; } pr[i] = d; };
    const o = { x: dz(p.axes[0]), y: dz(p.axes[1]), lt: B(6), rt: B(7), fire: B(0) > 0.5, look: B(3) > 0.5 }; ed(1, 'missile'); ed(2, 'flare'); ed(9, 'pause'); ed(11, 'view'); ed(10, 'target'); ed(12, 'target');
    if (Math.abs(o.x) + Math.abs(o.y) + o.rt + o.lt > 0.2 || o.fire) this.src = 'manette'; return o;
  }
  take(n) { const v = this.edge[n]; this.edge[n] = false; return v; }
  read() {
    const k = this.k, h = c => k.has(c) ? 1 : 0, p = this.readPad(), o = this.o || (this.o = {}); o.src = this.src; const s = this.stick;
    o.kRoll = clamp(h('ArrowRight') - h('ArrowLeft') + h('KeyD') - h('KeyA'), -1, 1); o.kPitch = h('ArrowDown') - h('ArrowUp') ? (h('ArrowDown') - h('ArrowUp')) * (this.inv ? -1 : 1) : 0;
    o.up = h('KeyW') || h('ShiftLeft') || h('ShiftRight'); o.dn = h('KeyS') || h('KeyB'); o.fire = !!(this.hold.fire || h('KeyG')); o.look = !!(this.hold.look || h('AltLeft') || h('KeyT')); o.wheel = this.wheel || 0; this.wheel = 0;
    o.mx = this.mx * this.sens; o.my = this.my * this.sens * (this.inv ? -1 : 1); this.mx = this.my = 0; o.sx = s.x; o.sy = -s.y * (this.inv ? -1 : 1); o.stick = s.on; o.locked = this.locked; o.cx = this.cx; o.cy = this.cy * (this.inv ? -1 : 1);
    o.pad = this.src === 'manette' ? p : null; if (p && this.src === 'manette') { o.fire = o.fire || p.fire; o.look = o.look || p.look; } return o;
  }
  detectLayout() { try { navigator.keyboard && navigator.keyboard.getLayoutMap && navigator.keyboard.getLayoutMap().then(m => { this.azerty = m.get('KeyQ') === 'a'; }).catch(() => {}); } catch (e) { /* rien */ } if (this.azerty === undefined) this.azerty = /^fr\b/i.test(navigator.language || '') && !/CA|CH/i.test(navigator.language); }
}
