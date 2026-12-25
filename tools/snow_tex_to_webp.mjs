// v15 P10 — 雪地 PBR 贴图 PNG → WebP 转换（不进 H5 包，需手动/CI 预处理后产物入 public）
//
// 源：  tools/blender/snow_tex_src/snow_c{1..5}_{albedo,normal,rough}.png  (1024² 无损源，随仓库、不进包)
// 产物：public/models/terrain/tex/snow_c{1..5}_{albedo,normal,rough}.webp (运行时加载)
//   · normal  → lossless WebP（像素级无损，法线不受有损压缩影响）
//   · albedo / rough → 有损 q92（1024² 平滑噪声贴图，肉眼无差，体积约 -94%）
//
// 用法：node tools/snow_tex_to_webp.mjs
//   ffmpeg 查找顺序：--ffmpeg <path> > 环境变量 FFMPEG > PATH 里的 ffmpeg
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'tools', 'blender', 'snow_tex_src');
const OUT = path.join(ROOT, 'public', 'models', 'terrain', 'tex');

const argIdx = process.argv.indexOf('--ffmpeg');
const ffmpeg = (argIdx > 0 && process.argv[argIdx + 1]) || process.env.FFMPEG || 'ffmpeg';

const FILES = [];
for (const ch of [1, 2, 3, 4, 5]) {
  FILES.push({ name: `snow_c${ch}_albedo`, lossless: false, quality: 92 });
  FILES.push({ name: `snow_c${ch}_normal`, lossless: true, quality: 100 });
  FILES.push({ name: `snow_c${ch}_rough`, lossless: false, quality: 92 });
}

fs.mkdirSync(OUT, { recursive: true });
let inBytes = 0;
let outBytes = 0;
for (const f of FILES) {
  const src = path.join(SRC, `${f.name}.png`);
  const dst = path.join(OUT, `${f.name}.webp`);
  if (!fs.existsSync(src)) {
    console.error(`[snow-webp] missing source ${path.relative(ROOT, src)}`);
    process.exitCode = 1;
    continue;
  }
  const args = ['-y', '-loglevel', 'error', '-i', src, '-c:v', 'libwebp', '-compression_level', '6'];
  if (f.lossless) args.push('-lossless', '1');
  else args.push('-quality', String(f.quality));
  args.push(dst);
  try {
    execFileSync(ffmpeg, args, { stdio: 'inherit' });
  } catch (err) {
    console.error(`[snow-webp] ffmpeg failed for ${f.name} (ffmpeg=${ffmpeg}): ${err.message}`);
    process.exitCode = 1;
    continue;
  }
  const a = fs.statSync(src).size;
  const b = fs.statSync(dst).size;
  inBytes += a;
  outBytes += b;
  console.log(`${f.name.padEnd(18)} ${(a / 1024).toFixed(0).padStart(5)} KB -> ${(b / 1024).toFixed(0).padStart(4)} KB  (${f.lossless ? 'lossless' : 'q' + f.quality})`);
}
if (process.exitCode) process.exit(process.exitCode);
console.log(`total: ${(inBytes / 1048576).toFixed(2)} MB -> ${(outBytes / 1048576).toFixed(2)} MB  (-${(100 - (outBytes / inBytes) * 100).toFixed(0)}%)`);