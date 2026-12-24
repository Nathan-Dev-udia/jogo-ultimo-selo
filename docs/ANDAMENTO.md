# Andamento do projeto

> Retrato de **24/12/2026**. Atualize ao fechar cada etapa. O roteiro completo fica no [README](../README.md).

## Onde estamos

A primeira fatia jogável está quase completa. A região **Clareira das Ruínas** roda em `/fase.html`, toda em código. O protótipo antigo continua em `/`, sem nada apagado.

O trabalho da região nova (fase, monstros, magias e impacto) está no git, na `main` (única branch do projeto).

### Pronto
- Câmera alta, kit de peças e fase montada por arquivo de dados
- Herói com esquiva e mira no mouse
- Golem de Cristal e Guardião do Santuário (chefe opcional)
- Barra de 4 magias, duas delas escondidas na fase
- Espada sem custo, com 3 níveis evoluídos no Altar
- Impacto: animações, rastro, partículas, sons, objetos quebráveis e folhagem que reage
- Segredos: 2 magias, Dardo Triplo e a Relíquia do chefe

## Próximas etapas, na ordem sugerida
1. **Save:** magias, nível da espada, Essências, baús abertos e regiões liberadas. Hoje recarregar a página perde tudo.
2. **Mapa de viagem** com 2 ou 3 regiões, sendo uma travada.
3. **Fechar a premissa** em [HISTORIA.md](HISTORIA.md), antes de desenhar a segunda região.
4. **Sistema de cutscenes** e uma abertura curta com o herói acordando.
5. **Segunda região** completa, já com a história.
6. **Teste visual automático** por screenshot.

## Pendências
- **Nathan testar jogando:** sons, fluidez no PC, peso dos golpes, distância da esquiva e dificuldade do Guardião. O robô de teste venceu 6 de 8 lutas, quase sempre com pouca vida.
- Em janela estreita (cerca de 900 px), a caixa de controles encosta na barra de magias.
- A praça da Clareira ainda está mais plana e vazia que a arte conceitual.

## Decisões do Nathan
- A ideia do tempo invertido vira a história oficial?
- Quando remover o protótipo antigo (modelo do Tripo, animações do Mixamo, arquivos do Blender)?
