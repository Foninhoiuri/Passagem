// Streaming: integridade, retomada, retorno de quem caiu, ritmo (memória) e permissões. Dados sintéticos.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'passagem-stream-')), l = net.createServer()
await new Promise(r => l.listen(0, '127.0.0.1', r)); const port = l.address().port; await new Promise(r => l.close(r))
const B = `http://127.0.0.1:${port}`
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, NODE_ENV: 'test', ADMIN_PIN: crypto.randomBytes(8).toString('hex'), PORT: String(port), PUBLIC_ORIGIN: B, DATA_DIR: DATA, MAX_FILE_MB: '2', MAX_ROOM_MB: '3', MIN_FREE_MB: '0', STREAM_GONE_SECONDS: '6', STREAM_STALL_SECONDS: '4', STREAM_END_SECONDS: '3' }, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise(r => server.stdout.once('data', r))
const H = { 'x-passagem-client': '1' }, J = { ...H, 'content-type': 'application/json' }
const req = (u, o = {}) => fetch(B + u, { ...o, headers: { ...H, ...o.headers } })
const SIZE = 64 * 1048576 + 12345, data = crypto.randomBytes(SIZE), sha = b => crypto.createHash('sha256').update(b).digest('hex')
try {
  const { code } = await (await req('/api/rooms', { method: 'POST' })).json(), R = `/api/${code}`
  const room = await (await req(R)).json(); assert.equal(room.maxNow, 2 * 1048576, 'limite dinâmico: por arquivo')
  await req(R + '/text', { method: 'POST', headers: J, body: JSON.stringify({ text: 'x'.repeat(1000000) }) }); await req(R + '/text', { method: 'POST', headers: J, body: JSON.stringify({ text: 'x'.repeat(1000000) }) })
  assert.equal((await (await req(R)).json()).maxNow, 3 * 1048576 - 2000000, 'limite dinâmico: o que resta na sala')
  for (const bad of [{ name: '', size: 1 }, { name: 'a', size: 0 }, { name: 'a', size: 1.5 }, { name: 'a', size: 5, thumb: 'data:image/svg+xml;base64,AAAA' }, { name: 'a', size: 5, extra: 1 }]) assert.equal((await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify(bad) })).status, 400)
  const s = await (await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'vídeo grande.iso', size: SIZE }) })).json(), S = `${R}/streams/${s.id}`, K = { 'x-stream-key': s.key }
  const listed = (await (await req(R)).json()).streams; assert.equal(listed[0].name, 'vídeo grande.iso'); assert.equal(JSON.stringify(listed).includes(s.key), false, 'chave nunca sai na lista')
  assert.equal((await req(S + '/next')).status, 403); assert.equal((await req(S, { method: 'DELETE' })).status, 403)
  const other = (await (await req('/api/rooms', { method: 'POST' })).json()).code; assert.equal((await req(`/api/${other}/streams/${s.id}/file`)).status, 404, 'só na própria sala')
  // Quem oferece: laço simples, com uma queda de conexão no meio de um pedaço.
  let running = true, breakAt = 3, patches = 0; const known = []
  async function serve(id, offset, end) {
    for (;;) {
      const chunk = data.subarray(offset, Math.min(offset + 3 * 1048576, end + 1)); patches++
      if (patches === breakAt) {
        await new Promise(done => { const r = http.request(B + `${S}/pulls/${id}`, { method: 'PATCH', headers: { ...H, ...K, 'content-type': 'application/octet-stream', 'upload-offset': offset, 'content-length': chunk.length } }); r.on('error', done); r.write(chunk.subarray(0, 700000)); setTimeout(() => r.destroy(), 150) })
        for (;;) { await delay(60); const st = await req(`${S}/pulls/${id}`, { headers: K }); if (st.status === 409) continue; offset = (await st.json()).offset; break }
        continue
      }
      const r = await req(`${S}/pulls/${id}`, { method: 'PATCH', headers: { ...K, 'content-type': 'application/octet-stream', 'upload-offset': String(offset) }, body: chunk })
      if (r.status === 410) return 'parou'
      assert.equal(r.status, 200, await r.clone().text()); const j = await r.json(); offset = j.offset; if (j.done) return 'fim'
    }
  }
  const loop = (async () => { while (running) { const r = await req(`${S}/next?known=${known.join(',')}`, { headers: K }); if (!r.ok) return; for (const p of (await r.json()).pulls) { known.push(p.id); void serve(p.id, p.offset, p.end) } } })()
  // Download inteiro
  let r = await req(S + '/file'); assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition'), /attachment/); assert.equal(r.headers.get('content-length'), String(SIZE))
  assert.equal(sha(Buffer.from(await r.arrayBuffer())), sha(data), 'íntegro mesmo com queda no meio')
  // Retomada por faixa e dois ao mesmo tempo
  const from = 40 * 1048576 + 7
  const [a, b] = await Promise.all([req(S + '/file', { headers: { range: `bytes=${from}-` } }), req(S + '/file', { headers: { range: 'bytes=100-5000099' } })])
  assert.equal(a.status, 206); assert.equal(b.status, 206); const [ab, bb] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()])
  assert.equal(sha(Buffer.from(ab)), sha(data.subarray(from))); assert.equal(sha(Buffer.from(bb)), sha(data.subarray(100, 5000100)))
  assert.equal((await req(S + '/file', { headers: { range: `bytes=${SIZE}-` } })).status, 416); assert.equal((await req(S + '/file', { headers: { range: 'bytes=5-9', 'if-range': '"outro"' } })).status === 200, true, 'If-Range diferente recomeça'); await delay(50)
  // Ritmo: quem baixa parado segura quem envia, e a memória não cresce com o arquivo.
  const before = patches
  await new Promise(done => { const g = http.get(B + S + '/file', res => { res.pause(); setTimeout(() => { g.destroy(); done() }, 2500) }); g.on('error', () => {}) })
  assert.ok(patches - before < 12, 'sem leitor, o envio espera: ' + (patches - before))
  await delay(400)
  // Nada foi para o disco
  const bytes = fs.readdirSync(path.join(DATA, code), { recursive: true }).reduce((n, f) => { const p = path.join(DATA, code, f); return n + (fs.statSync(p).isFile() ? fs.statSync(p).size : 0) }, 0); assert.ok(bytes < 2100000, 'streaming não grava: ' + bytes)
  // Sala só com streaming não fecha; posição errada é recusada
  for (const it of (await (await req(R)).json()).items) await req(`${R}/item/${it.id}`, { method: 'DELETE' })
  assert.equal((await req(R)).status, 200, 'sala com streaming aberto continua')
  // Limite de downloads: pedaço do meio não conta, o fim conta, e quem retoma ainda é atendido na folga
  const N = 300000, lim = await (await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'l.bin', size: N }) })).json(), L = `${R}/streams/${lim.id}`, LK = { 'x-stream-key': lim.key }
  const set = (limit, k = LK) => req(L, { method: 'PATCH', headers: { ...J, ...k }, body: JSON.stringify({ limit }) })
  assert.equal((await set(2, {})).status, 403); for (const bad of [-1, 1.5, 1000, '2', null]) assert.equal((await set(bad)).status, 400); assert.equal((await set(2)).status, 200)
  let on = true; const seen = []
  const feeder = (async () => { for (;;) { const r = await req(`${L}/next?known=${seen.join(',')}`, { headers: LK }); if (!r.ok) return r.status; for (const p of (await r.json()).pulls) { seen.push(p.id); await req(`${L}/pulls/${p.id}`, { method: 'PATCH', headers: { ...LK, 'content-type': 'application/octet-stream', 'upload-offset': String(p.offset) }, body: data.subarray(p.offset, p.end + 1) }) } if (!on) return 0 } })()
  const info = async () => (await (await req(R)).json()).streams.find(x => x.id === lim.id)
  await (await req(L + '/file', { headers: { range: 'bytes=0-999' } })).arrayBuffer(); await delay(60); assert.equal((await info()).delivered, 0, 'pedaço do meio não conta')
  assert.equal((await (await req(L + '/file')).arrayBuffer()).byteLength, N); await delay(60); assert.equal((await info()).delivered, 1); assert.equal((await info()).ending, false)
  await (await req(L + '/file')).arrayBuffer(); await delay(60); assert.equal((await info()).ending, true)
  assert.equal((await req(L + '/file')).status, 410, 'limite recusa download novo')
  const tail = await req(L + '/file', { headers: { range: `bytes=${N - 500}-` } }); assert.equal(tail.status, 206); assert.equal(sha(Buffer.from(await tail.arrayBuffer())), sha(data.subarray(N - 500, N)), 'retomar o fim ainda funciona na folga')
  assert.equal(await Promise.race([feeder, delay(20000).then(() => 'demorou')]), 410, 'quem oferece sabe que acabou e não reabre'); on = false
  assert.equal(await info(), undefined); assert.ok([404, 410].includes((await req(L + '/file')).status))
  // Quem oferece some: download parado é derrubado e o cartão sai
  running = false; await delay(100)
  const left = await (await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'b.bin', size: 1000 }) })).json()
  const hang = req(`${R}/streams/${left.id}/file`).then(x => x.arrayBuffer()).then(() => 'veio', () => 'caiu'); assert.equal(await hang, 'caiu', 'parado é derrubado')
  await delay(6500); r = await req(R); assert.ok(r.status === 404 || !(await r.json()).streams.some(x => x.id === left.id), 'cartão órfão sai')
  console.log('streams: ok')
} finally { server.kill(); fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 5 }) }
process.exit(0)
