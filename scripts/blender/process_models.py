
# Converts Poly Haven CC0 source models (reference/ph/raw/models) into web-ready glb LODs with WebP textures.
import bpy, bmesh, sys, os, random, mathutils
args = sys.argv[sys.argv.index('--')+1:]
src_root, out_root = args[0], args[1]
only = args[2].split(',') if len(args) > 2 else None
os.makedirs(out_root, exist_ok=True)
# name: (source id, lods: list of dict(material-substring -> (keep_frac, scale, decimate_ratio)), default ratio, max tex)
CFG = {
 'tree_a': ('island_tree_01', [{'leaves': (0.3, 1.55, 0.2), 'branches': (1, 1, 0.045), '*': (1, 1, 0.5)}, {'leaves': (0.07, 2.9, 0.12), 'branches': (1, 1, 0.01), '*': (1, 1, 0.1)}, {'leaves': (0.012, 6.5, 0.1), 'branches': (0.0, 1, 1), '*': (1, 1, 0.02)}], 1024),
 'tree_b': ('island_tree_02', [{'leaves': (0.3, 1.55, 0.2), 'branches': (1, 1, 0.045), '*': (1, 1, 0.5)}, {'leaves': (0.07, 2.9, 0.12), 'branches': (1, 1, 0.01), '*': (1, 1, 0.1)}, {'leaves': (0.012, 6.5, 0.1), 'branches': (0.0, 1, 1), '*': (1, 1, 0.02)}], 1024),
 'tree_c': ('island_tree_03', [{'leaves': (0.22, 1.7, 0.2), 'branches': (1, 1, 0.035), '*': (1, 1, 0.4)}, {'leaves': (0.05, 3.2, 0.12), 'branches': (1, 1, 0.008), '*': (1, 1, 0.08)}, {'leaves': (0.01, 7, 0.1), 'branches': (0.0, 1, 1), '*': (1, 1, 0.02)}], 1024),
 'fir': ('fir_tree_01', [{'twig': (0.03, 2.4, 0.4), 'trunk_a': (1, 1, 0.15), '*': (1, 1, 0.4)}, {'twig': (0.008, 4.2, 0.4), 'trunk_a': (1, 1, 0.04), '*': (1, 1, 0.1)}, {'twig': (0.0015, 9, 0.3), 'trunk_a': (1, 1, 0.01), '*': (1, 1, 0.02)}], 1024),
 'pine': ('pine_tree_01', [{'twig': (0.06, 1.9, 0.15), 'trunk_a': (1, 1, 0.15), '*': (1, 1, 0.4)}, {'twig': (0.015, 3.5, 0.12), 'trunk_a': (1, 1, 0.04), '*': (1, 1, 0.1)}, {'twig': (0.003, 7.5, 0.1), 'trunk_a': (1, 1, 0.01), '*': (1, 1, 0.02)}], 1024),
 'pachira': ('pachira_aquatica_01', [{'*': (1, 1, 0.6)}], 1024),
 'boulder_a': ('namaqualand_boulder_02', [{'*': (1, 1, 0.12)}, {'*': (1, 1, 0.025)}], 1024),
 'boulder_b': ('namaqualand_boulder_05', [{'*': (1, 1, 0.12)}, {'*': (1, 1, 0.025)}], 1024),
 'rocks_moss': ('rock_moss_set_01', [{'*': (1, 1, 0.5)}, {'*': (1, 1, 0.1)}], 1024),
 'coast_rocks': ('coast_rocks_01', [{'*': (1, 1, 0.05)}, {'*': (1, 1, 0.01)}], 1024),
 'grass_a': ('grass_medium_01', [{'*': (1, 1, 0.45)}], 1024),
 'rock': ('namaqualand_boulder_05', [{'*': (1, 1, 0.035)}, {'*': (1, 1, 0.008)}], 1024),
 'grass_b': ('grass_medium_02', [{'*': (1, 1, 1)}], 1024),
 'fern': ('fern_02', [{'*': (1, 1, 1)}], 1024),
 'shrub': ('shrub_02', [{'*': (1, 1, 0.7)}], 1024),
 'shell': ('lambis_shell', [{'*': (1, 1, 0.12)}], 512),
 'driftwood': ('dead_tree_trunk', [{'*': (1, 1, 0.06)}], 1024),
 'pier': ('modular_wooden_pier', [{'*': (1, 1, 0.5)}], 1024),
}
def load(src):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d = os.path.join(src_root, src); bpy.ops.import_scene.gltf(filepath=os.path.join(d, src + '.gltf'))
def rule(lod, matname):
    for k, v in lod.items():
        if k != '*' and k in matname: return v
    return lod['*']
