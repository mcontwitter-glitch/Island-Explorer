export default async ({ page, log, shot }) => {
  const ev = (f, a) => page.evaluate(f, a);
  const res = await ev(() => {
    const g = window.__game, d = g.defs[0], out = [];
    g.debug.give(200);
    const a0 = Math.atan2(g.spawn.x - d.cx, g.spawn.z - d.cz);
    const shore = (a, lvl) => { const dx = Math.sin(a), dz = Math.cos(a); let r = 0; while (r < 400 && g.debug.ground(d.cx + dx * r, d.cz + dz * r) > lvl) r += 0.5; return { x: d.cx + dx * r, z: d.cz + dz * r, dx, dz, r }; };
    const tryBuild = (type, x, z, yaw) => { g.debug.teleport(x, Math.max(g.debug.ground(x, z), -0.3) + 0.3, z); g.debug.setFacing(yaw); const e = g.debug.evalPlacement(type); if (e.ok) g.commitBuild(type, e); return e.ok ? type : type + ':' + e.why; };
    for (const da of [0, 0.15, -0.15, 0.3]) { const s = shore(a0 + da, 0.5); const r = tryBuild('dock', s.x - s.dx * 0.6, s.z - s.dz * 0.6, Math.atan2(-s.dx, -s.dz)); out.push(r); if (r === 'dock') { g.__dockA = a0 + da; break; } }
    const da = (g.__dockA ?? a0);
    for (const off of [0.07, -0.07, 0.12]) { const s = shore(da + off, -0.35); const r = tryBuild('boat', s.x, s.z, Math.atan2(-s.dx, -s.dz)); out.push(r); if (r === 'boat') break; }
    for (const k of [14, 18, 22, 26]) { const s = shore(da + 0.05, 0.5); const x = s.x - s.dx * k, z = s.z - s.dz * k; const r = tryBuild('home', x, z, Math.atan2(s.dx, s.dz) + Math.PI); out.push(r); if (r === 'home') break; }
    for (const k of [26, 32, 38]) { const s = shore(da - 0.12, 0.5); const x = s.x - s.dx * k, z = s.z - s.dz * k; const r = tryBuild('treehouse', x, z, Math.atan2(s.dx, s.dz) + Math.PI); out.push(r); if (r === 'treehouse') break; }
    { const s = shore(da, 0.5); g.debug.teleport(s.x - s.dx * 3, g.debug.ground(s.x - s.dx * 3, s.z - s.dz * 3) + 0.3, s.z - s.dz * 3); g.facing = Math.atan2(s.dx, s.dz);
      const cx = s.x + s.dx * 26 + s.dz * 16, cz = s.z + s.dz * 26 - s.dx * 16; g.debug.freeCam([cx, 8.5, cz], [s.x - s.dx * 10, 1.5, s.z - s.dz * 10]); }
    document.getElementById('hud').hidden = true;
    return out;
  });
  log('build', JSON.stringify(res), JSON.stringify((await ev(() => window.__game.debug.state())).placed));
  await page.waitForTimeout(16000);
  await shot('built-home-dock-boat');
  await ev(() => { const g = window.__game; const h = g.placed.find(p => p.type === 'home'), t = g.placed.find(p => p.type === 'treehouse'); const mx = (h.x + t.x) / 2, mz = (h.z + t.z) / 2; const dx = Math.sin(h.rot), dz = Math.cos(h.rot); g.debug.freeCam([h.x + dx * 13 + dz * 6, h.y + 5, h.z + dz * 13 - dx * 6], [mx, h.y + 2, mz]); g.debug.teleport(h.x + dx * 4, g.debug.ground(h.x + dx * 4, h.z + dz * 4) + 0.3, h.z + dz * 4); });
  await page.waitForTimeout(14000);
  await shot('built-home-treehouse');
};
