# Headless Blender: the Mixamo round trip for the map's people (see the
# map-models skill, "Mixamo").
#
#   export  a static person's lod0 (the work folder's levels) as an FBX for
#           Mixamo's auto-rigger: one mesh, its colour picture embedded, no
#           armature, real size, as it stands (Mixamo needs no T-pose).
#   rig     a character rigged by Mixamo, cut to our three levels with its
#           skin (as blender-anim.py does for Meshy's rigs), its colour taken
#           again from the static lod0 (same UVs: Mixamo keeps the mesh).
#   clip    one motion downloaded "Without Skin" (an armature and its
#           action), as a GLB with that one animation; import-mixamo.mjs
#           merges them into the shared clips file.
#
# Run: Blender -b --factory-startup -P mixamo.py -- '<json config>'
#   export: {"mode": "export", "src": lod0.glb, "out": <id>.fbx}
#   rig:    {"mode": "rig", "id", "src": rigged fbx, "static": static lod0.glb,
#            "out": folder, "size": ["height", 1.76], "lodTris": [...],
#            "texSizes": [...], "propUpright": false}
#   clip:   {"mode": "clip", "src": clip fbx, "name": "walk", "out": clip.glb,
#            "inPlace": true}
import bpy, sys, json, math, os
import numpy as np
from mathutils import Matrix, Vector

cfg = json.loads(sys.argv[sys.argv.index("--") + 1])
sc = bpy.context.scene
FPS = 30
sc.render.fps, sc.render.fps_base = FPS, 1

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)


def imported(op, **kw):
    before = set(bpy.data.objects.keys())
    op(**kw)
    return [o for o in bpy.data.objects if o.name not in before]


def join(meshes):
    """One mesh: Mixamo rigs a single body best, and the levels expect one."""
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


# --- export -----------------------------------------------------------------------
if cfg["mode"] == "export":
    new = imported(bpy.ops.import_scene.gltf, filepath=cfg["src"])
    meshes = [o for o in new if o.type == "MESH"]
    for o in new:
        if o.type not in ("MESH",):
            # Parents (glTF nodes) go, their transform kept on the mesh.
            for c in o.children:
                mw = c.matrix_world.copy()
                c.parent = None
                c.matrix_world = mw
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    body = join(meshes)
    for m in list(body.modifiers):
        body.modifiers.remove(m)
    body.vertex_groups.clear()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    body.name = os.path.splitext(os.path.basename(cfg["out"]))[0]
    # Pack the pictures so the FBX carries them (Mixamo shows the textured
    # model, and gives it back with the download).
    for img in bpy.data.images:
        if img.source == "FILE" and not img.packed_file:
            try:
                img.pack()
            except RuntimeError:
                pass
    os.makedirs(os.path.dirname(cfg["out"]), exist_ok=True)
    bpy.ops.export_scene.fbx(
        filepath=cfg["out"], use_selection=False, object_types={"MESH"}, apply_unit_scale=True,
        apply_scale_options="FBX_SCALE_ALL", axis_forward="-Z", axis_up="Y", path_mode="COPY",
        embed_textures=True, bake_anim=False, add_leaf_bones=False, mesh_smooth_type="FACE",
    )
    v = np.array([body.matrix_world @ p.co for p in body.data.vertices])
    ext = np.ptp(v, axis=0)
    print("EXPORT", json.dumps({"out": cfg["out"], "tris": sum(len(p.vertices) - 2 for p in body.data.polygons), "height": round(float(ext[2]), 3), "bytes": os.path.getsize(cfg["out"])}))
    sys.exit(0)


# --- shared by rig and clip --------------------------------------------------------
import re

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# The bones kept: Mixamo's body without fingers and leaf ends. Fingers can't be
# seen at the map's distances, and each bone costs three texels per frame of
# every clip; their weights go to the hand.
KEEP = ["mixamorig:" + b for b in ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"] + [
    f"{s}{b}" for s in ("Left", "Right") for b in ("Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase")
]]


def canonical(name):
    """Mixamo numbers its prefix when a file holds several rigs (mixamorig1:, mixamorig9:)."""
    return re.sub(r"^mixamorig\d*[:_]?", "mixamorig:", name) if name.lower().startswith("mixamorig") else name


def rename_bones(arm):
    # Renaming a bone also renames its vertex groups and the action's paths.
    for b in arm.data.bones:
        c = canonical(b.name)
        if c != b.name:
            b.name = c


