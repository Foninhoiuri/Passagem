// Streaming: o arquivo vai do navegador de quem oferece direto para o download de quem clicou. Nada toca o disco e
// só um pedaço pequeno passa pela memória: o próximo só é lido quando o anterior saiu. Tudo aqui some ao reiniciar.
import crypto from 'node:crypto'
import { once } from 'node:events'
import { error } from './security.js'
import { alive, holds, safeName } from './storage.js'
const MAX_ROOM = 20, MAX_ALL = 200, MAX_PULLS = 3, MAX_PULLS_ALL = 30, CHUNK = 8 * 1048576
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
const full = s => s.limit > 0 && s.delivered >= s.limit
function finish(s) { if (ended.size > 2000) ended.clear(); ended.add(s.id); drop(s) }
function drop(s) { streams.delete(s.id); wake(s); for (const p of s.pulls.values()) p.res.destroy() }
export function openStream(c, data) {
  const name = safeName(typeof data.name === 'string' ? data.name.slice(0, 500) : '').trim()
  if (!name || !Number.isSafeInteger(data.size) || data.size < 1) throw error(400, 'Nome ou tamanho de arquivo inválido.')
  const thumb = data.thumb || ''
  if (thumb && (typeof thumb !== 'string' || thumb.length > 60000 || !/^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(thumb))) throw error(400, 'Miniatura inválida.')
  if (of(c).length >= MAX_ROOM || streams.size >= MAX_ALL) throw error(409, 'Há streamings demais abertos. Encerre algum para continuar.')
  const id = crypto.randomBytes(16).toString('hex'), key = crypto.randomBytes(24).toString('hex'), now = Date.now()
  streams.set(id, { id, room: c, key: sha(key), name, size: data.size, thumb, at: now, seen: now, pulls: new Map(), waiters: [], delivered: 0, limit: 0, endAt: 0 })
  return { id, key }
}
export const listStreams = c => of(c).sort((a, b) => b.at - a.at).map(s => ({ id: s.id, name: s.name, size: s.size, thumb: s.thumb, at: s.at, delivered: s.delivered, limit: s.limit, ending: full(s), online: Date.now() - s.seen < GONE_MS / 2, pulls: [...s.pulls.values()].map(p => ({ progress: p.offset / s.size * 100 })) }))
/** Fechar depois de quantos downloads completos. 0: só quando quem oferece encerrar. */
export function setLimit(req, c, id, data) {
  const s = owner(req, c, id)
  if (!Number.isSafeInteger(data.limit) || data.limit < 0 || data.limit > 999) throw error(400, 'Escolha de 1 a 999 downloads, ou sem limite.')
  s.limit = data.limit; s.endAt = full(s) ? Date.now() + END_MS : 0
  return { limit: s.limit, delivered: s.delivered }
}
export function closeStream(req, c, id) { drop(owner(req, c, id)) }
/** Quem oferece espera aqui por alguém que tenha clicado em baixar. */
export async function nextPulls(req, res, c, id, known) {
  const s = owner(req, c, id), fresh = () => [...s.pulls.values()].filter(p => !known.includes(p.id))
  if (!fresh().length) await new Promise(resolve => { const t = setTimeout(done, 15000); function done() { clearTimeout(t); s.waiters = s.waiters.filter(w => w !== done); resolve() } s.waiters.push(done); res.on('close', done) })
  find(c, id)
  s.seen = Date.now()
  return { pulls: fresh().map(p => ({ id: p.id, offset: p.offset, end: p.end })) }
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
      if (!p.res.write(chunk)) { const stop = new AbortController(); await Promise.race([once(p.res, 'drain', { signal: stop.signal }), once(p.res, 'close', { signal: stop.signal })]).finally(() => stop.abort()); p.last = s.seen = Date.now() }
    }
  } catch (e) {
    // Lê o resto antes de responder: cortar a conexão aqui esconderia o motivo de quem envia.
    if (e.status) { req.resume(); throw e }
    // A conexão de quem envia caiu no meio: o que já saiu conta, e ele retoma dali.
    throw error(400, 'A conexão foi interrompida.')
  } finally { p.busy = false }
  const done = p.offset > p.end
  if (done) {
    s.pulls.delete(p.id)
    // Só conta quando a resposta saiu inteira e levou o fim do arquivo: pedaço do meio não é um download.
    p.res.once('finish', () => { if (p.end !== s.size - 1) return; s.delivered++; if (full(s)) s.endAt = Date.now() + END_MS })
    p.res.end()
  }
  return { offset: p.offset, done }
}
/** Onde cada download está, para quem oferece retomar depois de uma queda. */
export function pullState(req, c, id, pullId) { const p = owner(req, c, id).pulls.get(pullId); if (!p) throw error(410, 'O download foi interrompido.'); if (p.busy) throw error(409, 'Parte ainda em andamento.'); return { offset: p.offset } }
export function pull(req, res, c, id) {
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
  // No limite, só entra quem está retomando o que já começou: o fim pode ter se perdido no caminho.
  if (full(s) && status !== 206) throw error(410, 'Este streaming já chegou ao número de downloads escolhido.')
  if (req.method === 'HEAD') { res.writeHead(status, headers); return res.end() }
  if (s.limit && status !== 206 && s.delivered + s.pulls.size >= s.limit) { res.setHeader('Retry-After', '30'); throw error(429, 'Este arquivo já está passando para o último download permitido.') }
  if (s.pulls.size >= MAX_PULLS || [...streams.values()].reduce((n, x) => n + x.pulls.size, 0) >= MAX_PULLS_ALL) { res.setHeader('Retry-After', '30'); throw error(429, 'Este arquivo já está sendo passado para outras pessoas. Tente em instantes.') }
  const p = { id: crypto.randomBytes(12).toString('hex'), res, offset: start, end, last: Date.now(), busy: false }
  res.writeHead(status, headers); res.flushHeaders()
  s.pulls.set(p.id, p); res.on('close', () => s.pulls.delete(p.id))
  wake(s)
}
setInterval(() => {
  const now = Date.now()
  for (const s of streams.values()) {
    if (!alive(s.room)) { drop(s); continue }
    if (s.endAt && s.pulls.size) s.endAt = now + END_MS
    if (s.endAt && now > s.endAt) { finish(s); continue }
    for (const p of s.pulls.values()) if (now - p.last > STALL_MS && !p.busy) p.res.destroy()
    if (now - s.seen > GONE_MS && ![...s.pulls.values()].some(p => p.busy)) drop(s)
  }
}, 2000).unref()
