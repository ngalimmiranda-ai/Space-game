class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
  }

  public isMuted(): boolean {
    return this.muted;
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
}

export const soundEngine = new SoundEngine();
