# Depliage et peinture des trois engins, dans une seule image : couleurs, puis occlusion, rugosite et relief.
import os,sys,time; ICI=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[ICI,os.path.join(ICI,'..','avions')]; os.chdir(ICI); open_=open
from geo import *; from paint import rgb,lay,line,fbm3,vn3,text as text_,shape,remplir,Decal
import vehicules as VH, pickle, cv2; from PIL import Image
t0=time.time(); W=int(sys.argv[1]) if len(sys.argv)>1 else 2048; FT='Liberation Sans Narrow:bold'
text=lambda t,h,ppm=300: text_(t,h,FT,ppm)
VH.tout(); PI,M,PV=VH.PIECES,VH.MONTAGE,VH.PIVOTS; noms=list(PI); L=[PI[n] for n in noms]
unwrap(L,W,4)
# ----- texels : position, normale, et triangle pour savoir ou sont les chanfreins -----
def texels2(parts,W):
    uv=np.ascontiguousarray(np.concatenate([p.uv for p in parts]),F); o=0; T=[]; pid=[]
    for i,p in enumerate(parts): T.append(p.f+o); o+=len(p.v); pid+=[i]*len(p.f)
    T=np.ascontiguousarray(np.concatenate(T).astype(np.int32)); v=np.concatenate([p.v for p in parts]); n=np.concatenate([p.n for p in parts]); fid=np.empty(W*W,np.int32); bc=np.zeros((W*W,3),F); C=ctypes.c_void_p
    from mlib import L as LB
    LB.rasterize(uv.ctypes.data_as(C),T.ctypes.data_as(C),len(T),W,fid.ctypes.data_as(C),bc.ctypes.data_as(C)); k=np.nonzero(fid>=0)[0]; t=T[fid[k]]; b=bc[k][:,:,None]; g=fnormals(v,T)[fid[k]]
    return k,(v[t]*b).sum(1).astype(F),nrm((n[t]*b).sum(1)).astype(F),np.array(pid,np.int32)[fid[k]],g.astype(F)
