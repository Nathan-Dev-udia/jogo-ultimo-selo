import * as THREE from 'three';

/**
 * Rastro da espada: uma fita que segue a lâmina de verdade (ponta e meio da lâmina) durante o
 * golpe e se apaga em seguida. Os pontos são suavizados para a curva não ficar quadrada.
 */
const MAX_SAMPLES = 20;
const SUB = 4;
const COLUMNS = (MAX_SAMPLES - 1) * SUB + 1;
const LIFE = 0.2;

interface Sample {
  tip: THREE.Vector3;
  base: THREE.Vector3;
  age: number;
}

export class SwordTrail {
  private samples: Sample[] = [];
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos = new Float32Array(COLUMNS * 2 * 3);
  private readonly col = new Float32Array(COLUMNS * 2 * 4);
  private readonly mesh: THREE.Mesh;
  private readonly edge = new THREE.Color('#e9fdff');
  private readonly body = new THREE.Color('#38bdf0');
  private readonly tip = new THREE.Vector3();
  private readonly hilt = new THREE.Vector3();

  constructor(scene: THREE.Scene, private readonly swordTip: THREE.Object3D) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    const idx: number[] = [];
    for (let i = 0; i < COLUMNS - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  public setColor(c: string): void {
    this.body.set(c);
  }

  public clear(): void {
    this.samples = [];
    this.mesh.visible = false;
  }

  /** Chamar depois de atualizar a pose do herói. reach alonga a fita além da lâmina. */
  public update(dt: number, active: boolean, reach: number): void {
    for (const s of this.samples) s.age += dt;
    this.samples = this.samples.filter((s) => s.age < LIFE);
    if (active) {
      this.swordTip.getWorldPosition(this.tip);
      this.swordTip.parent!.getWorldPosition(this.hilt);
      const blade = this.tip.clone().sub(this.hilt);
      const sample: Sample = {
        tip: this.tip.clone().addScaledVector(blade, reach),
        base: this.hilt.clone().addScaledVector(blade, 0.35),
        age: 0,
      };
      const last = this.samples[this.samples.length - 1];
      if (!last || last.tip.distanceToSquared(sample.tip) > 0.0009) this.samples.push(sample);
      if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    }
    const n = this.samples.length;
    this.mesh.visible = n >= 2;
    if (n < 2) return;

    const at = (i: number): Sample => this.samples[Math.max(0, Math.min(n - 1, i))];
    const cols = (n - 1) * SUB + 1;
    for (let c = 0; c < cols; c++) {
      const seg = Math.min(n - 2, Math.floor(c / SUB));
      const t = c / SUB - seg;
      const [s0, s1, s2, s3] = [at(seg - 1), at(seg), at(seg + 1), at(seg + 2)];
      const age = s1.age + (s2.age - s1.age) * t;
      const fade = Math.max(0, 1 - age / LIFE);
      this.put(c * 2, s0.tip, s1.tip, s2.tip, s3.tip, t, this.edge, fade * 0.95);
      this.put(c * 2 + 1, s0.base, s1.base, s2.base, s3.base, t, this.body, fade * 0.25);
    }
    this.geo.setDrawRange(0, (cols - 1) * 6);
    this.geo.getAttribute('position').needsUpdate = true;
    this.geo.getAttribute('color').needsUpdate = true;
  }

  /** Ponto da curva de Catmull-Rom entre b e c. */
  private put(i: number, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number, color: THREE.Color, alpha: number): void {
    const f = (p0: number, p1: number, p2: number, p3: number): number =>
      0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    this.pos[i * 3] = f(a.x, b.x, c.x, d.x);
    this.pos[i * 3 + 1] = f(a.y, b.y, c.y, d.y);
    this.pos[i * 3 + 2] = f(a.z, b.z, c.z, d.z);
    this.col[i * 4] = color.r;
    this.col[i * 4 + 1] = color.g;
    this.col[i * 4 + 2] = color.b;
    this.col[i * 4 + 3] = alpha;
  }
}
