import * as THREE from 'three';

/**
 * Capa com física de mola (Verlet) para personagens estilo brinquedo.
 *
 * - A fileira de cima fica presa ao peito (segue o tronco nas animações).
 * - O resto cai com gravidade, mantém o tamanho do pano (restrições de distância)
 *   e não atravessa o corpo (colisão com um "barril" elíptico em volta do tronco).
 * - Tudo é simulado em espaço de mundo, então correr e girar dão inércia de verdade.
 */
export interface CapeOptions {
  cols?: number;
  rows?: number;
  topY: number; // altura do topo, no espaço local do `anchor`
  topRadiusX: number;
  topRadiusZ: number;
  length: number;
  bottomSpread: number; // quanto a barra abre além do topo
  arc: number; // ângulo (rad) que a capa cobre em volta das costas
  /** Corpo para colisão, no espaço local do `anchor`: [y, raioX, raioZ] de cima para baixo. */
  collider: Array<[number, number, number]>;
}

export class ToyCape {
  public readonly mesh: THREE.Mesh;
  private readonly cols: number;
  private readonly rows: number;
  private readonly pos: THREE.Vector3[] = [];
  private readonly prev: THREE.Vector3[] = [];
  private readonly restLocal: THREE.Vector3[] = []; // posição de descanso no espaço do anchor
  private readonly links: Array<[number, number, number]> = [];
  private readonly anchor: THREE.Object3D;
  private readonly opts: CapeOptions;
  private readonly tmp = new THREE.Vector3();
  private readonly invAnchor = new THREE.Matrix4();
  private accumulator = 0;
  private initialized = false;

  constructor(anchor: THREE.Object3D, material: THREE.Material, opts: CapeOptions) {
    this.anchor = anchor;
    this.opts = opts;
    this.cols = opts.cols ?? 7;
    this.rows = opts.rows ?? 9;

    for (let r = 0; r < this.rows; r++) {
      const v = r / (this.rows - 1);
      for (let c = 0; c < this.cols; c++) {
        const u = c / (this.cols - 1);
        const a = (u - 0.5) * opts.arc;
        const rx = opts.topRadiusX + opts.bottomSpread * v;
        const rz = opts.topRadiusZ + opts.bottomSpread * 0.6 * v;
        // Atrás do personagem (-Z). u=0 fica no lado direito do personagem (-X).
        this.restLocal.push(new THREE.Vector3(Math.sin(a) * rx, opts.topY - v * opts.length, -Math.cos(a) * rz));
      }
    }

    const id = (r: number, c: number) => r * this.cols + c;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (c < this.cols - 1) this.addLink(id(r, c), id(r, c + 1));
        if (r < this.rows - 1) this.addLink(id(r, c), id(r + 1, c));
        if (r < this.rows - 1 && c < this.cols - 1) {
          this.addLink(id(r, c), id(r + 1, c + 1));
          this.addLink(id(r, c + 1), id(r + 1, c));
        }
      }
    }

    const geo = new THREE.PlaneGeometry(1, 1, this.cols - 1, this.rows - 1);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.restLocal.length; i++) {
      this.pos.push(new THREE.Vector3());
      this.prev.push(new THREE.Vector3());
    }
  }

  private addLink(a: number, b: number): void {
    this.links.push([a, b, this.restLocal[a].distanceTo(this.restLocal[b])]);
  }

  /** Coloca o pano na posição de descanso (use ao spawnar ou teleportar). */
  public reset(): void {
    this.anchor.updateWorldMatrix(true, false);
    for (let i = 0; i < this.pos.length; i++) {
      this.pos[i].copy(this.restLocal[i]).applyMatrix4(this.anchor.matrixWorld);
      this.prev[i].copy(this.pos[i]);
    }
    this.initialized = true;
  }

  public update(dt: number): void {
    if (!this.initialized) this.reset();
    this.accumulator = Math.min(this.accumulator + dt, 0.1);
    const step = 1 / 90;
    while (this.accumulator >= step) {
      this.simulate(step);
      this.accumulator -= step;
    }
    this.writeGeometry();
  }

  /** Roda a simulação parada por alguns segundos para o pano assentar (fichas/prévias). */
  public settle(seconds = 1.5): void {
    this.reset();
    const step = 1 / 90;
    for (let t = 0; t < seconds; t += step) this.simulate(step);
    this.writeGeometry();
  }

  private simulate(h: number): void {
    this.anchor.updateWorldMatrix(true, false);
    const m = this.anchor.matrixWorld;
    this.invAnchor.copy(m).invert();
    const gravity = -9.8 * h * h;
    const damping = 0.965;

    for (let i = 0; i < this.pos.length; i++) {
      if (i < this.cols) {
        // Fileira de cima presa ao peito
        this.pos[i].copy(this.restLocal[i]).applyMatrix4(m);
        this.prev[i].copy(this.pos[i]);
        continue;
      }
      const p = this.pos[i];
      const vx = (p.x - this.prev[i].x) * damping;
      const vy = (p.y - this.prev[i].y) * damping;
      const vz = (p.z - this.prev[i].z) * damping;
      this.prev[i].copy(p);
      p.x += vx;
      p.y += vy + gravity;
      p.z += vz;
    }

    for (let iter = 0; iter < 6; iter++) {
      for (const [a, b, rest] of this.links) {
        const pa = this.pos[a];
        const pb = this.pos[b];
        this.tmp.subVectors(pb, pa);
        const d = this.tmp.length() || 1e-6;
        const diff = (d - rest) / d;
        const aPinned = a < this.cols;
        const bPinned = b < this.cols;
        if (aPinned && bPinned) continue;
        if (aPinned) pb.addScaledVector(this.tmp, -diff);
        else if (bPinned) pa.addScaledVector(this.tmp, diff);
        else {
          pa.addScaledVector(this.tmp, diff * 0.5);
          pb.addScaledVector(this.tmp, -diff * 0.5);
        }
      }
      this.collide();
    }
  }

  private collide(): void {
    const col = this.opts.collider;
    const m = this.anchor.matrixWorld;
    for (let i = this.cols; i < this.pos.length; i++) {
      const local = this.tmp.copy(this.pos[i]).applyMatrix4(this.invAnchor);
      if (local.y > col[0][0] || local.y < col[col.length - 1][0]) continue;
      // Interpola o raio do "barril" na altura do ponto
      let rx = col[0][1];
      let rz = col[0][2];
      for (let k = 0; k < col.length - 1; k++) {
        const [y0, x0, z0] = col[k];
        const [y1, x1, z1] = col[k + 1];
        if (local.y <= y0 && local.y >= y1) {
          const t = (y0 - local.y) / Math.max(1e-6, y0 - y1);
          rx = x0 + (x1 - x0) * t;
          rz = z0 + (z1 - z0) * t;
          break;
        }
      }
      const e = (local.x / rx) ** 2 + (local.z / rz) ** 2;
      if (e < 1) {
        const s = 1 / Math.sqrt(Math.max(e, 1e-6));
        local.x *= s;
        local.z *= s;
        this.pos[i].copy(local.applyMatrix4(m));
      }
    }
  }

  private writeGeometry(): void {
    const parent = this.mesh.parent;
    if (!parent) return;
    parent.updateWorldMatrix(true, false);
    const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
    const attr = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    // PlaneGeometry: vértices em fileiras de cima para baixo, colunas da esquerda para a direita
    for (let i = 0; i < this.pos.length; i++) {
      this.tmp.copy(this.pos[i]).applyMatrix4(inv);
      attr.setXYZ(i, this.tmp.x, this.tmp.y, this.tmp.z);
    }
    attr.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingSphere();
  }
}
