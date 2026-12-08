import type { BoxDef, LevelData, MovementInput, PhysicsEvent, PlayerState, RampDef } from '../types';

export const PLAYER_RADIUS = 0.42;
export const STAND_HEIGHT = 1.85;
export const SLIDE_HEIGHT = 1.02;

export const WALL_MIN_ATTACH_SPEED = 8.0;
export const WALL_MIN_HOLD_SPEED = 7.2;

export function createPlayerState(level: LevelData): PlayerState {
  return {
    x: level.spawn.x,
    y: level.spawn.y,
    z: level.spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: level.spawn.yaw,
    pitch: level.spawn.pitch,
    roll: 0,
    fov: 78,
    eyeHeight: 1.65,
    onGround: false,
    onRamp: false,
    groundNormal: { x: 0, y: 1, z: 0 },
    coyoteTimer: 0,
    jumpBuffer: 0,
    bhopWindow: 0,
    bhopFlashTimer: 0,
    isSliding: false,
    slideBoostCd: 0,
    isWallRunning: false,
    wallNormal: { x: 0, z: 0 },
    wallSide: 0,
    wallTimer: 0,
    wallSpeedRatio: 0,
    currentWallId: -1,
    lastWallId: -1,
    lastWallNx: 0,
    lastWallNz: 0,
    sameWallCd: 0,
    dashReady: true,
    dashTimer: 0,
    doubleJumpReady: true,
    airJumpLock: 0,
    doubleJumpLabelTimer: 0,
    mantleCd: 0,
    mantlePitch: 0,
    mantleYOffset: 0,
    mantle: {
      active: false,
      t: 0,
      duration: 0.36,
      startX: 0,
      startY: 0,
      startZ: 0,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      nx: 0,
      nz: 0,
      entrySpeed: 0,
    },
    padCd: 0,
    landDip: 0,
    combo: 0,
    comboTimer: 0,
    peakSpeed: 0,
    stateLabel: 'Покой',
    ringsCollected: 0,
  };
}

export function resetPlayer(player: PlayerState, level: LevelData): void {
  player.x = level.spawn.x;
  player.y = level.spawn.y;
  player.z = level.spawn.z;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.yaw = level.spawn.yaw;
  player.pitch = level.spawn.pitch;
  player.roll = 0;
  player.fov = 78;
  player.onGround = false;
  player.onRamp = false;
  player.isSliding = false;
  player.isWallRunning = false;
  player.wallTimer = 0;
  player.wallSpeedRatio = 0;
  player.currentWallId = -1;
  player.lastWallId = -1;
  player.dashReady = true;
  player.dashTimer = 0;
  player.doubleJumpReady = true;
  player.airJumpLock = 0;
  player.doubleJumpLabelTimer = 0;
  player.mantle.active = false;
  player.mantleCd = 0;
  player.mantlePitch = 0;
  player.mantleYOffset = 0;
  player.combo = 0;
  player.comboTimer = 0;
  player.coyoteTimer = 0;
  player.jumpBuffer = 0;
  player.bhopWindow = 0;
  player.bhopFlashTimer = 0;
  player.sameWallCd = 0;
  player.padCd = 0;
  player.stateLabel = 'Покой';
}

function addCombo(player: PlayerState, pts = 1): void {
  player.combo += pts;
  player.comboTimer = 4.0;
}

/**
 * Рывок в сторону направления движения (WASD → текущая скорость → вперёд по yaw),
 * полностью независимо от вертикального угла взгляда (pitch).
 */
export function triggerDash(
  player: PlayerState,
  input?: Pick<MovementInput, 'forward' | 'strafe'>,
): PhysicsEvent | null {
  if (!player.dashReady || player.dashTimer > 0 || player.mantle.active) return null;
  player.dashReady = false;
  player.dashTimer = 0.16;
  if (player.isWallRunning) {
    player.lastWallNx = player.wallNormal.x;
    player.lastWallNz = player.wallNormal.z;
    player.isWallRunning = false;
    player.currentWallId = -1;
    player.sameWallCd = 0.35;
  }

  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  const curSpeed = Math.hypot(player.vx, player.vz);

  let dx = 0;
  let dz = 0;
  const fwd = input?.forward ?? 0;
  const str = input?.strafe ?? 0;

  if (fwd !== 0 || str !== 0) {
    // Приоритет 1: явное направление клавиш WASD относительно поворота камеры (yaw)
    dx = -sy * fwd + cy * str;
    dz = -cy * fwd - sy * str;
  } else if (curSpeed > 1.0) {
    // Приоритет 2: текущее горизонтальное направление движения игрока
    dx = player.vx / curSpeed;
    dz = player.vz / curSpeed;
  } else {
    // Приоритет 3: стоя на месте без WASD — горизонтально вперёд
    dx = -sy;
    dz = -cy;
  }

  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;

  const dashSpeed = Math.max(24.5, curSpeed + 7.5);
  player.vx = dx * dashSpeed;
  player.vz = dz * dashSpeed;
  player.vy = Math.max(player.vy * 0.2, 2.0);
  player.onGround = false;
  player.isSliding = false;
  player.fov = Math.min(108, player.fov + 11);
  addCombo(player, 1);

  return { type: 'dash', x: player.x, y: player.y + 1.1, z: player.z };
}

