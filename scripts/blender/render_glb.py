
import bpy, sys, math, mathutils
argv = sys.argv[sys.argv.index('--')+1:]
src, out = argv[0], argv[1]
yaw = float(argv[2]) if len(argv)>2 else 0
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.data.objects):
    if o.name=='Icosphere': bpy.data.objects.remove(o)
arm = [o for o in bpy.data.objects if o.type=='ARMATURE']
if arm:
    a=arm[0]
    for b in ['pelvis','spine_03','head','upperarm_l','lowerarm_l','hand_l','thigh_l','calf_l','foot_l','ball_l']:
        if b in a.data.bones:
            bb=a.data.bones[b]; print('BONE',b,'head',tuple(round(v,3) for v in (a.matrix_world@bb.head_local)),'tail',tuple(round(v,3) for v in (a.matrix_world@bb.tail_local)))
sc=bpy.context.scene
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
r=4.0; cam.location=(math.sin(math.radians(yaw))*-r* -1, -math.cos(math.radians(yaw))*r, 0.8)
cam.rotation_euler=(math.radians(88),0,math.radians(yaw))
cam.data.lens=50
sc.camera=cam
l=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); l.data.energy=3; l.rotation_euler=(math.radians(50),0,math.radians(30)); sc.collection.objects.link(l)
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[1].default_value=1.0
sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.device='CPU'
sc.render.resolution_x=640; sc.render.resolution_y=640
sc.render.filepath=out
bpy.ops.render.render(write_still=True)
