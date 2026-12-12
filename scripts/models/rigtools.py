# Shared by blender-anim.py (Meshy's rigs) and mixamo.py (Mixamo's): loose
# pieces held in a hand (a staff, a spear, a shield, a jar) made rigid.
import math
import numpy as np
from mathutils import Matrix, Vector


def stiffen_props(body, arm, cfg):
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
        # A piece no bone moves (automatic weights can miss one).
        if not w:
            continue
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
            # Not for a skeleton fitted in Blender (autorig.py): there a
            # sleeve is such a piece, and must bend at the elbow.
            if cfg.get("autorig"):
                continue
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
            upright(body, arm, ids, top)


def upright(body, arm, ids, forearm):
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
