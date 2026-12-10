# Headless Blender: a person rigged by Meshy, and its clips (walk, idle...),
# baked for the map's crowds.
#
# Hundreds of walkers can't each be a skinned mesh with its own skeleton, so
# the animation is baked into a small texture of bone matrices: for every
# frame of every clip, each bone's skinning matrix (3 rows of 4). The
# instanced shader in models.ts reads the 4 bones of each vertex from it, for
# the frame each copy is at. One texture drives all three levels of detail,
# and it is tiny next to a texture of every vertex's position per frame
# (28 bones x 3 texels per frame, against ~10,000 vertices per frame).
#
# Writes to <out>: lod0-2.glb (real size, Y up, feet at 0, facing +Z, with
# their skin: 4 bones and weights per vertex), anim.bin (half floats, RGBA:
# a row per frame, 3 texels per bone), anim.json (bones in the texture's
# order, and each clip's first row, frames, seconds and stride), stats.json
# and preview.jpg.
#
# Run: Blender -b --factory-startup -P blender-anim.py -- '<json config>'
#   {"id", "rig": rigged glb, "clips": {"walk": glb, "idle": glb, ...},
#    "out", "size": ["height", 1.75], "lodTris": [...], "texSizes": [...], "fps": 30}
import bpy, sys, json, math, os
import numpy as np
from mathutils import Matrix, Vector

cfg = json.loads(sys.argv[sys.argv.index("--") + 1])
out = cfg["out"]
os.makedirs(out, exist_ok=True)
FPS = cfg.get("fps", 30)
sc = bpy.context.scene

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)


def import_glb(path):
    before = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o.name not in before]


new = import_glb(cfg["rig"])
arm = next(o for o in new if o.type == "ARMATURE")
# The skinned body; Meshy's file also carries a stray marker mesh.
body = next(o for o in new if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers))
for o in new:
    if o not in (arm, body):
        bpy.data.objects.remove(o, do_unlink=True)
body.name = cfg["id"]


def stiffen_props():
    """
    A staff or a crook held in a hand is skinned by Meshy to the hand and to
    the leg beside it, so it bends as the legs move. A loose piece of the mesh
    (an island) that is long and thin and mostly weighted to a hand is bound
    to that forearm alone (the wrist turns a lot in some clips): it then
    swings with the arm, rigid. So is a broad piece (a soldier's shield, a
    jar) that is weighted almost wholly to one hand or forearm: as it falls
    it would otherwise fold with the wrist.
    """
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    co = np.array([v.co[:] for v in bm.verts])
    # glTF splits vertices at seams: join them by position first.
    first = {}
    rep = np.array([first.setdefault(tuple(c), i) for i, c in enumerate(np.round(co, 5))])
    parent = np.arange(len(co))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for e in bm.edges:
        a, b = find(rep[e.verts[0].index]), find(rep[e.verts[1].index])
        if a != b:
            parent[a] = b
    bm.free()
    roots = np.array([find(rep[i]) for i in range(len(co))])
    names = {g.index: g.name for g in body.vertex_groups}
    for r in np.unique(roots):
        idx = np.where(roots == r)[0]
        ext = np.sort(np.ptp(co[idx], axis=0))
        if len(idx) < 20 or ext[2] < 0.3:
            continue
        long = ext[2] >= 3 * ext[1]
        w = {}
        for i in idx:
            for g in body.data.vertices[i].groups:
                w[names[g.group]] = w.get(names[g.group], 0) + g.weight
        top, share = max(w.items(), key=lambda x: x[1])
        share /= len(idx)
        if long:
            # Meshy spreads a spear's weight over the hand, a foot and the
            # head: the hand needs only to lead.
            if not top.endswith("Hand") or share < 0.25:
                continue
            # A sleeved forearm is long and thin too, but carries the upper
            # arm's weight near the elbow; a held thing doesn't.
            if w.get(top.replace("Hand", "Arm"), 0) / len(idx) > 0.12:
                continue
        else:
            # A broad piece: most of its weight on one hand and its forearm.
            side = top.replace("ForeArm", "").replace("Hand", "")
            arm_share = (w.get(f"{side}Hand", 0) + w.get(f"{side}ForeArm", 0)) / len(idx)
            if not top.endswith(("Hand", "ForeArm")) or arm_share < 0.6:
                continue
        top = top.replace("Hand", "ForeArm") if top.replace("Hand", "ForeArm") in body.vertex_groups else top
        hand = body.vertex_groups[top]
        ids = [int(i) for i in idx]
        for g in body.vertex_groups:
            g.remove(ids)
        hand.add(ids, 1.0, "REPLACE")
        print(f"PROP {len(ids)} vertices, {ext[2]:.2f} m long, bound to {top}")
        if cfg.get("propUpright") and long:
            upright(ids, top)


