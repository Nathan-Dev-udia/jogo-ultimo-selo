import * as THREE from 'three';
import { ToyHero } from './game/toy/hero';
import { EXPRESSIONS, type Expression } from './game/toy/toyTextures';
import type { HeroAnimName } from './game/toy/poses';

/**
 * Prévia do herói estilo brinquedo (http://localhost:5173/hero-preview.html).
 * - Padrão: "ficha de personagem" 1536x1024 no mesmo formato de
 *   ref/concept/Ficha de Personagem_ Aventureiro Místico.png (para comparar lado a lado).
 * - ?live: herói animado, arraste para girar a câmera.
 *   Teclas: 1 parado · 2 correr (em círculo) · 3 golpe · 4 magia · E troca a expressão.
 */

const params = new URLSearchParams(location.search);
const live = params.has('live');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(live ? Math.min(devicePixelRatio, 2) : 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const BG = new THREE.Color('#f3ece0');
scene.background = BG;

// Luz de estúdio suave (parecida com a da ficha)
scene.add(new THREE.HemisphereLight('#fff7ea', '#b9a98f', 1.25));
const key = new THREE.DirectionalLight('#fff1dc', 1.9);
key.position.set(2.5, 4, 5);
scene.add(key);
const rim = new THREE.DirectionalLight('#cfe2ff', 1.1);
rim.position.set(-3, 3, -4);
scene.add(rim);
const fill = new THREE.DirectionalLight('#ffe9d6', 0.5);
fill.position.set(-4, 1.5, 2);
scene.add(fill);

// Sombra "blob" suave no chão (barata, sem shadow map)
function blobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(60,40,20,0.45)');
  g.addColorStop(1, 'rgba(60,40,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false });

function addHero(x: number): ToyHero {
  const hero = new ToyHero();
  hero.root.position.x = x;
  scene.add(hero.root);
  // Sombra como filha do herói: acompanha quando ele anda
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2), blobMat);
  blob.position.y = 0.002;
  hero.root.add(blob);
  return hero;
}

function addLabel(text: string, left: number, top: number): void {
  const el = document.createElement('div');
  el.className = 'label';
  el.textContent = text;
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  document.body.appendChild(el);
}

