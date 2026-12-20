// Conector do Claude (MCP): descoberta, registro, login com PKCE, tokens, ferramentas e links de arquivo. Só dados sintéticos em pasta temporária.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'passagem-mcp-'))
const pin = crypto.randomBytes(12).toString('hex')
async function start() {
  const l = net.createServer(); await new Promise(r => l.listen(0, '127.0.0.1', r)); const port = l.address().port; await new Promise(r => l.close(r))
  const env = { ...process.env, NODE_ENV: 'test', ADMIN_PIN: pin, PORT: String(port), PUBLIC_ORIGIN: `http://127.0.0.1:${port}`, DATA_DIR: DATA, MAX_FILE_MB: '8', MAX_ROOM_MB: '20', MAX_TOTAL_MB: '30', MIN_FREE_MB: '0', UPLOAD_CHUNK_MB: '1' }
  const server = spawn(process.execPath, ['server/index.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] })
  await Promise.race([new Promise((ok, no) => { server.stdout.once('data', ok); server.once('exit', c => no(new Error('Servidor encerrou: ' + c))) }), delay(10000, undefined, { ref: false }).then(() => { throw new Error('Servidor não iniciou') })])
  return { base: `http://127.0.0.1:${port}`, stop: () => new Promise(r => { server.once('exit', r); server.kill() }) }
}
let s = await start()
const get = (u, o = {}) => fetch(s.base + u, { redirect: 'manual', ...o })
const post = (u, data, h = {}) => get(u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(data) })
const formPost = (u, data, h = {}) => get(u, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: s.base, ...h }, body: new URLSearchParams(data) })
const challenge = v => crypto.createHash('sha256').update(v).digest('base64url')
const qs = loc => Object.fromEntries(new URL(loc).searchParams)
try {
  // descoberta: sem token é 401 com o endereço dos metadados; os metadados apontam para o próprio servidor
  let r = await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' })
  assert.equal(r.status, 401); assert.equal(r.headers.get('www-authenticate'), `Bearer resource_metadata="${s.base}/.well-known/oauth-protected-resource/mcp"`)
  assert.equal((await (await get('/.well-known/oauth-protected-resource/mcp')).json()).resource, s.base + '/mcp')
  const meta = await (await get('/.well-known/oauth-authorization-server')).json()
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256']); assert.equal(meta.registration_endpoint, s.base + '/oauth/register'); assert.equal(meta.issuer, s.base)
  assert.equal((await get('/mcp')).status, 405)
  // registro: só o retorno do Claude ou do próprio computador
  for (const bad of [['http://evil.example/cb'], ['https://evil.example/cb'], ['javascript:alert(1)'], [], ['https://claude.ai/api/mcp/auth_callback#x']]) assert.equal((await post('/oauth/register', { redirect_uris: bad })).status, 400, JSON.stringify(bad))
  r = await post('/oauth/register', { client_name: 'Claude', redirect_uris: ['http://localhost/callback', 'https://claude.ai/api/mcp/auth_callback'] })
  assert.equal(r.status, 201); const reg = await r.json(); assert.equal(reg.token_endpoint_auth_method, 'none')
  const cid = reg.client_id, verifier = crypto.randomBytes(48).toString('base64url')
  const ask = { client_id: cid, redirect_uri: 'http://localhost:3118/callback', state: 'xyz', code_challenge: challenge(verifier), code_challenge_method: 'S256', response_type: 'code' }
  // tela de login: avisa para onde volta, libera só esse destino no form-action e nunca mostra a senha
  r = await get('/oauth/authorize?' + new URLSearchParams(ask)); const html = await r.text()
  assert.equal(r.status, 200); assert.match(html, /Permitir/); assert.ok(!html.includes(pin)); assert.match(r.headers.get('content-security-policy'), /form-action 'self' http:\/\/localhost:3118/)
  assert.equal(r.headers.get('referrer-policy'), 'same-origin', 'com no-referrer o navegador manda "Origin: null" no formulário e o guard() recusa (visto no navegador de verdade)')
  assert.equal((await get('/oauth/authorize?' + new URLSearchParams({ ...ask, redirect_uri: 'https://evil.example/cb' }))).status, 400, 'destino não registrado nunca recebe redirecionamento')
  assert.equal((await get('/oauth/authorize?' + new URLSearchParams({ ...ask, client_id: 'nao-existe' }))).status, 400)
  r = await get('/oauth/authorize?' + new URLSearchParams({ ...ask, code_challenge: undefined })); assert.equal(r.status, 302); assert.equal(qs(r.headers.get('location')).error, 'invalid_request')
  // senha errada, cancelar, tudo certo
  r = await formPost('/oauth/authorize', { ...ask, decision: 'allow', pin: 'errada' }); assert.equal(r.status, 401); assert.equal(r.headers.get('referrer-policy'), 'same-origin'); assert.match(await r.text(), /Senha incorreta/)
  r = await formPost('/oauth/authorize', { ...ask, decision: 'deny' }); assert.equal(qs(r.headers.get('location')).error, 'access_denied'); assert.equal(qs(r.headers.get('location')).state, 'xyz')
  assert.equal((await formPost('/oauth/authorize', { ...ask, decision: 'allow', pin }, { origin: 'https://outro.site' })).status, 403, 'formulário de outro site')
  const code = async () => { const x = await formPost('/oauth/authorize', { ...ask, decision: 'allow', pin }); assert.equal(x.status, 302); const q = qs(x.headers.get('location')); assert.equal(q.state, 'xyz'); assert.equal(q.iss, s.base); assert.ok(x.headers.get('location').startsWith('http://localhost:3118/callback?')); return q.code }
  const tok = d => formPost('/oauth/token', d, {}).then(async x => ({ status: x.status, body: await x.json() }))
  const grant = { grant_type: 'authorization_code', client_id: cid, redirect_uri: ask.redirect_uri }
  let c = await code()
  assert.equal((await tok({ ...grant, code: c, code_verifier: crypto.randomBytes(48).toString('base64url') })).body.error, 'invalid_grant', 'verificador errado')
  assert.equal((await tok({ ...grant, code: c, code_verifier: verifier })).body.error, 'invalid_grant', 'código queimado pela tentativa errada')
  c = await code(); assert.equal((await tok({ ...grant, code: c, redirect_uri: 'http://localhost:9/outro', code_verifier: verifier })).status, 400)
  c = await code(); const t1 = await tok({ ...grant, code: c, code_verifier: verifier }); assert.equal(t1.status, 200); assert.equal(t1.body.token_type, 'Bearer')
  assert.equal((await tok({ ...grant, code: c, code_verifier: verifier })).body.error, 'invalid_grant', 'código serve uma vez')
  const stored = fs.readFileSync(path.join(DATA, '.security', 'mcp.json'), 'utf8'); assert.ok(!stored.includes(t1.body.access_token) && !stored.includes(t1.body.refresh_token), 'só o resumo dos tokens vai ao disco')
  // ferramentas
  const auth = t => ({ authorization: 'Bearer ' + t })
  const rpc = (m, p, token = t1.body.access_token) => post('/mcp', { jsonrpc: '2.0', id: 1, method: m, ...(p ? { params: p } : {}) }, auth(token)).then(x => x.json())
  assert.equal((await rpc('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18')
  assert.equal((await post('/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' }, auth(t1.body.access_token))).status, 202)
  const names = (await rpc('tools/list')).result.tools.map(t => t.name); assert.equal(new Set(names).size, names.length); assert.ok(names.length >= 10 && names.every(n => n.length <= 64))
  // painéis (MCP Apps): capacidade, ligação das ferramentas, recursos ui:// sem rede nem segredo
  assert.deepEqual((await rpc('initialize', { protocolVersion: '2025-06-18' })).result.capabilities.resources, {})
  const listed0 = (await rpc('tools/list')).result.tools, uiOf = n => listed0.find(t => t.name === n)._meta?.ui?.resourceUri
  assert.equal(uiOf('passagem_criar_sala'), 'ui://passagem/sala-v1'); assert.equal(uiOf('passagem_ver_sala'), 'ui://passagem/sala-v1'); assert.equal(uiOf('passagem_minhas_salas'), 'ui://passagem/status-v1'); assert.equal(uiOf('passagem_ler_texto'), undefined)
  const res = (await rpc('resources/list')).result.resources; assert.deepEqual(res.map(r => r.uri).sort(), ['ui://passagem/sala-v1', 'ui://passagem/status-v1']); assert.ok(res.every(r => r.mimeType === 'text/html;profile=mcp-app'))
  for (const uri of ['ui://passagem/sala-v1', 'ui://passagem/status-v1']) {
    const c = (await rpc('resources/read', { uri })).result.contents[0]
    assert.equal(c.mimeType, 'text/html;profile=mcp-app'); assert.ok(c.text.length < 150000 && !/<script[^>]+src=|https?:\/\/(?!www\.w3\.org)[^"'\s]*\.js|fetch\(|XMLHttpRequest|WebSocket/.test(c.text), uri + ': sem script externo nem rede')
    assert.ok(!c.text.includes(pin) && !c.text.includes(t1.body.access_token) && !c.text.includes('__'), uri + ': montado, sem senha nem token')
    assert.equal(c._meta.ui.csp.connectDomains, undefined, 'o painel não acessa rede')
  }
  assert.equal((await rpc('resources/read', { uri: 'ui://passagem/outro' })).error.code, -32002)
  const tool = async (n, a = {}) => { const x = (await rpc('tools/call', { name: n, arguments: a })).result; return { erro: !!x.isError, texto: x.content[0].text, json: x.isError ? null : x.content[0].type === 'text' ? JSON.parse(x.content[0].text) : null, x } }
  assert.equal((await tool('passagem_ver_sala')).json.itens.length, 0)
  const txt = await tool('passagem_enviar_texto', { texto: 'olá do Claude' }); assert.ok(!txt.erro)
  assert.equal((await tool('passagem_ler_texto', { item: txt.json.enviado.id })).json.texto, 'olá do Claude')
  assert.ok((await tool('passagem_enviar_texto', { texto: '   ' })).erro)
  const created = await tool('passagem_criar_sala'), room = created.json; assert.match(room.codigo6, /^\d{6}$/); assert.ok(room.link.startsWith(s.base + '/'))
  const sc = created.x.structuredContent; assert.equal(room.__painel, undefined, 'dados do painel fora do texto')
  assert.equal(sc.painel, 'sala'); assert.equal(sc.sala.pin, room.codigo6); assert.equal(sc.sala.link, room.link); assert.ok(sc.sala.expiraEm > Date.now()); assert.deepEqual(sc.atualizar, { ferramenta: 'passagem_ver_sala', argumentos: { sala: room.codigo6 } })
  const priv = (await tool('passagem_ver_sala')).x.structuredContent; assert.equal(priv.sala.privada, true); assert.equal(priv.sala.pin, null); assert.equal(priv.sala.link, null)
  assert.equal(priv.itens[0].chars, 'olá do Claude'.length); assert.ok(!JSON.stringify(priv).includes('olá do Claude'), 'o texto não vai ao painel')
  assert.ok((await tool('passagem_ver_sala', { sala: room.codigo6 })).json.link.endsWith(room.link.split('/').pop()), 'achar a sala pelo número')
  assert.ok((await tool('passagem_ver_sala', { sala: room.link })).json, 'achar a sala pelo link')
  assert.ok((await tool('passagem_ver_sala', { sala: '000000' })).erro && (await tool('passagem_ver_sala', { sala: 'abc' })).erro)
  // sala de OUTRA pessoa (qualquer visitante cria sala sem senha): o Claude não a enumera, só entra se receber o código ou o link
  const guestRoom = (await (await get('/api/rooms', { method: 'POST', headers: { 'x-passagem-client': '1' } })).json())
  const listed = (await tool('passagem_minhas_salas')).json
  assert.ok(listed.criadas_pelo_claude.some(x => x.codigo6 === room.codigo6), 'lista a sala que ele criou')
  assert.ok(!JSON.stringify(listed).includes(guestRoom.pin) && !JSON.stringify(listed).includes(guestRoom.code), 'não lista sala de terceiros')
  const st = (await tool('passagem_minhas_salas')).x.structuredContent; assert.equal(st.painel, 'status'); assert.ok(st.salas.some(x => x.pin === room.codigo6)); assert.equal(st.privada.itens, 1)
  assert.ok(!JSON.stringify(st).includes(room.link.split('/').pop()) && !JSON.stringify(st).includes(guestRoom.pin), 'status sem o código longo e sem sala de terceiros')
  assert.ok(!(await tool('passagem_ver_sala', { sala: guestRoom.pin })).erro, 'mas entra nela quando recebe o código de 6 números')
  // arquivo pequeno por base64 (passa de uma parte de 1 MB do teste) e leitura de volta
  const big = crypto.randomBytes(1572864)
  const up = await tool('passagem_enviar_arquivo_pequeno', { sala: room.codigo6, nome: 'dados.bin', conteudo_base64: big.toString('base64') }); assert.ok(!up.erro, up.texto)
  const fileId = up.json.enviado.id
  const dl = await tool('passagem_baixar_arquivo', { sala: room.codigo6, item: fileId }); assert.match(dl.json.baixar_com, /curl/)
  const url = /"(http[^"]+)"/.exec(dl.json.baixar_com)[1]; let f = await fetch(url); assert.equal(f.status, 200)
  assert.ok(Buffer.from(await f.arrayBuffer()).equals(big), 'o arquivo volta idêntico')
  // botão Baixar do painel da sala: ferramenta só do painel, link novo por clique, arquivo idêntico, e id só nos arquivos
  const tl = (await rpc('tools/list')).result.tools
  assert.deepEqual(tl.find(t => t.name === 'passagem_link_download')._meta.ui.visibility, ['app'], 'o botão chama uma ferramenta que só o painel usa')
  const pan = (await rpc('tools/call', { name: 'passagem_ver_sala', arguments: { sala: room.codigo6 } })).result.structuredContent
  assert.ok(pan.itens.some(i => i.kind === 'file' && i.id === fileId && i.name === 'dados.bin'), 'o painel recebe o id dos arquivos')
  assert.ok(pan.itens.filter(i => i.kind === 'text').every(i => !('id' in i)), 'textos não levam id')
  const ld = await tool('passagem_link_download', { sala: room.codigo6, item: fileId }); assert.ok(!ld.erro, ld.texto)
  assert.equal(ld.x.structuredContent.nome, 'dados.bin'); assert.equal(ld.x.structuredContent.bytes, big.length)
  const cf = await fetch(ld.json.url); assert.equal(cf.status, 200); assert.equal(cf.headers.get('access-control-allow-origin'), '*'); assert.ok(Buffer.from(await cf.arrayBuffer()).equals(big), 'o link do botão entrega o arquivo idêntico')
  assert.ok((await tool('passagem_link_download', { sala: room.codigo6, item: 'a'.repeat(32) })).erro, 'item inexistente')
  assert.ok((await tool('passagem_link_download', { sala: '000000', item: fileId })).erro, 'sala errada')
  // texto pequeno volta embutido
  const note = await tool('passagem_enviar_arquivo_pequeno', { sala: room.codigo6, nome: 'nota.md', conteudo_base64: Buffer.from('# oi').toString('base64') })
  assert.equal((await tool('passagem_baixar_arquivo', { sala: room.codigo6, item: note.json.enviado.id })).json.texto, '# oi')
  // envio pelo link temporário: exige o tamanho exato e vale uma vez
  const bytes = crypto.randomBytes(2621440), prep = await tool('passagem_preparar_envio', { sala: room.codigo6, nome: 'grande.bin', bytes: bytes.length })
  const put = /"(http[^"]+)"/.exec(prep.json.enviar_com)[1]
  assert.equal((await fetch(put, { method: 'PUT', body: bytes.subarray(1) })).status, 400, 'tamanho diferente')
  f = await fetch(put, { method: 'PUT', body: bytes }); assert.equal(f.status, 201, await f.clone().text()); const stored2 = await f.json(); assert.equal(stored2.bytes, bytes.length)
  assert.equal((await fetch(put, { method: 'PUT', body: bytes })).status, 404, 'o link vale um envio')
  f = await fetch(s.base + '/api/' + room.link.split('/').pop() + '/file/' + stored2.id); assert.ok(Buffer.from(await f.arrayBuffer()).equals(bytes), 'envio por link chegou inteiro')
  assert.equal((await fetch(s.base + '/mcp/files/' + 'a'.repeat(32))).status, 404)
  assert.ok((await tool('passagem_preparar_envio', { sala: room.codigo6, nome: 'x', bytes: 99 * 1048576 })).erro, 'acima do limite por arquivo')
  // apagar e encerrar
  assert.ok(!(await tool('passagem_apagar_item', { sala: room.codigo6, item: fileId })).erro); assert.ok((await tool('passagem_apagar_item', { sala: room.codigo6, item: fileId })).erro)
  assert.ok((await tool('passagem_encerrar_sala', { sala: '1' })).erro, 'a privada não se encerra')
  assert.ok(!(await tool('passagem_encerrar_sala', { sala: room.codigo6 })).erro); assert.ok((await tool('passagem_ver_sala', { sala: room.link })).erro)
  // renovação troca os dois tokens; o de renovação velho morre; sobrevive ao reinício
  const t2 = await tok({ grant_type: 'refresh_token', client_id: cid, refresh_token: t1.body.refresh_token }); assert.equal(t2.status, 200)
  assert.equal((await tok({ grant_type: 'refresh_token', client_id: cid, refresh_token: t1.body.refresh_token })).body.error, 'invalid_grant')
  assert.equal((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, auth(t1.body.access_token))).status, 401)
  await s.stop(); s = await start()
  assert.equal((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, auth(t2.body.access_token))).status, 200, 'conexão sobrevive ao reinício')
  // revogar derruba a conexão
  assert.equal((await formPost('/oauth/revoke', { token: t2.body.refresh_token })).status, 200)
  assert.equal((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, auth(t2.body.access_token))).status, 401)
  // senha errada demais trava o login normal também (mesmo limite)
  for (let i = 0; i < 5; i++) await formPost('/oauth/authorize', { ...ask, decision: 'allow', pin: 'errada' })
  assert.equal((await formPost('/oauth/authorize', { ...ask, decision: 'allow', pin })).status, 429); assert.equal((await post('/api/login', { pin })).status, 429)
  const audit = fs.readFileSync(path.join(DATA, '.security', 'audit.jsonl'), 'utf8'); assert.ok(!audit.includes(pin) && !audit.includes(t2.body.access_token))
  console.log('OK: conector do Claude (descoberta, registro, login com PKCE, tokens, ferramentas, links de arquivo, revogação).')
} finally { await s.stop(); fs.rmSync(DATA, { recursive: true, force: true }) }
