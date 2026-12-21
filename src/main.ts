import * as THREE from 'three';
import './styles/hud.css';
import { SoundFX } from './game/audio';
import { buildWorld, type InteractableObject } from './game/world';
import { SpellAndVfxSystem, type DamageableTarget } from './game/spells';
import { BattleMagePlayer } from './game/player';
import { CrystalSentinel, GuardianBoss, type EnemyEntity } from './game/enemy';
import { GameCamera } from './game/camera';
import { GameHUD } from './game/hud';
import { setRetroTextureFiltering } from './game/textures';

const stage = document.getElementById('game-stage') as HTMLElement;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

function getStageSize(): { width: number; height: number } {
  return {
    width: Math.max(1, stage.clientWidth || 960),
    height: Math.max(1, stage.clientHeight || 540),
  };
}

const initialSize = getStageSize();

// Visual padrão: estilizado pintado (tipo Zelda 3DS), resolução nativa com antialiasing.
// Modo retrô opcional (tecla P): renderiza em 1/RETRO_PIXEL_SCALE da resolução e amplia
// sem filtro (canvas.retro usa `image-rendering: pixelated`) + texturas com pixel duro.
const RETRO_PIXEL_SCALE = 3;
const RETRO_STORAGE_KEY = 'projeto-mago:retro';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(initialSize.width, initialSize.height, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const sfx = new SoundFX();
const gameCamera = new GameCamera(initialSize.width / initialSize.height);
const world = buildWorld(scene);

let retroMode = false;
function setRetroMode(on: boolean): void {
  retroMode = on;
  renderer.setPixelRatio(on ? 1 / RETRO_PIXEL_SCALE : Math.min(window.devicePixelRatio, 2));
  const { width, height } = getStageSize();
  renderer.setSize(width, height, false);
  canvas.classList.toggle('retro', on);
  setRetroTextureFiltering(on);
  try {
    localStorage.setItem(RETRO_STORAGE_KEY, on ? '1' : '0');
  } catch {
    /* navegação privada: só não persiste */
  }
}
try {
  if (localStorage.getItem(RETRO_STORAGE_KEY) === '1') setRetroMode(true);
} catch {
  /* ignore */
}

// Shared mutable handles filled right after creation
let player: BattleMagePlayer;
let hud: GameHUD;
let gameStarted = false;
let defeatShown = false;
let victoryShown = false;
let victoryDismissed = false;
let lockTarget: DamageableTarget | null = null;
let nearestInteractable: InteractableObject | null = null;

const spells = new SpellAndVfxSystem(scene, {
  hitstop: (s) => gameCamera.triggerHitstop(s),
  shake: (i) => gameCamera.addShake(i),
  onPlayerSpellHit: (manaGain, heavy) => {
    if (manaGain > 0) player.addMana(manaGain);
    sfx.playHit(heavy);
  },
  onEnemyProjectileHitPlayer: (dmg, sourcePos) => {
    player.takeDamage(dmg, sourcePos);
  },
});

player = new BattleMagePlayer(scene, spells, sfx, (heavy) => {
  gameCamera.triggerHitstop(heavy ? 0.055 : 0.03);
  gameCamera.addShake(heavy ? 0.3 : 0.14);
});
player.resetAtSpawn(world.spawnPoint);

// Enemies & Boss
const enemies: EnemyEntity[] = [];
const enemyCallbacks = {
  onDamagePlayer: (amount: number, sourcePos: THREE.Vector3) => {
    player.takeDamage(amount, sourcePos);
  },
  onEnemyDefeated: (enemy: EnemyEntity) => {
    if (lockTarget === enemy) lockTarget = null;
    if (enemy.isBoss) {
      player.essences += 5;
      player.hasRelic = true;
      sfx.playChestFanfare();
      gameCamera.addShake(0.55);
      hud.showToast('Guardião Derrotado! Relíquia da Clareira obtida!', 4.2);
      if (!victoryDismissed) {
        victoryShown = true;
        hud.showVictory(true);
      }
    } else {
      player.essences += 2;
      sfx.playHit(true);
      hud.showToast('Sentinela destruída! +2 Essências', 2.4);
    }
  },
  onBossShake: (intensity: number) => gameCamera.addShake(intensity),
};

const boss = new GuardianBoss(world.arenaCenter, scene, spells, enemyCallbacks);
enemies.push(boss);

// 2 Crystal Sentinels guarding the exploration trail & secret chest alcove
enemies.push(
  new CrystalSentinel('sentinel_east', new THREE.Vector3(17.5, 0, 5.8), scene, spells, enemyCallbacks),
);
enemies.push(
  new CrystalSentinel('sentinel_chest', new THREE.Vector3(23.5, 0, -0.5), scene, spells, enemyCallbacks),
);

function startGame(): void {
  if (gameStarted) return;
  sfx.unlock();
  sfx.playLockOn();
  gameStarted = true;
  gameCamera.yaw = 0;
  gameCamera.pitch = 0.24;
  hud.hideStart();
  hud.showToast('Use WASD para andar • Arraste o Botão Dir. ou Setas para girar a câmera', 3.8);
  stage.focus({ preventScroll: true });
}

function respawnAtAltar(): void {
  defeatShown = false;
  hud.showDefeat(false);
  spells.clearProjectilesAndHazards();
  player.resetAtSpawn(world.spawnPoint);
  boss.reset();
  lockTarget = null;
  gameCamera.yaw = 0;
  hud.showToast('Você renasceu no Altar Rúnico.', 2.5);
  stage.focus({ preventScroll: true });
}

function restartAll(): void {
  victoryShown = false;
  victoryDismissed = false;
  defeatShown = false;
  hud.showVictory(false);
  hud.showDefeat(false);
  spells.clearProjectilesAndHazards();
  player.resetAtSpawn(world.spawnPoint);
  for (const e of enemies) e.reset();
  lockTarget = null;
  gameCamera.yaw = 0;
  stage.focus({ preventScroll: true });
}

hud = new GameHUD(hudRoot, {
  onPlay: () => startGame(),
  onRespawn: () => {
    sfx.unlock();
    respawnAtAltar();
  },
  onContinueExplore: () => {
    sfx.unlock();
    victoryShown = false;
    victoryDismissed = true;
    hud.showVictory(false);
    stage.focus({ preventScroll: true });
  },
  onRestartAll: () => {
    sfx.unlock();
    restartAll();
  },
});
hud.setRetro(retroMode);

// ---------- Debug de pose (abra o jogo com ?debug na URL) ----------
// No console: __mage.clips() · __mage.pose('Slash1', 0.4) · __mage.view(90, 2.6, 1.2) · __mage.free()
// __mage.clothFix(false) mostra os pesos originais do Mixamo (antes da correção do manto).
// view(anguloGraus, distancia, altura): 0 = frente do personagem, 90 = lado direito, 180 = costas.
let debugView: { yaw: number; dist: number; height: number } | null = null;
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as { __mage: unknown }).__mage = {
    clips: () => player.debugClipNames(),
    pose: (name: string, t01: number) => player.debugPose(name, t01),
    view: (yawDeg: number, dist = 2.6, height = 1.2) => {
      debugView = { yaw: THREE.MathUtils.degToRad(yawDeg), dist, height };
    },
    free: () => {
      debugView = null;
      player.debugUnfreeze();
    },
    model: () => player.debugGetModel(),
    clothFix: (on: boolean) => player.debugSetClothFix(on),
    hideHud: (hide = true) => {
      hudRoot.style.display = hide ? 'none' : '';
    },
  };
  console.info('[debug] __mage disponível: clips(), pose(nome, t), view(graus, dist, altura), free(), hideHud()');
}