function sampleRamp(r: RampDef, x: number, z: number) {
  if (
    x < r.x0 - PLAYER_RADIUS ||
    x > r.x1 + PLAYER_RADIUS ||
    z < r.z0 - PLAYER_RADIUS ||
    z > r.z1 + PLAYER_RADIUS
  ) {
    return null;
  }
  if (r.axis === 'z') {
    const len = r.z1 - r.z0;
    const t = Math.max(0, Math.min(1, (z - r.z0) / len));
    const dy = (r.yEnd - r.yStart) / len;
    const nLen = Math.hypot(1, dy);
    return { y: r.yStart + (r.yEnd - r.yStart) * t, nx: 0, ny: 1 / nLen, nz: -dy / nLen };
  }
  const len = r.x1 - r.x0;
  const t = Math.max(0, Math.min(1, (x - r.x0) / len));
  const dy = (r.yEnd - r.yStart) / len;
  const nLen = Math.hypot(1, dy);
  return { y: r.yStart + (r.yEnd - r.yStart) * t, nx: -dy / nLen, ny: 1 / nLen, nz: 0 };
}

function canStandUp(player: PlayerState, boxes: BoxDef[]): boolean {
  const topY = player.y + STAND_HEIGHT;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.mat === 'distant') continue;
    if (
      player.x + PLAYER_RADIUS > b.x0 &&
      player.x - PLAYER_RADIUS < b.x1 &&
      player.z + PLAYER_RADIUS > b.z0 &&
      player.z - PLAYER_RADIUS < b.z1
    ) {
      if (b.y0 < topY && b.y1 > player.y + 0.5) return false;
    }
  }
  return true;
}

function isLedgeTopClear(
  tx: number,
  ty: number,
  tz: number,
  boxes: BoxDef[],
  ignoreBox: BoxDef,
): boolean {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b === ignoreBox || b.mat === 'distant') continue;
    if (
      tx + PLAYER_RADIUS > b.x0 &&
      tx - PLAYER_RADIUS < b.x1 &&
      tz + PLAYER_RADIUS > b.z0 &&
      tz - PLAYER_RADIUS < b.z1 &&
      ty + STAND_HEIGHT > b.y0 + 0.05 &&
      ty + 0.1 < b.y1
    ) {
      return false;
    }
  }
  return true;
}

function tryStartMantle(
  player: PlayerState,
  boxes: BoxDef[],
  b: BoxDef,
  nx: number,
  nz: number,
  events: PhysicsEvent[],
): boolean {
  if (player.onGround || player.mantle.active || player.mantleCd > 0) return false;
  const ledgeH = b.y1 - player.y;
  if (ledgeH < 0.42 || ledgeH > 2.15 || player.vy < -17) return false;

  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  const lookDot = -sy * -nx + -cy * -nz;
  if (lookDot < 0.22) return false;

  const hangDist = PLAYER_RADIUS + 0.26;
  const hangX =
    nx !== 0
      ? nx < 0
        ? b.x0 - hangDist
        : b.x1 + hangDist
      : Math.max(b.x0 + 0.35, Math.min(b.x1 - 0.35, player.x));
  const hangZ =
    nz !== 0
      ? nz < 0
        ? b.z0 - hangDist
        : b.z1 + hangDist
      : Math.max(b.z0 + 0.35, Math.min(b.z1 - 0.35, player.z));

  const targetX =
    nx !== 0
      ? Math.max(b.x0 + 0.35, Math.min(b.x1 - 0.35, nx < 0 ? b.x0 + 0.56 : b.x1 - 0.56))
      : hangX;
  const targetZ =
    nz !== 0
      ? Math.max(b.z0 + 0.35, Math.min(b.z1 - 0.35, nz < 0 ? b.z0 + 0.56 : b.z1 - 0.56))
      : hangZ;
  const targetY = b.y1 + 0.01;

  if (!isLedgeTopClear(targetX, targetY, targetZ, boxes, b)) return false;

  const m = player.mantle;
  m.active = true;
  m.t = 0;
  m.duration = 0.28 + Math.min(0.18, ledgeH * 0.085);
  m.startX = hangX;
  m.startY = Math.min(player.y, b.y1 - 0.45);
  m.startZ = hangZ;
  m.targetX = targetX;
  m.targetY = targetY;
  m.targetZ = targetZ;
  m.nx = nx;
  m.nz = nz;
  m.entrySpeed = Math.hypot(player.vx, player.vz);

  player.x = hangX;
  player.z = hangZ;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.isWallRunning = false;
  player.currentWallId = -1;
  player.isSliding = false;
  player.dashTimer = 0;
  player.jumpBuffer = 0;
  events.push({ type: 'grab', x: targetX, y: b.y1, z: targetZ });
  return true;
}

