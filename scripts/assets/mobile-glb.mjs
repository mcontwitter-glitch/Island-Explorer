// node scripts/assets/mobile-glb.mjs <in.glb> <out.glb> <px>
// Phone variant of a glTF: drops the unused full-res LOD0 scene (reuses LOD1 in its slot), caps textures, re-applies meshopt.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
const [inp, out, px] = process.argv.slice(2);
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inp);
const scenes = doc.getRoot().listScenes();
if (scenes.length >= 3) { for (const c of scenes[0].listChildren()) scenes[0].removeChild(c); for (const c of scenes[1].listChildren()) scenes[0].addChild(c); }
await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+px, +px], quality: 80 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
