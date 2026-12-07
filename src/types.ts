export type MaterialKind = 'marble' | 'wallrun' | 'boost' | 'terracotta' | 'distant';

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

export interface LevelData {
  spawn: { x: number; y: number; z: number; yaw: number; pitch: number };
  boxes: BoxDef[];
  ramps: RampDef[];
  pads: PadDef[];
  rings: RingDef[];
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
  isSliding: boolean;
  slideBoostCd: number;
  isWallRunning: boolean;
  wallNormal: { x: number; z: number };
  wallSide: number;
  wallTimer: number;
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

export type PhysicsEvent =
  | { type: 'step'; wall: boolean; x: number; y: number; z: number }
  | { type: 'jump'; combo: number; accent: boolean; x: number; y: number; z: number }
  | { type: 'dash'; x: number; y: number; z: number }
  | { type: 'grab'; x: number; y: number; z: number }
  | { type: 'climbFinish'; x: number; y: number; z: number }
  | { type: 'superglide'; x: number; y: number; z: number }
  | { type: 'pad'; x: number; y: number; z: number }
  | { type: 'ring'; combo: number; allDone: boolean; total: number; x: number; y: number; z: number }
  | { type: 'respawn' };
