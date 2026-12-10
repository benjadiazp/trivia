#!/usr/bin/env python3
"""Brings a batch of Meshy models into the map.

The models are made with the Meshy tools (text_to_image, then image_to_3d):
see .claude/skills/map-models/SKILL.md. This script does the rest, for the
ids given (or every id of the batch that is ready):

  1. download   each finished model's GLB (links from a saved list_tasks answer)
  2. lods       real size, three levels of detail and a preview (headless Blender)
  3. manifest   add it to the work folder's manifest.json
  3b. pbr       bake normal, roughness and occlusion maps next to the levels
                (blender-pbr.py; batch "-" = every model in models.json)
  4. import     compress it into public/models and list it in src/data/models.json

  python3 scripts/models/batch.py <batch.json> <step> [--tasks tasks.json] [id ...]

People that walk (see the skill's "Animation"): an animation batch maps
id -> {"rig_task", "idle_task", "urls": {"rig", "walk", "idle"}} (the Meshy
rigging and animation tasks, and their download links), then

  anim-download  the rigged model and its clips to dl/<id>/anim/
  anim-bake      bake them (blender-anim.py) into models/<id>/ and update the
                 manifest (size and levels as the model already has them in
                 src/data/models.json); then `import` as usual

The work folder (big source files, kept out of the repo) is
~/trivia-research-cache/scratchpad: dl/<id>/model/meshy.glb, models/<id>/lod*.glb.

batch.json maps id -> {"kind": "p|a|l|h|b|prop", "size": [what, metres],
"prompt": "...", "m3d_task": "...", "lodTris": [...]} (see the skill).
"""
import json, os, subprocess, sys, urllib.request

WORK = os.path.expanduser("~/trivia-research-cache/scratchpad")
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender"

# Triangles per level, and texture sizes, by kind of model.
LODS = {
    "p": ([8000, 2500, 600], [1024, 512, 256]),  # a person
    "a": ([6000, 2000, 500], [1024, 512, 256]),  # an animal
    "h": ([6000, 2000, 400], [1024, 512, 256]),  # a house (thousands of copies)
    "b": ([30000, 8000, 1500], [2048, 1024, 512]),  # a great building
    "l": ([30000, 8000, 1500], [2048, 1024, 512]),  # a landmark
    "prop": ([4000, 1200, 300], [512, 256, 128]),
}
# Baked PBR maps per level (normals; occlusion-roughness at half): none for
# lod2, seen too far away for them to show.
PBR_SIZES = [1024, 512, 0]


