export type MusicContext = 'space' | 'interior' | 'planet' | 'underground';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private musicMuted = false;

  // Generative ambient space music nodes
  private musicStarted = false;
  private musicGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private padOscSub: OscillatorNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private shimmerTimer: number | null = null;
  private musicContext: MusicContext = 'space';
  private noteStep = 0;

  private ensureContext(allowWhenMuted = false): AudioContext | null {
    if (this.muted && !allowWhenMuted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    this.syncMusicGain();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMusicMuted(muted: boolean) {
    this.musicMuted = muted;
    if (!muted && !this.musicStarted) {
      this.startBackgroundMusic();
    }
    this.syncMusicGain();
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setMusicContext(context: MusicContext) {
    if (this.musicContext === context) return;
    this.musicContext = context;
    if (!this.ctx || !this.padFilter) return;

    const now = this.ctx.currentTime;
    const cutoff =
      context === 'interior'
        ? 780
        : context === 'underground'
        ? 620
        : context === 'planet'
        ? 1350
        : 1200;
    this.padFilter.frequency.setTargetAtTime(cutoff, now, 0.7);
  }

  private syncMusicGain() {
    if (!this.ctx || !this.musicGain) return;
    if (!this.muted && !this.musicMuted && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const target = this.muted || this.musicMuted ? 0.0001 : 0.16;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  public startBackgroundMusic() {
    if (this.musicStarted) {
      this.syncMusicGain();
      return;
    }
    const ctx = this.ensureContext(true);
    if (!ctx) return;

    this.musicStarted = true;
    const now = ctx.currentTime;

    const musicGain = ctx.createGain();
    musicGain.gain.setValueAtTime(
      this.muted || this.musicMuted ? 0.0001 : 0.16,
      now
    );
    musicGain.connect(ctx.destination);
    this.musicGain = musicGain;

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(1200, now);
    padFilter.Q.setValueAtTime(1.1, now);

    // Space echo delay bus for lush ambient melody
    const delay = ctx.createDelay(2.0);
    delay.delayTime.setValueAtTime(0.55, now);
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.36, now);
    const delayTone = ctx.createBiquadFilter();
    delayTone.type = 'lowpass';
    delayTone.frequency.setValueAtTime(2200, now);

    padFilter.connect(musicGain);
    padFilter.connect(delay);
    delay.connect(delayTone);
    delayTone.connect(delayFeedback);
    delayFeedback.connect(delay);
    delayTone.connect(musicGain);
    this.padFilter = padFilter;

    // Audible midrange cosmic pad + warm bass
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const oscSub = ctx.createOscillator();

    oscA.type = 'sawtooth';
    oscB.type = 'triangle';
    oscSub.type = 'sine';

    oscA.frequency.setValueAtTime(130.81, now); // C3
    oscB.frequency.setValueAtTime(196.0, now); // G3
    oscSub.frequency.setValueAtTime(65.41, now); // C2

    oscA.detune.setValueAtTime(-5, now);
    oscB.detune.setValueAtTime(5, now);

    const droneGainA = ctx.createGain();
    const droneGainB = ctx.createGain();
    const droneGainSub = ctx.createGain();
    droneGainA.gain.setValueAtTime(0.16, now);
    droneGainB.gain.setValueAtTime(0.24, now);
    droneGainSub.gain.setValueAtTime(0.28, now);

    oscA.connect(droneGainA);
    oscB.connect(droneGainB);
    oscSub.connect(droneGainSub);
    droneGainA.connect(padFilter);
    droneGainB.connect(padFilter);
    droneGainSub.connect(padFilter);

    // Slow breathing filter sweep
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.08, now);
    lfoGain.gain.setValueAtTime(280, now);
    lfo.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);

    oscA.start(now);
    oscB.start(now);
    oscSub.start(now);
    lfo.start(now);

    this.padOscA = oscA;
    this.padOscB = oscB;
    this.padOscSub = oscSub;
    this.lfoOsc = lfo;

    this.playAmbientNote();
    this.scheduleNextShimmer();
  }

  private scheduleNextShimmer() {
    if (!this.musicStarted || typeof window === 'undefined') return;
    const delayMs = 950 + Math.random() * 450;
    this.shimmerTimer = window.setTimeout(() => {
      this.playAmbientNote();
      this.scheduleNextShimmer();
    }, delayMs);
  }

  private playAmbientNote() {
    if (!this.ctx || !this.musicGain || this.muted || this.musicMuted) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
      return;
    }

    const now = this.ctx.currentTime;
    // 4-bar cosmic progression: Cmaj7 -> Am7 -> Fmaj7 -> G6
    const progressions: Array<{ rootA: number; rootB: number; pattern: number[] }> = [
      { rootA: 130.81, rootB: 196.0, pattern: [261.63, 329.63, 392.0, 493.88, 523.25, 392.0] },
      { rootA: 110.0, rootB: 164.81, pattern: [220.0, 261.63, 329.63, 392.0, 493.88, 329.63] },
      { rootA: 87.31, rootB: 130.81, pattern: [174.61, 261.63, 329.63, 392.0, 440.0, 329.63] },
      { rootA: 98.0, rootB: 146.83, pattern: [196.0, 293.66, 369.99, 440.0, 587.33, 392.0] },
    ];

    const chordIndex = Math.floor(this.noteStep / 6) % progressions.length;
    const noteInChord = this.noteStep % 6;
    const chord = progressions[chordIndex];
    this.noteStep++;

    if (this.padOscA && this.padOscB && this.padOscSub) {
      this.padOscA.frequency.setTargetAtTime(chord.rootA, now, 0.9);
      this.padOscB.frequency.setTargetAtTime(chord.rootB, now, 0.9);
      this.padOscSub.frequency.setTargetAtTime(chord.rootA * 0.5, now, 0.9);
    }

    const octaveMult = this.musicContext === 'underground' ? 0.5 : 1.0;
    const freq = chord.pattern[noteInChord] * octaveMult;

    const osc = this.ctx.createOscillator();
    const oscHarm = this.ctx.createOscillator();
    const noteGain = this.ctx.createGain();
    osc.type = 'triangle';
    oscHarm.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    oscHarm.frequency.setValueAtTime(freq * 2, now);

    const harmGain = this.ctx.createGain();
    harmGain.gain.setValueAtTime(0.25, now);

    noteGain.gain.setValueAtTime(0.0001, now);
    noteGain.gain.linearRampToValueAtTime(0.22, now + 0.14);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

    osc.connect(noteGain);
    oscHarm.connect(harmGain);
    harmGain.connect(noteGain);

    if (this.padFilter) {
      noteGain.connect(this.padFilter);
    } else {
      noteGain.connect(this.musicGain);
    }

    osc.start(now);
    oscHarm.start(now);
    osc.stop(now + 2.5);
    oscHarm.stop(now + 2.5);
  }

  public stopBackgroundMusic() {
    this.musicStarted = false;
    if (this.shimmerTimer !== null) {
      clearTimeout(this.shimmerTimer);
      this.shimmerTimer = null;
    }
    const nodes = [this.padOscA, this.padOscB, this.padOscSub, this.lfoOsc];
    for (const node of nodes) {
      try {
        node?.stop();
        node?.disconnect();
      } catch {
        // Ignore already stopped
      }
    }
    this.padOscA = null;
    this.padOscB = null;
    this.padOscSub = null;
    this.lfoOsc = null;
    this.padFilter = null;
    this.musicGain = null;
  }

  public playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playPickup(rare = false) {
    if (rare) {
      this.playTone(520, 880, 0.14, 'triangle', 0.09);
      setTimeout(() => this.playTone(780, 1320, 0.2, 'sine', 0.08), 80);
    } else {
      this.playTone(440, 680, 0.12, 'triangle', 0.07);
    }
  }

  public playCraft() {
    this.playTone(220, 330, 0.1, 'square', 0.05);
    setTimeout(() => this.playTone(440, 660, 0.16, 'triangle', 0.08), 90);
    setTimeout(() => this.playTone(660, 990, 0.22, 'sine', 0.07), 180);
  }

  public playGrappleFire() {
    this.playTone(680, 190, 0.16, 'sawtooth', 0.06);
  }

  public playGrappleHit() {
    this.playTone(180, 95, 0.1, 'triangle', 0.09);
  }

  public playLaserPulse() {
    this.playTone(320, 260, 0.07, 'sawtooth', 0.03);
  }

  public playRepairPulse() {
    this.playTone(540, 740, 0.09, 'sine', 0.04);
  }

  public playScannerPing() {
    this.playTone(880, 420, 0.45, 'sine', 0.09);
    setTimeout(() => this.playTone(1120, 620, 0.35, 'sine', 0.05), 140);
  }

  public playAirlock() {
    this.playTone(140, 70, 0.25, 'sine', 0.08);
    setTimeout(() => this.playTone(340, 180, 0.18, 'triangle', 0.05), 120);
  }

  public playLanding() {
    this.playTone(160, 55, 0.45, 'triangle', 0.1);
  }

  public playDiscovery() {
    this.playTone(392, 523, 0.18, 'sine', 0.08);
    setTimeout(() => this.playTone(523, 659, 0.22, 'sine', 0.08), 130);
    setTimeout(() => this.playTone(659, 784, 0.32, 'triangle', 0.08), 260);
  }

  public playImpact() {
    this.playTone(110, 42, 0.22, 'sawtooth', 0.11);
  }

  public playSplash() {
    this.playTone(340, 140, 0.14, 'sine', 0.08);
    setTimeout(() => this.playTone(520, 260, 0.12, 'triangle', 0.05), 55);
  }

  public playBiteAlert() {
    this.playTone(620, 880, 0.1, 'triangle', 0.09);
    setTimeout(() => this.playTone(880, 1180, 0.14, 'sine', 0.09), 90);
  }
}

export const soundEngine = new SoundEngine();
