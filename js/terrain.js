// Terrain : quadtree a niveaux de detail (CDLOD) nourri par les tuiles de relief.js, matieres fines, eau, le tout dans un seul maillage.
import { THREE, U, pick, mat, Pass, rt, WORLD, HALF, clamp } from './core.js';
import { HEAD, NOISE, SKY, SHADOW, ENV, BRDF, GBUF } from './glsl.js';
import { grayPNG, image, tex } from './assets.js';
import { Tuiles, S0, NIV, PER, PLAGE } from './relief.js';

const N = 4096, CELL = WORLD / N, RN = 13, ROOT = S0 * (1 << (RN - 1)); // racine : la mer jusqu'a l'horizon

// ---------- relief cote CPU : memes hauteurs que la carte graphique, sur 16 bits ----------
export class Ground {
  constructor(h) { this.h = h; }
  at(x, z) {
    if (x < -HALF || z < -HALF || x > HALF || z > HALF) return -70;
    const u = clamp((x + HALF) / CELL - 0.5, 0, N - 1.001), v = clamp((z + HALF) / CELL - 0.5, 0, N - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, h = this.h, k = j * N + i;
    return ((h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + N] * (1 - a) + h[k + N + 1] * a) * b) * 0.04 - 128;
  }
  surf(x, z) { return Math.max(this.at(x, z), 0); }
  normal(x, z, o) { const e = 10; o.set(this.surf(x - e, z) - this.surf(x + e, z), 2 * e, this.surf(x, z - e) - this.surf(x, z + e)); return o.normalize(); }
}
// 2048 mailles exactes + un ecart a 4096 compresse : bicubique separable, puis correction
async function affiner(P, img) {
  const n = 2048, d = P.data, h = new Float32Array(n * n); for (let i = 0; i < n * n; i++) h[i] = (d[2 * i] << 8) | d[2 * i + 1];
  const W = t => [((-0.5 * t + 1) * t - 0.5) * t, ((1.5 * t - 2.5) * t) * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, ((0.5 * t - 0.5) * t) * t], A = W(0.75), B = W(0.25), T = new Float32Array(n * N);
  const cl = (x, a, b) => x < a ? a : x > b ? b : x;
  for (let j = 0; j < n; j++) { const o = j * n, q = j * N; for (let i = 0; i < n; i++) { const m = i - 1, a = h[o + cl(m - 1, 0, n - 1)], b = h[o + cl(m, 0, n - 1)], c = h[o + i], e = h[o + cl(i + 1, 0, n - 1)], f = h[o + cl(i + 2, 0, n - 1)]; T[q + 2 * i] = a * A[0] + b * A[1] + c * A[2] + e * A[3]; T[q + 2 * i + 1] = b * B[0] + c * B[1] + e * B[2] + f * B[3]; } }
  const H = new Uint16Array(N * N), S = 512, cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(N, S) : Object.assign(document.createElement('canvas'), { width: N, height: S }), cx = cv.getContext('2d', { willReadFrequently: true });
  for (let s = 0; s < N; s += S) {
    cx.clearRect(0, 0, N, S); cx.drawImage(img, 0, s, N, S, 0, 0, N, S); const px = cx.getImageData(0, 0, N, S).data;
    for (let y = 0; y < S; y++) { const j = s + y, m = (j >> 1) - (j & 1 ? 0 : 1), w = j & 1 ? B : A, a = cl(m - 1, 0, n - 1) * N, b = cl(m, 0, n - 1) * N, c = cl(m + 1, 0, n - 1) * N, e = cl(m + 2, 0, n - 1) * N, o = j * N, p = y * N * 4; for (let i = 0; i < N; i++) { const v = T[a + i] * w[0] + T[b + i] * w[1] + T[c + i] * w[2] + T[e + i] * w[3] + (px[p + 4 * i + 1] - 128) * 2.4016; H[o + i] = v < 0 ? 0 : v + 0.5; } }
    if ((s / S) % 2) await new Promise(f => setTimeout(f));
  }
  return H;
}

