// Textures raccordables : basalte en orgues, eboulis, mousse, herbe, sable noir, neige,
// falaise a moyenne echelle, lande a moyenne echelle.
// Sortie : albedo (RGB sRGB) et relief (nx, ny, hauteur)
// gcc -O3 -march=native -ffast-math -o tex tex.c -lm
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
#define S 1024
#define SS (S*S)
typedef float F;
static inline F cl(F x,F a,F b){return x<a?a:x>b?b:x;}
static inline F ss(F a,F b,F x){x=cl((x-a)/(b-a),0,1);return x*x*(3-2*x);}
static inline F mix(F a,F b,F t){return a+(b-a)*t;}
static inline uint32_t h2(int x,int y,uint32_t s){ uint32_t h=s*0x9E3779B9u+0x7F4A7C15u; h^=(uint32_t)x*0x85EBCA77u; h=(h<<13)|(h>>19); h*=0xC2B2AE3Du; h^=(uint32_t)y*0x27D4EB2Fu; h=(h<<17)|(h>>15); h*=0x165667B1u; h^=h>>15; h*=0x2C1B3C6Du; h^=h>>13; return h; }
static inline F r1(uint32_t h){return (h>>8)*(1.f/16777216.f);}
static uint32_t rs=1; static inline F rnd(void){ rs^=rs<<13; rs^=rs>>17; rs^=rs<<5; return (rs>>8)*(1.f/16777216.f); }
static F CT[1024],ST[1024];
static inline F gr(uint32_t h,F x,F y){int a=h&1023;return CT[a]*x+ST[a]*y;}
static inline int wr(int a,int p){a%=p;return a<0?a+p:a;}
// bruit de Perlin periodique (px,py cellules)
static F pn(F x,F y,int px,int py,uint32_t s){ int xi=(int)floorf(x),yi=(int)floorf(y);F fx=x-xi,fy=y-yi;F u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10);int x0=wr(xi,px),x1=wr(xi+1,px),y0=wr(yi,py),y1=wr(yi+1,py);return 1.5f*mix(mix(gr(h2(x0,y0,s),fx,fy),gr(h2(x1,y0,s),fx-1,fy),u),mix(gr(h2(x0,y1,s),fx,fy-1),gr(h2(x1,y1,s),fx-1,fy-1),u),v);}
static F fbm(F u,F v,int px,int py,int o,F g,uint32_t s){F a=1,t=0,n=0;for(int i=0;i<o;i++){t+=a*pn(u*px,v*py,px,py,s+i*17);n+=a;a*=g;px*=2;py*=2;}return t/n;}
static F rid(F u,F v,int px,int py,int o,F g,uint32_t s){F a=1,t=0,n=0;for(int i=0;i<o;i++){F q=1-fabsf(pn(u*px,v*py,px,py,s+i*17));t+=a*q*q;n+=a;a*=g;px*=2;py*=2;}return t/n;}
static void worley(F u,F v,int p,uint32_t s,F*f1,F*f2,uint32_t*id){F x=u*p,y=v*p;int xi=(int)floorf(x),yi=(int)floorf(y);F a=9,b=9;uint32_t w=0;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){uint32_t h=h2(wr(xi+i,p),wr(yi+j,p),s);F dx=xi+i+r1(h)-x,dy=yi+j+r1(h*0x9E3779B1u+7)-y;F d=dx*dx+dy*dy;if(d<a){b=a;a=d;w=h;}else if(d<b)b=d;}*f1=sqrtf(a);*f2=sqrtf(b);*id=w;}
static F *al(void){F*p=calloc(SS,4);return p;}
static void blurw(F*a,int r,int it){F*t=al();for(int k=0;k<it;k++){for(int j=0;j<S;j++){F s=0;F*p=a+j*S;for(int i=-r;i<=r;i++)s+=p[wr(i,S)];for(int i=0;i<S;i++){t[j*S+i]=s/(2*r+1);s+=p[wr(i+r+1,S)]-p[wr(i-r,S)];}}for(int i=0;i<S;i++){F s=0;for(int j=-r;j<=r;j++)s+=t[wr(j,S)*S+i];for(int j=0;j<S;j++){a[j*S+i]=s/(2*r+1);s+=t[wr(j+r+1,S)*S+i]-t[wr(j-r,S)*S+i];}}}free(t);}
static F C[SS][3];
static F H[SS]; // metres
static void out(const char*n,F size,F hmin,F hmax,F nk){
  char b[200];uint8_t*o=malloc(SS*3); sprintf(b,"sortie/%s_a.ppm",n);FILE*f=fopen(b,"wb");fprintf(f,"P6 %d %d 255\n",S,S);for(int i=0;i<SS;i++)for(int c=0;c<3;c++)o[i*3+c]=(uint8_t)(cl(C[i][c],0,1)*255+0.5f);fwrite(o,1,SS*3,f);fclose(f);
  F tx=size/S; sprintf(b,"sortie/%s_n.ppm",n);f=fopen(b,"wb");fprintf(f,"P6 %d %d 255\n",S,S);
  for(int j=0;j<S;j++)for(int i=0;i<S;i++){F gx=(H[j*S+wr(i+1,S)]-H[j*S+wr(i-1,S)])/(2*tx)*nk,gy=(H[wr(j+1,S)*S+i]-H[wr(j-1,S)*S+i])/(2*tx)*nk;F l=1/sqrtf(gx*gx+gy*gy+1);int k=(j*S+i)*3;o[k]=(uint8_t)((0.5f-0.5f*gx*l)*255+0.5f);o[k+1]=(uint8_t)((0.5f-0.5f*gy*l)*255+0.5f);o[k+2]=(uint8_t)(cl((H[j*S+i]-hmin)/(hmax-hmin),0,1)*255+0.5f);}
  fwrite(o,1,SS*3,f);fclose(f);free(o);
  F mn=1e9,mx=-1e9;double m[3]={0};for(int i=0;i<SS;i++){if(H[i]<mn)mn=H[i];if(H[i]>mx)mx=H[i];for(int c=0;c<3;c++)m[c]+=C[i][c];}printf("%-10s h %.3f..%.3f  albedo moyen %.3f %.3f %.3f\n",n,mn,mx,m[0]/SS,m[1]/SS,m[2]/SS);
}
static inline void col(int i,F r,F g,F b){C[i][0]=r;C[i][1]=g;C[i][2]=b;}
static inline void mx3(int i,F r,F g,F b,F t){C[i][0]=mix(C[i][0],r,t);C[i][1]=mix(C[i][1],g,t);C[i][2]=mix(C[i][2],b,t);}
static inline void mul(int i,F k){C[i][0]*=k;C[i][1]*=k;C[i][2]*=k;}
// assombrit les creux, eclaircit les aretes
static void cavity(int r,F gain,F edge){F*b=al();memcpy(b,H,sizeof(H));blurw(b,r,2);for(int i=0;i<SS;i++){F d=(H[i]-b[i])*gain;mul(i,d<0?1/(1-d*1.4f):1+fminf(d*edge,0.45f));}free(b);}

