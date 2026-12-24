# Visão, tom e direção do projeto

> Documento de referência para quem for trabalhar no jogo (pessoas ou agentes de IA).
> Antes de propor uma mudança grande de arte, câmera, engine ou escopo, leia isto.
> Última revisão: 21/12/2026.

---

## 1. A proposta

Um RPG de ação e exploração em que você é um **Battle Mage**, um mago que luta com lâmina e magia, viajando por regiões cheias de ruínas atrás dos **Selos Rúnicos** perdidos.

O coração do jogo é **explorar para ficar mais forte**: como em *Elden Ring*, quem sai do caminho principal é recompensado. Aqui a recompensa principal são **magias novas**, e a combinação delas permite montar **tipos diferentes de mago** (builds). Dois jogadores que exploraram lugares diferentes terminam com magos diferentes.

**A fórmula:**

| Peça | Referência | Como funciona |
| --- | --- | --- |
| Viagem entre regiões | *Super Mario World* | Mapa-maquete com pontos e caminhos. Serve **só para viajar**; caminhos novos destravam com o progresso, como as saídas secretas |
| Exploração das regiões | *Death's Door*, *Tunic* | Regiões grandes e ricas (como Caelid ou os Campos das Tempestades no *Elden Ring*), exploradas com câmera alta, combate, segredos, atalhos e chefes |
| Personagens e monstros | *Zelda: Link's Awakening* (remake) | Estilo "brinquedo": formas arredondadas, chibi, feitos em código |
| Progressão | *Elden Ring*, *Zelda* | Segredos dão magias; magias abrem caminhos em regiões já visitadas |

**Não é roguelike.** As regiões são fixas, desenhadas à mão, e o progresso fica salvo.

A história ainda não está definida (há uma ideia anotada em [HISTORIA.md](HISTORIA.md)). Por enquanto valem a premissa acima e o tom da seção 2.

## 2. Público e tom

**Para todas as idades.** O jogo tem que ser divertido para uma criança e para um adulto, ao mesmo tempo.

| Queremos | Não queremos |
| --- | --- |
| Sensação de **pertencimento e imersão**: um mundo que parece ter história, que dá vontade de voltar | Conteúdo +18, sangue, horror pesado |
| **Maravilhamento**: ruínas, segredos, momentos de escala nas cutscenes | Realismo fotográfico |
| Desafio justo, com combate que tem peso (hitstop, esquiva, lock-on) | Melancolia e solidão como tom principal |
| Cores vivas, formas legíveis, humor leve | Punição frustrante ou mundo opressivo |

Em uma frase: **a aventura e a descoberta de um Zelda, com o loop de recompensa por exploração de um Elden Ring, sem a parte sombria.**

## 3. Pilares de design

1. **Explorar recompensa com poder.** Todo desvio, baú escondido ou recanto guardado deve dar algo: magia nova, evolução de magia, essências ou um atalho. Hoje o baú do recanto leste já evolui o Dardo de Cristal para Dardo Triplo; esse é o modelo.
2. **Builds de mago.** As magias são agrupadas em escolas (hoje: Lâmina Arcana, Dardo de Cristal e Selo Rúnico). Combinar escolas define o estilo de jogo.
3. **O mundo se lê pela cor.** Cada escola de magia tem uma cor e uma região. Por exemplo: arcano em ciano nas ruínas, runas em roxo nas torres, cristal em azul nas cavernas. Um brilho roxo ao longe diz ao jogador, sem texto, que ali tem algo de runas. Portas e barreiras da mesma cor só abrem com a magia daquela escola.
4. **Regiões semi-lineares.** Cada região tem um caminho principal claro e ramificações escondidas. Isso facilita produzir e testar, sem perder a sensação de descoberta.
5. **Combate com sensação boa.** Hitstop, tremor de câmera, knockback, i-frames na esquiva e Z-targeting já existem e devem ser preservados.

## 4. Direção de arte

### Personagens e monstros: estilo "brinquedo", feitos em código