def upright(ids, forearm):
    """
    A model made in an A-pose holds its staff upright with the arm out; once
    the arm hangs down (walking, standing) the staff would lean as far. It is
    turned in the rest mesh about the wrist by the turn that brings the
    forearm straight down, undone: upright again when the arm hangs.
    """
    fa = arm.data.bones.get(forearm)
    if not fa:
        return
    aw = arm.matrix_world
    d = (aw.to_3x3() @ (fa.tail_local - fa.head_local)).normalized()
    down = Vector((0, 0, -1))
    axis = d.cross(down)
    if axis.length < 1e-6:
        return
    R = Matrix.Rotation(d.angle(down), 3, axis.normalized()).inverted()
    pivot = aw @ fa.tail_local  # the wrist
    mb = body.matrix_world
    inv = mb.inverted()
    for i in ids:
        v = body.data.vertices[i]
        w = mb @ v.co
        v.co = inv @ (R @ (w - pivot) + pivot)
    print(f"PROP upright: turned {math.degrees(d.angle(down)):.0f} deg about the wrist")


stiffen_props()

# Keyframes come in at the scene's rate at import time.
import_fps = sc.render.fps / sc.render.fps_base

# Each clip's action, from its own file (the same skeleton, same bone names).
actions = {}
for name, path in cfg["clips"].items():
    objs = import_glb(path)
    a = next(o for o in objs if o.type == "ARMATURE")
    act = a.animation_data.action
    act.use_fake_user = True
    actions[name] = act
    if name == "walk":
        # A library walk (animate_model) moves forward as it goes; the map
        # moves the copy itself, so the walk must stay in place: the hips'
        # drift from the first frame to the last is taken out, evenly. A walk
        # already in place (the rig's own) drifts nothing, so is unchanged.
        curves = act.fcurves if hasattr(act, "fcurves") else []
        if not curves and getattr(act, "layers", None):
            curves = [c for l in act.layers for s in l.strips for cb in s.channelbags for c in cb.fcurves]
        for c in curves:
            if c.data_path.endswith('"mixamorig:Hips"].location') and len(c.keyframe_points) > 1:
                k0, k1 = c.keyframe_points[0].co, c.keyframe_points[-1].co
                drift, t0, span = k1[1] - k0[1], k0[0], (k1[0] - k0[0]) or 1
                for kp in c.keyframe_points:
                    kp.co[1] -= drift * (kp.co[0] - t0) / span
                    kp.handle_left[1] -= drift * (kp.handle_left[0] - t0) / span
                    kp.handle_right[1] -= drift * (kp.handle_right[0] - t0) / span
                c.update()
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)

bones = [pb.name for pb in arm.pose.bones]

# Bones held in the model's own pose in every clip ("freeze" in the batch):
# the water carrier's raised right arm, so the jar on her shoulder (bound to
# that forearm above) rides with the shoulder instead of swinging and
# stretching with a walking arm.
FREEZE = [arm.pose.bones[b] for b in cfg.get("freeze", []) if b in arm.pose.bones]


