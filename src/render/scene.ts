import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GhostSample } from '../game/speedrun';
import type { BoxDef, LevelData, MaterialKind, PlayerState, RampDef } from '../types';
import { createProceduralTextures, type ProceduralTextures } from './textures';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
  size: number;
}

function createWorldMappedBox(b: BoxDef, tileSize: number): THREE.BufferGeometry {
  const sx = b.x1 - b.x0;
  const sy = b.y1 - b.y0;
  const sz = b.z1 - b.z0;
  const geo = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');

  const cx = (b.x0 + b.x1) * 0.5;
  const cy = (b.y0 + b.y1) * 0.5;
  const cz = (b.z0 + b.z1) * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + cx;
    const wy = pos.getY(i) + cy;
    const wz = pos.getZ(i) + cz;
    pos.setXYZ(i, wx, wy, wz);

    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    if (b.mat === 'wallrun') {
      const u = nx > 0.5 ? wz / 6 : wx / 6;
      const v = (wy - b.y0) / Math.max(0.1, sy);
      uv.setXY(i, u, v);
    } else if (ny > 0.5) {
      uv.setXY(i, wx / tileSize, wz / tileSize);
    } else if (nx > 0.5) {
      uv.setXY(i, wz / tileSize, wy / tileSize);
    } else {
      uv.setXY(i, wx / tileSize, wy / tileSize);
    }
  }
  return geo;
}

