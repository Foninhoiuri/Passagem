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
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, NODE_ENV: 'test', ADMIN_PIN: crypto.randomBytes(8).toString('hex'), PORT: String(port), PUBLIC_ORIGIN: B, DATA_DIR: DATA, MAX_FILE_MB: '2', MAX_ROOM_MB: '3', MIN_FREE_MB: '0', STREAM_GONE_SECONDS: '6', STREAM_STALL_SECONDS: '4', STREAM_END_SECONDS: '9' }, stdio: ['ignore', 'pipe', 'inherit'] })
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
  assert.equal((await req(L + '/file?d=' + 'e'.repeat(16))).status, 410, 'limite recusa download novo')
  const tail = await req(L + '/file', { headers: { range: `bytes=${N - 500}-` } }); assert.equal(tail.status, 206); assert.equal(sha(Buffer.from(await tail.arrayBuffer())), sha(data.subarray(N - 500, N)), 'retomar o fim ainda funciona na folga')
  assert.equal(await Promise.race([feeder, delay(20000).then(() => 'demorou')]), 410, 'quem oferece sabe que acabou e não reabre'); on = false
  assert.equal(await info(), undefined); assert.ok([404, 410].includes((await req(L + '/file')).status))
  // Ataques ao limite (cada um reproduz um furo achado em revisão)
  async function offer(limit, size) {
    const o = await (await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'z.bin', size }) })).json(), U = `${R}/streams/${o.id}`, UK = { 'x-stream-key': o.key }, known = []
    await req(U, { method: 'PATCH', headers: { ...J, ...UK }, body: JSON.stringify({ limit }) })
    let go = true, hold = false
    void (async () => { while (go) { const r = await req(`${U}/next?known=${known.join(',')}`, { headers: UK }); if (!r.ok) return; for (const p of (await r.json()).pulls) { known.push(p.id); while (hold) await delay(20); await req(`${U}/pulls/${p.id}`, { method: 'PATCH', headers: { ...UK, 'content-type': 'application/octet-stream', 'upload-offset': String(p.offset) }, body: data.subarray(p.offset, Math.min(p.offset + 8 * 1048576, p.end + 1)) }) } } })()
    const get = (d, range) => req(`${U}/file?d=${d}`, { headers: range ? { range } : {} }), count = async () => (await (await req(R)).json()).streams.find(x => x.id === o.id)?.delivered
    return { get, count, hold: v => { hold = v }, sleep: () => { go = false }, ask: async () => (await req(`${U}/next`, { headers: UK })).status, end: async () => { go = false; await req(U, { method: 'DELETE', headers: UK }) } }
  }
  const A1 = 'a'.repeat(16), A2 = 'b'.repeat(16), A3 = 'c'.repeat(16), body = async r => (await r.arrayBuffer()).byteLength
  {
    const o = await offer(1, N)
    assert.equal(await body(await o.get(A1, 'bytes=-1')), 1); await delay(50); assert.equal(await o.count(), 0, 'um byte do fim não é download')
    assert.equal(await body(await o.get(A1, 'bytes=0-')), N); await delay(50); assert.equal(await o.count(), 1, 'faixa desde o começo conta')
    assert.equal(await body(await o.get(A1, 'bytes=0-')), N, 'resposta perdida: um recomeço na folga'); await delay(50); assert.equal(await o.count(), 1)
    for (const d of [A1, A2, A3, 'f'.repeat(16), '']) assert.equal((await o.get(d, 'bytes=0-')).status, 410, 'limite não é furado com faixa')
    assert.equal((await o.get(A2, 'bytes=5-')).status, 410, 'quem não começou não retoma'); assert.equal(await body(await o.get(A1, 'bytes=5-')), N - 5); for (let k = 0; k < 8; k++) { const r = await o.get(A1, 'bytes=1-'); if (r.status === 410) break; await body(r); assert.ok(k < 6, 'retomada depois de pronto tem teto') } await delay(50); assert.equal(await o.count(), 1, 'retomar não conta de novo'); await o.end()
  }
  {
    const o = await offer(1, N); o.hold(true)
    const first = o.get(A1, 'bytes=0-'); await delay(150)
    assert.deepEqual((await Promise.all([o.get(A2, 'bytes=0-'), o.get(A3)])).map(r => r.status), [429, 429], 'simultâneos respeitam o limite'); o.hold(false); assert.equal(await body(await first), N); await o.end()
  }
  {
    const o = await offer(2, N)
    assert.equal(await body(await o.get(A1, `bytes=0-${N / 2 - 1}`)), N / 2); await delay(50); assert.equal(await o.count(), 0)
    assert.equal(await body(await o.get(A1, `bytes=${N / 2}-`)), N / 2); await delay(50); assert.equal(await o.count(), 1, 'duas metades são um download')
    assert.equal(await body(await o.get(A1)), N); await delay(50); assert.equal(await o.count(), 2, 'baixar de novo é outro download'); await o.end()
  }
  {
    // Reserva vencida não dá direito: quem só tocou disputa a vaga como qualquer um
    const o = await offer(1, N), five = ['1', '2', '3', '4', '5'].map(x => x.repeat(16))
    for (const d of five) { assert.equal(await body(await o.get(d, 'bytes=0-0')), 1); await delay(30) }
    assert.equal(await body(await o.get(A1)), N); await delay(60); assert.equal(await o.count(), 1)
    for (const d of five) { assert.equal((await o.get(d, 'bytes=1-')).status, 410, 'tocou um byte, não retoma'); assert.equal((await o.get(d)).status, 410) }
    await o.end()
  }
  {
    // Cancelou no meio, a vaga venceu, outro baixou: retomar é recusado
    const o = await offer(1, N); assert.equal(await body(await o.get(A2, `bytes=0-${N / 2}`)), N / 2 + 1); await delay(50)
    assert.equal((await o.get(A1)).status, 429, 'vaga ainda é de quem avançou'); await delay(9300)
    assert.equal(await body(await o.get(A1)), N); await delay(50); assert.equal((await o.get(A2, `bytes=${N / 2}-`)).status, 410); assert.equal(await o.count(), 1); await o.end()
  }
  {
    // Segundo download do mesmo aparelho não apaga a vaga do primeiro
    const o = await offer(2, N); o.hold(true); const one = o.get(A1); await delay(120); const two = o.get(A1); await delay(120)
    assert.equal((await o.get(A2)).status, 429, 'duas vagas ocupadas'); o.hold(false); await body(await one); await body(await two); await delay(60); assert.equal(await o.count(), 2); assert.equal((await o.get(A3)).status, 410); await o.end()
  }
  {
    // Quem oferece dorme depois do último download: concluído (410), nunca "esquecido" (404 reabriria)
    const o = await offer(1, N), keep = await (await req('/api/rooms', { method: 'POST' })).json(); void keep
    assert.equal(await body(await o.get(A1)), N); o.sleep(); await delay(9500); assert.equal(await o.ask(), 410)
    const again = await (await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'r', size: 5, limit: 2 }) })).json(); assert.equal((await (await req(R)).json()).streams.find(x => x.id === again.id).limit, 2, 'limite já vem na abertura'); assert.equal((await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'r', size: 5, limit: -1 }) })).status, 400); await req(`${R}/streams/${again.id}`, { method: 'DELETE', headers: { 'x-stream-key': again.key } })
  }
  {
    // Rajada de aberturas não passa do teto por sala
    const burst = await Promise.all(Array.from({ length: 40 }, () => req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'q', size: 5 }) }))); assert.ok(burst.filter(r => r.status === 201).length <= 20); for (const r of burst) if (r.status === 201) { const x = await r.json(); await req(`${R}/streams/${x.id}`, { method: 'DELETE', headers: { 'x-stream-key': x.key } }) }
  }
  {
    // Pedaços com identidade nova, metades de aparelhos diferentes e quase-tudo repetido contam como a cópia que são
    const dev = () => crypto.randomBytes(8).toString('hex')
    let o = await offer(1, 1000000), got = 0, stop = 0
    for (let at = 0; at < 1000000 && !stop; at += 60000) { const r = await o.get(dev(), `bytes=${at}-${Math.min(at + 59999, 999999)}`); if (r.status === 206) got += await body(r); else stop = r.status }
    await delay(60); assert.equal(await o.count(), 1, 'pedaços com d novo contam uma cópia'); for (let k = 0; k < 4; k++) assert.equal((await o.get(dev(), 'bytes=0-59999')).status, 410); await o.end()
    o = await offer(1, N); assert.equal(await body(await o.get(dev(), `bytes=0-${N / 2 - 1}`)), N / 2); await delay(9300); assert.equal(await body(await o.get(dev(), `bytes=${N / 2}-`)), N / 2); await delay(60); assert.equal(await o.count(), 1, 'metades de dois aparelhos'); assert.equal((await o.get(dev())).status, 410); await o.end()
    o = await offer(1, N); assert.equal(await body(await o.get(A1, 'bytes=1-')), N - 1); await delay(60); assert.equal(await o.count(), 1, 'N-1 bytes é uma cópia'); assert.equal((await o.get(A1, 'bytes=1-')).status, 410); await o.end()
    o = await offer(2, N); for (let k = 0; k < 3; k++) { assert.equal(await body(await o.get(A1, `bytes=0-${N / 2 - 1}`)), N / 2); await delay(30) } assert.equal(await o.count(), 0, 'três cancelamentos em 50% não contam'); assert.equal(await body(await o.get(A1, `bytes=${N / 2}-`)), N / 2); await delay(60); assert.equal(await o.count(), 1); await o.end()
    o = await offer(0, N); for (let k = 0; k < 3; k++) { await body(await o.get(dev())); await delay(30) } assert.equal(await o.count(), 3); await o.end()
    o = await offer(1, 5); assert.equal(await body(await o.get(A1)), 5); await delay(60); assert.equal(await o.count(), 1, 'arquivo minúsculo'); await o.end()
  }
  {
    // Vagas: um endereço só não ocupa todas, e download que não lê é derrubado mesmo no meio de um pedaço
    const many = await Promise.all(Array.from({ length: 3 }, () => offer(0, SIZE))), socks = []
    const raw = U => new Promise(done => { const g = http.get(B + U, res => { res.pause(); done(res.statusCode) }); g.on('error', () => done(0)); socks.push(g) })
    const ids = (await (await req(R)).json()).streams.map(x => x.id), codes = []
    for (const i of ids) for (let k = 0; k < 2; k++) codes.push(await raw(`${R}/streams/${i}/file?d=${crypto.randomBytes(8).toString('hex')}`))
    assert.equal(codes.filter(x => x === 200).length, 4, 'vagas por endereço: ' + codes)
    await delay(11000); assert.equal((await (await req(R)).json()).streams.reduce((n, x) => n + x.pulls.length, 0), 0, 'parados são derrubados'); for (const g of socks) g.destroy(); for (const o of many) await o.end()
  }
  {
    // Miniatura: gigante é descartada, boa é servida à parte e a lista fica leve
    const sharp = (await import('sharp')).default, bomb = 'data:image/png;base64,' + (await sharp({ create: { width: 9000, height: 9000, channels: 3, background: '#111' } }).png({ compressionLevel: 9, palette: true }).toBuffer()).toString('base64'), good = 'data:image/png;base64,' + (await sharp({ create: { width: 900, height: 600, channels: 3, background: '#7f56d9' } }).png().toBuffer()).toString('base64')
    if (bomb.length < 60000) { const b = await (await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'b', size: 5, thumb: bomb }) })).json(); assert.equal((await req(`${R}/streams/${b.id}/thumb`)).status, 404); await req(`${R}/streams/${b.id}`, { method: 'DELETE', headers: { 'x-stream-key': b.key } }) }
    const g = await (await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'g', size: 5, thumb: good }) })).json(), t = await req(`${R}/streams/${g.id}/thumb`); assert.equal(t.headers.get('content-type'), 'image/webp'); assert.equal((await sharp(Buffer.from(await t.arrayBuffer())).metadata()).width, 360); assert.ok((await (await req(R)).text()).length < 5000); await req(`${R}/streams/${g.id}`, { method: 'DELETE', headers: { 'x-stream-key': g.key } })
  }
  // Quem oferece some: download parado é derrubado e o cartão sai
  running = false; await delay(100)
  const left = await (await req(R + '/streams', { method: 'POST', headers: J, body: JSON.stringify({ name: 'b.bin', size: 1000 }) })).json()
  const hang = req(`${R}/streams/${left.id}/file`).then(x => x.arrayBuffer()).then(() => 'veio', () => 'caiu'); assert.equal(await hang, 'caiu', 'parado é derrubado')
  await delay(6500); r = await req(R); assert.ok(r.status === 404 || !(await r.json()).streams.some(x => x.id === left.id), 'cartão órfão sai')
  console.log('streams: ok')
} finally { server.kill(); fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 5 }) }
process.exit(0)
