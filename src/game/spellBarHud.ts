import { BLADE_LEVELS, SLOT_KEYS, SPELLS, type SpellId } from './spellbook';

/** O que a barra e o painel do Altar precisam saber do herói. */
export interface SpellBarSource {
  mana: number;
  essences: number;
  hasRelic: boolean;
  bladeLevel: number;
  shieldCharges: number;
  readonly loadout: ReadonlyArray<SpellId | null>;
  cooldownRatio(id: SpellId): number;
  bladeBlocker(): string | null;
}

export const svg = (inner: string, color: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`;
export const SWORD_ICON = '<path d="M20 4 L10 14 M20 4 L18 10 L11 16 M20 4 L14 6 L8 13 M6 12 L12 18 M9 15 L4 20"/>';

/** Barra das regiões: a espada (padrão, sem custo) separada dos 4 espaços de magia. */
export class SpellBarHud {
  /** shown: magia desenhada no espaço (undefined = ainda não desenhou). */
  private readonly slots: Array<{ el: HTMLElement; cd: HTMLElement | null; shown: SpellId | null | undefined }> = [];
  private readonly swordLevel: HTMLElement;
  private readonly badge: HTMLElement;

  constructor(parent: HTMLElement) {
    const bar = document.createElement('div');
    bar.className = 'spellbar';
    bar.innerHTML = `
      <div class="sb-slot sb-sword">
        <div class="sb-icon">${svg(SWORD_ICON, '#eaf6ff')}</div>
        <div class="sb-name">Espada <span class="sb-level"></span></div>
        <div class="sb-key">Botão Esq.</div>
      </div>
      <div class="sb-divider"></div>`;
    for (let i = 0; i < SLOT_KEYS.length; i++) {
      const el = document.createElement('div');
      el.className = 'sb-slot';
      bar.appendChild(el);
      this.slots.push({ el, cd: null, shown: undefined });
    }
    parent.appendChild(bar);
    this.swordLevel = bar.querySelector('.sb-level')!;
    this.badge = document.createElement('span');
    this.badge.className = 'sb-charges';
  }

  public update(src: SpellBarSource): void {
    this.swordLevel.textContent = 'I'.repeat(src.bladeLevel + 1);
    this.slots.forEach((slot, i) => {
      const id = src.loadout[i];
      const def = id ? SPELLS[id] : null;
      if (id !== slot.shown) {
        // Pula quando um espaço vazio ganha magia durante o jogo
        const filled = slot.shown === null && def !== null;
        slot.shown = id;
        slot.el.className = `sb-slot${def ? '' : ' locked'}${filled ? ' discovered' : ''}`;
        slot.el.innerHTML = def
          ? `<span class="sb-cost">${def.mana}</span><div class="sb-icon">${svg(def.icon, def.color)}</div>
             <div class="sb-name">${def.name}</div><div class="sb-key">${SLOT_KEYS[i]}</div><div class="sb-cd"></div>`
          : `<div class="sb-icon sb-unknown">+</div><div class="sb-name">Vazio</div><div class="sb-key">${SLOT_KEYS[i]}</div>`;
        slot.cd = slot.el.querySelector('.sb-cd');
        if (id === 'escudo') slot.el.appendChild(this.badge);
      }
      if (!id || !def || !slot.cd) return;
      slot.cd.style.height = `${src.cooldownRatio(id) * 100}%`;
      slot.el.classList.toggle('no-mana', src.mana < def.mana);
    });
    this.badge.textContent = src.shieldCharges > 0 ? '◆'.repeat(src.shieldCharges) : '';
  }
}

/** Painel do Altar: mostra o próximo nível da espada e o preço em Essências. */
export class AltarPanel {
  public isOpen = false;
  private readonly el = document.createElement('div');

  constructor(
    parent: HTMLElement,
    private readonly source: SpellBarSource,
    private readonly onUpgrade: () => void,
  ) {
    this.el.className = 'altar-panel hidden';
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    parent.appendChild(this.el);
  }

  public open(): void {
    this.isOpen = true;
    this.el.classList.remove('hidden');
    this.render();
  }

  public close(): void {
    this.isOpen = false;
    this.el.classList.add('hidden');
  }

  public confirm(): void {
    if (this.source.bladeBlocker() !== null) return;
    this.onUpgrade();
    this.close();
  }

  private render(): void {
    const s = this.source;
    const now = BLADE_LEVELS[s.bladeLevel];
    const next = BLADE_LEVELS[s.bladeLevel + 1];
    const blocker = s.bladeBlocker();
    const relic = next?.needsRelic ? ` <span class="${s.hasRelic ? 'ok' : 'missing'}">♛ Relíquia</span>` : '';
    this.el.innerHTML = `
      <div class="dialog-title">Forjar a espada</div>
      <div class="ap-row"><strong>${now.name}</strong>${next ? ` <span>▸</span> <strong class="ap-next">${next.name}</strong>` : ''}</div>
      ${
        next
          ? `<p>${next.description}</p>
             <div class="ap-row"><span class="${s.essences >= next.cost ? 'ok' : 'missing'}">✦ ${s.essences} / ${next.cost} Essências</span>${relic}</div>`
          : '<p>Sua espada chegou ao nível máximo.</p>'
      }
      ${blocker && next ? `<p class="missing">${blocker}</p>` : ''}
      <div class="ap-actions">
        <button class="fantasy-btn ap-ok" ${blocker !== null ? 'disabled' : ''}>Evoluir [E]</button>
        <button class="fantasy-btn secondary ap-close">Sair [Esc]</button>
      </div>`;
    this.el.querySelector('.ap-ok')!.addEventListener('click', () => this.confirm());
    this.el.querySelector('.ap-close')!.addEventListener('click', () => this.close());
  }
}
