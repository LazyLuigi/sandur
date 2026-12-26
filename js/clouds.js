// Nuages volumiques : bruits 3D, carte meteo, carte d'ombre, marche de rayons, accumulation temporelle.
// L'allure (tours en chou-fleur, mer de nuages, lumiere peche) s'inspire de Cloud Surfing (Lumaris, github.com/Aureliengmz/cloud-surfing, licence MIT) ; le code est ecrit a neuf.
import { THREE, U, pick, Pass, rt, clamp } from './core.js';
import { HEAD, NOISE, SKY, FOG, CLOUD, SILL, SHADOW, DEPTH } from './glsl.js';

const N3 = `
vec3 h33(vec3 p,float P){ p=mod(p,P); p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float worley(vec3 p,float P){ vec3 i=floor(p),f=fract(p); float d=1.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 g=vec3(x,y,z); vec3 r=g+h33(i+g,P)-f; d=min(d,dot(r,r)); } return 1.-sqrt(d); }
float gr(vec3 i,vec3 f,vec3 o,float P){ vec3 h=h33(i+o,P)*2.-1.; return dot(h,f-o); }
float perlin(vec3 p,float P){ vec3 i=floor(p),f=fract(p); vec3 u=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(mix(gr(i,f,vec3(0,0,0),P),gr(i,f,vec3(1,0,0),P),u.x),mix(gr(i,f,vec3(0,1,0),P),gr(i,f,vec3(1,1,0),P),u.x),u.y),mix(mix(gr(i,f,vec3(0,0,1),P),gr(i,f,vec3(1,0,1),P),u.x),mix(gr(i,f,vec3(0,1,1),P),gr(i,f,vec3(1,1,1),P),u.x),u.y),u.z); }
`;
const FS_SHAPE = HEAD + N3 + `
in vec2 vUv; out vec4 o; uniform float uZ;
void main(){ vec3 p=vec3(vUv,uZ); float a=1.,t=0.,n=0.,f=4.; for(int i=0;i<5;i++){ t+=a*perlin(p*f,f); n+=a; a*=.55; f*=2.; } float pf=clamp(t/n*1.35+.5,0.,1.);
  float w=worley(p*4.,4.)*.625+worley(p*8.,8.)*.25+worley(p*16.,16.)*.125; float w2=worley(p*8.,8.)*.625+worley(p*16.,16.)*.25+worley(p*32.,32.)*.125;
  float pw=clamp((pf-(1.-w))/(w)*1.,0.,1.); pw=mix(pf,w,.52)*1.02; float s=pw-(1.-w2)*.26; o=vec4(clamp(s*1.36-.05,0.,1.)); }`;
