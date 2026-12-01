// Streaming: o arquivo vai do navegador de quem oferece direto para o download de quem clicou. Nada toca o disco e
// só um pedaço pequeno passa pela memória: o próximo só é lido quando o anterior saiu. Tudo aqui some ao reiniciar.
import crypto from 'node:crypto'
import { once } from 'node:events'
import sharp from 'sharp'
import { clientKey, error } from './security.js'
import { alive, holds, safeName } from './storage.js'
import { withPreviewSlot } from './thumbnails.js'
const MAX_ROOM = 20, MAX_ALL = 200, MAX_PULLS = 3, MAX_PULLS_ALL = 30, MAX_PULLS_CLIENT = 4, MAX_PULLS_EACH = 2, MAX_CLIENT = 40, MAX_CLAIMS = 500, CHUNK = 8 * 1048576
const GONE_MS = Number(process.env.STREAM_GONE_SECONDS || 45) * 1000 // sem notícia de quem oferece
const STALL_MS = Number(process.env.STREAM_STALL_SECONDS || 60) * 1000 // download parado esperando dados
if (![GONE_MS, STALL_MS].every(n => Number.isFinite(n) && n > 0)) throw new Error('Tempos de streaming inválidos.')
const END_MS = Number(process.env.STREAM_END_SECONDS || 90) * 1000 // depois do último download, espera quem ainda precise retomar o fim
const streams = new Map()
const ended = new Set() // fechados pelo próprio limite: quem oferecia não deve reabrir
const of = c => [...streams.values()].filter(s => s.room === c)
holds.add(c => of(c).length > 0)
const sha = v => crypto.createHash('sha256').update(String(v)).digest()
function find(c, id) { if (ended.has(id)) throw error(410, 'Este streaming já foi concluído.'); const s = streams.get(id); if (!s || s.room !== c) throw error(404, 'Este streaming não está mais disponível.'); return s }
function owner(req, c, id) {
  const s = find(c, id)
  if (!crypto.timingSafeEqual(s.key, sha(req.headers['x-stream-key'] || ''))) throw error(403, 'Só quem abriu o streaming pode fazer isso.')
  s.seen = Date.now(); return s
}
const wake = s => { for (const w of s.waiters.splice(0)) w() }
const goodLimit = n => Number.isSafeInteger(n) && n >= 0 && n <= 999
const full = s => s.limit > 0 && s.delivered >= s.limit
function finish(s) { if (ended.size > 2000) ended.clear(); ended.add(s.id); drop(s) }
function drop(s) { streams.delete(s.id); wake(s); for (const p of s.pulls.values()) p.res.destroy() }
const allPulls = () => [...streams.values()].flatMap(s => [...s.pulls.values()])
export async function openStream(req, c, data) {
  const name = safeName(typeof data.name === 'string' ? data.name.slice(0, 500) : '').trim()
  if (!name || !Number.isSafeInteger(data.size) || data.size < 1) throw error(400, 'Nome ou tamanho de arquivo inválido.')
  const thumb = data.thumb || ''
  if (thumb && (typeof thumb !== 'string' || thumb.length > 60000 || !/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(thumb))) throw error(400, 'Miniatura inválida.')
  const client = clientKey(req)
  const limit = data.limit ?? 0
  if (!goodLimit(limit)) throw error(400, 'Escolha de 1 a 999 downloads, ou sem limite.')
  const room = () => { if (of(c).length >= MAX_ROOM || streams.size >= MAX_ALL || [...streams.values()].filter(s => s.client === client).length >= MAX_CLIENT) throw error(409, 'Há streamings demais abertos. Encerre algum para continuar.') }
  room()
  // Regravada pequena: ninguém manda uma imagem que explode na memória de quem abre a sala.
  let picture = null
  if (thumb) try { picture = await withPreviewSlot(() => sharp(Buffer.from(thumb.slice(thumb.indexOf(',') + 1), 'base64'), { limitInputPixels: 4e6, animated: false }).resize({ width: 360, height: 360, fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).timeout({ seconds: 4 }).toBuffer()) } catch { /* Sem miniatura, o cartão mostra o ícone. */ }
  if (!alive(c)) throw error(404, 'Sala não encontrada ou expirada.')
  room()
  const id = crypto.randomBytes(16).toString('hex'), key = crypto.randomBytes(24).toString('hex'), now = Date.now()
  streams.set(id, { id, room: c, key: sha(key), name, size: data.size, picture, client, at: now, seen: now, pulls: new Map(), waiters: [], delivered: 0, limit, depth: [[0, 0]], endAt: 0, lastEnd: 0, claims: new Map() })
  return { id, key }
}
export const listStreams = c => of(c).sort((a, b) => b.at - a.at).map(s => ({ id: s.id, name: s.name, size: s.size, thumb: !!s.picture, at: s.at, delivered: s.delivered, limit: s.limit, ending: full(s), online: Date.now() - s.seen < GONE_MS / 2, pulls: [...s.pulls.values()].map(p => ({ progress: p.offset / s.size * 100 })) }))
/** Fechar depois de quantos downloads completos. 0: só quando quem oferece encerrar. */
export function setLimit(req, c, id, data) {
  const s = owner(req, c, id)
  if (!goodLimit(data.limit)) throw error(400, 'Escolha de 1 a 999 downloads, ou sem limite.')
  s.limit = data.limit; s.endAt = full(s) ? Date.now() + END_MS : 0; s.lastEnd = s.endAt ? Date.now() + 3600e3 : 0
  return { limit: s.limit, delivered: s.delivered }
}
export function streamThumb(c, id) { const s = find(c, id); if (!s.picture) throw error(404, 'Sem miniatura.'); return s.picture }
export function closeStream(req, c, id) { drop(owner(req, c, id)) }
/** Quem oferece espera aqui por alguém que tenha clicado em baixar. */
export async function nextPulls(req, res, c, id, known) {
  const s = owner(req, c, id), fresh = () => [...s.pulls.values()].filter(p => !known.includes(p.id))
  if (!fresh().length) await new Promise(resolve => { const t = setTimeout(done, Math.min(15000, GONE_MS / 3)); function done() { clearTimeout(t); s.waiters = s.waiters.filter(w => w !== done); resolve() } s.waiters.push(done); res.on('close', done) })
  find(c, id)
  s.seen = Date.now()
  return { delivered: s.delivered, pulls: fresh().map(p => ({ id: p.id, offset: p.offset, end: p.end })) }
}
/** Um pedaço: escreve no download no ritmo em que ele é consumido e só então responde. */
export async function feed(req, c, id, pullId) {
  const s = owner(req, c, id), p = s.pulls.get(pullId)
  if (!p) throw error(410, 'O download foi interrompido.')
  if (req.headers['content-type'] !== 'application/octet-stream') throw error(415, 'Formato de parte inválido.')
  const offset = Number(req.headers['upload-offset']), declared = Number(req.headers['content-length'])
  if (p.busy || !Number.isSafeInteger(offset) || offset !== p.offset) throw error(409, 'A posição do streaming mudou.')
  if (!Number.isSafeInteger(declared) || declared < 1 || declared > Math.min(CHUNK, p.end + 1 - p.offset)) throw error(413, 'Parte fora do tamanho permitido.')
  p.busy = true
  let received = 0
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      received += chunk.length
      if (received > declared) throw error(413, 'Parte fora do tamanho permitido.')
      if (p.res.destroyed) throw error(410, 'O download foi interrompido.')
      p.offset += chunk.length; p.last = s.seen = Date.now()
      if (!p.res.write(chunk)) {
        // Quem baixa parou de ler: não prende a vaga nem quem envia.
        const stop = new AbortController(), timer = setTimeout(() => p.res.destroy(), STALL_MS)
        await Promise.race([once(p.res, 'drain', { signal: stop.signal }), once(p.res, 'close', { signal: stop.signal })]).finally(() => { clearTimeout(timer); stop.abort() })
        p.last = s.seen = Date.now()
      }
    }
  } catch (e) {
    // Lê o resto antes de responder: cortar a conexão aqui esconderia o motivo de quem envia.
    if (e.status) { req.resume(); throw e }
    // A conexão de quem envia caiu no meio: o que já saiu conta, e ele retoma dali.
    throw error(400, 'A conexão foi interrompida.')
  } finally { p.busy = false }
  const done = p.offset > p.end
  if (done) {
    p.ended = true
    p.res.once('finish', () => settle(s, p))
    p.res.end()
  }
  return { offset: p.offset, done }
}
/** Onde cada download está, para quem oferece retomar depois de uma queda. */
export function pullState(req, c, id, pullId) { const p = owner(req, c, id).pulls.get(pullId); if (!p) throw error(410, 'O download foi interrompido.'); if (p.busy) throw error(409, 'Parte ainda em andamento.'); return { offset: p.offset } }
// Vagas. Cada aparelho que baixa é um download, mesmo em pedaços ou retomado: guarda as faixas que recebeu e conta uma vez,
// quando elas cobrem o arquivo inteiro. Regra única do limite: entregues + vagas ocupadas nunca passa dele. A vaga é ocupada
// enquanto há download ativo, e por END_MS depois do último avanço de verdade. Perdeu a vaga? Entra na fila como qualquer um.
const REAL = 65536 // avanço menor que isto não segura vaga
function cover(claim, from, to, size) {
  if (to <= from) return
  const total = () => claim.ranges.reduce((n, [a, b]) => n + b - a, 0), before = total()
  const list = [...claim.ranges, [from, to]].sort((a, b) => a[0] - b[0]), merged = []
  for (const [a, b] of list) { const last = merged.at(-1); if (last && a <= last[1]) last[1] = Math.max(last[1], b); else merged.push([a, b]) }
  claim.ranges = merged.slice(0, 200)
  const gain = total() - before
  if (gain >= Math.min(REAL, size / 2)) claim.hold = Date.now() + END_MS
}
// O que conta é o que saiu: s.depth guarda quantas vezes cada trecho do arquivo foi entregue, por quem quer que seja.
// Cópias entregues = quantas vezes o arquivo inteiro saiu (com 1% de tolerância). Trocar de identidade ou de pedaço não muda isso;
// dois cancelamentos no meio repetem o mesmo trecho e não somam uma cópia.
function tally(s, from, to) {
  if (to <= from) return
  const out = [], push = (at, n) => { const last = out.at(-1); if (last && last[0] === at) last[1] = n; else if (!last || last[1] !== n) out.push([at, n]) }
  s.depth.forEach(([at, n], i) => {
    const end = s.depth[i + 1]?.[0] ?? s.size, a = Math.max(at, from), b = Math.min(end, to)
    if (a >= b) return push(at, n)
    if (at < a) push(at, n)
    push(a, n + 1)
    if (b < end) push(b, n)
  })
  // Picado demais: junta vizinhos pelo maior. Erra para o lado de contar, nunca para o de deixar passar.
  s.depth = out.length <= 2000 ? out : out.filter((_, i) => i % 2 === 0).map(([at, n], i) => [at, Math.max(n, out[i * 2 + 1]?.[1] ?? n)])
  let spare = Math.min(REAL, Math.floor(s.size / 100)), copies = 0
  const parts = s.depth.map(([at, n], i) => [n, (s.depth[i + 1]?.[0] ?? s.size) - at]).sort((x, y) => x[0] - y[0])
  for (const [n, bytes] of parts) { copies = n; if ((spare -= bytes) < 0) break }
  s.delivered = Math.max(s.delivered, copies)
}
const active = (s, k) => [...s.pulls.values()].some(p => p.claim === k)
const takes = (s, k) => !k.done && (active(s, k) || Date.now() < k.hold)
function settle(s, p) {
  if (p.settled) return
  p.settled = true; s.pulls.delete(p.id)
  const k = p.claim, before = s.delivered
  // Nova busca dentro da folga de quem acabou de baixar: já foi contada.
  if (p.grace) return
  cover(k, p.start, p.offset, s.size); tally(s, p.start, p.offset)
  if (s.delivered > before) { if (full(s)) { s.endAt = Date.now() + END_MS; s.lastEnd ||= Date.now() + 3600e3 } wake(s) }
  if (k.done || !p.ended || k.ranges.length !== 1 || k.ranges[0][0] !== 0 || k.ranges[0][1] !== s.size) return
  k.done = true; k.doneAt = Date.now(); k.again = 1
}
/** Este pedido pode começar? Devolve o download a que ele pertence. */
function claimFor(req, s, start, end, device) {
  const id = /^[a-f0-9]{16}$/.test(device || '') ? device : 'x' + clientKey(req).slice(0, 24)
  const k = s.claims.get(id), busy = k && active(s, k)
  // Acabou agora há pouco: o fim pode ter se perdido no caminho. Deixa buscar de novo, sem contar outra vez.
  if (k?.done && Date.now() < k.doneAt + END_MS) {
    if (start > 0 && k.again < 6) { k.again++; return k }
    if (start === 0 && full(s) && !k.restarted) { k.restarted = true; return k }
  }
  // Limite cumprido: quem ainda está com a vaga busca o que falta, com folga para o que se perdeu no caminho, não tudo de novo.
  const again = k ? k.ranges.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, end + 1) - Math.max(a, start)), 0) : 0
  if (full(s) && again > Math.min(16 * 1048576, s.size / 4)) throw error(410, 'Este streaming já chegou ao número de downloads escolhido.')
  // Continuação de quem está com a vaga.
  if (k && takes(s, k) && (start > 0 || !busy)) { if (start === 0) k.ranges = []; return k }
  // Daqui para baixo, todos disputam a vaga do mesmo jeito.
  if (full(s)) throw error(410, 'Este streaming já chegou ao número de downloads escolhido.')
  if (s.limit && s.delivered + [...s.claims.values()].filter(x => takes(s, x)).length >= s.limit) throw Object.assign(error(429, 'Este arquivo já está passando para o último download permitido. Tente em instantes.'), { retry: 30 })
  if (k && !k.done && !busy) { if (start === 0) k.ranges = []; return k }
  if (s.claims.size >= MAX_CLAIMS) for (const [n, x] of s.claims) { if (!takes(s, x) && !active(s, x)) s.claims.delete(n); if (s.claims.size < MAX_CLAIMS) break }
  if (s.claims.size >= MAX_CLAIMS) throw error(429, 'Downloads demais neste streaming. Tente em instantes.')
  const fresh = { ranges: [], done: false, doneAt: 0, hold: 0, again: 0, restarted: false }
  // Um download em curso nunca perde o registro dele: o novo ganha um próprio.
  s.claims.set(busy ? id + '-' + crypto.randomBytes(4).toString('hex') : id, fresh)
  return fresh
}
export function pull(req, res, c, id, device) {
  const s = find(c, id)
  if (Date.now() - s.seen > GONE_MS) throw error(409, 'O aparelho que oferece este arquivo está fora do ar. Peça para abrir o Passagem nele.')
  let start = 0, end = s.size - 1, status = 200
  const etag = `"${s.id}"`
  if (req.headers.range && (!req.headers['if-range'] || req.headers['if-range'] === etag)) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    if (!m || (!m[1] && !m[2])) { res.setHeader('Content-Range', `bytes */${s.size}`); throw error(416, 'Faixa de download inválida.') }
    if (m[1]) { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), end) : end } else start = Math.max(0, s.size - Number(m[2]))
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) { res.setHeader('Content-Range', `bytes */${s.size}`); throw error(416, 'Faixa de download inválida.') }
    status = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${s.size}`)
  }
  const headers = { 'Content-Type': 'application/octet-stream', 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', ETag: etag, 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(s.name), 'X-Accel-Buffering': 'no' }
  if (req.method === 'HEAD') { res.writeHead(status, headers); return res.end() }
  const client = clientKey(req), all = allPulls()
  if (s.pulls.size >= MAX_PULLS || all.length >= MAX_PULLS_ALL || all.filter(p => p.client === client).length >= MAX_PULLS_CLIENT || [...s.pulls.values()].filter(p => p.client === client).length >= MAX_PULLS_EACH) { res.setHeader('Retry-After', '30'); throw error(429, 'Este arquivo já está sendo passado para outras pessoas. Tente em instantes.') }
  let claim
  try { claim = claimFor(req, s, start, end, device) } catch (e) { res.removeHeader('Content-Range'); if (e.retry) res.setHeader('Retry-After', String(e.retry)); throw e }
  const p = { id: crypto.randomBytes(12).toString('hex'), res, client, claim, start, offset: start, end, last: Date.now(), busy: false, ended: false, settled: false, grace: claim.done }
  res.writeHead(status, headers); res.flushHeaders()
  s.pulls.set(p.id, p); res.on('close', () => settle(s, p))
  wake(s)
}
setInterval(() => {
  const now = Date.now()
  for (const s of streams.values()) {
    if (!alive(s.room)) { drop(s); continue }
    // Espera quem ainda está terminando, mas não para sempre.
    if (s.endAt && s.pulls.size && now < s.lastEnd) s.endAt = now + END_MS
    if (s.endAt && now > s.endAt) { finish(s); continue }
    for (const p of s.pulls.values()) if (now - p.last > STALL_MS + (p.busy ? 5000 : 0)) p.res.destroy()
    // Dormiu depois de cumprir o limite: está concluído, não perdido.
    if (now - s.seen > GONE_MS) { if (full(s)) finish(s); else drop(s) }
  }
}, 2000).unref()
