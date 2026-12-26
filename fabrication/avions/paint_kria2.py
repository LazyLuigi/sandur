from paint import *
t0=time.time(); W=int(sys.argv[1]) if len(sys.argv)>1 else 4096
OPA,INN,glass=pickle.load(open('kria_uv.pkl','rb')) # depliage conserve : la geometrie livree ne change pas
k,P,N,pid=texels(OPA,W); print('texels',len(k),time.time()-t0)
occ=OPA+[p for p in INN]; ov=np.concatenate([p.v for p in occ]); o=0; of=[]
for p in occ: of.append(p.f+o); o+=len(p.v)
of=np.concatenate(of)
# occlusion a demi resolution puis agrandie
k2,P2,N2,_=texels(OPA,W//2); A=ao(ov,of,P2,N2,rays=36); im=np.zeros((W//2,W//2,1),F); im.reshape(-1)[k2]=A; m=np.zeros((W//2,W//2),np.uint8); m.reshape(-1)[k2]=1; im=dilate(im,m,6)[...,0]
import cv2
A=cv2.resize(cv2.GaussianBlur(im,(0,0),.8),(W,W),interpolation=cv2.INTER_LINEAR).reshape(-1)[k]; print('occlusion',A.mean(),time.time()-t0)
names=[p.name for p in OPA]; x,y,z=P.T; ax=np.abs(x); nx,ny,nz=N.T
isb=pid==names.index('corps'); wing=np.isin(pid,[i for i,n in enumerate(names) if n.split('_')[0] in('aile','volet','aileron')]); stab=np.isin(pid,[i for i,n in enumerate(names) if n.startswith('stab')]); fin=np.isin(pid,[i for i,n in enumerate(names) if n.split('_')[0] in('derive','gouverne')]); podf=np.isin(pid,[i for i,n in enumerate(names) if n.startswith('ogive')]); noz=np.isin(pid,[i for i,n in enumerate(names) if n.startswith('tuyere')]); fr_=pid==names.index('cadre'); rail=np.isin(pid,[i for i,n in enumerate(names) if n.startswith('rail') or n.startswith('pylone')])
top=ny>0
# ----- livree deux gris, bords estompes -----
g1,g2,g3=rgb('#525c66'),rgb('#747d84'),rgb('#838c92')
Q=P*np.array([1,1.0,1]); f=fbm3(Q/np.array([3.4,3.4,4.6]),5,3,.45)+.10*vn3(P/1.1,9); cam=ss(-.035,.035,f)
C=lay(np.tile(g1,(len(k),1)),g2,cam); under=ss(.12,-.32,ny)*(1-fin); C=lay(C,g3,under*.85)
Hh=np.full(len(k),.5,F); Rg=np.full(len(k),.47,F)
# ----- panneaux : chaque tole a sa teinte et son brillant -----
def h1(i): i=(np.asarray(i,np.int64)*2654435761)&0xffffffff; i=(i^(i>>15))*0x2c1b3c6d&0xffffffff; i=(i^(i>>12))*0x297a2d39&0xffffffff; return ((i^(i>>15))&0xffff)/65535.
zs_=np.array([-8.42,-7.05,-5.7,-4.5,-3.32,-2.35,-1.25,.05,1.35,2.65,3.85,5.05,6.15]); sg=(x>0).astype(np.int64)
cb=np.searchsorted(zs_,z)*64+np.where(np.abs(ny)>.55,np.searchsorted([.44,1.02,1.52],ax)+8*(ny>0),32+np.searchsorted([-.45,-.02,.05],y))*2+sg
zl=-2.05+(ax-1.55)*.880-.13*(ax>4.45); zt=4.42-(ax-1.55)*.205; c=(z-zl)/(zt-zl); ch=zt-zl
cw_=4096+np.searchsorted([.055,.30,.52,.70],c)*64+np.searchsorted([2.35,3.05,3.72,4.45,5.15,5.85],ax)*4+sg*2+(ny>0)
ca,sa=np.cos(np.radians(21)),np.sin(np.radians(21)); hf=(ax-1.60)*sa+(y-.10)*ca
cf_=8192+np.searchsorted([.45,1.05,1.65,2.2],hf)*32+np.searchsorted([.30,.55],(z-(3.55+hf*.93))/(3.3-hf*.86))*4+sg*2+(nx*np.sign(x)>0)
cs_=16384+np.searchsorted([2.45,3.1,3.7],ax)*32+np.searchsorted([.35,.68],(z-(5.35+(ax-1.8)*.97))/(2.6*(1-(ax-1.8)*.25)))*4+sg*2+(ny>0)
cel=np.where(isb,cb,np.where(wing,cw_,np.where(fin,cf_,np.where(stab,cs_,pid+32768)))); pan=h1(cel)-.5; pan2=h1(cel+777)-.5
neuf=h1(cel+4242); rem=np.where(neuf>.93,.15,np.where(neuf<.055,-.13,0)) # quelques toles remplacees, plus claires ou plus sombres que leurs voisines
C*=(1+.12*pan+rem)[:,None]; C*=1+np.stack([pan2*.035,pan2*0,-pan2*.045],1); Rg+=.13*pan2-.35*rem
# ----- lignes de structure -----
LN=np.zeros(len(k),F); RV=np.zeros(len(k),F)
BD=np.zeros(len(k),F)
def bande(d,mask,w=.058):
    global BD
    BD=np.maximum(BD,np.clip((w-np.abs(d))/.006,0,1)*mask)
def ring(d,mask,w=.0065):
    global LN,RV
    LN=np.maximum(LN,line(d,w)*mask); 
def rivets(d,s,mask,off=.034,pas=.075,r=.0085):
    global RV
    e=np.minimum(np.abs(d-off),np.abs(d+off)); q=np.abs((s/pas)%1-.5)*pas; RV=np.maximum(RV,np.clip(1.3-np.sqrt(e*e+q*q)/r,0,1)*mask)
al=np.where(np.abs(ny)>.6,x,y) # coordonnee le long de la section
for zz in (-8.42,-7.05,-3.32,-2.35,-1.25,.05,1.35,2.65,3.85,5.05,6.15):
    ring(z-zz,isb); rivets(z-zz,al,isb*(zz>-8.4),off=.075 if zz in (-7.05,-2.35,.05,2.65,5.05) else .034); (bande(z-zz,isb) if zz in (-7.05,-2.35,.05,2.65,5.05) else None)
for xx,z0,z1 in ((.0,-8.4,-6.9),(.44,-3.3,6.1),(1.02,-2.3,6.1),(1.52,-2.6,3.8)):
    mk=isb*(np.abs(ny)>.55)*(z>z0)*(z<z1); ring(ax-xx,mk); rivets(ax-xx,z,mk,off=.075 if xx==1.02 else .034); (bande(ax-xx,mk) if xx==1.02 else None)
for yy,z0,z1 in ((-.02,-8.4,-3.2),(-.42,-7.0,-3.0),(-.45,-2.4,5.9),(.05,1.3,6.1)):
    mk=isb*(np.abs(nx)>.55)*(z>z0)*(z<z1); ring(y-yy,mk); rivets(y-yy,z,mk)
def rect(mask,u,v,cu,cv,wu,wv,r=.04,tint=None,w=.0065,dent=0):
    global LN,C,Rg
    if dent: v=v+np.sign(v-cv)*(np.abs((u/(.17))%1-.5)*2-.5)*dent # bords en dents de scie
    du=np.abs(u-cu)-wu/2+r; dv=np.abs(v-cv)-wv/2+r; d=np.sqrt(np.maximum(du,0)**2+np.maximum(dv,0)**2)+np.minimum(np.maximum(du,dv),0)-r; LN=np.maximum(LN,line(d,w)*mask)
    if tint: C=np.where(((d<0)&(mask>0))[:,None],C*tint,C); Rg=np.where((d<0)&(mask>0),Rg+(tint-1)*1.1,Rg)
rng=np.random.default_rng(12)
for i in range(46): # trappes d'acces
    s=rng.choice([-1,1]); zz=rng.uniform(-7,5.8); w1=rng.uniform(.14,.42); w2=rng.uniform(.18,.62); t=1+rng.uniform(-.075,.075); q=rng.integers(3)
    if q==0: rect(isb*top*(ny>.6),x,z,s*rng.uniform(.2,1.6),zz,w1,w2,tint=t)
    elif q==1: rect(isb*(ny<-.6),x,z,s*rng.uniform(.15,1.5),zz,w1,w2,tint=t)
    else: rect(isb*(nx*s>.6),y,z,rng.uniform(-.6,.2),zz,w1*.7,w2,tint=t)
# trappes de train et aerofrein
for s in (1,-1): rect(isb*(ny<-.5),x,z,s*1.05,1.75,.62,1.9,.05,w=.010,dent=.085,tint=1.05); rect(isb*(ny<-.5),x,z,s*.21,-5.0,.40,1.7,.05,w=.010,dent=.085,tint=1.05)
rect(isb*(ny>.5),x,z,0,-.1,.78,1.7,.08,w=.010,dent=.10,tint=.95)
# voilure
for f_ in (.055,.30,.52,.70): d=(c-f_)*ch; ring(d,wing*(ax<6.4)); rivets(d,ax,wing*(ax<6.4),off=.075 if f_ in(.055,.70) else .034); (bande(d,wing*(ax<6.4)) if f_ in (.055,.70) else None)
for xx in (2.35,3.05,3.72,4.45,5.15,5.85): ring(ax-xx,wing*(c<.72)); rivets(ax-xx,z,wing*(c<.72),off=.075 if xx in(3.05,4.45,5.85) else .034); (bande(ax-xx,wing*(c<.72)*(c>.055)) if xx in (3.05,4.45,5.85) else None)
for i in range(26):
    s=rng.choice([-1,1]); xx=rng.uniform(1.9,5.8); q=rng.uniform(.1,.66); zz=-2.05+(xx-1.55)*.88+q*(6.47-(xx-1.55)*1.085); rect(wing*(ny*rng.choice([-1,1])>0),x,z,s*xx,zz,rng.uniform(.14,.36),rng.uniform(.14,.42),tint=1+rng.uniform(-.07,.07))
# empennages
for q in (.35,.68): ring((z-(5.35+(ax-1.8)*.97)-q*2.6*(1-(ax-1.8)*.25)),stab)
for xx in (2.45,3.1,3.7): ring(ax-xx,stab)
for q in (.45,1.05,1.65,2.2): ring(hf-q,fin); rivets(hf-q,z,fin,off=.075 if q in(1.05,) else .034); (bande(hf-q,fin) if q==1.05 else None)
for q in (.30,.55): ring(z-(3.55+hf*.93+q*(3.3-hf*.86)),fin)
ring(z+9.02,isb,.006)
print('panneaux',time.time()-t0,flush=True)
# ----- patine -----
# la crasse file dans le sens de l'air : de grandes traces tres diluees, puis des filets fins et nets
strk=fbm3(P*np.array([7,7,.42]),31,3,.55); grime=ss(.05,.55,strk); C*=(1-.085*grime*(.6+.4*under))[:,None]
fil=fbm3(P*np.array([30,30,1.1]),33,3,.6); C*=(1-.105*ss(.10,.48,fil)*(.55+.45*ss(-.2,.4,strk)))[:,None]; C*=(1+.05*ss(.22,.50,-fil))[:,None]
mot=fbm3(P*2.3,41,4,.6); C*=(1+.034*mot)[:,None]; grain=fbm3(P*46,45,2,.5); C*=(1+.045*grain)[:,None]
# retouches de peinture plus claires ou plus sombres le long des lignes
near=np.zeros(len(k),F); near=np.clip(LN*0+0,0,1); tch=ss(.24,.30,fbm3(P*2.2,51,4,.55)); C=lay(C,C*1.085,tch*.8); tch2=ss(.30,.36,fbm3(P*1.8+9,57,4,.55)); C=lay(C,C*.92,tch2*.8)
C*=(1-.075*BD)[:,None]; Rg+=.075*BD; C*=(1-.62*LN)[:,None]; C*=(1-.22*RV)[:,None]
# coulures derriere les joints
for zz in (-3.32,-1.25,1.35,2.65,3.85,5.05): d=z-zz; C*=(1-.17*isb*ss(0,.02,d)*np.exp(-np.maximum(d,0)/.32)*ss(-.2,.6,vn3(P*np.array([13,13,1.2]),61)))[:,None]
d=(c-.785)*ch; C*=(1-.22*wing*ss(-.9,0,d)*np.exp(-np.abs(d)/.35)*ss(-.1,.7,vn3(P*np.array([11,3,1]),63)))[:,None]
# suie autour des tuyeres
so=isb*ss(4.9,7.2,z)*ss(.9,.55,np.abs(ax-1.01))+fin*ss(1.0,.0,hf)*ss(5.3,6.9,z)*.5+stab*ss(2.6,1.9,ax)*.5; C=lay(C,rgb('#2c2b2a'),so*(.60+.30*mot)); 
# bords d'attaque uses, levres, apex
le=wing*ss(.022,.002,c)*(np.abs(ny)<.95); edge=le+fin*ss(.05,.0,(z-(3.55+hf*.969))/3); chip=ss(-.05,.30,fbm3(P*21,71,3,.6)); C=lay(C,rgb('#9da2a4'),np.clip(edge,0,1)*chip*.75); Rg=np.where(edge*chip>.4,.34,Rg)
A2=np.clip(A,0,1); cav=ss(.75,.15,A2); C*=(1-.45*cav)[:,None]
# ----- radome, antireflet, cadre -----
rad=isb*ss(-8.40,-8.43,z); C=lay(C,rgb('#4a5056'),rad*.95); Rg=np.where(rad>.5,.52,Rg)
ag=isb*(z<-6.45)*(z>-8.40)*ss(.40,.37,ax+.035*(-6.45-z)*0)*ss(.45,.62,ny); C=lay(C,rgb('#24282b'),ag*.96); Rg=np.where(ag>.5,.72,Rg)
C=np.where(fr_[:,None],rgb('#3b4146'),C)
# ----- marquages -----
DK=rgb('#33393e'); LT=rgb('#aab1b5'); OR=rgb('#c9562a')
hx=shape(1.5,1.5,[(hexa(.62,np.pi/6),255),(hexa(.52,np.pi/6),0),(tern(.40),255)])
def flat(dec,cx,cz,sgn,mask,col,op=.85,rot=0): # vu de dessus, nez vers le haut
    global C
    u=(x-cx)*(1 if sgn>0 else -1); v=(z-cz); 
    if rot: u,v=u*np.cos(rot)-v*np.sin(rot),u*np.sin(rot)+v*np.cos(rot)
    C=lay(C,col,dec(u,v)*mask*(ny*sgn>.3)*op)
flat(hx,-4.55,1.95,1,wing,DK,.80); flat(hx,4.55,1.95,-1,wing,DK,.62); 
flat(text('07',.62),4.62,2.0,1,wing,DK,.80); flat(text('07',.62),-4.62,2.0,-1,wing,DK,.6)
def side(dec,cz,cy,s,mask,col,op=.9): # flanc, lu de l'exterieur
    global C
    u=(z-cz)*(-s if False else (1 if s<0 else -1)); C=lay(C,col,dec(u,-(y-cy))*mask*(nx*s>.35)*op)
for s in (1,-1):
    side(text('07',.40),-6.35,-.20,s,isb,DK); side(text('KRÍA',.115,sp=2),-5.55,-.12,s,isb,DK,.8); side(text('SECOURS',.05),-4.9,.02,s,isb,LT,.8)
    # numero et sterne sur la face externe des derives
    u=(z-5.72)*(1 if s<0 else -1); m=fin*(np.sign(x)==s)*(nx*s>.2); ter=shape(2,2,[(tern(.60,-1),255)]); C=lay(C,DK,ter(u,-(hf-1.42))*m*.85); C=lay(C,DK,text('SK·07',.20)((z-5.75)*(1 if s<0 else -1),-(hf-.62))*m*.85)
band=fin*ss(2.12,2.135,hf)*ss(2.36,2.345,hf); C=lay(C,OR,band*.92*(1-.25*chip)); C=np.where(podf[:,None],C*.0+rgb('#4a5157'),C); 
# avertissement d'entree d'air : lisere orange
rk=(z-(-3.10-.62*(y+.30))); lip=isb*(ax>1.62)*(y<.30)*(nx*np.sign(x)>.5)*ss(.10,.085,np.abs(rk-.42)); C=lay(C,OR,lip*.8*(1-.3*chip))
# chemins de marche : pointilles
wk=wing*top*(np.abs(ax-2.02)<.008+0)*((z*3)%1<.62)*(c>.1)*(c<.74); C=lay(C,LT,wk*.6)
fine=[('NE PAS MARCHER',2.95,2.05),('NE PAS MARCHER',5.2,2.6)]
for t,xx,zz in fine:
    for s in (1,-1): flat(text(t,.055),s*xx,zz,1,wing,LT,.75)
LU=np.zeros(len(k),F)
def lueur(mask,u,v,cu,cv,wu,wv):
    global LU
    d=np.maximum(np.abs(u-cu)-wu/2,np.abs(v-cv)-wv/2); LU=np.maximum(LU,np.clip(-d/.006,0,1)*mask)
for s in (1,-1):
    m=isb*(nx*s>.35); lueur(m,z,y,-5.35,.17,.62,.055); lueur(m,z,y,3.25,.20,.70,.055); lueur(fin*(np.sign(x)==s)*(nx*s>.2),z-hf*.97,hf,4.55,1.42,.055,.62); lueur(wing*top*(x*s>0),z-zl,ax,.62,6.05,.62,.055)
C=lay(C,rgb('#b9bf8e'),LU*.95)
# pochoirs : petites inscriptions, fleches de secours, reperes
rng=np.random.default_rng(5); PT=[text(t,.034) for t in('PURGE 2','HYD 210 BAR','MASSE','TRAPPE 14','NE PAS POUSSER','AZOTE','LEVAGE ICI','VERIN','PRISE STATIQUE')]
for i in range(44):
    s=rng.choice([-1,1]); t=PT[rng.integers(len(PT))]; q=rng.integers(4)
    if q==0: flat(t,s*rng.uniform(.2,1.7),rng.uniform(-6,5.5),1,isb,rgb('#30363a') if rng.random()<.6 else LT,.7)
    elif q==1: flat(t,s*rng.uniform(.2,1.6),rng.uniform(-6,5.5),-1,isb,rgb('#30363a'),.7)
    elif q==2: side(t,rng.uniform(-6,5),rng.uniform(-.45,.25),s,isb,rgb('#30363a') if rng.random()<.6 else LT,.7)
    else: flat(t,s*rng.uniform(2,5.7),rng.uniform(1.5,3.6),1 if rng.random()<.6 else -1,wing,rgb('#30363a') if rng.random()<.6 else LT,.7)
fl=shape(.5,.3,[([(-.2,-.05),(.02,-.05),(.02,-.11),(.2,0),(.02,.11),(.02,.05),(-.2,.05)],255)])
for s in (1,-1): side(fl,-4.35,-.04,s,isb,rgb('#c8a63a'),.8)
# ----- tuyeres : metal bleui par la chaleur -----
tz=ss(6.95,8.2,z); hc=lay(lay(np.tile(rgb('#6f6a66'),(len(k),1)),rgb('#5b5560'),ss(.25,.5,tz+.12*mot)),rgb('#8a6f55'),ss(.6,.85,tz+.12*mot)); hc=lay(hc,rgb('#3a3634'),ss(.86,1,tz)); C=np.where(noz[:,None],hc*(1+.12*mot[:,None])*(.55+.45*A2[:,None]),C); Rg=np.where(noz,.36+.08*mot,Rg)
Rg=np.clip(Rg-.05+.07*grime+.05*ss(.1,.5,fil)+.03*mot-.06*tch+.03*grain,.2,.9); Hh=np.clip(.5-.42*LN+.16*RV,0,1); Rg=np.where(LN>.5,.75,Rg); Hh=np.where(LU>.02,.5+.5*LU,Hh); Rg=np.where(LU>.5,.35,Rg)
# le materiau metal est code par une rugosite tres basse ? non : canal hauteur <.02 interdit, metal gere par piece
A2=np.clip(A2*1.05,0,1).astype(F); C=np.clip(C,0,1).astype(F); Rg=Rg.astype(F); Hh=Hh.astype(F); print('peinture',time.time()-t0,flush=True)
for n_ in [n_ for n_,v_ in list(globals().items()) if isinstance(v_,np.ndarray) and v_.size>1e6 and n_ not in('A2','C','Rg','Hh','k')]: del globals()[n_] # le depliage a 4096 tient alors dans 8 Go
finish('kria4',OPA,W,C,Rg,Hh,k,A2); print('fini',time.time()-t0)

