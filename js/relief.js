// Sol en tuiles : chaque noeud du relief recoit sa hauteur, sa couleur, sa normale, son ombre et son occlusion,
// calculees une seule fois par le processeur graphique puis gardees en memoire tant qu'on les voit.
import { THREE, U, pick, Pass, rt, WORLD, HALF } from './core.js';
import { HEAD, NOISE } from './glsl.js';

export const S0 = 48, NIV = 9;            // cote du plus petit noeud (m), nombre de niveaux tuiles
const B = 4, B1 = 14;                     // bords des tuiles de surface et de la hauteur de travail

// ---------- hauteur de base ----------
export const BASE = `
uniform highp usampler2D uH4; uniform highp sampler2D uHeight; const float WS=${WORLD.toFixed(1)};
float h4(ivec2 p){ return float(texelFetch(uH4,clamp(p,ivec2(0),ivec2(4095)),0).r)*.04-128.; }
vec4 cw(float t){ return vec4(((-.5*t+1.)*t-.5)*t,((1.5*t-2.5)*t)*t+1.,((-1.5*t+2.)*t+.5)*t,((.5*t-.5)*t)*t); }
float hCub(vec2 xz){ vec2 p=(xz/WS+.5)*4096.-.5; vec2 f=fract(p); ivec2 i=ivec2(floor(p)); vec4 a=cw(f.x),b=cw(f.y); float s=0.; for(int j=0;j<4;j++) s+=dot(vec4(h4(i+ivec2(-1,j-1)),h4(i+ivec2(0,j-1)),h4(i+ivec2(1,j-1)),h4(i+ivec2(2,j-1))),a)*b[j]; return s; }
float hLin(vec2 xz){ vec2 p=(xz/WS+.5)*4096.-.5; vec2 f=fract(p); ivec2 i=ivec2(floor(p)); return mix(mix(h4(i),h4(i+ivec2(1,0)),f.x),mix(h4(i+ivec2(0,1)),h4(i+ivec2(1,1)),f.x),f.y); }
float hT(ivec2 p,int l){ int s=2048>>l; return texelFetch(uHeight,clamp(p,ivec2(0),ivec2(s-1)),l).r; }
float hBil(vec2 xz,int l){ vec2 p=(xz/WS+.5)*float(2048>>l)-.5; vec2 f=fract(p); ivec2 i=ivec2(floor(p)); return mix(mix(hT(i,l),hT(i+ivec2(1,0),l),f.x),mix(hT(i+ivec2(0,1),l),hT(i+ivec2(1,1),l),f.x),f.y); }
float hPas(vec2 xz,float tx){ if(tx<7.) return hCub(xz); float l=clamp(log2(tx/12.),0.,8.); int i=int(l); return mix(hBil(xz,i),hBil(xz,i+1),l-float(i)); }
`;
// ---------- blocs de roche : meme semis pour les tuiles et pour les rochers poses pres de la camera (scatter.js) ----------
export const SEMIS = `
vec4 h42(vec2 p){ vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
float maille(float e){ return e<.5?19.:e<1.5?7.3:2.9; }
// densite : amas sur les pentes, pieds de paroi, berges ; peu sur le sable, rien sur la glace
float semence(vec2 c,float e){ vec2 uv=c/${WORLD.toFixed(1)}+.5; vec4 nm=textureLod(uNrm,uv,0.),mk=textureLod(uMask,uv,0.); vec2 g=nm.rg*2.-1.; float s=length(g)/sqrt(max(1.-dot(g,g),.01)); float n=textureLod(uNoise,c/260.+.13,0.).b*.62+textureLod(uNoise,c/83.,0.).r*.38,am=smoothstep(.545,.69,n+.02*e),d=.018+.022*e+am*(.24+.10*e+.26*smoothstep(.10,.40,s))+.58*smoothstep(.30,.72,nm.a)*(.30+.70*smoothstep(.42,.62,n)),sd=(textureLod(uRiver,uv,0.).r-.5)*80.; d+=.30*smoothstep(-24.,-9.,sd)*smoothstep(0.,-4.,sd)*min(e,1.); return d*mix(1.,.30,smoothstep(.55,.9,mk.b))*smoothstep(.42,.49,mk.b)*smoothstep(1.35,.95,s)*smoothstep(-2.5,-5.5,sd); }
// centre, rayon et presence du bloc de la cellule c
vec4 bloc(vec2 c,float e){ vec4 a=h42(c+e*37.7); float L=maille(e); vec2 o=(c+.5+(a.xy-.5)*.8)*L; return vec4(o,L*mix(.10,.27,a.z*a.z),a.w); }
`;
// polyedre couche : un dessus incline, six flancs ; hauteur en rayons
export const POLY = `
float poly(vec2 d,vec4 r){ float a=r.x*6.2831853,c=cos(a),s=sin(a); d=vec2(d.x*c+d.y*s,(d.y*c-d.x*s)*(.80+.5*r.y)); float z=.86+(r.z-.5)*.7*d.x+(r.w-.5)*.7*d.y; vec2 e=vec2(1.,0.); for(int k=0;k<6;k++){ float f=float(k),t=fract(r.y*7.13+r.z*f*3.71+f*.618),q=fract(r.w*5.7+f*.414+r.x*f); z=min(z,(1.1+2.8*t)*(.78+.26*q-dot(d,e))); e=vec2(e.x*.5-e.y*.8660254,e.x*.8660254+e.y*.5); } return z; }
`;
// ---------- details ajoutes : ravines, bancs rocheux, blocs, buttes de mousse, terre mise a nu, mares, crevasses ----------
const AMP = `
uniform sampler2D uNrm; uniform sampler2D uMask; uniform sampler2D uAux; uniform sampler2D uRiver; uniform sampler2D uNoise; uniform vec4 uPlat[12];
vec4 bt(vec2 p,float l,float tx){ return textureLod(uNoise,p/l,max(0.,log2(tx*512./l))); }
float bl(float l,float tx){ return smoothstep(2.,4.2,l/tx); }
vec3 ravine(vec2 p,vec2 dir){ vec2 ip=floor(p),fp=p-ip; vec3 v=vec3(0.); float wt=0.; for(int j=-1;j<=2;j++)for(int i=-1;i<=2;i++){ vec2 o=vec2(i,j); vec2 q=fp-o-(h22(ip+o)-.5)*.9; float d=dot(q,q); float w=exp(-d*2.2); wt+=w; float m=dot(q,dir)*6.2831853; v+=vec3(cos(m),-sin(m)*6.2831853*dir)*w; } return v/wt; }
vec3 cel(vec2 p){ vec2 ip=floor(p),fp=p-ip; float a=9.,b=9.,id=0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 o=vec2(i,j); vec2 h=h22(ip+o); vec2 q=o+h*.86+.07-fp; float d=dot(q,q); if(d<a){ b=a; a=d; id=fract(h.x*7.31+h.y*3.17); } else if(d<b) b=d; } return vec3(sqrt(a),sqrt(b),id); }
` + SEMIS + POLY + `
uniform float uBloc; float gB,gE; // bloc sous le point (alea et epaisseur) ; mare (positif) ou terre a nu (negatif)
float blocs(vec2 xz,float tx,float s,vec2 gd){ float m=0.; for(int k=0;k<3;k++){ float e=float(k),L=maille(e),w=bl(L*.42,tx); if(w<=.01) break; vec2 c0=floor(xz/L); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 c=c0+vec2(i,j); vec4 b=bloc(c,e); vec2 d=xz-b.xy; if(dot(d,d)>b.z*b.z*2.4||b.w>.98) continue; if(b.w>semence(b.xy,e)) continue; vec4 r=h42(c*1.31+e*11.3+5.7); float z=(poly(d/b.z,r)*mix(.55,.92,r.w)-.10)*b.z+.65*s*dot(gd,d); z*=w; if(z>m){ m=z; gB=floor(r.y*15.)+1.+min(z*.45,.98); } } } return m; }
float relief(vec2 xz,float tx){
  gB=0.; gE=0.; float h=hPas(xz,tx); if(h<-2.) return h; float lm=max(0.,log2(tx/12.)); vec2 uv=xz/WS+.5; vec4 nm=textureLod(uNrm,uv,lm),mk=textureLod(uMask,uv,lm); float sd=(textureLod(uRiver,uv,max(0.,log2(tx/6.))).r-.5)*80.;
  vec2 g=nm.rg*2.-1.; float gl=length(g),s=gl/sqrt(max(1.-gl*gl,.01)); vec2 gd=g/max(gl,.02); float ice=1.-smoothstep(.08,.45,mk.b),sab=smoothstep(.55,.85,mk.b),wat=smoothstep(-7.,.5,sd),sec=(1.-wat)*smoothstep(1.,6.,h); { float pl=max(sab*smoothstep(12.,5.,h),wat)*(1.-ice)*smoothstep(.34,.16,s); if(pl>.01&&tx<14.){ float a=hBil(xz+vec2(11.,4.),1)+hBil(xz+vec2(-4.,11.),1)+hBil(xz-vec2(11.,4.),1)+hBil(xz+vec2(4.,-11.),1); h=mix(h,a*.25,pl*.92); } } float hb=h; for(int i=0;i<12;i++) if(uPlat[i].z>0.) sec*=smoothstep(uPlat[i].z*.55,uPlat[i].z*1.3,distance(xz,uPlat[i].xy));
  float ks=smoothstep(.07,.46,s)*(1.-ice)*sec; if(ks>.01&&tx<30.){ vec2 gr=-gd*s; float a=2.9,l=48.; for(int i=0;i<4;i++){ float w=bl(l*.6,tx); if(w<=0.) break; float n=length(gr); vec2 dir=vec2(-gr.y,gr.x)/max(n,.03)*smoothstep(.05,.26,n); vec3 e=ravine(xz/l+float(i)*7.31,dir); float k=a*ks*w; h+=k*(e.x*.8-.25*e.x*e.x); gr+=k*.8*e.yz/l; a*=.41; l*=.45; } }
  // bancs de basalte dans les versants : replats verts, marches noires, par troncons
  float ba=smoothstep(.17,.38,s)*smoothstep(1.15,.85,s)*(1.-ice)*sec; if(ba>.02&&tx<7.){ vec3 c=cel(xz/4.3); float q=(h+(bt(xz,83.,tx).r-.5)*15.+(bt(xz,23.,tx).r-.5)*3.6+(c.z-.5)*1.7)/10.5,lv=floor(q),fr=q-lv,al=fract(lv*.61803+.13),pr=smoothstep(.44,.58,textureLod(uNoise,xz/230.+lv*.37,0.).r+al*.22-.08),ma=mix(.52,.80,al); h+=(smoothstep(ma,ma+.10,fr)-fr+.12)*10.5*ba*pr*.42*bl(3.4/max(s,.4),tx); }
  float fa=smoothstep(.74,1.25,s)*(1.-ice)*sec; if(fa>.01&&tx<8.){ float n=bt(xz,57.,tx).r-.5; float per=7.2,q=(h+n*6.)/per,fr=fract(q); h=mix(h,(floor(q)+smoothstep(.20,.80,fr))*per-n*6.,fa*.52*bl(per/max(s,.7),tx)); vec3 c1=cel(xz/8.6),c2=cel(xz/3.1+5.7); h+=fa*min(s,2.4)*((c1.z-.5)*2.3*bl(7.,tx)+(c2.z-.5)*.95*bl(3.,tx)-smoothstep(.16,.02,c1.y-c1.x)*1.2*bl(4.,tx)); }
  float doux=(1.-fa)*(1.-ice)*(1.-sab)*sec,la=doux*smoothstep(.18,.5,mk.r); if(la>.02&&tx<12.){ h+=la*((bt(xz,61.,tx).r-.5)*2.4*bl(14.,tx)+(bt(xz,23.,tx*2.).r-.5)*.62*bl(5.,tx)+(bt(xz,7.9,tx*2.).r-.5)*.14*bl(1.8,tx));
    float lv=smoothstep(.55,.67,textureLod(uNoise,xz/4300.+.11,0.).b*.72+textureLod(uNoise,xz/760.+.4,0.).b*.28)*smoothstep(.40,.18,s); if(lv>.01){ vec3 c=cel(xz/11.+bt(xz,61.,tx).rg*1.3),d=cel(xz/3.7+bt(xz,19.,tx).rg*.8); h+=lv*la*((.62-1.30*c.x*c.x)*2.5*bl(9.,tx)-smoothstep(.13,.0,c.y-c.x)*1.4*bl(4.,tx)+(.50-1.25*d.x*d.x)*.62*bl(3.,tx)-smoothstep(.15,.0,d.y-d.x)*.30*bl(2.2,tx)); } // lave moussue : coussins ronds, crevasses en V
    float tu=la*(1.-lv)*smoothstep(.20,.08,s)*smoothstep(.47,.57,bt(xz,210.,tx).r); if(tu>.02&&tx<1.4){ vec3 c=cel(xz/2.1); h+=tu*(.46-1.2*c.x*c.x)*.46*bl(1.9,tx); } } // buttes gazonnees
  // terre mise a nu : un pas de cinquante centimetres, un bord net
  float te=doux*smoothstep(.46,.26,s)*smoothstep(560.,380.,h); if(te>.02&&tx<3.5){ float n=bt(xz,157.,tx).b*.52+bt(xz,37.,tx).r*.34+bt(xz,9.,tx).r*.14,k=smoothstep(.618,.626+.004*tx,n)*te; gE=-k; h-=k*.62*bl(2.6,tx); }
  // mares dans les replats
  if(doux>.4&&s<.13&&tx<4.){ vec2 q=floor(xz/58.-.5); for(int j=0;j<2;j++)for(int i=0;i<2;i++){ vec2 c=q+vec2(i,j); vec4 r=h42(c+91.7); if(r.w>.42) continue; vec2 o=(c+.5+(r.xy-.5)*.55)*58.; float R=4.5+10.*r.z,e=length(xz-o)+(bt(xz,29.,tx).r-.5)*17.; if(e>R+7.) continue; vec4 nc=textureLod(uNrm,o/WS+.5,0.),mc=textureLod(uMask,o/WS+.5,0.); if(length(nc.rg*2.-1.)>.085||abs(mc.b-.5)>.05||mc.r<.3) continue; float ni=hBil(o,0)-.10,k=smoothstep(R,R-.8,e); h=mix(h,max(h,ni+.10+.05*max(e-R,0.)),smoothstep(R+7.,R+1.,e)); h=mix(h,ni,k); gE=mix(gE,1.,k); } }
  float ok=(1.-fa)*(1.-ice)*sec; if(uBloc>.5&&ok>.3&&tx<4.) h+=blocs(xz,tx,s,gd)*ok;
  if(sab>.02) h+=sab*sec*smoothstep(3.,11.,h)*(1.-ice)*((bt(xz,83.,tx).r-.5)*1.5*bl(15.,tx)+(bt(xz,13.,tx).r-.5)*.24*bl(3.,tx));
  if(ice>.02&&tx<16.){ float z=smoothstep(.05,.16,s)*smoothstep(.75,.4,s)*smoothstep(.44,.60,bt(xz,900.,tx).b); vec3 e=ravine(xz/27.,gd*1.05),f=ravine(xz/12.5+3.,gd*.9+vec2(-gd.y,gd.x)*.35); h+=ice*((bt(xz,140.,tx).r-.5)*3.5+(bt(xz,19.,tx).r-.5)*.7*bl(4.,tx)-z*(smoothstep(.50,.96,e.x)*5.5*bl(7.,tx)+smoothstep(.62,.98,f.x)*2.2*bl(3.5,tx))); }
  return mix(h,hb-.55*smoothstep(1.2,4.,hb),wat*smoothstep(.6,2.6,h)*(1.-smoothstep(.5,1.1,s))); }
`;
// Matieres posees a plat : tuile de 16 m dont le decalage change par plages. Une seule lecture presque partout, sans repetition visible,
// et le meme placement dans les tuiles et dans le rendu : le detail fin tombe exactement sur la couleur de fond.
export const PER = 16;
export const PLAGE = `
vec2 oP,oS; float kS; // decalage principal, voisin, poids du voisin
void plage(vec2 xz){ float k=textureLod(uNoise,xz/143.,1.).r*9.+textureLod(uNoise,xz/611.,0.).g*7.,i=floor(k),f=smoothstep(.45,.55,k-i); vec2 a=fract(vec2(i*.7548777,i*.5698403)+.5),b=fract(vec2((i+1.)*.7548777,(i+1.)*.5698403)+.5); if(f<.5){ oP=a; oS=b; kS=f; } else { oP=b; oS=a; kS=1.-f; } }
// une dalle dressee est projetee par le cote qu'elle montre
vec2 pan(vec3 p,vec3 n){ vec3 a=abs(n); return a.y>.60?p.xz:a.x>a.z?vec2(p.z,-p.y):vec2(p.x,-p.y); }
`;
const TUILE = `uniform vec4 uTile; uniform vec2 uOff; `; // x0, z0, pas en metres, cote de la hauteur de travail

