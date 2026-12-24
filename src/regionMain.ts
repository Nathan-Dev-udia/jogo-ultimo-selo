import * as THREE from 'three';
import './styles/hud.css';
import './styles/region.css';
import { SoundFX } from './game/audio';
import { setLevelPhysics } from './game/world';
import { SpellAndVfxSystem } from './game/spells';
import type { EnemyEntity } from './game/enemy';
import { CrystalGolem, StoneGuardian, ToyMonster } from './game/toy/monsters';
import { GameHUD } from './game/hud';
import { setRetroTextureFiltering, createRuneCircleTexture } from './game/textures';
import { TopDownCamera } from './game/topCamera';
import { SpellEffects } from './game/spellEffects';
import { ImpactFx } from './game/impactFx';
import type { PropHit } from './game/level/props';
import { AltarPanel, SpellBarHud } from './game/spellBarHud';
import { BLADE_LEVELS, FOCUS, SLOT_KEYS, SPELLS, SPELL_ORDER, type SpellId } from './game/spellbook';
import { CharacterMenu } from './game/characterMenu';
import { SpellWheel } from './game/spellWheel';
import { ToyHeroPlayer } from './game/toy/heroPlayer';
import { buildLevel, type LevelInteractable } from './game/level/buildLevel';
import { createEnvironment } from './game/level/environment';
import { CLAREIRA } from './game/level/data/clareira';
import { setCurrentNode, unlockRegion } from './game/progress';

/**
 * Região jogável nova: herói em código, câmera alta e fase montada a partir de arquivo de dados.
 * Controles de ação com mira no mouse: WASD move, botão esquerdo Lâmina, botão direito Dardo,
 * Q/R/F as outras magias (escolhidas no menu, tecla I ou Tab), Espaço esquiva, E interagir.
 * Segurar Shift (ou o botão do meio) quase para o tempo e abre a roda de magias.
 *
 * Parâmetros de URL (úteis para teste e screenshot):
 *   ?autoplay        pula a tela inicial
 *   ?at=x,z          começa nessa posição
 *   ?zoom=40         distância da câmera (ver a fase mais de longe)
 *   ?semhud          esconde a HUD
 *   ?sim=5           adianta 5 s em passos fixos e congela (&bot: quebra a porta e luta;
 *                    &bot=segredos: coleta tudo e evolui a espada; &bot=magias: testa as magias novas;
 *                    &bot=golpe&mira=x,z: combo de espada na direção; com &magia=selo, lança a magia;
 *                    &bot=impacto: confere quebra de objetos, escudo e onda da espada;
 *                    &bot=menu: confere o menu do herói e deixa ele aberto;
 *                    &bot=tempo: confere o tempo parado e a armadura; &foto=roda|mira para ver a tela)
 *   ?debug           expõe window.__fase no console (?debug&portas já abre as portas rúnicas)
 */

const params = new URLSearchParams(location.search);
const stage = document.getElementById('game-stage') as HTMLElement;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

const stageSize = (): { width: number; height: number } => ({
  width: Math.max(1, stage.clientWidth || 960),
  height: Math.max(1, stage.clientHeight || 540),
});

