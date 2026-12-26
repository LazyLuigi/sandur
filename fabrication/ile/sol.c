// Matieres du sol vues d'un avion au ras du terrain : tuiles raccordables de 16 m, relief reel, ciel visible calcule.
// pierres (1), mousse (2), touradons (3), gravier (4), dalles de lave (7)
// Travail en 2048, sortie en 1024 : albedo (racine de la valeur lineaire), pente x, pente y, hauteur, occlusion
// gcc -O3 -march=native -ffast-math -fopenmp -o sol sol.c -lm    usage : ./sol [pierres mousse herbe gravier dalles]
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
#define S 2048
#define T 1024
#define SS (S*S)
#define TAILLE 16.f
#define TX (TAILLE/S)
#define PPM (S/TAILLE)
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
static F pn(F x,F y,int px,int py,uint32_t s){ int xi=(int)floorf(x),yi=(int)floorf(y);F fx=x-xi,fy=y-yi;F u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10);int x0=wr(xi,px),x1=wr(xi+1,px),y0=wr(yi,py),y1=wr(yi+1,py);return 1.5f*mix(mix(gr(h2(x0,y0,s),fx,fy),gr(h2(x1,y0,s),fx-1,fy),u),mix(gr(h2(x0,y1,s),fx,fy-1),gr(h2(x1,y1,s),fx-1,fy-1),u),v);}
static F fbm(F u,F v,int p,int o,F g,uint32_t s){F a=1,t=0,n=0;for(int i=0;i<o;i++){t+=a*pn(u*p,v*p,p,p,s+i*17);n+=a;a*=g;p*=2;}return t/n;}
static F rid(F u,F v,int p,int o,F g,uint32_t s){F a=1,t=0,n=0;for(int i=0;i<o;i++){F q=1-fabsf(pn(u*p,v*p,p,p,s+i*17));t+=a*q*q;n+=a;a*=g;p*=2;}return t/n;}
static void wor(F u,F v,int p,uint32_t s,F jit,F*f1,F*f2,uint32_t*id,F*dx1,F*dy1){F x=u*p,y=v*p;int xi=(int)floorf(x),yi=(int)floorf(y);F a=9,b=9;uint32_t w=0;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){uint32_t h=h2(wr(xi+i,p),wr(yi+j,p),s);F dx=xi+i+0.5f+(r1(h)-0.5f)*jit-x,dy=yi+j+0.5f+(r1(h*0x9E3779B1u+7)-0.5f)*jit-y;F d=dx*dx+dy*dy;if(d<a){b=a;a=d;w=h;if(dx1){*dx1=dx;*dy1=dy;}}else if(d<b)b=d;}*f1=sqrtf(a);*f2=sqrtf(b);*id=w;}
static F *al(void){F*p=calloc(SS,4);if(!p){puts("memoire");exit(1);}return p;}
static F *carte(int p,int o,F g,uint32_t s){F*m=al();
#pragma omp parallel for
  for(int k=0;k<SS;k++)m[k]=fbm((k%S+0.5f)/S,(k/S+0.5f)/S,p,o,g,s);
  return m;}
static void blurw(F*a,int r,int it){F*t=al();for(int k=0;k<it;k++){
#pragma omp parallel for
  for(int j=0;j<S;j++){F s=0;F*p=a+j*S;for(int i=-r;i<=r;i++)s+=p[wr(i,S)];for(int i=0;i<S;i++){t[j*S+i]=s/(2*r+1);s+=p[(i+r+1)&(S-1)]-p[(i-r)&(S-1)];}}
#pragma omp parallel for
  for(int i=0;i<S;i++){F s=0;for(int j=-r;j<=r;j++)s+=t[wr(j,S)*S+i];for(int j=0;j<S;j++){a[j*S+i]=s/(2*r+1);s+=t[((j+r+1)&(S-1))*S+i]-t[((j-r)&(S-1))*S+i];}}}free(t);}
