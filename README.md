# Projeto Mago *(título provisório)*

Um RPG de ação e exploração **para todas as idades**, feito **100% em código** com **Three.js + TypeScript + Vite**. Você é um **Battle Mage** (lâmina + magia) viajando por regiões cheias de ruínas e segredos, e **libera magias novas explorando**, como em ***Elden Ring***, montando tipos diferentes de mago.

**A fórmula em uma linha:** mapa de viagem estilo ***Super Mario World*** + regiões ricas exploradas com câmera alta estilo ***Death's Door*** / ***Tunic*** + personagens e monstros no estilo "brinquedo" (***Zelda: Link's Awakening***), tudo gerado em código.

📌 **Proposta, tom, direção de arte e decisões técnicas** (inclusive por que não Unreal/Unity e por que tudo em código): [docs/VISAO_E_DIRECAO.md](docs/VISAO_E_DIRECAO.md)

🎨 **Arte conceitual** (ficha do herói, cena de gameplay, mapa-mundo): [`ref/concept/`](ref/concept/)

🤖 **Usando agentes de IA (Antigravity etc.)?** As regras do projeto estão em [AGENTS.md](AGENTS.md), lido automaticamente pelo Antigravity.

> **Momento atual:** o **Mapa-Mundo de Aurora** abre direto em `/` (`/src/worldMapMain.ts`) e a primeira região (**Clareira das Ruínas**, expandida e com passagem secreta) roda em `/fase.html`; o protótipo antigo continua em `/prototipo.html`. Situação, próximas etapas e pendências: [docs/ANDAMENTO.md](docs/ANDAMENTO.md). Ideia de história: [docs/HISTORIA.md](docs/HISTORIA.md).

---

## A ideia do jogo

### Estrutura: mapa de viagem + regiões

