import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, createBannerTexture, createGrassTexture, createRuneCircleTexture } from '../textures';
import { drawSpiral } from '../toy/toyTextures';

/**
 * Kit de peças do mundo, feito 100% em código, no mesmo espírito "brinquedo" dos personagens:
 * blocos arredondados, cores chapadas da paleta oficial, folhagem em "pufes" facetados.
 *
 * Peças estáticas (muros, chão, árvores...) não viram um Mesh cada: elas entram no
 * StaticBatcher, que junta tudo do mesmo material e da mesma região num único Mesh.
 * Isso mantém a fase leve (poucas chamadas de desenho) mesmo com milhares de pedrinhas.
 */

// ---------------------------------------------------------------------------
// Aleatório determinístico (a mesma fase sai sempre igual)
// ---------------------------------------------------------------------------
export type Rand = () => number;
export function seededRand(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const range = (r: Rand, a: number, b: number): number => a + (b - a) * r();
const pickOf = <T>(r: Rand, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];

// ---------------------------------------------------------------------------
// Texturas do kit (pequenas, 128 a 256 px)
// ---------------------------------------------------------------------------
function canvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Pinceladas suaves claras/escuras sobre branco: tingida pela cor do material, dá cara de pintado. */
function createPaintNoiseTexture(): THREE.CanvasTexture {
  const r = seededRand(11);
  return canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 70; i++) {
      const x = r() * s;
      const y = r() * s;
      const rad = 6 + r() * 18;
      const dark = r() > 0.5;
      ctx.fillStyle = dark ? 'rgba(60,50,90,0.07)' : 'rgba(255,255,255,0.35)';
      for (const ox of [-s, 0, s]) {
        for (const oy of [-s, 0, s]) {
          ctx.beginPath();
          ctx.ellipse(x + ox, y + oy, rad, rad * 0.6, r() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  });
}

/** Barranco: terra marrom com faixas e pedrinhas lavanda. */
function createCliffTexture(): THREE.CanvasTexture {
  const r = seededRand(23);
  return canvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#8a6a4a');
    g.addColorStop(1, '#6a4c3a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // Estratos horizontais
    for (let y = 0; y < s; y += 22 + Math.floor(r() * 10)) {
      ctx.fillStyle = r() > 0.5 ? 'rgba(255,220,180,0.10)' : 'rgba(40,20,30,0.12)';
      ctx.fillRect(0, y, s, 6 + r() * 8);
    }
    // Pedras incrustadas
    for (let i = 0; i < 26; i++) {
      const x = r() * s;
      const y = r() * s;
      const w = 10 + r() * 22;
      const h = 7 + r() * 12;
      ctx.fillStyle = pickOf(r, ['#a59cc0', '#8f88ad', '#b8b0cf', '#7d7699']);
      for (const ox of [-s, 0, s]) {
        ctx.beginPath();
        ctx.roundRect(x + ox - w / 2, y - h / 2, w, h, 4);
        ctx.fill();
      }
    }
  });
}

/** Água do mar visto de cima: azul com reflexos claros. */
function createWaterTexture(): THREE.CanvasTexture {
  const r = seededRand(5);
  return canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#3591d6';
    ctx.fillRect(0, 0, s, s);
    // Manchas suaves de profundidade
    for (let i = 0; i < 14; i++) {
      const x = r() * s;
      const y = r() * s;
      const rad = 30 + r() * 50;
      for (const ox of [-s, 0, s]) {
        for (const oy of [-s, 0, s]) {
          const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
          g.addColorStop(0, r() > 0.5 ? 'rgba(90,190,240,0.35)' : 'rgba(30,100,190,0.3)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
        }
      }
    }
    // Poucos reflexos claros
    for (let i = 0; i < 16; i++) {
      const x = r() * s;
      const y = r() * s;
      const w = 6 + r() * 14;
      ctx.strokeStyle = 'rgba(200,240,255,0.35)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (const ox of [-s, 0, s]) {
        for (const oy of [-s, 0, s]) {
          ctx.beginPath();
          ctx.moveTo(x + ox - w, y + oy);
          ctx.quadraticCurveTo(x + ox, y + oy - 3, x + ox + w, y + oy);
          ctx.stroke();
        }
      }
    }
  });
}

/** Relevo da espiral rúnica entalhado numa placa de pedra lavanda. */
function createEmblemTexture(): THREE.CanvasTexture {
  return canvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#a79fc4';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#968db6';
    ctx.beginPath();
    ctx.roundRect(8, 8, s - 16, s - 16, 14);
    ctx.fill();
    ctx.lineWidth = 11;
    drawSpiral(ctx, s / 2, s / 2, s * 0.32, '#2aa7a4');
  });
}

