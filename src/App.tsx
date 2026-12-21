/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GameManager, LEVEL_CONFIGS } from './game/GameManager';
import { GameState, CameraMode, LevelConfig, VehicleUpgrades } from './game/types';
import { soundManager } from './audio/SoundManager';
import { TitleScreen } from './ui/TitleScreen';
import { HUD } from './ui/HUD';
import { ShopModal } from './ui/ShopModal';
import { VictoryModal } from './ui/VictoryModal';
import { PauseModal } from './ui/PauseModal';

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const gameManagerRef = useRef<GameManager | null>(null);

  // High-level Game Shell State
  const [gameState, setGameState] = useState<GameState>('title');
  const [selectedLevelIdx, setSelectedLevelIdx] = useState<number>(0);
  const [cameraMode, setCameraMode] = useState<CameraMode>('iso_high');

  // Player & HUD State
  const [money, setMoney] = useState<number>(150);
  const [highScore, setHighScore] = useState<number>(0);
  const [speedKmh, setSpeedKmh] = useState<number>(0);
  const [clearPct, setClearPct] = useState<number>(0);
  const [boostTank, setBoostTank] = useState<number>(100);
  const [isPlowing, setIsPlowing] = useState<boolean>(false);
  const [gear, setGear] = useState<string>('D');
  const [comboState, setComboState] = useState({
    isActive: false,
    comboCount: 1,
    comboMultiplier: 1,
    currentPoints: 0,
    driftAngle: 0,
    timer: 0,
    streakTitle: '',
  });

  // Sound States
  const [isMuted, setIsMuted] = useState<boolean>(() => soundManager.getMutedState().sfxMuted);
  const [isMusicMuted, setIsMusicMuted] = useState<boolean>(() => soundManager.getMutedState().musicMuted);

  // Victory modal payload
  const [victoryStats, setVictoryStats] = useState<{
    level: LevelConfig;
    clearPct: number;
    cashEarned: number;
  } | null>(null);

  // 1. Initialize Three.js Game World once
  useEffect(() => {
    if (!mountRef.current) return;

    const gm = new GameManager(mountRef.current);
    gameManagerRef.current = gm;

    setMoney(gm.money);
    setHighScore(gm.highScore);

    // Bind HUD updates
    gm.onHudUpdate = (stats) => {
      setSpeedKmh(stats.speedKmh);
      setClearPct(stats.clearPct);
      setMoney(stats.money);
      setBoostTank(stats.boostTank);
      setIsPlowing(stats.isPlowing);
      setGear(stats.gear);
      setComboState({ ...stats.combo });
    };

    // Bind Victory Callback
    gm.onLevelWon = (level, stats) => {
      setVictoryStats({
        level,
        clearPct: stats.clearPct,
        cashEarned: stats.cashEarned,
      });
      setGameState('level_complete');
    };

    // Resize handler
    const handleResize = () => {
      if (mountRef.current && gameManagerRef.current) {
        gameManagerRef.current.handleResize(
          mountRef.current.clientWidth,
          mountRef.current.clientHeight
        );
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      gm.dispose();
      gameManagerRef.current = null;
    };
  }, []);

  // 2. Global Keyboard listener for Title Screen Start & Pause Toggle
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (gameState === 'title') {
        if (e.code === 'Space' || e.code === 'Enter') {
          handleStartGame(selectedLevelIdx);
        }
      } else if (gameState === 'playing') {
        if (e.code === 'Escape') {
          setGameState('paused');
        }
      } else if (gameState === 'paused') {
        if (e.code === 'Escape') {
          setGameState('playing');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [gameState, selectedLevelIdx]);

  // Actions
  const handleStartGame = (lvlIdx: number) => {
    if (!gameManagerRef.current) return;
    gameManagerRef.current.setLevel(lvlIdx);
    gameManagerRef.current.startGame();
    setSelectedLevelIdx(lvlIdx);
    setGameState('playing');
  };

  const handleOpenShop = () => {
    setGameState('shop');
  };

  const handleCloseShop = () => {
    if (gameManagerRef.current) {
      setMoney(gameManagerRef.current.money);
    }
    setGameState(victoryStats ? 'level_complete' : 'playing');
  };

  const handleBuyUpgrade = (key: keyof VehicleUpgrades, cost: number) => {
    if (!gameManagerRef.current) return false;
    const ok = gameManagerRef.current.buyUpgrade(key, cost);
    if (ok) {
      setMoney(gameManagerRef.current.money);
    }
    return ok;
  };

  const handleSelectPaint = (index: number, cost: number) => {
    if (!gameManagerRef.current) return false;
    const ok = gameManagerRef.current.selectPaint(index, cost);
    if (ok) {
      setMoney(gameManagerRef.current.money);
    }
    return ok;
  };

  const handleCycleCamera = () => {
    if (!gameManagerRef.current) return;
    const nextMode = gameManagerRef.current.cycleCameraMode();
    setCameraMode(nextMode);
  };

  const handleResetVehicle = () => {
    if (!gameManagerRef.current) return;
    gameManagerRef.current.resetVehicle();
  };

  const handleToggleMute = () => {
    const muted = soundManager.toggleMute();
    setIsMuted(muted);
  };

  const handleToggleMusicMute = () => {
    const muted = soundManager.toggleMusicMute();
    setIsMusicMuted(muted);
  };

  const handleNextLevel = () => {
    const nextIdx = selectedLevelIdx + 1;
    if (nextIdx < LEVEL_CONFIGS.length) {
      handleStartGame(nextIdx);
    } else {
      // free roam on last level
      handleStartGame(LEVEL_CONFIGS.length - 1);
    }
    setVictoryStats(null);
  };

  const handleContinueFreeRoam = () => {
    setGameState('playing');
    setVictoryStats(null);
  };

  const handleRestartLevel = () => {
    handleStartGame(selectedLevelIdx);
    setVictoryStats(null);
  };

  const handleReturnTitle = () => {
    setGameState('title');
    setVictoryStats(null);
    if (gameManagerRef.current) {
      gameManagerRef.current.resetVehicle();
    }
  };

  const currentLevelConfig = LEVEL_CONFIGS[selectedLevelIdx] || LEVEL_CONFIGS[0];
  const upgrades = gameManagerRef.current?.upgrades || {
    bladeLevel: 1,
    engineLevel: 1,
    tractionLevel: 1,
    saltSpreaderLevel: 0,
    nitroBoostLevel: 0,
    paintIndex: 0,
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans select-none">
      {/* 3D WebGL Canvas Mounting Container (Isolated ref, never re-renders) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full z-0 cursor-grab active:cursor-grabbing" />

      {/* --- UI GAME SHELL OVERLAYS --- */}

      {/* Title Screen View */}
      {gameState === 'title' && (
        <TitleScreen
          onStartGame={handleStartGame}
          onOpenShop={handleOpenShop}
          selectedLevel={selectedLevelIdx}
          onSelectLevel={setSelectedLevelIdx}
          money={money}
          highScore={highScore}
          isMuted={isMuted}
          isMusicMuted={isMusicMuted}
          onToggleMute={handleToggleMute}
          onToggleMusicMute={handleToggleMusicMute}
        />
      )}

      {/* Active Playing HUD */}
      {gameState === 'playing' && (
        <HUD
          level={currentLevelConfig}
          speedKmh={speedKmh}
          clearPct={clearPct}
          money={money}
          combo={comboState}
          boostTank={boostTank}
          isPlowing={isPlowing}
          gear={gear}
          cameraMode={cameraMode}
          isMuted={isMuted}
          isMusicMuted={isMusicMuted}
          hasNitro={upgrades.nitroBoostLevel > 0}
          onOpenShop={handleOpenShop}
          onCycleCamera={handleCycleCamera}
          onResetVehicle={handleResetVehicle}
          onToggleMute={handleToggleMute}
          onToggleMusicMute={handleToggleMusicMute}
          onPause={() => setGameState('paused')}
        />
      )}

      {/* Klaus's Garage Upgrades Modal */}
      {gameState === 'shop' && (
        <ShopModal
          money={money}
          upgrades={upgrades}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectPaint={handleSelectPaint}
          onClose={handleCloseShop}
        />
      )}

      {/* Victory / Goal Cleared Modal */}
      {gameState === 'level_complete' && victoryStats && (
        <VictoryModal
          level={victoryStats.level}
          clearPct={victoryStats.clearPct}
          cashEarned={victoryStats.cashEarned}
          hasNextLevel={selectedLevelIdx + 1 < LEVEL_CONFIGS.length}
          onNextLevel={handleNextLevel}
          onContinueFreeRoam={handleContinueFreeRoam}
          onOpenShop={handleOpenShop}
          onRestartLevel={handleRestartLevel}
        />
      )}

      {/* Pause Modal */}
      {gameState === 'paused' && (
        <PauseModal
          level={currentLevelConfig}
          onResume={() => setGameState('playing')}
          onRestart={handleRestartLevel}
          onOpenShop={handleOpenShop}
          onReturnTitle={handleReturnTitle}
          isMuted={isMuted}
          isMusicMuted={isMusicMuted}
          onToggleMute={handleToggleMute}
          onToggleMusicMute={handleToggleMusicMute}
        />
      )}
    </div>
  );
}
