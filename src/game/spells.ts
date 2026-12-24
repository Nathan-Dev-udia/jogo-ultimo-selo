import * as THREE from 'three';
import { createRuneCircleTexture } from './textures';
import { getTerrainHeight, isShotBlocked } from './world';

export interface DamageableTarget {
  id: string;
  name: string;
  position: THREE.Vector3;
  centerHeight: number;
  hitRadius: number;
  alive: boolean;
  takeDamage(amount: number, poiseDamage: number, sourcePos: THREE.Vector3, knockback?: number): boolean;
}

export interface CombatFeedback {
  /** Regiões claras: pilar do Selo translúcido em vez de brilho somado (que estourava em branco). */
  brightWorld?: boolean;
  /** Região nova: o projétil bateu num objeto da fase? (o protótipo não usa) */
  shotHitsWorld?(pos: THREE.Vector3, vel: THREE.Vector3): boolean;
  hitstop(seconds: number): void;
  shake(intensity: number): void;
  onPlayerSpellHit(manaGain: number, heavy: boolean): void;
  onEnemyProjectileHitPlayer(damage: number, sourcePos: THREE.Vector3): void;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  scaleStart: number;
  scaleEnd: number;
}

interface SlashVfx {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  lightColor: string;
  lightIntensity: number;
  life: number;
  maxLife: number;
  spinDir: number;
}

interface HomingProjectile {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  target: DamageableTarget | null;
  damage: number;
  poise: number;
  life: number;
  isEnemy: boolean;
  hitRadius: number;
  trailTimer: number;
}

interface RuneSeal {
  circle: THREE.Mesh;
  circleMat: THREE.MeshBasicMaterial;
  pillar: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  lightIntensity: number;
  center: THREE.Vector3;
  radius: number;
  chargeTime: number;
  elapsed: number;
  detonated: boolean;
  damage: number;
  poise: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  center: THREE.Vector3;
  radius: number;
  maxRadius: number;
  speed: number;
  height: number;
  damage: number;
  hitPlayer: boolean;
}

