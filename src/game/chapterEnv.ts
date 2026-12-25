import { WeatherMode } from './types';

/**
 * v9 P5 — 五章环境档（chapterEnv）
 *
 * 每一章一套独立的环境档案：天空/雾色与浓度、半球光与太阳色温/方位/高度、曝光、雪面/道路绘制色、
 * 树冠/雪山/冰湖材质色、粒子密度与风向。`resolveChapterEnv(chapterId, weather)` 把「章节档 × 天气档」
 * 解析成一份可直接喂给渲染层的数值表，GameManager.applyWeather / RescueWorld.applyChapterEnv /
 * SnowParticleSystem.setWeather 都只读这份解析结果，没有任何随机量（可被测试断言）。
 */
export type ChapterEnvKey =
  | 'pine_valley'
  | 'frozen_pass'
  | 'deep_forest'
  | 'blizzard_ridge'
  | 'alpine_summit';

export interface ChapterEnvProfile {
  chapterId: number;
  key: ChapterEnvKey;
  /** 中文主题名（设计稿口径） */
  title: string;
  /** 顶部 KPI 摘要（进度报告/调试用） */
  mood: string;

  // ---- 天空 / 雾 ----
  skyDay: number;
  skyFlurries: number;
  skyBlizzard: number;
  skyNight: number;
  skyNightBlizzard: number;
  fogDay: number;
  fogFlurries: number;
  fogBlizzard: number;
  fogNight: number;
  fogNightBlizzard: number;
  fogDensityDay: number;
  fogDensityFlurries: number;
  fogDensityBlizzard: number;
  fogDensityNight: number;
  fogDensityNightBlizzard: number;

  // ---- 灯光 ----
  hemiSky: number;
  hemiGround: number;
  hemiScale: number; // 乘在天气基础强度上
  sunColor: number;
  sunScale: number;
  /** 太阳方位角（弧度，0 = +Z 方向，顺时针向 +X） */
  sunAzimuth: number;
  /** 太阳高度角（弧度，0.2 = 低角度逆光，1.1 = 高角度顶光） */
  sunElevation: number;
  nightSunColor: number;
  exposure: number;
  streetLightScale: number;

  // ---- 地面雪 / 道路（Canvas 绘制色） ----
  snowBase: string;
  snowDeep: string;
  snowShadeRgb: string; // "r, g, b"
  roadTraceRgb: string;
  speckle: string;
  /** 地面材质 color 乘色（十六进制） */
  groundTint: number;

  // ---- 植被 / 山体 / 冰湖 ----
  treeLeaf: number;
  treeLeafDeep: number;
  treeCap: number;
  mountainRock: number;
  mountainSnow: number;
  iceColor: number;
  iceOpacity: number;
  iceRoughness: number;
  lakeRim: number;

  // ---- 粒子 / 风 ----
  /** 环境雪花可见密度倍率 0.3..1（高画质下仍是该章全量） */
  particleScale: number;
  /** 基础风速（m/s），暴风雪时由 resolve 放大 */
  windX: number;
  windZ: number;

  // ---- 天空/环境光辅助 ----
  ambientAccent: number; // 章节强调色（HUD 章节标记/路牌灯带用）
}