// ---------- Renderizador ----------
const RETRO_PIXEL_SCALE = 3;
const RETRO_STORAGE_KEY = 'projeto-mago:retro';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(stageSize().width, stageSize().height, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

let retroMode = false;
function setRetroMode(on: boolean): void {
  retroMode = on;
  renderer.setPixelRatio(on ? 1 / RETRO_PIXEL_SCALE : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(stageSize().width, stageSize().height, false);
  canvas.classList.toggle('retro', on);
  setRetroTextureFiltering(on);
  try {
    localStorage.setItem(RETRO_STORAGE_KEY, on ? '1' : '0');
  } catch {
    /* navegação privada: só não salva */
  }
}

// ---------- Cena, fase e ambiente ----------
const scene = new THREE.Scene();
const env = createEnvironment(scene);
const level = buildLevel(CLAREIRA, 7);
scene.add(level.group);
setLevelPhysics(level.terrainHeight, level.resolveBounds, level.blocksShot);
setCurrentNode('clareira');

const cam = new TopDownCamera(stageSize().width / stageSize().height);
const sfx = new SoundFX();

let hud: GameHUD;
let gameStarted = false;
let defeatShown = false;
let dialogOpen = false;

const fx = new ImpactFx(scene);
const MANA_DROP = 8;

/** Som e partículas do que um golpe atingiu no cenário. */
function showPropHits(hits: PropHit[], heavy: boolean): void {
  for (const h of hits) {
    if (h.broke) {
      fx.debris(h.point, h.material, 18, h.dir, 1.1, 0.28);
      fx.dust(h.point, 6, 0.5);
      fx.star(h.point, 1.7);
      fx.manaDrop(h.point, MANA_DROP);
      sfx.playBreak(h.material);
      cam.addShake(0.16);
      continue;
    }
    if (h.material === 'folha') {
      fx.debris(h.point, 'folha', 7, h.dir, 0.9, 0.4);
      // A copa solta folhas que caem devagar
      if (h.kind === 'arvore') fx.debris(h.point.clone().addScaledVector(h.dir, 0.4).setY(2.7), 'folha', 9, undefined, 0.55, 1.1);
    } else {
      fx.debris(h.point, h.material, 6, h.dir.clone().negate(), 0.9, 0.08);
      fx.star(h.point, 1.1);
    }
    sfx.playImpact(h.material, heavy);
  }
}

const spells = new SpellAndVfxSystem(scene, {
  brightWorld: true,
  shotHitsWorld: (pos, vel) => {
    const hit = level.shotHit(pos, vel);
    if (hit) showPropHits([hit], false);
    return hit !== null;
  },
  hitstop: (s) => cam.triggerHitstop(s),
  shake: (i) => cam.addShake(i),
  onPlayerSpellHit: (manaGain, heavy) => {
    if (manaGain > 0) player.addMana(manaGain);
    sfx.playHit(heavy);
  },
  onEnemyProjectileHitPlayer: (dmg, sourcePos) => {
    player.takeDamage(dmg, sourcePos);
  },
});

const effects = new SpellEffects(
  scene,
  spells,
  (heavy) => {
    sfx.playHit(heavy);
    cam.addShake(heavy ? 0.2 : 0.06);
  },
  {
    // Força negativa: a folhagem é puxada para o centro
    vortexPulse: (center, radius) => showPropHits(level.impact({ center, radius, strength: -1.2 }), false),
    wavePass: (pos) => showPropHits(level.impact({ center: pos, radius: 1.3, onlyBreakables: true }), true),
  },
);

const player: ToyHeroPlayer = new ToyHeroPlayer(scene, spells, sfx, {
  onHitImpact: (heavy) => {
    cam.triggerHitstop(heavy ? 0.055 : 0.03);
    cam.addShake(heavy ? 0.3 : 0.14);
  },
  onRuneSeal: (center, radius) => {
    level.runeSealAt(center, radius);
  },
  onBonk: () => {
    cam.addShake(0.28);
    sfx.playHit(false);
  },
  onVortex: (center) => effects.spawnVortex(center),
  onBladeWave: (origin, dir, scale) => {
    effects.spawnWave(origin, dir, scale);
    sfx.playBladeWave();
  },
  onSwing: (dir, reach, spin, hitEnemy) => {
    const hits = level.impact({ center: player.position, radius: reach, dir: spin ? undefined : dir, strength: spin ? 1.3 : 1.1 });
    showPropHits(hits, spin);
    if (hitEnemy) wheel.gain(FOCUS.perHit);
    if (spin) fx.dust(player.position, 9, 0.9);
    // Lâmina na parede: faísca e lascas voltando para o herói
    const wall = !hitEnemy && hits.length === 0 ? level.wallContact(player.position, dir, reach - 0.5) : null;
    if (wall) {
      fx.debris(wall, 'pedra', 7, dir.clone().negate(), 0.9, 0.08);
      fx.star(wall, 1.1);
      sfx.playImpact('pedra', spin);
    }
    if (wall || hits.length > 0) {
      cam.addShake(0.1);
      cam.triggerHitstop(0.025);
    }
  },
  onDodge: (dir) => fx.dust(player.position.clone().addScaledVector(dir, -0.4), 5, 0.45),
  onShieldBlock: () => {
    cam.addShake(0.15);
    sfx.playShieldBlock();
    fx.debris(player.position.clone().setY(1.1), 'cristal', 10, undefined, 0.9, 0.5);
    fx.star(player.position.clone().setY(1.1), 2.2);
  },
});

const startAt = params.get('at')?.split(',').map(Number);
const spawn =
  startAt && startAt.length === 2 && startAt.every(Number.isFinite)
    ? new THREE.Vector3(startAt[0], 0, startAt[1])
    : level.spawnPoint.clone();
player.resetAtSpawn(spawn);
const zoomParam = Number(params.get('zoom'));
if (zoomParam > 0) cam.setDistance(zoomParam);
cam.snapTo(player.position);

// ---------- Inimigos ----------
const enemies: EnemyEntity[] = [];
const enemyCallbacks = {
  onDamagePlayer: (amount: number, sourcePos: THREE.Vector3) => {
    player.takeDamage(amount, sourcePos);
  },
  onEnemyDefeated: (enemy: EnemyEntity) => {
    if (enemy.isBoss) {
      // Limpa no fim do passo (o sistema de magias pode estar no meio da lista de projéteis)
      clearHazards = true;
      player.protect(2.5); // vencer e cair junto seria frustrante
      sfx.playChestFanfare();
      sfx.playBreak('pedra');
      fx.debris(enemy.position.clone().setY(1.6), 'pedra', 60, undefined, 1.7, 0.9);
      fx.dust(enemy.position, 14, 1.4);
      cam.addShake(0.55);
      cam.focusOn(enemy.position, 1.8, 16);
      hud.showToast('O Guardião se curvou. O baú dourado do santuário se abriu para você!', 4.5);
    } else {
      player.essences += 2;
      sfx.playHit(true);
      sfx.playBreak('cristal');
      fx.debris(enemy.position.clone().setY(1), 'cristal', 30, undefined, 1.2, 0.5);
      fx.dust(enemy.position, 9, 0.8);
      hud.showToast('Golem de Cristal partido! +2 Essências', 2.4);
    }
  },
  onBossShake: (intensity: number) => cam.addShake(intensity),
  onGroundSlam: (at: THREE.Vector3, radius: number) => {
    slamCount++;
    sfx.playSlam();
    fx.crack(at, radius * 1.7);
    fx.debris(at.clone().setY(0.2), 'pedra', 18, undefined, 1.4, 0.6);
    fx.dust(at, 14, radius * 0.4);
    showPropHits(level.impact({ center: at, radius, strength: 1.5 }), true);
  },
};
// Todo dano em monstro solta lascas na direção do golpe, venha de onde vier
ToyMonster.onHurt = (m, dir, heavy, armored) => {
  const at = m.position.clone().setY(m.centerHeight).addScaledVector(dir, -m.hitRadius * 0.7);
  const material = m.isBoss || armored ? 'pedra' : 'cristal';
  fx.debris(at, material, heavy ? 12 : 7, dir, heavy ? 1.2 : 0.9, 0.15);
  fx.star(at, heavy ? 2.6 : 1.8, heavy);
  sfx.playImpact(material, heavy);
};
ToyMonster.onArmorBreak = (m) => {
  const at = m.position.clone().setY(m.centerHeight);
  fx.debris(at, 'pedra', m.isBoss ? 40 : 22, undefined, 1.5, 0.5);
  fx.star(at, m.isBoss ? 5 : 3.4, true);
  fx.dust(m.position, 12, m.hitRadius);
  sfx.playBreak('pedra');
  cam.addShake(0.35);
  cam.triggerHitstop(0.09);
  hud.showToast('Armadura quebrada! Agora seus golpes derrubam.', 2.4);
};
level.sentinelSpawns.forEach((s, i) => enemies.push(new CrystalGolem(`golem_${i}`, s.pos, scene, spells, enemyCallbacks, s.armored)));
const boss = level.bossSpawn ? new StoneGuardian(level.bossSpawn, scene, spells, enemyCallbacks) : null;
if (boss) enemies.push(boss);
let bossAwake = false;
let clearHazards = false;
let slamCount = 0;

/** Inimigos que podem agir/levar dano agora (o chefe dorme ajoelhado até a porta abrir). */
const activeEnemies = (): EnemyEntity[] => enemies.filter((e) => e !== boss || !boss.isDormant);

// ---------- HUD ----------
hud = new GameHUD(
  hudRoot,
  {
    onPlay: () => startGame(),
    onRespawn: () => respawn(),
    onContinueExplore: () => undefined,
    onRestartAll: () => respawn(),
  },
  {
    startTitle: CLAREIRA.name,
    startSubtitle: `${CLAREIRA.subtitle}.<br/>Explore as ruínas, ache os segredos escondidos e descubra o que a porta roxa guarda.`,
    controlsHtml: `
      <div><strong>WASD</strong> Mover &nbsp;•&nbsp; <strong>Mouse</strong> Mirar</div>
      <div><strong>Botão Esq.</strong> Lâmina &nbsp;•&nbsp; <strong>Botão Dir.</strong> Dardo &nbsp;•&nbsp; <strong>Q R F</strong> Magias</div>
      <div><strong>Espaço</strong> Esquiva &nbsp;•&nbsp; <strong>Shift</strong> Parar o tempo &nbsp;•&nbsp; <strong>E</strong> Interagir &nbsp;•&nbsp; <strong>I</strong> Menu &nbsp;•&nbsp; <strong>Roda</strong> Zoom</div>`,
    defeatSubtitle: 'Sua energia arcana volta ao Altar Rúnico. Use a esquiva para atravessar os ataques.',
  },
);
hud.setRetro(retroMode);
hudRoot.classList.add('region-hud'); // esconde a barra de 3 magias do protótipo
const spellBar = new SpellBarHud(hudRoot);
const altarPanel = new AltarPanel(stage, player, () => {
  if (!player.upgradeBlade()) return;
  sfx.playChestFanfare();
  level.pulseAltar();
  hud.showToast(`${BLADE_LEVELS[player.bladeLevel].name}! ${BLADE_LEVELS[player.bladeLevel].description}`, 4.5);
});
const menu = new CharacterMenu(stage, player, () => sfx.playLockOn());
/** Magia escolhida na roda, esperando o herói terminar o golpe atual para sair. */
let pendingCast: { id: SpellId; at: THREE.Vector3 | null; time: number } | null = null;
const wheel = new SpellWheel(stage, hudRoot, player, {
  onCastSelf: (id) => queueCast(id, null),
  onAssign: (slot, id) => {
    player.assignSpell(slot, id);
    sfx.playLockOn();
  },
  onDenied: (reason) => hud.showToast(reason, 1.8),
  onToggle: (open) => {
    stage.classList.toggle('slow-time', open);
    sfx.playTimeShift(open);
  },
});
/** Lança a magia da roda e devolve o tempo ao normal. */
function queueCast(id: SpellId, at: THREE.Vector3 | null): void {
  wheel.close();
  pendingCast = { id, at, time: 0.7 };
}
const mapBtn = document.createElement('button');
mapBtn.className = 'mini-pill menu-btn';
mapBtn.textContent = 'Mapa-Mundo';
mapBtn.addEventListener('click', () => {
  mapBtn.blur();
  window.location.href = './';
});
const menuBtn = document.createElement('button');
menuBtn.className = 'mini-pill menu-btn';
menuBtn.textContent = 'Menu [I]';
menuBtn.addEventListener('click', () => {
  menuBtn.blur();
  openMenu();
});
hudRoot.querySelector('.top-right-info')!.prepend(mapBtn, menuBtn);
function openMenu(): void {
  if (!canAct() || player.dead) return;
  menu.open();
  sfx.playLockOn();
}
/** Diz como usar a magia recém-aprendida: a tecla, ou o menu se a barra estiver cheia. */
function howToUse(id: SpellId): string {
  const slot = player.loadout.indexOf(id);
  return slot >= 0 ? `Tecla: ${SLOT_KEYS[slot]}.` : 'Abra o menu [I] para equipar.';
}
try {
  if (localStorage.getItem(RETRO_STORAGE_KEY) === '1') {
    setRetroMode(true);
    hud.setRetro(true);
  }
} catch {
  /* ignore */
}

// Caixa de texto (inscrições e murais) e cartão de título da região
const dialogEl = document.createElement('div');
dialogEl.className = 'dialog-box hidden';
dialogEl.innerHTML = '<div class="dialog-title"></div><div class="dialog-text"></div><div class="dialog-next">E ▸</div>';
stage.appendChild(dialogEl);
const titleEl = document.createElement('div');
titleEl.className = 'region-title';
titleEl.innerHTML = `<div class="name">${CLAREIRA.name}</div><div class="sub">${CLAREIRA.subtitle}</div>`;
stage.appendChild(titleEl);

let dialogPages: string[] = [];
let onDialogEnd: (() => void) | null = null;
let dialogPage = 0;
function openDialog(title: string, pages: string[], onEnd: (() => void) | null = null): void {
  onDialogEnd = onEnd;
  dialogPages = pages;
  dialogPage = 0;
  dialogOpen = true;
  dialogEl.querySelector('.dialog-title')!.textContent = title;
  dialogEl.querySelector('.dialog-text')!.textContent = pages[0];
  dialogEl.classList.remove('hidden');
  sfx.playLockOn();
}
function advanceDialog(): void {
  dialogPage++;
  if (dialogPage >= dialogPages.length) {
    dialogOpen = false;
    dialogEl.classList.add('hidden');
    onDialogEnd?.();
    return;
  }
  dialogEl.querySelector('.dialog-text')!.textContent = dialogPages[dialogPage];
  sfx.playLockOn();
}
dialogEl.addEventListener('mousedown', (e) => {
  e.stopPropagation();
  advanceDialog();
});

// Marcador da mira no chão (segue o cursor)
const aimTex = createRuneCircleTexture('#bff8ff', '#ffe066');
const aimMat = new THREE.MeshBasicMaterial({ map: aimTex, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
const aimMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), aimMat);
aimMesh.rotation.x = -Math.PI / 2;
aimMesh.position.y = 0.12;
aimMesh.visible = false;
scene.add(aimMesh);

function startGame(): void {
  if (gameStarted) return;
  gameStarted = true;
  sfx.unlock();
  hud.hideStart();
  titleEl.classList.add('show');
  setTimeout(() => titleEl.classList.remove('show'), 3200);
  setTimeout(() => hud.showToast('WASD para andar • o mouse mira • Espaço esquiva', 4), 3400);
  stage.focus({ preventScroll: true });
}

function respawn(): void {
  sfx.unlock();
  defeatShown = false;
  hud.showDefeat(false);
  spells.clearProjectilesAndHazards();
  effects.clear();
  player.resetAtSpawn(level.spawnPoint);
  if (boss && boss.alive) boss.reset();
  cam.snapTo(player.position);
  hud.showToast('Você renasceu no Altar Rúnico.', 2.5);
  stage.focus({ preventScroll: true });
}

// ---------- Interação ----------
let nearest: LevelInteractable | null = null;

function interact(): void {
  if (dialogOpen) {
    advanceDialog();
    return;
  }
  if (!nearest || player.dead) return;
  const it = nearest;
  if (it.kind === 'altar') {
    player.healFull();
    level.pulseAltar();
    sfx.playAltarHeal();
    hud.showToast('Altar Rúnico: Vida, Mana e Vigor restaurados!', 2.8);
    if (player.bladeLevel < BLADE_LEVELS.length - 1) altarPanel.open();
  } else if (it.kind === 'lore' && it.marker?.type === 'lore') {
    const teaches = it.marker.teaches;
    openDialog(it.marker.title, it.marker.pages, () => {
      if (!teaches || player.knows(teaches.spell)) return;
      player.learn(teaches.spell);
      sfx.playChestFanfare();
      hud.showToast(`${teaches.message} ${howToUse(teaches.spell)}`, 4.5);
    });
  } else if (it.kind === 'secretExit' && it.marker?.type === 'secretExit') {
    const marker = it.marker;
    if (!it.used) {
      it.used = true;
      it.label = 'Caminho revelado no Mapa-Mundo';
      unlockRegion(marker.targetNode, marker.secretKey);
      sfx.playChestFanfare();
      cam.addShake(0.28);
      hud.showToast('Passagem secreta! A Ilhota do Eco apareceu no Mapa-Mundo.', 4.5);
    }
    openDialog(marker.title, [marker.message]);
  } else if (it.kind === 'chest' && it.marker?.type === 'chest' && !it.used) {
    if (it.marker.reward === 'reliquia' && boss && boss.alive) {
      hud.showToast('O baú está selado. O Guardião ainda vigia o santuário.', 3);
      return;
    }
    it.used = true;
    it.chest?.open();
    sfx.playChestFanfare();
    if (it.marker.reward === 'dardoTriplo') player.grantDardoTriplo();
    else if (it.marker.reward === 'escudo') {
      player.learn('escudo');
      player.essences += 2;
    } else if (it.marker.reward === 'botas') player.grantItem('botas');
    else {
      player.grantRelic();
      unlockRegion('torres', 'clareira_reliquia');
    }
    const extra = it.marker.reward === 'escudo' ? howToUse('escudo') : it.marker.reward === 'dardoTriplo' ? '' : it.marker.reward === 'reliquia' ? '' : 'Equipe no menu [I].';
    hud.showToast(`${it.marker.message} ${extra}`, 4.5);
  }
}

// ---------- Entrada ----------
const keys = new Set<string>();
const mouseNdc = new THREE.Vector2();
let mouseInside = false;
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();
let hasAim = false;

function updateAim(): void {
  if (!mouseInside) {
    hasAim = false;
    return;
  }
  raycaster.setFromCamera(mouseNdc, cam.camera);
  hasAim = raycaster.ray.intersectPlane(groundPlane, aimPoint) !== null;
}
let botAim: THREE.Vector3 | null = null;
let botMove: THREE.Vector3 | null = null;
const aim = (): THREE.Vector3 | null => botAim ?? (hasAim ? aimPoint.clone() : null);

function moveDir(): THREE.Vector3 {
  if (botMove) return botMove.clone();
  const v = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) v.z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) v.z += 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) v.x += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) v.x -= 1;
  return v.lengthSq() > 0 ? v.normalize() : v;
}

