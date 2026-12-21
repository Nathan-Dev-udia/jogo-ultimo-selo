import * as THREE from 'three';

/**
 * Poses e animações por quadros-chave para personagens estilo brinquedo.
 * Uma pose é só a rotação (em radianos, eixos X/Y/Z locais) de cada articulação,
 * mais um deslocamento opcional do corpo. As mesmas poses servem para gameplay e cutscenes.
 *
 * Convenções (personagem olhando para +Z):
 * - rx positivo inclina para a FRENTE (tronco, cabeça); nos braços/pernas, rx NEGATIVO leva o membro para a frente.
 * - Ombro esquerdo (lado +X): rz positivo abre o braço para fora. Ombro direito: rz negativo abre.
 */

export const JOINTS = [
  'body', // pivô do corpo (quadril): bob e inclinação geral
  'chest',
  'head',
  'shoulderL',
  'elbowL',
  'shoulderR',
  'elbowR',
  'hipL',
  'kneeL',
  'hipR',
  'kneeR',
] as const;
export type JointName = (typeof JOINTS)[number];

export type Euler3 = [number, number, number];
export interface Pose {
  joints: Partial<Record<JointName, Euler3>>;
  /** Deslocamento vertical do corpo (bob da corrida, agachar). */
  bodyY?: number;
}

export interface Keyframe {
  t: number; // segundos
  pose: Pose;
}

export interface ToyAnimation {
  duration: number;
  loop: boolean;
  keys: Keyframe[];
}

const ZERO: Euler3 = [0, 0, 0];

