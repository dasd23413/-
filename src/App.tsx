/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameManager, TouchInputState } from './game/GameManager';
import {
  BaseUpgradeKey,
  EquipmentId,
  GameSettings,
  HudSnapshot,
  MissionEndSummary,
  SaveDataV2,
  ScreenId,
  UpgradeKey,
  VehicleId,
} from './game/types';
import { CHAPTERS, getLevelById } from './game/levels';
import {
  BASE_UPGRADE_LIST,
  EQUIPMENT_MAP,
  getUpgradeCost,
  PAINT_OPTIONS,
  UPGRADE_META,
  VEHICLE_LIST,
} from './game/vehicles';
import { getEquipSlots } from './game/progression';
import { saveManager } from './game/SaveManager';
import { soundManager } from './audio/SoundManager';
import { TitleScreen } from './ui/TitleScreen';
import { MissionMapScreen } from './ui/MissionMapScreen';
import { LevelSelectScreen } from './ui/LevelSelectScreen';
import { PlayingHUD } from './ui/PlayingHUD';
import { ResultModal } from './ui/ResultModal';
import { GarageModal, GarageTab } from './ui/GarageModal';
import { SettingsModal } from './ui/SettingsModal';
import { PauseModal } from './ui/PauseModal';
import { MissionBriefingScreen } from './ui/MissionBriefingScreen';
import { setLocale, subscribeLocale, t } from './i18n';
import { recordChallenges } from './game/NarrativeDirector';
import { ensureChapterAssets, isChapterAssetsReady } from './game/ChapterAssets';
import { getBootProgress, subscribeBootProgress } from './game/BootProgress';

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const gmRef = useRef<GameManager | null>(null);

  const [save, setSave] = useState<SaveDataV2>(() => {
    const d = saveManager.getData();

    // v15 P13 — one-time locale migration: make the first launch after this update English,
    // including existing saves that previously persisted Chinese. Keep the user's later
    // language choice persistent; do not force English again on subsequent launches.
    try {
      const migrationKey = 'snow_rescue_default_english_v1';
      if (typeof localStorage !== 'undefined' && localStorage.getItem(migrationKey) !== '1') {
        d.settings.language = 'en';
        saveManager.save(d);
        localStorage.setItem(migrationKey, '1');
      }
    } catch {
      // Storage may be unavailable; the default locale below still starts in English.
      d.settings.language = 'en';
    }

    setLocale(d.settings.language);
    return { ...d };
  });
  const [screen, setScreen] = useState<ScreenId>('title');
  const [prevScreen, setPrevScreen] = useState<ScreenId>('title');
  const [selectedChapterId, setSelectedChapterId] = useState<number>(1);
  const [activeLevelId, setActiveLevelId] = useState<number>(() => {
    const d = saveManager.getData();
    return d.settings.unlockAllLevels ? 1 : d.unlockedLevel;
  });
  const [garageTab, setGarageTab] = useState<GarageTab>('vehicles');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [result, setResult] = useState<MissionEndSummary | null>(null);
  const [resultBg, setResultBg] = useState<string | null>(null);
  // v15 P11 — 结算截图改为 canvas.toBlob + object URL：由 sync toDataURL（主线程卡 200–400ms）改为异步编码，
  // blob URL 在替换/清空/卸载时 revoke，避免内存泄漏。
  const resultBgRef = useRef<string | null>(null);
  const replaceResultBg = (next: string | null) => {
    const prev = resultBgRef.current;
    if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
    resultBgRef.current = next;
    setResultBg(next);
  };
  const [briefingLevelId, setBriefingLevelId] = useState<number>(1);
  const [floatingCoins, setFloatingCoins] = useState<number | null>(null);
  const floatTimerRef = useRef<number | null>(null);
  // v15 P11 — 按章节懒加载：首次进入第 2–5 章的关卡时显示加载层（地形骨架 + 雪地贴图增量下载）
  const [chapterLoading, setChapterLoading] = useState<{ chapterId: number; percent: number } | null>(null);
  const chapterLoadSeq = useRef(0);

  // Sync Three.js canvas once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const gm = new GameManager(el);
    gmRef.current = gm;

    gm.onHudUpdate = (snap) => setHud(snap);


    gm.onFloatingReward = (amount) => {
      setFloatingCoins(amount);
      if (floatTimerRef.current) clearTimeout(floatTimerRef.current);
      floatTimerRef.current = window.setTimeout(() => setFloatingCoins(null), 1300);
    };

    gm.onMissionEnd = async (summary) => {
      const updated = saveManager.update((draft) => {
        draft.coins += summary.coinsEarned;
        draft.xp += summary.xpEarned;
        if (summary.success) {
          draft.totalRescues += 1;
          // v11 P2: persist replay-challenge results
          const earnedNow = gmRef.current?.lastChallenges ?? [];
          if (earnedNow.length) recordChallenges(draft, summary.levelId, earnedNow as never[]);
          const prev = draft.levelResults[summary.levelId];
          const isFirst = !prev?.completed;
          summary.isFirstClear = isFirst;
          draft.levelResults[summary.levelId] = {
            completed: true,
            stars: Math.max(prev?.stars || 0, summary.stars),
            bestTimeSec: prev?.bestTimeSec ? Math.min(prev.bestTimeSec, summary.elapsedSec) : summary.elapsedSec,
            bestDamagePct: prev ? Math.min(prev.bestDamagePct, summary.damagePct) : summary.damagePct,
          };
          if (summary.levelId < 20 && draft.unlockedLevel <= summary.levelId) {
            draft.unlockedLevel = summary.levelId + 1;
            summary.nextLevelUnlocked = draft.unlockedLevel;
          }
          // Auto-hint or unlock starter bonus at Chapter 2/3 milestone
          if (summary.levelId === 4 && !draft.unlockedVehicles.includes('tow_truck')) {
            draft.unlockedVehicles.push('tow_truck');
            summary.newVehicleUnlocked = 'tow_truck';
          }
          if (summary.levelId === 8 && !draft.unlockedVehicles.includes('tracked_rover')) {
            draft.unlockedVehicles.push('tracked_rover');
            summary.newVehicleUnlocked = 'tracked_rover';
          }
          if (summary.levelId === 9 && !draft.unlockedVehicles.includes('snowmobile')) {
            draft.unlockedVehicles.push('snowmobile');
            if (!summary.newVehicleUnlocked) summary.newVehicleUnlocked = 'snowmobile';
          }
        }
      });
      setSave({ ...updated });
      // v11 P4: capture the final frame as the result backdrop (falls back to chapter scene)
      // v15 P11 — async canvas.toBlob (JPEG q0.72) instead of blocking toDataURL
      let bg: string | null = null;
      try {
        const cv = (gmRef.current as unknown as { renderer?: { domElement?: HTMLCanvasElement } })?.renderer?.domElement;
        if (cv && typeof cv.toBlob === 'function') {
          const blob = await new Promise<Blob | null>((resolve) => {
            try { cv.toBlob((b) => resolve(b), 'image/jpeg', 0.72); } catch { resolve(null); }
          });
          if (blob) bg = URL.createObjectURL(blob);
        }
      } catch { bg = null; }
      replaceResultBg(bg);
      setResult(summary);
      setScreen('result');
    };

    const onResize = () => {
      if (mountRef.current && gmRef.current) {
        gmRef.current.handleResize(mountRef.current.clientWidth, mountRef.current.clientHeight);
      }
    };
    window.addEventListener('resize', onResize);

    // Flush the save whenever the page is hidden / closed (mobile browsers kill tabs aggressively)
    const flushSave = () => saveManager.save();
    window.addEventListener('pagehide', flushSave);
    document.addEventListener('visibilitychange', flushSave);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pagehide', flushSave);
      document.removeEventListener('visibilitychange', flushSave);
      if (floatTimerRef.current) clearTimeout(floatTimerRef.current);
      // v15 P11 — release the last result-screenshot blob URL on unmount
      if (resultBgRef.current && resultBgRef.current.startsWith('blob:')) URL.revokeObjectURL(resultBgRef.current);
      resultBgRef.current = null;
      gm.dispose();
      gmRef.current = null;
    };
  }, []);

  // v11 P4: re-render whole tree on language switch
  useEffect(() => subscribeLocale(() => setSave((s) => ({ ...s }))), []);

  // Global keyboard Escape pause toggle
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (screen === 'playing') {
          gmRef.current?.setPaused(true);
          setScreen('paused');
        } else if (screen === 'paused') {
          gmRef.current?.setPaused(false);
          setScreen('playing');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen]);

  const navigate = (next: ScreenId) => {
    soundManager.playClick();
    if (next === 'garage') setGarageTab('vehicles');
    if (next === 'levels') {
      // Open the chapter containing the player's current progress level
      const targetLvl = saveManager.getData().settings.unlockAllLevels ? 1 : saveManager.getData().unlockedLevel;
      const ch = CHAPTERS.find((c) => c.levelIds.includes(targetLvl));
      if (ch) setSelectedChapterId(ch.id);
    }
    if (next === 'upgrades') setGarageTab('upgrades');
    if (next === 'equipment') setGarageTab('equipment');
    setPrevScreen(screen);
    setScreen(next);
  };

  const startLevel = (levelId: number) => {
    soundManager.playClick();
    const lvl = getLevelById(levelId);
    const curSave = saveManager.getData();
    // v11 P4: mission briefing sheet sits between selection and launch (skippable in Settings)
    if (curSave.settings.skipBriefing) {
      startLevelDirect(levelId);
      return;
    }
    setActiveLevelId(levelId);
    setSelectedChapterId(lvl.chapterId);
    setBriefingLevelId(levelId);
    setPrevScreen(screen);
    setScreen('briefing');
  };

  const enterLevel = (lvl: ReturnType<typeof getLevelById>) => {
    const curSave = saveManager.getData();
    setActiveLevelId(lvl.id);
    setSelectedChapterId(lvl.chapterId);
    setResult(null);
    replaceResultBg(null);
    setHud(null);
    setScreen('playing');
    gmRef.current?.startMission(lvl, curSave);
  };

  const startLevelDirect = (levelId: number) => {
    soundManager.playClick();
    const lvl = getLevelById(levelId);
    // 已在内存里的章节（第 1 章启动时已加载，或之前进过）：同步直接开局
    if (isChapterAssetsReady(lvl.chapterId)) {
      enterLevel(lvl);
      return;
    }
    // 首次进入该章节：按章增量加载地形骨架 + 雪地贴图，期间用全屏加载层挡住输入
    const seq = ++chapterLoadSeq.current;
    setChapterLoading({ chapterId: lvl.chapterId, percent: 0 });
    const base = getBootProgress();
    const unsub = subscribeBootProgress((st) => {
      const span = st.total - base.total;
      const ratio = span > 1e-4 ? Math.max(0, Math.min(1, (st.done - base.done) / span)) : 1;
      const pct = Math.round(ratio * 100);
      setChapterLoading((cur) => (cur && cur.chapterId === lvl.chapterId && cur.percent !== pct ? { ...cur, percent: pct } : cur));
    });
    ensureChapterAssets(lvl.chapterId)
      .catch((err) => console.error('[chapter] asset load failed', err))
      .finally(() => {
        unsub();
        if (chapterLoadSeq.current !== seq) return;
        setChapterLoading(null);
        enterLevel(lvl);
      });
  };

  const departBriefing = (skipNext: boolean) => {
    if (skipNext) {
      const updated = saveManager.update((d) => { d.settings.skipBriefing = true; });
      setSave({ ...updated });
    }
    startLevelDirect(briefingLevelId);
  };

  const handleResume = () => {
    soundManager.playClick();
    gmRef.current?.setPaused(false);
    setScreen('playing');
  };

  const handleReturnTitle = () => {
    soundManager.playClick();
    gmRef.current?.returnToTitle();
    setResult(null);
    setHud(null);
    setScreen('title');
  };

  const handleTouchChange = useCallback((partial: Partial<TouchInputState>) => {
    gmRef.current?.setTouchInput(partial);
  }, []);


  const handleSelectVehicle = (id: VehicleId) => {
    soundManager.playClick();
    const updated = saveManager.update((d) => {
      if (d.unlockedVehicles.includes(id)) d.selectedVehicleId = id;
    });
    setSave({ ...updated });
    gmRef.current?.refreshVehicle(updated);
  };

  const handleUnlockVehicle = (id: VehicleId) => {
    const def = VEHICLE_LIST.find((v) => v.id === id);
    if (!def) return;
    const cur = saveManager.getData();
    if (cur.unlockedVehicles.includes(id) || cur.coins < def.unlockCost) return;
    const updated = saveManager.update((d) => {
      d.coins -= def.unlockCost;
      d.unlockedVehicles.push(id);
      d.selectedVehicleId = id;
    });
    soundManager.playUpgrade();
    setSave({ ...updated });
    gmRef.current?.refreshVehicle(updated);
  };

  const handleBuyUpgrade = (vid: VehicleId, key: UpgradeKey) => {
    const meta = UPGRADE_META.find((u) => u.key === key);
    if (!meta) return;
    const cur = saveManager.getData();
    const lv = cur.vehicleUpgrades[vid][key];
    if (lv >= 5) return;
    const cost = getUpgradeCost(meta.baseCost, meta.step, lv);
    if (cur.coins < cost) return;
    const updated = saveManager.update((d) => {
      d.coins -= cost;
      d.vehicleUpgrades[vid][key] = lv + 1;
    });
    soundManager.playUpgrade();
    setSave({ ...updated });
    gmRef.current?.refreshVehicle(updated);
  };

  const handleSelectPaint = (vid: VehicleId, paintIdx: number) => {
    const paint = PAINT_OPTIONS[paintIdx];
    if (!paint) return;
    const cur = saveManager.getData();
    if (cur.vehicleUpgrades[vid].paintIndex === paintIdx) return;
    if (paint.cost > 0 && cur.coins < paint.cost) return;
    const updated = saveManager.update((d) => {
      if (paint.cost > 0) d.coins -= paint.cost;
      d.vehicleUpgrades[vid].paintIndex = paintIdx;
    });
    soundManager.playUpgrade();
    setSave({ ...updated });
    gmRef.current?.refreshVehicle(updated);
  };

  const handleBuyEquipment = (id: EquipmentId) => {
    const def = EQUIPMENT_MAP[id];
    if (!def) return;
    const cur = saveManager.getData();
    if (cur.ownedEquipment.includes(id) || cur.coins < def.cost) return;
    const updated = saveManager.update((d) => {
      d.coins -= def.cost;
      d.ownedEquipment.push(id);
      const slots = getEquipSlots(d);
      if (d.equippedEquipment.length < slots && !d.equippedEquipment.includes(id)) {
        d.equippedEquipment.push(id);
      }
    });
    soundManager.playUpgrade();
    setSave({ ...updated });
    gmRef.current?.refreshVehicle(updated);
  };

  const handleToggleEquipment = (id: EquipmentId) => {
    const cur = saveManager.getData();
    if (!cur.ownedEquipment.includes(id)) return;
    const on = cur.equippedEquipment.includes(id);
    const slots = getEquipSlots(cur);
    if (!on && cur.equippedEquipment.length >= slots) return;
    const updated = saveManager.update((d) => {
      if (on) d.equippedEquipment = d.equippedEquipment.filter((e) => e !== id);
      else d.equippedEquipment.push(id);
    });
    soundManager.playClick();
    setSave({ ...updated });
    gmRef.current?.refreshVehicle(updated);
  };

  const handleBuyBase = (key: BaseUpgradeKey) => {
    const def = BASE_UPGRADE_LIST.find((b) => b.key === key);
    if (!def) return;
    const cur = saveManager.getData();
    const lv = cur.baseUpgrades[key];
    if (lv >= 3) return;
    const cost = getUpgradeCost(def.baseCost, def.step, lv);
    if (cur.coins < cost) return;
    const updated = saveManager.update((d) => {
      d.coins -= cost;
      d.baseUpgrades[key] = lv + 1;
    });
    soundManager.playUpgrade();
    setSave({ ...updated });
    gmRef.current?.refreshVehicle(updated);
  };

  const handleSettingsChange = (next: GameSettings) => {
    // v11 P2: language switch takes effect immediately across the whole app
    setLocale(next.language);
    const updated = saveManager.update((d) => {
      d.settings = next;
    });
    soundManager.applySettings(next);
    gmRef.current?.applyQuality(next);
    setSave({ ...updated });
  };

  const handleAddTestCoins = () => {
    const updated = saveManager.update((d) => {
      d.coins += 10000;
    });
    soundManager.playUpgrade();
    setSave({ ...updated });
  };

  const handleResetSave = () => {
    const reset = saveManager.reset();
    soundManager.applySettings(reset.settings);
    gmRef.current?.applyQuality(reset.settings);
    gmRef.current?.refreshVehicle(reset);
    setSave({ ...reset });
    setActiveLevelId(1);
  };

  const activeLevel = useMemo(() => getLevelById(activeLevelId), [activeLevelId]);

  // v15 P11 — stable callbacks for React.memo(PlayingHUD): only `hud` (10 Hz) / floatingCoins should re-render the HUD
  const hudActionTap = useCallback(() => { gmRef.current?.triggerActionTap(); }, []);
  const hudExitVehicle = useCallback(() => { gmRef.current?.triggerExitVehicle(); }, []);
  const hudDetachWinch = useCallback(() => { gmRef.current?.triggerDetachWinch(); }, []);
  const hudResetVehicle = useCallback(() => { gmRef.current?.resetVehicle(); }, []);
  const hudPause = useCallback(() => {
    soundManager.playClick();
    gmRef.current?.setPaused(true);
    setScreen('paused');
  }, []);

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-slate-950 select-none touch-none">
      {/* Isolated Three.js Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full z-0" />

      {screen === 'title' && (
        <TitleScreen
          save={save}
          onStartQuickPlay={startLevel}
          onNavigate={navigate}
        />
      )}

      {screen === 'map' && (
        <MissionMapScreen
          save={save}
          onSelectChapter={(chId) => {
            soundManager.playClick();
            setSelectedChapterId(chId);
            setScreen('levels');
          }}
          onBack={handleReturnTitle}
        />
      )}

      {screen === 'levels' && (
        <LevelSelectScreen
          save={save}
          initialChapterId={selectedChapterId}
          onStartLevel={startLevel}
          onBack={() => {
            soundManager.playClick();
            setScreen('map');
          }}
        />
      )}

      {screen === 'briefing' && (
        <MissionBriefingScreen
          level={getLevelById(briefingLevelId)}
          save={save}
          onDepart={departBriefing}
          onBack={() => {
            soundManager.playClick();
            setScreen(prevScreen === 'title' ? 'title' : 'levels');
          }}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && (
        <PlayingHUD
          level={activeLevel}
          hud={hud}
          showMinimap={save.settings.showMinimap}
          largeControls={save.settings.largeControls}
          floatingCoins={floatingCoins}
          onTouchChange={handleTouchChange}
          onActionTap={hudActionTap}
          onExitVehicle={hudExitVehicle}
          onDetachWinch={hudDetachWinch}
          onResetVehicle={hudResetVehicle}
          onPause={hudPause}
        />
      )}

      {screen === 'paused' && (
        <PauseModal
          level={activeLevel}
          onResume={handleResume}
          onRestart={() => startLevel(activeLevel.id)}
          onOpenGarage={() => {
            setPrevScreen('paused');
            setGarageTab('vehicles');
            setScreen('garage');
          }}
          onOpenSettings={() => {
            setPrevScreen('paused');
            setScreen('settings');
          }}
          onExit={handleReturnTitle}
        />
      )}

      {screen === 'result' && result && (
        <ResultModal
          summary={result}
          hasNextLevel={result.levelId < 20}
          bgImage={resultBg}
          chapterId={getLevelById(result.levelId).chapterId}
          onNextLevel={() => startLevel(result.levelId + 1)}
          onRetry={() => startLevelDirect(result.levelId)}
          onOpenGarage={() => {
            setPrevScreen('result');
            setGarageTab('upgrades');
            setScreen('garage');
          }}
          onOpenMap={() => {
            gmRef.current?.returnToTitle();
            setScreen('map');
          }}
        />
      )}

      {(screen === 'garage' || screen === 'upgrades' || screen === 'equipment') && (
        <GarageModal
          save={save}
          initialTab={garageTab}
          onSelectVehicle={handleSelectVehicle}
          onUnlockVehicle={handleUnlockVehicle}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectPaint={handleSelectPaint}
          onBuyEquipment={handleBuyEquipment}
          onToggleEquipment={handleToggleEquipment}
          onBuyBase={handleBuyBase}
          onBack={() => {
            soundManager.playClick();
            setScreen(prevScreen === 'garage' || prevScreen === 'upgrades' || prevScreen === 'equipment' ? 'title' : prevScreen);
          }}
        />
      )}

      {screen === 'settings' && (
        <SettingsModal
          settings={save.settings}
          coins={save.coins}
          onChange={handleSettingsChange}
          onAddTestCoins={handleAddTestCoins}
          onResetSave={handleResetSave}
          onBack={() => {
            soundManager.playClick();
            setScreen(prevScreen === 'settings' ? 'title' : prevScreen);
          }}
        />
      )}

      {/* v15 P11 — 首次进入新章节时的增量加载层（地形骨架 + 雪地贴图） */}
      {chapterLoading && (
        <div
          className="sr-chapter-loading absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/95 text-slate-100"
          role="status"
          aria-live="polite"
        >
          <div className="sr-chapter-spinner h-11 w-11 rounded-full border-[3px] border-white/20 border-t-sky-300 animate-spin" />
          <div className="mt-5 text-[15px] font-semibold tracking-wide" style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}>
            {t('loading.chapter', { n: chapterLoading.chapterId })}
          </div>
          <div className="mt-2 text-[13px] tabular-nums text-sky-200/90" style={{ fontFamily: "'Outfit', system-ui, sans-serif" }}>
            {chapterLoading.percent}%
          </div>
        </div>
      )}
    </div>
  );
}
