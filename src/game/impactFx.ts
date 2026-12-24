import * as THREE from 'three';

/**
 * Partículas de impacto: lascas, folhas e poeira que voam, quicam no chão e somem, mais o
 * clarão em estrela, a rachadura no chão e as gotas de mana.
 *
 * Tudo sai de "piscinas" de tamanho fixo (InstancedMesh): são poucas chamadas de desenho no
 * total, e quando a piscina enche a partícula mais velha é reaproveitada.
 */
export type ImpactMaterial = 'cristal' | 'pedra' | 'madeira' | 'ceramica' | 'folha';

type Shape = 'lasca' | 'folha' | 'poeira';

interface Recipe {
  shape: Shape;
  colors: string[];
  size: [number, number];
  speed: number;
}

/** Cor e jeito dos pedaços de cada material (cores da paleta do kit). */
const RECIPES: Record<ImpactMaterial, Recipe> = {
  cristal: { shape: 'lasca', colors: ['#8fb0f5', '#c4d8ff', '#6d86d8', '#7fe6ff'], size: [0.09, 0.2], speed: 6 },
  pedra: { shape: 'lasca', colors: ['#bdb3d6', '#9a90bb', '#c9bfde'], size: [0.07, 0.17], speed: 4.6 },
  madeira: { shape: 'lasca', colors: ['#9a6a3a', '#6a4424', '#b98550'], size: [0.1, 0.24], speed: 5 },
  ceramica: { shape: 'lasca', colors: ['#c27a52', '#a86242', '#d99a74'], size: [0.09, 0.22], speed: 4.6 },
  folha: { shape: 'folha', colors: ['#6cc25a', '#8fd46a', '#b9e488', '#3f9a45'], size: [0.12, 0.22], speed: 3.4 },
};

interface Bit {
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scale: THREE.Vector3;
  life: number;
  maxLife: number;
}

