import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { LevelData, PlayerState, RampDef } from '../types';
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

export class GameRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly skyUniforms: { uTime: { value: number } };
  private readonly textures: ProceduralTextures;
  private readonly ringMeshes: THREE.Mesh[] = [];
  private readonly wallrunTextures: THREE.CanvasTexture[] = [];
  private readonly boostTextures: THREE.CanvasTexture[] = [];

  // 3D-руки от первого лица для анимации зацепа
  private readonly armsGroup: THREE.Group;
  private readonly leftArm: THREE.Group;
  private readonly rightArm: THREE.Group;

  // Лёгкая 3D-система частиц (искры подката, взрывы колец, отскоки)
  private readonly particles: Particle[] = [];
  private readonly maxParticles = 140;
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor(canvas: HTMLCanvasElement, level: LevelData) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xfbe0b6, 0.0046);

    this.camera = new THREE.PerspectiveCamera(78, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 420);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Постобработка: мягкий солнечный Bloom только на светящихся кольцах, ускорителях и солнце
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.28,
      0.42,
      0.96,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Небесный купол (глубокий лазурный зенит -> персиковый горизонт -> тёплое солнце)
    this.skyUniforms = { uTime: { value: 0 } };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform float uTime;
        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, -0.35, 1.0);
          vec3 skyTop = vec3(0.18, 0.36, 0.62);
          vec3 skyMid = vec3(0.80, 0.54, 0.47);
          vec3 skyHor = vec3(0.98, 0.87, 0.69);
          vec3 skyLow = vec3(0.93, 0.78, 0.62);
          vec3 col = h >= 0.0
            ? mix(skyHor, mix(skyMid, skyTop, smoothstep(0.14, 0.78, h)), smoothstep(0.0, 0.52, h))
            : mix(skyHor, skyLow, smoothstep(0.0, -0.32, h));

          if (dir.y > 0.03) {
            vec2 uv = dir.xz / (dir.y + 0.22) * 0.65 + vec2(uTime * 0.008, uTime * 0.004);
            float c1 = sin(uv.x * 2.1 + sin(uv.y * 1.7)) * cos(uv.y * 2.4 - uv.x * 0.9);
            float cloud = smoothstep(0.32, 0.85, c1) * smoothstep(0.03, 0.22, dir.y) * smoothstep(0.85, 0.25, dir.y);
            col = mix(col, vec3(1.0, 0.95, 0.87), cloud * 0.34);
          }

          // Переводим базовое небо в линейное пространство под OutputPass
          vec3 lin = pow(max(col, vec3(0.0)), vec3(2.2));

          // Тёплое солнце (HDR > 1.0 для мягкого bloom-ореола)
          vec3 sunDir = normalize(vec3(0.55, 0.36, -0.75));
          float sunAmt = max(0.0, dot(dir, sunDir));
          lin += vec3(1.0, 0.72, 0.38) * pow(sunAmt, 12.0) * 0.55;
          lin += vec3(1.9, 1.7, 1.3) * smoothstep(0.9968, 0.9992, sunAmt);

          gl_FragColor = vec4(lin, 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(320, 28, 20), skyMat);
    skyMesh.frustumCulled = false;
    this.scene.add(skyMesh);

    // Освещение: полусферный тёплый отскок + направленное солнце с мягкими тенями
    const hemi = new THREE.HemisphereLight(0xfff4e4, 0xd8a88a, 0.92);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.55);
    sun.position.set(62, 96, -72);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 280;
    const d = 110;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0xffe0bc, 0.35);
    rim.position.set(-55, 35, 65);
    this.scene.add(rim);

    // Процедурные текстуры и геометрия полигона
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.buildLevel(level);

    // 3D-руки от первого лица (видны при зацепе и подтягивании)
    const { group, left, right } = this.buildClimbingArms();
    this.armsGroup = group;
    this.leftArm = left;
    this.rightArm = right;
    this.armsGroup.visible = false;
    this.camera.add(this.armsGroup);

    // Инстансированный пул частиц
    const pGeo = new THREE.OctahedronGeometry(0.14, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.maxParticles);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 0;
    this.scene.add(this.particleMesh);
  }

  private buildLevel(level: LevelData): void {
    const distantMat = new THREE.MeshStandardMaterial({
      color: 0xe6d2be,
      roughness: 0.92,
      metalness: 0.0,
    });
    const terracottaMat = new THREE.MeshStandardMaterial({
      map: this.textures.terracotta,
      roughness: 0.72,
      metalness: 0.05,
    });

    for (const b of level.boxes) {
      const sx = b.x1 - b.x0;
      const sy = b.y1 - b.y0;
      const sz = b.z1 - b.z0;
      const geo = new THREE.BoxGeometry(sx, sy, sz);
      let mat: THREE.Material;

      if (b.mat === 'distant') {
        mat = distantMat;
      } else if (b.mat === 'terracotta') {
        mat = terracottaMat;
      } else if (b.mat === 'wallrun') {
        const tex = this.textures.wallrun.clone();
        tex.needsUpdate = true;
        const len = Math.max(sx, sz);
        tex.repeat.set(Math.max(1, len / 6), Math.max(1, sy / 7));
        this.wallrunTextures.push(tex);
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.42,
          metalness: 0.25,
          emissive: new THREE.Color(0x9b5a08),
          emissiveIntensity: 0.22,
        });
      } else if (b.mat === 'boost') {
        const tex = this.textures.boost.clone();
        tex.needsUpdate = true;
        tex.repeat.set(Math.max(1, sx / 2.5), Math.max(1, sz / 2.5));
        this.boostTextures.push(tex);
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          color: 0x22e3d8,
          emissive: new THREE.Color(0x16c7bd),
          emissiveIntensity: 0.95,
          roughness: 0.2,
        });
      } else {
        const tex = this.textures.marble.clone();
        tex.needsUpdate = true;
        tex.repeat.set(Math.max(1, Math.max(sx, sz) / 6), Math.max(1, Math.max(sz, sy) / 6));
        mat = new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.78,
          metalness: 0.03,
        });
      }

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((b.x0 + b.x1) * 0.5, (b.y0 + b.y1) * 0.5, (b.z0 + b.z1) * 0.5);
      if (b.mat !== 'distant') {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      this.scene.add(mesh);
    }

    for (const r of level.ramps) {
      const mesh = this.createRampMesh(r);
      this.scene.add(mesh);
    }

    // Светящиеся бирюзовые кольца обновления рывка
    const ringGeo = new THREE.TorusGeometry(2.05, 0.16, 12, 32);
    for (const rg of level.rings) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x3ef0e6,
        emissive: new THREE.Color(0x1bd6cc),
        emissiveIntensity: 1.25,
        roughness: 0.18,
        metalness: 0.2,
        transparent: true,
        opacity: 0.96,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.position.set(rg.x, rg.y, rg.z);
      mesh.rotation.y = rg.rotY;
      this.scene.add(mesh);
      this.ringMeshes.push(mesh);
    }
  }

  private createRampMesh(r: RampDef): THREE.Mesh {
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
    // Верхняя наклонная поверхность
    pushQuad([x0, yStart, z0], [x0, yEnd, z1], [x1, yEnd, z1], [x1, yStart, z0], w / 6, l / 6);
    // Нижняя поверхность
    pushQuad([x0, y0b, z0], [x1, y0b, z0], [x1, y1b, z1], [x0, y1b, z1], w / 6, l / 6);
    // Боковины
    pushQuad([x0, y0b, z0], [x0, y1b, z1], [x0, yEnd, z1], [x0, yStart, z0], thickness / 4, l / 6);
    pushQuad([x1, y0b, z0], [x1, yStart, z0], [x1, yEnd, z1], [x1, y1b, z1], thickness / 4, l / 6);
    // Торцы
    pushQuad([x0, y0b, z0], [x0, yStart, z0], [x1, yStart, z0], [x1, y0b, z0], w / 6, thickness / 4);
    pushQuad([x0, y1b, z1], [x1, y1b, z1], [x1, yEnd, z1], [x0, yEnd, z1], w / 6, thickness / 4);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();

    let mat: THREE.Material;
    if (r.mat === 'boost') {
      const tex = this.textures.boost.clone();
      tex.needsUpdate = true;
      tex.repeat.set(1, Math.max(1, l / 4));
      this.boostTextures.push(tex);
      mat = new THREE.MeshStandardMaterial({
        map: tex,
        color: 0x22e3d8,
        emissive: new THREE.Color(0x16c7bd),
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
    } else {
      const tex = this.textures.marble.clone();
      tex.needsUpdate = true;
      mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.76,
        metalness: 0.04,
      });
    }

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildClimbingArms(): { group: THREE.Group; left: THREE.Group; right: THREE.Group } {
    const group = new THREE.Group();
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0xf7efe2, roughness: 0.65 });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0xe8a025,
      roughness: 0.35,
      metalness: 0.55,
      emissive: new THREE.Color(0x6b4104),
      emissiveIntensity: 0.2,
    });
    const gloveMat = new THREE.MeshStandardMaterial({ color: 0x33251d, roughness: 0.78 });

    const makeArm = (side: -1 | 1): THREE.Group => {
      const arm = new THREE.Group();
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.062, 0.52, 10), sleeveMat);
      forearm.position.set(0, -0.26, 0);
      arm.add(forearm);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.042, 10), cuffMat);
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

  public spawnBurst(x: number, y: number, z: number, hexColor: number, count = 14, speed = 7): void {
    const baseColor = new THREE.Color(hexColor);
    for (let i = 0; i < count; i++) {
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
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color: baseColor,
        size: 0.7 + Math.random() * 0.8,
      });
    }
  }

  public resize(): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  public render(player: PlayerState, level: LevelData, tSec: number, dt: number): void {
    this.skyUniforms.uTime.value = tSec;

    // Плавная прокрутка шевронов на золотых стенах и ускорителях
    for (const tex of this.wallrunTextures) {
      tex.offset.x = (tex.offset.x - dt * 0.55) % 1;
    }
    for (const tex of this.boostTextures) {
      tex.offset.y = (tex.offset.y - dt * 0.85) % 1;
    }

    // Обновляем бирюзовые кольца
    for (let i = 0; i < level.rings.length; i++) {
      const rg = level.rings[i];
      const mesh = this.ringMeshes[i];
      const ready = rg.cooldown <= 0;
      const bob = Math.sin(tSec * 2.4 + i) * 0.22;
      mesh.position.y = rg.y + bob;
      mesh.rotation.y = rg.rotY + Math.sin(tSec * 0.9 + i) * 0.16;
      mesh.rotation.z = tSec * (ready ? 0.95 : 0.25);
      const targetScale = ready ? 1.0 : 0.45;
      mesh.scale.setScalar(mesh.scale.x + (targetScale - mesh.scale.x) * Math.min(1, 10 * dt));
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.opacity = ready ? 0.96 : 0.22;
      mat.emissiveIntensity = ready ? 1.25 : 0.2;
    }

    // Анимация 3D-рук при зацепе и подтягивании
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

    // Обновляем 3D-частицы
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

    // Камера игрока
    const effPitch = Math.max(-1.48, Math.min(1.48, player.pitch + player.mantlePitch));
    this.camera.position.set(
      player.x,
      player.y + player.eyeHeight - player.landDip + player.mantleYOffset,
      player.z,
    );
    this.camera.rotation.set(effPitch, player.yaw, player.roll, 'YXZ');
    if (Math.abs(this.camera.fov - player.fov) > 0.05) {
      this.camera.fov = player.fov;
      this.camera.updateProjectionMatrix();
    }

    this.composer.render();
  }
}
