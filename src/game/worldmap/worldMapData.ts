/**
 * Dados do Mapa-Mundo de Aurora (estilo Super Mario World / Sea of Stars).
 * Separado da engine: mudar posições, caminhos ou textos não mexe em worldMapScene.ts.
 */

export type WorldNodeState = 'open' | 'locked' | 'hidden';

export interface WorldNode {
  id: string;
  name: string;
  subtitle: string;
  /** Cor da escola de magia / medalhão no mapa. */
  color: string;
  /** Cor clara para brilho e borda da etiqueta. */
  accent: string;
  /** Posição no plano do mapa (X = oeste→leste, Z = norte→sul). */
  x: number;
  z: number;
  /** Altura do platô sob o medalhão. */
  y: number;
  /** Estado inicial antes de ler o progresso salvo. */
  initialState: WorldNodeState;
  /** É uma região secreta (aparece como extra, com estrela dourada)? */
  secret?: boolean;
  /** Já tem fase jogável? */
  playable: boolean;
  /** Endereço da fase (quando playable = true). */
  url?: string;
  /** Dica mostrada quando travada ou escondida. */
  unlockHint?: string;
  /** Miolo SVG (24x24) do emblema da região. */
  icon: string;
}

export interface WorldEdge {
  from: string;
  to: string;
  /** Pontos intermediários suaves (além de `from` e `to`). */
  waypoints: Array<[number, number, number]>;
  /** Caminho com barreira rúnica roxa enquanto `to` estiver travada. */
  barrier?: boolean;
  /** Caminho secreto (pedrinhas douradas; invisível enquanto o destino estiver escondido). */
  secret?: boolean;
}

export const WORLD_NODES: WorldNode[] = [
  {
    id: 'clareira',
    name: 'Clareira das Ruínas',
    subtitle: 'Onde o primeiro Selo foi guardado',
    color: '#22b8b8',
    accent: '#6ff2ec',
    x: -7.5,
    z: -5.5,
    y: 0.7,
    initialState: 'open',
    playable: true,
    url: './fase.html',
    icon: '<path d="M12 12c0-1.6 2.2-1.6 2.2.8 0 3.2-5.2 3.2-5.2-.8 0-5.2 8.2-5.2 8.2.8 0 6.8-11 6.8-11-.8 0-4 2.4-6.4 5.8-6.4"/>',
  },
  {
    id: 'cavernas',
    name: 'Cavernas de Cristal',
    subtitle: 'Galerias azuis que cantam com o vento',
    color: '#3c8dff',
    accent: '#87c4ff',
    x: -10.5,
    z: 6.8,
    y: 0.6,
    initialState: 'open',
    playable: false,
    unlockHint: 'Em breve! Esta região será a próxima a ganhar fase jogável.',
    icon: '<path d="M12 3L18 9L15 21H9L6 9Z M12 3V21 M6 9H18"/>',
  },
  {
    id: 'pantano',
    name: 'Pântano Esquecido',
    subtitle: 'Lagoas turvas, pontes velhas e vaga-lumes',
    color: '#36ba8a',
    accent: '#86f0c6',
    x: 8.8,
    z: 7.4,
    y: 0.35,
    initialState: 'open',
    playable: false,
    unlockHint: 'Em breve! Esta região será aberta numa próxima etapa.',
    icon: '<path d="M12 20V7 M12 13c-3 0-5-2-5-5 3 0 5 2 5 5z M12 11c3 0 5-2 5-5-3 0-5 2-5 5z M6 20h12"/>',
  },
  {
    id: 'torres',
    name: 'Torres Rúnicas',
    subtitle: 'Cidadela violeta atrás da barreira mágica',
    color: '#9b62f5',
    accent: '#d5b8ff',
    x: 11.2,
    z: -4.8,
    y: 1.0,
    initialState: 'locked',
    playable: false,
    unlockHint: 'Barreira rúnica fechada. Consiga a Relíquia do Guardião na Clareira das Ruínas.',
    icon: '<path d="M7 21V9l5-5 5 5v12 M10 21v-4a2 2 0 1 1 4 0v4 M5 9h14"/>',
  },
  {
    id: 'ilhota',
    name: 'Ilhota do Eco',
    subtitle: 'Santuário secreto revelado pelo Arco das Marés',
    color: '#e6b13c',
    accent: '#ffe58a',
    x: 20.5,
    z: 2.8,
    y: 0.55,
    initialState: 'hidden',
    secret: true,
    playable: false,
    unlockHint: 'Há uma passagem secreta escondida na Clareira das Ruínas.',
    icon: '<path d="M12 3l2.6 5.6 6.2.8-4.5 4.3 1.1 6.1L12 16.9 6.6 19.8l1.1-6.1-4.5-4.3 6.2-.8z"/>',
  },
];

export const WORLD_EDGES: WorldEdge[] = [
  {
    from: 'clareira',
    to: 'cavernas',
    waypoints: [
      [-6.8, 0.55, -2.2],
      [-5.2, 0.45, 0.9],
      [-6.6, 0.5, 4.2],
    ],
  },
  {
    from: 'clareira',
    to: 'pantano',
    waypoints: [
      [-3.5, 0.5, -2.4],
      [-1.0, 0.45, 0.8],
      [2.2, 0.55, 3.6],
      [5.5, 0.45, 5.8],
    ],
  },
  {
    from: 'cavernas',
    to: 'pantano',
    waypoints: [
      [-5.8, 0.45, 6.2],
      [-1.6, 0.55, 5.2],
      [1.2, 0.72, 4.9], // passa por cima da ponte de pedra
      [4.5, 0.45, 6.0],
    ],
  },
  {
    from: 'clareira',
    to: 'torres',
    barrier: true,
    waypoints: [
      [-3.6, 0.5, -3.2],
      [-0.4, 0.48, -0.6],
      [3.2, 0.6, -2.1],
      [7.1, 0.78, -3.7],
    ],
  },
  {
    from: 'pantano',
    to: 'ilhota',
    secret: true,
    waypoints: [
      [12.4, 0.3, 6.4],
      [15.2, 0.15, 5.1],
      [17.8, 0.25, 3.9],
    ],
  },
  {
    from: 'torres',
    to: 'ilhota',
    secret: true,
    waypoints: [
      [13.8, 0.75, -2.1],
      [16.4, 0.35, -0.2],
      [18.6, 0.3, 1.3],
    ],
  },
];

export const MAIN_REGION_COUNT = WORLD_NODES.filter((n) => !n.secret).length;

export function getNodeById(id: string): WorldNode | undefined {
  return WORLD_NODES.find((n) => n.id === id);
}
