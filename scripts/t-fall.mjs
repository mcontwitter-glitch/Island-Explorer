export default async ({ page, log }) => {
  log(await page.evaluate(() => { const g = window.__game; const ph = g.physics.world; return JSON.stringify({ t: g.t, colliders: ph.colliders.len(), spawn: g.spawn, bodyY: g.body.translation().y, colY: g.collider.translation().y }); }));
  await page.evaluate(() => { const g = window.__game; g.debug.teleport(g.spawn.x, g.spawn.y + 0.5, g.spawn.z); });
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(2500);
    log(await page.evaluate(() => { const g = window.__game; const p = g.debug.state(); return JSON.stringify({ mode: p.mode, y: +p.pos[1].toFixed(2), grounded: g.grounded, vy: +g.vel.y.toFixed(2), t: +g.t.toFixed(2), colY: +g.collider.translation().y.toFixed(2) }); }));
  }
};