- Montados com **formas arredondadas** (cápsulas, esferas, caixas com cantos suaves), com cara de bonequinho de plástico.
- **Proporção chibi** (3 a 4 cabeças de altura): legível vista de cima, fofa e muito mais fácil de animar.
- **Rosto desenhado em código como textura**, com expressões trocáveis (feliz, bravo, surpreso, cansado). É a base das cutscenes.
- Todos saem da mesma **"fábrica" de personagens**: mesmas formas, mesma paleta, mesmo material. Um personagem novo é uma receita (tamanho da cabeça, roupa, acessórios); variações de inimigo são troca de parâmetros. **É isso que garante a identidade visual** entre herói, NPCs e monstros.
- Peças soltas (capa, cabelo, estandartes) são **separadas desde o início**, com física de mola própria.
- **Monstros** combinam naturalmente com o estilo: golems, criaturas de cristal, slimes, plantas, espíritos, armaduras vazias. O Guardião e as Sentinelas do protótipo já são feitos assim.

### Mundo: estilizado e pintado à mão

- **Paleta oficial:** vem das amostras do concept `ref/Designer (1).png` e está em `PALETTE` (`src/game/textures.ts`): azul profundo, ciano/teal, verde, roxo, pedra lavanda e marrom couro, mais o **dourado como cor de recompensa**.
- **Símbolo recorrente:** a **espiral rúnica** da capa do herói aparece no mundo (estandartes, portas, altares).
- **Formas:** ruínas quadradas com ameias, arcos, muralhas quebradas e árvores em "pufes" facetados.
- **Texturas:** geradas em código com pinceladas suaves. Nada de foto nem PBR realista.

### Câmera

- **Na exploração:** alta e fixa, seguindo o jogador, como em *Death's Door* e *Tunic*.
- **Em momentos especiais e nas cutscenes:** a câmera se afasta ou muda de ângulo para mostrar escala (entrada de uma região, chefe aparecendo, um Selo sendo ativado). É aqui que entra a lição do *Shadow of the Colossus*.
- **Ponto de atenção:** câmera alta não combina com plataforma de pulo preciso. O foco do jogo é **combate e exploração**; pulos, se existirem, são simples e bem legíveis.

### O que pegamos de cada referência

| Referência | O que usamos | O que deixamos de fora |
| --- | --- | --- |
| *Super Mario World* | Mapa de viagem com caminhos que destravam | Fases curtas de plataforma |
| *Death's Door* / *Tunic* | Câmera alta, regiões interligadas, segredos, atalhos, chefes | — |
| *Zelda: Link's Awakening* (remake) | Personagens estilo brinquedo, mundo acolhedor | — |
| *Zelda: Ocarina of Time* | Cutscenes com câmera e caixa de texto, tom de aventura | — |
| *Elden Ring* | Exploração que recompensa, regiões temáticas, chefes com ataques telegrafados | Tom sombrio, dificuldade punitiva |
| *Shadow of the Colossus* | Momentos de escala nas cutscenes | Cores lavadas, solidão, melancolia |
| Concept `ref/Designer (1).png` | Design do herói (adaptado para chibi), paleta, espiral rúnica | O pixel art como estilo principal |
| Arte conceitual em `ref/concept/` | **Alvo visual atual**: ficha do herói chibi, cena de gameplay com câmera alta, mapa-mundo "Aurora" | O acabamento de render (vinil, sombras suaves caras): em código fica uma versão mais simples |

### Modo retrô (opcional)

O visual PS1/PS2 pixelado existe como **opção** (tecla `P`, salva no navegador). Ele **não é** o estilo principal.

### Por que não as outras opções

- **Modelos 3D gerados por IA (Tripo) ou modelados à mão:** cada personagem e monstro novo teria custo alto, peso grande e risco de não combinar com o resto. O herói do protótipo mostrou os problemas na prática: malha fundida, roupa presa no braço pelo auto-rig, textura 2K pesada. Para um jogo com muitos personagens e uma pessoa produzindo, a fábrica em código é o único caminho que mantém a identidade e o custo sob controle.
- **Pixel retrô como estilo principal:** estética de nostalgia, que fala mais com quem jogou PS1 do que com crianças.
- **Estilo Shadow of the Colossus como base:** o encanto vem da melancolia e do vazio, o que contradiz o tom; e depende de animação e iluminação de altíssimo nível.
- **Câmera em terceira pessoa livre (a do protótipo):** exige mundo completo em todas as direções, horizonte e detalhe de perto, o que é mais caro de produzir e pesa mais. A câmera alta mostra menos coisa e valoriza os personagens chibi.

## 5. Leveza (requisito, não detalhe)

