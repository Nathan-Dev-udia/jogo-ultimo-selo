import * as THREE from 'three';
import {
  PALETTE,
  createBannerTexture,
  createBarkTexture,
  createFoliageTexture,
  createGrassTexture,
  createPathTexture,
  createRuneCircleTexture,
  createStoneTexture,
} from './textures';

export interface CylinderCollider {
  x: number;
  z: number;
  radius: number;
  height?: number;
}

export interface InteractableObject {
  id: 'altar' | 'chest';
  label: string;
  position: THREE.Vector3;
  radius: number;
  used: boolean;
}

export interface WorldHandles {
  arenaCenter: THREE.Vector3;
  arenaRadius: number;
  spawnPoint: THREE.Vector3;
  chestPosition: THREE.Vector3;
  altarPosition: THREE.Vector3;
  colliders: CylinderCollider[];
  interactables: InteractableObject[];
  update(dt: number, elapsed: number): void;
  openChestVisual(): void;
  pulseAltar(): void;
  dispose(): void;
}

export const WORLD_PLAYABLE_RADIUS = 42;
export const ARENA_CENTER = new THREE.Vector3(0, 0, -14);
export const ARENA_RADIUS = 13.5;
export const SPAWN_POINT = new THREE.Vector3(0, 0, 15.2);
export const ALTAR_POSITION = new THREE.Vector3(0, 0, 21.5);
export const CHEST_POSITION = new THREE.Vector3(24.5, 0, 3.5);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic terrain height function shared by terrain mesh, player, enemies,
 * props, projectiles, and camera clamping.
 */
// ---------------------------------------------------------------------------
// Ganchos para as fases novas (kit de peças): quando uma fase está carregada,
// ela fornece a altura do chão e os limites/paredes. Sem fase, vale o mundo do protótipo.
// ---------------------------------------------------------------------------
type TerrainProvider = (x: number, z: number) => number;
type BoundsResolver = (pos: THREE.Vector3, radius: number) => void;
let terrainProvider: TerrainProvider | null = null;
let boundsResolver: BoundsResolver | null = null;
let shotBlocker: ((x: number, z: number) => boolean) | null = null;

/** A fase carregada passa a responder pela altura do chão e pelas colisões com paredes. */
export function setLevelPhysics(
  terrain: TerrainProvider | null,
  bounds: BoundsResolver | null,
  blocksShot: ((x: number, z: number) => boolean) | null = null,
): void {
  shotBlocker = blocksShot;
  terrainProvider = terrain;
  boundsResolver = bounds;
}

/** Há parede alta aqui? (projéteis param nela; no protótipo antigo, nunca) */
export function isShotBlocked(x: number, z: number): boolean {
  return shotBlocker !== null && shotBlocker(x, z);
}

export function getTerrainHeight(x: number, z: number): number {
  if (terrainProvider) return terrainProvider(x, z);
  // Subtle organic rolling hills
  let h =
    Math.sin(x * 0.065) * Math.cos(z * 0.06) * 1.15 +
    Math.sin(x * 0.14 + 1.2) * Math.sin(z * 0.12 - 0.5) * 0.42;

  // Outer valley rim rising smoothly beyond playable glade
  const distFromCenter = Math.hypot(x, z);
  const rim = smoothstep(32, 68, distFromCenter);
  h += rim * rim * 18.0;

  // Flatten sanctuary spawn & altar clearing around (0, 19)
  const distSpawn = Math.hypot(x - 0, z - 19);
  const spawnMask = 1 - smoothstep(5.5, 12.5, distSpawn);
  h = h * (1 - spawnMask) + 0.0 * spawnMask;

  // Flatten path from spawn to arena
  const inPathZ = z > -2 && z < 20;
  if (inPathZ) {
    const pathMask = 1 - smoothstep(2.8, 6.8, Math.abs(x));
    h = h * (1 - pathMask) + 0.0 * pathMask;
  }

  // Flatten circular Guardian boss arena around (0, -14)
  const distArena = Math.hypot(x - ARENA_CENTER.x, z - ARENA_CENTER.z);
  const arenaMask = 1 - smoothstep(ARENA_RADIUS - 1.5, ARENA_RADIUS + 5.5, distArena);
  h = h * (1 - arenaMask) + 0.0 * arenaMask;

  // Raised secret ruin alcove around chest (24.5, 3.5)
  const distChest = Math.hypot(x - CHEST_POSITION.x, z - CHEST_POSITION.z);
  const chestPlateau = 1 - smoothstep(4.8, 10.5, distChest);
  h = h * (1 - chestPlateau) + 1.35 * chestPlateau;

  // Gentle side ridge leading up to the chest alcove
  const ridgeDist = Math.hypot((x - 16) * 0.7, z - 8);
  const ridgeMask = 1 - smoothstep(3.5, 11.0, ridgeDist);
  h = h * (1 - ridgeMask) + 0.72 * ridgeMask;

  return h;
}

