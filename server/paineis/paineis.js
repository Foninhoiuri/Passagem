// Painéis do conector do Claude (extensão MCP Apps): o Claude mostra dentro da conversa um cartão com o visual do Passagem.
// Sala: QR do convite, código de 6 números, tempo restante, arquivos e textos. Status: salas criadas pelo Claude e a sala privada.
// O HTML é estático (montado uma vez); os dados chegam no structuredContent da ferramenta. O painel não acessa a rede
// (CSP sem connectDomains), escreve só por textContent e nunca recebe o conteúdo dos textos, só o número de caracteres.
// Referência: claude.com/docs/connectors/building/mcp-apps e a especificação ext-apps 2026-01-26.
import { readFileSync } from 'node:fs'
import { ORIGIN } from '../security.js'

const ler = nome => readFileSync(new URL(nome, import.meta.url), 'utf8')
export const MIME = 'text/html;profile=mcp-app'
export const URI_SALA = 'ui://passagem/sala-v1', URI_STATUS = 'ui://passagem/status-v1'
// Quais ferramentas abrem qual painel.
const LIGACOES = { passagem_criar_sala: URI_SALA, passagem_ver_sala: URI_SALA, passagem_minhas_salas: URI_STATUS }
// "passagem" = noite violeta da marca; PAINEL_VISUAL=claude segue o tema claro/escuro do Claude.
const VISUAL = process.env.PAINEL_VISUAL === 'claude' ? 'claude' : 'passagem'

function montar(arquivo) {
  const trocas = { '/*__ESTILO__*/': ler('estilo.css'), '/*__QR__*/': ler('qr.js'), '/*__PONTE__*/': ler('ponte.js'),
    '/*__COMUM__*/': ler('comum.js').replace('__ORIGEM_PASSAGEM__', ORIGIN.replace(/["\\<>]/g, '')), '__VISUAL__': VISUAL }
  let html = ler(arquivo)
  for (const [marca, valor] of Object.entries(trocas)) { if (/<\/script/i.test(valor)) throw new Error('Trecho inválido em ' + arquivo); html = html.split(marca).join(valor) }
  return html
}
const HTML = { [URI_SALA]: montar('painel-sala.html'), [URI_STATUS]: montar('painel-status.html') }
const NOMES = { [URI_SALA]: ['Passagem: sala', 'QR Code, código de acesso, tempo restante e arquivos de uma sala'], [URI_STATUS]: ['Passagem: minhas salas', 'Salas criadas pelo Claude e itens da sala privada'] }
// Sem borda do host (o cartão tem a dele); nenhum connectDomains; fonte do Claude como reserva; copiar o código de 6 números.
const META = { ui: { prefersBorder: false, csp: { resourceDomains: ['https://assets.claude.ai'] }, permissions: { clipboardWrite: {} } } }

export const capacidades = c => ({ ...c, resources: {} })
export function comPainel(t) {
  const uri = LIGACOES[t.name]
  return uri ? { ...t, _meta: { ...t._meta, ui: { resourceUri: uri }, 'ui/resourceUri': uri } } : t // a chave antiga ainda é lida por alguns clientes
}
// resources/*: devolve o result do JSON-RPC, null para recurso desconhecido, undefined se o método não é de recurso.
export function recursos(metodo, params) {
  if (metodo === 'resources/list') return { resources: Object.keys(HTML).map(uri => ({ uri, name: NOMES[uri][0], description: NOMES[uri][1], mimeType: MIME })) }
  if (metodo === 'resources/templates/list') return { resourceTemplates: [] }
  if (metodo === 'resources/read') return HTML[params?.uri] ? { contents: [{ uri: params.uri, mimeType: MIME, text: HTML[params.uri], _meta: META }] } : null
}

// Dados da sala. codigo "1" é a privada: sem código de 6 números, sem link e sem QR.
export function dadosSala({ codigo, pin = null, itens = [], expiraEm = 0, link = null, limiteSalaBytes, ttlMs, atualizar = null }) {
  const privada = codigo === '1'
  const lista = itens.map(i => ({ kind: i.kind === 'text' ? 'text' : 'file', ...(i.kind === 'text' ? {} : { id: String(i.id) }), name: i.kind === 'text' ? null : String(i.name || 'arquivo'), size: i.kind === 'text' ? 0 : Number(i.size) || 0,
    chars: i.kind === 'text' ? String(i.text || '').length : null, expiresAt: Number(i.expiresAt) || Number(i.at) + ttlMs }))
  return { painel: 'sala', agora: Date.now(), sala: { privada, pin: privada ? null : pin, link: privada ? null : link, expiraEm: expiraEm || Math.max(0, ...lista.map(i => i.expiresAt)), ttlItemHoras: ttlMs / 3600e3 },
    itens: lista, limiteSalaBytes, atualizar }
}
// Dados do status: só o código de 6 números de cada sala; o código longo (o link) não vai ao painel.
export const dadosStatus = ({ salas, privadaItens, atualizar }) => ({ painel: 'status', agora: Date.now(), servidor: { noAr: true, versao: process.env.APP_VERSION && process.env.APP_VERSION !== 'development' ? process.env.APP_VERSION : null },
  link: ORIGIN, salas: salas.map(s => ({ pin: s.pin, itens: s.itemCount, expiraEm: s.expiresAt })), privada: { itens: privadaItens }, uso: null, atualizar })