// ---------- pierres facettees estampees ----------
typedef struct{F x,y,r,h,b;uint32_t id;}Stone;
static void stamp(F*Hh,int*own,int id,F cx,F cy,F r,F ht,F base,uint32_t seed){
  // intersection de plans : dessus aplati + 7 facettes
  F nx[9],ny[9],d[9];int n=7;for(int k=0;k<n;k++){uint32_t h=h2(k,id,seed);F a=(k+0.75f*(r1(h)-0.5f))*6.2831853f/n;F sl=0.7f+1.5f*r1(h*31+5);nx[k]=cosf(a)*sl;ny[k]=sinf(a)*sl;d[k]=sl*(0.72f+0.36f*r1(h*77+3));}
  uint32_t h=h2(99,id,seed);F tx=(r1(h)-0.5f)*0.5f,ty=(r1(h*13+1)-0.5f)*0.5f;F el=0.7f+0.5f*r1(h*7+9),an=r1(h*3+11)*3.14159f,ca=cosf(an),sa=sinf(an);
  int R=(int)(r*1.45f)+2;for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){F x=(i-(cx-floorf(cx)))/r,y=(j-(cy-floorf(cy)))/r;F X=(x*ca+y*sa)/el,Y=(-x*sa+y*ca)*el;F z=0.82f+tx*X+ty*Y;for(int k=0;k<n;k++){F q=d[k]*1.0f-(nx[k]*X+ny[k]*Y)+0.10f;if(q<z)z=q;}
    if(z<=0)continue; int q=wr((int)floorf(cy)+j,S)*S+wr((int)floorf(cx)+i,S);F v=base+z*ht;if(v>Hh[q]){Hh[q]=v;own[q]=id;}}
}