// Mira da roda: círculo do tamanho real da magia, ou uma faixa na direção do cursor
const previewMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const previewEdge = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
const previewArea = new THREE.Group();
previewArea.add(
  new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), previewMat),
  new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 48).rotateX(-Math.PI / 2), previewEdge),
);
const previewLine = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), previewEdge);
scene.add(previewArea, previewLine);
function updatePreview(): void {
  const def = wheel.armed && hasAim ? SPELLS[wheel.armed] : null;
  previewArea.visible = def !== null;
  previewLine.visible = def?.aim === 'direcao';
  if (!def) return;
  previewMat.color.set(def.color);
  previewEdge.color.set(def.color);
  const p = def.aim === 'ponto' ? player.runeTargetFor(aimPoint) : aimPoint;
  previewArea.position.set(p.x, 0.15, p.z);
  previewArea.scale.setScalar(def.radius ?? 0.5);
  previewLine.position.set(player.position.x, 0.15, player.position.z);
  previewLine.rotation.y = Math.atan2(p.x - player.position.x, p.z - player.position.z);
  previewLine.scale.z = Math.max(0.1, Math.hypot(p.x - player.position.x, p.z - player.position.z) - 0.5);
}

const canAct = (): boolean => gameStarted && !defeatShown && !dialogOpen && !altarPanel.isOpen && !menu.isOpen && !cam.isFocusing;

