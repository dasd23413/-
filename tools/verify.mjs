// v15 P11 — 一键校验：tsc --noEmit + ESLint + 全部无头测试（18 套），任一失败即退出码 1。
// 用法：npm run verify
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const STEPS = [
  { name: 'tsc --noEmit', args: [path.join('node_modules', 'typescript', 'bin', 'tsc'), '--noEmit'] },
  // v15 P11 — ESLint minimal rules (no-explicit-any / no-var / eqeqeq / no-console / react-hooks)
  { name: 'eslint src', args: [path.join('node_modules', 'eslint', 'bin', 'eslint.js'), 'src/**/*.{ts,tsx}'] },
  ...['smoke', 'anim-state', 'map-check', 'rigs', 'rescue-check', 'chapter-env', 'p6-features'].map((n) => ({
    name: `tests/${n}.ts`,
    args: ['--import', 'tsx', path.join('tests', `${n}.ts`)],
  })),
  // drive-metrics 不带 --assert 只是量测工具，这里按 npm script 同样的参数跑断言（输出写临时目录，不脏工作区）
  {
    name: 'tests/drive-metrics.ts (--assert)',
    args: ['--import', 'tsx', path.join('tests', 'drive-metrics.ts'), '--assert', `--out=${path.join(process.env.TEMP || '/tmp', 'sr-drive-physics-verify.json')}`],
  },
  ...[
    'v11-p1-flows', 'v11-p2-narrative', 'v11-p3-layout', 'v11-p5-feel', 'l14-physics',
    'v14-routes', 'v14-assets', 'v14-terrain', 'v14-i18n', 'v15-p11-engineering',
  ].map((n) => ({
    name: `tests/${n}.ts`,
    args: ['--import', 'tsx', path.join('tests', `${n}.ts`)],
  })),
];

const failed = [];
const t0 = Date.now();
for (const step of STEPS) {
  const s = Date.now();
  const res = spawnSync(process.execPath, step.args, { cwd: ROOT, stdio: 'inherit' });
  const ok = res.status === 0;
  console.log(`[verify] ${ok ? 'PASS' : 'FAIL'}  ${step.name}  (${((Date.now() - s) / 1000).toFixed(1)}s)\n`);
  if (!ok) failed.push(step.name);
}
console.log(`[verify] ${STEPS.length - failed.length}/${STEPS.length} passed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (failed.length) {
  console.error(`[verify] failed: ${failed.join(', ')}`);
  process.exit(1);
}