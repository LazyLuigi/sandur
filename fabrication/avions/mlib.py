import numpy as np, ctypes, os
from scipy.interpolate import PchipInterpolator
from skimage import measure
import fast_simplification, xatlas, trimesh
from trimesh.ray import ray_pyembree
L=ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)),'librast.so'))
F=np.float32
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
def ss(a,b,x): x=np.clip((x-a)/(b-a),0,1); return x*x*(3-2*x)
class Table:
    """table de sections : premiere colonne = station z"""
    def __init__(s,rows):
        r=np.array(rows,float); s.z=r[:,0]; s.f=[PchipInterpolator(s.z,r[:,i],extrapolate=False) for i in range(1,r.shape[1])]
        s.lo,s.hi=s.z[0],s.z[-1]
    def __call__(s,z):
        z=np.clip(z,s.lo,s.hi); return [f(z).astype(F) for f in s.f]
def loft(P,tab,mir=False,xc=None):
    """section superelliptique : colonnes a, ht, hb, yc, nt, nb (et xc)"""
    x,y,z=P; v=tab(z); a,ht,hb,yc,nt,nb=v[:6]; cx=v[6] if len(v)>6 else 0
    X=np.abs((np.abs(x) if mir else x)-cx)/a; dy=y-yc; up=dy>0
    h=np.where(up,ht,hb); n=np.where(up,nt,nb); Y=np.abs(dy)/h
    g=(X**n+Y**n+1e-9)**(1/n)-1; r=np.minimum(a,h)
    d=g*r; e=np.maximum(tab.lo-z,z-tab.hi); return np.maximum(d,e).astype(F)
def grid_mc(fn,lo,hi,h,chunk=96):
    lo=np.array(lo,F);hi=np.array(hi,F); n=np.ceil((hi-lo)/h).astype(int)+1
    ax=[lo[i]+h*np.arange(n[i],dtype=F) for i in range(3)]; V=np.empty(n,F)
    for s in range(0,n[2],chunk):
        z=ax[2][s:s+chunk]; X,Y,Z=np.meshgrid(ax[0],ax[1],z,indexing='ij'); V[:,:,s:s+chunk]=fn((X,Y,Z))
    v,f,_,_=measure.marching_cubes(V,0,spacing=(h,h,h)); v=(v+lo).astype(F)
    return v,f.astype(np.int64)
def grad(fn,p,e=.006):
    g=np.empty_like(p)
    for i in range(3):
        a=p.copy();b=p.copy();a[:,i]+=e;b[:,i]-=e
        g[:,i]=fn((a[:,0],a[:,1],a[:,2]))-fn((b[:,0],b[:,1],b[:,2]))
    return g/(2*e)
def project(fn,v,it=3):
    for _ in range(it):
        d=fn((v[:,0],v[:,1],v[:,2])); g=grad(fn,v); g2=(g*g).sum(1)+1e-6; v=v-(np.clip(d/g2,-.03,.03))[:,None]*g
    return v.astype(F)
def nrm(a): return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-9)
def decimate(v,f,target):
    r=1-target/len(f)
    if r<=0: return v,f
    a,b=fast_simplification.simplify(v.astype(F),f.astype(np.int32),target_reduction=float(r),agg=4)
    return a.astype(F),b.astype(np.int64)
def fnormals(v,f): return nrm(np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]))
def corner_normals(v,f,vn=None,crease=38):
    """normales par coin : normale lisse si proche de la face, sinon moyenne des faces voisines du meme groupe"""
    fn=fnormals(v,f); c=np.cos(np.radians(crease)); area=np.linalg.norm(np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]),axis=1)
    inc=[[] for _ in range(len(v))]
    for i,t in enumerate(f):
        for k in t: inc[k].append(i)
    out=np.empty((len(f),3,3),F)
    for i,t in enumerate(f):
        for j,k in enumerate(t):
            if vn is not None and vn[k]@fn[i]>c: out[i,j]=vn[k]; continue
            q=np.array(inc[k]); m=fn[q]@fn[i]>c; s=(fn[q[m]]*area[q[m],None]).sum(0); out[i,j]=s/max(np.linalg.norm(s),1e-9)
    return out
def index(pos,nor,extra=None):
    """fusionne les coins identiques ; pos (n,3,3), nor (n,3,3)"""
    a=np.concatenate([pos.reshape(-1,3),nor.reshape(-1,3)]+([extra.reshape(-1,extra.shape[-1])] if extra is not None else []),1)
    k=np.round(a*[2e4]*1).astype(np.int64) if False else np.round(a*4096).astype(np.int64)
    _,ix,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1,3)
    good=(inv[:,0]!=inv[:,1])&(inv[:,1]!=inv[:,2])&(inv[:,0]!=inv[:,2])
    return a[ix],inv[good]