def prune_bones(arm, bodies=()):
    """Drops every bone not in KEEP; a skinned body's weights go to the nearest kept ancestor."""
    target = {}
    for b in arm.data.bones:
        if b.name in KEEP:
            continue
        p = b.parent
        while p and p.name not in KEEP:
            p = p.parent
        target[b.name] = p.name if p else None
    for body in bodies:
        groups = {g.name: g for g in body.vertex_groups}
        for name, to in target.items():
            g = groups.pop(name, None)
            if not g:
                continue
            if to:
                dst = groups.get(to) or body.vertex_groups.new(name=to)
                groups[to] = dst
                for v in body.data.vertices:
                    for e in v.groups:
                        if e.group == g.index and e.weight > 0:
                            dst.add([v.index], e.weight, "ADD")
            body.vertex_groups.remove(g)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for name in target:
        eb = arm.data.edit_bones.get(name)
        if eb:
            arm.data.edit_bones.remove(eb)
    bpy.ops.object.mode_set(mode="OBJECT")
    return list(target)


def action_curves(act):
    curves = list(act.fcurves) if hasattr(act, "fcurves") else []
    if not curves and getattr(act, "layers", None):
        curves = [c for l in act.layers for s in l.strips for cb in s.channelbags for c in cb.fcurves]
    return curves


def remove_curves(act, pred):
    if hasattr(act, "fcurves") and len(act.fcurves):
        for c in [c for c in act.fcurves if pred(c)]:
            act.fcurves.remove(c)
        return
    for l in getattr(act, "layers", []):
        for s in l.strips:
            for cb in s.channelbags:
                for c in [c for c in cb.fcurves if pred(c)]:
                    cb.fcurves.remove(c)


def tri_count(o):
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    e.to_mesh_clear()
    return n


def import_fbx(path):
    return imported(bpy.ops.import_scene.fbx, filepath=path, use_anim=True, ignore_leaf_bones=False, automatic_bone_orientation=False)


# --- clip --------------------------------------------------------------------------
if cfg["mode"] == "clip":
    new = import_fbx(cfg["src"])
    arm = next(o for o in new if o.type == "ARMATURE")
    for o in new:
        if o is not arm:
            bpy.data.objects.remove(o, do_unlink=True)
    act = arm.animation_data.action if arm.animation_data else None
    if not act:
        print("NOCLIP", cfg["src"])
        sys.exit(1)
    rename_bones(arm)
    dropped = prune_bones(arm)
    # Only the hips move the body; the other bones' places and every scale
    # are each skeleton's own.
    remove_curves(act, lambda c: any(f'"{n}"' in c.data_path for n in dropped))
    remove_curves(act, lambda c: c.data_path.endswith(("scale", "location")) and '"mixamorig:Hips"' not in c.data_path)
    if cfg.get("inPlace"):
        # A walk downloaded without "In Place" moves forward; the map moves
        # the copy itself, so the hips' drift over the loop is taken out,
        # evenly (as blender-anim.py does for Meshy's walks). Not the height.
        for c in action_curves(act):
            if c.data_path.endswith('"mixamorig:Hips"].location') and len(c.keyframe_points) > 1:
                k0, k1 = c.keyframe_points[0].co, c.keyframe_points[-1].co
                drift, t0, span = k1[1] - k0[1], k0[0], (k1[0] - k0[0]) or 1
                if abs(drift) < 1e-4:
                    continue
                for kp in c.keyframe_points:
                    for p in (kp.co, kp.handle_left, kp.handle_right):
                        p[1] -= drift * (p[0] - t0) / span
                c.update()
    act.name = cfg["name"]
    for a in list(bpy.data.actions):
        if a is not act:
            bpy.data.actions.remove(a)
    f0, f1 = act.frame_range
    sc.frame_start, sc.frame_end = int(math.floor(f0)), int(math.ceil(f1))
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=cfg["out"], export_format="GLB", use_selection=True, export_yup=True, export_animations=True,
        export_force_sampling=True, export_frame_step=1, export_skins=False, export_materials="NONE",
        export_cameras=False, export_lights=False, export_extras=False,
    )
    print("CLIP", json.dumps({"name": cfg["name"], "seconds": round((f1 - f0) / FPS, 4), "bones": len(arm.data.bones), "out": cfg["out"]}))
    sys.exit(0)


