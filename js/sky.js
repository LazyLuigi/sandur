// Atmosphere : table du ciel par diffusion simple + approximation multiple, couleur du soleil, reflets.
import { THREE, U, pick, Pass, rt, clamp, DEG } from './core.js';
import { HEAD, NOISE, SKY, FOG, CLOUD } from './glsl.js';

const ATM = `
uniform vec4 uAtm; // turbidite, gain solaire, ozone, nuit
const float RG=6360e3, RT=6460e3;
vec2 ray(vec3 o,vec3 d,float R){ float b=dot(o,d),c=dot(o,o)-R*R,h=b*b-c; if(h<0.) return vec2(-1.); h=sqrt(h); return vec2(-b-h,-b+h); }
void coef(float y,out vec3 sR,out float sM,out vec3 ext){ float r=exp(-y/8000.),m=exp(-y/1200.),o=max(0.,1.-abs(y-25000.)/15000.); sR=vec3(5.802,13.558,33.1)*1e-6*r; sM=3.996e-6*uAtm.x*m; ext=sR+sM*1.11+vec3(.65,1.881,.085)*1e-6*o*uAtm.z; }
vec3 trans(vec3 o,vec3 d){ vec2 g=ray(o,d,RG); float soft=1.; if(g.x>0.) return vec3(0.); float L=ray(o,d,RT).y,dt=L/12.; vec3 t=vec3(0.); for(int i=0;i<12;i++){ float f=(float(i)+.5)/12.; vec3 p=o+d*L*f*f; vec3 a;float b;vec3 e; coef(length(p)-RG,a,b,e); t+=e*dt*2.*f; } return exp(-t); }
`;
const FS_LUT = HEAD + ATM + `
in vec2 vUv; out vec4 o; uniform vec3 uSunDir; uniform float uBlanc; // temps couvert : l'horizon perd son bleu
void main(){ float v=(vUv.y-.5)*2.; float el=sign(v)*v*v*PI*.5; float az=vUv.x*2.*PI; float ce=cos(el); vec3 d=vec3(cos(az)*ce,sin(el),sin(az)*ce);
  float se=asin(clamp(uSunDir.y,-1.,1.)); vec3 s=vec3(cos(se),sin(se),0.); vec3 org=vec3(0.,RG+350.,0.);
  float tg=ray(org,d,RG).x, L=ray(org,d,RT).y; if(tg>0.) L=tg; vec3 T=vec3(1.),C=vec3(0.); const int N=36; float c=dot(d,s); float pr=3./(16.*PI)*(1.+c*c); float g=.80; float pm=3./(8.*PI)*((1.-g*g)*(1.+c*c))/((2.+g*g)*pow(1.+g*g-2.*g*c,1.5));
  float t0=0.; for(int i=0;i<N;i++){ float f=(float(i)+1.)/float(N); float t1=L*f*f; float dt=t1-t0; vec3 p=org+d*(t0+dt*.5); t0=t1; float y=max(length(p)-RG,0.); vec3 sR;float sM;vec3 e; coef(y,sR,sM,e); vec3 Ts=trans(normalize(p)*(RG+max(y,30.)),s);
    vec3 up=normalize(p); float mu=dot(up,s); vec3 ms=(sR+vec3(sM))*mix(vec3(.030,.042,.060),vec3(.075,.092,.115),smoothstep(-.12,.5,mu))*smoothstep(-.22,.12,mu)*exp(-vec3(.2,.35,.7)*max(0.,.12-mu)*6.);
    vec3 S=Ts*(sR*pr+vec3(sM)*pm)+ms; vec3 st=exp(-e*dt); C+=T*(S-S*st)/max(e,vec3(1e-9)); T*=st; }
  vec3 q=C*uAtm.y+vec3(.0011,.0021,.0040)*uAtm.w*(1.6-1.1*max(d.y,0.)); o=vec4(mix(q,vec3(.97,1.,1.04)*dot(q,vec3(.2126,.7152,.0722)),uBlanc*exp(-abs(d.y)*3.2)),1.); }`;

