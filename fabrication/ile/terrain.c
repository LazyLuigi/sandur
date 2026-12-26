// Sculpture de l'ile (hors ligne) : formes directrices, erosion fluviale (FastScape),
// ravinement par gouttes, eboulis, rivieres en tresses, masques.
// gcc -O3 -march=native -ffast-math -o terrain terrain.c -lm
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>

#define N 2048
#define M 1024
#define CELL 12.0f
#define HALF (N*CELL*0.5f)

static float *al(size_t n){ float *p=calloc(n,4); if(!p){puts("mem");exit(1);} return p; }
static inline float cl(float x,float a,float b){ return x<a?a:x>b?b:x; }
static inline float ss(float a,float b,float x){ x=cl((x-a)/(b-a),0,1); return x*x*(3-2*x); }
static inline float mix(float a,float b,float t){ return a+(b-a)*t; }
static inline float smin(float a,float b,float k){ float h=cl(0.5f+0.5f*(b-a)/k,0,1); return mix(b,a,h)-k*h*(1-h); }
static inline float smax(float a,float b,float k){ return -smin(-a,-b,k); }

// ---------- bruit ----------
static float CT[1024],ST[1024];
static inline uint32_t h2(int x,int y,uint32_t s){ uint32_t h=s*0x9E3779B9u+0x7F4A7C15u; h^=(uint32_t)x*0x85EBCA77u; h=(h<<13)|(h>>19); h*=0xC2B2AE3Du; h^=(uint32_t)y*0x27D4EB2Fu; h=(h<<17)|(h>>15); h*=0x165667B1u; h^=h>>15; h*=0x2C1B3C6Du; h^=h>>13; return h; }
static inline float r01(uint32_t h){ return (h>>8)*(1.0f/16777216.0f); }
static inline float gr(uint32_t h,float x,float y){ int a=h&1023; return CT[a]*x+ST[a]*y; }
static float pn(float x,float y,uint32_t s){
  int xi=(int)floorf(x),yi=(int)floorf(y); float fx=x-xi,fy=y-yi;
  float u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10);
  float a=gr(h2(xi,yi,s),fx,fy),b=gr(h2(xi+1,yi,s),fx-1,fy),c=gr(h2(xi,yi+1,s),fx,fy-1),d=gr(h2(xi+1,yi+1,s),fx-1,fy-1);
  return 1.5f*mix(mix(a,b,u),mix(c,d,u),v);
}
static float fbm(float x,float y,int o,float g,uint32_t s){ float a=1,t=0,n=0; for(int i=0;i<o;i++){ t+=a*pn(x,y,s+i*17); n+=a; a*=g; float X=x*1.62f-y*1.21f; y=x*1.21f+y*1.62f; x=X+13.7f; y+=7.1f; } return t/n; }
static float ridged(float x,float y,int o,float g,uint32_t s){ float a=1,t=0,n=0,p=1; for(int i=0;i<o;i++){ float v=1-fabsf(pn(x,y,s+i*31)); v*=v; t+=a*v*p; n+=a; p=cl(v*1.6f,0,1); a*=g; float X=x*1.62f-y*1.21f; y=x*1.21f+y*1.62f; x=X+3.7f; y+=9.1f; } return t/n; }

// ---------- vallees ----------
typedef struct { float x,z,f,w; } CP;
typedef struct { const char*name; int n; CP p[16]; float reach; float tal, cliff; } Valley;
static Valley V[]={
 {"A",10,{{3.6,-2.6,235,170},{3.2,-1.4,152,260},{2.5,-0.2,112,370},{1.5,1.0,84,450},{0.9,2.3,60,540},{1.2,3.7,40,640},{2.0,5.0,22,1050},{2.7,6.2,10,1900},{3.1,7.3,3.2,2900},{3.3,9.0,-6,3800}},3200,0.62f,1.9f},
 {"B",9,{{7.0,-3.9,330,120},{7.9,-2.4,210,180},{8.1,-0.8,140,250},{7.6,0.9,95,330},{6.9,2.5,62,400},{6.4,4.1,36,520},{6.0,5.6,17,760},{5.9,6.8,7,1150},{6.0,8.6,-5,1700}},2600,0.62f,1.8f},
 {"C",10,{{-13.5,0.7,-120,1200},{-10.4,1.2,-110,900},{-8.2,0.4,-95,690},{-6.4,0.6,-80,590},{-4.9,-0.5,-60,520},{-3.7,-1.7,-35,430},{-3.0,-2.6,-8,360},{-2.6,-3.4,14,260},{-2.4,-4.3,70,140},{-2.1,-5.1,180,70}},2600,0.7f,2.6f},
 {"D",5,{{-7.6,-11.5,-60,750},{-6.8,-8.7,-35,480},{-6.1,-7.2,5,330},{-5.3,-6.0,75,190},{-4.6,-5.0,210,90}},2200,0.7f,2.2f},
 {"E",6,{{-6.3,8.6,-6,900},{-6.0,6.9,3,640},{-5.6,5.6,16,470},{-5.0,4.3,55,330},{-4.2,3.2,120,200},{-3.7,2.2,240,90}},2200,0.62f,1.7f},
 {"F",13,{{-0.02,-6.4,470,44},{0.24,-5.65,410,56},{0.02,-4.9,356,62},{-0.27,-4.15,314,64},{-0.03,-3.4,276,66},{0.25,-2.65,240,70},{0,-1.9,206,72},{-0.26,-1.15,174,74},{-0.04,-0.4,144,78},{0.22,0.35,116,84},{0.06,1.1,92,92},{0.22,1.85,74,104},{0.72,2.5,60,160}},900,1.0f,4.2f},
 {"G",4,{{5.4,-7.0,470,90},{5.9,-8.3,190,210},{6.2,-9.5,8,420},{6.4,-11.5,-50,800}},2000,0.7f,2.0f},
};
#define NV ((int)(sizeof(V)/sizeof(V[0])))
typedef struct { float x,z,f,w,s; } SP;
static SP *sp[16]; static int ns[16];
static float cr(float a,float b,float c,float d,float t){ return 0.5f*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t); }
static void splines(void){
  for(int v=0;v<NV;v++){ int n=V[v].n,k=0; sp[v]=malloc(sizeof(SP)*n*80); float s=0;
    for(int i=0;i<n-1;i++) for(int j=0;j<60;j++){ float t=j/60.0f; CP *p=V[v].p; CP a=p[i?i-1:0],b=p[i],c=p[i+1],d=p[i+2<n?i+2:n-1];
      SP q; q.x=1000*cr(a.x,b.x,c.x,d.x,t); q.z=1000*cr(a.z,b.z,c.z,d.z,t); q.f=mix(b.f,c.f,t); q.w=mix(b.w,c.w,ss(0,1,t)*0.5f+t*0.5f);
      if(k){ float dx=q.x-sp[v][k-1].x,dz=q.z-sp[v][k-1].z; s+=sqrtf(dx*dx+dz*dz);} q.s=s; sp[v][k++]=q; }
    ns[v]=k; }
}
// champ de distance par vallee : d (lateral signe), s, f, w
typedef struct { float *d,*s,*f,*w; } VF;
static void vfield(int v,int R,float cell,VF *o){
  o->d=al((size_t)R*R); o->s=al((size_t)R*R); o->f=al((size_t)R*R); o->w=al((size_t)R*R);
  float *best=al((size_t)R*R); for(int i=0;i<R*R;i++){best[i]=1e18f;o->d[i]=1e9f;}
  float half=R*cell*0.5f;
  for(int k=0;k+1<ns[v];k++){ SP a=sp[v][k],b=sp[v][k+1]; float rr=V[v].reach+fmaxf(a.w,b.w);
    int x0=(int)((fminf(a.x,b.x)-rr+half)/cell),x1=(int)((fmaxf(a.x,b.x)+rr+half)/cell)+1,z0=(int)((fminf(a.z,b.z)-rr+half)/cell),z1=(int)((fmaxf(a.z,b.z)+rr+half)/cell)+1;
    if(x0<0)x0=0; if(z0<0)z0=0; if(x1>R)x1=R; if(z1>R)z1=R;
    float ex=b.x-a.x,ez=b.z-a.z,L2=ex*ex+ez*ez+1e-6f,L=sqrtf(L2);
    for(int j=z0;j<z1;j++) for(int i=x0;i<x1;i++){ float px=i*cell-half-a.x,pz=j*cell-half-a.z; float t=cl((px*ex+pz*ez)/L2,0,1);
      float qx=px-ex*t,qz=pz-ez*t,d2=qx*qx+qz*qz; int id=j*R+i; if(d2<best[id]){ best[id]=d2; float sgn=(ex*pz-ez*px)>0?1:-1; o->d[id]=sgn*sqrtf(d2); o->s[id]=a.s+L*t; o->f[id]=mix(a.f,b.f,t); o->w[id]=mix(a.w,b.w,t);} } }
  free(best);
}

