import numpy as np, sys
from PIL import Image
O='sortie/'
names=sys.argv[1:] or ['basalt','snow','crag','pierres','mousse','herbe','gravier','dalles']
tiles=[]
for n in names:
    a=np.asarray(Image.open(O+n+'_a.ppm')).astype('f4')/255; m=np.asarray(Image.open(O+n+'_n.ppm')).astype('f4')/255
    nx=m[...,0]*2-1; ny=m[...,1]*2-1; nz=np.sqrt(np.clip(1-nx*nx-ny*ny,0,1))
    L=np.array([-.55,-.6,.58]); L/=np.linalg.norm(L)
    d=np.clip(nx*L[0]+ny*L[1]+nz*L[2],0,1)
    lin=a**2.2; c=lin*(d[...,None]*2.6*np.array([1,.95,.88])+.42*np.array([.85,.95,1.1]))
    c=(np.clip(c*1.25,0,1)**(1/2.2)*255).astype('u1')
    tiles.append(Image.fromarray(c))
if len(names)==1:
    tiles[0].save(O+'tp_%s.png'%names[0])
else:
    W=640; o=Image.new('RGB',(W*4,W*2))
    for i,t in enumerate(tiles): o.paste(t.resize((W,W),Image.LANCZOS),((i%4)*W,(i//4)*W))
    o.resize((1920,960),Image.LANCZOS).save(O+'tex.png')
