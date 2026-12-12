# Headless Blender: test files shaped like Mixamo's, to prove the Mixamo path
# (mixamo.py, import-mixamo.mjs, the map's runtime retarget) before the real
# downloads exist. Made from the Meshy rigs already in the work folder (their
# bones carry Mixamo's names), written as FBX through Blender's exporter so
# the importer sees what a Mixamo download gives: an armature, centimetre
# units, a numbered prefix ("mixamorig7:").
#
#   rigged: {"mode": "rigged", "rig": rig.glb, "out": <id>.fbx}
#     the Meshy rig's skinned body and armature, as is
#   clip:   {"mode": "clip", "rig": rig.glb, "clip": walk.glb, "out": walk.fbx}
#     the clip's armature and action only ("Without Skin")
#
# Run: Blender -b --factory-startup -P mixamo-fixtures.py -- '<json config>'
import bpy, sys, json

cfg = json.loads(sys.argv[sys.argv.index("--") + 1])
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.context.scene.render.fps = 30


def load(path):
    before = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o.name not in before]


def prefix(arm, p="mixamorig7:"):
    for b in arm.data.bones:
        if b.name.startswith("mixamorig:"):
            b.name = p + b.name[len("mixamorig:"):]


def fbx(out, anim):
    bpy.ops.export_scene.fbx(
        filepath=out, use_selection=False, object_types={"ARMATURE", "MESH"}, add_leaf_bones=False,
        bake_anim=anim, bake_anim_use_all_actions=False, bake_anim_use_nla_strips=False,
        path_mode="COPY", embed_textures=True, axis_forward="-Z", axis_up="Y",
    )


new = load(cfg["rig"] if cfg["mode"] == "rigged" else cfg["clip"])
arm = next(o for o in new if o.type == "ARMATURE")
skinned = [o for o in new if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]

if cfg["mode"] == "rigged":
    for o in new:
        if o is not arm and o not in skinned:
            bpy.data.objects.remove(o, do_unlink=True)
    if arm.animation_data:
        arm.animation_data.action = None
    prefix(arm)
    fbx(cfg["out"], False)

elif cfg["mode"] == "clip":
    for o in new:
        if o is not arm:
            bpy.data.objects.remove(o, do_unlink=True)
    act = arm.animation_data.action
    f0, f1 = act.frame_range
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = int(f0), int(f1)
    prefix(arm)
    fbx(cfg["out"], True)

print("FIXTURE", cfg["out"])
