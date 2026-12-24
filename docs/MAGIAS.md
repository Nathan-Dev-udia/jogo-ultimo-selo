# Magias

> **Situação:** lista de ideias de 24/12/2026. Só as da seção "Já no jogo" existem. Mana e recarga das novas são chutes iniciais, para ajustar jogando.
> As mecânicas têm inspiração em *Elden Ring*, mas nome, visual e história são nossos.

## Regras que toda magia segue

- **A espada é o ataque padrão e não gasta mana.** Cada acerto devolve mana (9, ou 14 no giro; +4 com o Broche da Espiral). As magias gastam essa mana; o herói começa com 100.
- **Cada magia muda o jeito de jogar.** Se só dá mais dano, vira melhoria de outra magia.
- **Toda magia funciona de dois jeitos:** direto na tecla (Q, R, F ou botão direito) ou com o tempo quase parado (segurar `Shift`), escolhendo na roda e clicando onde lançar. Por isso cada uma declara como mira em `spellbook.ts`: num ponto, numa direção ou no próprio herói.
- **Armadura segura o efeito:** contra inimigo com armadura, a magia gasta a armadura primeiro e não empurra nem interrompe. Vale criar magias boas em quebrar armadura.
- **Magias são achadas explorando**, em baús, pedras de inscrição e chefes secretos.
- **Dá para entender só de olhar:** cor, som e gesto próprios. Dourado continua reservado para recompensa.
- **Tom para todas as idades:** nada de sangue, maldição ou terror.

## Já no jogo

| Magia | Tipo | Mana | Recarga | O que faz |
|---|---|---|---|---|
| **Dardo** | Distância | 14 | 0,42 s | Cristal que segue o inimigo sob o cursor. Vira Dardo Triplo com o baú do leste |
| **Selo** | Área | 34 | 2,6 s | Explosão no ponto do cursor. Quebra portas rúnicas |
| **Redemoinho** | Área / controle | 28 | 7 s | Puxa os inimigos para o centro e fere aos poucos |
| **Escudo** | Defesa | 26 | 12 s | Três cristais, cada um bloqueia um golpe, por até 9 s |

## Magias de perto (espada)

| Magia | Mana | Recarga | O que faz |
|---|---|---|---|
| **Lâmina Longa** | 24 | 14 s | A espada cresce em cristal por 8 s: **alcance de 2,7 m para cerca de 4,5 m** em todos os golpes |
| **Eco da Lâmina** | 22 | 10 s | Por 6 s, cada golpe se repete 1 s depois no mesmo lugar. Bate, sai de perto, e o eco acerta |
| **Lâmina Gigante** | 30 | 6 s | Segura a tecla para carregar e solta um corte enorme à frente. Pesada, boa para atordoar |
| **Investida** | 18 | 4 s | Avança cortando em linha reta e atravessa os inimigos. Também serve para entrar na luta |
| **Punho de Pedra** | 20 | 5 s | Soco no chão que empurra todos em volta. Abre espaço quando cercado |

## Magias à distância

| Magia | Mana | Recarga | O que faz |
|---|---|---|---|
| **Lança de Cristal** | 26 | 3 s | Reta, rápida e atravessa a fila inteira de inimigos. Não segue ninguém: exige mira |
| **Chuva de Estilhaços** | 24 | 5 s | Leque de cacos curto e forte de perto, fraco de longe |
| **Bumerangue Rúnico** | 16 | 3 s | Vai e volta, ferindo nos dois caminhos. A posição do herói decide a volta |
| **Raio Contínuo** | 12 por segundo | 1 s | Feixe enquanto segura a tecla. Forte, mas o herói quase não anda |

## Ataque em área

| Magia | Mana | Recarga | O que faz |
|---|---|---|---|
| **Queda de Estrelas** | 45 | 12 s | Cinco cristais caem numa área em 2 s. As sombras no chão avisam onde |
| **Jardim de Cristais** | 30 | 9 s | Espinhos brotam numa faixa do chão e ficam 4 s. Fecha passagem |
| **Onda de Maré** | 28 | 7 s | Parede de água que empurra os inimigos e apaga projéteis |
| **Estilhaço Reverso** | 20 | 6 s | Cacos espalhados pelos golpes voltam voando e ferem no caminho. Fica mais forte quanto mais você lutou ali |

