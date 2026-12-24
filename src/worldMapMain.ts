import * as THREE from 'three';
import './styles/hud.css';
import './styles/worldmap.css';
import { SoundFX } from './game/audio';
import { consumePendingReveals, loadProgress, setCurrentNode } from './game/progress';
import { WORLD_NODES, getNodeById, type WorldNode } from './game/worldmap/worldMapData';
import { WorldMapScene } from './game/worldmap/worldMapScene';
import { WorldMapHud } from './game/worldmap/worldMapHud';

/**
 * Ponto de entrada do Mapa-Mundo de Aurora (estilo Super Mario World / Sea of Stars).
 * Serve para viajar entre regiões, ver caminhos travados e segredos descobertos.
 */

const stage = document.getElementById('game-stage') as HTMLElement;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;
stage.classList.add('wm-stage');
canvas.classList.add('wm-canvas');

const stageSize = (): { width: number; height: number } => ({
  width: Math.max(1, stage.clientWidth || 960),
  height: Math.max(1, stage.clientHeight || 540),
});

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(stageSize().width, stageSize().height, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const sfx = new SoundFX();
const progress = loadProgress();
const initialNode = getNodeById(progress.currentNode) ?? WORLD_NODES[0];

const hud = new WorldMapHud(hudRoot, {
  onClickLabel: (nodeId) => handleNodeClick(nodeId),
  onEnter: (node) => enterNode(node),
});

const map = new WorldMapScene(stageSize().width / stageSize().height, initialNode.id, progress.unlockedNodes, {
  onArrive: (nodeId) => {
    setCurrentNode(nodeId);
    sfx.playLockOn();
  },
  onSelect: (nodeId) => selectNode(nodeId),
});

function refreshCounts(): void {
  const mainOpen = WORLD_NODES.filter((n) => !n.secret && map.isUnlocked(n.id)).length;
  hud.setCounts(mainOpen, map.isUnlocked('ilhota'));
}

function selectNode(nodeId: string): void {
  const node = getNodeById(nodeId);
  if (!node) return;
  hud.setSelected(node, map.isUnlocked(nodeId));
}

function enterNode(node: WorldNode): void {
  if (!map.isUnlocked(node.id)) {
    hud.showToast(node.unlockHint ?? 'Este caminho ainda está trancado.');
    return;
  }
  if (!node.playable || !node.url) {
    hud.showToast(node.unlockHint ?? `${node.name} chega em breve!`);
    return;
  }
  setCurrentNode(node.id);
  sfx.playChestFanfare();
  window.location.href = node.url;
}

function handleNodeClick(nodeId: string): void {
  sfx.unlock();
  const node = getNodeById(nodeId);
  if (!node) return;
  if (!map.isUnlocked(nodeId)) {
    selectNode(nodeId);
    hud.showToast(node.unlockHint ?? 'Caminho trancado.');
    return;
  }
  if (nodeId === map.getCurrentNodeId() && !map.isWalking()) {
    enterNode(node);
    return;
  }
  if (map.travelTo(nodeId)) {
    sfx.playLockOn();
    selectNode(nodeId);
  }
}

refreshCounts();
selectNode(initialNode.id);

// Celebra caminhos/ilhas recém-desbloqueados ao voltar de uma fase
const newlyRevealed = consumePendingReveals();
if (newlyRevealed.length > 0) {
  const names = newlyRevealed.map((id) => getNodeById(id)?.name ?? id).join(' e ');
  window.setTimeout(() => {
    sfx.playChestFanfare();
    hud.showToast(`Novo caminho descoberto: ${names}!`, 5);
  }, 350);
}

// ---------- Entrada ----------
const mouseNdc = new THREE.Vector2();
const toNdc = (e: MouseEvent): void => {
  const rect = canvas.getBoundingClientRect();
  mouseNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
};

canvas.addEventListener('mousemove', (e) => {
  toNdc(e);
  const id = map.pickNode(mouseNdc.x, mouseNdc.y);
  map.setHovered(id);
  canvas.style.cursor = id ? 'pointer' : 'default';
});

canvas.addEventListener('click', (e) => {
  toNdc(e);
  const id = map.pickNode(mouseNdc.x, mouseNdc.y);
  if (id) handleNodeClick(id);
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    map.addZoom(e.deltaY);
  },
  { passive: false },
);

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  sfx.unlock();

  if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') {
    const cur = getNodeById(map.getCurrentNodeId());
    if (cur && !map.isWalking()) enterNode(cur);
    return;
  }

  let dx = 0;
  let dz = 0;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') dz -= 1;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') dz += 1;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') dx -= 1;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') dx += 1;

  if ((dx !== 0 || dz !== 0) && !map.isWalking()) {
    const target = map.findNeighbor(dx, dz);
    if (target && map.travelTo(target)) {
      sfx.playLockOn();
      selectNode(target);
    }
  }
});

function handleResize(): void {
  const { width, height } = stageSize();
  renderer.setSize(width, height, false);
  map.resize(width / height);
}
window.addEventListener('resize', handleResize);
new ResizeObserver(handleResize).observe(stage);

// ---------- Loop ----------
let last = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.05);
  last = now;
  map.update(dt);
  const { width, height } = stageSize();
  hud.updateLabels(map.projectLabels(width, height));
  renderer.render(map.scene, map.camera);
}
requestAnimationFrame(frame);
