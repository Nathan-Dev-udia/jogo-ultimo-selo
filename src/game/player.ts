import * as THREE from 'three';
import { getTerrainHeight, resolveHorizontalCollision, type CylinderCollider } from './world';
import { loadGlbModel } from './assetLoader';
import { createRuneCircleTexture } from './textures';
import { fixArmWeightBleed, type ArmBleedFixResult } from './skinFix';
import type { DamageableTarget, SpellAndVfxSystem } from './spells';
import type { SoundFX } from './audio';

export type PlayerAction =
  | 'idle'
  | 'dodge'
  | 'slash'
  | 'cast_dart'
  | 'cast_rune';

export interface PlayerHudSnapshot {
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  stamina: number;
  maxStamina: number;
  essences: number;
  crystalUpgraded: boolean;
  hasRelic: boolean;
  slashCooldownRatio: number;
  dartCooldownRatio: number;
  runeCooldownRatio: number;
  dartManaCost: number;
  runeManaCost: number;
}

export class BattleMagePlayer {
  public readonly root = new THREE.Group();
  public readonly position = new THREE.Vector3(0, 0, 17);
  public readonly velocity = new THREE.Vector3();
  public readonly radius = 0.55;
  public yaw = 0; // Facing direction in radians (0 = -Z)

  // Stats
  public hp = 100;
  public maxHp = 100;
  public mana = 100;
  public maxMana = 100;
  public stamina = 100;
  public maxStamina = 100;
  public essences = 0;
  public crystalUpgraded = false;
  public hasRelic = false;
  public dead = false;

  // Combat costs
  public readonly dartManaCost = 14;
  public readonly runeManaCost = 34;

  // Action & cooldown state
  public action: PlayerAction = 'idle';
  private actionTimer = 0;
  private actionDuration = 0;
  private comboStep = 0;
  private comboWindow = 0;
  private slashHitDone = false;
  private iFrames = 0;
  private hurtFlash = 0;

  private slashCooldown = 0;
  private readonly slashMaxCooldown = 0.32;
  private dartCooldown = 0;
  private readonly dartMaxCooldown = 0.42;
  private runeCooldown = 0;
  private readonly runeMaxCooldown = 2.6;

  private grounded = true;
  private groundY = 0;
  private dodgeDir = new THREE.Vector3(0, 0, -1);
  private afterimageTimer = 0;

  // Blender .glb model + AnimationMixer
  private gltfGroup: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly animActions = new Map<string, THREE.AnimationAction>();
  private currentAnimName = '';
  // Debug de pose (?debug na URL): congela o mixer num frame escolhido
  private debugFrozen = false;
  private armBleedFix: ArmBleedFixResult | null = null;
  private readonly modelMaterials: THREE.MeshStandardMaterial[] = [];

  // Fallback simple silhouette while .glb loads
  private readonly fallbackMesh: THREE.Group;

  // Floating glowing left-hand Rune Cast Circle (matches concept art!)
  private readonly castRuneMesh: THREE.Mesh;
  private readonly castRuneMat: THREE.MeshBasicMaterial;
  private readonly bladeLight: THREE.PointLight;

  private readonly spells: SpellAndVfxSystem;
  private readonly sfx: SoundFX;
  private readonly onHitImpact: (heavy: boolean) => void;

