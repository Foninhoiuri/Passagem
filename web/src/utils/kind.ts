// Que tipo de conteúdo é este? Arquivo: pela extensão. Texto colado: pelo bloco de código ou por sinais da linguagem.
export type Media = 'image' | 'pdf' | 'video' | 'audio' | 'markdown' | 'code' | 'text' | 'table' | 'doc' | 'sheet' | 'slides' | 'zip' | 'link' | 'other'
/** label: o que aparece na etiqueta; lang: nome para o realce; body: o conteúdo sem a cerca de código. */
export type Kind = { media: Media; label: string; lang: string; body?: string }

const CODE: Record<string, string> = { py: 'python', js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json', html: 'xml', htm: 'xml', xml: 'xml', css: 'css', sql: 'sql', sh: 'bash', bash: 'bash', ps1: 'powershell', bat: 'plaintext', cmd: 'plaintext', yml: 'yaml', yaml: 'yaml', java: 'java', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', go: 'go', rs: 'rust', ini: 'ini', toml: 'ini', cfg: 'ini', conf: 'ini', properties: 'ini' }
const LABEL: Record<string, string> = { python: 'PY', javascript: 'JS', typescript: 'TS', json: 'JSON', xml: 'HTML', html: 'HTML', css: 'CSS', sql: 'SQL', bash: 'SH', powershell: 'PS1', yaml: 'YAML', plaintext: 'TXT' }
const MEDIA: Record<string, Media> = { pdf: 'pdf', md: 'markdown', csv: 'table', tsv: 'table', txt: 'text', log: 'text', rtf: 'doc', docx: 'doc', xlsx: 'sheet', pptx: 'slides', zip: 'zip', apk: 'zip', mp4: 'video', m4v: 'video', mov: 'video', webm: 'video', mp3: 'audio', wav: 'audio', m4a: 'audio', ogg: 'audio', flac: 'audio' }
for (const e of ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'tif', 'tiff', 'heic', 'heif']) MEDIA[e] = 'image'
const MAX_PREVIEW = 50 * 1048576
// Lidos aos pedaços: o tamanho do arquivo não importa.
const ANY_SIZE: Media[] = ['video', 'audio', 'zip', 'text', 'code', 'markdown', 'table']

export function fileKind(name: string, size: number): Kind {
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '', label = ext.slice(0, 5).toUpperCase() || 'ARQ'
  const media = (Object.hasOwn(MEDIA, ext) && MEDIA[ext]) || (Object.hasOwn(CODE, ext) ? 'code' : 'other')
  return { media: size > MAX_PREVIEW && !ANY_SIZE.includes(media) ? 'other' : media, label, lang: (Object.hasOwn(CODE, ext) && CODE[ext]) || 'plaintext' }
}

