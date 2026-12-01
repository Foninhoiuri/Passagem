# Identidade do Passagem

**Significado:** duas telas abertas uma para a outra e uma seta em cada sentido: o que entra num lado sai no outro.
A geometria é a marca C aprovada por Igor em 16/10/2026, sem alteração. Colchetes e setas são partes separadas e animáveis.

Componente: web/src/components/Portal.tsx

## Paleta

- Noite `#0d0b16`: fundo, a escuridão entre as telas.
- Painel `#171425`: superfícies.
- Violeta `#7f56d9`: a marca e o que se toca.
- Lilás `#bda4ff`: a marca sobre o escuro.
- Faísca `#5ef2c0`: **só** quando há ligação ou chegada.
- Texto `#f5f2ff` e texto de apoio `#b9b1d0`.

## Símbolo na interface

| Estado | O que o símbolo faz | Dado que ele mostra |
| --- | --- | --- |
| sozinho | colchetes juntos, em lilás | 1 aparelho na sala |
| ligado | os colchetes se abrem e o direito acende em faísca | 2 ou mais aparelhos |
| enviando | a seta de ida preenche da esquerda para a direita; ao terminar bate e um brilho a atravessa | porcentagem do envio; item entregue |
| chegou | a seta de volta bate, o brilho a atravessa e ela fica acesa por 2 s | item novo de outro aparelho |
| esperando | as duas setas correm em laço no lugar do spinner | pedido em andamento |
| soltar | os colchetes se abrem ao máximo | arquivo sobre a janela |
| tocado | no hover os colchetes se abrem, as setas batem e o símbolo cresce um pouco | nenhum: é resposta ao gesto |
