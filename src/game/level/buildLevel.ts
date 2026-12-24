import * as THREE from 'three';
import type { CylinderCollider } from '../world';
import { CELL_SIZE, type LevelData, type MarkerDef } from './types';
import { FoliageMotion } from './foliage';
import { PROP_INFO, buildBreakable, findPropHits, type ImpactArea, type LevelProp, type PropHit, type PropKind } from './props';
import {
  AltarGlow,
  BannerCloth,
  Chest,
  KitMaterials,
  RuneDoor,
  StaticBatcher,
  TorchFlame,
  TorchLights,
  altarBase,
  archTop,
  bannerPole,
  bush,
  cliffEdge,
  floorTiles,
  flower,
  grassTuft,
  groundQuad,
  leafyPlant,
  loreStone,
  muralPanel,
  pillar,
  rock,
  seededRand,
  torchBase,
  trailStones,
  tree,
  wallCell,
} from './kit';

/**
 * Monta uma fase a partir do arquivo de dados (LevelData): lê o mapa em texto, chama as
 * peças do kit para cada célula e devolve colisões, pontos de interesse e a física do chão.
 */

export type InteractKind = 'altar' | 'chest' | 'lore' | 'secretExit';

export interface LevelInteractable {
  kind: InteractKind;
  label: string;
  position: THREE.Vector3;
  radius: number;
  used: boolean;
  marker?: MarkerDef;
  chest?: Chest;
}

export interface BuiltLevel {
  readonly data: LevelData;
  readonly group: THREE.Group;
  readonly spawnPoint: THREE.Vector3;
  readonly sentinelSpawns: Array<{ pos: THREE.Vector3; armored: boolean }>;
  readonly bossSpawn: THREE.Vector3 | null;
  readonly colliders: CylinderCollider[];
  readonly interactables: LevelInteractable[];
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  terrainHeight(x: number, z: number): number;
  resolveBounds(pos: THREE.Vector3, radius: number): void;
  /** Muros, platôs e portas fechadas param projéteis (o vazio sobre o mar, não). */
  blocksShot(x: number, z: number): boolean;
  /** Um Selo Rúnico detonou aqui: abre portas rúnicas no alcance. Retorna true se alguma vai abrir. */
  runeSealAt(center: THREE.Vector3, radius: number): boolean;
  /** Há uma porta rúnica fechada perto? (para a dica na tela) */
  closedDoorNear(pos: THREE.Vector3, range: number): boolean;
  allDoorsOpen(): boolean;
  pulseAltar(): void;
  /** Um golpe passou aqui: quebra, balança e devolve o que foi atingido (para som e partículas). */
  impact(area: ImpactArea & { strength?: number }): PropHit[];
  /** Primeiro muro à frente dentro do alcance (para a faísca da espada). */
  wallContact(from: THREE.Vector3, dir: THREE.Vector3, reach: number): THREE.Vector3 | null;
  /** Um projétil encostou em árvore, pilar, tocha, barril ou vaso? */
  shotHit(pos: THREE.Vector3, dir: THREE.Vector3): PropHit | null;
  /** Quantos barris e vasos ainda estão inteiros. */
  breakablesLeft(): number;
  /** Atualiza animações. Retorna true no quadro em que alguma porta abriu. */
  update(dt: number, elapsed: number, focus: THREE.Vector3): boolean;
  dispose(): void;
}

const PLATEAU_H = 1.8;
const CLIFF_BOTTOM = -4.5;
const WATER_Y = -3.0;

const FLOOR_CHARS = new Set(['.', ',', '=', ':']);