// Champ de bulles : trois tailles de spheres au rayon, a la presence et a la place tires au sort, dans un espace deforme. C'est le relief en chou-fleur.
const FS_DETAIL = HEAD + N3 + `
in vec2 vUv; out vec4 o; uniform float uZ;
float bul(vec3 x,float P,float g){ vec3 i=floor(x),f=x-i; float m=0.; for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)for(int c=-1;c<=1;c++){ vec3 q=vec3(a,b,c); vec3 cel=mod(i+q,P),u=h33(cel+g,997.),v=h33(cel+g+57.,991.); vec3 e=q+u-f; float r=mix(.46,1.12,v.x*v.x); m=max(m,step(.16,v.y)*mix(.60,1.,v.z)*max(1.-dot(e,e)/(r*r),0.)); } return m; }
void main(){ vec3 p=vec3(vUv,uZ); vec3 w=vec3(perlin(p*4.,4.),perlin(p*4.+11.3,4.),perlin(p*4.+27.7,4.)),z=vec3(perlin(p*9.,9.),perlin(p*9.+5.1,9.),perlin(p*9.+19.7,9.)); vec3 q=p+w*.060+z*.022; float a=bul(q*4.,4.,3.),b=bul(q*9.+w*.5,9.,211.),c=bul(q*20.+z*.6,20.,433.); float s=(a+b*.56+c*.32)/1.88; o=vec4(sat(s*1.18-.02)); }`;
// Carte meteo : R nappe, G tours, B cellules, A hauteur des tours. Une avenue de tours est posee pour l'arrivee (uAv : centre, axe).
const FS_WEATHER = HEAD + N3 + `
in vec2 vUv; out vec4 o; uniform vec4 uAv; uniform vec4 uTr[16];
float f2(vec2 u,float f,float s){ float a=1.,t=0.,n=0.; for(int i=0;i<6;i++){ t+=a*perlin(vec3(u*f,s),f); n+=a; a*=.52; f*=2.; } return t/n; }
vec3 wor(vec2 x,float P,float g){ vec2 i=floor(x),f=x-i; float a=9.,b=9.,id=0.; for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){ vec2 q=vec2(k,j); vec3 h=h33(vec3(mod(i+q,P),g),991.); vec2 e=q+h.xy-f; float d=dot(e,e); if(d<a){ b=a; a=d; id=h.z; } else if(d<b) b=d; } return vec3(sqrt(a),id,sqrt(b)); }
void main(){ vec2 u=vUv; vec2 q=u+.014*vec2(f2(u,9.,.3),f2(u,9.,2.3))+.004*vec2(f2(u,31.,1.3),f2(u,31.,4.3));
  float a=f2(q,7.,.5)*1.5+.5,l=f2(q,3.,3.5)*1.6+.5; float R=clamp(mix(a,l,.42),0.,1.);
  vec3 c1=wor(q*38.,38.,5.),c2=wor(q*83.,83.,9.); float B=clamp((1.-c1.x*.95)*.62+(1.-c2.x)*.30+f2(u,24.,6.5)*.5,0.,1.); B*=smoothstep(.0,.20,c1.z-c1.x)*.45+.55;
  float reg=smoothstep(-.10,.28,f2(u,3.,8.5)); vec3 t1=wor(q*10.,10.,17.),t2=wor(q*23.,23.,29.); float r1=mix(.30,.62,t1.y),r2=mix(.26,.50,t2.y); float G=max(1.-t1.x*t1.x/(r1*r1),0.)*step(.34,t1.y)*mix(.45,1.,reg)*mix(.70,1.,t1.y); G=max(G,max(1.-t2.x*t2.x/(r2*r2),0.)*step(.55,t2.y)*mix(.18,.52,reg)); float A=clamp(f2(u,17.,11.5)*1.3+.5,0.,1.);
  // avenue : coordonnees locales en km, x a droite, y vers l'avant
  vec2 d=(u-uAv.xy); d-=floor(d+.5); d*=52.; vec2 e=vec2(dot(d,vec2(-uAv.w,uAv.z)),dot(d,uAv.zw)); vec2 en=e+.55*vec2(f2(u,26.,13.5),f2(u,26.,15.5))+.22*vec2(f2(u,71.,17.5),f2(u,71.,19.5)); float z=1.-smoothstep(9.5,13.,length(e-vec2(0.,4.)));
  if(z>0.){ float g=0.,hh=.5; for(int i=0;i<16;i++){ if(uTr[i].z<=0.) continue; vec2 k=(en-uTr[i].xy)/(uTr[i].z*1.22); float v=max(1.-dot(k,k),0.)*uTr[i].w; if(v>g){ g=v; hh=uTr[i].w; } } G=mix(G,g,z); R=mix(R,.92+.10*a,z); A=mix(A,.5+.5*A,z); }
  // couloir du chasseur : son cap suit un multiple de 45 degres, sa route se referme donc sur la carte et reste degagee sans fin ;
  // seuls quelques petits bourgeons la barrent, qu'il traverse
  { float per=52.*max(abs(uAv.z),abs(uAv.w)),ex=dot(d,vec2(-uAv.w,uAv.z)); ex-=per*floor(ex/per+.5); float lib=smoothstep(.55,1.9,abs(ex)+f2(u,40.,21.5)*1.1); G=max(G*lib,(1.-lib)*.34*smoothstep(.17,.30,f2(u,44.,23.5))); }
  o=vec4(R,G,B,A); }`;
