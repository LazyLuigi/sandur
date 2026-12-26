// Effets : rubans (tourbillons de bout d'aile, trainees), volutes eclairees, etincelles, vapeur, postcombustion.
import { THREE, U, pick, mat, clamp, rand, randn } from './core.js';
import { HEAD, NOISE, SKY, FOG, SHADOW, ENV, DEPTH, EXPO } from './glsl.js';
import { image, tex } from './assets.js';
import { Gerbe } from './gerbe.js';
import { Percee } from './percee.js';

const PRE = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, transparent: true, side: THREE.DoubleSide };
const CL = `
uniform sampler2D uCl; uniform sampler2D uClD;
float cloudCover(vec4 c,float d){ vec2 u=c.xy/c.w*.5+.5; if(c.w<=0.||any(lessThan(u,vec2(0.)))||any(greaterThan(u,vec2(1.)))) return 1.; float a=textureLod(uCl,u,0.).a,z=textureLod(uClD,u,0.).r; return mix(1.,a,smoothstep(z*.35,z*1.15+30.,d)); }
`;
const SOFT = DEPTH + `uniform sampler2D uDepth; uniform vec2 uRes; float soft(float k){ float d=textureLod(uDepth,gl_FragCoord.xy/uRes,0.).r; float a=linZ(d),b=linZ(gl_FragCoord.z); return sat((a-b)/k); }`;

// ---------- rubans ----------
const RV = HEAD + SKY + FOG + SHADOW + ENV + CL + `
uniform highp sampler2D uPts; uniform highp sampler2D uPar; uniform vec3 uCam; uniform float uTime; uniform mat4 projectionMatrix; uniform mat4 viewMatrix; in vec3 position;
out vec4 vC; out vec3 vUvw; out float vKind; out float vNear;
const int NP=PTS;
void main(){ int r=gl_InstanceID,v=gl_VertexID; int i=v>>1; float sd=float(v&1)*2.-1.; vec4 a=texelFetch(uPar,ivec2(0,r),0),c=texelFetch(uPar,ivec2(1,r),0),h=texelFetch(uPar,ivec2(2,r),0); int hd=int(h.x+.5),n=int(h.y+.5);
  if(n<2){ gl_Position=vec4(2.,2.,2.,1.); return; } int k=min(i,n-1); 
  #define PT(q) texelFetch(uPts,ivec2(((hd-(q)+NP*2)%NP)*2,r),0)
  vec4 p=PT(k),q0=PT(max(k-1,0)),q1=PT(min(k+1,n-1)); float la=texelFetch(uPts,ivec2(((hd-k+NP*2)%NP)*2+1,r),0).r; float s=texelFetch(uPts,ivec2(((hd-k+NP*2)%NP)*2+1,r),0).g; float age=max(uTime-p.w,0.),f=age/a.z;
  float w=a.x+a.y*pow(age,.72); vec3 dv=p.xyz-uCam; float d=length(dv); vec3 t=q0.xyz-q1.xyz; vec3 sv=normalize(cross(t,dv)+vec3(1e-5)); vec3 wb=vec3(sin(s*.021+age*1.3+c.r*9.),cos(s*.017+age*.9),sin(s*.013-age*1.1))*h.z*age; p.xyz+=wb; float mw=d*.0011; float wk=max(w,mw); 
  vec3 P=p.xyz+sv*sd*wk; float fade=smoothstep(1.,.55,f)*smoothstep(0.,h.w,age)*(k>=n-2?0.:1.)*min(1.,w/mw+.25); vec4 cp=projectionMatrix*viewMatrix*vec4(P,1.); gl_Position=cp;
  float mu=dot(normalize(dv),uSunDir); vec3 L=uSunCol*cloudShadow(p.xyz)*(.42+2.6*hg(mu,.55)+.9*hg(mu,.85))+envDiff(vec3(0.,1.,0.))*1.05; vec3 rd=dv/max(d,.1); vec3 T=fogTr(uCam,p.xyz,d); vec3 col=c.rgb*L*T+fogIn(rd)*(1.-T);
  vC=vec4(col,la*c.a*fade*cloudCover(cp,d)); vUvw=vec3(sd,s,age); vKind=a.w; vNear=smoothstep(3.,13.,d)*(a.w>.5?smoothstep(.42,.10,wk/d)*smoothstep(5.,30.,d):1.); }`; // une fumee qui passe contre la camera s'efface : elle voilerait l'avion
const RF = HEAD + SOFT + `in vec4 vC; in vec3 vUvw; in float vKind; in float vNear; out vec4 o; uniform sampler2D uNoise;
void main(){ float v=vUvw.x; float a=vC.a,sh=1.; if(!(a>=.002)) discard; float e=max(1.-v*v,0.); if(vKind<.5){ a*=e*e*(.55+.45*pow(e,6.))*(.72+.56*texture(uNoise,vec2(vUvw.y*.006,v*.06+.3)).r); } else { float n=texture(uNoise,vec2(vUvw.y*.011,v*.13+vUvw.z*.02)).r*.55+texture(uNoise,vec2(vUvw.y*.037,v*.29-vUvw.z*.04)).r*.45; n=sat((n-.5)*2.3+.5); float g=sat(vUvw.z*.45); a*=e*smoothstep(mix(-.35,.18,g),mix(.45,.95,g),n*.72+e*.42); sh=.70+.45*n; } a*=soft(2.5)*vNear; o=vec4(vC.rgb*sh*a,a); }`;