def hold():
    if FREEZE:
        for pb in FREEZE:
            pb.matrix_basis = Matrix.Identity(4)
        bpy.context.view_layer.update()


def rest():
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()


def body_verts():
    dg = bpy.context.evaluated_depsgraph_get()
    e = body.evaluated_get(dg)
    me = e.to_mesh()
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    e.to_mesh_clear()
    v = v.reshape(-1, 3)
    mw = np.array(body.matrix_world)
    return v @ mw[:3, :3].T + mw[:3, 3]


# Normalising transform N: face -Y in Blender (+Z in glTF, the map's front),
# real size, centred, feet at 0. The front is where the toes point.
rest()
aw = arm.matrix_world
fwd = Vector((0, 0, 0))
for side in ("Left", "Right"):
    foot = arm.data.bones.get(f"mixamorig:{side}Foot")
    toe = arm.data.bones.get(f"mixamorig:{side}ToeBase")
    if foot and toe:
        fwd += (aw @ toe.head_local) - (aw @ foot.head_local)
yaw = math.atan2(fwd.x, -fwd.y) if fwd.length > 1e-6 else 0.0  # angle from -Y
R = Matrix.Rotation(yaw, 4, "Z")
v = body_verts() @ np.array(R)[:3, :3].T
ext = np.ptp(v, axis=0)
key, val = cfg["size"]
cur = {"height": ext[2], "length": max(ext[0], ext[1]), "width": ext[0], "depth": ext[1]}[key]
s = val / cur
v = v * s
mn, mx = v.min(0), v.max(0)
T = Matrix.Translation(Vector((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2])))
N = T @ Matrix.Scale(s, 4) @ R
Ninv = N.inverted()

# glTF is Y up: the matrices the browser uses map glTF coordinates, so
# convert (x, y, z)_blender -> (x, z, -y)_gltf on both sides.
G = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
Ginv = G.inverted()

# Bake: per clip, FPS frames a second over one loop (the last frame is the
# first again, so it is left out).
rows = []
clips = {}
start = 0
for name, act in actions.items():
    arm.animation_data_create()
    arm.animation_data.action = act
    # Blender 4.4+ actions are slotted: the armature plays the clip's slot.
    if getattr(act, "slots", None) and len(act.slots):
        arm.animation_data.action_slot = act.slots[0]
    f0, f1 = act.frame_range
    seconds = (f1 - f0) / import_fps
    n = max(2, round(seconds * FPS))
    # A fall is played once and held: its last frame is kept (a loop drops
    # it, being the first again).
    once = name.startswith("fall")
    feet = []
    for k in range(n + 1):
        t = k * seconds / n
        f = f0 + t * import_fps
        sc.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
        hold()
        mats = []
        for pb in arm.pose.bones:
            K = G @ N @ aw @ pb.matrix @ pb.bone.matrix_local.inverted() @ aw.inverted() @ Ninv @ Ginv
            mats.append([K[r][c] for r in range(3) for c in range(4)])
        if k < n or once:
            rows.append(mats)
        if k == n and not once:
            # How far the end is from the start: a clip that doesn't loop shows.
            first = np.array(rows[start])
            print(f"CLIP {name}: loop error {np.abs(np.array(mats) - first).max():.4f}")
        # Where each foot is (normalised), to find the walking pace.
        p = [N @ aw @ arm.pose.bones[f"mixamorig:{sd}Foot"].head for sd in ("Left", "Right") if f"mixamorig:{sd}Foot" in arm.pose.bones]
        feet.append(p)
    # The stride: a planted foot slides back as fast as the body would go
    # forward, so the lower foot's backward speed is the walking pace.
    speeds = []
    for k in range(1, len(feet)):
        if len(feet[k]) < 2:
            break
        low = 0 if feet[k][0].z < feet[k][1].z else 1
        dy = feet[k][low].y - feet[k - 1][low].y  # forward is -Y, so a planted foot moves +Y
        speeds.append(dy * n / seconds)
    speed = float(np.median(speeds)) if speeds else 0.0
    if once:
        clips[name] = {"start": start, "frames": n + 1, "seconds": round(seconds, 4), "stride": 0, "once": True}
        print(f"CLIP {name}: {n + 1} frames, {seconds:.3f} s, played once")
        start += n + 1
        continue
    clips[name] = {"start": start, "frames": n, "seconds": round(seconds, 4), "stride": round(max(0.0, speed) * seconds, 4)}
    print(f"CLIP {name}: {n} frames, {seconds:.3f} s, pace {speed:.2f} m/s")
    start += n


