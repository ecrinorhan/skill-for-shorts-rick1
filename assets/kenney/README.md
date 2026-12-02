# Kenney models (optional)

The renderer works without any file in this folder. Every model below has a built-in stand-in or is simply left
out. Put Kenney's CC0 `.glb` files here only if you want his props in a set.

## Where the renderer looks

- Folder: `assets/kenney/` (this folder). The page serves it as `/assets/kenney/<name>.glb`.
- `scripts/render/render.mjs` lists the `.glb` files found here and passes their names to `loadKit()` in
  `scripts/render/cas/env.js`. Only files that exist are fetched, so a missing file never causes a 404.
- File names must match the names below exactly, including case, `_` and `-`. They are Kenney's own file names.
- A storyboard places a model with `tk.kit(name, { p, h, yaw })`. `h` is the height in metres. Without `h`, the
  CAS height table `KIT_H` in `env.js` is used.

## The names `loadKit()` looks for

This is the `KENNEY` list in `cas/env.js`, the same list as the CAS bridge film.

| File | Kenney pack | What happens when the file is missing |
|---|---|---|
| `tree_oak`, `tree_default`, `tree_detailed`, `tree_fat`, `tree_cone` | Nature Kit | always drawn as CAS cartoon trees (see the note below) |
| `tree-high-round`, `tree` | Fantasy Town Kit | always drawn as CAS cartoon trees |
| `plant_bushLarge`, `plant_bushDetailed`, `plant_bush` | Nature Kit | always drawn as CAS cartoon bushes |
| `hedge` | Fantasy Town Kit | always drawn as a CAS rounded hedge |
| `flower_redA`, `flower_yellowA`, `flower_purpleA` | Nature Kit | a cartoon flower clump |
| `grass_large`, `grass`, `lily_large` | Nature Kit | left out |
| `canoe` | Nature Kit | left out |
| `lantern` | Fantasy Town Kit | a procedural iron street lantern. Its glass glows at night and `light: true` adds a warm point light |
| `cart`, `stall-red`, `stall-green`, `stall-bench`, `windmill` | Fantasy Town Kit | left out |
| `banner-red`, `banner-green` | Fantasy Town Kit | always drawn as a CAS painted cloth banner on a pole |

Note: trees, bushes, hedges and banners never use the GLB, even when it is here. This follows the CAS look pass:
Kenney's faceted low-poly shapes were swapped for rounded storybook vegetation and painted cloth, so the ink draws
clean outlines. The names are still accepted, so `tk.kit('tree_oak', ...)` works.

Kenney's nature-kit materials are teal. `cas/build.js` (`toLambert`) recolours them by material name to the storybook
greens and browns and gives every model the two-tone world shading, so the props match the rest of the set.

## Getting the files

1. Download the packs from kenney.nl: **Nature Kit** and **Fantasy Town Kit**.
2. Copy the `.glb` files you want from each pack's `Models/GLB format` folder into this folder. The names don't
   change. Only the names in the table are used, and any other file here is ignored.

## Licence

Kenney's assets are released under **CC0 1.0 Universal** (public domain). You may use them in any project, including
a commercial one, and credit is not required. A credit line such as "3D models: Kenney (kenney.nl), CC0" is
welcome. The cartoon stand-ins, the painted textures and the procedural lantern belong to this skill and are not
Kenney assets.
