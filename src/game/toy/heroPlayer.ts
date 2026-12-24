import * as THREE from 'three';
import { getTerrainHeight, resolveHorizontalCollision, type CylinderCollider } from '../world';
import { createRuneCircleTexture } from '../textures';
import type { DamageableTarget, SpellAndVfxSystem } from '../spells';
import type { SoundFX } from '../audio';
import type { PlayerHudSnapshot } from '../player';
import { ToyHero } from './hero';
import type { HeroAnimName } from './poses';
import type { Expression } from './toyTextures';
import { ITEMS, type ItemDef, type ItemId } from '../items';
import { SwordTrail } from './swordTrail';
import { BLADE_LEVELS, SHIELD, SPELLS, type SpellId } from '../spellbook';

/**
 * Herói jogável estilo brinquedo (substitui o modelo do Tripo nas fases novas).
 *
 * Controle de ação com câmera alta: WASD move, o mouse mira.
 * - Andando, o herói vira para onde anda (giro rápido, com um pouco de embalo).
 * - Ao atacar ou lançar magia, ele vira na hora para o cursor.
 * - Esquiva: rolamento curto e rápido com invulnerabilidade; rolar contra a parede dá "bonk".
 * - O Selo Rúnico cai no ponto do cursor, com alcance máximo.
 * Todos os números ficam em MOVE, para ajustar a sensação num lugar só.
 */
export const MOVE = {
  heroScale: 1.3,
  runSpeed: 7.4,
  accel: 70,
  decel: 55,
  turnRate: 20, // rad/s correndo
  turnRateStill: 30, // rad/s quase parado
  rollTime: 0.36,
  rollSpeedStart: 15,
  rollSpeedEnd: 8,
  rollSteer: 4,
  rollIFrames: [0.02, 0.3] as const,
  rollStamina: 16,
  bonkTime: 0.45,
  /** Alcance máximo do Selo Rúnico a partir do herói. */
  runeRange: 10,
  /** Distância do cursor até um inimigo para o dardo seguir esse inimigo. */
  dartAssist: 2.8,
};

type HeroState = 'free' | 'roll' | 'bonk' | 'slash' | 'cast' | 'hurt' | 'dead';

export interface HeroPlayerCallbacks {
  onHitImpact(heavy: boolean): void;
  /** Um Selo Rúnico foi lançado aqui (as portas rúnicas da fase escutam isto). */
  onRuneSeal(center: THREE.Vector3, radius: number): void;
  onBonk(): void;
  onVortex(center: THREE.Vector3): void;
  /** Terceiro golpe da Lâmina do Selo. */
  onBladeWave(origin: THREE.Vector3, dir: THREE.Vector3, damageScale: number): void;
  onShieldBlock(): void;
  /** A lâmina passou: a região vê o que mais ela atingiu (barris, árvores, muros). */
  onSwing(dir: THREE.Vector3, reach: number, spin: boolean, hitEnemy: boolean): void;
  onDodge(dir: THREE.Vector3): void;
}

const facingOf = (yaw: number, out = new THREE.Vector3()): THREE.Vector3 => out.set(Math.sin(yaw), 0, Math.cos(yaw));
const yawOf = (dx: number, dz: number): number => Math.atan2(dx, dz);
function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Tamanho e brilho da espada em cada nível (usado também no retrato do menu). */
export function applyBladeLook(hero: ToyHero, level: number): void {
  const lv = BLADE_LEVELS[level];
  const sword = hero.root.getObjectByName('sword');
  sword?.scale.setScalar(lv.scale);
  sword?.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    // Só a lâmina de cristal é translúcida; cabo e guarda ficam como estão
    if (level > 0 && m instanceof THREE.MeshStandardMaterial && m.transparent) m.emissive.set(lv.glow);
  });
}

