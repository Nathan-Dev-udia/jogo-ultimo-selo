import * as THREE from 'three';
import { BLADE_LEVELS, SLOT_KEYS, SPELLS, SPELL_ORDER, type SpellId } from './spellbook';
import { ITEMS, ITEM_ORDER, type ItemId } from './items';
import { SWORD_ICON, svg } from './spellBarHud';
import { ToyHero } from './toy/hero';
import { applyBladeLook } from './toy/heroPlayer';

/** O que o menu lê e muda no herói. */
export interface MenuSource {
  readonly loadout: ReadonlyArray<SpellId | null>;
  readonly equippedItem: ItemId | null;
  readonly bladeLevel: number;
  readonly essences: number;
  knows(id: SpellId): boolean;
  hasItem(id: ItemId): boolean;
  assignSpell(slot: number, id: SpellId | null): void;
  equipItem(id: ItemId | null): void;
}

/** Tecla do jogo para o espaço da barra (o botão direito é tratado no clique). */
const SLOT_CODES: Record<string, number> = { KeyK: 0, Digit2: 0, KeyQ: 1, KeyR: 2, KeyF: 3 };

/**
 * Menu do herói: quatro espaços de magia, um de item e o herói girando ao lado.
 *
 * Três jeitos de equipar uma magia, todos dando no mesmo: clicar no espaço e depois na magia,
 * arrastar, ou parar o mouse na magia e apertar a própria tecla do jogo (Q, R, F ou botão direito).
 */
export class CharacterMenu {
  public isOpen = false;
  private readonly el = document.createElement('div');
  private readonly portrait: HeroPortrait;
  private readonly slotsEl: HTMLElement;
  private readonly spellsEl: HTMLElement;
  private readonly itemsEl: HTMLElement;
  private readonly infoEl: HTMLElement;
  private readonly heroInfoEl: HTMLElement;
  private activeSlot = 0;
  /** Magia sob o mouse ou com o foco do teclado. */
  private pointed: SpellId | null = null;
  /** O que o jogador já viu no menu (o resto ganha a marca "novo"). */
  private readonly seen = new Set<string>(['dardo', 'selo', 'espiral']);

