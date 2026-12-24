import type { PlayerHudSnapshot } from './player';
import type { LockReticleScreenPos } from './camera';

export interface BossHudSnapshot {
  /** Quanto resta da armadura, de 0 a 1 (só nas regiões novas). */
  armor?: number;
  visible: boolean;
  name: string;
  hp: number;
  maxHp: number;
}

/** Textos opcionais para outras telas/fases reaproveitarem a mesma HUD. */
export interface HudCopy {
  startTitle?: string;
  startSubtitle?: string;
  controlsHtml?: string;
  defeatSubtitle?: string;
}

export class GameHUD {
  private readonly root: HTMLElement;
  private readonly container: HTMLDivElement;

  private readonly heartsRow: HTMLDivElement;
  private readonly heartEls: HTMLSpanElement[] = [];
  private readonly manaFill: HTMLDivElement;
  private readonly manaText: HTMLSpanElement;
  private readonly stamFill: HTMLDivElement;
  private readonly essenceBadge: HTMLSpanElement;
  private readonly upgradeBadge: HTMLSpanElement;
  private readonly relicBadge: HTMLSpanElement;

  private readonly bossHud: HTMLDivElement;
  private readonly bossName: HTMLDivElement;
  private readonly bossFill: HTMLDivElement;
  private readonly bossArmor: HTMLDivElement;

  private readonly lockReticle: HTMLDivElement;
  private readonly promptEl: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private readonly controlsPanel: HTMLDivElement;
  private readonly mutePill: HTMLSpanElement;
  private readonly retroPill: HTMLSpanElement;

  private readonly slashCd: HTMLDivElement;
  private readonly dartCd: HTMLDivElement;
  private readonly dartSlot: HTMLDivElement;
  private readonly runeCd: HTMLDivElement;
  private readonly runeSlot: HTMLDivElement;

  private readonly startOverlay: HTMLDivElement;
  private readonly defeatOverlay: HTMLDivElement;
  private readonly victoryOverlay: HTMLDivElement;

  private toastTimer = 0;

