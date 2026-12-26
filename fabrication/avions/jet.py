# "Kria" : chasseur bimoteur original. x droite, y haut, z arriere (nez vers -z). metres.
import numpy as np, pickle, time
from mlib import *
t0=time.time()
FUS=Table([ # z   a    ht   hb   yc    nt   nb
 (-9.55,.015,.015,.015,-.235,2,2),(-9.35,.085,.080,.080,-.225,2,2),(-8.9,.205,.185,.190,-.205,2,2),(-8.2,.345,.305,.315,-.17,2,2.05),(-7.4,.462,.405,.430,-.13,2.05,2.1),(-6.6,.548,.480,.535,-.09,2.1,2.2),
 (-5.8,.610,.530,.625,-.06,2.15,2.3),(-5.0,.660,.600,.690,-.04,2.2,2.4),(-4.2,.705,.760,.735,-.02,2.15,2.5),(-3.4,.745,.880,.770,0,2.1,2.6),(-2.4,.800,.900,.790,.0,2.1,2.8),(-1.0,.870,.850,.790,.0,2.2,3),(0.8,.930,.760,.770,.0,2.3,3),
 (2.6,.930,.660,.700,.02,2.4,3),(4.4,.840,.540,.580,.05,2.4,2.8),(6.0,.640,.400,.430,.08,2.3,2.4),(7.4,.400,.250,.260,.10,2.1,2.1),(8.4,.215,.130,.140,.11,2,2),(9.05,.03,.03,.03,.11,2,2)])
NAC=Table([ # z  a   ht   hb   yc   nt  nb  xc
 (-4.2,.475,.640,.640,-.30,9,9,1.330),(-3.0,.490,.655,.655,-.29,9,8,1.330),(-1.6,.540,.690,.690,-.24,6,6,1.310),(0.2,.600,.715,.715,-.17,4,4.2,1.270),(2.2,.650,.710,.700,-.10,3,3,1.200),(4.2,.670,.690,.680,-.05,2.4,2.4,1.110),(6.0,.655,.660,.655,-.02,2.05,2.05,1.040),(7.05,.630,.630,.630,0,2,2,1.010)])
DUCT=Table([(-4.6,.430,.595,.595,-.30,9,9,1.330),(-2.6,.445,.610,.610,-.29,9,8,1.330),(-1.2,.455,.560,.560,-.24,4,4,1.300),(0.4,.46,.47,.47,-.16,2,2,1.260)])
def poly_sd(px,pz,pts):
    """distance signee 2D (negatif dedans) a un polygone"""
    pts=np.array(pts,F); d=np.full(px.shape,1e9,F); s=np.ones(px.shape,F); n=len(pts)
    for i in range(n):
        a=pts[i];b=pts[(i+1)%n]; ex,ez=b-a; wx,wz=px-a[0],pz-a[1]; t=np.clip((wx*ex+wz*ez)/(ex*ex+ez*ez),0,1); dx,dz=wx-ex*t,wz-ez*t; d=np.minimum(d,dx*dx+dz*dz)
        c1=pz>=a[1];c2=pz<b[1];c3=ex*wz>ez*wx; fl=(c1&c2&c3)|(~c1&~c2&~c3); s=np.where(fl,-s,s)
    return s*np.sqrt(d)
