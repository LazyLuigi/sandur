// Avions, missiles : materiaux physiques, gouvernes mobiles, ombre propre du joueur.
import { THREE, U, pick, mat, lerp, damp } from './core.js';
import { HEAD, NOISE, SKY, SHADOW, ENV, BRDF, GBUF, EXPO } from './glsl.js';
import { image, tex } from './assets.js';

const VS = HEAD + `
in vec4 position; in vec4 normal; in vec2 uv; in vec4 color; uniform mat4 modelMatrix; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; uniform vec3 uLo; uniform vec3 uSc;
out vec3 vP; out vec3 vN; out vec2 vT; out vec4 vC; out vec3 vL;
void main(){ vec3 p=uLo+position.xyz*uSc; vL=p; vP=(modelMatrix*vec4(p,1.)).xyz; vN=mat3(modelMatrix)*normal.xyz; vT=uv; vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
const LIT = EXPO + `
in vec3 vP; in vec3 vN; in vec2 vT; in vec4 vC; in vec3 vL; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform vec3 uCam; uniform float uTag; uniform float uFrame; uniform vec4 uFlash; uniform vec3 uFlashCol; uniform vec4 uFeu; uniform sampler2D uSunH; uniform sampler2D uGlobL; uniform sampler2D uNoise;
const float uFogA=2.4e-5;
float ground(vec3 p){ vec2 u=p.xz/24576.+.5; float s=texture(uSunH,u).r; return smoothstep(-25.,25.,p.y+3.-s); }
uniform sampler2D uPlaneSh; uniform mat4 uPlaneShM; uniform float uSelf; uniform sampler2D uHSol; uniform float uImm;
float nuage(vec3 p){ return uSelf>.5&&uImm>.5?textureLod(uHSol,vec2(.5),0.).r:cloudShadow(p); }
float self_(vec3 p,vec3 n){ if(uSelf<.5) return 1.; vec4 q=uPlaneShM*vec4(p+n*.045,1.); vec3 u=q.xyz*.5+.5; if(any(greaterThan(abs(u-.5),vec3(.495)))) return 1.; float s=0.; float a=ign(gl_FragCoord.xy,mod(uFrame,16.))*6.283; vec2 e=vec2(cos(a),sin(a)); for(int i=0;i<6;i++){ e=mat2(-.737,.675,-.675,-.737)*e; s+=step(u.z-.0016,textureLod(uPlaneSh,u.xy+e*sqrt((float(i)+.5)/6.)*.0016,0.).r); } return s/6.; }
// ce que la tole reflete vers le bas : le vrai paysage survole, a sa place exacte
vec3 sousSol(vec3 d,float ro){ float t=min(max(vP.y,4.)/max(-d.y,.07),5200.); vec2 u=(vP.xz+d.xz*t)/24576.+.5; vec3 g=textureLod(uGlobL,u,clamp(log2(max(t*(.02+ro*.6),1.)/48.),0.,6.)).rgb; return mix(g,envMap(vec3(d.x,.05,d.z),ro),1.-exp(-t*uFogA)); }
vec3 reflet(vec3 R,float ro){ vec3 e=envMap(R,ro); float k=smoothstep(.10+ro*.2,-.10-ro*.2,R.y)*smoothstep(1500.,700.,vP.y); return k>0.?mix(e,sousSol(vec3(R.x,min(R.y,-.02),R.z),ro),k):e; }
vec3 autour(vec3 n){ vec3 e=envDiff(n); float k=smoothstep(.45,-.75,n.y)*smoothstep(900.,300.,vP.y); if(k<=0.) return e; vec3 g=textureLod(uGlobL,vP.xz/24576.+.5,clamp(log2(max(vP.y,30.)/30.),0.,6.)).rgb; return mix(e,g*1.15,k); }
vec3 gDir=vec3(0.); // part directe du dernier appel, pour les ombres de contact
vec3 shade(vec3 al,float ro,float me,float ao,vec3 N,vec3 V,float sh){ float nv=max(dot(N,V),.03),nl=sat(dot(N,uSunDir)); vec3 f0=mix(vec3(.04),al,me),dc=al*(1.-me); vec2 eb=envBrdf(ro,nv); gDir=soleil(dc,f0,ro,N,V,nl,eb)*uSunCol*sh; vec3 fs,kd=image(dc,f0,eb,fs); vec3 R=reflect(-V,N); vec3 c=gDir+kd*autour(N)*ao*(uSelf>.5&&uImm>.5?1.9:1.)+reflet(normalize(mix(R,N,ro*ro*.6)),ro)*fs*occSpec(nv,ao,ro); if(uFlash.w>0.){ vec3 q=uFlash.xyz-vP; float d2=dot(q,q); c+=al*uFlashCol*sat(dot(N,normalize(q)))*uFlash.w/(1.+d2*.004); }
  if(uFeu.w>.01){ vec3 q=uFeu.xyz-vP; float d2=dot(q,q); if(d2<900.) c+=al*vec3(1.,.47,.17)*sat(dot(N,q/sqrt(d2))*.85+.15)*uFeu.w*eclat()*17.*ao/(1.4+d2)*smoothstep(900.,300.,d2); } // la postcombustion eclaire l'empennage
  return c; }
