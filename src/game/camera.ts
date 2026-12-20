import * as THREE from 'three';
import { getTerrainHeight } from './world';
import type { DamageableTarget } from './spells';

export interface LockReticleScreenPos {
  visible: boolean;
  x: number;
  y: number;
}

export class GameCamera {
  public readonly camera: THREE.PerspectiveCamera;
  public yaw = 0; // Radians, 0 looks toward -Z
  public pitch = 0.24;
  private distance = 6.4;

  private readonly currentPos = new THREE.Vector3(0, 5, 25);
  private readonly currentLook = new THREE.Vector3(0, 1.8, 16);
  private shakeIntensity = 0;
  private hitstopTimer = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.2, 260);
    this.camera.position.copy(this.currentPos);
  }

  public addLookInput(dx: number, dy: number): void {
    this.yaw -= dx * 0.0028;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0024, 0.06, 0.92);
  }

  public addZoom(delta: number): void {
    this.distance = THREE.MathUtils.clamp(this.distance + delta * 0.0045, 3.8, 11.5);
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

  public getForwardXZ(): THREE.Vector3 {
    const v = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    return v.normalize();
  }

  public getForward3D(): THREE.Vector3 {
    const v = new THREE.Vector3();
    this.camera.getWorldDirection(v);
    return v;
  }

  public findBestLockTarget(
    playerPos: THREE.Vector3,
    targets: DamageableTarget[],
    maxRange = 26,
  ): DamageableTarget | null {
    const camFwd = this.getForwardXZ();
    let best: DamageableTarget | null = null;
    let bestScore = Infinity;

    for (const t of targets) {
      if (!t.alive) continue;
      const toT = t.position.clone().sub(playerPos);
      toT.y = 0;
      const dist = toT.length();
      if (dist > maxRange || dist < 0.01) continue;
      const dot = toT.normalize().dot(camFwd);
      // Prefer closer enemies in front of the camera
      const score = dist * (1.35 - Math.max(-0.5, dot) * 0.75);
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
    lockTarget: DamageableTarget | null,
    viewportW: number,
    viewportH: number,
  ): LockReticleScreenPos {
    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (lockTarget && lockTarget.alive) {
      // Classic Zelda Z-Targeting camera framing both player and enemy
      const toEnemy = lockTarget.position.clone().sub(playerPos);
      toEnemy.y = 0;
      const dist = Math.max(0.5, toEnemy.length());
      const dir = toEnemy.divideScalar(dist);

      this.yaw = Math.atan2(-dir.x, -dir.z);
      const right = new THREE.Vector3(-dir.z, 0, dir.x);

      desiredPos
        .copy(playerPos)
        .addScaledVector(dir, -7.8)
        .addScaledVector(right, 1.35);
      desiredPos.y = playerPos.y + 3.45;

      desiredLook
        .copy(playerPos)
        .lerp(lockTarget.position, 0.56);
      desiredLook.y = Math.max(playerPos.y + 1.5, (playerPos.y + lockTarget.position.y + lockTarget.centerHeight) * 0.52);
    } else {
      const horiz = Math.cos(this.pitch) * this.distance;
      const vert = Math.sin(this.pitch) * this.distance + 1.45;
      desiredPos.set(
        playerPos.x + Math.sin(this.yaw) * horiz,
        playerPos.y + vert,
        playerPos.z + Math.cos(this.yaw) * horiz,
      );
      desiredLook.set(playerPos.x, playerPos.y + 1.65, playerPos.z);
    }

    // Clamp camera above terrain so it never clips under hills
    const minGroundY = getTerrainHeight(desiredPos.x, desiredPos.z) + 1.1;
    if (desiredPos.y < minGroundY) desiredPos.y = minGroundY;

    const smooth = Math.min(1, dt * (lockTarget ? 8.5 : 10.5));
    this.currentPos.lerp(desiredPos, smooth);
    this.currentLook.lerp(desiredLook, smooth);

    // Apply decaying screen shake
    const camPos = this.currentPos.clone();
    if (this.shakeIntensity > 0.005) {
      camPos.x += (Math.random() - 0.5) * this.shakeIntensity * 0.85;
      camPos.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      camPos.z += (Math.random() - 0.5) * this.shakeIntensity * 0.55;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    }

    this.camera.position.copy(camPos);
    this.camera.lookAt(this.currentLook);

    if (!lockTarget || !lockTarget.alive) {
      return { visible: false, x: 0, y: 0 };
    }

    // Project target position for Z-Targeting HUD reticle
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

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
