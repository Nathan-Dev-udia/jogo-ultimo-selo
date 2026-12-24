import { MAIN_REGION_COUNT, type WorldNode } from './worldMapData';
import type { ScreenNodeLabel } from './worldMapScene';

function iconSvg(path: string, stroke = '#fffdf7'): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

const LOCK_ICON = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>';
const SPIRAL_ICON = '<path d="M12 12c0-1.6 2.2-1.6 2.2.8 0 3.2-5.2 3.2-5.2-.8 0-5.2 8.2-5.2 8.2.8 0 6.8-11 6.8-11-.8 0-4 2.4-6.4 5.8-6.4"/>';

export interface WorldMapHudCallbacks {
  onClickLabel(nodeId: string): void;
  onEnter(node: WorldNode): void;
}

export class WorldMapHud {
  private readonly root = document.createElement('div');
  private readonly labelsLayer = document.createElement('div');
  private readonly labelEls = new Map<string, HTMLButtonElement>();
  private readonly counterValue: HTMLElement;
  private readonly secretBadge: HTMLElement;
  private readonly card: HTMLElement;
  private readonly toast: HTMLElement;
  private toastTimer = 0;

  constructor(container: HTMLElement, private readonly cb: WorldMapHudCallbacks) {
    this.root.className = 'wm-hud';

    // Placa de pergaminho (topo esquerdo)
    const banner = document.createElement('div');
    banner.className = 'wm-title-banner';
    banner.innerHTML = `
      <div class="wm-title-emblem">${iconSvg(SPIRAL_ICON)}</div>
      <div class="wm-title-text">
        <h2>Aurora</h2>
        <span>— Mapa-Mundo —</span>
      </div>`;
    this.root.appendChild(banner);

    // Bússola (topo direito)
    const compass = document.createElement('div');
    compass.className = 'wm-compass';
    compass.innerHTML = '<div class="wm-compass-arrow"></div><span>N</span>';
    this.root.appendChild(compass);

    // Contador de regiões descobertas (inferior esquerdo)
    const counter = document.createElement('div');
    counter.className = 'wm-counter';
    counter.innerHTML = `
      <div class="wm-counter-icon">${iconSvg(SPIRAL_ICON)}</div>
      <div>
        <div class="wm-counter-label">Regiões Descobertas</div>
        <div class="wm-counter-value">1 / ${MAIN_REGION_COUNT}</div>
      </div>
      <div class="wm-secret-badge" style="display:none">★ Segredo</div>`;
    this.counterValue = counter.querySelector('.wm-counter-value')!;
    this.secretBadge = counter.querySelector('.wm-secret-badge')!;
    this.root.appendChild(counter);

    // Camada de etiquetas flutuantes
    this.labelsLayer.className = 'wm-labels';
    this.root.appendChild(this.labelsLayer);

    // Cartão da região selecionada (inferior direito)
    this.card = document.createElement('div');
    this.card.className = 'wm-card';
    this.root.appendChild(this.card);

    // Toast de celebração
    this.toast = document.createElement('div');
    this.toast.className = 'wm-toast';
    this.root.appendChild(this.toast);

    container.appendChild(this.root);
  }

  public setCounts(discoveredMain: number, hasSecret: boolean): void {
    this.counterValue.textContent = `${discoveredMain} / ${MAIN_REGION_COUNT}`;
    this.secretBadge.style.display = hasSecret ? 'inline-block' : 'none';
  }

  public setSelected(node: WorldNode, unlocked: boolean): void {
    this.card.classList.toggle('secret', Boolean(node.secret));
    const badgeColor = unlocked ? node.color : '#68627d';
    const note = !unlocked
      ? node.unlockHint ?? 'Caminho trancado.'
      : node.playable
        ? 'Pronta para explorar! Use WASD ou clique nos nós para viajar.'
        : node.unlockHint ?? 'Em breve!';
    const btnLabel = !unlocked ? 'Trancada' : node.playable ? 'Entrar [Enter]' : 'Em breve';

    this.card.innerHTML = `
      <div class="wm-card-head">
        <div class="wm-card-icon" style="background:${badgeColor}">${iconSvg(unlocked ? node.icon : LOCK_ICON)}</div>
        <div>
          <h3>${node.name}</h3>
          <p class="wm-card-sub">${node.subtitle}</p>
        </div>
      </div>
      <p class="wm-card-note">${note}</p>
      <div class="wm-card-actions">
        <button class="wm-enter-btn" ${unlocked && node.playable ? '' : 'disabled'}>${btnLabel}</button>
      </div>`;

    const btn = this.card.querySelector<HTMLButtonElement>('.wm-enter-btn')!;
    btn.addEventListener('click', () => {
      if (unlocked && node.playable) this.cb.onEnter(node);
    });
  }

  public updateLabels(labels: ScreenNodeLabel[]): void {
    const alive = new Set<string>();
    for (const info of labels) {
      alive.add(info.node.id);
      let el = this.labelEls.get(info.node.id);
      if (!el) {
        el = document.createElement('button');
        el.className = 'wm-node-label';
        el.dataset.nodeId = info.node.id;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          this.cb.onClickLabel(info.node.id);
        });
        this.labelsLayer.appendChild(el);
        this.labelEls.set(info.node.id, el);
      }
      el.style.display = info.visible ? 'flex' : 'none';
      el.style.left = `${info.x}px`;
      el.style.top = `${info.y}px`;
      el.classList.toggle('locked', !info.unlocked);
      el.classList.toggle('secret', Boolean(info.node.secret));
      el.classList.toggle('selected', info.selected);
      el.classList.toggle('hovered', info.hovered);
      const key = info.unlocked ? 'open' : 'locked';
      if (el.dataset.state !== key) {
        el.dataset.state = key;
        const dotColor = info.unlocked ? info.node.color : '#68627d';
        el.innerHTML = `<span class="wm-node-dot" style="background:${dotColor}">${iconSvg(info.unlocked ? info.node.icon : LOCK_ICON)}</span><span>${info.node.name}</span>`;
      }
    }
    for (const [id, el] of this.labelEls) {
      if (!alive.has(id)) {
        el.remove();
        this.labelEls.delete(id);
      }
    }
  }

  public showToast(text: string, seconds = 3.8): void {
    this.toast.textContent = text;
    this.toast.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('show'), seconds * 1000);
  }
}
