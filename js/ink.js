// Encre : traits, arcs, disques et textes de l'affichage, regroupes en un seul dessin dans le canevas 3D.
// Un second canevas 2D plein ecran coute cher sur telephone ; ici tout part en une passe de petits rectangles.
import { THREE, mat } from './core.js';

const CARS = ' !"#%&\'()*+,-./0123456789:;<=>?ABCDEFGHIJKLMNOPQRSTUVWXYZ[]_abcdefghijklmnopqrstuvwxyz|×°«»“”’…àâäçéèêëîïôöùûüÿœæÀÂÇÉÈÊËÎÏÔÙÛŒí';
const FIN = ' .,:’\'!|', POINT = q => q === ',' || q === '.', SERRE = q => POINT(q) ? 0.50 : FIN.includes(q) ? 0.58 : 1, EM = 40, CW = 34, CH = 54, BY = 39, COL = 30, AW = 1024, AH = 1024; // cellule de l'atlas, en pixels

const VS = `precision highp float; in vec3 position; in vec4 iA; in vec4 iB; in vec4 iC; in vec4 iD; uniform vec2 uWH; out vec2 vP; flat out vec4 fA; flat out vec4 fB; flat out vec4 fC; flat out vec4 fD;
void main(){ vec2 q=position.xy; float T=iB.w; vec2 c,e,ax=vec2(1.,0.); fA=iA;
  if(T<.5){ vec2 d=iA.zw-iA.xy; float L=length(d); ax=L>1e-4?d/L:ax; c=(iA.xy+iA.zw)*.5; e=vec2(L*.5+iB.x+2.5,iB.x+2.5); fA.x=L; }
  else if(T<1.5){ c=iA.xy; e=vec2(iA.z+iA.w+2.5); }
  else if(T<2.5){ c=iA.xy+iA.zw*.5; e=iA.zw*.5+1.; }
  else if(T<3.5){ c=iA.xy; e=vec2(iA.z+1.5); }
  else if(T<4.5){ c=iA.xy+iA.zw*.5; e=iA.zw*.5; }
  else { c=iA.xy; e=vec2(iA.z+1.5); }
  vP=q*e; vec2 p=c+ax*vP.x+vec2(-ax.y,ax.x)*vP.y; fB=iB; fC=iC; fD=iD; gl_Position=vec4(p.x/uWH.x*2.-1.,1.-p.y/uWH.y*2.,0.,1.); }`;
const FS = `precision highp float; in vec2 vP; flat in vec4 fA; flat in vec4 fB; flat in vec4 fC; flat in vec4 fD; out vec4 o; uniform float uD; uniform sampler2D uAtlas; uniform sampler2D uMap;
float cv(float d){ return clamp(.5-d*uD,0.,1.); }
void main(){ float T=fB.w,li=0.,ou=0.,ao=.40; vec3 col=fC.rgb;
  if(T<.5){ float s=vP.x,h=fA.x*.5; vec2 q=vec2(max(abs(s)-h,0.),vP.y); float d=length(q)-fB.x; if(fB.y>0.){ float m=mod(s+h,fB.y+fB.z); d=max(d,max(m-fB.y,-m)); } li=cv(d); ou=cv(d-1.); }
  else if(T<1.5){ float r=length(vP); float d=abs(r-fA.z)-fA.w; if(fB.y<6.28){ float a=atan(vP.y,vP.x)-fB.x; a=mod(a,6.2831853); float g=a>fB.y?min(a-fB.y,6.2831853-a)*r:0.; d=max(d,g-fA.w); } li=cv(d); ou=cv(d-1.); }
  else if(T<2.5){ vec2 q=abs(vP)-fA.zw*.5; li=cv(max(q.x,q.y)); }
  else if(T<3.5) li=cv(length(vP)-fA.z);
  else if(T<4.5){ vec2 t=textureLod(uAtlas,mix(fD.xy,fD.zw,vP/fA.zw+.5),fB.x).rg; li=smoothstep(.12,.82,t.r); ou=t.g; ao=.46; }
  else { float r=length(vP),k=cv(r-fA.z); vec2 q=vec2(vP.x*fB.x-vP.y*fB.y,vP.x*fB.y+vP.y*fB.x)*fB.z; vec2 u=fD.xy+q; vec4 m=(u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.)?texture(uMap,u):vec4(.22,.35,.40,.15); vec3 b=vec3(.040,.067,.082); float a=.46; b=mix(b,m.rgb,m.a*.62); a=mix(a,1.,m.a*.62); o=vec4(b*a,a)*k*fC.a; return; }
  float d=ou*ao*(1.-li); float a=(li+d)*fC.a; o=vec4((col*li+vec3(.031,.055,.071)*d)*fC.a,a); }`;