export function buildLevel(data: LevelData, seed = 1): BuiltLevel {
  const S = CELL_SIZE;
  const rows = data.map.length;
  const cols = Math.max(...data.map.map((l) => l.length));
  const grid: string[][] = data.map.map((line) => line.padEnd(cols, ' ').split(''));
  const r = seededRand(seed);

  const group = new THREE.Group();
  group.name = `level:${data.id}`;
  const mats = new KitMaterials();
  const batch = new StaticBatcher(20);
  const disposables: Array<{ dispose(): void }> = [mats];

  const at = (c: number, rr: number): string => (rr < 0 || rr >= rows || c < 0 || c >= cols ? ' ' : grid[rr][c]);
  const cx = (c: number): number => (c - cols / 2 + 0.5) * S;
  const cz = (rr: number): number => (rr - rows / 2 + 0.5) * S;
  const isVoid = (ch: string): boolean => ch === ' ';

  /** Que chão fica embaixo de uma célula de objeto: o mais comum entre os vizinhos. */
  const floorUnder = (c: number, rr: number): string => {
    const ch = at(c, rr);
    if (FLOOR_CHARS.has(ch)) return ch;
    const count: Record<string, number> = {};
    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const n = at(c + dc, rr + dr);
      if (FLOOR_CHARS.has(n)) count[n === ',' ? '.' : n] = (count[n === ',' ? '.' : n] ?? 0) + 1;
    }
    let best = '.';
    let bestN = 0;
    for (const [k, v] of Object.entries(count)) {
      if (v > bestN) {
        best = k;
        bestN = v;
      }
    }
    return best;
  };

  const colliders: CylinderCollider[] = [];
  const foliage = new FoliageMotion();
  for (const k of ['grassBlade', 'grassBladeDark', 'petalW', 'petalL', 'petalP', 'flowerCore'] as const) foliage.attach(mats.mats[k], 0.9, true);
  for (const k of ['leaf0', 'leaf1', 'leaf2', 'leaf3', 'bark'] as const) foliage.attach(mats.mats[k], 0.1, false);
  const props: LevelProp[] = [];
  const addProp = (kind: PropKind, x: number, z: number, radius: number, extra: Partial<LevelProp> = {}): void => {
    const collider = { x, z, radius };
    colliders.push(collider);
    props.push({ kind, x, z, radius, alive: true, collider, ...extra });
  };
  /** Aplica o golpe no objeto: quebra (some da fase e da colisão) ou balança. */
  const strike = (p: LevelProp, hit: PropHit): void => {
    p.onKick?.();
    if (hit.broke) {
      p.alive = false;
      const i = colliders.indexOf(p.collider);
      if (i >= 0) colliders.splice(i, 1);
      p.mesh?.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      p.mesh?.removeFromParent();
    } else if (hit.material === 'folha') {
      foliage.impact(p.x, p.z, p.kind === 'arvore' ? 3 : 1.7, p.kind === 'arvore' ? 0.9 : 1.6, hit.dir);
    }
  };
  const interactables: LevelInteractable[] = [];
  const sentinelSpawns: BuiltLevel['sentinelSpawns'] = [];
  let bossSpawn: THREE.Vector3 | null = null;
  const spawnPoint = new THREE.Vector3();
  const torchPositions: THREE.Vector3[] = [];
  const flames: TorchFlame[] = [];
  const banners: BannerCloth[] = [];
  const chests: Chest[] = [];
  const doors: RuneDoor[] = [];
  const secretPortals: Array<{ ring: THREE.Mesh; core: THREE.Mesh; glow: THREE.Mesh }> = [];
  let altarGlow: AltarGlow | null = null;

  // Geometrias/materiais compartilhados das peças dinâmicas
  const flameGeo = new THREE.ConeGeometry(1, 1, 7);
  flameGeo.translate(0, 0.5, 0);
  const flameOuter = new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.9 });
  const flameInner = new THREE.MeshBasicMaterial({ color: '#ffe08a' });
  const bannerGeo = new THREE.PlaneGeometry(1.0, 2.0);
  bannerGeo.translate(0, -1.0, 0);
  const bannerMat = new THREE.MeshStandardMaterial({ map: mats.bannerTex, side: THREE.DoubleSide, roughness: 0.9 });
  disposables.push(flameGeo, flameOuter, flameInner, bannerGeo, bannerMat);

  const wallish = (ch: string): boolean => ch === '#' || ch === 'n' || ch === 'R';

  // ---------------------------------------------------------------------------
  // Passo 1: chão, barrancos e peças de cada célula
  // ---------------------------------------------------------------------------
  for (let rr = 0; rr < rows; rr++) {
    for (let c = 0; c < cols; c++) {
      const ch = grid[rr][c];
      if (isVoid(ch)) continue;
      const x = cx(c);
      const z = cz(rr);
      const x0 = x - S / 2;
      const x1 = x + S / 2;
      const z0 = z - S / 2;
      const z1 = z + S / 2;
      const plateau = ch === 'H';
      const top = plateau ? PLATEAU_H : 0;

      // Chão (grama com UV de mundo)
      batch.addGeo(groundQuad(x0, z0, x1, z1, top, 8), 'grass', false);

      // Barrancos: até a água (vizinho vazio) ou do platô até o chão
      const sides: Array<[number, number, number, number, number, number]> = [
        [0, -1, x0, z0, x1, z0],
        [0, 1, x1, z1, x0, z1],
        [1, 0, x1, z0, x1, z1],
        [-1, 0, x0, z1, x0, z0],
      ];
      for (const [dc, dr, ax, az, bx, bz] of sides) {
        const n = at(c + dc, rr + dr);
        if (isVoid(n)) cliffEdge(batch, r, ax, az, bx, bz, top, CLIFF_BOTTOM);
        else if (plateau && n !== 'H') cliffEdge(batch, r, ax, az, bx, bz, PLATEAU_H, 0);
      }

      if (plateau) {
        // Topo do platô: vegetação
        if (r() < 0.16) tree(batch, r, x + (r() - 0.5), z + (r() - 0.5), 1.0, PLATEAU_H);
        else if (r() < 0.2) bush(batch, r, x, z, PLATEAU_H);
        for (let i = 0; i < 2; i++) {
          const g = new THREE.ConeGeometry(0.06, 0.4, 4);
          g.translate(0, 0.2, 0);
          batch.add(g, 'grassBlade', x + (r() - 0.5) * 1.6, PLATEAU_H, z + (r() - 0.5) * 1.6, 0, 0, 0, 1, 1, 1, false);
        }
        continue;
      }

      // Piso embaixo da célula
      const floor = floorUnder(c, rr);
      if (floor === '=') floorTiles(batch, r, x, z, S);
      else if (floor === ':') trailStones(batch, r, x, z, S);

      // Vegetação rasteira
      const nearWall = [at(c + 1, rr), at(c - 1, rr), at(c, rr + 1), at(c, rr - 1)].some((n) => n === '#' || n === 'H');
      if (ch === '.' || ch === ',' || ch === ':') {
        const tufts = ch === ',' ? 2 : ch === ':' ? 1 : 1 + Math.floor(r() * 2);
        for (let i = 0; i < tufts; i++) grassTuft(batch, r, x + (r() - 0.5) * 1.7, z + (r() - 0.5) * 1.7);
        if (ch === ',') {
          const n = 3 + Math.floor(r() * 3);
          for (let i = 0; i < n; i++) flower(batch, r, x + (r() - 0.5) * 1.7, z + (r() - 0.5) * 1.7);
        } else if (r() < 0.08) {
          flower(batch, r, x + (r() - 0.5) * 1.5, z + (r() - 0.5) * 1.5);
        }
        if ((nearWall && r() < 0.45) || r() < 0.06) leafyPlant(batch, r, x + (r() - 0.5) * 1.2, z + (r() - 0.5) * 1.2, 0.8 + r() * 0.6);
      } else if (ch === '=' && nearWall && r() < 0.3) {
        leafyPlant(batch, r, x + (r() - 0.5) * 1.2, z + (r() - 0.5) * 1.2, 0.7);
      }

      // Peças
      const jx = x + (r() - 0.5) * 0.4;
      const jz = z + (r() - 0.5) * 0.4;
      switch (ch) {
        case '#': {
          const n = at(c, rr - 1);
          const s = at(c, rr + 1);
          const e = at(c + 1, rr);
          const w = at(c - 1, rr);
          const wallNeighbors = [n, s, e, w].filter(wallish).length;
          let height = 1.7 + r() * 0.9;
          if (wallNeighbors <= 1) height = 0.9 + r() * 0.8; // ruína solta: mais baixa
          if ([n, s, e, w].some((q) => q === 'n')) height = 3.0;
          if ([n, s, e, w].some((q) => q === 'R')) height = 3.4;
          wallCell(batch, r, x, z, S, {
            open: { n: !wallish(n), s: !wallish(s), e: !wallish(e), w: !wallish(w) },
            height,
            alongX: wallish(e) || wallish(w) || !(wallish(n) || wallish(s)),
            emblem: r() < 0.2 && height > 1.5,
          });
          break;
        }
        case 'n': {
          const alongX = wallish(at(c - 1, rr)) || wallish(at(c + 1, rr));
          const keystone = alongX ? at(c + 1, rr) === 'n' : at(c, rr + 1) === 'n';
          archTop(batch, r, x, z, S, alongX, keystone);
          break;
        }
        case 'I':
          pillar(batch, r, x, z);
          addProp('pilar', x, z, 0.68);
          break;
        case 'T':
          tree(batch, r, jx, jz);
          addProp('arvore', jx, jz, 0.55);
          break;
        case 'b':
          bush(batch, r, jx, jz);
          addProp('arbusto', jx, jz, 0.75);
          break;
        case 'o':
          rock(batch, r, jx, jz);
          addProp('rocha', jx, jz, 0.85);
          break;
        case 'u':
        case 'v': {
          const kind = ch === 'u' ? 'barril' : 'vaso';
          const mesh = buildBreakable(kind, jx, jz, rr * 100 + c, mats);
          group.add(mesh);
          addProp(kind, jx, jz, ch === 'u' ? 0.45 : 0.4, { mesh });
          break;
        }
        case 'F': {
          torchBase(batch, r, x, z);
          const f = new TorchFlame(x, z, flameOuter, flameInner, flameGeo, r() * 10);
          flames.push(f);
          group.add(f.group);
          torchPositions.push(new THREE.Vector3(x, 0, z));
          addProp('tocha', x, z, 0.5, { onKick: () => f.kick() });
          break;
        }
        case 'B': {
          bannerPole(batch, x, z);
          const bc = new BannerCloth(x, z, bannerMat, bannerGeo, r() * 10);
          banners.push(bc);
          group.add(bc.mesh);
          addProp('estandarte', x, z, 0.3, { onKick: () => bc.kick() });
          break;
        }
        case 'A': {
          altarBase(batch, x, z);
          altarGlow = new AltarGlow(x, z, mats.runeTex);
          group.add(altarGlow.group);
          colliders.push({ x, z, radius: 0.85 });
          interactables.push({ kind: 'altar', label: 'Descansar no Altar Rúnico', position: new THREE.Vector3(x, 0, z), radius: 2.4, used: false });
          break;
        }
        case 'P':
          spawnPoint.set(x, 0, z);
          break;
        case 'E':
        case 'M':
          sentinelSpawns.push({ pos: new THREE.Vector3(x, 0, z), armored: ch === 'M' });
          break;
        case 'G':
          bossSpawn = new THREE.Vector3(x, 0, z);
          break;
        default: {
          const marker = data.markers[ch];
          if (!marker) break;
          if (marker.type === 'chest') {
            const chest = new Chest(x, z, Boolean(marker.golden), mats);
            chests.push(chest);
            group.add(chest.group);
            colliders.push({ x, z, radius: 0.75 });
            interactables.push({ kind: 'chest', label: marker.label, position: new THREE.Vector3(x, 0, z), radius: 2.2, used: false, marker, chest });
          } else if (marker.type === 'secretExit') {
            // Marco secreto no chão: base de pedra lavanda + espiral rúnica dourada/ciano
            const pedGeo = new THREE.CylinderGeometry(1.15, 1.35, 0.24, 10);
            batch.add(pedGeo, 'stone1', x, 0.12, z, 0, 0, 0, 1, 1, 1, true);
            const ringGeo = new THREE.TorusGeometry(0.92, 0.09, 10, 28);
            ringGeo.rotateX(Math.PI / 2);
            const ringMat = new THREE.MeshStandardMaterial({
              color: '#ffe066',
              emissive: '#e0ad3a',
              emissiveIntensity: 0.75,
              roughness: 0.3,
              metalness: 0.2,
            });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.position.set(x, 0.36, z);
            group.add(ring);

            const coreGeo = new THREE.PlaneGeometry(1.9, 1.9);
            coreGeo.rotateX(-Math.PI / 2);
            const coreMat = new THREE.MeshBasicMaterial({
              map: mats.runeTex,
              color: '#5fe0d6',
              transparent: true,
              opacity: 0.9,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            });
            const core = new THREE.Mesh(coreGeo, coreMat);
            core.position.set(x, 0.27, z);
            group.add(core);

            const glowGeo = new THREE.CylinderGeometry(0.65, 0.92, 2.2, 16, 1, true);
            const glowMat = new THREE.MeshBasicMaterial({
              color: '#ffd966',
              transparent: true,
              opacity: 0.18,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            const glow = new THREE.Mesh(glowGeo, glowMat);
            glow.position.set(x, 1.3, z);
            group.add(glow);

            disposables.push(ringGeo, ringMat, coreGeo, coreMat, glowGeo, glowMat);
            secretPortals.push({ ring, core, glow });
            interactables.push({ kind: 'secretExit', label: marker.label, position: new THREE.Vector3(x, 0, z), radius: 2.4, used: false, marker });
          } else {
            if (marker.style === 'mural') {
              muralPanel(batch, x, z, S);
              colliders.push({ x, z: z - S / 2 + 0.3, radius: 0.6 });
            } else {
              loreStone(batch, x, z);
              colliders.push({ x, z, radius: 0.8 });
            }
            interactables.push({ kind: 'lore', label: marker.label, position: new THREE.Vector3(x, 0, z), radius: 2.3, used: false, marker });
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Passo 2: portas rúnicas (sequências horizontais de 'R')
  // ---------------------------------------------------------------------------
  for (let rr = 0; rr < rows; rr++) {
    let c = 0;
    while (c < cols) {
      if (grid[rr][c] !== 'R') {
        c++;
        continue;
      }
      const start = c;
      while (c < cols && grid[rr][c] === 'R') c++;
      const cells: Array<[number, number]> = [];
      for (let k = start; k < c; k++) cells.push([k, rr]);
      const door = new RuneDoor(cells, cx(start) - S / 2, cx(c - 1) + S / 2, cz(rr), mats);
      doors.push(door);
      group.add(door.group);
    }
  }
  const doorCell = new Map<string, RuneDoor>();
  for (const d of doors) for (const [c, rr] of d.cells) doorCell.set(`${c},${rr}`, d);

  // ---------------------------------------------------------------------------
  // Passo 3: juntar geometria estática, água e luzes das tochas
  // ---------------------------------------------------------------------------
  for (const m of batch.build(mats)) group.add(m);

  const waterGeo = new THREE.PlaneGeometry(420, 420);
  waterGeo.rotateX(-Math.PI / 2);
  mats.waterTex.repeat.set(20, 20);
  const water = new THREE.Mesh(waterGeo, mats.water);
  water.position.y = WATER_Y;
  water.receiveShadow = true;
  group.add(water);
  disposables.push(waterGeo);

  const torchLights = new TorchLights(group, 4);

  // ---------------------------------------------------------------------------
  // Física: chão plano e colisão contra células sólidas
  // ---------------------------------------------------------------------------
  const solidAt = (c: number, rr: number): boolean => {
    const ch = at(c, rr);
    if (ch === ' ' || ch === 'H' || ch === '#') return true;
    if (ch === 'R') return !(doorCell.get(`${c},${rr}`)?.open ?? true);
    return false;
  };

  const resolveBounds = (pos: THREE.Vector3, radius: number): void => {
    // Até 2 passadas para resolver cantos
    for (let pass = 0; pass < 2; pass++) {
      const c = Math.floor(pos.x / S + cols / 2);
      const rr = Math.floor(pos.z / S + rows / 2);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const qc = c + dc;
          const qr = rr + dr;
          if (!solidAt(qc, qr)) continue;
          const minX = cx(qc) - S / 2;
          const maxX = minX + S;
          const minZ = cz(qr) - S / 2;
          const maxZ = minZ + S;
          const px = Math.max(minX, Math.min(pos.x, maxX));
          const pz = Math.max(minZ, Math.min(pos.z, maxZ));
          let dx = pos.x - px;
          let dz = pos.z - pz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= radius * radius) continue;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            pos.x += (dx / d) * (radius - d);
            pos.z += (dz / d) * (radius - d);
          } else {
            // Centro dentro do bloco: sai pelo lado mais perto
            const exits = [pos.x - minX, maxX - pos.x, pos.z - minZ, maxZ - pos.z];
            const i = exits.indexOf(Math.min(...exits));
            dx = i === 0 ? -1 : i === 1 ? 1 : 0;
            dz = i === 2 ? -1 : i === 3 ? 1 : 0;
            pos.x += dx * (exits[i] + radius);
            pos.z += dz * (exits[i] + radius);
          }
        }
      }
    }
  };

  return {
    data,
    group,
    spawnPoint,
    sentinelSpawns,
    bossSpawn,
    colliders,
    interactables,
    bounds: { minX: -cols * S * 0.5, maxX: cols * S * 0.5, minZ: -rows * S * 0.5, maxZ: rows * S * 0.5 },
    terrainHeight: () => 0,
    resolveBounds,
    blocksShot(x, z) {
      const c = Math.floor(x / S + cols / 2);
      const rr = Math.floor(z / S + rows / 2);
      return at(c, rr) !== ' ' && solidAt(c, rr);
    },
    runeSealAt(center, radius) {
      let any = false;
      for (const d of doors) {
        if (d.open) continue;
        const dist = Math.hypot(center.x - d.center.x, center.z - d.center.z);
        if (dist <= radius + d.cells.length * S * 0.5) {
          d.scheduleOpen(0.95);
          any = true;
        }
      }
      return any;
    },
    closedDoorNear(pos, rangeM) {
      return doors.some((d) => !d.open && Math.hypot(pos.x - d.center.x, pos.z - d.center.z) < rangeM);
    },
    allDoorsOpen() {
      return doors.every((d) => d.open);
    },
    pulseAltar() {
      altarGlow?.doPulse();
    },
    impact(area) {
      const { center, dir, radius } = area;
      if (!area.onlyBreakables) {
        const ahead = dir ? radius * 0.55 : 0;
        foliage.impact(center.x + (dir?.x ?? 0) * ahead, center.z + (dir?.z ?? 0) * ahead, radius * (dir ? 0.9 : 1.25), area.strength ?? 1.1, dir);
      }
      const found = findPropHits(props, area);
      for (const { prop, hit } of found) strike(prop, hit);
      return found.map((f) => f.hit);
    },
    wallContact(from, dir, reach) {
      for (let d = 0.4; d <= reach; d += 0.15) {
        const x = from.x + dir.x * d;
        const z = from.z + dir.z * d;
        if (this.blocksShot(x, z)) return new THREE.Vector3(x - dir.x * 0.1, 1.0, z - dir.z * 0.1);
      }
      return null;
    },
    shotHit(pos, dir) {
      for (const p of props) {
        const info = PROP_INFO[p.kind];
        if (!p.alive || !info.stopsShot || Math.hypot(pos.x - p.x, pos.z - p.z) > p.radius + 0.15) continue;
        const hit: PropHit = { kind: p.kind, material: info.material, point: pos.clone(), dir: dir.clone().setY(0).normalize(), broke: info.breakable };
        strike(p, hit);
        return hit;
      }
      return null;
    },
    breakablesLeft: () => props.filter((p) => p.alive && PROP_INFO[p.kind].breakable).length,
    update(dt, elapsed, focus) {
      foliage.update(dt, elapsed, focus);
      for (const f of flames) f.update(elapsed);
      for (const b of banners) b.update(elapsed);
      for (const ch of chests) ch.update(dt, elapsed);
      altarGlow?.update(dt, elapsed);
      for (const sp of secretPortals) {
        sp.core.rotation.z = elapsed * 0.9;
        sp.ring.position.y = 0.36 + Math.sin(elapsed * 2.4) * 0.05;
        sp.glow.scale.set(1 + Math.sin(elapsed * 3.1) * 0.06, 1, 1 + Math.sin(elapsed * 3.1) * 0.06);
      }
      let opened = false;
      for (const d of doors) if (d.update(dt, elapsed)) opened = true;
      torchLights.update(torchPositions, focus, elapsed);
      mats.waterTex.offset.x = (elapsed * 0.004) % 1;
      mats.waterTex.offset.y = (elapsed * 0.006) % 1;
      return opened;
    },
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry !== flameGeo && o.geometry !== bannerGeo) o.geometry.dispose();
      });
      for (const ch of chests) ch.dispose();
      for (const d of doors) d.dispose();
      altarGlow?.dispose();
      for (const d of disposables) d.dispose();
      group.removeFromParent();
    },
  };
}