static F H[SS],C[SS][3],AO[SS];
static int own[SS]; static F ZL[SS],ED[SS]; // proprietaire du pixel, hauteur dans la pierre, distance a une arete
static inline void col(int i,F r,F g,F b){C[i][0]=r;C[i][1]=g;C[i][2]=b;}
static inline void mx3(int i,F r,F g,F b,F t){C[i][0]=mix(C[i][0],r,t);C[i][1]=mix(C[i][1],g,t);C[i][2]=mix(C[i][2],b,t);}
static inline void mul(int i,F k){C[i][0]*=k;C[i][1]*=k;C[i][2]*=k;}
static inline F pente(const F*h,int k,F*gx,F*gy){int i=k%S,j=k/S;*gx=(h[j*S+((i+1)&(S-1))]-h[j*S+((i-1)&(S-1))])/(2*TX);*gy=(h[((j+1)&(S-1))*S+i]-h[((j-1)&(S-1))*S+i])/(2*TX);return sqrtf(*gx**gx+*gy**gy);}
// ciel visible : horizon par direction, pondere par le cosinus
static void occlusion(void){enum{ND=16};static const int R[]={1,2,3,5,8,12,18,27,40,60,88,128};F dx[ND],dy[ND];for(int d=0;d<ND;d++){F a=(d+0.3f)*6.2831853f/ND;dx[d]=cosf(a);dy[d]=sinf(a);}
#pragma omp parallel for schedule(dynamic,16)
  for(int j=0;j<S;j++)for(int i=0;i<S;i++){F h=H[j*S+i],s=0;for(int d=0;d<ND;d++){F m=0;for(int q=0;q<12;q++){int x=(i+(int)lrintf(dx[d]*R[q]))&(S-1),y=(j+(int)lrintf(dy[d]*R[q]))&(S-1);F t=(H[y*S+x]-h)/(R[q]*TX);if(t>m)m=t;}s+=1/(1+m*m);}AO[j*S+i]=s/ND;}}
static void out(const char*n,F hmin,F hmax){
  char b[200];uint8_t*o=malloc(T*T*3);FILE*f;double m[3]={0},ma=0;
  sprintf(b,"sortie/%s_a.ppm",n);f=fopen(b,"wb");fprintf(f,"P6 %d %d 255\n",T,T);
  for(int j=0;j<T;j++)for(int i=0;i<T;i++)for(int c=0;c<3;c++){F s=0;for(int q=0;q<4;q++)s+=cl(C[(2*j+(q>>1))*S+2*i+(q&1)][c],0,1);s*=0.25f;m[c]+=s;F t=(r1(h2(i,j,77+c))-0.5f);o[(j*T+i)*3+c]=(uint8_t)cl(sqrtf(s)*255+0.5f+t*0.6f,0,255);}fwrite(o,1,T*T*3,f);fclose(f);
  sprintf(b,"sortie/%s_n.ppm",n);f=fopen(b,"wb");fprintf(f,"P6 %d %d 255\n",T,T);
  for(int j=0;j<T;j++)for(int i=0;i<T;i++){
#define HH(x,y) H[((y)&(S-1))*S+((x)&(S-1))]
    int x=2*i,y=2*j;F gx=((HH(x+1,y)+HH(x+1,y+1)-HH(x,y)-HH(x,y+1))*0.5f*0.5f+(HH(x+2,y)+HH(x+2,y+1)-HH(x-1,y)-HH(x-1,y+1))*0.5f/3*0.5f)/TX,gy=((HH(x,y+1)+HH(x+1,y+1)-HH(x,y)-HH(x+1,y))*0.5f*0.5f+(HH(x,y+2)+HH(x+1,y+2)-HH(x,y-1)-HH(x+1,y-1))*0.5f/3*0.5f)/TX;
    F l=1/sqrtf(gx*gx+gy*gy+1),h=(HH(x,y)+HH(x+1,y)+HH(x,y+1)+HH(x+1,y+1))*0.25f;int k=(j*T+i)*3;o[k]=(uint8_t)((0.5f-0.5f*gx*l)*255+0.5f);o[k+1]=(uint8_t)((0.5f-0.5f*gy*l)*255+0.5f);o[k+2]=(uint8_t)(cl((h-hmin)/(hmax-hmin),0,1)*255+0.5f);}
  fwrite(o,1,T*T*3,f);fclose(f);
  sprintf(b,"sortie/%s_o.pgm",n);f=fopen(b,"wb");fprintf(f,"P5 %d %d 255\n",T,T);for(int j=0;j<T;j++)for(int i=0;i<T;i++){F s=0;for(int q=0;q<4;q++)s+=AO[(2*j+(q>>1))*S+2*i+(q&1)];s*=0.25f;ma+=s;o[j*T+i]=(uint8_t)(cl(s,0,1)*255+0.5f);}fwrite(o,1,T*T,f);fclose(f);free(o);
  F mn=1e9,mx=-1e9;for(int i=0;i<SS;i++){if(H[i]<mn)mn=H[i];if(H[i]>mx)mx=H[i];}printf("%-9s h %.3f..%.3f  albedo %.4f %.4f %.4f  occlusion %.3f\n",n,mn,mx,m[0]/T/T,m[1]/T/T,m[2]/T/T,ma/T/T);fflush(stdout);
}
// ---------- pierres : intersection de plans, aretes usees ----------
typedef struct{F r,ton,chaud,lic,mou,alea;}Pierre; static Pierre PI_[200000]; static int NP=0;
static int pierre(F cx,F cy,F r,F ht,F base,F rond,uint32_t seed){
  int id=NP++;F nx[14],ny[14],d[14];int n=0;uint32_t q=seed*7919u+id*104729u;
#define Q() r1(q=h2(q,id,seed))
  {F a=Q()*6.2831853f,e=0.06f+0.22f*Q();nx[n]=cosf(a)*tanf(e);ny[n]=sinf(a)*tanf(e);d[n++]=0.72f+0.22f*Q();}
  int nc=6+(int)(3*Q());for(int k=0;k<nc;k++){F a=(k+0.85f*(Q()-0.5f))*6.2831853f/nc,e=0.85f+0.62f*Q(),t=tanf(e);F D=0.80f+0.22f*Q();nx[n]=cosf(a)*t;ny[n]=sinf(a)*t;d[n++]=D/cosf(e)*0.92f;}
  for(int k=0;k<3;k++){F a=Q()*6.2831853f,e=0.45f+0.35f*Q(),t=tanf(e);nx[n]=cosf(a)*t;ny[n]=sinf(a)*t;d[n++]=(0.86f+0.12f*Q())/cosf(e);}
  F el=0.76f+0.40f*Q(),an=Q()*3.14159f,ca=cosf(an),sa=sinf(an),ir=1/r;PI_[id]=(Pierre){r,Q(),Q(),Q(),Q(),Q()};
  int R=(int)(r*PPM*1.5f)+2,X0=(int)floorf(cx*PPM),Y0=(int)floorf(cy*PPM);F fx=cx*PPM-X0,fy=cy*PPM-Y0;
  for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){F x=(i-fx)*TX*ir,y=(j-fy)*TX*ir;F X=(x*ca+y*sa)/el,Y=(-x*sa+y*ca)*el;if(X*X+Y*Y>1.9f)continue;F z=9,z2=9;for(int k=0;k<n;k++){F t=d[k]-(nx[k]*X+ny[k]*Y);if(t<z){z2=z;z=t;}else if(t<z2)z2=t;}
    F e=z2-z;z-=rond*0.25f*(1-cl(e/rond,0,1))*(1-cl(e/rond,0,1));if(z<=0)continue;int k=((Y0+j)&(S-1))*S+((X0+i)&(S-1));F v=base+z*ht;if(v>H[k]){H[k]=v;own[k]=id;ZL[k]=z;ED[k]=e;}}
  return id;}