  constructor(
    parent: HTMLElement,
    private readonly source: MenuSource,
    private readonly onChange: () => void,
  ) {
    this.el.className = 'char-menu hidden';
    this.el.innerHTML = `
      <div class="cm-panel" role="dialog" aria-label="Menu do herói">
        <div class="cm-hero">
          <canvas></canvas>
          <div class="cm-hero-info"></div>
        </div>
        <div class="cm-body">
          <button class="cm-close" aria-label="Fechar">✕</button>
          <h3>Barra de magias</h3>
          <div class="cm-slots"></div>
          <h3>Magias</h3>
          <div class="cm-spells"></div>
          <h3>Item equipado <small>um por vez</small></h3>
          <div class="cm-items"></div>
          <div class="cm-info"></div>
        </div>
      </div>`;
    const q = (s: string): HTMLElement => this.el.querySelector<HTMLElement>(s)!;
    this.slotsEl = q('.cm-slots');
    this.spellsEl = q('.cm-spells');
    this.itemsEl = q('.cm-items');
    this.infoEl = q('.cm-info');
    this.heroInfoEl = q('.cm-hero-info');
    this.portrait = new HeroPortrait(q('canvas') as HTMLCanvasElement);
    q('.cm-close').addEventListener('click', () => this.close());
    this.el.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (e.target === this.el) this.close(); // clique fora do painel
    });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('wheel', (e) => e.stopPropagation());
    parent.appendChild(this.el);
  }

  /** Há algo descoberto que o jogador ainda não viu aqui? */
  public get hasNews(): boolean {
    return SPELL_ORDER.some((id) => this.isNew(id)) || ITEM_ORDER.some((id) => this.isNew(id));
  }

  public open(): void {
    this.isOpen = true;
    this.pointed = null;
    // Começa no primeiro espaço vazio, que é onde a próxima magia costuma ir
    this.activeSlot = Math.max(0, this.source.loadout.indexOf(null));
    this.el.classList.remove('hidden');
    this.portrait.setBlade(this.source.bladeLevel);
    this.render();
    this.showHelp();
  }

  public close(): void {
    this.isOpen = false;
    this.el.classList.add('hidden');
    for (const id of [...SPELL_ORDER, ...ITEM_ORDER]) if (this.owned(id)) this.seen.add(id);
    if (document.activeElement instanceof HTMLElement && this.el.contains(document.activeElement)) document.activeElement.blur();
  }

  public onKey(code: string): void {
    if (['Escape', 'KeyI', 'Tab'].includes(code)) this.close();
    else if (code.startsWith('Arrow')) this.moveFocus(code);
    else if (code === 'Space' || code === 'KeyE') this.focused()?.click();
    else if (code in SLOT_CODES) {
      if (this.pointed) this.assign(SLOT_CODES[code], this.pointed);
      else this.selectSlot(SLOT_CODES[code]);
    }
  }

  /** Desenha o herói; chamar antes do desenho principal do quadro. */
  public renderPortrait(renderer: THREE.WebGLRenderer, dt: number): void {
    if (this.isOpen) this.portrait.render(renderer, dt);
  }

  private owned(id: SpellId | ItemId): boolean {
    return id in SPELLS ? this.source.knows(id as SpellId) : this.source.hasItem(id as ItemId);
  }

  private isNew(id: SpellId | ItemId): boolean {
    return this.owned(id) && !this.seen.has(id);
  }

  private selectSlot(i: number): void {
    this.activeSlot = i;
    this.render();
  }

  private assign(slot: number, id: SpellId): void {
    if (!this.source.knows(id)) return;
    // Clicar na magia que já está no espaço tira ela de lá
    const remove = this.source.loadout[slot] === id;
    this.source.assignSpell(slot, remove ? null : id);
    this.activeSlot = slot;
    if (!remove) this.portrait.react('guard');
    this.onChange();
    this.render();
    this.describeSpell(id);
  }

  private toggleItem(id: ItemId): void {
    if (!this.source.hasItem(id)) return;
    const remove = this.source.equippedItem === id;
    this.source.equipItem(remove ? null : id);
    if (!remove) this.portrait.react('guard');
    this.onChange();
    this.render();
    this.describeItem(id);
  }

  // ---------------------------------------------------------------------------
  // Textos do rodapé
  // ---------------------------------------------------------------------------
  private showHelp(): void {
    this.infoEl.innerHTML = '<p>Escolha um espaço e clique na magia, ou <strong>passe o mouse na magia e aperte a tecla</strong> em que quer usá-la.</p>';
  }

  private describeSpell(id: SpellId): void {
    const s = SPELLS[id];
    this.infoEl.innerHTML = this.source.knows(id)
      ? `<strong style="color:${s.color}">${s.name}</strong> <span>${s.mana} de mana • recarga ${s.cooldown.toLocaleString('pt-BR')} s</span><p>${s.description}</p>`
      : `<strong>Magia oculta</strong><p>${s.hint}</p>`;
  }

  private describeItem(id: ItemId): void {
    const it = ITEMS[id];
    this.infoEl.innerHTML = this.source.hasItem(id)
      ? `<strong style="color:${it.color}">${it.name}</strong><p>${it.description}</p>`
      : `<strong>Item oculto</strong><p>${it.hint}</p>`;
  }

  // ---------------------------------------------------------------------------
  // Montagem
  // ---------------------------------------------------------------------------
  private card(cls: string, html: string, key: string): HTMLButtonElement {
    const b = document.createElement('button');
    b.className = `cm-card ${cls}`;
    b.dataset.key = key;
    b.innerHTML = html;
    return b;
  }

  /** Mouse em cima ou foco do teclado: os dois mostram a descrição. */
  private onPoint(b: HTMLElement, show: () => void, spell: SpellId | null): void {
    const on = (): void => {
      this.pointed = spell;
      const key = b.dataset.key as SpellId | ItemId;
      if (b.querySelector('.cm-new')) this.seen.add(key); // some no próximo desenho do menu
      show();
    };
    b.addEventListener('mouseenter', on);
    b.addEventListener('focus', on);
    b.addEventListener('mouseleave', () => (this.pointed = null));
  }

  private render(): void {
    const src = this.source;
    const focusKey = this.focused()?.dataset.key;

    this.slotsEl.replaceChildren(
      ...src.loadout.map((id, i) => {
        const def = id ? SPELLS[id] : null;
        const b = this.card(
          `cm-slot${i === this.activeSlot ? ' active' : ''}${def ? '' : ' empty'}`,
          `<span class="cm-key">${SLOT_KEYS[i]}</span>${def ? svg(def.icon, def.color) : '<span class="cm-plus">+</span>'}<span class="cm-name">${def?.name ?? 'Vazio'}</span>`,
          `slot${i}`,
        );
        b.addEventListener('click', () => this.selectSlot(i));
        this.onPoint(b, () => (id ? this.describeSpell(id) : this.showHelp()), id);
        b.addEventListener('dragover', (e) => e.preventDefault());
        b.addEventListener('drop', (e) => {
          e.preventDefault();
          const dropped = e.dataTransfer?.getData('text/plain') ?? '';
          if (dropped in SPELLS && src.loadout[i] !== dropped) this.assign(i, dropped as SpellId);
        });
        if (id) this.makeDraggable(b, id);
        return b;
      }),
    );

    this.spellsEl.replaceChildren(
      ...SPELL_ORDER.map((id) => {
        const def = SPELLS[id];
        const known = src.knows(id);
        const slot = src.loadout.indexOf(id);
        const b = this.card(
          `${known ? '' : 'locked'}${slot >= 0 ? ' equipped' : ''}`,
          known
            ? `${svg(def.icon, def.color)}<span class="cm-name">${def.name}</span>${slot >= 0 ? `<span class="cm-tag">${SLOT_KEYS[slot].replace('Botão ', '')}</span>` : ''}${this.isNew(id) ? '<span class="cm-new">novo</span>' : ''}`
            : '<span class="cm-plus">?</span><span class="cm-name">Oculta</span>',
          id,
        );
        this.onPoint(b, () => this.describeSpell(id), known ? id : null);
        if (known) {
          b.addEventListener('click', () => this.assign(this.activeSlot, id));
          b.addEventListener('contextmenu', () => this.assign(0, id)); // botão direito = espaço do botão direito
          this.makeDraggable(b, id);
        }
        return b;
      }),
    );

    this.itemsEl.replaceChildren(
      ...ITEM_ORDER.map((id) => {
        const def = ITEMS[id];
        const has = src.hasItem(id);
        const on = src.equippedItem === id;
        const b = this.card(
          `cm-item${has ? '' : ' locked'}${on ? ' equipped' : ''}`,
          has
            ? `${svg(def.icon, def.color)}<span class="cm-name">${def.name}</span>${on ? '<span class="cm-tag">✓</span>' : ''}${this.isNew(id) ? '<span class="cm-new">novo</span>' : ''}`
            : '<span class="cm-plus">?</span><span class="cm-name">Oculto</span>',
          id,
        );
        this.onPoint(b, () => this.describeItem(id), null);
        b.addEventListener('click', () => this.toggleItem(id));
        return b;
      }),
    );

    const blade = BLADE_LEVELS[src.bladeLevel];
    this.heroInfoEl.innerHTML = `
      <div class="cm-sword">${svg(SWORD_ICON, '#eaf6ff')}<div><strong>${blade.name}</strong><small>${src.bladeLevel + 1 < BLADE_LEVELS.length ? 'Evolui no Altar Rúnico' : 'Nível máximo'}</small></div></div>
      <div class="cm-ess">✦ ${src.essences} Essências</div>`;
    if (focusKey) this.el.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus();
  }

  private makeDraggable(b: HTMLElement, id: SpellId): void {
    b.draggable = true;
    b.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/plain', id));
  }

  // ---------------------------------------------------------------------------
  // Teclado: as setas vão para o cartão mais próximo naquela direção
  // ---------------------------------------------------------------------------
  private focused(): HTMLElement | null {
    const a = document.activeElement;
    return a instanceof HTMLElement && this.el.contains(a) && a.dataset.key ? a : null;
  }

  private moveFocus(code: string): void {
    const cards = [...this.el.querySelectorAll<HTMLElement>('.cm-card')];
    const from = this.focused();
    if (!from) {
      cards[this.activeSlot].focus();
      return;
    }
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[code] ?? [0, 0];
    const mid = (e: HTMLElement): [number, number] => {
      const r = e.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    };
    const [fx, fy] = mid(from);
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const c of cards) {
      const [x, y] = mid(c);
      const along = (x - fx) * dx + (y - fy) * dy;
      if (along < 8) continue;
      const score = along + Math.abs((x - fx) * dy) + Math.abs((y - fy) * dx) * 4;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
    best?.focus();
  }
}

