import * as THREE from 'three';
import './styles/hud.css';
import { SoundFX } from './game/audio';
import { buildWorld, type InteractableObject } from './game/world';
import { SpellAndVfxSystem, type DamageableTarget } from './game/spells';
import { BattleMagePlayer } from './game/player';
import { CrystalSentinel, GuardianBoss, type EnemyEntity } from './game/enemy';
import { GameCamera } from './game/camera';
import { GameHUD } from './game/hud';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

// Renderer configured for crisp vibrant OoT 3D color grading
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const sfx = new SoundFX();
const gameCamera = new GameCamera(window.innerWidth / window.innerHeight);
const world = buildWorld(scene);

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
        exitPointerLockSafe();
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

function exitPointerLockSafe(): void {
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock?.();
  }
}

function requestPointerLockSafe(): void {
  try {
    canvas.requestPointerLock?.();
  } catch {
    // Fallback arrow-key look still works
  }
}

function respawnAtAltar(): void {
  defeatShown = false;
  hud.showDefeat(false);
  spells.clearProjectilesAndHazards();
  player.resetAtSpawn(world.spawnPoint);
  boss.reset();
  lockTarget = null;
  hud.showToast('Você renasceu no Altar Rúnico.', 2.5);
  requestPointerLockSafe();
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
  requestPointerLockSafe();
}

hud = new GameHUD(hudRoot, {
  onPlay: () => {
    sfx.unlock();
    gameStarted = true;
    hud.hideStart();
    hud.showToast('Explore as ruínas • Tab trava mira • Q conjura Selo Rúnico', 3.6);
    requestPointerLockSafe();
  },
  onRespawn: () => {
    sfx.unlock();
    respawnAtAltar();
  },
  onContinueExplore: () => {
    sfx.unlock();
    victoryShown = false;
    victoryDismissed = true;
    hud.showVictory(false);
    requestPointerLockSafe();
  },
  onRestartAll: () => {
    sfx.unlock();
    restartAll();
  },
});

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

  if (!gameStarted) return;
  sfx.unlock();

  if (code === 'Space') player.tryJump();
  else if (code === 'ShiftLeft' || code === 'ShiftRight') player.tryDodge(computeMoveDir());
  else if (code === 'KeyJ') player.tryArcaneSlash(lockTarget);
  else if (code === 'KeyK') player.tryCrystalDart(lockTarget, gameCamera.getForward3D());
  else if (code === 'KeyQ' || code === 'KeyL') player.tryRuneSeal(lockTarget);
  else if (code === 'Tab') toggleLockOn();
  else if (code === 'KeyE') tryInteract();
  else if (code === 'KeyR' && !victoryShown) respawnAtAltar();
  else if (code === 'KeyH') hud.toggleControlsHelp();
  else if (code === 'KeyM') hud.setMuted(sfx.toggleMute());
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

canvas.addEventListener('mousedown', (e) => {
  if (!gameStarted || defeatShown || victoryShown) return;
  sfx.unlock();
  if (document.pointerLockElement !== canvas) {
    requestPointerLockSafe();
  }
  if (e.button === 0) {
    player.tryArcaneSlash(lockTarget);
  } else if (e.button === 2) {
    player.tryCrystalDart(lockTarget, gameCamera.getForward3D());
  } else if (e.button === 1) {
    e.preventDefault();
    toggleLockOn();
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (!gameStarted || lockTarget || document.pointerLockElement !== canvas) return;
  gameCamera.addLookInput(e.movementX, e.movementY);
});

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  gameCamera.resize(w / h);
});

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

  // Arrow-key camera look fallback when pointer is unlocked
  if (gameStarted && !lockTarget) {
    const turnSpeed = 2.1;
    if (keys.has('ArrowLeft')) gameCamera.yaw += turnSpeed * rawDt;
    if (keys.has('ArrowRight')) gameCamera.yaw -= turnSpeed * rawDt;
    if (keys.has('ArrowUp')) gameCamera.pitch = Math.max(0.06, gameCamera.pitch - 1.1 * rawDt);
    if (keys.has('ArrowDown')) gameCamera.pitch = Math.min(0.92, gameCamera.pitch + 1.1 * rawDt);
  }

  // Gentle cinematic camera orbit on the title screen
  if (!gameStarted) {
    elapsed += rawDt;
    world.update(rawDt, elapsed);
    const orbit = Math.sin(elapsed * 0.22) * 0.25;
    gameCamera.camera.position.set(Math.sin(orbit) * 14, 5.2, 26.5);
    gameCamera.camera.lookAt(0, 2.5, -2);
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
    exitPointerLockSafe();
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

  // Update camera & HUD
  const reticle = gameCamera.update(rawDt, player.position, lockTarget, window.innerWidth, window.innerHeight);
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

  renderer.render(scene, gameCamera.camera);
}

requestAnimationFrame(animate);
