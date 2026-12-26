# "Hrafn" : aile volante ennemie, dessin original
from paint import *
from parts import *
t0=time.time(); W=1024
X =[0,.25,.6,1.0,1.5,2.1,2.9,3.6,5.0,6.4,7.4,7.95,8.25,8.38]
ZL=[-3.70,-3.62,-3.36,-3.00,-2.55,-2.06,-1.44,-.92,.10,1.12,1.86,2.32,2.72,3.05]
ZT=[3.55,3.42,2.98,2.55,2.24,2.10,2.12,2.24,2.62,3.06,3.38,3.54,3.60,3.52]
Yc=[.02,.02,.02,.02,.03,.06,.12,.165,.22,.235,.225,.215,.21,.21]
TH=[.150,.150,.148,.142,.134,.124,.114,.108,.098,.090,.084,.078,.070,.060]
from scipy.interpolate import PchipInterpolator as PI
xs=np.linspace(0,1,61); xx=np.interp(xs,np.linspace(0,1,len(X)),X); rows=[(t,x,float(PI(X,ZL)(x)),float(PI(X,ZT)(x)),float(PI(X,Yc)(x)),float(PI(X,TH)(x))) for t,x in zip(xs,xx)]
def hump(x,z):
    e=np.exp(-((x-1.02)/.50)**2)*ss(-2.9,-1.7,z)*ss(2.35,.9,z)*.40
    c=np.exp(-(x/.52)**2)*ss(-3.3,-1.2,z)*ss(3.2,-.2,z)*.20
    return e+c
class FW(Wing):
    def P(s,u,c,side):
        q=Wing.P(s,u,c,side); 
        if side>0: q[...,1]+=hump(q[...,0],q[...,2])
        return q
    def N(s,u,c,side):
        n=Wing.N(s,u,c,side); u=np.broadcast_to(u,n.shape[:-1]); n=np.where((u<1e-6)[...,None],n*[0,1,1],n); return nrm(n)
Wg=FW(rows,te=.018); uf=lambda x:np.interp(x,xx,xs); h=.76; e0,e1,e2=uf(3.35),uf(5.45),uf(7.45)
main=merge('coque',[Wg.patch('',0,1,0,h,44,18,capu=(False,True)),Wg.patch('',0,e0,h,1,18,5,capu=(False,True)),Wg.patch('',e2,1,h,1,7,5)])
def mv(name,a,b):
    g=.005; p=Wg.patch(name,a+.002,b-.002,h+g,1,10,5); A=(Wg.P(np.array(a),np.array(h),1)+Wg.P(np.array(a),np.array(h),-1))/2; Bb=(Wg.P(np.array(b),np.array(h),1)+Wg.P(np.array(b),np.array(h),-1))/2; p.pivot=A;p.axis=nrm(Bb-A); return p
el1,el2=mv('elevon1_D',e0,e1),mv('elevon2_D',e1,e2)
# entrees d'air au bord d'attaque et tuyeres dorsales
def ringtube(cx,cy,z0,z1,rx,ry,n,mat,inner=.86,flat=3.2,N=40):
    th=np.linspace(0,2*np.pi,N,endpoint=False); c,s=np.cos(th),np.sin(th); sx=np.sign(c)*np.abs(c)**(2/flat); sy=np.sign(s)*np.abs(s)**(2/flat); P=[]
    prof=[(z1,.80),(z0+.55,.97),(z0+.10,1.0),(z0+.02,.985),(z0,.93),(z0+.03,inner),(z0+.36,inner*.94)]
    G=np.stack([np.stack([cx+rx*k*sx,cy+ry*k*sy,np.full(N,z)],-1) for z,k in prof],1); p=from_grid('',G,mat,closeu=True)
    f=fnormals(p.v,p.f); m=p.v[p.f].mean(1)-np.array([cx,cy,0]); first=(np.arange(len(p.f))%((len(prof)-1)))==0
    if (f[first][:,0]*m[first][:,0]).mean()<0: p.f=p.f[:,::-1]; p.n=-p.n
    return p
