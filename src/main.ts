import './style.css';
import { SoundEngine } from './audio/sound';
import { createPlayerState, resetPlayer, stepPhysics, triggerDash } from './physics/movement';
import { GameRenderer } from './render/scene';
import { HudOverlay } from './ui/hud';
import { createSkyRuinsLevel } from './world/level';
import type { MovementInput, PhysicsEvent } from './types';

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

const level = createSkyRuinsLevel();
const player = createPlayerState(level);
const sound = new SoundEngine();
const renderer = new GameRenderer(canvas, level);
const hud = new HudOverlay();

const keys: Record<string, boolean> = Object.create(null);
let hasStarted = false;
let isPlaying = false;
let pointerLocked = false;
let sensitivity = 1.0;
let slideParticleTimer = 0;

sensSlider.addEventListener('input', () => {
  sensitivity = parseFloat(sensSlider.value) || 1.0;
  sensVal.textContent = `${sensitivity.toFixed(1)}×`;
});

const scaleChips = Array.from(document.querySelectorAll<HTMLButtonElement>('.scale-chip'));
for (const chip of scaleChips) {
  chip.addEventListener('click', () => {
    const scale = parseFloat(chip.dataset.scale || '1') || 1;
    renderer.setRenderScale(scale);
    for (const c of scaleChips) c.classList.toggle('active', c === chip);
  });
}

function setPlayingState(active: boolean): void {
  isPlaying = active;
  canvas.style.cursor = active ? 'none' : 'default';
  if (!active) {
    for (const k in keys) keys[k] = false;
    sound.silence();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
    overlay.classList.remove('hidden');
    if (hasStarted) {
      overlayTitle.textContent = 'Пауза';
      overlayDesc.textContent = 'Игра на паузе. Нажми «Продолжить» или Esc, чтобы вернуться на полигон.';
      btnPlay.textContent = 'Продолжить';
    }
  } else {
    hasStarted = true;
    overlay.classList.add('hidden');
    canvas.focus();
  }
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
  resetPlayer(player, level);
  startPlaying();
  hud.showToast('Возврат на центральную площадь');
});
btnReset.addEventListener('click', () => {
  resetPlayer(player, level);
  hud.showToast('Возврат на центральную площадь');
  canvas.focus();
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
    const ev = triggerDash(player);
    if (ev) handleEvent(ev);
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
      if (isPlaying) setPlayingState(false);
      else if (hasStarted) startPlaying();
      return;
    }
    if (e.code === 'Space' && isPlaying) player.jumpBuffer = 0.14;
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') && isPlaying) {
      const ev = triggerDash(player);
      if (ev) handleEvent(ev);
    }
    if (e.code === 'KeyR' && !e.ctrlKey) {
      resetPlayer(player, level);
      hud.showToast('Возврат на центральную площадь');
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
      if (ev.allDone) hud.showToast(`Все ${ev.total} небесных колец пройдены!`);
      break;
    case 'respawn':
      hud.showToast('Возврат на площадь');
      break;
  }
}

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
    const input: MovementInput = {
      forward: (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0),
      strafe: (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0),
      crouch: !!(keys['ControlLeft'] || keys['ControlRight'] || keys['KeyC']),
      jumpHeld: !!keys['Space'],
      turnLeft: !!keys['ArrowLeft'],
      turnRight: !!keys['ArrowRight'],
      lookUp: !!keys['ArrowUp'],
      lookDown: !!keys['ArrowDown'],
    };

    accum += frameDt;
    while (accum >= FIXED_DT) {
      const events = stepPhysics(player, level, input, FIXED_DT);
      for (let i = 0; i < events.length; i++) handleEvent(events[i]);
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

  renderer.render(player, level, tSec, frameDt);
  hud.draw(player, level.rings.length, isPlaying, tSec, currentFps);
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
