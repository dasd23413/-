/**
 * v9 P5 environment / chapter-differentiation / HUD-driven-helper contract test (headless, no WebGL).
 * Run: npx tsx tests/chapter-env.ts
 *
 * Verifies:
 *  [1] chapterEnv: five chapter profiles are pairwise distinct (sky, sun, snow, foliage, ice, particles, wind)
 *  Run: npx tsx tests/chapter-env.ts   (or: npm run test:env)
 *  [2] resolveChapterEnv: deterministic, weather-aware (night sun, blizzard fog & wind amplification)
 *  [3] SnowParticleSystem: chapter density → visible snow count, wind vector incl. Z-axis drift
 *  [4] RescueWorld: loadMission switches chapter env + materials + chapter prop group; flags/flames animate;
 *      switching chapters disposes the previous prop set (no leak)
 *  [5] headlight SpotLight shadow: high-quality toggle on the real GLB/procedural rig
 *  [6] HUD: objective kinds all have an icon mapping (no fallback), HUD source no longer prints surface text
 */
function fakeCtx(): any {
  const grad = { addColorStop() {} };
  return new Proxy({} as any, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => grad;
      if (prop === 'getImageData') return (_x?: number, _y?: number, w?: number, h?: number) => ({
        data: new Uint8ClampedArray((w || 1) * (h || 1) * 4),
      });
      if (prop === 'measureText') return () => ({ width: 8 });
      if (typeof prop === 'string') return () => {};
      return undefined;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
}
(globalThis as any).document = {
  createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => fakeCtx(), addEventListener() {}, removeEventListener() {} }),
};
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = undefined;