static F *N1,*N2,*N3,*N4,*NF,*GR,*NM; // bruits partages : 4 m, 1.3 m, 40 cm, 12 cm, 4 cm ; grain de mousse ; plages de mousse
static void bruits(void){N1=carte(4,4,0.55f,11);N2=carte(12,4,0.55f,12);N3=carte(40,3,0.55f,13);N4=carte(128,3,0.6f,14);NF=carte(400,2,0.6f,15);NM=carte(7,5,0.58f,16);GR=al();
#pragma omp parallel for
  for(int k=0;k<SS;k++){F f1,f2;uint32_t id;F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;wor(u+0.0008f*N4[k],v+0.0008f*N3[k],460,17,0.95f,&f1,&f2,&id,0,0);GR[k]=(1-1.35f*f1*f1)*(0.55f+0.45f*r1(id));}}
// couleur de mousse : jaune vert aux pointes, gris vert par plages, brune dans les creux. t : teinte, h : 0 creux, 1 sommet
static void mousse(int k,F t,F h,F*c){F y=ss(0.25f,0.85f,t+0.35f*N3[k]),g=ss(0.05f,0.45f,N1[k]*0.7f+0.5f*N2[k]),r=ss(0.30f,0.55f,N2[k]*0.6f+0.6f*N3[k]);
  F a[3]={mix(0.062f,0.172f,y),mix(0.080f,0.176f,y),mix(0.022f,0.046f,y)};a[0]=mix(a[0],0.165f,0.55f*g);a[1]=mix(a[1],0.176f,0.55f*g);a[2]=mix(a[2],0.098f,0.55f*g);a[0]=mix(a[0],0.140f,0.50f*r);a[1]=mix(a[1],0.092f,0.50f*r);a[2]=mix(a[2],0.036f,0.50f*r);
  F f=mix(0.26f,1.05f,cl(h,0,1))*(0.66f+0.62f*cl(GR[k],0,1)+0.22f*NF[k]);F b=ss(0.35f,0.0f,h);for(int q=0;q<3;q++)c[q]=a[q]*f;c[0]=mix(c[0],0.034f,b*0.7f);c[1]=mix(c[1],0.026f,b*0.7f);c[2]=mix(c[2],0.014f,b*0.7f);}
