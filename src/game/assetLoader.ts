import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface SceneMarker {
  name: string;
  kind: 'spawn' | 'boss' | 'chest' | 'altar' | 'collider';
  position: THREE.Vector3;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
}

const loader = new GLTFLoader();

/**
 * Loads a Blender-exported .glb model (place files inside /public/models/).
 * Automatically enables castShadow & receiveShadow on meshes.
 */
export function loadGlbModel(url: string): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        resolve(gltf);
      },
      undefined,
      (err) => reject(err),
    );
  });
}

/**
 * Extracts gameplay markers exported as Empties/Objects from Blender.
 * Supported prefixes: SPAWN_PLAYER, BOSS_*, CHEST_*, ALTAR_*, COLLIDER_*.
 */
export function extractSceneMarkers(root: THREE.Object3D): SceneMarker[] {
  const markers: SceneMarker[] = [];
  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    const upper = obj.name.toUpperCase();
    let kind: SceneMarker['kind'] | null = null;
    if (upper.startsWith('SPAWN_PLAYER')) kind = 'spawn';
    else if (upper.startsWith('BOSS_')) kind = 'boss';
    else if (upper.startsWith('CHEST_')) kind = 'chest';
    else if (upper.startsWith('ALTAR_')) kind = 'altar';
    else if (upper.startsWith('COLLIDER_')) kind = 'collider';

    if (!kind) return;

    const position = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    obj.matrixWorld.decompose(position, quat, scale);
    const rotation = new THREE.Euler().setFromQuaternion(quat);

    markers.push({
      name: obj.name,
      kind,
      position,
      rotation,
      scale,
    });
  });

  return markers;
}