  constructor(
    root: HTMLElement,
    callbacks: {
      onPlay: () => void;
      onRespawn: () => void;
      onContinueExplore: () => void;
      onRestartAll: () => void;
    },
    copy: HudCopy = {},
  ) {
    this.root = root;
    this.container = document.createElement('div');
    this.container.innerHTML = `
      <div class="letterbox-bar top"></div>
      <div class="letterbox-bar bottom"></div>

      <div class="lock-reticle"><div class="lock-diamond"></div></div>

      <div class="player-status">
        <div class="hearts-row" aria-label="Vida">
          <span class="heart full">❤</span>
          <span class="heart full">❤</span>
          <span class="heart full">❤</span>
          <span class="heart full">❤</span>
          <span class="heart full">❤</span>
        </div>
        <div class="bar-frame small">
          <div class="bar-fill mana"></div>
          <div class="bar-text"><span>MANA</span><span class="mana-val">100/100</span></div>
        </div>
        <div class="bar-frame tiny">
          <div class="bar-fill stamina"></div>
        </div>
        <div class="meta-badges">
          <span class="badge essence-badge">✦ 0 Essências</span>
          <span class="badge upgrade" style="display:none">◆ Dardo Triplo</span>
          <span class="badge relic" style="display:none">♛ Relíquia</span>
        </div>
      </div>

      <div class="boss-hud">
        <div class="boss-name">Guardião da Clareira Antiga</div>
        <div class="boss-armor" style="display:none"><div></div></div>
        <div class="boss-bar-frame"><div class="boss-bar-fill"></div></div>
      </div>

      <div class="top-right-info">
        <span class="mini-pill retro-pill">Retrô [P]</span>
        <span class="mini-pill mute-pill">🔊 Som [M]</span>
        <span class="mini-pill">Controles [H]</span>
      </div>

      <div class="controls-panel">
        <div><strong>WASD</strong> Mover &nbsp;•&nbsp; <strong>Arrastar Dir. / Setas</strong> Câmera</div>
        <div><strong>Espaço</strong> Pular &nbsp;•&nbsp; <strong>Shift</strong> Esquiva (i-frames)</div>
        <div><strong>Tab / Clique Meio</strong> Lock-On (Z-Target)</div>
        <div><strong>E</strong> Interagir &nbsp;•&nbsp; <strong>R</strong> Renascer no Altar</div>
      </div>

      <div class="spell-bar">
        <div class="spell-slot slash-slot">
          <div class="spell-cooldown"></div>
          <div class="spell-icon">⚔</div>
          <div class="spell-label">Lâmina</div>
          <div class="spell-key">LMB / J / 1</div>
        </div>
        <div class="spell-slot dart-slot">
          <span class="spell-cost">14</span>
          <div class="spell-cooldown"></div>
          <div class="spell-icon">✦</div>
          <div class="spell-label">Dardo</div>
          <div class="spell-key">RMB / K / 2</div>
        </div>
        <div class="spell-slot rune-slot">
          <span class="spell-cost">34</span>
          <div class="spell-cooldown"></div>
          <div class="spell-icon">◎</div>
          <div class="spell-label">Selo</div>
          <div class="spell-key">Q / L / 3</div>
        </div>
      </div>

      <div class="interact-prompt"></div>
      <div class="toast-banner"></div>

      <div class="overlay-screen start-overlay">
        <div class="overlay-title">Projeto Mago</div>
        <div class="overlay-subtitle">
          Explore a <strong>Clareira das Ruínas Antigas</strong>, descubra o baú escondido a leste para evoluir suas magias e derrote o <strong>Guardião</strong> sob o arco de pedra.
        </div>
        <div class="overlay-actions">
          <button class="fantasy-btn btn-play">Jogar Agora</button>
        </div>
      </div>

      <div class="overlay-screen defeat-overlay hidden">
        <div class="overlay-title">Você Caiu</div>
        <div class="overlay-subtitle">Sua energia arcana retorna ao Altar Rúnico. Tente novamente e observe os ataques telegrafados do Guardião.</div>
        <div class="overlay-actions">
          <button class="fantasy-btn btn-respawn">Voltar ao Altar</button>
        </div>
      </div>

      <div class="overlay-screen victory-overlay hidden">
        <div class="overlay-title">Guardião Derrotado!</div>
        <div class="overlay-subtitle">Você conquistou a <strong>Relíquia da Clareira</strong> e +5 Essências Arcanas. Continue explorando as ruínas ou enfrente o Guardião novamente.</div>
        <div class="overlay-actions">
          <button class="fantasy-btn btn-continue">Continuar Explorando</button>
          <button class="fantasy-btn secondary btn-restart">Reiniciar Desafio</button>
        </div>
      </div>
    `;
    this.root.appendChild(this.container);
    const setHtml = (sel: string, html: string | undefined): void => {
      if (html !== undefined) this.container.querySelector(sel)!.innerHTML = html;
    };
    setHtml('.start-overlay .overlay-title', copy.startTitle);
    setHtml('.start-overlay .overlay-subtitle', copy.startSubtitle);
    setHtml('.controls-panel', copy.controlsHtml);
    setHtml('.defeat-overlay .overlay-subtitle', copy.defeatSubtitle);

    this.heartsRow = this.container.querySelector('.hearts-row')!;
    this.heartsRow.querySelectorAll<HTMLSpanElement>('.heart').forEach((el) => this.heartEls.push(el));
    this.manaFill = this.container.querySelector('.bar-fill.mana')!;
    this.manaText = this.container.querySelector('.mana-val')!;
    this.stamFill = this.container.querySelector('.bar-fill.stamina')!;
    this.essenceBadge = this.container.querySelector('.essence-badge')!;
    this.upgradeBadge = this.container.querySelector('.badge.upgrade')!;
    this.relicBadge = this.container.querySelector('.badge.relic')!;

    this.bossHud = this.container.querySelector('.boss-hud')!;
    this.bossName = this.container.querySelector('.boss-name')!;
    this.bossFill = this.container.querySelector('.boss-bar-fill')!;
    this.bossArmor = this.container.querySelector('.boss-armor')!;

    this.lockReticle = this.container.querySelector('.lock-reticle')!;
    this.promptEl = this.container.querySelector('.interact-prompt')!;
    this.toastEl = this.container.querySelector('.toast-banner')!;
    this.controlsPanel = this.container.querySelector('.controls-panel')!;
    this.mutePill = this.container.querySelector('.mute-pill')!;
    this.retroPill = this.container.querySelector('.retro-pill')!;

    this.slashCd = this.container.querySelector('.slash-slot .spell-cooldown')!;
    this.dartSlot = this.container.querySelector('.dart-slot')!;
    this.dartCd = this.container.querySelector('.dart-slot .spell-cooldown')!;
    this.runeSlot = this.container.querySelector('.rune-slot')!;
    this.runeCd = this.container.querySelector('.rune-slot .spell-cooldown')!;

    this.startOverlay = this.container.querySelector('.start-overlay')!;
    this.defeatOverlay = this.container.querySelector('.defeat-overlay')!;
    this.victoryOverlay = this.container.querySelector('.victory-overlay')!;

    this.container.querySelector('.btn-play')!.addEventListener('click', callbacks.onPlay);
    this.container.querySelector('.btn-respawn')!.addEventListener('click', callbacks.onRespawn);
    this.container.querySelector('.btn-continue')!.addEventListener('click', callbacks.onContinueExplore);
    this.container.querySelector('.btn-restart')!.addEventListener('click', callbacks.onRestartAll);
  }

