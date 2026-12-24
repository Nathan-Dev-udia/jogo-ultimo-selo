import * as THREE from 'three';
import type { EnemyEntity } from './enemy';
import type { SpellAndVfxSystem } from './spells';
import { isShotBlocked } from './world';
import { drawSpiral } from './toy/toyTextures';
import { BLADE_WAVE, VORTEX } from './spellbook';

interface Vortex {
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  center: THREE.Vector3;
  time: number;
  nextTick: number;
}

interface Wave {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  dir: THREE.Vector3;
  time: number;
  damage: number;
  hit: Set<string>;
}

/** Efeitos das magias novas: Redemoinho (puxa e fere) e a onda da Lâmina do Selo. */
export class SpellEffects {
  private vortices: Vortex[] = [];
  private waves: Wave[] = [];
  private readonly spiralTex: THREE.CanvasTexture;
  private readonly discGeo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
  private readonly waveGeo = new THREE.RingGeometry(1.0, 1.6, 24, 1, Math.PI * 0.12, Math.PI * 0.76).rotateX(-Math.PI / 2);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly spells: SpellAndVfxSystem,
    private readonly onHit: (heavy: boolean) => void,
    /** O cenário também sente: pulso do redemoinho e passagem da onda. */
    private readonly world: { vortexPulse(center: THREE.Vector3, radius: number): void; wavePass(pos: THREE.Vector3): void },
  ) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    g.addColorStop(0, 'rgba(20,110,120,0.75)');
    g.addColorStop(0.8, 'rgba(31,163,168,0.35)');
    g.addColorStop(1, 'rgba(31,163,168,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.lineCap = 'round';
    ctx.lineWidth = 14;
    drawSpiral(ctx, 128, 128, 104, '#a6fff4');
    this.spiralTex = new THREE.CanvasTexture(c);
    this.spiralTex.colorSpace = THREE.SRGBColorSpace;
  }

  public spawnVortex(center: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({ map: this.spiralTex, transparent: true, depthWrite: false });
    const group = new THREE.Group();
    // Três discos em alturas diferentes dão volume de funil
    for (const [y, s] of [
      [0.12, 1],
      [0.6, 0.62],
      [1.1, 0.34],
    ] as const) {
      const disc = new THREE.Mesh(this.discGeo, mat);
      disc.position.y = y;
      disc.scale.setScalar(s);
      group.add(disc);
    }
    group.position.set(center.x, 0, center.z);
    this.scene.add(group);
    this.vortices.push({ group, mat, center: group.position, time: 0, nextTick: 0.25 });
  }

  public spawnWave(origin: THREE.Vector3, dir: THREE.Vector3, damageScale: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: '#c08cff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.waveGeo, mat);
    mesh.position.copy(origin).setY(0.9);
    // O arco da geometria abre para -Z; gira para a direção do golpe
    mesh.rotation.y = Math.atan2(-dir.x, -dir.z);
    this.scene.add(mesh);
    this.waves.push({ mesh, mat, dir: dir.clone().setY(0).normalize(), time: 0, damage: BLADE_WAVE.damage * damageScale, hit: new Set() });
  }

  public update(dt: number, enemies: EnemyEntity[]): void {
    this.vortices = this.vortices.filter((v) => {
      v.time += dt;
      if (v.time >= VORTEX.duration) {
        this.scene.remove(v.group);
        v.mat.dispose();
        return false;
      }
      const grow = Math.min(1, v.time / 0.25);
      v.group.scale.set(VORTEX.radius * grow, 1, VORTEX.radius * grow);
      v.group.children.forEach((d, i) => (d.rotation.y += dt * (5 + i * 3)));
      v.mat.opacity = Math.min(1, (VORTEX.duration - v.time) / 0.4) * 0.95;
      const tick = v.time >= v.nextTick;
      if (tick) {
        v.nextTick += VORTEX.tick;
        this.world.vortexPulse(v.center, VORTEX.radius);
      }
      for (const e of enemies) {
        if (!e.alive) continue;
        const dx = v.center.x - e.position.x;
        const dz = v.center.z - e.position.z;
        const d = Math.hypot(dx, dz);
        if (d > VORTEX.radius + e.hitRadius) continue;
        if (d > 0.3) {
          const pull = Math.min(d, (e.isBoss ? VORTEX.bossPull : VORTEX.pull) * dt);
          e.position.x += (dx / d) * pull;
          e.position.z += (dz / d) * pull;
        }
        if (tick) {
          e.takeDamage(VORTEX.damage, 5, v.center, 0);
          this.onHit(false);
        }
      }
      return true;
    });

    this.waves = this.waves.filter((w) => {
      w.time += dt;
      w.mesh.position.addScaledVector(w.dir, BLADE_WAVE.speed * dt);
      const p = w.mesh.position;
      if (w.time >= BLADE_WAVE.life || isShotBlocked(p.x, p.z)) {
        this.scene.remove(w.mesh);
        w.mat.dispose();
        return false;
      }
      this.world.wavePass(p);
      w.mat.opacity = 0.9 * (1 - (w.time / BLADE_WAVE.life) ** 2);
      for (const e of enemies) {
        if (!e.alive || w.hit.has(e.id)) continue;
        if (Math.hypot(e.position.x - p.x, e.position.z - p.z) > BLADE_WAVE.halfWidth + e.hitRadius) continue;
        w.hit.add(e.id);
        e.takeDamage(w.damage, 18, p, 2);
        this.spells.spawnBurst(e.position.clone().setY(e.centerHeight), '#c79bff', 12, 5.5, -5, 1);
        this.onHit(true);
      }
      return true;
    });
  }

  public clear(): void {
    for (const v of this.vortices) {
      this.scene.remove(v.group);
      v.mat.dispose();
    }
    for (const w of this.waves) {
      this.scene.remove(w.mesh);
      w.mat.dispose();
    }
    this.vortices = [];
    this.waves = [];
  }
}
