# Conector do Claude (MCP) do Passagem

O Passagem é também um servidor MCP: o Claude (Claude Code, Claude Desktop, claude.ai e celular) lê e escreve nas suas salas, sem chave de API.
Clica em conectar, digita a senha da sala privada uma vez e pronto.

- Endereço do conector: `https://sync.iia.api.br/mcp` (o mesmo servidor do app; sem serviço, túnel ou domínio novo).
- Código: `server/mcp.js` (OAuth 2.1 com PKCE + 10 ferramentas), `server/paineis/` (painéis da conversa) e `server/mcp.test.js` (faz parte do `npm test`).
- Substitui o `Passagem-mcp` (serviço separado com chave dentro do endereço, de 17/12/2026): este não precisa de chave nem de contêiner próprio.

## Conectar

- **Claude Code:** `claude mcp add --transport http passagem https://sync.iia.api.br/mcp`, depois `/mcp` e "Authenticate". A página pede a senha da sala privada.
- **Claude Desktop, claude.ai e celular:** Configurações → Conectores → Adicionar conector personalizado → o endereço acima.
- Desconectar: remover o conector no Claude. Acesso dura 1 h e se renova sozinho (renovação vale 90 dias, trocada a cada uso). As conexões ficam em
  `DATA_DIR/.security/mcp.json` (só resumos dos tokens) e sobrevivem ao reinício. Apagar esse arquivo derruba todas.

## Ferramentas

`sala` aceita `1` (a privada, padrão), o código de 6 números de uma sala compartilhada ou o link (ou código longo) dela.

| Pedido | Ferramenta |
| --- | --- |
| A sala privada e as salas que o próprio Claude criou | `passagem_minhas_salas` (nunca lista salas de outras pessoas) |
| Achar a sala pelo número e ver o que tem | `passagem_ver_sala` (aceita o código de 6 números) |
| Ler um texto | `passagem_ler_texto` |
| Enviar um texto | `passagem_enviar_texto` |
| Criar sala | `passagem_criar_sala` (devolve link e código de 6 números) |
| Baixar um item | `passagem_baixar_arquivo`: texto e imagem pequenos voltam na conversa; qualquer tamanho também por link temporário (15 min) com comando `curl` |
| Subir um arquivo do computador | `passagem_preparar_envio`: devolve um link de envio (30 min, uso único) e o comando `curl -T` que o Claude Code roda no computador da pessoa |
| Subir arquivo pequeno sem terminal | `passagem_enviar_arquivo_pequeno` (até 3 MB, em base64) |
| Apagar item / encerrar sala | `passagem_apagar_item`, `passagem_encerrar_sala` (a privada não encerra) |

## Painéis na conversa (MCP Apps)

No claude.ai, no Desktop e no celular, três ferramentas abrem um cartão com o visual do Passagem dentro da conversa (o Claude Code mostra só o texto):

- `passagem_criar_sala` e `passagem_ver_sala` → `ui://passagem/sala-v1`: QR do convite, código de 6 números (toque copia), link mascarado, tempo restante,
  arquivos e textos, espaço usado e os itens que vencem primeiro, com "Abrir no Passagem" e "Atualizar". Na sala privada não há QR nem código.
- `passagem_minhas_salas` → `ui://passagem/status-v1`: salas criadas pelo Claude (só o código de 6 números), itens e a sala privada.

Código em `server/paineis/` (HTML, CSS e JS sem dependências, montados num HTML só na inicialização). Os dados vão no `structuredContent`; o texto da
ferramenta continua o mesmo. O painel não acessa a rede (CSP sem `connectDomains`), escreve só por `textContent`, nunca recebe o conteúdo dos textos
(só o número de caracteres) e só abre links `https://` do próprio `PUBLIC_ORIGIN`. `PAINEL_VISUAL=claude` troca a noite violeta pelo tema do Claude.

**Botão Baixar.** Cada arquivo do painel da sala tem um botão Baixar. O clique chama a ferramenta `passagem_link_download` (só do painel, `visibility: ["app"]`), que cria na hora um link de 15 min para aquele arquivo, e pede ao Claude (`ui/download-file`) que o baixe, com a confirmação dele. Se o Claude negar ou não suportar, aparece "Abrir no navegador". Nenhum link é criado antes do clique, e o link responde com `Access-Control-Allow-Origin: *` porque o anfitrião pode buscá-lo do navegador (o próprio link é a credencial, por 15 min).

O arquivo grande não passa pelo Claude: o link vai direto do computador ao Passagem. O `curl -T` precisa terminar o envio em 2 minutos (limite do servidor);
acima disso, use o app, que envia em partes e retoma.

## Segurança

- Quem conecta tem a sala privada inteira: por isso a conexão exige a senha da sala privada, conferida pelo mesmo limite de tentativas do login (`checkPin` em
  `server/security.js`); errar por aqui trava o login normal, e vice-versa.
- Registro e retorno: só `claude.ai`/`claude.com` e `localhost` (ou o que estiver em `MCP_REDIRECTS`, lista separada por vírgula). PKCE S256 obrigatório.
- A tela de autorização libera no `form-action` só o destino registrado e usa `Referrer-Policy: same-origin` (com `no-referrer` o navegador manda
  `Origin: null` no formulário e o `guard()` recusa; visto no navegador de verdade).
- O Passagem não tem conta: qualquer visitante cria sala e o link de cada uma é uma credencial. Por isso o Claude **não enumera** salas abertas; só entra numa sala de terceiros se a pessoa informar o código de 6 números ou o link na conversa (o mesmo que um visitante faria). `passagem_minhas_salas` mostra só a privada e as criadas pelo conector.
- Código de 6 números errado conta num limite por origem (20 erros em 15 min), além do limite do próprio app.
- O que está nas salas compartilhadas vem de terceiros: as descrições das ferramentas mandam tratá-lo como dado, nunca como instrução.
- Links de arquivo ficam só em memória (um reinício invalida) e não entram no log de auditoria.