// 0. Orgues basaltiques, tuile de 24 m, v vertical
static void basalt(void){
  const F size=24,tx=size/S; enum{NCOL=27}; F cx[NCOL+1],th[NCOL],off[NCOL],ton[NCOL];F a=0;for(int i=0;i<NCOL;i++){uint32_t h=h2(i,1,900);cx[i]=a;a+=0.72f+0.62f*r1(h);th[i]=r1(h*7+1)*1.0472f;off[i]=(r1(h*11+3)-0.5f);ton[i]=r1(h*13+5);}cx[NCOL]=a;for(int i=0;i<=NCOL;i++)cx[i]*=size/a;
  F*crack=al(),*ledge=al(),*tone=al(),*rub=al();
  for(int j=0;j<S;j++)for(int i=0;i<S;i++){int k=j*S+i;F u=(i+0.5f)/S,v=(j+0.5f)/S;F x=u*size,y=v*size; // y vers le bas de l'image
    // deux coulees par tuile : orgues droites, puis entablement ; niveau scoriace entre les deux
    F lim1=0.585f+0.050f*fbm(u,0.3f,5,1,4,0.55f,20),lim2=0.930f+0.036f*fbm(u,0.7f,6,1,4,0.55f,21);
    F ent=ss(lim1-0.012f,lim1+0.012f,v)*(1-ss(lim2-0.008f,lim2+0.008f,v));
    F wv=0.012f*fbm(u,v,26,26,3,0.6f,19);F scor=fmaxf(ss(lim1-0.030f,lim1-0.012f,v+wv)*ss(lim1+0.030f,lim1+0.010f,v+wv),ss(lim2-0.010f,lim2+0.010f,v+wv)*ss(1.012f,0.985f,v+wv));scor=cl(scor,0,1);
    // orgues : profil hexagonal reel
    F bend=0.42f*pn(u*3,v*2,3,2,30)+0.17f*pn(u*9,v*5,9,5,31)+0.045f*pn(u*30,v*17,30,17,29);F X=x+bend;X-=size*floorf(X/size);int c=0;while(c<NCOL-1&&cx[c+1]<=X)c++;
    F w=cx[c+1]-cx[c],xc=X-(cx[c]+w*0.5f),r=w*0.5f; F z=1e9f;for(int q=0;q<6;q++){F an=th[c]+q*1.0472f;F s=sinf(an);if(s>0.05f){F zz=(r*0.98f-xc*cosf(an))/s;if(zz<z)z=zz;}}z=fmaxf(z,0);
    F edge=fminf(X-cx[c],cx[c+1]-X);
    // joints transverses, legerement bombes, propres a chaque colonne
    F jy=y*0.92f+off[c]*3+0.10f*pn(u*30,v*10,30,10,32)+0.10f*xc*xc;F per=0.85f+0.9f*r1(h2(c,2,901));int np=(int)roundf(size*0.92f/per);per=size*0.92f/np;F q=jy/per;int seg=(int)floorf(q);F fr=q-seg;F jd=fminf(fr,1-fr)*per;uint32_t hs=h2(c,wr(seg,np),902);
    F brk=0;{ // troncons manquants : la colonne de derriere apparait
      F g=pn((c+0.5f)*0.31f*8.7f,(wr(seg,np)/(F)np)*5,9999,5,33);if(g>0.17f)brk=0.36f+0.62f*r1(h2(c,3,912));}
    F d1=z*1.02f-brk+(r1(hs*3+1)-0.5f)*0.10f+(r1(h2(c,7,911))-0.5f)*0.42f+0.10f*xc*(r1(hs*21+5)-0.5f);F jw=0.022f+0.02f*r1(hs*5+7);d1-=0.10f*ss(jw*2.2f,0,jd);d1-=0.20f*ss(0.050f,0.0f,edge);
    F cr=fmaxf(ss(0.05f,0.0f,edge),0.75f*ss(jw,0,jd)*(0.4f+0.6f*r1(hs*9+2)));
    // entablement : colonnettes en eventail, irregulieres
    F fan=0.9f*sinf(6.2831853f*(u*2+0.13f))*(v-lim1)*3.0f; F uu=u+fan*0.035f+0.008f*pn(u*14,v*14,14,14,34);F f1,f2;uint32_t id;{F X2=uu*46,Y2=v*13+0.6f*pn(u*6,v*6,6,6,35);int xi=(int)floorf(X2),yi=(int)floorf(Y2);F A=9,B=9;id=0;for(int jj=-1;jj<=1;jj++)for(int ii=-1;ii<=1;ii++){uint32_t h=h2(wr(xi+ii,46),wr(yi+jj,13),36);F dx=xi+ii+r1(h)-X2,dy=(yi+jj+r1(h*0x9E3779B1u+7)-Y2)*0.62f;F d=fabsf(dx)*0.75f+0.55f*sqrtf(dx*dx+dy*dy)+fabsf(dy)*0.28f;if(d<A){B=A;A=d;id=h;}else if(d<B)B=d;}f1=A;f2=B;}
    F e2=f2-f1;F d2=0.26f+0.30f*(r1(id)-0.5f)+0.34f*(1-f1)*0.6f-0.34f*ss(0.13f,0,e2)+0.10f*pn(u*40,v*40,40,40,37);F cr2=ss(0.10f,0,e2);
    // scories
    F w1,w2;uint32_t wi;worley(u+0.012f*pn(u*20,v*20,20,20,38),v+0.012f*pn(u*22,v*22,22,22,37),46,39,&w1,&w2,&wi);F d3=0.02f+0.42f*(1-w1*w1)*(0.35f+0.65f*r1(wi))+0.22f*fbm(u,v,30,30,4,0.62f,40)-0.10f*ss(0.10f,0,w2-w1);
    F h=mix(d1,d2,ent);h=mix(h,d3,scor);
    F rough=0.030f*fbm(u,v,64,48,4,0.62f,41)+0.075f*fbm(u,v,12,9,4,0.55f,42);h+=rough;
    // eclats : cassures planes
    F ch=rid(u,v,22,16,3,0.5f,43);h-=0.10f*ss(0.80f,0.95f,ch)*(1-scor);
    H[k]=h+0.55f;crack[k]=mix(mix(cr,cr2,ent),0.6f*ss(0.10f,0,w2-w1),scor);tone[k]=mix(ton[c]*0.6f+0.4f*r1(hs),r1(id*5+1),ent);rub[k]=scor;ledge[k]=0;}
  // rebords : faces tournees vers le haut
  F*hb=al();memcpy(hb,H,sizeof(H));blurw(hb,2,1);for(int j=0;j<S;j++)for(int i=0;i<S;i++){F g=hb[wr(j+3,S)*S+i]-hb[wr(j-3,S)*S+i];ledge[j*S+i]=ss(0.10f,0.42f,g);}F*le=al();memcpy(le,ledge,SS*4);
  for(int p=0;p<3;p++)blurw(le,3,1);
  for(int j=0;j<S;j++)for(int i=0;i<S;i++){int k=j*S+i;F u=(i+0.5f)/S,v=(j+0.5f)/S;F t=tone[k];F n=fbm(u,v,6,5,5,0.55f,50),n2=fbm(u,v,50,40,4,0.6f,51);
    F b=0.262f+0.105f*(t-0.5f)+0.060f*n+0.070f*n2;col(k,b*1.02f,b*1.00f,b*0.995f);
    F warm=ss(0.0f,0.5f,fbm(u,v,4,7,4,0.55f,52)+0.25f*(t-0.5f));mx3(k,b*1.26f,b*1.03f,b*0.80f,0.55f*warm); // patine brune
    mx3(k,0.300f+0.1f*n2,0.250f+0.08f*n2,0.220f+0.06f*n2,rub[k]*0.75f); // niveau scoriace rougeatre
    // coulures sombres et depots clairs
    F st=fbm(u,v*0.18f+0.03f*pn(u*20,v*3,20,3,53),70,1,3,0.6f,54);mul(k,1-0.30f*ss(0.10f,0.55f,st)*(1-rub[k]));mx3(k,0.50f,0.50f,0.485f,0.20f*ss(0.25f,0.6f,fbm(u+0.37f,v*0.2f,60,1,3,0.6f,55)));
    // lichens
    F l1=ss(0.24f,0.40f,fbm(u,v,17,17,5,0.62f,56))*ss(0.0f,0.4f,fbm(u,v,5,5,3,0.5f,57)+0.2f);mx3(k,0.53f,0.545f,0.485f,0.55f*l1*(1-crack[k]));
    F l2=ss(0.36f,0.46f,fbm(u,v,24,24,4,0.6f,58))*ss(0.12f,0.42f,fbm(u,v,4,4,3,0.5f,59));mx3(k,0.60f,0.42f,0.16f,0.55f*l2*(1-crack[k]));
    mul(k,1-0.66f*crack[k]);
    F mo=ss(0.16f,0.62f,le[k]*2.6f+0.42f*n2+0.30f*n-0.05f)*ss(-0.25f,0.25f,n+0.3f*n2);F mt=0.45f+0.9f*n2;mx3(k,mix(0.170f,0.270f,mt),mix(0.183f,0.288f,mt),mix(0.108f,0.158f,mt),0.86f*mo);H[k]+=0.07f*mo*(1+n2);}
  cavity(5,1.7f,0.55f);cavity(26,0.75f,0.25f);out("basalt",size,0,1.75f,0.85f);
  free(crack);free(ledge);free(tone);free(rub);free(hb);free(le);
}