/**
 * Retrato do herói: uma cena pequena desenhada com o mesmo renderizador do jogo e copiada para
 * o canvas do menu (assim não precisa de um segundo contexto WebGL).
 */
class HeroPortrait {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
  private readonly hero = new ToyHero();
  private readonly ctx: CanvasRenderingContext2D;
  private yaw = 0.25;
  private dragX: number | null = null;
  private happy = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.scene.background = new THREE.Color('#2b3170');
    this.scene.add(new THREE.HemisphereLight('#fff7ea', '#6f6aa8', 1.5), this.hero.root);
    const key = new THREE.DirectionalLight('#fff1dc', 2);
    key.position.set(2.5, 4, 5);
    const rim = new THREE.DirectionalLight('#7fe6ff', 1.6);
    rim.position.set(-3, 3, -4);
    this.scene.add(key, rim);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.5, 0.1, 32), new THREE.MeshStandardMaterial({ color: '#a79fc4', roughness: 0.8 }));
    base.position.y = -0.05;
    this.scene.add(base);
    this.hero.play('idle');
    canvas.addEventListener('pointerdown', (e) => {
      this.dragX = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.dragX === null) return;
      this.yaw += (e.clientX - this.dragX) * 0.012;
      this.dragX = e.clientX;
    });
    for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => (this.dragX = null));
  }

  public setBlade(level: number): void {
    applyBladeLook(this.hero, level);
  }

  public react(anim: 'guard'): void {
    this.hero.play(anim, true);
    this.hero.setExpression('happy');
    this.happy = 1.4;
  }

  public render(renderer: THREE.WebGLRenderer, dt: number): void {
    const size = renderer.getSize(new THREE.Vector2());
    const w = Math.min(this.canvas.clientWidth, size.x);
    const h = Math.min(this.canvas.clientHeight, size.y);
    if (w < 2 || h < 2) return;
    if (this.happy > 0) {
      this.happy -= dt;
      if (this.happy <= 0) this.hero.setExpression('neutral');
    }
    this.hero.root.rotation.y = this.yaw;
    this.hero.update(dt);
    // Enquadra o corpo inteiro em qualquer proporção
    this.camera.aspect = w / h;
    const dist = 4.6 * Math.max(1, 0.62 / this.camera.aspect);
    this.camera.position.set(0, 0.85, dist);
    this.camera.lookAt(0, 0.5, 0); // mira baixa: sobra espaço embaixo para o texto da espada
    this.camera.updateProjectionMatrix();

    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    renderer.setScissorTest(true);
    renderer.render(this.scene, this.camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);

    const pr = renderer.getPixelRatio();
    const pw = Math.floor(w * pr);
    const ph = Math.floor(h * pr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    // O WebGL conta de baixo para cima; o canvas 2D, de cima para baixo
    this.ctx.drawImage(renderer.domElement, 0, renderer.domElement.height - ph, pw, ph, 0, 0, pw, ph);
  }
}