import numpy as np
def thin_rebuild(o, lod):
    # keep a random fraction of loose parts (leaves / twigs) per material, scale survivors, rebuild the mesh
    # directly from numpy arrays (no edit-mode / bmesh: the 4-7M face conifers would run out of memory)
    me = o.data
    mats = [m.name if m else '' for m in me.materials]
    V, E, F, Lc = len(me.vertices), len(me.edges), len(me.polygons), len(me.loops)
    co = np.empty(V * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    ev = np.empty(E * 2, np.int32); me.edges.foreach_get('vertices', ev); ev = ev.reshape(-1, 2)
    lab = np.arange(V, dtype=np.int32)
    for _ in range(200):
        m = np.minimum(lab[ev[:, 0]], lab[ev[:, 1]])
        new = lab.copy(); np.minimum.at(new, ev[:, 0], m); np.minimum.at(new, ev[:, 1], m)
        new = new[new]
        if (new == lab).all(): break
        lab = new
    del ev
    fm = np.empty(F, np.int32); me.polygons.foreach_get('material_index', fm)
    ls = np.empty(F, np.int32); me.polygons.foreach_get('loop_start', ls)
    lt = np.empty(F, np.int32); me.polygons.foreach_get('loop_total', lt)
    lv = np.empty(Lc, np.int32); me.loops.foreach_get('vertex_index', lv)
    fpart = lab[lv[ls]].astype(np.int64)
    h = ((fpart * 2654435761) % 4294967296) / 4294967296.0
    keep = np.ones(F, bool)
    for i, mn in enumerate(mats):
        keepf, sc, _ = rule(lod, mn)
        sel = fm == i
        if keepf < 1: keep &= ~(sel & (h > keepf))
        if sc != 1:
            vt = np.zeros(V, bool); vt[lv[np.repeat(sel, lt)]] = True
            cnt = np.bincount(lab, minlength=V).astype(np.float64); cnt[cnt == 0] = 1
            cen = np.stack([np.bincount(lab, co[:, k], V) / cnt for k in range(3)], 1).astype(np.float32)
            idx = np.nonzero(vt)[0]; c = cen[lab[idx]]
            co[idx] = c + (co[idx] - c) * sc
    loop_mask = np.repeat(keep, lt)
    lvk = lv[loop_mask]
    used = np.unique(lvk); remap = np.full(V, -1, np.int32); remap[used] = np.arange(len(used), dtype=np.int32)
    nm = bpy.data.meshes.new(me.name + '_thin')
    nm.vertices.add(len(used)); nm.vertices.foreach_set('co', co[used].ravel())
    nm.loops.add(len(lvk)); nm.loops.foreach_set('vertex_index', remap[lvk])
    ltk = lt[keep]; lsk = np.concatenate([[0], np.cumsum(ltk)[:-1]]).astype(np.int32)
    nm.polygons.add(int(keep.sum())); nm.polygons.foreach_set('loop_start', lsk)
    nm.polygons.foreach_set('material_index', fm[keep])
    for uvl in me.uv_layers:
        d = np.empty(Lc * 2, np.float32); uvl.data.foreach_get('uv', d)
        nl = nm.uv_layers.new(name=uvl.name); nl.data.foreach_set('uv', d.reshape(-1, 2)[loop_mask].ravel())
    for m in me.materials: nm.materials.append(m)
    nm.update(calc_edges=True); nm.validate(clean_customdata=False)
    nm.polygons.foreach_set('use_smooth', np.ones(len(nm.polygons), bool))
    o.data = nm
    bpy.data.meshes.remove(me)
SPLIT = {'grass_a', 'grass_b', 'fern', 'shrub', 'rocks_moss'}
def export_split(name, li, tex, lod):
    objs = [o for o in bpy.data.objects if o.type == 'MESH']
    total = 0
    for o in objs:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        r = rule(lod, o.data.materials[0].name if o.data.materials else '')[2]
        if r < 1:
            m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='dec')
        vs = [v.co.copy() for v in o.data.vertices]; zmin = min(v.z for v in vs)
        cx = sum(v.x for v in vs) / len(vs); cy = sum(v.y for v in vs) / len(vs)
        for v in o.data.vertices: v.co -= mathutils.Vector((cx, cy, zmin))
        o.location = (0, 0, 0)
        total += sum(len(p.vertices) - 2 for p in o.data.polygons)
    for img in bpy.data.images:
        if img.size[0] > tex: img.scale(tex, tex * img.size[1] // img.size[0])
    out = os.path.join(out_root, f'{name}_lod{li}.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=82, export_yup=True, export_animations=False)
    print('OUT', name, li, 'split', len(objs), 'tris', total, os.path.getsize(out) // 1024, 'KB')
for name, (src, lods, tex) in CFG.items():
    if only and name not in only: continue
    if name in SPLIT:
        for li, lod in enumerate(lods): load(src); export_split(name, li, tex, lod)
        continue
    for li, lod in enumerate(lods):
        load(src)
        objs = [o for o in bpy.data.objects if o.type == 'MESH']
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        if len(objs) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        mats = [m.name for m in o.data.materials]
        before = len(o.data.polygons)
        # thin/scale material groups
        if any(rule(lod, mn)[0] < 1 or rule(lod, mn)[1] != 1 for mn in mats): thin_rebuild(o, lod)
        # per-material decimation: separate by material, decimate, rejoin
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
        parts = [p for p in bpy.data.objects if p.type == 'MESH']
        for p in parts:
            mn = p.data.materials[0].name if p.data.materials else ''
            r = rule(lod, mn)[2]
            if r < 1:
                m = p.modifiers.new('dec', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True
                bpy.context.view_layer.objects.active = p
                bpy.ops.object.modifier_apply(modifier='dec')
        bpy.ops.object.select_all(action='DESELECT')
        for p in parts: p.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        if len(parts) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; o.name = name
        # origin: base centre (xy centre of the lowest 5% of verts), z = min
        vs = [v.co.copy() for v in o.data.vertices]
        zmin = min(v.z for v in vs); zmax = max(v.z for v in vs)
        low = [v for v in vs if v.z < zmin + 0.05 * (zmax - zmin) + 0.02]
        cx = sum(v.x for v in low) / len(low); cy = sum(v.y for v in low) / len(low)
        for v in o.data.vertices: v.co -= mathutils.Vector((cx, cy, zmin))
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        for img in bpy.data.images:
            if img.size[0] > tex: img.scale(tex, tex * img.size[1] // img.size[0])
        out = os.path.join(out_root, f'{name}_lod{li}.glb')
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=82, export_apply=True, export_yup=True, export_animations=False, export_materials='EXPORT')
        print('OUT', name, li, 'faces', before, '->tris', tris, 'size', round(zmax - zmin, 2), os.path.getsize(out) // 1024, 'KB')
