# Cherche dans l'ile les terrains plats et secs ou des engins peuvent rouler : des segments droits d'environ un kilometre, bien repartis.
import cv2,numpy as np,json,os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
A='../../assets/'; W=24576.; N=2048; C=W/N
h=cv2.imread(A+'height.png',-1).astype(np.float32)*.04-128; riv=cv2.resize(cv2.imread(A+'river.jpg',0),(N,N),interpolation=cv2.INTER_AREA).astype(np.float32); sd=(riv/255-.5)*80; sab=cv2.imread(A+'sand.jpg',0).astype(np.float32)/255; veg=cv2.imread(A+'veg.jpg',0).astype(np.float32)/255
g=cv2.GaussianBlur(h,(0,0),1.2); gx=cv2.Sobel(g,cv2.CV_32F,1,0,ksize=3)/8/C; gz=cv2.Sobel(g,cv2.CV_32F,0,1,ksize=3)/8/C; pe=np.hypot(gx,gz); cb=np.abs(cv2.Laplacian(g,cv2.CV_32F))/C  # pente, courbure
sdm=cv2.dilate(sd,np.ones((3,3),np.uint8)); ok=(pe<.150)&(h>3.)&(h<520)&(sdm<-8)&(sab>.40)&(cv2.dilate(pe,np.ones((3,3)))<.20)
print('praticable %.1f %%'%(ok.mean()*100),'dont sable %.1f %%'%((ok&(sab>.6)).mean()*100))
cl=cv2.distanceTransform(ok.astype(np.uint8),cv2.DIST_L2,5)*C  # marge jusqu'au premier obstacle
ij=lambda x,z:((x+W/2)/C-.5,(z+W/2)/C-.5)
def lit(m,x,z): i,j=ij(np.asarray(x,np.float32),np.asarray(z,np.float32)); return cv2.remap(m,i.astype(np.float32).reshape(1,-1),j.astype(np.float32).reshape(1,-1),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)[0]
# ciel degage autour : angle moyen de l'horizon
def horizon(x,z,n=16,R=(150,300,500,800,1200,1800)):
    y=lit(h,[x],[z])[0]; a=0
    for k in range(n): t=k/n*2*np.pi; r=np.array(R); q=lit(h,x+np.cos(t)*r,z+np.sin(t)*r); a+=max(0,np.max(np.arctan2(np.maximum(q,0)-y-3,r)))
    return np.degrees(a/n)
L=[]; s=np.linspace(0,1,40)
for x in np.arange(-11400,11401,200):
    for z in np.arange(-11400,11401,200):
        if lit(cl,[x],[z])[0]<20: continue
        for k in range(16):
            t=k/16*np.pi; dx,dz=np.cos(t),np.sin(t); D=0
            for l in (1300,1100,900,700,550): 
                X=x+dx*(s-.5)*l; Z=z+dz*(s-.5)*l
                if lit(cl,X,Z).min()>=16: D=l; break
            if not D: continue
            H=lit(g,X,Z); L.append((D/1300*.8+lit(cl,X,Z).mean()/220+lit(sab,X,Z).mean()*.7-np.ptp(H)/60-lit(pe,X,Z).mean()*4,X[0],Z[0],X[-1],Z[-1],D))
print('segments possibles',len(L)); L.sort(reverse=True); P=[]
for q in L:
    m=((q[1]+q[3])/2,(q[2]+q[4])/2)
    if any(np.hypot(m[0]-(p[1]+p[3])/2,m[1]-(p[2]+p[4])/2)<1150 for p in P): continue
    ho=horizon(*m)
    if ho>15: continue
    P.append((*q,ho))
print('pistes',len(P)); 
c=cv2.cvtColor(np.clip(60+h*.22+cv2.Sobel(g,cv2.CV_32F,1,1,ksize=3)*6,0,255).astype(np.uint8),cv2.COLOR_GRAY2BGR); c[h<=0]=(90,60,30); c[sd>-1]=(170,130,60); c[ok]=(c[ok]*.6+np.array([40,110,40])*.4).astype(np.uint8)
for i,p in enumerate(P): a,b=[tuple(int(v) for v in ij(*q)) for q in (p[1:3],p[3:5])]; cv2.line(c,a,b,(40,40,255),5,cv2.LINE_AA); cv2.putText(c,str(i),(b[0]+6,b[1]),0,.9,(255,255,255),2,cv2.LINE_AA)
for nom,x,z in (('D',3150,-400),('v',1500,1100)): i,j=ij(x,z); cv2.circle(c,(int(i),int(j)),10,(0,255,255),-1)
cv2.imwrite('carte.png',cv2.resize(c,(1024,1024),interpolation=cv2.INTER_AREA)); json.dump([[round(v) for v in p[1:5]] for p in P],open('pistes.json','w')); print([round(p[6],1) for p in P])