export class Ink {
  constructor(r, max = 1100) {
    this.r = r; this.max = max; this.n = 0; const d = this.d = new Float32Array(max * 16), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const b = this.b = new THREE.InstancedInterleavedBuffer(d, 16); b.setUsage(THREE.DynamicDrawUsage); ['iA', 'iB', 'iC', 'iD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
    this.atlas(); const m = this.m = mat({ vertexShader: VS, fragmentShader: FS, uniforms: { uWH: { value: new THREE.Vector2(1, 1) }, uD: { value: 1 }, uAtlas: { value: this.tex }, uMap: { value: null } }, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide });
    this.g = g; const x = new THREE.Mesh(g, m); x.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(x); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.al = 1;
  }
  atlas() { // rouge : plein de la lettre, vert : contour sombre
    const c = this.cv || (this.cv = document.createElement('canvas')); c.width = AW; c.height = AH; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, AW, AH); x.globalCompositeOperation = 'lighter'; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; this.ix = new Map(); let k = 0;
    for (const w of [400, 700]) { x.font = `${w} ${EM}px "B612 Mono","B612",ui-monospace,Menlo,Consolas,monospace`; this.adv = x.measureText('0').width / EM; for (const s of CARS) { const X = (k % COL) * CW, Y = Math.floor(k / COL) * CH; x.save(); x.beginPath(); x.rect(X, Y, CW, CH); x.clip(); const wd = x.measureText(s).width, ox = X + (CW - this.adv * EM) / 2 + (this.adv * EM - wd) / 2; x.lineWidth = 7; x.strokeStyle = '#0f0'; x.strokeText(s, ox, Y + BY); x.fillStyle = '#f00'; x.fillText(s, ox, Y + BY); x.restore(); this.ix.set((w > 400 ? 'b' : 'n') + s, [(X + 1) / AW, (Y + 1.6) / AH, (X + CW - 1) / AW, (Y + CH - 1.6) / AH] /* un peu en retrait : la lettre voisine ne deborde pas */); k++; } }
    if (!this.tex) { this.tex = new THREE.CanvasTexture(c); this.tex.flipY = false; this.tex.colorSpace = THREE.NoColorSpace; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.magFilter = THREE.LinearFilter; this.tex.generateMipmaps = true; } this.tex.needsUpdate = true;
  }
  map(canvas) { const t = new THREE.CanvasTexture(canvas); t.flipY = false; t.colorSpace = THREE.NoColorSpace; this.m.uniforms.uMap.value = t; }
  begin(W, H, dpr) { this.n = 0; this.al = 1; this.m.uniforms.uWH.value.set(W, H); this.m.uniforms.uD.value = dpr; }
  put(a0, a1, a2, a3, b0, b1, b2, t, c, al, d0 = 0, d1 = 0, d2 = 0, d3 = 0) { al *= this.al; if (this.n >= this.max || al < 0.004) return; const d = this.d, i = this.n++ * 16; d[i] = a0; d[i + 1] = a1; d[i + 2] = a2; d[i + 3] = a3; d[i + 4] = b0; d[i + 5] = b1; d[i + 6] = b2; d[i + 7] = t; d[i + 8] = c[0]; d[i + 9] = c[1]; d[i + 10] = c[2]; d[i + 11] = al; d[i + 12] = d0; d[i + 13] = d1; d[i + 14] = d2; d[i + 15] = d3; }
  seg(x0, y0, x1, y1, w, c, al = 1, dash = 0, gap = 0) { this.put(x0, y0, x1, y1, w * 0.5, dash, gap, 0, c, al); }
  ring(x, y, r, w, c, al = 1, a0 = 0, sweep = 7) { this.put(x, y, r, w * 0.5, a0, sweep, 0, 1, c, al); }
  rect(x, y, w, h, c, al = 1) { this.put(x, y, w, h, 0, 0, 0, 2, c, al); }
  disc(x, y, r, c, al = 1) { this.put(x, y, r, 0, 0, 0, 0, 3, c, al); }
  radar(x, y, r, rot, u, v, k, al = 1) { this.put(x, y, r, 0, Math.cos(rot), Math.sin(rot), k, 5, [1, 1, 1], al, u, v); }
  // chasse fixe, sauf la ponctuation et l'espace, plus serres : 1:04,3 et 84 250 se lisent d'un bloc
  chasse(s) { let n = 0; for (const q of s) n += SERRE(q); return n; }
  width(s, size) { return this.chasse(s) * this.adv * size; }
  text(s, x, y, size, align, c, al = 1, bold = 0) {
    const k = size / EM, a = this.adv * size, W = this.chasse(s) * a; let X = align === 'center' ? x - W / 2 : align === 'right' ? x - W : x; const w = CW * k, h = CH * k, ox = (w - a) / 2, lod = Math.max(0, Math.log2(EM / (size * this.m.uniforms.uD.value)));
    for (const q of s) { const g = this.ix.get((bold ? 'b' : 'n') + q), e = SERRE(q); if (g && q !== ' ') this.put(X - ox - a * ((1 - e) / 2 - (POINT(q) ? 0.10 : 0)), y - BY * k, w, h, lod, 0, 0, 4, c, al, g[0], g[1], g[2], g[3]); X += a * e; }
  }
  flush() { if (!this.n) return; this.b.clearUpdateRanges(); this.b.addUpdateRange(0, this.n * 16); this.b.needsUpdate = true; this.g.instanceCount = this.n; this.r.setRenderTarget(null); this.r.render(this.scene, this.cam); }
}