function castSpell(id: SpellId, at: THREE.Vector3 | null = aim()): void {
  if (!canAct()) return;
  if (id === 'dardo') player.tryCrystalDart(at, activeEnemies());
  else if (id === 'selo') player.tryRuneSeal(at);
  else if (id === 'redemoinho') player.tryVortex(at);
  else player.tryShield();
}

/** Lança a magia que o jogador pôs neste espaço da barra. */
function castSlot(slot: number): void {
  // Com a roda aberta e o mouse numa magia, a tecla troca; senão lança direto
  if (wheel.assignPointed(slot)) return;
  wheel.close();
  const id = player.loadout[slot];
  if (id) castSpell(id);
  else if (canAct()) {
    const spare = SPELL_ORDER.some((s) => player.knows(s) && !player.loadout.includes(s));
    hud.showToast(spare ? 'Espaço vazio. Abra o menu [I] para escolher uma magia.' : 'Espaço vazio. Ainda há magias escondidas nesta região.', 2.6);
  }
}

window.addEventListener('keydown', (e) => {
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (!gameStarted) {
    if (e.code === 'Enter' || e.code === 'Space') startGame();
    return;
  }
  sfx.unlock();
  if (dialogOpen) {
    if (['KeyE', 'Space', 'Enter'].includes(e.code)) advanceDialog();
    return;
  }
  if (e.repeat) return;
  if (altarPanel.isOpen) {
    if (e.code === 'KeyE' || e.code === 'Enter') altarPanel.confirm();
    else if (e.code === 'Escape') altarPanel.close();
    return;
  }
  if (menu.isOpen) {
    menu.onKey(e.code);
    return;
  }
  switch (e.code) {
    case 'KeyI':
    case 'Tab':
      openMenu();
      break;
    case 'ShiftLeft':
    case 'ShiftRight':
      if (canAct() && !player.dead) wheel.open();
      break;
    case 'Space':
      wheel.close();
      if (canAct()) player.tryDodge(moveDir(), aim());
      break;
    case 'KeyQ':
      castSlot(1);
      break;
    case 'KeyJ':
    case 'Digit1':
      if (canAct()) player.tryArcaneSlash(aim());
      break;
    case 'KeyK':
    case 'Digit2':
      castSlot(0);
      break;
    case 'KeyE':
      interact();
      break;
    case 'KeyR':
      if (defeatShown) respawn();
      else castSlot(2);
      break;
    case 'KeyF':
      castSlot(3);
      break;
    case 'KeyH':
      hud.toggleControlsHelp();
      break;
    case 'KeyM':
      hud.setMuted(sfx.toggleMute());
      break;
    case 'KeyP':
      setRetroMode(!retroMode);
      hud.setRetro(retroMode);
      break;
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') wheel.close();
});
// Trocou de janela com a tecla apertada: o navegador não avisa que ela foi solta
window.addEventListener('blur', () => {
  keys.clear();
  wheel.close();
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 1) wheel.close();
});

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouseNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  mouseInside = true;
});
canvas.addEventListener('mouseleave', () => {
  mouseInside = false;
});
canvas.addEventListener('mousedown', (e) => {
  if (!gameStarted) return;
  sfx.unlock();
  stage.focus({ preventScroll: true });
  if (dialogOpen) {
    advanceDialog();
    return;
  }
  if (!canAct()) return;
  updateAim();
  if (e.button === 1) {
    e.preventDefault(); // sem a rolagem automática do navegador
    if (!player.dead) wheel.open();
    return;
  }
  if (wheel.isOpen) {
    if (wheel.armed && e.button === 0) queueCast(wheel.armed, aim());
    else if (wheel.armed && e.button === 2) wheel.disarm();
    return;
  }
  if (e.button === 0) player.tryArcaneSlash(aim());
  else if (e.button === 2) castSlot(0);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    cam.addZoom(e.deltaY);
  },
  { passive: false },
);

