/**
 * Grimório: dados das magias e da evolução da espada (custos, recargas, textos, ícones).
 *
 * Regra do combate: a espada é o ataque padrão, corpo a corpo, e não gasta nada; cada acerto
 * devolve mana. As magias são o recurso especial e gastam essa mana. O vigor é só da esquiva.
 */
export type SpellId = 'dardo' | 'selo' | 'redemoinho' | 'escudo';

export interface SpellDef {
  id: SpellId;
  name: string;
  /** Uma linha, mostrada no menu do herói. */
  description: string;
  /** Pista mostrada enquanto a magia não foi achada. */
  hint: string;
  mana: number;
  cooldown: number;
  color: string;
  /** Conhecida desde o início? As outras vêm de segredos das fases. */
  starter: boolean;
  /** ponto = área no cursor; direcao = sai do herói para o cursor; proprio = no herói, sem mira. */
  aim: 'ponto' | 'direcao' | 'proprio';
  /** Raio mostrado na mira (magias de área). */
  radius?: number;
  /** Miolo de um SVG 24x24 (traço na cor da magia). */
  icon: string;
}

export const SPELLS: Record<SpellId, SpellDef> = {
  dardo: {
    id: 'dardo',
    name: 'Dardo',
    description: 'Cristal rápido que persegue o inimigo sob o cursor.',
    hint: '',
    mana: 14,
    cooldown: 0.42,
    color: '#7cc8ff',
    aim: 'direcao',
    starter: true,
    icon: '<path d="M4 20 L8 12 L19 4 L12 16 Z M8 12 L12 16"/>',
  },
  selo: {
    id: 'selo',
    name: 'Selo',
    description: 'Explosão no ponto do cursor. Também quebra portas rúnicas.',
    hint: '',
    mana: 34,
    cooldown: 2.6,
    color: '#c79bff',
    aim: 'ponto',
    radius: 4.7,
    starter: true,
    icon: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 3 V21 M3 12 H21"/>',
  },
  redemoinho: {
    id: 'redemoinho',
    name: 'Redemoinho',
    description: 'Puxa os inimigos para o centro e fere aos poucos.',
    hint: 'Uma pedra antiga olha o mar, a oeste.',
    mana: 28,
    cooldown: 7,
    color: '#5fe0d6',
    aim: 'ponto',
    radius: 4.2,
    starter: false,
    icon: '<path d="M12 12 c0-2 3-2 3 1 c0 4-7 4-7-1 c0-7 11-7 11 1 c0 9-15 9-15-1 c0-5 3-8 7-8"/>',
  },
  escudo: {
    id: 'escudo',
    name: 'Escudo',
    description: 'Três cristais giram em volta de você; cada um bloqueia um golpe.',
    hint: 'Há um corredor escondido atrás do santuário, a noroeste.',
    mana: 26,
    cooldown: 12,
    color: '#a9d4ff',
    aim: 'proprio',
    starter: false,
    icon: '<path d="M12 3 L20 7 V12 C20 17 16 20 12 22 C8 20 4 17 4 12 V7 Z M12 8 L15 12 L12 16 L9 12 Z"/>',
  },
};
/** Teclas dos quatro espaços da barra; o jogador escolhe no menu que magia vai em cada um. */
export const SLOT_KEYS = ['Botão Dir.', 'Q', 'R', 'F'] as const;
/** Ordem das magias no menu. */
export const SPELL_ORDER: SpellId[] = ['dardo', 'selo', 'redemoinho', 'escudo'];

/**
 * Tempo quase parado (roda de magias, Shift). Valores em segundos reais.
 * max é o que uma melhoria futura pode aumentar.
 */
export const FOCUS = { max: 10, worldSpeed: 0.05, regen: 0.6, perHit: 1.2, minToOpen: 1 };

export const VORTEX = { radius: 4.2, duration: 2.6, tick: 0.4, damage: 9, pull: 5.5, bossPull: 0.8 };
export const SHIELD = { charges: 3, duration: 9 };
export const BLADE_WAVE = { speed: 17, life: 0.65, halfWidth: 1.5, damage: 30 };

export interface BladeLevel {
  name: string;
  /** Multiplica o dano de todos os golpes do combo. */
  damage: number;
  /** Alcance extra em metros. */
  reach: number;
  /** Tamanho visual da lâmina. */
  scale: number;
  glow: string;
  /** Terceiro golpe solta uma onda à distância. */
  wave: boolean;
  /** Preço em Essências para chegar a este nível. */
  cost: number;
  needsRelic: boolean;
  description: string;
}

export const BLADE_LEVELS: BladeLevel[] = [
  { name: 'Lâmina de Cristal', damage: 1, reach: 0, scale: 1, glow: '#1f8cff', wave: false, cost: 0, needsRelic: false, description: '' },
  {
    name: 'Lâmina Lapidada',
    damage: 1.3,
    reach: 0.4,
    scale: 1.25,
    glow: '#18c9c0',
    wave: false,
    cost: 6,
    needsRelic: false,
    description: 'Mais dano e mais alcance em todos os golpes.',
  },
  {
    name: 'Lâmina do Selo',
    damage: 1.6,
    reach: 0.6,
    scale: 1.45,
    glow: '#9a4dff',
    wave: true,
    cost: 8,
    needsRelic: true,
    description: 'O terceiro golpe solta uma onda rúnica que atravessa os inimigos.',
  },
];