k,P,N,pid,G=texels2(L,W); print('texels',len(k),'%.0f %%'%(100*len(k)/W/W),'%.0f s'%(time.time()-t0),flush=True)
# ----- occlusion, a demi definition : chaque piece dans son engin, pose au sol -----
A_=VH.assemble(M); sol=Part('',np.array([[-40,0,-40],[40,0,-40],[40,0,40],[-40,0,40.]]),np.tile([0,1,0.],(4,1)),np.array([[0,2,1],[0,3,2]]))
OCC={'flak':['flak','flak_tour','flak_canon'],'flak_tour':['flak','flak_tour','flak_canon'],'flak_canon':['flak_tour','flak_canon'],'flak_radar':['flak_radar'],'camion':['camion','sam'],'sam':['camion','sam','sam_tour'],'sam_tour':['sam','sam_tour'],'sam_rampe':['sam_rampe'],'sam_verin':['sam_verin'],'citerne':['camion','citerne']}
dans={n:m for m,Q in M.items() for n,_ in Q}; k2,P2,N2,pid2,_=texels2(L,W//2); im=np.zeros((W//2)**2,F); ms=np.zeros((W//2)**2,np.uint8); ms[k2]=1
for m,Q in M.items():
    q=np.isin(pid2,[noms.index(n) for n,_ in Q]); o=[A_[x] for x in OCC[m]]; ov=np.concatenate([p.v for p in o]); c=0; of=[]
    for p in o: of.append(p.f+c); c+=len(p.v)
    im[k2[q]]=ao(ov,np.concatenate(of),P2[q],N2[q],rays=40,eps=.006); print('  occlusion',m,int(q.sum()),'%.2f'%im[k2[q]].mean(),'%.0f s'%(time.time()-t0),flush=True)
im=dilate(im.reshape(W//2,W//2,1),ms.reshape(W//2,W//2),6)[...,0]; A=cv2.resize(cv2.GaussianBlur(im,(0,0),.7),(W,W),interpolation=cv2.INTER_LINEAR).reshape(-1)[k]; A=np.clip(A*1.06,0,1)
est=lambda *n: np.isin(pid,[noms.index(q) for q in n]); x,y,z=P.T; ax=np.abs(x); nx,ny,nz=N.T; gx,gy,gz=G.T; K=len(k)
H1=lambda i:(((np.asarray(i,np.int64)*2654435761)&0xffffffff)>>12)%4096/4096.
# ----- camouflage trois tons -----
c1,c2,c3=rgb('#959a7c'),rgb('#616c57'),rgb('#3f433d'); f=fbm3(P*np.array([.50,.62,.42]),205,3,.5)+.10*vn3(P*2.1,209); g=fbm3(P*np.array([.55,.60,.46])+9.3,215,3,.5)+.10*vn3(P*2.3,219)
C=np.tile(c1,(K,1)); C=lay(C,c2,ss(-.015,.015,f+.03)); C=lay(C,c3,ss(.115,.140,g)); Rg=np.full(K,.60,F); LN=np.zeros(K,F); RV=np.zeros(K,F)
def trait(d,m,w=.010):
    global LN
    LN=np.maximum(LN,line(d,w)*m)
def boulons(u,v,m,r=.012):
    global RV
    RV=np.maximum(RV,np.clip(1.3-np.sqrt(u*u+v*v)/r,0,1)*m)
def cadre(m,u,v,cu,cv,wu,wv,r=.03,ton=None,w=.010,vis=0):
    global LN,C,Rg
    du=np.abs(u-cu)-wu/2+r; dv=np.abs(v-cv)-wv/2+r; d=np.sqrt(np.maximum(du,0)**2+np.maximum(dv,0)**2)+np.minimum(np.maximum(du,dv),0)-r; LN=np.maximum(LN,line(d,w)*m); q=(d<0)&(m>0)
    if ton: C=np.where(q[:,None],C*ton,C); Rg=np.where(q,Rg+(ton-1)*.8,Rg)
    if vis: # vis dans les coins et au milieu des grands cotes
        for a in (-1,1):
            for b in (-1,1): boulons(u-cu-a*(wu/2-.045),v-cv-b*(wv/2-.045),m)
fx,fy,fz=[(np.abs(q)>.72).astype(F) for q in (gx,gy,gz)]
# teinte propre a chaque piece : une caisse a outils, une trappe n'ont jamais tout a fait la couleur de la voisine
def ilots():
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components; o=0; r=np.empty(K); b=0
    for i,p in enumerate(L):
        q=np.round(p.v*2000).astype(np.int64); _,inv=np.unique(q,axis=0,return_inverse=True); inv=inv.reshape(-1); e=inv[p.f]; n=inv.max()+1; nb,lab=connected_components(coo_matrix((np.ones(len(e)*2),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,2]])),shape=(n,n)),directed=False); p.ilot=lab[inv]+b; b+=nb
    return b
