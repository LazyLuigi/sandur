# Sorties brutes des generateurs -> fichiers charges par le jeu (../../assets)
import numpy as np, cv2, io, json, os
from PIL import Image
O='sortie/'; A='../../assets/'
os.makedirs(A,exist_ok=True)
N=2048
def f(n,k=N): return np.fromfile(O+n+'.f32','f4').reshape(k,k)
H=f('H')
q=np.clip(np.where(H<-6,np.round(H/2)*2,H),-128,1200)   # le fond marin n'a pas besoin de precision
u=np.round((q+128)/0.04).astype(np.uint16)
cv2.imwrite(A+'height.png',u,[cv2.IMWRITE_PNG_COMPRESSION,9,cv2.IMWRITE_PNG_STRATEGY,cv2.IMWRITE_PNG_STRATEGY_FILTERED])
def g(name,a,qual,fmt='WEBP'):
    im=Image.fromarray((np.clip(a,0,1)*255+.5).astype('u1'),'L')
    p=A+name+('.jpg' if fmt=='JPEG' else '.webp')
    if fmt=='JPEG': im.save(p,quality=qual,optimize=True)
    else: im.convert('RGB').save(p,quality=qual,method=6)
    return os.path.getsize(p)//1024
riv=f('riv4',4096)
print('hauteur',os.path.getsize(A+'height.png')//1024,'Ko')
print('riviere',g('river',riv,80,'JPEG'),'Ko')
sea=(H<-3)
for n in('veg','moss','scree','sand','ao'):
    a=f(n).copy()
    if n!='ao': a[sea]=cv2.GaussianBlur(a,(0,0),6)[sea] if n=='sand' else 0
    print(n,g(n,a,82,'JPEG'),'Ko')
# direction du courant en 512
fx=cv2.resize(cv2.GaussianBlur(f('fdx'),(0,0),2.5),(512,512),interpolation=cv2.INTER_AREA); fy=cv2.resize(cv2.GaussianBlur(f('fdy'),(0,0),2.5),(512,512),interpolation=cv2.INTER_AREA)
l=np.sqrt(fx*fx+fy*fy)+1e-4; fx/=np.maximum(l,.12); fy/=np.maximum(l,.12)
Image.fromarray(np.dstack([fx*.5+.5,fy*.5+.5,np.clip(l*2,0,1)]).__mul__(255).clip(0,255).astype('u1')).save(A+'flow.png')
print('courant',os.path.getsize(A+'flow.png')//1024,'Ko')
names=['basalt','rubble','moss','grass','sand','snow','crag','moor']; Q=[70,70,52,46,66,60,64,66]
atl=Image.new('L',(2048,1024))
for i,n in enumerate(names):
    a=Image.open(O+n+'_a.ppm'); m=np.asarray(Image.open(O+n+'_n.ppm'))
    atl.paste(Image.fromarray(m[...,2]).resize((512,512),Image.LANCZOS),((i%4)*512,(i//4)*512))
    if i in (1,2,3,4,7): continue   # pierres, mousse, herbe, gravier et dalles viennent de sol.c, voir pack_sol.py
    a.save(A+f't{i}a.webp',quality=86,method=6)
    s=np.concatenate([m[...,0],m[...,1]],1); Image.fromarray(s).convert('RGB').save(A+f't{i}n.webp',quality=Q[i],method=6)
    d=np.asarray(Image.open(A+f't{i}n.webp').convert('L')).astype('f4')-s
    print(n,os.path.getsize(A+f't{i}a.webp')//1024,os.path.getsize(A+f't{i}n.webp')//1024,'Ko  erreur normale',np.sqrt((d**2).mean()).round(1))
atl.convert('RGB').save(A+'theight.webp',quality=84,method=6)
Image.open(O+'noise.ppm').save(A+'noise.png')
# relief fin : ecart a 4096 mailles par rapport au relief de base, 9,6 cm par niveau de gris
Image.MAX_IMAGE_PIXELS=None
gris=lambda x:Image.fromarray(np.clip(x+.5,0,255).astype('u1'),'L').convert('RGB')
gris(f('resid4',4096)/.096064+128).save(A+'relief.webp',quality=85,method=6)
# ravines (moitie gauche) et depots (moitie droite)
demi=lambda n:cv2.resize(f(n,4096),(2048,2048),interpolation=cv2.INTER_AREA)
gris(np.concatenate([demi('drain4'),demi('depot4')],1)*255).save(A+'eaux.webp',quality=61,method=6)
# planches de fumee eclairees depuis six directions ; hors de la fumee, la lumiere du bord est prolongee pour eviter un lisere sombre
al=np.asarray(Image.open(O+'smoke3.ppm')).astype('f4')[...,0]; w=(al>=8).astype('f4'); flou=lambda x:cv2.GaussianBlur(x,(0,0),6.5); k=flou(w)[...,None]
for n,q in (('smoke1',86),('smoke2',87)):
    im=np.asarray(Image.open(O+n+'.ppm')).astype('f4'); c=np.where(k>.002,np.dstack([flou(im[...,i]*w) for i in range(3)])/np.maximum(k,1e-9),128); Image.fromarray(np.where((al>=6)[...,None],im,c).round().clip(0,255).astype('u1')).save(A+n+'.webp',quality=q,method=6)
Image.open(O+'smoke3.ppm').save(A+'smoke3.webp',quality=86,method=6)
print('total',sum(os.path.getsize(A+x) for x in os.listdir(A))/1e6,'Mo')