interface WallCandidate {
  wallId: number;
  nx: number;
  nz: number;
  side: number;
  alongSpeed: number;
  tx: number;
  tz: number;
  score: number;
}

function findWallRunCandidate(player: PlayerState, boxes: BoxDef[]): WallCandidate | null {
  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  const rightX = cy;
  const rightZ = -sy;
  const probe = PLAYER_RADIUS + 0.52;
  let best: WallCandidate | null = null;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.mat === 'distant') continue;
    const height = b.y1 - b.y0;
    if (!b.wallRun && height < 2.8) continue;
    if (player.y + 1.45 < b.y0 || player.y + 0.35 > b.y1) continue;

    const sides = [
      {
        sideIdx: 0,
        nx: -1,
        nz: 0,
        dist: Math.abs(player.x - b.x0),
        inSpan: player.z > b.z0 - 0.15 && player.z < b.z1 + 0.15 && player.x < b.x0 + 0.25,
      },
      {
        sideIdx: 1,
        nx: 1,
        nz: 0,
        dist: Math.abs(player.x - b.x1),
        inSpan: player.z > b.z0 - 0.15 && player.z < b.z1 + 0.15 && player.x > b.x1 - 0.25,
      },
      {
        sideIdx: 2,
        nx: 0,
        nz: -1,
        dist: Math.abs(player.z - b.z0),
        inSpan: player.x > b.x0 - 0.15 && player.x < b.x1 + 0.15 && player.z < b.z0 + 0.25,
      },
      {
        sideIdx: 3,
        nx: 0,
        nz: 1,
        dist: Math.abs(player.z - b.z1),
        inSpan: player.x > b.x0 - 0.15 && player.x < b.x1 + 0.15 && player.z > b.z1 - 0.25,
      },
    ];

    for (const s of sides) {
      if (!s.inSpan || s.dist > probe) continue;
      const wallId = i * 4 + s.sideIdx;
      if (
        player.sameWallCd > 0 &&
        (wallId === player.lastWallId ||
          (Math.abs(s.nx - player.lastWallNx) < 0.1 && Math.abs(s.nz - player.lastWallNz) < 0.1))
      ) {
        continue;
      }
      const sideDot = -(s.nx * rightX + s.nz * rightZ);
      if (Math.abs(sideDot) < 0.35) continue;

      let tx = -s.nz;
      let tz = s.nx;
      if (tx * -sy + tz * -cy < 0) {
        tx = -tx;
        tz = -tz;
      }
      const alongSpeed = player.vx * tx + player.vz * tz;
      const score = (b.wallRun ? 2 : 0) - s.dist;
      if (!best || score > best.score) {
        best = {
          wallId,
          nx: s.nx,
          nz: s.nz,
          side: sideDot > 0 ? 1 : -1,
          alongSpeed,
          tx,
          tz,
          score,
        };
      }
    }
  }
  return best;
}

