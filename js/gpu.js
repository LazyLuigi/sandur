// Moteur WebGPU : la petite partie de l'interface de three.js dont le jeu a besoin, sur des shaders WGSL traduits a l'avance.
// Les shaders gardent les conventions d'OpenGL (ligne 0 en bas) : on retourne l'image dans les cibles hors ecran, jamais a l'ecran.
import * as THREE from 'three';

const TU = { COPY_SRC: 1, COPY_DST: 2, BIND: 4, RENDER: 16 }, BU = { MAP_READ: 1, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64 };
export const cle = (v, f, d) => { const s = v + '\u0001' + f + '\u0001' + Object.entries(d).map(([k, x]) => k + '=' + x).join(';'); let a = 0x811c9dc5, b = 0x1234567; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const COL = { [THREE.RGBAFormat]: { [THREE.UnsignedByteType]: ['rgba8unorm', 4], [THREE.HalfFloatType]: ['rgba16float', 8], [THREE.FloatType]: ['rgba32float', 16] }, [THREE.RGFormat]: { [THREE.UnsignedByteType]: ['rg8unorm', 2], [THREE.HalfFloatType]: ['rg16float', 4] }, [THREE.RedFormat]: { [THREE.UnsignedByteType]: ['r8unorm', 1], [THREE.HalfFloatType]: ['r16float', 2], [THREE.FloatType]: ['r32float', 4] }, [THREE.RedIntegerFormat]: { [THREE.UnsignedShortType]: ['r16uint', 2] } };
const MIP = new Set([THREE.LinearMipmapLinearFilter, THREE.LinearMipmapNearestFilter, THREE.NearestMipmapNearestFilter, THREE.NearestMipmapLinearFilter]);
const FAC = { [THREE.ZeroFactor]: 'zero', [THREE.OneFactor]: 'one', [THREE.SrcColorFactor]: 'src', [THREE.OneMinusSrcColorFactor]: 'one-minus-src', [THREE.SrcAlphaFactor]: 'src-alpha', [THREE.OneMinusSrcAlphaFactor]: 'one-minus-src-alpha', [THREE.DstColorFactor]: 'dst', [THREE.DstAlphaFactor]: 'dst-alpha', [THREE.OneMinusDstAlphaFactor]: 'one-minus-dst-alpha' };
const ENR = { [THREE.RepeatWrapping]: 'repeat', [THREE.ClampToEdgeWrapping]: 'clamp-to-edge', [THREE.MirroredRepeatWrapping]: 'mirror-repeat' };
const nivMax = (w, h, d = 1) => 1 + Math.floor(Math.log2(Math.max(w, h, d)));

const WMIP = `struct S{ @builtin(position) p:vec4f, @location(0) u:vec2f } @vertex fn v(@builtin(vertex_index) i:u32)->S{ let q=vec2f(f32((i<<1u)&2u),f32(i&2u)); return S(vec4f(q*2.-1.,0.,1.),vec2f(q.x,1.-q.y)); }
@group(0) @binding(0) var s:sampler; @group(0) @binding(1) var t:texture_2d<f32>; @fragment fn f(e:S)->@location(0) vec4f{ return textureSampleLevel(t,s,e.u,0.); }`;
const WMIP3 = `struct S{ @builtin(position) p:vec4f, @location(0) u:vec2f, @location(1) @interpolate(flat) z:f32 } @vertex fn v(@builtin(vertex_index) i:u32,@builtin(instance_index) k:u32)->S{ let q=vec2f(f32((i<<1u)&2u),f32(i&2u)); return S(vec4f(q*2.-1.,0.,1.),vec2f(q.x,1.-q.y),f32(k)); }
@group(0) @binding(0) var s:sampler; @group(0) @binding(1) var t:texture_3d<f32>; @fragment fn f(e:S)->@location(0) vec4f{ let n=f32(textureDimensions(t).z)*.5; return textureSampleLevel(t,s,vec3f(e.u,(e.z+.5)/n),0.); }`;

export class GpuRenderer {
  static async create(canvas, lib, o = {}) {
    if (!navigator.gpu) throw new Error('WebGPU absent'); const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) throw new Error('aucun adaptateur'); const L = ad.limits;
    if (L.maxTextureArrayLayers < (o.couches || 0)) throw new Error('trop peu de couches'); const dv = await ad.requestDevice({ requiredLimits: { maxTextureArrayLayers: Math.min(L.maxTextureArrayLayers, 1024), maxTextureDimension2D: Math.min(L.maxTextureDimension2D, 8192), maxBufferSize: Math.min(L.maxBufferSize, 268435456) } });
    // tous les navigateurs n'acceptent pas cette directive : on demande avant
    const dg = 'diagnostic(off,derivative_uniformity);\n'; dv.pushErrorScope('validation'); let ok = true; try { const i = await dv.createShaderModule({ code: dg + '@compute @workgroup_size(1) fn m() {}' }).getCompilationInfo(); ok = !i.messages.some(m => m.type === 'error'); } catch (e) { ok = false; } if (await dv.popErrorScope()) ok = false;
    return new GpuRenderer(canvas, ad, dv, lib, { ...o, dg: ok ? dg : '' });
  }
  constructor(canvas, ad, dv, lib, o) {
    this.isGpu = true; this.dg = o.dg || ''; this.domElement = canvas; this.ad = ad; this.dv = dv; this.q = dv.queue; this.lib = lib; this.limites = dv.limits; this.erreurs = []; this.onErreur = null; dv.onuncapturederror = e => { const m = String(e.error && e.error.message || e); if (this.erreurs.length < 12) { this.erreurs.push(m); console.error('WebGPU', m); } this.onErreur && this.onErreur(m); };
    const cx = this.cx = canvas.getContext('webgpu'); if (!cx) throw new Error('canevas WebGPU refuse'); this.hdr = false; const u = TU.RENDER | (o.lecture ? TU.COPY_SRC : 0);
    if (o.hdr) { try { cx.configure({ device: dv, format: 'rgba16float', usage: u, colorSpace: 'srgb', toneMapping: { mode: 'extended' }, alphaMode: 'opaque' }); const c = cx.getConfiguration && cx.getConfiguration(); this.hdr = !c || !!(c.toneMapping && c.toneMapping.mode === 'extended'); this.ft = 'rgba16float'; } catch (e) { this.hdr = false; } }
    if (!this.hdr) { this.ft = navigator.gpu.getPreferredCanvasFormat(); cx.configure({ device: dv, format: this.ft, usage: u, alphaMode: 'opaque' }); }
    this.info = { autoReset: false, render: { calls: 0, triangles: 0 }, programs: [], reset: () => { this.info.render.calls = this.info.render.triangles = 0; } }; this.capabilities = { getMaxAnisotropy: () => 16 }; this.shadowMap = {};
    this.T = new WeakMap(); this.R = new WeakMap(); this.B = new WeakMap(); this.G = new WeakMap(); this.M = new WeakMap(); this.P = new Map(); this.sam = new Map(); this.mp = new Map(); this.ids = 1; this.sig = new Map(); this.poub = []; this.epoque = 0; this.zero = null; this.attente = []; this.froid = false; this.neufs = 0; this.jette = false;
    this.un = 1 << 20; this.ua = new Float32Array(this.un >> 2); this.uo = 0; this.ub = dv.createBuffer({ size: this.un, usage: BU.UNIFORM | BU.COPY_DST });
    this.np = 0; this.cc = { r: 0, g: 0, b: 0, a: 1 }; this.cible = null; this.couche = 0; this.eff = null; this.en = null; this.rp = null; this.mv = new THREE.Matrix4(); this.lo = []; this.lt = [];
  }
  // ---- interface de three ----
  setPixelRatio() { /* toujours 1 */ }
  setSize(w, h) { this.finPasse(); this.domElement.width = w; this.domElement.height = h; }
  getContext() { return null; }
  getRenderTarget() { return this.cible; }
  setRenderTarget(t, c = 0) { if (t === this.cible && c === this.couche) return; this.finPasse(); this.cible = t || null; this.couche = c; }
  setClearColor(c, a = 1) { const k = typeof c === 'number' ? c : 0; this.cc = { r: (k >> 16 & 255) / 255, g: (k >> 8 & 255) / 255, b: (k & 255) / 255, a }; }
  clear(col, dep) { if (this.rp) this.fermer(); this.eff = { col, dep, c: this.cc }; }
  initRenderTarget(t) { this.rt(t); }
  // ---- textures ----
  fmt(t) { const f = COL[t.format] && COL[t.format][t.type]; if (!f) throw new Error('format ' + t.format + ' ' + t.type); return f; }
  neuve(d) { const g = this.dv.createTexture(d); return { g, id: this.ids++, f: d.format, w: d.size[0], h: d.size[1], n: d.size[2] || 1, dim: d.dimension || '2d', m: d.mipLevelCount || 1, v: -1, vues: {} }; }
  oublie(o, m) { const e = m.get(o); if (!e) return; m.delete(o); for (const x of Array.isArray(e) ? e : [e]) this.poub.push(x.g); this.epoque++; }
  rt(t) { // cible de rendu : textures de couleur et profondeur
    let e = this.R.get(t); if (e) return e; const w = t.width, h = t.height, n = t.depth || 1, d3 = !!t.isWebGL3DRenderTarget; e = { c: [], z: null, w, h, id: 0 };
    for (const x of t.textures) { const [f] = this.fmt(x), mip = x.userData.niveaux || (MIP.has(x.minFilter) ? nivMax(w, h, d3 ? n : 1) : 1), k = this.neuve({ size: [w, h, n], dimension: d3 ? '3d' : '2d', format: f, mipLevelCount: mip, usage: TU.BIND | TU.RENDER | TU.COPY_SRC | TU.COPY_DST }); k.v = 0; this.T.set(x, k); e.c.push(k); }
    if (t.depthBuffer) { e.z = this.neuve({ size: [w, h, 1], format: 'depth32float', usage: TU.RENDER | TU.BIND }); e.zs = !!t.depthTexture; if (t.depthTexture) { this.T.set(t.depthTexture, e.z); e.z.v = 0; } }
    e.sig = this.signe(e.c.map(x => x.f).join() + (e.z ? '+z' : '')); this.R.set(t, e); const fin = () => { t.removeEventListener('dispose', fin); if (this.R.get(t) !== e) return; this.R.delete(t); for (const x of t.textures) this.T.delete(x); if (t.depthTexture) this.T.delete(t.depthTexture); for (const x of e.c) this.poub.push(x.g); if (e.z) this.poub.push(e.z.g); this.epoque++; }; t.addEventListener('dispose', fin); return e;
  }
  signe(s) { let i = this.sig.get(s); if (!i) this.sig.set(s, i = this.sig.size + 1); return i; }
  tex(t) {
    let e = this.T.get(t); if (e && (e.v === t.version || t.isRenderTargetTexture || t.isDepthTexture)) return e; if (t.isRenderTargetTexture) { this.rt(t.renderTarget); return this.T.get(t); } if (t.isDepthTexture) throw new Error('profondeur sans cible');
    const im = t.image, donnees = t.isDataTexture, w = im.width, h = im.height, [f, bpp] = this.fmt(t), pre = t.mipmaps && t.mipmaps.length ? t.mipmaps.length : 0, mip = pre || (t.generateMipmaps && MIP.has(t.minFilter) ? nivMax(w, h) : 1);
    if (!e || e.w !== w || e.h !== h) { if (e) this.poub.push(e.g); else { const fin = () => { t.removeEventListener('dispose', fin); this.oublie(t, this.T); }; t.addEventListener('dispose', fin); } e = this.neuve({ size: [w, h, 1], format: f, mipLevelCount: mip, usage: TU.BIND | TU.COPY_DST | TU.COPY_SRC | (f === 'r16uint' || f.endsWith('32float') ? 0 : TU.RENDER) }); this.T.set(t, e); this.epoque++; }
    e.v = t.version; if (donnees) { const p = (d, l, a, b) => this.q.writeTexture({ texture: e.g, mipLevel: l }, d.buffer, { offset: d.byteOffset, bytesPerRow: a * bpp, rowsPerImage: b }, [a, b, 1]); if (pre) t.mipmaps.forEach((m, l) => p(m.data, l, m.width, m.height)); else p(im.data, 0, w, h); }
    else this.q.copyExternalImageToTexture({ source: im, flipY: false }, { texture: e.g, premultipliedAlpha: false }, [w, h, 1]);
    if (mip > 1 && !pre) { const en = this.dv.createCommandEncoder(); this.mips(e, en); this.q.submit([en.finish()]); } return e;
  }
  vue(e, k, o) { return e.vues[k] || (e.vues[k] = e.g.createView(o)); }
  echant(t, dur) { // echantillonneur ; dur : format que la puce ne sait pas filtrer
    const lin = f => f === THREE.LinearFilter || f === THREE.LinearMipmapLinearFilter || f === THREE.LinearMipmapNearestFilter, ml = t.minFilter === THREE.LinearMipmapLinearFilter || t.minFilter === THREE.NearestMipmapLinearFilter, a = !dur && lin(t.magFilter), b = !dur && lin(t.minFilter), c = !dur && ml, an = a && b && c ? Math.max(1, Math.min(16, t.anisotropy || 1)) : 1, W = [t.wrapS, t.wrapT, t.wrapR ?? THREE.ClampToEdgeWrapping].map(x => ENR[x] || 'clamp-to-edge'), k = W.join() + a + b + c + an; let s = this.sam.get(k);
    if (!s) { s = { g: this.dv.createSampler({ addressModeU: W[0], addressModeV: W[1], addressModeW: W[2], magFilter: a ? 'linear' : 'nearest', minFilter: b ? 'linear' : 'nearest', mipmapFilter: c ? 'linear' : 'nearest', maxAnisotropy: an }), id: this.ids++, dur }; this.sam.set(k, s); } return s;
  }
  mips(e, en) { // chaque niveau est la moyenne du precedent
    const d3 = e.dim === '3d', k = e.f + d3; let p = this.mp.get(k); if (!p) { const m = this.dv.createShaderModule({ code: d3 ? WMIP3 : WMIP }); p = this.dv.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'v' }, fragment: { module: m, entryPoint: 'f', targets: [{ format: e.f }] }, primitive: { topology: 'triangle-list' } }); this.mp.set(k, p); } if (!this.lin) this.lin = this.dv.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const K = e.niv || (e.niv = []); let j = 0; for (let l = 1; l < e.m; l++) for (let z = 0, n = d3 ? Math.max(1, e.n >> l) : e.n; z < n; z++, j++) {
      if (!K[j]) { const src = e.g.createView(d3 ? { dimension: '3d', baseMipLevel: l - 1, mipLevelCount: 1 } : { dimension: '2d', baseMipLevel: l - 1, mipLevelCount: 1, baseArrayLayer: z, arrayLayerCount: 1 }), dst = e.g.createView(d3 ? { dimension: '3d', baseMipLevel: l, mipLevelCount: 1 } : { dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: z, arrayLayerCount: 1 }); K[j] = [dst, this.dv.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.lin }, { binding: 1, resource: src }] })]; }
      const r = en.beginRenderPass({ colorAttachments: [{ view: K[j][0], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0], ...(d3 ? { depthSlice: z } : {}) }] }); r.setPipeline(p); r.setBindGroup(0, K[j][1]); r.draw(3, 1, 0, d3 ? z : 0); r.end();
    }
  }
  copier(a, b, niv, couche) { this.finPasse(); const s = this.tex(a), d = this.tex(b); this.enc().copyTextureToTexture({ texture: s.g }, { texture: d.g, mipLevel: niv, origin: [0, 0, couche] }, [s.w, s.h, 1]); }
  vide(t) { const k = t.dim + t.ty; let x = this.vd && this.vd[k]; if (!x) { this.vd = this.vd || {}; const o = { depthBuffer: false, type: THREE.UnsignedByteType }; if (t.ty === 'u') { x = new THREE.DataTexture(new Uint16Array(2), 1, 1, THREE.RedIntegerFormat, THREE.UnsignedShortType); x.needsUpdate = true; } else x = (t.dim === '3d' ? new THREE.WebGL3DRenderTarget(1, 1, 1, o) : t.dim === '2d-array' ? new THREE.WebGLArrayRenderTarget(1, 1, 1, o) : new THREE.WebGLRenderTarget(1, 1, o)).texture; this.vd[k] = x; } return x; }
  // ---- tampons ----
  buf(a, usage) {
    let e = this.B.get(a); const x = a.array, L = x.byteLength, P = L + 3 & ~3; if (!e || e.L < L) { if (e) this.poub.push(e.g); e = { g: this.dv.createBuffer({ size: Math.max(P, 16), usage: usage | BU.COPY_DST }), L, v: -1 }; this.B.set(a, e); } if (e.v === a.version) return e.g;
    const R = a.updateRanges; if (e.v >= 0 && R && R.length) { const k = x.BYTES_PER_ELEMENT; for (const r of R) { const n = Math.min(r.count, x.length - r.start); if (n > 0) this.q.writeBuffer(e.g, r.start * k, x.buffer, x.byteOffset + r.start * k, n * k + 3 & ~3); } } else if (P === L) this.q.writeBuffer(e.g, 0, x.buffer, x.byteOffset, L); else { const t = new Uint8Array(P); t.set(new Uint8Array(x.buffer, x.byteOffset, L)); this.q.writeBuffer(e.g, 0, t); } e.v = a.version; return e.g;
  }
  geo(g, pr) { // disposition des attributs pour ce programme
    let m = this.G.get(g); if (!m) this.G.set(g, m = new Map()); let e = m.get(pr); if (e) return e; const L = [], S = []; e = { L, S };
    pr.a.forEach((n, i) => { const a = g.attributes[n]; if (!a) { L.push({ arrayStride: 0, attributes: [{ shaderLocation: i, offset: 0, format: 'float32x4' }] }); S.push(null); return; } const d = a.isInterleavedBufferAttribute ? a.data : a, x = d.array, z = a.itemSize, nb = x.BYTES_PER_ELEMENT, inst = !!(d.isInstancedBufferAttribute || d.isInstancedInterleavedBuffer); const f = x instanceof Float32Array ? 'float32' + (z > 1 ? 'x' + z : '') : (x instanceof Uint16Array ? 'unorm16' : x instanceof Int8Array ? 'snorm8' : 'unorm8') + 'x' + z; L.push({ arrayStride: (d === a ? z : d.stride) * nb, stepMode: inst ? 'instance' : 'vertex', attributes: [{ shaderLocation: i, offset: d === a ? 0 : a.offset * nb, format: f }] }); S.push(d); });
    e.sig = this.signe(JSON.stringify(L)); m.set(pr, e); return e;
  }
  // ---- programmes ----
  prog(m) {
    let e = this.M.get(m); if (e) return e; const k = cle(m.vertexShader, m.fragmentShader, m.defines || {}), s = this.lib[k]; if (!s) throw new Error('shader sans traduction ' + k); let p = this.P.get(k);
    if (!p) { const mod = c => this.dv.createShaderModule({ code: this.dg + c }); p = { v: mod(s.v), f: mod(s.f), u: s.u, us: s.us, uv: s.uv, t: s.t, a: s.a, o: s.o, id: this.ids++, dis: new Map(), pipes: new Map() }; this.P.set(k, p); this.info.programs.push(p); }
    const U = m.uniforms, lit = p.u.map(([n, o, c, len, st]) => { const x = U[n]; return { n, o, c, len, st, x, sp: !x && (n === 'uFlip_' || /^(projection|view|model|modelView)Matrix$/.test(n)) }; }).filter(l => l.x || l.sp || console.warn('uniform absent', l.n));
    const bl = m.blending === THREE.CustomBlending ? { color: this.mel(m.blendSrc, m.blendDst), alpha: this.mel(m.blendSrcAlpha ?? m.blendSrc, m.blendDstAlpha ?? m.blendDst, true) } : m.transparent && m.blending === THREE.NormalBlending ? { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } } : undefined;
    e = { p, lit, tx: p.t.map(([n, dim, ty, b, vt, vs]) => ({ x: U[n] || { value: null }, dim, ty, b, vt, vs })), bl, etat: this.signe(JSON.stringify([bl || 0, m.side, m.depthTest, m.depthWrite])), bg: new Map(), ep: -1 }; this.M.set(m, e); return e;
  }
  mel(s, d, al) { const f = x => { const v = FAC[x]; return al && (v === 'src' || v === 'dst') ? v + '-alpha' : al && v === 'one-minus-src' ? 'one-minus-src-alpha' : v; }; return { srcFactor: f(s), dstFactor: f(d), operation: 'add' }; }
  // ---- passes ----
  enc() { return this.en || (this.en = this.dv.createCommandEncoder()); }
  fermer() { if (this.rp) { this.rp.end(); this.rp = null; this.np++; } }
  finPasse() { if (this.eff) this.ouvrir(); this.fermer(); if (this.np > 150) { this.np = 0; this.envoi(); } } // gros travaux (tuiles, chargement) : envoyes par paquets
  ouvrir() {
    if (this.rp) return this.rp; const t = this.cible, e = t ? this.rt(t) : null, E = this.eff, C = []; this.eff = null; const lo = (E && E.col) || this.jette ? 'clear' : 'load', cv = E && E.col ? E.c : { r: 0, g: 0, b: 0, a: 0 };
    if (e) for (const x of e.c) C.push({ view: x.dim === '3d' ? this.vue(x, 'r3', { dimension: '3d', baseMipLevel: 0, mipLevelCount: 1 }) : this.vue(x, 'r' + this.couche, { dimension: '2d', baseMipLevel: 0, mipLevelCount: 1, baseArrayLayer: this.couche, arrayLayerCount: 1 }), ...(x.dim === '3d' ? { depthSlice: this.couche } : {}), loadOp: lo, storeOp: 'store', clearValue: cv }); else { const g = this.cx.getCurrentTexture(); C.push({ view: g.createView(), loadOp: lo, storeOp: 'store', clearValue: { ...cv, a: 1 } }); }
    this.rp = this.enc().beginRenderPass({ colorAttachments: C, ...(e && e.z ? { depthStencilAttachment: { view: this.vue(e.z, 'z', {}), depthLoadOp: E && E.dep ? 'clear' : 'load', depthStoreOp: 'store', depthClearValue: 1 } } : {}) }); this.lp = null; return this.rp;
  }
  pipe(m, e, g, dis, cb) {
    const p = e.p, t = this.cible, r = t ? this.rt(t) : null, ts = r ? r.sig : 0, k = ts + '|' + g.sig + '|' + e.etat + '|' + dis.k; let x = p.pipes.get(k); if (x) return x; const flip = !!r, F = r ? r.c.map(c => c.f) : [this.ft];
    const D = { layout: this.dv.createPipelineLayout({ bindGroupLayouts: [dis.g] }), vertex: { module: p.v, entryPoint: 'main', buffers: g.L }, fragment: { module: p.f, entryPoint: 'main', targets: F.map((f, i) => ({ format: f, writeMask: p.o[i] ? 15 : 0, ...(e.bl && p.o[i] ? { blend: e.bl } : {}) })) }, primitive: { topology: 'triangle-list', frontFace: flip ? 'cw' : 'ccw', cullMode: m.side === THREE.DoubleSide ? 'none' : m.side === THREE.BackSide ? 'front' : 'back' }, ...(r && r.z ? { depthStencil: { format: 'depth32float', depthWriteEnabled: !!(m.depthTest && m.depthWrite), depthCompare: m.depthTest ? 'less-equal' : 'always' } } : {}) };
    x = { g: null }; p.pipes.set(k, x); if (this.froid) { this.neufs++; this.attente.push(this.dv.createRenderPipelineAsync(D).then(z => { x.g = z; })); } else x.g = this.dv.createRenderPipeline(D); return x;
  }
  dispo(p, e, L) { // disposition des liaisons : depend du type reel des textures branchees
    let k = ''; for (const x of L) k += x.d ? 'd' : 'f'; let d = p.dis.get(k); if (d) return d; const E = p.uv ? [{ binding: 0, visibility: p.uv, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: p.us } }] : [];
    e.tx.forEach((t, i) => { if (t.vt) E.push({ binding: t.b, visibility: t.vt, texture: { sampleType: t.ty === 'u' ? 'uint' : L[i].d ? 'unfilterable-float' : 'float', viewDimension: t.dim } }); if (t.vs) E.push({ binding: t.b + 1, visibility: t.vs, sampler: { type: L[i].d || t.ty === 'u' ? 'non-filtering' : 'filtering' } }); }); d = { g: this.dv.createBindGroupLayout({ entries: E }), k }; p.dis.set(k, d); return d;
  }
  render(sc, cam) {
    if (sc.matrixWorldAutoUpdate === true) sc.updateMatrixWorld(); if (cam.parent === null && cam.matrixWorldAutoUpdate === true) cam.updateMatrixWorld(); const O = this.lo, T = this.lt; O.length = T.length = 0;
    const va = o => { if (!o.visible) return; if (o.isMesh) (o.material.transparent ? T : O).push(o); const c = o.children; for (let i = 0; i < c.length; i++) va(c[i]); }; va(sc); for (const x of T) O.push(x); for (const o of O) this.dessin(o, cam); this.jette = false;
    const t = this.cible; if (t) for (const x of t.textures) if (x.generateMipmaps && MIP.has(x.minFilter)) { const e = this.tex(x); if (e.m > 1) { this.finPasse(); this.mips(e, this.enc()); } }
  }
  dessin(o, cam) {
    const m = o.material, g = o.geometry, e = this.prog(m), p = e.p, ge = this.geo(g, p); let n = g.isInstancedBufferGeometry ? g.instanceCount : 1; if (!(n > 0)) return; if (n === Infinity) { n = 1; for (const s of ge.S) if (s && (s.isInstancedBufferAttribute || s.isInstancedInterleavedBuffer)) n = s.count; }
    // textures et tampons d'abord : leur envoi peut demander ses propres passes
    const L = []; let k = ''; for (const t of e.tx) { const x = t.x.value || this.vide(t), a = this.tex(x), d = a.f === 'depth32float' || a.f === 'rgba32float' || a.f === 'r32float' || a.f === 'r16uint', s = t.vs ? this.echant(x, d) : null; L.push({ a, d, s }); k += a.id + ',' + (s ? s.id : 0) + ';'; }
    const dis = this.dispo(p, e, L), pi = this.pipe(m, e, ge, dis); if (!pi.g) return; if (e.ep !== this.epoque) { e.bg.clear(); e.ep = this.epoque; } let bg = e.bg.get(k);
    if (!bg) { const E = p.uv ? [{ binding: 0, resource: { buffer: this.ub, size: p.us } }] : []; e.tx.forEach((t, i) => { const { a, s } = L[i]; if (t.vt) E.push({ binding: t.b, resource: this.vue(a, 's' + t.dim, a.f === 'depth32float' ? { aspect: 'depth-only' } : { dimension: t.dim }) }); if (t.vs) E.push({ binding: t.b + 1, resource: s.g }); }); bg = this.dv.createBindGroup({ layout: dis.g, entries: E }); if (e.bg.size > 64) e.bg.clear(); e.bg.set(k, bg); }
    const V = ge.S.map(s => s ? this.buf(s, BU.VERTEX) : this.zero || (this.zero = this.dv.createBuffer({ size: 64, usage: BU.VERTEX }))), ix = g.index ? this.buf(g.index, BU.INDEX) : null; let of = 0;
    if (p.uv) { const sz = p.us + 255 & ~255; if (this.uo + sz > this.un) this.envoi(); of = this.uo; this.uo += sz; this.ecrit(e.lit, of >> 2, o, cam); }
    const r = this.ouvrir(); r.setPipeline(pi.g); if (p.uv) r.setBindGroup(0, bg, [of]); else r.setBindGroup(0, bg); for (let i = 0; i < V.length; i++) r.setVertexBuffer(i, V[i]);
    const I = this.info.render; I.calls++; if (ix) { const c = g.index.count; r.setIndexBuffer(ix, g.index.array instanceof Uint32Array ? 'uint32' : 'uint16'); r.drawIndexed(c, n); I.triangles += c / 3 * n; } else { const c = g.attributes.position.count; r.draw(c, n); I.triangles += c / 3 * n; }
  }
  ecrit(lit, b, o, cam) {
    const A = this.ua, mat = (e, k) => { for (let i = 0; i < 16; i++) A[k + i] = e[i]; };
    for (const l of lit) {
      const k = b + l.o; if (!l.x) { if (l.n === 'uFlip_') A[k] = this.cible ? -1 : 1; else if (l.n === 'projectionMatrix') mat(cam.projectionMatrix.elements, k); else if (l.n === 'viewMatrix') mat(cam.matrixWorldInverse.elements, k); else if (l.n === 'modelMatrix') mat(o.matrixWorld.elements, k); else mat(this.mv.multiplyMatrices(cam.matrixWorldInverse, o.matrixWorld).elements, k); continue; }
      const v = l.x.value; if (l.len) { for (let j = 0; j < l.len; j++) { const w = v[j], q = k + j * l.st; if (!w) continue; if (typeof w === 'number') A[q] = w; else { A[q] = w.x; A[q + 1] = w.y; if (l.c > 2) A[q + 2] = w.z; if (l.c > 3) A[q + 3] = w.w; } } continue; }
      switch (l.c) { case 1: A[k] = +v; break; case 2: A[k] = v.x; A[k + 1] = v.y; break; case 3: if (v.isColor) { A[k] = v.r; A[k + 1] = v.g; A[k + 2] = v.b; } else { A[k] = v.x; A[k + 1] = v.y; A[k + 2] = v.z; } break; case 4: A[k] = v.x; A[k + 1] = v.y; A[k + 2] = v.z; A[k + 3] = v.w; break; case 9: { const e = v.elements; for (let i = 0; i < 3; i++) { A[k + 4 * i] = e[3 * i]; A[k + 4 * i + 1] = e[3 * i + 1]; A[k + 4 * i + 2] = e[3 * i + 2]; } break; } default: mat(v.elements, k); }
    }
  }
  envoi() { this.finPasse(); if (this.uo) this.q.writeBuffer(this.ub, 0, this.ua, 0, this.uo >> 2); this.uo = 0; this.np = 0; if (this.en) { this.q.submit([this.en.finish()]); this.en = null; } for (const x of this.poub) x.destroy(); this.poub.length = 0; }
  fin() { this.envoi(); }
  // prepare a l'avance les pipelines d'une scene, objets caches compris
  prechauffe(sc, t) { const c0 = this.cible; this.finPasse(); this.cible = t; sc.traverse(o => { if (!o.isMesh || !o.material.vertexShader) return; try { const e = this.prog(o.material), L = e.tx.map(q => { const a = this.tex(q.x.value || this.vide(q)); return { d: a.f === 'depth32float' || a.f === 'rgba32float' || a.f === 'r32float' || a.f === 'r16uint' }; }); if (e.tx.some(q => !q.x.value)) return; this.pipe(o.material, e, this.geo(o.geometry, e.p), this.dispo(e.p, e, L)); } catch (x) { console.warn(x); } }); this.cible = c0; }
  async pret() { const n = this.attente.length; if (n) { await Promise.all(this.attente); this.attente.length = 0; } return n; }
  async compileAsync() { /* voir prechauffe */ }
  async readRenderTargetPixelsAsync(t, x, y, w, h, out, _, i = 0) {
    const e = this.rt(t).c[i], bpp = { rgba16float: 8, rgba8unorm: 4, r16float: 2, rgba32float: 16, r8unorm: 1, rg16float: 4 }[e.f], row = w * bpp + 255 & ~255; this.envoi(); const b = this.dv.createBuffer({ size: row * h, usage: BU.MAP_READ | BU.COPY_DST }), en = this.dv.createCommandEncoder(); en.copyTextureToBuffer({ texture: e.g, origin: [x, y, 0] }, { buffer: b, bytesPerRow: row }, [w, h, 1]); this.q.submit([en.finish()]); await b.mapAsync(1); const s = new Uint8Array(b.getMappedRange()), d = new Uint8Array(out.buffer, out.byteOffset, out.byteLength); for (let j = 0; j < h; j++) d.set(s.subarray(j * row, j * row + w * bpp), j * w * bpp); b.destroy(); return out;
  }
}
