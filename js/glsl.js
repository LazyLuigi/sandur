// Morceaux de GLSL partages.
export const HEAD = `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DArray;
#define PI 3.14159265359
#define sat(x) clamp(x,0.,1.)
`;

export const NOISE = `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float ign(vec2 p,float f){ p+=f*5.588238; return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

// Ciel : table azimut relatif au soleil / hauteur, courbe pres de l'horizon.
export const SKY = `
uniform sampler2D uSkyLut; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uNight;
vec2 skyUv(vec3 d){ float el=asin(clamp(d.y,-1.,1.)); float v=.5+.5*sign(el)*sqrt(abs(el)/(PI*.5)); float a=atan(d.z,d.x)-atan(uSunDir.z,uSunDir.x); return vec2(fract(a/(2.*PI)),v); }
vec3 skyCol(vec3 d){ vec2 u=skyUv(d); return textureLod(uSkyLut,vec2(u.x,clamp(u.y,.004,.996)),0.).rgb; }
float hg(float c,float g){ float g2=g*g; return (1.-g2)/(4.*PI*pow(max(1.+g2-2.*g*c,1e-3),1.5)); }
`;

// Brume : exponentielle en altitude, plus diffusion de Rayleigh.
export const FOG = `
uniform vec4 uFog;
float optDepth(float y0,float y1,float d,float H){ float dy=y1-y0; float a=exp(-max(y0,0.)/H); if(abs(dy)<1.) return a*d; return H*(a-exp(-max(y1,0.)/H))/dy*d; }
// uFog.z : distance ou la brume s'installe ; devant, le sol garde ses noirs
vec3 fogTr(vec3 o,vec3 p,float d){ float h=uFog.x*optDepth(o.y,p.y,d,uFog.y)*d/(d+uFog.z+.01); float r=optDepth(o.y,p.y,d,8000.); return exp(-(vec3(h)+vec3(5.8e-6,13.5e-6,33.1e-6)*r*.55)); }
vec3 fogIn(vec3 rd){ vec3 q=normalize(vec3(rd.x,max(rd.y,0.)*.6+.035,rd.z)); return skyCol(q); }
`;

// Sillage : l'avion ouvre une tranchee dans les nuages, aux bords releves, qui s'elargit puis se referme.
export const SILL = `
#define SIL 1
uniform vec4 uSil[14]; uniform vec4 uSilC;
`;

// Nuages : densite commune au rendu, aux ombres et aux reflets. Une carte meteo donne la nappe et les tours, un bruit 3D les sculpte,
// un champ de bulles creuse les choux-fleurs. L'argument l est le log2 de la taille d'un pixel en metres : il choisit les niveaux de detail.
export const CLOUD = `
uniform sampler3D uShape; uniform sampler3D uDetail; uniform sampler2D uWeather; uniform vec3 uWind; uniform vec4 uCloud; uniform vec4 uNu; uniform vec4 uClair; uniform vec4 uTrou[2]; uniform vec4 uTrouD;
const float WT=52000.;
// trou qu'un avion vient de percer : la couche s'ecarte autour de l'axe de la lumiere, le bruit des nuages en dechire le bord
float gTr=1.; // 1 loin de tout trou ; en dessous, la marche raccourcit ses pas pour ne pas sauter par-dessus le bord
float trou(vec3 p){ if(uTrou[0].w+uTrou[1].w<=0.) return 1.; float k=1.; for(int i=0;i<2;i++){ vec4 a=uTrou[i]; if(a.w>0.){ vec3 r=p+uWind-a.xyz; r-=uTrouD.xyz*dot(r,uTrouD.xyz); k*=smoothstep(.55,1.15,length(r)/a.w); } } gTr=k; return k; }
#ifdef SIL
// des tourbillons dechirent les bords : le rayon est bouscule par le meme champ de bulles que les nuages
float sillage(vec3 q){ vec3 e=q-uSilC.xyz; if(dot(e,e)>uSilC.w*uSilC.w) return 0.; float m=-1.,g=9.; for(int i=0;i<13;i++){ vec4 a=uSil[i],b=uSil[i+1]; if(b.w<=0.) break; vec3 pa=q-a.xyz,ba=b.xyz-a.xyz; float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-3),0.,1.); vec3 r=pa-ba*h; r.y*=1.22; float R=max(mix(a.w,b.w,h),.5),k=1.-length(r)/R; if(k>m){ m=k; g=R; } } if(m<-.95) return 0.;
  float n=textureLod(uDetail,q/(g*7.5),1.).r*.62+textureLod(uDetail,q.zxy/(g*2.6)+.3,1.).r*.38-.5; m+=n*1.15; return smoothstep(-.05,.40,m)*1.7-.17*smoothstep(-.80,-.25,m)*smoothstep(.05,-.18,m); }
