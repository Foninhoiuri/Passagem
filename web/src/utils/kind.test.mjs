// node web/src/utils/kind.test.mjs (Node 24 lê o .ts direto)
import assert from 'node:assert/strict'
import { roomCode } from './room-code.ts'
import { cerca, fileKind, linkOf, pieces, textKind } from './kind.ts'
const t = s => textKind(s).label, f = (n, s = 10) => { const k = fileKind(n, s); return k.media + ':' + k.label }
for (const [s, want] of [
  ['lista de compras\npão, leite', 'TXT'], ['Oi, tudo bem? Vamos às 10h.', 'TXT'], ['# Título\n\ntexto', 'MD'], ['com **negrito**', 'MD'], ['- a\n- b', 'MD'],
  ['import os\n\ndef main():\n    pass', 'PY'], ['# comentário\nfrom x import y', 'PY'], ['{"a": 1}', 'JSON'], ['[nota] lembrar', 'TXT'], ['<!doctype html><p>', 'HTML'],
  ['SELECT * FROM t', 'SQL'], ['const a = 1', 'JS'], ['const a: number = 1', 'TS'], ['Get-ChildItem C:\\', 'PS1'], ['npm run build', 'SH'], ['.a { color: red; }', 'CSS'],
  ['```powershell\nls\n```', 'PS1'], ['```plaintext\noi\n```', 'TXT'], ['```js\na\n```\ntexto', 'MD'], ['https://exemplo.com/x', 'LINK'], ['select um item da lista', 'TXT'],
]) assert.equal(t(s), want, s)
assert.equal(t(JSON.stringify(Array.from({ length: 900 }, (_, i) => ({ id: i })))), 'JSON')
// Texto hostil ou enorme nunca pode travar a tela.
for (const bad of ['.a {' + ' color: red;'.repeat(40), '.a { .b { c: d; } ' + 'x: y; '.repeat(60), 'a '.repeat(5e5), '\n'.repeat(1e6), ' '.repeat(1e6), '`'.repeat(1e6), '```\n'.repeat(2e5), 'def f(' + '('.repeat(1e5), 'select ' + 'x '.repeat(3e5), '|'.repeat(1e6), '- a\n'.repeat(2e5), '['.repeat(1e6), '**'.repeat(5e5), 'a{'.repeat(3e5), 'https://' + 'a'.repeat(1e6) + ' b']) { const t0 = performance.now(); textKind(bad); const ms = performance.now() - t0; assert.ok(ms < 60, `${bad.slice(0, 12)} levou ${ms.toFixed(0)} ms`) }
assert.equal(textKind('```python\nx = 1\n```').body, 'x = 1')
for (const [n, want, s] of [['a.py', 'code:PY'], ['a.TXT', 'text:TXT'], ['a.md', 'markdown:MD'], ['a.pdf', 'pdf:PDF'], ['f.HEIC', 'image:HEIC'], ['z.zip', 'zip:ZIP'], ['sem', 'other:ARQ'], ['v.mp4', 'video:MP4', 9e9], ['a.mp3', 'audio:MP3'], ['t.csv', 'table:CSV'], ['d.docx', 'doc:DOCX'], ['p.xlsx', 'sheet:XLSX'], ['s.pptx', 'slides:PPTX'], ['x.constructor', 'other:CONST'], ['g.pdf', 'other:PDF', 60 * 1048576]]) assert.equal(f(n, s), want, n)
for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://', 'http://a b', 'ftp://x.com', 'file:///c:/x']) assert.equal(linkOf(bad), '', bad)
assert.equal(textKind('www.exemplo.com/a').media, 'link'); assert.equal(textKind('www.exemplo.com/a').body, 'https://www.exemplo.com/a')
assert.deepEqual(pieces('veja https://a.com/x, ok').map(p => p.href || p.text), ['veja ', 'https://a.com/x', ', ok'])
assert.equal(cerca('a'), '```'); assert.equal(cerca('x ````` y').length, 6); assert.ok(cerca('` a'.repeat(1e5)).length === 3)
const H = 'sync.iia.api.br', long = 'A'.repeat(32)
for (const [v, want] of [['684805', '684805'], [' 684 805\n', '684805'], ['684 805\nDigite em sync.iia.api.br', '684805'], ['684\u00a0805', '684805'], ['Código: 684-805', '684805'], [H + '/684805', '684805'], [`https://${H}/${long}`, long], [`Entra aqui: https://${H}/684805 !`, '684805'], ['6848051', ''], ['https://outro.com/684805', ''], ['ligue 684 805 hoje', ''], [`https://${H}/instalar.html`, '']]) assert.equal(roomCode(v, H), want, v)
console.log('kind: ok')
