import numpy as np, pickle, sys, time
from PIL import Image, ImageDraw, ImageFont
from mlib import *
FD='/usr/share/fonts'
import subprocess
def font(name,size):
    p=subprocess.run(['fc-match','-f','%{file}',name],capture_output=True,text=True).stdout; return ImageFont.truetype(p,size)
# ----- bruit 3D sur points -----
def hsh(i,j,k,s):
    h=(i.astype(np.int64)*73856093)^(j.astype(np.int64)*19349663)^(k.astype(np.int64)*83492791)^(s*2654435761); h&=0xffffffff; h=(h^(h>>16))*0x45d9f3b&0xffffffff; h=(h^(h>>16))*0x45d9f3b&0xffffffff; h^=h>>16; return (h&0xffffff)/16777216.
def vn3(p,s):
    if len(p)>1200000: return np.concatenate([vn3(p[i:i+1000000],s) for i in range(0,len(p),1000000)]) # par morceaux : moins de memoire
    f=np.floor(p); q=p-f; u=(q*q*(3-2*q)).astype(F); i,j,k=[f[:,a].astype(np.int32) for a in range(3)]; o=0
    for a in (0,1):
        for b in (0,1):
            for c in (0,1):
                w=(u[:,0] if a else 1-u[:,0])*(u[:,1] if b else 1-u[:,1])*(u[:,2] if c else 1-u[:,2]); o=o+w*hsh(i+a,j+b,k+c,s)
    return (o*2-1).astype(F)
def fbm3(p,s,o=4,g=.5):
    a=1;t=0;n=0
    for i in range(o): t=t+a*vn3(p*2**i+i*17.3,s+i); n+=a; a*=g
    return t/n
def rgb(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16)/255 for i in (0,2,4)],F)
def lay(C,c,m): m=np.clip(m,0,1)[:,None]; return C*(1-m)+np.asarray(c,F)*m
def line(d,w): return np.clip(1.25-np.abs(d)/w,0,1)
class Decal:
    """image projetee : fonction (u,v) metres -> alpha, u vers la droite, v vers le bas"""
    def __init__(s,im,ppm): s.a=np.asarray(im.convert('L')).astype(F)/255; s.p=ppm
    def __call__(s,u,v):
        H,W=s.a.shape; x=u*s.p+W/2; y=v*s.p+H/2; ok=(x>=0)&(y>=0)&(x<W-1)&(y<H-1); r=np.zeros(u.shape,F); xi=x[ok].astype(int); yi=y[ok].astype(int); fx=x[ok]-xi; fy=y[ok]-yi; A=s.a; r[ok]=(A[yi,xi]*(1-fx)+A[yi,xi+1]*fx)*(1-fy)+(A[yi+1,xi]*(1-fx)+A[yi+1,xi+1]*fx)*fy; return r
def text(t,h,name='Saira Condensed:bold',ppm=300,sp=0):
    f=font(name,int(h*ppm*1.35)); b=f.getbbox(t); im=Image.new('L',(b[2]-b[0]+20,b[3]-b[1]+20),0); ImageDraw.Draw(im).text((10-b[0],10-b[1]),t,255,font=f); return Decal(im,ppm)
def shape(w,h,polys,ppm=300):
    im=Image.new('L',(int(w*ppm),int(h*ppm)),0); d=ImageDraw.Draw(im)
    for pts,val in polys: d.polygon([((x+w/2)*ppm,(y+h/2)*ppm) for x,y in pts],fill=val)
    return Decal(im,ppm)
def hexa(r,rot=0): return [(r*np.cos(np.pi/3*k+rot),r*np.sin(np.pi/3*k+rot)) for k in range(6)]
def tern(s,flip=1):
    # sterne en vol, dessin original tres simplifie
    P=[(-1.0,.02),(-.62,-.10),(-.40,-.16),(-.18,-.52),(.28,-1.0),(.62,-1.10),(.20,-.62),(.10,-.20),(.40,-.10),(.98,-.30),(.60,.02),(1.02,.20),(.40,.12),(.02,.10),(-.10,.34),(-.34,.80),(-.42,.30),(-.46,.08),(-.74,.10)]
    return [(x*s*flip,y*s) for x,y in P]
def remplir(im,m):
    """prolonge la couleur des pieces dans tout le vide de l'atlas : sinon, vu de loin, le noir du fond bave sur les aretes"""
    import cv2; L=[(im*m[...,None],m)]
    while min(L[-1][1].shape)>1:
        c,w=L[-1]; h,l=w.shape; c2=cv2.resize(c,(l//2,h//2),interpolation=cv2.INTER_AREA)*4; w2=cv2.resize(w,(l//2,h//2),interpolation=cv2.INTER_AREA)*4; q=np.minimum(w2,1)/np.maximum(w2,1e-6); L.append((c2.reshape(h//2,l//2,3)*q.reshape(h//2,l//2,1),np.minimum(w2,1).reshape(h//2,l//2)))
    c,w=L[-1]; f=c/np.maximum(w[...,None],1e-6)
    for c,w in L[-2::-1]: f=c+cv2.resize(f,(w.shape[1],w.shape[0]),interpolation=cv2.INTER_LINEAR).reshape(c.shape)*(1-w[...,None])
    return f
def finish(name,parts,W,C,Rg,Hh,k,extra_ao,AOq=True,q=88):
    r=[]
    for v,n in ((C,'a'),(None,'b')):
        im=np.zeros((W*W,3),F); im[k]=np.clip(C,0,1) if n=='a' else np.stack([extra_ao,Rg,Hh],1); im=im.reshape(W,W,3); m=np.zeros(W*W,np.uint8); m[k]=1; m=m.reshape(W,W); im=dilate(im,m.copy(),3); import cv2; plein=cv2.dilate(m,np.ones((3,3),np.uint8),iterations=1).astype(F); plein=np.where(m>0,1,plein*(im.max(-1)>0)).astype(F); im=remplir(im,plein)
        q=Image.fromarray((np.clip(im,0,1)*255+.5).astype('u1')); del im; q.save(f'{name}_{n}.png',compress_level=1); r.append(q)
    return r
