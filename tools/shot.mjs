// node tools/shot.mjs out.png "car=911&v=side,front" 1600 1000
import { launch } from './chrome.mjs'; import { serve } from './serve.mjs';
const [out, query, w = 1600, h = 1000, page = 'tools/preview.html'] = process.argv.slice(2);
const s = await serve(process.cwd()), b = await launch(+w, +h), p = await b.newPage();
p.on('console', m => console.log('page:', m.text())); p.on('pageerror', e => console.log('error:', e.message));
await p.goto(`${s.url}/${page}?${query}`); await p.waitForFunction('document.title==="ready"', { timeout: 60000 });
if (process.env.GPU) console.log(await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }));
await p.screenshot({ path: out }); await b.close(); s.close();
