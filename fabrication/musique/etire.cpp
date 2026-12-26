// etirement a tempo variable : entree et sortie en float32 stereo entrelace, carte de points (trame source, trame cible)
#include <rubberband/RubberBandStretcher.h>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <vector>
#include <algorithm>
using namespace RubberBand; typedef RubberBandStretcher S;
int main(int c,char**v){ // etire sr entree.f32 sortie.f32 carte.txt trames_cible
  size_t sr=atoi(v[1]); FILE*f=fopen(v[2],"rb"); fseek(f,0,SEEK_END); size_t n=ftell(f)/8; rewind(f); std::vector<float> x(n*2); if(fread(x.data(),8,n,f)!=n) return 1; fclose(f); size_t cible=atoll(v[5]);
  std::map<size_t,size_t> m; FILE*k=fopen(v[4],"r"); size_t a,b; while(fscanf(k,"%zu %zu",&a,&b)==2) m[a]=b; fclose(k);
  S s(sr,2,S::OptionProcessOffline|S::OptionEngineFiner|S::OptionChannelsTogether|S::OptionWindowStandard,(double)cible/n,1.0); s.setExpectedInputDuration(n); s.setKeyFrameMap(m);
  std::vector<float> L(n),R(n); for(size_t i=0;i<n;i++){ L[i]=x[2*i]; R[i]=x[2*i+1]; } const size_t B=1024; const float*p[2];
  for(size_t i=0;i<n;i+=B){ size_t q=std::min(B,n-i); p[0]=&L[i]; p[1]=&R[i]; s.study(p,q,i+q>=n); }
  std::vector<float> o; std::vector<float> l(8192),r(8192); float*w[2]={l.data(),r.data()}; auto tire=[&](){ int av; while((av=s.available())>0){ size_t g=s.retrieve(w,std::min((size_t)av,(size_t)8192)); for(size_t i=0;i<g;i++){ o.push_back(l[i]); o.push_back(r[i]); } } };
  for(size_t i=0;i<n;i+=B){ size_t q=std::min(B,n-i); p[0]=&L[i]; p[1]=&R[i]; s.process(p,q,i+q>=n); tire(); } tire();
  FILE*g=fopen(v[3],"wb"); fwrite(o.data(),4,o.size(),g); fclose(g); fprintf(stderr,"%zu trames en entree, %zu en sortie, cible %zu\n",n,o.size()/2,cible); }