nb=ilots(); from mlib import L as LB
uv=np.ascontiguousarray(np.concatenate([p.uv for p in L]),F); o=0; T=[]; IL=[]
for p in L: T.append(p.f+o); o+=len(p.v); IL.append(p.ilot[p.f[:,0]])
T=np.ascontiguousarray(np.concatenate(T).astype(np.int32)); IL=np.concatenate(IL); fid=np.empty(W*W,np.int32); bc=np.zeros((W*W,3),F); LB.rasterize(uv.ctypes.data_as(ctypes.c_void_p),T.ctypes.data_as(ctypes.c_void_p),len(T),W,fid.ctypes.data_as(ctypes.c_void_p),bc.ctypes.data_as(ctypes.c_void_p)); il=IL[fid[k]]
h=H1(il+17)-.5; h2=H1(il+977)-.5; C*=(1+.16*h)[:,None]; C*=1+np.stack([h2*.05,h2*0,-h2*.06],1); Rg+=.10*h2; print('pieces',nb,'%.0f s'%(time.time()-t0),flush=True)
# ----- lignes et vis -----
rng=np.random.default_rng(11); cs=est('caisse'); to=est('tourelle'); cn=est('canons'); cb=est('cabine'); sh=est('shelter'); cu=est('cuve'); ra=est('rampe'); vi=est('vitres'); ro=est('roue'); ga=est('galet','poulie'); ch=est('chassis'); ma=est('maillon'); ba=est('barbotin'); pl=est('plateau'); an=est('antenne'); ve=est('verin')
for q in (-1.95,-.95,1.15): trait(z-q,cs*fy*(y>1.4)*(ax<1.6))
for q in (.95,): trait(ax-q,cs*fy*(y>1.4)*(z>1.2))
trait(ax-.98,cs*(gz<-.2)*(z<-1.95)*(y>1.1))
for i in range(16): s=rng.choice([-1,1]); cadre(cs*fy*(y>1.45)*(np.sign(x)==s),x,z,s*rng.uniform(.25,1.35),rng.uniform(-1.7,1.0),rng.uniform(.22,.5),rng.uniform(.22,.6),ton=1+rng.uniform(-.10,.10),vis=1)
for q in np.arange(-3.3,3.4,.24): boulons(z-q,y-1.09,cs*fx*(ax>1.58)*(ax<1.64))
for s in (-1,1): cadre(to*fx*(x*s>0),z,y,.25,1.96,.70,.38,ton=1.07,vis=1); cadre(to*fx*(x*s>0),z,y,-.32,1.98,.26,.26,ton=.93)
trait(ax-.40,to*fy*(y>2.3)*(z<-.45)); trait(z+.42,to*fy*(y>2.3)); trait(z-.62,to*fy*(y>2.3))
for s in (-1,1): cadre(cn*fx*(x*s>0)*(ax>1.35),z,y,.10,1.99,1.18,.36,ton=1.05,vis=1); trait(z+.42,cn*(ax>.98)*(y>1.7)); trait(z-.55,cn*(ax>.98)*(y>1.7))
for q in np.arange(-1.45,-.9,.09): pass
# porteur : portes, calandre, plancher
for s in (-1,1):
    m=cb*fx*(x*s>0)*(ax>1.15); cadre(m,z,y,-4.31,1.90,.72,1.42,.05,w=.012); cadre(m,z,y,-3.55,1.90,.70,1.42,.05,w=.012); trait(y-1.84,m,.010)
trait(y-1.80,cb*fz*(z<-4.9)); trait(ax-.62,cb*fy*(y>2.7)); trait(z+4.05,cb*fy*(y>2.7))
for s in (-1,1): cadre(sh*fx*(x*s>0)*(ax>1.28),z,y,-1.81,1.83,1.62,1.16,.03,w=.012,vis=1)
trait(z+1.85,sh*fy*(y>2.4)); d_=est('shelter')*fy*(np.abs(y-1.30)<.03)
for q in np.arange(-.6,5.,.93): trait(z-q,d_)
for q in (-.72,0,.72): trait(x-q,d_)
u,v=(x*18),(z*18); dam=(((np.floor(u)+np.floor(v))%2)*2-1); dia=np.clip(1.4-np.hypot((u%1-.5)*(1+.9*(dam>0)),(v%1-.5)*(1+.9*(dam<0)))/.30,0,1); RV=np.maximum(RV,dia*.8*(d_+est('cuve')*fy*(np.abs(y-3.187)<.02)))   # tole larmee
for q in (-1.62,-.2,1.2,2.6,4.0): trait(z-q,cu*(np.hypot(x/1.36,y-2.2)>.90)*(np.hypot(x/1.36,y-2.2)<.935),.008)
trait(np.arctan2(y-2.2,x/1.36)*0+y-2.2,cu*(np.hypot(x/1.36,y-2.2)>.90)*(np.hypot(x/1.36,y-2.2)<.935)*(np.abs(z)<4.6),.008)
# roues : pneu, talon, jante percee, boulons
def roue_(m,cy,cz,Rp,rj,n,rb,Rt):
    global C,Rg,RV,LN
    r=np.hypot(y-cy,z-cz); a=np.arctan2(y-cy,z-cz); pn=m*(r>rj); C=np.where((pn>0)[:,None],rgb('#33302a')*(1+.10*fbm3(P*9,301,2)[:,None]),C); Rg=np.where(pn>0,.86,Rg); return r,a,pn