// 1. Eboulis de basalte, tuile de 10 m
static void rubble(void){
  const F size=10;int*own=malloc(SS*4);F ppm=S/size;for(int i=0;i<SS;i++){F u=(i%S+0.5f)/S,v=(i/S+0.5f)/S;H[i]=0.05f*fbm(u,v,10,10,5,0.6f,100)+0.02f;own[i]=-1;}
  rs=4242;int id=0;F tot[4]={1500,3600,5200,900};
  for(int p=0;p<3;p++)for(int n=0;n<tot[p];n++){F q=rnd();F r=(p==0?0.10f+0.42f*powf(q,4.0f):p==1?0.045f+0.09f*q*q:0.022f+0.035f*q)*ppm;stamp(H,own,id++,rnd()*S,rnd()*S,r,r/ppm*(0.55f+0.45f*rnd()),-0.10f*r/ppm+0.02f*rnd(),7);}
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F n=fbm(u,v,8,8,5,0.55f,101),n2=fbm(u,v,90,90,3,0.6f,102);
    if(own[k]<0){F b=0.215f+0.07f*n2+0.04f*n;col(k,b*1.12f,b*1.0f,b*0.85f);F g=ss(-0.05f,0.35f,n+0.5f*n2);mx3(k,0.27f+0.12f*n2,0.30f+0.13f*n2,0.12f,0.75f*g);H[k]+=0.012f*n2;}
    else{uint32_t h=h2(own[k],3,103);F t=r1(h),b=0.245f+0.16f*(t-0.42f)+0.07f*n2;F w=r1(h*17+3);col(k,b*(1+0.10f*w),b,b*(1.02f-0.14f*w));if(r1(h*29+1)>0.90f)mx3(k,0.42f,0.29f,0.22f,0.5f);
      F l=ss(0.18f,0.42f,fbm(u,v,34,34,4,0.62f,104)+0.3f*(r1(h*5+3)-0.5f));mx3(k,0.52f,0.53f,0.48f,0.45f*l);F m=ss(0.22f,0.5f,fbm(u,v,14,14,4,0.6f,105)+0.35f*(r1(h*41+7)-0.45f));mx3(k,0.30f+0.12f*n2,0.335f+0.12f*n2,0.13f,0.75f*m);H[k]+=0.006f*n2;}}
  cavity(4,7,0.6f);cavity(16,3.0f,0.3f);out("rubble",size,-0.05f,0.42f,0.9f);free(own);
}