## Buffs (fortalecimento)

| Magia | Mana | Recarga | O que faz |
|---|---|---|---|
| **Lâmina Encantada** | 20 | 15 s | Por 10 s a espada bate 30% mais forte |
| **Passos de Vento** | 18 | 14 s | Por 8 s corre mais rápido e a esquiva gasta metade do vigor |
| **Fonte Arcana** | 10 | 20 s | Por 8 s cada golpe de espada devolve o dobro de mana. Para quem gosta de lançar muito |
| **Pele de Pedra** | 24 | 18 s | Por 8 s leva metade do dano e não é interrompido, mas anda um pouco mais devagar |
| **Coroa de Cristais** | 28 | 16 s | Cristais pairam sobre o herói e disparam sozinhos em quem chega perto |

**Regra sugerida:** só um buff ativo por vez, para a escolha importar.

## Defesa e cura

| Magia | Mana | Recarga | O que faz |
|---|---|---|---|
| **Devolver** | 14 | 3 s | Apertada na hora certa, rebate o projétil no inimigo. Errar a hora só gasta mana |
| **Salto Rúnico** | 16 | 5 s | Teleporte curto para o cursor. Não atravessa portas nem paredes |
| **Círculo de Descanso** | 40 | 25 s | Cura aos poucos quem fica parado dentro do círculo. Arriscado no meio da luta |

## Magias do tempo (ligadas à história)

Combinam com a ideia de [HISTORIA.md](HISTORIA.md). Se ela mudar, estas são as primeiras a rever.

| Magia | Mana | Recarga | O que faz |
|---|---|---|---|
| **Rebobinar** | 35 | 20 s | O herói volta para onde estava há 3 s, com a vida daquela hora |
| **Instante Preso** | 32 | 14 s | Bolha em que inimigos e projéteis ficam bem lentos por 4 s |
| **Refazer** | 20 | 3 s | Conserta objetos quebrados: ponte caída, escada, estátua. É a magia dos quebra-cabeças |

## Combinações que valem buscar

- **Redemoinho + Lâmina Longa:** junta todo mundo e corta de uma vez.
- **Instante Preso + Queda de Estrelas:** ninguém sai da área a tempo.
- **Eco da Lâmina + Salto Rúnico:** golpeia, some, e o eco acerta sozinho.
- **Lâmina Encantada + Fonte Arcana:** não dá, por serem dois buffs. É essa escolha que cria estilos diferentes.

## Estilos de mago

Quatro espaços na barra, escolhidos no menu do herói (tecla `I`).

| Estilo | Quatro magias |
|---|---|
| **Espadachim** | Lâmina Longa, Investida, Eco da Lâmina, Devolver |
| **Atirador** | Dardo, Lança de Cristal, Bumerangue Rúnico, Salto Rúnico |
| **Controlador** | Redemoinho, Jardim de Cristais, Instante Preso, Queda de Estrelas |
| **Guardião** | Escudo, Pele de Pedra, Punho de Pedra, Círculo de Descanso |

## Por onde começar

1. **Lâmina Longa:** a mais simples; o alcance da espada e o tamanho da lâmina já são ajustáveis no código. Também cria a base de tempo que os outros buffs vão usar.
2. **Devolver:** muda bastante a luta com os golems, que atiram.
3. **Eco da Lâmina.**
4. **Rebobinar:** depois de fechar a história.

## Onde mexer no código

- `src/game/spellbook.ts`: nome, descrição, pista, mana, recarga, cor e ícone. Os números de cada magia também ficam aqui.
- `src/game/toy/heroPlayer.ts`: lançamento e estado do herói (buffs, alcance).
- `src/game/spellWheel.ts`: a roda do tempo parado. Magia nova aparece nela sozinha depois de aprendida.
- `src/game/spellEffects.ts`: efeitos que vivem no mundo.
- `src/game/toy/poses.ts` e `src/game/audio.ts`: gesto e som.
- `src/game/level/data/`: em que segredo da fase a magia fica escondida.
