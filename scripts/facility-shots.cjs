// Matched environment captures for the facility overhaul (docs/systems/facility.md): wide views of the yard,
// the skyline on every side, an elevated overview, late-wave corruption and the low preset.
// Pitch: positive looks down (`__rift.look`).
// Usage: E2E_OUT=/path node scripts/facility-shots.cjs [shot prefixes]   (RIFT_URL selects the server)
// Run it against a checkout before and after a change with the same arguments; every capture records its camera.
const H = require('./lib/harness.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');

const want = H.sectionFilter();
const SEED = Number(process.env.FACILITY_SEED || 9182);

(async () => {
  await fs.mkdir(H.OUT, { recursive: true });
  const { b, p, errs } = await H.launch({ skipUpgrades: true, viewport: { width: 1280, height: 720 } });
  const manifest = [];
  try {
    await p.addStyleTag({ content: '*,*::before,*::after { animation:none!important;transition:none!important; }' });
    const deploy = async (seed, quality = 'high') => {
      console.log('deploy', seed ?? 'classic', quality);
      await H.ev(p, async ({ seed, quality }) => {
        const R = window.__rift;
        if (R.game) await R.flow.abandonRun();
        let random = 481516;
        Math.random = () => { random = Math.imul(random, 1664525) + 1013904223 | 0; return (random >>> 0) / 4294967296; };
        Object.assign(R.flow.settings, { quality, shadows: quality === 'high' ? 'high' : 'off', renderScale: 1, bloom: quality === 'high', volume: 0 });
        R.flow.engine.setHardwareScalingLevel(1);
        R.flow.arenaMode = seed === null ? 'classic' : 'procedural';
        R.flow.nextArenaSeed = seed;
        await R.flow.devDeploy(1);
        R.game.tut?.update(0, true);
        R.advance(0.25);
        R.game.input.clear();
      }, { seed, quality });
      await H.waitFor(p, () => window.__rift.game && !window.__rift.state().busy, null, 240000);
    };
    const view = async (name, { x, z, y = 0.95, yaw, pitch, wave, hud = false, enemies = 0 }) => {
      if (!want(name)) return;
      await H.ev(p, ({ x, z, y, yaw, pitch, wave, hud, enemies }) => {
        const R = window.__rift, g = R.game;
        if (wave !== undefined) g.waves.number = wave;
        // Generated maps: walk a spiral out from the requested spot until no solid is within 2.5 m (and, on the
        // ground, the next 12 m of view is open), so every capture looks at the scene instead of a wall.
        const clear = (px, pz) => g.layout.boxes.every((b) => px < b.min[0] - 2.5 || px > b.max[0] + 2.5 || pz < b.min[2] - 2.5 || pz > b.max[2] + 2.5 || (y > b.max[1] + 2));
        const ahead = (px, pz) => y > 6 || [4, 8, 12].every((d) => clear(px + Math.sin(yaw) * d, pz + Math.cos(yaw) * d));
        for (let k = 0; k < 400 && !(clear(x, z) && ahead(x, z)); k++) {
          const a = k * 0.7, r = 1 + k * 0.25;
          const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
          if (Math.abs(nx) < g.layout.half - 3 && Math.abs(nz) < g.layout.half - 3 && clear(nx, nz) && ahead(nx, nz)) { x = nx; z = nz; break; }
        }
        R.teleport(x, z, y); R.look(yaw, pitch); R.advance(1 / 60);
        document.getElementById('ui').style.visibility = hud ? '' : 'hidden';
        g.weapon.rig.root.parent.setEnabled(hud);
        for (let i = 0; i < enemies; i++) {
          const kinds = ['walker', 'rusher', 'bulwark', 'engineer', 'artillery'];
          const e = R.dev.spawn(kinds[i % kinds.length]);
          const t = (i / enemies - 0.5) * 1.2 + yaw;
          e.pos.set(x + Math.sin(t) * (10 + (i % 3) * 4), 0, z + Math.cos(t) * (10 + (i % 3) * 4));
          e.root.position.copyFrom(e.pos);
          e.motion?.reset(e.pos, e.yaw);
        }
        R.advance(1 / 60);
        return { x, z };
      }, { x, z, y, yaw, pitch, wave, hud, enemies }).then((at) => { x = at.x; z = at.z; });
      let stable = 0;
      for (let frame = 0; frame < 40 && stable < 3; frame++) {
        const ready = await H.ev(p, () => { const R = window.__rift; R.render(1); return !!R.game.scene.environmentTexture && R.game.scene.isReady(); });
        stable = ready ? stable + 1 : 0;
        await p.waitForTimeout(200);
      }
      await H.shot(p, name, { frames: 2, timeout: 240000 });
      const info = await H.ev(p, () => {
        const g = window.__rift.game;
        const tris = (list) => Math.round(list.reduce((s, m) => s + (m.getTotalIndices?.() ?? 0), 0) / 3);
        const fac = g.scene.meshes.filter((m) => m.name.startsWith('facility:') || ['breachCrystals', 'driftSlabs', 'driftPanels', 'emergencyBeacons'].includes(m.name));
        return { seed: g.layout.seed ?? null, biome: g.layout.biome ?? 'outpost', active: g.scene.getActiveMeshes().length, draws: g.drawCalls, sceneTris: tris(g.scene.meshes.filter((m) => m.isEnabled())), facilityMeshes: fac.length, facilityTris: tris(fac), quality: window.__rift.flow.settings.quality };
      });
      manifest.push({ name, x, z, y, yaw, pitch, wave, ...info });
      console.log('captured', name, JSON.stringify(info));
    };
    const seeds = [[null, 'classic'], [SEED, 'proc']];
    for (const [seed, tag] of seeds) {
      if (!['a', 'b', 'c', 'd', 'e', 'f', 'g'].some((s) => want(`${tag}-${s}`))) continue;
      await deploy(seed);
      const spawn = await H.ev(p, () => ({ ...window.__rift.game.layout.playerSpawn, half: window.__rift.game.layout.half }));
      const h = spawn.half;
      await view(`${tag}-a-spawn-north`, { x: spawn.x, z: spawn.z, yaw: 0, pitch: 0.06, hud: true });
      await view(`${tag}-b-wall-east`, { x: h * 0.45, z: -h * 0.2, yaw: Math.PI / 2 - 0.35, pitch: -0.08 });
      await view(`${tag}-c-wall-west`, { x: -h * 0.45, z: h * 0.2, yaw: -Math.PI / 2 - 0.3, pitch: -0.08 });
      await view(`${tag}-d-skyline-north`, { x: 6, z: -h * 0.55, yaw: 0.15, pitch: -0.22 });
      await view(`${tag}-e-overview`, { x: -h * 0.3, z: -h * 0.78, y: 21, yaw: 0.35, pitch: 0.3 });
      await view(`${tag}-f-late-wave`, { x: 4, z: h * 0.35, yaw: 0.1, pitch: -0.02, wave: 18, enemies: 8, hud: true });
      await view(`${tag}-g-south`, { x: -8, z: h * 0.3, yaw: Math.PI + 0.4, pitch: -0.12 });
    }
    if (want('towers')) {
      // Tower level hardware: one autocannon and one field tower per level, side by side in front of the camera.
      await deploy(null);
      await H.ev(p, () => {
        const R = window.__rift, g = R.game, V = g.player.position.constructor;
        for (let level = 1; level <= 5; level++) {
          for (const [k, weapon] of [[0, 'autocannon'], [1, 'frost_projector']]) {
            const t = g.turrets.add(new V(-9 + level * 3, 0, -10 + k * 4), Math.PI, g.turretCtx, { base: 'standard', weapon, core: 'standard_core', modifier: 'none' });
            t.refit(t.config, level, g.turretCtx);
          }
        }
        R.advance(0.5);
      });
      await view('towers-levels', { x: 0, z: -19, yaw: 0, pitch: 0.2, hud: false });
    }
    if (want('low')) {
      await deploy(SEED, 'low');
      const h = await H.ev(p, () => window.__rift.game.layout.half);
      await view('low-overview', { x: -h * 0.3, z: -h * 0.78, y: 21, yaw: 0.35, pitch: 0.3 });
    }
    await fs.writeFile(path.join(H.OUT, 'manifest.json'), JSON.stringify({ manifest, errors: errs }, null, 2));
    console.log(errs.length ? `browser errors:\n${errs.join('\n')}` : 'no browser errors');
  } finally {
    await b.close();
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