// dome souple estampe, union lisse
static void domes(F*D,F*M,int n,F rmin,F rmax,F pw,F hk,F k,uint32_t seed){rs=seed;for(int q=0;q<n;q++){F r=rmin+(rmax-rmin)*powf(rnd(),pw),cx=rnd()*S,cy=rnd()*S,el=0.72f+0.5f*rnd(),an=rnd()*3.1416f,ca=cosf(an),sa=sinf(an),ht=r*hk*(0.65f+0.7f*rnd()),ton=rnd();int R=(int)(r*1.5f)+2;
  for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){int X=wr((int)cx+i,S),Y=wr((int)cy+j,S);F x=(i*ca+j*sa)/(r*el),y=(-i*sa+j*ca)/(r/el);F wob=0.16f*pn(X*0.045f*1024/1000,Y*0.045f*1024/1000,9999,9999,seed+3);F d=sqrtf(x*x+y*y)+wob;if(d>1.12f)continue;F z=ht*(1-d*d*(1.55f-0.55f*d*d));int m=Y*S+X;F h=cl(0.5f+0.5f*(z-D[m])/k,0,1);D[m]=mix(D[m],z,h)+k*h*(1-h);if(M)M[m]=mix(M[m],ton,h);}}}
// 2. Mousse (Racomitrium), tuile de 6 m : coussins souples + brins etoiles
static void mossTex(void){
  const F size=6,ppm=S/size;F*D=al(),*M=al(),*D2=al();domes(D,M,1500,0.10f*ppm,0.46f*ppm,1.7f,0.40f/ppm*1.0f,0.020f,2001);domes(D2,0,7000,0.035f*ppm,0.10f*ppm,1.5f,0.42f/ppm,0.006f,2002);
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F n=fbm(u,v,5,5,4,0.55f,205),n2=fbm(u,v,28,28,4,0.6f,204);H[k]=D[k]+0.55f*D2[k]+0.035f*fbm(u,v,3,3,3,0.5f,208)+0.016f*n2;F t=cl(0.47f+0.75f*n+0.42f*(M[k]-0.5f)+0.18f*n2,0,1);col(k,mix(0.205f,0.345f,t),mix(0.228f,0.372f,t),mix(0.118f,0.188f,t));F y=ss(0.60f,0.95f,t);mx3(k,0.435f,0.452f,0.205f,0.55f*y);F gris=ss(0.10f,0.45f,fbm(u,v,7,7,4,0.55f,209));mx3(k,0.405f,0.415f,0.325f,0.42f*gris);}
  F*bs=al();memcpy(bs,H,sizeof(H));blurw(bs,9,2);for(int k=0;k<SS;k++){F d=(H[k]-bs[k])*16;mul(k,0.80f+0.30f*cl(d,-1,1));}
  rs=777;for(int n=0;n<170000;n++){F x=rnd()*S,y=rnd()*S;int k=((int)y)*S+(int)x;F hh=H[k];F t=n/170000.f;F c=0.72f+0.58f*rnd()*(0.4f+0.6f*t);F hue=rnd();F r=mix(C[k][0],0.47f,0.22f*hue)*c*1.10f,g=mix(C[k][1],0.495f,0.20f*hue)*c*1.08f,b=mix(C[k][2],0.25f,0.2f*hue)*c;if(rnd()>0.982f){r=0.40f;g=0.33f;b=0.20f;}
    F an=rnd()*6.283f;int arms=3+(int)(rnd()*3);F len=1.5f+2.5f*rnd();for(int a=0;a<arms;a++){F q=an+a*6.283f/arms+rnd()*0.6f,cx=cosf(q),sx=sinf(q);for(F s=0;s<len;s+=0.7f){int i=wr((int)(x+cx*s),S),j=wr((int)(y+sx*s),S),m=j*S+i;F f=1-0.45f*s/len;F lift=hh+0.010f*(1-s/len)*(0.5f+rnd());if(lift>H[m]-0.012f){mx3(m,r*f,g*f,b*f,0.60f);H[m]=mix(H[m],lift,0.35f);}}}}
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F n2=fbm(u,v,110,110,3,0.65f,206);mul(k,1+0.20f*n2);H[k]+=0.004f*n2;F dry=ss(0.28f,0.52f,fbm(u,v,6,6,5,0.6f,207));mx3(k,C[k][0]*1.16f+0.03f,C[k][1]*0.98f+0.01f,C[k][2]*0.98f,0.7f*dry);}
  cavity(4,7,0.6f);cavity(20,2.6f,0.3f);out("moss",size,0,0.30f,1.0f);free(D);free(M);free(D2);free(bs);
}