export const CHAPTER_ENVS: Record<number, ChapterEnvProfile> = {
  1: {
    chapterId: 1,
    key: 'pine_valley',
    title: '初雪暖阳',
    mood: '低角度金色晨光、暖白积雪、轻雪慢飘',
    skyDay: 0xd7e3ee,
    skyFlurries: 0xc7d8e8,
    skyBlizzard: 0xb9c6d4,
    skyNight: 0x1c2a44,
    skyNightBlizzard: 0x18233a,
    fogDay: 0xe3e2da,
    fogFlurries: 0xd2dbe2,
    fogBlizzard: 0xc4c8cc,
    fogNight: 0x1f2d48,
    fogNightBlizzard: 0x1b2740,
    fogDensityDay: 0.0058,
    fogDensityFlurries: 0.0078,
    fogDensityBlizzard: 0.0084,
    fogDensityNight: 0.0105,
    fogDensityNightBlizzard: 0.0088,
    hemiSky: 0xeaf3ff,
    hemiGround: 0x8c95a8,
    hemiScale: 0.97,
    sunColor: 0xfff0d8,
    sunScale: 0.9,
    sunAzimuth: 0.95,
    sunElevation: 0.52,
    nightSunColor: 0x8bb4ff,
    exposure: 1.08,
    streetLightScale: 0.8,
    snowBase: '#eef4fb',
    snowDeep: '#e1ebf7',
    snowShadeRgb: '164, 186, 214',
    roadTraceRgb: '170, 176, 186',
    speckle: 'rgba(244, 250, 255, 0.6)',
    groundTint: 0xf8fbff,
    treeLeaf: 0x2f6b48,
    treeLeafDeep: 0x24563a,
    treeCap: 0xf4f8fd,
    mountainRock: 0x6f6e78,
    mountainSnow: 0xf3f8fe,
    iceColor: 0xa6dcee,
    iceOpacity: 0.86,
    iceRoughness: 0.14,
    lakeRim: 0xf6ecdc,
    particleScale: 0.5,
    windX: 0.9,
    windZ: 0.35,
    ambientAccent: 0xf59e0b,
  },
  2: {
    chapterId: 2,
    key: 'frozen_pass',
    title: '冰封冷蓝',
    mood: '高对比冷蓝、锐利冰面高光、湖面冰晶蓝',
    skyDay: 0x9cc6ec,
    skyFlurries: 0x93bde6,
    skyBlizzard: 0x8ea9c4,
    skyNight: 0x122142,
    skyNightBlizzard: 0x11203c,
    fogDay: 0xaacfee,
    fogFlurries: 0xa4c8ea,
    fogBlizzard: 0x98b2cc,
    fogNight: 0x15274a,
    fogNightBlizzard: 0x142441,
    fogDensityDay: 0.0064,
    fogDensityFlurries: 0.0092,
    fogDensityBlizzard: 0.009,
    fogDensityNight: 0.011,
    fogDensityNightBlizzard: 0.0094,
    hemiSky: 0xcfe8ff,
    hemiGround: 0x3d5878,
    hemiScale: 1.0,
    sunColor: 0xd4ecff,
    sunScale: 0.95,
    sunAzimuth: 2.35,
    sunElevation: 0.78,
    nightSunColor: 0x7fb0ff,
    exposure: 1.1,
    streetLightScale: 1.05,
    snowBase: '#e6f1fb',
    snowDeep: '#d5e6f6',
    snowShadeRgb: '132, 170, 208',
    roadTraceRgb: '128, 156, 186',
    speckle: 'rgba(236, 248, 255, 0.6)',
    groundTint: 0xf0f8ff,
    treeLeaf: 0x2b5d75,
    treeLeafDeep: 0x1e4560,
    treeCap: 0xe9f5ff,
    mountainRock: 0x4f627b,
    mountainSnow: 0xdcecfb,
    iceColor: 0x4fc3ff,
    iceOpacity: 0.9,
    iceRoughness: 0.07,
    lakeRim: 0xd8ecfb,
    particleScale: 0.7,
    windX: 2.2,
    windZ: -0.7,
    ambientAccent: 0x38bdf8,
  },
  3: {
    chapterId: 3,
    key: 'deep_forest',
    title: '深林墨绿',
    mood: '林冠滤光墨绿、浓雾压低能见度、苔色积雪',
    skyDay: 0xc9dacd,
    skyFlurries: 0xc2d4ca,
    skyBlizzard: 0xb8c6be,
    skyNight: 0x14231f,
    skyNightBlizzard: 0x13201d,
    fogDay: 0xd4dfd6,
    fogFlurries: 0xcedbd3,
    fogBlizzard: 0xc4cfc8,
    fogNight: 0x16261f,
    fogNightBlizzard: 0x15231e,
    fogDensityDay: 0.0092,
    fogDensityFlurries: 0.0105,
    fogDensityBlizzard: 0.0096,
    fogDensityNight: 0.012,
    fogDensityNightBlizzard: 0.0102,
    hemiSky: 0xe4f2e8,
    hemiGround: 0x56685f,
    hemiScale: 0.98,
    sunColor: 0xf1f6e2,
    sunScale: 0.82,
    sunAzimuth: -2.1,
    sunElevation: 0.92,
    nightSunColor: 0x86c9a8,
    exposure: 1.06,
    streetLightScale: 1.15,
    snowBase: '#edf4ee',
    snowDeep: '#dfece3',
    snowShadeRgb: '156, 182, 170',
    roadTraceRgb: '140, 158, 148',
    speckle: 'rgba(240, 250, 244, 0.55)',
    groundTint: 0xf7fcf8,
    treeLeaf: 0x1d5c3a,
    treeLeafDeep: 0x123f28,
    treeCap: 0xedf6e8,
    mountainRock: 0x3d5246,
    mountainSnow: 0xe3efe0,
    iceColor: 0x6cc2ae,
    iceOpacity: 0.88,
    iceRoughness: 0.16,
    lakeRim: 0xdfeee2,
    particleScale: 0.6,
    windX: 0.5,
    windZ: 1.5,
    ambientAccent: 0x34d399,
  },
  4: {
    chapterId: 4,
    key: 'blizzard_ridge',
    title: '暴风雪灰白',
    mood: '去饱和灰白、浓雾横风、雪粒拉丝、旗绳狂舞',
    skyDay: 0xb3bcc6,
    skyFlurries: 0xaeb8c3,
    skyBlizzard: 0x95a3b4,
    skyNight: 0x232c38,
    skyNightBlizzard: 0x1f2833,
    fogDay: 0xbcc4cc,
    fogFlurries: 0xb8c0c8,
    fogBlizzard: 0xc6d0dd,
    fogNight: 0x262f3b,
    fogNightBlizzard: 0x222b36,
    fogDensityDay: 0.0105,
    fogDensityFlurries: 0.013,
    fogDensityBlizzard: 0.0104,
    fogDensityNight: 0.0125,
    fogDensityNightBlizzard: 0.0102,
    hemiSky: 0xd4dbe2,
    hemiGround: 0x4c5663,
    hemiScale: 0.9,
    sunColor: 0xdde5ee,
    sunScale: 0.8,
    sunAzimuth: 0.3,
    sunElevation: 0.62,
    nightSunColor: 0x9fb6d8,
    exposure: 1.0,
    streetLightScale: 1.3,
    snowBase: '#e2e7ec',
    snowDeep: '#d2d9e0',
    snowShadeRgb: '114, 126, 142',
    roadTraceRgb: '120, 130, 142',
    speckle: 'rgba(240, 244, 248, 0.5)',
    groundTint: 0xeef1f4,
    treeLeaf: 0x3a5853,
    treeLeafDeep: 0x2a4440,
    treeCap: 0xe3e9ee,
    mountainRock: 0x4a535e,
    mountainSnow: 0xdde3ea,
    iceColor: 0x8fb6cb,
    iceOpacity: 0.86,
    iceRoughness: 0.2,
    lakeRim: 0xd7dee5,
    particleScale: 1.0,
    windX: 6.5,
    windZ: 2.2,
    ambientAccent: 0xa78bfa,
  },
  5: {
    chapterId: 5,
    key: 'alpine_summit',
    title: '山顶紫蓝逆光',
    mood: '紫蓝暮色、低角度洋红逆光勾边、紫调积雪与冰湖',
    skyDay: 0x8f8fd0,
    skyFlurries: 0x8c8bcb,
    skyBlizzard: 0x8684c2,
    skyNight: 0x1e1c4c,
    skyNightBlizzard: 0x1c1a47,
    fogDay: 0xa79fd8,
    fogFlurries: 0xa39bd4,
    fogBlizzard: 0x9e94cc,
    fogNight: 0x24215a,
    fogNightBlizzard: 0x221f55,
    fogDensityDay: 0.0072,
    fogDensityFlurries: 0.0098,
    fogDensityBlizzard: 0.008,
    fogDensityNight: 0.0108,
    fogDensityNightBlizzard: 0.0082,
    hemiSky: 0xcdbcff,
    hemiGround: 0x352d5e,
    hemiScale: 1.0,
    sunColor: 0xffb3e2,
    sunScale: 1.08,
    sunAzimuth: -0.55,
    sunElevation: 0.26,
    nightSunColor: 0xa9a0ff,
    exposure: 1.14,
    streetLightScale: 1.2,
    snowBase: '#e9e3fb',
    snowDeep: '#dad2f4',
    snowShadeRgb: '132, 120, 186',
    roadTraceRgb: '118, 110, 164',
    speckle: 'rgba(240, 234, 255, 0.55)',
    groundTint: 0xf2eeff,
    treeLeaf: 0x3c4674,
    treeLeafDeep: 0x2a325c,
    treeCap: 0xe7e1fb,
    mountainRock: 0x3e3970,
    mountainSnow: 0xdcd4f8,
    iceColor: 0x8b7ff0,
    iceOpacity: 0.9,
    iceRoughness: 0.1,
    lakeRim: 0xd9d0f5,
    particleScale: 0.85,
    windX: 4.2,
    windZ: -2.4,
    ambientAccent: 0xf59e0b,
  },
};