function handleResize(): void {
  const { width, height } = stageSize();
  renderer.setSize(width, height, false);
  cam.resize(width / height);
}
window.addEventListener('resize', handleResize);
new ResizeObserver(handleResize).observe(stage);

// ---------- Debug (?debug) ----------
if (params.has('debug')) {
  (window as unknown as { __fase: unknown }).__fase = {
    player,
    level,
    cam,
    tp: (x: number, z: number) => {
      player.resetAtSpawn(new THREE.Vector3(x, 0, z));
      cam.snapTo(player.position);
    },
    hideHud: (hide = true) => {
      hudRoot.style.display = hide ? 'none' : '';
    },
    openDoors: () => level.runeSealAt(new THREE.Vector3(0, 0, -12), 99),
  };
  if (params.has('portas')) level.runeSealAt(new THREE.Vector3(0, 0, -12), 99);
  console.info('[debug] __fase disponível: tp(x, z), hideHud(), openDoors()');
}

// ---------- Laço principal ----------
let last = performance.now();
let elapsed = 0;

/** Avança o jogo em rawDt segundos (sem desenhar). */
function step(rawDt: number): void {
  const frozen = cam.consumeHitstop(rawDt);
  // Lendo ou forjando a espada: o mundo espera
  const paused = dialogOpen || altarPanel.isOpen || menu.isOpen;
  if (wheel.isOpen && (paused || player.dead || cam.isFocusing)) wheel.close();
  const dt = paused ? 0 : wheel.isOpen ? rawDt * FOCUS.worldSpeed : frozen ? rawDt * 0.08 : rawDt;
  elapsed += dt;

  updateAim();
  const acting = canAct();
  const move = acting ? moveDir() : new THREE.Vector3();
  const active = activeEnemies();

  if (pendingCast) {
    // Tenta até sair (o herói pode estar no meio de um golpe)
    castSpell(pendingCast.id, pendingCast.at);
    pendingCast.time -= dt;
    if (player.cooldownRatio(pendingCast.id) > 0 || pendingCast.time <= 0 || player.dead) pendingCast = null;
  }

  if (gameStarted) {
    // Rolar por cima de barril ou vaso quebra em vez de trombar
    if (player.isRolling) showPropHits(level.impact({ center: player.position, radius: 0.85, onlyBreakables: true }), false);
    player.update(dt, move, active, level.colliders);
    for (const e of active) e.update(dt, elapsed, player.position, player.dead, level.colliders);
    // O chefe dormindo (ou levantando) também anima, mas não luta
    if (boss && boss.isDormant) boss.update(dt, elapsed, player.position, player.dead, level.colliders);
    spells.update(dt, active, player.position, player.radius, player.getGroundY(), (center, radius) => {
      sfx.playRuneExplode();
      fx.crack(center, radius * 1.3);
      fx.dust(center, 16, radius * 0.45);
      showPropHits(level.impact({ center, radius, strength: 1.6 }), true);
    });
    effects.update(dt, active);
    fx.update(dt, cam.camera.quaternion, player.position, (amount) => {
      player.addMana(amount);
      sfx.playManaPickup();
    });
    if (clearHazards) {
      clearHazards = false;
      spells.clearProjectilesAndHazards();
    }
  } else {
    player.update(dt, move, [], level.colliders);
  }

  // Porta rúnica abriu: câmera mostra o santuário e o Guardião acorda
  if (level.update(dt, elapsed, player.position)) {
    sfx.playRuneExplode();
    cam.addShake(0.4);
    hud.showToast(CLAREIRA.runeDoorMessage, 4);
    if (boss) {
      cam.focusOn(boss.position, 2.6, 18);
      bossAwake = true;
      boss.wake();
    }
  }

  if (player.dead && !defeatShown) {
    defeatShown = true;
    hud.showDefeat(true);
  }

  // Ponto de interação mais perto
  nearest = null;
  if (acting && !player.dead) {
    let best = Infinity;
    for (const it of level.interactables) {
      if (it.kind === 'chest' && it.used) continue;
      const d = Math.hypot(player.position.x - it.position.x, player.position.z - it.position.z);
      if (d <= it.radius && d < best) {
        best = d;
        nearest = it;
      }
    }
  }
  let prompt: string | null = nearest ? nearest.label : null;
  if (!prompt && acting && level.closedDoorNear(player.position, 5.5)) prompt = CLAREIRA.runeDoorHint;
  const sealSlot = player.loadout.indexOf('selo'); // fora da barra: a dica aponta para o menu
  hud.setPrompt(dialogOpen ? null : prompt, nearest ? 'E' : sealSlot >= 0 ? SLOT_KEYS[sealSlot] : 'I');

  // Mira no chão: o Selo mostra onde vai cair (limitado ao alcance)
  updatePreview();
  aimMesh.visible = acting && hasAim && !player.dead && !wheel.isOpen;
  if (aimMesh.visible) {
    const p = player.runeTargetFor(aimPoint);
    aimMesh.position.set(p.x, 0.12, p.z);
    aimMesh.rotation.z = elapsed * 0.8;
  }

  env.update(player.position);
  ToyMonster.cameraQuat.copy(cam.camera.quaternion);
  const { width, height } = stageSize();
  const reticle = cam.update(rawDt, player.position, player.velocity, null, width, height);
  hud.update(
    rawDt,
    player.getHudSnapshot(),
    { visible: Boolean(boss && boss.alive && bossAwake && boss.engaged), name: boss?.name ?? '', hp: Math.ceil(boss?.hp ?? 0), maxHp: boss?.maxHp ?? 1, armor: boss ? boss.armor / boss.maxArmor : 0 },
    reticle,
    false,
  );
  spellBar.update(player);
  const heroOnScreen = player.position.clone().setY(1).project(cam.camera);
  wheel.update(paused ? 0 : rawDt, (heroOnScreen.x * 0.5 + 0.5) * width, (-heroOnScreen.y * 0.5 + 0.5) * height, width, height);
  menuBtn.classList.toggle('news', menu.hasNews);
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  // Limita entre 0 e 50 ms (o primeiro quadro pode vir com tempo negativo)
  const rawDt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!simulated) step(rawDt);
  menu.renderPortrait(renderer, rawDt);
  renderer.render(scene, cam.camera);
}