/** Mural do santuário: o mago da capa em espiral diante de um círculo de luz e as ilhas. */
function createMuralTexture(): THREE.CanvasTexture {
  const tex = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#b3abd0';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#9d94bf';
    ctx.beginPath();
    ctx.roundRect(10, 10, s - 20, s - 20, 18);
    ctx.fill();
    // Círculo de luz
    ctx.strokeStyle = '#5fe0d6';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(s * 0.64, s * 0.36, s * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(s * 0.64, s * 0.36, s * 0.1, 0, Math.PI * 2);
    ctx.stroke();
    // Mago (silhueta chibi)
    ctx.fillStyle = '#4a3f78';
    ctx.beginPath();
    ctx.arc(s * 0.32, s * 0.4, s * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f8f93';
    ctx.beginPath();
    ctx.moveTo(s * 0.25, s * 0.47);
    ctx.lineTo(s * 0.39, s * 0.47);
    ctx.lineTo(s * 0.43, s * 0.66);
    ctx.lineTo(s * 0.21, s * 0.66);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4a3f78';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.37, s * 0.5);
    ctx.lineTo(s * 0.5, s * 0.4);
    ctx.stroke();
    // Ilhas e caminho pontilhado
    ctx.fillStyle = '#5c9e58';
    for (const [x, y, rr] of [
      [0.2, 0.82, 0.06],
      [0.42, 0.8, 0.05],
      [0.62, 0.84, 0.055],
      [0.84, 0.78, 0.05],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(s * x, s * y, s * rr * 1.4, s * rr * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#efe3c2';
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(s * (0.24 + i * 0.07), s * (0.74 - Math.sin(i * 0.7) * 0.03), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#8a5cc8';
    ctx.fillRect(s * 0.82, s * 0.62, s * 0.04, s * 0.13);
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Barreira da porta rúnica: roxo com espiral clara, para ser desenhada com brilho aditivo. */
function createRuneDoorTexture(): THREE.CanvasTexture {
  const tex = canvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, 'rgba(160,80,255,0.15)');
    g.addColorStop(0.5, 'rgba(150,70,240,0.65)');
    g.addColorStop(1, 'rgba(120,50,220,0.9)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.lineWidth = 12;
    drawSpiral(ctx, s / 2, s * 0.55, s * 0.28, '#f0d8ff');
    ctx.strokeStyle = 'rgba(240,210,255,0.7)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo((i + 0.5) * (s / 6), s);
      ctx.lineTo((i + 0.5) * (s / 6) + (i % 2 ? 10 : -10), s * 0.15);
      ctx.stroke();
    }
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// ---------------------------------------------------------------------------
// Materiais do kit
// ---------------------------------------------------------------------------
export const MAT_KEYS = [
  'grass',
  'cliff',
  'stone0',
  'stone1',
  'stone2',
  'stone3',
  'tileCream',
  'tileLav',
  'tileRose',
  'moss',
  'mossLight',
  'leaf0',
  'leaf1',
  'leaf2',
  'leaf3',
  'grassBlade',
  'grassBladeDark',
  'bark',
  'wood',
  'woodDark',
  'iron',
  'gold',
  'rock0',
  'rock1',
  'petalW',
  'petalL',
  'petalP',
  'flowerCore',
  'emblem',
  'mural',
  'clay',
] as const;
export type MatKey = (typeof MAT_KEYS)[number];

export class KitMaterials {
  public readonly mats = {} as Record<MatKey, THREE.Material>;
  public readonly water: THREE.MeshStandardMaterial;
  public readonly waterTex: THREE.CanvasTexture;
  public readonly bannerTex: THREE.CanvasTexture;
  public readonly runeTex: THREE.CanvasTexture;
  public readonly doorTex: THREE.CanvasTexture;
  private readonly owned: Array<{ dispose(): void }> = [];

  constructor() {
    const noise = this.own(createPaintNoiseTexture());
    const grassTex = this.own(createGrassTexture(1, 1));
    const cliffTex = this.own(createCliffTexture());
    const emblemTex = this.own(createEmblemTexture());
    const muralTex = this.own(createMuralTexture());
    this.waterTex = this.own(createWaterTexture());
    this.bannerTex = this.own(createBannerTexture());
    this.runeTex = this.own(createRuneCircleTexture('#5ef6ff', '#ffe066'));
    this.doorTex = this.own(createRuneDoorTexture());

    const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
      this.own(new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...extra }));
    const painted = (color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
      std(color, { map: noise, ...extra });
    const leaf = (color: string): THREE.MeshStandardMaterial => std(color, { flatShading: true, roughness: 0.9 });

    const m = this.mats;
    m.grass = std('#ffffff', { map: grassTex, roughness: 0.95 });
    m.cliff = std('#ffffff', { map: cliffTex, roughness: 0.95 });
    // Pedra das ruínas: lavanda quente, quatro tons para os blocos não ficarem iguais
    m.stone0 = painted('#bdb3d6');
    m.stone1 = painted('#aaa0c8');
    m.stone2 = painted('#9a90bb');
    m.stone3 = painted('#c9bfde');
    // Lajotas do piso: creme, lavanda e rosado (como na cena do concept)
    m.tileCream = painted('#e9d6b4');
    m.tileLav = painted('#b9a9d2');
    m.tileRose = painted('#dcb7ad');
    m.moss = painted(PALETTE.moss, { roughness: 0.95 });
    m.mossLight = painted('#86c650', { roughness: 0.95 });
    m.leaf0 = leaf('#3f9a45');
    m.leaf1 = leaf('#52b04c');
    m.leaf2 = leaf('#2f7f3f');
    m.leaf3 = leaf('#6cc25a');
    m.grassBlade = std('#5fb94a', { roughness: 0.9 });
    m.grassBladeDark = std('#3f9a3e', { roughness: 0.9 });
    m.bark = painted('#7a5230');
    m.wood = painted('#9a6a3a');
    m.woodDark = painted('#6a4424');
    m.iron = std('#4a4660', { roughness: 0.6, metalness: 0.3 });
    m.gold = std(PALETTE.gold, { roughness: 0.32, metalness: 0.6 });
    m.rock0 = std('#a39cc0', { flatShading: true });
    m.rock1 = std('#8d86ab', { flatShading: true });
    m.petalW = std('#fbf6ff', { roughness: 0.7 });
    m.petalL = std('#c8b4f0', { roughness: 0.7 });
    m.petalP = std('#f3b6cf', { roughness: 0.7 });
    m.flowerCore = std('#ffe9a0', { roughness: 0.7 });
    m.emblem = std('#ffffff', { map: emblemTex, polygonOffset: true, polygonOffsetFactor: -2 });
    m.mural = std('#ffffff', { map: muralTex, polygonOffset: true, polygonOffsetFactor: -2 });
    m.clay = painted('#c27a52');

    this.water = std('#ffffff', { map: this.waterTex, roughness: 0.35, metalness: 0.05 });
  }

  private own<T extends { dispose(): void }>(x: T): T {
    this.owned.push(x);
    return x;
  }

  public dispose(): void {
    for (const o of this.owned) o.dispose();
  }
}

// ---------------------------------------------------------------------------
// StaticBatcher: junta geometria estática por material e por pedaço da fase
// ---------------------------------------------------------------------------
interface Bucket {
  mat: MatKey;
  geos: THREE.BufferGeometry[];
  cast: boolean;
}

export class StaticBatcher {
  private readonly buckets = new Map<string, Bucket>();
  private readonly tmp = new THREE.Object3D();

  /** chunk: tamanho (em metros) de cada pedaço; pedaços fora da tela são descartados pelo Three. */
  constructor(private readonly chunk = 20) {}

  /**
   * Adiciona uma geometria já posicionada (a geometria passa a ser do batcher).
   * As peças são agrupadas por material, região e por ter ou não índice.
   */
  public addGeo(geo: THREE.BufferGeometry, mat: MatKey, cast = true): void {
    geo.computeBoundingBox();
    const c = new THREE.Vector3();
    geo.boundingBox!.getCenter(c);
    const key = `${mat}|${Math.floor(c.x / this.chunk)},${Math.floor(c.z / this.chunk)}|${geo.index ? 'i' : 'n'}|${cast ? 1 : 0}`;
    let b = this.buckets.get(key);
    if (!b) {
      b = { mat, geos: [], cast };
      this.buckets.set(key, b);
    }
    b.geos.push(geo);
  }

  /** Posiciona e adiciona. rot em radianos (X, Y, Z), escala opcional. */
  public add(
    geo: THREE.BufferGeometry,
    mat: MatKey,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    cast = true,
  ): void {
    const t = this.tmp;
    t.position.set(x, y, z);
    t.rotation.set(rx, ry, rz);
    t.scale.set(sx, sy, sz);
    t.updateMatrix();
    geo.applyMatrix4(t.matrix);
    this.addGeo(geo, mat, cast);
  }

  public build(materials: KitMaterials): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const b of this.buckets.values()) {
      const merged = mergeGeometries(b.geos, false);
      for (const gg of b.geos) gg.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, materials.mats[b.mat]);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      meshes.push(mesh);
    }
    this.buckets.clear();
    return meshes;
  }
}

// ---------------------------------------------------------------------------
// Geometrias base
// ---------------------------------------------------------------------------
export const rbox = (w: number, h: number, d: number, radius = 0.08): THREE.BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, 1, Math.min(radius, w * 0.45, h * 0.45, d * 0.45));
const puff = (r: number, detail = 1): THREE.BufferGeometry => new THREE.IcosahedronGeometry(r, detail);

/** Quadrado horizontal com UV em coordenadas de mundo (para a grama emendar entre células). */
export function groundQuad(x0: number, z0: number, x1: number, z1: number, y: number, uvScale: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = [x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0];
  const uv = [x0 / uvScale, -z0 / uvScale, x0 / uvScale, -z1 / uvScale, x1 / uvScale, -z1 / uvScale, x1 / uvScale, -z0 / uvScale];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/**
 * Face vertical de barranco ao longo da borda de uma célula.
 * (ax, az) -> (bx, bz) é a borda; a normal aponta para fora (lado direito ao andar de a para b).
 */
export function cliffFace(ax: number, az: number, bx: number, bz: number, yTop: number, yBottom: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const len = Math.hypot(bx - ax, bz - az);
  const nx = (bz - az) / len;
  const nz = -(bx - ax) / len;
  const u0 = (ax + az) / 4;
  const u1 = u0 + len / 4;
  const pos = [ax, yTop, az, ax, yBottom, az, bx, yBottom, bz, bx, yTop, bz];
  const uv = [u0, yTop / 4, u0, yBottom / 4, u1, yBottom / 4, u1, yTop / 4];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // Com esta ordem a face fica de frente para (nx, nz)
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

// ---------------------------------------------------------------------------
// Peças estáticas
// ---------------------------------------------------------------------------
const STONES: MatKey[] = ['stone0', 'stone1', 'stone2', 'stone3'];
const LEAVES: MatKey[] = ['leaf0', 'leaf1', 'leaf2'];

/** Lajotas de pedra de uma célula de piso. */
export function floorTiles(b: StaticBatcher, r: Rand, x: number, z: number, size: number): void {
  if (r() < 0.35) {
    // Uma lajota grande creme
    if (r() < 0.05) return;
    const s = size * 0.97;
    b.add(rbox(s, 0.14, s, 0.05), 'tileCream', x, 0.04, z, 0, range(r, -0.03, 0.03), 0, 1, 1, 1, false);
    return;
  }
  const half = size / 2;
  for (const ox of [-0.5, 0.5]) {
    for (const oz of [-0.5, 0.5]) {
      if (r() < 0.04) continue;
      const s = half * range(r, 0.93, 0.97);
      const mat = r() < 0.55 ? 'tileLav' : r() < 0.75 ? 'tileCream' : 'tileRose';
      b.add(rbox(s, 0.14, s, 0.05), mat, x + ox * half, range(r, 0.02, 0.05), z + oz * half, 0, range(r, -0.05, 0.05), 0, 1, 1, 1, false);
    }
  }
}

/** Trilha: algumas lajotas soltas na grama. */
export function trailStones(b: StaticBatcher, r: Rand, x: number, z: number, size: number): void {
  const n = 2 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const s = range(r, 0.55, 0.85);
    b.add(
      rbox(s, 0.12, s * range(r, 0.8, 1.1), 0.05),
      r() < 0.5 ? 'tileCream' : 'tileLav',
      x + range(r, -0.5, 0.5) * size * 0.7,
      0.02,
      z + range(r, -0.5, 0.5) * size * 0.7,
      0,
      r() * Math.PI,
      0,
      1,
      1,
      1,
      false,
    );
  }
}

/** Tufinho de grama: folhas pontudas abertas em leque. */
export function grassTuft(b: StaticBatcher, r: Rand, x: number, z: number): void {
  const n = 4 + Math.floor(r() * 3);
  const mat: MatKey = r() < 0.6 ? 'grassBlade' : 'grassBladeDark';
  const h = range(r, 0.28, 0.45);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r();
    const blade = new THREE.ConeGeometry(0.055, h, 4);
    blade.translate(0, h / 2, 0);
    b.add(blade, mat, x + Math.cos(a) * 0.05, 0, z + Math.sin(a) * 0.05, Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45, 1, 1, 1, false);
  }
}

/** Planta de folhas largas (perto de muros e caminhos). */
export function leafyPlant(b: StaticBatcher, r: Rand, x: number, z: number, scale = 1): void {
  const n = 5 + Math.floor(r() * 3);
  const mat = pickOf(r, ['leaf1', 'leaf3', 'leaf0'] as const);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.4;
    const leafGeo = new THREE.SphereGeometry(1, 6, 4);
    leafGeo.scale(0.11 * scale, 0.03 * scale, 0.3 * scale);
    leafGeo.translate(0, 0, 0.26 * scale);
    b.add(leafGeo, mat, x, 0.12 * scale, z, -0.55, a, 0, 1, 1, 1, false);
  }
}

/** Florzinha: cinco pétalas em volta de um miolo claro. */
export function flower(b: StaticBatcher, r: Rand, x: number, z: number): void {
  const petal = pickOf(r, ['petalW', 'petalW', 'petalL', 'petalP'] as const);
  const y = range(r, 0.12, 0.2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const p = new THREE.SphereGeometry(0.055, 6, 4);
    p.scale(1, 0.5, 1);
    b.add(p, petal, x + Math.cos(a) * 0.06, y, z + Math.sin(a) * 0.06, 0, 0, 0, 1, 1, 1, false);
  }
  b.add(new THREE.SphereGeometry(0.04, 6, 4), 'flowerCore', x, y + 0.02, z, 0, 0, 0, 1, 1, 1, false);
}

export interface WallOpts {
  /** Lados abertos (sem muro vizinho): n = -Z, s = +Z, e = +X, w = -X. */
  open: { n: boolean; s: boolean; e: boolean; w: boolean };
  height: number;
  /** Corre no eixo X (true) ou Z (false): define como os blocos se dividem. */
  alongX: boolean;
  emblem: boolean;
}

/** Célula de muro de ruína: fiadas de blocos arredondados, ameias, musgo e às vezes a espiral. */
export function wallCell(b: StaticBatcher, r: Rand, x: number, z: number, size: number, o: WallOpts): void {
  // Núcleo (fecha frestas entre blocos)
  b.add(rbox(size * 0.9, o.height - 0.1, size * 0.9, 0.05), 'stone2', x, (o.height - 0.1) / 2, z);
  // Fiadas de blocos
  let y = 0;
  let row = 0;
  while (y < o.height - 0.05) {
    const rowH = Math.min(o.height - y, range(r, 0.45, 0.62));
    let u = -size / 2;
    const offset = row % 2 ? range(r, 0.3, 0.6) : 0;
    let first = true;
    while (u < size / 2 - 0.05) {
      let w = first && offset > 0 ? offset : range(r, 0.6, 1.05);
      first = false;
      w = Math.min(w, size / 2 - u);
      const cu = u + w / 2;
      const depth = size * range(r, 0.96, 1.02);
      const bx = o.alongX ? x + cu : x + range(r, -0.03, 0.03);
      const bz = o.alongX ? z + range(r, -0.03, 0.03) : z + cu;
      const geo = o.alongX ? rbox(w - 0.04, rowH - 0.04, depth, 0.09) : rbox(depth, rowH - 0.04, w - 0.04, 0.09);
      b.add(geo, pickOf(r, STONES), bx, y + rowH / 2, bz, 0, 0, range(r, -0.02, 0.02));
      u += w;
    }
    y += rowH;
    row++;
  }
  const top = o.height;
  // Ameias em algumas células
  if (r() < 0.5) {
    for (const u of [-0.5, 0.5]) {
      if (r() < 0.35) continue;
      const mx = o.alongX ? x + u * size * 0.5 : x;
      const mz = o.alongX ? z : z + u * size * 0.5;
      b.add(rbox(0.7, 0.45, 0.7, 0.1), pickOf(r, STONES), mx, top + 0.2, mz, 0, range(r, -0.1, 0.1), 0);
    }
  }
  // Musgo no topo e escorrendo pela face visível
  // (manchas pequenas e irregulares, não uma placa inteira)
  if (r() < 0.7) {
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const pr = range(r, 0.22, 0.42);
      const patch = new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      b.add(patch, r() < 0.6 ? 'moss' : 'mossLight', x + range(r, -0.6, 0.6), top - 0.02, z + range(r, -0.6, 0.6), 0, r() * 6, 0, pr * range(r, 1, 1.6), 0.12, pr);
    }
    if (o.open.s && r() < 0.55) {
      const dh = range(r, 0.3, 0.8);
      const dx = x + range(r, -0.6, 0.6);
      b.add(rbox(range(r, 0.22, 0.45), dh, 0.08, 0.04), 'moss', dx, top - dh / 2, z + size / 2 + 0.03);
      b.add(new THREE.SphereGeometry(0.12, 6, 4), 'moss', dx, top - dh, z + size / 2 + 0.05, 0, 0, 0, 1.2, 1, 0.6);
    }
  }
  // Espiral rúnica entalhada na face voltada para a câmera (sul)
  if (o.emblem && o.open.s) {
    b.add(rbox(1.05, 1.05, 0.1, 0.06), 'stone3', x, Math.min(1.25, top - 0.7), z + size / 2 + 0.03);
    b.add(new THREE.PlaneGeometry(0.86, 0.86), 'emblem', x, Math.min(1.25, top - 0.7), z + size / 2 + 0.09, 0, 0, 0, 1, 1, 1, false);
  }
}

