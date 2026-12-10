# Headless Blender: PBR maps and a Substance-style bake for a model already
# cut to its levels (blender-lods.py or blender-anim.py), free, from what the
# model already has. The levels share one UV layout (blender-lods.py only
# collapses edges), so one set of maps serves them all.
#
# - normals: lod1 gets the full shape (lod0) baked onto it (tangent space),
#   so a cut level keeps the relief it lost; every level also gets fine
#   detail read from the albedo (darker = deeper), gently, since a picture's
#   shading is not a height;
# - from the full Meshy mesh (dl/<id>/model/meshy.glb, or the rig a walking
#   person was cut from), Cycles emission bakes of: ambient occlusion (many
#   rays), cavity (occlusion within ~1% of the model: creases, joints, folds),
#   thickness (rays cast inward: thin cloth and leaves) and curvature (a
#   bevel's normal against the true one, pointiness for convex or concave);
# - ground contact, on lod0 standing on a plane: the lower parts darken where
#   they meet the ground (occlusion with the plane over occlusion without);
# - roughness: read from the albedo (saturated dark cloth and bright plaster
#   rough, smooth tones less), worn edges smoother, crevices rougher, or
#   polished metal where the config says so.
#
# Composited for three.js, which puts an occlusion map on the indirect light
# only (in sunlight it barely shows):
# - lod0_bake.png: R the factor the albedo is multiplied by (about half of
#   the occlusion, contact and cavity, so creases and the foot of a wall
#   darken in direct sun too), G the lightening of worn convex edges (×0.25);
#   the importer applies it to every level's colour (lod2 too);
# - lod<i>_orm.png: R the rest of the occlusion (the albedo's share divided
#   out, so the indirect light still gets all of it), G roughness, B metal,
#   as glTF reads them.
# bake_<map>.png keep each raw map to look at (thickness has no slot in
# glTF's ORM: kept for a translucency term later).
#
# Levels are not exported again, so a person's skin and bones stay as they
# are; the GLBs in the work folder are never changed (running it twice
# doesn't darken twice).
#
# Run: Blender -b --factory-startup -P blender-pbr.py -- '<json config>'
#   {"dir": ".../models/<id>", "sizes": [1024, 512, 0], "normalLevels": [1, 2],
#    "metal": false, "detail": 1.0, "sources": [".../meshy.glb"],
#    "stone": false, "animated": false, "aoSamples": 24}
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

S = max(sizes)
# The bakes' own size: the colour picture's, up to 2048 (the great buildings).
B = int(min(2048, max(S, albedo_img.size[0])))
SAMPLES = int(cfg.get("aoSamples", 16))
sc.world = sc.world or bpy.data.worlds.new("w")


def emit_bake(obj, name, size, build):
    """Bakes an emission shader made by `build(nodes, links)` (it returns the
    colour socket) into a new image in obj's UVs, on every material slot.
    Returns its pixels: alpha 1 where the UV islands are (margin included)."""
    if not obj.material_slots:
        obj.data.materials.append(bpy.data.materials.new("blank"))
    old = [s.material for s in obj.material_slots]
    for i, slot in enumerate(obj.material_slots):
        m = bpy.data.materials.new(f"{name}{i}")
        m.use_nodes = True
        nt = m.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(build(nt.nodes, nt.links), em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
        slot.material = m
    img = bake_target(obj, name, size)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="EMIT", margin=8, use_clear=False)
    px = pixels(img)
    for slot, m in zip(obj.material_slots, old):
        slot.material = m
    return px


def ao_node(nodes, dist, inside=False, local=True, links=None):
    """Occlusion within `dist`. With `links`, of both sides of the surface,
    keeping the more open one: Meshy's shells have faces whose normals point
    inward, and the two sides of a thin sheet share their texels, so the
    side that matters is the one that sees the sky."""
    def one(normal=None):
        n = nodes.new("ShaderNodeAmbientOcclusion")
        n.samples = SAMPLES
        n.inside = inside
        n.only_local = local
        n.inputs["Distance"].default_value = dist
        if normal is not None:
            links.new(normal, n.inputs["Normal"])
        return n.outputs["AO"]
    if links is None:
        return one()
    geo = nodes.new("ShaderNodeNewGeometry")
    flip = nodes.new("ShaderNodeVectorMath")
    flip.operation = "SCALE"
    flip.inputs["Scale"].default_value = -1.0
    links.new(geo.outputs["Normal"], flip.inputs[0])
    mx = nodes.new("ShaderNodeMath")
    mx.operation = "MAXIMUM"
    links.new(one(geo.outputs["Normal"]), mx.inputs[0])
    links.new(one(flip.outputs["Vector"]), mx.inputs[1])
    return mx.outputs["Value"]