class Part:
    def __init__(s,name,v,n,f,mat=0,pivot=None,axis=None): s.name,s.v,s.n,s.f,s.mat,s.pivot,s.axis=name,np.asarray(v,F),np.asarray(n,F),np.asarray(f,np.int64),mat,pivot,axis
    def mirror(s,name):
        v=s.v*[-1,1,1]; n=s.n*[-1,1,1]; p=None if s.pivot is None else np.array(s.pivot)*[-1,1,1]; a=None if s.axis is None else np.array(s.axis)*[-1,1,1]
        return Part(name,v,n,s.f[:,::-1],s.mat,p,a)
def merge(name,parts,mat=None,**k):
    o=0;V=[];N=[];Fc=[]
    for p in parts: V.append(p.v);N.append(p.n);Fc.append(p.f+o);o+=len(p.v)
    return Part(name,np.concatenate(V),np.concatenate(N),np.concatenate(Fc),parts[0].mat if mat is None else mat,**k)
def from_grid(name,G,mat=0,flip=False,closeu=False,crease=None):
    """G (nu,nv,3) -> maillage lisse avec normales par differences"""
    nu,nv=G.shape[:2]; du=np.gradient(G,axis=0) if not closeu else (np.roll(G,-1,0)-np.roll(G,1,0))/2; dv=np.gradient(G,axis=1)
    n=nrm(np.cross(du,dv)); 
    if flip: n=-n
    i=np.arange(nu*nv).reshape(nu,nv); a=i if not closeu else np.concatenate([i,i[:1]],0)
    q=np.stack([a[:-1,:-1],a[1:,:-1],a[1:,1:],a[:-1,1:]],-1).reshape(-1,4)
    f=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]); 
    if flip: f=f[:,::-1]
    v=G.reshape(-1,3); p=Part(name,v,n.reshape(-1,3),f,mat)
    ar=np.linalg.norm(np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]),axis=1); p.f=f[ar>1e-9]; return p
def fan(name,loop,mat=0,flip=False):
    """polygone plan ferme par un eventail"""
    loop=np.asarray(loop,F); c=loop.mean(0); n=np.zeros(3); 
    for i in range(len(loop)): n+=np.cross(loop[i]-c,loop[(i+1)%len(loop)]-c)
    n=n/max(np.linalg.norm(n),1e-9); 
    v=np.concatenate([loop,c[None]]); k=len(loop); f=np.array([[k,i,(i+1)%k] for i in range(k)])
    if flip: n=-n; f=f[:,::-1]
    return Part(name,v,np.tile(n,(k+1,1)),f,mat)
class Wing:
    """voilure parametrique ; stations s (0..1) : (x, zLE, zTE, y, epaisseur relative)"""
    def __init__(s,rows,te=.010,frame=None): 
        r=np.array(rows,float); s.t=r[:,0]; s.r=r; s.te=te; s.frame=frame
    def at(s,u):
        u=np.asarray(u,float); return [np.interp(u,s.t,s.r[:,i]) for i in range(1,6)]
    def half(s,c,th,ch):
        c=np.clip(c,0,1); t=5*(.2969*np.sqrt(c)*.80-.1260*c*.62-.3516*c*c+.2843*c**3-.0885*c**4); t=np.maximum(t,0); return th*ch*t*1.06+s.te*.5*c**3
    def P(s,u,c,side):
        x,l,t,y,th=s.at(u); ch=t-l; z=l+c*ch; h=s.half(c,th,ch); q=np.stack([x+0*z,y+side*h,z],-1)
        return q if s.frame is None else s.frame(q)
    def N(s,u,c,side):
        e=1e-3; c=np.clip(c,2e-3,1-1e-3) if np.ndim(c) else c; a=s.P(np.clip(u+e,0,1),c,side)-s.P(np.clip(u-e,0,1),c,side); b=s.P(u,np.clip(c+e,0,1),side)-s.P(u,np.clip(c-e,0,1),side); n=nrm(np.cross(b,a))*side; w=(s.P(u,np.clip(c,.02,.95),1)-s.P(u,np.clip(c,.02,.95),-1))*side; g=np.sign((n*w).sum(-1,keepdims=True)); return n*np.where(g==0,1,g)
    def patch(s,name,u0,u1,c0,c1,nu,nc,mat=0,gap=0,capu=(True,True)):
        """solide ferme entre deux envergures et deux fractions de corde (c0,c1 : constantes ou fonctions)"""
        U=np.linspace(u0,u1,nu+1); f0=c0 if callable(c0) else (lambda u:c0+0*u); f1=c1 if callable(c1) else (lambda u:c1+0*u)
        T=np.linspace(0,1,nc+1); le=not callable(c0) and c0==0
        if le: T=T**1.9 if nc>6 else T**1.5
        uu,tt=np.meshgrid(U,T,indexing='ij'); cc=f0(uu)+(f1(uu)-f0(uu))*tt; parts=[]
        for side in (1,-1):
            G=s.P(uu,cc,side); N=s.N(uu,cc,side); p=from_grid('',G,mat); p.n=N.reshape(-1,3).astype(F)
            fnm=fnormals(p.v,p.f); 
            if (np.einsum('ij,ij->i',fnm,p.n[p.f[:,0]])<0).mean()>.5: p.f=p.f[:,::-1]
            parts.append(p)
        ed=[]
        if True: # bord de fuite ou charniere
            for cu,on in ((1,True),(0,not le)):
                if not on: continue
                a=s.P(U,f1(U) if cu else f0(U),1); b=s.P(U,f1(U) if cu else f0(U),-1); G=np.stack([a,b],1); p=from_grid('',G,mat); d=(s.P(U,np.clip((f1(U) if cu else f0(U))+(.01 if cu else -.01),0,1.01),1)-a).mean(0)
                n=fnormals(p.v,p.f).mean(0)
                want=np.array([0,0,1.]) if cu else np.array([0,0,-1.])
                if s.frame is not None: want=s.frame(want[None])[0]-s.frame(np.zeros((1,3)))[0]
                if n@want<0: p.f=p.f[:,::-1]
                p.n=np.tile(nrm(fnormals(p.v,p.f).mean(0)),(len(p.v),1)); ed.append(p)
        for q,u in enumerate((u0,u1)):
            if not capu[q]: continue
            c=f0(u)+(f1(u)-f0(u))*T; a=s.P(np.full_like(c,u),c,1); b=s.P(np.full_like(c,u),c,-1); G=np.stack([a,b],1); p=from_grid('',G,mat); n=fnormals(p.v,p.f).mean(0); w=s.P(np.array(1.),np.array(.5),1)-s.P(np.array(0.),np.array(.5),1); w=w if q else -w
            if n@w<0: p.f=p.f[:,::-1]
            p.n=np.tile(nrm(fnormals(p.v,p.f).mean(0)),(len(p.v),1)); ed.append(p)
        m=merge(name,parts+ed,mat); return m