/** Pilar de ruína com tambores levemente tortos; alguns quebrados. */
export function pillar(b: StaticBatcher, r: Rand, x: number, z: number): void {
  b.add(rbox(1.15, 0.4, 1.15, 0.08), 'stone1', x, 0.2, z, 0, range(r, -0.1, 0.1), 0);
  const broken = r() < 0.3;
  const drums = broken ? 2 : 3;
  let y = 0.4;
  for (let i = 0; i < drums; i++) {
    const h = range(r, 0.7, 0.85);
    const geo = new THREE.CylinderGeometry(0.4, 0.42, h, 10);
    b.add(geo, pickOf(r, STONES), x + range(r, -0.03, 0.03), y + h / 2, z + range(r, -0.03, 0.03), range(r, -0.03, 0.03), r(), range(r, -0.03, 0.03));
    y += h;
  }
  if (broken) {
    b.add(new THREE.DodecahedronGeometry(0.35, 0), 'stone2', x + 0.7, 0.25, z + 0.3, r(), r(), r());
  } else {
    b.add(rbox(1.05, 0.32, 1.05, 0.08), 'stone3', x, y + 0.16, z, 0, range(r, -0.1, 0.1), 0);
    y += 0.32;
  }
  b.add(rbox(0.8, 0.1, 0.8, 0.04), 'moss', x, y + 0.02, z, 0, r(), 0);
}

