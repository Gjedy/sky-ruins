import type {
  BestRunRecord,
  GhostFrame,
  LevelData,
  MedalThresholds,
  MedalTier,
  MovementInput,
  PlayerState,
} from '../types';

export type RunPhase = 'ready' | 'running' | 'finished';

export interface SplitFeedback {
  index: number;
  label: string;
  time: number;
  delta: number | null; // отрицательный = быстрее рекорда
}

export interface FinishSummary {
  time: number;
  medal: MedalTier;
  isNewRecord: boolean;
  delta: number | null;
  bestTime: number;
  nextMedal: { tier: MedalTier; target: number } | null;
  splits: number[];
}

export interface SpeedrunUpdateResult {
  checkpointHit: SplitFeedback | null;
  finished: FinishSummary | null;
}

export interface GhostSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const GHOST_STEP = 1 / 30; // 30 Гц — плавный призрак при ~15 КБ на забег
const MAX_GHOST_FRAMES = 3600; // до 2 минут

export function evaluateMedal(time: number, medals: MedalThresholds | null): MedalTier {
  if (!medals) return 'none';
  if (time <= medals.ace) return 'ace';
  if (time <= medals.gold) return 'gold';
  if (time <= medals.silver) return 'silver';
  if (time <= medals.bronze) return 'bronze';
  return 'none';
}

export function getNextMedalTarget(
  time: number,
  medals: MedalThresholds | null,
): { tier: MedalTier; target: number } | null {
  if (!medals) return null;
  if (time > medals.bronze) return { tier: 'bronze', target: medals.bronze };
  if (time > medals.silver) return { tier: 'silver', target: medals.silver };
  if (time > medals.gold) return { tier: 'gold', target: medals.gold };
  if (time > medals.ace) return { tier: 'ace', target: medals.ace };
  return null;
}

export function medalLabelRu(tier: MedalTier): string {
  switch (tier) {
    case 'ace':
      return 'Ас';
    case 'gold':
      return 'Золото';
    case 'silver':
      return 'Серебро';
    case 'bronze':
      return 'Бронза';
    default:
      return 'Без медали';
  }
}

export function formatRunTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  if (mins > 0) {
    return `${mins}:${rem.toFixed(2).padStart(5, '0')}`;
  }
  return rem.toFixed(2).padStart(5, '0');
}

export function formatDelta(delta: number): string {
  const sign = delta <= 0 ? '−' : '+';
  return `${sign}${Math.abs(delta).toFixed(2)} с`;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function sampleGhostFrames(frames: GhostFrame[], time: number): GhostSample | null {
  if (frames.length === 0) return null;
  if (time <= frames[0].t) {
    const f = frames[0];
    return { x: f.x, y: f.y, z: f.z, yaw: f.yaw };
  }
  const last = frames[frames.length - 1];
  if (time >= last.t) {
    return { x: last.x, y: last.y, z: last.z, yaw: last.yaw };
  }

  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= time) lo = mid;
    else hi = mid;
  }
  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(1e-5, b.t - a.t);
  const u = Math.max(0, Math.min(1, (time - a.t) / span));
  return {
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    z: a.z + (b.z - a.z) * u,
    yaw: lerpAngle(a.yaw, b.yaw, u),
  };
}

export class SpeedrunManager {
  public phase: RunPhase = 'ready';
  public runTime = 0;
  public nextCheckpoint = 0;
  public currentSplits: number[] = [];
  public lastSplit: SplitFeedback | null = null;
  public lastSplitTimer = 0;
  public ghostEnabled = true;

  private level: LevelData;
  private bestRun: BestRunRecord | null = null;
  private recording: GhostFrame[] = [];
  private recordAccum = 0;

  constructor(level: LevelData) {
    this.level = level;
    this.bestRun = this.loadBestRun(level.id);
    this.resetRun();
  }

  public setLevel(level: LevelData): void {
    this.level = level;
    this.bestRun = this.loadBestRun(level.id);
    this.resetRun();
  }

  public getBestRun(): BestRunRecord | null {
    return this.bestRun;
  }

  public resetRun(): void {
    this.phase = 'ready';
    this.runTime = 0;
    this.nextCheckpoint = 0;
    this.currentSplits = [];
    this.lastSplit = null;
    this.lastSplitTimer = 0;
    this.recording = [];
    this.recordAccum = 0;
    // Сбрасываем кулдауны всех колец для честного рестарта трассы
    for (const rg of this.level.rings) {
      rg.cooldown = 0;
      rg.collectedOnce = false;
    }
  }