LERX=[(.28,-8.1),(.36,-7.7),(.56,-6.95),(.86,-6.0),(1.22,-5.0),(1.62,-4.0),(1.98,-2.95),(2.10,-2.0),(2.10,3.4),(.2,3.4),(.2,-8.1)]
BOOM=[(1.42,2.6),(1.80,3.1),(1.86,7.35),(1.66,8.05),(1.44,7.9),(1.30,6.4)]
def body(P,cut=True):
    x,y,z=P; ax=np.abs(x)
    d=loft(P,FUS)
    n=loft(P,NAC,True)
    # plan d'entree d'air incline, levre superieure en avant
    n=np.maximum(n,(-3.10-.62*(y+.30)-z)*.85)
    k=.03+.27*ss(-2.9,-.4,z)
    if cut: # conduit d'entree d'air, creuse avant d'ajouter l'apex
        dk=loft(P,DUCT,True); n=smax(n,-np.where(z<.35,np.maximum(dk,(-6-z)),1.).astype(F),.012)
    d=smin(d,n,k)
    # apex de voilure, galbe au dessus de l'entree d'air
    q=poly_sd(ax,z,LERX); yc=.17+.185*ss(-.6,-3.3,z)-.115*ss(-4.9,-7.4,z); yy=np.abs(y-yc); r0=.010+.024*ss(-8.0,-6.6,z); th=np.minimum(.15*ss(-7.9,-4.5,z)+.012,r0+np.maximum(-q-r0,0)*.24); e=np.maximum(q+r0,0); pl=np.where(q>-r0,np.sqrt(e*e+yy*yy)-r0,(yy-th)*.97)
    d=smin(d,pl.astype(F),.05+.14*ss(-5,-1.5,z))
    q=poly_sd(ax,z,BOOM); yy=np.abs(y-.05); w=np.sqrt(np.maximum(q+.13,0)**2+np.maximum(yy-.05,0)**2)-.13; d=smin(d,w.astype(F),.12)
    # dos : carenage entre verriere et derive
    if cut:
        cx=np.maximum(np.abs(x)-.33,0); cz=np.maximum(np.abs(z+5.05)-1.02,0); cy=np.maximum(.02-y,0); c=np.sqrt(cx*cx+cz*cz+cy*cy)-.09; d=smax(d,-c.astype(F),.015)
        # bouche du canon, cote gauche
        g=np.sqrt((x+1.02)**2+(y-.225)**2)-.045; g=np.maximum(g,np.maximum(z+3.6,-4.6-z)); d=smax(d,-g,.01)
    return d
print('volume...'); v,f=grid_mc(body,(-2.2,-1.12,-9.7),(2.2,1.12,9.2),.023); print(len(v),len(f),time.time()-t0)
v=project(body,v,2); v,f=decimate(v,f,30000); v=project(body,v,2)
vn=nrm(grad(body,v)); cn=corner_normals(v,f,vn,36); a,fi=index(v[f],cn); B=Part('corps',a[:,:3],a[:,3:6],fi,0); print('corps',len(B.v),len(B.f),time.time()-t0)

# ---------- voilures ----------
def zle(x): return -2.05+(x-1.55)*.880-(.13 if x>4.45 else 0)
def zte(x): return 4.42-(x-1.55)*.205
def wrow(x0,x1,n=2): return [(i/(n-1),x0+(x1-x0)*i/(n-1),zle(x0+1e-4)+(x1-x0)*i/(n-1)*.880,zte(x0+(x1-x0)*i/(n-1)),.17-.026*(x0+(x1-x0)*i/(n-1)-1.55),.056-.018*(x0+(x1-x0)*i/(n-1)-1.55)/4.9) for i in range(n)]
W1=Wing(wrow(1.50,4.45)); W2=Wing(wrow(4.4501,6.42)); 
r=W2.r[-1]; W3=Wing([(0,)+tuple(r[1:]),(1,r[1]+.17,r[2]+.62,r[3]+.03,r[4]-.004,.030)])
R=[]; uf=lambda x,W:(x-W.r[0,1])/(W.r[-1,1]-W.r[0,1])
hf=.785; ha=.755
fx0,fx1=uf(1.98,W1),uf(4.36,W1); ax0,ax1=uf(4.56,W2),uf(6.20,W2)
w=[W1.patch('',0,1,0,hf,10,16),W1.patch('',0,fx0,hf,1,2,4),W1.patch('',fx1,1,hf,1,1,4),W2.patch('',0,1,0,ha,7,14),W2.patch('',0,ax0,ha,1,1,4),W2.patch('',ax1,1,ha,1,1,4),W3.patch('',0,1,0,1,2,16)]
R.append(merge('aile_D',w))
def mov(name,W,u0,u1,h,g=.006,gu=.004):
    p=W.patch(name,u0+gu,u1-gu,h+g,1,5,5); a=W.P(np.array(u0),np.array(h+g),1);a2=W.P(np.array(u0),np.array(h+g),-1);b=W.P(np.array(u1),np.array(h+g),1);b2=W.P(np.array(u1),np.array(h+g),-1); A=(a+a2)/2;Bb=(b+b2)/2; p.pivot=A; p.axis=nrm(Bb-A); return p