/** Transparência do pilar: cheia embaixo, sumindo no alto. */
function createPillarFade(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0.3, '#000000');
  g.addColorStop(1, '#ffffff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}

export class SpellAndVfxSystem {
  private readonly scene: THREE.Scene;
  private readonly feedback: CombatFeedback;
  private readonly runeTex: THREE.CanvasTexture;
  private readonly pillarFade: THREE.CanvasTexture | null;
  /** Multiplica o brilho do pilar e da luz do Selo. */
  private readonly power: number;

  private readonly sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private readonly crystalGeo = new THREE.OctahedronGeometry(0.26, 0);
  private readonly enemyOrbGeo = new THREE.IcosahedronGeometry(0.32, 0);

  // Materiais compartilhados dos projéteis (evita alocar e vazar material a cada disparo)
  private readonly dartCoreMat = new THREE.MeshBasicMaterial({ color: '#9cfaff' });
  private readonly dartHaloMat = new THREE.MeshBasicMaterial({
    color: '#22c7ff',
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private readonly enemyOrbMat = new THREE.MeshBasicMaterial({ color: '#ff52b8' });
  private readonly enemyHaloMat = new THREE.MeshBasicMaterial({
    color: '#ff9d3b',
    transparent: true,
    opacity: 0.45,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Piscina fixa de luzes: evita adicionar/remover PointLight na cena e recompilar shaders
  private readonly lightPool: THREE.PointLight[] = [];
  private readonly tmpLightPos = new THREE.Vector3();

  private particles: Particle[] = [];
  private slashes: SlashVfx[] = [];
  private projectiles: HomingProjectile[] = [];
  private runeSeals: RuneSeal[] = [];
  private shockwaves: ShockwaveRing[] = [];

  constructor(scene: THREE.Scene, feedback: CombatFeedback) {
    this.scene = scene;
    this.feedback = feedback;
    this.pillarFade = feedback.brightWorld ? createPillarFade() : null;
    this.power = feedback.brightWorld ? 0.55 : 1;
    this.runeTex = createRuneCircleTexture('#4ff3ff', '#ffd966');
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 10, 1.6);
      this.lightPool.push(l);
      this.scene.add(l);
    }
  }

  private syncLights(): void {
    let idx = 0;
    const take = (x: number, y: number, z: number, color: string, intensity: number, distance: number, decay: number): void => {
      if (idx >= this.lightPool.length || intensity <= 0) return;
      const l = this.lightPool[idx++];
      l.position.set(x, y, z);
      l.color.set(color);
      l.intensity = intensity;
      l.distance = distance;
      l.decay = decay;
    };

    for (const r of this.runeSeals) {
      take(r.center.x, r.center.y + 1.8, r.center.z, '#52f2ff', r.lightIntensity, 15, 1.5);
    }
    for (const s of this.slashes) {
      s.group.updateMatrixWorld();
      this.tmpLightPos.set(0, 0.2, -1.7);
      s.group.localToWorld(this.tmpLightPos);
      take(this.tmpLightPos.x, this.tmpLightPos.y, this.tmpLightPos.z, s.lightColor, s.lightIntensity, 8, 1.8);
    }
    for (const p of this.projectiles) {
      if (p.isEnemy) {
        take(p.pos.x, p.pos.y, p.pos.z, '#ff52b8', 5, 6.5, 1.8);
      } else {
        take(p.pos.x, p.pos.y, p.pos.z, '#4ceeff', 4.5, 6, 1.8);
      }
    }

    for (; idx < this.lightPool.length; idx++) {
      this.lightPool[idx].intensity = 0;
    }
  }

  public spawnBurst(
    origin: THREE.Vector3,
    color: string | number,
    count = 12,
    speed = 5.5,
    gravity = -8,
    scale = 1.0,
  ): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(origin);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = speed * (0.45 + Math.random() * 0.75);
      const vel = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.abs(Math.cos(phi)) * spd * 0.9 + 1.4,
        Math.sin(phi) * Math.sin(theta) * spd,
      );
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.3,
        gravity,
        scaleStart: scale * (0.8 + Math.random() * 0.6),
        scaleEnd: 0.05,
      });
    }
  }

  public spawnAfterimageMote(origin: THREE.Vector3, color = '#5cf4ff'): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sparkGeo, mat);
    mesh.position.set(
      origin.x + (Math.random() - 0.5) * 0.6,
      origin.y + 0.3 + Math.random() * 1.1,
      origin.z + (Math.random() - 0.5) * 0.6,
    );
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 0.9, (Math.random() - 0.5) * 0.8),
      life: 0,
      maxLife: 0.35 + Math.random() * 0.15,
      gravity: 0.5,
      scaleStart: 1.15,
      scaleEnd: 0.05,
    });
  }

  public spawnSlashArc(
    origin: THREE.Vector3,
    yaw: number,
    comboIndex: number,
  ): void {
    const group = new THREE.Group();
    group.position.set(origin.x, origin.y + 1.15, origin.z);
    group.rotation.y = yaw;

    const inner = comboIndex === 2 ? 1.0 : 1.15;
    const outer = comboIndex === 2 ? 3.25 : 2.9;
    const arcGeo = new THREE.RingGeometry(inner, outer, 22, 1, -Math.PI * 0.48, Math.PI * 0.96);
    arcGeo.rotateX(-Math.PI / 2);
    // RingGeometry starts at +X; rotate +PI/2 around Y so arc sweeps forward (-Z)!
    arcGeo.rotateY(Math.PI * 0.5);

    const color = comboIndex === 2 ? '#ffe073' : '#58f2ff';
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arcMesh = new THREE.Mesh(arcGeo, mat);
    group.add(arcMesh);

    if (comboIndex === 0) {
      group.rotation.z = 0.22;
      group.rotation.x = 0.08;
    } else if (comboIndex === 1) {
      group.rotation.z = -0.26;
      group.rotation.x = -0.05;
    } else {
      // Overhead cleave angled vertically forward
      group.rotation.z = Math.PI * 0.48;
      group.rotation.x = 0.15;
    }

    this.scene.add(group);
    this.slashes.push({
      group,
      mat,
      lightColor: color,
      lightIntensity: 10,
      life: 0,
      maxLife: comboIndex === 2 ? 0.28 : 0.21,
      spinDir: comboIndex === 1 ? -1 : 1,
    });
    this.syncLights();
  }

  public spawnCrystalDart(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    target: DamageableTarget | null,
    damage = 22,
    speed = 23,
  ): void {
    const group = new THREE.Group();
    const core = new THREE.Mesh(this.crystalGeo, this.dartCoreMat);
    core.scale.set(0.75, 0.75, 1.75);
    group.add(core);

    const halo = new THREE.Mesh(this.crystalGeo, this.dartHaloMat);
    halo.scale.set(1.2, 1.2, 2.3);
    group.add(halo);

    const pos = origin.clone();
    group.position.copy(pos);
    const vel = direction.clone().normalize().multiplyScalar(speed);
    group.lookAt(pos.clone().add(vel));
    this.scene.add(group);

    this.projectiles.push({
      mesh: group,
      pos,
      vel,
      target,
      damage,
      poise: 14,
      life: 3.0,
      isEnemy: false,
      hitRadius: 0.45,
      trailTimer: 0,
    });
    this.syncLights();
  }

  public spawnEnemyOrb(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    damage = 14,
    speed = 11.5,
  ): void {
    const group = new THREE.Group();
    const orb = new THREE.Mesh(this.enemyOrbGeo, this.enemyOrbMat);
    group.add(orb);
    const halo = new THREE.Mesh(this.enemyOrbGeo, this.enemyHaloMat);
    halo.scale.setScalar(1.55);
    group.add(halo);

    const pos = origin.clone();
    group.position.copy(pos);
    this.scene.add(group);

    this.projectiles.push({
      mesh: group,
      pos,
      vel: direction.clone().normalize().multiplyScalar(speed),
      target: null,
      damage,
      poise: 0,
      life: 3.5,
      isEnemy: true,
      hitRadius: 0.55,
      trailTimer: 0,
    });
    this.syncLights();
  }

  public spawnRuneSeal(center: THREE.Vector3, radius = 4.6, damage = 58): void {
    const y = getTerrainHeight(center.x, center.z) + 0.14;
    const pos = new THREE.Vector3(center.x, y, center.z);

    const circleGeo = new THREE.PlaneGeometry(radius * 2.1, radius * 2.1);
    circleGeo.rotateX(-Math.PI / 2);
    const circleMat = new THREE.MeshBasicMaterial({
      map: this.runeTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const circle = new THREE.Mesh(circleGeo, circleMat);
    circle.position.copy(pos);
    circle.scale.setScalar(0.25);
    this.scene.add(circle);

    const pillarGeo = new THREE.CylinderGeometry(radius * 0.55, radius * 0.78, 12.5, 18, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: this.feedback.brightWorld ? '#4cc6f2' : '#5cf2ff',
      transparent: true,
      opacity: 0,
      alphaMap: this.pillarFade,
      blending: this.feedback.brightWorld ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(pos.x, pos.y + 6.2, pos.z);
    pillar.scale.set(0.1, 1, 0.1);
    this.scene.add(pillar);

    const ringGeo = new THREE.RingGeometry(0.7, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffe066',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(pos.x, pos.y + 0.2, pos.z);
    this.scene.add(ring);

    this.runeSeals.push({
      circle,
      circleMat,
      pillar,
      pillarMat,
      ring,
      ringMat,
      lightIntensity: 8,
      center: pos,
      radius,
      chargeTime: 0.58,
      elapsed: 0,
      detonated: false,
      damage,
      poise: 80,
    });
    this.syncLights();
  }

  public spawnBossShockwave(center: THREE.Vector3, maxRadius = 11.5, damage = 24): void {
    const y = getTerrainHeight(center.x, center.z) + 0.22;
    const geo = new THREE.RingGeometry(0.82, 1.0, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: '#ff9d2e',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(center.x, y, center.z);
    this.scene.add(mesh);

    this.shockwaves.push({
      mesh,
      mat,
      center: new THREE.Vector3(center.x, y, center.z),
      radius: 1.0,
      maxRadius,
      speed: 13.5,
      height: 0.9,
      damage,
      hitPlayer: false,
    });
    this.spawnBurst(new THREE.Vector3(center.x, y + 0.2, center.z), '#ffb84d', 18, 7.5, -10, 1.35);
  }

  public update(
    dt: number,
    enemies: DamageableTarget[],
    playerPos: THREE.Vector3,
    playerRadius: number,
    playerGroundedY: number,
    onRuneExplode?: (center: THREE.Vector3, radius: number) => void,
  ): void {
    if (dt <= 0) {
      this.syncLights();
      return;
    }

    // 1. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      p.vel.y += p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 9;
      const s = THREE.MathUtils.lerp(p.scaleStart, p.scaleEnd, t);
      p.mesh.scale.setScalar(s);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
    }

    // 2. Slash arcs
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.scene.remove(s.group);
        s.mat.dispose();
        this.slashes.splice(i, 1);
        continue;
      }
      const t = s.life / s.maxLife;
      s.group.rotation.y += dt * 9.5 * s.spinDir;
      s.group.scale.setScalar(0.85 + t * 0.35);
      s.mat.opacity = (1 - t) * 0.92;
      s.lightIntensity = 10 * (1 - t);
    }

    // 3. Projectiles (Crystal Darts & Enemy Orbs)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life -= dt;
      proj.trailTimer -= dt;

      if (!proj.isEnemy && proj.target && proj.target.alive) {
        const aim = proj.target.position.clone();
        aim.y += proj.target.centerHeight;
        const desiredDir = aim.sub(proj.pos).normalize();
        const speed = proj.vel.length();
        proj.vel.normalize().lerp(desiredDir, Math.min(1, dt * 8.5)).normalize().multiplyScalar(speed);
      }

      proj.pos.addScaledVector(proj.vel, dt);
      proj.mesh.position.copy(proj.pos);
      proj.mesh.lookAt(proj.pos.clone().add(proj.vel));

      if (proj.trailTimer <= 0) {
        proj.trailTimer = 0.045;
        this.spawnAfterimageMote(proj.pos, proj.isEnemy ? '#ff69c0' : '#58f2ff');
      }

      let remove = proj.life <= 0 || proj.pos.y < getTerrainHeight(proj.pos.x, proj.pos.z) - 0.1;

      if (!remove && isShotBlocked(proj.pos.x, proj.pos.z)) {
        this.spawnBurst(proj.pos, proj.isEnemy ? '#ff6bc9' : '#7cf7ff', 6, 3.5, -6, 0.7);
        remove = true;
      }

      if (!remove && this.feedback.shotHitsWorld?.(proj.pos, proj.vel)) {
        this.spawnBurst(proj.pos, proj.isEnemy ? '#ff6bc9' : '#7cf7ff', 6, 3.5, -6, 0.7);
        remove = true;
      }

      if (!remove && !proj.isEnemy) {
        for (const e of enemies) {
          if (!e.alive) continue;
          const center = e.position.clone();
          center.y += e.centerHeight;
          const dist = proj.pos.distanceTo(center);
          if (dist < e.hitRadius + proj.hitRadius) {
            e.takeDamage(proj.damage, proj.poise, proj.pos, 1.5);
            this.spawnBurst(proj.pos, '#7cf7ff', 10, 5.5, -5, 1.0);
            this.feedback.onPlayerSpellHit(0, false);
            this.feedback.shake(0.12);
            remove = true;
            break;
          }
        }
      } else if (!remove && proj.isEnemy) {
        const playerCenter = playerPos.clone();
        playerCenter.y += 1.0;
        if (proj.pos.distanceTo(playerCenter) < playerRadius + proj.hitRadius + 0.15) {
          this.feedback.onEnemyProjectileHitPlayer(proj.damage, proj.pos);
          this.spawnBurst(proj.pos, '#ff6bc9', 10, 4.5, -6, 0.9);
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(proj.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 4. Rune Seals (Selo Rúnico / Pilar Arcano)
    for (let i = this.runeSeals.length - 1; i >= 0; i--) {
      const r = this.runeSeals[i];
      r.elapsed += dt;

      if (!r.detonated) {
        const t = Math.min(1, r.elapsed / r.chargeTime);
        const eased = 1 - Math.pow(1 - t, 3);
        r.circle.scale.setScalar(0.35 + eased * 0.65);
        r.circle.rotation.y += dt * (2.5 + t * 8.0);
        r.lightIntensity = 6 + t * 14;
        if (Math.random() < 0.45) {
          const ang = Math.random() * Math.PI * 2;
          const dist = Math.random() * r.radius * 0.85;
          this.spawnAfterimageMote(
            new THREE.Vector3(
              r.center.x + Math.cos(ang) * dist,
              r.center.y + 0.1,
              r.center.z + Math.sin(ang) * dist,
            ),
            Math.random() > 0.3 ? '#58f2ff' : '#ffe066',
          );
        }

        if (r.elapsed >= r.chargeTime) {
          r.detonated = true;
          r.elapsed = 0;
          r.pillarMat.opacity = 0.78 * this.power;
          r.ringMat.opacity = 0.95;
          r.lightIntensity = 28 * this.power;
          this.feedback.shake(0.45);
          this.feedback.hitstop(0.055);
          onRuneExplode?.(r.center, r.radius);
          this.spawnBurst(r.center.clone().add(new THREE.Vector3(0, 0.8, 0)), '#6ef6ff', 26, 9.5, -5, 1.4);
          this.spawnBurst(r.center.clone().add(new THREE.Vector3(0, 0.5, 0)), '#ffe066', 14, 7.5, -3, 1.25);

          // Damage enemies inside seal radius
          let hitAny = false;
          for (const e of enemies) {
            if (!e.alive) continue;
            const d = Math.hypot(e.position.x - r.center.x, e.position.z - r.center.z);
            if (d <= r.radius + e.hitRadius) {
              e.takeDamage(r.damage, r.poise, r.center, 4.2);
              hitAny = true;
            }
          }
          if (hitAny) {
            this.feedback.onPlayerSpellHit(0, true);
          }
        }
      } else {
        const dtAfter = r.elapsed / 0.55;
        if (dtAfter >= 1) {
          this.scene.remove(r.circle, r.pillar, r.ring);
          r.circleMat.dispose();
          r.pillarMat.dispose();
          r.ringMat.dispose();
          this.runeSeals.splice(i, 1);
          continue;
        }
        r.pillar.scale.set(1 + dtAfter * 0.25, 1, 1 + dtAfter * 0.25);
        r.pillarMat.opacity = 0.78 * this.power * (1 - dtAfter);
        r.ring.scale.setScalar(1 + dtAfter * r.radius * 1.45);
        r.ringMat.opacity = 0.95 * (1 - dtAfter);
        r.circleMat.opacity = 0.9 * (1 - dtAfter);
        r.lightIntensity = 28 * this.power * (1 - dtAfter);
      }
    }

    // 5. Boss Expanding Shockwave Rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += sw.speed * dt;
      if (sw.radius >= sw.maxRadius) {
        this.scene.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      sw.mesh.scale.setScalar(sw.radius);
      const t = sw.radius / sw.maxRadius;
      sw.mat.opacity = 0.95 * (1 - t);

      if (!sw.hitPlayer) {
        const horizDist = Math.hypot(playerPos.x - sw.center.x, playerPos.z - sw.center.z);
        const lowEnough = playerPos.y - playerGroundedY < sw.height;
        if (lowEnough && Math.abs(horizDist - sw.radius) < 0.78 + playerRadius) {
          sw.hitPlayer = true;
          this.feedback.onEnemyProjectileHitPlayer(sw.damage, sw.center);
        }
      }
    }
    this.syncLights();
  }

  public clearProjectilesAndHazards(): void {
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles = [];
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mat.dispose();
    }
    this.shockwaves = [];
    this.syncLights();
  }

  public dispose(): void {
    this.runeTex.dispose();
    this.pillarFade?.dispose();
    this.sparkGeo.dispose();
    this.crystalGeo.dispose();
    this.enemyOrbGeo.dispose();
    this.dartCoreMat.dispose();
    this.dartHaloMat.dispose();
    this.enemyOrbMat.dispose();
    this.enemyHaloMat.dispose();
    for (const l of this.lightPool) this.scene.remove(l);
  }
}
