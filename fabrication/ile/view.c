// apercu 3D rapide du relief (lancer de rayons sur la grille)
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#define N 2048
static float *H,*ice,*riv,*fl; 
static float *ld(const char*n,size_t k){ char b[200]; sprintf(b,"sortie/%s",n); FILE*f=fopen(b,"rb"); float*p=malloc(k*4); fread(p,4,k,f); fclose(f); return p; }
static inline float cl(float x,float a,float b){return x<a?a:x>b?b:x;}
static inline float bil(const float*a,int R,float u,float v){ u=cl(u,0,R-1.01f);v=cl(v,0,R-1.01f);int i=u,j=v;float x=u-i,y=v-j;const float*p=a+(size_t)j*R+i;return (p[0]*(1-x)+p[1]*x)*(1-y)+(p[R]*(1-x)+p[R+1]*x)*y;}
static inline float ht(float x,float z){ return bil(H,N,(x+12288)/12-.5f,(z+12288)/12-.5f); }
int main(int c,char**v){ float X=atof(v[1])*1000,Z=atof(v[2])*1000,agl=atof(v[3]),yaw=atof(v[4])*M_PI/180,pit=atof(v[5])*M_PI/180; float fov=c>7?atof(v[7]):70; int W=1100,Hh=560; H=ld("H.f32",N*N);ice=ld("ice.f32",N*N);riv=ld("riv4.f32",(size_t)4096*4096);fl=ld("floor.f32",N*N);
 float gy=fmaxf(ht(X,Z),0)+agl; unsigned char*im=malloc(W*Hh*3); float tf=tanf(fov*M_PI/360); float fx=sinf(yaw)*cosf(pit),fy=sinf(pit),fz=-cosf(yaw)*cosf(pit); float rx=cosf(yaw),rz=sinf(yaw); float ux=-sinf(yaw)*sinf(pit),uy=cosf(pit),uz=cosf(yaw)*sinf(pit);
 float sx=-0.45f,sy=0.36f,sz=0.81f; float sl=sqrtf(sx*sx+sy*sy+sz*sz);sx/=sl;sy/=sl;sz/=sl;
 for(int j=0;j<Hh;j++)for(int i=0;i<W;i++){ float a=(2*(i+.5f)/W-1)*tf,b=(1-2*(j+.5f)/Hh)*tf*Hh/W; float dx=fx+rx*a+ux*b,dy=fy+uy*b,dz=fz+rz*a+uz*b; float l=sqrtf(dx*dx+dy*dy+dz*dz);dx/=l;dy/=l;dz/=l; float t=1,pt=0;int hit=0; for(int k=0;k<1400&&t<30000;k++){ float px=X+dx*t,py=gy+dy*t,pz=Z+dz*t; float h=fmaxf(ht(px,pz),0); if(py<h){hit=1;break;} pt=t; t+=fmaxf(0.35f*(py-h),fmaxf(1.0f,t*0.0025f)); if(py>1500&&dy>0)break; }
  float r=.62,g=.68,bb=.74; if(hit){ for(int k=0;k<7;k++){ float m=(pt+t)/2; if(gy+dy*m<fmaxf(ht(X+dx*m,Z+dz*m),0))t=m;else pt=m;} float px=X+dx*t,pz=Z+dz*t,h=ht(px,pz); float e=6+t*0.002f; float nx=(ht(px-e,pz)-ht(px+e,pz)),nz=(ht(px,pz-e)-ht(px,pz+e)),ny=2*e;float n=sqrtf(nx*nx+ny*ny+nz*nz);nx/=n;ny/=n;nz/=n; float dl=fmaxf(nx*sx+ny*sy+nz*sz,0); float sh=1; float q=30; for(int k=0;k<60;k++){ if(gy+dy*t+sy*q+3<ht(px+sx*q,pz+sz*q)){sh=0.0f;break;} q*=1.09f; } float cr=.20,cg=.23,cb=.10; float rk=cl((1/ny-1.16f)*5,0,1); cr+=(.10-cr)*rk;cg+=(.10-cg)*rk;cb+=(.105-cb)*rk; float u=(px+12288)/12-.5f,w=(pz+12288)/12-.5f; float F=bil(fl,N,u,w); cr+=(.07-cr)*F;cg+=(.075-cg)*F;cb+=(.085-cb)*F; float I=bil(ice,N,u,w);cr+=(.8-cr)*I;cg+=(.85-cg)*I;cb+=(.9-cb)*I; float L=dl*sh*2.2f; r=cr*(L*1.0f+.35f);g=cg*(L*.95f+.42f);bb=cb*(L*.85f+.55f); float rv=bil(riv,4096,(px+12288)/6-.5f,(pz+12288)/6-.5f); float wm=cl((rv-.5f)*8+.5f,0,1); if(h<=0)wm=1; if(wm>0){ float fr=.04f+.9f*powf(1-fabsf(dy),4); r+=(.02f+.75f*fr-r)*wm;g+=(.05f+.8f*fr-g)*wm;bb+=(.07f+.85f*fr-bb)*wm; } float f=1-expf(-t/16000);r+=(.62f-r)*f;g+=(.68f-g)*f;bb+=(.74f-bb)*f; }
  int q=(j*W+i)*3; im[q]=255*powf(cl(r,0,1),.4545f);im[q+1]=255*powf(cl(g,0,1),.4545f);im[q+2]=255*powf(cl(bb,0,1),.4545f);} char b[200]; sprintf(b,"sortie/%s",v[6]); FILE*f=fopen(b,"wb"); fprintf(f,"P6 %d %d 255\n",W,Hh); fwrite(im,1,W*Hh*3,f); fclose(f); }
