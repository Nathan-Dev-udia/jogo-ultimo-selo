import * as THREE from 'three';

/**
 * Céu, névoa e luz das regiões: um sol com sombra que acompanha o jogador
 * (a área de sombra fica pequena e nítida) e uma luz de céu/chão para preencher.
 */
export interface RegionEnvironment {
  update(focus: THREE.Vector3): void;
  dispose(): void;
}

export function createEnvironment(scene: THREE.Scene): RegionEnvironment {
  scene.background = new THREE.Color('#8fc8f0');
  scene.fog = new THREE.Fog('#9fd0f2', 38, 95);

  const hemi = new THREE.HemisphereLight('#cfe6ff', '#5d8a4a', 1.25);
  scene.add(hemi);

  // Sol de fim de manhã, vindo do sudoeste: sombras caem para o nordeste,
  // longe da câmera, sem esconder o herói.
  const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -26;
  sc.right = 26;
  sc.top = 26;
  sc.bottom = -26;
  sc.near = 1;
  sc.far = 90;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  scene.add(sun.target);
  const sunOffset = new THREE.Vector3(-18, 34, 14);

  return {
    update(focus) {
      // Arredonda a posição para a sombra não "tremer" enquanto anda
      const step = 0.5;
      const fx = Math.round(focus.x / step) * step;
      const fz = Math.round(focus.z / step) * step;
      sun.position.set(fx + sunOffset.x, sunOffset.y, fz + sunOffset.z);
      sun.target.position.set(fx, 0, fz);
    },
    dispose() {
      scene.remove(hemi, sun, sun.target);
      sun.dispose();
      hemi.dispose();
      scene.fog = null;
    },
  };
}
