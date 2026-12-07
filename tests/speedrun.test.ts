import { describe, expect, it } from 'vitest';
import {
  evaluateMedal,
  sampleGhostFrames,
  SpeedrunManager,
} from '../src/game/speedrun';
import { createPlayerState, stepPhysics } from '../src/physics/movement';
import { createSpeedrunCourse } from '../src/world/level';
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

describe('Speedrun course, checkpoints, medals and 3D ghost', () => {
  it('starts timer only after player input, enforces ordered checkpoints, records PB ghost and awards medals', () => {
    const level = createSpeedrunCourse();
    const player = createPlayerState(level);
    const sr = new SpeedrunManager(level);

    // Waiting on spawn does not start timer
    for (let i = 0; i < 60; i++) {
      sr.step(player, idleInput(), DT);
    }
    expect(sr.phase).toBe('ready');
    expect(sr.runTime).toBe(0);

    // Pressing W starts the run
    sr.step(player, idleInput({ forward: 1 }), DT);
    expect(sr.phase).toBe('running');

    // Trying to skip straight to Finish before checkpoints does NOT finish the run
    const fg = level.finishGate!;
    player.x = fg.x;
    player.y = fg.y + 0.5;
    player.z = fg.z;
    const skipped = sr.step(player, idleInput({ forward: 1 }), DT);
    expect(skipped.finished).toBeNull();
    expect(sr.phase).toBe('running');

    // Pass all checkpoints in order (simulating ~18s run -> Ace medal!)
    for (let idx = 0; idx < level.checkpoints.length; idx++) {
      // Advance 4.0 seconds between checkpoints
      for (let s = 0; s < 480; s++) {
        player.z -= 0.05;
        sr.step(player, idleInput({ forward: 1 }), DT);
      }
      const cp = level.checkpoints[idx];
      player.x = cp.x;
      player.y = cp.y - 0.8;
      player.z = cp.z;
      player.dashReady = false;
      player.doubleJumpReady = false;
      const res = sr.step(player, idleInput({ forward: 1 }), DT);
      expect(res.checkpointHit?.index).toBe(idx);
      expect(player.dashReady).toBe(true);
      expect(player.doubleJumpReady).toBe(true);
    }

    // Now crossing Finish Gate completes the run and records PB + 3D Ghost!
    player.x = fg.x;
    player.y = fg.y + 0.5;
    player.z = fg.z;
    const finRes = sr.step(player, idleInput({ forward: 1 }), DT);
    expect(finRes.finished).not.toBeNull();
    expect(finRes.finished!.isNewRecord).toBe(true);
    expect(finRes.finished!.medal).toBe('ace');
    expect(sr.getBestRun()!.ghost.length).toBeGreaterThan(100);

    // Next attempt immediately produces smooth 3D ghost samples
    sr.resetRun();
    sr.step(player, idleInput({ forward: 1 }), DT);
    for (let s = 0; s < 120; s++) {
      sr.step(player, idleInput({ forward: 1 }), DT);
    }
    const ghostSample = sr.getGhostSample();
    expect(ghostSample).not.toBeNull();
    expect(Number.isFinite(ghostSample!.x)).toBe(true);
  });

  it('accelerates past 30 m/s when sliding down the Sunway Solar Drop Ramp', () => {
    const level = createSpeedrunCourse();
    const player = createPlayerState(level);
    player.x = 0;
    player.y = 0.02;
    player.z = -18.5;
    player.yaw = 0; // facing -Z downhill
    player.vz = -12;

    for (let i = 0; i < 20; i++) {
      stepPhysics(player, level, idleInput({ forward: 1 }), DT);
    }
    expect(player.onRamp).toBe(true);

    for (let i = 0; i < 200; i++) {
      stepPhysics(player, level, idleInput({ forward: 1, crouch: true }), DT);
    }
    expect(player.peakSpeed).toBeGreaterThan(30);
  });

  it('evaluates medal tiers and interpolates ghost frames accurately', () => {
    const medals = { ace: 20, gold: 25, silver: 32, bronze: 42 };
    expect(evaluateMedal(19.5, medals)).toBe('ace');
    expect(evaluateMedal(24.9, medals)).toBe('gold');
    expect(evaluateMedal(30.0, medals)).toBe('silver');
    expect(evaluateMedal(41.5, medals)).toBe('bronze');
    expect(evaluateMedal(50.0, medals)).toBe('none');

    const sample = sampleGhostFrames(
      [
        { t: 0, x: 0, y: 0, z: 0, yaw: 0 },
        { t: 1, x: 10, y: 2, z: -20, yaw: 1 },
      ],
      0.5,
    );
    expect(sample).toEqual({ x: 5, y: 1, z: -10, yaw: 0.5 });
  });
});