def rgb(nodes, links, r, g, b):
    c = nodes.new("ShaderNodeCombineColor")
    for k, src in enumerate((r, g, b)):
        if isinstance(src, float):
            c.inputs[k].default_value = src
        else:
            links.new(src, c.inputs[k])
    return c.outputs["Color"]


# 1. Ground contact, on lod0 as it stands (feet at 0, Blender's z up): the
#    occlusion with a ground plane over the occlusion without, at one reach.
sc.cycles.samples = 2
reach = float(np.clip(0.25 * ext[2], 0.25, 2.5))
bpy.ops.mesh.primitive_plane_add(size=size_m * 6 + 10, location=(0, 0, -0.002))
plane = bpy.context.active_object
px = emit_bake(lod0, "contact", B, lambda nodes, links: rgb(nodes, links, ao_node(nodes, reach, local=False, links=links), ao_node(nodes, reach, local=True, links=links), 0.0))
bpy.data.objects.remove(plane, do_unlink=True)
cover = (px[:, :, 3] > 0.5).astype(np.float32)
contact = np.where(cover > 0, np.clip(px[:, :, 0] / np.maximum(px[:, :, 1], 1e-3), 0, 1), 1.0)
tick("contact")


# 2. The full Meshy mesh, which shares lod0's UV layout (blender-lods.py only
#    collapses edges): the first source whose colour picture is lod0's (tone
#    aside: a retexture was brought to the old tone). A walking person may
#    have been cut from its rig; failing all, lod0 itself.
def lum64(img):
    a = pixels(img)[:, :, :3] @ np.array([0.299, 0.587, 0.114], np.float32)
    a = resize(a[:, :, None], 64)[:, :, 0]
    return (a - a.mean()) / max(1e-4, float(a.std()))


ref = lum64(albedo_img)
hi, hi_name = None, "lod0"
for src in cfg.get("sources", []):
    if not os.path.exists(src):
        continue
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=src)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH" and o.data.uv_layers]
    for o in meshes:
        mw = o.matrix_world.copy()
        for m in list(o.modifiers):
            o.modifiers.remove(m)
        o.parent = None
        o.matrix_world = mw
    for o in new:
        if o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    if not meshes:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    cand = meshes[0]
    im = albedo_of(cand)
    corr = float((lum64(im) * ref).mean()) if im is not None else 0.0
    print("SOURCE", src.split("/dl/")[-1], len(cand.data.polygons), round(corr, 3))
    if corr > 0.85:
        hi, hi_name = cand, src.split("/dl/")[-1]
        break
    bpy.data.objects.remove(cand, do_unlink=True)
if hi is None:
    hi = lod0
bpy.ops.object.select_all(action="DESELECT")
hi.select_set(True)
bpy.context.view_layer.objects.active = hi
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
hext = float(max(np.ptp(np.array([v.co[:] for v in hi.data.vertices]), axis=0)))
# Only the full mesh in the rays (lod0 lies within a centimetre of it).
lod0.hide_render = hi is not lod0
tick("load full")

# 3. Occlusion (wide: 10% of the model), cavity (about 1%: creases, joints,
#    the folds of cloth) and thickness (rays cast inward, 5%: thin is dark).
#    Few passes of many rays each: the result is blurred a little anyway.
sc.cycles.samples = 4
px = emit_bake(hi, "occl", B, lambda nodes, links: rgb(nodes, links, ao_node(nodes, 0.10 * hext, links=links), ao_node(nodes, 0.012 * hext, links=links), ao_node(nodes, 0.05 * hext, inside=True)))
hcover = (px[:, :, 3] > 0.5).astype(np.float32)
cover = np.maximum(cover, hcover)
ao_raw = np.where(hcover > 0, px[:, :, 0], 1.0)
cav_raw = np.where(hcover > 0, px[:, :, 1], 1.0)
thick = np.where(hcover > 0, px[:, :, 2], 1.0)
tick("occlusion")