/** Viga do arco por cima de uma célula de passagem; keystone na emenda de dois arcos. */
export function archTop(b: StaticBatcher, r: Rand, x: number, z: number, size: number, alongX: boolean, keystone: boolean): void {
  const y = 3.0;
  const geo = alongX ? rbox(size, 0.62, size * 0.85, 0.1) : rbox(size * 0.85, 0.62, size, 0.1);
  b.add(geo, 'stone1', x, y + 0.31, z);
  b.add(alongX ? rbox(size * 0.9, 0.12, size * 0.6, 0.05) : rbox(size * 0.6, 0.12, size * 0.9, 0.05), 'moss', x, y + 0.66, z);
  if (keystone) {
    const kx = alongX ? x + size / 2 : x;
    const kz = alongX ? z : z + size / 2;
    b.add(rbox(0.7, 0.95, size * 0.95, 0.1), 'stone3', kx, y + 0.3, kz);
    b.add(new THREE.PlaneGeometry(0.5, 0.5), 'emblem', kx, y + 0.3, kz + size * 0.48, 0, 0, 0, 1, 1, 1, false);
  }
  void r;
}

/** Árvore de "pufes" facetados. */
export function tree(b: StaticBatcher, r: Rand, x: number, z: number, scale = 1, groundY = 0): void {
  const s = scale * range(r, 0.85, 1.15);
  const h = 1.5 * s;
  b.add(new THREE.CylinderGeometry(0.2 * s, 0.32 * s, h, 8), 'bark', x, groundY + h / 2, z, range(r, -0.06, 0.06), 0, range(r, -0.06, 0.06));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + r();
    const root = new THREE.ConeGeometry(0.14 * s, 0.6 * s, 5);
    b.add(root, 'bark', x + Math.cos(a) * 0.25 * s, groundY + 0.12, z + Math.sin(a) * 0.25 * s, Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1);
  }
  const n = 5 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = i === 0 ? 0 : range(r, 0.5, 0.95) * s;
    const rr = (i === 0 ? 1.15 : range(r, 0.7, 0.95)) * s;
    const py = groundY + h + (i === 0 ? 0.9 * s : range(r, 0.35, 1.25) * s);
    const mat: MatKey = py > groundY + h + 1.0 * s ? (r() < 0.5 ? 'leaf1' : 'leaf3') : pickOf(r, LEAVES);
    b.add(puff(rr), mat, x + Math.cos(a) * d, py, z + Math.sin(a) * d, r(), r(), 0);
  }
}

