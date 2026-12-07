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
    // Land on central plaza
    advance(20, player, level, idleInput());
    expect(player.onGround).toBe(true);

    // Sprint north toward the arch at z = -12
    advance(160, player, level, idleInput({ forward: 1 }));
    const preSlideSpeed = Math.hypot(player.vx, player.vz);
    expect(preSlideSpeed).toBeGreaterThan(10);

    // Hold crouch (Ctrl/C) to slide under the low arch (y0 = 1.42)
    advance(90, player, level, idleInput({ forward: 1, crouch: true }));
    expect(player.z).toBeLessThan(-12.5);
  });

  it('accelerates past 30 m/s when sliding down the East Solar Ramp', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    // Place on top of the East Solar Ramp facing South (+Z)
    player.x = 40;
    player.y = 13.25;
    player.z = 13;
    player.yaw = Math.PI; // facing +Z downhill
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

    // First jump moving forward (-Z)
    player.jumpBuffer = 0.14;
    advance(25, player, level, idleInput({ forward: 1 }));
    expect(player.onGround).toBe(false);
    expect(player.doubleJumpReady).toBe(true);

    // Mid-air double jump redirecting right (+X)
    player.jumpBuffer = 0.14;
    advance(4, player, level, idleInput({ strafe: 1 }));
    expect(player.doubleJumpReady).toBe(false);
    expect(player.vx).toBeGreaterThan(8);
    expect(player.vy).toBeGreaterThan(8);

    // Land back on plaza -> double jump recharges
    advance(180, player, level, idleInput());
    expect(player.onGround).toBe(true);
    expect(player.doubleJumpReady).toBe(true);
  });

  it('triggers Air Dash burst and recharges upon landing', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    advance(20, player, level, idleInput());

    const ev = triggerDash(player);
    expect(ev?.type).toBe('dash');
    expect(player.dashReady).toBe(false);
    expect(Math.hypot(player.vx, player.vz)).toBeGreaterThan(22);

    // Wait for landing -> recharges dash
    advance(150, player, level, idleInput());
    expect(player.onGround).toBe(true);
    expect(player.dashReady).toBe(true);
  });

  it('performs 3-phase ledge grab, pull-up, and completes on top of the climb block', () => {
    const level = createSkyRuinsLevel();
    const player = createPlayerState(level);
    // Position airborne right in front of the 2.15m plaza climb block (x: 8.5..13.5, z: -5.5..-1.0)
    player.x = 11;
    player.y = 0.9;
    player.z = -0.35;
    player.yaw = 0; // looking north (-Z) directly at the block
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

    // Grab the ledge
    advance(5, player, level, idleInput({ forward: 1 }));
    expect(player.mantle.active).toBe(true);

    // Advance until t >= 0.72, then press Space for Superglide!
    while (player.mantle.active && player.mantle.t < 0.75) {
      stepPhysics(player, level, idleInput({ forward: 1 }), DT);
    }
    player.jumpBuffer = 0.14;
    const events = stepPhysics(player, level, idleInput({ forward: 1 }), DT);
    expect(events.some((e) => e.type === 'superglide')).toBe(true);
    expect(Math.hypot(player.vx, player.vz)).toBeGreaterThan(20);
  });
});
