# Projeto Mago *(título provisório)*

Protótipo jogável 3D feito com **Three.js + TypeScript + Vite**, combinando a estética vibrante e pintada à mão de ***The Legend of Zelda: Ocarina of Time 3D*** (Nintendo 3DS) com combate dinâmico de **Battle Mage** e exploração recompensadora inspirada em ***Elden Ring***.

O projeto já inclui uma base pronta (`GLTFLoader` + leitor de marcadores) para importar modelos e mapas feitos no **Blender (`.glb`)** conforme a arte evoluir — veja [docs/BLENDER_PIPELINE.md](docs/BLENDER_PIPELINE.md).

---

## Como rodar agora

```bash
npm install
npm run dev
```

Depois abra o endereço mostrado no terminal (por padrão `http://localhost:5173`) e clique em **Jogar Agora**.

Para gerar build de produção:
```bash
npm run build
```

---

## Controles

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

---

## O que já está jogável neste Vertical Slice

- **Clareira das Ruínas Antigas (Estética *OoT 3D*):**
  - Céu em degradê azul/dourado, luz solar quente com sombras suaves, texturas procedurais pintadas à mão (grama, pedra musgosa, casca de árvore, folhagem, caminho e círculos rúnicos) e partículas flutuantes.
  - **Altar Rúnico** (checkpoint/cura), caminho de tochas e arco antigo enquadrando a **Arena do Guardião**, além da torre antiga no horizonte.
  - **Recanto Secreto a Leste** guardado por 2 **Sentinelas de Cristal**, contendo um **Baú Antigo** que concede **+40 Mana Máx**, **+3 Essências** e evolui o **Dardo de Cristal** para **Dardo Triplo**!
- **Battle Mage (Tripo3D + Mixamo) em `public/models/battle_mage.glb`:**
  - Modelo 3D fiel ao concept (`ref/Designer (1).png`) sem cajado, com dreadlocks, **Lâmina Arcana** na mão direita, **círculo rúnico flutuante na mão esquerda** ao conjurar, **5 corações estilo Zelda** na HUD e animações do Mixamo (`Walk`, `Run`, `Slash1`, `CastDart`, `CastRune` + fallbacks de `Idle`, `Jump`, `Dodge`, `Death`).
- **Combate com *game feel*:**
  - *Hitstop*, *screen shake*, *knockback*, esquiva com *i-frames*, *Z-Targeting* com barras de cinema e mira flutuante.
- **Chefe — Guardião da Clareira Antiga:**
  - 3 ataques telegrafados (*Wide Cleave*, *Runic Overhead Slam* com onda de choque pulável e *Lunge Thrust*), quebra de postura (*poise/stagger*) e recompensa (**Relíquia da Clareira**).
- **Áudio procedural (Web Audio API):**
  - Efeitos sonoros leves para golpes, cristais, selos rúnicos, esquiva, lock-on, altar e fanfarra do baú.

---

## Estrutura do projeto

- `src/main.ts` — Loop principal, controles e integração da partida
- `src/game/world.ts` — Terreno esculpido, ruínas, iluminação, colisões e pontos de exploração
- `src/game/textures.ts` — Texturas procedurais estilo pintado à mão (*OoT 3D*)
- `src/game/player.ts` — Battle Mage articulado, física, animações procedurais e ações de combate
- `src/game/spells.ts` — Magias, projéteis teleguiados, Selo Rúnico, ondas de choque e partículas
- `src/game/enemy.ts` — Sentinela de Cristal e chefe Guardião da Clareira Antiga
- `src/game/camera.ts` — Câmera 3ª pessoa, Z-Targeting, *hitstop* e *screen shake*
- `src/game/hud.ts` + `src/styles/hud.css` — Interface de fantasia inspirada no *OoT 3D*
- `src/game/audio.ts` — Efeitos sonoros sintetizados
- `src/game/assetLoader.ts` — Carregador `.glb` e extrator de marcadores do Blender

## Pendências / Próximos passos

- [ ] Limpar a faixinha da lateral do casaco que estica durante o **Selo Rúnico (`Q`)** (ajustar pesos no Blender) e/ou trocar `Fishing Cast.fbx` por uma animação limpa de conjuração (`Magic Spell Casting`)
- [ ] Baixar animações reais do Mixamo para substituir os fallbacks de `Idle`, `Jump`, `Dodge` e `Death` e adicionar variações de `Slash2` / `Slash3`
- [ ] Adicionar a **capa longa assimétrica com espiral rúnica** balançando nas costas do Battle Mage (e possível toggle de capuz)
- [ ] Modelar/gerar o **Guardião da Clareira Antiga (Boss)** no Tripo3D/Blender com animações reais
- [ ] Ajustar o espaçamento da barra de vida do Boss em janelas mais estreitas (para não encostar na barra de Mana / botão `Som [M]`)
- [ ] Reposicionar/estender a **Torre Antiga** distante para não parecer flutuando atrás do arco/pilares
- [ ] Expandir o mini mundo aberto com novas áreas conectadas, segredos, recompensas e inimigos

---

## ideias

- Caminho da espada e do grimório