export function bush(b: StaticBatcher, r: Rand, x: number, z: number, groundY = 0): void {
  const n = 3 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const rr = range(r, 0.42, 0.62);
    b.add(puff(rr), pickOf(r, LEAVES), x + range(r, -0.45, 0.45), groundY + rr * 0.75, z + range(r, -0.45, 0.45), r(), r(), 0);
  }
}

export function rock(b: StaticBatcher, r: Rand, x: number, z: number): void {
  const n = 2 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const rr = range(r, 0.35, 0.75) * (i === 0 ? 1.2 : 0.8);
    b.add(new THREE.DodecahedronGeometry(rr, 0), r() < 0.5 ? 'rock0' : 'rock1', x + range(r, -0.4, 0.4), rr * 0.55, z + range(r, -0.4, 0.4), r(), r(), r(), 1, range(r, 0.7, 0.9), 1);
  }
  if (r() < 0.6) b.add(rbox(0.6, 0.08, 0.5, 0.03), 'moss', x, 0.75, z, 0, r(), 0.1);
}

export function barrel(b: StaticBatcher, r: Rand, x: number, z: number): void {
  const geo = new THREE.CylinderGeometry(0.38, 0.38, 0.85, 12);
  b.add(geo, 'wood', x, 0.43, z, 0, r(), 0);
  for (const y of [0.18, 0.68]) {
    b.add(new THREE.TorusGeometry(0.39, 0.035, 5, 14), 'iron', x, y, z, Math.PI / 2, 0, 0);
  }
  b.add(new THREE.CylinderGeometry(0.33, 0.33, 0.04, 12), 'woodDark', x, 0.86, z);
}

