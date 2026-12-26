// Masques de matiere et occlusion du ciel a partir du relief final
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
#define N 2048
#define CELL 12.0f
static float *ld(const char*n,size_t k){ char b[200]; sprintf(b,"sortie/%s",n); FILE*f=fopen(b,"rb"); float*p=malloc(k*4); if(fread(p,4,k,f)!=k)exit(2); fclose(f); return p; }
static void sv(const char*n,const float*p){ char b[200]; sprintf(b,"sortie/%s",n); FILE*f=fopen(b,"wb"); fwrite(p,4,(size_t)N*N,f); fclose(f); }
static inline float cl(float x,float a,float b){return x<a?a:x>b?b:x;}
static inline float ss(float a,float b,float x){ x=cl((x-a)/(b-a),0,1); return x*x*(3-2*x); }
static inline float mix(float a,float b,float t){return a+(b-a)*t;}
static inline uint32_t h2(int x,int y,uint32_t s){ uint32_t h=s*0x9E3779B9u+0x7F4A7C15u; h^=(uint32_t)x*0x85EBCA77u; h=(h<<13)|(h>>19); h*=0xC2B2AE3Du; h^=(uint32_t)y*0x27D4EB2Fu; h=(h<<17)|(h>>15); h*=0x165667B1u; h^=h>>15; h*=0x2C1B3C6Du; h^=h>>13; return h; }
static inline float gr(uint32_t h,float x,float y){ float a=(h&1023)*0.0061359231f; return cosf(a)*x+sinf(a)*y; }
static float pn(float x,float y,uint32_t s){ int xi=(int)floorf(x),yi=(int)floorf(y); float fx=x-xi,fy=y-yi; float u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10); float a=gr(h2(xi,yi,s),fx,fy),b=gr(h2(xi+1,yi,s),fx-1,fy),c=gr(h2(xi,yi+1,s),fx,fy-1),d=gr(h2(xi+1,yi+1,s),fx-1,fy-1); return 1.5f*mix(mix(a,b,u),mix(c,d,u),v); }
static float fbm(float x,float y,int o,float g,uint32_t s){ float a=1,t=0,n=0; for(int i=0;i<o;i++){ t+=a*pn(x,y,s+i*17); n+=a; a*=g; float X=x*1.62f-y*1.21f; y=x*1.21f+y*1.62f; x=X+13.7f; y+=7.1f; } return t/n; }
static inline float bil(const float*a,int R,float u,float v){ u=cl(u,0,R-1.01f);v=cl(v,0,R-1.01f);int i=u,j=v;float x=u-i,y=v-j;const float*p=a+(size_t)j*R+i;return (p[0]*(1-x)+p[1]*x)*(1-y)+(p[R]*(1-x)+p[R+1]*x)*y;}
static void blur(float*a,int R,int r,int it){ float*t=malloc(4*(size_t)R*R); for(int k=0;k<it;k++){ for(int j=0;j<R;j++){ float s=0; float*p=a+j*R; for(int i=-r;i<=r;i++)s+=p[i<0?0:i>=R?R-1:i]; for(int i=0;i<R;i++){ t[j*R+i]=s/(2*r+1); int o=i-r,n=i+r+1; s+=p[n>=R?R-1:n]-p[o<0?0:o]; } } for(int i=0;i<R;i++){ float s=0; for(int j=-r;j<=r;j++)s+=t[(j<0?0:j>=R?R-1:j)*R+i]; for(int j=0;j<R;j++){ a[j*R+i]=s/(2*r+1); int o=j-r,n=j+r+1; s+=t[(n>=R?R-1:n)*R+i]-t[(o<0?0:o)*R+i]; } } } free(t); }
static float *g_h; static int cmp(const void*a,const void*b){ float x=g_h[*(int*)a],y=g_h[*(int*)b]; return x<y?1:x>y?-1:0; }
int main(void){
  float*H=ld("H.f32",N*N),*ice=ld("ice.f32",N*N),*fl=ld("floor.f32",N*N),*A=ld("flow.f32",N*N),*lake=ld("lake.f32",N*N),*riv=ld("riv4.f32",(size_t)4096*4096); size_t NN=(size_t)N*N;
  float*sl=calloc(NN,4),*cv=calloc(NN,4);
  for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){ int k=j*N+i; float gx=(H[k+1]-H[k-1])/(2*CELL),gz=(H[k+N]-H[k-N])/(2*CELL); sl[k]=sqrtf(gx*gx+gz*gz); cv[k]=(H[k+1]+H[k-1]+H[k+N]+H[k-N]-4*H[k])/CELL; }
  float*Hb=malloc(NN*4); memcpy(Hb,H,NN*4); blur(Hb,N,5,2); // convexite a moyenne echelle : Hb-H>0 = creux
  // eboulis : la roche instable alimente l'aval
  float*D=calloc(NN,4); int*o=malloc(4*NN); for(size_t i=0;i<NN;i++)o[i]=i; g_h=H; qsort(o,NN,4,cmp);
  static const int DX[8]={1,-1,0,0,1,1,-1,-1},DY[8]={0,0,1,-1,1,-1,1,-1};
  for(size_t q=0;q<NN;q++){ int id=o[q],x=id%N,y=id/N; if(x<1||y<1||x>N-2||y>N-2||H[id]<0)continue; float src=ss(0.95f,1.5f,sl[id])*(0.35f+0.65f*ss(-0.2f,0.5f,fbm(x/9.f,y/9.f,3,0.5f,5))); D[id]+=src; float w[8],s=0; for(int k=0;k<8;k++){ int n=id+DY[k]*N+DX[k]; float d=(H[id]-H[n])*(k<4?1.f:0.7071f); w[k]=d>0?d*d:0; s+=w[k]; } if(s<=0)continue; float keep=sl[id]>0.45f?0.965f:0.80f; for(int k=0;k<8;k++)if(w[k]>0)D[id+DY[k]*N+DX[k]]+=D[id]*keep*w[k]/s; }
  float*veg=malloc(NN*4),*moss=malloc(NN*4),*scr=malloc(NN*4),*sand=malloc(NN*4);
  for(int j=0;j<N;j++)for(int i=0;i<N;i++){ int k=j*N+i; float x=i*CELL,z=j*CELL; float h=H[k],s=sl[k]; float n1=fbm(x/900,z/900,5,0.55f,11),n2=fbm(x/160,z/160,4,0.6f,12); float wet=logf(A[k]/144+1); float hollow=cl((Hb[k]-h)/7,-1,1);
    float sc=1-expf(-D[k]*0.75f); sc*=ss(0.28f,0.5f,s)*(1-0.55f*ss(1.1f,1.6f,s)); sc=cl(sc*(0.75f+0.9f*n2+0.25f),0,1);
    float alt=ss(840,470,h+170*n1+60*n2);
    float v=alt*(1-0.88f*sc)*(1-0.9f*fl[k])*ss(-0.55f,0.05f,n1*0.9f+n2*0.55f+0.10f+hollow*0.45f+0.25f*alt);
    float crest=ss(0.25f,0.9f,-hollow); v*=1-0.55f*crest*ss(250,520,h);
    // iles vegetalisees sur les plaines alluviales
    float rv=riv[(size_t)(j*2)*4096+i*2]; float isl=fl[k]*ss(0.40f,0.16f,rv)*ss(-0.10f,0.16f,fbm(x/420,z/420,4,0.55f,13))*ss(2.0f,6.0f,h); v=fmaxf(v,isl*0.75f);
    veg[k]=cl(v,0,1);
    float m=0.50f+0.55f*fbm(x/620,z/620,4,0.55f,14)+0.35f*hollow+0.10f*(wet-3.2f)+0.45f*ss(0.35f,0.85f,s)-0.20f*ss(60,0,h); moss[k]=cl(m,0,1);
    scr[k]=sc; float sd=fl[k]*(1-isl*0.7f); if(h<=6) sd=fmaxf(sd,ss(6,1.5f,h)); 
    float I=ice[k]; { float gx=(x/1000-12.288f-4.9f)/1.16f,gz=z/1000-12.288f+5.15f; if(gx*gx+gz*gz>6.45f*6.45f)I=0; } // la calotte seule : ailleurs le champ de glace n'est pas renseigne, et les plages restent noires
    // neige residuelle dans les creux d'altitude
    float nv=ss(700,980,h+120*n1+90*hollow)*ss(1.15f,0.55f,s)*ss(-0.1f,0.35f,hollow*0.9f+n2*0.6f+ss(850,1050,h)*0.5f); I=fmaxf(I,nv*0.95f);
    sand[k]=0.5f+0.5f*sd*(1-I)-0.5f*I; if(lake[k]>0.5f)veg[k]=0.3f; }
  blur(scr,N,1,1);
  // occlusion : 20 directions, 2 echelles
  float*ao=malloc(NN*4); float*Hq=malloc(1024*1024*4); for(int j=0;j<1024;j++)for(int i=0;i<1024;i++)Hq[j*1024+i]=0.25f*(H[2*j*N+2*i]+H[2*j*N+2*i+1]+H[(2*j+1)*N+2*i]+H[(2*j+1)*N+2*i+1]);
  for(int j=0;j<N;j++)for(int i=0;i<N;i++){ int k=j*N+i; float h=fmaxf(H[k],0),s=0; int ND=14; float rot=(h2(i&3,j&3,3)&255)/255.f; for(int d=0;d<ND;d++){ float a=(d+rot)*6.2831853f/ND,ca=cosf(a),sa=sinf(a),m=0; float r=1.4f; for(int q=0;q<13;q++){ float y= r<14? bil(H,N,i+ca*r,j+sa*r) : bil(Hq,1024,(i+ca*r)*0.5f-0.25f,(j+sa*r)*0.5f-0.25f); float t=(y-h)/(r*CELL); if(t>m)m=t; r*=1.48f; } float sn=m/sqrtf(1+m*m); s+=1-sn*sn*0.35f-sn*0.65f; } ao[k]=s/ND; }
  { // le motif de rotation 4x4 est lisse
    float*t=malloc(NN*4); memcpy(t,ao,NN*4); for(int j=2;j<N-2;j++)for(int i=2;i<N-2;i++){ float s=0; for(int y=-2;y<2;y++)for(int x=-2;x<2;x++)s+=t[(j+y)*N+i+x]; ao[j*N+i]=s/16; } free(t); }
  sv("veg.f32",veg);sv("moss.f32",moss);sv("scree.f32",scr);sv("sand.f32",sand);sv("ao.f32",ao); return 0; }
