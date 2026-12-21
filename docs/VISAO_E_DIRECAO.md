# Visão, tom e direção do projeto

> Documento de referência para quem for trabalhar no jogo (pessoas ou agentes de IA).
> Antes de propor uma mudança grande de arte, engine ou escopo, leia isto.
> Última revisão: 21/12/2026.

---

## 1. A proposta

Um RPG de ação 3D leve em que você é um **Battle Mage**, um mago que luta com lâmina e magia, explorando ruínas antigas atrás dos **Selos Rúnicos** perdidos.

O coração do jogo é **explorar para ficar mais forte**: como em *Elden Ring*, quem sai do caminho principal é recompensado. Só que aqui a recompensa principal são **magias novas**, e a combinação delas permite montar **tipos diferentes de mago** (builds). Dois jogadores que exploraram lugares diferentes terminam com magos diferentes.

A história ainda não está definida. Por enquanto valem a premissa acima e o tom da seção 2.

## 2. Público e tom

**Para todas as idades.** O jogo tem que ser divertido para uma criança e para um adulto, ao mesmo tempo.

| Queremos | Não queremos |
| --- | --- |
| Sensação de **pertencimento e imersão**: um mundo que parece ter história, que dá vontade de voltar | Conteúdo +18, sangue, horror pesado |
| **Maravilhamento**: ruínas gigantes, marcos visíveis de longe, segredos | Realismo fotográfico |
| Desafio justo, com combate que tem peso (hitstop, esquiva, lock-on) | Melancolia e solidão como tom principal |
| Cores vivas, formas legíveis, humor leve | Punição frustrante ou mundo opressivo |

Em uma frase: **a aventura e a descoberta de um Zelda, com o loop de recompensa por exploração de um Elden Ring, sem a parte sombria.**

## 3. Pilares de design

1. **Explorar recompensa com poder.** Todo desvio, baú escondido ou recanto guardado deve dar algo: magia nova, evolução de magia, essências ou um atalho. Hoje o baú do recanto leste já evolui o Dardo de Cristal para Dardo Triplo; esse é o modelo.
2. **Builds de mago.** As magias são agrupadas em escolas (hoje: Lâmina Arcana, Dardo de Cristal e Selo Rúnico). Combinar escolas define o estilo de jogo.
3. **O mundo se lê pela cor (ideia aprovada para explorar).** Cada escola de magia tem uma cor e uma região. Por exemplo: arcano em ciano nas ruínas, runas em roxo nas torres, cristal em azul nas cavernas. Um brilho roxo ao longe diz ao jogador, sem texto, que ali tem algo de runas.
4. **Combate com sensação boa.** Hitstop, tremor de câmera, knockback, i-frames na esquiva e Z-targeting já existem e devem ser preservados.

## 4. Direção de arte

### Decisão: estilizado pintado à mão (linha *Zelda 3DS*)

O mundo segue a estética do personagem: **low-poly facetado com texturas pintadas**, cores vivas e iluminação de fim de tarde dourado.

- **Paleta oficial:** vem das amostras do concept `ref/Designer (1).png` e está em `PALETTE` (`src/game/textures.ts`): azul profundo, ciano/teal, verde, roxo, pedra lavanda e marrom couro, mais o **dourado como cor de recompensa**.
- **Símbolo recorrente:** a **espiral rúnica** da capa do herói aparece no mundo (estandartes, portas, altares).
- **Formas:** ruínas quadradas com ameias, arcos, muralhas quebradas no horizonte e árvores em "pufes" facetados.
- **Texturas:** geradas em código (`src/game/textures.ts`) com pinceladas suaves. Nada de foto nem PBR realista.

### O que pegamos de cada referência

| Referência | O que usamos | O que deixamos de fora |
| --- | --- | --- |
| *Zelda: Ocarina of Time 3D* | Estilo base: cores vivas, formas legíveis, mundo acolhedor | — |
| *Shadow of the Colossus* | Escala, marcos visíveis de longe, camadas de névoa, momentos de silêncio | Cores lavadas, solidão, melancolia |
| Concept `ref/Designer (1).png` | Design do personagem, paleta, espiral rúnica | O pixel art como estilo principal |
| *Elden Ring* | Loop de exploração e recompensa, chefes com ataques telegrafados | Tom sombrio, dificuldade punitiva |

### Modo retrô (opcional)

O visual PS1/PS2 pixelado existe como **opção** (tecla `P`, salva no navegador): renderiza em 1/3 da resolução e troca o filtro das texturas por pixel duro. Ele **não é** o estilo principal.

### Por que não as outras opções

