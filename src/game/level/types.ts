/**
 * Formato de arquivo de fase.
 *
 * A fase é desenhada em texto: cada caractere é uma célula de CELL_SIZE x CELL_SIZE metros.
 * A primeira linha é o norte (longe da câmera); a última, o sul (perto da câmera).
 *
 * Caracteres genéricos (peças do kit, veja TILE_LEGEND):
 *   ' ' vazio (penhasco com água lá embaixo)   '.' grama        ',' grama florida
 *   '=' piso de lajotas                         ':' trilha       '#' muro de ruína
 *   'H' platô alto (terra com grama)            'I' pilar        'n' arco (passagem)
 *   'T' árvore   'b' arbusto   'o' pedra   'u' barril   'v' vaso
 *   'F' tocha    'B' estandarte   'A' altar (checkpoint)   'R' porta rúnica
 *   'P' início do jogador   'E' golem de cristal   'M' golem com armadura   'G' guardião (chefe)
 *
 * Dígitos '1'..'9' são marcadores: cada um é descrito em `markers` (baús, inscrições...),
 * assim a fase guarda o conteúdo (recompensa, texto) junto do desenho, sem coordenada solta.
 */

import type { SpellId } from '../spellbook';

export const CELL_SIZE = 2;

export type ChestReward =
  /** Evolui o Dardo de Cristal para Dardo Triplo e aumenta a mana. */
  | 'dardoTriplo'
  /** Relíquia do santuário: recompensa do chefe secreto. */
  | 'reliquia'
  /** Ensina o Escudo de Cristal. */
  | 'escudo'
  /** Item: Botas do Vento. */
  | 'botas';

export type MarkerDef =
  | { type: 'chest'; reward: ChestReward; label: string; message: string; golden?: boolean }
  | { type: 'lore'; label: string; title: string; pages: string[]; style?: 'pedra' | 'mural'; /** Magia aprendida ao terminar de ler. */ teaches?: { spell: SpellId; message: string } }
  | { type: 'secretExit'; targetNode: string; secretKey: string; label: string; title: string; message: string };

export interface LevelData {
  id: string;
  name: string;
  /** Subtítulo mostrado ao entrar na fase. */
  subtitle: string;
  map: string[];
  markers: Record<string, MarkerDef>;
  /** Mensagem quando uma porta rúnica se abre. */
  runeDoorMessage: string;
  /** Dica mostrada perto de uma porta rúnica fechada. */
  runeDoorHint: string;
}
