// Post-traitement : composition (brume, ciel, nuages), antialiasing temporel, halo, exposition, etalonnage.
import { THREE, U, pick, Pass, rt } from './core.js';
import { HEAD, NOISE, SKY, FOG, CLOUD, SILL, SHADOW, ENV, GLIRE, DEPTH, EXPO } from './glsl.js';

const FS_COMP = HEAD + NOISE + SKY + FOG + SILL + CLOUD + SHADOW + ENV + GLIRE + DEPTH + `
in vec2 vUv; out vec4 o; uniform sampler2D uCol; uniform sampler2D uGb; uniform sampler2D uDepth; uniform sampler2D uCl; uniform sampler2D uClD; uniform sampler2D uLo; uniform sampler2D uNoise; uniform sampler2D uHLo; uniform sampler2D uGlobL; uniform vec2 uLoR; uniform float uTime; uniform float uImm; uniform float uFrame; uniform vec4 uVoile; uniform vec3 uSunHi; uniform mat4 uVPn; uniform vec3 uFwd;
// ce que le nuage cache entre la camera et l'avion : quelques pas dans la vraie densite
float devant(vec3 rd,float d){ float s=0.,dt=d/float(IMM),n=fract(ign(gl_FragCoord.xy,0.)+uFrame*.61803399),d0=textureLod(uClD,vec2(.5),0.).b; for(int i=0;i<IMM;i++){ float t=dt*(float(i)+n); s+=mix(d0,cloudDens(uCam+rd*t,2.6),smoothstep(8.,60.,t)); } return exp(-s*dt*uCloud.w); }
vec2 ecran(vec3 r){ vec4 q=uVPn*vec4(r,1.); return q.w>.05?q.xy/q.w*.5+.5:vec2(-9.); }
bool dedans(vec2 u){ return u.x>.001&&u.y>.001&&u.x<.999&&u.y<.999; }
// ombre de contact : un rayon court vers le soleil, compare a la profondeur de l'image. R : position relative a la camera
float contact(vec3 R,vec3 N,float dist,float n,float L){ vec3 o=R+N*(.0016*dist+.012); float th=L*.5+.004*dist,b=.0010*dist+.006; for(int i=0;i<CTC;i++){ float f=(float(i)+n)/float(CTC),t=L*f*(.35+.65*f); vec3 p=o+uSunDir*t; vec2 u=ecran(p); if(!dedans(u)) return 0.; float d=dot(p,uFwd)-linZ(textureLod(uDepth,u,0.).r); if(d>b&&d<th) return 1.-smoothstep(.55,1.,f); } return 0.; }
#if AOS>0
// occlusion ambiante : ce que les surfaces voisines cachent du ciel, sur un disque dont la taille suit la distance
float occlu(vec3 R,vec3 N,float dist,float n,float r){ vec2 e=.5*r/max(dot(R,uFwd),.5)/vec2(length(uRay[0]),length(uRay[1])); float s=0.,a=n*6.2831853; for(int i=0;i<AOS;i++){ float f=(float(i)+.35+.5*n)/float(AOS); a+=2.3999632; vec2 u=vUv+vec2(cos(a),sin(a))*e*sqrt(f); if(!dedans(u)) continue; vec3 v=relPos(u,textureLod(uDepth,u,0.).r)-R; float d2=dot(v,v); s+=sat(dot(v,N)/sqrt(d2+1e-5)-.11)*sat(1.-d2/(r*r*1.9)); } return sat(1.-s*1.75/float(AOS)); }
#endif
// reflet : l'image elle-meme, puis le relief de l'ile, puis le ciel et les nuages captures
vec3 reflete(vec3 R,vec3 D,float ro,float dist,float n){ vec3 P=uCam+R,rf=envMap(D,ro);
  #if RSTEPS>0
  if(dist<9000.){ const float GR=pow(260.,1./float(RSTEPS)); float t=14.*mix(1.,GR,n),hit=0.; vec3 q; for(int i=0;i<RSTEPS;i++){ q=P+D*t; vec2 u=q.xz/24576.+.5; if(any(greaterThan(abs(u-.5),vec2(.499)))) break; float hh=textureLod(uHLo,u,clamp(log2(t/150.),0.,4.5)).r; hh-=60.*smoothstep(1.4,.3,hh); /* la mer n'est pas un relief : depuis un creux de vague, le rayon la croisait */ hit=max(hit,sat((hh-q.y)/(t*.075)+.30)); if(hit>.97) break; t*=GR; if(q.y>1250.) break; }
    if(hit>0.){ vec3 cc=textureLod(uGlobL,q.xz/24576.+.5,0.).rgb*mix(.45,1.,cloudShadow(q)),tr=fogTr(P,q,t); cc=cc*tr+envMap(vec3(D.x,.07,D.z),.3)*(1.-tr); rf=mix(rf,cc,smoothstep(9000.,6000.,dist)*smoothstep(.0,.9,hit)); } }
  #endif
  #if SSRN>0
  if(dist<2600.){ float a=0.,kz=dot(R,uFwd)/max(dot(D,uFwd),.12),mer=P.y<1.6?1.75-uCam.y:-1e9; /* sur la mer, rien de plus bas que les cretes ne se reflete : les vagues se prenaient les unes les autres pour un obstacle, d'ou des taches a bord net */ for(int i=0;i<SSRN;i++){ float sg=(float(i)+.15+.85*n)/float(SSRN),t=kz*sg/(1.015-sg); /* pas reguliers sur l'image, pas dans l'espace */ vec3 p=R+D*t; vec2 u=ecran(p); if(!dedans(u)) break; float zb=textureLod(uDepth,u,0.).r,d=dot(p,uFwd)-linZ(zb); if(zb<.9999999&&d>0.){ if(d<(t-a)*1.15+.004*dist&&relPos(u,zb).y>max(R.y+.12+.0015*t+.0004*dist,mer)&&textureLod(uGb,u,0.).w<.22){ /* une vague ne reflete pas la vague voisine : son eclat n'est pas encore pose, elle ferait une tache noire */  float x=a,y=t; for(int k=0;k<5;k++){ float m=.5*(x+y); vec3 pm=R+D*m; if(dot(pm,uFwd)>linZ(textureLod(uDepth,ecran(pm),0.).r)) y=m; else x=m; } vec3 h=R+D*y; u=ecran(h); vec2 e=smoothstep(vec2(0.),vec2(.10),u)*smoothstep(vec2(1.),vec2(.90),u); vec3 tr=fogTr(P,uCam+h,y),cc=textureLod(uCol,u,0.).rgb*tr+fogIn(D)*(1.-tr); rf=mix(rf,min(cc,vec3(40.)),e.x*e.y*smoothstep(2600.,1500.,dist)); break; } } a=t; } }
  #endif
  return rf; }
vec3 stars(vec3 d){ vec3 c=vec3(0.); for(int k=0;k<2;k++){ float s=k==0?210.:420.; vec3 p=d*s; vec3 i=floor(p),f=fract(p)-.5; float h=h12(i.xy+i.z*37.7+float(k)*11.); if(h>.985){ vec3 r=vec3(h12(i.yz+3.1),h12(i.zx+7.7),h12(i.xy+9.2))-.5; float q=length(f-r*.6); float m=pow(fract(h*913.7),5.)*1.5+.12; c+=mix(vec3(.75,.85,1.),vec3(1.,.86,.7),fract(h*77.))*m*smoothstep(.16,.0,q); } } return c; }
vec3 aurora(vec3 d,vec2 fc){ if(d.y<.05) return vec3(0.); vec3 c=vec3(0.); float n=ign(fc,mod(uTime*60.,32.)); const float N=26.; for(float i=0.;i<N;i++){ float h=(i+n)/N; float t=(1.+h*1.15)/(d.y+.06); vec2 p=d.xz*t*.115; float tt=uTime*.006; vec2 w=vec2(textureLod(uNoise,p*.55+tt,0.).r,textureLod(uNoise,p*.55+.37-tt,0.).r)-.5; float r=textureLod(uNoise,p*vec2(.42,.95)+w*.55+vec2(tt*.7,0.),1.).b; float s=pow(smoothstep(.42,.93,r),2.6); float fil=.55+.9*textureLod(uNoise,p*vec2(2.6,7.)+w*3.,0.).r; float pr=smoothstep(0.,.07,h)*exp(-h*3.4); vec3 k=mix(vec3(.08,1.,.42),vec3(.42,.16,.85),smoothstep(.12,.75,h)); c+=k*s*fil*pr; } return c/N*smoothstep(.05,.34,d.y)*1.15; }
void main(){
  vec4 c=textureLod(uCol,vUv,0.); float d=textureLod(uDepth,vUv,0.).r; vec3 rz=rayOf(vUv); vec3 rd=normalize(rz); vec3 col,disc=vec3(0.); float dist=2e5; float tag=c.a; bool sky=d>=.9999999;
  if(sky){ vec3 q=vec3(rd.x,max(rd.y,.0),rd.z); col=skyCol(q); if(uNu.z<.5&&rd.y<0.) col=mix(col,skyCol(vec3(0.,1.,0.))*.50+col*.16,smoothstep(0.,-.18,rd.y)); /* au-dessus des nuages, une trouee laisse voir une brume bleue et sombre, pas la clarte de l'horizon */ float mu=dot(rd,uSunDir); float fs=dot(uSunDir,uRay[2]),ms=mu; if(fs>.05){ vec3 e=rz-uSunDir/fs; ms=max(1.-dot(e,e)*.5,-1.); } // ms : distance mesuree sur l'image, l'astre reste rond meme pres du bord
    if(uNight>.5){ col+=(stars(rd)*.045+aurora(rd,gl_FragCoord.xy)*.150)*smoothstep(.0,.2,rd.y); col+=vec3(.9,.95,1.)*.30*smoothstep(.99988,.99993,ms)*(.75+.35*textureLod(uNoise,rd.xz*3.,0.).r); col+=uSunCol*pow(sat(ms),900.)*.22; }
    else { disc=uSunCol*smoothstep(.99990,.99996,ms)*140.; col+=uSunCol*(pow(sat(ms),1400.)*3.2+pow(sat(mu),90.)*.10); }
    if(rd.y>.02&&uCam.y<8000.){ vec2 p=(uCam.xz+rd.xz/rd.y*(8200.-uCam.y)+uWind.xz)/52000.; vec2 w=vec2(textureLod(uNoise,p*1.3,0.).r,textureLod(uNoise,p*1.3+.5,0.).r); float ci=textureLod(uNoise,p*vec2(1.,3.1)+w*.32,0.).r*.62+textureLod(uNoise,p*vec2(3.1,9.7)+w*.7,0.).r*.38; ci=smoothstep(.50,.86,ci)*.42*smoothstep(.02,.22,rd.y); float ph=hg(mu,.82)*2.2+hg(mu,.2)*1.4+.08; col=mix(col,uSunCol*ph*1.1+skyCol(vec3(0.,1.,0.))*.35,ci*(1.-.6*uNight)); } }
  else { vec3 P=rz*linZ(d); dist=length(P); vec4 g=textureLod(uGb,vUv,0.); float dr=fract(g.z)/.96,ro=floor(g.z)/63.,n=ign(gl_FragCoord.xy,mod(uFrame,64.)); if(abs(g.x)+abs(g.y)>1e-4){ vec3 N=deOcta(g.xy); float av=step(tag,.9),k=1.;
      #if AOS>0
      if(dist<5000.) k=mix(1.,occlu(P,N,dist,n,clamp(dist*mix(.030,.045,av),.22,16.)),smoothstep(5000.,2500.,dist)); c.rgb*=1.-(1.-k)*(1.-dr);
      #endif
      if(dr>.02&&dist<4200.&&uNight<.5) c.rgb*=1.-dr*contact(P,N,dist,n,av>.5?clamp(dist*.07,.8,4.):clamp(dist*.026/max(uSunDir.y,.16),.3,42.))*smoothstep(4200.,2600.,dist);
      if(g.w>.012){ vec3 D=reflect(rd,N); float h=ign(gl_FragCoord.xy+17.3,mod(uFrame+31.,64.)),mt=smoothstep(.16,.42,ro); D+=mt*ro*ro*vec3(cos(n*6.2832),sin(h*6.2832),sin(n*6.2832))*sqrt(h)*.8; h=mix(fract(uFrame*.6180340),h,mt); /* sur l'eau, tous les rayons d'une image partent ensemble : le bord du reflet reste net au lieu de se piqueter */ D.y=.5*(D.y+sqrt(D.y*D.y+.0030)); /* un rayon qui plongerait sous l'horizon le longe : replie vers le haut, il dessinait des flaques de ciel cernees de noir */ c.rgb+=reflete(P,normalize(D),ro,dist,h)*g.w; } } P+=uCam; vec3 T=fogTr(uCam,P,dist); col=c.rgb*T+fogIn(rd)*(1.-T); }
  vec4 cl; float cd;
  if(tag>.9||sky){ // reechantillonnage guide par la profondeur
    vec2 q=vUv*uLoR-.5; vec2 i=floor(q),f=q-i; vec4 s=vec4(0.); float w=0.,sim=1e3; cd=0.; float zd=min(dist,60000.); for(int k=0;k<4;k++){ vec2 g=vec2(k&1,k>>1); ivec2 p=clamp(ivec2(i+g),ivec2(0),ivec2(uLoR)-1); float b=mix(1.-f.x,f.x,g.x)*mix(1.-f.y,f.y,g.y)+.002; float z=min(texelFetch(uLo,p,0).r,60000.),ck=texelFetch(uClD,p,0).r,lim=ck*1.25+300.; sim=min(sim,abs(z-zd)/zd); float e=abs(min(z,lim)-min(zd,lim))/min(zd,lim); float a=b/(.03+max(e-.03,0.)); vec4 tx=texelFetch(uCl,p,0); tx.rgb/=1.+max(max(tx.r,max(tx.g,tx.b)),0.)*.5; s+=tx*a; cd+=ck*a; w+=a; } cl=s/w; cl.rgb/=max(1.-max(cl.r,max(cl.g,cl.b))*.5,.004); cd/=w; if(sky) cl.a=sat((cl.a-.02)/.98); float k=sky?1.:mix(1.,smoothstep(cd*.35,cd*1.15+30.,dist),smoothstep(.12,.45,sim)); col=col*mix(1.,cl.a,k)+max(cl.rgb,-col*.6)*k+disc*cl.a*cl.a*sqrt(cl.a);
  } else if(tag>.35){ if(uImm>.5){ cl=textureLod(uCl,vUv,0.); float f=devant(rd,dist); col=mix(max(cl.rgb,vec3(0.))/max(1.-cl.a,.12),col,f); }
  } else { cl=textureLod(uCl,vUv,0.); cd=textureLod(uClD,vUv,0.).r; float k=smoothstep(cd*.35,cd*1.15+30.,dist); col=col*mix(1.,cl.a,k)+max(cl.rgb,-col*.5)*k; }
  if(sky){ float gv=textureLod(uGb,vUv,0.).x*250.; if(gv>.01) col=col*(1.-min(gv,1.))+c.rgb; } // verriere vue sur le ciel
  if(uVoile.x>0.){ float m=min(dist,90.),n=0.; for(int i=0;i<3;i++){ float t=m*(.12+.36*float(i)); n+=textureLod(uDetail,(uCam+rd*t)/vec3(97.,71.,97.)+float(i)*.31,1.5).r; } n/=3.; float f=exp(-uVoile.x*min(dist,420.)*smoothstep(.05,.75,n)*1.7); vec3 v=(uSunHi*PI*uVoile.z+skyCol(vec3(0.,1.,0.))*uVoile.w)*(.80+.40*n); v=mix(v,vec3(dot(v,vec3(.33,.48,.19))),.42+.58*uVoile.y); col=mix(v,col,f); }
  o=vec4(max(col,vec3(0.)),0.); }`; // l'alpha recoit ensuite la couverture des effets (fumees, tourbillons, flammes)

