import { describe, expect, it } from 'vitest';
import { createPlayerState, stepPhysics, triggerDash } from '../src/physics/movement';
import { createSkyRuinsLevel } from '../src/world/level';
import type { MovementInput } from '../src/types';

const DT = 1 / 120;

function idleInput(overrides: Partial<MovementInput> = {}): MovementInput {
  return {
    forward: 0,
    strafe: 0,
    crouch: false,
    jumpHeld: false,
    ...overrides,
  };
}

function advance(
  steps: number,
  player: ReturnType<typeof createPlayerState>,
  level: ReturnType<typeof createSkyRuinsLevel>,
  input: MovementInput,
) {
  const allEvents = [];
  for (let i = 0; i < steps; i++) {
    allEvents.push(...stepPhysics(player, level, input, DT));
  }
  return allEvents;
}

describe('Sky Ruins movement physics', () => {
  it('slides cleanly under the low terracotta arch with forward speed boost', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    advance(20, player, level, idleInput());
    expect(player.onGround).toBe(true);

    advance(160, player, level, idleInput({ forward: 1 }));
    const preSlideSpeed = Math.hypot(player.vx, player.vz);
    expect(preSlideSpeed).toBeGreaterThan(10);

    advance(90, player, level, idleInput({ forward: 1, crouch: true }));
    expect(player.z).toBeLessThan(-12.5);
  });

  it('accelerates past 30 m/s when sliding down the East Solar Ramp', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    player.x = 40;
    player.y = 13.25;
    player.z = 13;
    player.yaw = Math.PI;
    player.vz = 10;

    advance(25, player, level, idleInput({ forward: 1 }));
    expect(player.onRamp).toBe(true);

    advance(240, player, level, idleInput({ forward: 1, crouch: true }));
    expect(player.peakSpeed).toBeGreaterThan(30);
  });

  it('executes mid-air double jump with directional redirect and recharges on landing', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    advance(20, player, level, idleInput());

    player.jumpBuffer = 0.14;
    advance(25, player, level, idleInput({ forward: 1 }));
    expect(player.onGround).toBe(false);
    expect(player.doubleJumpReady).toBe(true);

    player.jumpBuffer = 0.14;
    advance(4, player, level, idleInput({ strafe: 1 }));
    expect(player.doubleJumpReady).toBe(false);
    expect(player.vx).toBeGreaterThan(8);
    expect(player.vy).toBeGreaterThan(8);

    advance(180, player, level, idleInput());
    expect(player.onGround).toBe(true);
    expect(player.doubleJumpReady).toBe(true);
  });

  it('dashes strictly in movement direction (WASD or current velocity), ignoring look pitch', () => {
    const level = createSkyRuinsLevel();

    // 1. Holding A (strafe = -1) while looking North (yaw = 0) dashes left (-X)
    const pLeft = createPlayerState(level);
    pLeft.yaw = 0;
    pLeft.pitch = 1.25; // looking almost straight up
    const ev1 = triggerDash(pLeft, { forward: 0, strafe: -1 });
    expect(ev1?.type).toBe('dash');
    expect(pLeft.vx).toBeLessThan(-22);
    expect(Math.abs(pLeft.vz)).toBeLessThan(0.5);
    expect(pLeft.vy).toBeLessThanOrEqual(2.5);

    // 2. Holding S (forward = -1) while looking North dashes backward (+Z)
    const pBack = createPlayerState(level);
    pBack.yaw = 0;
    pBack.pitch = -1.2; // looking down at floor
    triggerDash(pBack, { forward: -1, strafe: 0 });
    expect(pBack.vz).toBeGreaterThan(22);
    expect(Math.abs(pBack.vx)).toBeLessThan(0.5);

    // 3. No WASD held while coasting right (+X) dashes along current velocity (+X)
    const pCoast = createPlayerState(level);
    pCoast.yaw = 0;
    pCoast.vx = 10;
    pCoast.vz = 0;
    triggerDash(pCoast, { forward: 0, strafe: 0 });
    expect(pCoast.vx).toBeGreaterThan(22);
    expect(Math.abs(pCoast.vz)).toBeLessThan(0.5);
  });

  it('requires horizontal speed to wall-run, bleeds speed, and drops the player when too slow', () => {
    const level = createSkyRuinsLevel();

    // 1. Low speed beside North right golden wall (x: 5.2..6.6, z: -50..-27) -> CANNOT attach, falls!
    const slowPlayer = createPlayerState(level);
    slowPlayer.x = 4.65;
    slowPlayer.y = 3.0;
    slowPlayer.z = -32;
    slowPlayer.yaw = 0; // wall on right
    slowPlayer.vz = -2.0; // too slow (< 8.0 m/s)
    slowPlayer.onGround = false;

    advance(25, slowPlayer, level, idleInput({ forward: 1 }));
    expect(slowPlayer.isWallRunning).toBe(false);
    expect(slowPlayer.vy).toBeLessThan(-3.0);

    // 2. High speed beside the same wall -> attaches, decelerates, and eventually detaches
    const fastPlayer = createPlayerState(level);
    fastPlayer.x = 4.65;
    fastPlayer.y = 3.0;
    fastPlayer.z = -30;
    fastPlayer.yaw = 0;
    fastPlayer.vz = -13.0;
    fastPlayer.onGround = false;

    advance(4, fastPlayer, level, idleInput({ forward: 1 }));
    expect(fastPlayer.isWallRunning).toBe(true);
    const initialSpd = Math.abs(fastPlayer.vz);

    // Run until wall-run speed bleeds out or timer ends (cannot run forever)
    advance(240, fastPlayer, level, idleInput({ forward: 1 }));
    expect(fastPlayer.isWallRunning).toBe(false);
    expect(Math.abs(fastPlayer.vz)).toBeLessThan(initialSpd);
  });

  it('enforces resource reset economy: new wall resets Double Jump only (not Dash), rings reset both', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    player.x = 4.65;
    player.y = 3.0;
    player.z = -32;
    player.yaw = 0;
    player.vz = -16.0;
    player.onGround = false;
    player.dashReady = false;
    player.doubleJumpReady = false;

    // Catching a NEW wall refreshes Double Jump ONLY, keeping Dash spent!
    advance(4, player, level, idleInput({ forward: 1 }));
    expect(player.isWallRunning).toBe(true);
    expect(player.doubleJumpReady).toBe(true);
    expect(player.dashReady).toBe(false);

    // Spending Double Jump and trying to re-attach to the SAME wall must NOT reset Double Jump
    const savedWallId = player.lastWallId;
    player.isWallRunning = false;
    player.doubleJumpReady = false;
    player.sameWallCd = 0;
    player.x = 4.65;
    player.z = -36;
    player.vz = -15.0;
    advance(4, player, level, idleInput({ forward: 1 }));
    expect(player.lastWallId).toBe(savedWallId);
    expect(player.doubleJumpReady).toBe(false);

    // Passing through a turquoise ring refreshes BOTH Dash and Double Jump
    const ring = level.rings[0];
    player.x = ring.x;
    player.y = ring.y - 0.9;
    player.z = ring.z;
    player.dashReady = false;
    player.doubleJumpReady = false;
    advance(2, player, level, idleInput());
    expect(player.dashReady).toBe(true);
    expect(player.doubleJumpReady).toBe(true);
  });

  it('performs 3-phase ledge grab, pull-up, and completes on top of the climb block', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    player.x = 11;
    player.y = 0.9;
    player.z = -0.35;
    player.yaw = 0;
    player.vz = -6;
    player.onGround = false;

    const phases = new Set<string>();
    for (let i = 0; i < 80; i++) {
      stepPhysics(player, level, idleInput({ forward: 1 }), DT);
      phases.add(player.stateLabel);
    }

    expect(phases.has('Зацеп')).toBe(true);
    expect(phases.has('Подтягивание')).toBe(true);
    expect(phases.has('Выход на уступ')).toBe(true);
    expect(player.mantle.active).toBe(false);
    expect(player.y).toBeGreaterThanOrEqual(2.14);
  });

  it('supports Superglide launch when pressing Space near the top of a ledge climb', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    player.x = 11;
    player.y = 1.0;
    player.z = -0.35;
    player.yaw = 0;
    player.vz = -6;
    player.onGround = false;

    advance(5, player, level, idleInput({ forward: 1 }));
    expect(player.mantle.active).toBe(true);

    while (player.mantle.active && player.mantle.t < 0.75) {
      stepPhysics(player, level, idleInput({ forward: 1 }), DT);
    }
    player.jumpBuffer = 0.14;
    const events = stepPhysics(player, level, idleInput({ forward: 1 }), DT);
    expect(events.some((e) => e.type === 'superglide')).toBe(true);
    expect(Math.hypot(player.vx, player.vz)).toBeGreaterThan(20);
  });

  it('gives responsive mid-air control: low-speed accel, high-speed curve steering, and air braking', () => {
    const level = createSkyRuinsLevel();

    // 1. Jumping from standstill and holding W accelerates past 6.5 m/s in 0.3s (still below 8 m/s wall-run minimum)
    const pLow = createPlayerState(level);
    pLow.y = 8;
    pLow.vy = 6;
    pLow.onGround = false;
    advance(36, pLow, level, idleInput({ forward: 1 }));
    expect(Math.abs(pLow.vz)).toBeGreaterThan(6.5);
    expect(Math.abs(pLow.vz)).toBeLessThan(8.0);

    // 2. Flying fast North (-Z) and holding D curves rightward while preserving/gaining speed
    const pCurve = createPlayerState(level);
    pCurve.y = 12;
    pCurve.vy = 6;
    pCurve.vz = -20;
    pCurve.vx = 0;
    pCurve.onGround = false;
    advance(42, pCurve, level, idleInput({ strafe: 1 }));
    expect(pCurve.vx).toBeGreaterThan(10);
    expect(Math.hypot(pCurve.vx, pCurve.vz)).toBeGreaterThanOrEqual(20);

    // 3. Flying North and holding S air-brakes meaningfully to catch landings
    const pBrake = createPlayerState(level);
    pBrake.y = 12;
    pBrake.vy = 6;
    pBrake.vz = -18;
    pBrake.onGround = false;
    advance(42, pBrake, level, idleInput({ forward: -1 }));
    expect(Math.abs(pBrake.vz)).toBeLessThan(11);
  });
});
