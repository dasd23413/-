/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GameManager, TouchInputState } from './game/GameManager';
import {
  BaseFacilityId,
  CameraMode,
  EquipmentId,
  GameSettings,
  HudSnapshot,
  MissionEndSummary,
  SaveDataV2,
  ScreenId,
  UpgradeKey,
  VehicleId,
} from './game/types';
import { getLevelById } from './game/levels';
import {
  BASE_FACILITIES,
  EQUIPMENT_LIST,
  getUpgradeCost,
  PAINT_OPTIONS,
  UPGRADE_META,
  VEHICLE_LIST,
} from './game/vehicles';
import { saveManager } from './game/SaveManager';
import { soundManager } from './audio/SoundManager';
import { TitleScreen } from './ui/TitleScreen';
import { MissionMapScreen } from './ui/MissionMapScreen';
import { LevelSelectScreen } from './ui/LevelSelectScreen';
import { PlayingHUD } from './ui/PlayingHUD';
import { ResultModal } from './ui/ResultModal';
import { GarageModal, GarageTab } from './ui/GarageModal';
import { BaseModal } from './ui/BaseModal';
import { SettingsModal } from './ui/SettingsModal';
import { PauseModal } from './ui/PauseModal';

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const gmRef = useRef<GameManager | null>(null);

  const [save, setSave] = useState<SaveDataV2>(() => ({ ...saveManager.getData() }));
  const [screen, setScreen] = useState<ScreenId>('title');
  const [prevScreen, setPrevScreen] = useState<ScreenId>('title');
  const [selectedChapterId, setSelectedChapterId] = useState<number>(1);
  const [activeLevelId, setActiveLevelId] = useState<number>(() => saveManager.getData().unlockedLevel);
  const [garageTab, setGarageTab] = useState<GarageTab>('vehicles');
  const [cameraMode, setCameraMode] = useState<CameraMode>(() => saveManager.getData().settings.cameraMode);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [result, setResult] = useState<MissionEndSummary | null>(null);
  const [floatingCoins, setFloatingCoins] = useState<number | null>(null);
  const floatTimerRef = useRef<number | null>(null);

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

    gm.onMissionEnd = (summary) => {
      const updated = saveManager.update((draft) => {
        draft.coins += summary.coinsEarned;
        draft.xp += summary.xpEarned;
        if (summary.success) {
          draft.totalRescues += 1;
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
        }
      });
      setSave({ ...updated });
      setResult(summary);
      setScreen('result');
    };

    const onResize = () => {
      if (mountRef.current && gmRef.current) {
        gmRef.current.handleResize(mountRef.current.clientWidth, mountRef.current.clientHeight);
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      if (floatTimerRef.current) clearTimeout(floatTimerRef.current);
      gm.dispose();
      gmRef.current = null;
    };
  }, []);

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
    if (next === 'upgrades') setGarageTab('upgrades');
    if (next === 'equipment') setGarageTab('equipment');
    setPrevScreen(screen);
    setScreen(next);
  };

  const startLevel = (levelId: number) => {
    soundManager.playClick();
    const lvl = getLevelById(levelId);
    const curSave = saveManager.getData();
    setActiveLevelId(levelId);
    setSelectedChapterId(lvl.chapterId);
    setResult(null);
    setHud(null);
    setScreen('playing');
    gmRef.current?.startMission(lvl, curSave);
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

  const handleTouchChange = (partial: Partial<TouchInputState>) => {
    gmRef.current?.setTouchInput(partial);
  };

  const handleCycleCamera = () => {
    soundManager.playClick();
    if (!gmRef.current) return;
    const mode = gmRef.current.cycleCameraMode();
    setCameraMode(mode);
    const updated = saveManager.update((d) => {
      d.settings.cameraMode = mode;
    });
    setSave({ ...updated });
  };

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

  const handleBuyOrToggleEquipment = (id: EquipmentId) => {
    const eq = EQUIPMENT_LIST.find((e) => e.id === id);
    if (!eq) return;
    const cur = saveManager.getData();
    if (!cur.ownedEquipment.includes(id)) {
      if (cur.coins < eq.cost) return;
      const updated = saveManager.update((d) => {
        d.coins -= eq.cost;
        d.ownedEquipment.push(id);
        d.equippedEquipment.push(id);
      });
      soundManager.playUpgrade();
      setSave({ ...updated });
      gmRef.current?.refreshVehicle(updated);
    } else {
      const updated = saveManager.update((d) => {
        if (d.equippedEquipment.includes(id)) {
          d.equippedEquipment = d.equippedEquipment.filter((x) => x !== id);
        } else {
          d.equippedEquipment.push(id);
        }
      });
      soundManager.playClick();
      setSave({ ...updated });
      gmRef.current?.refreshVehicle(updated);
    }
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

  const handleUpgradeFacility = (id: BaseFacilityId) => {
    const def = BASE_FACILITIES.find((f) => f.id === id);
    if (!def) return;
    const cur = saveManager.getData();
    const lv = cur.baseUpgrades[id] || 1;
    if (lv >= def.maxLevel) return;
    const cost = def.baseCost + (lv - 1) * def.costStep;
    if (cur.coins < cost) return;
    const updated = saveManager.update((d) => {
      d.coins -= cost;
      d.baseUpgrades[id] = lv + 1;
    });
    soundManager.playUpgrade();
    setSave({ ...updated });
  };

  const handleSettingsChange = (next: GameSettings) => {
    const updated = saveManager.update((d) => {
      d.settings = next;
    });
    soundManager.applySettings(next);
    gmRef.current?.applyQuality(next);
    setCameraMode(next.cameraMode);
    setSave({ ...updated });
  };

  const handleResetSave = () => {
    const reset = saveManager.reset();
    soundManager.applySettings(reset.settings);
    gmRef.current?.applyQuality(reset.settings);
    gmRef.current?.refreshVehicle(reset);
    setSave({ ...reset });
    setActiveLevelId(1);
    setCameraMode(reset.settings.cameraMode);
  };

  const activeLevel = getLevelById(activeLevelId);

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

      {(screen === 'playing' || screen === 'paused') && (
        <PlayingHUD
          level={activeLevel}
          hud={hud}
          cameraMode={cameraMode}
          showMinimap={save.settings.showMinimap}
          largeControls={save.settings.largeControls}
          floatingCoins={floatingCoins}
          onTouchChange={handleTouchChange}
          onActionTap={() => gmRef.current?.triggerActionTap()}
          onDetachWinch={() => gmRef.current?.triggerDetachWinch()}
          onCycleCamera={handleCycleCamera}
          onResetVehicle={() => gmRef.current?.resetVehicle()}
          onPause={() => {
            soundManager.playClick();
            gmRef.current?.setPaused(true);
            setScreen('paused');
          }}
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
          onNextLevel={() => startLevel(result.levelId + 1)}
          onRetry={() => startLevel(result.levelId)}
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
          onBuyOrToggleEquipment={handleBuyOrToggleEquipment}
          onSelectPaint={handleSelectPaint}
          onBack={() => {
            soundManager.playClick();
            setScreen(prevScreen === 'garage' || prevScreen === 'upgrades' || prevScreen === 'equipment' ? 'title' : prevScreen);
          }}
        />
      )}

      {screen === 'base' && (
        <BaseModal
          save={save}
          onUpgradeFacility={handleUpgradeFacility}
          onBack={() => {
            soundManager.playClick();
            setScreen('title');
          }}
        />
      )}

      {screen === 'settings' && (
        <SettingsModal
          settings={save.settings}
          onChange={handleSettingsChange}
          onResetSave={handleResetSave}
          onBack={() => {
            soundManager.playClick();
            setScreen(prevScreen === 'settings' ? 'title' : prevScreen);
          }}
        />
      )}
    </div>
  );
}
