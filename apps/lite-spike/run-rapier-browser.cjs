const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const js = fs.readFileSync(process.argv[2], 'utf8');
  await p.setContent('<html><body></body></html>');
  await p.addScriptTag({ content: js, type: 'module' });
  const r = await p.evaluate(async () => { while (!globalThis.gate) await new Promise((r) => setTimeout(r, 50)); return globalThis.gate; });
  console.log(JSON.stringify(r));
  await b.close();
})();
