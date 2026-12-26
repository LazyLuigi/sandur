// Affinage du relief a 4096 (mailles de 6 m) : ravines, coulees, depots, drainage. gcc -O3 -march=native -ffast-math -o refine refine.c -lm
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
#define N 2048
#define R 4096
#define C 6.0f
#define RR ((size_t)R*R)
static float *al(size_t n){ float*p=calloc(n,4); if(!p)exit(1); return p; }
static float *ld(const char*n,size_t k){ char b[200]; sprintf(b,"sortie/%s",n); FILE*f=fopen(b,"rb"); float*p=malloc(k*4); if(!f||fread(p,4,k,f)!=k)exit(2); fclose(f); return p; }
static void sv(const char*n,const float*p,size_t k){ char b[200]; sprintf(b,"sortie/%s",n); FILE*f=fopen(b,"wb"); fwrite(p,4,k,f); fclose(f); }
static inline float cl(float x,float a,float b){return x<a?a:x>b?b:x;}
static inline float ss(float a,float b,float x){ x=cl((x-a)/(b-a),0,1); return x*x*(3-2*x); }
static inline float mix(float a,float b,float t){return a+(b-a)*t;}
static float CT[1024],ST[1024];
static inline uint32_t h2(int x,int y,uint32_t s){ uint32_t h=s*0x9E3779B9u+0x7F4A7C15u; h^=(uint32_t)x*0x85EBCA77u; h=(h<<13)|(h>>19); h*=0xC2B2AE3Du; h^=(uint32_t)y*0x27D4EB2Fu; h=(h<<17)|(h>>15); h*=0x165667B1u; h^=h>>15; h*=0x2C1B3C6Du; h^=h>>13; return h; }
static inline float r01(uint32_t h){ return (h>>8)*(1.0f/16777216.0f); }
static inline float gr(uint32_t h,float x,float y){ int a=h&1023; return CT[a]*x+ST[a]*y; }
static float pn(float x,float y,uint32_t s){ int xi=(int)floorf(x),yi=(int)floorf(y); float fx=x-xi,fy=y-yi; float u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10); float a=gr(h2(xi,yi,s),fx,fy),b=gr(h2(xi+1,yi,s),fx-1,fy),c=gr(h2(xi,yi+1,s),fx,fy-1),d=gr(h2(xi+1,yi+1,s),fx-1,fy-1); return 1.5f*mix(mix(a,b,u),mix(c,d,u),v); }
static float fbm(float x,float y,int o,float g,uint32_t s){ float a=1,t=0,n=0; for(int i=0;i<o;i++){ t+=a*pn(x,y,s+i*17); n+=a; a*=g; float X=x*1.62f-y*1.21f; y=x*1.21f+y*1.62f; x=X+13.7f; y+=7.1f; } return t/n; }
static float ridged(float x,float y,int o,float g,uint32_t s){ float a=1,t=0,n=0,p=1; for(int i=0;i<o;i++){ float v=1-fabsf(pn(x,y,s+i*31)); v*=v; t+=a*v*p; n+=a; p=cl(v*1.6f,0,1); a*=g; float X=x*1.62f-y*1.21f; y=x*1.21f+y*1.62f; x=X+3.7f; y+=9.1f; } return t/n; }
static inline float cr(float a,float b,float c,float d,float t){ return 0.5f*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t); }
static inline float bil(const float*a,int K,float u,float v){ u=cl(u,0,K-1.01f);v=cl(v,0,K-1.01f);int i=u,j=v;float x=u-i,y=v-j;const float*p=a+(size_t)j*K+i;return (p[0]*(1-x)+p[1]*x)*(1-y)+(p[K]*(1-x)+p[K+1]*x)*y;}
static inline float bic(const float*a,int K,float x,float y){ x=cl(x,1,K-3.001f); y=cl(y,1,K-3.001f); int xi=(int)x,yi=(int)y; float fx=x-xi,fy=y-yi,r[4]; for(int j=0;j<4;j++){ const float*p=a+(size_t)(yi-1+j)*K+xi-1; r[j]=cr(p[0],p[1],p[2],p[3],fx);} return cr(r[0],r[1],r[2],r[3],fy); }
static void blur(float*a,int K,int r,int it){ float*t=al((size_t)K*K); for(int k=0;k<it;k++){ for(int j=0;j<K;j++){ float s=0; float*p=a+(size_t)j*K; for(int i=-r;i<=r;i++)s+=p[i<0?0:i>=K?K-1:i]; for(int i=0;i<K;i++){ t[(size_t)j*K+i]=s/(2*r+1); int o=i-r,n=i+r+1; s+=p[n>=K?K-1:n]-p[o<0?0:o]; } }
  float*s=al(K); for(int i=0;i<K;i++){ s[i]=0; for(int j=-r;j<=r;j++)s[i]+=t[(size_t)(j<0?0:j)*K+i]; } for(int j=0;j<K;j++){ int o=j-r,n=j+r+1; const float*tn=t+(size_t)(n>=K?K-1:n)*K,*to=t+(size_t)(o<0?0:o)*K; float*q=a+(size_t)j*K; for(int i=0;i<K;i++){ q[i]=s[i]/(2*r+1); s[i]+=tn[i]-to[i]; } } free(s); } free(t); }
