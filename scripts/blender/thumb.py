
import bpy, sys, glob, math, mathutils
a = sys.argv[sys.argv.index('--')+1:]
g, out = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=g)
ms=[o for o in bpy.data.objects if o.type=='MESH']
mn=mathutils.Vector((1e9,)*3); mx=mathutils.Vector((-1e9,)*3)
for o in ms:
    for c in o.bound_box:
        w=o.matrix_world@mathutils.Vector(c); mn=mathutils.Vector(map(min,mn,w)); mx=mathutils.Vector(map(max,mx,w))
ctr=(mn+mx)/2; R=(mx-mn).length
sc=bpy.context.scene
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
d=mathutils.Vector((0.6,-1.0,0.45)).normalized()*R*1.25
cam.location=ctr+d
cam.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
l=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); l.data.energy=4; l.rotation_euler=(math.radians(40),0,math.radians(40)); sc.collection.objects.link(l)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(0.5,0.6,0.75,1)
sc.render.engine='CYCLES'; sc.cycles.samples=12; sc.render.resolution_x=360; sc.render.resolution_y=360; sc.render.filepath=out
bpy.ops.render.render(write_still=True)
