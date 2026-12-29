
import bpy, sys, os, glob
root = sys.argv[sys.argv.index('--')+1]
for d in sorted(glob.glob(root+'/*/')):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    g = glob.glob(d+'*.gltf')[0]
    bpy.ops.import_scene.gltf(filepath=g)
    ms=[o for o in bpy.data.objects if o.type=='MESH']
    tris=sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in ms)
    import mathutils
    mn=[1e9]*3; mx=[-1e9]*3
    for o in ms:
        for c in o.bound_box:
            w=o.matrix_world@mathutils.Vector(c)
            for i in range(3): mn[i]=min(mn[i],w[i]); mx[i]=max(mx[i],w[i])
    print('MODEL',os.path.basename(d[:-1]),'objs',len(ms),'tris',tris,'size',[round(mx[i]-mn[i],2) for i in range(3)],'mats',len(bpy.data.materials),'imgs',len(bpy.data.images), [o.name for o in ms][:6])
