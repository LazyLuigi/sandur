# Range la geometrie des engins dans une image en niveaux de gris, comme models.png, et les deux images de peinture en WebP
import os,sys; ICI=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[ICI,os.path.join(ICI,'..','avions')]; os.chdir(ICI)
import json,struct,pickle,numpy as np,cv2; from PIL import Image; from geo import *; from vehicules import place
S=sys.argv[1] if len(sys.argv)>1 else '../../assets/'; PI,M,PV=pickle.load(open('peint.pkl','rb')); blob=bytearray(); head=[]
for nom,Q in M.items():
    L=[place(PI[n],q) for n,qs in Q for q in qs]; v=np.concatenate([p.v for p in L]); n=np.concatenate([p.n for p in L]); uv=np.concatenate([p.uv for p in L]); o=0; f=[]
    for p in L: f.append(p.f+o); o+=len(p.v)
    f=np.concatenate(f); lo,hi=v.min(0),v.max(0); q=np.round((v-lo)/np.maximum(hi-lo,1e-6)*65535).astype('<u2'); e=dict(n=nom,v=len(v),i=int(f.size),lo=lo.round(5).tolist(),hi=hi.round(5).tolist())
    def put(k,a):
        while len(blob)%4: blob.append(0)
        e[k]=len(blob); blob.extend(a.tobytes())
    put('p',np.concatenate([q,np.zeros((len(q),1),'<u2')],1).astype('<u2')); put('nm',np.concatenate([np.round(np.clip(n,-1,1)*127),np.zeros((len(n),1))],1).astype('i1')); put('uv',np.round(np.clip(uv,0,1)*65535).astype('<u2')); put('c',np.tile(np.array([115,120,122,115],'u1'),(len(v),1)))
    big=len(v)>65535; e['b']=int(big); put('ix',f.astype('<u4' if big else '<u2').ravel())
    if nom in PV: e['pv'],e['ax']=[list(map(float,a)) for a in PV[nom]]
    head.append(e); print(nom,len(v),len(f))
h=json.dumps(head,separators=(',',':')).encode()
while len(h)%4: h+=b' '
d=struct.pack('<I',len(h))+h+bytes(blob); W=2048; H=(len(d)+W-1)//W; cv2.imwrite('brut.png',np.frombuffer(d+b'\0'*(W*H-len(d)),'u1').reshape(H,W),[cv2.IMWRITE_PNG_COMPRESSION,9])
for c,q in (('a',84),('b',82)): Image.open(f'engins_{c}.png').save(S+f'engins_{c}.webp',quality=q,method=6)