ext=[]; inn=[]
for s in (1,-1):
    ext.append(ringtube(s*1.02,.075,-3.20,-1.9,.42,.205,0,0,inner=.84)); q=disc(s*1.02,.075,-2.9,1.,3,24,-1); q.v=(q.v-np.array([s*1.02,.075,0]))*np.array([.34,.165,1])+np.array([s*1.02,.075,0]); q.v=q.v.astype(F); inn.append(q)
    th=np.linspace(0,2*np.pi,30,endpoint=False); zz=[1.15,1.75,2.30,2.42,2.30,1.70]; rr=[.36,.345,.315,.30,.285,.27]; G=np.stack([np.stack([s*1.02+r*1.16*np.cos(th),.40-.035*(z-1.1)+r*.80*np.sin(th),np.full(30,z)],-1) for z,r in zip(zz,rr)],1); ext.append(from_grid('',G,1,flip=True,closeu=True)); L_=np.stack([s*1.02+.32*np.cos(th),.38+.23*np.sin(th),np.full(30,1.74)],-1); d=fan('',L_,2); 
    if fnormals(d.v,d.f)[0,2]<0: d.f=d.f[:,::-1]; d.n=-d.n
    inn.append(d)
CANT=Table([(-2.95,.03,.03,.1,.42,2,2),(-2.7,.17,.13,.1,.44,2,2),(-2.3,.29,.27,.1,.47,2.1,2),(-1.8,.35,.36,.1,.49,2.1,2),(-1.3,.34,.36,.1,.50,2.1,2),(-.8,.27,.26,.1,.49,2,2),(-.35,.13,.12,.1,.46,2,2),(-.15,.03,.03,.1,.44,2,2)])
z=np.linspace(-2.93,-.17,22); a,ht,hb,yc,nt_,nb=CANT(z); G=[]
for q in np.linspace(0,np.pi,24): c,s_=np.cos(q),np.sin(q); G.append(np.stack([a*np.sign(c)*np.abs(c)**(2/nt_),yc-.10+(ht+.10)*np.abs(s_)**(2/nt_),z],-1))
glass=from_grid('verriere',np.stack(G,0),4,flip=True)
def band(z0,z1):
    z=np.linspace(z0,z1,3); a,ht,hb,yc,nt_,nb=CANT(z); G=[]
    for q in np.linspace(0,np.pi,22): c,s_=np.cos(q),np.sin(q); G.append(np.stack([(a+.007)*np.sign(c)*np.abs(c)**(2/nt_),yc-.10+(ht+.107)*np.abs(s_)**(2/nt_),z],-1))
    return from_grid('',np.stack(G,0),0,flip=True)
bands=[band(q,q+.05) for q in (-2.45,-1.9,-1.35,-.85)]
pil=[sph((0,.60,-1.62),.13,6),sph((0,.42,-1.6),.20,5,(1.1,1.1,.8)),box((0,.52,-1.38),(.30,.46,.08),5,-.2)]
glass=glass if ((glass.v-np.array([0,.42,0]))*[1,1,0]*glass.n).sum()>0 else Part('verriere',glass.v,-glass.n,glass.f[:,::-1],4)
for q_ in ext:
    cx=q_.v[:,0].mean(); cy=q_.v[:,1].mean(); fr=np.arange(len(q_.v)); s_=np.einsum('ij,ij->i',(q_.v-np.array([cx,cy,0]))*[1,1,0],q_.n)
    if s_.mean()<0: q_.f=q_.f[:,::-1]; q_.n=-q_.n
mainL=main.mirror('coqueG')
hull=merge('coque',[main,mainL]+[p for p in ext if p.mat==0]+bands); OPA=[hull,el1,el2,el1.mirror('elevon1_G'),el2.mirror('elevon2_G')]; tuy=merge('tuyeres',[p for p in ext if p.mat==1],1); OPA.append(tuy); INN=[merge('foyer',[p for p in inn if p.mat==2],2),merge('bouches',[p for p in inn if p.mat==3],3),merge('pilote',pil,5)]
print('faces',sum(len(p.f) for p in OPA+INN+[glass]))
unwrap(OPA,W,4); k,P,N,pid=texels(OPA,W); occ=OPA+INN; ov=np.concatenate([p.v for p in occ]); o=0; of=[]
for p in occ: of.append(p.f+o); o+=len(p.v)
A=np.clip(ao(ov,np.concatenate(of),P,N,rays=48)*1.05,0,1); print('occlusion',A.mean())
names=[p.name for p in OPA]; x,y,z=P.T; ax=np.abs(x); nx,ny,nz=N.T; noz=pid==names.index('tuyeres'); body=~noz
c1,c2,c3=rgb('#3f4a40'),rgb('#59614e'),rgb('#8a9498')
f=fbm3(P*np.array([.42,.42,.36]),105,3,.5)+.16*vn3(P*1.3,109); C=np.tile(c1,(len(k),1)); C=lay(C,c2,ss(-.02,.05,f)); mott=ss(.18,.42,fbm3(P*1.15,111,3,.55)); C=lay(C,c1*.86,mott*.6); un=ss(.10,-.30,ny); C=lay(C,c3,un*.96); C=lay(C,c3*.90,un*ss(.05,.35,fbm3(P*.8,113,3)))
LN=np.zeros(len(k),F)
def ring(d,m,w=.012):
    global LN
    LN=np.maximum(LN,line(d,w)*m)