// la variance de la normale dans un pixel devient de la rugosite : plus de scintillement au loin
float lisse(float ro,vec3 N){ vec3 x=dFdx(N),y=dFdy(N); float v=min(.6*(dot(x,x)+dot(y,y)),.22); return sqrt(sqrt(min(ro*ro*ro*ro+v,1.))); }
`;
const FS_SKIN = HEAD + NOISE + SKY + SHADOW + ENV + BRDF + GBUF + LIT + `
uniform sampler2D uAlb; uniform sampler2D uOrh; uniform float uDmg; uniform float uWetS; const float uGond=.0105;
void main(){ vec3 V=normalize(uCam-vP); vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 t=texture(uAlb,vT).rgb; vec3 al=t*t*(.60+.38*t); vec3 m=texture(uOrh,vT).rgb; float lu=smoothstep(.80,.98,m.b);
  // toles legerement gondolees entre les cadres : le reflet du ciel ondule a peine
  { vec3 q=vL*vec3(3.1,3.1,2.3); vec3 w=sin(q.yzx*2.3+sin(q.zxy*1.7)*1.3)+.6*sin(q.zxy*5.1+q.xyz*1.9); N=normalize(N+(w-N*dot(w,N))*uGond); }
  // relief des lignes de structure : gradient de hauteur dans l'espace ecran
  vec2 dx=dFdx(vT),dy=dFdy(vT); float h0=m.b; float hx=texture(uOrh,vT+dx).b-h0,hy=texture(uOrh,vT+dy).b-h0; vec3 px=dFdx(vP),py=dFdy(vP); vec3 r1=cross(py,N),r2=cross(N,px); float det=dot(px,r1); vec3 g=sign(det)*(hx*r1+hy*r2)*.020; N=normalize(abs(det)*N-g+N*1e-12);
  bool metal=vC.a<.40&&vC.g<.42; float me=metal?.85:.30; if(!metal) al*=1.22; // peinture absorbante chargee de fer : un voile metallique
  float su=0.; if(uDmg>0.){ vec2 q=vL.xz*vec2(.21,.13); float n=texture(uNoise,q).r*.55+texture(uNoise,q*3.7+.3).g*.45; su=smoothstep(.80-uDmg*.42,.90-uDmg*.30,n); al*=1.-.82*su; me*=1.-su; }
  float ro=lisse(clamp(mix(mix(m.g,.92,su),.20,uWetS*.6),.16,.95),N); float sh=nuage(vP)*ground(vP)*self_(vP,normalize(vN)); vec3 c=shade(al,ro,me,m.r,N,V,sh); c+=vec3(.62,1.,.36)*lu*mix(.02,.085,uNight); o0=vec4(min(c,vec3(60.)),uTag); o1=surface(N,ro,gDir,c,0.); }`;
const FS_PLAIN = HEAD + NOISE + SKY + SHADOW + ENV + BRDF + GBUF + LIT + `
uniform float uGlow; void main(){ vec3 V=normalize(uCam-vP); vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 al=vC.rgb*vC.rgb; float sh=nuage(vP)*ground(vP)*self_(vP,normalize(vN)); float ro=lisse(max(vC.a,.12),N); vec3 c=shade(al,ro,0.,.8,N,V,sh); o0=vec4(c+al*uGlow,uTag); o1=surface(N,ro,gDir,c,0.); }`;
// interieur des tuyeres : chaque point rayonne selon sa temperature, du rouge sombre des petales au blanc du foyer
const FS_FIRE = HEAD + `uniform float uNight;
` + EXPO + `in vec3 vP; in vec3 vN; in vec2 vT; in vec4 vC; in vec3 vL; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform float uHeat; uniform float uTag; uniform vec2 uAx; uniform float uZ0;
void main(){ vec2 q=vec2(abs(vL.x)-uAx.x,vL.y-uAx.y); float r=length(q),dp=smoothstep(uZ0+1.4,uZ0,vL.z),pet=.5+.5*cos(atan(q.y,q.x)*15.); float an=.5+.5*cos(r*34.); // petales, puis anneaux de l'accroche-flamme au fond
  float t=uHeat*(.30+.70*dp)*mix(mix(.80,1.,pet),mix(.86,1.,an),smoothstep(.55,.95,dp)); float t2=t*t; vec3 k=mix(mix(vec3(1.,.13,.015),vec3(1.,.42,.12),sat(t*1.6)),vec3(1.,.80,.56),sat(t*1.25-.35));
  o0=vec4(vec3(.013,.012,.012)*(1.-.5*dp)+k*t2*t2*46.*eclat(),uTag); o1=vec4(0.,0.,63.96,0.); }`;
// verriere : verre traite a l'or, qui renvoie plus de ciel qu'un verre nu, teinte ce qu'il y a derriere et accroche le soleil
const FS_GLASS = HEAD + NOISE + SKY + SHADOW + ENV + BRDF + GBUF + LIT + `
void main(){ vec3 V=normalize(uCam-vP); vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; float nv=sat(dot(N,V)),nl=sat(dot(N,uSunDir)); float F=.13+.87*pow(1.-nv,5.); vec3 R=reflect(-V,N),H=normalize(V+uSunDir); float sh=nuage(vP)*ground(vP); vec3 or_=vec3(1.,.83,.56);
  vec3 c=reflet(R,.05)*F*mix(or_,vec3(1.),F)*1.15+uSunCol*sh*nl*(min(ggx(sat(dot(N,H)),.0022)*F*.22,34.)+ggx(sat(dot(N,H)),.05)*F*.05); c+=or_*vec3(.018,.014,.009)*(envDiff(N)+uSunCol*sh*nl); float a=clamp(F*.85+.27,0.,.95); o0=vec4(min(c,vec3(160.)),a); o1=vec4(a*.004,0.,0.,0.); }`; // o1.x : l'opacite, pour que la composition pose la verriere devant le ciel et les nuages
const FS_DEPTH = HEAD + `out vec4 o0; void main(){ o0=vec4(gl_FragCoord.z); }`;
const VS_DEPTH = HEAD + `in vec4 position; uniform mat4 modelMatrix; uniform mat4 viewMatrix; uniform mat4 projectionMatrix; uniform vec3 uLo; uniform vec3 uSc; void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(uLo+position.xyz*uSc,1.); }`;

const LITU = () => pick('uCam', 'uFrame', 'uSkyLut', 'uSunDir', 'uSunCol', 'uNight', 'uCloudSh', 'uCloudShC', 'uEnvF', 'uFlash', 'uFlashCol', 'uSunH', 'uPlaneSh', 'uPlaneShM', 'uGlobL', 'uNoise', 'uHSol', 'uImm', 'uExpT', 'uExp', 'uFeu');
const T1 = new THREE.Matrix4(), T2 = new THREE.Matrix4();

export class Hangar {
  constructor(models) { this.m = models; }
  async load(base, small) {
    const o = { anisotropy: small === 2 ? 8 : 4 }, sz = small === 1 ? { size: 1024 } : {}, k = small === 2 ? 'kria4' : 'kria';
    const [a, b, c, d] = await Promise.all([image(base + k + '_a.webp', sz), image(base + k + '_b.webp', sz), image(base + 'hrafn_a.webp'), image(base + 'hrafn_b.webp')]);
    this.tx = { kria: [tex(a, o), tex(b, o)], hrafn: [tex(c, o), tex(d, o)] };
  }
  mesh(name, material) { const e = this.m[name], x = new THREE.Mesh(e.geo, material); x.frustumCulled = false; return x; }
  mk(name, fs, u, tag, extra = {}) { const e = this.m[name]; return mat({ vertexShader: VS, fragmentShader: fs, uniforms: { ...LITU(), uLo: { value: e.lo }, uSc: { value: e.sc }, uTag: typeof tag === 'object' ? tag : { value: tag }, uSelf: { value: 0 }, ...u }, depthTest: true, depthWrite: true, ...extra }); }
  // type : 'kria' ou 'hrafn'
  plane(type, etq, hero) {
    const tag = { value: etq }, g = new THREE.Group(), sh = { uAlb: { value: this.tx[type][0] }, uOrh: { value: this.tx[type][1] }, uDmg: { value: 0 }, uWetS: { value: 0 }, uSelf: { value: hero ? 1 : 0 } }, parts = {}; const heat = { value: 0.5 }; let lod = null;
    for (const n in this.m) {
      if (n !== type && !n.startsWith(type + '_')) continue; const k = n.slice(type.length + 1);
      if (k === 'verre') { const x = this.mesh(n, this.mk(n, FS_GLASS, { uSelf: { value: hero ? 1 : 0 } }, tag, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor })); x.renderOrder = 5; g.add(x); this.glass = x; continue; }
      if (k === 'feu') { g.add(this.mesh(n, this.mk(n, FS_FIRE, { uHeat: heat,  uAx: { value: type === 'kria' ? new THREE.Vector2(1.01, 0) : new THREE.Vector2(1.02, 0.38) }, uZ0: { value: type === 'kria' ? 6.7 : 1.6 } }, tag, { side: THREE.DoubleSide }))); continue; }
      if (k === 'loin') { if (!hero) { lod = this.mesh(n, this.mk(n, FS_SKIN, sh, tag, { side: THREE.DoubleSide })); lod.visible = false; g.add(lod); } continue; }
      if (k === 'in') { g.add(this.mesh(n, this.mk(n, FS_PLAIN, { uGlow: { value: 0 }, uSelf: { value: hero ? 1 : 0 } }, tag, { side: THREE.DoubleSide }))); continue; }
      const x = this.mesh(n, this.mk(n, FS_SKIN, sh, tag, { side: THREE.DoubleSide })); g.add(x); if (k) { x.matrixAutoUpdate = false; parts[k] = { x, p: this.m[n].pivot, a: this.m[n].axis, v: 0 }; }
    }
    const P = { type, group: g, tag, parts, heat, dmg: sh.uDmg, wet: sh.uWetS, ab: 0 };
    P.set = (k, ang) => { const q = parts[k]; if (!q) return; q.x.matrix.makeTranslation(q.p.x, q.p.y, q.p.z).multiply(T1.makeRotationAxis(q.a, ang)).multiply(T2.makeTranslation(-q.p.x, -q.p.y, -q.p.z)); };
    // gouvernes : commandes de tangage, roulis, lacet dans [-1, 1]
    P.surfaces = (pitch, roll, yaw, dt, flap = 0) => {
      const s = P._s || (P._s = [0, 0, 0, 0]); s[0] = damp(s[0], pitch, 14, dt); s[1] = damp(s[1], roll, 16, dt); s[2] = damp(s[2], yaw, 10, dt); s[3] = damp(s[3], flap, 4, dt);
      if (type === 'kria') { P.set('stab_D', -s[0] * 0.36 + s[1] * 0.13); P.set('stab_G', (s[0] * 0.36 + s[1] * 0.13)); P.set('aileron_D', -s[1] * 0.40 + s[3] * .1); P.set('aileron_G', -s[1] * 0.40 - s[3] * .1); P.set('volet_D', -s[1] * 0.18 + s[3] * 0.35); P.set('volet_G', -s[1] * 0.18 - s[3] * 0.35); P.set('gouverne_D', -s[2] * 0.4); P.set('gouverne_G', s[2] * 0.4); }
      else { P.set('elevon1_D', -s[0] * 0.28 - s[1] * 0.12); P.set('elevon1_G', s[0] * 0.28 - s[1] * 0.12); P.set('elevon2_D', -s[0] * 0.12 - s[1] * 0.34); P.set('elevon2_G', s[0] * 0.12 - s[1] * 0.34); }
    };
    P.surfaces(0, 0, 0, 1);
    if (lod) { const D = g.children.filter(x => x !== lod && x.material.fragmentShader !== FS_FIRE); P.loin = d => { const v = d > (P.lo ? 165 : 185); if (P.lo === v) return; P.lo = v; for (const x of D) x.visible = !v; lod.visible = v; }; } // de loin, une version legere, d'un seul tenant
    if (hero) { // materiau de profondeur pour la carte d'ombre
      const list = []; g.traverse(x => { if (x.isMesh && x !== this.glass && x.material.fragmentShader !== FS_FIRE) { const y = new THREE.Mesh(x.geometry, mat({ vertexShader: VS_DEPTH, fragmentShader: FS_DEPTH, uniforms: { uLo: x.material.uniforms.uLo, uSc: x.material.uniforms.uSc }, depthTest: true, depthWrite: true, side: THREE.DoubleSide })); y.frustumCulled = false; y.matrixAutoUpdate = false; y.matrixWorldAutoUpdate = false; list.push([x, y]); } });
      const sc = new THREE.Scene(); sc.matrixWorldAutoUpdate = false; for (const [, y] of list) sc.add(y); P.shadow = (r, cam) => { g.updateMatrixWorld(); for (const [x, y] of list) y.matrixWorld.copy(x.matrixWorld); r.setRenderTarget(r.getRenderTarget()); r.render(sc, cam); };
    }
    return P;
  }
  missile(tag = 0.25) { const x = this.mesh('missile', this.missMat || (this.missMat = {})); x.material = this.mk('missile', FS_PLAIN, { uGlow: { value: 0 } }, tag, { side: THREE.DoubleSide }); return x; }
}
export { VS as VS_MODEL, FS_SKIN, FS_PLAIN, LIT, LITU };
