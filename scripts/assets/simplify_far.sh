#!/bin/bash
# Re-simplify the far LOD of conifers (huge instance counts at distance) and repack.
set -e
cd "$(dirname "$0")/../.."
K=reference/ph/lods; M=public/assets/models
for n in "$@"; do
  [ -f $K/${n}_lod2_orig.glb ] || mv $K/${n}_lod2.glb $K/${n}_lod2_orig.glb
  cp $K/${n}_lod0.glb $K/${n}_lod1.glb $M/
  npx gltf-transform weld $K/${n}_lod2_orig.glb /tmp/${n}_w.glb >/dev/null
  npx gltf-transform simplify /tmp/${n}_w.glb $M/${n}_lod2.glb --ratio ${RATIO:-0.12} --error 0.08 >/dev/null
  npx gltf-transform inspect $M/${n}_lod2.glb 2>/dev/null | grep -E "TRIANGLES" | head -4
done
bash scripts/assets/pack_models.sh "$@"