zl=PI(X,ZL)(np.clip(ax,0,8.38)); zt=PI(X,ZT)(np.clip(ax,0,8.38)); ch=zt-zl; c=(z-zl)/ch
for q in (.07,.26,.50): ring((c-q)*ch,body*(ax>1.7))
for q in (1.72,2.5,3.35,4.4,5.45,6.4,7.45): ring(ax-q,body*(c<.76))
for q in (-2.2,-.9,.4,1.6): ring(z-q,body*(ax<1.72))
for q in (.45,): ring(ax-q,body*(np.abs(ny)>.6)*(z>-2.6))
rng=np.random.default_rng(5)
for i in range(34):
    s=rng.choice([-1,1]); cx=s*rng.uniform(.3,7); q=rng.uniform(.12,.65); cz=float(PI(X,ZL)(abs(cx)))+q*float(PI(X,ZT)(abs(cx))-PI(X,ZL)(abs(cx))); wu,wv=rng.uniform(.18,.5),rng.uniform(.18,.5); m=body*(ny*rng.choice([-1,1])>.2); du=np.abs(x-cx)-wu/2; dv=np.abs(z-cz)-wv/2; d=np.maximum(du,dv); LN=np.maximum(LN,line(d,.012)*m); C=np.where(((d<0)&(m>0))[:,None],C*(1+rng.uniform(-.09,.09)),C)
st=fbm3(P*np.array([6,6,.40]),131,3,.55); C*=(1-.20*ss(.05,.5,st))[:,None]; mot=fbm3(P*2.1,133,4,.6); C*=(1+.09*mot)[:,None]
so=body*ss(1.4,2.6,z)*np.exp(-((ax-1.02)/.55)**2)*ss(-.1,.3,ny); C=lay(C,rgb('#1d1c1b'),so*.85); C*=(1-.5*LN)[:,None]
le=body*ss(.018,.002,c)*(ax>1.6); chip=ss(-.05,.3,fbm3(P*17,137,3,.6)); C=lay(C,rgb('#9aa09f'),le*chip*.7); C*=(1-.5*ss(.8,.2,A))[:,None]
# marquages : barres claires et losange rouge
BW=rgb('#c9cdc6'); RD=rgb('#a8321f')
for s in (1,-1):
    u=(ax-5.9); v=z-(1.45); r=(u*.86+v*.5); bar=(np.abs(r)<.13)|(np.abs(r-.42)<.13); m=body*bar*(np.abs(-u*.5+v*.86)<.62)*(np.sign(x)==s)*(np.abs(ny)>.4); C=lay(C,BW,m*.72*(1-.35*chip))
los=np.abs(ax-4.6)/.40+np.abs(z-.98)/.52; C=lay(C,RD,body*(los<1)*(np.abs(ny)>.4)*.85*(1-.3*chip)); C=lay(C,BW,body*(np.abs(los-1.12)<.10)*(np.abs(ny)>.4)*.6)
nose=body*(ax<.9)*ss(-3.05,-3.15,z); C=lay(C,RD*.9,nose*.85*(1-.3*chip))
tz=ss(1.1,2.4,z); hc=lay(np.tile(rgb('#625b56'),(len(k),1)),rgb('#2c2826'),ss(.3,1,tz+.2*mot)); C=np.where(noz[:,None],hc*(.6+.4*A[:,None]),C)
Rg=np.clip(np.where(noz,.40,.56)+.08*mot+.1*(LN>.5),.2,.9); Hh=np.clip(.5-.42*LN,0,1)
finish('hrafn',OPA,W,C,Rg,Hh,k,A); pickle.dump((OPA,INN,glass),open('hrafn_uv.pkl','wb')); print('fini',time.time()-t0)
