import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ToyCape } from './cape';
import {
  HERO_ANIMS,
  JOINTS,
  POSE_REST,
  applyPose,
  sampleAnimation,
  type HeroAnimName,
  type JointName,
  type Pose,
  type ToyAnimation,
} from './poses';
import {
  EXPRESSIONS,
  createBroochTexture,
  createClothTexture,
  createFaceTexture,
  createSpiralTexture,
  createTunicTexture,
  type Expression,
} from './toyTextures';

/**
 * Battle Mage estilo "brinquedo", montado 100% em código.
 * Referência: ref/concept/Ficha de Personagem_ Aventureiro Místico.png
 *
 * Origem nos pés, olhando para +Z, ~1.45 de altura (proporção chibi: cabeça ≈ 1/3).
 * Hierarquia: root > body(quadril) > chest > head / ombros > cotovelos > mãos; body > quadris > joelhos.
 */

const PALETTE = {
  skin: '#8e5b3c',
  hair: '#2e1d17',
  hairAlt: '#3b261d',
  tunic: '#33409c',
  sleeve: '#3547a8',
  pants: '#262848',
  leather: '#7a4a26',
  leatherDark: '#5e3519',
  glove: '#6e3f22',
  teal: '#178a8f',
  tealLight: '#24a6a8',
  lavender: '#9a95c6',
  gold: '#e0ad3a',
  crystal: '#62c8ff',
  potionBlue: '#3f8dff',
  potionPurple: '#a05cff',
};

