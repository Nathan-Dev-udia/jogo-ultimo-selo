import type { LevelData } from '../types';

/**
 * Clareira das Ruínas: primeira região do jogo (expandida).
 *
 * Roteiro da fase (do sul para o norte, ~50x50 células = ~100x100 m):
 * - Pátio Sul: Altar Rúnico (checkpoint), ruínas de entrada, flores, barris e trilha.
 *   A sudeste, escondido entre as árvores, fica o baú das Botas do Vento (7).
 * - Bosque Oeste & Mirante: desvio arborizado guardado por um Golem de Cristal;
 *   no mirante florido, a pedra de inscrição (2) ensina o Redemoinho.
 * - Praça Central das Ruínas: grande pátio de lajotas com arcos, pilares, tochas,
 *   estandartes, objetos quebráveis e dois Golems de Cristal.
 * - Recanto Leste Ampliado: atrás da fileira de árvores, pátio murado com o
 *   Golem Couraçado e o baú (5) que evolui o Dardo de Cristal para Dardo Triplo.
 * - Passagem Secreta (Arco das Marés, 8): saindo do fundo do Recanto Leste por um
 *   arco discreto até um promontório sobre o mar. Ativar revela a Ilhota do Eco
 *   no Mapa-Mundo!
 * - Corredor Noroeste: atrás do muro do santuário, um baú (6) ensina o Escudo.
 * - Santuário Norte: atrás da porta rúnica roxa (RR), o Guardião (chefe opcional)
 *   protege o mural (3) e o baú dourado (4) com a Relíquia da Clareira, que também
 *   libera as Torres Rúnicas no Mapa-Mundo.
 */
export const CLAREIRA: LevelData = {
  id: 'clareira',
  name: 'Clareira das Ruínas',
  subtitle: 'Onde o primeiro Selo foi guardado',
  map: [
    '                                                  ',
    '        HHHHHHHHHHHHHHHHHHHHHHHHHHHHHH            ',
    '        HHHHHHHHHHHHHHHHHHHHHHHHHHHHHH            ',
    '           .,####################.                ',
    '           6.#====F===34===F====#.                ',
    '           ..#uI==============Iu#.,.              ',
    '           ..#==================#HHHHHHH          ',
    '         ....#========G=========#HHHHHHH          ',
    '          ...#==================#HHHHHHH          ',
    '         ..T.#=I==============I=#HHHHHHH          ',
    '        .....#==================#HHHHHHH          ',
    '         ....#########RR#########HHHHHHH          ',
    '        .T....o.......::.......o.HHHHHHH          ',
    '     H...............====..........b.....         ',
    '    ....b.T..##..::========::..#########.         ',
    '   ...T......#.u.F==========F..##==F===##..       ',
    '   ..b...o...#..B============B.##===v==##..T..    ',
    '   ...#.#....I..======E=======.I#==5===##.....    ',
    '   ..#..#..T...===============..#======##..b..    ',
    '   ....T.#.....===============..#==M===n::::,.    ',
    '   ..,,,.#..,..===============..#u====v##.,:,,.   ',
    '   .,,,T.#.....======E========..##=====##..:..8.  ',
    '   .,2,,.#..T..===============..##==u==##..,,.,.  ',
    '   .,,,o.#..b..vF============Fu.##=====##..b...   ',
    '   ..E...##....::============::.###nn####..T..    ',
    '   ..,T..,...T...:::======:::...T..::..o......    ',
    '    ....b....o.....:::==:::...b....::...b....     ',
    '    .T...,,,...b...::====::..T...T.::...,T..      ',
    '    ..,,,,o,,..T..:::.b.:::..b.....::..,,,,.      ',
    '   ...,,,,,,,.....:::...:::....T...::..b,,,.      ',
    '   ..o.,,T,,..b...:::...:::........::...,,,.      ',
    '    ..,,..,...,..uI##nnnn##Iv..b...::..o...       ',
    '    .T........b..=::======::=..T...:::...T.       ',
    '    ....b..T.....::========::......:::.....       ',
    '     ..T...o.....::===F====::..T...::..b..        ',
    '     ......#..T..:::======:::..b...::.....        ',
    '     ..b..##.....:::==::==:::..T...::..T..        ',
    '      ..T........:::..::..:::..o...::.....        ',
    '      ......o...vF....::...Fu..T...::..b..        ',
    '       ..T.....======::::======..o.:::....        ',
    '       ....b...====I==::==I====..T..::..7.        ',
    '       ...,...,======A==P======....,::,,..        ',
    '        H.....,================...,..,,,.         ',
    '        H..T...===u========v===..b...T...         ',
    '         ......,===#======#===,...o.....          ',
    '          ..o...,....,..,....,....,....           ',
    '           ...,T....,....,...,T..,....            ',
    '            ......,........,....,...              ',
    '              ...,,.......,...,,...               ',
    '                                                  ',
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
      message: 'Relíquia da Clareira! +5 Essências. A barreira das Torres Rúnicas no Mapa-Mundo se abriu!',
    },
    '5': {
      type: 'chest',
      reward: 'dardoTriplo',
      label: 'Abrir o Baú Antigo',
      message: 'Baú Antigo: +40 Mana Máx, +3 Essências e o Dardo de Cristal virou Dardo Triplo!',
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
    '8': {
      type: 'secretExit',
      targetNode: 'ilhota',
      secretKey: 'clareira_saida_secreta',
      label: 'Ativar o Arco das Marés',
      title: 'Passagem Secreta Descoberta!',
      message: 'Um feixe dourado cruza o mar até uma ilha escondida entre as nuvens. A Ilhota do Eco apareceu no Mapa-Mundo!',
    },
  },
  runeDoorMessage: 'A porta rúnica se desfez! Algo enorme se mexe lá dentro...',
  runeDoorHint: 'Porta rúnica: só o Selo Rúnico quebra',
};
