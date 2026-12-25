// v15 P9 — 重新生成 5 章雪地法线贴图（1024²、四边无缝）。
// 背景：v14 P3 烘焙的 snow_c*_normal.png 实际是 ±1 强度的“人字呢”斜纹（织物纹理），
// 表现到地表上就是毯子/编织袋质感。这里用周期噪声生成自然的雪面法线：
//   · 大尺度雪包起伏（fBm，周期整数频率确保无缝）
//   · 沿章节主风向的柔和雪脊（wind sastrugi，低频、低幅）
//   · 细颗粒雪壳噪点（高频、极小振幅）
// 输出 RGB = n * 0.5 + 0.5（切线空间，OpenGL +Y）。
// v15 P10：PNG 源输出到 tools/blender/snow_tex_src/（不进包），随后运行
//   node tools/snow_tex_to_webp.mjs
// 生成 public/models/terrain/tex/*.webp 运行时产物。
// 用法：node tools/gen_snow_normal.mjs && node tools/snow_tex_to_webp.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, 'blender/snow_tex_src');
fs.mkdirSync(OUT_DIR, { recursive: true });
const SIZE = 1024;

const CHAPTERS = [
  { ch: 1, wind: [0.9, 0.35], rippleAmp: 0.5, grainAmp: 0.12 },
  { ch: 2, wind: [2.2, -0.7], rippleAmp: 0.8, grainAmp: 0.14 },
  { ch: 3, wind: [0.5, 1.5], rippleAmp: 0.6, grainAmp: 0.13 },
  { ch: 4, wind: [6.5, 2.2], rippleAmp: 1.25, grainAmp: 0.15 },
  { ch: 5, wind: [4.2, -2.4], rippleAmp: 1.0, grainAmp: 0.14 },
];

// ---------- deterministic periodic value noise ----------
function hash2(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 100000) / 100000;
}
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function valueNoise(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const w = (a) => ((a % period) + period) % period;
  const h00 = hash2(w(xi), w(yi), seed);
  const h10 = hash2(w(xi + 1), w(yi), seed);
  const h01 = hash2(w(xi), w(yi + 1), seed);
  const h11 = hash2(w(xi + 1), w(yi + 1), seed);
  const u = smooth(xf), v = smooth(yf);
  return (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
}
/** fBm on a periodic domain of `base` cells across the texture */
function fbm(x, y, base, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0, freq = base;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise((x / SIZE) * freq, (y / SIZE) * freq, freq, seed + o * 17);
    sum += (n - 0.5) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm; // ~[-0.5, 0.5]
}

// ---------- minimal PNG encoder (RGB8) ----------
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- build height field ----------
function buildNormal(ch) {
  const [wx, wz] = ch.wind;
  const wl = Math.hypot(wx, wz) || 1;
  const dx = wx / wl, dy = wz / wl;
  const h = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      // large wind-packed drifts (periodic fBm)
      let v = fbm(x, y, 4, 4, 11 + ch.ch * 31) * 1.0;
      // medium soft snow swells
      v += fbm(x + 300, y + 700, 16, 3, 101 + ch.ch * 13) * 0.34;
      // wind-aligned ridges: periodic waves along the wind axis, slowly warped by low-freq noise
      const along = (x * dx + y * dy) / SIZE; // cycles across texture (diagonal wraps because integer wave count below)
      const warp = fbm(x, y, 3, 2, 211 + ch.ch * 7) * 1.6;
      const phase = along * Math.PI * 2 * 9 + warp; // 9 ridges across
      const ridgeShape = Math.sin(phase) * 0.55 + Math.sin(phase * 2.0 + 0.6) * 0.22;
      v += ridgeShape * 0.085 * ch.rippleAmp;
      // fine crust grain
      v += fbm(x + 17, y + 43, 64, 1, 307 + ch.ch * 5) * ch.grainAmp * 0.16;
      h[y * SIZE + x] = v;
    }
  }
  const rgb = Buffer.alloc(SIZE * SIZE * 3);
  // Sobel gradient → normal. strength tuned so lit snow keeps soft modelling without weave-like high contrast
  const S = 3.4;
  let maxTilt = 0, sumTilt = 0;
  const idx = (x, y) => ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const tl = h[idx(x - 1, y - 1)], t = h[idx(x, y - 1)], tr = h[idx(x + 1, y - 1)];
      const l = h[idx(x - 1, y)], r = h[idx(x + 1, y)];
      const bl = h[idx(x - 1, y + 1)], b = h[idx(x, y + 1)], br = h[idx(x + 1, y + 1)];
      const gx = (tr + 2 * r + br - tl - 2 * l - bl) * S;
      const gy = (bl + 2 * b + br - tl - 2 * t - tr) * S;
      let nx = -gx, ny = gy, nz = 1; // +Y up in tangent space (flipY texture → invert y)
      const len = Math.hypot(nx, ny, nz);
      nx /= len; ny /= len; nz /= len;
      const tilt = Math.hypot(nx, ny);
      if (tilt > maxTilt) maxTilt = tilt;
      sumTilt += tilt;
      const o = (y * SIZE + x) * 3;
      rgb[o] = Math.round((nx * 0.5 + 0.5) * 255);
      rgb[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      rgb[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    }
  }
  console.log(`  ch${ch.ch} tilt avg=${(sumTilt / (SIZE * SIZE)).toFixed(3)} max=${maxTilt.toFixed(3)}`);
  return encodePng(SIZE, SIZE, rgb);
}

for (const ch of CHAPTERS) {
  const png = buildNormal(ch);
  const out = path.join(OUT_DIR, `snow_c${ch.ch}_normal.png`);
  fs.writeFileSync(out, png);
  console.log(`wrote ${path.basename(out)} ${(png.length / 1024).toFixed(0)} KB`);
}
console.log('done');