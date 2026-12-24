/**
 * Progresso compartilhado entre o Mapa-Mundo e as regiões (salvo no navegador).
 * Guarda em qual nó o jogador está, quais regiões estão liberadas, quais segredos
 * já foram descobertos e quais nós acabaram de abrir para celebrar no Mapa-Mundo.
 */

const STORAGE_KEY = 'projeto-mago:progress';

export interface GameProgress {
  currentNode: string;
  unlockedNodes: string[];
  discoveredSecrets: string[];
  pendingReveal: string[];
}

const DEFAULT_PROGRESS: GameProgress = {
  currentNode: 'clareira',
  unlockedNodes: ['clareira', 'cavernas', 'pantano'],
  discoveredSecrets: [],
  pendingReveal: [],
};

function cloneDefault(): GameProgress {
  return {
    currentNode: DEFAULT_PROGRESS.currentNode,
    unlockedNodes: [...DEFAULT_PROGRESS.unlockedNodes],
    discoveredSecrets: [...DEFAULT_PROGRESS.discoveredSecrets],
    pendingReveal: [...DEFAULT_PROGRESS.pendingReveal],
  };
}

export function loadProgress(): GameProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneDefault();
    const parsed = JSON.parse(raw) as Partial<GameProgress>;
    const unlocked = Array.isArray(parsed.unlockedNodes) && parsed.unlockedNodes.length > 0
      ? Array.from(new Set([...DEFAULT_PROGRESS.unlockedNodes, ...parsed.unlockedNodes.filter((x): x is string => typeof x === 'string')]))
      : [...DEFAULT_PROGRESS.unlockedNodes];
    return {
      currentNode: typeof parsed.currentNode === 'string' ? parsed.currentNode : DEFAULT_PROGRESS.currentNode,
      unlockedNodes: unlocked,
      discoveredSecrets: Array.isArray(parsed.discoveredSecrets) ? parsed.discoveredSecrets.filter((x): x is string => typeof x === 'string') : [],
      pendingReveal: Array.isArray(parsed.pendingReveal) ? parsed.pendingReveal.filter((x): x is string => typeof x === 'string') : [],
    };
  } catch {
    return cloneDefault();
  }
}

export function saveProgress(progress: GameProgress): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* navegação privada: segue só em memória */
  }
}

/**
 * Libera uma região no Mapa-Mundo e registra um segredo opcional.
 * Retorna true se o nó acabou de ser desbloqueado agora.
 */
export function unlockRegion(nodeId: string, secretKey?: string): boolean {
  const progress = loadProgress();
  let newlyUnlocked = false;
  if (!progress.unlockedNodes.includes(nodeId)) {
    progress.unlockedNodes.push(nodeId);
    if (!progress.pendingReveal.includes(nodeId)) progress.pendingReveal.push(nodeId);
    newlyUnlocked = true;
  }
  if (secretKey && !progress.discoveredSecrets.includes(secretKey)) {
    progress.discoveredSecrets.push(secretKey);
  }
  saveProgress(progress);
  return newlyUnlocked;
}

/** Lê e limpa os nós recém-desbloqueados para mostrar a celebração no Mapa-Mundo. */
export function consumePendingReveals(): string[] {
  const progress = loadProgress();
  if (progress.pendingReveal.length === 0) return [];
  const revealed = [...progress.pendingReveal];
  progress.pendingReveal = [];
  saveProgress(progress);
  return revealed;
}

export function setCurrentNode(nodeId: string): void {
  const progress = loadProgress();
  progress.currentNode = nodeId;
  saveProgress(progress);
}

export function resetProgress(): void {
  saveProgress(cloneDefault());
}