// ---------- cote ----------
static float coastP[][2]={{-10.3,-1.0},{-9.5,-3.6},{-10.0,-6.1},{-8.5,-8.2},{-5.3,-8.8},{-2.7,-8.3},{0.2,-9.3},{3.4,-8.9},{6.2,-9.4},{8.9,-8.0},{10.2,-5.3},{9.6,-2.2},{10.4,0.6},{9.5,3.4},{8.8,5.7},{7.0,7.3},{4.0,8.0},{1.0,7.9},{-1.5,7.3},{-2.7,8.3},{-4.4,7.7},{-6.4,7.7},{-7.7,8.9},{-9.3,7.0},{-10.4,4.4},{-9.7,2.6}};
#define NC ((int)(sizeof(coastP)/sizeof(coastP[0])))
static float *coastSD; // M x M
static void coast(void){
  int K=NC*12; float (*q)[2]=malloc(sizeof(float)*2*(K+1));
  for(int i=0;i<NC;i++) for(int j=0;j<12;j++){ float t=j/12.f; for(int c=0;c<2;c++) q[i*12+j][c]=1000*cr(coastP[(i+NC-1)%NC][c],coastP[i][c],coastP[(i+1)%NC][c],coastP[(i+2)%NC][c],t); }
  q[K][0]=q[0][0];q[K][1]=q[0][1];
  coastSD=al(M*M); float cell=CELL*N/M;
  for(int j=0;j<M;j++) for(int i=0;i<M;i++){ float x=i*cell-HALF,z=j*cell-HALF;
    float wx=x+fbm(x/2300,z/2300,3,0.5f,11)*520+fbm(x/420,z/420,3,0.55f,12)*120, wz=z+fbm(x/2300,z/2300,3,0.5f,13)*520+fbm(x/420,z/420,3,0.55f,14)*120;
    float soft=ss(5200,6600,z)*ss(-1500,-300,x)*ss(8200,6800,x); wx=mix(wx,x+fbm(x/1900,z/1900,3,0.5f,11)*330,soft); wz=mix(wz,z+fbm(x/1700,z/1700,3,0.5f,13)*420+fbm(x/360,z/360,3,0.5f,15)*45,soft);
    float b=1e18f; int in=0;
    for(int k=0;k<K;k++){ float ax=q[k][0],az=q[k][1],ex=q[k+1][0]-ax,ez=q[k+1][1]-az,px=wx-ax,pz=wz-az; float t=cl((px*ex+pz*ez)/(ex*ex+ez*ez+1e-6f),0,1); float dx=px-ex*t,dz=pz-ez*t,d=dx*dx+dz*dz; if(d<b)b=d;
      if((az>wz)!=(q[k+1][1]>wz) && wx<ex*(wz-az)/(q[k+1][1]-az)+ax) in=!in; }
    coastSD[j*M+i]=(in?1:-1)*sqrtf(b); }
  free(q);
}

