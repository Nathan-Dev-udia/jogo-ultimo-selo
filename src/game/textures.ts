import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size = 512): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

// ---------------------------------------------------------------------------
// Modo visual: "pintado" (padrão, estilizado tipo Zelda 3DS) ou "retrô" (PS1/PS2).
// Toda textura de mundo passa por configureTexture e fica registrada aqui, para o
// modo retrô poder trocar o filtro de todas de uma vez.
// ---------------------------------------------------------------------------
const worldTextures = new Set<THREE.Texture>();
let retroFiltering = false;

function applyFiltering(tex: THREE.Texture): void {
  if (retroFiltering) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
  } else {
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
  }
  tex.needsUpdate = true;
}

/** Liga/desliga o filtro "pixel duro" em todas as texturas de mundo. */
export function setRetroTextureFiltering(on: boolean): void {
  retroFiltering = on;
  worldTextures.forEach(applyFiltering);
}

function configureTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  applyFiltering(tex);
  worldTextures.add(tex);
  const baseDispose = tex.dispose.bind(tex);
  tex.dispose = () => {
    worldTextures.delete(tex);
    baseDispose();
  };
  return tex;
}

function pick<T>(rand: () => number, arr: T[]): T {
  return arr[Math.floor(rand() * arr.length)];
}

/** Desenha `draw(x, y)` também deslocado ±size, para a pincelada continuar do outro lado (textura sem emenda). */
function tiled(size: number, x: number, y: number, reach: number, draw: (x: number, y: number) => void): void {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      const px = x + ox;
      const py = y + oy;
      if (px + reach < 0 || px - reach > size || py + reach < 0 || py - reach > size) continue;
      draw(px, py);
    }
  }
}

