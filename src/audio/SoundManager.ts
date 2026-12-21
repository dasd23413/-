/**
 * Alpine Plow: Procedural Web Audio Synthesizer
 * Zero external sound file dependencies - 100% synthesized in Web Audio API.
 */

class SoundManager {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private isMusicMuted: boolean = false;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  // Engine synth nodes
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Plowing snow noise synth
  private plowSource: AudioBufferSourceNode | null = null;
  private plowFilter: BiquadFilterNode | null = null;
  private plowGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Drift skid noise synth
  private driftSource: AudioBufferSourceNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  // Ambient music interval
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicNotes = [293.66, 329.63, 369.99, 440.00, 493.88, 587.33, 659.25, 739.99]; // D Major pentatonic/diatonic cozy scale

  constructor() {
    const savedMute = localStorage.getItem('alpine_mute') === 'true';
    const savedMusicMute = localStorage.getItem('alpine_music_mute') === 'true';
    this.isMuted = savedMute;
    this.isMusicMuted = savedMusicMute;
  }

  public init() {
    if (this.ctx) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      // Master output
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.isMuted ? 0 : 0.8;
      this.masterGain.connect(this.ctx.destination);

      // SFX bus
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 1.0;
      this.sfxGain.connect(this.masterGain);

      // Music bus
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.isMusicMuted ? 0 : 0.28;
      this.musicGain.connect(this.masterGain);

      // Build continuous noise buffer (2 seconds loopable)
      const bufferSize = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        // Soft pink noise filter
        lastOut = (lastOut * 0.7) + (white * 0.3);
        data[i] = lastOut;
      }