r,a,pn=roue_(ro,.64,1.55,.64,.40,10,.15,.60); q=(a/np.pi*18+np.abs(x-1.21)*9)%1; cr=ss(.10,.20,q)*ss(.62,.52,q); LN=np.maximum(LN,(1-cr)*pn*(r>.585)*.85); q=(a/np.pi*30)%1; LN=np.maximum(LN,line((q-.5)*.05,.012)*pn*(r>.50)*(r<.56)*.6); trait(r-.475,pn,.008)
for i in range(10): t=i/10*2*np.pi; boulons(y-.64-.152*np.cos(t),z-1.55-.152*np.sin(t),ro*(r<.2),.016); q=np.hypot(y-.64-.315*np.cos(t+.31),z-1.55-.315*np.sin(t+.31)); C=lay(C,rgb('#0f0f0e'),ro*(r<.37)*ss(.034,.026,q)); 
for cz,cy,R in ((-2.18+.87*2,.45,.375),(-2.98,.76,.30)):
    m=ga*(np.hypot(y-cy,z-cz)<.40); r,a,pn=roue_(m,cy,cz,R,R*.845,8,.1,0); 
    for i in range(8): t=i/8*2*np.pi; boulons(y-cy-R*.30*np.cos(t),z-cz-R*.30*np.sin(t),m*(r<R*.4),.014)
# acier nu : chenilles, barbotin ; canons brunis ; tiges de verin
st=lay(np.tile(rgb('#4d463d'),(K,1)),rgb('#8f8a80'),ma*ss(-.045,-.047,y)*1.+ba*ss(.27,.30,np.hypot(y-.78,z-2.98))*.6); C=np.where((ma|ba)[:,None],st*(1+.18*fbm3(P*14,311,3)[:,None]),C); Rg=np.where(ma|ba,.55,Rg)
tb=cn*(z<-.80)*(ax>1.05); C=lay(C,rgb('#45484d'),tb*.93); Rg=np.where(tb>0,.42,Rg); C=lay(C,rgb('#1c1b1a'),tb*ss(-2.72,-2.95,z)*.7); C=lay(C,rgb('#060606'),cn*(np.hypot(ax-1.185,np.minimum(np.abs(y-1.89),np.abs(y-2.09)))<.036)*(z<-2.8))
tg=ve*(z<.40)*(np.hypot(ax-.40,y-1.62)<.056); C=lay(C,rgb('#b9bcbc'),tg*.95); Rg=np.where(tg>0,.24,Rg)
ec=est('chassis')*(np.hypot(x-1.17,z+2.84)<.11)*(y>1.3); C=lay(C,rgb('#5a4a3e'),ec*.8); Rg=np.where(ec>0,.7,Rg)
# caoutchouc des bavettes et des garde-boue
bv=cs*(ax>1.67)*(y<.665)*fx; C=lay(C,rgb('#23221f'),bv*.95); bg=ch*(z>4.83)*(z<4.90)*(y<.86)*(ax>.75); C=lay(C,rgb('#1c1b1a'),bg*.95)
# conteneurs de missiles, plus clairs, cuve grise
rm=ra*(np.maximum(np.abs(ax-.36),np.minimum(np.abs(y-2.22),np.abs(y-2.94)))<.312); C=lay(C,rgb('#a2a98d'),rm*.60); ta=cu*(np.hypot(x/1.36,y-2.2)<.96); C=lay(C,rgb('#b4b8ae'),ta*.80); Rg=np.where(ta>0,Rg-.12,Rg)
print('formes %.0f s'%(time.time()-t0),flush=True)
# ----- marquages -----
RD,BW,YL,NO=rgb('#d0402a'),rgb('#d6d8cf'),rgb('#d9a32b'),rgb('#1d1e1c'); chip=ss(-.05,.30,fbm3(P*15,337,3,.6)); us=1-.45*chip
def colle(dec,u,v,m,col,op=.9):
    global C
    C=lay(C,col,dec(u,v)*m*op*us)
