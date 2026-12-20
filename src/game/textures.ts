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

function configureTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  // Crisp PS1/PS2/3DS pixel-art filtering matching ref/Designer (1).png
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lush sunlit mossy grass inspired by Ocarina of Time 3D (Kokiri Forest / Hyrule Field).
 * Vibrant emerald & warm olive brushstrokes in crisp pixel-art resolution.
 */
export function createGrassTexture(repeatX = 16, repeatY = 16): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(101);

  ctx.fillStyle = '#4e8f3a';
  ctx.fillRect(0, 0, size, size);

  const patchColors = ['#5fa640', '#3f7831', '#6cb346', '#4a8538', '#79bf4c'];
  for (let i = 0; i < 65; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const rx = 6 + Math.floor(rand() * 14);
    const ry = 5 + Math.floor(rand() * 11);
    const color = patchColors[Math.floor(rand() * patchColors.length)];
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.55;
    ctx.fillRect(x, y, rx, ry);
  }

  const bladeColors = ['#2f6124', '#3f7d2f', '#66b43e', '#84cc50', '#97d95c', '#509438'];
  for (let i = 0; i < 420; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const h = 3 + Math.floor(rand() * 5);
    ctx.fillStyle = bladeColors[Math.floor(rand() * bladeColors.length)];
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x, y, 2, h);
  }

  const petalColors = ['#fff5b8', '#ffe066', '#9ce8ff'];
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = petalColors[Math.floor(rand() * petalColors.length)];
    ctx.globalAlpha = 0.9;
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 2, 2);
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Hand-painted pixel-art sandstone/limestone ruin blocks with mossy seams.
 */
export function createStoneTexture(repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(202);

  ctx.fillStyle = '#475441';
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const rowH = size / rows;
  const stonePalette = ['#c9bfa5', '#beb296', '#d4c9ad', '#b2a68b', '#cdc0a2'];

  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 3 : 2;
    const offset = r % 2 === 0 ? 0 : size / 4;
    const colW = size / cols;

    for (let c = -1; c <= cols; c++) {
      const bx = Math.floor(c * colW + offset + 2);
      const by = Math.floor(r * rowH + 2);
      const bw = Math.floor(colW - 4);
      const bh = Math.floor(rowH - 4);

      ctx.fillStyle = stonePalette[Math.floor(rand() * stonePalette.length)];
      ctx.fillRect(bx, by, bw, bh);

      // Top/left crisp bevel highlight
      ctx.fillStyle = '#e5dcc5';
      ctx.fillRect(bx, by, bw, 3);
      ctx.fillRect(bx, by, 3, bh);
      // Bottom/right shade
      ctx.fillStyle = '#877c66';
      ctx.fillRect(bx, by + bh - 3, bw, 3);
      ctx.fillRect(bx + bw - 3, by, 3, bh);

      // Subtle pixel speckles
      for (let s = 0; s < 10; s++) {
        ctx.fillStyle = rand() > 0.5 ? '#dad0b6' : '#968b72';
        ctx.fillRect(bx + 4 + Math.floor(rand() * (bw - 8)), by + 4 + Math.floor(rand() * (bh - 8)), 3, 3);
      }

      // Moss pixels along bottom
      if (rand() > 0.35) {
        ctx.fillStyle = '#4e8a35';
        for (let m = 0; m < 5; m++) {
          ctx.fillRect(bx + Math.floor(rand() * (bw - 6)), by + bh - 4, 5, 4);
        }
      }
    }
  }

  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Pixel-art warm tree bark with vertical grain.
 */
export function createBarkTexture(repeatX = 1, repeatY = 2): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(303);

  ctx.fillStyle = '#6c4930';
  ctx.fillRect(0, 0, size, size);

  const tones = ['#523522', '#7e5638', '#8d6241', '#5f3f29', '#4a2f1d'];
  for (let i = 0; i < 110; i++) {
    ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 4 + Math.floor(rand() * 4), 14 + Math.floor(rand() * 24));
  }

  ctx.fillStyle = '#538a3b';
  for (let i = 0; i < 10; i++) {
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 8, 6);
  }

  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Crisp pixel-art sunlit leaf canopy texture.
 */
export function createFoliageTexture(repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(404);

  ctx.fillStyle = '#2d7a31';
  ctx.fillRect(0, 0, size, size);

  const leafColors = ['#205e24', '#318234', '#48a63c', '#6bc445', '#82d653', '#2a702d'];
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = leafColors[Math.floor(rand() * leafColors.length)];
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 6 + Math.floor(rand() * 6), 5 + Math.floor(rand() * 5));
  }

  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Pixel-art warm sandy dirt & cobblestone path texture.
 */
export function createPathTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(505);

  ctx.fillStyle = '#b99b6d';
  ctx.fillRect(0, 0, size, size);

  const tones = ['#c8ab7b', '#a88a5d', '#d4bb8e', '#9c7e54'];
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 8 + Math.floor(rand() * 10), 6 + Math.floor(rand() * 8));
  }

  for (let i = 0; i < 24; i++) {
    const x = Math.floor(rand() * (size - 16));
    const y = Math.floor(rand() * (size - 12));
    const w = 10 + Math.floor(rand() * 8);
    const h = 7 + Math.floor(rand() * 6);
    ctx.fillStyle = '#8b7958';
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = rand() > 0.4 ? '#cfc1a3' : '#b7a98a';
    ctx.fillRect(x, y, w, h);
  }

  return configureTexture(canvas, repeatX, repeatY);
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


