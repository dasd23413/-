# P11 — 静态资源压缩（gzip / Brotli）测量与部署配置

> 生成脚本：`node tools/compression-report.mjs dist docs/v15/p11/compression.json`（每次 `npm run build` 后可重跑）。
> 当前包体：81 个文件 / **12.74 MB**（glb 9.02 MB、webp 2.26 MB、js 1.34 MB、woff2 0.09 MB、css 0.03 MB、html 0.01 MB）。

## 1. 实测收益（gzip -9 / brotli q11）

| 类型 | 文件数 | 原始 | gzip | 省 | Brotli | 省 |
|---|---:|---:|---:|---:|---:|---:|
| .glb | 56 | 9.02 MB | 3.89 MB | -56.8% | 2.50 MB | **-72.3%** |
| .webp | 15 | 2.26 MB | 2.25 MB | -0.1% | 2.26 MB | ~0%（已压缩格式，无需再压） |
| .js | 4 | 1.34 MB | 0.38 MB | -71.8% | 0.31 MB | -76.8% |
| .woff2 | 4 | 0.09 MB | 0.09 MB | -0.1% | 0.09 MB | ~0%（已压缩） |
| .css | 1 | 0.03 MB | 0.01 MB | -77.2% | 0.01 MB | -80.3% |
| .html | 1 | 0.01 MB | <0.01 MB | -55.6% | <0.01 MB | -66.1% |
| **合计** | 81 | **12.74 MB** | **6.62 MB** | **-48.0%** | **5.17 MB** | **-59.4%** |

结论：GLB 是唯一值得压缩的大头（Brotli 后 9.02 → 2.50 MB）；WebP / WOFF2 已是压缩格式，不要再浪费 CPU 二次压缩。
配合 P11-1 的按章节懒加载，首包（第 1 章）实际传输在 Brotli 下约 2–2.5 MB。

## 2. 部署时必须开启（本项目无服务端代码，压缩由托管方/反向代理完成）

### Nginx
```nginx
# 文本类：gzip 足够；Brotli 需要 ngx_brotli 模块，没有模块时跳过 brotli_* 指令
gzip on;
gzip_comp_level 6;
gzip_min_length 1024;
gzip_vary on;
gzip_types text/plain text/css application/javascript application/json image/svg+xml model/gltf-binary application/octet-stream;

# 有 ngx_brotli 时（推荐，GLB 多省 ~1.4 MB）
brotli on;
brotli_comp_level 6;
brotli_min_length 1024;
brotli_types text/plain text/css application/javascript application/json image/svg+xml model/gltf-binary application/octet-stream;

# 带 hash 的静态资源长缓存（Vite 产物 assets/* 都带 hash）
location /assets/ {
  add_header Cache-Control "public, max-age=31536000, immutable";
  try_files $uri =404;
}
location /models/ {
  add_header Cache-Control "public, max-age=604800";
  try_files $uri =404;
}
# SPA 回退
location / { try_files $uri $uri/ /index.html; }
```

### Caddy（默认对常见类型开启 gzip/zstd，GLB 需显式加 MIME 才进入压缩名单）
```caddy
example.com {
  root * /srv/snow-rescue/dist
  encode zstd gzip
  @glb path *.glb
  header @glb Content-Type model/gltf-binary
  file_server
  try_files {path} /index.html
}
```

### Cloudflare / 对象存储 + CDN / Vercel / Netlify
- Cloudflare：默认开启 Brotli（对 `Content-Type: application/octet-stream` 的 GLB 也会压），确认 Caching → Tiered Cache 开启即可；
  若 GLB 被当作 `application/octet-stream`，可在 Rules → Response Header 里补 `Content-Type: model/gltf-binary`。
- 对象存储（COS/OSS/S3 静态网站）：控制台开启「智能压缩 / Gzip+Brotli」；GLB 若未自动命中，自定义响应头加 `Content-Encoding: br`（需配合预压缩文件时）或改为托管在 CDN 侧动态压缩。
- Vercel / Netlify：自动 Brotli/gzip，无需配置；只需保证 `dist/` 作为发布目录。

## 3. 验收方式
部署后用浏览器 DevTools Network 查看任一 `.glb` 的 `Content-Encoding`（应为 `br` 或 `gzip`），
以及 `Transfer Size` 明显小于 `Resource Size`；或 `curl -sI -H "Accept-Encoding: br,gzip" https://<host>/models/vehicles/snowplow.glb | grep -i content-encoding`。

## 4. 后续可选（本轮未做，收益已不大）
- meshopt / Draco 网格压缩（GLB 可再降 30–50%，但需要给 GLTFLoader 挂 DRACOLoader/meshopt decoder，并重导 Blender 资产）。
- 雪地贴图已 WebP，Brotli 收益 ≈0%，维持现状。