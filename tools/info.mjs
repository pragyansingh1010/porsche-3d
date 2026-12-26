import { readFileSync } from 'node:fs'; import { inflateRawSync } from 'node:zlib';
const b = inflateRawSync(readFileSync(`public/cars/${process.argv[2]}.bin`)), n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n)); let t = 0;
const l = h.parts.map(p => [p.ni / 3, p.nv, p.node + '/' + p.mat + (p.sym ? '' : ' (single)')]).sort((a, b) => b[0] - a[0]); for (const x of l) t += x[0]; console.log(h.id, 'raw MB', (b.length / 1e6).toFixed(1), 'tris', t); console.log(l.slice(0, +process.argv[3] || 24).map(x => x.map((v, i) => i < 2 ? String(v).padStart(7) : v).join(' ')).join('\n'));
