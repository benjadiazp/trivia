# Headless Blender pipeline: Meshy GLB -> real-scale, Y-up, base-centred model with 3 LODs + preview.
# Run: Blender -b --factory-startup -P process.py -- '<json config>'
import bpy, sys, json, math, os
import numpy as np
from mathutils import Matrix, Vector

cfg = json.loads(sys.argv[sys.argv.index("--") + 1])
src, out = cfg["src"], cfg["out"]
os.makedirs(out, exist_ok=True)
lod_tris = cfg.get("lodTris", [15000, 4000, 800])
tex_sizes = cfg.get("texSizes", [1024, 512, 256])

# Empty scene.
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
# Bake parents/transforms into the meshes, then drop empties.
for o in meshes:
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
for o in list(bpy.context.scene.objects):
    if o.type != "MESH":
        bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action="DESELECT")
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
obj.name = cfg["id"]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

def verts():
    v = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3)

def apply_rot_z(deg):
    obj.data.transform(Matrix.Rotation(math.radians(deg), 4, "Z"))

# Optional fix of a model that is not standing up (rotation about X/Y, degrees).
for ax in ("X", "Y"):
    d = cfg.get("tilt" + ax)
    if d:
        obj.data.transform(Matrix.Rotation(math.radians(d), 4, ax))

# Yaw: square the footprint to the axes (min-area bounding rectangle), so a
# three-quarter generation ends up facing straight along an axis.
if cfg.get("autoYaw", True):
    v = verts()
    # yawZmax: only use the lower part (e.g. a hull) so masts and rigging don't skew the footprint.
    if cfg.get("yawZmax"):
        z0, z1 = v[:, 2].min(), v[:, 2].max()
        v = v[v[:, 2] < z0 + cfg["yawZmax"] * (z1 - z0)]
    v = v[:, :2]
    if len(v) > 30000:
        v = v[np.random.default_rng(0).choice(len(v), 30000, replace=False)]
    best = (1e18, 0.0)
    for a in np.arange(-45, 45, 0.5):
        r = math.radians(a)
        c, s = math.cos(r), math.sin(r)
        x = v[:, 0] * c - v[:, 1] * s
        y = v[:, 0] * s + v[:, 1] * c
        area = (x.max() - x.min()) * (y.max() - y.min())
        if area < best[0]:
            best = (area, a)
    apply_rot_z(best[1])
# longAxis: "depth" puts the long side front-to-back (Blender Y = glTF Z), "width" across (X).
la = cfg.get("longAxis")
if la:
    v = verts()
    if cfg.get("yawZmax"):
        z0, z1 = v[:, 2].min(), v[:, 2].max()
        v = v[v[:, 2] < z0 + cfg["yawZmax"] * (z1 - z0)]
    ex, ey = np.ptp(v[:, 0]), np.ptp(v[:, 1])
    if (la == "depth" and ex > ey) or (la == "width" and ey > ex):
        apply_rot_z(90)
apply_rot_z(cfg.get("yaw", 0))  # 180 flips the front.

# Tileable pieces: cut both X ends flat (fraction of the length) and cap the holes.
if cfg.get("trimX"):
    import bmesh
    v = verts()
    x0, x1 = v[:, 0].min(), v[:, 0].max()
    f = cfg["trimX"] * (x1 - x0)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for co, no in (((x0 + f, 0, 0), (-1, 0, 0)), ((x1 - f, 0, 0), (1, 0, 0))):
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
        edges = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bm.to_mesh(obj.data)
    bm.free()

# Generated ground slabs/shadows: cut away everything below a fraction of the height.
if cfg.get("trimBottom"):
    import bmesh
    v = verts()
    z0, z1 = v[:, 2].min(), v[:, 2].max()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z0 + cfg["trimBottom"] * (z1 - z0)),
                               plane_no=(0, 0, -1), clear_outer=True)
    bm.to_mesh(obj.data)
    bm.free()

# Scale to real metres.
v = verts()
ext = np.ptp(v, axis=0)  # Blender X (width), Y (depth), Z (height)
if "dims" in cfg:  # non-uniform: [w, h, d] in glTF terms
    w, h, d = cfg["dims"]
    S = Matrix.Diagonal((w / ext[0], d / ext[1], h / ext[2], 1))
