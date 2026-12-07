export type MaterialKind = 'marble' | 'wallrun' | 'boost' | 'terracotta' | 'distant';

export type GameMode = 'speedrun' | 'sandbox';
export type MedalTier = 'ace' | 'gold' | 'silver' | 'bronze' | 'none';

export interface BoxDef {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  mat: MaterialKind;
  wallRun?: boolean;
}

export interface RampDef {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  axis: 'z' | 'x';
  yStart: number;
  yEnd: number;
  thickness: number;
  mat: MaterialKind;
}

export interface PadDef {
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
  boostY: number;
  boostFwd: number;
  dirX: number;
  dirZ: number;
}

export interface RingDef {
  x: number;
  y: number;
  z: number;
  rotY: number;
  radius: number;
  cooldown: number;
  collectedOnce: boolean;
}

export interface CheckpointDef {
  x: number;
  y: number;
  z: number;
  rotY: number;
  radius: number;
  label: string;
}

export interface FinishGateDef {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
}

export interface MedalThresholds {
  ace: number;
  gold: number;
  silver: number;
  bronze: number;
}

export interface LevelData {
  id: string;
  name: string;
  mode: GameMode;
  spawn: { x: number; y: number; z: number; yaw: number; pitch: number };
  fallY: number;
  boxes: BoxDef[];
  ramps: RampDef[];
  pads: PadDef[];
  rings: RingDef[];
  checkpoints: CheckpointDef[];
  finishGate: FinishGateDef | null;
  medals: MedalThresholds | null;
}

export interface MantleState {
  active: boolean;
  t: number;
  duration: number;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  nx: number;
  nz: number;
  entrySpeed: number;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  fov: number;
  eyeHeight: number;
  onGround: boolean;
  onRamp: boolean;
  groundNormal: { x: number; y: number; z: number };
  coyoteTimer: number;
  jumpBuffer: number;
  bhopWindow: number;
  bhopFlashTimer: number;
  isSliding: boolean;
  slideBoostCd: number;
  isWallRunning: boolean;
  wallNormal: { x: number; z: number };
  wallSide: number;
  wallTimer: number;
  wallSpeedRatio: number;
  currentWallId: number;
  lastWallId: number;
  lastWallNx: number;
  lastWallNz: number;
  sameWallCd: number;
  dashReady: boolean;
  dashTimer: number;
  doubleJumpReady: boolean;
  airJumpLock: number;
  doubleJumpLabelTimer: number;
  mantleCd: number;
  mantlePitch: number;
  mantleYOffset: number;
  mantle: MantleState;
  padCd: number;
  landDip: number;
  combo: number;
  comboTimer: number;
  peakSpeed: number;
  stateLabel: string;
  ringsCollected: number;
}

export interface MovementInput {
  forward: number; // -1..1
  strafe: number; // -1..1
  crouch: boolean;
  jumpHeld: boolean;
  turnLeft?: boolean;
  turnRight?: boolean;
  lookUp?: boolean;
  lookDown?: boolean;
}

export interface GhostFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface BestRunRecord {
  time: number;
  splits: number[];
  ghost: GhostFrame[];
}

export type PhysicsEvent =
  | { type: 'step'; wall: boolean; x: number; y: number; z: number }
  | { type: 'jump'; combo: number; accent: boolean; x: number; y: number; z: number }
  | { type: 'bhop'; speed: number; x: number; y: number; z: number }
  | { type: 'dash'; x: number; y: number; z: number }
  | { type: 'grab'; x: number; y: number; z: number }
  | { type: 'climbFinish'; x: number; y: number; z: number }
  | { type: 'superglide'; x: number; y: number; z: number }
  | { type: 'pad'; x: number; y: number; z: number }
  | { type: 'ring'; combo: number; allDone: boolean; total: number; x: number; y: number; z: number }
  | { type: 'respawn' };
