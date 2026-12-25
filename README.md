# Snow Rescue Simulator

A 3D isometric snow-rescue game built for mobile portrait browsers (desktop browsers supported too). Clear snow, winch stranded vehicles, treat and escort survivors, and fight blizzards across **5 chapters / 20 stages** with 4 rigs, upgrades, equipment and paint schemes.

<p align="center">
  <img src="docs/v15/p11/p11-en-03-stages.png" width="260" alt="Stages screen" />
  <img src="docs/v15/p11/p11-en-08-play-L17.png" width="260" alt="Gameplay HUD" />
</p>

## Highlights

- **Cinematic snow-rescue stages** — 20 hand-designed routes (5 chapters × 4), multi-step rescues: inspect → treat/escort → load → deliver, winch recovery, snow-wall clearing, cargo hauling and rollover self-recovery.
- **3D assets authored in Blender 4.2.3** — every visible model (terrain skeletons, ridges, trees, cabins, wrecks, vehicles, upgrades, equipment, characters) is exported as GLB and loaded by Three.js.
- **Per-chapter lazy loading** — the boot payload only loads Chapter 1 terrain + snow textures (~55 requests / ~6.4 MB); later chapters stream in with a progress overlay on first entry.
- **Bilingual UI (English default)** — full English/Chinese coverage including HUD, briefings, garage, upgrades, equipment and result text. Switch to 中文 in **Settings → Language**.
- **PWA-friendly mobile layout** — portrait 390×844 first, safe-area aware, touch joystick + action buttons, responsive graphics quality presets.

## Tech Stack

- [Three.js](https://threejs.org/) (WebGL renderer, GLTFLoader, custom materials & particles)
- React 19 + Vite 8 + TypeScript (strict)
- ESLint (flat config, `no-explicit-any` enforced via `no-restricted-syntax`)
- Node + `tsx` headless gameplay tests, `puppeteer-core` E2E scripts (`tools/e2e/`)
- Python + Blender (`tools/blender/`) for procedural GLB generation

## Getting Started

```bash
npm install --legacy-peer-deps
npm run dev        # http://localhost:3000
npm run build      # production bundle -> dist/
npm run preview    # serve dist/ on http://localhost:4173
```

### Verify

```bash
npm run verify     # tsc + eslint + 18 headless test suites (20 checks total)
npm run lint       # eslint src
```

### Tests & E2E

- `tests/` — headless gameplay/asset/terrain/i18n/engineering suites (run via `npm run verify`).
- `tools/e2e/` — Puppeteer scripts used against `vite preview`; reports & screenshots live under `docs/v15/`.

## Controls

| Action | Input |
| --- | --- |
| Drive / steer | On-screen joystick (touch) or `WASD` / arrows |
| Action (context) | Action button — exit/enter rig, hold to clear snow, attach winch, treat/escort, load cargo |
| Handbrake | Handbrake button / `Space` |
| Pause | Pause button / `Esc` |
| Reset rig | Reset button on HUD |

## Project Layout

```
src/
  game/      # physics, simulation, world, levels, missions, assets, save system
  ui/        # screens (title, map, stages, briefing, HUD, garage, settings, result)
  i18n/      # UI dictionary (zh/en) + gameText tr() table for data-layer strings
  audio/     # procedural WebAudio SFX / music
public/
  models/    # GLB assets (terrain, env, vehicles, upgrades, equipment, characters)
  fonts/     # self-hosted woff2 fonts
tests/       # headless gameplay & contract tests
tools/       # verify runner, Blender asset pipeline, compression & E2E scripts
docs/        # per-phase reports, review notes, screenshots
```

## Language

- Default language: **English** (`settings.language = 'en'`, boot overlay and title start in English).
- Chinese is fully supported: **Settings → Language → 中文**; the choice is persisted and the boot overlay follows it on next load.
- Brand wordmark `雪地救援模拟器` in the title logo is kept as the game's logo; the English tagline sits directly below it.

## Notes

- Builds are static files; host `dist/` behind any static server/CDN. Enabling gzip/brotli cuts transfer size by ~48% / ~59% (see `docs/v15/p11-compression.md`).
- TapTap-specific integrations (analytics / rewarded ads) live on a separate branch and are not part of this default build.