/** Pincelada: elipse suave com leve degradê, como tinta guache. */
function stroke(
  ctx: CanvasRenderingContext2D,
  size: number,
  x: number, y: number,
  rx: number, ry: number,
  rot: number,
  color: string,
  alpha: number,
): void {
  tiled(size, x, y, Math.max(rx, ry), (px, py) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
    g.addColorStop(0, color);
    g.addColorStop(0.7, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

/**
 * Paleta oficial do concept (amostras laterais de ref/Designer (1).png):
 * azul profundo, ciano/teal, verde, roxo, pedra lavanda e marrom couro.
 */
export const PALETTE = {
  blue: '#1f4fa0',
  teal: '#1fa3a8',
  green: '#3fa34a',
  purple: '#7a3fb0',
  stone: '#a8a8b8',
  brown: '#7a5428',
  gold: '#e8b84b',
  // Céu de fim de tarde (azul limpo -> dourado no horizonte)
  skyTop: '#2f6fd0',
  skyMid: '#78b4f0',
  skyHorizon: '#ffe0b0',
  fog: '#bcd2f2',
  // Pedra das ruínas (cinza lavanda quente)
  stoneLight: '#cfcbd8',
  stoneMid: '#aaa8bd',
  stoneDark: '#8b89a3',
  stoneShadow: '#686885',
  mortar: '#55566e',
  moss: '#5fae45',
  mossDark: '#3d8236',
};

/**
 * Grama pintada à mão: base verde viva com pinceladas claras/escuras e florzinhas
 * roxas e ciano (cores do herói).
 */
export function createGrassTexture(repeatX = 16, repeatY = 16): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(101);

  ctx.fillStyle = '#56a943';
  ctx.fillRect(0, 0, size, size);

  // Manchas grandes de luz e sombra
  const patches = ['#6cbd4c', '#4a9a3c', '#7ccb55', '#479238', '#62b448'];
  for (let i = 0; i < 40; i++) {
    stroke(ctx, size, rand() * size, rand() * size, 30 + rand() * 40, 18 + rand() * 25, rand() * Math.PI, pick(rand, patches), 0.45);
  }

  // Pinceladas de folha (traços curtos inclinados)
  const blades = ['#3f8a33', '#7fd45a', '#94de68', '#4f9e3c', '#3a7d30'];
  for (let i = 0; i < 520; i++) {
    stroke(ctx, size, rand() * size, rand() * size, 4 + rand() * 4, 1.4 + rand() * 1.2, -1.2 + rand() * 0.5, pick(rand, blades), 0.55);
  }

  // Florzinhas
  const flowers = ['#b48cf0', '#6fe3dc', '#fff3b0', '#ffffff'];
  for (let i = 0; i < 26; i++) {
    stroke(ctx, size, rand() * size, rand() * size, 2.2, 2.2, 0, pick(rand, flowers), 0.95);
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Blocos de pedra pintados, cinza lavanda com luz quente em cima e musgo nas juntas.
 */
export function createStoneTexture(repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(202);

  ctx.fillStyle = PALETTE.mortar;
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const rowH = size / rows;
  const tones = [PALETTE.stoneLight, PALETTE.stoneMid, PALETTE.stoneMid, PALETTE.stoneDark, '#bdb9cc'];

  for (let r = 0; r < rows; r++) {
    const cols = 2;
    const offset = r % 2 === 0 ? 0 : size / 4;
    const colW = size / cols;

    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset + 4;
      const by = r * rowH + 4;
      const bw = colW - 8;
      const bh = rowH - 8;
      const base = pick(rand, tones);

      // Bloco com cantos arredondados
      ctx.globalAlpha = 1;
      ctx.fillStyle = base;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 10);
      ctx.fill();

      // Luz quente no topo, sombra azulada embaixo
      const grad = ctx.createLinearGradient(0, by, 0, by + bh);
      grad.addColorStop(0, 'rgba(255, 240, 215, 0.45)');
      grad.addColorStop(0.45, 'rgba(255, 240, 215, 0)');
      grad.addColorStop(1, 'rgba(60, 60, 110, 0.35)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 10);
      ctx.fill();

      // Pinceladas de textura dentro do bloco
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 10);
      ctx.clip();
      for (let s = 0; s < 14; s++) {
        const light = rand() > 0.5;
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = light ? '#e8e4ee' : '#73718e';
        ctx.beginPath();
        ctx.ellipse(bx + rand() * bw, by + rand() * bh, 6 + rand() * 12, 3 + rand() * 5, rand() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      // Rachadura ocasional
      if (rand() > 0.7) {
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = PALETTE.stoneShadow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        let cx = bx + 12 + rand() * (bw - 24);
        ctx.moveTo(cx, by + 6);
        for (let cy = by + 6; cy < by + bh - 6; cy += 8) {
          cx += (rand() - 0.5) * 8;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
      // Musgo escorrendo do topo
      if (rand() > 0.4) {
        for (let m = 0; m < 6; m++) {
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = rand() > 0.4 ? PALETTE.moss : PALETTE.mossDark;
          const mx = bx + rand() * bw;
          const len = 6 + rand() * 14;
          ctx.beginPath();
          ctx.ellipse(mx, by + len * 0.4, 5 + rand() * 7, len * 0.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Casca de árvore pintada com veios verticais.
 */
export function createBarkTexture(repeatX = 1, repeatY = 2): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(303);

  ctx.fillStyle = '#6e4a30';
  ctx.fillRect(0, 0, size, size);

  const tones = ['#553722', '#8a5f3d', '#9b6c45', '#46301f'];
  for (let i = 0; i < 70; i++) {
    stroke(ctx, size, rand() * size, rand() * size, 14 + rand() * 18, 2.5 + rand() * 3, Math.PI / 2 + (rand() - 0.5) * 0.2, pick(rand, tones), 0.55);
  }
  for (let i = 0; i < 6; i++) {
    stroke(ctx, size, rand() * size, rand() * size, 7, 5, 0, PALETTE.mossDark, 0.7);
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Folhagem pintada: tufos de folhas claros sobre verde profundo.
 */
export function createFoliageTexture(repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(404);

  ctx.fillStyle = '#3a8f3c';
  ctx.fillRect(0, 0, size, size);

  const leafColors = ['#2c7531', '#46a645', '#5fbd50', '#24632b', '#7fd25e'];
  for (let i = 0; i < 160; i++) {
    stroke(ctx, size, rand() * size, rand() * size, 6 + rand() * 6, 4 + rand() * 3, rand() * Math.PI, pick(rand, leafColors), 0.6);
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Piso xadrez de lajotas (bege quente + pedra lavanda), igual às cenas "Em Ação" do concept.
 */
export function createPathTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(505);

  ctx.fillStyle = '#5d5a62';
  ctx.fillRect(0, 0, size, size);

  const cells = 4;
  const cell = size / cells;
  const warm = ['#d2c19b', '#c7b48c', '#dccba6'];
  const cool = ['#aeacc2', '#a3a1b9', '#b8b6ca'];

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const x = c * cell + 3;
      const y = r * cell + 3;
      const w = cell - 6;
      const isWarm = (r + c) % 2 === 0;
      ctx.globalAlpha = 1;
      ctx.fillStyle = pick(rand, isWarm ? warm : cool);
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, 7);
      ctx.fill();

      const grad = ctx.createLinearGradient(x, y, x + w, y + w);
      grad.addColorStop(0, 'rgba(255,245,225,0.35)');
      grad.addColorStop(0.5, 'rgba(255,245,225,0)');
      grad.addColorStop(1, 'rgba(50,50,90,0.25)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, 7);
      ctx.fill();

      for (let s = 0; s < 5; s++) {
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = isWarm ? '#9a8a68' : '#7a7894';
        ctx.beginPath();
        ctx.ellipse(x + 8 + rand() * (w - 16), y + 8 + rand() * (w - 16), 4 + rand() * 6, 2 + rand() * 3, rand() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Grama nascendo entre as lajotas
  for (let i = 0; i < 18; i++) {
    const onRow = rand() > 0.5;
    const k = Math.floor(rand() * cells) * cell;
    const t = rand() * size;
    const color = rand() > 0.5 ? PALETTE.moss : PALETTE.mossDark;
    if (onRow) stroke(ctx, size, t, k, 7, 3, 0, color, 0.9);
    else stroke(ctx, size, k, t, 3, 7, 0, color, 0.9);
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Pano/estandarte roxo com a espiral rúnica teal (mesmo símbolo da capa do herói).
 * Desenhado em 16x32 "pixels lógicos" ampliados 4x, para ficar nítido nos dois modos.
 */
export function createBannerTexture(): THREE.CanvasTexture {
  const w = 16;
  const h = 32;
  const k = 4;
  const canvas = document.createElement('canvas');
  canvas.width = w * k;
  canvas.height = h * k;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(k, k);
  ctx.fillStyle = '#5a2f8f';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#7a3fb0';
  for (let y = 0; y < h; y += 2) ctx.fillRect(y % 4 === 0 ? 0 : 1, y, w - 1, 1);
  ctx.fillStyle = '#1fa3a8';
  ctx.fillRect(0, 0, w, 2);
  ctx.fillRect(0, h - 4, w, 1);
  // Espiral
  const spiral = [
    [7, 10], [8, 10], [9, 11], [9, 12], [8, 13], [7, 13], [6, 12], [6, 11],
    [5, 10], [5, 9], [6, 8], [7, 8], [8, 8], [9, 8], [10, 9], [11, 10],
    [11, 11], [11, 12], [11, 13], [10, 14], [9, 15], [8, 15], [7, 15], [6, 15],
    [5, 14], [4, 13],
  ];
  ctx.fillStyle = '#5fe0d6';
  for (const [x, y] of spiral) ctx.fillRect(x, y + 4, 1, 1);
  // Franja
  ctx.fillStyle = '#1fa3a8';
  for (let x = 0; x < w; x += 2) ctx.fillRect(x, h - 2, 1, 2);
  const tex = configureTexture(canvas, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}


/**
 * Glowing concentric arcane rune circle (transparent background) for Selo Rúnico & Altar.
 */
export function createRuneCircleTexture(primary = '#4cf0ff', accent = '#ffd966'): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer soft glow
  const glow = ctx.createRadialGradient(cx, cy, 40, cx, cy, 250);
  glow.addColorStop(0, 'rgba(76, 240, 255, 0.32)');
  glow.addColorStop(0.55, 'rgba(76, 240, 255, 0.14)');
  glow.addColorStop(1, 'rgba(76, 240, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Concentric rings
  ctx.shadowColor = primary;
  ctx.shadowBlur = 16;
  ctx.strokeStyle = primary;

  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 200, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.shadowColor = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 152, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = primary;
  ctx.shadowColor = primary;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.stroke();

  // Hexagram / star geometry
  const drawPoly = (sides: number, radius: number, rot: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i <= sides; i++) {
      const a = rot + (i * Math.PI * 2) / sides;
      const px = cx + Math.cos(a) * radius;
      const py = cy + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };

  drawPoly(3, 150, -Math.PI / 2, accent);
  drawPoly(3, 150, Math.PI / 2, primary);
  drawPoly(6, 198, 0, 'rgba(76, 240, 255, 0.7)');

  // Arcane rune glyphs between outer rings
  const runeCount = 16;
  ctx.strokeStyle = accent;
  ctx.shadowColor = accent;
  ctx.lineWidth = 3;
  for (let i = 0; i < runeCount; i++) {
    const a = (i * Math.PI * 2) / runeCount;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 176, cy + Math.sin(a) * 176);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath();
    if (i % 3 === 0) {
      ctx.moveTo(0, -11);
      ctx.lineTo(0, 11);
      ctx.moveTo(-7, -4);
      ctx.lineTo(0, -11);
      ctx.lineTo(7, -4);
    } else if (i % 3 === 1) {
      ctx.moveTo(-6, -10);
      ctx.lineTo(6, -10);
      ctx.lineTo(0, 10);
      ctx.closePath();
    } else {
      ctx.moveTo(-6, -10);
      ctx.lineTo(6, 0);
      ctx.lineTo(-6, 10);
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 10);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Center emblem (diamond + dot)
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = primary;
  ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


