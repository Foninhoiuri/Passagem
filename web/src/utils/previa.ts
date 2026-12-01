// Conteúdo de arquivos para a prévia, lido no navegador. Vem de outra pessoa: tudo tem teto e só vira texto.
import type { Kind } from './kind.ts'

/** De onde os bytes vêm: um pedaço do item da sala ou do arquivo local que está subindo. */
export type Fonte = { size: number; read: (from: number, to: number) => Promise<Uint8Array> }
export const fonteLocal = (f: Blob): Fonte => ({ size: f.size, read: async (a, b) => new Uint8Array(await f.slice(a, b).arrayBuffer()) })
export const fonteSala = (code: string, id: string, size: number): Fonte => ({
  size,
  read: async (a, b) => {
    if (b <= a) return new Uint8Array()
    const r = await fetch(`/api/${code}/file/${id}`, { headers: { Range: `bytes=${a}-${b - 1}` } })
    if (!r.ok) throw new Error('Não foi possível abrir a prévia.')
    return new Uint8Array(await r.arrayBuffer())
  },
})

type Entrada = { name: string; size: number; packed: number; method: number; at: number }
// Teto do que se descompacta por arquivo: pequeno na miniatura, que aparece sem ninguém pedir.
const MAX_DIR = 4 * 1048576, MAX_TAGS = 200_000
type Verba = { resta: number }
const ruim = () => new Error('Este arquivo não pôde ser lido. Ele pode estar danificado ou protegido.')

export async function zip(f: Fonte): Promise<Entrada[]> {
  const from = Math.max(0, f.size - 65557), tail = await f.read(from, f.size), v = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  let e = tail.length - 22
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw ruim()
  const size = v.getUint32(e + 12, true), at = v.getUint32(e + 16, true)
  if (size > MAX_DIR || at + size > f.size) throw new Error('A lista deste pacote é grande demais para a prévia.')
  const dir = at >= from ? tail.subarray(at - from, at - from + size) : await f.read(at, at + size)
  const d = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), out: Entrada[] = [], text = new TextDecoder()
  for (let p = 0; p + 46 <= dir.length && out.length < 5000 && d.getUint32(p, true) === 0x02014b50;) {
    const n = d.getUint16(p + 28, true)
    out.push({ name: text.decode(dir.subarray(p + 46, p + 46 + n)), method: d.getUint16(p + 10, true), packed: d.getUint32(p + 20, true), size: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true) })
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true)
  }
  return out
}
// Várias entradas apontando para os mesmos bytes é a receita do pacote-bomba.
function distintas(l: Entrada[]) { if (new Set(l.map(e => e.at)).size !== l.length) throw ruim(); return l }
async function abrir(f: Fonte, e: Entrada, v0: Verba): Promise<string> {
  if (e.packed > v0.resta || ![0, 8].includes(e.method)) throw ruim()
  const h = await f.read(e.at, e.at + 30), v = new DataView(h.buffer, h.byteOffset, h.byteLength)
  if (h.length < 30 || v.getUint32(0, true) !== 0x04034b50) throw ruim()
  const at = e.at + 30 + v.getUint16(26, true) + v.getUint16(28, true), raw = await f.read(at, at + e.packed)
  if (e.method === 0) { v0.resta -= raw.length; return new TextDecoder().decode(raw) }
  // Descompacta até o teto e para: um pacote-bomba não passa daqui.
  const reader = new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), text = new TextDecoder()
  let out = '', got = 0
  for (;;) { const { value, done } = await reader.read(); if (done) break; got += value.length; if (got > v0.resta) { void reader.cancel(); throw new Error('Este arquivo é grande demais para a prévia.') } out += text.decode(value, { stream: true }) }
  v0.resta -= got
  return out
}
// Percorre o XML uma vez só, em ordem. Nada de procurar dentro de cada parágrafo: aninhado, isso explode.
function anda(s: string, visita: (nome: string, el: Element, texto: () => string) => boolean | void) {
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw ruim()
  let n = 0
  for (let i = s.indexOf('<'); i >= 0; i = s.indexOf('<', i + 1)) if (++n > MAX_TAGS) throw new Error('Este arquivo é grande demais para a prévia.')
  const d = new DOMParser().parseFromString(s, 'application/xml')
  if (d.getElementsByTagName('parsererror').length) throw ruim()
  const w = d.createTreeWalker(d, NodeFilter.SHOW_ELEMENT)
  for (let e = w.nextNode() as Element | null; e; e = w.nextNode() as Element | null) {
    const el = e
    if (visita(el.localName, el, () => { let t = ''; for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 || c.nodeType === 4) t += c.nodeValue; return t }) === false) return
  }
}
/** Parágrafos (p) com o texto (t) de um documento ou slide, até o teto. */
function paragrafos(s: string, max: number) {
  let out = ''
  anda(s, (nome, _, texto) => { if (nome === 'p' || nome === 'br') out += '\n'; else if (nome === 'tab') out += '\t'; else if (nome === 't') out += texto(); return out.length < max })
  return out.slice(0, max).replace(/\n{3,}/g, '\n\n').trim()
}