R.append(mov('volet_D',W1,fx0,fx1,hf)); R.append(mov('aileron_D',W2,ax0,ax1,ha))
# stabilisateurs monoblocs
S=Wing([(0,1.80,5.35,8.35,.03,.045),(.18,2.20,5.72,8.52,.028,.045),(1,4.12,7.60,8.98,.0,.035)]); s=S.patch('stab_D',0,1,0,1,8,16); s.pivot=np.array([1.8,.03,7.15]); s.axis=nrm(np.array([1.,-.012,.10])); R.append(s)
# derives inclinees
cant=np.radians(21)
def fr(q): # x-> hauteur
    h=q[...,0]; e=q[...,1]; return np.stack([1.60+h*np.sin(cant)+e*np.cos(cant),.10+h*np.cos(cant)-e*np.sin(cant),q[...,2]],-1)
D=Wing([(0,0,3.55,6.85,0,.050),(.12,.33,4.10,6.90,0,.048),(.93,2.55,6.02,7.35,0,.038),(1,2.72,6.42,7.38,0,.030)],frame=fr); hd=.72; u0,u1=.13,.80
d=[D.patch('',0,1,0,hd,10,14),D.patch('',0,u0,hd,1,1,4),D.patch('',u1,1,hd,1,2,4)]; R.append(merge('derive_D',d)); R.append(mov('gouverne_D',D,u0,u1,hd))
# ogives de bout de derive et d'aile
def pod(name,c,L0,L1,r,ax=16,mat=0):
    t=np.linspace(0,1,15); prof=np.where(t<.5,r*np.sin(np.pi*np.minimum(t*1.5,.5))**.8,r*np.clip(1-np.maximum((t-.5)/.5,0)**2.2,0,1)**.8); th=np.linspace(0,2*np.pi,ax,endpoint=False)
    G=np.stack([np.stack([c[0]+prof*np.cos(q),c[1]+prof*np.sin(q),c[2]+L0+(L1-L0)*t],-1) for q in th],0); return from_grid(name,G,mat,flip=True,closeu=True)
tp=fr(np.array([[2.74,0,6.9]]))[0]; R.append(pod('ogive_D',tp,-.62,.60,.062))
wt=W3.P(np.array(1.),np.array(.5),1); wt=np.array([W3.r[-1,1]+.03,W3.r[-1,4],2.75])
# rail et missile de bout d'aile : le rail fait partie de l'aile
R.append(pod('rail_D',wt+np.array([.02,0,.1]),-1.05,1.05,.050,12))
# pylones
def slab(name,x,z0,z1,y0,y1,w,sw=.5):
    c=[]; 
    zz=np.linspace(0,1,9); prof=w*np.sin(np.pi*zz**.7)**.7
    G=np.stack([np.stack([x+s_*prof,np.full(9,yy),z0+dz+(z1-z0)*zz],-1) for s_,yy,dz in ((1,y1,0),(1,y0,sw))],0); a=from_grid('',G); G2=G.copy(); G2[...,0]=2*x-G2[...,0]; b=from_grid('',G2,flip=True); m=merge(name,[a,b]); fnm=fnormals(m.v,m.f); c=m.v[m.f].mean(1)[:,0]-x
    bad=(fnm[:,0]*c<0); m.f[bad]=m.f[bad][:,::-1]; m.n=np.where(((m.v[:,0]-x)*m.n[:,0]<0)[:,None],-m.n,m.n); return m