typedef struct { float h; int i; } HN; static HN *hp; static int hn;
static inline void hpush(float h,int i){ int k=hn++; while(k){ int p=(k-1)>>1; if(hp[p].h<=h)break; hp[k]=hp[p]; k=p;} hp[k].h=h; hp[k].i=i; }
static inline HN hpop(void){ HN r=hp[0],x=hp[--hn]; int k=0; for(;;){ int c=2*k+1; if(c>=hn)break; if(c+1<hn&&hp[c+1].h<hp[c].h)c++; if(hp[c].h>=x.h)break; hp[k]=hp[c]; k=c;} hp[k]=x; return r; }
static const int DX[8]={1,-1,0,0,1,1,-1,-1},DY[8]={0,0,1,-1,1,-1,1,-1};
int main(int argc,char**argv){
  int drops=argc>1?atoi(argv[1]):7000000; for(int i=0;i<1024;i++){ CT[i]=cosf(i*6.2831853f/1024); ST[i]=sinf(i*6.2831853f/1024); }
  float*H=ld("H.f32",(size_t)N*N),*ice=ld("ice.f32",(size_t)N*N),*fl=ld("floor.f32",(size_t)N*N),*lake=ld("lake.f32",(size_t)N*N),*riv=ld("riv4.f32",RR);
  // meme quantification que le fichier livre, pour que le residu soit exact
  for(size_t i=0;i<(size_t)N*N;i++){ float h=H[i]; if(h<-6)h=roundf(h/2)*2; H[i]=roundf((cl(h,-128,1200)+128)/0.04f)*0.04f-128; }
  float*B=al(RR),*G=al(RR),*pro=al(RR),*sl=al(RR);
  for(int j=0;j<R;j++)for(int i=0;i<R;i++){ size_t k=(size_t)j*R+i; float u=(i+0.5f)*0.5f-0.5f,v=(j+0.5f)*0.5f-0.5f; B[k]=bic(H,N,u,v); float p=fmaxf(bil(fl,N,u,v),fmaxf(bil(lake,N,u,v)*1.6f,bil(ice,N,u,v)*0.92f)); float sd=(riv[k]-0.5f)*80; p=fmaxf(p,ss(-26,-6,sd)); p=fmaxf(p,ss(3,0.5f,B[k])); pro[k]=cl(p,0,1); }
  for(int j=1;j<R-1;j++)for(int i=1;i<R-1;i++){ size_t k=(size_t)j*R+i; sl[k]=hypotf(B[k+1]-B[k-1],B[k+R]-B[k-R])/(2*C); } blur(sl,R,3,2);
  memcpy(G,B,RR*4);
  // grain de versant : cretes et creux qui guident le ruissellement
  for(int j=1;j<R-1;j++)for(int i=1;i<R-1;i++){ size_t k=(size_t)j*R+i; float f=1-pro[k]; if(f<0.01f||B[k]<-6)continue; float x=i*C,z=j*C,s=cl(sl[k],0,1.8f); float a=f*(0.35f+5.2f*ss(0.10f,0.85f,s)); float n=ridged(x/74+0.3f*pn(x/40,z/40,301),z/74,4,0.56f,302)-0.45f,m=fbm(x/33,z/33,3,0.55f,303); G[k]+=a*(n*1.25f+m*0.7f);
    // bancs de coulee fins sur les parois
    float g=ss(0.42f,0.75f,s)*f; if(g>0.01f){ float per=11+4*pn(x/900,z/900,304),yy=G[k]+9*fbm(x/700,z/700,3,0.5f,305)+2.2f*pn(x/52,z/52,306); float q=yy/per,fr=q-floorf(q); float ter=(floorf(q)+ss(0.34f,0.74f,fr)*0.86f+0.14f*fr)*per; G[k]+=(ter-yy)*g*0.72f; } }
  puts("grain");
  float*Er=al(RR),*Dp=al(RR);
  { const float inertia=0.06f,cap=5.5f,dep=0.24f,ero=0.30f,evap=0.014f,grav=5.f; float bw[25]; float sum=0; int bo[25],bn=0; for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ float d=sqrtf(x*x+y*y); if(d<=1.6f){ bw[bn]=1.6f-d+0.2f; sum+=bw[bn]; bo[bn++]=y*R+x; } } for(int i=0;i<bn;i++)bw[i]/=sum;
    for(int n=0;n<drops;n++){ float x=4+r01(h2(n,1,901))*(R-9),y=4+r01(h2(n,2,902))*(R-9),dx=0,dy=0,sp=1,w=1,sed=0; if(bil(G,R,x,y)<2)continue; float lp=0;
      for(int t=0;t<96;t++){ int xi=(int)x,yi=(int)y; size_t id=(size_t)yi*R+xi; float u=x-xi,v=y-yi,a=G[id],b=G[id+1],c=G[id+R],d=G[id+R+1]; float gx=((b-a)*(1-v)+(d-c)*v)/C,gy=((c-a)*(1-u)+(d-b)*u)/C,h0=mix(mix(a,b,u),mix(c,d,u),v); dx=dx*inertia-gx*(1-inertia); dy=dy*inertia-gy*(1-inertia); float l=sqrtf(dx*dx+dy*dy); if(l<1e-6f)break; dx/=l;dy/=l; x+=dx;y+=dy; if(x<4||y<4||x>R-5||y>R-5)break;
        float h1=bil(G,R,x,y),dh=(h1-h0)/C; float Cq=fmaxf(-dh,0.012f)*sp*w*cap; lp=pro[id]; float f=(1-lp)*(1-lp); if(h1<0.5f)break; if(lp>0.03f){ float k=sed*(0.05f+0.30f*lp); Dp[id]+=k; sed-=k; if(sed<0.01f&&lp>0.5f)break; }
        if(sed>Cq||dh>0){ float q=dh>0?fminf(dh,sed):(sed-Cq)*dep; sed-=q; q*=C*0.6f*f; G[id]+=q*(1-u)*(1-v);G[id+1]+=q*u*(1-v);G[id+R]+=q*(1-u)*v;G[id+R+1]+=q*u*v; Dp[id]+=q; }
        else { float q=fminf((Cq-sed)*ero,-dh)*f; sed+=q; q*=C*0.6f; for(int k=0;k<bn;k++)G[id+bo[k]]-=q*bw[k]; Er[id]+=q; }
        sp=sqrtf(fmaxf(sp*sp-dh*grav,0.01f)); if(sp>3.2f)sp=3.2f; w*=1-evap; } } }
  puts("ravines");
  { float*d=al(RR); for(int it=0;it<14;it++){ memset(d,0,RR*4); for(int j=2;j<R-2;j++)for(int i=2;i<R-2;i++){ size_t id=(size_t)j*R+i; if(pro[id]>0.95f||G[id]<-20)continue; float hh=G[id],tal=mix(0.90f,3.2f,ss(0.62f,1.15f,sl[id])),m=0; size_t b=0; for(int k=0;k<8;k++){ size_t q=id+DY[k]*R+DX[k]; float s=(hh-G[q])/(C*(k<4?1.f:1.41421f)); if(s>m){m=s;b=q;} } if(m>tal){ float e=(m-tal)*C*0.20f; d[id]-=e; d[b]+=e; Dp[b]+=e*0.5f; } } for(size_t i=0;i<RR;i++)G[i]+=d[i]; } free(d); }
  { float*t=al(RR); memcpy(t,G,RR*4); for(int j=1;j<R-1;j++)for(int i=1;i<R-1;i++){ size_t k=(size_t)j*R+i; float b=(t[k]*4+2*(t[k-1]+t[k+1]+t[k-R]+t[k+R])+t[k-R-1]+t[k-R+1]+t[k+R-1]+t[k+R+1])/16; G[k]=mix(t[k],b,0.30f+0.45f*ss(1.1f,0.5f,sl[k])); } free(t); }
  for(size_t i=0;i<RR;i++){ float p=ss(0.75f,1.0f,pro[i]); G[i]=mix(G[i],B[i],p); float d=G[i]-B[i]; if(B[i]>0.3f&&G[i]<0.35f)G[i]=0.35f; d=G[i]-B[i]; G[i]=B[i]+12.0f*tanhf(d/12.0f); }
  // drainage : aire amont a 6 m
  { hp=malloc(sizeof(HN)*(RR+8)); int*ord=malloc(4*RR),*rcv=malloc(4*RR); uint8_t*done=calloc(RR,1); float*A=al(RR); size_t nO=0; hn=0; for(int j=0;j<R;j++)for(int i=0;i<R;i++){ size_t id=(size_t)j*R+i; if(G[id]<=0||i==0||j==0||i==R-1||j==R-1){ done[id]=1; rcv[id]=id; } }
    for(int j=1;j<R-1;j++)for(int i=1;i<R-1;i++){ size_t id=(size_t)j*R+i; if(done[id]&&G[id]<=0){ int e=0; for(int k=0;k<4;k++) if(!done[id+DY[k]*R+DX[k]])e=1; if(e)hpush(G[id],id); } }
    while(hn){ HN c=hpop(); int id=c.i; ord[nO++]=id; int x=id%R,y=id/R; for(int k=0;k<8;k++){ int nx=x+DX[k],ny=y+DY[k]; if(nx<0||ny<0||nx>=R||ny>=R)continue; size_t q=(size_t)ny*R+nx; if(done[q])continue; done[q]=1; float f=G[q]; if(f<=c.h)f=c.h+1e-3f; rcv[q]=id; hpush(f,q); } }
    for(size_t k=0;k<nO;k++){ int id=ord[k]; if(rcv[id]==id)continue; int x=id%R,y=id/R; float bs=0; int b=rcv[id]; for(int d=0;d<8;d++){ int nx=x+DX[d],ny=y+DY[d]; if(nx<0||ny<0||nx>=R||ny>=R)continue; size_t q=(size_t)ny*R+nx; float s=(G[id]-G[q])*(d<4?1.f:0.70710678f); if(s>bs){bs=s;b=q;} } rcv[id]=b; A[id]=1; }
    for(size_t k=nO;k-->0;){ int id=ord[k]; if(rcv[id]!=id)A[rcv[id]]+=A[id]; } for(size_t i=0;i<RR;i++)A[i]=A[i]>0?cl(logf(A[i])/9.2f,0,1):0; sv("drain4.f32",A,RR); free(A);free(ord);free(rcv);free(done);free(hp); }
  puts("drainage");
  // depots nets, et concavite fine
  { float*Q=al(RR); for(size_t i=0;i<RR;i++)Q[i]=Dp[i]*0.9f-Er[i]*0.25f; blur(Q,R,1,2); for(size_t i=0;i<RR;i++)Q[i]=cl(0.5f+Q[i]*0.42f,0,1); sv("depot4.f32",Q,RR); free(Q); }
  sv("G4.f32",G,RR); for(size_t i=0;i<RR;i++)G[i]-=B[i]; sv("resid4.f32",G,RR); double m=0,a=0; float mx=0; for(size_t i=0;i<RR;i++){ m+=G[i]*G[i]; a+=fabsf(G[i])>8; if(fabsf(G[i])>mx)mx=fabsf(G[i]); } printf("residu rms %.2f m, max %.1f, au dela de 8 m : %.3f %%\n",sqrt(m/RR),mx,100*a/RR); return 0; }