// Sommet des nuages par cellule, dilate : la marche saute tout l'air vide au-dessus.
const FS_TOPS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uWeather; uniform vec4 uCloud; uniform vec4 uNu;
void main(){ float m=0.; vec2 c=floor(gl_FragCoord.xy)/256.; for(int j=-3;j<=6;j++)for(int i=-3;i<=6;i++){ vec4 w=textureLod(uWeather,c+(vec2(i,j)*.33+.17)/256.,0.); float cd=clamp((w.r+uCloud.z-1.)*3.4,0.,1.),ep=uNu.x*(.30+.70*w.b)*(.45+.55*cd)/(uCloud.y-uCloud.x); float bl=w.g*uNu.y,ht=mix(.60,1.,w.a)*1.10*pow(clamp((bl*1.5+.08)/.86,0.,1.),.62); m=max(m,max(cd>.01?ep:0.,bl>.015?min(ht,1.):0.)); } o=vec4(min(m+.012,1.)*step(.001,m)); }`;
const FS_TOP2 = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uSrc; void main(){ ivec2 p=ivec2(gl_FragCoord.xy)*8; float m=0.; for(int j=-1;j<9;j++)for(int i=-1;i<9;i++) m=max(m,texelFetch(uSrc,(p+ivec2(i,j)+256)&255,0).r); o=vec4(m); }`;
const FS_SH = HEAD + `uniform vec3 uSunDir;` + CLOUD + `
in vec2 vUv; out vec4 o; uniform vec3 uCloudShC;
void main(){ vec2 xz=(vUv-.5)/uCloudShC.z+uCloudShC.xy; vec3 d=uSunDir; d.y=max(d.y,.075); float t0=uCloud.x/d.y,t1=uCloud.y/d.y; float n=float(SHN),s=0.,e=mix(1.,2.,smoothstep(.15,.45,d.y)); for(int i=0;i<SHN;i++){ float a=pow(float(i)/n,e),b=pow(float(i+1)/n,e); float dt=(b-a)*(t1-t0),h; /* pas serres dans la nappe, larges dans les tours : une couche mince fait enfin de l'ombre */ vec3 p=vec3(xz.x,0.,xz.y)+d*(t0+.5*(a+b)*(t1-t0)); s+=cloudBase(p,clamp(log2(dt*.10),4.,8.),h)*min(dt,900.); } s*=uCloud.w*.42; o=vec4(mix(max(exp(-s),exp(-s*.30)*.16),1.,uNu.w)); }`; // uNu.w : part du soleil qui traverse un ciel couvert, sans ombre nette

// Lumiere du soleil arrivant sur l'avion quand il vole dans la couche : une seule valeur, marchee vers le soleil. Meme derriere une tour,
// les gouttes renvoient assez de lumiere doree pour dessiner la tole.
// Second nombre : l'epaisseur moyenne du nuage sur quarante metres autour de la camera.
const FS_SOL = HEAD + `uniform vec3 uSunDir; uniform vec3 uPlanePos; uniform vec3 uCam;` + CLOUD + `
out vec4 o; void main(){ float m=0.; for(int i=0;i<16;i++){ float f=(float(i)+.5)/16.,y=1.-2.*f,r=sqrt(1.-y*y),a=float(i)*2.3999632; m+=cloudDens(uCam+vec3(cos(a)*r,y,sin(a)*r)*(4.+36.*fract(float(i)*.618)),3.); } m/=16.; float s=0.,t=14.,dt=26.,h; for(int i=0;i<18;i++){ s+=cloudBase(uPlanePos+uSunDir*t,5.+float(i)*.12,h)*dt; t+=dt; dt*=1.28; } s*=uCloud.w; o=vec4(max(exp(-s*.55),.34+.20*exp(-s*.05)),m,0.,1.); }`;

