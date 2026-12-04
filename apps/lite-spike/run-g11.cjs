const { chromium } = require('playwright');
const fs = require('fs'); const http = require('http');
const sets = {
  xvfbHeaded: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-gpu-sandbox', '--no-sandbox'],
  liteCi: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--disable-vulkan-fallback-to-gl-for-testing', '--ignore-gpu-blocklist'],
  adapterSwiftshader: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist'],
  riftwarden1x: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-unsafe-webgpu'],
};
(async () => {
  const js = fs.readFileSync(process.argv[2], 'utf8');
  // WebGPU needs a secure context: serve from localhost.
  const srv = http.createServer((q, s) => { if (q.url === '/g.js') { s.setHeader('content-type', 'text/javascript'); s.end(js); } else { s.setHeader('content-type', 'text/html'); s.end('<!doctype html><body><script type=module src=/g.js></script></body>'); } }).listen(0);
  const url = `http://localhost:${srv.address().port}/`;
  for (const [name, args] of Object.entries(sets)) {
    if (!name.startsWith('xvfb')) continue;
    const b = await chromium.launch({ channel: 'chromium', headless: false, args });
    const p = await b.newPage();
    const errs = []; p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 160)); });
    await p.goto(url);
    const r = await p.evaluate(async () => { for (let i = 0; i < 600 && !globalThis.gate; i++) await new Promise((r) => setTimeout(r, 50)); const t = await Promise.race([globalThis.gate, new Promise((r) => setTimeout(() => r({ ok: false, error: 'timeout' }), 30000))]); return t; });
    // Stability: keep rendering 20 s to catch the "device destroyed within seconds" 1.x failure mode.
    await new Promise((r) => setTimeout(r, 20000));
    const alive = await p.evaluate(() => true).catch(() => false);
    console.log(name, JSON.stringify(r), alive, errs.slice(0, 5), await p.evaluate(() => globalThis.steps));
    await b.close();
  }
  srv.close();
})();