  constructor(
    scene: THREE.Scene,
    spells: SpellAndVfxSystem,
    sfx: SoundFX,
    onHitImpact: (heavy: boolean) => void,
  ) {
    this.spells = spells;
    this.sfx = sfx;
    this.onHitImpact = onHitImpact;

    // Minimal temporary placeholder visible only for the ~50ms while battle_mage.glb loads
    this.fallbackMesh = new THREE.Group();
    const fbBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.9, 4, 8),
      new THREE.MeshStandardMaterial({ color: '#1b3b82', roughness: 0.8 }),
    );
    fbBody.position.y = 0.8;
    fbBody.castShadow = true;
    this.fallbackMesh.add(fbBody);
    this.root.add(this.fallbackMesh);

    // Subtle cyan blade glow further along the blade so face/tunic stay warm
    this.bladeLight = new THREE.PointLight('#22c8ff', 1.2, 5.2, 1.8);
    this.bladeLight.position.set(0.58, 0.86, -0.92);
    this.root.add(this.bladeLight);

    // Floating rune circle summoned in front of the left hand during spells (NO STAFF!)
    const castRuneTex = createRuneCircleTexture('#5ef6ff', '#ffe066');
    castRuneTex.magFilter = THREE.NearestFilter;
    castRuneTex.minFilter = THREE.NearestFilter;
    this.castRuneMat = new THREE.MeshBasicMaterial({
      map: castRuneTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.castRuneMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), this.castRuneMat);
    this.castRuneMesh.position.set(-0.48, 1.32, -0.82);
    this.root.add(this.castRuneMesh);

    // Load Blender-exported Battle Mage (.glb) with dreadlocks & skeletal animations
    void this.loadBattleMageGlb();

    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.groundY = this.position.y;
    this.root.position.copy(this.position);
    scene.add(this.root);
  }

  private async loadBattleMageGlb(): Promise<void> {
    try {
      const gltf = await loadGlbModel('/models/battle_mage.glb');
      const model = gltf.scene;

      // Blender faces -Y -> glTF +Z -> rotate PI on Y so forward aligns with Three.js -Z
      model.rotation.y = Math.PI;

      // Keep smooth LinearFilter + mipmaps on the 2K Tripo3D PBR textures so face/cloth stay crisp & rich!
      model.traverse((obj) => {
        // Solta o manto/faixa do casaco que o auto-rig do Mixamo prendeu nos braços
        if (obj instanceof THREE.SkinnedMesh && obj.name === 'BattleMage_Hero') {
          this.armBleedFix = fixArmWeightBleed(obj);
        }
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (mat instanceof THREE.MeshStandardMaterial) {
              if (!this.modelMaterials.includes(mat)) {
                this.modelMaterials.push(mat);
              }
            }
          }
        }
      });

      this.mixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) {
        const act = this.mixer.clipAction(clip);
        const isLoop = clip.name === 'Idle' || clip.name === 'Run' || clip.name === 'Walk';
        act.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
        act.clampWhenFinished = !isLoop;
        this.animActions.set(clip.name, act);
      }

      this.gltfGroup = model;
      this.fallbackMesh.visible = false;
      this.root.add(model);
      this.playAnim('Idle', 0.05);
    } catch (err) {
      console.error('Failed to load /models/battle_mage.glb:', err);
    }
  }

  private playAnim(name: string, fade = 0.14, forceRestart = false, speed = 1.0): void {
    if (!this.mixer) return;
    let next = this.animActions.get(name);
    if (!next && (name === 'Slash2' || name === 'Slash3')) {
      next = this.animActions.get('Slash1');
    }
    if (!next) return;
    const resolvedName = next.getClip().name;
    if (this.currentAnimName === resolvedName && !forceRestart) {
      next.timeScale = speed;
      return;
    }

    const prev = this.currentAnimName ? this.animActions.get(this.currentAnimName) : undefined;
    next.reset();
    next.enabled = true;
    next.timeScale = speed;
    next.setEffectiveWeight(1);
    if (prev && prev !== next) {
      next.crossFadeFrom(prev, fade, false);
    }
    next.play();
    this.currentAnimName = resolvedName;
  }

  // ---------- Debug de pose ----------
  public debugClipNames(): Array<{ name: string; duration: number }> {
    return [...this.animActions.values()].map((a) => ({ name: a.getClip().name, duration: a.getClip().duration }));
  }

  /** Congela o personagem no clip `name`, no tempo normalizado `t01` (0 = início, 1 = fim). */
  public debugPose(name: string, t01: number): boolean {
    const act = this.animActions.get(name);
    if (!this.mixer || !act) return false;
    this.mixer.stopAllAction();
    act.reset();
    act.enabled = true;
    act.setEffectiveWeight(1);
    act.timeScale = 0;
    act.play();
    act.time = THREE.MathUtils.clamp(t01, 0, 1) * act.getClip().duration;
    this.mixer.update(0);
    this.currentAnimName = name;
    this.debugFrozen = true;
    return true;
  }

  public debugUnfreeze(): void {
    if (!this.debugFrozen) return;
    this.debugFrozen = false;
    const act = this.animActions.get(this.currentAnimName);
    if (act) act.timeScale = 1;
    this.playAnim('Idle', 0.1, true);
  }

  /** Liga/desliga a correção de pesos do manto (comparação antes/depois). */
  public debugSetClothFix(on: boolean): number {
    this.armBleedFix?.setEnabled(on);
    return this.armBleedFix?.changedVertices ?? 0;
  }

  public debugGetModel(): THREE.Group | null {
    return this.gltfGroup;
  }

  public getGroundY(): number {
    return this.groundY;
  }

  public resetAtSpawn(spawnPos: THREE.Vector3): void {
    this.position.copy(spawnPos);
    this.groundY = getTerrainHeight(spawnPos.x, spawnPos.z);
    this.position.y = this.groundY;
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.hp = this.maxHp;
    this.mana = this.maxMana;
    this.stamina = this.maxStamina;
    this.action = 'idle';
    this.actionTimer = 0;
    this.iFrames = 0.6;
    this.dead = false;
    this.root.position.copy(this.position);
    if (this.gltfGroup) this.gltfGroup.rotation.x = 0;
    this.playAnim('Idle', 0.1, true);
  }

  public healFull(): void {
    this.hp = this.maxHp;
    this.mana = this.maxMana;
    this.stamina = this.maxStamina;
    this.spells.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.1, 0)), '#6ef6ff', 18, 4.5, 1.5, 1.1);
    this.spells.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), '#ffe066', 10, 3.8, 1.8, 0.9);
  }

  public grantChestReward(): void {
    this.maxMana += 40;
    this.mana = this.maxMana;
    this.essences += 3;
    this.crystalUpgraded = true;
    this.spells.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.3, 0)), '#ffe066', 24, 6.2, -3, 1.35);
  }

  public addMana(amount: number): void {
    this.mana = Math.min(this.maxMana, this.mana + amount);
  }

  public takeDamage(amount: number, sourcePos: THREE.Vector3): boolean {
    if (this.dead || this.iFrames > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hurtFlash = 0.25;
    this.iFrames = 0.35;
    this.sfx.playPlayerHurt();
    this.onHitImpact(true);

    const push = this.position.clone().sub(sourcePos);
    push.y = 0;
    if (push.lengthSq() > 0.001) {
      push.normalize();
      this.velocity.x += push.x * 6.5;
      this.velocity.z += push.z * 6.5;
    }

    this.spells.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.1, 0)), '#ff5c72', 12, 5.0, -7, 1.0);

    if (this.hp <= 0) {
      this.dead = true;
      this.action = 'idle';
      this.playAnim('Death', 0.14, true, 1.0);
    }
    return true;
  }

  public tryJump(): void {
    if (this.dead || !this.grounded || this.action === 'dodge' || this.action === 'cast_rune') return;
    this.velocity.y = 10.6;
    this.grounded = false;
    this.playAnim('Jump', 0.1, true, 1.0);
  }

  public tryDodge(moveDir: THREE.Vector3): void {
    if (this.dead || this.action === 'dodge' || this.stamina < 24) return;
    this.stamina -= 24;
    this.action = 'dodge';
    this.actionTimer = 0;
    this.actionDuration = 0.42;
    this.iFrames = 0.36;
    this.comboStep = 0;

    if (moveDir.lengthSq() > 0.05) {
      this.dodgeDir.copy(moveDir).normalize();
      this.yaw = Math.atan2(-this.dodgeDir.x, -this.dodgeDir.z);
    } else {
      this.dodgeDir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    }
    this.sfx.playDodge();
    this.playAnim('Dodge', 0.06, true, 1.55);
    this.spells.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 0.5, 0)), '#5cf4ff', 10, 4.2, -2, 0.9);
  }

  public tryArcaneSlash(lockTarget: DamageableTarget | null): void {
    if (this.dead || this.slashCooldown > 0 || this.action === 'dodge' || this.action === 'cast_rune' || this.stamina < 12) {
      return;
    }
    this.stamina -= 12;
    if (this.comboWindow > 0) {
      this.comboStep = (this.comboStep + 1) % 3;
    } else {
      this.comboStep = 0;
    }
    this.comboWindow = 0.88;
    this.action = 'slash';
    this.actionTimer = 0;
    this.actionDuration = this.comboStep === 2 ? 0.44 : 0.3;
    this.slashCooldown = this.comboStep === 2 ? 0.46 : this.slashMaxCooldown;
    this.slashHitDone = false;

    if (lockTarget && lockTarget.alive) {
      const dx = lockTarget.position.x - this.position.x;
      const dz = lockTarget.position.z - this.position.z;
      this.yaw = Math.atan2(-dx, -dz);
    }

    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.velocity.x += fwd.x * (this.comboStep === 2 ? 6.2 : 4.2);
    this.velocity.z += fwd.z * (this.comboStep === 2 ? 6.2 : 4.2);

    const slashAnim = this.comboStep === 0 ? 'Slash1' : this.comboStep === 1 ? 'Slash2' : 'Slash3';
    this.playAnim(slashAnim, 0.08, true, 2.4);
    this.sfx.playSlash(this.comboStep);
    this.spells.spawnSlashArc(this.position, this.yaw, this.comboStep);
  }

  public tryCrystalDart(lockTarget: DamageableTarget | null, cameraForward: THREE.Vector3): void {
    if (this.dead || this.dartCooldown > 0 || this.action === 'dodge' || this.action === 'cast_rune') return;
    if (this.mana < this.dartManaCost) return;

    this.mana -= this.dartManaCost;
    this.dartCooldown = this.dartMaxCooldown;
    this.action = 'cast_dart';
    this.actionTimer = 0;
    this.actionDuration = 0.28;

    let baseDir: THREE.Vector3;
    if (lockTarget && lockTarget.alive) {
      const aim = lockTarget.position.clone().add(new THREE.Vector3(0, lockTarget.centerHeight, 0));
      baseDir = aim.sub(this.position.clone().add(new THREE.Vector3(0, 1.35, 0))).normalize();
      this.yaw = Math.atan2(-baseDir.x, -baseDir.z);
    } else {
      baseDir = cameraForward.clone();
      baseDir.y = Math.max(-0.2, Math.min(0.25, baseDir.y * 0.4));
      baseDir.normalize();
      this.yaw = Math.atan2(-baseDir.x, -baseDir.z);
    }

    const origin = this.position.clone().add(new THREE.Vector3(-Math.sin(this.yaw) * 0.85, 1.38, -Math.cos(this.yaw) * 0.85));

    if (this.crystalUpgraded) {
      const spreads = [-0.26, 0, 0.26];
      const up = new THREE.Vector3(0, 1, 0);
      for (const ang of spreads) {
        const d = baseDir.clone().applyAxisAngle(up, ang);
        this.spells.spawnCrystalDart(origin, d, lockTarget, 17, 24);
      }
    } else {
      this.spells.spawnCrystalDart(origin, baseDir, lockTarget, 24, 24);
    }

    this.playAnim('CastDart', 0.06, true, 1.45);
    this.sfx.playCrystalCast();
    this.spells.spawnBurst(origin, '#7bf7ff', 8, 3.6, 0, 0.75);
  }

  public tryRuneSeal(lockTarget: DamageableTarget | null): void {
    if (this.dead || this.runeCooldown > 0 || this.action === 'dodge' || this.action === 'cast_rune') return;
    if (this.mana < this.runeManaCost) return;

    this.mana -= this.runeManaCost;
    this.runeCooldown = this.runeMaxCooldown;
    this.action = 'cast_rune';
    this.actionTimer = 0;
    this.actionDuration = 0.56;

    let sealCenter: THREE.Vector3;
    if (lockTarget && lockTarget.alive) {
      const dx = lockTarget.position.x - this.position.x;
      const dz = lockTarget.position.z - this.position.z;
      this.yaw = Math.atan2(-dx, -dz);
      const dist = Math.min(11.5, Math.hypot(dx, dz));
      sealCenter = new THREE.Vector3(
        this.position.x - Math.sin(this.yaw) * dist,
        0,
        this.position.z - Math.cos(this.yaw) * dist,
      );
    } else {
      sealCenter = new THREE.Vector3(
        this.position.x - Math.sin(this.yaw) * 4.8,
        0,
        this.position.z - Math.cos(this.yaw) * 4.8,
      );
    }

    this.playAnim('CastRune', 0.1, true, 3.2);
    this.sfx.playRuneCharge();
    this.spells.spawnRuneSeal(sealCenter, 4.7, 62);
  }

  public update(
    dt: number,
    elapsed: number,
    moveDir: THREE.Vector3,
    lockTarget: DamageableTarget | null,
    enemies: DamageableTarget[],
    colliders: CylinderCollider[],
  ): void {
    // Cooldowns & regeneration
    this.slashCooldown = Math.max(0, this.slashCooldown - dt);
    this.dartCooldown = Math.max(0, this.dartCooldown - dt);
    this.runeCooldown = Math.max(0, this.runeCooldown - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);

    if (!this.dead) {
      this.mana = Math.min(this.maxMana, this.mana + 5.5 * dt);
      const stamRegen = this.action === 'dodge' ? 4 : 32;
      this.stamina = Math.min(this.maxStamina, this.stamina + stamRegen * dt);
    }

    // Active action progression
    if (this.action !== 'idle') {
      this.actionTimer += dt;
      if (this.action === 'dodge') {
        this.afterimageTimer -= dt;
        if (this.afterimageTimer <= 0) {
          this.afterimageTimer = 0.045;
          this.spells.spawnAfterimageMote(this.position, '#64f6ff');
        }
      }

      if (this.action === 'slash' && !this.slashHitDone && this.actionTimer >= 0.07) {
        this.slashHitDone = true;
        const dmg = this.comboStep === 2 ? 34 : 20;
        const poise = this.comboStep === 2 ? 32 : 14;
        const reach = this.comboStep === 2 ? 3.8 : 3.35;
        const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        let hitAny = false;

        for (const e of enemies) {
          if (!e.alive) continue;
          const toE = e.position.clone().sub(this.position);
          toE.y = 0;
          const d = toE.length();
          if (d <= reach + e.hitRadius) {
            toE.normalize();
            if (toE.dot(fwd) > -0.15) {
              e.takeDamage(dmg, poise, this.position, this.comboStep === 2 ? 3.2 : 1.6);
              this.spells.spawnBurst(
                e.position.clone().add(new THREE.Vector3(0, e.centerHeight, 0)),
                this.comboStep === 2 ? '#ffe066' : '#6cf5ff',
                this.comboStep === 2 ? 16 : 10,
                5.8,
                -5,
                1.05,
              );
              hitAny = true;
            }
          }
        }
        if (hitAny) {
          this.addMana(this.comboStep === 2 ? 14 : 9);
          this.sfx.playHit(this.comboStep === 2);
          this.onHitImpact(this.comboStep === 2);
        }
      }

      if (this.actionTimer >= this.actionDuration) {
        this.action = 'idle';
        this.actionTimer = 0;
      }
    }

    // Horizontal movement
    const hasMove = moveDir.lengthSq() > 0.01;
    const moveSpeed = this.action === 'slash' ? 2.2 : this.action === 'cast_rune' ? 1.5 : 8.4;

    if (this.dead) {
      this.velocity.x *= 0.85;
      this.velocity.z *= 0.85;
    } else if (this.action === 'dodge') {
      const rollSpeed = 14.5 * (1 - 0.35 * (this.actionTimer / Math.max(0.01, this.actionDuration)));
      this.velocity.x = this.dodgeDir.x * rollSpeed;
      this.velocity.z = this.dodgeDir.z * rollSpeed;
    } else {
      const targetVx = hasMove ? moveDir.x * moveSpeed : 0;
      const targetVz = hasMove ? moveDir.z * moveSpeed : 0;
      const accel = this.grounded ? 14 : 7;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, Math.min(1, accel * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, Math.min(1, accel * dt));

      if (this.action === 'idle') {
        if (lockTarget && lockTarget.alive) {
          const dx = lockTarget.position.x - this.position.x;
          const dz = lockTarget.position.z - this.position.z;
          const targetYaw = Math.atan2(-dx, -dz);
          this.yaw = dampAngle(this.yaw, targetYaw, dt * 12);
        } else if (hasMove) {
          const targetYaw = Math.atan2(-moveDir.x, -moveDir.z);
          this.yaw = dampAngle(this.yaw, targetYaw, dt * 11);
        }
      }
    }

    // Vertical physics
    this.velocity.y -= 26.5 * dt;
    this.position.addScaledVector(this.velocity, dt);
    resolveHorizontalCollision(this.position, this.radius, colliders);

    this.groundY = getTerrainHeight(this.position.x, this.position.z);
    if (this.position.y <= this.groundY) {
      this.position.y = this.groundY;
      this.velocity.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    // Apply transform & update skeletal animation
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.dead) {
      // Death clip holds cleanly on top of ground without sinking/clipping!
      this.playAnim('Death', 0.14);
    } else if (this.action === 'idle') {
      if (this.gltfGroup) this.gltfGroup.rotation.x = THREE.MathUtils.lerp(this.gltfGroup.rotation.x, 0, dt * 8);
      if (!this.grounded) {
        this.playAnim('Jump', 0.12);
      } else if (horizSpeed > 0.8) {
        this.playAnim('Run', 0.14, false, Math.max(0.85, Math.min(1.25, horizSpeed / 7.2)));
      } else {
        this.playAnim('Idle', 0.18, false, 1.0);
      }
    }

    if (this.mixer && !this.debugFrozen) {
      this.mixer.update(dt);
    }

    // Subtle blade light pulse (rich cyan without washing out skin)
    this.bladeLight.intensity = (this.action === 'slash' ? 5.5 : 1.2) + Math.sin(elapsed * 5) * 0.25;

    // Floating left-hand rune circle VFX when casting spells
    const isCasting = this.action === 'cast_dart' || this.action === 'cast_rune';
    const targetAlpha = isCasting ? 0.92 : 0.0;
    this.castRuneMat.opacity = THREE.MathUtils.lerp(this.castRuneMat.opacity, targetAlpha, Math.min(1, dt * 16));
    if (this.castRuneMat.opacity > 0.02) {
      this.castRuneMesh.rotation.z = elapsed * 4.2;
      const scale = this.action === 'cast_rune' ? 1.35 + Math.sin(elapsed * 18) * 0.1 : 0.85;
      this.castRuneMesh.scale.setScalar(scale);
      this.castRuneMesh.position.set(
        -0.42,
        this.action === 'cast_rune' ? 1.72 : 1.32,
        -0.78,
      );
    }

    // Hurt flash feedback on model materials (preserving emission colors on sword/flask)
    for (const m of this.modelMaterials) {
      if (m.name === 'Mat_ArcaneBlade' || m.name === 'Mat_ArcaneBladeCore' || m.name === 'Mat_Potion' || m.name === 'Mat_PotionGold' || m.name === 'Mat_BroochGem') {
        continue;
      }
      if (this.hurtFlash > 0) {
        m.emissive.set('#ff3355');
        m.emissiveIntensity = this.hurtFlash * 2.8;
      } else {
        m.emissive.set('#000000');
        m.emissiveIntensity = 0;
      }
    }
  }

  public getHudSnapshot(): PlayerHudSnapshot {
    return {
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      mana: Math.floor(this.mana),
      maxMana: this.maxMana,
      stamina: Math.floor(this.stamina),
      maxStamina: this.maxStamina,
      essences: this.essences,
      crystalUpgraded: this.crystalUpgraded,
      hasRelic: this.hasRelic,
      slashCooldownRatio: Math.min(1, this.slashCooldown / this.slashMaxCooldown),
      dartCooldownRatio: Math.min(1, this.dartCooldown / this.dartMaxCooldown),
      runeCooldownRatio: Math.min(1, this.runeCooldown / this.runeMaxCooldown),
      dartManaCost: this.dartManaCost,
      runeManaCost: this.runeManaCost,
    };
  }
}

function dampAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}