  public hideStart(): void {
    this.startOverlay.classList.add('hidden');
  }

  public showDefeat(show: boolean): void {
    this.defeatOverlay.classList.toggle('hidden', !show);
  }

  public showVictory(show: boolean): void {
    this.victoryOverlay.classList.toggle('hidden', !show);
  }

  public toggleControlsHelp(): void {
    this.controlsPanel.classList.toggle('hidden');
  }

  public setRetro(on: boolean): void {
    this.retroPill.textContent = on ? '👾 Retrô: ligado [P]' : 'Retrô [P]';
  }

  public setMuted(muted: boolean): void {
    this.mutePill.textContent = muted ? '🔇 Mudo [M]' : '🔊 Som [M]';
  }

  public showToast(message: string, duration = 3.2): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('visible');
    this.toastTimer = duration;
  }

  public setPrompt(label: string | null, key = 'E'): void {
    if (!label) {
      this.promptEl.classList.remove('visible');
      return;
    }
    this.promptEl.innerHTML = `<span class="key">${key}</span>${label}`;
    this.promptEl.classList.add('visible');
  }

  public update(
    dt: number,
    player: PlayerHudSnapshot,
    boss: BossHudSnapshot,
    reticle: LockReticleScreenPos,
    isLocked: boolean,
  ): void {
    // Letterbox state
    this.container.classList.toggle('hud-locked', isLocked);

    // Zelda-style hearts (5 hearts = 100 HP, supporting full/half/empty states)
    const hpRatio = Math.max(0, Math.min(1, player.hp / Math.max(1, player.maxHp)));
    const halfHearts = Math.ceil(hpRatio * 10);
    for (let i = 0; i < this.heartEls.length; i++) {
      const rem = halfHearts - i * 2;
      const el = this.heartEls[i];
      el.classList.remove('full', 'half', 'empty');
      if (rem >= 2) el.classList.add('full');
      else if (rem === 1) el.classList.add('half');
      else el.classList.add('empty');
    }

    this.manaFill.style.width = `${(player.mana / Math.max(1, player.maxMana)) * 100}%`;
    this.manaText.textContent = `${player.mana}/${player.maxMana}`;
    this.stamFill.style.width = `${(player.stamina / Math.max(1, player.maxStamina)) * 100}%`;

    this.essenceBadge.textContent = `✦ ${player.essences} Essências`;
    this.upgradeBadge.style.display = player.crystalUpgraded ? 'inline-flex' : 'none';
    this.relicBadge.style.display = player.hasRelic ? 'inline-flex' : 'none';

    // Spells
    this.slashCd.style.height = `${player.slashCooldownRatio * 100}%`;
    this.dartCd.style.height = `${player.dartCooldownRatio * 100}%`;
    this.runeCd.style.height = `${player.runeCooldownRatio * 100}%`;
    this.dartSlot.classList.toggle('no-mana', player.mana < player.dartManaCost);
    this.runeSlot.classList.toggle('no-mana', player.mana < player.runeManaCost);

    // Boss bar
    this.bossHud.classList.toggle('visible', boss.visible);
    if (boss.visible) {
      this.bossName.textContent = boss.name;
      this.bossArmor.style.display = boss.armor ? '' : 'none';
      (this.bossArmor.firstElementChild as HTMLElement).style.width = `${(boss.armor ?? 0) * 100}%`;
      this.bossFill.style.width = `${(boss.hp / Math.max(1, boss.maxHp)) * 100}%`;
    }

    // Z-Targeting reticle
    if (reticle.visible) {
      this.lockReticle.classList.add('visible');
      this.lockReticle.style.left = `${reticle.x}px`;
      this.lockReticle.style.top = `${reticle.y}px`;
    } else {
      this.lockReticle.classList.remove('visible');
    }

    // Toast fade out
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.classList.remove('visible');
      }
    }
  }
}
