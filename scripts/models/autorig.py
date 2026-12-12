# Rigs a static person in Blender with a Mixamo-named skeleton, for
# mixamo.py ("autorig"). Mixamo's own auto-rigger refuses these people: they
# stand with arms down against the body, and a robe joins arms, torso and
# legs. So the skeleton is fitted here from the mesh itself, in its own pose
# (which stays the rest pose: the map's cards and the static look are kept):
#
# - heights from the proportions of the people Meshy rigged (israelite-man,
#   -woman, -shepherd: their joints as fractions of the height, averaged);
# - the spine through the middle of the torso's cross-section at each height;
# - shoulders, elbows and wrists just inside the outermost point of the
#   mesh on each side at their heights (the arms hang beside the body);
# - ankles and toes from the vertices near the ground on each side, knees
#   between hips and ankles.
#
# The skin: Blender's automatic weights, then below the hips (not the hands)
# a robe's weights shared between the two legs by which leg is nearer, with
# a soft change across the middle, so a walk sways the robe instead of
# tearing it apart between the knees; then smoothed.
#
# Facing: -Y in Blender (+Z in glTF), the character's left at +X.
import bpy
import numpy as np
from mathutils import Vector

# Joint heights as fractions of the height (Meshy's rigs, averaged).
HEIGHT = {
    "Hips": 0.571, "Spine": 0.633, "Spine1": 0.695, "Spine2": 0.760, "Neck": 0.800, "Head": 0.840, "top": 0.992,
    "Arm": 0.776, "ForeArm": 0.642, "Hand": 0.530, "handEnd": 0.450,
    "UpLeg": 0.515, "Leg": 0.292, "Foot": 0.064, "ToeBase": 0.012,
}
PARENT = {
    "Spine": "Hips", "Spine1": "Spine", "Spine2": "Spine1", "Neck": "Spine2", "Head": "Neck",
    "Shoulder": "Spine2", "Arm": "Shoulder", "ForeArm": "Arm", "Hand": "ForeArm",
    "UpLeg": "Hips", "Leg": "UpLeg", "Foot": "Leg", "ToeBase": "Foot",
}
SIDES = (("Left", 1), ("Right", -1))


def name(b, side=""):
    return f"mixamorig:{side}{b}"


