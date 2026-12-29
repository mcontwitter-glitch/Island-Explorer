# blender -b -P scripts/blender/process_shark.py -- in.glb out_prefix
# Orients the CC0 Grab3D great white (nose +X, up +Y in glTF terms), scales to 2.85 m model length with the nose at
# x=+1.15, and exports a hi (~30k tris) and lo (~5k tris) LOD.
import bpy, sys, bmesh
from mathutils import Vector, Matrix
argv = sys.argv[sys.argv.index('--') + 1:]
src, out = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = ob.data
vs = [v.co.copy() for v in me.vertices]
mn = Vector([min(v[i] for v in vs) for i in range(3)]); mx = Vector([max(v[i] for v in vs) for i in range(3)])
dims = mx - mn
print('DIMS blender', tuple(round(d, 3) for d in dims))
ax = max(range(3), key=lambda i: dims[i])
# head end = the end whose last 15% has the larger cross-section spread (tail end is a thin fin)
def spread(lo, hi):
    sel = [v for v in vs if lo <= v[ax] <= hi]
    if not sel: return 0
    o = [i for i in range(3) if i != ax]
    return sum((max(v[i] for v in sel) - min(v[i] for v in sel)) for i in o) * len(sel)
L = dims[ax]
a = spread(mn[ax], mn[ax] + 0.15 * L); b = spread(mx[ax] - 0.15 * L, mx[ax])
# tail has a tall fin but few verts in a thin plane; use vertex count weighted thickness of the 2nd-largest axis instead
print('ENDS', a, b, 'axis', ax)
noseMax = b > a
# blender up is Z. Build rotation so the long axis -> +X (blender X), nose positive
R = Matrix.Identity(3)
if ax == 1: R = Matrix.Rotation(-1.5708, 3, 'Z')  # +Y -> +X
elif ax == 2: R = Matrix.Rotation(1.5708, 3, 'Y')
me.transform(R.to_4x4())
if not noseMax: me.transform(Matrix.Rotation(3.14159, 4, 'Z'))
vs = [v.co.copy() for v in me.vertices]
mn = Vector([min(v[i] for v in vs) for i in range(3)]); mx = Vector([max(v[i] for v in vs) for i in range(3)])
s = 2.85 / (mx.x - mn.x)
cz = (mn.z + mx.z) / 2; cy = (mn.y + mx.y) / 2
me.transform(Matrix.Translation(Vector((-mx.x, -cy, -cz))))
me.transform(Matrix.Scale(s, 4))
me.transform(Matrix.Translation(Vector((1.15, 0, 0))))
print('TRIS0', sum(len(p.vertices) - 2 for p in me.polygons))
def export(name, ratio):
    o2 = ob.copy(); o2.data = ob.data.copy(); bpy.context.scene.collection.objects.link(o2)
    m = o2.modifiers.new('dec', 'DECIMATE'); m.ratio = ratio
    bpy.ops.object.select_all(action='DESELECT'); o2.select_set(True); bpy.context.view_layer.objects.active = o2
    bpy.ops.object.modifier_apply(modifier='dec')
    print('TRIS', name, sum(len(p.vertices) - 2 for p in o2.data.polygons))
    bpy.ops.export_scene.gltf(filepath=out + name + '.glb', use_selection=True, export_format='GLB', export_yup=True)
    bpy.data.objects.remove(o2)
export('_hi', 0.45)
export('_lo', 0.07)
