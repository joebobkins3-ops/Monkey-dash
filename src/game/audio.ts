export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.14,
    slideToFreq?: number,
    delay = 0
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideToFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public jump(doubleJump = false): void {
    const jitter = 0.94 + Math.random() * 0.12;
    if (doubleJump) {
      this.tone(360 * jitter, 0.14, 'triangle', 0.14, 740 * jitter);
      this.tone(540 * jitter, 0.1, 'sine', 0.08, 880 * jitter, 0.03);
    } else {
      this.tone(240 * jitter, 0.14, 'triangle', 0.15, 520 * jitter);
    }
  }

  public land(): void {
    this.tone(135, 0.07, 'sine', 0.1, 70);
  }

  public banana(combo: number, golden = false): void {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    const base = scale[Math.min(scale.length - 1, Math.floor(combo / 2))];
    const jitter = 0.98 + Math.random() * 0.04;
    this.tone(base * jitter, 0.12, 'sine', 0.12, base * 1.15);
    if (golden) {
      this.tone(base * 1.5, 0.18, 'triangle', 0.11, base * 2, 0.04);
    }
  }

  public vineGrab(): void {
    this.tone(300, 0.11, 'sine', 0.11, 480);
  }

  public vineLaunch(): void {
    this.tone(320, 0.18, 'triangle', 0.15, 860);
    this.tone(520, 0.14, 'sine', 0.09, 1040, 0.04);
  }

  public bounce(): void {
    this.tone(190, 0.24, 'sine', 0.18, 690);
    this.tone(320, 0.16, 'triangle', 0.1, 880, 0.05);
  }

  public dash(): void {
    this.tone(560, 0.16, 'sawtooth', 0.08, 190);
    this.tone(820, 0.12, 'sine', 0.06, 360);
  }

  public powerUp(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, 0.2, 'triangle', 0.12, n * 1.04, i * 0.045);
    });
  }

  public fever(): void {
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((n, i) => {
      this.tone(n, 0.28, 'triangle', 0.14, n * 1.08, i * 0.05);
    });
  }

  public shieldBreak(): void {
    this.tone(620, 0.16, 'square', 0.09, 180);
    this.tone(380, 0.2, 'triangle', 0.12, 110, 0.04);
  }

  public toucanWarn(): void {
    this.tone(740, 0.09, 'square', 0.06, 620);
    this.tone(740, 0.09, 'square', 0.06, 620, 0.11);
  }

  public newBest(): void {
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((n, i) => {
      this.tone(n, 0.24, 'triangle', 0.14, undefined, i * 0.06);
    });
  }

  public countdown(go = false): void {
    if (go) {
      this.tone(880, 0.26, 'triangle', 0.16, 1046.5);
    } else {
      this.tone(440, 0.12, 'sine', 0.12);
    }
  }

  public win(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, i) => {
      this.tone(n, 0.34, 'triangle', 0.15, undefined, i * 0.075);
    });
  }

  public fall(): void {
    this.tone(340, 0.36, 'sawtooth', 0.11, 95);
    this.tone(240, 0.32, 'triangle', 0.12, 65, 0.08);
  }

  public buy(): void {
    this.tone(660, 0.09, 'sine', 0.12);
    this.tone(990, 0.16, 'triangle', 0.12, undefined, 0.06);
  }
}
