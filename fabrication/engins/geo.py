# Petites pieces mecaniques : boites et profils chanfreines, tours, tubes, chenilles. Les grandes faces gardent leur normale ;
# seul le chanfrein tourne de l'une a l'autre, comme sur une vraie tole pliee.
import os,sys; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','avions'))
from mlib import *
def oriente(v,n,f):
    v=np.asarray(v,float); n=nrm(np.asarray(n,float)); f=np.asarray(f,np.int64); g=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); a=np.linalg.norm(g,axis=1); f=f[a>1e-10]; g=g[a>1e-10]; m=np.einsum('ij,ij->i',g,n[f].mean(1))<0; f[m]=f[m][:,::-1]; return v,n,f
def piece(v,n,f,mat=0,nom=''): v,n,f=oriente(v,n,f); return Part(nom,v,n,f,mat)
def rotm(rx=0,ry=0,rz=0):
    a,b,c=np.radians([rx,ry,rz]); X=np.array([[1,0,0],[0,np.cos(a),-np.sin(a)],[0,np.sin(a),np.cos(a)]]); Y=np.array([[np.cos(b),0,np.sin(b)],[0,1,0],[-np.sin(b),0,np.cos(b)]]); Z=np.array([[np.cos(c),-np.sin(c),0],[np.sin(c),np.cos(c),0],[0,0,1]]); return Y@X@Z
def bouge(p,t=(0,0,0),rot=(0,0,0),ech=1.,autour=(0,0,0)):
    R=rotm(*rot); o=np.array(autour,float); q=Part(p.name,((p.v-o)*ech)@R.T+o+np.array(t,float),p.n@R.T,p.f.copy(),p.mat); 
    if hasattr(p,'uv'): q.uv=p.uv.copy()
    return q
def miroir(p):
    q=Part(p.name,p.v*[-1,1,1],p.n*[-1,1,1],p.f[:,::-1].copy(),p.mat)
    if hasattr(p,'uv'): q.uv=p.uv.copy()
    return q
def deux(L): return L+[miroir(p) for p in L]
def boite(c,s,b=.03,rot=(0,0,0),mat=0,sans=()):
    """sans : faces a ne pas faire, par exemple ('y-',) quand personne ne les verra"""
    h=np.array(s,float)/2; b=min(b,.45*min(s)); V=[];N=[];F_=[];I={}
    for a in range(3):
        u,w=(a+1)%3,(a+2)%3
        for g in (-1,1):
            for su in (-1,1):
                for sw in (-1,1): p=[0,0,0]; p[a]=g*h[a]; p[u]=su*(h[u]-b); p[w]=sw*(h[w]-b); I[(a,g,su,sw)]=len(V); V.append(p); n=[0,0,0]; n[a]=g; N.append(n)
    nom=lambda a,g:'xyz'[a]+('+' if g>0 else '-')
    def q(a,b_,c_,d): F_.append([a,b_,c_]); F_.append([a,c_,d])
    for a in range(3):
        u,w=(a+1)%3,(a+2)%3
        for g in (-1,1):
            if nom(a,g) not in sans: q(I[(a,g,-1,-1)],I[(a,g,1,-1)],I[(a,g,1,1)],I[(a,g,-1,1)])
        for g in (-1,1):       # arete entre la face a (signe g) et la face u (signe e)
            for e in (-1,1):
                if nom(a,g) in sans or nom(u,e) in sans: continue
                q(I[(a,g,e,-1)],I[(a,g,e,1)],I[(u,e,1,g)],I[(u,e,-1,g)])
    for x in (-1,1):
        for y in (-1,1):
            for z in (-1,1):
                if {nom(0,x),nom(1,y),nom(2,z)}&set(sans): continue
                F_.append([I[(0,x,y,z)],I[(1,y,z,x)],I[(2,z,x,y)]])
    R=rotm(*rot); return piece(np.array(V)@R.T+np.array(c,float),np.array(N,float)@R.T,F_,mat)
def oreilles(P):
    """triangule un polygone simple (sens direct)"""
    n=len(P); L=list(range(n)); T=[]; cr=lambda a,b,c:(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]); g=0
    while len(L)>3 and g<4000:
        ok=False
        for k in range(len(L)):
            i,j,l=L[k-1],L[k],L[(k+1)%len(L)]; a,b,c=P[i],P[j],P[l]
            if cr(a,b,c)<=1e-12: continue
            if any(cr(a,b,P[m])>=-1e-12 and cr(b,c,P[m])>=-1e-12 and cr(c,a,P[m])>=-1e-12 for m in L if m not in (i,j,l)): continue
            T.append([i,j,l]); L.pop(k); ok=True; break
        g+=1
        if not ok: L.pop(0)
    if len(L)==3: T.append(L[:])
    return T
