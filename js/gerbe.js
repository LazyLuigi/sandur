// Mur d'eau : ce qu'un avion souleve en passant vite au ras de l'eau. Deux lames s'ouvrent sous les ailes, un mur monte et se referme
// derriere lui, puis retombe en pluie et laisse une cicatrice d'ecume.
// Rien n'est simule : chaque paquet d'eau suit une trajectoire balistique freinee par l'air, et le shader la remonte (« d'ou vient l'eau qui
// serait ici, maintenant ? »). Le mur reste donc exact au ralenti, et ne coute rien quand personne ne vole bas.
// Forme, bruits et eclairage adaptes de jet-threejs-video, de M7mdt7 (https://github.com/M7mdt7/jet-threejs-video, licence MIT). La, un
// film d'un seul passage en ligne droite, calcule image par image ; ici, plusieurs avions, des routes quelconques, en direct.
/* Notice d'origine, a garder avec ce fichier, js/percee.js et la jupe de vapeur de js/fx.js :

MIT License

Copyright (c) 2026 M7mdt7

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import { THREE, Pass, VS_FULL, mat, rt, clamp, smooth, pick } from './core.js';
import { HEAD, NOISE, SKY, FOG, SHADOW, ENV, DEPTH } from './glsl.js';

const NP = 96, NV = 4, PAS = 34; // sommets gardes par route, valeurs par sommet, metres entre deux sommets

// Bruit 3D repetable. R : volutes, G : cellules, B : cellules fines, A : volutes fines
const FS_BRUIT = HEAD + `in vec2 vUv; out vec4 o; uniform float uZ;
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h(ivec3 p,int per,int s){ uvec3 q=uvec3(p+per)%uvec3(per); return vec3(pcg(q+uvec3(s*131,s*71,s*17)))/4294967295.; }
float perlin(vec3 x,int per,int s){ x*=float(per); ivec3 i=ivec3(floor(x)); vec3 f=fract(x),u=f*f*f*(f*(f*6.-15.)+10.); float r=0.; for(int k=0;k<8;k++){ ivec3 c=ivec3(k&1,(k>>1)&1,(k>>2)&1); vec3 g=normalize(h(i+c,per,s)*2.-1.+1e-4),w=mix(1.-u,u,vec3(c)); r+=dot(g,f-vec3(c))*w.x*w.y*w.z; } return r; }
float worley(vec3 x,int per,int s){ x*=float(per); ivec3 i=ivec3(floor(x)); vec3 f=fract(x); float d=9.; for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++)for(int c=-1;c<=1;c++){ vec3 q=vec3(a,b,c),e=q+h(i+ivec3(a,b,c),per,s)-f; d=min(d,dot(e,e)); } return 1.-min(sqrt(d),1.); }
float pf(vec3 p,int per,int s){ float a=.5,r=0.; for(int i=0;i<4;i++){ r+=a*perlin(p,per,s+i); a*=.52; per*=2; } return clamp(r*1.05+.5,0.,1.); }
float wf(vec3 p,int per,int s){ return worley(p,per,s)*.625+worley(p,per*2,s+1)*.25+worley(p,per*4,s+2)*.125; }
void main(){ vec3 p=vec3(vUv,uZ); o=vec4(pf(p,4,1),wf(p,5,7),wf(p,11,13),pf(p,9,23)); }`;

// Une route est une suite de sommets ; entre deux sommets, une tranche de mur. Les tranches se touchent sans se recouvrir : leurs
// coupes suivent le cap de l'avion a chaque sommet, le mur tourne donc avec lui.
const VOIE = `
uniform highp sampler2D uVoie; uniform float uTime;
#define VX(k,j) texelFetch(uVoie,ivec2(((k)%${NP})*${NV}+(j),r),0)
float porte(float t){ return (1.-exp(-2.7*max(t,0.)))/2.7; } // ce qu'il reste de la vitesse, freinee par l'air, une fois sommee
`;
const VS = HEAD + SKY + SHADOW + ENV + VOIE + `
in vec3 position; in vec2 iSeg; uniform mat4 projectionMatrix; uniform mat4 viewMatrix; uniform vec3 uCam; flat out vec3 vSo; flat out vec3 vCi;
flat out vec4 vA; flat out vec4 vB; flat out vec4 vN; flat out vec4 vS; flat out vec4 vD0; flat out vec4 vG0; flat out vec4 vD1; flat out vec4 vG1; flat out vec2 vE; out vec3 vP;
void main(){ int r=int(iSeg.x+.5),k=int(iSeg.y+.5); vec4 a=VX(k,0),b=VX(k+1,0),c=VX(k,1),d=VX(k+1,1); vD0=VX(k,2); vG0=VX(k,3); vD1=VX(k+1,2); vG1=VX(k+1,3);
  vSo=uSunCol*cloudShadow(a.xyz); vSo=mix(vSo,vec3(dot(vSo,vec3(.3,.59,.11))),.22); vCi=envDiff(vec3(0.,1.,0.)); vA=vec4(a.xyz-uCam,max(uTime-a.w,0.)); vB=vec4(b.xyz-uCam,max(uTime-b.w,0.)); vN=vec4(c.yz,d.yz); vS=vec4(c.x,d.x,c.w,d.w);
  float t=vA.w,f=porte(t),S=max(c.x,d.x); vE=vec2(8.+(150.*f+3.*min(t,5.))*sqrt(S),t>VIE?2.:min(5.+(238.*f)*(.30+.70*S),92.));
  vec2 R0=vec2(-c.z,c.y),R1=vec2(-d.z,d.y); vec3 p0=vA.xyz+vec3(R0.x,0.,R0.y)*position.z*vE.x,p1=vB.xyz+vec3(R1.x,0.,R1.y)*position.z*vE.x; vec3 p=mix(p0,p1,position.x); p.y+=mix(-2.5,vE.y,position.y); vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p+uCam,1.); }`;

const FS = HEAD + NOISE + SKY + FOG + SHADOW + ENV + VOIE + `
flat in vec4 vA; flat in vec4 vB; flat in vec4 vN; flat in vec4 vS; flat in vec4 vD0; flat in vec4 vG0; flat in vec4 vD1; flat in vec4 vG1; flat in vec2 vE; flat in vec3 vSo; flat in vec3 vCi; in vec3 vP; out vec4 o;
uniform sampler3D uBru; uniform sampler2D uLoD; uniform float uFrame; uniform vec3 uCam;
// les niveaux legers relisent un bruit deja lu au lieu d'aller chercher le grain le plus fin
#if DET>0
#define FIN(a,b) (a)
#else
#define FIN(a,b) (b)
#endif
float gLod=0.,gJeune=1.; vec4 n3(vec3 p,float m){ return textureLod(uBru,p,max(gLod+log2(m*BRU),0.)); } // m : frequence, en tours par metre
float sq(float x){ return x*x; }
void coupe(vec2 n,float c,vec2 d,inout float a,inout float b){ float e=dot(d,n); if(abs(e)<1e-6){ if(c>0.) b=-1.; return; } float t=c/e; if(e>0.) a=max(a,t); else b=min(b,t); }
// part de l'eau lancee qui passe ici. l, h : place dans la coupe ; c : angle des lames, force des lames, force du panache, rafale
float corps(float l,float h,float f,float ch,vec4 D,vec4 G,float g2,float fi,float S,out float s,out float ph){ vec2 q=vec2(l,max(h,0.)+ch)/max(f,.0008); s=length(q); ph=atan(q.x,q.y); float ap=abs(ph); vec4 c=mix(G,D,smoothstep(-.15,.15,ph));
  float lo=max(c.y*exp(-sq((ap-c.x)/.36)),c.z*exp(-sq(ph/.30))); lo=max(max(lo,.92*c.y*exp(-sq((ap-1.02)/.34))),.30*step(ap,1.62));
  float e=s/max(205.*lo*c.w*(.52+.72*g2)*(.55+.95*fi)*mix(.30,1.,S),1.); return smoothstep(1.06,.50,e)*(.42+.58*smoothstep(.12,.72,e))*mix(1.,gJeune,smoothstep(.70,1.05,ap)); }
void main(){ ivec2 px=ivec2(gl_FragCoord.xy)&1; vec3 rd=normalize(vP); vec2 rh=rd.xz; float zd=texelFetch(uLoD,ivec2(gl_FragCoord.xy),0).r; vec2 N0=vN.xy,N1=vN.zw,R0=vec2(-N0.y,N0.x),R1=vec2(-N1.y,N1.x);
  float a=.4,b=zd; coupe(N0,dot(vA.xz,N0),rh,a,b); coupe(-N1,-dot(vB.xz,N1),rh,a,b); float yb=min(vA.y,vB.y)-.5,yh=max(vA.y,vB.y)+vE.y;
  if(abs(rd.y)>1e-6){ float u=yb/rd.y,v=yh/rd.y; a=max(a,min(u,v)); b=min(b,max(u,v)); }
  for(int i=0;i<2;i++){ float s=i==0?1.:-1.; vec2 p=vA.xz+R0*vE.x*s,q=vB.xz+R1*vE.x*s,n=normalize(vec2(-(q-p).y,(q-p).x))*-s; coupe(n,dot(p,n),rh,a,b); }
  vec3 C=vec3(0.); float T=1.,mu=dot(rd,uSunDir),dm=0.; vec3 Pm=rd*max(a,0.); vec3 So=vSo,Ci=vCi; float P[4]; { float c=1.; for(int i=0;i<4;i++){ P[i]=mix(hg(mu,-.26*c),hg(mu,.80*c),.62); c*=.5; } }
  vec3 si=vec3(dot(uSunDir.xz,N0),dot(uSunDir.xz,R0),uSunDir.y); // le soleil, dans le repere de la route : devant, a droite, en haut
  if(b>a&&vA.w<VIE){ float L=b-a,st=max(.7+a*.007,L/(float(PASMAX)*2.1)),j=(float(px.y==0?px.x*2:3-px.x*2)+ign(floor(gl_FragCoord.xy*.5),mod(uFrame,32.)))*.25,z=a+min(st,L)*j,av=a,lim=-1.,lo0=log2(max(a*.0016*DIV,.03)),lo1=log2(max(a*.0016*DIV,st*.22)); // grands pas dans le vide ; a l'entree de l'eau on revient en arriere, puis on avance a petits pas : la face que l'on voit garde son detail
    for(int i=0;i<PASMAX;i++){ if(z>b||T<.06) break; vec3 p=rd*z; float zi=z; gLod=lo0; float e0=max(dot(p.xz-vA.xz,N0),0.),e1=max(dot(vB.xz-p.xz,N1),0.),m=e0/max(e0+e1,1e-4);
      float t=mix(vA.w,vB.w,m),S=mix(vS.x,vS.y,m),u=mix(vS.z,vS.w,m); t+=.052*(1.-exp(-1.3*t)); vec2 ax=normalize(mix(R0,R1,m)); float l=dot(p.xz-mix(vA.xz,vB.xz,m),ax),h=p.y-mix(vA.y,vB.y,m); vec4 D=mix(vD0,vD1,m),G=mix(vG0,vG1,m);
      // les nappes basses partent de cote sous la queue ; le mur, lui, se dresse un peu plus loin
      float tf=t-.045*(1.-smoothstep(.62,1.34,atan(abs(l),max(h,0.)+.22))),f=porte(tf),ch=3.8*(max(tf,0.)-f),d=0.,s=0.,ph=0.,l0=l,h0=h,g2=.5,fi=.5;
      // loin de toute eau, on passe sans lire un seul bruit : la forme seule, elargie de ce que les remous peuvent deplacer
      { float hb=max(h,0.)+ch,wa=min(t*16.,13.)*sat(h*.10+.12)*1.9+.6,ap=abs(atan(l,hb)); vec4 c=l>0.?D:G; c=max(c,vec4(0.)); float sa=wa/max(length(vec2(l,hb)),.5),lo=max(max(c.y,.4)*exp(-sq(max(abs(ap-c.x)-sa,0.)/.36)),max(D.z,G.z)*exp(-sq(max(ap-sa,0.)/.30))); lo=max(max(lo,.92*c.y*exp(-sq(max(abs(ap-1.02)-sa,0.)/.34))),.30); if(length(vec2(l,hb))-wa>205.*lo*max(c.w,max(D.w,G.w)*step(ap,.2+sa))*1.24*1.50*1.06*mix(.30,1.,S)*f&&(h>8.||abs(l)>2.4+30.*(1.-exp(-t*2.)))){ av=zi; z+=st*2.2; lim=-1.; continue; } }
      vec3 wq=vec3(u*.013,l*.016,h*.016-t*.05); vec4 w1=n3(wq+.21,.016),w2=n3(wq*2.3+.57,.037); float dil=1./pow(.26+f*3.1,1.7)*exp(-t*.13); gJeune=exp(-t*1.9);
      if(tf>0.){ float wa=min(t*16.,13.)*sat(h*.10+.12); l+=((w1.r-.5)*2.4+(w2.a-.5)*1.1)*wa; h+=((w1.a-.5)*2.+(w2.r-.5))*wa*.7; vec2 q=vec2(l,max(h,0.)+ch)/max(f,.0008); s=length(q); ph=atan(q.x,q.y); float co=ph>0.?.13:.61;
        g2=n3(vec3(u*.047,ph*.33+co,.71),.047).r; fi=n3(vec3(u*.115,ph*.95,.12+s*.0003),.115).r; d=corps(l,h,f,ch,D,G,g2,fi,S,s,ph)*dil*smoothstep(0.,.030,tf); }
      // l'eau bouillonne au ras de la surface
      { float w=1.6+22.*(1.-exp(-t*2.)),k=exp(-sq(sq(l0/w)))*exp(-pow(max(h0,0.)/(.15+(3.2+4.4*w1.r)*(1.-exp(-t*6.))),1.6))*smoothstep(0.,.026,t)*exp(-t*.55)*(.35+.65*S); d=max(d,k*(.45+.9*w2.g)*1.25); }
      // puis l'eau lourde retombe : des rideaux de pluie sous un mur qui se troue
      float vieux=smoothstep(.8,2.6,t); if(vieux>.01){ float ri=n3(vec3(u*.026,l0*.009,.3+h0*.0030+t*.040),.026).r*.62+FIN(n3(vec3(u*.088,l0*.022,.7+h0*.0055+t*.095),.088).a,w2.a)*.38,tr=.055*max(t-1.8,0.); d*=mix(1.,smoothstep(.39+tr*.55,.58+tr*.55,ri)*1.8+.03,vieux)*exp(-max(t-2.4,0.)*.16); }
      d*=smoothstep(VIE,VIE*.62,t)*mix(.25,1.,S)*step(.01,S)*step(-.4,h0)*mix(smoothstep(1.5,8.,zi),smoothstep(9.,60.,zi),smoothstep(.14,.40,t)); // l'eau d'un autre avion s'efface devant la camera : on garde toujours le sien sous les yeux
      if(d<.004){ if(zi<lim) z+=st; else { av=zi; z+=st*2.2; lim=-1.; } continue; } if(lim<0.){ lim=zi; if(zi-av>st*1.1){ z=av+st*(.25+.75*j); continue; } } z+=st; gLod=lo1; float dt=st;
      { // des filets lances en etoile, puis des volutes, etirees plus tard en rideaux
        float th=n3(vec3(u*.26,ph*2.6,s*.0042),.26).a*.55+FIN(n3(vec3(u*.72,ph*6.4,s*.0085),.72).a,w2.r)*.45; vec3 bq=vec3(u+t*2.,l,h-t*6.*exp(-t*.5)); float sc=mix(.075,.036,sat(t*.55)),bi=n3(bq*sc,sc).g*.60+FIN(n3(bq*sc*2.9+.3,sc*2.9).b,w2.b)*.40,hi=FIN(n3(bq*vec3(1.,1.,.36)*sc*15.+.1,sc*15.).a,w2.a);
        float n2=mix(th*1.12,bi,.26+.40*sat(t*.7))+(hi-.5)*.26,ed=sat(1.-d*.45),er=mix(.66,.36,sat(d*.8)),df=d*smoothstep(er-.11*ed,er+.22,n2)*1.9*(.35+1.3*hi); if(vieux>.01){ float fb=n3(vec3(u*.20,l*.045,h*.010+t*.155),.2).a*.6+FIN(n3(vec3(u*.55,l*.13,h*.024+t*.39),.55).b,w2.b)*.4; df=mix(df,d*smoothstep(.36,.66,fb)*2.1,vieux*.82); } d=mix(d*.8,df,smoothstep(6.,34.,zi))*.62; } // tout pres, la vitesse efface le detail
      if(d<.002) continue;
      // lumiere : ce que l'eau cache du soleil et du ciel, estime avec la meme forme, sans relire les bruits
      float od=0.,up,x,y; { float q=3.; for(int k=0;k<FIN(3,2);k++){ od+=corps(l+si.y*q,h+si.z*q,f,ch,D,G,g2,fi,S,x,y)*q; q*=FIN(2.6,3.9); } od*=dil*FIN(.42,.56); up=corps(l,h+9.,f,ch,D,G,g2,fi,S,x,y)*dil*5.; }
      float ao=exp(-up*.34),pl=mix(1.,.55+.9*smoothstep(.30,.70,w2.g),.6),ms=0.,aa=1.,bb=1.; for(int k=0;k<4;k++){ ms+=bb*P[k]*exp(-od*aa); aa*=.44; bb*=.58; } ms+=.034/(1.+.11*od); vec3 lu=So*4.4*ms*mix(1.,pl,.5)+Ci*(.34+.66*ao)*pl;
      float e=exp(-d*dt),w=T*(1.-e); C+=lu*w; dm+=zi*w; T*=e; }
    if(T<.06){ float k=1./(1.-T); C*=k; dm*=k; T=0.; } } // presque opaque : opaque
  // cicatrice d'ecume, posee sur l'eau que l'on voit
  float ec=0.; { vec3 p=rd*zd; float e0=dot(p.xz-vA.xz,N0),e1=dot(vB.xz-p.xz,N1); if(e0>=0.&&e1>0.){ float m=e0/max(e0+e1,1e-4),t=mix(vA.w,vB.w,m),S=mix(vS.x,vS.y,m),h=p.y-mix(vA.y,vB.y,m),l=dot(p.xz-mix(vA.xz,vB.xz,m),normalize(mix(R0,R1,m))),w=3.5+20.*(1.-exp(-t*1.1)); vec2 q=mod(p.xz+uCam.xz,4000.);
      if(abs(h)<3.&&abs(l)<w*1.5&&S>.01){ gLod=log2(max(zd*.0016*DIV/max(-rd.y,.12),.03)); float n=n3(vec3(q*.055,.5+t*.03),.055).g*.34+n3(vec3(q*.21,.2+t*.05),.21).g*.30+n3(vec3(q*.75,.7),.75).b*.20+n3(vec3(q*2.3,.4+t*.06),2.3).b*.16,cv=smoothstep(0.,.09,t)*mix(.86,.46,sat(t/3.5))*exp(-sq(sq(l/w)))*(.45+.55*S)*smoothstep(ECU,ECU*.5,t); ec=sat(smoothstep(1.-cv,1.42-cv*.8,n+.10)*1.1)*.92; } } }
  vec4 v=vec4(0.); if(1.-T>.0015||ec>.001){ vec3 De=vec3(.74,.79,.82)*(So*(.3+.7*uSunDir.y)+Ci); float w=1.-T; dm=w>.001?dm/w:min(zd,9000.); vec3 pf=uCam+rd*dm,tr=fogTr(uCam,pf,dm); C=C*tr+fogIn(rd)*(1.-tr)*w; vec3 tz=fogTr(uCam,uCam+rd*zd,zd); C+=T*ec*(De*tz+fogIn(rd)*(1.-tz)); T*=1.-ec; v=vec4(C,1.-T); }
  if(!(v.a>=.002)) discard; o=max(v,vec4(0.)); }`;

// Le mur est flou par nature : on le dessine a part, en plus petit, puis on le pose sur l'image. Chaque point choisit parmi ses quatre voisins
// ceux qui sont a sa distance : l'avion et les rochers gardent un bord net. Un voisin sur deux a retenu le plus proche, l'autre le plus loin.
const FS_BAS = HEAD + DEPTH + `in vec2 vUv; out vec4 o; uniform sampler2D uDepth; uniform vec2 uPas; void main(){ ivec2 p=ivec2(gl_FragCoord.xy); bool pres=((p.x+p.y)&1)==0; float m=pres?1.:0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ float d=textureLod(uDepth,vUv+uPas*vec2(i,j)*(pres?1.:.5),0.).r; m=pres?min(m,d):max(m,d); } o=vec4(m>=.9999999?6e4:min(length(relPos(vUv,m)),6e4)); }`;
const FS_POSE = HEAD + DEPTH + `in vec2 vUv; out vec4 o; uniform sampler2D uG; uniform sampler2D uLoD; uniform sampler2D uDepth; uniform vec2 uBasR;
float ecart(ivec2 q,float z){ float d=texelFetch(uLoD,clamp(q,ivec2(0),ivec2(uBasR)-1),0).r; return max(abs(d-z)/max(min(d,z),1.)-.22,0.); }
void main(){ vec2 p=vUv*uBasR,t=1./uBasR; vec4 c=.25*(textureLod(uG,(p+vec2(-.5,-.5))*t,0.)+textureLod(uG,(p+vec2(.5,-.5))*t,0.)+textureLod(uG,(p+vec2(-.5,.5))*t,0.)+textureLod(uG,(p+vec2(.5,.5))*t,0.)); if(c.a<.002) discard; // ce filtre pese autant les quatre points d'un bloc : leur grain s'annule
  float z=textureLod(uDepth,vUv,0.).r; z=z>=.9999999?6e4:min(length(relPos(vUv,z)),6e4); ivec2 a=ivec2(floor(p-.5)),j=ivec2(floor(p));
  if(ecart(a,z)+ecart(a+ivec2(1,0),z)+ecart(a+ivec2(0,1),z)+ecart(a+1,z)>0.){ vec2 f=fract(p); float w=0.; c=vec4(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=j+ivec2(x,y); float b=(x==0?1.:x<0?1.-f.x:f.x)*(y==0?1.:y<0?1.-f.y:f.y)+.002,e=b/(.03+ecart(q,z)); c+=e*texelFetch(uG,clamp(q,ivec2(0),ivec2(uBasR)-1),0); w+=e; } c/=w; } // au bord d'un avion ou d'un rocher
  o=c; }`;

// Grosses gouttes, lancees plus loin que la bruine : des traits fins qui accrochent le soleil. Meme balistique, calculee pour chaque goutte.
const GV = HEAD + SKY + FOG + SHADOW + ENV + VOIE + `
in vec3 position; uniform mat4 projectionMatrix; uniform mat4 viewMatrix; uniform vec3 uCam; uniform vec2 uRes; uniform vec4 uTet[VOIES]; uniform float uPxM; out vec2 vQ; flat out vec4 vC; out float vZ;
uvec4 pcg4(uvec4 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.w; v.y+=v.z*v.x; v.z+=v.x*v.y; v.w+=v.y*v.z; v^=v>>16u; v.x+=v.y*v.w; v.y+=v.z*v.x; v.z+=v.x*v.y; v.w+=v.y*v.z; return v; }
void main(){ uint id=uint(gl_InstanceID); int r=gl_InstanceID%VOIES; vec4 a1=vec4(pcg4(uvec4(id,id*7u+3u,91u,17u)))/4294967295.,a2=vec4(pcg4(uvec4(id*3u+1u,5u,id,201u)))/4294967295.; gl_Position=vec4(2.,2.,2.,1.); vQ=position.xy; vC=vec4(0.); vZ=1.;
  float kh=uTet[r].x,n=uTet[r].y,q=a1.x*FEN,U=q+FEN*floor((kh-q)/FEN); int k=int(floor(U)); if(n<2.||float(k)<kh-n+1.||float(k)>=kh) return;
  vec4 a=VX(k,0),b=VX(k+1,0),c=VX(k,1),d=VX(k+1,1); float m=fract(U)*${PAS}./max(d.w-c.w,.01); if(m>1.) return; float S=mix(c.x,d.x,m); if(a1.w>S*S*.95) return; float t=uTime-mix(a.w,b.w,m)-a1.y*.05-.03; if(t<=0.||t>3.) return;
  float sg=a2.x<.5?-1.:1.,ph=a2.y<.22?(a2.z-.5)*.8:sg*(.30+(a2.z*.9)*(a2.w<.4?1.1:.7)),ap=abs(ph); vec4 co=sg>0.?VX(k,2):VX(k,3); float lo=max(co.y*exp(-(ap-co.x)*(ap-co.x)/.13),max(co.z*exp(-ph*ph/.09),.92*co.y*exp(-(ap-1.02)*(ap-1.02)/.1156))),s=190.*lo*co.w*mix(.30,1.,S)*(.45+.75*sqrt(a1.y));
  float kd=mix(2.5,1.25,a1.z*a1.z),e=exp(-kd*t),f=(1.-e)/kd; vec2 h=normalize(mix(c.yz,d.yz,m)); vec3 F=vec3(h.x,0.,h.y),R=vec3(-h.y,0.,h.x); float av=8.+26.*a2.w; vec3 p=mix(a.xyz,b.xyz,m)+R*(s*sin(ph)*f)+F*(av*f); p.y+=s*cos(ph)*f-9.8/kd*(t-f); if(p.y<min(a.y,b.y)) return; vec3 v=R*(s*sin(ph)*e)+F*(av*e); v.y+=s*cos(ph)*e-9.8/kd*(1.-e);
  vec3 dv=p-uCam; float ds=length(dv); if(ds>700.) return; vec3 Z=-dv/ds,w=v-Z*dot(v,Z); float lw=length(w); vec3 X=lw>.01?w/lw:normalize(cross(Z,vec3(0.,1.,.01))),Y=cross(Z,X); float ra=.013+.050*pow(a2.z,5.)+.014*a1.z,pi=ds*uPxM,wd=max(ra,pi*.62),lg=wd+min(lw*.0046,ds*.016); vec3 P=p+X*position.x*lg+Y*position.y*wd; vec4 cp=projectionMatrix*viewMatrix*vec4(P,1.); gl_Position=cp; vZ=cp.w;
  float al=min(ra/wd,1.)*exp(-t*.55)*smoothstep(12.,42.,ds)*smoothstep(700.,420.,ds),mu=dot(-Z,uSunDir); vec3 T=fogTr(uCam,p,ds); vC=vec4(((uSunCol*cloudShadow(p))*(1.1*hg(mu,.72)+.34)+envDiff(vec3(0.,1.,0.))*.7)*T+fogIn(-Z)*(1.-T),al); }`;
const GF = HEAD + DEPTH + `in vec2 vQ; flat in vec4 vC; in float vZ; out vec4 o; uniform sampler2D uDepth; uniform vec2 uRes; void main(){ if(linZ(textureLod(uDepth,gl_FragCoord.xy/uRes,0.).r)<vZ) discard; float a=(1.-vQ.y*vQ.y)*smoothstep(1.,.3,abs(vQ.x))*vC.a; if(a<.004) discard; o=vec4(vC.rgb*a,a); }`;

const PRE = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, transparent: true };
const bruit = (x, s) => { const h = n => { const a = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return a - Math.floor(a); }, i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h(i) + (h(i + 1) - h(i)) * u; };

export class Gerbe {
  constructor(e, sh) {
    const q = e.q.eau || { n: 9, bruit: 64, vie: 4, ecume: 8, tranches: 40, voies: 3 }; this.e = e; this.q = q; const N = q.bruit;
    const b = this.b = new THREE.WebGL3DRenderTarget(N, N, N, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, generateMipmaps: false }); b.texture.wrapR = THREE.RepeatWrapping;
    const p = new Pass(FS_BRUIT, { uZ: { value: 0 } }); for (let z = 0; z < N; z++) { p.u.uZ.value = (z + 0.5) / N; b.texture.generateMipmaps = z === N - 1; p.render(e.r, b, z); } p.material.dispose();
    const K = q.voies; this.a = new Float32Array(NP * NV * K * 4); this.t = new THREE.DataTexture(this.a, NP * NV, K, THREE.RGBAFormat, THREE.FloatType); this.t.minFilter = this.t.magFilter = THREE.NearestFilter; this.t.needsUpdate = true;
    this.V = Array.from({ length: K }, (_, r) => ({ r, p: null, k: 0, n: 0, u: 0, x: 0, z: 0, s: 0, t: -99, on: false }));
    this.uG = { value: null }; this.uLoD = { value: null }; this.uBasR = { value: new THREE.Vector2(1, 1) }; this.uPas = { value: new THREE.Vector2() }; this.taille(16, 16);
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, -1, 1, 0, -1, 1, 1, -1, 0, 1, -1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]), 3)); g.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5]);
    this.s = new THREE.InstancedBufferAttribute(new Float32Array(q.tranches * 2), 2); this.s.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iSeg', this.s); g.instanceCount = 0; this.ord = [];
    this.mesh = new THREE.Mesh(g, mat({ vertexShader: VS, fragmentShader: FS, uniforms: { ...sh, uBru: { value: b.texture }, uVoie: { value: this.t }, uLoD: this.uLoD }, defines: { DET: q.det ? 1 : 0, DIV: (q.div || 1).toFixed(2), PASMAX: q.n, VIE: q.vie.toFixed(1), ECU: q.ecume.toFixed(1), BRU: N.toFixed(1) }, ...PRE, side: THREE.BackSide })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.sc = new THREE.Scene(); this.sc.matrixWorldAutoUpdate = false; this.sc.add(this.mesh);
    const D = pick('uNear', 'uFar', 'uRay', 'uCam', 'uCamD'); this.pBas = new Pass(FS_BAS, { ...D, uDepth: sh.uDepth, uPas: this.uPas }); const pl = new THREE.BufferGeometry(); pl.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.pose2 = new THREE.Mesh(pl, mat({ vertexShader: VS_FULL, fragmentShader: FS_POSE, uniforms: { ...D, uDepth: sh.uDepth, uG: this.uG, uLoD: this.uLoD, uBasR: this.uBasR }, ...PRE })); this.pose2.frustumCulled = false; this.pose2.renderOrder = 1; this.pose2.visible = false; e.autres = [[this.sc, this.bas], [this.pBas.scene, this.lo]];
    if (q.gouttes) { // la fenetre FEN : les douze dernieres tranches, ou les gouttes renaissent sans cesse
      const h = new THREE.InstancedBufferGeometry(); h.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); h.setIndex([0, 1, 2, 0, 2, 3]); h.instanceCount = q.gouttes; this.tet = { value: Array.from({ length: K }, () => new THREE.Vector4()) }; this.pxm = { value: 0.002 };
      this.go = new THREE.Mesh(h, mat({ vertexShader: GV, fragmentShader: GF, uniforms: { ...sh, uVoie: { value: this.t }, uTet: this.tet, uPxM: this.pxm }, defines: { VOIES: K, FEN: '12.' }, ...PRE, side: THREE.DoubleSide })); this.go.frustumCulled = false; this.go.renderOrder = 2; this.go.visible = false;
    }
  }
  taille(a, b) {
    if (this.bas && this.bas.width === a && this.bas.height === b) return; if (this.bas) { this.bas.dispose(); this.lo.dispose(); } this.bas = rt(a, b); this.lo = rt(a, b, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.uG.value = this.bas.texture; this.uLoD.value = this.lo.texture; this.uBasR.value.set(a, b);
  }
  // a chaque image, une fois les objets pleins dessines et avant les autres effets
  rendre() {
    if (!this.mesh.visible) return; const e = this.e, r = e.r, d = (this.q.div || 1) * (this.q.div > 1.3 && e.time - (this.plein ?? -9) < 2.5 ? 1.45 : 1); this.taille(Math.max(2, Math.ceil(e.w / d)), Math.max(2, Math.ceil(e.h / d))); this.uPas.value.set(1 / e.w, 1 / e.h).multiplyScalar(d > 1.01 ? d * 0.85 : 0); this.pBas.render(r, this.lo);
    r.setRenderTarget(this.bas); r.setClearColor(0, 0); r.clear(true, false, false); r.render(this.sc, e.cam); r.setClearColor(0, 1);
  }
  // un avion passe au ras de l'eau. S : force, de 0 a 1 ; y : hauteur de l'eau. A appeler a chaque image, meme quand la force retombe a zero.
  suivre(p, S, y, t, moi) {
    let v = p.voie_; if (v && v.p !== p) v = p.voie_ = null; if (!v) { if (S < 0.02) return; v = this.V.reduce((a, b) => b.on ? a : !a || b.t < a.t ? b : a, null); if (!v) return; v.p = p; p.voie_ = v; v.on = true; v.moi = !!moi; v.k = 0; v.n = 0; v.s = 0; v.u = Math.random() * 4000; }
    const b = p.body, h = Math.hypot(b.vel.x, b.vel.z) || 1, fx = b.vel.x / h, fz = b.vel.z / h, q = v.moi ? this.queue(b.pos, fx, fz) : 10, x = b.pos.x - fx * q, z = b.pos.z - fz * q; if (S > v.s) v.s = S;
    if (v.n === 0) { this.pose(v, v.k, x - fx * 2, y, z - fz * 2, t - 0.008, 0, fx, fz); v.k = 1; v.n = 2; v.x = x; v.z = z; v.y = y; }
    const d = Math.hypot(x - v.x, z - v.z); if (d > 500) { this.lache(p); return; } v.t = t; this.pose(v, v.k, x, v.y += (y - v.y) * 0.25, z, t, v.s, fx, fz, v.u + d);
    if (d >= PAS) { v.u += d; v.x = x; v.z = z; v.k++; v.n = Math.min(v.n + 1, NP - 1); v.s = S; this.pose(v, v.k, x, v.y, z, t, S, fx, fz, v.u); }
    if (S < 0.005) { v.on = false; v.p = null; p.voie_ = null; }
  }
  // a combien de metres derriere le centre de l'avion l'eau commence a se lever : sous la queue. Pour le sien, vu de derriere, c'est la
  // distance a la camera qui compte : trop loin devant elle, l'eau cache tout ; trop pres, on ne la voit plus
  queue(p, fx, fz) { const c = this.e.cam.position, dx = p.x - c.x, dz = p.z - c.z, D = dx * fx + dz * fz, k = smooth(8, 16, D) * smooth(22, 12, Math.abs(dx * fz - dz * fx)); return 10 + (clamp(D - 30, -9, 40) - 10) * k; }
  lache(p) { const v = p.voie_; if (v && v.p === p) { v.on = false; v.p = null; } p.voie_ = null; }
  pose(v, k, x, y, z, t, S, fx, fz, u = v.u) {
    const a = this.a; let i = (v.r * NP + k % NP) * NV * 4; a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = t; a[i + 4] = S; a[i + 5] = fx; a[i + 6] = fz; a[i + 7] = u;
    for (let c = 0; c < 2; c++) { i += c ? 4 : 8; const s = c ? 61 : 13, m = (f, q) => 0.5 + (bruit(u * f, s + q) - 0.5) * 0.62; a[i] = 0.42 + (m(0.0082, 1) - 0.5) * 0.9; a[i + 1] = 0.55 + 0.95 * m(0.0046, 2); a[i + 2] = (0.45 + 1.25 * m(0.0046, 3)) * 0.62; a[i + 3] = 0.62 + 0.85 * m(0.0125, 4); }
  }
  decaler(D) { for (const v of this.V) { v.x -= D.x; v.z -= D.z; } for (let i = 0; i < this.a.length; i += NV * 4) { this.a[i] -= D.x; this.a[i + 2] -= D.z; } }
  vide() { for (const v of this.V) { if (v.p) v.p.voie_ = null; v.p = null; v.on = false; v.n = 0; v.t = -99; } this.mesh.visible = this.pose2.visible = false; if (this.go) this.go.visible = false; }
  update(t, cam) {
    const L = this.ord, a = this.a, q = this.q; L.length = 0; this.mouille = 0; let pres = 0; // mouille : la camera traverse-t-elle le mur d'un autre ?
    for (const v of this.V) { if (v.n < 2) continue; if (t - v.t > q.ecume) { v.n = 0; continue; } for (let j = 0; j < v.n - 1; j++) { const k = v.k - 1 - j; if (k < 0) break; const i = (v.r * NP + k % NP) * NV * 4, i1 = (v.r * NP + (k + 1) % NP) * NV * 4; if (t - a[i1 + 3] > q.ecume) break; if (a[i + 4] < 0.01 && a[i1 + 4] < 0.01) continue; const x = (a[i] + a[i1]) / 2 - cam.x, z = (a[i + 2] + a[i1 + 2]) / 2 - cam.z; const d = x * x + z * z, g = t - a[i1 + 3]; L.push([d, v.r, k % NP]); if (!v.moi && d < 78000) pres++; if (!v.moi && d < 900 && g > 0.12 && g < 2.2 && cam.y - a[i + 1] < 36 * a[i + 4]) this.mouille = Math.max(this.mouille, a[i + 4] * Math.exp(-0.9 * g) * (1 - d / 900)); } }
    if (pres > 5) this.plein = t; // on vole dans le mur d'un autre : il couvre l'ecran, un dessin plus petit suffit
    L.sort((x, y) => x[0] - y[0]); if (L.length > q.tranches) L.length = q.tranches; const n = L.length, A = this.s.array; for (let i = 0; i < n; i++) { const e = L[n - 1 - i]; A[2 * i] = e[1]; A[2 * i + 1] = e[2]; }
    this.g.instanceCount = n; this.mesh.visible = this.pose2.visible = n > 0; if (n) { this.s.clearUpdateRanges(); this.s.addUpdateRange(0, n * 2); this.s.needsUpdate = true; this.t.needsUpdate = true; }
    if (this.go) { let vu = false; for (const v of this.V) { const o = v.n > 1 && t - v.t < 3.2; this.tet.value[v.r].set(v.k, o ? v.n : 0, 0, 0); if (o) vu = true; } this.go.visible = vu; this.pxm.value = 2 * Math.tan(this.e.cam.fov * Math.PI / 360) / Math.max(this.e.h || 1, 1); }
  }
}
export const force = (agl, v) => { const a = smooth(36, 7, agl); return clamp(a * smooth(105, 225, v), 0, 1); };
