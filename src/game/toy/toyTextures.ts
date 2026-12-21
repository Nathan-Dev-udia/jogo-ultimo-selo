import * as THREE from 'three';

/**
 * Texturas dos personagens estilo "brinquedo", todas desenhadas em código (canvas).
 * Referência visual: ref/concept/Ficha de Personagem_ Aventureiro Místico.png
 */

export type Expression = 'neutral' | 'happy' | 'determined' | 'surprised' | 'tired';
export const EXPRESSIONS: Expression[] = ['neutral', 'happy', 'determined', 'surprised', 'tired'];

export interface FaceStyle {
  skin: string;
  skinShade: string;
  hair: string;
  beard: boolean;
  eye: string;
}

export const HERO_FACE: FaceStyle = {
  skin: '#8e5b3c',
  skinShade: '#74472d',
  hair: '#2e1d17',
  beard: true,
  eye: '#1a1210',
};

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rosto para uma SphereGeometry (mapeamento equiretangular). A frente da esfera (+Z) fica em
 * u = 0.25, ou seja x = W/4 no canvas; o equador fica em y = H/2. Perto do equador 1 px
 * tem o mesmo tamanho angular na horizontal e na vertical, então dá para desenhar "normal".
 */
export function createFaceTexture(expr: Expression, style: FaceStyle = HERO_FACE): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  // Graus -> pixels (W cobre 360°, H cobre 180°: ambos ~2.84 px por grau)
  const k = W / 360;
  const cx = W / 4; // frente do rosto
  const eq = H / 2; // equador
  const X = (deg: number) => cx + deg * k; // deg > 0 = lado esquerdo do personagem (direita de quem olha)
  const Y = (deg: number) => eq + deg * k; // deg > 0 = abaixo do equador

  ctx.fillStyle = style.skin;
  ctx.fillRect(0, 0, W, H);

  // Bochechas levemente rosadas
  ctx.fillStyle = 'rgba(200, 90, 70, 0.18)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(X(side * 30), Y(14), 13 * k, 7 * k, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Barba cheia e curta: costeletas, maxilar, bigode e queixo (bochechas livres)
  if (style.beard) {
    ctx.fillStyle = style.hair;
    ctx.beginPath();
    ctx.moveTo(X(-63), Y(-4)); // costeleta direita
    ctx.quadraticCurveTo(X(-62), Y(36), X(-34), Y(54));
    ctx.quadraticCurveTo(X(0), Y(68), X(34), Y(54));
    ctx.quadraticCurveTo(X(62), Y(36), X(63), Y(-4));
    ctx.lineTo(X(57), Y(-4));
    ctx.quadraticCurveTo(X(55), Y(22), X(36), Y(32)); // linha da bochecha (mais baixa)
    ctx.quadraticCurveTo(X(18), Y(30), X(0), Y(28.5)); // topo do bigode
    ctx.quadraticCurveTo(X(-18), Y(30), X(-36), Y(32));
    ctx.quadraticCurveTo(X(-55), Y(22), X(-57), Y(-4));
    ctx.closePath();
    ctx.fill();
    // Embaixo do queixo
    ctx.fillRect(0, Y(56), W, H - Y(56));
  }

  // Nariz: só uma sombra suave
  ctx.fillStyle = style.skinShade;
  ctx.beginPath();
  ctx.ellipse(X(0), Y(16), 5.5 * k, 3.6 * k, 0, 0, Math.PI * 2);
  ctx.fill();

  const eyeY = 5;
  const eyeX = 20;
  const browY = -11;

  const drawEye = (side: number, scale = 1, lid = 0) => {
    const ex = X(side * eyeX);
    const ey = Y(eyeY);
    const rx = 9 * k * scale;
    const ry = 11.5 * k * scale;
    ctx.fillStyle = style.eye;
    ctx.beginPath();
    ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    // Brilhos
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - rx * 0.32, ey - ry * 0.36, rx * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + rx * 0.3, ey + ry * 0.3, rx * 0.14, 0, Math.PI * 2);
    ctx.fill();
    // Pálpebra (olho cansado)
    if (lid > 0) {
      ctx.fillStyle = style.skin;
      ctx.fillRect(ex - rx - 2, ey - ry - 2, rx * 2 + 4, ry * 2 * lid + 2);
      ctx.strokeStyle = style.skinShade;
      ctx.lineWidth = 2.2 * k;
      ctx.beginPath();
      ctx.moveTo(ex - rx, ey - ry + ry * 2 * lid);
      ctx.lineTo(ex + rx, ey - ry + ry * 2 * lid);
      ctx.stroke();
    }
  };

  const drawClosedEye = (side: number) => {
    // Olho fechado sorrindo: arco "^"
    ctx.strokeStyle = style.eye;
    ctx.lineWidth = 3.2 * k;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(X(side * eyeX), Y(eyeY + 5), 8.5 * k, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  };

  const drawBrow = (side: number, lift: number, tilt: number) => {
    // tilt > 0 = ponta interna para baixo (bravo); tilt < 0 = ponta interna para cima (triste)
    ctx.strokeStyle = style.hair;
    ctx.lineWidth = 5.5 * k;
    ctx.lineCap = 'round';
    const inner = side * 10;
    const outer = side * 31;
    ctx.beginPath();
    ctx.moveTo(X(inner), Y(browY - lift + tilt));
    ctx.quadraticCurveTo(X(side * 21), Y(browY - lift - 3), X(outer), Y(browY - lift - tilt * 0.4 + 1.5));
    ctx.stroke();
  };

  const mouthY = 36;
  // Lábios (mais claros que a barba, para a boca aparecer)
  ctx.fillStyle = '#7a4430';
  ctx.beginPath();
  ctx.ellipse(X(0), Y(mouthY), 12 * k, 5.5 * k, 0, 0, Math.PI * 2);
  ctx.fill();
  switch (expr) {
    case 'neutral': {
      drawEye(-1);
      drawEye(1);
      drawBrow(-1, 0, 1);
      drawBrow(1, 0, 1);
      ctx.strokeStyle = '#2a120c';
      ctx.lineWidth = 2.4 * k;
      ctx.beginPath();
      ctx.moveTo(X(-5), Y(mouthY));
      ctx.quadraticCurveTo(X(0), Y(mouthY + 1.2), X(5), Y(mouthY));
      ctx.stroke();
      break;
    }
    case 'happy': {
      drawClosedEye(-1);
      drawClosedEye(1);
      drawBrow(-1, 3, -1);
      drawBrow(1, 3, -1);
      ctx.fillStyle = '#5a1f18';
      ctx.beginPath();
      ctx.moveTo(X(-11), Y(mouthY - 3));
      ctx.quadraticCurveTo(X(0), Y(mouthY - 1), X(11), Y(mouthY - 3));
      ctx.quadraticCurveTo(X(9), Y(mouthY + 11), X(0), Y(mouthY + 11));
      ctx.quadraticCurveTo(X(-9), Y(mouthY + 11), X(-11), Y(mouthY - 3));
      ctx.fill();
      ctx.fillStyle = '#e06a6a';
      ctx.beginPath();
      ctx.ellipse(X(0), Y(mouthY + 7), 6 * k, 3.2 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(X(-8), Y(mouthY - 2.5), 16 * k, 2.2 * k);
      break;
    }
    case 'determined': {
      drawEye(-1, 0.92);
      drawEye(1, 0.92);
      drawBrow(-1, -1, 4.5);
      drawBrow(1, -1, 4.5);
      ctx.strokeStyle = '#2a120c';
      ctx.lineWidth = 2.6 * k;
      ctx.beginPath();
      ctx.moveTo(X(-6), Y(mouthY + 1));
      ctx.quadraticCurveTo(X(0), Y(mouthY - 1.5), X(6), Y(mouthY + 1));
      ctx.stroke();
      break;
    }
    case 'surprised': {
      drawEye(-1, 1.15);
      drawEye(1, 1.15);
      drawBrow(-1, 6, -1.5);
      drawBrow(1, 6, -1.5);
      ctx.fillStyle = '#5a1f18';
      ctx.beginPath();
      ctx.ellipse(X(0), Y(mouthY + 3), 5 * k, 6.5 * k, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'tired': {
      drawEye(-1, 0.95, 0.5);
      drawEye(1, 0.95, 0.5);
      drawBrow(-1, 1, -3.5);
      drawBrow(1, 1, -3.5);
      ctx.strokeStyle = '#2a120c';
      ctx.lineWidth = 2.4 * k;
      ctx.beginPath();
      ctx.moveTo(X(-6), Y(mouthY + 1.5));
      ctx.quadraticCurveTo(X(0), Y(mouthY - 1), X(6), Y(mouthY + 1.5));
      ctx.stroke();
      break;
    }
  }

  return canvasTexture(canvas);
}

/**
 * Túnica azul com barra de quadradinhos roxos e acabamento lavanda.
 * Pensada para CylinderGeometry: u = 0 / 1 é a frente (+Z), v = 0 embaixo.
 */
export function createTunicTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#33409c';
  ctx.fillRect(0, 0, W, H);

  // Leve variação de tecido
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,40,0.05)';
    ctx.fillRect(0, (i * 37) % H, W, 3 + (i % 5));
  }

  // Barra xadrez (pixel) perto da barra de baixo
  const cell = 16;
  const bandTop = H - 88;
  for (let y = bandTop; y < H - 24; y += cell) {
    for (let x = 0; x < W; x += cell) {
      const r = ((x / cell) * 7 + (y / cell) * 13) % 5;
      ctx.fillStyle = r < 2 ? '#6c3fb4' : r < 3 ? '#4b3aa6' : r < 4 ? '#8452c8' : '#33409c';
      ctx.fillRect(x, y, cell, cell);
    }
  }
  // Acabamento lavanda na barra
  ctx.fillStyle = '#9a98b8';
  ctx.fillRect(0, H - 24, W, 24);
  ctx.fillStyle = '#7d7b9e';
  ctx.fillRect(0, H - 24, W, 4);

  // Abertura frontal (bordas u=0 e u=1)
  ctx.fillStyle = '#8f8cba';
  ctx.fillRect(0, 0, 6, H);
  ctx.fillRect(W - 6, 0, 6, H);

  const tex = canvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** Tecido azul simples com leve trama (peito e mangas). */
export function createClothTexture(base: string, stripe = 'rgba(255,255,255,0.04)'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = stripe;
  for (let y = 0; y < 128; y += 6) ctx.fillRect(0, y, 128, 2);
  const tex = canvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Espiral rúnica (símbolo do herói) clara sobre fundo teal. */
export function createSpiralTexture(base = '#178a8f', ink = '#4fd8cf', size = 512, spiralScale = 0.36): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  // Sombreado sutil de tecido
  const g = ctx.createLinearGradient(0, 0, size, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.12)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  g.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  drawSpiral(ctx, size / 2, size * 0.45, size * spiralScale, ink);
  return canvasTexture(canvas);
}

/** Espiral de Arquimedes grossa com ponta arredondada. */
export function drawSpiral(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = radius * 0.2;
  ctx.beginPath();
  const turns = 1.75;
  const steps = 120;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    const r = radius * (0.08 + 0.92 * t);
    const x = cx + Math.cos(a + Math.PI) * r;
    const y = cy + Math.sin(a + Math.PI) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

/** Disco do broche: espiral teal com fundo claro. */
export function createBroochTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2bbcb6';
  ctx.fillRect(0, 0, size, size);
  drawSpiral(ctx, size / 2, size / 2, size * 0.36, '#0f6f72');
  return canvasTexture(canvas);
}