def breathe(seconds=3.0):
    """
    A standing idle made here rather than by Meshy: the model's own pose
    (arms as sculpted, a staff upright) with slow breathing in the chest, a
    little sway of the hips and a turn of the head. Meshy's idles lift the
    forearms or twist the whole body, which looks odd on these models.
    """
    global start
    rest()
    if arm.animation_data:
        arm.animation_data.action = None
    n = round(seconds * FPS)
    moves = {
        # bone: (axis, degrees, cycles per loop, phase)
        "mixamorig:Spine1": ("X", 1.2, 1, 0.0),
        "mixamorig:Spine2": ("X", 1.0, 1, 0.1),
        "mixamorig:Neck": ("X", -0.8, 1, 0.2),
        "mixamorig:Head": ("Y", 4.0, 1, 0.35),
        "mixamorig:Hips": ("Y", 1.2, 1, 0.6),
        "mixamorig:LeftShoulder": ("X", 0.8, 1, 0.1),
        "mixamorig:RightShoulder": ("X", 0.8, 1, 0.1),
    }
    # A model made in an A-pose so it could be rigged (the elder: arms held
    # out from his robe) stands with its arms lowered by "armsDown" degrees:
    # each upper arm turned in world space toward straight down, about the
    # axis across it and the vertical.
    lower = {}
    deg_down = cfg.get("armsDown", 0)
    if deg_down:
        for side in ("Left", "Right"):
            pb = arm.pose.bones.get(f"mixamorig:{side}Arm")
            if not pb:
                continue
            B = (aw @ pb.bone.matrix_local).to_3x3().normalized()
            d = (aw.to_3x3() @ (pb.bone.tail_local - pb.bone.head_local)).normalized()
            axis = d.cross(Vector((0, 0, -1)))
            if axis.length < 1e-6:
                continue
            Rw = Matrix.Rotation(math.radians(min(deg_down, math.degrees(d.angle(Vector((0, 0, -1)))) - 5)), 3, axis.normalized())
            lower[pb.name] = (B.inverted() @ Rw @ B).to_4x4()
    for k in range(n):
        for name, M in lower.items():
            arm.pose.bones[name].matrix_basis = M
        for name, (axis, deg, cyc, ph) in moves.items():
            pb = arm.pose.bones.get(name)
            if pb:
                a = math.radians(deg) * math.sin(2 * math.pi * (k / n * cyc + ph))
                pb.matrix_basis = Matrix.Rotation(a, 4, axis)
        bpy.context.view_layer.update()
        rows.append([[K[r][c] for r in range(3) for c in range(4)] for K in (G @ N @ aw @ pb.matrix @ pb.bone.matrix_local.inverted() @ aw.inverted() @ Ninv @ Ginv for pb in arm.pose.bones)])
    clips["idle"] = {"start": start, "frames": n, "seconds": seconds, "stride": 0}
    print(f"CLIP idle: {n} frames, {seconds:.3f} s, made here (breathing)")
    start += n
    rest()


if cfg.get("breathe", True):
    breathe()

data = np.array(rows, dtype=np.float32)  # frames x bones x 12
data.astype(np.float16).tofile(os.path.join(out, "anim.bin"))
json.dump({"bones": bones, "fps": FPS, "clips": clips}, open(os.path.join(out, "anim.json"), "w"), indent=1)

