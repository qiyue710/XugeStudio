"""Build the two pre-authored teaching assets. This file is never run to make an episode."""
import math
from pathlib import Path
import bpy
from mathutils import Matrix

OUT = Path(__file__).resolve().parent / 'assets'

def material(name, color, metallic, roughness):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metallic; p.inputs['Roughness'].default_value=roughness
    return m

def profile(name, points, mat, teeth=0, depth=0):
    n=160; verts=[]; faces=[]
    for x,r in points:
        for j in range(n):
            a=2*math.pi*j/n
            rr=r+(depth*(.5+.5*math.cos(teeth*a)) if teeth else 0)
            verts.append((x, rr*math.cos(a), rr*math.sin(a)))
    for i in range(len(points)):
        k=(i+1)%len(points)
        for j in range(n):
            h=(j+1)%n;faces.append((i*n+j,i*n+h,k*n+h,k*n+j))
    mesh=bpy.data.meshes.new(name); mesh.from_pydata(verts,[],faces);mesh.update()
    obj=bpy.data.objects.new(name,mesh);bpy.context.scene.collection.objects.link(obj);mesh.materials.append(mat)
    for face in mesh.polygons:face.use_smooth=True
    bevel=obj.modifiers.new('Machined edges','BEVEL');bevel.width=.018;bevel.segments=2
    normal=obj.modifiers.new('Face normals','WEIGHTED_NORMAL')
    return obj

def ring(name,x1,x2,outer,inner,mat):
    return profile(name,[(x1,inner),(x1,outer-.04),(x1+.04,outer),(x2-.04,outer),(x2,outer-.04),(x2,inner)],mat)

def save(name):
    bpy.ops.export_scene.gltf(filepath=str(OUT/name),export_format='GLB',export_apply=True,export_animations=False)

def start():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return (material('Petrol blue anodised',(.045,.21,.28),.62,.27), material('Tumbled aluminium',(.53,.62,.62),.77,.26),material('Warm pleated polymer',(.96,.55,.16),.13,.36),material('Graphite elastomer',(.042,.059,.063),.05,.38))

OUT.mkdir(exist_ok=True)
teal,silver,gold,dark=start()
ring('inlet',-1.37,-1.10,.81,.32,teal)
profile('pleats',[(-1.10,.31),(-1.10,.62),(1.06,.62),(1.06,.31)],gold,32,.095)
ring('outlet',1.06,1.33,.81,.32,teal)
save('cartridge.glb')
teal,silver,gold,dark=start()
profile('socket',[(-1.42,.38),(-1.42,.57),(-1.13,.57),(-1.10,.76),(-.62,.76),(-.59,.59),(-.24,.59),(-.24,.38)],teal)
ring('seal',-.24,-.08,.59,.40,dark)
profile('spacer',[(-.08,.39),(-.08,.60),(.04,.67),(.17,.67),(.24,.56),(.24,.39)],gold)
profile('collar',[(.24,.39),(.24,.71),(.33,.77),(.86,.77),(.93,.66),(1.28,.63),(1.28,.39)],silver,12,.035)
save('coupling.glb')