// ---------- Robô de teste (?sim=segundos&bot) ----------
// Adianta a partida em passos fixos de 1/60 s e congela para o screenshot.
let simulated = false;
/** Encosta em cada ponto de interesse e interage, como o jogador faria. */
function collectSecrets(): void {
  const touch = (pred: (it: LevelInteractable) => boolean): void => {
    const it = level.interactables.find(pred);
    if (!it) throw new Error('[sim] ponto de interesse não encontrado');
    player.resetAtSpawn(it.position.clone().add(new THREE.Vector3(0, 0, 1.3)));
    step(1 / 60);
    interact();
    while (dialogOpen) advanceDialog();
  };
  const chest = (reward: string) => (it: LevelInteractable) => it.marker?.type === 'chest' && it.marker.reward === reward;
  touch((it) => it.marker?.type === 'lore' && Boolean(it.marker.teaches));
  touch(chest('escudo'));
  touch(chest('dardoTriplo'));
  const altar = (): void => touch((it) => it.kind === 'altar');
  player.essences += 6; // equivale aos três golems
  altar();
  altarPanel.confirm();
  altar();
  const blockedWithoutRelic = player.bladeBlocker();
  altarPanel.confirm();
  altarPanel.close();
  const levelWithoutRelic = player.bladeLevel;
  player.grantRelic();
  altar();
  if (!params.has('painel')) altarPanel.confirm();
  console.info(
    '[sim]',
    JSON.stringify({ redemoinho: player.knows('redemoinho'), escudo: player.knows('escudo'), triplo: player.crystalUpgraded, blockedWithoutRelic, levelWithoutRelic, espada: player.bladeLevel, sobraram: player.essences }),
  );
}

/** Usa cada magia nova contra os golems da praça e mede o efeito. */
function testSpells(seconds: number): void {
  player.learn('redemoinho');
  player.learn('escudo');
  player.hasRelic = true;
  player.essences = 14;
  player.upgradeBlade();
  player.upgradeBlade();
  const foes = enemies.filter((e) => e !== boss).sort((a, b) => a.position.distanceTo(player.position) - b.position.distanceTo(player.position)).slice(0, 2);
  const mid = foes[0].position.clone().lerp(foes[1].position, 0.5);
  const gap = (): number => +foes[0].position.distanceTo(foes[1].position).toFixed(1);
  const gapBefore = gap();
  for (let i = 0; i < seconds * 60; i++) {
    botAim = mid;
    if (i === 5) castSpell('escudo');
    if (i === 60) castSpell('redemoinho');
    if (i > 110) player.tryArcaneSlash(mid);
    step(1 / 60);
  }
  console.info(
    '[sim]',
    JSON.stringify({ gapBefore, gapAfter: gap(), golems: foes.map((e) => e.hp), hp: player.hp, cargasEscudo: player.shieldCharges, mana: Math.round(player.mana), vigor: player.stamina }),
  );
}

/** Golpeia (ou lança uma magia) para um lado e congela: serve para fotografar os efeitos. */
function testSwing(seconds: number): void {
  const [mx, mz] = (params.get('mira') ?? '0,-1').split(',').map(Number);
  const spell = params.get('magia') as SpellId | null;
  const target = player.position.clone().add(new THREE.Vector3(mx, 0, mz));
  botAim = target;
  if (spell) player.learn(spell);
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    if (spell && i === 5) castSpell(spell);
    if (!spell && i >= 5) player.tryArcaneSlash(target);
    step(1 / 60);
  }
  console.info('[sim]', JSON.stringify({ particulas: fx.activeBits, quebraveis: level.breakablesLeft(), mana: Math.round(player.mana), pos: player.position.toArray().map((v) => +v.toFixed(1)) }));
}