// couleur de roche volcanique
static void roche(int k,const Pierre*p,F haut,F*c){F b=0.030f+0.046f*p->ton*p->ton+0.013f*N3[k]+0.011f*N4[k];b*=1+0.30f*(haut-0.5f)+0.16f*NF[k];F w=(p->chaud-0.45f)*0.30f;c[0]=b*(1+w);c[1]=b;c[2]=b*(1.02f-w);
  if(p->alea>0.978f){F m=0.65f;c[0]=mix(c[0],0.125f,m);c[1]=mix(c[1],0.060f,m);c[2]=mix(c[2],0.042f,m);}
  F l=ss(0.17f,0.36f,N3[k]*0.45f+0.50f*N4[k]+0.30f*NF[k]+0.20f*N2[k]+0.30f*(p->lic-0.66f))*ss(0.30f,0.85f,haut);c[0]=mix(c[0],0.190f,0.52f*l);c[1]=mix(c[1],0.198f,0.52f*l);c[2]=mix(c[2],0.168f,0.52f*l);
  F l2=ss(0.34f,0.44f,N4[k]*0.8f+0.5f*N3[k]+0.15f*(p->alea-0.5f))*(p->lic>0.7f?1:0);c[0]=mix(c[0],0.250f,0.6f*l2);c[1]=mix(c[1],0.150f,0.6f*l2);c[2]=mix(c[2],0.035f,0.6f*l2);}
static void vider(F h0){for(int k=0;k<SS;k++){H[k]=h0;own[k]=-1;ZL[k]=0;ED[k]=1;}NP=0;}
// les creux gardent un peu de nuit dans la couleur : la lumiere du jeu fait le reste
static void creuser(F f){occlusion();
#pragma omp parallel for
  for(int k=0;k<SS;k++)mul(k,1-f*(1-cl(AO[k]*1.12f,0,1)));}
// mousse qui remplit les creux et coiffe les pierres. niv : hauteur de remplissage, ep : epaisseur sur les pierres
static F *MO; // presence de mousse 0..1
static void coiffer(F niv,F ampl,F seuil,F ep){F*h0=al();memcpy(h0,H,sizeof(H));F*lis=al();memcpy(lis,H,sizeof(H));blurw(lis,3,2);if(!MO)MO=al();memset(MO,0,SS*4);
#pragma omp parallel for
  for(int k=0;k<SS;k++){F gx,gy,p=pente(lis,k,&gx,&gy);F puf=0.050f*N3[k]+0.022f*N4[k]+0.007f*GR[k];F n=niv+ampl*NM[k]+puf; // tapis au sol
    F m=ss(-0.004f,0.010f,n-h0[k]);F h=fmaxf(h0[k],n);
    if(own[k]>=0){const Pierre*q=&PI_[own[k]];F c=0.62f*NM[k]+0.50f*N2[k]+0.28f*N3[k]+0.10f*N4[k]+0.75f*(q->mou-0.5f)-0.62f*ss(0.35f,1.25f,p)+0.18f*ZL[k]-seuil;F t=ss(0.0f,0.16f,c);F e=ep*powf(t,0.55f)*(0.75f+0.7f*N4[k]+0.35f*GR[k])*fminf(1,0.4f+q->r*2.2f);if(t>0&&h0[k]+e>h){h=h0[k]+e;m=fmaxf(m,ss(0.02f,0.30f,t));}}
    H[k]=h;MO[k]=m;}
  free(h0);free(lis);}

// 1. Pierraille : blocs anguleux enfonces, terre et gravier entre eux, mousse par-dessus
static void pierres(void){vider(0);rs=4242;
#pragma omp parallel for
  for(int k=0;k<SS;k++)H[k]=0.055f*N1[k]+0.028f*N2[k]+0.014f*N3[k]+0.006f*N4[k];
  F*sol=al();memcpy(sol,H,sizeof(H));
  struct{int n;F a,b,p;}G[]={{10,0.85f,1.45f,1.3f},{70,0.42f,0.85f,1.4f},{620,0.17f,0.42f,1.7f},{5200,0.065f,0.17f,1.6f},{36000,0.020f,0.065f,1.5f}};
  for(int g=0;g<5;g++)for(int n=0;n<G[g].n;n++){F r=mix(G[g].a,G[g].b,powf(rnd(),G[g].p)),x=rnd()*TAILLE,y=rnd()*TAILLE;int k=((int)(y*PPM)&(S-1))*S+((int)(x*PPM)&(S-1));F b=rnd()<0.06f?H[k]:sol[k];pierre(x,y,r,r*(0.62f+0.42f*rnd()),b-r*(0.16f+0.26f*rnd()),0.05f+0.07f*rnd(),7);}
#pragma omp parallel for
  for(int k=0;k<SS;k++)if(own[k]>=0){F r=PI_[own[k]].r;H[k]+=fminf(r,0.6f)*(0.045f*N3[k]+0.030f*N4[k])+0.0035f*NF[k];}
  coiffer(-0.035f,0.085f,0.30f,0.055f);
#pragma omp parallel for
  for(int k=0;k<SS;k++){F c[3];F gx,gy,p=pente(H,k,&gx,&gy);F haut=1/sqrtf(1+p*p);
    if(own[k]<0){F b=0.8f+0.55f*N4[k]+0.35f*NF[k]+0.4f*N3[k];col(k,0.066f*b,0.052f*b,0.038f*b);}else{roche(k,&PI_[own[k]],haut,c);F e=1-cl(ED[k]/0.10f,0,1);F u=1+0.32f*e*e;col(k,c[0]*u,c[1]*u,c[2]*u);}
    if(MO[k]>0.01f){mousse(k,0.48f+0.75f*NM[k]+0.25f*N2[k],0.72f+0.9f*N3[k]+0.5f*N4[k],c);mx3(k,c[0],c[1],c[2],MO[k]);}}
  creuser(0.62f);out("pierres",-0.10f,1.0f);free(sol);}