const REPRO = `
uniform mat4 uVPn; uniform mat4 uPrevVP; uniform mat4 uHeroM; uniform vec4 uObj[24];
vec2 proj(mat4 m,vec3 p){ vec4 q=m*vec4(p,1.); return q.xy/q.w*.5+.5; }
vec2 velocity(vec2 u,float d,float tag){ vec3 P=relPos(u,min(d,.9999999)); vec2 a=proj(uVPn,P); if(tag>.35&&tag<.65) return a-proj(uHeroM,P); if(tag<.35){ int i=int(tag*25.+.5)-1; if(i>7) return vec2(0.); vec4 p=vec4(P,1.); return a-(vec2(dot(uObj[3*i],p),dot(uObj[3*i+1],p))/max(dot(uObj[3*i+2],p),.01)*.5+.5); } return a-proj(uPrevVP,P+uCamD); }
`;
// Antialiasing temporel et agrandissement en une seule passe : l'image interne, plus petite et decalee d'une fraction de pixel a chaque
// image, remplit peu a peu une image a la definition de l'ecran. uIn : taille interne ; uJit : decalage du moment, en pixels internes.
const FS_TAA = HEAD + DEPTH + REPRO + `uniform float uNight;
` + EXPO + `
in vec2 vUv; layout(location=0) out vec4 o; layout(location=1) out vec4 oV; uniform sampler2D uCur; uniform sampler2D uTag; uniform sampler2D uGb; uniform sampler2D uDepth; uniform sampler2D uHist; uniform sampler2D uCl; uniform sampler2D uClD; uniform vec2 uTexel; uniform vec2 uIn; uniform vec2 uJit; uniform float uKeep;
vec3 yc(vec3 c){ return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25))); } vec3 rg(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
vec3 tm(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); } vec3 itm(vec3 c){ return c/max(1.-max(c.r,max(c.g,c.b)),1e-3); }
vec3 sain(vec3 c){ float s=c.r+c.g+c.b; return s>=0.&&s<3e4?c:vec3(0.); }
vec3 cat(vec2 uv){ vec2 s=1./uTexel; vec2 p=uv*s; vec2 c=floor(p-.5)+.5; vec2 f=p-c; vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f); vec2 w=w1+w2; vec2 a=(c-1.)*uTexel,b=(c+w2/w)*uTexel,d=(c+2.)*uTexel; vec4 r=vec4(textureLod(uHist,vec2(b.x,a.y),0.).rgb,1.)*w.x*w0.y+vec4(textureLod(uHist,vec2(a.x,b.y),0.).rgb,1.)*w0.x*w.y+vec4(textureLod(uHist,b,0.).rgb,1.)*w.x*w.y+vec4(textureLod(uHist,vec2(d.x,b.y),0.).rgb,1.)*w3.x*w.y+vec4(textureLod(uHist,vec2(b.x,d.y),0.).rgb,1.)*w.x*w3.y; return max(r.rgb/r.a,vec3(0.)); }
void main(){ float ex=max(expo(),1e-3); vec2 q0=vUv*uIn-uJit; ivec2 c0=ivec2(floor(q0)),mx0=ivec2(uIn)-1; vec2 dc=q0-(vec2(c0)+.5); vec2 ech=1./(uTexel*uIn); // dc : du centre du pixel interne le plus proche a notre point
  #define PX(i,j) clamp(c0+ivec2(i,j),ivec2(0),mx0)
  float d=1.,tag=1.,t0=1.,t1=0.,tc=1.,d0=1.; ivec2 bp=c0; for(int i=0;i<5;i++){ ivec2 q=i==0?PX(0,0):i==1?PX(1,1):i==2?PX(-1,1):i==3?PX(1,-1):PX(-1,-1); float z=texelFetch(uDepth,q,0).r; if(i==0) d0=z; if(z<d){ d=z; bp=q; } } tag=texelFetch(uTag,bp,0).a; tc=texelFetch(uTag,PX(0,0),0).a;
  vec2 bu=(vec2(bp)+.5)/uIn; float nua=0.; vec2 v=velocity(bu,d,tag); if(d>=.9999999&&textureLod(uCl,vUv,0.).a<.92){ vec3 Q=normalize(rayOf(vUv))*min(textureLod(uClD,vUv,0.).r,42000.); v=proj(uVPn,Q)-proj(uPrevVP,Q+uCamD); nua=1.; } vec2 h=vUv-v,vc=d<d0?velocity((vec2(PX(0,0))+.5)/uIn,d0,tc):v; // vc : vitesse de ce que l'on voit ici, pour le flou de mouvement
 
  float fc=texelFetch(uCur,PX(0,0),0).a,fx=0.,sw=0.,sv=0.,wm=0.,ob=0.; vec3 c=vec3(0.),m=vec3(0.),m0=vec3(0.),m2=vec3(0.),mn=vec3(1e3),mx=vec3(-1e3);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec4 s4=texelFetch(uCur,PX(i,j),0); fx=max(fx,s4.a); vec3 s=yc(tm(sain(s4.rgb)*ex)); vec2 e=vec2(i,j)-dc; float g=exp(-.75*dot(e,e)); e*=ech; float w=exp(-2.29*dot(e,e)); c+=s*w; sw+=w; wm=max(wm,w); float a=texelFetch(uTag,PX(i,j),0).a; t0=min(t0,a); t1=max(t1,a); ob+=w*step(a,.65); m0+=s; m+=s*g; m2+=s*s*g; sv+=g; mn=min(mn,s); mx=max(mx,s); }
  c/=max(sw,1e-4); m/=sv; vec3 sg=sqrt(max(m2/sv-m*m,vec3(0.))); /* bornes ponderees : elles glissent d'un point a l'autre au lieu de sauter par carres */ vec3 lo=max(mn,m-1.25*sg),hi=min(mx,m+1.25*sg);
  if(tc>.9&&d<.9999999){ vec4 g=texelFetch(uGb,PX(0,0),0); c=mix(c,m0/9.,.9*max(smoothstep(.06,.18,floor(g.z)/63.)*smoothstep(.02,.10,g.w),.8*smoothstep(.12,.42,g.w))); } // reflet d'une surface mouillee : un seul rayon par pixel, on le partage avec les voisins
  vec3 r=c; if(all(greaterThan(h,vec2(0.)))&&all(lessThan(h,vec2(1.)))){ vec3 p=yc(tm(cat(h)*ex)); vec3 pc=clamp(p,lo-.002,hi+.002); float sp=length(v/uTexel); float k=uKeep*mix(1.,.80,smoothstep(.6,9.,sp))*mix(1.,.45,nua*smoothstep(6.,50.,sp)); k=1.-(1.-k)*clamp(wm*1.6,.35,1.25); k*=1.-(t0<.65?.12:.6)*smoothstep(.30,.80,fx); /* l'avion pris dans sa propre vapeur garde un contour lisse */ // plus notre point est loin de l'echantillon du jour, moins il compte
    // un pixel que l'avion ou une trainee vient de quitter n'a pas de passe utilisable : l'alpha de l'historique dit qui l'occupait
    float ha=textureLod(uHist,h,0.).a; if((t0>.9&&(ha<.70||(ha<.97&&fx<.05)))||(t1<.65&&ha>.70)){ k=0.; c=mix(c,m,.6); } r=mix(c,pc,max(k,0.)); }
  o=vec4(sain(max(itm(rg(r)),vec3(0.))/ex),tc>.9&&fc>.04?.80:tc); oV=vec4(vc,max(ob/max(sw,1e-4),t0<.65?.03:0.),1.); }`; // pour le flou de mouvement : la vitesse, et la part du pixel couverte par un avion ou un missile

