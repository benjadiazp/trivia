# 3D workflow without Meshy

*Written 2026-12-22. The Meshy credits are spent, and the owner asked for a
new workflow "since our requirements are evolving". This weighs the options
per kind of asset and picks one path each. The first prototype, a tree grown
in code, is in the map (`trees.ts`).*

## What is waiting

All of these were waiting for Meshy (`plans/estudio/roadmap-full.md` rows 16, 23, 29, 42; `plans/estudio/open-map-work.md`):

- **Trees:** oak, terebinth, juniper, poplar and reed. They are drawn by
  stand-ins today: the sycamore fig, a small cedar, a tall tamarisk and
  papyrus.
- **People:** 15 kinds (Babylonian, Assyrian, Persian, Canaanite,
  Philistine, Midianite, Egyptian priest and noble, girl, carpenter, potter,
  porter, beggar, Levite singer, sailor, Greek woman, tax collector). Their
  pictures were made before the credits ran out.
  **Done as aliases on 2026-12-22** (plans/estudio/people-and-crowds.md),
  with the named characters below.
- **Named characters:** 9 (Débora, Rut, Noemí, Booz, Ana, Eliseo, Taré,
  Benjamín, Judá).
- **Soldiers:** 4 rigs, plus 7 animals.
- **Work clips:** bending and swinging, for the field crews.

## The options

| Option | Quality against the map's look | Cost | Effort | Ready today? |
|---|---|---|---|---|
| **A. Built in code** (`buildings.ts` `Builder`, `trees.ts`, `kit.ts`) | Good for things made of parts: buildings, props, trees (bark and leaf pictures drawn in code, alpha-cut leaf cards). Poor for faces, animals and soft cloth | Free | Low to medium for each new family; then any number of variants | Yes. Houses, walls, monuments, ~60 props and now the terebinth |
| **B. Nielo** (model language, texture, skin, motion, UV) | Exact tubes, lathes and extrusions, made for robots and props. No organic shapes yet | Free, local, deterministic | High for map assets today | Partly. Bark or cloth tiles from `nielo texture` work now. Models do not fit yet (see below) |
| **C. Recombining the ~150 models we have** (recolour, swap parts, code-built pieces on existing rigs) | The same look as the map, because it is the same models | Free | Low to medium | Yes. `dress.ts` recolours each copy's clothes; `kit.ts` hangs code-built bags on the bones |
| **D. Local image-to-3D** (Hunyuan3D-2mini, TRELLIS, Stable Fast 3D) | Close to Meshy for shape. Texturing is weaker and needs more memory | Free, but hours of setup | High, and the result is uncertain on this PC | No. See "This PC" |
| **E. Free libraries** (Poly Haven CC0, Quaternius CC0, Sketchfab CC-BY) | Realistic CC0 trees and animals of these lands are rare. The big CC0 packs are stylised low-poly, which clashes with the map | Free; check each asset's licence | Low per asset, high to find fits | Yes, but few fit. The owner prefers generated assets to downloaded packs (map-code-assets skill) |
| **F. Mixamo** (motions only, as now) | Good: 50 people already play its clips | Free (Adobe account) | Low | Yes |
| **G. Wait for Meshy's next month** | The known look | ~15 to 21 credits a model | Low | When the plan renews |

### This PC

- **GPU:** a GTX 1080 Ti with 11 GB, of which about 6.7 GB was already in
  use by other programs when checked.
- **PyTorch:** its CUDA 12.8+ builds dropped Pascal (sm_61). Only the CUDA
  12.6 wheels still run it, and PyTorch 2.15 stops publishing those.
- **Hunyuan3D-2mini:** sources put shape generation at 5 to 6 GB and shape
  plus texture at about 12 GB. Neither figure is verified on Pascal.
- **TRELLIS:** its memory needs were not confirmed.
- **Conclusion:** shape-only generation might run on this PC. Textures
  probably would not, and nothing was installed to find out. Hunyuan3D's
  licence reportedly excludes the EU, the UK and South Korea (not checked
  here); Chile would not be affected.

### Nielo today, tried on a tree

The test document had a trunk (`sweep`), two arched limbs (`arc`, `mirror`)
and lathe crowns riding the limb bones. It built cleanly in milliseconds
(scratch output, not kept). What came out:

- five skinned tubes and blobs with a bone chain;
- no materials and no vertex colours;
- one profile per sweep and straight or arc paths only.

What it would need for the map's assets:

