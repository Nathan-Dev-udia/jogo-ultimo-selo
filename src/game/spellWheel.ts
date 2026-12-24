import { FOCUS, SLOT_KEYS, SPELLS, SPELL_ORDER, type SpellId } from './spellbook';
import { svg } from './spellBarHud';

/** O que a roda lê do herói. */
export interface WheelSource {
  readonly mana: number;
  readonly loadout: ReadonlyArray<SpellId | null>;
  knows(id: SpellId): boolean;
  cooldownRatio(id: SpellId): number;
}

export interface WheelCallbacks {
  /** Magia que não precisa de mira (Escudo): lança na hora. */
  onCastSelf(id: SpellId): void;
  /** Pôs a magia numa tecla sem abrir o menu. */
  onAssign(slot: number, id: SpellId): void;
  /** Magia sem mana ou recarregando. */
  onDenied(reason: string): void;
  onToggle(open: boolean): void;
}

/**
 * Roda de magias: segurando Shift (ou o botão do meio) o mundo quase para e todas as magias
 * conhecidas aparecem em volta do herói.
 *
 * Clicar numa magia a deixa pronta para mirar; o próximo clique no chão lança. Com o mouse em
 * cima de uma magia, Q, R, F ou o botão direito troca o que está naquela tecla.
 * O tempo parado gasta uma barra própria, que volta sozinha e, mais depressa, com a espada.
 */
export class SpellWheel {
  public isOpen = false;
  /** Magia escolhida, esperando o clique de mira. */
  public armed: SpellId | null = null;
  /** Segundos de tempo parado disponíveis. */
  public meter = FOCUS.max;
  private pointed: SpellId | null = null;
  private readonly el = document.createElement('div');
  private readonly tip = document.createElement('div');
  private readonly bar = document.createElement('div');
  private readonly fill: HTMLElement;
  private readonly cards = new Map<SpellId, { el: HTMLButtonElement; cd: HTMLElement; tag: HTMLElement }>();

  constructor(
    stage: HTMLElement,
    hudRoot: HTMLElement,
    private readonly source: WheelSource,
    private readonly cb: WheelCallbacks,
  ) {
    this.el.className = 'spell-wheel hidden';
    this.tip.className = 'sw-tip';
    this.el.appendChild(this.tip);
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    stage.appendChild(this.el);
    this.bar.className = 'time-bar';
    this.bar.innerHTML = '<span>Tempo [Shift]</span><div class="time-frame"><div class="time-fill"></div></div>';
    this.fill = this.bar.querySelector<HTMLElement>('.time-fill')!;
    hudRoot.appendChild(this.bar);
  }

  public open(): void {
    if (this.isOpen) return;
    if (this.meter < FOCUS.minToOpen) {
      this.cb.onDenied('A barra de tempo está vazia. Acerte a espada para encher mais rápido.');
      return;
    }
    this.isOpen = true;
    this.armed = null;
    this.pointed = null;
    this.build();
    this.el.classList.remove('hidden', 'aiming');
    this.showTip();
    this.cb.onToggle(true);
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.armed = null;
    this.pointed = null;
    this.el.classList.add('hidden');
    this.cb.onToggle(false);
  }

  /** Volta da mira para a roda. */
  public disarm(): void {
    this.armed = null;
    this.el.classList.remove('aiming');
    this.showTip();
  }

  /** Tecla de um espaço da barra. Retorna true se trocou a magia (o mouse estava em cima de uma). */
  public assignPointed(slot: number): boolean {
    if (!this.isOpen || this.armed || !this.pointed) return false;
    this.cb.onAssign(slot, this.pointed);
    return true;
  }

  /** Acerto de espada devolve tempo. */
  public gain(seconds: number): void {
    this.meter = Math.min(FOCUS.max, this.meter + seconds);
  }