export function vase(b: StaticBatcher, r: Rand, x: number, z: number): void {
  const body = new THREE.SphereGeometry(0.34, 10, 8);
  b.add(body, 'clay', x, 0.32, z, 0, r(), 0, 1, 0.9, 1);
  b.add(new THREE.CylinderGeometry(0.15, 0.2, 0.22, 10), 'clay', x, 0.68, z);
  b.add(new THREE.TorusGeometry(0.16, 0.04, 5, 12), 'clay', x, 0.79, z, Math.PI / 2, 0, 0);
}

/** Pedestal e bacia da tocha (a chama é dinâmica, veja Torch). */
export function torchBase(b: StaticBatcher, r: Rand, x: number, z: number): void {
  b.add(rbox(0.8, 0.95, 0.8, 0.1), pickOf(r, STONES), x, 0.48, z, 0, range(r, -0.15, 0.15), 0);
  b.add(rbox(0.95, 0.16, 0.95, 0.06), 'stone3', x, 1.0, z);
  b.add(new THREE.CylinderGeometry(0.42, 0.26, 0.34, 10), 'iron', x, 1.24, z);
  b.add(new THREE.TorusGeometry(0.42, 0.05, 5, 14), 'iron', x, 1.41, z, Math.PI / 2, 0, 0);
}

/** Mastro do estandarte (o pano é dinâmico). */
export function bannerPole(b: StaticBatcher, x: number, z: number): void {
  b.add(new THREE.CylinderGeometry(0.09, 0.11, 3.6, 8), 'wood', x, 1.8, z);
  b.add(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 8), 'wood', x, 3.35, z + 0.02, 0, 0, Math.PI / 2);
  b.add(new THREE.SphereGeometry(0.11, 8, 6), 'gold', x, 3.68, z);
  b.add(rbox(0.5, 0.25, 0.5, 0.06), 'stone1', x, 0.12, z);
}

/** Pedestal do altar (o cristal e o círculo são dinâmicos). */
export function altarBase(b: StaticBatcher, x: number, z: number): void {
  b.add(rbox(2.2, 0.22, 2.2, 0.08), 'stone1', x, 0.11, z);
  b.add(rbox(1.5, 0.22, 1.5, 0.08), 'stone3', x, 0.33, z);
  b.add(new THREE.CylinderGeometry(0.42, 0.52, 0.95, 8), 'stone0', x, 0.9, z);
  b.add(rbox(0.95, 0.16, 0.95, 0.05), 'stone3', x, 1.42, z);
  b.add(new THREE.PlaneGeometry(0.6, 0.6), 'emblem', x, 0.95, z + 0.47, 0, 0, 0, 1, 1, 1, false);
}

/** Pedra de inscrição em pé, com a espiral e musgo no topo. */
export function loreStone(b: StaticBatcher, x: number, z: number): void {
  b.add(rbox(1.3, 1.7, 0.45, 0.14), 'stone0', x, 0.85, z, 0, 0, 0.03);
  b.add(rbox(1.5, 0.22, 0.7, 0.08), 'stone2', x, 0.11, z);
  b.add(new THREE.PlaneGeometry(0.85, 0.85), 'emblem', x, 1.0, z + 0.235, 0, 0, 0.03, 1, 1, 1, false);
  b.add(rbox(0.9, 0.12, 0.4, 0.05), 'moss', x - 0.1, 1.72, z, 0, 0, 0.05);
}

/** Mural encostado no muro norte da célula. */
export function muralPanel(b: StaticBatcher, x: number, z: number, size: number): void {
  const zz = z - size / 2 + 0.25;
  b.add(rbox(2.4, 2.4, 0.3, 0.1), 'stone3', x, 1.45, zz);
  b.add(new THREE.PlaneGeometry(2.1, 2.1), 'mural', x, 1.45, zz + 0.16, 0, 0, 0, 1, 1, 1, false);
}

/** Barranco com borda de grama, pedras salientes e degrau de terra. */
export function cliffEdge(
  b: StaticBatcher,
  r: Rand,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  yTop: number,
  yBottom: number,
): void {
  b.addGeo(cliffFace(ax, az, bx, bz, yTop, yBottom), 'cliff', false);
  const len = Math.hypot(bx - ax, bz - az);
  const nx = (bz - az) / len;
  const nz = -(bx - ax) / len;
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
  // Borda de grama que sobra um pouco para fora
  const lip = alongX ? rbox(len + 0.1, 0.22, 0.34, 0.08) : rbox(0.34, 0.22, len + 0.1, 0.08);
  b.add(lip, 'mossLight', mx + nx * 0.08, yTop - 0.05, mz + nz * 0.08, 0, 0, 0, 1, 1, 1, false);
  // Pedras saindo do barranco
  const n = 1 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const t = range(r, -0.4, 0.4);
    const y = range(r, yBottom + 0.6, yTop - 0.4);
    if (y >= yTop - 0.3) continue;
    const s = range(r, 0.5, 0.9);
    const px = mx + (alongX ? t * len : 0) + nx * 0.08;
    const pz = mz + (alongX ? 0 : t * len) + nz * 0.08;
    b.add(rbox(alongX ? s * 1.3 : s * 0.5, s * 0.7, alongX ? s * 0.5 : s * 1.3, 0.12), r() < 0.5 ? 'rock0' : 'rock1', px, y, pz, 0, 0, range(r, -0.1, 0.1), 1, 1, 1, false);
  }
}

// ---------------------------------------------------------------------------
// Peças dinâmicas (animadas)
// ---------------------------------------------------------------------------

