#!/usr/bin/env python3
"""Brings a batch of Meshy models into the map.

The models are made with the Meshy tools (text_to_image, then image_to_3d):
see .claude/skills/map-models/SKILL.md. This script does the rest, for the
ids given (or every id of the batch that is ready):

  1. download   each finished model's GLB (links from a saved list_tasks answer)
  2. lods       real size, three levels of detail and a preview (headless Blender)
  3. manifest   add it to the work folder's manifest.json
  4. import     compress it into public/models and list it in src/data/models.json

  python3 scripts/models/batch.py <batch.json> <step> [--tasks tasks.json] [id ...]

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
    batch = json.load(open(batch_path))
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
            r = subprocess.run([BLENDER, "-b", "--factory-startup", "-P", f"{REPO}/scripts/models/blender-lods.py", "--", json.dumps(cfg)], capture_output=True, text=True)
            stats = [l for l in r.stdout.splitlines() if l.startswith("STATS")]
            print(k, stats[0] if stats else (r.stdout + r.stderr)[-500:])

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

    else:
        print("step: download | lods | manifest | import")
        sys.exit(1)


main()