const FS_HAUT = HEAD + NOISE + BASE + AMP + TUILE + `out vec4 o;
void main(){ vec2 xz=uTile.xy+(gl_FragCoord.xy+uOff)*uTile.z; float h=relief(xz,uTile.z); float r=floor(h/8.)*8.; o=vec4(r,h-r,gB,gE); }`; // deux parts : la demi precision ne perd rien ; puis bloc, mare ou terre nue

const FS_SURF = HEAD + NOISE + BASE + AMP + PLAGE + TUILE + `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
uniform highp sampler2D uP1; uniform sampler2DArray uTexA; uniform vec3 uSunDir; uniform sampler2D uSunH; uniform vec4 uCone[7];
float H(ivec2 p){ vec2 v=texelFetch(uP1,p,0).rg; return v.x+v.y; }
vec4 ma(int id,vec2 u,float lod){ float f=float(id); vec4 a=textureLod(uTexA,vec3(u/PER+oP,f),lod); a.rgb*=a.rgb; if(kS>.003){ vec4 b=textureLod(uTexA,vec3(u/PER+oS,f),lod); b.rgb*=b.rgb; a=mix(a,b,kS); } return a; }
float stries(vec2 xz,float tx){ float a=0.; for(int s=0;s<2;s++){ vec2 p=xz; float k=s==0?1.:-1.; for(int i=0;i<8;i++){ vec2 g=textureLod(uNrm,p/WS+.5,0.).rg*2.-1.; g/=max(length(g),.03); p+=g*k*max(4.5,tx); a+=bt(p,43.,tx).r+bt(p,17.,tx).r*.6; } } return a/25.6; }
void main(){
  float tx=uTile.z; int n1=int(uTile.w); ivec2 c=ivec2(gl_FragCoord.xy)+${B1 - B}; vec2 xz=uTile.xy+(gl_FragCoord.xy-${B}.)*tx; vec2 uv=xz/WS+.5; float lm=max(0.,log2(tx/12.));
  vec4 pi=texelFetch(uP1,c,0); float h=pi.x+pi.y; vec3 N=normalize(vec3(H(c-ivec2(1,0))-H(c+ivec2(1,0)),2.*tx,H(c-ivec2(0,1))-H(c+ivec2(0,1)))); float sl=length(N.xz)/max(N.y,.05);
  float bid=max(floor(pi.b)-1.,0.)/15.,bep=fract(pi.b)*step(.5,pi.b)/.45,mare=max(pi.a,0.),terre=max(-pi.a,0.);
  // ciel visible autour du point
  float oc=0.; for(int d=0;d<8;d++){ float a=(float(d)+.35)*.7853982; vec2 e=vec2(cos(a),sin(a)); float m=0.; for(int k=0;k<4;k++){ float r=k==0?1.5:k==1?3.4:k==2?6.8:12.; m=max(m,(H(c+ivec2(round(e*r)))-h)/(r*tx)); } oc+=m/sqrt(1.+m*m); } float ao=1.-oc*.125*mix(1.,.8,smoothstep(8.,40.,tx));
  vec4 nm=textureLod(uNrm,uv,lm),mk=textureLod(uMask,uv,lm),ax=textureLod(uAux,uv,lm); vec4 nz=textureLod(uNoise,xz/310.,max(0.,log2(tx*1.65))),nz2=textureLod(uNoise,xz/2900.+.37,0.),nz3=bt(xz,43.,tx),nz4=bt(xz,6.7,tx); vec2 g0=nm.rg*2.-1.; float s0=length(g0)/sqrt(max(1.-dot(g0,g0),.01)); ao*=nm.b; float sd=(textureLod(uRiver,uv,max(0.,log2(tx/6.))).r-.5)*80.;
  // soleil : marche dans la tuile, puis dans la carte
  float hz=max(length(uSunDir.xz),1e-3),tn=uSunDir.y/hz; vec2 sd2=uSunDir.xz/hz; float vis=1.,bi=.10*tx+.12*smoothstep(.22,.55,mk.r)*smoothstep(1.1,.6,s0); { // l'herbe laisse filtrer la lumiere rasante
    float t=tx*1.6; for(int i=0;i<26;i++){ vec2 p=sd2*t; ivec2 q=c+ivec2(round(p/tx)); float y=(q.x>=0&&q.y>=0&&q.x<n1&&q.y<n1)?H(q):hPas(xz+p,tx); vis=min(vis,(h+bi+tn*t-y)/(t*.045+tx*.35)); if(vis<-1.||t>1100.) break; t*=1.33; } vis=smoothstep(-1.,1.,vis); float s=textureLod(uSunH,uv,0.).r; vis*=smoothstep(-14.,10.,h+6.-s); }
  float creux=sat((ax.r-.30)*1.9)*smoothstep(.05,.2,s0); // fond des ravines
  float ice=1.-smoothstep(.06,.47,mk.b+(nz.r-.5)*.10*step(.02,mk.b)); float sand=smoothstep(.53,.86,mk.b+(nz.r-.5)*.24+(nz2.b-.5)*.12+(nz3.r-.5)*.10);
  float rock=smoothstep(.80,1.18,sl*.62+s0*.45+(nz.r-.5)*.45+(nz3.r-.5)*.30);
  float lig=stries(xz,tx); float sc=smoothstep(.22,.62,nm.a*.85+(ax.g-.5)*.55+(lig-.5)*2.6*smoothstep(.2,.45,s0))*smoothstep(.16,.36,s0);
  // les matieres, au meme endroit que dans le rendu
  plage(xz); float lod=max(0.,log2(tx*TEX/PER)); vec4 ag=ma(3,xz,lod),am=ma(2,xz,lod),as_=ma(4,xz,lod); vec2 up=pan(vec3(xz.x,h,xz.y),N); vec4 ar=ma(1,up,lod),ad=ma(7,up,lod);
  // vegetation : mousse, herbe ; les coulees de pierres la dechirent dans le sens de la pente, les flancs trop raides la perdent
  float hm=bt(xz,37.,tx).b,am0=smoothstep(.50,.68,textureLod(uNoise,xz/260.+.13,0.).b*.62+textureLod(uNoise,xz/83.,0.).r*.38); float vg=sat(mk.r*1.12+(hm-.565)*1.1+(nz.g-.565)*.75+creux*.22+(nz4.r-.5)*.35-am0*.10); vg=smoothstep(.26,.58,vg)*(1.-sc*.92)*(1.-terre)*(1.-.80*smoothstep(.78,1.22,sl+(nz4.r-.5)*.6)); float ms=smoothstep(.26,.56,mk.g+(nz.b-.565)*.8+(hm-.565)*.7+creux*.2+am0*.25+.38*smoothstep(.26,.55,s0)+sc*.3);
  float wet=smoothstep(-30.,-3.,sd); vec3 cg=ag.rgb*mix(vec3(.54,.80,.62),vec3(.92,.93,.77),smoothstep(.38,.62,nz2.r+(nz.b-.565)*.25-creux*.2-wet*.12)); cg=mix(cg,cg*vec3(1.12,.90,.66),smoothstep(.54,.68,nz2.b+(nz3.g-.565)*.2)*.5*(1.-wet));
  vec3 cm=am.rgb*mix(vec3(.72,.90,1.06),vec3(1.26,1.28,1.28),smoothstep(.40,.66,nz2.g*.5+nz.g*.5+creux*.2)); float lv=smoothstep(.55,.67,textureLod(uNoise,xz/4300.+.11,0.).b*.72+textureLod(uNoise,xz/760.+.4,0.).b*.28)*smoothstep(.40,.18,s0); cm=mix(cm,vec3(dot(cm,vec3(.35,.55,.1)))*vec3(1.10,1.10,.80),lv*.50);
  float k=smoothstep(-.12,.12,ms-.5+(am.a-ag.a)*.55); vec3 cv=mix(cg,cm,k); cv*=mix(.80,1.14,smoothstep(.40,.72,hm))*mix(1.,.84,creux*.6);
  // lupins au pied des versants
  float lu=smoothstep(.60,.70,textureLod(uNoise,xz/1700.+.71,0.).g+(nz3.r-.5)*.25)*smoothstep(170.,70.,h)*smoothstep(.34,.16,s0)*smoothstep(3.,9.,h)*(1.-smoothstep(-9.,-2.,sd)); lu*=smoothstep(.46,.60,nz4.g+(nz3.b-.565)*.6)*(1.-terre); cv=mix(cv,vec3(.115,.078,.245)*(.65+.8*nz4.r),lu*.70);
  // sols nus : pierraille sombre, terre brune, scories rouges, rhyolite sur les massifs
  vec3 cr=ar.rgb*mix(vec3(.94,.99,1.08),vec3(1.40,1.40,1.42),smoothstep(.36,.66,lig+(nz3.r-.5)*.3)); cr*=mix(vec3(1.),vec3(1.02,.88,.72),terre*.85); float rh=smoothstep(.63,.72,textureLod(uNoise,xz/6100.+vec2(.63,.19),0.).b)*smoothstep(190.,330.,h); cr=mix(cr,cr*mix(vec3(3.3,2.65,1.75),vec3(2.8,2.65,2.35),smoothstep(.4,.6,nz.r+(lig-.5))),rh*.78);
  float co=0.; for(int i=0;i<7;i++){ vec2 q=xz-uCone[i].xy; float r=length(q)/uCone[i].z+(nz3.r-.5)*.16; co=max(co,smoothstep(1.12,.72,r)); } cr=mix(cr,mix(vec3(.030,.022,.020),vec3(.155,.046,.026),smoothstep(.35,.62,nz3.r*.6+nz.g*.4))*(.6+1.1*ar.a),co*.88); vg*=1.-co*.80;
  float kv=smoothstep(-.10,.10,vg-.5+(mix(ag.a,am.a,k)-ar.a)*.40); vec3 al=mix(cr,cv,kv); float wR=0.,wM=kv*k,wG=kv*(1.-k),wS=0.,wD=0.;
  // sable noir, limon, graviers humides
  float hum=smoothstep(-19.,-1.,sd+(nz3.b-.565)*14.); float silt=smoothstep(.40,.72,nz2.g*.6+nz.r*.4+(nz3.r-.5)*.5); vec3 cs=as_.rgb*mix(1.12,1.52,smoothstep(.36,.64,nz.r*.6+nz3.r*.4)); cs=mix(cs,cs*vec3(1.62,1.54,1.42)+.008,silt*(1.-hum)*.62); cs=mix(cs,ar.rgb*1.15,smoothstep(.56,.70,nz3.g+(nz.b-.565)*.6)*.6*(1.-hum)); cs*=mix(1.,.66,hum)*vec3(.94,.97,1.01); float ks=smoothstep(-.12,.12,sand-.5+(as_.a-.5)*.25); al=mix(al,cs,ks); wM*=1.-ks; wG*=1.-ks; wS=ks; float mo=hum*ks; mo=max(mo,creux*.35*(1.-kv));
  { // vieux bancs de gravier : la mousse les reprend par plaques, et borde d'un vert vif les bras calmes
    float pl=textureLod(uNoise,xz/830.+.41,0.).b*.34+nz.b*.24+nz3.b*.24+nz4.b*.18,vb=smoothstep(-5.,-17.,sd+(nz3.r-.5)*16.)*smoothstep(10.,55.,h)*ks; float mb=smoothstep(.580,.640,pl)*vb; float li=smoothstep(-1.2,-3.4,sd)*smoothstep(-13.,-6.,sd+(nz4.r-.5)*7.)*smoothstep(.575,.640,textureLod(uNoise,xz/410.+.77,0.).b*.36+nz.g*.20+nz3.g*.24+nz4.g*.20)*smoothstep(4.,20.,h)*ks;
    float kp=smoothstep(-.20,.24,max(mb,li)-.5+(am.a-as_.a)*.55+(nz4.r-.5)*1.3+(bt(xz,2.3,tx).r-.5)*.8); if(kp>.003){ al=mix(al,mix(cm*.70,cm*vec3(.76,.84,.56),li),kp); wM=mix(wM,1.,kp); wS*=1.-kp; mo*=1.-kp*.85; } }
  { float be=smoothstep(-8.5,-3.,sd+(nz3.r-.5)*9.+(nz4.r-.5)*3.5)*(1.-ks)*smoothstep(.95,.5,s0)*(1.-ice); if(be>.003){ float kg=smoothstep(-.12,.12,nz3.g-.52+(ar.a-as_.a)*.5); al=mix(al,mix(as_.rgb,ar.rgb*1.3,kg)*.86,be); wM*=1.-be; wG*=1.-be; wS=mix(wS,1.-kg,be); } } // berges de galets
  // blocs : dalles de lave coiffees de mousse la ou le climat le permet
  float kb=smoothstep(.03,.05+.30*tx,bep); if(kb>.003){ float cp=smoothstep(.70,.88,N.y+(nz4.r-.5)*.50+(ad.a-.5)*.22)*smoothstep(.34,.52,mk.r*.80+(bid-.5)*.55+(nz.b-.565)*.5)*(1.-sand); vec3 cd=ad.rgb*mix(.80,1.62,fract(bid*3.7+.2))*mix(vec3(1.),vec3(1.12,1.,.84),step(.62,bid)); cd=mix(cd,cd*vec3(2.4,2.1,1.7),rh*.6); cd*=mix(1.,.55,hum); al=mix(al,mix(cd,cm*.96,cp),kb); wM*=1.-kb; wG*=1.-kb; wS*=1.-kb; wD=kb*(1.-cp); wM+=kb*cp; rock*=1.-kb; mo=mix(mo,hum*.6,kb); }
  // paroi : coulees superposees, banc rouge entre deux coulees, corniches moussues
  if(rock>.004){ float yo=h+(nz.r-.5)*16.+(nz3.r-.5)*4.; vec4 b1=textureLod(uNoise,vec2(yo/210.,xz.x/9000.+.21),0.),b2=textureLod(uNoise,vec2(yo/61.,xz.y/9000.+.67),0.); vec3 cb=vec3(.054,.0515,.049)*mix(.62,1.50,smoothstep(.36,.66,b2.r)); cb=mix(cb,vec3(.092,.054,.038),smoothstep(.72,.80,b1.b)*.55); cb=mix(cb,cb*vec3(3.1,2.55,1.75),rh*.60); cb*=mix(1.12,.72,creux); cb*=mix(.80,1.22,smoothstep(.35,.65,lig)); float gu=smoothstep(.60,.74,nz3.b+(nz.g-.565)*.5)*smoothstep(130.,30.,h)*smoothstep(14000.,6000.,abs(xz.y-1000.)-3000.)*.30; cb=mix(cb,vec3(.30,.29,.26),gu); float cor=smoothstep(.92,.64,sl)*smoothstep(.26,.50,mk.r+(nz3.g-.565))*(1.-rh); al=mix(al,cm*.92,rock*cor*(1.-kv)); wM+=rock*cor*(1.-kv); float kr=rock*(1.-cor); al=mix(al,cb,kr); wM*=1.-kr; wG*=1.-kr; wS*=1.-kr; wD*=1.-kr; wR=kr; mo=mix(mo,smoothstep(.45,.8,creux)*.7,kr); }
  // neige des couloirs, glacier : crevasses bleues, cendre, moraines
  float neige=smoothstep(.30,.62,creux+(nz3.r-.5)*.5)*smoothstep(430.,640.,h+120.*(nz.r-.5))*smoothstep(1.3,.8,sl)*.96; ice=max(ice*(1.-rock*.45),neige); float ki=smoothstep(-.16,.16,ice-.5+(nz4.r-.5)*.3);
  if(ki>.003){ vec4 a5=textureLod(uTexA,vec3(xz/26.,5.),max(0.,log2(tx*TEX/26.))); a5.rgb*=a5.rgb; vec3 ci=mix(vec3(.72,.775,.83),a5.rgb,.5); vec3 e=ravine(xz/27.,normalize(g0+1e-4)*1.05); float z=smoothstep(.05,.16,s0)*smoothstep(.75,.4,s0)*smoothstep(.44,.60,bt(xz,900.,tx).b); float cr2=max(z*smoothstep(.45,.95,e.x)*bl(7.,tx),sat((ao<.75?(.75-ao)*2.2:0.))); ci=mix(ci,vec3(.13,.40,.60),cr2*.80*(1.-neige)); float ce=smoothstep(480.,170.,h+(nz.r-.5)*190.)*.72+smoothstep(.60,.72,textureLod(uNoise,vec2(dot(xz,vec2(.8,.6))/2300.,h/410.),0.).b)*.35; ci=mix(ci,vec3(.115,.110,.105)*(.6+.9*nz3.r),sat(ce*(.35+.9*smoothstep(.42,.62,lig+(nz3.g-.565)*.5)))*(1.-neige)); al=mix(al,ci,ki); wM*=1.-ki; wG*=1.-ki; wS*=1.-ki; wR*=1.-ki; wD*=1.-ki; }
  // laisse de mer
  float lim=smoothstep(3.4,.5,h+(nz.r-.5)*1.6)*step(-3.,h); al*=mix(1.,.55,lim*(1.-ki)); mo=max(mo,lim*.9);
  { // couleurs relevees sur des photos : la mousse tire sur l'olive et le gris, jamais sur le citron, et rien n'est uni plus de quelques metres
    vec4 n5=bt(xz,17.,tx),n6=bt(xz,3.1,tx); float vt=sat(wM+wG),l=dot(al,vec3(.30,.59,.11)); al=mix(al,l*mix(vec3(1.22,1.03,.60),vec3(.93,1.06,.74),smoothstep(.40,.64,n5.g)),vt*.46); float p=(n5.r-.5)*.9+(nz4.b-.565)*.8+(n6.r-.5)*.6; al*=clamp(1.+p*vt*1.15,.45,1.7);
    float mi=(1.-vt)*(1.-ki); al*=clamp(1.+((nz4.g-.565)*.75+(n6.g-.565)*.70+(n5.b-.565)*.55)*mi,.5,1.7); al=mix(al,al*vec3(1.10,1.,.88),smoothstep(.45,.70,n5.r)*mi*.7); }
  al*=mix(.80,1.,smoothstep(.55,.95,ao)); // les creux fins gardent plus d'humus et de poussiere
  // mares : eau noire de tourbe ; l'humidite pleine est reservee a l'eau dormante
  mo=min(mo,.86); mare*=1.-kb; al=mix(al,vec3(.011,.011,.008),mare); mo=max(mo,mare); wM*=1.-mare; wG*=1.-mare; wS*=1.-mare; wD*=1.-mare; wR*=1.-mare;
  o0=vec4(sqrt(clamp(al,0.,1.)),ao); o1=vec4(sign(N.xz)*sqrt(abs(N.xz))*.5+.5,vis,mix(mo*.5,1.,ki)); // racine : seize fois plus fin pres du plat, ou l'eau trahit le moindre palier
  o2=vec4(wR,wM,wG,.5+.5*wS-.5*wD); }`; // quatrieme : sable au-dessus de la moitie, dalle au-dessous

