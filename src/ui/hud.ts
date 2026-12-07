import { formatDelta, formatRunTime, type SpeedrunManager } from '../game/speedrun';
import type { LevelData, PlayerState } from '../types';

interface SpeedLine {
  ang: number;
  off: number;
}

export class HudOverlay {
  private readonly hudCanvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly fpsEl: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly stateEl: HTMLElement;
  private readonly comboEl: HTMLElement;
  private readonly barEl: HTMLElement;
  private readonly peakEl: HTMLElement;
  private readonly ringsEl: HTMLElement;
  private readonly sepRingsEl: HTMLElement;
  private readonly toastEl: HTMLElement;

  private readonly srHudEl: HTMLElement;
  private readonly srTimerEl: HTMLElement;
  private readonly srCpEl: HTMLElement;
  private readonly srPbEl: HTMLElement;
  private readonly srSplitEl: HTMLElement;

  private readonly speedLines: SpeedLine[];
  private toastTimer: number | null = null;

  private lastSpeed = -1;
  private lastState = '';
  private lastCombo = -1;
  private lastPeak = -1;
  private lastRings = -1;
  private lastTotalRings = -1;
  private lastFps = -1;
  private lastBarPct = -1;
  private lastTimerStr = '';
  private lastCpStr = '';
  private lastPbStr = '';
  private lastSplitVisible = false;
  private lastSplitText = '';
  private lastMode = '';

  constructor() {
    this.hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement;
    this.ctx = this.hudCanvas.getContext('2d')!;
    this.fpsEl = document.getElementById('stat-fps')!;
    this.speedEl = document.getElementById('hud-speed')!;
    this.stateEl = document.getElementById('hud-state')!;
    this.comboEl = document.getElementById('hud-combo')!;
    this.barEl = document.getElementById('hud-bar')!;
    this.peakEl = document.getElementById('stat-peak')!;
    this.ringsEl = document.getElementById('stat-rings')!;
    this.sepRingsEl = document.getElementById('sep-rings')!;
    this.toastEl = document.getElementById('toast')!;

    this.srHudEl = document.getElementById('speedrun-hud')!;
    this.srTimerEl = document.getElementById('sr-timer')!;
    this.srCpEl = document.getElementById('sr-cp')!;
    this.srPbEl = document.getElementById('sr-pb')!;
    this.srSplitEl = document.getElementById('sr-split')!;

    this.speedLines = Array.from({ length: 18 }, (_, i) => ({
      ang: (i / 18) * Math.PI * 2 + (i % 3) * 0.08,
      off: Math.random(),
    }));
    this.resize();
  }

