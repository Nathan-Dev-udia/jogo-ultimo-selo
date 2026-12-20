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
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lush sunlit mossy grass inspired by Ocarina of Time 3D (Kokiri Forest / Hyrule Field).
 * Vibrant emerald & warm olive brushstrokes with subtle golden sunlight speckles.
 */
export function createGrassTexture(repeatX = 16, repeatY = 16): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(101);

  // Bright base wash
  ctx.fillStyle = '#4e8f3a';
  ctx.fillRect(0, 0, size, size);

  // Broad painterly sunlit/shaded patches (wrapped seamlessly)
  const patchColors = ['#5fa640', '#3f7831', '#6cb346', '#4a8538', '#79bf4c'];
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 24 + rand() * 58;
    const ry = 18 + rand() * 44;
    const color = patchColors[Math.floor(rand() * patchColors.length)];
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.28 + rand() * 0.25;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + rx < 0 || x + ox - rx > size || y + oy + ry < 0 || y + oy - ry > size) continue;
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Stylized grass blade brushstrokes
  const bladeColors = ['#2f6124', '#3f7d2f', '#66b43e', '#84cc50', '#97d95c', '#509438'];
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const h = 8 + rand() * 18;
    const tilt = (rand() - 0.5) * 10;
    ctx.strokeStyle = bladeColors[Math.floor(rand() * bladeColors.length)];
    ctx.globalAlpha = 0.35 + rand() * 0.45;
    ctx.lineWidth = 1.6 + rand() * 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + tilt * 0.5, y - h * 0.5, x + tilt, y - h);
    ctx.stroke();
  }

  // Tiny wildflower / sunlit dew accents
  const petalColors = ['#fff5b8', '#ffffff', '#ffe066', '#9ce8ff'];
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = petalColors[Math.floor(rand() * petalColors.length)];
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.arc(x, y, 1.8 + rand() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Hand-painted warm sandstone/limestone ruin blocks with mossy seams.
 */
export function createStoneTexture(repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(202);

  // Dark mossy mortar base
  ctx.fillStyle = '#4f5a47';
  ctx.fillRect(0, 0, size, size);

  const rows = 4;
  const rowH = size / rows;
  const stonePalette = ['#c9bfa5', '#beb296', '#d4c9ad', '#b2a68b', '#cdc0a2'];

  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 3 : 2;
    const offset = r % 2 === 0 ? 0 : size / 4;
    const colW = size / cols;

    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset + 5;
      const by = r * rowH + 5;
      const bw = colW - 10;
      const bh = rowH - 10;

      const base = stonePalette[Math.floor(rand() * stonePalette.length)];
      const grad = ctx.createLinearGradient(bx, by, bx, by + bh);
      grad.addColorStop(0, '#ded4bc');
      grad.addColorStop(0.2, base);
      grad.addColorStop(0.85, base);
      grad.addColorStop(1, '#8c816a');

      ctx.fillStyle = grad;
      roundRect(ctx, bx, by, bw, bh, 12);
      ctx.fill();

      // Painted bevel highlight
      ctx.strokeStyle = 'rgba(255, 248, 224, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx + 10, by + bh - 12);
      ctx.lineTo(bx + 10, by + 10);
      ctx.lineTo(bx + bw - 12, by + 10);
      ctx.stroke();

      // Painterly surface blotches
      for (let s = 0; s < 14; s++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,248,220,0.14)' : 'rgba(90,82,66,0.16)';
        ctx.beginPath();
        ctx.ellipse(
          bx + 12 + rand() * (bw - 24),
          by + 12 + rand() * (bh - 24),
          10 + rand() * 24,
          6 + rand() * 14,
          rand() * Math.PI,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Moss creeping from bottom/corners
      if (rand() > 0.35) {
        ctx.fillStyle = 'rgba(78, 134, 52, 0.55)';
        for (let m = 0; m < 6; m++) {
          ctx.beginPath();
          ctx.ellipse(
            bx + rand() * bw,
            by + bh - 4 + rand() * 8,
            8 + rand() * 18,
            5 + rand() * 10,
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
    }
  }

  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Rich warm tree bark with vertical hand-painted brushstrokes.
 */
export function createBarkTexture(repeatX = 1, repeatY = 2): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(303);

  ctx.fillStyle = '#6c4930';
  ctx.fillRect(0, 0, size, size);

  const tones = ['#523522', '#7e5638', '#8d6241', '#5f3f29', '#4a2f1d'];
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 4 + rand() * 12;
    const h = 30 + rand() * 80;
    ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
    ctx.globalAlpha = 0.45 + rand() * 0.4;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.5, h * 0.5, (rand() - 0.5) * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm sunlit highlights on bark ridges
  ctx.fillStyle = '#a67a50';
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 55; i++) {
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 18 + rand() * 45);
  }

  // Occasional moss patches
  ctx.fillStyle = '#538a3b';
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 12 + rand() * 18, 8 + rand() * 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Bright sunlit stylized leaf canopy texture.
 */
export function createFoliageTexture(repeatX = 2, repeatY = 2): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(404);

  ctx.fillStyle = '#2d7a31';
  ctx.fillRect(0, 0, size, size);

  const leafColors = ['#205e24', '#318234', '#48a63c', '#6bc445', '#82d653', '#2a702d'];
  for (let i = 0; i < 520; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 8 + rand() * 14;
    const ry = 5 + rand() * 10;
    const angle = rand() * Math.PI;
    ctx.fillStyle = leafColors[Math.floor(rand() * leafColors.length)];
    ctx.globalAlpha = 0.72 + rand() * 0.25;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  return configureTexture(canvas, repeatX, repeatY);
}

/**
 * Warm sandy dirt & cobblestone path texture.
 */
export function createPathTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size);
  const rand = mulberry32(505);

  ctx.fillStyle = '#b99b6d';
  ctx.fillRect(0, 0, size, size);

  const tones = ['#c8ab7b', '#a88a5d', '#d4bb8e', '#9c7e54'];
  for (let i = 0; i < 120; i++) {
    ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, 12 + rand() * 28, 10 + rand() * 22, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Painted cobblestones
  for (let i = 0; i < 38; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 10 + rand() * 14;
    const ry = 7 + rand() * 11;
    ctx.fillStyle = rand() > 0.4 ? '#cfc1a3' : '#b7a98a';
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70, 58, 40, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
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

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
