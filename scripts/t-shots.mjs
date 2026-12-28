export default async ({ page, log, shot }) => {
  const ev = (f, a) => page.evaluate(f, a);
  await ev(() => { document.getElementById('hud').hidden = true; });
  const p = await ev(() => window.__game.debug.state().pos);
  // player stands on beach; camera low, looking back toward the island
  await ev(() => { const g = window.__game; const [x, y, z] = g.debug.state().pos; g.debug.freeCam([x + 4.2, y + 1.7, z + 3.4], [x - 1.5, y + 1.6, z - 2.0]); g.facing = 0.9; });
  await page.waitForTimeout(12000);
  await shot('closeup-lilfoot');
  const sh = await ev(() => window.__game.debug.sharks().filter(s => s.island === 0));
  const s0 = sh.find(s => /Great/.test(s.name)) || sh[0];
  await ev((s) => { const g = window.__game; const [x, y, z] = s.pos; g.debug.teleport(x, y + 40, z); }, s0);
  for (let i = 0; i < 5; i++) {
    await ev((name) => { const g = window.__game; const s = g.sharks.sharks.find(q => q.name === name); const dir = s.vel ? s.vel.clone().setY(0).normalize() : null; const x = s.pos.x, y = s.pos.y, z = s.pos.z; const sx = dir ? -dir.z : 1, sz = dir ? dir.x : 0; g.debug.freeCam([x + sx * 8 + (dir?dir.x:0)*3, y + 0.8, z + sz * 8 + (dir?dir.z:0)*3], [x, y - 0.5, z]); }, s0.name);
    await page.waitForTimeout(2000);
  }
  await shot('underwater-shark');
};
