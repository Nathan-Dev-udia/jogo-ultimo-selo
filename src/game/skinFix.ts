import * as THREE from 'three';

/**
 * Corrige "vazamento" de peso dos braços para a roupa em modelos com auto-rig do Mixamo.
 *
 * O Tripo gera roupa e corpo numa malha só, e o auto-rig do Mixamo distribui pesos por
 * proximidade: o manto dos ombros e a faixa lateral do casaco acabam com peso dos ossos do
 * braço e são arrastados (viram uma "asa") quando o braço sobe no ataque/conjuração.
 *
 * Para cada vértice com peso de braço, mede a distância (na pose de bind) até a cadeia
 * Arm -> ForeArm -> Hand -> ponta dos dedos. Vértices dentro da manga mantêm o peso; quanto
 * mais longe, mais desse peso é transferido para o osso do tronco mais próximo
 * (Hips/Spine/Spine1/Spine2/Neck/Shoulder), com transição suave para não rasgar a malha.
 */
export interface ArmBleedFixOptions {
  /** Até esta distância (m) do osso do braço, o peso fica intacto (raio da manga). */
  keepRadius?: number;
  /** A partir desta distância (m), 100% do peso do braço vai para o tronco. */
  releaseRadius?: number;
  /** Comprimento (m) da mão/dedos além do osso Hand. */
  handLength?: number;
}

export interface ArmBleedFixResult {
  changedVertices: number;
  /** Liga/desliga a correção (para comparar no debug). */
  setEnabled(on: boolean): void;
}

type SkinArray = Float32Array | Uint16Array | Uint8Array;

const ARM_PARTS = ['Arm', 'ForeArm', 'Hand'] as const;
const TORSO_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder'];

function findBone(skeleton: THREE.Skeleton, suffix: string): number {
  // Nomes do Mixamo vêm como "mixamorig:Hips" ou "mixamorigHips" dependendo do exportador
  return skeleton.bones.findIndex((b) => b.name === `mixamorig${suffix}` || b.name === `mixamorig:${suffix}` || b.name === suffix);
}

function distToSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const ab = new THREE.Vector3().subVectors(b, a);
  const t = THREE.MathUtils.clamp(new THREE.Vector3().subVectors(p, a).dot(ab) / ab.lengthSq(), 0, 1);
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}

export function fixArmWeightBleed(mesh: THREE.SkinnedMesh, opts: ArmBleedFixOptions = {}): ArmBleedFixResult | null {
  const keepRadius = opts.keepRadius ?? 0.06;
  const releaseRadius = opts.releaseRadius ?? 0.1;
  const handLength = opts.handLength ?? 0.16;

  const geo = mesh.geometry;
  const skeleton = mesh.skeleton;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const idxAttr = geo.attributes.skinIndex as THREE.BufferAttribute;
  const wAttr = geo.attributes.skinWeight as THREE.BufferAttribute;
  if (!posAttr || !idxAttr || !wAttr) return null;

  // Posições dos ossos na pose de bind (mesmo espaço que bindMatrix * vértice)
  const bindPos = skeleton.boneInverses.map((bi) => new THREE.Vector3().setFromMatrixPosition(bi.clone().invert()));

  type Side = { armSet: Set<number>; segments: Array<[THREE.Vector3, THREE.Vector3]> };
  const sides: Side[] = [];
  for (const side of ['Left', 'Right']) {
    const ids = ARM_PARTS.map((p) => findBone(skeleton, side + p));
    if (ids.some((i) => i < 0)) continue;
    const [a, f, h] = ids.map((i) => bindPos[i]);
    const dir = new THREE.Vector3().subVectors(h, f).normalize();
    const tip = h.clone().addScaledVector(dir, handLength);
    sides.push({ armSet: new Set(ids), segments: [[a, f], [f, h], [h, tip]] });
  }
  const torso = TORSO_BONES.map((n) => findBone(skeleton, n)).filter((i) => i >= 0);
  if (sides.length === 0 || torso.length === 0) return null;

  const idxArray = idxAttr.array as SkinArray;
  const wArray = wAttr.array as SkinArray;
  const originalIdx = idxArray.slice();
  const originalW = wArray.slice();

  const p = new THREE.Vector3();
  const slotIdx = [0, 0, 0, 0];
  const slotW = [0, 0, 0, 0];
  let changed = 0;

  for (let v = 0; v < posAttr.count; v++) {
    for (let k = 0; k < 4; k++) {
      slotIdx[k] = idxAttr.getComponent(v, k);
      slotW[k] = wAttr.getComponent(v, k);
    }
    p.fromBufferAttribute(posAttr, v).applyMatrix4(mesh.bindMatrix);

    let moved = 0;
    for (const side of sides) {
      let armW = 0;
      for (let k = 0; k < 4; k++) if (side.armSet.has(slotIdx[k])) armW += slotW[k];
      if (armW < 0.001) continue;
      const d = Math.min(...side.segments.map(([a, b]) => distToSegment(p, a, b)));
      const f = THREE.MathUtils.smoothstep(d, keepRadius, releaseRadius);
      if (f <= 0) continue;
      for (let k = 0; k < 4; k++) {
        if (side.armSet.has(slotIdx[k])) {
          moved += slotW[k] * f;
          slotW[k] *= 1 - f;
        }
      }
    }
    if (moved <= 0) continue;

    // Osso do tronco mais próximo recebe o peso liberado
    let target = torso[0];
    let best = Infinity;
    for (const t of torso) {
      const dt = p.distanceToSquared(bindPos[t]);
      if (dt < best) {
        best = dt;
        target = t;
      }
    }
    let slot = slotIdx.indexOf(target);
    if (slot < 0 || slotW[slot] <= 0) {
      if (slot < 0) {
        slot = 0;
        for (let k = 1; k < 4; k++) if (slotW[k] < slotW[slot]) slot = k;
      }
      slotIdx[slot] = target;
      slotW[slot] = 0;
    }
    slotW[slot] += moved;

    const sum = slotW[0] + slotW[1] + slotW[2] + slotW[3];
    for (let k = 0; k < 4; k++) {
      idxAttr.setComponent(v, k, slotIdx[k]);
      wAttr.setComponent(v, k, sum > 0 ? slotW[k] / sum : 0);
    }
    changed++;
  }

  const fixedIdx = idxArray.slice();
  const fixedW = wArray.slice();
  idxAttr.needsUpdate = true;
  wAttr.needsUpdate = true;

  return {
    changedVertices: changed,
    setEnabled(on: boolean): void {
      idxArray.set(on ? fixedIdx : originalIdx);
      wArray.set(on ? fixedW : originalW);
      idxAttr.needsUpdate = true;
      wAttr.needsUpdate = true;
    },
  };
}