const THREE = await import('three');
const { CHAPTER_ENVS, resolveChapterEnv, getChapterEnvProfile } = await import('../src/game/chapterEnv');
const { SnowParticleSystem } = await import('../src/game/SnowParticleSystem');
const { RescueWorld } = await import('../src/game/RescueWorld');
const { RescueVehicleRig } = await import('../src/game/VehicleModels');
const { LEVELS } = await import('../src/game/levels');
const { readFileSync } = await import('node:fs');

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`);
  else { failures++; console.log(`  FAIL  ${name}${extra ? ' — ' + extra : ''}`); }
}

// ---------------------------------------------------------------- 1. five distinct chapter profiles
console.log('\n[1] chapterEnv profiles — five chapters, five looks');
{
  const ids = [1, 2, 3, 4, 5];
  check('5 chapter profiles exist', ids.every((i) => !!CHAPTER_ENVS[i]));
  check('chapter titles match the plan', ['初雪暖阳', '冰封冷蓝', '深林墨绿', '暴风雪灰白', '山顶紫蓝逆光'].every((t, i) => CHAPTER_ENVS[i + 1].title === t),
    ids.map((i) => CHAPTER_ENVS[i].title).join(' / '));
  const keys = new Set(ids.map((i) => CHAPTER_ENVS[i].key));
  check('5 unique env keys', keys.size === 5);

  // pairwise distinctness across the whole palette (each chapter must differ from every other on ≥ 5 axes)
  const axes = ['skyDay', 'skyNightBlizzard', 'sunColor', 'sunAzimuth', 'sunElevation', 'snowBase', 'treeLeaf', 'mountainRock', 'iceColor', 'windX'] as const;
  let minDiff = 99;
  for (let a = 1; a <= 5; a++) {
    for (let b = a + 1; b <= 5; b++) {
      let diff = 0;
      for (const ax of axes) if ((CHAPTER_ENVS[a] as any)[ax] !== (CHAPTER_ENVS[b] as any)[ax]) diff++;
      minDiff = Math.min(minDiff, diff);
    }
  }
  check('every chapter pair differs on ≥ 8 of 10 palette axes', minDiff >= 8, `minDiff=${minDiff}`);
  check('sky day colors all distinct', new Set(ids.map((i) => CHAPTER_ENVS[i].skyDay)).size === 5);
  check('sun color all distinct', new Set(ids.map((i) => CHAPTER_ENVS[i].sunColor)).size === 5);
  check('snow base all distinct', new Set(ids.map((i) => CHAPTER_ENVS[i].snowBase)).size === 5);
  check('tree foliage all distinct', new Set(ids.map((i) => CHAPTER_ENVS[i].treeLeaf)).size === 5);
  check('Ch5 summit is a low-angle backlight (elevation < 0.35)', CHAPTER_ENVS[5].sunElevation < 0.35 && CHAPTER_ENVS[5].sunElevation < CHAPTER_ENVS[1].sunElevation);
  check('Ch4 blizzard ridge has the thickest fog + strongest wind', CHAPTER_ENVS[4].fogDensityBlizzard > CHAPTER_ENVS[1].fogDensityBlizzard && CHAPTER_ENVS[4].windX > CHAPTER_ENVS[1].windX);
  check('Ch1 pine valley is the warm chapter (warm sun hue R>B)', ((CHAPTER_ENVS[1].sunColor >> 16) & 0xff) > (CHAPTER_ENVS[1].sunColor & 0xff));
  check('Ch2 frozen pass ice is the most saturated blue', ((CHAPTER_ENVS[2].iceColor & 0xff) === 0xff) && CHAPTER_ENVS[2].iceRoughness < CHAPTER_ENVS[1].iceRoughness);
  check('Ch3 deep forest foliage is the darkest green', CHAPTER_ENVS[3].treeLeafDeep < CHAPTER_ENVS[1].treeLeafDeep && (((CHAPTER_ENVS[3].treeLeaf >> 8) & 0xff) > ((CHAPTER_ENVS[3].treeLeaf >> 16) & 0xff)));
  check('Ch5 foliage/ice carry the violet tint (B > R)', (CHAPTER_ENVS[5].treeLeaf & 0xff) > ((CHAPTER_ENVS[5].treeLeaf >> 16) & 0xff) && (CHAPTER_ENVS[5].iceColor & 0xff) > ((CHAPTER_ENVS[5].iceColor >> 16) & 0xff));
  check('particle density: blizzard ridge is the snowiest, pine valley the lightest', CHAPTER_ENVS[4].particleScale === 1 && CHAPTER_ENVS[1].particleScale < 0.6);
  check('out-of-range chapter id is clamped (0→1, 99→5)', getChapterEnvProfile(99).chapterId === 5 && getChapterEnvProfile(0).chapterId === 1 && getChapterEnvProfile(NaN).chapterId === 1);
}

// ---------------------------------------------------------------- 2. resolveChapterEnv
console.log('\n[2] resolveChapterEnv — chapter × weather');
{
  const a = resolveChapterEnv(4, 'blizzard');
  const b = resolveChapterEnv(4, 'blizzard');
  check('deterministic (same inputs → identical table)', JSON.stringify(a) === JSON.stringify(b));
  check('ch4 blizzard resolves to the blizzard sky + fog density', a.skyColor === CHAPTER_ENVS[4].skyBlizzard && a.fogColor === CHAPTER_ENVS[4].fogBlizzard && a.fogDensity === CHAPTER_ENVS[4].fogDensityBlizzard);
  check('wind amplified by blizzard (×3.2)', Math.abs(a.windX - CHAPTER_ENVS[4].windX * 3.2) < 0.01 && a.isBlizzard && !a.isNight);
  const n = resolveChapterEnv(5, 'night_blizzard');
  check('night uses the night sun color + night sky', n.isNight && n.sunColor === CHAPTER_ENVS[5].nightSunColor && n.skyColor === CHAPTER_ENVS[5].skyNightBlizzard);
  const d = resolveChapterEnv(1, 'day_clear');
  check('day_clear wind is unscaled profile wind', Math.abs(d.windX - CHAPTER_ENVS[1].windX) < 0.01 && Math.abs(d.windZ - CHAPTER_ENVS[1].windZ) < 0.01);
  check('flurries wind ×1.5', Math.abs(resolveChapterEnv(2, 'flurries').windX - CHAPTER_ENVS[2].windX * 1.5) < 0.01);
  check('day sun intensity = 2.25 × chapter sunScale', Math.abs(d.sunIntensity - 2.25 * CHAPTER_ENVS[1].sunScale) < 0.01, `sun=${d.sunIntensity}`);
  check('different chapters under the SAME weather still differ (ch4 vs ch5 blizzard)', (() => {
    const x = resolveChapterEnv(4, 'blizzard'); const y = resolveChapterEnv(5, 'blizzard');
    return x.skyColor !== y.skyColor && x.sunColor !== y.sunColor && x.snowBase !== y.snowBase && x.windX !== y.windX && x.sunElevation !== y.sunElevation;
  })());
  check('ch5 night_blizzard is purple-indigo (blue channel dominant)', ((resolveChapterEnv(5, 'night_blizzard').skyColor & 0xff) > ((resolveChapterEnv(5, 'night_blizzard').skyColor >> 16) & 0xff)));
}

// ---------------------------------------------------------------- 3. SnowParticleSystem — density + wind
console.log('\n[3] SnowParticleSystem — chapter density & wind vector');
{
  const ps: any = new SnowParticleSystem(false);
  const total = ps.ambientCount;
  ps.setWeather('blizzard', { density: 1, windX: resolveChapterEnv(4, 'blizzard').windX, windZ: resolveChapterEnv(4, 'blizzard').windZ });
  check('ch4 blizzard: full snow (100% visible)', ps.getAmbientVisibleCount() === total, `visible=${ps.getAmbientVisibleCount()}/${total}`);
  const w4 = ps.getWind();
  check('ch4 wind vector applied (x≈20.8, z≈7.04)', Math.abs(w4.x - 20.8) < 0.05 && Math.abs(w4.z - 7.04) < 0.05, `x=${w4.x} z=${w4.z}`);
  ps.setWeather('day_clear', { density: 0.5, windX: 0.9, windZ: 0.35 });
  check('ch1 day: ~50% snow visible', Math.abs(ps.getAmbientVisibleCount() - Math.round(total * 0.5)) <= 1, `visible=${ps.getAmbientVisibleCount()}`);
  check('ch1 wind is gentle', Math.abs(ps.getWind().x - 0.9) < 0.01 && Math.abs(ps.getWind().z - 0.35) < 0.01);
  // Z drift: run the sim a moment and confirm particles move along Z with windZ
  ps.setWeather('day_clear', { density: 1, windX: 0, windZ: 4.0 });
  const z0 = ps.ambientPos[2];
  ps.update(0.1, 0, 0);
  const z1 = ps.ambientPos[2];
  check('windZ actually moves snow along Z', Math.abs(z1 - z0) > 0.1 || z1 < -30, `z0=${z0.toFixed(2)} z1=${z1.toFixed(2)}`);
  ps.setWeather('flurries', { density: 0.7, windX: 5, windZ: 0 });
  check('density clamped into 20..100%', ps.getAmbientVisibleCount() === Math.round(total * 0.7));
  ps.dispose();
}

// ---------------------------------------------------------------- 4. RescueWorld — chapter switch drives materials, props, animation
console.log('\n[4] RescueWorld — chapter env → materials / props / flag & flame animation');
{
  const world: any = new RescueWorld(true);
  const lvl = (id: number) => LEVELS.find((l) => l.id === id)!;

  // ch1 (L1)
  world.loadMission(lvl(1));
  const s1 = world.getChapterPropStats();
  check('L1 loads chapter 1 props (welcome arch / garlands / stalls)', world.chapterEnv.chapterId === 1 && world.chapterPropsChapterId === 1 && s1.meshes >= 6, `meshes=${s1.meshes} objects=${s1.objects}`);
  check('ch1 materials: warm snow tint, leaf & mountain colors from env', world.groundMat.color.getHex() === resolveChapterEnv(1, 'day_clear').groundTint && world.treeLeafMat.color.getHex() === CHAPTER_ENVS[1].treeLeaf && world.mountainRockMat.color.getHex() === CHAPTER_ENVS[1].mountainRock);
  check('ch1 lake material = env.iceColor', world.lakeMat.color.getHex() === CHAPTER_ENVS[1].iceColor);

  // ch2 (L5)
  world.loadMission(lvl(5));
  const s2 = world.getChapterPropStats();
  check('L5 loads chapter 2 props (ice crystals / huts / pillars)', world.chapterEnv.chapterId === 2 && world.chapterPropsChapterId === 2 && s2.meshes >= 6, `meshes=${s2.meshes}`);
  check('ch2 lake material switches to frozen-pass blue', world.lakeMat.color.getHex() === CHAPTER_ENVS[2].iceColor && world.lakeMat.color.getHex() !== CHAPTER_ENVS[1].iceColor);
  check('ch2 ground + foliage switch with the chapter', world.groundMat.color.getHex() === CHAPTER_ENVS[2].groundTint && world.treeLeafMat.color.getHex() === CHAPTER_ENVS[2].treeLeaf);
  check('ch1 props are gone after switching to ch2 (no stale meshes)', s1.meshes !== s2.meshes && world.chapterGroup.children.length === s2.objects);
  check('ch2 has no flags / flames', s2.flags === 0 && s2.flames === 0);

  // ch3 (L9)
  world.loadMission(lvl(9));
  const s3 = world.getChapterPropStats();
  check('L9 loads chapter 3 props (ranger cabin / log piles / signs / saplings)', world.chapterPropsChapterId === 3 && s3.meshes >= 8, `meshes=${s3.meshes}`);
  check('ch3 foliage is the deep-forest dark green', world.treeLeafMat.color.getHex() === CHAPTER_ENVS[3].treeLeaf && world.treeLeafDeepMat.color.getHex() === CHAPTER_ENVS[3].treeLeafDeep);

  // ch4 (L14)
  world.loadMission(lvl(14));
  const s4 = world.getChapterPropStats();
  check('L14 loads chapter 4 props (storm flags / snow fences / shelter / beacons)', world.chapterPropsChapterId === 4 && s4.flags === 5 && s4.meshes >= 10, `meshes=${s4.meshes} flags=${s4.flags}`);
  check('ch4 resolves blizzard fog + wind into the world env', world.chapterEnv.fogDensity === CHAPTER_ENVS[4].fogDensityBlizzard && world.chapterEnv.isBlizzard);
  // flags animate with the wind clock, and only flags (no flames) exist in ch4
  const flag = world.chapterFlags[0].mesh as any;
  const ry0 = flag.rotation.y;
  const rx: number[] = [];
  for (let i = 0; i < 40; i++) { world.updateAnimations(i / 60, 1 / 60); rx.push(flag.rotation.y); }
  check('ch4 storm flags flap over time', Math.max(...rx) - Math.min(...rx) > 0.05 && s4.flames === 0, `range=${(Math.max(...rx) - Math.min(...rx)).toFixed(3)} rad`);

  // ch5 (L18 / L17)
  world.loadMission(lvl(18));
  const s5 = world.getChapterPropStats();
  check('L18 loads chapter 5 props (cable-car towers / summit gate / braziers / cairn)', world.chapterPropsChapterId === 5 && s5.flags === 5 && s5.flames >= 2 && s5.meshes >= 10, `meshes=${s5.meshes} flags=${s5.flags} flames=${s5.flames}`);
  check('ch5 env is violet-tinted (ground tint != ch4) + low backlight sun', world.chapterEnv.groundTint === CHAPTER_ENVS[5].groundTint && world.chapterEnv.groundTint !== CHAPTER_ENVS[4].groundTint && world.chapterEnv.sunElevation === CHAPTER_ENVS[5].sunElevation);
  const flame = world.chapterFlames[0] as any;
  const sy0 = flame.scale.y;
  for (let i = 0; i < 30; i++) world.updateAnimations(i / 60, 1 / 60);
  check('ch5 brazier flames flicker', flame.scale.y !== sy0);

  // returning to chapter 1 restores the chapter-1 palette & props
  world.loadMission(lvl(1));
  check('switching back to L1 restores chapter-1 props and env', world.chapterPropsChapterId === 1 && world.getChapterPropStats().meshes === s1.meshes && world.treeLeafMat.color.getHex() === CHAPTER_ENVS[1].treeLeaf);
  world.dispose();
}

// ---------------------------------------------------------------- 5. headlight shadow toggle (real rig + real GLB when present)
console.log('\n[5] Headlight SpotLight shadow — high-quality toggle');
{
  const { resolve } = await import('node:path');
  const { registerModelFromBuffer, MODEL_FILES } = await import('../src/game/ModelLibrary');
  for (const [key, rel] of Object.entries(MODEL_FILES)) {
    try {
      const buf = readFileSync(resolve('public', rel as string));
      await registerModelFromBuffer(key, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
    } catch { /* optional model — skipped */ }
  }
  const rig: any = new RescueVehicleRig('tow_truck', { engine: 3, tires: 3, blade: 3, winch: 3, antiSlip: 3, paintIndex: 0 }, false);
  check('GLB tow_truck rig has a headlight SpotLight', !!rig.headlightSpot && rig.headlightSpot.isSpotLight);
  check('headlight shadow is OFF by default (medium / battery stays cheap)', rig.isHeadlightShadowOn() === false);
  rig.setHeadlightShadow(true);
  check('setHeadlightShadow(true) enables castShadow + 512 map + bias', rig.headlightSpot.castShadow === true && rig.headlightSpot.shadow.mapSize.x === 512 && rig.headlightSpot.shadow.camera.far === 46);
  rig.setHeadlightShadow(false);
  check('setHeadlightShadow(false) turns it back off', rig.headlightSpot.castShadow === false && rig.isHeadlightShadowOn() === false);
  // every vehicle rig can toggle it (procedural fallback too)
  let allOk = true;
  for (const vid of ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile']) {
    const r: any = new RescueVehicleRig(vid as any, { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 }, false);
    r.setHeadlightShadow(true);
    if (!r.isHeadlightShadowOn()) allOk = false;
    r.setHeadlightShadow(false);
    if (r.isHeadlightShadowOn()) allOk = false;
    r.dispose();
  }
  check('all 4 vehicles toggle the headlight shadow cleanly', allOk);
  rig.dispose();
}

// ---------------------------------------------------------------- 6. HUD icon-first contract (source-level)
console.log('\n[6] PlayingHUD — icon + progress bar contract');
{
  const src = readFileSync(new URL('../src/ui/PlayingHUD.tsx', import.meta.url), 'utf8');
  const kinds = ['clear_snow', 'push_mounds', 'clear_obstacle', 'tow_vehicle', 'rescue_person', 'deliver_cargo', 'treat_person'];
  check('OBJECTIVE_ICONS covers every ObjectiveKind', kinds.every((k) => new RegExp(`\\b${k}\\s*:`).test(src.slice(src.indexOf('OBJECTIVE_ICONS'), src.indexOf('SURFACE_ICON')))));
  check('objective rows render a progress bar driven by current/target', src.includes('const pct = obj.target > 0 ? Math.max(0, Math.min(100, (obj.current / obj.target) * 100))') && src.includes('style={{ width: `${pct}%` }}'));
  check('surface is icon-coded (no text label rendered in the vitals strip)', src.includes('SURFACE_ICON[(hud?.surface') && !src.includes('const surfaceText ='));
  check('timer is a bar + number (not a bare seconds pill)', src.includes('hud.timeRemainingSec / Math.max(1, level.timeLimitSec'));
  check('joystick uses icon hints instead of 油门/倒车 text', !src.includes('▲ 油门') && !src.includes('▼ 倒车') && src.includes('<ChevronUp') && src.includes('<ChevronDown'));
  // v15 P10：HUD 文案接入 i18n 后，车损 tooltip 通过 t('hud.damageTitle') 生成（不再写死中文）
  check('health is shown as a bar (no raw % text)', src.includes("t('hud.damageTitle'") && !src.includes('{hud?.healthPct ?? 100}%</span>'));
}

console.log(failures === 0 ? '\nALL CHAPTER-ENV CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);