def unwrap(parts,res=2048,pad=4):
    at=xatlas.Atlas()
    for p in parts: at.add_mesh(p.v,p.f.astype(np.uint32),p.n)
    co=xatlas.ChartOptions(); co.max_iterations=3; co.normal_deviation_weight=2.0; co.max_cost=3.0; po=xatlas.PackOptions(); po.resolution=res; po.padding=pad; po.bilinear=True; po.bruteForce=False
    at.generate(co,po); print('atlas',at.width,at.height,'charts',at.chart_count,'util',at.utilization)
    for i,p in enumerate(parts):
        m,f,uv=at[i]; p.v=p.v[m];p.n=p.n[m];p.f=f.astype(np.int64);p.uv=uv.astype(F)
    # atlas carre
    s=max(at.width,at.height); 
    for p in parts: p.uv*=np.array([at.width/s,at.height/s],F)
def texels(parts,W):
    uv=np.concatenate([p.uv for p in parts]); o=0; T=[]; pid=[]
    for i,p in enumerate(parts): T.append(p.f+o); o+=len(p.v); pid+= [i]*len(p.f)
    T=np.concatenate(T).astype(np.int32); v=np.concatenate([p.v for p in parts]); n=np.concatenate([p.n for p in parts]); fid=np.empty(W*W,np.int32); bc=np.zeros((W*W,3),F)
    uvc=np.ascontiguousarray(uv,F); Tc=np.ascontiguousarray(T)
    L.rasterize(uvc.ctypes.data_as(ctypes.c_void_p),Tc.ctypes.data_as(ctypes.c_void_p),len(T),W,fid.ctypes.data_as(ctypes.c_void_p),bc.ctypes.data_as(ctypes.c_void_p))
    k=np.nonzero(fid>=0)[0]; t=T[fid[k]]; b=bc[k][:,:,None]; P=(v[t]*b).sum(1); Nn=nrm((n[t]*b).sum(1)); return k,P.astype(F),Nn.astype(F),np.array(pid,np.int32)[fid[k]]
def dilate(img,mask,it=8):
    W=img.shape[0]; ch=img.shape[2]; a=np.ascontiguousarray(img,F); m=np.ascontiguousarray(mask,np.uint8); L.dilate(a.ctypes.data_as(ctypes.c_void_p),m.ctypes.data_as(ctypes.c_void_p),W,ch,it); return a
def ao(occ_v,occ_f,P,N,rays=48,dist=6.,eps=.012,seed=1):
    m=trimesh.Trimesh(occ_v,occ_f,process=False); R=ray_pyembree.RayMeshIntersector(m,scale_to_box=False); rng=np.random.default_rng(seed); acc=np.zeros(len(P),F)
    up=np.where(np.abs(N[:,1:2])<.9,[[0,1,0]],[[1,0,0]]); T=nrm(np.cross(up,N)); B=np.cross(N,T)
    for r in range(rays):
        u=(r+rng.random(len(P)))/rays; phi=6.2831853*((r*.618034+rng.random(len(P)))%1); c=np.sqrt(1-u); s=np.sqrt(u); d=T*(np.cos(phi)*s)[:,None]+B*(np.sin(phi)*s)[:,None]+N*c[:,None]
        h=R.intersects_any(P+N*eps,d) if dist is None else R.intersects_first(P+N*eps,d)>=0
        acc+=~h
    return acc/rays
