# Pipeline Blender → Three.js (`.glb`)

O jogo foi preparado com [assetLoader.ts](../src/game/assetLoader.ts) usando `GLTFLoader` para você ir substituindo os placeholders por modelos feitos no Blender sem reescrever a engine.

## Onde colocar os arquivos
Coloque os modelos exportados em:
```text
public/models/
  battle_mage.glb
  guardian_boss.glb
  arena_ruinas.glb
  kit_props.glb
```

## Configurações de exportação no Blender
1. **Unidades:** `Metric` (`1m = 1 unidade` no Three.js).
2. **Orientação:** `+Y Up` (padrão do exportador glTF), personagem olhando para **`-Z`** (frente do jogo).
3. **Transformações:** antes de exportar, selecione os objetos e aplique `Ctrl + A → All Transforms` (principalmente Scale = `1, 1, 1`).
4. **Formato:** `File → Export → glTF 2.0 (.glb)`:
   - **Format:** `glTF Binary (.glb)`
   - **Include:** Marked/Selected Objects (se quiser exportar peças separadas)
   - **Transform:** `+Y Up` ativado
   - **Mesh:** `Apply Modifiers` ativado, `UVs` e `Normals` ativados
   - **Animation:** ativado (para rigs com idle, corrida, esquiva, ataques)

## Convenção de marcadores no cenário
Para usar o Blender também como **editor de mapa**, crie **Empties** (ou objetos simples) com estes prefixos de nome:

| Prefixo | Uso no jogo |
| --- | --- |
| `SPAWN_PLAYER` | Posição inicial do Battle Mage |
| `BOSS_*` | Spawn de chefe (ex.: `BOSS_GUARDIAN`) |
| `CHEST_*` | Baú interativo de recompensa (ex.: `CHEST_01`) |
| `ALTAR_*` | Altar rúnico / checkpoint (ex.: `ALTAR_01`) |
| `COLLIDER_*` | Cilindro/caixa de colisão invisível (ex.: `COLLIDER_PILLAR_01`) |

A função `extractSceneMarkers(gltf.scene)` em [assetLoader.ts](../src/game/assetLoader.ts) já lê automaticamente posição, rotação e escala de todos esses marcadores!

## Dicas de estética *Ocarina of Time 3D* (3DS)
- Prefira **texturas pintadas à mão** (cores vibrantes e pinceladas suaves) em vez de fotos realistas ruidosas.
- Mantenha silhuetas limpas e expressivas (capuz marcante, ombros/armas exagerados, arcos largos).
- Use `Emission` suave apenas em runas, cristais e olhos para destacar contra a luz dourada do cenário.