export type Conteudo = { texto: string } | { linhas: string[][]; resto?: boolean } | { arquivos: { name: string; size: number }[]; total: number }
const MAX_TEXTO = 256 * 1024

export function tabela(s: string, sep: string): string[][] {
  const out: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < s.length && out.length < 300; i++) {
    const c = s[i]
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"' && !cell) q = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); out.push(row.slice(0, 40)); row = []; cell = '' }
    else cell += c
  }
  if (out.length < 300 && (cell || row.length)) out.push([...row, cell].slice(0, 40))
  return out
}
export async function conteudo(f: Fonte, kind: Kind, max = MAX_TEXTO): Promise<Conteudo> {
  if (kind.media === 'table') {
    const s = new TextDecoder().decode(await f.read(0, Math.min(f.size, max))), first = s.slice(0, 2000).split('\n')[0]
    const sep = kind.label === 'TSV' ? '\t' : [';', ',', '\t'].map(c => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0]
    return { linhas: tabela(s, sep), resto: f.size > max }
  }
  if (kind.media === 'zip') { const l = await zip(f); return { arquivos: l.filter(e => !e.name.endsWith('/')).slice(0, 1000).map(({ name, size }) => ({ name, size })), total: l.length } }
  const mini = max < 10_000, v: Verba = { resta: mini ? 256 * 1024 : 8 * 1048576 }
  if (kind.media === 'doc' && kind.label !== 'RTF') {
    const e = (await zip(f)).find(x => x.name === 'word/document.xml'); if (!e) throw ruim()
    return { texto: paragrafos(await abrir(f, e, v), max) || 'Documento sem texto.' }
  }
  if (kind.media === 'slides') {
    const num = (n: string) => Number(/(\d+)\.xml$/.exec(n)?.[1])
    const l = distintas((await zip(f)).filter(x => /^ppt\/slides\/slide\d+\.xml$/.test(x.name))).sort((a, b) => num(a.name) - num(b.name)).slice(0, mini ? 1 : 60)
    if (!l.length) throw ruim()
    let out = ''
    for (const [i, e] of l.entries()) { out += `${i ? '\n\n' : ''}Slide ${i + 1}\n` + paragrafos(await abrir(f, e, v), max); if (out.length > max) break }
    return { texto: out.slice(0, max) }
  }
  if (kind.media === 'sheet') {
    const l = await zip(f), s = l.find(x => x.name === 'xl/sharedStrings.xml'), first = l.filter(x => /^xl\/worksheets\/sheet\d+\.xml$/.test(x.name)).sort((a, b) => a.name.length - b.name.length || (a.name < b.name ? -1 : 1))[0]
    if (!first) throw ruim()
    const shared: string[] = [], linhas: string[][] = [], teto = mini ? 10 : 300
    if (s) anda(await abrir(f, s, v), (nome, _, texto) => { if (nome === 'si') shared.push(''); else if (nome === 't' && shared.length) shared[shared.length - 1] = (shared[shared.length - 1] + texto()).slice(0, 500) })
    let col = -1, tipo = '', resto = false
    anda(await abrir(f, first, v), (nome, el, texto) => {
      if (nome === 'row') { if (linhas.length >= teto) { resto = true; return false } linhas.push([]); col = -1 }
      else if (nome === 'c') { col = [...(/^[A-Z]{1,3}/.exec(el.getAttribute('r') || '')?.[0] || '')].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1; tipo = el.getAttribute('t') || '' }
      else if ((nome === 'v' || nome === 't') && linhas.length && col >= 0 && col < 40) { const x = texto().slice(0, 500), row = linhas[linhas.length - 1]; row[col] = ((tipo === 's' ? shared[Number(x)] || '' : x) + (nome === 't' ? row[col] || '' : '')).slice(0, 500) }
    })
    return { linhas: linhas.map(r => Array.from(r, x => x || '')), resto }
  }
  const s = new TextDecoder().decode(await f.read(0, Math.min(f.size, max)))
  return { texto: kind.label === 'RTF' ? s.replace(/\{\\\*[^{}]{0,2000}\}/g, '').replace(/\\par[d]?\b/g, '\n').replace(/\\'([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\[a-z]+-?\d* ?|[{}]/gi, '').trim() : s }
}

const PDF_MAX = 50 * 1048576
/** Sozinho, só desenha PDF pequeno; o resto espera o clique. */
export const PDF_MINI = 5 * 1048576
/** Desenha uma página de PDF no navegador, sem executar nada do documento. Carregado só quando preciso. */
export async function pdf(f: Fonte, page: number, width: number): Promise<{ url: string; pages: number }> {
  if (f.size > PDF_MAX) throw new Error('PDF grande demais para a prévia.')
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs')
  lib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).href
  const task = lib.getDocument({ data: await f.read(0, f.size), enableXfa: false, stopAtErrors: false, maxImageSize: 16e6, canvasMaxAreaInBytes: 64e6 })
  const prazo = setTimeout(() => void task.destroy(), 20000)
  try {
    const doc = await task.promise, p = await doc.getPage(Math.min(page, doc.numPages)), base = p.getViewport({ scale: 1 }), viewport = p.getViewport({ scale: Math.min(3, width / base.width) })
    const canvas = document.createElement('canvas'); canvas.width = Math.round(viewport.width); canvas.height = Math.round(Math.min(viewport.height, width * 4))
    const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
    await p.render({ canvas, canvasContext: ctx, viewport }).promise
    const pages = doc.numPages, blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/webp', 0.85))
    if (!blob) throw ruim()
    return { url: URL.createObjectURL(blob), pages }
  } finally { clearTimeout(prazo); void task.destroy() }
}

/** Miniatura pequena de um arquivo local, para o cartão de streaming do outro aparelho. */
export async function miniatura(file: File, kind: Kind): Promise<string> {
  let url = '', el: HTMLImageElement | HTMLVideoElement | null = null
  try {
    if (kind.media === 'pdf') url = (await pdf(fonteLocal(file), 1, 420)).url
    else if (kind.media === 'image' || kind.media === 'video') url = URL.createObjectURL(file)
    else return ''
    const load = new Promise<HTMLImageElement | HTMLVideoElement>((ok, no) => {
      setTimeout(() => no(new Error('demorou')), 6000)
      if (kind.media === 'video') { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onloadeddata = () => { v.onseeked = () => ok(v); v.currentTime = Math.min(1, (v.duration || 0) / 3) }; v.onerror = no; v.src = url }
      else { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url }
    })
    el = await load
    const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth, h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight, k = Math.min(1, 360 / Math.max(w, h))
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height)
    for (const q of [0.7, 0.45, 0.25]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 58000) return d }
    return ''
  } catch { return '' } finally { if (url) URL.revokeObjectURL(url) }
}
