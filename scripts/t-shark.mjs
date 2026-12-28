export default async ({ page, log, shot }) => {
  const ev = (f, a) => page.evaluate(f, a);
  await ev(() => { document.getElementById('hud').hidden = true; });
  const sh = await ev(() => window.__game.debug.sharks().filter(s => s.island === 0));
  const s0 = sh.find(s => /Great/.test(s.name)) || sh[0];
  await ev((s) => { const g = window.__game; const [x, y, z] = s.pos; g.debug.teleport(x, 60, z); g.debug.followShark(s.name, 11, 5, 1.0); }, s0);
  await page.waitForTimeout(14000);
  await shot('underwater-shark');
};
