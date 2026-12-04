import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { DATA, error, audit } from './security.js'
const MB = 1048576
function setting(name, fallback, min = 1) { const n = Number(process.env[name] || fallback); if (!Number.isFinite(n) || n < min) throw new Error(name + ' inválido.'); return n }
export const limits = { maxFileMb: setting('MAX_FILE_MB', 5120), maxRoomMb: setting('MAX_ROOM_MB', 8192), maxTotalMb: setting('MAX_TOTAL_MB', 12288), chunkSize: setting('UPLOAD_CHUNK_MB', 8) * MB }
if (limits.chunkSize > 16 * MB) throw new Error('UPLOAD_CHUNK_MB deve ser no máximo 16.')
const reserve = setting('MIN_FREE_MB', 2048, 0) * MB
export const ttlMs = setting('ROOM_TTL_HOURS', 24) * 3600e3
export const relayTtlMs = setting('RELAY_TTL_MINUTES', 60) * 60e3 // transferência direta: só trânsito, some em 1 h
const maxRooms = setting('MAX_ROOMS', 300)
const pendingTtl = setting('UPLOAD_TTL_HOURS', 6) * 3600e3
export const isRelay = c => /^relay-[a-f0-9]{32}$/.test(c || '')
export const validRoom = c => c === '1' || /^[A-Za-z0-9_-]{32}$/.test(c) || /^[a-z2-9]{8}$/.test(c) || isRelay(c)
const ttlOf = c => isRelay(c) ? relayTtlMs : ttlMs
const relayRooms = () => fs.readdirSync(DATA).filter(isRelay)
export const validId = id => /^[a-f0-9]{16}(?:[a-f0-9]{16})?$/.test(id || '')
export const roomDir = c => { if (!validRoom(c)) throw error(404, 'Sala não encontrada.'); return path.join(DATA, c) }
export function atomic(file, data) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 }); fs.renameSync(tmp, file) }
// Um processo só escreve aqui: o uso de cada sala fica em memória até algo mudar nela. Sem isto, cada envio relia todas as salas.
const usageCache = new Map()
export const touch = c => { usageCache.delete(c); const now = new Date(); fs.utimesSync(roomDir(c), now, now) }
export const alive = c => { try { return fs.statSync(roomDir(c)).isDirectory() } catch { return false } }
fs.mkdirSync(roomDir('1'), { recursive: true, mode: 0o700 })
function roomInfo(c) {
  const file = path.join(roomDir(c), '.room.json')
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') throw e; return { createdAt: fs.statSync(roomDir(c)).birthtimeMs || fs.statSync(roomDir(c)).mtimeMs, hadItems: items(c).length > 0 } }
}
function markUsed(c) { if (c !== '1') atomic(path.join(roomDir(c), '.room.json'), { ...roomInfo(c), hadItems: true }) }
export function rooms() {
  const all = fs.readdirSync(DATA).filter(c => c !== '1' && validRoom(c) && !isRelay(c) && alive(c))
  for (const c of all) cleanupRoom(c)
  return all.filter(alive).map(code => { const list = items(code); return { code, pin: roomPin(code), itemCount: list.length, expiresAt: list.length ? Math.max(...list.map(i => i.at + ttlMs)) : roomInfo(code).createdAt + ttlMs } }).sort((a,b) => b.expiresAt-a.expiresAt)
}
export function ensureRelay(c) { if (!isRelay(c)) throw error(404, 'Não encontrado.'); fs.mkdirSync(roomDir(c), { recursive: true, mode: 0o700 }) }
export function createRoom() {
  if (idDirs().length >= maxRooms) throw error(409, 'Limite de salas atingido no momento. Tente novamente mais tarde.')
  const code = crypto.randomBytes(24).toString('base64url'); fs.mkdirSync(roomDir(code), { mode: 0o700 }); const pin = freshPin(); atomic(path.join(roomDir(code), '.room.json'), { createdAt: Date.now(), hadItems: false, pin }); pins().set(pin, code); return code
}
// Código de 6 números: só serve para entrar. A sala continua protegida pelo identificador longo.
const idDirs = () => fs.readdirSync(DATA).filter(c => c !== '1' && validRoom(c) && !isRelay(c) && alive(c))
export const roomPin = c => c === '1' ? null : roomInfo(c).pin || null
let pinIndex = null
const pins = () => pinIndex ||= new Map(idDirs().map(c => [roomPin(c), c]).filter(([pin]) => pin))
function freshPin() { for (;;) { const pin = String(crypto.randomInt(100000, 1000000)); const old = pins().get(pin); if (!old || !alive(old)) return pin } }
export function roomByPin(pin) {
  const c = pins().get(pin)
  if (!c) return null
  cleanupRoom(c)
  if (alive(c)) return c
  pins().delete(pin); return null
}
export function items(c) {
  return fs.readdirSync(roomDir(c)).filter(f => /^[a-f0-9]{16}(?:[a-f0-9]{16})?\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(roomDir(c), f), 'utf8'))).map(i=>({...i,expiresAt:i.at+ttlMs})).sort((a, b) => b.at - a.at)
}
const upDir = c => path.join(roomDir(c), '.uploads')
const upMeta = (c, id) => path.join(upDir(c), id + '.json')
const part = (c, id) => path.join(upDir(c), id + '.part')
const bin = (c, id) => path.join(roomDir(c), id + '.bin')
const fileMeta = (c, id) => path.join(roomDir(c), id + '.json')
// Quem precisa da sala mesmo vazia (streaming aberto) se registra aqui.
export const holds = new Set()
export const safeName = n => {
  const v = String(n || '').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '_'), ext = /\.[^.\s]{1,12}$/.exec(v)?.[0] || ''
  // O corte não pode partir um emoji ao meio: o nome deixaria de poder ser escrito no cabeçalho do download.
  return (v.length > 200 ? v.slice(0, 200 - ext.length) + ext : v).toWellFormed()
}
const pending = c => fs.existsSync(upDir(c)) ? fs.readdirSync(upDir(c)).filter(f => /^[a-f0-9]{32}\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(upDir(c), f), 'utf8'))) : []
function usage(c) {
  const known = usageCache.get(c)
  if (known) return known
  const completed = items(c).reduce((n, i) => n + (i.kind === 'file' ? i.size : Buffer.byteLength(i.text || '')), 0)
  const uploads = pending(c)
  const result = { reserved: completed + uploads.reduce((n,u) => n + u.size, 0), remaining: uploads.reduce((n,u) => n + Math.max(0, u.size - u.offset), 0), count: items(c).length + uploads.length }
  usageCache.set(c, result); return result
}
/** Maior arquivo que esta sala aceita agora: o menor entre o limite por arquivo, a sala, o total e o disco. */
export function spaceFor(c) {
  const all = ['1', ...idDirs(), ...relayRooms()].map(usage), disk = fs.statfsSync(DATA), sum = k => all.reduce((n, u) => n + u[k], 0)
  return Math.max(0, Math.min(limits.maxFileMb * MB, limits.maxRoomMb * MB - usage(c).reserved, limits.maxTotalMb * MB - sum('reserved'), disk.bavail * disk.bsize - sum('remaining') - reserve))
}
export function capacity(c, size) {
  const current = usage(c)
  if (current.count >= 1000) throw error(409, 'Limite de itens da sala atingido. Remova itens para continuar.')
  if (current.reserved + size > limits.maxRoomMb * MB) throw error(413, 'Esta sala não tem espaço para este arquivo.')
  const all = ['1', ...idDirs(), ...relayRooms()].map(usage)
  if (all.reduce((n,u) => n + u.reserved, 0) + size > limits.maxTotalMb * MB) throw error(507, 'O armazenamento total atingiu o limite. Remova arquivos antes de enviar mais.')
  const disk = fs.statfsSync(DATA), available = disk.bavail * disk.bsize
  if (available - all.reduce((n,u) => n + u.remaining, 0) - size < reserve) throw error(507, 'Espaço livre insuficiente para enviar este arquivo com segurança.')
}
const fileName = n => { if (typeof n !== 'string' || !n.trim() || n.length > 500) throw error(400, 'Nome de arquivo inválido.'); return safeName(n) || 'arquivo' }
// Bytes já recebidos de cada envio, ao vivo (o arquivo de metadados só muda ao fim de cada parte).
const flow = new Map()
/** Envios em andamento de outros aparelhos da sala, para quem recebe ver o arquivo chegando. */
export function incoming(c, device) {
  const dir = upDir(c); if (!fs.existsSync(dir)) return []
  const now = Date.now()
  return fs.readdirSync(dir).filter(f => /^[a-f0-9]{32}\.json$/.test(f)).flatMap(f => {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), live = flow.get(m.id)
      const seen = Math.max(m.updatedAt || 0, live?.at || 0)
      if (!m.device || m.device === device || now - seen > 60000 || fs.existsSync(fileMeta(c, m.id))) return []
      return [{ id: m.id, name: m.name, size: m.size, offset: Math.max(m.offset, live?.bytes || 0) }]
    } catch { return [] }
  })
}
export function startUpload(c, data, device) {
  // Qualquer tipo: o que sai daqui é sempre download (attachment, octet-stream, nosniff), nunca página.
  const name = fileName(data.name)
  if (!Number.isSafeInteger(data.size) || data.size < 0 || data.size > limits.maxFileMb * MB) throw error(413, `Máximo de ${limits.maxFileMb} MB por arquivo.`)
  capacity(c, data.size); fs.mkdirSync(upDir(c), { recursive: true, mode: 0o700 })
  const id = crypto.randomBytes(16).toString('hex'), meta = { id, name, type: data.type, size: data.size, offset: 0, updatedAt: Date.now(), device: /^[a-f0-9]{16}$/.test(device || '') ? device : undefined }
  fs.closeSync(fs.openSync(part(c, id), 'wx', 0o600)); atomic(upMeta(c, id), meta); touch(c)
  return { id, offset: 0, chunkSize: limits.chunkSize, size: data.size }
}
export function uploadState(c, id) {
  if (!validId(id)) throw error(404, 'Envio não encontrado.')
  if (fs.existsSync(fileMeta(c,id))) return { complete: true, item: JSON.parse(fs.readFileSync(fileMeta(c,id),'utf8')) }
  if (!fs.existsSync(upMeta(c,id))) throw error(404, 'Envio não encontrado ou expirado.')
  const m = JSON.parse(fs.readFileSync(upMeta(c,id), 'utf8')); return { ...m, chunkSize: limits.chunkSize }
}
const active = new Set()
function lock(c, id) { const key = c + ':' + id; if (active.has(key)) throw error(409, 'Este envio já está sendo processado. Tente novamente.'); active.add(key); return () => active.delete(key) }
export async function writeChunk(c, id, req) {
  const unlock = lock(c,id)
  try {
    if (req.headers['content-type'] !== 'application/octet-stream') throw error(415, 'Formato de parte inválido.')
    const meta = uploadState(c,id)
    if (meta.complete) return meta
    const offset = Number(req.headers['upload-offset'])
    if (!/^\d+$/.test(String(req.headers['upload-offset'] || '')) || offset !== meta.offset) throw error(409, 'A posição do envio mudou. Retome o envio para continuar.')
    const max = Math.min(limits.chunkSize, meta.size - offset), declared = Number(req.headers['content-length'])
    if (max <= 0) throw error(409, 'O arquivo já foi recebido. Finalize o envio.')
    if (!Number.isSafeInteger(declared) || declared <= 0 || declared > max) throw error(413, 'Parte do arquivo acima do limite permitido.')
    const disk = fs.statfsSync(DATA); if (disk.bavail * disk.bsize < reserve + declared) throw error(507, 'Espaço livre insuficiente.')
    fs.truncateSync(part(c,id), offset)
    let bytes = 0
    const cap = new Transform({ transform(chunk, _e, done) { bytes += chunk.length; flow.set(id, { bytes: offset + bytes, at: Date.now() }); done(bytes > declared ? error(413, 'Parte do arquivo acima do limite.') : null, chunk) } })
    try { await pipeline(req, cap, fs.createWriteStream(part(c,id), { flags: 'r+', start: offset })) }
    catch (e) { if (fs.existsSync(part(c,id))) fs.truncateSync(part(c,id), offset); throw e.status ? e : error(400, 'A conexão foi interrompida. Retome o envio.') }
    if (bytes !== declared) { fs.truncateSync(part(c,id), offset); throw error(400, 'Parte incompleta. Retome o envio.') }
    meta.offset += bytes; meta.updatedAt = Date.now(); delete meta.chunkSize; flow.delete(id)
    atomic(upMeta(c,id),meta); touch(c)
    return { id, offset: meta.offset, size: meta.size, chunkSize: limits.chunkSize }
  } finally { unlock() }
}
export function finishUpload(c,id) {
  const unlock = lock(c,id)
  try {
    const meta = uploadState(c,id); if (meta.complete) return meta.item
    if (meta.offset !== meta.size) throw error(409, 'O envio ainda não terminou.')
    const source = fs.existsSync(part(c,id)) ? part(c,id) : bin(c,id)
    if (!fs.existsSync(source) || fs.statSync(source).size !== meta.size) throw error(409, 'Arquivo incompleto. Retome o envio.')
    if (source !== bin(c,id)) fs.renameSync(source,bin(c,id))
    const item = { id, kind: 'file', name: meta.name, size: meta.size, at: Date.now() }
    usageCache.delete(c); atomic(fileMeta(c,id),item); markUsed(c); fs.rmSync(upMeta(c,id), { force: true }); touch(c); return item
  } finally { unlock() }
}
export function cancelUpload(c,id) { if (!validId(id)) throw error(404,'Envio não encontrado.'); const unlock = lock(c,id); try { fs.rmSync(part(c,id),{force:true});fs.rmSync(upMeta(c,id),{force:true});touch(c) } finally { unlock() } }
export function getFile(c,id) { if (!validId(id) || !fs.existsSync(fileMeta(c,id))) throw error(404,'Arquivo não encontrado.');const item=JSON.parse(fs.readFileSync(fileMeta(c,id),'utf8'));if(item.kind!=='file'||!fs.existsSync(bin(c,id)))throw error(404,'Arquivo não encontrado.');return {item,file:bin(c,id)} }
export function removeItem(c,id) {
  if (!validId(id) || !fs.existsSync(fileMeta(c,id))) throw error(404,'Item não encontrado.')
  markUsed(c)
  fs.rmSync(bin(c,id),{force:true}); fs.rmSync(path.join(roomDir(c),'.thumb-'+id+'.webp'),{force:true}); fs.rmSync(fileMeta(c,id)); touch(c)
  cleanupRoom(c)
  return !alive(c)
}
export function addText(c,text) {
  if(typeof text!=='string'||!text.trim())throw error(400,'Texto vazio.')
  capacity(c,Buffer.byteLength(text))
  const item={id:crypto.randomBytes(16).toString('hex'),kind:'text',text,at:Date.now()}
  usageCache.delete(c);atomic(fileMeta(c,item.id),item);markUsed(c);touch(c);return item
}
export function closeRoom(c) { if(c==='1')throw error(400,'A sala privada não pode ser encerrada.');if([...active].some(key=>key.startsWith(c+':')))throw error(409,'Aguarde o envio em andamento antes de encerrar a sala.');usageCache.delete(c);fs.rmSync(roomDir(c),{recursive:true,force:true}) }
export function cleanupRoom(c) {
  if(!alive(c))return
  const before=items(c), info=c==='1'?null:roomInfo(c)
  if(before.length && info && !info.hadItems)markUsed(c)
  for(const it of before)if(Date.now()-it.at>=ttlOf(c)){
    usageCache.delete(c);fs.rmSync(bin(c,it.id),{force:true});fs.rmSync(path.join(roomDir(c),'.thumb-'+it.id+'.webp'),{force:true});fs.rmSync(fileMeta(c,it.id),{force:true});audit(null,'item-expire',c)
  }
  for(const m of pending(c))if(Date.now()-m.updatedAt>pendingTtl&&!active.has(c+':'+m.id)){
    cancelUpload(c,m.id);audit(null,'upload-expire',c)
  }
  if(c!=='1'&&![...holds].some(h=>h(c))&&!items(c).length&&!pending(c).length&&![...active].some(k=>k.startsWith(c+':'))){
    const info=roomInfo(c)
    if(info.hadItems||Date.now()-info.createdAt>=ttlOf(c)){usageCache.delete(c);fs.rmSync(roomDir(c),{recursive:true,force:true});audit(null,'empty-room-expire',c)}
  }
}
export function cleanup() { for(const c of fs.readdirSync(DATA).filter(validRoom))cleanupRoom(c) }
// Só vídeo e áudio, para tocar na página: nada aqui é executável.
export const PLAYABLE = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac' }
export function sendFile(req,res,c,id,play=false) {
  const {item,file}=getFile(c,id);const size=fs.statSync(file).size
  let start=0,end=size-1,status=200
  if(req.headers.range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    if(!m||(!m[1]&&!m[2])){res.setHeader('Content-Range',`bytes */${size}`);throw error(416,'Faixa de download inválida.')}
    if(m[1]){start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1}else{start=Math.max(0,size-Number(m[2]))}
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start){res.setHeader('Content-Range',`bytes */${size}`);throw error(416,'Faixa de download inválida.')}
    status=206;res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`)
  }
  const name=safeName(item.name)||'arquivo', kindOf=name.split('.').pop().toLowerCase(),type=play&&Object.hasOwn(PLAYABLE,kindOf)&&PLAYABLE[kindOf]
  if(play&&!type)throw error(415,'Este arquivo não toca na página.')
  res.writeHead(status,{'Content-Type':type||'application/octet-stream','Content-Length':size===0?0:end-start+1,'Accept-Ranges':'bytes','Content-Disposition':(type?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(name)})
  if(req.method==='HEAD'||size===0)return res.end()
  const stream=fs.createReadStream(file,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res)
}
