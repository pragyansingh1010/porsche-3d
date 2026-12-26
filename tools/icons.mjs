// node tools/icons.mjs   draws every wheel design once and saves the pictures, so the site does not have to
import { createServer } from 'vite'; import { launch } from './chrome.mjs'; import { writeFileSync } from 'node:fs';
const s = await createServer({ server: { port: 0, strictPort: false, hmr: false }, logLevel: 'error' }); await s.listen(); const b = await launch(400, 300), p = await b.newPage(); p.on('pageerror', e => console.log('error:', e.message.slice(0, 400)));
await p.goto(`${s.resolvedUrls.local[0]}index.html?rec&ss=1`); await p.waitForFunction('document.title==="ready"', { timeout: 40000 });
const r = await p.evaluate(() => Object.fromEntries(Object.keys(app.wheels).filter(k => app.wheels[k].face).map(k => [k, app.drawIcon(k)]))); writeFileSync('src/icons.json', JSON.stringify(r)); console.log(Object.keys(r).length, 'icons', (JSON.stringify(r).length / 1e3).toFixed(0), 'kB'); await b.close(); await s.close(); process.exit(0);
