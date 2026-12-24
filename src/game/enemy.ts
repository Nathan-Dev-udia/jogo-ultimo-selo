import * as THREE from 'three';
import { getTerrainHeight, resolveHorizontalCollision, type CylinderCollider } from './world';
import type { DamageableTarget, SpellAndVfxSystem } from './spells';

export interface EnemyCallbacks {
  onDamagePlayer(amount: number, sourcePos: THREE.Vector3): void;
  onEnemyDefeated(enemy: EnemyEntity): void;
  onBossShake(intensity: number): void;
  /** Golpe pesado no chão (região nova: racha o piso e quebra o que estiver perto). */
  onGroundSlam?(at: THREE.Vector3, radius: number): void;
}

export abstract class EnemyEntity implements DamageableTarget {
  public readonly id: string;
  public readonly name: string;
  public readonly root = new THREE.Group();
  public readonly position = new THREE.Vector3();
  public readonly spawnPos = new THREE.Vector3();
  public readonly isBoss: boolean;
  public centerHeight = 1.4;
  public hitRadius = 1.0;

  public hp: number;
  public readonly maxHp: number;
  public poise: number;
  public readonly maxPoise: number;
  /**
   * Armadura (estilo Hades): fica por cima da vida. Enquanto existe, o inimigo não é empurrado
   * nem interrompido; quando quebra, ele fica atordoado. Zero = sem armadura.
   */
  public armor = 0;
  public maxArmor = 0;
  public alive = true;
  public engaged = false;

  protected yaw = 0;
  protected hitFlash = 0;
  protected staggerTimer = 0;
  protected readonly velocity = new THREE.Vector3();
  protected readonly flashMaterials: THREE.MeshStandardMaterial[] = [];
  protected readonly spells: SpellAndVfxSystem;
  protected readonly callbacks: EnemyCallbacks;

  constructor(
    id: string,
    name: string,
    pos: THREE.Vector3,
    maxHp: number,
    maxPoise: number,
    isBoss: boolean,
    spells: SpellAndVfxSystem,
    callbacks: EnemyCallbacks,
  ) {
    this.id = id;
    this.name = name;
    this.spawnPos.copy(pos);
    this.position.copy(pos);
    this.position.y = getTerrainHeight(pos.x, pos.z);
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.maxPoise = maxPoise;
    this.poise = maxPoise;
    this.isBoss = isBoss;
    this.spells = spells;
    this.callbacks = callbacks;
  }

  public takeDamage(
    amount: number,
    poiseDamage: number,
    sourcePos: THREE.Vector3,
    knockback = 2.0,
  ): boolean {
    if (!this.alive) return false;
    if (this.armor > 0) {
      // O golpe que quebra não passa para a vida
      this.armor = Math.max(0, this.armor - amount);
      this.hitFlash = 0.16;
      this.engaged = true;
      if (this.armor === 0) {
        this.poise = this.maxPoise;
        this.staggerTimer = this.isBoss ? 2.2 : 1.6;
        this.onArmorBroken();
      }
      return true;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.poise -= poiseDamage;
    this.hitFlash = 0.16;
    this.engaged = true;

    const push = this.position.clone().sub(sourcePos);
    push.y = 0;
    if (push.lengthSq() > 0.001) {
      push.normalize();
      const resist = this.isBoss ? 0.35 : 1.0;
      this.velocity.x += push.x * knockback * resist;
      this.velocity.z += push.z * knockback * resist;
    }

    if (this.poise <= 0 && this.hp > 0) {
      this.poise = this.maxPoise;
      this.staggerTimer = this.isBoss ? 0.95 : 0.7;
      this.spells.spawnBurst(
        this.position.clone().add(new THREE.Vector3(0, this.centerHeight, 0)),
        '#ffe066',
        14,
        6.0,
        -6,
        1.15,
      );
    }

    if (this.hp <= 0) {
      this.alive = false;
      this.root.visible = false;
      this.spells.spawnBurst(
        this.position.clone().add(new THREE.Vector3(0, this.centerHeight, 0)),
        this.isBoss ? '#ffb84d' : '#ff68c8',
        this.isBoss ? 40 : 20,
        this.isBoss ? 10 : 6.5,
        -6,
        this.isBoss ? 1.6 : 1.15,
      );
      this.callbacks.onEnemyDefeated(this);
    }
    return true;
  }

  protected onArmorBroken(): void {
    /* os monstros da região nova soltam as placas aqui */
  }

  public reset(): void {
    this.alive = true;
    this.armor = this.maxArmor;
    this.engaged = false;
    this.hp = this.maxHp;
    this.poise = this.maxPoise;
    this.staggerTimer = 0;
    this.hitFlash = 0;
    this.velocity.set(0, 0, 0);
    this.position.copy(this.spawnPos);
    this.position.y = getTerrainHeight(this.spawnPos.x, this.spawnPos.z);
    this.root.position.copy(this.position);
    this.root.visible = true;
  }

  protected updateFlash(dt: number): void {
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    for (const m of this.flashMaterials) {
      if (this.hitFlash > 0) {
        m.emissive.set('#ffffff');
        m.emissiveIntensity = this.hitFlash * 5.0;
      } else {
        m.emissive.set('#000000');
        m.emissiveIntensity = 0;
      }
    }
  }

  public abstract update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    colliders: CylinderCollider[],
  ): void;
}

