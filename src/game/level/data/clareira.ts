import type { LevelData } from '../types';

/**
 * Clareira das Ruínas: primeira região do jogo.
 *
 * Roteiro da fase (do sul para o norte):
 * - Início no pátio do altar (checkpoint) e trilha até o arco de entrada.
 * - Praça central com duas Sentinelas de Cristal, tochas e estandartes.
 * - Segredo 1 (leste): atrás da fileira de árvores há um arco discreto que leva ao
 *   recanto murado, com o baú que evolui o Dardo de Cristal.
 * - Segredo 2 (oeste): mirante florido com uma pedra de inscrição que conta a história do lugar.
 *   Ler até o fim ensina o Redemoinho.
 * - Segredo 4 (noroeste): espremido entre o muro do santuário e o mar há um corredor de grama;
 *   no fim dele, um baú ensina o Escudo de Cristal.
 * - Segredo 3 (norte): a porta rúnica roxa só quebra com o Selo Rúnico. Lá dentro dorme o
 *   Guardião (chefe opcional), que protege o mural e o baú dourado com a Relíquia.
 */
export const CLAREIRA: LevelData = {
  id: 'clareira',
  name: 'Clareira das Ruínas',
  subtitle: 'Onde o primeiro Selo foi guardado',
  map: [
    '                                      ',
    '    HHHHHHHHHHHHHHHHHHHHHHHHHHHHHH    ',
    '    HHHHHHHHHHHHHHHHHHHHHHHHHHHHHH    ',
    '       .,####################.        ',
    '       6.#====F===34===F====#.        ',
    '       ..#uI==============Iu#.,.      ',
    '       ..#==================#HHHHHHH  ',
    '     ....#========G=========#HHHHHHH  ',
    '      ...#==================#HHHHHHH  ',
    '     ..T.#=I==============I=#HHHHHHH  ',
    '    .....#==================#HHHHHHH  ',
    '     ....#########RR#########HHHHHHH  ',
    '    .T....o.......::.......o.HHHHHHH  ',
    '   H..............==..........b....   ',
    '    ...b.#.::============::.#######   ',
    '    .....#.uF============Fv.##==F=#   ',
    '    T.....B================B.#===v#   ',
    '    .....I.====E===========.I#=5==#   ',
    '   ........===========E====..#====#   ',
    '   ...T.,#.================..#=E==#   ',
    '   ......#.================.##u==v#   ',
    '   ......#.vF============Fu.##====#   ',
    '    ....b..::============::.##n####   ',
    '    .T............::,.........:.T..   ',
    '   ,,,o,,.T....b.:::.b..b....b:..,    ',
    '   ,,,,,....b.....::.....T.....:.b.   ',
    '   ,2,,,o...,T....::.......,..T....   ',
    '   ,,,,,.........:::...T...o...T,.T   ',
    '   o,,,,......b...::...............   ',
    '   ....T.........,::.,b.,........T.   ',
    '     .....b...uI##nn##Iv..b.......    ',
    '     .T..........,::...T.....T....    ',
    '    ..........T...::............o     ',
    '     ...T...o....:::............      ',
    '     ..........vF.::,Fu..T......      ',
    '      o....T....======.......T.7.     ',
    '       ......,..====A=..o.,T....      ',
    '      H.........==P===,.......H       ',
    '       .........======........H       ',
    '        ..........,...........        ',
    '         ....,........,....,..        ',
    '                                      ',
  ],
  markers: {
    '2': {
      type: 'lore',
      label: 'Ler a inscrição',
      title: 'Pedra do Mirante',
      style: 'pedra',
      pages: [
        'Daqui os antigos magos olhavam o mar e contavam as ilhas de Aurora, uma por uma.',
        'Cada ilha guardava um Selo. Cada Selo, uma canção que segurava o céu no lugar.',
        'Quando os Selos se calaram, os magos foram embora. Mas deixaram as portas trancadas para quem soubesse a magia certa.',
        'A espiral na pedra começa a girar sob os seus dedos. O vento do mar aprende o seu nome.',
      ],
      teaches: { spell: 'redemoinho', message: 'Nova magia: Redemoinho! Puxa os inimigos para o centro.' },
    },
    '3': {
      type: 'lore',
      label: 'Examinar o mural',
      title: 'Mural do Santuário',
      style: 'mural',
      pages: [
        'O mural mostra um mago com uma capa em espiral erguendo a mão para um círculo de luz.',
        'Embaixo, entalhado na pedra: "O Guardião não protege o Selo de você. Protege o Selo PARA você."',
        'Ao lado, um mapa riscado: quatro ilhas, e um caminho de pontos que termina numa torre roxa.',
      ],
    },
    '4': {
      type: 'chest',
      golden: true,
      reward: 'reliquia',
      label: 'Abrir o Baú Dourado',
      message: 'Relíquia da Clareira! +5 Essências. Um pedaço do primeiro Selo brilha na sua mão.',
    },
    '6': {
      type: 'chest',
      reward: 'escudo',
      label: 'Abrir o Baú Antigo',
      message: 'Nova magia: Escudo de Cristal! Três cristais bloqueiam os próximos golpes. +2 Essências',
    },
    '7': {
      type: 'chest',
      reward: 'botas',
      label: 'Abrir o Baú Antigo',
      message: 'Novo item: Botas do Vento! Corrida mais rápida e esquiva mais leve.',
    },
    '5': {
      type: 'chest',
      reward: 'dardoTriplo',
      label: 'Abrir o Baú Antigo',
      message: 'Baú Antigo: +40 Mana Máx, +3 Essências e o Dardo de Cristal virou Dardo Triplo!',
    },
  },
  runeDoorMessage: 'A porta rúnica se desfez! Algo enorme se mexe lá dentro...',
  runeDoorHint: 'Porta rúnica: só o Selo Rúnico quebra',
};