export class Ribbons {
  constructor(n, pts, shared) {
    this.n = n; this.pts = pts; this.a = new Float32Array(pts * 2 * n * 4); this.b = new Float32Array(3 * n * 4);
    const mk = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
    this.ta = mk(this.a, pts * 2, n); this.tb = mk(this.b, 3, n);
    const g = new THREE.InstancedBufferGeometry(), ix = new Uint16Array((pts - 1) * 6); for (let i = 0; i < pts - 1; i++) ix.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3], i * 6); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts * 6), 3)); g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, mat({ vertexShader: RV, fragmentShader: RF, uniforms: { uPts: { value: this.ta }, uPar: { value: this.tb }, ...shared }, defines: { PTS: pts }, ...PRE })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.free = Array.from({ length: n }, (_, i) => n - 1 - i); this.live = [];
  }
  // w0 largeur initiale, w1 croissance, life duree, kind 0 net / 1 cotonneux, wob agitation, fin temps d'apparition
  open(o) {
    let id = this.free.pop(); if (id === undefined) { const k = this.live.findIndex(r => r.done); if (k < 0) return null; id = this.live[k].id; this.live[k].dead = true; this.live.splice(k, 1); }
    const r = { id, head: 0, n: 0, s: 0, life: o.life, step: o.step || 6, lx: 0, ly: 0, lz: 0, done: false, last: 0 }; this.b.set([o.w0, o.w1, o.life, o.kind || 0, ...(o.color || [1, 1, 1]), o.alpha ?? 1, 0, 0, o.wob ?? 0.25, o.fin ?? 0.04], id * 12); this.live.push(r); return r;
  }
  put(r, i, x, y, z, t, al) { const k = (r.id * this.pts * 2 + i * 2) * 4, a = this.a; a[k] = x; a[k + 1] = y; a[k + 2] = z; a[k + 3] = t; a[k + 4] = al; a[k + 5] = r.s; }
  // la tete suit l'emetteur ; un point est fige tous les `step` metres
  push(r, x, y, z, al, t) {
    if (!r || r.dead) return; const P = this.pts; if (r.n === 0) { r.n = 2; r.head = 1; this.put(r, 0, x, y, z, t, 0); this.put(r, 1, x, y, z, t, al); r.lx = x; r.ly = y; r.lz = z; r.last = t; return; }
    const d = Math.hypot(x - r.lx, y - r.ly, z - r.lz); if (d > 400) { r.n = 0; return this.push(r, x, y, z, al, t); }
    const s0 = r.s; r.s = s0 + d; this.put(r, r.head, x, y, z, t, al); if (d > r.step) { r.head = (r.head + 1) % P; r.n = Math.min(P, r.n + 1); this.put(r, r.head, x, y, z, t, al); r.lx = x; r.ly = y; r.lz = z; } else r.s = s0; r.last = t;
  }
  close(r) { if (r) r.done = true; }
  decaler(D) { for (const r of this.live) { r.lx -= D.x; r.lz -= D.z; for (let k = r.id * this.pts * 8, n = k + this.pts * 8; k < n; k += 8) { this.a[k] -= D.x; this.a[k + 2] -= D.z; } } }
  update(t) { for (let i = this.live.length - 1; i >= 0; i--) { const r = this.live[i]; if (r.done && t - r.last > r.life) { this.b[r.id * 12 + 9] = 0; this.free.push(r.id); this.live.splice(i, 1); r.dead = true; continue; } this.b[r.id * 12 + 8] = r.head; this.b[r.id * 12 + 9] = r.n; } this.ta.needsUpdate = true; this.tb.needsUpdate = true; }
}

// ---------- volutes ----------
const PV = HEAD + SKY + EXPO + FOG + SHADOW + ENV + CL + `
in vec3 position; in vec4 iPos; in vec4 iDat; in vec4 iCol; uniform mat4 projectionMatrix; uniform mat4 viewMatrix; uniform vec3 uCam;
out vec2 vQ; out vec3 vL; flat out vec4 vD; out vec3 vSun; out vec3 vAmb; out vec4 vFog; flat out vec4 vC; flat out float vE;
void main(){ vE=eclat(); vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 dv=iPos.xyz-uCam; float d=length(dv); vec3 Z=-dv/max(d,.01); R=normalize(cross(Up,Z)+vec3(1e-5,0.,0.)); Up=cross(Z,R); float c=cos(iDat.y),s=sin(iDat.y); vec3 a=R*c+Up*s,b=Up*c-R*s; vec3 P=iPos.xyz+(a*position.x+b*position.y)*iPos.w; vec4 cp=projectionMatrix*viewMatrix*vec4(P,1.); gl_Position=cp; vQ=position.xy*.5+.5; vL=vec3(dot(uSunDir,a),dot(uSunDir,b),dot(uSunDir,Z)); vD=iDat; vD.w*=smoothstep(iPos.w*.25,iPos.w*1.1+2.,d); vC=iCol;
  vec3 T=fogTr(uCam,iPos.xyz,d); vec3 rd=dv/max(d,.01); vSun=uSunCol*cloudShadow(iPos.xyz)*T; vAmb=envDiff(vec3(0.,1.,0.))*T; vFog=vec4(fogIn(rd)*(1.-T),cloudCover(projectionMatrix*viewMatrix*vec4(iPos.xyz,1.),d)*0.+1.); vFog.a=cloudCover(projectionMatrix*viewMatrix*vec4(iPos.xyz,1.),d); }`;
