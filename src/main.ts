import './style.css';
import { SoundEngine } from './audio/sound';
import {
  formatDelta,
  formatRunTime,
  medalLabelRu,
  SpeedrunManager,
  type FinishSummary,
} from './game/speedrun';
import { createPlayerState, resetPlayer, stepPhysics, triggerDash } from './physics/movement';
import { GameRenderer } from './render/scene';
import { HudOverlay } from './ui/hud';
import { createSkyRuinsLevel, createSpeedrunCourse } from './world/level';
import type { GameMode, LevelData, MovementInput, PhysicsEvent } from './types';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const overlay = document.getElementById('overlay')!;
const overlayTitle = document.getElementById('overlay-title')!;
const overlayDesc = document.getElementById('overlay-desc')!;
const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const btnFullscreen = document.getElementById('btn-fullscreen') as HTMLButtonElement;
const btnRestartPause = document.getElementById('btn-restart-pause') as HTMLButtonElement;
const btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
const btnHelp = document.getElementById('btn-help') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const keysPanel = document.getElementById('keys-panel')!;
const sensSlider = document.getElementById('sens-slider') as HTMLInputElement;
const sensVal = document.getElementById('sens-val')!;
const ghostRow = document.getElementById('ghost-row')!;
const btnGhost = document.getElementById('btn-ghost') as HTMLButtonElement;

const finishOverlay = document.getElementById('finish-overlay')!;
const finMedalEl = document.getElementById('fin-medal')!;
const finRecordEl = document.getElementById('fin-record')!;
const finTimeEl = document.getElementById('fin-time')!;
const finSubEl = document.getElementById('fin-sub')!;
const btnFinishRetry = document.getElementById('btn-finish-retry') as HTMLButtonElement;
const btnFinishSandbox = document.getElementById('btn-finish-sandbox') as HTMLButtonElement;
const btnFinishMenu = document.getElementById('btn-finish-menu') as HTMLButtonElement;

let level: LevelData = createSpeedrunCourse();
const player = createPlayerState(level);
const speedrun = new SpeedrunManager(level);
const sound = new SoundEngine();
const renderer = new GameRenderer(canvas, level);
const hud = new HudOverlay();

const keys: Record<string, boolean> = Object.create(null);
let hasStarted = false;
let isPlaying = false;
let isFinishedModal = false;
let pointerLocked = false;
let sensitivity = 1.0;
let slideParticleTimer = 0;
let dashQueuedForRunStart = false;

function getMovementInput(): MovementInput {
  return {
    forward: (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0),
    strafe: (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0),
    crouch: !!(keys['ControlLeft'] || keys['ControlRight'] || keys['KeyC']),
    jumpHeld: !!keys['Space'],
    turnLeft: !!keys['ArrowLeft'],
    turnRight: !!keys['ArrowRight'],
    lookUp: !!keys['ArrowUp'],
    lookDown: !!keys['ArrowDown'],
  };
}

function updateModeCopy(): void {
  const isSr = level.mode === 'speedrun';
  ghostRow.classList.toggle('hidden', !isSr);
  if (!hasStarted) {
    overlayTitle.textContent = isSr ? 'Путь Солнца — Спидран' : 'Свободный полигон';
    overlayDesc.textContent = isSr
      ? 'Спидран-трасса с таймером, медалями и 3D-призраком лучшего забега. Бег по стенам держит только на скорости; рывок идёт в сторону движения и обновляется на земле, трамплинах и в кольцах.'
      : 'Открытый 3D паркур-полигон с 4 зонами и 9 кольцами. Отрабатывай направленный рывок, скоростной бег по стенам, подкаты со склонов и Superglide с уступов.';
  }
}

function switchMode(mode: GameMode): void {
  if (level.mode === mode) return;
  level = mode === 'speedrun' ? createSpeedrunCourse() : createSkyRuinsLevel();
  resetPlayer(player, level);
  player.peakSpeed = 0;
  player.ringsCollected = 0;
  speedrun.setLevel(level);
  renderer.loadLevel(level);
  hasStarted = false;
  isFinishedModal = false;
  finishOverlay.classList.add('hidden');
  btnPlay.textContent = 'Играть';
  for (const chip of modeChips) {
    chip.classList.toggle('active', chip.dataset.mode === mode);
  }
  updateModeCopy();
  hud.draw(player, level, speedrun, isPlaying, performance.now() / 1000, currentFps);
}