  /** rawDt é o tempo real; x/y é onde o herói está na tela. */
  public update(rawDt: number, x: number, y: number, width: number, height: number): void {
    if (this.isOpen) {
      this.meter = Math.max(0, this.meter - rawDt);
      if (this.meter <= 0) this.close();
    } else {
      this.gain(FOCUS.regen * rawDt);
    }
    this.fill.style.width = `${(this.meter / FOCUS.max) * 100}%`;
    this.bar.classList.toggle('low', this.meter < FOCUS.minToOpen);
    if (!this.isOpen) return;

    // Roda em volta do herói, sem sair da tela
    const n = this.cards.size;
    const r = Math.max(112, (n * 88) / (Math.PI * 2));
    const pad = r + 46;
    const cx = Math.min(Math.max(x, pad), Math.max(pad, width - pad));
    const cy = Math.min(Math.max(y, pad), Math.max(pad, height - pad));
    this.el.style.setProperty('--cx', `${cx}px`);
    this.el.style.setProperty('--cy', `${cy}px`);
    let i = 0;
    for (const [id, c] of this.cards) {
      const a = (i++ / n) * Math.PI * 2 - Math.PI / 2;
      c.el.style.left = `${cx + Math.cos(a) * r}px`;
      c.el.style.top = `${cy + Math.sin(a) * r}px`;
      const slot = this.source.loadout.indexOf(id);
      c.tag.textContent = slot >= 0 ? SLOT_KEYS[slot].replace('Botão ', '') : '';
      c.cd.style.height = `${this.source.cooldownRatio(id) * 100}%`;
      c.el.classList.toggle('denied', this.blocker(id) !== null);
    }
  }

  private blocker(id: SpellId): string | null {
    if (this.source.cooldownRatio(id) > 0) return `${SPELLS[id].name} ainda está recarregando.`;
    if (this.source.mana < SPELLS[id].mana) return `Falta mana para ${SPELLS[id].name}.`;
    return null;
  }

  private pick(id: SpellId): void {
    const reason = this.blocker(id);
    if (reason) {
      this.cb.onDenied(reason);
      return;
    }
    if (SPELLS[id].aim === 'proprio') {
      this.cb.onCastSelf(id);
      return;
    }
    this.armed = id;
    this.pointed = null;
    this.el.classList.add('aiming'); // esconde os cartões para não tampar os inimigos
    this.tip.innerHTML = `<strong>${SPELLS[id].name}</strong> clique para lançar • botão direito volta`;
  }

  private showTip(): void {
    const s = this.pointed ? SPELLS[this.pointed] : null;
    this.tip.innerHTML = s ? `<strong>${s.name}</strong> clique para usar • Q, R ou F põe na tecla` : 'Escolha uma magia';
  }

  /** Remonta os cartões a cada abertura (magias novas entram sozinhas). */
  private build(): void {
    for (const c of this.cards.values()) c.el.remove();
    this.cards.clear();
    for (const id of SPELL_ORDER) {
      if (!this.source.knows(id)) continue;
      const def = SPELLS[id];
      const el = document.createElement('button');
      el.className = 'sw-card';
      el.dataset.spell = id;
      el.tabIndex = -1;
      el.innerHTML = `<span class="sw-key"></span><span class="sb-cost">${def.mana}</span>${svg(def.icon, def.color)}<span>${def.name}</span><div class="sb-cd"></div>`;
      el.addEventListener('mouseenter', () => {
        this.pointed = id;
        this.showTip();
      });
      el.addEventListener('mouseleave', () => {
        this.pointed = null;
        if (!this.armed) this.showTip();
      });
      el.addEventListener('mousedown', (e) => {
        e.preventDefault(); // não rouba o foco do jogo
        e.stopPropagation();
        if (e.button === 0) this.pick(id);
        else if (e.button === 2) this.cb.onAssign(0, id);
      });
      this.el.appendChild(el);
      this.cards.set(id, { el, cd: el.querySelector<HTMLElement>('.sb-cd')!, tag: el.querySelector<HTMLElement>('.sw-key')! });
    }
  }
}