/**
 * Floating crystal sentinel guarding ruins & the secret chest alcove.
 */
export class CrystalSentinel extends EnemyEntity {
  private readonly body: THREE.Mesh;
  private readonly ring: THREE.Group;
  private readonly coreMat: THREE.MeshStandardMaterial;
  private shootCooldown = 2.0;
  private telegraphTimer = 0;
  private readonly hoverBase = 1.65;

  constructor(
    id: string,
    pos: THREE.Vector3,
    scene: THREE.Scene,
    spells: SpellAndVfxSystem,
    callbacks: EnemyCallbacks,
  ) {
    super(id, 'Sentinela de Cristal', pos, 85, 28, false, spells, callbacks);
    this.centerHeight = 1.65;
    this.hitRadius = 0.9;

    this.coreMat = new THREE.MeshStandardMaterial({
      color: '#d948ff',
      roughness: 0.25,
      metalness: 0.35,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#a39e8d',
      roughness: 0.85,
    });
    this.flashMaterials.push(this.coreMat, stoneMat);

    this.body = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), this.coreMat);
    this.body.scale.set(0.85, 1.45, 0.85);
    this.body.position.y = this.hoverBase;
    this.body.castShadow = true;
    this.root.add(this.body);

    this.ring = new THREE.Group();
    this.ring.position.y = this.hoverBase;
    for (let i = 0; i < 3; i++) {
      const shard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.52, 0.16), stoneMat);
      const a = (i / 3) * Math.PI * 2;
      shard.position.set(Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15);
      shard.rotation.y = -a;
      shard.castShadow = true;
      this.ring.add(shard);
    }
    this.root.add(this.ring);

    const light = new THREE.PointLight('#df52ff', 4.5, 8, 1.7);
    light.position.y = this.hoverBase;
    this.root.add(light);

    this.root.position.copy(this.position);
    scene.add(this.root);
  }

  public override update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    colliders: CylinderCollider[],
  ): void {
    if (!this.alive) return;
    this.updateFlash(dt);

    const toPlayer = playerPos.clone().sub(this.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();

    if (!playerDead && dist < 17) this.engaged = true;

    // Velocity decay & terrain follow
    this.position.addScaledVector(this.velocity, dt);
    this.velocity.multiplyScalar(Math.pow(0.08, dt));
    resolveHorizontalCollision(this.position, this.hitRadius, colliders);
    this.position.y = getTerrainHeight(this.position.x, this.position.z);

    // Floating visuals
    const bob = Math.sin(elapsed * 2.8 + this.spawnPos.x) * 0.2;
    this.body.position.y = this.hoverBase + bob;
    this.body.rotation.y = elapsed * (this.telegraphTimer > 0 ? 5.5 : 1.3);
    this.ring.position.y = this.hoverBase + bob * 0.6;
    this.ring.rotation.y = -elapsed * (this.telegraphTimer > 0 ? 4.2 : 1.6);

    if (this.staggerTimer > 0) {
      this.staggerTimer -= dt;
      this.body.rotation.z = Math.sin(elapsed * 32) * 0.28;
      this.telegraphTimer = 0;
      this.root.position.copy(this.position);
      return;
    }
    this.body.rotation.z = 0;

    if (this.engaged && !playerDead && dist < 24) {
      // Gentle hover positioning around optimal range
      if (dist > 10.5) {
        toPlayer.normalize();
        this.position.x += toPlayer.x * 2.6 * dt;
        this.position.z += toPlayer.z * 2.6 * dt;
      } else if (dist < 6.0) {
        toPlayer.normalize();
        this.position.x -= toPlayer.x * 2.2 * dt;
        this.position.z -= toPlayer.z * 2.2 * dt;
      }

      if (this.telegraphTimer > 0) {
        this.telegraphTimer -= dt;
        this.coreMat.emissive.set('#ff6be0');
        this.coreMat.emissiveIntensity = 1.6 + Math.sin(elapsed * 30) * 0.6;
        if (this.telegraphTimer <= 0) {
          const origin = this.position.clone().add(new THREE.Vector3(0, this.hoverBase, 0));
          const aim = playerPos.clone().add(new THREE.Vector3(0, 1.15, 0)).sub(origin).normalize();
          this.spells.spawnEnemyOrb(origin, aim, 13, 12);
          this.shootCooldown = 2.6 + Math.random() * 0.8;
        }
      } else {
        this.shootCooldown -= dt;
        if (this.shootCooldown <= 0 && dist < 20) {
          this.telegraphTimer = 0.65;
        }
      }
    }

    this.root.position.copy(this.position);
  }
}

