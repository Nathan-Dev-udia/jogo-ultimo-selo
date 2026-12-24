import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EnemyEntity, type EnemyCallbacks } from '../enemy';
import { getTerrainHeight, resolveHorizontalCollision, type CylinderCollider } from '../world';
import type { SpellAndVfxSystem } from '../spells';
import { drawSpiral } from './toyTextures';

/**
 * Monstros estilo "brinquedo", da mesma fábrica do herói: formas arredondadas, cores chapadas,
 * rosto desenhado em canvas com expressões trocáveis (calmo, bravo, atordoado).
 *
 * Convenção: o modelo olha para +Z; root.rotation.y = yaw; frente = (sin yaw, 0, cos yaw).
 */

export type MonsterFace = 'calm' | 'angry' | 'dizzy' | 'sleep';
const FACES: MonsterFace[] = ['calm', 'angry', 'dizzy', 'sleep'];

/** Rosto de monstro: fundo escuro e olhos que brilham (cor `eye`). */
function createMonsterFaceTexture(face: MonsterFace, eye: string, plate: string): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = plate;
  ctx.beginPath();
  ctx.roundRect(4, 14, S - 8, S - 28, 34);
  ctx.fill();
  ctx.fillStyle = eye;
  ctx.strokeStyle = eye;
  ctx.lineCap = 'round';
  ctx.shadowColor = eye;
  ctx.shadowBlur = 14;
  for (const side of [-1, 1]) {
    const x = S / 2 + side * 26;
    const y = S / 2 + 2;
    if (face === 'calm') {
      ctx.beginPath();
      ctx.ellipse(x, y, 11, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (face === 'angry') {
      ctx.beginPath();
      ctx.ellipse(x, y + 3, 11, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      // Sobrancelha inclinada para dentro
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x - side * 16, y - 18);
      ctx.lineTo(x + side * 12, y - 8);
      ctx.stroke();
    } else if (face === 'dizzy') {
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(x - 9, y - 9);
      ctx.lineTo(x + 9, y + 9);
      ctx.moveTo(x + 9, y - 9);
      ctx.lineTo(x - 9, y + 9);
      ctx.stroke();
    } else {
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(x, y - 4, 10, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const rb = (w: number, h: number, d: number, r = 0.08): THREE.BufferGeometry =>
  new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.45, h * 0.45, d * 0.45));

function dampAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}

/** Base comum: guarda geometrias/materiais para descartar e troca o rosto. */
export abstract class ToyMonster extends EnemyEntity {
  /** A região atualiza isto todo quadro (as barras de vida olham para a câmera). */
  public static cameraQuat = new THREE.Quaternion();
  /** Avisa todo dano levado, de qualquer origem (lascas, estrela e som ficam com a região). */
  public static onHurt: ((m: ToyMonster, dir: THREE.Vector3, heavy: boolean, armored: boolean) => void) | null = null;

  /** A armadura de um monstro quebrou. */
  public static onArmorBreak: ((m: ToyMonster) => void) | null = null;

  /** Placas que caem quando a armadura quebra. */
  protected readonly armorParts: THREE.Object3D[] = [];
  protected readonly owned: Array<{ dispose(): void }> = [];
  protected readonly faceMat: THREE.MeshBasicMaterial;
  private readonly faceTex = new Map<MonsterFace, THREE.Texture>();
  private face: MonsterFace = 'calm';
  /** 1 no momento do golpe, 0 quando o corpo parou de tremer. */
  private jolt = 0;

  constructor(
    id: string,
    name: string,
    pos: THREE.Vector3,
    maxHp: number,
    maxPoise: number,
    isBoss: boolean,
    spells: SpellAndVfxSystem,
    callbacks: EnemyCallbacks,
    eye: string,
    plate: string,
  ) {
    super(id, name, pos, maxHp, maxPoise, isBoss, spells, callbacks);
    for (const f of FACES) this.faceTex.set(f, this.own(createMonsterFaceTexture(f, eye, plate)));
    this.faceMat = this.own(new THREE.MeshBasicMaterial({ map: this.faceTex.get('calm')!, transparent: true }));
  }

  protected own<T extends { dispose(): void }>(x: T): T {
    this.owned.push(x);
    return x;
  }

  protected part(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Mesh {
    this.own(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  public override takeDamage(amount: number, poiseDamage: number, sourcePos: THREE.Vector3, knockback = 2.0): boolean {
    const armored = this.armor > 0;
    const hit = super.takeDamage(amount, poiseDamage, sourcePos, knockback);
    if (hit) {
      this.jolt = armored ? 0.35 : 1; // de armadura, quase não sente
      const dir = this.position.clone().sub(sourcePos).setY(0);
      if (dir.lengthSq() > 0.001) dir.normalize();
      ToyMonster.onHurt?.(this, dir, amount >= 30, armored);
    }
    return hit;
  }

  protected override onArmorBroken(): void {
    for (const p of this.armorParts) p.visible = false;
    ToyMonster.onArmorBreak?.(this);
  }

  public override reset(): void {
    super.reset();
    for (const p of this.armorParts) p.visible = true;
  }

  /** Clarão de dano mais suave que o do protótipo (a pedra clara estourava em branco). */
  protected override updateFlash(dt: number): void {
    super.updateFlash(dt);
    if (this.hitFlash > 0) for (const m of this.flashMaterials) m.emissiveIntensity = this.hitFlash * 1.8;
    // Amassa e estica como borracha (o chefe, bem menos)
    this.jolt = Math.max(0, this.jolt - dt * 3.2);
    const s = Math.cos((1 - this.jolt) * 14) * this.jolt * (this.isBoss ? 0.35 : 1);
    this.root.scale.set(1 + 0.2 * s, 1 - 0.24 * s, 1 + 0.2 * s);
  }

  protected setFace(f: MonsterFace): void {
    if (f === this.face) return;
    this.face = f;
    this.faceMat.map = this.faceTex.get(f)!;
  }

  protected faceYaw(dx: number, dz: number): number {
    return Math.atan2(dx, dz);
  }

  protected forward(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  public dispose(): void {
    for (const o of this.owned) o.dispose();
    this.root.removeFromParent();
  }
}

// ===========================================================================
// Golem de Cristal (substitui a Sentinela)
// ===========================================================================
type GolemAction = 'none' | 'shoot' | 'punch';

export class CrystalGolem extends ToyMonster {
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armL = new THREE.Group();
  private readonly armR = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly glowMat: THREE.MeshStandardMaterial;
  private readonly hpBar = new THREE.Group();
  private readonly hpFill: THREE.Mesh;
  private readonly armorFill: THREE.Mesh | null = null;

  private action: GolemAction = 'none';
  private actionTimer = 0;
  private actionDone = false;
  private cooldown = 1.6 + Math.random();
  private walk = 0;

  constructor(id: string, pos: THREE.Vector3, scene: THREE.Scene, spells: SpellAndVfxSystem, callbacks: EnemyCallbacks, armored = false) {
    super(id, armored ? 'Golem Couraçado' : 'Golem de Cristal', pos, 85, 28, false, spells, callbacks, '#8ff4ff', '#1c2350');
    this.centerHeight = 1.0;
    this.hitRadius = 0.8;

    const crystal = this.own(new THREE.MeshStandardMaterial({ color: '#8fb0f5', roughness: 0.3, metalness: 0.05, flatShading: true }));
    const crystalDark = this.own(new THREE.MeshStandardMaterial({ color: '#6d86d8', roughness: 0.35, flatShading: true }));
    const crystalLight = this.own(new THREE.MeshStandardMaterial({ color: '#c4d8ff', roughness: 0.25, flatShading: true }));
    this.glowMat = this.own(new THREE.MeshStandardMaterial({ color: '#9fe8ff', emissive: '#3fb8ff', emissiveIntensity: 0.8, roughness: 0.2, flatShading: true }));
    this.flashMaterials.push(crystal, crystalDark, crystalLight);

    const s = 1.15; // escala geral
    this.root.add(this.body);
    this.body.scale.setScalar(s);
    this.body.position.y = 0.62;

    // Tronco: bloco facetado
    const torso = this.part(new THREE.IcosahedronGeometry(0.42, 0), crystal, this.body, 0, 0.12, 0);
    torso.scale.set(1.15, 1.0, 0.95);
    // Cabeça (grande, chibi) com o rosto escuro
    this.head.position.set(0, 0.55, 0.02);
    this.body.add(this.head);
    const skull = this.part(new THREE.DodecahedronGeometry(0.36, 0), crystalLight, this.head);
    skull.scale.set(1.1, 0.95, 1);
    const facePlate = this.part(new THREE.PlaneGeometry(0.46, 0.46), this.faceMat, this.head, 0, -0.02, 0.33);
    facePlate.castShadow = false;
    // Espinhos de cristal nas costas e na cabeça (brilham)
    for (const [x, y, z, rx, rz, h] of [
      [0, 0.33, -0.05, -0.2, 0, 0.32],
      [0.18, 0.25, -0.12, -0.5, -0.5, 0.26],
      [-0.2, 0.22, -0.1, -0.5, 0.6, 0.24],
    ] as const) {
      const spike = this.part(new THREE.ConeGeometry(0.09, h, 5), this.glowMat, this.head, x, y, z);
      spike.rotation.set(rx, 0, rz);
    }
    for (const [x, y, z, rx, rz] of [
      [0.22, 0.34, -0.25, -0.9, -0.4],
      [-0.2, 0.38, -0.27, -0.9, 0.4],
      [0, 0.2, -0.35, -1.2, 0],
    ] as const) {
      const spike = this.part(new THREE.ConeGeometry(0.11, 0.38, 5), this.glowMat, this.body, x, y, z);
      spike.rotation.set(rx, 0, rz);
    }
    // Braços curtos e grossos
    for (const [arm, side] of [
      [this.armL, 1],
      [this.armR, -1],
    ] as const) {
      arm.position.set(side * 0.46, 0.22, 0);
      this.body.add(arm);
      this.part(new THREE.IcosahedronGeometry(0.17, 0), crystalDark, arm, 0, 0, 0);
      const fore = this.part(new THREE.IcosahedronGeometry(0.2, 0), crystal, arm, side * 0.04, -0.3, 0.02);
      fore.scale.set(1, 1.25, 1);
      this.part(new THREE.ConeGeometry(0.06, 0.18, 4), this.glowMat, arm, side * 0.12, 0.08, -0.04).rotation.z = -side * 0.8;
    }
    // Pernas de toco
    for (const [leg, side] of [
      [this.legL, 1],
      [this.legR, -1],
    ] as const) {
      leg.position.set(side * 0.2, -0.22, 0);
      this.body.add(leg);
      const foot = this.part(new THREE.IcosahedronGeometry(0.17, 0), crystalDark, leg, 0, -0.2, 0.03);
      foot.scale.set(1, 0.8, 1.2);
    }

    // Couraça de pedra: elmo, ombreiras e peitoral por cima do cristal
    if (armored) {
      this.maxArmor = this.armor = 60;
      const plate = this.own(new THREE.MeshStandardMaterial({ color: '#cfc6e6', roughness: 0.7 }));
      const trim = this.own(new THREE.MeshStandardMaterial({ color: '#8f86b0', roughness: 0.8 }));
      this.flashMaterials.push(plate, trim);
      const dome = (): THREE.BufferGeometry => new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      const helm = this.part(dome(), plate, this.head, 0, 0.1, -0.02);
      helm.scale.set(0.46, 0.4, 0.44);
      const brim = this.part(rb(0.94, 0.09, 0.9, 0.04), trim, this.head, 0, 0.12, 0);
      const chest = this.part(rb(0.78, 0.44, 0.3, 0.1), plate, this.body, 0, 0.08, 0.3);
      this.armorParts.push(helm, brim, chest);
      for (const [arm, side] of [
        [this.armL, 1],
        [this.armR, -1],
      ] as const) {
        const pad = this.part(dome(), plate, arm, side * 0.05, 0.02, 0);
        pad.scale.set(0.27, 0.24, 0.27);
        this.armorParts.push(pad);
      }
    }

    // Barra de vida (como na cena do concept)
    const bg = this.part(new THREE.PlaneGeometry(1.1, 0.14), this.own(new THREE.MeshBasicMaterial({ color: '#2a2440', depthTest: false })), this.hpBar);
    bg.castShadow = false;
    bg.renderOrder = 10;
    this.hpFill = this.part(new THREE.PlaneGeometry(1.0, 0.08), this.own(new THREE.MeshBasicMaterial({ color: '#ff4d5e', depthTest: false })), this.hpBar, 0, 0, 0.001);
    this.hpFill.castShadow = false;
    this.hpFill.renderOrder = 11;
    if (armored) {
      const abg = this.part(new THREE.PlaneGeometry(1.1, 0.13), this.own(new THREE.MeshBasicMaterial({ color: '#2a2440', depthTest: false })), this.hpBar, 0, 0.14, 0);
      abg.castShadow = false;
      abg.renderOrder = 10;
      this.armorFill = this.part(new THREE.PlaneGeometry(1.0, 0.08), this.own(new THREE.MeshBasicMaterial({ color: '#e6e0fa', depthTest: false })), this.hpBar, 0, 0.14, 0.001);
      this.armorFill.castShadow = false;
      this.armorFill.renderOrder = 11;
    }
    this.hpBar.position.y = 2.25;
    this.hpBar.visible = false;
    this.root.add(this.hpBar);

    this.root.position.copy(this.position);
    scene.add(this.root);
  }

  public override reset(): void {
    super.reset();
    this.action = 'none';
    this.cooldown = 1.6;
    this.hpBar.visible = false;
    this.setFace('calm');
  }

  public override update(dt: number, elapsed: number, playerPos: THREE.Vector3, playerDead: boolean, colliders: CylinderCollider[]): void {
    if (!this.alive) return;
    this.updateFlash(dt);

    const toPlayer = playerPos.clone().sub(this.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const fromHome = Math.hypot(this.position.x - this.spawnPos.x, this.position.z - this.spawnPos.z);
    if (!playerDead && dist < 11 && fromHome < 12) this.engaged = true;
    // Longe demais de casa ou do jogador: desiste e volta para o posto
    if (this.engaged && this.action === 'none' && (dist > 17 || fromHome > 14)) this.engaged = false;

    this.position.addScaledVector(this.velocity, dt);
    this.velocity.multiplyScalar(Math.pow(0.05, dt));

    // Barra de vida: aparece depois do primeiro golpe e sempre olha para a câmera
    this.hpBar.visible = this.hp < this.maxHp || (this.maxArmor > 0 && this.engaged);
    if (this.armorFill) {
      const a = this.armor / this.maxArmor;
      this.armorFill.scale.x = Math.max(0.001, a);
      this.armorFill.position.x = -0.5 * (1 - a);
    }
    this.hpFill.scale.x = Math.max(0.001, this.hp / this.maxHp);
    this.hpFill.position.x = -0.5 * (1 - this.hp / this.maxHp);
    this.hpBar.quaternion.copy(this.root.quaternion).invert().multiply(ToyMonster.cameraQuat);

    const bob = Math.sin(elapsed * 3 + this.spawnPos.x) * 0.02;
    this.glowMat.emissiveIntensity = 0.7 + Math.sin(elapsed * 2.5 + this.spawnPos.z) * 0.2;

    if (this.staggerTimer > 0) {
      this.staggerTimer -= dt;
      this.action = 'none';
      this.setFace('dizzy');
      this.body.rotation.z = Math.sin(elapsed * 28) * 0.18;
      this.finishMove(colliders);
      return;
    }
    this.body.rotation.z = THREE.MathUtils.lerp(this.body.rotation.z, 0, dt * 10);

    if (!this.engaged || playerDead) {
      this.setFace('calm');
      if (fromHome > 0.6) {
        const home = this.spawnPos.clone().sub(this.position).setY(0).normalize();
        this.position.addScaledVector(home, 2.6 * dt);
        this.yaw = dampAngle(this.yaw, this.faceYaw(home.x, home.z), dt * 6);
        this.poseWalk(dt);
      } else {
        this.poseIdle(dt, bob);
      }
      this.finishMove(colliders);
      return;
    }

    const want = this.faceYaw(toPlayer.x, toPlayer.z);
    if (this.action === 'none') {
      this.setFace('calm');
      this.yaw = dampAngle(this.yaw, want, dt * 6);
      let moving = false;
      if (dist > 7.5 || (dist > 2.6 && this.cooldown < 0.6)) {
        const dir = toPlayer.clone().normalize();
        this.position.x += dir.x * 2.6 * dt;
        this.position.z += dir.z * 2.6 * dt;
        moving = true;
      }
      if (moving) this.poseWalk(dt);
      else this.poseIdle(dt, bob);

      this.cooldown -= dt;
      if (this.cooldown <= 0) {
        this.actionTimer = 0;
        this.actionDone = false;
        this.action = dist < 3.2 ? 'punch' : dist < 13 ? 'shoot' : 'none';
        if (this.action === 'none') this.cooldown = 0.5;
      }
    } else {
      this.updateAction(dt, want, playerPos, dist);
    }
    this.finishMove(colliders);
  }

  private updateAction(dt: number, want: number, playerPos: THREE.Vector3, dist: number): void {
    this.actionTimer += dt;
    const t = this.actionTimer;
    this.setFace('angry');
    if (this.action === 'shoot') {
      // Levanta os braços e junta um cristal brilhando (telegrafado)
      if (t < 0.7) {
        this.yaw = dampAngle(this.yaw, want, dt * 8);
        const k = t / 0.7;
        this.armL.rotation.set(-2.6 * k, 0, 0.3 * k);
        this.armR.rotation.set(-2.6 * k, 0, -0.3 * k);
        this.body.rotation.x = -0.2 * k;
        this.glowMat.emissiveIntensity = 0.8 + k * 2.5;
      } else if (!this.actionDone) {
        this.actionDone = true;
        const origin = this.position.clone().add(new THREE.Vector3(0, 1.5, 0)).addScaledVector(this.forward(), 0.5);
        const aim = playerPos.clone().add(new THREE.Vector3(0, 1.0, 0)).sub(origin).normalize();
        this.spells.spawnEnemyOrb(origin, aim, 12, 11);
        this.armL.rotation.set(-0.9, 0, 0.2);
        this.armR.rotation.set(-0.9, 0, -0.2);
        this.body.rotation.x = 0.25;
      } else if (t > 1.15) {
        this.endAction(2.2 + Math.random() * 0.8);
      }
    } else if (this.action === 'punch') {
      // Recua o braço direito e dá um soco com passinho
      if (t < 0.5) {
        this.yaw = dampAngle(this.yaw, want, dt * 8);
        const k = t / 0.5;
        this.armR.rotation.set(0.9 * k, 0, -0.4 * k);
        this.body.rotation.y = 0.5 * k;
      } else if (t < 0.7) {
        const fwd = this.forward();
        this.position.addScaledVector(fwd, 6 * dt);
        this.armR.rotation.set(-1.6, 0, 0);
        this.body.rotation.y = -0.35;
        if (!this.actionDone && t > 0.56) {
          this.actionDone = true;
          this.callbacks.onBossShake(0.12);
          const toP = playerPos.clone().sub(this.position);
          toP.y = 0;
          if (dist < 2.9 && toP.normalize().dot(fwd) > 0.2) this.callbacks.onDamagePlayer(14, this.position);
        }
      } else if (t > 1.2) {
        this.endAction(1.3 + Math.random() * 0.6);
      }
    }
  }

  private endAction(cooldown: number): void {
    this.action = 'none';
    this.cooldown = cooldown;
    this.body.rotation.y = 0;
  }

  private poseIdle(dt: number, bob: number): void {
    const k = Math.min(1, dt * 8);
    for (const g of [this.armL, this.armR, this.legL, this.legR]) {
      g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, 0, k);
      g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, 0, k);
    }
    this.body.rotation.x = THREE.MathUtils.lerp(this.body.rotation.x, 0, k);
    this.body.rotation.y = THREE.MathUtils.lerp(this.body.rotation.y, 0, k);
    this.body.position.y = 0.62 + bob;
  }

  private poseWalk(dt: number): void {
    this.walk += dt * 9;
    const sw = Math.sin(this.walk);
    this.legL.rotation.x = sw * 0.6;
    this.legR.rotation.x = -sw * 0.6;
    this.armL.rotation.x = -sw * 0.5;
    this.armR.rotation.x = sw * 0.5;
    this.body.rotation.z = sw * 0.08; // gingado de brinquedo
    this.body.position.y = 0.62 + Math.abs(Math.cos(this.walk)) * 0.06;
  }

  private finishMove(colliders: CylinderCollider[]): void {
    resolveHorizontalCollision(this.position, this.hitRadius, colliders);
    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
  }
}

// ===========================================================================
// Guardião de Pedra (chefe): começa ajoelhado e acorda com a porta rúnica
// ===========================================================================
type GuardianAttack = 'none' | 'cleave' | 'slam' | 'lunge';

export class StoneGuardian extends ToyMonster {
  private readonly body = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly armR = new THREE.Group(); // espada
  private readonly armL = new THREE.Group();
  private readonly legL = new THREE.Group();
  private readonly legR = new THREE.Group();
  private readonly runeMat: THREE.MeshStandardMaterial;

  private dormant = true;
  private waking = -1;
  private attack: GuardianAttack = 'none';
  private attackTimer = 0;
  private attackHitDone = false;
  private attackCooldown = 1.4;
  private walk = 0;

  constructor(pos: THREE.Vector3, scene: THREE.Scene, spells: SpellAndVfxSystem, callbacks: EnemyCallbacks) {
    super('guardiao', 'Guardião do Santuário', pos, 500, 110, true, spells, callbacks, '#ffd36b', '#20203a');
    this.centerHeight = 1.9;
    this.maxArmor = this.armor = 220; // vida total continua 720
    this.hitRadius = 1.4;

    const stone = this.own(new THREE.MeshStandardMaterial({ color: '#b3a9d0', roughness: 0.75 }));
    const stoneDark = this.own(new THREE.MeshStandardMaterial({ color: '#8f86b0', roughness: 0.8 }));
    const stoneLight = this.own(new THREE.MeshStandardMaterial({ color: '#cfc6e6', roughness: 0.7 }));
    const moss = this.own(new THREE.MeshStandardMaterial({ color: '#5fae45', roughness: 0.95 }));
    this.runeMat = this.own(new THREE.MeshStandardMaterial({ color: '#7ff0e6', emissive: '#22c8c0', emissiveIntensity: 0.4, roughness: 0.3 }));
    // Espiral no peito (símbolo recorrente do mundo)
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const sctx = sc.getContext('2d')!;
    sctx.fillStyle = '#a79ec8';
    sctx.fillRect(0, 0, 128, 128);
    sctx.lineWidth = 12;
    drawSpiral(sctx, 64, 64, 40, '#2fc6bd');
    const spiralTex = this.own(new THREE.CanvasTexture(sc));
    spiralTex.colorSpace = THREE.SRGBColorSpace;
    const spiralMat = this.own(new THREE.MeshStandardMaterial({ map: spiralTex, roughness: 0.7, emissive: '#1a8f8a', emissiveMap: spiralTex, emissiveIntensity: 0.3 }));
    this.flashMaterials.push(stone, stoneDark, stoneLight);

    this.root.add(this.body);
    this.body.position.y = 1.1;

    // Pernas grossas
    for (const [leg, side] of [
      [this.legL, 1],
      [this.legR, -1],
    ] as const) {
      leg.position.set(side * 0.42, 0, 0);
      this.body.add(leg);
      this.part(rb(0.5, 0.7, 0.55, 0.16), stoneDark, leg, 0, -0.35, 0);
      this.part(rb(0.62, 0.32, 0.8, 0.12), stone, leg, 0, -0.92, 0.1);
    }
    // Tronco
    this.torso.position.y = 0.15;
    this.body.add(this.torso);
    this.part(rb(1.5, 1.2, 1.0, 0.3), stone, this.torso, 0, 0.55, 0);
    this.part(rb(1.2, 0.25, 0.9, 0.1), stoneDark, this.torso, 0, 0.0, 0); // cinto
    const emblem = this.part(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 24).rotateX(Math.PI / 2), spiralMat, this.torso, 0, 0.62, 0.5);
    emblem.castShadow = false;
    // Ombreiras com musgo
    for (const side of [-1, 1]) {
      const pad = this.part(new THREE.SphereGeometry(0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), stoneLight, this.torso, side * 0.85, 1.05, 0);
      pad.scale.set(1.1, 0.9, 1.05);
      const m = this.part(new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), moss, this.torso, side * 0.9, 1.22, -0.05);
      m.scale.set(1, 0.35, 0.9);
      this.armorParts.push(pad, m);
    }
    // Cabeça grande (elmo) com o rosto escuro e olhos dourados
    this.head.position.set(0, 1.45, 0.05);
    this.torso.add(this.head);
    this.part(rb(1.05, 0.95, 0.95, 0.35), stoneLight, this.head, 0, 0.35, 0);
    this.part(rb(1.12, 0.18, 1.0, 0.08), stoneDark, this.head, 0, 0.62, 0); // aba do elmo
    const fp = this.part(new THREE.PlaneGeometry(0.78, 0.78), this.faceMat, this.head, 0, 0.28, 0.48);
    fp.castShadow = false;
    this.part(new THREE.ConeGeometry(0.12, 0.42, 6), this.runeMat, this.head, 0, 0.98, 0); // crista de runa
    const mossTop = this.part(new THREE.SphereGeometry(0.32, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), moss, this.head, -0.2, 0.8, -0.1);
    mossTop.scale.set(1.1, 0.3, 1);
    // Braço esquerdo (escudinho redondo)
    this.armL.position.set(0.95, 0.95, 0);
    this.torso.add(this.armL);
    this.part(rb(0.38, 0.75, 0.4, 0.14), stoneDark, this.armL, 0, -0.4, 0);
    this.part(new THREE.SphereGeometry(0.26, 12, 10), stone, this.armL, 0, -0.85, 0.05);
    const shield = this.part(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 20).rotateZ(Math.PI / 2), stoneLight, this.armL, 0.22, -0.7, 0.1);
    shield.castShadow = true;
    this.armorParts.push(shield);
    // Braço direito com a espada de runa
    this.armR.position.set(-0.95, 0.95, 0);
    this.torso.add(this.armR);
    this.part(rb(0.38, 0.75, 0.4, 0.14), stoneDark, this.armR, 0, -0.4, 0);
    this.part(new THREE.SphereGeometry(0.26, 12, 10), stone, this.armR, 0, -0.85, 0.05);
    const sword = new THREE.Group();
    sword.position.set(0, -0.9, 0.12);
    sword.rotation.x = Math.PI / 2; // lâmina para a frente
    this.armR.add(sword);
    this.part(rb(0.14, 0.42, 0.14, 0.05), stoneDark, sword, 0, -0.1, 0); // cabo
    this.part(rb(0.7, 0.14, 0.2, 0.06), stoneLight, sword, 0, 0.15, 0); // guarda
    this.part(rb(0.34, 1.9, 0.12, 0.06), stone, sword, 0, 1.15, 0); // lâmina
    this.part(rb(0.1, 1.6, 0.14, 0.04), this.runeMat, sword, 0, 1.1, 0); // runa brilhando

    this.root.position.copy(this.position);
    // yaw 0 = olhando para +Z (sul), de frente para a porta do santuário
    this.yaw = 0;
    this.root.rotation.y = 0;
    this.poseSleep();
    scene.add(this.root);
  }

  /** Acorda (porta rúnica aberta): levanta em ~1.4 s e começa a lutar. */
  public wake(): void {
    if (!this.dormant || this.waking >= 0) return;
    this.waking = 0;
  }

  public get isDormant(): boolean {
    return this.dormant;
  }

  public override reset(): void {
    super.reset();
    this.attack = 'none';
    this.attackTimer = 0;
    this.attackCooldown = 1.4;
    this.yaw = 0;
    // Se já tinha acordado, volta de pé e de guarda
    if (!this.dormant) this.poseGuard(1);
  }

  private poseSleep(): void {
    this.setFace('sleep');
    this.body.position.y = 0.55;
    this.torso.rotation.set(0.45, 0, 0);
    this.head.rotation.set(0.35, 0, 0);
    this.legL.rotation.set(-1.45, 0, 0);
    this.legR.rotation.set(0.2, 0, 0);
    this.armR.rotation.set(-0.5, 0, -0.1);
    this.armL.rotation.set(-0.2, 0, 0.1);
    this.runeMat.emissiveIntensity = 0.15;
  }

  private poseGuard(k: number): void {
    this.body.position.y = THREE.MathUtils.lerp(this.body.position.y, 1.1, k);
    this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, 0.08, k);
    this.torso.rotation.y = THREE.MathUtils.lerp(this.torso.rotation.y, 0, k);
    this.head.rotation.x = THREE.MathUtils.lerp(this.head.rotation.x, 0, k);
    this.armR.rotation.x = THREE.MathUtils.lerp(this.armR.rotation.x, -0.4, k);
    this.armR.rotation.y = THREE.MathUtils.lerp(this.armR.rotation.y, 0, k);
    this.armR.rotation.z = THREE.MathUtils.lerp(this.armR.rotation.z, -0.15, k);
    this.armL.rotation.x = THREE.MathUtils.lerp(this.armL.rotation.x, -0.3, k);
    this.armL.rotation.z = THREE.MathUtils.lerp(this.armL.rotation.z, 0.1, k);
  }

  public override update(dt: number, elapsed: number, playerPos: THREE.Vector3, playerDead: boolean, colliders: CylinderCollider[]): void {
    if (!this.alive) return;
    this.updateFlash(dt);
    const toPlayer = playerPos.clone().sub(this.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();

    if (this.dormant) {
      if (this.waking < 0) {
        // Respira devagar enquanto dorme
        this.torso.rotation.x = 0.45 + Math.sin(elapsed * 1.2) * 0.03;
        this.root.position.copy(this.position);
        return;
      }
      this.waking += dt;
      const k = Math.min(1, this.waking / 1.4);
      const e = k * k * (3 - 2 * k);
      this.poseGuard(e);
      this.legL.rotation.x = THREE.MathUtils.lerp(-1.45, 0, e);
      this.legR.rotation.x = THREE.MathUtils.lerp(0.2, 0, e);
      this.runeMat.emissiveIntensity = 0.15 + e * 1.0;
      if (k > 0.5) this.setFace('angry');
      this.root.position.copy(this.position);
      if (k >= 1) {
        this.dormant = false;
        this.engaged = true;
        this.callbacks.onBossShake(0.45);
      }
      return;
    }

    this.position.addScaledVector(this.velocity, dt);
    this.velocity.multiplyScalar(Math.pow(0.06, dt));
    if (!playerDead && dist < 18) this.engaged = true;
    this.runeMat.emissiveIntensity = 0.9 + Math.sin(elapsed * 3) * 0.2;

    if (this.staggerTimer > 0) {
      this.staggerTimer -= dt;
      this.attack = 'none';
      this.setFace('dizzy');
      this.torso.rotation.x = -0.25 + Math.sin(elapsed * 26) * 0.08;
      this.armR.rotation.set(0.3, 0, -0.3);
      this.finishMove(colliders);
      return;
    }

    if (!this.engaged || playerDead) {
      this.setFace('calm');
      this.poseGuard(Math.min(1, dt * 5));
      this.finishMove(colliders);
      return;
    }

    const want = this.faceYaw(toPlayer.x, toPlayer.z);
    if (this.attack === 'none') {
      this.setFace('angry');
      this.yaw = dampAngle(this.yaw, want, dt * 3.8);
      this.poseGuard(Math.min(1, dt * 6));
      if (dist > 3.6) {
        const dir = toPlayer.clone().normalize();
        const spd = dist > 9 ? 4.4 : 3.4;
        this.position.x += dir.x * spd * dt;
        this.position.z += dir.z * spd * dt;
        this.walk += dt * 5;
        const sw = Math.sin(this.walk) * 0.45;
        this.legL.rotation.x = sw;
        this.legR.rotation.x = -sw;
        this.body.rotation.z = Math.sin(this.walk) * 0.05;
      } else {
        this.legL.rotation.x = THREE.MathUtils.lerp(this.legL.rotation.x, 0, dt * 8);
        this.legR.rotation.x = THREE.MathUtils.lerp(this.legR.rotation.x, 0, dt * 8);
      }
      this.attackCooldown -= dt;
      if (this.attackCooldown <= 0) {
        this.attackTimer = 0;
        this.attackHitDone = false;
        if (dist > 8) this.attack = 'lunge';
        else if (dist < 5.4 && Math.random() < 0.55) this.attack = 'cleave';
        else this.attack = 'slam';
      }
    } else {
      this.updateAttack(dt, want, playerPos, dist);
    }
    this.finishMove(colliders);
  }

  private updateAttack(dt: number, want: number, playerPos: THREE.Vector3, dist: number): void {
    this.attackTimer += dt;
    const t = this.attackTimer;
    const fwd = this.forward();
    if (this.attack === 'cleave') {
      // Corte largo: espada vai para a direita (telegrafado), depois varre para a esquerda
      if (t < 0.7) {
        this.yaw = dampAngle(this.yaw, want, dt * 4.5);
        const k = t / 0.7;
        this.armR.rotation.set(-1.4, -1.1 * k, -0.5);
        this.torso.rotation.y = -0.5 * k;
        this.runeMat.emissiveIntensity = 1 + k * 2;
      } else if (t < 0.98) {
        const k = (t - 0.7) / 0.28;
        this.armR.rotation.set(-1.4, -1.1 + k * 2.6, -0.2);
        this.torso.rotation.y = -0.5 + k * 1.1;
        if (!this.attackHitDone && k > 0.3) {
          this.attackHitDone = true;
          this.callbacks.onBossShake(0.22);
          const toP = playerPos.clone().sub(this.position);
          toP.y = 0;
          if (dist < 5.6 && toP.normalize().dot(fwd) > -0.2) this.callbacks.onDamagePlayer(22, this.position);
        }
      } else if (t >= 1.55) {
        this.endAttack(1.35);
      }
    } else if (this.attack === 'slam') {
      // Golpe no chão: ergue a espada bem alto e solta uma onda de choque (pule com a esquiva)
      if (t < 0.85) {
        this.yaw = dampAngle(this.yaw, want, dt * 3.5);
        const k = t / 0.85;
        this.armR.rotation.set(-2.9 * k, 0, -0.1);
        this.armL.rotation.set(-2.4 * k, 0, 0.1);
        this.torso.rotation.x = -0.3 * k;
        this.runeMat.emissiveIntensity = 1 + k * 2.5;
      } else if (!this.attackHitDone) {
        this.attackHitDone = true;
        this.armR.rotation.set(-1.2, 0, 0);
        this.armL.rotation.set(-1.0, 0, 0);
        this.torso.rotation.x = 0.45;
        const impact = this.position.clone().addScaledVector(fwd, 3.0);
        this.spells.spawnBossShockwave(impact, 11, 22);
        this.callbacks.onGroundSlam?.(impact, 3.5);
        this.callbacks.onBossShake(0.5);
        if (playerPos.distanceTo(impact) < 3.5) this.callbacks.onDamagePlayer(26, impact);
      } else if (t >= 1.85) {
        this.endAttack(1.6);
      }
    } else if (this.attack === 'lunge') {
      // Investida: se agacha e dispara para a frente
      if (t < 0.62) {
        this.yaw = dampAngle(this.yaw, want, dt * 6);
        const k = t / 0.62;
        this.armR.rotation.set(-1.2, 0.2, -0.2);
        this.torso.rotation.x = 0.25 * k;
        this.body.position.y = 1.1 - 0.2 * k;
      } else if (t < 0.98) {
        this.position.addScaledVector(fwd, 15 * dt);
        this.armR.rotation.set(-1.6, 0, 0);
        this.torso.rotation.x = 0.35;
        if (!this.attackHitDone && dist < 4.2) {
          this.attackHitDone = true;
          this.callbacks.onDamagePlayer(24, this.position);
          this.callbacks.onBossShake(0.28);
        }
      } else if (t >= 1.6) {
        this.endAttack(1.4);
      }
    }
  }

  private endAttack(cooldown: number): void {
    this.attack = 'none';
    this.attackTimer = 0;
    this.attackCooldown = cooldown;
  }

  private finishMove(colliders: CylinderCollider[]): void {
    resolveHorizontalCollision(this.position, this.hitRadius, colliders);
    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
  }
}