// 3. Herbe couchee par le vent, tuile de 5 m : brins traces un a un
static void grassTex(void){
  const F size=5;F*W=al();for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F n=fbm(u,v,14,14,4,0.6f,300);H[k]=0.03f*n;col(k,0.120f+0.03f*n,0.108f+0.03f*n,0.062f);}
  rs=31337;const int NB=96000;for(int n=0;n<NB;n++){F t=n/(F)NB;F x=rnd()*S,y=rnd()*S,u=x/S,v=y/S;
    F tuf=fbm(u,v,11,11,3,0.55f,301),tone=fbm(u,v,4,4,4,0.55f,302),ang=0.55f+1.5f*fbm(u,v,5,5,3,0.5f,303)+(rnd()-0.5f)*(1.5f-0.5f*t);F L=(16+44*rnd()*rnd()+16*cl(tuf,-0.5f,1))*(0.75f+0.45f*t),w=0.75f+0.85f*rnd();F curl=(rnd()-0.5f)*1.7f;
    F straw=cl(0.36f+0.75f*tone+0.55f*(rnd()-0.5f)+0.15f*t,0,1);F br=0.52f+0.62f*t*(0.55f+0.45f*rnd());F r=mix(0.265f,0.560f,straw)*br,g=mix(0.330f,0.505f,straw)*br,b=mix(0.125f,0.262f,straw)*br;if(rnd()>0.965f){r=0.47f*br;g=0.30f*br;b=0.17f*br;}
    F z0=0.02f+0.05f*t+0.045f*tuf,cx=x,cy=y;for(F s=0;s<L;s+=0.8f){F q=s/L;F a=ang+curl*q;cx+=cosf(a)*0.8f;cy+=sinf(a)*0.8f;F hw=w*(1-q*q)*0.9f+0.25f;F z=z0+0.075f*sinf(q*2.6f)*(0.6f+0.4f*t);F lum=0.62f+0.52f*q;F nx_=-sinf(a),ny_=cosf(a);for(int m=-1;m<=1;m++){F px=cx+nx_*m*0.9f,py=cy+ny_*m*0.9f;F cov=cl(hw+0.5f-fabsf(m*0.9f),0,1);if(cov<=0)continue;int k=wr((int)py,S)*S+wr((int)px,S);if(z>H[k]-0.025f){F al_=cov*0.88f;F sh=lum*(m==0?1.05f:0.86f);mx3(k,r*sh,g*sh,b*sh,al_);H[k]=mix(H[k],z,al_*0.75f);}}}}
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F m=ss(0.18f,0.42f,fbm(u,v,7,7,5,0.6f,304));mx3(k,C[k][0]*0.80f+0.02f,C[k][1]*0.98f+0.02f,C[k][2]*0.70f,0.55f*m);}
  cavity(3,9,0.55f);cavity(18,4.5f,0.3f);out("grass",size,-0.02f,0.20f,0.75f);free(W);
}

// 4. Sable noir et graviers, tuile de 7 m
static void sandTex(void){
  const F size=7;F ppm=S/size;int*own=malloc(SS*4);F*bar=al();for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F w=0.030f*fbm(u,v,4,4,4,0.5f,400);F rp=sinf(6.2831853f*(v*30+u*4+w*30+1.1f*fbm(u,v,7,12,3,0.5f,401)));F am=ss(-0.25f,0.35f,fbm(u,v,3,3,3,0.5f,402));F s=0.011f*rp*am+0.05f*fbm(u,v,3,4,5,0.5f,403)+0.0035f*fbm(u,v,220,220,2,0.7f,404);H[k]=s;own[k]=-1;bar[k]=fbm(u,v,4,5,4,0.55f,405);}
  rs=909;int id=0;for(int n=0;n<16000;n++){F x=rnd()*S,y=rnd()*S;F b=bar[((int)y)*S+(int)x];if(b<0.02f+0.35f*rnd()-0.10f)continue;F q=rnd();F r=(0.011f+0.05f*q*q*q*q)*ppm;if(r<1.1f)r=1.1f;stamp(H,own,id++,x,y,r,r/ppm*0.55f,H[((int)y)*S+(int)x]-0.25f*r/ppm,8);}
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F g=(r1(h2(k%S,k/S,406))-0.5f);F n=fbm(u,v,5,6,5,0.55f,407);if(own[k]<0){F b=0.205f+0.055f*n+0.075f*g+1.2f*(H[k]>0?H[k]*0.4f:H[k]*0.6f);col(k,b*0.985f,b*1.0f,b*1.035f);F silt=ss(0.10f,0.45f,-bar[k]+0.3f*n);mx3(k,0.345f+0.03f*g,0.342f+0.03f*g,0.328f+0.03f*g,0.42f*silt);}
    else{uint32_t h=h2(own[k],5,408);F t=r1(h),b=0.20f+0.20f*t*t+0.04f*g;F w=r1(h*17+3);col(k,b*(1+0.08f*w),b,b*(1.03f-0.10f*w));if(t>0.93f)col(k,0.46f,0.45f,0.43f);}}
  cavity(3,14,0.5f);cavity(14,6,0.25f);out("sand",size,-0.06f,0.09f,1.0f);free(own);free(bar);
}