type BossAttackType = 'none' | 'cleave' | 'slam' | 'lunge';

/**
 * Boss: Guardião da Clareira Antiga
 * Articulated stone-and-bronze runic knight with 3 telegraphed attacks.
 */
export class GuardianBoss extends EnemyEntity {
  private readonly torsoGroup = new THREE.Group();
  private readonly swordArm = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly bladeGlowMat: THREE.MeshBasicMaterial;
  private readonly coreMat: THREE.MeshStandardMaterial;

  private attackType: BossAttackType = 'none';
  private attackTimer = 0;
  private attackCooldown = 1.6;
  private attackHitDone = false;
  private walkCycle = 0;

  constructor(
    pos: THREE.Vector3,
    scene: THREE.Scene,
    spells: SpellAndVfxSystem,
    callbacks: EnemyCallbacks,
  ) {
    super('boss_guardian', 'Guardião da Clareira Antiga', pos, 420, 75, true, spells, callbacks);
    this.centerHeight = 1.9;
    this.hitRadius = 1.45;

    const stoneMat = new THREE.MeshStandardMaterial({ color: '#787d76', roughness: 0.82, metalness: 0.15 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: '#b88a42', roughness: 0.38, metalness: 0.7 });
    this.coreMat = new THREE.MeshStandardMaterial({
      color: '#ffab33',
      emissive: '#ff7b00',
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    this.flashMaterials.push(stoneMat, bronzeMat);

    // Legs
    const legGeo = new THREE.BoxGeometry(0.62, 1.35, 0.68);
    this.leftLeg.position.set(-0.52, 1.32, 0);
    const lLegMesh = new THREE.Mesh(legGeo, stoneMat);
    lLegMesh.position.y = -0.62;
    lLegMesh.castShadow = true;
    const lKnee = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.25, 0.76), bronzeMat);
    lKnee.position.y = -0.35;
    this.leftLeg.add(lLegMesh, lKnee);

    this.rightLeg.position.set(0.52, 1.32, 0);
    const rLegMesh = lLegMesh.clone();
    const rKnee = lKnee.clone();
    this.rightLeg.add(rLegMesh, rKnee);
    this.root.add(this.leftLeg, this.rightLeg);

    // Torso pivot
    this.torsoGroup.position.y = 1.35;
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 0.55, 8), bronzeMat);
    waist.position.y = 0.22;
    waist.castShadow = true;
    this.torsoGroup.add(waist);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.32, 1.05), stoneMat);
    chest.position.y = 1.05;
    chest.castShadow = true;
    this.torsoGroup.add(chest);

    // Glowing amber rune core in chest
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), this.coreMat);
    core.position.set(0, 1.08, -0.54);
    this.torsoGroup.add(core);
    const coreLight = new THREE.PointLight('#ff9d2e', 5.5, 10, 1.6);
    coreLight.position.set(0, 1.08, -0.9);
    this.torsoGroup.add(coreLight);

    // Floating bronze pauldrons
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.85, 6), bronzeMat);
      pauldron.position.set(side * 1.15, 1.68, 0);
      pauldron.rotation.z = side * -0.55;
      pauldron.castShadow = true;
      this.torsoGroup.add(pauldron);
    }

    // Horned helm
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.68, 7), stoneMat);
    helm.position.y = 2.02;
    helm.castShadow = true;
    this.torsoGroup.add(helm);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: '#ffbb38' }));
    visor.position.set(0, 2.0, -0.4);
    this.torsoGroup.add(visor);
    for (const side of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.65, 6), bronzeMat);
      horn.position.set(side * 0.42, 2.38, 0);
      horn.rotation.z = side * -0.48;
      this.torsoGroup.add(horn);
    }

    // Left arm
    this.leftArm.position.set(-1.18, 1.38, 0);
    const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.25, 0.48), stoneMat);
    lArmMesh.position.y = -0.55;
    lArmMesh.castShadow = true;
    this.leftArm.add(lArmMesh);
    this.torsoGroup.add(this.leftArm);

    // Right arm + massive Runic Greatsword
    this.swordArm.position.set(1.18, 1.38, 0);
    const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.25, 0.48), stoneMat);
    rArmMesh.position.y = -0.55;
    rArmMesh.castShadow = true;
    this.swordArm.add(rArmMesh);

    const sword = new THREE.Group();
    sword.position.set(0, -1.12, -0.2);
    sword.rotation.x = -Math.PI * 0.5;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.24), bronzeMat);
    guard.position.y = 0.08;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.25, 0.14), stoneMat);
    blade.position.y = 1.75;
    blade.castShadow = true;
    this.bladeGlowMat = new THREE.MeshBasicMaterial({
      color: '#ff9d2e',
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bladeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.44, 3.35, 0.22), this.bladeGlowMat);
    bladeGlow.position.y = 1.75;
    sword.add(guard, blade, bladeGlow);
    this.swordArm.add(sword);
    this.torsoGroup.add(this.swordArm);

    this.root.add(this.torsoGroup);
    this.root.position.copy(this.position);
    scene.add(this.root);
  }

  public override reset(): void {
    super.reset();
    this.attackType = 'none';
    this.attackTimer = 0;
    this.attackCooldown = 1.6;
    this.yaw = 0;
    this.root.rotation.y = 0;
    this.torsoGroup.rotation.set(0, 0, 0);
    this.swordArm.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0);
  }

  public override update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    colliders: CylinderCollider[],
  ): void {
    if (!this.alive) return;
    this.updateFlash(dt);

    const toPlayer = playerPos.clone().sub(this.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();

    if (!playerDead && dist < 17.5) this.engaged = true;

    // Velocity & ground placement
    this.position.addScaledVector(this.velocity, dt);
    this.velocity.multiplyScalar(Math.pow(0.06, dt));
    resolveHorizontalCollision(this.position, this.hitRadius, colliders);
    this.position.y = getTerrainHeight(this.position.x, this.position.z);

    if (this.staggerTimer > 0) {
      this.staggerTimer -= dt;
      this.attackType = 'none';
      this.bladeGlowMat.opacity = 0.15;
      this.torsoGroup.rotation.x = -0.25 + Math.sin(elapsed * 26) * 0.08;
      this.swordArm.rotation.set(0.3, 0, 0.3);
      this.root.position.copy(this.position);
      this.root.rotation.y = this.yaw;
      return;
    }

    if (!this.engaged || playerDead) {
      this.bladeGlowMat.opacity = 0.2 + Math.sin(elapsed * 2.2) * 0.08;
      this.torsoGroup.rotation.x = THREE.MathUtils.lerp(this.torsoGroup.rotation.x, 0, dt * 6);
      this.swordArm.rotation.set(
        THREE.MathUtils.lerp(this.swordArm.rotation.x, 0.1, dt * 6),
        0,
        THREE.MathUtils.lerp(this.swordArm.rotation.z, 0.1, dt * 6),
      );
      this.root.position.copy(this.position);
      return;
    }

    const desiredYaw = Math.atan2(-toPlayer.x, -toPlayer.z);

    if (this.attackType === 'none') {
      // Smoothly turn & advance toward player
      this.yaw = dampAngle(this.yaw, desiredYaw, dt * 3.8);
      this.bladeGlowMat.opacity = THREE.MathUtils.lerp(this.bladeGlowMat.opacity, 0.28, dt * 5);
      this.torsoGroup.rotation.set(
        THREE.MathUtils.lerp(this.torsoGroup.rotation.x, 0.08, dt * 6),
        0,
        0,
      );
      this.swordArm.rotation.set(
        THREE.MathUtils.lerp(this.swordArm.rotation.x, -0.35, dt * 6),
        0,
        THREE.MathUtils.lerp(this.swordArm.rotation.z, 0.15, dt * 6),
      );
      this.leftArm.rotation.set(
        THREE.MathUtils.lerp(this.leftArm.rotation.x, -0.25, dt * 6),
        0,
        0,
      );

      if (dist > 3.9) {
        const dir = toPlayer.clone().normalize();
        const spd = dist > 9 ? 4.8 : 3.7;
        this.position.x += dir.x * spd * dt;
        this.position.z += dir.z * spd * dt;
        this.walkCycle += dt * 5.2;
        const sw = Math.sin(this.walkCycle) * 0.48;
        this.leftLeg.rotation.x = sw;
        this.rightLeg.rotation.x = -sw;
      } else {
        this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 8);
        this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 8);
      }

      this.attackCooldown -= dt;
      if (this.attackCooldown <= 0) {
        this.attackTimer = 0;
        this.attackHitDone = false;
        if (dist > 8.2) {
          this.attackType = 'lunge';
        } else if (dist < 5.6 && Math.random() < 0.55) {
          this.attackType = 'cleave';
        } else {
          this.attackType = 'slam';
        }
      }
    } else {
      this.updateAttack(dt, desiredYaw, playerPos, dist);
    }

    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
  }

  private updateAttack(dt: number, desiredYaw: number, playerPos: THREE.Vector3, dist: number): void {
    this.attackTimer += dt;
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    if (this.attackType === 'cleave') {
      // Wind-up (0..0.68), active swing (0.68..0.95), recovery (0.95..1.55)
      if (this.attackTimer < 0.68) {
        this.yaw = dampAngle(this.yaw, desiredYaw, dt * 4.5);
        const t = this.attackTimer / 0.68;
        this.bladeGlowMat.opacity = 0.4 + t * 0.6;
        this.swordArm.rotation.set(-1.3, -1.25 * t, -0.45);
        this.torsoGroup.rotation.y = -0.38 * t;
      } else if (this.attackTimer < 0.95) {
        const t = (this.attackTimer - 0.68) / 0.27;
        this.swordArm.rotation.set(-1.3, -1.25 + t * 2.8, 0.2);
        this.torsoGroup.rotation.y = -0.38 + t * 0.85;
        if (!this.attackHitDone && t > 0.25) {
          this.attackHitDone = true;
          this.callbacks.onBossShake(0.2);
          if (dist < 5.8) {
            const toP = playerPos.clone().sub(this.position);
            toP.y = 0;
            if (toP.normalize().dot(fwd) > -0.2) {
              this.callbacks.onDamagePlayer(22, this.position);
            }
          }
        }
      } else if (this.attackTimer >= 1.55) {
        this.finishAttack(1.35);
      } else {
        this.bladeGlowMat.opacity = Math.max(0.2, this.bladeGlowMat.opacity - dt * 1.4);
      }
    } else if (this.attackType === 'slam') {
      // Overhead telegraph (0..0.85), slam & expanding shockwave (0.85), recovery (0.85..1.85)
      if (this.attackTimer < 0.85) {
        this.yaw = dampAngle(this.yaw, desiredYaw, dt * 3.5);
        const t = this.attackTimer / 0.85;
        this.bladeGlowMat.opacity = 0.45 + t * 0.55;
        this.swordArm.rotation.set(-2.65 * t, 0, -0.1);
        this.leftArm.rotation.set(-2.2 * t, 0, 0.1);
        this.torsoGroup.rotation.x = -0.25 * t;
      } else if (!this.attackHitDone) {
        this.attackHitDone = true;
        this.swordArm.rotation.set(-0.2, 0, 0);
        this.torsoGroup.rotation.x = 0.35;
        const impactPos = this.position.clone().addScaledVector(fwd, 3.0);
        this.spells.spawnBossShockwave(impactPos, 11.2, 22);
        this.callbacks.onBossShake(0.5);
        if (playerPos.distanceTo(impactPos) < 3.6) {
          this.callbacks.onDamagePlayer(26, impactPos);
        }
      } else if (this.attackTimer >= 1.85) {
        this.finishAttack(1.65);
      }
    } else if (this.attackType === 'lunge') {
      if (this.attackTimer < 0.62) {
        this.yaw = dampAngle(this.yaw, desiredYaw, dt * 6);
        const t = this.attackTimer / 0.62;
        this.bladeGlowMat.opacity = 0.45 + t * 0.55;
        this.swordArm.rotation.set(-1.1, 0.25, -0.2);
        this.torsoGroup.rotation.x = -0.2 * t;
      } else if (this.attackTimer < 0.98) {
        this.position.x += fwd.x * 16.5 * dt;
        this.position.z += fwd.z * 16.5 * dt;
        this.swordArm.rotation.set(-1.55, 0, 0);
        this.torsoGroup.rotation.x = 0.32;
        if (!this.attackHitDone && dist < 4.5) {
          this.attackHitDone = true;
          this.callbacks.onDamagePlayer(24, this.position);
          this.callbacks.onBossShake(0.28);
        }
      } else if (this.attackTimer >= 1.65) {
        this.finishAttack(1.4);
      }
    }
  }

  private finishAttack(cooldown: number): void {
    this.attackType = 'none';
    this.attackTimer = 0;
    this.attackCooldown = cooldown;
  }
}

function dampAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}
