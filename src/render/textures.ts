import * as THREE from 'three';

function setupTexture(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextures {
  marble: THREE.CanvasTexture;
  wallrun: THREE.CanvasTexture;
  boost: THREE.CanvasTexture;
  terracotta: THREE.CanvasTexture;
}

export function createProceduralTextures(maxAniso: number): ProceduralTextures {
  // 1. Светлый тёплый мрамор с лёгким рельефом и чёткими швами плит
  const mCanvas = document.createElement('canvas');
  mCanvas.width = 512;
  mCanvas.height = 512;
  const mctx = mCanvas.getContext('2d')!;
  mctx.fillStyle = '#F6EFE2';
  mctx.fillRect(0, 0, 512, 512);

  // 2×2 мраморные плиты с едва заметным разбросом оттенков
  const tints = ['#F7F0E4', '#F3EADB', '#F8F2E7', '#F2E8D8'];
  for (let gx = 0; gx < 2; gx++) {
    for (let gy = 0; gy < 2; gy++) {
      mctx.fillStyle = tints[gx * 2 + gy];
      mctx.fillRect(gx * 256 + 2, gy * 256 + 2, 252, 252);
    }
  }
  // Тонкие архитектурные швы
  mctx.strokeStyle = 'rgba(176, 152, 122, 0.42)';
  mctx.lineWidth = 4;
  mctx.strokeRect(2, 2, 508, 508);
  mctx.beginPath();
  mctx.moveTo(256, 0);
  mctx.lineTo(256, 512);
  mctx.moveTo(0, 256);
  mctx.lineTo(512, 256);
  mctx.stroke();

  // 2. Золотая стена Wall-Run с чёткими светящимися шевронами направления
  const wCanvas = document.createElement('canvas');
  wCanvas.width = 512;
  wCanvas.height = 512;
  const wctx = wCanvas.getContext('2d')!;
  wctx.fillStyle = '#EFE6D8';
  wctx.fillRect(0, 0, 512, 512);

  // Центральная золотая полоса маршрута
  const goldGrad = wctx.createLinearGradient(0, 128, 0, 384);
  goldGrad.addColorStop(0, '#E89B20');
  goldGrad.addColorStop(0.5, '#F5B841');
  goldGrad.addColorStop(1, '#DC8A16');
  wctx.fillStyle = goldGrad;
  wctx.fillRect(0, 130, 512, 252);

  // Тонкие границы золотой полосы
  wctx.fillStyle = '#C97A10';
  wctx.fillRect(0, 124, 512, 8);
  wctx.fillRect(0, 380, 512, 8);

  // Светящиеся белые шевроны >>>
  wctx.fillStyle = 'rgba(255, 251, 240, 0.92)';
  for (let i = 0; i < 2; i++) {
    const ox = i * 256 + 64;
    wctx.beginPath();
    wctx.moveTo(ox, 186);
    wctx.lineTo(ox + 68, 256);
    wctx.lineTo(ox, 326);
    wctx.lineTo(ox + 34, 326);
    wctx.lineTo(ox + 102, 256);
    wctx.lineTo(ox + 34, 186);
    wctx.closePath();
    wctx.fill();
  }

  // 3. Бирюзовая полоса ускорения и трамплинов
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 256;
  const bctx = bCanvas.getContext('2d')!;
  bctx.fillStyle = '#18C6BC';
  bctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = 'rgba(215, 255, 252, 0.55)';
  for (let y = 24; y < 256; y += 64) {
    bctx.beginPath();
    bctx.moveTo(28, y + 36);
    bctx.lineTo(128, y);
    bctx.lineTo(228, y + 36);
    bctx.lineTo(228, y + 52);
    bctx.lineTo(128, y + 16);
    bctx.lineTo(28, y + 52);
    bctx.closePath();
    bctx.fill();
  }

  // 4. Тёплая терракота для арок и уступов
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 256;
  tCanvas.height = 256;
  const tctx = tCanvas.getContext('2d')!;
  tctx.fillStyle = '#D9743D';
  tctx.fillRect(0, 0, 256, 256);
  tctx.strokeStyle = 'rgba(130, 56, 24, 0.25)';
  tctx.lineWidth = 4;
  tctx.strokeRect(2, 2, 252, 252);

  return {
    marble: setupTexture(mCanvas, 1, 1, maxAniso),
    wallrun: setupTexture(wCanvas, 1, 1, maxAniso),
    boost: setupTexture(bCanvas, 1, 1, maxAniso),
    terracotta: setupTexture(tCanvas, 1, 1, maxAniso),
  };
}
