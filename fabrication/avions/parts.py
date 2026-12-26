from mlib import *
def pod(name,c,L0,L1,r,ax=16,mat=0):
    t=np.linspace(0,1,15); prof=np.where(t<.5,r*np.sin(np.pi*np.minimum(t*1.5,.5))**.8,r*np.clip(1-np.maximum((t-.5)/.5,0)**2.2,0,1)**.8); th=np.linspace(0,2*np.pi,ax,endpoint=False)
    G=np.stack([np.stack([c[0]+prof*np.cos(q),c[1]+prof*np.sin(q),c[2]+L0+(L1-L0)*t],-1) for q in th],0); return from_grid(name,G,mat,flip=True,closeu=True)
def disc(cx,cy,z,r,mat,n=36,sg=-1):
    th=np.linspace(0,2*np.pi,n,endpoint=False); L_=np.stack([cx+r*np.cos(th),cy+r*np.sin(th),np.full(n,z)],-1); p=fan('',L_,mat); 
    if fnormals(p.v,p.f)[0,2]*sg<0: p.f=p.f[:,::-1]; p.n=-p.n
    return p
def box(c,s,mat=5,rot=0):
    m=trimesh.creation.box(extents=s); v=m.vertices.copy(); ca,sa=np.cos(rot),np.sin(rot); y=v[:,1]*ca-v[:,2]*sa; z=v[:,1]*sa+v[:,2]*ca; v[:,1]=y;v[:,2]=z; v=v+np.array(c); f=m.faces; fnm=fnormals(v,f); return Part('',v[f].reshape(-1,3),np.repeat(fnm,3,0),np.arange(len(f)*3).reshape(-1,3),mat)
def sph(c,r,mat,sc=(1,1,1)):
    m=trimesh.creation.icosphere(3,1.); v=m.vertices*np.array(sc)*r+np.array(c); return Part('',v,nrm(m.vertices/np.array(sc)),m.faces.copy(),mat)
