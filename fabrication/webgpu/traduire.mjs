// GLSL du jeu -> GLSL Vulkan -> SPIR-V -> WGSL, avec la description des liaisons attendue par js/gpu.js. Appele par refaire.mjs.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { createRequire } from 'node:module';
const [glslang] = await new Promise(ok => { createRequire(import.meta.url)('@webgpu/glslang/dist/node-devel/glslang.js')().then(m => { delete m.then; ok([m]); }); });
let D = '.', NAGA = 'naga'; // dossier de travail, traducteur
export const cle = (v, f, d) => { const s = v + '\u0001' + f + '\u0001' + Object.entries(d).map(([k, x]) => k + '=' + x).join(';'); let a = 0x811c9dc5, b = 0x1234567; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
const SAMP = { sampler2D: ['texture2D', 'sampler2D', '2d', 'f'], sampler3D: ['texture3D', 'sampler3D', '3d', 'f'], sampler2DArray: ['texture2DArray', 'sampler2DArray', '2d-array', 'f'], usampler2D: ['utexture2D', 'usampler2D', '2d', 'u'] };
const SIZE = { float: [4, 4, 1], int: [4, 4, 1], vec2: [8, 8, 2], vec3: [16, 12, 3], vec4: [16, 16, 4], mat3: [16, 48, 9], mat4: [16, 64, 16] }; // alignement, taille, composantes
function bloc(us, defs) { let o = 0; const R = []; for (const u of us) { let [al, sz, n] = SIZE[u.t], len = 0, st = 0; if (u.a) { len = +(defs[u.a] ?? u.a); if (!(len > 0)) throw new Error('taille ' + u.a); al = 16; st = u.t === 'mat4' ? 64 : u.t === 'mat3' ? 48 : 16; sz = st * len; } o = Math.ceil(o / al) * al; R.push([u.n, o / 4, n, len, st / 4]); o += sz; } return { m: R, size: Math.ceil(o / 16) * 16 }; }
const FIN = '#define dFdx dFdxFine\n#define dFdy dFdyFine\n#define fwidth fwidthFine\n'; // derivees par pixel : avec une seule par bloc de quatre, la vapeur se pixelise
const RU = /\buniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*(?:\[\s*(\w+)\s*\])?\s*;/g, RV = /(layout\s*\(\s*location\s*=\s*\d+\s*\)\s*)?\b(flat\s+)?\b(in|out)\s+(?:(?:highp|mediump|lowp)\s+)?(float|int|vec2|vec3|vec4)\s+(\w+)\s*;/g;
function traduit(v, f, d) {
  const defs = Object.entries(d).map(([k, x]) => `#define ${k} ${x}`).join('\n') + '\n', U = new Map(), T = new Map(); for (const s of [v, f]) for (const m of s.matchAll(RU)) { const [, t, n, a] = m; if (SAMP[t]) T.set(n, t); else { if (!SIZE[t]) throw new Error('type ' + t); U.set(n, { t, n, a }); } }
  U.set('uFlip_', { t: 'float', n: 'uFlip_' }); const us = [...U.values()], B = bloc(us, d), tx = [...T.entries()].map(([n, t], i) => ({ n, t, b: 1 + 2 * i })), at = [], vr = new Map(); let nv = 0;
  const tete = `#version 450\n` + defs + `layout(std140,set=0,binding=0) uniform Blk_ { ${us.map(u => `${u.t} ${u.n}${u.a ? `[${u.a}]` : ''};`).join(' ')} };\n` + tx.map(x => `layout(set=0,binding=${x.b}) uniform ${SAMP[x.t][0]} ${x.n}_t; layout(set=0,binding=${x.b + 1}) uniform sampler ${x.n}_s;\n#define ${x.n} ${SAMP[x.t][1]}(${x.n}_t,${x.n}_s)`).join('\n') + '\n';
  const nu = s => s.replace(/\bprecision\s+\w+\s+\w+\s*;/g, '').replace(RU, '').replace(/\bgl_VertexID\b/g, 'gl_VertexIndex').replace(/\bgl_InstanceID\b/g, 'gl_InstanceIndex'); const outs = [];
  let vs = nu(v).replace(RV, (_, lo, fl, io, t, n) => { if (io === 'in') { at.push(n); return `layout(location=${at.length - 1}) in ${t} ${n};`; } if (!vr.has(n)) vr.set(n, nv++); return `layout(location=${vr.get(n)}) ${fl || ''}out ${t} ${n};`; });
  vs = vs.replace(/\bvoid\s+main\s*\(\s*\)/, 'void main_()') + '\nvoid main(){ main_(); gl_Position.y*=uFlip_; gl_Position.z=(gl_Position.z+gl_Position.w)*.5; }\n';
  const fs_ = nu(f).replace(RV, (_, lo, fl, io, t, n) => { if (io === 'out') { const k = lo ? +lo.match(/\d+/)[0] : 0; outs[k] = 1; return `layout(location=${k}) out ${t} ${n};`; } if (!vr.has(n)) throw new Error('varying sans source ' + n); return `layout(location=${vr.get(n)}) ${fl || ''}in ${t} ${n};`; });
  const W = {}; for (const [k, s, st] of [['v', tete + vs, 'vertex'], ['f', tete + FIN + fs_, 'fragment']]) { let sp; try { sp = glslang.compileGLSL(s, st, false); } catch (e) { fs.writeFileSync(`${D}/err.glsl`, s); throw new Error(st + ' : ' + String(e.message || e).slice(0, 1500)); } fs.writeFileSync(`${D}/a.spv`, Buffer.from(sp.buffer, sp.byteOffset, sp.byteLength)); const r = spawnSync(NAGA, ['--keep-coordinate-space', `${D}/a.spv`, `${D}/a.wgsl`], { encoding: 'utf8' }); if (r.status) { fs.writeFileSync(`${D}/err.glsl`, s); throw new Error('naga ' + st + ' : ' + (r.stderr + r.stdout).slice(0, 900)); } W[k] = fs.readFileSync(`${D}/a.wgsl`, 'utf8'); }
  // liaisons vraiment utilisees par chaque etage
  const lie = (w, b) => { const m = w.match(new RegExp(`@group\\(0\\) @binding\\(${b}\\)\\s*var(?:<[^>]*>)? (\\w+)`)); if (!m) return 0; return (w.match(new RegExp(`\\b${m[1]}\\b`, 'g')).length > 1) ? 1 : 0; };
  const nettoie = w => { for (const x of tx) for (const b of [x.b, x.b + 1]) if (!lie(w, b)) w = w.replace(new RegExp(`@group\\(0\\) @binding\\(${b}\\)\\s*var [^;]+;\\s*`), ''); return w; };
  const te = tx.map(x => [x.n, SAMP[x.t][2], SAMP[x.t][3], x.b, lie(W.v, x.b) | lie(W.f, x.b) << 1, lie(W.v, x.b + 1) | lie(W.f, x.b + 1) << 1]).filter(x => x[4]); W.v = nettoie(W.v); W.f = nettoie(W.f);
  for (const k of [1, 2]) { const n = te.filter(x => x[4] & k).length; if (n > 16) throw new Error('trop de textures : ' + n); }
  return { v: W.v, f: W.f, u: B.m, us: B.size, uv: lie(W.v, 0) | lie(W.f, 0) << 1, t: te, a: at, o: [...outs].map(x => x ? 1 : 0) };
}
// L : liste de [shader de sommets, shader de fragments, constantes] ; rend { textes, echecs }
export function traduireTout(L, { naga = 'naga', dossier = '.' } = {}) {
  NAGA = naga; D = dossier; L = [...L]; for (const [v, f, d] of [...L]) if (d.HDRO === 0) L.push([v, f, { ...d, HDRO: 1 }]); // variante HDR
  const textes = {}; let echecs = 0; for (const [i, [v, f, d]] of L.entries()) { try { textes[cle(v, f, d)] = traduit(v, f, d); } catch (e) { echecs++; console.log('echec du programme', i, e.message, '| source dans', path.join(D, 'err.glsl')); } }
  return { textes, echecs };
}
