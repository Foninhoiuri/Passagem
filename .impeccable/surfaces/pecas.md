# partes das telas (web/src/components/CodeInput.tsx, web/src/components/Qr.tsx, web/src/components/Composer.tsx, web/src/components/ItemCard.tsx, web/src/components/Viewer.tsx, web/src/components/Timer.tsx, web/src/components/Fundo.tsx, web/src/components/Materializar.tsx, web/src/components/StreamCard.tsx, web/src/components/Certo.tsx, web/src/components/Previa.tsx, web/src/components/ConectarClaude.tsx)

THESIS: partes que servem as telas inicio e sala; não são telas.
OWN-WORLD: noite violeta das telas, painéis por tom, etiqueta de tipo em Unbounded sobre violeta, timer em anel lilás.
STORY: digitar o código, mostrar o QR, escrever um texto.
FIRST VIEWPORT: seis casas; QR no lugar do portal; folha inferior de escrita.
DESKTOP: seis casas na coluna direita do início; QR no palco esquerdo; escrita em diálogo central.
FORM: código de 6 números, texto com tipo e linguagem, prévia única com as mesmas ações para todo item.
ESCOLHA: Portal, escolhida por Igor em 30/11/2026.
MARCA: não aparece dentro destas partes: a tela que as contém já mostra o Portal com o estado real (abrir, esperando, ligado, enviando), e um segundo símbolo repetiria o dado. O QR toma o lugar do Portal só enquanto está aberto.
PECAS:
acervo:shadcn-ui/input-otp
arquivo:web/src/components/Markdown.tsx
novo:Qr=o acervo não tem peça de QR pois as buscas qr e qrcode vieram vazias
acervo:reactbits/NeonGlyphs
novo:Timer=o circular do Magic UI só mostra porcentagem no centro e aqui é tempo restante
novo:ItemCard=mesma moldura, miniatura e rodapé para imagem, PDF, texto e qualquer arquivo
novo:Viewer=uma prévia só para todos os tipos, reaproveita as páginas de PDF do servidor
acervo:reactbits/GradualBlur
novo:Materializar=PixelImage e PixelTransition do acervo animam uma vez ao carregar e aqui o véu precisa seguir a porcentagem real
novo:StreamCard=a mesma moldura do item para um arquivo que ainda está no outro aparelho
novo:Certo=o check que se desenha, um só para código e envio
novo:ConectarClaude=o acervo não tem peça que copie um endereço para colar em outro app, e a folha de diálogo da casa já serve de moldura
novo:Previa=conteúdo de vídeo, áudio, planilha, Office e ZIP lido no navegador, sem biblioteca

HIERARQUIA:
- N1 da sala: Colar (a tarefa da sala é passar itens). O botão laranja Conectar Claude é N2, com cor própria pedida pelo dono
- N1 do painel aberto: a ação principal (Abrir no Claude Code no PC, conectores no celular)
- N2 do painel: o endereço do conector copiável e onde colar
- N3: o comando e os pré-requisitos, em Mais detalhes, recolhido
- Ação: abrir o Claude (Claude Code no PC, conectores no celular)
- Fora: como o login funciona mora em docs/conector-claude-mcp.md
