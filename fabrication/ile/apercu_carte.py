import numpy as np, sys
from PIL import Image
O='sortie/'
N=2048
H=np.fromfile(O+'H.f32','f4').reshape(N,N)
ice=np.fromfile(O+'ice.f32','f4').reshape(N,N)
riv=np.fromfile(O+'riv4.f32','f4').reshape(4096,4096)
print('altitude min/max',H.min(),H.max(),'terre km2',(H>0).sum()*144/1e6)
def shade(H,cell):
    gy,gx=np.gradient(H,cell)
    n=np.dstack([-gx,np.ones_like(H),-gy]); n/=np.linalg.norm(n,axis=2,keepdims=True)
    L=np.array([-0.55,0.62,-0.56]); L/=np.linalg.norm(L)
    return np.clip((n*L).sum(2),0,1), n[...,1]
def render(H,ice,rv,cell):
    s,ny=shade(H,cell)
    slope=np.sqrt(1/np.clip(ny,.05,1)**2-1)
    c=np.zeros(H.shape+(3,),'f4')
    grass=np.array([.30,.33,.19]); rock=np.array([.22,.21,.21]); sand=np.array([.17,.18,.20]); snow=np.array([.86,.9,.95]); sea=np.array([.07,.16,.21])
    r=np.clip((slope-.62)/.35,0,1)[...,None]
    c[:]=grass; c=c*(1-r)+rock*r
    fl=np.fromfile(O+'floor.f32','f4').reshape(N,N)
    if H.shape!=(N,N):
        return None
    c=c*(1-fl[...,None])+sand*fl[...,None]
    c=c*(1-ice[...,None])+snow*ice[...,None]
    c*=(.25+1.05*s[...,None])
    w=np.clip((rv-.5)*6+.5,0,1)[...,None]*(H>0)[...,None]
    c=c*(1-w)+np.array([.62,.68,.72])*w
    d=(H<=0)[...,None]
    dep=np.clip(-H/70,0,1)[...,None]
    c=np.where(d,sea*(1.7-dep),c)
    return (np.clip(c,0,1)**(1/1.6)*255).astype('u1')
rv2=np.asarray(Image.fromarray(riv).resize((N,N),Image.BILINEAR))
im=render(H,ice,rv2,12.)
Image.fromarray(im).resize((1400,1400),Image.LANCZOS).save(O+'map.png')
def crop(name,x0,z0,x1,z1):
    a=lambda v:int((v*1000+12288)/12)
    Image.fromarray(im[a(z0):a(z1),a(x0):a(x1)]).resize((1000,int(1000*(z1-z0)/(x1-x0))),Image.LANCZOS).save(O+name)
crop('c_valley.png',-2,-1,6,8.8)
crop('c_canyon.png',-3,-6.5,3,3)
