
import bpy, sys
bpy.ops.wm.read_factory_settings(use_empty=True)
p = sys.argv[sys.argv.index('--')+1]
bpy.ops.import_scene.gltf(filepath=p)
for o in bpy.data.objects:
    extra=''
    if o.type=='MESH': extra=f"tris={sum(len(pl.vertices)-2 for pl in o.data.polygons)} mats={[m.name for m in o.data.materials]} dims={tuple(round(d,3) for d in o.dimensions)} vgroups={len(o.vertex_groups)}"
    if o.type=='ARMATURE': extra=f"bones={len(o.data.bones)} first={[b.name for b in o.data.bones][:60]}"
    print('OBJ',o.name,o.type,o.parent.name if o.parent else None, extra)
print('ACTIONS',[ (a.name, a.frame_range[:]) for a in bpy.data.actions])
for i in bpy.data.images: print('IMG', i.name, i.size[:])