  public resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.hudCanvas.width = Math.max(1, w);
    this.hudCanvas.height = Math.max(1, h);
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2600);
  }

  public draw(
    player: PlayerState,
    level: LevelData,
    speedrun: SpeedrunManager,
    isPlaying: boolean,
    tSec: number,
    fps: number,
  ): void {
    const w = this.hudCanvas.width;
    const h = this.hudCanvas.height;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    const spd = Math.hypot(player.vx, player.vz);
    const boost = Math.max(0, Math.min(1, (spd - 17) / 22));
    if (boost > 0.04) {
      ctx.strokeStyle = 'rgba(255, 248, 228, 0.5)';
      ctx.lineWidth = 1.5;
      for (const sl of this.speedLines) {
        const p = (tSec * 2.8 + sl.off) % 1;
        const r0 = Math.min(w, h) * (0.36 + p * 0.26);
        const r1 = r0 + 28 + boost * 44;
        ctx.globalAlpha = boost * (1 - p) * 0.62;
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

      // Центральная точка (бирюзовая = рывок готов)
      ctx.fillStyle = player.dashReady ? '#14B8AE' : 'rgba(60, 42, 30, 0.45)';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Верхняя золотая дуга = двойной прыжок (обновляется на земле, новой стене, кольце, трамплине)
      ctx.strokeStyle = player.doubleJumpReady ? 'rgba(226, 150, 32, 0.92)' : 'rgba(60, 42, 30, 0.22)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 13, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();

      // Нижняя бирюзовая дуга = воздушный рывок (обновляется на земле, трамплине, зацепе и в кольцах)
      ctx.strokeStyle = player.dashReady ? 'rgba(20, 184, 174, 0.92)' : 'rgba(60, 42, 30, 0.22)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 13, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();

      // Боковая шкала сцепления со стеной (показывает, сколько скорости осталось до срыва!)
      if (player.isWallRunning) {
        const ratio = Math.max(0.05, Math.min(1, player.wallSpeedRatio));
        const halfSpan = ratio * 0.48;
        const centerAng = player.wallSide > 0 ? 0 : Math.PI;
        ctx.strokeStyle = ratio > 0.35 ? 'rgba(245, 184, 65, 0.95)' : 'rgba(220, 76, 46, 0.95)';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.arc(cx, cy, 21, centerAng - halfSpan, centerAng + halfSpan);
        ctx.stroke();
      }

      // Золотое кольцо окна Superglide (Space в последние 32% зацепа)
      if (player.mantle.active && player.mantle.t >= 0.68) {
        const pulse = 20 + Math.sin(tSec * 28) * 2.5;
        ctx.strokeStyle = 'rgba(245, 184, 65, 0.96)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Вспышка чистого B-hop
      if (player.bhopFlashTimer > 0) {
        const u = 1 - player.bhopFlashTimer / 0.45;
        ctx.strokeStyle = `rgba(255, 245, 214, ${(1 - u) * 0.85})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, 15 + u * 16, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Режим спидрана vs песочница
    if (level.mode !== this.lastMode) {
      this.lastMode = level.mode;
      const isSr = level.mode === 'speedrun';
      this.srHudEl.classList.toggle('hidden', !isSr);
      this.ringsEl.style.display = isSr ? 'none' : '';
      this.sepRingsEl.style.display = isSr ? 'none' : '';
    }

    if (level.mode === 'speedrun') {
      const tStr = formatRunTime(speedrun.runTime);
      if (tStr !== this.lastTimerStr) {
        this.lastTimerStr = tStr;
        this.srTimerEl.textContent = tStr;
      }
      const cpStr = `${speedrun.nextCheckpoint} / ${level.checkpoints.length}`;
      if (cpStr !== this.lastCpStr) {
        this.lastCpStr = cpStr;
        this.srCpEl.textContent = cpStr;
      }
      const best = speedrun.getBestRun();
      const pbStr = best ? `Рекорд: ${formatRunTime(best.time)}` : 'Рекорд: —';
      if (pbStr !== this.lastPbStr) {
        this.lastPbStr = pbStr;
        this.srPbEl.textContent = pbStr;
      }
      const showSplit = speedrun.lastSplitTimer > 0 && speedrun.lastSplit !== null;
      if (showSplit && speedrun.lastSplit) {
        const sp = speedrun.lastSplit;
        const txt =
          sp.delta !== null
            ? `${sp.label}: ${formatRunTime(sp.time)} (${formatDelta(sp.delta)})`
            : `${sp.label}: ${formatRunTime(sp.time)}`;
        if (txt !== this.lastSplitText || !this.lastSplitVisible) {
          this.lastSplitText = txt;
          this.srSplitEl.textContent = txt;
          this.srSplitEl.classList.toggle('ahead', sp.delta !== null && sp.delta <= 0);
          this.srSplitEl.classList.toggle('behind', sp.delta !== null && sp.delta > 0);
          this.srSplitEl.classList.add('show');
          this.lastSplitVisible = true;
        }
      } else if (this.lastSplitVisible) {
        this.srSplitEl.classList.remove('show');
        this.lastSplitVisible = false;
      }
    }

    const rSpd = Math.round(spd);
    if (rSpd !== this.lastSpeed) {
      this.lastSpeed = rSpd;
      this.speedEl.textContent = String(rSpd);
    }
    if (player.stateLabel !== this.lastState) {
      this.lastState = player.stateLabel;
      this.stateEl.textContent = player.stateLabel;
    }
    if (player.combo !== this.lastCombo) {
      this.lastCombo = player.combo;
      this.comboEl.textContent = player.combo > 1 ? `×${player.combo}` : '';
    }
    const barPct = Math.round(Math.min(100, (spd / 42) * 100));
    if (barPct !== this.lastBarPct) {
      this.lastBarPct = barPct;
      this.barEl.style.width = `${barPct}%`;
    }
    const rPeak = Math.round(player.peakSpeed);
    if (rPeak !== this.lastPeak) {
      this.lastPeak = rPeak;
      this.peakEl.textContent = `Пик: ${rPeak} м/с`;
    }
    if (player.ringsCollected !== this.lastRings || level.rings.length !== this.lastTotalRings) {
      this.lastRings = player.ringsCollected;
      this.lastTotalRings = level.rings.length;
      this.ringsEl.textContent = `Кольца: ${player.ringsCollected} / ${level.rings.length}`;
    }
    if (fps !== this.lastFps && fps > 0) {
      this.lastFps = fps;
      this.fpsEl.textContent = `${fps} FPS`;
    }
  }
}
