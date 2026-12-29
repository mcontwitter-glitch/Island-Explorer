#!/bin/bash
# Merge per-LOD glbs (one scene per LOD), dedupe shared WebP textures, meshopt-compress.
# usage: scripts/assets/pack_models.sh name [name...]   (reads public/assets/models/<name>_lodN.glb)
set -e
cd "$(dirname "$0")/../.."
M=public/assets/models; K=reference/ph/lods; mkdir -p $K
for n in "$@"; do
  files=$(ls $M/${n}_lod*.glb | sort)
  cnt=$(echo "$files" | wc -l)
  if [ "$cnt" -gt 1 ]; then npx gltf-transform merge $files /tmp/${n}_m.glb >/dev/null; else cp $files /tmp/${n}_m.glb; fi
  npx gltf-transform dedup /tmp/${n}_m.glb /tmp/${n}_d.glb >/dev/null
  npx gltf-transform meshopt /tmp/${n}_d.glb $M/${n}.glb >/dev/null
  mv $files $K/
  echo "packed $n $(du -k $M/${n}.glb | cut -f1) KB ($cnt lods)"
done
