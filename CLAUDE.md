# Passagem

Servidor Node nativo em `server/`, Sharp para miniaturas, frontend React/Vite em `web/`. Leia README.md e docs/seguranca-2026-10-16.md antes de alterar autenticação, armazenamento ou publicação.

- Nunca versionar `.env`, PIN, credenciais, dados enviados ou backups. Segredos somente nas variáveis da stack.
- Início `/` público: qualquer pessoa cria sala compartilhada sem senha (limite ROOMS_PER_HOUR por origem, MAX_ROOMS global). Sala privada permanente em `/1`, com senha. Links compartilhados concedem leitura, envio e exclusão.
- Expiração é por item, não por atividade da sala. Remover sala compartilhada somente vazia e sem transferências pendentes.
- Downloads de originais sempre como attachment; previews somente miniaturas raster geradas pelo servidor.
- Não fazer push ou deploy sem pedido do usuário. Nunca force push.
- Produção usa Cloudflare Tunnel e rede Docker proxy, não Tailscale Funnel. Preservar as demais rotas do tunnel.
- Executar testes/build e preservar backup restaurável antes de publicar.

<!-- kit-web -->
## Kit Web: como se faz interface neste projeto

Antes de qualquer tela, leia `.claude/kitweb/DIRECAO.md` e siga as etapas na ordem; `python .claude/kitweb/kitweb.py estado` diz onde
o projeto está. Identidade, direção de arte e o símbolo animado fazem parte do método: não espere ninguém pedir. Reutilize antes de
criar (`kitweb.py buscar`). Conte o caminho: o que entendeu e o que vem, e uma linha ao fechar cada etapa. Código pelo Ponytail.
Skills em `.claude/skills`: impeccable (direção e revisão), ponytail (código), ux-heuristics.
<!-- /kit-web -->