// Halo d'objectif. Ce qui depasse le blanc de l'image se diffuse sur huit echelles, comme dans un vrai verre : un coeur serre, une queue
// tres large et un peu chaude. Couleurs en unites d'affichage (exposition comprise) ; l'alpha garde la luminance de la scene, sans seuil.
const FS_DOWN = HEAD + `uniform float uNight;
` + EXPO + `in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uFirst; vec4 S(vec2 q){ vec4 c=textureLod(uSrc,vUv+q*uTexel,0.); float s=c.r+c.g+c.b; return s>=0.&&s<6e4?c:vec4(0.); }
void main(){ vec4 a=S(vec2(-2,-2)),b=S(vec2(0,-2)),c=S(vec2(2,-2)),d=S(vec2(-2,0)),e=S(vec2(0)),f=S(vec2(2,0)),g=S(vec2(-2,2)),h=S(vec2(0,2)),i=S(vec2(2,2)),j=S(vec2(-1,-1)),k=S(vec2(1,-1)),l=S(vec2(-1,1)),m=S(vec2(1,1)); vec4 G[5]=vec4[5]((j+k+l+m)*.25,(a+b+d+e)*.25,(b+c+e+f)*.25,(d+e+g+h)*.25,(e+f+h+i)*.25);
  if(uFirst>.5){ float ex=expo(),L=0.; vec3 s=vec3(0.); float w=0.; for(int n=0;n<5;n++){ float p=n==0?.5:.125; vec3 q=G[n].rgb; L+=min(dot(q,vec3(.25,.6,.15)),60.)*p; q=min(q*ex,vec3(240.)); float mx=max(q.r,max(q.g,q.b)),z=p/(1.+mx*.06); s+=q*smoothstep(.45,2.2,mx)*z; w+=z; } o=vec4(s/w,L); } else o=G[0]*.5+(G[1]+G[2]+G[3]+G[4])*.125; }`;