O jogo precisa rodar bem em máquina modesta e no navegador.

- **Uma região carregada por vez.** Trocar de região descarrega a anterior.
- **Câmera alta** mostra pouca coisa por vez, o que já reduz muito o custo de render.
- **Personagens em código** pesam KB, não MB.
- **Texturas:** 128 a 512 px, geradas em código.
- **Materiais:** sem PBR realista; `MeshStandardMaterial` simples ou Lambert/toon.
- **Luzes:** uma direcional com sombra; as outras (tochas, altar) sem sombra.
- **Pós-processamento:** evitar enquanto não for indispensável.

## 6. Decisões técnicas

### Por que continuar em Three.js (e não Unreal ou Unity)

Os problemas que apareceram no protótipo eram **de assets, não de engine**. E com tudo feito em código, uma engine pesada perde ainda mais sentido.

- **Unreal:** pesada demais para o escopo e para o requisito de leveza, e puxa naturalmente para o realismo.
- **Unity (inclusive via MCP no Linux):** funciona, mas jogaria fora o que já roda (combate, chefe, HUD, áudio, câmera) sem resolver o que importa, que é produzir conteúdo com identidade.
- **Three.js:** já entrega combate, magias, HUD e áudio funcionando; roda no navegador, no Windows e no Linux; é leve e 100% editável por código, inclusive por agentes de IA.

### Arquitetura: engine separada do conteúdo

O protótipo coloca tudo no código (o `world.ts` posiciona cada parede por coordenada). Isso não escala para um jogo inteiro. A nova arquitetura:

- **Kit de peças em código:** chão, parede, escada, pilar, arco, árvore, baú, porta de selo, tocha.
- **Fases como arquivos de dados.** Com câmera alta, dá para desenhar a fase em texto, um caractere por peça. Mudar a fase não mexe na engine. Um editor visual pode vir depois, se fizer falta.
- **Fábrica de personagens:** receitas (dados) viram bonecos montados em código.
- **Animação por poses-chave em código**, usada tanto no jogo quanto nas cutscenes.
- **Cutscenes como roteiro em arquivo:** câmera, poses, falas, esperas.
- **Gerenciador de cenas:** mapa de viagem ↔ região, carregando e descarregando.
- **Save:** regiões liberadas, baús abertos, magias conquistadas.

### Regra de trabalho: conferir em imagem

Toda mudança visual deve ser **conferida em imagem**. Um agente que não renderiza e olha o resultado a cada passo está editando às cegas (foi o que fez o Blender com o Antigravity render pouco). Ferramentas:

- Screenshot automático do jogo via navegador headless.
- **Debug de pose** (`?debug` na URL, veja o README) para congelar a animação num frame e olhar de qualquer ângulo.
- Meta da primeira fatia: um **teste visual** que fotografa cada fase e cada personagem.

### O que acontece com o protótipo antigo

O modelo do Tripo, as animações do Mixamo, os arquivos do Blender, o `assetLoader.ts` e o `skinFix.ts` **continuam no repositório** até a fatia nova substituí-los. A remoção é decisão do Nathan. O que é reaproveitado: combate, magias, chefe, HUD, áudio, texturas e paleta.

## 7. Roteiro

### Primeira fatia jogável

- [ ] Câmera estilo Death's Door
- [ ] Kit de peças + formato de arquivo de fase, com a Clareira refeita nesse formato
- [x] Herói em código no estilo brinquedo (protótipo em `src/game/toy/`, prévia em `/hero-preview.html`)
- [ ] Colocar o herói em código dentro do jogo
- [ ] Mapa de viagem com 2 ou 3 regiões, uma travada
- [ ] Save
- [ ] Teste visual automático

### Depois

- [ ] Definir as **escolas de magia** e a cor/região de cada uma (pilar 3)
- [ ] Refazer Sentinela e Guardião na fábrica de personagens
- [ ] Sistema de cutscenes e a apresentação do Guardião como primeira cena
- [ ] Primeira região completa, com 2 ou 3 recompensas escondidas que liberem magias
- [ ] Premissa da história (respeitando o tom da seção 2)

### Feito

- [x] Higiene do repositório: `node_modules/` e `dist/` fora do git (`.gitignore`)
- [x] Mundo estilizado pintado com a paleta do concept e modo retrô opcional
