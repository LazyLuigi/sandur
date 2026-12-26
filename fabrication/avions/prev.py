import bpy, sys, pickle, numpy as np, math, os
sys.path.insert(0,'.')
from mlib import *
def scene(parts, cams, out, W=880,H=500, spp=20, mats=None, tex=None, sun=(-.5,.75,.35), bg=(.55,.62,.70), dist=1.0, target=(0,0,0)):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.samples=spp; sc.cycles.use_denoising=True; sc.cycles.max_bounces=3
    sc.render.resolution_x=W; sc.render.resolution_y=H; sc.view_settings.view_transform='AgX'; sc.view_settings.look='None'; sc.view_settings.exposure=.35
    w=bpy.data.worlds.new('w'); sc.world=w; nt=w.node_tree if w.node_tree else None
    if nt is None: w.use_nodes=True; nt=w.node_tree
    bgn=nt.nodes.get('Background') or nt.nodes.new('ShaderNodeBackground'); 
    tc=nt.nodes.new('ShaderNodeTexCoord'); gr=nt.nodes.new('ShaderNodeSeparateXYZ'); ramp=nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'],gr.inputs[0]); mp=nt.nodes.new('ShaderNodeMapRange'); mp.inputs[1].default_value=-1; nt.links.new(gr.outputs['Z'],mp.inputs[0]); nt.links.new(mp.outputs[0],ramp.inputs[0])
    e=ramp.color_ramp.elements; e[0].position=.0; e[0].color=(.05,.06,.05,1); e[1].position=1; e[1].color=(.30,.42,.62,1); a=e.new(.49); a.color=(.10,.12,.11,1); b=e.new(.51); b.color=(.80,.85,.90,1); nt.links.new(ramp.outputs[0],bgn.inputs[0]); bgn.inputs[1].default_value=.8
    sl=bpy.data.lights.new('s','SUN'); sl.energy=4.0; sl.angle=.02; sl.color=(1,.94,.85); so=bpy.data.objects.new('s',sl); sc.collection.objects.link(so); from mathutils import Vector
    def cv(p): return Vector((p[0],-p[2],p[1]))
    so.rotation_euler=cv(sun).to_track_quat('Z','Y').to_euler()
    M={}
    base={0:((.115,.127,.138,1),0,.42),1:((.11,.10,.095,1),1,.38),2:((.05,.045,.04,1),1,.5),3:((.12,.12,.13,1),1,.35),4:None,5:((.035,.038,.04,1),0,.6),6:((.55,.56,.55,1),0,.3),7:((.02,.02,.03,1),.6,.08),8:((.6,.6,.6,1),0,.4)}
    if mats: base.update(mats)
    for k,v in base.items():
        m=bpy.data.materials.new(str(k)); 
        if not m.node_tree: m.use_nodes=True
        p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
        if v is None: p.inputs['Base Color'].default_value=(.9,.75,.45,1); p.inputs['Roughness'].default_value=.02; p.inputs['Transmission Weight'].default_value=.96; p.inputs['IOR'].default_value=1.05; p.inputs['Specular IOR Level'].default_value=1.
        else: p.inputs['Base Color'].default_value=v[0]; p.inputs['Metallic'].default_value=v[1]; p.inputs['Roughness'].default_value=v[2]
        M[k]=(m,p)
    if tex:
        nt=M[0][0].node_tree; im=bpy.data.images.load(os.path.abspath(tex[0])); t=nt.nodes.new('ShaderNodeTexImage'); t.image=im; nt.links.new(t.outputs[0],M[0][1].inputs['Base Color']); im2=bpy.data.images.load(os.path.abspath(tex[1])); im2.colorspace_settings.name='Non-Color'; t2=nt.nodes.new('ShaderNodeTexImage'); t2.image=im2; sp=nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t2.outputs[0],sp.inputs[0]); nt.links.new(sp.outputs[1],M[0][1].inputs['Roughness']); bu=nt.nodes.new('ShaderNodeBump'); bu.inputs['Distance'].default_value=.02; bu.inputs['Strength'].default_value=.6; nt.links.new(sp.outputs[2],bu.inputs['Height']); nt.links.new(bu.outputs[0],M[0][1].inputs['Normal'])
    for p in parts:
        me=bpy.data.meshes.new(p.name); v=np.stack([p.v[:,0],-p.v[:,2],p.v[:,1]],1); me.from_pydata(v.tolist(),[],p.f.tolist()); 
        if hasattr(p,'uv'):
            ul=me.uv_layers.new(name='u'); l=np.array(p.f).reshape(-1); ul.data.foreach_set('uv',np.stack([p.uv[l,0],1-p.uv[l,1]],1).astype('f4').ravel())
        n=np.stack([p.n[:,0],-p.n[:,2],p.n[:,1]],1); me.shade_smooth(); me.normals_split_custom_set_from_vertices(n.tolist()); me.materials.append(M[p.mat][0]); o=bpy.data.objects.new(p.name,me); sc.collection.objects.link(o)
    cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co
    for i,(pos,tg,fov) in enumerate(cams):
        cam.angle=math.radians(fov); co.location=cv(pos); co.rotation_euler=(co.location-cv(tg)).to_track_quat('Z','Y').to_euler(); sc.render.filepath=f'./{out}_{i}.png'; bpy.ops.render.render(write_still=True)
def sheet(out,n,cols=2):
    from PIL import Image
    a=[Image.open(f'./{out}_{i}.png').convert('RGB') for i in range(n)]; W,H=a[0].size; r=(n+cols-1)//cols; o=Image.new('RGB',(W*cols,H*r))
    for i,im in enumerate(a): o.paste(im,((i%cols)*W,(i//cols)*H))
    o.save(f'./{out}.png')
if __name__=='__main__':
    OPA,INN,glass=pickle.load(open('kria.pkl','rb'))
    cams=[((6.5,4.2,17),(0,.2,0),46),((-9.5,2.6,-13.5),(0,.1,-1.2),46),((0,24,0.6),(0,0,0.5),46),((15,-6.5,-10),(0,0,-.5),46)]
    scene(OPA+INN+[glass],cams,'kria',spp=16); sheet('kria',4)