/** Chama da tocha: dois cones que tremulam. A luz vem de um pool (veja TorchLights). */
export class TorchFlame {
  public readonly group = new THREE.Group();
  private readonly outer: THREE.Mesh;
  private readonly inner: THREE.Mesh;
  private readonly phase: number;
  private kicked = -9;
  private now = 0;

  constructor(x: number, z: number, outerMat: THREE.Material, innerMat: THREE.Material, geo: THREE.BufferGeometry, phase: number) {
    this.group.position.set(x, 1.4, z);
    this.outer = new THREE.Mesh(geo, outerMat);
    this.outer.scale.set(0.42, 0.75, 0.42);
    this.inner = new THREE.Mesh(geo, innerMat);
    this.inner.scale.set(0.24, 0.48, 0.24);
    this.inner.position.y = 0.02;
    this.group.add(this.outer, this.inner);
    this.phase = phase;
  }

  /** Golpe perto: a chama se assusta e cresce por um instante. */
  public kick(): void {
    this.kicked = this.now;
  }

  public update(t: number): void {
    this.now = t;
    const k = Math.exp(-(t - this.kicked) * 5);
    this.group.scale.set(1 + k * 0.35, 1 + k * 0.7, 1 + k * 0.35);
    this.group.rotation.z = Math.sin(t * 30) * 0.3 * k;
    const f = Math.sin(t * 13 + this.phase) * 0.08 + Math.sin(t * 21 + this.phase * 2) * 0.05;
    this.outer.scale.y = 0.75 + f;
    this.outer.rotation.y = t * 2 + this.phase;
    this.inner.scale.y = 0.48 - f * 0.6;
  }
}

/** Estandarte com o pano balançando. */
export class BannerCloth {
  public readonly mesh: THREE.Mesh;
  private readonly phase: number;
  private kicked = -9;
  private now = 0;

  constructor(x: number, z: number, mat: THREE.Material, geo: THREE.BufferGeometry, phase: number) {
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(x, 3.3, z + 0.06);
    this.mesh.castShadow = true;
    this.phase = phase;
  }

  public kick(): void {
    this.kicked = this.now;
  }

  public update(t: number): void {
    this.now = t;
    const since = t - this.kicked;
    this.mesh.rotation.x = Math.sin(t * 1.6 + this.phase) * 0.07 - Math.sin(since * 9) * Math.exp(-since * 2.2) * 0.8;
    this.mesh.rotation.y = Math.sin(t * 1.1 + this.phase) * 0.12;
  }
}

