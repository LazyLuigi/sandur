// Planche de fumee 8x8 (128 px) : densite 3D animee, eclairage precalcule depuis six directions,
// opacite et chaleur. Les volutes restent justes quelle que soit la direction du soleil.
// gcc -O3 -march=native -ffast-math -o smoke smoke.c -lm
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <stdint.h>
#define G 96
#define P 128
typedef float F;
static inline F cl(F x,F a,F b){return x<a?a:x>b?b:x;}
static inline F ss(F a,F b,F x){x=cl((x-a)/(b-a),0,1);return x*x*(3-2*x);}
static inline F mix(F a,F b,F t){return a+(b-a)*t;}
static inline uint32_t h3(int x,int y,int z){uint32_t h=(uint32_t)x*0x9E3779B1u^(uint32_t)y*0x85EBCA77u^(uint32_t)z*0xC2B2AE3Du;h^=h>>15;h*=0x2C1B3C6Du;h^=h>>12;h*=0x297A2D39u;h^=h>>15;return h;}
static F g3(int X,int Y,int Z,F x,F y,F z){uint32_t h=h3(X,Y,Z)&15;F u=h<8?x:y,v=h<4?y:(h==12||h==14?x:z);return ((h&1)?-u:u)+((h&2)?-v:v);}
static F pn(F x,F y,F z){int X=(int)floorf(x),Y=(int)floorf(y),Z=(int)floorf(z);x-=X;y-=Y;z-=Z;F u=x*x*x*(x*(x*6-15)+10),v=y*y*y*(y*(y*6-15)+10),w=z*z*z*(z*(z*6-15)+10);return mix(mix(mix(g3(X,Y,Z,x,y,z),g3(X+1,Y,Z,x-1,y,z),u),mix(g3(X,Y+1,Z,x,y-1,z),g3(X+1,Y+1,Z,x-1,y-1,z),u),v),mix(mix(g3(X,Y,Z+1,x,y,z-1),g3(X+1,Y,Z+1,x-1,y,z-1),u),mix(g3(X,Y+1,Z+1,x,y-1,z-1),g3(X+1,Y+1,Z+1,x-1,y-1,z-1),u),v),w);}
static F fbm(F x,F y,F z,int o){F a=1,t=0,n=0;for(int i=0;i<o;i++){t+=a*pn(x,y,z);n+=a;a*=.55f;x=x*2.03f+11.3f;y=y*2.03f+5.7f;z=z*2.03f+3.1f;}return t/n;}
static F D[G][G][G],T[6][G][G][G],Ht[G][G][G];
static uint8_t I1[P*8*P*8*3],I2[P*8*P*8*3],I3[P*8*P*8*3];
int main(void){
  for(int f=0;f<64;f++){ F t=f/63.f; F ev=t*1.35f;
    for(int k=0;k<G;k++)for(int j=0;j<G;j++)for(int i=0;i<G;i++){ F x=(i+.5f)/G*2-1,y=(j+.5f)/G*2-1,z=(k+.5f)/G*2-1; F q=1.9f; F wx=fbm(x*q+3,y*q-ev,z*q,3),wy=fbm(x*q+9,y*q-ev+4,z*q,3),wz=fbm(x*q+17,y*q-ev,z*q+5,3); F s=.42f; F X=x+wx*s,Y=y+wy*s,Z=z+wz*s; F r=sqrtf(X*X+Y*Y+Z*Z); F R=.50f+.20f*sqrtf(t); F n=fbm(x*3.6f+wx,y*3.6f-ev*1.6f+wy,z*3.6f+wz,5); F b=1-fabsf(fbm(x*2.6f+7,y*2.6f-ev*1.2f,z*2.6f+2,4))*2.6f; F d=R-r+.34f*n+.16f*(b-.5f); d=ss(0,mix(.10f,.30f,t),d)*mix(1,.42f,t); F er=fbm(x*7+1,y*7-ev*2.4f,z*7,3)*.5f+.5f; d*=ss(t*.62f-.12f,t*.62f+.22f,er+.30f*(R-r)); F ed=1-ss(.80f,.98f,sqrtf(x*x+y*y+z*z)); D[k][j][i]=d*ed; Ht[k][j][i]=ss(.10f,.55f,(R-r)+.35f*n); }
    F st=11.0f/G*1.0f;
    for(int a=0;a<G;a++)for(int b=0;b<G;b++){ F o; 
      o=0;for(int i=G-1;i>=0;i--){T[0][a][b][i]=expf(-o);o+=D[a][b][i]*st;} o=0;for(int i=0;i<G;i++){T[1][a][b][i]=expf(-o);o+=D[a][b][i]*st;}
      o=0;for(int j=0;j<G;j++){T[2][a][j][b]=expf(-o);o+=D[a][j][b]*st;} o=0;for(int j=G-1;j>=0;j--){T[3][a][j][b]=expf(-o);o+=D[a][j][b]*st;}
      o=0;for(int k=0;k<G;k++){T[4][k][a][b]=expf(-o);o+=D[k][a][b]*st;} o=0;for(int k=G-1;k>=0;k--){T[5][k][a][b]=expf(-o);o+=D[k][a][b]*st;} }
    for(int py=0;py<P;py++)for(int px=0;px<P;px++){ F u=(px+.5f)/P*G-.5f,v=(py+.5f)/P*G-.5f; int i=(int)cl(u,0,G-2),j=(int)cl(v,0,G-2); F fx=cl(u-i,0,1),fy=cl(v-j,0,1); F L[6]={0},tr=1,he=0;
      #define S(A,k) mix(mix(A[k][j][i],A[k][j][i+1],fx),mix(A[k][j+1][i],A[k][j+1][i+1],fx),fy)
      for(int k=0;k<G;k++){ F d=S(D,k); if(d<=0.001f)continue; F e=expf(-d*st*1.25f),w=tr*(1-e); for(int q=0;q<6;q++)L[q]+=w*S(T[q],k); he+=w*S(Ht,k); tr*=e; if(tr<.004f)break; }
      F al=1-tr; int X=(f%8)*P+px,Y=(f/8)*P+py,id=(Y*P*8+X)*3; F iv=al>1e-3f?1/al:0; for(int q=0;q<6;q++)L[q]=powf(cl(L[q]*iv,0,1),.62f); F m=cl(al*1.02f,0,1);
      I1[id]=(uint8_t)(L[0]*255);I1[id+1]=(uint8_t)(L[1]*255);I1[id+2]=(uint8_t)(L[2]*255);I2[id]=(uint8_t)(L[3]*255);I2[id+1]=(uint8_t)(L[4]*255);I2[id+2]=(uint8_t)(L[5]*255);I3[id]=I3[id+1]=I3[id+2]=(uint8_t)(m*255); (void)he; I3[id+2]=(uint8_t)(cl(he*iv,0,1)*255); }
  }
  const char*n[3]={"smoke1","smoke2","smoke3"};uint8_t*im[3]={I1,I2,I3};for(int k=0;k<3;k++){char b[200];sprintf(b,"sortie/%s.ppm",n[k]);FILE*f=fopen(b,"wb");fprintf(f,"P6 %d %d 255\n",P*8,P*8);fwrite(im[k],1,sizeof I1,f);fclose(f);}
  return 0; }
