# Re-exports BIGFOOT#0077's King Lil Foot (same mesh, rig, UVs and design) with full PBR maps:
# original base colour (gutter-dilated, sharpened), metallicRoughness (+ fur mask in R), detail normal map, emissive.
# Smooth shading so the AI-scan facets don't read as flat triangles.
# blender -b -P export_hd.py -- <src.glb> <mapsdir> <out.glb>
import bpy, sys, os
a = sys.argv[sys.argv.index('--')+1:]
src, maps, out = a[0], a[1], a[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
me = ob.data
for p in me.polygons: p.use_smooth = True
try:
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.shade_smooth()
except Exception as e: print('smooth', e)
m = bpy.data.materials.new('KingLilFoot_HD'); m.use_nodes = True
nt = m.node_tree; b = nt.nodes['Principled BSDF']
def tex(name, cs):
    im = bpy.data.images.load(os.path.join(maps, name)); im.colorspace_settings.name = cs
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im; return t
bc = tex('base.png', 'sRGB'); nt.links.new(bc.outputs[0], b.inputs['Base Color'])
mr = tex('mr.png', 'Non-Color'); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(mr.outputs[0], sp.inputs[0])
nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
nm = tex('nrm.png', 'Non-Color'); nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(nm.outputs[0], nn.inputs['Color']); nt.links.new(nn.outputs[0], b.inputs['Normal'])
em = tex('emi.png', 'sRGB'); nt.links.new(em.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.0
me.materials.clear(); me.materials.append(m)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=92, export_skins=True, export_animations=False, export_yup=True, export_tangents=False)
print('OUT', os.path.getsize(out)//1024, 'KB')