/** Baú com tampa que abre; o dourado guarda a recompensa principal. */
export class Chest {
  public readonly group = new THREE.Group();
  public opened = false;
  private readonly lid = new THREE.Group();
  private readonly sparkles: THREE.Points;
  private openT = 0;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(x: number, z: number, golden: boolean, mats: KitMaterials) {
    const s = golden ? 1.25 : 1;
    const wood = mats.mats.wood;
    const dark = mats.mats.woodDark;
    const gold = mats.mats.gold;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, px: number, py: number, pz: number, parent: THREE.Object3D = this.group): THREE.Mesh => {
      this.disposables.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const bodyMat = golden ? gold : wood;
    const trimMat = golden ? mats.mats.stone3 : gold;
    add(rbox(1.2 * s, 0.62 * s, 0.8 * s, 0.08), bodyMat, 0, 0.31 * s, 0);
    for (const ox of [-0.42, 0.42]) add(rbox(0.12 * s, 0.66 * s, 0.84 * s, 0.03), trimMat, ox * s, 0.32 * s, 0);
    add(rbox(0.22 * s, 0.24 * s, 0.06 * s, 0.03), golden ? mats.mats.iron : dark, 0, 0.5 * s, 0.42 * s);
    // Tampa (pivô na borda de trás)
    this.lid.position.set(0, 0.62 * s, -0.4 * s);
    this.group.add(this.lid);
    const lidGeo = new THREE.CylinderGeometry(0.4 * s, 0.4 * s, 1.2 * s, 14, 1, false, 0, Math.PI);
    lidGeo.rotateZ(Math.PI / 2);
    lidGeo.rotateX(-Math.PI / 2);
    lidGeo.scale(1, 0.62, 1);
    add(lidGeo, bodyMat, 0, 0, 0.4 * s, this.lid).rotation.set(0, 0, 0);
    for (const ox of [-0.42, 0.42]) {
      const band = new THREE.CylinderGeometry(0.42 * s, 0.42 * s, 0.12 * s, 14, 1, false, 0, Math.PI);
      band.rotateZ(Math.PI / 2);
      band.rotateX(-Math.PI / 2);
      band.scale(1, 0.64, 1);
      add(band, trimMat, ox * s, 0, 0.4 * s, this.lid);
    }
    // Brilho dourado subindo: chama o olhar para a recompensa
    const count = golden ? 26 : 14;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 1.4 * s;
      pos[i * 3 + 1] = Math.random() * 1.6;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 1.0 * s;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pm = new THREE.PointsMaterial({ color: '#ffe27a', size: 0.12, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    this.disposables.push(pg, pm);
    this.sparkles = new THREE.Points(pg, pm);
    this.group.add(this.sparkles);
    this.group.position.set(x, 0.05, z);
  }

  public open(): void {
    this.opened = true;
  }

  public update(dt: number, t: number): void {
    if (this.opened && this.openT < 1) {
      this.openT = Math.min(1, this.openT + dt * 2.2);
      const e = 1 - Math.pow(1 - this.openT, 3);
      this.lid.rotation.x = -1.9 * e;
    }
    const attr = this.sparkles.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      let y = attr.getY(i) + dt * 0.5;
      if (y > 1.8) y = 0.2;
      attr.setY(i, y);
    }
    attr.needsUpdate = true;
    const mat = this.sparkles.material as THREE.PointsMaterial;
    mat.opacity = this.opened ? Math.max(0, mat.opacity - dt * 0.5) : 0.6 + Math.sin(t * 3) * 0.25;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/** Cristal flutuante e círculo rúnico do altar. */
export class AltarGlow {
  public readonly group = new THREE.Group();
  private readonly crystal: THREE.Mesh;
  private readonly circle: THREE.Mesh;
  private readonly circleMat: THREE.MeshBasicMaterial;
  private pulse = 0;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(x: number, z: number, runeTex: THREE.Texture) {
    const cg = new THREE.OctahedronGeometry(0.32, 0);
    const cm = new THREE.MeshStandardMaterial({ color: '#7ff6ff', emissive: '#1fc8d8', emissiveIntensity: 1.2, roughness: 0.15, flatShading: true });
    this.crystal = new THREE.Mesh(cg, cm);
    this.crystal.scale.set(1, 1.6, 1);
    this.crystal.position.y = 2.1;
    this.crystal.castShadow = true;
    const plane = new THREE.PlaneGeometry(3.6, 3.6);
    this.circleMat = new THREE.MeshBasicMaterial({ map: runeTex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
    this.circle = new THREE.Mesh(plane, this.circleMat);
    this.circle.rotation.x = -Math.PI / 2;
    this.circle.position.y = 0.46;
    this.group.add(this.crystal, this.circle);
    this.group.position.set(x, 0, z);
    this.disposables.push(cg, cm, plane, this.circleMat);
  }

  public doPulse(): void {
    this.pulse = 1;
  }

  public update(dt: number, t: number): void {
    this.pulse = Math.max(0, this.pulse - dt * 0.8);
    this.crystal.position.y = 2.1 + Math.sin(t * 2) * 0.1;
    this.crystal.rotation.y = t * 1.2;
    this.circle.rotation.z = t * 0.3;
    this.circleMat.opacity = 0.45 + Math.sin(t * 2.4) * 0.1 + this.pulse * 0.5;
    const s = 1 + this.pulse * 0.25;
    this.circle.scale.set(s, s, s);
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/** Porta rúnica (uma sequência de células 'R'): barreira roxa entre dois pilares com cristais. */
export class RuneDoor {
  public readonly group = new THREE.Group();
  public open = false;
  public readonly cells: Array<[number, number]>;
  public readonly center: THREE.Vector3;
  private fade = 1;
  private openDelay = -1;
  private readonly barrier: THREE.Mesh;
  private readonly barrierMat: THREE.MeshBasicMaterial;
  private readonly crystals: THREE.Mesh[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(cells: Array<[number, number]>, x0: number, x1: number, z: number, mats: KitMaterials) {
    this.cells = cells;
    const width = x1 - x0;
    this.center = new THREE.Vector3((x0 + x1) / 2, 0, z);
    const pg = new THREE.PlaneGeometry(width, 3.0);
    this.barrierMat = new THREE.MeshBasicMaterial({
      map: mats.doorTex,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.barrier = new THREE.Mesh(pg, this.barrierMat);
    this.barrier.position.set(this.center.x, 1.5, z);
    this.group.add(this.barrier);
    const crystalGeo = new THREE.OctahedronGeometry(0.28, 0);
    const crystalMat = new THREE.MeshStandardMaterial({ color: '#c08cff', emissive: '#8a3cff', emissiveIntensity: 1.4, flatShading: true, roughness: 0.2 });
    for (const x of [x0, x1]) {
      const c = new THREE.Mesh(crystalGeo, crystalMat);
      c.scale.set(1, 1.7, 1);
      c.position.set(x, 3.75, z + 0.5);
      this.crystals.push(c);
      this.group.add(c);
    }
    this.disposables.push(pg, this.barrierMat, crystalGeo, crystalMat);
  }

  /** Começa a abrir depois de `delay` segundos (espera o Selo detonar). */
  public scheduleOpen(delay: number): void {
    if (this.open || this.openDelay >= 0) return;
    this.openDelay = delay;
  }

  /** Retorna true no quadro em que a porta abre. */
  public update(dt: number, t: number): boolean {
    let justOpened = false;
    if (this.openDelay >= 0) {
      this.openDelay -= dt;
      if (this.openDelay < 0) {
        this.open = true;
        justOpened = true;
      }
    }
    if (this.open) {
      this.fade = Math.max(0, this.fade - dt * 1.4);
      this.barrierMat.opacity = this.fade;
      this.barrier.scale.y = 0.2 + this.fade * 0.8;
      this.barrier.visible = this.fade > 0.01;
      for (const c of this.crystals) c.visible = this.fade > 0.2;
    } else {
      this.barrierMat.opacity = 0.75 + Math.sin(t * 3) * 0.2;
      this.barrierMat.map!.offset.y = (t * 0.15) % 1;
    }
    for (const c of this.crystals) c.rotation.y = t * 1.5;
    return justOpened;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/**
 * Pool fixo de luzes de tocha: só as tochas mais perto do jogador ganham luz de verdade.
 * O número de luzes nunca muda (mudar faz o Three recompilar shaders).
 */
export class TorchLights {
  public readonly lights: THREE.PointLight[] = [];

  constructor(parent: THREE.Object3D, count = 4) {
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight('#ffae4a', 0, 10, 1.6);
      parent.add(l);
      this.lights.push(l);
    }
  }

  public update(torches: THREE.Vector3[], focus: THREE.Vector3, t: number): void {
    const sorted = torches
      .map((p) => ({ p, d: (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 }))
      .sort((a, b) => a.d - b.d);
    this.lights.forEach((l, i) => {
      const s = sorted[i];
      if (!s) {
        l.intensity = 0;
        return;
      }
      l.position.set(s.p.x, 2.1, s.p.z);
      l.intensity = 7 + Math.sin(t * 11 + i) * 0.8;
    });
  }
}