function restartRun(showNotice = false): void {
  resetPlayer(player, level);
  player.ringsCollected = 0;
  speedrun.resetRun();
  isFinishedModal = false;
  finishOverlay.classList.add('hidden');
  if (showNotice) {
    hud.showToast(level.mode === 'speedrun' ? 'Заезд сброшен — жми вперёд!' : 'Возврат на центральную площадь');
  }
}

const modeChips = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-chip'));
for (const chip of modeChips) {
  chip.addEventListener('click', () => {
    const mode = chip.dataset.mode === 'sandbox' ? 'sandbox' : 'speedrun';
    switchMode(mode);
  });
}

btnGhost.addEventListener('click', () => {
  speedrun.ghostEnabled = !speedrun.ghostEnabled;
  btnGhost.textContent = speedrun.ghostEnabled ? 'Вкл' : 'Выкл';
  btnGhost.classList.toggle('active', speedrun.ghostEnabled);
});

sensSlider.addEventListener('input', () => {
  sensitivity = parseFloat(sensSlider.value) || 1.0;
  sensVal.textContent = `${sensitivity.toFixed(1)}×`;
});

const scaleChips = Array.from(document.querySelectorAll<HTMLButtonElement>('.scale-chip[data-scale]'));
for (const chip of scaleChips) {
  chip.addEventListener('click', () => {
    const scale = parseFloat(chip.dataset.scale || '1') || 1;
    renderer.setRenderScale(scale);
    for (const c of scaleChips) c.classList.toggle('active', c === chip);
  });
}

function releasePointerLock(): void {
  if (document.pointerLockElement === canvas && document.exitPointerLock) {
    try {
      document.exitPointerLock();
    } catch {
      // ignore
    }
  }
}

function setPlayingState(active: boolean): void {
  isPlaying = active;
  canvas.style.cursor = active ? 'none' : 'default';
  if (!active) {
    for (const k in keys) keys[k] = false;
    sound.silence();
    releasePointerLock();
    if (!isFinishedModal) {
      overlay.classList.remove('hidden');
      if (hasStarted) {
        overlayTitle.textContent = 'Пауза';
        overlayDesc.textContent =
          level.mode === 'speedrun'
            ? 'Игра на паузе. Продолжай заезд или нажми R для мгновенного рестарта.'
            : 'Игра на паузе. Нажми «Продолжить» или Esc, чтобы вернуться на полигон.';
        btnPlay.textContent = 'Продолжить';
      }
    }
  } else {
    hasStarted = true;
    isFinishedModal = false;
    overlay.classList.add('hidden');
    finishOverlay.classList.add('hidden');
    canvas.focus();
  }
}

function showFinishModal(summary: FinishSummary): void {
  isFinishedModal = true;
  isPlaying = false;
  for (const k in keys) keys[k] = false;
  sound.silence();
  releasePointerLock();

  finTimeEl.textContent = `${formatRunTime(summary.time)} с`;
  finMedalEl.textContent = medalLabelRu(summary.medal);
  finMedalEl.className = `medal-badge tier-${summary.medal}`;
  finRecordEl.classList.toggle('hidden', !summary.isNewRecord);

  const parts: string[] = [];
  if (summary.delta !== null) {
    parts.push(`К рекорду: ${formatDelta(summary.delta)}`);
  } else {
    parts.push('3D-призрак записан — гонись с ним в следующем заезде');
  }
  if (summary.nextMedal) {
    parts.push(`До «${medalLabelRu(summary.nextMedal.tier)}»: ${formatRunTime(summary.nextMedal.target)} с`);
  } else {
    parts.push('Высшая медаль трассы взята!');
  }
  finSubEl.textContent = parts.join(' · ');

  overlay.classList.add('hidden');
  finishOverlay.classList.remove('hidden');
}