      this.setupEngineSynth();
      this.setupPlowSynth();
      this.setupDriftSynth();
      this.startAmbientMusic();
    } catch {
      // AudioContext may be blocked until gesture
    }
  }

  public resume() {
    if (!this.ctx) {
      this.init();
    } else if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  private setupEngineSynth() {
    if (!this.ctx || !this.sfxGain) return;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 220;
    this.engineFilter.Q.value = 2.5;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 45;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 90;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.engineOsc1.start();
    this.engineOsc2.start();
  }

  private setupPlowSynth() {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;

    this.plowGain = this.ctx.createGain();
    this.plowGain.gain.value = 0.0;

    this.plowFilter = this.ctx.createBiquadFilter();
    this.plowFilter.type = 'bandpass';
    this.plowFilter.frequency.value = 450;
    this.plowFilter.Q.value = 1.0;

    this.plowSource = this.ctx.createBufferSource();
    this.plowSource.buffer = this.noiseBuffer;
    this.plowSource.loop = true;

    this.plowSource.connect(this.plowFilter);
    this.plowFilter.connect(this.plowGain);
    this.plowGain.connect(this.sfxGain);

    this.plowSource.start();
  }

  private setupDriftSynth() {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;

    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0.0;

    this.driftFilter = this.ctx.createBiquadFilter();
    this.driftFilter.type = 'highpass';
    this.driftFilter.frequency.value = 1200;
    this.driftFilter.Q.value = 2.0;

    this.driftSource = this.ctx.createBufferSource();
    this.driftSource.buffer = this.noiseBuffer;
    this.driftSource.loop = true;

    this.driftSource.connect(this.driftFilter);
    this.driftFilter.connect(this.driftGain);
    this.driftGain.connect(this.sfxGain);

    this.driftSource.start();
  }

  /**
   * Updates dynamic continuous sounds based on vehicle physics
   */
  public updateEngineSound(speedRatio: number, throttle: number, isPlowing: boolean, isDrifting: boolean, driftIntensity: number) {
    if (!this.ctx || this.isMuted) return;

    const t = this.ctx.currentTime;
    const clampedSpeed = Math.max(0, Math.min(1.2, speedRatio));

    // Engine sound parameters
    if (this.engineOsc1 && this.engineOsc2 && this.engineFilter && this.engineGain) {
      const baseFreq = 42 + (clampedSpeed * 95) + (Math.abs(throttle) * 20);
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, t, 0.05);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, t, 0.05);

      const filterFreq = 180 + (clampedSpeed * 450) + (Math.abs(throttle) * 300);
      this.engineFilter.frequency.setTargetAtTime(filterFreq, t, 0.08);

      const targetGain = 0.08 + (Math.abs(throttle) * 0.12) + (clampedSpeed * 0.08);
      this.engineGain.gain.setTargetAtTime(targetGain, t, 0.08);
    }

    // Snow plowing whoosh
    if (this.plowGain && this.plowFilter) {
      const targetPlowGain = isPlowing ? Math.min(0.28, clampedSpeed * 0.3) : 0.0;
      this.plowGain.gain.setTargetAtTime(targetPlowGain, t, 0.08);
      const plowCutoff = 350 + (clampedSpeed * 650);
      this.plowFilter.frequency.setTargetAtTime(plowCutoff, t, 0.08);
    }

    // Drift skid sound
    if (this.driftGain && this.driftFilter) {
      const targetDriftGain = isDrifting ? Math.min(0.25, driftIntensity * 0.28) : 0.0;
      this.driftGain.gain.setTargetAtTime(targetDriftGain, t, 0.04);
      const skidCutoff = 900 + (driftIntensity * 900);
      this.driftFilter.frequency.setTargetAtTime(skidCutoff, t, 0.05);
    }
  }

  /**
   * Chime for accumulating drift combos
   */
  public playDriftComboChime(comboLevel: number) {
    if (!this.ctx || this.isMuted || !this.sfxGain) return;
    const t = this.ctx.currentTime;

    const notes = [440, 554.37, 659.25, 830.61, 880, 1108.73, 1318.51];
    const noteIdx = Math.min(comboLevel, notes.length - 1);
    const freq = notes[noteIdx];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.05, t + 0.15);

    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(t);
    osc.stop(t + 0.35);
  }

  /**
   * Cash / Coin ding for earning rewards or clearing snow banks
   */
  public playCoinDing() {
    if (!this.ctx || this.isMuted || !this.sfxGain) return;
    const t = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(987.77, t); // B5
    osc1.frequency.setValueAtTime(1318.51, t + 0.07); // E6

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1975.53, t + 0.07); // B6

    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.sfxGain);

    osc1.start(t);
    osc2.start(t + 0.07);
    osc1.stop(t + 0.45);
    osc2.stop(t + 0.45);
  }

  /**
   * Solid collision thud when hitting a wall or fence
   */
  public playCollisionBonk(intensity = 1.0) {
    if (!this.ctx || this.isMuted || !this.sfxGain) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140 * intensity, t);
    osc.frequency.exponentialRampToValueAtTime(35, t + 0.2);

    const targetVol = Math.min(0.28, 0.15 * intensity);
    gain.gain.setValueAtTime(targetVol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(t);
    osc.stop(t + 0.22);
  }

  /**
   * Nitro boost whoosh
   */
  public playNitroBoost() {
    if (!this.ctx || this.isMuted || !this.sfxGain) return;
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.4);

    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);

    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(t);
    osc.stop(t + 0.5);
  }

  /**
   * Shop upgrade purchase fanfare
   */
  public playUpgradeSound() {
    if (!this.ctx || this.isMuted || !this.sfxGain) return;
    const t = this.ctx.currentTime;

    const chord = [392.00, 493.88, 587.33, 783.99]; // G Major
    chord.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.06);

      gain.gain.setValueAtTime(0.14, t + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.06 + 0.35);

      osc.connect(gain);
      gain.connect(this.sfxGain!);

      osc.start(t + idx * 0.06);
      osc.stop(t + idx * 0.06 + 0.35);
    });
  }

  /**
   * Level victory / objective complete fanfare
   */
  public playVictoryFanfare() {
    if (!this.ctx || this.isMuted || !this.sfxGain) return;
    const t = this.ctx.currentTime;

    const melody = [
      { f: 523.25, d: 0.12 }, // C5
      { f: 659.25, d: 0.12 }, // E5
      { f: 783.99, d: 0.12 }, // G5
      { f: 1046.50, d: 0.35 } // C6
    ];

    let delay = 0;
    melody.forEach((note) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.f, t + delay);

      gain.gain.setValueAtTime(0.2, t + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, t + delay + note.d);

      osc.connect(gain);
      gain.connect(this.sfxGain!);

      osc.start(t + delay);
      osc.stop(t + delay + note.d);

      delay += note.d * 0.85;
    });
  }

  /**
   * Cozy ambient winter progression synthesizer
   */
  private startAmbientMusic() {
    if (this.musicTimer) return;

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || this.isMuted || this.isMusicMuted || !this.musicGain) return;
      if (this.ctx.state !== 'running') return;

      const t = this.ctx.currentTime;
      const noteIdx = (this.musicStep * 2 + Math.floor(this.musicStep / 4)) % this.musicNotes.length;
      const freq = this.musicNotes[noteIdx];

      // Soft electric piano / chime tone
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);

      osc.connect(gain);
      gain.connect(this.musicGain);

      osc.start(t);
      osc.stop(t + 1.2);

      // Play soft bass tone occasionally
      if (this.musicStep % 4 === 0) {
        const bassOsc = this.ctx.createOscillator();
        const bassGain = this.ctx.createGain();

        bassOsc.type = 'triangle';
        bassOsc.frequency.setValueAtTime(freq / 2, t);

        bassGain.gain.setValueAtTime(0.09, t);
        bassGain.gain.exponentialRampToValueAtTime(0.001, t + 1.6);

        bassOsc.connect(bassGain);
        bassGain.connect(this.musicGain);

        bassOsc.start(t);
        bassOsc.stop(t + 1.6);
      }

      this.musicStep++;
    }, 750);
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    localStorage.setItem('alpine_mute', String(this.isMuted));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    }
    return this.isMuted;
  }

  public toggleMusicMute(): boolean {
    this.isMusicMuted = !this.isMusicMuted;
    localStorage.setItem('alpine_music_mute', String(this.isMusicMuted));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.isMusicMuted ? 0 : 0.28, this.ctx.currentTime, 0.05);
    }
    return this.isMusicMuted;
  }

  public getMutedState() {
    return {
      sfxMuted: this.isMuted,
      musicMuted: this.isMusicMuted
    };
  }

  public dispose() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
  }
}

export const soundManager = new SoundManager();
