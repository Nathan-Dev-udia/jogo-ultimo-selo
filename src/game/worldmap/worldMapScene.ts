import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ToyHero } from '../toy/hero';
import { createGrassTexture, createRuneCircleTexture, createStoneTexture, PALETTE } from '../textures';
import { WORLD_EDGES, WORLD_NODES, getNodeById, type WorldEdge, type WorldNode } from './worldMapData';

/** Gerador determinístico para posicionar árvores, pedras e nuvens sempre do mesmo jeito. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Textura procedural de água (256px) para o oceano e a cachoeira. */
function createWaterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2587c9';
  ctx.fillRect(0, 0, 256, 256);
  const r = seeded(42);
  for (let i = 0; i < 160; i++) {
    const x = r() * 256;
    const y = r() * 256;
    const w = 18 + r() * 34;
    const h = 4 + r() * 7;
    ctx.fillStyle = r() > 0.45 ? 'rgba(110, 214, 245, 0.22)' : 'rgba(22, 92, 160, 0.25)';
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

/** Textura vertical animável para a queda da cachoeira. */
function createWaterfallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, '#5fd9ff');
  grad.addColorStop(0.5, '#c4f7ff');
  grad.addColorStop(1, '#44b8ec');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  const r = seeded(9);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 0; i < 36; i++) {
    const x = r() * 58;
    const y = r() * 128;
    ctx.fillRect(x, y, 2 + r() * 4, 12 + r() * 22);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

interface NodeVisual {
  node: WorldNode;
  group: THREE.Group;
  ring: THREE.Mesh;
  core: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  landmark: THREE.Group;
  hitMesh: THREE.Mesh;
  pos: THREE.Vector3;
}

interface EdgeVisual {
  edge: WorldEdge;
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  dots: THREE.Mesh[];
}

export interface ScreenNodeLabel {
  node: WorldNode;
  x: number;
  y: number;
  visible: boolean;
  unlocked: boolean;
  selected: boolean;
  hovered: boolean;
}

export interface WorldMapCallbacks {
  onArrive(nodeId: string): void;
  onSelect(nodeId: string): void;
}

export class WorldMapScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly hero = new ToyHero();

  private readonly nodes = new Map<string, NodeVisual>();
  private readonly edges: EdgeVisual[] = [];
  private readonly clouds: Array<{ mesh: THREE.Group; baseX: number; baseZ: number; speed: number; phase: number }> = [];
  private readonly secretClouds = new THREE.Group();
  private readonly barrierGroup = new THREE.Group();
  private readonly fireflies: Array<{ mesh: THREE.Mesh; base: THREE.Vector3; phase: number }> = [];
  private readonly waterTex: THREE.CanvasTexture;
  private readonly waterfallTex: THREE.CanvasTexture;
  private readonly grassTex: THREE.CanvasTexture;
  private readonly stoneTex: THREE.CanvasTexture;
  private readonly runeTex: THREE.CanvasTexture;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  private unlocked = new Set<string>();
  private currentNodeId = 'clareira';
  private hoveredNodeId: string | null = null;
  private walkState: { curve: THREE.CatmullRomCurve3; t: number; speed: number; targetId: string } | null = null;
  private heroPos = new THREE.Vector3();
  private heroYaw = 0;

  private camTarget = new THREE.Vector3(0, 0.5, 0.5);
  private camZoom = 29;
  private camGoalZoom = 29;
  private readonly camDir = new THREE.Vector3(0, 0.88, 1.05).normalize();

  private elapsed = 0;
  private secretReveal = 0; // 0 = escondido pelas nuvens, 1 = revelado
  private secretStar: THREE.Mesh | null = null;
  private portalGlow: THREE.Mesh | null = null;

  constructor(
    aspect: number,
    initialNodeId: string,
    unlockedNodes: string[],
    private readonly cb: WorldMapCallbacks,
  ) {
    this.unlocked = new Set(unlockedNodes);
    this.currentNodeId = getNodeById(initialNodeId) ? initialNodeId : 'clareira';

    this.scene.background = new THREE.Color('#6fb8ee');
    this.scene.fog = new THREE.Fog('#7ec3f2', 48, 115);

    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.5, 180);

    // Iluminação leve: 1 Hemisphere + 1 Directional com sombra
    const hemi = new THREE.HemisphereLight('#dff1ff', '#538a55', 1.35);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff2d4', 2.25);
    sun.position.set(-22, 38, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -30;
    sc.right = 30;
    sc.top = 26;
    sc.bottom = -26;
    sc.near = 5;
    sc.far = 95;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun);

    this.waterTex = createWaterTexture();
    this.waterfallTex = createWaterfallTexture();
    this.grassTex = createGrassTexture(4, 4);
    this.stoneTex = createStoneTexture(2, 2);
    this.runeTex = createRuneCircleTexture('#d4a8ff', '#ffe066');

    this.buildOceanAndClouds();
    this.buildIslands();
    this.buildEdges();
    this.buildNodes();
    this.buildDecorations();

    // Herói em miniatura em cima do nó atual
    this.hero.root.scale.setScalar(0.95);
    this.hero.play('idle', true);
    const start = this.nodes.get(this.currentNodeId)!.pos;
    this.heroPos.copy(start).setY(start.y + 0.14);
    this.hero.root.position.copy(this.heroPos);
    this.scene.add(this.hero.root);

    this.secretReveal = this.unlocked.has('ilhota') ? 1 : 0;
    this.syncUnlockVisuals();
    this.snapCamera();
  }

  private buildOceanAndClouds(): void {
    const oceanGeo = new THREE.PlaneGeometry(240, 240);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.MeshStandardMaterial({
      map: this.waterTex,
      color: '#48b0e8',
      roughness: 0.35,
      metalness: 0.05,
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.position.y = -0.8;
    ocean.receiveShadow = true;
    this.scene.add(ocean);

    // Nuvens fofas flutuando nas bordas
    const r = seeded(77);
    const cloudSpots: Array<[number, number, number, number]> = [
      [-23, 2.2, -13, 1.3],
      [-21, 1.8, 12, 1.15],
      [25, 2.4, -12, 1.4],
      [-4, 1.6, 17, 1.25],
      [4, 2.2, -16, 1.35],
      [26, 2.0, 12, 1.1],
      [-26, 2.6, 1, 1.2],
    ];
    for (let i = 0; i < cloudSpots.length; i++) {
      const [x, y, z, s] = cloudSpots[i];
      const cloud = this.makeCloud(s);
      cloud.position.set(x, y, z);
      this.scene.add(cloud);
      this.clouds.push({ mesh: cloud, baseX: x, baseZ: z, speed: 0.35 + r() * 0.25, phase: r() * Math.PI * 2 });
    }
  }

  private makeCloud(scale = 1): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#f7fbff', roughness: 0.92, metalness: 0 });
    const puffs: Array<[number, number, number, number]> = [
      [0, 0, 0, 1.35],
      [-1.15, -0.15, 0.15, 0.95],
      [1.15, -0.18, -0.1, 1.0],
      [-0.45, 0.45, -0.15, 0.85],
      [0.5, 0.35, 0.2, 0.8],
    ];
    for (const [px, py, pz, pr] of puffs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(pr, 12, 9), mat);
      m.position.set(px, py, pz);
      m.scale.set(1.15, 0.68, 1.0);
      m.receiveShadow = true;
      g.add(m);
    }
    g.scale.setScalar(scale);
    return g;
  }

  /** Cria uma massa de ilha arredondada (base de rocha/terra + topo de grama). */
  private addIslandMound(
    x: number,
    z: number,
    rx: number,
    rz: number,
    topY: number,
    grassColor = '#66b84f',
    rockColor = '#8f6b56',
  ): void {
    const grassMat = new THREE.MeshStandardMaterial({ map: this.grassTex, color: grassColor, roughness: 0.9 });
    const rockMat = new THREE.MeshStandardMaterial({ color: rockColor, roughness: 0.95 });

    // Base rochosa saindo do mar
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.12, topY + 1.0, 20), rockMat);
    base.scale.set(rx, 1, rz);
    base.position.set(x, (topY - 1.0) / 2 - 0.12, z);
    base.castShadow = true;
    base.receiveShadow = true;
    this.scene.add(base);

    // Anel de grama arredondado por cima
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.01, 0.36, 20), grassMat);
    top.scale.set(rx * 1.01, 1, rz * 1.01);
    top.position.set(x, topY - 0.16, z);
    top.receiveShadow = true;
    top.castShadow = true;
    this.scene.add(top);
  }

  private buildIslands(): void {
    // Corpo principal da ilha de Aurora (vários platôs combinados)
    this.addIslandMound(0, 0.8, 15.2, 10.6, 0.42, '#6ec454', '#8b6854');
    // Noroeste — Clareira das Ruínas
    this.addIslandMound(-7.8, -5.6, 7.6, 6.2, 0.68, '#69c25b', '#8d6c58');
    // Sudoeste — Cavernas de Cristal
    this.addIslandMound(-10.4, 6.8, 6.2, 5.2, 0.58, '#5eb35e', '#7e6a73');
    // Sudeste — Pântano Esquecido
    this.addIslandMound(8.8, 7.0, 6.8, 5.4, 0.34, '#569c5b', '#6d5e50');
    // Nordeste — Torres Rúnicas (mais alto, pedra lavanda)
    this.addIslandMound(11.2, -5.0, 6.6, 5.8, 0.98, '#739f68', '#7d7298');
    // Ilhota do Eco (secreta, a leste)
    this.addIslandMound(20.5, 2.8, 3.8, 3.4, 0.54, '#7fd06b', '#a8895c');

    // Banco de nuvens sobre a Ilhota do Eco enquanto estiver escondida
    for (const [cx, cy, cz, cs] of [
      [20.2, 1.3, 2.6, 1.85],
      [18.1, 1.0, 4.0, 1.25],
      [22.4, 1.15, 1.8, 1.3],
      [19.5, 1.1, 0.8, 1.2],
    ] as const) {
      const c = this.makeCloud(cs);
      c.position.set(cx, cy, cz);
      this.secretClouds.add(c);
    }
    this.scene.add(this.secretClouds);

    // Lagoa central/sudeste no caminho para o Pântano Esquecido
    const pondMat = new THREE.MeshStandardMaterial({
      color: '#2fc8d6',
      emissive: '#107b92',
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.8, 0.08, 22), pondMat);
    pond.scale.set(1.45, 1, 0.95);
    pond.position.set(3.2, 0.39, 4.9);
    pond.receiveShadow = true;
    this.scene.add(pond);

    // Lagoa pequena do oeste que alimenta a cachoeira
    const upperPond = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.08, 18), pondMat);
    upperPond.position.set(-13.6, 0.68, -2.0);
    upperPond.scale.set(1.25, 1, 0.85);
    this.scene.add(upperPond);

    // Cachoeira caindo para o oceano a oeste
    const fallMat = new THREE.MeshBasicMaterial({ map: this.waterfallTex, transparent: true, opacity: 0.9 });
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 1.65), fallMat);
    fall.position.set(-15.5, -0.08, -1.7);
    fall.rotation.y = -Math.PI / 2 + 0.25;
    this.scene.add(fall);

    // Espuma na base da cachoeira
    const foamMat = new THREE.MeshStandardMaterial({ color: '#effcff', roughness: 0.8 });
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.4 + (i % 2) * 0.18, 10, 8), foamMat);
      f.position.set(-15.7 - (i % 2) * 0.25, -0.74, -2.2 + i * 0.35);
      f.scale.set(1.2, 0.45, 1.2);
      this.scene.add(f);
    }

    // Ponte de pedra lavanda no caminho entre Cavernas e Pântano
    const stoneMat = new THREE.MeshStandardMaterial({ map: this.stoneTex, color: '#bfb6d9', roughness: 0.82 });
    const bridge = new THREE.Group();
    bridge.position.set(1.2, 0.56, 4.9);
    bridge.rotation.y = 0.08;
    const deck = new THREE.Mesh(new RoundedBoxGeometry(3.8, 0.28, 1.65, 2, 0.08), stoneMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    bridge.add(deck);
    for (const side of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new RoundedBoxGeometry(3.6, 0.3, 0.2, 2, 0.06), stoneMat);
      rail.position.set(0, 0.24, side);
      rail.castShadow = true;
      bridge.add(rail);
    }
    this.scene.add(bridge);

    // Espuma suave ao redor da borda do mar nas ilhas principais
    const shorelineMat = new THREE.MeshBasicMaterial({ color: '#c8f2ff', transparent: true, opacity: 0.32 });
    for (const [x, z, rx, rz] of [
      [0, 0.8, 16.5, 11.7],
      [-7.8, -5.6, 8.6, 7.1],
      [-10.4, 6.8, 7.1, 6.1],
      [8.8, 7.0, 7.8, 6.4],
      [11.2, -5.0, 7.5, 6.7],
    ] as const) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.03, 36).rotateX(-Math.PI / 2), shorelineMat);
      ring.scale.set(rx, 1, rz);
      ring.position.set(x, -0.78, z);
      this.scene.add(ring);
    }
  }

  private buildEdges(): void {
    const dotGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.14, 10);
    const normalDotMat = new THREE.MeshStandardMaterial({ color: '#f3e5bf', roughness: 0.85 });
    const secretDotMat = new THREE.MeshStandardMaterial({
      color: '#ffe073',
      emissive: '#d69924',
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });

    for (const edge of WORLD_EDGES) {
      const from = getNodeById(edge.from)!;
      const to = getNodeById(edge.to)!;
      const pts = [
        new THREE.Vector3(from.x, from.y + 0.06, from.z),
        ...edge.waypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        new THREE.Vector3(to.x, to.y + 0.06, to.z),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const group = new THREE.Group();
      const count = edge.secret ? 7 : 10;
      const dots: THREE.Mesh[] = [];
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const p = curve.getPoint(t);
        const dot = new THREE.Mesh(dotGeo, edge.secret ? secretDotMat : normalDotMat);
        dot.position.copy(p);
        dot.receiveShadow = true;
        dot.castShadow = true;
        group.add(dot);
        dots.push(dot);
      }
      this.scene.add(group);
      this.edges.push({ edge, group, curve, dots });

      // Barreira rúnica roxa no caminho para as Torres Rúnicas
      if (edge.barrier) {
        const mid = curve.getPoint(0.56);
        const tangent = curve.getTangent(0.56);
        this.barrierGroup.position.copy(mid);
        this.barrierGroup.rotation.y = Math.atan2(tangent.x, tangent.z);

        const wallMat = new THREE.MeshBasicMaterial({
          color: '#a35bff',
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const wall = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.5), wallMat);
        wall.position.y = 1.2;
        this.barrierGroup.add(wall);

        const spiralMat = new THREE.MeshBasicMaterial({
          map: this.runeTex,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const spiral = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), spiralMat);
        spiral.position.set(0, 1.25, 0.03);
        this.barrierGroup.add(spiral);

        // Pilares de pedra segurando a barreira
        const pillarMat = new THREE.MeshStandardMaterial({ color: '#8f86b0', roughness: 0.78 });
        for (const sx of [-1.95, 1.95]) {
          const p = new THREE.Mesh(new RoundedBoxGeometry(0.45, 2.8, 0.45, 2, 0.08), pillarMat);
          p.position.set(sx, 1.35, 0);
          p.castShadow = true;
          this.barrierGroup.add(p);
          const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), new THREE.MeshStandardMaterial({ color: '#d4a8ff', emissive: '#8f3bff', emissiveIntensity: 0.85 }));
          cap.position.set(sx, 2.95, 0);
          this.barrierGroup.add(cap);
        }
        this.scene.add(this.barrierGroup);
      }
    }
  }

  private buildNodes(): void {
    const rimGeo = new THREE.CylinderGeometry(1.18, 1.28, 0.2, 24);
    const rimMat = new THREE.MeshStandardMaterial({ color: PALETTE.gold, roughness: 0.38, metalness: 0.25 });
    const coreGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.24, 24);
    const hitGeo = new THREE.CylinderGeometry(1.9, 1.9, 2.8, 12);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    for (const node of WORLD_NODES) {
      const group = new THREE.Group();
      const pos = new THREE.Vector3(node.x, node.y, node.z);
      group.position.copy(pos);

      const ring = new THREE.Mesh(rimGeo, rimMat);
      ring.position.y = 0.06;
      ring.castShadow = true;
      ring.receiveShadow = true;
      group.add(ring);

      const coreMat = new THREE.MeshStandardMaterial({
        color: node.color,
        emissive: node.color,
        emissiveIntensity: 0.25,
        roughness: 0.35,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 0.07;
      core.receiveShadow = true;
      group.add(core);

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.y = 1.0;
      hitMesh.userData.nodeId = node.id;
      group.add(hitMesh);

      const landmark = this.buildLandmark(node.id);
      group.add(landmark);

      this.scene.add(group);
      this.nodes.set(node.id, { node, group, ring, core, coreMat, landmark, hitMesh, pos });
    }
  }

  /** Miniatura 3D de cada região atrás/ao lado do seu medalhão. */
  private buildLandmark(id: string): THREE.Group {
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ map: this.stoneTex, color: '#bcb2d6', roughness: 0.85 });
    const stoneDark = new THREE.MeshStandardMaterial({ color: '#8e84b0', roughness: 0.9 });

    if (id === 'clareira') {
      // Arco de ruína com portal ciano brilhante (Ruínas Arcanas)
      const base = new THREE.Group();
      base.position.set(0.3, 0, -2.55);
      for (const sx of [-1.05, 1.05]) {
        const col = new THREE.Mesh(new RoundedBoxGeometry(0.6, 2.35, 0.6, 2, 0.08), stone);
        col.position.set(sx, 1.15, 0);
        col.castShadow = true;
        base.add(col);
      }
      const lintel = new THREE.Mesh(new RoundedBoxGeometry(3.0, 0.55, 0.72, 2, 0.1), stone);
      lintel.position.set(0, 2.48, 0);
      lintel.castShadow = true;
      base.add(lintel);
      const portalMat = new THREE.MeshBasicMaterial({
        color: '#5cf7ee',
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      this.portalGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.1), portalMat);
      this.portalGlow.position.set(0, 1.1, 0);
      base.add(this.portalGlow);
      // Muretinhas laterais
      for (const [mx, mz, mw] of [
        [-2.0, 0.4, 0.9],
        [2.0, 0.3, 1.0],
      ] as const) {
        const w = new THREE.Mesh(new RoundedBoxGeometry(mw, 1.05, 0.55, 2, 0.08), stoneDark);
        w.position.set(mx, 0.5, mz);
        w.castShadow = true;
        base.add(w);
      }
      g.add(base);
    } else if (id === 'cavernas') {
      // Montanha rochosa com grandes cristais azuis e boca de caverna
      const rockMat = new THREE.MeshStandardMaterial({ color: '#8f7e9c', roughness: 0.9, flatShading: true });
      const hill = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.3, 7), rockMat);
      hill.position.set(-1.35, 1.5, -1.65);
      hill.castShadow = true;
      g.add(hill);
      const cave = new THREE.Mesh(
        new THREE.CylinderGeometry(0.7, 0.85, 0.9, 10).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#131b38' }),
      );
      cave.position.set(-1.05, 0.65, -0.15);
      cave.rotation.y = 0.25;
      g.add(cave);
      const crystalMat = new THREE.MeshStandardMaterial({
        color: '#6ec4ff',
        emissive: '#227cff',
        emissiveIntensity: 0.55,
        roughness: 0.2,
        flatShading: true,
      });
      for (const [cx, cy, cz, h, rx, rz] of [
        [-2.2, 1.5, -0.5, 1.8, 0.15, 0.35],
        [-0.35, 1.15, -1.0, 1.35, 0.1, -0.3],
        [-1.35, 3.05, -1.7, 1.65, -0.1, 0.12],
        [-2.65, 0.95, 0.35, 1.2, 0.2, 0.4],
      ] as const) {
        const cry = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
        cry.scale.set(0.85, h, 0.85);
        cry.position.set(cx, cy, cz);
        cry.rotation.set(rx, 0, rz);
        cry.castShadow = true;
        g.add(cry);
      }
    } else if (id === 'pantano') {
      // Árvores musgosas + vaga-lumes dourados
      for (const [tx, tz, ts] of [
        [2.2, -1.2, 1.05],
        [-1.9, -1.6, 0.9],
        [2.8, 1.2, 0.85],
      ] as const) {
        const t = this.makeTree(ts, '#4c8e4d', '#6e4e34');
        t.position.set(tx, 0, tz);
        g.add(t);
      }
      const flyMat = new THREE.MeshBasicMaterial({ color: '#ffe57a' });
      for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), flyMat);
        const base = new THREE.Vector3(-1.8 + (i % 3) * 1.8, 0.75 + (i % 2) * 0.4, -1.0 + Math.floor(i / 3) * 1.6);
        m.position.copy(base);
        g.add(m);
        this.fireflies.push({ mesh: m, base, phase: i * 1.2 });
      }
    } else if (id === 'torres') {
      // Três torres de pedra lavanda com cristais roxos no topo
      const purple = new THREE.MeshStandardMaterial({
        color: '#c99bff',
        emissive: '#8f47ff',
        emissiveIntensity: 0.75,
        roughness: 0.2,
        flatShading: true,
      });
      for (const [tx, tz, h, r] of [
        [0.4, -2.5, 4.1, 0.78],
        [-1.75, -1.9, 2.8, 0.6],
        [2.2, -1.3, 2.4, 0.56],
      ] as const) {
        const tower = new THREE.Mesh(new RoundedBoxGeometry(r * 1.8, h, r * 1.8, 2, 0.1), stone);
        tower.position.set(tx, h / 2, tz);
        tower.castShadow = true;
        g.add(tower);
        const crown = new THREE.Mesh(new RoundedBoxGeometry(r * 2.1, 0.42, r * 2.1, 2, 0.08), stoneDark);
        crown.position.set(tx, h + 0.12, tz);
        g.add(crown);
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), purple);
        gem.scale.set(0.8, 1.5, 0.8);
        gem.position.set(tx, h + 0.95, tz);
        g.add(gem);
      }
    } else if (id === 'ilhota') {
      // Santuário dourado secreto com estrela girando
      const gold = new THREE.MeshStandardMaterial({
        color: '#ffe073',
        emissive: '#d69924',
        emissiveIntensity: 0.6,
        roughness: 0.25,
        metalness: 0.35,
      });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 2.0, 8), stone);
        p.position.set(Math.cos(a) * 1.75, 1.0, Math.sin(a) * 1.75);
        p.castShadow = true;
        g.add(p);
      }
      this.secretStar = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), gold);
      this.secretStar.position.set(0, 2.25, 0);
      this.secretStar.castShadow = true;
      g.add(this.secretStar);
    }
    return g;
  }

  private makeTree(scale = 1, leafColor = '#5ab84c', trunkColor = '#7e5232'): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.22, 0.95, 7),
      new THREE.MeshStandardMaterial({ color: trunkColor, roughness: 0.95 }),
    );
    trunk.position.y = 0.45;
    trunk.castShadow = true;
    g.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.88, flatShading: true });
    for (const [lx, ly, lz, lr] of [
      [0, 1.25, 0, 0.72],
      [-0.38, 1.05, 0.2, 0.5],
      [0.42, 1.08, -0.15, 0.52],
    ] as const) {
      const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(lr, 1), leafMat);
      puff.position.set(lx, ly, lz);
      puff.castShadow = true;
      g.add(puff);
    }
    g.scale.setScalar(scale);
    return g;
  }

  private buildDecorations(): void {
    const r = seeded(123);
    const treeSpots: Array<[number, number, number, number]> = [
      [-12.2, 0.68, -7.8, 1.1],
      [-13.0, 0.68, -4.6, 0.95],
      [-4.2, 0.68, -8.5, 1.0],
      [-2.0, 0.42, -5.2, 0.85],
      [-13.8, 0.58, 4.2, 0.92],
      [-14.2, 0.58, 8.6, 1.0],
      [-6.8, 0.42, 9.2, 0.95],
      [-1.8, 0.42, 8.8, 1.05],
      [5.5, 0.42, -7.2, 0.9],
      [8.2, 0.42, -1.6, 0.8],
      [15.4, 0.98, -6.2, 0.9],
      [12.5, 0.34, 9.4, 0.85],
      [4.5, 0.42, 0.6, 0.82],
      [0.6, 0.42, -6.4, 1.12],
      [-3.5, 0.42, 2.2, 0.78],
      [-9.5, 0.68, 0.2, 0.88],
      [21.6, 0.54, 4.8, 0.8],
      [19.2, 0.54, 1.1, 0.75],
    ];
    const leafColors = ['#54b049', '#67c456', '#3f9648', '#78cc58'];
    for (const [x, y, z, s] of treeSpots) {
      const t = this.makeTree(s, leafColors[Math.floor(r() * leafColors.length)]);
      t.position.set(x, y, z);
      t.rotation.y = r() * Math.PI * 2;
      this.scene.add(t);
    }

    // Pedras decorativas pequenas
    const rockMat = new THREE.MeshStandardMaterial({ color: '#aba2c7', roughness: 0.92, flatShading: true });
    for (const [x, y, z, s] of [
      [-5.2, 0.68, -2.5, 0.45],
      [-12.0, 0.68, -1.1, 0.5],
      [4.8, 0.42, 7.6, 0.55],
      [-3.6, 0.42, 7.8, 0.48],
      [7.4, 0.98, -7.2, 0.58],
    ] as const) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
      m.position.set(x, y + s * 0.25, z);
      m.scale.set(1.2, 0.75, 1.0);
      m.castShadow = true;
      this.scene.add(m);
    }
  }

  public syncUnlockVisuals(): void {
    const ilhotaOpen = this.unlocked.has('ilhota');
    const torresOpen = this.unlocked.has('torres');

    this.barrierGroup.visible = !torresOpen;

    for (const ev of this.edges) {
      const hidden = Boolean(ev.edge.secret && !ilhotaOpen);
      ev.group.visible = !hidden;
    }

    for (const nv of this.nodes.values()) {
      const open = this.unlocked.has(nv.node.id);
      if (nv.node.id === 'ilhota') nv.group.visible = open;
      nv.coreMat.color.set(open ? nv.node.color : '#68627d');
      nv.coreMat.emissive.set(open ? nv.node.color : '#2b243d');
      nv.coreMat.emissiveIntensity = open ? 0.35 : 0.08;
    }
  }

  public setUnlocked(ids: string[]): void {
    this.unlocked = new Set(ids);
    this.syncUnlockVisuals();
  }

  public getCurrentNodeId(): string {
    return this.currentNodeId;
  }

  public isWalking(): boolean {
    return this.walkState !== null;
  }

  public isUnlocked(nodeId: string): boolean {
    return this.unlocked.has(nodeId);
  }

  /** Retorna true se conseguiu iniciar viagem até o nó alvo. */
  public travelTo(targetId: string): boolean {
    if (targetId === this.currentNodeId || this.walkState) return false;
    const edgeVisual = this.edges.find(
      (ev) =>
        (ev.edge.from === this.currentNodeId && ev.edge.to === targetId) ||
        (ev.edge.to === this.currentNodeId && ev.edge.from === targetId),
    );
    if (!edgeVisual || !this.unlocked.has(targetId)) {
      // Se clicou num nó liberado que não é vizinho direto, move direto ao nó
      if (this.unlocked.has(targetId)) {
        const from = this.nodes.get(this.currentNodeId)!.pos;
        const to = this.nodes.get(targetId)!.pos;
        const mid = from.clone().lerp(to, 0.5);
        mid.y = Math.max(from.y, to.y) + 0.35;
        this.walkState = {
          curve: new THREE.CatmullRomCurve3([from.clone().setY(from.y + 0.14), mid, to.clone().setY(to.y + 0.14)]),
          t: 0,
          speed: 0.72,
          targetId,
        };
        this.hero.play('run', true);
        return true;
      }
      return false;
    }
    const forward = edgeVisual.edge.from === this.currentNodeId;
    const pts = edgeVisual.curve.points.map((p) => p.clone());
    if (!forward) pts.reverse();
    pts[0].y += 0.1;
    pts[pts.length - 1].y += 0.1;
    this.walkState = {
      curve: new THREE.CatmullRomCurve3(pts),
      t: 0,
      speed: 0.78,
      targetId,
    };
    this.hero.play('run', true);
    return true;
  }

  /** Encontra o vizinho liberado mais alinhado com uma direção (dx, dz) do teclado. */
  public findNeighbor(dx: number, dz: number): string | null {
    const cur = this.nodes.get(this.currentNodeId)?.pos;
    if (!cur) return null;
    const want = new THREE.Vector2(dx, dz).normalize();
    let bestId: string | null = null;
    let bestScore = -Infinity;

    for (const ev of this.edges) {
      let otherId: string | null = null;
      if (ev.edge.from === this.currentNodeId) otherId = ev.edge.to;
      else if (ev.edge.to === this.currentNodeId) otherId = ev.edge.from;
      if (!otherId || !this.unlocked.has(otherId)) continue;
      const other = this.nodes.get(otherId)!.pos;
      const dir = new THREE.Vector2(other.x - cur.x, other.z - cur.z).normalize();
      const dot = want.dot(dir);
      if (dot > 0.35 && dot > bestScore) {
        bestScore = dot;
        bestId = otherId;
      }
    }
    return bestId;
  }

  public pickNode(ndcX: number, ndcY: number): string | null {
    this.pointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = Array.from(this.nodes.values())
      .filter((nv) => nv.group.visible)
      .map((nv) => nv.hitMesh);
    const res = this.raycaster.intersectObjects(hits, false);
    if (res.length === 0) return null;
    return (res[0].object.userData.nodeId as string) ?? null;
  }

  public setHovered(nodeId: string | null): void {
    this.hoveredNodeId = nodeId;
  }

  public addZoom(deltaY: number): void {
    this.camGoalZoom = THREE.MathUtils.clamp(this.camGoalZoom + deltaY * 0.015, 20, 42);
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public snapCamera(): void {
    this.camTarget.set(this.heroPos.x * 0.45 + 1.5, 0.5, this.heroPos.z * 0.35 + 0.5);
    this.camera.position.copy(this.camTarget).addScaledVector(this.camDir, this.camZoom);
    this.camera.lookAt(this.camTarget);
  }

  public update(dt: number): void {
    this.elapsed += dt;

    // Água e cachoeira em movimento
    this.waterTex.offset.x = (this.elapsed * 0.012) % 1;
    this.waterTex.offset.y = (this.elapsed * 0.008) % 1;
    this.waterfallTex.offset.y = (this.elapsed * 0.75) % 1;

    // Nuvens flutuando
    for (const c of this.clouds) {
      c.mesh.position.x = c.baseX + Math.sin(this.elapsed * c.speed + c.phase) * 0.9;
      c.mesh.position.z = c.baseZ + Math.cos(this.elapsed * c.speed * 0.7 + c.phase) * 0.5;
    }

    // Nuvens sobre a Ilhota Secreta se abrem quando revelada
    const targetReveal = this.unlocked.has('ilhota') ? 1 : 0;
    this.secretReveal = THREE.MathUtils.lerp(this.secretReveal, targetReveal, Math.min(1, dt * 2.2));
    this.secretClouds.visible = this.secretReveal < 0.99;
    this.secretClouds.position.y = this.secretReveal * 4.2;
    this.secretClouds.scale.setScalar(1 + this.secretReveal * 0.85);

    // Brilhos das miniaturas
    if (this.portalGlow) (this.portalGlow.material as THREE.MeshBasicMaterial).opacity = 0.65 + Math.sin(this.elapsed * 2.8) * 0.18;
    if (this.secretStar) {
      this.secretStar.rotation.y = this.elapsed * 1.4;
      this.secretStar.position.y = 2.25 + Math.sin(this.elapsed * 2.5) * 0.14;
    }
    for (const f of this.fireflies) {
      f.mesh.position.set(
        f.base.x + Math.sin(this.elapsed * 1.4 + f.phase) * 0.35,
        f.base.y + Math.sin(this.elapsed * 2.3 + f.phase) * 0.22,
        f.base.z + Math.cos(this.elapsed * 1.2 + f.phase) * 0.35,
      );
    }

    // Destaque suave do medalhão selecionado ou sob o mouse
    for (const nv of this.nodes.values()) {
      const active = nv.node.id === this.currentNodeId || nv.node.id === this.hoveredNodeId;
      const targetScale = active ? 1.12 + Math.sin(this.elapsed * 4) * 0.03 : 1.0;
      nv.ring.scale.lerp(new THREE.Vector3(targetScale, 1, targetScale), Math.min(1, dt * 10));
      nv.core.scale.copy(nv.ring.scale);
    }

    // Caminhada do herói entre nós
    if (this.walkState) {
      this.walkState.t += dt * this.walkState.speed;
      const t = Math.min(1, this.walkState.t);
      const pos = this.walkState.curve.getPoint(t);
      const tan = this.walkState.curve.getTangent(t);
      this.heroPos.copy(pos);
      this.heroYaw = Math.atan2(tan.x, tan.z);
      if (t >= 1) {
        const arrived = this.walkState.targetId;
        this.currentNodeId = arrived;
        this.walkState = null;
        this.hero.play('idle');
        this.cb.onArrive(arrived);
        this.cb.onSelect(arrived);
      }
    }
    this.hero.root.position.copy(this.heroPos);
    this.hero.root.rotation.y = this.heroYaw;
    this.hero.update(dt);

    // Câmera seguindo suavemente o foco
    const goalX = this.unlocked.has('ilhota') ? this.heroPos.x * 0.45 + 3.2 : this.heroPos.x * 0.35 + 0.5;
    const goalZ = this.heroPos.z * 0.3 + 0.5;
    this.camTarget.x = THREE.MathUtils.lerp(this.camTarget.x, goalX, Math.min(1, dt * 4));
    this.camTarget.z = THREE.MathUtils.lerp(this.camTarget.z, goalZ, Math.min(1, dt * 4));
    this.camZoom = THREE.MathUtils.lerp(this.camZoom, this.camGoalZoom, Math.min(1, dt * 7));
    this.camera.position.copy(this.camTarget).addScaledVector(this.camDir, this.camZoom);
    this.camera.lookAt(this.camTarget);
  }

  public projectLabels(width: number, height: number): ScreenNodeLabel[] {
    const out: ScreenNodeLabel[] = [];
    const p = new THREE.Vector3();
    for (const nv of this.nodes.values()) {
      if (!nv.group.visible) continue;
      p.copy(nv.pos).add(new THREE.Vector3(0, 2.35, -0.35));
      p.project(this.camera);
      out.push({
        node: nv.node,
        x: (p.x * 0.5 + 0.5) * width,
        y: (-p.y * 0.5 + 0.5) * height,
        visible: p.z < 1,
        unlocked: this.unlocked.has(nv.node.id),
        selected: nv.node.id === this.currentNodeId,
        hovered: nv.node.id === this.hoveredNodeId,
      });
    }
    return out;
  }
}