R.append(slab('pylone1_D',2.95,-.15,2.35,-.34,.13,.045)); R.append(slab('pylone2_D',4.15,.95,2.85,-.24,.10,.040))
# ---------- tuyeres ----------
def nozzle(cx):
    np_=15; m=6; phi=np.linspace(0,2*np.pi,np_*m,endpoint=False); lp=((phi/(2*np.pi)*np_)%1)-.5; gr=.022*np.abs(lp*2)**7
    zz=np.array([6.86,6.95,7.05,7.06,7.30,7.60,7.90,8.18,8.215]); rr=np.array([.640,.640,.632,.606,.600,.582,.548,.500,.490]); G=[]
    for z,r in zip(zz,rr): e=gr*(0 if z<7.055 else 1+(z-7.06)*.9); G.append(np.stack([cx+(r-e)*np.cos(phi),(r-e)*np.sin(phi),np.full_like(phi,z)],-1))
    o=from_grid('',np.stack(G,1),1,flip=True,closeu=True)
    z2=np.array([8.215,8.10,7.75,7.40,7.05,6.75]); r2=np.array([.472,.468,.440,.425,.470,.480]); G=[]
    for z,r in zip(z2,r2): e=gr*.8; G.append(np.stack([cx+(r+e)*np.cos(phi),(r+e)*np.sin(phi),np.full_like(phi,z)],-1))
    i=from_grid('',np.stack(G,1),2,flip=True,closeu=True); rim=from_grid('',np.stack([o.v.reshape(len(phi),-1,3)[:,-1],i.v.reshape(len(phi),-1,3)[:,0]],1),1,flip=True,closeu=True)
    return merge('',[o,rim],1),i
no,ni=nozzle(1.010); nl,nil=nozzle(-1.010)
# soufflantes au fond des entrees
def disc(cx,cy,z,r,mat,n=36,sg=-1):
    th=np.linspace(0,2*np.pi,n,endpoint=False); L_=np.stack([cx+r*np.cos(th),cy+r*np.sin(th),np.full(n,z)],-1); p=fan('',L_,mat); 
    if fnormals(p.v,p.f)[0,2]*sg<0: p.f=p.f[:,::-1]; p.n=-p.n
    return p
fans=[]
for sx in (1,-1):
    fans.append(disc(sx*1.262,-.165,.30,.46,3)); c=pod('',(sx*1.262,-.165,.28),-.42,.30,.13,14,3); fans.append(c)
burn=[disc(sx*1.010,0,6.80,.49,2,36,1) for sx in (1,-1)]
# ---------- verriere, poste de pilotage ----------
CAN=Table([(-6.78,.03,.05,.05,.37,2,2),(-6.5,.175,.150,.05,.375,2.1,2),(-6.1,.285,.305,.05,.385,2.15,2),(-5.6,.372,.460,.05,.395,2.2,2),(-5.0,.420,.570,.05,.405,2.2,2),(-4.4,.430,.590,.05,.42,2.15,2),(-3.9,.400,.545,.05,.43,2.1,2),(-3.45,.330,.460,.05,.44,2.0,2)])
def canopy(z0,z1,nz,mat,off=0,th0=0,th1=np.pi,nt=30):
    z=np.linspace(z0,z1,nz); a,ht,hb,yc,nt_,nb=CAN(z); th=np.linspace(th0,th1,nt); G=[]
    for q in th:
        c,s=np.cos(q),np.sin(q); G.append(np.stack([(a+off)*np.sign(c)*np.abs(c)**(2/nt_),yc-.03+(ht+off+.03)*np.abs(s)**(2/nt_),z],-1))
    return from_grid('verriere',np.stack(G,0),mat,flip=True)