// Capture HDR de tout ce qui entoure la camera (projection equirectangulaire) : ciel, vrais nuages, ile eclairee, mer.
const FS_ENV = HEAD + NOISE + SKY + FOG + CLOUD + `
in vec2 vUv; out vec4 o; uniform vec3 uCam; uniform sampler2D uGlobL; uniform float uMixE; uniform float uFrame;
void main(){ float th=vUv.y*PI,ph=vUv.x*2.*PI; vec3 d=vec3(sin(th)*cos(ph),cos(th),sin(th)*sin(ph)),org=vec3(uCam.x,max(uCam.y,3.),uCam.z); float sd=dot(d,uSunDir);
  vec3 c=skyCol(vec3(d.x,max(d.y,.001),d.z))+uSunCol*(pow(max(sd,0.),1400.)*2.2+pow(max(sd,0.),160.)*.30); float tm=6e4;
  if(d.y<-.004){ float t=org.y/-d.y; tm=t; vec3 P=org+d*t; vec2 u=P.xz/24576.+.5; vec3 am=skyCol(vec3(0.,1.,0.)); float F=.02+.98*pow(1.-sat(-d.y),5.)*.75; vec3 mer=mix(vec3(.006,.024,.031)*(uSunCol*max(uSunDir.y,.1)+am*2.),skyCol(normalize(vec3(d.x,-d.y+.06,d.z))),F); float in_=smoothstep(.49,.46,max(abs(u.x-.5),abs(u.y-.5))); vec3 g=in_>0.?mix(mer,textureLod(uGlobL,u,clamp(log2(max(t*.05,1.)/48.),0.,7.)).rgb,in_):mer; vec3 T=fogTr(org,P,t); c=g*T+fogIn(d)*(1.-T); }
  float a=uCloud.x,b=uCloud.y,t0=0.,t1; if(org.y<a){ t0=d.y>.01?(a-org.y)/d.y:1e9; t1=d.y>.01?(b-org.y)/d.y:-1.; } else if(org.y>b){ t0=d.y<-.01?(b-org.y)/d.y:1e9; t1=d.y<-.01?(a-org.y)/d.y:-1.; } else t1=abs(d.y)<.01?2e4:((d.y>0.?b:a)-org.y)/d.y; t1=min(min(t1,tm),t0+15000.);
  if(t1>t0){ float T=1.,mu=mix(hg(sd,.76),hg(sd,-.2),.38)*PI*1.45,td=0.,tw=0.,n=fract(ign(gl_FragCoord.xy,mod(uFrame,64.))); vec3 C=vec3(0.),am=skyCol(vec3(0.,1.,0.))*.95; for(int i=0;i<ENVN;i++){ float f=(float(i)+n)/float(ENVN),t=t0+(t1-t0)*f*f,dt=(t1-t0)*(2.*f+1./float(ENVN))/float(ENVN),h; vec3 p=org+d*t; float l=log2(max(t*.05,24.)),k=cloudBase(p,l,h); if(k<=.02) continue; float s=0.,hh; s+=cloudBase(p+uSunDir*90.,l,hh)*150.; s+=cloudBase(p+uSunDir*330.,l+.6,hh)*380.; s+=cloudBase(p+uSunDir*1000.,l+1.2,hh)*900.; s*=uCloud.w; vec3 S=uSunCol*(mu*(exp(-s)+.30*exp(-s*.3))+PI*1.45*.075/(1.+.11*s))+am*(.38+.62*h); float e=exp(-k*uCloud.w*dt); C+=T*(1.-e)*S; td+=t*T*(1.-e); tw+=T*(1.-e); T*=e; if(T<.02) break; } if(tw>0.){ float md=td/tw; vec3 pc=org+d*md,tr=fogTr(org,pc,md); C=C*tr+fogIn(d)*(1.-tr)*(1.-T); } c=c*T+C; }
  o=vec4(min(c,vec3(60.)),uMixE); }`;