# 4. Curvature: a bevel's normal against the true normal is ~0 on flat parts
#    and grows on edges; pointiness tells convex (above half) from concave.
def curv(nodes, links):
    bev = nodes.new("ShaderNodeBevel")
    bev.samples = 8
    bev.inputs["Radius"].default_value = 0.006 * hext
    geo = nodes.new("ShaderNodeNewGeometry")
    dot = nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    links.new(bev.outputs["Normal"], dot.inputs[0])
    links.new(geo.outputs["True Normal"], dot.inputs[1])
    edge = nodes.new("ShaderNodeMath")
    edge.operation = "SUBTRACT"
    edge.inputs[0].default_value = 1.0
    links.new(dot.outputs["Value"], edge.inputs[1])
    return rgb(nodes, links, edge.outputs["Value"], geo.outputs["Pointiness"], 0.0)


sc.cycles.samples = 4
px = emit_bake(hi, "curv", B, curv)
edge = np.where(hcover > 0, np.clip(px[:, :, 0] * 6, 0, 1), 0.0)
point = np.where(hcover > 0, px[:, :, 1], 0.5)
tick("curvature")
if hi is not lod0:
    bpy.data.objects.remove(hi, do_unlink=True)
lod0.hide_render = False

# 5. Composite. Bakes are a little noisy; the albedo already carries some
#    shading of its own, so the strengths stay restrained.
ao_s = np.where(cover > 0, blur(ao_raw, 1), 1.0)
cav_s = np.where(cover > 0, blur(cav_raw, 1), 1.0)
edge = blur(edge, 1)
# Convex: an edge that is not a crease (cavity open, pointiness over half).
convex = np.clip(edge * np.clip((cav_s - 0.8) / 0.15, 0, 1) * np.clip((point - 0.47) * 20, 0, 1), 0, 1)
occl = ao_s * contact
# Thin parts (cloth, ears, leaves) let some light through. Not on buildings:
# Meshy builds them as shells, thin everywhere.
if not cfg.get("stone"):
    occl = occl + (1 - occl) * 0.3 * (1 - thick)
# Under half of the occlusion and about half of the cavity into the albedo,
# so creases and the foot of a wall darken in direct sun too; less for
# walking people, whose creases are those of the bind pose.
animated = bool(cfg.get("animated"))
k_ao, k_cav = (0.25, 0.3) if animated else (0.4, 0.5)
fa = np.where(cover > 0, (1 - k_ao * (1 - occl)) * (1 - k_cav * (1 - cav_s)), 1.0)
# Worn convex edges a little lighter (stone: clearly; cloth and skin: barely).
brighten = np.where(cover > 0, convex * (0.12 if cfg.get("stone") else 0.04), 0.0)
save("lod0_bake.png", np.stack([fa, brighten / 0.25, np.zeros_like(fa)], axis=2))
for name, m in (("ao", ao_raw), ("cavity", cav_raw), ("thickness", thick), ("curvature", 0.5 + 0.5 * convex - 0.5 * edge * (1 - convex)), ("contact", contact)):
    save(f"bake_{name}.png", np.repeat(m[:, :, None], 3, axis=2))
mean_fa = float((fa * cover).sum() / max(1.0, cover.sum()))
# The rest of the occlusion goes to the ORM, which three puts on the indirect
# light only: albedo share × ORM = all of it there.
ao_full = np.where(cover > 0, np.clip(occl / np.maximum(1 - k_ao * (1 - occl), 1e-3), 0, 1), 1.0)
# From here on, at the levels' sizes.
cover = (resize(cover[:, :, None], S)[:, :, 0] > 0.5).astype(np.float32)
ao = resize(ao_full[:, :, None], S)[:, :, 0]
convex_S = resize(convex[:, :, None], S)[:, :, 0]
cav_S = resize(cav_s[:, :, None], S)[:, :, 0]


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
# Worn convex edges a little smoother, crevices (where dust sits) rougher.
if not metal:
    rough = np.clip(rough - 0.08 * convex_S + 0.06 * (1 - cav_S), 0.45, 0.97)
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

print("PBR", json.dumps({"levels": results, "metal": metal, "size_m": round(size_m, 2), "meanRough": round(mean_rough, 3), "bake": B, "source": hi_name, "meanAlbedoFactor": round(mean_fa, 3), "seconds": round(time.time() - T0, 1)}))