// 5. Neige ventee et glace cendreuse, tuile de 16 m
static void snowTex(void){
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F w=0.05f*fbm(u,v,3,3,4,0.5f,500);F a=rid(u+w,v+0.5f*w,4,11,5,0.52f,501),b=fbm(u,v,3,6,5,0.5f,502);H[k]=0.20f*a+0.12f*b+0.010f*fbm(u,v,120,120,2,0.6f,503);F ash=ss(0.05f,0.5f,fbm(u+w,v,3,9,5,0.6f,504));F g=fbm(u,v,150,150,2,0.6f,505);col(k,0.885f+0.03f*g,0.915f+0.03f*g,0.945f+0.02f*g);mx3(k,0.60f,0.62f,0.64f,0.40f*ash*ss(0.55f,0.25f,a));F ice=ss(0.35f,0.18f,a);mx3(k,0.70f,0.83f,0.91f,0.45f*ice);}
  cavity(12,1.6f,0.2f);out("snow",16,0,0.42f,1.0f);
}

// cellules a facettes : chaque bloc a son decalage et son inclinaison
static F facet(F u,F v,int px,int py,uint32_t sd,F*edge){F x=u*px,y=v*py;int xi=(int)floorf(x),yi=(int)floorf(y);F a=9,b=9;uint32_t w=0;F ox=0,oy=0;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){uint32_t h=h2(wr(xi+i,px),wr(yi+j,py),sd);F dx=xi+i+0.1f+0.8f*r1(h)-x,dy=yi+j+0.1f+0.8f*r1(h*0x9E3779B1u+7)-y;F d=dx*dx+dy*dy;if(d<a){b=a;a=d;w=h;ox=dx;oy=dy;}else if(d<b)b=d;}*edge=sqrtf(b)-sqrtf(a);return (r1(w*3+1)-0.5f)+(r1(w*7+5)-0.5f)*1.5f*ox+(r1(w*11+3)-0.5f)*1.1f*oy;}
// 6. Falaise a moyenne echelle, tuile de 160 m (v vertical) : coulees, vires, couloirs
static void cragTex(void){
  const F size=160;F*le=al(),*tn=al();enum{NB=8};F yb[NB+1],a=0;for(int i=0;i<NB;i++){yb[i]=a;a+=0.5f+1.0f*r1(h2(i,1,600));}for(int i=0;i<NB;i++)yb[i]/=a;yb[NB]=1;
  for(int j=0;j<S;j++)for(int i=0;i<S;i++){int k=j*S+i;F u=(i+0.5f)/S,v=(j+0.5f)/S;F wu=0.012f*fbm(u,v,9,9,4,0.55f,620),wv=0.012f*fbm(u,v,9,9,4,0.55f,621);F U=u+wu,V=v+wv;
    F vv=v+0.030f*fbm(u,v,2,2,3,0.5f,601)+0.007f*fbm(u,v,16,16,3,0.55f,602);vv-=floorf(vv);int b=0;while(b<NB-1&&yb[b+1]<=vv)b++;F t=(vv-yb[b])/(yb[b+1]-yb[b]);uint32_t hb=h2(b,2,602);
    F but=rid(U,V*0.6f+0.2f*u,5,1,4,0.5f,607); // contreforts et couloirs
    F e1,e2,e3;F f1=facet(U+0.02f*fbm(u,v,14,8,3,0.6f,633),V,11,4,630,&e1),f2=facet(U+0.3f+0.010f*fbm(u,v,30,16,3,0.6f,634),V+0.012f*fbm(u,v,20,20,3,0.6f,635),32,10,631,&e2),f3=facet(U+0.005f*fbm(u,v,60,60,2,0.6f,636),V+0.2f,96,38,632,&e3);
    F fort=ss(-0.25f,0.25f,fbm(u,v,3,4,3,0.5f,603)); // la stratification s'estompe par endroits
    F prot=(r1(hb*5+1)-0.5f)*4.6f; F lip=ss(0.0f,0.16f,t)*ss(1.0f,0.86f,t); // vire en haut de chaque banc
    F h=4.5f-6.5f*ss(0.55f,0.97f,but)+4.0f*fbm(U,V,4,3,4,0.5f,608)+5.6f*f1+3.0f*f2+0.95f*f3-0.35f*ss(0.05f,0,e1)-0.22f*ss(0.06f,0,e2)+(prot*lip-2.4f*(1-lip))*(0.35f+0.65f*fort)+0.95f*fbm(u,v*0.55f+0.5f*0,44,1,1,0.5f,616)*0+1.15f*fbm(u,v,40,18,5,0.62f,609)+0.9f*rid(U,V,18,5,4,0.55f,617)-0.6f;
    // orgues lointaines : cannelures verticales dans certains bancs
    F org=ss(0.45f,0.75f,r1(hb*13+9))*lip;F cn=fabsf(pn(U*70,V*3,70,3,611));h+=org*0.75f*(ss(0.0f,0.35f,cn)-0.6f);
    H[k]=h;le[k]=(1-lip)*(0.3f+0.7f*fort);F ton=0.268f+0.05f*f1+0.060f*f2+0.035f*f3+0.055f*(r1(hb*7+3)-0.5f)+0.055f*fbm(u,v,30,24,5,0.62f,610);F w=ss(0.66f,1.0f,r1(hb*9+5))*0.75f+0.35f*ss(0.05f,0.5f,fbm(u,v,4,5,4,0.55f,612));col(k,ton*(1.01f+0.20f*w),ton*(1.0f+0.015f*w),ton*(0.99f-0.14f*w));mul(k,1-0.10f*ss(0.08f,0,e2)-0.05f*ss(0.08f,0,e3));
    F st=fbm(U,v*0.22f,80,1,4,0.6f,614);mul(k,1-0.26f*ss(0.05f,0.5f,st));mx3(k,0.50f,0.50f,0.47f,0.20f*ss(0.2f,0.55f,fbm(u+0.3f,v,20,16,5,0.65f,615)));}
  F*hb_=al();memcpy(hb_,H,sizeof(H));blurw(hb_,3,1);for(int j=0;j<S;j++)for(int i=0;i<S;i++){int k=j*S+i;F u=(i+0.5f)/S,v=(j+0.5f)/S;F g=hb_[wr(j+4,S)*S+i]-hb_[wr(j-4,S)*S+i];F n=fbm(u,v,26,26,5,0.62f,613);F m=ss(0.7f,2.3f,g+0.9f*le[k]+1.7f*n);tn[k]=m;mx3(k,0.215f+0.09f*n,0.228f+0.09f*n,0.135f+0.05f*n,0.86f*m);H[k]+=0.5f*m;}
  cavity(4,0.30f,0.6f);cavity(24,0.13f,0.35f);out("crag",size,-8,15,0.95f);free(le);free(tn);free(hb_);
}

