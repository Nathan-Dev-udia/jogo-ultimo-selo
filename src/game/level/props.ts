import * as THREE from 'three';
import type { CylinderCollider } from '../world';
import type { ImpactMaterial } from '../impactFx';
import { KitMaterials, StaticBatcher, barrel, seededRand, vase } from './kit';

/** Objetos da fase que reagem a golpes. Só barril e vaso quebram; o resto treme ou solta lascas. */
export type PropKind = 'arvore' | 'arbusto' | 'rocha' | 'pilar' | 'barril' | 'vaso' | 'tocha' | 'estandarte';

export const PROP_INFO: Record<PropKind, { material: ImpactMaterial; breakable: boolean; stopsShot: boolean; height: number }> = {
  arvore: { material: 'folha', breakable: false, stopsShot: true, height: 1.9 },
  arbusto: { material: 'folha', breakable: false, stopsShot: false, height: 0.6 },
  rocha: { material: 'pedra', breakable: false, stopsShot: false, height: 0.7 },
  pilar: { material: 'pedra', breakable: false, stopsShot: true, height: 1.1 },
  barril: { material: 'madeira', breakable: true, stopsShot: true, height: 0.5 },
  vaso: { material: 'ceramica', breakable: true, stopsShot: true, height: 0.45 },
  tocha: { material: 'pedra', breakable: false, stopsShot: true, height: 1.0 },
  estandarte: { material: 'madeira', breakable: false, stopsShot: false, height: 1.1 },
};

export interface LevelProp {
  kind: PropKind;
  x: number;
  z: number;
  radius: number;
  alive: boolean;
  collider: CylinderCollider;
  /** Só nos quebráveis: a malha própria, que some ao quebrar. */
  mesh?: THREE.Group;
  /** Balanço extra (chama da tocha, pano do estandarte). */
  onKick?: () => void;
}

export interface PropHit {
  kind: PropKind;
  material: ImpactMaterial;
  /** Ponto do contato, na altura certa do objeto. */
  point: THREE.Vector3;
  dir: THREE.Vector3;
  broke: boolean;
}

/** Área atingida por um golpe. Sem dir, pega em volta toda e empurra para fora. */
export interface ImpactArea {
  center: THREE.Vector3;
  radius: number;
  /** Direção do golpe (só atinge o que está na frente). */
  dir?: THREE.Vector3;
  /** Só quebra barris e vasos, sem mexer no resto (rolamento, onda da espada). */
  onlyBreakables?: boolean;
}

/** Barril ou vaso como objeto próprio (fora do StaticBatcher), para poder quebrar. */
export function buildBreakable(kind: 'barril' | 'vaso', x: number, z: number, seed: number, mats: KitMaterials): THREE.Group {
  const b = new StaticBatcher(1000);
  const r = seededRand(seed);
  if (kind === 'barril') barrel(b, r, 0, 0);
  else vase(b, r, 0, 0);
  const g = new THREE.Group();
  for (const m of b.build(mats)) g.add(m);
  g.position.set(x, 0.05, z);
  return g;
}

/** Quais objetos vivos a área pega, com o ponto e a direção do contato. */
export function findPropHits(props: LevelProp[], area: ImpactArea): Array<{ prop: LevelProp; hit: PropHit }> {
  const out: Array<{ prop: LevelProp; hit: PropHit }> = [];
  for (const prop of props) {
    const info = PROP_INFO[prop.kind];
    if (!prop.alive || (area.onlyBreakables && !info.breakable)) continue;
    const to = new THREE.Vector3(prop.x - area.center.x, 0, prop.z - area.center.z);
    const d = to.length();
    if (d > area.radius + prop.radius) continue;
    if (d > 0.01) to.divideScalar(d);
    if (area.dir && d > 0.3 && to.dot(area.dir) < 0) continue;
    const point = new THREE.Vector3(prop.x - to.x * prop.radius, info.height, prop.z - to.z * prop.radius);
    out.push({ prop, hit: { kind: prop.kind, material: info.material, point, dir: to, broke: info.breakable } });
  }
  return out;
}