class BitPool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly bits: Bit[] = [];
  private next = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    private readonly capacity: number,
    private readonly shape: Shape,
  ) {
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shape === 'lasca';
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < capacity; i++) {
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.color);
      this.bits.push({
        alive: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        spin: new THREE.Vector3(),
        scale: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
      });
    }
    scene.add(this.mesh);
  }

  public emit(pos: THREE.Vector3, vel: THREE.Vector3, color: string, sx: number, sy: number, sz: number, life: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    const b = this.bits[i];
    b.alive = true;
    b.pos.copy(pos);
    b.vel.copy(vel);
    b.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    b.spin.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
    b.scale.set(sx, sy, sz);
    b.life = 0;
    b.maxLife = life;
    this.mesh.setColorAt(i, this.color.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  public get activeCount(): number {
    return this.bits.filter((b) => b.alive).length;
  }

  public update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < this.capacity; i++) {
      const b = this.bits[i];
      if (!b.alive) continue;
      dirty = true;
      b.life += dt;
      const t = b.life / b.maxLife;
      let s = 0;
      if (t >= 1) {
        b.alive = false;
      } else if (this.shape === 'poeira') {
        // Pufe: cresce depressa, sobe um pouco e murcha
        b.vel.multiplyScalar(Math.pow(0.03, dt));
        b.pos.addScaledVector(b.vel, dt);
        b.pos.y += dt * 0.5;
        s = Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) ** 0.7 || 0;
      } else {
        const leaf = this.shape === 'folha';
        b.vel.y -= (leaf ? 5 : 19) * dt;
        if (leaf) {
          b.vel.multiplyScalar(Math.pow(0.12, dt));
          b.pos.x += Math.sin(b.life * 7 + i) * dt * 0.7; // folha caindo balança
        }
        b.pos.addScaledVector(b.vel, dt);
        const floor = 0.06 + b.scale.y * 0.4;
        if (b.pos.y < floor) {
          b.pos.y = floor;
          b.vel.y = Math.abs(b.vel.y) > 1.2 && !leaf ? -b.vel.y * 0.42 : 0;
          b.vel.x *= 0.62;
          b.vel.z *= 0.62;
          b.spin.multiplyScalar(0.5);
        }
        b.rot.x += b.spin.x * dt;
        b.rot.y += b.spin.y * dt;
        b.rot.z += b.spin.z * dt;
        s = t > 0.75 ? (1 - t) / 0.25 : 1;
      }
      this.dummy.position.copy(b.pos);
      this.dummy.rotation.copy(b.rot);
      this.dummy.scale.copy(b.scale).multiplyScalar(Math.max(0, s));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Plano que aparece e some (clarão ou rachadura), também reaproveitado. */
interface Decal {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  size: number;
}

interface ManaDrop {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  amount: number;
}

function canvas(size: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Estrela de impacto de desenho animado: pontas desiguais, miolo claro e contorno colorido. */
function starTexture(rim: string, core: string): THREE.CanvasTexture {
  return canvas(128, (ctx) => {
    const star = (r: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const long = i % 4 === 0 ? 1 : 0.68;
        const rr = i % 2 ? r * 0.3 : r * long;
        ctx.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    };
    star(62, rim);
    star(42, core);
  });
}

function crackTexture(): THREE.CanvasTexture {
  return canvas(256, (ctx) => {
    ctx.translate(128, 128);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 9; i++) {
      const base = (i / 9) * Math.PI * 2;
      let x = 0;
      let y = 0;
      const len = 78 + ((i * 37) % 40);
      for (let s = 1; s <= 5; s++) {
        const a = base + (((i * 13 + s * 29) % 11) / 11 - 0.5) * 0.55;
        const nx = Math.cos(a) * (len * s) / 5;
        const ny = Math.sin(a) * (len * s) / 5;
        ctx.strokeStyle = 'rgba(74,60,104,0.85)';
        ctx.lineWidth = 10 - s * 1.7;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        x = nx;
        y = ny;
      }
    }
  });
}

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export class ImpactFx {
  private readonly pools: Record<Shape, BitPool>;
  private readonly stars: Decal[] = [];
  private readonly cracks: Decal[] = [];
  private drops: ManaDrop[] = [];
  private readonly starTex = { normal: starTexture('#3fc4f0', '#f4feff'), forte: starTexture('#8a5cf0', '#fff6ff') };
  private readonly dropGeo = new THREE.OctahedronGeometry(0.16, 0);
  private readonly dropMat = new THREE.MeshStandardMaterial({ color: '#6fd2ff', emissive: '#1f9cff', emissiveIntensity: 1, flatShading: true, roughness: 0.2 });
  private readonly v = new THREE.Vector3();
  private readonly p = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {
    const mat = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ roughness: 0.75, flatShading: true, side: THREE.DoubleSide });
    // Folha: losango dobrado
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.9, 0.45, 0.18, 0, 0, 0, 0.9, -0.45, 0.18, 0], 3));
    leaf.setIndex([0, 2, 1, 0, 3, 2]);
    leaf.computeVertexNormals();
    this.pools = {
      lasca: new BitPool(scene, new THREE.DodecahedronGeometry(0.62, 0), mat(), 170, 'lasca'),
      folha: new BitPool(scene, leaf, mat(), 120, 'folha'),
      poeira: new BitPool(
        scene,
        new THREE.SphereGeometry(0.6, 12, 8),
        new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.6, depthWrite: false }),
        90,
        'poeira',
      ),
    };
    const plane = new THREE.PlaneGeometry(1, 1);
    const decal = (tex: THREE.Texture): Decal => {
      const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(plane, m);
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, mat: m, life: 1, maxLife: 1, size: 1 };
    };
    for (let i = 0; i < 10; i++) {
      const d = decal(this.starTex.normal);
      d.mat.depthTest = false;
      d.mesh.renderOrder = 8;
      this.stars.push(d);
    }
    const crackTex = crackTexture();
    for (let i = 0; i < 5; i++) {
      const d = decal(crackTex);
      d.mesh.rotation.x = -Math.PI / 2;
      this.cracks.push(d);
    }
  }

  /** Pedaços voando a partir de um ponto; dir inclina o leque para o lado do golpe. */
  public debris(at: THREE.Vector3, material: ImpactMaterial, count: number, dir?: THREE.Vector3, force = 1, spread = 0.2): void {
    const r = RECIPES[material];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = r.speed * force * rand(0.35, 1);
      this.v.set(Math.cos(a) * sp * 0.7, rand(0.5, 1.1) * sp, Math.sin(a) * sp * 0.7);
      if (dir) this.v.addScaledVector(dir, sp * 0.8);
      this.p.set(at.x + rand(-spread, spread), Math.max(0.1, at.y + rand(-spread, spread)), at.z + rand(-spread, spread));
      const s = rand(r.size[0], r.size[1]);
      const color = r.colors[Math.floor(Math.random() * r.colors.length)];
      // Madeira vira lasca comprida; cerâmica, caco chato
      const sy = material === 'madeira' ? s * 2 : material === 'ceramica' ? s * 0.45 : s;
      this.pools[r.shape].emit(this.p, this.v, color, s, sy, s, r.shape === 'folha' ? rand(0.9, 1.7) : rand(0.6, 1.2));
    }
  }

  /** Pufes de poeira rente ao chão, abrindo em roda. */
  public dust(at: THREE.Vector3, count: number, radius = 0.4, color = '#ece4d6', size = 0.3): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
      this.p.set(at.x + Math.cos(a) * radius * 0.5, 0.2, at.z + Math.sin(a) * radius * 0.5);
      this.v.set(Math.cos(a) * radius * 4.5, 0.4, Math.sin(a) * radius * 4.5);
      const s = size * rand(0.7, 1.2);
      this.pools.poeira.emit(this.p, this.v, color, s, s * 0.75, s, rand(0.3, 0.55));
    }
  }

  /** Estrela rápida no ponto de contato. */
  public star(at: THREE.Vector3, size: number, strong = false): void {
    const d = this.stars.reduce((a, b) => (b.life / b.maxLife > a.life / a.maxLife ? b : a));
    d.life = 0;
    d.maxLife = strong ? 0.17 : 0.12;
    d.size = size;
    d.mat.map = strong ? this.starTex.forte : this.starTex.normal;
    d.mesh.position.copy(at);
    d.mesh.userData.roll = Math.random() * Math.PI;
    d.mesh.visible = true;
  }

  /** Rachadura no chão (golpe pesado). */
  public crack(at: THREE.Vector3, size: number): void {
    const d = this.cracks.reduce((a, b) => (b.life / b.maxLife > a.life / a.maxLife ? b : a));
    d.life = 0;
    d.maxLife = 3;
    d.size = size;
    d.mesh.position.set(at.x, 0.13, at.z);
    d.mesh.rotation.z = Math.random() * Math.PI * 2;
    d.mesh.scale.setScalar(size);
    d.mesh.visible = true;
  }

  /** Cristalzinho de mana que pula do objeto quebrado e voa para o herói. */
  public manaDrop(at: THREE.Vector3, amount: number): void {
    const mesh = new THREE.Mesh(this.dropGeo, this.dropMat);
    mesh.position.set(at.x, 0.5, at.z);
    mesh.scale.set(1, 1.5, 1);
    this.scene.add(mesh);
    this.drops.push({ mesh, vel: new THREE.Vector3(rand(-1.5, 1.5), 5, rand(-1.5, 1.5)), life: 0, amount });
  }

  public update(dt: number, cameraQuat: THREE.Quaternion, hero: THREE.Vector3, onMana: (amount: number) => void): void {
    for (const pool of Object.values(this.pools)) pool.update(dt);
    for (const d of this.stars) {
      if (!d.mesh.visible) continue;
      d.life += dt;
      const t = d.life / d.maxLife;
      if (t >= 1) {
        d.mesh.visible = false;
        continue;
      }
      d.mesh.quaternion.copy(cameraQuat);
      d.mesh.rotateZ(d.mesh.userData.roll as number);
      d.mesh.scale.setScalar(d.size * (0.55 + 0.6 * Math.sqrt(t)));
      d.mat.opacity = t < 0.5 ? 1 : (1 - t) * 2;
    }
    for (const d of this.cracks) {
      if (!d.mesh.visible) continue;
      d.life += dt;
      const t = d.life / d.maxLife;
      if (t >= 1) d.mesh.visible = false;
      d.mat.opacity = Math.min(1, (1 - t) * 2.5) * 0.85;
    }
    this.drops = this.drops.filter((d) => {
      d.life += dt;
      const m = d.mesh;
      if (d.life < 0.45) {
        d.vel.y -= 16 * dt;
        m.position.addScaledVector(d.vel, dt);
        m.position.y = Math.max(0.35, m.position.y);
      } else {
        this.v.copy(hero).setY(1).sub(m.position);
        const dist = this.v.length();
        const step = (6 + (d.life - 0.45) * 26) * dt;
        if (dist < 0.5 || step >= dist) {
          this.scene.remove(m);
          onMana(d.amount);
          return false;
        }
        m.position.addScaledVector(this.v, step / dist);
      }
      m.rotation.y += dt * 9;
      return true;
    });
  }

  public get activeBits(): number {
    return Object.values(this.pools).reduce((n, p) => n + p.activeCount, 0);
  }
}
