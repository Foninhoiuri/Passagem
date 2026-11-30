# Design do Passagem

Escrito a partir do que está construído. Significado e estados do símbolo: `marca/IDENTIDADE.md`.

- **Cena:** noite violeta. Tema escuro único (`html.dark-mode`); tokens no topo de `web/src/App.css`.
- **Cores:** noite `#0d0b16`, painel `#171425`, painel-2 `#221d36`, violeta `#7f56d9` (ação principal), lilás `#bda4ff` (marca, foco, links), faísca `#5ef2c0` (só aparelho ligado ou item chegando), erro `#ff9d94`. Texto com contraste mínimo de 4,5:1.
- **Tipos:** Unbounded (títulos e código da sala), Onest (todo o resto), fontes servidas pelo próprio app.
- **Forma:** cantos 1.1rem em cartões, 1.3rem em folhas; painéis de vidro sobre o fundo vivo (opacos no toque); símbolo de vidro com halo no próprio contorno. Alvo de toque mínimo de 44 px.
- **Movimento:** o Portal é o único momento autoral. Mola `cubic-bezier(.16,1,.3,1)`; confete roxo e branco, só ao ligar aparelhos e subir de nível. Fundo: NeonGlyphs (React Bits) a 50% de opacidade, parado com movimento reduzido; solta ondas em clique, envio, chegada e ligação, e acelera durante o envio. Tudo respeita movimento reduzido.
- **Layout:** celular em uma coluna com barra fixa (Colar, arquivo, escrever). De 640 a 1023px, palco em faixa no topo. A partir de 1024px, palco fixo à esquerda e itens à direita.
- **Jogo:** nível e sequência locais ao navegador, contando itens passados.
- **Peças de terceiros:** Magic UI (MIT): confetti, border-beam, animated-list. React Bits NeonGlyphs e GradualBlur (MIT + Commons Clause: usar no app pode, vender o componente não). shadcn/ui input-otp (MIT). canvas-confetti (ISC). motion, uqr (MIT). Unbounded e Onest (OFL 1.1). Número rolante: Kit Web.
- **Itens:** um cartão (`ItemCard`) e uma prévia (`Viewer`) para todos os tipos: miniatura com etiqueta do tipo, nome, tamanho, timer circular e as mesmas ações. O tipo sai de `utils/kind.ts`.
