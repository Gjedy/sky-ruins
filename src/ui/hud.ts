import type { PlayerState } from '../types';

interface SpeedLine {
  ang: number;
  off: number;
}

export class HudOverlay {
  private readonly hudCanvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly speedEl: HTMLElement;
  private readonly stateEl: HTMLElement;
  private readonly comboEl: HTMLElement;
  private readonly barEl: HTMLElement;
  private readonly peakEl: HTMLElement;
  private readonly ringsEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly speedLines: SpeedLine[];
  private toastTimer: number | null = null;

  constructor() {
    this.hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement;
    this.ctx = this.hudCanvas.getContext('2d')!;
    this.speedEl = document.getElementById('hud-speed')!;
    this.stateEl = document.getElementById('hud-state')!;
    this.comboEl = document.getElementById('hud-combo')!;
    this.barEl = document.getElementById('hud-bar')!;
    this.peakEl = document.getElementById('stat-peak')!;
    this.ringsEl = document.getElementById('stat-rings')!;
    this.toastEl = document.getElementById('toast')!;

    this.speedLines = Array.from({ length: 24 }, (_, i) => ({
      ang: (i / 24) * Math.PI * 2 + (i % 3) * 0.08,
      off: Math.random(),
    }));
    this.resize();
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.hudCanvas.width = Math.max(1, Math.round(w * dpr));
    this.hudCanvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2600);
  }

  public draw(player: PlayerState, totalRings: number, isPlaying: boolean, tSec: number): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    const spd = Math.hypot(player.vx, player.vz);
    const boost = Math.max(0, Math.min(1, (spd - 17) / 22));
    if (boost > 0.04) {
      ctx.strokeStyle = 'rgba(255, 248, 228, 0.52)';
      ctx.lineWidth = 1.6;
      for (const sl of this.speedLines) {
        const p = (tSec * 2.8 + sl.off) % 1;
        const r0 = Math.min(w, h) * (0.36 + p * 0.26);
        const r1 = r0 + 30 + boost * 48;
        ctx.globalAlpha = boost * (1 - p) * 0.65;
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + Math.cos(sl.ang) * r0, h * 0.5 + Math.sin(sl.ang) * r0);
        ctx.lineTo(w * 0.5 + Math.cos(sl.ang) * r1, h * 0.5 + Math.sin(sl.ang) * r1);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    if (isPlaying) {
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.fillStyle = player.dashReady ? '#14B8AE' : 'rgba(60, 42, 30, 0.45)';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Верхняя золотая дуга: двойной прыжок (Space)
      ctx.strokeStyle = player.doubleJumpReady ? 'rgba(226, 150, 32, 0.9)' : 'rgba(60, 42, 30, 0.22)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 13, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();

      // Нижняя бирюзовая дуга: воздушный рывок (Shift)
      ctx.strokeStyle = player.dashReady ? 'rgba(20, 184, 174, 0.9)' : 'rgba(60, 42, 30, 0.22)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 13, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();
    }

    this.speedEl.textContent = String(Math.round(spd));
    this.stateEl.textContent = player.stateLabel;
    this.comboEl.textContent = player.combo > 1 ? `×${player.combo}` : '';
    this.barEl.style.width = `${Math.min(100, (spd / 42) * 100)}%`;
    this.peakEl.textContent = `Пик: ${Math.round(player.peakSpeed)} м/с`;
    this.ringsEl.textContent = `Кольца: ${player.ringsCollected} / ${totalRings}`;
  }
}
