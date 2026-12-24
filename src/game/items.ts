/**
 * Itens do herói (dados). Só um fica equipado por vez, então cada um puxa para um jeito de jogar.
 * Para criar um item novo: uma entrada aqui e uma recompensa em algum segredo da fase.
 */
export type ItemId = 'espiral' | 'botas' | 'reliquia';

export interface ItemDef {
  id: ItemId;
  name: string;
  /** Uma linha, em linguagem de jogador. */
  description: string;
  /** Mostrado no menu enquanto o item não foi achado. */
  hint: string;
  color: string;
  icon: string;
  /** Mana a mais por acerto da espada. */
  manaOnHit?: number;
  /** Multiplica o tempo de recarga das magias. */
  cooldownScale?: number;
  /** Multiplica a velocidade de corrida. */
  speedScale?: number;
  /** Multiplica o vigor gasto na esquiva. */
  dodgeCostScale?: number;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  espiral: {
    id: 'espiral',
    name: 'Broche da Espiral',
    description: 'Cada acerto da espada devolve +4 de mana.',
    hint: '',
    color: '#5fe0d6',
    icon: '<circle cx="12" cy="12" r="9"/><path d="M12 12 c0-2 3-2 3 1 c0 3-6 3-6-1 c0-5 9-5 9 1"/>',
    manaOnHit: 4,
  },
  botas: {
    id: 'botas',
    name: 'Botas do Vento',
    description: 'Corre 10% mais rápido e a esquiva gasta 40% menos vigor.',
    hint: 'Alguém guardou um baú atrás das árvores, perto do começo.',
    color: '#9be38a',
    icon: '<path d="M8 3 V13 L5 16 V20 H19 V17 L14 14 V3 Z M8 7 H14 M2 9 H5 M1 12 H4"/>',
    speedScale: 1.1,
    dodgeCostScale: 0.6,
  },
  reliquia: {
    id: 'reliquia',
    name: 'Relíquia da Clareira',
    description: 'As magias recarregam 20% mais rápido.',
    hint: 'O Guardião do santuário, ao norte, protege algo.',
    color: '#ffe066',
    icon: '<path d="M4 8 L8 12 L12 5 L16 12 L20 8 L18 18 H6 Z M6 21 H18"/>',
    cooldownScale: 0.8,
  },
};
export const ITEM_ORDER: ItemId[] = ['espiral', 'botas', 'reliquia'];