// Input tracking
const keys = new Set<string>();

function toggleLockOn(): void {
  if (!gameStarted || player.dead) return;
  if (lockTarget && lockTarget.alive) {
    lockTarget = null;
  } else {
    const found = gameCamera.findBestLockTarget(player.position, enemies, 28);
    if (found) {
      lockTarget = found;
      sfx.playLockOn();
    }
  }
}

function tryInteract(): void {
  if (!nearestInteractable || player.dead) return;
  if (nearestInteractable.id === 'altar') {
    player.healFull();
    world.pulseAltar();
    sfx.playAltarHeal();
    hud.showToast('Altar Rúnico: Vida, Mana e Stamina restauradas!', 2.8);
  } else if (nearestInteractable.id === 'chest' && !nearestInteractable.used) {
    world.openChestVisual();
    player.grantChestReward();
    sfx.playChestFanfare();
    hud.showToast('Baú Antigo: +40 Mana Máx, +3 Essências & Dardo Triplo!', 4.2);
  }
}

window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
    e.preventDefault();
  }
  keys.add(code);

  if (!gameStarted) {
    if (code === 'Enter' || code === 'Space') startGame();
    return;
  }

  sfx.unlock();

  if (code === 'Space') player.tryJump();
  else if (code === 'ShiftLeft' || code === 'ShiftRight') player.tryDodge(computeMoveDir());
  else if (code === 'KeyJ' || code === 'Digit1') player.tryArcaneSlash(lockTarget);
  else if (code === 'KeyK' || code === 'Digit2') player.tryCrystalDart(lockTarget, gameCamera.getForward3D());
  else if (code === 'KeyQ' || code === 'KeyL' || code === 'Digit3') player.tryRuneSeal(lockTarget);
  else if (code === 'Tab') toggleLockOn();
  else if (code === 'KeyE') tryInteract();
  else if (code === 'KeyR' && !victoryShown) respawnAtAltar();
  else if (code === 'KeyH') hud.toggleControlsHelp();
  else if (code === 'KeyM') hud.setMuted(sfx.toggleMute());
  else if (code === 'KeyP') {
    setRetroMode(!retroMode);
    hud.setRetro(retroMode);
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

// Visible-mouse controls (no pointer lock!)
// - Left Click: Lâmina Arcana melee combo
// - Right Click (tap): Dardo de Cristal | Right Click (drag): orbit camera
// - Middle Click (tap): Toggle Z-Target Lock-On | Middle Click (drag): orbit camera
let dragButton: number | null = null;
let dragLastX = 0;
let dragLastY = 0;
let dragMoved = 0;

canvas.addEventListener('mousedown', (e) => {
  if (!gameStarted || defeatShown || victoryShown) return;
  sfx.unlock();
  stage.focus({ preventScroll: true });

  if (e.button === 0) {
    player.tryArcaneSlash(lockTarget);
  } else if (e.button === 1 || e.button === 2) {
    e.preventDefault();
    dragButton = e.button;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    dragMoved = 0;
    canvas.classList.add('dragging');
  }
});

window.addEventListener('mousemove', (e) => {
  if (dragButton === null || !gameStarted || lockTarget) return;
  const dx = e.clientX - dragLastX;
  const dy = e.clientY - dragLastY;
  dragLastX = e.clientX;
  dragLastY = e.clientY;
  dragMoved += Math.abs(dx) + Math.abs(dy);
  gameCamera.addLookInput(dx * 2.2, dy * 2.0);
});

window.addEventListener('mouseup', () => {
  if (dragButton === null) return;
  const btn = dragButton;
  const moved = dragMoved;
  dragButton = null;
  canvas.classList.remove('dragging');

  if (!gameStarted || defeatShown || victoryShown) return;
  if (moved < 6) {
    if (btn === 2) {
      player.tryCrystalDart(lockTarget, gameCamera.getForward3D());
    } else if (btn === 1) {
      toggleLockOn();
    }
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener(
  'wheel',
  (e) => {
    if (!gameStarted) return;
    e.preventDefault();
    gameCamera.addZoom(e.deltaY);
  },
  { passive: false },
);

function handleResize(): void {
  const { width, height } = getStageSize();
  renderer.setSize(width, height, false);
  gameCamera.resize(width / height);
}

window.addEventListener('resize', handleResize);
if (typeof ResizeObserver !== 'undefined') {
  const ro = new ResizeObserver(() => handleResize());
  ro.observe(stage);
}

function computeMoveDir(): THREE.Vector3 {
  const forward = gameCamera.getForwardXZ();
  const right = new THREE.Vector3(-forward.z, 0, forward.x);
  const move = new THREE.Vector3();
  if (keys.has('KeyW')) move.add(forward);
  if (keys.has('KeyS')) move.sub(forward);
  if (keys.has('KeyD')) move.add(right);
  if (keys.has('KeyA')) move.sub(right);
  if (move.lengthSq() > 0.001) move.normalize();
  return move;
}

// Main game loop
let lastTime = performance.now();
let elapsed = 0;

function animate(now: number): void {
  requestAnimationFrame(animate);

  const rawDt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  // Arrow-key camera look works at any time when unlocked
  if (gameStarted && !lockTarget) {
    const turnSpeed = 2.1;
    if (keys.has('ArrowLeft')) gameCamera.yaw += turnSpeed * rawDt;
    if (keys.has('ArrowRight')) gameCamera.yaw -= turnSpeed * rawDt;
    if (keys.has('ArrowUp')) gameCamera.pitch = Math.max(0.06, gameCamera.pitch - 1.1 * rawDt);
    if (keys.has('ArrowDown')) gameCamera.pitch = Math.min(0.92, gameCamera.pitch + 1.1 * rawDt);
  }

  // Gentle scenic camera orbit on the title screen
  if (!gameStarted) {
    elapsed += rawDt;
    world.update(rawDt, elapsed);
    const orbit = Math.sin(elapsed * 0.22) * 0.35;
    gameCamera.camera.position.set(Math.sin(orbit) * 16, 6.2, 27.5);
    gameCamera.camera.lookAt(0, 2.2, -3);
    renderer.render(scene, gameCamera.camera);
    return;
  }

  // Micro-freeze hitstop for crunchy combat game feel
  const frozen = gameCamera.consumeHitstop(rawDt);
  const dt = frozen ? rawDt * 0.08 : rawDt;
  elapsed += dt;

  // Clear dead/out-of-range lock target
  if (lockTarget && (!lockTarget.alive || lockTarget.position.distanceTo(player.position) > 34)) {
    lockTarget = null;
  }

  const moveDir = defeatShown || victoryShown ? new THREE.Vector3() : computeMoveDir();
  player.update(dt, elapsed, moveDir, lockTarget, enemies, world.colliders);

  for (const e of enemies) {
    e.update(dt, elapsed, player.position, player.dead, world.colliders);
  }

  spells.update(
    dt,
    enemies,
    player.position,
    player.radius,
    player.getGroundY(),
    () => sfx.playRuneExplode(),
  );

  world.update(dt, elapsed);

  // Defeat state trigger
  if (player.dead && !defeatShown) {
    defeatShown = true;
    hud.showDefeat(true);
  }

  // Nearest interactable prompt
  nearestInteractable = null;
  if (!player.dead && !defeatShown && !victoryShown) {
    let bestD = Infinity;
    for (const item of world.interactables) {
      if (item.id === 'chest' && item.used) continue;
      const d = Math.hypot(player.position.x - item.position.x, player.position.z - item.position.z);
      if (d <= item.radius && d < bestD) {
        bestD = d;
        nearestInteractable = item;
      }
    }
  }
  hud.setPrompt(nearestInteractable ? nearestInteractable.label : null);

  // Update camera & HUD scoped to the windowed stage size
  const { width, height } = getStageSize();
  const reticle = gameCamera.update(rawDt, player.position, lockTarget, width, height);
  hud.update(
    rawDt,
    player.getHudSnapshot(),
    {
      visible: boss.alive && boss.engaged,
      name: boss.name,
      hp: Math.ceil(boss.hp),
      maxHp: boss.maxHp,
    },
    reticle,
    Boolean(lockTarget && lockTarget.alive),
  );

  if (debugView) {
    // Câmera orbital fixa relativa à frente do personagem (yaw 0 = olhando para -Z)
    const a = player.yaw + debugView.yaw;
    const cam = gameCamera.camera;
    cam.position.set(
      player.position.x - Math.sin(a) * debugView.dist,
      player.position.y + debugView.height,
      player.position.z - Math.cos(a) * debugView.dist,
    );
    cam.lookAt(player.position.x, player.position.y + 1.0, player.position.z);
  }

  renderer.render(scene, gameCamera.camera);
}

requestAnimationFrame(animate);
