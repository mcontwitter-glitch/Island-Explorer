# Bakes an object-space position map (normalised to the model's bounding box) for BIGFOOT#0077's King Lil Foot,
# used to tell the gold crown / chain apart from the golden fur when deriving PBR maps.
import bpy, sys
a = sys.argv[sys.argv.index('--')+1:]
src, out, res = a[0], a[1], int(a[2])
mode = a[3] if len(a) > 3 else 'pos'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
import mathutils
vs = [v.co for v in ob.data.vertices]
mn = mathutils.Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
mx = mathutils.Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
print('BOX', tuple(mn), tuple(mx))
img = bpy.data.images.new('pos', res, res, float_buffer=True)
m = bpy.data.materials.new('posbake'); m.use_nodes = True
nt = m.node_tree; nt.nodes.clear()
tc = nt.nodes.new('ShaderNodeTexCoord'); vm = nt.nodes.new('ShaderNodeVectorMath'); vm.operation = 'SUBTRACT'
vm.inputs[1].default_value = mn if mode == 'pos' else mathutils.Vector((-1, -1, -1))
vd = nt.nodes.new('ShaderNodeVectorMath'); vd.operation = 'DIVIDE'; vd.inputs[1].default_value = (mx - mn) if mode == 'pos' else mathutils.Vector((2, 2, 2))
em = nt.nodes.new('ShaderNodeEmission'); outn = nt.nodes.new('ShaderNodeOutputMaterial')
it = nt.nodes.new('ShaderNodeTexImage'); it.image = img; nt.nodes.active = it
nt.links.new(tc.outputs['Object' if mode == 'pos' else 'Normal'], vm.inputs[0]); nt.links.new(vm.outputs[0], vd.inputs[0]); nt.links.new(vd.outputs[0], em.inputs[0]); nt.links.new(em.outputs[0], outn.inputs[0])
ob.data.materials.clear(); ob.data.materials.append(m)
for o in bpy.data.objects: o.select_set(False)
ob.select_set(True); bpy.context.view_layer.objects.active = ob
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
sc.render.bake.margin = 0
bpy.ops.object.bake(type='EMIT')
img.filepath_raw = out; img.file_format = 'OPEN_EXR'; img.save()
print('BAKED', out)