def autorig(body):
    bpy.context.view_layer.update()
    v = np.array([body.matrix_world @ p.co for p in body.data.vertices])
    mn, mx = v.min(0), v.max(0)
    h = mx[2] - mn[2]
    z0 = mn[2]
    cx = (mn[0] + mx[0]) / 2

    def at(frac, band=0.015):
        z = z0 + frac * h
        return v[np.abs(v[:, 2] - z) < band * h]

    def core(frac):
        # The torso's middle at that height (arms, held things left out).
        s = at(frac)
        s = s[np.abs(s[:, 0] - cx) < 0.12 * h]
        if not len(s):
            return Vector((cx, (mn[1] + mx[1]) / 2, z0 + frac * h))
        return Vector((float(np.median(s[:, 0])), float((s[:, 1].min() + s[:, 1].max()) / 2), z0 + frac * h))

    def limb(frac, sgn, inset):
        # Just inside the outermost point on that side, at that height.
        s = at(frac, 0.02)
        s = s[sgn * (s[:, 0] - cx) > 0.04 * h]
        if not len(s):
            return Vector((cx + sgn * 0.15 * h, (mn[1] + mx[1]) / 2, z0 + frac * h))
        out = float((sgn * (s[:, 0] - cx)).max())
        edge = s[sgn * (s[:, 0] - cx) > out - 0.06 * h]
        return Vector((cx + sgn * (out - inset * h), float(np.median(edge[:, 1])), z0 + frac * h))

    J = {}
    for b in ("Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"):
        J[name(b)] = core(HEIGHT[b])
    top = core(HEIGHT["Head"])
    top.z = z0 + HEIGHT["top"] * h
    hipHalf = min(0.21 * h, float(np.ptp(at(HEIGHT["UpLeg"])[:, 0])) / 2 if len(at(HEIGHT["UpLeg"])) else 0.2 * h)
    low = v[v[:, 2] < z0 + 0.05 * h]
    tails = {name("Head"): top}
    for side, sgn in SIDES:
        sh = J[name("Spine2")].copy()
        sh.x += sgn * 0.017 * h
        sh.z = z0 + HEIGHT["Arm"] * h
        J[name("Shoulder", side)] = sh
        J[name("Arm", side)] = limb(HEIGHT["Arm"], sgn, 0.055)
        J[name("ForeArm", side)] = limb(HEIGHT["ForeArm"], sgn, 0.035)
        J[name("Hand", side)] = limb(HEIGHT["Hand"], sgn, 0.03)
        tails[name("Hand", side)] = limb(HEIGHT["handEnd"], sgn, 0.03)
        hip = J[name("Hips")].copy()
        hip.x = cx + sgn * 0.052 * h * (hipHalf / (0.2 * h))
        hip.z = z0 + HEIGHT["UpLeg"] * h
        J[name("UpLeg", side)] = hip
        f = low[sgn * (low[:, 0] - cx) > 0.005 * h]
        if not len(f):
            f = low
        fx = float(np.median(f[:, 0]))
        front = float(f[:, 1].min())
        back = float(f[:, 1].max())
        ankle = Vector((fx, back - 0.25 * (back - front), z0 + HEIGHT["Foot"] * h))
        J[name("Foot", side)] = ankle
        J[name("ToeBase", side)] = Vector((fx, front + 0.3 * (back - front), z0 + HEIGHT["ToeBase"] * h))
        tails[name("ToeBase", side)] = Vector((fx, front, z0 + HEIGHT["ToeBase"] * h))
        knee = (hip + ankle) / 2
        knee.z = z0 + HEIGHT["Leg"] * h
        knee.y -= 0.01 * h
        J[name("Leg", side)] = knee

    data = bpy.data.armatures.new("Armature")
    arm = bpy.data.objects.new("Armature", data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for n, p in J.items():
        b = data.edit_bones.new(n)
        b.head = p
        b.tail = p + Vector((0, 0, 0.05 * h))
        eb[n] = b
    for n, b in eb.items():
        base = n.split(":")[1]
        side = "Left" if base.startswith("Left") else "Right" if base.startswith("Right") else ""
        plain = base[len(side):]
        if plain != "Hips":
            b.parent = eb[name(PARENT[plain], side if PARENT[plain] not in ("Hips", "Spine2") else "")]
    # Tails at the child's head (the chain's own direction); leaves at their ends.
    child = {"Hips": "Spine", "Spine": "Spine1", "Spine1": "Spine2", "Spine2": "Neck", "Neck": "Head", "Shoulder": "Arm", "Arm": "ForeArm", "ForeArm": "Hand", "UpLeg": "Leg", "Leg": "Foot", "Foot": "ToeBase"}
    for n, b in eb.items():
        base = n.split(":")[1]
        side = "Left" if base.startswith("Left") else "Right" if base.startswith("Right") else ""
        plain = base[len(side):]
        if n in tails:
            b.tail = tails[n]
        elif plain in child:
            b.tail = eb[name(child[plain], side)].head
        if (b.tail - b.head).length < 1e-3 * h:
            b.tail = b.head + Vector((0, 0, 0.03 * h))
    bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    mw = body.matrix_world.copy()
    body.parent = None
    body.matrix_world = mw
    reweight(body, arm, v, h, z0, cx)
    print("AUTORIG", len(J), "bones, height", round(float(h), 3))
    return arm


def islands(body, v):
    """The mesh's loose pieces (vertex index arrays); glTF's seams joined by position."""
    rep = {}
    first = np.array([rep.setdefault(tuple(c), i) for i, c in enumerate(np.round(v, 5))])
    parent = np.arange(len(v))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for e in body.data.edges:
        a, b = find(first[e.vertices[0]]), find(first[e.vertices[1]])
        if a != b:
            parent[a] = b
    roots = np.array([find(first[i]) for i in range(len(v))])
    return [np.where(roots == r)[0] for r in np.unique(roots)]


def segment_distance(p, a, b):
    ab = b - a
    t = np.clip(((p - a) @ ab) / max(float(ab @ ab), 1e-12), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1)


def reweight(body, arm, v, h, z0, cx):
    groups = {g.name: g for g in body.vertex_groups}
    for n in (b.name for b in arm.data.bones):
        if n not in groups:
            groups[n] = body.vertex_groups.new(name=n)
    idx = {g.index: g.name for g in body.vertex_groups}
    W = [{idx[e.group]: e.weight for e in p.groups if e.weight > 0} for p in body.data.vertices]
    bones = {b.name: (np.array(arm.matrix_world @ b.head_local), np.array(arm.matrix_world @ b.tail_local)) for b in arm.data.bones}

    names = list(bones)
    pieces = islands(body, v)

    # Unweighted vertices (heat weighting misses loose pieces: a strap, a
    # tassel, a whole cloak). Each takes the weights of the nearest weighted
    # vertex of its own piece, so a piece never tears between two bones; a
    # piece with none at all goes whole to the bone nearest its middle.
    lost = 0
    for idx in pieces:
        bare = [i for i in idx if sum(W[i].values()) < 1e-3]
        if not bare:
            continue
        lost += len(bare)
        held = [i for i in idx if sum(W[i].values()) >= 1e-3]
        if len(bare) > 0.15 * len(v) and len(held) < 0.5 * len(idx):
            # The heat weighting failed on the body itself: each vertex
            # shared between its two nearest bones by distance (smoothed
            # below), cruder than heat but it bends.
            d = np.stack([segment_distance(v[bare], *bones[n]) for n in names], axis=1)
            near = np.argsort(d, axis=1)[:, :2]
            for k, i in enumerate(bare):
                a, b = near[k]
                wa, wb = 1 / max(d[k, a], 1e-3) ** 4, 1 / max(d[k, b], 1e-3) ** 4
                W[i] = {names[a]: wa / (wa + wb), names[b]: wb / (wa + wb)}
            print("ENVELOPE", len(bare), "vertices weighted by distance")
        elif held:
            hv = v[held]
            for i in bare:
                W[i] = dict(W[held[int(np.argmin(np.linalg.norm(hv - v[i], axis=1)))]])
        else:
            c = v[idx].mean(0)[None]
            best = names[int(np.argmin([segment_distance(c, *bones[n])[0] for n in names]))]
            for i in bare:
                W[i] = {best: 1.0}
    # Many here means the heat weighting failed (worth a look at the walk).
    print("UNWEIGHTED", lost, "of", len(W), "vertices given their piece's weights")

    # The robe below the hips: shared between the legs by which is nearer.
    hipZ = bones[name("UpLeg", "Left")][0][2]
    kneeZ = bones[name("Leg", "Left")][0][2]
    ankleZ = bones[name("Foot", "Left")][0][2]
    arms = ("Arm", "ForeArm", "Hand")
    changed = 0
    for i, p in enumerate(v):
        if p[2] >= hipZ or p[2] <= ankleZ + 0.02 * h:
            continue
        w = W[i]
        if sum(x for n, x in w.items() if any(n.endswith(a) for a in arms)) > 0.3:
            continue
        d = {}
        for side, _ in SIDES:
            up = segment_distance(p[None], *bones[name("UpLeg", side)])[0]
            lo = segment_distance(p[None], *bones[name("Leg", side)])[0]
            d[side] = min(up, lo)
        # Close to a leg bone (the leg itself, inside its cloth): keep its weights.
        if min(d.values()) < 0.035 * h:
            continue
        s = 1 / (1 + np.exp(-(d["Right"] - d["Left"]) / (0.03 * h)))  # 1: all left
        # Above the knee the thighs carry it, below it the shins; the top of
        # the robe partly rides the hips.
        k = float(np.clip((p[2] - kneeZ) / (0.12 * h) + 0.5, 0, 1))
        hips = 0.5 * float(np.clip((p[2] - kneeZ) / (hipZ - kneeZ), 0, 1)) ** 2
        nw = {name("Hips"): hips}
        for side, share in (("Left", s), ("Right", 1 - s)):
            nw[name("UpLeg", side)] = (1 - hips) * share * k
            nw[name("Leg", side)] = (1 - hips) * share * (1 - k)
        W[i] = {n: x for n, x in nw.items() if x > 1e-3}
        changed += 1

    # Cloth hanging off an arm (a mantle draped over the forearm): weighted
    # to the arm by the heat, it swings out like a board when the arm
    # bends (kneeling to pray, digging). A vertex well away from the arm's
    # bones keeps less of the arm the further it is, the rest on the chest
    # and shoulder, so the drape stays with the body.
    draped = 0
    for i, p in enumerate(v):
        w = W[i]
        armw = {n: x for n, x in w.items() if any(n.endswith(a) for a in arms)}
        if not armw:
            continue
        side = "Left" if any("Left" in n for n in armw) else "Right"
        d = min(segment_distance(p[None], *bones[name(b, side)])[0] for b in arms)
        f = float(np.clip((d - 0.05 * h) / (0.05 * h), 0, 1))
        if f <= 0:
            continue
        moved = sum(armw.values()) * f
        nw = {n: x * (1 - f) if n in armw else x for n, x in w.items()}
        nw[name("Spine2")] = nw.get(name("Spine2"), 0) + moved * 0.7
        nw[name("Shoulder", side)] = nw.get(name("Shoulder", side), 0) + moved * 0.3
        W[i] = nw
        draped += 1
    print("DRAPE", draped, "vertices off the arms eased onto the chest")

    # Held things (a staff, a spear, a bow, a shield): a long thin piece, or
    # a broad flat one, that comes near a hand is bound to that forearm
    # alone, rigid, as blender-anim.py does for Meshy's rigs; heat weights
    # would split it between the hand, a leg and the body. A flat piece on
    # the ground (a plinth) rides the hips rather than one foot.
    for idx in pieces:
        if len(idx) < 20 or len(idx) > 0.4 * len(v):
            continue
        pv = v[idx]
        ext = np.sort(np.ptp(pv, axis=0))
        # Thin across both ways (a standing body is long and narrow too).
        long = ext[2] >= 0.3 and ext[2] >= 3 * ext[1] and ext[1] <= 0.3
        broad = ext[1] >= 0.25 and ext[0] <= 0.12
        if pv[:, 2].max() < z0 + 0.06 * h and ext[1] >= 0.3:
            for i in idx:
                W[i] = {name("Hips"): 1.0}
            print("PLINTH", len(idx), "vertices on the hips")
            continue
        if not (long or broad):
            continue
        near = {}
        for side, _ in SIDES:
            near[side] = min(segment_distance(pv, *bones[name(b, side)]).min() for b in ("Hand", "ForeArm"))
        side = min(near, key=near.get)
        if near[side] > 0.08 * h:
            continue
        for i in idx:
            W[i] = {name("ForeArm", side): 1.0}
        print("PROP", len(idx), f"vertices, {ext[2]:.2f} m, {'long' if long else 'broad'}, bound to {side}ForeArm")
    for g in body.vertex_groups:
        g.remove(list(range(len(v))))
    for i, w in enumerate(W):
        t = sum(w.values()) or 1
        for n, x in w.items():
            groups[n].add([i], x / t, "REPLACE")
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.5, repeat=4)
    bpy.ops.object.mode_set(mode="OBJECT")
    print("ROBE", changed, "vertices shared between the legs")
