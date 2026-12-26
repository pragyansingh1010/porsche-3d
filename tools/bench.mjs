// node tools/bench.mjs   keeps a dev server and a hidden Chrome open, so tools/snap.mjs needs a second for a picture instead of ten
import { createServer } from 'vite'; import { launch } from './chrome.mjs'; import { writeFileSync, mkdirSync } from 'node:fs';
const s = await createServer({ server: { port: 5921, strictPort: false, hmr: false }, logLevel: 'error' }); await s.listen();
const b = await launch(1600, 900, process.env.IGPU ? [] : ['--force_high_performance_gpu']); mkdirSync('.cache', { recursive: true });
writeFileSync(process.env.IGPU ? '.cache/bench-i.json' : '.cache/bench.json', JSON.stringify({ url: s.resolvedUrls.local[0], ws: b.wsEndpoint() })); console.log('ready', s.resolvedUrls.local[0]); b.on('disconnected', () => process.exit(0));
