# Asset credits & licenses

## Poly Haven (CC0 1.0 Universal, public domain)
Source: https://polyhaven.com — downloaded via the Poly Haven API (`scripts/assets/fetch-polyhaven.mjs`),
decimated / LOD'd / meshopt-compressed (`scripts/assets/pack_models.sh`, `scripts/blender/process_models.py`) and
re-encoded to 1k–2k WebP texture arrays (`scripts/assets/pack_textures.py`). No attribution is required by CC0;
credited here as a courtesy. Exact Poly Haven IDs may differ slightly after packing; see the fetch script for the list.

- kloofendal_48d_partly_cloudy_puresky (HDRI sky + image-based lighting)
- island_tree_01, island_tree_02, island_tree_03 (broadleaf trees)
- fir_tree_01, pine_tree_01 (conifers)
- pachira_aquatica_01
- namaqualand_boulder_02, namaqualand_boulder_05 (boulders)
- coast_rocks_01, coast_rocks_02, mossy_rock, rock_moss_set_01 (rocks)
- grass_medium_01, grass_medium_02, fern_02, shrub_01, shrub_02 (ground cover)
- dead_tree_trunk (driftwood)
- lambis_shell (shells)
- modular_wooden_pier (pier)
- ship_pinnace (boat reference)
- damp_beach_sand, sand_01, coral_ground_02, forest_ground_04, rocky_terrain_02, cliff_side, dark_rock, seaside_rock, snow_02, moss, sandstone, volcanic (terrain textures)
- brown_planks_03, weathered_planks, rough_wood, bark_willow, palm_tree_bark, thatch_roof_angled (structure/tree PBR textures)
- coral (reef detail texture)

License: https://creativecommons.org/publicdomain/zero/1.0/

## Grab3D (CC0 1.0, public domain)
- `sharks/gw_hi.glb`, `sharks/gw_lo.glb` — "Great White Shark" by Grab3D, https://grab3d.com/models/animals/great-white-shark/
  (light version, 83.5k tris / 1K textures; re-oriented, decimated to ~37.6k / ~5.8k tris and WebP+meshopt compressed with
  `scripts/blender/process_shark.py` and gltf-transform). Grab3D discloses the base mesh/textures as AI-assisted (Meshy)
  and cleaned up in Blender. Used for the Great White and, re-tinted, the Bull shark.

## BIGFOOT404 LLC / MultiSea (proprietary, used with permission of the owner)
- `lilfoot/king_lil_foot.glb` — King Lil Foot by BIGFOOT#0077 (from `/workspace/3d-studio/avatars/king-lil-foot/king_lil_foot_otherside.glb`). HD re-export
  (`scripts/lilfoot-hd/`): same mesh, rig, UVs and original 2048 artwork; UV gutters dilated, sharpened; metallicRoughness
  (gold crown / silver chain metal, glossy eyes and jewels, matte denim and fur) and a detail normal map derived from 0077's own
  texture plus baked object-space position/normal maps; smooth shading; 12-bit normals.
- `sharks/sharks.bin|json` — legacy MultiSea on-chain shark anatomy export (no longer loaded; Hammerhead, Blacktip and Whale shark now use the procedural generator in `src/actors/sharkgen.ts`).
- `nft/` — MultiSea Islands NFT trait data used to generate the islands.

## Procedural (this repo)
Ocean (Gerstner waves, planar reflections, foam), terrain shading, palms, quartz/amethyst druses, glacial ice,
wild mushrooms, corals, kelp, sea grass and buildings are generated in code under `src/`.

## v7 world models
- Grab3D (CC0 1.0): "Palm Tree" https://grab3d.com/models/nature/palm-tree/ (light GLB) -> `models/palm_g.glb` (2 LODs, simplified, WebP+meshopt); "Cliff Face" https://grab3d.com/models/nature/cliff-face/ -> `models/cliff_g.glb` (2 LODs), composed onto the islands' steep slopes.
- Poly Haven (CC0 1.0): coastal_cliff_01 https://polyhaven.com/a/coastal_cliff_01 -> `models/ccliff.glb` (offshore/shore boulders and islets, 2 LODs); shrub_03 https://polyhaven.com/a/shrub_03 -> `models/shrub_c.glb` (leafy bushes).
  Sources kept in reference/v7 (not shipped); optimized with gltf-transform optimize + scripts/assets/pack_models.sh.


## Storm rebuild (visual layers 1-6)
Poly Haven (CC0 1.0, https://polyhaven.com/license), fetched and optimized by `scripts/assets/fetch-storm.mjs` (raw sources in reference/storm/raw, not shipped):
- Models -> `storm/*.glb` (phones: `m/storm/`): stone_fire_pit, lantern_01, barrel_01, wooden_crate_01, tree_stump_01, hatchet, wooden_bucket_01, lifebuoy, root_cluster_01, quiver_tree_02, dead_quiver_trunk, flower_gazania, flower_ursinia, dry_branches_medium_01 (each at https://polyhaven.com/a/<name>).
- Textures -> `storm/tex/` (diffuse, OpenGL normal, AO/roughness/metal): stacked_stone_wall, fabric_pattern_07, denim_fabric, rusty_metal_02, brown_mud_leaves_01, rock_pitted_mossy (https://polyhaven.com/a/<name>).
Storm sky, storm clouds, rain, splashes, sea chop, whitecaps, raindrop rings and the campfire flame are procedural (src/world/storm.ts, src/world/water.ts).