// domes : coussins a bord net. D : hauteur, M : teinte propre a chaque coussin, L : hauteur relative dans le coussin
static void domes(F*D,F*M,F*L,const F*sol,int n,F a,F b,F pw,F hk,F k,uint32_t seed){rs=seed;for(int q=0;q<n;q++){F r=a+(b-a)*powf(rnd(),pw),cx=rnd()*S,cy=rnd()*S,el=0.78f+0.44f*rnd(),an=rnd()*3.1416f,ca=cosf(an),sa=sinf(an),ht=r*hk*(0.6f+0.8f*rnd()),ton=rnd();int R=(int)(r*PPM*1.45f)+2,X0=(int)cx,Y0=(int)cy;F bz=sol[Y0*S+X0]-0.42f*ht,am=0.10f+0.12f*rnd();
  for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){int m=((Y0+j)&(S-1))*S+((X0+i)&(S-1));F x=(i*ca+j*sa)*TX/(r*el),y=(-i*sa+j*ca)*TX/(r/el);F d=sqrtf(x*x+y*y)*(1+am*1.6f*N3[m]+am*1.3f*N2[m]);if(d>=1.0f)continue;F f=1-d*d;F z=bz+ht*powf(f,0.62f);if(z>D[m]-k){F h=cl(0.5f+0.5f*(z-D[m])/k,0,1);D[m]=mix(D[m],z,h)+k*h*(1-h)*0.5f;if(h>0.5f){M[m]=ton;L[m]=powf(f,0.62f);}}}}}
// 2. Mousse : coussins epais sur un champ de lave, creux sombres, quelques roches noires qui percent
static void mousses(void){vider(-0.5f);rs=99;
#pragma omp parallel for
  for(int k=0;k<SS;k++){H[k]=0.17f*N1[k]+0.085f*N2[k]+0.015f*N3[k]-0.02f;}
  F*sol=al(),*M=al(),*L=al();memcpy(sol,H,sizeof(H));
  // les roches d'abord, puis la mousse qui les entoure
  F*D=al();for(int k=0;k<SS;k++){D[k]=sol[k]-0.05f;H[k]=-1;}
  for(int n=0;n<150;n++){F r=0.12f+0.62f*powf(rnd(),2.2f),x=rnd()*TAILLE,y=rnd()*TAILLE;int k=((int)(y*PPM)&(S-1))*S+((int)(x*PPM)&(S-1));pierre(x,y,r,r*(0.70f+0.40f*rnd()),sol[k]-r*0.20f,0.06f,21);}
  domes(D,M,L,sol,760,0.36f,1.15f,1.7f,0.34f,0.050f,2001);domes(D,M,L,D,2300,0.15f,0.46f,1.6f,0.30f,0.040f,2002);domes(D,M,L,D,7000,0.06f,0.17f,1.4f,0.22f,0.022f,2003);
#pragma omp parallel for
  for(int k=0;k<SS;k++){D[k]+=0.018f*N3[k]+0.012f*N4[k]+0.010f*GR[k]+0.003f*NF[k];if(own[k]>=0)H[k]+=0.02f*N3[k]+0.012f*N4[k]+0.003f*NF[k];if(D[k]>H[k]){H[k]=D[k];own[k]=-1;}}
  F*bas=al();memcpy(bas,D,SS*4);blurw(bas,22,2);
#pragma omp parallel for
  for(int k=0;k<SS;k++){F c[3];if(own[k]>=0){F gx,gy,p=pente(H,k,&gx,&gy);roche(k,&PI_[own[k]],1/sqrtf(1+p*p),c);F f=0.86f;col(k,c[0]*f,c[1]*f,c[2]*f);}
    else{F rel=cl(0.52f+(D[k]-bas[k])*5.0f+0.24f*(L[k]-0.5f),0,1);mousse(k,0.42f+0.62f*(M[k]-0.5f)+0.62f*NM[k]+0.30f*rel,rel*1.10f,c);col(k,c[0],c[1],c[2]);}}
  creuser(0.66f);out("mousse",-0.45f,0.60f);free(sol);free(M);free(L);free(D);free(bas);}

