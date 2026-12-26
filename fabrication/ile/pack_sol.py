# Matières du sol calculées par sol.c -> ../../assets : t{1,2,3,4,7}a.webp (couleur), t..n.webp (pente x | pente y | ciel visible),
# et leurs hauteurs dans theight.webp. À lancer après pack.py, qui écrit les autres matières.
import numpy as np, os
from PIL import Image
O='sortie/'; A='../../assets/'
L={1:('pierres',80,60),2:('mousse',78,50),3:('herbe',74,42),4:('gravier',80,56),7:('dalles',80,60)}  # numéro dans le jeu : nom, qualité couleur, qualité relief
atl=Image.open(A+'theight.webp').convert('L')
for i,(n,qa,qn) in L.items():
    Image.open(O+n+'_a.ppm').save(A+f't{i}a.webp',quality=qa,method=6); m=np.asarray(Image.open(O+n+'_n.ppm')); ao=np.asarray(Image.open(O+n+'_o.pgm'))
    s=np.concatenate([m[...,0],m[...,1],ao],1); Image.fromarray(s).convert('RGB').save(A+f't{i}n.webp',quality=qn,method=6)
    h=m[...,2].astype('f4'); a,b=np.percentile(h,(1.5,98.5)); h=np.clip((h-a)/(b-a),0,1); atl.paste(Image.fromarray((h*255+.5).astype('u1')).resize((512,512),Image.BOX),((i%4)*512,(i//4)*512))
    print(n,os.path.getsize(A+f't{i}a.webp')//1024,os.path.getsize(A+f't{i}n.webp')//1024,'Ko')
atl.convert('RGB').save(A+'theight.webp',quality=88,method=6)
print('hauteurs',os.path.getsize(A+'theight.webp')//1024,'Ko')
