# Prompt for Codex: realistic animal prize photos

Copy everything below the line into Codex, run from the root of this repo.

---

Generate a set of photorealistic animal photos for this repo. They're the prize a player sees on the winning screen of a Spanish Bible-trivia game ("¡Ganaste un oso!"), so they should feel like a delightful reward: beautiful, warm, family-friendly.

## What to generate

The list of animals is in `src/data/prizes.ts`, in the `animals` array. Use the `slug` of each entry as its folder name. Generate `PHOTOS_PER_ANIMAL` photos per animal (currently 5), which is 20 animals × 5 = **100 photos**. Don't add, remove or rename animals.

Save them as:

```
public/prizes/<slug>/01.webp
public/prizes/<slug>/02.webp
…
public/prizes/<slug>/05.webp
```

For example `public/prizes/oso/01.webp` and `public/prizes/jirafa/03.webp`. Use exactly these names: two-digit numbers, lowercase, `.webp`, no other files in those folders.

## Style (apply to every photo)

- **Photorealistic**: it should look like professional wildlife or nature photography taken with a DSLR and a telephoto lens. Not illustration, 3D render, cartoon or painting.
- **One animal is the clear subject**, in sharp focus, filling most of the frame, with a softly blurred natural background (shallow depth of field).
- **Natural, flattering light**, such as golden hour, soft morning light or bright overcast. Rich but realistic colors.
- **Friendly and calm mood**: no aggression, no bared teeth, no hunting, no prey, no blood, no injured or distressed animals. Suitable for children.
- **No people, no text, no logos, no watermarks, no frames or borders.**
- **Anatomically correct**: right number of legs, eyes, ears and so on; natural proportions; no fused or extra body parts. Regenerate any photo with artifacts.
- **Square, 1:1.** Generate at 1024×1024 or larger.

## Variety within each animal

The 5 photos of the same animal must be clearly different from each other. Vary them like this:

1. `01`: close-up portrait of the face, looking toward the camera.
2. `02`: full body in its natural habitat.
3. `03`: a young animal (cub, foal, lamb, chick…), or two animals together (a mother and young).
4. `04`: the animal doing something characteristic (running, flying, grazing, swimming, playing).
5. `05`: a different setting, season or time of day from the others (snow, sunset, misty morning…).

Pick a realistic habitat for each animal. For example: the camel in a desert, the penguin on Antarctic ice, the dolphin in clear blue sea, the dove on an olive branch, the panda in a bamboo forest.

## Output format

- Convert every image to **WebP, 800×800 px, quality around 80**, so each file is **under 300 KB**. Use `sharp` (`npx sharp-cli` or a small Node script) or `cwebp`. Don't add `sharp` or any other package to `package.json`; use `npx` or a temporary install outside the repo.
- Don't keep the original PNGs or any intermediate files in the repo.

## Don't touch

Don't modify any other file in the repo: no code, no `package.json`, no `src/data/prizes.ts`. Only add files under `public/prizes/`.

## Check your work

When you're done, run:

```
node scripts/check-prizes.mjs
```

It must print `100/100 photos present, 0 over 300 KB` and exit with code 0. Then open a few photos from different animals and check them against the style rules above, especially anatomy and the absence of text or watermarks. Regenerate any that fail.

Finish with a short report: how many photos you generated, which ones you regenerated and why, and the total size of `public/prizes/`.
