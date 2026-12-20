// ponte.js: conversa do painel com o Claude (host) pelo protocolo MCP Apps, sem SDK.
// Mensagens JSON-RPC 2.0 por postMessage com window.parent, como o PostMessageTransport do
// @modelcontextprotocol/ext-apps faz (envia com "*", aceita só o que vem de window.parent).
// Especificação: ext-apps, specification/2026-01-26/apps.mdx.

function criarPonte(info) {
  const VERSAO_PROTOCOLO = "2026-01-26";
  const pendentes = new Map();
  const ouvintes = {};
  let proximoId = 1;
  let contexto = {};

  const enviar = (msg) => window.parent.postMessage(msg, "*");

  window.addEventListener("message", (ev) => {
    if (ev.source !== window.parent) return; // só o host fala com o painel
    const m = ev.data;
    if (!m || m.jsonrpc !== "2.0") return;

    // Resposta a um pedido nosso
    if (m.id !== undefined && m.id !== null && !m.method) {
      const p = pendentes.get(m.id);
      if (!p) return;
      pendentes.delete(m.id);
      if (m.error) p.rejeitar(Object.assign(new Error(m.error.message || "Erro do host"), { codigo: m.error.code }));
      else p.resolver(m.result);
      return;
    }

    // Pedido do host para o painel
    if (m.method && m.id !== undefined && m.id !== null) {
      if (m.method === "ping" || m.method === "ui/resource-teardown") {
        if (m.method === "ui/resource-teardown" && ouvintes.desmontar) ouvintes.desmontar();
        enviar({ jsonrpc: "2.0", id: m.id, result: {} });
      } else {
        enviar({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Método não suportado: " + m.method } });
      }
      return;
    }

    // Notificação do host
    if (m.method) {
      const p = m.params || {};
      if (m.method === "ui/notifications/tool-input" && ouvintes.entrada) ouvintes.entrada(p.arguments || {});
      else if (m.method === "ui/notifications/tool-result" && ouvintes.resultado) ouvintes.resultado(p);
      else if (m.method === "ui/notifications/tool-cancelled" && ouvintes.cancelado) ouvintes.cancelado(p);
      else if (m.method === "ui/notifications/host-context-changed") {
        contexto = Object.assign({}, contexto, p);
        if (ouvintes.contexto) ouvintes.contexto(p, contexto);
      }
    }
  });

  function pedir(method, params) {
    const id = proximoId++;
    return new Promise((resolver, rejeitar) => {
      pendentes.set(id, { resolver, rejeitar });
      enviar({ jsonrpc: "2.0", id, method, params: params || {} });
    });
  }
  const avisar = (method, params) => enviar({ jsonrpc: "2.0", method, params: params || {} });

  // Mantém o host informado da altura (o card inline se ajusta ao conteúdo, sem rolagem interna).
  function vigiarTamanho() {
    let ultimo = "";
    const medir = () => {
      const el = document.documentElement;
      const largura = Math.ceil(el.getBoundingClientRect().width);
      const altura = Math.ceil(el.scrollHeight);
      const chave = largura + "x" + altura;
      if (chave === ultimo || altura === 0) return;
      ultimo = chave;
      avisar("ui/notifications/size-changed", { width: largura, height: altura });
    };
    if (typeof ResizeObserver === "function") new ResizeObserver(medir).observe(document.body);
    medir();
    return medir;
  }

  return {
    // Registre os ouvintes ANTES de conectar: o host manda tool-input e tool-result logo após o initialized.
    ao: (evento, fn) => { ouvintes[evento] = fn; },
    contexto: () => contexto,
    async conectar() {
      const r = await pedir("ui/initialize", {
        appInfo: info,
        appCapabilities: { availableDisplayModes: ["inline"] },
        protocolVersion: VERSAO_PROTOCOLO,
      });
      contexto = (r && r.hostContext) || {};
      avisar("ui/notifications/initialized", {});
      const medir = vigiarTamanho();
      return { contexto, medir };
    },
    chamarFerramenta: (nome, args) => pedir("tools/call", { name: nome, arguments: args || {} }),
    abrirLink: (url) => pedir("ui/open-link", { url }),
    // O Claude pede a confirmação da pessoa e baixa o arquivo (a moldura isolada não baixa sozinha).
    baixarArquivo: (arq) => pedir("ui/download-file", { contents: [{ type: "resource_link", uri: arq.url, name: arq.nome, mimeType: arq.tipo, size: arq.bytes }] }),
  };
}

// Aplica tema, variáveis de estilo, fontes e áreas seguras que o Claude manda no hostContext.
function aplicarContextoDoHost(ctx) {
  if (!ctx) return;
  const raiz = document.documentElement;
  if (ctx.theme) { raiz.dataset.theme = ctx.theme; raiz.style.colorScheme = ctx.theme; }
  const vars = ctx.styles && ctx.styles.variables;
  if (vars) for (const k in vars) if (vars[k] != null && k.indexOf("--") === 0) raiz.style.setProperty(k, vars[k]);
  const fontes = ctx.styles && ctx.styles.css && ctx.styles.css.fonts;
  if (fontes && !document.getElementById("fontes-host")) {
    const s = document.createElement("style");
    s.id = "fontes-host";
    s.textContent = fontes;
    document.head.appendChild(s);
  }
  const a = ctx.safeAreaInsets;
  if (a) for (const lado of ["top", "right", "bottom", "left"])
    raiz.style.setProperty("--area-" + lado, (Number(a[lado]) || 0) + "px");
}
