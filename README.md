# Passagem

Transferência de textos, Markdown, código, comandos e arquivos entre aparelhos: https://sync.iia.api.br.

A sala `/1` é privada e permanente. Entre com a senha para acessar seus itens e criar salas compartilhadas. Os convidados entram pelo link, pelo QR ou pelo código de 6 números (que só serve para entrar, com limite de tentativas), sem senha, e podem enviar e apagar itens dessa sala. O link concede acesso: compartilhe apenas com as pessoas desejadas.

Cada item expira 24 horas após o envio, mesmo se outros itens forem adicionados. Uma sala compartilhada é removida quando fica sem itens e sem transferências pendentes. Salas novas vazias têm uma tolerância de 24 horas. A sala privada permanece vazia.

## Transferências e instalação

Qualquer tipo de arquivo. Até 5 GiB por arquivo, 8 GiB por sala e 12 GiB no total, com reserva de 2 GiB livres no disco; o que não cabe vai por streaming (`server/streams.js`): passa do navegador de quem oferece direto para o download, sem disco, enquanto a página dele estiver aberta. Envios usam partes de 8 MiB e não carregam o arquivo inteiro na memória do servidor. Após uma interrupção ou recarga, selecione novamente o mesmo arquivo para retomar; transferências pendentes expiram em seis horas. Downloads aceitam Range. Fotos compatíveis recebem miniaturas WebP; os originais são baixados como anexos.

O PWA pode ser instalado pelo navegador. Seu cache contém apenas recursos públicos de instalação e a página sem conexão; arquivos, textos e respostas das salas exigem conexão e não são armazenados pelo service worker.

## Executar

Requer Node 24. Instale as dependências na raiz e em `web` com `npm ci`. Configure as variáveis de `.env.example` sem versionar segredos. Em desenvolvimento, use `PUBLIC_ORIGIN=http://localhost:5173`, uma senha de teste e `node server/index.js`; em `web`, execute `npm run dev`. Produção exige `PUBLIC_ORIGIN` HTTPS e a rede confiável do proxy.

Validação: `npm test`, `npm --prefix web run build` e `docker build -t passagem .`. O runtime usa Sharp/libvips para miniaturas raster e heif-thumbnailer/libheif para HEIC/HEIF de iPhone. O decoder HEIC roda em processo separado, sem shell, com timeout e limites de 384 MiB de memória virtual e dez segundos de CPU via prlimit, com saída PNG reduzida convertida para WebP. Desenvolvimento macOS usa o decoder nativo. Execute também `node server/thumbnail.test.js`; o CI repete esse teste dentro da imagem Linux.

## Publicação

Imagem `ghcr.io/foninhoiuri/passagem:VERSÃO`, montada e testada pelo GitHub Actions (versão no `package.json` e no `docker-compose.yml`). Docker Compose no Portainer, volume persistente `passagem-data`, usuário sem privilégios, sistema de arquivos somente leitura, limite de memória de 512 MiB. A rede externa `proxy` precisa existir. O Cloudflare Tunnel encaminha para `http://passagem:3000`; a porta 8090 fica restrita ao loopback do host. Configure `TRUST_PROXY_CIDRS` com a rede real do tunnel. Nunca exponha diretamente uma interface que aceite cabeçalhos de proxy confiável.

`APP_VERSION` é o SHA gravado na imagem pelo CI e fica disponível em `/version`. Preserve o volume e faça backup com teste de restauração antes de atualizar. As sessões são revogadas ao reiniciar.

A API usa `/api/session`, `/api/login`, `/api/logout`, `/api/rooms` e `/api/{sala}`. As operações privadas exigem cookie de sessão e CSRF; salas compartilhadas usam códigos aleatórios. Não coloque senha no URL ou no armazenamento do navegador. Veja [a conferência de segurança](docs/seguranca-2026-10-16.md) e [a marca](brand/README.md).

## Prévia de PDF

Documentos PDF de até50MB recebem miniatura da primeira página e visualizador com navegação até1000páginas. Poppler renderiza uma página por vez em processo separado, limitado por prlimit e timeout. O navegador recebe somente WebP, sem executar o PDF no domínio. Apenas a primeira página tem cache no volume; páginas seguintes são transitórias. Excluir ou expirar o documento remove também sua miniatura. O download original continua como attachment. Teste adicional: `node server/document-preview.test.js`, repetido dentro da imagem Linux pelo CI.

Os ícones de instalação são PNG RGB opacos, incluindo os caminhos padrão Apple na raiz e uma página pública `/instalar.html`. Apenas ícones públicos podem ter cache HTTP; respostas de salas e documentos continuam no-store. A interface do instalador físico iOS precisa ser confirmada no aparelho, separadamente do teste de recursos/manifesto.

A configuração de instalação segue os apps FinCas/MeuPonto: um PNG raiz `passagem-logo.png` no apple-touch-icon, favicon PNG e manifesto sem query. O start_url `/` abre a sala privada1 pelo roteamento padrão. Ícones públicos têm ETag, Last-Modified e Range; apenas ícones e manifesto de nomes fixos aceitam leituras com Origin opaca. As APIs e a autenticação mantêm suas regras. A CSP dos recursos públicos de instalação usa default-src self como no Chamados, com script-src self e object-src none; a API mantém default-src none.

## Conector do Claude (MCP)

`/mcp`, `/oauth/*` e `/.well-known/*` deixam o Claude ler e escrever nas salas com login por clique (senha da sala privada), sem chave.
Ferramentas, conexão e segurança: [docs/conector-claude-mcp.md](docs/conector-claude-mcp.md). `MCP_REDIRECTS` (opcional) libera outros retornos de OAuth.

## Transferência direta (relay)

Rotas `/api/relay/*` para passar um arquivo de um computador a outro sem sala, sem PIN e sem interface. Cada requisição leva `Authorization: Bearer <token>`; o Passagem não guarda o token: valida com `POST` em `RELAY_VALIDATE_URL` (corpo `{"token":"..."}`; resposta 200 `{"ok":true,"sessao":"<id>"}`) e usa um hash da `sessao` como escopo, então só quem tem um token da mesma sessão lista, baixa ou apaga. Falha fechada (validador fora do ar responde 503); cache de 60 s; 5 falhas por minuto por origem. O envio usa o mesmo protocolo em partes de `/api/{sala}/uploads` (`POST /api/relay/uploads`, `PATCH /api/relay/uploads/{id}`, `POST /api/relay/uploads/{id}/complete`); `GET /api/relay/files` lista, `GET /api/relay/files/{id}` baixa com Range e `DELETE` apaga. Qualquer tipo de arquivo; some em `RELAY_TTL_MINUTES` (1 h) e a pasta de trânsito é removida quando esvazia. Sem `RELAY_VALIDATE_URL` as rotas não existem. Teste: `node server/relay.test.js`.