/** Confere o menu pelos mesmos cliques e teclas do jogador e o efeito de cada item. */
function testMenu(): void {
  const out: Record<string, unknown> = {};
  const card = (key: string): HTMLElement => stage.querySelector<HTMLElement>(`.char-menu [data-key="${key}"]`)!;
  const press = (code: string): void => void window.dispatchEvent(new KeyboardEvent('keydown', { code }));
  const bar = (): string => player.loadout.map((s) => s ?? '-').join(' ');
  out.botaoAbre = (menuBtn.click(), menu.isOpen);
  card('redemoinho').click();
  out.ocultaNaoEquipa = bar();
  press('Escape');
  player.learn('redemoinho');
  player.learn('escudo');
  out.aprendeu = bar();
  out.temNovidade = menu.hasNews;
  press('KeyI');
  const t0 = elapsed;
  step(1 / 60);
  out.mundoParado = elapsed === t0;
  card('slot0').click();
  card('escudo').click();
  out.troca = bar();
  card('escudo').click();
  out.tira = bar();
  card('dardo').dispatchEvent(new MouseEvent('mouseenter'));
  press('KeyR');
  out.teclaR = bar();
  card('redemoinho').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  out.botaoDireito = bar();
  card('botas').click();
  out.itemOculto = player.equippedItem;
  press('KeyI');
  out.fechou = !menu.isOpen && !menu.hasNews;
  // Lança pelo teclado o que ficou em cada espaço
  player.mana = 100;
  press('KeyR');
  out.manaDepoisDoDardoNoR = Math.round(player.mana);
  // Efeito dos itens: vigor da esquiva, distância corrida em 1 s e recarga
  player.grantItem('botas');
  player.grantRelic();
  for (const id of ['espiral', 'botas', 'reliquia'] as const) {
    player.resetAtSpawn(level.spawnPoint);
    player.equipItem(id);
    botMove = new THREE.Vector3();
    for (let i = 0; i < 600; i++) step(1 / 60);
    player.tryDodge(new THREE.Vector3(0, 0, 1), null);
    const vigor = Math.round(player.maxStamina - player.stamina);
    for (let i = 0; i < 90; i++) step(1 / 60);
    const z = player.position.z;
    botMove = new THREE.Vector3(0, 0, -1);
    for (let i = 0; i < 30; i++) step(1 / 60);
    const andou = +(z - player.position.z).toFixed(2);
    botMove = new THREE.Vector3();
    castSpell('selo');
    out[id] = { vigor, andou, recargaSelo: +(player.cooldownRatio('selo') * 100).toFixed() + '%' };
    for (let i = 0; i < 120; i++) step(1 / 60);
  }
  player.equipItem('botas');
  press('KeyI');
  card('selo').focus();
  console.info('[sim]', JSON.stringify(out));
}

/** Confere o tempo parado e a armadura com as mesmas teclas e cliques do jogador. */
function testTime(): void {
  const out: Record<string, unknown> = {};
  const key = (type: 'keydown' | 'keyup', code: string): void => void window.dispatchEvent(new KeyboardEvent(type, { code }));
  const run = (s: number): void => {
    for (let i = 0; i < Math.round(s * 60); i++) step(1 / 60);
  };
  const card = (id: SpellId): HTMLElement => stage.querySelector<HTMLElement>(`[data-spell="${id}"]`)!;
  const click = (el: HTMLElement, button: number): void => void el.dispatchEvent(new MouseEvent('mousedown', { button, bubbles: true, cancelable: true }));
  const bar = (): string => player.loadout.map((s) => s ?? '-').join(' ');
  player.learn('redemoinho');
  player.learn('escudo');
  const rect = canvas.getBoundingClientRect();
  const look = (fx: number, fy: number): void =>
    void canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy }));
  look(0.62, 0.35);
  run(0.8);

  // 1. Shift segura o tempo, não esquiva mais, e soltar devolve
  key('keydown', 'ShiftLeft');
  out.abriu = wheel.isOpen;
  out.shiftNaoEsquiva = !player.isRolling;
  let t0 = elapsed;
  run(1);
  out.mundoAndouEm1s = +(elapsed - t0).toFixed(3);
  // 2. Trocar magia de tecla sem sair da luta
  card('escudo').dispatchEvent(new MouseEvent('mouseenter'));
  key('keydown', 'KeyQ');
  out.trocaPelaRoda = bar();
  card('escudo').dispatchEvent(new MouseEvent('mouseleave'));
  // 3. Escolher, desistir, escolher de novo e lançar
  click(card('selo'), 0);
  out.mirando = wheel.armed;
  click(canvas, 2);
  out.desistiu = wheel.armed === null && wheel.isOpen;
  if (params.get('foto') === 'roda') return run(0.1);
  click(card('selo'), 0);
  if (params.get('foto') === 'mira') return run(0.1);
  const mana = player.mana;
  click(canvas, 0);
  run(0.05);
  out.lancou = { gastou: Math.round(mana - player.mana), tempoVoltou: !wheel.isOpen };
  // 4. No meio de um golpe, a magia espera a vez
  run(3);
  player.mana = 100;
  player.tryArcaneSlash(aim());
  key('keyup', 'ShiftLeft');
  key('keydown', 'ShiftLeft');
  click(card('dardo'), 0);
  click(canvas, 0);
  run(0.6);
  out.dardoDepoisDoGolpe = player.mana < 95;
  // 5. A barra dura o prometido, fecha sozinha e volta
  key('keyup', 'ShiftLeft');
  wheel.meter = FOCUS.max;
  key('keydown', 'ShiftLeft');
  let s = 0;
  while (wheel.isOpen && s < 30) {
    step(1 / 60);
    s += 1 / 60;
  }
  out.duracaoReal = +s.toFixed(1);
  key('keyup', 'ShiftLeft');
  key('keydown', 'ShiftLeft');
  out.vaziaNaoAbre = !wheel.isOpen;
  key('keyup', 'ShiftLeft');
  t0 = elapsed;
  while (wheel.meter < FOCUS.max && elapsed - t0 < 60) step(1 / 60);
  out.recargaSozinha = +(elapsed - t0).toFixed(1);

  // 6. Armadura: não atordoa nem perde vida até quebrar; o golpe que quebra não passa para a vida
  const golem = enemies.find((e) => e !== boss && e.maxArmor > 0)!;
  const stagger = (): number => (golem as unknown as { staggerTimer: number }).staggerTimer;
  const log: string[] = [];
  for (let i = 0; i < 5; i++) {
    golem.takeDamage(25, 14, golem.position.clone().add(new THREE.Vector3(1, 0, 0)), 2);
    log.push(`${golem.armor}/${golem.hp}${stagger() > 0 ? ' atordoado' : ''}`);
  }
  out.golemCouracado = log;
  golem.reset();
  out.armaduraVoltaNoReset = golem.armor === golem.maxArmor;
  // Espada devolve tempo
  wheel.meter = 3;
  player.resetAtSpawn(golem.position.clone().add(new THREE.Vector3(0, 0, 2)));
  player.tryArcaneSlash(golem.position);
  run(0.3);
  out.tempoPorAcerto = +(wheel.meter - 3 - 0.3 * FOCUS.regen).toFixed(1);
  if (params.get('foto') === 'armadura') return;
  // 7. O golpe que derrota o chefe protege o herói do que ainda estava no ar
  if (boss) {
    player.resetAtSpawn(level.spawnPoint);
    run(2);
    boss.takeDamage(9999, 0, player.position, 0);
    const semArmadura = `${boss.armor}/${boss.hp}`;
    boss.takeDamage(9999, 0, player.position, 0);
    out.chefe = { semArmadura, caiu: !boss.alive, heroiProtegido: !player.takeDamage(50, boss.position) };
  }
  console.info('[sim]', JSON.stringify(out));
}

