/**
 * v15 P11 — measure how much a static host would save with gzip / brotli on the production bundle.
 * Usage: node tools/compression-report.mjs [distDir] [outJson]
 * Reports per-extension raw / gzip(-9) / brotli(q11) byte totals and the per-file top list.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const distDir = path.resolve(process.argv[2] || 'dist');
const outJson = process.argv[3] ? path.resolve(process.argv[3]) : null;
if (!fs.existsSync(distDir)) {
  console.error(`dist dir not found: ${distDir} — run "npm run build" first`);
  process.exit(1);
}

function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

const files = walk(distDir);
const byExt = new Map();
const perFile = [];
for (const f of files) {
  const buf = fs.readFileSync(f);
  const ext = path.extname(f).toLowerCase() || '(none)';
  const gz = zlib.gzipSync(buf, { level: 9 });
  const br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
  const row = { file: path.relative(distDir, f).replace(/\\/g, '/'), ext, raw: buf.length, gzip: gz.length, brotli: br.length };
  perFile.push(row);
  const cur = byExt.get(ext) || { ext, count: 0, raw: 0, gzip: 0, brotli: 0 };
  cur.count++; cur.raw += row.raw; cur.gzip += row.gzip; cur.brotli += row.brotli;
  byExt.set(ext, cur);
}

const totals = { count: files.length, raw: 0, gzip: 0, brotli: 0 };
for (const r of perFile) { totals.raw += r.raw; totals.gzip += r.gzip; totals.brotli += r.brotli; }
const mb = (n) => +(n / (1024 * 1024)).toFixed(2);
const summary = {
  generatedAt: new Date().toISOString(),
  distDir,
  totals: { ...totals, rawMB: mb(totals.raw), gzipMB: mb(totals.gzip), brotliMB: mb(totals.brotli),
    gzipSavingPct: +(100 * (1 - totals.gzip / totals.raw)).toFixed(1),
    brotliSavingPct: +(100 * (1 - totals.brotli / totals.raw)).toFixed(1) },
  byExt: [...byExt.values()].sort((a, b) => b.raw - a.raw).map((e) => ({
    ...e, rawMB: mb(e.raw), gzipMB: mb(e.gzip), brotliMB: mb(e.brotli),
    gzipSavingPct: e.raw ? +(100 * (1 - e.gzip / e.raw)).toFixed(1) : 0,
    brotliSavingPct: e.raw ? +(100 * (1 - e.brotli / e.raw)).toFixed(1) : 0,
  })),
  topFiles: [...perFile].sort((a, b) => b.brotli - a.brotli).slice(0, 12).map((r) => ({
    ...r, rawMB: mb(r.raw), gzipMB: mb(r.gzip), brotliMB: mb(r.brotli),
  })),
};

if (outJson) {
  fs.mkdirSync(path.dirname(outJson), { recursive: true });
  fs.writeFileSync(outJson, JSON.stringify(summary, null, 2), 'utf8');
}

console.log('v15 P11 compression report (gzip -9 / brotli q11):');
console.log(`  files: ${totals.count}  raw: ${mb(totals.raw)} MB  gzip: ${mb(totals.gzip)} MB (-${summary.totals.gzipSavingPct}%)  brotli: ${mb(totals.brotli)} MB (-${summary.totals.brotliSavingPct}%)`);
for (const e of summary.byExt) {
  console.log(`  ${e.ext.padEnd(6)} n=${String(e.count).padStart(3)}  raw ${e.rawMB} MB → gzip ${e.gzipMB} MB (-${e.gzipSavingPct}%) / br ${e.brotliMB} MB (-${e.brotliSavingPct}%)`);
}
if (outJson) console.log(`  written: ${outJson}`);