glass=canopy(-6.76,-3.50,26,4)
frame=merge('cadre',[canopy(-5.98,-5.90,3,0,.008),canopy(-3.62,-3.46,3,0,.008),canopy(-6.74,-3.46,26,0,.007,0,.16,4),canopy(-6.74,-3.46,26,0,.007,np.pi-.16,np.pi,4)])
def box(c,s,mat=5,rot=0):
    m=trimesh.creation.box(extents=s); v=m.vertices.copy(); ca,sa=np.cos(rot),np.sin(rot); y=v[:,1]*ca-v[:,2]*sa; z=v[:,1]*sa+v[:,2]*ca; v[:,1]=y;v[:,2]=z; v=v+np.array(c); f=m.faces; fnm=fnormals(v,f); return Part('',v[f].reshape(-1,3),np.repeat(fnm,3,0),np.arange(len(f)*3).reshape(-1,3),mat)
def sph(c,r,mat,sc=(1,1,1)):
    m=trimesh.creation.icosphere(3,1.); v=m.vertices*np.array(sc)*r+np.array(c); return Part('',v,nrm(m.vertices/np.array(sc)),m.faces.copy(),mat)
ck=[box((0,.34,-4.42),(.40,.78,.12),5,-.22),box((0,.74,-4.30),(.24,.20,.10),5,-.22),box((0,.03,-4.78),(.40,.10,.62),5),box((0,.32,-5.72),(.56,.26,.22),5,.35),box((-.27,.20,-5.0),(.12,.10,1.2),5),box((.27,.20,-5.0),(.12,.10,1.2),5),
    sph((0,.665,-4.72),.150,6,(1,1.05,1.12)),sph((0,.655,-4.775),.140,7,(.93,.72,1.05)),sph((0,.36,-4.70),.21,5,(1.15,1.2,.8)),box((0,.60,-5.80),(.17,.20,.008),7,-.75)]
cock=merge('cockpit',ck,5)
def orient(p,axis=None):
    # normales vers l'exterieur : volume signe pour les pieces fermees, direction radiale pour les tubes
    if axis is None:
        a,b,c=p.v[p.f[:,0]],p.v[p.f[:,1]],p.v[p.f[:,2]]; o=p.v.mean(0); s_=np.einsum('ij,ij->i',a-o,np.cross(b-o,c-o)).sum()
    else: s_=np.einsum('ij,ij->i',(p.v-np.array(axis))*[1,1,0],p.n).sum()
    if s_<0: p.f=p.f[:,::-1]; p.n=-p.n
    return p
for p in R: orient(p)
for q in (no,nl): orient(q,(q.v[:,0].mean(),0,0))
for q in (glass,frame): orient(q,(0,.42,0))
allR=R; allL=[p.mirror(p.name.replace('_D','_G')) for p in R]
# sondes et antennes
ant=[slab('',0,-1.9,-1.55,.86,1.10,.012,.12),slab('',0,.7,1.1,-1.05,-.74,.014,-.0)]
probe=pod('',(0,-.235,-9.55),-1.0,.25,.022,8,1); bits=merge('details',[orient(q) for q in ant+[probe]],0)
OPA=[B]+allR+allL+[no.__class__('tuyere_D',no.v,no.n,no.f,1),Part('tuyere_G',nl.v,nl.n,nl.f,1),frame,bits]
INN=[merge('foyer',[ni,nil]+burn,2),merge('soufflante',fans,3),cock]
for p in OPA+INN+[glass]: print(f'{p.name:12s} v{len(p.v):6d} f{len(p.f):6d} mat{p.mat}')
print('total faces',sum(len(p.f) for p in OPA+INN+[glass]),time.time()-t0)
pickle.dump((OPA,INN,glass),open('kria.pkl','wb'))