flanc=lambda dec,cz,cy,m,col,op=.9:[colle(dec,(z-cz)*(1 if s<0 else -1),-(y-cy),m*(nx*s>.5)*(np.sign(x)==s),col,op) for s in (-1,1)]
def losange(cz,cy,m,r):
    global C
    d=np.abs(z-cz)/(r*.76)+np.abs(y-cy)/r; C=lay(C,RD,m*(d<1)*us); C=lay(C,BW,m*(np.abs(d-1.15)<.10)*us*.9)
losange(-1.52,1.0,cs*(np.abs(nx)>.5)*(ax>1.69),.25); flanc(text('41',.30),.10,1.99,cn*(ax>1.36),BW); flanc(text('88',.25),-3.55,1.66,cb*(ax>1.2),BW); losange(-1.38+1.02-.0,1.83,sh*0.,.2); losange(-2.18,2.05,sh*(np.abs(nx)>.5)*(ax>1.28),.22)
flanc(text('LOFTVARNIR',.115),-1.45,2.33,sh*(ax>1.28),BW,.8); flanc(text('88',.26),4.35,1.02,sh*(ax>1.38),BW,.8)
C=lay(C,BW,rm*(np.abs(z+1.02)<.10)*us*.85); C=lay(C,RD,rm*(np.abs(z+.80)<.05)*us*.95); C=lay(C,BW,rm*(np.abs(z-3.60)<.05)*us*.7)
fr=ra*(z<-1.42); rr=np.hypot(ax-.36,np.minimum(np.abs(y-2.22),np.abs(y-2.94))); C=lay(C,rgb('#b9b4a4'),fr*(rr<.262)*.9); C=lay(C,RD,fr*(rr<.262)*(rr>.205)*us)
for y_ in (2.22,2.94): flanc(text('NAÐRA 4',.17),.20,y_,ra*(ax>.62)*(np.abs(y-y_)<.3),NO,.75); flanc(text('HÆTTA',.085),2.40,y_,ra*(ax>.62)*(np.abs(y-y_)<.3),RD,.85)
# la citerne : une grande bande rouge, une flamme dans un losange, et le mot carburant
C=lay(C,RD,ta*(np.abs(z-1.30)<.52)*us*.95); C=lay(C,BW,ta*(np.abs(np.abs(z-1.30)-.60)<.045)*us*.9)
fl=[(0,-.62),(.16,-.30),(.34,-.10),(.40,.18),(.26,.46),(0,.56),(-.26,.46),(-.40,.18),(-.30,-.02),(-.16,.10),(-.14,-.22)]; dl=shape(1.3,1.3,[([(0,-.64),(.64,0),(0,.64),(-.64,0)],255),([(0,-.56),(.56,0),(0,.56),(-.56,0)],0),([(a*.62,b*.62+.02) for a,b in fl],255)])
flanc(dl,1.30,2.32,ta,BW,.95); flanc(text('ELDSNEYTI',.42),-.98+.10,2.38,ta*(np.abs(nx)>.3),NO,.78); flanc(text('ELDFIMT',.42),3.32,2.38,ta*(np.abs(nx)>.3),NO,.78)
ar=cu*(z>5.18)*(gz>.6)*(y>1.2)*(y<1.92); C=lay(C,YL,ar*.9*us); C=lay(C,NO,ar*((((ax+y)*3.2)%1)<.5)*.95*us)
pc=cb*(np.abs(y-.86)<.16)*(z<-5.30)*(gz<-.6); C=lay(C,YL,pc*(ax>.40)*.9*us); C=lay(C,NO,pc*(ax>.40)*((((ax-y)*3.4)%1)<.5)*.95*us)
pr=ch*(z>5.05)*(np.abs(y-.94)<.09)*(gz>.6); C=lay(C,BW,pr*(ax>.35)*(ax<.9)*us); C=lay(C,RD,pr*(ax>.35)*(ax<.9)*(((ax*3.6)%1)<.5)*us)
# verres : pare-brise, phares, viseur ; feux arriere
C=np.where(vi[:,None],rgb('#11181c'),C); Rg=np.where(vi,.16,Rg); jv=vi*(A*0+1); 
ph=cb*(z<-5.16)*(np.minimum(np.hypot(ax-.86,y-1.40),np.hypot(ax-1.07,y-1.40))<.088)+cs*(z<-3.47)*(np.hypot(ax-1.14,y-1.27)<.118); C=lay(C,rgb('#d4d7cc'),ph*.95); Rg=np.where(ph>0,.20,Rg)
le=to*(z<-.775)*(np.abs(y-2.51)<.08)*(gz<-.6); C=lay(C,rgb('#0b1216'),le*.97); Rg=np.where(le>0,.16,Rg); ra_=to*(z<-1.55)*(np.hypot(x,y-1.985)<.342); C=lay(C,rgb('#a7aaa0'),ra_*.9); Rg=np.where(ra_>0,.5,Rg)
fa=cs*(z>3.565)*(np.abs(y-1.13)<.035)*(ax>1.0)+ch*(z>5.10)*(ax>.95); C=lay(C,rgb('#8f1f16'),fa*.95); Rg=np.where(fa>0,.3,Rg); pn_=an*(gz<-.7)*(y<3.24); C=lay(C,rgb('#4c5145'),pn_*.9); q=((x*14)%1<.12)|((y*14)%1<.12); C=lay(C,rgb('#2f332c'),pn_*q*.8)
# ----- patine -----
de=1-np.einsum('ij,ij->i',G,N); arete=ss(.010,.055,de)*(A>.45)*(1-(ma|ro|ga|vi|ba))*(1-ss(.8,.95,cu*0+0)); lisse_=ta+est('verin')+(cn*(z<-.8)); arete=arete*(1-np.clip(lisse_,0,1)); C=lay(C,rgb('#a5a89f'),arete*(.30+.70*chip)*.62); Rg=np.where(arete*chip>.4,.40,Rg)
vert=1-np.abs(ny); cl=fbm3(P*np.array([8.,.55,8.]),341,3,.55); C*=(1-.20*vert*ss(.02,.45,cl))[:,None]; C=lay(C,rgb('#5b4632'),vert*ss(.24,.46,fbm3(P*np.array([13.,.9,13.]),347,3,.55))*.30*(1-vi)) # coulures, rouille
mot=fbm3(P*3.1,351,4,.6); C*=(1+.10*mot)[:,None]; C*=(1+.07*fbm3(P*40,353,2,.5))[:,None]
C*=(1-.62*LN)[:,None]; C*=(1-.10*RV)[:,None]; C=lay(C,C*1.35,RV*.25)
bas=ss(1.28,.20,y+.42*mot)*(1-est('maillon')*.6); po=bas*(.45+.55*ss(-.25,.35,fbm3(P*5.3,357,3,.6))); plat=ss(.6,.95,ny)*ss(-.1,.4,fbm3(P*2.2,359,3)); pous=rgb('#857a64'); haut_=~(est('rampe','verin','canons','antenne'))
C=lay(C,pous,po*haut_*.66); C=lay(C,pous,plat*haut_*.26); Rg=lay(Rg[:,None],[.90],np.clip(po*haut_*.8+plat*.3,0,1))[:,0]; C=lay(C,rgb('#3b3328'),ss(.62,.15,A)*.35*(1-vi))
C*=(1-.42*ss(.72,.12,A))[:,None]; Hh=np.clip(.5-.42*LN+.22*RV,0,.78)
C=np.clip(C*1.06,0,1).astype(F); Rg=np.clip(Rg+.03*mot,.16,.95).astype(F)
r_=[]
for q,nom in ((C,'a'),(np.stack([A,Rg,Hh],1).astype(F),'b')):
    im=np.zeros((W*W,3),F); im[k]=np.clip(q,0,1); im=im.reshape(W,W,3); m=np.zeros(W*W,np.uint8); m[k]=1; m=m.reshape(W,W); im=dilate(im,m.copy(),3); pl_=cv2.dilate(m,np.ones((3,3),np.uint8)).astype(F); pl_=np.where(m>0,1,pl_*(im.max(-1)>0)).astype(F); im=remplir(im,pl_); Image.fromarray((np.clip(im,0,1)*255+.5).astype('u1')).save(f'engins_{nom}.png',compress_level=1)
pickle.dump((PI,M,PV),open_('peint.pkl','wb')); print('fini %.0f s'%(time.time()-t0))
