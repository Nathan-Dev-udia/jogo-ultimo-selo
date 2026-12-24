import * as THREE from 'three';
import type { DamageableTarget } from './spells';
import type { LockReticleScreenPos } from './camera';

/**
 * Câmera alta e fixa das regiões (estilo Death's Door / Tunic).
 *
 * - Ângulo fixo olhando para o norte (-Z): "cima" no teclado é sempre "cima" na tela.
 * - Segue o jogador com suavização e adianta um pouco na direção em que ele corre.
 * - Na mira travada, enquadra o jogador e o alvo juntos e se afasta se precisar.
 * - Momentos especiais (porta abrindo, chefe acordando) usam focusOn() para olhar outro ponto.
 * Mantém a mesma API de hitstop/tremor da câmera do protótipo.
 */
export class TopDownCamera {
  public readonly camera: THREE.PerspectiveCamera;
  /** Inclinação da câmera em radianos (0 = horizontal, PI/2 = de cima). */
  public pitch = THREE.MathUtils.degToRad(52);
  private distance = 15;
  private targetDistance = 15;
  private readonly minDistance = 10;
  private readonly maxDistance = 28;

  private readonly look = new THREE.Vector3();
  private readonly lead = new THREE.Vector3();
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private focusPoint: THREE.Vector3 | null = null;
  private focusTimer = 0;
  private focusDistance = 0;
  private initialized = false;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.5, 220);
  }

  public addZoom(delta: number): void {
    this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + delta * 0.01, this.minDistance, this.maxDistance);
  }

  /** Distância fixa, sem limite (debug/screenshots da fase inteira). */
  public setDistance(d: number): void {
    this.distance = d;
    this.targetDistance = d;
  }

  public addShake(intensity: number): void {
    this.shakeIntensity = Math.min(1.0, Math.max(this.shakeIntensity, intensity));
  }

  public triggerHitstop(seconds: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
  }

  public consumeHitstop(rawDt: number): boolean {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      return true;
    }
    return false;
  }

  /** Olha para outro ponto por alguns segundos (porta abrindo, chefe aparecendo). */
  public focusOn(point: THREE.Vector3, seconds: number, distance = this.distance): void {
    this.focusPoint = point.clone();
    this.focusTimer = seconds;
    this.focusDistance = distance;
  }

  public get isFocusing(): boolean {
    return this.focusTimer > 0;
  }

  /** "Para cima" na tela, no chão (a câmera olha sempre para -Z). */
  public getForwardXZ(): THREE.Vector3 {
    return new THREE.Vector3(0, 0, -1);
  }

  /** Coloca a câmera direto no lugar, sem suavização (início da fase, renascer). */
  public snapTo(pos: THREE.Vector3): void {
    this.look.set(pos.x, pos.y + 0.8, pos.z);
    this.lead.set(0, 0, 0);
    this.distance = this.targetDistance;
    this.initialized = true;
    this.place(0);
  }

  public findBestLockTarget(playerPos: THREE.Vector3, facing: THREE.Vector3, targets: DamageableTarget[], maxRange = 20): DamageableTarget | null {
    let best: DamageableTarget | null = null;
    let bestScore = Infinity;
    for (const t of targets) {
      if (!t.alive) continue;
      const toT = t.position.clone().sub(playerPos);
      toT.y = 0;
      const dist = toT.length();
      if (dist > maxRange || dist < 0.01) continue;
      const dot = toT.normalize().dot(facing);
      // Prefere o mais perto na frente do herói
      const score = dist * (1.4 - Math.max(-0.5, dot) * 0.7);
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    lockTarget: DamageableTarget | null,
    viewportW: number,
    viewportH: number,
  ): LockReticleScreenPos {
    if (!this.initialized) this.snapTo(playerPos);

    const desired = new THREE.Vector3(playerPos.x, playerPos.y + 0.8, playerPos.z);
    let wantDistance = this.targetDistance;

    if (this.focusTimer > 0) {
      this.focusTimer -= dt;
      desired.copy(this.focusPoint!);
      wantDistance = this.focusDistance;
    } else if (lockTarget && lockTarget.alive) {
      // Enquadra os dois, puxando o centro para o alvo
      desired.lerp(lockTarget.position, 0.4);
      desired.y = playerPos.y + 0.8;
      const sep = Math.hypot(lockTarget.position.x - playerPos.x, lockTarget.position.z - playerPos.z);
      wantDistance = Math.max(this.targetDistance, 12 + sep * 0.9);
    } else {
      // Adianta a câmera na direção da corrida (mais espaço para ver o que vem)
      const leadTarget = new THREE.Vector3(playerVel.x, 0, playerVel.z).multiplyScalar(0.32);
      leadTarget.z *= 1.25; // mais folga para cima/baixo, que é onde a tela é mais curta
      this.lead.lerp(leadTarget, Math.min(1, dt * 2.2));
      desired.add(this.lead);
    }

    wantDistance = THREE.MathUtils.clamp(wantDistance, this.minDistance, Math.max(this.maxDistance + 6, this.targetDistance));
    this.distance = THREE.MathUtils.lerp(this.distance, wantDistance, Math.min(1, dt * 2.5));
    this.look.lerp(desired, Math.min(1, dt * (this.focusTimer > 0 ? 2.5 : 6)));
    this.place(dt);

    if (!lockTarget || !lockTarget.alive) return { visible: false, x: 0, y: 0 };
    const proj = lockTarget.position.clone();
    proj.y += lockTarget.centerHeight;
    proj.project(this.camera);
    if (proj.z > 1) return { visible: false, x: 0, y: 0 };
    return {
      visible: true,
      x: (proj.x * 0.5 + 0.5) * viewportW,
      y: (-proj.y * 0.5 + 0.5) * viewportH,
    };
  }

  private place(dt: number): void {
    const horiz = Math.cos(this.pitch) * this.distance;
    const vert = Math.sin(this.pitch) * this.distance;
    const pos = new THREE.Vector3(this.look.x, this.look.y + vert, this.look.z + horiz);
    if (this.shakeIntensity > 0.005) {
      pos.x += (Math.random() - 0.5) * this.shakeIntensity * 0.9;
      pos.y += (Math.random() - 0.5) * this.shakeIntensity * 0.6;
      pos.z += (Math.random() - 0.5) * this.shakeIntensity * 0.6;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(this.look);
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