#define SILLAGE(q) sillage(q)
#else
#define SILLAGE(q) 0.
#endif
float remap(float x,float a,float b,float c,float d){ return c+(x-a)*(d-c)/(b-a); }
vec4 weather(vec2 xz){ vec4 w=textureLod(uWeather,(xz+uWind.xz)/WT,0.); vec2 q=(xz-vec2(1500.,3600.))/vec2(6200.,7600.); float e=exp(-dot(q,q)); e*=uNu.z; w.r-=.24*e; w.g*=1.-.85*e; if(uClair.z>0.) w.g*=1.-uClair.z*(1.-smoothstep(uClair.w*.36,uClair.w,length(xz-uClair.xy))); return w; } // uNu.z : 1 au-dessus de l'ile, ou la couche s'eclaircit ; 0 en haute altitude
// couverture : une nappe basse aux cellules bombees, des tours qui s'effilent
float couv(vec3 p,out float h){
  h=(p.y-uCloud.x)/(uCloud.y-uCloud.x); if(h<=0.||h>=1.) return 0.; vec4 w=weather(p.xz); float y=p.y-uCloud.x;
  float cd=sat((w.r+uCloud.z-1.)*3.4),ep=uNu.x*(.30+.70*w.b)*(.45+.55*cd); float n=cd*mix(.86,1.12,w.b)*sat((1.-y/ep)*1.7);
  float bl=w.g*uNu.y,t=0.; if(bl>.015){ // la tour se deporte avec l'altitude : ses lobes debordent d'un cote puis de l'autre, jamais un cylindre
    float dv=smoothstep(250.,1500.,y)*(1.-.55*h); vec4 v=weather(p.xz+dv*vec2(sin(y*.0019+w.a*5.)*620.+sin(y*.0047)*230.,cos(y*.0023+w.a*4.)*620.+cos(y*.0053)*230.)); bl=max(bl*.80,min(v.g*uNu.y,bl*1.5+.10)); float ht=mix(.60,1.,w.a)*mix(.74,1.10,v.b)*pow(sat((bl-.02)/.86),.62); t=smoothstep(.0,.66,bl)*pow(sat((1.-h/max(ht,1e-3))*1.35),.62)*1.16; }
  return max(n,t)*smoothstep(0.,55.,y)*trou(p);
}
float forme(vec3 p,float l){ vec3 q=p+uWind; float a=textureLod(uShape,q/vec3(4300.,3700.,4300.),l-5.1).r,b=textureLod(uShape,q.zxy/1370.+.37,l-3.4).r; return clamp((a*.66+b*.34-.5)*1.32+.5,0.,1.); }
float cloudBase(vec3 p,float l,out float h){ float C=couv(p,h); if(C<=.01) return 0.; return sat((forme(p,l)-1.+C)*2.1); }
float gBos=.5,gMg=1.,gFin=.5; // bosses et grain fin du dernier point lu ; marge avant la surface
const mat3 ROT=mat3(.36,.48,-.80,-.80,.60,0.,.48,.64,.60);
float cloudDens(vec3 p,float l){ float h; gTr=1.; float C=couv(p,h); gMg=gTr<.999?.16:p.y-uCloud.x<64.?mix(.16,1.,smoothstep(1.2,3.,l)):1.; /* la base s'amincit vers le bas : a grands pas, un rayon sur deux passait au travers et le bord des trouees se piquetait */ if(C<=.01) return 0.; float d=forme(p,l)-1.+C,sl=SILLAGE(p+uWind); d-=sl>0.?sl:sl*smoothstep(.02,.20,d); gMg=sl>0.?min(-d,.07):gTr<.999?min(-d,.16):-d; if(d<=0.) return 0.; d=min(d*2.1,1.);
  vec3 q=p+uWind+uWind.y*vec3(4.7,.25,2.); float e=textureLod(uDetail,q/930.,l-2.9).r; gFin=.5; if(l<5.6){ float k=mix(.46,.34,sat(l*.5)),f=textureLod(uDetail,ROT*q/217.,l-.8).r; gFin=f; e=mix(e,f,k); } if(l<2.2){ float f=textureLod(uDetail,ROT*q.zxy/53.,l+1.2).r; gFin=mix(gFin,f,.42); e=mix(e,f,mix(.22,.08,sat(l*.45))); }
  gBos=e; float m=mix(1.-e,e,smoothstep(0.,.05,h)); m=e; float k=(1.-m)*mix(.86,.34,sat(d*1.35)); d=remap(d,k,1.,0.,1.); return sat(d*mix(2.2,5.2,smoothstep(-.45,1.5,l))); } // vu de tout pres, un bord de nuage est flou