if (!live) {
  // ------------------------------------------------------------------ Ficha
  const W = 1536;
  const H = 1024;
  renderer.setSize(W, H);

  interface Panel {
    x: number;
    y: number;
    w: number;
    h: number;
    cam: THREE.PerspectiveCamera;
    label: string;
  }
  const panels: Panel[] = [];
  const panel = (x: number, y: number, w: number, h: number, label: string, fov: number, pos: THREE.Vector3, look: THREE.Vector3) => {
    const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 50);
    cam.position.copy(pos);
    cam.lookAt(look);
    panels.push({ x, y, w, h, cam, label });
  };

  let slot = 0;
  const nextX = () => (slot++) * 6;

  // Frente / lado / costas
  const views: Array<[string, (hx: number) => THREE.Vector3]> = [
    ['FRENTE', (hx) => new THREE.Vector3(hx, 0.78, 4.4)],
    ['LADO', (hx) => new THREE.Vector3(hx - 4.4, 0.78, 0)],
    ['COSTAS', (hx) => new THREE.Vector3(hx, 0.78, -4.4)],
  ];
  views.forEach(([label, camPos], i) => {
    const hx = nextX();
    const hero = addHero(hx);
    hero.setExpression('neutral');
    hero.root.updateMatrixWorld(true);
    hero.cape.settle(2);
    panel(i * 355, 0, 355, 630, label, 21, camPos(hx), new THREE.Vector3(hx, 0.72, 0));
  });

  // Expressões
  const exprs: Expression[] = ['happy', 'determined', 'surprised', 'tired'];
  const exprNames: Record<Expression, string> = {
    neutral: 'NEUTRO',
    happy: 'FELIZ',
    determined: 'DETERMINADO',
    surprised: 'SURPRESO',
    tired: 'CANSADO',
  };
  exprs.forEach((e, i) => {
    const hx = nextX();
    const hero = addHero(hx);
    hero.setExpression(e);
    hero.root.updateMatrixWorld(true);
    hero.cape.settle(1);
    panel(i * 266, 640, 266, 384, exprNames[e], 20, new THREE.Vector3(hx, 1.1, 2.45), new THREE.Vector3(hx, 1.02, 0));
  });

  // Poses de ação (no lugar da vista "explodida" da ficha)
  const actions: Array<[string, HeroAnimName, number, Expression]> = [
    ['CORRENDO', 'run', 0.14, 'determined'],
    ['GOLPE DA LÂMINA', 'slash', 0.27, 'determined'],
    ['CONJURANDO', 'cast', 0.3, 'determined'],
  ];
  actions.forEach(([label, anim, t, e], i) => {
    const hx = nextX();
    const hero = addHero(hx);
    hero.setExpression(e);
    hero.poseAt(anim, t);
    hero.root.updateMatrixWorld(true);
    hero.cape.settle(2);
    panel(1075, i * 341, 461, 341, label, 24, new THREE.Vector3(hx + 2.4, 1.05, 3.1), new THREE.Vector3(hx, 0.68, 0));
  });

  renderer.setScissorTest(true);
  for (const p of panels) {
    const yGL = H - p.y - p.h;
    renderer.setViewport(p.x, yGL, p.w, p.h);
    renderer.setScissor(p.x, yGL, p.w, p.h);
    renderer.setClearColor(BG);
    renderer.render(scene, p.cam);
    addLabel(p.label, p.x + 14, p.y + 10);
  }
  // Divisórias como na ficha
  const lines = document.createElement('div');
  lines.innerHTML = `
    <div style="position:absolute;left:1068px;top:0;width:2px;height:1024px;background:#d8ccb8"></div>
    <div style="position:absolute;left:0;top:634px;width:1066px;height:2px;background:#d8ccb8"></div>`;
  document.body.appendChild(lines);
  (window as unknown as { __ready: boolean }).__ready = true;
} else {
  // ------------------------------------------------------------------ Modo interativo
  const hero = addHero(0);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  let yaw = 0.5;
  let pitch = 0.25;
  let dist = 4.2;
  let exprIdx = 0;
  let running = false;
  let runAngle = 0;

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  let dragging = false;
  addEventListener('pointerdown', () => (dragging = true));
  addEventListener('pointerup', () => (dragging = false));
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    yaw -= e.movementX * 0.008;
    pitch = THREE.MathUtils.clamp(pitch + e.movementY * 0.006, -0.2, 1.2);
  });
  addEventListener('wheel', (e) => (dist = THREE.MathUtils.clamp(dist + e.deltaY * 0.003, 1.5, 9)));
  addEventListener('keydown', (e) => {
    if (e.key === '1') {
      running = false;
      hero.play('idle');
    }
    if (e.key === '2') {
      running = true;
      hero.play('run');
    }
    if (e.key === '3') hero.play('slash', true);
    if (e.key === '4') hero.play('cast', true);
    if (e.key.toLowerCase() === 'e') {
      exprIdx = (exprIdx + 1) % EXPRESSIONS.length;
      hero.setExpression(EXPRESSIONS[exprIdx]);
    }
  });
  hero.play('idle');

  const help = document.createElement('div');
  help.id = 'help';
  help.innerHTML = '<b>1</b> parado · <b>2</b> correr · <b>3</b> golpe · <b>4</b> magia · <b>E</b> expressão · arraste para girar · roda do mouse = zoom';
  document.body.appendChild(help);

  const target = new THREE.Vector3(0, 0.7, 0);
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (running && hero.currentAnim === 'run') {
      // Corre em círculo para a capa mostrar a inércia
      runAngle += dt * 1.9;
      hero.root.position.set(Math.cos(runAngle) * 1.4, 0, Math.sin(runAngle) * 1.4);
      hero.root.rotation.y = -runAngle;
    }
    hero.update(dt);
    // Câmera segue o herói (suavizado)
    target.lerp(new THREE.Vector3(hero.root.position.x, 0.7, hero.root.position.z), Math.min(1, dt * 6));
    cam.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    cam.lookAt(target);
    renderer.render(scene, cam);
  };
  requestAnimationFrame(loop);
}