function toyMat(color: string, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  // Vinil fosco: rugosidade média, sem metal
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...opts });
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function joint(parent: THREE.Object3D, name: string, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

/** Gerador determinístico (mesmo herói sempre). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class ToyHero {
  public readonly root = new THREE.Group();
  public readonly joints: Record<JointName, THREE.Group>;
  public readonly cape: ToyCape;
  /** Ponto na palma da mão esquerda (onde nasce o círculo rúnico). */
  public readonly castPoint: THREE.Object3D;
  /** Ponta da espada (rastro do golpe). */
  public readonly swordTip: THREE.Object3D;

  private readonly faceMat: THREE.MeshStandardMaterial;
  private readonly faces = new Map<Expression, THREE.Texture>();
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly bodyBaseY = 0.46;
  private anim: ToyAnimation = HERO_ANIMS.idle;
  private animName: HeroAnimName = 'idle';
  private animTime = 0;
  private readonly pose: Pose = { joints: {} };
  private frozen = false;

  constructor() {
    this.root.name = 'ToyHero';
    const track = <T extends { dispose(): void }>(x: T): T => {
      this.disposables.push(x);
      return x;
    };

    // ---------- Materiais ----------
    const tunicTex = track(createTunicTexture());
    const clothTex = track(createClothTexture(PALETTE.tunic));
    const sleeveTex = track(createClothTexture(PALETTE.sleeve));
    const capeTex = track(createSpiralTexture());
    const broochTex = track(createBroochTexture());
    for (const e of EXPRESSIONS) this.faces.set(e, track(createFaceTexture(e)));

    const m = {
      skin: track(toyMat(PALETTE.skin)),
      hair: track(toyMat(PALETTE.hair, { roughness: 0.85 })),
      hairAlt: track(toyMat(PALETTE.hairAlt, { roughness: 0.85 })),
      tunic: track(toyMat('#ffffff', { map: tunicTex, side: THREE.DoubleSide })),
      chest: track(toyMat('#ffffff', { map: clothTex })),
      sleeve: track(toyMat('#ffffff', { map: sleeveTex })),
      pants: track(toyMat(PALETTE.pants)),
      leather: track(toyMat(PALETTE.leather, { roughness: 0.6 })),
      leatherDark: track(toyMat(PALETTE.leatherDark, { roughness: 0.65 })),
      glove: track(toyMat(PALETTE.glove, { roughness: 0.6 })),
      teal: track(toyMat(PALETTE.teal, { roughness: 0.7 })),
      tealLight: track(toyMat(PALETTE.tealLight, { roughness: 0.7 })),
      cape: track(toyMat('#ffffff', { map: capeTex, roughness: 0.75, side: THREE.DoubleSide })),
      lavender: track(toyMat(PALETTE.lavender, { roughness: 0.45 })),
      gold: track(toyMat(PALETTE.gold, { metalness: 0.55, roughness: 0.32 })),
      brooch: track(toyMat('#ffffff', { map: broochTex, roughness: 0.4 })),
      crystal: track(
        toyMat(PALETTE.crystal, {
          emissive: '#1f8cff',
          emissiveIntensity: 0.9,
          roughness: 0.12,
          transparent: true,
          opacity: 0.9,
          flatShading: true,
        }),
      ),
      potionBlue: track(toyMat(PALETTE.potionBlue, { emissive: PALETTE.potionBlue, emissiveIntensity: 0.6, roughness: 0.1 })),
      potionPurple: track(toyMat(PALETTE.potionPurple, { emissive: PALETTE.potionPurple, emissiveIntensity: 0.6, roughness: 0.1 })),
    };
    this.faceMat = track(toyMat('#ffffff', { map: this.faces.get('neutral')! }));

    // ---------- Esqueleto ----------
    const body = joint(this.root, 'body', 0, this.bodyBaseY, 0);
    const chest = joint(body, 'chest', 0, 0.07, 0);
    const head = joint(chest, 'head', 0, 0.27, 0.0);
    const shoulderL = joint(chest, 'shoulderL', 0.215, 0.22, 0);
    const shoulderR = joint(chest, 'shoulderR', -0.215, 0.22, 0);
    const elbowL = joint(shoulderL, 'elbowL', 0, -0.15, 0);
    const elbowR = joint(shoulderR, 'elbowR', 0, -0.15, 0);
    const hipL = joint(body, 'hipL', 0.09, -0.04, 0);
    const hipR = joint(body, 'hipR', -0.09, -0.04, 0);
    const kneeL = joint(hipL, 'kneeL', 0, -0.13, 0);
    const kneeR = joint(hipR, 'kneeR', 0, -0.13, 0);
    this.joints = { body, chest, head, shoulderL, elbowL, shoulderR, elbowR, hipL, kneeL, hipR, kneeR };

    const g = <T extends THREE.BufferGeometry>(x: T): T => track(x);

    // ---------- Pernas e botas ----------
    for (const [hip, knee] of [
      [hipL, kneeL],
      [hipR, kneeR],
    ] as const) {
      hip.add(mesh(g(new THREE.CapsuleGeometry(0.066, 0.06, 4, 10)), m.pants, 0, -0.065, 0));
      knee.add(mesh(g(new THREE.CapsuleGeometry(0.06, 0.06, 4, 10)), m.pants, 0, -0.06, 0));
      knee.add(mesh(g(new THREE.CylinderGeometry(0.075, 0.07, 0.085, 14)), m.leather, 0, -0.15, 0));
      knee.add(mesh(g(new THREE.CylinderGeometry(0.082, 0.082, 0.025, 14)), m.leatherDark, 0, -0.11, 0));
      knee.add(mesh(g(new RoundedBoxGeometry(0.135, 0.115, 0.21, 3, 0.045)), m.leather, 0, -0.23, 0.03));
      knee.add(mesh(g(new RoundedBoxGeometry(0.14, 0.03, 0.215, 2, 0.012)), m.leatherDark, 0, -0.282, 0.03));
    }

    // ---------- Quadril: barra da túnica, cinto, poções ----------
    const skirt = mesh(g(new THREE.CylinderGeometry(0.19, 0.255, 0.27, 24, 1, true)), m.tunic, 0, -0.075, 0);
    skirt.scale.z = 0.82;
    body.add(skirt);
    const belt = mesh(g(new THREE.CylinderGeometry(0.198, 0.198, 0.055, 24)), m.leather, 0, 0.055, 0);
    belt.scale.z = 0.84;
    body.add(belt);
    body.add(mesh(g(new RoundedBoxGeometry(0.08, 0.065, 0.028, 2, 0.01)), m.gold, 0, 0.055, 0.17));
    body.add(mesh(g(new RoundedBoxGeometry(0.045, 0.03, 0.03, 2, 0.006)), m.leatherDark, 0, 0.055, 0.176));
    // Poções penduradas no cinto
    for (const [x, mat] of [
      [-0.17, m.potionBlue],
      [0.175, m.potionPurple],
    ] as const) {
      const p = new THREE.Group();
      p.position.set(x, -0.01, 0.085);
      p.add(mesh(g(new THREE.SphereGeometry(0.046, 16, 12)), mat, 0, -0.035, 0));
      p.add(mesh(g(new THREE.CylinderGeometry(0.016, 0.02, 0.03, 10)), mat, 0, 0.012, 0));
      p.add(mesh(g(new THREE.CylinderGeometry(0.019, 0.019, 0.018, 10)), m.leatherDark, 0, 0.034, 0));
      p.add(mesh(g(new THREE.TorusGeometry(0.022, 0.006, 6, 12)), m.gold, 0, 0.02, 0));
      body.add(p);
    }

    // ---------- Tronco ----------
    chest.add(mesh(g(new RoundedBoxGeometry(0.38, 0.27, 0.28, 4, 0.07)), m.chest, 0, 0.13, 0));
    // Faixa de acabamento lavanda na frente da túnica
    chest.add(mesh(g(new RoundedBoxGeometry(0.04, 0.24, 0.02, 2, 0.008)), m.lavender, 0.045, 0.12, 0.138));
    // Correia diagonal com fivelinha
    const strap = mesh(g(new RoundedBoxGeometry(0.05, 0.42, 0.022, 2, 0.008)), m.leather, 0, 0.14, 0.145);
    strap.rotation.z = -0.78;
    chest.add(strap);
    chest.add(mesh(g(new THREE.CylinderGeometry(0.018, 0.018, 0.01, 12).rotateX(Math.PI / 2)), m.gold, 0.08, 0.205, 0.158));
    // Lenço/capuz teal em volta do pescoço
    const scarf = mesh(g(new THREE.TorusGeometry(0.135, 0.068, 10, 22)), m.teal, 0, 0.275, 0.0);
    scarf.rotation.x = Math.PI / 2;
    scarf.scale.set(1.05, 1, 1);
    chest.add(scarf);
    const hood = mesh(g(new THREE.SphereGeometry(0.17, 18, 12)), m.teal, 0, 0.31, -0.13);
    hood.scale.set(1.12, 0.8, 0.75);
    chest.add(hood);
    // Pontas do lenço caindo no peito
    const tail = mesh(g(new RoundedBoxGeometry(0.1, 0.12, 0.04, 2, 0.02)), m.tealLight, 0.06, 0.2, 0.14);
    tail.rotation.z = 0.25;
    chest.add(tail);
    // Broche da espiral
    const brooch = mesh(g(new THREE.CylinderGeometry(0.052, 0.052, 0.024, 20).rotateX(Math.PI / 2)), [m.gold, m.brooch, m.gold], 0, 0.245, 0.19);
    chest.add(brooch);
    chest.add(mesh(g(new THREE.TorusGeometry(0.054, 0.01, 8, 24)), m.gold, 0, 0.245, 0.2));

    // ---------- Braços ----------
    const castPoint = new THREE.Object3D();
    const swordTip = new THREE.Object3D();
    for (const [shoulder, elbow, side] of [
      [shoulderL, elbowL, 1],
      [shoulderR, elbowR, -1],
    ] as const) {
      // Ombreira de pedra lavanda
      const pad = mesh(g(new THREE.SphereGeometry(0.088, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62)), m.lavender, side * 0.012, 0.0, 0);
      pad.scale.set(1.12, 1.05, 1.1);
      shoulder.add(pad);
      shoulder.add(mesh(g(new THREE.CapsuleGeometry(0.056, 0.07, 4, 10)), m.sleeve, 0, -0.07, 0));
      elbow.add(mesh(g(new THREE.CapsuleGeometry(0.054, 0.05, 4, 10)), m.sleeve, 0, -0.03, 0));
      elbow.add(mesh(g(new THREE.CylinderGeometry(0.066, 0.06, 0.085, 14)), m.leather, 0, -0.075, 0));
      const hand = joint(elbow, side > 0 ? 'handL' : 'handR', 0, -0.145, 0.005);
      const fist = mesh(g(new THREE.SphereGeometry(0.068, 16, 12)), m.glove);
      fist.scale.set(0.95, 1.05, 0.9);
      hand.add(fist);
      // Polegar
      hand.add(mesh(g(new THREE.SphereGeometry(0.026, 10, 8)), m.glove, -side * 0.045, 0.01, 0.04));

      if (side > 0) {
        castPoint.position.set(0, -0.06, 0.03);
        hand.add(castPoint);
      } else {
        const sword = this.buildSword(m.crystal, m.gold, m.leatherDark, g, swordTip);
        sword.rotation.x = 2.35; // lâmina para a frente e para baixo, como na ficha
        hand.add(sword);
      }
    }
    this.castPoint = castPoint;
    this.swordTip = swordTip;

    // ---------- Cabeça ----------
    head.add(mesh(g(new THREE.SphereGeometry(0.24, 40, 28)), this.faceMat, 0, 0.25, 0));
    for (const side of [-1, 1]) {
      const ear = mesh(g(new THREE.SphereGeometry(0.05, 12, 10)), m.skin, side * 0.232, 0.24, -0.005);
      ear.scale.set(0.5, 1, 0.8);
      head.add(ear);
      const ring = mesh(g(new THREE.TorusGeometry(0.02, 0.0065, 8, 16)), m.gold, side * 0.243, 0.198, 0.0);
      ring.rotation.y = Math.PI / 2;
      head.add(ring);
    }
    this.buildHair(head, m.hair, m.hairAlt, g);

    // ---------- Capa com física ----------
    this.cape = new ToyCape(chest, m.cape, {
      cols: 7,
      rows: 9,
      topY: 0.25,
      topRadiusX: 0.17,
      topRadiusZ: 0.17,
      length: 0.6,
      bottomSpread: 0.11,
      arc: 2.4,
      collider: [
        [0.3, 0.2, 0.17],
        [0.0, 0.21, 0.17],
        [-0.07, 0.235, 0.205],
        [-0.33, 0.275, 0.24],
      ],
    });
    this.root.add(this.cape.mesh);

    this.setPose(POSE_REST);
  }

  private buildSword(
    crystal: THREE.Material,
    gold: THREE.Material,
    grip: THREE.Material,
    g: <T extends THREE.BufferGeometry>(x: T) => T,
    tip: THREE.Object3D,
  ): THREE.Group {
    const sword = new THREE.Group();
    sword.name = 'sword';
    // Lâmina de cristal hexagonal
    const shape = new THREE.Shape();
    shape.moveTo(-0.032, 0);
    shape.lineTo(0.032, 0);
    shape.lineTo(0.04, 0.3);
    shape.lineTo(0, 0.4);
    shape.lineTo(-0.04, 0.3);
    shape.closePath();
    const bladeGeo = g(new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 1 }));
    bladeGeo.translate(0, 0, -0.006);
    sword.add(mesh(bladeGeo, crystal, 0, 0.035, 0));
    // Guarda dourada com pontas
    sword.add(mesh(g(new RoundedBoxGeometry(0.15, 0.03, 0.04, 2, 0.01)), gold, 0, 0.022, 0));
    for (const s of [-1, 1]) {
      const p = mesh(g(new THREE.ConeGeometry(0.018, 0.045, 8)), gold, s * 0.085, 0.035, 0);
      p.rotation.z = -s * 0.6;
      sword.add(p);
    }
    sword.add(mesh(g(new THREE.CylinderGeometry(0.017, 0.017, 0.09, 10)), grip, 0, -0.035, 0));
    sword.add(mesh(g(new THREE.SphereGeometry(0.024, 12, 10)), gold, 0, -0.085, 0));
    tip.position.set(0, 0.43, 0);
    sword.add(tip);
    return sword;
  }

  /** Touca de cabelo + ~50 dreads gerados em código (tubos curvos com ponta arredondada). */
  private buildHair(
    head: THREE.Group,
    matA: THREE.Material,
    matB: THREE.Material,
    g: <T extends THREE.BufferGeometry>(x: T) => T,
  ): void {
    const center = new THREE.Vector3(0, 0.25, 0);
    const cap = mesh(g(new THREE.SphereGeometry(0.252, 32, 16, 0, Math.PI * 2, 0, 1.25)), matA, 0, 0.25, 0);
    cap.rotation.x = -0.32; // linha do cabelo mais alta na testa, mais baixa na nuca
    head.add(cap);

    const rand = seeded(7);
    const geosA: THREE.BufferGeometry[] = [];
    const geosB: THREE.BufferGeometry[] = [];
    const count = 84;
    const up = new THREE.Vector3(0, 1, 0);
    const capTilt = new THREE.Matrix4().makeRotationX(-0.32);

    for (let i = 0; i < count; i++) {
      // Pontos espalhados na touca (espiral de Fibonacci na calota)
      const t = (i + 0.5) / count;
      const polar = Math.acos(1 - t * (1 - Math.cos(1.15)));
      const az = i * 2.39996 + rand() * 0.3;
      const dirLocal = new THREE.Vector3(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az));
      const dir = dirLocal.applyMatrix4(capTilt).normalize();
      const front = dir.z > 0.35 && dir.y < 0.8; // mechas da franja
      const back = dir.z < -0.2;

      const root = center.clone().addScaledVector(dir, 0.235);
      const len = (front ? 0.13 : back ? 0.24 : 0.19) * (0.85 + rand() * 0.3);
      const out = dir.clone().multiplyScalar(len * 0.55);
      // Gravidade: mechas de trás e dos lados caem; as da frente sobem e curvam sobre a testa
      const droop = front ? -0.02 : back ? 0.16 : 0.08 + (1 - dir.y) * 0.08;
      const p1 = root.clone().addScaledVector(dir, 0.05);
      const p2 = root.clone().add(out).addScaledVector(up, front ? 0.03 : 0.02 - droop * 0.35);
      const tip = root
        .clone()
        .addScaledVector(dir, len * (front ? 0.85 : 0.75))
        .addScaledVector(up, -droop)
        .add(new THREE.Vector3((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.04));
      if (front) tip.z += 0.03;
      const curve = new THREE.CatmullRomCurve3([root, p1, p2, tip]);
      const r = 0.032 + rand() * 0.008;
      const tube = new THREE.TubeGeometry(curve, 10, r, 7, false);
      const end = new THREE.SphereGeometry(r, 8, 6).translate(tip.x, tip.y, tip.z);
      const merged = mergeGeometries([tube.toNonIndexed(), end.toNonIndexed()]);
      tube.dispose();
      end.dispose();
      if (merged) (rand() > 0.5 ? geosA : geosB).push(merged);
    }
    for (const [list, mat] of [
      [geosA, matA],
      [geosB, matB],
    ] as const) {
      const merged = mergeGeometries(list);
      list.forEach((x) => x.dispose());
      if (merged) head.add(mesh(g(merged), mat));
    }
  }

  // ---------- API ----------

  public setExpression(expr: Expression): void {
    const tex = this.faces.get(expr);
    if (tex) this.faceMat.map = tex;
  }

  /** Pose fixa (fichas, cutscenes). Congela a animação até o próximo play(). */
  public setPose(pose: Pose): void {
    applyPose(this.joints, pose, this.bodyBaseY);
    this.frozen = true;
  }

  public play(name: HeroAnimName, restart = false): void {
    if (this.animName === name && !restart && !this.frozen) return;
    this.anim = HERO_ANIMS[name];
    this.animName = name;
    this.animTime = 0;
    this.frozen = false;
  }

  public get currentAnim(): HeroAnimName {
    return this.animName;
  }

  /** Coloca a animação num instante exato e congela (debug/fichas). */
  public poseAt(name: HeroAnimName, time: number): void {
    sampleAnimation(HERO_ANIMS[name], time, this.pose);
    this.setPose(this.pose);
  }

  public update(dt: number): void {
    if (!this.frozen) {
      this.animTime += dt;
      if (!this.anim.loop && this.animTime >= this.anim.duration) {
        this.play('idle', true);
      }
      sampleAnimation(this.anim, this.animTime, this.pose);
      applyPose(this.joints, this.pose, this.bodyBaseY);
    }
    this.root.updateMatrixWorld(true);
    this.cape.update(dt);
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.cape.mesh.geometry.dispose();
  }
}

export { JOINTS };