# --- rig ---------------------------------------------------------------------------
if cfg["mode"] == "rig":
    from rigtools import stiffen_props

    out = cfg["out"]
    os.makedirs(out, exist_ok=True)
    if cfg.get("autorig"):
        from autorig import autorig

        new = imported(bpy.ops.import_scene.gltf, filepath=cfg["static"])
        meshes = [o for o in new if o.type == "MESH"]
        for o in new:
            if o.type != "MESH":
                for c in o.children:
                    mw = c.matrix_world.copy()
                    c.parent = None
                    c.matrix_world = mw
                bpy.data.objects.remove(o, do_unlink=True)
        body = join(meshes)
        for m in list(body.modifiers):
            body.modifiers.remove(m)
        body.vertex_groups.clear()
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        arm = autorig(body)
        new = [arm, body]
        meshes = [body]
        cfg = {**cfg, "static": None}
    else:
        new = import_fbx(cfg["src"])
        arm = next(o for o in new if o.type == "ARMATURE")
        meshes = [o for o in new if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
    for o in new:
        if o is not arm and o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    # At rest: the download's pose (T-pose or the original) is not used.
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    rename_bones(arm)
    for m in meshes:
        mw = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = mw
    body = join(meshes)
    for m in body.modifiers:
        if m.type == "ARMATURE":
            m.object = arm
    prune_bones(arm, [body])
    body.name = cfg["id"]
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

    # Normalised as blender-anim.py does: facing -Y in Blender (+Z in glTF),
    # real size (the height the static model has), centred, feet at 0.
    aw = arm.matrix_world
    fwd = Vector((0, 0, 0))
    for side in ("Left", "Right"):
        foot = arm.data.bones.get(f"mixamorig:{side}Foot")
        toe = arm.data.bones.get(f"mixamorig:{side}ToeBase")
        if foot and toe:
            fwd += (aw @ toe.head_local) - (aw @ foot.head_local)
    fwd.z = 0
    yaw = math.atan2(fwd.x, -fwd.y) if fwd.length > 1e-6 else 0.0
    R = Matrix.Rotation(yaw, 4, "Z")
    v = body_verts() @ np.array(R)[:3, :3].T
    ext = np.ptp(v, axis=0)
    key, val = cfg["size"]
    cur = {"height": ext[2], "length": max(ext[0], ext[1]), "width": ext[0], "depth": ext[1]}[key]
    s = val / cur
    v = v * s
    mn, mx = v.min(0), v.max(0)
    N = Matrix.Translation(Vector((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]))) @ Matrix.Scale(s, 4) @ R
    arm.matrix_world = N @ arm.matrix_world
    body.matrix_world = N @ body.matrix_world
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    print("NORMALISE", json.dumps({"yaw": round(math.degrees(yaw), 1), "scale": round(s, 4)}))

    # The colour from the static lod0: Mixamo keeps the mesh and its UVs, but
    # not always its pictures. Only if the UVs really match.
    if cfg.get("static") and os.path.exists(cfg["static"]):
        st = imported(bpy.ops.import_scene.gltf, filepath=cfg["static"])
        sm = next(o for o in st if o.type == "MESH")

        def uvs(o):
            uv = o.data.uv_layers.active
            a = np.empty(len(uv.data) * 2)
            uv.data.foreach_get("uv", a)
            a = np.round(a.reshape(-1, 2), 3)
            return a[np.lexsort((a[:, 1], a[:, 0]))]

        same = body.data.uv_layers.active is not None and len(body.data.loops) == len(sm.data.loops) and np.allclose(uvs(body), uvs(sm), atol=2e-3)
        if same:
            mat = sm.data.materials[0]
            body.data.materials.clear()
            body.data.materials.append(mat)
            for p in body.data.polygons:
                p.material_index = 0
        print("COLOUR", "static lod0" if same else "Mixamo's own (the UVs differ from the static lod0)")
        for o in st:
            bpy.data.objects.remove(o, do_unlink=True)

    stiffen_props(body, arm, cfg)
    # 4 bones a vertex, as the shader reads them.
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.vertex_group_limit_total(limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)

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
        if base_tris > target * 1.02:
            # Before the armature, so the skin follows the reduced mesh.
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

    bones = [pb.name for pb in arm.pose.bones]
    json.dump({"family": "mixamo", "bones": bones}, open(os.path.join(out, "rig.json"), "w"), indent=1)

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
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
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
    stats["bones"] = len(bones)
    json.dump(stats, open(os.path.join(out, "stats.json"), "w"))
    print("STATS", json.dumps(stats))
    sys.exit(0)

print("mode: export | rig | clip")
sys.exit(1)
