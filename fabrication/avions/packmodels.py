import pickle, json, numpy as np, struct, zlib, os, cv2
from PIL import Image
from mlib import *
A='../../assets/'
MC={0:(.45,.47,.48,.45),1:(.42,.39,.37,.38),2:(.16,.14,.13,.6),3:(.20,.20,.22,.4),4:(1,1,1,.05),5:(.10,.105,.11,.7),6:(.72,.73,.70,.35),7:(.02,.02,.03,.08),8:(.70,.72,.72,.42),9:(.78,.33,.12,.45),10:(.16,.17,.18,.5)}
blob=bytearray(); head=[]
def add(name,parts,uv=False,pivot=None,axis=None,ao=None,cols=None):
    v=np.concatenate([p.v for p in parts]);n=np.concatenate([p.n for p in parts]); o=0;f=[];c=[]
    for p in parts: f.append(p.f+o);o+=len(p.v); c.append(np.tile(MC[p.mat],(len(p.v),1)))
    f=np.concatenate(f); c=np.concatenate(c) if cols is None else cols
    lo,hi=v.min(0),v.max(0); q=np.round((v-lo)/np.maximum(hi-lo,1e-6)*65535).astype('<u2'); e=dict(n=name,v=len(v),i=int(f.size),lo=lo.round(5).tolist(),hi=hi.round(5).tolist())
    def put(k,a):
        while len(blob)%4: blob.append(0)
        e[k]=len(blob); blob.extend(a.tobytes())
    put('p',np.concatenate([q,np.zeros((len(q),1),'<u2')],1).astype('<u2')); put('nm',np.concatenate([np.round(np.clip(n,-1,1)*127),np.zeros((len(n),1))],1).astype('i1'))
    if uv: put('uv',np.round(np.clip(np.concatenate([p.uv for p in parts]),0,1)*65535).astype('<u2'))
    if ao is not None: c=np.stack([ao,ao,ao,ao],1)
    put('c',np.round(np.clip(c,0,1)*255).astype('u1'))
    big=len(v)>65535; e['b']=int(big); put('ix',f.astype('<u4' if big else '<u2').ravel())
    if pivot is not None: e['pv']=np.round(pivot,4).tolist(); e['ax']=np.round(axis,4).tolist()
    head.append(e)
def bords(parts):
    """bords de fuite : la tranche, d'un centimetre, fait face a la camera et restait dans l'ombre, comme un trait d'encre autour de l'avion. Elle prend la normale de la tole voisine."""
    t=0
    for p in parts:
        if p.name.split('_')[0] not in ('aile','volet','aileron','stab','derive','gouverne','elevon','corps'): continue
        from collections import defaultdict; d=defaultdict(list); K=np.round(p.v*400).astype(int)
        for i,k in enumerate(map(tuple,K)): d[k].append(i)
        n=p.n.copy()
        for i in np.nonzero(p.n[:,2]>.80)[0]:
            v=[j for j in d[tuple(K[i])] if p.n[j,2]<.55]
            if not v or p.name=='corps' and abs(p.v[i,0])<1.9: continue
            m=p.n[v].mean(0); m=np.array([m[0],abs(m[1]) if abs(m[1])>.5 else m[1],m[2]]); m=m/max(np.linalg.norm(m),1e-6)*.92+p.n[i]*.30; n[i]=m/np.linalg.norm(m); t+=1
        p.n=n.astype(p.n.dtype)
    print('bords de fuite :',t,'sommets')
O,I,G=pickle.load(open('kria_uv.pkl','rb')); bords(O); mv=('volet','aileron','stab','gouverne')
add('kria',[p for p in O if p.name.split('_')[0] not in mv],True)
for p in O:
    if p.name.split('_')[0] in mv: add('kria_'+p.name,[p],True,p.pivot,p.axis)
add('kria_in',[p for p in I if p.name!='foyer']); add('kria_feu',[p for p in I if p.name=='foyer']); add('kria_verre',[G])
O,I,G=pickle.load(open('hrafn_uv.pkl','rb')); bords(O); add('hrafn',[p for p in O if not p.name.startswith('elevon')],True)
for p in O:
    if p.name.startswith('elevon'): add('hrafn_'+p.name,[p],True,p.pivot,p.axis)
add('hrafn_in',[p for p in I if p.name!='foyer']); add('hrafn_feu',[p for p in I if p.name=='foyer']); add('hrafn_verre',[G])
# missile
def lathe(prof,n=14,mat=8):
    th=np.linspace(0,2*np.pi,n,endpoint=False); G=np.stack([np.stack([r*np.cos(th),r*np.sin(th),np.full(n,z)],-1) for z,r in prof],1); return from_grid('',G,mat,flip=True,closeu=True)
def fin(a,z0,z1,z2,z3,r0,r1,t=.006,mat=8):
    P=np.array([[r0,z0],[r1,z1],[r1,z2],[r0,z3]]); q=[]; ca,sa=np.cos(a),np.sin(a)
    for s in (1,-1): v=np.array([[p[0]*ca-s*t*sa,p[0]*sa+s*t*ca,p[1]] for p in P]); n=np.tile([-sa*s,ca*s,0],(4,1)); f=np.array([[0,1,2],[0,2,3]]); f=f if (fnormals(v,f)[0]@n[0])>0 else f[:,::-1]; q.append(Part('',v,n,f,mat))
    return merge('',q)
m=[lathe([(-1.55,.004),(-1.50,.030),(-1.40,.058),(-1.25,.080),(-1.10,.088)],mat=10),lathe([(-1.10,.088),(-.70,.090),(-.695,.0905)]),lathe([(-.695,.0905),(-.60,.0905)],mat=9),lathe([(-.60,.090),(1.38,.090),(1.40,.088)]),lathe([(1.40,.088),(1.50,.070),(1.50,.045),(1.40,.03)],mat=10)]
for k in range(4): a=np.pi/4+k*np.pi/2; m+= [fin(a,-.95,-.72,-.64,-.66,.085,.26,mat=10),fin(a,.92,1.22,1.42,1.40,.085,.34)]
add('missile',m)
for p in pickle.load(open('rocks.pkl','rb')): p.mat=0; add('roc_'+p.name,[p],False,ao=p.ao)
h=json.dumps(head,separators=(',',':')).encode(); 
while len(h)%4: h+=b' '
data=struct.pack('<I',len(h))+h+bytes(blob); W=2048; Hh=(len(data)+W-1)//W; a=np.frombuffer(data+b'\0'*(W*Hh-len(data)),'u1').reshape(Hh,W); cv2.imwrite(A+'models.png',a,[cv2.IMWRITE_PNG_COMPRESSION,9])
for c,q in(('a',90),('b',88)): Image.open('hrafn_'+c+'.png').save(A+'hrafn_'+c+'.webp',quality=q,method=6)
Image.MAX_IMAGE_PIXELS=None
for c,q4,q2 in(('a',84,93),('b',80,90)):
    im=Image.open('kria4_'+c+'.png').convert('RGB'); im.save(A+'kria4_'+c+'.webp',quality=q4,method=6); im.resize((2048,2048),Image.BOX).save(A+'kria_'+c+'.webp',quality=q2,method=6)
for e in head: print(e['n'],e['v'],e['i']//3)
print('modeles',len(data)//1024,'->',os.path.getsize(A+'models.png')//1024,'Ko'); print({n:os.path.getsize(A+n)//1024 for n in sorted(os.listdir(A))}); print(sum(os.path.getsize(A+n) for n in os.listdir(A))/1e6,'Mo')