function requestPointerLockSafe(): void {
  if (!canvas.requestPointerLock) return;
  try {
    const res = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (res && typeof res.catch === 'function') {
      res.catch(() => {
        // Если пользователь слишком быстро вышел и вернулся по Esc, клик по холсту захватит мышь
      });
    }
  } catch {
    // ignore
  }
}

function startPlaying(): void {
  sound.init();
  setPlayingState(true);
  requestPointerLockSafe();
}

btnPlay.addEventListener('click', startPlaying);
btnRestartPause.addEventListener('click', () => {
  restartRun(false);
  startPlaying();
});
btnReset.addEventListener('click', () => {
  restartRun(true);
  canvas.focus();
});
btnFinishRetry.addEventListener('click', () => {
  restartRun(false);
  startPlaying();
});
btnFinishSandbox.addEventListener('click', () => {
  switchMode('sandbox');
  startPlaying();
});
btnFinishMenu.addEventListener('click', () => {
  isFinishedModal = false;
  finishOverlay.classList.add('hidden');
  overlay.classList.remove('hidden');
});

btnHelp.addEventListener('click', () => keysPanel.classList.toggle('hidden'));
btnSound.addEventListener('click', () => {
  sound.enabled = !sound.enabled;
  btnSound.textContent = sound.enabled ? 'Звук: вкл' : 'Звук: выкл';
});

btnFullscreen.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement
      .requestFullscreen?.()
      .then(() => {
        const nav = navigator as Navigator & { keyboard?: { lock?: (codes: string[]) => Promise<void> } };
        nav.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ControlLeft']).catch(() => {});
      })
      .catch(() => hud.showToast('Полный экран не разрешён в этом окне'));
  } else {
    document.exitFullscreen?.();
  }
});

document.addEventListener('fullscreenchange', () => {
  btnFullscreen.textContent = document.fullscreenElement ? 'Выйти из полного экрана' : 'Во весь экран';
});

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (!pointerLocked && isPlaying) {
    setPlayingState(false);
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (!isPlaying) return;
  sound.init();
  canvas.focus();
  if (!pointerLocked) requestPointerLockSafe();
  if (e.button === 2) {
    const ev = triggerDash(player, getMovementInput());
    if (ev) {
      dashQueuedForRunStart = true;
      handleEvent(ev);
    }
  }
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (!isPlaying || !pointerLocked) return;
  const sens = 0.0022 * sensitivity;
  player.yaw -= e.movementX * sens;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * sens));
});

window.addEventListener('keydown', (e) => {
  if (
    ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ControlLeft', 'ControlRight'].includes(
      e.code,
    )
  ) {
    e.preventDefault();
  }
  if (e.ctrlKey && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR'].includes(e.code)) {
    e.preventDefault();
  }
  if (!e.repeat) {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (isFinishedModal) {
        isFinishedModal = false;
        finishOverlay.classList.add('hidden');
        overlay.classList.remove('hidden');
        return;
      }
      if (isPlaying) setPlayingState(false);
      else if (hasStarted) startPlaying();
      return;
    }
    if (e.code === 'Space' && isPlaying) player.jumpBuffer = 0.14;
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') && isPlaying) {
      const ev = triggerDash(player, getMovementInput());
      if (ev) {
        dashQueuedForRunStart = true;
        handleEvent(ev);
      }
    }
    if (e.code === 'KeyR' && !e.ctrlKey) {
      if (isFinishedModal) {
        restartRun(false);
        startPlaying();
      } else {
        restartRun(true);
      }
    }
    if (e.code === 'KeyH') keysPanel.classList.toggle('hidden');
    if (e.code === 'KeyM') btnSound.click();
  }
  keys[e.code] = true;
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

window.addEventListener('resize', () => {
  renderer.resize();
  hud.resize();
});