export class ToyHeroPlayer {
  public readonly root = new THREE.Group();
  public readonly hero = new ToyHero();
  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();
  public readonly radius = 0.5;
  /** Direção para onde o herói olha: (sin yaw, 0, cos yaw). */
  public yaw = Math.PI;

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
  public readonly dartManaCost = SPELLS.dardo.mana;
  public readonly runeManaCost = SPELLS.selo.mana;
  /** Nível da espada (índice em BLADE_LEVELS). */
  public bladeLevel = 0;
  public shieldCharges = 0;
  private shieldTime = 0;
  private readonly known = new Set<SpellId>(Object.values(SPELLS).filter((s) => s.starter).map((s) => s.id));
  /** Magia de cada espaço da barra (mesma ordem de SLOT_KEYS). */
  public readonly loadout: Array<SpellId | null> = ['dardo', 'selo', null, null];
  public equippedItem: ItemId | null = 'espiral';
  private readonly items = new Set<ItemId>(['espiral']);
  private readonly cooldowns: Record<SpellId, number> = { dardo: 0, selo: 0, redemoinho: 0, escudo: 0 };
  private readonly shieldRing = new THREE.Group();

  private state: HeroState = 'free';
  private stateTime = 0;
  private stateDuration = 0;
  private speed = 0;
  private readonly knock = new THREE.Vector3();
  private readonly dodgeDir = new THREE.Vector3();
  private iFrames = 0;
  private blink = 0;

  private comboStep = 0;
  private comboWindow = 0;
  private slashHitDone = false;
  private slashHitTime = 0.14;
  private slashCooldown = 0;
  private readonly slashMaxCooldown = 0.24;
  private afterimageTimer = 0;
  private readonly trail: SwordTrail;
  /** Amassa/estica o corpo: 1 no impacto, volta a 0 balançando. */
  private jolt = 0;

  private expression: Expression = 'neutral';
  private faceOverride: Expression | null = null;
  private faceTimer = 0;
  private combatTimer = 0;

  /** Pivô na altura do quadril: o rolamento gira em volta dele. */
  private readonly pivot = new THREE.Group();
  private readonly pivotHeight: number;
  private readonly castRune: THREE.Mesh;
  private readonly castRuneMat: THREE.MeshBasicMaterial;