function createRampGeometry(r: RampDef, tileSize: number): THREE.BufferGeometry {
  const { x0, x1, z0, z1, yStart, yEnd, thickness } = r;
  const y0b = yStart - thickness;
  const y1b = yEnd - thickness;

  const positions: number[] = [];
  const uvs: number[] = [];
  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    uScale: number,
    vScale: number,
  ) => {
    positions.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    uvs.push(0, 0, 0, vScale, uScale, vScale, 0, 0, uScale, vScale, uScale, 0);
  };

  const w = x1 - x0;
  const l = Math.hypot(z1 - z0, yEnd - yStart);
  pushQuad([x0, yStart, z0], [x0, yEnd, z1], [x1, yEnd, z1], [x1, yStart, z0], w / tileSize, l / tileSize);
  pushQuad([x0, y0b, z0], [x1, y0b, z0], [x1, y1b, z1], [x0, y1b, z1], w / tileSize, l / tileSize);
  pushQuad([x0, y0b, z0], [x0, y1b, z1], [x0, yEnd, z1], [x0, yStart, z0], thickness / tileSize, l / tileSize);
  pushQuad([x1, y0b, z0], [x1, yStart, z0], [x1, yEnd, z1], [x1, y1b, z1], thickness / tileSize, l / tileSize);
  pushQuad([x0, y0b, z0], [x0, yStart, z0], [x1, yStart, z0], [x1, y0b, z0], w / tileSize, thickness / tileSize);
  pushQuad([x0, y1b, z1], [x1, y1b, z1], [x1, yEnd, z1], [x0, yEnd, z1], w / tileSize, thickness / tileSize);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export class GameRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: ProceduralTextures;
  private readonly levelRoot: THREE.Group;
  private readonly materials: Record<MaterialKind, THREE.Material>;
  private readonly ringGeo: THREE.TorusGeometry;
  private readonly cpGeo: THREE.TorusGeometry;

  private ringMeshes: THREE.Mesh[] = [];
  private checkpointMeshes: THREE.Mesh[] = [];
  private finishCurtain: THREE.Mesh | null = null;

  private readonly armsGroup: THREE.Group;
  private readonly leftArm: THREE.Group;
  private readonly rightArm: THREE.Group;

  private readonly ghostGroup: THREE.Group;
  private readonly ghostHalo: THREE.Mesh;

  private readonly particles: Particle[] = [];
  private readonly maxParticles = 48;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor(canvas: HTMLCanvasElement, level: LevelData) {
    // Максимум FPS: прямой рендер без постобработки, без shadow maps, pixelRatio = 1, antialias = false
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xfbe0b6, 0.0036);

    this.camera = new THREE.PerspectiveCamera(78, window.innerWidth / Math.max(1, window.innerHeight), 0.12, 420);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Сверхлёгкий небесный купол
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, -0.35, 1.0);
          vec3 skyTop = vec3(0.20, 0.38, 0.64);
          vec3 skyMid = vec3(0.81, 0.56, 0.49);
          vec3 skyHor = vec3(0.99, 0.89, 0.72);
          vec3 skyLow = vec3(0.94, 0.79, 0.64);
          vec3 col = h >= 0.0
            ? mix(skyHor, mix(skyMid, skyTop, smoothstep(0.14, 0.78, h)), smoothstep(0.0, 0.52, h))
            : mix(skyHor, skyLow, smoothstep(0.0, -0.32, h));

          vec3 sunDir = normalize(vec3(0.55, 0.36, -0.75));
          float sunAmt = max(0.0, dot(dir, sunDir));
          col += vec3(1.0, 0.86, 0.62) * pow(sunAmt, 10.0) * 0.42;
          col += vec3(1.0, 0.97, 0.90) * smoothstep(0.9965, 0.9992, sunAmt) * 0.9;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(360, 16, 10), skyMat);
    skyMesh.frustumCulled = false;
    this.scene.add(skyMesh);

    const hemi = new THREE.HemisphereLight(0xfff5e6, 0xd4a487, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0d4, 1.15);
    sun.position.set(55, 90, -65);
    this.scene.add(sun);

    this.textures = createProceduralTextures(2);
    this.materials = {
      marble: new THREE.MeshLambertMaterial({ map: this.textures.marble }),
      wallrun: new THREE.MeshLambertMaterial({
        map: this.textures.wallrun,
        emissive: new THREE.Color(0x6e4006),
        emissiveIntensity: 0.25,
      }),
      boost: new THREE.MeshBasicMaterial({ map: this.textures.boost }),
      terracotta: new THREE.MeshLambertMaterial({ map: this.textures.terracotta }),
      distant: new THREE.MeshLambertMaterial({ color: 0xe6d2be }),
    };

    this.ringGeo = new THREE.TorusGeometry(2.05, 0.16, 7, 18);
    this.cpGeo = new THREE.TorusGeometry(3.4, 0.22, 8, 22);

    this.levelRoot = new THREE.Group();
    this.scene.add(this.levelRoot);

    const { group, left, right } = this.buildClimbingArms();
    this.armsGroup = group;
    this.leftArm = left;
    this.rightArm = right;
    this.armsGroup.visible = false;
    this.camera.add(this.armsGroup);

    const ghost = this.buildGhostAvatar();
    this.ghostGroup = ghost.group;
    this.ghostHalo = ghost.halo;
    this.ghostGroup.visible = false;
    this.scene.add(this.ghostGroup);

    const pGeo = new THREE.OctahedronGeometry(0.13, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.maxParticles);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);

    this.loadLevel(level);
  }

  public loadLevel(level: LevelData): void {
    // Очищаем геометрию предыдущего уровня без утечек
    for (let i = this.levelRoot.children.length - 1; i >= 0; i--) {
      const child = this.levelRoot.children[i];
      this.levelRoot.remove(child);
      if (child instanceof THREE.Mesh) {
        if (child.geometry !== this.ringGeo && child.geometry !== this.cpGeo) {
          child.geometry.dispose();
        }
        const mat = child.material;
        if (
          mat instanceof THREE.Material &&
          !Object.values(this.materials).includes(mat)
        ) {
          mat.dispose();
        }
      }
    }
    this.ringMeshes = [];
    this.checkpointMeshes = [];
    this.finishCurtain = null;
    this.particles.length = 0;
    this.particleMesh.count = 0;
    this.ghostGroup.visible = false;

    // 5 объединённых мешей на всю геометрию уровня
    const buckets: Record<MaterialKind, THREE.BufferGeometry[]> = {
      marble: [],
      wallrun: [],
      boost: [],
      terracotta: [],
      distant: [],
    };

    for (const b of level.boxes) {
      const tile = b.mat === 'boost' ? 2.8 : 6.0;
      buckets[b.mat].push(createWorldMappedBox(b, tile));
    }
    for (const r of level.ramps) {
      const tile = r.mat === 'boost' ? 3.5 : 6.0;
      buckets[r.mat].push(createRampGeometry(r, tile));
    }

    (Object.keys(buckets) as MaterialKind[]).forEach((kind) => {
      const geos = buckets[kind];
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (merged) {
        const mesh = new THREE.Mesh(merged, this.materials[kind]);
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        this.levelRoot.add(mesh);
      }
    });

    // Бирюзовые кольца обновления
    for (const rg of level.rings) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x26e5da,
        transparent: true,
        opacity: 0.94,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.position.set(rg.x, rg.y, rg.z);
      mesh.rotation.y = rg.rotY;
      this.levelRoot.add(mesh);
      this.ringMeshes.push(mesh);
    }

    // Золотые кольца-чекпоинты трассы
    for (const cp of level.checkpoints) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf5b841,
        transparent: true,
        opacity: 0.85,
      });
      const mesh = new THREE.Mesh(this.cpGeo, mat);
      mesh.position.set(cp.x, cp.y, cp.z);
      mesh.rotation.y = cp.rotY;
      this.levelRoot.add(mesh);
      this.checkpointMeshes.push(mesh);
    }

    // Финишный портал + высокий световой маяк (виден прямо со старта)
    if (level.finishGate) {
      const fg = level.finishGate;
      const curtainGeo = new THREE.PlaneGeometry(fg.width - 1.2, fg.height);
      const curtainMat = new THREE.MeshBasicMaterial({
        color: 0x28efe2,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const curtain = new THREE.Mesh(curtainGeo, curtainMat);
      curtain.position.set(fg.x, fg.y + fg.height * 0.5, fg.z);
      this.levelRoot.add(curtain);
      this.finishCurtain = curtain;

      const beaconGeo = new THREE.CylinderGeometry(0.45, 1.3, 120, 8, 1, true);
      const beaconMat = new THREE.MeshBasicMaterial({
        color: 0xf7c552,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(fg.x, fg.y + 62, fg.z);
      this.levelRoot.add(beacon);
    }
  }

  private buildGhostAvatar(): { group: THREE.Group; halo: THREE.Mesh } {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshBasicMaterial({
      color: 0x24ede2,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf7c85c,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.18, 1.15, 8), bodyMat);
    torso.position.y = 0.78;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), coreMat);
    head.position.y = 1.62;
    group.add(head);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.045, 6, 16), coreMat);
    halo.rotation.x = Math.PI * 0.5;
    halo.position.y = 0.22;
    group.add(halo);

    return { group, halo };
  }

  private buildClimbingArms(): { group: THREE.Group; left: THREE.Group; right: THREE.Group } {
    const group = new THREE.Group();
    const sleeveMat = new THREE.MeshLambertMaterial({ color: 0xf7efe2 });
    const cuffMat = new THREE.MeshLambertMaterial({ color: 0xe8a025 });
    const gloveMat = new THREE.MeshLambertMaterial({ color: 0x33251d });

    const makeArm = (side: -1 | 1): THREE.Group => {
      const arm = new THREE.Group();
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.062, 0.52, 8), sleeveMat);
      forearm.position.set(0, -0.26, 0);
      arm.add(forearm);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.042, 8), cuffMat);
      cuff.position.set(0, -0.01, 0);
      arm.add(cuff);

      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.11, 0.05), gloveMat);
      palm.position.set(0, 0.06, -0.01);
      arm.add(palm);

      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.055, 0.032), gloveMat);
      thumb.position.set(-side * 0.056, 0.045, -0.01);
      thumb.rotation.z = side * 0.35;
      arm.add(thumb);

      arm.position.set(side * 0.28, -0.34, -0.46);
      arm.rotation.set(-0.55, -side * 0.18, side * 0.24);
      return arm;
    };

    const left = makeArm(-1);
    const right = makeArm(1);
    group.add(left, right);
    return { group, left, right };
  }

  public spawnBurst(x: number, y: number, z: number, hexColor: number, count = 8, speed = 7): void {
    const baseColor = new THREE.Color(hexColor);
    const n = Math.min(count, 12);
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.maxParticles) {
        this.particles.shift();
      }
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.25) * Math.PI * 0.7;
      const spd = speed * (0.4 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(theta) * Math.cos(phi) * spd,
        vy: Math.sin(phi) * spd + 1.8,
        vz: Math.sin(theta) * Math.cos(phi) * spd,
        life: 0.3 + Math.random() * 0.25,
        maxLife: 0.55,
        color: baseColor,
        size: 0.7 + Math.random() * 0.7,
      });
    }
  }

  public setRenderScale(scale: number): void {
    const clamped = Math.max(0.4, Math.min(1.5, scale));
    this.renderer.setPixelRatio(clamped);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  public resize(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  public render(
    player: PlayerState,
    level: LevelData,
    tSec: number,
    dt: number,
    nextCheckpoint = 0,
    ghostSample: GhostSample | null = null,
  ): void {
    this.textures.wallrun.offset.x = (this.textures.wallrun.offset.x - dt * 0.55) % 1;
    this.textures.boost.offset.y = (this.textures.boost.offset.y - dt * 0.85) % 1;

    for (let i = 0; i < level.rings.length; i++) {
      const rg = level.rings[i];
      const mesh = this.ringMeshes[i];
      if (!mesh) continue;
      const ready = rg.cooldown <= 0;
      mesh.position.y = rg.y + Math.sin(tSec * 2.4 + i) * 0.22;
      mesh.rotation.y = rg.rotY + Math.sin(tSec * 0.9 + i) * 0.16;
      mesh.rotation.z = tSec * (ready ? 0.95 : 0.25);
      const targetScale = ready ? 1.0 : 0.45;
      mesh.scale.setScalar(mesh.scale.x + (targetScale - mesh.scale.x) * Math.min(1, 10 * dt));
      (mesh.material as THREE.MeshBasicMaterial).opacity = ready ? 0.94 : 0.22;
    }

    for (let i = 0; i < level.checkpoints.length; i++) {
      const mesh = this.checkpointMeshes[i];
      if (!mesh) continue;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      const isNext = i === nextCheckpoint;
      const passed = i < nextCheckpoint;
      mesh.rotation.z = tSec * (isNext ? 0.8 : 0.25);
      const pulse = isNext ? 1.0 + Math.sin(tSec * 4.5) * 0.05 : passed ? 0.82 : 0.94;
      mesh.scale.setScalar(pulse);
      if (isNext) {
        mat.color.setHex(0xf7b938);
        mat.opacity = 0.95;
      } else if (passed) {
        mat.color.setHex(0x24d6c8);
        mat.opacity = 0.24;
      } else {
        mat.color.setHex(0xe8c488);
        mat.opacity = 0.45;
      }
    }

    if (this.finishCurtain) {
      const mat = this.finishCurtain.material as THREE.MeshBasicMaterial;
      const unlocked = nextCheckpoint >= level.checkpoints.length;
      mat.opacity = unlocked ? 0.34 + Math.sin(tSec * 4.0) * 0.08 : 0.14;
      mat.color.setHex(unlocked ? 0x26f0e2 : 0xf5b841);
    }

    // 3D-призрак лучшего забега
    if (ghostSample) {
      const distToPlayer = Math.hypot(ghostSample.x - player.x, ghostSample.z - player.z);
      // Скрываем, если призрак прямо внутри камеры (< 1.1 м), чтобы не мешал обзору на старте
      this.ghostGroup.visible = distToPlayer > 1.1;
      this.ghostGroup.position.set(ghostSample.x, ghostSample.y, ghostSample.z);
      this.ghostGroup.rotation.y = ghostSample.yaw;
      this.ghostHalo.rotation.z = tSec * 3.0;
    } else {
      this.ghostGroup.visible = false;
    }

    if (player.mantle.active) {
      this.armsGroup.visible = true;
      const mt = Math.min(1, player.mantle.t);
      let yLift = -0.5;
      if (mt < 0.24) {
        const u = mt / 0.24;
        yLift = -0.55 + Math.sin(u * Math.PI * 0.5) * 0.34;
      } else if (mt < 0.8) {
        const u = (mt - 0.24) / 0.56;
        yLift = -0.21 - u * 0.24;
      } else {
        const u = (mt - 0.8) / 0.2;
        yLift = -0.45 - u * 0.3;
      }
      const alt = Math.sin(mt * Math.PI * 2) * 0.045;
      this.leftArm.position.set(-0.27, yLift + alt, -0.44);
      this.rightArm.position.set(0.27, yLift - alt, -0.44);
      this.leftArm.rotation.x = -0.65 + mt * 0.4;
      this.rightArm.rotation.x = -0.65 + mt * 0.4;
    } else {
      this.armsGroup.visible = false;
    }

    let alive = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = Math.max(0.01, (p.life / p.maxLife) * p.size);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.scale.setScalar(s);
      this.dummy.rotation.set(p.life * 6, p.life * 4, 0);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(alive, this.dummy.matrix);
      this.particleMesh.setColorAt(alive, p.color);
      alive++;
    }
    this.particleMesh.count = alive;
    if (alive > 0) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    const effPitch = Math.max(-1.48, Math.min(1.48, player.pitch + player.mantlePitch));
    this.camera.position.set(
      player.x,
      player.y + player.eyeHeight - player.landDip + player.mantleYOffset,
      player.z,
    );
    this.camera.rotation.set(effPitch, player.yaw, player.roll, 'YXZ');
    if (Math.abs(this.camera.fov - player.fov) > 0.08) {
      this.camera.fov = player.fov;
      this.camera.updateProjectionMatrix();
    }

    this.renderer.render(this.scene, this.camera);
  }
}