function sniff(t: string): string {
  if (/^\s*[[{]/.test(t)) try { JSON.parse(t); return 'json' } catch { /* Não é JSON. */ }
  if (/^\s*<(?:!doctype|html|\?xml|svg|div|head|body|section|script)\b/i.test(t)) return 'xml'
  if (/^#!.*\bpython/.test(t) || /^[ \t]*(?:def \w+\(.*\).*:|class \w+(?:\(.*\))?:|from [\w.]+ import |if __name__ ==)/m.test(t) || /^import [\w.]+(?: as \w+)?$/m.test(t)) return 'python'
  if (/^#!.*\b(?:ba)?sh\b/.test(t)) return 'bash'
  if (/^[ \t]*(?:Get|Set|New|Remove|Invoke|Write|Start|Stop|Test)-[A-Z]\w+/m.test(t) || /^[ \t]*\$(?:env:)?\w+\s*=\s/m.test(t)) return 'powershell'
  if (/^[ \t]*(?:select\s.+\sfrom\s|insert into |update \w+ set |create (?:table|index|view) |delete from |alter table )/im.test(t)) return 'sql'
  if (/^[ \t]*(?:interface \w+ ?\{|type \w+ ?= |import type )/m.test(t) || /\b(?:const|let) \w+: ?\w+/.test(t)) return 'typescript'
  if (/^[ \t]*(?:(?:export |async )*function\b.*\(|(?:const|let|var) [\w{[].*=|import .+ from ['"]|export default )/m.test(t) || /=>\s*[{(]/.test(t)) return 'javascript'
  if (/^[ \t]*[.#@]?[\w-][\w .#:,>-]{0,120}\{\s{0,40}[\w-]{1,40}[ \t]{0,8}:[^{};]{0,200}[;}]/m.test(t)) return 'css'
  if (/^\s*(?:sudo|npm|npx|git|docker|cd|curl|pip|apt(?:-get)?|ssh|yarn|pnpm|systemctl|chmod|mkdir) \S/.test(t) && t.trim().split('\n').length <= 30) return 'bash'
  return ''
}

// Só o começo decide o tipo: texto de outra pessoa nunca pode custar caro para desenhar.
const HEAD = 4096
export function textKind(text: string): Kind {
  const body = text.trim(), open = /^(`{3,})(\w{0,20})\n/.exec(body), close = open ? '\n' + open[1] : ''
  // Um bloco de código só, de ponta a ponta.
  if (open && body.length > open[0].length && body.endsWith(close) && body.indexOf(close, open[0].length - 1) === body.length - close.length) {
    const lang = open[2] || 'plaintext'
    return { media: lang === 'plaintext' ? 'text' : 'code', label: LABEL[lang] || lang.slice(0, 5).toUpperCase(), lang, body: body.slice(open[0].length, -close.length) }
  }
  const t = text.trimStart().slice(0, HEAD).trimEnd()
  if (text.length <= HEAD && linkOf(t)) return { media: 'link', label: 'LINK', lang: 'plaintext', body: linkOf(t) }
  const markdown = /^#{1,6} \S/m.test(t) && !/^#!/.test(t) || /^```/m.test(t) || /\*\*\S[^*\n]*\*\*/.test(t) || /\[[^\]\n]+\]\(https?:[^)\s]+\)/.test(t) || /^(?:[-*] |\d+\. ).+\n(?:[-*] |\d+\. )/m.test(t) || /^\|.+\|\n\|[\s:|-]+\|/m.test(t)
  const lang = sniff(t) || (text.length > HEAD && /^[{[]\s{0,40}["{[\d]/.test(t) ? 'json' : '')
  // Um comentário "# assim" também parece título: código reconhecido vence, salvo quando há cerca de código no meio.
  if (lang && !/^```/m.test(t)) return { media: 'code', label: LABEL[lang], lang, body: text }
  return markdown ? { media: 'markdown', label: 'MD', lang: 'markdown', body: text } : { media: 'text', label: 'TXT', lang: 'plaintext', body: text }
}

/** O texto inteiro é um endereço da web? Só http e https; nada de javascript: ou data:. */
export function linkOf(t: string): string {
  const v = /^https?:\/\/[^\s<>"']+$/i.test(t) ? t : /^www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s<>"']*)?$/i.test(t) ? 'https://' + t : ''
  try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '' } catch { return '' }
}
/** Texto simples com os endereços separados, para virarem links. */
export function pieces(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = []
  let at = 0
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']{1,2000}/g)) {
    const url = m[0].replace(/[.,;:!?)\]}]{1,8}$/, ''), href = linkOf(url)
    if (!href || out.length > 2000) continue
    if (m.index > at) out.push({ text: text.slice(at, m.index) })
    out.push({ text: url, href }); at = m.index + url.length
  }
  if (at < text.length) out.push({ text: text.slice(at) })
  return out
}
/** Cerca maior que qualquer sequência de crases do texto. Percorre, em vez de espalhar: o texto pode ter 256 mil. */
export function cerca(text: string): string {
  let max = 2, run = 0
  for (let i = 0; i < text.length; i++) { if (text.charCodeAt(i) === 96) { if (++run > max) max = run } else run = 0 }
  return '`'.repeat(Math.min(max + 1, 1000))
}