# The model itself, at rest and normalised.
rest()
arm.matrix_world = N @ arm.matrix_world
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

for m in body.data.materials:
    if not m or not m.use_nodes:
        continue
    b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if b:
        for l in list(b.inputs["Metallic"].links):
            m.node_tree.links.remove(l)
        b.inputs["Metallic"].default_value = 0.0
        if not b.inputs["Roughness"].is_linked:
            b.inputs["Roughness"].default_value = 0.8
    m.use_backface_culling = False


def tri_count(o):
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    e.to_mesh_clear()
    return n


img_cache = {}


def scaled(img, size):
    k = (img.name, size)
    if k not in img_cache:
        c = img.copy()
        c.name = f"{img.name}_{size}"
        w, h = img.size
        f = size / max(w, h)
        if f < 1:
            c.scale(max(1, round(w * f)), max(1, round(h * f)))
        img_cache[k] = c
    return img_cache[k]


base_tris = tri_count(body)
stats = {"tris": [], "bytes": [], "baseTris": base_tris}
for i, (target, tsz) in enumerate(zip(cfg["lodTris"], cfg["texSizes"])):
    lod = body.copy()
    lod.data = body.data.copy()
    lod.name = f"{cfg['id']}_lod{i}"
    sc.collection.objects.link(lod)
    if base_tris > target:
        # Before the armature, so the skin follows the reduced mesh (the
        # vertex groups are kept through the collapse).
        mod = lod.modifiers.new("dec", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = target / base_tris
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = lod
        bpy.ops.object.modifier_move_to_index(modifier="dec", index=0)
    for si, m in enumerate(lod.data.materials):
        if not m:
            continue
        mc = m.copy()
        mc.name = f"{m.name}_lod{i}"
        for nd in mc.node_tree.nodes:
            if nd.type == "TEX_IMAGE" and nd.image:
                nd.image = scaled(nd.image, tsz)
        lod.data.materials[si] = mc
    bpy.ops.object.select_all(action="DESELECT")
    lod.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = lod
    path = os.path.join(out, f"lod{i}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True,
        export_apply=True, export_texcoords=True, export_normals=True, export_materials="EXPORT",
        export_skins=True, export_animations=False, export_image_format="JPEG", export_jpeg_quality=85,
        export_image_quality=85, export_cameras=False, export_lights=False, export_extras=False,
    )
    stats["tris"].append(tri_count(lod))
    stats["bytes"].append(os.path.getsize(path))
    lod.hide_render = i != 0
    lod.hide_set(i != 0)
body.hide_render = True
body.hide_set(True)

# Preview: front three-quarter, as blender-lods.py.
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"
sc.display.shading.color_type = "TEXTURE"
sc.render.resolution_x = sc.render.resolution_y = 512
sc.render.image_settings.file_format = "JPEG"
sc.world = sc.world or bpy.data.worlds.new("w")
sc.world.color = (0.9, 0.9, 0.9)
v = body_verts()
mn, mx = v.min(0), v.max(0)
ctr = Vector(((mn + mx) / 2).tolist())
rad = float(np.linalg.norm(mx - mn)) / 2
cam_data = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
az, el = math.radians(35), math.radians(15)
d = rad / math.sin(math.radians(18)) * 1.05
cam.location = ctr + Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))) * d
cam.rotation_euler = (ctr - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.render.filepath = os.path.join(out, "preview.jpg")
bpy.ops.render.render(write_still=True)

ext = mx - mn
stats["meters"] = [round(float(ext[0]), 3), round(float(ext[2]), 3), round(float(ext[1]), 3)]
stats["anim"] = {"bones": len(bones), "frames": len(rows), "bytes": os.path.getsize(os.path.join(out, "anim.bin"))}
json.dump(stats, open(os.path.join(out, "stats.json"), "w"))
print("STATS", json.dumps(stats))