// ---------- FastScape ----------
typedef struct { float h; int i; } HN;
static HN *hp; static int hn;
static inline void hpush(float h,int i){ int k=hn++; while(k){ int p=(k-1)>>1; if(hp[p].h<=h)break; hp[k]=hp[p]; k=p;} hp[k].h=h; hp[k].i=i; }
static inline HN hpop(void){ HN r=hp[0],x=hp[--hn]; int k=0; for(;;){ int c=2*k+1; if(c>=hn)break; if(c+1<hn&&hp[c+1].h<hp[c].h)c++; if(hp[c].h>=x.h)break; hp[k]=hp[c]; k=c;} hp[k]=x; return r; }
static const int DX[8]={1,-1,0,0,1,1,-1,-1},DY[8]={0,0,1,-1,1,-1,1,-1};
static void route(int R,const float *h,int *order,int *rcv,int *cnt,uint8_t *done,float *fill){
  int nO=0; memset(done,0,(size_t)R*R); hn=0;
  for(int j=0;j<R;j++) for(int i=0;i<R;i++){ int id=j*R+i; if(h[id]<=0.0f||i==0||j==0||i==R-1||j==R-1){ done[id]=1; rcv[id]=id; fill[id]=h[id]; hpush(h[id],id);} }
  while(hn){ HN c=hpop(); int id=c.i; order[nO++]=id; int x=id%R,y=id/R;
    for(int k=0;k<8;k++){ int nx=x+DX[k],ny=y+DY[k]; if(nx<0||ny<0||nx>=R||ny>=R)continue; int q=ny*R+nx; if(done[q])continue; done[q]=1; float f=h[q]; if(f<=c.h)f=c.h+1e-3f; fill[q]=f; rcv[q]=id; hpush(f,q);} }
  for(int k=0;k<nO;k++){ int id=order[k]; if(rcv[id]==id)continue; int x=id%R,y=id/R; float bs=0; int b=rcv[id]; for(int d=0;d<8;d++){ int nx=x+DX[d],ny=y+DY[d]; if(nx<0||ny<0||nx>=R||ny>=R)continue; int q=ny*R+nx; float s=(fill[id]-fill[q])*(d<4?1.f:0.70710678f); if(s>bs){bs=s;b=q;} } rcv[id]=b; }
  *cnt=nO;
}

static float bic(const float*a,int R,float x,float y){
  x=cl(x,1,R-3.001f); y=cl(y,1,R-3.001f); int xi=(int)x,yi=(int)y; float fx=x-xi,fy=y-yi,r[4];
  for(int j=0;j<4;j++){ const float*p=a+(yi-1+j)*R+xi-1; r[j]=cr(p[0],p[1],p[2],p[3],fx);} return cr(r[0],r[1],r[2],r[3],fy);
}
static float bil(const float*a,int R,float x,float y){ x=cl(x,0,R-1.001f); y=cl(y,0,R-1.001f); int xi=(int)x,yi=(int)y; float fx=x-xi,fy=y-yi; const float*p=a+yi*R+xi; return mix(mix(p[0],p[1],fx),mix(p[R],p[R+1],fx),fy); }
static void blur(float*a,int R,int r,int it){ float*t=al((size_t)R*R); for(int k=0;k<it;k++){ for(int j=0;j<R;j++){ float s=0; float*p=a+j*R; for(int i=-r;i<=r;i++)s+=p[i<0?0:i>=R?R-1:i]; for(int i=0;i<R;i++){ t[j*R+i]=s/(2*r+1); int o=i-r,n=i+r+1; s+=p[n>=R?R-1:n]-p[o<0?0:o]; } }
  for(int i=0;i<R;i++){ float s=0; for(int j=-r;j<=r;j++)s+=t[(j<0?0:j>=R?R-1:j)*R+i]; for(int j=0;j<R;j++){ a[j*R+i]=s/(2*r+1); int o=j-r,n=j+r+1; s+=t[(n>=R?R-1:n)*R+i]-t[(o<0?0:o)*R+i]; } } } free(t); }

static void dump(const char*n,const void*p,size_t s){ char b[256]; sprintf(b,"sortie/%s",n); FILE*f=fopen(b,"wb"); fwrite(p,1,s,f); fclose(f); printf("ecrit %s (%.1f Mo)\n",n,s/1e6); }

// ---------- plateau ----------
static float plateau(float x,float z){
  float X=x/1000,Z=z/1000;
  float wx=x+fbm(x/1800,z/1800,4,0.5f,21)*500, wz=z+fbm(x/1800,z/1800,4,0.5f,22)*500;
  float h=470+150*fbm(wx/4200,wz/4200,4,0.5f,23);
  h-=190*ss(1.0f,6.2f,Z);                                   // le sud s'abaisse
  h+=70*ss(6.0f,8.5f,X);
  // massif alpin au nord-ouest
  float d=hypotf(X+6.6f,(Z+4.3f)*1.05f); float a=ss(4.0f,0.8f,d);
  h+=a*(120+760*powf(ridged(wx/2600,wz/2600,5,0.48f,24),1.25f));
  d=hypotf(X+2.9f,Z+6.7f); a=ss(2.4f,0.4f,d); h+=a*(40+420*powf(ridged(wx/2100,wz/2100,5,0.5f,25),1.2f));
  // calotte glaciaire
  d=hypotf((X-4.9f)/1.15f,Z+5.1f); { float q=cl(1-d*d/(4.0f*4.0f),0,1); h+=330*sqrtf(q)*(0.62f+0.75f*ridged(wx/1500,wz/1500,5,0.5f,29)); }
  // cretes est
  d=hypotf(X-9.0f,(Z-1.6f)*0.7f); a=ss(2.2f,0.3f,d); h+=a*(60+330*powf(ridged(wx/1900,wz/1900,5,0.5f,26),1.2f));
  // crete ouest au sud du fjord
  d=hypotf((X+7.6f)*0.8f,Z-3.1f); a=ss(2.3f,0.3f,d); h+=a*(80+440*powf(ridged(wx/2000,wz/2000,5,0.5f,27),1.2f));
  h+=16*fbm(x/300,z/300,4,0.55f,28);
  return h;
}