// 3. Touradons : touffes d'herbe rayonnantes, paille et vert, mousse et terre entre elles
static void herbe(void){vider(0);
#pragma omp parallel for
  for(int k=0;k<SS;k++){H[k]=0.10f*N1[k]+0.05f*N2[k]+0.020f*N3[k]+0.012f*N4[k]+0.006f*GR[k];F c[3];F m=ss(-0.10f,0.16f,NM[k]+0.4f*N3[k]);F b=0.8f+0.5f*N4[k]+0.4f*NF[k];col(k,0.050f*b,0.040f*b,0.026f*b);mousse(k,0.45f+0.5f*N2[k],0.62f+0.8f*N3[k],c);mx3(k,c[0]*0.85f,c[1]*0.85f,c[2]*0.85f,m);}
  F*sol=al();memcpy(sol,H,sizeof(H));rs=31337;enum{NT=2100};static F tx[NT],ty[NT],tr[NT],tt[NT],tp[NT];int nt=0;for(int e=0;e<60000&&nt<NT;e++){F x=rnd()*TAILLE,y=rnd()*TAILLE,r=0.20f+0.26f*rnd()*rnd()+0.10f*rnd();int ok=1;for(int q=0;q<nt;q++){F dx=fabsf(tx[q]-x),dy=fabsf(ty[q]-y);if(dx>TAILLE/2)dx=TAILLE-dx;if(dy>TAILLE/2)dy=TAILLE-dy;F m=(tr[q]+r)*0.62f;if(dx*dx+dy*dy<m*m){ok=0;break;}}if(!ok)continue;int k=((int)(y*PPM)&(S-1))*S+((int)(x*PPM)&(S-1));if(N1[k]*0.8f+N2[k]*0.5f<-0.30f+0.10f*rnd())continue;tx[nt]=x;ty[nt]=y;tr[nt]=r;tt[nt]=cl(0.42f+0.85f*N1[k]+0.45f*N2[k]+0.62f*(rnd()-0.5f),0,1);tp[nt]=rnd();nt++;}
  // le coeur de la touffe est une butte sombre
  for(int q=0;q<nt;q++){int X0=(int)(tx[q]*PPM),Y0=(int)(ty[q]*PPM),R=(int)(tr[q]*PPM*0.8f)+1;F b=sol[(Y0&(S-1))*S+(X0&(S-1))],hq=0.10f+0.34f*tr[q];for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){F d=sqrtf((F)(i*i+j*j))/R;if(d>=1)continue;int k=((Y0+j)&(S-1))*S+((X0+i)&(S-1));F z=b+hq*(1-d*d)*0.75f;if(z>H[k]){H[k]=z;mx3(k,0.060f,0.050f,0.024f,0.8f);}}}
  // brins : du centre vers l'exterieur, couches par le vent
  int*ord=malloc(4*nt);for(int q=0;q<nt;q++)ord[q]=q;
  for(int pass=0;pass<3;pass++)for(int q=0;q<nt;q++){int nb=(int)((pass==0?170:pass==1?120:70)*(0.5f+tr[q]*2.0f));F b=sol[((int)(ty[q]*PPM)&(S-1))*S+((int)(tx[q]*PPM)&(S-1))],hq=0.10f+0.34f*tr[q];
    for(int n=0;n<nb;n++){F a0=rnd()*6.2831853f,rr=tr[q]*0.55f*sqrtf(rnd()),x=tx[q]+cosf(a0)*rr,y=ty[q]+sinf(a0)*rr;F dir=a0+(rnd()-0.5f)*1.1f;F ve=0.75f+0.7f*N1[((int)(ty[q]*PPM)&(S-1))*S+((int)(tx[q]*PPM)&(S-1))];F vx=cosf(dir)*(0.25f+0.55f*rnd())+0.70f,vy=sinf(dir)*(0.25f+0.55f*rnd())+0.62f*(ve-0.45f);F L=tr[q]*(0.85f+1.15f*rnd())+0.14f,l=1/sqrtf(vx*vx+vy*vy+1e-4f);vx*=l;vy*=l;F cu=(rnd()-0.5f)*1.8f;
      F paille=cl(tt[q]+0.55f*(rnd()-0.5f)+0.10f*pass,0,1);F br=(0.62f+0.55f*rnd())*(0.72f+0.20f*pass);F R=mix(0.118f,0.375f,paille)*br,G=mix(0.168f,0.285f,paille)*br,B=mix(0.038f,0.092f,paille)*br;if(rnd()>0.965f){R=0.21f*br;G=0.105f*br;B=0.045f*br;}
      F z0=b+hq*(1-(rr/tr[q])*(rr/tr[q])*0.8f)*(0.80f+0.08f*pass),arc=0.03f+0.07f*rnd();F w=0.62f+0.55f*rnd();int np=(int)(L*PPM/0.8f);
      for(int s=0;s<np;s++){F t=s/(F)np;F px=x*PPM,py=y*PPM;F z=z0+arc*sinf(t*2.5f)*(L/0.5f)-hq*0.70f*t*t;F larg=w*(1-t*0.75f);F lum=0.46f+0.80f*t;for(int m=-1;m<=1;m++){F cov=cl(larg+0.55f-fabsf((F)m),0,1);if(cov<=0)continue;int k=(((int)(py+vx*m))&(S-1))*S+(((int)(px-vy*m))&(S-1));if(z>H[k]-0.012f){F al_=cov*0.92f;mx3(k,R*lum,G*lum,B*lum,al_);if(z>H[k])H[k]=mix(H[k],z,0.85f*al_);}}
        F ca=1,sa=cu*0.8f/PPM/L;F nx=vx*ca-vy*sa,ny=vx*sa+vy*ca;vx=nx;vy=ny;x+=vx*0.8f/PPM;y+=vy*0.8f/PPM;}}}
  free(ord);creuser(0.42f);out("herbe",-0.12f,0.55f);free(sol);}

