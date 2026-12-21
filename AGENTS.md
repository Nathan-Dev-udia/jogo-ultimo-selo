# Orientações para agentes de IA (Antigravity, Claude, Gemini, etc.)

Este arquivo é lido automaticamente pelo Antigravity (regras de workspace). Siga-o em toda tarefa neste repositório.

## Antes de qualquer coisa

1. Leia **[docs/VISAO_E_DIRECAO.md](docs/VISAO_E_DIRECAO.md)**: proposta, tom, direção de arte e decisões técnicas. Não proponha mudar engine, câmera ou estilo sem que o Nathan peça.
2. Leia o **[README.md](README.md)**: o que roda hoje e o roteiro da primeira fatia jogável.
3. Referências visuais em **`ref/`** e **`ref/concept/`** (ficha do herói, cena de gameplay e mapa-mundo). Elas são o alvo visual.

## O projeto em uma linha

RPG de ação e exploração para todas as idades, **100% em código** (Three.js + TypeScript + Vite): mapa de viagem estilo Super Mario World, regiões exploradas com câmera alta estilo Death's Door/Tunic, personagens e monstros estilo "brinquedo" montados em código.

## Regras

### Não faça sem pedido explícito
- **Não apague** arquivos do protótipo antigo (modelo do Tripo, animações do Mixamo, arquivos do Blender, `assetLoader.ts`, `skinFix.ts`, `world.ts`). A remoção é decisão do Nathan.
- **Não adicione modelos 3D externos** (`.glb`, `.fbx`, Tripo, Mixamo, assets baixados). Personagens, monstros e cenário são gerados em código.
- **Não troque de engine** nem adicione frameworks pesados.
- **Não faça commit nem push** sem o Nathan pedir.

### Estilo visual
- Personagens e monstros: use a "fábrica" em `src/game/toy/` (formas arredondadas, proporção chibi, rosto desenhado em canvas com expressões, capa/cabelo como peças separadas). Um personagem novo deve reutilizar o mesmo padrão de `hero.ts`, não um estilo próprio.
- Cores: use a paleta oficial (`PALETTE` em `src/game/textures.ts` e as cores de `src/game/toy/hero.ts`). Dourado é reservado para recompensas.
- Tom: nada sombrio, sangrento, assustador ou realista.

### Código
- TypeScript estrito; `npx tsc --noEmit` precisa passar antes de considerar a tarefa pronta.
- Comentários e documentação em **português**.
- Conteúdo (fases, cutscenes, receitas de personagem) deve ir para **arquivos de dados**, separado da engine. Evite posicionar coisas por coordenada solta no código.
- Mantenha leve: texturas geradas em código de 128 a 512 px, uma luz com sombra, sem pós-processamento pesado.

## Verifique em imagem (obrigatório para mudanças visuais)

Editar visual sem olhar o resultado é o principal motivo de erro neste projeto. Depois de mexer em algo visual, **gere uma imagem e confira** antes de dizer que terminou:

- `npm run dev` e abra:
  - `http://localhost:5173/`: o jogo
  - `http://localhost:5173/hero-preview.html`: ficha do herói em código (frente, lado, costas, expressões, poses), no mesmo formato da ficha de `ref/concept/` para comparar
  - `http://localhost:5173/hero-preview.html?live`: herói animado (`1` parado, `2` correr, `3` golpe, `4` magia, `E` expressão, arraste para girar)
  - `http://localhost:5173/?debug`: debug de pose do protótipo antigo (veja o README)
- Compare com as imagens de `ref/concept/` e descreva as diferenças que ainda existem, sem dizer que ficou igual quando não ficou.

## Ambiente

- O Nathan usa **Windows e Linux**. Comandos e instruções devem servir aos dois.
- `node_modules/` e `dist/` não ficam no git. Depois de clonar ou puxar: `npm install`.

## Estrutura

- `src/main.ts`: loop do protótipo atual (câmera em terceira pessoa)
- `src/game/`: combate, magias, inimigos, HUD, áudio, câmera, mundo do protótipo
- `src/game/toy/`: **novo padrão de personagens** (herói em código, poses/animações, capa com física, texturas de rosto)
- `src/heroPreview.ts` + `hero-preview.html`: prévia do herói
- `docs/`: visão e direção; `ref/`: referências visuais