function handleEvent(ev: PhysicsEvent): void {
  switch (ev.type) {
    case 'step':
      sound.playStep(ev.wall);
      renderer.spawnBurst(ev.x, ev.y + 0.05, ev.z, 0xf2dfc2, 6, 3.2);
      break;
    case 'jump':
      sound.playJump(ev.combo, ev.accent);
      renderer.spawnBurst(ev.x, ev.y + 0.1, ev.z, ev.accent ? 0xf5b841 : 0xf7efe2, ev.accent ? 12 : 7, 5.5);
      break;
    case 'bhop':
      sound.playBhop();
      renderer.spawnBurst(ev.x, ev.y + 0.12, ev.z, 0xfff0c2, 10, 6.2);
      break;
    case 'dash':
      sound.playDash();
      renderer.spawnBurst(ev.x, ev.y, ev.z, 0x22e3d8, 14, 8.5);
      break;
    case 'grab':
      sound.playGrab();
      renderer.spawnBurst(ev.x, ev.y, ev.z, 0xf0c26b, 8, 3.5);
      break;
    case 'climbFinish':
      sound.playClimbFinish();
      break;
    case 'superglide':
      sound.playJump(player.combo + 2, true);
      renderer.spawnBurst(ev.x, ev.y + 0.2, ev.z, 0xf5b841, 18, 9.5);
      break;
    case 'pad':
      sound.playPad();
      renderer.spawnBurst(ev.x, ev.y, ev.z, 0x22e3d8, 18, 10);
      break;
    case 'ring':
      sound.playRing(ev.combo);
      renderer.spawnBurst(ev.x, ev.y, ev.z, 0x3ef0e6, 24, 11);
      if (level.mode === 'sandbox' && ev.allDone) {
        hud.showToast(`Все ${ev.total} небесных колец пройдены!`);
      }
      break;
    case 'respawn':
      speedrun.resetRun();
      hud.showToast(level.mode === 'speedrun' ? 'Падение — заезд сброшен' : 'Возврат на площадь');
      break;
  }
}

updateModeCopy();

const FIXED_DT = 1 / 120;
let accum = 0;
let lastNow = performance.now();
let fpsFrames = 0;
let fpsLastSample = lastNow;
let currentFps = 0;

function loop(now: number): void {
  const frameDt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  const tSec = now / 1000;

  fpsFrames++;
  if (now - fpsLastSample >= 400) {
    currentFps = Math.round((fpsFrames * 1000) / (now - fpsLastSample));
    fpsFrames = 0;
    fpsLastSample = now;
  }

  if (isPlaying) {
    const input = getMovementInput();

    accum += frameDt;
    while (accum >= FIXED_DT) {
      const events = stepPhysics(player, level, input, FIXED_DT);
      for (let i = 0; i < events.length; i++) handleEvent(events[i]);

      const sr = speedrun.step(player, input, FIXED_DT, dashQueuedForRunStart);
      dashQueuedForRunStart = false;
      if (sr.checkpointHit) {
        sound.playCheckpoint(sr.checkpointHit.delta === null || sr.checkpointHit.delta <= 0);
        renderer.spawnBurst(player.x, player.y + 1.0, player.z, 0xf5b841, 18, 9.0);
      }
      if (sr.finished) {
        sound.playFinish(sr.finished.isNewRecord);
        renderer.spawnBurst(player.x, player.y + 1.2, player.z, 0x26f0e2, 24, 11.0);
        showFinishModal(sr.finished);
        accum = 0;
        break;
      }

      accum -= FIXED_DT;
    }

    const spd = Math.hypot(player.vx, player.vz);
    sound.updateContinuous(spd, player.isSliding, player.isWallRunning, player.onGround, frameDt);

    if ((player.isSliding && player.onGround && spd > 10) || player.isWallRunning) {
      slideParticleTimer -= frameDt;
      if (slideParticleTimer <= 0) {
        slideParticleTimer = 0.065;
        renderer.spawnBurst(
          player.x,
          player.y + (player.isWallRunning ? 0.9 : 0.12),
          player.z,
          player.isWallRunning ? 0xf5b841 : 0x22e3d8,
          2,
          3.4,
        );
      }
    }
  }

  renderer.render(player, level, tSec, frameDt, speedrun.nextCheckpoint, speedrun.getGhostSample());
  hud.draw(player, level, speedrun, isPlaying, tSec, currentFps);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