// Marche : une image sur quatre pour chaque pixel de l'accumulateur (motif 2 x 2), l'historique garde les trois autres.
const FS_MARCH = HEAD + NOISE + SKY + FOG + SILL + CLOUD + SHADOW + DEPTH + `
in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2D uDepthLo; uniform sampler2D uTops; uniform sampler2D uTop2; uniform float uFrame; uniform float uTime; uniform vec4 uPh; uniform float uPxA; uniform vec3 uSunHi; uniform sampler2D uHSol; // decalage du motif et taille de l'accumulateur ; angle d'un pixel ; soleil en altitude
// distance que l'on peut sauter : au-dessus du plus haut sommet de la cellule il n'y a que de l'air
float saut(vec3 p,vec3 rd){ float H=uCloud.y-uCloud.x,hf=(p.y-uCloud.x)/H; vec2 q=p.xz+uWind.xz; float c=1625.,tp=texelFetch(uTop2,ivec2(floor(q/c))&31,0).r; if(hf<tp){ c=203.125; tp=texelFetch(uTops,ivec2(floor(q/c))&255,0).r; if(hf<tp) return 0.; }
  vec2 l=q-c*floor(q/c),t=vec2(rd.x>1e-5?(c-l.x)/rd.x:rd.x<-1e-5?-l.x/rd.x:1e9,rd.z>1e-5?(c-l.y)/rd.z:rd.z<-1e-5?-l.y/rd.z:1e9); float d=min(t.x,t.y)+1.; if(rd.y<-1e-4&&tp>0.) d=min(d,(hf-tp)*H/-rd.y+2.); return d; }
void main(){
  vec2 px=floor(gl_FragCoord.xy)*2.+uPh.xy; vec2 uv=(px+.5)/uPh.zw; float zl=texelFetch(uDepthLo,ivec2(min(px,uPh.zw-1.)),0).r; vec3 rd=normalize(rayOf(uv)); vec3 ro=uCam; float tm=zl; float n=fract(ign(floor(gl_FragCoord.xy),0.)+floor(uFrame*.25)*.61803399); // chaque pixel parcourt vite toutes les profondeurs
  vec3 C=vec3(0.); float T=1.; float ds=0.,dw=0.,ici=ro.y>uCloud.x&&ro.y<uCloud.y?textureLod(uHSol,vec2(.5),0.).g:0.; // ici : le nuage au point ou l'on est
  float t0,t1; float yb=uCloud.x,yt=uCloud.y;
  if(ro.y<yb){ t0=rd.y>1e-4?(yb-ro.y)/rd.y:1e9; t1=rd.y>1e-4?(yt-ro.y)/rd.y:-1.; }
  else if(ro.y>yt){ t0=rd.y<-1e-4?(yt-ro.y)/rd.y:1e9; t1=rd.y<-1e-4?(yb-ro.y)/rd.y:-1.; }
  else { t0=0.; t1=rd.y>1e-4?(yt-ro.y)/rd.y:rd.y<-1e-4?(yb-ro.y)/rd.y:6e4; }
  float maxT=min(tm,60000.); t1=min(t1,maxT);
  float mu=dot(rd,uSunDir);
  if(t1>t0){
    // diffusions multiples : quatre ordres de plus en plus diffus, puis ce qui traverse les nuages epais (les gouttes n'absorbent presque rien)
    float P[4]; { float c=1.; for(int i=0;i<4;i++){ P[i]=mix(hg(mu,-.26*c),hg(mu,.82*c),.62); c*=.5; } }
    vec3 aT=skyCol(vec3(0.,1.,0.))*.62+skyCol(normalize(vec3(uSunDir.x,.5,uSunDir.z)))*.34+skyCol(normalize(vec3(-uSunDir.x,.5,-uSunDir.z)))*.34, aB=skyCol(normalize(vec3(rd.x,.10,rd.z)))*.30; float dif=mix(1.,.55,smoothstep(.12,.50,uSunDir.y));
    float t=t0+n*max(20.,t0*.004),tp=t0,lf=1.; bool dehors=true,pres=t0<=0.; if(pres){ dehors=ici<=0.; t=dehors?n*6.:1.3; } // autour de la camera, un voile est uniforme : lu de trop pres, le bruit 3D montrerait ses marches d'escalier
    for(int i=0;i<STEPS;i++){ if(t>t1||T<.012) break; vec3 p=ro+rd*t; float ft=max(t*uPxA,.7),l=log2(ft),pr=smoothstep(90.,900.,t),st=clamp(t*KST,mix(2.6,11.,smoothstep(0.,650.,t)),420.)*(1.+float(i)*.010);
      float d=cloudDens(p,l); if(pres&&t<60.) d=mix(ici,d,smoothstep(8.,60.,t));
      if(d<=0.){ float g=saut(p,rd); if(g<=0.) g=max(st*1.6,min(gMg*mix(mix(86.,105.,uNu.z),mix(215.,270.,uNu.z),smoothstep(400.,4500.,t)),st*16.))+t*.16*max(0.,float(i)/float(STEPS)-.42); tp=t; t+=g; dehors=true; continue; }
      if(dehors){ float a=tp,b=t; for(int k=0;k<7;k++){ if(b-a<st*.14) break; float m=.5*(a+b); if(cloudDens(ro+rd*m,l)>0.) b=m; else a=m; } t=b+.24*st; dehors=false; lf=1.; p=ro+rd*t; d=cloudDens(p,l); if(d<=0.){ t+=st*.5; continue; } }
      float a=d*uCloud.w*mix(2.3,1.,pr),bo=gBos,fi=mix(mix(.60,1.24,smoothstep(.12,.78,gFin)),1.,max(smoothstep(350.,2200.,t),smoothstep(300.,60.,p.y-yb))); float s=0.,ls=max(mix(13.,30.,pr),ft*1.6),sd=0.,lk=mix(2.7,2.15,pr); float hh; for(int k=0;k<LSTEPS;k++){ vec3 q=p+uSunDir*(sd+ls*(.42+.16*fract(n+float(k)*.618))); s+=(k<2?cloudDens(q,l+.8+float(k)*.8):cloudBase(q,l+2.+float(k)*1.1,hh))*ls; sd+=ls; ls*=lk; } s*=uCloud.w;
      float ms=0.,aa=1.,bb=1.; for(int k=0;k<4;k++){ ms+=bb*P[k]*exp(-s*aa); aa*=.44; bb*=.58; } ms+=dif*(.034/(1.+.11*s)+.050*max(0.,1./(1.+.11*s)-exp(-s*.091)));
      float hf=sat((p.y-yb)/(yt-yb)); vec3 sun=mix(uSunCol,uSunHi,smoothstep(0.,.75,hf))*PI*1.45; vec3 L=sun*ms*mix(.62,1.12,smoothstep(.10,.80,bo))*fi;
      float oc=cloudBase(p+vec3(0.,85.,0.)-rd*55.,l+2.6,hh); float cr=max(exp(-1.35*oc),.36)*mix(.62,1.18,smoothstep(.15,.85,bo))*fi; L+=mix(aB,aT,smoothstep(0.,.45,hf+.12))*mix(.62,1.,smoothstep(0.,.35,hf))*cr*1.12+uSunCol*uSunDir.y*.055*(1.-hf)*cr;
      lf=a*st<.12?min(lf*1.4,7.):1.; float pa=min(st*lf,max(.30/max(a,1e-4),st)),e=exp(-a*pa),w=T*(1.-e); C+=L*w; ds+=t*w; dw+=w; T*=e; t+=pa; } // dans un voile leger, les pas s'allongent
  }
  float md=dw>0.?ds/dw:min(maxT,40000.); if(T<.012){ C/=1.-T; T=0.; }
  if(dw>0.){ vec3 pc=ro+rd*md; vec3 tr=fogTr(ro,pc,md); float fd=exp(-max(md-26000.,0.)/26000.)*smoothstep(60000.,34000.,md); vec3 ins=fogIn(rd); C=C*tr+ins*(1.-tr)*(1.-T); C=mix(ins*(1.-T),C,fd); }
  // Rayons crepusculaires : brume eclairee entre les ombres de nuages
  float smax=min(tm,20000.); if(ro.y<yb&&rd.y>1e-4) smax=min(smax,(yb+200.-ro.y)/rd.y); if(ro.y>=yb&&rd.y<0.) smax=min(tm,26000.);
  float ph=hg(mu,.72)*.8+hg(mu,.25)*.35; vec3 S=vec3(0.); float tau=0.; float br=ro.y<yb?1.:.25;
  for(int i=0;i<SSTEPS;i++){ float f=(float(i)+n)/float(SSTEPS); float ts=smax*f*f; float dt=smax*(2.*f+1./float(SSTEPS))/float(SSTEPS); vec3 p=ro+rd*ts; float de=uFog.x*ts/(ts+uFog.z+.01)*(exp(-max(p.y,0.)/uFog.y)+uFog.w*2.2*exp(-max(p.y,0.)/170.)*sat(.35+textureLod(uShape,(p+uWind)/vec3(2600.,900.,2600.),1.).r)); float v=cloudShadow(p); tau+=de*dt; S+=(v*v*(3.-2.*v)-.16)*de*exp(-tau)*dt; }
  vec3 sh=uSunCol*PI*ph*max(S,vec3(-.02))*1.35*br;
  // un faisceau par trou perce dans la couche : corde du regard dans un cylindre, stries paralleles a la lumiere (d'apres jet-threejs-video, M7mdt7, licence MIT)
  if(uTrouD.w>0.&&ro.y<yb+60.) for(int i=0;i<2;i++){ vec4 a=uTrou[i]; if(a.w<8.) continue; vec3 D=uTrouD.xyz,o=ro+uWind-a.xyz,e=o-D*dot(o,D),v=rd-D*dot(rd,D); float A=max(dot(v,v),1e-4),tc=-dot(e,v)/A,R=a.w*.80; vec3 m=e+v*tc; float b=dot(m,m)/(R*R); if(b>=1.) continue; float h=sqrt((1.-b)*R*R/A),b1=rd.y>1e-3?(yb+40.-ro.y)/rd.y:1e6,s0=max(tc-h,0.),s1=min(min(tc+h,tm),b1); if(s1<=s0) continue;
    vec3 X=normalize(cross(D,vec3(.31,.17,.93))),Y=cross(D,X); vec2 q=vec2(dot(m,X),dot(m,Y))/a.w; float st=smoothstep(.25,.80,textureLod(uDetail,vec3(q*.42,float(i)*.37+uTime*.006),1.).r*.6+textureLod(uDetail,vec3(q*1.1+.3,uTime*.010),1.).r*.4); vec4 w=weather(a.xz-uWind.xz); float lay=sat((w.r+uCloud.z-1.)*3.4); vec3 pm=ro+rd*.5*(s0+s1);
    sh+=uSunCol*PI*(.10+hg(mu,.55))*(1.-b)*(.35+1.1*st)*lay*uTrouD.w*(s1-s0)*.0030*fogTr(ro,pm,.5*(s0+s1))*smoothstep(yb+40.,yb-160.,pm.y); }
  o0=vec4(C+sh*mix(1.,T,.55),T); o1=vec4(min(md,60000.),zl,ici,1.); }`;

