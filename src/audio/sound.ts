export class SoundEngine {
  private ctx: AudioContext | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private slideGain: GainNode | null = null;
  private slideFilter: BiquadFilterNode | null = null;
  private stepTimer = 0;
  public enabled = true;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    const bufSize = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;

    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 320;
    this.windFilter.Q.value = 1.4;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.ctx.destination);
    windSrc.start();

    const slideSrc = this.ctx.createBufferSource();
    slideSrc.buffer = noiseBuf;
    slideSrc.loop = true;
    this.slideFilter = this.ctx.createBiquadFilter();
    this.slideFilter.type = 'lowpass';
    this.slideFilter.frequency.value = 480;
    this.slideGain = this.ctx.createGain();
    this.slideGain.gain.value = 0;
    slideSrc.connect(this.slideFilter).connect(this.slideGain).connect(this.ctx.destination);
    slideSrc.start();
  }

  public silence(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.windGain?.gain.setTargetAtTime(0, now, 0.04);
    this.slideGain?.gain.setTargetAtTime(0, now, 0.04);
  }

  public updateContinuous(
    speed: number,
    isSliding: boolean,
    isWallRunning: boolean,
    onGround: boolean,
    dt: number,
  ): void {
    if (!this.ctx || !this.enabled) {
      this.silence();
      return;
    }
    const now = this.ctx.currentTime;
    const windAmt = Math.max(0, Math.min(1, (speed - 12) / 28));
    this.windGain?.gain.setTargetAtTime(windAmt * 0.14, now, 0.08);
    this.windFilter?.frequency.setTargetAtTime(280 + windAmt * 980, now, 0.08);

    const slideAmt = isSliding && onGround ? Math.min(1, speed / 22) : 0;
    this.slideGain?.gain.setTargetAtTime(slideAmt * 0.11, now, 0.05);
    this.slideFilter?.frequency.setTargetAtTime(360 + slideAmt * 520, now, 0.06);

    if ((onGround && !isSliding && speed > 4.5) || isWallRunning) {
      const interval = isWallRunning ? 0.19 : Math.max(0.22, 0.42 - speed * 0.008);
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = interval;
        this.playStep(isWallRunning);
      }
    } else {
      this.stepTimer = 0.08;
    }
  }

  public playStep(wall: boolean): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(wall ? 210 : 145, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.055);
    g.gain.setValueAtTime(wall ? 0.06 : 0.045, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playJump(combo = 0, accent = false): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = accent ? 'sine' : 'triangle';
    const base = accent ? 280 + Math.min(combo, 8) * 35 : 190;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.11);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playDash(): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(160, now);
    osc1.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    g1.gain.setValueAtTime(0.18, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc1.connect(g1).connect(this.ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.21);

    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(620, now);
    osc2.frequency.exponentialRampToValueAtTime(1180, now + 0.14);
    g2.gain.setValueAtTime(0.07, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc2.connect(g2).connect(this.ctx.destination);
    osc2.start(now);
    osc2.stop(now + 0.17);
  }

  public playRing(combo = 1): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    const pitchMult = 1 + Math.min(combo, 6) * 0.05;
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * pitchMult, now + idx * 0.035);
      g.gain.setValueAtTime(0.075, now + idx * 0.035);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.035 + 0.28);
      osc.connect(g).connect(this.ctx!.destination);
      osc.start(now + idx * 0.035);
      osc.stop(now + idx * 0.035 + 0.3);
    });
  }

  public playPad(): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.24);
    g.gain.setValueAtTime(0.13, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playGrab(): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.085);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playClimbFinish(): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.09);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playBhop(): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.075);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playCheckpoint(ahead: boolean): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const notes = ahead ? [587.33, 880.0] : [493.88, 659.25];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);
      g.gain.setValueAtTime(0.08, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.22);
      osc.connect(g).connect(this.ctx!.destination);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.24);
    });
  }

  public playFinish(isRecord: boolean): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const notes = isRecord ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);
      g.gain.setValueAtTime(0.1, now + idx * 0.065);
      g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.065 + 0.42);
      osc.connect(g).connect(this.ctx!.destination);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.45);
    });
  }
}