const PF = HEAD + SOFT + `in vec2 vQ; in vec3 vL; flat in vec4 vD; in vec3 vSun; in vec3 vAmb; in vec4 vFog; flat in vec4 vC; flat in float vE; out vec4 o; uniform sampler2D uS1; uniform sampler2D uS2; uniform sampler2D uS3;
vec2 cell(float f){ return vec2(mod(f,8.),floor(f/8.)); }
void main(){ if(vD.w<.003) discard; vec2 q=vec2(vQ.x,1.-vQ.y); q=clamp(q,.012,.988); float f=clamp(vD.x,0.,.999)*63.; vec2 u=(cell(floor(f))+q)/8.; vec3 a=texture(uS1,u).rgb,b=texture(uS2,u).rgb,c=texture(uS3,u).rgb;
  #ifdef MIXF
  vec2 u2=(cell(min(floor(f)+1.,63.))+q)/8.; float m=fract(f); a=mix(a,texture(uS1,u2).rgb,m); b=mix(b,texture(uS2,u2).rgb,m); c=mix(c,texture(uS3,u2).rgb,m);
  #endif
  float al=c.r*vD.w; al=1.-pow(1.-min(al,.995),vC.a); if(al<.004) discard; a=pow(a,vec3(1.6)); b=pow(b,vec3(1.6)); vec3 l=normalize(vL),w=l*l; float li=w.x*(l.x>0.?a.r:a.g)+w.y*(l.y>0.?a.b:b.r)+w.z*(l.z>0.?b.g:b.b*1.5); float am=.42*a.b+.22*(a.r+a.g)*.5+.20*b.g+.16*b.r;
  vec3 col=vC.rgb*(vSun*li*1.05+vAmb*(am*.95+.12))+vFog.rgb; float h=vD.z*c.b*(.72+.56*b.b); vec3 em=vec3(1.,.24,.035)*pow(h,1.45)*34.+vec3(1.,.55,.16)*pow(h,2.8)*70.+vec3(1.,.82,.55)*pow(h,6.)*90.; em*=vE*5.0; // un vrai feu est dix fois plus clair que ce qu'il eclaire : c'est lui qui fait le halo
  col=col*(1.-.6*sat(h*1.4))+em; al*=soft(3.5)*vFog.a; o=vec4(col*al,al); }`;