  public step(
    player: PlayerState,
    input: MovementInput,
    dt: number,
    dashTriggered = false,
  ): SpeedrunUpdateResult {
    const out: SpeedrunUpdateResult = { checkpointHit: null, finished: null };
    if (this.level.mode !== 'speedrun') return out;

    if (this.lastSplitTimer > 0) {
      this.lastSplitTimer = Math.max(0, this.lastSplitTimer - dt);
    }

    if (this.phase === 'finished') return out;

    if (this.phase === 'ready') {
      const moved =
        input.forward !== 0 ||
        input.strafe !== 0 ||
        input.jumpHeld ||
        dashTriggered ||
        Math.hypot(player.vx, player.vz) > 0.4 ||
        Math.hypot(player.x - this.level.spawn.x, player.z - this.level.spawn.z) > 0.35;
      if (!moved) return out;

      this.phase = 'running';
      this.runTime = 0;
      this.recording = [
        {
          t: 0,
          x: Math.round(player.x * 100) / 100,
          y: Math.round(player.y * 100) / 100,
          z: Math.round(player.z * 100) / 100,
          yaw: Math.round(player.yaw * 1000) / 1000,
        },
      ];
      this.recordAccum = 0;
    }

    this.runTime += dt;
    this.recordAccum += dt;
    if (this.recordAccum >= GHOST_STEP && this.recording.length < MAX_GHOST_FRAMES) {
      this.recordAccum -= GHOST_STEP;
      this.recording.push({
        t: Math.round(this.runTime * 1000) / 1000,
        x: Math.round(player.x * 100) / 100,
        y: Math.round(player.y * 100) / 100,
        z: Math.round(player.z * 100) / 100,
        yaw: Math.round(player.yaw * 1000) / 1000,
      });
    }

    // Проверка чекпоинтов строго по порядку (пройти срезкой мимо всех нельзя — честный зачёт!)
    if (this.nextCheckpoint < this.level.checkpoints.length) {
      const cp = this.level.checkpoints[this.nextCheckpoint];
      const dist = Math.hypot(player.x - cp.x, player.y + 0.9 - cp.y, player.z - cp.z);
      if (dist <= cp.radius) {
        const idx = this.nextCheckpoint;
        this.nextCheckpoint++;
        this.currentSplits.push(this.runTime);
        // Чекпоинт также освежает заряды как воздушная цель
        player.dashReady = true;
        player.doubleJumpReady = true;
        player.lastWallId = -1;

        const prevBestSplit = this.bestRun?.splits[idx];
        const delta = typeof prevBestSplit === 'number' ? this.runTime - prevBestSplit : null;
        const feedback: SplitFeedback = {
          index: idx,
          label: cp.label,
          time: this.runTime,
          delta,
        };
        this.lastSplit = feedback;
        this.lastSplitTimer = 2.6;
        out.checkpointHit = feedback;
      }
    }

    // Проверка финишных ворот (после прохождения всех чекпоинтов)
    const gate = this.level.finishGate;
    if (gate && this.nextCheckpoint >= this.level.checkpoints.length) {
      const inX = Math.abs(player.x - gate.x) <= gate.width * 0.55;
      const inY = player.y >= gate.y - 1.2 && player.y <= gate.y + gate.height + 1.5;
      const inZ = Math.abs(player.z - gate.z) <= 2.4;
      if (inX && inY && inZ) {
        this.phase = 'finished';
        this.recording.push({
          t: Math.round(this.runTime * 1000) / 1000,
          x: Math.round(player.x * 100) / 100,
          y: Math.round(player.y * 100) / 100,
          z: Math.round(player.z * 100) / 100,
          yaw: Math.round(player.yaw * 1000) / 1000,
        });

        const prevBest = this.bestRun?.time ?? null;
        const delta = prevBest !== null ? this.runTime - prevBest : null;
        const isNewRecord = prevBest === null || this.runTime < prevBest;
        if (isNewRecord) {
          this.bestRun = {
            time: this.runTime,
            splits: [...this.currentSplits],
            ghost: [...this.recording],
          };
          this.saveBestRun(this.level.id, this.bestRun);
        }

        out.finished = {
          time: this.runTime,
          medal: evaluateMedal(this.runTime, this.level.medals),
          isNewRecord,
          delta,
          bestTime: this.bestRun ? this.bestRun.time : this.runTime,
          nextMedal: getNextMedalTarget(this.runTime, this.level.medals),
          splits: [...this.currentSplits],
        };
      }
    }

    return out;
  }

  public getGhostSample(): GhostSample | null {
    if (!this.ghostEnabled || this.level.mode !== 'speedrun') return null;
    if (this.phase !== 'running' || !this.bestRun || this.bestRun.ghost.length === 0) return null;
    return sampleGhostFrames(this.bestRun.ghost, this.runTime);
  }

  private storageKey(levelId: string): string {
    return `sky_ruins_pb_${levelId}`;
  }

  private loadBestRun(levelId: string): BestRunRecord | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(this.storageKey(levelId));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as BestRunRecord;
      if (
        typeof parsed?.time === 'number' &&
        Array.isArray(parsed?.splits) &&
        Array.isArray(parsed?.ghost)
      ) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  private saveBestRun(levelId: string, record: BestRunRecord): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(this.storageKey(levelId), JSON.stringify(record));
    } catch {
      // Игнорируем переполнение квоты или приватный режим браузера
    }
  }
}