`;

// Ombre projetee des nuages, du relief et de l'avion.
export const SHADOW = `
uniform sampler2D uCloudSh; uniform vec3 uCloudShC;
float cloudShadow(vec3 p){ vec2 q=p.xz-uSunDir.xz/max(uSunDir.y,.05)*p.y; vec2 u=(q-uCloudShC.xy)*uCloudShC.z+.5; float s=textureLod(uCloudSh,u,0.).r; vec2 e=abs(u-.5)*2.; s=mix(s,.55,smoothstep(.86,1.,max(e.x,e.y))); return mix(s,1.,smoothstep(1150.,2700.,p.y)); }
`;

// Lumiere par l'image : le ciel, les nuages et le sol autour de la camera sont captures en HDR a chaque instant, puis filtres (sky.js).
// Tranches 0 a 6 : reflet selon la rugosite. Tranche 7 : eclairement diffus.
export const ENV = `
uniform sampler3D uEnvF;
vec2 envUv(vec3 d){ return vec2(atan(d.z,d.x)/(2.*PI),acos(clamp(d.y,-1.,1.))/PI); }
vec3 envMap(vec3 d,float ro){ return textureLod(uEnvF,vec3(envUv(d),(.5+6.*pow(sat((ro-.05)/.95),.8))/8.),0.).rgb; }
vec3 envDiff(vec3 n){ return textureLod(uEnvF,vec3(envUv(n),.9375),0.).rgb; }
`;

// Modele de matiere commun a tout ce qui est dessine : microfacettes GGX, masquage de Smith correle en hauteur, Fresnel de Schlick,
// energie rendue par les rebonds multiples entre microfacettes. al : couleur diffuse, f0 : reflet de face, ro : rugosite.
export const BRDF = `
float ggx(float nh,float a){ float a2=a*a,d=(nh*a2-nh)*nh+1.; return a2/(PI*d*d+1e-7); }
float smithV(float nl,float nv,float a){ float a2=a*a; return .5/(nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2)+1e-5); }
vec3 fres(vec3 f0,float c){ return f0+(1.-f0)*pow(1.-sat(c),5.); }
vec2 envBrdf(float r,float nv){ vec4 c0=vec4(-1.,-.0275,-.572,.022),c1=vec4(1.,.0425,1.04,-.04); vec4 q=r*c0+c1; float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
vec3 soleil(vec3 al,vec3 f0,float ro,vec3 N,vec3 V,float nl,vec2 eb){ float nv=max(dot(N,V),.03),a=max(ro*ro,.012); vec3 H=normalize(V+uSunDir),F=fres(f0,dot(H,V)); vec3 s=F*(ggx(sat(dot(N,H)),a)*smithV(nl,nv,a)*PI)*(1.+f0*(1./max(eb.x+eb.y,.05)-1.)); return (al*(1.-F)+s)*nl; }
// lumiere de l'image : rend la part diffuse, et le poids du reflet dans fs
vec3 image(vec3 al,vec3 f0,vec2 eb,out vec3 fs){ fs=f0*eb.x+eb.y; float em=1.-(eb.x+eb.y); vec3 fa=f0+(1.-f0)/21.,fm=fs*fa/(1.-em*fa); return fm*em+al*(1.-fs-fm*em); }
float occSpec(float nv,float ao,float ro){ return sat(pow(nv+ao,exp2(-16.*ro-1.))-1.+ao); }
`;

// Tampon de surface : normale, rugosite et part de lumiere directe, poids du reflet laisse a la composition.
export const GBUF = `
vec2 octa(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); vec2 p=n.xz; if(n.y<0.) p=(1.-abs(p.yx))*vec2(p.x>=0.?1.:-1.,p.y>=0.?1.:-1.); return p; }
vec4 surface(vec3 N,float ro,vec3 dir,vec3 tot,float w){ float k=sat(dot(dir,vec3(.3,.59,.11))/max(dot(tot,vec3(.3,.59,.11)),1e-6)); return vec4(octa(N),floor(sat(ro)*63.+.5)+k*.96,w); }
`;
export const GLIRE = `
vec3 deOcta(vec2 p){ vec3 n=vec3(p.x,1.-abs(p.x)-abs(p.y),p.y); if(n.y<0.){ vec2 q=(1.-abs(n.zx))*vec2(n.x>=0.?1.:-1.,n.z>=0.?1.:-1.); n.x=q.x; n.z=q.y; } return normalize(n); }
`;

// Exposition de l'image, mesuree a l'image precedente (post.js). eclat() : ce qu'il faut a une source de lumiere pour garder le meme eclat
// apparent en plein jour, au couchant et la nuit. A placer apres une declaration de uNight.
export const EXPO = `
uniform sampler2D uExpT; uniform float uExp; float expo(){ float ev=textureLod(uExpT,vec2(.5),0.).r; return uNight>.5?uExp*exp2(clamp(-5.6-ev,-1.2,1.2)*.55):uExp*exp2(clamp(-2.15-ev,-1.5,1.4)*.62); }
float eclat(){ return pow(.5/max(expo(),.02),.72); }
`;

export const DEPTH = `
uniform float uNear; uniform float uFar; uniform vec3 uCam; uniform mat3 uRay; uniform vec3 uCamD;
float linZ(float d){ return 2.*uNear*uFar/(uFar+uNear-(d*2.-1.)*(uFar-uNear)); }
vec3 rayOf(vec2 uv){ return uRay*vec3(uv*2.-1.,1.); }           // direction monde, profondeur de vue = 1
vec3 relPos(vec2 uv,float d){ return rayOf(uv)*linZ(d); }       // position relative a la camera (precise au loin)
`;
