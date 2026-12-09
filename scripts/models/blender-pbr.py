# Headless Blender: PBR maps for a model already cut to its levels
# (blender-lods.py or blender-anim.py), free, from what the model already has:
#
# - normals: lod1 and lod2 get the full Meshy mesh's shape (lod0) baked onto
#   them (tangent space), so a cut level keeps the relief it lost; every level
#   also gets fine detail read from the albedo (darker = deeper), gently,
#   since a picture's shading is not a height;
# - roughness: read from the albedo (saturated dark cloth and bright plaster
#   rough, smooth tones less), or polished metal where the config says so;
# - occlusion: baked from the geometry of lod0 (Cycles), shared by the levels
#   (they share the UV layout: blender-lods.py only collapses edges).
#
# Writes <dir>/lod<i>_normal.png and <dir>/lod<i>_orm.png (R occlusion,
# G roughness, B metal, as glTF reads them); scripts/import-models.mjs puts
# them in the levels' GLBs. Levels are not exported again, so a person's
# skin and bones stay as they are.
#
# Run: Blender -b --factory-startup -P blender-pbr.py -- '<json config>'
#   {"dir": ".../models/<id>", "sizes": [1024, 512, 0], "normalLevels": [1, 2],
#    "metal": false, "detail": 1.0}
import bpy, sys, json, os, math, time
T0 = time.time()
def tick(what):
    print("TIME", what, round(time.time() - T0, 1))
import numpy as np

cfg = json.loads(sys.argv[sys.argv.index("--") + 1])
d = cfg["dir"]
sizes = cfg.get("sizes", [1024, 512, 0])
levels = [i for i in range(3) if sizes[i] > 0]
metal = cfg.get("metal", False)
detail = cfg.get("detail", 1.0)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

sc = bpy.context.scene
sc.render.engine = "CYCLES"
if cfg.get("device") == "GPU":
    # Metal compiles its kernels first (a minute or more): worth it only for big bakes.
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for dev in prefs.devices:
            dev.use = True
        sc.cycles.device = "GPU"
    except Exception as e:
        print("cpu bake", e)
sc.cycles.samples = 24
sc.cycles.use_denoising = False


def load(level):
    """A level as one mesh object, as stored (no armature: the bind pose)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(d, f"lod{level}.glb"))
    new = [o for o in bpy.data.objects if o not in before]
    # Not the bones' display shapes (an icosphere comes with a skinned model).
    meshes = [o for o in new if o.type == "MESH" and o.data.uv_layers and any(o.data.materials)]
    for o in meshes:
        mw = o.matrix_world.copy()
        for m in list(o.modifiers):
            o.modifiers.remove(m)
        o.parent = None
        o.matrix_world = mw
    for o in new:
        if o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = meshes[0]
    print("LEVEL", level, obj.name, len(obj.data.polygons), [m.name for m in obj.data.materials if m])
    obj.name = f"lod{level}"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def albedo_of(obj):
    for m in obj.data.materials:
        if not m or not m.use_nodes:
            continue
        b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if b and b.inputs["Base Color"].is_linked:
            n = b.inputs["Base Color"].links[0].from_node
            if n.type == "TEX_IMAGE" and n.image:
                return n.image
    # A skinned level comes in with its picture not wired to the colour.
    for m in obj.data.materials:
        for n in m.node_tree.nodes if m and m.use_nodes else []:
            if n.type == "TEX_IMAGE" and n.image:
                return n.image
    return None


def pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def resize(a, size):
    """Box-filter (down) or nearest (up) resize of an HxWxC array to size×size."""
    h, w = a.shape[:2]
    if h == size and w == size:
        return a
    if h % size == 0 and w % size == 0:
        f = h // size
        return a.reshape(size, f, size, f, -1).mean(axis=(1, 3))
    ys = (np.arange(size) * h / size).astype(int)
    xs = (np.arange(size) * w / size).astype(int)
    return a[ys][:, xs]


def blur(a, r):
    """Separable box blur, twice, edges clamped."""
    for _ in range(2):
        for axis in (0, 1):
            p = np.pad(a, [(r, r) if i == axis else (0, 0) for i in range(a.ndim)], mode="edge")
            c = np.cumsum(p, axis=axis, dtype=np.float64)
            c = np.insert(c, 0, 0, axis=axis)
            n = a.shape[axis]
            hi = np.take(c, np.arange(2 * r + 1, n + 2 * r + 1), axis=axis)
            lo = np.take(c, np.arange(0, n), axis=axis)
            a = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return a


def save(name, rgb):
    """Writes an HxWx3 array in 0..1 as an 8-bit PNG (rows bottom-up, as Blender stores them)."""
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color"
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1), np.float32)], axis=2)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.filepath_raw = os.path.join(d, name)
    img.file_format = "PNG"
    img.save()


def bake_target(obj, name, size):
    """A new image, the active texture node of every material of obj, for a
    bake. It starts transparent: the bake makes the pixels it covers opaque,
    so its alpha says where the UV islands are."""
    img = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.zeros(size * size * 4, np.float32))
    for m in obj.data.materials:
        if not m:
            continue
        m.use_nodes = True
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
    return img


lod0 = load(0)
albedo_img = albedo_of(lod0)
if albedo_img is None:
    print("NOALBEDO")
    sys.exit(0)
albedo = pixels(albedo_img)[:, :, :3]
ext = np.ptp(np.array([v.co[:] for v in lod0.data.vertices]), axis=0)
size_m = float(max(ext))

# Occlusion from the geometry, on lod0 at the largest size asked for.
S = max(sizes)
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.light_settings.distance = max(0.05, 0.12 * size_m)
ao_img = bake_target(lod0, "ao", S)
bpy.ops.object.select_all(action="DESELECT")
lod0.select_set(True)
bpy.context.view_layer.objects.active = lod0
bpy.ops.object.bake(type="AO", margin=8, use_clear=False)
px = pixels(ao_img)
# Where the UV islands are (the bake's margin included), and inside them
# away from their edges, where a picture's neighbours are its own.
cover = (px[:, :, 3] > 0.5).astype(np.float32)
tick("ao")
# Soften: bakes are a little noisy at few samples, and the albedo often
# already carries some shading. Outside the islands nothing is occluded.
ao = np.where(cover > 0, 1 - (1 - blur(px[:, :, 0], 1)) * 0.8, 1.0)


def masks(size):
    """Coverage at a level's size, and its inside (zero near the edges)."""
    c = resize(cover[:, :, None], size)[:, :, 0]
    inner = np.clip((blur(c, 2) - 0.9) * 10, 0, 1) * (c > 0.5)
    return c, inner


