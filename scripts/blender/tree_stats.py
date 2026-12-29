
import bpy, sys, bmesh
g = sys.argv[sys.argv.index('--')+1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=g)
o=[o for o in bpy.data.objects if o.type=='MESH'][0]
me=o.data
from collections import Counter
c=Counter(p.material_index for p in me.polygons)
print('MATS',[(i,m.name,c[i]) for i,m in enumerate(me.materials)])
for m in me.materials:
    print('MAT',m.name,m.blend_method, [ (n.type, n.image.name if getattr(n,'image',None) else '') for n in m.node_tree.nodes if n.type=='TEX_IMAGE'])
bm=bmesh.new(); bm.from_mesh(me)
# count loose parts per material
bm.faces.ensure_lookup_table()
seen=set(); parts=Counter()
for f in bm.faces:
    if f.index in seen: continue
    stack=[f]; seen.add(f.index); n=0
    while stack:
        x=stack.pop(); n+=1
        for e in x.edges:
            for y in e.link_faces:
                if y.index not in seen: seen.add(y.index); stack.append(y)
    parts[f.material_index]+=1
print('PARTS',dict(parts))
