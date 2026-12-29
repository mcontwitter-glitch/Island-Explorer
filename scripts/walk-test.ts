// Physics walk test: the game's Rapier character controller (same capsule + slope settings) on the island heightfield
// with tree/rock/boulder colliders, walking from beach points toward the island interior.
// usage: npx tsx scripts/walk-test.ts [islands...]   env CLIMB=deg (default from game.ts)
import RAPIER from '@dimforge/rapier3d-compat';
import { makeLayout, sampleIsland, scatter } from '../src/world/islandgen';
const COLL: Record<string, { type: 'cyl' | 'ball'; r: number; h?: number }> = {
  pine: { type: 'cyl', r: 0.35, h: 3 }, snowpine: { type: 'cyl', r: 0.35, h: 3 }, oak: { type: 'cyl', r: 0.45, h: 3 }, palm: { type: 'cyl', r: 0.3, h: 3 },
  cactus: { type: 'cyl', r: 0.45, h: 2 }, slimetree: { type: 'cyl', r: 0.45, h: 3 }, deadtree: { type: 'cyl', r: 0.35, h: 3 }, crystaltree: { type: 'cyl', r: 0.45, h: 3 },
  rock: { type: 'ball', r: 0.7 }, boulder: { type: 'ball', r: 1.8 }, obsidian: { type: 'ball', r: 0.7 }, icespike: { type: 'ball', r: 0.8 }, crystal: { type: 'ball', r: 0.5 },
};
await RAPIER.init();
const defs = makeLayout();
const pick = process.argv.slice(2).map(Number);
const CLIMB = +(process.env.CLIMB || 52), SLIDE = +(process.env.SLIDE || 62);
const CAP_HALF = 0.42, CAP_R = 0.36, FEET = CAP_HALF + CAP_R;
let okAll = 0, nAll = 0;
for (const i of pick.length ? pick : [0, 2, 3, 4, 5, 6]) {
  const d = defs[i];
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  const B = d.bound, n = 256, v = n + 1, sp = 2 * B / n, x0 = d.cx - B, z0 = d.cz - B;
  const hf = new Float32Array(v * v);
  for (let j = 0; j < v; j++) for (let k = 0; k < v; k++) hf[j + k * v] = sampleIsland(d, x0 + k * sp, z0 + j * sp).h;
  world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, hf, { x: 2 * B, y: 1, z: 2 * B }).setTranslation(d.cx, 0, d.cz));
  const props = scatter(d, i === 0 ? defs[1] : undefined); let np = 0;
  for (const [kind, arr] of Object.entries(props)) { const c = COLL[kind]; if (!c || !arr || process.env.NOPROPS) continue;
    for (let q = 0; q < arr.length; q += 5) { const x = arr[q], y = arr[q + 1], z = arr[q + 2], s = arr[q + 4]; if (y < -1) continue; np++;
      world.createCollider(c.type === 'cyl' ? RAPIER.ColliderDesc.cylinder(c.h! * s / 2, c.r * s).setTranslation(x, y + c.h! * s / 2, z) : RAPIER.ColliderDesc.ball(c.r * s).setTranslation(x, y + c.r * s * 0.3, z)); } }
  const cc = world.createCharacterController(0.03);
  cc.enableAutostep(0.5, 0.25, false); cc.enableSnapToGround(0.5);
  cc.setMaxSlopeClimbAngle(CLIMB * Math.PI / 180); cc.setMinSlopeSlideAngle(SLIDE * Math.PI / 180);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const col = world.createCollider(RAPIER.ColliderDesc.capsule(CAP_HALF, CAP_R), body);
  const N = 16; let ok = 0; const hs: number[] = [];
  for (let a = 0; a < N; a++) {
    const ang = a / N * Math.PI * 2; let sx = 0, sz = 0, found = false;
    for (let r = d.bound; r > 0; r -= 0.5) { const x = d.cx + Math.cos(ang) * r, z = d.cz + Math.sin(ang) * r; const s = sampleIsland(d, x, z); if (s.sd > 1 && s.h > 0.3) { sx = x; sz = z; found = true; break; } }
    if (!found) continue;
    body.setTranslation({ x: sx, y: sampleIsland(d, sx, sz).h + FEET + 0.1, z: sz }, true); world.step();
    let vy = 0, heading = Math.atan2(d.cz - sz, d.cx - sx), maxSd = 0, maxH = 0, stuckT = 0, lastX = sx, lastZ = sz, seed = a * 7 + 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let f = 0; f < 60 * 45; f++) {
      const dt = 1 / 60, tr = body.translation();
      if (f % 30 === 0) { // re-aim at the interior unless detouring
        const moved = Math.hypot(tr.x - lastX, tr.z - lastZ); lastX = tr.x; lastZ = tr.z;
        if (moved < 0.6) stuckT += 0.5; else stuckT = Math.max(0, stuckT - 0.5);
        const toC = Math.atan2(d.cz - tr.z, d.cx - tr.x);
        heading = stuckT > 0 ? toC + (rnd() - 0.5) * Math.PI * 1.4 : toC;
      }
      vy = Math.max(vy - 24 * dt, -40);
      cc.computeColliderMovement(col, { x: Math.cos(heading) * 4.6 * dt, y: vy * dt, z: Math.sin(heading) * 4.6 * dt });
      const mv = cc.computedMovement(); if (cc.computedGrounded() && vy < 0) vy = -2;
      body.setNextKinematicTranslation({ x: tr.x + mv.x, y: tr.y + mv.y, z: tr.z + mv.z }); world.step();
      const p = body.translation(); const s = sampleIsland(d, p.x, p.z);
      if (process.env.DBG && a === +process.env.DBG && f % 30 === 0) { const h0 = sampleIsland(d, p.x, p.z).h; const g = (sampleIsland(d, p.x + Math.cos(heading), p.z + Math.sin(heading)).h - h0); const g2 = (sampleIsland(d, p.x + 3*Math.cos(heading), p.z + 3*Math.sin(heading)).h - h0)/3; console.log((f/60).toFixed(1), 'y', (p.y-FEET).toFixed(2), 'h', h0.toFixed(2), 'g3', g2.toFixed(2), 'sd', s.sd.toFixed(1), 'grad1m', g.toFixed(2), 'mv', Math.hypot(mv.x, mv.z).toFixed(3), mv.y.toFixed(3), 'gr', cc.computedGrounded(), 'stuck', stuckT); } maxSd = Math.max(maxSd, s.sd); maxH = Math.max(maxH, p.y - FEET);
    }
    const inner = maxSd > d.R * 0.3; if (inner) ok++; hs.push(Math.round(maxH));
  }
  okAll += ok; nAll += N;
  console.log('#' + i, d.biome.padEnd(8), 'R' + d.R, 'props', np, 'reached interior', ok + '/' + N, 'max heights', hs.join(','));
}
console.log('climb', CLIMB, 'deg; overall', okAll + '/' + nAll);
