import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'fs';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f); const root = doc.getRoot();
  let tris = 0; const mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9];
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(); tris += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3; }
  for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue; const M = n.getWorldMatrix(); for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); const v=[0,0,0]; for (let k=0;k<a.getCount();k++){ a.getElement(k,v); const x=M[0]*v[0]+M[4]*v[1]+M[8]*v[2]+M[12], y=M[1]*v[0]+M[5]*v[1]+M[9]*v[2]+M[13], z=M[2]*v[0]+M[6]*v[1]+M[10]*v[2]+M[14]; const w=[x,y,z]; for(let c=0;c<3;c++){mn[c]=Math.min(mn[c],w[c]);mx[c]=Math.max(mx[c],w[c]);} } } }
  console.log(f.split('/').pop(), 'tris', tris, 'scenes', root.listScenes().length, 'nodes', root.listNodes().filter(n=>n.getMesh()).length, 'mats', root.listMaterials().map(m=>m.getName()).join(','), 'size', mx.map((v,i)=>(v-mn[i]).toFixed(2)).join('x'), 'minY', mn[1].toFixed(2));
}