export class Puffs {
  constructor(n, shared, S, mixf) {
    this.n = n; this.c = 0; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = ['iPos', 'iDat', 'iCol'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; });
    this.P = []; for (let i = 0; i < n; i++) this.P.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 1, s1: 2, t: 0, life: 1, rot: 0, rv: 0, heat: 0, hk: 1, al: 1, r: 1, g: 1, b: 1, den: 1, drag: 1, f0: 0, f1: 1, rise: 0, d: 0, pres: 0 });
    this.ord = []; this.k = 0; this.mesh = new THREE.Mesh(g, mat({ vertexShader: PV, fragmentShader: PF, uniforms: { uS1: { value: S[0] }, uS2: { value: S[1] }, uS3: { value: S[2] }, ...shared }, defines: mixf ? { MIXF: 1 } : {}, ...PRE })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  add(x, y, z, o) {
    let p = null; for (let i = 0; i < 24; i++) { const q = this.P[this.k]; this.k = (this.k + 1) % this.n; if (!q.on) { p = q; break; } } if (!p) { p = this.P[this.k]; this.k = (this.k + 1) % this.n; }
    p.on = true; p.x = x; p.y = y; p.z = z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.s0 = o.s0 || 1; p.s1 = o.s1 || 3; p.t = 0; p.life = o.life || 1; p.rot = rand(6.28); p.rv = randn() * (o.rv ?? 0.3); p.heat = o.heat || 0; p.hk = o.hk || 2; p.al = o.al ?? 1; p.r = o.r ?? 0.8; p.g = o.g ?? p.r; p.b = o.b ?? p.r; p.den = o.den || 1; p.drag = o.drag ?? 1.5; p.f0 = o.f0 || 0; p.f1 = o.f1 ?? 1; p.rise = o.rise || 0; p.pres = o.pres || 0; return p;
  }
  update(dt) {
    const c = U.uCam.value, L = this.ord; L.length = 0;
    for (const p of this.P) { if (!p.on) continue; p.t += dt; if (p.t >= p.life) { p.on = false; continue; } const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k + p.rise * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.rv * dt; p.d = (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2; L.push(p); }
    L.sort((a, b) => b.d - a.d); const [A, B, C] = this.at, a = A.array, b = B.array, q = C.array; let i = 0;
    for (const p of L) { const f = p.t / p.life, e = 1 - (1 - f) * (1 - f), k = i * 4; a[k] = p.x; a[k + 1] = p.y; a[k + 2] = p.z; a[k + 3] = p.s0 + (p.s1 - p.s0) * e; b[k] = p.f0 + (p.f1 - p.f0) * f; b[k + 1] = p.rot; b[k + 2] = p.heat * Math.exp(-p.hk * p.t); b[k + 3] = p.al * Math.min(1, p.t * 14) * (f > 0.55 ? 1 - (f - 0.55) / 0.45 : 1) * (p.pres && p.d < p.pres * p.pres ? clamp(Math.sqrt(p.d) / p.pres * 1.5 - 0.5, 0, 1) : 1); /* pres : s'efface a cette distance de la camera */ q[k] = p.r; q[k + 1] = p.g; q[k + 2] = p.b; q[k + 3] = p.den; i++; }
    this.mesh.geometry.instanceCount = i; this.mesh.visible = i > 0; for (const t of this.at) { t.clearUpdateRanges(); t.addUpdateRange(0, i * 4); t.needsUpdate = true; }
  }
}

// ---------- etincelles, tracantes, halos ----------
const SV = HEAD + SKY + EXPO + FOG + CL + `
in vec3 position; in vec4 iA; in vec4 iB; in vec4 iC; uniform mat4 projectionMatrix; uniform mat4 viewMatrix; uniform vec3 uCam; out vec2 vQ; out vec3 vC; flat out float vR;
void main(){ vec3 p=iA.xyz; vec3 dv=p-uCam; float d=length(dv); vec3 Z=-dv/max(d,.01); float len=length(iB.xyz); float w=max(iA.w,d*.0009); vec3 P; if(len>.001){ vec3 t=iB.xyz/len; vec3 s=normalize(cross(t,Z)+1e-5); P=p+t*position.y*(len*.5)+s*position.x*w; vR=0.; } else { vec3 R=normalize(cross(vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]),Z)),Up=cross(Z,R); P=p+(R*position.x+Up*position.y)*w; vR=1.; } vec4 c=projectionMatrix*viewMatrix*vec4(P,1.); gl_Position=c; vQ=position.xy; vec3 T=fogTr(uCam,p,d); vC=iC.rgb*iC.a*2.3*eclat()*T*cloudCover(projectionMatrix*viewMatrix*vec4(p,1.),d)*min(1.,iA.w/w+.35)*(len>.001?smoothstep(4.,13.,d):1.); }`; // une tracante contre l'objectif ferait un grand triangle
const SF = HEAD + SOFT + `in vec2 vQ; in vec3 vC; flat in float vR; out vec4 o; void main(){ float a; if(vR>.5){ float r=length(vQ); if(r>1.) discard; a=.42*pow(1.-r,4.6)+1.7*smoothstep(.20,.0,r); } // un coeur petit et tres vif ; le halo vient de l'objectif (post.js)
   else { float e=1.-vQ.x*vQ.x; a=e*e*smoothstep(1.,.6,abs(vQ.y)); } a*=soft(vR>.5?2.:.5); o=vec4(vC*a,a*.5*sat(dot(vC,vec3(.6)))); }`;
export class Sparks {
  constructor(n, shared) {
    this.n = n; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = ['iA', 'iB', 'iC'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); this.S = []; this.i = 0;
    this.mesh = new THREE.Mesh(g, mat({ vertexShader: SV, fragmentShader: SF, uniforms: shared, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true, side: THREE.DoubleSide })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  begin() { this.i = 0; }
  // instantane : a redonner chaque image
  draw(x, y, z, w, tx, ty, tz, r, g, b, k) { if (this.i >= this.n) return; const q = this.i++ * 4, [A, B, C] = this.at; A.array[q] = x; A.array[q + 1] = y; A.array[q + 2] = z; A.array[q + 3] = w; B.array[q] = tx; B.array[q + 1] = ty; B.array[q + 2] = tz; C.array[q] = r; C.array[q + 1] = g; C.array[q + 2] = b; C.array[q + 3] = k; }
  spawn(x, y, z, vx, vy, vz, life, w, r, g, b, k) { if (this.S.length < this.n * 0.6) this.S.push({ x, y, z, vx, vy, vz, t: 0, life, w, r, g, b, k }); }
  end(dt, ground) {
    for (let i = this.S.length - 1; i >= 0; i--) { const s = this.S[i]; s.t += dt; if (s.t > s.life) { this.S[i] = this.S[this.S.length - 1]; this.S.pop(); continue; } const d = Math.exp(-0.9 * dt); s.vx *= d; s.vz *= d; s.vy = s.vy * d - 9.8 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; const f = 1 - s.t / s.life, l = 0.045; this.draw(s.x, s.y, s.z, s.w, s.vx * l, s.vy * l, s.vz * l, s.r, s.g * (0.5 + 0.5 * f), s.b * f, s.k * f); }
    this.mesh.geometry.instanceCount = this.i; this.mesh.visible = this.i > 0; for (const t of this.at) { t.clearUpdateRanges(); t.addUpdateRange(0, this.i * 4); t.needsUpdate = true; }
  }
}

// ---------- vapeur de condensation autour de l'avion (volume) ----------
const WV = HEAD + `in vec3 position; uniform mat4 modelMatrix; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; out vec3 vL; void main(){ vL=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const WF = HEAD + NOISE + SKY + SHADOW + ENV + SOFT + `
in vec3 vL; out vec4 o; uniform mat4 uInv; uniform mat4 modelMatrix; uniform sampler3D uDetail; uniform float uTime; uniform float uFrame; uniform vec2 uI; uniform vec3 uFwd;
#define JD 6.
const vec3 B0=vec3(-8.2,-4.7,-5.4),B1=vec3(8.2,4.9,10.5);
// passage du mur du son : une jupe de vapeur accrochee a l'onde de choc, au-dessus de l'aile. Front net, frange dechiree, stries qui filent vers l'arriere
// (d'apres jet-threejs-video, M7mdt7, licence MIT)
float jupe(vec3 p,float n,float m){ float r=length(vec2(p.x*.76,(p.y-.05)*1.18)),b=p.z-(r*.34-.15); return smoothstep(0.,1.5,b+(n-.5)*1.6)*exp(-max(b,0.)*mix(1.15,.36,n))*smoothstep(5.9,3.2,r+n*2.6-.6)*smoothstep(1.3,2.8,r)*smoothstep(-1.8,1.1,p.y)*smoothstep(.20,.62,n*.6+m*.5); }
float dens(vec3 p){ float ax=abs(p.x); float d=0.;
  if(uI.x>.01){ float zl=-2.05+(ax-1.55)*.88; float cz=p.z-zl; float th=.16+.34*sat(cz*.24); float yy=(p.y-.30-th*.6)/th; float sh=exp(-yy*yy)*smoothstep(.15,1.5,cz)*exp(-max(p.z-3.6,0.)*.42)*smoothstep(7.1,6.0,ax)*smoothstep(.9,1.7,ax); float k=(p.z+4.6)/9.; vec2 vc=vec2(1.35+1.25*sat(k),.55+1.0*sat(k)); float vr=.10+.34*sat(k); float vx=exp(-dot(vec2(ax,p.y)-vc,vec2(ax,p.y)-vc)/(vr*vr))*smoothstep(-.02,.12,k)*exp(-max(p.z-5.,0.)*.5); d+=uI.x*(sh*.85+vx*1.15); }
  return d; }
float bruitJ(vec3 p,out float m){ float an=atan(p.x,p.y+.4),r=length(p.xy); m=textureLod(uDetail,vec3(an*1.05,r*.05,p.z*.045-uTime*2.6),0.).r; return textureLod(uDetail,vec3(an*.34,r*.022,p.z*.026-uTime*1.7),0.).r; }
void main(){ vec3 ro=(uInv*vec4(uCam,1.)).xyz; vec3 rd=vL-ro; float L=length(rd); rd/=L; vec3 b0=B0,b1=B1; if(uI.y<=.01){ b0=vec3(-7.3,-.15,-4.7); b1=vec3(7.3,2.05,9.5); } vec3 a=(b0-ro)/rd,b=(b1-ro)/rd; vec3 mn=min(a,b),mx=max(a,b); float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(mx.x,min(mx.y,mx.z)); vec3 wd=normalize(mat3(modelMatrix)*rd); float z=linZ(textureLod(uDepth,gl_FragCoord.xy/uRes,0.).r)/max(dot(wd,uFwd),.05); t1=min(t1,z); float on=step(t0,t1-.001); t1=max(t1,t0+.001);
  float dt=(t1-t0)/float(VST); ivec2 px=ivec2(gl_FragCoord.xy)&1; vec2 pq=vec2(px); float t=t0+dt*(float(px.y==0?px.x*2:3-px.x*2)+ign(floor(gl_FragCoord.xy*.5),mod(uFrame,32.)))*.25; float T=1.; vec3 C=vec3(0.); vec3 s=normalize((uInv*vec4(uSunDir,0.)).xyz); float mu=dot(wd,uSunDir); vec3 P0=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; vec3 S=uSunCol*cloudShadow(P0)*(.55+3.2*hg(mu,.6)),A=envDiff(vec3(0.,1.,0.))*1.15;
  if(on>.5) for(int i=0;i<VST;i++){ vec3 p=ro+rd*t; if(uI.y>.01&&p.z>-1.2&&p.z<7.&&p.y>-1.8){ float m,n=bruitJ(p,m),d=uI.y*jupe(p,n,m); if(d>.004){ float sh=uI.y*(jupe(p+s*.6,n,m)*.9+jupe(p+s*1.6,.5,.5)*1.2),e=exp(-d*dt*JD); C+=T*(1.-e)*(S*1.3*(.25+.75*exp(-sh*1.4))+A); T*=e; } } float d=dens(p); if(d>.02){ vec3 q=p*vec3(.19,.19,.050)-vec3(0.,0.,uTime*2.9); float n=textureLod(uDetail,q,0.).r*.62+textureLod(uDetail,q*2.7+.3,0.).r*.38; d=sat(d*1.55-(1.-n)*1.15)*1.25; if(d>0.){ float sh=dens(p+s*.5)*.8+dens(p+s*1.2)*.6; float e=exp(-d*dt*1.35); C+=T*(1.-e)*(S*exp(-sh*.9)+A*.8); T*=e; if(T<.03) break; } } t+=dt; }
  // les quatre pixels d'un bloc tirent chacun d'autres profondeurs : leur moyenne remplace le grain par un fondu
  vec4 v=vec4(C,1.-T); v-=(pq.x-.5)*dFdx(v)*dFdx(pq.x); v-=(pq.y-.5)*dFdy(v)*dFdy(pq.y); if(v.a<.004) discard; o=max(v,vec4(0.)); }`;

// ---------- postcombustion ----------
// Volume parcouru dans un cylindre derriere chaque tuyere : gaine bleutee a la sortie, corps orange translucide, disques de choc
// reguliers, coeur blanc. De l'arriere, le regard traverse toute la flamme : elle brille ; de cote, on voit au travers.
const JV = HEAD + `uniform float uNight;
` + EXPO + `in vec3 position; in vec3 normal; uniform mat4 modelMatrix; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; uniform vec3 uCam; uniform float uAB; out vec3 vL; flat out vec3 vO; flat out vec4 vE;
void main(){ float L=1.3+uAB*6.9; vec3 p=vec3(position.xy*1.05,position.z*(L+.35)-.30); vL=p; mat3 M=mat3(modelMatrix); float s2=dot(M[0],M[0]); vO=(uCam-modelMatrix[3].xyz)*M/s2; vE=vec4(eclat(),L,sqrt(s2),0.); gl_Position=projectionMatrix*modelViewMatrix*vec4(p+normal*0.,1.); }`;
const JF = HEAD + NOISE + DEPTH + `in vec3 vL; flat in vec3 vO; flat in vec4 vE; out vec4 o; uniform float uAB; uniform float uTime; uniform float uFrame; uniform vec3 uFwd; uniform vec2 uRes; uniform mat4 modelMatrix; uniform sampler2D uNoise; uniform sampler2D uDepth;
void main(){ vec3 rd=normalize(vL-vO); float a=max(dot(rd.xy,rd.xy),1e-5),b=dot(vO.xy,rd.xy),h=b*b-a*(dot(vO.xy,vO.xy)-1.); if(h<=0.) discard; h=sqrt(h); float iz=1./(abs(rd.z)<1e-4?1e-4:rd.z),z0=(-.25-vO.z)*iz,z1=(vE.y-vO.z)*iz; float t0=max(max((-b-h)/a,min(z0,z1)),0.),t1=min((-b+h)/a,max(z0,z1));
  vec3 wd=normalize(mat3(modelMatrix)*rd); t1=min(t1,linZ(textureLod(uDepth,gl_FragCoord.xy/uRes,0.).r)/max(dot(wd,uFwd),.05)/vE.z+.05); if(t1<=t0) discard;
  float dt=(t1-t0)/float(JST),n=.5+(ign(gl_FragCoord.xy,mod(uFrame,32.))-.5)*.45; vec3 C=vec3(0.); float vac=.88+.12*sin(uTime*71.)*sin(uTime*47.+1.3); vec3 co=mix(vec3(1.,.30,.05),vec3(1.,.76,.48),smoothstep(.15,.75,uAB)); // a petit feu, le coeur est orange
  for(int i=0;i<JST;i++){ vec3 p=vO+rd*(t0+dt*(float(i)+n)); float zm=max(p.z,0.),z=zm/vE.y,q=textureLod(uNoise,vec2(p.x*.33+p.y*.21,zm*.13-uTime*4.6),0.).r-.5,q2=textureLod(uNoise,vec2(p.y*.9-p.x*.5,zm*.42-uTime*8.3),0.).r-.5; float r=length(p.xy)*(1.+(q*.9+q2*.7)*smoothstep(.05,.9,z));
    float w=mix(.47,.17,smoothstep(0.,.95,z))*(1.+.11*cos(zm*5.46)*(1.-z)),e=exp(-r*r/(w*w)*1.7),f=1.-smoothstep(.30,1.,z); f*=f*(.72+.9*(q+q2)*smoothstep(.1,.8,z)+.28);
    float d=(fract(zm/1.15-.12)-.5)*1.15/.21,dia=exp(-d*d-r*r/(w*w*.13))*exp(-zm*.42)*step(.35,zm); // disques de Mach
    C+=(mix(vec3(.30,.42,1.)*1.15,vec3(1.,.37,.10)*1.75,smoothstep(.02,.42,z))*e*max(f,0.)+vec3(1.,.70,.42)*dia*8.5+co*exp(-zm*1.5-r*r*15.)*9.5)*dt; }
  C*=vE.x*vE.z*uAB*mix(.06,1.,smoothstep(.10,.85,uAB))*vac*3.2; o=vec4(min(C,vec3(400.)),sat(dot(C,vec3(.3)))); }`;

export class FX {
  constructor(engine, base) { this.e = engine; this.base = base; this.lueur = new THREE.Vector4(); }
  async load() {
    const q = this.e.q, S = (await Promise.all([1, 2, 3].map(i => image(this.base + `smoke${i}.webp`)))).map(x => tex(x, { anisotropy: 1 }));
    this.dyn = { uDepth: { value: null }, uCl: { value: null }, uClD: { value: null } };
    const sh = this.sh = { ...pick('uSkyLut', 'uSunDir', 'uSunCol', 'uNight', 'uFog', 'uCloudSh', 'uCloudShC', 'uEnvF', 'uNoise', 'uCam', 'uCamD', 'uRay', 'uNear', 'uFar', 'uTime', 'uFrame', 'uRes', 'uDetail', 'uExpT', 'uExp', 'uFwd'), ...this.dyn };
    this.rib = new Ribbons(72, 96, sh); this.puffs = new Puffs(q.puffs, sh, S, q.puffs > 600); this.sparks = new Sparks(900, sh);
    const box = new THREE.BoxGeometry(16.4, 9.6, 15.9); box.translate(0, 0.1, 2.55); this.uVap = { uInv: { value: new THREE.Matrix4() }, uI: { value: new THREE.Vector2() }, uFwd: { value: new THREE.Vector3() } };
    this.vap = new THREE.Mesh(box, mat({ vertexShader: WV, fragmentShader: WF, uniforms: { ...sh, ...this.uVap }, defines: { VST: q.vapor }, ...PRE, side: THREE.BackSide })); this.vap.matrixAutoUpdate = false; this.vap.frustumCulled = false; this.vap.renderOrder = 3; this.vap.visible = false;
    const n = 14, p = [], nn = [], ix = []; for (let j = 0; j < 2; j++) for (let i = 0; i <= n; i++) { const a = i / n * 6.28319; p.push(Math.cos(a), Math.sin(a), j); nn.push(Math.cos(a), Math.sin(a), 0); } const c0 = p.length / 3; p.push(0, 0, 0, 0, 0, 1); nn.push(0, 0, -1, 0, 0, 1); for (let i = 0; i < n; i++) { const a = i, b = i + n + 1; ix.push(a, a + 1, b, a + 1, b + 1, b, c0, a + 1, a, c0 + 1, b, b + 1); }
    const jg = new THREE.BufferGeometry(); jg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); jg.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); jg.setIndex(ix); this.uAB = { value: 0 }; const jmat = (u, pas) => mat({ vertexShader: JV, fragmentShader: JF, uniforms: { ...sh, uAB: u }, defines: { JST: pas }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true, side: THREE.BackSide }), jm = jmat(this.uAB, q.flamme || 14);
    this.jet = new THREE.Group(); for (const x of [-1.01, 1.01]) { const j = new THREE.Mesh(jg, jm); j.position.set(x, 0, 8.05); j.frustumCulled = false; j.renderOrder = 3; this.jet.add(j); } this.jet.visible = false; this.debris = [];
    this.jets = [0, 1, 2].map(() => { const u = { value: 0 }, m = jmat(u, 6), g = new THREE.Group(); for (const x of [-1.01, 1.01]) { const j = new THREE.Mesh(jg, m); j.position.set(x, 0, 8.05); j.frustumCulled = false; j.renderOrder = 3; g.add(j); } g.visible = false; g.u = u; this.e.fx.add(g); return g; }); // ceux des ailiers
    this.percee = new Percee(); this.gerbe = this.e.eau = new Gerbe(this.e, sh); if (this.gerbe.go) this.e.fx.add(this.gerbe.go); this.e.fx.add(this.rib.mesh, this.gerbe.pose2, this.puffs.mesh, this.sparks.mesh, this.vap, this.jet); this.flashes = [];
  }
  bind() { const p = this.e.post, c = this.e.clouds; this.dyn.uDepth.value = p.A.depthTexture; this.dyn.uCl.value = c.out ? c.out.textures[0] : c.h0.textures[0]; this.dyn.uClD.value = c.out ? c.out.textures[1] : c.h0.textures[1]; }
  // hero : { group, vapG, vapM, ab }
  hero(g, vapG, vapM, ab, visible) { g.updateMatrixWorld(); /* sinon la vapeur suivait l'avion avec une image de retard, plusieurs metres derriere lui */ this.uVap.uI.value.set(vapG, vapM); this.vap.visible = visible && (vapG > 0.03 || vapM > 0.03); if (this.vap.visible) { this.vap.matrix.copy(g.matrixWorld); this.uVap.uInv.value.copy(g.matrixWorld).invert(); this.e.cam.getWorldDirection(this.uVap.uFwd.value); } this.uAB.value = ab; { const f = U.uFeu.value; f.set(0, 0.05, 10.2, 1).applyMatrix4(g.matrixWorld); f.w = visible ? ab * (0.9 + 0.1 * Math.sin(U.uTime.value * 63)) : 0; } this.jet.visible = visible && ab > 0.02; if (this.jet.visible) { this.jet.position.copy(g.position); this.jet.quaternion.copy(g.quaternion); } }
  jetAilier(i, g, ab) { const j = this.jets[i]; if (!j) return; j.visible = !!g && ab > 0.02; if (j.visible) { j.position.copy(g.position); j.quaternion.copy(g.quaternion); j.scale.copy(g.scale); j.u.value = ab; } }
  flash(x, y, z, k, r = 1, g = 0.6, b = 0.3) { this.flashes.push({ x, y, z, k, r, g, b, t: 0 }); }
  explosion(x, y, z, s = 1, vx = 0, vy = 0, vz = 0, water = false) {
    const P = this.puffs, k = 0.35;
    if (water) { for (let i = 0; i < 16 * Math.min(1.4, s); i++) P.add(x + randn() * 5 * s, y + rand(3), z + randn() * 5 * s, { vx: randn() * 13 * s, vy: rand(46, 14) * s, vz: randn() * 13 * s, s0: 3 * s, s1: 15 * s, life: rand(2.6, 1.5), r: 0.92, g: 0.95, b: 0.97, drag: 1.5, rise: -15, den: 1.5, f0: 0.3 }); return; }
    // boule de feu : coeur brulant qui se couvre de suie, puis colonne de fumee
    for (let i = 0; i < 13 * Math.min(1.5, s); i++) { const a = rand(3, 0), n = rand(0.075, 0.04); P.add(x + randn() * 3 * s, y + randn() * 3 * s, z + randn() * 3 * s, { vx: vx * k + randn() * 34 * s, vy: vy * k + randn() * 28 * s + 7, vz: vz * k + randn() * 34 * s, s0: (2.2 + a) * s, s1: (11 + a * 3.4) * s, life: rand(4.2, 2.2), heat: rand(1.35, 0.95), hk: rand(1.9, 0.85), r: n * 1.12, g: n, b: n * 0.92, drag: 2.0, rise: 4.2, den: 2.8 }); }
    for (let i = 0; i < 7 * Math.min(1.4, s); i++) P.add(x + randn() * 1.5, y + randn() * 1.5, z + randn() * 1.5, { vx: vx * k + randn() * 62 * s, vy: vy * k + randn() * 56 * s, vz: vz * k + randn() * 62 * s, s0: 1.4 * s, s1: rand(9, 5) * s, life: rand(0.75, 0.4), heat: 1.5, hk: 2.6, r: 0.1, g: 0.08, b: 0.07, drag: 3.2, den: 1.8, f0: 0.1 });
    for (let i = 0, n = Math.round((this.e.q.puffs > 600 ? 7 : 4) * Math.min(1.3, s)); i < n; i++) this.debris.push({ x, y, z, vx: vx * 0.6 + randn() * 78 * s, vy: vy * 0.6 + rand(62, 4) * s, vz: vz * 0.6 + randn() * 78 * s, t: 0, life: rand(1.7, 0.8), e: 0 });
    for (let i = 0; i < 46 * s; i++) this.sparks.spawn(x, y, z, vx * 0.5 + randn() * 120, vy * 0.5 + randn() * 120 + 10, vz * 0.5 + randn() * 120, rand(1.6, 0.5), 0.12, 1, 0.55, 0.20, 34);
    this.flash(x, y, z, 90 * s);
  }
  decaler(D) { this.rib.decaler(D); this.gerbe.decaler(D); for (const p of this.puffs.P) { p.x -= D.x; p.z -= D.z; } for (const q of this.sparks.S) { q.x -= D.x; q.z -= D.z; } } // tout ce qui flotte suit le recalage du vol
  update(dt, t) {
    for (let i = this.debris.length - 1; i >= 0; i--) { // morceaux en feu : chacun tire sa trainee
      const d = this.debris[i]; d.t += dt; if (d.t > d.life) { this.rib.close(d.r); this.debris.splice(i, 1); continue; } const f = 1 - d.t / d.life, q = Math.exp(-0.75 * dt); d.vx *= q; d.vz *= q; d.vy = d.vy * q - 11 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; this.sparks.draw(d.x, d.y, d.z, 1.1 + f, 0, 0, 0, 1, 0.5, 0.16, 9 * f);
      if (d.r === undefined) { const n = rand(0.13, 0.07); d.r = this.rib.open({ w0: 0.55, w1: 1.9, life: 2.4, kind: 1, color: [n * 1.05, n, n * 0.95], alpha: 0.95, step: 2.2, wob: 0.5 }); } this.rib.push(d.r, d.x, d.y, d.z, 0.25 + 0.75 * f, t);
      d.e -= dt; if (d.e <= 0) { d.e = 0.05; this.puffs.add(d.x, d.y, d.z, { vx: d.vx * 0.55, vy: d.vy * 0.55, vz: d.vz * 0.55, s0: 0.6 + 0.5 * f, s1: 1.6 + 1.6 * f, life: 0.38, heat: 1.25 * f, hk: 4, r: 0.1, g: 0.09, b: 0.08, den: 1.5, f0: 0.12, al: 0.3 + 0.7 * f }); }
    }
    this.rib.update(t); this.percee.update(t); this.gerbe.update(t, this.e.cam.position); this.puffs.update(dt); let best = null;
    for (let i = this.flashes.length - 1; i >= 0; i--) { const f = this.flashes[i]; f.t += dt; const k = f.k * Math.exp(-f.t * 15); if (f.t > 0.4) { this.flashes.splice(i, 1); continue; } this.sparks.draw(f.x, f.y, f.z, 5 + f.k * 0.40 * (0.6 + f.t * 2.4), 0, 0, 0, f.r, f.g, f.b, k * 0.34); if (!best || k > best.k0) { best = f; best.k0 = k; } }
    if (best) { U.uFlash.value.set(best.x, best.y, best.z, clamp(best.k0 / 20, 0, 4)); U.uFlashCol.value.set(best.r * 14, best.g * 14, best.b * 14); } else U.uFlash.value.w = 0; { const l = this.lueur; if (l.w > U.uFlash.value.w) { U.uFlash.value.copy(l); U.uFlashCol.value.set(14, 8.2, 3.6); } } // le moteur d'un missile qui frole l'avion eclaire son fuselage
  }
}