int main(int argc,char**argv){
  int fast=argc>1&&atoi(argv[1])==1;
  for(int i=0;i<1024;i++){ CT[i]=cosf(i*6.2831853f/1024); ST[i]=sinf(i*6.2831853f/1024); }
  splines(); coast(); puts("cote et vallees");
  // ---- forme directrice a 1024 ----
  float cm=CELL*N/M; float *h=al(M*M),*Kf=al(M*M); VF vf[16];
  for(int v=0;v<NV;v++) vfield(v,M,cm,&vf[v]);
  for(int j=0;j<M;j++) for(int i=0;i<M;i++){ int id=j*M+i; float x=i*cm-HALF,z=j*cm-HALF; float hpv=plateau(x,z); float c=coastSD[id];
    // falaises cotieres
    float n1=fbm(x/700,z/700,4,0.55f,41); float cc=c+n1*160;
    float prof= cc<0? -fminf(70,(-cc)*0.11f) : cc<26? cc*0.16f : 4.2f+(cc-26)*(1.55f+0.5f*n1);
    if(prof>150) prof=150+(prof-150)*0.55f;
    float H=smin(hpv,prof,40);
    float K=1.0f+0.5f*fbm(x/900,z/900,3,0.5f,42);
    for(int v=0;v<NV;v++){ float d=fabsf(vf[v].d[id]); if(d>1e8f)continue; float w=vf[v].w[id],f=vf[v].f[id];
      float depth=fmaxf(H-f,1); float amp=cl(depth*0.55f,0,230); if(v==5)amp=26;
      float e=d-w+(fbm(x/(v==5?170:760),z/(v==5?170:760),4,0.55f,50+v)*amp)+(v==5?0:fbm(x/220,z/220,3,0.5f,60+v)*amp*0.22f);
      if(v==0&&e>0&&f<14) e*=ss(-200,1400,e)*0.8f+0.2f; // le sandur s'elargit en douceur
      { float dn=d/fmaxf(w,1); f+= (v==5?1.2f:3.4f)*fbm(x/330,z/330,4,0.55f,140+v)+ (v==5?0:(2.2f*dn*dn-0.6f))+ (f>-40&&f<16?5.5f*fbm(x/900,z/900,3,0.5f,150+v):0); if(vf[v].f[id]>1.0f&&v!=2&&v!=3&&v!=6&&c>260) f=fmaxf(f,0.7f); }
      float y; if(e<=0) y=f; else { float t1=V[v].tal*(1+0.25f*n1),t2=V[v].cliff; float tl=0.30f*depth; float et=tl/t1; float cb=0.80f*depth; float ec=(cb-tl)/t2;
        float ee=e; if(v==5){ y=f+ (ee<18? ee*0.35f : 6.3f+(ee-18)*t2); }
        else if(ee<et){ float q=ee/et; y=f+tl*(0.35f*q+0.65f*q*q); } else if(ee<et+ec) y=f+tl+(ee-et)*t2; else y=f+cb+(ee-et-ec)*0.52f; }
      float k=cl(depth*0.10f,1,34); if(v==5)k=9; H=smin(H,y,k); if(e<=8) H=fminf(H,f); if(e<0) K*=0.02f; }
    if(c<300){ float bp= c<0? -fminf(70,(-c)*0.075f) : c*0.018f+0.25f; if(H>bp&&H<14) H=mix(bp,H,ss(0,300,c)); }
    h[id]=H; Kf[id]=K; }
  // piton isole sur le sandur + ilots
  { struct{float x,z,rx,rz,h,ro;} I[]={{4.15,6.45,640,400,236,0.45f},{-1.1,5.9,300,210,120,1.1f},{10.7,7.7,420,300,150,0.3f},{-11.2,-3.9,330,240,120,-0.5f},{11.3,-7.6,300,360,140,0.2f}};
    for(int k=0;k<5;k++) for(int j=0;j<M;j++) for(int i=0;i<M;i++){ int id=j*M+i; float x=i*cm-HALF-I[k].x*1000,z=j*cm-HALF-I[k].z*1000; if(fabsf(x)>1600||fabsf(z)>1600)continue; float c=cosf(I[k].ro),s=sinf(I[k].ro); float u=(x*c+z*s)/I[k].rx,v=(-x*s+z*c)/I[k].rz; float X=i*cm,Z=j*cm; float r=sqrtf(u*u+v*v)+0.24f*fbm(X/330,Z/330,4,0.55f,70+k); float R=fminf(I[k].rx,I[k].rz); float e=(1-r)*R;
      float base=h[id]; float top=I[k].h*(0.86f+0.14f*fbm(X/260,Z/260,3,0.5f,80+k)*2); float y= e<-60? -1e3f : e<0? base+(e+60)*0.55f : base+33+e*2.1f; if(k>=2&&e<-60) y=-70-e*-0.1f; y=smin(y,top,26); if(y>h[id]) { h[id]=y; Kf[id]=0.5f; } } }
  // ---- FastScape ----
  int *order=malloc(4*M*M),*rcv=malloc(4*M*M),cnt; uint8_t*done=malloc(N*N); float*fill=al(N*N),*A=al(N*N); hp=malloc(sizeof(HN)*(N*N+8));
  int steps=fast?14:46; float KT=3.4f;
  for(int t=0;t<steps;t++){ route(M,h,order,rcv,&cnt,done,fill); for(int i=0;i<M*M;i++)A[i]=cm*cm; for(int k=cnt-1;k>=0;k--){ int i=order[k]; if(rcv[i]!=i)A[rcv[i]]+=A[i]; }
    for(int k=0;k<cnt;k++){ int i=order[k],r=rcv[i]; if(r==i)continue; int dx=abs(i%M-r%M),dy=abs(i/M-r/M); float L=(dx+dy==2?1.41421f:1.f)*cm; float F=Kf[i]*KT/steps*powf(fminf(A[i],2.0e7f),0.45f)/L; h[i]=(h[i]+F*h[r])/(1+F); }
    // diffusion de versant legere
    float*d=fill; for(int j=1;j<M-1;j++)for(int i=1;i<M-1;i++){int q=j*M+i; d[q]=h[q-1]+h[q+1]+h[q-M]+h[q+M]-4*h[q];} for(int j=1;j<M-1;j++)for(int i=1;i<M-1;i++){int q=j*M+i; if(h[q]>1) h[q]+=0.020f*d[q];}
  }
  puts("erosion fluviale");
  // ---- passage a 2048 + details ----
  float *H=al(N*N),*rock=al(N*N);
  for(int j=0;j<N;j++) for(int i=0;i<N;i++){ int id=j*N+i; float u=(i+0.5f)*M/(float)N-0.5f,v=(j+0.5f)*M/(float)N-0.5f; float y=bic(h,M,u,v); H[id]=y; }
  for(int v=0;v<NV;v++){ free(vf[v].d);free(vf[v].s);free(vf[v].f);free(vf[v].w); vfield(v,N,CELL,&vf[v]); }
  float *fl=al(N*N); // appartenance aux fonds de vallee
  for(int i=0;i<N*N;i++) for(int v=0;v<NV;v++){ if(vf[v].d[i]>1e8f)continue; float e=fabsf(vf[v].d[i])-vf[v].w[i]; float k=ss(60,-60,e)*ss(vf[v].f[i]+14,vf[v].f[i]+3,H[i]); if(k>fl[i])fl[i]=k; }
  for(int j=1;j<N-1;j++) for(int i=1;i<N-1;i++){ int id=j*N+i; float x=i*CELL-HALF,z=j*CELL-HALF; float sx=(H[id+1]-H[id-1])/(2*CELL),sz=(H[id+N]-H[id-N])/(2*CELL),s=sqrtf(sx*sx+sz*sz); rock[id]=s; }
  blur(rock,N,3,2);
  float *H2=al(N*N); memcpy(H2,H,sizeof(float)*N*N);
  for(int j=1;j<N-1;j++) for(int i=1;i<N-1;i++){ int id=j*N+i; float x=i*CELL-HALF,z=j*CELL-HALF; if(H[id]<-8)continue; float s=cl(rock[id],0,1.6f); float a=(1-fl[id])*(1.2f+15*ss(0.12f,0.9f,s)); if(a<0.05f)continue;
    float n=ridged(x/190+0.3f*pn(x/90,z/90,91),z/190,4,0.55f,90)-0.45f; float n2=fbm(x/85,z/85,4,0.55f,92); H2[id]=H[id]+a*(n*1.3f+n2*0.8f);
    // gradins de coulees basaltiques
    float per=34+10*pn(x/2500,z/2500,93); float yy=H2[id]+22*fbm(x/1900,z/1900,3,0.5f,94); float q=yy/per,fr=q-floorf(q); float ter=(floorf(q)+ss(0.30f,0.78f,fr))*per; float g=ss(0.10f,0.32f,s)*ss(1.5f,0.8f,s)*(1-fl[id])*0.62f*ss(3,30,H[id]); H2[id]+= (ter-yy)*g; }
  memcpy(H,H2,sizeof(float)*N*N);
  puts("details");
  // ---- gouttes ----
  { int drops=fast?250000:1700000; uint32_t s=77; const float inertia=0.08f,cap=5.0f,dep=0.22f,ero=0.30f,evap=0.018f,grav=5.f; int BR=2;
    float bw[25]; float sum=0; int bo[25],bn=0; for(int y=-BR;y<=BR;y++)for(int x=-BR;x<=BR;x++){ float d=sqrtf(x*x+y*y); if(d<=BR){ bw[bn]=BR-d+0.35f; sum+=bw[bn]; bo[bn++]=y*N+x; } } for(int i=0;i<bn;i++)bw[i]/=sum;
    for(int n=0;n<drops;n++){ s=s*1664525u+1013904223u; float x=4+r01(h2(n,1,s))*(N-9),y=4+r01(h2(n,2,s))*(N-9),dx=0,dy=0,sp_=1,w=1,sed=0;
      if(bil(H,N,x,y)<2)continue;
      for(int t=0;t<72;t++){ int xi=(int)x,yi=(int)y,id=yi*N+xi; float u=x-xi,v=y-yi; float a=H[id],b=H[id+1],c=H[id+N],d=H[id+N+1]; float gx=((b-a)*(1-v)+(d-c)*v)/CELL,gy=((c-a)*(1-u)+(d-b)*u)/CELL; float h0=mix(mix(a,b,u),mix(c,d,u),v);
        dx=dx*inertia-gx*(1-inertia); dy=dy*inertia-gy*(1-inertia); float l=sqrtf(dx*dx+dy*dy); if(l<1e-6f)break; dx/=l;dy/=l; x+=dx;y+=dy; if(x<4||y<4||x>N-5||y>N-5)break;
        float h1=bil(H,N,x,y),dh=(h1-h0)/CELL; float C=fmaxf(-dh,0.012f)*sp_*w*cap; float f=(1-fl[id]);
        if(h1<0.5f)break;
        if(sed>C||dh>0){ float q=dh>0?fminf(dh,sed):(sed-C)*dep; sed-=q; q*=CELL*0.6f; H[id]+=q*(1-u)*(1-v);H[id+1]+=q*u*(1-v);H[id+N]+=q*(1-u)*v;H[id+N+1]+=q*u*v; }
        else { float q=fminf((C-sed)*ero,-dh)*f; sed+=q; q*=CELL*0.6f; for(int k=0;k<bn;k++)H[id+bo[k]]-=q*bw[k]; }
        sp_=sqrtf(fmaxf(sp_*sp_-dh*grav,0.01f)); if(sp_>3.2f)sp_=3.2f; w*=1-evap; } } }
  puts("ravinement");
  // ---- eboulis : limite les pentes non rocheuses ----
  { float*d=al(N*N); for(int it=0;it<(fast?6:26);it++){ memset(d,0,sizeof(float)*N*N); for(int j=2;j<N-2;j++)for(int i=2;i<N-2;i++){ int id=j*N+i; float hh=H[id]; if(hh<-60)continue; float tal=mix(0.95f,2.6f,ss(0.7f,1.3f,rock[id])); float mxs=0; int b=-1; for(int k=0;k<8;k++){ int q=id+DY[k]*N+DX[k]; float sl=(hh-H[q])/(CELL*(k<4?1.f:1.41421f)); if(sl>mxs){mxs=sl;b=q;} } if(mxs>tal){ float m=(mxs-tal)*CELL*0.22f; d[id]-=m; d[b]+=m; } } for(int i=0;i<N*N;i++)H[i]+=d[i]; } free(d); }
  // ---- gradins basaltiques (paysage de trapps, comme aux Feroe) ----
  { float*Hb=al(N*N),*sb=al(N*N); memcpy(Hb,H,sizeof(float)*N*N); blur(Hb,N,2,2); for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){ int id=j*N+i; sb[id]=hypotf(Hb[id+1]-Hb[id-1],Hb[id+N]-Hb[id-N])/(2*CELL); } blur(sb,N,2,1);
    for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){ int id=j*N+i; if(H[id]<6)continue; float x=i*CELL,z=j*CELL; float g=ss(0.20f,0.42f,sb[id])*ss(1.75f,1.05f,sb[id])*(1-fl[id])*ss(6,40,H[id]); if(g<0.01f)continue; g*=0.35f+0.65f*ss(-0.35f,0.25f,fbm(x/1500,z/1500,3,0.5f,95)); float per=40; float yy=H[id]+30*fbm(x/2600,z/2600,3,0.5f,94)+0.012f*(x-z)*0.35f+3.5f*fbm(x/130,z/130,3,0.5f,96); float q=yy/per,k=floorf(q),fr=q-k; float th=0.42f+0.22f*(r01(h2((int)k,3,97))-0.5f); float w=0.17f; float ter=(k+ (fr<th-w?0.16f*fr/(th-w):fr>th+w?0.84f+0.16f*(fr-th-w)/(1-th-w):0.16f+0.68f*ss(th-w,th+w,fr)))*per; H[id]+=(ter-yy)*g*0.86f; } free(Hb);free(sb); }
  // ---- lissage des pointes d'une maille, sauf en pleine falaise ----
  { float*t=al(N*N); for(int it=0;it<2;it++){ memcpy(t,H,sizeof(float)*N*N); for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){ int id=j*N+i; if(H[id]<-8)continue; float b=(t[id]*4+2*(t[id-1]+t[id+1]+t[id-N]+t[id+N])+t[id-N-1]+t[id-N+1]+t[id+N-1]+t[id+N+1])/16; H[id]=mix(t[id],b,0.85f*ss(1.25f,0.65f,rock[id])+0.12f); } } free(t); }
  // ---- glace ----
  float *ice=al(N*N),*iceH=al(N*N);
  { typedef struct{float x,z,h,w;} G; G ga[]={{4.7,-4.6,985,950},{4.3,-3.9,860,800},{3.98,-3.25,700,640},{3.72,-2.75,560,520},{3.48,-2.25,425,430},{3.30,-1.75,300,340},{3.12,-1.32,196,270}}, gc[]={{5.25,-6.5,800,640},{5.55,-7.35,560,430},{5.85,-8.2,300,330},{6.05,-8.9,130,340},{6.2,-9.5,34,380},{6.3,-9.9,24,380}}, gb[]={{6.0,-5.0,960,700},{6.5,-4.5,820,430},{6.9,-4.0,610,360},{7.25,-3.55,450,280},{7.55,-3.1,330,210}}; struct{G*g;int n;} T[3]={{ga,7},{gb,5},{gc,6}};
    float *Hs=al(N*N); memcpy(Hs,H,sizeof(float)*N*N); blur(Hs,N,26,2);
    for(int j=0;j<N;j++)for(int i=0;i<N;i++){ int id=j*N+i; float x=i*CELL-HALF,z=j*CELL-HALF,X=x/1000,Z=z/1000; float dx=(X-4.9f)/1.16f,dz=Z+5.15f; float r=hypotf(dx,dz),an=atan2f(dz,dx); if(r>6.5f)continue;
      float R=3.15f*(1+0.17f*pn(cosf(an)*1.7f+5,sinf(an)*1.7f,104)+0.09f*pn(cosf(an)*4.5f,sinf(an)*4.5f+3,105))+0.16f*fbm(x/700,z/700,4,0.55f,106);
      float hh=H[id],ih=-1e9f; if(r<R){ float q=r/R; ih=700+430*powf(1-powf(q,1.7f),0.62f)+9*fbm(x/600,z/600,3,0.5f,101); ih=smin(ih,Hs[id]+200+120*(1-q),120); }
      for(int g=0;g<3;g++){ G*P=T[g].g; int n=T[g].n; float bd=1e9f,bh=0,bt=0; for(int k=0;k<n-1;k++){ float ex=P[k+1].x-P[k].x,ez=P[k+1].z-P[k].z; float t=cl(((X-P[k].x)*ex+(Z-P[k].z)*ez)/(ex*ex+ez*ez),0,1); float dd=hypotf(X-P[k].x-ex*t,Z-P[k].z-ez*t)*1000/mix(P[k].w,P[k+1].w,t); if(dd<bd){bd=dd;bh=mix(P[k].h,P[k+1].h,t);bt=k+t;} }
        float e=bd+0.16f*fbm(x/230,z/230,3,0.5f,102+g); if(e<1.12f){ float dome=bh+52*(1-e*e)+2.6f*fbm(x/110,z/110,3,0.5f,103); float en=ss(n-1.02f,n-1.55f,bt); dome-=(1-en)*(g==2?0:62); if(g==2&&bt>4.55f)dome=-1e9f; if(dome>-1e8f)ih=ih<-1e8f?dome:smax(ih,dome,46); } }
      iceH[id]=ih; if(ih>-1e8f) H[id]=smax(hh,ih,22); }
    float*Hi=al(N*N),*wm=al(N*N); memcpy(Hi,H,sizeof(float)*N*N); for(int i=0;i<N*N;i++) wm[i]=iceH[i]>Hs[i]-60&&iceH[i]>-1e8f?1:0; blur(wm,N,5,2); blur(Hi,N,4,2); for(int i=0;i<N*N;i++) H[i]=mix(H[i],Hi[i],ss(0.02f,0.75f,wm[i])); free(Hi);
    float*Ht=al(N*N); memcpy(Ht,H,sizeof(float)*N*N); for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){ int id=j*N+i; if(iceH[id]<-1e8f)continue; float x=i*CELL,z=j*CELL; float sl_=hypotf(Ht[id+1]-Ht[id-1],Ht[id+N]-Ht[id-N])/(2*CELL); ice[id]=ss(-26,-6,iceH[id]-Ht[id]+6*fbm(x/150,z/150,3,0.5f,107))*ss(1.35f,0.85f,sl_+0.25f*fbm(x/110,z/110,3,0.5f,108)); } free(Ht); free(wm); free(Hs); }
  // ---- cones volcaniques, lac de cratere ----
  float *lake=al(N*N);
  { struct{float x,z,r,h,cr;} C[]={{-2.75,4.75,330,105,0.40f},{-2.25,4.25,240,74,0.36f},{-1.72,3.80,400,128,0.46f},{-1.18,3.28,260,82,0.38f},{-0.80,2.93,200,58,0.34f},{-3.25,5.15,210,60,0.36f},{6.55,0.05,360,112,0.42f}};
    for(int k=0;k<7;k++){ float bx=C[k].x*1000,bz=C[k].z*1000; float base=bil(H,N,(bx+HALF)/CELL,(bz+HALF)/CELL); int R=(int)(C[k].r*1.7f/CELL); int ci=(int)((bx+HALF)/CELL),cj=(int)((bz+HALF)/CELL); for(int j=cj-R;j<=cj+R;j++)for(int i=ci-R;i<=ci+R;i++){ int id=j*N+i; float x=i*CELL-HALF,z=j*CELL-HALF; float r=hypotf(x-bx,z-bz)/C[k].r+0.10f*fbm(x/140,z/140,3,0.5f,160+k); float c=C[k].cr; float y=-1e9f; if(r<1.55f){ float rim=C[k].h*(1+0.16f*pn(x/160,z/160,170+k)); if(r>c) y=base+rim*powf(cl((1.5f-r)/(1.5f-c),0,1),1.35f); else { float q=r/c; y=base+rim*(0.34f+0.66f*q*q*q); } y-=6; } if(y>H[id]-5){ H[id]=smax(H[id],y,9); } if(r<c&&(k==2||k==6)){ float lv=base+C[k].h*0.44f; if(H[id]<lv+0.4f){ H[id]=lv; lake[id]=1; } } } } }
  // ---- fonds de vallee : tresses (isolignes de bruit etirees selon le courant) ----
  // riv4 = 0.5 + distance signee / 80 m (positif dans l'eau)
  int R4=4096; float *riv4=al((size_t)R4*R4); for(size_t i=0;i<(size_t)R4*R4;i++)riv4[i]=-40;
  float *fdx=al(N*N),*fdy=al(N*N);
  { struct{int v; float big,mid,small,belt;} B[]={{0,30,13,6.5f,0.84f},{1,19,9,5,0.80f},{4,8,6,3.2f,0.7f},{3,9,6,3.2f,0.7f}};
    for(int b=0;b<4;b++){ int v=B[b].v; float*vd=vf[v].d,*vs=vf[v].s,*vw=vf[v].w; uint32_t sd=500+b*40;
      for(int j=0;j<R4;j++)for(int i=0;i<R4;i++){ float u=(i+0.5f)*0.5f-0.5f,w=(j+0.5f)*0.5f-0.5f; int q=(int)cl(w+0.5f,1,N-2)*N+(int)cl(u+0.5f,1,N-2); if(vd[q]>1e8f)continue; float d=bil(vd,N,u,w),s_=bil(vs,N,u,w),W=vw[q]; if(fabsf(d-vd[q])>40||fabsf(d)>W*1.05f)continue; if(fl[q]<0.15f||H[q]<-1.5f)continue;
        // relief du fond : l'eau evite ce qui depasse
        float up=cl((bil(H,N,u,w)-vf[v].f[q]-3.5f)/3.0f,0,1.5f);
        float sc=powf(W/500.f,0.42f); // les chenaux s'ecartent en aval sans grossir autant
        float a=s_,l=d; float swing=W*0.24f*sinf(a/1450+b*2.1f)+W*0.12f*sinf(a/610+1.3f+b); float bel=(fabsf(l-swing))/(W*B[b].belt); // ceinture active
        l+=30*sc*fbm(a/(520*sc),l/260,3,0.5f,sd+1); a+=40*fbm(a/300,l/160,2,0.5f,sd+2);
        float best=-1e9f; for(int o=0;o<4;o++){ float La=(o==0?760:o==1?430:o==2?230:130)*(0.35f+0.65f*sc*sc),Ld=(o==0?118:o==1?70:o==2?37:21)*sc; float wd=(o==0?B[b].big:o==1?B[b].mid:o==2?B[b].small:B[b].small*0.5f);
            float e=1.5f; float n0=pn(a/La,l/Ld,sd+10+o*3),nx=pn((a+e)/La,l/Ld,sd+10+o*3),ny=pn(a/La,(l+e)/Ld,sd+10+o*3); float g=hypotf(nx-n0,ny-n0)/e+0.10f/Ld; float dist=fabsf(n0)/g;
            float flow_=0.72f+0.55f*fbm(a/900+o,l/(210*sc),3,0.5f,sd+30+o); float lim=o==0?0.62f:o==1?0.86f:1.02f; flow_*=ss(lim+0.16f,lim-0.22f,bel); if(o>=2) flow_*=ss(-0.12f,0.34f,fbm(a/520,l/(120*sc),3,0.5f,sd+40+o)); float ww=wd*flow_-(o>=2?0.4f:0.8f); float sg=ww-dist; if(ww<0.5f)sg=fminf(sg,-6-(0.5f-ww)*6); if(sg>best)best=sg; }
        float mg=ss(1.0f,0.90f,fabsf(d)/W); best-= (1-mg)*30+up*26; size_t k=(size_t)j*R4+i; if(best>riv4[k])riv4[k]=best; }
      // direction du courant
      for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){ int id=j*N+i; if(vd[id]>1e8f||fabsf(vd[id])>vw[id]*1.1f||fl[id]<0.1f)continue; float gx=vs[id+1]-vs[id-1],gy=vs[id+N]-vs[id-N],g=hypotf(gx,gy)+1e-6f; if(g<60){ fdx[id]=gx/g; fdy[id]=gy/g; } } } }
  puts("tresses");
  // lacs naturels (cuvettes) puis ruisseaux par accumulation de drainage
  { int *o2=malloc(4*N*N),*r2=malloc(4*N*N); float*Hr=al(N*N); for(int j=0;j<N;j++)for(int i=0;i<N;i++){int id=j*N+i; float x=i*CELL,z=j*CELL; Hr[id]=H[id]+fl[id]*2.6f*fbm(x/190,z/190,3,0.55f,131)+(H[id]<=0?0:0.02f);} route(N,Hr,o2,r2,&cnt,done,fill);
    { uint8_t*seen=calloc(N*N,1); int*st=malloc(4*N*N); for(int i0=0;i0<N*N;i0++){ if(seen[i0]||H[i0]<4||fill[i0]-Hr[i0]<2.2f||fl[i0]>0.2f||ice[i0]>0.2f)continue; int n=0,top=0; st[top++]=i0; seen[i0]=1; float lv=fill[i0]; while(n<top){ int c=st[n++]; for(int k=0;k<4;k++){ int q=c+DY[k]*N+DX[k]; if(q<0||q>=N*N||seen[q]||H[q]<4||fill[q]-Hr[q]<0.25f)continue; seen[q]=1; st[top++]=q; } } if(top>=60&&top<5200){ for(int k=0;k<top;k++){ H[st[k]]=lv; lake[st[k]]=1; } } } free(seen);free(st); }
    for(int i=0;i<N*N;i++)A[i]=CELL*CELL*(1+3*ice[i]); for(int k=cnt-1;k>=0;k--){int i=o2[k]; if(r2[i]!=i)A[r2[i]]+=A[i];}
    float (*P)[2]=malloc(sizeof(float)*2*N*N),(*P2)[2]=malloc(sizeof(float)*2*N*N); int*md=malloc(4*N*N); for(int i=0;i<N*N;i++){ md[i]=-1; int x0=i%N,y0=i/N; P[i][0]=(x0+0.5f)*12+26*pn(x0*0.13f,y0*0.13f,121); P[i][1]=(y0+0.5f)*12+26*pn(x0*0.13f,y0*0.13f,122); }
    const float AT=0.42e6f; for(int k=0;k<cnt;k++){ int i=o2[k],r=r2[i]; if(r!=i&&A[i]>=AT&&(md[r]<0||A[i]>A[md[r]]))md[r]=i; }
    for(int it=0;it<14;it++){ for(int i=0;i<N*N;i++){ P2[i][0]=P[i][0];P2[i][1]=P[i][1]; if(A[i]<AT||md[i]<0||r2[i]==i)continue; for(int c=0;c<2;c++)P2[i][c]=0.5f*P[i][c]+0.25f*(P[r2[i]][c]+P[md[i]][c]); } memcpy(P,P2,sizeof(float)*2*N*N); }
    for(int k=0;k<cnt;k++){ int i=o2[k],r=r2[i]; if(r==i||A[i]<AT||ice[i]>0.5f)continue; float a=A[i]; float dA=vf[0].d[i]<1e8f?fabsf(vf[0].d[i])/vf[0].w[i]:9,dB=vf[1].d[i]<1e8f?fabsf(vf[1].d[i])/vf[1].w[i]:9; if(fl[i]>0.6f&&(dA<0.55f||dB<0.55f))continue; float wd=2.3f+3.9f*powf(a/1e6f,0.36f); if(wd>24)wd=24; wd*=0.8f+0.5f*fabsf(pn(P[i][0]/170,P[i][1]/170,123));
      float X0=P[i][0],Y0=P[i][1],X1=P[r][0],Y1=P[r][1]; float ex=X1-X0,ey=Y1-Y0,l2=ex*ex+ey*ey+1e-5f; float rr=wd+36;
      for(int y=(int)((fminf(Y0,Y1)-rr)/6);y<=(int)((fmaxf(Y0,Y1)+rr)/6);y++)for(int x=(int)((fminf(X0,X1)-rr)/6);x<=(int)((fmaxf(X0,X1)+rr)/6);x++){ if(x<0||y<0||x>=R4||y>=R4)continue; float px=(x+0.5f)*6-X0,py=(y+0.5f)*6-Y0,t=cl((px*ex+py*ey)/l2,0,1); float m=wd-hypotf(px-ex*t,py-ey*t); size_t q=(size_t)y*R4+x; if(m>riv4[q])riv4[q]=m; }
      float l=sqrtf(l2); if(fl[i]<0.6f){ fdx[i]=ex/l; fdy[i]=ey/l; } }
    // lacs dans la carte d'eau
    { float*lb=al(N*N); memcpy(lb,lake,sizeof(float)*N*N); blur(lb,N,1,2); for(int y=0;y<R4;y++)for(int x=0;x<R4;x++){ float v=bil(lb,N,(x+0.5f)*0.5f-0.5f,(y+0.5f)*0.5f-0.5f); if(v>0.02f){ float m=(v-0.45f)*40; size_t q=(size_t)y*R4+x; if(m>riv4[q])riv4[q]=m; } } free(lb); }
    for(size_t i=0;i<(size_t)R4*R4;i++)riv4[i]=0.5f+cl(riv4[i],-40,40)/80;
    free(o2);free(r2);free(Hr); }
  puts("ruisseaux");
  // hauts-fonds autour des aiguilles et des arches (l'ecume suit la faible profondeur)
  { struct{float x,z,r;} K[]={{1.2,9.25,88},{0.62,9.05,24},{0.33,9.32,20},{0.50,9.62,15},{1.75,9.45,30},{0.9,9.75,25},{2.3,9.1,22},{-3.3,9.0,48},{-2.9,9.25,33},{-8.35,9.45,26},{-8.7,9.15,20},{10.1,6.6,50},{-7.1,0.52,92},{-9.4,0.75,42},{-5.7,0.1,28},{-10.9,3.2,33},{-10.4,-7.4,30},{-9.8,-8.5,22}};
    for(int k=0;k<18;k++){ float cx=(K[k].x*1000+HALF)/CELL-0.5f,cy=(K[k].z*1000+HALF)/CELL-0.5f; int R=(int)(K[k].r*3/CELL)+3; for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){ int x=(int)cx+i,y=(int)cy+j; if(x<0||y<0||x>=N||y>=N)continue; float d=hypotf(x-cx,y-cy)*CELL-K[k].r*0.72f; float t=d<0?-0.8f:-0.8f-d*0.34f; int id=y*N+x; if(t>H[id]&&H[id]<0)H[id]=t; } } }
  dump("H.f32",H,sizeof(float)*N*N); dump("ice.f32",ice,sizeof(float)*N*N); dump("flow.f32",A,sizeof(float)*N*N); dump("floor.f32",fl,sizeof(float)*N*N); dump("riv4.f32",riv4,sizeof(float)*(size_t)R4*R4); dump("lake.f32",lake,sizeof(float)*N*N); dump("fdx.f32",fdx,sizeof(float)*N*N); dump("fdy.f32",fdy,sizeof(float)*N*N); dump("coast.f32",coastSD,sizeof(float)*M*M);
  // axes utiles au jeu (canyon, fjord, vallees)
  { FILE*f=fopen("sortie/paths.json","w"); fprintf(f,"{"); for(int v=0;v<NV;v++){ fprintf(f,"%s\"%s\":[",v?",":"",V[v].name); int first=1; for(int k=0;k<ns[v];k+=6){ fprintf(f,"%s[%.0f,%.0f,%.0f,%.0f]",first?"":",",sp[v][k].x,sp[v][k].z,sp[v][k].f,sp[v][k].w); first=0;} fprintf(f,"]"); } fprintf(f,"}"); fclose(f); }
  return 0;
}
