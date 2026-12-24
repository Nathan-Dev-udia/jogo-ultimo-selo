# Andamento do projeto

> Retrato de **24/12/2026**. Atualize ao fechar cada etapa. O roteiro completo fica no [README](../README.md).

## Onde estamos

A primeira fatia jogável ganhou o **Mapa-Mundo de Aurora** em `/` e a região **Clareira das Ruínas** expandida em `/fase.html` (com passagem secreta que revela a Ilhota do Eco no mapa), tudo em código. O protótipo antigo continua em `/prototipo.html`, sem nada apagado.

O trabalho da região nova (fase, monstros, magias e impacto) está no git, na `main` (única branch do projeto).

### Pronto
- Câmera alta, kit de peças e fase montada por arquivo de dados
- Herói com esquiva e mira no mouse
- Golem de Cristal e Guardião do Santuário (chefe opcional)
- Barra de 4 magias, duas delas escondidas na fase
- Menu do herói: magia de cada tecla e um item equipado (Broche da Espiral, Botas do Vento ou Relíquia)
- Tempo quase parado (segurar `Shift` ou o botão do meio): roda para escolher, mirar e lançar magias, ou trocar a magia de cada tecla durante a luta. Barra de 10 s
- Armadura no Guardião e no Golem Couraçado: segura os golpes até quebrar, e aí o inimigo fica atordoado
- Espada sem custo, com 3 níveis evoluídos no Altar
- Impacto: animações, rastro, partículas, sons, objetos quebráveis e folhagem que reage
- Segredos: 2 magias, Botas do Vento, Dardo Triplo e a Relíquia do chefe

## Próximas etapas, na ordem sugerida
1. **Save:** magias, nível da espada, itens, o que está equipado, Essências, baús abertos e regiões liberadas. Hoje recarregar a página perde tudo.
2. **Mapa de viagem** com 2 ou 3 regiões, sendo uma travada.
3. **Fechar a premissa** em [HISTORIA.md](HISTORIA.md), antes de desenhar a segunda região.
4. **Sistema de cutscenes** e uma abertura curta com o herói acordando.
5. **Segunda região** completa, já com a história.
6. **Teste visual automático** por screenshot.

Em paralelo, **magias novas**: lista e ordem sugerida em [MAGIAS.md](MAGIAS.md).

## Pendências
- **Nathan testar jogando:** sons, fluidez no PC, peso dos golpes, distância da esquiva e dificuldade do Guardião. Com a armadura, o robô de teste (que só usa a espada e a esquiva) derrubou o Guardião em 12 de 15 lutas, quase sempre com pouca vida. Quem usar magias e o tempo parado deve achar mais fácil.
- **Tempo parado, para sentir jogando:** se 10 s é demais ou de menos, e se a recarga (cerca de 17 s da barra vazia até cheia, mais 1,2 s por acerto de espada) está boa. Os números ficam em `FOCUS`, em `src/game/spellbook.ts`.
- **Melhoria futura:** achar itens que aumentem a barra de tempo. Se isso entrar, vale começar com menos de 10 s.
- No Windows, apertar `Shift` cinco vezes seguidas abre a pergunta das Teclas de Aderência. Segurar o botão do meio do mouse evita isso.
- Em janela estreita (cerca de 900 px), a caixa de controles encosta na barra de magias e o nome do chefe encosta no botão Menu.
- A praça da Clareira ainda está mais plana e vazia que a arte conceitual.

## Decisões do Nathan
- A ideia do tempo invertido vira a história oficial?
- Quando remover o protótipo antigo (modelo do Tripo, animações do Mixamo, arquivos do Blender)?