AX={'x':np.array([1,0,0.]),'y':np.array([0,1,0.]),'z':np.array([0,0,1.])}
def prisme(poly,c0,c1,b=.03,axes='zyx',mat=0,haut=None,bp=None,capots=(1,1)):
    """profil (deux premiers axes) etire le long du troisieme ; haut : profil a l'autre bout, pour des flancs inclines"""
    A0=np.array(poly,float); A1=A0 if haut is None else np.array(haut,float); s=sum(A0[i][0]*A0[(i+1)%len(A0)][1]-A0[(i+1)%len(A0)][0]*A0[i][1] for i in range(len(A0)))
    if s<0: A0=A0[::-1]; A1=A1[::-1]
    n=len(A0); bp=b if bp is None else bp; V=[];N=[];F_=[]; ad=lambda p,m:(V.append(p),N.append(m),len(V)-1)[2]; q=lambda a,b_,c,d:F_.extend([[a,b_,c],[a,c,d]]); cc=(c0+b,c1-b)
    P=[A0+(A1-A0)*((c-c0)/(c1-c0)) for c in cc]; S=[]
    for i in range(n):
        j=(i+1)%n; e=A0[j]-A0[i]; l=np.linalg.norm(e); d=e/l; no=np.array([d[1],-d[0]]); g=(A1[i]-A0[i]+A1[j]-A0[j])/2/(c1-c0); m=np.array([no[0],no[1],-(no@g)]); m/=np.linalg.norm(m); r=[]
        for k in (0,1): e_=P[k][j]-P[k][i]; l_=np.linalg.norm(e_); d_=e_/l_; t=min(bp,.32*l_); r+= [ad([*(P[k][i]+d_*t),cc[k]],m),ad([*(P[k][j]-d_*t),cc[k]],m)]
        S.append(r); q(r[0],r[1],r[3],r[2])
    def rentre(Q,b):
        o=[]
        for i in range(n):
            d0=Q[i]-Q[i-1]; d1=Q[(i+1)%n]-Q[i]; d0=d0/np.linalg.norm(d0); d1=d1/np.linalg.norm(d1); n0=np.array([d0[1],-d0[0]]); n1=np.array([d1[1],-d1[0]]); o.append(Q[i]-(n0+n1)/max(1+n0@n1,.35)*b)
        return np.array(o)
    for k,(Q,c,sg) in enumerate(((A0,c0,-1),(A1,c1,1))):
        for i in range(n): a,b_=S[i-1],S[i]; 
        if not capots[k]: continue
        J=[ad([*p,c],[0,0,sg]) for p in rentre(Q,b)]
        for i in range(n): r=S[i]; q(r[2*k],r[2*k+1],J[(i+1)%n],J[i]); F_.append([S[i-1][2*k+1],r[2*k],J[i]])
        for t in oreilles(rentre(Q,b)): F_.append([J[t[0]],J[t[1]],J[t[2]]])
    for i in range(n): q(S[i-1][1],S[i][0],S[i][2],S[i-1][3])
    M=np.stack([AX[a] for a in axes],0); return piece(np.array(V)@M,np.array(N)@M,F_,mat)
def tour(prof,n=20,c=(0,0,0),axe=(0,0,1),mat=0,crease=36,ferme=(0,0)):
    """profil (t, r) tourne autour d'un axe ; ferme : disque plein au debut, a la fin"""
    a=nrm(np.array(axe,float)); u=nrm(np.cross(a,[0,1,0] if abs(a[1])<.9 else [1,0,0])); w=np.cross(a,u); th=np.linspace(0,2*np.pi,n,endpoint=False); D=np.cos(th)[:,None]*u+np.sin(th)[:,None]*w; pr=np.array(prof,float); m=len(pr)
    sg=[]; 
    for i in range(m-1): dt,dr=pr[i+1]-pr[i]; l=np.hypot(dt,dr); sg.append(np.array([-dr,dt])/max(l,1e-9))   # normale (axe, rayon)
    V=[];N=[];F_=[]; ring={}
    def rg(i,s): # anneau du point i vu par le segment s
        o=s-1 if i==s else s+1; k=sg[s]
        if 0<=o<m-1 and sg[o]@k>np.cos(np.radians(crease)): k=k+sg[o]
        key=(i,tuple(np.round(k/np.linalg.norm(k),4))); 
        if key not in ring: k=k/np.linalg.norm(k); ring[key]=len(V); V.extend(np.array(c)+a*pr[i,0]+D*pr[i,1]); N.extend(a*k[0]+D*k[1])
        return ring[key]
    for s in range(m-1):
        p,q=rg(s,s),rg(s+1,s)
        for j in range(n): k=(j+1)%n; F_+=[[p+j,p+k,q+k],[p+j,q+k,q+j]]
    for e,i,s in ((0,0,-1),(1,m-1,1)):
        if ferme[e]:
            o=len(V); V.extend(np.array(c)+a*pr[i,0]+D*pr[i,1]); N.extend(np.tile(a*s,(n,1)))
            for j in range(1,n-1): F_.append([o,o+j,o+j+1])
    return piece(V,N,F_,mat)
def cyl(p0,p1,r,n=14,mat=0,b=.012,r1=None):
    p0,p1=np.array(p0,float),np.array(p1,float); L=np.linalg.norm(p1-p0); r1=r if r1 is None else r1; b=min(b,.4*r,.4*L); return tour([(0,r-b),(b,r),(L-b,r1),(L,r1-b)],n,p0,(p1-p0)/L,mat,30,(1,1))
def fil(P,r,n=6,mat=0,boucle=False):
    P=np.array(P,float); T=np.gradient(P,axis=0) if not boucle else (np.roll(P,-1,0)-np.roll(P,1,0)); T=nrm(T); V=[];N=[];F_=[]; u=nrm(np.cross(T[0],[0.31,.9,.17])); th=np.linspace(0,2*np.pi,n,endpoint=False)
    for p,t in zip(P,T): u=nrm(u-t*(u@t)); w=np.cross(t,u); d=np.cos(th)[:,None]*u+np.sin(th)[:,None]*w; V.extend(p+d*r); N.extend(d)
    k=len(P)
    for i in range(k if boucle else k-1):
        a,b=i*n,((i+1)%k)*n
        for j in range(n): l=(j+1)%n; F_+=[[a+j,a+l,b+l],[a+j,b+l,b+j]]
    return piece(V,N,F_,mat)
def rond(L,mat=None): return merge('',L,mat)