export interface ResolvedChapterEnv {
  chapterId: number;
  key: ChapterEnvKey;
  title: string;
  isNight: boolean;
  isBlizzard: boolean;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunAzimuth: number;
  sunElevation: number;
  exposure: number;
  streetLightScale: number;
  snowBase: string;
  snowDeep: string;
  snowShadeRgb: string;
  roadTraceRgb: string;
  speckle: string;
  groundTint: number;
  treeLeaf: number;
  treeLeafDeep: number;
  treeCap: number;
  mountainRock: number;
  mountainSnow: number;
  iceColor: number;
  iceOpacity: number;
  iceRoughness: number;
  lakeRim: number;
  particleScale: number;
  windX: number;
  windZ: number;
  ambientAccent: number;
}

export function getChapterEnvProfile(chapterId: number): ChapterEnvProfile {
  const id = Math.max(1, Math.min(5, Math.round(chapterId || 1)));
  return CHAPTER_ENVS[id] ?? CHAPTER_ENVS[1];
}

/** 章节档 × 天气档 → 一组确定的渲染参数（无随机，可断言） */
export function resolveChapterEnv(chapterId: number, weather: WeatherMode): ResolvedChapterEnv {
  const p = getChapterEnvProfile(chapterId);
  const isNight = weather === 'night_clear' || weather === 'night_blizzard';
  const isBlizzard = weather === 'blizzard' || weather === 'night_blizzard';
  const isFlurries = weather === 'flurries';

  let skyColor: number;
  let fogColor: number;
  let fogDensity: number;
  if (weather === 'night_blizzard') {
    skyColor = p.skyNightBlizzard;
    fogColor = p.fogNightBlizzard;
    fogDensity = p.fogDensityNightBlizzard;
  } else if (weather === 'night_clear') {
    skyColor = p.skyNight;
    fogColor = p.fogNight;
    fogDensity = p.fogDensityNight;
  } else if (weather === 'blizzard') {
    skyColor = p.skyBlizzard;
    fogColor = p.fogBlizzard;
    fogDensity = p.fogDensityBlizzard;
  } else if (isFlurries) {
    skyColor = p.skyFlurries;
    fogColor = p.fogFlurries;
    fogDensity = p.fogDensityFlurries;
  } else {
    skyColor = p.skyDay;
    fogColor = p.fogDay;
    fogDensity = p.fogDensityDay;
  }

  // 天气基础光强（与旧 applyWeather 口径一致，再乘章节系数）
  // v11 art: blizzard / night push more light into the key sun and less into the fill hemisphere so
  // foreground props & vehicles keep strong modelling (edge light + cast shadow) against the bright fog.
  // Day fill was also pulled down (1.28 → 1.00): lit snow now sits near white while shadowed snow drops to
  // a clear blue-grey, so cast shadows finally read on the snowfield instead of clipping.
  // v11 art — light balance (verified on the chapter-1 town vantage): fill at ~0.18 vs sun 2.25 gives
// lit snow ≈ warm white and shadowed snow ≈ cool grey, so every pine, chalet and the clock tower
// throws a readable cast shadow. Higher fill (0.5+) washed the shadows back to invisible.
  // v15 P9: storm readability — thinner fill + stronger key so vehicles / targets / props get a real lit side and shadow side
  // inside the blizzard instead of dissolving into fog; night keeps a slightly brighter moon key for silhouette reading.
  const hemiBase = isNight ? 0.165 : isBlizzard ? 0.15 : 0.18;
  const sunBase = isNight ? 1.38 : isBlizzard ? 2.45 : 2.25;
  const windScale = isBlizzard ? 3.2 : isFlurries ? 1.5 : 1.0;

  return {
    chapterId: p.chapterId,
    key: p.key,
    title: p.title,
    isNight,
    isBlizzard,
    skyColor,
    fogColor,
    fogDensity,
    hemiSky: p.hemiSky,
    hemiGround: p.hemiGround,
    hemiIntensity: +(hemiBase * p.hemiScale).toFixed(3),
    sunColor: isNight ? p.nightSunColor : p.sunColor,
    sunIntensity: +(sunBase * p.sunScale).toFixed(3),
    sunAzimuth: p.sunAzimuth,
    sunElevation: p.sunElevation,
    exposure: p.exposure,
    streetLightScale: p.streetLightScale,
    snowBase: p.snowBase,
    snowDeep: p.snowDeep,
    snowShadeRgb: p.snowShadeRgb,
    roadTraceRgb: p.roadTraceRgb,
    speckle: p.speckle,
    groundTint: p.groundTint,
    treeLeaf: p.treeLeaf,
    treeLeafDeep: p.treeLeafDeep,
    treeCap: p.treeCap,
    mountainRock: p.mountainRock,
    mountainSnow: p.mountainSnow,
    iceColor: p.iceColor,
    iceOpacity: p.iceOpacity,
    iceRoughness: p.iceRoughness,
    lakeRim: p.lakeRim,
    particleScale: p.particleScale,
    windX: +(p.windX * windScale).toFixed(2),
    windZ: +(p.windZ * windScale).toFixed(2),
    ambientAccent: p.ambientAccent,
  };
}