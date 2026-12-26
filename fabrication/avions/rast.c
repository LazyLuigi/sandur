// gcc -O3 -march=native -ffast-math -shared -fPIC -o librast.so rast.c -lm
#include <math.h>
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
void rasterize(const float*uv,const int32_t*tri,int nt,int W,int32_t*fid,float*bc){ for(int i=0;i<W*W;i++)fid[i]=-1;
 for(int pass=0;pass<2;pass++) for(int t=0;t<nt;t++){ const int32_t*T=tri+3*t; float x[3],y[3]; for(int k=0;k<3;k++){x[k]=uv[2*T[k]]*W;y[k]=uv[2*T[k]+1]*W;} float d=(x[1]-x[0])*(y[2]-y[0])-(x[2]-x[0])*(y[1]-y[0]); if(fabsf(d)<1e-9f)continue; float pad=pass?1.6f:0.0f; float mnx=fminf(x[0],fminf(x[1],x[2]))-pad,mxx=fmaxf(x[0],fmaxf(x[1],x[2]))+pad,mny=fminf(y[0],fminf(y[1],y[2]))-pad,mxy=fmaxf(y[0],fmaxf(y[1],y[2]))+pad; int x0=(int)floorf(mnx),x1=(int)ceilf(mxx),y0=(int)floorf(mny),y1=(int)ceilf(mxy); if(x0<0)x0=0;if(y0<0)y0=0;if(x1>W-1)x1=W-1;if(y1>W-1)y1=W-1;
  for(int j=y0;j<=y1;j++)for(int i=x0;i<=x1;i++){ int k=j*W+i; if(fid[k]>=0)continue; float px=i+.5f,py=j+.5f; float b=((px-x[0])*(y[2]-y[0])-(x[2]-x[0])*(py-y[0]))/d,c=((x[1]-x[0])*(py-y[0])-(px-x[0])*(y[1]-y[0]))/d,a=1-b-c; if(pass){ float ha=fabsf(d)/ (hypotf(x[2]-x[1],y[2]-y[1])+1e-6f),hb=fabsf(d)/(hypotf(x[2]-x[0],y[2]-y[0])+1e-6f),hc=fabsf(d)/(hypotf(x[1]-x[0],y[1]-y[0])+1e-6f); if(a*ha<-pad||b*hb<-pad||c*hc<-pad)continue; a=fmaxf(a,0);b=fmaxf(b,0);c=fmaxf(c,0);float s=a+b+c;a/=s;b/=s;c/=s;} else if(a<-1e-4f||b<-1e-4f||c<-1e-4f)continue; fid[k]=t;bc[3*k]=a;bc[3*k+1]=b;bc[3*k+2]=c; } } }
// remplit les texels vides par dilatation
void dilate(float*img,uint8_t*m,int W,int ch,int it){ uint8_t*n=malloc(W*W); for(int q=0;q<it;q++){ memcpy(n,m,W*W); for(int j=0;j<W;j++)for(int i=0;i<W;i++){ int k=j*W+i; if(m[k])continue; float s[8]={0};int c=0; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ int a=i+x,b=j+y; if(a<0||b<0||a>=W||b>=W||!m[b*W+a])continue; for(int h=0;h<ch;h++)s[h]+=img[(b*W+a)*ch+h]; c++; } if(c){ for(int h=0;h<ch;h++)img[k*ch+h]=s[h]/c; n[k]=1; } } memcpy(m,n,W*W); } free(n); }