const FS_LOW = HEAD + DEPTH + `in vec2 vUv; out vec4 o; uniform sampler2D uDepth; uniform vec2 uTexel;
void main(){ float a=textureLod(uDepth,vUv+uTexel*vec2(-.5,-.5),0.).r,b=textureLod(uDepth,vUv+uTexel*vec2(.5,-.5),0.).r,c=textureLod(uDepth,vUv+uTexel*vec2(-.5,.5),0.).r,d=textureLod(uDepth,vUv+uTexel*vec2(.5,.5),0.).r; float m=max(max(a,b),max(c,d)); if(m>=.9999999){ o=vec4(6e4); return; } o=vec4(min(length(relPos(vUv,m)),6e4)); }`;

const FS_ACC = HEAD + DEPTH + `
in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform sampler2D uNew; uniform sampler2D uNewD; uniform sampler2D uHist; uniform sampler2D uHistD; uniform sampler2D uLo; uniform mat4 uPrevVP; uniform mat4 uVPn; uniform vec2 uTexel; uniform float uKeep; uniform vec4 uPh;
vec4 tm(vec4 c){ return vec4(c.rgb/(1.+max(max(c.r,max(c.g,c.b)),0.)*.6),c.a); } vec4 itm(vec4 c){ return vec4(c.rgb/max(1.-max(c.r,max(c.g,c.b))*.6,.004),c.a); }
vec4 H(vec2 u){ return tm(textureLod(uHist,u,0.)); }
vec4 cat(vec2 uv){ vec2 p=uv/uTexel; vec2 c=floor(p-.5)+.5; vec2 f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f); vec2 w=w1+w2; vec2 a=(c-1.)*uTexel,b=(c+w2/w)*uTexel,d=(c+2.)*uTexel; float k=w.x*w0.y+w0.x*w.y+w.x*w.y+w3.x*w.y+w.x*w3.y; return (H(vec2(b.x,a.y))*w.x*w0.y+H(vec2(a.x,b.y))*w0.x*w.y+H(b)*w.x*w.y+H(vec2(d.x,b.y))*w3.x*w.y+H(vec2(b.x,d.y))*w.x*w3.y)/k; }
vec4 sain(vec4 c){ float s=dot(c,vec4(1.)); return s>-1e4&&s<1e5?c:vec4(0.,0.,0.,1.); }
void main(){ ivec2 px=ivec2(gl_FragCoord.xy),ph=ivec2(uPh.xy); ivec2 md=ivec2((uPh.zw+1.)*.5)-1; float z=texelFetch(uLo,px,0).r;
  // voisins marches cette image, ponderes par la distance a l'ecran et par la profondeur
  ivec2 m0=(px-ph)>>1; vec4 al=vec4(0.),av=vec4(0.),mn=vec4(1e5),mx=vec4(-1e5); float aw=0.,lw=0.,ad=0.; vec4 ce=vec4(0.); float cd=0.,ok=0.,pw=1e-4,pi=0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ ivec2 q=clamp(m0+ivec2(i,j),ivec2(0),md); vec4 s=tm(sain(texelFetch(uNew,q,0))); vec2 e=texelFetch(uNewD,q,0).rg; ivec2 at=q*2+ph; vec2 dl=vec2(px-at); float dz=abs(e.y-z)/max(min(e.y,z),1.); float q2=dot(dl,dl),wz=1./(1.+dz*24.),w=exp(-q2*.42)*wz,w2=exp(-q2*.20)*wz; al+=s*w2; lw+=w2; av+=s*w; ad+=e.x*w; aw+=w; if(dz<.35){ mn=min(mn,s); mx=max(mx,s); } if(at==px){ ce=s; cd=e.x; ok=1.; } float po=w*max(1.-s.a,0.); pw+=po; pi+=po/max(e.x,1.); } av/=aw; al/=lw; ad/=aw; if(mn.a>1e4){ mn=av; mx=av; }
  float d=pw>.02*aw?pw/pi:ok>.5?cd:ad;
  vec3 P=normalize(rayOf(vUv))*min(d,42000.); // un bord suit le nuage, pas le ciel derriere
  vec4 q0=uVPn*vec4(P,1.),q=uPrevVP*vec4(P+uCamD,1.); vec2 dv=(q0.xy/q0.w-q.xy/q.w)*.5,u=vUv-dv; float vit=smoothstep(3.,22.,length(dv/uTexel)); av=mix(av,al,vit); vec4 c=ok>.5?mix(ce,av,max(vit,mix(.30,.70,smoothstep(900.,120.,cd)))):mix(av,al,.6),r=c; // tout pres ou tres vite, on lisse le grain et l'on se fie moins au passe
  if(uKeep>0.&&q.w>0.&&u.x>0.&&u.y>0.&&u.x<1.&&u.y<1.){ vec4 h=cat(u); float hs=dot(h,vec4(1.)); vec2 hd=textureLod(uHistD,u,0.).rg; float bz=abs(hd.y-z)/max(min(hd.y,z),1.); if(!(hs>-1e4&&hs<1e5)||(bz>.45&&min(hd.y,z)<d*1.3)) r=c; else { vec4 e=(mx-mn)*.35+vec4(vec3(dot(av.rgb,vec3(.333))*.05+1e-5),.010); h=clamp(h,vec4(max(mn.rgb-e.rgb,min(mn.rgb,vec3(0.))),max(mn.a-e.a,0.)),vec4(mx.rgb+e.rgb,min(mx.a+e.a,1.))); float k=(ok>.5?uKeep:.985)*mix(1.,.30,vit); r=mix(c,h,k); d=mix(d,hd.x,k*.95); } }
  o0=itm(r); o1=vec4(d,z,texelFetch(uNewD,ivec2(0),0).b,1.); }`;