const FS_UP = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform sampler2D uAdd; uniform vec2 uTexel; uniform vec4 uW; uniform vec3 uWs; void main(){ vec4 s=vec4(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.); s+=textureLod(uSrc,vUv+vec2(x,y)*uTexel,0.)*w; } s/=16.; vec4 a=textureLod(uAdd,vUv,0.); o=vec4(a.rgb*uW.rgb+s.rgb*uWs,mix(s.a,a.a,uW.a)); }`;
// Raie horizontale des objectifs anamorphiques : seuls les points tres brillants en laissent une (soleil, tuyeres, explosions).
const FS_RAIE = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform vec2 uPas; uniform float uSeuil; void main(){ vec3 s=vec3(0.); for(int i=0;i<6;i++){ float x=float(i)-2.5; vec3 c=textureLod(uSrc,vUv+uPas*x,0.).rgb; if(uSeuil>0.){ float m=max(c.r,max(c.g,c.b)); c*=max(m-uSeuil,0.)/max(m,1e-3); } s+=c*exp(-x*x*.16); } o=vec4(s/3.93,1.); }`;
const FS_EXP = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform sampler2D uOld; uniform float uDt; uniform float uReset; void main(){ float s=0.,w=0.; for(int j=0;j<5;j++)for(int i=0;i<7;i++){ vec2 q=(vec2(i,j)+.5)/vec2(7.,5.); float l=textureLod(uSrc,q,0.).a; float k=1.-.55*length(q-.5); s+=log2(max(l,1e-4))*k; w+=k; } float t=s/w; if(!(t>-20.&&t<20.)) t=-2.15; float a=textureLod(uOld,vec2(.5),0.).r; if(!(a>-20.&&a<20.)) a=t; float r=t>a?2.6:1.3; a=uReset>.5?t:mix(a,t,1.-exp(-r*uDt)); o=vec4(a); }`;

const FS_FINAL = HEAD + NOISE + `uniform float uNight;
` + EXPO + `
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform sampler2D uBloom; uniform sampler2D uRaieT; uniform sampler2D uVel; uniform vec2 uTexel; uniform vec3 uGrade; uniform vec4 uOpt; uniform float uGr; uniform float uSat; uniform float uTime; uniform float uFrame; uniform float uMB; uniform float uMBo; uniform vec4 uSunS; uniform vec3 uSunCol; uniform vec4 uHz[2]; uniform sampler2D uNoise; uniform float uVig; uniform float uRed; uniform float uGrey; uniform float uWet; uniform float uAspect;
// uOpt : part de lumiere diffusee par le verre, raie, exposition locale, nettete
// Courbe filmique (ajustement de Stephen Hill), pied plus dense. Un tiers d'une version qui garde la teinte : les nuages dores ne virent pas au jaune.
vec3 aces(vec3 x){ x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x; vec3 a=x*(x+.0245786)-.000090537,b=x*(.983729*x+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
vec3 film(vec3 x){ vec3 a=aces(x); float l=max(dot(x,vec3(.2126,.7152,.0722)),1e-5),m=aces(vec3(l)).g; vec3 b=x*(m/l); float p=max(b.r,max(b.g,b.b)); if(p>1.) b=mix(vec3(m),b,(1.-m)/max(p-m,1e-4)); x=clamp(mix(a,b,.34),0.,1.); return mix(x*12.92,1.055*pow(max(x,vec3(1e-6)),vec3(.4166667))-.055,step(.0031308,x)); }
float mxc(vec3 c){ return max(c.r,max(c.g,c.b)); }
void main(){ vec2 uv=vUv;
  // air brulant derriere les tuyeres
  for(int i=0;i<2;i++){ vec4 z=uHz[i]; if(z.w>.001){ vec2 q=(uv-z.xy)*vec2(uAspect,1.)/z.z; float m=exp(-dot(q,q)*2.2)*z.w; if(m>.02){ vec2 k=q*z.z; vec2 n=vec2(textureLod(uNoise,k*2.3+vec2(.1,-uTime*1.3),0.).r,textureLod(uNoise,k*2.3+vec2(.6,-uTime*1.5),0.).r)-.5; uv+=n*m*.0055; } } }
  if(uWet>.003){ // gouttelettes en sortie de nuage
    vec2 g=vUv*vec2(uAspect,1.)*11.; vec2 id=floor(g); vec2 r=h22(id+floor(uTime*.7+h12(id)*4.)); float life=fract(uTime*.7+h12(id)*4.); vec2 f=fract(g)-.5-(r-.5)*.5+vec2(0.,life*.35-.15); float a=length(f*vec2(1.,.8)); float s=.05+.13*r.x; float m=smoothstep(s,s*.3,a)*step(r.y,uWet*.8)*(1.-life); uv-=f*m*.16; }
  vec3 c; float ex=expo();
  #if MBN>0
  // flou de mouvement : chaque pixel s'etire selon sa propre vitesse (decor, nuage, avion, missile), sans melanger l'objet et le fond.
  // Un objet rapide deborde sur le fond : on prend sa vitesse alentour, et chaque echantillon ne compte que s'il nous atteint.
  // V.b : part du pixel couverte par un objet. Sur le bord d'un avion, le fond est floute a part, puis remis dessous : le contour reste lisse.
  vec4 V=textureLod(uVel,uv,0.); float ob=step(.5,V.b),n=ign(gl_FragCoord.xy,mod(uFrame,16.)); vec2 as=vec2(uAspect,1.),v0=V.rg*uMB*(ob>.5?uMBo:1.),v=v0; float l0=length(v0*as); if(ob<.5) for(int i=0;i<4;i++){ float a=(float(i)+n)*1.5707963; vec4 w=textureLod(uVel,uv+vec2(cos(a),sin(a))/as*.013,0.); w.rg*=uMB; if(w.b>.5&&dot(w.rg*as,w.rg*as)>dot(v*as,v*as)*1.6) v=w.rg; } float L=length(v*as); if(L>.032){ v*=.032/L; L=.032; }
  vec3 c0=textureLod(uSrc,uv,0.).rgb; float m0=ob<.5?1.-smoothstep(.15,.5,V.b):1.; vec4 s=vec4(c0,1.)*(ob<.5&&V.b>.02?.03:1.); if(L>.0008) for(int i=0;i<MBN;i++){ float f=(float(i)+n)/float(MBN)-.5; vec2 q=uv+v*f; vec4 g=textureLod(uVel,q,0.); float k=length(g.rg*uMB*as)*.5,w=abs(step(ob<.5?.02:.5,g.b)-ob)>.5?0.:max(sat(l0/L),sat((k-abs(f)*L)/(.12*L)+1.)); s+=vec4(textureLod(uSrc,q,0.).rgb*w,w); } c=mix(c0,s.rgb/s.a,m0);
  { float kn=uOpt.w*mix(1.,.30,smoothstep(.0008,.005,L))*(1.-smoothstep(.006,.015,L))*(V.b<.02||V.b>.98?1.:0.);
  #else
  c=textureLod(uSrc,uv,0.).rgb; { float kn=uOpt.w;
  #endif
  // nettete : le contraste local dose la force, un bord deja franc n'est pas souligne (principe de RCAS)
  #define TT(q) (min(textureLod(uSrc,uv+q*uTexel,0.).rgb,vec3(3e3))*ex)
  vec3 a=TT(vec2(1.,0.)),b=TT(vec2(-1.,0.)),d=TT(vec2(0.,1.)),e=TT(vec2(0.,-1.)),z=c*ex; a/=1.+a; b/=1.+b; d/=1.+d; e/=1.+e; z/=1.+z; vec3 mn=min(min(a,b),min(d,e)),mx=max(max(a,b),max(d,e)),h0=min(mn,z)/max(4.*mx,vec3(1e-4)),h1=(1.-max(mx,z))/min(4.*mn-4.,vec3(-1e-4)),lb=max(-h0,h1); float lob=max(-.1875,min(max(lb.r,max(lb.g,lb.b)),0.))*kn; z=clamp((lob*(a+b+d+e)+z)/(4.*lob+1.),vec3(0.),vec3(.9998)); c=z/(1.-z)/ex; }
  vec4 bl=textureLod(uBloom,uv,0.); vec3 x=c*ex; x=x*(1.-uOpt.x*smoothstep(.45,2.2,mxc(x)))+bl.rgb*uOpt.x+textureLod(uRaieT,uv,0.).rgb*vec3(.60,.78,1.)*uOpt.y;
  // reflets d'objectif, seulement quand le soleil est visible
  if(uSunS.w>.002){ vec2 sp=uSunS.xy; vec2 ax=.5-sp; vec3 fl=vec3(0.); for(int i=0;i<5;i++){ float k=float(i)*.42+.35; vec2 p=(vUv-(sp+ax*k*1.6))*vec2(uAspect,1.); float r=.018+.034*fract(float(i)*.618+.2); float dd=length(p); fl+=mix(vec3(.9,.5,.25),vec3(.25,.6,.8),fract(float(i)*.37))*smoothstep(r,r*.82,dd)*(.35+.65*smoothstep(0.,r,dd))*.006; } x+=fl*uSunCol*uSunS.w*ex; }
  // exposition locale : l'oeil et les bons capteurs ne traitent pas tout le champ pareil. Ciel un peu retenu, vallee un peu ouverte.
  { float l=log2(max(bl.a*ex,1e-3)/.30); x*=exp2(-uOpt.z*(max(l,0.)-.62*max(-l,0.))); }
  vec2 w=vUv-.5; float vg=1.-dot(w,w)*uVig; x*=vg;
  float hl=mxc(x); c=film(x*.90); float lm=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(lm),c,1.05*uSat),vec3(0.)); c*=mix(uGrade,vec3(1.),smoothstep(.05,.75,lm)); c+=vec3(-.003,.001,.006)*(1.-smoothstep(0.,.30,lm));
  c=mix(c,vec3(dot(c,vec3(.3,.59,.11))),uGrey); float ed=smoothstep(.25,.95,length(w)*1.35); float er=smoothstep(.56,1.02,length(w)*1.35); c=mix(c,c*vec3(1.,.25,.18)+vec3(.20,.0,.0)*er,uRed*er); c*=1.-uGrey*.75*ed;
  c=clamp(c,0.,1.);
  #if HDRO==1
  c*=pow(1.+4.2*pow(sat(log2(max(hl,1e-4)*.36)/4.6),1.2),.4167); // jusqu'a cinq fois le blanc : soleil, reflets, neige, flammes
  #endif
  float g=h12(gl_FragCoord.xy+fract(uTime)*917.)-.5; c+=g*mix(.0045,.020-.012*lm,uGr); o=vec4(c,1.); }`;

// diffusion du verre, du plus serre au plus large : part et teinte de chaque echelle
const HALO = [[.20, 1, 1, 1], [.19, 1, 1, 1], [.18, 1.01, 1, .99], [.16, 1.03, 1, .96], [.13, 1.07, 1, .92], [.08, 1.12, .99, .86], [.06, 1.16, .98, .80]];

export class Post {
  constructor(r, q) {
    this.r = r; this.q = q; const V2 = () => ({ value: new THREE.Vector2() }), N = () => ({ value: null }), T = V2(); this.uTexel = T; this.uIn = V2(); this.uJit = V2(); this.uVPn = { value: new THREE.Matrix4() }; this.uHeroM = { value: new THREE.Matrix4() }; this.uObj = { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, 0, 1)) }; this.uExp = U.uExp; this.uExpT = U.uExpT;
    const D = pick('uNear', 'uFar', 'uRay', 'uCam', 'uCamD'), X = { uExpT: this.uExpT, uExp: this.uExp, ...pick('uNight') };
    this.pComp = new Pass(FS_COMP, { uCol: N(), uGb: N(), uVPn: this.uVPn, uDepth: N(), uCl: N(), uClD: N(), uLo: N(), uLoR: V2(), ...D, ...pick('uSkyLut', 'uSunDir', 'uSunCol', 'uNight', 'uFog', 'uTime', 'uNoise', 'uWind', 'uCloud', 'uShape', 'uDetail', 'uWeather', 'uNu', 'uClair', 'uTrou', 'uTrouD', 'uSil', 'uSilC', 'uImm', 'uFrame', 'uVoile', 'uSunHi', 'uCloudSh', 'uCloudShC', 'uEnvF', 'uHLo', 'uGlobL', 'uFwd') }, { IMM: q.imm || 8, CTC: q.ctc, AOS: q.aos, SSRN: q.ssr, RSTEPS: q.refl });
    this.pTAA = new Pass(FS_TAA, { uCl: N(), uClD: N(), uCur: N(), uTag: N(), uGb: N(), uDepth: N(), uHist: N(), uTexel: T, uIn: this.uIn, uJit: this.uJit, uKeep: { value: 0.92 }, uVPn: this.uVPn, uHeroM: this.uHeroM, uObj: this.uObj, ...X, ...pick('uPrevVP'), ...D });
    this.pD = new Pass(FS_DOWN, { uSrc: N(), uTexel: V2(), uFirst: { value: 0 }, ...X });
    this.pU = new Pass(FS_UP, { uSrc: N(), uAdd: N(), uTexel: V2(), uW: { value: new THREE.Vector4() }, uWs: { value: new THREE.Vector3() } });
    this.pR = new Pass(FS_RAIE, { uSrc: N(), uPas: V2(), uSeuil: { value: 0 } }); this.noir = rt(1, 1); r.setRenderTarget(this.noir); r.setClearColor(0, 1); r.clear(true, false, false);
    this.exp = [0, 1].map(() => rt(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })); this.uExpT.value = this.exp[0].texture; this.pE = new Pass(FS_EXP, { uSrc: N(), uOld: N(), uDt: { value: 0.016 }, uReset: { value: 1 } });
    this.hz = [new THREE.Vector4(), new THREE.Vector4()];
    this.pF = new Pass(FS_FINAL, { uSrc: N(), uBloom: N(), uRaieT: N(), uVel: N(), uTexel: T, uGrade: { value: new THREE.Vector3(1, 1, 1) }, uOpt: { value: new THREE.Vector4(0.22, 0.06, 0.16, 0.7) }, uSat: { value: 1 }, uMB: { value: 0.24 }, uMBo: { value: 0.2 }, uSunS: { value: new THREE.Vector4() }, uHz: { value: this.hz }, uVig: { value: 0.62 }, uGr: { value: 1 }, uRed: { value: 0 }, uGrey: { value: 0 }, uWet: { value: 0 }, uAspect: { value: 1 }, ...X, ...pick('uTime', 'uFrame', 'uSunCol', 'uNoise') }, { MBN: q.mbTaps, HDRO: q.hdr ? 1 : 0 });
  }
  // w, h : image interne ; W, H : ecran. Quand seule l'image interne change, l'historique, a la taille de l'ecran, reste valable.
  size(w, h, W, H) {
    const jette = L => { for (const t of L) if (t) { t.depthTexture && t.depthTexture.dispose(); t.dispose(); } }, neuf = W !== this.W || H !== this.H; jette([this.A, this.B]);
    const dt = new THREE.DepthTexture(w, h, THREE.FloatType); dt.minFilter = dt.magFilter = THREE.NearestFilter; this.A = rt(w, h, { count: 2, depthBuffer: true, depthTexture: dt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.B = rt(w, h); this.uIn.value.set(w, h); this.w = w; this.h = h; if (!neuf) return;
    jette([this.h0, this.h1, ...(this.bl || []), ...(this.bu || []), ...(this.ra || [])]); this.W = W; this.H = H;
    [this.h0, this.h1] = [0, 1].map(() => { const t = rt(W, H, { count: 2 }), v = t.textures[1]; v.minFilter = v.magFilter = THREE.NearestFilter; return t; }); this.uTexel.value.set(1 / W, 1 / H); this.pF.u.uAspect.value = W / H; this.i = 0; this.fresh = 2;
    this.bl = []; this.bu = []; let a = W >> 1, b = H >> 1; for (let i = 0; i < this.q.bloom; i++) { this.bl.push(rt(a, b)); if (i < this.q.bloom - 1) this.bu.push(rt(a, b)); a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); }
    this.ra = this.q.raie ? [0, 1, 2].map(() => rt(W >> 4, H >> 2)) : [];
  }
  composite(cl) { const u = this.pComp.u; u.uCol.value = this.A.textures[0]; u.uGb.value = this.A.textures[1]; u.uDepth.value = this.A.depthTexture; u.uCl.value = cl.out.textures[0]; u.uClD.value = cl.out.textures[1]; u.uLo.value = cl.lo.texture; u.uLoR.value.set(cl.lo.width, cl.lo.height); this.pComp.render(this.r, this.B); this.pTAA.u.uCl.value = u.uCl.value; this.pTAA.u.uClD.value = u.uClD.value; }
  finish() {
    const r = this.r, a = this.i ? this.h1 : this.h0, b = this.i ? this.h0 : this.h1; this.i ^= 1; const t = this.pTAA.u, eo = this.ei ? this.exp[1] : this.exp[0], en = this.ei ? this.exp[0] : this.exp[1]; this.ei = !this.ei; this.uExpT.value = eo.texture;
    t.uCur.value = this.B.texture; t.uTag.value = this.A.texture; t.uDepth.value = this.A.depthTexture; t.uHist.value = a.texture; t.uGb.value = this.A.textures[1]; if (this.fresh > 0) { this.fresh--; this.nH = 0; } else this.nH = Math.min((this.nH || 0) + 1, 60); t.uKeep.value = Math.min(0.92, this.nH / (this.nH + 1)); /* apres une coupe : simple moyenne des premieres images */ this.pTAA.render(r, b);
    let src = b; const d = this.pD.u, L = this.bl, n = L.length; L.forEach((x, i) => { d.uSrc.value = src.texture; d.uTexel.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i === 0 ? 1 : 0; this.pD.render(r, x); src = x; });
    const up = this.pU.u, w = i => HALO[i]; let s = L[n - 1]; for (let i = n - 2; i >= 0; i--) { const k = w(i), z = w(i + 1); up.uSrc.value = s.texture; up.uAdd.value = L[i].texture; up.uTexel.value.set(1 / s.width, 1 / s.height); up.uW.value.set(k[0] * k[1], k[0] * k[2], k[0] * k[3], i > 4 || i === n - 2 ? 1 : 0); if (i === n - 2) up.uWs.value.set(z[0] * z[1], z[0] * z[2], z[0] * z[3]); else up.uWs.value.set(1, 1, 1); this.pU.render(r, this.bu[i]); s = this.bu[i]; }
    let raie = this.noir; if (this.ra.length) { const R = this.ra, u = this.pR.u, go = (de, vers, pas, seuil) => { u.uSrc.value = de.texture; u.uPas.value.set(pas / de.width, 0); u.uSeuil.value = seuil; this.pR.render(r, vers); }; go(L[1], R[0], 1.6, 5); go(R[0], R[1], 1.3, 0); go(R[1], R[2], 3.4, 0); go(R[2], R[1], 8.5, 0); raie = R[1]; }
    const e = this.pE.u; e.uSrc.value = L[Math.min(3, n - 1)].texture; e.uOld.value = eo.texture; this.pE.render(r, en); e.uReset.value = 0; this.uExpT.value = en.texture;
    const f = this.pF.u; f.uSrc.value = b.texture; f.uBloom.value = s.texture; f.uRaieT.value = raie.texture; f.uVel.value = b.textures[1]; this.pF.render(r, null);
  }
  resetExposure() { this.pE.u.uReset.value = 1; }
}