// Filtrage : chaque tranche integre la capture avec le lobe GGX de sa rugosite ; la derniere, avec un cosinus (eclairement diffus).
const FS_FILTRE = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform float uRo; uniform float uNiv;
vec2 uvE(vec3 d){ return vec2(atan(d.z,d.x)/(2.*PI),acos(clamp(d.y,-1.,1.))/PI); }
void main(){ float th=vUv.y*PI,ph=vUv.x*2.*PI; vec3 N=vec3(sin(th)*cos(ph),cos(th),sin(th)*sin(ph)); if(uRo<.06){ o=vec4(textureLod(uSrc,vUv,0.).rgb,1.); return; }
  vec3 T=normalize(cross(abs(N.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.),N)),B=cross(N,T); float a=uRo*uRo,a2=a*a; vec3 s=vec3(0.); float w=0.; bool dif=uRo>1.5; const float K=float(NF);
  for(int i=0;i<NF;i++){ float x=(float(i)+.5)/K,p=float(i)*2.3999632; vec3 L; float k,pdf; if(dif){ float r=sqrt(x); L=vec3(r*cos(p),sqrt(1.-x),r*sin(p)); k=1.; pdf=L.y/PI; } else { float c2=(1.-x)/(1.+(a2-1.)*x),c=sqrt(c2),si=sqrt(max(1.-c2,0.)); vec3 H=vec3(si*cos(p),c,si*sin(p)); L=2.*c*H-vec3(0.,1.,0.); if(L.y<=0.) continue; k=L.y; float d=c2*(a2-1.)+1.; pdf=a2/(PI*d*d)*.25; }
    vec3 D=T*L.x+N*L.y+B*L.z; float lod=.5*log2(max(uNiv/(K*max(pdf,1e-4)),1.))+.7; s+=min(textureLod(uSrc,uvE(D),lod).rgb,vec3(24.))*k; w+=k; }
  o=vec4(s/max(w,1e-4),1.); }`;

function transmittance(sinEl, turb, alt = 350) { // meme modele que le shader, cote CPU
  const RG = 6360e3, RT = 6460e3, oy = RG + alt, dx = Math.cos(Math.asin(sinEl)), dy = sinEl;
  const b = oy * dy, h = b * b - (oy * oy - RT * RT), L = -b + Math.sqrt(h), t = [0, 0, 0], n = 60;
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n, s = L * f * f, px = dx * s, py = oy + dy * s, y = Math.max(0, Math.hypot(px, py) - RG), dt = 2 * f * L / n;
    const r = Math.exp(-y / 8000), m = Math.exp(-y / 1200) * turb, o = Math.max(0, 1 - Math.abs(y - 25000) / 15000);
    t[0] += (5.802e-6 * r + 4.44e-6 * m + 0.65e-6 * o) * dt; t[1] += (13.558e-6 * r + 4.44e-6 * m + 1.881e-6 * o) * dt; t[2] += (33.1e-6 * r + 4.44e-6 * m + 0.085e-6 * o) * dt;
  }
  return t.map(v => Math.exp(-v));
}

// Ambiances de lumiere. az : azimut du soleil (0 = est, 90 = sud), el : hauteur.
export const MOODS = {
  brume: { nom: ['Mist', 'Brume'], az: 205, el: 34, turb: 2.4, sun: 8.8, cover: 1.02, base: 1000, top: 4100, ext: 0.020, nappe: 380, tours: 0.62, fog: 2.6e-4, fogH: 800, recul: 1800, low: 0, blanc: 0.8, fond: 1.14, exp: 0.84, night: 0, grade: [0.93, 1.0, 1.05], sat: 0.93, doux: 0.10, mouille: 0.7,
    haut: { az: 90, el: 7.5, turb: 2.1, sun: 8.2, cover: 1.02, base: 1250, top: 5400, ext: 0.044, nappe: 760, tours: 1.0, fog: 2.4e-5, fogH: 900, low: 0.18, fond: 1.75, exp: 1.34, night: 0, grade: [1.02, 0.99, 1.02], sat: 1.04 } },
  crepuscule: { nom: ['Dusk', 'Crépuscule'], az: 112, el: 3.7, turb: 2.3, sun: 8.4, cover: 0.52, base: 1250, top: 5400, ext: 0.044, nappe: 760, tours: 1.0, fog: 2.6e-5, fogH: 900, low: 0.18, fond: 1.75, exp: 1.42, night: 0, grade: [1.03, 0.985, 1.0], sat: 1.05, mouille: 0.5 },
  voile: { nom: ['Sunbeams', 'Trouée'], az: 78, el: 24, turb: 1.7, sun: 6.4, cover: 0.62, base: 1180, top: 4600, ext: 0.042, nappe: 760, tours: 0.92, fog: 1.7e-5, fogH: 950, low: 0.10, fond: 1.28, exp: 0.84, night: 0, grade: [0.93, 1.0, 1.07], sat: 0.90 },
  soir: { nom: ['Golden hour', 'Soir doré'], az: 128, el: 8.5, turb: 2.4, sun: 6.6, cover: 0.46, base: 1350, top: 5000, ext: 0.042, nappe: 700, tours: 0.92, fog: 3.3e-5, fogH: 800, low: 0.25, fond: 1.38, exp: 1.18, night: 0, grade: [1.03, 0.995, 0.97], sat: 1.0 },
  clair: { nom: ['Daylight', 'Plein jour'], az: 60, el: 38, turb: 1.1, sun: 6.2, cover: 0.38, base: 1450, top: 4700, ext: 0.044, nappe: 640, tours: 0.86, fog: 1.4e-5, fogH: 1100, low: 0.0, fond: 1.14, exp: 0.88, night: 0, grade: [0.98, 1.0, 1.02], sat: 1.0 },
  nuit: { nom: ['Northern lights', 'Nuit boréale'], az: 100, el: 31, turb: 0.5, sun: 0.085, cover: 0.34, base: 1500, top: 4400, ext: 0.040, nappe: 620, tours: 0.80, fog: 1.8e-5, fogH: 900, low: 0.15, fond: 1.35, exp: 8.0, night: 1, grade: [0.90, 1.0, 1.12], sat: 0.85 },
};

export const soleil = (m, o) => { const el = m.el * DEG, az = m.az * DEG; return o.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize(); };

export class Sky {
  constructor(r, q) {
    this.r = r;
    this.lut = rt(256, 160, { wrapS: THREE.RepeatWrapping });
    this.uAtm = { value: new THREE.Vector4(1, 20, 1, 0) }; this.uBlanc = { value: 0 };
    this.pLut = new Pass(FS_LUT, { uAtm: this.uAtm, uBlanc: this.uBlanc, ...pick('uSunDir') });
    const W = this.w = q.env || 128, H = W / 2; this.env = rt(W, H, { wrapS: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.uMixE = { value: 1 }; this.i = 0; this.pre = 0;
    this.pEnv = new Pass(FS_ENV, { uMixE: this.uMixE, ...pick('uSkyLut', 'uSunDir', 'uSunCol', 'uNight', 'uFog', 'uShape', 'uDetail', 'uWeather', 'uWind', 'uCloud', 'uNu', 'uClair', 'uTrou', 'uTrouD', 'uCam', 'uGlobL', 'uFrame') }, { ENVN: q.envN || 16 }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }); this.pEnv.garde = true;
    this.fil = new THREE.WebGL3DRenderTarget(q.envF || 64, (q.envF || 64) / 2, 8, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false, generateMipmaps: false }); this.fil.texture.wrapR = THREE.ClampToEdgeWrapping; this.fil.texture.renderTarget = this.fil;
    this.pFil = new Pass(FS_FILTRE, { uSrc: { value: this.env.texture }, uRo: { value: 0 }, uNiv: { value: W * H / (4 * Math.PI) } }, { NF: q.envNF || 24 });
    U.uSkyLut.value = this.lut.texture; U.uEnvF.value = this.fil.texture;
  }
  set(m) {
    this.mood = m;
    const el = m.el * DEG; soleil(m, U.uSunDir.value);
    this.uBlanc.value = m.blanc || 0; this.uAtm.value.set(m.turb, m.night ? 0.085 : 19, 1, m.night);
    const T = transmittance(Math.sin(el), m.turb);
    U.uSunCol.value.set(T[0] * m.sun, T[1] * m.sun * 0.975, T[2] * m.sun * 0.94);
    if (m.night) U.uSunCol.value.set(0.70 * m.sun, 0.84 * m.sun, 1.08 * m.sun);
    { const H = transmittance(Math.sin(el), m.turb, 5000); U.uSunHi.value.set(H[0] * m.sun, H[1] * m.sun * 0.975, H[2] * m.sun * 0.94); if (m.night) U.uSunHi.value.copy(U.uSunCol.value); U.uNu.value.set(m.nappe, m.tours, 1, m.doux || 0); }
    U.uCloud.value.set(m.base, m.top, m.cover, m.ext); U.uFog.value.set(m.fog, m.fogH, m.recul || 0, m.low); U.uNight.value = m.night;
    this.pLut.render(this.r, this.lut);
  }
  // une capture, puis le filtrage reparti sur plusieurs images ; tout : les huit tranches d'un coup (changement de lumiere, coupe)
  updateEnv(tout) { if (tout) { this.uMixE.value = 1; this.pEnv.render(this.r, this.env); for (let k = 0; k < 8; k++) this.tranche(k); this.pre = 0; return; } if (this.pre === 0) { this.uMixE.value = 0.45; this.pEnv.render(this.r, this.env); } else { this.tranche(this.pre - 1); this.tranche(this.pre + 3); } this.pre = (this.pre + 1) % 5; }
  tranche(k) { this.pFil.u.uRo.value = k > 6 ? 2 : k ? 0.05 + 0.95 * Math.pow(k / 6, 1.25) : 0.05; this.pFil.render(this.r, this.fil, k); }
}