- **Mapa de viagem (estilo Super Mario World):** uma maquete do mundo com pontos ligados por caminhos. O jogador anda nele para escolher para onde ir. Ele serve **só para a viagem entre regiões**.
- **Regiões (estilo Death's Door):** cada ponto do mapa é uma região grande e rica, como as áreas do Elden Ring (Caelid, Campos das Tempestades...). Dentro dela o jogador anda livre, com câmera alta, combate, segredos, atalhos e chefes.
- **Exploração destrava o mundo:** cada região tem um caminho principal e ramificações escondidas. Os segredos dão **magias novas**, e algumas magias abrem caminhos em regiões que você já visitou (ex.: o Selo Rúnico quebra portas roxas) ou destravam novos caminhos no mapa de viagem, como as saídas secretas do Mario World.

### Tom

Aventura e descoberta de um Zelda, loop de recompensa por exploração de um Elden Ring, **sem a parte sombria**: nada de +18 nem realismo, mas com imersão e sensação de pertencimento. Divertido para criança e para adulto.

### Visual

- **Personagens e monstros estilo "brinquedo":** montados em código com formas arredondadas, proporção chibi (3 a 4 cabeças de altura), rosto desenhado como textura com expressões trocáveis e a paleta do concept. Todos saem da mesma "fábrica", então a identidade visual sempre bate.
- **Mundo estilizado e pintado à mão**, com texturas geradas em código e a paleta do concept `ref/Designer (1).png` (azul, ciano, verde, roxo, pedra lavanda, marrom e dourado como cor de recompensa).
- **Câmera alta e fixa** seguindo o jogador; afastada em momentos especiais e nas cutscenes.
- **Modo retrô PS1/PS2 opcional** (tecla `P`).

### Cutscenes

Sem animação de cinema: **câmera, poses-chave e caixas de texto**, como no Zelda Ocarina of Time. Cada cutscene é um roteiro simples em arquivo ("câmera vai daqui para cá, personagem faz a pose X, aparece a fala Y"). Parte da história é contada pelo ambiente: murais, inscrições nos Selos e páginas de grimório encontradas explorando.

### Fases como dados

A **engine** (código) fica separada do **conteúdo** (dados). Um kit de peças feito em código (chão, parede, escada, pilar, arco, árvore, baú, porta de selo) é montado a partir de arquivos de fase, que podem até ser desenhados em texto:

```
##########
#..T...C.#     # parede  . chão  T árvore
#..####..#     C baú     R porta de runas (roxa)
#..R..E..#     E inimigo P início do jogador
#P.......#
##########
```

Assim dá para mexer nas fases sem tocar na engine, e cada região pode ser feita e testada separadamente.

---

## Roteiro

### Primeira fatia jogável (próximo passo)

Uma fatia pequena que prova a fórmula inteira:

- [x] **Câmera estilo Death's Door** (alta, fixa, seguindo o jogador): `src/game/topCamera.ts`
- [x] **Kit de peças + formato de arquivo de fase**, com a Clareira das Ruínas refeita nesse formato: `src/game/level/` (dados em `level/data/clareira.ts`). Abra em `/fase.html`
- [x] **Herói em código** no estilo brinquedo (protótipo em `src/game/toy/`): chibi, dreads, manto teal, espada de cristal, espiral rúnica nas costas, capa com física de mola, 5 expressões, animações por poses-chave (parado, correr, golpe, magia). Veja em `/hero-preview.html`
- [x] Herói em código jogável com esquiva (`src/game/toy/heroPlayer.ts`), controle de ação com mira no mouse: WASD move, botão esquerdo Lâmina, botão direito Dardo, Q Selo no cursor, R Redemoinho, F Escudo (as teclas podem ser trocadas no menu), Espaço esquiva, Shift para o tempo, E interagir
- [x] Monstros no estilo brinquedo (`src/game/toy/monsters.ts`): Golem de Cristal (no lugar da Sentinela) e Guardião do Santuário (chefe que dorme até a porta rúnica abrir)
- [x] Barra de 4 magias com atalhos (`src/game/spellbook.ts`, `spellBarHud.ts`, `spellEffects.ts`): Dardo e Selo desde o início, Redemoinho e Escudo escondidos na fase
- [x] Espada como ataque padrão sem custo (acertar devolve mana), com 3 níveis evoluídos no Altar Rúnico; o último exige a Relíquia e solta uma onda no terceiro golpe
- [x] Impacto dos golpes (`src/game/impactFx.ts`, `level/props.ts`, `level/foliage.ts`, `toy/swordTrail.ts`): rastro da espada, uma animação por magia, lascas/folhas/poeira, sons por material, barris e vasos quebráveis (soltam mana), folhagem que balança
- [x] Menu do herói (tecla `I` ou `Tab`, `src/game/characterMenu.ts`): escolhe a magia de cada tecla e um item equipado; itens em `src/game/items.ts`
- [x] Tempo quase parado (segurar `Shift` ou o botão do meio, `src/game/spellWheel.ts`): abre a roda de magias para escolher, mirar e lançar com calma, ou trocar a magia de Q, R, F e botão direito no meio da luta. Dura até 10 s, recarrega sozinho e com golpes de espada
- [x] Armadura nos inimigos fortes (`src/game/enemy.ts`): uma barra por cima da vida. Enquanto ela existe, o inimigo não é empurrado nem interrompido; quando quebra, ele fica atordoado. Hoje no Guardião e no Golem Couraçado (que guarda o baú do leste)
- [ ] **Mapa de viagem** com 2 ou 3 regiões, sendo uma travada
- [ ] **Save** lembrando regiões liberadas, baús abertos e magias conquistadas
- [ ] **Teste visual automático**: screenshot de cada fase e personagem para pegar quebras antes de jogar

### Depois da fatia

- [ ] Definir as **escolas de magia** e a cor/região de cada uma (um brilho roxo ao longe = algo de runas)
- [ ] **Sistema de cutscenes** (roteiro em arquivo) e a apresentação do Guardião como primeira cena
- [ ] Desenhar a primeira região completa com 2 ou 3 recompensas escondidas que liberem magias
- [ ] Expandir o mundo com novas regiões conectadas, segredos, recompensas e inimigos
- [ ] Fechar a premissa da história (ideia do tempo invertido anotada em [docs/HISTORIA.md](docs/HISTORIA.md))
- [ ] Ajustar o espaçamento da barra de vida do Boss em janelas mais estreitas (para não encostar na barra de Mana / botão `Som [M]`)

### Decisões a tomar mais tarde

- Remover do repositório o que for do protótipo antigo (modelo do Tripo, animações do Mixamo, arquivos do Blender) quando a fatia nova substituir. **Fica a cargo do Nathan**, nada foi apagado.

---

## Como rodar

Funciona igual no **Windows** e no **Linux**. Precisa de **Node.js** e **git**.

```bash
git clone https://github.com/Nathan-Dev-udia/jogo-ultimo-selo
cd jogo-ultimo-selo
npm install
npm run dev
```

Abra o endereço mostrado no terminal (por padrão `http://localhost:5173`) e clique em **Jogar Agora**.

- Já tem o projeto? Use `git pull` e rode `npm install` de novo (o `node_modules` não fica no git: cada sistema instala o seu).

### Mapa-Mundo e região nova (em código)

- `http://localhost:5173/`: **Mapa-Mundo de Aurora** (estilo *Super Mario World* / *Sea of Stars*), com regiões abertas, a barreira roxa das Torres Rúnicas (abre com a Relíquia do Guardião) e a **Ilhota do Eco** escondida sob nuvens (revelada pelo Arco das Marés secreto na Clareira)
- `http://localhost:5173/fase.html`: a **Clareira das Ruínas** expandida (~50×50 células), montada pelo kit de peças, com o herói em código e botão para voltar ao Mapa-Mundo
- Segredos da fase: baú escondido a leste (atrás das árvores, Dardo Triplo), pedra de inscrição no mirante oeste (Redemoinho), baú no corredor a noroeste, atrás do muro do santuário (Escudo), baú a sudeste, perto do começo (Botas do Vento) e a porta rúnica roxa ao norte (quebra com o Selo Rúnico [Q]) que guarda o Guardião, o mural e o baú dourado
- Para teste: `?autoplay` pula a tela inicial, `?at=x,z` começa num ponto, `?zoom=40` afasta a câmera, `?debug&portas` já abre as portas rúnicas, `?semhud` esconde a HUD, `?autoplay&at=2,-14&sim=28&bot` roda um robô que quebra a porta, luta com o chefe e mostra o resultado no console
- Outros robôs (com `?autoplay&sim=1`): `&bot=menu` confere o menu e deixa ele aberto, `&bot=tempo` confere o tempo parado, a roda e a armadura (`&foto=roda`, `&foto=mira` ou `&foto=armadura` param na tela para ver), `&bot=segredos` coleta tudo e evolui a espada (`&painel` deixa o painel do altar aberto), `&bot=impacto&at=-16.9,-11` confere quebra de objetos, escudo e dano da espada em números, `&bot=golpe&mira=1,0` congela um golpe para foto (`&magia=selo` lança uma magia no lugar; `sim=0.33` escolhe o instante), `&bot=magias&at=1,-1&sim=2` testa Redemoinho e Escudo contra os golems

### Prévia do herói em código

- `http://localhost:5173/hero-preview.html`: ficha do herói (frente, lado, costas, 4 expressões e poses de ação), no mesmo formato da ficha de `ref/concept/`, para comparar
- `http://localhost:5173/hero-preview.html?live`: herói animado. Teclas: `1` parado · `2` correr (em círculo, para ver a capa) · `3` golpe · `4` magia · `E` troca a expressão · arraste para girar · roda do mouse para zoom
- Build de produção: `npm run build` (gera a pasta `dist/`).

---

## O que roda hoje (protótipo antigo)

> Serve de base para combate, magias, HUD e áudio, que serão reaproveitados. Câmera e personagem vão mudar.

### Controles

| Ação | Tecla / Mouse |
| --- | --- |
| Mover | `W` `A` `S` `D` |
| Câmera | Arrastar **Botão Direito / Meio** (ou **Setas**) |
| Pular | `Espaço` |
| Esquiva / Rolamento (*i-frames*) | `Shift` |
| **Lâmina Arcana** (combo de 3 golpes, recupera Mana!) | `Botão Esquerdo`, `J` ou `1` |
| **Dardo de Cristal** (projétil teleguiado) | `Clique Botão Direito`, `K` ou `2` |
| **Selo Rúnico** (explosão / Pilar Arcano em área) | `Q`, `L` ou `3` |
| **Z-Targeting (Lock-On)** | `Tab` ou `Clique Botão do Meio` |
| Interagir (Altar / Baú Antigo) | `E` |
| Renascer no Altar | `R` |
| Mostrar/esconder controles | `H` |
| Mutar / desmutar som | `M` |
| Modo retrô PS1/PS2 (liga/desliga, fica salvo) | `P` |

### Conteúdo

- **Clareira das Ruínas Antigas:** mundo estilizado com texturas pintadas geradas em código, céu de fim de tarde, ruínas quadradas com ameias, muralhas com arcos, estandartes com a espiral rúnica. **Altar Rúnico** (checkpoint/cura), caminho de tochas e arco enquadrando a **Arena do Guardião**.
- **Recanto Secreto a Leste:** guardado por 2 **Sentinelas de Cristal**, com um **Baú Antigo** que dá **+40 Mana Máx**, **+3 Essências** e evolui o **Dardo de Cristal** para **Dardo Triplo**. É o modelo de recompensa por exploração do jogo.
- **Battle Mage (Tripo3D + Mixamo)** em `public/models/battle_mage.glb`, com animações `Walk`, `Run`, `Slash1`, `CastDart`, `CastRune` e fallbacks. O manto que grudava no braço foi corrigido em código (`src/game/skinFix.ts`). **Será substituído pelo herói em código.**
- **Combate com *game feel*:** *hitstop*, *screen shake*, *knockback*, esquiva com *i-frames*, *Z-Targeting* com barras de cinema e mira flutuante.
- **Chefe Guardião da Clareira Antiga:** 3 ataques telegrafados (*Wide Cleave*, *Runic Overhead Slam* com onda de choque pulável e *Lunge Thrust*), quebra de postura e recompensa (**Relíquia da Clareira**). Já é feito 100% em código.
- **Áudio procedural (Web Audio API):** sons de golpes, cristais, selos, esquiva, lock-on, altar e fanfarra do baú.

### Estrutura do código

- `src/main.ts`: loop principal, controles e integração da partida
- `src/game/world.ts`: terreno, ruínas, iluminação, colisões e pontos de exploração (será substituído pelo kit de peças + arquivos de fase)
- `src/game/textures.ts`: texturas pintadas geradas em código, `PALETTE` oficial e filtro do modo retrô
- `src/game/player.ts`: Battle Mage, física, animações e ações de combate
- `src/game/spells.ts`: magias, projéteis teleguiados, Selo Rúnico, ondas de choque e partículas
- `src/game/enemy.ts`: Sentinela de Cristal e chefe Guardião (feitos em código)
- `src/game/camera.ts`: câmera em terceira pessoa, Z-Targeting, *hitstop* e *screen shake*
- `src/game/hud.ts` + `src/styles/hud.css`: interface de fantasia
- `src/game/audio.ts`: efeitos sonoros sintetizados
- `src/game/assetLoader.ts`: carregador `.glb` e leitor de marcadores do Blender (protótipo antigo, veja [docs/BLENDER_PIPELINE.md](docs/BLENDER_PIPELINE.md))
- `src/game/skinFix.ts`: corrige os pesos do Mixamo que prendiam o manto nos braços (protótipo antigo)
- `src/game/toy/`: **novo padrão de personagens em código**: `hero.ts` (montagem do herói), `poses.ts` (poses e animações por quadros-chave), `cape.ts` (capa com física de mola), `toyTextures.ts` (rosto com expressões, túnica, espiral)
- `src/heroPreview.ts` + `hero-preview.html`: página de prévia do herói

### Debug de pose

Abra o jogo com `?debug` na URL do protótipo (ex.: `http://localhost:5173/prototipo.html?debug`) e, no console do navegador:

- `__mage.clips()` lista as animações; `__mage.pose('Slash1', 0.4)` congela o clip em 40%
- `__mage.view(90, 2.6, 1.2)` câmera fixa em volta do personagem (graus: 0 frente, 90 lado, 180 costas; distância; altura)
- `__mage.clothFix(false)` mostra os pesos originais (antes da correção do manto); `true` volta a correção
- `__mage.hideHud()` esconde a HUD; `__mage.free()` solta a pose e a câmera

### Pendências do protótipo antigo

Ficam registradas, mas perdem prioridade com o novo escopo (o personagem e o mundo serão refeitos em código):

- [x] ~~Faixa lateral do casaco/manto presa no braço no ataque e no **Selo Rúnico**~~: corrigido em `src/game/skinFix.ts`
- [ ] Trocar `Fishing Cast.fbx` por uma animação limpa de conjuração (`Magic Spell Casting`)
- [ ] Animações reais de `Idle`, `Jump`, `Dodge` e `Death` e variações `Slash2` / `Slash3`
- [ ] Reposicionar/estender a **Torre Antiga** distante para não parecer flutuando atrás do arco/pilares

---

## Ideias

- Caminho da espada e do grimório