def main():
    args = sys.argv[1:]
    if len(args) < 2:
        print(__doc__)
        sys.exit(1)
    batch_path, step = args[0], args[1]
    rest = args[2:]
    tasks_path = None
    if "--tasks" in rest:
        i = rest.index("--tasks")
        tasks_path = rest[i + 1]
        rest = rest[:i] + rest[i + 2 :]
    # "-" stands for every model already in the app (src/data/models.json).
    batch = {k: {} for k in json.load(open(f"{REPO}/src/data/models.json"))} if batch_path == "-" else json.load(open(batch_path))
    ids = rest or list(batch)

    if step == "download":
        # A list_tasks answer saved to a file: each task's GLB link.
        tasks = json.load(open(tasks_path))["tasks"]
        by_id = {t["task_id"]: t for t in tasks}
        for k in ids:
            t = by_id.get(batch[k].get("m3d_task"))
            if not t or t.get("status") != "SUCCEEDED":
                print(k, "not ready")
                continue
            out = f"{WORK}/dl/{k}/model/meshy.glb"
            if os.path.exists(out):
                continue
            os.makedirs(os.path.dirname(out), exist_ok=True)
            urllib.request.urlretrieve(t["preview_glb_url"], out)
            # A failed download (an expired link answers with an error page)
            # must not stay, or it would be skipped from then on.
            with open(out, "rb") as f:
                if f.read(4) != b"glTF":
                    os.remove(out)
                    print(k, "not a GLB: the link has expired, save a fresh list_tasks")
                    continue
            print(k, os.path.getsize(out))

    elif step == "lods":
        for k in ids:
            m = batch[k]
            src = f"{WORK}/dl/{k}/model/meshy.glb"
            if not os.path.exists(src):
                continue
            tris, tex = LODS[m.get("kind", "prop")]
            cfg = {"id": k, "src": src, "out": f"{WORK}/models/{k}", "size": m["size"], "lodTris": m.get("lodTris", tris), "texSizes": tex, "views": {"preview": [35, 15]}}
            # A new version of a model in the app ("replaces": its id): turned
            # to face like it and brought to its colour (blender-lods.py).
            if m.get("replaces"):
                cfg.update({"matchTo": f"{WORK}/models/{m['replaces']}/lod0.glb", "matchTone": True})
            # Turning fixes for blender-lods.py: the long side front to back, the front toward +z.
            cfg.update({key: m[key] for key in ("longAxis", "yaw", "tiltX", "tiltY", "autoYaw", "yawZmax") if key in m})
            r = subprocess.run([BLENDER, "-b", "--factory-startup", "-P", f"{REPO}/scripts/models/blender-lods.py", "--", json.dumps(cfg)], capture_output=True, text=True)
            stats = [l for l in r.stdout.splitlines() if l.startswith(("STATS", "MATCH", "TONE"))]
            print(k, "\n  ".join(stats) if stats else (r.stdout + r.stderr)[-500:])

    elif step == "pbr":
        # Normal, roughness and occlusion maps baked from what each model
        # already has (blender-pbr.py), next to its levels; `import` puts
        # them in. "metal": true in the batch marks a polished metal thing.
        path = f"{WORK}/models/manifest.json"
        man = json.load(open(path))
        for k in ids:
            d = f"{WORK}/models/{k}"
            if not os.path.exists(f"{d}/lod2.glb"):
                continue
            metal = batch[k].get("metal", False)
            cfg = {"dir": d, "sizes": PBR_SIZES, "metal": metal}
            r = subprocess.run([BLENDER, "-b", "--factory-startup", "-P", f"{REPO}/scripts/models/blender-pbr.py", "--", json.dumps(cfg)], capture_output=True, text=True)
            out = [l for l in r.stdout.splitlines() if l.startswith(("PBR", "NOALBEDO"))]
            print(k, out[0] if out else (r.stdout + r.stderr)[-600:], flush=True)
            e = next((e for e in man if e["id"] == k), None)
            if e is not None and metal:
                e["metal"] = True
        json.dump(man, open(path, "w"), indent=1, ensure_ascii=False)

    elif step == "manifest":
        path = f"{WORK}/models/manifest.json"
        man = json.load(open(path))
        have = {e["id"]: e for e in man}
        for k in ids:
            sp = f"{WORK}/models/{k}/stats.json"
            if not os.path.exists(sp):
                continue
            s = json.load(open(sp))
            kind = "hero" if batch[k].get("kind") in ("l", "b") else "prop"
            e = {"id": k, "kind": kind, "meters": s["meters"], "tris": s["tris"], "bytes": s["bytes"], "prompt": batch[k]["prompt"], "referenceFrom": "Meshy text-to-image from a prompt following the Bible and JW publications", "credits": batch[k].get("credits", 21)}
            if k in have:
                man[man.index(have[k])] = e
            else:
                man.append(e)
        json.dump(man, open(path, "w"), indent=1, ensure_ascii=False)
        print(len(man), "in manifest")

    elif step == "import":
        ready = [k for k in ids if os.path.exists(f"{WORK}/models/{k}/stats.json")]
        subprocess.run(["node", f"{REPO}/scripts/import-models.mjs", f"{WORK}/models", *ready], check=True, cwd=REPO)

    elif step == "anim-download":
        for k in ids:
            d = f"{WORK}/dl/{k}/anim"
            os.makedirs(d, exist_ok=True)
            for name, url in batch[k].get("urls", {}).items():
                path = f"{d}/{name}.glb"
                if os.path.exists(path):
                    continue
                urllib.request.urlretrieve(url, path)
                with open(path, "rb") as f:
                    if f.read(4) != b"glTF":
                        os.remove(path)
                        print(k, name, "not a GLB: the link has expired, ask for a fresh one")
                        continue
                print(k, name, os.path.getsize(path))

    elif step == "anim-bake":
        models = json.load(open(f"{REPO}/src/data/models.json"))
        path = f"{WORK}/models/manifest.json"
        man = json.load(open(path))
        for k in ids:
            d = f"{WORK}/dl/{k}/anim"
            # The idle is made in Blender (breathing in the model's own pose)
            # unless the batch asks for Meshy's ("meshyIdle": true).
            meshy_idle = batch[k].get("meshyIdle", False)
            names = ["walk", "idle"] if meshy_idle else ["walk"]
            # Falls (fall.glb, fall-back.glb...): each its own clip, played once.
            names += sorted(f[:-4] for f in os.listdir(d) if f.startswith("fall") and f.endswith(".glb"))
            clips = {c: f"{d}/{c}.glb" for c in names if os.path.exists(f"{d}/{c}.glb")}
            if not os.path.exists(f"{d}/rig.glb") or "walk" not in clips:
                print(k, "no rig.glb or walk.glb yet")
                continue
            have = models[k]
            # Levels as the static model had them, so the map's budgets hold.
            tris = [max(t, 300) for t in have["tris"]]
            cfg = {"id": k, "rig": f"{d}/rig.glb", "clips": clips, "out": f"{WORK}/models/{k}", "size": ["height", have["meters"][1]], "lodTris": tris, "texSizes": LODS["p"][1], "breathe": not meshy_idle}
            # Bones kept in the model's pose in every clip (an arm holding a jar on the shoulder).
            if batch[k].get("freeze"):
                cfg["freeze"] = batch[k]["freeze"]
            # A model made in an A-pose to be rigged: its idle lowers the arms this much.
            if batch[k].get("armsDown"):
                cfg["armsDown"] = batch[k]["armsDown"]
            # Its staff held upright with the arm out: turned so it stands upright when the arm hangs.
            if batch[k].get("propUpright"):
                cfg["propUpright"] = True
            r = subprocess.run([BLENDER, "-b", "--factory-startup", "-P", f"{REPO}/scripts/models/blender-anim.py", "--", json.dumps(cfg)], capture_output=True, text=True)
            out = [l for l in r.stdout.splitlines() if l.startswith(("STATS", "CLIP", "PROP"))]
            print(k, "\n  ".join(out) if out else (r.stdout + r.stderr)[-800:])
            if not any(l.startswith("STATS") for l in out):
                continue
            s = json.load(open(f"{WORK}/models/{k}/stats.json"))
            e = next((e for e in man if e["id"] == k), None)
            if e is None:
                e = {"id": k, "kind": have["kind"], "referenceFrom": have.get("referenceFrom", "")}
                man.append(e)
            e.update({"meters": s["meters"], "tris": s["tris"], "bytes": s["bytes"]})
        json.dump(man, open(path, "w"), indent=1, ensure_ascii=False)

    else:
        print("step: download | lods | manifest | import | anim-download | anim-bake")
        sys.exit(1)


main()