  constructor(
    scene: THREE.Scene,
    private readonly spells: SpellAndVfxSystem,
    private readonly sfx: SoundFX,
    private readonly callbacks: HeroPlayerCallbacks,
  ) {
    const s = MOVE.heroScale;
    this.pivotHeight = 0.55 * s;
    this.pivot.position.y = this.pivotHeight;
    this.hero.root.scale.setScalar(s);
    this.hero.root.position.y = -this.pivotHeight;
    this.pivot.add(this.hero.root);
    this.root.add(this.pivot);

    const tex = createRuneCircleTexture('#5ef6ff', '#ffe066');
    this.castRuneMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.castRune = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), this.castRuneMat);
    this.castRune.position.set(0.3, 1.0, 0.95);
    this.root.add(this.castRune);

    // Escudo de Cristal: um cristal por carga, girando em volta do herói
    const shardGeo = new THREE.OctahedronGeometry(0.2, 0);
    const shardMat = new THREE.MeshStandardMaterial({ color: '#c4e2ff', emissive: '#3f9cff', emissiveIntensity: 0.8, roughness: 0.2, flatShading: true });
    for (let i = 0; i < SHIELD.charges; i++) {
      const a = (i / SHIELD.charges) * Math.PI * 2;
      const shard = new THREE.Mesh(shardGeo, shardMat);
      shard.position.set(Math.cos(a) * 1.15, 1.0, Math.sin(a) * 1.15);
      shard.scale.set(1, 1.7, 1);
      shard.castShadow = true;
      this.shieldRing.add(shard);
    }
    this.shieldRing.visible = false;
    scene.add(this.shieldRing);

    this.hero.play('idle');
    scene.add(this.root);
    this.trail = new SwordTrail(scene, this.hero.swordTip);
  }

  // ---------------------------------------------------------------------------
  // Estado geral
  // ---------------------------------------------------------------------------
  public get facing(): THREE.Vector3 {
    return facingOf(this.yaw);
  }

  public get isRolling(): boolean {
    return this.state === 'roll';
  }

  public getGroundY(): number {
    return this.position.y;
  }

  public resetAtSpawn(spawn: THREE.Vector3, yaw = Math.PI): void {
    this.position.copy(spawn);
    this.position.y = getTerrainHeight(spawn.x, spawn.z);
    this.velocity.set(0, 0, 0);
    this.knock.set(0, 0, 0);
    this.speed = 0;
    this.yaw = yaw;
    this.hp = this.maxHp;
    this.mana = this.maxMana;
    this.stamina = this.maxStamina;
    this.dead = false;
    this.shieldCharges = 0;
    this.trail.clear();
    this.iFrames = 0.6;
    this.setState('free', 0);
    this.pivot.rotation.set(0, 0, 0);
    this.pivot.position.y = this.pivotHeight;
    this.hero.root.visible = true;
    this.hero.play('idle', true);
    this.syncTransform();
  }

  public healFull(): void {
    this.hp = this.maxHp;
    this.mana = this.maxMana;
    this.stamina = this.maxStamina;
    this.showFace('happy', 1.6);
    this.spells.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.1, 0)), '#6ef6ff', 18, 4.5, 1.5, 1.1);
  }

  // ---------------------------------------------------------------------------
  // Grimório e espada
  // ---------------------------------------------------------------------------
  public knows(id: SpellId): boolean {
    return this.known.has(id);
  }

  /** Aprende e já põe no primeiro espaço vazio. */
  public learn(id: SpellId): void {
    this.known.add(id);
    const free = this.loadout.indexOf(null);
    if (free >= 0 && !this.loadout.includes(id)) this.loadout[free] = id;
    this.mana = this.maxMana;
    this.celebrate();
  }

  /** Põe a magia num espaço; se ela já estava em outro, os dois trocam. */
  public assignSpell(slot: number, id: SpellId | null): void {
    if (id && !this.known.has(id)) return;
    const from = id ? this.loadout.indexOf(id) : -1;
    if (from >= 0) this.loadout[from] = this.loadout[slot];
    this.loadout[slot] = id;
  }

  public hasItem(id: ItemId): boolean {
    return this.items.has(id);
  }

  public equipItem(id: ItemId | null): void {
    if (id === null || this.items.has(id)) this.equippedItem = id;
  }

  public grantItem(id: ItemId): void {
    this.items.add(id);
    this.celebrate();
  }

  private get item(): Partial<ItemDef> {
    return this.equippedItem ? ITEMS[this.equippedItem] : {};
  }

  public cooldownRatio(id: SpellId): number {
    return Math.min(1, this.cooldowns[id] / SPELLS[id].cooldown);
  }

  /** O que falta para evoluir a espada (null = pode evoluir). */
  public bladeBlocker(): string | null {
    const next = BLADE_LEVELS[this.bladeLevel + 1];
    if (!next) return 'Nível máximo';
    if (next.needsRelic && !this.hasRelic) return 'Falta uma relíquia, guardada por algo antigo ao norte.';
    if (this.essences < next.cost) return 'Faltam Essências: vença golems e abra baús.';
    return null;
  }

  public upgradeBlade(): boolean {
    if (this.bladeBlocker() !== null) return false;
    this.bladeLevel++;
    const lv = BLADE_LEVELS[this.bladeLevel];
    this.essences -= lv.cost;
    this.trail.setColor(lv.glow);
    applyBladeLook(this.hero, this.bladeLevel);
    this.celebrate();
    return true;
  }

  /** Gasta mana e inicia a recarga, se a magia puder ser lançada agora. */
  private beginCast(id: SpellId, castTime: number, anim: HeroAnimName): boolean {
    const def = SPELLS[id];
    if (this.dead || this.busy || !this.known.has(id) || this.cooldowns[id] > 0 || this.mana < def.mana) return false;
    this.mana -= def.mana;
    this.cooldowns[id] = def.cooldown * (this.item.cooldownScale ?? 1);
    this.combatTimer = 4;
    this.setState('cast', castTime);
    this.speed = 0;
    this.hero.play(anim, true);
    return true;
  }

  public tryVortex(aim: THREE.Vector3 | null): void {
    if (!this.beginCast('redemoinho', 0.42, 'vortex')) return;
    const center = this.runeTargetFor(aim ?? this.position.clone().addScaledVector(this.facing, 4.2));
    this.facePoint(center);
    this.sfx.playVortex();
    this.callbacks.onVortex(center);
  }

  public tryShield(): void {
    if (!this.beginCast('escudo', 0.28, 'guard')) return;
    this.shieldCharges = SHIELD.charges;
    this.shieldTime = SHIELD.duration;
    this.sfx.playShieldUp();
    this.spells.spawnBurst(this.position.clone().setY(1.1), '#a9d4ff', 14, 4, 0, 0.9);
  }

  public grantDardoTriplo(): void {
    this.maxMana += 40;
    this.mana = this.maxMana;
    this.essences += 3;
    this.crystalUpgraded = true;
    this.celebrate();
  }

  public grantRelic(): void {
    this.hasRelic = true;
    this.essences += 5;
    this.grantItem('reliquia');
  }

  private celebrate(): void {
    this.showFace('happy', 2.5);
    this.spells.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.3, 0)), '#ffe066', 26, 6.2, -3, 1.35);
  }

  public addMana(amount: number): void {
    this.mana = Math.min(this.maxMana, this.mana + amount);
  }

  public showFace(expr: Expression, seconds: number): void {
    this.faceOverride = expr;
    this.faceTimer = seconds;
  }

  private setState(s: HeroState, duration: number): void {
    this.state = s;
    this.stateTime = 0;
    this.stateDuration = duration;
  }

  private get busy(): boolean {
    return this.state !== 'free';
  }

  /** Vira na hora para um ponto do chão (mira do mouse). */
  private facePoint(p: THREE.Vector3 | null): void {
    if (!p) return;
    const dx = p.x - this.position.x;
    const dz = p.z - this.position.z;
    if (dx * dx + dz * dz > 0.01) this.yaw = yawOf(dx, dz);
  }

  // ---------------------------------------------------------------------------
  // Dano
  // ---------------------------------------------------------------------------
  /** Ninguém fere o herói por este tempo (ex.: tiro ainda no ar quando o chefe cai). */
  public protect(seconds: number): void {
    this.iFrames = Math.max(this.iFrames, seconds);
  }

  public takeDamage(amount: number, sourcePos: THREE.Vector3): boolean {
    if (this.dead || this.iFrames > 0) return false;
    if (this.shieldCharges > 0) {
      this.shieldCharges--;
      this.iFrames = 0.45;
      this.jolt = 0.7;
      this.spells.spawnBurst(this.position.clone().setY(1.1), '#a9d4ff', 16, 6, -5, 1);
      this.callbacks.onShieldBlock();
      return false;
    }
    this.hp = Math.max(0, this.hp - amount);
    this.iFrames = 0.85;
    this.blink = 0.85;
    this.combatTimer = 4;
    this.sfx.playPlayerHurt();
    this.callbacks.onHitImpact(true);
    const push = this.position.clone().sub(sourcePos);
    push.y = 0;
    if (push.lengthSq() > 0.001) this.knock.copy(push.normalize().multiplyScalar(7));
    this.spells.spawnBurst(this.position.clone().add(new THREE.Vector3(0, 1.0, 0)), '#ff7a8a', 10, 4.5, -7, 0.9);
    this.pivot.rotation.x = 0;
    this.pivot.position.y = this.pivotHeight;

    if (this.hp <= 0) {
      this.dead = true;
      this.blink = 0;
      this.setState('dead', 0);
      this.hero.play('down', true);
      return true;
    }
    this.jolt = 1;
    this.showFace('surprised', 0.7);
    this.speed = 0;
    this.setState('hurt', 0.28);
    this.hero.play('hurt', true);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Ações (aim = ponto do chão sob o cursor)
  // ---------------------------------------------------------------------------
  /** Esquiva para onde está andando; parado, para onde o mouse aponta. */
  public tryDodge(moveDir: THREE.Vector3, aim: THREE.Vector3 | null): void {
    if (this.dead) return;
    // Dá para cancelar o fim de um golpe ou magia com a esquiva
    const cancelable = (this.state === 'slash' && this.slashHitDone) || (this.state === 'cast' && this.stateTime > 0.15);
    if (this.busy && !cancelable) return;
    const cost = MOVE.rollStamina * (this.item.dodgeCostScale ?? 1);
    if (this.stamina < cost) return;
    this.stamina -= cost;
    this.pivot.rotation.set(0, 0, 0);
    if (moveDir.lengthSq() > 0.05) this.yaw = yawOf(moveDir.x, moveDir.z);
    else this.facePoint(aim);
    facingOf(this.yaw, this.dodgeDir);
    this.setState('roll', MOVE.rollTime);
    this.hero.play('roll', true);
    this.sfx.playDodge();
    this.callbacks.onDodge(this.dodgeDir);
  }

  public tryArcaneSlash(aim: THREE.Vector3 | null): void {
    if (this.dead || this.slashCooldown > 0) return;
    if (this.busy && this.state !== 'slash') return;
    if (this.state === 'slash' && !this.slashHitDone) return;
    this.combatTimer = 4;
    this.comboStep = this.comboWindow > 0 ? (this.comboStep + 1) % 3 : 0;
    this.comboWindow = 0.7;
    const spin = this.comboStep === 2;
    this.setState('slash', spin ? 0.5 : 0.3);
    this.slashHitTime = spin ? 0.22 : this.comboStep === 1 ? 0.09 : 0.13;
    this.slashCooldown = spin ? 0.48 : this.slashMaxCooldown;
    this.slashHitDone = false;
    this.facePoint(aim);
    // Passinho para frente no golpe
    this.speed = spin ? 2.5 : 4.5;
    const anim: HeroAnimName = this.comboStep === 0 ? 'slash' : this.comboStep === 1 ? 'slash2' : 'spin';
    this.hero.play(anim, true);
    this.sfx.playSlash(this.comboStep);
  }

  public tryCrystalDart(aim: THREE.Vector3 | null, enemies: DamageableTarget[]): void {
    if (!this.beginCast('dardo', 0.28, 'dart')) return;
    this.facePoint(aim);
    const origin = this.position.clone().addScaledVector(this.facing, 0.8);
    origin.y += 1.1;
    // Ajuda de mira: se o cursor está em cima de um inimigo, o dardo segue ele
    let target: DamageableTarget | null = null;
    if (aim) {
      let best = MOVE.dartAssist;
      for (const e of enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.position.x - aim.x, e.position.z - aim.z);
        if (d < best + e.hitRadius) {
          best = d;
          target = e;
        }
      }
    }
    const dir = this.facing.clone();
    if (target) {
      const to = target.position.clone().add(new THREE.Vector3(0, target.centerHeight, 0)).sub(origin);
      if (to.lengthSq() > 0.0001) dir.copy(to.normalize());
    }
    if (this.crystalUpgraded) {
      const up = new THREE.Vector3(0, 1, 0);
      for (const ang of [-0.26, 0, 0.26]) this.spells.spawnCrystalDart(origin, dir.clone().applyAxisAngle(up, ang), target, 17, 24);
    } else {
      this.spells.spawnCrystalDart(origin, dir, target, 24, 24);
    }
    this.sfx.playCrystalCast();
    this.spells.spawnBurst(origin, '#7bf7ff', 8, 3.6, 0, 0.75);
  }

  /** Onde o Selo cairia se lançado agora (cursor limitado ao alcance). */
  public runeTargetFor(aim: THREE.Vector3): THREE.Vector3 {
    const c = aim.clone();
    c.y = 0;
    const dx = c.x - this.position.x;
    const dz = c.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d > MOVE.runeRange) {
      c.x = this.position.x + (dx / d) * MOVE.runeRange;
      c.z = this.position.z + (dz / d) * MOVE.runeRange;
    }
    return c;
  }

  public tryRuneSeal(aim: THREE.Vector3 | null): void {
    if (!this.beginCast('selo', 0.5, 'seal')) return;
    const center = aim ? this.runeTargetFor(aim) : this.position.clone().addScaledVector(this.facing, 4.2);
    center.y = 0;
    this.facePoint(center);
    this.sfx.playRuneCharge();
    this.spells.spawnRuneSeal(center, 4.7, 62);
    this.callbacks.onRuneSeal(center, 4.7);
  }

  // ---------------------------------------------------------------------------
  // Atualização
  // ---------------------------------------------------------------------------
  public update(dt: number, moveDir: THREE.Vector3, enemies: DamageableTarget[], colliders: CylinderCollider[]): void {
    this.slashCooldown = Math.max(0, this.slashCooldown - dt);
    for (const id of Object.keys(this.cooldowns) as SpellId[]) this.cooldowns[id] = Math.max(0, this.cooldowns[id] - dt);
    this.shieldTime = Math.max(0, this.shieldTime - dt);
    if (this.shieldTime <= 0) this.shieldCharges = 0;
    this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.iFrames = Math.max(0, this.iFrames - dt);
    this.blink = Math.max(0, this.blink - dt);
    this.faceTimer = Math.max(0, this.faceTimer - dt);
    this.combatTimer = Math.max(0, this.combatTimer - dt);
    this.stateTime += dt;

    if (!this.dead) {
      this.mana = Math.min(this.maxMana, this.mana + 5.5 * dt);
      this.stamina = Math.min(this.maxStamina, this.stamina + (this.state === 'roll' ? 6 : 36) * dt);
    }

    const hasMove = moveDir.lengthSq() > 0.01;
    const move = moveDir.clone();
    const runSpeed = MOVE.runSpeed * (this.item.speedScale ?? 1);
    if (hasMove) move.normalize();
    const p = this.stateDuration > 0 ? Math.min(1, this.stateTime / this.stateDuration) : 0;
    let lift = 0;
    let pitch = 0;

    switch (this.state) {
      case 'dead': {
        this.speed = 0;
        this.velocity.set(0, 0, 0);
        this.pivot.rotation.x = THREE.MathUtils.lerp(this.pivot.rotation.x, -Math.PI / 2, Math.min(1, dt * 8));
        this.pivot.position.y = THREE.MathUtils.lerp(this.pivot.position.y, 0.32, Math.min(1, dt * 8));
        break;
      }
      case 'roll': {
        if (hasMove) this.yaw += THREE.MathUtils.clamp(angleDiff(this.yaw, yawOf(move.x, move.z)), -MOVE.rollSteer * dt, MOVE.rollSteer * dt);
        facingOf(this.yaw, this.dodgeDir);
        this.speed = THREE.MathUtils.lerp(MOVE.rollSpeedStart, MOVE.rollSpeedEnd, p);
        this.velocity.copy(this.dodgeDir).multiplyScalar(this.speed);
        pitch = p * Math.PI * 2;
        if (this.stateTime >= MOVE.rollIFrames[0] && this.stateTime <= MOVE.rollIFrames[1]) this.iFrames = Math.max(this.iFrames, 0.02);
        this.spawnTrail(dt);
        break;
      }
      case 'bonk': {
        this.speed = 0;
        this.velocity.set(0, 0, 0);
        lift = Math.sin(Math.min(1, p * 2) * Math.PI) * 0.25;
        pitch = -Math.sin(Math.min(1, p * 2) * Math.PI) * 0.4;
        break;
      }
      case 'slash':
      case 'cast':
      case 'hurt': {
        // Dá para se mexer devagar durante magias (como lançar andando)
        if (this.state === 'cast' && hasMove) {
          this.velocity.x += (move.x * 2.2 - this.velocity.x) * Math.min(1, dt * 10);
          this.velocity.z += (move.z * 2.2 - this.velocity.z) * Math.min(1, dt * 10);
        } else {
          this.speed = Math.max(0, this.speed - MOVE.decel * 0.4 * dt);
          this.velocity.copy(this.facing).multiplyScalar(this.speed);
        }
        if (this.state === 'slash') this.updateSlashHit(enemies);
        break;
      }
      case 'free': {
        if (hasMove) {
          const want = yawOf(move.x, move.z);
          const diff = angleDiff(this.yaw, want);
          const rate = this.speed < 1.5 ? MOVE.turnRateStill : MOVE.turnRate;
          this.yaw += THREE.MathUtils.clamp(diff, -rate * dt, rate * dt);
          this.speed = Math.min(runSpeed, this.speed + MOVE.accel * dt);
          // Anda na direção pedida (resposta imediata), o corpo acompanha girando
          this.velocity.copy(move).multiplyScalar(this.speed);
        } else {
          this.speed = Math.max(0, this.speed - MOVE.decel * dt);
          const v = this.velocity.length();
          if (v > 0.001) this.velocity.multiplyScalar(this.speed / v);
        }
        break;
      }
    }

    // Fim do estado atual
    if (this.state !== 'free' && this.state !== 'dead' && this.stateDuration > 0 && this.stateTime >= this.stateDuration) {
      const prev = this.state;
      this.setState('free', 0);
      if (prev === 'roll') this.speed = hasMove ? runSpeed : 2;
    }

    // Empurrão (dano) que vai sumindo
    this.knock.multiplyScalar(Math.pow(0.02, dt));

    // Movimento + colisão
    const bx = this.position.x;
    const bz = this.position.z;
    this.position.x += (this.velocity.x + this.knock.x) * dt;
    this.position.z += (this.velocity.z + this.knock.z) * dt;
    const wanted = Math.hypot(this.position.x - bx, this.position.z - bz);
    resolveHorizontalCollision(this.position, this.radius, colliders);
    this.position.y = getTerrainHeight(this.position.x, this.position.z);

    // Bonk: rolou de cara na parede
    if (this.state === 'roll' && p > 0.15 && wanted > 0.05) {
      const got = Math.hypot(this.position.x - bx, this.position.z - bz);
      if (got < wanted * 0.3) this.startBonk();
    }

    if (this.state !== 'dead') {
      this.pivot.rotation.x = pitch;
      this.pivot.position.y = this.pivotHeight + lift;
    }
    this.syncTransform();
    this.shieldRing.visible = this.shieldCharges > 0;
    this.shieldRing.position.copy(this.position);
    this.shieldRing.rotation.y += dt * 2.6;
    this.shieldRing.children.forEach((c, i) => (c.visible = i < this.shieldCharges));
    this.updateAnimation();
    this.updateFace();
    this.hero.root.visible = this.blink <= 0 || Math.floor(this.blink * 14) % 2 === 0;

    // Corpo de borracha: amassa no impacto e volta balançando
    this.jolt = Math.max(0, this.jolt - dt * 4);
    const sq = Math.cos((1 - this.jolt) * 11) * this.jolt;
    const hs = MOVE.heroScale;
    this.hero.root.scale.set(hs * (1 + 0.1 * sq), hs * (1 - 0.14 * sq), hs * (1 + 0.1 * sq));

    // Círculo rúnico na palma: só no Dardo (as outras magias têm o próprio efeito)
    const casting = this.state === 'cast' && this.hero.currentAnim === 'dart';
    this.castRuneMat.opacity = THREE.MathUtils.lerp(this.castRuneMat.opacity, casting ? 0.92 : 0, Math.min(1, dt * 16));
    this.castRune.visible = this.castRuneMat.opacity > 0.02;
    if (this.castRune.visible) this.castRune.rotation.z += dt * 4;

    this.hero.update(dt);
    const cutFrom = this.comboStep === 1 ? 0.02 : 0.08;
    this.trail.update(dt, this.state === 'slash' && this.stateTime >= cutFrom, 0.9 + BLADE_LEVELS[this.bladeLevel].reach * 0.5);
  }

  private startBonk(): void {
    this.setState('bonk', MOVE.bonkTime);
    this.jolt = 1;
    this.knock.copy(this.facing).multiplyScalar(-4.5);
    this.hero.play('hurt', true);
    this.showFace('surprised', 0.8);
    this.spells.spawnBurst(this.position.clone().addScaledVector(this.facing, 0.5).add(new THREE.Vector3(0, 1.1, 0)), '#ffe9a0', 8, 3.5, -6, 0.7);
    this.callbacks.onBonk();
  }

  private spawnTrail(dt: number): void {
    this.afterimageTimer -= dt;
    if (this.afterimageTimer <= 0) {
      this.afterimageTimer = 0.04;
      this.spells.spawnAfterimageMote(this.position, '#64f6ff');
    }
  }

  private updateSlashHit(enemies: DamageableTarget[]): void {
    if (this.slashHitDone || this.stateTime < this.slashHitTime) return;
    this.slashHitDone = true;
    const spin = this.comboStep === 2;
    const blade = BLADE_LEVELS[this.bladeLevel];
    const dmg = Math.round((spin ? 34 : 20) * blade.damage);
    const poise = spin ? 32 : 14;
    const reach = (spin ? 3.0 : 2.7) + blade.reach;
    const fwd = this.facing;
    if (spin && blade.wave) this.callbacks.onBladeWave(this.position.clone().addScaledVector(fwd, 1), fwd, blade.damage);
    let hitAny = false;
    for (const e of enemies) {
      if (!e.alive) continue;
      const toE = e.position.clone().sub(this.position);
      toE.y = 0;
      const d = toE.length();
      if (d > reach + e.hitRadius) continue;
      if (!spin && d > 0.01 && toE.normalize().dot(fwd) < -0.1) continue;
      e.takeDamage(dmg, poise, this.position, spin ? 3.2 : 1.6);
      this.spells.spawnBurst(e.position.clone().add(new THREE.Vector3(0, e.centerHeight, 0)), spin ? '#ffe066' : '#6cf5ff', spin ? 16 : 10, 5.8, -5, 1.05);
      hitAny = true;
    }
    if (hitAny) {
      this.addMana((spin ? 14 : 9) + (this.item.manaOnHit ?? 0));
      this.sfx.playHit(spin);
      this.callbacks.onHitImpact(spin);
    }
    this.callbacks.onSwing(fwd, reach, spin, hitAny);
  }

  private updateAnimation(): void {
    if (this.state !== 'free') return;
    const moving = Math.hypot(this.velocity.x, this.velocity.z) > 0.8;
    const cur = this.hero.currentAnim;
    // Não interrompe golpe/magia que ainda está terminando a pose
    if ((cur === 'slash' || cur === 'slash2' || cur === 'spin' || cur === 'dart' || cur === 'seal' || cur === 'vortex' || cur === 'guard' || cur === 'hurt') && !moving) return;
    this.hero.play(moving ? 'run' : 'idle');
  }

  private updateFace(): void {
    let want: Expression = 'neutral';
    if (this.dead) want = 'tired';
    else if (this.faceTimer > 0 && this.faceOverride) want = this.faceOverride;
    else if (this.combatTimer > 0) want = 'determined';
    else if (this.hp < this.maxHp * 0.3) want = 'tired';
    if (want !== this.expression) {
      this.expression = want;
      this.hero.setExpression(want);
    }
  }

  private syncTransform(): void {
    this.root.position.copy(this.position);
    this.root.rotation.y = this.yaw;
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
      dartCooldownRatio: this.cooldownRatio('dardo'),
      runeCooldownRatio: this.cooldownRatio('selo'),
      dartManaCost: this.dartManaCost,
      runeManaCost: this.runeManaCost,
    };
  }
}
