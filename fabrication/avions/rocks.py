# aiguilles et arche de basalte : prismes par cellules de Voronoi, puis occlusion par sommet
from paint import *
import pickle
def cells(x,z,s,seed):
    X,Z=x/s,z/s; xi,zi=np.floor(X),np.floor(Z); b=np.full(x.shape,9.,F); cx=np.zeros_like(x);cz=np.zeros_like(x);r=np.zeros_like(x)
    for j in (-1,0,1):
        for i in (-1,0,1):
            a,c=xi+i,zi+j; h1=hsh(a,c,a*0,seed).astype(F);h2=hsh(a,c,a*0+1,seed).astype(F); px,pz=a+.5+(h1-.5)*.8,c+.5+(h2-.5)*.8; d=(px-X)**2+(pz-Z)**2; m=d<b; b=np.where(m,d,b);cx=np.where(m,px*s,cx);cz=np.where(m,pz*s,cz);r=np.where(m,hsh(a,c,a*0+2,seed).astype(F),r)
    return cx,cz,r
def n3(x,y,z,s,seed,o=4,g=.5): return fbm3(np.stack([x.ravel(),y.ravel(),z.ravel()],1)/s,seed,o,g).reshape(x.shape)
def mk(shape,seed,cell):
    def f(P):
        x,y,z=P; wx=n3(x,y,z,22,seed+50,2); cx,cz,r=cells(x+1.1*wx,z+1.1*n3(x,y,z,22,seed+60,2),cell,seed)
        mixk=.80; X=x*(1-mixk)+cx*mixk; Z=z*(1-mixk)+cz*mixk
        d=shape(X,y+(r-.5)*7.0,Z)+(r-.5)*2.6
        d=d+2.2*n3(x,y*.6,z,13,seed+1,4,.55)+.7*np.abs(((y+1.5*n3(x,y,z,30,seed+3,2))/7.3)%1-.5)
        return d.astype(F)
    return f
def cone(h,r0,r1,cx=0,cz=0,p=1.6,el=1.):
    def s(x,y,z):
        t=np.clip(y/h,0,1); r=r0+(r1-r0)*t**p+ (r0*.35)*np.exp(-np.maximum(y,0)/9); q=np.sqrt(((x-cx)*el)**2+((z-cz)/el)**2)-r; return np.maximum(q,(y-h)*.9)
    return s
def U(*s): return lambda x,y,z: np.minimum.reduce([f(x,y,z) for f in s])
def arche(x,y,z):
    prof=58-.0042*(x+8)**2-6*np.sin(x/19.)-np.maximum(x-52,0)*1.5-np.maximum(-x-66,0)*1.2; th=13+9*np.exp(-np.maximum(y,0)/12)+3*np.sin(x/23+1); b=np.maximum(np.abs(z)-th,(y-prof)*.85); b=np.maximum(b,np.abs(x+6)-74)
    ox=(x-4)/25.; oy=(y+2)/43.; o=((np.abs(ox)**2.3+np.maximum(oy,0)**2.3)**(1/2.3)-1)*25; return np.maximum(b,-o)
SH={'aiguille':(mk(cone(66,15,3.6,p=.9,el=1.18),11,3.4),(30,75,30),.85,6500),'tour':(mk(U(cone(47,25,13,-5,0,1.1),cone(36,15,7,23,5,1.0),cone(20,10,5,-30,-7,1.)),23,4.0),(52,56,38),.95,7000),'recif':(mk(U(cone(17,13,6,0,0),cone(11,8,4,17,6),cone(24,7,2.4,-14,3,.9)),37,3.0),(34,30,26),.75,3200),'arche':(mk(arche,41,4.2),(92,70,34),1.05,11000)}
out=[]
for n,(f,b,h,t) in SH.items():
    v,fc=grid_mc(f,(-b[0],-9,-b[2]),b,h,48); m=trimesh.Trimesh(v,fc,process=False); cc=m.split(only_watertight=False); cc=[c for c in cc if len(c.faces)>300]; m=trimesh.util.concatenate(cc); v,fc=decimate(np.asarray(m.vertices,F),np.asarray(m.faces),t*2); import fast_simplification as fs; v,fc=fs.simplify(v,fc.astype(np.int32),target_reduction=.45,agg=7); v=v.astype(F); fc=fc.astype(np.int64); cn=corner_normals(v,fc,None,34); a,fi=index(v[fc],cn); p=Part(n,a[:,:3],a[:,3:6],fi)
    base=trimesh.creation.box(extents=(400,2,400)); base.apply_translation((0,-2.2,0)); vv=np.concatenate([p.v,base.vertices]); ff=np.concatenate([p.f,np.asarray(base.faces)+len(p.v)]); p.ao=np.clip(ao(vv,ff,p.v+p.n*.25,p.n,rays=96,eps=.05)*1.08,0,1); out.append(p); print(n,len(p.v),len(p.f),p.ao.mean().round(2),p.v.min(0).round(),p.v.max(0).round())
pickle.dump(out,open('rocks.pkl','wb'))
