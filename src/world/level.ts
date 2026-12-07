import type { BoxDef, LevelData, PadDef, RampDef, RingDef, MaterialKind } from '../types';

export function createSkyRuinsLevel(): LevelData {
  const boxes: BoxDef[] = [];
  const ramps: RampDef[] = [];
  const pads: PadDef[] = [];
  const rings: RingDef[] = [];

  const addBox = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    mat: MaterialKind = 'marble',
    wallRun = false,
  ) => {
    boxes.push({ x0, x1, y0, y1, z0, z1, mat, wallRun });
  };

  const addRamp = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    axis: 'z' | 'x',
    yStart: number,
    yEnd: number,
    mat: MaterialKind = 'marble',
  ) => {
    ramps.push({ x0, x1, z0, z1, axis, yStart, yEnd, thickness: 1.4, mat });
  };

  const addPad = (
    x: number,
    y: number,
    z: number,
    rx: number,
    rz: number,
    boostY: number,
    boostFwd = 0,
    dirX = 0,
    dirZ = 0,
  ) => {
    pads.push({ x, y, z, rx, rz, boostY, boostFwd, dirX, dirZ });
    addBox(x - rx, x + rx, y - 0.08, y + 0.16, z - rz, z + rz, 'boost', false);
  };

  const addRing = (x: number, y: number, z: number, rotY = 0) => {
    rings.push({ x, y, z, rotY, radius: 2.35, cooldown: 0, collectedOnce: false });
  };

  // --- ЦЕНТРАЛЬНАЯ ПЛОЩАДЬ (y = 0, x/z: -18..18) ---
  addBox(-18, 18, -3, 0, -18, 18, 'marble');
  addBox(-17.8, -16.2, 0, 5.5, -17.8, -16.2, 'terracotta');
  addBox(16.2, 17.8, 0, 5.5, -17.8, -16.2, 'terracotta');
  addBox(-17.8, -16.2, 0, 5.5, 16.2, 17.8, 'terracotta');
  addBox(16.2, 17.8, 0, 5.5, 16.2, 17.8, 'terracotta');

  // Двухступенчатый паркур-уступ справа для обкатки зацепа и подтягивания
  addBox(8.5, 13.5, 0, 2.15, -5.5, -1.0, 'marble');
  addBox(8.5, 13.5, 0, 4.3, -10.5, -5.5, 'terracotta');

  // Приглашающие ворота подката прямо на север от старта
  addBox(-5.2, -4.2, 0, 4.4, -12.5, -11.5, 'marble');
  addBox(4.2, 5.2, 0, 4.4, -12.5, -11.5, 'marble');
  addBox(-4.2, 4.2, 1.42, 2.25, -12.42, -11.58, 'terracotta');

  // --- ЗОНА 1 (СЕВЕР, -Z): АЛЛЕЯ WALL-RUN И НЕБЕСНОЕ СВЯТИЛИЩЕ ---
  addBox(-5.5, 5.5, -2.5, 0, -25, -18, 'marble');
  addBox(-5.5, 5.5, 0.0, 0.09, -25, -23.8, 'terracotta');

  addBox(5.2, 6.6, -1.5, 6.8, -50, -27, 'wallrun', true);
  addBox(-6.6, -5.2, 0.5, 8.8, -72, -48, 'wallrun', true);
  addRing(0, 5.6, -76, 0);
  addBox(5.0, 6.4, 2.5, 11.2, -98, -75, 'wallrun', true);

  // Верхняя площадка Святилища
  addBox(-11, 11, 5.5, 8.5, -118, -98, 'marble');
  addBox(-10.5, -9.2, 8.5, 16.2, -117, -115.6, 'terracotta');
  addBox(9.2, 10.5, 8.5, 16.2, -117, -115.6, 'terracotta');
  addBox(-10.5, 10.5, 16.2, 17.4, -117, -115.6, 'marble');
  addRing(0, 11.2, -108, 0);

  // Возвратная скоростная рампа со Святилища в Восточную зону
  addRamp(11, 21, -106, -64, 'z', 8.5, 1.2, 'marble');
  addRamp(14.6, 17.4, -105.5, -64.5, 'z', 8.56, 1.26, 'boost');
  addBox(11, 12.1, 3.8, 8.6, -86, -84.8, 'marble');
  addBox(19.9, 21, 3.8, 8.6, -86, -84.8, 'marble');
  addBox(12.1, 19.9, 6.1, 7.0, -85.92, -84.88, 'terracotta');
  addBox(11, 27, -1.8, 1.2, -64, -46, 'marble');
  addRing(16, 4.2, -55, 0);

  // --- ЗОНА 2 (ВОСТОК, +X): АРЕНА СКЛОНОВ, ПОДКАТОВ И ТРАМПЛИНОВ ---
  addBox(18, 28, -2.5, 0, -6, 6, 'marble');
  addPad(24, 0, 0, 2.2, 2.2, 19.5, 6, 1, 0);

  addBox(32, 48, 10.5, 13.5, -12, 12, 'marble');
  addRing(40, 16.0, 0, Math.PI / 2);

  addRamp(34, 46, 12, 56, 'z', 13.5, 0.0, 'marble');
  addRamp(38.4, 41.6, 12.5, 55.5, 'z', 13.56, 0.06, 'boost');
  addBox(34, 35.1, 5.5, 11.2, 33, 34.2, 'marble');
  addBox(44.9, 46, 5.5, 11.2, 33, 34.2, 'marble');
  addBox(35.1, 44.9, 8.2, 9.1, 33.08, 34.12, 'terracotta');

  addBox(33, 47, -2.5, 0, 56, 68, 'marble');
  addPad(40, 0, 64, 2.8, 2.2, 15.5, 16, -0.7, 0.25);
  addRing(31, 7.5, 64, Math.PI / 2);

  addBox(27.5, 29, 0.5, 9.5, -45, -14, 'wallrun', true);
  addPad(24, 1.2, -48, 2.0, 2.0, 14.5, 12, 0.35, 0.9);

  // --- ЗОНА 3 (ЗАПАД, -X): БАШНЯ ВОСХОЖДЕНИЯ (WALL-KICK CHIMNEY) ---
  addBox(-32, -18, -2.5, 0, -6, 6, 'marble');
  addBox(-46, -32, -1, 21, -7.8, -6.2, 'wallrun', true);
  addBox(-46, -32, -1, 21, 6.2, 7.8, 'wallrun', true);
  addPad(-34, 0, 0, 2.0, 2.0, 14.0, 7, -1, 0);
  addRing(-40, 8.5, 0, Math.PI / 2);
  addRing(-42, 16.5, 0, Math.PI / 2);

  // Королевский монолит (вершина башни)
  addBox(-64, -47, 15.5, 18.5, -10, 10, 'marble');
  addBox(-63.5, -62, 18.5, 26, -9.5, -8, 'terracotta');
  addBox(-63.5, -62, 18.5, 26, 8, 9.5, 'terracotta');
  addRing(-55, 21.5, 0, Math.PI / 2);
  addPad(-49, 18.5, 0, 2.3, 2.3, 13.5, 26, 1, 0);

  // Боковой скоростной спуск с Королевского монолита на север
  addRamp(-59, -51, -48, -10, 'z', 7.5, 18.5, 'marble');
  addBox(-62, -48, 4.5, 7.5, -62, -48, 'marble');
  addBox(-52, -50.6, 5.5, 13.5, -94, -64, 'wallrun', true);
  addPad(-55, 7.5, -59, 2.1, 2.1, 13, 18, 0.55, -0.82);

  // --- ЗОНА 4 (ЮГ, +Z): КОЛЬЦО РАСПРЫЖКИ И AIR-STRAFE ---
  addBox(-6, 6, -2.5, 0, 18, 30, 'marble');
  const bhopPads: [number, number, number, number, number][] = [
    [-5, 5, 36, 44, 0.0],
    [-15, -5, 48, 56, 0.8],
    [-28, -18, 44, 52, 1.6],
    [-36, -26, 30, 38, 2.4],
    [-34, -24, 14, 22, 1.4],
    [7, 17, 46, 54, 0.5],
    [18, 28, 54, 62, 0.2],
  ];
  for (const [x0, x1, z0, z1, y] of bhopPads) {
    addBox(x0, x1, y - 2.2, y, z0, z1, 'marble');
  }
  addBox(-38.5, -37.1, 1.0, 9.0, 12, 34, 'wallrun', true);
  addRing(-23, 5.2, 48, Math.PI / 4);

  // --- ДАЛЬНИЕ ПАРЯЩИЕ РУИНЫ ДЛЯ МАСШТАБА ---
  const skyline: [number, number, number, number, number, number][] = [
    [-95, -76, -40, 48, -90, -72],
    [72, 94, -45, 56, -86, -65],
    [-105, -88, -35, 34, 22, 44],
    [82, 102, -40, 42, 24, 46],
    [-32, -16, -50, 36, -158, -142],
    [20, 38, -45, 52, -162, -144],
    [-18, 18, -55, 22, 92, 108],
    [62, 76, -30, 26, -18, -4],
    [-86, -72, -30, 38, -28, -12],
    [-55, -35, 28, 34, -125, -110],
    [48, 66, 24, 30, -118, -104],
    [56, 72, 18, 23, 74, 88],
  ];
  for (const s of skyline) {
    addBox(s[0], s[1], s[2], s[3], s[4], s[5], 'distant', false);
  }

  return {
    spawn: { x: 0, y: 0.05, z: 6, yaw: 0, pitch: -0.04 },
    boxes,
    ramps,
    pads,
    rings,
  };
}