# Roughness (and metal) from the albedo.
a = resize(albedo, S)
mx = a.max(axis=2)
mn = a.min(axis=2)
v = mx
s = (mx - mn) / np.maximum(mx, 1e-3)
lum = a @ np.array([0.299, 0.587, 0.114], np.float32)
_, innerS = masks(S)
contrast = np.abs(lum - blur(lum, 3)) * innerS
if metal:
    rough = np.clip(0.35 + 0.35 * (1 - v) + contrast, 0.25, 0.8)
    metalness = np.ones_like(rough)
else:
    rough = 0.8 + 0.12 * s * (1 - v) + 0.1 * np.clip((v - 0.7) / 0.25, 0, 1) - 0.08 * np.clip((0.3 - s) / 0.3, 0, 1) * np.clip(1 - np.abs(v - 0.5) * 3, 0, 1) + 0.6 * contrast
    rough = np.clip(rough, 0.5, 0.97)
    metalness = np.zeros_like(rough)
mean_rough = float((rough * cover).sum() / max(1.0, cover.sum()))
rough = np.where(cover > 0, rough, mean_rough)


def detail_normal(size, strength):
    """Fine relief from the albedo: a high-passed luminance taken as height,
    measured against the island's own pixels only, and none near its edges."""
    c, inner = masks(size)
    l = resize(albedo, size) @ np.array([0.299, 0.587, 0.114], np.float32)
    k = size / 1024
    r = max(1, round(6 * k))
    low = blur(l * c, r) / np.maximum(blur(c, r), 1e-3)
    h = (l - low) * inner
    h = blur(h, 1) if size >= 1024 else h
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5
    s_ = strength * 6 * detail * (1024 / max(size, 1)) ** 0.5
    return -gx * s_ * inner, -gy * s_ * inner


results = {}
for level in levels:
    size = sizes[level]
    nx, ny = detail_normal(size, 1.0 if level == 0 else 0.7)
    nz = np.ones_like(nx)
    if level in cfg.get("normalLevels", [1, 2]) and level > 0:
        low = load(level)
        img = bake_target(low, f"n{level}", size)
        bpy.ops.object.select_all(action="DESELECT")
        lod0.select_set(True)
        low.select_set(True)
        bpy.context.view_layer.objects.active = low
        # A short reach: the levels lie within a centimetre or two of the
        # full mesh, and a long one finds other layers (a mantle over a tunic).
        bpy.ops.object.bake(
            type="NORMAL", normal_space="TANGENT", use_selected_to_active=True,
            cage_extrusion=0.006 * size_m, max_ray_distance=0.015 * size_m, margin=0, use_clear=False,
        )
        px = pixels(img)
        b = px[:, :, :3] * 2 - 1
        tick("normal")
        # Trust the bake only where it covered and stays within ~55° of the
        # level's own normal; elsewhere it found the wrong surface: flat.
        ok = (px[:, :, 3] > 0.5) * np.clip((b[:, :, 2] - 0.5) / 0.15, 0, 1)
        # Fade it out near the UV islands' edges too (baked without a
        # margin, so the alpha is the islands themselves; outside them it
        # stays flat): the two sides of a seam are baked apart and their
        # tangents differ a little, which drew dark cracks.
        cov = (px[:, :, 3] > 0.5).astype(np.float32)
        r = max(1, round(2 * size / 512))
        edge = np.clip((blur(cov, r) - 0.9) / 0.1, 0, 1)
        ok = ok * edge * 0.8
        bx, by = b[:, :, 0] * ok, b[:, :, 1] * ok
        bz = np.sqrt(np.maximum(1e-4, 1 - bx * bx - by * by))
        # Whiteout blend of the shape and the detail (none at the edges either).
        nx, ny, nz = bx + nx * edge, by + ny * edge, bz
        bpy.data.objects.remove(low, do_unlink=True)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack([nx / l, ny / l, nz / l], axis=2) * 0.5 + 0.5
    save(f"lod{level}_normal.png", normal)
    orm = np.stack([resize(ao[:, :, None], size)[:, :, 0], resize(rough[:, :, None], size)[:, :, 0], resize(metalness[:, :, None], size)[:, :, 0]], axis=2)
    save(f"lod{level}_orm.png", orm)
    results[level] = size

print("PBR", json.dumps({"levels": results, "metal": metal, "size_m": round(size_m, 2), "meanRough": round(mean_rough, 3)}))