export function stepPhysics(
  player: PlayerState,
  level: LevelData,
  input: MovementInput,
  dt: number,
): PhysicsEvent[] {
  const events: PhysicsEvent[] = [];

  if (player.coyoteTimer > 0) player.coyoteTimer -= dt;
  if (player.jumpBuffer > 0) player.jumpBuffer -= dt;
  if (player.bhopWindow > 0) player.bhopWindow -= dt;
  if (player.bhopFlashTimer > 0) player.bhopFlashTimer -= dt;
  if (player.slideBoostCd > 0) player.slideBoostCd -= dt;
  if (player.sameWallCd > 0) player.sameWallCd -= dt;
  if (player.dashTimer > 0) player.dashTimer -= dt;
  if (player.airJumpLock > 0) player.airJumpLock -= dt;
  if (player.doubleJumpLabelTimer > 0) player.doubleJumpLabelTimer -= dt;
  if (player.mantleCd > 0) player.mantleCd -= dt;
  if (player.padCd > 0) player.padCd -= dt;
  if (player.comboTimer > 0) {
    player.comboTimer -= dt;
    if (player.comboTimer <= 0) player.combo = 0;
  }

  const turnSpd = 2.25;
  if (input.turnLeft) player.yaw += turnSpd * dt;
  if (input.turnRight) player.yaw -= turnSpd * dt;
  if (input.lookUp) player.pitch = Math.min(1.42, player.pitch + 1.65 * dt);
  if (input.lookDown) player.pitch = Math.max(-1.42, player.pitch - 1.65 * dt);

  // --- 3-ФАЗНАЯ АНИМАЦИЯ ЗАЦЕПА И ПОДТЯГИВАНИЯ (Mantle) ---
  if (player.mantle.active) {
    const m = player.mantle;
    m.t += dt / m.duration;
    const t = Math.min(1, m.t);
    const syM = Math.sin(player.yaw);
    const cyM = Math.cos(player.yaw);

    if (player.jumpBuffer > 0) {
      player.jumpBuffer = 0;
      m.active = false;
      player.mantleCd = 0.28;
      player.mantlePitch = 0;
      player.mantleYOffset = 0;
      // Физический толчок от твёрдого уступа обновляет оба заряда и сбрасывает историю стены
      player.dashReady = true;
      player.doubleJumpReady = true;
      player.lastWallId = -1;
      if (t >= 0.68) {
        player.x = m.targetX;
        player.y = m.targetY + 0.05;
        player.z = m.targetZ;
        const sgSpd = Math.max(21.5, m.entrySpeed + 7.5);
        player.vx = -syM * sgSpd;
        player.vz = -cyM * sgSpd;
        player.vy = 7.8;
        player.fov = Math.min(108, player.fov + 9);
        player.stateLabel = 'Рывок с уступа';
        addCombo(player, 2);
        events.push({ type: 'superglide', x: player.x, y: player.y, z: player.z });
      } else {
        player.vx = m.nx * 9.5 - syM * 3.5;
        player.vz = m.nz * 9.5 - cyM * 3.5;
        player.vy = 9.8;
        addCombo(player, 1);
        events.push({
          type: 'jump',
          combo: player.combo,
          accent: true,
          x: player.x,
          y: player.y,
          z: player.z,
        });
      }
      return events;
    }

    if (t < 0.24) {
      const u = t / 0.24;
      const dip = Math.sin(u * Math.PI) * 0.14;
      player.x = m.startX;
      player.z = m.startZ;
      player.y = m.startY;
      player.mantleYOffset = -dip;
      player.mantlePitch = -0.095 * Math.sin(u * Math.PI * 0.85);
      player.roll += (0.085 - player.roll) * Math.min(1, 18 * dt);
      player.stateLabel = 'Зацеп';
    } else if (t < 0.8) {
      const u = (t - 0.24) / 0.56;
      const ease = u * u * (3 - 2 * u);
      player.x = m.startX;
      player.z = m.startZ;
      player.y = m.startY + (m.targetY - m.startY) * ease;
      player.mantleYOffset = Math.sin(u * Math.PI) * 0.08;
      player.mantlePitch = -0.08 * Math.sin(u * Math.PI);
      const targetClimbRoll = 0.085 - u * 0.145;
      player.roll += (targetClimbRoll - player.roll) * Math.min(1, 16 * dt);
      player.stateLabel = 'Подтягивание';
    } else if (t < 1.0) {
      const u = (t - 0.8) / 0.2;
      const ease = u * u * (3 - 2 * u);
      player.x = m.startX + (m.targetX - m.startX) * ease;
      player.z = m.startZ + (m.targetZ - m.startZ) * ease;
      player.y = m.targetY;
      player.mantleYOffset = (1 - u) * 0.04;
      player.mantlePitch *= Math.max(0, 1 - 14 * dt);
      player.roll *= Math.max(0, 1 - 14 * dt);
      player.stateLabel = 'Выход на уступ';
    } else {
      m.active = false;
      player.x = m.targetX;
      player.y = m.targetY;
      player.z = m.targetZ;
      player.onGround = true;
      player.coyoteTimer = 0.14;
      player.dashReady = true;
      player.doubleJumpReady = true;
      player.lastWallId = -1;
      player.mantleCd = 0.22;
      player.mantleYOffset = 0;
      player.mantlePitch = 0;
      const carry = input.forward > 0 ? Math.max(9.2, m.entrySpeed * 0.72) : Math.min(5.0, m.entrySpeed * 0.35);
      player.vx = -m.nx * carry;
      player.vz = -m.nz * carry;
      player.vy = 0;
      addCombo(player, 1);
      events.push({ type: 'climbFinish', x: player.x, y: player.y, z: player.z });
    }
    return events;
  }

  player.mantlePitch *= Math.max(0, 1 - 14 * dt);
  player.mantleYOffset *= Math.max(0, 1 - 14 * dt);

  const fwd = input.forward;
  const str = input.strafe;
  const sy = Math.sin(player.yaw);
  const cy = Math.cos(player.yaw);
  let wx = -sy * fwd + cy * str;
  let wz = -cy * fwd - sy * str;
  const wLen = Math.hypot(wx, wz);
  if (wLen > 0) {
    wx /= wLen;
    wz /= wLen;
  }

  const crouchHeld = input.crouch;
  const horizSpeed = Math.hypot(player.vx, player.vz);

  // Подкат (Ctrl / C)
  const wantSlide =
    crouchHeld && (player.onGround || player.coyoteTimer > 0) && (horizSpeed > 6.5 || player.isSliding);
  if (wantSlide && !player.isSliding) {
    player.isSliding = true;
    if (player.slideBoostCd <= 0 && horizSpeed > 7.0) {
      const dirX = horizSpeed > 0.5 ? player.vx / horizSpeed : -sy;
      const dirZ = horizSpeed > 0.5 ? player.vz / horizSpeed : -cy;
      player.vx += dirX * 5.2;
      player.vz += dirZ * 5.2;
      player.slideBoostCd = 0.7;
      addCombo(player, 1);
    }
  } else if (!wantSlide && player.isSliding) {
    if (!crouchHeld && canStandUp(player, level.boxes)) {
      player.isSliding = false;
    } else if (!player.onGround) {
      player.isSliding = false;
    }
  }

  // Бег по стене (Wall-Run) — строго зависит от скорости вдоль стены!
  if (!player.onGround && player.dashTimer <= 0 && player.vy > -16) {
    const cand = findWallRunCandidate(player, level.boxes);
    const minNeeded = player.isWallRunning ? WALL_MIN_HOLD_SPEED : WALL_MIN_ATTACH_SPEED;

    if (cand && cand.alongSpeed >= minNeeded) {
      if (!player.isWallRunning) {
        const isNewWall = cand.wallId !== player.lastWallId;
        player.isWallRunning = true;
        player.currentWallId = cand.wallId;
        // Длительность бега зависит от скорости входа (1.0..1.75 с)
        player.wallTimer = Math.min(1.75, 0.85 + (cand.alongSpeed - WALL_MIN_ATTACH_SPEED) * 0.045);

        // Экономика ресурсов: НОВАЯ стена восстанавливает только двойной прыжок, НЕ рывок!
        // Повторное касание той же стены до земли/кольца/другой стены не сбрасывает ничего.
        if (isNewWall) {
          player.doubleJumpReady = true;
          player.lastWallId = cand.wallId;
          addCombo(player, 1);
        }

        // Лёгкая стабилизация падения пропорционально скорости входа
        const lift = Math.min(2.6, Math.max(0.4, (cand.alongSpeed - WALL_MIN_ATTACH_SPEED) * 0.22));
        player.vy = Math.max(player.vy * 0.35, lift);
      }
      player.wallNormal.x = cand.nx;
      player.wallNormal.z = cand.nz;
      player.wallSide = cand.side;
    } else {
      if (player.isWallRunning) {
        player.lastWallNx = player.wallNormal.x;
        player.lastWallNz = player.wallNormal.z;
        player.sameWallCd = 0.55;
      }
      player.isWallRunning = false;
      player.currentWallId = -1;
      player.wallSpeedRatio = 0;
    }
  } else {
    player.isWallRunning = false;
    player.currentWallId = -1;
    player.wallSpeedRatio = 0;
  }

  // Прыжок / Отскок от стены / Двойной прыжок
  if (player.jumpBuffer > 0) {
    if (player.isWallRunning) {
      const nx = player.wallNormal.x;
      const nz = player.wallNormal.z;
      player.lastWallNx = nx;
      player.lastWallNz = nz;
      player.sameWallCd = 0.48;
      player.isWallRunning = false;
      player.currentWallId = -1;
      player.wallSpeedRatio = 0;
      player.jumpBuffer = 0;
      player.airJumpLock = 0.1;

      player.vx += nx * 10.4 - sy * 4.2;
      player.vz += nz * 10.4 - cy * 4.2;
      player.vy = 10.4;
      addCombo(player, 1);
      events.push({
        type: 'jump',
        combo: player.combo,
        accent: true,
        x: player.x,
        y: player.y + 0.5,
        z: player.z,
      });
    } else if (player.onGround || player.coyoteTimer > 0) {
      const wasSlide = player.isSliding;
      const isCleanBhop = !wasSlide && player.bhopWindow > 0 && horizSpeed > 12.5;
      player.onGround = false;
      player.coyoteTimer = 0;
      player.jumpBuffer = 0;
      player.airJumpLock = 0.1;
      player.isSliding = false;
      player.vy = wasSlide ? 10.2 : 9.4;
      if (wasSlide) {
        const spd = Math.hypot(player.vx, player.vz);
        if (spd > 1) {
          player.vx += (player.vx / spd) * 2.2;
          player.vz += (player.vz / spd) * 2.2;
        }
        addCombo(player, 1);
      } else if (isCleanBhop) {
        player.bhopFlashTimer = 0.45;
        addCombo(player, 1);
        events.push({ type: 'bhop', speed: horizSpeed, x: player.x, y: player.y, z: player.z });
      }
      events.push({
        type: 'jump',
        combo: player.combo,
        accent: isCleanBhop,
        x: player.x,
        y: player.y,
        z: player.z,
      });
    } else if (player.doubleJumpReady && player.airJumpLock <= 0) {
      player.doubleJumpReady = false;
      player.jumpBuffer = 0;
      player.vy = 10.2;
      player.doubleJumpLabelTimer = 0.35;
      if (wLen > 0) {
        const keepSpd = Math.max(horizSpeed, 13.5);
        const curDirX = horizSpeed > 0.5 ? player.vx / horizSpeed : wx;
        const curDirZ = horizSpeed > 0.5 ? player.vz / horizSpeed : wz;
        const bx = curDirX * 0.25 + wx * 0.75;
        const bz = curDirZ * 0.25 + wz * 0.75;
        const bLen = Math.hypot(bx, bz) || 1;
        player.vx = (bx / bLen) * keepSpd;
        player.vz = (bz / bLen) * keepSpd;
      }
      player.fov = Math.min(108, player.fov + 4.5);
      addCombo(player, 1);
      events.push({
        type: 'jump',
        combo: player.combo + 2,
        accent: true,
        x: player.x,
        y: player.y,
        z: player.z,
      });
    }
  }

  // Ускорение и гравитация
  if (player.dashTimer > 0) {
    player.vy -= 4.2 * dt;
  } else if (player.isWallRunning) {
    player.wallTimer -= dt;
    const nx = player.wallNormal.x;
    const nz = player.wallNormal.z;
    const vn = player.vx * nx + player.vz * nz;
    if (vn < 0) {
      player.vx -= vn * nx;
      player.vz -= vn * nz;
    }
    let tx = -nz;
    let tz = nx;
    if (tx * -sy + tz * -cy < 0) {
      tx = -tx;
      tz = -tz;
    }

    // Скорость вдоль стены постепенно падает — без разгона персонаж теряет сцепление и падает!
    let along = player.vx * tx + player.vz * tz;
    const wallDrag = fwd > 0 ? 3.2 : 7.4;
    along = Math.max(0, along - wallDrag * dt);

    const speedRatio = Math.max(0, Math.min(1, (along - WALL_MIN_HOLD_SPEED) / 14.0));
    player.wallSpeedRatio = speedRatio;

    if (along < WALL_MIN_HOLD_SPEED || player.wallTimer <= 0) {
      // Потеря сцепления — срыв со стены с нормальной гравитацией
      player.isWallRunning = false;
      player.currentWallId = -1;
      player.wallSpeedRatio = 0;
      player.lastWallNx = nx;
      player.lastWallNz = nz;
      player.sameWallCd = 0.55;
      player.vx = tx * along + nx * 1.2;
      player.vz = tz * along + nz * 1.2;
      player.vy -= 24.5 * dt;
    } else {
      player.vx = tx * along - nx * 1.4;
      player.vz = tz * along - nz * 1.4;
      // Чем выше скорость вдоль стены, тем слабее тянет вниз; при падении скорости гравитация нарастает
      const wallGrav = 15.5 - speedRatio * 12.2;
      player.vy -= wallGrav * dt;
    }
  } else if (player.onGround) {
    if (player.isSliding) {
      const fric = player.onRamp ? 0.18 : 1.75;
      const drop = Math.max(0, 1 - fric * dt);
      player.vx *= drop;
      player.vz *= drop;
      if (wLen > 0) {
        player.vx += wx * 9.0 * dt;
        player.vz += wz * 9.0 * dt;
      }
      if (player.onRamp && player.groundNormal.y < 0.995) {
        player.vx += player.groundNormal.x * 64.0 * dt;
        player.vz += player.groundNormal.z * 64.0 * dt;
      }
      if (Math.hypot(player.vx, player.vz) < 4.5 && canStandUp(player, level.boxes) && !crouchHeld) {
        player.isSliding = false;
      }
    } else {
      if (player.bhopWindow <= 0) {
        const drop = Math.max(0, 1 - 8.6 * dt);
        player.vx *= drop;
        player.vz *= drop;
      }
      const maxRun = 12.2;
      const addSpd = maxRun - (player.vx * wx + player.vz * wz);
      if (wLen > 0 && addSpd > 0) {
        const accel = Math.min(addSpd, 125 * dt);
        player.vx += wx * accel;
        player.vz += wz * accel;
      }
    }
    player.vy = Math.min(player.vy, 0);
  } else {
    // Управляемый полёт: отзывчивый контроль на малых скоростях, руление с сохранением
    // импульса, воздушное торможение (S) и прирост скорости от виражей (Air-Strafe)
    if (wLen > 0) {
      const spd = Math.hypot(player.vx, player.vz);
      const curProj = player.vx * wx + player.vz * wz;

      if (spd < 7.5) {
        const addSpd = 7.5 - curProj;
        if (addSpd > 0) {
          const accel = Math.min(addSpd, 26.0 * dt);
          player.vx += wx * accel;
          player.vz += wz * accel;
        }
      } else {
        const dirX = player.vx / spd;
        const dirZ = player.vz / spd;
        const dot = dirX * wx + dirZ * wz;

        if (dot < -0.25) {
          // Воздушное торможение против инерции, чтобы точно ловить платформы и уступы
          const brake = Math.min(spd, 26.0 * dt);
          player.vx += wx * brake;
          player.vz += wz * brake;
        } else {
          // Руление вектором скорости в сторону WASD без потери разгона
          const steerBlend = Math.min(1, 3.0 * dt);
          const nx = dirX + (wx - dirX) * steerBlend;
          const nz = dirZ + (wz - dirZ) * steerBlend;
          const nLen = Math.hypot(nx, nz) || 1;

          // При боковом вираже (Air-Strafe) даём плавный прирост скорости
          let gain = 0;
          if (dot > -0.15 && dot < 0.65) {
            const alignment = 1 - Math.abs(dot - 0.15) / 0.8;
            gain = Math.max(0, alignment) * 4.0 * dt;
          }
          const newSpd = spd + gain;
          player.vx = (nx / nLen) * newSpd;
          player.vz = (nz / nLen) * newSpd;
        }
      }
    }
    const grav = crouchHeld ? 36.0 : 24.5;
    player.vy -= grav * dt;
  }

  const maxVel = 48.0;
  const hs = Math.hypot(player.vx, player.vz);
  if (hs > maxVel) {
    player.vx = (player.vx / hs) * maxVel;
    player.vz = (player.vz / hs) * maxVel;
  }

  // --- ПЕРЕМЕЩЕНИЕ И КОЛЛИЗИИ ---
  const wasOnGround = player.onGround;
  const prevVy = player.vy;
  const curH = player.isSliding ? SLIDE_HEIGHT : STAND_HEIGHT;

  player.x += player.vx * dt;
  player.z += player.vz * dt;

  for (let i = 0; i < level.boxes.length; i++) {
    const b = level.boxes[i];
    if (b.mat === 'distant') continue;
    if (player.y + curH <= b.y0 + 0.05 || player.y + 0.28 >= b.y1) continue;
    if (
      player.x + PLAYER_RADIUS > b.x0 &&
      player.x - PLAYER_RADIUS < b.x1 &&
      player.z + PLAYER_RADIUS > b.z0 &&
      player.z - PLAYER_RADIUS < b.z1
    ) {
      const penL = player.x + PLAYER_RADIUS - b.x0;
      const penR = b.x1 - (player.x - PLAYER_RADIUS);
      const penF = player.z + PLAYER_RADIUS - b.z0;
      const penB = b.z1 - (player.z - PLAYER_RADIUS);
      const minPen = Math.min(penL, penR, penF, penB);

      let nx = 0;
      let nz = 0;
      if (minPen === penL) nx = -1;
      else if (minPen === penR) nx = 1;
      else if (minPen === penF) nz = -1;
      else nz = 1;

      if (tryStartMantle(player, level.boxes, b, nx, nz, events)) {
        return events;
      }

      if (minPen === penL) {
        player.x = b.x0 - PLAYER_RADIUS;
        if (player.vx > 0) player.vx = 0;
      } else if (minPen === penR) {
        player.x = b.x1 + PLAYER_RADIUS;
        if (player.vx < 0) player.vx = 0;
      } else if (minPen === penF) {
        player.z = b.z0 - PLAYER_RADIUS;
        if (player.vz > 0) player.vz = 0;
      } else {
        player.z = b.z1 + PLAYER_RADIUS;
        if (player.vz < 0) player.vz = 0;
      }
    }
  }

  // Мягкая досягаемость рук (22 см) в воздухе для зацепа
  if (!player.onGround && !player.mantle.active && player.mantleCd <= 0 && (fwd > 0 || input.jumpHeld)) {
    const reach = PLAYER_RADIUS + 0.22;
    for (let i = 0; i < level.boxes.length; i++) {
      const b = level.boxes[i];
      if (b.mat === 'distant') continue;
      const lh = b.y1 - player.y;
      if (lh < 0.42 || lh > 2.15) continue;
      if (
        player.x + reach > b.x0 &&
        player.x - reach < b.x1 &&
        player.z + reach > b.z0 &&
        player.z - reach < b.z1
      ) {
        const pL = player.x + reach - b.x0;
        const pR = b.x1 - (player.x - reach);
        const pF = player.z + reach - b.z0;
        const pB = b.z1 - (player.z - reach);
        const mP = Math.min(pL, pR, pF, pB);
        let nx = 0;
        let nz = 0;
        if (mP === pL) nx = -1;
        else if (mP === pR) nx = 1;
        else if (mP === pF) nz = -1;
        else nz = 1;
        if (tryStartMantle(player, level.boxes, b, nx, nz, events)) {
          return events;
        }
      }
    }
  }

  // Вертикальное движение + платформы и рампы
  const prevY = player.y;
  player.y += player.vy * dt;
  player.onGround = false;
  player.onRamp = false;
  player.groundNormal = { x: 0, y: 1, z: 0 };

  for (let i = 0; i < level.boxes.length; i++) {
    const b = level.boxes[i];
    if (b.mat === 'distant') continue;
    if (
      player.x + PLAYER_RADIUS <= b.x0 + 0.02 ||
      player.x - PLAYER_RADIUS >= b.x1 - 0.02 ||
      player.z + PLAYER_RADIUS <= b.z0 + 0.02 ||
      player.z - PLAYER_RADIUS >= b.z1 - 0.02
    ) {
      continue;
    }

    if (player.vy <= 0 && prevY >= b.y1 - 0.32 && player.y <= b.y1 + 0.04) {
      player.y = b.y1;
      player.vy = 0;
      player.onGround = true;
    } else if (player.vy > 0 && prevY + curH <= b.y0 + 0.25 && player.y + curH >= b.y0) {
      player.y = b.y0 - curH;
      player.vy = 0;
    }
  }

  for (let i = 0; i < level.ramps.length; i++) {
    const s = sampleRamp(level.ramps[i], player.x, player.z);
    if (!s) continue;
    const snapDown = wasOnGround && player.vy <= 0.1 ? 0.45 : 0.08;
    if (player.vy <= 2.5 && prevY >= s.y - 0.55 && player.y <= s.y + snapDown) {
      player.y = s.y;
      player.vy = 0;
      player.onGround = true;
      player.onRamp = true;
      player.groundNormal = { x: s.nx, y: s.ny, z: s.nz };
    }
  }

  if (player.onGround) {
    player.coyoteTimer = 0.14;
    player.dashReady = true;
    player.doubleJumpReady = true;
    player.lastWallId = -1;
    if (!wasOnGround) {
      player.bhopWindow = 0.16;
      player.landDip = Math.min(0.24, Math.abs(prevVy) * 0.012);
      events.push({ type: 'step', wall: false, x: player.x, y: player.y, z: player.z });
    }
  }

  // Трамплины (твёрдая опора → сбрасывают оба заряда и историю стены)
  if (player.padCd <= 0) {
    for (let i = 0; i < level.pads.length; i++) {
      const p = level.pads[i];
      if (
        Math.abs(player.x - p.x) < p.rx + 0.45 &&
        Math.abs(player.z - p.z) < p.rz + 0.45 &&
        Math.abs(player.y - p.y) < 1.1
      ) {
        player.vy = p.boostY;
        player.vx += p.dirX * p.boostFwd;
        player.vz += p.dirZ * p.boostFwd;
        player.onGround = false;
        player.isSliding = false;
        player.dashReady = true;
        player.doubleJumpReady = true;
        player.lastWallId = -1;
        player.padCd = 0.35;
        addCombo(player, 1);
        events.push({ type: 'pad', x: p.x, y: p.y + 0.3, z: p.z });
        break;
      }
    }
  }

  // Бирюзовые кольца обновления (воздушная цель → сбрасывает ОБА заряда и историю стены!)
  for (let i = 0; i < level.rings.length; i++) {
    const rg = level.rings[i];
    if (rg.cooldown > 0) {
      rg.cooldown -= dt;
      continue;
    }
    const dist = Math.hypot(player.x - rg.x, player.y + 0.9 - rg.y, player.z - rg.z);
    if (dist < rg.radius + 0.55) {
      rg.cooldown = 4.5;
      player.dashReady = true;
      player.doubleJumpReady = true;
      player.lastWallId = -1;
      const spd = Math.hypot(player.vx, player.vz);
      if (spd > 1) {
        player.vx += (player.vx / spd) * 6.0;
        player.vz += (player.vz / spd) * 6.0;
      } else {
        player.vx -= sy * 14;
        player.vz -= cy * 14;
      }
      player.vy = Math.max(player.vy, 4.5);
      player.fov = Math.min(108, player.fov + 8);
      addCombo(player, 2);
      if (!rg.collectedOnce) {
        rg.collectedOnce = true;
        player.ringsCollected++;
      }
      events.push({
        type: 'ring',
        combo: player.combo,
        allDone: player.ringsCollected === level.rings.length,
        total: level.rings.length,
        x: rg.x,
        y: rg.y,
        z: rg.z,
      });
    }
  }

  // Падение в бездну
  if (player.y < level.fallY) {
    resetPlayer(player, level);
    events.push({ type: 'respawn' });
    return events;
  }

  // Плавная камера
  const targetEye = player.isSliding ? 0.84 : 1.65;
  player.eyeHeight += (targetEye - player.eyeHeight) * Math.min(1, 14 * dt);
  player.landDip *= Math.max(0, 1 - 12 * dt);

  let targetRoll = 0;
  if (player.isWallRunning) targetRoll = -player.wallSide * 0.235;
  else if (player.isSliding) targetRoll = (str !== 0 ? -str : 0.6) * 0.055;
  else targetRoll = -str * 0.025;
  player.roll += (targetRoll - player.roll) * Math.min(1, 11 * dt);

  const finalSpd = Math.hypot(player.vx, player.vz);
  if (finalSpd > player.peakSpeed) player.peakSpeed = finalSpd;

  const targetFov = 78 + Math.min(26, Math.max(0, (finalSpd - 10) * 0.88));
  player.fov += (targetFov - player.fov) * Math.min(1, 8 * dt);

  if (player.dashTimer > 0) player.stateLabel = 'Воздушный рывок';
  else if (player.bhopFlashTimer > 0.15) player.stateLabel = 'Идеальный B-hop!';
  else if (player.doubleJumpLabelTimer > 0) player.stateLabel = 'Двойной прыжок';
  else if (player.isWallRunning) player.stateLabel = 'Бег по стене';
  else if (player.isSliding && player.onRamp) player.stateLabel = 'Разгон со склона';
  else if (player.isSliding) player.stateLabel = 'Подкат';
  else if (!player.onGround) player.stateLabel = finalSpd > 17 ? 'Полёт · Air-strafe' : 'В воздухе';
  else if (finalSpd > 14.5) player.stateLabel = 'Распрыжка';
  else if (finalSpd > 2.0) player.stateLabel = 'Бег';
  else player.stateLabel = 'Покой';

  return events;
}