// 4. Gravier et sable noir : galets roules, tries par l'eau en bandes
static void gravier(void){vider(0);F*lit=al();
#pragma omp parallel for
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F w=0.05f*N1[k];lit[k]=0.62f*pn((u+w)*3,(v*1.0f+w)*9,3,9,403)+0.38f*fbm(u+w,v+w,14,3,0.55f,404);F rp=sinf(6.2831853f*(v*44+u*6+w*26+0.9f*N2[k]));H[k]=0.060f*N1[k]+0.030f*N2[k]+0.007f*rp*ss(0.02f,-0.25f,lit[k])+0.004f*N3[k]+0.0022f*NF[k];}
  F*sol=al();memcpy(sol,H,sizeof(H));rs=909;struct{int n;F a,b,p,d;}G[]={{60,0.16f,0.36f,1.8f,0.10f},{2600,0.055f,0.15f,1.8f,0.05f},{30000,0.020f,0.055f,1.6f,-0.02f},{70000,0.012f,0.022f,1.2f,-0.12f}};
  for(int g=0;g<4;g++)for(int n=0;n<G[g].n;n++){F x=rnd()*TAILLE,y=rnd()*TAILLE;int k0=((int)(y*PPM)&(S-1))*S+((int)(x*PPM)&(S-1));if(lit[k0]<G[g].d+0.16f*(rnd()-0.35f))continue;F r=mix(G[g].a,G[g].b,powf(rnd(),G[g].p));int id=NP++;PI_[id]=(Pierre){r,rnd(),rnd(),rnd(),rnd(),rnd()};F el=0.80f+0.35f*rnd(),an=rnd()*3.14159f,ca=cosf(an),sa=sinf(an),ht=r*(0.50f+0.30f*rnd()),b=sol[k0]-ht*(0.15f+0.45f*rnd()),pw=2.0f+0.9f*rnd();int R=(int)(r*PPM*1.35f)+1,X0=(int)(x*PPM),Y0=(int)(y*PPM);
    for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){F X=(i*ca+j*sa)*TX/(r*el),Y=(-i*sa+j*ca)*TX/(r/el);F d=powf(fabsf(X),pw)+powf(fabsf(Y),pw);if(d>=1)continue;F z=b+ht*powf(1-d,0.55f);int k=((Y0+j)&(S-1))*S+((X0+i)&(S-1));if(z>H[k]){H[k]=z;own[k]=id;ZL[k]=1-d;}}}
#pragma omp parallel for
  for(int k=0;k<SS;k++){F g=r1(h2(k%S,k/S,406))-0.5f;if(own[k]<0){F b=0.030f*(1+0.35f*N2[k]+0.5f*g+0.3f*NF[k]);F li=ss(0.05f,-0.35f,lit[k]+0.25f*N2[k]);col(k,mix(b*0.80f,0.046f,0.45f*li),mix(b*0.81f,0.045f,0.45f*li),mix(b*0.84f,0.042f,0.45f*li));}
    else{const Pierre*p=&PI_[own[k]];F b=0.026f+0.088f*p->ton*p->ton*p->ton+0.018f*p->ton;b*=0.82f+0.30f*ZL[k]+0.25f*NF[k]+0.2f*N4[k];F w=(p->chaud-0.5f)*0.26f;col(k,b*(1+w),b,b*(1-w*0.8f));if(p->alea>0.965f)col(k,0.23f,0.225f,0.21f);else if(p->alea<0.022f)col(k,0.115f,0.062f,0.045f);H[k]+=0.0015f*NF[k];}}
  creuser(0.55f);out("gravier",-0.09f,0.24f);free(sol);free(lit);}