- **Pixel retrô como estilo principal:** o concept é uma ilustração 2D, e em 3D ele não tem tradução óbvia. É uma estética de nostalgia, que fala mais com quem jogou PS1 do que com crianças. E briga com o pipeline: o Tripo gera texturas pintadas, não pixel art, então o jogo lutaria contra os próprios modelos o tempo todo.
- **Estilo Shadow of the Colossus:** o encanto dele vem da melancolia e do vazio, o que contradiz o tom "divertido para todas as idades". Ele também depende de animação e iluminação de altíssimo nível para não parecer só cinza e vazio, e é o mais difícil de acertar com poucos recursos.

## 5. Leveza (requisito, não detalhe)

O jogo precisa rodar bem em máquina modesta e no navegador. O que pesa num jogo **não é o estilo**, e sim isto:

- **Texturas:** 128 a 512 px por objeto de cenário. Evitar 2K, que hoje só existe no personagem e é candidata a reduzir.
- **Materiais:** sem PBR realista; `MeshStandardMaterial` simples ou Lambert/toon.
- **Luzes:** uma direcional com sombra; as outras (tochas, altar) sem sombra.
- **Distância:** a névoa esconde o fim do mapa e economiza render.
- **Pós-processamento:** evitar enquanto não for indispensável.
- **Polígonos:** low-poly é estilo e é performance. Usar LOD em objetos grandes.

## 6. Decisões técnicas

### Por que continuar em Three.js (e não Unreal ou Unity)

Os problemas que apareceram, como a capa grudando no braço e o mundo fora do estilo, **são de assets, não de engine**. Trocar de engine não conserta um modelo mal rigado.

- **Unreal:** pesada demais para o escopo e para o requisito de leveza, e puxa naturalmente para o realismo. Não resolve o modelo.
- **Unity (inclusive via MCP no Linux):** funciona, mas jogaria fora o que já roda (combate, chefe, HUD, áudio, câmera) em troca, basicamente, de um componente de tecido (Cloth), que também exige o modelo bem preparado.
- **Three.js:** já entrega o jogo jogável, roda no navegador, é leve e é 100% editável por código, inclusive por agentes de IA.

Reavaliar só se o projeto precisar de algo que a web não entrega (por exemplo, console). Mesmo assim, o trabalho de assets continua valendo.

### Personagem: mantemos o modelo do Tripo

- O modelo (`public/models/battle_mage.glb`, Tripo3D + animações Mixamo) **encaixa no estilo pintado** e fica.
- O manto e a faixa do casaco grudavam no braço porque o auto-rig do Mixamo vazou peso do braço para a roupa. Isso foi **corrigido em código**: `src/game/skinFix.ts` redistribui esses pesos quando o modelo carrega. O `.glb` original fica intocado.
- **Capa longa:** por ora, **sem capa longa**. Se ela voltar, entra como **peça separada** com física de mola própria, nunca fundida na malha do corpo.
- **Fazer o personagem em código** (caixas e cilindros com textura pixelada) foi considerado. Resolveria a capa e casaria com o modo retrô, mas perderia as animações do Mixamo e os detalhes do rosto. Fica como plano B.

### Blender e agentes de IA

Editar uma malha gerada por IA é difícil para qualquer um, pessoa ou IA, por dois motivos:

1. O Tripo gera uma "sopa" de triângulos sem separação entre capa, corpo e braço.
2. Um agente que não renderiza e olha o resultado a cada passo está editando às cegas. É por isso que as tentativas com o Antigravity no Blender renderam pouco: os previews gerados estavam com a câmera errada e o modelo quebrado.

**Regra de trabalho:** toda mudança visual deve ser **conferida em imagem**, seja num render do Blender ou num screenshot do jogo. Use o **debug de pose** (`?debug` na URL, veja o README) para congelar a animação num frame e olhar de qualquer ângulo, e `__mage.clothFix(false/true)` para comparar antes e depois.

### Médio prazo

- **O herói é o asset mais importante.** Se o jogo crescer, vale encomendar o modelo de um artista 3D ou partir de uma base modular estilizada, já com a roupa separada do corpo.
- **O Tripo continua útil** para objetos de cenário, baús, estátuas e inimigos sem roupa solta, onde ele funciona bem.

## 7. Próximos passos

- [ ] Definir as **escolas de magia** e a cor/região de cada uma (pilar 3)
- [ ] Desenhar o mapa da primeira região com 2 ou 3 recompensas escondidas que liberem magias
- [ ] Trocar `Fishing Cast.fbx` por uma animação de conjuração de verdade para o Selo Rúnico
- [ ] Animações reais de `Idle`, `Jump`, `Dodge`, `Death` e variações `Slash2`/`Slash3`
- [ ] Reduzir a textura 2K do personagem (performance)
- [ ] Modelar o **Guardião da Clareira Antiga** (chefe) no mesmo estilo
- [ ] Escrever a premissa da história (respeitando o tom da seção 2)
- [ ] Higiene do repositório: tirar `node_modules/` e `dist/` do git (`.gitignore`)
