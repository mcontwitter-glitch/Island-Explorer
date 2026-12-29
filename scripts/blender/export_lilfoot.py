
# Re-exports BIGFOOT#0077's King Lil Foot (Otherside ODK skeleton) for the game: drops the helper icosphere,
# keeps the rig + baked PBR texture, WebP textures.
import bpy, sys, os
a = sys.argv[sys.argv.index('--')+1:]
src, out = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
for m in bpy.data.materials:
    if not m.node_tree: continue
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image: print('TEX', m.name, n.image.name, n.image.size[:], [l.to_socket.name for l in n.outputs[0].links])
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=88, export_skins=True, export_animations=False, export_yup=True)
print('OUT', os.path.getsize(out)//1024, 'KB')