1. **Branching and repetition:** a node that grows children along a path
   (a tree's forks, a crowd of leaf cards), with a seed. Today every limb is
   written by hand.
2. **Curves through many points:** splines, not only lines and arcs.
3. **Surfaces moved by noise:** bark relief, lumpy crowns, a rock.
4. **Cards with alpha:** quads that carry a picture cut out by its alpha
   (leaves, reeds, fringes).
5. **Material and colour per part in the glTF:** today the output has none.
   It should also export without bones for static things.
6. **For people:** organic shapes (metaballs or SDF bodies with a mesher),
   cloth over a body, and the skin tool's weights on garments fitted to an
   existing rig.
7. **For motions:** keyframed human cycles or retargeting. The motion tool
   simulates hose and rigid arms; it does not author a human swing of a
   sickle.

What already fits: the detail is chosen at export (`sides`,
`rings_per_bone`), which maps onto the map's three levels; the output is
deterministic; and the texture tool's tiling sets (bark, cloth, wood) could
feed option A today.

## The path for each kind

| Kind | Path | Why |
|---|---|---|
| **Trees and plants** | **A: grown in code** (`trees.ts`), one species file each: a branching skeleton, bark tubes and alpha-cut leaf cards, pictures drawn in code. Bark could later come from a Nielo texture recipe | Trees are made of parts, and the woods need many variants. It costs nothing and is light: about 6k triangles at the nearest level against the sycamore fig's 9.7k. Next: oak (*Quercus calliprinos*, denser and evergreen), juniper (conical, scale leaves), poplar (tall and narrow), reeds (clumps of blade cards) |
| **People variants (15 kinds)** | **C: recombine.** Take the nearest rigged Mixamo-family person, give it a fixed dress (`dress.ts` codes) and add pieces built in code, skinned to its bones as `kit.ts` does: helmets and caps, a Philistine headdress, a Persian hood, a potter's apron, a porter's load, a beggar's rags, a sailor's cap, a tax collector's tablet. The missing piece of engineering is an *alias* entry: a new id that reuses another kind's files with a fixed dress code and kit | Seen at crowd distance, clothes and headgear carry who someone is. The rigs, motions and level files already exist |
| **Named characters (9)** | **C first:** aliases of the nearest person with their own colours and pieces (Booz from the elder or farmer; Rut, Noemí and Ana from the women; Eliseo from Elías's model, recoloured and without the mantle). **G** later for the main ones, if the owner wants faces | Faces don't read at map distances; stories name them more than they show them |
| **Soldiers (the other 4: Assyria, Babylon, Persia, Philistia)** | **F + C.** Assyria and Babylon already walk as the Mixamo family; what they lack are falls. Mixamo's free falls and deaths would go into the shared clips file, so every Mixamo soldier can fall. Persia (Meshy's rig, no falls) moves to the Mixamo family with `autorig.py`. Philistia was left static on purpose (its loose striped cloth tangles with the legs): it needs the cloth weighted apart from the legs, a `DRAPE`-style fix in `autorig.py`, or later Nielo's skin tool | Free. Meshy would have charged ~24 credits for these rigs and clips |
| **Animals (7)** | **G**, or **D** if it gets set up, from the pictures already made. Meanwhile, recolour and rescale existing animals where they are close (a wolf or dog from nothing; a gazelle from the deer) | Animals are the hardest to build in code or to recombine, and the realistic CC0 ones of these lands are rare. The pictures are ready for any image-to-3D tool |
| **Props** | **A: built in code**, as now | It already works, follows the research's sizes exactly, and costs nothing |
| **Work animations** | **F: Mixamo, and move the crews to Mixamo people.** The crews in `countryside.ts` are Meshy-rigged people with no work clips. The Mixamo family already has dig, plant, pull, work, pick-fruit and kneel, and more clips (mining, sweeping, hammering) are free. Re-rig the 6 Meshy-rigged kinds the crews use (man, woman, child, elder, shepherd, farmer) with `autorig.py`, or switch the crews to Mixamo-family kinds. Leave Israel's, Canaan's, Egypt's and Rome's soldiers on Meshy's rigs: the stories play their falls | Free, and the shared clips file is already in the browser. Nielo's motion tool could add drag (a sickle, a cloak) later |

## The prototype: the terebinth

- **Where:**
  - `src/app/estudio/mapa/trees.ts` grows the tree.
  - `buildings.ts` registers three variants (`terebinth-0..2`) in
    `PROCEDURAL`, so `models.ts` and `webgpu/models.ts` draw them as they
    draw the imported models.
  - `plantScatter.ts` splits the hills' "big trees" half and half between
    oaks (still the sycamore fig) and terebinths. The planting worker
    carries only the ids.
- **How it differs from an imported model:**
  - There is no `models.json` entry, no GLB and no KTX2.
  - Its far card is baked in the browser, as for every model made in code,
    because `cards.json` has none.
  - This route was chosen over writing GLBs and running
    `import-models.mjs`. That pipeline's Blender and KTX steps are set up on
    the owner's Mac, and the code route needs neither.
- **Size:** each tree is about 11 to 12 m wide and 8 m tall, scaled 0.65
  to 1.1 where it grows.
- **Triangles by level:** 1.6k to 3.1k of bark plus 4.4k of leaves, then
  0.4k to 0.8k plus 1.7k, then 0.1k to 0.2k plus 0.5k.
- **Building time:** about 6 to 36 ms for all three levels of a variant.
- **Look:**
  - Leaf cards are written once per side, both with the crown's outward
    normal, so the crown is lit as one rounded mass.
  - The leaf picture's mip levels keep their alpha coverage, so the crown
    doesn't thin out from afar.
- **Checked 2026-12-22** (WebGPU in Chrome on this PC, build served on
  port 3013):
  - The workbench shows each variant (`/estudio/mapa/modelos?m=terebinth-1`).
  - Near Nazaret in 30 E.C., about 1,250 terebinths are planted among the
    olives and sycamore figs.
  - The worker and the main thread plant the same candidates
    (`fingerprint`: `same` and `farSame` true).
  - 60 fps, and no errors in the console.
  - Shots are in the main checkout's `bench/results/terebinth-2026-12-22/`
    (git-ignored).
- **Next:**
  - Tune the shape against photographs of *Pistacia atlantica*.
  - Seen from 100 m among the other trees, the crown is a little grey and
    pale.
  - Build the oak on the same code.
  - Check the phones' budget (`?memoria=baja`) and the bench before the
    other species.