else:
    key, val = cfg["size"]  # ["height"|"length"|"width"|"depth", metres]
    cur = {"height": ext[2], "length": max(ext[0], ext[1]), "width": ext[0], "depth": ext[1]}[key]
    S = Matrix.Scale(val / cur, 4)
obj.data.transform(S)
v = verts()
mn, mx = v.min(0), v.max(0)
obj.data.transform(Matrix.Translation(Vector((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]))))
obj.data.update()

# A new version of a model already in the app (a Meshy retexture, which may
# come back turned): face it like the old one ("matchTo": the old lod0.glb),
# trying the four quarter turns and keeping the one whose surface lies
# closest to the old; with "matchTone", its colour is scaled per channel to
# the old picture's mean tone (a retexture tends to come back whiter).
ref_img_mean = None
if cfg.get("matchTo"):
    from mathutils.kdtree import KDTree
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=cfg["matchTo"])
    ref_objs = [o for o in bpy.data.objects if o not in before]
    pts = []
    for o in ref_objs:
        if o.type == "MESH":
            mw = o.matrix_world
            pts += [mw @ v.co for v in o.data.vertices]
            for m in o.data.materials:
                for n in (m.node_tree.nodes if m and m.use_nodes else []):
                    if n.type == "TEX_IMAGE" and n.image and ref_img_mean is None:
                        b = next((x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"), None)
                        if b and any(l.from_node == n for l in b.inputs["Base Color"].links):
                            a = np.empty(n.image.size[0] * n.image.size[1] * 4, np.float32)
                            n.image.pixels.foreach_get(a)
                            a = a.reshape(-1, 4)[:, :3]
                            a = a[a.mean(axis=1) > 0.03]
                            ref_img_mean = a.mean(axis=0)
    for o in ref_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    rng = np.random.default_rng(0)
    pts = np.array([p[:] for p in pts])
    tree = KDTree(len(pts))
    for i, p in enumerate(pts):
        tree.insert(p, i)
    tree.balance()
    v = verts()
    sample = v[rng.choice(len(v), min(4000, len(v)), replace=False)]
    best = (1e18, 0)
    for k in range(4):
        r = math.radians(90 * k)
        c, s = math.cos(r), math.sin(r)
        x = sample[:, 0] * c - sample[:, 1] * s
        y = sample[:, 0] * s + sample[:, 1] * c
        q = np.stack([x, y, sample[:, 2]], 1)
        # Both centred on their footprints, feet on the ground.
        q -= [(q[:, 0].min() + q[:, 0].max()) / 2, (q[:, 1].min() + q[:, 1].max()) / 2, q[:, 2].min()]
        dist = sum(tree.find(p)[2] for p in q) / len(q)
        print("TURN", 90 * k, round(dist, 3))
        if dist < best[0]:
            best = (dist, k)
    obj.data.transform(Matrix.Rotation(math.radians(90 * best[1]), 4, "Z"))
    v = verts()
    mn, mx = v.min(0), v.max(0)
    obj.data.transform(Matrix.Translation(Vector((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]))))
    obj.data.update()
    print("MATCH", json.dumps({"turn": 90 * best[1], "meanDist": round(best[0], 3)}))

if cfg.get("matchTone") and ref_img_mean is not None:
    for m in obj.data.materials:
        b = next((x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"), None) if m and m.use_nodes else None
        link = b.inputs["Base Color"].links[0] if b and b.inputs["Base Color"].is_linked else None
        if not link or link.from_node.type != "TEX_IMAGE":
            continue
        img = link.from_node.image
        a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
        img.pixels.foreach_get(a)
        a = a.reshape(-1, 4)
        rgb = a[:, :3]
        mean = rgb[rgb.mean(axis=1) > 0.03].mean(axis=0)
        gain = np.clip(ref_img_mean / np.maximum(mean, 1e-3), 0.6, 1.5)
        a[:, :3] = np.clip(rgb * gain, 0, 1)
        img.pixels.foreach_set(a.ravel())
        img.update()
        # The exporter reads the packed file, not the pixels: pack the edit.
        img.pack()
        print("TONE", json.dumps({"from": [round(float(x), 3) for x in mean], "to": [round(float(x), 3) for x in ref_img_mean], "gain": [round(float(x), 3) for x in gain]}))

# Materials: dielectric unless the config marks the model as metal; sensible roughness.
keep_metal = cfg.get("keepMetal", False)
for m in obj.data.materials:
    if not m or not m.use_nodes:
        continue
    b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not b:
        continue
    for inp_name in ("Metallic", "Roughness"):
        inp = b.inputs[inp_name]
        linked = inp.is_linked
        if inp_name == "Metallic" and not keep_metal:
            for l in list(inp.links):
                m.node_tree.links.remove(l)
            inp.default_value = 0.0
        if inp_name == "Metallic" and "metallic" in cfg and not inp.is_linked:
            inp.default_value = cfg["metallic"]  # a prop that is all copper
        if inp_name == "Roughness" and not linked:
            inp.default_value = cfg.get("roughness", 0.8)
    m.use_backface_culling = False

def tri_count(o):
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    e.to_mesh_clear()
    return n

base_tris = tri_count(obj)
img_cache = {}

def scaled(img, size):
    k = (img.name, size)
    if k in img_cache:
        return img_cache[k]
    c = img.copy()
    c.name = f"{img.name}_{size}"
    w, h = img.size
    f = size / max(w, h)
    if f < 1:
        c.scale(max(1, round(w * f)), max(1, round(h * f)))
    img_cache[k] = c
    return c

stats = {"tris": [], "bytes": [], "baseTris": base_tris}
for i, (target, tsz) in enumerate(zip(lod_tris, tex_sizes)):
    lod = obj.copy()
    lod.data = obj.data.copy()
    lod.name = f"{cfg['id']}_lod{i}"
    bpy.context.scene.collection.objects.link(lod)
    if base_tris > target:
        mod = lod.modifiers.new("dec", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = target / base_tris
        mod.use_collapse_triangulate = True
    for si, m in enumerate(lod.data.materials):
        if not m:
            continue
        mc = m.copy()
        mc.name = f"{m.name}_lod{i}"
        for n in mc.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                n.image = scaled(n.image, tsz)
        lod.data.materials[si] = mc
    bpy.ops.object.select_all(action="DESELECT")
    lod.select_set(True)
    bpy.context.view_layer.objects.active = lod
    path = os.path.join(out, f"lod{i}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True,
        export_apply=True, export_texcoords=True, export_normals=True, export_materials="EXPORT",
        export_image_format=cfg.get("imageFormat", "JPEG"), export_jpeg_quality=85,
        export_image_quality=85, export_animations=False, export_cameras=False, export_lights=False,
        export_extras=False,
    )
    stats["tris"].append(tri_count(lod))
    stats["bytes"].append(os.path.getsize(path))
    lod.hide_render = i != 0
    lod.hide_set(i != 0)
obj.hide_render = True
obj.hide_set(True)

# Preview: front three-quarter (front = glTF +Z = Blender -Y), textured workbench render.
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"
sc.display.shading.color_type = "TEXTURE"
sc.display.shading.show_cavity = False
sc.render.resolution_x = sc.render.resolution_y = cfg.get("previewSize", 512)
sc.render.image_settings.file_format = "JPEG"
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.color = (0.9, 0.9, 0.9)
v = verts()
mn, mx = v.min(0), v.max(0)
ctr = Vector(((mn + mx) / 2).tolist())
rad = float(np.linalg.norm(mx - mn)) / 2
cam_data = bpy.data.cameras.new("cam")
cam_data.lens = 50
cam = bpy.data.objects.new("cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
views = cfg.get("views", {"preview": (35, 20)})
for name, (az, el) in views.items():
    az, el = math.radians(az), math.radians(el)
    d = rad / math.sin(math.radians(18)) * 1.05
    dirv = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    cam.location = ctr + dirv * d
    cam.rotation_euler = (ctr - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam_data.clip_end = d * 4
    sc.render.filepath = os.path.join(out, f"{name}.jpg")
    bpy.ops.render.render(write_still=True)

ext = (mx - mn)
stats["meters"] = [round(float(ext[0]), 3), round(float(ext[2]), 3), round(float(ext[1]), 3)]
json.dump(stats, open(os.path.join(out, "stats.json"), "w"))
print("STATS", json.dumps(stats))