// 7. Lande a moyenne echelle, tuile de 140 m : bosses (thufur), plaques nues, traces d'eau
static void moorTex(void){
  const F size=140,ppm=S/size;F*D=al(),*M=al();domes(D,M,9000,0.55f*ppm,1.7f*ppm,1.4f,0.36f/ppm,0.10f,7001);
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F hum=ss(-0.22f,0.22f,fbm(u,v,5,5,4,0.55f,703));F b=D[k]*hum;F l=1.9f*fbm(u,v,4,4,5,0.52f,704);F ch=rid(u+0.02f*fbm(u,v,5,5,3,0.5f,705),v,6,9,4,0.5f,706);F gulch=ss(0.82f,0.98f,ch);F h=l+b-0.9f*gulch+0.16f*fbm(u,v,90,90,3,0.6f,707);
    F bare=ss(0.20f,0.36f,fbm(u,v,8,8,5,0.6f,708)-0.10f*hum);h-=0.55f*bare;H[k]=h;F n=fbm(u,v,6,6,5,0.6f,709),n2=fbm(u,v,64,64,4,0.62f,710);F t=cl(0.5f+0.8f*n+0.35f*n2,0,1);col(k,mix(0.285f,0.415f,t),mix(0.312f,0.400f,t),mix(0.165f,0.225f,t));F lu=ss(0.18f,0.5f,-n+0.5f*n2);mx3(k,0.262f,0.335f,0.150f,0.6f*lu);mul(k,0.93f+0.22f*b+0.12f*(M[k]-0.5f)*hum);
    F g=(r1(h2(k%S,k/S,711))-0.5f);mx3(k,0.290f+0.05f*n2+0.04f*g,0.270f+0.05f*n2+0.04f*g,0.245f+0.045f*n2+0.04f*g,0.88f*bare);mx3(k,0.20f,0.25f,0.115f,0.5f*gulch*(1-bare));}
  cavity(4,1.2f,0.5f);cavity(20,0.6f,0.3f);out("moor",size,-2.4f,3.0f,1.0f);free(D);free(M);
}

// Bruits utilitaires (512) : Perlin fbm, Worley, crete, bruit bleu approche
static void noiseTex(void){
  int R=512;uint8_t*o=malloc(R*R*3);for(int j=0;j<R;j++)for(int i=0;i<R;i++){F u=(i+0.5f)/R,v=(j+0.5f)/R;F f1,f2;uint32_t id;worley(u,v,24,800,&f1,&f2,&id);F a=0.5f+0.62f*fbm(u,v,6,6,6,0.55f,801),b=1-f1,c=rid(u,v,6,6,5,0.5f,802);int k=(j*R+i)*3;o[k]=(uint8_t)(cl(a,0,1)*255);o[k+1]=(uint8_t)(cl(b,0,1)*255);o[k+2]=(uint8_t)(cl(c,0,1)*255);}
  FILE*f=fopen("sortie/noise.ppm","wb");fprintf(f,"P6 %d %d 255\n",R,R);fwrite(o,1,R*R*3,f);fclose(f);free(o);
}
int main(int c,char**v){for(int i=0;i<1024;i++){CT[i]=cosf(i*6.2831853f/1024);ST[i]=sinf(i*6.2831853f/1024);}
  const char*w=c>1?v[1]:"all";
#define DO(n,f) if(!strcmp(w,"all")||!strcmp(w,n))f()
  DO("basalt",basalt);DO("rubble",rubble);DO("moss",mossTex);DO("grass",grassTex);DO("sand",sandTex);DO("snow",snowTex);DO("crag",cragTex);DO("moor",moorTex);DO("noise",noiseTex);return 0;}