// Avenue de l'arrivee, en km : x a droite, y vers l'avant, rayon, hauteur relative
const TOURS = [[-4.9, -5.4, 1.5, 0.74], [-2.6, -2.2, 1.35, 0.66], [2.0, -1.2, 1.45, 0.80], [-2.3, 0.7, 1.75, 0.98], [1.55, 2.3, 1.05, 0.70], [3.6, 3.5, 2.1, 1.0], [-1.45, 3.6, 0.95, 0.60], [-3.3, 5.2, 2.0, 0.95], [1.9, 5.6, 1.35, 0.86], [-1.2, 7.6, 1.15, 0.72], [4.6, 7.6, 2.3, 0.98], [-5.4, 2.0, 2.0, 0.85], [5.6, 0.2, 2.0, 0.78], [-5.2, 8.6, 2.3, 0.92], [2.6, 10.2, 1.5, 0.80], [4.2, -3.8, 1.7, 0.74]].map(t => new THREE.Vector4(...t));

export class Clouds {
  constructor(r, q) {
    this.r = r; const R8 = { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: false };
    this.uAv = { value: new THREE.Vector4(19000 / 52000, -17000 / 52000, 0, -1) }; this.uTr = { value: TOURS }; const vol = (n, fs) => { const t = new THREE.WebGL3DRenderTarget(n, n, n, R8); t.texture.wrapR = THREE.RepeatWrapping; const p = new Pass(fs, { uZ: { value: 0 } }); for (let z = 0; z < n; z++) { p.u.uZ.value = (z + 0.5) / n; t.texture.generateMipmaps = z === n - 1; p.render(r, t, z); } p.material.dispose(); return t; };
    U.uShape.value = vol(q.vol, FS_SHAPE).texture; U.uDetail.value = vol(q.vol, FS_DETAIL).texture;
    const W = q.meteo || 1024; this.w = rt(W, W, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }); this.pW = new Pass(FS_WEATHER, { uAv: this.uAv, uTr: this.uTr }); U.uWeather.value = this.w.texture; const N1 = { format: THREE.RedFormat, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }; this.t1 = rt(256, 256, N1); this.t2 = rt(32, 32, N1); this.pT1 = new Pass(FS_TOPS, pick('uWeather', 'uCloud', 'uNu')); this.pT2 = new Pass(FS_TOP2, { uSrc: { value: this.t1.texture } });
    this.sh = rt(q.cloudSh, q.cloudSh, { format: THREE.RedFormat, type: THREE.UnsignedByteType }); U.uCloudSh.value = this.sh.texture;
    this.pSh = new Pass(FS_SH, pick('uSunDir', 'uShape', 'uDetail', 'uWeather', 'uWind', 'uCloud', 'uNu', 'uClair', 'uTrou', 'uTrouD', 'uCloudShC'), { SHN: q.cloudShN });
    this.q = q; this.i = 0; this.k = 0; this.uPh = { value: new THREE.Vector4() }; this.uTexel = { value: new THREE.Vector2() }; this.uTexelLo = { value: new THREE.Vector2() };
    const u = pick('uSkyLut', 'uHSol', 'uSunDir', 'uSunHi', 'uNu', 'uClair', 'uTrou', 'uTrouD', 'uSunCol', 'uNight', 'uFog', 'uShape', 'uDetail', 'uWeather', 'uWind', 'uCloud', 'uCloudSh', 'uCloudShC', 'uNear', 'uFar', 'uRay', 'uCam', 'uCamD', 'uFrame', 'uTime', 'uSil', 'uSilC');
    this.uPxA = { value: 0.002 }; this.pMarch = new Pass(FS_MARCH, { ...u, uDepthLo: { value: null }, uPh: this.uPh, uPxA: this.uPxA, uTops: { value: this.t1.texture }, uTop2: { value: this.t2.texture } }, { STEPS: q.cloudSteps, LSTEPS: q.lightSteps, SSTEPS: q.shaftSteps, KST: q.cloudPas || '.0055' });
    this.pSol = new Pass(FS_SOL, pick('uSunDir', 'uPlanePos', 'uCam', 'uShape', 'uDetail', 'uWeather', 'uWind', 'uCloud', 'uNu', 'uClair', 'uTrou', 'uTrouD')); this.sol = rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); U.uHSol.value = this.sol.texture;
    this.pLow = new Pass(FS_LOW, { uDepth: { value: null }, uTexel: this.uTexel, ...pick('uNear', 'uFar', 'uRay', 'uCam', 'uCamD') });
    this.pCopy = new Pass(HEAD + `in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D uA; uniform sampler2D uB; void main(){ o0=textureLod(uA,vUv,0.); o1=textureLod(uB,vUv,0.); }`, { uA: { value: null }, uB: { value: null } });
    this.pAcc = new Pass(FS_ACC, { uLo: { value: null }, uPh: this.uPh, uNew: { value: null }, uNewD: { value: null }, uHist: { value: null }, uHistD: { value: null }, uKeep: { value: 0.9 }, uVPn: { value: null }, uTexel: this.uTexelLo, ...pick('uPrevVP', 'uCam', 'uCamD', 'uNear', 'uFar', 'uRay') });
  }
  size(w, h, keep) {
    const d = this.haut ? this.q.cloudHaut : this.q.cloudDiv, a = Math.ceil(w / d), b = Math.ceil(h / d), old = keep && this.h0 ? (this.i ? this.h1 : this.h0) : null; for (const t of [this.lo, this.m, this.h0, this.h1]) t && t !== old && t.dispose();
    this.uTexel.value.set(1 / w, 1 / h).multiplyScalar(Math.max(d * 0.5, 0.51)); this.uTexelLo.value.set(1 / a, 1 / b);
    this.lo = rt(a, b, { format: THREE.RedFormat, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const mk = () => { const t = rt(a, b, { count: 2 }); return t; }; this.m = rt((a + 1) >> 1, (b + 1) >> 1, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.uPh.value.z = a; this.uPh.value.w = b; this.h0 = mk(); this.h1 = mk(); this.i = 0; if (old) { const c = this.pCopy.u; c.uA.value = old.textures[0]; c.uB.value = old.textures[1]; this.pCopy.render(this.r, this.h0); old.dispose(); } else this.fresh = 3;
  }
  // on passe d'un etage a l'autre dans le blanc, ou sur une coupe : le changement de taille ne se voit pas
  etage(haut, w, h) { if (haut === !!this.haut) return; this.haut = haut; if (w) this.size(w, h, false); }
  shadow() { const c = U.uCloudShC.value, g = 250; c.x = Math.round(U.uCam.value.x / g) * g; c.y = Math.round(U.uCam.value.z / g) * g; this.pSh.render(this.r, this.sh); }
  // carte meteo et sommets : refaits a chaque changement de lumiere (l'avenue de tours suit l'axe de l'arrivee)
  meteo(cap) { if (cap !== this.capM) { this.capM = cap; this.uAv.value.z = Math.sin(cap); this.uAv.value.w = -Math.cos(cap); this.pW.render(this.r, this.w); } this.pT1.render(this.r, this.t1); this.pT2.render(this.r, this.t2); }
  soleil() { this.pSol.render(this.r, this.sol); }
  render(depth, vpn, fov) {
    this.uPxA.value = 2 * Math.tan(fov * Math.PI / 360) / this.uPh.value.w;
    this.pAcc.u.uVPn.value = vpn;
    this.pLow.u.uDepth.value = depth; this.pLow.render(this.r, this.lo);
    const g = [[0, 0], [1, 1], [1, 0], [0, 1]][this.k++ & 3]; this.uPh.value.x = g[0]; this.uPh.value.y = g[1]; this.pMarch.u.uDepthLo.value = this.lo.texture; this.pMarch.render(this.r, this.m); this.pAcc.u.uLo.value = this.lo.texture;
    const a = this.i ? this.h1 : this.h0, b = this.i ? this.h0 : this.h1; this.i ^= 1; const u = this.pAcc.u;
    u.uNew.value = this.m.textures[0]; u.uNewD.value = this.m.textures[1]; u.uHist.value = a.textures[0]; u.uHistD.value = a.textures[1]; u.uKeep.value = this.fresh > 0 ? 0 : this.q.cloudKeep; if (this.fresh > 0) this.fresh--;
    this.pAcc.render(this.r, b); this.out = b;
  }
}
