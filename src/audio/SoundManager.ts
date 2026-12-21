/**
 * Snow Rescue Simulator — Procedural Web Audio Synthesizer
 * 100% Web Audio API, zero external files. Supports independent SFX, Music, and Ambient Wind volumes.
 */
import { GameSettings, VehicleId, WeatherMode } from '../game/types';

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  private sfxVolume = 0.85;
  private musicVolume = 0.45;
  private ambientVolume = 0.55;
  private sfxMuted = false;
  private musicMuted = false;
  private ambientMuted = false;

  // Continuous engine
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Continuous plow scrape
  private plowFilter: BiquadFilterNode | null = null;
  private plowGain: GainNode | null = null;

  // Continuous tire/snow friction
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  // Continuous winch hydraulic whine
  private winchOsc: OscillatorNode | null = null;
  private winchGain: GainNode | null = null;

  // Continuous ambient wind/blizzard
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private activeDriving = false;

  // Cozy winter chord scale (D major / B minor warm tones)
  private readonly melodyNotes = [293.66, 369.99, 440.0, 493.88, 587.33, 440.0, 369.99, 329.63];
  private readonly bassNotes = [146.83, 123.47, 164.81, 110.0];

  public applySettings(settings: GameSettings) {
    this.sfxVolume = settings.sfxVolume;
    this.musicVolume = settings.musicVolume;
    this.ambientVolume = settings.ambientVolume;
    this.sfxMuted = settings.sfxMuted;
    this.musicMuted = settings.musicMuted;
    this.ambientMuted = settings.ambientMuted;
    this.syncGains();
  }

  private syncGains() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxMuted ? 0 : this.sfxVolume, t, 0.05);
    }
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.musicMuted ? 0 : this.musicVolume * 0.35, t, 0.08);
    }
    if (this.ambientGain) {
      this.ambientGain.gain.setTargetAtTime(this.ambientMuted ? 0 : this.ambientVolume * 0.28, t, 0.12);
    }
  }

  public init() {
    if (this.ctx) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.9;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();

      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.ambientGain.connect(this.masterGain);

      this.syncGains();

      // Shared 2.5s pink-ish noise buffer
      const bufSize = Math.floor(this.ctx.sampleRate * 2.5);
      this.noiseBuffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        last = last * 0.72 + w * 0.28;
        data[i] = last;
      }

      this.setupEngine();
      this.setupPlow();
      this.setupTire();
      this.setupWinch();
      this.setupWind();
      this.startMusicLoop();
    } catch {
      // Blocked until user interaction
    }
  }

  public resume() {
    if (!this.ctx) {
      this.init();
    } else if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private setupEngine() {
    if (!this.ctx || !this.sfxGain) return;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 210;
    this.engineFilter.Q.value = 2.0;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 46;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 92;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.engineOsc1.start();
    this.engineOsc2.start();
  }

  private setupPlow() {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    this.plowGain = this.ctx.createGain();
    this.plowGain.gain.value = 0;

    this.plowFilter = this.ctx.createBiquadFilter();
    this.plowFilter.type = 'bandpass';
    this.plowFilter.frequency.value = 480;
    this.plowFilter.Q.value = 0.9;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.connect(this.plowFilter);
    this.plowFilter.connect(this.plowGain);
    this.plowGain.connect(this.sfxGain);
    src.start();
  }

  private setupTire() {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0;

    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1150;
    this.tireFilter.Q.value = 1.6;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.sfxGain);
    src.start();
  }

  private setupWinch() {
    if (!this.ctx || !this.sfxGain) return;
    this.winchGain = this.ctx.createGain();
    this.winchGain.gain.value = 0;

    this.winchOsc = this.ctx.createOscillator();
    this.winchOsc.type = 'square';
    this.winchOsc.frequency.value = 160;

    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 600;

    this.winchOsc.connect(f);
    f.connect(this.winchGain);
    this.winchGain.connect(this.sfxGain);
    this.winchOsc.start();
  }

  private setupWind() {
    if (!this.ctx || !this.noiseBuffer || !this.ambientGain) return;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.08;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 340;
    this.windFilter.Q.value = 1.4;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.ambientGain);
    src.start();
  }

  public setWeatherAmbience(weather: WeatherMode) {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const t = this.ctx.currentTime;
    const isBlizzard = weather === 'blizzard' || weather === 'night_blizzard';
    const isFlurry = weather === 'flurries';
    const targetGain = isBlizzard ? 0.34 : isFlurry ? 0.16 : 0.07;
    const targetFreq = isBlizzard ? 620 : isFlurry ? 410 : 280;
    this.windGain.gain.setTargetAtTime(targetGain, t, 0.6);
    this.windFilter.frequency.setTargetAtTime(targetFreq, t, 0.6);
  }

  public setDrivingActive(active: boolean) {
    this.activeDriving = active;
    if (!active && this.ctx) {
      const t = this.ctx.currentTime;
      this.engineGain?.gain.setTargetAtTime(0, t, 0.12);
      this.plowGain?.gain.setTargetAtTime(0, t, 0.08);
      this.tireGain?.gain.setTargetAtTime(0, t, 0.08);
      this.winchGain?.gain.setTargetAtTime(0, t, 0.08);
    }
  }

  public updateContinuous(params: {
    vehicleId: VehicleId;
    speedRatio: number;
    throttle: number;
    isPlowing: boolean;
    slipIntensity: number;
    winchReeling: boolean;
    winchTension: number;
  }) {
    if (!this.ctx || !this.activeDriving || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const sr = Math.max(0, Math.min(1.25, params.speedRatio));

    // Engine character per vehicle
    const baseHz = params.vehicleId === 'snowmobile' ? 78 : params.vehicleId === 'tracked_rover' ? 42 : 48;
    const mult = params.vehicleId === 'snowmobile' ? 1.5 : 2.0;

    if (this.engineOsc1 && this.engineOsc2 && this.engineFilter && this.engineGain) {
      const freq = baseHz + sr * 88 + Math.abs(params.throttle) * 18;
      this.engineOsc1.frequency.setTargetAtTime(freq, t, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(freq * mult, t, 0.05);
      this.engineFilter.frequency.setTargetAtTime(160 + sr * 480 + Math.abs(params.throttle) * 240, t, 0.08);
      this.engineGain.gain.setTargetAtTime(0.05 + Math.abs(params.throttle) * 0.08 + sr * 0.06, t, 0.08);
    }

    if (this.plowGain && this.plowFilter) {
      this.plowGain.gain.setTargetAtTime(params.isPlowing ? Math.min(0.24, sr * 0.28) : 0, t, 0.08);
      this.plowFilter.frequency.setTargetAtTime(340 + sr * 620, t, 0.08);
    }

    if (this.tireGain && this.tireFilter) {
      const tireLevel = Math.min(0.22, params.slipIntensity * 0.22 + sr * 0.04);
      this.tireGain.gain.setTargetAtTime(sr > 0.05 ? tireLevel : 0, t, 0.06);
      this.tireFilter.frequency.setTargetAtTime(750 + params.slipIntensity * 950, t, 0.06);
    }

    if (this.winchGain && this.winchOsc) {
      const active = params.winchReeling || params.winchTension > 0.45;
      this.winchGain.gain.setTargetAtTime(active ? 0.07 + params.winchTension * 0.08 : 0, t, 0.05);
      this.winchOsc.frequency.setTargetAtTime(140 + params.winchTension * 240, t, 0.05);
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.16,
    delay = 0,
    endFreq?: number
  ) {
    if (!this.ctx || !this.sfxGain || this.sfxMuted || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  public playCollision(intensity = 1.0) {
    const v = Math.min(0.28, 0.12 * intensity);
    this.playTone(135 * Math.max(0.7, intensity), 0.18, 'triangle', v, 0, 36);
  }

  public playWinchAttach() {
    this.playTone(320, 0.08, 'square', 0.12, 0, 520);
    this.playTone(680, 0.14, 'triangle', 0.14, 0.07, 880);
  }

  public playWinchDetach() {
    this.playTone(540, 0.1, 'triangle', 0.12, 0, 220);
  }

  public playObstacleClear() {
    this.playTone(220, 0.12, 'sawtooth', 0.1, 0, 90);
    this.playTone(587.33, 0.18, 'triangle', 0.14, 0.08, 783.99);
  }

  public playMoundPop() {
    this.playTone(280, 0.14, 'triangle', 0.15, 0, 620);
  }

  public playRescueChime() {
    this.playTone(523.25, 0.14, 'sine', 0.16, 0);
    this.playTone(659.25, 0.14, 'sine', 0.16, 0.08);
    this.playTone(783.99, 0.28, 'sine', 0.18, 0.16);
  }

  public playCargoThud() {
    this.playTone(160, 0.16, 'triangle', 0.18, 0, 65);
    this.playTone(440, 0.14, 'sine', 0.12, 0.09);
  }

  public playServiceTick() {
    this.playTone(660, 0.1, 'sine', 0.08, 0, 740);
  }

  public playObjectivePing() {
    this.playTone(587.33, 0.12, 'triangle', 0.14, 0);
    this.playTone(880, 0.22, 'sine', 0.16, 0.09);
  }

  public playCoin() {
    this.playTone(987.77, 0.1, 'triangle', 0.12, 0);
    this.playTone(1318.51, 0.28, 'sine', 0.14, 0.06);
  }

  public playUpgrade() {
    [392, 493.88, 587.33, 783.99].forEach((f, i) => {
      this.playTone(f, 0.26, 'triangle', 0.13, i * 0.055);
    });
  }

  public playVictory() {
    const seq = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    seq.forEach((f, i) => {
      this.playTone(f, i === seq.length - 1 ? 0.5 : 0.16, 'triangle', 0.17, i * 0.11);
    });
  }

  public playFail() {
    this.playTone(349.23, 0.25, 'triangle', 0.16, 0, 311.13);
    this.playTone(293.66, 0.3, 'triangle', 0.16, 0.22, 220);
  }

  public playClick() {
    this.playTone(620, 0.05, 'sine', 0.08, 0, 760);
  }

  private startMusicLoop() {
    if (this.musicTimer) return;
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.musicMuted || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const f = this.melodyNotes[this.musicStep % this.melodyNotes.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(t);
      osc.stop(t + 1.2);

      if (this.musicStep % 2 === 0) {
        const bf = this.bassNotes[Math.floor(this.musicStep / 2) % this.bassNotes.length];
        const bOsc = this.ctx.createOscillator();
        const bG = this.ctx.createGain();
        bOsc.type = 'triangle';
        bOsc.frequency.setValueAtTime(bf, t);
        bG.gain.setValueAtTime(0.075, t);
        bG.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
        bOsc.connect(bG);
        bG.connect(this.musicGain);
        bOsc.start(t);
        bOsc.stop(t + 1.55);
      }

      this.musicStep++;
    }, 820);
  }

  public dispose() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const soundManager = new SoundManager();
