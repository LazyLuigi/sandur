// Chargement : suivi des octets, PNG 8/16 bits decodes a la main (donnees exactes), images, modeles.
import { THREE } from './core.js';
import { L2 } from './langue.js';

export const progress = { got: 0, total: 19425000, cb: null };
async function bytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(L2('could not load ', 'chargement impossible : ') + url);
  if (!r.body || !r.body.getReader) { const b = new Uint8Array(await r.arrayBuffer()); progress.got += b.length; progress.cb && progress.cb(); return b; }
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; progress.got += value.length; progress.cb && progress.cb(); }
  const o = new Uint8Array(n); let p = 0; for (const a of parts) { o.set(a, p); p += a.length; }
  return o;
}

async function inflate(u8) {
  const ds = new DecompressionStream('deflate');
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer());
}

// Decodeur PNG niveaux de gris (8 ou 16 bits), sans canvas : aucune perte ni gestion de couleur.
export async function grayPNG(url) {
  const b = await bytes(url), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8, w = 0, h = 0, bits = 8; const idat = [];
  while (p < b.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    if (type === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); bits = b[p + 16]; }
    else if (type === 'IDAT') idat.push(b.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  let n = 0; for (const a of idat) n += a.length;
  const z = new Uint8Array(n); n = 0; for (const a of idat) { z.set(a, n); n += a.length; }
  const raw = await inflate(z), bpp = bits >> 3, stride = w * bpp, out = new Uint8Array(stride * h);
  for (let y = 0, i = 0; y < h; y++) {
    const f = raw[i++], o = y * stride, up = o - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[o + x - bpp] : 0, c = y ? out[up + x] : 0, v = raw[i++];
      let q = 0;
      if (f === 1) q = a; else if (f === 2) q = c; else if (f === 3) q = (a + c) >> 1;
      else if (f === 4) { const d = x >= bpp && y ? out[up + x - bpp] : 0, e = a + c - d, pa = Math.abs(e - a), pb = Math.abs(e - c), pc = Math.abs(e - d); q = pa <= pb && pa <= pc ? a : pb <= pc ? c : d; }
      out[o + x] = v + q;
    }
  }
  return { w, h, bits, data: out };
}

const TYPES = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
export async function image(url, o = {}) {
  const b = new Blob([await bytes(url)], { type: TYPES[url.split('.').pop()] });
  const opt = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
  if (o.size) { opt.resizeWidth = o.size * (o.wide || 1); opt.resizeHeight = o.size; opt.resizeQuality = 'high'; }
  try { return await createImageBitmap(b, opt); } catch (e) { /* anciens Safari */ }
  try { return await createImageBitmap(b); } catch (e) { /* dernier recours */ }
  return await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(b); });
}

export function tex(img, o = {}) {
  const t = new THREE.Texture(img);
  Object.assign(t, { flipY: false, colorSpace: THREE.NoColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 4 }, o);
  t.needsUpdate = true; return t;
}

export async function models(url) {
  const png = await grayPNG(url), buf = png.data.buffer, dv = new DataView(buf), hl = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)).trim()), base = 4 + hl, out = {};
  for (const e of head) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(buf, base + e.p, e.v * 4), 4, true));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, base + e.nm, e.v * 4), 4, true));
    if (e.uv !== undefined) g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, base + e.uv, e.v * 2), 2, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(buf, base + e.c, e.v * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(e.b ? new Uint32Array(buf, base + e.ix, e.i) : new Uint16Array(buf, base + e.ix, e.i), 1));
    const lo = new THREE.Vector3(...e.lo), hi = new THREE.Vector3(...e.hi);
    g.boundingSphere = new THREE.Sphere(lo.clone().add(hi).multiplyScalar(0.5), hi.distanceTo(lo) / 2);
    out[e.n] = { geo: g, lo, sc: hi.clone().sub(lo), pivot: e.pv && new THREE.Vector3(...e.pv), axis: e.ax && new THREE.Vector3(...e.ax) };
  }
  return out;
}