const FS_NRM = HEAD + `in vec2 vUv; out vec4 o; uniform highp usampler2D uH4; uniform sampler2D uAo; uniform sampler2D uScree;
float h1(ivec2 p){ return float(texelFetch(uH4,clamp(p,ivec2(0),ivec2(4095)),0).r)*.04-128.; }
float H(ivec2 p){ p*=2; return max((h1(p)+h1(p+ivec2(1,0))+h1(p+ivec2(0,1))+h1(p+ivec2(1,1)))*.25,-3.); }
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); float dx=(H(p+ivec2(1,0))-H(p-ivec2(1,0)))*.75+(H(p+ivec2(1,1))-H(p+ivec2(-1,1))+H(p+ivec2(1,-1))-H(p+ivec2(-1,-1)))*.125; float dz=(H(p+ivec2(0,1))-H(p-ivec2(0,1)))*.75+(H(p+ivec2(1,1))-H(p+ivec2(1,-1))+H(p+ivec2(-1,1))-H(p+ivec2(-1,-1)))*.125; vec3 n=normalize(vec3(-dx,24.,-dz)); o=vec4(n.xz*.5+.5,texture(uAo,vUv).r,texture(uScree,vUv).r); }`;
const FS_MASK = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uA; uniform sampler2D uB; uniform sampler2D uC; void main(){ o=vec4(texture(uA,vUv).r,texture(uB,vUv).r,texture(uC,vUv).r,1.); }`;
const FS_AUX = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uA; void main(){ o=vec4(texture(uA,vec2(vUv.x*.5,vUv.y)).r,texture(uA,vec2(vUv.x*.5+.5,vUv.y)).r,0.,1.); }`;
// Hauteur sous laquelle un point est a l'ombre du relief : balayage par doublement.
const FS_SUN0 = HEAD + `in vec2 vUv; out vec4 o; uniform highp sampler2D uHeight; void main(){ ivec2 p=ivec2(gl_FragCoord.xy); if(uHalf==1){ p*=2; o=vec4(max(max(texelFetch(uHeight,p,0).r,texelFetch(uHeight,p+ivec2(1,0),0).r),max(texelFetch(uHeight,p+ivec2(0,1),0).r,texelFetch(uHeight,p+ivec2(1,1),0).r))); } else o=vec4(texelFetch(uHeight,p,0).r); }`;
const FS_SUN = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uStep; uniform float uDrop; void main(){ float a=texture(uSrc,vUv).r; vec2 u=vUv+uStep; float b=(u.x<0.||u.y<0.||u.x>1.||u.y>1.)?-500.:texture(uSrc,u).r-uDrop; o=vec4(max(a,b)); }`;
const FS_PACKA = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uImg; uniform sampler2D uHgt; uniform vec2 uCell; void main(){ o=vec4(texture(uImg,vUv).rgb,texture(uHgt,(clamp(vUv,.001,.999)+uCell)*vec2(.25,.5)).r); }`;
const FS_PACKN = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uImg; uniform sampler2D uHgt; uniform vec2 uCell; uniform vec3 uRug; uniform float uVol; void main(){ float ux=clamp(vUv.x,.0005,.9995),x=texture(uImg,vec2(ux/uVol,vUv.y)).r,y=texture(uImg,vec2((ux+1.)/uVol,vUv.y)).r; vec2 c=(clamp(vUv,.001,.999)+uCell)*vec2(.25,.5); float h=texture(uHgt,c).r,b=textureLod(uHgt,c,4.).r; float cr=clamp(.5+(h-b)*2.4,0.,1.),ci=uVol>2.5?texture(uImg,vec2((ux+2.)/uVol,vUv.y)).r:clamp(.36+cr*1.24,0.,1.); vec2 t=vec2(x,y)*2.-1.; // rugosite : poussiere mate dans les creux, aretes polies ou cireuses, grain plus rugueux
  float r=mix(uRug.x,uRug.y,smoothstep(.18,.82,h*.55+cr*.45))+uRug.z*min(dot(t,t),1.); o=vec4(x,y,ci,clamp(r,.05,1.)); }`;
const RUGOSITE = [[0.94, 0.50, 0.10], [0.96, 0.60, 0.10], [0.98, 0.90, 0.03], [0.95, 0.74, 0.06], [0.94, 0.56, 0.12], [0.56, 0.26, 0.20], [0.96, 0.62, 0.10], [0.94, 0.56, 0.12]]; // basalte, pierraille, mousse, touradons, gravier, glace, coulees, dalles
// L'ile eclairee, en basse definition : lumiere que le sol renvoie vers ce qui l'entoure.
const FS_RENVOI = HEAD + SKY + ENV + `in vec2 vUv; out vec4 o; uniform sampler2D uGlob; uniform sampler2D uGlobN; uniform float uFond; void main(){ vec4 a=textureLod(uGlob,vUv,1.),b=textureLod(uGlobN,vUv,1.); vec3 n; n.xz=b.rg*2.-1.; n.xz*=abs(n.xz); n.y=sqrt(max(0.,1.-dot(n.xz,n.xz))); o=vec4(a.rgb*a.rgb*(uSunCol*max(dot(n,uSunDir),0.)*b.b+envDiff(n)*uFond*a.a),1.); }`;

// Houle : somme d'ondes reelles, tuile de 190 m, pente + hauteur.
const FS_WAVE = HEAD + `in vec2 vUv; out vec4 o; uniform vec4 uW[NW]; uniform float uTime; void main(){ vec2 s=vec2(0.); float h=0.,c=0.; for(int i=0;i<NW;i++){ vec4 w=uW[i]; float ph=dot(w.xy,vUv)*6.2831853-w.w; float a=w.z; float sn=sin(ph),cs=cos(ph); float e=exp(sn-1.); h+=a*(e*2.-1.); s+=w.xy*(a*2.*cs*e*6.2831853/190.); c+=a*sn*dot(w.xy,w.xy); } o=vec4(s,h,c*.002); }`;

const VERT = HEAD + `
in vec3 position; in vec4 iNode; in vec4 iOwn; in vec4 iPar; in float iFade;
out vec3 vW; out float vH; out float vSea; out vec2 vU; out vec2 vV; flat out vec3 vL; out float vB; flat out float vTx;
uniform mat4 projectionMatrix; uniform mat4 viewMatrix; uniform vec3 uCam; uniform sampler2DArray uHT; uniform sampler2D uWaves; uniform float uK;
const float G=GR;
float hT(vec4 t,vec2 g){ if(t.x<.5) return -70.; vec2 u=((t.zw+g*t.y)*G+.5)/(G+1.); vec2 v=textureLod(uHT,vec3(u,t.x),0.).rg; return v.x+v.y; }
void main(){
  vec2 g=position.xz; float s=iNode.z; vec2 xz=iNode.xy+g*s; float h0=hT(iOwn,g); float d=distance(vec3(xz.x,max(h0,0.),xz.y),uCam); float r1=s*2.*uK; float m=clamp((d-r1*.66)/(r1*.30),0.,1.);
  vec2 g2=g-fract(g*G*.5)*2./G*m; xz=iNode.xy+g2*s; float h=hT(iOwn,g2); if(m>0.) h=mix(h,hT(iPar,g2),m);
  vH=h; vec3 P=vec3(xz.x,h,xz.y); vSea=0.;
  if(h<1.5){ float w=0.; if(d<2600.){ float fa=1.-smoothstep(700.,2600.,d); w=(textureLod(uWaves,xz/190.,clamp(log2(d/90.),0.,6.)).z+.55*textureLod(uWaves,(xz.yx+37.)/83.,clamp(log2(d/50.),0.,6.)).z)*fa*mix(.25,1.,smoothstep(0.,-9.,h)); } vSea=w; P.y=max(P.y,min(w,1.4)); if(h<0.) P.y=max(w,0.); }
  P.y+=position.y*(s*.04+2.5)/max(min(iOwn.y,iPar.y*2.),.12); // jupe plus longue quand la tuile vient d'un ancetre plus grossier
  vU=((iOwn.zw+g2*iOwn.y)*TR+4.)/(TR+8.); vV=((iPar.zw+g2*iPar.y)*TR+4.)/(TR+8.); vL=vec3(iOwn.x,iPar.x,0.); vB=max(m,1.-iFade); vTx=s/TR/max(iOwn.y,1e-3);
  vW=P; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`;

const FRU = 'uniform sampler2D uNoise;\n';
const FRAG = HEAD + NOISE + SKY + SHADOW + ENV + BRDF + GBUF + FRU + PLAGE + `
in vec3 vW; in float vH; in float vSea; in vec2 vU; in vec2 vV; flat in vec3 vL; in float vB; flat in float vTx; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform vec3 uCam; uniform float uTime; uniform float uFond; uniform float uMou; uniform sampler2D uRiver; uniform sampler2D uFlow; uniform sampler2D uWaves; uniform sampler2DArray uTexA; uniform sampler2DArray uTexN; uniform sampler2DArray uT0; uniform sampler2DArray uT1; uniform sampler2DArray uT2; uniform sampler2D uGlobN; uniform sampler2D uGlobL; uniform float uFrame;
uniform sampler2D uPlaneSh; uniform mat4 uPlaneShM; uniform vec3 uPlanePos; uniform float uPlaneShOn; uniform vec4 uFlash; uniform vec3 uFlashCol; uniform vec4 uCloud;
const float WS=${WORLD.toFixed(1)};
float planeShadow(vec3 p){ if(uPlaneShOn<.5) return 1.; vec4 q=uPlaneShM*vec4(p,1.); if(abs(q.x)>.98||abs(q.y)>.98) return 1.; vec2 u=q.xy*.5+.5; float d=distance(p,uPlanePos); float r=(.6+d*.0085)/34.; float s=0.; float a=ign(gl_FragCoord.xy,mod(uFrame,16.))*6.283; vec2 e=vec2(cos(a),sin(a)); for(int i=0;i<8;i++){ e=mat2(-.737,.675,-.675,-.737)*e; vec2 o=e*sqrt((float(i)+.5)/8.)*r; s+=step(.999,textureLod(uPlaneSh,u+o,0.).r); } return mix(s/8.,1.,smoothstep(500.,1200.,d)); }
vec3 gX,gY; // derivees ecran de la position, calculees hors branche
struct Mt{ vec3 c; vec3 n; float h; float ao; float r; };
// matiere posee au sol, ou plaquee sur le cote d'une dalle (ax) : couleur, relief, ciel visible. Le plus haut des reliefs l'emporte :
// les pierres percent la mousse au lieu de s'y fondre. gFo garde la couleur que la tuile contient deja, pour n'ajouter que le detail.
vec3 gFo; float gW,gK,gL,gM,gId;
void det(int id,float w,int ax,inout Mt m){ float f=float(id); vec3 p=vW; vec2 u=ax==0?p.xz:ax==1?vec2(p.z,-p.y):vec2(p.x,-p.y),dx=ax==0?gX.xz:ax==1?vec2(gX.z,-gX.y):vec2(gX.x,-gX.y),dy=ax==0?gY.xz:ax==1?vec2(gY.z,-gY.y):vec2(gY.x,-gY.y); u/=PER; dx*=NET/PER; dy*=NET/PER;
  vec4 a=textureGrad(uTexA,vec3(u+oP,f),dx,dy),n=textureGrad(uTexN,vec3(u+oP,f),dx,dy); vec3 b=textureLod(uTexA,vec3(u+oP,f),gL).rgb; a.rgb*=a.rgb; b*=b;
  if(kS>.003){ vec4 c=textureGrad(uTexA,vec3(u+oS,f),dx,dy); vec3 d=textureLod(uTexA,vec3(u+oS,f),gL).rgb; c.rgb*=c.rgb; a=mix(a,c,kS); b=mix(b,d*d,kS); n=mix(n,textureGrad(uTexN,vec3(u+oS,f),dx,dy),kS); }
  float k=w*(.22+a.a); k*=k; k*=k; if(k>gM&&ax==0){ gM=k; gId=f; } gK+=k; gW+=w; gFo+=b*w; m.c+=a.rgb*k; m.h+=a.a*k; m.ao+=n.b*k; m.r+=n.a*k; vec2 t=n.rg*2.-1.; t/=max(sqrt(max(1.-dot(t,t),0.)),.35); m.n+=(ax==0?vec3(t.x,0.,t.y):ax==1?vec3(0.,-t.y,t.x):vec3(t.x,-t.y,0.))*k; }
// matiere de paroi, projetee par les cotes
Mt side(int id,vec3 p,float sc,vec2 w){ Mt m; m.c=vec3(0.);m.n=vec3(0.);m.h=0.;m.ao=0.;m.r=0.; float f=float(id);
  if(w.x>.06){ vec3 u=vec3(p.z/sc,-p.y/sc,f); vec2 dx=vec2(gX.z,-gX.y)*(NET/sc),dy=vec2(gY.z,-gY.y)*(NET/sc); vec4 a=textureGrad(uTexA,u,dx,dy),n=textureGrad(uTexN,u,dx,dy); vec2 t=n.rg*2.-1.; t/=max(sqrt(max(1.-dot(t,t),0.)),.35); m.c+=a.rgb*a.rgb*w.x; m.h+=a.a*w.x; m.ao+=n.b*w.x; m.r+=n.a*w.x; m.n+=vec3(0.,-t.y,t.x)*w.x; }
  if(w.y>.06){ vec3 u=vec3(p.x/sc,-p.y/sc,f); vec2 dx=vec2(gX.x,-gX.y)*(NET/sc),dy=vec2(gY.x,-gY.y)*(NET/sc); vec4 a=textureGrad(uTexA,u,dx,dy),n=textureGrad(uTexN,u,dx,dy); vec2 t=n.rg*2.-1.; t/=max(sqrt(max(1.-dot(t,t),0.)),.35); m.c+=a.rgb*a.rgb*w.y; m.h+=a.a*w.y; m.ao+=n.b*w.y; m.r+=n.a*w.y; m.n+=vec3(t.x,-t.y,0.)*w.y; }
  float k=1./(step(.06,w.x)*w.x+step(.06,w.y)*w.y); m.c*=k;m.h*=k;m.ao*=k;m.n*=k;m.r*=k; return m; }
// fil de l'eau : quatre mailles recouvertes, chacune avec son cap constant. Le motif s'etire dans le courant sans jamais se tordre dans les meandres.
// Rend l'ecart a la moyenne de trois motifs (en ecarts types) et, pour les chutes, celui de deux voiles qui tombent.
void courant(vec2 q,vec2 fd,float v,float ch,out vec3 st,out vec2 vo){ const float CE=38.; vec2 g=q/CE-.5,i0=floor(g),f=g-i0; f=f*f*(3.-2.*f); st=vec3(0.); vo=vec2(0.); float w2=0.;
  for(int k=0;k<4;k++){ vec2 o=vec2(k==1||k==3?1.:0.,k>1?1.:0.),c=(i0+o+.5)*CE; float w=(o.x>.5?f.x:1.-f.x)*(o.y>.5?f.y:1.-f.y); if(w<.004) continue; w2+=w*w;
    vec2 d=textureLod(uFlow,c/WS+.5,0.).rg*2.-1.; float l=length(d); d=l>.04?d/l:fd; vec2 r=q-c,e=vec2(-d.y,d.x),hs=fract(c*vec2(.01373,.01927)); const vec2 S=vec2(1./64.,1./13.);
    st+=w*(textureGrad(uNoise,vec2(dot(r,d),dot(r,e))*S+hs-vec2(uTime*v,0.),vec2(dot(gX.xz,d),dot(gX.xz,e))*S,vec2(dot(gY.xz,d),dot(gY.xz,e))*S).rgb-vec3(.498,.568,.568));
    if(ch>.01){ float la=dot(r,e); vec2 a=texture(uNoise,vec2(la/19.+hs.x,vW.y/170.+uTime*.20)).rb,b=texture(uNoise,vec2(la/5.3+hs.y,vW.y/61.+uTime*.55)).rb; vo+=w*vec2(a.x*.6+b.x*.4-.498,b.y*.6+a.y*.4-.568); } }
  float n=1./sqrt(max(w2,.05)); st*=n/vec3(.113,.189,.157); vo*=n/vec2(.085,.115); }
// eau : ce qui sort de l'eau et l'eclat du soleil ; le reflet, de poids F, est calcule a la composition (ecran, relief, puis ciel)
vec3 waterCol(vec3 V,vec3 N,float ro,vec3 body,vec3 S,out float F,out vec3 D){ float nv=max(dot(N,V),.02); F=.02+.98*pow(1.-nv,5.)*mix(1.,.62,ro); vec3 H=normalize(V+uSunDir); float nl=max(dot(N,uSunDir),0.),a=max(ro*ro,.0016); D=S*min(ggx(max(dot(N,H),0.),a)*smithV(nl,nv,a)*nl*PI*(.02+.98*pow(1.-sat(dot(H,V)),5.)),60.); return body*(1.-F)+D; }
void main(){
  vec3 P=vW; gX=dFdx(P); gY=dFdy(P); float dist=distance(P,uCam); vec3 V=(uCam-P)/dist; vec2 uv=P.xz/WS+.5; bool inM=max(abs(uv.x-.5),abs(uv.y-.5))<.4985; float px=dist*.0011; float h=vH;
  vec4 a0=texture(uT0,vec3(vU,vL.x),-.7),a1=texture(uT1,vec3(vU,vL.x),-.7),a2=texture(uT2,vec3(vU,vL.x),-.7); vec2 vx=dFdx(vV)*.62,vy=dFdy(vV)*.62; if(vB>.004){ vec3 u=vec3(vV,vL.y); a0=mix(a0,textureGrad(uT0,u,vx,vy),vB); a1=mix(a1,textureGrad(uT1,u,vx,vy),vB); a2=mix(a2,textureGrad(uT2,u,vx,vy),vB); }
  float nl_=log2(max(px,1e-3)*512.); vec4 nz=textureLod(uNoise,P.xz/310.,max(0.,nl_-8.3)),nz2=vec4(.5),nz3=vec4(.5); bool eau=!inM||h<8.; float s0=inM?(texture(uRiver,uv).r-.5)*80.:-40.; if(s0>-14.) eau=true; if(eau){ nz2=textureLod(uNoise,P.xz/2900.+.37,0.); nz3=textureLod(uNoise,P.xz/43.,max(0.,nl_-5.4)); }
  float cs_=cloudShadow(P),pl=planeShadow(P); vec3 amb=envDiff(vec3(0.,1.,0.));
  float shore=h-(vSea*.55+.35*sin(uTime*.35+nz2.r*14.)*smoothstep(-3.,0.,h)); float sea=inM?smoothstep(max(.10,px*.05),-max(.10,px*.05),shore):1.;
  float sd=s0; float nearW=1.-smoothstep(500.,2600.,dist); sd+=(nz3.r-.5)*5.*nearW+(nz.r-.5)*7.; float riv=smoothstep(-px*1.4-.35,px*1.4+.35,sd)*(1.-sea);
  vec3 N; N.xz=a1.rg*2.-1.; N.xz*=abs(N.xz); N.y=sqrt(max(0.,1.-dot(N.xz,N.xz))); vec3 N0=N; vec3 col=vec3(0.),Dt=vec3(0.),Ng=N; float sh=a1.b*cs_*pl,wr=0.,rg=.9;
  if(sea<1.&&riv<1.){
    vec3 al=a0.rgb*a0.rgb; float ice=smoothstep(.55,.95,a1.a),mo=sat(a1.a*2.)*(1.-ice),mare=smoothstep(.90,.985,mo); float rock=a2.r,mou=a2.g,veg=a2.g+a2.b,sable=max(a2.a*2.-1.,0.),dal=max(1.-a2.a*2.,0.); vec3 Gn=normalize(cross(gY,gX)); Gn.y=abs(Gn.y); { float k=rock*smoothstep(.58,.76,Gn.y); rock-=k; dal+=k; } /* un ressaut peint sur un maillage presque plat se detaille par le dessus */ float nr=(1.-smoothstep(NR0,NR1,dist))*(1.-mare),mid=1.-smoothstep(5000.,11000.,dist); vec3 dn=vec3(0.); float cav=1.,dh=.5,rm=mix(mix(mix(.86,.74,rock),.93,veg),.40,ice);
    if(nr>.004&&rock<.97){ // grain fin : coussins, touffes, pierres, galets
      Mt m; m.c=vec3(0.);m.n=vec3(0.);m.h=0.;m.ao=0.;m.r=0.; gFo=vec3(0.); gW=0.; gK=0.; gM=0.; gId=-1.; plage(P.xz); gL=max(log2(max(vTx,px*.7)*TEX/PER),0.); float reste=max(0.,1.-rock-veg-sable-dal-ice);
      if(a2.g>.05) det(2,a2.g,0,m); if(a2.b>.05) det(3,a2.b,0,m); int ax=0; { vec3 w=abs(Gn); if(w.y<=.60) ax=w.x>w.z?1:2; } if(reste>.05) det(1,reste,ax,m); if(sable>.05) det(4,sable,0,m); if(dal>.05) det(7,dal,ax,m);
      if(ice>.05){ vec3 u=vec3(P.xz/26.,5.); vec2 dx=gX.xz*(NET/26.),dy=gY.xz*(NET/26.); vec4 a=textureGrad(uTexA,u,dx,dy),n=textureGrad(uTexN,u,dx,dy); vec3 b=textureLod(uTexA,u,max(log2(vTx*TEX/26.),0.)).rgb; float k=ice*(.22+a.a); k*=k; k*=k; gK+=k; gW+=ice; gFo+=b*b*ice; m.c+=a.rgb*a.rgb*k; m.h+=a.a*k; m.ao+=n.b*k; m.r+=n.a*k; m.n+=vec3(n.r*2.-1.,0.,n.g*2.-1.)*k; }
      if(gK>0.){ float k=nr*(1.-rock),i=1./gK; al*=mix(vec3(1.),clamp((m.c*i+.0012)/(gFo/gW+.0012),vec3(.05),vec3(6.)),k); dn+=m.n*i*k*mix(1.,.30,mo*(1.-veg))*mix(1.,.62,a2.b); cav=mix(1.,m.ao*i,k); dh=mix(.5,m.h*i,k); rm=mix(rm,m.r*i,k);
        #if OMBN>0
        if(gId>0.&&dist<OMBD&&sh>.01){ // chaque pierre, chaque coussin porte son ombre : marche courte vers le soleil dans le relief de la matiere
          float am=gId<1.5?.66:gId<2.5?.41:gId<3.5?.18:gId<4.5?.09:.72,h0=m.h*i,sn=dot(N0,uSunDir),tn=max(sn,.05)/sqrt(max(1.-sn*sn,.02)),t=.035*(.7+.6*ign(gl_FragCoord.xy,mod(uFrame,16.)))+px*.5,o=1.; vec2 l=uSunDir.xz/max(length(uSunDir.xz),1e-3),q=P.xz/PER+oP,dx=gX.xz*(NET/PER),dy=gY.xz*(NET/PER); for(int j=0;j<OMBN;j++){ float y=textureGrad(uTexA,vec3(q+l*t/PER,gId),dx,dy).a; o=min(o,1.-((y-h0)*am-t*tn-.008)/(t*.16+.010)); t*=OMBP; } sh*=mix(1.,smoothstep(0.,1.,o),k*(1.-smoothstep(OMBD*.6,OMBD,dist))); }
        #endif
      }
    }
    if(rock>.02&&mid>0.){ // paroi : coulees puis orgues
      vec2 sw=N.xz*N.xz; sw=sw*sw+1e-6; sw/=sw.x+sw.y; // la somme vaut toujours 1, meme sur un replat
      float yo=textureLod(uNoise,P.xz/9000.,2.).r*60.; Mt b=side(6,P+vec3(0.,yo,0.),160.,sw); vec3 rc=mix(vec3(1.),max(b.c/vec3(.0735,.0675,.0594),vec3(.52)),mid); dn+=b.n*mid*1.05*rock; float hR=b.h,ca=b.ao,rR=b.r; float n2=1.-smoothstep(500.,1900.,dist); if(n2>0.){ Mt a=side(0,P+vec3(0.,yo*.9,0.),26.,sw); rc*=mix(vec3(1.),mix(vec3(1.),a.c/vec3(.0686,.0632,.0588),.85)*(.62+.78*hR),n2*.9); dn+=a.n*n2*.9*rock; ca=mix(ca,a.ao,n2*.7); hR=mix(hR,a.h*.5+hR*.5,n2); rR=mix(rR,a.r,n2*.75); }
      al*=mix(vec3(1.),rc,rock); cav*=mix(1.,.56+ca*.92,rock*mid); dh=mix(dh,hR,rock); rm=mix(rm,rR,rock*mid); }
    if(s0>-9.&&h>1.){ float bg=smoothstep(-5.5,-.2,sd+(dh-.5)*3.4+(nz3.r-.5)*4.)*(1.-rock*.7); al*=mix(1.,.60,bg*bg); mo=max(mo,bg*.8); } float ro=mix(rm,.20+.12*dh,mo*(1.-veg*.7)); { float mw=uMou*(1.-veg)*(1.-mo)*(1.-ice); al*=1.-.30*mw; ro=mix(ro,.60+.16*dh,mw*.8); } /* temps humide : roche et gravier plus sombres, luisants */ { float lm=.62*mo*sable*(1.-rock); N.xz*=1.-lm; dn.xz*=1.-lm*.5; } // sable gorge d'eau : le film lisse les bosses
    if(mare>0.){ vec2 rd=textureLod(uWaves,P.xz/13.,clamp(log2(px*15.),0.,7.)).xy*.05; N=normalize(mix(N,vec3(-rd.x,1.,-rd.y),mare)); ro=mix(ro,.07,mare); al=mix(al,vec3(.010,.010,.008),mare); rm=mix(rm,.07,mare); }
    N=normalize(N+dn*(1.-mare)); cav=sat(cav); float A=a0.a*mix(1.,cav,.92); ro=sqrt(sqrt(min(ro*ro*ro*ro+.10*smoothstep(150.,2600.,dist)*(1.-mo*.8),1.))); // au loin, le relief trop fin pour un pixel devient de la rugosite
    float nl=dot(N,uSunDir); float nl0=smoothstep(-.10,.14,dot(N0,uSunDir)); float df=sat(nl)*nl0; float nv=max(dot(N,V),.03);
    float ms=sat(abs(nl)+2.*cav*cav-1.+.25); vec3 L=uSunCol*sh*mix(1.,ms,mix(.85,.60,veg)); // micro-ombres dans les creux
    float bk=pow(sat(dot(-V,uSunDir)),3.); float wrap=sat((nl+.35)/1.35)*nl0; vec3 dfv=al*(wrap*.84+vec3(1.30,1.18,.42)*bk*wrap*1.35+pow(1.-nv,3.)*mix(.20,.55,mou)*wrap); // velours : la mousse s'eclaire en lumiere rasante
    vec2 eb=envBrdf(ro,nv); vec3 f0=vec3(mix(.042,.026,mo)),fs,kd=image(al,f0,eb,fs),sp=soleil(vec3(0.),f0,ro,N,V,sat(nl),eb)*nl0; Dt=(mix(al*df,dfv,veg)+sp*(1.-veg*.6))*L; col=Dt;
    vec3 aU=envDiff(normalize(vec3(N.x*.8,N.y+.30,N.z*.8)))*uFond; vec3 bo=textureLod(uGlobL,uv+N0.xz*(150./WS),2.5).rgb*mix(.55,1.,cs_); col+=kd*(aU*(.62+.38*sat(N.y))*A*1.16+bo*(1.05-.80*sat(N.y))*mix(1.,A,.5)*1.4);
    float w=fs.g*occSpec(nv,A,ro)*(1.-veg*.6),q=smoothstep(.50,.36,ro); if(q<1.) col+=mix(envMap(reflect(-V,N),ro),bo*1.2,sat(.35-N.y)*.8)*w*(1.-q); wr=w*q; Ng=N; rg=ro;
  }
  if(riv>0.){ // rivieres glaciaires, cascades
    vec2 fd=texture(uFlow,uv).rg*2.-1.; float fl=length(fd); fd=fl>.05?fd/fl:vec2(0.,1.); vec2 gn=textureLod(uGlobN,uv,.5).rg*2.-1.; gn*=abs(gn); float tn=length(gn)/sqrt(max(1.-dot(gn,gn),.05)); float t=uTime*.55; vec2 q=P.xz; float f1=fract(t*.25),f2=fract(t*.25+.5); float l1=clamp(log2(px*7.)+1.3,0.,7.); vec2 a=textureLod(uWaves,(q-fd*f1*9.)/31.,l1).xy,b=textureLod(uWaves,(q-fd*f2*9.)/31.+.31,l1).xy; float wb=abs(f1*2.-1.); vec2 s=mix(a,b,wb)*.16; if(dist<900.){ vec2 c=textureLod(uWaves,(q.yx-fd.yx*f1*7.)/9.,clamp(log2(px*22.)+1.,0.,7.)).yx,d=textureLod(uWaves,(q.yx-fd.yx*f2*7.)/9.+.6,clamp(log2(px*22.)+1.,0.,7.)).yx; s+=mix(c,d,wb)*.10*(1.-smoothstep(300.,900.,dist)); }
    float vif=smoothstep(.05,.24,tn),fall=smoothstep(.45,.95,tn)*smoothstep(.06,.30,fl); vec3 st; vec2 vo; courant(q,fd,.030+.07*vif,fall,st,vo); s*=mix(.45,1.75,smoothstep(-1.1,1.4,st.x+st.y*.5))*(1.+vif*1.3); /* plaques lisses et plaques froissees */ vec3 Nw=normalize(vec3(mix(gn,N0.xz,vif)*.6-s,1.).xzy); float ro=clamp(.12+px*.030+vif*.10,.12,.44); vec3 lit=uSunCol*sh*max(uSunDir.y,.1)+amb*a0.a; vec3 lait=mix(vec3(.105,.118,.112),vec3(.052,.080,.084),smoothstep(3.,18.,sd+st.x*2.6))*clamp(1.+st.x*.17+st.z*.10,.55,1.6); vec3 body=mix(vec3(.030,.030,.030),lait,1.-exp(-max(sd,0.)*.42))*lit; float F; vec3 D,cw=waterCol(V,Nw,ro,body,uSunCol*sh,F,D);
    float edge=1.-smoothstep(0.,7.,sd); float fo=0.,ecl=1.; if(fall>.01){ float v1=vo.x*.75+vo.y*.55+smoothstep(0.,9.,sd)*.7; fo=fall*smoothstep(-1.1,1.0,v1); ecl=mix(1.,.42+.95*smoothstep(-1.4,1.7,v1),fall); } // voiles de la chute
    { float x=st.z*.8+st.y*.6; float ra=vif*smoothstep(.75-1.25*vif,1.9-1.1*vif,x+edge*.35); fo=max(fo,ra*.92); ecl=mix(ecl,.50+.42*smoothstep(-.4,1.8,x),vif*(1.-fall)); } // eau vive : filets blancs entre des langues sombres
    fo=sat(fo); vec3 De=vec3(.74,.79,.81)*ecl*uSunCol*sh*(.35+.65*sat(dot(N0,uSunDir))); cw=mix(cw,De+vec3(.74,.79,.81)*ecl*amb*a0.a,fo); col=mix(col,cw,riv); Dt=mix(Dt,mix(D+body*.6*(1.-F),De,fo),riv); wr=mix(wr,F*(1.-fo),riv); if(riv>.5){ Ng=Nw; rg=mix(ro,.8,fo); } }
  if(sea>0.){ float shs=(inM?textureLod(uGlobN,uv,0.).b:1.)*cs_*pl; float lx=log2(px*2.4),lod=clamp(lx,0.,8.); vec2 q=P.xz; vec4 w1=textureLod(uWaves,q/190.,lod),w2=textureLod(uWaves,(q.yx+37.)/83.,clamp(lx+1.1,0.,8.)),w3=textureLod(uWaves,(mat2(.8,-.6,.6,.8)*q)/29.,clamp(lx+2.6,0.,8.)); float dp=inM?max(-h,0.):60.; float calm=mix(.35,1.,smoothstep(0.,14.,dp)); vec2 s=(w1.xy+w2.yx*.62+vec2(w3.x*.8+w3.y*.6,-w3.x*.6+w3.y*.8)*.34)*calm; float pr=1.-smoothstep(60.,240.,dist); if(pr>0.){ vec2 w4=textureLod(uWaves,(mat2(.45,.89,-.89,.45)*q)/7.9+uTime*vec2(.011,.007),clamp(lx+4.5,0.,8.)).xy; s+=vec2(w4.x*.45-w4.y*.89,w4.x*.89+w4.y*.45)*.23*pr*(.35+1.3*nz3.r); } // de pres, des rides fines, par plaques, sur la houle
    float gust=.72+.56*nz2.r; s*=gust; vec3 Nw=normalize(vec3(-s.x,1.,-s.y)); float ro=clamp(.10+.052*lod*gust,.10,.40);
    vec3 deep=vec3(.0045,.021,.028),shal=vec3(.030,.085,.082); vec3 lit=uSunCol*shs*max(uSunDir.y,.12)+amb; vec3 body=mix(shal,deep,1.-exp(-dp*.16))*lit*(.8+.5*sat(w1.z*.5+.3)); body+=vec3(.012,.058,.052)*uSunCol*shs*sat(w1.z*.8+.1)*pow(sat(dot(-V,uSunDir)*.5+.5),3.)*sat(length(s)*2.2)*1.6; vec3 bed=vec3(.040,.042,.045)*lit; body=mix(body,bed,exp(-dp*.75)); float F; vec3 D,cw=waterCol(V,Nw,ro,body,uSunCol*shs,F,D);
    float cap=smoothstep(.62,1.05,w1.z*.55+w2.z*.45+nz.b*.42-.10)*smoothstep(.45,.75,nz3.r+nz.r*.45)*calm*(1.-smoothstep(900.,4200.,dist)*.6); float sf=0.; if(dp<7.){ float lg=1.-smoothstep(500.,3000.,dist)*.72; float ph=dp*1.35+uTime*.55+nz.r*6.+nz2.g*9.; float li=pow(sat(.5+.5*sin(ph)),9.)*smoothstep(5.2,.8,dp)*smoothstep(.42,.66,nz3.r*.55+nz.g*.5); sf=max(li*.9,smoothstep(.60,.04,dp)*smoothstep(.66,.88,nz3.b*.72+nz.b*.34)*.75)*lg; } /* dentelle d'ecume : le sable noir reste visible dessous */ if(cap>.01){ float de=textureLod(uNoise,q/11.+uTime*.012,clamp(nl_-3.5,0.,8.)).b*.6+textureLod(uNoise,q.yx/3.1,clamp(nl_-1.6,0.,8.)).b*.4; cap*=smoothstep(.62,.30,de-cap*.22)*.85+.05; } /* une crete blanche est une dentelle, pas une tache */ float fo=sat(cap*.75+sf*.9); vec3 De=vec3(.74,.79,.82)*uSunCol*shs*(.3+.7*uSunDir.y); cw=mix(cw,De+vec3(.74,.79,.82)*amb,fo); col=mix(col,cw,sea); Dt=mix(Dt,mix(D+body*.6*(1.-F),De,fo),sea); wr=mix(wr,F*(1.-fo),sea); if(sea>.5){ Ng=Nw; rg=mix(max(ro,.17+.05*pr),.8,fo); } /* le ciel reflete est un peu plus flou que l'eclat du soleil : les rides trop fines pour l'image le brouillent, sinon les nuages y font des taches a bord net */ }
  if(uFlash.w>0.){ vec3 q=uFlash.xyz-P; float d2=dot(q,q); col+=uFlashCol*.05*sat(dot(N,normalize(q)))*uFlash.w/(1.+d2*.0012); }
  o0=vec4(min(col,vec3(120.)),1.); o1=surface(Ng,rg,Dt,col,wr);
}`;

// lecture du sol par les objets poses dessus (rochers, herbe)
export const SOL = `
uniform highp sampler2D uPage; uniform vec4 uPageO; uniform sampler2DArray uHT; uniform sampler2DArray uT0; uniform sampler2DArray uT1; uniform sampler2DArray uT2;
vec4 page(vec2 xz,out vec2 u){ vec2 p=(xz-uPageO.xy)/48.,f=floor(p); u=vec2(0.); if(f.x<0.||f.y<0.||f.x>63.||f.y>63.) return vec4(0.); vec4 t=texelFetch(uPage,ivec2(f),0); u=t.zw+(p-f)*t.y; return t; }
float hSol(vec2 u,float l){ vec2 v=textureLod(uHT,vec3((u*GR+.5)/(GR+1.),l),0.).rg; return v.x+v.y; }
vec3 cSol(vec2 u,float l){ return vec3((u*TR+4.)/(TR+8.),l); }
`;

export class Terrain {
  constructor(r, q) { this.r = r; this.q = q; this.scene = new THREE.Scene(); this.nodes = 0; }
  async load(base) {
    const r = this.r, q = this.q, S = q.tex, ts = q.map;
    const jobs = {
      h: grayPNG(base + 'height.png'), dh: image(base + 'relief.webp'), aux: image(base + 'eaux.webp'), veg: image(base + 'veg.jpg'), moss: image(base + 'moss.jpg'), scree: image(base + 'scree.jpg'), sand: image(base + 'sand.jpg'), ao: image(base + 'ao.jpg'),
      river: image(base + 'river.jpg', q.river < 4096 ? { size: q.river } : {}), flow: image(base + 'flow.png'), noise: image(base + 'noise.png'), th: image(base + 'theight.webp'),
    };
    const layers = []; for (let i = 0; i < 8; i++) layers.push([image(base + `t${i}a.webp`), image(base + `t${i}n.webp`)]);
    const di = await jobs.dh, H = await affiner(await jobs.h, di); if (di.close) di.close(); this.ground = new Ground(H);
    const h4 = new THREE.DataTexture(H, N, N, THREE.RedIntegerFormat, THREE.UnsignedShortType); h4.internalFormat = 'R16UI'; h4.minFilter = h4.magFilter = THREE.NearestFilter; h4.generateMipmaps = false; h4.unpackAlignment = 2; h4.needsUpdate = true; U.uH4.value = h4;
    { const n = N / 2, a0 = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = 2 * j * N + 2 * i; a0[j * n + i] = (H[k] + H[k + 1] + H[k + N] + H[k + N + 1]) * 0.01 - 128; } const mips = [{ data: a0, width: n, height: n }]; let a = a0, s = n; while (s > 1) { const t = s >> 1, b = new Float32Array(t * t); for (let j = 0; j < t; j++) for (let i = 0; i < t; i++) { const k = 2 * j * s + 2 * i; b[j * t + i] = (a[k] + a[k + 1] + a[k + s] + a[k + s + 1]) * 0.25; } mips.push({ data: b, width: t, height: t }); a = b; s = t; }
      const ht = new THREE.DataTexture(a0, n, n, THREE.RedFormat, THREE.FloatType); ht.mipmaps = mips; ht.generateMipmaps = false; ht.minFilter = THREE.NearestMipmapNearestFilter; ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true; U.uHeight.value = ht; }
    this.bounds(H);
    const T = {}; for (const k of ['veg', 'moss', 'scree', 'sand', 'ao', 'th', 'aux']) T[k] = tex(await jobs[k], { generateMipmaps: k === 'th', minFilter: k === 'th' ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter });
    const M8 = { type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
    this.nrm = rt(2048, 2048, M8); new Pass(FS_NRM, { uH4: U.uH4, uAo: { value: T.ao }, uScree: { value: T.scree } }).render(r, this.nrm); U.uNrm.value = this.nrm.texture;
    this.mask = rt(ts, ts, M8); new Pass(FS_MASK, { uA: { value: T.veg }, uB: { value: T.moss }, uC: { value: T.sand } }).render(r, this.mask); U.uMask.value = this.mask.texture;
    this.aux = rt(ts, ts, M8); new Pass(FS_AUX, { uA: { value: T.aux } }).render(r, this.aux); U.uAux.value = this.aux.texture;
    U.uRiver.value = tex(await jobs.river, { format: THREE.RedFormat, anisotropy: q.aniso }); U.uFlow.value = tex(await jobs.flow); U.uNoise.value = tex(await jobs.noise, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    const arr = () => { const t = new THREE.WebGLArrayRenderTarget(S, S, 8, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: false }); t.texture.anisotropy = q.aniso; return t; };
    const A = arr(), B = arr(), u = () => ({ uImg: { value: null }, uHgt: { value: T.th }, uCell: { value: new THREE.Vector2() }, uRug: { value: new THREE.Vector3() }, uVol: { value: 2 } }), pa = new Pass(FS_PACKA, u()), pn = new Pass(FS_PACKN, u());
    for (let i = 0; i < 8; i++) {
      const [x, y] = await Promise.all(layers[i]); const o = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 1 };
      for (const [p, img, t] of [[pa, x, A], [pn, y, B]]) { const tx = tex(img, o); p.u.uImg.value = tx; p.u.uCell.value.set(i % 4, i >> 2); p.u.uRug.value.set(...RUGOSITE[i]); p.u.uVol.value = Math.round(img.width / img.height); t.texture.generateMipmaps = i === 7; p.render(r, t, i); tx.dispose(); if (img.close) img.close(); }
    }
    U.uTexA.value = A.texture; U.uTexN.value = B.texture; for (const k in T) T[k].dispose();
    const R1 = { format: THREE.RedFormat }; this.hlo = rt(1024, 1024, { ...R1, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); new Pass(FS_SUN0, { uHeight: U.uHeight }, { uHalf: 1 }).render(r, this.hlo); U.uHLo.value = this.hlo.texture;
    this.sun = [rt(2048, 2048, R1), rt(2048, 2048, R1)]; this.p0 = new Pass(FS_SUN0, { uHeight: U.uHeight }, { uHalf: 0 }); this.pS = new Pass(FS_SUN, { uSrc: { value: null }, uStep: { value: new THREE.Vector2() }, uDrop: { value: 0 } });
    this.tuiles = new Tuiles(r, q); this.renvoi = rt(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.pR = new Pass(FS_RENVOI, pick('uGlob', 'uGlobN', 'uSkyLut', 'uSunDir', 'uSunCol', 'uNight', 'uEnvF', 'uFond')); U.uGlobL.value = this.renvoi.texture;
    this.waves(); this.build();
  }
  waves() {
    const n = this.q.waveN, W = [], g = 9.81, L = 190; let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const lam = 70 * Math.pow(2.6 / 70, i / (n - 1)), k = L / lam, an = 0.9 + (R() + R() + R() - 1.5) * 1.35, x = Math.round(Math.cos(an) * k) || 0, y = Math.round(Math.sin(an) * k) || 1, kk = Math.hypot(x, y) * 2 * Math.PI / L; const am = 0.50 * Math.pow(lam / 70, 0.98) / Math.sqrt(n / 10); W.push({ v: new THREE.Vector4(x, y, am, 0), w: Math.sqrt(g * kk), p: R() * 6.28 }); }
    this.wv = W; const sz = this.q.waveSize; this.wrt = rt(sz, sz, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.pW = new Pass(FS_WAVE, { uW: { value: W.map(w => w.v) }, uTime: U.uTime }, { NW: n }); U.uWaves.value = this.wrt.texture;
  }
  tick(t) { for (const w of this.wv) w.v.w = (w.w * t + w.p) % 6.2831853; this.pW.render(this.r, this.wrt); }
  sunShadow() { // carte des ombres longues du relief, puis toutes les tuiles sont a refaire
    const s = U.uSunSol.value, l = Math.hypot(s.x, s.z), dx = s.x / l, dz = s.z / l, tan = s.y / l, tx = WORLD / 2048; let [a, b] = this.sun; this.p0.render(this.r, a);
    for (let k = 0; k < 11; k++) { const st = 1.3 * Math.pow(1.9, k); this.pS.u.uSrc.value = a.texture; this.pS.u.uStep.value.set(dx * st / 2048, dz * st / 2048); this.pS.u.uDrop.value = st * tx * tan; this.pS.render(this.r, b);[a, b] = [b, a]; }
    U.uSunH.value = a.texture; this.tuiles.vider(); this.plein = true;
  }
  eclairer() { this.pR.render(this.r, this.renvoi); }
  bounds(h) { // min / max par noeud de 48 m (8 mailles)
    const n = N / 8, lo = [new Float32Array(n * n)], hi = [new Float32Array(n * n)];
    for (let J = 0; J < n; J++) for (let I = 0; I < n; I++) { let a = 65535, b = 0; const o = J * 8 * N + I * 8; for (let j = 0; j < 8; j++) for (let i = 0, k = o + j * N; i < 8; i++, k++) { const v = h[k]; if (v < a) a = v; if (v > b) b = v; } lo[0][J * n + I] = a * 0.04 - 128; hi[0][J * n + I] = b * 0.04 - 128; }
    let s = n; while (s > 1) { const t = s >> 1, a = lo[lo.length - 1], b = hi[hi.length - 1], c = new Float32Array(t * t), d = new Float32Array(t * t); for (let j = 0; j < t; j++) for (let i = 0; i < t; i++) { const k = 2 * j * s + 2 * i; c[j * t + i] = Math.min(a[k], a[k + 1], a[k + s], a[k + s + 1]); d[j * t + i] = Math.max(b[k], b[k + 1], b[k + s], b[k + s + 1]); } lo.push(c); hi.push(d); s = t; }
    this.lo = lo; this.hi = hi;
  }
  build() {
    const G = this.q.grid, W = G + 1, g = new THREE.InstancedBufferGeometry(), p = [], ix = [];
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) p.push(i / G, 0, j / G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; if ((i + j) & 1) ix.push(a, c, b, b, c, d); else ix.push(a, c, d, a, d, b); }
    const bord = []; for (let i = 0; i < G; i++) bord.push(i); for (let j = 0; j < G; j++) bord.push(j * W + G); for (let i = G; i > 0; i--) bord.push(G * W + i); for (let j = G; j > 0; j--) bord.push(j * W); // jupe : cache les raccords
    const b0 = p.length / 3; for (const v of bord) p.push(p[3 * v], -1, p[3 * v + 2]); for (let k = 0; k < bord.length; k++) { const a = bord[k], b = bord[(k + 1) % bord.length], c = b0 + k, d = b0 + (k + 1) % bord.length; ix.push(a, b, c, b, d, c); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1));
    const at = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(1200 * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.iA = at('iNode', 4); this.iB = at('iOwn', 4); this.iC = at('iPar', 4); this.iF = at('iFade', 1);
    const m = this.material = mat({ vertexShader: VERT, fragmentShader: FRAG, depthTest: true, depthWrite: true, side: THREE.DoubleSide, defines: { GR: G.toFixed(1), TR: this.q.tuile.toFixed(1), TEX: this.q.tex.toFixed(1), PER: PER.toFixed(1), NET: '.5', OMBN: this.q.ombre[0], OMBP: this.q.ombre[1].toFixed(2), OMBD: this.q.ombre[2].toFixed(1), NR0: this.q.pres[0].toFixed(1), NR1: this.q.pres[1].toFixed(1) }, uniforms: { ...pick('uCam', 'uTime', 'uFond', 'uMou', 'uFrame', 'uRiver', 'uFlow', 'uNoise', 'uWaves', 'uTexA', 'uTexN', 'uT0', 'uT1', 'uT2', 'uHT', 'uGlobN', 'uGlobL', 'uSkyLut', 'uSunDir', 'uSunCol', 'uNight', 'uCloudSh', 'uCloudShC', 'uEnvF', 'uPlaneSh', 'uPlaneShM', 'uPlanePos', 'uPlaneShOn', 'uFlash', 'uFlashCol', 'uCloud'), uK: { value: this.q.lodK } } });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.scene.matrixWorldAutoUpdate = false; this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.box = new THREE.Box3(); this.bo2 = new THREE.Box3();
    this.page = new Float32Array(64 * 64 * 4); this.pageT = new THREE.DataTexture(this.page, 64, 64, THREE.RGBAFormat, THREE.FloatType); this.pageT.minFilter = this.pageT.magFilter = THREE.NearestFilter; this.pageT.needsUpdate = true; U.uPage.value = this.pageT;
  }
  // carte des tuiles autour de la camera : tout objet pose peut ainsi lire la hauteur et la couleur du sol
  noter(x, z, w, id, k, ox, oz) { const po = U.uPageO.value, i0 = Math.round((x - po.x) / S0), j0 = Math.round((z - po.y) / S0), p = this.page; for (let j = Math.max(0, -j0); j < w && j0 + j < 64; j++) for (let i = Math.max(0, -i0); i < w && i0 + i < 64; i++) { const o = ((j0 + j) * 64 + i0 + i) * 4; p[o] = id; p[o + 1] = k / w; p[o + 2] = ox + i * k / w; p[o + 3] = oz + j * k / w; } }
  // choisit les noeuds visibles, reclame leurs tuiles et en fabrique quelques-unes
  select(cam, dt = 0.016) {
    const Q = this.tuiles; Q.tick++; Q.time += dt; if (this.plein) { this.plein = false; this.saut = true; } this.visite(cam); if (this.saut) { this.saut = false; for (let k = 0; k < 4 && Q.want.length; k++) { Q.work(420); Q.time += 1; this.visite(cam); } } else Q.work(this.hate > 0 ? (this.hate--, this.q.tuilesFrame * 4) : this.q.tuilesFrame);
  }
  visite(cam) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm); const Q = this.tuiles, A = this.iA.array, B = this.iB.array, C = this.iC.array, F = this.iF.array, K = this.q.lodK, c = cam.position, lo = this.lo, hi = this.hi, fr = this.fr, bx = this.box, b2 = this.bo2; let n = 0;
    // tuile du niveau l, ou a defaut l'ancetre le plus fin deja pret ; ecrit couche, echelle, decalage
    const trouve = (o, k, l, i, j, l0, i0, j0) => { let t; while (l < NIV && !(t = Q.get(l, i, j))) { l++; i >>= 1; j >>= 1; } if (!t) { o[k] = 0; return null; } const w = 1 << (l - l0); o[k] = t.id; o[k + 1] = 1 / w; o[k + 2] = (i0 - i * w) / w; o[k + 3] = (j0 - j * w) / w; t.l = l; return t; };
    const visit = (x, z, l) => {
      const s = S0 * (1 << l); let y0 = -3, y1 = 3; const i = Math.round((x + HALF) / s), j = Math.round((z + HALF) / s), w = 512 >> l, dedans = l < NIV && i >= 0 && j >= 0 && i < w && j < w;
      if (dedans) { y0 = Math.max(lo[l][j * w + i], 0) - 7; y1 = Math.max(hi[l][j * w + i], 0) + 10; } else if (l >= NIV) y1 = 1200;
      const mg = s * 0.30 + 40; b2.min.set(x - mg, y0 - mg, z - mg); b2.max.set(x + s + mg, y1 + mg, z + s + mg); if (!fr.intersectsBox(b2)) return; bx.min.set(x, y0, z); bx.max.set(x + s, y1, z + s); const vu = fr.intersectsBox(bx);
      const dx = Math.max(x - c.x, 0, c.x - x - s), dy = Math.max(y0 - c.y, 0, c.y - y1), dz = Math.max(z - c.z, 0, c.z - z - s), d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l > 0 && d < s * K) { const h = s / 2, a = c.x > x + h ? h : 0, b = c.z > z + h ? h : 0; visit(x + a, z + b, l - 1); if (Math.abs(c.x - x - h) < Math.abs(c.z - z - h)) { visit(x + h - a, z + b, l - 1); visit(x + a, z + h - b, l - 1); } else { visit(x + a, z + h - b, l - 1); visit(x + h - a, z + b, l - 1); } visit(x + h - a, z + h - b, l - 1); return; } // du plus proche au plus loin
      const mer = !dedans || y1 < 6 && hi[l][j * w + i] < -2; if (!mer) { const pr = (NIV - l) * 1e5 + d + (vu ? 0 : 3e6); if (l < 8) Q.ask(l + 1, i >> 1, j >> 1, pr - 2e5); Q.ask(l, i, j, pr); }
      if (!vu || n >= 1200) return; A[4 * n] = x; A[4 * n + 1] = z; A[4 * n + 2] = s; A[4 * n + 3] = l; F[n] = 1;
      if (!dedans) { B[4 * n] = C[4 * n] = 0; } else { const t = trouve(B, 4 * n, l, i, j, l, i, j), P = Math.min(8, (t ? t.l : l) + 1); trouve(C, 4 * n, P, i >> (P - l), j >> (P - l), l, i, j); if (t) { F[n] = t.fixe ? 1 : Math.min(1, (Q.time - t.born) * 3.5); if (l < 6) this.noter(x, z, 1 << l, t.id, B[4 * n + 1], B[4 * n + 2], B[4 * n + 3]); } }
      n++;
    };
    this.page.fill(0); const po = U.uPageO.value; po.set((Math.floor(c.x / S0) - 32) * S0, (Math.floor(c.z / S0) - 32) * S0, 0, 0); visit(-ROOT / 2, -ROOT / 2, RN - 1); this.nodes = n; this.pageT.needsUpdate = true; this.mesh.geometry.instanceCount = n; for (const [a, k] of [[this.iA, 4], [this.iB, 4], [this.iC, 4], [this.iF, 1]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
}