function easeInOut(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Mistura duas poses (t de 0 a 1). Articulações ausentes valem zero. */
export function blendPoses(a: Pose, b: Pose, t: number, out: Pose = { joints: {} }): Pose {
  for (const j of JOINTS) {
    const pa = a.joints[j] ?? ZERO;
    const pb = b.joints[j] ?? ZERO;
    out.joints[j] = [
      pa[0] + (pb[0] - pa[0]) * t,
      pa[1] + (pb[1] - pa[1]) * t,
      pa[2] + (pb[2] - pa[2]) * t,
    ];
  }
  out.bodyY = (a.bodyY ?? 0) + ((b.bodyY ?? 0) - (a.bodyY ?? 0)) * t;
  return out;
}

/** Amostra a animação no tempo `time` (já tratando loop). */
export function sampleAnimation(anim: ToyAnimation, time: number, out: Pose = { joints: {} }): Pose {
  const keys = anim.keys;
  let t = anim.loop ? ((time % anim.duration) + anim.duration) % anim.duration : Math.min(time, anim.duration);
  if (t <= keys[0].t) return blendPoses(keys[0].pose, keys[0].pose, 0, out);
  for (let i = 0; i < keys.length - 1; i++) {
    const k0 = keys[i];
    const k1 = keys[i + 1];
    if (t >= k0.t && t <= k1.t) {
      return blendPoses(k0.pose, k1.pose, easeInOut((t - k0.t) / Math.max(1e-6, k1.t - k0.t)), out);
    }
  }
  const last = keys[keys.length - 1];
  if (anim.loop) {
    // Fecha o loop voltando para a primeira pose
    t = Math.min(t, anim.duration);
    const span = Math.max(1e-6, anim.duration - last.t);
    return blendPoses(last.pose, keys[0].pose, easeInOut((t - last.t) / span), out);
  }
  return blendPoses(last.pose, last.pose, 0, out);
}

export function applyPose(joints: Record<JointName, THREE.Object3D>, pose: Pose, bodyBaseY: number): void {
  for (const j of JOINTS) {
    const r = pose.joints[j] ?? ZERO;
    joints[j].rotation.set(r[0], r[1], r[2]);
  }
  joints.body.position.y = bodyBaseY + (pose.bodyY ?? 0);
}

// ---------------------------------------------------------------------------
// Biblioteca de poses do herói
// ---------------------------------------------------------------------------

/** Pose neutra de ficha de personagem (braços levemente abertos). */
export const POSE_REST: Pose = {
  joints: {
    shoulderL: [0, 0, 0.18],
    elbowL: [-0.15, 0, 0],
    shoulderR: [-0.1, 0, -0.18],
    elbowR: [-0.35, 0, 0],
  },
};

export const ANIM_IDLE: ToyAnimation = {
  duration: 1.8,
  loop: true,
  keys: [
    { t: 0, pose: POSE_REST },
    {
      t: 0.9,
      pose: {
        joints: {
          chest: [0.03, 0, 0],
          head: [-0.03, 0, 0],
          shoulderL: [0, 0, 0.22],
          elbowL: [-0.2, 0, 0],
          shoulderR: [-0.12, 0, -0.22],
          elbowR: [-0.4, 0, 0],
        },
        bodyY: -0.008,
      },
    },
  ],
};

const RUN_A: Pose = {
  joints: {
    body: [0.18, 0, 0],
    chest: [0.05, 0.12, 0],
    head: [-0.15, -0.1, 0],
    shoulderL: [0.7, 0, 0.15],
    elbowL: [-0.9, 0, 0],
    shoulderR: [-0.75, 0, -0.15],
    elbowR: [-0.8, 0, 0],
    hipL: [-0.85, 0, 0],
    kneeL: [0.35, 0, 0],
    hipR: [0.6, 0, 0],
    kneeR: [0.9, 0, 0],
  },
  bodyY: 0.0,
};
const RUN_B: Pose = {
  joints: {
    body: [0.18, 0, 0],
    chest: [0.05, -0.12, 0],
    head: [-0.15, 0.1, 0],
    shoulderL: [-0.75, 0, 0.15],
    elbowL: [-0.8, 0, 0],
    shoulderR: [0.7, 0, -0.15],
    elbowR: [-0.9, 0, 0],
    hipL: [0.6, 0, 0],
    kneeL: [0.9, 0, 0],
    hipR: [-0.85, 0, 0],
    kneeR: [0.35, 0, 0],
  },
  bodyY: 0.0,
};
const RUN_UP_A: Pose = { ...RUN_A, joints: { ...RUN_A.joints, kneeR: [1.3, 0, 0] }, bodyY: 0.045 };
const RUN_UP_B: Pose = { ...RUN_B, joints: { ...RUN_B.joints, kneeL: [1.3, 0, 0] }, bodyY: 0.045 };

export const ANIM_RUN: ToyAnimation = {
  duration: 0.56,
  loop: true,
  keys: [
    { t: 0, pose: RUN_A },
    { t: 0.14, pose: RUN_UP_A },
    { t: 0.28, pose: RUN_B },
    { t: 0.42, pose: RUN_UP_B },
  ],
};

/** Golpe da Lâmina: prepara por cima do ombro direito e corta na diagonal. */
export const ANIM_SLASH: ToyAnimation = {
  duration: 0.5,
  loop: false,
  keys: [
    { t: 0, pose: POSE_REST },
    {
      t: 0.14,
      pose: {
        joints: {
          body: [0, 0.35, 0],
          chest: [-0.1, 0.45, 0],
          head: [0, -0.4, 0],
          shoulderR: [-2.4, 0.2, -0.5],
          elbowR: [-1.0, 0, 0],
          shoulderL: [-0.5, 0, 0.5],
          elbowL: [-0.6, 0, 0],
          hipL: [-0.35, 0, 0],
          kneeL: [0.3, 0, 0],
          hipR: [0.25, 0, 0],
          kneeR: [0.25, 0, 0],
        },
        bodyY: -0.02,
      },
    },
    {
      t: 0.26,
      pose: {
        joints: {
          body: [0.12, -0.45, 0],
          chest: [0.2, -0.55, 0],
          head: [0, 0.45, 0],
          shoulderR: [-0.9, -0.6, 0.6],
          elbowR: [-0.2, 0, 0],
          shoulderL: [0.3, 0, 0.6],
          elbowL: [-0.5, 0, 0],
          hipL: [-0.5, 0, 0],
          kneeL: [0.45, 0, 0],
          hipR: [0.35, 0, 0],
          kneeR: [0.3, 0, 0],
        },
        bodyY: -0.05,
      },
    },
    { t: 0.5, pose: POSE_REST },
  ],
};

/** Conjuração: braço esquerdo à frente com a palma aberta (onde nasce o círculo rúnico). */
export const POSE_CAST: Pose = {
  joints: {
    body: [0.05, -0.25, 0],
    chest: [0, -0.2, 0],
    head: [0.05, 0.3, 0],
    shoulderL: [-1.45, 0.25, 0.1],
    elbowL: [-0.15, 0, 0],
    shoulderR: [0.2, 0, -0.35],
    elbowR: [-0.5, 0, 0],
    hipL: [-0.4, 0, 0],
    kneeL: [0.3, 0, 0],
    hipR: [0.3, 0, 0],
    kneeR: [0.2, 0, 0],
  },
  bodyY: -0.03,
};

export const ANIM_CAST: ToyAnimation = {
  duration: 0.7,
  loop: false,
  keys: [
    { t: 0, pose: POSE_REST },
    { t: 0.18, pose: POSE_CAST },
    { t: 0.5, pose: POSE_CAST },
    { t: 0.7, pose: POSE_REST },
  ],
};

export const HERO_ANIMS = {
  idle: ANIM_IDLE,
  run: ANIM_RUN,
  slash: ANIM_SLASH,
  cast: ANIM_CAST,
};
export type HeroAnimName = keyof typeof HERO_ANIMS;