export function resolveHorizontalCollision(
  pos: THREE.Vector3,
  entityRadius: number,
  colliders: CylinderCollider[],
): void {
  // Resolve cylindrical props (pillars, trees, boulders)
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const minDist = entityRadius + c.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = (minDist - dist) / dist;
        pos.x += dx * push;
        pos.z += dz * push;
      } else {
        pos.x += minDist;
      }
    }
  }

  if (boundsResolver) {
    boundsResolver(pos, entityRadius);
    return;
  }

  // Keep inside the glade boundary
  const distCenter = Math.hypot(pos.x, pos.z);
  const maxDist = WORLD_PLAYABLE_RADIUS - entityRadius;
  if (distCenter > maxDist) {
    const scale = maxDist / distCenter;
    pos.x *= scale;
    pos.z *= scale;
  }
}

export function buildWorld(scene: THREE.Scene): WorldHandles {
  const disposables: Array<{ dispose(): void }> = [];
  const colliders: CylinderCollider[] = [];

  // Shared painterly textures
  const grassTex = createGrassTexture(18, 18);
  const stoneTex = createStoneTexture(1.5, 2.5);
  const floorStoneTex = createStoneTexture(5, 5);
  const barkTex = createBarkTexture(1, 2);
  const foliageTex = createFoliageTexture(2, 2);
  const pathTex = createPathTexture(2, 8.5); // lajotas quadradas no caminho de 5.2 x 22
  const runeTex = createRuneCircleTexture('#52f2ff', '#ffd966');
  const goldRuneTex = createRuneCircleTexture('#ffe066', '#52f2ff');
  const bannerTex = createBannerTexture();
  disposables.push(grassTex, stoneTex, floorStoneTex, barkTex, foliageTex, pathTex, runeTex, goldRuneTex, bannerTex);

  // Materials (flat shading = facetado low-poly estilo PS1/PS2)
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: new THREE.Color('#b4b4cc'),
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 1.0,
    flatShading: true,
  });
  const foliageMatA = new THREE.MeshStandardMaterial({
    map: foliageTex,
    color: new THREE.Color('#ffffff'),
    roughness: 0.95,
    flatShading: true,
  });
  const foliageMatB = new THREE.MeshStandardMaterial({
    map: foliageTex,
    color: new THREE.Color('#c4e2b4'),
    roughness: 0.95,
    flatShading: true,
  });
  const foliageMatGold = new THREE.MeshStandardMaterial({
    map: foliageTex,
    color: new THREE.Color('#9fe6d8'),
    roughness: 0.95,
    flatShading: true,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d9a845'),
    metalness: 0.55,
    roughness: 0.4,
    flatShading: true,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: bannerTex,
    roughness: 1.0,
    side: THREE.DoubleSide,
  });
  disposables.push(stoneMat, darkStoneMat, barkMat, foliageMatA, foliageMatB, foliageMatGold, goldMat, bannerMat);

  // ---------- 1. CÉU DE FIM DE TARDE COM NUVENS ESTILIZADAS ----------
  const skyGeo = new THREE.SphereGeometry(160, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(PALETTE.skyTop) },
      midColor: { value: new THREE.Color(PALETTE.skyMid) },
      horizonColor: { value: new THREE.Color(PALETTE.skyHorizon) },
      sunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78).normalize() },
      time: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform float time;
      varying vec3 vWorldPos;

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);

        // Degradê suave: dourado no horizonte -> azul limpo no alto
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.3, h));
        col = mix(col, topColor, smoothstep(0.25, 0.85, h));

        // Sol e halo quente
        float sunAmt = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.93, 0.72) * pow(sunAmt, 300.0) * 1.4;
        col += vec3(1.0, 0.85, 0.6) * pow(sunAmt, 8.0) * 0.28;

        // Nuvens fofas estilizadas (bordas definidas, sombra lilás embaixo), derivando devagar
        vec2 uv = dir.xz / (dir.y + 0.25);
        uv.x += time * 0.004;
        float n = sin(uv.x * 2.1 + sin(uv.y * 1.7) * 1.3) * 0.5
                + sin(uv.y * 2.9 - uv.x * 1.2 + 2.0) * 0.35
                + sin(uv.x * 5.3 + uv.y * 4.1) * 0.15;
        float cloudMask = smoothstep(0.06, 0.22, h) * (1.0 - smoothstep(0.55, 0.8, h));
        float cloud = smoothstep(0.42, 0.5, n) * cloudMask;
        float cloudShade = smoothstep(0.42, 0.7, n);
        vec3 cloudCol = mix(vec3(0.82, 0.78, 0.95), vec3(1.0, 0.98, 0.94), cloudShade);
        cloudCol += vec3(1.0, 0.8, 0.55) * pow(sunAmt, 4.0) * 0.25;
        col = mix(col, cloudCol, cloud * 0.92);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyDome);

  // Névoa azulada clara: dá profundidade e esconde o fim do mapa (e economiza render)
  scene.fog = new THREE.FogExp2(PALETTE.fog, 0.0105);

  // Luz ambiente: céu azul em cima, verde quente refletido do chão
  const hemi = new THREE.HemisphereLight('#a9d2ff', '#6f7d4c', 1.15);
  scene.add(hemi);

  // Sol de fim de tarde, dourado
  const sun = new THREE.DirectionalLight('#fff0d2', 2.3);
  sun.position.set(34, 42, -32);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 140;
  const sc = 42;
  sun.shadow.camera.left = -sc;
  sun.shadow.camera.right = sc;
  sun.shadow.camera.top = sc;
  sun.shadow.camera.bottom = -sc;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);

  // Contraluz azul-lilás suave (separa silhuetas do fundo)
  const backFill = new THREE.DirectionalLight('#a9b4ff', 0.55);
  backFill.position.set(-22, 18, 30);
  scene.add(backFill);

  // ---------- 2. SCULPTED TERRAIN ----------
  const terrainSize = 150;
  const terrainSegs = 96;
  const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  // Tons quase brancos: a cor vem da textura pixelada, o vertex color só dá variação
  const cGrass = new THREE.Color('#ffffff');
  const cLush = new THREE.Color('#c9e3bc');
  const cPath = new THREE.Color('#e6d2a8');
  const cHill = new THREE.Color('#9fb0b8');
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = getTerrainHeight(vx, vz);
    posAttr.setY(i, vy);

    // Blend subtle vertex tinting to add depth & painterly variety
    const n = (Math.sin(vx * 0.17) + Math.cos(vz * 0.15)) * 0.5;
    cTmp.copy(cGrass).lerp(cLush, smoothstep(-0.6, 0.7, n));

    // Dirt/golden warmth near path and spawn
    if (vz > -3 && vz < 23) {
      const pm = 1 - smoothstep(1.8, 4.5, Math.abs(vx));
      cTmp.lerp(cPath, pm * 0.55);
    }

    // Side trail hint leading toward secret chest
    const chestTrailDist = Math.abs(vz - (10 - (vx - 6) * 0.35));
    if (vx > 4 && vx < 24 && chestTrailDist < 4.5) {
      const tm = 1 - smoothstep(1.2, 3.8, chestTrailDist);
      cTmp.lerp(cPath, tm * 0.42);
    }

    // Darker mossy tint on high rim
    const hillMask = smoothstep(3.5, 13.0, vy);
    cTmp.lerp(cHill, hillMask * 0.65);

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    vertexColors: true,
    roughness: 1.0,
    metalness: 0.0,
    flatShading: true,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.receiveShadow = true;
  scene.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // Subtle paved walkway from spawn sanctuary to Guardian archway
  const pathGeo = new THREE.PlaneGeometry(5.2, 22);
  pathGeo.rotateX(-Math.PI / 2);
  const pathMat = new THREE.MeshStandardMaterial({
    map: pathTex,
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const pathMesh = new THREE.Mesh(pathGeo, pathMat);
  pathMesh.position.set(0, 0.04, 10.5);
  pathMesh.receiveShadow = true;
  scene.add(pathMesh);
  disposables.push(pathGeo, pathMat);

  // ---------- 3. ARENA DAS RUÍNAS (Boss Arena) ----------
  const arenaFloorGeo = new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS + 0.8, 0.24, 24);
  // Piso xadrez de lajotas (igual às cenas "Em Ação" do concept)
  const arenaTileTex = createPathTexture(7, 7);
  disposables.push(arenaTileTex);
  const arenaFloorMat = new THREE.MeshStandardMaterial({
    map: arenaTileTex,
    roughness: 0.95,
    metalness: 0.0,
  });
  const arenaFloor = new THREE.Mesh(arenaFloorGeo, arenaFloorMat);
  arenaFloor.position.set(ARENA_CENTER.x, 0.01, ARENA_CENTER.z);
  arenaFloor.receiveShadow = true;
  scene.add(arenaFloor);

  // Subtle carved rune inlay in the center of the boss arena
  const arenaRuneGeo = new THREE.PlaneGeometry(11.5, 11.5);
  arenaRuneGeo.rotateX(-Math.PI / 2);
  const arenaRuneMat = new THREE.MeshBasicMaterial({
    map: runeTex,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arenaRune = new THREE.Mesh(arenaRuneGeo, arenaRuneMat);
  arenaRune.position.set(ARENA_CENTER.x, 0.145, ARENA_CENTER.z);
  scene.add(arenaRune);

  // Estandartes que balançam com o vento (animados em update)
  const banners: Array<{ mesh: THREE.Mesh; phase: number }> = [];

  // Ring of ancient pillars around the arena (intact & broken)
  const pillarCount = 12;
  for (let i = 0; i < pillarCount; i++) {
    const angle = (i / pillarCount) * Math.PI * 2;
    // Leave clean wide opening facing south toward spawn path (angle near PI/2)
    if (Math.abs(Math.sin(angle) - 1) < 0.12 && Math.cos(angle) > -0.3) continue;
    const isEntrance = angle > Math.PI * 0.3 && angle < Math.PI * 0.7;
    if (isEntrance) continue;

    const px = ARENA_CENTER.x + Math.cos(angle) * (ARENA_RADIUS - 0.6);
    const pz = ARENA_CENTER.z + Math.sin(angle) * (ARENA_RADIUS - 0.6);
    const broken = i % 3 === 1;
    const height = broken ? 2.4 + (i % 2) * 1.1 : 6.4;

    const pGroup = new THREE.Group();
    pGroup.position.set(px, getTerrainHeight(px, pz), pz);

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 1.75), darkStoneMat);
    base.position.y = 0.32;
    base.castShadow = true;
    base.receiveShadow = true;
    pGroup.add(base);

    // Fuste quadrado de blocos empilhados (ruínas do concept são retas, não redondas)
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.25, height, 1.25), stoneMat);
    shaft.position.y = 0.65 + height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    pGroup.add(shaft);
    pGroup.rotation.y = -angle;

    if (!broken) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.55, 1.85), darkStoneMat);
      cap.position.y = 0.65 + height + 0.25;
      cap.castShadow = true;
      cap.receiveShadow = true;
      pGroup.add(cap);

      // Ameias no topo
      for (const [ox, oz] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.5), darkStoneMat);
        merlon.position.set(ox, 0.65 + height + 0.75, oz);
        merlon.castShadow = true;
        pGroup.add(merlon);
      }

      // Faixa rúnica ciano brilhante
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(1.32, 0.18, 1.32),
        new THREE.MeshBasicMaterial({ color: '#4ce8f0' }),
      );
      band.position.y = height - 0.6;
      pGroup.add(band);

      // Estandarte roxo com a espiral rúnica, virado para o centro da arena
      if (i % 2 === 0) {
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.2, 1, 4), bannerMat);
        banner.position.set(-0.64, height - 1.9, 0);
        banner.rotation.y = -Math.PI / 2;
        pGroup.add(banner);
        banners.push({ mesh: banner, phase: i * 1.3 });
      }
    } else {
      // Topo quebrado: pedaços desalinhados
      const chunk = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.7), stoneMat);
      chunk.position.set(0.2, 0.65 + height + 0.2, -0.15);
      chunk.rotation.set(0.15, 0.4, 0.1);
      chunk.castShadow = true;
      pGroup.add(chunk);
      const rubble = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.6), darkStoneMat);
      rubble.position.set(1.2, 0.22, 0.6);
      rubble.rotation.y = 0.6;
      rubble.castShadow = true;
      pGroup.add(rubble);
    }

    scene.add(pGroup);
    colliders.push({ x: px, z: pz, radius: 0.95 });
  }

  // ---------- 4. ARCO ANTIGO & TOCHAS (Sightline Framing) ----------
  const archGroup = new THREE.Group();
  archGroup.position.set(0, 0, -0.5);
  const archLeft = new THREE.Mesh(new THREE.BoxGeometry(1.8, 7.6, 1.8), stoneMat);
  archLeft.position.set(-4.2, 3.8, 0);
  archLeft.castShadow = true;
  archLeft.receiveShadow = true;
  archGroup.add(archLeft);
  const archRight = archLeft.clone();
  archRight.position.x = 4.2;
  archGroup.add(archRight);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(11.4, 1.5, 2.3), darkStoneMat);
  lintel.position.set(0, 8.1, 0);
  lintel.castShadow = true;
  lintel.receiveShadow = true;
  archGroup.add(lintel);
  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), new THREE.MeshStandardMaterial({
    color: '#4cf0ff',
    emissive: '#1ab8e8',
    emissiveIntensity: 1.4,
    roughness: 0.2,
  }));
  crest.position.set(0, 9.6, 0);
  archGroup.add(crest);
  scene.add(archGroup);
  colliders.push({ x: -4.2, z: -0.5, radius: 1.15 });
  colliders.push({ x: 4.2, z: -0.5, radius: 1.15 });

  // Animated torches along the path and archway
  const flames: Array<{ mesh: THREE.Mesh; light: THREE.PointLight; baseY: number; phase: number }> = [];
  const addTorch = (x: number, z: number, height = 2.6, intensity = 6.5) => {
    const y = getTerrainHeight(x, z);
    const tGroup = new THREE.Group();
    tGroup.position.set(x, y, z);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, height, 6), darkStoneMat);
    pole.position.y = height * 0.5;
    pole.castShadow = true;
    tGroup.add(pole);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.22, 0.35, 8), goldMat);
    bowl.position.y = height + 0.1;
    tGroup.add(bowl);

    const flameMat = new THREE.MeshBasicMaterial({ color: '#ffbb3b' });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 6), flameMat);
    flame.position.y = height + 0.52;
    tGroup.add(flame);

    const light = new THREE.PointLight('#ff9f33', intensity, 14, 1.7);
    light.position.set(0, height + 0.85, 0);
    tGroup.add(light);

    scene.add(tGroup);
    flames.push({ mesh: flame, light, baseY: height + 0.52, phase: Math.random() * Math.PI * 2 });
  };

  addTorch(-3.3, 1.2, 2.8, 8);
  addTorch(3.3, 1.2, 2.8, 8);
  addTorch(-3.6, 10.5, 2.3, 5.5);
  addTorch(3.6, 10.5, 2.3, 5.5);
  addTorch(-4.2, 19.5, 2.4, 6);
  addTorch(4.2, 19.5, 2.4, 6);
  // Warm breadcrumb torches guiding the eye toward the secret chest!
  addTorch(11.5, 9.2, 2.0, 5);
  addTorch(18.8, 6.2, 2.0, 5);

  // ---------- 5. ALTAR RÚNICO (Sanctuary / Checkpoint) ----------
  const altarY = getTerrainHeight(ALTAR_POSITION.x, ALTAR_POSITION.z);
  const altarGroup = new THREE.Group();
  altarGroup.position.set(ALTAR_POSITION.x, altarY, ALTAR_POSITION.z);

  const altarBase = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.6, 0.48, 12), stoneMat);
  altarBase.position.y = 0.24;
  altarBase.receiveShadow = true;
  altarBase.castShadow = true;
  altarGroup.add(altarBase);

  const altarRuneGeo = new THREE.PlaneGeometry(5.6, 5.6);
  altarRuneGeo.rotateX(-Math.PI / 2);
  const altarRuneMat = new THREE.MeshBasicMaterial({
    map: runeTex,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const altarRuneMesh = new THREE.Mesh(altarRuneGeo, altarRuneMat);
  altarRuneMesh.position.y = 0.5;
  altarGroup.add(altarRuneMesh);

  const altarCrystalMat = new THREE.MeshStandardMaterial({
    color: '#6df5ff',
    emissive: '#22c8ff',
    emissiveIntensity: 1.8,
    roughness: 0.15,
    metalness: 0.2,
  });
  const altarCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), altarCrystalMat);
  altarCrystal.position.y = 1.9;
  altarCrystal.castShadow = true;
  altarGroup.add(altarCrystal);

  const altarLight = new THREE.PointLight('#4cf0ff', 7.5, 13, 1.5);
  altarLight.position.set(0, 2.3, 0);
  altarGroup.add(altarLight);

  scene.add(altarGroup);
  colliders.push({ x: ALTAR_POSITION.x, z: ALTAR_POSITION.z, radius: 1.1 });

  // ---------- 6. RECANTO SECRETO COM BAÚ ANTIGO ----------
  const chestY = getTerrainHeight(CHEST_POSITION.x, CHEST_POSITION.z);
  const chestGroup = new THREE.Group();
  chestGroup.position.set(CHEST_POSITION.x, chestY, CHEST_POSITION.z);
  chestGroup.rotation.y = -Math.PI * 0.58;

  // Stone dais under chest
  const chestDais = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 0.35, 10), stoneMat);
  chestDais.position.y = 0.17;
  chestDais.receiveShadow = true;
  chestDais.castShadow = true;
  chestGroup.add(chestDais);

  const chestGlowRune = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 4.2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: goldRuneTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  chestGlowRune.position.y = 0.38;
  chestGroup.add(chestGlowRune);

  // Chest body (iconic Zelda wood/gold look!)
  const chestWoodMat = new THREE.MeshStandardMaterial({
    color: '#7d4a26',
    roughness: 0.72,
  });
  const chestBody = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.85, 1.15), chestWoodMat);
  chestBody.position.y = 0.78;
  chestBody.castShadow = true;
  chestBody.receiveShadow = true;
  chestGroup.add(chestBody);

  // Gold straps & lock clasp
  const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.12, 1.22), goldMat);
  chestTrim.position.y = 1.16;
  chestGroup.add(chestTrim);
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.12), goldMat);
  clasp.position.set(0, 1.05, 0.6);
  chestGroup.add(clasp);

  // Lid pivot at rear edge for opening animation
  const chestLidPivot = new THREE.Group();
  chestLidPivot.position.set(0, 1.2, -0.575);
  const chestLid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.575, 0.575, 1.78, 12, 1, false, 0, Math.PI),
    chestWoodMat,
  );
  chestLid.rotation.z = Math.PI / 2;
  chestLid.rotation.y = Math.PI / 2;
  chestLid.position.set(0, 0, 0.575);
  chestLid.castShadow = true;
  chestLidPivot.add(chestLid);
  chestGroup.add(chestLidPivot);

  // Golden treasure light beacon
  const chestBeamMat = new THREE.MeshBasicMaterial({
    color: '#ffe169',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const chestBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 1.1, 8, 12, 1, true), chestBeamMat);
  chestBeam.position.y = 4.2;
  chestGroup.add(chestBeam);

  const chestPointLight = new THREE.PointLight('#ffd452', 4.5, 11, 1.6);
  chestPointLight.position.set(0, 2.1, 0);
  chestGroup.add(chestPointLight);

  scene.add(chestGroup);
  colliders.push({ x: CHEST_POSITION.x, z: CHEST_POSITION.z, radius: 1.0 });

  // Ruined frame stones around chest alcove (Elden Ring discovery framing)
  for (const offset of [
    { dx: -3.8, dz: -2.2, h: 4.1 },
    { dx: 3.6, dz: -1.8, h: 3.2 },
    { dx: 0.5, dz: -4.2, h: 5.2 },
  ]) {
    const rx = CHEST_POSITION.x + offset.dx;
    const rz = CHEST_POSITION.z + offset.dz;
    const block = new THREE.Mesh(new THREE.BoxGeometry(1.5, offset.h, 1.5), stoneMat);
    block.position.set(rx, getTerrainHeight(rx, rz) + offset.h * 0.5 - 0.2, rz);
    block.rotation.y = (offset.dx + offset.dz) * 0.2;
    block.castShadow = true;
    block.receiveShadow = true;
    scene.add(block);
    colliders.push({ x: rx, z: rz, radius: 0.95 });
  }

  // ---------- 7. TORRE ANTIGA NO HORIZONTE (Adventure Landmark) ----------
  // Torre quadrada em ruínas com ameias (silhueta das torres do concept)
  const towerGroup = new THREE.Group();
  const tx = -26;
  const tz = -52;
  towerGroup.position.set(tx, getTerrainHeight(tx, tz) - 1.5, tz);
  towerGroup.rotation.y = 0.35;
  const towerTexMat = new THREE.MeshStandardMaterial({
    map: createStoneTexture(3, 8),
    roughness: 1.0,
    flatShading: true,
  });
  disposables.push(towerTexMat.map!, towerTexMat);
  const towerBase = new THREE.Mesh(new THREE.BoxGeometry(9, 24, 9), towerTexMat);
  towerBase.position.y = 12;
  towerGroup.add(towerBase);
  const towerCrown = new THREE.Mesh(new THREE.BoxGeometry(10.6, 2.2, 10.6), darkStoneMat);
  towerCrown.position.y = 25;
  towerGroup.add(towerCrown);
  // Ameias (uma faltando = ruína)
  for (let k = 0; k < 16; k++) {
    if (k === 5 || k === 6 || k === 11) continue;
    const side = Math.floor(k / 4);
    const t = (k % 4) / 3 - 0.5;
    const along = t * 9.2;
    const mx = side === 0 ? along : side === 1 ? 4.8 : side === 2 ? -along : -4.8;
    const mz = side === 0 ? -4.8 : side === 1 ? along : side === 2 ? 4.8 : -along;
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.8, 1.6), darkStoneMat);
    merlon.position.set(mx, 27, mz);
    towerGroup.add(merlon);
  }
  // Janelas em arco (escuras) e uma janela rúnica acesa
  const windowMat = new THREE.MeshBasicMaterial({ color: '#141630' });
  const windowGlowMat = new THREE.MeshBasicMaterial({ color: '#8a5cff' });
  for (const wy of [8, 15, 20]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.2), wy === 15 ? windowGlowMat : windowMat);
    win.position.set(0, wy, 4.55);
    towerGroup.add(win);
    const win2 = win.clone();
    win2.rotation.y = Math.PI / 2;
    win2.position.set(4.55, wy + 1.5, 0);
    towerGroup.add(win2);
  }
  const towerBeacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.2, 0),
    new THREE.MeshBasicMaterial({ color: '#6df5ff' }),
  );
  towerBeacon.position.y = 30.5;
  towerGroup.add(towerBeacon);
  scene.add(towerGroup);

  // ---------- 7b. MURALHAS COM ARCOS NO HORIZONTE (cenário do concept) ----------
  const ruinMat = new THREE.MeshStandardMaterial({
    map: createStoneTexture(1, 2),
    roughness: 1.0,
    flatShading: true,
  });
  disposables.push(ruinMat.map!, ruinMat);

  const addBox = (
    parent: THREE.Object3D,
    w: number, h: number, d: number,
    x: number, y: number, z: number,
    mat: THREE.Material = ruinMat,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  /** Muralha com N arcos em degraus (arco "pixelado"), com pedaços faltando. */
  const addArchWall = (x: number, z: number, jitter: number, arches: number, scale: number, seed: number) => {
    const g = new THREE.Group();
    g.position.set(x, getTerrainHeight(x, z) - 0.6, z);
    // Tangente ao vale: a muralha "abraça" a clareira em vez de apontar pra dentro
    g.rotation.y = Math.atan2(x, z) + jitter;
    g.scale.setScalar(scale);
    const rand = (() => {
      let s = seed;
      return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    })();
    const span = 3.2;
    const pier = 1.1;
    const pierH = 5.2;
    const total = arches * span + pier;
    const x0 = -total / 2;
    for (let a = 0; a <= arches; a++) {
      const px = x0 + a * span + pier / 2;
      const broken = rand() > 0.75;
      const ph = broken ? pierH * (0.45 + rand() * 0.3) : pierH;
      addBox(g, pier, ph, 1.2, px, ph / 2, 0);
      if (a === arches || broken) continue;
      // Arco em degraus: dois blocos de canto + verga
      const innerL = px + pier / 2;
      const innerW = span - pier;
      const cx = innerL + innerW / 2;
      addBox(g, 0.55, 0.55, 1.2, innerL + 0.27, pierH - 0.28, 0);
      addBox(g, 0.55, 0.55, 1.2, innerL + innerW - 0.27, pierH - 0.28, 0);
      addBox(g, innerW, 1.0, 1.2, cx, pierH + 0.5, 0);
      // Segundo andar parcialmente desmoronado
      if (rand() > 0.35) {
        const h2 = 1.2 + rand() * 1.6;
        addBox(g, span * (0.5 + rand() * 0.5), h2, 1.0, cx, pierH + 1.0 + h2 / 2, 0);
      }
    }
    // Entulho no pé da muralha
    for (let r = 0; r < 4; r++) {
      const s = 0.4 + rand() * 0.5;
      const rb = addBox(g, s, s * 0.7, s, x0 + rand() * total, s * 0.35, 1.0 + rand() * 1.2);
      rb.rotation.y = rand() * 3;
    }
    scene.add(g);
  };

  /** Torre quadrada pequena e quebrada (como as do fundo do concept). */
  const addRuinTower = (x: number, z: number, h: number, w: number) => {
    const g = new THREE.Group();
    g.position.set(x, getTerrainHeight(x, z) - 0.8, z);
    g.rotation.y = (x * 0.13 + z * 0.07) % Math.PI;
    addBox(g, w, h, w, 0, h / 2, 0);
    addBox(g, w * 0.45, h * 0.18, w * 0.3, w * 0.25, h + h * 0.09, -w * 0.35);
    addBox(g, w * 0.3, h * 0.1, w * 0.3, -w * 0.35, h + h * 0.05, w * 0.35);
    addBox(g, w * 0.35, w * 0.6, 0.15, 0, h * 0.62, w / 2 + 0.02, windowMat);
    scene.add(g);
  };

  addArchWall(-32, -40, 0.12, 4, 1.35, 11);
  addArchWall(36, -36, -0.1, 3, 1.4, 23);
  addArchWall(-51, 4, 0.08, 5, 1.5, 37);
  addArchWall(48, 22, -0.15, 3, 1.5, 41);
  addArchWall(6, -55, 0.05, 5, 1.6, 53);
  addArchWall(-30, 45, 0.1, 3, 1.4, 67);
  addRuinTower(-46, -22, 13, 4.2);
  addRuinTower(52, -6, 11, 3.8);
  addRuinTower(24, -50, 15, 4.6);
  addRuinTower(-44, 30, 10, 3.6);
  addRuinTower(40, 40, 12, 4.0);

  // ---------- 8. STYLIZED TREES & BOULDERS (Wind Sway!) ----------
  const canopies: Array<{ group: THREE.Group; phase: number }> = [];
  const createTree = (x: number, z: number, scale: number, goldTint = false) => {
    const y = getTerrainHeight(x, z);
    const tree = new THREE.Group();
    tree.position.set(x, y, z);

    const trunkH = 3.2 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32 * scale, 0.5 * scale, trunkH, 5),
      barkMat,
    );
    trunk.position.y = trunkH * 0.5 - 0.1;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);

    const crownGroup = new THREE.Group();
    crownGroup.position.y = trunkH;
    const leafMat = goldTint ? foliageMatGold : scale > 1.15 ? foliageMatA : foliageMatB;

    // Copa em "pufes" low-poly facetados (estilo Zelda 3DS)
    const puffs = [
      { x: 0, y: 1.1, z: 0, r: 2.05 },
      { x: -1.1, y: 0.55, z: 0.6, r: 1.45 },
      { x: 1.15, y: 0.45, z: -0.45, r: 1.38 },
      { x: 0.25, y: 0.75, z: 1.1, r: 1.25 },
      { x: -0.45, y: 2.1, z: -0.25, r: 1.3 },
    ];
    for (const p of puffs) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r * scale, 1), leafMat);
      puff.position.set(p.x * scale, p.y * scale, p.z * scale);
      puff.castShadow = true;
      puff.receiveShadow = true;
      crownGroup.add(puff);
    }

    tree.add(crownGroup);
    scene.add(tree);
    canopies.push({ group: crownGroup, phase: x * 0.37 + z * 0.23 });
    if (Math.hypot(x, z) < WORLD_PLAYABLE_RADIUS + 1.5) {
      colliders.push({ x, z, radius: 0.65 * scale });
    }
  };

  // Ring of lush Kokiri-inspired trees framing the glade without blocking sightlines
  const treeSpots: Array<[number, number, number, boolean?]> = [
    [-12, 22, 1.15],
    [-18, 15, 1.35],
    [-22, 6, 1.25],
    [-18, -3, 1.1],
    [-24, -12, 1.4],
    [-20, -24, 1.3],
    [-12, -33, 1.25],
    [0, -36, 1.45],
    [13, -33, 1.2],
    [22, -24, 1.35],
    [25, -13, 1.2],
    [17, 17, 1.25],
    [11, 25, 1.1],
    [-6, 29, 1.3],
    [32, 12, 1.4, true],
    [34, -2, 1.25, true],
    [30, 19, 1.2],
    [-14, 10, 0.92, true],
    [14, -4, 0.95, true],
    // Outer forest depth
    [-32, 22, 1.65],
    [-36, 4, 1.75],
    [-34, -22, 1.8],
    [36, -18, 1.75],
    [26, 29, 1.6],
    [-22, 33, 1.65],
  ];
  for (const [x, z, s, g] of treeSpots) {
    createTree(x, z, s, Boolean(g));
  }

  // Mossy boulders
  const boulderSpots: Array<[number, number, number]> = [
    [-9.5, 12.5, 1.2],
    [9.8, 15.2, 1.05],
    [-12.5, 2.5, 1.4],
    [17.2, -3.5, 1.3],
    [16.5, 12.5, 0.95],
    [-19.5, -17.5, 1.5],
  ];
  for (const [bx, bz, r] of boulderSpots) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), darkStoneMat);
    rock.position.set(bx, getTerrainHeight(bx, bz) + r * 0.45, bz);
    rock.rotation.set(bx * 0.3, bz * 0.5, 0.2);
    rock.scale.set(1.2, 0.78, 1.0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
    colliders.push({ x: bx, z: bz, radius: r * 0.95 });
  }

  // ---------- 9. FLOATING SUNLIT DUST MOTES / FAIRY SPARKLES ----------
  const moteCount = 120;
  const motePositions = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const rad = Math.random() * 34;
    const mx = Math.cos(angle) * rad;
    const mz = Math.sin(angle) * rad;
    motePositions[i * 3] = mx;
    motePositions[i * 3 + 1] = getTerrainHeight(mx, mz) + 0.8 + Math.random() * 6.5;
    motePositions[i * 3 + 2] = mz;
    motePhases[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  // Poeira dourada / faíscas de fada flutuando na luz
  const moteMat = new THREE.PointsMaterial({
    color: '#fff6c0',
    size: 0.1,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  scene.add(motes);
  disposables.push(moteGeo, moteMat);

  // ---------- 10. INTERACTABLES ----------
  const interactables: InteractableObject[] = [
    {
      id: 'altar',
      label: 'Descansar no Altar Rúnico',
      position: new THREE.Vector3(ALTAR_POSITION.x, altarY, ALTAR_POSITION.z),
      radius: 3.6,
      used: false,
    },
    {
      id: 'chest',
      label: 'Abrir Baú Antigo',
      position: new THREE.Vector3(CHEST_POSITION.x, chestY, CHEST_POSITION.z),
      radius: 3.3,
      used: false,
    },
  ];

  let chestOpening = false;
  let chestOpenProgress = 0;
  let altarPulse = 0;

  return {
    arenaCenter: ARENA_CENTER.clone(),
    arenaRadius: ARENA_RADIUS,
    spawnPoint: SPAWN_POINT.clone(),
    chestPosition: new THREE.Vector3(CHEST_POSITION.x, chestY, CHEST_POSITION.z),
    altarPosition: new THREE.Vector3(ALTAR_POSITION.x, altarY, ALTAR_POSITION.z),
    colliders,
    interactables,
    openChestVisual(): void {
      chestOpening = true;
      interactables[1].used = true;
    },
    pulseAltar(): void {
      altarPulse = 1.0;
    },
    update(dt: number, elapsed: number): void {
      // Arch crest & altar crystal gentle float
      crest.rotation.y = elapsed * 1.1;
      crest.position.y = 9.6 + Math.sin(elapsed * 2.1) * 0.2;

      altarCrystal.rotation.y = elapsed * 1.4;
      altarCrystal.rotation.x = Math.sin(elapsed * 0.9) * 0.12;
      altarCrystal.position.y = 1.9 + Math.sin(elapsed * 2.4) * 0.18;
      altarRuneMesh.rotation.z = elapsed * 0.28;

      if (altarPulse > 0) {
        altarPulse = Math.max(0, altarPulse - dt * 1.2);
        altarLight.intensity = 7.5 + altarPulse * 14;
        altarRuneMat.opacity = 0.82 + altarPulse * 0.18;
      } else {
        altarLight.intensity = 7.5 + Math.sin(elapsed * 3.0) * 1.2;
      }

      // Arena center rune slow glow
      arenaRune.rotation.z = -elapsed * 0.08;
      arenaRuneMat.opacity = 0.22 + Math.sin(elapsed * 1.4) * 0.08;

      // Distant tower beacon
      towerBeacon.rotation.y = elapsed * 0.9;

      // Nuvens derivando
      skyMat.uniforms.time.value = elapsed;

      // Estandartes balançando
      for (const b of banners) {
        const pos = b.mesh.geometry.attributes.position as THREE.BufferAttribute;
        for (let v = 0; v < pos.count; v++) {
          const yLocal = pos.getY(v); // +1.1 topo, -1.1 base
          const sway = (1.1 - yLocal) / 2.2;
          pos.setZ(v, Math.sin(elapsed * 2.2 + b.phase + yLocal * 1.5) * 0.12 * sway);
        }
        pos.needsUpdate = true;
      }

      // Torch flicker
      for (const f of flames) {
        const flick = Math.sin(elapsed * 14 + f.phase) * 0.12 + Math.cos(elapsed * 23 + f.phase * 1.7) * 0.07;
        f.mesh.scale.set(1 + flick * 0.5, 1 + flick * 1.2, 1 + flick * 0.5);
        f.mesh.position.y = f.baseY + flick * 0.08;
        f.light.intensity = 5.5 + flick * 7.5;
      }

      // Tree canopy wind sway
      for (const c of canopies) {
        c.group.rotation.z = Math.sin(elapsed * 1.05 + c.phase) * 0.032;
        c.group.rotation.x = Math.cos(elapsed * 0.85 + c.phase * 1.3) * 0.02;
      }

      // Chest lid opening & golden light column
      if (chestOpening && chestOpenProgress < 1) {
        chestOpenProgress = Math.min(1, chestOpenProgress + dt * 1.8);
        const eased = 1 - Math.pow(1 - chestOpenProgress, 3);
        chestLidPivot.rotation.x = -eased * (Math.PI * 0.62);
        chestBeamMat.opacity = Math.sin(eased * Math.PI) * 0.52 + (1 - eased) * 0.1;
        chestPointLight.intensity = 4.5 + Math.sin(eased * Math.PI) * 18;
      } else if (chestOpenProgress >= 1) {
        chestBeamMat.opacity = Math.max(0, chestBeamMat.opacity - dt * 0.45);
        chestPointLight.intensity = Math.max(1.5, chestPointLight.intensity - dt * 4);
      } else {
        chestGlowRune.rotation.z = elapsed * 0.5;
        chestPointLight.intensity = 4.2 + Math.sin(elapsed * 3.5) * 1.4;
      }

      // Floating sunlit motes drift
      const mp = moteGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const py = mp.getY(i) + Math.sin(elapsed * 1.2 + motePhases[i]) * dt * 0.25;
        const px = mp.getX(i) + Math.cos(elapsed * 0.65 + motePhases[i] * 1.5) * dt * 0.18;
        mp.setXY(i, px, py);
      }
      mp.needsUpdate = true;
    },
    dispose(): void {
      for (const d of disposables) d.dispose();
    },
  };
}