/** Confere em números: quebrar objetos, mana de volta, escudo bloqueando e dano da espada por nível. */
function testImpact(): void {
  const run = (s: number): void => {
    for (let i = 0; i < s * 60; i++) step(1 / 60);
  };
  const out: Record<string, unknown> = {};
  // 1. Golpe perto de um barril: some da fase e da colisão, e devolve mana
  const before = { n: level.breakablesLeft(), c: level.colliders.length };
  player.mana = 20;
  const target = player.position.clone().add(new THREE.Vector3(1, 0, 0));
  player.tryArcaneSlash(target);
  run(0.3);
  out.quebrou = before.n - level.breakablesLeft();
  out.colisoresRemovidos = before.c - level.colliders.length;
  out.particulasNoAr = fx.activeBits;
  run(1.2);
  out.manaDepois = Math.round(player.mana); // 20 + 8 da gota + ~8 da regeneração em 1.5 s
  run(1.5);
  out.particulasSobrando = fx.activeBits;
  // 2. Escudo: os três primeiros golpes não tiram vida, o quarto tira
  player.resetAtSpawn(level.spawnPoint); // longe dos golems, para nenhum tiro gastar carga
  run(0.1);
  player.learn('escudo');
  castSpell('escudo');
  const hps: number[] = [];
  for (let i = 0; i < 4; i++) {
    run(1);
    player.takeDamage(10, player.position.clone().add(new THREE.Vector3(1, 0, 0)));
    hps.push(player.hp);
  }
  out.vidaPorGolpeComEscudo = hps;
  // 3. Primeiro golpe em cada nível da espada, e o alcance da onda no nível máximo
  const golem = enemies.find((e) => e !== boss)!;
  const hit = (dist: number, swings: number): number => {
    golem.reset();
    player.resetAtSpawn(golem.position.clone().add(new THREE.Vector3(0, 0, dist)));
    run(0.9);
    golem.reset();
    let n = 0;
    for (let i = 0; i < 150 && n < swings; i++) {
      const d0 = player.hero.currentAnim;
      player.tryArcaneSlash(golem.position);
      step(1 / 60);
      if (player.hero.currentAnim !== d0) n++;
    }
    run(0.35);
    return golem.maxHp - golem.hp;
  };
  const dano: number[] = [hit(2, 1)];
  player.hasRelic = true;
  player.essences = 14;
  out.ondaSemNivel3 = hit(6.5, 3);
  player.upgradeBlade();
  dano.push(hit(2, 1));
  player.upgradeBlade();
  dano.push(hit(2, 1));
  out.danoPorNivel = dano;
  out.ondaNivel3 = hit(6.5, 3);
  console.info('[sim]', JSON.stringify(out));
}

function runSimulation(seconds: number, bot: boolean): void {
  simulated = true;
  if (params.get('bot') === 'golpe') return testSwing(seconds);
  if (params.get('bot') === 'impacto') return testImpact();
  if (params.get('bot') === 'menu') return testMenu();
  if (params.get('bot') === 'tempo') return testTime();
  if (params.get('bot') === 'segredos') return collectSecrets();
  if (params.get('bot') === 'magias') return testSpells(seconds);
  let bossDefeatedAt = -1;
  let doorAt = -1;
  let minHp = player.hp;
  let diedAt = -1;
  for (let i = 0; i < seconds * 60; i++) {
    const t = i / 60;
    if (bot && canAct() && !player.dead) {
      const door = level.closedDoorNear(player.position, 9);
      const golden = level.interactables.find((it) => it.marker?.type === 'chest' && it.marker.golden);
      let goal: THREE.Vector3 | null = null;
      if (door) {
        botAim = new THREE.Vector3(0, 0, -19);
        player.tryRuneSeal(botAim);
      } else if (boss && boss.alive && !boss.isDormant) {
        botAim = boss.position.clone();
        goal = boss.position;
        if (player.position.distanceTo(boss.position) < 3.4) {
          goal = null;
          if (i % 100 === 0) player.tryDodge(new THREE.Vector3(1, 0, 0), botAim);
          else player.tryArcaneSlash(botAim);
        }
      } else if (golden && !golden.used && boss && !boss.alive) {
        goal = golden.position;
        if (nearest === golden) interact();
      }
      botMove = goal ? goal.clone().sub(player.position).setY(0).normalize() : new THREE.Vector3();
    }
    step(1 / 60);
    minHp = Math.min(minHp, player.hp);
    if (diedAt < 0 && player.dead) diedAt = t;
    if (doorAt < 0 && level.allDoorsOpen()) doorAt = t;
    if (bossDefeatedAt < 0 && boss && !boss.alive) bossDefeatedAt = t;
  }
  console.info(
    '[sim]',
    JSON.stringify({ doorAt, pancadasNoChao: slamCount, quebraveis: level.breakablesLeft(), bossHp: boss?.hp, bossDefeatedAt, minHp, diedAt, relic: player.hasRelic, pos: player.position.toArray().map((v) => +v.toFixed(1)) }),
  );
}

if (params.has('autoplay')) startGame();
if (params.has('semhud')) hudRoot.style.display = titleEl.style.display = 'none';
if (params.has('sim')) runSimulation(Number(params.get('sim')) || 0, params.has('bot'));
requestAnimationFrame(frame);
