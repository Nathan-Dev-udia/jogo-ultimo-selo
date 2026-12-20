import * as THREE from 'three';
import { getTerrainHeight, resolveHorizontalCollision, type CylinderCollider } from './world';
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
  private runCycle = 0;
  private capeSway = 0;
  private afterimageTimer = 0;

  // Articulated body parts
  private readonly bodyPivot = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly capeSegments: THREE.Group[] = [];
  private readonly staffCrystal: THREE.Mesh;
  private readonly staffLight: THREE.PointLight;
  private readonly arcaneBlade: THREE.Group;
  private readonly bladeMat: THREE.MeshBasicMaterial;
  private readonly robeMaterials: THREE.MeshStandardMaterial[] = [];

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

    // Color palette matching OoT 3D vibrancy + Battle Mage cobalt/gold silhouette
    const robeMat = new THREE.MeshStandardMaterial({ color: '#1f4fa3', roughness: 0.72, metalness: 0.08 });
    const robeDarkMat = new THREE.MeshStandardMaterial({ color: '#153470', roughness: 0.78 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#f0c24d', metalness: 0.65, roughness: 0.28 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.85 });
    const shadowFaceMat = new THREE.MeshStandardMaterial({ color: '#0c1324', roughness: 0.9 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#6ff7ff' });
    this.robeMaterials.push(robeMat, robeDarkMat);

    this.root.add(this.bodyPivot);

    // Legs / boots
    const legGeo = new THREE.CylinderGeometry(0.13, 0.14, 0.56, 7);
    const bootGeo = new THREE.BoxGeometry(0.24, 0.16, 0.34);
    this.leftLeg.position.set(-0.18, 0.56, 0);
    const lLeg = new THREE.Mesh(legGeo, robeDarkMat);
    lLeg.position.y = -0.26;
    lLeg.castShadow = true;
    const lBoot = new THREE.Mesh(bootGeo, leatherMat);
    lBoot.position.set(0, -0.49, -0.05);
    lBoot.castShadow = true;
    this.leftLeg.add(lLeg, lBoot);

    this.rightLeg.position.set(0.18, 0.56, 0);
    const rLeg = lLeg.clone();
    const rBoot = lBoot.clone();
    this.rightLeg.add(rLeg, rBoot);
    this.bodyPivot.add(this.leftLeg, this.rightLeg);

    // Flared lower tunic / battle robe skirt
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 0.74, 8), robeMat);
    skirt.position.y = 0.72;
    skirt.castShadow = true;
    skirt.receiveShadow = true;
    this.bodyPivot.add(skirt);

    // Gold hem trim
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.535, 0.09, 8), goldMat);
    hem.position.y = 0.39;
    this.bodyPivot.add(hem);

    // Torso
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.62, 8), robeMat);
    torso.position.y = 1.18;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bodyPivot.add(torso);

    // Gold belt + shoulder mantle
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.1, 8), goldMat);
    belt.position.y = 0.98;
    this.bodyPivot.add(belt);
    const mantle = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.36, 8), robeDarkMat);
    mantle.position.y = 1.48;
    mantle.castShadow = true;
    this.bodyPivot.add(mantle);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 12), goldMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.54;
    this.bodyPivot.add(collar);

    // Hooded head with glowing cyan eyes (forward is -Z)
    this.headGroup.position.set(0, 1.66, 0);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), shadowFaceMat);
    face.position.set(0, 0.02, -0.04);
    this.headGroup.add(face);

    const eyeGeo = new THREE.SphereGeometry(0.042, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.085, 0.03, -0.22);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.085, 0.03, -0.22);
    this.headGroup.add(eyeL, eyeR);

    // Pointed stylized wizard hood
    const hoodMain = new THREE.Mesh(new THREE.SphereGeometry(0.275, 10, 8), robeMat);
    hoodMain.scale.set(1.02, 1.06, 1.15);
    hoodMain.position.set(0, 0.05, 0.05);
    hoodMain.castShadow = true;
    this.headGroup.add(hoodMain);

    const hoodTip = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.52, 7), robeMat);
    hoodTip.position.set(0, 0.14, 0.3);
    hoodTip.rotation.x = Math.PI * 0.42;
    hoodTip.castShadow = true;
    this.headGroup.add(hoodTip);

    const hoodTrim = new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.035, 6, 12), goldMat);
    hoodTrim.position.set(0, 0.02, -0.08);
    this.headGroup.add(hoodTrim);
    this.bodyPivot.add(this.headGroup);

    // Segmented flowing cape (4 articulated segments lagging with velocity)
    let parentObj: THREE.Object3D = this.bodyPivot;
    const widths = [0.68, 0.74, 0.82, 0.88];
    const heights = [0.3, 0.32, 0.34, 0.32];
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group();
      if (i === 0) seg.position.set(0, 1.48, 0.28);
      else seg.position.set(0, -heights[i - 1], 0.01);

      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(widths[i], heights[i], 0.06),
        i === 3 ? robeDarkMat : robeMat,
      );
      cloth.position.y = -heights[i] * 0.5;
      cloth.castShadow = true;
      seg.add(cloth);

      if (i === 3) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(widths[i] + 0.02, 0.06, 0.07), goldMat);
        trim.position.y = -heights[i] + 0.02;
        seg.add(trim);
      }
      parentObj.add(seg);
      this.capeSegments.push(seg);
      parentObj = seg;
    }

    // Left arm + conjured Arcane Blade
    this.leftArm.position.set(-0.39, 1.4, 0);
    const armGeo = new THREE.CylinderGeometry(0.095, 0.12, 0.56, 7);
    const lArmMesh = new THREE.Mesh(armGeo, robeMat);
    lArmMesh.position.y = -0.25;
    lArmMesh.castShadow = true;
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 7), leatherMat);
    lHand.position.y = -0.54;
    this.leftArm.add(lArmMesh, lHand);

    this.arcaneBlade = new THREE.Group();
    this.arcaneBlade.position.set(0, -0.55, -0.08);
    this.arcaneBlade.rotation.x = -Math.PI * 0.5;
    this.bladeMat = new THREE.MeshBasicMaterial({
      color: '#5ef5ff',
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bladeGeo = new THREE.BoxGeometry(0.07, 1.72, 0.22);
    const bladeMesh = new THREE.Mesh(bladeGeo, this.bladeMat);
    bladeMesh.position.y = 0.92;
    const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.36, 4), this.bladeMat);
    bladeTip.position.y = 1.96;
    bladeTip.rotation.y = Math.PI * 0.25;
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.1), goldMat);
    hilt.position.y = 0.04;
    this.arcaneBlade.add(bladeMesh, bladeTip, hilt);
    this.arcaneBlade.scale.setScalar(0.01);
    this.leftArm.add(this.arcaneBlade);
    this.bodyPivot.add(this.leftArm);

    // Right arm + ornate Staff with floating glowing crystal
    this.rightArm.position.set(0.39, 1.4, 0);
    const rArmMesh = new THREE.Mesh(armGeo, robeMat);
    rArmMesh.position.y = -0.25;
    rArmMesh.castShadow = true;
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 7, 7), leatherMat);
    rHand.position.y = -0.54;
    this.rightArm.add(rArmMesh, rHand);

    const staffGroup = new THREE.Group();
    staffGroup.position.set(0, -0.54, -0.08);
    staffGroup.rotation.x = -0.28;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.05, 7), leatherMat);
    shaft.position.y = 0.6;
    shaft.castShadow = true;
    staffGroup.add(shaft);
    const ringTop = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 12), goldMat);
    ringTop.position.y = 1.72;
    staffGroup.add(ringTop);

    this.staffCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.145, 0),
      new THREE.MeshBasicMaterial({ color: '#75f7ff' }),
    );
    this.staffCrystal.position.y = 1.75;
    staffGroup.add(this.staffCrystal);

    this.staffLight = new THREE.PointLight('#4ceeff', 4.0, 8, 1.6);
    this.staffLight.position.set(0, 1.75, 0);
    staffGroup.add(this.staffLight);

    this.rightArm.add(staffGroup);
    this.bodyPivot.add(this.rightArm);

    this.position.y = getTerrainHeight(this.position.x, this.position.z);
    this.groundY = this.position.y;
    this.root.position.copy(this.position);
    scene.add(this.root);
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
    this.bodyPivot.rotation.set(0, 0, 0);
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

    // Small knockback away from source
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
    }
    return true;
  }

  public tryJump(): void {
    if (this.dead || !this.grounded || this.action === 'dodge' || this.action === 'cast_rune') return;
    this.velocity.y = 10.6;
    this.grounded = false;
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

    // Small forward combat lunge
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.velocity.x += fwd.x * (this.comboStep === 2 ? 6.2 : 4.2);
    this.velocity.z += fwd.z * (this.comboStep === 2 ? 6.2 : 4.2);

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
    this.actionDuration = 0.24;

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

    const origin = this.position.clone().add(new THREE.Vector3(-Math.sin(this.yaw) * 0.65, 1.45, -Math.cos(this.yaw) * 0.65));

    if (this.crystalUpgraded) {
      // Upgraded chest spell: 3 fan-homing crystal darts!
      const spreads = [-0.26, 0, 0.26];
      const up = new THREE.Vector3(0, 1, 0);
      for (const ang of spreads) {
        const d = baseDir.clone().applyAxisAngle(up, ang);
        this.spells.spawnCrystalDart(origin, d, lockTarget, 17, 24);
      }
    } else {
      this.spells.spawnCrystalDart(origin, baseDir, lockTarget, 24, 24);
    }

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

      // Apply Arcane Slash melee hitbox during swing peak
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
          // Battle Mage core loop: melee hits restore mana to weave spells!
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

      // Facing yaw: smoothly face lock-on target when strafing, else face movement direction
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

    // Vertical physics (jump & gravity)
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

    // Update rig visuals & procedural animation
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
    this.animateRig(dt, elapsed, lockTarget);
  }

  private animateRig(dt: number, elapsed: number, lockTarget: DamageableTarget | null): void {
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const speedNorm = Math.min(1, horizSpeed / 8.4);

    // Floating spinning staff crystal
    this.staffCrystal.rotation.y = elapsed * 2.5;
    this.staffCrystal.position.y = 1.75 + Math.sin(elapsed * 4) * 0.05;
    this.staffLight.intensity = 4.0 + Math.sin(elapsed * 5) * 0.8 + (this.action === 'cast_rune' ? 10 : 0);

    // Hurt flash tint
    for (const m of this.robeMaterials) {
      if (this.hurtFlash > 0) {
        m.emissive.set('#ff3355');
        m.emissiveIntensity = this.hurtFlash * 3.5;
      } else {
        m.emissive.set('#000000');
        m.emissiveIntensity = 0;
      }
    }

    // Reset default pose softly
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -speedNorm * 0.14, dt * 12);
    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, dt * 12);
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0, dt * 12);

    if (this.dead) {
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -Math.PI * 0.48, dt * 6);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.25, dt * 6);
      return;
    }

    // Leg & arm run cycle
    if (this.grounded && speedNorm > 0.08 && this.action !== 'dodge') {
      this.runCycle += dt * (7.5 + speedNorm * 5.5);
      const swing = Math.sin(this.runCycle) * 0.65 * speedNorm;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.bodyPivot.position.y = Math.abs(Math.cos(this.runCycle)) * 0.07 * speedNorm;
    } else if (!this.grounded) {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0.35, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, -0.25, dt * 10);
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 12);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 12);
    }

    // Action-specific poses
    if (this.action === 'dodge') {
      const t = this.actionTimer / Math.max(0.01, this.actionDuration);
      this.bodyPivot.rotation.x = -t * Math.PI * 2;
      this.bodyPivot.position.y = Math.sin(t * Math.PI) * 0.35;
      this.leftArm.rotation.x = 0.8;
      this.rightArm.rotation.x = 0.8;
    } else if (this.action === 'slash') {
      const t = this.actionTimer / Math.max(0.01, this.actionDuration);
      // Conjured blade blooms brightly during swing
      const bladeAlpha = Math.sin(t * Math.PI);
      this.bladeMat.opacity = Math.min(1, bladeAlpha * 1.4);
      this.arcaneBlade.scale.setScalar(0.85 + bladeAlpha * 0.25);

      if (this.comboStep === 0) {
        this.leftArm.rotation.set(-1.35 + t * 0.5, -0.9 + t * 2.2, 0.35);
      } else if (this.comboStep === 1) {
        this.leftArm.rotation.set(-1.25 + t * 0.4, 1.15 - t * 2.35, -0.35);
      } else {
        this.leftArm.rotation.set(-2.5 + t * 2.35, 0, 0);
        this.bodyPivot.rotation.x = -0.28 + t * 0.55;
      }
      this.rightArm.rotation.set(0.35, 0, -0.25);
    } else if (this.action === 'cast_dart') {
      this.rightArm.rotation.set(-1.55, 0, 0);
      this.leftArm.rotation.set(0.35, 0, 0.15);
    } else if (this.action === 'cast_rune') {
      const t = this.actionTimer / Math.max(0.01, this.actionDuration);
      const lift = t < 0.6 ? THREE.MathUtils.lerp(0, -2.2, t / 0.6) : THREE.MathUtils.lerp(-2.2, -0.7, (t - 0.6) / 0.4);
      this.rightArm.rotation.set(lift, 0, -0.15);
      this.leftArm.rotation.set(-0.9, 0.3, 0.25);
    } else {
      // Idle/run arms + subtle breath
      const swing = this.grounded ? Math.sin(this.runCycle) * 0.42 * speedNorm : 0;
      this.leftArm.rotation.set(
        THREE.MathUtils.lerp(this.leftArm.rotation.x, -swing * 0.7, dt * 10),
        THREE.MathUtils.lerp(this.leftArm.rotation.y, 0, dt * 10),
        THREE.MathUtils.lerp(this.leftArm.rotation.z, 0.18, dt * 10),
      );
      this.rightArm.rotation.set(
        THREE.MathUtils.lerp(this.rightArm.rotation.x, -0.32 + swing * 0.5, dt * 10),
        THREE.MathUtils.lerp(this.rightArm.rotation.y, 0, dt * 10),
        THREE.MathUtils.lerp(this.rightArm.rotation.z, -0.16, dt * 10),
      );
      this.bladeMat.opacity = THREE.MathUtils.lerp(this.bladeMat.opacity, 0, dt * 12);
      if (this.bladeMat.opacity < 0.02) this.arcaneBlade.scale.setScalar(0.01);
    }

    // Head look-at locked target slightly for living feel
    if (lockTarget && lockTarget.alive) {
      this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, -0.08, dt * 8);
    } else {
      this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, Math.sin(elapsed * 2) * 0.02, dt * 8);
    }

    // Segmented cape billowing animation
    const targetCape = 0.16 + speedNorm * 0.85 + (!this.grounded ? 0.35 : 0);
    this.capeSway = THREE.MathUtils.lerp(this.capeSway, targetCape, dt * 8);
    for (let i = 0; i < this.capeSegments.length; i++) {
      const wave = Math.sin(elapsed * (5.2 + speedNorm * 5) - i * 0.85) * (0.06 + speedNorm * 0.08);
      this.capeSegments[i].rotation.x = (i === 0 ? this.capeSway : 0.08 + speedNorm * 0.14) + wave;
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