// 7. Dalles : dessus d'une coulee, polygones de retrait, fractures, marches, mousse dans les joints
static void dalles(void){vider(0);F*jo=al(),*to=al();
#pragma omp parallel for
  for(int k=0;k<SS;k++){F u=(k%S+0.5f)/S,v=(k/S+0.5f)/S;F du=0.010f*N2[k]+0.0035f*N3[k],dv=0.010f*N1[k]+0.0035f*N4[k];F f1,f2,dx,dy;uint32_t id;wor(u+du*1.6f,v+dv*1.6f,10,701,0.95f,&f1,&f2,&id,&dx,&dy);F q1,q2;uint32_t qi;wor(u+du,v+dv,27,703,0.95f,&q1,&q2,&qi,0,0);
    F g1,g2;uint32_t gi;wor(u+0.030f*N1[k]+0.004f*N3[k],v+0.030f*N2[k],4,702,0.95f,&g1,&g2,&gi,0,0); // grands blocs
    F ma=0.55f*(r1(gi)-0.5f)+0.22f*N1[k];F st=0.44f*(r1(id)-0.5f)*(0.30f+0.70f*r1(gi*5+1));F ti=0.42f*((r1(id*3+1)-0.5f)*dx+(r1(id*7+5)-0.5f)*dy);F fi=ss(0.02f,0.30f,N1[k]*0.6f+0.5f*N2[k]+0.35f*(r1(qi)-0.5f));
    F e=f2-f1,e2=g2-g1;F j1=ss(0.030f,0.0f,e)*ss(-0.45f,0.05f,N2[k]+0.3f),j2=ss(0.022f,0.0f,e2),j3=ss(0.055f,0.0f,q2-q1)*fi;F ed=0.055f*ss(0.12f,0.0f,e)+0.022f*ss(0.20f,0.0f,q2-q1)*fi+0.05f*fi*(r1(qi*3+1)-0.5f);
    F fr=rid(u,v,6,4,0.5f,705);F f3=ss(0.90f,0.985f,fr);H[k]=ma+st+ti-ed-0.12f*j1-0.34f*j2-0.13f*f3-0.05f*j3+0.030f*N3[k]+0.016f*N4[k]+0.004f*NF[k]-0.012f*ss(0.30f,0.60f,N4[k]);jo[k]=cl(j1*0.8f+j2+f3*0.8f+j3*0.6f,0,1);to[k]=r1(id*11+3)*0.6f+0.4f*r1(gi*3+9);ZL[k]=1;}
  rs=733;for(int n=0;n<420;n++){F r=0.05f+0.30f*powf(rnd(),2.6f),x=rnd()*TAILLE,y=rnd()*TAILLE;int k=((int)(y*PPM)&(S-1))*S+((int)(x*PPM)&(S-1));pierre(x,y,r,r*0.8f,H[k]-0.25f*r,0.06f,71);}
  F*h0=al();memcpy(h0,H,sizeof(H));F*lis=al();memcpy(lis,H,sizeof(H));blurw(lis,30,2);F*l2=al();memcpy(l2,H,sizeof(H));blurw(l2,3,2);
#pragma omp parallel for
  for(int k=0;k<SS;k++){Pierre q={1,to[k],0.45f+0.3f*N2[k],0.60f+0.5f*N1[k],0.5f,0.5f};const Pierre*p=own[k]>=0?&PI_[own[k]]:&q;F gx,gy,pe=pente(l2,k,&gx,&gy),haut=1/sqrtf(1+pe*pe);F c[3];roche(k,p,haut,c);F f=1.06f;col(k,c[0]*f,c[1]*f,c[2]*f);if(own[k]<0)mul(k,1-0.5f*jo[k]);
    // mousse : dans les creux et par plages sur le plat
    F n=0.55f*NM[k]+0.55f*N2[k]+0.30f*N3[k]+0.10f*N4[k]-1.5f*(h0[k]-lis[k])-0.45f*ss(0.5f,1.4f,pe)-0.075f;F t=ss(0.0f,0.14f,n);if(t>0){H[k]=h0[k]+0.075f*powf(t,0.6f)*(0.75f+0.7f*N4[k]+0.4f*GR[k]);mousse(k,0.46f+0.8f*NM[k],0.70f+0.8f*N3[k]+0.4f*N4[k],c);mx3(k,c[0],c[1],c[2],ss(0.02f,0.35f,t));}}
  creuser(0.62f);out("dalles",-0.85f,0.60f);free(jo);free(to);free(h0);free(lis);free(l2);}

int main(int argc,char**argv){for(int i=0;i<1024;i++){CT[i]=cosf(i*6.2831853f/1024);ST[i]=sinf(i*6.2831853f/1024);}bruits();
  struct{const char*n;void(*f)(void);}L[]={{"pierres",pierres},{"mousse",mousses},{"herbe",herbe},{"gravier",gravier},{"dalles",dalles}};
  for(int i=0;i<5;i++){int f=argc<2;for(int a=1;a<argc;a++)if(!strcmp(argv[a],L[i].n))f=1;if(f)L[i].f();}return 0;}