const FS_MIP = HEAD + `in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; uniform sampler2D uA; uniform sampler2D uB; uniform sampler2D uC; void main(){ o0=textureLod(uA,vUv,0.); o1=textureLod(uB,vUv,0.); o2=textureLod(uC,vUv,0.); }`;
// Carte d'ensemble : l'ile entiere eclairee, pour les reflets, la lumiere renvoyee par le sol et le radar.
const FS_GLOB = HEAD + `in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2DArray uT0; uniform sampler2DArray uT1; void main(){ vec2 p=vUv*8.; vec2 t=min(floor(p),7.); vec3 u=vec3(((p-t)*TR+${B}.)/(TR+${2 * B}.),1.+t.y*8.+t.x); o0=textureLod(uT0,u,0.); o1=textureLod(uT1,u,0.); }`;

const cle = (l, i, j) => (l * 1024 + j) * 1024 + i;

export class Tuiles {
  constructor(r, q) {
    this.r = r; this.q = q; const R = this.R = q.tuile, G = this.G = q.grid, n = this.n = Math.min(globalThis.__couches || q.tuiles, r.isGpu ? r.limites.maxTextureArrayLayers : r.getContext().getParameter(35071)), T = R + 2 * B, P = R + 2 * B1;
    const arr = (w, k, o) => new THREE.WebGLArrayRenderTarget(w, w, n, { count: k, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace, ...o });
    this.hT = arr(G + 1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.LinearFilter, generateMipmaps: false });
    this.sT = arr(T, 3, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }); for (const t of [this.hT.texture, ...this.sT.textures]) t.wrapR = THREE.ClampToEdgeWrapping; for (const t of this.sT.textures) t.anisotropy = q.aniso;
    this.p1 = rt(P, P, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.m = [0, 1, 2, 3].map(k => rt(T >> k, T >> k, { type: THREE.UnsignedByteType, count: 3 })); this.mips = 0; while (this.mips < 3 && (T >> this.mips) % 2 === 0) this.mips++;
    this.uTile = { value: new THREE.Vector4() }; this.uOff = { value: new THREE.Vector2() }; this.uBloc = { value: 0 }; const com = () => ({ uPlat: { value: PLATS }, uTile: this.uTile, uOff: this.uOff, uBloc: this.uBloc, ...pick('uH4', 'uHeight', 'uNrm', 'uMask', 'uAux', 'uRiver', 'uNoise') });
    this.pH = new Pass(FS_HAUT, com()); this.pS = new Pass(FS_SURF, { ...com(), uP1: { value: this.p1.texture }, uCone: { value: CONES }, uSunDir: U.uSunSol, ...pick('uTexA', 'uSunH') }, { TEX: q.tex.toFixed(1), PER: PER.toFixed(1) }); this.pM = new Pass(FS_MIP, { uA: { value: null }, uB: { value: null }, uC: { value: null } });
    this.glob = rt(1024, 1024, { type: THREE.UnsignedByteType, count: 2, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.pG = new Pass(FS_GLOB, { uT0: { value: this.sT.textures[0] }, uT1: { value: this.sT.textures[1] } }, { TR: R.toFixed(1) });
    this.map = new Map(); this.slot = Array.from({ length: n }, () => null); this.free = []; for (let i = n - 1; i > 0; i--) this.free.push(i); this.want = []; this.tick = 0; this.time = 0;
    for (const t of this.sT.textures) t.userData.niveaux = this.mips + 1;
    if (r.isGpu) { r.initRenderTarget(this.sT); for (const t of this.sT.textures) t.generateMipmaps = false; } else { const gl = r.getContext(); r.initRenderTarget(this.sT); for (const t of this.sT.textures) { r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(gl.TEXTURE_2D_ARRAY, r.properties.get(t).__webglTexture); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, this.mips); t.generateMipmaps = false; } }
    U.uT0.value = this.sT.textures[0]; U.uT1.value = this.sT.textures[1]; U.uT2.value = this.sT.textures[2]; U.uHT.value = this.hT.texture; U.uGlob.value = this.glob.textures[0]; U.uGlobN.value = this.glob.textures[1];
  }
  // tuiles de fond : toujours presentes, elles servent de repli
  racines() { for (const l of [6, 7, 8]) { const w = 512 >> l; for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) this.make(l, i, j, true); } }
  vider() { this.map.clear(); this.free.length = 0; for (let i = this.n - 1; i > 0; i--) { this.free.push(i); this.slot[i] = null; } this.want.length = 0; this.racines(); this.pG.render(this.r, this.glob); }
  get(l, i, j) { const t = this.map.get(cle(l, i, j)); if (t) t.used = this.tick; return t; }
  ask(l, i, j, pr) { const k = cle(l, i, j); if (!this.map.has(k)) this.want.push([pr, l, i, j, k]); }
  place() { if (this.free.length) return this.free.pop(); let b = null; for (const s of this.slot) if (s && !s.fixe && s.used < this.tick - 2 && (!b || s.used < b.used)) b = s; if (!b) return 0; this.map.delete(b.key); this.slot[b.id] = null; return b.id; }
  make(l, i, j, fixe) {
    const id = this.place(); if (!id) return false; const s = S0 * (1 << l), x = i * s - HALF, z = j * s - HALF, r = this.r, R = this.R, u = this.uTile.value, T = R + 2 * B;
    u.set(x, z, s / this.G, 0); this.uOff.value.set(-0.5, -0.5); this.uBloc.value = 0; this.pH.render(r, this.hT, id);
    const P = R + 2 * B1; u.set(x, z, s / R, P); this.uOff.value.set(-B1, -B1); this.uBloc.value = 1; this.pH.render(r, this.p1);
    this.pS.render(r, this.m[0]); this.poser(0, id); const m = this.pM.u; for (let k = 1; k <= this.mips; k++) { const a = this.m[k - 1].textures; m.uA.value = a[0]; m.uB.value = a[1]; m.uC.value = a[2]; this.pM.render(r, this.m[k]); this.poser(k, id); }
    const t = { id, key: cle(l, i, j), used: this.tick, born: this.time, fixe: !!fixe }; this.map.set(t.key, t); this.slot[id] = t; return t;
  }
  // recopie des trois images de la tuile dans la couche id, niveau k ; la cible lue est encore liee
  poser(k, id) {
    const r = this.r, w = this.m[k].width; if (r.isGpu) { for (let i = 0; i < 3; i++) r.copier(this.m[k].textures[i], this.sT.textures[i], k, id); return; } const gl = r.getContext();
    for (let i = 0; i < 3; i++) { gl.readBuffer(gl.COLOR_ATTACHMENT0 + i); r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(gl.TEXTURE_2D_ARRAY, r.properties.get(this.sT.textures[i]).__webglTexture); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, k, 0, 0, id, 0, 0, w, w); }
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
  }
  work(budget) { // les plus grossieres d'abord, puis les plus proches
    const w = this.want; if (!w.length) return 0; w.sort((a, b) => a[0] - b[0]); let n = 0; for (const [, l, i, j, k] of w) { if (n >= budget) break; if (this.map.has(k)) continue; if (!this.make(l, i, j)) break; n++; } w.length = 0; return n;
  }
}
// cones volcaniques : x, z, rayon
export const PLATS = Array.from({ length: 12 }, () => new THREE.Vector4()); // terrains aplanis sous les batiments : x, z, rayon
export const CONES = [[-2750, 4750, 330], [-2250, 4250, 240], [-1720, 3800, 400], [-1180, 3280, 260], [-800, 2930, 200], [-3250, 5150, 210], [6550, 50, 360]].map(c => new THREE.Vector4(c[0], c[1], c[2], 0));
